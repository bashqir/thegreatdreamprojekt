// Резка атласов автора (FF/misc → game/tools/atlas_src) на отдельные картинки и упаковка в маленькие атласы для PS1:
// assets/atlas/<name>.png + <name>.json (прямоугольники в пикселях, порядок — как читаются: сверху вниз, слева направо).
// Запуск в консоли игры на dev-сервере: const A = await import('/src/atlascut.js'); await A.cutAll();
// Файлы пишутся в tools/review (так умеет dev-сервер), оттуда их переносят в assets/atlas.
// Поиск картинок — рекурсивный разрез по пустым полосам (XY-cut): пусто там, где прозрачно или почти чёрно (dark).

export const SOURCES = {
  // постеры стоят вплотную: ровная сетка, тёмная кайма у каждого срезается
  posters1: { grid: [8, 8], dark: 24, fit: [128, 128] },
  posters2: { grid: [6, 6], dark: 24, fit: [128, 128] },
  labels: { fit: [112, 56] },
  metro_signs: { fit: [256, 64] },
  metro_screens: { scale: 0.42 },
};

const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

export function findRects(im, o = {}) {
  const W = im.width, H = im.height, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, W, H).data;
  const full = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) { const a = d[i * 4 + 3], m = Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); full[i] = a >= 40 && !(o.dark && m < o.dark) ? 1 : 0; }
  const tol = o.tol ?? 0.015, gap = o.gap ?? 2, minS = o.min ?? 18, out = [];
  if (o.grid) {
    // столбцы ровные; ряды бывают разной высоты — границы ищем по строкам, тёмным через всю ширину листа
    const [nc, nr] = o.grid, cw = W / nc;
    const darkRow = (x0, x1, y) => { let k = 0; for (let x = x0; x < x1; x++) k += full[y * W + x]; return k < (x1 - x0) * 0.25; };
    const darkCol = (y0, y1, x) => { let k = 0; for (let y = y0; y < y1; y++) k += full[y * W + x]; return k < (y1 - y0) * 0.25; };
    const runs0 = (p) => { const r = []; let s = -1; for (let i = 0; i <= p.length; i++) { const on = i < p.length && p[i]; if (on && s < 0) s = i; if (!on && s >= 0) { r.push([s, i]); s = -1; } } return r; };
    let bands = runs0(Array.from({ length: H }, (_, y) => !darkRow(0, W, y))).filter(([a, b]) => b - a >= 30);
    if (bands.length !== nr) bands = Array.from({ length: nr }, (_, r) => [Math.round(r * H / nr), Math.round((r + 1) * H / nr)]);
    for (const [by0, by1] of bands) for (let q = 0; q < nc; q++) {
      let x0 = Math.round(q * cw), x1 = Math.round((q + 1) * cw), y0 = by0, y1 = by1;
      for (let i = 0; i < 8 && darkRow(x0, x1, y0); i++) y0++;
      for (let i = 0; i < 8 && darkRow(x0, x1, y1 - 1); i++) y1--;
      for (let i = 0; i < 8 && darkCol(y0, y1, x0); i++) x0++;
      for (let i = 0; i < 8 && darkCol(y0, y1, x1 - 1); i++) x1--;
      out.push([x0, y0, x1 - x0, y1 - y0]);
    }
    return out;
  }
  // занятые строки/столбцы прямоугольника; пустая полоса — где занято не больше tol
  const prof = (x0, y0, x1, y1, rows) => {
    const n = rows ? y1 - y0 : x1 - x0, p = new Array(n).fill(0), len = rows ? x1 - x0 : y1 - y0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (full[y * W + x]) p[rows ? y - y0 : x - x0]++;
    return p.map((v) => v > len * tol);
  };
  const runs = (p) => { const r = []; let s = -1; for (let i = 0; i <= p.length; i++) { const on = i < p.length && p[i]; if (on && s < 0) s = i; if (!on && s >= 0) { r.push([s, i]); s = -1; } } return r; };
  // соседние куски через щель уже gap склеиваем
  const merge = (r) => { const m = []; for (const q of r) { if (m.length && q[0] - m[m.length - 1][1] < gap) m[m.length - 1][1] = q[1]; else m.push([...q]); } return m; };
  const cut = (x0, y0, x1, y1, depth) => {
    const R = merge(runs(prof(x0, y0, x1, y1, true)));
    if (!R.length) return;
    if (R.length > 1) { for (const [a, b] of R) cut(x0, y0 + a, x1, y0 + b, depth + 1); return; }
    const ny0 = y0 + R[0][0], ny1 = y0 + R[0][1];
    const C = merge(runs(prof(x0, ny0, x1, ny1, false)));
    if (!C.length) return;
    if (C.length > 1) { for (const [a, b] of C) cut(x0 + a, ny0, x0 + b, ny1, depth + 1); return; }
    const nx0 = x0 + C[0][0], nx1 = x0 + C[0][1];
    // строки могли сузиться после обрезки по столбцам — ещё один проход по строкам
    if (depth < 12 && (nx0 !== x0 || nx1 !== x1 || ny0 !== y0 || ny1 !== y1)) { const R2 = merge(runs(prof(nx0, ny0, nx1, ny1, true))); if (R2.length > 1) { cut(nx0, ny0, nx1, ny1, depth + 1); return; } }
    if (nx1 - nx0 >= minS && ny1 - ny0 >= minS) out.push([nx0, ny0, nx1 - nx0, ny1 - ny0]);
  };
  cut(0, 0, W, H, 0);
  return out;
}

