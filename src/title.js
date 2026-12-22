// Экран входа (решение автора 2026-11-27): на фоне ночной город в пиксельном стиле (assets/ui/title_bg.webp),
// сверху логотип (assets/ui/logo.png), внизу мигает «НАЧАТЬ ИГРУ». Дымки и искр больше нет.
// Логотип пикселизируется здесь же: ужимается до LOGO_W пикселей арта, прозрачность и цвета огрубляются ступенями,
// на экране растягивается в целое число раз (чёткие квадратные пиксели). Появляется двумя створками от центра:
// пиксели загораются со вспышкой, фронт идёт к краям с разбросом.
// #titleart — Санко слева снизу: кадры 2–7 гифки автора (FF/sanko), петлёй, assets/ui/sanko_title.png.
// Картинка пикселизируется здесь же, как логотип: ужимается до ART_W пикселей арта, цвета и прозрачность
// огрубляются, на экране растягивается с image-rendering:pixelated — иначе она чётче фона и логотипа.
// Нет логотипа — название рисуется шрифтом.
const $ = (id) => document.getElementById(id);
const LOGO_W = 300;            // ширина логотипа в пикселях арта
const ART_W = 384;             // ширина Санко в пикселях арта (sanko_title.png 1536×1024 ÷ 4)
const OPEN = 0.9, JIT = 0.25;  // створки: сколько секунд идут от центра к краю, разброс пикселей на фронте
const FLASH = 0.18;            // сколько секунд пиксель светится, когда загорается

function pixelate(img, aw) {
  const ah = Math.round(img.naturalHeight * aw / img.naturalWidth);
  // уменьшение ступенями по половине: так мелкие детали не рвутся
  let src = img, w = img.naturalWidth, h = img.naturalHeight;
  while (w / 2 > aw * 1.2) {
    const nw = Math.round(w / 2), nh = Math.round(h / 2), c = document.createElement('canvas'); c.width = nw; c.height = nh;
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, nw, nh); src = c; w = nw; h = nh;
  }
  const c = document.createElement('canvas'); c.width = aw; c.height = ah;
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, aw, ah);
  const d = g.getImageData(0, 0, aw, ah), p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    const a = p[i + 3] / 255;
    // прозрачность ступенями: тело букв плотное, свечение — три полосы
    const q = a < 0.1 ? 0 : a < 0.35 ? 0.3 : a < 0.7 ? 0.6 : 1;
    p[i + 3] = Math.round(q * 255);
    for (let k = 0; k < 3; k++) p[i + k] = Math.min(255, Math.round(p[i + k] / 20) * 20);   // цвет ступенями
  }
  return d;
}

// Санко тем же приёмом, что логотип: ступенями вниз до ART_W, затем цвет и прозрачность ступенями.
// Возвращает data URL; на экране картинка растягивается с image-rendering:pixelated (ui.css).
function pixelateArt(img) {
  const ah = Math.round(img.naturalHeight * ART_W / img.naturalWidth);
  let src = img, w = img.naturalWidth, h = img.naturalHeight;
  while (w / 2 > ART_W * 1.2) {
    const nw = Math.round(w / 2), nh = Math.round(h / 2), c = document.createElement('canvas'); c.width = nw; c.height = nh;
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, nw, nh); src = c; w = nw; h = nh;
  }
  const c = document.createElement('canvas'); c.width = ART_W; c.height = ah;
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, ART_W, ah);
  const d = g.getImageData(0, 0, ART_W, ah), p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    p[i + 3] = p[i + 3] < 128 ? 0 : 255;                                     // край без полупрозрачной каймы
    for (let k = 0; k < 3; k++) p[i + k] = Math.round(p[i + k] / 16) * 16;   // цвет ступенями
  }
  g.putImageData(d, 0, 0);
  return c.toDataURL('image/png');
}

