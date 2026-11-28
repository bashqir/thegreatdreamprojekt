// Небо в духе PS1 для уличных зон: купол (градиент с дизерингом, звёзды, луна или солнце в дымке),
// полоса облаков (медленно ползёт) и кольцо силуэтов на горизонте со своими огнями и неоном.
// Низ купола и подножие силуэтов — ровно цвет тумана: граница земли и неба не видна.
// Всё рисуется маленькими канвасами и растягивается без сглаживания; материалам туман не нужен.
import * as THREE from 'three';
import { W } from './state.js';

// ---------------------------------------------------------------- зоны
// top — зенит, mid — середина неба, glow — подсветка у горизонта (огни города), line — тип силуэтов
const SKY = {
  forest: { top: 0x26302c, mid: 0x4e5a52, glow: 0x7a7e6a, stars: 0, sun: { az: 0.62, el: 0.16, r: 4, col: 0xd8d6c0 }, cloud: [0x5e6860, 0x727c72], cloudK: 0.55, line: 'pines', lineCol: 0x2a332c, haze: 0.5 },
  town: { top: 0x0e1018, mid: 0x2c2a34, glow: 0x9a6038, stars: 0.25, moon: { az: 0.18, el: 0.42, r: 3, col: 0xd8d4c8 }, cloud: [0x2a2830, 0x3a3640], cloudK: 0.5, line: 'blocks', lineCol: 0x18191e, haze: 0.42, windows: 0.05, neon: 0.55 },
  construction: { top: 0x2c2820, mid: 0x5e5644, glow: 0xa08a60, stars: 0, sun: { az: 0.3, el: 0.1, r: 5, col: 0xe8d0a0 }, cloud: [0x6e6450, 0x847860], cloudK: 0.6, line: 'cranes', lineCol: 0x2a261e, haze: 0.45, windows: 0.01 },
  highway: { top: 0x171a20, mid: 0x3c3e44, glow: 0x7a5a6a, stars: 0.1, moon: { az: 0.7, el: 0.3, r: 3, col: 0xc8c8c0 }, cloud: [0x34363c, 0x46484e], cloudK: 0.5, line: 'pylons', lineCol: 0x1c1e22, haze: 0.45, neon: 0.25, windows: 0.02 },
  port: { top: 0x121c26, mid: 0x34444e, glow: 0x6a7a84, stars: 0.15, moon: { az: 0.9, el: 0.22, r: 3, col: 0xd0dce0 }, cloud: [0x32404a, 0x44525a], cloudK: 0.45, line: 'port', lineCol: 0x161e24, haze: 0.45, windows: 0.02 },
  skyscraper: { top: 0x0a0812, mid: 0x2a1a36, glow: 0x8a3a7a, stars: 0.1, moon: { az: 0.45, el: 0.5, r: 3, col: 0xe0d0e8 }, cloud: [0x2a1e34, 0x3e2a48], cloudK: 0.5, line: 'towers', lineCol: 0x120e18, haze: 0.38, windows: 0.08, neon: 1, beams: 3 },
};
const NEON = ['#ff3aa8', '#3af0ff', '#ffd23a', '#a8ff3a', '#ff5a3a', '#c86aff'];
const KANA = ['ネオン', 'カラオケ', 'バー', '薬', '酒', 'ホテル', '電脳', '修理', '夢', '月', 'ラーメン', '麻雀'];

// ---------------------------------------------------------------- утилиты рисования
const rgb = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
// 15-битный цвет с матрицей Байера — ступеньки градиента как на PS1
const q5 = (v, x, y) => Math.max(0, Math.min(255, Math.floor(v / 8 + BAYER[(x & 3) + (y & 3) * 4]) * 8));
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) ^ Math.imul(s ^ (s >>> 13), 3266489917)) >>> 0) / 4294967296; }
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, repeat = false) { const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; if (repeat) { t.wrapS = THREE.RepeatWrapping; } return t; }
function vnoise(r) { const N = 64, g = new Float32Array(N * N).map(() => r()); return (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, s = (a) => a * a * (3 - 2 * a); const at = (i, j) => g[((i % N + N) % N) + ((j % N + N) % N) * N]; return at(xi, yi) * (1 - s(fx)) * (1 - s(fy)) + at(xi + 1, yi) * s(fx) * (1 - s(fy)) + at(xi, yi + 1) * (1 - s(fx)) * s(fy) + at(xi + 1, yi + 1) * s(fx) * s(fy); }; }

