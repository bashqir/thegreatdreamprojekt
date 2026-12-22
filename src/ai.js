// ИИ-инфраструктура: навсетка комнаты (A*, поле потоков), укрытия, директор отряда, реплики.
import * as THREE from 'three';
import { W, emit } from './state.js';
import { CELL } from './room.js';
import { floorGrid, floorY, stairPlan, cutMask, BG } from './building.js';
import { GROUPS } from './physics.js';
import { audio } from './audio.js';
import { pick, rand, clamp } from './util.js';

export class Nav {
  constructor(room) {
    this.room = room; this.gx = room.gx; this.gz = room.gz; this.hw = room.hw; this.hd = room.hd;
    // раздуваем препятствия на одну клетку — чтобы пути не тёрлись о мебель
    const b = room.block, g = new Uint8Array(b.length);
    for (let i = 0; i < this.gx; i++) for (let j = 0; j < this.gz; j++) {
      if (i === 0 || j === 0 || i === this.gx - 1 || j === this.gz - 1) { g[i + j * this.gx] = 1; continue; }
      if (b[i + j * this.gx]) { g[i + j * this.gx] = 1; continue; }
    }
    this.hard = g;
    const soft = new Uint8Array(b.length);
    for (let i = 1; i < this.gx - 1; i++) for (let j = 1; j < this.gz - 1; j++) {
      let n = 0; for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) n += g[(i + di) + (j + dj) * this.gx];
      soft[i + j * this.gx] = n > 0 ? 1 : 0;
    }
    this.soft = soft;
    this.flow = null; this.flowT = -1; this.flowTarget = null;
    // слои: 0 — земля (сетка выше), дальше — этажи зданий из редактора; на лестницах слои сшиты (links)
    this.layers = [{ y: 0, hard: this.hard, soft: this.soft, foot: null }];
    this.links = []; this.linkOf = new Map();
    if (room.navFloors && room.navFloors.length && W.phys) { try { buildFloors(this, room.navFloors); } catch (e) { console.warn('nav floors', e); } }
    this.multi = this.layers.length > 1;
  }
  // ---- этажи (автор 2026-12-03: «полная навигация» — враги и спутница ходят по лестницам)
  // слой под точкой: самый верхний этаж, над полом которого она стоит (с запасом 0,5 м вниз — на верхних ступенях уже этаж)
  layerOf(p) {
    if (!this.multi || !p) return 0;
    const [i, j] = this.cell(p.x, p.z), k = i + j * this.gx, y = p.y || 0;
    for (let L = this.layers.length - 1; L > 0; L--) { const Ly = this.layers[L]; if (y > Ly.y - 0.5 && Ly.foot[k]) return L; }
    // чуть за краем этажа (площадка у двери на высоте, подоконник) — ближайший этаж ниже, если его пол рядом (до 1,5 м)
    if (y > 1.2) {
      let best = 0, by = -1;
      for (let L = 1; L < this.layers.length; L++) {
        const Ly = this.layers[L]; if (y < Ly.y - 0.5 || Ly.y <= by) continue;
        let near = false; for (let di = -3; di <= 3 && !near; di++) for (let dj = -3; dj <= 3; dj++) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < this.gx && b < this.gz && Ly.foot[a + b * this.gx]) { near = true; break; } }
        if (near) { best = L; by = Ly.y; }
      }
      return best;
    }
    return 0;
  }
  // стоит на марше лестницы: { l — переход, t — доля пути от низа (0) к верху (1) } или null
  // Ось перехода — ломаная pts (у лестниц с площадкой три-четыре точки); t — доля длины оси.
  onRamp(p) {
    if (!this.links.length || !p) return null;
    const y = p.y || 0;
    let best = null, bs = Infinity;
    for (const l of this.links) {
      // с первой ступени до последней (концы перехода — в 0,45 м от марша): на первой ступени враг ещё «на земле»,
      // а клетка под ним занята маршем — путь начинался с клетки позади, и передний шёл назад в очередь
      if (y < Math.min(l.pa.y, l.pb.y) + 0.15 || y > Math.max(l.pa.y, l.pb.y) + 0.3) continue;
      for (let k = 0; k < l.pts.length - 1; k++) {
        const A = l.pts[k], B = l.pts[k + 1], dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz; if (L2 < 0.01) continue;
        const ts = clamp(((p.x - A.x) * dx + (p.z - A.z) * dz) / L2, 0, 1), t = (l.cum[k] + ts * Math.sqrt(L2)) / l.len; if (t < 0.04 || t > 0.96) continue;
        const side = Math.hypot(p.x - A.x - dx * ts, p.z - A.z - dz * ts); if (side > l.hw || side >= bs) continue;
        if (Math.abs(y - (A.y + (B.y - A.y) * ts)) > 0.7) continue;
        best = { l, t }; bs = side;
      }
    }
    return best;
  }
  // точка оси перехода на расстоянии s от низа
  linkAt(l, s) {
    s = clamp(s, 0, l.len); let k = 0; while (k < l.pts.length - 2 && l.cum[k + 1] < s) k++;
    const A = l.pts[k], B = l.pts[k + 1], sl = l.cum[k + 1] - l.cum[k], ts = sl > 1e-6 ? (s - l.cum[k]) / sl : 0;
    return new THREE.Vector3(A.x + (B.x - A.x) * ts, A.y + (B.y - A.y) * ts, A.z + (B.z - A.z) * ts);
  }
  // на марше держаться середины: направление на точку оси марша в 0,7 м впереди к следующей точке пути.
  // Капсула, идущая с краю, задевает головой край проёма в перекрытии и встаёт посреди лестницы
  rampAim(pos, next) {
    const r = next && this.onRamp(pos); if (!r) return null;
    const l = r.l; let si = -1, bd = 0.6;
    for (let k = 0; k < l.pts.length; k++) { const d = Math.hypot(next.x - l.pts[k].x, next.z - l.pts[k].z); if (d < bd) { bd = d; si = l.cum[k]; } }
    if (si < 0) return null;
    const s = r.t * l.len, q = this.linkAt(l, si > s ? Math.min(si, s + 0.7) : Math.max(si, s - 0.7));
    const v = new THREE.Vector3(q.x - pos.x, 0, q.z - pos.z); if (v.lengthSq() < 1e-4) return null;
    return v.normalize();
  }
  okL(L, i, j) { if (i < 0 || j < 0 || i >= this.gx || j >= this.gz) return false; return !this.layers[L].hard[i + j * this.gx]; }
  // клетка под точкой проходима на её этаже (у земли — как ok)
  okAt(p, soft = true) {
    const [i, j] = this.cell(p.x, p.z), L = this.layerOf(p); if (!L) return this.ok(i, j, soft);
    return this.okL(L, i, j) && !(soft && this.layers[L].soft[i + j * this.gx]);
  }
  // у входа на марш (снизу или сверху): здесь не стоять, иначе пробка на лестнице
  nearLinkEnd(p, r = 1.3) {
    for (const l of this.links) for (const q of [l.pa, l.pb]) if (Math.abs((p.y || 0) - q.y) < 1 && Math.hypot(p.x - q.x, p.z - q.z) < r) return true;
    return !!this.onRamp(p);
  }
  // разные этажи (сетка путей по слоям): плоское расстояние тут обманывает — она прямо над головой
  otherFloor(a, b) { return this.multi && this.layerOf(a) !== this.layerOf(b); }
  // ближайшая проходимая клетка слоя (номер клетки или −1)
  freeNear(L, x, z, R = 4) {
    const [i, j] = this.cell(x, z);
    for (let r = 0; r <= R; r++) for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) if (Math.max(Math.abs(di), Math.abs(dj)) === r && this.okL(L, i + di, j + dj)) return i + di + (j + dj) * this.gx;
    return -1;
  }
  lineFreeL(L, a, b) {
    let [x0, y0] = a, [x1, y1] = b; const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx - dy;
    const S = this.layers[L].soft;
    for (let k = 0, K = this.gx + this.gz + 4; k < K; k++) { if (!this.okL(L, x0, y0) || S[x0 + y0 * this.gx]) return false; if (x0 === x1 && y0 === y1) return true; const e2 = 2 * e; if (e2 > -dy) { e -= dy; x0 += sx; } if (e2 < dx) { e += dx; y0 += sy; } }
    return true;
  }
  // A* по слоям: соседи на своём этаже + переходы по лестницам. Клетка у стены («мягкая») не запрещена, а дороже:
  // иначе дверь в 1 м шириной (две клетки) закрыта полностью
  pathML(from, to, cost = null) {
    const NN = this.gx * this.gz, gx = this.gx, NL = this.layers.length;
    // цель на марше (услышали взрыв на ступенях) — ближайший конец марша; иначе это была клетка этажа под маршем
    const rt = this.onRamp(to);
    const ti = rt ? (rt.t > 0.5 ? rt.l.nb : rt.l.na) : (() => { const L = this.layerOf(to), k = this.freeNear(L, to.x, to.z, 8); return k < 0 ? -1 : L * NN + k; })();
    if (ti < 0) return null;
    const tk = ti % NN, M = NN * NL;
    // старт: клетка своего этажа; стоит на марше — оба конца марша (вверх или вниз, что короче), иначе путь
    // начинался с клетки рядом с лестницей, и враг шагал с марша вбок
    const seeds = [], ramp = this.onRamp(from);
    if (ramp) { const l = ramp.l, s = ramp.t * l.len;
      // точки оси от места на марше до конца: вниз — назад к низу, вверх — дальше к верху
      seeds.push([l.na, ramp.t * l.cost, l.pts.filter((q, k) => l.cum[k] < s - 0.05).reverse()], [l.nb, (1 - ramp.t) * l.cost, l.pts.filter((q, k) => l.cum[k] > s + 0.05)]); }
    else { const La = this.layerOf(from), sk = this.freeNear(La, from.x, from.z, 8); if (sk < 0) return null; seeds.push([La * NN + sk, 0, null]); }
    if (!this._MG || this._MG.length !== M) { this._MG = new Float32Array(M); this._MF = new Float32Array(M); this._MP = new Int32Array(M); this._MV = new Int32Array(M); this._Ms = new Uint32Array(M); this._Mc = new Uint32Array(M); this._MH = new Int32Array(M * 2 + 16); this._Mgen = 0; }
    const gen = ++this._Mgen, G = this._MG, F = this._MF, P = this._MP, V = this._MV, seen = this._Ms, closed = this._Mc, H = this._MH;
    const tI = tk % gx, tJ = (tk / gx) | 0;
    const hh = (n) => { const k = n % NN, dx = Math.abs(k % gx - tI), dz = Math.abs(((k / gx) | 0) - tJ); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    let hn = 0;
    const push = (n) => { let i = hn++; while (i > 0) { const p = (i - 1) >> 1; if (F[H[p]] <= F[n]) break; H[i] = H[p]; i = p; } H[i] = n; };
    const pop = () => { const top = H[0], last = H[--hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && F[H[c + 1]] < F[H[c]]) c++; if (F[H[c]] >= F[last]) break; H[i] = H[c]; i = c; } H[i] = last; return top; };
    const relax = (cur, n, g, via) => { if (closed[n] === gen) return; if (seen[n] !== gen || g < G[n]) { seen[n] = gen; G[n] = g; P[n] = cur; V[n] = via; F[n] = g + hh(n); if (hn < H.length) push(n); } };
    for (const [n, g] of seeds) { seen[n] = gen; G[n] = g; P[n] = -1; V[n] = -1; F[n] = g + hh(n); push(n); }
    const maxIt = 8000 + M / 3;
    let it = 0, found = seeds.some((q) => q[0] === ti);
    while (hn && it++ < maxIt) {
      const cur = pop();
      if (closed[cur] === gen) continue;
      if (cur === ti) { found = true; break; }
      closed[cur] = gen;
      const L = (cur / NN) | 0, k = cur % NN, ci = k % gx, cj = (k / gx) | 0, S = this.layers[L].soft;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue; const ni = ci + di, nj = cj + dj;
        if (!this.okL(L, ni, nj)) continue;
        if (di && dj && (!this.okL(L, ci + di, cj) || !this.okL(L, ci, cj + dj))) continue;
        const nk = ni + nj * gx;
        relax(cur, L * NN + nk, G[cur] + (di && dj ? 1.414 : 1) + (S[nk] ? 2 : 0) + (cost && !L ? cost(ni, nj) : 0), -1);
      }
      const ls = this.linkOf.get(cur); if (ls) for (const li of ls) { const l = this.links[li], n = l.na === cur ? l.nb : l.na; relax(cur, n, G[cur] + l.cost, li); }
    }
    if (!found) return null;
    const nodes = []; let c = ti; while (c !== -1 && nodes.length < M) { nodes.push(c); c = P[c]; }
    nodes.reverse();
    // куски по этажам — «тянем нить» на каждом; на стыке — низ и верх марша
    const out = [];
    { const sd = seeds.find((q) => q[0] === nodes[0]); if (sd && sd[2]) for (const q of sd[2]) out.push(q.clone()); }
    let a = 0;
    while (a < nodes.length - 1) {
      let e = a; const L = (nodes[a] / NN) | 0; while (e + 1 < nodes.length && ((nodes[e + 1] / NN) | 0) === L && V[nodes[e + 1]] < 0) e++;
      const cells = nodes.slice(a, e + 1).map((n) => { const k = n % NN; return [k % gx, (k / gx) | 0]; });
      let q = 0; while (q < cells.length - 1) { let r = cells.length - 1; while (r > q + 1 && !this.lineFreeL(L, cells[q], cells[r])) r--; out.push(this.center(...cells[r]).setY(this.layers[L].y)); q = r; }
      if (e + 1 < nodes.length) { const l = this.links[V[nodes[e + 1]]], up = l.na === nodes[e]; for (const q of up ? l.pts : [...l.pts].reverse()) out.push(q.clone()); }
      a = e + 1;
    }
    return out;
  }
  cell(x, z) { return [clamp(Math.floor((x + this.hw) / CELL), 0, this.gx - 1), clamp(Math.floor((z + this.hd) / CELL), 0, this.gz - 1)]; }
  center(i, j) { return new THREE.Vector3(-this.hw + (i + 0.5) * CELL, 0, -this.hd + (j + 0.5) * CELL); }
  ok(i, j, soft = true) { if (i < 0 || j < 0 || i >= this.gx || j >= this.gz) return false; return !(soft ? this.soft : this.hard)[i + j * this.gx]; }
  nearestFree(i, j) {
    if (this.ok(i, j)) return [i, j];
    for (let r = 1; r < 8; r++) for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) if (Math.abs(di) === r || Math.abs(dj) === r) if (this.ok(i + di, j + dj)) return [i + di, j + dj];
    return [i, j];
  }
  lineFree(a, b) { // Брезенхэм по сетке
    let [x0, y0] = a, [x1, y1] = b; const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx - dy;
    for (let k = 0, K = this.gx + this.gz + 4; k < K; k++) { if (!this.ok(x0, y0)) return false; if (x0 === x1 && y0 === y1) return true; const e2 = 2 * e; if (e2 > -dy) { e -= dy; x0 += sx; } if (e2 < dx) { e += dx; y0 += sy; } }
    return true;
  }
  // буферы поиска — на всю сетку один раз; «посещено» отмечается номером поиска, без заливки массивов
  bufs() {
    const N = this.gx * this.gz;
    if (!this._G || this._G.length !== N) { this._G = new Float32Array(N); this._F = new Float32Array(N); this._P = new Int32Array(N); this._seen = new Uint32Array(N); this._closed = new Uint32Array(N); this._heap = new Int32Array(N * 2 + 16); this._gen = 0; }
    if (++this._gen > 4e9) { this._seen.fill(0); this._closed.fill(0); this._gen = 1; }
    return this._gen;
  }
  // A* с двоичной кучей: годится и для больших карт (лимит шагов растёт с сеткой);
  // cost(i,j) — доп. стоимость клетки (например, «видно игроку» для фланга)
  path(from, to, cost = null) {
    if (this.multi) return this.pathML(from, to, cost);
    const s = this.nearestFree(...this.cell(from.x, from.z)), t = this.nearestFree(...this.cell(to.x, to.z));
    const gen = this.bufs(), G = this._G, F = this._F, P = this._P, seen = this._seen, closed = this._closed, H = this._heap, gx = this.gx;
    const si = s[0] + s[1] * gx, ti = t[0] + t[1] * gx;
    let hn = 0;
    const push = (n) => { let i = hn++; H[i] = n; while (i > 0) { const p = (i - 1) >> 1; if (F[H[p]] <= F[n]) break; H[i] = H[p]; i = p; } H[i] = n; };
    const pop = () => { const top = H[0], last = H[--hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && F[H[c + 1]] < F[H[c]]) c++; if (F[H[c]] >= F[last]) break; H[i] = H[c]; i = c; } H[i] = last; return top; };
    seen[si] = gen; G[si] = 0; P[si] = -1; F[si] = this.h(s, t); push(si);
    const maxIt = Math.min(gx * this.gz, 6000 + gx * this.gz / 4);
    let it = 0, found = si === ti;
    while (hn && it++ < maxIt) {
      const cur = pop();
      if (closed[cur] === gen) continue;
      if (cur === ti) { found = true; break; }
      closed[cur] = gen;
      const ci = cur % gx, cj = (cur / gx) | 0;
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue; const ni = ci + di, nj = cj + dj;
        if (!this.ok(ni, nj)) continue;
        if (di && dj && (!this.ok(ci + di, cj) || !this.ok(ci, cj + dj))) continue;
        const n = ni + nj * gx; if (closed[n] === gen) continue;
        const g = G[cur] + (di && dj ? 1.414 : 1) + (cost ? cost(ni, nj) : 0);
        if (seen[n] !== gen || g < G[n]) { seen[n] = gen; G[n] = g; P[n] = cur; F[n] = g + this.h([ni, nj], t); if (hn < H.length) push(n); }
      }
    }
    if (!found) return null;
    const cells = []; let c = ti; while (c !== -1 && cells.length < gx * this.gz) { cells.push([c % gx, (c / gx) | 0]); if (c === si) break; c = P[c]; }
    cells.reverse();
    // сглаживание: тянем нить
    const out = []; let a = 0;
    while (a < cells.length - 1) { let b = cells.length - 1; while (b > a + 1 && !this.lineFree(cells[a], cells[b])) b--; out.push(this.center(...cells[b])); a = b; }
    return out;
  }
  h(a, b) { const dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); }
  // поле потоков к цели (для стай ближнего боя); на больших картах — в радиусе FLOW_R клеток от цели
  // key — чья цель (0 — Санко, id спутницы): у стаи на спутницу своё поле, иначе обе стаи бежали бы к одной
  flowTo(target, key = 0) {
    const F = (this.flows ||= new Map()), c = F.get(key);
    if (c && W.time - c.t < 0.25) return c.D;
    const N = this.gx * this.gz, FLOW_R = 220;
    const D = c && c.D.length === N ? c.D : new Float32Array(N); D.fill(1e9);
    const [ti, tj] = this.nearestFree(...this.cell(target.x, target.z)); const t = ti + tj * this.gx;
    const q = this._q && this._q.length >= N ? this._q : (this._q = new Int32Array(N));
    D[t] = 0; q[0] = t; let h = 0, tl = 1;
    while (h < tl) {
      const cur = q[h++]; if (D[cur] >= FLOW_R) continue; const ci = cur % this.gx, cj = (cur / this.gx) | 0;
      for (let k = 0; k < 4; k++) { const ni = ci + (k === 0 ? 1 : k === 1 ? -1 : 0), nj = cj + (k === 2 ? 1 : k === 3 ? -1 : 0); if (!this.ok(ni, nj)) continue; const n = ni + nj * this.gx; if (D[n] > D[cur] + 1) { D[n] = D[cur] + 1; q[tl++] = n; } }
    }
    F.set(key, { D, t: W.time }); return D;
  }
  flowDir(pos, target, key = 0) {
    const D = this.flowTo(target, key); const [i, j] = this.cell(pos.x, pos.z);
    let best = null, bv = D[i + j * this.gx];
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const ni = i + di, nj = j + dj; if (!this.ok(ni, nj)) continue; const v = D[ni + nj * this.gx] + (di && dj ? 0.41 : 0); if (v < bv) { bv = v; best = [ni, nj]; } }
    // вне радиуса поля — прямо к цели
    if (!best) return bv >= 1e9 ? new THREE.Vector3(target.x - pos.x, 0, target.z - pos.z).normalize() : null;
    return this.center(...best).sub(new THREE.Vector3(pos.x, 0, pos.z)).setY(0).normalize();
  }
  randomFree(minDistFrom = null, minD = 0) {
    for (let k = 0; k < 200; k++) { const i = 1 + Math.floor(Math.random() * (this.gx - 2)), j = 1 + Math.floor(Math.random() * (this.gz - 2)); if (!this.ok(i, j)) continue; const c = this.center(i, j); if (minDistFrom && c.distanceTo(minDistFrom) < minD) continue; return c; }
    return new THREE.Vector3();
  }
}

