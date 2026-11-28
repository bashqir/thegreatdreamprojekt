// Конструктор зданий (режим «Стройка» в редакторе): комнаты прямоугольниками по этажам, стены — сами по границам
// комнат (снаружи — фасад, между комнатами — перегородка, у каждой стороны своя отделка), двери и окна на стенах,
// лестницы между этажами, крыша. Одна сборка для игры и редактора. Всё — в системе здания (x, z от его центра).
//   b = { floors: [{ h, rooms: [{ x0, z0, x1, z1, floor, wall, ceil, light }] }],
//         ops: [{ f, ax: 'x'|'z', at, c, w, kind: 'door'|'double'|'arch'|'window'|'wide'|'pano', ...настройки (opSpec) }],
//         stairs: [{ f, x, z, dir, w }], ext: { wall, trim, base, baseH }, roof: { type: 'flat'|'gable'|'hip'|'none', tex, pitch } }
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat } from './ps1.js';
import { frame } from './prefabs.js';

export const BG = 0.5, SLAB = 0.25;
export const OP_KINDS = {
  door: { nm: 'Дверь', w: 1.0, b: 0, t: 2.1, leaf: true }, double: { nm: 'Двойная дверь', w: 2.0, b: 0, t: 2.2, leaf: true },
  arch: { nm: 'Арка', w: 1.5, b: 0, t: 2.4 }, window: { nm: 'Окно', w: 1.0, b: 0.9, t: 2.0, glass: true },
  wide: { nm: 'Широкое окно', w: 2.0, b: 0.9, t: 2.0, glass: true }, pano: { nm: 'Витрина', w: 3.0, b: 0.35, t: 2.5, glass: true },
};
// настройки проёма (что не задано — по виду): w — ширина, b — низ, t — верх (от пола этажа);
// двери: leaves 0|1|2, state 'open'|'ajar'|'closed', hinge 'l'|'r', swing 'in'|'out', leafTex;
// окна: glass, mull 'none'|'v'|'cross'|'h'|'grid', state 'closed'|'open' (створки распахнуты внутрь); trim — наличник
export const opSpec = (o, h = 2.8) => {
  const K = OP_KINDS[o.kind] || OP_KINDS.door, win = !!K.glass, bot = Math.max(0, o.b ?? K.b), top = Math.max(bot + 0.4, Math.min(o.t ?? K.t, h - 0.05));
  return { K, win, w: o.w || K.w, bot, top, leaves: win ? 0 : (o.leaves ?? (K.leaf ? (o.kind === 'double' ? 2 : 1) : 0)), state: o.state || (win ? 'closed' : 'open'),
    hinge: o.hinge || 'l', swing: o.swing || 'in', glass: win && o.glass !== false, mull: o.mull || 'none', trim: o.trim !== false, leafTex: o.leafTex || 'wood_dark' };
};
export const opW = (o) => o.w || (OP_KINDS[o.kind] || OP_KINDS.door).w;
export const newBuilding = () => ({ v: 1, floors: [{ h: 2.8, rooms: [] }], ops: [], stairs: [], ext: { wall: 'brick', trim: 'wood_dark', base: 'concrete', baseH: 0.3 }, roof: { type: 'gable', tex: 'metal_dark', pitch: 0.55 } });
// высота пола этажа f (над землёй)
export const floorY = (b, f) => { let y = b.ext?.baseH ?? 0.3; for (let k = 0; k < f; k++) y += (b.floors[k]?.h ?? 2.8) + SLAB; return y; };
// параметры лестницы: число ступеней, подъём, длина марша
export function stairDims(b, s) { const rise = floorY(b, s.f + 1) - floorY(b, s.f), n = Math.max(2, Math.ceil(rise / 0.2)); return { rise, n, sh: rise / n, tread: 0.28, L: n * 0.28, w: s.w || 1.0 }; }
// прямоугольник лестницы: (u — вверх по маршу, v — поперёк) → локальные x, z
export const stairPt = (s, u, v) => [[s.x + v, s.z - u], [s.x + u, s.z + v], [s.x - v, s.z + u], [s.x - u, s.z - v]][s.dir & 3];

