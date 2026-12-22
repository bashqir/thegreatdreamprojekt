// Город: улицы хрущёвок, дворы, блокпост, гаражный кооператив, рынок, перекрёсток;
// внутри — квартира-двушка, магазин «Продукты», подъезд, подвал. Правила — .claude/skills/room-design.
import * as THREE from 'three';
import { mat } from './ps1.js';
import { PROPS } from './props.js';
import { frame, lanes, place, forestClusters, LAYER, snap, cutWall, furnish, chairsAround, fits, laneBands } from './prefabs.js';
import { neonSignF, neonAlleyF } from './neon.js';
import { doorRoads, buildRoads, mainRoad, ROAD_PROFILES, hwOf } from './roads.js';

const PI = Math.PI, HP = PI / 2;
const DV = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const doorSides = (B) => [0, 1, 2, 3].filter((s) => B.doors[s]);
const freeSides = (B) => [0, 1, 2, 3].filter((s) => !B.doors[s] && !B.secret.includes(s));
const rotFacingIn = (s) => [0, 270, 180, 90][s];
const SIDE = ['N', 'E', 'S', 'W'];

// ---------------------------------------------------------------- префабы улицы
// хрущёвка: корпус, окна рядами, балконы, подъезды с козырьком, лавкой и фонарём. Фасад — локальный +z
export function apartmentBlock(B, x, z, rot, len, depth, floors, o = {}) {
  const F = frame(B, x, z, rot);
  const H = floors * 2.8 + 0.9, tex = o.tex || B.pick(['brick', 'brick_white', 'plaster', 'concrete']);
  F.box(0, H / 2, 0, len, H, depth, tex, 0xffffff, { tile: 3 });
  F.box(0, 0.35, 0, len + 0.1, 0.7, depth + 0.1, 'concrete_dark', 0x8a8a8a, { noNav: true, noCol: true });
  const ents = []; const ne = Math.max(1, Math.round(len / 14));
  for (let i = 0; i < ne; i++) ents.push(snap(-len / 2 + (i + 0.5) * len / ne));
  const glass = (lit) => mat(null, lit ? 0xd8b060 : 0x141a1e, { basic: true });
  const cols = Math.floor(len / 2.4);
  // балконы — стопками через каждые три окна, со второго этажа и выше; подальше от подъездов.
  // Ограждение одно на весь дом (так строили), остекление и хлам — у каждого жильца своё
  const balc = new Set();
  for (let c = 1; c < cols; c += 3) { const u = -len / 2 + (c + 0.5) * len / cols; if (!ents.some((e) => Math.abs(e - u) < 2.3) && Math.abs(u) < len / 2 - 1.2) balc.add(c); }
  const style = { kind: B.pick(['concrete', 'concrete', 'corrugated', 'rail']), col: B.pick([0xc0d8c8, 0xd8d0b8, 0xb0c8e0, 0xd0c8c8]) };
  for (const face of [1, -1]) for (let c = 0; c < cols; c++) {
    const u = -len / 2 + (c + 0.5) * len / cols;
    const nearEnt = face > 0 && ents.some((e) => Math.abs(e - u) < 1.3);
    for (let f = 0; f < floors; f++) {
      if (nearEnt && f === 0) continue;
      if (face > 0 && f > 0 && balc.has(c)) { balcony(B, F, u, f * 2.8 + 0.6, depth / 2, style, f === floors - 1, glass); continue; }
      const g = new THREE.PlaneGeometry(nearEnt ? 0.7 : 1.15, nearEnt ? 0.9 : 1.35);
      if (face < 0) g.rotateY(PI);
      g.translate(u, (nearEnt ? 2.4 : 1.6) + f * 2.8 + 0.6, face * (depth / 2 + 0.02));
      F.geo(g, glass(B.chance(0.07)));
    }
  }
  ents.forEach((u, i) => entranceDeco(B, F, u, depth / 2, { n: (o.n0 || 1) + i, bench: o.bench !== false }));
  F.box(0, H + 0.15, 0, len + 0.2, 0.3, depth + 0.2, 'concrete_dark', 0x7a7a7a, { noNav: true, noCol: true });
  return F;
}
// балкон хрущёвки: плита, боковины, ограждение по стилю дома, за ним — балконная дверь и окно.
// y0 — уровень пола этажа, fz — плоскость фасада (балкон выступает в +z), top — последний этаж
function balcony(B, F, u, y0, fz, st, top, glass) {
  const BW = 2.1, BD = 1.0, T = 0.06, PH = 1.0, sy = y0 + 0.04, o = { noNav: true, noCol: true };
  { const g = new THREE.PlaneGeometry(0.72, 2.05); g.translate(u - 0.45, sy + 1.03, fz + 0.02); F.geo(g, glass(B.chance(0.05))); }
  { const g = new THREE.PlaneGeometry(0.85, 1.3); g.translate(u + 0.4, y0 + 1.6, fz + 0.02); F.geo(g, glass(B.chance(0.07))); }
  // обвалился: от плиты остался обломок, дверь ведёт в пустоту
  if (y0 > 4 && B.chance(0.07)) { F.box(u + B.R(-0.3, 0.3), y0 - 0.03, fz + 0.18, BW * 0.6, 0.14, 0.36, 'concrete', 0xc8c4ba, o); return; }
  F.box(u, y0 - 0.03, fz + BD / 2, BW, 0.14, BD, 'concrete', 0xe4e0d6, o);
  const RAIL = ['metal_dark', 0x6a6a6a];
  if (st.kind === 'rail') {
    // решётка: поручень, нижний брус, стойки через 0,3 м
    for (const y of [sy + 0.08, sy + PH - 0.03]) {
      F.box(u, y, fz + BD - 0.03, BW, 0.05, 0.05, ...RAIL, o);
      for (const k of [-1, 1]) F.box(u + k * (BW / 2 - 0.03), y, fz + BD / 2, 0.05, 0.05, BD, ...RAIL, o);
    }
    for (let x = -BW / 2 + 0.03; x <= BW / 2 - 0.02; x += 0.3) F.box(u + x, sy + PH / 2, fz + BD - 0.03, 0.03, PH, 0.03, ...RAIL, o);
    for (const k of [-1, 1]) for (let zz = 0.3; zz < BD - 0.1; zz += 0.3) F.box(u + k * (BW / 2 - 0.03), sy + PH / 2, fz + zz, 0.03, PH, 0.03, ...RAIL, o);
  } else {
    // сплошное ограждение: бетонный щит или профлист с поручнем
    const tex = st.kind === 'corrugated' ? 'corrugated' : 'concrete', col = st.kind === 'corrugated' ? st.col : 0xeae6dc;
    F.box(u, sy + PH / 2, fz + BD - T / 2, BW, PH, T, tex, col, o);
    for (const k of [-1, 1]) F.box(u + k * (BW / 2 - T / 2), sy + PH / 2, fz + BD / 2, T, PH, BD - 0.02, tex, col, o);
    if (st.kind === 'corrugated') {
      F.box(u, sy + PH + 0.02, fz + BD - 0.03, BW + 0.04, 0.05, 0.06, ...RAIL, o);
      for (const k of [-1, 1]) F.box(u + k * (BW / 2 - 0.03), sy + PH + 0.02, fz + BD / 2, 0.06, 0.05, BD, ...RAIL, o);
    }
  }
  if (B.chance(0.3)) {
    // остекление жильца: рамы до плиты сверху, тёмные стёкла, изредка огонёк
    const gy0 = sy + PH, gh = 2.62 - PH - 0.04, wood = B.chance(0.5), ft = wood ? 'wood' : 'white', fc = wood ? 0xa07a50 : 0xd8d8d0;
    for (const x of [-BW / 2 + 0.03, -BW / 6, BW / 6, BW / 2 - 0.03]) F.box(u + x, gy0 + gh / 2, fz + BD - 0.03, 0.05, gh, 0.05, ft, fc, o);
    for (const k of [-1, 1]) F.box(u + k * (BW / 2 - 0.03), gy0 + gh / 2, fz + 0.05, 0.05, gh, 0.05, ft, fc, o);
    F.box(u, gy0 + gh, fz + BD - 0.03, BW, 0.05, 0.05, ft, fc, o);
    const lit = B.chance(0.08);
    { const g = new THREE.PlaneGeometry(BW - 0.06, gh - 0.04); g.translate(u, gy0 + gh / 2, fz + BD - 0.02); F.geo(g, glass(lit)); }
    for (const k of [-1, 1]) { const g = new THREE.PlaneGeometry(BD - 0.1, gh - 0.04); g.rotateY(k * HP); g.translate(u + k * (BW / 2 - 0.02), gy0 + gh / 2, fz + BD / 2); F.geo(g, glass(lit)); }
    if (top) F.box(u, sy + 2.62, fz + BD / 2 + 0.03, BW + 0.12, 0.07, BD + 0.08, 'corrugated', 0x8a8a84, o);   // козырёк над последним этажом
  } else {
    // открытый балкон: коробки у стены, бельё через перила
    if (B.chance(0.35)) F.box(u + B.pick([-0.6, 0.6]), sy + 0.22, fz + 0.4, 0.45, 0.44, 0.4, 'cardboard', 0xffffff, o);
    if (B.chance(0.2)) { const g = new THREE.PlaneGeometry(0.7, 0.55); g.translate(u + B.R(-0.5, 0.5), sy + PH - 0.2, fz + BD + 0.01); F.geo(g, mat('fabric', B.pick([0xd8d8d0, 0x8aa0c8, 0xc89090]), { side: 'double' })); }
  }
}
// подъезд-декорация на фасаде: дверь, козырёк, ступени, табличка, фонарь, лавка и урна
function entranceDeco(B, F, u, fz, o = {}) {
  F.box(u, 1.05, fz + 0.03, 1.3, 2.1, 0.06, null, 0x101214, { noNav: true, noCol: true });
  for (const k of [-1, 1]) F.box(u + k * 0.69, 1.08, fz + 0.06, 0.08, 2.16, 0.1, 'metal_dark', 0xffffff, { noNav: true, noCol: true });
  closedDoor(B, F, u, fz);
  F.box(u, 2.4, fz + 0.6, 1.9, 0.1, 1.2, 'concrete', 0xa8a8a0, { noNav: true, noCol: true });
  F.box(u, 0.08, fz + 0.4, 1.8, 0.16, 0.7, 'concrete', 0x9a9a92, { noNav: true });
  F.label('ПОДЪЕЗД ' + (o.n || 1), u, 2.75, fz + 0.04, 0, { w: 128, h: 24, size: 12, pw: 1.1, ph: 0.22, bg: '#1a2a3a', fg: '#e8e0c0' });
  F.light(u, fz + 0.7, { y: 2.25, col: 0xffd8a0, i: 1.1, d: 5 });
  if (o.bench) { F.put('bench', u + 2.0, fz + 0.85, 0, { force: false, pad: 0.05 }); F.put('trashcan', u - 1.4, fz + 0.75, 0, { force: false, pad: 0.05 }); }
  // неоновая вертикальная вывеска у подъезда (бар, аптека, караоке на первом этаже)
  if (B.chance(0.5)) neonSignF(B, F.sub(u - 1.45, fz, 0), { vertical: true, y: 2.6, text: B.pick(['БАР', 'カラオケ', 'АПТЕКА', '薬', 'バー', '24/7', 'КЛУБ', '酒', '電脳', 'ИМПЛАНТЫ', '修理', 'ОТЕЛЬ']) });
}
// закрытый подъезд (автор 2026-12-02: «явно закрыт, а не чёрный»): стальная дверь с ручкой и домофоном,
// поверх — цепь с замком, доски крест-накрест или приваренная полоса
function closedDoor(B, F, u, fz) {
  const nc = { noNav: true, noCol: true }, z = fz + 0.08;
  const col = B.pick([0x8aa874, 0xb07850, 0x7896b8, 0xc0c0b4, 0xb85048]);
  F.box(u, 1.0, z, 1.26, 2.0, 0.04, 'metal', col, nc);
  // рёбра жёсткости и ржавый низ
  for (const y of [0.45, 1.55]) F.box(u, y, z + 0.025, 1.1, 0.06, 0.01, 'metal', col, nc);
  F.box(u, 0.12, z + 0.025, 1.2, 0.16, 0.01, 'rust', 0xa08a7a, nc);
  // ручка и личинка замка
  F.box(u + 0.45, 1.0, z + 0.04, 0.04, 0.22, 0.04, 'metal_dark', 0xb0b0a8, nc);
  F.box(u + 0.45, 1.22, z + 0.025, 0.03, 0.05, 0.01, null, 0xc8a040, nc);
  // домофон у двери: панель с кнопками и красный огонёк — заперто
  F.box(u + 0.95, 1.3, fz + 0.05, 0.17, 0.26, 0.04, null, 0x2a2c30, nc);
  { const g = new THREE.PlaneGeometry(0.15, 0.22); g.translate(u + 0.95, 1.3, fz + 0.072); F.geo(g, mat('keypad', 0xffffff)); }
  { const g = new THREE.BoxGeometry(0.03, 0.03, 0.01); g.translate(u + 0.95, 1.46, fz + 0.075); F.geo(g, mat(null, 0xff2a1a, { basic: true })); }
  const v = B.R(0, 1);
  if (v < 0.45) {
    // цепь от ручки к петле на косяке и висячий замок
    F.box(u + 0.57, 1.0, z + 0.07, 0.26, 0.025, 0.025, 'metal_dark', 0x9a9a92, nc);
    F.box(u + 0.7, 1.0, z + 0.045, 0.04, 0.1, 0.05, 'metal_dark', 0x8a8a82, nc);
    F.box(u + 0.57, 0.9, z + 0.08, 0.08, 0.1, 0.04, 'metal', 0xc8a040, nc);
    F.box(u + 0.57, 0.97, z + 0.08, 0.05, 0.05, 0.015, 'metal_dark', 0xb0b0a8, nc);
  } else if (v < 0.75) {
    // заколочен: две доски крест-накрест поверх двери
    for (const k of [-1, 1]) { const g = new THREE.BoxGeometry(1.55, 0.16, 0.03); g.rotateZ(k * 0.95); g.translate(u, 1.05, z + 0.06 + (k > 0 ? 0.03 : 0)); F.geo(g, mat('wood', 0xb89870)); }
  } else {
    // приварена полоса поперёк двери
    F.box(u, 1.15, z + 0.045, 1.42, 0.12, 0.05, 'rust', 0x9a8070, nc);
  }
}
// фасадная сторона комнаты: подъезды-декорации вдоль стены без двери (сам фасад рисует край комнаты)
function dressFacade(B, s) {
  const L = s % 2 ? B.d : B.w, half = s % 2 ? B.hw : B.hd;
  const F = frame(B, DV[s][0] * (half + 0.1), DV[s][1] * (half + 0.1), rotFacingIn(s));
  const n = Math.max(1, Math.floor(L / 13));
  for (let i = 0; i < n; i++) {
    const u = snap(-L / 2 + (i + 0.5) * L / n); if (Math.abs(u) > L / 2 - 2) continue;
    const p = F.pt(u, 0), al = s % 2 ? p[1] : p[0];
    if ((B.edgeOpen || []).some((o) => o.side === s && al > o.a - 2 && al < o.b + 2)) continue;   // здесь кромка расступилась — улица уходит за край
    entranceDeco(B, F, u, 0, { n: i + 1, bench: true });
  }
  // неон выше подъездов: вывески, иероглифы, голограммы по фасаду (2050-й — город светится)
  if (B.chance(0.75)) neonAlleyF(B, F, { len: Math.max(4, L - 4), y: 3.4, ground: false, skip: (u) => { const p = F.pt(u, 0), al = s % 2 ? p[1] : p[0]; return (B.edgeOpen || []).some((o) => o.side === s && al > o.a - 1.5 && al < o.b + 1.5); } });
}
// ряд гаражей: задняя стена у локального −z, ворота смотрят в +z; один открыт — внутри машина
export function garageRow(B, x, z, rot, n, o = {}) {
  const F = frame(B, x, z, rot);
  const gw = 3.1, gd = 6, gh = 2.5, len = n * gw;
  const tex = o.tex || B.pick(['brick', 'concrete', 'corrugated']);
  F.box(0, gh / 2, -gd + 0.1, len + 0.2, gh, 0.2, tex, 0xc8c0b0);
  for (let i = 0; i <= n; i++) F.box(-len / 2 + i * gw, gh / 2, -gd / 2, 0.2, gh, gd, tex, 0xc8c0b0);
  // крыша — с коллайдером: пули и ракеты в неё упираются, сквозь неё не стреляют
  F.box(0, gh + 0.08, -gd / 2 + 0.05, len + 0.5, 0.16, gd + 0.3, 'rust', 0x8a7a6a, { noNav: true });
  const open = o.open ?? B.Ri(0, n - 1);
  const gates = [0x4a6a4a, 0x3a4a6a, 0x7a4a2a, 0x6a6a62, 0x2a5a5a];
  for (let i = 0; i < n; i++) {
    const u = -len / 2 + (i + 0.5) * gw, col = gates[(i * 7 + (o.seed || 0)) % gates.length];
    if (i === open) {
      for (const k of [-1, 1]) F.box(u + k * 1.4, 1.1, 0.7, 0.06, 2.2, 1.35, 'metal', col, { noNav: true, noCol: true });
      F.put(B.chance(0.6) ? 'car' : 'car_burnt', u, -3.1, 0, {});
      F.put('shelf_metal', u, -gd + 0.48, 0, { s: 0.75 }); F.put('tire', u + 1.0, -1.0, 0, { litter: true }); F.put('gas_can', u - 1.05, -1.2, 0);
      F.put('hanging_bulb', u, -3, 0, { y: gh - 0.6 }); F.light(u, -3, { y: gh - 0.3, col: 0xffd8a0, i: 1, d: 6 });
    } else F.box(u, 1.1, -0.06, gw - 0.3, 2.2, 0.08, 'metal', col, { noNav: true });
    F.label(String(10 + i + (o.seed || 0) % 40), u, 2.32, 0.01, 0, { w: 48, h: 24, size: 14, pw: 0.4, ph: 0.2, bg: '#c8c0a8', fg: '#2a2a2a', border: '#c8c0a8' });
  }
  return { len, depth: gd };
}
// детская площадка: песочница, качели, горка, турник, лавки по краям
export function playground(B, x, z, rot) {
  const F = frame(B, x, z, rot);
  F.patch(0, 0, 9, 8, 'sand', LAYER.path);
  for (const [cx, cz, w, d] of [[-2.6, -2.8, 2.6, 0.15], [-2.6, -0.2, 2.6, 0.15], [-3.85, -1.5, 0.15, 2.6], [-1.35, -1.5, 0.15, 2.6]]) F.box(cx, 0.15, cz, w, 0.3, d, 'wood', 0xb89060, { noNav: true });
  F.put('swing', 2.3, -2.4, 0);
  { F.box(2.3, 1.35, 1.6, 1.0, 0.1, 1.0, 'metal', 0xc83020, { noNav: true, noCol: true }); for (const a of [-1, 1]) for (const b of [-1, 1]) F.box(2.3 + a * 0.45, 0.7, 1.6 + b * 0.45, 0.07, 1.4, 0.07, 'metal', 0x2a6ac8);
    const g = new THREE.BoxGeometry(0.8, 0.06, 2.4); g.rotateX(-0.6); g.translate(2.3, 0.72, 3.1); F.geo(g, mat('metal', 0xd8d0c0)); }
  for (const k of [-1, 1]) F.box(-2.8 + k * 0.9, 1.1, 2.4, 0.08, 2.2, 0.08, 'metal', 0x6a6a6a);
  F.box(-2.8, 2.15, 2.4, 1.9, 0.05, 0.05, 'metal', 0xb0b0b0, { noNav: true, noCol: true });
  F.put('bench', -4.1, 0.9, 90, { force: false, pad: 0.05 }); F.put('bench', 4.1, 0.2, -90, { force: false, pad: 0.05 });
  F.mark(0, 0, 9, 8, false);
}
// парковка: машины поперёк, разметка, пара пустых мест и одна сгоревшая
export function carRow(B, x, z, rot, n) {
  const F = frame(B, x, z, rot), sw = 2.7;
  for (let i = 0; i <= n; i++) F.patch(-n * sw / 2 + i * sw, 0, 0.1, 4.8, 'white', LAYER.line);
  for (let i = 0; i < n; i++) {
    if (B.chance(0.25)) continue;
    const burnt = B.chance(0.18);
    F.put(burnt ? 'car_burnt' : 'car', -n * sw / 2 + (i + 0.5) * sw, 0, (B.chance(0.5) ? 0 : 180) + (burnt ? B.R(-6, 6) : 0), { messy: burnt });
  }
  F.mark(0, 0, n * sw, 5, false);
}
// мусорка за бетонной стенкой
export function trashSpot(B, x, z, rot) {
  const F = frame(B, x, z, rot);
  F.box(0, 0.7, -0.8, 6.6, 1.4, 0.15, 'concrete', 0xa0a098); for (const k of [-1, 1]) F.box(k * 3.25, 0.7, 0, 0.15, 1.4, 1.6, 'concrete', 0xa0a098);
  for (const u of [-2.1, 0, 2.1]) F.put('dumpster', u, -0.15, 0);
  B.litter(['trash_bag', 'bottle', 'can'], 4, [x - 3, z - 1, x + 3, z + 2]);
}
// бельевые столбы с верёвками и простынями
export function laundry(B, x, z, rot) {
  const F = frame(B, x, z, rot);
  for (const k of [-1, 1]) { F.box(k * 3, 1.2, 0, 0.1, 2.4, 0.1, 'metal', 0x6a6a6a); F.box(k * 3, 2.35, 0, 0.1, 0.06, 1.2, 'metal', 0x6a6a6a, { noNav: true, noCol: true }); }
  const cloth = mat('fabric', 0xd8d8d0, { side: 'double' });
  for (const lz of [-0.5, 0, 0.5]) { F.box(0, 2.34, lz, 6, 0.02, 0.02, null, 0xdddddd, { noNav: true, noCol: true }); for (let i = 0; i < 3; i++) if (B.chance(0.6)) { const g = new THREE.PlaneGeometry(0.9, 1.1); g.translate(-2 + i * 1.9 + lz, 1.8, lz); F.geo(g, cloth); } }
}
// рыночный прилавок под тентом
export function stall(B, x, z, rot, o = {}) {
  const F = frame(B, x, z, rot);
  const t = F.put('steel_table', 0, 0, 0);
  if (t) { B.on(B.pick(['can', 'bottle', 'box_open']), t, -0.5, 0); B.on(B.pick(['can', 'books', 'bottle']), t, 0.4, 0.1); }
  for (const a of [-1, 1]) for (const b of [-1, 1]) F.box(a * 0.95, 1.1, b * 0.6, 0.05, 2.2, 0.05, 'metal_dark', 0xffffff, { noNav: true, noCol: true });
  const g = new THREE.PlaneGeometry(2.1, 1.5); g.rotateX(-HP + 0.25); g.translate(0, 2.25, 0); F.geo(g, mat('fabric', o.col || B.pick([0xa83a2a, 0x2a6aa8, 0x3a8a3a, 0xc8a030]), { side: 'double' }));
  F.put('crate_small', -0.6, -0.75, 0); if (B.chance(0.5)) F.put('crate_small', 0.2, -0.75, 0);
}
const OUT = ['street', 'courtyard', 'checkpoint', 'garages', 'market', 'crossroads'];

