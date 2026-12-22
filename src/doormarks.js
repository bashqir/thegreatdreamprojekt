// Знаки у дверей (автор 2026-12-03): вместо висящих в воздухе табличек «ЛАВКА / ОРУЖИЕ / ВЫХОД».
// Код один во всех зонах: пиктограмма, цвет света и его ритм. Носитель свой у каждой зоны (FAMILY):
//   lantern — бумажный фонарь тётин, пиктограмма тушью по кругу (Город, ТЦ, Шоссе);
//   box — световой короб, пиктограмма на светящейся панели (Офисы, Небоскрёбы);
//   cage — лампа в решётке и трафаретная табличка под ней (Метро, Бункер, Стройка, Порт);
//   kerosene — керосиновая лампа и дощечка с рисунком краской (Лес).
// В помещении на кронштейне у стены, на улице на своём столбе (в лесу на шесте). Сбоку от двери, не в проходе.
// Над проёмом: у лавки в зонах фонарей норэн, у алтаря во всех зонах симэнава.
// Ламп из пула комнаты не берёт: светится сам, ореол виден сквозь туман. Ритм света и колыхание ткани — tickMarks каждый кадр.
// В режиме без мерцания (W.noFlash) все знаки горят ровно: тип комнаты виден по значку и цвету
import * as THREE from 'three';
import { mat, patchMaterial } from './ps1.js';
import { W } from './state.js';

// лавка — ровный тёплый оранжевый; оружейная — ровный красный; босс — красный проблесковый; мастерская — вспышки сварки;
// импланты — бирюзовый, медленно дышит; автоматы — холодный белый; привал — мягкий жёлтый, приглушённый;
// алтарь — пламя свечей; сокровище — золотой с бликом; загадка — барахлит; выход — ровный зелёный
export const MARKS = {
  shop: { col: 0xff8a2a, beat: 'steady' },
  wshop: { col: 0xff2a2a, beat: 'steady' },
  boss: { col: 0xff1010, beat: 'blink' },
  forge: { col: 0x9ad6ff, beat: 'weld' },
  augment: { col: 0x2affd0, beat: 'pulse' },
  vending: { col: 0xeaf6ff, beat: 'steady' },
  quiet: { col: 0xffd27a, beat: 'soft' },
  sacrifice: { col: 0xff5a1a, beat: 'candle' },
  treasure: { col: 0xffd23a, beat: 'glint' },
  mystery: { col: 0xb070ff, beat: 'broken' },
  exit: { col: 0x3aff6a, beat: 'steady' },
};
// тип соседней комнаты → знак у двери к ней
export const MARK_OF_ROOM = { boss: 'boss', shop: 'shop', treasure: 'treasure', wshop: 'wshop', forge: 'forge', augment: 'augment', vending: 'vending', sacrifice: 'sacrifice', quiet: 'quiet', mystery: 'mystery' };
export const FAMILY = { town: 'lantern', mall: 'lantern', highway: 'lantern', office: 'box', skyscraper: 'box', metro: 'cage', bunker: 'cage', construction: 'cage', port: 'cage', forest: 'kerosene' };

// ---------------------------------------------------------------- пиктограммы
// Лист автора из ChatGPT (промпт в FF/docs/door_icons_prompt.md) режет atlascut.js cutDoorIcons в полосу масок IS×IS:
// assets/atlas/door_icons.png, порядок ICON_ORDER, чернила — непрозрачные пиксели. Пока файла нет, носители без рисунка;
// когда он загрузится, все уже нарисованные текстуры перерисовываются
export const ICON_ORDER = ['shop', 'wshop', 'boss', 'forge', 'augment', 'vending', 'quiet', 'sacrifice', 'treasure', 'mystery', 'exit'];
export const IS = 24;
export const iconMasks = new Map();
const drawn = [];
export function redrawIcons() { for (const e of drawn) e.draw(); }
export function setIconStrip(im) {
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const g = c.getContext('2d'); g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, im.width, im.height).data;
  ICON_ORDER.forEach((k, n) => {
    if ((n + 1) * IS > im.width || im.height < IS) return;
    const m = new Uint8Array(IS * IS);
    for (let j = 0; j < IS; j++) for (let i = 0; i < IS; i++) m[j * IS + i] = d[(j * im.width + n * IS + i) * 4 + 3] > 127 ? 1 : 0;
    iconMasks.set(k, m);
  });
  redrawIcons();
}
if (typeof Image !== 'undefined') { const im = new Image(); im.onload = () => setIconStrip(im); im.onerror = () => {}; im.src = 'assets/atlas/door_icons.png'; }

