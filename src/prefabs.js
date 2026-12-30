// Префабы: локальная система координат (поворот кратен 90°), дома с полом и интерьером,
// поиск места на сетке 0,5 м, резерв проходов. Правила — в .claude/skills/room-design/SKILL.md.
import * as THREE from 'three';
import { mat, patchMaterial } from './ps1.js';
import { PROPS } from './props.js';
import { picOf } from './atlas.js';

const PI = Math.PI, HP = PI / 2;
// у каждого слоя пола своя высота — иначе мерцает
export const LAYER = { path: 0.012, rut: 0.016, line: 0.018, decal: 0.03 };
export const snap = (v, s = 0.5) => Math.round(v / s) * s;

// плоскость с UV по размеру (как quadGrid в room.js)
function quad(w, d, y, uv = 2, down = false) {
  const g = new THREE.BufferGeometry();
  const hw = w / 2, hd = d / 2, u = w / uv, v = d / uv;
  const p = down ? [-hw, y, -hd, -hw, y, hd, hw, y, hd, -hw, y, -hd, hw, y, hd, hw, y, -hd] : [-hw, y, -hd, hw, y, hd, -hw, y, hd, -hw, y, -hd, hw, y, -hd, hw, y, hd];
  const t = down ? [0, 0, 0, v, u, v, 0, 0, u, v, u, 0] : [0, 0, u, v, 0, v, 0, 0, u, 0, u, v];
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2));
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- локальная система координат
// Adjacent facade layers must use the same projection. Keep shared PS1 materials intact.
const fixedMaterials = new WeakMap();
function fixedMaterial(m) {
  if (m.userData.nosnap) return m;
  if (!fixedMaterials.has(m)) {
    const copy = m.clone();
    copy.userData.nosnap = true;
    fixedMaterials.set(m, patchMaterial(copy));
  }
  return fixedMaterials.get(m);
}
export function frame(B, x, z, rot = 0, yOff = 0, abs = false, stable = false) {
  if (!abs) yOff += B.yOff || 0;   // префаб на нижнем уровне (под настилом эстакады) сдвигается по высоте целиком
  const t = ((Math.round(rot / 90) * 90) % 360 + 360) % 360, th = t * PI / 180;
  const c = Math.round(Math.cos(th)), s = Math.round(Math.sin(th));
  const F = {
    B, x, z, rot: t, th, y: yOff,
    pt: (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c],
    dims: (w, d) => (t % 180 ? [d, w] : [w, d]),
    side: (ls) => (ls - t / 90 + 8) % 4,
    // своя высота не задана — настенный предмет висит на своей высоте крепления (hang), остальное — на полу
    put(id, lx, lz, lr = 0, o = {}) { const [px, pz] = F.pt(lx, lz); return B.put(id, px, pz, th + lr * PI / 180, { force: true, ...o, y: (o.y ?? (PROPS[id] && PROPS[id].hang) ?? 0) + yOff, pf: true }); },
    box(lx, y, lz, w, h, d, tex, col = 0xffffff, o = {}) { const [px, pz] = F.pt(lx, lz); const [ww, dd] = F.dims(w, d); B.solidBox(px, y + yOff, pz, ww, h, dd, tex, col, stable ? {...o,stable:true} : o); },
    tr(g) { g.rotateY(th); g.translate(x, yOff, z); return g; },
    geo(g, m) { B.addStatic(F.tr(g), stable ? fixedMaterial(m) : m); },
    light(lx, lz, o = {}) { const [px, pz] = F.pt(lx, lz); B.light(px, pz, { fixture: false, flicker: 0, ...o, y: (o.y ?? 2.4) + yOff }); },
    label(text, lx, y, lz, lr, o) { const [px, pz] = F.pt(lx, lz); B.label(text, px, y + yOff, pz, th + lr * PI / 180, stable ? {...o,decal:true} : o); },
    mark(lx, lz, w, d, nav = true) { const [px, pz] = F.pt(lx, lz); const [ww, dd] = F.dims(w, d); B.mark(px, pz, ww, dd, nav); },
    reserve(lx, lz, w, d) { const [px, pz] = F.pt(lx, lz); const [ww, dd] = F.dims(w, d); B.rect(px, pz, ww, dd, (k) => { if (!B.occ[k]) B.occ[k] = 2; }); },
    patch(lx, lz, w, d, tex, y = LAYER.path) { const [px, pz] = F.pt(lx, lz); const [ww, dd] = F.dims(w, d); (B.floorPatches ||= []).push({ x: px, z: pz, w: ww, d: dd, tex, y: y + yOff, q: (t / 90) % 2 }); },
    npc(lx, lz, lr = 0, pose = 'Idle') { const [px, pz] = F.pt(lx, lz); B.npc(px, pz, th + lr * PI / 180, pose); },
    sub(lx, lz, lr = 0, y = 0) { const [px, pz] = F.pt(lx, lz); return frame(B, px, pz, t + lr, yOff + y, true, stable); },
  };
  return F;
}
// предмет вплотную к внутренней стороне стены, лицом в комнату (стороны локальные: N=-z, E=+x, S=+z, W=-x)
export function wallPut(F, inner, id, side, at, o = {}) {
  const d = PROPS[id]; if (!d) return null;
  const gap = o.gap ?? 0.03, dd = d.d * (o.s || 1) / 2;
  const P = { N: [at, inner.z0 + dd + gap, 0], S: [at, inner.z1 - dd - gap, 180], E: [inner.x1 - dd - gap, at, -90], W: [inner.x0 + dd + gap, at, 90] }[side];
  return F.put(id, P[0], P[1], P[2] + (o.turn || 0), o);
}

