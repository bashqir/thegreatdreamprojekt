// Реквизит: процедурные низкополигональные модели + мебель Kenney.
// У каждого предмета — материал (звук и обломки), прочность, физика, лут.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat, tessellate } from './ps1.js';
import { furniture, ASSETS } from './assets.js';
import { RNG, rand, randi, pick, chance } from './util.js';
import { GUNS, gunModel } from './weapons.js';

// ---------------------------------------------------------------- материалы разрушения
export const MATS = {
  wood: { snd: 'wood', col: 0x8a5a32, dens: 500, hit: 'wood', chips: 0x9a7040 },
  metal: { snd: 'metal', col: 0x6a6e74, dens: 1800, hit: 'metal', chips: 0xc8c8c8, sparks: true },
  glass: { snd: 'glass', col: 0x9ab8c0, dens: 900, hit: 'glass', chips: 0xd8f0ff },
  ceramic: { snd: 'ceramic', col: 0xe0e0d8, dens: 900, hit: 'ceramic', chips: 0xf0f0e8 },
  plastic: { snd: 'plastic', col: 0x7a7a80, dens: 400, hit: 'plastic', chips: 0x9a9aa0 },
  fabric: { snd: 'thud', col: 0x6a6050, dens: 250, hit: 'fabric', chips: 0xc8c0a8 },
  paper: { snd: 'paper', col: 0xa07a4a, dens: 200, hit: 'paper', chips: 0xe8e0c8 },
  concrete: { snd: 'concrete', col: 0x8a8780, dens: 2200, hit: 'concrete', chips: 0xa8a49a },
  electro: { snd: 'glass', col: 0x3a3e44, dens: 800, hit: 'metal', chips: 0x2a2e34, sparks: true },
  plant: { snd: 'ceramic', col: 0x3a6a2a, dens: 400, hit: 'dirt', chips: 0x4a7a2a },
  rubber: { snd: 'thud', col: 0x222222, dens: 600, hit: 'fabric', chips: 0x222222 },
};

// ---------------------------------------------------------------- построение
const _geos = [];
function boxGeo(w, h, d, tile = 1) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  // грани: +x,-x,+y,-y,+z,-z — по 4 вершины; UV в метрах/tile
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
    const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0] / tile, uv.getY(k) * dims[f][1] / tile);
  }
  return g;
}
// части: B(w,h,d,x,y,z,tex,col,{ry,rx,rz,tile,em})  C(rt,rb,h,x,y,z,tex,col,{seg,rx,rz})
const P = [];
function part(geo, x, y, z, m, o = {}) {
  geo.rotateX(o.rx || 0); geo.rotateZ(o.rz || 0); geo.rotateY(o.ry || 0);
  geo.translate(x, y, z);
  P.push({ geo, m });
}
const M = (tex, col, o) => mat(tex, col, o);
function B(w, h, d, x, y, z, tex, col = 0xffffff, o = {}) { part(boxGeo(w, h, d, o.tile ?? 1), x, y, z, o.m || M(tex, col, o.em ? { emissive: o.em, basic: o.basic } : (o.basic ? { basic: true } : undefined)), o); }
function C(rt, rb, h, x, y, z, tex, col = 0xffffff, o = {}) {
  const g = new THREE.CylinderGeometry(rt, rb, h, o.seg || 8, 1, !!o.open);
  if (o.tile) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * 2 * rb / o.tile, uv.getY(i) * h / o.tile); }
  part(g, x, y, z, o.m || M(tex, col, o.em ? { emissive: o.em } : undefined), o);
}
function S(r, x, y, z, tex, col = 0xffffff, o = {}) { const g = new THREE.IcosahedronGeometry(r, o.det ?? 0); if (o.sy) g.scale(1, o.sy, 1); if (o.sx) g.scale(o.sx, 1, o.sx); part(g, x, y, z, M(tex, col), o); }
function Cone(r, h, x, y, z, tex, col, o = {}) { part(new THREE.ConeGeometry(r, h, o.seg || 7), x, y, z, M(tex, col), o); }
function bake() {
  // группируем по материалу
  const byMat = new Map();
  for (const p of P) { if (!byMat.has(p.m)) byMat.set(p.m, []); byMat.get(p.m).push(p.geo.index ? p.geo.toNonIndexed() : p.geo); }
  const geos = [], mats = [];
  for (const [m, gs] of byMat) {
    for (const g of gs) { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); }
    // длинные трубы и балки режем: иначе текстура на них «плывёт»
    geos.push(mergeGeometries(m.map ? gs.map((g) => tessellate(g, 3)) : gs, false)); mats.push(m);
  }
  P.length = 0;
  const g = mergeGeometries(geos, true);
  const mesh = new THREE.Mesh(g, mats.length === 1 ? mats[0] : mats);
  return mesh;
}

// ---------------------------------------------------------------- каталог
// поля: w,d,h — габарит; mat; hp (0 = неразрушимо); dyn (физика сразу); solid (коллайдер);
// k — модель Kenney; loot; boom — взрыв {r,dmg}; light; emit; tags
export const PROPS = {};
function def(id, o, build) { PROPS[id] = Object.assign({ id, w: 1, d: 1, h: 1, mat: 'wood', hp: 40, dyn: false, solid: true, build }, o); }
const K = (id, k, o = {}) => def(id, Object.assign({ k }, o), null);

