// Дорожные знаки шоссе: указатели направлений (зелёные — скоростная дорога, синие — обычная) на раме над дорогой
// или на стойках у обочины, знаки ограничения скорости, километровые столбики.
// Система — frame(): у рамы локальный x — поперёк дороги, лицевая сторона указателей смотрит в +z.
import * as THREE from 'three';
import { mat } from './ps1.js';
import { frame } from './prefabs.js';

const NC = { noNav: true, noCol: true };
const FACE = { green: ['#1e6a3a', 0x1e6a3a], blue: ['#1a4a9a', 0x1a4a9a] };
// короткие названия зон для указателей (на дверях — свои, «внутримировые»)
export const ROAD_NAMES = { forest: 'ЛЕС', town: 'ГОРОД', construction: 'СТРОЙКА', bunker: 'БУНКЕР', office: 'БИЗНЕС-ЦЕНТР', skyscraper: 'ЦЕНТР', metro: 'МЕТРО', highway: 'ТРАССА М-11', port: 'ПОРТ', mall: 'ТЦ' };
// случайный набор строк указателя: соседние зоны с расстоянием, первая — прямо
export function signLines(B, zones, n = 2) {
  const pool = zones.filter((z) => ROAD_NAMES[z]).slice(); const out = [];
  for (let i = 0; i < n && pool.length; i++) { const z = pool.splice(Math.floor(B.rng() * pool.length), 1)[0]; out.push(`${ROAD_NAMES[z]} ${B.Ri(2, 48)} ${i ? B.pick(['→', '↗']) : '↑'}`); }
  return out;
}
const ARROWS = new Set(['→', '←', '↑', '↗', '↖', '↓', '↘', '↙']);
// «ГОРОД 12 →» → слева название, справа расстояние и стрелка
function splitLine(s) {
  const t = String(s || '').trim().split(/\s+/); const right = [];
  while (t.length > 1 && (ARROWS.has(t[t.length - 1]) || /^\d+([.,]\d+)?$/.test(t[t.length - 1]))) right.unshift(t.pop());
  return [t.join(' '), right.join(' ')];
}
// табличка указателя: металлическая подложка, цветное поле, белая кайма, строки
function panel(F, x, y, z, w, lines, color = 'green') {
  const [fcss, fhex] = FACE[color] || FACE.green, n = Math.max(1, lines.length), lh = 0.62, h = n * lh + 0.3;
  F.box(x, y, z, w, h, 0.08, 'metal', 0x9a9c9e, NC);
  { const g = new THREE.PlaneGeometry(w - 0.06, h - 0.06); g.translate(x, y, z + 0.045); F.geo(g, mat(null, fhex, { basic: true })); }
  for (const [ww, hh, lx, ly] of [[w - 0.14, 0.04, 0, h / 2 - 0.09], [w - 0.14, 0.04, 0, -h / 2 + 0.09], [0.04, h - 0.14, -w / 2 + 0.09, 0], [0.04, h - 0.14, w / 2 - 0.09, 0]]) {
    const g = new THREE.PlaneGeometry(ww, hh); g.translate(x + lx, y + ly, z + 0.05); F.geo(g, mat(null, 0xe8e8e0, { basic: true }));
  }
  lines.forEach((s, i) => {
    const [l, r] = splitLine(s), ly = y + h / 2 - 0.15 - (i + 0.5) * lh;
    const lw = r ? (w - 0.4) * 0.66 : w - 0.4, rw = (w - 0.4) - lw;
    F.label(l, x - (w - 0.4) / 2 + lw / 2, ly, z + 0.1, 0, { w: 256, h: 40, size: 28, pw: lw, ph: lh * 0.78, bg: fcss, fg: '#f2f2ea', border: fcss });
    if (r) F.label(r, x + (w - 0.4) / 2 - rw / 2, ly, z + 0.1, 0, { w: 128, h: 40, size: 28, pw: rw, ph: lh * 0.78, bg: fcss, fg: '#f2f2ea', border: fcss });
  });
  return h;
}
const beam = (F, a, b, s, tex, col) => {
  const A = new THREE.Vector3(...a), E = new THREE.Vector3(...b), d = E.clone().sub(A), L = d.length();
  const g = new THREE.BoxGeometry(s, s, L); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize()));
  g.translate((A.x + E.x) / 2, (A.y + E.y) / 2, (A.z + E.z) / 2); F.geo(g, mat(tex, col));
};