// ---------------------------------------------------------------- этажи зданий
// Сетка этажа — той же клетки и тех же размеров, что у земли. Клетка проходима, если луч сверху вниз попадает в пол
// этажа на его высоте: стены, мебель, ступени, перила его перехватывают. Пять лучей на клетку (центр и края):
// перегородка лежит на линии сетки, между центрами клеток. Лестница сшивает низ марша (этаж f) и верх (f + 1)
const PROBE = [[0, 0], [0.22, 0], [-0.22, 0], [0, 0.22], [0, -0.22]];
function inflate(hard, gx, gz) {
  const soft = new Uint8Array(hard.length);
  for (let i = 1; i < gx - 1; i++) for (let j = 1; j < gz - 1; j++) { let n = 0; for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) n += hard[(i + di) + (j + dj) * gx]; soft[i + j * gx] = n > 0 ? 1 : 0; }
  return soft;
}
function buildFloors(N, list) {
  const P = W.phys; if (P.world.updateSceneQueries) { try { P.world.updateSceneQueries(); } catch (e) { } }
  const gx = N.gx, gz = N.gz, NN = gx * gz, O = new THREE.Vector3(), DN = new THREE.Vector3(0, -1, 0);
  const floorAt = (x, z, Y) => { const h = P.ray(O.set(x, Y + 1.7, z), DN, 2.1, GROUPS.rayWorld); return !!h && h.normal.y > 0.6 && Math.abs(h.point.y - Y) < 0.16; };
  for (const nf of list) {
    const { b, x, z, th } = nf, y0 = nf.y || 0, c = Math.round(Math.cos(th)), s = Math.round(Math.sin(th));
    const toL = (wx, wz) => { const dx = wx - x, dz = wz - z; return [dx * c - dz * s, dx * s + dz * c]; };
    const toW = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    const ids = [0];
    for (let f = 1; f < b.floors.length; f++) {
      const G = floorGrid(b, f); if (!G) { ids.push(-1); continue; }
      const Y = y0 + floorY(b, f);
      // проёмы: след лестниц снизу (прямая, Г, П) и вырезы в полу (автор 2026-12-08)
      const holes = (b.stairs || []).filter((q) => q.f === f - 1).flatMap((q) => stairPlan(b, q).rects), CM = cutMask(b, f, G);
      const foot = new Uint8Array(NN), hard = new Uint8Array(NN).fill(1);
      for (let j = 1; j < gz - 1; j++) for (let i = 1; i < gx - 1; i++) {
        const wx = -N.hw + (i + 0.5) * CELL, wz = -N.hd + (j + 0.5) * CELL, [lx, lz] = toL(wx, wz), gi = Math.floor((lx - G.x0) / BG), gj = Math.floor((lz - G.z0) / BG);
        if (G.at(gi, gj) < 0) continue;
        foot[i + j * gx] = 1;
        if (CM && CM[gi + gj * G.gx]) continue;
        if (holes.some((h) => lx > h[0] && lx < h[1] && lz > h[2] && lz < h[3])) continue;
        let ok = true; for (const [ox, oz] of PROBE) if (!floorAt(wx + ox, wz + oz, Y)) { ok = false; break; }
        if (ok) hard[i + j * gx] = 0;
      }
      N.layers.push({ y: Y, foot, hard, soft: inflate(hard, gx, gz) });
      ids.push(N.layers.length - 1);
    }
    for (const q of b.stairs || []) {
      if (q.f + 1 >= b.floors.length) continue;
      const La = ids[q.f], Lb = ids[q.f + 1]; if (La == null || La < 0 || Lb == null || Lb < 0) continue;
      // ось лестницы — ломаная: подход снизу, площадка (у Г и П), сход наверху
      const SP = stairPlan(b, q), Y0 = y0 + floorY(b, q.f), pts = SP.path.map(([lx, lz, hh]) => { const [px, pz] = toW(lx, lz); return new THREE.Vector3(px, Y0 + hh, pz); });
      const pa = pts[0], pb = pts[pts.length - 1]; pb.y = y0 + floorY(b, q.f + 1);
      const ka = N.freeNear(La, pa.x, pa.z, 3), kb = N.freeNear(Lb, pb.x, pb.z, 3); if (ka < 0 || kb < 0) continue;
      const cum = [0]; for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z));
      const li = N.links.length, len = cum[cum.length - 1];
      N.links.push({ na: La * NN + ka, nb: Lb * NN + kb, pa, pb, pts, cum, len, hw: Math.max(0.8, SP.D.w / 2 + 0.3), cost: len / CELL + 1 });
      for (const n of [La * NN + ka, Lb * NN + kb]) (N.linkOf.get(n) || N.linkOf.set(n, []).get(n)).push(li);
    }
  }
}

