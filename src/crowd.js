import { doorAt } from './room.js';
import { barSpot } from './hangaku-face.js';
// Клуб INSOMNIA (автор 2026-12-09): посетители — «пустые» NPC без диалогов, и бармен.
// Посетители танцуют в такт музыке, болтают парами, сидят, пьют у стойки или просто стоят. Урона не получают,
// Санко проходит сквозь них; в бою пригибаются и закрывают голову. Одна модель — разные оттенки одежды.
// Бармен — девушка-медик (Medic): E — бар со свежими напитками (shop.js barLots, fresh.js).
// Где стоят: точки «Посетитель», зоны «Толпа» и точка «Бармен» из редактора (tpl.js). Нет их, а в комнате клубная
// мебель — расставляются сами: бармен за самой длинной барной стойкой, на танцполе танцуют, на табуретах у стойки
// сидят, между ними пьют стоя, у высоких столиков болтают парами, на пуфах и креслах-мешках сидят.
import * as THREE from 'three';
import { W } from './state.js';
import { ASSETS } from './assets.js';
import { Rig } from './character.js';
import { npcFloor } from './npc-floor.js';
import { spawnDJ, danceDJ } from './club-dj.js';
import { dressGuest } from './club-style.js';
import { Life } from './life.js';
import { CLUB } from './club.js';
import { attachDialogueFace } from './dialogue-faces.js';
import { makeRng, clamp } from './util.js';
import { vdef, barLots } from './shop.js';
import { PATRON_MODELS, PATRON_ACTS } from './edcat.js';
import { STORY_VARS, STORY_COND } from './storydata.js';
import { addJiggle } from './jiggle.js';

// для разговора с Джеки «кто сегодня в клубе»: сколько посетителей и сколько танцует; guest:КЛЮЧ — заготовка под случайных
// гостей рейда (кто-то из персонажей зашёл в клуб): список ключей в W.room.guests, пока его никто не заполняет
STORY_VARS.crowd = () => ((W.room && W.room.crowd) || []).length;
STORY_VARS.dancers = () => ((W.room && W.room.crowd) || []).filter((v) => v.act === 'dance').length;
STORY_COND.guest = (key) => ((W.room && W.room.guests) || []).includes(key);

const assetOf = (m) => ASSETS.residents[m] || ASSETS.enemies[m] || null;

// ---------------------------------------------------------------- оттенки одежды
// Сдвиг тона атласа: кожа (тёплые тона средней насыщенности), серое и тёмное не трогаем — меняется только цветная одежда
const TINT = new Map();
function rgb2hsl(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0;
  if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
  return [h, s, l];
}
function hue2rgb(p, q, t) { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }
function tintTex(src, step) {
  const key = src.uuid + ':' + step; if (TINT.has(key)) return TINT.get(key);
  const img = src.image; if (!img || !img.width) return src;
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const D = g.getImageData(0, 0, c.width, c.height), a = D.data, dh = step * 0.17;
  for (let i = 0; i < a.length; i += 4) {
    const [h, s, l] = rgb2hsl(a[i] / 255, a[i + 1] / 255, a[i + 2] / 255);
    if (s < 0.2 || l < 0.1 || l > 0.92) continue;
    if (h > 0.0 && h < 0.12 && s < 0.7 && l > 0.3) continue;   // кожа
    const h2 = (h + dh) % 1, q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    a[i] = hue2rgb(p, q, h2 + 1 / 3) * 255; a[i + 1] = hue2rgb(p, q, h2) * 255; a[i + 2] = hue2rgb(p, q, h2 - 1 / 3) * 255;
  }
  g.putImageData(D, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.flipY = src.flipY; t.colorSpace = src.colorSpace; t.wrapS = src.wrapS; t.wrapT = src.wrapT; t.channel = src.channel;
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  TINT.set(key, t);
  return t;
}
function tint(rig, step) {
  if (!step) return;
  rig.root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) if (m.map && !String(m.name).startsWith('DialogueFace_')) { m.map = tintTex(m.map, step); m.needsUpdate = true; }
  });
}

// ---------------------------------------------------------------- такт: непрерывный счёт ударов, удар на целом
// Шаги светомузыки (club.js) ставятся по всплескам звука и неровные, поэтому прямо по ним не танцуют: темп — медиана
// последних интервалов, приведённых к 0,4–0,8 с, а фаза к шагу подтягивается плавной сменой скорости счёта (до ±20%,
// скорость меняется за полсекунды): прибавка фазы рывком давала толчок всем танцорам сразу.
// Без музыки и в режиме «Без мерцания» шагов нет — счёт идёт сам в последнем темпе.
const BT = { b: 0, per: 0.5, last: -9, err: 0, spd: 2, en: 1 };
function beat(dt) {
  const S = CLUB.st;
  if (S && S.on && S.lastStep !== BT.last && S.lastStep > 0) {
    BT.last = S.lastStep;
    const st = S.steps || [], iv = [];
    for (let i = Math.max(1, st.length - 24); i < st.length; i++) { let d = st[i] - st[i - 1]; if (!(d > 0.05)) continue; while (d < 0.4) d *= 2; while (d >= 0.8) d /= 2; iv.push(d); }
    if (iv.length > 4) { iv.sort((a, b) => a - b); BT.per += (iv[iv.length >> 1] - BT.per) * 0.15; }
    BT.err = Math.round(BT.b) - BT.b;
  }
  const base = 1 / BT.per, tgt = base * (1 + clamp(BT.err, -0.2, 0.2));
  BT.spd += (tgt - BT.spd) * Math.min(1, dt * 2);
  BT.b += BT.spd * dt; BT.err -= (BT.spd - base) * dt;
  // энергия танца — по громкости музыки (эквалайзер клуба), плавно
  let e = 0.42; if (S && S.eq && S.eq.length) { e = 0; for (const x of S.eq) e += x; e /= S.eq.length; }
  BT.en += (clamp(0.85 + 0.8 * (e - 0.35), 0.8, 1.25) - BT.en) * Math.min(1, dt);
  W.clubBeat = BT.b; W.clubEnergy = BT.en;   // такт и энергия — и для Санко (player.js: танцует, когда стоит без дела)
  return BT.b;
}