// ---------------------------------------------------------------- проходы
// свободные полосы от дверей к центру: до любой расстановки
export function lanes(B, width = 2.4) {
  for (let s = 0; s < 4; s++) {
    if (!B.doors[s] && !B.secret.includes(s)) continue;
    const L = s % 2 ? B.hw : B.hd, c = B.doorCfg && B.doorCfg[s], o = (c && +c.off) || 0;
    const [x, z, w, d] = s === 0 ? [o, -L / 2, width, L] : s === 2 ? [o, L / 2, width, L] : s === 1 ? [L / 2, o, L, width] : [-L / 2, o, L, width];
    B.rect(x, z, w, d, (k) => { if (!B.occ[k]) B.occ[k] = 2; });
    // дверь не по центру — полоса вдоль середины до центра
    if (Math.abs(o) > 0.01) { if (s % 2) B.rect(0, o / 2, width, Math.abs(o) + width, (k) => { if (!B.occ[k]) B.occ[k] = 2; }); else B.rect(o / 2, 0, Math.abs(o) + width, width, (k) => { if (!B.occ[k]) B.occ[k] = 2; }); }
  }
  B.rect(0, 0, width + 1, width + 1, (k) => { if (!B.occ[k]) B.occ[k] = 2; });
}
// найти место под прямоугольник w×d на сетке 0,5 м
export function place(B, w, d, o = {}) {
  const m = B.indoor ? 0.3 : 0.9, area = o.area || [-B.hw + m, -B.hd + m, B.hw - m, B.hd - m];
  const rots = o.rots || [0, 90, 180, 270], pad = o.pad ?? 0.3;
  let best = null, bs = -1e9;
  for (let i = 0; i < (o.tries || 500); i++) {
    const rot = rots[Math.floor(B.rng() * rots.length)];
    const [ww, dd] = rot % 180 ? [d, w] : [w, d];
    const x = snap(B.R(area[0] + ww / 2, area[2] - ww / 2)), z = snap(B.R(area[1] + dd / 2, area[3] - dd / 2));
    if (!B.free(x, z, ww, dd, pad)) continue;
    if ((B.wallRects || []).some((r) => x - ww / 2 - pad < r.x1 && x + ww / 2 + pad > r.x0 && z - dd / 2 - pad < r.z1 && z + dd / 2 + pad > r.z0)) continue;
    let sc = B.rng() * 0.5;
    if (o.wall) sc -= Math.min(B.hw - Math.abs(x) - ww / 2, B.hd - Math.abs(z) - dd / 2);   // ближе к краю
    if (o.center) sc -= Math.hypot(x, z) * 0.3;
    if (o.face) { // дверь (локальный S) смотрит на центр
      const fx = Math.sin(rot * PI / 180), fz = Math.cos(rot * PI / 180);
      sc += (-(x * fx + z * fz) / (Math.hypot(x, z) + 0.01)) * 2;
    }
    if (sc > bs) { bs = sc; best = { x, z, rot }; }
  }
  return best;
}

// ---------------------------------------------------------------- стены с проёмами
// line: стена вдоль оси (along='x' — по x на z=at, иначе по z на x=at), от a до b
function wallRun(F, along, at, a, b, ops, y0, h, T, tex, col) {
  const list = ops.slice().sort((p, q) => p.at - q.at);
  let cur = a;
  const piece = (u0, u1, yb, yt, o = {}) => {
    if (u1 - u0 < 0.02 || yt - yb < 0.02) return;
    const c = (u0 + u1) / 2, L = u1 - u0, hh = yt - yb;
    if (along === 'x') F.box(c, y0 + yb + hh / 2, at, L, hh, T, tex, col, o);
    else F.box(at, y0 + yb + hh / 2, c, T, hh, L, tex, col, o);
  };
  for (const op of list) {
    const u0 = op.at - op.w / 2, u1 = op.at + op.w / 2;
    piece(cur, u0, 0, h);
    piece(u0, u1, op.top, h, { noNav: true });                // перемычка
    if (op.bottom > 0) piece(u0, u1, 0, op.bottom);           // подоконная часть
    cur = u1;
  }
  piece(cur, b, 0, h);
}
// наличники, оконные рамы, стекло, распахнутая дверь
function openingTrim(F, along, at, op, y0, T, out, trimTex) {
  const P = (u, y, n) => (along === 'x' ? [u, y, at + n] : [at + n, y, u]);
  const B3 = (u, y, n, w, h, d) => { const [x, yy, z] = P(u, y, n); if (along === 'x') F.box(x, yy, z, w, h, d, trimTex, 0xffffff, { noNav: true, noCol: true }); else F.box(x, yy, z, d, h, w, trimTex, 0xffffff, { noNav: true, noCol: true }); };
  // ti — наличник заходит в проём и закрывает торцы стены: в одной плоскости с ними он мерцал (дрожание вершин PS1)
  const tw = 0.08, td = T + 0.06, ti = 0.025;
  for (const k of [-1, 1]) B3(op.at + k * (op.w / 2 + tw / 2 - ti), y0 + (op.bottom + op.top) / 2, 0, tw, op.top - op.bottom + tw, td);
  B3(op.at, y0 + op.top + tw / 2 - ti, 0, op.w + tw * 2, tw, td);
  if (op.kind === 'win') {
    B3(op.at, y0 + op.bottom - tw / 2 + ti, out * 0.06, op.w + tw * 2, tw, td + 0.08);   // подоконник
    B3(op.at, y0 + (op.bottom + op.top) / 2, 0, 0.04, op.top - op.bottom, 0.05);    // переплёт
    B3(op.at, y0 + (op.bottom + op.top) / 2, 0, op.w, 0.04, 0.05);
    for (const n of [-1, 1]) {   // стекло с обеих сторон
      const g = new THREE.PlaneGeometry(op.w, op.top - op.bottom);
      const [x, y, z] = P(op.at, y0 + (op.bottom + op.top) / 2, n * 0.012);
      if (along === 'x') g.rotateY(n > 0 ? 0 : PI); else g.rotateY(n > 0 ? HP : -HP);
      g.translate(x, y, z); F.geo(g, mat(op.jp?'shoji':null, op.jp?0xffe6bc:0x1c2630, { basic: true }));
    }
  } else if (op.leaf !== false) {
    // дверь распахнута внутрь на 100°
    const g = new THREE.BoxGeometry(op.w * 0.92, op.top - 0.04, 0.05); g.translate(op.w * 0.46, (op.top - 0.04) / 2, 0);
    const swing = (along === 'x' ? 0 : HP) + (along === 'x' ? -1 : 1) * out * 1.75;
    g.rotateY(swing);
    const [x, , z] = P(op.at - op.w / 2, 0, -out * T / 2);
    g.translate(x, y0, z); F.geo(g, mat(op.leafTex || 'wood_dark', 0xb0a090));
  }
}