function icon(g, kind, x, y, ink, wear) {
  const m = iconMasks.get(kind); if (!m) return;
  g.fillStyle = ink;
  for (let j = 0; j < IS; j++) for (let i = 0; i < IS; i++) if (m[j * IS + i] && !(wear && wear() < 0.06)) g.fillRect(x + i, y + j, 1, 1);
}
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const texCache = new Map();
function canvasTex(key, w, h, draw) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  const e = { draw: () => { const g = c.getContext('2d'); g.clearRect(0, 0, w, h); draw(g, w, h); t.needsUpdate = true; } };
  e.draw(); drawn.push(e); texCache.set(key, t);
  return t;
}
const css = (c) => '#' + new THREE.Color(c).getHexString();

// бумага фонаря: белая (цвет даёт материал), рёбра каркаса, пиктограмма тушью четыре раза по кругу — видна с любой стороны
const PW = 4 * (IS + 4), PH = IS + 10;
const paperTex = (kind) => canvasTex('paper:' + kind, PW, PH, (g, w, h) => {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#d4d4d4'; for (let y = 4; y < h - 2; y += 4) g.fillRect(0, y, w, 1);
  g.fillStyle = '#a4a4a4'; g.fillRect(0, 0, w, 2); g.fillRect(0, h - 2, w, 2);
  for (let q = 0; q <= 4; q++) icon(g, kind, Math.round(q * w / 4 - IS / 2), 5, '#141414');
});
// панель короба и трафаретная табличка: белая (цвет даёт материал), пиктограмма чёрная; у таблички заклёпки по углам
const panelTex = (kind, rivets) => canvasTex((rivets ? 'plate:' : 'panel:') + kind, IS + 6, IS + 6, (g, w, h) => {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#bdbdbd'; g.fillRect(0, 0, w, 1); g.fillRect(0, h - 1, w, 1); g.fillRect(0, 0, 1, h); g.fillRect(w - 1, 0, 1, h);
  if (rivets) { g.fillStyle = '#5a5a5a'; for (const [x, y] of [[1, 1], [w - 2, 1], [1, h - 2], [w - 2, h - 2]]) g.fillRect(x, y, 1, 1); }
  icon(g, kind, 3, 3, '#101010');
});
// дощечка в лесу: две доски с волокнами, рисунок краской цвета кода, краска местами облезла
const boardTex = (kind) => canvasTex('board:' + kind, IS + 8, IS + 6, (g, w, h) => {
  const rnd = seeded(7);
  g.fillStyle = '#6b4a2c'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#58391f'; for (let y = 1; y < h; y += 3) for (let x = 0; x < w; x++) if (rnd() < 0.5) g.fillRect(x, y, 1, 1);
  g.fillStyle = '#3a2513'; g.fillRect(0, 0, w, 1); g.fillRect(0, h - 1, w, 1); g.fillRect(0, h >> 1, w, 1);
  icon(g, kind, 4, 3, css(MARKS[kind].col), rnd);
});
// норэн из n полос: индиго с переплетением, тёмный карман под штангу сверху, по центру белая пиктограмма лавки
const norenTex = (n) => canvasTex('noren:' + n, 28 * n, 44, (g, w, h) => {
  const rnd = seeded(11);
  g.fillStyle = '#2a3c78'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#34488a'; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (rnd() < 0.14) g.fillRect(x, y, 1, 1);
  g.fillStyle = '#1c2852'; g.fillRect(0, 0, w, 6);
  g.fillStyle = '#3d5296'; g.fillRect(0, h - 1, w, 1);
  icon(g, 'shop', Math.round((w - IS) / 2), 12, '#ebe7d8');
});
// солома верёвки: косые пряди (повтор вдоль верёвки — скрутка)
const ropeTex = () => {
  const t = canvasTex('rope', 8, 8, (g) => {
    g.fillStyle = '#c4a65a'; g.fillRect(0, 0, 8, 8);
    for (let i = 0; i < 8; i++) { g.fillStyle = '#937a3c'; g.fillRect(i, i, 1, 1); g.fillRect((i + 4) % 8, i, 1, 1); g.fillStyle = '#dcc47c'; g.fillRect((i + 1) % 8, i, 1, 1); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(16, 1);
  return t;
};
// сидэ: бумажная полоса, сложенная зигзагом в четыре колена
const shideTex = () => canvasTex('shide', 10, 24, (g) => {
  g.fillStyle = '#ffffff';
  for (const [x, y] of [[1, 0], [4, 6], [1, 12], [4, 18]]) g.fillRect(x, y, 5, 6);
});

// ---------------------------------------------------------------- носители
// ореол: ступенчатые кольца (по-PS1, без плавного градиента)
let haloTex = null;
function halo() {
  if (!haloTex) {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d');
    // много тусклых колец: свечение, а не кружок-наклейка
    for (const [r, a] of [[15, 0.05], [13, 0.08], [11, 0.12], [9, 0.17], [7, 0.24], [5, 0.34], [3, 0.5]]) { g.fillStyle = `rgba(255,255,255,${a})`; g.beginPath(); g.arc(16, 16, r, 0, Math.PI * 2); g.fill(); }
    haloTex = new THREE.CanvasTexture(c); haloTex.magFilter = haloTex.minFilter = THREE.NearestFilter; haloTex.generateMipmaps = false;
  }
  return haloTex;
}

const DARK = 0x24272b, WOOD = 0x5a3e26, STRAW = 0xb89a50;
function part(geo, m, x, y, z) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); return o; }
const cyl = (r, h, seg = 8) => new THREE.CylinderGeometry(r, r, h, seg, 1);
const boxG = (w, h, d) => new THREE.BoxGeometry(w, h, d);
// светящийся материал; lit — список для tickMarks: цвет = c × (b + (1 − b) × сила ритма)
function glowMat(lit, col, map, b = 0, fog = false) {
  const m = patchMaterial(new THREE.MeshBasicMaterial({ color: col, map: map || null }));
  m.fog = fog; lit.push({ m, c: new THREE.Color(col), b });
  return m;
}
// ткань и солома: свет комнаты плюс слабое собственное свечение, иначе в тёмном проёме норэн сливается с чернотой
const clothMat = (map, o = {}) => patchMaterial(new THREE.MeshLambertMaterial({ map, emissive: 0x5a5a5a, emissiveMap: map, side: THREE.DoubleSide, ...o }));

// светильник: в своих осях, точка подвеса — (0, 0, 0), висит вниз, лицом в +z (в комнату). Возвращает высоту и радиус ореола
function lamp(fam, g, kind, lit) {
  const dark = mat(null, DARK), col = MARKS[kind].col;
  if (fam === 'lantern') {
    // бумажный фонарь тётин: бочонок из 8 граней, чёрные ободы сверху и снизу, шнур. Развёртка бумаги по высоте ровная
    const pts = [[0.11, 0], [0.175, 0.07], [0.2, 0.2], [0.175, 0.33], [0.11, 0.4]].map(([r, y]) => new THREE.Vector2(r, y));
    const body = new THREE.LatheGeometry(pts, 8), uv = body.attributes.uv, pos = body.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setY(i, pos.getY(i) / 0.4);
    body.translate(0, -0.52, 0);
    g.add(new THREE.Mesh(body, glowMat(lit, col, paperTex(kind), 0.25)));
    g.add(part(cyl(0.115, 0.035), dark, 0, -0.52, 0), part(cyl(0.115, 0.035), dark, 0, -0.12, 0), part(boxG(0.015, 0.1, 0.015), dark, 0, -0.05, 0));
    return { cy: -0.32, r: 0.8 };
  }
  if (fam === 'box') {
    // световой короб: тёмная рамка, спереди светится панель с пиктограммой на фоне цвета кода
    g.add(part(boxG(0.02, 0.05, 0.02), dark, 0, -0.025, 0));
    g.add(part(boxG(0.42, 0.42, 0.07), dark, 0, -0.26, 0));
    g.add(part(new THREE.PlaneGeometry(0.36, 0.36), glowMat(lit, col, panelTex(kind), 0.25), 0, -0.26, 0.036));
    return { cy: -0.26, r: 0.7 };
  }
  const glow = glowMat(lit, col);
  if (fam === 'cage') {
    // лампа в решётке: колпак, колба, четыре прута и кольцо снизу
    g.add(part(new THREE.ConeGeometry(0.1, 0.07, 8, 1, true), dark, 0, -0.05, 0));
    g.add(part(cyl(0.05, 0.14), glow, 0, -0.16, 0));
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; g.add(part(boxG(0.012, 0.18, 0.012), dark, Math.cos(a) * 0.075, -0.17, Math.sin(a) * 0.075)); }
    const ring = new THREE.TorusGeometry(0.075, 0.01, 3, 8); ring.rotateX(Math.PI / 2); g.add(part(ring, dark, 0, -0.26, 0));
    return { cy: -0.16, r: 0.5 };
  }
  // керосиновая лампа: дужка, крышка-конус, стекло, донце
  g.add(part(boxG(0.012, 0.08, 0.012), dark, 0, -0.04, 0));
  g.add(part(new THREE.ConeGeometry(0.075, 0.07, 8), dark, 0, -0.115, 0));
  g.add(part(cyl(0.055, 0.13), glow, 0, -0.215, 0));
  g.add(part(cyl(0.075, 0.035), dark, 0, -0.3, 0));
  return { cy: -0.215, r: 0.5 };
}

