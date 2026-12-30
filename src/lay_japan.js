// Японские многоквартирки и офисы — фоновые здания для улиц (без входа: backdrop по правилам room-design).
//   danchi     — 団地: панельная пятиэтажка 60–70-х, сплошные балконы с перегородками, лестничные клетки с севера, номер корпуса на торце
//   apato      — アパート: двухэтажный дом с наружной стальной лестницей, галереей, дверями с номерами и стиралками
//   mansion    — マンション: 6–15 этажей в плитке, балконы с матовым стеклом, галереи и лифтовая шахта сзади, вход с козырьком
//   officeBlock — オフィスビル: ленточное, сеточное или «дырчатое» остекление, вестибюль, оборудование и щит на крыше
//   glassTower — стеклянная башня: навесная стена, колоннада под нависанием, корона с огнями и названием
//   zakkyo     — 雑居ビル: узкий дом, на каждом этаже свой арендатор и вывеска, сбоку столб-вывеска, сзади пожарная лестница
// Фасад — локальный +z, центр — (0, 0). Всё строится через frame(), поворот кратен 90°.
// Невидимые коллайдеры (hide) закрывают проход сквозь декор: под лестницы, на балконы первого этажа.
import * as THREE from 'three';
import { mat } from './ps1.js';
import { officeFacadeMap } from './districts.js';
import { frame } from './prefabs.js';

const PI = Math.PI;
const NC = { noNav: true, noCol: true };
const FONT = '"Yu Gothic", "Meiryo", "MS Gothic", sans-serif';
const clampI = (v, a, b) => Math.max(a, Math.min(b, Math.round(v)));

// ---------------------------------------------------------------- общие детали
// грань здания как своя система координат: x — вдоль грани (слева направо, если смотреть на неё снаружи), +z — наружу
export const faceOf = (F, side, hw, hd) => (side === 'f' ? F.sub(0, hd, 0) : side === 'b' ? F.sub(0, -hd, 180) : side === 'r' ? F.sub(hw, 0, 90) : F.sub(-hw, 0, 270));

const DARK = 0x141a1e;
// стекло: тёмное, изредка горит
const glassM = (B, lit = 0.05, cols = [0xd8b060, 0xc4dce4]) => mat(null, B.chance(lit) ? B.pick(cols) : DARK, { basic: true });
const frostM = (B, lit = 0.08) => mat(null, B.chance(lit) ? 0xb8c8bc : 0x4a5a60, { basic: true });   // матовое: ванная, кухня
const curtainM = (B) => mat('fabric', B.pick([0x9a8a70, 0x8a9aa0, 0xa08a80, 0x7a8a70, 0xb0a890]));
function pane(G, u, y, w, h, m, out = 0.02) { const g = new THREE.PlaneGeometry(w, h); g.translate(u, y, out); G.geo(g, m); }
// окно жилья: стекло, задёрнутая занавеска или свет
const homeWin = (B, G, u, y, w, h, lit = 0.04, out = 0.02) => pane(G, u, y, w, h, B.chance(0.3) ? curtainM(B) : glassM(B, lit), out);
// стеклянный холл: тёмный или освещённый — потолочная лампа и силуэт стойки или почтовых ящиков за стеклом
function lobby(G, u, y0, w, h, out, lit, kind = 'counter') {
  pane(G, u, y0 + h / 2, w, h, mat(null, lit ? 0x5e5c50 : 0x161c20, { basic: true }), out);
  if (!lit) return;
  pane(G, u, y0 + h - 0.28, w - 0.4, 0.12, mat(null, 0xfff0d0, { basic: true }), out + 0.01);
  if (kind === 'mail') pane(G, u - w * 0.22, y0 + 1.1, Math.min(2.0, w * 0.35), 1.1, mat(null, 0x8a8a82, { basic: true }), out + 0.01);
  else pane(G, u + w * 0.15, y0 + 0.5, Math.min(3, w * 0.3), 1.0, mat(null, 0x2a2620, { basic: true }), out + 0.01);
}
const dim = (c, k) => (Math.round(((c >> 16) & 255) * k) << 16) | (Math.round(((c >> 8) & 255) * k) << 8) | Math.round((c & 255) * k);
// балка между двумя точками (косоуры, поручни лестниц); сечение квадратное, координаты — в системе G
function beam(G, a, b, s, tex, col) {
  const A = new THREE.Vector3(...a), E = new THREE.Vector3(...b), d = E.clone().sub(A), L = d.length();
  const g = new THREE.BoxGeometry(s, s, L);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize()));
  g.translate((A.x + E.x) / 2, (A.y + E.y) / 2, (A.z + E.z) / 2);
  G.geo(g, mat(tex, col));
}
// светящийся плафон / огонь (без источника света — их в комнате мало)
function glow(G, u, y, z, w, h, d, col) { const g = new THREE.BoxGeometry(w, h, d); g.translate(u, y, z); G.geo(g, mat(null, col, { basic: true })); }
// наружный блок кондиционера (室外機): корпус и решётка вентилятора лицом в +z, стоит на y
function acUnit(G, u, y, z, solid = false) {
  G.box(u, y + 0.28, z, 0.8, 0.56, 0.3, null, 0xd8d8d0, solid ? {} : NC);
  const g = new THREE.CircleGeometry(0.19, 10); g.translate(u - 0.12, y + 0.28, z + 0.152); G.geo(g, mat(null, 0x2a2c2e));
}
const CLOTH = [0xd8d8d0, 0x8aa0c8, 0xc89090, 0x9ab088, 0xe0d0a0, 0x505860, 0xe8e8e8];
// бельё на шесте (物干し竿): sup > 0 — шест висит на крючьях с потолка, sup < 0 — стоит на стойках высотой −sup
function poleLaundry(B, G, u, y, z, w, sup = 0.25) {
  G.box(u, y, z, w, 0.03, 0.03, 'metal', 0xc8c8c8, NC);
  const L = Math.abs(sup);
  for (const k of [-1, 1]) G.box(u + k * (w / 2 - 0.1), sup > 0 ? y + L / 2 : y - L / 2, z, 0.03, L, 0.03, 'metal', 0xb0b0b0, NC);
  const n = 1 + Math.floor(B.rng() * 4);
  for (let i = 0; i < n; i++) {
    const cw = B.R(0.35, 0.7), ch = B.R(0.4, 0.75);
    const g = new THREE.PlaneGeometry(cw, ch); g.translate(u + B.R(-w / 2 + cw / 2 + 0.15, w / 2 - cw / 2 - 0.15), y - ch / 2 - 0.03, z);
    G.geo(g, mat('fabric', B.pick(CLOTH), { side: 'double' }));
  }
}
const FUTON = [0xd8c8a8, 0xc87a7a, 0x7a9ac8, 0xe0e0d8, 0x9ab07a];
// футон сушится на перилах: свисает наружу; ytop — верх ограждения, z — его наружная плоскость
function futon(B, G, u, ytop, z) {
  const c = B.pick(FUTON);
  G.box(u, ytop - 0.36, z + 0.035, 1.0, 0.7, 0.05, 'fabric', c, NC);
  G.box(u, ytop + 0.025, z - 0.08, 1.0, 0.05, 0.24, 'fabric', c, NC);
}
// парапет по краю крыши и покрытие кровли
function parapet(F, w, d, y, h = 0.6, tex = 'concrete', col = 0xc8c4b8, t = 0.15) {
  F.box(0, y + h / 2, d / 2 - t / 2, w, h, t, tex, col, NC); F.box(0, y + h / 2, -d / 2 + t / 2, w, h, t, tex, col, NC);
  F.box(w / 2 - t / 2, y + h / 2, 0, t, h, d - 2 * t, tex, col, NC); F.box(-w / 2 + t / 2, y + h / 2, 0, t, h, d - 2 * t, tex, col, NC);
  F.box(0, y + 0.02, 0, w - 2 * t, 0.04, d - 2 * t, 'concrete_dark', 0x8a8a84, NC);
}
// панельный бак (FRP-панели в клетку) на стальной раме, с лесенкой
function panelTank(F, x, z, y, w = 3, d = 2, h = 2) {
  for (const a of [-1, 1]) for (const b of [-1, 1]) F.box(x + a * (w / 2 - 0.1), y + 0.4, z + b * (d / 2 - 0.1), 0.12, 0.8, 0.12, 'metal_dark', 0xffffff, NC);
  F.box(x, y + 0.84, z, w + 0.1, 0.08, d + 0.1, 'metal_dark', 0xffffff, NC);
  F.box(x, y + 0.88 + h / 2, z, w, h, d, 'tiles_white', 0xc8dce4, { ...NC, tile: 4 });
  F.box(x + w / 2 - 0.4, y + 0.92 + h, z, 0.5, 0.08, 0.5, 'metal', 0xb0b0b0, NC);
  F.box(x - w / 2 - 0.04, y + 0.84 + (h + 0.2) / 2, z, 0.04, h + 1.0, 0.4, 'metal_dark', 0xffffff, NC);
}
// телеантенна: мачта и поперечины
function tvAntenna(F, x, z, y) {
  F.box(x, y + 1.5, z, 0.05, 3, 0.05, 'metal', 0xb0b0b0, NC);
  for (let i = 0; i < 3; i++) F.box(x, y + 2.2 + i * 0.35, z, 1.0 - i * 0.22, 0.03, 0.03, 'metal', 0xb0b0b0, NC);
}
// конденсатор на крыше офиса: короб с вентилятором сверху
function condenser(F, x, z, y) {
  F.box(x, y + 0.55, z, 1.6, 1.1, 1.0, 'metal', 0xb8bcc0, NC);
  const g = new THREE.CircleGeometry(0.38, 10); g.rotateX(-PI / 2); g.translate(x, y + 1.11, z); F.geo(g, mat(null, 0x2a2a2a));
}
// рекламный щит на крыше: стальные стойки с подкосами и полотно лицом в +z; z — плоскость полотна
function roofSign(F, x, z, y, w, text, bg, fg) {
  const h = Math.min(3.0, Math.max(1.4, w * 0.24));
  for (const k of [-0.4, 0, 0.4]) { const px = x + k * w; F.box(px, y + 1.0, z - 0.12, 0.12, 2.0, 0.12, 'metal_dark', 0xffffff, NC); beam(F, [px, y, z - 1.3], [px, y + 1.9, z - 0.12], 0.08, 'metal_dark', 0xffffff); }
  F.box(x, y + 2.0 + h / 2, z - 0.08, w, h, 0.1, 'metal_dark', 0x5a5a5a, NC);
  F.label(text, x, y + 2.0 + h / 2, z + 0.03, 0, { w: 256, h: 64, size: 44, pw: w - 0.2, ph: h - 0.2, bg, fg, border: fg, font: FONT });
}
// двускатная крыша, конёк вдоль x посередине z0..z1; фронтоны на торцах здания (xg) — цветом стен
function gable(F, x0, x1, z0, z1, y, rise, tex, col, xg, wtex, wcol) {
  const zm = (z0 + z1) / 2, yr = y + rise, s = Math.hypot(zm - z0, rise), L = (x1 - x0) / 2, V = s / 2;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([x0, y, z0, x1, y, z0, x1, yr, zm, x0, y, z0, x1, yr, zm, x0, yr, zm, x0, yr, zm, x1, yr, zm, x1, y, z1, x0, yr, zm, x1, y, z1, x0, y, z1], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, L, 0, L, V, 0, 0, L, V, 0, V, 0, V, L, V, L, 0, 0, V, L, 0, 0, 0], 2));
  g.computeVertexNormals(); F.geo(g, mat(tex, col, { side: 'double' }));
  const t = new THREE.BufferGeometry(), P = [], U = [];
  for (const x of xg) { P.push(x, y, z0, x, yr, zm, x, y, z1); U.push(0, 0, (zm - z0) / 2, rise / 2, (z1 - z0) / 2, 0); }
  t.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); t.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  t.computeVertexNormals(); F.geo(t, mat(wtex, wcol, { side: 'double' }));
}

