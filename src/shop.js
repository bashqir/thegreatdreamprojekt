import { dressGuest } from './club-style.js';
import { buildProp } from './props.js';
import { dressHangaku, barSpot } from './hangaku-face.js';
// Продавцы-андроиды за прилавком: Рябь, Искра, Эхо. Диалог с наездом камеры на лицо,
// 3+ лота (больше — с «Барыгой»/«Коллекционером»), пополнение патронов и аптечек, лот со случайной модификацией.
import { addAmmo } from './ammo.js';
import { setHints, HINT } from './hints.js';
import * as THREE from 'three';
import { W } from './state.js';
import { ASSETS } from './assets.js';
import { Rig } from './character.js';
import { audio } from './audio.js';
import { input } from './input.js';
import { hud } from './hud.js';
import { BUFFS, BUFF_BY_ID, applyBuff, shopPrice, rollGunDrop, makeLootGun } from './roguelite.js';
import { GUNS, gunPrice, rollAffix, AFFIXES } from './weapons.js';
import { newUid, autoPlace, iconURL, ITEMS, CAT } from './loot.js';
import { makeRng, dampAngle } from './util.js';
import { walkOf } from './hideout.js';
import { attachDialogueFace } from './dialogue-faces.js';
import { Life } from './life.js';
import { dlgOf, resolve, textOf, optsOf, act, bark, charOf, speaker, STORY_VARS, STORY_COND } from './storydata.js';
import { loadRaid, saveRaid } from './raid.js';
import { jackiePrice } from './jackie.js';
import { updateCrowd, supportHeight, surfNear } from './crowd.js';
import { freshLine, FRESH_OF, FRESH_BONUS } from './fresh.js';

const $ = (id) => document.getElementById(id);
// продавцы рейда: модель → персонаж из data/story.json. Имя, подпись, цвет, голос (voice) и реплики (barks) —
// в редакторе сюжета, вкладка «Торговцы». res — её можно позвать жить в Убежище, builds — что тогда можно построить
export const VENDORS = {
  Ripple: { key: 'ripple' },
  Cinder: { key: 'cinder' },
  Echo: { key: 'echo' },
  Wick: { key: 'wick', res: 'wick', builds: 'Оружейную' },
  Patch: { key: 'patch', res: 'patch', builds: 'Фабрикатор' },
  // барменша клуба INSOMNIA Джеки (автор 2026-12-09, crowd.js): персонаж jackie в story.json; нет его — имя, подпись и цвет отсюда
  Jackie: { key: 'jackie', nm: 'Джеки', role: 'бар INSOMNIA', col: '#5fe0d0', voice: 1.25 },
  Medic: { key: 'jackie', nm: 'Джеки', role: 'бар INSOMNIA', col: '#5fe0d0', voice: 1.25 },
};
export const vdef = (model) => {
  const V = VENDORS[model] || { key: String(model).toLowerCase() }, C = charOf(V.key), own = C.nm === V.key;
  return { ...V, nm: own && V.nm ? V.nm : C.nm, role: (own ? V.role : C.role) || '', col: own && V.col ? V.col : C.col, pitch: +(own ? V.voice : C.voice) || 1.2 };
};
const meta = () => (W.run && W.run.meta) || loadRaid();
const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };

// ---------------------------------------------------------------- продавец в комнате
import { npcFloor } from './npc-floor.js';
function sellerDef(v){
  const def=vdef(v.anonymous?(v.kind==='wshop'?'Cinder':'Ripple'):v.model);
  if(!v.anonymous)return def;
  return {...def,nm:v.kind==='wshop'?'Торговец оружием':'Торговец',role:'',pitch:v.pitch};
}
function seatSeller(v,room){
  const {rig,group:g,pos}=v;
  if(!rig.actions.Sit)return;
  const seat=buildProp('stool');
  if(!seat)return;
  seat.position.copy(pos);seat.rotation.y=v.rot;
  room.group.add(seat);
  const height=new THREE.Box3().setFromObject(seat).max.y;
  v.act='sit';
  rig.w.Sit=1;rig.w.Idle=0;
  rig.locomotion(0,0,0,0,{pose:'Sit'});
  rig.update(0);v.life.snap();v.life.workW=1;
  g.updateMatrixWorld(true);
  g.position.y=height-supportHeight(v);
  g.updateMatrixWorld(true);
}

