// Прибытие новых противников (решение автора 2026-12-02) — только для тех, кто приходит по ходу боя: волны арены и мутатора,
// дуэль, подкрепление, которое вызывает Четвёрка V2. Обычные враги комнаты стоят на местах, как раньше.
//  • На улице вертибёрд выбирает свободный курс и два места для спуска по тросам.
//  • Иначе на ближайшей стене, где пятно будет видно и где перед ним можно стоять, появляется пиксельная дыра (чёрное пятно
//    с трещинами) — враг вылезает из неё. Дыра — только картинка на стене: проход она не перекрывает.
//  • Не нашлось ни неба, ни стены — появляется на месте, как раньше.
// Пока враг едет по тросу или вылезает, он не думает и не стреляет, но попасть в него можно.
import * as THREE from 'three';
import { W } from './state.js';
import { GROUPS, R } from './physics.js';
import { audio } from './audio.js';
import {windowEntry,startWindow,windowStep} from './office-rope.js';
import { ASSETS } from './assets.js';
import { rand, clamp } from './util.js';

const BIRD_SCALE = 1.5;
const BIRD_RADIUS = 5.85 * BIRD_SCALE, BIRD_HALF_H = 1.6 * BIRD_SCALE;
const CABLE_Y = .83 * BIRD_SCALE;
const UP = new THREE.Vector3(0, 1, 0);
const skyClear = (p) => !W.room.indoor && !W.phys.ray(new THREE.Vector3(p.x, p.y + 2.0, p.z), UP, 38, GROUPS.rayWorld);
const navOk = (x, z) => { if (!W.nav) return true; const [i, j] = W.nav.cell(x, z); return W.nav.ok(i, j, false); };

// list: [{ type, pos, opts }] — одна группа (волна или её часть). spawn — spawnEnemy из game.js. Вернёт врагов
export function arriveGroup(list, spawn) {
  if (!list.length || !W.room) return [];
  const R = W.room, P = W.player;
  const c = list.reduce((a, q) => a.add(q.pos), new THREE.Vector3()).multiplyScalar(1 / list.length);
  const plan = !R.indoor && (!P || P.pos.distanceTo(c) > 5) && flightPlan(c);
  if (plan) {
    const heli = new Heli(plan);
    return list.map((q, i) => {
      const land = plan.lanes[i % 2].foot.clone();
      const e = spawn(q.type, land, { ...q.opts, aware: true });
      if (e && !e.def.fly && !e.def.stationary) heli.add(e, i); else if (e && e.def.fly) { e.pos.copy(heli.hover).add(new THREE.Vector3(0, -BIRD_SCALE, 0)); e.group.position.copy(e.pos); }
      return e;
    });
  }
  // дыра в стене — у каждого своя, рядом с его точкой
  return list.map((q, i) => {
    if(R.panes?.length){
      const slot=windowEntry(q.pos);
      const e=spawn(q.type,q.pos,{...q.opts,aware:true});
      if(slot&&e?.rig&&!e.def.fly&&!e.def.stationary&&!e.def.armless&&!e.def.low&&!e.isBoss)
        startWindow(e,slot,i*.31);
      return e;
    }
    const b = findBreach(q.pos);
    if (!b) { const e = spawn(q.type, q.pos, { ...q.opts, aware: true }); if (e && W.fx) W.fx.emit(q.pos.x, 1, q.pos.z, 20, { col: 0xff4030, speed: 3, life: 0.5, size: 0.08, grav: 0 }); return e; }
    const e = spawn(q.type, b.out, { ...q.opts, aware: true });
    if (e && !e.def.fly && !e.def.stationary) startBreach(e, b, i * 0.35); else if (e) crackFx(b);
    return e;
  });
}