// ---------------------------------------------------------------- 団地: панельная пятиэтажка
// юг (+z): балконы во всю длину, перегородки между квартирами, бельё, футоны, кондиционеры;
// север: лестничные клетки на две квартиры, будки выхода на крышу; торцы — номер корпуса
export function danchi(B, x, z, rot, o = {}) {
  const F = frame(B, x, z, rot);
  const floors = clampI(o.floors || 5, 2, 8), len = Math.max(16, o.len || 36), D = 8, FH = 2.7, P = 0.45, BD = 1.1;
  const hw = len / 2, hd = D / 2, top = P + floors * FH, fy = (f) => P + f * FH;
  const tint = B.pick([0xf2ece0, 0xf2ece0, 0xe4ead8, 0xdfe4ea, 0xeee0d8]), RC = 0xf4f0e8;
  const kind = o.rail || B.pick(['concrete', 'mixed', 'rail']), rcol = B.pick([0x6a7a6a, 0x8a8a80, 0x5a6a80, 0x7a5a4a]);
  const units = Math.max(2, Math.floor(len / 5.6)), uw = len / units, U = (i) => -hw + (i + 0.5) * uw;
  F.box(0, top / 2, 0, len, top, D, 'plaster', tint, { tile: 3 });
  F.box(0, P / 2, 0, len + 0.1, P, D + 0.1, 'concrete_dark', 0x9a9a92, NC);
  const fr = faceOf(F, 'f', hw, hd), bk = faceOf(F, 'b', hw, hd);
  for (let f = 0; f <= floors; f++) {
    const y = fy(f);
    if (f === 0) fr.box(0, P / 2, BD / 2, len, P, BD, 'concrete_dark', 0x9a9a92, NC);
    else fr.box(0, y - 0.07, BD / 2, len, 0.14, BD, 'plaster', RC, NC);
    if (f === floors) break;
    const solid = f === 0, so = solid ? {} : NC;   // на первый этаж с улицы не залезть
    for (const k of [-1, 1]) fr.box(k * (hw - 0.075), y + (FH - 0.14) / 2, BD / 2, 0.15, FH - 0.14, BD, 'plaster', tint, so);
    railing(fr, y, BD, len - 0.3, kind, RC, rcol, solid);
    for (let i = 1; i < units; i++) if (solid || !B.chance(0.06)) fr.box(-hw + i * uw, y + 0.95, BD / 2 - 0.04, 0.04, 1.8, BD - 0.16, null, 0xe0ddd0, so);
    for (let i = 0; i < units; i++) {
      const u = U(i);
      homeWin(B, fr, u - uw * 0.12, y + 1.0, 2.6, 1.85);
      fr.box(u - uw * 0.12, y + 1.0, 0.03, 0.05, 1.85, 0.04, null, 0xb8b8b0, NC);
      homeWin(B, fr, u + uw * 0.3, y + 1.45, 1.1, 1.0);
      if (B.chance(0.55)) acUnit(fr, u + uw / 2 - 0.65, y, 0.3);
      if (B.chance(0.3)) poleLaundry(B, fr, u - 0.3, y + 2.0, BD - 0.3, uw - 1.4, FH - 2.14);
      if (B.chance(0.09)) futon(B, fr, u + B.R(-1.2, 0.4), y + 1.1, BD);
      if (B.chance(0.12)) fr.box(u - uw / 2 + 0.5, y + 0.22, 0.6, 0.4, 0.44, 0.4, null, 0x6a5a48, NC);   // горшок/ящик
    }
  }
  // север: лестничные клетки между парами квартир (в системе северной грани x идёт в обратную сторону)
  const stairs = []; for (let b = 1; b < units; b += 2) stairs.push(-hw + b * uw);
  const lampAt = B.chance(0.6) ? B.pick(stairs) : null;
  stairs.forEach((s, k) => {
    const u = -s;
    bk.box(u, (top + 2.4) / 2, -0.7, 2.8, top + 2.4, 2.6, 'plaster', tint, {});
    for (let f = 0; f < floors; f++) {
      const yo = fy(f) + FH / 2 + 1.45;
      pane(bk, u, yo, 2.0, 0.9, mat(null, B.chance(0.3) ? 0xa8bcb4 : 0x1c2022, { basic: true }), 0.62);
      bk.box(u, yo - 0.5, 0.66, 2.3, 0.1, 0.12, 'concrete', RC, NC);
    }
    pane(bk, u, P + 1.0, 1.5, 2.0, mat(null, 0x0c0e10, { basic: true }), 0.62);
    bk.box(u, P + 2.15, 1.05, 2.0, 0.26, 0.9, 'concrete', RC, NC);
    bk.box(u, P / 2, 1.1, 2.0, P, 1.0, 'concrete', 0xa8a8a0, {});
    bk.label(`${100 + 2 * k + 1}〜${floors * 100 + 2 * k + 2}`, u, P + 2.15, 1.54, 0, { w: 112, h: 24, size: 14, pw: 1.1, ph: 0.2, bg: '#e8e4d8', fg: '#2a3a5a', border: '#5a6a7a', font: FONT });
    bk.box(u + 1.46, top / 2, 0.08, 0.08, top, 0.1, 'metal', 0x9a9a90, NC);
    if (s === lampAt) bk.light(u, 1.3, { y: P + 1.95, col: 0xd8e8e0, i: 1.0, d: 6 });
  });
  for (let i = 0; i < units; i++) for (let f = 0; f < floors; f++) {
    const u = -U(i), y = fy(f);
    for (const du of [-0.9, 0.9]) { pane(bk, u + du, y + 1.55, 0.8, 0.8, frostM(B)); for (const g of [-0.22, 0, 0.22]) bk.box(u + du + g, y + 1.55, 0.05, 0.03, 0.9, 0.03, 'metal', 0xb0b0a8, NC); }
  }
  // торцы: номер корпуса краской
  const num = o.num || 1 + Math.floor(B.rng() * 24);
  for (const sd of ['l', 'r']) {
    const G = faceOf(F, sd, hw, hd);
    G.label(String(num), 0, top - 1.9, 0.05, 0, { w: 64, h: 64, size: 50, pw: 2.6, ph: 2.6, fg: '#2a4a7a', paint: true, font: FONT });
    G.label('号棟', 0, top - 3.55, 0.05, 0, { w: 96, h: 32, size: 26, pw: 1.5, ph: 0.5, fg: '#2a4a7a', paint: true, font: FONT });
  }
  parapet(F, len, D, top, 0.5, 'plaster', tint);
  panelTank(F, stairs[0] + 4.5, -0.3, top);
  tvAntenna(F, hw - 3, 1.5, top); if (len > 24) tvAntenna(F, -hw + 5, 2.0, top);
  return F;
}
// ограждение балконов во всю длину: бетонный парапет / бетон с перилами / решётка
function railing(G, y, BD, len, kind, cc, rc, solid) {
  const z = BD - 0.06, o = solid ? {} : NC;
  if (kind === 'concrete') { G.box(0, y + 0.55, z, len, 1.1, 0.12, 'plaster', cc, o); return; }
  if (kind === 'mixed') { G.box(0, y + 0.35, z, len, 0.7, 0.12, 'plaster', cc, o); G.box(0, y + 0.88, z, len, 0.04, 0.04, 'metal_dark', rc, NC); }
  else { G.box(0, y + 0.06, z, len, 0.06, 0.06, 'metal_dark', rc, NC); for (let u = -len / 2 + 0.25; u < len / 2; u += 0.5) G.box(u, y + 0.56, z, 0.035, 0.98, 0.035, 'metal_dark', rc, NC); }
  G.box(0, y + 1.07, z, len, 0.06, 0.08, 'metal_dark', rc, NC);
  if (solid) G.box(0, y + 0.6, z, len, 1.2, 0.14, null, 0, { hide: true });
}

