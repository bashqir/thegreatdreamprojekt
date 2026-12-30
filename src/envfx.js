// Эффекты окружения (автор 2026-12-02): мусор, который носит ветром, капель с потолка, струи воды с брызгами и лужами.
// Мусор — на улице: бумажки и обёртки из атласов автора (постеры, этикетки), в лесу — листья. Порыв поднимает с земли,
// стихнет — ложатся. Капель и течь — места из комнаты: предметы water_drip / water_leak (ставит layouts.js envDress
// или автор в редакторе) и старые точки room.emitters 'drip'. Звук капли — в миг удара о пол (audio.syn drip),
// гул струи — эмиттер 'water' самого предмета water_leak.
// Всё рисуется несколькими мешами на комнату, вершины обновляются на ЦП: десятки кусочков и капель — копейки.
import * as THREE from 'three';
import { W } from './state.js';
import { mat } from './ps1.js';
import { registerTex } from './textures.js';
import { atlasUV, atlasN } from './atlas.js';
import { audio } from './audio.js';
import { makeRng } from './util.js';

// где носит мусор (только улица) и сколько кусочков вокруг игрока
const DEBRIS = { town: ['paper', 26], highway: ['paper', 22], construction: ['paper', 24], port: ['paper', 18], skyscraper: ['paper', 20], forest: ['leaf', 34] };
const LEAF_COL = [0x6a7a2a, 0x8a6a22, 0xa8781e, 0x5a4a22, 0x7a8a3a, 0x9a4a1a];
const R_KEEP = 18;
let E = null;
const Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), V = new THREE.Vector3(), V2 = new THREE.Vector3();
const CORNERS = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];