// ---------------------------------------------------------------- дом
// spec: { w, d, h, tex, inTex, floorTex, ceilTex, base, door:{side,at,w}, windows:[{side,at,w,h,sill}],
//         parts:[{along:'x'|'z', at, a, b, door:{at,w}}], porch:{depth, w, roof}, roof:{tex, pitch, over}, furnish(I, info) }
export function house(B, x, z, rot, S) {
  const F = frame(B, x, z, rot);
  const w = S.w, d = S.d, h = S.h ?? 2.6, T = 0.2, base = S.base ?? 0.3;
  const tex = S.tex || 'logs', tin = S.inTex || tex, col = S.col ?? 0xffffff, trim = S.trim || 'wood_dark';
  const inner = { x0: -w / 2 + T, x1: w / 2 - T, z0: -d / 2 + T, z1: d / 2 - T };
  const ops = { 0: [], 1: [], 2: [], 3: [] };
  for (const dr of [].concat(S.door || { side: 2, at: 0 })) ops[dr.side].push({ kind: 'door', at: dr.at ?? 0, w: dr.w ?? 1.15, bottom: 0, top: dr.h ?? 2.1, leaf: dr.leaf });
  for (const wn of S.windows || []) ops[wn.side].push({ kind: 'win', jp:S.jp, at: wn.at ?? 0, w: wn.w ?? 0.9, bottom: wn.sill ?? 0.95, top: (wn.sill ?? 0.95) + (wn.h ?? 0.85) });
  // фундамент и пол
  F.box(0, base / 2, 0, w + 0.14, base, d + 0.14, S.baseTex || 'rock', 0x8a8478, { noNav: true });
  F.geo(quad(w - 0.1, d - 0.1, base + 0.006, 1.2), mat(S.floorTex || 'wood', 0xffffff, { side: 'double' }));
  // наружные стены: N и S во всю ширину, E и W между ними
  wallRun(F, 'x', -d / 2 + T / 2, -w / 2, w / 2, ops[0], base, h, T, tex, col);
  wallRun(F, 'x', d / 2 - T / 2, -w / 2, w / 2, ops[2], base, h, T, tex, col);
  wallRun(F, 'z', w / 2 - T / 2, -d / 2 + T, d / 2 - T, ops[1], base, h, T, tex, col);
  wallRun(F, 'z', -w / 2 + T / 2, -d / 2 + T, d / 2 - T, ops[3], base, h, T, tex, col);
  for (const s of [0, 1, 2, 3]) for (const op of ops[s]) {
    const along = s % 2 ? 'z' : 'x', at = s === 0 ? -d / 2 + T / 2 : s === 2 ? d / 2 - T / 2 : s === 1 ? w / 2 - T / 2 : -w / 2 + T / 2;
    const out = s === 0 || s === 3 ? -1 : 1;
    openingTrim(F, along, at, op, base, T, out, trim);
  }
  // перегородки
  for (const p of S.parts || []) {
    const pops = p.door ? [{ kind: 'door', at: p.door.at, w: p.door.w ?? 0.95, bottom: 0, top: 2.05, leaf: false }] : [];
    wallRun(F, p.along, p.at, p.a, p.b, pops, base, h, 0.12, tin, col);
    for (const op of pops) openingTrim(F, p.along, p.at, op, base, 0.12, 1, trim);
  }
  // потолок
  F.geo(quad(w - 2 * T + 0.02, d - 2 * T + 0.02, base + h, 1.4, true), mat(S.ceilTex || 'wood', 0xb8b0a0, { side: 'double' }));
  // ступени и крыльцо у каждой двери
  for (const s of [0, 1, 2, 3]) for (const op of ops[s]) {
    if (op.kind !== 'door') continue;
    const n = [[0, -1], [1, 0], [0, 1], [-1, 0]][s], along = s % 2 ? 'z' : 'x';
    const L = s % 2 ? w : d;
    const pd = S.porch && (S.porch.side ?? 2) === s ? S.porch.depth : 0;
    const P = (u, v) => (along === 'x' ? [u, n[1] * (L / 2 + v)] : [n[0] * (L / 2 + v), u]);
    if (pd) {
      const pw = S.porch.w || (along === 'x' ? w : d);
      const [cx, cz] = P(S.porch.at ?? 0, pd / 2 + 0.07);
      if (along === 'x') F.box(cx, base / 2, cz, pw, base, pd, 'wood', 0xc8b090, { noNav: true }); else F.box(cx, base / 2, cz, pd, base, pw, 'wood', 0xc8b090, { noNav: true });
      // столбы, перила, навес
      for (const k of [-1, 1]) { const [px, pz] = P((S.porch.at ?? 0) + k * (pw / 2 - 0.08), pd - 0.02); F.box(px, base + 1.15, pz, 0.12, 2.3, 0.12, 'wood_dark', 0xffffff, { noNav: true }); }
      for (const k of [-1, 1]) { const [rx, rz] = P((S.porch.at ?? 0) + k * (pw / 2 - 0.05), pd / 2); if (along === 'x') F.box(rx, base + 0.5, rz, 0.06, 0.06, pd, 'wood_dark', 0xffffff, { noNav: true }); else F.box(rx, base + 0.5, rz, pd, 0.06, 0.06, 'wood_dark', 0xffffff, { noNav: true }); }
      if (S.porch.roof !== false) { const [cx2, cz2] = P(S.porch.at ?? 0, pd / 2); if (along === 'x') F.box(cx2, base + 2.38, cz2, pw + 0.3, 0.1, pd + 0.2, S.roof?.tex || 'wood_dark', 0x9a8a7a, { noNav: true, noCol: true }); else F.box(cx2, base + 2.38, cz2, pd + 0.2, 0.1, pw + 0.3, S.roof?.tex || 'wood_dark', 0x9a8a7a, { noNav: true, noCol: true }); }
      const [sx, sz] = P(op.at, pd + 0.32); if (along === 'x') F.box(sx, 0.08, sz, op.w + 0.5, 0.16, 0.45, 'wood', 0xa89070, { noNav: true }); else F.box(sx, 0.08, sz, 0.45, 0.16, op.w + 0.5, 'wood', 0xa89070, { noNav: true });
      const [qx, qz] = P(op.at, pd + 1.3); F.reserve(qx, qz, along === 'x' ? op.w + 1 : 1.6, along === 'x' ? 1.6 : op.w + 1);
    } else {
      const [sx, sz] = P(op.at, 0.3); if (along === 'x') F.box(sx, 0.08, sz, op.w + 0.4, 0.16, 0.45, S.baseTex || 'rock', 0x9a948a, { noNav: true }); else F.box(sx, 0.08, sz, 0.45, 0.16, op.w + 0.4, S.baseTex || 'rock', 0x9a948a, { noNav: true });
      const [qx, qz] = P(op.at, 1.3); F.reserve(qx, qz, along === 'x' ? op.w + 1 : 1.6, along === 'x' ? 1.6 : op.w + 1);
    }
  }
  // двускатная крыша — прячется, когда игрок внутри
  const R = S.roof || {};
  const over = R.over ?? 0.35, alongX = w >= d, span = alongX ? d : w, len = (alongX ? w : d) + over * 2;
  const a = Math.atan(R.pitch ?? 0.7), ridgeY = base + h + Math.tan(a) * span / 2 + 0.05;
  const sl = (span / 2 + over) / Math.cos(a);
  const parts = [];
  const rtex = R.tex || 'wood_dark', rcol = R.col ?? 0x8a7a6a;
  if(S.jp){
    // Ёсэмунэ. Четыре ската, пологий край свеса, накладные коньки.
    const X=w/2+over,Z=d/2+over,r=Math.max(.56,X-Z+.72), y=base+h+.14;
    const ring=(x,z,h)=>[[-x,h,-z],[x,h,-z],[x,h,z],[-x,h,z]];
    const bottom=ring(X,Z,y),turn=ring(X-.48,Z-.48,y+.11),top=ring(r,0,ridgeY);
    const pos=[],uv=[];
    function face(a,b,c,axis){
      for(const q of [a,b,c]){pos.push(...q);uv.push(q[axis]/1.8,q[1]/.87);}
    }
    function cap(a,b){
      const A=new THREE.Vector3(...a),D=new THREE.Vector3(...b).sub(A);
      const g=new THREE.BoxGeometry(.145,.16,D.length()+.16);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),D.clone().normalize()));
      const mid=A.addScaledVector(D,.5);g.translate(mid.x,mid.y+.055,mid.z);
      parts.push({g:F.tr(g),tex:'rock',col:0x586371});
    }
    for(let i=0;i<4;i++){
      const j=(i+1)%4,axis=i%2?2:0;
      for(const [lo,hi] of [[bottom,turn],[turn,top]]){
        face(lo[i],hi[i],lo[j],axis);
        if(hi!==top||i%2===0)face(lo[j],hi[i],hi[j],axis);
        cap(lo[i],hi[i]);
      }
    }
    cap(top[0],top[1]);
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.computeVertexNormals();
    parts.push({g:F.tr(g),tex:rtex,col:rcol});
    const eave=new THREE.BoxGeometry(2*X,.15,2*Z);eave.translate(0,y-.08,0);
    parts.push({g:F.tr(eave),tex:'wood_dark',col:0x8f8476});
  }else{
  for (const k of [-1, 1]) {
    const g = alongX ? new THREE.BoxGeometry(len, 0.12, sl) : new THREE.BoxGeometry(sl, 0.12, len);
    if (alongX) { g.rotateX(k * a); g.translate(0, ridgeY - Math.sin(a) * sl / 2, k * Math.cos(a) * sl / 2); }
    else { g.rotateZ(-k * a); g.translate(k * Math.cos(a) * sl / 2, ridgeY - Math.sin(a) * sl / 2, 0); }
    parts.push({ g: F.tr(g), tex: rtex, col: rcol });
  }
  // фронтоны
  for (const k of [-1, 1]) {
    const e = (alongX ? w : d) / 2 * k - k * T / 2, hs = span / 2;
    const pts = alongX ? [e, base + h, -hs, e, ridgeY - 0.05, 0, e, base + h, hs] : [-hs, base + h, e, 0, ridgeY - 0.05, e, hs, base + h, e];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.concat([pts[6], pts[7], pts[8], pts[3], pts[4], pts[5], pts[0], pts[1], pts[2]]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 1.2, 2, 0, 2, 0, 1, 1.2, 0, 0], 2)); g.computeVertexNormals();
    parts.push({ g: F.tr(g), tex, col });
  }
  { const g = alongX ? new THREE.BoxGeometry(len, 0.16, 0.16) : new THREE.BoxGeometry(0.16, 0.16, len); g.translate(0, ridgeY + 0.02, 0); parts.push({ g: F.tr(g), tex: 'wood_dark', col: 0x6a5a4a }); }
  }
  const [rw, rd] = F.dims(w + 0.2, d + 0.2);
  (B.roofGeos ||= []).push({ x, z, w: rw, d: rd, parts });
  // внутреннее пространство — не для случайного реквизита
  F.reserve(0, 0, w, d);
  const I = frame(B, x, z, F.rot, base);
  const info = { F, I, w, d, h, T, base, inner, ops };
  if (S.furnish) S.furnish(I, info, B);
  return info;
}