// ---------------------------------------------------------------- アパート: двухэтажка с галереей
// спереди: двери квартир, кухонные окна с решётками, счётчики, стиралки; галерея 2-го этажа на стойках;
// у торца +x — стальная лестница к галерее; сзади — окна, балкончики с бельём; на торце −x — название дома
const APATO_WALL = { cream: ['plaster', 0xeee6d4], beige: ['plaster', 0xe0d0b8], siding: ['corrugated', 0xd8dcd8], tile: ['brick_white', 0xffffff] };
const APATO_NAMES = ['青葉荘', 'さくら荘', '第二松風荘', 'コーポ田中', 'ハイツ緑ヶ丘', 'メゾン若葉', 'コーポ鈴木', '日の出荘', 'ハイツ朝日', '白梅荘'];
export function apato(B, x, z, rot, o = {}) {
  const F = frame(B, x, z, rot);
  const n = clampI(o.units || 4, 2, 8), UW = 4, D = 7, FH = 2.75, P = 0.3, CW = 1.2;
  const len = n * UW, hw = len / 2, hd = D / 2, y2 = P + FH, top = P + 2 * FH;
  const [stex, scol] = APATO_WALL[o.wall] || APATO_WALL[B.pick(['cream', 'cream', 'beige', 'beige', 'siding', 'tile'])];
  const dcol = B.pick([0xc8b898, 0x6a4a30, 0x4a7a78, 0x9a9a92, 0x8a3a2a]), rcol = B.pick([0x6a6a68, 0x4a5a6a, 0x7a6a5a]);
  const [rtex, rc] = B.pick([['metal_dark', 0x3a4a6a], ['metal_dark', 0x6a3a2a], ['concrete_dark', 0x5a5a5a], ['corrugated', 0x7a8a9a]]);
  F.box(0, top / 2, 0, len, top, D, stex, scol, {});
  F.box(0, P / 2, 0, len + 0.1, P, D + 0.1, 'concrete', 0xa09a90, NC);
  const fr = faceOf(F, 'f', hw, hd), SL = len + 1.2, SC = 0.6;   // галерея уходит за торец, к лестнице
  fr.box(SC, y2 - 0.08, CW / 2, SL, 0.16, CW, 'concrete', 0xb8b4aa, NC);
  fr.box(SC, y2 + 1.0, CW - 0.04, SL, 0.05, 0.06, 'metal_dark', rcol, NC);
  if (B.chance(0.5)) fr.box(SC, y2 + 0.5, CW - 0.04, SL, 0.85, 0.04, 'corrugated', B.pick([0xc8c0a8, 0x8a9aa8, 0xa8b8a0]), NC);
  else for (let u = -hw + 0.1; u < hw + 1.15; u += 0.25) fr.box(u, y2 + 0.5, CW - 0.04, 0.03, 0.95, 0.03, 'metal_dark', rcol, NC);
  fr.box(-hw + 0.03, y2 + 0.5, CW / 2, 0.04, 1.0, CW - 0.1, 'metal_dark', rcol, NC);
  const posts = new Set([-hw + 0.08, hw + 1.12]); for (let i = 2; i < n; i += 2) posts.add(-hw + i * UW);
  for (const u of posts) fr.box(u, (y2 - 0.16) / 2, CW - 0.08, 0.12, y2 - 0.16, 0.12, 'metal_dark', rcol, {});
  for (let f = 0; f < 2; f++) for (let i = 0; i < n; i++) {
    const u = -hw + (i + 0.5) * UW, y = f ? y2 : P, solid = f === 0;
    fr.box(u - 1.0, y + 1.0, 0.03, 0.85, 2.0, 0.06, null, dcol, NC);
    fr.box(u - 0.66, y + 1.0, 0.07, 0.04, 0.12, 0.04, 'metal', 0xd0d0d0, NC);
    pane(fr, u + 0.45, y + 1.5, 0.9, 0.7, frostM(B));
    for (const g of [-0.3, -0.1, 0.1, 0.3]) fr.box(u + 0.45 + g, y + 1.5, 0.06, 0.025, 0.8, 0.025, 'metal', 0xb0b0a8, NC);
    fr.box(u - 0.2, y + 1.9, 0.09, 0.32, 0.45, 0.16, 'metal', 0xb8b8b0, NC);
    fr.label(`${f + 1}0${i + 1}`, u - 1.0, y + 2.18, 0.05, 0, { w: 48, h: 20, size: 13, pw: 0.34, ph: 0.14, bg: '#e8e4d8', fg: '#202020', border: '#808078', font: FONT });
    if (B.chance(0.55)) { fr.box(u + 1.35, y + 0.43, 0.38, 0.6, 0.86, 0.58, null, 0xe4e4e0, solid ? {} : NC); fr.box(u + 1.35, y + 0.87, 0.38, 0.5, 0.02, 0.48, null, 0x8a9aa0, NC); }
    glow(fr, u - 0.2, f ? top - 0.35 : y2 - 0.45, 0.08, 0.18, 0.1, 0.12, B.chance(0.4) ? 0xfff0c0 : 0x8a8a80);
  }
  if (B.chance(0.5)) fr.light(0, 0.7, { y: y2 - 0.35, col: 0xfff0c0, i: 1.0, d: 6 });
  // крыша со свесом над галереей, фронтоны на торцах
  gable(F, -hw - 0.45, hw + 0.45, -hd - 0.45, hd + CW + 0.3, top, B.pick([0.9, 1.1, 1.3]), rtex, rc, [-hw, hw], stex, scol);
  // стальная лестница вдоль торца +x: снизу (середина торца) вверх к площадке галереи
  const nS = 12;
  for (let k = 0; k < nS; k++) F.box(hw + 0.6, (k + 1) * y2 / nS - 0.03, (k + 0.5) * hd / nS, 1.0, 0.05, hd / nS + 0.02, 'metal_dark', rcol, NC);
  for (const sx of [hw + 0.1, hw + 1.1]) beam(F, [sx, -0.05, 0], [sx, y2 - 0.05, hd], 0.1, 'metal_dark', rcol);
  beam(F, [hw + 1.12, 1.0, 0.05], [hw + 1.12, y2 + 1.0, hd], 0.05, 'metal_dark', rcol);
  F.box(hw + 1.12, 0.5, 0.05, 0.05, 1.0, 0.05, 'metal_dark', rcol, NC);
  F.box(hw + 1.17, y2 + 0.5, hd + CW / 2, 0.04, 1.0, CW, 'metal_dark', rcol, NC);
  F.box(hw + 0.6, 1.1, hd / 2, 1.2, 2.2, hd, null, 0, { hide: true });   // под лестницу не пройти
  const rf = faceOf(F, 'r', hw, hd);
  rf.box(1.0, P + 1.0, 0.14, 1.2, 0.7, 0.28, 'metal', 0xc8c4b0, {});      // почтовые ящики
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) rf.box(0.55 + c * 0.3, P + 0.82 + r * 0.33, 0.285, 0.22, 0.03, 0.01, null, 0x2a2a2a, NC);
  const lf = faceOf(F, 'l', hw, hd);
  lf.label(o.name || B.pick(APATO_NAMES), 0, top - 0.9, 0.05, 0, { w: 160, h: 40, size: 24, pw: 2.2, ph: 0.55, bg: '#e8e4d8', fg: '#3a2a1a', border: '#6a5a4a', font: FONT });
  // сзади: окна, балкончики 2-го этажа, кондиционеры, бельё во дворе
  const bk = faceOf(F, 'b', hw, hd);
  for (let f = 0; f < 2; f++) for (let i = 0; i < n; i++) {
    const u = hw - (i + 0.5) * UW, y = f ? y2 : P;
    homeWin(B, bk, u - 0.3, y + 1.0, 1.7, 1.8);
    pane(bk, u + 1.2, y + 1.5, 0.6, 0.6, frostM(B));
    if (f) {
      bk.box(u - 0.3, y - 0.06, 0.4, 2.4, 0.12, 0.8, 'concrete', 0xb8b4aa, NC);
      bk.box(u - 0.3, y + 0.95, 0.78, 2.4, 0.05, 0.05, 'metal_dark', rcol, NC);
      for (let g = -1.1; g <= 1.11; g += 0.2) bk.box(u - 0.3 + g, y + 0.48, 0.78, 0.03, 0.9, 0.03, 'metal_dark', rcol, NC);
      for (const k of [-1, 1]) bk.box(u - 0.3 + k * 1.18, y + 0.48, 0.4, 0.04, 0.9, 0.76, 'metal_dark', rcol, NC);
      if (B.chance(0.4)) poleLaundry(B, bk, u - 0.3, y + 1.75, 0.55, 2.1, -1.7);
      if (B.chance(0.4)) acUnit(bk, u + 0.35, y, 0.25);
    } else {
      if (B.chance(0.5)) acUnit(bk, u + 1.3, 0, 0.25, true);
      if (B.chance(0.25)) poleLaundry(B, bk, u - 0.4, 1.75, 1.3, 2.0, -1.75);
    }
  }
  return F;
}

