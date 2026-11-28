// Лес: поляны с кластерами деревьев и тропами, хутор, речка с мостом, лагерь, деревня, турбаза, кордон, кибитка.
// Всё по правилам .claude/skills/room-design: проходы резервируются первыми, постройки — префабы с полом,
// мебель и техника по сетке 0,5 м с поворотами по 90°, природа — кластерами.
import * as THREE from 'three';
import { mat } from './ps1.js';
import { frame, house, buildHouse, HOUSES, plot, lanes, place, forestClusters, LAYER, snap } from './prefabs.js';

const PI = Math.PI, HP = PI / 2;
const DV = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const doorSides = (B) => [0, 1, 2, 3].filter((s) => B.doors[s]);
const freeSides = (B) => [0, 1, 2, 3].filter((s) => !B.doors[s] && !B.secret.includes(s));
// поворот префаба так, чтобы его локальный юг (дверь, калитка) смотрел от стены s к центру
const rotFacingIn = (s) => [0, 270, 180, 90][s];
// тропы от дверей к центру
function trails(B, w = 1.6, tex = 'dirt') {
  for (const s of doorSides(B)) {
    const L = s % 2 ? B.hw : B.hd;
    const [x, z, ww, dd] = s === 0 ? [0, -L / 2, w, L] : s === 2 ? [0, L / 2, w, L] : s === 1 ? [L / 2, 0, L, w] : [-L / 2, 0, L, w];
    (B.floorPatches ||= []).push({ x, z, w: ww, d: dd, tex, y: LAYER.path });
  }
  if (doorSides(B).length) (B.floorPatches ||= []).push({ x: 0, z: 0, w: 3.2, d: 3.2, tex, y: LAYER.path + 0.0005 });
}

// ---------------------------------------------------------------- «герои» поляны
export function campsite(B, x, z, rot) {
  const F = frame(B, x, z, rot);
  F.put('campfire', 0, 0, 0);
  F.put('log', 0, -1.6, 0); F.put('log', 1.6, 0, 90); F.put('log', -1.6, 0, 90);
  F.put('tent', 0, -3.4, 0);
  F.put('crate_small', 2.2, -2.2, 0); F.put('bucket', 2.2, -1.5, 0);
  F.light(0, 0, { y: 1.2, col: 0xff9a40, i: 1.6, d: 8, flicker: 1 });
  F.npc(0, -1.0, 0, 'Sit'); F.npc(1.0, 0, -90, 'Sit');
}
export function tower(B, x, z, rot) {
  const F = frame(B, x, z, rot);
  const py = 2.6, top = py + 2.0;
  // четыре столба от земли до крыши, раскосы
  for (const a of [-1, 1]) for (const b of [-1, 1]) F.box(a * 1.0, top / 2, b * 1.0, 0.18, top, 0.18, 'wood_dark');
  for (const a of [-1, 1]) { const g = new THREE.BoxGeometry(0.08, 2.8, 0.08); g.rotateZ(0.62 * a); g.translate(0, 1.3, a * 1.0); F.geo(g, mat('wood_dark', 0xffffff)); }
  // площадка из досок с бортами по пояс, проём под лестницу
  F.box(0, py - 0.06, 0, 2.3, 0.12, 2.3, 'wood', 0xb09070, { noNav: true, noCol: true });
  F.box(0, py + 0.5, -1.08, 2.2, 0.9, 0.06, 'wood', 0x9a7a58, { noNav: true, noCol: true });
  for (const a of [-1, 1]) F.box(a * 1.08, py + 0.5, 0, 0.06, 0.9, 2.2, 'wood', 0x9a7a58, { noNav: true, noCol: true });
  F.box(-0.55, py + 0.5, 1.08, 1.1, 0.9, 0.06, 'wood', 0x9a7a58, { noNav: true, noCol: true });
  // крыша на столбах — двускатный навес
  for (const k of [-1, 1]) { const g = new THREE.BoxGeometry(2.7, 0.08, 1.55); g.rotateX(k * 0.42); g.translate(0, top + 0.3, k * 0.66); F.geo(g, mat('wood_dark', 0x8a7a6a)); }
  // лестница от земли до проёма в площадке
  const lx = 0.55;
  for (const a of [-1, 1]) { const g = new THREE.BoxGeometry(0.06, py + 0.9, 0.06); g.rotateX(-0.22); g.translate(lx + a * 0.3, (py + 0.9) / 2, 1.45); F.geo(g, mat('wood', 0xffffff)); }
  for (let y = 0.35; y < py; y += 0.36) F.box(lx, y, 1.45 + (y - (py + 0.9) / 2) * -0.22, 0.6, 0.05, 0.05, 'wood', 0xffffff, { noNav: true, noCol: true });
}
export function fallen(B, x, z, rot) {
  const F = frame(B, x, z, rot);
  F.put('log', 0, 0, 0); F.put('log', 0.6, 0.9, 20, { messy: true }); F.put('stump', -1.6, 0.3, 0); F.put('rock', 1.8, -0.6, 0, { s: 1.2 });
}
export function boulders(B, x, z, rot) {
  const F = frame(B, x, z, rot);
  F.put('rock', 0, 0, 0, { s: 1.6 }); F.put('rock', 2.0, 0.9, 40, { s: 1.0, messy: true }); F.put('rock', -1.9, 1.1, 110, { s: 0.75, messy: true }); F.put('bush', 0.4, -1.9, 0);
}
export function wreck(B, x, z, rot) {
  const F = frame(B, x, z, rot);
  F.put('car_burnt', 0, 0, 12, { messy: true }); F.put('tire', 1.6, 1.4, 0, { litter: true }); F.put('gas_can', -1.4, -1.6, 0);
}
const HEROES = { campsite: [7, 7], tower: [3.2, 3.2], fallen: [4.5, 3], boulders: [5.5, 5], wreck: [4.5, 5] };
function hero(B, list) {
  for (const name of list) {
    const [w, d] = HEROES[name];
    const p = place(B, w, d, { pad: 0.6, center: true, tries: 600 });
    if (!p) continue;
    B.mark(p.x, p.z, p.rot % 180 ? d : w, p.rot % 180 ? w : d, false);
    ({ campsite, tower, fallen, boulders, wreck })[name](B, p.x, p.z, p.rot);
    return name;
  }
  return null;
}
// укрытия по пояс у троп: брёвна и пни через 6–8 м
function trailCover(B, n = 3) {
  for (let i = 0; i < n; i++) {
    const p = place(B, 2.2, 0.5, { pad: 0.8, center: true, tries: 200 });
    if (p) B.put('log', p.x, p.z, p.rot * PI / 180, { force: true });
  }
}