// ---------------------------------------------------------------- интерьеры
// дверь у всех типов по умолчанию на юге (локальный +z), окна — по замыслу
const bulb = (I, lx, lz, h, col = 0xffc070, i = 1.3) => { I.put('hanging_bulb', lx, lz, 0, { y: h - 0.62 }); I.light(lx, lz, { y: h - 0.35, col, i, d: 7 }); };
// Стабильные ключи сохраняют расстановку домов на старых картах.
const trimOnly={noNav:true,noCol:true};
function toro(F,x,z){
  for(const [y,w,h] of [[.11,.6,.22],[.47,.22,.52],[.77,.5,.1],[1.16,.65,.12],[1.27,.36,.1],[1.38,.14,.15]])
    F.box(x,y,z,w,h,w,'rock',0x989d90,trimOnly);
  F.box(x,.97,z,.34,.3,.34,'shoji',0xffd68c,trimOnly);
}
function minka(kind,w,d,at){
  const store=kind==='saray', bath=kind==='banya', lodge=kind==='hunter'||kind==='forester';
  const blue=bath?0x365679:store?0x454947:kind==='dacha'?0x904537:0x37484e;
  const doorW=store?1.8:1.24, side=at<0?1:-1;
  return {w,d,jp:true,tex:lodge?'wood':'plaster',col:lodge?0xc7ab83:0xfff4dd,
    floorTex:store?'rock':'wood',base:.24,door:{side:2,at,w:doorW,leaf:false},
    windows:store?[]:[{side:2,at:side*w*.22,w:w*.34,sill:.46,h:1.54},{side:0,at:0,w:w*.45,sill:.73,h:1.23},{side:1,at:0,w:d*.4},{side:3,at:0,w:d*.4}],
    porch:store?null:{depth:.91,w:w-.12,roof:false},
    roof:{tex:'kawara',over:.72,pitch:store?.59:.46,col:0xffffff},
    furnish(I,{h}){
      const z=d/2;
      for(const k of [-1,1]){
        for(const y of [.27,2.18,h-.04]){
          I.box(0,y,k*z,w+.12,.105,.09,'wood_dark',0xffffff,trimOnly);
          I.box(k*w/2,y,0,.09,.105,d,'wood_dark',0xffffff,trimOnly);
        }
        for(const j of [-1,1]) I.box(k*w/2,h/2,j*z,.16,h,.16,'wood_dark',0xffffff,trimOnly);
        I.box(at+k*(doorW/2+.065),1.1,z,.105,2.2,.18,'wood_dark',0xffffff,trimOnly);
      }
      if(!store){
        // Короткий норэн над входом, бумажный фонарь сбоку.
        for(const k of [-1,1]) I.box(at+k*.32,1.93,z+.13,.6,.43,.035,'linen',blue,trimOnly);
        const x=at+side*.85;
        for(const y of [1.32,1.86]) I.box(x,y,z+.23,.24,.065,.24,'wood_dark',0xffffff,trimOnly);
        I.box(x,1.59,z+.23,.31,.48,.31,'chochin',0xffffff,trimOnly);
        I.box(x,2.04,z+.23,.025,.32,.025,'wood_dark',0xffffff,trimOnly);
      }
      if(store){
        for(const k of [-1,1]){I.put('crate',k*1.45,-.91);I.put('woodpile',k*1.53,.39,90,{s:.62});}
      }else if(bath){
        I.box(.44,.16,-.58,2.2,.32,1.63,'rock',0x827a6a);
        I.box(.44,.33,-.58,1.92,.025,1.35,'water',0x8ddfdb,trimOnly);
        I.put('bucket',-1.23,-.76);I.put('bench',.83,1.05);
      }else{
        const cx=side*.51;
        I.box(cx,.012,0,w-1.7,.024,d-.93,'tatami',0xffffff,trimOnly);
        I.box(cx,.19,0,1.28,.35,.76,'wood_dark',0xb3947b,{noNav:true});
        for(const k of [-1,1])I.box(cx,.071,k*.75,.58,.11,.52,'linen',blue,trimOnly);
        I.put('dresser',side*(w/2-.84),-z+.52,0,{s:.76});
        if(lodge)I.put('crate_small',-side*(w/2-.66),-z+.61);
        else {
          I.box(-side*(w/2-.82),.092,-z+1.31,.91,.16,1.85,'linen',0xeee2ca,trimOnly);
          I.box(-side*(w/2-.82),.21,-z+.63,.65,.11,.32,'linen',0xd1c2a8,trimOnly);
        }
      }
      bulb(I,0,0,h,0xffcd86,1.15);
    }
  };
}
export const HOUSES=Object.fromEntries(Object.entries({
  izba:[5.6,4.6,1.4],hut:[4.6,3.8,1.1],dacha:[8,6,-1.6],banya:[4.4,3.8,-1.1],
  saray:[4.6,3.6,0],hunter:[6,5,-1.8],forester:[5,4.4,1.2],cabin:[4.2,3.8,1.1]
}).map(([key,args])=>[key,()=>minka(key,...args)]));
export function buildHouse(B, type, x, z, rot, extra = {}) {
  const S = { ...HOUSES[type](B), ...extra };
  return house(B, x, z, rot, S);
}