// ---------------------------------------------------------------- посетитель
// Опора в локальных координатах группы, с учётом роста и текущей позы.
const marker = new THREE.Vector3();
const seatPad = { Cinder: .04, Ripple: .04, Echo: .055, Luna: .025, Gvozd: .06 };
export function supportHeight(v) {
  const b = v.rig.bones, g = v.group;
  const height = bone => g.worldToLocal(bone.getWorldPosition(marker)).y;
  if (v.act === 'sit' && b.hips) return (height(b.hips) - (seatPad[v.model] ?? .045)) * g.scale.y;
  if (b.footL && b.footR) return Math.min(height(b.footL), height(b.footR)) * g.scale.y;
  return 0;
}
// столешница рядом (стойка, высокий стол): облокотиться, поставить стакан. Верх 0,85–1,3 м над полом, до 1,4 м
export function surfNear(room, x, y, z) {
  let best = null, bd = 1.4;
  for (const p of room.props || []) {
    const d = p.def; if (!d || !p.alive) continue;
    const top = (p.y || 0) + (d.top ?? d.h) * (p.s || 1), rel = top - y;
    if (rel < 0.85 || rel > 1.3) continue;
    const dist = Math.hypot(p.x - x, p.z - z); if (dist < bd) { bd = dist; best = top; }
  }
  return best;
}
// как сидит: низкий пуф, кресло-мешок, барный стул, обычный стул/диван
const seatKind = (sp) => sp.seatKind || ((sp.seat ?? 0.45) <= 0.42 ? 'pouf' : (sp.seat ?? 0.45) >= 0.65 ? 'stool' : 'chair');
// sp: { x, y, z, rot, model, act, seat (высота сиденья над полом, для sit), seatKind, surf }
function spawnPatron(room, sp, rng) {
  const pool = PATRON_MODELS.filter(assetOf);
  // Keep the entire old cast alongside the two modular bodies.
  const modular = pool.filter(m => m === 'Luna' || m === 'Gvozd');
  const avail = room.club ? pool.concat(modular, modular, modular) : pool;
  const model = sp.model && assetOf(sp.model) ? sp.model : avail[Math.floor(rng() * avail.length)];
  const asset = assetOf(model); if (!asset) return null;
  const rig = new Rig(asset, { ownMaterials: true });
  const roll = rng(), look = sp.look ?? Math.floor(roll * 4294967296);
  if (room.club || model === 'Gvozd') dressGuest(rig,model,look,!room.club);
  else tint(rig, Math.floor(roll * 5));
  const g = new THREE.Group(), act = PATRON_ACTS[sp.act] ? sp.act : 'stand';
  const floor = sp.furniture ? sp.y : npcFloor(room, sp.x, sp.z, sp.y);
  const y0 = floor + (act === 'sit' ? (sp.seat ?? 0.45) : 0);
  g.position.set(sp.x, y0, sp.z); g.rotation.y = sp.rot || 0; g.scale.setScalar(0.95 + rng() * 0.08);
  g.add(rig.root); room.group.add(g);
  g.updateMatrixWorld(true);
  const role = act === 'dance' ? 'dancer' : act === 'bar' ? 'leaner' : act === 'sit' ? seatKind(sp) : 'patron';
  const v = { model, rig, group: g, act, pos: new THREE.Vector3(sp.x, floor, sp.z), rot: sp.rot || 0, y0, talk: 0, talkT: 1 + rng() * 4, mate: null, life: new Life(rig, { role }) };
  if(room.club)v.spot={...sp,model,look};
  v.seatProp=sp.seatProp;v.furniture=sp.furniture; v.pairId=sp.pairId; v.life.lounge=role==="chair" && !!sp.furniture;
  if (role === 'leaner' || role === 'stool') v.life.surf = sp.surf ?? surfNear(room, sp.x, floor, sp.z);
  if (act === 'sit' && rig.actions.Sit) { rig.w.Sit = 1; rig.w.Idle = 0; }
  if (act === 'sit' || act === 'dance') {
    v.life.workW = 1;
    rig.locomotion(0, 0, 0, 0, { pose: act === 'sit' ? 'Sit' : undefined });
    rig.update(0); v.life.snap();  // сохранить статичные кости Sit до первого обновления микшера
    if (act === 'sit') g.position.y = y0 - supportHeight(v);
    else v.ankle = supportHeight(v);
  }
  (room.crowd ||= []).push(v);
  return v;
}
// бармен: продавец (openShop) со своим ассортиментом — свежие напитки бара (держатся, пока длится рейд)
function spawnBarman(room, sp) {
  const asset = assetOf('Jackie') || assetOf('Medic'); if (!asset) return null;
  const rig = new Rig(asset, { ownMaterials: true });
  let face = null; try { face = attachDialogueFace(rig.root); } catch (e) { face = null; }
  const g = new THREE.Group(); g.position.set(sp.x, npcFloor(room, sp.x, sp.z, sp.y), sp.z); g.rotation.y = sp.rot || 0; g.add(rig.root); room.group.add(g);
  g.updateMatrixWorld(true);
  const v = { model: 'Jackie', def: vdef('Jackie'), rig, face, group: g, pos: g.position.clone(), rot: sp.rot || 0, kind: 'bar', talk: 0, barman: true, life: new Life(rig, { role: 'barman' }) };
  // На кистях Джеки ширина идёт по локальной Z, большие пальцы у +Z.
  rig.palmLocal.L?.set(1,0,0);
  rig.palmLocal.R?.set(-1,0,0);
  if (ASSETS.shaker) {
    const shaker = v.life.shaker = ASSETS.shaker.clone();
    shaker.visible = false;
    rig.root.add(shaker);
  }
  v.lots = (room.cell.barLots ||= barLots());
  // джиггл груди (jiggle.js): тело — самый большой скин-меш, не лицо диалога
  let body = null; rig.root.traverse((o) => { if (o.isSkinnedMesh && !String([].concat(o.material)[0].name).startsWith('DialogueFace_') && (!body || o.geometry.attributes.position.count > body.geometry.attributes.position.count)) body = o; });
  try { v.jig = addJiggle(rig, body); } catch (e) { v.jig = null; }
  room.barman = v;
  return v;
}