// Проверяем весь объём с кольцами винтов, включая декоративные фасады без коллайдеров.
const identity = new THREE.Quaternion();
function corridor(a, b, radius, halfHeight) {
  const delta = b.clone().sub(a);
  if (W.phys.world.castShape(a, identity, delta, new R.Cylinder(halfHeight, radius),
    0, 1, true, undefined, GROUPS.rayWorld)) return false;
  const pad = new THREE.Vector3(radius, halfHeight, radius), box = new THREE.Box3();
  const ray = new THREE.Ray(a, delta.clone().normalize()), hit = new THREE.Vector3();
  const bounds = new THREE.Box3().setFromPoints([a, b]).expandByVector(pad);
  for (const obstacle of W.room.airBoxes || []) {
    if (!bounds.intersectsBox(obstacle)) continue;
    box.copy(obstacle).expandByVector(pad);
    if (box.containsPoint(a) || (ray.intersectBox(box, hit) && hit.distanceToSquared(a) <= delta.lengthSq())) return false;
  }
  return true;
}

function landing(c, side, sign, height) {
  const foot = c.clone().addScaledVector(side, sign * (.76 * BIRD_SCALE + .30));
  const { x, z } = foot, room = W.room;
  if (Math.abs(x) > room.hw - 1 || Math.abs(z) > room.hd - 1 || !navOk(x, z) ||
    room.noGo?.some(r => x > r.x0 - .8 && x < r.x1 + .8 && z > r.z0 - .8 && z < r.z1 + .8)) return null;
  const floor = W.phys.ray(foot.clone().addScaledVector(UP, .65), DOWN, 2, GROUPS.rayStatic);
  if (!floor || floor.normal.y < .8) return null;
  foot.y = floor.point.y;
  if (W.player && W.player.pos.distanceTo(foot) < 4) return null;
  if (W.enemies.some(e => !e.dead && e.pos.distanceTo(foot) < .9)) return null;
  const anchor = foot.clone().addScaledVector(side, -sign * .30).setY(height - CABLE_Y);
  if (!corridor(foot.clone().addScaledVector(UP, .32), anchor, .58, .14)) return null;
  return { foot, anchor, sign };
}

function flightPlan(center) {
  const start = rand(0, Math.PI * 2);
  // Сначала меняем курс, затем поднимаемся над крышами и ищем соседнюю площадку.
  for (let j = 0; j < 9; j++) {
    const c = center.clone();
    if (j) c.addScaledVector(new THREE.Vector3(Math.cos(j * 2.4), 0, Math.sin(j * 2.4)), 2 + j * .36);
    if (!navOk(c.x, c.z) || !skyClear(c) || W.hazards.some(h => h instanceof Heli && Math.hypot(h.hover.x - c.x, h.hover.z - c.z) < 12 * BIRD_SCALE)) continue;
    for (const height of [12.5, 18, 24]) {
      const hover = c.clone().addScaledVector(UP, height);
      if (!corridor(hover, hover.clone().addScaledVector(UP, .1), BIRD_RADIUS, BIRD_HALF_H)) continue;
      for (let i = 0; i < 10; i++) {
        const yaw = start + i * Math.PI / 10;
        const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
        const side = new THREE.Vector3(forward.z, 0, -forward.x);
        const lanes = [-1, 1].map(s => landing(c, side, s, hover.y));
        if (lanes.some(l => !l)) continue;
        const from = hover.clone().addScaledVector(forward, -45).addScaledVector(UP, 12);
        const to = hover.clone().addScaledVector(forward, 60).addScaledVector(UP, 16);
        if (corridor(from, hover, BIRD_RADIUS, BIRD_HALF_H) && corridor(hover, to, BIRD_RADIUS, BIRD_HALF_H))
          return { from, hover, to, yaw, lanes, side, drop: c };
      }
    }
  }
  return null;
}

const DOWN = new THREE.Vector3(0, -1, 0);
const cableGeometry = new THREE.CylinderGeometry(.026, .026, 1, 6);
const cableMaterial = new THREE.MeshBasicMaterial({ color: 0x221f1b });