export function spawnVendor(room) {
  const sp = room.vendorSpot; if (!sp) return null;

  const res = (W.run && W.run.meta && W.run.meta.res) || {};
  // жильцы ждут в одной зоне (решение автора 2026-11-25): Латка — за прилавком лавки только в Городе, Фитиль — у оружейного
  // прилавка только на Шоссе; пока их не позвали, они там всегда (лавка на этаже одна и есть всегда — game.js oneLavka)
  const zid = W.zoneId;
  const resHere = sp.kind !== 'wshop' && zid === 'town' && !res.patch && ASSETS.residents.Patch ? 'Patch' : null;
  const wickHere = sp.kind === 'wshop' && zid === 'highway' && !res.wick && ASSETS.residents.Wick;
  const identity = sp.model || resHere || (wickHere ? 'Wick' : null);
  // Story appointments and explicit casts keep their model and recruitment key.
  const anonymous=!identity;
  const appearance=makeRng(room.cell.seed ^ (sp.kind==='wshop'?0x71d903:0x42c537));
  const body=appearance()<.5?'Luna':'Gvozd';
  const model=identity || (ASSETS.residents[body]?body:sp.kind==='wshop'?'Cinder':'Ripple');
  const asset = ASSETS.enemies[model] || ASSETS.residents[model]; if (!asset) return null;
  const rig = new Rig(asset, { ownMaterials: true });
  if(anonymous) dressGuest(rig,model,Math.floor(appearance()*4294967296),true);
  let face = null; try { if (!anonymous && ASSETS.residents[model]) face = attachDialogueFace(rig.root); } catch (e) { face = null; }
  const y = npcFloor(room, sp.x, sp.z, sp.y);
  const g = new THREE.Group(); g.position.set(sp.x, y, sp.z); g.rotation.y = sp.rot; g.add(rig.root);
  room.group.add(g);
  const v = { model, anonymous, rig, face, group: g, pos: g.position.clone(), rot: sp.rot, kind: sp.kind, talk: 0 };
  if(anonymous){v.pitch=(body==='Luna'?1.18:.86)+appearance()*.16;}
  v.def=sellerDef(v);
  g.updateMatrixWorld(true);
  v.life=new Life(rig,{role:anonymous?'stool':model==='Wick'?'wick':model==='Patch'?'patch':'any'});
  if(anonymous)seatSeller(v,room);
  if(!v.act)v.life.role={...v.life.role,work:null};
  room.vendor = v;
  return v;
}
// жилец Убежища (sp: { x, z, rot, model, id, st }): стоит у своей станции
// (катсцены ставят и продавцов рейда — их модели среди врагов, лица для реплик у них нет)
export function hangakuAtBar(room,b){
  if(room.hangaku)return;
  const spot=barSpot(room);
  if(!spot)return;
  const v=spawnResident(room,{...spot,id:'hangaku',model:'Echo',walk:'stay'});
  if(!v)return;
  if(b){
    b.retired=true;b.group.visible=false;
    if(b.ch){W.phys.removeCharacter(b.ch);b.ch=null;}
  }
  v.name='Хангаку';v.rig.root.scale.setScalar(1.1);dressHangaku(v);
  room.hangaku=v;
  (room.guests ||= []).push(v.id);
  if(spot.seat&&v.rig.actions.Sit){
    v.pose='Sit';v.act='sit';v.seatY=spot.y+spot.seat.def.h*(spot.seat.s||1);
    v.life=new Life(v.rig,{role:'stool'});
    v.life.surf=surfNear(room,spot.x,spot.y,spot.z);v.life.workW=1;
    v.rig.w.Sit=1;v.rig.w.Idle=0;
    v.rig.locomotion(0,0,0,0,{pose:'Sit'});v.rig.update(0);v.life.snap();
    v.group.position.y=v.seatY-supportHeight(v);
    if(v.rig.bones.handR){
      v.juice=new THREE.Mesh(new THREE.CylinderGeometry(.046,.037,.13,8),
        new THREE.MeshBasicMaterial({color:0xff9b18}));
      const rim=new THREE.Mesh(new THREE.TorusGeometry(.046,.004,4,8),new THREE.MeshBasicMaterial({color:0xffedb2}));
      rim.rotation.x=Math.PI/2;rim.position.y=.065;v.juice.add(rim);
      v.group.add(v.juice);
    }
  }
}
export function spawnResident(room, sp) {
  const asset = ASSETS.residents[sp.model] || ASSETS.enemies[sp.model]; if (!asset) return null;
  const rig = new Rig(asset, { ownMaterials: true });
  let face = null; try { if (ASSETS.residents[sp.model]) face = attachDialogueFace(rig.root); } catch (e) { face = null; }
  const y = npcFloor(room, sp.x, sp.z, sp.y);
  const g = new THREE.Group(); g.position.set(sp.x, y, sp.z); g.rotation.y = sp.rot || 0; g.add(rig.root); room.group.add(g);
  const v = { model: sp.model, id: sp.id, st: sp.st, rig, face, group: g, pos: g.position.clone(), rot: sp.rot || 0, talk: 0, mt: 0 };
  // прогулки: дом — своя точка (у станции), туда жилец и возвращается
  v.walkMode = walkOf(sp.id, sp.walk); v.wr = sp.wr > 0 ? sp.wr : 4; v.home = { x: sp.x, y, z: sp.z, rot: sp.rot || 0 }; v.atHome = true;
  g.updateMatrixWorld(true); v.life = new Life(rig, { role: sp.id });
  (room.residents ||= []).push(v);
  return v;
}
// открыли станцию — её жилец оживляется: поза разговора, рот шевелится пару секунд
export function residentGreet(stId, sec = 2.2, emo = 'joy') {
  const v = (W.room?.residents || []).find((r) => r.st === stId); if (!v) return;
  v.talk = sec; if (v.face) v.face.setEmotion(emo);
}
const MOUTHS = ['A', 'O', 'EI', 'MBP', 'U', 'rest'];
// ---------------------------------------------------------------- прогулки жильцов (автор 2026-12-01)
// постоит (у своей станции — подольше, за работой), выберет, куда пойти, дойдёт по сетке навигации шагом;
// в зоне — точки в круге вокруг дома, свободно — по всему депо и к чужим станциям. С Санко поговорили или она стоит
// на пути — ждёт. В катсцене не гуляет (катсцена ведёт сама), потом идёт дальше оттуда, где её оставили
const WALK_SPD = 1.2;
const rnd = (a, b) => a + Math.random() * (b - a);
function walkGoal(v) {
  const N = W.nav, H = v.home, homeP = new THREE.Vector3(H.x, H.y, H.z);
  const okAt = (x, z) => { const [i, j] = N.cell(x, z); return N.ok(i, j); };
  if (!v.atHome && Math.random() < 0.45) return { pos: homeP, rot: H.rot, home: true };
  if (v.walkMode === 'free' && Math.random() < 0.4) {
    const st = (W.room.stations || []).filter((s) => s.id !== v.st);
    if (st.length) { const s = st[Math.floor(Math.random() * st.length)], a = Math.random() * Math.PI * 2, x = s.x + Math.cos(a) * 2, z = s.z + Math.sin(a) * 2; if (okAt(x, z)) return { pos: new THREE.Vector3(x, 0, z), rot: Math.atan2(s.x - x, s.z - z) }; }
  }
  for (let k = 0; k < 30; k++) {
    let x, z;
    if (v.walkMode === 'zone') { const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * v.wr; x = H.x + Math.cos(a) * r; z = H.z + Math.sin(a) * r; }
    else { const c = N.randomFree(); x = c.x; z = c.z; }
    if (okAt(x, z) && Math.hypot(x - v.pos.x, z - v.pos.z) > 1.5) return { pos: new THREE.Vector3(x, 0, z), rot: null };
  }
  return null;
}
function wander(v, dt) {
  if (v.cut || !W.nav || !v.walkMode || v.walkMode === 'stay') return 0;
  const p = W.player;
  // разговор, открытая станция, реплика — стоит, и ещё немного после
  if (v.talk > 0 || v.lookTarget) v.hold = 5;
  if (v.hold > 0) { v.hold -= dt; return 0; }
  if (!v.path) {
    if (v.faceTo != null) v.rot = dampAngle(v.rot, v.faceTo, 4, dt);
    v.idleT = (v.idleT ?? rnd(3, 8)) - dt;
    if (v.idleT > 0) return 0;
    v.idleT = undefined;
    const goal = walkGoal(v), path = goal && W.nav.path(v.pos, goal.pos);
    if (!path || !path.length) { v.idleT = rnd(3, 6); return 0; }
    if (goal.home) path.push(goal.pos.clone());
    v.path = path; v.goal = goal; v.faceTo = null; v.atHome = false;
  }
  const nxt = v.path[0], to = new THREE.Vector3(nxt.x - v.pos.x, 0, nxt.z - v.pos.z), L = to.length();
  if (L < 0.2) {
    v.path.shift();
    if (!v.path.length) { const g = v.goal; v.path = null; v.faceTo = g.rot; v.atHome = !!g.home; v.idleT = g.home ? rnd(12, 28) : rnd(4, 10); }
    return 0;
  }
  to.divideScalar(L);
  // Санко на пути — пропустить
  if (p) { const tp = new THREE.Vector3(p.pos.x - v.pos.x, 0, p.pos.z - v.pos.z), dp = tp.length(); if (dp < 1.2 && tp.dot(to) > 0.3 * dp) return 0; }
  v.pos.addScaledVector(to, Math.min(L, WALK_SPD * dt));
  v.pos.y = npcFloor(W.room, v.pos.x, v.pos.z, v.pos.y, true);
  v.rot = dampAngle(v.rot, Math.atan2(to.x, to.z), 7, dt);
  return WALK_SPD / 4;
}
function updateResidents(dt) {
  const p = W.player;
  for (const v of W.room?.residents || []) {
    v.ensureSkin?.();
    v.talk -= dt;
    // в катсцене (v.cut): идёт (walk — доля скорости бега), держит позу (pose), у станции не работает и сама на Санко не оглядывается
    const roam = v.cut ? 0 : wander(v, dt);
    if (!v.cut && v.walkMode && v.walkMode !== 'stay') { v.group.position.copy(v.pos); v.group.rotation.y = v.rot; }
    const wk = v.walk || roam;
    v.rig.locomotion(dt, wk, 0, wk * 4, { pose: wk ? undefined : v.pose && v.rig.actions[v.pose] ? v.pose : v.talk > 0 && v.rig.actions.Talk ? 'Talk' : undefined });
    v.rig.update(dt);
    if(v.seatY)v.group.position.y=v.seatY-supportHeight(v);
    const near = p ? p.pos.distanceTo(v.pos) : 99;
    // жизнь: работа у станции, привычки, жесты, пока говорит, кивки, пока слушает
    if (v.life) v.life.update(dt, { talking: v.talk > 0, listening: !!v.lookTarget, near, work: (!!v.st || !!v.seatY) && !v.cut && v.atHome !== false, still: !wk });
    if(v.juice){
      v.group.worldToLocal(v.rig.bones.handR.getWorldPosition(v.juice.position));
      v.juice.position.y+=.045;
    }
    if (v.face) {
      v.face.update(dt);
      if (v.talk > 0) { v.mt -= dt; if (v.mt <= 0) { v.mt = 0.09 + Math.random() * 0.08; v.face.setMouth(MOUTHS[Math.floor(Math.random() * MOUTHS.length)]); } }
      else if (v.mt !== -9) { v.mt = -9; v.face.setMouth('rest'); v.face.setEmotion('neutral'); }
    }
    // за работой голову не отрывает — смотрит на Санко, только когда та подошла
    if (v.lookTarget) v.rig.headLook(v.lookTarget, 0.9, 1.1); else if (p && near < 7 && !v.cut && !(v.life && v.life.busy)) v.rig.headLook(p.headPos(), 0.75 * (v.life ? 1 - v.life.workW : 1), 0.9);
  }
}
export function updateVendor(dt) {
  updateResidents(dt); updateCrowd(dt);
  const v = W.room?.vendor; if (!v) return;
  v.talk -= dt;
  v.rig.locomotion(dt, 0, 0, 0, { pose: v.act==='sit'?'Sit':v.talk > 0 && v.rig.actions.Talk ? 'Talk' : undefined });
  v.rig.update(dt);
  if (v.life) v.life.update(dt, { talking: v.talk > 0, listening: !!shop, near: W.player ? W.player.pos.distanceTo(v.pos) : 99, work: v.act==='sit', keepSeat: v.act==='sit' });
  if (v.face) { v.face.update(dt); if (v.talk <= 0 && v._mouth) { v._mouth = false; v.face.setMouth('rest'); } }
  const p = W.player;
  if (p && (shop || p.pos.distanceTo(v.pos) < 7)) v.rig.headLook(shop ? W.camera.position : p.headPos(), 0.75, 0.9);
}
export function vendorNear(p) { const v = W.room?.vendor; if (!v) return null; return Math.hypot(p.x - v.pos.x, p.z - v.pos.z) < 3.4 ? v : null; }