// ---------------------------------------------------------------- сами: расстановка по клубной мебели
const clubby = (room) => (room.props || []).some((p) => p && (p.id === 'club_dancefloor' || p.id === 'club_bar'));
// самая длинная барная стойка: стойки одного поворота на одной линии
function barRow(room) {
  const bars = room.props.filter((p) => p.id === 'club_bar'); if (!bars.length) return null;
  const rows = [];
  for (const b of bars) {
    const ax = new THREE.Vector2(Math.cos(b.rot), -Math.sin(b.rot)), nv = new THREE.Vector2(Math.sin(b.rot), Math.cos(b.rot));
    const off = b.x * nv.x + b.z * nv.y;
    let r = rows.find((q) => Math.abs(q.ax.x * ax.y - q.ax.y * ax.x) < 0.1 && Math.abs(q.off - (b.x * q.nv.x + b.z * q.nv.y)) < 0.4);
    if (!r) rows.push((r = { ax, nv, off, list: [] }));
    r.list.push(b);
  }
  rows.sort((a, b) => b.list.length - a.list.length);
  const R = rows[0], c = new THREE.Vector2(); for (const b of R.list) c.add(new THREE.Vector2(b.x, b.z)); c.divideScalar(R.list.length);
  const ts = R.list.map((b) => (b.x - c.x) * R.ax.x + (b.z - c.y) * R.ax.y);
  return { ...R, c, y: R.list[0].y || 0, t0: Math.min(...ts) - 1, t1: Math.max(...ts) + 1 };
}
function autoClub(room, rng, needBar, needCrowd) {
  const P = room.props, out = [], R = barRow(room);
  const face = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
  const spot=barSpot(room);
  room.hangakuSeat=spot?.seat;
  const taken = spot?[[spot.x,spot.z]]:[];
  const free = (x, z, r = 0.8) => !taken.some((q) => Math.hypot(q[0] - x, q[1] - z) < r);
  const add = (sp) => { taken.push([sp.x, sp.z]); out.push(sp); };
  // сторона гостей у стойки: где табуреты; нет табуретов — к середине комнаты
  let side = 1, stools = [];
  if (R) {
    const near = (p) => { const dx = p.x - R.c.x, dz = p.z - R.c.y, t = dx * R.ax.x + dz * R.ax.y, n = dx * R.nv.x + dz * R.nv.y; return t > R.t0 && t < R.t1 && Math.abs(n) < 1.8 ? n : null; };
    stools = P.filter((p) => p.id === 'stool' && near(p) != null);
    const sum = stools.reduce((s, p) => s + Math.sign(near(p)), 0);
    side = sum ? Math.sign(sum) : Math.sign(-(R.c.x * R.nv.x + R.c.y * R.nv.y)) || 1;
    if (needBar) {
      const bx = R.c.x - R.nv.x * side * 0.85, bz = R.c.y - R.nv.y * side * 0.85;
      room.barmanSpot = { x: bx, y: R.y, z: bz, rot: Math.atan2(R.nv.x * side, R.nv.y * side) };
    }
  }
  if (!needCrowd) return out;
  const booth=P.find(p=>p.id==='club_dj_booth');
  const balcony=P.find(p=>p.id==='club_booth' && p.y>5);
  const full=booth && balcony && P.filter(p=>p.id==='club_dancefloor').length===25;
  const target=full?40+Math.floor(rng()*61):0;
  // танцпол: кружки по 3–5 человек лицом друг к другу (автор 2026-12-09: «толпятся и смотрят друг на друга»)
  const tiles = P.filter((p) => p.id === 'club_dancefloor');
  if (tiles.length) {
    const xs = tiles.map((t) => t.x), zs = tiles.map((t) => t.z), bx0 = Math.min(...xs) - 0.6, bx1 = Math.max(...xs) + 0.6, bz0 = Math.min(...zs) - 0.6, bz1 = Math.max(...zs) + 0.6;
    const onFloor = (q) => q.x > bx0 && q.x < bx1 && q.z > bz0 && q.z < bz1, centers = [];
    for (let left = full ? Math.min(target-30,Math.round(target*.34)) : Math.min(13, Math.round(tiles.length * 0.5)), g = 0; left >= 3 && g < 60; g++) {
      const t = tiles[Math.floor(rng() * tiles.length)], n = Math.min(left, 3 + Math.floor(rng() * 3)), cx = t.x + (rng() - 0.5), cz = t.z + (rng() - 0.5);
      if (centers.some((c) => Math.hypot(c[0] - cx, c[1] - cz) < 2.6)) continue;
      const ring = ringOf(cx, cz, n, rng); if (!ring.every((q) => onFloor(q) && free(q.x, q.z, 0.7))) continue;
      centers.push([cx, cz]); for (const q of ring) add({ ...q, y: Math.max(t.y || 0, npcFloor(room, q.x, q.z, t.y)) + .03 * (t.s || 1), act: 'dance' }); left -= n;
    }
  }
  // стойка: на табуретах сидят (лицом к стойке), между табуретами пьют стоя
  if (R) {
    const toBar = Math.atan2(R.nv.x * side, R.nv.y * side) + Math.PI, b0 = R.list[0], top = R.y + (b0.def.top ?? b0.def.h) * (b0.s || 1);
    const order = stools.filter(s=>s!==spot?.seat).sort(() => rng() - 0.5);
    // на барном стуле сидят на краю сиденья, ближе к стойке: иначе до столешницы не дотянуться (руки палками)
    for (const s of order.slice(0, Math.ceil(order.length * 0.4))) add({ x: s.x - R.nv.x * side * 0.06, y: s.y || 0, z: s.z - R.nv.y * side * 0.06, rot: toBar, act: 'sit', seat: (s.def?.h || 0.8) * (s.s || 1), seatKind: 'stool', seatProp:s, surf: top });
    const ts = stools.map((s) => (s.x - R.c.x) * R.ax.x + (s.z - R.c.y) * R.ax.y).sort((a, b) => a - b);
    for (let i = 0; i + 1 < ts.length && out.filter((q) => q.act === 'bar').length < 2; i++) {
      if (ts[i + 1] - ts[i] < 1.2 || rng() < 0.4) continue;
      const t = (ts[i] + ts[i + 1]) / 2, x = R.c.x + R.ax.x * t + R.nv.x * side * 0.64, z = R.c.y + R.ax.y * t + R.nv.y * side * 0.64;
      if (free(x, z, 0.6)) add({ x, y: R.y, z, rot: toBar + (rng() - 0.5) * 0.3, act: 'bar', surf: top });
    }
  }
  const cx = tiles.length ? tiles.reduce((s, t) => s + t.x, 0) / tiles.length : 0, cz = tiles.length ? tiles.reduce((s, t) => s + t.z, 0) / tiles.length : 0;
  // Lounge tables sit inside the L sofas. Keep standing pairs on the open aisle.
  const tables = P.filter(p=>p.id==='table_round').sort(()=>rng()-.5);
  const seats=P.filter(p=>['club_sectional','club_beanbag','ottoman','table_round','club_bar','club_booth'].includes(p.id));
  const clear=(x,z,y)=>free(x,z,1.05) && !seats.some(p=>{
    if(Math.abs((p.y||0)-y)>1) return false;
    const c=Math.cos(p.rot||0),s=Math.sin(p.rot||0),dx=x-p.x,dz=z-p.z;
    return Math.abs(dx*c-dz*s)<(p.def.w||1)*(p.s||1)/2+.27 && Math.abs(dx*s+dz*c)<(p.def.d||1)*(p.s||1)/2+.27;
  });
  let pairs=0;
  for(const t of tables){
    const y=t.y||0, angle=face(t.x,t.z,cx,cz);
    for(const dist of [1.65,2.1,2.55]){
      const x=t.x+Math.sin(angle)*dist,z=t.z+Math.cos(angle)*dist;
      const dx=Math.cos(angle)*.65,dz=-Math.sin(angle)*.65;
      if(!clear(x+dx,z+dz,y)||!clear(x-dx,z-dz,y)) continue;
      for(const sign of [-1,1]) add({x:x+sign*dx,y,z:z+sign*dz,rot:angle-sign*Math.PI/2,act:'talk',pairId:pairs});
      pairs++;break;
    }
    if(pairs===(full?Math.min(5,Math.floor(target/12)):5)) break;
  }
  // пуфы и кресла-мешки: половина занята, лицом к танцполу

  // Anchors on the cushions in local prop coordinates; never snap to a nearby raised slab.
  const seat=(s,x,z,h,yaw,kind)=>{
    const scale=s.s||1, angle=s.rot||0, c=Math.cos(angle), sn=Math.sin(angle);
    const px=s.x+scale*(x*c+z*sn), pz=s.z+scale*(z*c-x*sn), y=s.y||0;
    if(out.some(q=>Math.abs(q.y-y)<1 && Math.hypot(q.x-px,q.z-pz)<.83)) return false;
    add({x:px,y,z:pz,rot:angle+yaw,act:'sit',seat:h*scale,seatKind:kind,seatProp:s,furniture:s.id});
    return true;
  };
  for(const id of ['ottoman','club_beanbag','club_sectional','club_booth']){
    const group=P.filter(p=>p.id===id && !P.some(other=>other!==p && other.id===id && Math.abs((other.y||0)-(p.y||0))<1 && Math.hypot(other.x-p.x,other.z-p.z)<.5));
    const count=Math.ceil(group.length*(id==='club_booth' || id==='club_sectional' ? .3 : .5));
    let placed=0;
    while(group.length && placed<count){
      const s=group.splice(Math.floor(rng()*group.length),1)[0];
      if(id==='ottoman'){
        const yaw=face(s.x,s.z,cx,cz)-(s.rot||0);
        placed+=seat(s,.19*Math.sin(yaw),.19*Math.cos(yaw),.416,yaw,'pouf');
      }else if(id==='club_beanbag'){
        placed+=seat(s,0,.105,.32,(rng()-.5)*.24,'bag');
      }else if(id==='club_sectional'){
        placed+=placed%2 ? seat(s,-.69,.32,.412,Math.PI/2+.1,'chair') : seat(s,-.14,-.61,.417,.14,'chair');
      }else{
        const side=placed%2?1:-1;
        placed+=seat(s,side*.88,.12,.445,-side*Math.PI/2,'chair');
      }
    }
  }
  if(full){
    // Local to the DJ desk. Upper gallery stays outside the central atrium.
    const c=Math.cos(booth.rot),s=Math.sin(booth.rot), lower=tiles[0].y||0;
    const point=(x,z,y)=>({x:booth.x+x*c+(z+8.9)*s,z:booth.z-x*s+(z+8.9)*c,y});
    const vacant=(q,r)=>out.every(o=>Math.abs(q.y-o.y)>2 || (q.x-o.x)**2+(q.z-o.z)**2>=r*r);
    const scatter=list=>{
      for(let i=list.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[list[i],list[j]]=[list[j],list[i]];}
      return list;
    };
    const corridor=[], upper=[];
    for(const side of [-1,1]){
      for(const z of [-8,-5.1,-1.7,1.3,5.6,8.6,11]) corridor.push([side*12.7,z,lower]);
      for(const z of [-3.5,-.4,2.7,6,9,12]) upper.push([side*13.1,z,balcony.y]);
    }
    function chats(list,count){
      for(const [x,z,y] of scatter(list)){
        if(count<=0 || out.length+2>target) break;
        const a=point(x,z-.6,y), b=point(x,z+.6,y);
        if(!vacant(a,1)||!vacant(b,1)) continue;
        add({...a,act:'talk',pairId:pairs,rot:booth.rot});
        add({...b,act:'talk',pairId:pairs++,rot:booth.rot+Math.PI});
        count--;
      }
    }
    chats(corridor,Math.max(1,Math.floor((target-30)/8)));
    chats(upper,Math.max(1,Math.floor((target-30)/8)));
    // Fill gaps on the dance floor first, then the open apron in front of the bar.
    for(const [z0,z1] of [[-6.4,2.45],[3.25,6.45]]){
      const pool=[];
      for(let i=0;i<650;i++) pool.push(point(rng()*8.9-4.45,z0+rng()*(z1-z0),lower));
      for(const gap of [1.32,1.08,.94]){
        for(const q of pool){
          if(out.length>=target) break;
          if(!vacant(q,gap)) continue;
          const tile=tiles.find(t=>Math.abs(q.x-t.x)<1 && Math.abs(q.z-t.z)<1);
          add({...q,y:lower+(tile ? .03 : 0),act:'dance',rot:face(q.x,q.z,booth.x,booth.z)+(rng()-.5)*.95});
        }
      }
      if(out.length>=target) break;
    }
  }
  return out;
}

