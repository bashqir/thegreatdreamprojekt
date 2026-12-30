// Вещи на полу (решение автора 2026-12-09). Контейнеры больше не открываются: разбила ногой — хабар высыпался на пол.
// Навела прицел на вещь — выноска как у Терминатора: скобки вокруг вещи, линия к окошку с крутящейся моделью и названием.
// Подсказок нет: только модель и имя; далеко — выноска тусклая, рядом — яркая, E подбирает.
// Состояние комнаты: cell.state.floor — записи { it, x, y, z, ry, on }; on — ключ реквизита, на котором лежит (сломали — падает).
// Зоны лута (редактор «Зона лута», tpl.js → room.lootZones): вещи появляются внутри прямоугольника, на столе — на столешнице.
import * as THREE from 'three';
import { input } from './input.js';
import { dropMark } from './loot-art.js';
import { W } from './state.js';
import { itemModel, itemName, itemColor, itemPrice, isGun, isImp, rollItems, autoPlace, newUid, ITEMS, baseDims } from './loot.js';
import { GUNS, newGun } from './weapons.js';
import { GROUPS } from './physics.js';
import { audio } from './audio.js';
import { hud } from './hud.js';
import { PIX, smallText } from './pixui.js';
import { makeRng } from './util.js';
import { addAmmo, isAmmo, ammoN } from './ammo.js';
import { applyItemUse } from './itemuse.js';

const REACH = 2.3, SEE = 9, GRAV = 14;
const DOWN = new THREE.Vector3(0, -1, 0), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3();

// ---------------------------------------------------------------- модели вещей
// заготовка на вид вещи: модель лежит на полу (низ на нуле), мелочь чуть крупнее, чтобы её было видно в PS1-разрешении
const protos = new Map();
const keyOf = (it) => (isGun(it) ? 'g:' + it.gun : isImp(it) ? 'm:' + it.im.tier : 'i:' + it.id);
function protoOf(it) {
  const k = keyOf(it); if (protos.has(k)) return protos.get(k);
  let P = null;
  try {
    const { obj } = itemModel(it);
    const inner = new THREE.Group(); inner.add(obj);
    if (isGun(it)) inner.rotation.x = Math.PI / 2;   // ствол лежит на боку (у модели из itemModel ствол вдоль X)
    else {
      const b0 = new THREE.Box3().setFromObject(inner), s0 = b0.getSize(V1);
      if (s0.z < s0.y * 0.45 && s0.z < s0.x * 0.6) inner.rotation.x = -Math.PI / 2;   // плоское (телефон, карта, кассета) — лицом вверх; бутылка стоит
    }
    inner.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(inner), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const big = Math.max(size.x, size.y, size.z), sc = isGun(it) ? 1 : THREE.MathUtils.clamp(0.2 / Math.max(0.01, big), 1, 2.2);
    const root = new THREE.Group(); root.add(inner);
    inner.position.set(-c.x, -box.min.y, -c.z);
    root.scale.setScalar(sc);
    P = { root, h: size.y * sc, r: Math.max(size.x, size.z) * sc / 2 };
  } catch (e) { console.warn('floor item', k, e); }
  protos.set(k, P); return P;
}
// блик: редкая короткая вспышка над вещью, чтобы её было видно издалека (без мерцания — ровный огонёк)
let glintTex = null;
function glint() {
  if (!glintTex) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 16; const g = cv.getContext('2d');
    const gr = g.createRadialGradient(8, 8, 0, 8, 8, 8); gr.addColorStop(0, 'rgba(255,250,230,1)'); gr.addColorStop(.35, 'rgba(255,220,150,.5)'); gr.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 16, 16); g.fillStyle = 'rgba(255,255,240,.9)'; g.fillRect(7, 1, 2, 14); g.fillRect(1, 7, 14, 2);
    glintTex = new THREE.CanvasTexture(cv); glintTex.magFilter = THREE.NearestFilter;
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(0.16); return s;
}

