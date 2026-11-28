// Дорожная сеть. Дорога — ломаная по осям (повороты 90°); стыки, повороты и перекрёстки находятся сами.
// Строит: асфальт или грунт и тротуары (растр 0,5 м — без наложений и мерцания), бордюры, разметку
// (на поворотах идёт за дорогой, перед перекрёстком обрывается), зебры и стоп-линии, фонари вдоль тротуаров,
// светофоры на перекрёстках улиц, отбойники у трассы. Всё — заплатки пола, коробки и реквизит комнаты.
import * as THREE from 'three';
import { mat } from './ps1.js';
import { LAYER } from './prefabs.js';
import { doorAt } from './room.js';

// профили: lanes — полос, lw — ширина полосы, sh — обочина, side — тротуар, mark — осевая
export const ROAD_PROFILES = {
  country: { nm: 'Просёлок', lanes: 2, lw: 2.6, sh: 0.4, side: 0, surf: 'dirt', mark: 'none', ruts: true },
  street: { nm: 'Улица', lanes: 2, lw: 3.25, sh: 0.25, side: 2.5, surf: 'asphalt', mark: 'dash', lamps: 14, cross: true, lights: true },
  avenue: { nm: 'Проспект', lanes: 4, lw: 3.25, sh: 0.3, side: 3.0, surf: 'asphalt', mark: 'double', lamps: 16, cross: true, lights: true },
  highway: { nm: 'Трасса', lanes: 4, lw: 3.5, sh: 1.4, side: 0, surf: 'asphalt', mark: 'double', barrier: true },
};
const CELL = 0.5, WHITE = 0xdcd8cc, YELLOW = 0xd8b840;
export const hwOf = (P) => P.lanes * P.lw / 2 + P.sh;

export function addRoad(B, pts, profile = 'street', over = {}) {
  if (!pts || pts.length < 2) return;
  (B.roads ||= []).push({ pts: pts.map((p) => [+p[0], +p[1]]), profile, over: { ...over }, P: { ...(ROAD_PROFILES[profile] || ROAD_PROFILES.street), ...over } });
}
// дорога → элемент шаблона «road» (запись комнаты генератора в редактор: дорога остаётся дорогой, а не россыпью кусков)
export function roadItem(r) {
  const o = r.over || {}, it = { k: 'road', profile: r.profile || 'street', x: 0, z: 0, r: 0, pts: r.pts.map(([x, z]) => [Math.round(x * 1000) / 1000, Math.round(z * 1000) / 1000]) };
  if (o.lanes) it.lanes = o.lanes;
  if (o.side !== undefined) it.side = String(o.side);
  if (o.lamps === 0) it.lamps = false;
  if (o.cross === false) it.cross = false;
  if (o.lights === false) it.lights = false;
  if (o.park) it.park = o.park;
  if (o.bins) it.bins = true;
  if (o.block) it.block = true;
  return it;
}

// сетка масок дорог: клетки 0,5 м, совпадают с сеткой комнаты, но покрывают и всё за краем, куда ушли дороги
const gRect = (G, M, x0, z0, x1, z1, v = 1) => {
  const a = Math.min(x0, x1), b = Math.max(x0, x1), c = Math.min(z0, z1), d = Math.max(z0, z1);
  const i0 = Math.max(0, Math.floor((a - G.x0) / CELL + 1e-6)), i1 = Math.min(G.gx - 1, Math.floor((b - 1e-3 - G.x0) / CELL));
  const j0 = Math.max(0, Math.floor((c - G.z0) / CELL + 1e-6)), j1 = Math.min(G.gz - 1, Math.floor((d - 1e-3 - G.z0) / CELL));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) M[i + j * G.gx] = v;
};
// маска → прямоугольники без перекрытий (жадно по строкам и вниз)
function maskRects(G, M) {
  const gx = G.gx, gz = G.gz, done = new Uint8Array(gx * gz), out = [];
  for (let j = 0; j < gz; j++) for (let i = 0; i < gx; i++) {
    const k = i + j * gx; if (!M[k] || done[k]) continue;
    let i1 = i; while (i1 + 1 < gx && M[i1 + 1 + j * gx] && !done[i1 + 1 + j * gx]) i1++;
    let j1 = j;
    for (;;) { if (j1 + 1 >= gz) break; let ok = true; for (let ii = i; ii <= i1; ii++) if (!M[ii + (j1 + 1) * gx] || done[ii + (j1 + 1) * gx]) { ok = false; break; } if (!ok) break; j1++; }
    for (let jj = j; jj <= j1; jj++) for (let ii = i; ii <= i1; ii++) done[ii + jj * gx] = 1;
    out.push([G.x0 + i * CELL, G.z0 + j * CELL, G.x0 + (i1 + 1) * CELL, G.z0 + (j1 + 1) * CELL]);
  }
  return out;
}
const key = (x, z) => Math.round(x * 2) + ':' + Math.round(z * 2);
const DIRV = { E: [1, 0], W: [-1, 0], S: [0, 1], N: [0, -1] }, OPPD = { E: 'W', W: 'E', N: 'S', S: 'N' };