// ---------------------------------------------------------------- マンション: многоэтажка в плитке
const MANSION_TILE = { beige: ['tiles_white', 0xd8c8b0], brown: ['tiles_white', 0xa88a70], gray: ['tiles_white', 0xb8b8b4], white: ['tiles_white', 0xe8e8e2] };
const MANSION_NAMES = ['メゾン桜台', 'グランハイツ光が丘', 'パークサイド朝霧', 'サンハイツ新町', 'シャトー白樺', 'ヴィラ若葉台', 'エスポワール南町'];
export function mansion(B, x, z, rot, o = {}) {
  const F = frame(B, x, z, rot);
  const floors = clampI(o.floors || 8, 4, 15), len = Math.max(14, o.len || 26), D = 11, FH = 3.0, P = 0.3, BD = 1.5, CW = 1.4;
  const hw = len / 2, hd = D / 2, top = P + floors * FH, fy = (f) => P + f * FH;
  const [ttex, tcol] = MANSION_TILE[o.tile] || B.pick(Object.values(MANSION_TILE));
  const units = Math.max(2, Math.floor(len / 6.4)), uw = len / units, U = (i) => -hw + (i + 0.5) * uw, ent = Math.floor(units / 2);
  const SLAB = 0xe8e6e0, FROST = B.pick([0x9fb2b8, 0xa8b0b4, 0x8a9aa4]), dcol = B.pick([0x6a5040, 0x4a4a50, 0x8a7a68]);
  F.box(0, top / 2, 0, len, top, D, ttex, tcol, { tile: 1 });
  F.box(0, P / 2, 0, len + 0.1, P, D + 0.1, 'concrete_dark', 0x8a8a84, NC);
  const fr = faceOf(F, 'f', hw, hd);
  // юг: балконы по квартирам, матовое стекло, алюминиевый поручень, перегородки
  for (let f = 0; f <= floors; f++) {
    const y = fy(f);
    for (let i = 0; i < units; i++) {
      const u = U(i);
      if (f === floors) { fr.box(u, y - 0.09, BD / 2, uw, 0.18, BD, 'concrete', SLAB, NC); continue; }
      if (f === 0 && i === ent) { for (const k of [-1, 1]) fr.box(u + k * (uw / 2 - 0.03), y + (FH - 0.18) / 2, BD / 2, 0.06, FH - 0.18, BD - 0.04, ttex, tcol, {}); continue; }
      const solid = f === 0, so = solid ? {} : NC;
      if (f > 0) fr.box(u, y - 0.09, BD / 2, uw, 0.18, BD, 'concrete', SLAB, NC);
      else fr.box(u, P / 2, BD / 2, uw, P, BD, 'concrete_dark', 0x8a8a84, NC);
      fr.box(u, y + 0.5, BD - 0.05, uw - 0.1, 0.95, 0.04, null, FROST, so);
      fr.box(u, y + 1.02, BD - 0.05, uw, 0.07, 0.08, null, 0xc8c8c4, NC);
      fr.box(u - uw / 2 + 0.03, y + (FH - 0.18) / 2, BD / 2, 0.06, FH - 0.18, BD - 0.04, i ? null : ttex, i ? 0xdcdcd4 : tcol, so);
      if (i === units - 1) fr.box(hw - 0.03, y + (FH - 0.18) / 2, BD / 2, 0.06, FH - 0.18, BD - 0.04, ttex, tcol, so);
      homeWin(B, fr, u - 0.5, y + 1.1, 2.8, 2.0, 0.05);
      fr.box(u - 0.5, y + 1.1, 0.03, 0.05, 2.0, 0.04, null, 0xc0c0bc, NC);
      homeWin(B, fr, u + uw / 2 - 1.1, y + 1.5, 1.2, 1.2, 0.05);
      if (B.chance(0.7)) acUnit(fr, u + uw / 2 - 0.7, y, 0.3);
      if (B.chance(0.25)) poleLaundry(B, fr, u - 0.6, y + 2.15, BD - 0.4, uw - 2.2, 0.55);
      if (B.chance(0.15)) fr.box(u - uw / 2 + 0.6, y + 0.25, 0.3, 0.6, 0.5, 0.3, null, 0x3a5a2a, NC);
    }
  }
  // вход: остеклённый холл, козырёк на стойках с названием дома
  const ue = U(ent), name = o.name || B.pick(MANSION_NAMES);
  lobby(fr, ue, P, uw - 1.2, 2.8, 0.05, B.chance(0.45), 'mail');
  for (const k of [-1, 0, 1]) fr.box(ue + k * (uw - 1.2) / 2, P + 1.4, 0.08, 0.08, 2.8, 0.06, 'metal', 0xc0c0c0, NC);
  fr.box(ue, P + 2.84, 0.08, uw - 1.1, 0.08, 0.06, 'metal', 0xc0c0c0, NC);
  fr.box(ue, P / 2, 1.8, uw - 0.12, P, 3.6, 'tiles_floor', 0xffffff, {});
  fr.box(ue, P + FH - 0.45, BD + 1.0, uw - 1.0, 0.5, 2.0, 'concrete', SLAB, NC);
  for (const k of [-1, 1]) fr.box(ue + k * (uw / 2 - 0.8), (P + FH - 0.7) / 2 + P / 2, BD + 1.8, 0.16, P + FH - 0.7 - P, 0.16, 'metal', 0xb0b0b0, {});
  fr.label(name, ue, P + FH - 0.45, BD + 2.05, 0, { w: 256, h: 32, size: 20, pw: uw - 1.4, ph: 0.4, fg: '#e8e0c8', paint: true, font: FONT });
  if (B.chance(0.6)) fr.light(ue, BD + 1.0, { y: P + FH - 0.8, col: 0xfff0d0, i: 1.2, d: 7 });
  // север: галереи с парапетом, двери, плафоны; у края — лифт и лестница с машинным отделением над крышей
  const bk = faceOf(F, 'b', hw, hd);
  for (let f = 1; f <= floors; f++) {
    const y = fy(f);
    bk.box(0, y - 0.09, CW / 2, len, 0.18, CW, 'concrete', SLAB, NC);
    if (f === floors) break;
    bk.box(0, y + 0.55, CW - 0.06, len, 1.1, 0.12, ttex, tcol, { ...NC, tile: 1 });
    bk.box(0, y + 1.12, CW - 0.06, len, 0.05, 0.14, 'metal', 0xc0c0bc, NC);
    for (let i = 0; i < units; i++) {
      const u = -U(i);
      bk.box(u - 0.8, y + 1.05, 0.03, 0.9, 2.05, 0.05, null, dcol, NC);
      pane(bk, u + 0.8, y + 1.55, 0.9, 0.7, frostM(B));
      glow(bk, u, y + FH - 0.21, 0.6, 0.25, 0.06, 0.25, B.chance(0.5) ? 0xe8f0e0 : 0x8a8a80);
    }
  }
  for (let i = 0; i < units; i++) { const u = -U(i); pane(bk, u - 0.8, P + 1.5, 1.2, 1.0, frostM(B)); pane(bk, u + 0.9, P + 1.5, 1.2, 1.0, frostM(B)); }
  const cx = hw - 2.2;   // ядро: лифт и лестница
  F.box(cx, (top + 3.2) / 2, -hd - 1.0, 3.6, top + 3.2, 4.0, ttex, tcol, { tile: 1 });
  for (let f = 0; f < floors; f++) pane(bk, -cx, fy(f) + 1.8, 0.7, 1.1, frostM(B, 0.3), 3.02);
  for (const sd of ['l', 'r']) {
    const G = faceOf(F, sd, hw, hd);
    for (let f = 0; f < floors; f++) {
      const y = fy(f);
      for (const u of [-2.2, 2.2]) pane(G, u, y + 1.5, 0.9, 1.2, glassM(B, 0.04));
      if (B.chance(0.25)) { G.box(0, y + 0.9, 0.3, 0.9, 0.04, 0.5, 'metal', 0xa0a0a0, NC); acUnit(G, 0, y + 0.92, 0.3); }
    }
  }
  parapet(F, len, D, top, 0.9, ttex, tcol);
  if (B.chance(0.35)) panelTank(F, -hw + 4, 0, top);
  tvAntenna(F, -hw + 2, -hd + 2, top);
  return F;
}