// ---------------------------------------------------------------- пол и поверхности
function floorAt(x, y, z) {
  if (!W.phys) return 0;
  const h = W.phys.ray(V3.set(x, y + 0.5, z), DOWN, 6, GROUPS.rayStatic);
  return h && h.normal.y > 0.6 ? h.point.y : Math.max(0, y - 6);
}
// реквизит, на котором можно лежать: точка над его площадью, верх в пределах высоты зоны.
// Зона на полу (y0 = 0) — как раньше, самая высокая поверхность в пределах 1,7 м над полом.
// Зона на высоте (y0 > 0) целится в поверхность примерно на своей высоте — столешницу, полку;
// поверхность у самой высоты важнее любой более высокой запасной. Нет своей — запасная выше (как зона на полу).
// Верх берётся как top, а у мебели без него (обычный стол, диван) — по высоте модели: иначе вещь падала внутрь.
function surfaceAt(room, x, z, y0 = 0) {
  let best = null, top = -1, bestScore = -1e9;
  const lo = y0 > 0 ? y0 - 0.4 : 0.2;
  for (const pr of room.props) {
    if (!pr.alive || !pr.def) continue;
    const d = pr.def, t = d.top ?? d.h; if (t == null) continue;
    const s = pr.s || 1, py = (pr.y || 0) + t * s; if (py < lo || py > y0 + 1.7) continue;
    const c = Math.cos(pr.rot || 0), sn = Math.sin(pr.rot || 0), dx = x - pr.x, dz = z - pr.z;
    const lx = dx * c - dz * sn, lz = dx * sn + dz * c;
    if (Math.abs(lx) > d.w / 2 * s - 0.04 || Math.abs(lz) > d.d / 2 * s - 0.04) continue;
    const score = y0 > 0 && py <= y0 + 0.4 ? 1000 - Math.abs(py - y0) : py;
    if (score <= bestScore) continue;
    best = pr; top = py; bestScore = score;
  }
  return best ? { pr: best, y: top } : null;
}

// ---------------------------------------------------------------- вещи комнаты
const live = () => (W.room && W.room.floor) || [];
// Один материал на одинаковую цену и редкость, глубина закрывает метки за стеной.
const prices = new Map();
function priceTag(it) {
  const price = itemPrice(it), col = itemColor(it), key = price + col;
  if (!prices.has(key)) {
    const map = new THREE.CanvasTexture(smallText(price + ' КР', col));
    map.colorSpace = THREE.SRGBColorSpace;
    map.magFilter = map.minFilter = THREE.NearestFilter;
    prices.set(key,new THREE.SpriteMaterial({map,depthWrite:false}));
  }
  const tag = new THREE.Sprite(prices.get(key));
  const img = tag.material.map.image;
  tag.scale.set(img.width*.02,img.height*.02,1);
  return tag;
}
function addMesh(room, rec, vel = null) {
  const P = protoOf(rec.it); if (!P) return null;
  const g = new THREE.Group(); g.add(P.root.clone());
  g.position.set(rec.x, rec.y, rec.z); g.rotation.y = rec.ry || 0;
  const gl = glint();
  gl.visible = false;
  gl.position.set(0,P.h + .12,0); g.add(gl);
  const mark = rec.enemyDrop ? dropMark(isAmmo(rec.it) ? 'ammo' : 'parts', P.h + .23) : null;
  if (mark) g.add(mark);
  room.group.add(g);
  const f = { rec, mesh: g, gl, mark, P, vel: vel ? vel.clone() : null, t: Math.random() * 9, spin: vel ? (Math.random() - 0.5) * 8 : 0 };
  if (rec.on) {
    const support = room.props.find(pr => pr.key === rec.on && pr.alive);
    if (support) bindSupport(f, support);
    else release(f);
  } else if (rec.airborne && !vel) release(f);
  rec.airborne = !!f.vel;
  (room.floor ||= []).push(f);
  return f;
}
function addRec(room, it, x, y, z, o = {}) {
  it.hid = false; delete it.x0;
  const st = room.cell.state; st.floor ||= [];
  const rec = { it, x, y, z, enemyDrop: !!o.enemyDrop, ry: o.ry ?? Math.random() * Math.PI * 2, on: o.on || null };
  st.floor.push(rec);
  return addMesh(room, rec, o.vel || null);
}
function removeFloor(f) {
  const room = W.room; if (!room) return;
  room.group.remove(f.mesh);
  const i = room.floor.indexOf(f); if (i >= 0) room.floor.splice(i, 1);
  const L = room.cell.state.floor || [], j = L.indexOf(f.rec); if (j >= 0) L.splice(j, 1);
  if (T.cur === f) T.cur = null;
}
// высыпать вещи из точки: разлетаются от dir (к Санко) и падают на пол
export function spill(items, pos, dir = null, enemyDrop = false) {
  const room = W.room; if (!room || !items.length) return;
  items.forEach((it, i) => {
    const a = (dir ? Math.atan2(dir.x, dir.z) + Math.PI : Math.random() * 6.28) + (Math.random() - 0.5) * 2.2 + i * 0.4;
    const sp = 1.2 + Math.random() * 1.6;
    const vel = new THREE.Vector3(Math.sin(a) * sp, 2.4 + Math.random() * 1.6, Math.cos(a) * sp);
    addRec(room, it, pos.x + (Math.random() - 0.5) * 0.3, pos.y + 0.1, pos.z + (Math.random() - 0.5) * 0.3, { vel, enemyDrop });
  });
}
// выбросить из инвентаря: перед Санко, лёгким броском
export function dropItem(it) {
  const p = W.player, room = W.room; if (!p || !room || (W.run && W.run.hub)) return false;
  const fw = p.forward(), a = Math.atan2(fw.x, fw.z) + (Math.random() - 0.5) * 0.6;
  const vel = new THREE.Vector3(Math.sin(a) * 1.6, 2, Math.cos(a) * 1.6);
  addRec(room, it, p.pos.x + fw.x * 0.45, p.pos.y + 1.1, p.pos.z + fw.z * 0.45, { vel });
  audio.play('swap1', { vol: 0.35, rate: 0.9 });
  return true;
}