// сборка сети; всё, что она ставит (заплатки, бордюры, фонари, машины), — производное от дорог:
// при записи комнаты в редактор не записывается, его заново строит элемент «road»
export function buildRoads(B) {
  if (!B.roads || !B.roads.length || B._roadsBuilt) return;
  B._recOff = (B._recOff || 0) + 1; const fp0 = (B.floorPatches || []).length;
  try { buildNet(B); } finally { B._recOff--; const fp = B.floorPatches || []; for (let i = fp0; i < fp.length; i++) fp[i].road = true; }
}
function buildNet(B) {
  const roads = B.roads;
  B._roadsBuilt = true;
  const EXT = 15, edgeOf = (x, z) => (Math.abs(z + B.hd) < 0.6 && Math.abs(x) <= B.hw + 0.01 ? 0 : Math.abs(x - B.hw) < 0.6 && Math.abs(z) <= B.hd + 0.01 ? 1 : Math.abs(z - B.hd) < 0.6 && Math.abs(x) <= B.hw + 0.01 ? 2 : Math.abs(x + B.hw) < 0.6 && Math.abs(z) <= B.hd + 0.01 ? 3 : -1);
  // ---------------- концы на краю комнаты продлеваются наружу на 15 м (улица уходит в соседнюю комнату);
  // дорога, нарисованная за край, строится как нарисована — вся, без обрезки
  const onAny = (p, self) => roads.some((r) => r !== self && r.pts.some((q, i) => { const n = r.pts[i + 1]; if (!n) return Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.3; const h = Math.abs(n[1] - q[1]) < 0.01; return h ? Math.abs(p[1] - q[1]) < 0.3 && p[0] >= Math.min(q[0], n[0]) - 0.3 && p[0] <= Math.max(q[0], n[0]) + 0.3 : Math.abs(p[0] - q[0]) < 0.3 && p[1] >= Math.min(q[1], n[1]) - 0.3 && p[1] <= Math.max(q[1], n[1]) + 0.3; }));
  const autoExt = [];
  for (const r of roads) {
    const P = r.pts.map((p) => p.slice());
    for (const end of [0, 1]) {
      const i = end ? P.length - 1 : 0, p = P[i], q = P[end ? i - 1 : 1]; if (!q) continue;
      const sd = edgeOf(p[0], p[1]); if (sd < 0 || onAny(p, r)) continue;
      const o = [[0, -1], [1, 0], [0, 1], [-1, 0]][sd];
      if ((p[0] - q[0]) * o[0] + (p[1] - q[1]) * o[1] <= 0.01) continue;   // дорога должна идти к краю, а не вдоль
      const np = [p[0] + o[0] * EXT, p[1] + o[1] * EXT]; if (end) P.push(np); else P.unshift(np);
      autoExt.push({ side: sd, x: p[0], z: p[1], P: r.P });
    }
    r.ptsX = P;
  }
  // ---------------- отрезки по осям
  const segs = [];
  for (const r of roads) { const pts = r.ptsX || r.pts; for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b0 = pts[i + 1], horiz = Math.abs(b0[0] - a[0]) >= Math.abs(b0[1] - a[1]);
    const b = horiz ? [b0[0], a[1]] : [a[0], b0[1]];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.5) continue;
    const dir = horiz ? (b[0] > a[0] ? 'E' : 'W') : (b[1] > a[1] ? 'S' : 'N');
    segs.push({ a, b, horiz, dir, P: r.P, road: r, i, c: horiz ? a[1] : a[0], lo: horiz ? Math.min(a[0], b[0]) : Math.min(a[1], b[1]), hi: horiz ? Math.max(a[0], b[0]) : Math.max(a[1], b[1]) });
  } }
  if (!segs.length) return;
  // ---------------- узлы: концы и пересечения; у каждого — направления выходящих дорог
  const nodes = new Map();
  const node = (x, z) => { const k = key(x, z); let n = nodes.get(k); if (!n) nodes.set(k, (n = { x, z, dirs: new Set(), segs: new Set(), hw: 0, side: 0, roadsAt: [] })); return n; };
  const touch = (n, d, s) => { n.dirs.add(d); n.segs.add(s); n.hw = Math.max(n.hw, hwOf(s.P)); n.side = Math.max(n.side, s.P.side || 0); };
  for (const s of segs) { touch(node(...s.a), s.dir, s); touch(node(...s.b), OPPD[s.dir], s); }
  for (const H of segs) if (H.horiz) for (const V of segs) if (!V.horiz) {
    const x = V.c, z = H.c;
    if (x < H.lo - 0.01 || x > H.hi + 0.01 || z < V.lo - 0.01 || z > V.hi + 0.01) continue;
    const n = node(x, z);
    if (x > H.lo + 0.01) touch(n, 'W', H); if (x < H.hi - 0.01) touch(n, 'E', H);
    if (z > V.lo + 0.01) touch(n, 'N', V); if (z < V.hi - 0.01) touch(n, 'S', V);
  }
  const kind = (n) => { const d = n.dirs; if (d.size >= 3) return 'junction'; if (d.size === 2) { const [p, q] = [...d]; return OPPD[p] === q ? 'pass' : 'corner'; } return 'end'; };
  for (const n of nodes.values()) n.kind = kind(n);
  const nodeAt = (x, z) => nodes.get(key(x, z));
  B.roadNet = { segs, nodes };
  // ---------------- сетка масок: комната + всё, что занимают дороги (с запасом на тротуар и перекрёсток)
  let bx0 = -B.hw, bx1 = B.hw, bz0 = -B.hd, bz1 = B.hd;
  for (const s of segs) { const e = 2 * (hwOf(s.P) + (s.P.side || 0)) + 1; if (s.horiz) { bx0 = Math.min(bx0, s.lo - e); bx1 = Math.max(bx1, s.hi + e); bz0 = Math.min(bz0, s.c - e); bz1 = Math.max(bz1, s.c + e); } else { bz0 = Math.min(bz0, s.lo - e); bz1 = Math.max(bz1, s.hi + e); bx0 = Math.min(bx0, s.c - e); bx1 = Math.max(bx1, s.c + e); } }
  const CAP = 90; bx0 = Math.max(bx0, -B.hw - CAP); bx1 = Math.min(bx1, B.hw + CAP); bz0 = Math.max(bz0, -B.hd - CAP); bz1 = Math.min(bz1, B.hd + CAP);
  const oi = Math.ceil((-B.hw - bx0) / CELL), oj = Math.ceil((-B.hd - bz0) / CELL);
  const G = { x0: -B.hw - oi * CELL, z0: -B.hd - oj * CELL, gx: oi + B.gx + Math.ceil((bx1 - B.hw) / CELL), gz: oj + B.gz + Math.ceil((bz1 - B.hd) / CELL) };
  // земля под дорогами за краем (пол комнаты продлится)
  B.groundExt = { x0: G.x0 - 4, z0: G.z0 - 4, x1: G.x0 + G.gx * CELL + 4, z1: G.z0 + G.gz * CELL + 4 };
  // ---------------- маски покрытия
  const N = G.gx * G.gz, MA = new Uint8Array(N), MD = new Uint8Array(N), MS = new Uint8Array(N);
  for (const s of segs) {
    const hw = hwOf(s.P), sw = s.P.side || 0, na = nodeAt(...s.a), nb = nodeAt(...s.b);
    const ext = (n) => (n && (n.kind === 'corner' || n.kind === 'junction') ? n.hw : 0);
    const eLo = ext(s.lo === (s.horiz ? s.a[0] : s.a[1]) ? na : nb), eHi = ext(s.hi === (s.horiz ? s.a[0] : s.a[1]) ? na : nb);
    const M = s.P.surf === 'dirt' ? MD : MA;
    if (s.horiz) gRect(G, M, s.lo - eLo, s.c - hw, s.hi + eHi, s.c + hw); else gRect(G, M, s.c - hw, s.lo - eLo, s.c + hw, s.hi + eHi);
    if (sw) { const e2 = (e) => (e ? e + sw : 0); if (s.horiz) gRect(G, MS, s.lo - e2(eLo), s.c - hw - sw, s.hi + e2(eHi), s.c + hw + sw); else gRect(G, MS, s.c - hw - sw, s.lo - e2(eLo), s.c + hw + sw, s.hi + e2(eHi)); }
  }
  // перекрёсток целиком — проезжая часть (квадрат по самой широкой дороге)
  for (const n of nodes.values()) if (n.kind === 'junction' || n.kind === 'corner') {
    const asph = [...n.segs].some((s) => s.P.surf !== 'dirt');
    gRect(G, asph ? MA : MD, n.x - n.hw, n.z - n.hw, n.x + n.hw, n.z + n.hw);
  }
  for (let k = 0; k < N; k++) { if (MA[k]) MD[k] = 0; if (MA[k] || MD[k]) MS[k] = 0; }
  // ---------------- покрытие: заплатки с текстурой по мировым координатам (без швов между кусками)
  const P = (rc, tex, y, col, tile = 2) => (B.floorPatches ||= []).push({ x: (rc[0] + rc[2]) / 2, z: (rc[1] + rc[3]) / 2, w: rc[2] - rc[0], d: rc[3] - rc[1], tex, y, col, tile, wuv: true });
  for (const rc of maskRects(G, MA)) P(rc, 'asphalt', LAYER.path);
  for (const rc of maskRects(G, MD)) P(rc, 'dirt', LAYER.path);
  for (const rc of maskRects(G, MS)) P(rc, 'concrete', LAYER.rut, 0xc8c2b6, 1.5);
  // ---------------- бордюр: граница проезжей части и тротуара (полосы вдоль кромок, без повторов)
  {
    const gx = G.gx, gz = G.gz;
    const road = (i, j) => i >= 0 && j >= 0 && i < gx && j < gz && (MA[i + j * gx] || MD[i + j * gx]);
    const walk = (i, j) => i >= 0 && j >= 0 && i < gx && j < gz && MS[i + j * gx];
    const eV = (i, j) => (road(i, j) && walk(i + 1, j)) || (walk(i, j) && road(i + 1, j));   // кромка между столбцами i и i+1
    const eH = (i, j) => (road(i, j) && walk(i, j + 1)) || (walk(i, j) && road(i, j + 1));   // кромка между рядами j и j+1
    const cb = (x, z, w, d) => B.solidBox(x, 0.07, z, w, 0.14, d, 'concrete', 0xb8b4aa, { noCol: true, noNav: true });
    for (let i = 0; i < gx - 1; i++) for (let j = 0; j < gz; j++) {
      if (!eV(i, j)) continue; let j1 = j; while (j1 + 1 < gz && eV(i, j1 + 1)) j1++;
      cb(G.x0 + (i + 1) * CELL, G.z0 + (j + j1 + 1) * CELL / 2, 0.16, (j1 - j + 1) * CELL); j = j1;
    }
    for (let j = 0; j < gz - 1; j++) for (let i = 0; i < gx; i++) {
      if (!eH(i, j)) continue; let i1 = i; while (i1 + 1 < gx && eH(i1 + 1, j)) i1++;
      cb(G.x0 + (i + i1 + 1) * CELL / 2, G.z0 + (j + 1) * CELL, (i1 - i + 1) * CELL, 0.16); i = i1;
    }
  }
  // ---------------- разметка
  const strip = (s, o, a0, a1, col, w = 0.15) => { const L = a1 - a0, m = (a0 + a1) / 2; if (L < 0.2) return; (B.floorPatches ||= []).push(s.horiz ? { x: m, z: s.c + o, w: L, d: w, tex: null, col, y: LAYER.line } : { x: s.c + o, z: m, w, d: L, tex: null, col, y: LAYER.line }); };
  const span = (s) => (s.horiz ? [G.x0, G.x0 + G.gx * CELL] : [G.z0, G.z0 + G.gz * CELL]);
  // отрезки [from, to] минус вырезы
  const minus = (from, to, cuts) => { let parts = [[from, to]]; for (const [c0, c1] of cuts) parts = parts.flatMap(([p0, p1]) => (c1 <= p0 || c0 >= p1 ? [[p0, p1]] : [[p0, Math.min(p1, c0)], [Math.max(p0, c1), p1]].filter(([q0, q1]) => q1 - q0 > 0.3))); return parts; };
  for (const s of segs) {
    if (s.P.mark === 'none' && !s.P.ruts) continue;
    const na = nodeAt(...s.a), nb = nodeAt(...s.b);
    const atLo = s.lo === (s.horiz ? s.a[0] : s.a[1]) ? na : nb, atHi = atLo === na ? nb : na;
    const cw = s.P.cross ? 4 : 0.6, W2 = s.P.lanes * s.P.lw / 2, [m0, m1] = span(s);
    // перекрёстки на этом отрезке (на концах и посередине — Т-стык поперечной дороги)
    const J = [...nodes.values()].filter((n) => n.kind === 'junction' && (s.horiz ? Math.abs(n.z - s.c) < 0.01 && n.x >= s.lo - 0.01 && n.x <= s.hi + 0.01 : Math.abs(n.x - s.c) < 0.01 && n.z >= s.lo - 0.01 && n.z <= s.hi + 0.01));
    const cuts = J.map((n) => { const p = s.horiz ? n.x : n.z; return [p - n.hw - cw, p + n.hw + cw]; });
    if (s.P.ruts) { for (const o of [-s.P.lw * 0.45, s.P.lw * 0.45]) for (const [f, t] of minus(Math.max(m0, s.lo), Math.min(m1, s.hi), cuts)) (B.floorPatches ||= []).push(s.horiz ? { x: (f + t) / 2, z: s.c + o, w: t - f, d: 0.5, tex: 'mud', y: LAYER.rut } : { x: s.c + o, z: (f + t) / 2, w: 0.5, d: t - f, tex: 'mud', y: LAYER.rut }); continue; }
    // на повороте линия со смещением o кончается в «угол ± o»: внутренние короче, внешние длиннее — сходятся точно
    const turn = (n, isHi) => { if (!n || n.kind !== 'corner') return 0; const into = isHi ? (s.horiz ? 'W' : 'N') : (s.horiz ? 'E' : 'S'); const other = [...n.dirs].find((d) => d !== into); const v = DIRV[other] || [0, 0]; return s.horiz ? v[1] : v[0]; };
    const tLo = turn(atLo, false), tHi = turn(atHi, true);
    const L = [];
    if (s.P.mark === 'dash') L.push([0, YELLOW, true]);
    else if (s.P.mark === 'double') L.push([-0.12, YELLOW, false], [0.12, YELLOW, false]);
    for (let k = 1; k < s.P.lanes / 2; k++) L.push([-k * s.P.lw, WHITE, true], [k * s.P.lw, WHITE, true]);
    L.push([-(W2 - 0.15), WHITE, false], [W2 - 0.15, WHITE, false]);
    for (const [o, col, dash] of L) {
      const f = Math.max(m0, s.lo + o * tLo), t = Math.min(m1, s.hi - o * tHi);
      for (const [p0, p1] of minus(f, t, cuts)) {
        if (!dash) { strip(s, o, p0, p1, col); continue; }
        for (let q = p0; q < p1; q += 6) strip(s, o, q, Math.min(p1, q + 3), col);
      }
    }
    // зебры и стоп-линии на каждом подходе к перекрёстку (правостороннее движение)
    if (s.P.cross) for (const n of J) {
      const p = s.horiz ? n.x : n.z;
      for (const sg of [1, -1]) {
        if (sg > 0 && p < s.lo + 1) continue;      // подход со стороны lo: дорога есть до узла
        if (sg < 0 && p > s.hi - 1) continue;
        const z0 = p - sg * (n.hw + 0.4), z1 = p - sg * (n.hw + 3.4);
        for (let o = -W2 + 0.45; o < W2 - 0.2; o += 1.0) (B.floorPatches ||= []).push(s.horiz ? { x: (z0 + z1) / 2, z: s.c + o, w: 3, d: 0.5, tex: null, col: WHITE, y: LAYER.line } : { x: s.c + o, z: (z0 + z1) / 2, w: 0.5, d: 3, tex: null, col: WHITE, y: LAYER.line });
        const right = s.horiz ? sg : -sg, o0 = right > 0 ? 0.1 : -W2 + 0.1, o1 = right > 0 ? W2 - 0.1 : -0.1, as = p - sg * (n.hw + 4.0);
        (B.floorPatches ||= []).push(s.horiz ? { x: as, z: s.c + (o0 + o1) / 2, w: 0.4, d: o1 - o0, tex: null, col: WHITE, y: LAYER.line } : { x: s.c + (o0 + o1) / 2, z: as, w: o1 - o0, d: 0.4, tex: null, col: WHITE, y: LAYER.line });
      }
    }
  }
  // ---------------- фонари вдоль тротуаров, отбойники трассы
  // в комнате — настоящие предметы; за краем — только вид (без физики), у самой кромки — ничего (там фасады и стена)
  const nearJunction = (x, z, pad) => [...nodes.values()].some((n) => (n.kind === 'junction' || n.kind === 'corner') && Math.abs(n.x - x) < n.hw + pad && Math.abs(n.z - z) < n.hw + pad);
  const inside = (x, z) => Math.abs(x) < B.hw - 0.4 && Math.abs(z) < B.hd - 0.4;
  const outside = (x, z, m = 1.2) => Math.abs(x) > B.hw + m || Math.abs(z) > B.hd + m;
  const deco = (id, x, z, rot) => B.edgeProps.push([id, x, z, rot, 0, 1, true]);
  for (const s of segs) {
    const hw = hwOf(s.P);
    if (s.P.lamps && s.P.side) {
      let k = 0;
      for (let a = s.lo + 5; a < s.hi - 3; a += s.P.lamps, k++) {
        const sd = k % 2 ? 1 : -1, off = sd * (hw + s.P.side - 0.5);
        const [x, z] = s.horiz ? [a, s.c + off] : [s.c + off, a];
        if (nearJunction(x, z, s.P.side + 2)) continue;
        // плечо фонаря — к дороге
        const rot = s.horiz ? (sd > 0 ? Math.PI : 0) : (sd > 0 ? -Math.PI / 2 : Math.PI / 2);
        if (inside(x, z)) B.put('lamp_post', x, z, rot, { pad: 0.05 }); else if (outside(x, z)) deco('lamp_post', x, z, rot); else continue;
        if (s.P.bins && B.chance(0.5)) { const [bx, bz] = s.horiz ? [a + 1.5, s.c + off] : [s.c + off, a + 1.5]; if (inside(bx, bz)) B.put('trashcan', bx, bz, 0, { pad: 0.05 }); else if (outside(bx, bz)) deco('trashcan', bx, bz, 0); }
      }
    }
    if (s.P.barrier) for (const sd of [-1, 1]) {
      // отбойник по краю обочины; разрыв — только там, где с этой стороны примыкает дорога (на ширину съезда)
      const gd = s.horiz ? (sd < 0 ? 'N' : 'S') : (sd < 0 ? 'W' : 'E');
      const gap = (x, z) => [...nodes.values()].some((n) => { if (!n.dirs.has(gd) || (n.kind !== 'junction' && n.kind !== 'corner')) return false; const q = [...n.segs].find((t) => t.horiz !== s.horiz), g = (q ? hwOf(q.P) : n.hw) + 1; return s.horiz ? Math.abs(n.x - x) < g && Math.abs(n.z - z) < n.hw + 1 : Math.abs(n.z - z) < g && Math.abs(n.x - x) < n.hw + 1; });
      for (let a = s.lo; a < s.hi; a += 2) {
        const m = a + 1, off = sd * (hw - 0.25), [x, z] = s.horiz ? [m, s.c + off] : [s.c + off, m];
        if (gap(x, z)) continue;
        const o = inside(x, z) ? {} : outside(x, z, 0.4) ? { noCol: true, noNav: true } : null; if (!o) continue;
        if (s.horiz) B.solidBox(x, 0.42, z, 2, 0.84, 0.46, 'concrete', 0xccc8bc, o); else B.solidBox(x, 0.42, z, 0.46, 0.84, 2, 'concrete', 0xccc8bc, o);
      }
    }
  }
  // ---------------- машины у бордюра (P.park — доля занятых мест): параллельная парковка, не у перекрёстков и не у края
  for (const s of segs) {
    if (!s.P.park || !s.P.side) continue;
    const W2 = s.P.lanes * s.P.lw / 2, edge = s.horiz ? B.hw : B.hd;
    for (const k of [-1, 1]) for (let a = s.lo + 3; a + 4.2 < s.hi - 3; a += 6.5) {
      const m = a + 2.1; if (!B.chance(s.P.park)) continue;
      const off = k * (W2 - 1.05), [x, z] = s.horiz ? [m, s.c + off] : [s.c + off, m];
      if (nearJunction(x, z, 3)) continue;
      const burnt = B.chance(0.2), rot = (s.horiz ? Math.PI / 2 : 0) + (k > 0 ? Math.PI : 0) + (burnt ? B.R(-0.12, 0.12) : 0);
      if (inside(x, z) && Math.abs(m) <= edge - 5) B.put(burnt ? 'car_burnt' : 'car', x, z, rot, { pad: 0.1, messy: burnt });
      else if (outside(x, z, 3)) deco(burnt ? 'car_burnt' : 'car', x, z, rot);
    }
  }
  // ---------------- где дорога пересекает край комнаты: кромка расступается; глухое место (не дверь) — заслон
  for (const s of segs) for (let side = 0; side < 4; side++) {
    const ns = side % 2 === 0, e = [-B.hd, B.hw, B.hd, -B.hw][side];
    if (ns === s.horiz) continue;                                         // вдоль края — не пересекает
    const o = side === 0 || side === 3 ? -1 : 1;
    // отрезок уходит за край: часть снаружи и доходит до края (насквозь или начинается у края — продолжение другой дороги)
    if (!(o < 0 ? s.lo < e - 0.01 && s.hi >= e - 0.01 : s.hi > e + 0.01 && s.lo <= e + 0.01)) continue;
    const c = s.c; if (Math.abs(c) > (ns ? B.hw : B.hd) + 0.01) continue;
    const Pp = s.P, hw = hwOf(Pp), sw = Pp.side || 0, W2 = Pp.lanes * Pp.lw / 2;
    const auto = autoExt.some((q) => q.side === side && Math.abs((ns ? q.x : q.z) - c) < 0.3);
    (B.edgeOpen ||= []).push({ side, a: c - hw - sw, b: c + hw + sw, noFlank: !auto });
    const D = B.doors[side] ? doorAt(B, side) : null;
    if (Pp.block && !(D && Math.abs(c - D.off) < Math.max(1.5, D.w / 2))) {
      const P0 = (u, t) => (ns ? [u, e + o * t] : [e + o * t, u]);
      // между отбойниками (у трассы) или во всю проезжую часть; где уже стоит машина — блок пропускается
      const inner = Pp.barrier ? hw - 0.55 : hw - 0.2, n = Math.max(1, Math.floor(2 * inner / 2.05));
      for (let i = 0; i < n; i++) { const [x, z] = P0(c - (n - 1) * 1.025 + i * 2.05, -1.1); B.put(B.chance(0.15) ? 'sandbags' : 'jersey', x, z, ns ? 0 : Math.PI / 2, { pad: 0.02 }); }
      // за краем — брошенные машины (только на автопродлении: свою дорогу за краем вы обставляете сами)
      if (auto) { const wrecks = Pp.barrier ? ['truck', 'car_burnt', 'car'] : ['car_burnt', 'car_burnt', 'car'];
        for (let t = 3.5; t < EXT - 2; t += B.R(4.5, 6.5)) { const u = c + B.R(-W2 + 1.2, W2 - 1.2), [x, z] = P0(u, t); deco(B.pick(wrecks), x, z, (ns ? 0 : Math.PI / 2) + B.R(-0.5, 0.5)); } }
    }
  }
  if (B.roadReserve) for (let j = 0; j < B.gz; j++) for (let i = 0; i < B.gx; i++) { const g = (i + oi) + (j + oj) * G.gx, k = i + j * B.gx; if ((MA[g] || MD[g] || MS[g]) && !B.occ[k]) B.occ[k] = 2; }
  // ---------------- светофоры на перекрёстках улиц: по диагонали, жёлтый мигает (никто не чинил)
  for (const n of nodes.values()) {
    if (n.kind !== 'junction' || ![...n.segs].some((s) => s.P.lights)) continue;
    for (const [sx, sz] of [[1, 1], [-1, -1]]) {
      const x = n.x + sx * (n.hw + 0.7), z = n.z + sz * (n.hw + 0.7);
      const oc = inside(x, z) ? {} : outside(x, z, 0.6) ? { noCol: true, noNav: true } : null; if (!oc) continue;
      B.solidBox(x, 1.6, z, 0.14, 3.2, 0.14, 'metal_dark', 0x5a5c5e, oc);
      B.solidBox(x - sx * 0.25, 3.0, z, 0.36, 0.95, 0.3, 'metal_dark', 0x2a2c2e, { noCol: true, noNav: true });
      const lamp = (y, col) => { const g = new THREE.BoxGeometry(0.2, 0.2, 0.06); g.translate(x - sx * 0.25, y, z - sz * 0.16); B.addStatic(g, mat(null, col, { basic: true })); };
      lamp(3.3, 0x3a1010); lamp(3.0, 0xe8b030); lamp(2.7, 0x103a18);
      B.light(x - sx * 0.25, z - sz * 0.4, { y: 3.0, col: 0xffb040, i: 0.8, d: 5, flicker: 1, fixture: false });
    }
  }
}

