// Фишки локаций. Каждая зона живёт по-своему:
//  метро — составы ходят по путям; лес — кусты прячут, сухостой валится; город/шоссе — сигнализации,
//  горящее топливо; стройка — грузы на кранах; бункер — отключения света; офис — ЭМИ от техники;
//  небоскрёбы — порывы ветра; порт — накаты волн; ТЦ — манекены-мимики.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { W, emit, later } from './state.js';
import { buildProp } from './props.js';
import { mat, tessellate } from './ps1.js';
import { audio } from './audio.js';
import { explode, damageProp, spawnLoose } from './combat.js';
import { GROUPS, R } from './physics.js';
import { labelTex } from './textures.js';
import { rand, pick, clamp, chance } from './util.js';

import { flock } from './forest-birds.js';
let G = null;   // состояние фишек текущей комнаты
const V = new THREE.Vector3();

// ================================================================== модель вагона
// вдоль +X, длина L, ширина 2.7, низ на 0.25. cab: 1 — кабина спереди (+X), -1 — сзади
function bake(parts) {
  const byMat = new Map();
  for (const [geo, m] of parts) { if (!byMat.has(m)) byMat.set(m, []); const g = geo.index ? geo.toNonIndexed() : geo; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); byMat.get(m).push(g); }
  const geos = [], mats = [];
  for (const [m, gs] of byMat) { geos.push(mergeGeometries(gs, false)); mats.push(m); }
  return new THREE.Mesh(mergeGeometries(geos, true), mats);
}
function carMesh(L, cab, number) {
  const P = [];
  const box = (w, h, d, x, y, z, m, tile = 1) => {
    const g = new THREE.BoxGeometry(w, h, d); const uv = g.attributes.uv;
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0] / tile, uv.getY(k) * dims[f][1] / tile); }
    g.translate(x, y, z); P.push([g, m]);
  };
  const cyl = (r, h, x, y, z, m) => { const g = new THREE.CylinderGeometry(r, r, h, 8); g.rotateX(Math.PI / 2); g.translate(x, y, z); P.push([g, m]); };
  const body = mat('train_body', 0xffffff), roof = mat('metal', 0x9aa0a8), dark = mat('metal_dark', 0x777777), glass = mat(null, 0xe8d8a8, { basic: true }), frame = mat('metal', 0x3a4a6a), door = mat('train_body', 0xb8c8d8), head = mat(null, 0xfff6d8, { basic: true }), tail = mat(null, 0xff2a1a, { basic: true }), wind = mat(null, 0x1a2a3a, { basic: true }), rub = mat(null, 0x1a1a1a);
  const W2 = 2.7, H = 2.9, y0 = 0.55;
  box(L, H, W2, 0, y0 + H / 2, 0, body, 2.9);
  box(L - 0.2, 0.28, W2 - 0.3, 0, y0 + H + 0.12, 0, roof, 1);
  for (const x of [-L * 0.3, L * 0.3]) box(1.6, 0.3, 1.2, x, y0 + H + 0.38, 0, roof, 1);         // кондиционеры на крыше
  // окна с освещённым салоном + двери с окнами, по 4 на борт
  const nD = 4, step = L / nD;
  for (const s of [-1, 1]) {
    for (let i = 0; i < nD; i++) {
      const dx = -L / 2 + step * (i + 0.5);
      box(1.25, 2.1, 0.04, dx, y0 + 1.15, s * (W2 / 2 + 0.01), door, 1);
      box(0.4, 0.8, 0.05, dx - 0.3, y0 + 1.75, s * (W2 / 2 + 0.02), glass); box(0.4, 0.8, 0.05, dx + 0.3, y0 + 1.75, s * (W2 / 2 + 0.02), glass);
      if (i < nD - 1) box(step - 1.6, 0.85, 0.05, dx + step / 2, y0 + 1.8, s * (W2 / 2 + 0.02), glass);
    }
    box(L, 0.08, 0.06, 0, y0 + 2.35, s * (W2 / 2 + 0.03), frame);
  }
  // тележки и колёса
  box(L - 0.6, 0.35, W2 - 0.4, 0, 0.62, 0, dark);
  for (const bx of [-L / 2 + 2.2, L / 2 - 2.2]) { box(2.4, 0.4, 2.0, bx, 0.42, 0, dark); for (const wx of [-0.75, 0.75]) for (const s of [-1, 1]) cyl(0.42, 0.12, bx + wx, 0.42, s * 0.76, rub); }
  // торцы
  const ends = [1, -1];
  for (const e of ends) {
    const x = e * L / 2;
    if (e === cab) {
      // кабина: лобовое стекло, белые фары и красные хвостовые огни (у метро кабины с обоих концов)
      box(0.2, 1.1, W2 - 0.4, x + e * 0.05, y0 + 1.9, 0, wind);
      box(0.15, 0.25, 0.4, x + e * 0.12, y0 + 0.7, -0.85, head); box(0.15, 0.25, 0.4, x + e * 0.12, y0 + 0.7, 0.85, head);
      box(0.1, 0.18, 0.22, x + e * 0.12, y0 + 0.7, -1.18, tail); box(0.1, 0.18, 0.22, x + e * 0.12, y0 + 0.7, 1.18, tail);
      box(0.1, 0.35, 0.9, x + e * 0.15, y0 + 2.7, 0, mat(null, 0x101010, { basic: true }));
      box(0.3, 0.3, 1.2, x + e * 0.15, 0.85, 0, dark);   // сцепка
    } else box(0.4, 2.2, 1.4, x + e * 0.2, y0 + 1.3, 0, mat('fabric', 0x2a2a2a));  // гармошка-переход
  }
  const m = bake(P);
  if (number) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.3), new THREE.MeshBasicMaterial({ map: labelTex(number, { w: 48, h: 24, size: 12, bg: '#c8302a', fg: '#fff', border: '#fff' }) })); pl.position.set(cab * (L / 2 + 0.16), y0 + 2.7, 0); pl.rotation.y = cab * Math.PI / 2; m.add(pl); }
  return m;
}
function buildTrain() {
  const g = new THREE.Group(); const L = 12, gap = 0.9, n = 3;
  const total = n * L + (n - 1) * gap;
  const num = String(rand(100, 999) | 0);
  for (let i = 0; i < n; i++) { const cab = i === 0 ? 1 : i === n - 1 ? -1 : 0; const c = carMesh(L, cab, cab === 1 || cab === -1 ? num : null); c.position.x = total / 2 - L / 2 - i * (L + gap); g.add(c); }
  // фары — светящиеся конусы-лучи
  const beam = new THREE.Mesh(new THREE.ConeGeometry(1.6, 9, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.rotation.z = Math.PI / 2; beam.position.set(total / 2 + 4.5, 1.2, 0); g.add(beam);
  g.userData.len = total; g.userData.beam = beam;
  return g;
}

// ================================================================== звук движущегося поезда
// все живые гулы поездов: при смене комнаты и пересборке депо их глушат (stopTrainLoops). Раньше гул поезда, который ехал
// в момент пересборки депо, оставался висеть навсегда, такие копились и гудели и в рейде (автор: гул растёт)
const LOOPS = new Set();
export function stopTrainLoops() { for (const l of [...LOOPS]) l.stop(); }
export const trainLoopCount = () => LOOPS.size;
function movingLoop() {
  const A = audio; if (!A.ready) return null;
  const ctx = A.ctx;
  const n = ctx.createBufferSource(); n.buffer = A.noiseBuf; n.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300;
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 42; const og = ctx.createGain(); og.gain.value = 0.12;   // была «пила» — гудела на весь депо
  const m = ctx.createGain(); m.gain.value = 0;
  n.connect(f).connect(m); o.connect(og).connect(m);
  const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 4; p.rolloffFactor = 0.9;
  m.connect(p); const out = ctx.createGain(); out.gain.value = 0.75; p.connect(out); out.connect(A.deaf);
  const send = ctx.createGain(); send.gain.value = 0.8; out.connect(send); send.connect(A.revSend);
  n.start(); o.start();
  const L = {
    set(pos, vol, speed) { const t = ctx.currentTime; p.positionX.setTargetAtTime(pos.x, t, 0.03); p.positionY.setTargetAtTime(pos.y, t, 0.03); p.positionZ.setTargetAtTime(pos.z, t, 0.03); m.gain.setTargetAtTime(vol, t, 0.1); f.frequency.setTargetAtTime(200 + speed * 60, t, 0.1); o.frequency.setTargetAtTime(30 + speed * 1.5, t, 0.1); },
    stop() { if (!LOOPS.has(this)) return; LOOPS.delete(this); try { m.gain.setTargetAtTime(0, ctx.currentTime, 0.2); setTimeout(() => { try { n.stop(); o.stop(); } catch (e) { } out.disconnect(); }, 1200); } catch (e) { } },
  };
  LOOPS.add(L);
  return L;
}
function horn(pos) {
  const A = audio; if (!A.ready) return; const t = A.ctx.currentTime;
  A.bundle([A.osc('sawtooth', 311, t, 1.1, { v: 0.25, a: 0.05 }), A.osc('sawtooth', 370, t, 1.1, { v: 0.2, a: 0.05 }), A.osc('square', 155, t, 1.1, { v: 0.08, a: 0.05 })], { pos, vol: 1, rev: 1.4, ref: 6 });
}
function chime() { const A = audio; if (!A.ready) return; const t = A.ctx.currentTime; A.bundle([A.osc('sine', 880, t, 0.5, { v: 0.15 }), A.osc('sine', 660, t + 0.35, 0.7, { v: 0.15 })], { vol: 0.7, rev: 1.6 }); }
function brakes(pos) { const A = audio; if (!A.ready) return; const t = A.ctx.currentTime; A.bundle([A.osc('sine', 2400, t, 2.4, { f1: 1800, v: 0.06, a: 0.3 }), A.noise(t, 2.2, { type: 'bandpass', f: 3000, q: 4, v: 0.15, a: 0.3 })], { pos, vol: 0.9, rev: 1.2 }); }

// ================================================================== твёрдый поезд
// подвижный коллайдер состава (кинематическое тело в группе «статика»): сквозь вагоны не пройти ни Санко, ни врагам,
// пули и камера в них упираются. Пока поезд не виден (в тоннеле, ушёл) — тело под полом. len — длина состава, axis — ось пути
export function trainCollider(len, axis, width=2.8, height=3.8, yaw=0) {
  const ph = W.phys; if (!ph || !R) return { set() { }, dispose() { } };
  const world = ph.world;
  const body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -60, 0));
  const hx = axis === 'x' ? len / 2 : width/2, hz = axis === 'x' ? width/2 : len / 2;
  if(yaw) body.setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),yaw),true);
  world.createCollider(R.ColliderDesc.cuboid(hx, height/2, hz).setTranslation(0, height/2, 0).setCollisionGroups(GROUPS.static), body);
  return {
    set(p, on) { if (ph !== W.phys) return; body.setNextKinematicTranslation(on && p ? { x: p.x, y: p.y, z: p.z } : { x: 0, y: -60, z: 0 }); },
    dispose() { if (ph === W.phys) { try { world.removeRigidBody(body); } catch (e) { } } },
  };
}

