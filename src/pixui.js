// Пиксельный интерфейс в духе PS1 — по листу спрайтов автора (assets/ui/src/ui_sheet.webp).
// 1 пиксель арта = S пикселей экрана (S целое, от высоты окна: пиксель интерфейса ≈ пиксель картинки 480p).
// Всё рисуется на маленьких канвасах и растягивается без сглаживания.
// Рамки восьмиугольные, как на листе: тёмный контур 2 px, шершавая светлая фаска, чёрное нутро.
// Портрет, иконки, цифры, патроны и прицел нарезаны tools/cut_ui.py в assets/ui/hud.

// ---------------------------------------------------------------- палитра (снята с листа)
export const PAL = {
  out0: [38, 27, 33], out1: [63, 45, 53],                 // контур: внешний, внутренний
  hi: [150, 122, 124], bev: [132, 106, 108], lo: [98, 78, 86],   // фаска: свет сверху-слева, середина, тень
  ink: [16, 12, 15], ink2: [7, 5, 7],                     // нутро и тень под фаской
  gold: [216, 170, 92], goldHi: [240, 206, 130], goldLo: [150, 110, 52],
  red: [200, 64, 58], redHi: [232, 96, 84], redLo: [130, 34, 34],
  txt: '#ece4da', dim: '#9a8a8a', gold_: '#e8be68', red_: '#e0574a', green_: '#9cc44a', blue_: '#7ac8e8',
};
const SEG = {   // сегменты полос: верхняя строка, тело, нижняя строка
  red: [[211, 64, 65], [198, 54, 52], [189, 56, 46]],
  redlit: [[255, 150, 130], [240, 96, 84], [214, 70, 58]],
  green: [[177, 201, 85], [134, 169, 60], [88, 128, 43]],
  gray: [[88, 76, 83], [77, 65, 71], [70, 60, 68]],
  blue: [[150, 214, 240], [74, 156, 214], [52, 110, 170]],
  gold: [[248, 214, 120], [222, 172, 72], [170, 120, 44]],
  dark: [[60, 22, 22], [46, 18, 18], [40, 16, 16]],
};

// ---------------------------------------------------------------- масштаб
export const PIX = { S: 2, mul: 0, sprites: {}, ready: false, fontK: 1 };   // fontK — множитель пикселя шрифта (решение автора: крупнее, чем у арта)
const SKEY = 'hood_ui_scale';
try { PIX.mul = parseInt(localStorage.getItem(SKEY) || '0', 10) || 0; } catch (e) { }
// 0 — авто; иначе прямо задан размер пикселя интерфейса
export function calcScale() { return PIX.mul > 0 ? PIX.mul : Math.max(1, Math.min(6, Math.round(innerHeight / 480))); }
const onScale = [];
export function onScaleChange(fn) { onScale.push(fn); }
export function setUiScale(m) { PIX.mul = m | 0; try { localStorage.setItem(SKEY, String(PIX.mul)); } catch (e) { } applyScale(true); }
function applyScale(force) {
  const s = calcScale(); if (s === PIX.S && !force) return;
  PIX.S = s; const R = document.documentElement.style; R.setProperty('--s', s);
  // шрифт SGPix: кегль — 12 пикселей шрифта, чёткий только при размере, кратном 12 px. FONT_PX — сколько пикселей экрана
  // в пикселе шрифта на каждой ступени при масштабе s (округляется до целого)
  const f12 = (k) => 12 * Math.max(1, Math.round(k * s * PIX.fontK)) + 'px';
  R.setProperty('--tm', f12(1)); R.setProperty('--t0', f12(1.5)); R.setProperty('--t1', f12(2)); R.setProperty('--t2', f12(3)); R.setProperty('--t3', f12(4)); R.setProperty('--t4', f12(6));
  for (const fn of onScale) try { fn(s); } catch (e) { console.warn(e); }
}
addEventListener('resize', () => applyScale(false));