// ---------------------------------------------------------------- ассортимент
function planLots(cell, kind) {
  if (cell.lots) return cell.lots;
  const z = W.run.zoneIdx, S = W.player.stats;
  const extra = (W.run.owned.patron ? 1 : 0) + (W.run.owned.collect ? 1 : 0) + (S.luck >= 0.15 ? 1 : 0);
  const n = 3 + extra;
  const lots = [];
  if (kind === 'wshop') {
    const seen = new Set();
    for (let i = 0, g = 0; i < n && g < 40; g++) { const id = rollGunDrop(); if (seen.has(id)) continue; seen.add(id); const gun = makeLootGun(id); lots.push({ kind: 'gun', gun, price: Math.round(gunPrice(id, z) * S.priceMult / 5) * 5 }); i++; }
  } else {
    const ids = []; let g = 0;
    while (ids.length < n && g++ < 80) { const b = BUFFS[Math.floor(Math.random() * BUFFS.length)]; if (!ids.includes(b.id) && (b.stack || !W.run.owned[b.id])) ids.push(b.id); }
    for (const id of ids) lots.push({ kind: 'buff', id, price: shopPrice(id) });
  }
  // случайная модификация — всегда дороже 350
  lots.push({ kind: 'mod', price: Math.round(Math.max(350, (350 + 70 * (z - 1)) * S.priceMult) / 5) * 5 });
  cell.lots = lots;
  return lots;
}
// патроны продаются стаком в инвентарь (ammo.js); некуда класть — «ПОЛНО»
const AMMO_LOT = 50;
const ammoPrice = () => { const S = W.player.stats; const room = Math.max(0, S.ammoMax - S.ammo); return room >= 1 ? Math.max(10, Math.round(AMMO_LOT * (0.9 + 0.15 * W.run.zoneIdx) * S.priceMult / 5) * 5) : 0; };
const medPrice = () => { const S = W.player.stats; const miss = Math.max(0, S.repairMax - S.repair); return miss ? Math.round(miss * (45 + 12 * W.run.zoneIdx) * S.priceMult / 5) * 5 : 0; };