// струя: вертикальные штрихи с разрывами; плиточная по высоте, текстура скользит вниз
function waterTex() {
  const w = 16, h = 64, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'), im = g.createImageData(w, h);
  for (let x = 0; x < w; x++) {
    const base = 0.35 + Math.random() * 0.6, gap = Math.random() < 0.3;
    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * 4, br = gap && (y + x * 7) % 23 < 6 ? 0 : base * (0.7 + 0.3 * Math.sin(y * 0.6 + x));
      im.data[i] = 200 + br * 55; im.data[i + 1] = 220 + br * 35; im.data[i + 2] = 235 + br * 20; im.data[i + 3] = Math.max(0, Math.min(255, br * 255));
    }
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let WT = null;
function waterMat() { if (!WT) { WT = waterTex(); registerTex('fx_water', WT); } return mat('fx_water', 0xc8dce8, { transparent: true, opacity: 0.6, side: 'double', basic: true }); }

export function initEnv(room, zoneId) {
  if (E && E.g.parent) E.g.parent.remove(E.g);
  E = null; if (!room || !room.group) return;
  const g = new THREE.Group(); room.group.add(g);
  const rng = makeRng((((room.cell && room.cell.seed) >>> 0) + 4242) >>> 0);
  const a = rng() * Math.PI * 2;
  E = { g, room, rng, t: 0, wind: new THREE.Vector2(Math.cos(a), Math.sin(a)), sets: [], drips: [], pours: [], hw: room.hw || 20, hd: room.hd || 20 };
  const dk = !room.indoor && room.cell?.tplName !== 'pro_road' && DEBRIS[zoneId]; if (dk) initDebris(dk[0], dk[1]);
  initWater(room);
}

// ---------------------------------------------------------------- мусор на ветру
function initDebris(kind, n) {
  const leaf = kind === 'leaf';
  const groups = leaf ? [null] : ['labels', 'posters2', 'posters1'].filter((a) => atlasN(a));
  if (!groups.length) return;
  for (const atl of groups) {
    const m = Math.max(4, Math.round(n / groups.length)), pos = new Float32Array(m * 12), uv = new Float32Array(m * 8), col = new Float32Array(m * 12), idx = [];
    const ps = [];
    for (let i = 0; i < m; i++) {
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
      const pc = { p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), ax: new THREE.Vector3(), rate: 0, k: 0.7 + E.rng() * 0.6, ph: E.rng() * 6.28, gy: 0.026 + i * 0.0004 + (E.sets.length * 0.003), w: 0, h: 0, ground: false };
      if (leaf) { pc.w = 0.07 + E.rng() * 0.06; pc.h = pc.w * (0.6 + E.rng() * 0.3); const c = new THREE.Color(LEAF_COL[Math.floor(E.rng() * LEAF_COL.length)]); for (let k = 0; k < 4; k++) col.set([c.r, c.g, c.b], (i * 4 + k) * 3); }
      else {
        // клочок картинки: случайный кусок постера или обёртки
        const r = atlasUV(atl, Math.floor(E.rng() * atlasN(atl))), fu = atl === 'labels' ? 0.45 + E.rng() * 0.4 : 0.25 + E.rng() * 0.3, fv = atl === 'labels' ? 0.6 + E.rng() * 0.4 : 0.25 + E.rng() * 0.3;
        const u0 = r.u0 + (r.u1 - r.u0) * E.rng() * (1 - fu), u1 = u0 + (r.u1 - r.u0) * fu, v0 = r.v0 + (r.v1 - r.v0) * E.rng() * (1 - fv), v1 = v0 + (r.v1 - r.v0) * fv;
        uv.set([u0, v0, u1, v0, u1, v1, u0, v1], i * 8);
        pc.w = atl === 'labels' ? 0.12 + E.rng() * 0.08 : 0.14 + E.rng() * 0.12; pc.h = pc.w * (0.55 + E.rng() * 0.6);
        for (let k = 0; k < 4; k++) col.set([1, 1, 1], (i * 4 + k) * 3);
      }
      spawnPiece(pc, true);
      ps.push(pc);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(m * 12).map((_, j) => (j % 3 === 1 ? 1 : 0)), 3));
    geo.setIndex(idx);
    const mt = leaf ? mat(null, 0xffffff, { vc: true, side: 'double' }) : mat('atlas_' + atl, 0xa8a8a0, { side: 'double' });
    const mesh = new THREE.Mesh(geo, mt); mesh.frustumCulled = false; E.g.add(mesh);
    E.sets.push({ mesh, ps });
  }
}
// новый кусочек: в начале — вокруг игрока (половина уже лежит), потом — с наветренной стороны
function spawnPiece(pc, first) {
  const c = W.player ? W.player.pos : V2.set(0, 0, 0), r = E.rng;
  if (first) { pc.p.set(c.x + (r() - 0.5) * R_KEEP * 1.6, 0, c.z + (r() - 0.5) * R_KEEP * 1.6); }
  else { const d = 8 + r() * 8, s = (r() - 0.5) * 20; pc.p.set(c.x - E.wind.x * d - E.wind.y * s, 0, c.z - E.wind.y * d + E.wind.x * s); }
  pc.p.x = THREE.MathUtils.clamp(pc.p.x, -E.hw + 0.3, E.hw - 0.3); pc.p.z = THREE.MathUtils.clamp(pc.p.z, -E.hd + 0.3, E.hd - 0.3);
  pc.ax.set(r() - 0.5, r() - 0.5, r() - 0.5).normalize(); pc.rate = 3 + r() * 7;
  if (first && r() < 0.5) { pc.ground = true; pc.p.y = pc.gy; pc.q.setFromAxisAngle(V.set(0, 1, 0), r() * 6.28); pc.v.set(0, 0, 0); }
  else { pc.ground = false; pc.p.y = 0.3 + r() * 3.2; pc.q.setFromAxisAngle(pc.ax, r() * 6.28); pc.v.set(E.wind.x, 0, E.wind.y); }
}
function updateDebris(dt) {
  const t = E.t, gust = Math.max(0, 0.5 + 0.5 * Math.sin(t * 0.37) * Math.sin(t * 0.13 + 1.3) + 0.25 * Math.sin(t * 1.7)), ws = 0.6 + 2.6 * gust;
  const wx = E.wind.x * ws, wz = E.wind.y * ws, c = W.player ? W.player.pos : null;
  for (const S of E.sets) {
    const pa = S.mesh.geometry.attributes.position.array;
    for (let i = 0; i < S.ps.length; i++) {
      const pc = S.ps[i];
      if (!pc.ground) {
        pc.v.x += (wx * pc.k - pc.v.x) * Math.min(1, dt * 1.6); pc.v.z += (wz * pc.k - pc.v.z) * Math.min(1, dt * 1.6);
        // бумажка планирует: падает медленно, порыв подбрасывает, края трепещут
        pc.v.y += ((-0.55 + gust * 0.9) - pc.v.y) * Math.min(1, dt * 2) + Math.sin(t * 3.1 + pc.ph) * dt * 1.4;
        pc.p.addScaledVector(pc.v, dt);
        pc.q.multiply(Q.setFromAxisAngle(pc.ax, pc.rate * dt * (0.4 + gust)));
        if (pc.p.y <= pc.gy) { pc.ground = true; pc.p.y = pc.gy; pc.q.setFromAxisAngle(V.set(0, 1, 0), pc.ph * 3); }
      } else {
        // лежит: в порыв волочится по земле, сильный порыв поднимает
        if (gust > 0.62) { pc.p.x += wx * dt * 0.18 * pc.k; pc.p.z += wz * dt * 0.18 * pc.k; }
        if (gust > 0.78 && E.rng() < dt * 0.5) { pc.ground = false; pc.v.set(wx * 0.5, 1 + E.rng() * 1.6, wz * 0.5); pc.p.y = pc.gy + 0.02; }
      }
      if (Math.abs(pc.p.x) > E.hw + 1 || Math.abs(pc.p.z) > E.hd + 1 || pc.p.y > 6 || (c && Math.hypot(pc.p.x - c.x, pc.p.z - c.z) > R_KEEP)) spawnPiece(pc, false);
      for (let k = 0; k < 4; k++) { V.set(CORNERS[k][0] * pc.w, 0, CORNERS[k][1] * pc.h).applyQuaternion(pc.q).add(pc.p); pa[(i * 4 + k) * 3] = V.x; pa[(i * 4 + k) * 3 + 1] = V.y; pa[(i * 4 + k) * 3 + 2] = V.z; }
    }
    S.mesh.geometry.attributes.position.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- вода: капель, струи, брызги, лужи
const NP = 140, NR = 18;
// куда падает вода: луч вниз от потолка — пол, стол, прилавок (струя не проходит сквозь мебель)
function floorAt(x, z, y0) {
  try { const h = W.phys && W.phys.ray(new THREE.Vector3(x, y0 - 0.1, z), new THREE.Vector3(0, -1, 0), y0 + 1); return h ? Math.max(0, h.point.y) : 0; } catch (e) { return 0; }
}
function initWater(room) {
  const top = (y) => (room.indoor ? (room.H || 3) - 0.03 : Math.max(1.6, y || 2.6));
  for (const pr of room.props || []) {
    if (pr.id === 'water_drip') E.drips.push({ x: pr.x, z: pr.z, y0: (pr.y || top()) - 0.01, t: E.rng() * 2, gap: [0.6, 2.4] });
    if (pr.id === 'water_leak') E.pours.push({ x: pr.x, z: pr.z, y0: (pr.y || top()) - 0.01, w: 0.07 + E.rng() * 0.06 });
  }
  for (const e of room.emitters || []) if (e.kind === 'drip' && !e.prop) E.drips.push({ x: e.x, z: e.z, y0: top(e.y), t: E.rng() * 2, gap: [0.8, 2.8] });
  if (!E.drips.length && !E.pours.length) return;
  for (const s of [...E.drips, ...E.pours]) s.fy = floorAt(s.x, s.z, s.y0);
  // лужи под каплями и струями: тёмное мокрое пятно чуть выше слоя наклеек (у каждой своя высота — не мерцают)
  const pm = mat(null, 0x0c1216, { transparent: true, opacity: 0.55 });
  let li = 0;
  for (const s of [...E.drips, ...E.pours]) {
    if (s.fy > 0.05) continue;
    const big = E.pours.includes(s), r0 = big ? 0.55 + E.rng() * 0.35 : 0.22 + E.rng() * 0.2, n = 9, pts = [];
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, r = r0 * (0.75 + E.rng() * 0.45); pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r)); }
    const geo = new THREE.ShapeGeometry(new THREE.Shape(pts)); geo.rotateX(-Math.PI / 2); geo.translate(s.x, 0.034 + (li++ % 8) * 0.0015, s.z);
    E.g.add(new THREE.Mesh(geo, pm));
  }
  // струи: две скрещённые полосы от потолка до пола
  for (const s of E.pours) {
    const h = s.y0 - s.fy, geo = new THREE.PlaneGeometry(s.w, h), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * h * 1.4);
    const g2 = geo.clone(); g2.rotateY(Math.PI / 2);
    for (const gg of [geo, g2]) { gg.translate(s.x, s.fy + h / 2, s.z); const m = new THREE.Mesh(gg, waterMat()); m.renderOrder = 3; E.g.add(m); }
  }
  // капли и брызги — точки; кольца на воде — плоские кольца из пула
  const pos = new Float32Array(NP * 3).fill(-999), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  E.pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xb8d0e0, size: 0.032, sizeAttenuation: true, transparent: true, opacity: 0.85, depthWrite: false, fog: true }));
  E.pts.frustumCulled = false; E.g.add(E.pts);
  E.pv = Array.from({ length: NP }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, fy: 0, drop: false }));
  const rg = new THREE.RingGeometry(0.72, 1, 10, 1); rg.rotateX(-Math.PI / 2);
  const rm = mat(null, 0xa8c0cc, { transparent: true, opacity: 0.45, basic: true });
  E.rings = Array.from({ length: NR }, () => { const m = new THREE.Mesh(rg, rm); m.visible = false; E.g.add(m); return { m, t: 0, on: false }; });
}
function drop(x, y, z, vx, vy, vz, isDrop, fy = 0) {
  const p = E.pv.find((q) => !q.on); if (!p) return;
  Object.assign(p, { on: true, x, y, z, vx, vy, vz, fy, drop: isDrop });
}
function ring(x, z, s = 1, fy = 0) {
  const r = E.rings.find((q) => !q.on); if (!r) return;
  r.on = true; r.t = 0; r.s = s; r.m.visible = true; r.m.position.set(x, fy + 0.045, z); r.m.scale.setScalar(0.02);
}
function updateWater(dt) {
  for (const s of E.drips) {
    s.t -= dt; if (s.t > 0) continue;
    s.t = s.gap[0] + E.rng() * (s.gap[1] - s.gap[0]); drop(s.x, s.y0, s.z, 0, 0, 0, true, s.fy);
  }
  for (const s of E.pours) {
    // у основания струи: брызги во все стороны и кольца
    s.acc = (s.acc || 0) + dt * 34;
    while (s.acc > 1) { s.acc--; const a = E.rng() * 6.28, sp = 0.3 + E.rng() * 0.7; drop(s.x + Math.cos(a) * 0.04, s.fy + 0.06, s.z + Math.sin(a) * 0.04, Math.cos(a) * sp, 0.8 + E.rng() * 1.2, Math.sin(a) * sp, false, s.fy); }
    s.racc = (s.racc || 0) + dt * 5; while (s.racc > 1) { s.racc--; ring(s.x + (E.rng() - 0.5) * 0.14, s.z + (E.rng() - 0.5) * 0.14, 1.6, s.fy); }
  }
  if (!E.pts) return;
  const pa = E.pts.geometry.attributes.position.array, c = W.player ? W.player.pos : null;
  for (let i = 0; i < NP; i++) {
    const p = E.pv[i];
    if (p.on) {
      p.vy -= 9.8 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y <= p.fy + 0.04) {
        p.on = false;
        if (p.drop) {
          // капля упала: кольцо, пара брызг вверх и звук, если игрок рядом
          ring(p.x, p.z, 1, p.fy); for (let k = 0; k < 3; k++) { const a = E.rng() * 6.28; drop(p.x, p.fy + 0.05, p.z, Math.cos(a) * 0.35, 0.9 + E.rng() * 0.7, Math.sin(a) * 0.35, false, p.fy); }
          if (c && Math.hypot(p.x - c.x, p.z - c.z) < 14) audio.syn('drip', { pos: new THREE.Vector3(p.x, p.fy + 0.1, p.z), vol: 0.35 });
        }
      }
    }
    pa[i * 3] = p.on ? p.x : 0; pa[i * 3 + 1] = p.on ? p.y : -999; pa[i * 3 + 2] = p.on ? p.z : 0;
  }
  E.pts.geometry.attributes.position.needsUpdate = true;
  for (const r of E.rings) { if (!r.on) continue; r.t += dt; const k = r.t / 0.4; if (k >= 1) { r.on = false; r.m.visible = false; continue; } r.m.scale.setScalar((0.03 + k * 0.17) * (r.s || 1)); }
}

export function updateEnv(dt) {
  if (!E || !dt) return;
  E.t += dt;
  if (E.sets.length) updateDebris(dt);
  if (E.drips.length || E.pours.length) updateWater(dt);
  if (WT && E.pours.length) WT.offset.y = (WT.offset.y + dt * 2.2) % 1;
}
