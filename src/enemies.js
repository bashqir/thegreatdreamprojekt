// Враги: 8 андроидов-моделей пользователя + роботы-собаки, дроны, турели.
// У каждого — роль, восприятие (зрение/слух/память), тактика и реплики.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { W, emit } from './state.js';
import { gibEnemy } from './gibs.js';
import { Rig, aimBone } from './character.js';
import { ASSETS } from './assets.js';
import { gunModel } from './weapons.js';
import { hitscan, spawnProjectile, explode } from './combat.js';
import { director, findCover } from './ai.js';
import { GROUPS } from './physics.js';
import { audio } from './audio.js';
import { mat } from './ps1.js';
import { blobShadow } from './fx.js';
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
  Splice: { nm: 'Единичка V2', role: 'crawler', hp: 24, spd: 5.6, melee: 9, coins: 4, voice: 'sec2', low: true, pitch: 1.3, native: 'Splice_drag' },
  Hush: { nm: 'Двойка V2', role: 'sniper', hp: 30, spd: 2.8, gun: 'railgun', dmg: 20, range: 45, coins: 10, voice: 'sec3', hearing: 18, snd: 'e_laser1' },
  Siren: { nm: 'Тройка V2', role: 'screamer', hp: 64, spd: 3.0, dmg: 9, coins: 9, voice: 'sec2', armless: true, pitch: 1.2 },
  Relay: { nm: 'Четвёрка V2', role: 'commander', hp: 46, spd: 3.1, gun: 'pistol', dmg: 5, burst: 2, rof: 0.3, spread: 0.06, range: 26, coins: 12, voice: 'sec3', snd: 'e_lpist1' },
  // Боевая Единица Рассвета — военная разработка Рассвета (библия, раздел 6); модель — Бастион (friendly-robots), решение автора 2026-11-25.
  // Рука-пулемёт: раскрутка стволов, длинная очередь, большой магазин; спереди бронирована
  Bastion: { nm: 'Боевая Единица Рассвета', role: 'heavy', hp: 240, spd: 2.2, dmg: 3, burst: 20, rof: 0.055, spread: 0.12, range: 30, coins: 24, voice: 'mil', frontArmor: 0.4, snd: 'e_gatling', armGun: 'R', spin: 0.7, mag: 60, hit: 1.45, height: 1.95 },
  Warden: { nm: 'Пятёрка V2', role: 'heavy', hp: 115, spd: 2.8, gun: 'smg', dmg: 3.5, burst: 6, rof: 0.08, spread: 0.09, range: 28, coins: 16, voice: 'mil', oneHand: true, charge: true, snd: 'e_gatling' },
  hound: { nm: 'Гончая', role: 'hound', hp: 20, spd: 7.6, melee: 6, coins: 3, voice: 'spid' },
  drone: { nm: 'Оса', role: 'drone', hp: 16, spd: 6, dmg: 5, coins: 3, voice: 'spy', fly: true },
  turret: { nm: 'Турель', role: 'turret', hp: 80, spd: 0, dmg: 4, burst: 5, rof: 0.1, spread: 0.04, range: 30, coins: 10, voice: 'mil', stationary: true, snd: 'e_rifle' },
};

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
function droneModel() {
  const g = new THREE.Group(); const M = mat('metal', 0xd8c060), D = mat('metal_dark', 0xffffff), E = mat(null, 0x60d0ff, { basic: true });
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(.22, 0), M); g.add(body);
  const eye = new THREE.Mesh(new THREE.BoxGeometry(.12, .06, .05), E); eye.position.set(0, 0, .2); g.add(eye);
  const rot = []; for (const [x, z] of [[-.3, -.3], [.3, -.3], [-.3, .3], [.3, .3]]) { const arm = new THREE.Mesh(new THREE.BoxGeometry(.04, .03, .3), D); arm.position.set(x / 2, .05, z / 2); arm.lookAt(0, .05, 0); g.add(arm); const r = new THREE.Mesh(new THREE.BoxGeometry(.28, .01, .04), D); r.position.set(x, .1, z); g.add(r); rot.push(r); }
  g.userData.rotors = rot; return g;
}
function turretModel() {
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
    const d = this.def = ENEMY_DEFS[type]; this.type = type;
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
    if (ASSETS.enemies[type]) {
      this.rig = new Rig(ASSETS.enemies[type], { ownMaterials: true });
      this.group.add(this.rig.root);
      if (d.native && this.rig.actions[d.native]) this.rig.setSpecial(d.native);
      if (this.elite) this.rig.root.scale.setScalar(1.18);
      if (d.gun) { const gm = gunModel(d.gun); this.gun = gm.obj; this.gunInfo = gm.info; this.group.add(this.gun); }
      this.height = d.height || (d.low ? 0.7 : 1.55);
    } else {
      this.model = d.role === 'hound' ? dogModel() : d.role === 'drone' ? droneModel() : turretModel();
      this.group.add(this.model); this.height = d.role === 'hound' ? 0.75 : d.role === 'drone' ? 0.4 : 1;
    }
    if (!d.fly && !d.stationary) this.ch = W.phys.character(pos.x, 0.85, pos.z, d.role === 'hound' ? 0.3 : 0.32, d.role === 'hound' ? 0.25 : 0.5, GROUPS.char);
    if (d.fly) { this.pos.y = rand(2.2, 3.2); this.hover = this.pos.y; }
    this.group.position.copy(this.pos);
    if (d.role === 'sniper' || d.role === 'turret') {
      laserMat ||= new THREE.LineBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
      const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, 1)]);
      this.laser = new THREE.Line(lg, laserMat); this.laser.visible = false; this.laser.frustumCulled = false; W.scene.add(this.laser);
    }
    this.stepT = 0;
  }
  // --- геометрия для попаданий
  headPos() {
    if (this.rig && this.rig.bones.head) return this.rig.bones.head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, .1, 0));
    return this.pos.clone().add(new THREE.Vector3(0, this.height, 0));
  }
  chestPos() {
    if (this.rig && this.rig.bones.chest) return this.rig.bones.chest.getWorldPosition(new THREE.Vector3());
    return this.pos.clone().add(new THREE.Vector3(0, this.height * 0.6, 0));
  }
  hitbox() {
    if (this.dead) return null;
    const s = (this.elite ? 1.18 : 1) * (this.def.hit || 1);
    if (this.rig) {
      const hips = this.rig.bones.hips.getWorldPosition(new THREE.Vector3()), chest = this.chestPos(), head = this.headPos();
      return { head, headR: .15 * s, caps: [[hips, chest, .24 * s], [hips.clone().setY(Math.max(.15, this.pos.y + .2)), hips, .2 * s]] };
    }
    const c = this.pos.clone().add(new THREE.Vector3(0, this.height * .55, 0));
    const r = this.def.role === 'turret' ? .45 : this.def.role === 'drone' ? .3 : .32;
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
    if (!this.aware) { k *= 2; o.crit = true; } // внезапность
    if (this.def.frontArmor && o.dir) { const f = this.forward(); const dot = -o.dir.x * f.x - o.dir.z * f.z; if (dot > 0.3) k *= 1 - this.def.frontArmor; else if (this.def.weakBack && dot < -0.4 && o.kind !== 'blast') { k *= 2.5; o.crit = true; this.tankHit = true; } }
    if (this.shield > 0) k *= 0.35;
    if (this.chargeStunT > 0) k *= 1.5;
    if (o.head && this.def.low) k *= 0.8;
    const dm = dmg * k;
    this.hp -= dm; this.flash = 0.08;
    emit('enemyHit', this, dm, o);
    if (o.point && W.fx) { W.fx.blood(o.point, o.dir ? o.dir.clone() : null, o.head ? 14 : 7); W.fx.sparks(o.point, 4, o.dir, 0xffe0a0); }
    audio.syn('impact', { pos: o.point || this.chestPos(), mat: 'metal', vol: 0.6 });
    if (o.push && this.ch) this.knock = (this.knock || new THREE.Vector3()).addScaledVector(o.dir || new THREE.Vector3(), o.push * 0.5);
    this.notice(W.player ? W.player.pos : null);
    if (this.hp <= 0) { this.die(o); return; }
    if (Math.random() < 0.25) director.bark(this, 'hurt');
    if (this.rig && dm > this.maxHp * 0.12 && !this.over) this.rig.play('Hit', { weight: 0.7, fadeIn: 0.04, fadeOut: 0.2 });
    if (dm > this.maxHp * 0.25) this.stun = Math.max(this.stun, 0.25);
    // увернуться, если по нему палят
    if (this.def.dodge && this.dodgeCd <= 0 && Math.random() < 0.5) this.doDodge();
  }
  burn(t, dps) { this.burnT = Math.max(this.burnT, t); this.burnDps = Math.max(this.burnDps, dps); }
  die(o) {
    this.dead = true; this.hp = 0;
    director.release(this);
    if (this.ch) { W.phys.removeCharacter(this.ch); this.ch = null; }
    if (this.laser) this.laser.visible = false;
    const back = o.dir ? (o.dir.x * Math.sin(this.yaw) + o.dir.z * Math.cos(this.yaw)) < 0 : true;
    let gib = false; try { gib = gibEnemy(this, o); } catch (er) { console.warn('разлёт', er); }
    this.gibbed = gib;
    if (gib) { if (this.rig) this.rig.dead = true; }
    else if (this.rig) { this.rig.play(back ? 'DeathBack' : 'DeathFwd', { hold: true, fadeIn: 0.05 }); this.rig.dead = true; }
    else if (this.model) { this.fallV = new THREE.Vector3(o.dir ? o.dir.x * 3 : 0, 2, o.dir ? o.dir.z * 3 : 0); }
    this.corpseT = 0; this.knock = o.dir ? o.dir.clone().multiplyScalar((o.push || 2) * 0.6 + 1.5) : new THREE.Vector3();
    audio.syn('clank', { pos: this.chestPos(), vol: 0.9 }); audio.syn('metal', { pos: this.chestPos(), vol: 0.5 });   // гибель робота — железо, без голоса
    W.fx && W.fx.sparks(this.chestPos(), 20); W.fx && W.fx.smoke(this.chestPos(), 4);
    if (this.def.weakBack && (this.tankHit || Math.random() < 0.3)) setTimeout(() => explode(this.chestPos(), 3.2, 40 * this.dmgMul, 'world', { burn: true }), 250);
    if (this.def.role === 'drone' || this.kamikaze) explode(this.pos.clone(), 2.2, 22 * this.dmgMul, 'world');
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
    const target = this.seesPlayer ? p.pos : (this.lastSeen || p.pos);
    const dist = this.pos.distanceTo(p.pos);
    const sinceSeen = W.time - this.lastSeenT;
    const role = d.role;
    if (!this.seesPlayer && sinceSeen > 3 && Math.random() < 0.08) director.bark(this, sinceSeen > 8 ? 'search' : 'lost');
    if (role === 'rifleman' || role === 'commander' || role === 'heavy') {
      if (this.hp < this.maxHp * 0.3 && !this.retreated) { this.retreated = true; director.bark(this, 'retreat'); const c = findCover(this, p.pos, { pref: 16, radius: 14 }); if (c) this.setGoal(c); return; }
      // она перезаряжается — дави
      if (p.reloading && dist < 16 && role !== 'commander' && !this.pushed) { this.pushed = true; director.bark(this, 'pushReload'); this.setGoal(p.pos.clone().lerp(this.pos, 0.5)); return; }
      if (!p.reloading) this.pushed = false;
      // граната, если засела
      if (d.grenade && sinceSeen > 1.5 && sinceSeen < 8 && director.playerStillT > 2.5 && this.special <= 0 && dist < 20) { this.throwGrenade(this.lastSeen); this.special = rand(8, 12); return; }
      const needMove = !this.goal || this.goal.distanceTo(this.pos) < 0.6 && (this.exposedT > 2.5 || !this.seesPlayer && sinceSeen > 2.5);
      if (!this.goal || needMove || Math.random() < 0.12) {
        const flank = director.flanker === this;
        const pref = role === 'commander' ? 14 : role === 'heavy' ? 7 : 11;
        const c = findCover(this, target, { pref, flank, radius: flank ? 16 : 11, allowOpen: !this.seesPlayer || role === 'heavy' });
        if (c) this.setGoal(c);
        else if (!this.seesPlayer) this.setGoal(target);
      }
      if (role === 'commander') this.commanderSupport();
      if (role === 'heavy' && d.charge && this.special <= 0 && this.seesPlayer && dist < 10 && dist > 3) this.startCharge();
    } else if (role === 'flamer') {
      this.setGoal(target, 0.9);
    } else if (role === 'sniper') {
      if (dist < 8 || !this.goal || (this.shotsHere || 0) >= 2 || (!this.seesPlayer && sinceSeen > 2)) {
        const c = findCover(this, target, { pref: 18, radius: 18, allowOpen: true, minRange: 9 });
        if (c) { this.setGoal(c); this.shotsHere = 0; }
      }
    } else if (role === 'screamer') {
      if (dist > 6 || !this.seesPlayer) this.setGoal(target, 0.7); else this.path = null;
    } else if (role === 'blade' || role === 'crawler' || role === 'hound') {
      this.path = null; this.goal = null; // поле потоков в act()
    }
  }
  setGoal(pos, tol = 0.4) {
    if (!pos) return;
    this.goal = pos.clone(); this.goal.y = 0;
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
      emit('subtitle', this.def.nm, 'Запрашиваю подкрепление!');
      audio.syn('foghorn', { pos: this.pos, vol: 0.7 });   // сигнал вызова подмоги (вместо голоса)
      setTimeout(() => emit('reinforce', 2), 2500);
    }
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
      if (dist < 1.4) { p.damage(24 * this.dmgMul, { dir: this.charging.dir, source: this, push: 12 }); this.charging = null; }
      else if (this.charging.t <= 0 || this.blocked) { if (this.blocked) { this.chargeStunT = 1.2; W.shake = 0.3; audio.syn('metal', { pos: this.pos, pitch: 0.5 }); } this.charging = null; }
    } else {
      const role = d.role;
      if (role === 'blade' || role === 'crawler' || role === 'hound') {
        // стая: у каждого свой угол захода
        let tgt = p.pos;
        if (role === 'hound' || (role === 'blade' && director.flanker === this)) { const off = (this.flankAng ??= rand(-1.2, 1.2)); const away = this.pos.clone().sub(p.pos).setY(0).normalize(); const rot = away.applyAxisAngle(UP, off); if (dist > 3) tgt = p.pos.clone().addScaledVector(rot, 2.5); }
        const fd = W.nav.flowDir(this.pos, tgt);
        if (fd) want.copy(fd);
        if (W.phys.los(this.chestPos(), p.chestPos(), GROUPS.rayWorld) && dist < 6) want.copy(p.pos).sub(this.pos).setY(0).normalize();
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
        this.shoot(dt, dist);
        if (role === 'screamer') this.scream(dt, dist);
      }
    }
    this.move(dt, want, spd, face);
  }
  follow(spd) {
    const v = new THREE.Vector3();
    if (!this.path || !this.path.length) return v;
    const nxt = this.path[0];
    const to = TMP2.set(nxt.x - this.pos.x, 0, nxt.z - this.pos.z); const L = to.length();
    if (L < (this.path.length === 1 ? this.pathTol || 0.4 : 0.5)) { this.path.shift(); return v; }
    return v.copy(to).divideScalar(L);
  }
  move(dt, want, spd, face) {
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
    }
    const target = face ? Math.atan2(face.x - this.pos.x, face.z - this.pos.z) : (this.vel.lengthSq() > 0.3 ? Math.atan2(this.vel.x, this.vel.z) : this.yaw);
    this.yaw = dampAngle(this.yaw, target, 9, dt);
  }
  melee(dt, dist) {
    const d = this.def, p = W.player;
    const reach = d.role === 'hound' ? 1.25 : 1.35;
    if (this.cd > 0) return;
    if (dist < 4.5 && dist > 2.2 && (d.role === 'blade' || d.role === 'crawler') && chance(0.03)) {
      this.dash = { v: p.pos.clone().sub(this.pos).setY(0).normalize().multiplyScalar(d.role === 'crawler' ? 10 : 12), t: 0.28 };
      audio.syn('swoosh', { pos: this.pos }); this.cd = 0.3; return;
    }
    if (dist < reach) {
      this.cd = d.role === 'hound' ? 0.8 : 1.0;
      if (this.rig) this.rig.play(d.role === 'crawler' ? 'Punch' : chance(.5) ? 'Punch' : 'Kick', { speed: 1.4 });
      setTimeout(() => { if (this.dead || !W.player) return; if (this.pos.distanceTo(W.player.pos) < reach + 0.4) W.player.damage(d.melee * this.dmgMul, { dir: W.player.pos.clone().sub(this.pos).setY(0).normalize(), source: this, melee: true, push: 3 }); }, 180);
      audio.play(pick(['kat_sw1', 'kat_sw2', 'kat_sw3']), { pos: this.pos, vol: 0.7 });
      if (d.role === 'hound') { this.retreatT = 0.6; this.lungeT = 0.35; }   // рывок собаки (dogPose)
    }
  }
  shoot(dt, dist) {
    const d = this.def, p = W.player;
    if (!d.gun && d.role !== 'heavy') return;
    if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) { this.mag = d.mag || 12; audio.play('riflein', { pos: this.pos, vol: 0.5 }); } return; }
    if (!this.seesPlayer || dist > d.range) { director.release(this); return; }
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
    const dir = tgt.sub(m).normalize(); dir.x += rand(-sp, sp); dir.y += rand(-sp, sp) * 0.7; dir.z += rand(-sp, sp); dir.normalize();
    hitscan(m, dir, { team: 'enemy', dmg: d.dmg * this.dmgMul, range: d.range, source: this, col: 0xff8060, tracerChance: 1, push: 1.5 });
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
    if (!this.aimT) { if (this.cd > 0) return; this.aimT = 1.3; audio.play('e_laser2', { pos: this.pos, vol: 0.4, rate: 0.6 }); }
    this.aimT -= dt;
    const m = this.muzzle(), tgt = p.chestPos();
    this.laser.visible = true; this.laser.geometry.setFromPoints([m, tgt]);
    if (this.aimT <= 0) {
      this.aimT = 0; this.laser.visible = false; this.cd = rand(2.2, 3); this.shotsHere = (this.shotsHere || 0) + 1;
      const sp = p.rolling ? 0.3 : p.speedNow > 4 ? 0.035 : 0.008;
      const dir = tgt.sub(m).normalize(); dir.x += rand(-sp, sp); dir.y += rand(-sp, sp); dir.normalize();
      hitscan(m, dir, { team: 'enemy', dmg: this.def.dmg * this.dmgMul, range: 60, source: this, beam: true, col: 0xff4040, push: 6, pierce: 0 });
      audio.play('rg_f1', { pos: m, vol: 1, rate: 0.8 }); emit('noise', m, 30);
      if (this.goal) this.thinkT = 0.1;
    }
  }
  scream(dt, dist) {
    const p = W.player;
    if (this.screamWind > 0) {
      this.screamWind -= dt; this.flash = 0.1;
      if (this.screamWind <= 0) {
        audio.syn('veil', { pos: this.pos, vol: 1.2 });
        W.fx && W.fx.ring(this.pos.clone().setY(1.2), 9, 0xff60a0, 0.5);
        const to = p.pos.clone().sub(this.pos).setY(0); const L = to.length(); to.normalize();
        if (L < 9 && to.dot(this.forward()) > 0.4 && W.phys.los(this.headPos(), p.chestPos(), GROUPS.rayStatic)) { p.damage(this.def.dmg * this.dmgMul, { dir: to, source: this, push: 6, kind: 'sonic' }); p.slowT = 2.2; p.interruptReload && p.interruptReload(); W.shake = 0.35; }
        for (const e of W.enemies) if (!e.dead && e !== this && e.pos.distanceTo(this.pos) < 11) e.buff = 5;
      }
      return;
    }
    if (this.special <= 0 && dist < 8 && this.seesPlayer) { this.special = rand(5, 7); this.screamWind = 0.7; director.bark(this, 'scream', true); if (this.rig && this.rig.actions.Siren_alarm) this.rig.play('Siren_alarm', { speed: 1.5 }); }
  }
  droneAct(dt, dist) {
    const p = W.player;
    const t = W.time + (this.phase ??= rand(0, 10));
    // коридор высот: в помещении — под потолком, на улице — не выше 7 м; на эстакаде — не ниже настила
    const R = W.room, top = R.indoor ? Math.max(1.3, R.H - 0.45) : 7, bot = R.indoor ? 0.9 : 1.2;
    if (this.hover > top - 0.3) this.hover = Math.max(bot + 0.3, top - 0.3 - Math.random() * 0.4);
    if (!this.aware) { this.pos.y = Math.min(top, this.hover + Math.sin(t * 2) * 0.1); this.group.position.copy(this.pos); return; }
    const to = p.pos.clone().sub(this.pos).setY(0); const L = to.length(); to.normalize();
    let v = new THREE.Vector3();
    if (this.kamikaze || this.hp < this.maxHp * 0.4) { this.kamikaze = true; v.copy(p.chestPos()).sub(this.pos).normalize().multiplyScalar(9); if (this.pos.distanceTo(p.chestPos()) < 0.9) { this.die({}); return; } }
    else { const pref = 8; v.addScaledVector(to, (L - pref) * 0.8); v.add(new THREE.Vector3(-to.z, 0, to.x).multiplyScalar(Math.sin(t * 0.7) * 4)); v.y = (this.hover + Math.sin(t * 1.3) * 0.4 - this.pos.y) * 2; }
    if (v.length() > this.speed * 1.5) v.setLength(this.speed * 1.5);
    // стены комнаты
    const n = this.pos.clone().addScaledVector(v, dt * 4);
    if (Math.abs(n.x) > W.room.hw - 0.6) v.x = -v.x; if (Math.abs(n.z) > W.room.hd - 0.6) v.z = -v.z;
    // препятствия впереди (стены, потолок, крыши, мебель): скользим вдоль них, а не насквозь
    const sp = v.length();
    if (sp > 0.05) {
      const dir = v.clone().divideScalar(sp);
      for (let k = 0; k < 2; k++) {
        const h = W.phys.ray(this.pos, dir, sp * dt + 0.5, GROUPS.rayWorld);
        if (!h) break;
        const vn = v.dot(h.normal); if (vn < 0) v.addScaledVector(h.normal, -vn * 1.15);
        if (h.toi < 0.35) this.pos.addScaledVector(h.normal, 0.35 - h.toi);
        const s2 = v.length(); if (s2 < 0.05) break; dir.copy(v).divideScalar(s2);
      }
    }
    this.pos.addScaledVector(v, dt);
    this.pos.y = clamp(this.pos.y, bot, top);
    this.yaw = dampAngle(this.yaw, Math.atan2(to.x, to.z), 6, dt);
    if (this.seesPlayer && this.cd <= 0 && !this.kamikaze) { this.cd = rand(1.1, 1.6); spawnProjectile('shock', this.pos.clone(), p.chestPos().sub(this.pos).normalize(), { team: 'enemy', dmg: this.def.dmg * this.dmgMul, speed: 16, col: 0xffd060 }); audio.play('e_laser1', { pos: this.pos, vol: 0.6, rate: 1.4 }); }
    this.group.position.copy(this.pos);
  }
  turretAct(dt, dist) {
    const p = W.player, head = this.model.userData.head;
    if (!this.aware || !this.seesPlayer) { head.rotation.y += dt * 0.6; this.laser.visible = false; this.aimT = 0; return; }
    const ty = Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z);
    head.rotation.y = dampAngle(head.rotation.y, ty, 4, dt);
    const m = head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(Math.sin(head.rotation.y) * .8, 0, Math.cos(head.rotation.y) * .8));
    this.laser.visible = true; this.laser.geometry.setFromPoints([m, p.chestPos()]);
    if (this.burstLeft > 0) {
      this.burstT -= dt; if (this.burstT <= 0) { this.burstT = 0.1; this.burstLeft--; const dir = new THREE.Vector3(Math.sin(head.rotation.y), 0, Math.cos(head.rotation.y)); dir.y = (p.chestPos().y - m.y) / Math.max(1, dist); dir.x += rand(-.04, .04); dir.normalize(); hitscan(m, dir, { team: 'enemy', dmg: this.def.dmg * this.dmgMul, range: 30, source: this, col: 0xff6040, tracerChance: 1 }); audio.play('e_rifle', { pos: m, vol: 0.8, rate: 1.2 }); W.fx && W.fx.flash(m, .3, .04); }
      if (this.burstLeft <= 0) this.cd = 1.6;
    } else if (this.cd <= 0) { this.aimT = (this.aimT || 0) + dt; if (this.aimT > 0.6) { this.aimT = 0; this.burstLeft = this.def.burst; } }
  }
  muzzle() {
    // рука-пулемёт (Бастион): дуло — за кистью по направлению предплечья
    if (this.def.armGun && this.rig) { const s = this.def.armGun, h = this.rig.bones['hand' + s], f = this.rig.bones['forearm' + s]; if (h && f) { const a = f.getWorldPosition(new THREE.Vector3()), b = h.getWorldPosition(new THREE.Vector3()); return b.clone().add(b.sub(a).normalize().multiplyScalar(0.3)); } }
    if (this.gun && this.gunInfo) return this.gun.localToWorld(this.gunInfo.muz.clone());
    return this.chestPos().add(this.forward().multiplyScalar(0.4));
  }
  // --- кадр
  update(dt) {
    if (this.dead) { this.corpse(dt); return; }
    this.cd -= dt * (this.buff > 0 ? 1.4 : 1); this.special -= dt; this.dodgeCd -= dt; this.stun -= dt; this.slow -= dt; this.flash -= dt; this.buff -= dt; this.shield -= dt; this.reactT -= dt;
    if (this.chargeStunT > 0) { this.chargeStunT -= dt; this.stun = 0.1; }
    if (this.burnT > 0) { this.burnT -= dt; this.hp -= this.burnDps * dt; if (W.fx && Math.random() < 0.5) W.fx.fire(this.chestPos(), 1); if (this.hp <= 0) { this.die({ kind: 'fire' }); return; } }
    if (W.room.cell.mutator === 'frenzy') this.buff = 1;
    this.perceive(dt);
    this.thinkT -= dt;
    if (this.thinkT <= 0) { this.thinkT = rand(0.4, 0.8); this.think(); }
    // выставлен под прицел
    if (this.seesPlayer && W.player.aimDir) { const to = this.pos.clone().sub(W.player.pos).setY(0).normalize(); this.exposedT = to.dot(W.player.aimDir) > 0.9 ? (this.exposedT || 0) + dt : 0; } else this.exposedT = 0;
    this.act(dt);
    this.animate(dt);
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
      // руки к оружию
      if (this.gun && W.player && this.pos.distanceTo(W.player.pos) < 30) this.holdGun();
      else if (this.gun) this.gun.visible = false;
      if (this.def.armGun && this.aware && W.player && !this.over) this.aimArm();
      if (this.aware && W.player) this.rig.headLook(W.player.headPos(), 0.6);
      // вспышка урона
      if (this.flash > 0 !== this._fl) { this._fl = this.flash > 0; this.rig.root.traverse((o) => { if (o.isMesh) { o.material.emissive && o.material.emissive.setHex(this._fl ? (this.chargeWind > 0 || this.screamWind > 0 ? 0x802020 : 0x604040) : 0x000000); } }); }
    } else if (this.model) {
      this.model.rotation.y = this.def.role === 'turret' ? 0 : this.yaw;
      if (this.model.userData.dog) { this.lungeT = (this.lungeT || 0) - dt; dogPose(this, dt); }
      if (this.model.userData.legs) { const s = Math.hypot(this.vel.x, this.vel.z); this.legPh = (this.legPh || 0) + dt * s * 2.2; this.model.userData.legs.forEach((l, i) => { l.rotation.x = Math.sin(this.legPh + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI / 2 : 0)) * 0.6 * Math.min(1, s / 3); }); }
      if (this.model.userData.rotors) this.model.userData.rotors.forEach((r, i) => { r.rotation.y += dt * 40 * (i % 2 ? 1 : -1); });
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
  holdGun() {
    const rig = this.rig, ch = rig.bones.chest; if (!ch) return;
    const p = W.player;
    const aim = this.aware ? p.chestPos() : this.chestPos().add(this.forward().multiplyScalar(3)).add(new THREE.Vector3(0, -1.2, 0));
    const sh = rig.bones.shoulderR ? rig.bones.shoulderR.getWorldPosition(new THREE.Vector3()) : ch.getWorldPosition(new THREE.Vector3());
    const dir = aim.clone().sub(sh).normalize();
    const f = this.forward(), right = new THREE.Vector3(-f.z, 0, f.x).multiplyScalar(-1);
    const pos = sh.clone().addScaledVector(dir, 0.38).addScaledVector(right, -0.04).add(new THREE.Vector3(0, -0.12, 0));
    this.gun.visible = true;
    this.gun.position.copy(pos).sub(this.group.position);
    this.gun.lookAt(pos.clone().add(dir));
    // ориентируем не по родителю: gun добавлен в group без поворота — lookAt в мировых работает, т.к. group не повёрнут
    rig.armIK('R', pos, pos.clone().add(new THREE.Vector3(0.2, -0.6, -0.2)).addScaledVector(right, 0.3), 1);
    if (!this.def.oneHand && !this.def.armless) { const sup = this.gun.localToWorld(this.gunInfo.sup.clone()); rig.armIK('L', sup, sup.clone().add(new THREE.Vector3(0, -0.6, 0)).addScaledVector(right, -0.4), 1); }
  }
  corpse(dt) {
    this.corpseT += dt;
    if (this.gibbed) { if (this.corpseT > 25) this.remove(); return; }
    if (this.rig) { this.rig.update(dt); if (this.gun) { this.gun.visible = this.corpseT < 0.1; } }
    if (this.knock && this.knock.lengthSq() > 0.01) { this.pos.addScaledVector(this.knock, dt); this.knock.multiplyScalar(Math.exp(-dt * 5)); const lim = 0.4; this.pos.x = clamp(this.pos.x, -W.room.hw + lim, W.room.hw - lim); this.pos.z = clamp(this.pos.z, -W.room.hd + lim, W.room.hd - lim); this.group.position.copy(this.pos); }
    if (this.model && this.fallV) { this.fallV.y -= 18 * dt; this.pos.addScaledVector(this.fallV, dt); if (this.pos.y < 0.05) { this.pos.y = 0.05; this.fallV.set(0, 0, 0); } this.model.rotation.z += dt * 3 * (this.pos.y > .06 ? 1 : 0); this.group.position.copy(this.pos); }
    if (this.corpseT > 25) this.remove();
  }
  remove() { if (this.group.parent) this.group.parent.remove(this.group); if (this.laser) W.scene.remove(this.laser); if (this.ch) W.phys.removeCharacter(this.ch); this.ch = null; this.removed = true; if (this.rig) this.rig.dispose(); }
}