export function registerTown({ add, road, guards, clutter, vendorReserve }) {
  // ------------------------------------------------------------ улица: сеть от дверей (прямая, поворот, Т-стык, перекрёсток), машины у бордюра, подъезды вдоль фасадов
  add('town', ['normal', 'boss', 'arena', 'start', 'champion', 'columns', 'corridor', 'colonnade', 'duel', 'switches', 'timedfight', 'trap', 'mutator'], function street_(B) {
    B.floorTex = B.pick(['dirt', 'dirt', 'concrete_dark']);
    doorRoads(B, 'street', { park: 0.55, bins: true });
    lanes(B);
    // герой на проезжей части — до сборки сети, чтобы парковка и фонари его обошли: автобус у бордюра, завал из машин или ремонт
    const M = mainRoad(B);
    if (M) {
      const span = M.hi - M.lo, h = B.type === 'boss' ? 'none' : B.pick(['bus', 'pile', 'works']);
      // место вдоль дороги: в стороне от середины (там перекрёсток) и от краёв (двери)
      const spot = (len) => { for (let i = 0; i < 10; i++) { const u = snap(B.R(M.lo + len / 2 + 4, M.hi - len / 2 - 4)); if (Math.abs(u) > 8 + len / 2) return u; } return null; };
      if (h === 'bus' && span > 26) { const u = spot(11); if (u !== null) { const [x, z] = M.at(u, M.W2 - 1.3); B.put('bus', x, z, (M.zAx ? 0 : HP) + 0.04, { force: true, messy: true }); } }
      if (h === 'pile') { const u = spot(9); if (u !== null) { const [x, z] = M.at(u, -1.9); const F = frame(B, x, z, M.zAx ? 0 : 90); F.put('car_burnt', 0, -2.3, 8, { messy: true, force: true }); F.put('car_burnt', 0.4, 2.3, -10, { messy: true, force: true }); F.put('fire_barrel', -1.9, 0, 0, { force: true }); F.put('tire', 1.4, 0.2, 0, { litter: true }); } }
      if (h === 'works') { const u = spot(4); if (u !== null) { const [x, z] = M.at(u, -1.8); const F = frame(B, x, z, M.zAx ? 0 : 90); for (let i = 0; i < 4; i++) F.put('cone', -0.9 + i * 0.6, -1.4, 0, { force: true }); F.put('jersey', 0, 1.5, 90, { force: true }); F.patch(0, 0, 1.2, 1.2, 'metal_dark', LAYER.decal); } }
      // остановка на тротуаре
      if (span > 20 && M.P.side) { const u = spot(3); if (u !== null) { const [x, z] = M.at(u, M.hw + M.P.side - 0.72); B.put('bus_stop', x, z, M.zAx ? -HP : PI, { force: true }); } }
    }
    buildRoads(B);
    for (const s of freeSides(B)) dressFacade(B, s);
    clutter(B, 'street', 6); guards(B, 3);
  });
  // ------------------------------------------------------------ двор: площадка, гаражи у стены, мусорка, бельё, машины, берёзы
  add('town', ['normal', 'arena', 'quiet', 'champion', 'nest'], function courtyard(B) {
    B.floorTex = 'dirt';
    lanes(B, 3);
    for (const s of doorSides(B)) { const L = s % 2 ? B.hw : B.hd; const [x, z, w, d] = s === 0 ? [0, -L / 2, 3.2, L] : s === 2 ? [0, L / 2, 3.2, L] : s === 1 ? [L / 2, 0, L, 3.2] : [-L / 2, 0, L, 3.2]; (B.floorPatches ||= []).push({ x, z, w, d, tex: 'asphalt', y: LAYER.path }); }
    for (const [qx, qz] of [[1, 1], [-1, -1]]) (B.floorPatches ||= []).push({ x: qx * B.hw / 2, z: qz * B.hd / 2, w: B.hw - 3, d: B.hd - 3, tex: 'grass', y: LAYER.rut });
    for (const s of freeSides(B)) dressFacade(B, s);
    const pg = place(B, 9, 8, { pad: 0.4, center: true, tries: 800 }); if (pg) playground(B, pg.x, pg.z, pg.rot);
    const n = Math.max(2, Math.min(6, Math.floor((Math.max(B.w, B.d) - 6) / 3.1)));
    for (let k = n; k >= 2; k--) { const p = place(B, k * 3.1 + 0.4, 6.3, { wall: true, face: true, pad: 0.2, tries: 700 }); if (p) { const [cx, cz] = frame(B, p.x, p.z, p.rot).pt(0, 3.0); garageRow(B, cx, cz, p.rot, k, { seed: B.Ri(0, 30) }); break; } }
    { const p = place(B, 6.8, 2.2, { wall: true, face: true, pad: 0.3 }); if (p) trashSpot(B, ...frame(B, p.x, p.z, p.rot).pt(0, 0.2), p.rot); }
    { const p = place(B, 6.4, 1.6, { pad: 0.5 }); if (p) laundry(B, p.x, p.z, p.rot); }
    { const p = place(B, 3 * 2.7, 5.2, { wall: true, face: true, pad: 0.3 }); if (p) carRow(B, p.x, p.z, p.rot, 3); }
    forestClusters(B, { trees: ['tree_birch', 'tree_birch', 'tree_dead'], under: ['bush'], clusters: Math.round(B.w * B.d / 160), min: 1, max: 3 });
    clutter(B, 'street', 5); guards(B, 2);
  });
  // ------------------------------------------------------------ блокпост: улица насквозь, сужение бетонными блоками, гнёзда из мешков, будка
  add('town', ['normal', 'arena', 'champion'], function checkpoint(B) {
    B.floorTex = B.pick(['dirt', 'concrete_dark']);
    const zAx = B.doors[0] || B.doors[2] || !(B.doors[1] || B.doors[3]);
    doorRoads(B, 'street', { main: zAx ? 'z' : 'x', park: 0.25 });
    lanes(B);
    const M = mainRoad(B), r0 = zAx ? 0 : HP;
    // поперёк приходит улица — пост в стороне от перекрёстка
    const u0 = (B.roads || []).length > 1 ? (M.hi > 19 ? 10 : M.lo < -19 ? -10 : 0) : 0;
    const P = (u, v) => M.at(u0 + u, v);
    for (const [u, v] of [[-3, -2.3], [3, 2.3], [-3, 2.3]]) { const [x, z] = P(u, v); B.put('jersey', x, z, r0, { pad: 0.05 }); }
    for (const k of [-1, 1]) { const [x, z] = P(k * 5, k * 4.7); const F = frame(B, x, z, zAx ? (k > 0 ? 270 : 90) : (k > 0 ? 180 : 0)); F.put('sandbags', 0, -0.6, 0); F.put('sandbags', -0.9, 0.3, 90); F.put('sandbags', 0.9, 0.3, 90); }
    { const [x, z] = P(-7, -4.9); B.put('ticket_booth', x, z, zAx ? HP : 0, { pad: 0.05 }); }
    { const [x, z] = P(7, -4.9); B.put('lamp_post', x, z, zAx ? HP : 0, { pad: 0.05 }); }
    for (let i = 0; i < 5; i++) { const [x, z] = P(-1 + i * 0.6, 2.9); B.put('cone', x, z, 0, { pad: 0 }); }
    { const [x, z] = P(0, -4.9); B.put('fire_barrel', x, z, 0, { pad: 0.1 }); }
    buildRoads(B);
    for (const s of freeSides(B)) dressFacade(B, s);
    clutter(B, 'mil', 5); guards(B, 3);
  });
  // ------------------------------------------------------------ гаражный кооператив: два ряда лицом к проезду, разрыв на поперечный проход
  add('town', ['normal', 'arena', 'mini', 'columns', 'corridor', 'champion'], function garages(B) {
    B.floorTex = 'asphalt';
    const zAx = B.d >= B.w ? !(B.doors[1] || B.doors[3]) || (B.doors[0] || B.doors[2]) : !(B.doors[1] || B.doors[3]) && false;
    const ax = zAx ? 'z' : 'x', long = zAx ? B.hd : B.hw, half = zAx ? B.hw : B.hd;
    lanes(B, 3);
    road(B, ax, 0, 6, 'asphalt');
    const P = (u, v) => (zAx ? [v, u] : [u, v]);
    const cross = zAx ? (B.doors[1] || B.doors[3]) : (B.doors[0] || B.doors[2]);
    for (const k of [-1, 1]) {
      if (half < 3 + 6.3 + 0.3) continue;
      const segs = cross ? [[-long + 0.5, -1.8], [1.8, long - 0.5]] : [[-long + 0.5, long - 0.5]];
      segs.forEach(([a, b], si) => {
        const n = Math.floor((b - a) / 3.1); if (n < 1) return;
        const cu = (a + b) / 2, [x, z] = P(cu, k * 3.0);
        const rot = zAx ? (k > 0 ? 270 : 90) : (k > 0 ? 180 : 0);
        garageRow(B, x, z, rot, n, { seed: si * 7 + (k > 0 ? 3 : 0), open: si === 0 && k > 0 ? B.Ri(0, n - 1) : -1 });
      });
    }
    { const [x, z] = P(snap(long * 0.5), 1.6); if (fits(B, null, x, z, zAx ? 1.8 : 4.2, zAx ? 4.2 : 1.8, { h: 1.5 })) B.put('car_burnt', x, z, (zAx ? 0 : HP) + 0.1, { force: true, messy: true }); }
    for (let t = -long + 4; t < long - 3; t += 10) { const [x, z] = P(snap(t), -2.6); if (Math.abs(t) > 2.5 && fits(B, null, x, z, 0.4, 0.4)) { B.put('lamp_post', x, z, 0, { force: true }); B.light(x, z, { y: 4.2, col: 0xffd8a0, i: 1.1, d: 9, fixture: false }); } }
    { const [x, z] = P(snap(-long * 0.5), 2.2); B.put('fire_barrel', x, z, 0, { pad: 0.1 }); }
    clutter(B, 'street', 6); guards(B, 3);
  });
  // ------------------------------------------------------------ рынок: два ряда прилавков вдоль прохода, ларёк в торце, ящики
  add('town', ['normal', 'arena', 'champion', 'quiet'], function market(B) {
    B.floorTex = 'asphalt';
    lanes(B, 3);
    for (const s of freeSides(B)) dressFacade(B, s);
    const zAx = B.d >= B.w, long = zAx ? B.hd : B.hw, P = (u, v) => (zAx ? [v, u] : [u, v]);
    for (const k of [-1, 1]) for (let t = -long + 2.5; t < long - 2.5; t += 2.6) {
      const [x, z] = P(snap(t, 0.25), k * 3.2);
      if (!fits(B, null, x, z, zAx ? 1.8 : 2.2, zAx ? 2.2 : 1.8, { h: 2.2 })) continue;
      stall(B, x, z, zAx ? (k > 0 ? 270 : 90) : (k > 0 ? 180 : 0));
    }
    for (let i = 0; i < 3; i++) { const p = place(B, 2.5, 2.0, { wall: true, face: true, pad: 0.5 }); if (p) { B.put(i ? 'crate' : 'kiosk', p.x, p.z, p.rot * PI / 180, { force: true }); break; } }
    for (let i = 0; i < 3; i++) { const p = place(B, 1.6, 0.9, { pad: 0.4 }); if (p) { const F = frame(B, p.x, p.z, p.rot); F.put('crate', -0.4, 0, 0); F.put('crate_small', 0.45, 0, 0); } }
    clutter(B, 'shop', 8); guards(B, 3);
  });
  // ------------------------------------------------------------ перекрёсток: две улицы, по кварталам — хрущёвки, двор, гаражи, парковка
  add('town', 'big', function crossroads(B) {
    B.floorTex = B.pick(['dirt', 'concrete_dark']);
    const prof = Math.min(B.w, B.d) >= 44 ? 'avenue' : 'street', RP = ROAD_PROFILES[prof];
    doorRoads(B, prof, { both: true, park: 0.5, bins: true });
    lanes(B, 3);
    buildRoads(B);
    const e = hwOf(RP) + RP.side + 0.6;
    const quads = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
    const kinds = B.pick([['block', 'block', 'yard', 'garages'], ['block', 'yard', 'block', 'parking'], ['block', 'block', 'block', 'yard']]);
    quads.forEach(([sx, sz], i) => {
      const x0 = sx > 0 ? e : -B.hw + 0.5, x1 = sx > 0 ? B.hw - 0.5 : -e, z0 = sz > 0 ? e : -B.hd + 0.5, z1 = sz > 0 ? B.hd - 0.5 : -e;
      const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      if (w < 8 || d < 8) return;
      const k = kinds[i];
      if (k === 'block') {
        // корпус фасадом к улице, что идёт вдоль длинной стороны квартала
        const alongX = w >= d, len = snap((alongX ? w : d) - 1.5), dep = Math.min(11, (alongX ? d : w) - 4);
        if (dep < 7) return;
        const rot = alongX ? (sz > 0 ? 180 : 0) : (sx > 0 ? 270 : 90);
        const off = (alongX ? d : w) / 2 - dep / 2 - 0.3;
        apartmentBlock(B, alongX ? cx : cx + sx * off, alongX ? cz + sz * off : cz, rot, len, dep, B.Ri(4, 5), { n0: i * 3 + 1 });
      } else if (k === 'yard') {
        playground(B, snap(cx), snap(cz), 0);
        B.put('bench', snap(cx) - 5.4, snap(cz), HP, { pad: 0.05 });
      } else if (k === 'garages') {
        const n = Math.max(1, Math.floor((w - 1) / 3.1));
        garageRow(B, snap(cx), snap(sz > 0 ? z1 - 0.2 : z0 + 6.2), sz > 0 ? 0 : 180, n, { seed: i * 5 });
      } else {
        const n = Math.max(1, Math.floor((w - 1) / 2.7));
        carRow(B, snap(cx), snap(cz), 0, n);
      }
    });
    { const p = place(B, 3, 1.4, { pad: 0.3, wall: false, center: true }); if (p) B.put('bus_stop', p.x, p.z, p.rot * PI / 180, { force: true }); }
    clutter(B, 'street', 14); guards(B, 5);
  });

  // ================================================================ помещения
  // ------------------------------------------------------------ квартира-двушка: кухня и санузел полосой у глухой стены, две комнаты
  add('town', 'plan', function flat(B) {
    B.indoor = true; B.H = 2.7; B.ceilTex = 'plaster'; B.wallTex = B.pick(['wallpaper_green', 'wallpaper_rose', 'wallpaper_beige']); B.floorTex = 'parquet';
    lanes(B);
    const zb = B.doors[0] || B.doors[2], xb = B.doors[1] || B.doors[3];
    const special = ['treasure', 'secret', 'vault', 'sacrifice', 'quiet', 'mystery', 'augment', 'forge'].includes(B.type);
    const north = !B.doors[0] || B.doors[2];
    const x0 = -B.hw, x1 = B.hw, z0 = -B.hd, z1 = B.hd, sd = Math.min(3.4, B.d * 0.3), tw = 0.07;
    const zp = north ? z0 + sd : z1 - sd;
    cutWall(B, 'x', zp, x0, x1, zb ? [0] : [snap(x0 + B.w * 0.62)]);
    const xbth = snap(x0 + 2.7);
    const sz0 = north ? z0 : zp, sz1 = north ? zp : z1;
    cutWall(B, 'z', xbth, sz0, sz1, [(sz0 + sz1) / 2], { dw: 0.9 });
    let xs = special ? (B.chance(0.5) ? 2.9 : -2.9) : zb ? (B.chance(0.5) ? 2.1 : -2.1) : 0;
    if (Math.abs(xs) > B.hw - 3) xs = 0;
    const lz0 = north ? zp : z0, lz1 = north ? z1 : zp;
    cutWall(B, 'z', xs, lz0, lz1, [xb ? 0 : snap((lz0 + lz1) / 2)]);
    const outer = north ? 'N' : 'S', far = north ? 'S' : 'N';
    const bath = { x0, x1: xbth - tw, z0: sz0 + (north ? 0 : tw), z1: sz1 - (north ? tw : 0) };
    const kitchen = { x0: xbth + tw, x1, z0: bath.z0, z1: bath.z1 };
    const A = { x0, x1: xs - tw, z0: lz0 + (north ? tw : 0), z1: lz1 - (north ? 0 : tw) };
    const Bd = { x0: xs + tw, x1, z0: A.z0, z1: A.z1 };
    const [living, bed] = (A.x1 - A.x0) >= (Bd.x1 - Bd.x0) ? [A, Bd] : [Bd, A];
    // санузел
    furnish(B, bath, [{ id: 'bath', walls: [outer] }, { id: 'toilet', walls: ['W', outer] }, { id: 'bsink', walls: ['E', 'W', far] }, { id: 'washer', walls: [far, 'W'] }]);
    // кухня: гарнитур вдоль наружной стены, стол со стульями
    const kr = furnish(B, kitchen, [{ id: 'fridge', walls: [outer], at: 'end' }, { id: 'kcab', walls: [outer], at: 0.2 }, { id: 'ksink', walls: [outer], at: 0.35 }, { id: 'stove', walls: [outer], at: 0.5 }, { id: 'kcab_drawer', walls: [outer], at: 0.65 }]);
    if (kr[1]) B.on('microwave', kr[1], 0, 0);
    const kt = furnish(B, kitchen, [{ id: 'table', island: true, clear: 1.0 }])[0]; if (kt) chairsAround(B, kt, 'stool', 3);
    // большая комната: диван, «стенка», телевизор, ковёр
    const lv = furnish(B, living, [{ id: 'sofa', walls: [far, 'W', 'E'], at: 'center' }, { id: 'bookcase_wide', walls: ['W', 'E', outer] }, { id: 'bookcase_wide', walls: ['W', 'E', outer] }, { id: 'tv_cabinet', walls: [outer, 'E', 'W'], at: 'center' }, { id: 'armchair', walls: ['E', 'W', far] }, { id: 'lamp_floor', walls: [far, outer], at: 'start' }, { id: 'plant', walls: [outer, far], at: 'end' }]);
    if (lv[3]) B.on('tv_old', lv[3], 0, 0);
    const ct = furnish(B, living, [{ id: 'table_coffee', island: true, clear: 0.6 }])[0];
    B.put('rug', snap((living.x0 + living.x1) / 2), snap((living.z0 + living.z1) / 2), 0, { force: true });
    furnish(B, living, [{ id: 'carpet_wall', walls: ['W', 'E', far], at: 'center', y: 1.2, gap: 0.01 }]);
    // спальня
    const br = furnish(B, bed, [{ id: 'bed_double', walls: [far, 'E', 'W'], at: 'center' }, { id: 'wardrobe', walls: ['E', 'W', outer] }, { id: 'dresser', walls: [outer, 'E', 'W'] }, { id: 'nightstand', walls: [far], at: 0.15 }, { id: 'plant_small', walls: [outer] }]);
    B.put('rug_round', snap((bed.x0 + bed.x1) / 2), snap((bed.z0 + bed.z1) / 2), 0, { force: true });
    // свет — по лампе на комнату
    for (const r of [kitchen, living, bed, bath]) if (r.x1 - r.x0 > 1.5) B.light(snap((r.x0 + r.x1) / 2), snap((r.z0 + r.z1) / 2), { col: 0xfff0d0, i: 1.2, d: 7 });
    clutter(B, 'home', 6); guards(B, 2);
  });
  // ------------------------------------------------------------ магазин «Продукты»: прилавок у глухой стены, стеллажи рядами, холодильники, касса у входа
  add('town', 'plan', function grocery(B) {
    B.indoor = true; B.H = 3.2; B.ceilTex = 'office_ceiling'; B.wallTex = 'tiles_white'; B.floorTex = 'tiles_floor';
    lanes(B);
    if (vendorReserve && (B.type === 'shop' || B.type === 'wshop')) vendorReserve(B);
    const R = { x0: -B.hw + 0.05, x1: B.hw - 0.05, z0: -B.hd + 0.05, z1: B.hd - 0.05 };
    const sides = freeSides(B).map((s) => SIDE[s]);
    furnish(B, R, [{ id: 'fridge', walls: sides.slice(1).concat(sides.slice(0, 1)) }, { id: 'fridge', walls: sides.slice(1).concat(sides.slice(0, 1)) }, { id: 'fridge', walls: sides.slice(1).concat(sides.slice(0, 1)) }, { id: 'fridge_small', walls: sides.slice(1) }]);
    // стеллажи рядами поперёк зала с шагом 2,2 м
    const zAx = B.d >= B.w;
    for (let r = -2; r <= 2; r++) {
      const off = r * 2.3;
      for (let t = -(zAx ? B.hw : B.hd) + 1.6; t < (zAx ? B.hw : B.hd) - 1.6; t += 2.05) {
        const [x, z] = zAx ? [snap(t, 0.25), snap(off, 0.25)] : [snap(off, 0.25), snap(t, 0.25)];
        if (fits(B, R, x, z, zAx ? 2 : 0.9, zAx ? 0.9 : 2, { h: 1.7, pad: 0.2 })) B.put('gondola', x, z, zAx ? 0 : HP, { force: true, pf: true });
      }
    }
    const ds = doorSides(B)[0];
    if (ds !== undefined) furnish(B, R, [{ id: 'checkout', walls: [SIDE[ds]], at: 0.2 }, { id: 'trashcan', walls: [SIDE[ds]], at: 0.9 }]);
    B.lampGrid(3.6, { fixture: 'ceiling_lamp', col: 0xf0f4ff, dark: 0.25 });
    B.emit('fridge', 0, 1, 0);
    clutter(B, 'shop', 10); guards(B, 2);
  });
  // ------------------------------------------------------------ подъезд: лестничный марш к площадке, почтовые ящики, лифт, батарея
  add('town', 'plan', function stairwell(B) {
    B.indoor = true; B.H = 3.0; B.ceilTex = 'plaster'; B.wallTex = B.pick(['wallpaper_green', 'plaster']); B.floorTex = 'tiles_floor'; B.wallCol = 0xb8c8b0;
    lanes(B);
    const s = freeSides(B)[0] ?? 0, along = s % 2 === 0, len = along ? B.w : B.d, half = along ? B.hd : B.hw;
    const F = frame(B, DV[s][0] * (half - 0.7), DV[s][1] * (half - 0.7), rotFacingIn(s));
    // марш вдоль стены: 8 ступеней по 0,17 м к площадке
    const n = 8, st = 0.3, rise = 0.17, x0 = -len / 2 + 0.6;
    if (len > 6) {
      for (let i = 0; i < n; i++) F.box(x0 + (i + 0.5) * st, rise * (i + 1) / 2, 0, st, rise * (i + 1), 1.2, 'concrete', 0xb0b0a8, { noNav: true });
      F.box(x0 + n * st + 0.75, rise * n / 2, 0, 1.5, rise * n, 1.2, 'concrete', 0xb0b0a8, { noNav: true });
      F.box(x0 + n * st + 0.75, rise * n + 0.5, 0.62, 1.5, 0.05, 0.05, 'metal_dark', 0xffffff, { noNav: true, noCol: true });
      for (let i = 0; i <= n; i += 2) F.box(x0 + i * st, rise * i + 0.5, 0.62, 0.04, 1.0, 0.04, 'metal_dark', 0xffffff, { noNav: true, noCol: true });
      F.box(x0 + n * st + 0.75, rise * n + 1.05, -0.55, 1.1, 2.1, 0.06, null, 0x3a2a1a, { noNav: true, noCol: true });   // дверь квартиры на площадке
      F.mark(x0 + (n * st + 1.5) / 2, 0, n * st + 1.5, 1.3, false);
    }
    // лифт напротив, почтовые ящики и батарея
    const R = { x0: -B.hw + 0.05, x1: B.hw - 0.05, z0: -B.hd + 0.05, z1: B.hd - 0.05 };
    const os = SIDE[(s + 2) % 4];
    const fs = freeSides(B).filter((q) => q !== s).map((q) => SIDE[q]);
    const lift = { [os]: true };
    const ws = (fs.length ? fs : [os]);
    furnish(B, R, [{ id: 'locker', walls: ws, at: 'center', s: 1.0 }]);
    { const side = ws[0], q = SIDE.indexOf(side), h2 = q % 2 ? B.hw : B.hd, L = frame(B, DV[q][0] * (h2 - 0.02), DV[q][1] * (h2 - 0.02), rotFacingIn(q));
      L.box(-1.6, 1.25, 0.05, 1.2, 0.7, 0.18, 'metal', 0x6a7a6a, { noNav: true, noCol: true });
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) L.box(-2.05 + i * 0.3, 1.08 + j * 0.34, 0.15, 0.25, 0.28, 0.02, null, 0x3a4a3a, { noNav: true, noCol: true });
      L.box(1.6, 0.45, 0.1, 1.0, 0.6, 0.1, 'metal', 0xc8c8c0, { noNav: true, noCol: true }); }
    B.light(0, 0, { col: 0xe8ffd8, i: 1.0, d: 7, flicker: 1 });
    B.put('poster', 0, -B.hd + 0.02, 0, { force: false, pad: 0 });
    clutter(B, 'home', 5); guards(B, 1);
  });
  // ------------------------------------------------------------ подвал: трубы вдоль стен, бойлер в углу, стеллажи с банками, хлам, лужи
  add('town', 'plan', function basement(B) {
    B.indoor = true; B.H = 2.4; B.ceilTex = 'concrete_dark'; B.wallTex = 'concrete'; B.floorTex = 'concrete_dark';
    lanes(B);
    const pipe = mat('rust', 0x8a6a5a), pipe2 = mat('metal', 0x6a7a6a);
    for (const s of freeSides(B).concat(doorSides(B)).slice(0, 3)) {
      const al = s % 2 === 0, L = al ? B.w : B.d, h = al ? B.hd : B.hw;
      for (const [y, r, m] of [[2.05, 0.09, pipe], [1.82, 0.06, pipe2], [0.3, 0.12, pipe]]) {
        const g = new THREE.CylinderGeometry(r, r, L - 0.2, 8); g.rotateZ(HP); if (!al) g.rotateY(HP);
        g.translate(al ? 0 : DV[s][0] * (h - 0.2), y, al ? DV[s][1] * (h - 0.2) : 0); B.addStatic(g, m);
      }
    }
    const R = { x0: -B.hw + 0.35, x1: B.hw - 0.35, z0: -B.hd + 0.35, z1: B.hd - 0.35 };
    const ws = freeSides(B).map((q) => SIDE[q]).concat(['N', 'E', 'S', 'W']);
    const boiler = place(B, 1.6, 1.6, { wall: true, pad: 0.2 });
    if (boiler) { const g = new THREE.CylinderGeometry(0.62, 0.62, 2.0, 12); g.translate(boiler.x, 1.0, boiler.z); B.addStatic(g, mat('metal', 0x7a8a7a)); B.colliders.push([boiler.x, 1.0, boiler.z, 0.62, 1.0, 0.62]); B.mark(boiler.x, boiler.z, 1.3, 1.3, true); (B.wallRects ||= []).push({ x0: boiler.x - 0.65, x1: boiler.x + 0.65, z0: boiler.z - 0.65, z1: boiler.z + 0.65 }); B.light(boiler.x, boiler.z, { y: 0.6, col: 0xff7a30, i: 0.9, d: 4, fixture: false, flicker: 1 }); }
    const sh = furnish(B, R, [{ id: 'shelf_metal', walls: ws }, { id: 'shelf_metal', walls: ws }, { id: 'box', walls: ws, at: 'end' }, { id: 'box_open', walls: ws, at: 'end' }]);
    for (const s of sh.slice(0, 2)) if (s) { B.on('can', s, -0.5, 0); B.on('bottle', s, 0.3, 0); }
    for (let i = 0; i < 2; i++) { const p = place(B, 1.6, 1.6, { pad: 0.3, wall: true }); if (p) { const F = frame(B, p.x, p.z, p.rot); F.put('tire', -0.35, 0, 0, { litter: true }); F.put('crate', 0.35, -0.2, 0); F.put('bucket', 0.4, 0.55, 0); } }
    for (let i = 0; i < 2; i++) (B.floorPatches ||= []).push({ x: snap(B.R(-B.hw + 2, B.hw - 2)), z: snap(B.R(-B.hd + 2, B.hd - 2)), w: B.R(1, 2), d: B.R(0.8, 1.6), tex: 'water', y: LAYER.decal + i * 0.002 });
    B.emit('drip', 0, 2, 0);
    for (let i = 0; i < 3; i++) { const x = snap(B.R(-B.hw + 2, B.hw - 2)), z = snap(B.R(-B.hd + 2, B.hd - 2)); B.put('hanging_bulb', x, z, 0, { force: true, y: B.H - 0.6 }); B.light(x, z, { y: B.H - 0.35, col: 0xffc880, i: 1.0, d: 6, fixture: false, flicker: B.chance(0.4) ? 1 : 0 }); }
    clutter(B, 'site', 6); guards(B, 2);
  });
  return OUT;
}
