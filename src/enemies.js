// Враги: 8 андроидов-моделей пользователя + роботы-собаки, дроны, турели.
// У каждого — роль, восприятие (зрение/слух/память), тактика и реплики.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { W, emit } from './state.js';
import { gibEnemy } from './gibs.js';
import { Rig, aimBone, freeSkins } from './character.js';
import { ASSETS } from './assets.js';
import { gunModel, PROJ } from './weapons.js';
import { hitscan, spawnProjectile, explode } from './combat.js';
import { director, findCover } from './ai.js';
import { GROUPS, R } from './physics.js';
import { audio } from './audio.js';
import { mat } from './ps1.js';
import { blobShadow } from './fx.js';
import { Guardian } from './guardian.js';
import { checkMorale, specialAction, combatPose, braceGun } from './v2-actions.js';
import { addCombatTypes, dress, tactics, poseVariant } from './v2.js';
import { arriveStep } from './arrivals.js';
import { pickFoe } from './companions.js';
import { rand, pick, clamp, angDiff, dampAngle, chance } from './util.js';
import { later as __later, cancel as __cancel } from './state.js';
const setTimeout = (fn, ms = 0) => __later(ms / 1000, fn);
const clearTimeout = (h) => __cancel(h);

export const ENEMY_DEFS = {
  // Рябь, Искра (модель Cinder) и Эхо — дружелюбные андроиды, не V2 и не разработки Рассвета:
  // врагами не появляются (ally), их модели — у продавцов. Описания оставлены для истории.
  Ripple: { nm: 'Рябь', ally: true, role: 'rifleman', hp: 42, spd: 3.4, gun: 'carbine', dmg: 5, burst: 3, rof: 0.13, spread: 0.06, range: 32, cover: true, grenade: 0.35, coins: 6, voice: 'mil', snd: 'e_rifle' },
  Cinder: { nm: 'Окалина', ally: true, role: 'flamer', hp: 62, spd: 3.6, gun: 'flamer', dmg: 2.2, range: 6.5, coins: 8, voice: 'sec2', weakBack: true, frontArmor: 0.35, snd: 'e_incin' },
  Echo: { nm: 'Эхо', ally: true, role: 'blade', hp: 34, spd: 6.4, melee: 12, coins: 6, voice: 'sec3', dodge: true, pitch: 1.15 },
  // серийные корпуса V2 (решение автора 2026-11-24): Единичка … Пятёрка — по образцам, не те самые личности
  Splice: { lightKick:true, nm: 'Единичка V2', role: 'crawler', hp: 24, spd: 5.6, melee: 9, coins: 4, voice: 'sec2', low: true, pitch: 1.3, native: 'Splice_drag' },
  Hush: { lightKick:true, nm: 'Двойка V2', role: 'sniper', hp: 30, spd: 2.8, gun: 'railgun', dmg: 20, range: 45, coins: 10, voice: 'sec3', hearing: 18, snd: 'e_laser1', arsenal: true },
  Siren: { lightKick:true, nm: 'Тройка V2', role: 'screamer', hp: 64, spd: 3.0, dmg: 9, coins: 9, voice: 'sec2', armless: true, pitch: 1.2 },
  Relay: { lightKick:true, nm: 'Четвёрка V2', role: 'commander', hp: 46, spd: 3.1, gun: 'pistol', dmg: 5, burst: 2, rof: 0.3, spread: 0.06, range: 26, coins: 12, voice: 'sec3', snd: 'e_lpist1' },
  // Боевая Единица Рассвета — военная разработка Рассвета (библия, раздел 6); модель — Бастион (friendly-robots), решение автора 2026-11-25.
  // Рука-пулемёт: раскрутка стволов, длинная очередь, большой магазин; спереди бронирована
  Bastion: { nm: 'Боевая Единица Рассвета', role: 'heavy', hp: 240, spd: 2.2, dmg: 3, burst: 20, rof: 0.055, spread: 0.12, range: 30, coins: 24, voice: 'mil', frontArmor: 0.4, snd: 'e_gatling', armGun: 'R', spin: 0.7, mag: 60, hit: 1.45, height: 1.95 },
  Warden: { nm: 'Пятёрка V2', role: 'heavy', hp: 115, spd: 2.8, gun: 'smg', dmg: 3.5, burst: 6, rof: 0.08, spread: 0.09, range: 28, coins: 16, voice: 'mil', oneHand: true, charge: true, snd: 'e_gatling' },
  // Гранит — тяжёлый робот с двумя ракетными блоками на плечах (field-units/Granit, решение автора 2026-12-01): держит дистанцию,
  // из блоков выпускает дрона, который сразу пикирует на героиню, или ракету по параболе (место падения подсвечено)
  Granit: { nm: 'Гранит', role: 'launcher', hp: 150, spd: 2.3, dmg: 22, range: 38, coins: 18, voice: 'mil', native: 'Granit_Standby', frontArmor: 0.25, hit: 1.35, height: 2.0, pref: 15 },
  hound: { nm: 'Гончая', role: 'hound', hp: 20, spd: 7.6, melee: 6, coins: 3, voice: 'spid' },
  drone: { nm: 'Оса', role: 'drone', hp: 16, spd: 6, dmg: 5, coins: 3, voice: 'spy', fly: true },
  turret: { nm: 'Турель', role: 'turret', hp: 80, spd: 0, dmg: 4, burst: 5, rof: 0.1, spread: 0.04, range: 30, coins: 10, voice: 'mil', stationary: true, snd: 'e_rifle' },
};

// ---------------------------------------------------------------- арсенал Двойки V2 (решение автора 2026-12-01)
// оружие зависит от сложности комнаты: зона рейда, тип комнаты (арена, логово чемпиона, мутатор — тяжелее, малая — легче), элита.
// Пистолет и карабин — стрелок из укрытия, дробовик — лезет вплотную, рельса и снайперка — лазерный прицел и один точный выстрел
addCombatTypes(ENEMY_DEFS);
export const HUSH_KIT = {
  pistol: { role: 'rifleman', gun: 'pistol', dmg: 5, burst: 2, rof: 0.32, spread: 0.06, range: 26, pref: 11, snd: 'e_lpist1', mag: 12 },
  carbine: { role: 'rifleman', gun: 'carbine', dmg: 9, burst: 1, rof: 0.5, spread: 0.03, range: 36, pref: 14, snd: 'e_rifle', mag: 10 },
  shotgun: { role: 'rifleman', gun: 'shotgun', dmg: 3.2, pellets: 6, burst: 1, rof: 0.9, spread: 0.13, range: 13, pref: 5, snd: 'sg_f1', mag: 6, rush: true },
  railgun: { role: 'sniper', gun: 'railgun', dmg: 20, range: 45, aim: 1.3, snd: 'e_laser1', shotSnd: 'rg_f1' },
  sniper: { role: 'sniper', gun: 'sniper', dmg: 30, range: 60, aim: 1.9, pref: 24, snd: 'e_laser1', shotSnd: 'rifleshot' },
};
const KIT_W = [
  { pistol: 70, carbine: 30 },
  { pistol: 30, carbine: 45, shotgun: 25 },
  { carbine: 30, shotgun: 30, railgun: 25, sniper: 15 },
  { shotgun: 20, railgun: 40, sniper: 40 },
  { railgun: 50, sniper: 50 },
];
export function roomTier(o = {}) {
  const c = W.room && W.room.cell, z = W.run ? W.run.zoneIdx || 1 : 1;
  let t = z - 1;
  if (c) { t += ({ arena: 1, mutator: 1, champion: 1, boss: 2, timedfight: 1, duel: 1, mini: -1, tut: -2 })[c.type] || 0; if (c.big) t += 1; }
  if (o.elite) t += 1;
  return clamp(t, 0, KIT_W.length - 1);
}
function pickKit(o) {
  if (o.gun && HUSH_KIT[o.gun]) return o.gun;
  if (W.run && W.run.tutorial) return 'railgun';
  const w = KIT_W[roomTier(o)]; let r = Math.random() * Object.values(w).reduce((a, b) => a + b, 0);
  for (const [k, v] of Object.entries(w)) { r -= v; if (r <= 0) return k; }
  return 'railgun';
}