// ---------------------------------------------------------------- кибитка торговца: настил, борта, тент, колёса со спицами
export function wagon(B, x, z, rot, t) {
  const F = frame(B, x, z, rot);
  const L = 4.2, Wd = 1.9, y = 0.9;
  const wood = mat('wood', 0xb08860), dark = mat('wood_dark', 0xffffff), canvas = mat('fabric', 0xd8c8a0, { side: 'double' });
  F.box(0, y - 0.06, 0, L, 0.12, Wd, 'wood', 0xb08860);                              // настил
  F.box(0, y + 0.28, -Wd / 2 + 0.04, L, 0.44, 0.08, 'wood_dark', 0xffffff, { noNav: true });   // задний борт
  for (const k of [-1, 1]) F.box(k * (L / 2 - 0.04), y + 0.28, 0, 0.08, 0.44, Wd, 'wood_dark', 0xffffff, { noNav: true });
  F.box(0, y + 0.1, Wd / 2 - 0.04, L, 0.2, 0.08, 'wood_dark', 0xffffff, { noNav: true, noCol: true });   // низкий передний борт
  F.box(0, y - 0.3, 0, L - 0.6, 0.18, 0.22, 'wood_dark', 0xffffff, { noNav: true, noCol: true });       // рама
  for (const ax of [-1.35, 1.35]) F.box(ax, 0.55, 0, 0.12, 0.12, Wd + 0.3, 'wood_dark', 0xffffff, { noNav: true, noCol: true });
  // колёса
  for (const ax of [-1.35, 1.35]) for (const k of [-1, 1]) {
    const zz = k * (Wd / 2 + 0.16);
    const rim = new THREE.TorusGeometry(0.5, 0.05, 5, 14); rim.translate(ax, 0.55, zz); F.geo(rim, dark);
    for (let i = 0; i < 6; i++) { const sp = new THREE.BoxGeometry(0.04, 0.96, 0.04); sp.rotateZ(i * PI / 6); sp.translate(ax, 0.55, zz); F.geo(sp, wood); }
    const hub = new THREE.CylinderGeometry(0.1, 0.1, 0.14, 8); hub.rotateX(HP); hub.translate(ax, 0.55, zz); F.geo(hub, dark);
  }
  // тент на дугах; спереди край подвёрнут — видно товар
  { const g = new THREE.CylinderGeometry(1.0, 1.0, L - 0.1, 12, 1, true, 0.55, PI - 0.55); g.rotateZ(HP); g.translate(0, y + 0.45, 0); F.geo(g, canvas); }
  for (const ax of [-1.9, -0.65, 0.65, 1.9]) { const g = new THREE.TorusGeometry(1.0, 0.035, 4, 12, PI); g.rotateY(HP); g.translate(ax, y + 0.45, 0); F.geo(g, dark); }
  { const g = new THREE.CylinderGeometry(0.12, 0.12, L - 0.2, 8); g.rotateZ(HP); g.translate(0, y + 1.1, 0.78); F.geo(g, canvas); }
  // товар внутри
  F.put('crate_small', -1.4, -0.3, 0, { y }); F.put('crate_small', -1.4, -0.3, 0, { y: y + 0.5 }); F.put('barrel', -0.5, -0.4, 0, { y, s: 0.8 });
  F.put(t === 'wshop' ? 'mil_crate' : 'crate', 0.6, -0.35, 0, { y }); F.put('bucket', 1.5, -0.4, 0, { y }); F.put('books', 1.5, 0.2, 0, { y });
  // оглобли и подножка
  for (const k of [-0.45, 0.45]) F.box(L / 2 + 1.2, 0.6, k, 2.4, 0.08, 0.08, 'wood_dark', 0xffffff, { noNav: true, noCol: true });
  F.box(0, 0.35, Wd / 2 + 0.3, 0.8, 0.06, 0.3, 'wood', 0xa08060, { noNav: true, noCol: true });
  // фонарь на дуге
  { const g = new THREE.BoxGeometry(0.16, 0.22, 0.16); g.translate(1.9, y + 1.2, 0.95); F.geo(g, mat(null, 0xffd080, { basic: true })); F.light(1.9, 1.0, { y: y + 1.1, col: 0xffb060, i: 1.8, d: 8, flicker: 1 }); }
  F.mark(0, 0, L + 0.4, Wd + 0.8, true);
}