// ---------------------------------------------------------------- укрытия
const EYE = new THREE.Vector3();
export function findCover(e, threat, o = {}) {
  const nav = W.nav; if (!nav) return null;
  const [ci, cj] = nav.cell(e.pos.x, e.pos.z);
  // укрытие ищем на своём этаже (слой сетки путей); у земли — как раньше
  const L = nav.layerOf(e.pos), LH = nav.layers[L].hard, LY = nav.layers[L].y;
  const R = o.radius ?? 12;
  let best = null, bs = -1e9;
  EYE.copy(threat).setY((threat.y || 0) + 1.45);
  for (let k = 0; k < (o.samples ?? 22); k++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * R;
    const i = Math.round(ci + Math.cos(a) * r / CELL), j = Math.round(cj + Math.sin(a) * r / CELL);
    if (L ? !nav.okL(L, i, j) || nav.layers[L].soft[i + j * nav.gx] : !nav.ok(i, j)) continue;
    // рядом с препятствием?
    let adj = false; for (let di = -2; di <= 2 && !adj; di++) for (let dj = -2; dj <= 2; dj++) if (i + di >= 0 && j + dj >= 0 && i + di < nav.gx && j + dj < nav.gz && LH[(i + di) + (j + dj) * nav.gx]) { adj = true; break; }
    if (!adj) continue;
    const c = nav.center(i, j).setY(LY);
    const dT = c.distanceTo(threat);
    if (dT < (o.minRange ?? 4)) continue;
    const low = c.clone().setY(LY + (o.hide ? 1.2 : .9));
    const hidden = !W.phys.los(EYE, low, GROUPS.rayWorld);
    if (!hidden && !o.allowOpen) continue;
    // можно ли высунуться и стрелять
    const side = new THREE.Vector3().subVectors(threat, c).setY(0).normalize();
    const perp = new THREE.Vector3(-side.z, 0, side.x);
    let peek = false;
    for (const s of [-1, 1]) { const q = c.clone().addScaledVector(perp, s * 0.8).setY(LY + 1.3); if (W.phys.los(EYE, q, GROUPS.rayWorld)) { peek = true; break; } }
    if (!peek) { const q = c.clone().setY(LY + 1.5); if (W.phys.los(EYE, q, GROUPS.rayWorld)) peek = true; }
    let s = (hidden ? 8 : 0) + (o.hide ? (peek ? 0 : 5) : (peek ? 5 : -2)) - c.distanceTo(e.pos) * 0.35 - Math.abs(dT - (o.pref ?? 10)) * 0.4;
    // разносим отряд
    for (const a2 of W.enemies) if (a2 !== e && !a2.dead && a2.goal) { const dd = a2.goal.distanceTo(c); if (dd < 2.5) s -= (2.5 - dd) * 4; }
    // фланг: угол относительно взгляда игрока
    if (o.flank && W.player) { const pf = W.player.forward(); const to = c.clone().sub(threat).setY(0).normalize(); s += (1 - to.dot(pf)) * 4; }
    // в прицеле игрока — плохо
    if (W.player) { const pf = W.player.aimDir; const to = c.clone().sub(W.player.pos).setY(0).normalize(); if (to.dot(pf) > 0.95) s -= 4; }
    if (s > bs) { bs = s; best = c; }
  }
  return best;
}