// кружок танцующих: n человек по окружности, каждый лицом к середине (с небольшим разбросом)
function ringOf(cx, cz, n, rng) {
  const r = 0.45 + 0.11 * n, a0 = rng() * Math.PI * 2, out = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI * 2 + (rng() - 0.5) * 0.35, rr = r + (rng() - 0.5) * 0.2, x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
    out.push({ x, z, rot: Math.atan2(cx - x, cz - z) + (rng() - 0.5) * 0.5 });
  }
  return out;
}

// ---------------------------------------------------------------- в комнате
export function spawnCrowd(room) {
  room.crowd = []; room.barman = null;
  spawnDJ(room, ASSETS.clubDJ);
  const rng = makeRng(((room.cell && room.cell.seed) >>> 0) + 31);
  const own = room.patrons || room.crowds, auto = !own && clubby(room);
  const sps = [...(room.patrons || [])];
  // толпа: n человек вразброс по прямоугольнику, не ближе 0,9 м друг к другу
  for (const C of room.crowds || []) {
    const pts = [];
    // танцующие — кружками лицом друг к другу
    if (C.act === 'dance') for (let g = 0; pts.length < C.n && g < 60; g++) {
      const n = Math.min(C.n - pts.length, 3 + Math.floor(rng() * 3)), r = 0.45 + 0.11 * n;
      const lx = (rng() - 0.5) * Math.max(0, C.w - 2 * r), lz = (rng() - 0.5) * Math.max(0, C.d - 2 * r);
      const cx = C.x + lx, cz = C.z + lz;   // w и d уже по осям мира (tpl.js меняет их местами при повороте на 90°)
      const ring = ringOf(cx, cz, n, rng); if (ring.some((q) => pts.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 0.7))) continue;
      for (const q of ring) pts.push({ ...q, y: C.y, act: 'dance', model: '' });
    }
    for (let g = 0; C.act !== 'dance' && pts.length < C.n && g < C.n * 30; g++) {
      const x = C.x + (rng() - 0.5) * C.w, z = C.z + (rng() - 0.5) * C.d;
      if (pts.some((q) => Math.hypot(q.x - x, q.z - z) < 0.9)) continue;
      pts.push({ x, y: C.y, z, rot: C.rot + (rng() - 0.5) * (C.act === 'dance' ? 1.2 : Math.PI * 2), act: C.act, model: '' });
    }
    // болтающие в толпе — парами: второй смотрит на первого
    if (C.act === 'talk') for (let i = 0; i + 1 < pts.length; i += 2) { const a = pts[i], b = pts[i + 1]; a.rot = Math.atan2(b.x - a.x, b.z - a.z); b.rot = Math.atan2(a.x - b.x, a.z - b.z); }
    sps.push(...pts);
  }
  if (auto || (!room.barmanSpot && clubby(room))) sps.push(...autoClub(room, rng, !room.barmanSpot, auto));
  // клуб (автор 2026-12-09): мебель, бутылки и прочее окружение не ломаются — попадания видны, прочность не тратится
  room.club = clubby(room);
  if(room.club)room.clubTraffic={queue:[],minute:60,gap:0,batch:0,next:35+Math.random()*30};
  if (room.club) for (const pr of room.props) pr.nobreak = true;
  if (room.barmanSpot) spawnBarman(room, room.barmanSpot);
  const made = [];
  for (const sp of sps) made.push(spawnPatron(room, sp, rng));
  let pairIndex=0;
  // пары: болтающие рядом (до 2,2 м) говорят по очереди
  for (const a of made) {
    if (!a || a.act !== 'talk' || a.mate) continue;
    let best = null, bd = 2.2;
    for (const b of made) if (b && b !== a && b.act === 'talk' && !b.mate && a.pairId===b.pairId) { const d = a.pos.distanceTo(b.pos); if (d < bd) { bd = d; best = b; } }
    if (best) {
      a.mate=best; best.mate=a;
      if(room.club){
        const chat={t:rng()*3,theme:pairIndex++%5};
        a.pair=best.pair=a.chat=best.chat=chat; a.turn=0; best.turn=1;
        for(const v of [a,best]) v.group.rotation.y=v.rot=Math.atan2(v.mate.pos.x-v.pos.x,v.mate.pos.z-v.pos.z);
      }else{ a.talkT=.5; best.talkT=99; }
    }
  }
}
// бармен рядом и смотрит Санко — можно подойти к бару (E)
// стойка перед барменшей: верх и ближний край (по её взгляду) — куда класть ладони в разговоре и на сколько шагнуть
const BAR_STEP = 0.15;
function barCounter(B) {
  const fw = new THREE.Vector3(Math.sin(B.rot), 0, Math.cos(B.rot)); let best = null;
  for (const pr of (W.room && W.room.props) || []) {
    if (!pr.def || !pr.def.top || pr.def.top < 0.8 || pr.def.top > 1.4) continue;
    const s = pr.s || 1, r = pr.rot || 0, dx = pr.x - B.pos.x, dz = pr.z - B.pos.z, along = dx * fw.x + dz * fw.z;
    if (along <= 0 || along > 1.6 || Math.abs(dx * fw.z - dz * fw.x) > 1.5) continue;
    const half = (Math.abs(fw.x * Math.cos(r) - fw.z * Math.sin(r)) * pr.def.w + Math.abs(fw.x * Math.sin(r) + fw.z * Math.cos(r)) * pr.def.d) * s / 2;
    const edge = along - half; if (edge < 0.1 || (best && edge >= best.edge)) continue;
    best = { edge, top: (pr.y || 0) + pr.def.top * s - B.pos.y };
  }
  return best;
}
export function barmanNear(p) {
  const v = W.room && W.room.barman; if (!v || W.room.locked) return null;
  return Math.hypot(p.x - v.pos.x, p.z - v.pos.z) < 2.6 ? v : null;
}
const fight = () => (W.enemies || []).some((e) => !e.dead && !e.removed);