// ================================================================== линия поезда
// Порядок картинок metro_signs. A01..A11 и B01..B11, пересадка A06/B06.
const STATIONS = [
  'Кита-Наги', 'Сакурагаока', 'Аобадай', 'Токиватё', 'Сиякусё-маэ', 'Нагихама-Тюо',
  'Хатимантё', 'Кюсигай', 'Минамитё', 'Конан', 'Минами-Футо',
  'Нисихама', 'Синмати', 'Когёданти', 'Хигаси-Кодзё-маэ', 'Синтосин', 'Нагихама-Тюо',
  'Хигасигути', 'Сироканэмати', 'Юмэмигаока', 'Дзинкодзима-гути', 'Хигаси-Футо',
];
function platformSign(tr) {
  let index, best = Infinity;
  for (const p of W.room.props) {
    if (p.id !== 'station_sign') continue;
    const n = p.obj?.userData.stationIndex;
    const distance = Math.abs((tr.axis === 'x' ? p.z : p.x) - tr.off);
    if (STATIONS[n] && distance < best) { index = n; best = distance; }
  }
  return index ?? Math.abs(Math.trunc(W.room.cell.seed || 0)) % STATIONS.length;
}
class TrainLine {
  constructor(tr) {
    this.station = platformSign(tr);
    this.tr = tr; this.train = buildTrain(); this.train.visible = false; W.room.group.add(this.train);
    if (tr.axis === 'z') this.train.rotation.y = -Math.PI / 2;
    this.state = 'idle'; this.t = rand(5, 11); this.s = 0; this.v = 0; this.dir = 1; this.hitSet = new Set();
    this.Ltrain = this.train.userData.len;
    this.far = tr.len / 2 + tr.ext + this.Ltrain / 2 + 2;
    this.col = trainCollider(this.Ltrain, tr.axis);
  }
  // мировые координаты точки на пути: s — вдоль, lat — поперёк
  P(s, lat = 0, y = 0) { const t = this.tr; return t.axis === 'x' ? new THREE.Vector3(s, y, t.off + lat) : new THREE.Vector3(t.off + lat, y, s); }
  along(p) { return this.tr.axis === 'x' ? p.x : p.z; }
  lat(p) { return this.tr.axis === 'x' ? p.z - this.tr.off : p.x - this.tr.off; }
  mouth() { return this.P(-this.dir * (this.tr.len / 2 + 1), 0, 1.6); }
  update(dt) {
    const tr = this.tr;
    if (this.state === 'idle') {
      this.t -= dt;
      if (this.t <= 0) {
        this.state = 'warn'; this.t = 4.5; this.dir = chance(0.5) ? 1 : -1;
        this.stopHere = tr.stop && chance(0.4); this.hitSet.clear();
        audio.syn('train', { pos: this.mouth(), vol: 1.1, noOcc: true });
        if (this.stopHere) {
          if (this.station % 11 === 0) this.dir = 1;
          if (this.station % 11 === 10) this.dir = -1;
          chime();
          emit('subtitle', 'Динамики', 'Поезд прибывает на станцию. Отойдите от края платформы.');
        }
        // без подсказок (автор): о поезде говорят гул, ветер из тоннеля, свет фар и гудок
      }
      return;
    }
    if (this.state === 'warn') {
      this.t -= dt;
      const m = this.mouth(), k = 1 - this.t / 4.5;
      // ветер из тоннеля и свет фар
      if (Math.random() < k * 0.8) W.fx.dust(m.clone().add(new THREE.Vector3(rand(-1, 1), rand(-1, 0.5), rand(-1, 1))), 1, 0x8a847a, this.P(this.dir, 0).sub(this.P(0, 0)).normalize());
      this.light(m, 0xfff0c8, 8 * k * k, 14);
      if (this.t < 1.6 && !this.horned) { this.horned = true; horn(m); }
      if (this.t <= 0) { this.state = 'run'; this.s = -this.dir * this.far; this.v = 19; this.train.visible = true; this.horned = false; this.snd = movingLoop(); }
      return;
    }
    // движение
    if (this.state === 'run' || this.state === 'leave') {
      if (this.stopHere && this.state === 'run') {
        const dist = -this.dir * this.s;    // сколько до центра станции
        const a = 7; this.v = Math.max(0, Math.min(19, Math.sqrt(Math.max(0, 2 * a * Math.max(0, dist)))));
        if (dist < 9 && !this.braked) { this.braked = true; brakes(this.P(this.s, 0, 1)); }
        if (this.v < 0.3 && dist < 0.6) { this.state = 'stopped'; this.t = 5.5; this.v = 0; this.openDoors(); }
      } else if (this.state === 'leave') this.v = Math.min(19, this.v + dt * 5);
      this.s += this.dir * this.v * dt;
      this.place();
      this.collide(dt);
      if (Math.abs(this.s) > this.far + 1 && Math.sign(this.s) === this.dir) this.finish();
    } else if (this.state === 'stopped') {
      this.t -= dt; this.place();
      if (this.t < 1.5 && !this.closing) { this.closing = true; chime(); emit('subtitle', 'Динамики', `Осторожно, двери закрываются. Следующая станция «${STATIONS[this.station + this.dir]}».`); }
      if (this.t <= 0) { this.state = 'leave'; this.closing = false; this.braked = false; }
    }
  }
  place() {
    const p = this.P(this.s, 0, 0); this.train.position.copy(p); this.col.set(p, this.train.visible);
    // вагоны смотрят кабиной по ходу
    const base = this.tr.axis === 'z' ? -Math.PI / 2 : 0;
    this.train.rotation.y = base + (this.dir > 0 ? 0 : Math.PI);
    const head = this.P(this.s + this.dir * this.Ltrain / 2, 0, 1.4);
    this.light(head.clone().add(this.P(this.dir * 3, 0).sub(this.P(0, 0))), 0xfff0c8, this.v > 1 ? 10 : 4, 16);
    if (this.snd) this.snd.set(this.P(this.s, 0, 1.2), clamp(0.2 + this.v / 19, 0, 1.1), this.v);
    // стук колёс на стыках
    this.clackD = (this.clackD || 0) + this.v / 60;
    if (this.clackD > 3.1 && this.v > 2) { this.clackD = 0; for (let i = 0; i < 2; i++) audio.syn('clank', { pos: this.P(this.s - this.dir * i * 12, 0, 0.4), vol: 0.5 }); }
    if (this.v > 6 && Math.random() < 0.5) W.fx.dust(this.P(this.s - this.dir * (this.Ltrain / 2 + 1), rand(-1, 1), 0.3), 1, 0x7a746a);
  }
  light(pos, col, i, d) { const l = W.trainLight; if (!l) return; l.position.copy(pos); l.color.set(col); l.intensity = i; l.distance = d; }
  collide(dt) {
    if (this.v < 0.5) return;
    const half = this.Ltrain / 2;
    const hit = (p) => Math.abs(this.along(p) - this.s) < half + 0.4 && Math.abs(this.lat(p)) < 1.55;
    const p = W.player;
    if (p && !p.dead && hit(p.pos) && !this.hitSet.has(p)) {
      this.hitSet.add(p);
      const side = Math.sign(this.lat(p.pos)) || 1;
      const push = this.P(0, side).sub(this.P(0, 0)).normalize().multiplyScalar(14).add(this.P(this.dir * 6, 0).sub(this.P(0, 0)));
      p.invuln = 0; p.damage(Math.min(70, this.v * 4), { dir: push.clone().normalize(), push: 16, kind: 'train' });
      W.shake = 0.8; audio.syn('metal', { pos: p.pos, pitch: 0.5, vol: 1.2 });
    }
    for (const e of W.enemies) {
      if (e.dead || this.hitSet.has(e) || !hit(e.pos)) continue;
      this.hitSet.add(e);
      const side = Math.sign(this.lat(e.pos)) || 1;
      const dir = this.P(0, side).sub(this.P(0, 0)).normalize().add(this.P(this.dir, 0).sub(this.P(0, 0)).multiplyScalar(1.5)).normalize();
      e.damage(e.isBoss ? 220 : 9999, { dir, point: e.chestPos(), push: 18, kind: 'train', source: 'train', speed: this.v });
      W.fx.sparks(e.chestPos(), 30); audio.syn('metal', { pos: e.pos, pitch: 0.6, vol: 1.2 });
      if (!e.isBoss) emit('subtitle', e.def.nm, pick(['...!', 'Поезд!!', 'Нет-нет-нет—']));
    }
    // реквизит на путях разлетается
    W.phys.overlapBall(this.P(this.s + this.dir * half, 0, 1), 1.8, ((0xffff) << 16) | 6, (col) => {
      const b = col.parent(); if (!b || !b.isDynamic()) return;
      b.wakeUp(); const m = b.mass(); const d = this.P(this.dir * 1.5, Math.random() < 0.5 ? -1 : 1, 0.6).sub(this.P(0, 0)).normalize();
      b.applyImpulse({ x: d.x * m * 14, y: m * 6, z: d.z * m * 14 }, true);
    });
  }
  openDoors() {
    audio.syn('shutter', { pos: this.P(0, 0, 1), vol: 0.5 });
    emit('subtitle', 'Динамики', `Станция «${STATIONS[this.station]}». Двери открываются.`);
    // из вагона выходят — если на станции идёт бой
    if (W.room.locked && this.tr.edge && W.enemies.filter((e) => !e.dead).length < 7) {   // без платформы — некуда выходить
      const side = -Math.sign(this.tr.edge || 1) * -1;
      for (let i = 0; i < randi2(1, 2); i++) {
        const pos = this.P(rand(-10, 10), this.tr.edge * 2.4, 0);
        later(0.6 + i * 0.5, () => { if (W.room) emit('spawnAt', pick(W.zone.enemies.filter((t) => t !== 'drone' && t !== 'turret')), pos); });
      }
    }
  }
  finish() { this.state = 'idle'; this.t = rand(12, 22); this.train.visible = false; this.col.set(null, false); this.light(new THREE.Vector3(), 0, 0, 1); if (this.snd) { this.snd.stop(); this.snd = null; } }
  dispose() { if (this.snd) this.snd.stop(); this.col.dispose(); }
}
const randi2 = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
// для Убежища: тот же состав и вагон, те же звуки
export { buildTrain, carMesh, movingLoop, horn, brakes, chime };   // + trainCollider (выше)

