// Перезарядка руками: у каждого типа ствола своя — магазин, короб, батарея, патроны по одному с помпой,
// переломка двустволки, барабан, снаряд в дуло (ракета, курица). Ствол наклоняется, вторая рука ходит
// по ключевым точкам (гнездо, подсумок, затвор), в руке — блочная модель магазина / патрона / батареи,
// старый магазин и гильзы падают на пол и через несколько секунд исчезают.
import * as THREE from 'three';
import { W } from './state.js';
import { audio } from './audio.js';
import { mat } from './ps1.js';
import { clamp } from './util.js';

const sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
// какой ствол как заряжается
const STYLE = {
  pistol: 'grip', ricochet: 'cyl', epistol: 'cell', eshotgun: 'cell', railgun: 'cell',
  smg: 'mag', carbine: 'mag', sniper: 'mag', lmg: 'box', xbow: 'clip',
  shotgun: 'shell', dbl: 'break', rocket: 'rocket', chicken: 'chicken',
};
export const reloadStyle = (id) => STYLE[id] || 'mag';

// ---------------------------------------------------------------- блочные модели
let chickTex = null;
function chickenSprite(size = 0.26) {
  if (!chickTex) { chickTex = new THREE.TextureLoader().load('assets/sprites/chicken.png'); chickTex.magFilter = THREE.NearestFilter; chickTex.minFilter = THREE.NearestFilter; chickTex.colorSpace = THREE.SRGBColorSpace; }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: chickTex, alphaTest: 0.5, fog: true }));
  s.scale.set(size, size, 1); return s;
}
export { chickenSprite };
const G = {};
const geo = (k, f) => (G[k] ||= f());
function item(kind) {
  const g = new THREE.Group();
  const add = (gm, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(gm, m); o.position.set(x, y, z); g.add(o); return o; };
  const metal = mat(null, 0x2b2e33), dark = mat(null, 0x1b1c1f), brass = mat(null, 0xc9a04a), red = mat(null, 0xb3261e), olive = mat(null, 0x4f5a2e);
  switch (kind) {
    case 'grip': add(geo('pmag', () => new THREE.BoxGeometry(0.022, 0.075, 0.034)), metal); add(geo('pmag2', () => new THREE.BoxGeometry(0.018, 0.008, 0.026)), brass, 0, 0.04, 0); break;
    case 'mag': add(geo('rmag', () => new THREE.BoxGeometry(0.026, 0.1, 0.05)), dark, 0, -0.01, 0); add(geo('rmag2', () => new THREE.BoxGeometry(0.02, 0.008, 0.04)), brass, 0, 0.044, 0); break;
    case 'box': add(geo('lbox', () => new THREE.BoxGeometry(0.07, 0.075, 0.1)), olive); add(geo('lbelt', () => new THREE.BoxGeometry(0.012, 0.012, 0.09)), brass, 0.035, 0.035, 0); break;
    case 'clip': add(geo('bclip', () => new THREE.BoxGeometry(0.04, 0.03, 0.16)), mat(null, 0x5a3a22)); add(geo('btip', () => new THREE.BoxGeometry(0.03, 0.01, 0.02)), metal, 0, 0.018, 0.08); break;
    case 'cell': add(geo('cell', () => new THREE.BoxGeometry(0.03, 0.06, 0.045)), metal); add(geo('cellg', () => new THREE.BoxGeometry(0.032, 0.014, 0.047)), mat(null, 0x7ff6ff, { basic: true }), 0, 0.01, 0); break;
    case 'shell': add(geo('shell', () => new THREE.CylinderGeometry(0.011, 0.011, 0.05, 6)), red); add(geo('shellb', () => new THREE.CylinderGeometry(0.012, 0.012, 0.012, 6)), brass, 0, -0.025, 0); break;
    case 'shell2': for (const x of [-0.012, 0.012]) { add(geo('shell', () => new THREE.CylinderGeometry(0.011, 0.011, 0.05, 6)), red, x); add(geo('shellb', () => new THREE.CylinderGeometry(0.012, 0.012, 0.012, 6)), brass, x, -0.025, 0); } break;
    case 'casing': add(geo('cas', () => new THREE.CylinderGeometry(0.005, 0.005, 0.02, 5)), brass); break;
    case 'hull': add(geo('hull', () => new THREE.CylinderGeometry(0.011, 0.011, 0.045, 6)), mat(null, 0x7a2a22)); break;
    case 'loader': add(geo('ldr', () => new THREE.CylinderGeometry(0.024, 0.024, 0.02, 6)), metal); add(geo('ldr2', () => new THREE.CylinderGeometry(0.02, 0.02, 0.018, 6)), brass, 0, 0.016, 0); break;
    case 'rocket': { const b = add(geo('rkt', () => new THREE.CylinderGeometry(0.04, 0.04, 0.24, 6)), olive); b.rotation.x = Math.PI / 2; const c = add(geo('rktc', () => new THREE.ConeGeometry(0.04, 0.09, 6)), red, 0, 0, 0.16); c.rotation.x = Math.PI / 2; break; }
    case 'chicken': g.add(chickenSprite(0.24)); break;
  }
  g.traverse((o) => { o.castShadow = false; });
  return g;
}

