// Генерация этажа-зоны — перенос generateFloor() из старой игры:
// сетка комнат 11×11, BFS-дистанции, тупики под босса/лавку/сокровищницу,
// спецкомнаты по весам с лимитами классов, секретки в изолированных слотах.
import { RNG, rand, randi, pick, shuffle, clamp } from './util.js';

export const GW = 11, GH = 11;
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // N E S W
export const OPP = [2, 3, 0, 1];

export const SPECIAL_ROOMS = [
  { t: 'arena', w: 36, max: 2, cls: 'trial' }, { t: 'champion', w: 30, max: 1, cls: 'trial' },
  { t: 'nest', w: 24, max: 1, cls: 'trial' }, { t: 'duel', w: 24, max: 1, cls: 'trial' },
  { t: 'switches', w: 24, max: 1, cls: 'trial' }, { t: 'hives', w: 22, max: 1, cls: 'trial' },
  { t: 'timedfight', w: 18, max: 1, cls: 'trial' }, { t: 'mutator', w: 20, max: 1, cls: 'trial' },
  { t: 'columns', w: 16, max: 2, cls: 'fight' }, { t: 'corridor', w: 14, max: 1, cls: 'fight' },
  { t: 'mystery', w: 15, max: 1, cls: 'reward' }, { t: 'vault', w: 12, max: 1, cls: 'reward' },
  { t: 'trap', w: 12, max: 1, cls: 'reward' }, { t: 'sacrifice', w: 10, max: 1, cls: 'reward' },
  { t: 'vending', w: 22, max: 2, cls: 'trade' }, { t: 'quiet', w: 8, max: 1, cls: 'rest' },
];
const CLASS_CAP = { trial: 99, fight: 3, reward: 1, trade: 2, rest: 1 };
// оружейный прилавок (wshop) — тоже лавка: на этаже лавка одна (game.js oneLavka), поэтому здесь только мастерская
const WEAPON_ROOMS = ['forge'];
export const COMBAT_TYPES = new Set(['normal', 'lshape', 'tshape', 'cross', 'colonnade', 'columns', 'corridor', 'vault', 'mini', 'duel', 'champion', 'arena', 'mutator', 'nest', 'hives', 'switches', 'timedfight', 'trap', 'boss']);
export const PEACE_TYPES = new Set(['transit', 'tut', 'start', 'point', 'shop', 'treasure', 'mystery', 'secret', 'wshop', 'vending', 'sacrifice', 'quiet', 'forge', 'augment']);

function pickSpecialType(used, clsUsed) {
  const av = SPECIAL_ROOMS.filter((s) => (used[s.t] || 0) < s.max && (clsUsed[s.cls] || 0) < (CLASS_CAP[s.cls] ?? 99));
  if (!av.length) return null;
  let tot = 0; for (const s of av) tot += s.w;
  let r = RNG() * tot; for (const s of av) { r -= s.w; if (r <= 0) return s.t; }
  return av[av.length - 1].t;
}

function assignRoles(cells) {
  const list = [...cells.values()].filter((c) => c.type === 'normal');
  const dead = (arr) => arr.filter((c) => c.doors.filter(Boolean).length === 1);
  const de = dead(list);
  const boss = (de.length ? de : list).slice().sort((a, b) => b.dist - a.dist)[0]; boss.type = 'boss';
  const rest = list.filter((c) => c !== boss);
  const shop = dead(rest).length ? pick(dead(rest)) : pick(rest); shop.type = 'shop';
  const rest2 = rest.filter((c) => c !== shop);
  const tre = dead(rest2).length ? pick(dead(rest2)) : pick(rest2); tre.type = 'treasure';
  { const pool = list.filter((c) => c.type === 'normal'); if (pool.length && RNG() < 0.25) pick(pool).type = 'augment'; }
  let normals = shuffle(list.filter((c) => c.type === 'normal'));
  const totalFree = normals.length;
  const normalCount = Math.max(1, Math.round(totalFree * rand(0.5, 0.6)));
  const shapes = ['lshape', 'tshape', 'cross', 'colonnade'];
  for (let i = 0; i < normalCount && i < totalFree; i++) normals[i].type = RNG() < 0.2 ? 'mini' : RNG() < 0.55 ? 'normal' : pick(shapes);
  const used = {}, clsUsed = {};
  let wIdx = -1;
  if (totalFree > normalCount) { wIdx = normalCount; const wt = pick(WEAPON_ROOMS); normals[wIdx].type = wt; used[wt] = 1; }
  for (let i = normalCount; i < totalFree; i++) {
    if (i === wIdx) continue;
    const t = pickSpecialType(used, clsUsed);
    if (!t) { normals[i].type = 'normal'; continue; }
    normals[i].type = t; used[t] = (used[t] || 0) + 1;
    const d = SPECIAL_ROOMS.find((s) => s.t === t); if (d) clsUsed[d.cls] = (clsUsed[d.cls] || 0) + 1;
  }
}