// сетка этажа: владелец клетки — последняя комната, накрывающая её центр
export function floorGrid(b, f) {
  const R = (b.floors[f] && b.floors[f].rooms) || []; if (!R.length) return null;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const r of R) { x0 = Math.min(x0, r.x0, r.x1); x1 = Math.max(x1, r.x0, r.x1); z0 = Math.min(z0, r.z0, r.z1); z1 = Math.max(z1, r.z0, r.z1); }
  const gx = Math.round((x1 - x0) / BG), gz = Math.round((z1 - z0) / BG), own = new Int16Array(gx * gz).fill(-1);
  R.forEach((r, k) => { const a = Math.min(r.x0, r.x1), bb = Math.max(r.x0, r.x1), c = Math.min(r.z0, r.z1), d = Math.max(r.z0, r.z1);
    for (let j = 0; j < gz; j++) { const cz = z0 + (j + 0.5) * BG; if (cz < c || cz > d) continue; for (let i = 0; i < gx; i++) { const cx = x0 + (i + 0.5) * BG; if (cx >= a && cx <= bb) own[i + j * gx] = k; } } });
  return { x0, z0, gx, gz, own, at: (i, j) => (i < 0 || j < 0 || i >= gx || j >= gz ? -1 : own[i + j * gx]), rooms: R };
}
// владелец клетки по локальной точке (для щелчков в редакторе)
export function roomAt(b, f, x, z) { const g = floorGrid(b, f); if (!g) return -1; return g.at(Math.floor((x - g.x0) / BG), Math.floor((z - g.z0) / BG)); }
// стены этажа: отрезки по линиям сетки между клетками разных владельцев (a — со стороны «минус», b — «плюс»)
export function floorWalls(b, f) {
  const g = floorGrid(b, f); if (!g) return [];
  const out = [];
  for (let i = 0; i <= g.gx; i++) { let cur = null; for (let j = 0; j <= g.gz; j++) { const a = j < g.gz ? g.at(i - 1, j) : -2, bb = j < g.gz ? g.at(i, j) : -2, ok = j < g.gz && a !== bb;
    if (cur && (!ok || cur.a !== a || cur.b !== bb)) { out.push(cur); cur = null; } if (ok && !cur) cur = { ax: 'z', at: g.x0 + i * BG, u0: g.z0 + j * BG, u1: 0, a, b: bb }; if (cur) cur.u1 = g.z0 + (j + 1) * BG; } }
  for (let j = 0; j <= g.gz; j++) { let cur = null; for (let i = 0; i <= g.gx; i++) { const a = i < g.gx ? g.at(i, j - 1) : -2, bb = i < g.gx ? g.at(i, j) : -2, ok = i < g.gx && a !== bb;
    if (cur && (!ok || cur.a !== a || cur.b !== bb)) { out.push(cur); cur = null; } if (ok && !cur) cur = { ax: 'x', at: g.z0 + j * BG, u0: g.x0 + i * BG, u1: 0, a, b: bb }; if (cur) cur.u1 = g.x0 + (i + 1) * BG; } }
  return out;
}
// ближайшая стена к точке (для дверей и окон): { ax, at, c } — c прилипает к сетке, wall — отрезок
export function wallNear(b, f, x, z, maxD = 0.6) {
  let best = null, bd = maxD;
  for (const w of floorWalls(b, f)) {
    const [u, v] = w.ax === 'x' ? [x, z] : [z, x]; if (u < w.u0 - 0.2 || u > w.u1 + 0.2) continue;
    const d = Math.abs(v - w.at); if (d < bd) { bd = d; best = { ax: w.ax, at: w.at, c: Math.round(Math.max(w.u0, Math.min(w.u1, u)) / BG) * BG, wall: w }; }
  }
  return best;
}