// упаковка полками в ширину PW; каждая картинка ужата под fit (или scale), отступ 2 px с продлённым краем
export function pack(im, rects, o = {}) {
  const PW = o.pw || 1024, pad = 2, cells = [];
  for (const [x, y, w, h] of rects) {
    const k = o.scale || Math.min(o.fit[0] / w, o.fit[1] / h, 1);
    cells.push({ src: [x, y, w, h], w: Math.max(4, Math.round(w * k)), h: Math.max(4, Math.round(h * k)) });
  }
  let cx = 0, cy = 0, rowH = 0;
  for (const c of cells) {
    if (cx + c.w + pad * 2 > PW) { cx = 0; cy += rowH; rowH = 0; }
    c.x = cx + pad; c.y = cy + pad; cx += c.w + pad * 2; rowH = Math.max(rowH, c.h + pad * 2);
  }
  const PH = cy + rowH, cv = document.createElement('canvas'); cv.width = PW; cv.height = PH;
  const g = cv.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  for (const c of cells) {
    const [x, y, w, h] = c.src;
    g.drawImage(im, x, y, w, h, c.x, c.y, c.w, c.h);
    // продлить край на отступ: ближайший пиксель на стыке не цепляет соседа
    g.drawImage(cv, c.x, c.y, c.w, 1, c.x, c.y - pad, c.w, pad); g.drawImage(cv, c.x, c.y + c.h - 1, c.w, 1, c.x, c.y + c.h, c.w, pad);
    g.drawImage(cv, c.x, c.y - pad, 1, c.h + pad * 2, c.x - pad, c.y - pad, pad, c.h + pad * 2); g.drawImage(cv, c.x + c.w - 1, c.y - pad, 1, c.h + pad * 2, c.x + c.w, c.y - pad, pad, c.h + pad * 2);
  }
  return { canvas: cv, json: { w: PW, h: PH, rects: cells.map((c) => [c.x, c.y, c.w, c.h]) } };
}