// --- мебель Kenney
K('chair', 'chair', { mat: 'wood', hp: 25, dyn: true, w: .4, d: .4, h: .9 });
K('chair_cushion', 'chairCushion', { mat: 'wood', hp: 25, dyn: true, w: .4, d: .4, h: .9 });
K('chair_round', 'chairRounded', { mat: 'wood', hp: 25, dyn: true, w: .4, d: .4, h: .9 });
K('office_chair', 'chairDesk', { mat: 'plastic', hp: 35, dyn: true, w: .64, d: .6, h: 1.15 });
K('stool', 'stoolBar', { mat: 'metal', hp: 30, dyn: true, w: .5, d: .44, h: .83 });
K('table', 'table', { mat: 'wood', hp: 70, dyn: true, w: 1.6, d: .85, h: .62, mass: 3 });
K('table_cloth', 'tableCloth', { mat: 'wood', hp: 70, dyn: true, w: 1.6, d: .85, h: .62 });
K('table_round', 'tableRound', { mat: 'wood', hp: 70, dyn: true, w: 1.32, d: 1.52, h: .7 });
K('table_cross', 'tableCross', { mat: 'wood', hp: 70, dyn: true, w: 1.62, d: .85, h: .66 });
K('table_coffee', 'tableCoffee', { mat: 'wood', hp: 40, dyn: true, w: 1.26, d: .76, h: .44 });
K('table_glass', 'tableCoffeeGlass', { mat: 'glass', hp: 20, dyn: false, w: 1.26, d: .76, h: .44 });
K('desk', 'desk', { mat: 'wood', hp: 90, w: 1.4, d: .75, h: .73, top: .73 });
K('desk_corner', 'deskCorner', { mat: 'wood', hp: 110, w: 1.85, d: 1.85, h: .73, top: .73 });
K('side_table', 'sideTableDrawers', { mat: 'wood', hp: 50, w: 1.02, d: .42, h: .73, top: .73, loot: 0.25 });
K('nightstand', 'cabinetBedDrawer', { mat: 'wood', hp: 35, dyn: true, w: .51, d: .41, h: .5, top: .5, loot: 0.3 });
K('bed', 'bedSingle', { mat: 'fabric', hp: 120, w: 1.08, d: 2.14, h: .71 });
K('bed_double', 'bedDouble', { mat: 'fabric', hp: 140, w: 1.82, d: 2.14, h: .71 });
K('bunk', 'bedBunk', { mat: 'metal', hp: 140, w: 1.08, d: 2.08, h: 1.62 });
K('sofa', 'loungeSofa', { mat: 'fabric', hp: 110, w: 1.86, d: .78, h: .87 });
K('sofa_long', 'loungeSofaLong', { mat: 'fabric', hp: 130, w: 1.86, d: 1.56, h: .87 });
K('armchair', 'loungeChair', { mat: 'fabric', hp: 60, dyn: true, w: .93, d: .78, h: .87 });
K('ottoman', 'loungeSofaOttoman', { mat: 'fabric', hp: 30, dyn: true, w: .84, d: .86, h: .44 });
K('bookcase', 'bookcaseClosed', { mat: 'wood', hp: 90, w: .76, d: .48, h: 1.62, spill: 'books', loot: 0.15 });
K('bookcase_open', 'bookcaseOpen', { mat: 'wood', hp: 80, w: .76, d: .48, h: 1.67, spill: 'books' });
K('bookcase_wide', 'bookcaseClosedWide', { mat: 'wood', hp: 120, w: 1.52, d: .48, h: 1.5, spill: 'books', loot: 0.2 });
K('bookcase_low', 'bookcaseOpenLow', { mat: 'wood', hp: 50, w: .76, d: .48, h: .76, top: .76 });
K('books', 'books', { mat: 'paper', hp: 6, dyn: true, w: .29, d: .18, h: .2, small: true });
K('tv_cabinet', 'cabinetTelevisionDoors', { mat: 'wood', hp: 60, w: 1.52, d: .49, h: .59, top: .59 });
K('tv', 'televisionModern', { mat: 'electro', hp: 20, dyn: true, w: 1.3, d: .24, h: .86 });
K('tv_old', 'televisionVintage', { mat: 'electro', hp: 20, dyn: true, w: .78, d: .51, h: .51 });
K('monitor', 'computerScreen', { mat: 'electro', hp: 12, dyn: true, w: .75, d: .2, h: .56, small: true });
K('keyboard', 'computerKeyboard', { mat: 'plastic', hp: 5, dyn: true, w: .54, d: .22, h: .05, small: true, solid: false });
K('laptop', 'laptop', { mat: 'electro', hp: 8, dyn: true, w: .5, d: .46, h: .31, small: true });
K('box', 'cardboardBoxClosed', { mat: 'paper', hp: 12, dyn: true, w: .4, d: .4, h: .53, loot: 0.2 });
K('box_open', 'cardboardBoxOpen', { mat: 'paper', hp: 10, dyn: true, w: .71, d: .4, h: .53 });
K('fridge', 'kitchenFridge', { mat: 'metal', hp: 120, w: .82, d: .55, h: 1.75, loot: 0.5, lootKind: 'food', emit: 'fridge' });
K('fridge_small', 'kitchenFridgeSmall', { mat: 'metal', hp: 80, w: .82, d: .55, h: 1.14, loot: 0.4, lootKind: 'food' });
K('stove', 'kitchenStove', { mat: 'metal', hp: 100, w: .82, d: .86, h: .86, top: .86 });
K('kcab', 'kitchenCabinet', { mat: 'wood', hp: 70, w: .82, d: .86, h: .86, top: .86, loot: 0.15 });
K('kcab_drawer', 'kitchenCabinetDrawer1', { mat: 'wood', hp: 70, w: .82, d: .86, h: .86, top: .86 });
K('ksink', 'kitchenSink', { mat: 'metal', hp: 80, w: .82, d: .86, h: .93, top: .86 });
K('kupper', 'kitchenCabinetUpper', { mat: 'wood', hp: 40, w: .82, d: .42, h: .74, hang: 1.45, solid: false });
K('microwave', 'kitchenMicrowave', { mat: 'electro', hp: 15, dyn: true, w: .55, d: .44, h: .34, small: true });
K('coffee', 'kitchenCoffeeMachine', { mat: 'electro', hp: 10, dyn: true, w: .36, d: .46, h: .34, small: true });
K('blender', 'kitchenBlender', { mat: 'glass', hp: 6, dyn: true, w: .26, d: .21, h: .43, small: true });
K('toilet', 'toilet', { mat: 'ceramic', hp: 50, w: .59, d: .91, h: .86 });
K('bsink', 'bathroomSink', { mat: 'ceramic', hp: 40, w: .65, d: .55, h: 1.06 });
K('bath', 'bathtub', { mat: 'ceramic', hp: 120, w: 2.26, d: 1.06, h: .8 });
K('shower', 'shower', { mat: 'glass', hp: 40, w: 1.07, d: 1.11, h: 2.08 });
K('mirror', 'bathroomMirror', { mat: 'glass', hp: 8, w: .57, d: .27, h: .83, hang: 1.2, solid: false });
K('bcabinet', 'bathroomCabinet', { mat: 'wood', hp: 20, w: .44, d: .25, h: .74, hang: 1.3, solid: false });
K('washer', 'washer', { mat: 'metal', hp: 90, w: .74, d: .74, h: .89 });
K('dryer', 'dryer', { mat: 'metal', hp: 90, w: .74, d: .72, h: .89 });
K('plant', 'pottedPlant', { mat: 'plant', hp: 15, dyn: true, w: .4, d: .46, h: 1.24 });
K('plant_small', 'plantSmall1', { mat: 'plant', hp: 4, dyn: true, w: .18, d: .18, h: .27, small: true });
K('lamp_floor', 'lampRoundFloor', { mat: 'metal', hp: 15, dyn: true, w: .29, d: .33, h: 1.63, light: { y: 1.45, col: 0xffd8a0, i: 1.2, d: 6 } });
K('lamp_table', 'lampSquareTable', { mat: 'ceramic', hp: 8, dyn: true, w: .23, d: .23, h: .55, small: true, light: { y: .45, col: 0xffd090, i: 0.8, d: 4 } });
K('trashcan', 'trashcan', { mat: 'metal', hp: 25, dyn: true, w: .39, d: .44, h: .81 });
K('coatrack', 'coatRackStanding', { mat: 'wood', hp: 15, dyn: true, w: .52, d: .52, h: 1.46 });
K('rug', 'rugRectangle', { mat: 'fabric', hp: 0, solid: false, w: 2.98, d: 1.75, h: .02, flat: true });
K('rug_round', 'rugRound', { mat: 'fabric', hp: 0, solid: false, w: 1.75, d: 1.75, h: .02, flat: true });
// --- мастерская (assets/workshop.glb, tools/build_workshop.py; авторы готовых моделей — docs/workshop_props.md)
K('ws_bench_tools', 'ws_bench_tools', { mat: 'wood', hp: 140, w: 1.19, d: .79, h: 2.0, tags: ['workshop'] });
K('ws_shop_bench', 'ws_shop_bench', { mat: 'metal', hp: 220, w: 1.82, d: .77, h: 1.98, tags: ['workshop'] });
K('ws_weld_table', 'ws_weld_table', { mat: 'metal', hp: 220, w: 1.3, d: .85, h: .9, tags: ['workshop'] });
K('ws_stock_rack', 'ws_stock_rack', { mat: 'metal', hp: 300, w: 2.75, d: .92, h: 2.0, tags: ['workshop'] });
K('ws_toolchest', 'ws_toolchest', { mat: 'metal', hp: 160, w: .96, d: .64, h: 1.0, tags: ['workshop'] });
K('ws_toolbox', 'ws_toolbox', { mat: 'metal', hp: 40, dyn: true, w: .55, d: .24, h: .32, small: true, tags: ['workshop'] });
K('ws_vise', 'ws_vise', { mat: 'metal', hp: 80, dyn: true, w: .36, d: .31, h: .21, small: true, mass: 3, tags: ['workshop'] });
K('ws_anvil', 'ws_anvil', { mat: 'metal', hp: 0, w: .7, d: .33, h: .31, tags: ['workshop'] });
K('ws_generator', 'ws_generator', { mat: 'metal', hp: 120, w: .85, d: .41, h: .53, emit: 'generator', boom: { r: 3, dmg: 40 }, tags: ['workshop'] });
K('ws_drill', 'ws_drill', { mat: 'plastic', hp: 15, dyn: true, w: .28, d: .09, h: .25, small: true, tags: ['workshop'] });
K('ws_hammer', 'ws_hammer', { mat: 'metal', hp: 20, dyn: true, w: .06, d: .34, h: .16, small: true, tags: ['workshop'] });
K('ws_screwdriver', 'ws_screwdriver', { mat: 'plastic', hp: 10, dyn: true, w: .04, d: .24, h: .04, small: true, tags: ['workshop'] });
K('ws_wrench', 'ws_wrench', { mat: 'metal', hp: 15, dyn: true, w: .06, d: .3, h: .03, small: true, tags: ['workshop'] });
K('ws_crowbar', 'ws_crowbar', { mat: 'metal', hp: 25, dyn: true, w: .06, d: .8, h: .15, small: true, tags: ['workshop'] });
K('ws_power_hammer', 'ws_power_hammer', { mat: 'metal', hp: 0, w: 1.13, d: 1.77, h: 2.2, tags: ['workshop'] });
K('ws_forge', 'ws_forge', { mat: 'metal', hp: 200, w: .56, d: .71, h: 1.05, tags: ['workshop'] });
K('ws_anvil_stump', 'ws_anvil_stump', { mat: 'wood', hp: 160, w: .38, d: .45, h: .62, tags: ['workshop'] });
K('ws_tong_rack', 'ws_tong_rack', { mat: 'metal', hp: 120, w: .8, d: .81, h: .85, tags: ['workshop'] });
K('ws_quench', 'ws_quench', { mat: 'wood', hp: 90, w: .82, d: .9, h: .45, tags: ['workshop'] });
K('ws_bucket', 'ws_bucket', { mat: 'metal', hp: 20, dyn: true, w: .36, d: .45, h: .27, small: true, tags: ['workshop'] });
K('ws_stool', 'ws_stool', { mat: 'wood', hp: 30, dyn: true, w: .5, d: .5, h: .4, tags: ['workshop'] });
K('radio', 'radio', { mat: 'electro', hp: 10, dyn: true, w: .6, d: .19, h: .43, small: true, emit: 'radio' });
K('speaker', 'speaker', { mat: 'electro', hp: 25, dyn: true, w: .28, d: .28, h: 1.21 });
K('bench', 'bench', { mat: 'wood', hp: 45, dyn: true, w: .76, d: .38, h: .89 });
K('bench_low', 'benchCushionLow', { mat: 'fabric', hp: 40, dyn: true, w: .8, d: .42, h: .38 });
K('teddy', 'bear', { mat: 'fabric', hp: 5, dyn: true, w: .74, d: .47, h: .86, small: true });
K('ceiling_fan', 'ceilingFan', { mat: 'metal', hp: 0, solid: false, w: .86, d: 1, h: .25 });
K('pillow', 'pillow', { mat: 'fabric', hp: 3, dyn: true, w: .44, d: .17, h: .42, small: true });

