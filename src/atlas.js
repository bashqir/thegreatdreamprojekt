// Атласы картинок автора (FF/misc, нарезаны src/atlascut.js): постеры, этикетки, таблички станций и экраны метро.
// assets/atlas/<имя>.webp + .json; в материалах — текстура 'atlas_<имя>' (mat('atlas_labels') и т.п.).
import * as THREE from 'three';
import { registerTex } from './textures.js';

export const ATLAS = {};
const NAMES = ['drain', 'pump04', 'posters1', 'posters2', 'labels', 'metro_signs', 'metro_screens', 'ads', 'makoto'];
const FILES = { drain: 'assets/atlas/drain',  pump04: 'assets/atlas/pump04', makoto: 'assets/atlas/makoto', ads: 'assets/atlas/ads', posters1: 'assets/atlas/posters1', posters2: 'assets/atlas/posters2', labels: 'assets/atlas/labels', metro_signs: 'assets/atlas/metro_signs', metro_screens: 'assets/atlas/metro_screens' };
const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

export async function loadAtlases() {
  await Promise.all(NAMES.map(async (n) => {
    try {
      const [j, im] = await Promise.all([fetch(FILES[n] + '.json').then((r) => r.json()), loadImg(FILES[n] + '.webp')]);
      const t = new THREE.Texture(im);
      t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
      ATLAS[n] = { ...j, tex: t, img: im }; registerTex('atlas_' + n, t);
      if (n === 'labels') ATLAS[n].tint = tints(im, j.rects);
    } catch (e) { console.warn('atlas', n, e); }
  }));
}
// цвет напитка по этикетке: средний насыщенный цвет лицевой части (без белого фона и чёрного текста), стекло темнее.
// Бутылка автора (props.js bottleAt) красится им целиком — у каждого напитка своё стекло
function tints(im, rects) {
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, im.width, im.height).data;
  return rects.map(([x, y, w, h]) => {
    let r = 0, gg = 0, b = 0, n = 0;
    for (let yy = y + 2; yy < y + h - 2; yy++) for (let xx = x + 2; xx < x + w * 0.6; xx++) {
      const i = (yy * im.width + xx) * 4, R = d[i], G = d[i + 1], B = d[i + 2], mx = Math.max(R, G, B), mn = Math.min(R, G, B);
      if (mx < 50 || mn > 205 || mx - mn < 40) continue; r += R; gg += G; b += B; n++;
    }
    if (!n) return 0x8aa0a8;
    const k = 0.62 / n; return (Math.round(r * k) << 16) | (Math.round(gg * k) << 8) | Math.round(b * k);
  });
}
export const labelTint = (i) => (ATLAS.labels && ATLAS.labels.tint && i != null ? ATLAS.labels.tint[i] ?? 0x8aa0a8 : 0x8aa0a8);
export const atlasN = (n) => (ATLAS[n] ? ATLAS[n].rects.length : 0);
// прямоугольник картинки i в UV (с отступом в полпикселя: ближайший пиксель не цепляет соседа)
export function atlasUV(n, i) {
  const A = ATLAS[n]; if (!A) return null;
  const [x, y, w, h] = A.rects[((i % A.rects.length) + A.rects.length) % A.rects.length];
  return { u0: (x + 0.5) / A.w, u1: (x + w - 0.5) / A.w, v0: 1 - (y + h - 0.5) / A.h, v1: 1 - (y + 0.5) / A.h, aspect: w / h, px: [w, h] };
}
// часть картинки: доли a0..a1 по ширине (этикетка: лицевая часть слева, бок с составом справа)
export const subUV = (r, a0, a1, b0 = 0, b1 = 1) => ({ ...r, u0: r.u0 + (r.u1 - r.u0) * a0, u1: r.u0 + (r.u1 - r.u0) * a1, v0: r.v0 + (r.v1 - r.v0) * b0, v1: r.v0 + (r.v1 - r.v0) * b1 });
// перевести UV геометрии (0..1) в прямоугольник атласа
export function mapUV(geo, r) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, r.u0 + uv.getX(i) * (r.u1 - r.u0), r.v0 + uv.getY(i) * (r.v1 - r.v0));
  return geo;
}

// --- что есть что (порядок картинок — как в листах автора, сверху вниз, слева направо)
// этикетки: форма упаковки
export const LABELS = {
  can: [0, 1, 2, 3, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 21, 22, 23, 24, 25, 26, 27, 68, 69, 76, 77, 78, 79, 88, 89, 90, 91, 94],
  bottle: [4, 5, 6, 7, 19, 72, 73, 74, 75, 80, 81, 82, 83, 84, 85, 86, 87, 92, 93, 95, 96],
  tin: [28, 29, 30, 31, 32, 33, 34, 35],
  box: [36, 37, 38, 39, 40, 41, 42, 43, 60, 61, 62, 63, 64, 65, 66, 67, 70, 71],
  cigs: [44, 45, 46, 47, 48, 49, 50, 51, 59],
  matches: [52, 53, 54, 55],
  gum: [56, 57, 58],
  // спиртное и пиво — для бара и клуба
  booze: [0, 1, 2, 3, 4, 5, 6, 7, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 96],
  liquor: [4, 5, 6, 7, 80, 81, 82, 83, 84, 85, 86, 87, 92, 93, 95, 96],
  beer: [0, 1, 2, 3, 76, 77, 78, 79, 88, 89, 90, 91, 94],
  // отдельные этикетки предметов
  belomor: 48, electro: 74,
};
// постеры: 18+ только в клубе и баре; реклама и пропаганда ДРЁМЫ — для улиц и метро
export const POSTERS = {
  adult: [['posters1', 28], ['posters1', 29], ['posters1', 30], ['posters1', 31]],
  isAdult: (a, i) => a === 'posters1' && i >= 28 && i <= 31,
};
// экраны метро
export const SCREENS = { ticket: 0, atm: 1, qr: 2, map: 3, board: 4, timetable: 5, alert: 6, platformDoor: 7, ad: 8, pay: 9, service: 10, cams: 11, guide: 12, lift: 13, gate: 14, icons: [15, 16, 17, 18, 19, 20, 21, 22] };

