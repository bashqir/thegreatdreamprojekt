// Процедурные PS1-текстуры 64×64 (иногда 128): канвас, nearest, без мипов.
import * as THREE from 'three';
import { yardPanel } from './yard-panels.js';
import { hash2, fbm, vnoise } from './util.js';
import { jp, hasCJK, JP_FONT } from './jp.js';

const cache = new Map();
const S = 64;

function canvas(w = S, h = w) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function toTex(c, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
// побелка сверху, крашеная панель снизу ~1,1 м с тёмной полосой-кантом и плинтусом (как в японских переходах и больницах)
function paintWall(col) {
  const P = hex(col), D = mul(P, 0.55);
  return pixels(64, 160, (x, y) => {
    const h = 160 - y, n = grain(x, y) * 0.07, dirt = tnoise(x, y % 64, 64, 2, 3, 9);
    if (h <= 3) return mul([70, 66, 60], 0.9 + n);                            // плинтус
    if (h <= 35) return mul(mix(P, D, Math.max(0, dirt - 0.55) * 1.2), 0.92 + n + (h < 8 ? -0.12 : 0));   // краска, у пола грязнее
    if (h <= 37) return mul(D, 0.9 + n);                                      // кант
    return mul(mix(hex(0xe6e2d8), hex(0xbdb6a2), Math.max(0, dirt - 0.6) * 1.4), 0.95 + n);   // побелка
  });
}
// белая кафельная плитка 25 см (8 px), светлые швы; band — цвет полосы линии метро в этих рядах
function metroTile(x, y, band = 0) {
  const seam = x % 8 === 0 || y % 8 === 0, n = grain(x, y) * 0.05, v = hash2(x >> 3, y >> 3) * 0.06;
  const base = band ? hex(band) : hex(0xeef0ea);
  if (seam) return mul(band ? mul(base, 0.7) : hex(0xb8bab2), 0.95 + n);
  const gloss = (x & 7) === 1 && (y & 7) === 1 ? 1.12 : 1;   // блик в углу плитки
  return mul(base, (0.93 + v + n) * gloss);
}
function pixels(w, h, fn) {
  const [c, g] = canvas(w, h);
  const im = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, gg, b, a = 255] = fn(x, y);
    const i = (y * w + x) * 4;
    im.data[i] = r; im.data[i + 1] = gg; im.data[i + 2] = b; im.data[i + 3] = a;
  }
  g.putImageData(im, 0, 0);
  return c;
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
// тайлящийся шум: сэмплируем на торе
function tnoise(x, y, per, sc, oct = 3, seed = 0) {
  const ax = x / per * Math.PI * 2, ay = y / per * Math.PI * 2;
  return fbm(Math.cos(ax) * sc + seed, Math.sin(ax) * sc + Math.cos(ay) * sc * 0.7 + Math.sin(ay) * sc + seed * 1.7, oct);
}
const grain = (x, y, s = 0) => hash2(x * 7 + s, y * 13 + s * 3);
// соты «остриём вверх»: ряды через 14 px, сдвиг нечётных на полсоты; [метрика до центра (≤ 8 внутри), номер соты]
function hexCell(x, y, a = 8, rh = 14) {
  let best = 1e9, id = 0; const r0 = Math.floor(y / rh);
  for (let r = r0 - 1; r <= r0 + 1; r++) { const off = (r & 1) ? a : 0, c0 = Math.floor((x - off) / (2 * a));
    for (let c = c0 - 1; c <= c0 + 1; c++) { const dx = Math.abs(x + 0.5 - (c * 2 * a + a + off)), dy = Math.abs(y + 0.5 - (r * rh + rh / 2)), d = Math.max(dx, dx / 2 + dy * 0.866); if (d < best) { best = d; id = (((r % 4) + 4) % 4) * 8 + (((c % 4) + 4) % 4); } } }
  return [best, id];
}