// --- общие процедурные
def('crate', { w: .8, d: .8, h: .8, mat: 'wood', hp: 30, dyn: true, loot: 0.35 }, () => B(.8, .8, .8, 0, .4, 0, 'crate', 0xffffff, { tile: .8 }));
def('crate_small', { w: .5, d: .5, h: .5, mat: 'wood', hp: 18, dyn: true, loot: 0.25 }, () => B(.5, .5, .5, 0, .25, 0, 'crate', 0xddccbb, { tile: .5 }));
def('mil_crate', { w: 1.1, d: .55, h: .5, mat: 'wood', hp: 40, dyn: true, loot: 0.6, lootKind: 'ammo' }, () => { B(1.1, .5, .55, 0, .25, 0, 'military', 0xffffff, { tile: .55 }); B(1.12, .06, .57, 0, .5, 0, 'metal_dark'); B(.2, .1, .58, -.3, .3, 0, 'metal'); B(.2, .1, .58, .3, .3, 0, 'metal'); });
def('ammo_box', { w: .4, d: .2, h: .25, mat: 'metal', hp: 10, dyn: true, small: true, loot: 1, lootKind: 'ammo' }, () => { B(.4, .25, .2, 0, .125, 0, 'military', 0xaaaaaa, { tile: .4 }); B(.3, .03, .04, 0, .27, 0, 'metal'); });
def('barrel', { w: .6, d: .6, h: .9, mat: 'metal', hp: 45, dyn: true, shape: 'cyl' }, () => { C(.3, .3, .9, 0, .45, 0, 'rust', 0xffffff, { seg: 10, tile: .9 }); C(.31, .31, .04, 0, .3, 0, 'metal_dark', 0xffffff, { seg: 10 }); C(.31, .31, .04, 0, .62, 0, 'metal_dark', 0xffffff, { seg: 10 }); });
def('barrel_red', { w: .6, d: .6, h: .9, mat: 'metal', hp: 22, dyn: true, shape: 'cyl', boom: { r: 3.8, dmg: 85 } }, () => { C(.3, .3, .9, 0, .45, 0, 'metal', 0xc83020, { seg: 10 }); C(.31, .31, .05, 0, .2, 0, 'hazard', 0xffffff, { seg: 10 }); C(.31, .31, .05, 0, .7, 0, 'hazard', 0xffffff, { seg: 10 }); });
def('gas_can', { w: .3, d: .18, h: .38, mat: 'metal', hp: 8, dyn: true, small: true, boom: { r: 2.4, dmg: 45 } }, () => { B(.3, .32, .16, 0, .16, 0, 'metal', 0xc02820); B(.06, .08, .06, .1, .36, 0, 'metal', 0xc8a020); });
def('gas_cyl', { w: .3, d: .3, h: 1.3, mat: 'metal', hp: 25, dyn: true, shape: 'cyl', boom: { r: 3.5, dmg: 80 } }, () => { C(.15, .15, 1.2, 0, .6, 0, 'metal', 0x3a6ac8, { seg: 8 }); S(.15, 0, 1.2, 0, 'metal', 0x3a6ac8, { sy: .6 }); C(.04, .04, .12, 0, 1.33, 0, 'metal', 0xc8a020); });
def('pallet', { w: 1.2, d: 1, h: .14, mat: 'wood', hp: 30, dyn: true }, () => { for (let i = 0; i < 5; i++) B(1.2, .03, .16, 0, .125, -.42 + i * .21, 'wood', 0xc0a070); for (const x of [-.55, 0, .55]) B(.1, .1, 1, x, .05, 0, 'wood', 0xa08050); });
def('sandbags', { w: 1.6, d: .6, h: .7, mat: 'fabric', hp: 200, dyn: false, cover: true }, () => { for (let r = 0; r < 3; r++) for (let i = 0; i < 3 - (r === 2 ? 1 : 0); i++) S(.32, -.5 + i * .5 + (r % 2) * .25, .14 + r * .22, 0, 'fabric', 0xb8a878, { sy: .45, sx: 1.4, det: 1 }); });
def('jersey', { w: 2, d: .6, h: .85, mat: 'concrete', hp: 400, cover: true }, () => { B(2, .25, .6, 0, .125, 0, 'concrete'); B(2, .6, .3, 0, .55, 0, 'concrete'); B(2, .08, .32, 0, .3, 0, 'concrete_dark'); });
def('cblock', { w: 1.2, d: .6, h: .6, mat: 'concrete', hp: 300, cover: true }, () => B(1.2, .6, .6, 0, .3, 0, 'concrete', 0xd8d4cc));
def('rubble', { w: 1.6, d: 1.4, h: .5, mat: 'concrete', hp: 0, solid: true, low: true }, () => { for (let i = 0; i < 6; i++) S(rand(.2, .45), rand(-.55, .55), rand(.05, .25), rand(-.45, .45), 'rubble', 0xffffff, { sy: .6, rx: rand(0, 3), ry: rand(0, 3) }); B(.8, .06, .1, .2, .3, 0, 'rust', 0xffffff, { ry: rand(0, 3), rz: .3 }); });
def('trash_bag', { w: .5, d: .5, h: .5, mat: 'plastic', hp: 8, dyn: true, shape: 'ball', loot: 0.15 }, () => { S(.26, 0, .24, 0, 'noise', 0x202428, { det: 1, sy: .9 }); S(.07, 0, .5, 0, 'noise', 0x202428); });
def('bucket', { w: .3, d: .3, h: .32, mat: 'metal', hp: 8, dyn: true, small: true, shape: 'cyl' }, () => C(.16, .12, .32, 0, .16, 0, 'metal', 0xa0a8b0, { seg: 8, open: true }));
def('bottle', { w: .08, d: .08, h: .3, mat: 'glass', hp: 1, dyn: true, small: true, shape: 'cyl', solid: true }, () => { C(.04, .04, .2, 0, .1, 0, null, pick([0x2a6a2a, 0x6a3a1a, 0x8aa0a8]), { seg: 6 }); C(.015, .035, .1, 0, .25, 0, null, 0x2a6a2a, { seg: 5 }); });
def('can', { w: .07, d: .07, h: .12, mat: 'metal', hp: 1, dyn: true, small: true, shape: 'cyl' }, () => C(.035, .035, .12, 0, .06, 0, null, pick([0xc83a2a, 0x2a6ac8, 0xd8c83a, 0xcccccc]), { seg: 6 }));
def('tire', { w: .7, d: .7, h: .25, mat: 'rubber', hp: 0, dyn: true, shape: 'cyl' }, () => { const g = new THREE.TorusGeometry(.27, .1, 5, 10); g.rotateX(Math.PI / 2); part(g, 0, .12, 0, M(null, 0x1c1c1c)); });
def('plank', { w: 2, d: .2, h: .04, mat: 'wood', hp: 10, dyn: true }, () => B(2, .04, .2, 0, .02, 0, 'wood', 0xc8b088));
def('pipe', { w: 2.2, d: .2, h: .2, mat: 'metal', hp: 0, dyn: true, shape: 'box' }, () => C(.1, .1, 2.2, 0, .1, 0, 'rust', 0xffffff, { rz: Math.PI / 2, seg: 7 }));
def('spool', { w: 1, d: .6, h: 1, mat: 'wood', hp: 50, dyn: true }, () => { C(.5, .5, .06, 0, .5, -.27, 'wood', 0xffffff, { rx: Math.PI / 2, seg: 10 }); C(.5, .5, .06, 0, .5, .27, 'wood', 0xffffff, { rx: Math.PI / 2, seg: 10 }); C(.3, .3, .5, 0, .5, 0, null, 0x2a2a2a, { rx: Math.PI / 2, seg: 8 }); });
def('lamp_post', { w: .3, d: .3, h: 4.5, mat: 'metal', hp: 0, light: { y: 4.2, col: 0xffb060, i: 2.5, d: 14, z: .9 } }, () => { C(.08, .12, 4.4, 0, 2.2, 0, 'metal_dark'); B(.08, .08, 1.0, 0, 4.35, .5, 'metal_dark'); B(.3, .12, .45, 0, 4.25, .95, 'metal_dark'); B(.24, .04, .38, 0, 4.18, .95, null, 0xffe0a0, { basic: true }); });
def('fire_barrel', { w: .6, d: .6, h: .9, mat: 'metal', hp: 0, light: { y: 1.3, col: 0xff7a2a, i: 2.4, d: 9, flicker: 1 }, emit: 'fire', fire: 1.0 }, () => { C(.3, .3, .9, 0, .45, 0, 'rust', 0xffffff, { seg: 10 }); for (let i = 0; i < 4; i++) B(.5, .06, .08, 0, .88, 0, 'wood_dark', 0xffffff, { ry: i * .8 }); });
def('campfire', { w: 1, d: 1, h: .3, mat: 'wood', hp: 0, solid: false, light: { y: .7, col: 0xff8030, i: 2.8, d: 10, flicker: 1 }, emit: 'fire', fire: .6 }, () => { for (let i = 0; i < 8; i++) S(.12, Math.cos(i * .8) * .45, .06, Math.sin(i * .8) * .45, 'rock'); for (let i = 0; i < 4; i++) B(.8, .08, .08, 0, .1, 0, 'bark', 0xffffff, { ry: i * .8, rz: .2 }); });
def('tv_crt', { w: .55, d: .5, h: .45, mat: 'electro', hp: 15, dyn: true }, () => { B(.55, .45, .45, 0, .225, -.03, 'plastic' in {} ? null : null, 0x3a3a38); B(.42, .32, .02, 0, .24, .2, 'screen', 0xffffff, { basic: true }); });
def('wardrobe', { w: 1.1, d: .6, h: 2, mat: 'wood', hp: 110, loot: 0.3, lootKind: 'clothes' }, () => { B(1.1, 2, .6, 0, 1, 0, 'wood_dark', 0xffffff); B(.02, 1.8, .01, 0, 1, .305, null, 0x2a1a10); B(.04, .2, .04, -.08, 1.05, .32, 'metal'); B(.04, .2, .04, .08, 1.05, .32, 'metal'); B(1.12, .08, .62, 0, 2.02, 0, 'wood_dark'); });
def('dresser', { w: 1.0, d: .5, h: .85, mat: 'wood', hp: 60, top: .85, loot: 0.3 }, () => { B(1, .85, .5, 0, .425, 0, 'wood'); for (let i = 0; i < 3; i++) { B(.9, .22, .02, 0, .15 + i * .26, .255, 'wood_dark'); B(.12, .03, .03, 0, .15 + i * .26, .27, 'metal'); } });
def('stove_old', { w: .6, d: .6, h: .85, mat: 'metal', hp: 80, top: .85 }, () => { B(.6, .85, .6, 0, .425, 0, null, 0xd8d4c8); B(.5, .35, .02, 0, .4, .305, null, 0x2a2a2a); for (const [x, z] of [[-.14, -.14], [.14, -.14], [-.14, .14], [.14, .14]]) C(.09, .09, .02, x, .86, z, null, 0x1a1a1a); });
def('pech', { w: 1.3, d: 1.3, h: 1.9, mat: 'concrete', hp: 0, light: { y: .5, col: 0xff6a20, i: 1.2, d: 5, flicker: 1, z: .66 }, emit: 'fire' }, () => { B(1.3, 1.4, 1.3, 0, .7, 0, 'plaster', 0xe8e0d0); B(1.0, .5, 1.0, 0, 1.65, -.1, 'plaster', 0xd8d0c0); B(.4, .3, .02, 0, .5, .66, null, 0x1a0a04); B(.3, .2, .02, 0, .5, .67, null, 0xff6a20, { basic: true }); B(.3, 1.2, .3, .3, 2.5, -.3, 'brick'); });
def('water_cooler', { w: .35, d: .35, h: 1.3, mat: 'plastic', hp: 15, dyn: true }, () => { B(.32, .95, .32, 0, .475, 0, null, 0xe0e0e0); C(.14, .14, .35, 0, 1.12, 0, 'glass', 0x6aa8d8, { seg: 8 }); });
def('filing', { w: .5, d: .6, h: 1.3, mat: 'metal', hp: 80, loot: 0.3, top: 1.3 }, () => { B(.5, 1.3, .6, 0, .65, 0, 'metal', 0xb0b4b0); for (let i = 0; i < 4; i++) { B(.44, .02, .01, 0, .3 + i * .3, .305, null, 0x3a3a3a); B(.12, .03, .03, 0, .2 + i * .3, .31, null, 0x8a8a8a); } });
def('copier', { w: 1, d: .7, h: 1.1, mat: 'plastic', hp: 60, top: 1.1 }, () => { B(1, .9, .7, 0, .45, 0, null, 0xd8d8d0); B(.8, .2, .6, 0, 1, -.02, null, 0x8a8a88); B(.25, .02, .2, .32, 1.11, .2, 'screen', 0xffffff, { basic: true }); });
def('whiteboard', { w: 1.8, d: .1, h: 1.2, mat: 'plastic', hp: 15, hang: .9, solid: false }, () => { B(1.8, 1.2, .04, 0, .6, 0, null, 0xf0f0e8); B(1.85, 1.25, .02, 0, .6, -.02, 'metal'); B(.5, .02, .02, -.3, .8, .03, null, 0x2a4ac8); B(.6, .02, .02, .2, .5, .03, null, 0xc82a2a); });
def('partition', { w: 1.6, d: .08, h: 1.4, mat: 'fabric', hp: 45 }, () => { B(1.6, 1.35, .06, 0, .7, 0, 'fabric_blue'); B(1.62, .04, .08, 0, 1.39, 0, 'metal'); B(.04, 1.4, .08, -.8, .7, 0, 'metal'); B(.04, 1.4, .08, .8, .7, 0, 'metal'); });
def('server', { w: .7, d: .9, h: 2, mat: 'electro', hp: 90, emit: 'server' }, () => { B(.7, 2, .9, 0, 1, 0, 'metal_dark'); for (let i = 0; i < 9; i++) { B(.6, .14, .02, 0, .2 + i * .2, .455, null, 0x1a1a1e); B(.03, .03, .01, -.22 + (i % 3) * .05, .2 + i * .2, .466, null, pick([0x30ff60, 0xff3020, 0x30a0ff]), { basic: true }); } });
def('locker', { w: .5, d: .5, h: 1.9, mat: 'metal', hp: 70, loot: 0.35 }, () => { B(.5, 1.9, .5, 0, .95, 0, 'metal', 0x7a8a7a); for (let i = 0; i < 4; i++) B(.3, .02, .01, 0, 1.6 + i * .05, .255, null, 0x2a2a2a); B(.03, .12, .03, .17, 1.0, .27, 'metal'); });
def('steel_table', { w: 1.6, d: .8, h: .8, mat: 'metal', hp: 120, dyn: true, top: .8 }, () => { B(1.6, .05, .8, 0, .78, 0, 'metal'); for (const [x, z] of [[-.75, -.35], [.75, -.35], [-.75, .35], [.75, .35]]) B(.05, .78, .05, x, .39, z, 'metal_dark'); B(1.5, .03, .7, 0, .2, 0, 'metal_dark'); });
def('console', { w: 1.6, d: .8, h: 1.2, mat: 'electro', hp: 90 }, () => { B(1.6, .8, .7, 0, .4, -.05, 'metal', 0x6a7a6a); B(1.6, .5, .3, 0, .95, -.3, 'metal', 0x5a6a5a, { rx: -.4 }); B(.5, .3, .02, -.4, 1.0, -.15, 'screen', 0xffffff, { basic: true, rx: -.4 }); B(.5, .3, .02, .3, 1.0, -.15, 'screen', 0xffffff, { basic: true, rx: -.4 }); for (let i = 0; i < 6; i++) B(.05, .03, .05, -.6 + i * .24, .82, .2, null, pick([0xff3020, 0x30ff40, 0xffd020]), { basic: true }); });
def('generator', { w: 2.2, d: 1.3, h: 1.6, mat: 'metal', hp: 200, emit: 'generator', boom: { r: 4.5, dmg: 70 } }, () => { B(2.2, 1.2, 1.2, 0, .6, 0, 'metal', 0x5a6a4a); C(.4, .4, 1.6, -.4, 1.3, 0, 'metal_dark', 0xffffff, { rz: Math.PI / 2 }); B(.5, .6, .5, .8, 1.45, 0, 'hazard'); C(.08, .08, 1, .9, 2.0, -.3, 'rust'); });
def('shelf_metal', { w: 1.8, d: .5, h: 2, mat: 'metal', hp: 100, spill: 'box', loot: 0.25 }, () => { for (const x of [-.88, .88]) for (const z of [-.23, .23]) B(.04, 2, .04, x, 1, z, 'metal_dark'); for (let i = 0; i < 4; i++) { B(1.8, .03, .5, 0, .15 + i * .55, 0, 'metal'); if (i < 3) for (let k = 0; k < 3; k++) if (chance(.7)) B(rand(.3, .5), rand(.2, .35), .35, -.6 + k * .6, .3 + i * .55, 0, pick(['cardboard', 'military', 'crate'])); } });
def('gondola', { w: 2, d: .9, h: 1.7, mat: 'metal', hp: 90, spill: 'can', loot: 0.15, lootKind: 'food' }, () => { B(2, 1.7, .12, 0, .85, 0, 'metal', 0xd0d0d0); for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { B(2, .03, .38, 0, .2 + i * .42, s * .25, 'metal', 0xd0d0d0); B(1.9, .3, .3, 0, .37 + i * .42, s * .25, 'shelf_goods', 0xffffff, { tile: .5 }); } });
def('checkout', { w: 2, d: .8, h: 1, mat: 'metal', hp: 120, top: .9, loot: 0.4, lootKind: 'coins' }, () => { B(2, .9, .8, 0, .45, 0, null, 0x6a7a8a); B(2, .04, .5, 0, .92, 0, 'metal'); B(.4, .3, .35, -.6, 1.1, 0, null, 0x2a2a2a); B(.3, .2, .02, -.6, 1.3, .12, 'screen', 0xffffff, { basic: true }); });
def('clothes_rack', { w: 1.4, d: .5, h: 1.6, mat: 'metal', hp: 25, dyn: true }, () => { B(1.4, .03, .03, 0, 1.55, 0, 'metal'); for (const x of [-.68, .68]) B(.03, 1.55, .03, x, .78, 0, 'metal'); B(1.4, .03, .5, 0, .02, 0, 'metal'); for (let i = 0; i < 6; i++) B(.08, .8, .45, -.55 + i * .22, 1.1, 0, pick(['fabric', 'fabric_blue', 'tracksuit']), pick([0xffffff, 0xc87a7a, 0x7ac87a])); });
def('mannequin', { w: .45, d: .3, h: 1.75, mat: 'plastic', hp: 18, dyn: true }, () => { C(.2, .2, .03, 0, .015, 0, 'metal'); C(.02, .02, .7, 0, .4, 0, 'metal'); B(.32, .5, .2, 0, 1.15, 0, null, 0xe8dcd0); B(.22, .25, .17, 0, .82, 0, null, 0xe8dcd0); S(.12, 0, 1.55, 0, null, 0xe8dcd0, { sy: 1.25, det: 1 }); B(.08, .5, .08, -.22, 1.1, 0, null, 0xe8dcd0, { rz: .15 }); B(.08, .5, .08, .22, 1.1, 0, null, 0xe8dcd0, { rz: -.15 }); });
def('cart', { w: .6, d: .95, h: 1, mat: 'metal', hp: 40, dyn: true, density: 200 }, () => { B(.55, .45, .8, 0, .65, 0, 'metal', 0xb0b8c0, { tile: .2 }); B(.55, .03, .03, 0, 1, -.45, 'plastic', 0xc82a2a); for (const [x, z] of [[-.22, -.35], [.22, -.35], [-.22, .35], [.22, .35]]) { B(.03, .4, .03, x, .25, z, 'metal'); C(.06, .06, .04, x, .06, z, null, 0x1a1a1a, { rz: Math.PI / 2 }); } });
def('fountain', { w: 4, d: 4, h: 1.2, mat: 'concrete', hp: 0, emit: 'water' }, () => { C(2, 2, .5, 0, .25, 0, 'marble', 0xffffff, { seg: 12 }); C(1.8, 1.8, .06, 0, .46, 0, 'water', 0xffffff, { seg: 12 }); C(.3, .4, 1.2, 0, .6, 0, 'marble'); C(.6, .2, .1, 0, 1.2, 0, 'marble'); });
def('planter', { w: 1.6, d: 1.6, h: 1.4, mat: 'concrete', hp: 0, cover: true }, () => { B(1.6, .6, 1.6, 0, .3, 0, 'concrete', 0xc8c0b0); S(.6, 0, .9, 0, 'leaves', 0xffffff, { det: 1 }); S(.4, .3, 1.2, .2, 'leaves', 0xffffff); });
def('escalator', { w: 1.6, d: 8, h: 4, mat: 'metal', hp: 0, noCollide: false }, () => { B(1.6, .3, 8.5, 0, 2, 0, 'metal', 0xa0a0a0, { rx: -.5 }); for (const x of [-.8, .8]) B(.1, 1, 8.5, x, 2.5, 0, 'glass', 0xffffff, { rx: -.5 }); });
def('vending', { w: 1, d: .8, h: 1.9, mat: 'metal', hp: 0, interact: 'vending', light: { y: 1.4, col: 0x80c0ff, i: 0.8, d: 3.5, z: .5 } }, () => { B(1, 1.9, .8, 0, .95, 0, 'metal', 0xc82a2a); B(.7, 1.1, .02, -.08, 1.15, .405, 'shelf_goods', 0xffffff, { basic: true }); B(.15, .5, .02, .36, 1.2, .405, null, 0x1a1a1a); B(.5, .15, .02, -.08, .35, .405, null, 0x1a1a1a); });
def('ticket_booth', { w: 2, d: 1.5, h: 2.4, mat: 'metal', hp: 0 }, () => { B(2, 1, 1.5, 0, .5, 0, 'wood_dark'); B(2, 1.2, 1.5, 0, 1.6, 0, 'glass', 0xffffff); B(2.1, .2, 1.6, 0, 2.3, 0, 'metal_dark'); });
def('turnstile', { w: .3, d: 1, h: 1, mat: 'metal', hp: 0 }, () => { B(.3, 1, 1, 0, .5, 0, 'metal', 0xb0b0b0); B(.6, .04, .04, .3, .85, .2, 'metal'); B(.15, .1, .02, 0, 1.0, .5, null, 0x30ff40, { basic: true }); });
def('pillar', { w: .8, d: .8, h: 4.6, mat: 'concrete', hp: 0, cover: true }, () => { B(.8, 4.6, .8, 0, 2.3, 0, 'marble', 0xffffff, { tile: 1.2 }); B(1, .3, 1, 0, 4.45, 0, 'marble'); B(1, .2, 1, 0, .1, 0, 'marble', 0xa8a498); });
def('pillar_square', { w: .6, d: .6, h: 3, mat: 'concrete', hp: 0, cover: true }, () => B(.6, 3, .6, 0, 1.5, 0, 'concrete', 0xffffff));
def('train', { w: 2.8, d: 14, h: 3.4, mat: 'metal', hp: 0, cover: true }, () => { B(2.8, 2.6, 14, 0, 1.6, 0, 'metal', 0x4a6a8a, { tile: 2 }); B(2.82, .6, 14.02, 0, 1.7, 0, 'glass', 0x6a8a9a, { tile: 1 }); B(2.6, .3, 14, 0, 3.05, 0, 'metal_dark'); for (let i = -2; i <= 2; i++) B(2.84, 1.8, 1.1, 0, 1.25, i * 2.8, 'metal', 0x3a5a7a); B(2.6, .35, 13, 0, .175, 0, 'metal_dark'); });
// машина: модель Quaternius (cars.glb) — какая именно, решает зерно или место; без cars.glb — коробочная, как раньше
def('car', { w: 1.8, d: 4.2, h: 1.5, mat: 'metal', hp: 160, cover: true, boom: { r: 4.5, dmg: 90, burn: 1 },
  ks: [['car_sedan', 3], ['car_hatch', 3], ['car_taxi', 2], ['car_suv', 2], ['car_sport', 1], ['car_sport2', 1], ['car_police', 0.6]], carColors: [0x8a2a24, 0x2a4a6a, 0x4a5a3a, 0x8a8a80, 0x5a3a5a, 0xa08a4a, 0x3a3a3a] }, (rng, o) => { const c = o.color ?? pick(PROPS.car.carColors); B(1.8, .7, 4.2, 0, .6, 0, 'rust' && null, c); B(1.6, .55, 2, 0, 1.22, -.2, null, c); B(1.62, .4, 1.9, 0, 1.25, -.2, 'glass', 0x3a4a52); for (const [x, z] of [[-.85, -1.3], [.85, -1.3], [-.85, 1.3], [.85, 1.3]]) C(.32, .32, .22, x, .32, z, null, 0x141414, { rz: Math.PI / 2, seg: 8 }); B(1.5, .12, .05, 0, .7, 2.11, null, 0xd8d0b0); B(.3, .12, .05, -.6, .75, -2.11, null, 0xc82a2a, { basic: true }); B(.3, .12, .05, .6, .75, -2.11, null, 0xc82a2a, { basic: true }); });
