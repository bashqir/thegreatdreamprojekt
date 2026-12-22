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
function supportHeight(v) {
  const b = v.rig.bones, g = v.group;
  const height = bone => g.worldToLocal(bone.getWorldPosition(marker)).y;
  if (v.act === 'sit' && b.hips) return (height(b.hips) - (seatPad[v.model] ?? .045)) * g.scale.y;
  if (b.footL && b.footR) return Math.min(height(b.footL), height(b.footR)) * g.scale.y;
  return 0;
}
// столешница рядом (стойка, высокий стол): облокотиться, поставить стакан. Верх 0,85–1,3 м над полом, до 1,4 м
function surfNear(room, x, y, z) {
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
  const avail = PATRON_MODELS.filter(assetOf);
  const model = sp.model && assetOf(sp.model) ? sp.model : avail[Math.floor(rng() * avail.length)];
  const asset = assetOf(model); if (!asset) return null;
  const rig = new Rig(asset, { ownMaterials: true });
  tint(rig, Math.floor(rng() * 5));
  const g = new THREE.Group(), act = PATRON_ACTS[sp.act] ? sp.act : 'stand';
  const floor = npcFloor(room, sp.x, sp.z, sp.y);
  const y0 = floor + (act === 'sit' ? (sp.seat ?? 0.45) : 0);
  g.position.set(sp.x, y0, sp.z); g.rotation.y = sp.rot || 0; g.scale.setScalar(0.95 + rng() * 0.08);
  g.add(rig.root); room.group.add(g);
  g.updateMatrixWorld(true);
  const role = act === 'dance' ? 'dancer' : act === 'bar' ? 'leaner' : act === 'sit' ? seatKind(sp) : 'patron';
  const v = { model, rig, group: g, act, pos: new THREE.Vector3(sp.x, floor, sp.z), rot: sp.rot || 0, y0, talk: 0, talkT: 1 + rng() * 4, mate: null, life: new Life(rig, { role }) };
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
  const taken = [];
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
  // танцпол: кружки по 3–5 человек лицом друг к другу (автор 2026-12-09: «толпятся и смотрят друг на друга»)
  const tiles = P.filter((p) => p.id === 'club_dancefloor');
  if (tiles.length) {
    const xs = tiles.map((t) => t.x), zs = tiles.map((t) => t.z), bx0 = Math.min(...xs) - 0.6, bx1 = Math.max(...xs) + 0.6, bz0 = Math.min(...zs) - 0.6, bz1 = Math.max(...zs) + 0.6;
    const onFloor = (q) => q.x > bx0 && q.x < bx1 && q.z > bz0 && q.z < bz1, centers = [];
    for (let left = Math.min(13, Math.round(tiles.length * 0.5)), g = 0; left >= 3 && g < 60; g++) {
      const t = tiles[Math.floor(rng() * tiles.length)], n = Math.min(left, 3 + Math.floor(rng() * 3)), cx = t.x + (rng() - 0.5), cz = t.z + (rng() - 0.5);
      if (centers.some((c) => Math.hypot(c[0] - cx, c[1] - cz) < 2.6)) continue;
      const ring = ringOf(cx, cz, n, rng); if (!ring.every((q) => onFloor(q) && free(q.x, q.z, 0.7))) continue;
      centers.push([cx, cz]); for (const q of ring) add({ ...q, y: Math.max(t.y || 0, npcFloor(room, q.x, q.z, t.y)) + .03 * (t.s || 1), act: 'dance' }); left -= n;
    }
  }
  // стойка: на табуретах сидят (лицом к стойке), между табуретами пьют стоя
  if (R) {
    const toBar = Math.atan2(R.nv.x * side, R.nv.y * side) + Math.PI, b0 = R.list[0], top = R.y + (b0.def.top ?? b0.def.h) * (b0.s || 1);
    const order = stools.slice().sort(() => rng() - 0.5);
    // на барном стуле сидят на краю сиденья, ближе к стойке: иначе до столешницы не дотянуться (руки палками)
    for (const s of order.slice(0, Math.ceil(order.length * 0.4))) add({ x: s.x - R.nv.x * side * 0.06, y: s.y || 0, z: s.z - R.nv.y * side * 0.06, rot: toBar, act: 'sit', seat: (s.def?.h || 0.8) * (s.s || 1), seatKind: 'stool', surf: top });
    const ts = stools.map((s) => (s.x - R.c.x) * R.ax.x + (s.z - R.c.y) * R.ax.y).sort((a, b) => a - b);
    for (let i = 0; i + 1 < ts.length && out.filter((q) => q.act === 'bar').length < 2; i++) {
      if (ts[i + 1] - ts[i] < 1.2 || rng() < 0.4) continue;
      const t = (ts[i] + ts[i + 1]) / 2, x = R.c.x + R.ax.x * t + R.nv.x * side * 0.64, z = R.c.y + R.ax.y * t + R.nv.y * side * 0.64;
      if (free(x, z, 0.6)) add({ x, y: R.y, z, rot: toBar + (rng() - 0.5) * 0.3, act: 'bar', surf: top });
    }
  }
  // пары у высоких столиков: друг напротив друга, лицом к столику
  const tables = P.filter((p) => p.id === 'table_round').sort(() => rng() - 0.5);
  for (const t of tables.slice(0, 2)) {
    const a = rng() * Math.PI, dx = Math.cos(a) * 0.75, dz = Math.sin(a) * 0.75;
    if (!free(t.x + dx, t.z + dz) || !free(t.x - dx, t.z - dz)) continue;
    add({ x: t.x + dx, y: t.y || 0, z: t.z + dz, rot: face(t.x + dx, t.z + dz, t.x, t.z), act: 'talk' });
    add({ x: t.x - dx, y: t.y || 0, z: t.z - dz, rot: face(t.x - dx, t.z - dz, t.x, t.z), act: 'talk' });
  }
  // пуфы и кресла-мешки: половина занята, лицом к танцполу
  const cx = tiles.length ? tiles.reduce((s, t) => s + t.x, 0) / tiles.length : 0, cz = tiles.length ? tiles.reduce((s, t) => s + t.z, 0) / tiles.length : 0;
  for (const s of P.filter((p) => p.id === 'ottoman' || p.id === 'club_beanbag')) {
    if (rng() < 0.5 || !free(s.x, s.z)) continue;
    add({ x: s.x, y: s.y || 0, z: s.z, rot: face(s.x, s.z, cx, cz), act: 'sit', seat: (s.id === 'ottoman' ? 0.42 : 0.38) * (s.s || 1), seatKind: s.id === 'ottoman' ? 'pouf' : 'bag' });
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
  if (room.club) for (const pr of room.props) pr.nobreak = true;
  if (room.barmanSpot) spawnBarman(room, room.barmanSpot);
  const made = [];
  for (const sp of sps) made.push(spawnPatron(room, sp, rng));
  // пары: болтающие рядом (до 2,2 м) говорят по очереди
  for (const a of made) {
    if (!a || a.act !== 'talk' || a.mate) continue;
    let best = null, bd = 2.2;
    for (const b of made) if (b && b !== a && b.act === 'talk' && !b.mate) { const d = a.pos.distanceTo(b.pos); if (d < bd) { bd = d; best = b; } }
    if (best) { a.mate = best; best.mate = a; a.talkT = 0.5; best.talkT = 99; }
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

export function updateCrowd(dt) {
  const R = W.room; if (!R || !(dt > 0)) return;
  const L = R.crowd, B = R.barman; if (!(L && L.length) && !B) return;
  const ph = beat(dt), p = W.player, fi = fight(), cam = W.camera;
  for (const v of L || []) {
    const near = p ? p.pos.distanceTo(v.pos) : 99;
    if (near > 40) continue;
    // пары: говорят по очереди, 2–5 секунд
    if (v.mate) { v.talkT -= dt; if (v.talkT <= 0 && v.mate.talk <= 0) { v.talk = 2 + Math.random() * 3; v.talkT = v.talk + 0.6 + Math.random() * 1.5; v.mate.talkT = v.talk + 0.3; } }
    v.talk -= dt;
    const talking = v.talk > 0 && !fi, sit = v.act === 'sit';
    v.rig.locomotion(dt, 0, 0, 0, { pose: sit && v.rig.actions.Sit ? 'Sit' : talking && v.rig.actions.Talk ? 'Talk' : undefined });
    v.rig.update(dt);
    v.life.update(dt, { talking, listening: !!v.mate && !talking && !fi, near, work: true, still: true, beat: ph, energy: BT.en, cower: fi && !sit });
    // согнутые колени (танец, пригнулась в бою): тело ниже ровно настолько, чтобы стопы стояли на полу; прыжок — выше
    if (sit) v.group.position.y = v.y0 - supportHeight(v);
    else if (v.act === 'dance') v.group.position.y = v.y0 + v.ankle - supportHeight(v) + v.life.hop;
    else v.group.position.y = v.y0 - v.life.drop + v.life.hop;
    // танцор чуть поворачивается, а не стоит столбом
    if (v.act === 'dance') v.group.rotation.y = v.rot + 0.12 * Math.sin(v.life.t * 0.09);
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
    B.life.update(dt, { talking: B.talk > 0, listening: inShop, near, work: !inShop, still: true, cower: fi, rest: inShop && !fi ? 'barrest' : null, restAt: C ? { y: C.top, z: C.edge - step } : null });
    // в разговоре — шаг к стойке, вместе с позой (life.restW)
    const k = step * (B.life.restW ? B.life.restW * B.life.restW * (3 - 2 * B.life.restW) : 0);
    B.group.position.set(B.pos.x + Math.sin(B.rot) * k, B.pos.y - B.life.drop, B.pos.z + Math.cos(B.rot) * k);
    if (B.jig) B.jig.update(dt);
    if (B.face) { B.face.update(dt); if (B.talk <= 0 && B._mouth) { B._mouth = false; B.face.setMouth('rest'); } }
    if (p && !fi && (inShop || near < 6)) B.rig.headLook(inShop ? cam.position : p.headPos(), 0.75, 0.9);
  }
}