// Один этаж башни. Центральное ядро, четыре угловых кабинета и 20 фасадов.
// Тайники входят в 25 клеток. До открытия соседние проёмы скрыты.
export function generateOffice() {
  const x = Math.floor(GW / 2), y = Math.floor(GH / 2);
  const cells = new Map(), key = (i,j) => i + ',' + j;
  const corners = shuffle([[-2,-2], [2,-2], [-2,2], [2,2]]);
  const hidden = corners.slice(0, RNG() < .5 ? 1 : 2);
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    const type = !i && !j ? 'start' : hidden.some(([u,v]) => u === i && v === j) ? 'secret' : 'normal';
    cells.set(key(x+i,y+j), { x:x+i, y:y+j, dist:Math.abs(i)+Math.abs(j), type, doors:[], secret:[] });
  }
  for (const c of cells.values()) {
    c.doors = DIRS.map(([dx,dy],s) => {
      const n = cells.get(key(c.x+dx,c.y+dy));
      if (n?.type === 'secret') { c.secret.push(s); return false; }
      return !!n;
    });
  }
  // Спуск на B1 занимает одну внутреннюю клетку. Все внешние окна остаются.
  const [dx,dy] = pick([[-1,-1],[1,-1],[-1,1],[1,1]]);
  cells.get(key(x+dx,y+dy)).type='point';
  assignRoles(cells);
  for (const c of cells.values()) prepCell(c);
  return { cells, key, start:{x,y}, officeGrid:true };
}

export function generateFloor(zoneIdx, opts = {}) {
  if (opts.office) return generateOffice();
  const secretCount = 1 + (RNG() < 0.5 ? 1 : 0);
  // комнат больше с каждой зоной глубже — как в первой SCAPEGOAT: 13 + (этаж−1)·(2…5), до 25 вместе с тайниками
  const target = clamp(13 + (zoneIdx - 1) * randi(2, 5), 13, 25 - secretCount);
  const cx = Math.floor(GW / 2), cy = Math.floor(GH / 2);
  const cells = new Map(); const key = (x, y) => x + ',' + y;
  cells.set(key(cx, cy), { x: cx, y: cy, doors: [false, false, false, false], type: 'start' });
  const startNb = () => { let n = 0; for (const d of DIRS) if (cells.has(key(cx + d[0], cy + d[1]))) n++; return n; };
  const blockedByStart = (nx, ny) => Math.abs(nx - cx) + Math.abs(ny - cy) === 1 && startNb() >= 3;
  const queue = [[cx, cy]]; let guard = 0;
  while (cells.size < target && guard++ < 3000) {
    if (!queue.length) { for (const c of cells.values()) queue.push([c.x, c.y]); shuffle(queue); }
    const [x, y] = queue[randi(0, queue.length - 1)];
    for (const d of shuffle([0, 1, 2, 3])) {
      const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH || cells.has(key(nx, ny)) || blockedByStart(nx, ny)) continue;
      let nb = 0; for (const dd of DIRS) if (cells.has(key(nx + dd[0], ny + dd[1]))) nb++;
      if (nb > 1 && RNG() < 0.8) continue;
      if (RNG() < 0.35) continue;
      cells.set(key(nx, ny), { x: nx, y: ny, doors: [false, false, false, false], type: 'normal' });
      queue.push([nx, ny]);
      if (cells.size >= target) break;
    }
  }
  // добор
  let g2 = 0;
  while (cells.size < target && g2++ < 4000) {
    const spots = [];
    for (const c of cells.values()) for (let d = 0; d < 4; d++) {
      const nx = c.x + DIRS[d][0], ny = c.y + DIRS[d][1];
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH || cells.has(key(nx, ny)) || blockedByStart(nx, ny)) continue;
      spots.push([nx, ny]);
    }
    if (!spots.length) break;
    const [nx, ny] = pick(spots); cells.set(key(nx, ny), { x: nx, y: ny, doors: [false, false, false, false], type: 'normal' });
  }
  for (const c of cells.values()) for (let d = 0; d < 4; d++) if (cells.has(key(c.x + DIRS[d][0], c.y + DIRS[d][1]))) c.doors[d] = true;
  // BFS от старта
  const start = cells.get(key(cx, cy)); start.dist = 0; const bq = [start];
  while (bq.length) { const c = bq.shift(); for (let d = 0; d < 4; d++) { if (!c.doors[d]) continue; const n = cells.get(key(c.x + DIRS[d][0], c.y + DIRS[d][1])); if (n && n.dist === undefined) { n.dist = c.dist + 1; bq.push(n); } } }
  assignRoles(cells);
  // секретки: слот граничит только с хозяином, вход — взрывом стены
  const hosts = shuffle([...cells.values()].filter((c) => ['normal', 'shop', 'treasure', 'lshape', 'mini'].includes(c.type)));
  let made = 0;
  for (const host of hosts) {
    if (made >= secretCount) break;
    for (const d of shuffle([0, 1, 2, 3])) {
      const sx = host.x + DIRS[d][0], sy = host.y + DIRS[d][1];
      if (sx < 0 || sy < 0 || sx >= GW || sy >= GH || cells.has(key(sx, sy))) continue;
      let iso = true; for (const dd of DIRS) { const ax = sx + dd[0], ay = sy + dd[1]; if ((ax !== host.x || ay !== host.y) && cells.has(key(ax, ay))) { iso = false; break; } }
      if (!iso) continue;
      const S = { x: sx, y: sy, doors: [false, false, false, false], type: 'secret' }; S.doors[OPP[d]] = true;
      cells.set(key(sx, sy), S); (host.secret = host.secret || []).push(d); made++; break;
    }
  }
  // большие открытые участки: деревня, турбаза, перекрёсток — у уличных зон 2–3 на этаж
  if (opts.big) { const pool = shuffle([...cells.values()].filter((c) => ['normal', 'arena', 'champion', 'lshape', 'tshape', 'cross'].includes(c.type))); for (const c of pool.slice(0, opts.big)) { c.big = true; if (['lshape', 'tshape', 'cross'].includes(c.type)) c.type = 'normal'; } }
  // размеры (метры) и планы
  for (const c of cells.values()) prepCell(c);
  return { cells, key, start: { x: cx, y: cy } };
}