// ---------------------------------------------------------------- зоны лута
// без зон из редактора: иногда пара вещей на случайном столе или тумбе
const NO_AUTO = new Set(['boss', 'shop', 'wshop', 'start', 'point', 'hub', 'tutorial']);
function autoZones(room, rng) {
  if (NO_AUTO.has(room.cell.type) || rng() > 0.45) return [];
  const cand = room.props.filter((pr) => {
    const d = pr.def, s = pr.s || 1; if (!pr.alive || !d || d.dyn || d.interact || d.top == null) return false;
    if ((d.tags || []).includes('club')) return false;
    return d.top * s >= 0.45 && d.top * s <= 1.25 && d.w * s >= 0.45 && d.d * s >= 0.35;
  });
  if (!cand.length) return [];
  const out = [], k = rng() < 0.15 ? 2 : 1;
  for (let i = 0; i < k && cand.length; i++) {
    const pr = cand.splice(Math.floor(rng() * cand.length), 1)[0], d = pr.def, s = pr.s || 1;
    out.push({ x: pr.x, z: pr.z, rot: pr.rot || 0, w: Math.max(0.1, d.w * s - 0.3), d: Math.max(0.1, d.d * s - 0.3), y: pr.y || 0, n: [1, 2], tag: 'any', chance: 1 });
  }
  return out;
}
function rollZones(room) {
  const st = room.cell.state; if (st.zonesRolled) return; st.zonesRolled = true;
  const rng = makeRng(((room.cell.seed >>> 0) + 4243) >>> 0);
  const zones = room.lootZones && room.lootZones.length ? room.lootZones : autoZones(room, rng);
  for (const Z of zones) {
    if (rng() >= (Z.chance ?? 1)) continue;
    const [a, b] = Array.isArray(Z.n) ? Z.n : [Z.n ?? 1, Z.n ?? 1];
    const n = Math.max(0, Math.round(a + rng() * (b - a)));
    const items = rollItems(Z.tag || 'any', n, W.zoneId, (W.run && W.run.zoneIdx) || 1, rng);
    const c = Math.cos(Z.rot || 0), s = Math.sin(Z.rot || 0);
    for (const it of items) {
      const lx = (rng() - 0.5) * Z.w, lz = (rng() - 0.5) * Z.d;
      const x = Z.x + lx * c + lz * s, z = Z.z - lx * s + lz * c;
      const S = surfaceAt(room, x, z, Z.y || 0);
      const y = S ? S.y : floorAt(x, (Z.y || 0) + 1.2, z);
      addRec(room, it, x, y, z, { on: S ? S.pr.key : null, ry: rng() * 6.28 });
    }
  }
}
// вход в комнату: вещи, что лежали, и вещи зон (один раз за рейд)
export function setupFloor(room) {
  room.floor = [];
  const st = room.cell.state;
  for (const rec of st.floor || []) addMesh(room, rec);
  if (!room.cell.hub) rollZones(room);
}
// В состоянии комнаты остаётся ключ, ссылки на тела живут только до выхода из комнаты.
function bindSupport(f, pr) {
  f.rec.on = pr.key;
  f.support = pr;
  f.origin = pr.obj.position.clone();
  f.rotation = pr.obj.quaternion.clone();
}
function release(f, dir = null) {
  f.support = null; f.sounded = false;
  f.rec.on = null;
  f.rec.airborne = true;
  f.air = 0;
  const a = Math.random() * Math.PI * 2;
  f.vel = new THREE.Vector3(Math.cos(a) * .55, .85, Math.sin(a) * .55);
  if (dir) { f.vel.x += dir.x * 2.4; f.vel.z += dir.z * 2.4; }
  f.spin = (Math.random() - .5) * 9;
}
export function floorPropGone(pr, dir) {
  for (const f of live()) if (f.support === pr) release(f, dir);
}
function checkSupport(f) {
  const pr = f.support, obj = pr.obj;
  if (!pr.alive || !obj?.parent || !obj.visible || pr.rec?.removed) return release(f);
  if (obj.position.distanceToSquared(f.origin) > .035 ** 2 || Math.abs(obj.quaternion.dot(f.rotation)) < .9994) {
    const dir = V2.subVectors(obj.position, f.origin);
    if (dir.lengthSq() > .0001) dir.normalize();
    release(f, dir);
  }
}

