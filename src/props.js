// Реквизит: процедурные низкополигональные модели + мебель Kenney.
// У каждого предмета — материал (звук и обломки), прочность, физика, лут.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat, tessellate, patchMaterial } from './ps1.js';
import { furniture, ASSETS } from './assets.js';
import { RNG, rand, randi, pick, chance } from './util.js';
import { GUNS, gunModel } from './weapons.js';
import { adFaces, atlasUV, subUV, mapUV, LABELS, POSTERS, atlasN, labelTint, picOf, picRect } from './atlas.js';
import {registerTech,techDetails} from './office-tech.js';
import { registerYard } from './decor-yard.js';
import { tent } from './tent.js';
import { woodland } from './woodland.js';
import { relayChest } from './relay-chest.js';
import { danceTex } from './club.js';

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
// этикетки: края картинки (скруглённые прозрачные углы) срезаны, материал непрозрачный
const lblMat = () => M('atlas_labels', 0xffffff);
// своя этикетка: o.pic (редактор) или o.lbl (код), иначе по зерну предмета (o.ps), иначе случайная своей формы
function lblUV(o, kind) { const i = o.lbl ?? picOf(o, kind, RNG); const r = i == null ? null : atlasUV('labels', i); return r && { ...subUV(r, 0.03, 0.97, 0.07, 0.93), i }; }
function lblCyl(r, h, x, y, z, R) { if (!R) { C(r, r, h, x, y, z, null, 0xa0a0a0, { seg: 10 }); return; } const g = new THREE.CylinderGeometry(r, r, h, 10, 1, true); mapUV(g, R); part(g, x, y, z, lblMat()); }
// коробка: лицевая часть этикетки (слева) — на грани face ('y' — сверху и снизу, 'z' — спереди и сзади), остальные — бок с составом
function lblBox(w, h, d, x, y, z, R, face = 'z', o = {}) {
  if (!R) { B(w, h, d, x, y, z, null, 0xc8b898, o); return; }
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, F = face === 'y' ? [2, 3] : [4, 5];
  const front = subUV(R, 0, 0.62), side = subUV(R, 0.66, 1);
  for (let f = 0; f < 6; f++) { const q = F.includes(f) ? front : side; for (let k = f * 4; k < f * 4 + 4; k++) uv.setXY(k, q.u0 + uv.getX(k) * (q.u1 - q.u0), q.v0 + uv.getY(k) * (q.v1 - q.v0)); }
  part(g, x, y, z, lblMat(), o);
}
function S(r, x, y, z, tex, col = 0xffffff, o = {}) { const g = new THREE.IcosahedronGeometry(r, o.det ?? 0); if (o.sy) g.scale(1, o.sy, 1); if (o.sx) g.scale(o.sx, 1, o.sx); part(g, x, y, z, M(tex, col), o); }
function Cone(r, h, x, y, z, tex, col, o = {}) { part(new THREE.ConeGeometry(r, h, o.seg || 7), x, y, z, M(tex, col), o); }
// Snap can swap the depth order of a panel and its backing at oblique angles.
// Use a cached stable material for both layers without changing shared world materials.
const layered = new Set(['ticket_machine','vending','bus','truck','car','car_burnt','ad_screen',
  'metro_screen','metro_icon','station_sign','poster','poster_big','whiteboard','terminal_wall',
  'terminal_kiosk','evac_terminal','door_panel','keypad','card_reader','info_terminal','gas_pump']);
function bake(id) {
  const stable = layered.has(id) || id.startsWith('fleet_') || P.some(p=>p.geo.isPlaneGeometry || p.geo.type==='PlaneGeometry');
  // группируем по материалу
  const byMat = new Map();
  for (const p of P) { if (!byMat.has(p.m)) byMat.set(p.m, []); byMat.get(p.m).push(p.geo.index ? p.geo.toNonIndexed() : p.geo); }
  const geos = [], mats = [];
  for (const [m, gs] of byMat) {
    for (const g of gs) { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); }
    // длинные трубы и балки режем: иначе текстура на них «плывёт»
    geos.push(mergeGeometries(m.map ? gs.map((g) => tessellate(g, 3)) : gs, false)); const mk = m.userData.mk;
    mats.push(stable && mk && !m.userData.nosnap ? mat(mk.tex,mk.col,{...mk.opts,stable:true}) : m);
  }
  P.length = 0;
  const g = mergeGeometries(geos, true);
  const mesh = new THREE.Mesh(g, mats.length === 1 ? mats[0] : mats);
  return mesh;
}