// ---------------------------------------------------------------- процедурные модели
// робот-собака — модель Клёпы (friendly-robots/Rivet, решение автора 2026-11-25); клип у неё один (виляет хвостом),
// поэтому бег, рывок и хвост — повороты костей в коде (dogPose). Детали жёстко на костях — при гибели разлетаются по ним
// вражеские собаки — в цветах Порченных, чтобы не путать с дружелюбной Клёпой (решение автора 2026-11-25): атлас
// перекрашен один раз — жёлтые и бирюзовые панели в тёмную сталь, красные вставки в ржавчину, светлое в грязно-серое,
// мятные глаза на экране морды — в красные
let dogTex = null;
function enemyDogMap(map) {
  if (!map || !map.image) return map;
  if (dogTex) return dogTex;
  try {
    const img = map.image, c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0); const D = g.getImageData(0, 0, c.width, c.height), P = D.data;
    for (let i = 0; i < P.length; i += 4) {
      const r = P[i], gr = P[i + 1], b = P[i + 2], l = 0.3 * r + 0.59 * gr + 0.11 * b;
      let o;
      if (gr > 170 && gr > r + 40) o = [240, 52, 40];                              // глаза — красный огонь
      else if (r > gr + 40 && Math.abs(gr - b) < 40) o = [l * 1.05 + 20, l * 0.38, l * 0.3];   // красные вставки — ржавчина
      else if (r > b + 25 && l > 200) o = [l * 0.5, l * 0.47, l * 0.45];            // кремовое — грязно-серое
      else if (r > b + 25) o = [l * 0.4, l * 0.35, l * 0.33];                       // жёлтое — тёмная тёплая сталь
      else o = [l * 0.33, l * 0.37, l * 0.43];                                       // бирюза, серое — воронёная сталь
      P[i] = o[0]; P[i + 1] = o[1]; P[i + 2] = o[2];
    }
    g.putImageData(D, 0, 0);
    const t = new THREE.CanvasTexture(c); t.flipY = map.flipY; t.colorSpace = map.colorSpace; t.wrapS = map.wrapS; t.wrapT = map.wrapT;
    t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; dogTex = t;
  } catch (e) { console.warn('собака: перекраска', e); return map; }
  return dogTex;
}
function dogModel() {
  const A = ASSETS.dog; if (!A) return houndModel();
  const g = new THREE.Group(), m = SkeletonUtils.clone(A.scene);
  m.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; const c = o.material.clone(); c.onBeforeCompile = o.material.onBeforeCompile; c.customProgramCacheKey = o.material.customProgramCacheKey; if (c.map) c.map = enemyDogMap(c.map); o.material = c; } });
  g.add(m); m.updateMatrixWorld(true);
  const B = {}, rest = {}, mi = m.getWorldQuaternion(new THREE.Quaternion()).invert();
  m.traverse((o) => { if (o.isBone) B[o.name] = o; });
  for (const [n, b] of Object.entries(B)) rest[n] = { q: b.quaternion.clone(), w: mi.clone().multiply(b.getWorldQuaternion(new THREE.Quaternion())), p: b.position.clone() };
  g.userData.dog = { B, rest, m };
  return g;
}
const DQ = new THREE.Quaternion(), DQ2 = new THREE.Quaternion(), AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0);
// поворот кости вокруг оси модели (x — поперёк собаки: шаг лапы, наклон головы; y — вертикаль: хвост)
function dogTurn(D, name, ax, ang) {
  const b = D.B[name], r = D.rest[name]; if (!b) return;
  DQ.setFromAxisAngle(ax, ang); DQ2.copy(r.w).invert().multiply(DQ).multiply(r.w);
  b.quaternion.copy(r.q).multiply(DQ2);
}
function dogPose(e, dt) {
  const D = e.model.userData.dog, s = Math.hypot(e.vel.x, e.vel.z), k = Math.min(1, s / 4);
  e.legPh = (e.legPh || 0) + dt * (3 + s * 2.1);
  const ph = e.legPh, lunge = e.lungeT > 0 ? Math.sin(Math.PI * (1 - e.lungeT / 0.35)) : 0;
  // рысь: диагональные пары вместе
  for (const [leg, off, front] of [['frontL', 0, 1], ['hindR', 0, 0], ['frontR', Math.PI, 1], ['hindL', Math.PI, 0]]) {
    const a = Math.sin(ph + off);
    dogTurn(D, leg + 'upper', AX, a * 0.55 * k + (front ? -0.35 * lunge : 0.25 * lunge));
    dogTurn(D, leg + 'lower', AX, (front ? 1 : -1) * Math.max(0, Math.cos(ph + off)) * 0.6 * k);
  }
  dogTurn(D, 'head', AX, 0.12 * Math.sin(ph * 2) * k + 0.35 * lunge);
  dogTurn(D, 'tail1', AY, (e.aware ? 0.15 : 0.45) * Math.sin(W.time * (e.aware ? 14 : 7)));
  D.m.position.y = 0.035 * k * Math.abs(Math.sin(ph)) - 0.06 * lunge;
}
function houndModel() {
  const g = new THREE.Group(); const M = mat('metal_dark', 0xffffff), A = mat('rust', 0xffffff), E = mat(null, 0xff3020, { basic: true });
  const b = (w, h, d, x, y, z, m) => { const k = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); k.position.set(x, y, z); g.add(k); return k; };
  b(.32, .26, .8, 0, .55, 0, M); b(.22, .2, .32, 0, .68, .48, A); b(.16, .06, .1, 0, .66, .66, E);
  const legs = []; for (const [x, z] of [[-.13, .3], [.13, .3], [-.13, -.3], [.13, -.3]]) { const l = new THREE.Group(); l.position.set(x, .5, z); const s = new THREE.Mesh(new THREE.BoxGeometry(.07, .5, .07), A); s.position.y = -.25; l.add(s); g.add(l); legs.push(l); }
  b(.05, .05, .4, 0, .66, -.55, M);
  g.userData.legs = legs; return g;
}
// дрон — модель Шмеля (assets/enemies/Bumble.glb): свой клон, свои материалы (вспышка урона и красное мигание камикадзе),
// свой микшер с родным клипом зависания; без модели — прежний коробочный
// Центр капсулы попадания Осы немного выше начала модели. Проверяем весь путь
// корпуса, включая старт из плечевого блока Гранита и покачивание в покое.
const droneRotation = new THREE.Quaternion();
let droneBall;
function flyDrone(e, velocity, dt) {
  const pos = e.pos, room = W.room;
  const dir = velocity.clone(), center = pos.clone();
  droneBall ||= new R.Ball(.48);
  for (let i = 0; i < 2; i++) {
    const speed = velocity.length();
    if (speed < .001 || dt <= 0) break;
    dir.copy(velocity).divideScalar(speed);
    center.copy(pos).y += .1;
    const h = W.phys.world.castShape(center, droneRotation, dir, droneBall, 0, speed * dt, true, undefined, GROUPS.rayWorld);
    if (!h) { pos.addScaledVector(velocity, dt); break; }
    pos.addScaledVector(dir, Math.max(0, h.time_of_impact - .008));
    dt -= h.time_of_impact / speed;
    const vn = velocity.dot(h.normal1);
    if (vn >= 0) break;
    velocity.addScaledVector(h.normal1, -vn);
  }
  pos.x = clamp(pos.x, .6-room.hw, room.hw-.6);
  pos.z = clamp(pos.z, .6-room.hd, room.hd-.6);
  e.dvel = velocity;
  e.group.position.copy(pos);
}

function droneSpot(e, hero) {
  const room = W.room, p = hero.pos, eye = hero.headPos(), chest = hero.chestPos();
  const facing = hero.forward(), yaw = Math.atan2(facing.x, facing.z);
  const q = new THREE.Vector3();
  // Сначала в поле зрения. Проверяем обе стороны узких коридоров и разные высоты.
  for (const r of (e.isScout ? [4,3,2,1.4,6] : [20,17,14,11,8,6,4,3])) {
    const phase = Math.random() * .28 - .14;
    for (let i = 0; i < 24; i++) {
      const a = yaw + phase + (i % 2 ? 1 : -1) * Math.ceil(i/2) * Math.PI/12;
      const x = p.x + Math.sin(a)*r, z = p.z + Math.cos(a)*r;
      if (Math.abs(x)>room.hw-.85 || Math.abs(z)>room.hd-.85) continue;
      if (room.noGo?.some(b=>x>b.x0-.5 && x<b.x1+.5 && z>b.z0-.5 && z<b.z1+.5)) continue;
      for (const dy of [2.55, 1.6]) {
        q.set(x, p.y+dy, z);
        if (room.indoor && q.y>room.H-.8) continue;
        if (W.enemies.some(o=>o!==e && !o.dead && q.distanceToSquared(o.pos)<2.25)) continue;
        if (W.allies?.some(o=>!o.dead && q.distanceToSquared(o.pos)<4)) continue;
        let blocked = false;
        W.phys.overlapBall(q,.75,GROUPS.rayWorld,()=>{blocked=true;});
        if (!blocked && W.phys.los(eye,q) && W.phys.los(chest,q)) return q;
      }
    }
  }
  return null;
}

function recoverDrone(e, dt) {
  const hero = W.heroRef || W.player;
  if (!hero || hero.dead || e.launchT>0) return;
  e.checkT = (e.checkT || 0) - dt;
  if (e.checkT>0) return;
  e.checkT = .3;
  const center=e.pos.clone(); center.y+=.1;
  let embedded=false;
  W.phys.overlapBall(center,.32,GROUPS.rayWorld,()=>{embedded=true;});
  // Обычное укрытие за стеной не повод для переноса. Дрон должен застрять
  // на одном месте без прострела или оказаться внутри геометрии.
  if (!embedded && (!(e.aware || W.room.locked) || W.phys.los(hero.headPos(),center))) {
    e.trappedAt=null; return;
  }
  if (!e.trappedAt || e.trappedAt.distanceToSquared(center)>2.25 || e.embedded!==embedded) {
    e.trappedAt=center; e.trappedSince=W.time; e.embedded=embedded; return;
  }
  if (W.time-e.trappedSince < (embedded ? .55 : 4)) return;
  const spot=droneSpot(e,hero);
  e.checkT=1;
  if (!spot) return;
  e.pos.copy(spot); e.group.position.copy(spot); e.hover=spot.y;
  e.dvel?.set(0,0,0); e.trappedAt=null;
  e.yaw=Math.atan2(hero.pos.x-spot.x,hero.pos.z-spot.z);
  e.cd=Math.max(e.cd,1.25); e.seesPlayer=false;
  if (W.room.locked) e.notice(hero.pos,true);
  e.reactT=.85;
  W.fx?.sparks(spot,7);
}

function droneModel() {
  const A = ASSETS.drone;
  if (A) {
    const g = new THREE.Group(), m = SkeletonUtils.clone(A.scene), mats = [];
    m.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; const c = o.material.clone(); c.onBeforeCompile = o.material.onBeforeCompile; c.customProgramCacheKey = o.material.customProgramCacheKey; o.material = c; mats.push(c); } });
    m.position.y = -0.28; g.add(m);
    const mixer = new THREE.AnimationMixer(m), clip = A.clips.find((c) => /hover/i.test(c.name)) || A.clips[0];
    if (clip) { const a = mixer.clipAction(clip); a.play(); a.time = Math.random() * clip.duration; }
    g.userData.mixer = mixer; g.userData.mats = mats; g.userData.body = m;
    return g;
  }
  const g = new THREE.Group(); const M = mat('metal', 0xd8c060), D = mat('metal_dark', 0xffffff), E = mat(null, 0x60d0ff, { basic: true });
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(.22, 0), M); g.add(body);
  const eye = new THREE.Mesh(new THREE.BoxGeometry(.12, .06, .05), E); eye.position.set(0, 0, .2); g.add(eye);
  const rot = []; for (const [x, z] of [[-.3, -.3], [.3, -.3], [-.3, .3], [.3, .3]]) { const arm = new THREE.Mesh(new THREE.BoxGeometry(.04, .03, .3), D); arm.position.set(x / 2, .05, z / 2); arm.lookAt(0, .05, 0); g.add(arm); const r = new THREE.Mesh(new THREE.BoxGeometry(.28, .01, .04), D); r.position.set(x, .1, z); g.add(r); rot.push(r); }
  g.userData.rotors = rot; return g;
}
// турель — модель автора (assets/enemies/Turret.glb): основание и стойка стоят, башня со стволами и антенной поворачивается.
// Стволы в модели смотрят по +X — башню доворачиваем, чтобы смотрели по +Z. На кончике антенны мигает красная точка
// (чаще, когда турель видит цель), стволы стреляют по очереди, после выстрела башня отдаёт назад
function turretModel() {
  const A = ASSETS.turret;
  if (A) {
    const g = new THREE.Group(), m = A.clone(true), meshes = [];
    m.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; const c = o.material.clone(); c.onBeforeCompile = o.material.onBeforeCompile; c.customProgramCacheKey = o.material.customProgramCacheKey; o.material = c; meshes.push(o); } });
    // башня — самая сложная часть (больше всего вершин)
    const top = meshes.reduce((a, b) => (b.geometry.attributes.position.count > a.geometry.attributes.position.count ? b : a));
    const head = new THREE.Group(), turn = new THREE.Group(); turn.rotation.y = -Math.PI / 2; head.add(turn);
    g.add(m); m.updateMatrixWorld(true); const wm = top.matrixWorld.clone(); top.parent.remove(top); top.matrix.copy(wm); top.matrix.decompose(top.position, top.quaternion, top.scale); turn.add(top); g.add(head);
    // кончик антенны и дула — по вершинам башни (в системе башни после доворота)
    head.updateMatrixWorld(true); const v = new THREE.Vector3(), P = top.geometry.attributes.position; let tip = null, zMax = -1e9; const inv = head.matrixWorld.clone().invert();
    const pts = []; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(top.matrixWorld).applyMatrix4(inv); pts.push(v.clone()); if (!tip || v.y > tip.y) tip = v.clone(); zMax = Math.max(zMax, v.z); }
    const front = pts.filter((q) => q.z > zMax - 0.06), avg = (L) => L.reduce((a, b) => a.add(b), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, L.length));
    const muz = [avg(front.filter((q) => q.x < 0)), avg(front.filter((q) => q.x >= 0))].map((q) => q.add(new THREE.Vector3(0, 0, 0.05)));
    const dot = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.045), new THREE.MeshBasicMaterial({ color: 0xff2a20 })); dot.position.copy(tip).add(new THREE.Vector3(0, 0.03, 0)); head.add(dot);
    g.userData.head = head; g.userData.turn = turn; g.userData.dot = dot; g.userData.muz = muz; g.userData.model = true;
    return g;
  }
  const g = new THREE.Group(); const M = mat('metal', 0x8a8a8a), D = mat('metal_dark', 0xffffff), E = mat(null, 0xff2020, { basic: true });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(.35, .45, .5, 8), D); base.position.y = .25; g.add(base);
  const head = new THREE.Group(); head.position.y = .75; g.add(head);
  const hb = new THREE.Mesh(new THREE.BoxGeometry(.5, .35, .55), M); head.add(hb);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(.08, .08, .6), D); bar.position.set(0, 0, .5); head.add(bar);
  const eye = new THREE.Mesh(new THREE.BoxGeometry(.1, .06, .02), E); eye.position.set(0, .1, .28); head.add(eye);
  g.userData.head = head; return g;
}