const GEN = {
  concrete: () => pixels(S, S, (x, y) => { const n = tnoise(x, y, S, 3, 4) * 0.5 + grain(x, y) * 0.25 + 0.4; const c = mul(hex(0x8a8780), n); if (grain(x, y, 9) > 0.985) return mul(c, 0.6); return c; }),
  tunnel_panel: () => pixels(64, 64, (x, y) => {
    const u = Math.min(x, 63-x), v = Math.min(y, 63-y);
    if (!u || !v) return hex(0x363c3c);
    const bolt = (u-4)**2 + (v-4)**2;
    if (bolt <= 2) return hex(bolt ? 0x454947 : 0x9ca49d);
    const drip = Math.max(0, grain(x, 4)-.64) * (1-y/64);
    return mul(hex(0x989d94), .52 + .52*tnoise(x,y,64,3,4) + .21*grain(x,y)
      - drip + (x===1 || y===1 ? .23 : 0));
  }),
  concrete_dark: () => pixels(S, S, (x, y) => mul(hex(0x5b5a57), tnoise(x, y, S, 3, 4) * 0.5 + grain(x, y) * 0.3 + 0.35)),
  takegaki: () => pixels(S,S,(x,y)=>mul(hex(y%32<3?0x42352a:x%8<1?0x58432a:0xbf9e67),.76+.18*Math.sin(x*.785)+.08*grain(x,y))),
  shoji: () => pixels(S,S,(x,y)=>mul(hex(x%16<2||y%12<1||y>61?0x4a3528:0xe9dbb9),.91+.09*grain(x,y))),
  linen: () => pixels(S,S,(x,y)=>mul(hex(0xf1eddd),.86+((x+y)%2)*.08+grain(x,y)*.06)),
  tatami: () => pixels(S,S,(x,y)=>mul(hex(x%32<2?0x44503b:y<1?0x695f42:0xc9bb84),.83+y%2*.09+grain(x,y)*.08)),
  kawara: () => pixels(S,S,(x,y)=>mul(hex(0x606d7a),y%8===0?.37:.69+.3*Math.cos(x*Math.PI/4)+.09*grain(x,y))),
  chochin: () => pixels(S,S,(x,y)=>mul(hex(y%8===0?0x732f1e:0xf56239),.87+.13*grain(x,y))),
  plaster: () => pixels(S, S, (x, y) => { const n = tnoise(x, y, S, 2, 3) * 0.25 + grain(x, y) * 0.1 + 0.75; const stain = tnoise(x, y, S, 1.2, 3, 5); return mul(mix(hex(0xc9c2b0), hex(0x8f8468), Math.max(0, stain - 0.55) * 2.5), n); }),
  wallpaper_green: () => pixels(S, S, (x, y) => { const stripe = (x % 16 < 2) ? 0.82 : 1; const dot = ((x + 4) % 8 < 2 && (y + 4) % 8 < 2) ? 1.15 : 1; return mul(hex(0x6f8460), (0.82 + grain(x, y) * 0.12) * stripe * dot * (0.85 + tnoise(x, y, S, 1.5, 3) * 0.3)); }),
  wallpaper_rose: () => pixels(S, S, (x, y) => { const d = Math.hypot((x % 16) - 8, (y % 16) - 8); const f = d < 3 ? 0.78 : d < 4 ? 0.9 : 1; return mul(hex(0xb58f84), f * (0.85 + grain(x, y) * 0.12) * (0.82 + tnoise(x, y, S, 1.2, 3, 2) * 0.35)); }),
  wallpaper_beige: () => pixels(S, S, (x, y) => { const v = ((x + y) % 12 < 1 || (x - y + 64) % 12 < 1) ? 0.88 : 1; return mul(hex(0xbfae8c), v * (0.86 + grain(x, y) * 0.1) * (0.85 + tnoise(x, y, S, 1.3, 3, 7) * 0.3)); }),
  office_wall: () => pixels(S, S, (x, y) => mul(hex(0xb7b5ae), 0.86 + grain(x, y) * 0.08 + tnoise(x, y, S, 2, 3) * 0.12)),
  wood: () => pixels(S, S, (x, y) => { const plank = Math.floor(y / 8); const seam = y % 8 === 0 ? 0.55 : 1; const ring = Math.sin((x + hash2(plank, 1) * 64) * 0.35 + tnoise(x, y, S, 2, 2) * 6) * 0.08; return mul(mix(hex(0x8a5a32), hex(0x6a4022), hash2(plank, 3)), (0.85 + ring + grain(x, y) * 0.1) * seam); }),
  wood_dark: () => pixels(S, S, (x, y) => { const seam = x % 16 === 0 ? 0.6 : 1; return mul(hex(0x4c3222), (0.8 + Math.sin(y * 0.5 + hash2(Math.floor(x / 16), 2) * 9) * 0.07 + grain(x, y) * 0.12) * seam); }),
  parquet: () => pixels(S, S, (x, y) => { const bx = Math.floor(x / 16), by = Math.floor(y / 16); const hor = (bx + by) % 2 === 0; const l = hor ? y % 4 : x % 4; const edge = l === 0 ? 0.7 : 1; return mul(mix(hex(0x9a6a3a), hex(0x7a4c26), hash2(bx * 5 + (hor ? y >> 2 : x >> 2), by)), edge * (0.88 + grain(x, y) * 0.1)); }),
  logs: () => pixels(S, S, (x, y) => { const row = Math.floor(y / 10); const yy = (y % 10) / 10; const round = Math.sin(yy * Math.PI); const gap = yy < 0.08 ? 0.35 : 1; return mul(mix(hex(0x6b4a2c), hex(0x8a6440), hash2(row, 2)), (0.55 + round * 0.5 + grain(x, y) * 0.08) * gap); }),
  tiles_white: () => pixels(S, S, (x, y) => { const g = (x % 16 === 0 || y % 16 === 0) ? 0.6 : 1; const dirt = tnoise(x, y, S, 2, 3, 3); return mul(mix(hex(0xdcdcd2), hex(0xa8a08a), Math.max(0, dirt - 0.5) * 1.6), g * (0.92 + grain(x, y) * 0.06)); }),
  tiles_blue: () => pixels(S, S, (x, y) => { const g = (x % 8 === 0 || y % 8 === 0) ? 0.65 : 1; return mul(mix(hex(0x6f8fa8), hex(0x9cb8c8), hash2(x >> 3, y >> 3) * 0.6), g * (0.9 + grain(x, y) * 0.08)); }),
  tiles_floor: () => pixels(S, S, (x, y) => { const c = ((x >> 4) + (y >> 4)) % 2 ? hex(0x9a9488) : hex(0x6e6a62); const g = (x % 16 === 0 || y % 16 === 0) ? 0.7 : 1; return mul(c, g * (0.88 + grain(x, y) * 0.1) * (0.85 + tnoise(x, y, S, 2, 3) * 0.25)); }),
  linoleum: () => pixels(S, S, (x, y) => { const n = tnoise(x, y, S, 4, 3); return mul(mix(hex(0x7a6650), hex(0x8f7a5e), n), 0.85 + grain(x, y) * 0.1 + ((x * 3 + y * 5) % 23 === 0 ? -0.15 : 0)); }),
  carpet: () => pixels(S, S, (x, y) => mul(hex(0x55606e), 0.78 + grain(x, y) * 0.3 + tnoise(x, y, S, 3, 2) * 0.1)),
  carpet_red: () => pixels(S, S, (x, y) => { const b = (x < 4 || x > 59 || y < 4 || y > 59) ? hex(0xb08a3a) : hex(0x7a2424); return mul(b, 0.78 + grain(x, y) * 0.28); }),
  office_ceiling: () => pixels(S, S, (x, y) => { const g = (x % 32 === 0 || y % 32 === 0) ? 0.55 : 1; return mul(hex(0xc8c6bc), g * (0.85 + grain(x, y) * 0.15)); }),
  asphalt: () => pixels(S, S, (x, y) => { const n = grain(x, y) * 0.35 + tnoise(x, y, S, 4, 3) * 0.3 + 0.45; const crack = Math.abs(tnoise(x, y, S, 2, 2, 11) - 0.5) < 0.015 ? 0.5 : 1; return mul(hex(0x47474a), n * crack); }),
  dirt: () => pixels(S, S, (x, y) => mul(mix(hex(0x5e4a33), hex(0x7a6446), tnoise(x, y, S, 3, 4)), 0.8 + grain(x, y) * 0.3)),
  mud: () => pixels(S, S, (x, y) => mul(mix(hex(0x3e3224), hex(0x58462e), tnoise(x, y, S, 4, 4, 3)), 0.8 + grain(x, y) * 0.25)),
  grass: () => pixels(S, S, (x, y) => { const n = tnoise(x, y, S, 3, 4); const blade = grain(x, y) > 0.7 ? 1.18 : 1; return mul(mix(hex(0x3c5426), hex(0x5d7432), n), (0.8 + grain(x, y, 4) * 0.2) * blade); }),
  forest_floor: () => pixels(S, S, (x, y) => { const n = tnoise(x, y, S, 3, 4); const needle = grain(x, y) > 0.82 ? hex(0x6a4a26) : null; const base = mix(hex(0x3a4322), hex(0x52482c), n); return mul(needle || base, 0.78 + grain(x, y, 5) * 0.25); }),
  sand: () => pixels(S, S, (x, y) => mul(mix(hex(0xb8a27a), hex(0xd2bf94), tnoise(x, y, S, 3, 3)), 0.88 + grain(x, y) * 0.14)),
  rock: () => pixels(S, S, (x, y) => mul(mix(hex(0x6a6862), hex(0x8e8a80), tnoise(x, y, S, 3, 4, 2)), 0.75 + grain(x, y) * 0.3)),
  bark: () => pixels(S, S, (x, y) => { const v = Math.sin(x * 0.9 + tnoise(x, y, S, 2, 2) * 8) * 0.15; return mul(hex(0x4e3a28), 0.75 + v + grain(x, y) * 0.15); }),
  birch: () => pixels(S, S, (x, y) => { const mark = (tnoise(x, y, S, 3, 2, 4) > 0.62 && (y % 9) < 2) ? 0.25 : 1; return mul(hex(0xd8d4c8), (0.85 + grain(x, y) * 0.12) * mark); }),
  leaves: () => pixels(S, S, (x, y) => { const n = tnoise(x, y, S, 5, 3); return mul(mix(hex(0x2a4a1e), hex(0x4a6a28), n), 0.75 + grain(x, y) * 0.35); }),
  pine: () => pixels(S, S, (x, y) => mul(mix(hex(0x1f3a24), hex(0x2f5230), tnoise(x, y, S, 4, 3, 6)), 0.72 + grain(x, y) * 0.35)),
  water: () => pixels(S, S, (x, y) => { const n = tnoise(x, y, S, 3, 3, 8); return mul(mix(hex(0x1f3a44), hex(0x3a6470), n), 0.85 + grain(x, y) * 0.1 + (Math.abs(n - 0.5) < 0.02 ? 0.4 : 0)); }),
  sea: () => pixels(S, S, (x, y) => { const n = tnoise(x, y, S, 2.5, 3, 12); return mul(mix(hex(0x1b3048), hex(0x2f5a6e), n), 0.85 + grain(x, y) * 0.1 + (Math.abs(n - 0.55) < 0.02 ? 0.5 : 0)); }),
  brick: () => pixels(S, S, (x, y) => { const row = Math.floor(y / 8); const off = (row % 2) * 8; const mortar = (y % 8 === 0 || (x + off) % 16 === 0); const bc = mix(hex(0x8a4030), hex(0x6a3024), hash2(Math.floor((x + off) / 16), row)); return mortar ? mul(hex(0x8f8a7a), 0.8 + grain(x, y) * 0.15) : mul(bc, 0.82 + grain(x, y) * 0.2); }),
  brick_white: () => pixels(S, S, (x, y) => { const row = Math.floor(y / 8); const off = (row % 2) * 8; const mortar = (y % 8 === 0 || (x + off) % 16 === 0); return mortar ? mul(hex(0x7a7568), 0.9) : mul(mix(hex(0xc8c0ae), hex(0xa89f8c), hash2(Math.floor((x + off) / 16), row)), 0.85 + grain(x, y) * 0.15); }),
  metal: () => pixels(S, S, (x, y) => { const n = tnoise(x, y, S, 3, 3, 4); const rivet = ((x % 32) - 3) ** 2 + ((y % 32) - 3) ** 2 < 3 ? 1.3 : 1; return mul(hex(0x7d828a), (0.8 + n * 0.2 + grain(x, y) * 0.08) * rivet); }),
  metal_dark: () => pixels(S, S, (x, y) => mul(hex(0x4a4e54), 0.8 + tnoise(x, y, S, 3, 3) * 0.25 + grain(x, y) * 0.1)),
  rust: () => pixels(S, S, (x, y) => { const n = tnoise(x, y, S, 3, 4, 7); return mul(mix(hex(0x6a3a22), hex(0x9a5a2a), n), 0.75 + grain(x, y) * 0.3); }),
  corrugated: () => pixels(S, S, (x, y) => { const w = 0.75 + Math.sin(x / 64 * Math.PI * 16) * 0.2; const r = tnoise(x, y, S, 3, 3, 9); return mul(mix(hex(0x7a8288), hex(0x8a5230), Math.max(0, r - 0.5) * 2), w + grain(x, y) * 0.08); }),
  container_red: () => pixels(S, S, (x, y) => mul(hex(0x8e2e24), (0.75 + Math.sin(x / 64 * Math.PI * 12) * 0.18) * (0.85 + tnoise(x, y, S, 3, 3, 3) * 0.25))),
  container_blue: () => pixels(S, S, (x, y) => mul(hex(0x2a4e7a), (0.75 + Math.sin(x / 64 * Math.PI * 12) * 0.18) * (0.85 + tnoise(x, y, S, 3, 3, 4) * 0.25))),
  container_green: () => pixels(S, S, (x, y) => mul(hex(0x3a6a3e), (0.75 + Math.sin(x / 64 * Math.PI * 12) * 0.18) * (0.85 + tnoise(x, y, S, 3, 3, 5) * 0.25))),
  container_orange: () => pixels(S, S, (x, y) => mul(hex(0xb8642a), (0.75 + Math.sin(x / 64 * Math.PI * 12) * 0.18) * (0.85 + tnoise(x, y, S, 3, 3, 6) * 0.25))),
  tent_canvas: () => pixels(64,64,(x,y)=>{
    const seam = x%21, edge=Math.min(y,63-y);
    const fold = Math.sin(x*.52+y*.17)+Math.sin(x*.75-y*.24);
    let k=.89+.044*grain(x,y)+.035*((x+y)%2)+.052*fold;
    if(seam===0 || edge===1) k*=.54;
    else if(seam===1 || edge===2) k*=1.13;
    if(y>54) k*=.64;
    if((x===3||x===60)&&y%3!==0) k*=.55;
    if(y>=50 && y<55 && (x%19===3 || x%19===4)) k=.26;
    return mul([255,255,255],k);
  }),
  fabric: () => pixels(S, S, (x, y) => mul(hex(0x8a8070), 0.78 + ((x + y) % 2) * 0.08 + grain(x, y) * 0.18)),
  fabric_blue: () => pixels(S, S, (x, y) => mul(hex(0x3e5070), 0.78 + ((x ^ y) & 1) * 0.08 + grain(x, y) * 0.18)),
  cardboard: () => pixels(S, S, (x, y) => mul(hex(0xa07a4a), 0.85 + Math.sin(y * 1.6) * 0.05 + grain(x, y) * 0.12 + ((y > 28 && y < 34) ? -0.15 : 0))),
  crate: () => pixels(S, S, (x, y) => { const edge = (x < 5 || x > 58 || y < 5 || y > 58); const diag = Math.abs(x - y) < 4 && !edge; const plank = y % 13 === 0; const b = edge || diag ? hex(0x7a5530) : hex(0x9a7040); return mul(b, (plank ? 0.65 : 1) * (0.82 + grain(x, y) * 0.2)); }),
  military: () => pixels(S, S, (x, y) => mul(hex(0x4e5a36), 0.78 + tnoise(x, y, S, 3, 3, 2) * 0.25 + grain(x, y) * 0.1)),
  marble: () => pixels(S, S, (x, y) => { const v = Math.abs(Math.sin((x + tnoise(x, y, S, 2, 4) * 40) * 0.12)); const g = (x % 32 === 0 || y % 32 === 0) ? 0.7 : 1; return mul(mix(hex(0xe0dcd2), hex(0xa8a498), Math.pow(1 - v, 6)), g * (0.92 + grain(x, y) * 0.06)); }),
  glass: () => pixels(S, S, (x, y) => { const s = ((x + y) % 24 < 2) ? 1.4 : 1; return [120 * s, 160 * s, 170 * s, 150]; }),
  rubble: () => pixels(S, S, (x, y) => mul(mix(hex(0x5e5a54), hex(0x8a847a), tnoise(x, y, S, 5, 4, 13)), 0.7 + grain(x, y) * 0.4)),
  ballast: () => pixels(S, S, (x, y) => { const c = Math.floor(hash2(x >> 1, y >> 1) * 4); const base = [hex(0x5a554c), hex(0x6e685c), hex(0x4a463e), hex(0x7a7264)][c]; return mul(base, 0.75 + grain(x, y) * 0.35); }),
  train_body: () => pixels(S, S, (x, y) => { const stripe = y > 40 && y < 46 ? hex(0xd8d0c0) : y > 47 && y < 50 ? hex(0x2a4a8a) : hex(0x5a7a9a); return mul(stripe, 0.8 + grain(x, y) * 0.1 + tnoise(x, y, S, 3, 2, 4) * 0.15); }),
  rail: () => pixels(S, S, (x, y) => { const sleeper = (y % 16 < 6); const rail = (x > 14 && x < 18) || (x > 46 && x < 50); if (rail) return mul(hex(0x8a8a8a), 0.9 + grain(x, y) * 0.1); if (sleeper) return mul(hex(0x4a3a2a), 0.8 + grain(x, y) * 0.2); return mul(hex(0x55524c), 0.6 + grain(x, y) * 0.5); }),
  road: () => pixels(S, S, (x, y) => { const n = grain(x, y) * 0.35 + tnoise(x, y, S, 4, 3) * 0.3 + 0.45; const line = (x > 30 && x < 34 && (y % 32) < 18); return line ? mul(hex(0xd8d0a0), 0.85 + grain(x, y) * 0.1) : mul(hex(0x45464a), n); }),
  hazard: () => pixels(S, S, (x, y) => ((x + y) % 16 < 8 ? mul(hex(0xd8b028), 0.9 + grain(x, y) * 0.1) : mul(hex(0x222222), 0.9 + grain(x, y) * 0.1))),
  screen: () => pixels(S, S, (x, y) => { const line = y % 3 === 0 ? 0.6 : 1; const txt = (x > 6 && x < 58 && y % 9 > 2 && y % 9 < 6 && hash2(x >> 2, y >> 3) > 0.35); return txt ? [80 * line, 230 * line, 120 * line] : [12, 30 * line, 18]; }),
  books: () => pixels(S, S, (x, y) => { const sh = y % 16; if (sh > 13) return mul(hex(0x5a3a22), 0.9); const b = Math.floor(x / (3 + Math.floor(hash2(x >> 3, y >> 4) * 3))); const c = [hex(0x7a2a24), hex(0x2a4a6a), hex(0x3a5a2a), hex(0x8a6a2a), hex(0x4a2a5a), hex(0x8a8070)][Math.floor(hash2(b, y >> 4) * 6)]; return mul(c, (sh < 2 && hash2(b, 9) > 0.5 ? 0.3 : 0.8) + grain(x, y) * 0.15); }),
  shelf_goods: () => pixels(S, S, (x, y) => { const sh = y % 16; if (sh > 12) return mul(hex(0xa0a4a8), 0.9); const b = Math.floor(x / 6); const c = [hex(0xc83a2a), hex(0x2a6ac8), hex(0xe8c83a), hex(0x3aa84a), hex(0xe8e8e0), hex(0xc86a2a)][Math.floor(hash2(b, y >> 4) * 6)]; return mul(c, 0.7 + grain(x, y) * 0.2 + (x % 6 === 0 ? -0.3 : 0)); }),
  sign_metro: () => { const [c, g] = canvas(64, 64); g.fillStyle = '#c8302a'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#fff'; g.font = `bold 40px ${JP_FONT}`; g.textAlign = 'center'; g.fillText('駅', 32, 47); return c; },
  skin: () => pixels(S, S, (x, y) => mul(hex(0xc49a7a), 0.9 + grain(x, y) * 0.1)),
  skin_zombie: () => pixels(S, S, (x, y) => mul(mix(hex(0x7a8a62), hex(0x5a4a3a), tnoise(x, y, S, 3, 3, 2)), 0.85 + grain(x, y) * 0.2)),
  camo: () => pixels(S, S, (x, y) => { const n = tnoise(x, y, S, 2.5, 3, 21); return mul(n < 0.42 ? hex(0x3a4228) : n < 0.55 ? hex(0x5a5a38) : hex(0x6a5a3e), 0.85 + grain(x, y) * 0.15); }),
  tracksuit: () => pixels(S, S, (x, y) => { const s = (x % 32 > 26 && x % 32 < 30) ? hex(0xe8e8e8) : hex(0x2a3a8a); return mul(s, 0.82 + grain(x, y) * 0.15); }),
  hivis: () => pixels(S, S, (x, y) => { const s = (y % 32 > 18 && y % 32 < 23) ? hex(0xd8d8d0) : hex(0xd8701a); return mul(s, 0.85 + grain(x, y) * 0.15); }),
  // ---- кибер 2050-го: чёрное с золотом, соты, янтарные экраны (тайлятся: 64×56 — 4 ряда сот)
  hex_gold: () => pixels(64, 56, (x, y) => { const [d, id] = hexCell(x, y); const lit = hash2(id, 3) > 0.86; if (d > 6.6) return mul(hex(0xd89a2a), 0.8 + grain(x, y) * 0.2); return lit ? mul(hex(0x6a4a14), 0.8 + (7 - d) * 0.05) : mul(hex(0x101012), 0.85 + grain(x, y) * 0.25); }),
  hex_panel: () => pixels(64, 56, (x, y) => { const [d, id] = hexCell(x, y); if (d > 7.1) return [14, 14, 16]; const sh = 0.82 + hash2(id, 7) * 0.22, rim = d > 6.2 ? 1.25 : 1; const slit = hash2(id, 9) > 0.9 && Math.abs(y % 14 - 7) < 1 && d < 4.5; return slit ? mul(hex(0xe8a830), 1) : mul(hex(0x2a2b30), sh * rim * (0.9 + grain(x, y) * 0.12)); }),
  carbon: () => pixels(S, S, (x, y) => { const w = (((x >> 2) + (y >> 2)) & 1) ? (x % 4) / 4 : (y % 4) / 4; return mul(hex(0x26272c), 0.7 + w * 0.35 + grain(x, y) * 0.06); }),
  screen_amber: () => { const [c, g] = canvas(64, 64); g.fillStyle = '#0a0703'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#e8a030'; g.fillRect(3, 3, 58, 7); g.fillStyle = '#0a0703'; g.font = 'bold 6px monospace'; g.fillText('SYS//ACCESS', 5, 9);
    g.fillStyle = '#c88a28'; for (let i = 0; i < 6; i++) g.fillRect(5, 15 + i * 6, 12 + Math.floor(hash2(i, 4) * 26), 2);
    for (let i = 0; i < 5; i++) { const h = 4 + Math.floor(hash2(i, 8) * 14); g.fillRect(44 + i * 3, 50 - h, 2, h); }
    g.strokeStyle = '#e8a030'; g.lineWidth = 1; g.strokeRect(41.5, 30.5, 18, 21); g.fillRect(3, 56, 30, 2); g.fillStyle = '#ffd070'; g.fillRect(3, 56, 12, 2);
    g.fillStyle = 'rgba(0,0,0,.35)'; for (let y = 0; y < 64; y += 2) g.fillRect(0, y, 64, 1); return c; },
  screen_cyan: () => { const [c, g] = canvas(64, 64); g.fillStyle = '#020a0e'; g.fillRect(0, 0, 64, 64); g.strokeStyle = '#3ad8f0'; g.lineWidth = 1;
    for (const r of [8, 16, 24]) { g.beginPath(); g.arc(32, 32, r, 0, 7); g.stroke(); } g.beginPath(); g.moveTo(32, 4); g.lineTo(32, 60); g.moveTo(4, 32); g.lineTo(60, 32); g.stroke();
    g.fillStyle = '#7af8ff'; g.beginPath(); g.moveTo(32, 32); g.arc(32, 32, 24, -0.9, -0.3); g.closePath(); g.globalAlpha = 0.45; g.fill(); g.globalAlpha = 1;
    for (let i = 0; i < 6; i++) g.fillRect(10 + Math.floor(hash2(i, 2) * 44), 10 + Math.floor(hash2(i, 5) * 44), 2, 2); g.fillStyle = '#ff5a3a'; g.fillRect(44, 18, 3, 3);
    g.fillStyle = 'rgba(0,0,0,.35)'; for (let y = 0; y < 64; y += 2) g.fillRect(0, y, 64, 1); return c; },
  keypad: () => { const [c, g] = canvas(64, 64); g.fillStyle = '#121214'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#2a1a06'; g.fillRect(6, 4, 52, 11); g.fillStyle = '#ffb030'; g.font = 'bold 8px monospace'; g.fillText('* * * *', 11, 12);
    g.font = 'bold 9px monospace'; g.textAlign = 'center'; const K = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];
    K.forEach((k, i) => { const x = 8 + (i % 3) * 17, y = 19 + Math.floor(i / 3) * 11; g.fillStyle = '#2c2d32'; g.fillRect(x, y, 14, 9); g.fillStyle = '#e8a030'; g.fillText(k, x + 7, y + 8); }); return c; },
  ad_cyber: () => { const [c, g] = canvas(64, 128); const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#05060c'); gr.addColorStop(1, '#1a1006'); g.fillStyle = gr; g.fillRect(0, 0, 64, 128);
    g.strokeStyle = '#f0b040'; g.lineWidth = 2; g.beginPath(); g.moveTo(32, 18); g.lineTo(52, 54); g.lineTo(12, 54); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(32, 30); g.lineTo(42, 48); g.lineTo(22, 48); g.closePath(); g.fillStyle = '#f0b040'; g.fill();
    g.fillStyle = '#ffd890'; g.font = `bold 11px ${JP_FONT}`; g.textAlign = 'center'; g.fillText('ヘリオス', 32, 74); g.font = `bold 7px ${JP_FONT}`; g.fillStyle = '#c8a060'; g.fillText('新しい体', 32, 86); g.fillText('新しい人生', 32, 95);
    g.fillStyle = '#3ad8f0'; g.font = 'bold 8px sans-serif'; g.fillText('人体強化', 32, 112); g.fillStyle = 'rgba(0,0,0,.3)'; for (let y = 0; y < 128; y += 2) g.fillRect(0, y, 64, 1); return c; },
  // «высокие» текстуры (TALL): одна картинка на 5 м стены от пола, вверх не повторяется
  wall_paint_green: () => paintWall(0x3f7a55),
  wall_paint_red: () => paintWall(0x8a3028),
  tiles_metro: () => pixels(S, S, (x, y) => metroTile(x, y)),
  tiles_metro_green: () => pixels(64, 160, (x, y) => metroTile(x, y, 160 - y >= 38 && 160 - y < 47 ? 0x2f9a5a : 0)),
  tiles_metro_red: () => pixels(64, 160, (x, y) => metroTile(x, y, 160 - y >= 38 && 160 - y < 47 ? 0xc8382a : 0)),
  // ступень эскалатора: снизу картинки (v 0..0,62) — проступь, рифлёный алюминий с жёлтой кромкой; сверху — тёмный подступенок
  esc_steps: () => pixels(64, 64, (x, y) => {
    const n = grain(x, y) * 0.08;
    if (y < 24) return mul(hex(0x55595e), (x % 4 === 0 ? 0.7 : 1) * (0.92 + n));
    if (y < 27 || y > 60 || x < 3 || x > 60) return mul(hex(0xe0b820), 0.92 + n);
    return mul(hex(0xa2a6aa), (x % 4 === 0 ? 0.62 : x % 4 === 1 ? 1.08 : 1) * (0.92 + n));
  }),
  white: () => pixels(8, 8, () => [255, 255, 255]),
  noise: () => pixels(S, S, (x, y) => { const v = 150 + grain(x, y) * 105; return [v, v, v]; }),
};