// ---------------------------------------------------------------- бар для разговора: что сейчас есть в продаже (совет Джеки)
// bar:any / bar:heal / bar:ID / bar:БОНУС — такой напиток не продан; {drink_any} {drink_heal} {drink_БОНУС} — его название
const barNow = () => { const b = (shop && shop.v.barman ? shop.v : W.room && W.room.barman); return b && b.lots ? b.lots.filter((l) => l.kind === 'item' && !l.sold) : []; };
const healOf = (id) => { const u = (ITEMS[id] && ITEMS[id].use) || {}; return (u.hp || 0) + (u.regen || 0) * (u.t || 10); };
function barPick(key) {
  const L = barNow(); if (!L.length) return null;
  if (key === 'any') return L[Math.floor(Math.random() * L.length)];
  if (key === 'heal') return L.reduce((a, b) => (healOf(b.id) > healOf(a.id) ? b : a));
  return L.find((l) => l.id === key || FRESH_OF[l.id] === key) || null;
}
STORY_COND.bar = (key) => !!barPick(key);
STORY_VARS.bar = () => barNow().length;
for (const k of ['any', 'heal', ...Object.keys(FRESH_BONUS)]) STORY_VARS['drink_' + k] = () => { const l = barPick(k); return l ? (ITEMS[l.id] || { nm: l.id }).nm : ''; };
// покупки у торговца с разговором считаются в мете (условие count:buy_КЛЮЧ>=N): так оттаивает Джеки
function countBuy(key,drinks=0) {
  if (!dlgOf('shop_' + key) || (W.run && W.run.tutorial)) return;
  const mm=loadRaid();
  if(key==='jackie' && drinks>0)act(mm,['jackie:drinks:'+drinks]);
  act(mm,['count:buy_'+key]); saveRaid(mm); if(W.run) W.run.meta=mm;
}