// ---------------------------------------------------------------- подбор
const gunOfItem = (it) => { if (it.g) return it.g; const g = newGun(it.gun); if(it.issued) g.issued=true; g.affixes = (it.mods?.affixes || []).slice(); g.defects = (it.mods?.defects || []).slice(); return g; };
// ствол в руки: пустой слот, иначе меняется с тем, что в руках; старый ствол — в рюкзак или под ноги
function equipFloor(it) {
  const p = W.player, I = W.run && W.run.inv; if (!p || !I) return false;
  const g = gunOfItem(it), el = GUNS[g.id].slot === 'electro';
  const slot = el ? 'electro' : !p.slots.primary ? 'primary' : (!p.slots.secondary ? 'secondary' : (p.active === 'secondary' ? 'secondary' : 'primary'));
  const old = p.slots[slot];
  p.slots[slot] = g; p.equip(slot);
  if (old && !old.base) {
    const oi = { ...(old.issued ? {issued:true} : {}), uid: newUid(), id: 'gun', gun: old.id, mods: { affixes: (old.affixes || []).slice(), defects: (old.defects || []).slice() }, x: 0, y: 0, r: 0 };
    if (autoPlace(I.backpack, oi)) hud.toast(`«${GUNS[old.id].nm}» убран в рюкзак`);
    else { const fw = p.forward(); addRec(W.room, oi, p.pos.x - fw.x * 0.4, p.pos.y + 0.9, p.pos.z - fw.z * 0.4, { vel: new THREE.Vector3(0, 0.4, 0) }); }
  }
  hud.toast(`«${GUNS[g.id].nm}» в руках`);
  return true;
}
// mode: 'inv' — в рюкзак/карманы (короткое нажатие), 'hands' — ствол сразу в руки (удержание E)
export function takeFloor(f, mode = 'inv') {
  const p = W.player, I = W.run && W.run.inv, it = f.rec.it;
  if (!p || !I) return false;
  let ok = false;
  if (isAmmo(it)) {
    const n = ammoN(it), left = addAmmo(n);
    if (left < n) { audio.play('bulletin', { vol: 0.5 }); hud.update(); }
    if (left <= 0) ok = true; else { it.n = left; if (left === n) { hud.toast('Некуда положить'); audio.play('empty', { vol: 0.4 }); } return false; }
  } else if (isGun(it)) {
    if (mode === 'hands' && !it.issued && !W.run.tutorial) ok = equipFloor(it);
    else { delete it.g; ok = autoPlace(I.backpack, it); if (ok) hud.toast(`«${GUNS[it.gun].nm}» в рюкзаке`); }
  } else ok = [I.pockets, I.backpack, I.secure].some((G) => G && G.w > 0 && autoPlace(G, it));
  if (!ok) { hud.toast('Некуда положить'); audio.play('empty', { vol: 0.4 }); return false; }
  const nm = itemName(it), col = itemColor(it);
  audio.play('take', { vol: 0.5, pos: f.mesh.position });
  removeFloor(f); hud.pickup(nm, col); hud.update();
  return true;
}