// высокие: 64×160 px на 5 м по вертикали (те же 32 px/м), выше — край картинки (побелка)
const TALL = new Set(['wall_paint_green', 'wall_paint_red', 'tiles_metro_green', 'tiles_metro_red']);
// готовая текстура под своим ключом (атласы картинок — atlas.js)
export function registerTex(key, t) { cache.set(key, t); }
export function tex(key) {
  if (!cache.has(key)) {
    const g = GEN[key] || GEN.noise;
    const t = toTex(key?.startsWith('yard_') ? yardPanel(key) : g());
    if (TALL.has(key)) { t.wrapT = THREE.ClampToEdgeWrapping; t.repeat.set(1, 0.4); }
    cache.set(key, t);
  }
  return cache.get(key);
}
export const TEX_KEYS = Object.keys(GEN);

// мягкий кружок для частиц/теней
export function blobTex() {
  if (cache.has('__blob')) return cache.get('__blob');
  const c = pixels(16, 16, (x, y) => { const d = Math.hypot(x - 7.5, y - 7.5) / 8; const a = d < 1 ? Math.round((1 - d) * 4) / 4 * 255 : 0; return [255, 255, 255, a]; });
  const t = toTex(c, false); cache.set('__blob', t); return t;
}
export function sparkTex() {
  if (cache.has('__spark')) return cache.get('__spark');
  const c = pixels(8, 8, (x, y) => { const d = Math.hypot(x - 3.5, y - 3.5) / 4; return [255, 255, 255, d < 0.6 ? 255 : d < 1 ? 120 : 0]; });
  const t = toTex(c, false); cache.set('__spark', t); return t;
}
// табличка с текстом (вывески, надписи на выходах)
export function labelTex(text, opts = {}) {
  // надписи в декорациях — по-японски (jp.js); шрифт с японскими знаками, если свой не задан
  text = jp(text);
  if (!opts.font && hasCJK(text)) opts = { ...opts, font: JP_FONT };
  const k = '__lbl' + text + JSON.stringify(opts);
  if (cache.has(k)) return cache.get(k);
  const w = opts.w || 128, h = opts.h || 32;
  const [c, g] = canvas(w, h);
  if (!opts.clear && !opts.paint) {   // без таблички: буквы прямо на стене
    g.fillStyle = opts.bg || '#1c2a3a'; g.fillRect(0, 0, w, h);
    g.strokeStyle = opts.border || '#d8d0b0'; g.lineWidth = 2; g.strokeRect(2, 2, w - 4, h - 4);
  }
  g.fillStyle = opts.fg || '#e8e0c0'; g.font = `bold ${opts.size || 14}px ${opts.font || 'monospace'}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (opts.vertical) {
    // вертикальная вывеска: знаки столбиком (японские 縦看板)
    const ch = [...text], step = Math.min(opts.size || 14, (h - 8) / ch.length);
    g.font = `bold ${Math.floor(step * 0.92)}px ${opts.font || 'monospace'}`;
    ch.forEach((c, i) => g.fillText(c, w / 2, (h - step * ch.length) / 2 + step * (i + 0.5) + 1));
  } else g.fillText(text, w / 2, h / 2 + 1);
  const t = toTex(c, false); cache.set(k, t); return t;
}
// граффити/надписи на стенах — из старой игры приём «одна надпись на комнату»
export function graffitiTex(text, color = '#c8302a') {
  text = jp(text);
  const k = '__graf' + text + color;
  if (cache.has(k)) return cache.get(k);
  const [c, g] = canvas(256, 64);
  g.clearRect(0, 0, 256, 64);
  g.fillStyle = color; g.font = `bold 26px ${hasCJK(text) ? JP_FONT : 'monospace'}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.save(); g.translate(128, 32); g.rotate(-0.04); g.fillText(text, 0, 0); g.restore();
  // потёки
  const im = g.getImageData(0, 0, 256, 64);
  for (let x = 0; x < 256; x++) for (let y = 62; y > 20; y--) {
    const i = (y * 256 + x) * 4;
    if (im.data[i + 3] > 200 && hash2(x, 3) > 0.93) { for (let d = 1; d < 14 && y + d < 64; d++) { const j = ((y + d) * 256 + x) * 4; im.data[j] = im.data[i]; im.data[j + 1] = im.data[i + 1]; im.data[j + 2] = im.data[i + 2]; im.data[j + 3] = 230 - d * 14; } break; }
  }
  g.putImageData(im, 0, 0);
  const t = toTex(c, false); cache.set(k, t); return t;
}