class Heli {
  constructor(plan) {
    Object.assign(this, plan);
    const g = this.g = new THREE.Group();
    g.position.copy(this.from);
    // Курс только вокруг мировой Y. Крен и тангаж применяются к дочерней модели.
    // Нос GLB направлен по локальной -Z, маршрут идёт по +Z.
    g.rotation.y = this.yaw + Math.PI;
    g.scale.setScalar(BIRD_SCALE);
    this.hull = ASSETS.vertibird.clone(true);
    g.add(this.hull);
    this.rotors = ['rotorR', 'rotorL'].map(n => this.hull.getObjectByName(n));
    this.t = 0;
    this.sound = audio.play('vertibird', { loop: true, pos: g.position, vol: 0, rate: .94, jit: .02, ref: 9, rev: .16, noOcc: true });
    this.riders = [];
    this.state = 'in';
    for (const lane of this.lanes) {
      lane.line = new THREE.Mesh(cableGeometry, cableMaterial);
      lane.line.visible = false;
      W.scene.add(lane.line);
    }
    W.scene.add(g);
    W.hazards.push(this);
  }
  add(e, i) {
    const lane = this.lanes[i % 2];
    const dur = (lane.anchor.y - lane.foot.y - 1.8) / 6.8;
    e.arrive = { kind: 'rope', t: -(.55 + i * .48), dur, lane, land: lane.foot.clone() };
    e.yaw = this.yaw - lane.sign * Math.PI / 2;
    e.pos.copy(lane.foot).setY(lane.anchor.y - 1.8);
    if (e.ch) W.phys.placeCharacter(e.ch, e.pos.x, e.pos.y + e.ch.halfH + e.ch.radius, e.pos.z);
    e.group.position.copy(e.pos);
    e.group.visible = false;
    if (e.gun) e.gun.visible = false;
    this.riders.push(e);
  }
  update(dt) {
    this.t += dt;
    const g = this.g;
    this.rotors[0].rotation.y += dt * 28;
    this.rotors[1].rotation.y -= dt * 28;
    if (this.sound) {
      const { pan, gain, src } = this.sound, now = audio.ctx.currentTime;
      const approach = this.state === 'in', leaving = this.state === 'out';
      const fade = approach ? Math.min(1, this.t * 2) : leaving ? clamp((2.6 - this.t) * 1.6, 0, 1) : 1;
      gain.gain.setTargetAtTime(.68 * fade, now, .05);
      src.playbackRate.setTargetAtTime(approach ? 1.01 : leaving ? .87 : .94, now, .28);
      pan.positionX.value = g.position.x;
      pan.positionY.value = g.position.y;
      pan.positionZ.value = g.position.z;
    }
    if (this.state !== 'hover') {
      const entering = this.state === 'in';
      const u = clamp(this.t / (entering ? 2.4 : 2.6), 0, 1);
      const tilt = Math.sin(Math.PI * u);
      this.hull.rotation.set(-.065 * tilt, 0, (entering ? -.08 : .08) * tilt);
      if (entering) g.position.lerpVectors(this.from, this.hover, 1 - (1 - u) ** 2);
      else g.position.lerpVectors(this.outFrom, this.to, u * u);
      if (u >= 1) {
        if (entering) { this.state = 'hover'; this.t = 0; }
        else this.done = true;
      }
      return;
    }
    g.position.y = this.hover.y + Math.sin(this.t * 2.1) * .10;
    for (const e of this.riders) {
      const a = e.arrive;
      if (!e.dead && a && a.t < 0) a.t = Math.min(0, a.t + dt);
    }
    if (!this.reel && this.t > 1 && !this.riders.some(e => !e.dead && !e.removed && e.arrive)) this.reel = this.t;
    const fraction = this.reel ? Math.max(0, 1 - (this.t - this.reel) / .48) : Math.min(1, (this.t / .46) ** 2);
    for (const { line, anchor, foot } of this.lanes) {
      anchor.y = g.position.y - CABLE_Y;
      line.scale.y = (anchor.y - foot.y) * fraction;
      line.position.copy(anchor).addScaledVector(DOWN, line.scale.y / 2);
      line.visible = fraction > 0;
    }
    if (W.fx && Math.random() < .5) W.fx.dust(this.drop.clone().add(new THREE.Vector3(rand(-3, 3), .1, rand(-3, 3))), 2);
    if (!fraction) { this.state = 'out'; this.t = 0; this.outFrom = g.position.clone(); }
  }
  dispose() {
    this.sound?.stop();
    W.scene.remove(this.g);
    for (const lane of this.lanes) W.scene.remove(lane.line);
  }
}