// ---------------------------------------------------------------- オフィスビル: среднеэтажный офис
const OFFICE_SKIN = { tile: ['tiles_white', 0xc8b8a0], granite: ['concrete', 0x9a9a98], panel: ['metal', 0xa8b0b8], brown: ['tiles_white', 0x9a7058] };
const OFFICE_NAMES = ['ヒノデ電機', '北星商事', '三葉化成', 'アサギリ保険', 'ナギサ通信', '曙興業', '白鷺建設', 'カスミ精工'];
const SIGN_COL = [['#1a3a8a', '#ffffff'], ['#c82020', '#ffffff'], ['#f0f0e8', '#1a3a8a'], ['#1a1a1a', '#f0c040']];
export function officeBlock(B, x, z, rot, o = {}) {
  const F = frame(B, x, z, rot, 0, false, true);
  const floors = clampI(o.floors || 7, 3, 16), len = Math.max(12, o.len || 24), D = Math.max(10, o.depth || 16), FH = 3.6, G0 = 4.5;
  const hw = len / 2, hd = D / 2, top = G0 + (floors - 1) * FH;
  const style = o.style || B.pick(['ribbon', 'ribbon', 'grid', 'punched']);
  const [stex, scol] = OFFICE_SKIN[o.skin] || B.pick(Object.values(OFFICE_SKIN));
  const GL = B.pick([0x22303a, 0x1e2a2e, 0x2a3440]), name = o.name || B.pick(OFFICE_NAMES);
  const punched = style === 'punched', S = style === 'grid' ? { sh: 0.55, sp: 0.1, step: 1.2, fin: 0.32, t: 0.14 } : { sh: 1.15, sp: 0.12, step: 1.8, fin: 0.06, t: 0.08 };
  F.box(0, top / 2, 0, len, top, D, punched ? stex : null, punched ? scol : GL, { tile: stex === 'tiles_white' ? 1 : 2 });
  const faces = ['f', 'r', 'b', 'l'].map((sd) => ({ G: faceOf(F, sd, hw, hd), L: sd === 'f' || sd === 'b' ? len : D }));
  const LIT = [0xd8e4e0, 0xe8e0c0, 0xd8e4e0];
  for (let f = 1; f < floors; f++) {
    const yb = G0 + (f - 1) * FH;
    if (!punched) F.box(0, yb + S.sh / 2, 0, len + 2 * S.sp, S.sh, D + 2 * S.sp, stex, scol, { ...NC, tile: 1 });
    for (const { G, L } of faces) {
      const nb = Math.max(1, Math.round(L / (punched ? 2.4 : S.step))), bw = L / nb;
      for (let k = 0; k < nb; k++) {
        const uc = -L / 2 + (k + 0.5) * bw;
        if (punched) { pane(G, uc, yb + 1.9, Math.min(1.4, bw - 0.6), 1.7, glassM(B, 0.07, LIT)); G.box(uc, yb + 1.0, 0.06, Math.min(1.5, bw - 0.5), 0.08, 0.12, 'concrete', 0xb0b0a8, NC); continue; }
        const r = B.rng(), gh = FH - S.sh - 0.1;
        if (r < 0.07) pane(G, uc, yb + S.sh + gh / 2 + 0.05, bw - 0.1, gh, mat(null, B.pick(LIT), { basic: true }), 0.015);
        else if (r < 0.25) { const bh = gh * B.R(0.4, 1); pane(G, uc, yb + FH - 0.05 - bh / 2, bw - 0.1, bh, mat(null, 0x7a8088), 0.015); }
      }
    }
  }
  if (!punched) {
    for (const { G, L } of faces) {
      const nb = Math.max(1, Math.round(L / S.step));
      for (let k = 1; k < nb; k++) G.box(-L / 2 + k * L / nb, (G0 + top) / 2, S.fin / 2, S.t, top - G0, S.fin, style === 'grid' ? stex : 'metal', style === 'grid' ? scol : 0x8a949c, { ...NC, tile: 1 });
    }
  }
  // вестибюль: гранитный цоколь, витраж, пилястры, козырёк с названием, табличка у входа
  const fr = faceOf(F, 'f', hw, hd);
  F.box(0, 0.2, 0, len + 0.3, 0.4, D + 0.3, 'concrete', 0x8a8a88, NC);
  F.box(0, G0 - 0.35, 0, len + 0.2, 0.7, D + 0.2, stex, scol, { ...NC, tile: 1 });
  lobby(fr, 0, 0.4, len - 1.4, 3.4, 0.17, B.chance(0.4));
  const nc = Math.max(2, Math.round(len / 6));
  for (let k = 0; k <= nc; k++) { const u = -hw + 0.3 + k * (len - 0.6) / nc; if (Math.abs(u) > 3.4) fr.box(u, G0 / 2, 0.3, 0.6, G0, 0.64, stex, scol, { tile: 1 }); }
  for (const k of [-1, 1]) fr.box(k * 1.2, 1.4, 0.205, 0.06, 2.6, 0.06, 'metal', 0xc0c0c0, NC);
  fr.box(0, 3.5, 1.6, 6, 0.25, 3.2, 'metal', 0x8a9098, NC);
  fr.label(name, 0, 3.5, 3.25, 0, { w: 256, h: 24, size: 18, pw: 5.6, ph: 0.22, fg: '#e8e8e0', paint: true, font: FONT });
  fr.box(-4.2, 0.55, 2.6, 2.4, 1.1, 0.35, 'concrete', 0x7a7a78, {});
  fr.label(name, -4.2, 0.65, 2.82, 0, { w: 160, h: 32, size: 20, pw: 2.1, ph: 0.42, fg: '#e8e0c8', paint: true, font: FONT });
  for (const k of [-1, 1]) { fr.box(k * 2.4, 0.3, 0.95, 1.6, 0.6, 0.7, 'concrete', 0x9a9a98, {}); fr.box(k * 2.4, 0.65, 0.95, 1.5, 0.1, 0.6, null, 0x3a5a2a, NC); }
  if (B.chance(0.5)) fr.light(0, 2.2, { y: 3.2, col: 0xe8f0ff, i: 1.2, d: 7 });
  // сзади: ворота разгрузки и служебная дверь
  const bk = faceOf(F, 'b', hw, hd);
  bk.box(hw - 4, 1.6, 0.19, 3.0, 3.2, 0.06, 'corrugated', 0x9aa0a4, NC);
  bk.box(-hw + 2.5, 1.05, 0.19, 0.9, 2.1, 0.06, 'metal_dark', 0x6a6a68, NC);
  // крыша: парапет, машинное отделение, конденсаторы, градирня, щит
  parapet(F, len + (punched ? 0 : 2 * S.sp), D + (punched ? 0 : 2 * S.sp), top, 1.0, stex, scol);
  F.box(-hw + 3, top + 1.5, -hd + 3, 4, 3, 4.5, 'concrete', 0xb0aca4, NC);
  const nCond = Math.min(2 + Math.floor(B.rng() * 3), Math.floor((len - 8) / 2));
  for (let i = 0; i < nCond; i++) condenser(F, hw - 1.6 - i * 2.0, -hd + 1.6, top);
  if (B.chance(0.5)) { F.box(2, top + 1.2, -1, 2.6, 2.4, 2.6, 'metal', 0x9aa4aa, NC); const g = new THREE.CircleGeometry(1.0, 12); g.rotateX(-PI / 2); g.translate(2, top + 2.42, -1); F.geo(g, mat(null, 0x1a1a1a)); }
  if (len >= 14 && B.chance(0.6)) { const [bg, fg] = B.pick(SIGN_COL); roofSign(F, 0, hd - 1.2, top, Math.min(len - 4, 14), name, bg, fg); }
  return F;
}

