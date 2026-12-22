// Свои модели и вывески-жетоны. Хранятся как шаблоны «зоны» model: data/rooms/model/<имя>.json —
// так сервер разработки сохраняет их без изменений (как свои префабы). Внутри: части (геометрия в base64),
// текстуры (PNG до 256 px, data URL), размер. Игра и редактор строят их одним кодом (modelItem).
//   kind: 'model', src: 'glb' | 'obj' | 'token', size: [w, h, d], parts: [{ p, n, uv, c, i, col, tex, alpha, basic, dbl }],
//   textures: [dataURL], token: { img, h, thick, thr, res, edge, back, glow, flat } — исходник жетона для пересборки
import * as THREE from 'three';
import { patchMaterial } from './ps1.js';
const FINE_MAT = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

// ---------------------------------------------------------------- base64 ⇄ массивы
export function b64of(arr) {
  const u8 = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength); let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
const bytes = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
const f32 = (s) => new Float32Array(bytes(s)), u32 = (s) => new Uint32Array(bytes(s));

// ---------------------------------------------------------------- сборка (игра и редактор)
const geoCache = new WeakMap(), matCache = new WeakMap(), texCache = new Map();
function texOf(url) {
  if (texCache.has(url)) return texCache.get(url);
  const t = new THREE.TextureLoader().load(url);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(url, t); return t;
}
// текстуры модели уже загружены (для миниатюр редактора)
export const modelReady = (doc) => (doc.textures || []).every((u) => { const t = texOf(u); return t.image && t.image.complete !== false && (t.image.width || 0) > 0; });
function geosOf(doc) {
  let G = geoCache.get(doc); if (G) return G;
  G = (doc.parts || []).map((P) => {
    const g = new THREE.BufferGeometry(), p = f32(P.p), n = p.length / 3;
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(P.uv ? f32(P.uv) : new Float32Array(n * 2), 2));
    if (P.c) g.setAttribute('color', new THREE.BufferAttribute(f32(P.c), 3));
    if (P.i) g.setIndex(new THREE.BufferAttribute(u32(P.i), 1));
    if (P.n) g.setAttribute('normal', new THREE.BufferAttribute(f32(P.n), 3)); else g.computeVertexNormals();
    return g;
  });
  geoCache.set(doc, G); return G;
}
function matsOf(doc) {
  let M = matCache.get(doc); if (M) return M;
  M = (doc.parts || []).map((P) => {
    const o = { color: new THREE.Color(P.col || '#ffffff') };
    const url = P.tex >= 0 ? (doc.textures || [])[P.tex] : null; if (url) o.map = texOf(url);
    if (P.alpha) o.alphaTest = 0.5;
    if (P.dbl) o.side = THREE.DoubleSide;
    if (P.c) o.vertexColors = true;
    const m = patchMaterial(P.basic ? new THREE.MeshBasicMaterial(o) : new THREE.MeshLambertMaterial(o));
    m.userData.umodel = true; return m;
  });
  matCache.set(doc, M); return M;
}
// поставить модель doc в комнату: статика (сливается с комнатой), невидимый коллайдер по габариту
export function modelItem(B, it, doc, X, Z, rad, Y0 = 0) {
  const s = +it.s > 0 ? +it.s : 1, y = (it.y || 0) + Y0, G = geosOf(doc), M = matsOf(doc);
  B._recOff = (B._recOff || 0) + 1;   // в запись комнаты — элементом «model», а не россыпью треугольников
  try {
    // fine — треугольники модели в мире для точной проверки пуль (не в сцене, только для луча)
    const fine = new THREE.Group();
    G.forEach((g0, i) => { const g = g0.clone(); if (s !== 1) g.scale(s, s, s); g.rotateY(rad); g.translate(X, y, Z); B.addStatic(g, M[i]); fine.add(new THREE.Mesh(g, FINE_MAT)); });
    if (it.solid !== false) { const [w, h, d] = (doc.size || [1, 1, 1]).map((v) => v * s); if (w > 0.05 && h > 0.05 && d > 0.05) B.solidBox(X, y + h / 2, Z, w, h, d, null, 0xffffff, { hide: true, ry: rad, fine }); }
  } finally { B._recOff--; }
}