// ---------------------------------------------------------------- холсты
export function cv(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); const g = c.getContext('2d'); g.imageSmoothingEnabled = false; return c; }
// показать холст арта на экране: размер в пикселях арта × S
export function fit(el, w, h) { el.style.width = (w ?? el.width) * PIX.S + 'px'; el.style.height = (h ?? el.height) * PIX.S + 'px'; }
const hn = (x, y, s = 0) => { let h = (x * 374761393 + y * 668265263 + s * 982451653) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const sh = (c, k) => [Math.max(0, Math.min(255, c[0] * k)), Math.max(0, Math.min(255, c[1] * k)), Math.max(0, Math.min(255, c[2] * k))];
const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

// ---------------------------------------------------------------- рамки
// глубина каждого пикселя внутри формы: шаги попеременно 4- и 8-связно — так фаска одной толщины и по прямой, и по срезу
function depth(mask, w, h) {
  const D = new Int16Array(w * h).fill(-1); let fr = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!mask[i]) continue;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !mask[i - 1] || !mask[i + 1] || !mask[i - w] || !mask[i + w]) { D[i] = 0; fr.push(i); }
  }
  const N4 = [1, -1, w, -w], N8 = [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1];
  for (let d = 0; fr.length; d++) {
    const nb = d % 2 ? N8 : N4, nx = [];
    for (const i of fr) for (const o of nb) { const j = i + o; if (j < 0 || j >= w * h || D[j] !== -1 || !mask[j]) continue; if (Math.abs((j % w) - (i % w)) > 1) continue; D[j] = d + 1; nx.push(j); }
    fr = nx;
  }
  return D;
}
// нарисовать форму рамкой: inside(x, y) → bool; o: { ol, bv, tint, inset, seed, fill }
export function paint(w, h, inside, o = {}) {
  const c = cv(w, h), g = c.getContext('2d'), im = g.createImageData(w, h), A = im.data;
  const mask = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) mask[y * w + x] = inside(x, y) ? 1 : 0;
  const D = depth(mask, w, h), OL = o.ol ?? 2, BV = o.bv ?? 3, seed = o.seed || 0;
  const hi = o.hi || PAL.hi, bev = o.bev || PAL.bev, lo = o.lo || PAL.lo, ink = o.ink || PAL.ink;
  const dAt = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : D[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, d = D[i]; if (d < 0) continue;
    let col;
    if (d < OL) col = d === 0 ? PAL.out0 : PAL.out1;
    else if (d < OL + BV) {
      // свет — со стороны, где край выше и левее
      const s = (dAt(x + 1, y) + dAt(x, y + 1)) - (dAt(x - 1, y) + dAt(x, y - 1));
      col = (o.inset ? -s : s) > 0 ? hi : (o.inset ? -s : s) < 0 ? lo : bev;
      if (d === OL + BV - 1 && BV > 2) col = sh(col, 0.9);
      col = sh(col, 0.9 + hn(x, y, seed) * 0.2);
    } else if (d === OL + BV && o.fill !== false) col = PAL.ink2;
    else { if (o.fill === false) continue; col = sh(ink, 0.85 + hn(x, y, seed + 7) * 0.3); }
    A[i * 4] = col[0]; A[i * 4 + 1] = col[1]; A[i * 4 + 2] = col[2]; A[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return c;
}
// кэш нарисованного: рамки и сегменты детерминированы, перерисовывать их незачем
const MC = new Map();
const memo = (k, fn) => { let v = MC.get(k); if (!v) { v = fn(); if (MC.size > 600) MC.clear(); MC.set(k, v); } return v; };
// восьмиугольник со срезом углов c
export const octo = (w, h, c) => (x, y) => x + y >= c && (w - 1 - x) + y >= c && x + (h - 1 - y) >= c && (w - 1 - x) + (h - 1 - y) >= c;
export function panel(w, h, o = {}) { return memo('p' + w + 'x' + h + JSON.stringify(o), () => paint(w, h, octo(w, h, o.c ?? 5), o)); }
// полоса с «вкладкой» слева (как на листе: подпись на высокой части, сегменты на опущенной)
export function tabPanel(w, h, tabW, step, o = {}) { return memo(['t', w, h, tabW, step, JSON.stringify(o)].join(), () => tabPanel0(w, h, tabW, step, o)); }
function tabPanel0(w, h, tabW, step, o) {
  const c = o.c ?? 4;
  const top = (x) => (x <= tabW ? 0 : Math.min(step, x - tabW));
  return paint(w, h, (x, y) => y >= top(x) && x + y >= c && x + (h - 1 - y) >= c && (w - 1 - x) + (y - top(x)) >= c && (w - 1 - x) + (h - 1 - y) >= c, o);
}
// панель оружия: левый край скошен; сверху ствол, снизу счёт патронов и окошко с патронами
export function weaponPanel(w, h, split, boxW, o = {}) { return memo(['w', w, h, split, boxW, JSON.stringify(o)].join(), () => weaponPanel0(w, h, split, boxW, o)); }
function weaponPanel0(w, h, split, boxW, o) {
  const k = o.slant ?? 0.42, c = o.c ?? 4, L = (y) => Math.round((h - 1 - y) * k);
  const outer = (x, y) => x >= L(y) && (w - 1 - x) + y >= c && (w - 1 - x) + (h - 1 - y) >= c && (x - L(y)) + y >= c;
  const p = paint(w, h, outer, o), g = p.getContext('2d');
  // перемычки цветом фаски: поперёк и наискось перед окошком патронов
  const img = g.getImageData(0, 0, w, h).data, dark = (x, y) => { const i = (y * w + x) * 4; return img[i + 3] && img[i] + img[i + 1] + img[i + 2] < 75; };
  const bar = (x, y, ww = 2, hh = 2) => { for (let yy = y; yy < y + hh; yy++) for (let xx = x; xx < x + ww; xx++) { if (xx < 0 || yy < 0 || xx >= w || yy >= h || !dark(xx, yy)) continue; const n = 0.9 + hn(xx, yy, 3) * 0.2; g.fillStyle = css(sh(yy === y && hh > 1 ? PAL.hi : PAL.lo, n)); g.fillRect(xx, yy, 1, 1); } };
  for (let x = 0; x < w; x++) bar(x, split, 1, 2);
  const bx = w - boxW;
  for (let y = split; y < h; y++) bar(bx - Math.round((y - split) * k), y, 2, 1);
  return p;
}

// ---------------------------------------------------------------- сегменты полос
// параллелограмм с наклоном 45°, тёмным контуром и «толщиной» снизу; frac — доля заливки слева направо
export const SEGW = 11, SEGH = 10, SEGP = 14;      // ширина верха, высота цвета, шаг
export function segment(kind, frac = 1, o = {}) { const T = o.w ?? SEGW, q = Math.round(Math.max(0, Math.min(1, frac)) * T) / T; return memo(['s', kind, q, JSON.stringify(o)].join(), () => segment0(kind, q, o)); }
function segment0(kind, frac, o) {
  const T = o.w ?? SEGW, H = o.h ?? SEGH, W = T + H + 1, HH = H + 4;
  const c = cv(W, HH), g = c.getContext('2d');
  const C = SEG[kind] || SEG.red, E = SEG[o.empty || 'gray'];
  const put = (x, y, col) => { g.fillStyle = css(col); g.fillRect(x, y, 1, 1); };
  const x0 = (r) => 1 + (H - 1 - r);           // левый край цветной строки r (наклон 45°)
  for (let x = x0(0) - 1; x <= x0(0) + T; x++) put(x, 0, PAL.ink2);
  for (let r = 0; r < H; r++) {
    const y = r + 1;
    put(x0(r) - 1, y, PAL.ink2); put(x0(r) + T, y, PAL.ink2);
    for (let i = 0; i < T; i++) {
      const P = (i + 0.5) / T <= frac ? C : E, col = r === 0 ? P[0] : r === H - 1 ? P[2] : P[1];
      put(x0(r) + i, y, sh(col, 0.94 + hn(i, r, kind.length) * 0.12));
    }
  }
  // «толщина» снизу: тёмная полоса цвета сегмента и тень
  const thick = sh((frac > 0 ? C : E)[2], 0.3);
  for (let k = 0; k < 3; k++) for (let x = x0(H - 1) - 1; x <= x0(H - 1) + T - 1; x++) put(x, H + 1 + k, k === 0 ? thick : PAL.ink2);
  return c;
}

// ---------------------------------------------------------------- шрифты
// мелкие цифры 4×7 с контуром — для запаса патронов, монет, счётчиков
const SMALL = {
  0: '0110 1001 1001 1001 1001 1001 0110', 1: '0010 0110 0010 0010 0010 0010 0111', 2: '0110 1001 0001 0010 0100 1000 1111',
  3: '1110 0001 0001 0110 0001 0001 1110', 4: '0011 0101 1001 1111 0001 0001 0001', 5: '1111 1000 1110 0001 0001 1001 0110',
  6: '0110 1000 1000 1110 1001 1001 0110', 7: '1111 0001 0010 0010 0100 0100 0100', 8: '0110 1001 1001 0110 1001 1001 0110',
  9: '0110 1001 1001 0111 0001 0001 0110', '/': '0001 0010 0010 0100 0100 1000 1000', '+': '0000 0000 0010 0111 0010 0000 0000',
  '-': '0000 0000 0000 1111 0000 0000 0000', 'x': '0000 0000 1001 0110 0110 1001 0000', ':': '0000 0110 0110 0000 0110 0110 0000',
  '∞': '0000000 0000000 0110110 1001001 0110110 0000000 0000000', ' ': '000 000 000 000 000 000 000', '%': '1001 1010 0010 0100 0101 1001 0000',
  '.': '0 0 0 0 0 0 1', '!': '1 1 1 1 1 0 1', 'R': '1110 1001 1001 1110 1010 1001 1001', 'K': '1001 1010 1100 1000 1100 1010 1001',
};
// текст мелкими цифрами: холст с контуром; col — цвет заливки
export function smallText(s, col = PAL.txt, o = {}) {
  const gl = [...String(s)].map((ch) => (SMALL[ch] || SMALL[' ']).split(' '));
  const W = gl.reduce((a, r) => a + r[0].length + 1, 0) + 1, H = 9, c = cv(W, H), g = c.getContext('2d');
  const on = new Uint8Array(W * H); let x = 1;
  for (const r of gl) { r.forEach((row, y) => { for (let i = 0; i < row.length; i++) if (row[i] === '1') on[(y + 1) * W + x + i] = 1; }); x += r[0].length + 1; }
  for (let y = 0; y < H; y++) for (let x2 = 0; x2 < W; x2++) {
    if (on[y * W + x2]) { g.fillStyle = typeof col === 'string' ? col : css(col); if (o.shade && y > 5) g.fillStyle = css(sh(typeof col === 'string' ? hexRGB(col) : col, 0.78)); g.fillRect(x2, y, 1, 1); continue; }
    let nb = false; for (let dy = -1; dy <= 1 && !nb; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x2 + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && on[yy * W + xx]) { nb = true; break; } }
    if (nb) { g.fillStyle = css(PAL.ink2); g.fillRect(x2, y, 1, 1); }
  }
  return c;
}
export const hexRGB = (h) => { const n = parseInt(String(h).replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
// крупные цифры с листа (0–9 и «/»), выровнены по низу, моноширинно
export function bigText(s, tint = null) {
  const SP = PIX.sprites; const ch = [...String(s)].map((c) => SP[c === '/' ? 'd_sl' : 'd_' + c]).filter(Boolean);
  if (!ch.length) return cv(1, 1);
  const H = Math.max(...ch.map((c) => c.height)), Wd = ch.reduce((a, im) => a + im.width - 1, 1);
  const c = cv(Wd, H), g = c.getContext('2d');
  let x = 0; for (const im of ch) { g.drawImage(im, x, H - im.height); x += im.width - 1; }
  if (tint) {
    const t = hexRGB(tint), im = g.getImageData(0, 0, c.width, c.height), A = im.data;
    for (let i = 0; i < A.length; i += 4) if (A[i + 3] && A[i] + A[i + 1] + A[i + 2] > 330) { A[i] = A[i] * t[0] / 255; A[i + 1] = A[i + 1] * t[1] / 255; A[i + 2] = A[i + 2] * t[2] / 255; }
    g.putImageData(im, 0, 0);
  }
  return c;
}

// ---------------------------------------------------------------- спрайты автора
const SPRITES = ['portrait', 'frame_portrait', 'lbl_hp', 'lbl_stm', 'icon_pistol', 'ammo1', 'ammo2', 'ammo3', 'xhair', ...'0123456789'.split('').map((d) => 'd_' + d), 'd_sl'];
function loadImg(src) { return new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }); }
function toCanvas(img) { const c = cv(img.width, img.height); c.getContext('2d').drawImage(img, 0, 0); return c; }
// буквы с плашки (HP, STM) без её рамки: светлые пиксели + тёмный контур
function glyphOnly(src) {
  const w = src.width, h = src.height, d = src.getContext('2d').getImageData(0, 0, w, h).data;
  const on = new Uint8Array(w * h); let x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (let y = 4; y < h - 4; y++) for (let x = 4; x < w - 4; x++) { const i = (y * w + x) * 4; if (d[i + 3] > 0 && (d[i] + d[i + 1] + d[i + 2]) / 3 > 150) { on[y * w + x] = 1; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
  const W = x1 - x0 + 3, H = y1 - y0 + 3, c = cv(W, H), g = c.getContext('2d');
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = x + x0 - 1, sy = y + y0 - 1, i = sy * w + sx;
    if (sx >= 0 && sy >= 0 && sx < w && sy < h && on[i]) { const k = (sy * w + sx) * 4; g.fillStyle = `rgb(${d[k]},${d[k + 1]},${d[k + 2]})`; g.fillRect(x, y, 1, 1); }
    else { let nb = false; for (let dy = -1; dy <= 1 && !nb; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = sx + dx, yy = sy + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h && on[yy * w + xx]) { nb = true; break; } } if (nb) { g.fillStyle = css(PAL.ink2); g.fillRect(x, y, 1, 1); } }
  }
  return c;
}
// внутренность плашки (без рамки): патроны
function innerOf(src, b = 5) { const c = cv(src.width - b * 2, src.height - b * 2); c.getContext('2d').drawImage(src, -b, -b); return trim(c); }
function trim(c) {
  const g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data; let x0 = c.width, x1 = -1, y0 = c.height, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4; if (d[i + 3] > 0 && d[i] + d[i + 1] + d[i + 2] > 120) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
  if (x1 < 0) return c; const r = cv(x1 - x0 + 3, y1 - y0 + 3); r.getContext('2d').drawImage(c, -x0 + 1, -y0 + 1); return r;
}
export async function initPix() {
  const ims = await Promise.all(SPRITES.map((n) => loadImg(`assets/ui/hud/${n}.png`)));
  SPRITES.forEach((n, i) => { if (ims[i]) PIX.sprites[n] = toCanvas(ims[i]); });
  const S = PIX.sprites;
  if (S.lbl_hp) S.g_hp = glyphOnly(S.lbl_hp);
  if (S.lbl_stm) S.g_stm = glyphOnly(S.lbl_stm);
  for (const k of ['ammo1', 'ammo2', 'ammo3']) if (S[k]) S['b_' + k] = innerOf(S[k]);
  if (S.icon_pistol) S.gun_pistol = innerOf(S.icon_pistol, 6);
  PIX.ready = true;
  applyScale(true);
  return PIX;
}