// Шоссе: линия комнат вперёд-назад (запад → восток): старт в начале, босс в конце. На линии ровно два перекрёстка,
// поперечные съезды у обоих параллельны друг другу и уводят в тупики (лавка, сокровищница, …). Тайник — в стороне от линии.
export function generateHighway(zoneIdx) {
  const target = clamp(13 + (zoneIdx - 1) * randi(2, 5), 13, 24);   // как в первой SCAPEGOAT (см. generateFloor)
  const cy = Math.floor(GH / 2), cells = new Map(), key = (x, y) => x + ',' + y;
  const add = (x, y, type, o = {}) => { const c = { x, y, doors: [false, false, false, false], type, ...o }; cells.set(key(x, y), c); return c; };
  const L = clamp(target - 4, 7, GW), x0 = Math.floor((GW - L) / 2);
  const line = []; for (let i = 0; i < L; i++) line.push(add(x0 + i, cy, i === 0 ? 'start' : i === L - 1 ? 'boss' : 'normal', { hwLine: true }));
  // перекрёстки — примерно на трети и двух третях пути, между ними хотя бы одна комната
  const i1 = Math.max(2, Math.round((L - 1) / 3)), i2 = Math.min(L - 3, Math.max(i1 + 2, Math.round(2 * (L - 1) / 3)));
  const cross = [line[i1], line[i2]]; for (const c of cross) c.hwCross = true;
  // съезды: по комнате на север и на юг от каждого перекрёстка; лишние комнаты удлиняют съезды
  const side = []; for (const c of cross) for (const dy of [-1, 1]) side.push(add(c.x, cy + dy, 'normal', { hwSide: true }));
  let extra = target - L - side.length;
  for (const c of shuffle(side.slice())) { if (extra <= 0) break; const y2 = c.y + (c.y < cy ? -1 : 1); if (y2 < 0 || y2 >= GH) continue; side.push(add(c.x, y2, 'normal', { hwSide: true })); extra--; }
  // двери: вдоль линии — соседи по линии; съезды — только по своему столбцу (к перекрёстку и дальше)
  for (const c of cells.values()) for (let d = 0; d < 4; d++) {
    const n = cells.get(key(c.x + DIRS[d][0], c.y + DIRS[d][1])); if (!n) continue;
    if (d % 2 ? c.hwLine && n.hwLine : (c.hwSide || c.hwCross) && (n.hwSide || n.hwCross)) c.doors[d] = true;
  }
  const start = line[0]; start.dist = 0; const bq = [start];
  while (bq.length) { const c = bq.shift(); for (let d = 0; d < 4; d++) { if (!c.doors[d]) continue; const n = cells.get(key(c.x + DIRS[d][0], c.y + DIRS[d][1])); if (n && n.dist === undefined) { n.dist = c.dist + 1; bq.push(n); } } }
  // типы: в тупиках съездов — лавка и сокровищница, в остальных боковых — мирные и наградные; на линии — бои
  const ends = shuffle(side.filter((c) => c.doors.filter(Boolean).length === 1));
  const rest = shuffle(side.filter((c) => !ends.includes(c)));
  const sideTypes = ['shop', 'treasure', pick(WEAPON_ROOMS), pick(['vending', 'quiet', 'mystery', 'augment', 'sacrifice'])];
  [...ends, ...rest].forEach((c, i) => { c.type = sideTypes[i] || pick(['normal', 'columns', 'champion']); });
  const used = {}, clsUsed = {};
  for (const c of shuffle(line.filter((c) => c.type === 'normal' && !c.hwCross))) {
    if (RNG() < 0.55) continue;
    const t = pickSpecialType(used, clsUsed);
    if (!t || ['mystery', 'vault', 'trap', 'sacrifice', 'vending', 'quiet'].includes(t)) continue;   // награды и мирное — на съездах
    c.type = t; used[t] = (used[t] || 0) + 1; const d = SPECIAL_ROOMS.find((q) => q.t === t); if (d) clsUsed[d.cls] = (clsUsed[d.cls] || 0) + 1;
  }
  // тайник: рядом с комнатой линии (не перекрёстком), граничит только с ней, вход — взрывом стены
  if (RNG() < 0.6) for (const host of shuffle(line.filter((c) => c.type === 'normal' && !c.hwCross))) {
    const d = RNG() < 0.5 ? 0 : 2, sx = host.x, sy = host.y + DIRS[d][1];
    if (sy < 0 || sy >= GH || cells.has(key(sx, sy))) continue;
    if ([[1, 0], [-1, 0], [0, DIRS[d][1]]].some(([dx, dy]) => cells.has(key(sx + dx, sy + dy)))) continue;
    const S = add(sx, sy, 'secret'); S.doors[OPP[d]] = true; (host.secret ||= []).push(d); break;
  }
  for (const c of cells.values()) prepCell(c);
  // размеры: трасса в 4 полосы — поперёк линии не меньше 22 м; линия тянется вдоль x
  const R = (a, b) => randi(a, b);
  for (const c of cells.values()) {
    if (c.type === 'secret') continue;
    if (c.hwCross) { c.w = R(42, 46); c.d = R(38, 42); }
    else if (c.hwLine) { c.w = c.type === 'start' ? R(22, 26) : c.type === 'boss' ? R(32, 38) : R(26, 40); c.d = c.type === 'boss' ? R(26, 30) : R(22, 26); }
    else { c.w = R(22, 26); c.d = R(22, 28); }
  }
  return { cells, key, start: { x: start.x, y: start.y }, linear: true };
}