// ---------------------------------------------------------------- убранство проёма (оси проёма: x вдоль, y от низа проёма, z в комнату)
// норэн над входом в лавку: полосы индиго с прорезями, на средней белая пиктограмма лавки. Штанга над проёмом:
// в помещении на двух кронштейнах из стены, на улице на двух стойках по краям проёма. Низ выше головы, коллайдера нет
function noren(g, spot, sway) {
  const w = Math.min(spot.w || 1.2, 3), n = w > 1.7 ? 5 : 3, gap = 0.035, sw = (w - gap * (n - 1)) / n;
  const top = Math.min((spot.h || 2.1) + 0.06, (spot.H || 9) - (spot.y || 0) - 0.06), L = Math.max(0.4, Math.min(0.72, top - 1.95));
  const z = spot.indoor ? 0.09 : 0.14, dark = mat(null, DARK);
  const rod = cyl(0.018, w + 0.16, 6); rod.rotateZ(Math.PI / 2); g.add(part(rod, dark, 0, top, z));
  for (const sx of [-1, 1]) {
    if (spot.indoor) g.add(part(boxG(0.03, 0.03, z), dark, sx * (w / 2 + 0.05), top, z / 2));
    else g.add(part(cyl(0.035, top + 0.08, 6), dark, sx * (w / 2 + 0.06), (top + 0.08) / 2, z));
  }
  const cm = clothMat(norenTex(n));
  for (let i = 0; i < n; i++) {
    const geo = new THREE.PlaneGeometry(sw, L); geo.translate(0, -L / 2, 0);
    const u0 = i * (sw + gap) / w, u1 = u0 + sw / w, uv = geo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) > 0.5 ? u1 : u0);
    const o = part(geo, cm, -w / 2 + sw / 2 + i * (sw + gap), top - 0.02, z + 0.02);
    g.add(o); sway.push({ o, ph: i * 1.7, a: 0.035 });
  }
}
// симэнава над входом к алтарю: соломенная верёвка с провисом, толще в середине, кисти из соломы и бумажные зигзаги сидэ.
// В помещении концы на крюках в стене, на улице на двух деревянных столбиках
function shimenawa(g, spot, sway) {
  const w = Math.min(spot.w || 1.2, 3.2), span = w + 0.24, sag = 0.2;
  const top = Math.min((spot.h || 2.1) + 0.16, (spot.H || 9) - (spot.y || 0) - 0.1), z = spot.indoor ? 0.08 : 0.14;
  const ropeY = (x) => { const q = 2 * x / span; return top - sag * (1 - q * q); };
  const pts = []; for (let i = 0; i <= 8; i++) { const x = -span / 2 + span * i / 8; pts.push(new THREE.Vector3(x, ropeY(x), z)); }
  const curve = new THREE.CatmullRomCurve3(pts), N = 18, R = 5, thick = (t) => 0.55 + 0.75 * Math.sin(Math.PI * t);
  const geo = new THREE.TubeGeometry(curve, N, 0.06, R, false), p = geo.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
  // кольца трубы раздвигаем от оси: к середине верёвка толще
  for (let i = 0; i <= N; i++) {
    curve.getPointAt(i / N, c);
    for (let j = 0; j <= R; j++) { const id = i * (R + 1) + j; v.fromBufferAttribute(p, id).sub(c).multiplyScalar(thick(i / N)).add(c); p.setXYZ(id, v.x, v.y, v.z); }
  }
  geo.computeVertexNormals();
  g.add(new THREE.Mesh(geo, clothMat(ropeTex(), { side: THREE.FrontSide })));
  for (const sx of [-1, 1]) {
    if (spot.indoor) g.add(part(boxG(0.03, 0.03, z), mat(null, DARK), sx * span / 2, top, z / 2));
    else g.add(part(cyl(0.05, top + 0.1, 6), mat(null, WOOD), sx * span / 2, (top + 0.1) / 2, z));
  }
  const straw = mat(null, STRAW, { emissive: 0x3a3220 });
  for (const f of [-0.2, 0, 0.2]) { const x = f * span; g.add(part(new THREE.ConeGeometry(0.05, 0.24, 6), straw, x, ropeY(x) - 0.06 * thick(0.5 + f) - 0.12, z)); }
  const sm = clothMat(shideTex(), { alphaTest: 0.5 });
  for (const f of [-0.31, -0.1, 0.1, 0.31]) {
    const x = f * span, geo2 = new THREE.PlaneGeometry(0.16, 0.4); geo2.translate(0, -0.2, 0);
    const o = part(geo2, sm, x, ropeY(x) - 0.04, z + 0.03);
    g.add(o); sway.push({ o, ph: f * 9, a: 0.07 });
  }
}