// ---------------------------------------------------------------- диалог
let shop = null;
export const shopOpen = () => !!shop;
export function openShop(v = W.room?.vendor) {
  if (!v || shop) return;
  const cam = W.camera;
  v.def = sellerDef(v);   // имя, цвет и голос могли поменять в редакторе
  shop = { v, t: 0, from: { p: cam.position.clone(), q: cam.quaternion.clone() }, closing: false, typing: null, hidden: [], camDist: 0, dlg: null, node: null, said: null };
  if (v.rig) v.rig.update(0); clearView();
  if (v.machine && W.player) { W.player.group.visible = false; if (W.player.gunObj) W.player.gunObj.visible = false; }   // у автомата Санко стоит вплотную — в кадре её нет
  if(v.barman)v.inConversation=true;
  W.mode = 'shop'; input.unlock(); hud.prompt(null);
  document.body.classList.add('letterbox');
  $('shopName').textContent = v.def.nm; $('shopName').style.color = v.def.col; $('shopRole').textContent = v.def.role;
  renderLots();
  sayBark('hi');
  $('shopDlg').classList.add('on'); setHints([HINT.buy, HINT.back]);
  audio.cue('click', 'btn1', { vol: .4, rev: .2, rate: .7 });
}
// Джеки (автор 2026-12-09: «более вкусный ракурс»): три четверти с её правой стороны, камера чуть ниже глаз, лицо — в левой
// верхней четверти кадра, над окном реплики и левее списка товара; взгляд в кадр, в сторону списка. На лицо — мягкий свет (barKey)
export const BAR_SHOT = { d: 1.15, side: -0.55, dy: -0.1, nx: -0.42, ny: 0.3 };
function barTarget(v, head, fwd, right) {
  const B = BAR_SHOT, cam = W.camera;
  // Частично оставляем камеру на месте во время наклона к собеседнице.
  const lean=v.life?.lean || 0;
  const pos = head.clone().addScaledVector(fwd, B.d-.105*lean).addScaledVector(right, B.side).add(new THREE.Vector3(0, B.dy, 0));
  if (shop && shop.camDist) { const d = pos.clone().sub(head); pos.copy(head).addScaledVector(d.normalize(), shop.camDist); }
  const m = new THREE.Matrix4().lookAt(pos, head, new THREE.Vector3(0, 1, 0));
  const q = new THREE.Quaternion().setFromRotationMatrix(m);
  // сдвиг лица от центра кадра: поворот камеры вправо и вниз на угол до нужной точки (fov разговора — 40°)
  const tv = Math.tan(THREE.MathUtils.degToRad(40) / 2), th = tv * (cam.aspect || 1.3);
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan(B.nx * th)));
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.atan(B.ny * tv)));
  return { p: pos, q, head };
}
function barKey(dt) {
  const fl = W.flashlight; if (!fl || !shop) return;
  const tg = camTarget(shop.v), cam = W.camera, up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
  fl.position.copy(cam.position).addScaledVector(up, 0.35).addScaledVector(right, -0.25);
  fl.target.position.copy(tg.head); fl.target.updateMatrixWorld();
  fl.color.setHex(0xffd8e8); fl.angle = 0.5; fl.penumbra = 0.8;
  fl.intensity += ((shop.closing ? 0 : 7) - fl.intensity) * Math.min(1, dt * 5);
}
function camTarget(v) {
  const fwd = new THREE.Vector3(Math.sin(v.rot), 0, Math.cos(v.rot)), right = new THREE.Vector3(Math.cos(v.rot), 0, -Math.sin(v.rot));
  // автомат: «лицо» — середина витрины
  const head = v.machine ? v.pos.clone().setY(1.15).addScaledVector(fwd, 0.42) : v.rig.bones.head ? v.rig.bones.head.getWorldPosition(new THREE.Vector3()) : v.pos.clone().setY(1.55);
  if (v.barman) return barTarget(v, head, fwd, right);
  // чуть выше лица — взгляд поверх прилавка и кассы
  const pos = head.clone().addScaledVector(fwd, v.machine ? 2.1 : 1.2).addScaledVector(right, v.machine ? -0.55 : -0.3).add(new THREE.Vector3(0, v.machine ? 0.25 : 0.1, 0));
  if (shop && shop.camDist) { const d = pos.clone().sub(head); pos.copy(head).addScaledVector(d.normalize(), shop.camDist); }
  const m = new THREE.Matrix4().lookAt(pos, head.clone().add(new THREE.Vector3(0, -0.04, 0)).addScaledVector(right, -0.08), new THREE.Vector3(0, 1, 0));
  return { p: pos, q: new THREE.Quaternion().setFromRotationMatrix(m), head };
}
// всё, что встало между камерой и лицом (касса, автомат, ящик), прячем на время разговора;
// от стен камеру подтягиваем ближе к продавцу
function clearView() {
  const tg = camTarget(shop.v), head = tg.head;
  const dir = tg.p.clone().sub(head), dist = dir.length(); dir.normalize();
  const rc = new THREE.Raycaster(head, dir, 0.2, dist + 0.25);
  const props = (W.room.props || []).filter((p) => p.obj && p.obj.visible);
  const roots = props.map((p) => p.obj);
  for (const h of rc.intersectObjects(roots, true)) {
    let o = h.object; while (o && !roots.includes(o)) o = o.parent;
    if (o && !shop.hidden.includes(o)) { o.visible = false; shop.hidden.push(o); }
  }
  // плоский конус вокруг луча: края кадра тоже не должны закрывать лицо (у стойки — только центр: стойка остаётся в кадре)
  for (const off of shop.v.barman ? [] : [[0.18, 0], [-0.18, 0], [0, 0.14], [0, -0.14]]) {
    const r2 = new THREE.Raycaster(head, dir.clone().add(new THREE.Vector3(off[0], off[1], 0)).normalize(), 0.2, dist + 0.2);
    for (const h of r2.intersectObjects(roots, true)) { let o = h.object; while (o && !roots.includes(o)) o = o.parent; if (o && !shop.hidden.includes(o)) { o.visible = false; shop.hidden.push(o); } }
  }
  const statics = W.room.group.children.filter((o) => o.isMesh);
  const sh = rc.intersectObjects(statics, false)[0];
  if (sh && sh.distance < dist) shop.camDist = Math.max(0.5, sh.distance - 0.18);
}
export function updateShop(dt) {
  if (!shop) return;
  updateVendor(dt);
  shop.t += dt;
  if (shop.v.barman) barKey(dt);
  const tg = camTarget(shop.v), cam = W.camera;
  if (!shop.closing) {
    const k = ease(shop.t / 0.75);
    cam.position.lerpVectors(shop.from.p, tg.p, k); cam.quaternion.slerpQuaternions(shop.from.q, tg.q, k);
    if (cam.fov !== 40 + (1 - k) * 30) { cam.fov = 70 - k * 30; cam.updateProjectionMatrix(); }
  } else {
    const k = ease(shop.t / 0.45);
    cam.position.lerpVectors(tg.p, shop.back.p, k); cam.quaternion.slerpQuaternions(tg.q, shop.back.q, k);
    cam.fov = 40 + k * 30; cam.updateProjectionMatrix();
    if (k >= 1) { for (const o of shop.hidden) o.visible = true; if (shop.v.machine && W.player) { W.player.group.visible = true; if (W.player.gunObj) W.player.gunObj.visible = true; } shop = null; W.mode = 'play'; input.lock($('gl')); }
  }
}
export function closeShop() {
  if (!shop || shop.closing) return;
  sayBark('bye');
  const p = W.player, cam = W.camera;
  // вернуть камеру туда, где её поставит игровой контроллер
  const save = { p: cam.position.clone(), q: cam.quaternion.clone() };
  p.updateCamera(cam, 0); const back = { p: cam.position.clone(), q: cam.quaternion.clone() };
  cam.position.copy(save.p); cam.quaternion.copy(save.q);
  if(shop.v.barman)shop.v.inConversation=false;
  shop.closing = true; shop.t = 0; shop.back = back;
  document.body.classList.remove('letterbox');
  $('shopDlg').classList.remove('on'); setHints(null);
  audio.cue('tick', 'btn0', { vol: .3, rev: .1, rate: .8 });
}
// реплика торговца на случай (hi, buy, broke, bye) — из story.json; нет подходящей — молчит
function sayBark(kind) { if (!shop) return; const t = bark(meta(), shop.v.def.key, kind); if (t) say(t); }
// печать реплики по буквам с «голосом»; hero — говорит Санко (имя перед репликой, рот продавца не двигается)
let typing = null;
function say(text, hero = false) {
  const el = $('shopLine'); if (!shop) return;
  if (typing) clearInterval(typing);
  let i = 0; el.textContent = '';
  const pre = hero ? `${charOf('hero').nm}: ` : '';
  if (!hero) shop.v.talk = Math.max(1.2, text.length * 0.035);
  const pitch = hero ? 1.3 : shop.v.def.pitch;
  const speak = audio.dialogue(hero ? 'hero' : shop.v.def.key, text, hero ? undefined : pitch);
  let clock = 0;
  if (!hero && speak) shop.v.talk = speak.seconds;
  const h = typing = setInterval(() => {
    if (!shop) { clearInterval(h); typing = null; return; }
    clock++;
    const shown = speak ? speak.visible(clock) : clock;
    if (shown === i) return;
    i = shown;
    el.textContent = pre + text.slice(0, i);
    const mouth = speak && speak(clock);
    if (!speak && i % 2 === 0 && /[а-яa-z]/i.test(text[i - 1] || '')) audio.play('btn0', { vol: .12, rev: .05, jit: 0, rate: pitch * (0.85 + Math.random() * 0.4) });
    // рот — с той же частотой, что у жильцов Убежища, Санко и Канны (раз в 0,08–0,17 с), а не на каждой букве (28 мс — было втрое быстрее)
    if (!hero && shop && shop.v.face && (mouth || performance.now() >= (shop.v._mNext || 0))) { const ch = (text[i - 1] || '').toLowerCase(); shop.v._mNext = performance.now() + 80 + Math.random() * 90; shop.v._mouth = true; shop.v.face.setMouth(mouth || (/[аяa]/.test(ch) ? 'A' : /[еэиыieё]/.test(ch) ? 'EI' : /[оo]/.test(ch) ? 'O' : /[уюu]/.test(ch) ? 'U' : /[мбпmbp]/.test(ch) ? 'MBP' : /[а-яёa-z]/.test(ch) ? (Math.random() < 0.5 ? 'EI' : 'A') : 'rest')); }
    if (i >= text.length) { clearInterval(h); if (typing === h) typing = null; }
  }, 28);
}
function lotView(l) {
  if (l.kind === 'buff') { const b = BUFF_BY_ID[l.id]; return { ic: `<div class="lic emo">${b.ic}</div>`, nm: b.nm, ds: b.ds }; }
  if (l.kind === 'gun') { const d = GUNS[l.gun.id]; const mods = [...(l.gun.affixes || []).map((a) => AFFIXES[a]?.nm), ...(l.gun.defects || [])].filter(Boolean); return { ic: `<img class="lic" src="${iconURL({ id: 'gun', gun: l.gun.id })}">`, nm: d.nm, ds: `маг. ${d.mag || '∞'} · ${d.rate}/с${mods.length ? ' · ' + mods.join(', ') : ''}` }; }
  if (l.kind === 'mod') return { ic: '<div class="lic emo q">?</div>', nm: 'Случайная модификация', ds: 'Неизвестный модуль: аффикс для ствола в руках или редкий баф. Как повезёт.' };
  if (l.kind === 'ammo') return { ic: `<img class="lic" src="${iconURL({ id: 'ammo' })}">`, nm: `Патроны ×${AMMO_LOT}`, ds: 'Для всех стволов, кроме электро' };
  if (l.kind === 'med') return { ic: `<img class="lic" src="${iconURL({ id: 'repair' })}">`, nm: 'Пополнить ремкомплекты', ds: 'Ремкомплекты до максимума' };
  if (l.kind === 'item' && l.fresh) { const d = ITEMS[l.id] || { nm: l.id }; return { ic: `<img class="lic" src="${iconURL({ id: l.id })}">`, nm: d.nm + (l.n > 1 ? ` ×${l.n}` : ''), ds: `Свежий · ${freshLine(l.id, d.use)}` }; }
  if (l.kind === 'item') { const d = ITEMS[l.id] || { nm: l.id }; return { ic: `<img class="lic" src="${iconURL({ id: l.id })}">`, nm: d.nm + (l.n > 1 ? ` ×${l.n}` : ''), ds: d.use ? `${d.use.nm}${d.use.hp ? ' · +' + d.use.hp + ' HP' : ''}${d.use.ammo ? ' · +' + d.use.ammo + ' патронов' : ''}` : `${(CAT[d.cat] || {}).nm || ''}` }; }
  return { ic: '', nm: '?', ds: '' };
}
function lotPrice(l){
  return shop.v.barman && l.fresh ? jackiePrice(meta(),l.price) : l.price;
}
function renderLots() {
  if (!shop) return;
  if (shop.node) { renderTalk(); return; }
  const cell = W.room.cell, lots = shop.v.lots || planLots(cell, shop.v.kind);
  const box = $('shopLots'); box.innerHTML = '';
  // разговоры из данных: shop_<ключ> — с любым торговцем, recruit_<ключ> — позвать в Убежище (пока не позвали)
  const K = shop.v.def.key, R = shop.v.def.res, recruited = R && ((W.run.meta && W.run.meta.res) || {})[R];
  const talks = [];
  if (dlgOf('shop_' + K)) talks.push(['shop_' + K, 'Поговорить', shop.v.def.role || '']);
  if (R && !recruited && dlgOf('recruit_' + K)) talks.push(['recruit_' + K, talks.length ? 'Позвать в Убежище' : 'Поговорить', `${shop.v.def.nm} могла бы жить в Убежище`]);
  for (const [id, nm, sub] of talks) {
    const d = document.createElement('div'); d.className = 'lot svc';
    d.innerHTML = `<div class="lic emo">💬</div><div class="lnm"><b>${nm}</b><small>${sub}</small></div><div class="lpr">›</div>`;
    d.onmouseenter = () => audio.cue('hover', 'btn0', { vol: .15, rev: 0 });
    d.onclick = () => { audio.cue('click', 'btn1', { vol: .3, rev: .1 }); shop.dlg = id; shop.node = dlgOf(id).start || 'root'; shop.said = null; renderLots(); }; box.appendChild(d);
  }
  const S = W.player.stats;
  // у автомата патроны — среди его пяти товаров, аптечек нет
  const svc = shop.v.lots ? [] : [{ kind: 'ammo', price: ammoPrice() }, { kind: 'med', price: medPrice() }];
  for (const l of lots) if (l.kind === 'ammo') l.price = ammoPrice();
  for (const l of [...lots, ...svc]) {
    const vw = lotView(l);
    const d = document.createElement('div');
    const full = (l.kind === 'ammo' || l.kind === 'med') && !l.price;
    d.className = 'lot' + (l.sold ? ' sold' : '') + (full ? ' sold' : '') + (l.kind === 'mod' ? ' mod' : '') + (l.kind === 'ammo' || l.kind === 'med' ? ' svc' : '');
    d.innerHTML = `${vw.ic}<div class="lnm"><b>${vw.nm}</b><small>${vw.ds}</small></div><div class="lpr">${l.sold ? 'ПРОДАНО' : full ? 'ПОЛНО' : `${lotPrice(l)} ◉`}</div>`;
    if (!l.sold && !full) d.onclick = () => buy(l);
    d.onmouseenter = () => audio.cue('hover', 'btn0', { vol: .15, rev: 0 });
    box.appendChild(d);
  }
  $('shopCoins').textContent = `${W.run.coins} ◉`;
}
function buy(l) {
  const v = shop.v, S = W.player.stats, p = W.player;
  const price=lotPrice(l); let drinks=0;
  if (W.run.coins < price) { sayBark('broke'); audio.play('empty', { vol: .6 }); return; }
  W.run.coins -= price; audio.play('buy', { vol: .8 });
  if (l.kind === 'buff') { applyBuff(l.id); l.sold = true; const b = BUFF_BY_ID[l.id]; hud.toast(`${b.ic} ${b.nm}: ${b.ds}`); hud.buffs(); }
  else if (l.kind === 'gun') { l.sold = true; giveGun(l.gun); }
  else if (l.kind === 'mod') { l.sold = true; rollMod(); }
  else if (l.kind === 'ammo') { const left = addAmmo(AMMO_LOT); if (left) W.run.coins += Math.round(l.price * left / AMMO_LOT); hud.toast(left ? `Влезло ${AMMO_LOT - left} патронов` : `Патроны ×${AMMO_LOT}`); audio.play('bulletin', { vol: .7 }); }
  else if (l.kind === 'med') { S.repair = S.repairMax; hud.toast('Ремкомплекты пополнены'); audio.play('repair', { vol: .7 }); }
  else if (l.kind === 'item') {   // в карманы, потом в рюкзак; не влезло — деньги за невлезшее назад
    const n = l.n || 1, put = giveItems(l.id, n, l.fresh);
    if (!put) { W.run.coins += price; hud.toast('Некуда положить'); audio.play('empty', { vol: .6 }); renderLots(); hud.update(); return; }
    if(v.barman && l.fresh)drinks=put;
    if (put < n) { const back = Math.round(price * (n - put) / n); W.run.coins += back; l.price = drinks ? Math.round(l.price * (n - put) / n) : l.price - back; l.n = n - put; hud.toast(`Влезло ${put} из ${n}`); }
    else l.sold = true;
    hud.toast(`${ITEMS[l.id].nm}${put > 1 ? ' ×' + put : ''} в карманах`);
  }
  countBuy(v.def.key,drinks);
  sayBark('buy');
  hud.update(); renderLots();
}
function giveItems(id, n, fresh = 0) {
  const inv = W.run && W.run.inv; if (!inv) return 0; let put = 0;
  for (let i = 0; i < n; i++) { const it = { uid: newUid(), id, x: 0, y: 0, r: 0 }; if (fresh) it.fresh = 1; if ((inv.pockets && autoPlace(inv.pockets, it)) || (inv.backpack && autoPlace(inv.backpack, it))) put++; else break; }
  return put;
}
// ---------------------------------------------------------------- торговый автомат: та же лавка, камера — на витрину
// Всегда 5 товаров: еда ×3, напиток ×3, патроны до полного запаса, два разных хлама. Ассортимент держится, пока длится рейд
// (cell.vend). Обучение кладёт туда свой (tutorial.js: только рикошетница). Реплики — персонаж vending в story.json.
const FOOD = ['fish', 'yakitori', 'curry_tin', 'saba', 'ration_a01', 'maint_jelly', 'energy_gum'], DRINK = ['tushonka', 'water', 'vodka', 'ion_charge', 'adrena', 'ramune', 'melon_soda', 'sakura_cola', 'beer_z', 'beer_dark', 'chuhai', 'green_tea', 'can_coffee'];
// цена в монетах: еда и питьё — полцены, хлам — полная (сколько монет, столько кредитов дадут в Убежище: перепродажей не наживёшься)
const coinPrice = (id, n, k = 0.5) => Math.max(10, Math.round(((ITEMS[id] && ITEMS[id].price) || 20) * n * k * ((W.player && W.player.stats.priceMult) || 1) / 5) * 5);
export function machineLots() {
  const pk = (a) => a[Math.floor(Math.random() * a.length)], J = Object.keys(ITEMS).filter((k) => ITEMS[k].cat === 'junk');
  const f = pk(FOOD), d = pk(DRINK), j1 = pk(J); let j2 = pk(J); for (let g = 0; g < 12 && j2 === j1; g++) j2 = pk(J);
  return [{ kind: 'item', id: f, n: 3, price: coinPrice(f, 3) }, { kind: 'item', id: d, n: 3, price: coinPrice(d, 3) }, { kind: 'ammo', price: 0 }, { kind: 'item', id: j1, n: 1, price: coinPrice(j1, 1, 1) }, { kind: 'item', id: j2, n: 1, price: coinPrice(j2, 1, 1) }];
}
// бар клуба (автор 2026-12-09): шесть разных свежих напитков, каждого от 1 до 3 банок; держится, пока длится рейд (cell.barLots)
export function barLots() {
  const ids = [...DRINK].sort(() => Math.random() - 0.5).slice(0, 6);
  return ids.map((id) => { const n = 1 + Math.floor(Math.random() * 3); return { kind: 'item', id, n, fresh: 1, price: coinPrice(id, n, 1) }; });
}
export const vendKey = (pr) => 'v' + Math.round(pr.x * 10) + '_' + Math.round(pr.z * 10);
export function openVending(pr) {
  if (shop || !W.room || !pr) return;
  const c = W.room.cell, key = vendKey(pr);
  (c.vend ||= {})[key] ||= machineLots();
  const rot = pr.obj ? pr.obj.rotation.y : pr.r || 0;
  openShop({ model: 'vending', machine: true, rig: null, face: null, group: pr.obj, pos: new THREE.Vector3(pr.x, 0, pr.z), rot, kind: 'vend', talk: 0, lots: c.vend[key] });
}
// ствол: в пустой запасной слот, иначе в рюкзак, иначе — замена в руках
function giveGun(g) {
  const p = W.player, d = GUNS[g.id];
  if (d.slot !== 'electro' && !p.slots.secondary) { p.slots.secondary = g; p.equip('secondary'); hud.toast(`«${d.nm}» в запасном слоте`); return; }
  const it = { uid: newUid(), id: 'gun', gun: g.id, mods: { affixes: g.affixes || [], defects: g.defects || [] }, x: 0, y: 0, r: 0 };
  if (W.run.inv && autoPlace(W.run.inv.backpack, it)) { hud.toast(`«${d.nm}» в рюкзаке`); return; }
  W.hooks.takeGun && W.hooks.takeGun(g);
}
function rollMod() {
  const p = W.player, g = p.gun();
  if (g && Math.random() < 0.7) { const a = rollAffix(g); if (a) { g.affixes.push(a); p.equip(p.active, true); hud.toast(`«${GUNS[g.id].nm}»: ${AFFIXES[a].nm}. ${AFFIXES[a].ds}`, 4000); audio.play('jewel', { vol: .8 }); return; } }
  const pool = BUFFS.filter((b) => ['rare', 'epic', 'legend'].includes(b.rr) && (b.stack || !W.run.owned[b.id]));
  const b = pool.length ? pool[Math.floor(Math.random() * pool.length)] : BUFFS[0];
  applyBuff(b.id); hud.buffs(); hud.toast(`${b.ic} ${b.nm}: ${b.ds}`, 4000); audio.play('jewel', { vol: .8 });
}
// ---------------------------------------------------------------- разговор: дерево реплик из данных (story.json: shop_<ключ>, recruit_<ключ>)
// у варианта нет to — назад к товару; без вариантов — «Дальше» по next. Действия — как в депо, recruit — переезд в Убежище
function renderTalk(depth = 0) {
  const D = dlgOf(shop.dlg), m = meta(), r = D && depth < 8 && resolve(m, D, shop.node);
  if (!r) { endTalk(); return; }
  const n = r.n, sp = speaker(D, n.who);
  if (shop.said !== r.id) {
    shop.said = r.id; say(textOf(m, n), sp.hero);
    if (shop.v.face && !sp.hero) try { shop.v.face.setEmotion(n.emo || 'neutral'); } catch (e) { }
    const was = shop.dlg; runActs(n.do); if (shop.dlg !== was) { renderTalk(depth + 1); return; }   // talk:ДИАЛОГ — перешли в другой
  }
  const box = $('shopLots'); box.innerHTML = '';
  const opts = optsOf(shop.v.barman ? meta() : m, n);
  const row = (text, fn) => {
    const d = document.createElement('div'); d.className = 'lot';
    d.innerHTML = `<div class="lic emo">›</div><div class="lnm"><b>${text}</b></div><div class="lpr"></div>`;
    d.onmouseenter = () => audio.cue('hover', 'btn0', { vol: .15, rev: 0 });
    d.onclick = () => { audio.cue('click', 'btn1', { vol: .3, rev: .1 }); fn(); };
    box.appendChild(d);
  };
  for (const op of opts) row(op.text, () => {
    const was = shop.dlg; runActs(op.do);
    if (shop.dlg !== was) { renderTalk(); return; }
    if (!op.to) { endTalk(); return; }
    shop.node = op.to; renderTalk();
  });
  if (!opts.length) row(n.next ? 'Дальше' : 'К товару', () => { if (!n.next) { endTalk(); return; } shop.node = n.next; renderTalk(); });
}
function endTalk() { shop.dlg = null; shop.node = null; shop.said = null; if (shop.v.face) try { shop.v.face.setEmotion('neutral'); } catch (e) { } renderLots(); }
// действия реплики и ответа: мета сохраняется сразу (как в разговорах в депо); на экран — recruit, toast, talk:ДИАЛОГ
function runActs(list) {
  if (!list || !list.length || !shop) return;
  const mm = loadRaid(), out = act(mm, list); saveRaid(mm); if (W.run) W.run.meta = mm;
  for (const a of out) {
    if (a === 'recruit') recruit(shop.v);
    else if (a.startsWith('toast:')) hud.toast(a.slice(6), 4000);
    else if (a.startsWith('talk:') && dlgOf(a.slice(5))) { shop.dlg = a.slice(5); shop.node = dlgOf(shop.dlg).start; shop.said = null; }
  }
}
// согласилась: живёт в Убежище (сохраняется сразу — даже если рейд кончится гибелью)
function recruit(v) {
  const m = loadRaid(); (m.res ||= {})[v.def.res] = true; saveRaid(m);
  if (W.run.meta) (W.run.meta.res ||= {})[v.def.res] = true;
  hud.toast(`${v.def.nm} переедет в Убежище`, 5000); audio.play('jewel', { vol: .8 });
}
addEventListener('keydown', (e) => { if (!shop || shop.closing) return; if (e.code === 'Escape' || input.matches('use',e.code) && shop.t > 0.4) { e.preventDefault(); closeShop(); } });