// ---------------------------------------------------------------- стеклянная башня
const TOWER_NAMES = ['アサギリタワー', 'ナギサスカイ', '北星センター', 'シラサギタワー', 'カスミ国際ビル'];
const TOWER_GLASS = {
  blue:[0,1,2,3,5,24,26], smoke:[4,12,13,14,15,16,17], aqua:[25,27,28,29]
};
const ALL_GLASS = Object.values(TOWER_GLASS).flat();
let towerMat;
function towerWall(G,width,base,top,floorHeight,tile,side) {
  towerMat ||= new THREE.MeshBasicMaterial({name:'towerGlass',map:officeFacadeMap(),
    vertexColors:true,userData:{nosnap:true,skipTessellation:true}});
  const col=tile%6,row=5-Math.floor(tile/6);
  const nx=Math.max(1,Math.round(width/24)), ny=Math.max(1,Math.round((top-base)/(9*floorHeight)));
  const w=width/nx,h=(top-base)/ny,margin=3/209;
  for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
    const g=new THREE.PlaneGeometry(w,h),uv=g.attributes.uv;
    const tint=side ? .76 : 1,colors=[];
    for(let i=0;i<4;i++){
      const u=(x+y+Number(side))%2 ? 1-uv.getX(i) : uv.getX(i);
      uv.setXY(i,(col+margin+u*(1-2*margin))/6,(row+margin+uv.getY(i)*(1-2*margin))/6);
      colors.push(tint,tint,tint);
    }
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    g.translate((x+.5)*w-width/2,base+(y+.5)*h,0);
    G.geo(g,towerMat);
  }
}
export function glassTower(B, x, z, rot, o = {}) {
  const F = frame(B, x, z, rot, 0, false, true);
  const floors = clampI(o.floors || 22, 8, 45), w = Math.max(16, o.len || 24), D = Math.max(16, o.depth || 24), FH = 3.8, G0 = 7.0;
  const hw = w / 2, hd = D / 2, top = G0 + (floors - 2) * FH, ins = 3.0;   // вестибюль в два этажа
  const GL = B.pick([0x1e3440, 0x26323e, 0x1a2a30, 0x2e3a36]), name = o.name || B.pick(TOWER_NAMES);
  // One continuous curtain wall instead of a solid box behind thin window overlays.
  const tile = B.pick(TOWER_GLASS[o.glazing] || ALL_GLASS);
  F.box(0,(G0+top)/2,0,w,top-G0,D,null,GL,{...NC,hide:true,airOnly:true});
  const soffit = new THREE.PlaneGeometry(w,D);
  soffit.rotateX(PI/2); soffit.translate(0,G0,0);
  F.geo(soffit,mat('metal_dark',0x454c54));
  for (const sd of ['f', 'r', 'b', 'l']) {
    const L = sd === 'f' || sd === 'b' ? w : D, G = faceOf(F, sd, hw, hd);
    towerWall(G,L,G0,top,FH,tile,sd==='r'||sd==='l');
    // вестибюль
    const Gl = faceOf(F, sd, hw - ins, hd - ins), Ll = L - 2 * ins, lit = B.chance(0.5);
    lobby(Gl, 0, 0.15, Ll - 0.2, G0 - 0.3, 0.06, lit);
    for (let u = -Ll / 2 + 2; u < Ll / 2 - 0.5; u += 2) Gl.box(u, G0 / 2, 0.1, 0.08, G0 - 0.3, 0.08, 'metal', 0x9aa0a8, NC);
    // колонны по периметру
    const nc = Math.max(2, Math.round(L / 6));
    for (let k = 0; k < nc; k++) if (sd === 'f' || sd === 'b' || (k > 0 && k < nc - 1)) G.box(-L / 2 + 0.6 + k * (L - 1.2) / (nc - 1), G0 / 2, -0.6, 0.9, G0, 0.9, 'marble', 0xb8b4ac, { tile: 1.5 });
  }
  F.box(0, G0 / 2, 0, w - 2 * ins, G0, D - 2 * ins, null, 0x161c20, {});
  // корона: уступ, решётка техэтажа, огни, название
  F.box(0, top + 0.3, 0, w + 0.1, 0.6, D + 0.1, 'metal_dark', 0x4a525a, NC);
  F.box(0, top + FH, 0, w - 4, 2 * FH, D - 4, null, GL, NC);
  F.box(0, top + 2 * FH + 1.5, 0, w - 8, 3, D - 8, 'corrugated', 0x6a7078, { ...NC, tile: 1 });
  for (const a of [-1, 1]) for (const b of [-1, 1]) glow(F, a * (hw - 2.2), top + 2 * FH + 0.2, b * (hd - 2.2), 0.35, 0.35, 0.35, 0xff2a1a);
  F.label(name, 0, top + FH, hd - 2 + 0.06, 0, { w: 256, h: 48, size: 34, pw: Math.min(w - 6, 16), ph: Math.min(w - 6, 16) * 0.19, fg: '#e8f0ff', clear: true, font: FONT });
  const fr = faceOf(F, 'f', hw, hd);
  fr.box(-hw + 3.5, 0.6, 3.0, 3.0, 1.2, 0.5, 'concrete', 0x8a8a88, {});
  fr.label(name, -hw + 3.5, 0.7, 3.3, 0, { w: 192, h: 32, size: 22, pw: 2.7, ph: 0.45, fg: '#e8e0c8', paint: true, font: FONT });
  return F;
}