// рама над дорогой: стойки по краям, ферма, 1–3 указателя; signs — [{ lines: [...], color }]
export function signGantryF(B, F, o = {}) {
  const span = o.span || 14, H = o.h || 6.4, signs = o.signs || [{ lines: ['ГОРОД 12 →', 'ПОРТ 31 ↑'] }];
  const ST = ['metal', 0xa8acae];
  for (const s of [-1, 1]) {
    F.box(s * span / 2, H / 2 + 0.35, 0, 0.35, H + 0.7, 0.35, ...ST, {});
    F.box(s * span / 2, 0.15, 0, 0.8, 0.3, 0.8, 'concrete', 0xa8a49c, {});        // фундамент
  }
  for (const y of [H, H + 0.7]) F.box(0, y, 0, span + 0.35, 0.18, 0.18, ...ST, NC);
  const n = Math.max(2, Math.round(span / 1.4));
  for (let i = 0; i < n; i++) { const a = -span / 2 + i * span / n, b = a + span / n; beam(F, [a, H, 0], [b, H + 0.7, 0], 0.07, ...ST); }
  // таблички на ферме, по полосам
  const k = signs.length, w = Math.min(4.2, (span - 1) / k - 0.3);
  signs.forEach((sg, i) => {
    const x = -span / 2 + (i + 0.5) * span / k;
    const h = 0.3 + Math.max(1, sg.lines.length) * 0.62;
    panel(F, x, H + 0.35 - h / 2 + 0.3, 0.2, w, sg.lines, sg.color || o.color);
    for (const dx of [-w * 0.3, w * 0.3]) F.box(x + dx, H + 0.2, 0.12, 0.05, 0.4, 0.05, ...ST, NC);
  });
}
// указатель у обочины на двух стойках
export function signPostF(B, F, o = {}) {
  const lines = o.lines || ['ГОРОД 12 →'], w = o.w || 3.2, h = 0.3 + lines.length * 0.62, y = (o.h || 2.2) + h / 2;
  for (const s of [-1, 1]) F.box(s * (w / 2 - 0.25), y / 2 + 0.1, -0.08, 0.1, y + 0.2, 0.1, 'metal', 0x9a9c9e, {});
  panel(F, 0, y, 0, w, lines, o.color);
}
// ограничение скорости: красный круг на стойке
export function speedSignF(B, F, o = {}) {
  F.box(0, 1.2, 0, 0.08, 2.4, 0.08, 'metal', 0x9a9c9e, {});
  const disk = (r, z, col) => { const g = new THREE.CircleGeometry(r, 16); g.translate(0, 2.55, z); F.geo(g, mat(null, col)); };
  disk(0.42, 0.05, 0xc82020); disk(0.34, 0.06, 0xf0f0e8);
  F.label(String(o.v || 60), 0, 2.55, 0.08, 0, { w: 64, h: 48, size: 34, pw: 0.48, ph: 0.36, bg: '#f0f0e8', fg: '#1a1a1a', border: '#f0f0e8' });
}
// километровый столбик: белый, с чёрной полосой и номером
export function kmPostF(B, F, o = {}) {
  F.box(0, 0.5, 0, 0.16, 1.0, 0.12, null, 0xe8e8e0, {});
  F.box(0, 0.95, 0, 0.17, 0.1, 0.13, null, 0x1a1a1a, NC);
  F.label(String(o.v ?? 12), 0, 0.66, 0.07, 0, { w: 48, h: 32, size: 24, pw: 0.15, ph: 0.12, bg: '#e8e8e0', fg: '#1a1a1a', border: '#e8e8e0' });
}
export const signGantry = (B, x, z, r, o) => signGantryF(B, frame(B, x, z, r), o);
export const signPost = (B, x, z, r, o) => signPostF(B, frame(B, x, z, r), o);
export const speedSign = (B, x, z, r, o) => speedSignF(B, frame(B, x, z, r), o);
export const kmPost = (B, x, z, r, o) => kmPostF(B, frame(B, x, z, r), o);