export async function cutOne(name, o = SOURCES[name]) {
  const im = await loadImg(`/tools/atlas_src/${name}.png?${Date.now()}`);
  const rects = findRects(im, o);
  const { canvas, json } = pack(im, rects, o);
  json.src = [im.width, im.height]; json.from = rects;
  // WebP в несколько раз легче PNG; dev-сервер пишет только .png — файл потом переименовывается в .webp
  await fetch(`/dev/save?name=atlas_${name}.png`, { method: 'POST', body: canvas.toDataURL('image/webp', 0.9) });
  await fetch(`/dev/save?name=atlas_${name}.json`, { method: 'POST', body: JSON.stringify(json) });
  return `${name}: ${rects.length} картинок, атлас ${json.w}×${json.h}`;
}
export async function cutAll() { const r = []; for (const n of Object.keys(SOURCES)) r.push(await cutOne(n)); return r.join('\n'); }

// Пиктограммы знаков у дверей (doormarks.js): лист из ChatGPT по промпту FF/docs/door_icons_prompt.md, чёрные силуэты на белом.
// Положить в tools/atlas_src/door_icons.png, в консоли: const A = await import('/src/atlascut.js'); await A.cutDoorIcons();
// Значки ищутся по пустым полосам (ряды, потом столбцы внутри ряда; части одного значка ближе gap склеиваются),
// каждый вписывается в квадрат S×S с отступом в пиксель и переводится в 1 бит по доле чернил в клетке.
// Результат — tools/review/door_icons.png (полоса S·n × S), его переложить в assets/atlas/door_icons.png
export async function cutDoorIcons(n = 11, S = 24, cover = 0.45) {
  const im = await loadImg(`/tools/atlas_src/door_icons.png?${Date.now()}`);
  const W = im.width, H = im.height, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, W, H).data, ink = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) ink[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11 < 128 ? 1 : 0;
  const runs = (p, gap, min) => {
    const r = []; let s = -1;
    for (let i = 0; i <= p.length; i++) { const on = i < p.length && p[i]; if (on && s < 0) s = i; if (!on && s >= 0) { if (r.length && s - r[r.length - 1][1] < gap) r[r.length - 1][1] = i; else r.push([s, i]); s = -1; } }
    return r.filter(([a, b]) => b - a >= min);
  };
  const boxes = [];
  for (const [y0, y1] of runs(Array.from({ length: H }, (_, y) => { for (let x = 0; x < W; x++) if (ink[y * W + x]) return true; return false; }), H * 0.04, H * 0.03)) {
    const colP = Array.from({ length: W }, (_, x) => { for (let y = y0; y < y1; y++) if (ink[y * W + x]) return true; return false; });
    for (const [x0, x1] of runs(colP, W * 0.04, W * 0.02)) {
      let t = y1, b = y0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (ink[y * W + x]) { if (y < t) t = y; if (y > b) b = y; }
      boxes.push([x0, t, x1 - x0, b - t + 1]);
    }
  }
  const out = document.createElement('canvas'); out.width = S * n; out.height = S;
  const o = out.getContext('2d'), od = o.createImageData(S * n, S), view = [];
  boxes.slice(0, n).forEach(([bx, by, bw, bh], q) => {
    const side = Math.max(bw, bh) * S / (S - 2), sx = bx + bw / 2 - side / 2, sy = by + bh / 2 - side / 2, cs = side / S;
    for (let j = 0; j < S; j++) {
      let row = '';
      for (let i = 0; i < S; i++) {
        let k = 0, m = 0;
        for (let y = Math.floor(sy + j * cs); y < Math.floor(sy + (j + 1) * cs); y++) for (let x = Math.floor(sx + i * cs); x < Math.floor(sx + (i + 1) * cs); x++) { m++; if (x >= 0 && y >= 0 && x < W && y < H && ink[y * W + x]) k++; }
        const on = m && k / m >= cover; row += on ? '#' : '.';
        if (on) od.data[(j * S * n + q * S + i) * 4 + 3] = 255;
      }
      view[j] = (view[j] || '') + row + ' ';
    }
  });
  o.putImageData(od, 0, 0);
  await fetch('/dev/save?name=door_icons.png', { method: 'POST', body: out.toDataURL('image/png') });
  return `найдено ${boxes.length} значков из ${n}\n` + view.join('\n');
}