// ---------------------------------------------------------------- 雑居ビル: узкий дом с вывесками
// на каждом этаже свой арендатор (бар, караоке, стоматология…) или «テナント募集» — сдаётся;
// столб-вывеска на углу фасада, лавка внизу (открыта или под ставнями), пожарная лестница сзади
const TEN = [
  ['スナック 夢', 'スナック夢', '#c8306a', '#fff0f8', 0xe890b8], ['カラオケ', 'カラオケ', '#2a40c8', '#ffffff', 0x9ab0ff],
  ['居酒屋 たぬき', '居酒屋', '#b81c1c', '#fff0d0', 0xffc880], ['麻雀 白', '麻雀', '#1e6a3a', '#ffffff', 0xb0e8c0],
  ['歯科クリニック', '歯科', '#f0f0e8', '#2050a0', 0xe0f0ff], ['整骨院', '整骨院', '#ffffff', '#2a6a3a', 0xe8f0e0],
  ['英会話', '英会話', '#f0c020', '#202020', 0xfff0c0], ['BAR 月', 'BAR月', '#141414', '#e8c070', 0xe8b070],
  ['占い', '占い', '#4a2a6a', '#f0d0ff', 0xd0a0ff], ['質', '質', '#202020', '#e8d080', 0xe8d080],
  ['不動産', '不動産', '#2a5a9a', '#ffffff', 0xd8e8ff], ['美容室', '美容室', '#e8d8e0', '#8a2a5a', 0xffe0f0],
  ['診療所', '診療所', '#ffffff', '#c82020', 0xffffff], ['修理', '修理', '#e8a020', '#202020', 0xffd890],
  ['部品', '部品', '#3a3a3a', '#f0f0f0', 0xd0d0d0], ['喫茶 灯', '喫茶', '#6a4020', '#f0e0c0', 0xffd8a0],
  ['焼肉', '焼肉', '#202020', '#ff6040', 0xff9070], ['マッサージ', 'マッサージ', '#f0e040', '#c02020', 0xfff0a0],
  ['クラブ', 'クラブ', '#1a0a2a', '#ff60d0', 0xff80e0],
];
const SHOP = [['ラーメン', '#c83020', '#ffe060'], ['居酒屋', '#b81c1c', '#fff0d0'], ['薬局', '#2a6ac8', '#ffffff'], ['弁当', '#e88020', '#ffffff'], ['質屋', '#202020', '#e8d080'], ['パチンコ', '#c81c8a', '#ffff60'], ['電器', '#1a3a8a', '#ffffff']];
const ADS = [['ローン相談', '#f0f0e8', '#c82020'], ['カラオケ', '#2a40c8', '#ffffff'], ['不動産', '#1a3a8a', '#ffffff'], ['質', '#202020', '#e8d080'], ['居酒屋', '#b81c1c', '#fff0d0']];
export function zakkyo(B, x, z, rot, o = {}) {
  const F = frame(B, x, z, rot, 0, false, true);
  const floors = clampI(o.floors || 7, 3, 12), w = Math.max(5, Math.min(12, o.len || 7)), D = Math.max(8, o.depth || 14), FH = 3.2, G0 = 3.8;
  const hw = w / 2, hd = D / 2, top = G0 + (floors - 1) * FH, lv = (f) => (f === 0 ? 0 : G0 + (f - 1) * FH);
  const [btex, bcol] = B.pick([['tiles_white', 0xb0aca4], ['tiles_white', 0xc8b8a0], ['concrete', 0xa8a49c], ['tiles_white', 0x8a9aa0], ['plaster', 0xd0c8b8]]);
  F.box(0, top / 2, 0, w, top, D, btex, bcol, { tile: btex === 'tiles_white' ? 1 : 2 });
  const fr = faceOf(F, 'f', hw, hd);
  // арендаторы: без повторов, часть этажей пустует
  const pool = TEN.slice(); const ten = [null];
  for (let f = 1; f < floors; f++) ten.push(B.chance(0.35) || !pool.length ? null : pool.splice(Math.floor(B.rng() * pool.length), 1)[0]);
  const VX = hw - 0.45, VZ = hd + 0.55;   // столб-вывеска на правом углу фасада, торчит вперёд
  F.box(VX, (G0 + top) / 2, VZ, 0.24, top - G0 - 0.2, 0.9, 'metal_dark', 0x3a3a3a, NC);
  for (let f = 1; f < floors; f++) {
    const y = lv(f), t = ten[f], wy = y + 1.75;
    pane(fr, -0.35, wy, w - 1.9, 1.5, t && B.chance(0.45) ? mat(null, dim(t[4], 0.55), { basic: true }) : glassM(B, 0.03), 0.02);
    fr.box(-0.35, wy - 0.8, 0.05, w - 1.8, 0.06, 0.1, 'metal', 0xb8b8b0, NC);
    fr.box(0, y, 0.06, w, 0.22, 0.12, 'concrete', 0x8a8a88, NC);
    if (t) {
      fr.label(t[0], -0.35, y + 0.55, 0.05, 0, { w: 256, h: 48, size: 30, pw: w - 1.9, ph: 0.6, bg: t[2], fg: t[3], border: t[3], font: FONT });
      for (const k of [1, -1]) F.label(t[1], VX + k * 0.16, y + FH / 2, VZ, k * 90, { w: 48, h: 192, size: 40, pw: 0.8, ph: FH - 0.4, bg: t[2], fg: t[3], border: t[3], vertical: true, font: FONT });
    } else fr.label('テナント募集', -0.35, wy, 0.06, 0, { w: 128, h: 32, size: 18, pw: 1.6, ph: 0.4, bg: '#f0f0e8', fg: '#c82020', border: '#c82020', font: FONT });
  }
  if (B.chance(0.7)) F.light(VX, VZ + 1.0, { y: G0 + 2.5, col: B.pick([0xff70a0, 0x70c0ff, 0xffb060]), i: 1.3, d: 8 });
  // первый этаж: проход к лифту слева, лавка (открыта или под ставнями) с вывеской
  pane(fr, -hw + 0.9, 1.15, 1.1, 2.3, mat(null, 0x0c0e10, { basic: true }));
  glow(fr, -hw + 0.9, 2.45, 0.1, 0.4, 0.06, 0.12, 0xe8f0e0);
  const sw = w - 2.0, su = -hw + 1.7 + sw / 2, [snm, sbg, sfg] = B.pick(SHOP);
  if (B.chance(0.45)) fr.box(su, 1.5, 0.05, sw, 3.0, 0.08, 'corrugated', 0x9a9ea0, NC);
  else {
    pane(fr, su, 1.4, sw, 2.4, mat(null, 0x9a8458, { basic: true }), 0.04);
    pane(fr, su, 2.42, sw - 0.3, 0.1, mat(null, 0xfff0c8, { basic: true }), 0.05);
    pane(fr, su + sw * 0.1, 0.55, sw * 0.6, 0.9, mat(null, 0x3a2a1c, { basic: true }), 0.05);
    for (let k = 0; k < 3; k++) { const g = new THREE.PlaneGeometry(sw / 3 - 0.06, 0.6); g.translate(su + (k - 1) * sw / 3, 2.3, 0.12); fr.geo(g, mat('fabric', 0x2a3a5a, { side: 'double' })); }
  }
  fr.label(snm, su, 3.35, 0.06, 0, { w: 256, h: 48, size: 30, pw: sw, ph: 0.6, bg: sbg, fg: sfg, border: sfg, font: FONT });
  // бока: глухие, с кондиционерами на кронштейнах и водостоками; на одном — реклама краской
  const lf = faceOf(F, 'l', hw, hd), rf = faceOf(F, 'r', hw, hd);
  lf.box(hd - 1.0, top / 2, 0.06, 0.1, top, 0.1, 'metal', 0x8a8a80, NC);
  for (let f = 1; f < floors; f++) if (B.chance(0.5)) { const u = B.pick([-2, 0, 2]); lf.box(u, lv(f) + 0.9, 0.3, 0.9, 0.04, 0.5, 'metal', 0xa0a0a0, NC); acUnit(lf, u, lv(f) + 0.92, 0.3); }
  if (B.chance(0.5)) { const [t, bg, fg] = B.pick(ADS); rf.label(t, 0, top - 3, 0.05, 0, { w: 128, h: 48, size: 36, pw: Math.min(D - 2, 7), ph: Math.min(D - 2, 7) * 0.375, bg, fg, border: fg, font: FONT }); }
  // сзади: пожарная лестница с промежуточными площадками, внизу калитка «立入禁止»
  const bk = faceOf(F, 'b', hw, hd), [stx, stc] = B.pick([['metal_dark', 0x8a8a84], ['rust', 0xffffff], ['metal_dark', 0x6a7a6a]]);
  const run = Math.min(2.6, w - 2.4), LW = 1.2, uL = -run / 2 - LW / 2, uR = run / 2 + LW / 2, ZI = 0.5, ZO = 1.4, SD = 1.9;
  const landing = (u, y) => {
    bk.box(u, y - 0.06, SD / 2, LW, 0.12, SD, stx, stc, NC);
    bk.box(u, y + 1.0, SD - 0.03, LW, 0.05, 0.05, stx, stc, NC);
    bk.box(u + Math.sign(u) * (LW / 2 - 0.03), y + 1.0, SD / 2, 0.05, 0.05, SD, stx, stc, NC);
    bk.box(u, y + 0.5, SD - 0.03, LW, 0.9, 0.02, stx, stc, NC);
  };
  const flight = (u0, y0, u1, y1, zc) => {
    const nT = Math.max(4, Math.round((y1 - y0) / 0.2)), du = (u1 - u0) / nT;
    for (let k = 0; k < nT; k++) bk.box(u0 + du * (k + 0.5), y0 + (y1 - y0) * (k + 1) / nT - 0.025, zc, Math.abs(du) + 0.02, 0.05, 0.85, stx, stc, NC);
    for (const dz of [-0.44, 0.44]) beam(bk, [u0, y0 - 0.05, zc + dz], [u1, y1 - 0.05, zc + dz], 0.08, stx, stc);
    if (zc > 1) beam(bk, [u0, y0 + 1.0, zc + 0.45], [u1, y1 + 1.0, zc + 0.45], 0.05, stx, stc);
  };
  for (let f = 0; f < floors; f++) {
    const y = lv(f);
    pane(bk, uL, y + 1.0, 0.8, 1.9, mat(null, 0x5a5a58));
    bk.label('非常口', uL, y + 2.15, 0.05, 0, { w: 64, h: 24, size: 14, pw: 0.5, ph: 0.18, bg: '#1a8a3a', fg: '#ffffff', border: '#1a8a3a', font: FONT });
    if (f > 0) landing(uL, y);
    if (f === floors - 1) break;
    const y1 = lv(f + 1), ym = (y + y1) / 2;
    flight(-run / 2, y, run / 2, ym, ZO);
    landing(uR, ym);
    flight(run / 2, ym, -run / 2, y1, ZI);
  }
  for (const u of [uL - LW / 2 + 0.06, uR + LW / 2 - 0.06]) bk.box(u, top / 2, SD - 0.06, 0.12, top, 0.12, stx, stc, {});
  bk.box(-run / 2 - 0.05, 0.6, ZO, 0.04, 1.2, 0.9, stx, stc, NC);
  bk.label('立入禁止', -run / 2 - 0.11, 0.9, ZO, -90, { w: 96, h: 24, size: 14, pw: 0.6, ph: 0.15, bg: '#f0f0e8', fg: '#c82020', border: '#c82020', font: FONT });
  bk.box(0, 1.2, SD / 2, run + 2 * LW, 2.4, SD, null, 0, { hide: true });
  // крыша: парапет, бак, кондиционеры, иногда щит
  parapet(F, w, D, top, 0.8, btex, bcol);
  panelTank(F, 0, -hd + 2.5, top, Math.min(3, w - 2), 2, 1.8);
  for (let i = 0; i < 2; i++) acUnit(F, -hw + 1.2 + i * 1.0, top, 0.5);
  if (B.chance(0.4)) { const [t, bg, fg] = B.pick(ADS); roofSign(F, 0, hd - 0.6, top, w - 1, t, bg, fg); }
  return F;
}