// где встать знаку у двери s: сбоку от проёма (k — сторона, +1 правая, если смотреть из комнаты), на стене или на столбе.
// spot: { s, x, z — середина проёма на границе комнаты, w, y, h — ширина, низ и высота проёма, hw, hd, H, indoor, k }
export function placeMark(parent, kind, fam, spot) {
  const M = MARKS[kind]; if (!M) return null;
  fam = fam || 'lantern';
  const ry = [0, -Math.PI / 2, Math.PI, Math.PI / 2][spot.s];
  // ax — вдоль стены, nx — внутрь комнаты
  const ax = [Math.cos(ry), -Math.sin(ry)], nx = [Math.sin(ry), Math.cos(ry)];
  const len = spot.s % 2 ? spot.hd : spot.hw, along = (px, pz) => (spot.s % 2 ? pz : px);
  const wall = !!spot.indoor, lit = [], sway = [];
  const out = { kind, beat: M.beat, lit, sway, halo: null, obj: null, burst: 0, hold: 0, f: 1 };
  // над проёмом: норэн у лавки (зоны фонарей), симэнава у алтаря
  if ((kind === 'shop' && fam === 'lantern') || kind === 'sacrifice') {
    const d = new THREE.Group(); d.position.set(spot.x, spot.y || 0, spot.z); d.rotation.y = ry;
    (kind === 'shop' ? noren : shimenawa)(d, spot, sway); parent.add(d);
  }
  const side = (spot.w || 1.2) / 2 + (wall ? 0.4 : 0.75);
  let k = spot.k || 1;
  const fits = (kk) => Math.abs(along(spot.x + ax[0] * kk * side, spot.z + ax[1] * kk * side)) <= len - 0.35;
  if (!fits(k)) k = -k;
  if (!fits(k)) return sway.length ? out : null;
  const g = new THREE.Group();
  const bx = spot.x + ax[0] * k * side, bz = spot.z + ax[1] * k * side;
  const lg = new THREE.Group(); const L = lamp(fam, lg, kind, lit);
  const sign = fam === 'cage' || fam === 'kerosene', board = fam === 'kerosene';
  let py, pz;
  if (wall) {
    // кронштейн от стены; подвес на высоте верха двери, но под потолком. Табличка — на стене под лампой
    const top = Math.min((spot.y || 0) + Math.min(spot.h || 2.1, 2.3) + 0.15, (spot.H || 9) - 0.12);
    const arm = fam === 'box' ? 0.08 : 0.3;
    g.position.set(bx + nx[0] * 0.04, top, bz + nx[1] * 0.04); g.rotation.y = ry;
    g.add(part(boxG(0.1, 0.12, 0.02), mat(null, DARK), 0, 0, 0.01));
    g.add(part(boxG(0.03, 0.03, arm), mat(null, DARK), 0, 0, arm / 2));
    lg.position.set(0, 0, arm); g.add(lg);
    py = board ? -0.72 : -0.68; pz = -0.015;
  } else {
    // столб у проёма: в лесу деревянный шест с перекладиной, в остальных зонах металлическая труба с кронштейном. Табличка — на столбе
    const hp = board ? 2.05 : 2.5, pm = mat(null, board ? WOOD : DARK);
    g.position.set(bx + nx[0] * 0.45, (spot.y || 0), bz + nx[1] * 0.45); g.rotation.y = ry;
    g.add(part(cyl(board ? 0.045 : 0.04, hp, 6), pm, 0, hp / 2, 0));
    g.add(part(boxG(0.035, 0.035, 0.42), pm, 0, hp - 0.03, 0.19));
    lg.position.set(0, hp - 0.05, 0.38); g.add(lg);
    py = board ? 1.35 : 1.62; pz = board ? 0.058 : 0.052;
  }
  if (sign) {
    // табличка с пиктограммой: трафарет по краске цвета кода на металле (решётка) или рисунок краской на дощечке (лес)
    const bw = board ? 0.36 : 0.34, bh = board ? 0.32 : 0.34;
    const pm = board ? glowMat(lit, 0xffffff, boardTex(kind), 0.7, true) : glowMat(lit, M.col, panelTex(kind, true), 0.5, true);
    g.add(part(boxG(bw + 0.03, bh + 0.03, 0.02), mat(null, board ? 0x3a2513 : DARK), 0, py, pz - 0.011));
    g.add(part(new THREE.PlaneGeometry(bw, bh), pm, 0, py, pz));
  }
  // мелкие лампы (решётка, керосинка) крупнее: иначе с другого конца комнаты их не разглядеть
  lg.scale.setScalar(sign ? 1.45 : 1.15);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo(), color: M.col, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  sp.scale.set(L.r, L.r, 1); sp.position.set(0, L.cy, 0); sp.renderOrder = 3; lg.add(sp);
  parent.add(g);
  out.halo = sp.material; out.obj = g;
  return out;
}