// Reserve a single hiding spot per guest. Keep the dance floor and stair landings clear.
function refuges(room,nav){
  const tables=room.props.filter(p=>['table_round','club_booth','club_sectional'].includes(p.id));
  const tiles=room.props.filter(p=>p.id==='club_dancefloor');
  return nav.layers.map((layer,index)=>{
    const spots=[];
    for(let k=0;k<layer.soft.length;k++){
      if(layer.soft[k]||layer.foot&&!layer.foot[k])continue;
      const p=nav.center(k%nav.gx,Math.floor(k/nav.gx)).setY(layer.y);
      const x=room.hw-Math.abs(p.x),z=room.hd-Math.abs(p.z);
      if(Math.min(x,z)<.85 || nav.nearLinkEnd(p,2.1))continue;
      if(!index && tiles.some(t=>Math.hypot(t.x-p.x,t.z-p.z)<3))continue;
      let cover=0;
      for(const t of tables){
        if(Math.abs((t.y||0)-p.y)>1) continue;
        const d=Math.hypot(t.x-p.x,t.z-p.z);
        const edge=d-(t.id==='table_round'?.78:1.42)*(t.s||1);
        if(edge<.16){cover=-1;break;}
        if(edge<1.65)cover=Math.max(cover,6-2*edge);
      }
      if(cover<0)continue;
      const corner=Math.max(0,7-Math.hypot(x,z));
      const score=Math.max(cover,corner,index?2:0,Math.min(x,z)<2?1:0);
      if(score>0)spots.push({p,score});
    }
    return spots;
  });
}
function hideRoute(v,room,nav){
  const state=room.flight, upper=v.floor===0&&state.up>0&&v.tries<2;
  const layer=upper?1:v.floor;
  let origin=v.pos;
  if(upper){
    const stairs=nav.links.reduce((a,b)=>a.pa.distanceTo(v.pos)<b.pa.distanceTo(v.pos)?a:b);
    origin=stairs.pb;
  }
  let best=null,high=-Infinity;
  for(const spot of state.spaces[layer]){
    if(spot.busy||v.rejected?.has(spot))continue;
    const p=spot.p;
    const safety=Math.min(10,p.distanceTo(W.player.pos),p.distanceTo(W.boss.pos));
    const score=spot.score+.28*safety-(upper?.52:.23)*p.distanceTo(origin)+Math.random()*1.7;
    if(score>high){best=spot;high=score;}
  }
  if(!best){if(upper)state.up=0;return false;}
  const path=nav.path(v.pos,best.p);
  if(!path){(v.rejected ||= new Set()).add(best);return false;}
  if(upper)state.up--;
  for(const spot of state.spaces[layer])if(spot.p.distanceToSquared(best.p)<.81)spot.busy=true;
  // Nav's ground layer is y=0, whereas the club floor is raised by its foundation.
  for(const q of path)if(q.y===0)q.y=state.base;
  v.path=path;
  return true;
}
function evacuationDoors(room,base){
  const exits=[];
  for(let side=0;side<4;side++){
    if(!room.cell.doors[side])continue;
    const d=doorAt(room,side,.22);
    exits.push(new THREE.Vector3(d.x,Math.max(base,d.y),d.z));
  }
  return exits;
}
function escapeRoute(v,state,nav){
  // One search per slot in the frame budget. Try another door if this one is unreachable.
  const exit=v.exits[v.tries++%v.exits.length];
  let start=v.pos;
  const n=v.tries-v.exits.length-1;
  if(n>=0){
    // Booths against walls can snap to an isolated cell. Step out into an aisle first.
    const a=v.rot+[0,1,-1,2][n]*Math.PI/2;
    start=v.pos.clone();
    start.x+=Math.sin(a)*1.6;start.z+=Math.cos(a)*1.6;
  }
  const path=nav.path(start,exit);
  if(!path)return false;
  for(const q of path)if(q.y===0)q.y=state.base;
  if(start!==v.pos)path.unshift(start);
  path.push(exit);
  v.path=path;v.route=recordExit(v);
  return true;
}
// Refill belongs to this room instance only. No rigs, materials or timers survive a visit.
function recordExit(v){
  const route=new Float32Array(v.path.length*3);
  for(let i=0;i<v.path.length;i++)v.path[i].toArray(route,3*(v.path.length-1-i));
  return route;
}
function walkGuest(v,dt,speed,remember=false){
  const next=v.path[0];
  const yaw=Math.atan2(next.x-v.pos.x,next.z-v.pos.z)-v.group.rotation.y;
  v.group.rotation.y+=Math.atan2(Math.sin(yaw),Math.cos(yaw))*(1-Math.exp(-dt*15));
  let stride=dt*speed;
  while(v.path.length){
    const q=v.path[0],distance=v.pos.distanceTo(q);
    if(distance>stride){v.pos.lerp(q,stride/distance);break;}
    stride-=distance;v.pos.copy(q);v.path.shift();
    if(remember)v.trail.push(q);
  }
  v.group.position.copy(v.pos);
}
function enterClub(v,route){
  v.pos.fromArray(route);
  v.path=[];
  for(let i=3;i<route.length;i+=3)v.path.push(new THREE.Vector3().fromArray(route,i));
  v.path.push(v.destination);
  v.group.position.copy(v.pos);
  v.group.rotation.y=Math.atan2(v.path[0].x-v.pos.x,v.path[0].z-v.pos.z);
  v.walkSpeed=1.85+Math.random()*.6;
  v.pending=.12;
  v.outbound=false;
  v.group.visible=true;
}
function arrive(room,v){
  v.group.rotation.y=v.rot;v.destination=null;v.pending=.12;v.path=null;
  if(v.pair){
    const other=room.crowd.find(x=>x!==v&&x.pair===v.pair&&!x.destination);
    if(other){
      v.mate=other;other.mate=v;
      v.chat=other.chat=v.pair;v.turn=0;other.turn=1;
    }
  }
}
function returnGuest(room,ticket){
  let {spot,route,pair}=ticket;
  if(spot.seatProp&&!spot.seatProp.alive)spot={...spot,act:'stand',seatProp:null,furniture:null};
  const v=spawnPatron(room,spot,Math.random);
  if(!v)return;
  v.pair=pair;v.destination=v.pos.clone();
  enterClub(v,route);
}
function clubTraffic(room,dt){
  if(room.locked||W.mode!=='play'||!W.nav)return;
  const traffic=room.clubTraffic;
  if(!traffic)return;
  if(traffic.queue.length){
    if(!room.cell.trialWon)return;
    if((traffic.minute-=dt)<=0){
      traffic.minute+=60;
      traffic.batch=Math.min(traffic.queue.length,4+Math.floor(Math.random()*5));
    }
    // Spread rig creation across frames and give the guests space in the doorway.
    if(traffic.batch>0&&(traffic.gap-=dt)<=0){
      traffic.batch--;traffic.gap=.38+Math.random()*.32;
      returnGuest(room,traffic.queue.pop());
    }
    return;
  }
  if(room.flight)return;
  // At capacity, only one unpaired guest at a time takes a break. Reuse its rig.
  const guest=traffic.away;
  if(guest){
    if(guest.outside>0&&(guest.outside-=dt)<=0){
      enterClub(guest,guest.route);guest.route=null;
    }
    if(!guest.destination)traffic.away=null;
    return;
  }
  if((traffic.next-=dt)>0)return;
  traffic.next=35+Math.random()*30;
  const guests=room.crowd,start=Math.floor(Math.random()*guests.length);
  for(let i=0;i<guests.length;i++){
    const v=guests[(start+i)%guests.length];
    if(v.mate||v.pair||v.home||v.destination||v.act==='sit'||v.pos.distanceTo(W.player.pos)<3)continue;
    const base=room.props.find(p=>p.id==='club_dancefloor')?.y||0;
    const exits=evacuationDoors(room,base);
    if(!exits.length)return;
    const exit=exits[Math.floor(Math.random()*exits.length)];
    const path=W.nav.path(v.pos,exit);
    if(!path)return;
    for(const q of path)if(q.y===0)q.y=base;
    path.push(exit);v.path=path;v.route=recordExit(v);
    v.destination=v.pos.clone();v.outbound=true;v.walkSpeed=2;
    traffic.away=v;
    break;
  }
}
function leaveClub(room,v){
  if(v.route)room.clubTraffic.queue.push({route:v.route,spot:{...v.spot,rot:v.rot},pair:v.pair});
  if(v.mate){v.mate.mate=null;v.mate.chat=null;}
  v.group.removeFromParent();
  v.rig.dispose();
  // Each patron owns the material clones. Only the assembled outfit belongs to the guest.
  v.rig.root.traverse(o=>{
    if(o.geometry?.name==='Insomnia')o.geometry.dispose();
    if(o.isMesh)for(const m of [].concat(o.material))m.dispose();
  });
}
function panicTick(room,guests,dt,active){
  const nav=W.nav;
  room.crowdDrag=0;
  if(!nav||!guests?.length){room.flight=null;return;}
  if(active&&!room.flight){
    room.flight={spaces:refuges(room,nav),base:room.props.find(p=>p.id==='club_dancefloor')?.y||0,
      up:nav.links.length?Math.round(guests.length*.24):0};
    const exits=evacuationDoors(room,room.flight.base);
    let leaving=exits.length?Math.round(guests.length*.95):0,left=guests.length;
    for(const v of guests){
      v.evacuate=Math.random()*left<leaving;
      left--;
      if(v.evacuate){
        leaving--;
        // Upstairs the door nearest in plan can be an entire lap away via the staircase.
        let origin=v.pos;
        if(nav.links.length&&nav.layerOf(v.pos)>0){
          const stairs=nav.links.reduce((a,b)=>a.pb.distanceToSquared(v.pos)<b.pb.distanceToSquared(v.pos)?a:b);
          origin=stairs.pa;
        }
        v.exits=exits.slice().sort((a,b)=>a.distanceToSquared(origin)-b.distanceToSquared(origin));
      }
      v.home=v.pos.clone();v.path=[];v.rethink=Math.random()*.42;
      v.speed=(v.evacuate?5.4:3.55)+Math.random()*1.25;v.floor=nav.layerOf(v.pos);
      v.trail=[v.home];v.routed=false;v.tries=0;v.rejected=null;
    }
  }
  if(!room.flight)return;
  let budget=3,remaining=0;
  for(let i=guests.length-1;i>=0;i--){
    const v=guests[i];
    if(!v.home)continue;
    const fleeing=active||v.evacuate;
    remaining++;
    // Retrace only completed waypoints, including the correct half of an L-shaped stair.
    if(!fleeing&&!v.returning){v.returning=true;v.path=v.trail.reverse();}
    if(fleeing && !v.routed && (v.rethink-=dt)<=0 && budget>0){
      budget--;
      if(v.evacuate){
        v.routed=escapeRoute(v,room.flight,nav);
        if(!v.routed&&v.tries>=v.exits.length+4){
          // A sealed-off guest stays in cover instead of blocking the room's return to normal.
          v.evacuate=false;v.routed=true;
        }
      }else v.routed=hideRoute(v,room,nav)||++v.tries>=8;
      if(v.routed)v.rejected=null;
    }
    if(v.path.length){
      walkGuest(v,dt,fleeing?v.speed:2.65,active&&!v.evacuate);
      if(v.evacuate&&!v.path.length){
        leaveClub(room,v);guests.splice(i,1);continue;
      }
      if(!fleeing&&!v.path.length){
        if(v.seatProp&&!v.seatProp.alive){
          v.act='stand';v.y0=v.home.y;v.furniture=null;v.seatProp=null;
          v.life=new Life(v.rig,{role:'patron'});
        }
        v.pos.copy(v.home);v.group.rotation.y=v.rot;v.home=null;v.trail=null;v.returning=false;v.pending=.1;
      }
    }
    if(v.home){
      v.group.position.copy(v.pos);
      if(active && Math.abs(v.pos.y-W.player.pos.y)<1.25){
        const d=Math.hypot(v.pos.x-W.player.pos.x,v.pos.z-W.player.pos.z);
        room.crowdDrag=Math.max(room.crowdDrag,Math.min(.38,(.83-d)*.75));
      }
    }
  }
  if(!remaining)room.flight=null;
}