// ---------------------------------------------------------------- E: нажать / держать
// Нажала — поднять. Держит — выпить/съесть вещь с пола или взять ствол в руки.
// Пока держит, в окошке с моделью заполняется полоска (drawCall).
const HOLD = 0.65;
let holdF = null, holdT = 0, holdDone = false;
export const floorCanHold = (f) => { const it = f && f.rec.it; return !!it && (isGun(it) ? !it.issued && !W.run.tutorial : !!ITEMS[it.id]?.use); };
function holdAct(f) {
  const it = f.rec.it;
  if (isGun(it)) { takeFloor(f, 'hands'); return; }
  const d = ITEMS[it.id]; if (!d || !d.use) return;
  if (W.run && W.run.hub) { audio.play('empty', { vol: .4 }); return; }
  const r = applyItemUse(d, it); if (!r.ok) return;
  if (it.n>1) it.n--; else removeFloor(f);
  hud.toast(`${d.use.nm}: ${d.nm}`);
  hud.update();
}
export function floorInteract(f, dt, pressed, held) {
  if (!f) { holdF = null; holdT = 0; holdDone = false; T.holdK = 0; return; }
  if (!floorCanHold(f)) { if (pressed) takeFloor(f); T.holdK = 0; return; }
  if (pressed) { holdF = f; holdT = 0; holdDone = false; }
  if (holdF !== f) { T.holdK = 0; return; }
  if (held) {
    holdT += dt;
    if (!holdDone && holdT >= HOLD) { holdDone = true; holdAct(f); }
    T.holdK = holdDone ? 1 : Math.min(1, holdT / HOLD);
  } else {
    if (!holdDone) takeFloor(f);
    holdF = null; holdT = 0; holdDone = false; T.holdK = 0;
  }
}