export function registerForest({ add, road, guards, clutter }) {
  // ------------------------------------------------------------ поляна: тропы, один «герой», деревья группами, укрытия у троп
  add('forest', ['normal', 'boss', 'start', 'arena', 'champion', 'mutator', 'duel', 'switches', 'timedfight', 'trap'], function clearing(B) {
    B.floorTex = B.pick(['forest_floor', 'grass']);
    lanes(B); trails(B);
    const boss = B.type === 'boss';
    if (boss) B.rect(0, 0, 10, 10, (k) => { if (!B.occ[k]) B.occ[k] = 2; });
    hero(B, B.type === 'start' ? ['campsite', 'fallen'] : boss ? ['boulders', 'fallen'] : [B.pick(['campsite', 'tower', 'fallen', 'boulders', 'wreck']), 'fallen', 'boulders']);
    trailCover(B, boss ? 4 : 3);
    forestClusters(B, { clusters: Math.round(B.w * B.d / (boss ? 110 : 75)) });
    clutter(B, 'forest', 3); guards(B, 3);
  });
  // ------------------------------------------------------------ хутор: участок у глухой стены, калиткой к центру
  add('forest', ['normal', 'start', 'treasure', 'quiet', 'mini', 'sacrifice', 'secret', 'vault'], function izba(B) {
    B.floorTex = 'grass';
    lanes(B); trails(B);
    const s = freeSides(B)[0];
    const along = s === undefined ? true : s % 2 === 0, len = along ? B.w : B.d, half = along ? B.hd : B.hw;
    const pd = Math.min(16, half - 2.4), pw = Math.min(16, len - 3);
    if (s !== undefined && pd >= 10 && pw >= 12 && half - pd - 0.5 >= 2.2) {
      const off = half - 0.5 - pd / 2;
      plot(B, DV[s][0] * off, DV[s][1] * off, rotFacingIn(s), pw, pd, { house: B.pick(['izba', 'izba', 'hunter', 'forester']) });
    } else {
      // тесно: расстановщик ищет свободный угол или край под самый большой дом, дверью к центру;
      // в прямоугольник входит и место перед дверью, чтобы ступенька не упиралась в дерево
      for (const type of B.chance(0.5) ? ['izba', 'forester', 'hut', 'banya', 'saray'] : ['forester', 'hut', 'izba', 'banya', 'saray']) {
        const S = HOUSES[type](B), front = 1.4;
        const p = place(B, S.w + 0.3, S.d + front, { wall: true, face: true, pad: 0.15, tries: 900 });
        if (!p) continue;
        const [cx, cz] = frame(B, p.x, p.z, p.rot).pt(0, -front / 2);
        house(B, cx, cz, p.rot, S);
        break;
      }
      const p = place(B, 2, 0.9, { pad: 0.4, wall: true }); if (p) B.put('woodpile', p.x, p.z, p.rot * PI / 180, { force: true });
    }
    forestClusters(B, { clusters: Math.round(B.w * B.d / 70), min: 2, max: 5 });
    clutter(B, 'forest', 2); guards(B, 2);
  });
  // ------------------------------------------------------------ речка: русло в стороне от центра, мост на тропе, мостки рыбака
  add('forest', ['normal', 'arena', 'champion', 'timedfight', 'duel'], function river(B) {
    B.floorTex = 'grass';
    const horiz = B.doors[0] || B.doors[2] ? true : B.doors[1] || B.doors[3] ? false : B.chance(0.5);
    const off = (horiz ? B.hd : B.hw) * (B.chance(0.5) ? 0.38 : -0.38), rw = 3.4;
    if (horiz) { B.water_(0, off, B.w + 30, rw); B.mark(0, off, B.w, rw + 0.6, false); } else { B.water_(off, 0, rw, B.d + 30); B.mark(off, 0, rw + 0.6, B.d, false); }
    B.slowWater = { horiz, half: rw / 2 };
    lanes(B); trails(B);
    B.emit('water', horiz ? 0 : off, 0.2, horiz ? off : 0);
    // мост там, где тропа пересекает русло
    { const F = frame(B, horiz ? 0 : off, horiz ? off : 0, horiz ? 0 : 90); const Lb = rw + 2.4;
      F.box(0, 0.14, 0, 2.6, 0.28, Lb, 'wood', 0xa88a68, { noNav: true });
      for (const k of [-1, 1]) { F.box(k * 1.25, 0.85, 0, 0.08, 0.08, Lb, 'wood_dark', 0xffffff, { noNav: true }); for (let t = -Lb / 2; t <= Lb / 2 + 0.01; t += Lb / 3) F.box(k * 1.25, 0.5, t, 0.1, 0.75, 0.1, 'wood_dark', 0xffffff, { noNav: true, noCol: true }); } }
    // мостки рыбака и стоянка на берегу
    { const u = (horiz ? B.hw : B.hd) * (B.chance(0.5) ? 0.55 : -0.55), side = off > 0 ? -1 : 1;
      const F = frame(B, horiz ? u : off + side * (rw / 2 + 0.2), horiz ? off + side * (rw / 2 + 0.2) : u, horiz ? (side < 0 ? 0 : 180) : (side < 0 ? 270 : 90));
      F.box(0, 0.12, -1.2, 1.4, 0.24, 3.0, 'wood', 0xa88a68, { noNav: true }); F.put('bucket', 0.3, -2.2, 0, { y: 0.24 }); F.put('crate_small', -0.3, -0.2, 0, { y: 0.24 });
      F.put('tent', 0, 3.2, 180); F.put('campfire', 2.2, 2.4, 0); F.light(2.2, 2.4, { y: 1, col: 0xff9a40, i: 1.4, d: 7, flicker: 1 }); }
    // камыш и камни по берегам
    for (let i = 0; i < Math.round((horiz ? B.w : B.d) / 3); i++) { const t = B.R(-(horiz ? B.hw : B.hd) + 1, (horiz ? B.hw : B.hd) - 1), sd = B.chance(0.5) ? 1 : -1, v = off + sd * (rw / 2 + B.R(0.5, 1.2)); horiz ? B.put(B.pick(['bush', 'bush', 'rock']), t, v, B.R(0, 6.28), { pad: 0.1, nature: true }) : B.put(B.pick(['bush', 'bush', 'rock']), v, t, B.R(0, 6.28), { pad: 0.1, nature: true }); }
    forestClusters(B, { clusters: Math.round(B.w * B.d / 85) });
    trailCover(B, 2); guards(B, 3);
  });
  // ------------------------------------------------------------ военный лагерь: палатки в ряд у глухой стены, костёр, ящики штабелем, вышка
  add('forest', ['normal', 'arena', 'champion', 'nest'], function camp(B) {
    B.floorTex = 'grass';
    lanes(B); trails(B, 2.2);
    const s = freeSides(B)[0] ?? 0, along = s % 2 === 0, len = along ? B.w : B.d, half = along ? B.hd : B.hw;
    const F = frame(B, DV[s][0] * (half - 2.2), DV[s][1] * (half - 2.2), rotFacingIn(s));
    const n = Math.max(2, Math.min(4, Math.floor((len - 4) / 3.2)));
    for (let i = 0; i < n; i++) F.put('tent', (i - (n - 1) / 2) * 3.2, 0, 0);
    F.patch(0, 2.6, len - 2, 3.2, 'dirt', LAYER.path + 0.001);
    const fp = place(B, 6, 6, { pad: 0.5, center: true }); if (fp) campsite(B, fp.x, fp.z, fp.rot);
    // ящики штабелем вдоль стены — ровно, укрытием
    const cp = place(B, 3.4, 0.7, { pad: 0.4, wall: true });
    if (cp) { const C = frame(B, cp.x, cp.z, cp.rot); for (let i = 0; i < 3; i++) C.put('mil_crate', (i - 1) * 1.12, 0, 0); C.put('mil_crate', -0.56, 0, 0, { y: 0.5 }); C.put('ammo_box', 0.6, 0, 0, { y: 0.5 }); }
    // мешки с песком у входов
    for (const ds of [0, 1, 2, 3]) if (B.doors[ds] && (ds % 2 ? B.hw : B.hd) > 8) { const L = ds % 2 ? B.hw : B.hd; const D = frame(B, DV[ds][0] * (L - 4.5), DV[ds][1] * (L - 4.5), rotFacingIn(ds)); D.put('sandbags', -2.2, 0, 0); D.put('sandbags', 2.2, 0, 0); }
    const tp = place(B, 3.2, 3.2, { pad: 0.6, wall: true }); if (tp) tower(B, tp.x, tp.z, tp.rot);
    forestClusters(B, { clusters: Math.round(B.w * B.d / 110), min: 2, max: 5 });
    clutter(B, 'mil', 4); guards(B, 3);
  });
  // ------------------------------------------------------------ лавка: кибитка торговца у глухой стены, костёр, телега
  add('forest', 'plan', function fair(B) {
    B.floorTex = 'grass';
    lanes(B); trails(B);
    const s = freeSides(B)[0] ?? 0, half = s % 2 ? B.hw : B.hd;
    const F = frame(B, DV[s][0] * (half - 2.6), DV[s][1] * (half - 2.6), rotFacingIn(s));
    F.patch(0, 1.5, 9, 6, 'dirt', LAYER.path + 0.001);
    wagon(B, ...F.pt(0, 0), F.rot, B.type === 'wshop' ? 'wshop' : 'shop');
    // прилавок из ящиков перед кибиткой, продавец между ними
    F.put('crate', -1.0, 2.6, 0); F.put('crate', 0.0, 2.6, 0); F.put('barrel', 1.0, 2.6, 0);
    F.put('crate_small', -1.0, 2.6, 0, { y: 0.8 });
    const [vx, vz] = F.pt(0, 1.75); B.vendor = { x: vx, z: vz, rot: F.th, kind: B.type === 'wshop' ? 'wshop' : 'shop' };
    F.label(B.type === 'wshop' ? 'СТВОЛЫ' : 'ТОРГОВЕЦ', -2.9, 1.9, 2.8, 0, { w: 160, h: 32, size: 14, pw: 1.6, ph: 0.34, bg: '#5a3a1c', border: '#2a1a0a', fg: '#f0d8a0' });
    F.box(-2.9, 0.9, 2.8, 0.1, 1.8, 0.1, 'wood_dark');
    F.put('cart_wood', 3.6, 3.0, 90); F.put('haystack', -3.8, 0.4, 0, { s: 0.8 });
    const cp = place(B, 6, 6, { pad: 0.4, center: true }); if (cp) campsite(B, cp.x, cp.z, cp.rot);
    forestClusters(B, { clusters: Math.round(B.w * B.d / 70), min: 2, max: 5 });
  });
  // ------------------------------------------------------------ деревня: просёлок, участки по обе стороны, столбы, колодец на перекрёстке
  add('forest', 'big', function village(B) {
    B.floorTex = 'grass';
    const zAx = B.doors[0] || B.doors[2] || !(B.doors[1] || B.doors[3]), xAx = B.doors[1] || B.doors[3];
    road(B, zAx ? 'z' : 'x', 0, 4.4, 'dirt', { ruts: true });
    if (zAx && xAx) road(B, zAx ? 'x' : 'z', 0, 3.6, 'dirt', { ruts: true });
    lanes(B, 4.4);
    const half = zAx ? B.hw : B.hd, long = zAx ? B.hd : B.hw;
    // участок: ширина — вдоль дороги, глубина — поперёк
    const depth = snap(Math.min(16, half - 3.6)), width = snap(Math.min(17, long - 2.8));
    for (const sv of [-1, 1]) for (const su of [-1, 1]) {
      const v = sv * (2.2 + 1.2 + depth / 2), u = su * (width / 2 + (xAx ? 2.4 : 0.8));
      if (Math.abs(v) + depth / 2 > half - 0.5 || Math.abs(u) + width / 2 > long - 0.5) continue;
      // калиткой к дороге
      const rot = zAx ? (sv > 0 ? 270 : 90) : (sv > 0 ? 180 : 0);
      const [x, z] = zAx ? [v, u] : [u, v];
      plot(B, x, z, rot, width, depth, { house: B.pick(['izba', 'izba', 'dacha', 'hunter']) });
    }
    // столбы вдоль дороги, колодец у перекрёстка, остановка, брошенный «бобик»
    for (let t = -long + 4; t < long - 2; t += 10) { if (Math.abs(t) < 4) continue; zAx ? B.put('lamp_post', 2.9, snap(t), -HP, { force: true }) : B.put('lamp_post', snap(t), 2.9, PI, { force: true }); }
    if (zAx && xAx) for (const [wx, wz] of [[3.2, 3.2], [-3.2, 3.2], [3.2, -3.2], [-3.2, -3.2]]) if (B.put('well', wx, wz, 0, { pad: 0.1 })) break;
    for (let t = -long + 4; t < long - 4; t += 2) { const ok = zAx ? B.put('bus_stop', -3.9, t, HP, { pad: 0.2 }) : B.put('bus_stop', t, -3.9, 0, { pad: 0.2 }); if (ok) break; }
    if (B.chance(0.7)) zAx ? B.put('car_burnt', 0.9, snap(B.R(-long * 0.5, long * 0.5)), 0.12, { force: true, messy: true }) : B.put('car_burnt', snap(B.R(-long * 0.5, long * 0.5)), 0.9, HP + 0.12, { force: true, messy: true });
    forestClusters(B, { clusters: Math.round(B.w * B.d / 160), min: 2, max: 4 });
    guards(B, 4);
  });
  // ------------------------------------------------------------ турбаза: домики кругом дверью к костру, столовая, баня у пруда, мостки, ворота
  add('forest', 'big', function turbaza(B) {
    B.floorTex = 'forest_floor';
    lanes(B, 3);
    (B.floorPatches ||= []).push({ x: 0, z: 0, w: 10, d: 10, tex: 'dirt', y: LAYER.path });
    campsite(B, 0, 1.5, 0);
    // пруд в свободной четверти
    const q = [[1, 1], [-1, 1], [1, -1], [-1, -1]][B.Ri(0, 3)];
    const pondX = q[0] * (B.hw - 8), pondZ = q[1] * (B.hd - 7);
    B.water_(pondX, pondZ, 12, 9); B.mark(pondX, pondZ, 12.6, 9.6, true);
    { const F = frame(B, pondX - q[0] * 5.2, pondZ, q[0] > 0 ? 270 : 90); F.box(0, 0.12, -1.8, 1.6, 0.24, 4, 'wood', 0xa88a68, { noNav: true }); }
    // столовая и баня — первыми, потом домики
    const lodge = place(B, 9.5, 7.5, { pad: 1.2, face: true, tries: 900 });
    if (lodge) buildHouse(B, 'dacha', lodge.x, lodge.z, lodge.rot);
    const bp = place(B, 5, 4.5, { pad: 1, area: [pondX - 10, pondZ - 9, pondX + 10, pondZ + 9], face: true, tries: 600 });
    if (bp) buildHouse(B, 'banya', bp.x, bp.z, bp.rot);
    for (let i = 0; i < 6; i++) { const p = place(B, 4.8, 5.4, { pad: 1, face: true, tries: 500 }); if (p) buildHouse(B, 'cabin', p.x, p.z, p.rot); }
    // ворота с вывеской у первой двери
    const ds = doorSides(B)[0];
    if (ds !== undefined) {
      const L = ds % 2 ? B.hw : B.hd, F = frame(B, DV[ds][0] * (L - 2.5), DV[ds][1] * (L - 2.5), rotFacingIn(ds));
      for (const k of [-1, 1]) F.box(k * 2.6, 1.6, 0, 0.3, 3.2, 0.3, 'wood_dark');
      F.box(0, 3.3, 0, 5.6, 0.25, 0.25, 'wood_dark', 0xffffff, { noNav: true, noCol: true });
      F.label('ТУРБАЗА «РУЧЕЁК»', 0, 3.3, 0.16, 0, { w: 256, h: 40, size: 18, pw: 5, ph: 0.75, bg: '#3a2414', border: '#c8a060', fg: '#f0d8a0' });
    }
    for (let i = 0; i < 4; i++) { const p = place(B, 0.6, 0.6, { pad: 2, center: true }); if (p) B.put('lamp_post', p.x, p.z, 0, { force: true }); }
    for (let i = 0; i < 3; i++) { const p = place(B, 1.0, 0.6, { pad: 0.8, center: true }); if (p) B.put('bench', p.x, p.z, p.rot * PI / 180, { force: true }); }
    forestClusters(B, { clusters: Math.round(B.w * B.d / 140), min: 3, max: 6 });
    clutter(B, 'forest', 6); guards(B, 4);
  });
  // ------------------------------------------------------------ кордон у лесной дороги: дорога, сторожка лесника с двором, шлагбаум, техника
  add('forest', 'big', function roadside(B) {
    B.floorTex = 'forest_floor';
    const zAx = B.doors[0] || B.doors[2] || !(B.doors[1] || B.doors[3]);
    road(B, zAx ? 'z' : 'x', 0, 5.2, 'dirt', { ruts: true });
    lanes(B, 5.2);
    const long = zAx ? B.hd : B.hw;
    const P = (u, v) => (zAx ? [v, u] : [u, v]);
    // двор лесника у дороги
    const side = B.chance(0.5) ? 1 : -1;
    { const [x, z] = P(snap(B.R(-long * 0.3, long * 0.3)), side * 12); plot(B, x, z, zAx ? (side > 0 ? 270 : 90) : (side > 0 ? 180 : 0), 14, 14, { house: 'forester' }); }
    // шлагбаум и будка
    { const [x, z] = P(snap(-long * 0.55), 0); const F = frame(B, x, z, zAx ? 0 : 90); F.box(-2.9, 0.55, 0, 0.25, 1.1, 0.25, 'metal', 0xc83020); F.box(0, 1.0, 0, 5.4, 0.1, 0.1, null, 0xe8e8e0, { noNav: true, noCol: true }); F.put('sandbags', 3.6, 1.8, 90); F.put('sandbags', 3.6, -1.8, 90); }
    // брошенная техника на обочине — поперёк не ставим
    for (let i = 0, k = 0; i < 2 && k < 30; k++) { const [x, z] = P(snap(B.R(-long + 6, long - 6)), (i ? 1 : -1) * 3.9); if (B.put(B.pick(['car_burnt', 'truck', 'car']), x, z, (zAx ? 0 : HP) + B.R(-0.15, 0.15), { messy: true, pad: 0.3 })) i++; }
    for (let t = -long + 5; t < long - 3; t += 12) { const [x, z] = P(snap(t), -side * 3.4); B.put('sign', x, z, zAx ? HP : 0, { pad: 0.2 }); }
    forestClusters(B, { clusters: Math.round(B.w * B.d / 70) });
    trailCover(B, 4); guards(B, 5);
  });
}
