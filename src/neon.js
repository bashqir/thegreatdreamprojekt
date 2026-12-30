// Неон 2050-го: светящиеся трубки и вывески с подсветкой своего цвета (город, офисы, ТЦ, небоскрёбы).
// Всё ставится в системе стены: локальный x — вдоль стены, +z — от стены в комнату (как frame() у префабов).
import * as THREE from 'three';
import { adFaces } from './atlas.js';
import { mat } from './ps1.js';
import { frame } from './prefabs.js';
import { doorAt } from './room.js';

export const NEON_COLS = { pink: 0xff3aa8, cyan: 0x3af0ff, yellow: 0xffd23a, green: 0xa8ff3a, purple: 0xc86aff, orange: 0xff5a3a };
const COLS = Object.values(NEON_COLS);
const WORDS = ['カラオケ', 'バー', 'ネオン', '電脳', '24/7', 'OPEN', 'БАР', 'АПТЕКА', 'ホテル', '修理', 'ЗАЛ', '夢', '酒', '薬', 'КЛУБ'];
const FONT = '"Yu Gothic","Meiryo","MS Gothic",sans-serif';
const css = (c) => '#' + c.toString(16).padStart(6, '0');
const glow = (F, w, h, d, x, y, z, col) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); F.geo(g, mat(null, col, { basic: true })); };
const colOf = (B, o) => (o.col != null && o.col !== '' ? (typeof o.col === 'string' ? NEON_COLS[o.col] ?? parseInt(o.col.replace('#', ''), 16) : o.col) : B.pick(COLS));

// трубка вдоль стены на высоте y, с держателями и подсветкой
export function neonTubeF(B, F, o = {}) {
  const L = o.len || 4, col = colOf(B, o), y = o.y ?? 2.6;
  glow(F, L, 0.05, 0.05, 0, y, 0.06, col);
  for (const k of [-1, 1]) { const g = new THREE.BoxGeometry(0.03, 0.03, 0.06); g.translate(k * (L / 2 - 0.2), y, 0.03); F.geo(g, mat(null, 0x303034)); }
  if (o.light !== false) F.light(0, 0.6, { y: y - 0.1, col, i: 1.1, d: Math.min(9, 3 + L), flicker: B.chance(0.25) ? 1 : 0 });
}
// вывеска: светящиеся буквы на тёмной плашке в рамке-трубке; vertical — знаки столбиком
export function neonSignF(B, F, o = {}) {
  const col = colOf(B, o), txt = o.text || B.pick(WORDS), n = [...txt].length, y = o.y ?? 2.4;
  const vertical = o.vertical ?? (n <= 4 && B.chance(0.5));
  const pw = vertical ? 0.55 : Math.min(3.4, 0.45 + n * 0.42), ph = vertical ? Math.min(2.6, 0.35 + n * 0.46) : 0.62;
  { const g = new THREE.BoxGeometry(pw + 0.14, ph + 0.14, 0.06); g.translate(0, y, 0.03); F.geo(g, mat(null, 0x0c0a10)); }
  for (const [w, h, lx, ly] of [[pw + 0.12, 0.04, 0, ph / 2 + 0.04], [pw + 0.12, 0.04, 0, -ph / 2 - 0.04], [0.04, ph + 0.12, -pw / 2 - 0.04, 0], [0.04, ph + 0.12, pw / 2 + 0.04, 0]]) glow(F, w, h, 0.04, lx, y + ly, 0.08, col);
  const tw = vertical ? 48 : Math.min(256, 40 * n + 16), th = vertical ? Math.min(256, 44 * n + 8) : 48;
  F.label(txt, 0, y, 0.115, 0, { w: tw, h: th, size: 36, pw: pw - 0.04, ph: ph - 0.04, fg: css(col), clear: true, vertical, font: FONT });
  if (o.light !== false) F.light(0, 0.7, { y, col, i: 1.3, d: 6, flicker: B.chance(0.3) ? 1 : 0 });
}
export const neonTube = (B, x, z, rot, o) => neonTubeF(B, frame(B, x, z, rot), o);
export const neonSign = (B, x, z, rot, o) => neonSignF(B, frame(B, x, z, rot), o);