// ---------------------------------------------------------------- выноска
const T = { cur: null, k: 0, a: 0, el: null, cv: null, g: null, box: null, nm: null, mv: null, mr: null, ms: null, mc: null, mp: null, key: '', hints: null, ul: null, fill: null, fillBar: null, holdK: 0 };
const lower = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
// строки подсказок под названием: что делает E и что — удержание
function hintsFor(it) {
  const k = '<kbd>'+input.label('use')+'</kbd>', d = ITEMS[it.id];
  if (isGun(it) && (it.issued || W.run.tutorial)) return `<div class="fch">${k}<span>в рюкзак</span></div>`;
  if (isGun(it)) return `<div class="fch">${k}<span>в инвентарь</span></div><div class="fch">${k}<span>(удерж.) в руки</span></div>`;
  if (d && d.use) return `<div class="fch">${k}<span>поднять</span></div><div class="fch">${k}<span>(удерж.) ${lower(d.use.nm)}</span></div>`;
  return `<div class="fch">${k}<span>поднять</span></div>`;
}
function ui() {
  if (T.el) return;
  const el = document.createElement('div'); el.id = 'fcall';
  el.innerHTML = '<canvas class="fcl"></canvas><div class="fcb"><div class="fcw"><canvas class="fcm"></canvas><div class="fcf"><i></i></div></div><div class="fct"><div class="fcn"></div><div class="fcu"></div><div class="fchs"></div></div></div>';
  document.body.appendChild(el);
  T.el = el; T.cv = el.querySelector('.fcl'); T.g = T.cv.getContext('2d'); T.box = el.querySelector('.fcb'); T.nm = el.querySelector('.fcn'); T.mv = el.querySelector('.fcm');
  T.hints = el.querySelector('.fchs'); T.ul = el.querySelector('.fcu'); T.fill = el.querySelector('.fcf'); T.fillBar = el.querySelector('.fcf i');
  const r = new THREE.WebGLRenderer({ canvas: T.mv, alpha: true, antialias: false });
  r.setPixelRatio(1); r.setSize(MR, MR, false); r.outputColorSpace = THREE.SRGBColorSpace; r.setClearColor(0x000000, 0);
  const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xffe8e0, 0x40202a, 2.2));
  const d = new THREE.DirectionalLight(0xffffff, 2.4); d.position.set(1.2, 2, 2.5); sc.add(d);
  T.mr = r; T.ms = sc; T.mc = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
}
const MR = 60;   // пикселей рендера окошка с моделью (растягивается с пикселизацией, как иконки); было 40, автор просил окошко крупнее
const AMBER = '#e8be68';
function setModel(f) {
  if (T.mp) T.ms.remove(T.mp);
  T.mp = null; if (!f) return;
  const P = f.P, pv = new THREE.Group(), m = P.root.clone(); m.position.y = -P.h / 2; pv.add(m); T.ms.add(pv); T.mp = pv;
  const rad = Math.max(0.05, Math.hypot(P.r, P.h / 2)), dist = rad / Math.sin(THREE.MathUtils.degToRad(15)) * 1.05;
  T.mc.position.set(0, dist * 0.35, dist * 0.94); T.mc.lookAt(0, 0, 0); T.mc.near = dist / 40; T.mc.far = dist * 4; T.mc.updateProjectionMatrix();
}
// цель — вещь ближе всего к лучу прицела (с запасом на угловой размер), в пределах SEE от Санко и без стены между
function aimTarget() {
  const cam = W.camera, p = W.player; if (!cam || !p) return null;
  const o = cam.getWorldPosition(V1), dir = cam.getWorldDirection(V2);
  let best = null, bs = 1;
  for (const f of live()) {
    if (f.vel) continue;
    const m = f.mesh.position, dx = m.x - p.pos.x, dz = m.z - p.pos.z;
    if (dx * dx + dz * dz > SEE * SEE) continue;
    const vx = m.x - o.x, vy = m.y + f.P.h / 2 - o.y, vz = m.z - o.z, dep = vx * dir.x + vy * dir.y + vz * dir.z;
    if (dep < 0.3) continue;
    const px = vx - dir.x * dep, py = vy - dir.y * dep, pz = vz - dir.z * dep, ang = Math.sqrt(px * px + py * py + pz * pz) / dep;
    const thr = THREE.MathUtils.clamp((0.18 + f.P.r) / dep, 0.035, 0.22), s = ang / thr;
    if (s < bs) { bs = s; best = f; }
  }
  if (best && W.phys) {
    const m = best.mesh.position; V3.set(m.x - o.x, m.y + best.P.h / 2 + 0.04 - o.y, m.z - o.z); const dl = V3.length(); V3.normalize();
    const h = W.phys.ray(o, V3, dl - 0.12, GROUPS.rayStatic); if (h) return null;
  }
  return best;
}
export function floorTarget() { const f = T.cur; if (!f || !W.player) return null; const m = f.mesh.position, p = W.player.pos; return Math.hypot(m.x - p.x, m.z - p.z) < REACH && Math.abs(m.y - p.y) < 1.8 ? f : null; }