// ---------------------------------------------------------------- деревенский участок
// Бамбуковая ограда, ворота, минка, сад, купальня или склад.
export function plot(B, x, z, rot, pw, pd, o = {}) {
  const F = frame(B, x, z, rot);
  const gate = 2;   // локальный юг смотрит на дорогу
  // забор
  const sides = [[0, -pd / 2, pw, 0], [pw / 2, 0, pd, 90], [0, pd / 2, pw, 0], [-pw / 2, 0, pd, 90]];
  sides.forEach(([cx, cz, L, r], s) => {
    const n = Math.max(1, Math.round(L / 2));
    for (let i = 0; i < n; i++) {
      const t = -L / 2 + (i + 0.5) * L / n;
      if (s === gate && Math.abs(t - (o.gateAt ?? 0)) < 1.6) continue;
      if (B.chance(0.06)) continue;
      F.put('takegaki', r ? cx : cx + t, r ? cz + t : cz, r, { pad: 0 });
    }
  });
  // дом в глубине участка, дверью к калитке
  const type = o.house || B.pick(['izba', 'izba', 'dacha', 'hunter']);
  const S = HOUSES[type](B);
  const hx = B.chance(0.5) ? -(pw / 2 - S.w / 2 - 1.2) : pw / 2 - S.w / 2 - 1.2;
  const hz = -pd / 2 + S.d / 2 + 1.0;
  const [wx, wz] = F.pt(hx, hz);
  house(B, wx, wz, F.rot, S);
  // тропинка от калитки к двери
  const door = [].concat(S.door)[0];
  const dz0 = hz + S.d / 2 + (S.porch ? S.porch.depth : 0) + 0.5;
  F.patch((hx + door.at + (o.gateAt ?? 0)) / 2, (dz0 + pd / 2) / 2, 1.2, pd / 2 - dz0 + 0.4, 'dirt', LAYER.path);
  // Сад с каменным фонарём и дорожкой из плит.
  const gx=hx<0?pw/4:-pw/4,gz=pd*.24;
  F.patch(gx,gz,3.8,3.3,'sand',LAYER.rut);
  F.put('tree_momiji',gx,gz-.68,0,{s:.72});
  F.put('rock',gx+.9,gz+.45,0,{s:.58});
  F.put('azalea',gx-.87,gz-.35,0,{s:.82});
  toro(F,gx-.85,gz+.85);
  for(let i=0;i<5;i++){
    const u=i/4;
    F.box((hx+door.at)*(1-u)+(o.gateAt??0)*u,.026,dz0+(pd/2-dz0)*u,.76,.048,.43,'rock',0xc7c8bc,trimOnly);
  }
  for(const k of [-1,1])F.box((o.gateAt??0)+k*1.38,1.17,pd/2,.15,2.34,.15,'wood_dark',0xffffff,trimOnly);
  F.box(o.gateAt??0,2.35,pd/2,3.3,.19,.68,'kawara',0xffffff,trimOnly);
  // хозпостройка в дальнем углу на свободной стороне
  const sideType = B.pick(['saray', 'banya', 'saray']);
  const SS = HOUSES[sideType](B);
  const sx = hx < 0 ? pw / 2 - SS.w / 2 - 0.8 : -pw / 2 + SS.w / 2 + 0.8, sz = -pd / 2 + SS.d / 2 + 0.8;
  if (Math.abs(sx - hx) > (S.w + SS.w) / 2 + 0.8) { const [qx, qz] = F.pt(sx, sz); house(B, qx, qz, F.rot, SS); }
  // Куст у дома, лавка у веранды
  const ex = hx + (hx < 0 ? S.w / 2 + 1.4 : -S.w / 2 - 1.4);
  F.put('azalea', snap(ex), snap(hz + 0.5), 0);
  F.put('bench', snap(hx - door.at * 0 + (door.at > 0 ? -1.6 : 1.6)), snap(dz0 + 0.3), 180);
  if (B.chance(0.7)) F.npc(hx, dz0 + 1.6, 180, B.chance(0.4) ? 'Talk' : 'Idle');
  return { F, house: { x: wx, z: wz } };
}