// ---------------------------------------------------------------- кибер-наборы (локальная система стены: x вдоль, +z в комнату)
const P = (F, id, x, z, r = 0, o = {}) => F.put(id, x, z, r, { force: true, ...o });
// стена-соты: панели по длине, световые полосы, по центру терминал/экран/светильник, у края кодовый замок
export function cyberWallF(B, F, o = {}) {
  const L = Math.max(2, o.len || 6), n = Math.max(1, Math.floor(L / 2));
  for (let i = 0; i < n; i++) P(F, 'hex_wall', -((n - 1) * 2) / 2 + i * 2, 0.04);
  P(F, o.mid || B.pick(['terminal_wall', 'hex_light', 'ad_screen', 'holo_sign']), 0, 0.1);
  if (L >= 5) { P(F, 'hex_light', -L / 2 + 1.1, 0.1); P(F, B.pick(['keypad', 'card_reader', 'door_panel']), L / 2 - 0.8, 0.08); }
}
// пост охраны: два настенных терминала над столом, кресло, камера, кодовый замок
export function securityPostF(B, F) {
  P(F, 'terminal_wall', -0.72, 0.06); P(F, 'terminal_wall', 0.72, 0.06); P(F, 'desk', 0, 0.55, 0); P(F, 'office_chair', 0, 1.35, 180);
  P(F, 'sec_camera', -1.9, 0.05); P(F, 'keypad', 1.75, 0.04); P(F, 'light_strip', 0, 0.9, 90);
}
// уголок хакера: терминал-стойка, кабели, дата-пилон, пульт и соты на стене
export function hackNookF(B, F) {
  P(F, 'terminal_kiosk', 0, 0.75, 0); P(F, 'cables', 0.4, 1.55, 15); P(F, 'data_pylon', 1.35, 0.55); P(F, 'door_panel', -1.05, 0.05); P(F, 'hex_light', 0.95, 0.06); P(F, 'vent_hex', -0.2, 0.04);
}
// клиника имплантов: кресло под кольцом, голостол, реклама и терминал на стене, треугольный свет
export function augClinicF(B, F) {
  P(F, 'aug_chair', 0, 1.25, 180); P(F, 'holo_table', 2.1, 1.6); P(F, 'ad_screen', -1.9, 0.07); P(F, 'terminal_wall', 1.7, 0.07); P(F, 'tri_lamp', 0, 1.3); P(F, 'cables', -0.9, 1.8, 90);
}
// серверный ряд вдоль стены, полоса света над проходом
export function serverRowF(B, F, o = {}) {
  const n = Math.max(2, o.n || 6);
  for (let i = 0; i < n; i++) P(F, 'server_neon', -(n - 1) * 0.375 + i * 0.75, 0.5);
  for (let x = -(n - 1) * 0.375; x <= (n - 1) * 0.375 + 0.01; x += 2.4) P(F, 'light_strip', x, 1.5, 90);
  P(F, 'cables', 0, 1.25, 0);
}
// неоновая улица на фасаде: вывески разной высоты, иероглифы, стрелка, голограмма, кабели и решётка
export function neonAlleyF(B, F, o = {}) {
  const L = Math.max(4, o.len || 8), y0 = o.y ?? 2.6;
  for (let x = -L / 2 + 1; x < L / 2 - 0.8; x += B.R(1.8, 2.6)) {
    if (o.skip && o.skip(x)) continue;
    const t = B.pick(['sign', 'sign', 'kanji', 'arrow', 'holo', 'ad']);
    if (t === 'sign') neonSignF(B, F.sub(x, 0), { y: y0 + B.R(0, 2.2) });
    else if (t === 'kanji') P(F, 'neon_kanji', x, 0.04, 0, { y: y0 + B.R(0, 1.5) });
    else if (t === 'arrow') P(F, 'neon_arrow', x, 0.04, B.chance(0.5) ? 0 : 180, { y: y0 - 0.4 });
    else if (t === 'holo') P(F, 'holo_sign', x, 0.08, 0, { y: y0 + B.R(0.5, 2) });
    else P(F, 'ad_screen', x, 0.07, 0, { y: Math.max(0.6, y0 - 1.8) });
  }
  if (o.ground !== false) { P(F, 'cables', B.R(-L / 3, L / 3), 0.4, 0); if (B.chance(0.6)) P(F, 'vent_hex', B.R(-L / 3, L / 3), 0.03); }
}
// рекламный щит у дороги: две опоры и экран 4 × 2,3 м с подсветкой; лицом в +z
export function billboardF(B, F, opts={}) {
  for (const k of [-1, 1]) F.box(k * 1.6, 2.6, -.27, 0.25, 5.2, 0.25, 'metal_dark', 0xffffff, { noNav: false });
  F.box(0, 4.4, -0.08, 4.3, 2.5, 0.14, 'carbon', 0xffffff, { noNav: true, noCol: true, stable:true });
  const ads=adFaces({x:F.x,z:F.z,rot:F.rot,...opts},false);
  for (const g of ads) F.geo(g.translate(0,4.4,.01),mat('atlas_ads',0xffffff,{basic:true,stable:true}));
  if (!ads.length) F.geo(new THREE.PlaneGeometry(4,2.3).translate(0,4.4,.01),mat('ad_cyber',0xffffff,{basic:true,stable:true}));
  for (const y of [3.13, 5.67]) glow(F, 4.2, 0.05, 0.05, 0, y, 0.02, 0xffb030);
  F.light(0, 1.2, { y: 4.4, col: 0xffb030, i: 1.6, d: 10, flicker: 0 });
}