function drawCall(dt) {
  ui();
  const S = PIX.S, Wd = Math.ceil(innerWidth / S), Hd = Math.ceil(innerHeight / S);
  if (T.cv.width !== Wd || T.cv.height !== Hd) { T.cv.width = Wd; T.cv.height = Hd; T.cv.style.width = Wd * S + 'px'; T.cv.style.height = Hd * S + 'px'; T.g.imageSmoothingEnabled = false; }
  const g = T.g; g.clearRect(0, 0, Wd, Hd);
  const f = T.cur;
  if (!f) { T.el.style.display = 'none'; return; }
  T.el.style.display = 'block';
  // экранная рамка вещи: проекция её коробки
  const m = f.mesh.position, cam = W.camera, P = f.P;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, behind = false;
  for (const [ax, ay, az] of [[-1, 0, -1], [1, 0, -1], [-1, 0, 1], [1, 0, 1], [-1, 1, -1], [1, 1, -1], [-1, 1, 1], [1, 1, 1]]) {
    V3.set(m.x + ax * P.r, m.y + ay * P.h, m.z + az * P.r).project(cam); if (V3.z > 1) behind = true;
    const sx = (V3.x * 0.5 + 0.5) * Wd, sy = (-V3.y * 0.5 + 0.5) * Hd; x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
  }
  if (behind) { T.el.style.display = 'none'; return; }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hw = Math.max(5, Math.min(26, (x1 - x0) / 2 + 2)), hh = Math.max(5, Math.min(26, (y1 - y0) / 2 + 2));
  const bx0 = Math.round(cx - hw), bx1 = Math.round(cx + hw), by0 = Math.round(cy - hh), by1 = Math.round(cy + hh);
  T.k = Math.min(1, T.k + dt * 7); const k = T.k;
  const near = !!floorTarget(), al = near ? 1 : 0.55;
  // подсказки E — только в пределах вытянутой руки; полоска удержания — в окошке модели
  T.hints.style.display = near ? '' : 'none';
  if (near && T.holdK > 0) { T.fill.style.display = 'block'; T.fillBar.style.width = (T.holdK * 100).toFixed(1) + '%'; }
  else T.fill.style.display = 'none';
  g.globalAlpha = al;
  const px = (x, y, w, h) => { g.fillStyle = AMBER; g.fillRect(x, y, w, h); };
  // скобки по углам
  const L = 4;
  px(bx0, by0, L, 1); px(bx0, by0, 1, L); px(bx1 - L + 1, by0, L, 1); px(bx1, by0, 1, L);
  px(bx0, by1, L, 1); px(bx0, by1 - L + 1, 1, L); px(bx1 - L + 1, by1, L, 1); px(bx1, by1 - L + 1, 1, L);
  // линия: от верхнего угла по диагонали, потом горизонтально к линии под именем
  const bw = T.box.offsetWidth / S | 0, bh = T.box.offsetHeight / S | 0;
  const spaceR = Wd - 4 - (bx1 + 10), spaceL = bx0 - 10;
  const right = spaceR >= bw || spaceR >= spaceL, sgn = right ? 1 : -1, sx = right ? bx1 : bx0;
  const dg = Math.round(12 * Math.min(1, k * 2));
  for (let i = 1; i <= dg; i++) { g.fillStyle = AMBER; g.fillRect(sx + sgn * i, by0 - i, 1, 1); }
  const ex = sx + sgn * dg, ey = by0 - dg;
  // плашка по содержимому, но всегда в экране; линия входит ровно в линию под именем
  const run = Math.round(10 * Math.min(1, k * 2));
  let bxL = right ? ex + run : ex - run - bw;
  bxL = Math.max(2, Math.min(Wd - bw - 2, bxL));
  const byC = Math.max(2, Math.min(Hd - bh - 2, ey - Math.round(bh / 2)));
  T.box.style.left = bxL * S + 'px'; T.box.style.top = byC * S + 'px';
  const bb = T.box.getBoundingClientRect(), ub = T.ul.getBoundingClientRect();
  const uo = (ub.top + ub.height / 2 - bb.top) / S;
  const byT = Math.max(2, Math.min(Hd - bh - 2, Math.round(ey - uo)));
  T.box.style.top = byT * S + 'px';
  T.box.style.opacity = String(al * Math.max(0, k * 2 - 1));
  const hz = Math.max(0, Math.round(right ? bxL - ex : ex - (bxL + bw)));
  if (hz > 0) px(right ? ex : ex - hz, ey, hz, 1);
  g.globalAlpha = 1;
  if (T.mp) { T.a += dt * 1.1; T.mp.rotation.y = T.a; T.mr.render(T.ms, T.mc); }
}
export function updateFloor(dt) {
  const room = W.room; if (!room || !room.floor) { if (T.el) T.el.style.display = 'none'; return; }
  // летящие вещи: гравитация, отскок от пола, стены комнаты
  for (const f of room.floor) {
    f.t += dt;
    if (f.support) checkSupport(f);
    if (f.vel) {
      const m = f.mesh.position, oldY = m.y; f.vel.y -= GRAV * dt; m.addScaledVector(f.vel, dt); f.mesh.rotation.y += f.spin * dt;
      if (room.hw) { m.x = THREE.MathUtils.clamp(m.x, -room.hw + 0.25, room.hw - 0.25); m.z = THREE.MathUtils.clamp(m.z, -room.hd + 0.25, room.hd - 0.25); }
      // Проверяем пройденный отрезок сверху вниз, включая подвижный реквизит.
      f.air = (f.air || 0) + dt;
      if (f.vel.y <= 0) {
        const hit = W.phys.ray(V3.set(m.x, oldY + .025, m.z), DOWN, oldY - m.y + .03, GROUPS.rayWorld);
        const landed = hit && hit.normal.y > .55;
        if (landed || m.y < -(room.below || 0) || f.air > 3) {
          m.y = landed ? hit.point.y : floorAt(m.x, oldY, m.z);
          if (!f.sounded) {
            const it=f.rec.it, [w,h]=baseDims(it), area=w*h;
            const size=area>=4 ? 'heavy' : area>=2 || isGun(it) || it.id==='grenade' || it.id==='repair' ? 'medium' : 'small';
            audio.lootImpact(size,m,-f.vel.y);
            f.sounded=true;
          }
          if (!landed || Math.abs(f.vel.y) < 1.2 || f.air > 3) {
            f.vel = null; f.spin = 0; f.air = 0; f.rec.airborne = false;
            if (landed && hit.owner?.alive && hit.owner.obj && hit.owner.key) bindSupport(f, hit.owner);
          } else {
            f.vel.y = Math.abs(f.vel.y) * .3; f.vel.x *= .45; f.vel.z *= .45; f.spin *= .5;
          }
        }
      }
      const r = f.rec; r.x = m.x; r.y = m.y; r.z = m.z; r.ry = f.mesh.rotation.y;
    }
    // блик: короткая вспышка раз в несколько секунд; в режиме «без вспышек» — ровный слабый
    const ph = (f.t * 0.37) % 1;
    const rank = W.player?.awareness || 0;
    const lit = rank >= 2 && W.player.pos.distanceToSquared(f.mesh.position) < 18**2;
    if (lit && rank === 3 && !f.price) {
      f.price = priceTag(f.rec.it);
      f.price.position.y = f.P.h + .45;
      f.mesh.add(f.price);
      f.gl.material.color.set(itemColor(f.rec.it));
    }
    if (f.price) f.price.visible = lit && rank === 3;
    if (f.mark) f.mark.visible = rank < 2;
    f.gl.visible = lit || (rank > 0 && !f.mark && (W.noFlash || ph < .08));
    f.gl.scale.setScalar(lit ? .42 : .16);
    f.gl.material.opacity = lit ? .83 : W.noFlash ? .25 : Math.sin(ph/.08*Math.PI)*.85;
  }
  const play = W.mode === 'play' && W.player && !W.player.dead;
  const t = play ? aimTarget() : null;
  if (t !== T.cur) {
    T.cur = t; T.k = 0;
    if (t) { ui(); T.nm.textContent = itemName(t.rec.it) + (isAmmo(t.rec.it) ? ' ×' + ammoN(t.rec.it) : ''); T.nm.style.color = itemColor(t.rec.it); T.hints.innerHTML = hintsFor(t.rec.it); setModel(t); T.a = 0.6; }
    else setModel(null);
  }
  drawCall(dt);
}
export function disposeFloor() { if (!T.cur && !(T.el && T.el.style.display !== 'none')) return; T.cur = null; if (T.el) T.el.style.display = 'none'; setModel(null); }