// машины Quaternius (assets/cars.glb, CC0)
K('car_sedan', 'car_sedan', { mat: 'metal', hp: 160, w: 1.81, d: 4.22, h: 1.18, cover: true, boom: { r: 4.5, dmg: 90, burn: 1 } });
K('car_hatch', 'car_hatch', { mat: 'metal', hp: 160, w: 1.64, d: 3.31, h: 1.15, cover: true, boom: { r: 4.5, dmg: 90, burn: 1 } });
K('car_police', 'car_police', { mat: 'metal', hp: 160, w: 1.78, d: 3.73, h: 1.24, cover: true, boom: { r: 4.5, dmg: 90, burn: 1 } });
K('car_taxi', 'car_taxi', { mat: 'metal', hp: 160, w: 1.81, d: 4.22, h: 1.31, cover: true, boom: { r: 4.5, dmg: 90, burn: 1 } });
K('car_suv', 'car_suv', { mat: 'metal', hp: 160, w: 2.11, d: 4.21, h: 1.53, cover: true, boom: { r: 4.5, dmg: 90, burn: 1 } });
K('car_sport', 'car_sport', { mat: 'metal', hp: 160, w: 1.8, d: 3.97, h: 1.16, cover: true, boom: { r: 4.5, dmg: 90, burn: 1 } });
K('car_sport2', 'car_sport2', { mat: 'metal', hp: 160, w: 1.87, d: 3.93, h: 1.2, cover: true, boom: { r: 4.5, dmg: 90, burn: 1 } });
def('car_burnt', { w: 1.8, d: 4.2, h: 1.4, mat: 'metal', hp: 0, cover: true }, () => { B(1.8, .7, 4.2, 0, .45, 0, 'rust'); B(1.6, .5, 2, 0, 1.05, -.2, 'rust'); B(1.62, .35, 1.9, 0, 1.05, -.2, null, 0x0a0a0a); });
def('truck', { w: 2.5, d: 8, h: 3.2, mat: 'metal', hp: 0, cover: true }, () => { B(2.5, 2.6, 5.6, 0, 1.9, -1.1, 'corrugated', 0xc8c8c0, { tile: 1.5 }); B(2.4, 1.8, 2, 0, 1.5, 2.9, null, 0x8a3a24); B(2.42, .8, .1, 0, 2.0, 3.92, 'glass', 0x2a3a42); B(2.4, .4, 8, 0, .45, 0, 'metal_dark'); for (const z of [-3, -1.8, 2.9]) for (const x of [-1.15, 1.15]) C(.48, .48, .35, x, .48, z, null, 0x141414, { rz: Math.PI / 2, seg: 8 }); });
def('bus', { w: 2.6, d: 11, h: 3, mat: 'metal', hp: 0, cover: true }, () => { B(2.6, 2.6, 11, 0, 1.6, 0, 'metal', 0xd8a830, { tile: 2 }); B(2.62, .8, 10, 0, 2.1, 0, 'glass', 0x2a3a42); for (const z of [-3.8, 3.8]) for (const x of [-1.25, 1.25]) C(.5, .5, .35, x, .5, z, null, 0x141414, { rz: Math.PI / 2, seg: 8 }); });
def('guardrail', { w: 4, d: .3, h: .8, mat: 'metal', hp: 0 }, () => { B(4, .3, .06, 0, .6, 0, 'metal', 0xc0c4c8); for (const x of [-1.8, 0, 1.8]) B(.1, .75, .1, x, .375, -.05, 'metal_dark'); });
def('sign', { w: .5, d: .5, h: 2.6, mat: 'metal', hp: 30 }, () => { C(.04, .04, 2.4, 0, 1.2, 0, 'metal'); B(.6, .6, .04, 0, 2.3, 0, null, pick([0xc82a2a, 0x2a5ac8, 0xd8b020]), { ry: Math.PI / 4 * 0 }); });
def('cone', { w: .35, d: .35, h: .55, mat: 'plastic', hp: 4, dyn: true, small: true }, () => { Cone(.16, .5, 0, .27, 0, null, 0xe86a1a); B(.35, .04, .35, 0, .02, 0, null, 0x2a2a2a); });
def('gas_pump', { w: .8, d: .6, h: 1.9, mat: 'metal', hp: 60, boom: { r: 5, dmg: 95, burn: 1 } }, () => { B(.8, 1.7, .6, 0, .85, 0, null, 0xd8d8d0); B(.82, .4, .62, 0, 1.6, 0, null, 0xc82a2a); B(.3, .2, .02, 0, 1.2, .31, 'screen', 0xffffff, { basic: true }); });
def('container', { w: 2.45, d: 6.1, h: 2.6, mat: 'metal', hp: 0, cover: true }, (rng, o) => { const t = o.tex || pick(['container_red', 'container_blue', 'container_green', 'container_orange']); B(2.45, 2.6, 6.1, 0, 1.3, 0, t, 0xffffff, { tile: 1.3 }); B(2.47, .1, 6.12, 0, 2.6, 0, 'metal_dark'); B(2.3, 2.4, .04, 0, 1.25, 3.05, t, 0xd0d0d0); });
def('bollard', { w: .4, d: .4, h: .7, mat: 'metal', hp: 0 }, () => { C(.15, .2, .55, 0, .27, 0, 'metal_dark'); C(.25, .15, .15, 0, .62, 0, 'metal_dark'); });
def('rope_coil', { w: .7, d: .7, h: .25, mat: 'fabric', hp: 10, dyn: true, shape: 'cyl' }, () => { const g = new THREE.TorusGeometry(.25, .1, 5, 10); g.rotateX(Math.PI / 2); part(g, 0, .1, 0, M('fabric', 0xc8b078)); });
def('fish_crate', { w: .7, d: .45, h: .3, mat: 'plastic', hp: 10, dyn: true, loot: .2, lootKind: 'food' }, () => { B(.7, .3, .45, 0, .15, 0, null, 0x2a6ac8); B(.6, .05, .38, 0, .29, 0, 'noise', 0xa8b8c0); });
def('forklift', { w: 1.2, d: 2.6, h: 2.2, mat: 'metal', hp: 0, cover: true }, () => { B(1.2, 1, 1.8, 0, .7, .2, null, 0xd8a020); B(1.1, 1.2, .1, 0, 1.7, .8, 'metal_dark'); B(.1, 2.2, .1, -.4, 1.1, -.8, 'metal_dark'); B(.1, 2.2, .1, .4, 1.1, -.8, 'metal_dark'); B(.15, .05, 1.1, -.3, .08, -1.4, 'metal'); B(.15, .05, 1.1, .3, .08, -1.4, 'metal'); });
def('tree_pine', { w: .6, d: .6, h: 7, mat: 'wood', hp: 0, shape: 'cyl', cover: true }, () => { const h = rand(5, 8); C(.18, .26, h * .5, 0, h * .25, 0, 'bark'); for (let i = 0; i < 4; i++) Cone(1.6 - i * .32, h * .38, 0, h * .3 + i * h * .17, 0, 'pine', 0xffffff, { seg: 7, ry: rand(0, 3) }); });
def('tree_birch', { w: .4, d: .4, h: 7, mat: 'wood', hp: 0, shape: 'cyl', cover: true }, () => { const h = rand(5, 7.5); C(.12, .17, h * .75, 0, h * .37, 0, 'birch', 0xffffff, { seg: 6 }); for (let i = 0; i < 4; i++) S(rand(.8, 1.3), rand(-.5, .5), h * (.62 + i * .1), rand(-.5, .5), 'leaves', 0xc0d080, { det: 0 }); });
def('tree_dead', { w: .5, d: .5, h: 5, mat: 'wood', hp: 0, shape: 'cyl' }, () => { C(.12, .22, 4, 0, 2, 0, 'bark', 0x8a8070); for (let i = 0; i < 4; i++) B(.08, 1.4, .08, 0, 2.6 + i * .4, 0, 'bark', 0x8a8070, { rz: rand(-1, 1), ry: rand(0, 6) }); });
def('bush', { w: 1.2, d: 1.2, h: .9, mat: 'plant', hp: 0, solid: false }, () => { for (let i = 0; i < 3; i++) S(rand(.35, .55), rand(-.35, .35), rand(.3, .5), rand(-.35, .35), 'leaves', 0xffffff); });
def('stump', { w: .6, d: .6, h: .4, mat: 'wood', hp: 0, shape: 'cyl' }, () => { C(.28, .32, .4, 0, .2, 0, 'bark', 0xffffff, { seg: 7 }); C(.27, .27, .02, 0, .41, 0, 'wood', 0xd8b080, { seg: 7 }); });
def('log', { w: 2.2, d: .4, h: .4, mat: 'wood', hp: 60, dyn: true, density: 450 }, () => C(.2, .22, 2.2, 0, .2, 0, 'bark', 0xffffff, { rz: Math.PI / 2, seg: 7 }));
def('rock', { w: 1.4, d: 1.2, h: .9, mat: 'concrete', hp: 0, cover: true }, () => { S(.75, 0, .35, 0, 'rock', 0xffffff, { sy: .7, det: 0, ry: rand(0, 6) }); S(.45, .45, .25, .3, 'rock', 0xd0d0c8); });
def('haystack', { w: 1.6, d: 1.6, h: 1.6, mat: 'fabric', hp: 60, fireable: true }, () => { C(.6, .85, 1.3, 0, .65, 0, 'grass', 0xd8c070, { seg: 8 }); Cone(.65, .6, 0, 1.55, 0, 'grass', 0xd8c070, { seg: 8 }); });
def('well', { w: 1.4, d: 1.4, h: 2.2, mat: 'wood', hp: 0, cover: true }, () => { C(.65, .7, .8, 0, .4, 0, 'logs', 0xffffff, { seg: 8 }); C(.55, .55, .02, 0, .7, 0, 'water'); B(.1, 1.6, .1, -.6, 1.4, 0, 'wood_dark'); B(.1, 1.6, .1, .6, 1.4, 0, 'wood_dark'); B(1.4, .5, 1.3, 0, 2.3, 0, 'wood_dark', 0xffffff, { rz: 0 }); B(1.3, .06, .06, 0, 1.8, 0, 'wood'); });
def('woodpile', { w: 2, d: .9, h: 1.1, mat: 'wood', hp: 90, spill: 'log' }, () => { for (let r = 0; r < 4; r++) for (let i = 0; i < 5 - r; i++) C(.11, .11, .9, -.45 + i * .23 + r * .11, .11 + r * .2, 0, 'bark', 0xffffff, { rx: Math.PI / 2, seg: 6 }); });
def('fence', { w: 2, d: .1, h: 1.3, mat: 'wood', hp: 30 }, () => { B(2, .08, .04, 0, .4, 0, 'wood', 0xa08860); B(2, .08, .04, 0, 1.0, 0, 'wood', 0xa08860); for (let i = 0; i < 8; i++) B(.12, rand(1.1, 1.3), .03, -.9 + i * .26, .62, .03, 'wood', 0xb8a070); });
def('cart_wood', { w: 1.4, d: 2.4, h: 1.1, mat: 'wood', hp: 80, cover: true }, () => { B(1.3, .5, 2, 0, .8, 0, 'wood'); for (const z of [-.6, .6]) C(.45, .45, .08, -.72, .45, z, 'wood_dark', 0xffffff, { rz: Math.PI / 2, seg: 8 }); for (const z of [-.6, .6]) C(.45, .45, .08, .72, .45, z, 'wood_dark', 0xffffff, { rz: Math.PI / 2, seg: 8 }); B(.08, .08, 1.6, -.2, .6, 1.8, 'wood'); B(.08, .08, 1.6, .2, .6, 1.8, 'wood'); });
def('tent', { w: 2.4, d: 2.6, h: 1.6, mat: 'fabric', hp: 50 }, () => { const g = new THREE.CylinderGeometry(0, 1.3, 2.6, 3, 1, true); g.rotateX(Math.PI / 2); g.rotateZ(Math.PI); g.translate(0, .8, 0); part(g, 0, 0, 0, M('fabric', 0x5a6a3a, { side: 'double' })); });
def('scarecrow', { w: .8, d: .3, h: 1.9, mat: 'fabric', hp: 15, dyn: true }, () => { B(.06, 1.9, .06, 0, .95, 0, 'wood'); B(1.2, .06, .06, 0, 1.45, 0, 'wood'); B(.5, .6, .25, 0, 1.3, 0, 'fabric', 0x8a6a4a); S(.16, 0, 1.75, 0, 'fabric', 0xd8c890); Cone(.25, .25, 0, 1.95, 0, 'grass', 0xd8c070); });
def('kiosk', { w: 2.5, d: 2, h: 2.6, mat: 'metal', hp: 0, cover: true }, () => { B(2.5, 2.4, 2, 0, 1.2, 0, 'metal', 0x4a7a5a); B(2.3, 1, .02, 0, 1.5, 1.01, 'glass', 0x6a8a9a); B(2.6, .2, 2.1, 0, 2.5, 0, 'metal_dark'); B(2, .3, .02, 0, 2.2, 1.02, null, 0xd8d0a0, { basic: true }); });
def('bus_stop', { w: 3, d: 1.4, h: 2.5, mat: 'metal', hp: 0 }, () => { B(3, .1, 1.4, 0, 2.4, 0, 'metal_dark'); B(3, 2.3, .05, 0, 1.2, -.65, 'glass', 0x6a8a9a); for (const x of [-1.45, 1.45]) B(.08, 2.4, .08, x, 1.2, -.6, 'metal_dark'); B(2.4, .06, .4, 0, .45, -.4, 'wood'); });
def('dumpster', { w: 1.9, d: 1.1, h: 1.3, mat: 'metal', hp: 0, cover: true, loot: .3 }, () => { B(1.9, 1.1, 1.1, 0, .65, 0, 'metal', 0x3a5a3a); B(1.95, .08, 1.15, 0, 1.25, 0, 'metal_dark', 0xffffff, { rx: -.15 }); for (const x of [-.8, .8]) C(.08, .08, .06, x, .08, .45, null, 0x111111, { rz: Math.PI / 2 }); });
def('swing', { w: 2.4, d: 1.4, h: 2.3, mat: 'metal', hp: 0, solid: false }, () => { for (const x of [-1.15, 1.15]) { B(.06, 2.4, .06, x, 1.1, -.5, 'rust', 0xffffff, { rx: .25 }); B(.06, 2.4, .06, x, 1.1, .5, 'rust', 0xffffff, { rx: -.25 }); } B(2.4, .06, .06, 0, 2.25, 0, 'rust'); B(.6, .05, .25, 0, .5, 0, 'wood'); B(.02, 1.7, .02, -.28, 1.38, 0, 'metal'); B(.02, 1.7, .02, .28, 1.38, 0, 'metal'); });
def('scaffold', { w: 2.5, d: 1.2, h: 4, mat: 'metal', hp: 0, cover: true }, () => { for (const x of [-1.2, 1.2]) for (const z of [-.55, .55]) B(.06, 4, .06, x, 2, z, 'metal', 0xc8c8c8); for (const y of [.1, 2, 3.9]) { B(2.5, .05, 1.2, 0, y, 0, 'wood', 0xc8a070); } for (const y of [1, 3]) B(2.6, .05, .05, 0, y, .56, 'metal'); B(3, .05, .05, 0, 1, -.56, 'metal', 0xc8c8c8, { rz: .6 }); });
def('mixer', { w: 1.4, d: 2, h: 1.7, mat: 'metal', hp: 120 }, () => { B(1.2, .3, 1.8, 0, .55, 0, 'metal', 0xd88a20); C(.55, .35, 1.1, 0, 1.25, .2, 'metal', 0xd88a20, { rx: -.8, seg: 8 }); for (const x of [-.6, .6]) C(.3, .3, .15, x, .3, -.5, null, 0x141414, { rz: Math.PI / 2 }); });
def('rebar', { w: 3, d: .6, h: .3, mat: 'metal', hp: 0, low: true }, () => { for (let i = 0; i < 9; i++) B(3, .03, .03, rand(-.1, .1), .05 + (i % 3) * .05, -.25 + Math.floor(i / 3) * .25, 'rust'); });
def('ibeam', { w: 4, d: .3, h: .3, mat: 'metal', hp: 0, dyn: true, density: 3000 }, () => { B(4, .03, .3, 0, .015, 0, 'rust'); B(4, .03, .3, 0, .285, 0, 'rust'); B(4, .27, .03, 0, .15, 0, 'rust'); });
def('cpipe', { w: 1.4, d: 2.2, h: 1.4, mat: 'concrete', hp: 0, cover: true }, () => { C(.7, .7, 2.2, 0, .7, 0, 'concrete', 0xffffff, { rx: Math.PI / 2, seg: 10, open: true }); C(.55, .55, 2.2, 0, .7, 0, 'concrete_dark', 0xffffff, { rx: Math.PI / 2, seg: 10, open: true }); });
def('bricks', { w: 1.1, d: 1.1, h: 1, mat: 'concrete', hp: 100, cover: true }, () => { PROPS.pallet.build(); for (let r = 0; r < 4; r++) B(1, .2, 1, 0, .25 + r * .21, 0, 'brick', 0xffffff, { tile: .5 }); });
def('portapotty', { w: 1.1, d: 1.1, h: 2.3, mat: 'plastic', hp: 60 }, () => { B(1.1, 2.2, 1.1, 0, 1.1, 0, null, 0x2a6ac8); B(1.15, .15, 1.15, 0, 2.25, 0, null, 0xd8d8d8); B(.08, .3, .05, .35, 1.2, .56, null, 0x2a2a2a); });
def('wheelbarrow', { w: .7, d: 1.5, h: .7, mat: 'metal', hp: 25, dyn: true }, () => { B(.6, .3, .8, 0, .5, .1, 'metal', 0x3a7a3a); C(.17, .17, .08, 0, .17, .6, null, 0x141414, { rz: Math.PI / 2 }); B(.04, .04, 1, -.25, .45, -.45, 'metal_dark'); B(.04, .04, 1, .25, .45, -.45, 'metal_dark'); });
def('trailer', { w: 2.5, d: 6, h: 2.7, mat: 'metal', hp: 0, cover: true }, () => { B(2.5, 2.5, 6, 0, 1.45, 0, 'corrugated', 0xd8d4c8, { tile: 1.5 }); B(.02, .8, 1.2, 1.26, 1.7, -1, 'glass', 0x3a4a52); B(.02, 2, .9, 1.26, 1.2, 1.8, 'metal', 0x6a6a6a); for (const z of [-2.5, 2.5]) B(.3, .2, .3, 0, .1, z, 'concrete'); });
def('ac_unit', { w: 1.2, d: 1, h: 1, mat: 'metal', hp: 80, emit: 'generator' }, () => { B(1.2, 1, 1, 0, .5, 0, 'metal', 0xb8bcc0); C(.35, .35, .04, 0, 1.01, 0, null, 0x2a2a2a, { seg: 10 }); });
def('water_tank', { w: 2.4, d: 2.4, h: 3.6, mat: 'metal', hp: 0, cover: true }, () => { C(1.1, 1.1, 2.2, 0, 2.3, 0, 'rust', 0xffffff, { seg: 10 }); Cone(1.15, .5, 0, 3.6, 0, 'metal_dark', 0xffffff, { seg: 10 }); for (const [x, z] of [[-.8, -.8], [.8, -.8], [-.8, .8], [.8, .8]]) B(.1, 1.2, .1, x, .6, z, 'metal_dark'); });
def('antenna', { w: .5, d: .5, h: 4, mat: 'metal', hp: 0, solid: false }, () => { C(.04, .06, 4, 0, 2, 0, 'metal'); for (let i = 0; i < 3; i++) B(.9 - i * .2, .03, .03, 0, 2.5 + i * .5, 0, 'metal'); B(.08, .08, .08, 0, 4.02, 0, null, 0xff2020, { basic: true }); });
def('hospital_bed', { w: 1, d: 2.1, h: .9, mat: 'metal', hp: 80, dyn: false }, () => { B(.95, .15, 2, 0, .6, 0, 'fabric', 0xd8d8d0); for (const [x, z] of [[-.42, -.92], [.42, -.92], [-.42, .92], [.42, .92]]) B(.04, .55, .04, x, .28, z, 'metal'); B(.95, .5, .04, 0, .85, -1, 'metal'); });
def('gas_mask_rack', { w: 1.2, d: .2, h: 1.2, mat: 'metal', hp: 30, hang: 1, solid: false }, () => { B(1.2, .05, .2, 0, .5, 0, 'metal_dark'); for (let i = 0; i < 4; i++) { S(.11, -.45 + i * .3, .3, .08, null, 0x3a4a3a); C(.04, .04, .08, -.45 + i * .3, .2, .14, null, 0x2a2a2a, { rx: Math.PI / 2 }); } });
def('map_table', { w: 2, d: 1.2, h: .9, mat: 'wood', hp: 70, top: .9 }, () => { B(2, .08, 1.2, 0, .86, 0, 'wood_dark'); B(1.8, .01, 1.0, 0, .905, 0, 'paper' in {} ? null : null, 0xc8c098); for (const [x, z] of [[-.9, -.5], [.9, -.5], [-.9, .5], [.9, .5]]) B(.08, .84, .08, x, .42, z, 'wood_dark'); });
def('mattress', { w: 1, d: 2, h: .2, mat: 'fabric', hp: 30, low: true }, () => B(.95, .18, 1.95, 0, .09, 0, 'fabric', 0xb8b0a0, { tile: .5 }));
def('icon_corner', { w: .4, d: .2, h: .5, mat: 'wood', hp: 4, hang: 1.6, solid: false }, () => { B(.35, .45, .03, 0, .22, 0, null, 0xb08a3a); B(.25, .32, .01, 0, .22, .02, null, 0x6a3a1a); });
def('carpet_wall', { w: 2, d: .05, h: 1.4, mat: 'fabric', hp: 0, hang: .8, solid: false }, () => B(2, 1.4, .02, 0, .7, 0, 'carpet_red', 0xffffff, { tile: 2 }));
def('poster', { w: .6, d: .02, h: .8, mat: 'paper', hp: 0, hang: 1.3, solid: false }, () => B(.6, .8, .01, 0, .4, 0, null, pick([0xc8a878, 0xa83a2a, 0x3a5a8a, 0x8a8a30])));
def('ceiling_lamp', { w: .3, d: 1.2, h: .1, mat: 'glass', hp: 3, solid: false, ceil: true }, () => { B(.3, .06, 1.2, 0, 0, 0, 'metal'); B(.22, .03, 1.1, 0, -.04, 0, null, 0xfff8e0, { basic: true }); });
def('hanging_bulb', { w: .2, d: .2, h: .6, mat: 'glass', hp: 2, solid: false, ceil: true }, () => { B(.01, .5, .01, 0, .25, 0, null, 0x111111); S(.07, 0, -.05, 0, null, 0xfff0c0, { basic: true }); });
def('safe', { w: .7, d: .7, h: .9, mat: 'metal', hp: 0, interact: 'safe' }, () => { B(.7, .9, .7, 0, .45, 0, 'metal_dark', 0x5a5a5a); C(.1, .1, .04, .1, .5, .36, 'metal', 0xc8a020, { rx: Math.PI / 2 }); });
def('altar', { w: 1.2, d: .8, h: 1, mat: 'concrete', hp: 0, interact: 'altar', light: { y: 1.3, col: 0xff3030, i: 1.4, d: 6, flicker: 1 } }, () => { B(1.2, 1, .8, 0, .5, 0, 'concrete_dark'); B(1.3, .1, .9, 0, 1.03, 0, 'marble', 0x8a2a2a); for (const x of [-.45, .45]) { C(.04, .05, .2, x, 1.18, 0, null, 0xe8e0c8); S(.03, x, 1.3, 0, null, 0xffa040, { basic: true }); } });
def('pedestal', { w: .8, d: .8, h: 1, mat: 'concrete', hp: 0, interact: 'pedestal' }, () => { B(.8, .9, .8, 0, .45, 0, 'marble'); B(.9, .1, .9, 0, .95, 0, 'marble', 0xc8c0b0); });
def('workbench', { w: 2, d: .9, h: 1.4, mat: 'wood', hp: 0, interact: 'forge', light: { y: 1.6, col: 0xffa040, i: 1.4, d: 5 } }, () => { B(2, .08, .9, 0, .9, 0, 'wood_dark'); for (const [x, z] of [[-.9, -.38], [.9, -.38], [-.9, .38], [.9, .38]]) B(.08, .9, .08, x, .45, z, 'metal_dark'); B(2, .8, .05, 0, 1.3, -.43, 'metal', 0x6a6a6a); B(.3, .3, .3, .6, 1.1, 0, 'metal', 0x8a3a2a); B(.06, .5, .06, -.5, 1.2, -.3, 'metal'); });
def('aug_station', { w: 1.4, d: 1, h: 2.4, mat: 'metal', hp: 0, interact: 'augment', light: { y: 2, col: 0x60ffd0, i: 1.5, d: 5 } }, () => { B(1.4, .3, 1, 0, .15, 0, 'metal_dark'); B(.3, 2.2, .3, -.55, 1.2, -.35, 'metal'); B(.3, 2.2, .3, .55, 1.2, -.35, 'metal'); B(1.4, .3, .6, 0, 2.3, -.2, 'metal'); B(.8, 1.6, .02, 0, 1.2, -.45, 'screen', 0xffffff, { basic: true }); });
def('mystery_box', { w: 1, d: .7, h: .7, mat: 'wood', hp: 0, interact: 'mystery', light: { y: 1, col: 0xc8a2ff, i: 1, d: 4, flicker: 1 } }, () => { B(1, .6, .7, 0, .3, 0, 'crate', 0xc8a2ff, { tile: .7 }); B(1.02, .12, .72, 0, .62, 0, 'metal', 0x8a6ac8); });
def('info_terminal', { w: .9, d: .5, h: 1.8, mat: 'metal', hp: 0, interact: 'terminal', light: { y: 1.35, col: 0x60c8ff, i: 0.9, d: 3.5, z: .4 } }, () => { B(.9, .1, .5, 0, .05, 0, 'metal_dark'); B(.8, 1.7, .35, 0, .9, -.05, 'metal', 0x4a5a66); B(.64, .82, .02, 0, 1.32, .135, 'screen', 0xffffff, { basic: true }); B(.66, .06, .03, 0, 1.78, .13, null, 0x60c8ff, { basic: true }); B(.3, .16, .02, 0, .62, .135, null, 0x1a2a34); });