// ---------------------------------------------------------------- приведение: по центру, на полу, нужной высоты
function bboxOf(parts) {
  const bb = new THREE.Box3();
  for (const P of parts) { const p = P._p; for (let i = 0; i < p.length; i += 3) bb.expandByPoint(new THREE.Vector3(p[i], p[i + 1], p[i + 2])); }
  return bb;
}
// parts: [{ _p, _n, _uv, _c, _i (Float32/Uint32), col, tex, alpha, basic, dbl }] → упакованная модель
export function packModel(parts, textures, o = {}) {
  const bb = bboxOf(parts), sz = bb.getSize(new THREE.Vector3());
  const k = o.height > 0 && sz.y > 1e-6 ? o.height / sz.y : 1, cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2, y0 = o.keepY ? 0 : bb.min.y;
  const out = parts.map((P) => {
    const p = new Float32Array(P._p.length);
    for (let i = 0; i < p.length; i += 3) { p[i] = (P._p[i] - cx) * k; p[i + 1] = (P._p[i + 1] - y0) * k; p[i + 2] = (P._p[i + 2] - cz) * k; }
    const e = { p: b64of(p), col: P.col || '#ffffff', tex: P.tex ?? -1 };
    if (P._n) e.n = b64of(P._n); if (P._uv) e.uv = b64of(P._uv); if (P._c) e.c = b64of(P._c); if (P._i) e.i = b64of(P._i);
    if (P.alpha) e.alpha = true; if (P.basic) e.basic = true; if (P.dbl) e.dbl = true;
    return e;
  });
  const r3 = (v) => Math.round(v * 1000) / 1000;
  return { parts: out, textures, size: [r3(sz.x * k), r3(sz.y * k), r3(sz.z * k)], tris: parts.reduce((s, P) => s + (P._i ? P._i.length : P._p.length / 3) / 3, 0) };
}

// ---------------------------------------------------------------- текстуры: PNG не больше max px (PS1)
export function imgURL(img, max = 256) {
  const w = img.width || img.naturalWidth, h = img.height || img.naturalHeight, k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d'); g.imageSmoothingEnabled = k < 1; g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}
export const loadImage = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
const fileURL = (f) => URL.createObjectURL(f);

// ---------------------------------------------------------------- импорт GLB / GLTF (с внешними файлами — выбрать все сразу)
export async function partsFromGLTF(files) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const main = files.find((f) => /\.(glb|gltf)$/i.test(f.name)); if (!main) throw new Error('нет файла .glb или .gltf');
  const urls = new Map(files.map((f) => [f.name.toLowerCase(), fileURL(f)]));
  const mgr = new THREE.LoadingManager(); mgr.setURLModifier((u) => { const b = decodeURIComponent(u.split(/[\\/]/).pop()).toLowerCase(); return urls.get(b) || u; });
  const gltf = await new GLTFLoader(mgr).loadAsync(urls.get(main.name.toLowerCase()));
  const root = gltf.scene; root.updateMatrixWorld(true);
  const parts = [], textures = [], texIdx = new Map();
  const texFor = (map) => { if (!map || !map.image) return -1; if (texIdx.has(map.image)) return texIdx.get(map.image); const i = textures.length; textures.push(imgURL(map.image)); texIdx.set(map.image, i); return i; };
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    let g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const groups = g.groups && g.groups.length && mats.length > 1 ? g.groups : [{ start: 0, count: g.index ? g.index.count : g.attributes.position.count, materialIndex: 0 }];
    const ng = g.index ? g.toNonIndexed() : g;   // части без индексов: группы режутся по вершинам
    for (const gr of groups) {
      const m = mats[gr.materialIndex] || mats[0] || {}, a = gr.start, n = gr.count;
      const sl = (attr, sz) => (attr ? Float32Array.from({ length: n * sz }, (_, k) => { const v = attr.array[(a * sz + k)]; return attr.normalized ? v / (attr.array instanceof Uint8Array ? 255 : 65535) : v; }) : null);
      const P = { _p: sl(ng.attributes.position, 3), _n: sl(ng.attributes.normal, 3), _uv: sl(ng.attributes.uv, 2), _c: sl(ng.attributes.color && ng.attributes.color.itemSize === 3 ? ng.attributes.color : null, 3) };
      if (!P._p || !P._p.length) continue;
      if (P._uv) for (let k = 1; k < P._uv.length; k += 2) P._uv[k] = 1 - P._uv[k];   // в glTF текстуры не перевёрнуты, у нас — перевёрнуты
      P.col = '#' + (m.color ? m.color.getHexString() : 'ffffff'); P.tex = texFor(m.map);
      if (m.alphaTest > 0 || m.transparent) P.alpha = true; if (m.side === THREE.DoubleSide) P.dbl = true;
      parts.push(P);
    }
  });
  for (const u of urls.values()) URL.revokeObjectURL(u);
  if (!parts.length) throw new Error('в файле нет сеток');
  return { parts, textures };
}
// ---------------------------------------------------------------- импорт OBJ (+ одна картинка-текстура на всю модель)
export async function partsFromOBJ(files) {
  const f = files.find((q) => /\.obj$/i.test(q.name)); const text = await f.text();
  const v = [], vt = [], vn = [], P = [], U = [], Nn = []; let hasU = false, hasN = false;
  const ix = (s, n) => { const i = parseInt(s, 10); return i < 0 ? n + i : i - 1; };
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim().split(/\s+/), k = t[0];
    if (k === 'v') v.push([+t[1], +t[2], +t[3]]); else if (k === 'vt') vt.push([+t[1], +t[2]]); else if (k === 'vn') vn.push([+t[1], +t[2], +t[3]]);
    else if (k === 'f') {
      const q = t.slice(1).map((s) => s.split('/'));
      for (let i = 1; i + 1 < q.length; i++) for (const c of [q[0], q[i], q[i + 1]]) {
        const a = v[ix(c[0], v.length)]; if (!a) continue; P.push(a[0], a[1], a[2]);
        const u = c[1] ? vt[ix(c[1], vt.length)] : null; U.push(u ? u[0] : 0, u ? u[1] : 0); if (u) hasU = true;
        const n = c[2] ? vn[ix(c[2], vn.length)] : null; Nn.push(n ? n[0] : 0, n ? n[1] : 0, n ? n[2] : 0); if (n) hasN = true;
      }
    }
  }
  if (!P.length) throw new Error('в OBJ нет граней');
  const img = files.find((q) => /\.(png|jpe?g|webp)$/i.test(q.name));
  const textures = []; if (img) textures.push(imgURL(await loadImage(fileURL(img))));
  return { parts: [{ _p: Float32Array.from(P), _uv: hasU ? Float32Array.from(U) : null, _n: hasN ? Float32Array.from(Nn) : null, col: '#ffffff', tex: textures.length ? 0 : -1 }], textures };
}