// ---------------------------------------------------------------- природа кластерами
// группы деревьев по 3–7 с шагом 1,6–2,5 м; кусты и пни у подножия; между — поляны
export function forestClusters(B, o = {}) {
  const ids = o.trees || (B.zoneId === 'forest' ? ['tree_pine','tree_sugi','tree_sugi','tree_matsu','tree_momiji','tree_dead','tree_birch'] : ['tree_pine','tree_pine','tree_birch','tree_pine']);
  const n = o.clusters ?? Math.round(B.w * B.d / 90);
  const placed = [];
  for (let c = 0, tries = 0; c < n && tries < n * 20; tries++) {
    const cx = B.R(-B.hw + 2, B.hw - 2), cz = B.R(-B.hd + 2, B.hd - 2);
    if (!B.free(cx, cz, 2.5, 2.5, 0)) continue;
    c++;
    const k = B.Ri(o.min ?? 3, o.max ?? 7), main = B.pick(ids);
    for (let i = 0; i < k; i++) {
      const a = B.R(0, PI * 2), r = i ? B.R(1.6, 2.8) : 0;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      if (placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 1.5)) continue;
      const id = B.chance(0.75) ? main : B.pick(ids);
      if (B.put(id, x, z, B.R(0, 6.28), { pad: 0.4, nature: true })) placed.push([x, z]);
    }
    for (let i = 0; i < B.Ri(1, 4); i++) { const a = B.R(0, PI * 2), r = B.R(1, 3.2); B.put(B.pick(o.under || (B.zoneId==='forest'?['fern','fern','azalea','bush','outcrop','rock']:['bush','bush','stump','rock'])), cx + Math.cos(a) * r, cz + Math.sin(a) * r, B.R(0, 6.28), { pad: 0.2, nature: true }); }
  }
  if(B.zoneId==='forest')for(let i=0;i<n*3;i++)B.put(B.pick(['outcrop','fern','azalea']),B.R(-B.hw+2,B.hw-2),B.R(-B.hd+2,B.hd-2),B.R(0,6.28),{nature:true,pad:.2});
  return placed;
}