// ---------------------------------------------------------------- врагов класс
const TMP = new THREE.Vector3(), TMP2 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
let laserMat = null;
export class Enemy {
  constructor(type, pos, o = {}) {
    let d = this.def = ENEMY_DEFS[type]; this.type = type;
    // Двойка: своё оружие под сложность комнаты — у экземпляра своё описание поверх общего
    if (type === 'Hush' || d.variant === 'Hush') this.cqbTier = roomTier(o);
    if (d.arsenal) { this.kit = pickKit(o); d = this.def = { ...d, ...HUSH_KIT[this.kit] }; }
    const z = W.run ? W.run.zoneIdx : 1;
    this.hpMul = (1 + 0.15 * (z - 1)) * (o.hpMul || 1); this.dmgMul = (1 + 0.2 * (z - 1)) * (o.dmgMul || 1);
    this.maxHp = this.hp = d.hp * this.hpMul;
    this.pos = pos.clone(); this.yaw = o.rot ?? rand(0, Math.PI * 2); this.vel = new THREE.Vector3();
    this.aware = !!o.aware; this.seesPlayer = false; this.lastSeen = null; this.lastSeenT = -99; this.reactT = 0;
    this.state = this.aware ? 'combat' : 'idle'; this.pose = o.pose || 'Idle';
    this.thinkT = rand(0, 0.4); this.path = null; this.goal = null; this.pathT = 0;
    this.cd = rand(0.5, 1.5); this.burstLeft = 0; this.burstT = 0; this.mag = d.mag || 12; this.reloadT = 0;
    this.special = rand(2, 5); this.stun = 0; this.slow = 0; this.burnT = 0; this.burnDps = 0; this.dodgeCd = rand(1, 3);
    this.flash = 0; this.dead = false; this.buff = 0; this.shield = 0; this.elite = !!o.elite;
    this.speed = d.spd * (o.spdMul || 1);
    if (this.elite) { this.maxHp *= 2.2; this.hp = this.maxHp; this.dmgMul *= 1.3; }
    this.group = new THREE.Group(); W.room.group.add(this.group);
    this.shadow = blobShadow(d.role === 'hound' ? .45 : .4); this.group.add(this.shadow);
    const asset = ASSETS.enemies[d.model || type];
    if (d.variant || d.role==='guard') this.pose='Idle';
    if (['Relay','Siren'].includes(d.variant) || d.role==='guard') this.hp=this.maxHp=d.hp;
    if (d.role==='guard' && ASSETS.guardian) {
      this.height=d.height; this.radius=.42; this.stuck=0;
      this.guardian=new Guardian(this,ASSETS.guardian);
    } else if (asset) {
      this.rig = new Rig(asset, { ownMaterials: true });
      this.group.add(this.rig.root);
      if (d.variant) dress(this);
      if (d.native && this.rig.actions[d.native]) this.rig.setSpecial(d.native);
      if (this.elite) this.rig.root.scale.setScalar(1.18);
      if (d.gun) { const gm = gunModel(d.gun); this.gun = gm.obj; this.gunInfo = gm.info; this.group.add(this.gun); }
      this.height = d.height || (d.low ? 0.7 : 1.55);
    } else {
      this.model = d.role === 'hound' ? dogModel() : d.role === 'drone' ? droneModel() : turretModel();
      this.group.add(this.model); this.height = d.role === 'hound' ? 0.75 : d.role === 'drone' ? 0.3 : d.role === 'turret' && this.model.userData.model ? 1.15 : 1;
    }
    // капсула — от пола, на котором стоит точка (этаж здания, пол дома); раньше всегда от земли: на втором этаже враг
    // оказывался внизу, на приподнятом полу — в полу, а пёс появлялся в воздухе и падал
    if (!d.fly && !d.stationary) { const r = d.role === 'hound' ? 0.3 : 0.32, hh = d.role === 'hound' ? 0.25 : 0.5; this.ch = W.phys.character(pos.x, (pos.y || 0) + hh + r + 0.03, pos.z, r, hh, GROUPS.char); }
    if (d.fly) { this.pos.y += rand(2.2, 3.2); this.hover = this.pos.y; }
    this.group.position.copy(this.pos);
    if (d.role === 'sniper' || d.role === 'turret') {
      laserMat ||= new THREE.LineBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
      const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, 1)]);
      this.laser = new THREE.Line(lg, laserMat); this.laser.visible = false; this.laser.frustumCulled = false; W.scene.add(this.laser);
    }
    this.stepT = 0;
    if (d.role === 'drone') this.startOsaVoice();
  }
  // «Оса»: заряд при появлении, затем петлёй гул полёта, панорама следует за дроном
  startOsaVoice() {
    if (!audio.ready || this.osaVoice) return;
    this.osaVoice = {
      charge: audio.play('osa_charge', { pos: this.pos, vol: 0.75 }),
      fly: audio.play('osa_fly', { pos: this.pos, vol: 0.18, loop: true, delay: 1.3, jit: 0 }),
    };
    audio.emitters.push({ stop: () => this.stopOsaVoice() });
  }
  updateOsaVoice() {
    const p = this.osaVoice?.fly?.pan;
    if (!p) return;
    const t = audio.ctx.currentTime;
    if (p.positionX) { p.positionX.setTargetAtTime(this.pos.x, t, 0.04); p.positionY.setTargetAtTime(this.pos.y, t, 0.04); p.positionZ.setTargetAtTime(this.pos.z, t, 0.04); }
    else p.setPosition(this.pos.x, this.pos.y, this.pos.z);
  }
  stopOsaVoice() {
    if (!this.osaVoice) return;
    this.osaVoice.charge?.stop();
    this.osaVoice.fly?.stop();
    this.osaVoice = null;
  }
  // --- геометрия для попаданий
  headPos() {
    if(this.guardian) return this.guardian.rig.head.localToWorld(new THREE.Vector3(0,.14,0));
    if (this.rig && this.rig.bones.head) return this.rig.bones.head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, .1, 0));
    return this.pos.clone().add(new THREE.Vector3(0, this.height, 0));
  }
  chestPos() {
    if(this.guardian) return this.guardian.rig.body.localToWorld(new THREE.Vector3(0,.21,0));
    if (this.rig && this.rig.bones.chest) return this.rig.bones.chest.getWorldPosition(new THREE.Vector3());
    return this.pos.clone().add(new THREE.Vector3(0, this.height * 0.6, 0));
  }
  hitbox() {
    if (this.dead || (this.arrive && this.arrive.t < 0)) return null;
    if(this.guardian) return {head:this.headPos(),headR:.22,caps:[[this.pos.clone().add(new THREE.Vector3(0,.35+(this.guardian.jump||0),0)),this.chestPos(),.38]]};
    const s = (this.elite ? 1.18 : 1) * (this.def.hit || 1);
    if (this.rig) {
      const hips = this.rig.bones.hips.getWorldPosition(new THREE.Vector3()), chest = this.chestPos(), head = this.headPos();
      const legs = this.flat>.5 ? hips.clone().addScaledVector(this.forward(),-.65) : hips.clone().setY(Math.max(.15, this.pos.y + .2));
      return { head:this.headless?null:head, headR: .15 * s, caps: [[hips, chest, .24 * s], [legs, hips, .2 * s]] };
    }
    // собака: тело вдоль земли — капсула от зада к груди и голова впереди (вертикальная капсула пропускала пули мимо морды и зада)
    if (this.def.role === 'hound') {
      const f = this.forward(), y = this.pos.y;
      return { head: this.pos.clone().addScaledVector(f, 0.5).setY(y + 0.62), headR: 0.17, caps: [[this.pos.clone().addScaledVector(f, -0.38).setY(y + 0.5), this.pos.clone().addScaledVector(f, 0.3).setY(y + 0.55), 0.24], [this.pos.clone().setY(y + 0.12), this.pos.clone().setY(y + 0.4), 0.2]] };
    }
    const c = this.pos.clone().add(new THREE.Vector3(0, this.height * .55, 0));
    const r = this.def.role === 'turret' ? .45 : this.def.role === 'drone' ? (ASSETS.drone ? .4 : .3) : .32;
    return { head: null, caps: [[c.clone().add(new THREE.Vector3(0, -.1, 0)), c.clone().add(new THREE.Vector3(0, .15, 0)), r]] };
  }
  forward() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  // --- восприятие
  notice(pos, fromAlert = false) {
    if (this.dead) return;
    if (!this.aware) {
      this.aware = true; this.state = 'combat'; this.reactT = fromAlert ? rand(0.2, 0.6) : rand(0.35, 0.7);
      this.pose = 'Idle';
      if (!fromAlert) { director.bark(this, 'spot'); director.alertAll(pos); }
    }
    if (pos && (!this.lastSeen || !this.seesPlayer)) { this.lastSeen = pos.clone(); this.lastSeenT = W.time - 1; }
  }
  hear(pos, loud) {
    if (this.dead) return;
    const d = this.pos.distanceTo(pos), r = loud * (this.def.hearing ? 1.6 : 1);
    if (d < r) this.notice(pos);
  }
  perceive(dt) {
    const p = W.player; this.seesPlayer = false;
    if (!p || p.dead) return;
    const eye = this.headPos(), tgt = p.chestPos();
    const dist = eye.distanceTo(tgt);
    const range = (W.room.dark ? 14 : 30) * (this.aware ? 1.3 : 1) * (p.concealed ? 0.3 : 1);
    if (dist > range) return;
    if (p.concealed && !this.aware && dist > 3) return;
    const to = TMP.subVectors(tgt, eye).setY(0).normalize();
    const fov = this.aware ? -0.2 : 0.35;
    if (to.dot(this.forward()) < fov && dist > 2.5) return;
    if (!W.phys.los(eye, tgt, GROUPS.rayWorld)) return;
    // невнимательный замечает не сразу
    if (!this.aware) { this.spotMeter = (this.spotMeter || 0) + dt * (12 / Math.max(2, dist)) * (p.sprinting ? 2 : 1) * (p.crouch ? 0.5 : 1); if (this.spotMeter < 1) return; }
    this.seesPlayer = true; this.lastSeen = p.pos.clone(); this.lastSeenT = W.time;
    if (!this.aware) this.notice(p.pos);
  }
  // --- урон
  damage(dmg, o = {}) {
    if (this.dead) return;
    let k = 1;
    if (this.guardian && o.dir && this.forward().dot(o.dir)>.4) k*=1.5;
    if (!this.guardian && !this.aware) { k *= 2; o.crit = true; } // внезапность
    let armorHit = !!this.def.frontArmor;
    if (this.def.frontArmor && o.dir && !(this.club && o.head)) { const f = this.forward(); const dot = -o.dir.x * f.x - o.dir.z * f.z; armorHit = dot > 0.3; if (armorHit) k *= 1 - this.def.frontArmor; else if (this.def.weakBack && dot < -0.4 && o.kind !== 'blast') { k *= 2.5; o.crit = true; this.tankHit = true; } }
    if (this.shield > 0) k *= 0.35;
    if (this.chargeStunT > 0) k *= 1.5;
    if (o.head && this.def.low) k *= 0.8;
    const dm = dmg * k;
    this.hp -= dm; this.flash = 0.08;
    emit('enemyHit', this, dm, o);
    if (o.point && W.fx) { W.fx.blood(o.point, o.dir ? o.dir.clone() : null, o.head ? 14 : 7); W.fx.sparks(o.point, 4, o.dir, 0xffe0a0); }
    const armored = this.shield > 0 || this.def.fly || this.def.stationary || this.def.role === 'hound' || armorHit;
    audio.syn('impact', { pos: o.point || this.chestPos(), mat: armored ? 'metal' : 'flesh', vol: 0.6 });
    if (o.push && this.ch) this.knock = (this.knock || new THREE.Vector3()).addScaledVector(o.dir || new THREE.Vector3(), o.push * 0.5);
    // бьёт спутница — заметил её, и тянет переключиться на неё (companions.js pickFoe)
    if (o.source && o.source.isAlly) { this.notice(o.source.pos); this.provokedT = W.time + 4; this.foeT = 0; }
    else this.notice(W.player ? W.player.pos : null);
    if (this.hp <= 0) { this.die(o); return; }
    if (Math.random() < 0.25) director.bark(this, 'hurt');
    if (this.rig && dm > this.maxHp * 0.12 && !this.over) this.rig.play('Hit', { weight: 0.7, fadeIn: 0.04, fadeOut: 0.2 });
    if (dm > this.maxHp * 0.25) this.stun = Math.max(this.stun, 0.25);
    // увернуться, если по нему палят
    if (this.def.dodge && this.dodgeCd <= 0 && Math.random() < 0.5) this.doDodge();
  }
  burn(t, dps) { if (W.room?.office) { W.room.office.water.start(); return; } this.burnT = Math.max(this.burnT, t); this.burnDps = Math.max(this.burnDps, dps); }
  die(o) {
    if(this.arrive?.kind==='windowRope'){
      const a=this.arrive;a.release();this.arrive=null;
      this.pos.copy(a.land);this.group.position.copy(this.pos);this.group.updateMatrixWorld(true);
    }
    this.dead = true; this.hp = 0;
    if (this.scout) { this.scout.retireScout(); this.scout = null; }
    if (this.isScout && this.launcher.scout === this) {
      this.launcher.scout = null;
      this.launcher.scoutReady = W.time + 12;
    }
    for(const g of [this.shieldMesh,this.club,this.laptop]) if(g)g.visible=false;
    if((this.def.variant || this.crouchW) && this.rig){this.rig.root.rotation.x=0;this.rig.root.position.set(0,0,0);}
    this.stopOsaVoice();
    director.release(this);
    if (this.ch) { W.phys.removeCharacter(this.ch); this.ch = null; }
    if (this.laser) this.laser.visible = false;
    const back = o.dir ? (o.dir.x * Math.sin(this.yaw) + o.dir.z * Math.cos(this.yaw)) < 0 : true;
    let gib = false; try { gib = o.kind==='window' || gibEnemy(this, o); } catch (er) { console.warn('разлёт', er); }
    this.gibbed = gib;
    if (gib) { if (this.rig) this.rig.dead = true; }
    else if (this.rig) { this.rig.play(back ? 'DeathBack' : 'DeathFwd', { hold: true, fadeIn: 0.05 }); this.rig.dead = true; }
    else if (this.model) { this.fallV = new THREE.Vector3(o.dir ? o.dir.x * 3 : 0, 2, o.dir ? o.dir.z * 3 : 0); }
    this.corpseT = 0; this.knock = o.dir ? o.dir.clone().multiplyScalar((o.push || 2) * 0.6 + 1.5) : new THREE.Vector3();
    audio.syn('clank', { pos: this.chestPos(), vol: 0.9 }); audio.syn('metal', { pos: this.chestPos(), vol: 0.5 });   // гибель робота — железо, без голоса
    W.fx && W.fx.sparks(this.chestPos(), 20); W.fx && W.fx.smoke(this.chestPos(), 4);
    if (this.def.weakBack && (this.tankHit || Math.random() < 0.3)) setTimeout(() => explode(this.chestPos(), 3.2, 40 * this.dmgMul, 'world', { burn: true }), 250);
    if (!this.isScout && (this.def.role === 'drone' || this.kamikaze)) explode(this.pos.clone(), 2.2, 22 * this.dmgMul, 'world');
    for (const e of W.enemies) if (!e.dead && e !== this && e.pos.distanceTo(this.pos) < 14 && Math.random() < 0.35) { director.bark(e, 'ally'); break; }
    emit('enemyKilled', this, o);
  }
  doDodge() {
    if (!this.ch) return;
    this.dodgeCd = rand(2.2, 3.5);
    const r = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).multiplyScalar(chance(.5) ? 1 : -1);
    this.dash = { v: r.multiplyScalar(9), t: 0.35 };
    if (this.rig) this.rig.play('Roll', { speed: 1.5, fadeIn: 0.05 });
    audio.play('dodge', { pos: this.pos, vol: 0.6 });
  }
  // --- мышление
  think() {
    const d = this.def, p = W.player; if (!p) return;
    if (!this.aware) {
      // гуляет/сидит — «обжитая» комната
      if (this.pose === 'patrol' && (!this.path || !this.path.length)) this.setGoal(W.nav.randomFree());
      return;
    }
    if (this.flee || this.coverFight || (this.perchT>0 && this.path?.length)) return;
    const target = this.seesPlayer ? p.pos : (this.lastSeen || p.pos);
    const dist = this.pos.distanceTo(p.pos);
    const sinceSeen = W.time - this.lastSeenT;
    const role = d.role;
    if (!this.seesPlayer && sinceSeen > 3 && Math.random() < 0.08) director.bark(this, sinceSeen > 8 ? 'search' : 'lost');
    // Двойка V2 выкуривает гранатой (автор 2026-12-09): Санко засела на одном месте, а этой Двойке её не видно
    if (d.arsenal && this.smokeOut(dist, sinceSeen)) return;
    if (role === 'rifleman' || role === 'commander' || role === 'heavy' || role === 'launcher') {
      if (this.hp < this.maxHp * 0.3 && !this.retreated) { this.retreated = true; director.bark(this, 'retreat'); const c = findCover(this, p.pos, { pref: 16, radius: 14 }); if (c) this.setGoal(c); return; }
      // она перезаряжается — дави
      if (p.reloading && dist < 16 && role !== 'commander' && role !== 'launcher' && !this.pushed) { this.pushed = true; director.bark(this, 'pushReload'); this.setGoal(p.pos.clone().lerp(this.pos, 0.5)); return; }
      if (!p.reloading) this.pushed = false;
      // граната, если засела
      if (d.grenade && sinceSeen > 1.5 && sinceSeen < 8 && director.playerStillT > 2.5 && this.special <= 0 && dist < 20) { this.throwGrenade(this.lastSeen); this.special = rand(8, 12); return; }
      const needMove = !this.goal || this.goal.distanceTo(this.pos) < 0.6 && (this.exposedT > 2.5 || !this.seesPlayer && sinceSeen > 2.5);
      // цель на другом этаже — идёт к ней по лестнице и стреляет на ходу, если видит (укрытия ищутся только на своём этаже);
      // Гранит, который её видит, остаётся внизу и бьёт навесом. На самом марше не стоит никто: лестница одна, сзади очередь
      const onRamp = W.nav.multi && !!W.nav.onRamp(this.pos);
      const upTo = W.nav.multi && (onRamp || W.nav.layerOf(target) !== W.nav.layerOf(this.pos) && !(role === 'launcher' && this.seesPlayer));
      if (upTo) { if (!this.goal || this.goal.distanceTo(target) > 1.5 || !this.path || !this.path.length || Math.random() < 0.1) this.setGoal(target, 1.2); }
      else if (!this.goal || needMove || Math.random() < 0.12) {
        const flank = director.flanker === this;
        const pref = d.pref || (role === 'commander' ? 14 : role === 'heavy' ? 7 : 11);
        // дробовик лезет вплотную, Гранит не подпускает ближе 7 м
        if (d.rush && this.seesPlayer && dist > 4) { this.setGoal(p.pos.clone().lerp(this.pos, 0.25)); return; }
        if (role === 'launcher' && dist < 7) { const away = this.pos.clone().sub(p.pos).setY(0).normalize(); this.setGoal(this.pos.clone().addScaledVector(away, 6)); return; }
        const c = findCover(this, target, { pref, flank, radius: flank ? 16 : 11, allowOpen: !this.seesPlayer || role === 'heavy' || role === 'launcher' });
        if (c) this.setGoal(c);
        else if (!this.seesPlayer) this.setGoal(target);
      }
      if (role === 'commander') this.commanderSupport();
      if (role === 'heavy' && d.charge && this.special <= 0 && this.seesPlayer && dist < 10 && dist > 3 && Math.abs(p.pos.y - this.pos.y) < 0.8) this.startCharge();
    } else if (role === 'flamer') {
      this.setGoal(target, 0.9);
    } else if (role === 'sniper') {
      if (dist < 8 || !this.goal || (this.shotsHere || 0) >= 2 || (!this.seesPlayer && sinceSeen > 2)) {
        const c = findCover(this, target, { pref: d.pref || 18, radius: 18, allowOpen: true, minRange: 9 });
        if (c) { this.setGoal(c); this.shotsHere = 0; }
      }
    } else if (role === 'screamer') {
      // кричит стоя — но не на марше и не с другого этажа (встала на ступенях — лестница заперта)
      const climb = W.nav.multi && (W.nav.onRamp(this.pos) || W.nav.otherFloor(this.pos, p.pos));
      if (dist > 6 || !this.seesPlayer || climb) this.setGoal(target, 0.7); else this.path = null;
    } else if (role === 'blade' || role === 'crawler' || role === 'hound') {
      this.path = null; this.goal = null; // поле потоков в act()
    }
  }
  setGoal(pos, tol = 0.4) {
    if (!pos) return;
    // высоту цели не обнуляем: по ней сетка путей понимает, на каком этаже цель (ai.js, слои)
    this.goal = pos.clone(); if (!W.nav.multi) this.goal.y = 0;
    const path = W.nav.path(this.pos, this.goal);
    this.path = path || [this.goal.clone()]; this.pathTol = tol;
  }
  commanderSupport() {
    // лечит самого побитого союзника
    let best = null, bv = 0.85;
    for (const e of W.enemies) if (!e.dead && e !== this && e.pos.distanceTo(this.pos) < 13) { const f = e.hp / e.maxHp; if (f < bv) { bv = f; best = e; } }
    if (best && this.special <= 0) {
      best.hp = Math.min(best.maxHp, best.hp + best.maxHp * 0.3); best.shield = 3;
      this.special = 4; director.bark(this, 'heal');
      if (W.fx) W.fx.beam(this.chestPos(), best.chestPos(), 0x60ffb0, 0.6);
      audio.play('repair', { pos: best.chestPos(), vol: 0.8 });
    }
    // подкрепление — один раз, когда отряд поредел
    if (!this.calledHelp && W.enemies.filter((e) => !e.dead).length <= 2 && W.room && !W.room.cell.reinforced) {
      this.calledHelp = true; W.room.cell.reinforced = true;
      emit('subtitle', this.def.nm, 'Запрашиваю подкрепление!', this);
      audio.syn('foghorn', { pos: this.pos, vol: 0.7 });   // сигнал вызова подмоги (вместо голоса)
      setTimeout(() => emit('reinforce', 2), 2500);
    }
  }
  // при любом стволе Двойки: Санко дольше 5 с в круге 3 м (director.campT), Двойка видела её там же, но уже секунду не видит;
  // своя пауза 9–14 с и общая 4 с на всех Двоек, чтобы не засыпали разом; в обучении не бросает (там Двойка не ранит)
  smokeOut(dist, sinceSeen) {
    if (W.run && W.run.tutorial) return false;
    if (this.grenAt === undefined) this.grenAt = W.time + rand(2, 5);
    if (W.time < this.grenAt || W.time < director.grenAt || director.campT < 5 || !director.campPos) return false;
    if (!this.lastSeen || sinceSeen < 1 || sinceSeen > 15 || this.lastSeen.distanceTo(director.campPos) > 3.5) return false;
    if (dist < 5 || dist > 22 || Math.abs(director.campPos.y - this.pos.y) > 3) return false;
    this.throwGrenade(this.lastSeen); this.grenAt = W.time + rand(9, 14); director.grenAt = W.time + 4;
    return true;
  }
  throwGrenade(at) {
    if (!at) return;
    director.bark(this, 'grenade', true);
    const from = this.chestPos().add(new THREE.Vector3(0, .3, 0));
    const to = at.clone().add(new THREE.Vector3(rand(-1, 1), 0, rand(-1, 1)));
    const flat = to.clone().sub(from).setY(0); const L = flat.length();
    const T = clamp(L / 12, 0.6, 1.4);
    const v = flat.divideScalar(T); v.y = (to.y - from.y + 0.5 * 14 * T * T) / T;
    const pj = spawnProjectile('grenade', from, v.clone().normalize(), { team: 'enemy', dmg: 26 * this.dmgMul, speed: v.length(), col: 0x3a4a3a });
    pj.vel.copy(v); pj.fuse = T + 0.6;
    if (this.rig) this.rig.play('Punch', { speed: 1.3 });
  }
  startCharge() {
    this.special = rand(6, 9);
    director.bark(this, 'suppress', true);
    this.chargeWind = 0.55; this.flash = 0.55;
    audio.syn('shutter', { pos: this.pos, vol: 0.8 });   // замах перед рывком
  }
  // --- действие
  act(dt) {
    const d = this.def, p = W.player;
    let want = new THREE.Vector3();
    let face = null;
    const dist = p ? this.pos.distanceTo(p.pos) : 99;
    const spd = this.speed * (this.slow > 0 ? 0.5 : 1) * (this.buff > 0 ? 1.3 : 1) * (W.room.cell.mutator === 'fast' ? 1.35 : 1);
    if (!this.aware) {
      if (this.pose === 'patrol') want = this.follow(spd * 0.4);
    } else if (this.reactT > 0) { face = p.pos; }
    else if (this.dash) { want.copy(this.dash.v).divideScalar(spd || 1); this.dash.t -= dt; if (this.dash.t <= 0) this.dash = null; }
    else if (this.chargeWind > 0) { this.chargeWind -= dt; face = p.pos; if (this.chargeWind <= 0) { this.charging = { dir: p.pos.clone().sub(this.pos).setY(0).normalize(), t: 1.1 }; audio.syn('swoosh', { pos: this.pos }); } }
    else if (this.charging) {
      want.copy(this.charging.dir).multiplyScalar(11 / spd); this.charging.t -= dt; face = this.pos.clone().add(this.charging.dir);
      if (dist < 1.4 && W.phys.los(this.chestPos(),p.chestPos(),GROUPS.rayWorld)) { this.ramHit=.32; p.damage(24 * this.dmgMul, { dir: this.charging.dir, source: this, push: 12 }); this.charging = null; }
      else if (this.charging.t <= 0 || this.blocked) { if (this.blocked) { this.ramHit=.32; this.chargeStunT = 1.2; W.shake = 0.3; audio.syn('metal', { pos: this.pos, pitch: 0.5 }); } this.charging = null; }
    } else {
      const role = d.role;
      if (role === 'blade' || role === 'crawler' || role === 'hound') {
        // стая: у каждого свой угол захода
        let tgt = p.pos;
        if (role === 'hound' || (role === 'blade' && director.flanker === this)) { const off = (this.flankAng ??= rand(-1.2, 1.2)); const away = this.pos.clone().sub(p.pos).setY(0).normalize(); const rot = away.applyAxisAngle(UP, off); if (dist > 3) tgt = p.pos.clone().addScaledVector(rot, 2.5); }
        // в комнате с этажами — всегда путь через слои: поле потоков лестниц не знает (на нижней половине марша враг
        // «на земле», поле тянуло его со ступеней вбок, и стая качалась вверх-вниз), а двери в 1 м у него закрыты
        const ml = W.nav.multi;
        const fd = ml ? this.pathDir(p.pos) : W.nav.flowDir(this.pos, tgt, p.isAlly ? p.id : 0);
        if (fd) want.copy(fd);
        // напрямую — только на одном этаже и не с марша (видит сквозь проём — бежал в край плиты)
        const sameFloor = !ml || (!W.nav.onRamp(this.pos) && W.nav.layerOf(p.pos) === W.nav.layerOf(this.pos));
        if (sameFloor && Math.abs(p.pos.y - this.pos.y) < 1.2 && W.phys.los(this.chestPos(), p.chestPos(), GROUPS.rayWorld) && dist < 6) want.copy(p.pos).sub(this.pos).setY(0).normalize();
        // зигзаг, когда в прицеле
        if (role === 'blade' && p.aimDir) { const to = this.pos.clone().sub(p.pos).setY(0).normalize(); if (to.dot(p.aimDir) > 0.93 && dist > 4) want.add(new THREE.Vector3(-want.z, 0, want.x).multiplyScalar(Math.sin(W.time * 6) * 0.8)); if (to.dot(p.aimDir) > 0.97 && this.dodgeCd <= 0 && dist < 12 && chance(0.04)) this.doDodge(); }
        face = p.pos;
        this.melee(dt, dist);
        if (this.retreatT > 0) { want.multiplyScalar(-0.7); this.retreatT -= dt; }
      } else if (role === 'drone') {
        this.droneAct(dt, dist); return;
      } else if (role === 'turret') {
        this.turretAct(dt, dist); return;
      } else {
        want = this.follow(spd);
        if (this.seesPlayer) face = p.pos;
        if (role === 'launcher') this.launcherAct(dt, dist); else this.shoot(dt, dist);
        if (role === 'screamer') this.scream(dt, dist);
      }
    }
    this.move(dt, want, spd, face);
  }
  // направление по пути через этажи (стая ближнего боя в здании): путь пересчитывается раз в полсекунды
  pathDir(goal) {
    if (!this.mp || W.time - this.mpT > 0.5) { this.mp = W.nav.path(this.pos, goal) || []; this.mpT = W.time; }
    while (this.mp.length && Math.hypot(this.mp[0].x - this.pos.x, this.mp[0].z - this.pos.z) < 0.45) this.mp.shift();
    if (!this.mp.length) return null;
    return W.nav.rampAim(this.pos, this.mp[0]) || new THREE.Vector3(this.mp[0].x - this.pos.x, 0, this.mp[0].z - this.pos.z).normalize();
  }
  follow(spd) {
    const v = new THREE.Vector3();
    if (!this.path || !this.path.length) return v;
    const nxt = this.path[0];
    const to = TMP2.set(nxt.x - this.pos.x, 0, nxt.z - this.pos.z); const L = to.length();
    if (L < (this.path.length === 1 ? this.pathTol || 0.4 : 0.5)) { this.path.shift(); return v; }
    const ra = W.nav.multi && W.nav.rampAim(this.pos, nxt); if (ra) return v.copy(ra);
    return v.copy(to).divideScalar(L);
  }
  move(dt, want, spd, face) {
    if (this.yieldT > 0 && !this.charging && !this.dash) want = this.yieldV.clone().multiplyScalar(0.8);
    if (this.stun > 0) { want.set(0, 0, 0); }
    const acc = 1 - Math.exp(-dt * 10);
    this.vel.x += (want.x * spd - this.vel.x) * acc; this.vel.z += (want.z * spd - this.vel.z) * acc;
    if (this.knock) { this.vel.add(this.knock); this.knock.multiplyScalar(Math.exp(-dt * 8)); if (this.knock.lengthSq() < 0.01) this.knock = null; }
    if (this.ch) {
      this.ch.vy = this.ch.grounded ? -1 : this.ch.vy - 20 * dt;
      const before = this.pos.clone();
      const n = W.phys.moveCharacter(this.ch, this.vel.x * dt, this.ch.vy * dt, this.vel.z * dt, GROUPS.char);
      this.pos.set(n.x, n.y - (this.ch.halfH + this.ch.radius), n.z);
      const moved = this.pos.distanceTo(before);
      this.blocked = want.lengthSq() > 0.1 && moved < spd * dt * 0.25;
      if (this.blocked && this.path && this.path.length && (this.stuckT = (this.stuckT || 0) + dt) > 0.8) { this.stuckT = 0; if (this.goal) this.setGoal(this.goal); }
      // пробка (вход на лестницу, дверь): упёрся в соседа — полшага в сторону от него, потом снова к цели.
      // Иначе двое у марша шириной 1 м ждут друг друга бесконечно
      this.jamT = this.blocked ? (this.jamT || 0) + dt : Math.max(0, (this.jamT || 0) - dt);
      if (this.jamT > 0.6 && !this.yieldT) {
        this.jamT = 0; let o = null, od = 1.1;
        for (const e of W.enemies) if (e !== this && !e.dead && e.ch) { const dd = Math.hypot(e.pos.x - this.pos.x, e.pos.z - this.pos.z); if (dd < od && Math.abs(e.pos.y - this.pos.y) < 1.2) { od = dd; o = e; } }
        if (o) { const a = Math.atan2(this.pos.z - o.pos.z, this.pos.x - o.pos.x) + rand(-1, 1); this.yieldV = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)); this.yieldT = rand(0.35, 0.7); }
      }
      if (this.yieldT > 0) { this.yieldT -= dt; if (this.yieldT <= 0) { this.yieldT = 0; this.mp = null; } }
    }
    const target = face ? Math.atan2(face.x - this.pos.x, face.z - this.pos.z) : (this.vel.lengthSq() > 0.3 ? Math.atan2(this.vel.x, this.vel.z) : this.yaw);
    this.yaw = dampAngle(this.yaw, target, 9, dt);
  }
  melee(dt, dist) {
    const d = this.def, p = W.player;
    const reach = d.role === 'hound' ? 1.25 : 1.35;
    if (this.cd > 0) return;
    if (dist < 4.5 && dist > 2.2 && (d.role === 'blade' || d.role === 'crawler') && Math.abs(p.pos.y - this.pos.y) < 0.8 && chance(0.03)) {
      this.dash = { v: p.pos.clone().sub(this.pos).setY(0).normalize().multiplyScalar(d.role === 'crawler' ? 10 : 12), t: 0.28 };
      audio.syn('swoosh', { pos: this.pos }); this.cd = 0.3; return;
    }
    if (dist < reach) {
      this.cd = d.role === 'hound' ? 0.8 : 1.0;
      if (this.rig) this.rig.play(d.role === 'crawler' || this.club ? 'Punch' : chance(.5) ? 'Punch' : 'Kick', { speed: 1.4 });
      const tg = p;   // цель — та, на кого замахнулся (Санко или спутница): удар приходит позже, когда W.player уже другой
      setTimeout(() => { if (this.dead || this.removed || !tg || tg.dead) return; if (this.pos.distanceTo(tg.pos) < reach + 0.4 && (!d.variant || W.phys.los(this.chestPos(),tg.chestPos()))) {
        tg.damage(d.melee * this.dmgMul, { dir: tg.pos.clone().sub(this.pos).setY(0).normalize(), source: this, melee: true, push: this.club?7:3 });
        if(this.club){tg.slowT=Math.max(tg.slowT||0,1.3);W.fx?.sparks(tg.chestPos(),9);}
      } }, 180);
      audio.play(pick(['kat_sw1', 'kat_sw2', 'kat_sw3']), { pos: this.pos, vol: 0.7 });
      if (d.role === 'hound') { this.retreatT = 0.6; this.lungeT = 0.35; }   // рывок собаки (dogPose)
    }
  }
  shoot(dt, dist) {
    const d = this.def, p = W.player;
    if (!d.gun && d.role !== 'heavy') return;
    if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) { this.mag = d.mag || 12; audio.play('riflein', { pos: this.pos, vol: 0.5 }); } return; }
    if (!this.seesPlayer || dist > d.range) { director.release(this); return; }
    if (this.offAim()) return;   // сначала развернуться к цели
    if (d.role === 'flamer') {
      if (dist < d.range && this.cd <= 0) {
        this.cd = 0.14;
        const m = this.muzzle(); const dir = p.chestPos().sub(m).normalize();
        dir.x += rand(-.12, .12); dir.y += rand(-.05, .08); dir.z += rand(-.12, .12);
        spawnProjectile('fire', m, dir, { team: 'enemy', dmg: d.dmg * this.dmgMul, speed: 10, life: 0.6 });
        if (!this.flameSnd || W.time - this.flameSnd > 0.5) { this.flameSnd = W.time; audio.play('flame_f', { pos: m, vol: 0.6 }); }
      }
      return;
    }
    if (d.role === 'sniper') { this.snipe(dt, dist); return; }
    if (!director.request(this)) return;
    if (this.burstLeft <= 0) {
      if (this.cd > 0) return;
      this.burstLeft = d.burst || 3; this.burstT = 0;
      if (this.firstBurst === undefined) this.firstBurst = true;
      // пулемёт: стволы раскручиваются — слышно и видно, есть миг уйти за укрытие
      if (d.spin) { this.spinT = d.spin; audio.syn('shutter', { pos: this.pos, vol: 0.7 }); audio.play('rifleout', { pos: this.pos, vol: 0.6, rate: 0.7 }); }
    }
    if (this.spinT > 0) { this.spinT -= dt; if (W.fx && Math.random() < 0.3) W.fx.sparks(this.muzzle(), 1, null, 0xffc060); return; }
    this.burstT -= dt;
    if (this.burstT > 0) return;
    this.burstT = d.rof || 0.12; this.burstLeft--; this.mag--;
    const m = this.muzzle();
    const tgt = p.chestPos();
    // точность: дальность, движение игрока, первая очередь мажет
    const sp = (d.spread || 0.05) + dist * 0.005 + (p.speedNow > 3 ? 0.05 : 0) + (this.firstBurst ? 0.1 : 0) + (p.rolling ? 0.3 : 0) + (W.run && W.run.zoneIdx === 1 ? 0.02 : 0);
    const aim = tgt.sub(m).normalize();
    for (let k = 0; k < (d.pellets || 1); k++) {
      const dir = aim.clone(); dir.x += rand(-sp, sp); dir.y += rand(-sp, sp) * 0.7; dir.z += rand(-sp, sp); dir.normalize();
      hitscan(m, dir, { team: 'enemy', dmg: d.dmg * this.dmgMul, range: d.range, source: this, col: 0xff8060, tracerChance: d.pellets ? 0.5 : 1, push: d.pellets ? 0.8 : 1.5 });
    }
    audio.play(d.snd || 'e_rifle', { pos: m, vol: 0.85, rate: d.role === 'commander' ? 1.1 : 1 });
    W.fx && W.fx.flash(m, 0.35, 0.04, 0xffa060); W.fx && W.fx.light(m, 0xffa050, 2.2, 5, 0.05);
    // пуля мимо уха
    if (W.player && Math.random() < 0.3) audio.syn('whiz', { pos: W.player.headPos().add(new THREE.Vector3(rand(-1, 1), 0, rand(-1, 1))), vol: 0.5 });
    emit('noise', m, 25);
    if (this.burstLeft <= 0) { this.cd = rand(0.9, 1.6) / (this.buff > 0 ? 1.4 : 1); this.firstBurst = false; director.release(this); if (Math.random() < 0.3) director.release(this); }
    if (this.mag <= 0) { this.reloadT = 1.8; audio.play('rifleout', { pos: this.pos, vol: 0.5 }); if (Math.random() < 0.6) director.bark(this, 'reload'); }
  }
  snipe(dt, dist) {
    const p = W.player;
    if (!this.aimT) { if (this.cd > 0) return; this.aimT = this.def.aim || 1.3; audio.play('e_laser2', { pos: this.pos, vol: 0.4, rate: 0.6 }); }
    this.aimT -= dt;
    const m = this.muzzle(), tgt = p.chestPos();
    this.laser.visible = true; this.laser.geometry.setFromPoints([m, tgt]);
    if (this.aimT <= 0) {
      this.aimT = 0; this.laser.visible = false; this.cd = rand(2.2, 3); this.shotsHere = (this.shotsHere || 0) + 1;
      const sp = p.rolling ? 0.3 : p.speedNow > 4 ? 0.035 : 0.008;
      const dir = tgt.sub(m).normalize(); dir.x += rand(-sp, sp); dir.y += rand(-sp, sp); dir.normalize();
      const rail = this.def.gun !== 'sniper';
      hitscan(m, dir, { team: 'enemy', dmg: this.def.dmg * this.dmgMul, range: 60, source: this, beam: rail, col: rail ? 0xff4040 : 0xffe0a0, tracerChance: 1, push: 6, pierce: 0 });
      audio.play(this.def.shotSnd || 'rg_f1', { pos: m, vol: 1, rate: rail ? 0.8 : 0.9 }); emit('noise', m, 30);
      W.fx && W.fx.flash(m, 0.4, 0.05, rail ? 0xff6060 : 0xffc080);
      if (this.goal) this.thinkT = 0.1;
    }
  }
  scream(dt, dist) {
    const p = W.player;
    if (this.screamWind > 0) {
      this.screamWind -= dt; this.flash = 0.1;
      if (this.screamWind <= 0) {
        if (audio.buffers.siren_echo) audio.play('siren_echo', { pos: this.pos, vol: .85, ref: 5, jit: 0, rev: .32 });
        else audio.syn('veil', { pos: this.pos, vol: 1.2 });
        const half = Math.PI / 4, f = this.forward();
        W.fx?.ring(this.pos, 9, 0xff60a0, .5, { yaw:this.yaw, half });
        const to = p.pos.clone().sub(this.pos).setY(0); const L = to.length(); to.normalize();
        if (L < 9 && Math.abs(p.pos.y-this.pos.y)<2 && to.dot(f) >= Math.cos(half) && W.phys.los(this.headPos(), p.chestPos(), GROUPS.rayWorld)) { p.damage(this.def.dmg * this.dmgMul, { dir: to, source: this, push: 6, kind: 'sonic' }); p.slowT = 2.2; W.shake = 0.35; }
        for (const e of W.enemies) if (!e.dead && e !== this && e.pos.distanceTo(this.pos) < 11 &&
          e.pos.clone().sub(this.pos).setY(0).normalize().dot(f) >= Math.cos(half) &&
          W.phys.los(this.headPos(),e.chestPos(),GROUPS.rayWorld)) e.buff = 5;
      }
      return;
    }
    if (this.special <= 0 && dist < 8 && this.seesPlayer && !this.offAim()) { this.special = rand(5, 7); this.screamWind = 0.7; director.bark(this, 'scream', true); if (this.rig && this.rig.actions.Siren_alarm) this.rig.play('Siren_alarm', { speed: 1.5 }); }
  }
  droneAct(dt, dist) {
    const p = W.player;
    this.updateOsaVoice();
    const t = W.time + (this.phase ??= rand(0, 10));
    // коридор высот: в помещении — под потолком, на улице — не выше 7 м; на эстакаде — не ниже настила
    const R = W.room, top = R.indoor ? Math.max(1.3, R.H - 0.45) : 7, bot = R.indoor ? 0.9 : 1.2;
    if (this.hover > top - 0.3) this.hover = Math.max(bot + 0.3, top - 0.3 - Math.random() * 0.4);
    if (!this.aware) {
      const dy = Math.min(top, this.hover + Math.sin(t * 2) * .1) - this.pos.y;
      flyDrone(this, new THREE.Vector3(0,clamp(dy/Math.max(dt,.001),-5,5),0), dt);
      return;
    }
    const to = p.pos.clone().sub(this.pos).setY(0); const L = to.length(); to.normalize();
    let v = new THREE.Vector3();
    // выпущен Гранитом: короткий вылет из блока вверх-вперёд, потом сразу пике
    if (this.launchT > 0) { this.launchT -= dt; flyDrone(this,this.launchV,dt); this.launchV.y -= 6 * dt; this.yaw = dampAngle(this.yaw, Math.atan2(to.x, to.z), 10, dt); this.group.position.copy(this.pos); return; }
    if (this.kamikaze || this.hp < this.maxHp * 0.4) { this.kamikaze = true; v.copy(p.chestPos()).sub(this.pos).normalize().multiplyScalar(this.diveSpd || 9); if (this.pos.distanceTo(p.chestPos()) < 0.9) { this.die({}); return; } }
    else { const pref = 8; v.addScaledVector(to, (L - pref) * 0.8); v.add(new THREE.Vector3(-to.z, 0, to.x).multiplyScalar(Math.sin(t * 0.7) * 4)); v.y = (this.hover + Math.sin(t * 1.3) * 0.4 - this.pos.y) * 2; }
    if (v.length() > this.speed * 1.5) v.setLength(this.speed * 1.5);
    // С эстакад и вертибёрда снижаемся с проверкой препятствий, без скачка сквозь крышу.
    if (dt>0) v.y = clamp(v.y, Math.min(5,(bot-this.pos.y)/dt), Math.max(-5,(top-this.pos.y)/dt));
    flyDrone(this, v, dt);
    this.yaw = dampAngle(this.yaw, Math.atan2(to.x, to.z), 6, dt);
    if (this.seesPlayer && this.cd <= 0 && !this.kamikaze) { this.cd = rand(1.1, 1.6); spawnProjectile('shock', this.pos.clone(), p.chestPos().sub(this.pos).normalize(), { team: 'enemy', dmg: this.def.dmg * this.dmgMul, speed: 16, col: 0xffd060 }); audio.play('e_laser1', { pos: this.pos, vol: 0.6, rate: 1.4 }); }
    this.group.position.copy(this.pos);
  }
  turretAct(dt, dist) {
    const p = W.player, U = this.model.userData, head = U.head;
    // точка на антенне: спокойно — редкое мигание, видит цель — частое
    if (U.dot) { const f = this.seesPlayer ? 5 : this.aware ? 2.5 : 1; U.dot.visible = Math.sin(W.time * Math.PI * 2 * f + (this.phase ??= rand(0, 6))) > 0.35; }
    if (U.turn) { this.kick = Math.max(0, (this.kick || 0) - dt * 4); U.turn.position.z = -0.06 * this.kick; }
    // не видит — осматривается: башня ходит из стороны в сторону, а не крутится волчком
    if (!this.aware || !this.seesPlayer) { if (U.model) { this.scanBase ??= this.yaw; head.rotation.y = dampAngle(head.rotation.y, this.scanBase + Math.sin(W.time * 0.7 + (this.phase || 0)) * 1.1, 2, dt); } else head.rotation.y += dt * 0.6; this.laser.visible = false; this.aimT = 0; return; }
    const ty = Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
    head.rotation.y = dampAngle(head.rotation.y, ty, 4, dt);
    this.barrel = this.barrel || 0;
    const m = U.muz ? head.localToWorld(U.muz[this.barrel % 2].clone()) : head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(Math.sin(head.rotation.y) * .8, 0, Math.cos(head.rotation.y) * .8));
    this.laser.visible = true; this.laser.geometry.setFromPoints([m, p.chestPos()]);
    if (this.burstLeft > 0) {
      this.burstT -= dt; if (this.burstT <= 0) { this.burstT = 0.1; this.burstLeft--; this.barrel = (this.barrel || 0) + 1; this.kick = 1; const dir = new THREE.Vector3(Math.sin(head.rotation.y), 0, Math.cos(head.rotation.y)); dir.y = (p.chestPos().y - m.y) / Math.max(1, dist); dir.x += rand(-.04, .04); dir.normalize(); hitscan(m, dir, { team: 'enemy', dmg: this.def.dmg * this.dmgMul, range: 30, source: this, col: 0xff6040, tracerChance: 1 }); audio.play('e_rifle', { pos: m, vol: 0.8, rate: 1.2 }); W.fx && W.fx.flash(m, .3, .04); }
      if (this.burstLeft <= 0) this.cd = 1.6;
    } else if (this.cd <= 0) { this.aimT = (this.aimT || 0) + dt; if (this.aimT > 0.6) { this.aimT = 0; this.burstLeft = this.def.burst; } }
  }
  // ракетные блоки Гранита: кости podL / podR, выход — над блоком
  podPos(side) {
    const b = this.rig && this.rig.allBones['pod' + side];
    if (b) return b.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.35, 0));
    return this.chestPos().add(new THREE.Vector3(0, 0.7, 0));
  }
  // Разведчик не участвует в выборе цели отряда и не переходит в пике.
  scoutAct(dt) {
    const hero = W.player;
    if (this.launcher.dead || this.launcher.removed) { this.retireScout(); return; }
    this.updateOsaVoice();
    if (!hero || hero.dead) return;
    if (this.launchT > 0) {
      this.launchT -= dt;
      flyDrone(this,this.launchV,dt);
      this.launchV.y -= 6*dt;
      return;
    }
    const delta = this.pos.clone().sub(hero.pos).setY(0);
    const dist = delta.length();
    const angle = dist > .1 ? Math.atan2(delta.x,delta.z) : this.yaw;
    const orbit = dist < 6;
    const height = hero.pos.y + (orbit ? 2.45 + .28*Math.sin(W.time*2) : 3.2);
    const target = hero.pos.clone().setY(W.room.indoor ? Math.min(height,W.room.H-.7) : height);
    if (orbit) {
      target.x += Math.sin(angle+.48)*3.9;
      target.z += Math.cos(angle+.48)*3.9;
    }
    const v = target.sub(this.pos).multiplyScalar(orbit ? 3 : 2).clampLength(0,orbit ? 12 : 19);
    flyDrone(this,v,dt);
    this.face(hero.pos,dt,10);
    // В тупике или на другом этаже подбираем простреливаемую точку у Санко.
    this.scanT = (this.scanT || 0) - dt;
    if (this.scanT > 0) return;
    this.scanT = .2;
    const visible = W.phys.los(hero.headPos(),this.pos,GROUPS.rayWorld);
    if (visible && dist < 7) {
      this.located = true;
      this.lostSince = null;
    } else {
      this.lostSince ??= W.time;
      if (W.time - this.lostSince < (visible ? 3 : 1.25)) return;
      const spot = droneSpot(this,hero);
      if (!spot) { this.scanT=.6; return; }
      this.pos.copy(spot); this.group.position.copy(spot);
      this.located = true; this.lostSince = null;
      W.fx?.sparks(spot,5);
    }
  }
  retireScout() {
    this.dead = true;
    this.stopOsaVoice();
    W.fx?.sparks(this.pos,7);
    this.remove();
  }
  granitMode(hero) {
    const dist = this.pos.distanceTo(hero.pos);
    const far = dist > (this.artillery ? 18 : 22);
    if (far === !!this.artillery) return;
    this.artillery = far;
    this.windT = this.thinkT = 0;
    this.path = this.goal = null;
    if (!far) this.special = Math.min(this.special,.65);
  }
  barrage(dt) {
    const hero = W.player;
    this.move(dt,new THREE.Vector3(),0,hero.pos);
    if (this.stun>0 || hero.dead) return;
    if (!this.scout) {
      if (this.scoutReady == null) this.scoutReady = W.time + .45;
      if (W.time + .00001 >= this.scoutReady) {
        this.podSide = this.podSide === 'L' ? 'R' : 'L';
        this.launchDrone(true);
      } else if (this.scoutReady-W.time < .45) this.flash = .06;
      return;
    }
    if (!this.scout.located || W.time < (this.shellReady ?? 0)) return;
    this.podSide = this.podSide === 'L' ? 'R' : 'L';
    this.fireRocket(true);
    this.shellReady = W.time + 3.25;
  }
  launcherAct(dt, dist) {
    const p = W.player;
    if (this.windT > 0) {
      this.windT -= dt; this.flash = Math.max(this.flash, 0.05);
      if (W.fx && Math.random() < 0.5) W.fx.sparks(this.podPos(this.podSide), 1, null, this.windKind === 'drone' ? 0x9fe8ff : 0xff6040);
      if (this.windT <= 0) { if (this.windKind === 'drone') this.launchDrone(); else this.fireRocket(); }
      return;
    }
    const sinceSeen = W.time - this.lastSeenT;
    if (this.special > 0 || dist > this.def.range || sinceSeen > 1.2) return;
    const mine = W.enemies.filter((e) => !e.dead && e.launcher === this && !e.isScout).length;
    const crowd = W.enemies.filter((e) => !e.dead && !e.isNest).length;
    // дрон — когда своих в воздухе мало; ракета — по видимой цели
    this.windKind = mine < 2 && crowd < 10 && (Math.random() < 0.45 || !this.seesPlayer) ? 'drone' : this.seesPlayer ? 'rocket' : null;
    if (!this.windKind) return;
    this.podSide = this.podSide === 'L' ? 'R' : 'L';
    this.windT = this.windKind === 'drone' ? 0.45 : 0.6; this.special = rand(3.2, 4.6);
    director.bark(this, this.windKind === 'drone' ? 'grenade' : 'suppress', true);
    audio.play('e_laser2', { pos: this.pos, vol: 0.5, rate: this.windKind === 'drone' ? 1.3 : 0.5 });
  }
  launchDrone(scout = false) {
    const p = W.player; if (!p || !W.room) return;
    const from = this.podPos(this.podSide);
    const e = new Enemy('drone', from, { aware: true, rot: this.yaw });
    e.pos.copy(from); e.hover = from.y; e.group.position.copy(from);
    if (scout) {
      this.scout = e;
      e.isScout = true;
      e.def = { ...e.def, nm:'Оса · Разведчик', dmg:0, coins:0 };
    }
    e.kamikaze = !scout; e.noDrop = true; e.launcher = this; e.diveSpd = 10.5; e.reactT = 0;
    e.launchT = 0.32; e.launchV = this.forward().multiplyScalar(4).add(new THREE.Vector3(0, 5, 0));
    e.notice(p.pos, true); W.enemies.push(e);
    W.fx && W.fx.smoke(from, 4, 0x8a8a8a); W.fx && W.fx.flash(from, 0.4, 0.06, 0x9fe8ff);
    if (this.rig) this.rig.play('Hit', { weight: 0.35, fadeIn: 0.04, fadeOut: 0.25 });
  }
  fireRocket(artillery = false) {
    const p = W.player; if (!p) return;
    const from = this.podPos(this.podSide);
    // упреждение: куда она добежит к падению; место падения подсвечено кольцом
    const flat0 = p.pos.clone().sub(from).setY(0).length();
    const T = artillery ? clamp(flat0/21,1.75,2.7) : clamp(flat0/13,.95,2);
    const g = artillery ? 8 * Math.max(6, flat0*.22) / (T*T) : 11;
    const at = p.pos.clone().addScaledVector(new THREE.Vector3(p.vel.x,0,p.vel.z),artillery ? .42 : T*.45);
    at.y = Math.max(0,p.pos.y);
    if (artillery) {
      if (!W.nav.okAt(at,false) || !W.phys.los(p.chestPos(),at.clone().setY(at.y+1))) at.copy(p.pos);
      const floor = W.phys.rayFine(at.clone().setY(at.y+.5),new THREE.Vector3(0,-1,0),12,GROUPS.rayWorld);
      if (floor) at.y = floor.point.y;
    }
    const v = at.clone().sub(from).divideScalar(T);
    v.y += .5*g*T;
    const launch = (start,vel,gravity) => {
      const pj = spawnProjectile('rocket',start,vel.clone().normalize(),{team:'enemy',dmg:this.def.dmg*this.dmgMul,
        speed:vel.length(),source:this,areaMul:.8,life:T+1.5,P:{...PROJ.rocket,grav:gravity}});
      pj.vel.copy(vel);
    };
    let clear = true;
    if (artillery) {
      let prev = from;
      for (let i=1;i<=16;i++) {
        const t = i*T/16, q = from.clone().addScaledVector(v,t);
        q.y -= .5*g*t*t;
        if (!W.phys.los(prev,q,GROUPS.rayWorld)) { clear=false; break; }
        prev=q;
      }
    }
    if (clear) launch(from,v,g);
    else {
      // Если дуга упирается в потолок, показываем конечный участок над меткой.
      // Координаты фиксируются в момент залпа. Ракета не преследует игрока.
      const up = new THREE.Vector3(0,1,0);
      const roof = W.phys.rayFine(at.clone().addScaledVector(up,.2),up,15,GROUPS.rayWorld);
      const height = roof ? Math.max(.3,roof.toi-.12) : 15;
      const fall = Math.min(.95,height/9);
      W.hazards.push({ left:T-fall, update(dt) {
        this.left -= dt;
        if (this.left>0) return;
        this.done=true;
        launch(at.clone().addScaledVector(up,height),new THREE.Vector3(0,-height/fall,0),0);
      } });
    }
    groundMark(at, 2.4, T);
    audio.play('rocketshot', { pos: from, vol: 0.9, rate: 0.85 }); emit('noise', from, 30);
    W.fx && W.fx.smoke(from, 6, 0x8a8a8a); W.fx && W.fx.flash(from, 0.5, 0.06, 0xffa050);
    if (this.rig) this.rig.play('Hit', { weight: 0.45, fadeIn: 0.04, fadeOut: 0.25 });
  }
  muzzle() {
    // рука-пулемёт (Бастион): дуло — за кистью по направлению предплечья
    if (this.def.armGun && this.rig) { const s = this.def.armGun, h = this.rig.bones['hand' + s], f = this.rig.bones['forearm' + s]; if (h && f) { const a = f.getWorldPosition(new THREE.Vector3()), b = h.getWorldPosition(new THREE.Vector3()); return b.clone().add(b.sub(a).normalize().multiplyScalar(0.3)); } }
    if (this.gun && this.gunInfo) return this.gun.localToWorld(this.gunInfo.muz.clone());
    return this.chestPos().add(this.forward().multiplyScalar(0.4));
  }
  // --- кадр
  face(target,dt,k) { this.yaw=dampAngle(this.yaw,Math.atan2(target.x-this.pos.x,target.z-this.pos.z),k,dt); }
  integrate(dt) {
    const ch=this.ch;
    ch.vy=ch.grounded?-1:ch.vy-20*dt;
    const n=W.phys.moveCharacter(ch,this.vel.x*dt,ch.vy*dt,this.vel.z*dt,GROUPS.char);
    this.stuck=this.vel.length()>.5 && Math.hypot(n.x-this.pos.x,n.z-this.pos.z)<this.vel.length()*dt*.3?this.stuck+dt:0;
    this.pos.set(n.x,n.y-ch.halfH-ch.radius,n.z);
  }
  update(dt) {
    if (this.removed) return;
    if (this.dead) { this.corpse(dt); return; }
    // прибывает (трос с вертолёта, дыра в стене — arrivals.js): пока в пути, не думает и не стреляет
    if (this.arrive && arriveStep(this, dt)) return;
    if(this.type==='turret'&&(W.floor?.offline||W.room?.cell.state.offline)){
      this.aware=false;this.cd=.8;this.burst=0;this.aimT=0;
      if(this.laser)this.laser.visible=false;
      if(this.model.userData.dot)this.model.userData.dot.visible=false;
      return;
    }
    this.cd -= dt * (this.buff > 0 ? 1.4 : 1); this.special -= dt; this.dodgeCd -= dt; this.stun -= dt; this.slow -= dt; this.flash -= dt; this.buff -= dt; this.shield -= dt; this.reactT -= dt;
    if (this.chargeStunT > 0) { this.chargeStunT -= dt; this.stun = 0.1; }
    if (this.burnT > 0) { this.burnT -= dt; this.hp -= this.burnDps * dt; if (W.fx && Math.random() < 0.5) W.fx.fire(this.chestPos(), 1); if (this.hp <= 0) { this.die({ kind: 'fire' }); return; } }
    if (W.room.cell.mutator === 'frenzy') this.buff = 1;
    if (this.isScout) {
      this.scoutAct(dt);
      if (!this.removed) this.animate(dt);
      return;
    }
    if (this.def.role==='launcher' && W.player && (this.aware || W.room.locked)) {
      if (!this.aware) this.notice(W.player.pos,true);
      this.granitMode(W.player);
      if (this.artillery) {
        this.barrage(dt);
        this.animate(dt);
        return;
      }
    }
    if (this.def.role==='drone') recoverDrone(this,dt);
    // цель: Санко или спутница. На свой ход враг видит цель как W.player (весь ИИ написан про неё), настоящая Санко — W.heroRef
    const real = W.player, foe = W.allies && W.allies.length ? pickFoe(this, dt) : real, swap = foe && foe !== real;
    if (swap) { W.heroRef = real; W.player = foe; }
    try {
      this.perceive(dt);
      if(this.guardian){
        if(this.aware && this.stun<=0)this.guardian.update(dt);
        else {this.vel.set(0,0,0);this.integrate(dt);this.guardian.pose(dt);}
        return;
      }
      if (this.type === 'Relay' || this.def.variant === 'Relay') checkMorale(this);
      this.thinkT -= dt;
      if (this.thinkT <= 0) { this.thinkT = rand(0.4, 0.8); this.think(); }
      // выставлен под прицел
      if (this.seesPlayer && W.player.aimDir) { const to = this.pos.clone().sub(W.player.pos).setY(0).normalize(); this.exposedT = to.dot(W.player.aimDir) > 0.9 ? (this.exposedT || 0) + dt : 0; } else this.exposedT = 0;
      this.lie=this.kneel=this.duck=false;
      if (!specialAction(this,dt) && (!this.def.variant || !tactics(this,dt))) this.act(dt);
      if(!this.dead)this.animate(dt);
    } finally { if (swap) { W.player = real; W.heroRef = null; } }
  }
  animate(dt) {
    const g = this.group; g.position.copy(this.pos); this.shadow.position.set(0, 0.02 - (this.def.fly ? this.pos.y : 0), 0);
    if (this.rig) {
      this.rig.root.rotation.y = this.yaw;
      const f = this.forward(), r = new THREE.Vector3(-f.z, 0, f.x);
      const sp = Math.hypot(this.vel.x, this.vel.z);
      const fw = (this.vel.x * f.x + this.vel.z * f.z) / 5, rt = (this.vel.x * r.x + this.vel.z * r.z) / 5;
      const pose = !this.aware && (this.pose === 'Sit' || this.pose === 'Talk') ? this.pose : null;
      this.rig.locomotion(dt, fw, rt, sp, { runSpeed: 5, sprint: sp > 6.5, pose });
      this.rig.update(dt);
      if(this.def.variant)poseVariant(this,dt);
      if (this.cqbTier != null || this.def.charge || this.flee || this.crouchW) combatPose(this,dt);
      // руки к оружию
      if (this.gun && W.player && this.pos.distanceTo(W.player.pos) < (this.def.variant==='Hush'?60:30)) this.holdGun(dt);
      else if (this.gun) this.gun.visible = false;
      if (this.def.armGun && this.aware && W.player && !this.over) this.aimArm();
      if (this.aware && W.player && !this.kneel && !(this.flat>.01)) this.rig.headLook(W.player.headPos(), 0.6);
      // вспышка урона
      if (this.flash > 0 !== this._fl) { this._fl = this.flash > 0; this.rig.root.traverse((o) => { if (o.isMesh) { o.material.emissive && o.material.emissive.setHex(this._fl ? (this.chargeWind > 0 || this.screamWind > 0 ? 0x802020 : 0x604040) : 0x000000); } }); }
    } else if (this.model) {
      this.model.rotation.y = this.def.role === 'turret' ? 0 : this.yaw;
      if (this.model.userData.dog) { this.lungeT = (this.lungeT || 0) - dt; dogPose(this, dt); }
      if (this.model.userData.legs) { const s = Math.hypot(this.vel.x, this.vel.z); this.legPh = (this.legPh || 0) + dt * s * 2.2; this.model.userData.legs.forEach((l, i) => { l.rotation.x = Math.sin(this.legPh + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI / 2 : 0)) * 0.6 * Math.min(1, s / 3); }); }
      if (this.model.userData.rotors) this.model.userData.rotors.forEach((r, i) => { r.rotation.y += dt * 40 * (i % 2 ? 1 : -1); });
      const U = this.model.userData;
      if (U.mixer) {
        U.mixer.update(dt * (this.kamikaze ? 1.8 : 1));
        // наклон по ходу: вперёд при разгоне, на пике носом вниз
        const f = this.forward(), sp = this.dvel ? Math.hypot(this.dvel.x, this.dvel.z) : 0;
        U.body.rotation.x = damp0(U.body.rotation.x, this.kamikaze && !this.launchT ? 0.55 : clamp(sp * 0.05, 0, 0.3), dt);
        const blink = this.isScout ? (this.flash>0 ? 0x806060 : 0x007788) : this.kamikaze ? (W.noFlash || Math.sin(W.time * 22) > 0 ? 0xa01010 : 0x000000) :this.flash > 0 ? 0x604040 : 0x000000;
        if (blink !== U.blink) { U.blink = blink; for (const m of U.mats) m.emissive && m.emissive.setHex(blink); }
      }
    }
    // шаги
    if (this.ch && Math.hypot(this.vel.x, this.vel.z) > 1) { this.stepT -= dt * Math.hypot(this.vel.x, this.vel.z) * 0.6; if (this.stepT <= 0) { this.stepT = 1; audio.play(this.def.role === 'hound' ? ['fs1', 'fs3'] : ['fs1', 'fs2', 'fs3', 'fs4', 'fs5', 'fs6'], { pos: this.pos, vol: 0.32, rate: this.def.role === 'hound' ? 1.6 : 1.1 }); } }
  }
  // рука-пулемёт смотрит на героиню: плечо и предплечье — по линии плечо → цель (стволы вдоль предплечья)
  aimArm() {
    const s = this.def.armGun, rig = this.rig, up = rig.bones['upperarm' + s], fo = rig.bones['forearm' + s], ha = rig.bones['hand' + s]; if (!up || !fo || !ha) return;
    const sh = up.getWorldPosition(new THREE.Vector3()), dir = W.player.chestPos().sub(sh).normalize();
    const el = fo.getWorldPosition(new THREE.Vector3()); aimBone(up, el, sh.clone().addScaledVector(dir, el.distanceTo(sh)));
    const el2 = fo.getWorldPosition(new THREE.Vector3()), hd = ha.getWorldPosition(new THREE.Vector3()); aimBone(fo, hd, el2.clone().addScaledVector(dir, hd.distanceTo(el2)));
  }
  // цель сильно сбоку или за спиной (бежит в укрытие, разворачивается) — ствол по ходу у груди, а не через плечо назад
  offAim() { const p = W.player; if (!p) return false; const to = p.pos.clone().sub(this.pos).setY(0); return to.lengthSq() > 1 && to.normalize().dot(this.forward()) < 0.45; }
  holdGun(dt = 0.016) {
    const rig = this.rig, ch = rig.bones.chest; if (!ch) return;
    const p = W.player;
    const carry = this.chestPos().add(this.forward().multiplyScalar(3)).add(new THREE.Vector3(0, -1.2, 0));
    const want = this.aware && !this.flee && !this.offAim() ? p.chestPos() : carry;
    this.aimP = this.aimP ? this.aimP.lerp(want, 1 - Math.exp(-14 * dt)) : want.clone();
    const aim = this.aimP;
    const sh = rig.bones.shoulderR ? rig.bones.shoulderR.getWorldPosition(new THREE.Vector3()) : ch.getWorldPosition(new THREE.Vector3());
    const dir = aim.clone().sub(sh).normalize();
    const f = this.forward(), right = new THREE.Vector3(-f.z, 0, f.x).multiplyScalar(-1);
    const flat=this.flat||0;
    const pos = sh.clone().addScaledVector(dir, 0.38-.12*flat).addScaledVector(right, -0.04-.06*flat).add(new THREE.Vector3(0, -0.12+.09*flat, 0));
    if (this.brace) braceGun(this,pos,dir,f,right);
    this.gun.visible = true;
    this.gun.position.copy(pos).sub(this.group.position);
    this.gun.lookAt(pos.clone().add(dir));
    // ориентируем не по родителю: gun добавлен в group без поворота — lookAt в мировых работает, т.к. group не повёрнут
    rig.armIK('R', pos, flat>.5 ? sh.clone().addScaledVector(right,-.2).setY(this.pos.y) : pos.clone().add(new THREE.Vector3(0.2, -0.6, -0.2)).addScaledVector(right, 0.3), 1);
    if (!this.def.oneHand && !this.def.armless) { const sup = this.gun.localToWorld(this.gunInfo.sup.clone()); rig.armIK('L', sup, sup.clone().add(new THREE.Vector3(0, -0.6, 0)).addScaledVector(right, -0.4), 1); }
  }
  corpse(dt) {
    this.corpseT += dt;
    if(this.guardian){this.guardian.update(dt);if(this.corpseT>25)this.remove();return;}
    if (this.gibbed) { if (this.corpseT > 25) this.remove(); return; }
    if (this.rig) { this.rig.update(dt); if (this.gun) { this.gun.visible = this.corpseT < 0.1; } }
    if (this.knock && this.knock.lengthSq() > 0.01) { this.pos.addScaledVector(this.knock, dt); this.knock.multiplyScalar(Math.exp(-dt * 5)); const lim = 0.4; this.pos.x = clamp(this.pos.x, -W.room.hw + lim, W.room.hw - lim); this.pos.z = clamp(this.pos.z, -W.room.hd + lim, W.room.hd - lim); this.group.position.copy(this.pos); }
    if (this.model && this.fallV) { this.fallV.y -= 18 * dt; this.pos.addScaledVector(this.fallV, dt); if (this.pos.y < 0.05) { this.pos.y = 0.05; this.fallV.set(0, 0, 0); } this.model.rotation.z += dt * 3 * (this.pos.y > .06 ? 1 : 0); this.group.position.copy(this.pos); }
    if (this.corpseT > 25) this.remove();
  }
  remove() { if(this.guardian){this.guardian.trail.mesh.removeFromParent();this.guardian.trail.mesh.geometry.dispose();this.guardian.rig.mesh.geometry.dispose();}
    if (this.group.parent) this.group.parent.remove(this.group); if (this.laser) W.scene.remove(this.laser); if (this.ch) W.phys.removeCharacter(this.ch); this.ch = null; this.removed = true; if (this.rig) this.rig.dispose(); freeSkins(this.group); }
}

const damp0 = (a, b, dt, k = 8) => a + (b - a) * (1 - Math.exp(-k * dt));
// место падения ракеты Гранита: кольцо на земле, заливка растёт к моменту падения
function groundMark(pos, r, T) {
  const m = new THREE.Mesh(new THREE.RingGeometry(r * 0.9, r, 28), new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.position.set(pos.x, pos.y + 0.05, pos.z); W.scene.add(m);
  const f = new THREE.Mesh(new THREE.CircleGeometry(r, 28), new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.22, depthWrite: false }));
  f.rotation.x = -Math.PI / 2; f.position.set(pos.x, pos.y + 0.04, pos.z); f.scale.setScalar(0.01); W.scene.add(f);
  W.hazards.push({ t: 0, update(dt) { this.t += dt; f.scale.setScalar(Math.min(1, this.t / T)); if (this.t > T + 0.15) this.done = true; }, dispose() { W.scene.remove(m); W.scene.remove(f); m.geometry.dispose(); f.geometry.dispose(); } });
}