// ---------------------------------------------------------------- кибер 2050-го: чёрное с золотом, янтарные экраны, неон
// настенные смотрят в +z и висят на hang; потолочные (ceil) строятся вниз от нуля
const GOLD = 0xffb030, AMBER = 0xe8a030, CYAN = 0x3ae0ff, RED = 0xff3a2a, GRA = 0x2a2b30;
const NEONS = [0x3ae0ff, 0xff3aa8, 0xffb030, 0xc86aff, 0xa8ff3a];
// экран: плоскость с картинкой целиком (UV 0..1), светится сама; add — голограмма (прибавляет свет)
function Q(w, h, x, y, z, tex, col = 0xffffff, o = {}) { part(new THREE.PlaneGeometry(w, h), x, y, z, M(tex, col, o.add ? { basic: true, blending: 'add', side: 'double' } : { basic: true }), o); }
const GL = (col) => ({ basic: true, m: M(null, col, { basic: true }) });
const HOLO = (col) => M(null, col, { basic: true, blending: 'add', side: 'double' });
def('keypad', { w: .2, d: .06, h: .28, mat: 'electro', hp: 10, hang: 1.2, solid: false }, () => { B(.2, .28, .04, 0, .14, .02, 'metal_dark', GRA); Q(.17, .24, 0, .145, .041, 'keypad'); B(.03, .015, .01, .07, .27, .042, null, pick([0x30ff60, RED]), { basic: true }); });
def('card_reader', { w: .12, d: .05, h: .2, mat: 'electro', hp: 8, hang: 1.15, solid: false }, () => { B(.12, .2, .04, 0, .1, .02, 'carbon', 0xffffff); B(.08, .012, .012, 0, .16, .042, null, 0x050505); B(.07, .02, .01, 0, .06, .042, null, pick([0x30ff60, RED, AMBER]), { basic: true }); B(.1, .006, .01, 0, .02, .042, null, GOLD, { basic: true }); });
def('door_panel', { w: .36, d: .06, h: .5, mat: 'electro', hp: 15, hang: 1.0, solid: false }, () => { B(.36, .5, .05, 0, .25, .025, 'carbon'); Q(.28, .22, 0, .34, .051, pick(['screen_amber', 'screen_cyan'])); for (let i = 0; i < 4; i++) B(.05, .04, .015, -.11 + i * .073, .14, .055, null, i === 3 ? RED : AMBER, { basic: true }); B(.34, .012, .01, 0, .03, .052, null, GOLD, { basic: true }); });
def('terminal_wall', { w: 1.3, d: .12, h: .9, mat: 'electro', hp: 30, hang: 1.05, solid: false, light: { y: .45, col: AMBER, i: .9, d: 4, z: .5 } }, () => { B(1.3, .9, .08, 0, .45, .04, 'carbon'); Q(1.16, .76, 0, .45, .081, pick(['screen_amber', 'screen_amber', 'screen_cyan'])); B(1.2, .03, .04, 0, -.02, .06, null, GOLD, { basic: true }); for (const k of [-1, 1]) { B(.12, .02, .02, k * .59, .89, .09, null, GOLD, { basic: true }); B(.02, .12, .02, k * .64, .84, .09, null, GOLD, { basic: true }); } });
def('terminal_kiosk', { w: .8, d: .7, h: 1.45, mat: 'electro', hp: 0, interact: 'terminal', light: { y: 1.2, col: AMBER, i: 1, d: 4, z: .35 } }, () => {
  B(.7, .08, .6, 0, .04, 0, 'metal_dark'); B(.3, 1.0, .3, 0, .55, -.1, 'carbon'); for (const k of [-1, 1]) B(.02, .9, .02, k * .16, .55, .06, null, GOLD, { basic: true });
  // наклонная голова: точки на ней — поворотом локальных (y, z) на угол th вокруг X
  const th = -.55, rot = (y, z) => [y * Math.cos(th) - z * Math.sin(th), y * Math.sin(th) + z * Math.cos(th)];
  B(.8, .55, .08, 0, 1.2, .02, 'carbon', 0xffffff, { rx: th });
  { const [y, z] = rot(0, .042); Q(.7, .45, 0, 1.2 + y, .02 + z, 'screen_amber', 0xffffff, { rx: th }); }
  for (const ly of [-.28, .28]) { const [y, z] = rot(ly, .045); B(.82, .02, .02, 0, 1.2 + y, .02 + z, null, GOLD, { basic: true, rx: th }); }
  B(.6, .04, .25, 0, .95, .22, 'metal_dark', 0x3a3b40, { rx: -.15 }); B(.5, .01, .18, 0, .975, .22, null, 0x6a4a18, { basic: true, rx: -.15 });
});
def('holo_table', { w: 1.2, d: 1.2, h: 1.5, mat: 'electro', hp: 0, light: { y: 1.1, col: CYAN, i: 1.3, d: 5 } }, () => {
  C(.45, .55, .75, 0, .375, 0, 'carbon', 0xffffff, { seg: 6 }); C(.58, .58, .05, 0, .78, 0, null, 0xffffff, { seg: 6, m: M(null, CYAN, { basic: true }) });
  C(.05, .5, .55, 0, 1.1, 0, null, 0xffffff, { seg: 6, open: true, m: HOLO(0x1a6a80) });
  for (let i = 0; i < 5; i++) B(.1, .12 + RNG() * .35, .1, -.25 + (i % 3) * .2, 1.0, -.15 + Math.floor(i / 3) * .25, null, 0xffffff, { m: HOLO(0x2a90b0) });
  part(new THREE.TorusGeometry(.42, .01, 4, 24), 0, 1.35, 0, HOLO(0x3ae0ff), { rx: Math.PI / 2 });
});
def('server_neon', { w: .7, d: .9, h: 2.1, mat: 'electro', hp: 90, emit: 'server', light: { y: 1.4, col: CYAN, i: .7, d: 3, z: .55 } }, () => {
  const nc = pick([CYAN, CYAN, GOLD]); B(.7, 2.1, .9, 0, 1.05, 0, 'carbon'); B(.6, 1.9, .02, 0, 1.05, .451, null, 0x08090c);
  for (const k of [-1, 1]) B(.02, 1.95, .02, k * .33, 1.05, .46, null, nc, { basic: true });
  for (let i = 0; i < 12; i++) { B(.5, .02, .01, 0, .2 + i * .15, .462, null, 0x16171c); B(.02, .02, .01, -.2 + (i % 4) * .04, .2 + i * .15, .468, null, pick([0x30ff60, GOLD, CYAN, RED]), { basic: true }); }
});
def('hex_light', { w: 1.1, d: .08, h: 1, mat: 'glass', hp: 10, hang: 1.6, solid: false, light: { y: .5, col: GOLD, i: 1.1, d: 5, z: .5 } }, () => {
  const R = .17, cells = [[0, 0], [1, 0], [-1, 0], [.5, .866], [-.5, .866], [.5, -.866], [-.5, -.866]];
  for (const [cx, cy] of cells) { const x = cx * R * 1.8, y = .5 + cy * R * 1.8; C(R, R, .03, x, y, .015, null, 0xffffff, { seg: 6, rx: Math.PI / 2, m: M(null, 0x111114) }); C(R * .82, R * .82, .03, x, y, .03, null, 0xffffff, { seg: 6, rx: Math.PI / 2, m: M(null, RNG() < .75 ? GOLD : 0x6a4a14, { basic: true }) }); }
});
def('tri_lamp', { w: 1.2, d: 1.05, h: .12, mat: 'glass', hp: 5, solid: false, ceil: true, light: { y: -.3, col: 0xffd890, i: 1.5, d: 9 } }, () => {
  C(.62, .62, .04, 0, -.02, 0, null, 0xffffff, { seg: 3, m: M('metal_dark', 0xffffff) }); C(.5, .5, .02, 0, -.05, 0, null, 0xffffff, { seg: 3, m: M(null, 0xffe0a0, { basic: true }) });
  C(.2, .2, .025, 0, -.055, 0, null, 0xffffff, { seg: 3, m: M(null, 0x1a1a1c) });
});
def('light_strip', { w: .12, d: 2.4, h: .06, mat: 'glass', hp: 4, solid: false, ceil: true, light: { y: -.2, col: 0xffc860, i: 1.1, d: 7 } }, () => { B(.12, .04, 2.4, 0, -.02, 0, 'metal_dark'); B(.07, .02, 2.3, 0, -.045, 0, null, 0xffc860, { basic: true }); });
def('sec_camera', { w: .3, d: .45, h: .25, mat: 'electro', hp: 8, hang: 2.5, solid: false }, () => {
  B(.12, .12, .04, 0, 0, .02, 'metal_dark'); B(.04, .04, .2, 0, -.02, .12, 'metal_dark'); B(.16, .13, .3, 0, -.08, .28, 'metal', 0xd8d8d0, { rx: .35 });
  C(.04, .04, .04, 0, -.14, .43, null, 0xffffff, { rx: Math.PI / 2 - .35, m: M(null, 0x050508) }); B(.02, .02, .01, .05, -.05, .42, null, RED, { basic: true });
});
def('ad_screen', { w: 1.3, d: .12, h: 2.4, mat: 'electro', hp: 0, hang: .6, solid: false, light: { y: 1.2, col: GOLD, i: 1.2, d: 6, z: .6 } }, () => { B(1.3, 2.4, .1, 0, 1.2, .05, 'carbon'); Q(1.16, 2.26, 0, 1.2, .101, 'ad_cyber'); for (const k of [-1, 1]) B(.02, 2.36, .02, k * .62, 1.2, .1, null, GOLD, { basic: true }); });
def('cyber_pillar', { w: .7, d: .7, h: 3.2, mat: 'concrete', hp: 0, light: { y: 2.6, col: GOLD, i: .8, d: 4, z: .5 } }, () => {
  B(.7, 3.2, .7, 0, 1.6, 0, 'carbon'); B(.74, .9, .74, 0, 1.6, 0, 'hex_gold', 0x9a9a9a, { tile: .74, basic: true });
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B(.03, 3.1, .03, x * .35, 1.6, z * .35, null, GOLD, { basic: true });
  B(.74, .03, .74, 0, 2.08, 0, null, GOLD, { basic: true }); B(.74, .03, .74, 0, 1.12, 0, null, GOLD, { basic: true });
});
def('aug_chair', { w: 1.1, d: 1.7, h: 2.3, mat: 'metal', hp: 0, light: { y: 2.0, col: CYAN, i: 1.3, d: 5 } }, () => {
  B(.8, .35, 1.2, 0, .175, 0, 'carbon'); B(.7, .12, .9, 0, .5, .15, 'fabric', 0x2a2a30); B(.7, .9, .12, 0, .9, -.4, 'fabric', 0x2a2a30, { rx: .35 }); B(.22, .3, .1, 0, 1.4, -.55, 'fabric', 0x2a2a30, { rx: .35 });
  for (const k of [-1, 1]) { B(.08, .06, .7, k * .42, .66, .1, 'metal_dark'); B(.02, .02, .65, k * .42, .7, .1, null, CYAN, { basic: true }); }
  B(.12, 2.2, .12, 0, 1.1, -.75, 'carbon'); B(.12, .1, .9, 0, 2.2, -.35, 'carbon');
  part(new THREE.TorusGeometry(.38, .03, 6, 20), 0, 1.95, .05, M(null, CYAN, { basic: true }), { rx: Math.PI / 2 });
  part(new THREE.TorusGeometry(.38, .015, 4, 20), 0, 1.75, .05, HOLO(0x2ab8d0), { rx: Math.PI / 2 });
});
def('cables', { w: 2, d: .6, h: .1, mat: 'rubber', hp: 0, solid: false, flat: true }, () => { for (let i = 0; i < 5; i++) C(.025 + RNG() * .02, .025 + RNG() * .02, 2, 0, .03, -.24 + i * .12, null, pick([0x111111, 0x1a1a1a, 0x8a6a1a, 0x1a2a3a]), { rz: Math.PI / 2, seg: 5 }); });
def('vent_hex', { w: .8, d: .05, h: .7, mat: 'metal', hp: 20, hang: .4, solid: false }, () => { B(.86, .76, .03, 0, .35, .015, 'metal_dark'); B(.8, .7, .03, 0, .35, .03, 'hex_panel', 0xffffff, { tile: .8 }); });
def('laser_fence', { w: 2.2, d: .2, h: 1.2, mat: 'metal', hp: 0, solid: false, light: { y: .6, col: RED, i: .6, d: 3 } }, () => {
  for (const k of [-1, 1]) { B(.12, 1.2, .12, k * 1.05, .6, 0, 'carbon'); B(.04, 1, .04, k * .98, .6, 0, null, RED, { basic: true }); }
  for (let i = 0; i < 4; i++) B(2, .012, .012, 0, .2 + i * .27, 0, null, 0xffffff, { m: HOLO(0xff2a2a) });
});
def('neon_arrow', { w: 1, d: .06, h: .5, mat: 'glass', hp: 6, hang: 2.1, solid: false, light: { y: .25, col: 0x3ae0ff, i: .8, d: 4, z: .4 } }, () => {
  const c = pick(NEONS), gl = { basic: true }; B(.6, .05, .04, -.15, .25, .03, null, c, gl);
  B(.32, .05, .04, .23, .36, .03, null, c, { ...gl, rz: -Math.PI / 4 }); B(.32, .05, .04, .23, .14, .03, null, c, { ...gl, rz: Math.PI / 4 }); B(1, .5, .02, 0, .25, .005, null, 0x0a0a0e);
});
def('neon_frame', { w: 2.8, d: .08, h: 3.1, mat: 'glass', hp: 10, hang: 0, solid: false, light: { y: 2.9, col: GOLD, i: 1, d: 5, z: .5 } }, () => {
  const c = pick([GOLD, GOLD, CYAN]); for (const k of [-1, 1]) { B(.06, 2.9, .05, k * 1.35, 1.45, .03, null, c, { basic: true }); B(.16, 3.0, .03, k * 1.35, 1.5, .01, 'carbon'); }
  B(2.76, .06, .05, 0, 2.92, .03, null, c, { basic: true }); for (let i = -2; i <= 2; i++) B(.2, .04, .04, i * .32, 3.05, .03, null, c, { basic: true, rz: i % 2 ? .6 : -.6 });
});
def('data_pylon', { w: .6, d: .6, h: 2.3, mat: 'electro', hp: 60, light: { y: 1.3, col: CYAN, i: 1, d: 4 } }, () => {
  C(.3, .34, 2.1, 0, 1.05, 0, 'carbon', 0xffffff, { seg: 6 }); C(.36, .36, .1, 0, 2.15, 0, null, 0xffffff, { seg: 6, m: M(null, GOLD, { basic: true }) });
  for (let i = 0; i < 3; i++) B(.04, 1.6, .02, Math.sin(i * 2.094) * .3, 1.1, Math.cos(i * 2.094) * .3, null, CYAN, { basic: true, ry: i * 2.094 });
});
def('hex_wall', { w: 2, d: .06, h: 2.6, mat: 'metal', hp: 0, hang: 0, solid: false }, () => { B(2, 2.6, .04, 0, 1.3, .02, 'hex_gold', 0x8a8a8a, { tile: 1, basic: true }); B(2, .04, .05, 0, .08, .04, null, GOLD, { basic: true }); B(2, .03, .05, 0, 2.5, .04, null, GOLD, { basic: true }); });
def('holo_sign', { w: 1.6, d: .05, h: .9, mat: 'glass', hp: 0, hang: 2.1, solid: false, light: { y: .45, col: CYAN, i: 1, d: 5, z: .4 } }, () => { Q(1.5, .8, 0, .45, .02, 'screen_cyan', 0xffffff, { add: true }); for (const y of [.03, .87]) B(1.56, .02, .02, 0, y, .02, null, 0xffffff, { m: HOLO(0x3ae0ff) }); });
def('neon_kanji', { w: .5, d: .06, h: 1.6, mat: 'glass', hp: 6, hang: 1.6, solid: false, light: { y: .8, col: 0xff3aa8, i: 1, d: 5, z: .4 } }, () => {
  const c = pick(NEONS); B(.5, 1.6, .03, 0, .8, .015, null, 0x0a0a0e);
  for (let i = 0; i < 4; i++) { const y = .25 + i * .38; B(.3, .04, .03, 0, y + .12, .04, null, c, { basic: true }); B(.04, .26, .03, -.08 + (i % 2) * .16, y, .04, null, c, { basic: true }); B(.22, .04, .03, 0, y - .1, .04, null, c, { basic: true }); }
  for (const k of [-1, 1]) B(.03, 1.56, .03, k * .235, .8, .04, null, c, { basic: true });
});
def('nest', { w: 1.6, d: 1.6, h: 1.8, mat: 'electro', hp: 0, interact: 'nest' }, () => { S(.8, 0, .7, 0, 'rust', 0x8a3a3a, { det: 1, sy: 1.1 }); for (let i = 0; i < 6; i++) B(.08, 1.2, .08, Math.cos(i) * .5, 1.2, Math.sin(i) * .5, 'metal_dark', 0xffffff, { rz: Math.cos(i) * .5, rx: Math.sin(i) * .5 }); S(.25, 0, 1.4, 0, null, 0xff3030, { basic: true }); });