// ---------------------------------------------------------------- помещения: перегородки и мебель вдоль стен
// проходы от дверей: по какой оси идут полосы (для выбора места перегородок)
export function laneBands(B, half = 1.2) {
  return { z: !!(B.doors[0] || B.doors[2]), x: !!(B.doors[1] || B.doors[3]), half };
}
// стена вдоль оси с дверными проёмами в точках gaps; запоминает точные габариты для расстановщика
export function cutWall(B, along, at, a, b, gaps = [], o = {}) {
  const H = o.h || B.H || 2.7, T = o.t || 0.14, tex = o.tex || B.wallTex, col = o.col ?? 0xffffff, dw = o.dw || 1.15;
  const list = gaps.slice().sort((p, q) => p - q);
  let cur = a;
  const seg = (u0, u1, y0, y1, extra = {}) => {
    if (u1 - u0 < 0.03) return; const c = (u0 + u1) / 2, L = u1 - u0, h = y1 - y0;
    if (along === 'x') B.solidBox(c, y0 + h / 2, at, L, h, T, tex, col, extra); else B.solidBox(at, y0 + h / 2, c, T, h, L, tex, col, extra);
    if (!extra.noCol) (B.wallRects ||= []).push(along === 'x' ? { x0: u0, x1: u1, z0: at - T / 2, z1: at + T / 2 } : { x0: at - T / 2, x1: at + T / 2, z0: u0, z1: u1 });
  };
  for (const g of list) {
    seg(cur, g - dw / 2, 0, H);
    seg(g - dw / 2, g + dw / 2, 2.1, H, { noNav: true, noCol: true });
    for (const k of [-1, 1]) { const tx = along === 'x' ? g + k * (dw / 2 + 0.04) : at, tz = along === 'x' ? at : g + k * (dw / 2 + 0.04); B.solidBox(tx, 1.05, tz, along === 'x' ? 0.08 : T + 0.05, 2.1, along === 'x' ? T + 0.05 : 0.08, 'wood_dark', 0xffffff, { noNav: true, noCol: true }); }
    // перед проёмом с обеих сторон — свободно
    const [rx, rz, rw, rd] = along === 'x' ? [g, at, dw + 0.4, 2.6] : [at, g, 2.6, dw + 0.4];
    B.rect(rx, rz, rw, rd, (k) => { if (!B.occ[k]) B.occ[k] = 2; });
    cur = g + dw / 2;
  }
  seg(cur, b, 0, H);
}
// точная проверка места: внутри прямоугольника, не на проходах (по ядру предмета), не в стенах и не в других предметах
const SOLID = (p) => { const d = p.def; return d.solid !== false && !d.flat && !d.hang && !d.ceil && !p.o.on && !p.o.litter; };
function boxOfProp(p) { const c = Math.abs(Math.cos(p.rot)), s = Math.abs(Math.sin(p.rot)); const w = p.def.w * p.s, d = p.def.d * p.s; const hx = (w * c + d * s) / 2, hz = (w * s + d * c) / 2; return { x0: p.x - hx, x1: p.x + hx, z0: p.z - hz, z1: p.z + hz, y0: p.y, y1: p.y + p.def.h * p.s }; }
const hit = (a, b, pad = 0) => a.x0 < b.x1 - pad && a.x1 > b.x0 + pad && a.z0 < b.z1 - pad && a.z1 > b.z0 + pad;
export function fits(B, rect, x, z, w, d, o = {}) {
  const r = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0: o.y ?? 0, y1: (o.y ?? 0) + (o.h ?? 1) };
  if (rect && (r.x0 < rect.x0 - 0.001 || r.x1 > rect.x1 + 0.001 || r.z0 < rect.z0 - 0.001 || r.z1 > rect.z1 + 0.001)) return false;
  const cw = Math.max(0.05, w - 0.5), cd = Math.max(0.05, d - 0.5);
  if (!B.rect(x, z, cw, cd, (k) => B.occ[k] !== 2)) return false;
  for (const wr of B.wallRects || []) if (hit(r, wr, 0.01)) return false;
  for (const p of B.props) { if (!SOLID(p)) continue; const b = boxOfProp(p); if (hit(r, b, -(o.pad ?? 0.03)) && Math.min(r.y1, b.y1) - Math.max(r.y0, b.y0) > 0.02) return false; }
  return true;
}
// items: [{ id, walls: ['N','E','S','W'], at: 'start'|'end'|'center'|0..1, gap, y, s, turn, island, then(pr) }]
export function furnish(B, rect, items) {
  const out = [];
  for (const it of items) {
    const d = PROPS[it.id]; if (!d) { out.push(null); continue; }
    const fw = d.w * (it.s || 1), fd = d.d * (it.s || 1), gap = it.gap ?? 0.04;
    let done = null;
    if (it.island) {
      // островом: стол посреди комнаты, со стульями вокруг (зона it.clear)
      const cw = fw + (it.clear ?? 1.3), cd = fd + (it.clear ?? 1.3);
      for (let k = 0; k < 160 && !done; k++) {
        const x = snap(rect.x0 + cw / 2 + B.rng() * Math.max(0, rect.x1 - rect.x0 - cw), 0.25), z = snap(rect.z0 + cd / 2 + B.rng() * Math.max(0, rect.z1 - rect.z0 - cd), 0.25);
        const rot = it.rots ? it.rots[Math.floor(B.rng() * it.rots.length)] : 0;
        const [ww, dd] = rot % 180 ? [cd, cw] : [cw, cd];
        if (!fits(B, rect, x, z, ww, dd, { h: d.h })) continue;
        done = B.put(it.id, x, z, rot * PI / 180, { force: true, pf: true, ...(it.o || {}) });
      }
    } else for (const side of it.walls || ['N', 'E', 'S', 'W']) {
      const horiz = side === 'N' || side === 'S';
      const len = horiz ? rect.x1 - rect.x0 : rect.z1 - rect.z0;
      if (fw > len - 0.05) continue;
      const rot = { N: 0, S: PI, E: -HP, W: HP }[side] + (it.turn || 0) * PI / 180;
      const span = len - fw, steps = Math.max(1, Math.round(span / 0.25));
      let order = [...Array(steps + 1).keys()].map((i) => i / steps);
      if (it.at === 'center') order.sort((a, b) => Math.abs(a - 0.5) - Math.abs(b - 0.5));
      else if (it.at === 'end') order.reverse();
      else if (typeof it.at === 'number') order.sort((a, b) => Math.abs(a - it.at) - Math.abs(b - it.at));
      for (const t of order) {
        const u = (horiz ? rect.x0 : rect.z0) + fw / 2 + t * span;
        const x = horiz ? u : side === 'E' ? rect.x1 - fd / 2 - gap : rect.x0 + fd / 2 + gap;
        const z = !horiz ? u : side === 'S' ? rect.z1 - fd / 2 - gap : rect.z0 + fd / 2 + gap;
        const [ww, dd] = horiz ? [fw, fd] : [fd, fw];
        if (!fits(B, rect, x, z, ww, dd, { y: it.y ?? 0, h: d.h * (it.s || 1) })) continue;
        done = B.put(it.id, x, z, rot, { force: true, pf: true, y: it.y ?? 0, s: it.s, ...(it.o || {}) }); break;
      }
      if (done) break;
    }
    if (done && it.then) it.then(done);
    out.push(done);
  }
  return out;
}
// стулья вокруг стола (по длинным сторонам), только там, где помещаются
export function chairsAround(B, table, id = 'chair', n = 4) {
  const d = PROPS[table.id], c = Math.cos(table.rot), s = Math.sin(table.rot);
  const pts = [[-d.w * 0.25, d.d / 2 + 0.33, PI], [d.w * 0.25, d.d / 2 + 0.33, PI], [-d.w * 0.25, -d.d / 2 - 0.33, 0], [d.w * 0.25, -d.d / 2 - 0.33, 0]].slice(0, n);
  for (const [lx, lz, r] of pts) {
    const x = table.x + lx * c + lz * s, z = table.z - lx * s + lz * c;
    const back = ['chair','chair_cushion','office_chair'].includes(id) ? PI : 0;
    if (fits(B, null, x, z, 0.42, 0.42, { h: 0.9 })) B.put(id, x, z, table.rot + r + back, { force: true, pf: true });
  }
}