// ---------------------------------------------------------------- генератор: дороги от дверей
// Пара противоположных дверей — сквозная улица, одиночная дверь — до узла в середине (поворот, Т-стык, перекрёсток).
// Единственная дверь — улица насквозь, дальний конец перекрыт заслоном. o.main ('x'|'z') — по этой оси дорога идёт
// через всю комнату всегда, o.both — по обеим. Двери в здания (подъезды) дорогу не получают: она кончается перед ними.
// Проём двери, через которую уходит дорога, расширяется до проезжей части. buildRoads вызывает раскладка сама —
// после того, как поставит на дорогу своё (автобус, блокпост), но до остального реквизита.
export function doorRoads(B, profile = 'street', o = {}) {
  // настройки главной (o.over) и боковых (o.sideOver) дорог раздельно: число полос трассы не переходит на съезд
  const base = { park: o.park ?? 0, block: true, bins: !!o.bins };
  const over = { ...base, ...(o.over || {}) }, sideP = o.side || profile, sideOver = { ...base, ...(o.sideOver || {}) };
  const toBld = (s) => !!(B.cell.nbIn && B.cell.nbIn[s] && B.cell.nbIn[s].indoor);
  const has = (s) => !!B.doors[s] && !toBld(s);
  const n = [0, 1, 2, 3].filter(has).length;
  const hx = has(0) ? doorAt(B, 0).x : has(2) ? doorAt(B, 2).x : 0, hz = has(1) ? doorAt(B, 1).z : has(3) ? doorAt(B, 3).z : 0;
  const full = {
    z: !!(o.both || o.main === 'z' || (has(0) && has(2)) || (!o.main && !o.stub && n === 1 && (has(0) || has(2)))),
    x: !!(o.both || o.main === 'x' || (has(1) && has(3)) || (!o.main && !o.stub && n === 1 && (has(1) || has(3)))),
  };
  const prof = (ax) => (o.main && o.main !== ax && !o.both ? [sideP, sideOver] : [profile, over]);
  const PR = (ax) => { const [p, ov] = prof(ax); return { ...(ROAD_PROFILES[p] || ROAD_PROFILES.street), ...ov }; };   // с настройками (полос может быть меньше)
  // конец у двери в здание — за 4 м до края (площадка перед подъездом)
  const endAt = (s, ax) => { const L = s % 2 ? B.hw : B.hd, P = PR(ax); return toBld(s) && B.doors[s] ? L - 4 - (P.side || 0) : L; };
  // главная ось — первой: по ней раскладка ставит своё (mainRoad)
  for (const ax of o.main === 'x' ? ['x', 'z'] : ['z', 'x']) {
    if (ax === 'z' && full.z) addRoad(B, [[hx, -endAt(0, 'z')], [hx, endAt(2, 'z')]], ...prof('z'));
    if (ax === 'x' && full.x) addRoad(B, [[-endAt(3, 'x'), hz], [endAt(1, 'x'), hz]], ...prof('x'));
  }
  for (const s of [0, 1, 2, 3]) {
    if (!has(s) || (s % 2 === 0 ? full.z : full.x)) continue;
    const D = doorAt(B, s), ax = s % 2 === 0 ? 'z' : 'x';
    addRoad(B, [[D.x, D.z], s % 2 === 0 ? [D.x, hz] : [hx, D.z]], ...prof(ax));
  }
  // проём под ширину проезжей части у дверей, через которые уходит дорога
  let wid = false;
  for (const s of [0, 1, 2, 3]) {
    if (!has(s)) continue;
    const P = PR(s % 2 === 0 ? 'z' : 'x'), len = s % 2 ? B.d : B.w, w = Math.min(len - 2, P.lanes * P.lw);
    if (w <= 2.4) continue;
    B.doorCfg ||= [null, null, null, null]; B.doorCfg[s] = { ...(B.doorCfg[s] || {}), w }; wid = true;
  }
  if (wid) { for (let i = 0; i < B.occ.length; i++) if (B.occ[i] === 2) B.occ[i] = 0; B.reserveDoors(); }
  if (o.reserve !== false) B.roadReserve = true;
  return B.roads || [];
}
// ось и отрезок главной дороги генератора (первая сквозная): для героев раскладки
export function mainRoad(B) { const r = (B.roads || [])[0]; return r ? roadSpan(r) : null; }
// прямая дорога (две точки) как отрезок: ось, положение, пределы, ширины; at(u, v) — вдоль и поперёк
export function roadSpan(r) {
  const [a, b] = [r.pts[0], r.pts[r.pts.length - 1]], zAx = Math.abs(b[0] - a[0]) < 0.01;
  const c = zAx ? a[0] : a[1], lo = zAx ? Math.min(a[1], b[1]) : Math.min(a[0], b[0]), hi = zAx ? Math.max(a[1], b[1]) : Math.max(a[0], b[0]);
  // u — вдоль дороги, v — поперёк от оси
  return { zAx, c, lo, hi, P: r.P, hw: hwOf(r.P), W2: r.P.lanes * r.P.lw / 2, at: (u, v) => (zAx ? [c + v, u] : [u, c + v]) };
}