// ---------------------------------------------------------------- сборка
function boxG(w, h, d, tile = 2, y0 = 0) {   // y0 — высота низа над полом этажа: узор от пола
  // грани нарезаны на куски ~1,5 м: на длинных треугольниках аффинная текстура PS1 «плывёт»
  const sg = (v) => Math.max(1, Math.min(32, Math.round(v / 1.5)));
  const g = new THREE.BoxGeometry(w, h, d, sg(w), sg(h), sg(d)), uv = g.attributes.uv, pos = g.attributes.position, nrm = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) { const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i)), x = pos.getX(i) + w / 2, y = pos.getY(i) + h / 2 + y0, z = pos.getZ(i) + d / 2; if (nx > 0.5) uv.setXY(i, z / tile, y / tile); else if (ny > 0.5) uv.setXY(i, x / tile, z / tile); else uv.setXY(i, x / tile, y / tile); }
  return g;
}
const quadG = (w, d, y, tile = 2, down = false) => { const g = new THREE.PlaneGeometry(w, d); g.rotateX(down ? Math.PI / 2 : -Math.PI / 2); g.translate(0, y, 0); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tile, uv.getY(i) * d / tile); return g; };
// прямоугольники маски (жадно)
function rectsOf(gx, gz, M) {
  const done = new Uint8Array(gx * gz), out = [];
  for (let j = 0; j < gz; j++) for (let i = 0; i < gx; i++) {
    const k = i + j * gx; if (!M[k] || done[k]) continue;
    let i1 = i; while (i1 + 1 < gx && M[i1 + 1 + j * gx] && !done[i1 + 1 + j * gx]) i1++;
    let j1 = j; for (;;) { if (j1 + 1 >= gz) break; let ok = true; for (let ii = i; ii <= i1; ii++) if (!M[ii + (j1 + 1) * gx] || done[ii + (j1 + 1) * gx]) { ok = false; break; } if (!ok) break; j1++; }
    for (let jj = j; jj <= j1; jj++) for (let ii = i; ii <= i1; ii++) done[ii + jj * gx] = 1;
    out.push([i, j, i1 + 1, j1 + 1]);
  }
  return out;
}
// view (редактор): { floor — строим этажи до этого включительно, cut — стены текущего этажа низкие, noRoof }
export function buildBuilding(B, it, X, Z, R, Y0 = 0, view = null) {
  const b = it.b || newBuilding(), F = frame(B, X, Z, R, Y0), ext = b.ext || {}, nF = b.floors.length;
  const topF = view && view.floor != null ? Math.min(nF - 1, view.floor) : nF - 1;
  const groups = new Map();   // этаж f ≥ 1 и крыша — отдельными сетками: прячутся, когда игрок ниже (как крыши домов)
  const grp = (key, y) => { if (!groups.has(key)) groups.set(key, { y, parts: new Map() }); return groups.get(key); };
  // деталь: на первом этаже — обычная статика и коллайдеры; выше — в свою группу + коллайдер
  const put = (f, lx, y, lz, w, h, d, tex, col = 0xffffff, o = {}) => {
    if (w <= 0.005 || h <= 0.005 || d <= 0.005) return;
    if (f === 0 && !o.group) { F.box(lx, y, lz, w, h, d, tex, col, { noNav: !!o.noNav, noCol: !!o.noCol, hide: !!o.hide, tile: o.tile || 2 }); return; }
    if (!o.hide) addG(o.group || 'f' + f, o.gy ?? floorY(b, f), tex, col, (() => { const g = boxG(w, h, d, o.tile || 2, y - h / 2 - floorY(b, f) + floorY(b, 0)); g.translate(lx, y, lz); return g; })(), o.basic);
    if (!o.noCol) { const [px, pz] = F.pt(lx, lz), [ww, dd] = F.dims(w, d); B.colliders.push([px, y + F.y, pz, ww / 2, h / 2, dd / 2]); }
  };
  // ground — покрытие пола: без дрожания вершин PS1 (иначе мерцает с перекрытием)
  const addG = (key, y, tex, col, g, basic = false, ground = false) => { const G = grp(key, y), k = (tex || '') + '|' + col + '|' + (basic ? 1 : 0) + (ground ? 'g' : ''); if (!G.parts.has(k)) G.parts.set(k, { tex, col, basic, ground, gs: [] }); G.parts.get(k).gs.push(F.tr(g)); };
  const geo = (f, g, tex, col = 0xffffff, o = {}) => { if (f === 0 && !o.group) B.addStatic(F.tr(g), mat(tex, col, o.basic ? { basic: true } : o.ground ? { side: 'double', ground: true } : { side: 'double' })); else addG(o.group || 'f' + f, o.gy ?? floorY(b, f), tex, col, g, o.basic, o.ground); };
  let lights = 0;
  for (let f = 0; f <= topF; f++) {
    const G0 = floorGrid(b, f); if (!G0) continue;
    const Fl = b.floors[f], h = Fl.h ?? 2.8, Y = floorY(b, f), cut = view && view.cut && f === topF;
    // дыры в перекрытии над лестницами снизу
    const hole = new Uint8Array(G0.gx * G0.gz);
    for (const s of b.stairs || []) { if (s.f !== f - 1) continue; const D = stairDims(b, s), [ax, az] = stairPt(s, -D.L / 2 - 0.2, -D.w / 2), [bx, bz] = stairPt(s, D.L / 2, D.w / 2);
      for (let j = 0; j < G0.gz; j++) for (let i = 0; i < G0.gx; i++) { const cx = G0.x0 + (i + 0.5) * BG, cz = G0.z0 + (j + 0.5) * BG; if (cx > Math.min(ax, bx) && cx < Math.max(ax, bx) && cz > Math.min(az, bz) && cz < Math.max(az, bz)) hole[i + j * G0.gx] = 1; } }
    // пол: фундамент или перекрытие, сверху — покрытие комнаты
    const any = new Uint8Array(G0.gx * G0.gz); for (let k = 0; k < any.length; k++) any[k] = G0.own[k] >= 0 && !hole[k] ? 1 : 0;
    for (const [i0, j0, i1, j1] of rectsOf(G0.gx, G0.gz, any)) {
      const w = (i1 - i0) * BG, d = (j1 - j0) * BG, cx = G0.x0 + (i0 + i1) / 2 * BG, cz = G0.z0 + (j0 + j1) / 2 * BG;
      // видимый верх фундамента и перекрытия — на 3 см ниже покрытия (не мерцают с ним), преграда — по уровню пола
      const D = 0.03;
      if (f === 0) { put(0, cx, (Y - D) / 2, cz, w + 0.1, Y - D, d + 0.1, ext.base || 'concrete', 0x8a8478, { noNav: true, noCol: true }); put(0, cx, Y / 2, cz, w + 0.1, Y, d + 0.1, null, 0xffffff, { noNav: true, hide: true }); }
      else { put(f, cx, Y - (SLAB + D) / 2, cz, w, SLAB - D, d, 'plaster', 0xb8b4aa, { noCol: true }); put(f, cx, Y - SLAB / 2, cz, w, SLAB, d, null, 0xffffff, { hide: true }); }
    }
    G0.rooms.forEach((r, k) => { const M = new Uint8Array(G0.gx * G0.gz); for (let q = 0; q < M.length; q++) M[q] = G0.own[q] === k && !hole[q] ? 1 : 0;
      for (const [i0, j0, i1, j1] of rectsOf(G0.gx, G0.gz, M)) { const w = (i1 - i0) * BG, d = (j1 - j0) * BG; const g = quadG(w, d, Y + 0.004, 1.4); g.translate(G0.x0 + (i0 + i1) / 2 * BG, 0, G0.z0 + (j0 + j1) / 2 * BG); geo(f, g, r.floor || 'parquet', 0xffffff, { ground: true }); }
      // свет в комнате
      if (r.light !== false && lights < 8) { const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2; F.light(cx, cz, { y: Y + h - 0.3, col: 0xfff0d0, i: 1.2, d: 7 }); lights++; }
    });
    // стены
    const walls = floorWalls(b, f), ops = (b.ops || []).filter((o) => o.f === f);
    const keyOf = (w) => w.ax + ':' + w.at.toFixed(2);
    const byLine = new Map(); for (const w of walls) { const k = keyOf(w); (byLine.get(k) || byLine.set(k, []).get(k)).push(w); }
    for (const w of walls) {
      const outer = w.a < 0 || w.b < 0, T = outer ? 0.22 : 0.12, above = f < nF - 1 && !!floorGrid(b, f + 1);
      const H = cut ? Math.min(h, 0.9) : h + (outer && above ? SLAB : 0);
      const texOf = (o) => (o >= 0 ? G0.rooms[o].wall || 'plaster' : ext.wall || 'brick');
      // стыки: стена идёт строго по своему отрезку (до осей соседних стен — там она утоплена в их толще).
      // Наружный зуб угла «Г» закрывает только стена вдоль x — своей половиной с внешней стороны угла:
      // так куски не перекрываются и нет совпадающих граней (раньше перегородки вылезали на фасад и мерцали)
      const line = byLine.get(keyOf(w)), cont0 = line.some((q) => q !== w && Math.abs(q.u1 - w.u0) < 0.01), cont1 = line.some((q) => q !== w && Math.abs(q.u0 - w.u1) < 0.01);
      const e0 = w.u0, e1 = w.u1, fills = [];
      if (w.ax === 'x') for (const [ue, cont, dir] of [[w.u0, cont0, -1], [w.u1, cont1, 1]]) {
        if (cont) continue;
        const per = walls.filter((q) => q.ax === 'z' && Math.abs(q.at - ue) < 0.01 && q.u0 <= w.at + 0.01 && q.u1 >= w.at - 0.01); if (!per.length) continue;
        const through = per.some((q) => q.u0 < w.at - 0.01 && q.u1 > w.at + 0.01) || (per.some((q) => Math.abs(q.u1 - w.at) < 0.01) && per.some((q) => Math.abs(q.u0 - w.at) < 0.01));
        if (through) continue;
        const q = per[0], Tq = q.a < 0 || q.b < 0 ? 0.22 : 0.12, side = Math.abs(q.u0 - w.at) < 0.01 ? -1 : 1;
        fills.push({ u0: dir < 0 ? ue - Tq / 2 : ue, u1: dir < 0 ? ue : ue + Tq / 2, side });
      }
      const list = ops.filter((o) => o.ax === w.ax && Math.abs(o.at - w.at) < 0.01 && o.c > w.u0 && o.c < w.u1).map((o) => { const P = opSpec(o, h), ww = Math.max(0.3, Math.min(P.w, w.u1 - w.u0 - 0.2)); return { o, P, c: o.c, kind: o.kind, u0: o.c - ww / 2, u1: o.c + ww / 2, bot: P.bot, top: P.top }; }).sort((p, q) => p.u0 - q.u0);
      // кусок стены [u0, u1] × [yb, yt] в обе стороны (у каждой своя отделка)
      const piece = (u0, u1, yb, yt, o = {}) => {
        if (u1 - u0 < 0.02 || yt - yb < 0.02) return;
        const c = (u0 + u1) / 2, L = u1 - u0, hh = yt - yb, y = Y + yb + hh / 2;
        for (const [side, ow] of [[-1, w.a], [1, w.b]]) {
          const n = w.at + side * T / 4, tex = texOf(ow);
          if (w.ax === 'x') put(f, c, y, n, L, hh, T / 2, tex, 0xffffff, o); else put(f, n, y, c, T / 2, hh, L, tex, 0xffffff, o);
        }
      };
      // створка в осях стены (X — вдоль, Z — поперёк к стороне b): петля в hu, к краю проёма — dirU,
      // ang° — открыта к стороне swS (0 — закрыта, в плоскости стены); sash — оконная рама со стеклом
      const vv = (v) => (w.ax === 'x' ? v : -v);
      const toB = (g) => { if (w.ax === 'z') g.rotateY(-Math.PI / 2); g.translate(w.ax === 'x' ? 0 : w.at, Y, w.ax === 'x' ? w.at : 0); return g; };
      const leaf = (hu, dirU, lw, lh, yb, ang, swS, o = {}) => {
        const s = vv(swS), phi = (dirU > 0 ? -s : s) * ang * Math.PI / 180 + (dirU > 0 ? 0 : Math.PI), vh = ang > 0 ? swS * T / 2 : 0;
        const add = (g, tex, col, basic) => { g.rotateY(phi); g.translate(hu, yb, vv(vh)); geo(f, toB(g), tex, col, basic ? { basic: true } : {}); };
        const bx = (w2, h2, d2, x, y, z, tex, col = 0xffffff) => { const g = boxG(w2, h2, d2, 1); g.translate(x, y, z); add(g, tex, col); };
        if (o.sash) {
          const fb = 0.05, tex = ext.trim || 'wood_dark';
          bx(lw, fb, fb, lw / 2, fb / 2, 0, tex); bx(lw, fb, fb, lw / 2, lh - fb / 2, 0, tex); bx(fb, lh - 2 * fb, fb, fb / 2, lh / 2, 0, tex); bx(fb, lh - 2 * fb, fb, lw - fb / 2, lh / 2, 0, tex);
          if (o.bar > 0) bx(lw - 2 * fb, fb, fb, lw / 2, lh * o.bar, 0, tex);
          if (o.glass) for (const r of [0, Math.PI]) { const g = new THREE.PlaneGeometry(lw - 2 * fb, lh - 2 * fb); g.rotateY(r); g.translate(lw / 2, lh / 2, 0); add(g, null, 0x1c2630, true); }
        } else {
          const tex = o.tex || 'wood_dark';
          bx(lw, lh, 0.05, lw / 2, lh / 2, 0, tex, tex === 'wood_dark' ? 0xb0a090 : 0xffffff);
          for (const z of [-1, 1]) bx(0.03, 0.12, 0.04, lw - 0.09, 1.0 - yb, z * 0.045, 'metal', 0xd0d0c8);
        }
      };
      let cur = e0;
      for (const op of list) {
        if (cut) { piece(cur, op.u0, 0, H); cur = op.u1; continue; }
        piece(cur, op.u0, 0, H); piece(op.u0, op.u1, op.top, H, { noNav: true }); if (op.bot > 0) piece(op.u0, op.u1, 0, op.bot); cur = op.u1;
        // наличник, переплёт, стекло (с невидимой преградой), створки
        const P3 = (u, yy, nn, ww, hh2, dd) => { if (w.ax === 'x') put(f, u, Y + yy, w.at + nn, ww, hh2, dd, ext.trim || 'wood_dark', 0xffffff, { noNav: true, noCol: true }); else put(f, w.at + nn, Y + yy, u, dd, hh2, ww, ext.trim || 'wood_dark', 0xffffff, { noNav: true, noCol: true }); };
        const P = op.P, tw = 0.07, td = T + 0.05, ow = op.u1 - op.u0, oh = op.top - op.bot, ym = (op.bot + op.top) / 2, inS = w.a < 0 ? 1 : w.b < 0 ? -1 : 1;
        if (P.trim) { for (const k of [-1, 1]) P3(op.c + k * (ow / 2 + tw / 2), ym, 0, tw, oh + tw, td); P3(op.c, op.top + tw / 2, 0, ow + 2 * tw, tw, td); if (P.win) P3(op.c, op.bot - tw / 2, 0, ow + 2 * tw, tw, td + 0.08); }
        if (P.win && P.state !== 'open') {
          const mb = 0.05, Vb = (u) => P3(u, ym, 0, mb, oh, 0.07), Hb = (y) => P3(op.c, y, 0, ow, mb, 0.07);
          if (P.mull === 'v' || P.mull === 'cross') Vb(op.c); if (P.mull === 'grid') { Vb(op.u0 + ow / 3); Vb(op.u0 + ow * 2 / 3); }
          if (P.mull === 'cross' || P.mull === 'grid') Hb(ym); if (P.mull === 'h') Hb(op.bot + oh * 0.68);
          if (P.glass) {
            for (const nn of [-1, 1]) { const g = new THREE.PlaneGeometry(ow, oh); if (w.ax === 'x') g.rotateY(nn > 0 ? 0 : Math.PI); else g.rotateY(nn > 0 ? Math.PI / 2 : -Math.PI / 2); if (w.ax === 'x') g.translate(op.c, Y + ym, w.at + nn * 0.012); else g.translate(w.at + nn * 0.012, Y + ym, op.c); geo(f, g, null, 0x1c2630, { basic: true }); }
            if (w.ax === 'x') put(f, op.c, Y + ym, w.at, ow, oh, 0.06, null, 0xffffff, { hide: true }); else put(f, w.at, Y + ym, op.c, 0.06, oh, ow, null, 0xffffff, { hide: true });
          }
        } else if (P.win) {
          // окно нараспашку: створки-рамы со стеклом открыты внутрь
          const two = ['v', 'cross', 'grid'].includes(P.mull), lw = two ? ow / 2 - 0.04 : ow - 0.06, bar = P.mull === 'h' ? 0.68 : P.mull === 'cross' || P.mull === 'grid' ? 0.5 : -1;
          const hs = two ? [[op.u0 + 0.03, 1], [op.u1 - 0.03, -1]] : [[P.hinge === 'r' ? op.u1 - 0.03 : op.u0 + 0.03, P.hinge === 'r' ? -1 : 1]];
          for (const [hu, dU] of hs) leaf(hu, dU, lw, oh - 0.02, op.bot + 0.01, 90, inS, { sash: true, glass: P.glass, bar });
        } else if (P.leaves > 0) {
          // дверь: створки открыты (90°), приоткрыты (35°) или закрыты — тогда проём сплошной
          const sw = P.swing === 'out' ? -inS : inS, ang = P.state === 'closed' ? 0 : P.state === 'ajar' ? 35 : 90, lh = op.top - 0.03, off = ang ? 0.03 : 0.01;
          const two = P.leaves >= 2, lw = two ? ow / 2 - off : ow - 2 * off;
          const hs = two ? [[op.u0 + off, 1], [op.u1 - off, -1]] : [[P.hinge === 'r' ? op.u1 - off : op.u0 + off, P.hinge === 'r' ? -1 : 1]];
          for (const [hu, dU] of hs) leaf(hu, dU, lw, lh, 0.01, ang, sw, { tex: P.leafTex });
          if (!ang) { if (w.ax === 'x') put(f, op.c, Y + lh / 2, w.at, ow, lh, 0.06, null, 0xffffff, { hide: true }); else put(f, w.at, Y + lh / 2, op.c, 0.06, lh, ow, null, 0xffffff, { hide: true }); }
        }
      }
      piece(cur, e1, 0, H);
      // наружный зуб угла — половиной стены
      for (const q of fills) put(f, (q.u0 + q.u1) / 2, Y + H / 2, w.at + q.side * T / 4, q.u1 - q.u0, H, T / 2, texOf(q.side < 0 ? w.a : w.b));
    }
    // лестницы с этого этажа: ступени-блоки (по ним можно подняться), сбоку — косоур
    for (const s of b.stairs || []) {
      if (s.f !== f || s.f + 1 >= nF) continue; const D = stairDims(b, s);
      for (let i = 0; i < D.n; i++) { const u = -D.L / 2 + (i + 0.5) * D.tread, hh = (i + 1) * D.sh, [x, z] = stairPt(s, u, 0), alongZ = s.dir % 2 === 0; put(f, x, Y + hh / 2, z, alongZ ? D.w : D.tread, hh, alongZ ? D.tread : D.w, s.tex || 'wood_dark', 0xc0b0a0, { tile: 1 }); }
    }
    // потолок верхнего этажа — вместе с крышей (прячется, когда игрок внутри)
    if (f === topF && !view) G0.rooms.forEach((r, k) => { const M = new Uint8Array(G0.gx * G0.gz); for (let q = 0; q < M.length; q++) M[q] = G0.own[q] === k ? 1 : 0; for (const [i0, j0, i1, j1] of rectsOf(G0.gx, G0.gz, M)) { const g = quadG((i1 - i0) * BG, (j1 - j0) * BG, Y + h - 0.01, 1.4, true); g.translate(G0.x0 + (i0 + i1) / 2 * BG, 0, G0.z0 + (j0 + j1) / 2 * BG); geo(1, g, r.ceil || 'plaster', 0xd0ccc0, { group: 'roof' + f, gy: Y + h - 0.2 }); } });
    // крыша над клетками, где выше этажа нет
    if (!(view && (view.noRoof || view.cut))) roofOver(b, f, G0, Y + h, f === nF - 1 ? null : floorGrid(b, f + 1), addG);
  }
  // прячущиеся группы: этажи выше первого и крыша
  let bx0 = Infinity, bz0 = Infinity, bx1 = -Infinity, bz1 = -Infinity;
  for (const Fl of b.floors) for (const r of Fl.rooms) { bx0 = Math.min(bx0, r.x0, r.x1); bx1 = Math.max(bx1, r.x0, r.x1); bz0 = Math.min(bz0, r.z0, r.z1); bz1 = Math.max(bz1, r.z0, r.z1); }
  if (!isFinite(bx0)) return;
  const [rx, rz] = F.pt((bx0 + bx1) / 2, (bz0 + bz1) / 2), [rw, rd] = F.dims(bx1 - bx0 + 0.4, bz1 - bz0 + 0.4);
  for (const [key, G] of groups) {
    const parts = [...G.parts.values()].map((P) => ({ g: P.gs.length > 1 ? mergeGeometries(P.gs.map((g) => (g.index ? g.toNonIndexed() : g)), false) : P.gs[0], tex: P.tex, col: P.col, basic: P.basic, ground: P.ground }));
    (B.roofGeos ||= []).push({ x: rx, z: rz, w: rw, d: rd, y: G.y + F.y, parts, noSlab: true, kind: key.startsWith('roof') ? 'roof' : 'floor' });
  }
  // внутри — не для случайного реквизита генератора
  { const [cx, cz] = F.pt((bx0 + bx1) / 2, (bz0 + bz1) / 2), [ww, dd] = F.dims(bx1 - bx0, bz1 - bz0); B.rect(cx, cz, ww, dd, (k) => { if (!B.occ[k]) B.occ[k] = 2; }); }
}
// крыша над этажом f там, где над ним нет комнат: плоская с парапетом, двускатная или вальмовая по прямоугольникам
function roofOver(b, f, G0, y, up, addG) {
  const R = b.roof || {}, type = R.type || 'gable'; if (type === 'none') return;
  const M = new Uint8Array(G0.gx * G0.gz);
  for (let j = 0; j < G0.gz; j++) for (let i = 0; i < G0.gx; i++) { if (G0.own[i + j * G0.gx] < 0) continue; let cov = false; if (up) { const cx = G0.x0 + (i + 0.5) * BG, cz = G0.z0 + (j + 0.5) * BG, ui = Math.floor((cx - up.x0) / BG), uj = Math.floor((cz - up.z0) / BG); cov = up.at(ui, uj) >= 0; } M[i + j * G0.gx] = cov ? 0 : 1; }
  const tex = R.tex || 'metal_dark', col = R.col ?? 0xffffff, ext = b.ext || {}, gy = y - 0.2, key = 'roof' + f;
  const box = (cx, cy, cz, w, h, d, t = tex, c = col) => { const g = boxG(w, h, d, 2); g.translate(cx, cy, cz); addG(key, gy, t, c, g); };
  for (const [i0, j0, i1, j1] of rectsOf(G0.gx, G0.gz, M)) {
    const w = (i1 - i0) * BG, d = (j1 - j0) * BG, cx = G0.x0 + (i0 + i1) / 2 * BG, cz = G0.z0 + (j0 + j1) / 2 * BG;
    if (type === 'flat' || w < 1.6 || d < 1.6) {
      box(cx, y + 0.08, cz, w + 0.3, 0.16, d + 0.3, ext.base || 'concrete', 0x8a8780);
      // парапет только по наружному краю
      const edge = (ii, jj) => ii < 0 || jj < 0 || ii >= G0.gx || jj >= G0.gz || !M[ii + jj * G0.gx];
      for (let i = i0; i < i1; i++) { if (edge(i, j0 - 1)) box(G0.x0 + (i + 0.5) * BG, y + 0.4, G0.z0 + j0 * BG - 0.07, BG, 0.5, 0.14, ext.wall || 'brick', 0xffffff); if (edge(i, j1)) box(G0.x0 + (i + 0.5) * BG, y + 0.4, G0.z0 + j1 * BG + 0.07, BG, 0.5, 0.14, ext.wall || 'brick', 0xffffff); }
      for (let j = j0; j < j1; j++) { if (edge(i0 - 1, j)) box(G0.x0 + i0 * BG - 0.07, y + 0.4, G0.z0 + (j + 0.5) * BG, 0.14, 0.5, BG, ext.wall || 'brick', 0xffffff); if (edge(i1, j)) box(G0.x0 + i1 * BG + 0.07, y + 0.4, G0.z0 + (j + 0.5) * BG, 0.14, 0.5, BG, ext.wall || 'brick', 0xffffff); }
      continue;
    }
    const over = 0.3, alongX = w >= d, span = alongX ? d : w, len = alongX ? w : d, a = Math.atan(R.pitch ?? 0.55), rise = Math.tan(a) * span / 2;
    if (type === 'hip') {
      // вальмовая: конёк короче на пролёт, четыре ската
      const hw = (alongX ? w : d) / 2 + over, hs = span / 2 + over, ridge = Math.max(0, hw - hs), top = y + rise + 0.06;
      const P = (u, v, yy) => (alongX ? [cx + u, yy, cz + v] : [cx + v, yy, cz + u]);
      const pts = [P(-hw, -hs, y), P(hw, -hs, y), P(hw, hs, y), P(-hw, hs, y), P(-ridge, 0, top), P(ridge, 0, top)];
      const tri = [[0, 1, 5], [0, 5, 4], [2, 3, 4], [2, 4, 5], [1, 2, 5], [3, 0, 4]];
      const pos = [], uv = []; for (const t of tri) for (const q of t) { pos.push(...pts[q]); uv.push((pts[q][0]) / 2, (pts[q][2] + pts[q][1]) / 2); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); addG(key, gy, tex, col, g);
      continue;
    }
    // двускатная: два ската, фронтоны цветом фасада, конёк
    const sl = (span / 2 + over) / Math.cos(a), ridgeY = y + rise + 0.05;
    for (const k of [-1, 1]) { const g = alongX ? boxG(len + over * 2, 0.12, sl) : boxG(sl, 0.12, len + over * 2); if (alongX) { g.rotateX(k * a); g.translate(cx, ridgeY - Math.sin(a) * sl / 2, cz + k * Math.cos(a) * sl / 2); } else { g.rotateZ(-k * a); g.translate(cx + k * Math.cos(a) * sl / 2, ridgeY - Math.sin(a) * sl / 2, cz); } addG(key, gy, tex, col, g); }
    for (const k of [-1, 1]) {
      const e = len / 2 * k - k * 0.11, hs = span / 2;
      const pts = alongX ? [cx + e, y, cz - hs, cx + e, ridgeY - 0.05, cz, cx + e, y, cz + hs] : [cx - hs, y, cz + e, cx, ridgeY - 0.05, cz + e, cx + hs, y, cz + e];
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.concat([pts[6], pts[7], pts[8], pts[3], pts[4], pts[5], pts[0], pts[1], pts[2]]), 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, span / 4, rise / 2, span / 2, 0, span / 2, 0, span / 4, rise / 2, 0, 0], 2)); g.computeVertexNormals(); addG(key, gy, ext.wall || 'brick', 0xffffff, g);
    }
    box(cx, ridgeY + 0.02, cz, alongX ? len + over * 2 : 0.16, 0.16, alongX ? 0.16 : len + over * 2, ext.trim || 'wood_dark', 0x6a5a4a);
  }
}