// ---------------------------------------------------------------- купол
function paintDome(Z, fog, seed) {
  const W2 = 512, H2 = 256, c = canvas(W2, H2), g = c.getContext('2d'), im = g.createImageData(W2, H2), A = im.data, r = rng(seed);
  const top = rgb(Z.top), mid = rgb(Z.mid), glow = rgb(Z.glow), F = rgb(fog);
  for (let y = 0; y < H2; y++) {
    const el = 1 - y / (H2 / 2);                 // 1 — зенит, 0 — горизонт, <0 — под горизонтом
    let col;
    if (el <= 0.02) col = F;
    else if (el < 0.18) col = mix(F, mix(glow, F, 0.4), (el - 0.02) / 0.16);   // от цвета тумана к подсветке горизонта
    else if (el < 0.45) col = mix(mix(glow, F, 0.4), mid, (el - 0.18) / 0.27);
    else col = mix(mid, top, Math.min(1, (el - 0.45) / 0.5));
    for (let x = 0; x < W2; x++) { const i = (y * W2 + x) * 4; A[i] = q5(col[0], x, y); A[i + 1] = q5(col[1], x, y); A[i + 2] = q5(col[2], x, y); A[i + 3] = 255; }
  }
  // звёзды — в верхней половине неба
  const ns = Math.round((Z.stars || 0) * 700);
  for (let k = 0; k < ns; k++) { const x = Math.floor(r() * W2), y = Math.floor(r() * H2 * 0.32); const i = (y * W2 + x) * 4, b = 110 + r() * 110; A[i] = A[i + 1] = b; A[i + 2] = Math.min(255, b + 20); }
  g.putImageData(im, 0, 0);
  // луна или солнце в дымке: диск и ступенчатый ореол
  const L = Z.moon || Z.sun;
  if (L) {
    const cx = L.az * W2, cy = (1 - L.el) * H2 / 2, R = L.r, lc = rgb(L.col);
    const im2 = g.getImageData(0, 0, W2, H2), B = im2.data;
    for (let y = Math.max(0, Math.floor(cy - R * 4)); y < Math.min(H2, cy + R * 4); y++) for (let x = Math.floor(cx - R * 4); x < cx + R * 4; x++) {
      const xx = ((x % W2) + W2) % W2, d = Math.hypot((x - cx) * 0.75, y - cy), i = (y * W2 + xx) * 4;
      let k = d < R ? 1 : d < R * 4 ? Math.pow(1 - (d - R) / (R * 3), 2.4) * (Z.sun ? 0.35 : 0.2) : 0;
      if (d < R && Z.moon && Math.hypot((x - cx - R * 0.35) * 0.75, y - cy + R * 0.2) < R * 0.85) k = 0.35;   // серп
      if (k <= 0) continue;
      for (let ch = 0; ch < 3; ch++) B[i + ch] = q5(B[i + ch] + (lc[ch] - B[i + ch]) * k, xx, y);
    }
    g.putImageData(im2, 0, 0);
  }
  return c;
}
// ---------------------------------------------------------------- облака: полоса с рваным краем (альфа-тест)
function paintClouds(Z, fog, seed) {
  const W2 = 512, H2 = 64, c = canvas(W2, H2), g = c.getContext('2d'), im = g.createImageData(W2, H2), A = im.data, n = vnoise(rng(seed));
  const c0 = rgb(Z.cloud[0]), c1 = rgb(Z.cloud[1]), F = rgb(fog);
  for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
    const u = x / W2 * 16, v = y / H2 * 3;
    let f = n(u, v) * 0.55 + n(u * 2.1, v * 2.1 + 9) * 0.3 + n(u * 4.3, v * 4.3 + 3) * 0.15;
    const band = Math.sin(Math.PI * y / H2); f *= 0.55 + band * 0.7;
    const th = 1 - Z.cloudK * 0.9;
    const i = (y * W2 + x) * 4;
    if (f < th + (BAYER[(x & 3) + (y & 3) * 4] - 0.5) * 0.08) { A[i + 3] = 0; continue; }
    const t = Math.min(1, (f - th) * 3), hz = 1 - y / H2;           // ниже — гуще дымка
    const col = mix(mix(c0, c1, t), F, hz * 0.55);
    A[i] = q5(col[0], x, y); A[i + 1] = q5(col[1], x, y); A[i + 2] = q5(col[2], x, y); A[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return c;
}
// ---------------------------------------------------------------- силуэты горизонта
// возвращает два канваса: силуэты с окнами и отдельный слой неона (мигает)
function paintSkyline(Z, fog, seed) {
  const W2 = 1024, H2 = 128, c = canvas(W2, H2), g = c.getContext('2d'), nc = canvas(W2, H2), ng = nc.getContext('2d'), r = rng(seed);
  const base = mix(rgb(Z.lineCol), rgb(fog), Z.haze), far = mix(rgb(Z.lineCol), rgb(fog), Z.haze + (1 - Z.haze) * 0.45);
  const fill = (col) => `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`;
  const rect = (x, y, w, h, col, G = g) => { G.fillStyle = col; for (const dx of [0, W2, -W2]) G.fillRect(x + dx, y, w, h); };   // по кругу без шва
  const win = (x, y, w, h, dens) => { for (let yy = y + 2; yy < y + h - 1; yy += 3) for (let xx = x + 1; xx < x + w - 1; xx += 2) if (r() < dens) rect(xx, yy, 1, 1, r() < 0.7 ? '#d8b060' : '#c4dce4'); };
  const neonSign = (x, y, w, h, vertical) => {
    const col = NEON[Math.floor(r() * NEON.length)];
    rect(x - 1, y - 1, w + 2, h + 2, col + '55', ng); rect(x, y, w, h, '#0a0610', ng);
    // «буквы»: светящиеся штрихи
    if (vertical) for (let yy = y + 1; yy < y + h - 1; yy += 3) rect(x + 1, yy, w - 2, 2, col, ng);
    else for (let xx = x + 1; xx < x + w - 1; xx += 3) rect(xx, y + 1, 2, h - 2, col, ng);
  };
  const L = Z.line, gy = H2, blds = [];   // земля — нижний край; blds — дома ближнего ряда (для крупных вывесок)
  // дальний ряд (бледнее), ближний ряд (темнее)
  for (const [row, col, sc] of [[0, far, 0.65], [1, base, 1]]) {
    const C = fill(col);
    if (L === 'pines') {
      for (let x = 0; x < W2; x += 1 + Math.floor(r() * 3)) {
        const h = (20 + r() * 34 + Math.sin(x * 0.01 + row) * 12) * sc, w = 3 + r() * 6;
        g.fillStyle = C; g.beginPath(); g.moveTo(x - w, gy); g.lineTo(x, gy - h); g.lineTo(x + w, gy); g.fill();
      }
    } else if (L === 'blocks' || L === 'towers' || L === 'port' || L === 'cranes' || L === 'pylons') {
      const tall = L === 'towers' ? 3.2 : L === 'blocks' ? 2.1 : 1;
      for (let x = 0; x < W2;) {
        const w = Math.floor((L === 'blocks' ? 18 + r() * 30 : 8 + r() * 22) * (row ? 1 : 0.7));
        const h = Math.min(H2 - 8, Math.floor((10 + r() * 22) * tall * sc + (L === 'towers' && r() < 0.25 ? 26 * sc : 0)));
        if (L === 'pylons' || L === 'port' || L === 'cranes') { if (r() < 0.55) { x += w; continue; } }
        rect(x, gy - h, w, h, C); if (row) blds.push({ x, w, h });
        if (L === 'towers' && r() < 0.5) rect(x + Math.floor(w / 2) - 1, gy - h - 8, 2, 8, C);      // шпиль
        if (Z.windows && row) win(x, gy - h, w, h, Z.windows);
        // красный огонь на крыше
        if (h > 30 && r() < 0.6) rect(x + Math.floor(w / 2), gy - h - 1, 1, 1, '#ff3a2a');
        // неон: вывески на фасадах и вертикальные на углах
        if (Z.neon && row && r() < Z.neon * 0.6) { if (r() < 0.5) neonSign(x + 2, gy - h + 4 + Math.floor(r() * Math.max(1, h - 18)), Math.max(6, w - 4), 6, false); else neonSign(x + w - 6, gy - h + 3, 5, Math.min(h - 4, 14 + Math.floor(r() * 18)), true); }
        x += w + Math.floor(r() * (L === 'blocks' ? 3 : 6));
      }
      // типовые детали
      if (L === 'cranes' || L === 'port') for (let k = 0; k < (L === 'port' ? 7 : 6); k++) {
        const x = Math.floor(r() * W2), h = Math.floor((56 + r() * 36) * sc), jib = 36 + r() * 34;
        rect(x, gy - h, 2, h, C); rect(x - jib * 0.3, gy - h, jib, 2, C); rect(x + jib * 0.6, gy - h + 2, 1, 12 + r() * 20, C); rect(x - 1, gy - h - 6, 4, 6, C);
        rect(x + 1, gy - h - 7, 1, 1, '#ff3a2a');
      }
      if (L === 'port' && row) for (let k = 0; k < 4; k++) { const x = Math.floor(r() * W2), w = 50 + r() * 60; rect(x, gy - 7, w, 7, C); rect(x + w * 0.7, gy - 15, 12, 8, C); rect(x + w * 0.2, gy - 11, w * 0.4, 4, C); }
      if (L === 'pylons') for (let x = 20; x < W2; x += 70 + Math.floor(r() * 30)) {
        const h = 62 * sc; g.fillStyle = C; g.beginPath(); g.moveTo(x - 6, gy); g.lineTo(x, gy - h); g.lineTo(x + 6, gy); g.lineTo(x + 2, gy); g.lineTo(x, gy - h + 8); g.lineTo(x - 2, gy); g.fill();
        rect(x - 8, gy - h + 8, 16, 1, C); rect(x - 6, gy - h + 14, 12, 1, C);
        g.strokeStyle = C; g.beginPath(); g.moveTo(x + 8, gy - h + 9); g.quadraticCurveTo(x + 43, gy - h + 18, x + 78, gy - h + 9); g.stroke();
        if (row) rect(x, gy - h - 1, 1, 1, '#ff3a2a');
      }
    }
  }
  // вертикальные вывески на катакане (только неоновые зоны): крупные знаки на фоне города
  if ((Z.neon || 0) >= 0.5) {
    ng.font = 'bold 11px "Yu Gothic","MS Gothic",sans-serif'; ng.textAlign = 'center';
    // висят на фасадах высоких домов; на низких — щитом на крыше, на стойках
    const C2 = fill(base);
    for (let k = 0; k < 10 && blds.length; k++) {
      const b = blds[Math.floor(r() * blds.length)], txt = KANA[Math.floor(r() * KANA.length)], col = NEON[Math.floor(r() * NEON.length)], h = [...txt].length * 11 + 5;
      const x = b.x + (r() < 0.5 ? 6 : b.w - 6);
      let y;
      if (b.h > h + 10) y = gy - b.h + 4 + Math.floor(r() * Math.max(1, b.h - h - 10));
      else { y = gy - b.h - h - 4; rect(x - 4, y + h, 1, 4, C2); rect(x + 3, y + h, 1, 4, C2); }
      if (y < 2) continue;
      rect(x - 7, y - 2, 14, h, '#0a0610', ng); rect(x - 8, y - 3, 1, h + 2, col, ng); rect(x + 7, y - 3, 1, h + 2, col, ng);
      ng.fillStyle = col; [...txt].forEach((ch, i) => { for (const dx of [0, W2, -W2]) ng.fillText(ch, x + dx, y + 9 + i * 11); });
    }
  }
  return [c, nc];
}

// ---------------------------------------------------------------- сцена
const S = { root: null, dome: null, clouds: null, line: null, neon: null, key: '', t: 0, flick: 0, beams: [] };
export function initSky(scene) {
  const mk = (geo, order) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false, transparent: false })); m.renderOrder = order; m.frustumCulled = false; return m; };
  S.root = new THREE.Group(); S.root.visible = false;
  S.dome = mk(new THREE.SphereGeometry(100, 32, 16), -30);
  // облака: кольцо от 4° до 30° над горизонтом
  const cg = new THREE.CylinderGeometry(96, 96, 52, 48, 1, true); cg.translate(0, 30, 0); S.clouds = mk(cg, -29);
  // силуэты: от горизонта вверх на ~18°
  const lg = new THREE.CylinderGeometry(92, 92, 30, 64, 1, true); lg.translate(0, 13, 0); S.line = mk(lg, -28);
  const ng = new THREE.CylinderGeometry(91.5, 91.5, 30, 64, 1, true); ng.translate(0, 13, 0); S.neon = mk(ng, -27);
  for (const m of [S.clouds, S.line, S.neon]) { m.material.alphaTest = 0.5; }
  S.neon.material.blending = THREE.NormalBlending;
  S.root.add(S.dome, S.clouds, S.line, S.neon);
  scene.add(S.root);
}
// вызвать после настройки тумана комнаты (applyMist): небо только на улице
export function applySky(room, zoneId) {
  if (!S.root) return;
  if (S.root.parent !== W.scene && W.scene) W.scene.add(S.root);   // после катсцены перехода небо — обратно в игру
  const Z = SKY[zoneId];
  if (!Z || room.indoor) { S.root.visible = false; return; }
  paintSky(zoneId, W.scene.fog.color.getHex());
  S.root.visible = true;
}
// катсцена перехода: небо зоны — в её сцену (applySky следующей комнаты вернёт его в игру). false — у зоны неба нет
export function skyTo(scene, zoneId, fog) {
  if (!S.root || !SKY[zoneId]) return false;
  paintSky(zoneId, fog); scene.add(S.root); S.root.visible = true;
  return true;
}
// небо — обратно в сцену игры (до того, как сцену перехода разберут)
export function skyBack() { if (S.root && W.scene && S.root.parent !== W.scene) W.scene.add(S.root); }
function paintSky(zoneId, fog) {
  const Z = SKY[zoneId];
  const key = zoneId + ':' + fog;
  if (key !== S.key) {
    S.key = key;
    for (const m of [S.dome, S.clouds, S.line, S.neon]) if (m.material.map) { m.material.map.dispose(); m.material.map = null; }
    const seed = [...zoneId].reduce((a, c) => a * 31 + c.charCodeAt(0), 7);
    S.dome.material.map = tex(paintDome(Z, fog, seed));
    const ct = tex(paintClouds(Z, fog, seed + 1), true); ct.repeat.set(-2, 1); S.clouds.material.map = ct;
    // изнутри кольца текстура видна зеркально: разворот по u, иначе надписи задом наперёд
    const [lc, nc] = paintSkyline(Z, fog, seed + 2), lt = tex(lc, true), nt = tex(nc, true); lt.repeat.set(-1, 1); nt.repeat.set(-1, 1);
    S.line.material.map = lt; S.neon.material.map = nt;
    for (const m of [S.dome, S.clouds, S.line, S.neon]) m.material.needsUpdate = true;
    S.neon.visible = !!Z.neon || Z.line === 'blocks';
    S.zone = Z;
  }
}
export function updateSky(dt, cam) {
  if (!S.root || !S.root.visible || !cam) return;
  S.root.position.copy(cam.position);
  S.root.scale.setScalar(Math.min(1.3, (cam.far * 0.82) / 100));
  S.t += dt;
  const cm = S.clouds.material.map; if (cm) cm.offset.x = (cm.offset.x + dt * 0.0035) % 1;
  // неон: ровно горит, изредка вздрагивает
  S.flick -= dt;
  if (S.flick <= 0) { S.flick = 0.06 + Math.random() * 0.5; const k = Math.random() < 0.12 ? 0.45 : 0.9 + Math.random() * 0.1; S.neon.material.color.setScalar(k); }
}