// ---------------------------------------------------------------- каталог
// поля: w,d,h — габарит; mat; hp (0 = неразрушимо); dyn (физика сразу); solid (коллайдер);
// k — модель Kenney; loot; boom — взрыв {r,dmg}; light; emit; tags
import { devices, deviceModel } from './hackmodels.js';
export const PROPS = {};
for(const [id,[,w,d,h]] of Object.entries(devices))
  def(id,{w,d,h,hp:0,mat:'metal',device:true,solid:!id.startsWith('hack_'),hang:id.startsWith('hack_')?1.2:0},null);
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
// Полотно с утопленной ручкой, просветом у пола и боковыми стойками.
def('wc_door', { w:1.36,d:.08,h:2.12,mat:'wood',hp:35 },()=>{
  B(1.02,1.98,.06,0,1.13,0,'wood',0x577177);
  for(const sign of [-1,1])B(.14,2.12,.08,sign*.61,1.06,0,'metal',0x293638);
  B(.12,.22,.025,.39,1.07,.036,'metal',0xc4c6b7);
  B(.16,.032,.035,.35,1.07,.058,'metal',0x303d40);
});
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
// --- клуб INSOMNIA (assets/club.glb, tools/build_club.py; авторы готовых моделей — docs/club_insomnia.md). Светятся сами, ламп не тратят
K('club_stage', 'club_stage', { mat: 'wood', hp: 0, w: 6.03, d: 2.51, h: .45, top: .45, tags: ['club'] });
K('club_ledwall', 'club_ledwall', { mat: 'electro', hp: 0, w: 4.12, d: .14, h: 2.45, hang: 1.55, solid: false, tags: ['club'] });
K('club_ledside', 'club_ledside', { mat: 'electro', hp: 0, w: 1.32, d: .14, h: 2.45, hang: 1.55, solid: false, tags: ['club'] });
K('club_screen', 'club_screen', { mat: 'electro', hp: 20, w: 1.26, d: .11, h: .74, hang: 1.75, solid: false, tags: ['club'] });
K('club_sub', 'club_sub', { mat: 'electro', hp: 160, w: .56, d: .67, h: 1.1, top: 1.1, tags: ['club'] });
K('club_pa', 'club_pa', { mat: 'electro', hp: 120, w: .73, d: .51, h: .95, tags: ['club'] });
K('club_wedge', 'club_wedge', { mat: 'electro', hp: 40, w: .62, d: .38, h: .33, tags: ['club'] });
K('club_movehead', 'club_movehead', { mat: 'electro', hp: 30, w: .37, d: .37, h: .6, solid: false, tags: ['club'] });
K('club_movehead_hang', 'club_movehead_hang', { mat: 'electro', hp: 30, w: .37, d: .37, h: .6, solid: false, tags: ['club'] });
K('club_par', 'club_par', { mat: 'electro', hp: 20, w: .31, d: .29, h: .55, solid: false, tags: ['club'] });
K('club_laser', 'club_laser', { mat: 'electro', hp: 15, w: .24, d: .34, h: .16, solid: false, small: true, tags: ['club'] });
K('club_truss', 'club_truss', { mat: 'metal', hp: 0, w: 3.0, d: .32, h: .32, solid: false, tags: ['club'] });
K('club_discoball', 'club_discoball', { mat: 'glass', hp: 25, w: .68, d: .68, h: 1.32, solid: false, tags: ['club'] });
K('club_crt', 'club_crt', { mat: 'electro', hp: 20, w: .62, d: .39, h: .75, tags: ['club'] });
K('club_crt_mon', 'club_crt_mon', { mat: 'electro', hp: 18, w: .42, d: .51, h: .51, top: .51, tags: ['club'] });
K('club_booth', 'club_booth', { mat: 'fabric', hp: 0, w: 2.94, d: 2.11, h: 1.24, tags: ['club'] });
K('club_sectional', 'club_sectional', { mat: 'fabric', hp: 160, w: 2.7, d: 2.48, h: .78, tags: ['club'] });
K('club_beanbag', 'club_beanbag', { mat: 'fabric', hp: 40, dyn: true, w: .95, d: .9, h: .62, tags: ['club'] });
// колба кальяна стоит позади габарита (шланги лежат впереди): коллайдер только у колбы
K('club_hookah', 'club_hookah', { mat: 'glass', hp: 15, w: .4, d: .4, h: .94, cz: -0.15, tags: ['club'] });
K('club_barrier', 'club_barrier', { mat: 'metal', hp: 0, w: 1.0, d: 1.45, h: 1.21, tags: ['club'] });
K('club_bar', 'club_bar', { mat: 'wood', hp: 0, w: 2.04, d: .76, h: 1.11, top: 1.11, tags: ['club'] });
K('club_blast_door', 'club_blast_door', { mat: 'metal', hp: 0, w: 1.86, d: .32, h: 2.41, tags: ['club'] });
// стойка диджея — модель автора assets/club/dj_booth.glb (лицом в +Z, в метрах; габарит берётся из модели, fit).
K('club_dj_booth', 'club_dj_booth', { fit: true, mat: 'metal', hp: 0, w: 2.88, d: .94, h: 1.119, tags: ['club'] });
// плитка танцпола 2×2 м (4×4 плитки по 0,5 м), по ней ходят; рисунок — по зерну предмета
def('club_dancefloor', { w: 2, d: 2, h: .03, flat: true, solid: false, hp: 0, mat: 'glass', tags: ['club'] }, (r, o = {}) => {
  const g = new THREE.PlaneGeometry(2, 2); g.rotateX(-Math.PI / 2);
  part(g, 0, 0.03, 0, M(danceTex(4, 4, 1 + Math.abs(Math.round(+o.seed || 0)) % 7), 0xffffff, { basic: true, ground: true }));
});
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
def('sandbags', { w: 2.1, d: .9, h: .72, mat: 'fabric', hp: 200, dyn: false, cover: true }, () => { for (let r = 0; r < 3; r++) for (let i = 0; i < 3 - (r === 2 ? 1 : 0); i++) S(.32, -.5 + i * .5 + (r % 2) * .25, .14 + r * .22, 0, 'fabric', 0xb8a878, { sy: .45, sx: 1.4, det: 1 }); });
def('jersey', { w: 2, d: .6, h: .85, mat: 'concrete', hp: 400, cover: true }, () => { B(2, .25, .6, 0, .125, 0, 'concrete'); B(2, .6, .3, 0, .55, 0, 'concrete'); B(2, .08, .32, 0, .3, 0, 'concrete_dark'); });
def('cblock', { w: 1.2, d: .6, h: .6, mat: 'concrete', hp: 300, cover: true }, () => B(1.2, .6, .6, 0, .3, 0, 'concrete', 0xd8d4cc));
def('rubble', { w: 1.6, d: 1.4, h: .5, mat: 'concrete', hp: 0, solid: true, low: true }, () => { for (let i = 0; i < 6; i++) S(rand(.2, .45), rand(-.55, .55), rand(.05, .25), rand(-.45, .45), 'rubble', 0xffffff, { sy: .6, rx: rand(0, 3), ry: rand(0, 3) }); B(.8, .06, .1, .2, .3, 0, 'rust', 0xffffff, { ry: rand(0, 3), rz: .3 }); });
def('trash_bag', { w: .5, d: .5, h: .5, mat: 'plastic', hp: 8, dyn: true, shape: 'ball', loot: 0.15 }, () => { S(.26, 0, .24, 0, 'noise', 0x202428, { det: 1, sy: .9 }); S(.07, 0, .5, 0, 'noise', 0x202428); });
def('bucket', { w: .3, d: .3, h: .32, mat: 'metal', hp: 8, dyn: true, small: true, shape: 'cyl' }, () => C(.16, .12, .32, 0, .16, 0, 'metal', 0xa0a8b0, { seg: 8, open: true }));
// упаковка с этикеткой из атласа автора (atlas.js, LABELS): o.lbl — номер этикетки, иначе случайная своей формы
// россыпь упаковки крупнее жизни в PK раз: в разрешении PS1 настоящая банка на полу — пара пикселей (автор 2026-12-02: «чуть больше»).
// На стеллаже бара бутылки своего масштаба (bottleAt без PK)
const PK = 1.35;
// бутылка автора (FF/bottle.zip, Blockbench 2026-12-02): пятигранник; кольца [y, радиус, сдвиг центра по z] в единицах модели.
// Текстура модели не используется (просьба автора): стекло сплошным цветом напитка, этикетка из атласа — пояс на корпусе.
// Корпус разрезан на три пояса (стекло, этикетка, стекло), силуэт тот же
const BTL = { y0: -0.6875, h: 3.21875, rings: [[-0.6875, 0.618, 0], [-0.47, 0.618, 0], [0.8, 0.618, 0], [1, 0.618, 0], [1.46875, 0.3073, -0.016], [2.53125, 0.1875, -0.026]], band: [1, 2] };
// вершина кольца: углы 270° − 72°·j (вершины автора: −90°, −162°, 126°, 54°, −18°); j растёт по ходу этикетки, слева направо,
// если смотреть на перёд (+z): грань j = 2 — лицевая
const btlV = (ring, j) => { const a = (270 - 72 * j) * Math.PI / 180; return [ring[1] * Math.cos(a), ring[0], ring[1] * Math.sin(a) + ring[2]]; };
function bottleGeo(k, uvFor) {
  const s = (.33 * k) / BTL.h, pos = [], uvs = [], tri = (A, B, C, ua, ub, uc) => { for (const p of [A, B, C]) pos.push(p[0] * s, (p[1] - BTL.y0) * s, p[2] * s); uvs.push(...ua, ...ub, ...uc); };
  return { s, pos, uvs, tri };
}
// R — прямоугольник этикетки (lblUV), col — цвет стекла (labelTint), k — масштаб (1 — 33 см)
function bottleAt(x, y, z, R, k = 1) {
  const col = R ? labelTint(R.i) : pick([0x2a6a2a, 0x6a3a1a, 0x8aa0a8, 0xc8d8e0]);
  const glass = bottleGeo(k), label = bottleGeo(k), rr = BTL.rings, Z = [0, 0];
  for (let i = 0; i + 1 < rr.length; i++) for (let j = 0; j < 5; j++) {
    const a0 = btlV(rr[i], j), a1 = btlV(rr[i], j + 1), b0 = btlV(rr[i + 1], j), b1 = btlV(rr[i + 1], j + 1);
    // этикетка: u идёт вокруг корпуса, шов — на ребре сзади; середина лицевой части (0,31) — на грани +z
    if (R && i === BTL.band[0]) {
      const u0 = ((j + 4) % 5) / 5, u1 = u0 + 0.2, U = (u) => R.u0 + u * (R.u1 - R.u0), V0 = R.v0, V1 = R.v1;
      label.tri(a0, a1, b1, [U(u0), V0], [U(u1), V0], [U(u1), V1]); label.tri(a0, b1, b0, [U(u0), V0], [U(u1), V1], [U(u0), V1]);
    } else { glass.tri(a0, a1, b1, Z, Z, Z); glass.tri(a0, b1, b0, Z, Z, Z); }
  }
  // донышко и горлышко — веером
  const bot = rr[0], top = rr[rr.length - 1], cb = [0, bot[0], bot[2]], ct = [0, top[0], top[2]];
  for (let j = 0; j < 5; j++) { glass.tri(cb, btlV(bot, j + 1), btlV(bot, j), Z, Z, Z); glass.tri(ct, btlV(top, j), btlV(top, j + 1), Z, Z, Z); }
  for (const [G, m] of [[glass, M(null, col)], [label, lblMat()]]) {
    if (!G.pos.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(G.pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(G.uvs, 2)); g.computeVertexNormals();
    part(g, x, y, z, m);
  }
}
// o.kind: 'liquor' — спиртное для бара и клуба
def('bottle', { pic: 'bottle', w: .17 * PK, d: .17 * PK, h: .33 * PK, mat: 'glass', hp: 1, dyn: true, small: true, shape: 'cyl', solid: true }, (r, o = {}) => bottleAt(0, 0, 0, lblUV(o, o.kind || 'bottle'), PK));
function canAt(R, k = PK) {
  if (!R) { C(.035 * k, .035 * k, .12 * k, 0, .06 * k, 0, null, pick([0xc83a2a, 0x2a6ac8, 0xd8c83a, 0xcccccc]), { seg: 8 }); return; }
  lblCyl(.033 * k, .112 * k, 0, .062 * k, 0, R); C(.03 * k, .033 * k, .006 * k, 0, .121 * k, 0, 'metal', 0xd0d0d0, { seg: 10 }); C(.033 * k, .028 * k, .006 * k, 0, .003 * k, 0, 'metal', 0xb0b0b0, { seg: 10 });
}
def('can', { pic: 'can', w: .07 * PK, d: .07 * PK, h: .125 * PK, mat: 'metal', hp: 1, dyn: true, small: true, shape: 'cyl' }, (r, o = {}) => canAt(lblUV(o, 'can')));
def('tin', { pic: 'tin', w: .09 * PK, d: .09 * PK, h: .08 * PK, mat: 'metal', hp: 1, dyn: true, small: true, shape: 'cyl' }, (r, o = {}) => {
  const R = lblUV(o, 'tin'), k = PK; lblCyl(.042 * k, .07 * k, 0, .04 * k, 0, R); for (const y of [.003, .077]) C(.043 * k, .043 * k, .006 * k, 0, y * k, 0, 'metal', 0xc0c0c0, { seg: 12 });
});
def('food_box', { pic: 'box', w: .14, d: .05, h: .1, mat: 'paper', hp: 1, dyn: true, small: true }, (r, o = {}) => lblBox(.13, .09, .045, 0, .045, 0, lblUV(o, 'box'), 'z'));
def('cig_pack', { pic: 'cigs', w: .09, d: .06, h: .025, mat: 'paper', hp: 1, dyn: true, small: true }, (r, o = {}) => lblBox(.088, .022, .055, 0, .011, 0, lblUV(o, 'cigs'), 'y'));
def('matchbox', { pic: 'matches', w: .06, d: .04, h: .02, mat: 'paper', hp: 1, dyn: true, small: true }, (r, o = {}) => lblBox(.05, .015, .036, 0, .0075, 0, lblUV(o, 'matches'), 'y'));
def('gum_pack', { pic: 'gum', w: .08, d: .04, h: .015, mat: 'paper', hp: 1, dyn: true, small: true }, (r, o = {}) => lblBox(.075, .012, .03, 0, .006, 0, lblUV(o, 'gum'), 'y'));
// ---------------------------------------------------------------- мелкий лут: модели для иконок и вещей на полу
// (lootOnly — в палитру редактора не попадают: это вещи, а не обстановка)
def('loot_ring', { lootOnly: true, w: .06, d: .04, h: .06, mat: 'metal', hp: 0, dyn: true, small: true, solid: false }, () => {
  part(new THREE.TorusGeometry(.02, .0042, 6, 16), 0, .026, 0, M('metal', 0xd8b040));
  S(.0075, 0, .038, 0, null, 0x8ae8ff, { det: 1 });
});
def('loot_earrings', { lootOnly: true, w: .07, d: .03, h: .05, mat: 'metal', hp: 0, dyn: true, small: true, solid: false }, () => {
  for (const x of [-.017, .017]) {
    part(new THREE.TorusGeometry(.008, .0022, 5, 12), x, .011, 0, M('metal', 0xd8b040));
    S(.0042, x, .022, 0, null, 0x8ae8ff, { det: 1 });
  }
});
def('loot_coin', { lootOnly: true, w: .08, d: .07, h: .02, mat: 'metal', hp: 0, dyn: true, small: true, solid: false }, () => {
  const coin = (x, y, z) => { C(.026, .026, .004, x, y, z, 'metal', 0xc8a030, { seg: 16 }); C(.0275, .0275, .0014, x, y, z, null, 0xb08a20, { seg: 16, open: true }); };
  coin(0, .002, 0); coin(0, .0065, 0); coin(.018, .002, .012);
  B(.01, .0012, .01, 0, .0093, 0, null, 0xb08a20);
});
def('loot_pocketwatch', { lootOnly: true, w: .07, d: .07, h: .05, mat: 'metal', hp: 0, dyn: true, small: true, solid: false }, () => {
  C(.019, .019, .008, 0, .004, 0, 'metal', 0xd8b040, { seg: 16 });
  C(.0165, .0165, .002, 0, .0086, 0, null, 0xf0ece0, { seg: 16 });
  B(.0016, .0008, .009, 0, .0098, -.003, null, 0x22242a);
  B(.007, .0008, .0014, 0, .0098, .001, null, 0x22242a);
  part(new THREE.TorusGeometry(.004, .0012, 4, 10), 0, .013, -.019, M('metal', 0xd8b040));
  for (let i = 0; i < 3; i++) { const g = new THREE.TorusGeometry(.0035, .0009, 4, 8); g.rotateX(Math.PI / 2); part(g, .023 + i * .008, .002, .004 + i * .002, M('metal', 0xc0a028)); }
});
def('loot_casket', { lootOnly: true, w: .15, d: .1, h: .08, mat: 'wood', hp: 0, dyn: true, small: true }, () => {
  B(.14, .05, .095, 0, .025, 0, 'wood_dark', 0x7a4c26);
  B(.146, .012, .101, 0, .056, 0, 'wood', 0xa06a3a);
  B(.012, .01, .006, 0, .05, .049, 'metal', 0xd8b040);
  B(.1, .0012, .005, 0, .0626, 0, null, 0xd8b040);
  B(.005, .0012, .07, 0, .0626, 0, null, 0xd8b040);
});
def('loot_syringe', { lootOnly: true, w: .05, d: .03, h: .14, mat: 'glass', hp: 0, dyn: true, small: true, solid: false }, () => {
  C(.0085, .0085, .06, 0, .042, 0, 'glass', 0xdff2fa, { seg: 10 });
  C(.0068, .0068, .032, 0, .036, 0, null, 0x7ad0a0, { seg: 10 });
  C(.0025, .0025, .05, 0, .097, 0, 'metal', 0xc8ccd0, { seg: 8 });
  B(.028, .003, .016, 0, .074, 0, null, 0xe6ecee);
  B(.024, .003, .014, 0, .124, 0, null, 0xe6ecee);
  C(.0035, .0035, .008, 0, .008, 0, null, 0xc0c8d0, { seg: 8 });
  C(.0007, .0007, .024, 0, -.006, 0, 'metal', 0xd8dce0, { seg: 6 });
});
def('loot_pills', { lootOnly: true, w: .05, d: .05, h: .06, mat: 'glass', hp: 0, dyn: true, small: true, solid: false }, () => {
  C(.018, .018, .038, 0, .019, 0, null, 0xe9e5d6, { seg: 12 });
  C(.019, .019, .01, 0, .043, 0, null, 0xc83a2a, { seg: 12 });
  B(.011, .0012, .003, 0, .0487, 0, null, 0xffffff);
  B(.003, .0012, .011, 0, .0487, 0, null, 0xffffff);
});
def('loot_ampoule', { lootOnly: true, w: .04, d: .04, h: .07, mat: 'glass', hp: 0, dyn: true, small: true, solid: false }, () => {
  C(.0075, .0075, .036, 0, .018, 0, 'glass', 0xbfe8dc, { seg: 8 });
  C(.0068, .0068, .026, 0, .015, 0, null, 0x6ac8a0, { seg: 8 });
  C(.002, .006, .01, 0, .041, 0, 'glass', 0xbfe8dc, { seg: 8 });
  C(.0012, .0012, .006, 0, .049, 0, 'glass', 0xbfe8dc, { seg: 6 });
});
def('loot_tourniquet', { lootOnly: true, w: .09, d: .08, h: .03, mat: 'fabric', hp: 0, dyn: true, small: true }, () => {
  const coil = (r, y) => { const g = new THREE.TorusGeometry(r, .0055, 5, 12); g.rotateX(Math.PI / 2); part(g, 0, y, 0, M('fabric', 0x2a2a30)); };
  coil(.03, .006); coil(.022, .015);
  B(.028, .003, .012, .034, .006, 0, null, 0x8a8a90);
  B(.05, .003, .012, -.03, .003, .022, null, 0x2a2a30);
});
def('loot_floppy', { lootOnly: true, w: .1, d: .11, h: .01, mat: 'plastic', hp: 0, dyn: true, small: true, solid: false }, () => {
  B(.09, .004, .094, 0, .002, 0, 'carbon', 0x2a2c32);
  B(.028, .0044, .02, -.02, .0022, .032, 'metal', 0xc8ccd0);
  B(.058, .0012, .05, .008, .0046, -.004, null, 0xe8e0c8);
});
def('loot_cd', { lootOnly: true, w: .12, d: .12, h: .01, mat: 'glass', hp: 0, dyn: true, small: true, solid: false }, () => {
  const g = new THREE.RingGeometry(.018, .058, 24); g.rotateX(-Math.PI / 2); part(g, 0, .002, 0, M(null, 0xa8d0dc, { side: 'double' }));
  const e = new THREE.TorusGeometry(.058, .0015, 4, 24); e.rotateX(Math.PI / 2); part(e, 0, .002, 0, M(null, 0x6a8a94));
});
def('loot_letter', { lootOnly: true, w: .13, d: .09, h: .02, mat: 'paper', hp: 0, dyn: true, small: true, solid: false }, () => {
  B(.112, .004, .078, 0, .002, 0, null, 0xe6dfcc);
  B(.105, .0035, .036, 0, .0045, .004, null, 0xdcd4be, { rx: -.28 });
  B(.016, .0012, .018, .036, .005, -.024, null, 0xc84230);
});
def('loot_notebook', { lootOnly: true, w: .09, d: .12, h: .03, mat: 'paper', hp: 0, dyn: true, small: true }, () => {
  B(.082, .009, .112, 0, .0045, 0, null, 0x3a5a8a);
  B(.078, .008, .108, .002, .012, 0, null, 0xe8e2d0);
  B(.004, .011, .112, .028, .012, 0, null, 0x22242a);
});
// техника и обстановка для вещей: чистые модели с «переносными» деталями (ручки, провода, ремни),
// чтобы вещь на полу не путалась с такой же мебелью в комнате
def('loot_monitor', { lootOnly: true, w: .5, d: .38, h: .5, mat: 'electro', hp: 0, dyn: true, small: true }, () => {
  B(.5, .4, .36, 0, .24, 0, null, 0xb8b4a8);
  B(.46, .34, .012, 0, .25, .181, null, 0x2a2c30);
  B(.4, .28, .014, 0, .25, .19, 'screen', 0xffffff, { basic: true });
  B(.44, .06, .02, 0, .05, .183, null, 0x9a968c);
  B(.26, .04, .2, 0, .04, 0, null, 0x8a877c);
  B(.2, .025, .04, 0, .455, 0, null, 0x5a5c60);
  B(.03, .04, .03, -.09, .435, 0, null, 0x5a5c60);
  B(.03, .04, .03, .09, .435, 0, null, 0x5a5c60);
});
def('loot_keyboard', { lootOnly: true, w: .56, d: .17, h: .05, mat: 'plastic', hp: 0, dyn: true, small: true, solid: false }, () => {
  B(.44, .035, .15, 0, .018, 0, null, 0x2f3136);
  B(.4, .012, .12, 0, .04, 0, null, 0xc8c4ba);
  for (let i = 0; i < 4; i++) B(.38, .004, .008, 0, .046, -.045 + i * .03, null, 0x8a8680);
  C(.004, .004, .1, -.25, .015, 0, null, 0x2a2a2e, { rz: Math.PI / 2, seg: 5 });
  B(.026, .014, .016, -.31, .015, 0, null, 0x4a4c50);
});
def('loot_mouse', { lootOnly: true, w: .1, d: .19, h: .07, mat: 'plastic', hp: 0, dyn: true, small: true, solid: false }, () => {
  B(.075, .028, .115, 0, .014, 0, null, 0xcfcac0);
  const g = new THREE.IcosahedronGeometry(.045, 2); g.scale(.85, .55, 1.25); part(g, 0, .028, 0, M(null, 0xd8d4c8));
  B(.0015, .02, .05, 0, .034, .012, null, 0x9a958c);
  C(.006, .006, .012, 0, .043, -.02, null, 0x3a3a40, { seg: 6 });
  C(.003, .003, .1, 0, .02, -.135, null, 0x2a2a2e, { rx: Math.PI / 2, seg: 5 });
});
def('loot_speaker', { lootOnly: true, w: .28, d: .22, h: .52, mat: 'electro', hp: 0, dyn: true, small: true }, () => {
  B(.26, .48, .2, 0, .24, 0, 'carbon', 0x2c2e33);
  C(.09, .09, .02, 0, .31, .102, null, 0x121216, { rx: Math.PI / 2, seg: 12 });
  C(.05, .05, .021, 0, .12, .102, null, 0x16161a, { rx: Math.PI / 2, seg: 10 });
  C(.022, .022, .022, 0, .43, .102, null, 0x3a3c42, { rx: Math.PI / 2, seg: 8 });
  B(.12, .02, .03, 0, .495, 0, null, 0x6a6e74);
});
def('loot_speaker_small', { lootOnly: true, w: .19, d: .18, h: .34, mat: 'electro', hp: 0, dyn: true, small: true }, () => {
  B(.18, .3, .16, 0, .15, 0, 'carbon', 0x33353a);
  C(.055, .055, .02, 0, .18, .082, null, 0x121216, { rx: Math.PI / 2, seg: 10 });
  C(.018, .018, .02, 0, .06, .082, null, 0x3a3c42, { rx: Math.PI / 2, seg: 8 });
  B(.08, .015, .02, 0, .31, 0, null, 0x5a5c60);
});
def('loot_tv', { lootOnly: true, w: .58, d: .38, h: .62, mat: 'wood', hp: 0, dyn: true, small: true }, () => {
  B(.56, .4, .36, 0, .26, 0, 'wood_dark', 0x6a4a2a);
  B(.44, .32, .012, 0, .27, .181, 'screen', 0xffffff, { basic: true });
  C(.026, .026, .02, -.2, .12, .181, null, 0xd8b040, { rx: Math.PI / 2, seg: 8 });
  C(.026, .026, .02, -.12, .12, .181, null, 0xd8b040, { rx: Math.PI / 2, seg: 8 });
  B(.05, .07, .05, -.2, .035, -.1, 'wood_dark', 0x5a3a22);
  B(.05, .07, .05, .2, .035, -.1, 'wood_dark', 0x5a3a22);
  B(.18, .025, .04, 0, .475, 0, 'wood_dark', 0x5a3a22);
  B(.02, .04, .02, -.08, .45, 0, 'wood_dark', 0x5a3a22);
  B(.02, .04, .02, .08, .45, 0, 'wood_dark', 0x5a3a22);
  C(.003, .003, .2, -.07, .56, -.08, null, 0xc8ccd0, { rz: .4, seg: 5 });
  C(.003, .003, .2, .07, .56, -.08, null, 0xc8ccd0, { rz: -.4, seg: 5 });
});
def('loot_crt', { lootOnly: true, w: .42, d: .36, h: .44, mat: 'electro', hp: 0, dyn: true, small: true }, () => {
  B(.42, .34, .34, 0, .24, 0, null, 0xcfcabc);
  B(.36, .26, .012, 0, .25, .171, 'screen', 0xffffff, { basic: true });
  B(.26, .04, .2, 0, .05, 0, null, 0x9a968c);
  B(.07, .09, .07, 0, .12, 0, null, 0x9a968c);
  B(.14, .02, .03, 0, .42, 0, null, 0x8a8680);
  B(.02, .03, .02, -.06, .405, 0, null, 0x8a8680);
  B(.02, .03, .02, .06, .405, 0, null, 0x8a8680);
});
def('loot_coffee', { lootOnly: true, w: .32, d: .32, h: .4, mat: 'metal', hp: 0, dyn: true, small: true }, () => {
  B(.3, .34, .3, 0, .17, 0, 'metal', 0xb8422e);
  B(.32, .06, .32, 0, .37, 0, 'metal', 0x8a2e20);
  C(.028, .028, .09, 0, .26, .15, null, 0x3a3a3e, { rx: Math.PI / 2, seg: 8 });
  B(.13, .02, .12, 0, .025, .14, null, 0x3a3a3e);
  C(.045, .04, .1, 0, .085, .14, 'glass', 0x8ac8d8, { seg: 10 });
  C(.004, .004, .12, .16, .03, -.2, null, 0x2a2a2e, { rx: Math.PI / 2, seg: 5 });
});
def('loot_coffeejar', { lootOnly: true, w: .11, d: .11, h: .16, mat: 'metal', hp: 0, dyn: true, small: true }, () => {
  const R = lblUV({ lbl: 27 }, 'tin');
  lblCyl(.05, .11, 0, .075, 0, R);
  C(.05, .05, .01, 0, .01, 0, 'metal', 0x9a7a3a, { seg: 10 });
  C(.052, .052, .012, 0, .135, 0, 'metal', 0xb08a3a, { seg: 10 });
  C(.048, .048, .014, 0, .148, 0, 'metal', 0x8a6a2a, { seg: 10 });
});
def('loot_microwave', { lootOnly: true, w: .5, d: .34, h: .32, mat: 'electro', hp: 0, dyn: true, small: true }, () => {
  B(.5, .32, .34, 0, .16, 0, null, 0xdad6ca);
  B(.34, .24, .012, -.04, .17, .171, null, 0x2a2a2e);
  B(.02, .2, .02, .2, .17, .175, null, 0x8a8680);
  B(.09, .16, .012, .11, .17, .172, 'screen_amber', 0xffffff, { basic: true });
  C(.004, .004, .12, .16, .03, -.2, null, 0x2a2a2e, { rx: Math.PI / 2, seg: 5 });
});
def('loot_radio', { lootOnly: true, w: .42, d: .18, h: .26, mat: 'electro', hp: 0, dyn: true, small: true }, () => {
  B(.4, .24, .16, 0, .12, 0, 'wood_dark', 0x6a4a2a);
  B(.18, .16, .012, -.09, .12, .082, 'fabric', 0x3a3a36);
  B(.12, .05, .012, .1, .15, .082, null, 0xd8d0b0);
  C(.018, .018, .012, .1, .08, .084, null, 0xc8a020, { rx: Math.PI / 2, seg: 8 });
  C(.004, .004, .28, .17, .3, -.03, null, 0xc8ccd0, { seg: 5 });
  B(.1, .015, .02, 0, .245, 0, null, 0x5a3a22);
});
def('loot_blender', { lootOnly: true, w: .18, d: .18, h: .34, mat: 'glass', hp: 0, dyn: true, small: true }, () => {
  B(.16, .14, .16, 0, .07, 0, null, 0x2f3136);
  C(.06, .05, .16, 0, .21, 0, 'glass', 0x9ac8d8, { seg: 10 });
  C(.065, .065, .02, 0, .3, 0, null, 0x2a2a2e);
  B(.06, .02, .06, 0, .015, 0, null, 0x1a1a1e);
  C(.004, .004, .1, .11, .02, 0, null, 0x2a2a2e, { rz: Math.PI / 2, seg: 5 });
});
def('loot_trashcan', { lootOnly: true, w: .32, d: .34, h: .36, mat: 'plastic', hp: 0, dyn: true, small: true }, () => {
  C(.15, .13, .3, 0, .15, 0, null, 0x3a5a8a, { seg: 12, open: true });
  C(.16, .16, .035, 0, .32, 0, null, 0x2a4468, { seg: 12 });
  B(.04, .02, .04, 0, .345, 0, null, 0x1a2a44);
  B(.06, .012, .03, 0, .03, .14, null, 0x2a4468);
});
def('loot_pillow', { lootOnly: true, w: .44, d: .32, h: .17, mat: 'fabric', hp: 0, dyn: true, small: true }, () => {
  const g = new THREE.IcosahedronGeometry(.15, 2); g.scale(1.45, .5, 1.0); part(g, 0, .075, 0, M('fabric', 0xd8d0c0));
  B(.44, .006, .04, 0, .148, 0, null, 0xb8a890);
});
def('loot_hookah', { lootOnly: true, w: .3, d: .2, h: .52, mat: 'glass', hp: 0, dyn: true, small: true }, () => {
  C(.07, .09, .1, 0, .05, 0, 'metal', 0x8a8e92, { seg: 10 });
  C(.012, .012, .3, 0, .25, 0, 'metal', 0xb8912a, { seg: 8 });
  C(.045, .035, .05, 0, .42, 0, null, 0x6a4a2a, { seg: 10 });
  part(new THREE.TorusGeometry(.06, .008, 4, 10), .09, .28, 0, M('fabric', 0x3a2a1a));
  C(.01, .01, .06, .15, .25, 0, 'metal', 0xc8a020, { rz: Math.PI / 2, seg: 6 });
});
// хлам-варианты уличных предметов: ручки, протектор, медная обмотка — чтобы вещь не путалась с обстановкой
def('loot_bucket', { lootOnly: true, w: .32, d: .32, h: .44, mat: 'metal', hp: 0, dyn: true, small: true }, () => {
  C(.15, .11, .3, 0, .15, 0, 'metal', 0xc0c4c8, { seg: 10, open: true });
  C(.152, .152, .015, 0, .295, 0, null, 0x9a9ea4, { seg: 10, open: true });
  const g = new THREE.TorusGeometry(.15, .009, 4, 10, Math.PI); part(g, 0, .29, 0, M('fabric', 0x6a5a3a));
});
def('loot_tire', { lootOnly: true, w: .7, d: .7, h: .27, mat: 'rubber', hp: 0, dyn: true, small: true, shape: 'cyl' }, () => {
  const g = new THREE.TorusGeometry(.27, .1, 5, 10); g.rotateX(Math.PI / 2); part(g, 0, .12, 0, M(null, 0x22242a));
  C(.15, .15, .1, 0, .12, 0, 'metal', 0xb0b4b8, { seg: 10 });
  C(.05, .05, .12, 0, .12, 0, null, 0x4a4a50, { seg: 8 });
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; B(.07, .012, .02, Math.cos(a) * .27, .222, Math.sin(a) * .27, null, 0x3a3a3e, { ry: -a }); }
});
def('loot_spool', { lootOnly: true, w: .62, d: .42, h: .62, mat: 'wood', hp: 0, dyn: true, small: true }, () => {
  C(.3, .3, .05, 0, .3, -.18, 'wood', 0xd0b080, { rx: Math.PI / 2, seg: 10 });
  C(.3, .3, .05, 0, .3, .18, 'wood', 0xd0b080, { rx: Math.PI / 2, seg: 10 });
  C(.24, .24, .32, 0, .3, 0, null, 0x8a5a2a, { rx: Math.PI / 2, seg: 10 });
});
def('loot_plank', { lootOnly: true, w: 1.2, d: .2, h: .16, mat: 'wood', hp: 0, dyn: true, small: true }, () => {
  B(1.2, .04, .18, 0, .06, 0, 'wood', 0xb89a70);
  for (const x of [-.42, -.12, .28]) { C(.005, .005, .08, x, .12, .045, null, 0x9a9ea4, { seg: 5 }); C(.005, .005, .07, x, .115, -.045, null, 0x8a8e92, { seg: 5 }); }
});
def('loot_pipe', { lootOnly: true, w: 1.4, d: .26, h: .26, mat: 'metal', hp: 0, dyn: true, small: true }, () => {
  C(.1, .1, 1.4, 0, .1, 0, 'rust', 0xffffff, { rz: Math.PI / 2, seg: 8 });
  C(.12, .12, .12, .35, .1, 0, 'metal', 0x8a8e92, { rz: Math.PI / 2, seg: 8 });
  C(.12, .12, .12, -.4, .1, 0, 'metal', 0x8a8e92, { rz: Math.PI / 2, seg: 8 });
});
def('loot_cone', { lootOnly: true, w: .36, d: .36, h: .56, mat: 'plastic', hp: 0, dyn: true, small: true }, () => {
  Cone(.16, .5, 0, .27, 0, null, 0xe86a1a);
  B(.35, .04, .35, 0, .02, 0, null, 0x2a2a2a);
  C(.075, .09, .07, 0, .3, 0, null, 0xd8d4c8, { seg: 8, open: true });
});
// лут-варианты заводских инструментов: та же модель + золотое кольцо и бирка на рукояти
const lootTool = (id, k, o) => def(id, { lootOnly: true, k, mat: 'metal', hp: 0, dyn: true, small: true, ...o }, () => {
  const s = ASSETS.furnSize[PROPS[id].k] || { x: .1, y: .1, z: .3 };
  const R = Math.max(s.x, s.y) * 0.5 + .004, zc = s.z * 0.3, yc = s.y * 0.5;
  part(new THREE.TorusGeometry(R, .004, 4, 10), 0, yc, zc, M(null, 0xe8c040));
  B(.014, .018, .002, R + .008, yc, zc, null, 0xf2ecd8);
});
lootTool('loot_crowbar', 'ws_crowbar', { w: .06, d: .8, h: .15 });
lootTool('loot_hammer', 'ws_hammer', { w: .06, d: .34, h: .16 });
lootTool('loot_wrench', 'ws_wrench', { w: .06, d: .3, h: .03 });
lootTool('loot_screwdriver', 'ws_screwdriver', { w: .04, d: .24, h: .04, mat: 'plastic' });
// мусор на полу: смятая банка на боку и раздавленная пачка
def('can_crushed', { pic: 'can', w: .12 * PK, d: .08 * PK, h: .05 * PK, mat: 'metal', hp: 0, small: true, solid: false, flat: true }, (r, o = {}) => {
  const R = lblUV(o, 'can'); const g = new THREE.CylinderGeometry(.034 * PK, .034 * PK, .1 * PK, 9, 1, true); if (R) mapUV(g, R); g.scale(.5, 1, 1); g.rotateZ(Math.PI / 2 + rand(-.25, .25)); g.rotateY(rand(-.3, .3));
  part(g, 0, .018 * PK, 0, R ? lblMat() : M(null, 0xc83a2a));
});
def('pack_litter', { pic: 'labels', w: .14, d: .1, h: .01, mat: 'paper', hp: 0, small: true, solid: false, flat: true }, (r, o = {}) => {
  const R = lblUV(o, o.pic != null ? 'labels' : pick(['box', 'cigs', 'gum', 'box'])); lblBox(pick([.09, .12, .14]), .008, pick([.05, .07, .09]), 0, .005, 0, R, 'y', { rz: rand(-.08, .08), rx: rand(-.06, .06) });
});
// листовка на полу: постер из атласа (без 18+), чуть темнее — затоптана; высота 2,6–3,4 см: слой наклеек, листовки друг с другом не мерцают
def('flyer', { pic: 'poster', w: .32, d: .42, h: .01, mat: 'paper', hp: 0, small: true, solid: false, flat: true }, (r, o = {}) => {
  const P = pickPoster(o); if (!P || !P.r) return; const h = rand(.26, .4), w = Math.min(h * 1.2, h * P.r.aspect), g = new THREE.PlaneGeometry(w, h); mapUV(g, P.r); g.rotateX(-Math.PI / 2);
  part(g, 0, rand(.026, .034), 0, M('atlas_' + P.a, pick([0x9a9a9a, 0xb0b0a8, 0x8a8478])));
});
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
def('turnstile', { w: .75, d: 1, h: 1, cx: .23, mat: 'metal', hp: 0 }, () => { B(.3, 1, 1, 0, .5, 0, 'metal', 0xb0b0b0); B(.6, .04, .04, .3, .85, .2, 'metal'); B(.15, .1, .02, 0, 1.0, .5, null, 0x30ff40, { basic: true }); });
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
K('car_sport', 'car_sport', { mat: 'metal', hp: 160, w: 1.80, d: 3.97, h: 1.16, cover: true, boom: { r: 4.5, dmg: 90, burn: 1 } });
K('car_sport2', 'car_sport2', { mat: 'metal', hp: 160, w: 1.87, d: 3.93, h: 1.20, cover: true, boom: { r: 4.5, dmg: 90, burn: 1 } });
def('car_burnt', { w: 1.8, d: 4.2, h: 1.4, mat: 'metal', hp: 0, cover: true }, () => { B(1.8, .7, 4.2, 0, .45, 0, 'rust'); B(1.6, .5, 2, 0, 1.05, -.2, 'rust'); B(1.62, .35, 1.9, 0, 1.05, -.2, null, 0x0a0a0a); });
def('truck', { w: 2.5, d: 8, h: 3.2, mat: 'metal', hp: 0, cover: true }, () => { B(2.5, 2.6, 5.6, 0, 1.9, -1.1, 'corrugated', 0xc8c8c0, { tile: 1.5 }); B(2.4, 1.8, 2, 0, 1.5, 2.9, null, 0x8a3a24); B(2.32, .76, .1, 0, 1.98, 3.92, 'glass', 0x2a3a42); B(2.32, .4, 8, 0, .45, 0, 'metal_dark'); for (const z of [-3, -1.8, 2.9]) for (const x of [-1.15, 1.15]) C(.48, .48, .35, x, .48, z, null, 0x141414, { rz: Math.PI / 2, seg: 8 }); });
def('bus', { w: 2.6, d: 11, h: 3, mat: 'metal', hp: 0, cover: true }, () => { B(2.6, 2.6, 11, 0, 1.6, 0, 'metal', 0xd8a830, { tile: 2 }); B(2.62, .8, 10, 0, 2.1, 0, 'glass', 0x2a3a42); for (const z of [-3.8, 3.8]) for (const x of [-1.25, 1.25]) C(.5, .5, .35, x, .5, z, null, 0x141414, { rz: Math.PI / 2, seg: 8 }); });
def('guardrail', { w: 4, d: .3, h: .8, mat: 'metal', hp: 0 }, () => { B(4, .3, .06, 0, .6, 0, 'metal', 0xc0c4c8); for (const x of [-1.8, 0, 1.8]) B(.1, .75, .1, x, .375, -.05, 'metal_dark'); });
def('sign', { w: .5, d: .5, h: 2.6, mat: 'metal', hp: 30 }, () => { C(.04, .04, 2.4, 0, 1.2, 0, 'metal'); B(.6, .6, .04, 0, 2.3, 0, null, pick([0xc82a2a, 0x2a5ac8, 0xd8b020]), { ry: Math.PI / 4 * 0 }); });
def('cone', { w: .35, d: .35, h: .55, mat: 'plastic', hp: 4, dyn: true, small: true }, () => { Cone(.16, .5, 0, .27, 0, null, 0xe86a1a); B(.35, .04, .35, 0, .02, 0, null, 0x2a2a2a); });
def('gas_pump', { w: .8, d: .6, h: 1.9, mat: 'metal', hp: 60, boom: { r: 5, dmg: 95, burn: 1 } }, () => { B(.8, 1.7, .6, 0, .85, 0, null, 0xd8d8d0); B(.82, .4, .62, 0, 1.6, 0, null, 0xc82a2a); B(.3, .2, .02, 0, 1.2, .31, 'screen', 0xffffff, { basic: true }); });
def('container', { w: 2.45, d: 6.1, h: 2.6, mat: 'metal', hp: 0, cover: true }, (rng, o) => { const t = o.tex || pick(['container_red', 'container_blue', 'container_green', 'container_orange']); B(2.45, 2.6, 6.1, 0, 1.3, 0, t, 0xffffff, { tile: 1.3 }); B(2.47, .1, 6.12, 0, 2.6, 0, 'metal_dark'); B(2.3, 2.4, .04, 0, 1.25, 3.05, t, 0xd0d0d0); });
def('bollard', { w: .4, d: .4, h: .7, mat: 'metal', hp: 0 }, () => { C(.15, .2, .55, 0, .27, 0, 'metal_dark'); C(.25, .15, .15, 0, .62, 0, 'metal_dark'); });
def('rope_coil', { w: .7, d: .7, h: .25, mat: 'fabric', hp: 10, dyn: true, shape: 'cyl' }, () => { const g = new THREE.TorusGeometry(.25, .1, 5, 10); g.rotateX(Math.PI / 2); part(g, 0, .1, 0, M('fabric', 0xc8b078)); });
def('fish_crate', { w: .7, d: .45, h: .3, mat: 'plastic', hp: 10, dyn: true, loot: .2, lootKind: 'food' }, () => { B(.7, .3, .45, 0, .15, 0, null, 0x2a6ac8); B(.6, .05, .38, 0, .29, 0, 'noise', 0xa8b8c0); });
def('forklift', { w: 1.2, d: 3.05, h: 2.2, cz: -.43, mat: 'metal', hp: 0, cover: true }, () => { B(1.2, 1, 1.8, 0, .7, .2, null, 0xd8a020); B(1.1, 1.2, .1, 0, 1.7, .8, 'metal_dark'); B(.1, 2.2, .1, -.4, 1.1, -.8, 'metal_dark'); B(.1, 2.2, .1, .4, 1.1, -.8, 'metal_dark'); B(.15, .05, 1.1, -.3, .08, -1.4, 'metal'); B(.15, .05, 1.1, .3, .08, -1.4, 'metal'); });
def('tree_pine', { w: .6, d: .6, h: 7, mat: 'wood', hp: 0, shape: 'cyl', cover: true }, () => { const h = rand(5, 8); C(.18, .26, h * .5, 0, h * .25, 0, 'bark'); for (let i = 0; i < 4; i++) Cone(1.6 - i * .32, h * .38, 0, h * .3 + i * h * .17, 0, 'pine', 0xffffff, { seg: 7, ry: rand(0, 3) }); });
def('tree_birch', { w: .4, d: .4, h: 7, mat: 'wood', hp: 0, shape: 'cyl', cover: true }, () => { const h = rand(5, 7.5); C(.12, .17, h * .75, 0, h * .37, 0, 'birch', 0xffffff, { seg: 6 }); for (let i = 0; i < 4; i++) S(rand(.8, 1.3), rand(-.5, .5), h * (.62 + i * .1), rand(-.5, .5), 'leaves', 0xc0d080, { det: 0 }); });
for (const [id,h] of [['tree_dead',5],['tree_sugi',7.6],['tree_matsu',5.5],['tree_momiji',5.9]]) {
  def(id, { w:.5, d:.5, h, mat:'wood', hp:0, shape:'cyl', woodland:true }, null);
}
// Ломаные слои породы. Профиль задан кольцами [высота, ширина, сдвиг].
function crag(x,z,w,d,profile,seed){
  const pos=[],uv=[],n=8;
  function tri(a,b,c,cap=false){
    for(const p of [a,b,c]){
      pos.push(...p);
      uv.push((p[0]+p[2]*.45)*.38,cap?p[2]*.4:(p[1]+p[2]*.12)*.48);
    }
  }
  let prev;
  for(const [y,k,shift] of profile){
    const row=Array.from({length:n},(_,i)=>{
      const a=i*Math.PI/4+.21,noise=Math.sin(i*17+seed*3+y)*.11;
      return [x+shift+w*Math.cos(a)*(k+noise),y+.14*Math.sin(i+seed+y),z+d*Math.sin(a)*(k-noise)];
    });
    if(!prev)for(let i=0;i<n;i++)tri(row[i],row[(i+1)%n],[x+shift,y,z],true);
    if(prev)for(let i=0;i<n;i++){
      const j=(i+1)%n;tri(prev[i],row[i],row[j]);tri(prev[i],row[j],prev[j]);
    }
    prev=row;
  }
  const [y,,shift]=profile.at(-1);
  for(let i=0;i<n;i++)tri(prev[i],[x+shift,y+.16,z],prev[(i+1)%n],true);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.computeVertexNormals();
  part(g,0,0,0,M('rock',[0xc4c7bc,0xa9b8b5,0xe4ded0][seed%3],{side:'double'}));
}
const stone={mat:'concrete',hp:0,cover:true,rockMesh:true};
def('cliff_peak',{...stone,w:6.6,d:5,h:7.3},()=>{
  crag(-.55,0,2.7,2.3,[[-1,1,0],[2.5,.9,.2],[3,.69,.45],[5.8,.72,.74],[7.2,.37,1]],1);
  crag(1.7,.45,1.8,1.7,[[-.9,1,0],[2,.78,-.2],[4.3,.46,-.35]],2);
  crag(-1,1.7,1.7,1,[[-.7,1,0],[1,.85,0],[1.6,.68,.4]],3);
});
def('cliff_shelf',{...stone,w:6,d:3.6,h:3.4},()=>{
  crag(-1,0,2.2,1.7,[[-.9,1,0],[1.4,.84,.12],[2.9,.95,.25],[3.25,.78,.2]],2);
  crag(1.4,.1,1.95,1.65,[[-.8,1,0],[.9,.94,.13],[1.75,.79,-.08]],1);
  crag(2.7,0,1.25,1.2,[[-.5,1,0],[.76,.88,0]],3);
});
def('cliff_arch',{...stone,w:11,d:4,h:6.8,arch:true},()=>{
  for(const s of [-1,1]){
    crag(3.9*s,0,1.9,2.05,[[-1,1,0],[1.7,.8,.2*s],[3.2,.95,0],[4.7,1,-.82*s],[6.2,.83,-1.23*s]],s+2);
    crag(4.85*s,.7,1.15,1.6,[[-.8,1,0],[2.45,.95,-.22*s],[3.6,.6,-.6*s]],2);
  }
  crag(0,0,3.8,1.72,[[4.5,.85,.2],[5.2,1,0],[6.6,.73,-.6]],3);
  // Нижняя плоскость каменной перемычки видна из прохода.
  S(1,0,4.75,0,'rock',0xb7b8ac,{sx:1.88,sy:.65,det:1});
});
def('stone_blade',{...stone,w:2.7,d:1.65,h:2.95},()=>{
  crag(0,0,1.42,.84,[[-.52,1,0],[.85,.89,.12],[2.65,.42,.55],[2.86,.24,.68]],1);
});
def('fallen_sugi',{w:7.8,d:1.55,h:1.65,mat:'wood',hp:0,cover:true,rockMesh:true},()=>{
  part(new THREE.CylinderGeometry(.24,.56,7.6,8),0,.45,0,M('bark'),{rz:-Math.PI/2-.04});
  for(let i=0;i<7;i++){
    const a=2*Math.PI*i/7;
    part(new THREE.CylinderGeometry(.055,.21,1.4,5),-3.63,.65+.5*Math.cos(a),.52*Math.sin(a),M('bark',0xada38e),{rx:a,rz:.35});
  }
  for(const [x,a] of [[-1.6,.6],[.6,-.87],[2.25,.28]])
    part(new THREE.CylinderGeometry(.043,.16,1.25,5),x,.79,Math.sin(a)*.5,M('bark'),{rx:a,rz:-.65});
  S(.58,-3.47,.5,0,'dirt',0x978573,{sy:1.4});
});
def('outcrop',{rockMesh:true,w:2.7,d:2.4,h:2.35,mat:'concrete',hp:0,cover:true},()=>{
  for(let i=0;i<4;i++)S(i?.75:1.18,i?Math.cos(i*2)*.94:0,i?.4:.85,i?Math.sin(i*2)*.83:0,'rock',i?0xb7bd9a:0xe6e1d6,{sy:i?.93:1.32,ry:i*1.6});
  S(.76,-.15,1.94,.04,'leaves',0xb7c873,{sy:.25});
});
def('fern',{w:1,d:1,h:.7,mat:'plant',hp:0,solid:false},()=>{
  for(let i=0;i<9;i++){const a=i*2.4;S(.13,.34*Math.cos(a),.24+.09*(i%3),.34*Math.sin(a),'leaves',i%2?0xd4ff99:0xffffff,{sy:2.7,rz:-1,ry:-a});}
});
def('azalea',{w:1.5,d:1.5,h:1.25,mat:'plant',hp:0,solid:false},()=>{
  for(let i=0;i<6;i++)S(.49,Math.cos(i*2.4)*.42,.37+i*.085,Math.sin(i*2.4)*.42,'leaves',i%2?0xe5ffac:0xffffff,{sy:.88});
});
def('bush', { w: 1.2, d: 1.2, h: .9, mat: 'plant', hp: 0, solid: false }, () => { for (let i = 0; i < 3; i++) S(rand(.35, .55), rand(-.35, .35), rand(.3, .5), rand(-.35, .35), 'leaves', 0xffffff); });
def('stump', { w: .6, d: .6, h: .4, mat: 'wood', hp: 0, shape: 'cyl' }, () => { C(.28, .32, .4, 0, .2, 0, 'bark', 0xffffff, { seg: 7 }); C(.27, .27, .02, 0, .41, 0, 'wood', 0xd8b080, { seg: 7 }); });
def('log', { w: 2.2, d: .4, h: .4, mat: 'wood', hp: 60, dyn: true, density: 450 }, () => C(.2, .22, 2.2, 0, .2, 0, 'bark', 0xffffff, { rz: Math.PI / 2, seg: 7 }));
def('rock', { w: 1.4, d: 1.2, h: .9, mat: 'concrete', hp: 0, cover: true }, () => { S(.75, 0, .35, 0, 'rock', 0xffffff, { sy: .7, det: 0, ry: rand(0, 6) }); S(.45, .45, .25, .3, 'rock', 0xd0d0c8); });
def('haystack', { w: 1.6, d: 1.6, h: 1.6, mat: 'fabric', hp: 60, fireable: true }, () => { C(.6, .85, 1.3, 0, .65, 0, 'grass', 0xd8c070, { seg: 8 }); Cone(.65, .6, 0, 1.55, 0, 'grass', 0xd8c070, { seg: 8 }); });
def('well', { w: 1.4, d: 1.4, h: 2.2, mat: 'wood', hp: 0, cover: true }, () => { C(.65, .7, .8, 0, .4, 0, 'logs', 0xffffff, { seg: 8 }); C(.55, .55, .02, 0, .7, 0, 'water'); B(.1, 1.6, .1, -.6, 1.4, 0, 'wood_dark'); B(.1, 1.6, .1, .6, 1.4, 0, 'wood_dark'); B(1.4, .5, 1.3, 0, 2.3, 0, 'wood_dark', 0xffffff, { rz: 0 }); B(1.3, .06, .06, 0, 1.8, 0, 'wood'); });
def('woodpile', { w: 1.15, d: .9, h: .85, mat: 'wood', hp: 90, spill: 'log' }, () => { for (let r = 0; r < 4; r++) for (let i = 0; i < 5 - r; i++) C(.11, .11, .9, -.45 + i * .23 + r * .11, .11 + r * .2, 0, 'bark', 0xffffff, { rx: Math.PI / 2, seg: 6 }); });
def('takegaki',{w:2,d:.15,h:1.28,mat:'wood',hp:30},()=>{
  B(2,1.08,.12,0,.62,0,'takegaki');
  B(2,.12,.19,0,1.19,0,'wood_dark');
  B(.12,1.28,.17,-.94,.64,0,'wood_dark');
});
def('fence', { w: 2, d: .1, h: 1.3, mat: 'wood', hp: 30 }, () => { B(2, .08, .04, 0, .4, 0, 'wood', 0xa08860); B(2, .08, .04, 0, 1.0, 0, 'wood', 0xa08860); for (let i = 0; i < 8; i++) B(.12, rand(1.1, 1.3), .03, -.9 + i * .26, .62, .03, 'wood', 0xb8a070); });
def('cart_wood', { w: 1.5, d: 3.6, h: 1.1, cz: .75, mat: 'wood', hp: 80, cover: true }, () => { B(1.3, .5, 2, 0, .8, 0, 'wood'); for (const z of [-.6, .6]) C(.45, .45, .08, -.72, .45, z, 'wood_dark', 0xffffff, { rz: Math.PI / 2, seg: 8 }); for (const z of [-.6, .6]) C(.45, .45, .08, .72, .45, z, 'wood_dark', 0xffffff, { rz: Math.PI / 2, seg: 8 }); B(.08, .08, 1.6, -.2, .6, 1.8, 'wood'); B(.08, .08, 1.6, .2, .6, 1.8, 'wood'); });
def('tent', { w: 2.4, d: 2.6, h: 1.6, mat: 'fabric', hp: 50 });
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
// плакат из атласов автора (posters1/posters2); o.poster = [атлас, номер]; 18+ — только с o.adult (клуб, бар), o.adult === 'only' — только они
// плакат: o.pic — сквозной номер по двум листам (редактор), o.poster — [лист, номер] (код); 18+ — только o.adult
function pickPoster(o) {
  if (o.poster) return { a: o.poster[0], r: atlasUV(o.poster[0], o.poster[1]) };
  if (!atlasN('posters1') && !atlasN('posters2')) return null;
  const set = o.adult === 'only' ? 'poster_adult' : o.adult ? 'poster_any' : 'poster';
  return picRect(set, picOf(o, o.pic != null ? 'poster_any' : set, RNG));
}
def('poster', { pic: 'poster', w: .6, d: .02, h: .8, mat: 'paper', hp: 0, hang: 1.3, solid: false }, (r, o = {}) => {
  const P = pickPoster(o);
  if (!P || !P.r) { B(.6, .8, .01, 0, .4, 0, null, pick([0xc8a878, 0xa83a2a, 0x3a5a8a, 0x8a8a30])); return; }
  const h = o.big ? 1.1 : .62, w = Math.min(h * 1.5, h * P.r.aspect), g = new THREE.PlaneGeometry(w, h); mapUV(g, P.r);
  part(g, 0, .4, .009, M('atlas_' + P.a, 0xffffff, {stable:true,decal:true}));
});
// Makoto. Короб выступает от стены по +Z, у наклеек только лицевая плоскость.
for (const [id, index, w, h] of [['makoto_sign', 21, 1.2, 1.2], ['makoto_banner', 0, 4.4, .66]]) {
  def(id, { w, h, d: .18, mat: 'metal', hp: 0, hang: 2.2, solid: false }, () => {
    B(w, h, .17, 0, h / 2, .085, 'metal_dark', 0x48435b);
    const uv = atlasUV('makoto', index);
    if (!uv) return;
    const face = new THREE.PlaneGeometry(w - .06, h - .06);
    part(mapUV(face, uv), 0, h / 2, .18, M('atlas_makoto', 0xffffff, { basic: true }));
  });
}
for (const [id, w, h] of [['makoto_shelf', 1.46, 1.01], ['makoto_poster', .56, .87]]) {
  def(id, { pic: id, w, h, d: .01, mat: 'paper', hp: 0, hang: 1.2, solid: false }, (r, o = {}) => {
    const uv = atlasUV('makoto', picOf(o, id, r));
    if (!uv) return;
    const face = new THREE.PlaneGeometry(w, w / uv.aspect);
    part(mapUV(face, uv), 0, h / 2, .009, M('atlas_makoto', 0xffffff, {stable:true,decal:true}));
  });
}
// метро: табличка станции (metro_signs), экран или табло (metro_screens), значок-указатель; o.n — номер картинки
def('station_sign', { pic: 'sign', w: 2.3, d: .08, h: .55, mat: 'electro', hp: 0, hang: 2.2, solid: false }, (r, o = {}) => {
  const R = atlasUV('metro_signs', o.n ?? picOf(o, 'sign', RNG));
  if (!R) { B(2.2, .5, .05, 0, .25, .025, null, 0x14304a); return; }
  const h = .5, w = h * R.aspect; B(w + .08, h + .08, .05, 0, .25, .025, 'metal_dark', 0x6a6e74);
  const g = new THREE.PlaneGeometry(w, h); mapUV(g, R); part(g, 0, .25, .062, M('atlas_metro_signs', 0xffffff, { basic: true }));
});
def('metro_screen', { pic: 'screen', w: 1.2, d: .08, h: .6, mat: 'electro', hp: 12, hang: 1.35, solid: false }, (r, o = {}) => {
  const R = atlasUV('metro_screens', o.n ?? picOf(o, 'screen', RNG));
  if (!R) { B(1, .55, .05, 0, .275, .025, 'carbon'); return; }
  const h = o.h || (R.aspect > 3 ? .5 : .55), w = h * R.aspect; B(w + .06, h + .06, .05, 0, h / 2, .025, 'carbon', 0x8a8e92);
  const g = new THREE.PlaneGeometry(w, h); mapUV(g, R); part(g, 0, h / 2, .062, M('atlas_metro_screens', 0xffffff, { basic: true }));
});
def('metro_icon', { pic: 'icon', w: .32, d: .05, h: .32, mat: 'electro', hp: 0, hang: 2.3, solid: false }, (r, o = {}) => {
  const R = atlasUV('metro_screens', o.n ?? picOf(o, 'icon', RNG)); if (!R) return;
  const g = new THREE.PlaneGeometry(.3, .3); mapUV(g, R); part(g, 0, .15, .03, M('atlas_metro_screens', 0xffffff, { basic: true })); B(.32, .32, .02, 0, .15, 0, 'metal_dark', 0x4a4e54);
});
// билетный автомат: корпус и экран покупки (метро-атлас: билеты, банкомат, QR)
// Стрельбище. Рисунок колец на обеих сторонах щита.
let rangeFace;
def('range_target',{w:.82,h:.82,d:.06,mat:'wood',hp:1},()=>{
  if(!rangeFace){
    const data=new Uint8Array(32*32*4);
    for(let y=0;y<32;y++)for(let x=0;x<32;x++){
      const r=Math.hypot(x-15.5,y-15.5);
      const rgb=r<3?[224,58,32]:r<8||Math.abs(r-11)<.55||Math.abs(r-14)<.55?[37,38,43]:[234,213,167];
      data.set([...rgb,255],4*(32*y+x));
    }
    const map=new THREE.DataTexture(data,32,32);
    map.colorSpace=THREE.SRGBColorSpace;map.needsUpdate=true;
    rangeFace=patchMaterial(new THREE.MeshLambertMaterial({map}));
    rangeFace.userData.nosnap=true;
  }
  // The printed faces replace the two broad wooden faces. Keep the four edges.
  const sides=boxGeo(.82,.82,.06);
  sides.setIndex([...sides.index.array.slice(0,24)]);
  part(sides,0,.41,0,M('wood',0xffffff,{stable:true}));
  for(const s of [-1,1])part(new THREE.PlaneGeometry(.82,.82),0,.41,s*.03,rangeFace,{ry:s<0?Math.PI:0});
});
def('range_button',{w:.38,h:1.12,d:.36,mat:'metal',hp:0},()=>{
  B(.38,.08,.36,0,.04,0,'metal_dark');
  B(.13,.82,.13,0,.49,0,'metal_dark');
  B(.36,.19,.33,0,.95,0,'metal',0xd39b45);
  C(.115,.115,.045,0,1.065,0,'metal_dark');
  C(.088,.088,.05,0,1.098,0,null,0x68edbd,{em:0x26aa72});
});
def('parking_meter', { w:.9,d:.6,h:1.9,mat:'metal',hp:0,interact:'parking',light:{ y:1.4,col:0x7affdd,i:1,d:4,z:.45 } }, () => {
  B(.9,.15,.6,0,.075,0,'metal_dark');
  B(.8,1.66,.52,0,.98,0,'metal',0xe8a234);
  B(.72,.99,.08,0,1.16,.25,'metal_dark',0x293137);
  B(.56,.4,.03,0,1.35,.3,'screen',0xb7ffe2,{basic:true});
  B(.36,.055,.04,-.11,.94,.3,null,0x0c1016);
  B(.09,.09,.04,.22,.94,.3,null,0x73ffd3,{basic:true});
  B(.5,.12,.06,0,.53,.27,'metal_dark');
  B(.9,.09,.6,0,1.85,0,'metal_dark');
  B(.68,.045,.02,0,1.85,.31,null,0x84ffdb,{basic:true});
});
def('ticket_machine', { pic: 'ticket', w: .8, d: .55, h: 1.75, mat: 'electro', hp: 60 }, (r, o = {}) => {
  B(.8, 1.65, .55, 0, .825, 0, 'metal', 0x2a3a44); B(.82, .1, .57, 0, 1.7, 0, null, 0x3ad8c0, { basic: true });
  const R = atlasUV('metro_screens', o.n ?? picOf(o, 'ticket', RNG));
  if (R) { const w = .62, h = w / R.aspect, g = new THREE.PlaneGeometry(w, h); mapUV(g, R); part(g, 0, 1.25, .286, M('atlas_metro_screens', 0xffffff, { basic: true })); }
  B(.3, .04, .08, 0, .75, .3, 'metal_dark', 0x6a6e74); B(.12, .06, .02, .2, .95, .28, null, 0x1a1a1a);
});