// ---------------------------------------------------------------- генератор: неон и кибер в помещении
// неон в сгенерированной комнате помещения: трубки под потолком вдоль глухих стен, вывески, иероглифы
// неон в сгенерированной комнате помещения: трубка под потолком вдоль глухой стены, иногда вывеска
const ROT_IN = [0, 270, 180, 90];
export function neonDress(B, o = {}) {
  if (!B.indoor) return;
  const sides = [0, 1, 2, 3].filter((s) => !B.doors[s] && !B.secret.includes(s) && !B.cell.outer?.[s]);
  if (!sides.length) return;
  const wallF = (s, along = 0) => {
    const half = s % 2 ? B.hw : B.hd, DX = [0, 1, 0, -1][s], DZ = [-1, 0, 1, 0][s];
    const F0 = frame(B, DX * half, DZ * half, ROT_IN[s]);
    return F0.sub(along, 0);
  };
  const order = B.shuffle ? B.shuffle(sides.slice()) : sides.slice().sort(() => B.R(-1, 1));
  for (const s of order.slice(0, o.tubes ?? 2)) { const L = s % 2 ? B.d : B.w; neonTubeF(B, wallF(s), { len: Math.max(2, Math.min(8, L - 4)), y: Math.max(2.2, B.H - 0.3) }); }
  if (B.chance(o.sign ?? 0.6)) {
    const s2 = B.pick(sides), L2 = s2 % 2 ? B.d : B.w;
    neonSignF(B, wallF(s2, B.R(-L2 * 0.25, L2 * 0.25)), { y: Math.min(B.H - 0.9, 2.1) });
  }
  if (B.H >= 2.9 && B.chance(o.kanji ?? 0.35)) { const s3 = B.pick(sides), L3 = s3 % 2 ? B.d : B.w; P(wallF(s3, B.R(-L3 * 0.35, L3 * 0.35)), 'neon_kanji', 0, 0.04, 0, { y: Math.min(B.H - 1.7, 1.2) }); }
}
// кибер-детали: замки и считыватели у дверей, камеры по углам, терминалы и соты на свободных стенах, треугольный свет
// (на стену — только если пол перед ней свободен: не сквозь шкафы)
const FACE = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
export function cyberDress(B, o = {}) {
  if (!B.indoor) return;
  const inward = [[0, 1], [-1, 0], [0, -1], [1, 0]];
  const onWall = (s, u, id, depth = 0.5, w = 1, check = true) => {
    const ns = s % 2 === 0, e = [-B.hd, B.hw, B.hd, -B.hw][s], [ix, iz] = inward[s];
    const x = ns ? u : e + ix * 0.03, z = ns ? e + iz * 0.03 : u;
    const fx = ns ? u : e + ix * (depth / 2 + 0.05), fz = ns ? e + iz * (depth / 2 + 0.05) : u;
    if (check && !B.free(fx, fz, ns ? w : depth, ns ? depth : w, 0)) return false;
    return !!B.put(id, x, z, FACE[s], { force: true });
  };
  // у каждой двери — кодовый замок или считыватель, сбоку от проёма
  for (let s = 0; s < 4; s++) { if (!B.doors[s] || !B.chance(o.keypad ?? 0.7)) continue; const D = doorAt(B, s), u = D.off + (B.chance(0.5) ? 1 : -1) * (D.w / 2 + 0.4); onWall(s, u, B.pick(['keypad', 'keypad', 'card_reader', 'door_panel']), 0.2, 0.4, false); }
  const blind = [0, 1, 2, 3].filter((s) => !B.doors[s] && !B.secret.includes(s) && !B.cell.outer?.[s]);
  // камера под потолком у угла
  const mounts = [0,1,2,3].filter(s => !B.cell.outer?.[s]);
  if (mounts.length && B.chance(o.camera ?? 0.6)) { const s = B.pick(mounts), L = s % 2 ? B.d : B.w, u = (B.chance(0.5) ? 1 : -1) * (L / 2 - 0.5); const ns = s % 2 === 0, e = [-B.hd, B.hw, B.hd, -B.hw][s], [ix, iz] = inward[s]; B.put('sec_camera', ns ? u : e + ix * 0.03, ns ? e + iz * 0.03 : u, FACE[s], { force: true, y: Math.min(B.H - 0.35, 2.5) }); }
  // свободные стены: терминал, соты, реклама, решётка
  for (const s of blind) {
    if (!B.chance(o.wall ?? 0.65)) continue;
    const L = s % 2 ? B.d : B.w, id = B.pick(o.ids || ['terminal_wall', 'hex_light', 'hex_light', 'ad_screen', 'vent_hex', 'holo_sign']);
    for (let t = 0; t < 6; t++) if (onWall(s, B.R(-L / 2 + 1.2, L / 2 - 1.2), id, 0.6, id === 'ad_screen' ? 1.4 : 1.2)) break;
  }
  // треугольные светильники и полосы под потолком
  if (B.chance(o.ceil ?? 0.5)) for (let i = 0; i < (B.w * B.d > 160 ? 2 : 1); i++) B.put(B.pick(['tri_lamp', 'light_strip']), B.R(-B.hw * 0.5, B.hw * 0.5), B.R(-B.hd * 0.5, B.hd * 0.5), B.chance(0.5) ? 0 : Math.PI / 2, { force: true });
}