// ---------------------------------------------------------------- картинка предмета, выбранная вручную (редактор, поле pic)
// Плакаты — сквозной номер по двум листам: сначала posters1, потом posters2. ps — устойчивое зерно предмета комнаты автора
// (без pic картинка у него своя и не меняется от запуска к запуску); без зерна (генератор) — случайная
export const posterRef = (g) => { const n1 = atlasN('posters1'); return g < n1 ? ['posters1', g] : ['posters2', g - n1]; };
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const allPosters = () => range(0, atlasN('posters1') + atlasN('posters2') - 1);
// a — атлас ('posters' — оба листа плакатов), list — номера картинок, из которых выбирают
export const PIC_SETS = {
  makoto_shelf: () => ({ a: 'makoto', list: range(1, 8) }),
  makoto_poster: () => ({ a: 'makoto', list: range(9, 20) }),
  ads: () => ({ a:'ads', list:range(0,atlasN('ads')-1) }),
  can: () => ({ a: 'labels', list: LABELS.can }), bottle: () => ({ a: 'labels', list: LABELS.bottle }), liquor: () => ({ a: 'labels', list: LABELS.liquor }),
  beer: () => ({ a: 'labels', list: LABELS.beer }), tin: () => ({ a: 'labels', list: LABELS.tin }), box: () => ({ a: 'labels', list: LABELS.box }),
  cigs: () => ({ a: 'labels', list: LABELS.cigs }), matches: () => ({ a: 'labels', list: LABELS.matches }), gum: () => ({ a: 'labels', list: LABELS.gum }),
  labels: () => ({ a: 'labels', list: range(0, atlasN('labels') - 1) }),
  poster: () => ({ a: 'posters', list: allPosters().filter((g) => !POSTERS.isAdult(...posterRef(g))) }),
  poster_adult: () => ({ a: 'posters', list: allPosters().filter((g) => POSTERS.isAdult(...posterRef(g))) }),
  poster_any: () => ({ a: 'posters', list: allPosters() }),
  sign: () => ({ a: 'metro_signs', list: range(0, atlasN('metro_signs') - 1) }),
  screen: () => ({ a: 'metro_screens', list: range(0, 14) }), icon: () => ({ a: 'metro_screens', list: SCREENS.icons }), ticket: () => ({ a: 'metro_screens', list: [0, 1, 2] }),
};
export function picsOf(set) { const f = PIC_SETS[set]; return f ? f() : null; }
// какая картинка у предмета: своя (pic), иначе по зерну предмета, иначе случайная из набора
export function picOf(o, set, rnd = Math.random) {
  if (o && o.pic != null) return +o.pic;
  const S = picsOf(set); if (!S || !S.list.length) return null;
  if (o && o.ps != null) return S.list[Math.abs(Math.floor(o.ps)) % S.list.length];
  return S.list[Math.floor(rnd() * S.list.length)];
}
// прямоугольник картинки в своём атласе (для плакатов — с листом)
export function picRect(set, g) { const S = picsOf(set); if (!S || g == null) return null; if (S.a === 'posters') { const [a, i] = posterRef(g); return { a, r: atlasUV(a, i) }; } return { a: S.a, r: atlasUV(S.a, g) }; }
// устойчивое зерно предмета комнаты автора по его id в документе (it.u): картинка без pic не меняется от запуска к запуску
export const picSeed = (u) => { let h = 7; for (const c of String(u)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };

// The editor and both runtime paths must pick the same pair on every visit.
export function adPair(o={}) {
  const seed = o.ps ?? (o.u ? picSeed(o.u) : o.seed ?? picSeed([o.x,o.z,o.rot]));
  let first = o.pic != null ? +o.pic : Math.trunc(Math.abs(seed)) % 64;
  if (o.pic == null && o.pic2 != null && first === +o.pic2) first = (first+1)%64;
  const other = o.pic2 ?? ((first + 1 + picSeed('ad'+seed)%63)%64);
  return [+first,+other];
}
export function adFaces(o,vertical) {
  if (!ATLAS.ads) return [];
  const rects = adPair(o).map(n=>atlasUV('ads',n));
  const len=vertical ? 2.26 : 4;
  const ratios=rects.map(r=>vertical ? 1/r.aspect : r.aspect);
  const sizes=ratios.map(r=>(len-.018)*r/(ratios[0]+ratios[1]));
  return rects.map((r,i)=>{
    const g=mapUV(new THREE.PlaneGeometry(vertical?1.16:sizes[i],vertical?sizes[i]:2.3),r);
    const offset=(len-sizes[i])*.5*(i?1:-1);
    return g.translate(vertical?0:offset,vertical?-offset:0,0);
  });
}