// ================================================================== прочие зоны
// Движение по локальной оси +Z префаба. Один удар на персонажа за проезд.
function traffic(room, pr) {
  const {yaw,half,speed,pause}=pr.o.route, truck=pr.id==='fleet_semi';
  const car=buildProp(pr.id,{},pr); if(!car) return;
  const dir=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw)), mid=new THREE.Vector3(pr.x,pr.y,pr.z);
  const length=truck?14.4:4.22, width=truck?2.68:1.81, h=truck?3.96:1.18;
  const col=trainCollider(length,'z',width,h,yaw), hit=new Set();
  car.rotation.y=pr.rot; car.visible=false; room.group.add(car);
  let wait=1, dist=-half, honked=false;
  return {dispose:()=>col.dispose(),update(dt){
    if(wait>0){wait-=dt;return;}
    if(!honked){
      audio.play(truck?'truck-horn-pls':'car-horn-beep',{pos:mid.clone().addScaledVector(dir,-Math.min(half,room.hw*.8)),vol:.72});
      honked=true; wait=.85;return;
    }
    dist+=dt*speed;
    if(dist>half){
      car.visible=false; col.set(null,false); wait=pause; dist=-half; hit.clear(); honked=false; return;
    }
    car.visible=true; car.position.copy(mid).addScaledVector(dir,dist); col.set(car.position,true);
    for(const a of [W.player,...W.enemies]){
      if(!a || a.dead || hit.has(a) || a.pos.y>pr.y+h-.05 || a.pos.y<pr.y-1.6) continue;
      const dx=a.pos.x-car.position.x, dz=a.pos.z-car.position.z;
      if(Math.abs(dx*dir.z-dz*dir.x)>width/2+.34 || Math.abs(dx*dir.x+dz*dir.z)>length/2+.36) continue;
      hit.add(a);
      a.damage(a===W.player?(truck?35:18):(truck?90:48),{dir:dir.clone(),point:a.chestPos?.()||a.pos.clone(),push:10,kind:'crush'});
    }
  }};
}
function initForest(room) {
  const birds=flock(room,room.props.filter(p=>p.id.startsWith('tree_')&&p.id!=='tree_dead'));
  G.lines.push(birds);
  room.flushBirds=origin=>birds.flush(origin);
  const trees=room.props.filter(p=>['tree_momiji','tree_sugi','tree_matsu','tree_birch'].includes(p.id));
  if(trees.length){
    const leaves=new THREE.InstancedMesh(new THREE.PlaneGeometry(.105,.065),mat(null,0xffffff,{side:'double'}),Math.min(96,trees.length*9));
    leaves.frustumCulled=false; leaves.count=Math.min(96,trees.length*9);
    const dummy=new THREE.Object3D();
    for(let i=0;i<leaves.count;i++) leaves.setColorAt(i,new THREE.Color(trees[i%trees.length].id==='tree_momiji'?0xc1713e:0x929858));
    room.group.add(leaves);
    G.lines.push({dispose(){leaves.geometry.dispose();leaves.dispose();},update(dt){
      const t=W.time, p=W.player.pos;
      for(let i=0;i<leaves.count;i++){
        const tree=trees[i%trees.length], a=i*2.39, phase=(i*.618+t*.12)%1;
        const x=tree.x+Math.sin(a)*1.25+phase*1.6+.38*Math.cos(a+t*2), z=tree.z+Math.cos(a)*1.35+.3*Math.sin(t*3+a);
        const flutter=Math.max(0,1-Math.hypot(p.x-x,p.z-z)/1.6)*Math.min(1,Math.hypot(W.player.vel.x,W.player.vel.z)/4);
        dummy.position.set(x,tree.y+.035+Math.max(0,1-phase*1.5)*4+flutter*.5,z);
        dummy.rotation.set(phase>.67?Math.PI/2:a+t*4,a+t,0);dummy.updateMatrix();leaves.setMatrixAt(i,dummy.matrix);
      }
      leaves.instanceMatrix.needsUpdate=true;
    }});
  }
  G.bushes = room.props.filter((p) => p.id === 'bush');
  for (const p of room.props) if (p.id === 'tree_dead') { p.hp = 40; p.def = { ...p.def, hp: 40 }; p.fallTree = true; }
}
function updateForest(dt) {
  const p = W.player;
  let hidden = false;
  for (const b of G.bushes) if (Math.hypot(b.x - p.pos.x, b.z - p.pos.z) < 0.9) { hidden = true; break; }
  const shooting = W.time - (p.lastShotT || -9) < 1.2;
  p.concealed = hidden && !shooting;
}
function treeFall(pr, dir) {
  // сухостой падает по направлению выстрела и давит всех на пути
  const d = (dir ? dir.clone() : new THREE.Vector3(1, 0, 0)).setY(0).normalize();
  const base = new THREE.Vector3(pr.x, 0, pr.z);
  const log = spawnLoose('log', pr.x + d.x * 2, 1.6, pr.z + d.z * 2);
  if (log) { log.obj.rotation.y = Math.atan2(-d.z, d.x); log.rec.body.setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.atan2(-d.z, d.x), 0)), true); log.rec.body.applyImpulse({ x: d.x * 60, y: -40, z: d.z * 60 }, true); }
  audio.syn('wood', { pos: base, vol: 1.3 }); audio.syn('creak', { pos: base, vol: 1 });
  later(0.6, () => {
    audio.syn('thud', { pos: base.clone().addScaledVector(d, 3), vol: 1.4, pitch: 0.6 }); W.shake = 0.3;
    for (const e of W.enemies) { if (e.dead) continue; const v = e.pos.clone().sub(base); const along = v.dot(d); const perp = v.sub(d.clone().multiplyScalar(along)).length(); if (along > 0 && along < 5 && perp < 1) e.damage(80, { dir: d, point: e.chestPos(), push: 6, kind: 'tree' }); }
    W.fx.dust(base.clone().addScaledVector(d, 3).setY(0.3), 20, 0x6a5a40);
  });
}
// сигнализации машин
function carAlarm(pr) {
  if (pr.alarm) return; pr.alarm = 7;
}
function updateAlarms(dt) {
  for (const pr of W.room.props) {
    if (!pr.alarm || !pr.alive) continue;
    pr.alarm -= dt; pr.alarmBeep = (pr.alarmBeep || 0) - dt;
    if (pr.alarmBeep <= 0) {
      pr.alarmBeep = 0.45;
      const pos = new THREE.Vector3(pr.x, 1, pr.z);
      const A = audio; if (A.ready) { const t = A.ctx.currentTime; A.bundle([A.osc('square', Math.floor(pr.alarm * 2.2) % 2 ? 980 : 760, t, 0.35, { v: 0.18 })], { pos, vol: 0.9, rev: 0.8 }); }
      W.fx.light(pos, 0xffa020, 3, 7, 0.2);
      emit('noise', pos, 20);
      // отвлекает: невнимательные и ближние оборачиваются
      for (const e of W.enemies) if (!e.dead && e.pos.distanceTo(pos) < 7 && e.def.role !== 'boss') { e.lastSeen = pos.clone(); if (Math.random() < 0.05) e.yaw = Math.atan2(pos.x - e.pos.x, pos.z - e.pos.z); }
    }
    if (pr.alarm <= 0) pr.alarm = 0;
  }
}
function fuelFire(pos, r = 2.4, t = 8) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 14), new THREE.MeshBasicMaterial({ color: 0xff7020, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(pos.x, 0.04, pos.z); W.scene.add(m);
  W.hazards.push({ t: 0, update(dt) { this.t += dt; if (Math.random() < 0.9) W.fx.fire(new THREE.Vector3(pos.x + rand(-r, r) * 0.7, 0.15, pos.z + rand(-r, r) * 0.7), 2); const p = W.player; if (p && Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z) < r) p.damage(10 * dt, { kind: 'fire', silent: true }); for (const e of W.enemies) if (!e.dead && Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) < r && e.burn) e.burn(1.5, 6); m.material.opacity = 0.35 * (1 - this.t / t) + Math.random() * 0.05; if (this.t > t) this.done = true; }, dispose() { W.scene.remove(m); } });
}
// стройка: грузы на тросах
function initConstruction(room) {
  if (!room.indoor || room.craneLoads) {
    const n = room.craneLoads?.length || (room.w * room.d > 300 ? 2 : 1);
    G.loads = [];
    for (let i = 0; i < n; i++) {
      const marker=room.craneLoads?.[i];
      const at = marker ? new THREE.Vector3(marker.x,marker.y-5.1,marker.z) : W.nav.randomFree(room.entry, 6);
      const g = new THREE.Group(); g.position.set(at.x, at.y+6.5, at.z);
      const cable = new THREE.Mesh(tessellate(new THREE.BoxGeometry(0.04, 12, 0.04), 3), mat('metal_dark')); cable.position.y = 6; g.add(cable);
      const hook = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.1), mat('metal', 0xd8a020)); hook.position.y = -0.2; g.add(hook);
      const load = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.9, 1.3), mat('brick', 0xffffff)); load.position.y = -0.9; g.add(load);
      const pal = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.14, 1.4), mat('wood', 0xc0a070)); pal.position.y = -1.4; g.add(pal);
      room.group.add(g);
      const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.9, 12), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.35, depthWrite: false })); shadow.rotation.x = -Math.PI / 2; shadow.position.set(at.x, at.y+0.03, at.z); room.group.add(shadow);
      G.loads.push({ g, shadow, pos: at.clone(), hp: 25, falling: false, vy: 0, ph: rand(0, 6) });
    }
  }
}
function updateConstruction(dt) {
  for (const L of G.loads || []) {
    if (L.done) continue;
    if (!L.falling) { L.g.rotation.z = Math.sin(W.time * 0.7 + L.ph) * 0.05; L.g.rotation.x = Math.cos(W.time * 0.5 + L.ph) * 0.04; continue; }
    L.vy -= 22 * dt; L.g.position.y += L.vy * dt;
    if (L.g.position.y <= L.pos.y+1.45) {
      L.done = true; L.g.position.y = L.pos.y+1.45;
      const c = L.pos.clone().setY(L.pos.y+.5);
      audio.syn('concrete', { pos: c, vol: 1.5 }); W.shake = 0.5; W.fx.dust(c, 40, 0xa89070);
      for (const e of W.enemies) if (!e.dead && Math.hypot(e.pos.x - c.x, e.pos.z - c.z) < 2.2) e.damage(150, { dir: new THREE.Vector3(0, -1, 0), point: e.chestPos(), push: 4, kind: 'crush' });
      const p = W.player; if (p && Math.hypot(p.pos.x - c.x, p.pos.z - c.z) < 2) p.damage(40, { dir: new THREE.Vector3(1, 0, 0), push: 6 });
      for (let i = 0; i < 8; i++) spawnLoose('cblock', c.x + rand(-1, 1), L.pos.y+0.4, c.z + rand(-1, 1));
      L.g.visible = false; L.shadow.visible = false;
    }
  }
}
// бункер: отключение питания
function updateBunker(dt) {
  if (!W.room.indoor || !W.room.activeLights?.length) return;
  G.bt = (G.bt ?? rand(18, 30)) - dt;
  if (!G.black && G.bt <= 0) {
    G.black = true; G.bt = rand(6, 9);
    audio.syn('thud', { vol: 1, pitch: 0.3 });
    emit('subtitle', 'Система', 'Сбой питания. Переход на аварийное освещение.');
    W.room.dark = true;
  } else if (G.black && G.bt <= 0) {
    G.black = false; G.bt = rand(22, 34); W.room.dark = false;
    audio.syn('generator' in {} ? 'clank' : 'clank', { vol: 0.8 }); emit('subtitle', 'Система', 'Питание восстановлено.');
  }
  const pulse = 0.5 + 0.5 * Math.sin(W.time * 3);
  for (const l of W.room.activeLights) {
    if (!l.light || l.dead) continue;
    if (G.black) { l.light.color.set(0xff2010); l.light.intensity = l.base * 0.25 * pulse; }
    else if (l.light.color.getHex() === 0xff2010) { l.light.color.set(l.col); l.light.intensity = l.base; }
  }
}
// офис: ЭМИ от уничтоженной техники
function emp(pr) {
  const c = new THREE.Vector3(pr.x, 1, pr.z);
  W.fx.ring(c, 3.5, 0x60c0ff, 0.4); W.fx.sparks(c, 30, null, 0x9fe8ff);
  audio.syn('zap', { pos: c, vol: 1.2 }); audio.syn('laser', { pos: c, vol: 0.6 });
  let n = 0;
  for (const e of W.enemies) if (!e.dead && !e.isBoss && e.pos.distanceTo(c) < 3.5) { e.stun = Math.max(e.stun || 0, 2.5); e.shield = 0; e.damage(12, { point: e.chestPos(), kind: 'emp' }); n++; }
}
// небоскрёбы: на открытом месте ровный ветер (плащ Санко развевается всегда), время от времени — порывы
function updateWind(dt) {
  G.wt = (G.wt ?? rand(5, 9)) - dt;
  if (!G.breeze) { const a = rand(0, Math.PI * 2); G.breeze = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)); G.bt = 0; }
  G.bt += dt;
  const open = !(W.room && W.room.indoor), bk = open ? 10 + 5 * Math.sin(G.bt * 0.8) + 3 * Math.sin(G.bt * 2.3 + 1.7) : 0;
  // направление чуть гуляет
  G.breeze.applyAxisAngle(UPV, Math.sin(G.bt * 0.37) * dt * 0.15);
  G.wind = open ? G.breeze.clone().multiplyScalar(bk) : null;
  if (!G.gust && G.wt <= 0) { const a = rand(0, Math.PI * 2); G.gust = { dir: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), t: 2.6 }; audio.syn('wind', { vol: 1.3 }); audio.syn('wind', { vol: 0.8 }); }
  if (G.gust) {
    const g = G.gust; g.t -= dt; const k = Math.sin(Math.PI * clamp(1 - g.t / 2.6, 0, 1));
    const p = W.player; if (p && p.ch && !p.dead) p.vel.addScaledVector(g.dir, 6 * k * dt * 4);
    for (const e of W.enemies) if (!e.dead && e.vel && !e.isBoss) e.vel.addScaledVector(g.dir, 4 * k * dt * 4);
    for (const r of W.phys.bodies) if (r.body.isDynamic() && Math.random() < 0.1) { r.body.wakeUp(); r.body.applyImpulse({ x: g.dir.x * r.body.mass() * 0.6 * k, y: 0, z: g.dir.z * r.body.mass() * 0.6 * k }, true); }
    for (const pj of W.projectiles) if (pj.P.grav) pj.vel.addScaledVector(g.dir, 4 * k * dt);
    if (Math.random() < k) W.fx.emit(p.pos.x - g.dir.x * 8 + rand(-6, 6), rand(0.3, 3), p.pos.z - g.dir.z * 8 + rand(-6, 6), 1, { col: 0xb8b0a0, speed: 12, dir: g.dir, spread: 0.1, life: 1.2, size: 0.05, grav: 0, drag: 0 });
    G.wind = (G.wind || new THREE.Vector3()).addScaledVector(g.dir, 30 * k);
    if (g.t <= 0) { G.gust = null; G.wt = rand(7, 13); }
  }
}
// порт: накаты волн на кромку
function updatePort(dt) {
  const R = W.room; const sea = R.water.filter((w) => w.shore || w.block);
  if (!sea.length) return;
  G.vt = (G.vt ?? rand(8, 14)) - dt;
  if (G.vt <= 0) {
    G.vt = rand(10, 16); const w = pick(sea);
    const inland = new THREE.Vector3(-Math.sign(w.x) * (Math.abs(w.x) > 0.1 ? 1 : 0), 0, -Math.sign(w.z) * (Math.abs(w.z) > 0.1 ? 1 : 0));
    audio.syn('wave', { pos: new THREE.Vector3(w.x, 0.5, w.z), vol: 1.6 }); audio.syn('wave', { vol: 0.7 });
    const zone = (p) => (inland.x ? Math.abs(p.x - (w.x + inland.x * (w.w / 2))) < 3.5 : Math.abs(p.z - (w.z + inland.z * (w.d / 2))) < 3.5);
    later(0.5, () => {
      for (let i = 0; i < 60; i++) { const s = rand(-1, 1); const at = inland.x ? new THREE.Vector3(w.x + inland.x * w.w / 2, 0.3, s * R.hd) : new THREE.Vector3(s * R.hw, 0.3, w.z + inland.z * w.d / 2); W.fx.emit(at.x, at.y, at.z, 1, { col: 0xd8e8f0, col2: 0x6a9ab0, speed: 6, dir: inland.clone().add(new THREE.Vector3(0, 1.2, 0)), spread: 0.4, life: 1, size: 0.12, grav: 10 }); }
      const p = W.player; if (p && zone(p.pos)) { p.vel.addScaledVector(inland, 9); p.slowT = 1; }
      for (const e of W.enemies) if (!e.dead && !e.isBoss && zone(e.pos)) { if (e.vel) e.vel.addScaledVector(inland, 8); e.stun = Math.max(e.stun || 0, 1.2); e.burnT = 0; }
      W.phys.explosion(inland.x ? new THREE.Vector3(w.x, 0.5, 0) : new THREE.Vector3(0, 0.5, w.z), 6, 4);
    });
  }
}
// ТЦ: манекены-мимики
function initMall(room) {
  const mans = room.props.filter((p) => p.id === 'mannequin');
  G.mimics = [];
  if (room.cell.cleared === false || chance(0.5)) for (const m of mans) if (chance(0.3)) G.mimics.push(m);
}
function updateMall(dt) {
  const p = W.player;
  for (const m of G.mimics || []) {
    if (!m.alive || m.woke) continue;
    const d = Math.hypot(m.x - p.pos.x, m.z - p.pos.z);
    if (d < 2.6 || (W.room.locked && d < 6 && Math.random() < 0.002)) {
      m.woke = true; const at = new THREE.Vector3(m.x, 0, m.z);
      damageProp(m, 9999, new THREE.Vector3(0, 1, 0), at.clone().setY(1));
      audio.syn('growl', { pos: at, vol: 1, pitch: 1.6 });
      emit('spawnAt', 'Siren', at, { aware: true });   // безрукий манекен
      emit('subtitle', 'Манекен', pick(['Примерь меня!', 'Скидка на тебя!', 'Ты не купила ничего...']));
    }
  }
}

