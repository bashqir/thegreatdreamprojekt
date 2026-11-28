// Эстакады и мосты: по настилу ходят игрок и враги, всё ниже — декорация нижнего уровня
// (земля на глубине B.below, опоры, река). Настил кладётся через B.deck — за его краем пола нет,
// по краю невидимый бортик (room.js buildDecks). Ось префаба — локальный x, ширина — по z.
import * as THREE from 'three';
import { mat } from './ps1.js';
import { frame, LAYER } from './prefabs.js';
import { signGantryF, signLines, ROAD_NAMES } from './signs.js';

const NC = { noNav: true, noCol: true };
const depthOf = (B, o) => (o.depth > 0 ? o.depth : B.below > 0 ? B.below : 8);
// настил префаба: прямоугольник в мировых координатах
function deckRect(F, lx, lz, w, d) { const [px, pz] = F.pt(lx, lz); const [ww, dd] = F.dims(w, d); F.B.deck(px, pz, ww, dd); }
function beam(F, a, b, s, tex, col) {
  const A = new THREE.Vector3(...a), E = new THREE.Vector3(...b), d = E.clone().sub(A), L = d.length();
  const g = new THREE.BoxGeometry(s, s, L);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize()));
  g.translate((A.x + E.x) / 2, (A.y + E.y) / 2, (A.z + E.z) / 2);
  F.geo(g, mat(tex, col));
}
// разметка полос вдоль x: пунктир между полосами, сплошные по краям
function marks(F, len, lanes, lw) {
  const W2 = lanes * lw / 2;
  for (let l = 1; l < lanes; l++) { const z = -W2 + l * lw; for (let a = -len / 2 + 1.5; a < len / 2 - 1.5; a += 6) F.patch(a, z, 3, 0.15, null, LAYER.line); }
  for (const s of [-1, 1]) F.patch(0, s * (W2 - 0.3), len, 0.15, null, LAYER.line);
}

// ---------------------------------------------------------------- эстакада
// бетонное полотно на Т-образных опорах, отбойники или металлическое ограждение, фонари, швы
export function overpass(B, x, z, rot, o = {}) {
  const F = frame(B, x, z, rot);
  const len = o.len || 40, lanes = Math.max(1, o.lanes || 2), lw = 3.5, sh = 1.2, W = lanes * lw + sh * 2, dep = depthOf(B, o);
  deckRect(F, 0, 0, len, W);
  // полотно: плита и боковые балки (верх плиты чуть ниже пола настила — без мерцания)
  F.box(0, -0.62, 0, len, 1.2, W + 0.5, 'concrete', 0xb4b0a8, NC);
  for (const s of [-1, 1]) F.box(0, -1.05, s * (W / 2 + 0.1), len, 1.1, 0.5, 'concrete', 0x9c988f, NC);
  // разметка и деформационные швы
  marks(F, len, lanes, lw);
  for (let a = -len / 2 + 12; a < len / 2 - 2; a += 24) F.patch(a, 0, 0.3, W - 0.4, 'metal_dark', LAYER.decal);
  // ограждение
  const kind = o.barrier || 'jersey';
  for (const s of [-1, 1]) {
    const ez = s * (W / 2 - 0.25);
    if (kind === 'jersey') { F.box(0, 0.42, ez, len, 0.84, 0.46, 'concrete', 0xccc8bc, { noNav: false }); F.box(0, 0.86, ez, len, 0.06, 0.2, 'concrete', 0xd8d4c8, NC); }
    else {
      for (let a = -len / 2 + 1; a <= len / 2 - 0.5; a += 2) F.box(a, 0.5, ez, 0.12, 1.0, 0.12, 'metal_dark', 0x8a8a84, NC);
      for (const y of [0.55, 0.95]) F.box(0, y, ez, len, 0.22, 0.06, 'metal', 0xb8b8b0, NC);
    }
  }
  // фонари через 20 м, вразбежку
  if (o.lamps !== false) for (let a = -len / 2 + 6, k = 0; a < len / 2 - 2; a += 20, k++) { const s = k % 2 ? 1 : -1; F.put('lamp_post', a, s * (W / 2 - 0.7), s > 0 ? 180 : 0); }   // на обочине, вплотную к отбойнику
  // рама с указателями над полотном
  if (o.signs !== false && len >= 24) {
    const near = ['town', 'port', 'forest', 'mall', 'construction'];
    signGantryF(B, F.sub(-len / 4, 0, 90), { span: W - 0.5, signs: Array.from({ length: W > 14 ? 2 : 1 }, () => { const ln = signLines(B, near, 2); for (const l of ln) { const i = near.findIndex((z) => l.startsWith(ROAD_NAMES[z] + ' ')); if (i >= 0) near.splice(i, 1); } return { lines: ln }; }) });
  }
  // опоры: колонна и ригель под полотном, до земли нижнего уровня
  const step = o.step || 16;
  for (let a = -len / 2 + step / 2; a < len / 2; a += step) {
    const colH = dep - 1.9;
    if (colH > 0.5) { for (const s of W > 10 ? [-1, 1] : [0]) F.box(a, -dep + colH / 2, s * W * 0.28, 1.6, colH, 1.6, 'concrete', 0xa8a49c, {}); }
    F.box(a, -1.6, 0, 1.6, 0.8, W - 0.6, 'concrete', 0x9c988f, NC);
  }
  return F;
}