// размеры, сид, состояние клетки — общее для генератора и этажей из редактора
export function prepCell(c) {
  const T = c.type;
  const R = (a, b) => randi(a, b);
  const sz = {
    boss: [R(24, 30), R(24, 30)], start: [R(14, 17), R(14, 17)], secret: [R(12, 15), R(12, 15)], shop: [11, 11], wshop: [12, 13], vending: [9, 9],
    treasure: [R(12, 15), R(12, 15)], mystery: [R(12, 15), R(12, 15)], columns: [R(18, 22), R(18, 22)], champion: [R(18, 22), R(18, 22)],
    lshape: [R(18, 24), R(18, 24)], tshape: [R(18, 24), R(18, 24)], cross: [R(18, 24), R(18, 24)], corridor: [R(26, 32), R(11, 13)], colonnade: [R(24, 30), R(11, 13)],
    arena: [R(20, 24), R(20, 24)], mutator: [R(20, 24), R(20, 24)], nest: [R(16, 20), R(16, 20)], duel: [R(16, 20), R(16, 20)], vault: [R(16, 20), R(16, 20)],
    trap: [R(14, 18), R(14, 18)], sacrifice: [11, 11], quiet: [11, 11], forge: [12, 12], augment: [12, 12], switches: [R(17, 21), R(17, 21)],
    hives: [R(19, 24), R(19, 24)], timedfight: [R(17, 21), R(17, 21)], mini: [R(9, 12), R(9, 12)], point: [R(18, 22), R(18, 22)],
  }[T] || [R(14, 26), R(14, 26)];
  c.w = sz[0]; c.d = sz[1];
  if (c.big) { c.w = R(42, 54); c.d = R(40, 52); }
  c.cleared = PEACE_TYPES.has(T);
  c.visited = T === 'start'; c.mapped = c.visited;
  c.seed = (Math.floor(RNG() * 1e9)) >>> 0;
  c.state = { destroyed: new Set(), taken: new Set() };
  if (T === 'arena' || T === 'mutator') { c.waves = 3; c.wave = 0; }
  if (T === 'mutator') c.mutator = pick(['fast', 'armored', 'frenzy']);
}