// ---------------------------------------------------------------- оружие как предмет: те же модели, что в руках у Санко
// gun_<id> — лежит на боку (стол, пол, ящик); gunw_<id> — висит на стене боком к комнате, на двух крючках. Декор: не мешает ходить, не ломается
for (const id of Object.keys(GUNS)) {
  def('gun_' + id, { w: .9, d: .3, h: .12, mat: 'metal', hp: 0, solid: false, gun: id, pose: 'lie' }, null);
  def('gunw_' + id, { w: .9, d: .14, h: .35, mat: 'metal', hp: 0, solid: false, hang: 1.4, gun: id, pose: 'wall' }, null);
}
const _gb = new THREE.Box3();
function gunProp(id, pose) {
  const { obj } = gunModel(id);   // дуло в +Z, верх +Y, pivot — рукоять
  const yaw = new THREE.Group(); yaw.add(obj); yaw.rotation.y = Math.PI / 2;   // дуло в +X, бок смотрит в ±Z
  const roll = new THREE.Group(); roll.add(yaw); if (pose === 'lie') roll.rotation.x = -Math.PI / 2;   // на бок: бок смотрит вверх
  const g = new THREE.Group(); g.add(roll); g.updateMatrixWorld(true);
  _gb.setFromObject(roll); const c = _gb.getCenter(new THREE.Vector3());
  roll.position.set(-c.x, -_gb.min.y, -c.z);   // по центру, низом на поверхность
  if (pose === 'wall') {
    // два крючка от стены (сзади, −Z) под стволом
    const len = _gb.max.x - _gb.min.x, back = -(_gb.max.z - _gb.min.z) / 2 - 0.03, hm = new THREE.MeshLambertMaterial({ color: 0x2a2826 });
    for (const k of [-0.28, 0.28]) { const hk = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, (_gb.max.z - _gb.min.z) + 0.06), hm); hk.position.set(k * len, 0.012, 0); g.add(hk); const st = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.02), hm); st.position.set(k * len, 0.03, back); g.add(st); }
  }
  return g;
}