// ---------------------------------------------------------------- упавшее на пол
const dropped = [];
function drop(kind, at, vel, spin = 6) {
  const o = item(kind); o.position.copy(at); W.scene.add(o);
  dropped.push({ o, v: vel.clone(), w: new THREE.Vector3((Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin), t: 0, floor: (W.player ? W.player.pos.y : 0) + 0.02, rest: false });
  while (dropped.length > 24) { const d = dropped.shift(); W.scene.remove(d.o); }
}
export function updateDropped(dt) {
  for (let i = dropped.length - 1; i >= 0; i--) {
    const d = dropped[i]; d.t += dt;
    if (!d.rest) {
      d.v.y -= 9.8 * dt; d.o.position.addScaledVector(d.v, dt);
      d.o.rotation.x += d.w.x * dt; d.o.rotation.y += d.w.y * dt; d.o.rotation.z += d.w.z * dt;
      if (d.o.position.y <= d.floor) {
        d.o.position.y = d.floor;
        if (Math.abs(d.v.y) > 1.2) { d.v.y *= -0.3; d.v.x *= 0.5; d.v.z *= 0.5; d.w.multiplyScalar(0.5); if (audio.ready && d.t < 2) audio.syn('metal', { pos: d.o.position.clone(), vol: 0.12, pitch: 2.2 }); }
        else { d.rest = true; d.o.rotation.x = Math.round(d.o.rotation.x / (Math.PI / 2)) * (Math.PI / 2); d.o.rotation.z = Math.round(d.o.rotation.z / (Math.PI / 2)) * (Math.PI / 2); }
      }
    }
    if (d.t > 8) { W.scene.remove(d.o); dropped.splice(i, 1); }
  }
}
export function clearDropped() { for (const d of dropped) W.scene.remove(d.o); dropped.length = 0; }

// ---------------------------------------------------------------- сценарии
// ключи левой (второй) руки: [u, точка, сдвиг]; события: [u, что]
// точки: sup (обычный хват), well (гнездо магазина), belt (подсумок на поясе), slide (затвор), port (окно дробовика),
// pump (цевьё), breech (казённик двустволки), cyl (барабан), back (за плечом), muzF (перед дулом), muz (дуло)
const PLAN = {
  grip: { roll: 0.35, up: 0.1, keys: [[0, 'sup'], [0.12, 'well'], [0.22, 'well', -0.07], [0.42, 'belt'], [0.52, 'belt'], [0.68, 'well', -0.06], [0.74, 'well'], [0.84, 'slide'], [0.9, 'slide', 0, -0.05], [1, 'sup']], ev: [[0.22, 'drop'], [0.48, 'grab'], [0.74, 'insert'], [0.89, 'rack']] },
  mag: { roll: 0.45, up: 0.15, keys: [[0, 'sup'], [0.12, 'well'], [0.22, 'well', -0.09], [0.42, 'belt'], [0.52, 'belt'], [0.68, 'well', -0.07], [0.75, 'well'], [0.85, 'slide'], [0.91, 'slide', 0, -0.06], [1, 'sup']], ev: [[0.22, 'drop'], [0.48, 'grab'], [0.75, 'insert'], [0.9, 'rack']] },
  box: { roll: 0.3, up: 0.05, keys: [[0, 'sup'], [0.14, 'well'], [0.26, 'well', -0.1], [0.46, 'belt'], [0.56, 'belt'], [0.72, 'well', -0.08], [0.8, 'well'], [0.88, 'slide'], [0.93, 'slide', 0, -0.06], [1, 'sup']], ev: [[0.26, 'drop'], [0.52, 'grab'], [0.8, 'insert'], [0.92, 'rack']] },
  clip: { roll: -0.25, up: 0.1, keys: [[0, 'sup'], [0.14, 'well'], [0.24, 'well', 0.08], [0.44, 'belt'], [0.54, 'belt'], [0.7, 'well', 0.07], [0.78, 'well'], [1, 'sup']], ev: [[0.24, 'drop'], [0.5, 'grab'], [0.78, 'insert']] },
  cell: { roll: 0.4, up: 0.12, keys: [[0, 'sup'], [0.14, 'well'], [0.26, 'well', -0.08], [0.46, 'belt'], [0.56, 'belt'], [0.74, 'well', -0.06], [0.82, 'well'], [1, 'sup']], ev: [[0.26, 'drop'], [0.52, 'grab'], [0.82, 'insert']] },
  shell: { roll: 0.95, up: 0.1, keys: [[0, 'sup'], [0.1, 'belt'], [0.2, 'port'], [0.3, 'belt'], [0.4, 'port'], [0.5, 'belt'], [0.6, 'port'], [0.7, 'pump'], [0.78, 'pump', 0, -0.08], [0.86, 'pump'], [1, 'sup']], ev: [[0.1, 'grab'], [0.2, 'insert'], [0.3, 'grab'], [0.4, 'insert'], [0.5, 'grab'], [0.6, 'insert'], [0.78, 'rack']] },
  break: { pitch: 0.7, open: [0.06, 0.74], keys: [[0, 'sup'], [0.12, 'sup'], [0.3, 'belt'], [0.4, 'belt'], [0.56, 'breech'], [0.64, 'breech'], [0.74, 'sup'], [1, 'sup']], ev: [[0.14, 'eject2'], [0.36, 'grab'], [0.62, 'insert'], [0.75, 'snap']] },
  cyl: { roll: 0.8, up: 0.15, keys: [[0, 'sup'], [0.12, 'cyl'], [0.22, 'cyl'], [0.4, 'belt'], [0.48, 'belt'], [0.64, 'cyl'], [0.72, 'cyl'], [0.82, 'sup'], [1, 'sup']], ev: [[0.18, 'eject6'], [0.44, 'grab'], [0.7, 'insert'], [0.8, 'snap']] },
  rocket: { keys: [[0, 'sup'], [0.2, 'back'], [0.36, 'back'], [0.6, 'muzF'], [0.76, 'muz'], [0.86, 'sup'], [1, 'sup']], ev: [[0.3, 'grab'], [0.76, 'insert']] },
  chicken: { keys: [[0, 'sup'], [0.2, 'back'], [0.36, 'back'], [0.6, 'muzF'], [0.76, 'muz'], [0.86, 'sup'], [1, 'sup']], ev: [[0.3, 'grab'], [0.76, 'insert']] },
};
const HELD = { grip: 'grip', mag: 'mag', box: 'box', clip: 'clip', cell: 'cell', shell: 'shell', break: 'shell2', cyl: 'loader', rocket: 'rocket', chicken: 'chicken' };
const OLD = { grip: 'grip', mag: 'mag', box: 'box', clip: 'clip', cell: 'cell' };

export class Reloader {
  constructor(player) { this.p = player; this.st = null; this.held = null; }
  start(g) {
    const style = reloadStyle(g.id); this.cancel();
    this.st = { style, plan: PLAN[style], id: g.id, done: new Set(), tot: g.reloadT || 1 };
  }
  cancel() { if (this.held) { this.held.parent && this.held.parent.remove(this.held); this.held = null; } this.st = null; }
  active() { return !!this.st; }
  // u 0..1 — доля перезарядки. Возвращает добавки к позе ствола
  gunPose(u) {
    const P = this.st.plan, e = sm(Math.min(u / 0.12, (1 - u) / 0.14, 1));
    const o = { roll: (P.roll || 0) * e, pitch: 0, up: (P.up || 0) * e, down: 0.07 * e, inward: 0.05 * e };
    if (P.open) { const [a, b] = P.open; const k = u < a ? sm(u / a) : u < b ? 1 : 1 - sm((u - b) / 0.06); o.pitch = P.pitch * k; o.up = 0; }
    return o;
  }
  // точки в мире для текущей позы ствола
  anchor(name, g, info, sideOff) {
    const p = this.p, rig = p.rig, up = new THREE.Vector3(0, 1, 0), fw = p.forward();
    const L = (x, y, z) => g.localToWorld(new THREE.Vector3(x, y, z));
    const s = info.sup, bot = info.bot ?? -0.06, top = info.top ?? 0.05, sx = sideOff === 'L' ? 1 : -1;   // +X ствола — влево от героини
    switch (name) {
      case 'sup': return L(s.x, s.y - 0.03, s.z - 0.07);
      case 'well': { const st = this.st.style; if (st === 'grip') return L(0, bot - 0.02, -0.02); if (st === 'clip') return L(0, top + 0.03, s.z * 0.45); if (st === 'box') return L(sx * 0.05, bot * 0.5, s.z * 0.35); return L(0, bot * 0.6 - 0.02, s.z * 0.35); }
      case 'slide': return this.st.style === 'grip' ? L(sx * 0.01, top + 0.01, -0.02) : L(sx * 0.04, top * 0.6, s.z * 0.15);
      case 'port': return L(sx * 0.02, bot * 0.4, s.z * 0.55);
      case 'pump': return L(s.x, s.y - 0.03, s.z - 0.05);
      case 'breech': return L(0, top * 0.6 + 0.02, 0.07);
      case 'cyl': return L(sx * 0.04, top * 0.5, 0.05);
      case 'muz': return L(sx * 0.03, 0, info.muz.z - 0.05);
      case 'muzF': return L(sx * 0.05, 0.05, info.muz.z + 0.25);
      case 'belt': { const h = rig.bones.hips.getWorldPosition(new THREE.Vector3()); const r = new THREE.Vector3(-fw.z, 0, fw.x); return h.addScaledVector(r, -sx * 0.17).addScaledVector(fw, 0.06).addScaledVector(up, 0.06); }   // r — вправо от героини
      case 'back': { const c = rig.bones.chest.getWorldPosition(new THREE.Vector3()); const r = new THREE.Vector3(-fw.z, 0, fw.x); return c.addScaledVector(up, 0.28).addScaledVector(fw, -0.12).addScaledVector(r, -sx * 0.12); }
    }
    return L(s.x, s.y, s.z);
  }
  // цель второй руки и события (выпал магазин, взят новый, вставлен…)
  offHand(u, g, info, off, gunDir) {
    const st = this.st, P = st.plan, K = P.keys;
    let i = 0; while (i < K.length - 2 && u > K[i + 1][0]) i++;
    const a = K[i], b = K[i + 1], k = sm((u - a[0]) / Math.max(1e-3, b[0] - a[0]));
    const pt = (key) => { const v = this.anchor(key[1], g, info, off); if (key[2]) v.addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(g.getWorldQuaternion(new THREE.Quaternion())), key[2]); if (key[3]) v.addScaledVector(gunDir, key[3]); return v; };
    const tgt = pt(a).lerp(pt(b), k);
    for (const [eu, what] of P.ev) if (u >= eu && !st.done.has(eu)) { st.done.add(eu); this.event(what, g, info, off); }
    return tgt;
  }
  // предмет в руке — у ладони; звать после IK руки (до него кисть ещё в позе клипа)
  attach(off, g, gunDir) {
    if (!this.held) return;
    const h = this.p.rig.bones['hand' + off], hp = h.getWorldPosition(new THREE.Vector3());
    const kid = h.children.find((c) => c.isBone), along = kid ? kid.getWorldPosition(new THREE.Vector3()).sub(hp).normalize() : gunDir;
    this.held.position.copy(hp).addScaledVector(along, 0.06).add(new THREE.Vector3(0, -0.02, 0));
    this.held.quaternion.copy(g.getWorldQuaternion(new THREE.Quaternion()));
  }
  event(what, g, info, off) {
    const st = this.st, sx = off === 'L' ? 1 : -1;
    const at = (name) => this.anchor(name, g, info, off);
    const fw = this.p.forward(), r = new THREE.Vector3(-fw.z, 0, fw.x).multiplyScalar(-sx);   // r — в сторону второй руки
    const vol = 0.35;
    if (what === 'drop' && OLD[st.style]) drop(OLD[st.style], at('well'), new THREE.Vector3(0, st.style === 'clip' ? 1.2 : -0.5, 0).addScaledVector(r, 0.4));
    else if (what === 'grab') { this.cancelHeld(); this.held = item(HELD[st.style]); W.scene.add(this.held); }
    else if (what === 'insert') { this.cancelHeld(); if (audio.ready) audio.play(st.style === 'shell' ? 'sg_ri' : 'bulletin', { vol, rate: 1.15 }); }
    else if (what === 'rack') { if (audio.ready) audio.syn('metal', { pos: this.p.pos.clone(), vol: 0.25, pitch: 2.6 }); }
    else if (what === 'snap') { if (audio.ready) audio.syn('metal', { pos: this.p.pos.clone(), vol: 0.3, pitch: 1.8 }); }
    else if (what === 'eject2') for (const x of [-0.012, 0.012]) drop('hull', at('breech').addScaledVector(r, x), new THREE.Vector3(0, 1.6, 0).addScaledVector(fw, -0.8).addScaledVector(r, 0.3), 10);
    else if (what === 'eject6') for (let n = 0; n < 6; n++) drop('casing', at('cyl'), new THREE.Vector3((Math.random() - 0.5) * 0.4, -0.2, (Math.random() - 0.5) * 0.4), 12);
  }
  cancelHeld() { if (this.held) { this.held.parent && this.held.parent.remove(this.held); this.held = null; } }
}