// ---------------------------------------------------------------- директор отряда
export const director = {
  tokens: 0, maxTokens: 2, holders: new Set(), lastBark: 0, playerStillT: 0, campT: 0, campPos: null, grenAt: 0, playerLastPos: new THREE.Vector3(), playerHiddenT: 0, alert: false, flanker: null, commanderAlive: false,
  reset(zoneIdx) { this.holders.clear(); this.maxTokens = 2 + Math.floor(zoneIdx / 2); this.lastBark = 0; this.alert = false; this.flanker = null; this.playerStillT = 0; this.playerHiddenT = 0; this.campT = 0; this.campPos = null; this.grenAt = 0; },
  update(dt) {
    const p = W.player; if (!p) return;
    const moved = p.pos.distanceTo(this.playerLastPos);
    this.playerStillT = moved < 0.6 * dt * 10 ? this.playerStillT + dt : 0;
    this.playerLastPos.copy(p.pos);
    // «засела»: Санко держится в круге 3 м — campT растёт; вышла из круга — круг переезжает к ней (Двойка V2 выкуривает гранатой)
    const hp = (W.heroRef || p).pos;
    if (!this.campPos || hp.distanceTo(this.campPos) > 3) { (this.campPos ||= new THREE.Vector3()).copy(hp); this.campT = 0; } else this.campT += dt;
    // токены освобождаются у мёртвых
    for (const h of [...this.holders]) if (h.dead || !W.enemies.includes(h)) this.holders.delete(h);
    this.commanderAlive = W.enemies.some((e) => !e.dead && e.def.role === 'commander');
    const max = this.maxTokens + (this.commanderAlive ? 1 : 0);
    this.cap = max;
    // фланкер — один, лучше всего «Эхо» или стрелок
    if (!this.flanker || this.flanker.dead) {
      const c = W.enemies.filter((e) => !e.dead && e.aware && (e.def.role === 'rifleman' || e.def.role === 'blade'));
      this.flanker = c.length > 1 ? c[1] : null;
      if (this.flanker) this.bark(this.flanker, 'flank');
    }
    // все ли потеряли игрока
    const seeing = W.enemies.some((e) => !e.dead && e.seesPlayer);
    this.playerHiddenT = seeing ? 0 : this.playerHiddenT + dt;
  },
  request(e) { if (this.holders.has(e)) return true; if (this.holders.size < this.cap) { this.holders.add(e); return true; } return false; },
  release(e) { this.holders.delete(e); },
  alertAll(pos) {
    if (!this.alert) { this.alert = true; emit('combatStart'); }
    for (const e of W.enemies) if (!e.dead) e.notice(pos, true);
  },
  bark(e, kind, force = false) {
    if (!e || e.dead) return;
    if (!force && W.time - this.lastBark < 1.6) return;
    const lines = BARKS[kind]; if (!lines) return;
    this.lastBark = W.time;
    emit('subtitle', e.def.nm, pick(lines), e);
  },
};
const BARKS = {
  spot: ['Цель обнаружена!', 'Вон она!', 'Контакт!', 'Объект в зоне!', 'Нарушитель!'],
  lost: ['Потеряли цель.', 'Где она?', 'Ушла с радаров.', 'Проверить сектор.'],
  search: ['Прочёсываем.', 'Она где-то рядом.', 'Слышу шаги...'],
  reload: ['Перезаряжаюсь!', 'Прикройте, меняю магазин!', 'Пусто!'],
  pushReload: ['Она перезаряжается — давим!', 'Пустая! Вперёд!', 'Сейчас!'],
  flank: ['Обхожу слева!', 'Захожу с фланга!', 'Держите её, я обойду!'],
  grenade: ['Граната!', 'Выкуриваю!', 'Лови подарок!'],
  hurt: ['Меня задели!', 'Повреждение корпуса!', 'Ай!', 'Охладитель течёт!'],
  ally: ['Минус один!', 'Юнит потерян!', 'Её не взять в лоб!', 'Отходим!'],
  heal: ['Ремонтирую!', 'Держись, латаю!', 'Восстанавливаю контур!'],
  suppress: ['Прижимаю огнём!', 'Не давайте ей высунуться!'],
  scream: ['ААААААА!', 'ТРЕВОГА!'],
  retreat: ['Отступаю!', 'Нужен ремонт!'],
  hiding: ['Она засела за укрытием.', 'Не высовывается...'],
};