// ---------------------------------------------------------------- экземпляр
export const CAR_MODELS = [['car_sedan', 'Седан'], ['car_hatch', 'Хэтчбек'], ['car_taxi', 'Такси'], ['car_suv', 'Внедорожник'], ['car_sport', 'Спорткар'], ['car_sport2', 'Спорткар 2'], ['car_police', 'Полиция'], ['box', 'Коробочная (старая)']];
// at — место предмета: от него (или от o.seed) зависит, какая модель выпадет — при пересборке та же
export function buildProp(id, o = {}, at = null) {
  const d = PROPS[id]; if (!d) { console.warn('prop?', id); return null; }
  if (d.gun) { const g = gunProp(d.gun, d.pose); g.userData.prop = id; return g; }
  let obj;
  if (d.ks && o.model !== 'box') {
    let kid = o.model && d.ks.some((k) => k[0] === o.model) ? o.model : null;
    if (!kid) {
      const s = o.seed != null ? +o.seed : at ? at.x * 12.9898 + at.z * 78.233 : RNG() * 1e5, u = Math.abs(Math.sin(s * 1.7 + 0.3) * 43758.5453) % 1;
      let w = u * d.ks.reduce((a, k) => a + k[1], 0); kid = d.ks[d.ks.length - 1][0]; for (const [k, kw] of d.ks) { w -= kw; if (w <= 0) { kid = k; break; } }
    }
    const m = furniture(kid);
    if (m) { const g = new THREE.Group(); g.add(m); g.userData.prop = id; return g; }
  }
  if (d.k) {
    obj = furniture(d.k);
    if (!obj) return null;
    const holder = new THREE.Group(); holder.add(obj); obj.rotation.y = (d.kr || 0); obj = holder;
  } else {
    d.build(RNG, o);
    obj = bake();
  }
  const g = obj.isGroup ? obj : (() => { const gg = new THREE.Group(); gg.add(obj); return gg; })();
  g.userData.prop = id;
  return g;
}