// бар и клуб. Стеллаж — пустой: бутылки и банки на него ставит префаб «Стойка с бухлом» (prefabs.js barRack) отдельными
// предметами со своими этикетками. Твёрдость — каждая полка, стенки и верх (boxes), а не сплошная коробка: на полках стоят
// и падают с них настоящие бутылки. Неон под полками — без своего света (пул ламп); o.neon — pink / cyan / violet
const NEON = { pink: 0xff3aa8, cyan: 0x3ae0ff, violet: 0xc84aff };
const SHELF_BOXES = [[0, 1.05, -.14, .88, 1.05, .02], [-.88, 1.05, 0, .02, 1.05, .17], [.88, 1.05, 0, .02, 1.05, .17], [0, 2.09, 0, .92, .02, .17], ...[0, 1, 2, 3].map((i) => [0, .1 + i * .5, 0, .86, .015, .15])];
def('bar_shelf', { w: 1.8, d: .34, h: 2.1, mat: 'wood', hp: 0, boxes: SHELF_BOXES }, (r, o = {}) => {
  B(1.76, 2.1, .04, 0, 1.05, -.14, 'wood_dark'); for (const k of [-1, 1]) B(.04, 2.1, .32, k * .88, 1.05, 0, 'wood_dark');
  B(1.84, .04, .34, 0, 2.09, 0, 'wood_dark');
  const neon = NEON[o.neon] ?? Object.values(NEON)[Math.abs(Math.floor(o.ps ?? RNG() * 3)) % 3];
  for (let i = 0; i < 4; i++) { const y = .1 + i * .5; B(1.72, .03, .3, 0, y, 0, 'wood', 0xa08060); B(1.72, .015, .012, 0, y - .025, .156, null, neon, { basic: true }); }
});
def('beer_can', { pic: 'beer', w: .07 * PK, d: .07 * PK, h: .125 * PK, mat: 'metal', hp: 1, dyn: true, small: true, shape: 'cyl' }, (r, o = {}) => canAt(lblUV(o, 'beer')));
def('liquor', { pic: 'liquor', w: .17 * PK, d: .17 * PK, h: .33 * PK, mat: 'glass', hp: 1, dyn: true, small: true, shape: 'cyl', solid: true }, (r, o = {}) => bottleAt(0, 0, 0, lblUV(o, 'liquor'), PK));
// плакаты: 18+ (только для бара и клуба) и большой
def('poster_adult', { pic: 'poster_adult', w: .6, d: .02, h: .8, mat: 'paper', hp: 0, hang: 1.3, solid: false }, (r, o = {}) => PROPS.poster.build(r, { ...o, adult: 'only' }));
def('poster_big', { pic: 'poster', w: 1.1, d: .02, h: 1.2, mat: 'paper', hp: 0, hang: 1.1, solid: false }, (r, o = {}) => PROPS.poster.build(r, { ...o, big: true }));
// вода (envfx.js): капель с потолка и течь — струя до пола с брызгами; на потолке — мокрое пятно. Лужу рисует envfx
def('water_drip', { w: .3, d: .3, h: .05, mat: 'concrete', hp: 0, solid: false, ceil: true }, () => { const g = new THREE.CircleGeometry(rand(.12, .2), 7); g.rotateX(Math.PI / 2); part(g, 0, -.006, 0, M(null, 0x1c1e1c)); });
def('water_leak', { w: .6, d: .6, h: .05, mat: 'concrete', hp: 0, solid: false, ceil: true, emit: 'water' }, () => {
  const g = new THREE.CircleGeometry(rand(.3, .42), 8); g.rotateX(Math.PI / 2); part(g, 0, -.006, 0, M(null, 0x161816));
  for (let i = 0; i < 3; i++) B(rand(.25, .45), .012, .02, 0, -.012, 0, null, 0x0a0a0a, { ry: rand(0, 3.1) });
});
def('ceiling_lamp', { w: .3, d: 1.2, h: .1, mat: 'glass', hp: 3, solid: false, ceil: true }, () => { B(.3, .06, 1.2, 0, 0, 0, 'metal'); B(.22, .03, 1.1, 0, -.04, 0, null, 0xfff8e0, { basic: true }); });
def('hanging_bulb', { w: .2, d: .2, h: .6, mat: 'glass', hp: 2, solid: false, ceil: true }, () => { B(.01, .5, .01, 0, .25, 0, null, 0x111111); S(.07, 0, -.05, 0, null, 0xfff0c0, { basic: true }); });
def('safe', { w: .7, d: .7, h: .9, mat: 'metal', hp: 0, interact: 'safe' }, () => { B(.7, .9, .7, 0, .45, 0, 'metal_dark', 0x5a5a5a); C(.1, .1, .04, .1, .5, .36, 'metal', 0xc8a020, { rx: Math.PI / 2 }); });
def('altar', { w: 1.2, d: .8, h: 1, mat: 'concrete', hp: 0, interact: 'altar', light: { y: 1.3, col: 0xff3030, i: 1.4, d: 6, flicker: 1 } }, () => { B(1.2, 1, .8, 0, .5, 0, 'concrete_dark'); B(1.3, .1, .9, 0, 1.03, 0, 'marble', 0x8a2a2a); for (const x of [-.45, .45]) { C(.04, .05, .2, x, 1.18, 0, null, 0xe8e0c8); S(.03, x, 1.3, 0, null, 0xffa040, { basic: true }); } });
def('pedestal', { w: .8, d: .8, h: 1, mat: 'concrete', hp: 0, interact: 'pedestal' }, () => { B(.8, .9, .8, 0, .45, 0, 'marble'); B(.9, .1, .9, 0, .95, 0, 'marble', 0xc8c0b0); });
def('workbench', { w: 2, d: .9, h: 1.4, mat: 'wood', hp: 0, interact: 'forge', light: { y: 1.6, col: 0xffa040, i: 1.4, d: 5 } }, () => { B(2, .08, .9, 0, .9, 0, 'wood_dark'); for (const [x, z] of [[-.9, -.38], [.9, -.38], [-.9, .38], [.9, .38]]) B(.08, .9, .08, x, .45, z, 'metal_dark'); B(2, .8, .05, 0, 1.3, -.43, 'metal', 0x6a6a6a); B(.3, .3, .3, .6, 1.1, 0, 'metal', 0x8a3a2a); B(.06, .5, .06, -.5, 1.2, -.3, 'metal'); });
def('aug_station', { w: 1.4, d: 1, h: 2.4, mat: 'metal', hp: 0, interact: 'augment', light: { y: 2, col: 0x60ffd0, i: 1.5, d: 5 } }, () => { B(1.4, .3, 1, 0, .15, 0, 'metal_dark'); B(.3, 2.2, .3, -.55, 1.2, -.35, 'metal'); B(.3, 2.2, .3, .55, 1.2, -.35, 'metal'); B(1.4, .3, .6, 0, 2.3, -.2, 'metal'); B(.8, 1.6, .02, 0, 1.2, -.45, 'screen', 0xffffff, { basic: true }); });
def('mystery_box', { w: 1, d: .7, h: .7, mat: 'metal', hp: 0, interact: 'mystery', light: { y: 1, col: 0xc8a2ff, i: 1, d: 4, flicker: 0 } }, relayChest);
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
// терминал эвакуации: появляется в комнате босса после победы (game.js). Экран — Q, мелочи в текстуре
def('evac_terminal', { w: 1.1, d: .8, h: 1.9, mat: 'electro', hp: 0, interact: 'evac', light: { y: 1.5, col: CYAN, i: 1.15, d: 5, z: .45 } }, () => {
  B(1.1, .1, .8, 0, .05, 0, 'metal_dark', GRA);
  B(.56, 1.0, .42, 0, .55, -.06, 'carbon');
  B(.6, .06, .46, 0, .32, -.06, 'metal', 0x3a3b40);
  for (const k of [-1, 1]) { B(.02, .78, .02, k * .29, .55, .16, null, GOLD, { basic: true }); B(.1, .02, .02, k * .4, 1.02, .2, null, GOLD, { basic: true }); }
  const th = -.5, rot = (y, z) => [y * Math.cos(th) - z * Math.sin(th), y * Math.sin(th) + z * Math.cos(th)];
  B(1.0, .6, .1, 0, 1.34, .02, 'carbon', 0xffffff, { rx: th });
  { const [y, z] = rot(0, .055); Q(.86, .5, 0, 1.34 + y, .02 + z, 'screen_cyan', 0xffffff, { rx: th }); }
  for (const ly of [-.3, .3]) { const [y, z] = rot(ly, .058); B(1.02, .02, .02, 0, 1.34 + y, .02 + z, null, GOLD, { basic: true, rx: th }); }
  B(.7, .05, .26, 0, .94, .28, 'metal_dark', 0x3a3b40, { rx: -.18 });
  B(.5, .01, .03, 0, .99, .34, null, CYAN, { basic: true, rx: -.18 });
  C(.05, .07, .3, .38, 1.62, -.16, 'metal', 0x4a4a50);
  B(.06, .12, .06, .38, 1.8, -.16, null, CYAN, { basic: true });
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
def('ad_screen', { pic:'ads', w: 1.3, d: .12, h: 2.4, mat: 'electro', hp: 0, hang: .6, solid: false, light: { y: 1.2, col: GOLD, i: 1.2, d: 6, z: .6 } }, (r,o) => {
  B(1.3, 2.4, .1, 0, 1.2, .05, 'carbon');
  const ads=adFaces(o,true);
  for (const g of ads) part(g,0,1.2,.11,M('atlas_ads',0xffffff,{basic:true,stable:true}));
  if (!ads.length) Q(1.16,2.26,0,1.2,.11,'ad_cyber');
  for (const k of [-1, 1]) B(.02, 2.36, .02, k * .62, 1.2, .1, null, GOLD, { basic: true }); });
def('cyber_pillar', { w: .7, d: .7, h: 3.2, mat: 'concrete', hp: 0, light: { y: 2.6, col: GOLD, i: .8, d: 4, z: .5 } }, () => {
  B(.7, 3.2, .7, 0, 1.6, 0, 'carbon'); B(.74, .9, .74, 0, 1.6, 0, 'hex_gold', 0x9a9a9a, { tile: .74, basic: true });
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B(.03, 3.1, .03, x * .35, 1.6, z * .35, null, GOLD, { basic: true });
  B(.74, .03, .74, 0, 2.08, 0, null, GOLD, { basic: true }); B(.74, .03, .74, 0, 1.12, 0, null, GOLD, { basic: true });
});
def('aug_chair', { w: .95, d: 1.45, h: 2.3, cz: -.1, mat: 'metal', hp: 0, light: { y: 2.0, col: CYAN, i: 1.3, d: 5 } }, () => {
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
def('nest', { w: 1.8, d: 1.8, h: 2, mat: 'electro', hp: 0, interact: 'nest' }, (_,o) => {
  const heavy = o.fabType === 'heavy', shield = o.fabType === 'shield';
  const paint = heavy ? 0xff9930 : shield ? 0x28bcd4 : 0xe74937;
  const light = shield ? 0x80ffff : heavy ? 0xffd24f : 0xff4930;
  B(1.55,.29,1.56,0,.37,0,'metal_dark');
  C(.72,.76,.14,0,.56,0,'metal',0x777a81);
  C(.54,.55,.04,0,.64,0,null,light,{basic:true});
  for (const s of [-1,1]) {
    B(.38,.46,1.79,s*.7,.24,0,'metal_dark',0x4c505a);
    for(const z of [-.58,0,.58]) C(.18,.18,.04,s*.89,.24,z,'metal',0x838991,{rz:Math.PI/2});
    B(.35,1.38,.67,s*.68,1.16,0,'metal',paint);
    B(.37,.48,.72,s*.68,1.35,0,'metal_dark');
    for (const z of [-1,1]) {
      C(.073,.073,1.2,s*.69,1.13,z*.49,'metal',0xb7bdc7);
      B(.32,.33,.31,s*.69,.69,z*.49,'metal_dark');
      B(.22,.08,.04,s*.68,1.41,z*.36,null,light,{basic:true});
      if (heavy) B(.4,.54,.34,s*.68,1.69,z*.5,'metal',paint,{rx:z*.24});
    }
    B(.21,.32,.45,s*.366,1.14,0,'metal',0x858b96);
    B(.32,.056,.39,0,1.43,s*.012,null,light,{basic:true});
  }
  B(.51,.47,.41,0,1.05,0,'metal_dark');
  B(.36,.3,.36,0,1.41,0,'metal',0xa2aabb);
  C(.125,.125,.32,0,1.71,0,'metal_dark');
  B(1.79,.24,1.33,0,1.84,0,'metal_dark');
  B(1.12,.16,1.39,0,1.87,0,'metal',paint);
  B(.66,.07,1.42,0,1.88,0,null,light,{basic:true});
});

// ---------------------------------------------------------------- оружие как предмет: те же модели, что в руках у Санко
// gun_<id> — лежит на боку (стол, пол, ящик); gunw_<id> — висит на стене боком к комнате, на двух крючках. Декор: не мешает ходить, не ломается
for (const id of Object.keys(GUNS)) {
  def('gun_' + id, { w: .9, d: .3, h: .12, mat: 'metal', hp: 0, solid: false, gun: id, pose: 'lie' }, null);
  def('gunw_' + id, { w: .9, d: .14, h: .35, mat: 'metal', hp: 0, solid: false, hang: 1.4, gun: id, pose: 'wall' }, null);
}
const _gb = new THREE.Box3();
function gunProp(id, pose) {
  const { obj } = gunModel(id, { noRoll: true });   // дуло в +Z, верх +Y, pivot — рукоять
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
  if (d.device) return deviceModel(id);
  if (id === 'ad_screen' && o.ps==null && o.seed==null && at) o={...o,x:at.x,z:at.z};
  if (id === 'station_sign') o = { ...o, n: o.n ?? picOf(o, 'sign', RNG) };
  if (id === 'tent') return tent(o,at);
  if (d.woodland) return woodland(id);
  if (id === 'mystery_box') return relayChest();
  if (d.gun) { const g = gunProp(d.gun, d.pose); g.userData.prop = id; return g; }
  let obj;
  if (d.ks && o.model !== 'box') {
    let kid = o.model && d.ks.some((k) => k[0] === o.model) ? o.model : null;
    if (!kid) {
      const s = o.seed != null ? +o.seed : at ? at.x * 12.9898 + at.z * 78.233 : RNG() * 1e5, u = Math.abs(Math.sin(s * 1.7 + 0.3) * 43758.5453) % 1;
      let w = u * d.ks.reduce((a, k) => a + k[1], 0); kid = d.ks[d.ks.length - 1][0]; for (const [k, kw] of d.ks) { w -= kw; if (w <= 0) { kid = k; break; } }
    }
    const m = furniture(kid);
    // kid — какая модель выпала (у машин разные габариты): по нему считается коллизия (room.js spawnProp)
    if (m) { const g = new THREE.Group(); g.add(m); g.userData.prop = id; g.userData.kid = kid; return g; }
  }
  // у предмета с моделью может быть своя сборка на случай, когда модели нет
  if (d.k && (ASSETS.furniture[d.k] || !d.build)) {
    obj = furniture(d.k);
    if (!obj) return null;
    if (d.fit && ASSETS.furnSize[d.k]) { const s = ASSETS.furnSize[d.k]; d.w = s.x; d.h = s.y; d.d = s.z; d.fit = false; }
    const holder = new THREE.Group(); holder.add(obj); obj.rotation.y = (d.kr || 0);
    // лут-вариант заводской модели: своя метка (кольцо-бирка), чтобы вещь не путалась с обстановкой
    if (d.build) { P.length = 0; d.build(RNG, o); holder.add(bake(id)); }
    obj = holder;
  } else {
    d.build(RNG, o);
    obj = bake(id);
  }
  const g = obj.isGroup ? obj : (() => { const gg = new THREE.Group(); gg.add(obj); return gg; })();
  if(d.tech)techDetails(id,g);
  g.userData.prop = id;
  if (id === 'station_sign') g.userData.stationIndex = o.n;
  return g;
}

// части предмета без сборки в меш: [{ geo, m }] в его координатах — мелочь на полу сливается со статикой комнаты (room.js addStatic)
export function propParts(id, o = {}) {
  const d = PROPS[id]; if (!d || !d.build || d.k || d.ks || d.gun || id === 'mystery_box') return [];
  P.length = 0; d.build(RNG, o); const out = P.slice(); P.length = 0; return out;
}

registerYard({ def, B, C, part, M });
registerTech({def,B,C});