const crowdView=new THREE.Frustum(), viewMatrix=new THREE.Matrix4(), bounds=new THREE.Sphere(new THREE.Vector3(),1.85);
export function updateCrowd(dt) {
  const R = W.room; if (!R || !(dt > 0)) return;
  const L = R.crowd, B = R.barman; if (!(L && L.length) && !B && !R.dj) return;
  const ph = beat(dt), p = W.player, fi = fight() && !W.boss?.clubIntro, cam = W.camera;
  if (R.dj) danceDJ(R.dj, ph, BT.en);
  const scene=R.clubActor || (W.boss?.id==='club_free' && W.boss.clubIntro ? W.boss : null);
  const panic=W.boss?.id==='club_free' && !W.boss.dead && !W.boss.removed && !scene;
  if(R.club&&(panic||R.flight||R.crowdDrag))panicTick(R,L,dt,panic);
  if(R.club&&!fi&&!scene)clubTraffic(R,dt);
  const lod=R.club && cam?.isPerspectiveCamera && (L?.length>=40||R.flight);
  if(lod) crowdView.setFromProjectionMatrix(viewMatrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
  for (const v of L || []) {
    if(v.destination){
      if(v.outside>0)continue;
      walkGuest(v,dt,v.walkSpeed);
      if(!v.path.length){
        if(v.outbound){v.outside=8+Math.random()*12;v.group.visible=false;continue;}
        arrive(R,v);
      }
    }
    const near = p ? p.pos.distanceTo(v.pos) : 99;
    if(v.chat && !v.turn && !fi) v.chat.t+=dt;
    if(scene && (v.pos.distanceTo(scene.pos)<2.7 || v.pos.distanceTo(p.pos)<2.5)){
      v.group.visible=false;continue;
    }
    if(!lod)v.group.visible=true;
    let elapsed=dt;
    if(lod){
      bounds.center.copy(v.pos); bounds.center.y+=1;
      const visible=crowdView.intersectsSphere(bounds);
      v.group.visible=visible;
      if(!visible){ v.pending=.12; continue; }
      const distance=cam.position.distanceTo(v.pos);
      const interval=distance<6?0:distance<13?1/30:distance<21?1/20:1/12;
      if(v.pending===undefined) v.pending=interval*Math.random();
      v.pending+=dt;
      if(v.pending+1e-6<interval) continue;
      elapsed=Math.min(v.pending,.12); v.pending=0;
    }else if(near>40) continue;
    if(v.home||v.destination){
      const running=v.path.length>0;
      v.rig.locomotion(elapsed,running?1:0,0,running?(v.destination?v.walkSpeed:(panic||v.evacuate)?v.speed:2.25):0);
      v.rig.update(elapsed);v.life.snap();
      v.life.update(elapsed,{work:false,still:!running,cower:panic&&!running,hide:panic&&!running});
      v.group.position.y=v.pos.y-v.life.drop;
      continue;
    }
    // пары: говорят по очереди, 2–5 секунд
    if(v.chat){
      // Three exchanges per mood. Both actors share a clock, including the punchline.
      const round=Math.floor(v.chat.t/4);
      v.mood=(v.chat.theme+Math.floor(round/6))%5;
      v.speaker=round%2===v.turn;
      v.talk=v.speaker && v.chat.t%4<3.45 ? 1 : 0;
    }else if (v.mate) { v.talkT -= elapsed; if (v.talkT <= 0 && v.mate.talk <= 0) { v.talk = 2 + Math.random() * 3; v.talkT = v.talk + 0.6 + Math.random() * 1.5; v.mate.talkT = v.talk + 0.3; } }
    v.talk -= elapsed;
    const talking = v.talk > 0 && !fi, sit = v.act === 'sit';
    v.rig.locomotion(elapsed, 0, 0, 0, { pose: sit && v.rig.actions.Sit ? 'Sit' : talking && v.rig.actions.Talk ? 'Talk' : undefined });
    v.rig.update(elapsed);
    v.life.update(elapsed, { exchange:v.chat && !fi?v:null, talking, listening: !!v.mate && !talking && !fi, near, work: true, still: true, beat: ph, energy: BT.en, cower: fi && !sit });
    // согнутые колени (танец, пригнулась в бою): тело ниже ровно настолько, чтобы стопы стояли на полу; прыжок — выше
    if (sit) v.group.position.y = v.y0 - supportHeight(v);
    else if (v.act === 'dance') v.group.position.y = v.y0 + v.ankle - supportHeight(v) + v.life.hop;
    else v.group.position.y = v.y0 - v.life.drop + v.life.hop;
    // танцор чуть поворачивается, а не стоит столбом
    if (v.act === 'dance') v.group.rotation.y = v.rot + .18*Math.sin(v.life.t*.64) + (fi?0:.14*Math.sin(Math.PI*(ph-v.life.lag)));
    // кто не занят — оглядывается на Санко, когда она рядом
    if (p && near < 3.5 && v.act !== 'dance' && !v.mate && !fi) v.rig.headLook(p.headPos(), 0.6, 0.8);
    else if (v.mate && !fi) v.rig.headLook(v.mate.rig.bones.head ? v.mate.rig.bones.head.getWorldPosition(new THREE.Vector3()) : v.mate.pos, 0.7, 0.8);
  }
  if (B) {
    const near = p ? p.pos.distanceTo(B.pos) : 99, inShop = W.mode === 'shop' && B.inConversation;
    B.talk -= dt;
    B.rig.locomotion(dt, 0, 0, 0, { pose: B.talk > 0 && B.rig.actions.Talk ? 'Talk' : undefined });
    B.rig.update(dt);
    if (inShop && B.counter === undefined) B.counter = barCounter(B);
    const C = B.counter, step = C ? Math.min(BAR_STEP, Math.max(0, C.edge - 0.3)) : 0;
    B.life.update(dt, { talking: B.talk > 0, listening: inShop, near, work: !inShop, still: true, cower: false, rest: inShop ? 'barrest' : null, restAt: C ? { y: C.top, z: C.edge - step } : null });
    // в разговоре — шаг к стойке, вместе с позой (life.restW)
    const k = step * (B.life.restW ? B.life.restW * B.life.restW * (3 - 2 * B.life.restW) : 0);
    B.group.position.set(B.pos.x + Math.sin(B.rot) * k, B.pos.y - B.life.drop, B.pos.z + Math.cos(B.rot) * k);
    if (B.jig) B.jig.update(dt);
    if (B.face) { B.face.update(dt); if (B.talk <= 0 && B._mouth) { B._mouth = false; B.face.setMouth('rest'); } }
    if (p && !fi && (inShop || near < 6)) B.rig.headLook(inShop ? cam.position : p.headPos(), 0.75, 0.9);
  }
}
