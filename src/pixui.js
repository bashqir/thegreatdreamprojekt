// Пиксельный интерфейс в духе PS1 — по листу спрайтов автора (assets/ui/src/ui_sheet.webp).
// 1 пиксель арта = S пикселей экрана (S целое, от высоты окна: пиксель интерфейса ≈ пиксель картинки 480p).
// Всё рисуется на маленьких канвасах и растягивается без сглаживания.
// Рамки восьмиугольные, как на листе: тёмный контур 2 px, шершавая светлая фаска, чёрное нутро.
// Портрет, иконки, цифры, патроны и прицел нарезаны tools/cut_ui.py в assets/ui/hud.

// ---------------------------------------------------------------- палитра (снята с листа)
export const PAL = {
  // цвета сняты с листа интерфейса автора (2026-11-30): чёрный контур, светлый кант, бежевая фаска, тёмная линия, нутро с шумом
  out0: [4, 3, 3], out1: [12, 10, 12],                    // контур: внешний, внутренний
  hi: [208, 188, 177], bev: [142, 122, 117], lo: [104, 90, 86],   // фаска: кант, середина, внутренний край
  ink: [25, 22, 25], ink2: [10, 8, 10],                   // нутро и тень под фаской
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
export function calcScale() { // Пиксель интерфейса должен помещаться по обеим осям, включая узкие окна.
  const preferred = PIX.mul || Math.round(innerHeight / 480);
  return Math.max(1, Math.min(6, preferred, Math.floor(innerWidth / 500), Math.floor(innerHeight / 360))); }
const onScale = [];
export function onScaleChange(fn) { onScale.push(fn); }
export function setUiScale(m) { PIX.mul = m | 0; try { localStorage.setItem(SKEY, String(PIX.mul)); } catch (e) { } applyScale(true); }
function applyScale(force) {
  const s = calcScale(); if (s === PIX.S && !force) return;
  // Минимумы, измеренные на старом масштабе, мешают сеткам сжиматься.
  for (const panel of document.querySelectorAll('.kpanel')) if (panel._kitMin) {
    panel.style.minWidth = ''; panel._kitMin = false;
  }
  PIX.S = s; const R = document.documentElement.style; R.setProperty('--s', s);
  // шрифт SGPix: кегль — 12 пикселей шрифта, чёткий только при размере, кратном 12 px. FONT_PX — сколько пикселей экрана
  // в пикселе шрифта на каждой ступени при масштабе s (округляется до целого)
  const f12 = (k) => 12 * Math.max(1, Math.round(k * s * PIX.fontK)) + 'px';
  R.setProperty('--tm', f12(1)); R.setProperty('--t0', f12(1.5)); R.setProperty('--t1', f12(2)); R.setProperty('--t2', f12(3)); R.setProperty('--t3', f12(4)); R.setProperty('--t4', f12(6));
  for (const fn of onScale) try { fn(s); } catch (e) { console.warn(e); }
}
addEventListener('resize', () => applyScale(false));

// ---------------------------------------------------------------- холсты
// Для рамок и клеток, которые сразу читаем как PNG, не ждём очередь WebGL при toDataURL.
export function cv(w, h, readback = false) {
  const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0);
  const g = c.getContext('2d', readback ? { willReadFrequently: true } : undefined);
  g.imageSmoothingEnabled = false; return c;
}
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
// состояния рамок по листу автора: наведение светлее, нажатие темнее, выключено серым, зелёная «влезает», красная «не влезает».
// br — жёлтые уголки выбора длиной br пикселей (выбранный слот, вариант ответа)
export const KIT = {
  hov: { hi: [227, 207, 195], bev: [168, 150, 143], lo: [128, 114, 109], ink: [38, 34, 37] },
  in: { hi: [159, 142, 137], bev: [97, 88, 89], lo: [78, 70, 71], ink: [27, 24, 28] },
  red: { hi: [224, 131, 118], bev: [181, 86, 79], lo: [128, 56, 50] },
  ok: { hi: [194, 209, 128], bev: [135, 167, 96], lo: [90, 118, 62] },
  off: { hi: [202, 186, 179], bev: [139, 123, 120], lo: [108, 96, 94], ink: [73, 68, 70] },
};
const BRC = [[255, 224, 120], [240, 193, 49], [150, 112, 24]];
// нарисовать форму рамкой: inside(x, y) → bool; o: { ol, bv, tint, inset, seed, fill, dir, br }
// фаска кольцом (как на листе автора): снаружи кант, дальше середина, внутренний край темнее; dir — старое освещение сверху-слева
export function paint(w, h, inside, o = {}) {
  const c = cv(w, h, true), g = c.getContext('2d'), im = g.createImageData(w, h), A = im.data;
  const mask = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) mask[y * w + x] = inside(x, y) ? 1 : 0;
  const D = depth(mask, w, h), OL = o.ol ?? 2, BV = o.bv ?? 3, seed = o.seed || 0;
  const hi = o.hi || PAL.hi, bev = o.bev || PAL.bev, lo = o.lo || PAL.lo, ink = o.ink || PAL.ink;
  const dAt = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : D[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, d = D[i]; if (d < 0) continue;
    let col;
    if (d < OL) col = d === 0 ? PAL.out0 : PAL.out1;
    else if (d < OL + BV) {
      const k = d - OL;
      if (o.dir) {
        // свет — со стороны, где край выше и левее
        const s = (dAt(x + 1, y) + dAt(x, y + 1)) - (dAt(x - 1, y) + dAt(x, y - 1));
        col = (o.inset ? -s : s) > 0 ? hi : (o.inset ? -s : s) < 0 ? lo : bev;
        if (d === OL + BV - 1 && BV > 2) col = sh(col, 0.9);
      } else col = k === 0 ? hi : (k === BV - 1 && BV > 2) ? lo : bev;
      if (o.br && Math.min(x, w - 1 - x) < o.br && Math.min(y, h - 1 - y) < (o.brY ?? o.br)) col = BRC[k === 0 ? 0 : (k === BV - 1 && BV > 2) ? 2 : 1];
      col = sh(col, 0.92 + hn(x, y, seed) * 0.16);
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
    pf: {}, hov: { br: 8 }, sel: { br: 8 }, in: KIT.in, red: KIT.red, ok: KIT.ok, dim: KIT.off,
    clear: { fill: false }, term: { hi: [120, 200, 230], bev: [64, 150, 190], lo: [36, 96, 130], ink: [6, 18, 26] },
  }[kind] || {};
  return panel(24, 24, { c: 5, ...o, seed: kind.length }).toDataURL();
}
export function chipURL(kind) {
  const o = { chip: {}, chiphov: KIT.hov, chipin: KIT.in, chipred: KIT.red, chipok: KIT.ok, chipsel: { br: 3, brY: 99 }, chipoff: KIT.off }[kind] || {};
  return panel(14, 14, { c: 3, ol: 1, bv: 2, ...o, seed: 5 }).toDataURL();
}
// фон сетки инвентаря по рефу автора: тёмное поле, тонкие линии и точки на пересечениях. Линии у клетки справа и снизу,
// слева и сверху сетку закрывает её рамка (.igrid). n — сторона клетки в пикселях арта
const CELLS = new Map();
export const GRIDLINE = [112, 98, 94], GRIDDOT = [158, 140, 133];
export function cellURL(n) {
  let u = CELLS.get(n); if (u) return u;
  const c = cv(n, n, true), g = c.getContext('2d');
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = css(sh(PAL.ink, 0.85 + hn(x, y, 31) * 0.3)); g.fillRect(x, y, 1, 1); }
  g.fillStyle = css(GRIDLINE); g.fillRect(n - 1, 0, 1, n); g.fillRect(0, n - 1, n, 1);
  // точка 3×3 на пересечении (угол клетки справа снизу; с повтором фона она собирается целиком)
  g.fillStyle = css(GRIDDOT); for (const x of [n - 2, n - 1, 0]) for (const y of [n - 2, n - 1, 0]) g.fillRect(x, y, 1, 1);
  u = c.toDataURL(); CELLS.set(n, u); return u;
}
// ---------------------------------------------------------------- панель с вкладкой (реф автора): толстая рамка, слева сверху поднятая
// вкладка с тёмной плашкой заголовка, дальше кромка спускается под 45°. Рисуется под точный размер элемента (.kpanel),
// заголовок — дочерний .ktitle. KP.b — толщина рамки, KP.lift — насколько вкладка выше кромки, плашка — по высоте шрифта
export const KP = { b: 5, lift: 6, ph: 20 };
// lift — насколько вкладка выше кромки; у окна реплики вкладка высокая (data-lift="tab"): плашка с именем целиком над кромкой
// plate — тёмная плашка с рамкой вокруг заголовка во вкладке (у окна реплики её нет: data-plate="none")
export function kitPanelCanvas(w, h, tabW, lift = KP.lift, plate = true) {
  const out = cv(w, h, true), g = out.getContext('2d');
  if (tabW > 0) {
    g.drawImage(tabPanel(w, h, tabW, lift, { c: 4, ol: 2, bv: 3, seed: 21 }), 0, 0);
    if (plate) g.drawImage(panel(Math.max(8, tabW - KP.b - 3), KP.ph, { c: 3, ol: 1, bv: 1, ink: [12, 10, 12], hi: [176, 158, 150], bev: [126, 109, 104], seed: 22 }), KP.b + 1, KP.b);
  } else g.drawImage(panel(w, h, { c: 4, ol: 2, bv: 3, seed: 21 }), 0, 0);
  return out;
}
const KRO = typeof ResizeObserver !== 'undefined' ? new ResizeObserver((es) => { for (const e of es) { const p = e.target.closest('.kpanel'); if (p) skinPanel(p); } }) : null;
// ---------------------------------------------------------------- вкладки-ушки (автор 2026-12-09, как в Deus Ex): у .kpanel вместо .ktitle
// ряд .ktabs > .ktab > span. Выбранная (.on) — поднятое ушко, слитое с рамкой; остальные — тёмные ушки за кромкой.
// Порядок вкладок не меняется; ушко рисуется там, где стоит подпись. Клик переключает (kitTabs)
const KT = { lift: KP.ph + 2, gap: 6, K: 3 };
function tabEars(el, S, pad) {
  let x = KP.b + 1; const ears = [];
  for (const b of el.querySelectorAll(':scope > .ktabs > .ktab')) {
    if (b.style.display === 'none') continue;
    const sp = b.firstElementChild || b, w = Math.ceil(sp.offsetWidth / S) + pad * 2;
    ears.push({ b, x, w, on: b.classList.contains('on') }); x += w + KT.gap;
  }
  return { ears, need: x - KT.gap + KP.b + 6 };
}
export function kitTabsCanvas(w, h, ears) {
  const out = cv(w, h, true), g = out.getContext('2d'), L = KT.lift, act = ears.find((e) => e.on) || ears[0], c = 4;
  // тёмные ушки — за панелью: низ уходит под кромку
  for (const e of ears) if (e !== act) g.drawImage(panel(e.w, L + 6, { c: 3, ol: 2, bv: 2, ...KIT.in, seed: 23 }), e.x, 2);
  const a0 = act.x - KP.b - 1, a1 = act.x + act.w + 1;
  const top = (x) => Math.min(L, Math.max(0, (a0 - x) * KT.K, (x - a1) * KT.K));
  g.drawImage(paint(w, h, (x, y) => y >= top(x) && x + (y - top(x)) >= c && x + (h - 1 - y) >= c && (w - 1 - x) + (y - top(x)) >= c && (w - 1 - x) + (h - 1 - y) >= c, { c, ol: 2, bv: 3, seed: 21 }), 0, 0);
  return out;
}
// кегль подписей: самый крупный, при котором ушки влезают в ширину панели (на 1024×768 — мелкий, на больших экранах крупнее; автор 2026-12-09)
const KT_F = [['var(--t0)', 8], ['var(--tm)', 6], ['var(--tm)', 4]];   // кегль и поля подписи в ушке
function skinTabs(el, S) {
  const w = Math.ceil(el.offsetWidth / S), h = Math.ceil(el.offsetHeight / S); if (w < 16 || h < 16) return;
  let ears, need;
  for (const [f, pad] of KT_F) { if (el.style.getPropertyValue('--ktf') !== f) el.style.setProperty('--ktf', f); ({ ears, need } = tabEars(el, S, pad)); if (need <= w) break; }
  if (!ears.length) return;
  if (w < need) { el._kitMin = true; el.style.minWidth = need * S + 'px'; return; }
  for (const e of ears) { e.b.style.left = e.x * S + 'px'; e.b.style.width = e.w * S + 'px'; }
  const key = [w, h, S, ears.map((e) => e.x + ':' + e.w + (e.on ? '*' : '')).join('/')].join(); if (el._kk === key) return; el._kk = key;
  el.style.backgroundImage = `url(${kitTabsCanvas(w, h, ears).toDataURL()})`; el.style.backgroundSize = `${w * S}px ${h * S}px`;
}
// клики по ушкам: выбранная вкладка .on, у панели data-view = её data-t, рамка перерисовывается; onPick(t) — после
export function kitTabs(el, onPick) {
  if (!el) return;
  for (const b of el.querySelectorAll(':scope > .ktabs > .ktab')) b.onclick = () => {
    if (b.classList.contains('on')) return;
    for (const x of b.parentNode.children) x.classList.toggle('on', x === b);
    el.dataset.view = b.dataset.t; el._kk = null; skinPanel(el); if (onPick) onPick(b.dataset.t);
  };
  const on = el.querySelector(':scope > .ktabs > .ktab.on'); if (on) el.dataset.view = on.dataset.t;
}
function skinPanel(el) {
  if (el.querySelector(':scope > .ktabs')) return skinTabs(el, PIX.S);
  const S = PIX.S, t = el.querySelector(':scope > .ktitle');
  const w = Math.ceil(el.offsetWidth / S), h = Math.ceil(el.offsetHeight / S); if (w < 16 || h < 16) return;
  const tw = t && t.offsetWidth ? Math.ceil(t.offsetWidth / S) + KP.b + 10 : 0;
  // панель не уже своей вкладки с заголовком (иначе «ИНВЕНТАРЬ 120 КР» вылезает за край); размер сменится — придёт новый вызов
  const lift = el.dataset.lift === 'tab' ? KP.ph + 2 : KP.lift;
  const need = tw ? tw + lift + 8 : 0;
  if (need && w < need) { el._kitMin = true; el.style.minWidth = need * S + 'px'; return; }
  const plate = el.dataset.plate === 'on';   // плашку с обводкой вокруг заголовка автор убрал 2026-12-09: ушко и так декоративное
  const key = [w, h, tw, S, lift, plate].join(); if (el._kk === key) return; el._kk = key;
  el.style.backgroundImage = `url(${kitPanelCanvas(w, h, Math.min(tw, w - 12), lift, plate).toDataURL()})`; el.style.backgroundSize = `${w * S}px ${h * S}px`;
}
export function kitPanel(el) {
  if (!el) return;
  if (!el._kp) { el._kp = true; if (KRO) { KRO.observe(el); const t = el.querySelector(':scope > .ktitle'); if (t) KRO.observe(t); for (const s of el.querySelectorAll(':scope > .ktabs > .ktab > span')) KRO.observe(s); } }
  skinPanel(el);
}
export function kitPanels(root = document) { for (const el of root.querySelectorAll('.kpanel')) kitPanel(el); }
// размер клетки инвентаря (кратен PIX.S) — сразу и картинка клетки под него
export function setCell(px) { const R = document.documentElement.style; R.setProperty('--cell', px + 'px'); R.setProperty('--f-cell', `url(${cellURL(Math.max(6, Math.round(px / PIX.S)))})`); }
// клетки инвентаря под экран (автор 2026-12-09: «растяжение инвентаря по размеру экрана», крупно, как в Deus Ex):
// самая крупная клетка от lo до hi пикселей арта, при которой экран sc не вылезает по ширине, колонки cols не заходят
// ниже нижнего запаса (строка подсказок, кнопка прокачки), а scrolls не прокручиваются. Сетки grids ({ el, w, h })
// Измеряем только открытую вкладку. Иконки внутри сеток обрезаются по их границе.
export function fitCells(sc, grids, o = {}) {
  const S = PIX.S, lo = o.lo || 13, hi = o.hi || 40;
  if (!sc || !sc.clientWidth) return 0;
  const bot = sc.clientHeight - (o.bottom ?? 40) * S;
  const apply = (n) => { const c = n * S; document.documentElement.style.setProperty('--cell', c + 'px'); for (const g of grids) if (g.el && g.w) { g.el.style.width = g.w * c + 'px'; g.el.style.height = g.h * c + 'px'; } };
  const fitsNow = () => {
    if (sc.scrollWidth > sc.clientWidth) return false;   // даже лишний пиксель — уже полоса прокрутки
    for (const el of o.cols || []) { const r = el && el.getBoundingClientRect(); if (r && r.height && r.bottom > bot + 1) return false; }
    for (const el of o.scrolls || []) if (el && el.offsetHeight && el.scrollHeight > el.clientHeight + 1) return false;
    return true;
  };
  sc.scrollTop = 0; sc.scrollLeft = 0;
  // Учесть минимальную ширину заголовков до двоичного поиска, а не после ResizeObserver.
  apply(lo);
  for (const panel of sc.querySelectorAll('.kpanel')) {
    if (!panel.offsetWidth) continue;
    const tabs = panel.querySelector(':scope > .ktabs');
    const title = panel.querySelector(':scope > .ktitle');
    let need = 0;
    if (tabs) {
      panel.style.setProperty('--ktf', 'var(--tm)');
      need = tabEars(panel, S, 4).need;
    } else if (title?.offsetWidth) {
      need = Math.ceil(title.offsetWidth / S) + KP.b + 18 + (panel.dataset.lift === 'tab' ? KP.ph + 2 : KP.lift);
    }
    if (need || panel._kitMin) {
      panel.style.minWidth = need ? need * S + 'px' : '';
      panel._kitMin = !!need;
    }
  }
  let a = lo, z = hi, best = lo;
  while (a <= z) { const n = (a + z) >> 1; apply(n); if (fitsNow()) { best = n; a = n + 1; } else z = n - 1; }
  setCell(best * S); apply(best);
  return best * S;
}
export function installCSS() {
  let st = document.getElementById('pixcss'); if (!st) { st = document.createElement('style'); st.id = 'pixcss'; document.head.appendChild(st); }
  const v = []; for (const k of ['pf', 'hov', 'sel', 'in', 'red', 'ok', 'dim', 'clear', 'term']) v.push(`--f-${k}:url(${frameURL(k)});`);
  for (const k of ['chip', 'chiphov', 'chipin', 'chipred', 'chipok', 'chipsel', 'chipoff']) v.push(`--f-${k}:url(${chipURL(k)});`);
  // рамки панели осмотра (реф автора): общая толстая, окно модели с большими срезами, плашка названия, поле описания
  v.push(`--f-kpan:url(${panel(24, 24, { c: 4, ol: 2, bv: 3, seed: 21 }).toDataURL()});`);
  v.push(`--f-kwin:url(${panel(32, 32, { c: 9, ol: 1, bv: 2, ink: [12, 10, 12], seed: 23 }).toDataURL()});`);
  v.push(`--f-kbar:url(${panel(20, 14, { c: 4, ol: 1, bv: 2, ink: [12, 10, 12], seed: 24 }).toDataURL()});`);
  v.push(`--f-kbox:url(${panel(20, 20, { c: 4, ol: 1, bv: 2, ink: [16, 13, 16], seed: 25 }).toDataURL()});`);
  // слоты (реф автора): толстая рамка со срезанными углами; выбранный — жёлтые уголки, «влезает» / «не влезает» — зелёный / красный
  v.push(`--f-slot:url(${panel(16, 16, { c: 4, ol: 2, bv: 3, seed: 15 }).toDataURL()});`);
  v.push(`--f-slotsel:url(${panel(16, 16, { c: 4, ol: 2, bv: 3, br: 6, seed: 15 }).toDataURL()});`);
  v.push(`--f-slotok:url(${panel(16, 16, { c: 4, ol: 2, bv: 3, ...KIT.ok, seed: 15 }).toDataURL()});`);
  v.push(`--f-slotbad:url(${panel(16, 16, { c: 4, ol: 2, bv: 3, ...KIT.red, seed: 15 }).toDataURL()});`);
  // высота плашки заголовка панели — по шрифту заголовка (--t0), в пикселях арта
  KP.ph = Math.ceil((parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--t0')) || 24) / PIX.S) + 2;
  v.push(`--kb:${KP.b};--kph:${KP.ph};--klift:${KP.lift};`);
  // мышка для подсказок управления (hints.js): подсвечена левая, правая кнопка или колесо
  const MOUSE = ['.#####.', '#..#..#', '#..#..#', '#..#..#', '#######', '#.....#', '#.....#', '#.....#', '#.....#', '.#####.'];
  for (const [k, zone] of [['mousel', (x, y) => y >= 1 && y <= 3 && x >= 1 && x <= 2], ['mouser', (x, y) => y >= 1 && y <= 3 && x >= 4 && x <= 5], ['mousem', (x, y) => y >= 1 && y <= 3 && x === 3]]) {
    const c = cv(7, 10), g = c.getContext('2d');
    MOUSE.forEach((row, y) => [...row].forEach((ch, x) => {
      const inside = x > 0 && x < 6 && y > 0 && y < 9;
      if (ch === '#') { g.fillStyle = css(k === 'mousem' && zone(x, y) ? PAL.goldHi : PAL.hi); g.fillRect(x, y, 1, 1); }
      else if (inside) { g.fillStyle = css(zone(x, y) ? PAL.gold : PAL.ink); g.fillRect(x, y, 1, 1); }
    }));
    v.push(`--f-${k}:url(${c.toDataURL()});`);
  }
  // «держать E — подлатать» одной иконкой (автор 2026-12-02: вместо длинной подсказки): клавиша E и гаечный ключ
  // на её углу. Клавиша заливается снизу, пока E держат: --f-hold0 … --f-hold6 (game.js interactText)
  const KEYE = ['#####', '#....', '#....', '####.', '#....', '#....', '#####'];
  const WRENCH = ['....#.#', '....###', '...##..', '..##...', '.##....', '##.....', '#......'];
  for (let s = 0; s <= 6; s++) {
    const c = cv(17, 14), g = c.getContext('2d'), px = (x, y, col) => { g.fillStyle = css(col); g.fillRect(x, y, 1, 1); };
    const full = Math.round(s / 6 * 8);
    for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
      if ((x === 0 || x === 11) && (y === 0 || y === 11)) continue;
      const edge = x === 0 || y === 0 || x === 11 || y === 11, rim = x === 1 || y === 1 || x === 10 || y === 10;
      px(x, y, edge ? PAL.out0 : rim ? (x === 10 || y === 10 ? PAL.lo : PAL.hi) : 9 - y < full ? PAL.goldLo : PAL.ink);
    }
    KEYE.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '#') px(3 + x, 2 + y, PAL.goldHi); }));
    const wx = 9, wy = 6, on = (x, y) => (WRENCH[y] || '')[x] === '#';
    WRENCH.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '#') for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) if (!on(x + dx, y + dy)) px(wx + x + dx, wy + y + dy, PAL.out0); }));
    WRENCH.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '#') px(wx + x, wy + y, y < 2 ? PAL.hi : PAL.bev); }));
    v.push(`--f-hold${s}:url(${c.toDataURL()});`);
  }
  // вариант ответа в диалоге (лист автора): обычный и выбранный — жёлтые скобки во всю высоту по краям
  v.push(`--f-opt:url(${panel(16, 14, { c: 3, ol: 1, bv: 2, seed: 14 }).toDataURL()});`);
  v.push(`--f-optsel:url(${panel(16, 14, { c: 3, ol: 1, bv: 2, br: 5, brY: 99, seed: 14 }).toDataURL()});`);
  // полоса прокрутки: дорожка (утоплена), ползунок и кнопки со стрелками
  v.push(`--f-strack:url(${panel(10, 14, { c: 2, ol: 1, bv: 1, ...KIT.in, ink: [12, 10, 12], seed: 11 }).toDataURL()});`);
  v.push(`--f-sthumb:url(${panel(10, 14, { c: 2, ol: 1, bv: 2, seed: 12 }).toDataURL()});`);
  for (const [k, up] of [['sup', true], ['sdn', false]]) {
    const a = cv(10, 10), ag = a.getContext('2d'); ag.drawImage(panel(10, 10, { c: 2, ol: 1, bv: 2, seed: 13 }), 0, 0); ag.fillStyle = css(PAL.hi);
    for (let r = 0; r < 3; r++) ag.fillRect(5 - 1 - r, up ? 3 + r : 6 - r, 2 + r * 2, 1);
    v.push(`--f-${k}:url(${a.toDataURL()});`);
  }
  // курсор-стрелка для пунктов меню
  const ar = cv(6, 9), ag = ar.getContext('2d'); const shape = ['100000', '110000', '111000', '111100', '111110', '111100', '111000', '110000', '100000'];
  shape.forEach((row, y) => [...row].forEach((b, x) => { if (b === '1') { ag.fillStyle = css(x === 0 || row[x + 1] !== '1' ? PAL.goldLo : PAL.goldHi); ag.fillRect(x, y, 1, 1); } }));
  v.push(`--f-arrow:url(${ar.toDataURL()});`);
  st.textContent = `:root{${v.join('')}}`;
  kitPanels();   // панели с вкладкой перерисовать под новый масштаб
}