// ================================================================== интерфейс
// Плита держит до первого шага. Трещины и просадка предупреждают об обрыве.
function weakFloor(room,tile,index) {
  const state=room.cell.state, broken=(state.brokenSlabs ||= {});
  if(broken[index]) return;
  const {x,z,w,d}=tile, group=new THREE.Group();
  group.position.set(x,0,z); room.group.add(group);
  const slab=new THREE.Mesh(new THREE.BoxGeometry(w,.2,d),mat('concrete',0x907b69));
  slab.position.y=-.1;group.add(slab);
  const crack=new THREE.BufferGeometry(),pts=[];
  for(let i=0;i<9;i++){
    const u=i/8-.5;
    pts.push(new THREE.Vector3(u*w,.012,.26*Math.sin(i*4)+u*.8));
  }
  crack.setFromPoints(pts);
  const line=new THREE.Line(crack,new THREE.LineBasicMaterial({color:0x241d19}));group.add(line);
  const col=W.phys.staticBox(x,-.1,z,w/2,.1,d/2);
  let t=-1;
  G.lines.push({dispose(){line.material.dispose();},update(dt){
    if(t>2) return;
    if(t<0){
      const p=W.player.pos;
      if(Math.abs(p.x-x)>w/2 || Math.abs(p.z-z)>d/2 || p.y<-.12 || p.y>.14) return;
      t=0; audio.syn('creak',{pos:group.position.clone(),vol:.85});
      W.fx.dust(group.position.clone(),6,0xb7aa9c);
    }
    t+=dt;
    if(t<.68){group.rotation.x=.014*Math.sin(t*35);group.position.y=-.065*t;return;}
    if(!broken[index]){
      broken[index]=true;W.phys.removeBody(col.body,col.collider);
      audio.syn('concrete',{pos:group.position.clone(),vol:1});
      W.fx.dust(group.position.clone(),18,0x948778);
    }
    const fall=t-.68;group.position.y=-.04-10*fall*fall;group.rotation.x=fall*1.6;
    if(t>2)group.visible=false;
  }});
}
export function initGimmicks(room) {
  disposeGimmicks();
  G = { zone: W.zoneId, lines: [] };
  room.weakFloors?.forEach((tile,i)=>weakFloor(room,tile,i));
  // поезда рейда по путям комнаты; в депо — свои линии (game.js hubLines), здесь не ездят
  if (!(W.run && W.run.hub)) for (const tr of room.tracks || []) if (tr.through) G.lines.push(new TrainLine(tr));
  for (const pr of room.traffic || []) { const line=traffic(room,pr); if(line) G.lines.push(line); }
  if (W.zoneId === 'forest') initForest(room);
  if (W.zoneId === 'construction' || room.craneLoads) initConstruction(room);
  if (W.zoneId === 'mall') initMall(room);
  W.player.concealed = false;
}
export function updateGimmicks(dt) {
  if (!G || !W.room) return;
  for (const l of G.lines) l.update(dt);
  const z = G.zone;
  if (z === 'forest') updateForest(dt);
  if (z === 'town' || z === 'highway') updateAlarms(dt);
  if (G.loads) updateConstruction(dt);
  if (z === 'bunker') updateBunker(dt);
  if (z === 'skyscraper') updateWind(dt);
  if (z === 'port') updatePort(dt);
  if (z === 'mall') updateMall(dt);
}
const UPV = new THREE.Vector3(0, 1, 0);
export function windNow() { return G && G.wind; }
export function disposeGimmicks() { if (G) for (const l of G.lines) l.dispose(); G = null; if (W.trainLight) W.trainLight.intensity = 0; }
// реакции на события боя
export function onPropDamaged(pr, dir) {
  if (!G) return;
  const id = pr.id;
  if ((G.zone === 'town' || G.zone === 'highway') && (id === 'car' || id === 'truck' || id === 'bus') && pr.alive) carAlarm(pr);
}
export function onPropDestroyed(pr, dir) {
  if (!G) return;
  if (pr.fallTree) treeFall(pr, dir);
  if (G.zone === 'office' && ['server', 'console', 'copier', 'tv', 'tv_crt', 'monitor', 'vending', 'water_cooler'].includes(pr.id)) emp(pr);
  if (G.zone === 'highway' && (pr.id === 'car' || pr.id === 'gas_pump')) fuelFire(new THREE.Vector3(pr.x, 0, pr.z), pr.id === 'gas_pump' ? 3 : 2.4);
}
export function onShotRay(o, d) {
  // выстрел по грузу на кране: луч против сферы груза
  for (const L of (G && G.loads) || []) {
    if (L.falling || L.done) continue;
    const c = L.g.position.clone().setY(L.g.position.y - 0.9);
    const oc = new THREE.Vector3().subVectors(o, c); const b = oc.dot(d), cc = oc.lengthSq() - 1.0;
    if (b * b - cc >= 0 && -b > 0) { L.falling = true; audio.syn('metal', { pos: c, vol: 1, pitch: 0.7 }); }
  }
}

// отладка
export function _debug() { return G; }