// ритм света: сила 0..1+ по времени
function beat(m, t, dt) {
  switch (m.beat) {
    case 'soft': return 0.7;
    case 'blink': return (t * 1.5) % 1 < 0.5 ? 1.15 : 0.08;
    case 'pulse': return 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(t * 2.1));
    case 'candle': return 0.8 + 0.1 * Math.sin(t * 7.3) + 0.07 * Math.sin(t * 12.9 + 1.7) + Math.random() * 0.05;
    case 'glint': return 0.85 + 0.12 * Math.sin(t * 2.6) + (t % 2.8 < 0.12 ? 0.45 : 0);
    case 'weld':
      m.burst = Math.max(0, m.burst - dt * 5);
      if (Math.random() < dt * 2.2) m.burst = 1;
      return 0.3 + m.burst * (0.75 + Math.random() * 0.35);
    case 'broken':
      m.hold -= dt;
      if (m.hold <= 0) { const off = Math.random() < 0.18; m.f = off ? 0.08 : 0.85 + Math.random() * 0.2; m.hold = off ? 0.05 + Math.random() * 0.12 : 0.2 + Math.random() * 0.9; }
      return m.f;
    default: return 1;
  }
}
export function tickMarks(list, t, dt) {
  if (!list) return;
  for (const m of list) {
    if (!m) continue;
    const f = W.noFlash ? 1 : Math.min(1.2, beat(m, t, dt));
    for (const p of m.lit) p.m.color.copy(p.c).multiplyScalar(p.b + (1 - p.b) * f);
    if (m.halo) m.halo.opacity = 0.6 * f;
    for (const s of m.sway) s.o.rotation.x = Math.sin(t * 1.3 + s.ph) * s.a;
  }
}