// стойка с бухлом (автор 2026-12-02): пустой стеллаж bar_shelf, на полках — отдельные бутылки и банки, у каждой своя этикетка.
// В редакторе «Разобрать на части» — каждую можно сдвинуть, убрать или сменить ей картинку. mix — что на полках,
// fill — доля занятых мест, neon — цвет подсветки полок
const RACK = { mix: ['beer_can', 'liquor', 'liquor', 'liquor'], liquor: ['liquor', 'liquor', 'liquor', 'liquor'], beer: ['beer_can', 'beer_can', 'beer_can', 'beer_can'], soda: ['can', 'can', 'can', 'can'] };
const RACK_SET = { liquor: 'liquor', beer_can: 'beer', can: 'can' };
export function barRack(B, x, z, rot = 0, o = {}) {
  const F = frame(B, x, z, rot), rows = RACK[o.mix] || RACK.mix, fill = o.fill ?? 0.85;
  F.put('bar_shelf', 0, 0, 0, { neon: o.neon || B.pick(['pink', 'cyan', 'violet']) });
  for (let i = 0; i < 4; i++) {
    const y = 0.1 + i * 0.5 + 0.018;
    for (let lx = -0.76; ;) {
      // на полке спиртного попадается и банка
      const id = rows[i] === 'liquor' && B.chance(0.15) ? 'beer_can' : rows[i], s = id === 'liquor' ? 0.7 : 0.9, w = PROPS[id].w * s;
      if (lx + w > 0.78) break;
      if (B.chance(fill)) F.put(id, lx + w / 2, B.R(-0.04, 0.04), 0, { on: true, y, s, pic: picOf({}, RACK_SET[id], () => B.R(0, 0.9999)) });
      lx += w + 0.025;
    }
  }
}