// ---------------------------------------------------------------- мост
// стальной мост: настил, перила, фермы (truss) или арка с подвесками (arch), опоры; по желанию река внизу
export function bridge(B, x, z, rot, o = {}) {
  const F = frame(B, x, z, rot);
  const len = o.len || 36, W = o.width || 7, dep = depthOf(B, o), style = o.style || 'truss';
  const ST = ['metal_dark', o.col || 0x6a7268], ST2 = ['metal', 0x9aa0a0];
  deckRect(F, 0, 0, len, W);
  // настил и продольные балки
  F.box(0, -0.32, 0, len, 0.6, W + 0.4, 'concrete', 0xa8a49c, NC);
  for (const s of [-1, 1]) F.box(0, -0.9, s * (W / 2 - 0.3), len, 1.2, 0.35, ...ST, NC);
  for (let a = -len / 2 + 2; a < len / 2; a += 4) F.box(a, -0.75, 0, 0.3, 0.6, W - 0.4, ...ST, NC);
  // перила
  for (const s of [-1, 1]) {
    const ez = s * (W / 2 - 0.12);
    for (let a = -len / 2 + 0.5; a <= len / 2 - 0.4; a += 1.5) F.box(a, 0.55, ez, 0.08, 1.1, 0.08, ...ST2, NC);
    F.box(0, 1.08, ez, len, 0.08, 0.1, ...ST2, NC); F.box(0, 0.55, ez, len, 0.05, 0.05, ...ST2, NC);
  }
  if (style === 'truss') {
    // фермы по бокам над настилом: стойки, верхний пояс, раскосы
    const H = Math.min(5, 2.5 + W * 0.25), n = Math.max(3, Math.round(len / 4)), st = len / n;
    for (const s of [-1, 1]) {
      const zz = s * (W / 2 + 0.15);
      F.box(0, 0.15, zz, len, 0.3, 0.3, ...ST, NC); F.box(0, H, zz, len - st, 0.3, 0.3, ...ST, NC);
      for (let i = 0; i <= n; i++) { const a = -len / 2 + i * st; if (i > 0 && i < n) F.box(a, H / 2, zz, 0.22, H, 0.22, ...ST, NC); }
      for (let i = 0; i < n; i++) { const a0 = -len / 2 + i * st, a1 = a0 + st; if (i < n / 2) beam(F, [a0, 0.2, zz], [a1, H, zz], 0.18, ...ST); else beam(F, [a0, H, zz], [a1, 0.2, zz], 0.18, ...ST); }
    }
    // поперечные связи сверху
    for (let i = 1; i < n; i += 2) F.box(-len / 2 + i * st, H, 0, 0.2, 0.2, W + 0.3, ...ST, NC);
  } else {
    // арка над настилом с подвесками
    const H = Math.min(9, len * 0.2), n = 14;
    for (const s of [-1, 1]) {
      const zz = s * (W / 2 + 0.2);
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n, y = (t) => H * 4 * t * (1 - t), ax = (t) => -len / 2 + t * len;
        beam(F, [ax(t0), y(t0), zz], [ax(t1), y(t1), zz], 0.45, ...ST);
        if (i > 0) F.box(ax(t0), y(t0) / 2, zz, 0.06, y(t0), 0.06, ...ST2, NC);
      }
    }
  }
  // опоры: на концах и посередине (у длинных), до дна
  const piers = len > 30 ? [-len / 2 + 1, 0, len / 2 - 1] : [-len / 2 + 1, len / 2 - 1];
  for (const a of piers) { const h = dep - 1.5; if (h > 0.5) F.box(a, -dep + h / 2, 0, 1.8, h, W * 0.8, 'concrete', 0x8e8a82, {}); }
  // река под мостом: поперёк, во всю ширину комнаты
  if (o.water) { const [px, pz] = F.pt(0, 0); const [ww, dd] = F.dims(len * 0.7, Math.max(B.w, B.d) + 80); B.water_(px, pz, ww, dd, { y: -dep + 0.35 }); }
  return F;
}