// ---------------------------------------------------------------- иконки в пиксель-арт
// любая картинка (иконка оружия из 3D, эмодзи) → силуэт w×h: 4 тона серого или цвета, тёмный контур
const _pixCache = new Map();
export function pixelize(src, w, h, o = {}) {
  const c = cv(w, h), g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  const sw = src.width || src.naturalWidth, shh = src.height || src.naturalHeight;
  const k = Math.min((w - 2) / sw, (h - 2) / shh), dw = Math.round(sw * k), dh = Math.round(shh * k);
  g.drawImage(src, Math.floor((w - dw) / 2), Math.floor((h - dh) / 2), dw, dh);
  const im = g.getImageData(0, 0, w, h), A = im.data, on = new Uint8Array(w * h);
  const tones = o.tones || [[58, 52, 56], [104, 98, 100], [160, 154, 152], [214, 210, 206]];
  for (let i = 0; i < w * h; i++) {
    if (A[i * 4 + 3] < 110) { A[i * 4 + 3] = 0; continue; }
    on[i] = 1; A[i * 4 + 3] = 255;
    if (o.keep) continue;
    const L = (A[i * 4] * 0.3 + A[i * 4 + 1] * 0.55 + A[i * 4 + 2] * 0.15) / 255;
    const t = tones[Math.max(0, Math.min(tones.length - 1, Math.floor(Math.pow(L, 0.8) * tones.length * 1.15)))];
    A[i * 4] = t[0]; A[i * 4 + 1] = t[1]; A[i * 4 + 2] = t[2];
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (on[i]) continue;
    if ((x > 0 && on[i - 1]) || (x < w - 1 && on[i + 1]) || (y > 0 && on[i - w]) || (y < h - 1 && on[i + w])) { A[i * 4] = PAL.ink2[0]; A[i * 4 + 1] = PAL.ink2[1]; A[i * 4 + 2] = PAL.ink2[2]; A[i * 4 + 3] = 255; }
  }
  g.putImageData(im, 0, 0);
  return c;
}
// эмодзи → пиксельная иконка n×n (для баффов, бомб, ремкомплектов)
export function emojiIcon(ch, n = 12) {
  const key = 'e:' + ch + n; if (_pixCache.has(key)) return _pixCache.get(key);
  const big = cv(n * 4, n * 4), g = big.getContext('2d'); g.font = `${n * 3.4}px "Segoe UI Emoji","Noto Color Emoji",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, n * 2, n * 2.15);
  const r = pixelize(big, n, n, { keep: true }); _pixCache.set(key, r); return r;
}
// иконка ствола: у пистолетов — рисунок с листа, у остальных — 3D-иконка, сведённая к той же гамме
export function gunIcon(id, url, w = 50, h = 24, electro = false) {
  const key = 'g:' + id + w + 'x' + h; if (_pixCache.has(key)) return _pixCache.get(key);
  if ((id === 'pistol' || id === 'ricochet') && PIX.sprites.gun_pistol) { _pixCache.set(key, PIX.sprites.gun_pistol); return PIX.sprites.gun_pistol; }
  if (!url) return null;
  const img = new Image(); img.src = url;
  if (!img.complete || !img.naturalWidth) { img.onload = () => { _pixCache.delete(key); }; return null; }
  const tones = electro ? [[40, 58, 78], [70, 112, 150], [120, 176, 214], [190, 230, 250]] : undefined;
  const r = pixelize(img, w, h, { tones }); _pixCache.set(key, r); return r;
}

// ---------------------------------------------------------------- CSS: рамки для меню
// рамки генерируются под палитру и отдаются CSS как border-image (срез 7 пикселей арта)
export function frameURL(kind) {
  const o = {
    pf: {}, hov: { hi: PAL.goldHi, bev: PAL.gold, lo: PAL.goldLo }, sel: { hi: PAL.goldHi, bev: PAL.gold, lo: PAL.goldLo, ink: [26, 20, 12] },
    in: { inset: true, ink: [10, 8, 10] }, red: { hi: PAL.redHi, bev: PAL.red, lo: PAL.redLo }, dim: { hi: [92, 76, 80], bev: [78, 64, 68], lo: [60, 50, 54] },
    clear: { fill: false }, term: { hi: [120, 200, 230], bev: [64, 150, 190], lo: [36, 96, 130], ink: [6, 18, 26] },
  }[kind] || {};
  return panel(24, 24, { c: 5, ...o, seed: kind.length }).toDataURL();
}
export function chipURL(kind) {
  const o = { chip: {}, chiphov: { hi: PAL.goldHi, bev: PAL.gold, lo: PAL.goldLo }, chipin: { inset: true }, chipred: { hi: PAL.redHi, bev: PAL.red, lo: PAL.redLo } }[kind] || {};
  return panel(14, 14, { c: 3, ol: 1, bv: 2, ...o, seed: 5 }).toDataURL();
}
export function installCSS() {
  let st = document.getElementById('pixcss'); if (!st) { st = document.createElement('style'); st.id = 'pixcss'; document.head.appendChild(st); }
  const v = []; for (const k of ['pf', 'hov', 'sel', 'in', 'red', 'dim', 'clear', 'term']) v.push(`--f-${k}:url(${frameURL(k)});`);
  for (const k of ['chip', 'chiphov', 'chipin', 'chipred']) v.push(`--f-${k}:url(${chipURL(k)});`);
  // курсор-стрелка для пунктов меню
  const ar = cv(6, 9), ag = ar.getContext('2d'); const shape = ['100000', '110000', '111000', '111100', '111110', '111100', '111000', '110000', '100000'];
  shape.forEach((row, y) => [...row].forEach((b, x) => { if (b === '1') { ag.fillStyle = css(x === 0 || row[x + 1] !== '1' ? PAL.goldLo : PAL.goldHi); ag.fillRect(x, y, 1, 1); } }));
  v.push(`--f-arrow:url(${ar.toDataURL()});`);
  st.textContent = `:root{${v.join('')}}`;
}