// Санко справа (автор): голова закрывает почти половину «II» снизу, низ кадра уходит за нижний край экрана,
// плащ слегка за правым краем. Доли — по logo.png (1574×566) и кадру гифки (437×399)
const II = { cx: 0.861, top: 0.124, bot: 0.901 };   // «II» в логотипе: середина по ширине, верх и низ по высоте
const HEAD = { cx: 1, top: 0.012 };              // голова Санко в кадре: середина капюшона и его макушка
const COVER = 0.52;                                 // макушка на этой доле высоты «II» сверху: закрыта нижняя половина без малого
const BIG = 1.3;                                    // во сколько раз кадр выше, чем от макушки до низа экрана: срез гифки на бёдрах уходит под экран
function placeSanko(lx, ly, lw, lh) {
  const a = $('titleart'); if (!a) return;
  const headY = ly + lh * (II.top + (II.bot - II.top) * COVER);
  const hgt = (innerHeight - headY) / (1 - HEAD.top) * BIG, wid0 = hgt * 437 / 399, left0 = lx + lw * II.cx - wid0 * HEAD.cx;
  // разжать (автор 2026-12-01): ширина по настоящим пропорциям картинки (sanko_title.png 1536×1024), а не старой гифки;
  // лицо Санко (FACE — доля ширины кадра) остаётся там же, высота и верх кадра те же
  const FACE = 0.384, ar = a.naturalWidth && a.naturalHeight ? a.naturalWidth / a.naturalHeight : 1.5;
  const wid = hgt * ar, left = left0 + (wid0 - wid) * FACE;
  a.style.height = Math.round(hgt) + 'px'; a.style.width = Math.round(wid) + 'px';
  a.style.left = Math.round(left) + 'px'; a.style.top = Math.round(headY - hgt * HEAD.top) + 'px';
  // «НАЧАТЬ ИГРУ» — по центру свободного места слева от Санко, чтобы не налезать на неё
  const free = Math.max(innerWidth * 0.5, left + wid * 0.1);
  for (const id of ['titlestart', 'titlehint']) { const e = $(id); if (e) e.style.right = Math.round(innerWidth - free) + 'px'; }
}

function logoReveal(img, cv) {
  const fin = pixelate(img, LOGO_W), w = fin.width, h = fin.height;
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d'), out = g.createImageData(w, h), F = fin.data, O = out.data;
  // время, когда загорается каждый пиксель: чем дальше от середины по горизонтали, тем позже; чуть позже у краёв по вертикали
  const T = new Float32Array(w * h), cx = (w - 1) / 2, cy = (h - 1) / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) T[y * w + x] = Math.abs(x - cx) / cx * OPEN + Math.abs(y - cy) / cy * 0.25 + Math.random() * JIT;
  const place = () => {
    // крупно (автор): около 70% ширины экрана, целым увеличением пикселя, но не шире 92% экрана
    let k = Math.max(1, Math.round(Math.min(innerWidth * 0.7, innerHeight * 1.3) / w)); if (k > 1 && w * k > innerWidth * 0.92) k--;
    cv.style.width = w * k + 'px'; cv.style.height = h * k + 'px';
    const L = Math.round((innerWidth - w * k) / 2), Tp = Math.round(innerHeight * 0.025);   // повыше (автор)
    cv.style.left = L + 'px'; cv.style.top = Tp + 'px';
    placeSanko(L, Tp, w * k, h * k);
  };
  place(); addEventListener('resize', place);
  const end = OPEN + 0.25 + JIT + FLASH, t0 = performance.now();
  const frame = (now) => {
    const t = (now - t0) / 1000;
    for (let i = 0, j = 0; j < T.length; j++, i += 4) {
      const age = t - T[j];
      if (age < 0 || !F[i + 3]) { O[i + 3] = 0; continue; }
      // вспышка: только загоревшийся пиксель светлый и плотный, потом остывает до своего цвета
      const f = age < FLASH ? 1 - age / FLASH : 0;
      O[i] = F[i] + (255 - F[i]) * f; O[i + 1] = F[i + 1] + (255 - F[i + 1]) * f; O[i + 2] = F[i + 2] + (255 - F[i + 2]) * f;
      O[i + 3] = Math.max(F[i + 3], f * 255);
    }
    g.putImageData(out, 0, 0);
    if (t < end) requestAnimationFrame(frame); else g.putImageData(fin, 0, 0);
  };
  requestAnimationFrame(frame);
}

export function initTitle(onStart, isReady = () => true) {
  const root = $('title');
  $('titlebg').src = 'assets/ui/title_bg.webp';
  const art = $('titleart');
  art.onload = () => dispatchEvent(new Event('resize'));   // пропорции известны только после загрузки — переставить
  const artSrc = new Image();
  artSrc.onload = () => { art.src = pixelateArt(artSrc); };   // мелкими ступенями, чтобы не выбиваться из фона и логотипа
  artSrc.onerror = () => { art.src = 'assets/ui/sanko_title.png'; };
  artSrc.src = 'assets/ui/sanko_title.png';
  const img = new Image();
  img.onload = () => logoReveal(img, $('titlelogocv'));
  img.onerror = () => { $('titlelogocv').style.display = 'none'; $('titlelogo').style.display = 'block'; };
  img.src = 'assets/ui/logo.png';

  let run = true;
  const go = () => {
    if (!run || !isReady()) return;
    run = false;
    root.classList.add('leaving');
    setTimeout(() => { root.style.display = 'none'; }, 700);
    removeEventListener('keydown', key); root.removeEventListener('click', go);
    onStart();
  };
  const key = (e) => { if (e.repeat) return; go(); };
  root.addEventListener('click', go); addEventListener('keydown', key);
}