// ---------------------------------------------------------------- дыра в стене
// стена рядом с точкой: луч по горизонтали упёрся в неподвижную стену (не в реквизит), перед стеной можно стоять,
// пятно целиком на стене (проверка по углам), не вплотную к Санко
function findBreach(pos) {
  const P = W.player; let best = null;
  for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2, d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const o = new THREE.Vector3(pos.x, 1.0, pos.z), h = W.phys.ray(o, d, 9, GROUPS.rayStatic);
    if (!h || Math.abs(h.normal.y) > 0.3 || h.owner) continue;
    const n = h.normal.clone().setY(0).normalize(), out = h.point.clone().addScaledVector(n, 0.75).setY(0);
    if (!navOk(out.x, out.z)) continue;
    if (P && P.pos.distanceTo(out) < 4) continue;
    // углы пятна тоже на стене
    const side = new THREE.Vector3(-n.z, 0, n.x); let ok = true;
    for (const [sx, sy] of [[-0.55, 0.25], [0.55, 0.25], [-0.55, 1.6], [0.55, 1.6]]) { const p = h.point.clone().addScaledVector(n, 0.3).addScaledVector(side, sx).setY(sy); const q = W.phys.ray(p, n.clone().negate(), 0.5, GROUPS.rayStatic); if (!q) { ok = false; break; } }
    if (!ok) continue;
    if (!best || h.toi < best.dist) best = { dist: h.toi, point: h.point.clone().setY(0), n, out };
  }
  return best;
}
let holeTex = null;
function holeTexture() {
  if (holeTex) return holeTex;
  const N = 32, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
  // неровное пятно: чёрная середина, тёмно-серая кромка, трещины во все стороны
  const r0 = []; for (let k = 0; k < 12; k++) r0.push(0.55 + Math.random() * 0.35);
  const R = (a) => { const t = (a / (Math.PI * 2)) * 12, i = Math.floor(t) % 12, f = t - Math.floor(t); return r0[i] * (1 - f) + r0[(i + 1) % 12] * f; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (x + 0.5) / N * 2 - 1, dy = ((y + 0.5) / N * 2 - 1) * 0.8, r = Math.hypot(dx, dy), lim = R(Math.atan2(dy, dx) + Math.PI);
    if (r < lim * 0.8) g.fillStyle = '#050405'; else if (r < lim * 0.95) g.fillStyle = '#1c1918'; else continue;
    g.fillRect(x, y, 1, 1);
  }
  g.fillStyle = '#121010';
  for (let k = 0; k < 7; k++) { let x = N / 2, y = N / 2, a = Math.random() * Math.PI * 2; for (let s = 0; s < 18; s++) { x += Math.cos(a) * 1.0; y += Math.sin(a) * 1.0; a += (Math.random() - 0.5) * 0.9; if (x < 0 || y < 0 || x >= N || y >= N) break; g.fillRect(Math.floor(x), Math.floor(y), 1, 1); } }
  holeTex = new THREE.CanvasTexture(c); holeTex.colorSpace = THREE.SRGBColorSpace; holeTex.magFilter = holeTex.minFilter = THREE.NearestFilter; holeTex.generateMipmaps = false;
  return holeTex;
}
function crackFx(b) {
  const p = b.point.clone().addScaledVector(b.n, 0.05).setY(1.0);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.75), new THREE.MeshBasicMaterial({ map: holeTexture(), transparent: true, alphaTest: 0.5, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.position.copy(p); m.lookAt(p.clone().add(b.n)); m.scale.setScalar(0.05); W.room.group.add(m);
  audio.syn('boom', { pos: p, vol: 0.35 }); audio.syn('metal', { pos: p, vol: 0.4, pitch: 0.6 });
  if (W.fx) { W.fx.dust(p, 14, 0x6a625a); W.fx.chips(p, b.n, 0x5a5450, 10); }
  // растёт за долю секунды, держится, потом гаснет
  W.hazards.push({ t: 0, update(dt) { this.t += dt; m.scale.setScalar(Math.min(1, 0.05 + this.t / 0.35)); if (this.t > 24) { m.material.opacity = Math.max(0, 1 - (this.t - 24)); m.material.alphaTest = 0; if (this.t > 25) this.done = true; } }, dispose() { m.parent && m.parent.remove(m); m.geometry.dispose(); m.material.dispose(); } });
  return m;
}
function startBreach(e, b, delay) {
  const from = b.point.clone().addScaledVector(b.n, -0.15);
  e.arrive = { kind: 'breach', t: -(0.55 + delay), dur: 0.9, from, land: b.out.clone(), b, cracked: false };
  e.pos.copy(from); e.group.position.copy(from); e.group.visible = false;
  e.yaw = Math.atan2(b.n.x, b.n.z);
}

// ---------------------------------------------------------------- кадр прибывающего (enemies.js: Enemy.update)
// вернёт true, пока враг ещё в пути
export function arriveStep(e, dt) {
  const A = e.arrive; A.t += A.kind === 'rope' && A.t < 0 ? 0 : dt;   // на тросе очередь ведёт вертолёт
  if (A.kind === 'breach' && A.t >= -0.5 && !A.cracked) { A.cracked = true; crackFx(A.b); }
  if (A.t < 0) { e.group.visible = false; return true; }
  e.group.visible = true;
  if(A.kind==='windowRope')return windowStep(e,dt);
  const u = clamp(A.t / A.dur, 0, 1);
  if (A.kind === 'rope') {
    // Короткое торможение у земли. Проекция стоп остаётся рядом с тросом.
    const k = u + .55 * u * (1 - u) * (2 * u - 1);
    e.pos.copy(A.land);
    e.pos.y += (A.lane.anchor.y - A.land.y - 1.8) * (1 - k);
    if (e.shadow) e.shadow.position.y = .02 + A.land.y - e.pos.y;
  } else {
    e.pos.lerpVectors(A.from, A.land, u * (2 - u));
    if (W.fx && Math.random() < 0.3) W.fx.dust(A.b.point.clone().setY(0.6), 1, 0x5a5450);
  }
  if (e.ch) W.phys.placeCharacter(e.ch, e.pos.x, e.pos.y + e.ch.halfH + e.ch.radius, e.pos.z);
  e.group.position.copy(e.pos);
  if (e.rig) {
    e.rig.root.rotation.y = e.yaw;
    e.rig.locomotion(dt, A.kind === 'breach' ? 0.4 : 0, 0, A.kind === 'breach' ? 2 : 0, { fall: A.kind === 'rope', runSpeed: 5 });
    e.rig.update(dt);
    if (A.kind === 'rope' && !e.def.armless) {
      const grip = A.lane.anchor.clone(), side = new THREE.Vector3(Math.cos(e.yaw), 0, -Math.sin(e.yaw));
      for (const hand of ['R', 'L']) {
        const shoulder = e.rig.bones['upperarm' + hand];
        if (!shoulder) continue;
        const pole = shoulder.getWorldPosition(new THREE.Vector3());
        grip.y = Math.min(A.lane.anchor.y, pole.y + (hand === 'R' ? .26 : -.09));
        pole.addScaledVector(side, hand === 'R' ? -.42 : .42).y -= .36;
        e.rig.armIK(hand, grip, pole, Math.min(1, (1 - u) * 9));
      }
    }
  }
  if (u >= 1) {
    e.arrive = null; if (e.ch) { e.ch.vy = 0; e.ch.grounded = true; }
    audio.play(['fs1', 'fs3'], { pos: e.pos, vol: 0.5 });
    if (W.player) e.notice(W.player.pos, true);
    return false;
  }
  return true;
}