// ---------------------------------------------------------------- PNG → жетон (как в Tabletop Simulator)
// Контур — по прозрачности картинки (marching squares по уменьшенной сетке, затем упрощение),
// выдавливается на толщину. Спереди картинка, сзади — картинка (читается), зеркально или цвет торца, торец — цвет.
export const TOKEN_DEF = { h: 1, thick: 0.04, thr: 128, res: 96, edge: '', back: 'same', glow: false, flat: false };
export function tokenContours(img, o = {}) {
  o = { ...TOKEN_DEF, ...o };
  const iw = img.width || img.naturalWidth, ih = img.height || img.naturalHeight;
  const R = Math.max(8, Math.min(256, o.res | 0)), cs = Math.max(iw, ih) / R, gw = Math.max(1, Math.ceil(iw / cs)), gh = Math.max(1, Math.ceil(ih / cs));
  const c = document.createElement('canvas'); c.width = gw; c.height = gh; const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.drawImage(img, 0, 0, gw, gh);
  const A = g.getImageData(0, 0, gw, gh).data;
  // поле с нулевой рамкой: точки — центры клеток
  const W = gw + 2, H = gh + 2, F = new Float32Array(W * H);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) F[(i + 1) + (j + 1) * W] = A[(i + j * gw) * 4 + 3];
  const thr = o.thr, ins = (v) => v >= thr;
  const pt = new Map();   // точка на ребре сетки (интерполяция по порогу), в пикселях картинки (y вниз)
  const P = (id, i0, j0, i1, j1) => {
    if (pt.has(id)) return id;
    const a = F[i0 + j0 * W], b = F[i1 + j1 * W], t = Math.abs(b - a) < 1e-6 ? 0.5 : Math.min(1, Math.max(0, (thr - a) / (b - a)));
    const gx = i0 + (i1 - i0) * t, gy = j0 + (j1 - j0) * t;
    pt.set(id, [(gx - 0.5) * cs, (gy - 0.5) * cs]); return id;
  };
  const segs = [];
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const a = F[i + j * W], b = F[i + 1 + j * W], cc = F[i + 1 + (j + 1) * W], d = F[i + (j + 1) * W];
    const k = (ins(a) ? 8 : 0) | (ins(b) ? 4 : 0) | (ins(cc) ? 2 : 0) | (ins(d) ? 1 : 0);
    if (k === 0 || k === 15) continue;
    const T = () => P(`h${i},${j}`, i, j, i + 1, j), Bm = () => P(`h${i},${j + 1}`, i, j + 1, i + 1, j + 1);
    const L = () => P(`v${i},${j}`, i, j, i, j + 1), Rr = () => P(`v${i + 1},${j}`, i + 1, j, i + 1, j + 1);
    const mid = ins((a + b + cc + d) / 4);
    const S = { 1: [[L, Bm]], 2: [[Bm, Rr]], 3: [[L, Rr]], 4: [[T, Rr]], 5: mid ? [[T, L], [Rr, Bm]] : [[T, Rr], [L, Bm]], 6: [[T, Bm]], 7: [[T, L]], 8: [[T, L]], 9: [[T, Bm]], 10: mid ? [[T, Rr], [L, Bm]] : [[T, L], [Rr, Bm]], 11: [[T, Rr]], 12: [[L, Rr]], 13: [[Rr, Bm]], 14: [[L, Bm]] }[k];
    for (const [p, q] of S) segs.push([p(), q()]);
  }
  // сшить отрезки в замкнутые контуры
  const adj = new Map(); segs.forEach((s, n) => { for (const e of s) (adj.get(e) || adj.set(e, []).get(e)).push(n); });
  const used = new Uint8Array(segs.length), loops = [];
  for (let s0 = 0; s0 < segs.length; s0++) {
    if (used[s0]) continue; used[s0] = 1;
    const loop = [segs[s0][0]]; let cur = segs[s0][1];
    for (let guard = 0; guard < segs.length + 2; guard++) {
      if (cur === loop[0]) break; loop.push(cur);
      const nx = (adj.get(cur) || []).find((q) => !used[q]); if (nx === undefined) break;
      used[nx] = 1; cur = segs[nx][0] === cur ? segs[nx][1] : segs[nx][0];
    }
    if (loop.length >= 3) loops.push(loop.map((id) => pt.get(id)));
  }
  // упростить (Рамер — Дуглас — Пекер, замкнуто) и убрать крошки
  const eps = cs * 0.45, minA = (cs * 1.5) ** 2;
  const rdp = (pts) => { if (pts.length < 3) return pts; let md = 0, mi = 0; const [a, b] = [pts[0], pts[pts.length - 1]], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    for (let i = 1; i < pts.length - 1; i++) { const d = Math.abs((pts[i][0] - a[0]) * dy - (pts[i][1] - a[1]) * dx) / L; if (d > md) { md = d; mi = i; } }
    return md > eps ? [...rdp(pts.slice(0, mi + 1)).slice(0, -1), ...rdp(pts.slice(mi))] : [a, b]; };
  const area = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return s / 2; };
  const out = [];
  for (const L0 of loops) {
    // замкнутый: режем в самой дальней от первой точке и упрощаем две половины
    let far = 0, fd = -1; for (let i = 0; i < L0.length; i++) { const d = Math.hypot(L0[i][0] - L0[0][0], L0[i][1] - L0[0][1]); if (d > fd) { fd = d; far = i; } }
    const s = [...rdp(L0.slice(0, far + 1)).slice(0, -1), ...rdp([...L0.slice(far), L0[0]]).slice(0, -1)];
    if (s.length >= 3 && Math.abs(area(s)) >= minA) out.push(s);
  }
  return { loops: out, iw, ih, cs };
}
const inPoly = (x, y, p) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; } return r; };
export function tokenParts(img, o = {}) {
  o = { ...TOKEN_DEF, ...o };
  const { loops, iw, ih } = tokenContours(img, o);
  if (!loops.length) throw new Error('на картинке нет непрозрачной части (проверьте порог)');
  const k = o.h / ih, Wm = iw * k, Hm = o.h, T = Math.max(0.002, o.thick);
  // в метрах, y вверх; вложенность: чётная глубина — наружный контур, нечётная — дыра
  const L = loops.map((p) => p.map(([x, y]) => [(x - iw / 2) * k, (ih - y) * k]));
  const ar = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return s / 2; };
  const order = L.map((p, i) => i).sort((a, b) => Math.abs(ar(L[b])) - Math.abs(ar(L[a])));
  const depth = new Map(), parent = new Map();
  for (const i of order) { let d = 0, par = -1; for (const j of order) { if (j === i || Math.abs(ar(L[j])) <= Math.abs(ar(L[i]))) continue; if (inPoly(L[i][0][0], L[i][0][1], L[j])) { d++; if (par < 0 || Math.abs(ar(L[j])) < Math.abs(ar(L[par]))) par = j; } } depth.set(i, d); parent.set(i, par); }
  const shapes = new Map();
  for (const i of order) if (depth.get(i) % 2 === 0) { const p = ar(L[i]) < 0 ? L[i].slice().reverse() : L[i]; shapes.set(i, new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y)))); }
  for (const i of order) if (depth.get(i) % 2 === 1) { const S = shapes.get(parent.get(i)); if (!S) continue; const p = ar(L[i]) > 0 ? L[i].slice().reverse() : L[i]; S.holes.push(new THREE.Path(p.map(([x, y]) => new THREE.Vector2(x, y)))); }
  let geo = new THREE.ExtrudeGeometry([...shapes.values()], { depth: T, bevelEnabled: false, curveSegments: 1, steps: 1 });
  geo.translate(0, 0, -T / 2); if (geo.index) geo = geo.toNonIndexed();
  const pos = geo.attributes.position.array, groups = geo.groups.length ? geo.groups : [{ start: 0, count: pos.length / 3, materialIndex: 0 }];
  const F = [], Bk = [], S = [];
  for (const gr of groups) for (let v = gr.start; v < gr.start + gr.count; v += 3) {
    const tri = [0, 1, 2].map((q) => [pos[(v + q) * 3], pos[(v + q) * 3 + 1], pos[(v + q) * 3 + 2]]);
    if (gr.materialIndex === 0) (tri[0][2] > 0 ? F : Bk).push(...tri.flat()); else S.push(...tri.flat());
  }
  // цвет торца: средний цвет непрозрачной части, темнее
  let edge = o.edge;
  if (!edge) { const c = document.createElement('canvas'); c.width = 32; c.height = 32; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 32, 32); const d = g.getImageData(0, 0, 32, 32).data; let r = 0, gg = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= o.thr) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; } const f = (v) => Math.round((n ? v / n : 120) * 0.6).toString(16).padStart(2, '0'); edge = '#' + f(r) + f(gg) + f(b); }
  const cap = (arr, back) => {
    const p = Float32Array.from(arr), uv = new Float32Array(p.length / 3 * 2), n = new Float32Array(p.length);
    for (let i = 0, j = 0; i < p.length; i += 3, j += 2) { const u = (p[i] + Wm / 2) / Wm; uv[j] = back && o.back === 'same' ? 1 - u : u; uv[j + 1] = p[i + 1] / Hm; n[i + 2] = back ? -1 : 1; }
    return { _p: p, _uv: uv, _n: n };
  };
  const parts = [{ ...cap(F, false), col: '#ffffff', tex: 0, alpha: true, basic: !!o.glow }];
  if (o.back === 'edge') { const b = cap(Bk, true); parts.push({ _p: b._p, _n: b._n, col: edge, tex: -1, basic: !!o.glow }); }
  else parts.push({ ...cap(Bk, true), col: '#ffffff', tex: 0, alpha: true, basic: !!o.glow });
  if (S.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(S, 3)); g.computeVertexNormals(); parts.push({ _p: Float32Array.from(S), _n: Float32Array.from(g.attributes.normal.array), col: edge, tex: -1, basic: !!o.glow }); }
  // лёжа: картинкой вверх, на полу
  // поворот на −90° вокруг X: лицо (+z) смотрит вверх, верх картинки — на север (читается с юга)
  if (o.flat) for (const P of parts) {
    const rot = (a, n) => { for (let i = 0; i < a.length; i += 3) { const y = a[i + 1], z = a[i + 2]; a[i + 1] = z + (n ? 0 : T / 2); a[i + 2] = -y + (n ? 0 : Hm / 2); } };
    rot(P._p, false); if (P._n) rot(P._n, true);
  }
  return { parts, textures: [imgURL(img, 256)], edge, tris: parts.reduce((s, P) => s + P._p.length / 9, 0), loops: loops.length };
}
