// Планировки комнат по зонам. Каждая комната — про что-то: кухня, казарма,
// опенспейс, платформа. Мебель расставлена по назначению, враги — в позах по месту.
import { crane, fracture, skySpan } from './districts.js';
import { PROPS, propParts } from './props.js';
import { DOOR_W, RoomBuilder } from './room.js';
import * as THREE from 'three';
import { mat } from './ps1.js';
import { DIRS, OPP, prepCell, GW, GH } from './floorgen.js';
import { makeRng, shuffle } from './util.js';
import { ZONES, LINKS } from './zones.js';
import { registerForest } from './lay_forest.js';
import { registerTown } from './lay_town.js';
import { registerClub } from './lay_club.js';
import { registerPort } from './lay_port.js';
import { registerDepot } from './lay_depot.js';
import { prefersAuthored, pickRoomTpl, assignTpl, buildTemplate, recordBuild, escalatorAt, doorWants } from './tpl.js';
import { place, LAYER, snap, frame, barRack } from './prefabs.js';
import { neonDress, cyberDress, billboardF } from './neon.js';
import { signGantry, speedSign, kmPost, signLines, ROAD_NAMES } from './signs.js';
import { doorRoads, buildRoads, mainRoad, roadSpan } from './roads.js';

const PI = Math.PI, HP = PI / 2;
const T = {};
const BY_NAME = {};
function add(zones, kinds, fn) { for (const z of [].concat(zones)) { BY_NAME[z + ':' + fn.name] = fn; for (const k of [].concat(kinds)) ((T[z] ||= {})[k] ||= []).push(fn); } }

// ------------------------------------------------------------------ наборы
function tableSet(B, x, z, rot, o = {}) {
  const t = B.put(o.table || 'table', x, z, rot, { pad: 0.7 });
  if (!t) return null;
  const d = PROPS[o.table || 'table'];
  const chair = o.chair || 'chair';
  const seats = [];
  const along = d.w / 2 - 0.35, side = d.d / 2 + 0.38;
  const c = Math.cos(rot), s = Math.sin(rot);
  const L = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  const n = o.n ?? 4;
  const spots = n >= 6 ? [[-along, side, PI], [0, side, PI], [along, side, PI], [-along, -side, 0], [0, -side, 0], [along, -side, 0]] : [[-along * .6, side, PI], [along * .6, side, PI], [-along * .6, -side, 0], [along * .6, -side, 0]];
  for (const [lx, lz, r] of spots.slice(0, n)) {
    const [px, pz] = B.zoneId === 'office' ? L(Math.sign(lx) * (n >= 6 ? 1 : .5), Math.sign(lz) * Math.ceil(side * 2) / 2) : L(lx, lz);
    const jitter = B.zoneId === 'office' ? 0 : B.R(-0.3, 0.3);
    const ch = B.put(chair, px, pz, rot + r + jitter, B.zoneId === 'office' ? { pad: 0 } : { force: true });
    if (ch) seats.push({ x: px, z: pz, rot: rot + r + PI });
  }
  // на столе — следы жизни
  const items = o.items || ['bottle', 'can', 'books', 'plant_small', 'lamp_table', 'laptop', 'radio'];
  for (let i = 0; i < (o.nItems ?? B.Ri(1, 3)); i++) B.on(B.pick(items), t, B.R(-along, along), B.R(-d.d * .3, d.d * .3), B.R(0, 6.28));
  if (o.npc) for (const st of seats) if (B.chance(o.npc)) B.npc(st.x, st.z, st.rot, 'Sit');
  return t;
}
function deskPod(B, x, z, rot, o = {}) {
  const dk = B.put(o.desk || 'desk', x, z, rot, { pad: 0.5 });
  if (!dk) return null;
  if(!dk.def.tech){
    B.on('monitor', dk, 0, -0.12, rot + PI);
    B.on('keyboard', dk, 0, 0.15, rot + PI);
  }
  if (B.chance(0.5)) B.on(B.pick(['lamp_table', 'plant_small', 'books', 'can', 'coffee', 'radio']), dk, B.R(.35, .55) * (B.chance(.5) ? 1 : -1), -0.1);
  const c = Math.cos(rot), s = Math.sin(rot);
  const gap = o.aligned ? 1 : .75, cx = x + gap * s, cz = z + gap * c;
  B.put(o.chair || 'office_chair', cx, cz, rot + PI + (o.aligned ? 0 : B.R(-0.5, 0.5)), o.aligned ? {pad:0} : { force: true });
  if (o.npc && B.chance(o.npc)) B.npc(cx, cz, rot + PI, 'Sit');
  return dk;
}
function bedSet(B, side, t, o = {}) {
  const id = o.bed || 'bed';
  const b = B.wall(side, id, t, { pad: 0.3 });
  if (!b) return null;
  const d = PROPS[id];
  const c = Math.cos(b.rot), s = Math.sin(b.rot);
  const nx = b.x + (d.w / 2 + 0.3) * c, nz = b.z - (d.w / 2 + 0.3) * s;
  const ns = B.put('nightstand', nx + 0, nz + 0, b.rot, { pad: 0.02 });
  if (ns) B.on(B.pick(['lamp_table', 'books', 'bottle', 'radio']), ns, 0, 0);
  if (o.npc && B.chance(o.npc)) B.npc(b.x, b.z, b.rot + PI, 'Sit');
  return b;
}
function kitchenRun(B, side, o = {}) {
  const seq = o.seq || ['fridge', 'kcab', 'ksink', 'kcab_drawer', 'stove', 'kcab'];
  const row = B.wallRow(side, seq, { space: 0, start: o.start ?? 0.4 });
  for (const p of row) {
    if (p.id === 'kcab' || p.id === 'kcab_drawer') { if (B.chance(0.6)) B.on(B.pick(['microwave', 'coffee', 'blender', 'bottle', 'can', 'plant_small']), p, B.R(-.2, .2), 0); }
    if (p.id !== 'fridge' && !(B.zoneId === 'office' && B.cell.outer?.['NESW'.indexOf(side)]) && B.chance(0.7)) { const k = B.put('kupper', p.x, p.z, p.rot, { force: true, y: 1.45 }); }
  }
  return row;
}
function shelfRows(B, id, o = {}) {
  const d = PROPS[id]; const gap = o.gap ?? 1.8;
  const horiz = o.axis === 'x';
  const span = horiz ? B.d : B.w, len = horiz ? B.w : B.d;
  const rows = Math.floor((span - 3) / (d.d + gap));
  const out = [];
  for (let r = 0; r < rows; r++) {
    const off = -span / 2 + 1.8 + r * (d.d + gap) + d.d / 2;
    const cnt = Math.floor((len - 4.5) / d.w);
    for (let i = 0; i < cnt; i++) {
      if (o.breakEvery && i % o.breakEvery === o.breakEvery - 1) continue;
      const along = -((cnt - 1) * d.w) / 2 + i * d.w;
      const p = horiz ? B.put(id, along, off, 0, { pad: 0.02 }) : B.put(id, off, along, HP, { pad: 0.02 });
      if (p) out.push(p);
    }
  }
  return out;
}
// перегородка внутри комнаты со проёмом
function partition(B, x1, z1, x2, z2, o = {}) {
  const tex = o.tex || B.wallTex, H = o.h || (B.indoor ? B.H : 2.8), T = 0.15;
  const horiz = Math.abs(z1 - z2) < 1e-3;
  const L = horiz ? Math.abs(x2 - x1) : Math.abs(z2 - z1);
  const a0 = horiz ? Math.min(x1, x2) : Math.min(z1, z2);
  const doorAt = o.door ?? 0.5, dw = o.dw ?? 1.1;
  const cuts = o.noDoor ? [[a0, a0 + L]] : [[a0, a0 + L * doorAt - dw / 2], [a0 + L * doorAt + dw / 2, a0 + L]];
  for (const [a, b] of cuts) {
    if (b - a < 0.05) continue;
    const c = (a + b) / 2;
    if (horiz) B.solidBox(c, H / 2, z1, b - a, H, T, tex, o.col ?? 0xffffff);
    else B.solidBox(x1, H / 2, c, T, H, b - a, tex, o.col ?? 0xffffff);
  }
  if (!o.noDoor) { const c = a0 + L * doorAt; if (H > 2.2) { if (horiz) B.solidBox(c, (H + 2.1) / 2, z1, dw, H - 2.1, T, tex, o.col ?? 0xffffff, { noNav: true, noCol: true }); else B.solidBox(x1, (H + 2.1) / 2, c, T, H - 2.1, dw, tex, o.col ?? 0xffffff, { noNav: true, noCol: true }); } }
}
function clutter(B, kind, n) {
  const sets = {
    home: ['bottle', 'can', 'books', 'box', 'pillow', 'teddy', 'trash_bag', 'bucket', 'can_crushed', 'pack_litter', 'cig_pack', 'food_box', 'tin'],
    office: ['box', 'books', 'can', 'bottle', 'trashcan', 'plant_small', 'keyboard', 'can_crushed', 'gum_pack', 'food_box'],
    street: ['bottle', 'can', 'trash_bag', 'tire', 'cone', 'bucket', 'plank', 'can_crushed', 'can_crushed', 'pack_litter', 'pack_litter', 'cig_pack'],
    site: ['plank', 'bucket', 'cone', 'can', 'bottle', 'pipe', 'gas_can', 'can_crushed', 'cig_pack', 'tin'],
    mil: ['ammo_box', 'can', 'bottle', 'box', 'gas_can', 'bucket', 'tin', 'tin', 'food_box', 'cig_pack'],
    forest: ['bottle', 'can', 'bucket', 'log', 'plank', 'can_crushed', 'tin'],
    shop: ['can', 'bottle', 'box', 'box_open', 'tin', 'food_box', 'gum_pack', 'cig_pack', 'pack_litter'],
  }[kind] || ['bottle', 'can'];
  B.litter(sets, n);
}
function cover(B, ids, n, o = {}) { return B.scatter(ids, n, { pad: o.pad ?? 1.1, rot: o.rot, area: o.area }); }
function guards(B, n, area) { for (let i = 0; i < n; i++) { const x = B.R(area?.[0] ?? -B.hw + 2, area?.[2] ?? B.hw - 2), z = B.R(area?.[1] ?? -B.hd + 2, area?.[3] ?? B.hd - 2); if (B.free(x, z, .6, .6, .1)) B.npc(x, z, B.R(0, 6.28), B.chance(.3) ? 'Talk' : 'Idle'); } }
function sideWithoutDoor(B, pref = ['N', 'S', 'E', 'W']) { const idx = { N: 0, E: 1, S: 2, W: 3 }; return pref.filter((s) => !B.doors[idx[s]] && !B.secret.includes(idx[s])); }
// крыша, которая прячется, когда игрок внутри
function roofed(B, x, z, w, d, h, tex = 'wood_dark') {
  (B.roofs ||= []).push({ x, z, w, d, h, tex });
}
// изба/сарай: стены с проёмом двери и окном
function hut(B, x, z, w, d, o = {}) {
  const H = o.h || 2.5, tex = o.tex || 'logs', T = 0.25;
  const face = o.face ?? 2;  // сторона двери: 0 N,1 E,2 S,3 W
  const walls = [[x - w / 2, z - d / 2, x + w / 2, z - d / 2, 0], [x + w / 2, z - d / 2, x + w / 2, z + d / 2, 1], [x - w / 2, z + d / 2, x + w / 2, z + d / 2, 2], [x - w / 2, z - d / 2, x - w / 2, z + d / 2, 3]];
  for (const [x1, z1, x2, z2, s] of walls) {
    if (s === face) partition(B, x1, z1, x2, z2, { tex, h: H, dw: 1.2, door: 0.5 });
    else if (o.window !== false && (s + 2) % 4 === face) partition(B, x1, z1, x2, z2, { tex, h: H, dw: 1.0, door: 0.5, window: true });
    else partition(B, x1, z1, x2, z2, { tex, h: H, noDoor: true });
  }
  B.mark(x, z, w, d, false);  // внутрь не лезет случайный реквизит снаружи
  roofed(B, x, z, w + 0.6, d + 0.6, H, o.roof || 'wood_dark');
  return { x, z, w, d, H };
}
function unmark(B, x, z, w, d) { B.rect(x, z, w, d, (k) => { if (B.occ[k] === 1 && !B.block[k]) B.occ[k] = 0; }); }

// ================================================================== ЛЕС

// ================================================================== ГОРОД

function gridCover(B,ids,n) {
  const pos=half=>B.Ri(-Math.floor(half-2), Math.floor(half-2));
  for(let i=0;i<12*n && n>0;i++){
    const x=pos(B.hw),z=pos(B.hd);
    if(Math.abs(x)<1.5 || Math.abs(z)<1.5 || (B.type==='boss' && Math.abs(x)<5 && Math.abs(z)<5)) continue;
    if(B.put(B.pick(ids),x,z,B.Ri(0,3)*HP,{pad:.65}))n--;
  }
}
// ================================================================== СТРОЙКА
add('construction', ['normal', 'boss', 'arena', 'start', 'champion'], function site(B) {
  if(B.type==='boss'){
    B.bossSpot={x:0,z:0};
    B.rect(0,0,14,14,k=>{B.occ[k]=2;});
  }
  crane(B);
  B.floorTex = B.pick(['dirt', 'sand']);
  B.floorPatches = [{ x: B.R(-3, 3), z: B.R(-3, 3), w: B.R(6, 10), d: B.R(6, 10), tex: 'concrete' }];
  const sides = ['N', 'E', 'S', 'W']; for (const s of sides) if (B.chance(.5)) B.wall(s, 'scaffold', B.R(-.6, .6));
  gridCover(B, ['bricks', 'cpipe', 'mixer', 'pallet', 'ibeam', 'rebar', 'spool', 'cblock', 'wheelbarrow'], Math.round(B.w * B.d / 30));
  B.put('trailer', -B.hw + 2.5, B.R(-B.hd * .5, B.hd * .5), 0); B.put('portapotty', B.hw - 1.5, -B.hd + 1.5);
  for (let i = 0; i < 2; i++) B.put('lamp_post', B.R(-B.hw + 2, B.hw - 2), B.R(-B.hd + 2, B.hd - 2));
  B.npc(B.R(-3, 3), B.R(-3, 3), 0, 'Talk'); clutter(B, 'site', 14); guards(B, 3);
});
add('construction', ['normal', 'arena', 'columns'], function frame(B) {
  crane(B);
  // бетонный каркас: колонны сеткой, недоложенные стены
  B.floorTex = 'concrete';
  const step = 5;
  for (let x = -B.hw + step; x < B.hw - 1; x += step) for (let z = -B.hd + step; z < B.hd - 1; z += step) if (B.free(x, z, .6, .6, 0)) B.put('pillar_square', x, z, 0, { force: true });
  for (let i = 0; i < 3; i++) { const x = B.R(-B.hw + 3, B.hw - 3), z = B.R(-B.hd + 3, B.hd - 3); if (B.free(x, z, 3, .3, .5)) B.solidBox(x, .6, z, 3, 1.2, .25, 'brick', 0xffffff); }
  gridCover(B, ['rubble', 'bricks', 'pallet', 'rebar', 'cblock'], 8);
  clutter(B, 'site', 10); guards(B, 3);
});
add('construction', ['normal', 'shop', 'treasure', 'quiet', 'mini', 'forge'], function cabin(B) {
  B.indoor = true; B.H = 2.6; B.ceilTex = 'plaster'; B.wallTex = 'wood'; B.floorTex = 'linoleum';
  const s = sideWithoutDoor(B);
  B.wall(s[0] || 'N', 'locker', -0.7); B.wall(s[0] || 'N', 'locker', -0.5); B.wall(s[0] || 'N', 'locker', -0.3);
  tableSet(B, 0, 0, 0, { table: 'table', chair: 'chair', n: 4, npc: 0.5, items: ['bottle', 'can', 'radio', 'books'] });
  B.wall(s[1] || 'S', 'desk', 0.4); B.wall(s[1] || 'S', 'shelf_metal', -0.4);
  B.put('stove_old', B.hw - 0.6, -B.hd + 0.6, -HP); B.put('mattress', -B.hw + 0.7, B.hd - 1.3, 0);
  B.light(0, 0, { fixture: 'hanging_bulb', i: 1.4, d: 7 });
  clutter(B, 'site', 8);
});

// ================================================================== БУНКЕР
add('bunker', ['normal', 'start', 'champion'], function barracks(B) {
  B.floorTex = 'concrete_dark'; B.wallTex = B.pick(['concrete', 'plaster']);
  const s = sideWithoutDoor(B);
  for (const side of s.slice(0, 2)) { const row = []; for (let t = -0.8; t <= 0.81; t += 0.4) { const b = B.wall(side, 'bunk', t, { pad: 0.15 }); if (b) row.push(b); } row.forEach((b) => { if (B.chance(.4)) B.npc(b.x, b.z, b.rot + PI, 'Sit'); }); }
  for (const side of s.slice(2)) B.wallRow(side, ['locker'], { space: 0.02 });
  tableSet(B, 0, 0, 0, { table: 'steel_table', chair: 'chair', n: 4, npc: .4, items: ['can', 'bottle', 'radio', 'ammo_box'] });
  B.lampGrid(5, { fixture: 'ceiling_lamp', dark: 0.25 });
  B.put('gas_mask_rack', 0, -B.hd + 0.12, 0, { force: true });
  clutter(B, 'mil', 10); guards(B, 2);
});
add('bunker', ['normal', 'arena'], function mess(B) {
  B.floorTex = 'tiles_floor'; B.wallTex = 'tiles_white';
  const rows = Math.max(1, Math.floor((B.d - 6) / 3));
  for (let r = 0; r < rows; r++) { const z = -B.hd + 3.5 + r * 3; tableSet(B, -B.hw * 0.35, z, 0, { table: 'steel_table', chair: 'stool', n: 6, npc: .25, items: ['can', 'bottle', 'bucket'] }); tableSet(B, B.hw * 0.35, z, 0, { table: 'steel_table', chair: 'stool', n: 6, npc: .25, items: ['can', 'bottle'] }); }
  const s = sideWithoutDoor(B)[0] || 'N'; kitchenRun(B, s, { seq: ['ksink', 'stove', 'stove', 'kcab', 'fridge'] });
  B.lampGrid(4.5, { fixture: 'ceiling_lamp', dark: 0.3 }); clutter(B, 'mil', 8);
});
add('bunker', ['normal', 'wshop', 'treasure', 'vault'], function armory(B) {
  B.floorTex = 'metal'; B.wallTex = 'concrete';
  shelfRows(B, 'shelf_metal', { gap: 2.2 });
  cover(B, ['mil_crate', 'mil_crate', 'ammo_box', 'crate', 'gas_cyl'], 8, { pad: .5 });
  B.lampGrid(5, { fixture: 'ceiling_lamp', dark: 0.3 }); clutter(B, 'mil', 8); guards(B, 2);
});
add('bunker', ['normal', 'boss', 'augment'], function command(B) {
  B.floorTex = 'metal'; B.wallTex = 'concrete';
  const s = sideWithoutDoor(B);
  for (const side of s.slice(0, 2)) for (let t = -0.6; t <= 0.61; t += 0.6) { const c = B.wall(side, 'console', t); if (c) { const cc = Math.cos(c.rot), ss = Math.sin(c.rot); B.put('office_chair', c.x + ss * 1.0, c.z + cc * 1.0, c.rot + PI, { force: true }); if (B.chance(.5)) B.npc(c.x + ss * 1.0, c.z + cc * 1.0, c.rot, 'Sit'); } }
  if (B.type !== 'boss') B.put('map_table', 0, 0, 0);
  B.wall(s[2] || 'E', 'server', 0); B.emit('server', 0, 1, 0);
  B.lampGrid(5, { fixture: 'ceiling_lamp', col: 0xd0ffd0 });
  clutter(B, 'office', 8);
});
add('bunker', ['normal', 'arena', 'nest', 'hives'], function generator(B) {
  B.floorTex = 'metal'; B.wallTex = 'concrete_dark';
  for (let i = 0; i < 2; i++) B.put('generator', B.R(-B.hw + 3, B.hw - 3), B.R(-B.hd + 3, B.hd - 3), B.chance(.5) ? 0 : HP, { pad: 1 });
  cover(B, ['barrel', 'barrel_red', 'gas_cyl', 'pipe', 'spool', 'crate'], 8);
  for (const s of sideWithoutDoor(B).slice(0, 1)) B.wallRow(s, ['shelf_metal'], {});
  B.lampGrid(6, { fixture: 'ceiling_lamp', col: 0xffd080, dark: 0.4, flicker: 1 });
  B.emit('generator', 0, 1, 0); B.emit('drip', B.R(-3, 3), 2, B.R(-3, 3)); clutter(B, 'mil', 6); guards(B, 2);
});
add('bunker', ['normal', 'quiet', 'sacrifice', 'mini'], function medbay(B) {
  B.floorTex = 'tiles_floor'; B.wallTex = 'tiles_white';
  const s = sideWithoutDoor(B);
  for (const side of s.slice(0, 2)) for (let t = -0.7; t <= 0.71; t += 0.47) B.wall(side, 'hospital_bed', t, { pad: .2 });
  B.wall(s[2] || 'N', 'locker', 0.3); B.wall(s[2] || 'N', 'filing', 0); B.put('steel_table', 0, 0, 0);
  B.lampGrid(4, { fixture: 'ceiling_lamp', col: 0xe0f0ff, dark: 0.3 }); clutter(B, 'home', 5);
});

// ================================================================== ОФИС
// B1. Сквозной проезд в обеих осях, остров оплаты рядом с центром.
// Северо-восточное место оставлено под служебный лифт к боссу.
add('office', ['point'], function undergroundParking(B) {
  B.floorTex='concrete_dark'; B.wallTex='concrete'; B.ceilTex='concrete_dark';
  const trim={noCol:true,noNav:true};
  const stripe=(x,z,w,d,col=0xd6cfab)=>(B.floorPatches ||= []).push({x,z,w,d,col,tex:null,y:.012});
  const placard=(text,x,y,z,ry,pw,ph,bg='#203b48')=>B.label(text,x,y,z,ry,
    {w:160,h:48,size:29,pw,ph,bg,fg:'#eee7d1',border:'#a2ac94'});
  for(const a of [-1,1]) for(const b of [-1,1]) {
    const lift=a===1&&b===-1;
    const count=lift?2:3;
    for(let i=0;i<=count;i++)stripe(a*(2.5+3*i),b*6.5,.1,5);
    for(let i=0;i<count;i++){
      const x=a*(4+3*i);
      B.solidBox(x,.065,b*8.5,1.8,.13,.2,'hazard',0xc8bc86,trim);
      if(a<0&&b>0&&i===0) {
        B.put('cone',x-.5,5); B.put('cone',x+.5,5.5); B.put('box',x,7);
      } else if(i!==1||B.chance(.45))B.put(B.pick(['car_sedan','car_hatch','car_taxi','car_suv']),x,b*6, b>0?PI:0);
    }
    const px=a*5.5,pz=b*3;
    B.solidBox(px,B.H/2,pz,.7,B.H,.7,'concrete',0x979b92);
    B.solidBox(px,.68,pz,.74,.5,.74,'hazard',0xdec16a,trim);
    B.solidBox(px,1.86,pz,.73,.66,.73,'metal',b<0?0x356475:0x9d5031,trim);
    placard('B1',px,1.86,pz-b*.38,b<0?0:PI,.62,.34,b<0?'#244d59':'#804834');
    B.light(a*6,b*5,{y:B.H-.25,i:1.55,d:9,col:0xb1cdd2,fixture:'ceiling_lamp',flicker:0});
  }
  for(const z of [-3,3]) {
    B.solidBox(0,B.H-.15,z,B.w,.26,.45,'metal_dark',0x595c5c,trim);
    B.solidBox(0,B.H-.1,z+.45,B.w,.14,.14,'metal',0x962d23,trim);
    B.light(0,z,{y:B.H-.4,i:1.1,d:7,col:0xffe6b2,fixture:'ceiling_lamp',flicker:0});
  }
  for(const a of [-1,1]) for(let i=0;i<4;i++)stripe(a*(3+i*2.5),0,1.4,.11,0xe6a43b);
  B.put('parking_meter',-3,-2.5,0,{nobreak:true,force:true});
  for(const x of [-4,-2])B.put('cone',x,-2.5);
  B.solidBox(-3,2.52,-2.65,1.4,.68,.12,'metal_dark',0x273342,trim);
  placard('P  B1',-3,2.52,-2.57,0,1.35,.61,'#145467');
  placard('B1   01',-7,1.85,-B.hd+.03,0,3.8,1.1);
  placard('B1   02',7,1.85,B.hd-.03,PI,3.8,1.1);
  const x=B.hw-3.5;
  B.solidBox(x,1.2,-B.hd+.09,2.6,2.4,.17,'metal',0x4d5659,trim);
  for(const k of [-1,1])B.solidBox(x+k*.55,1.1,-B.hd+.2,1.07,2.2,.06,'metal',0x9ca5a5,trim);
  placard('B1',x,2.58,-B.hd+.18,0,1.35,.36);
  B.light(x,-B.hd+1,{i:1.3,d:4,col:0xf79d52,fixture:false});
  B.emit('generator',-3,1,-2.5);
});
// Центральный крест оставляем под проходы. В каждом секторе ищем
// ближайшее место для полного комплекта, включая отодвинутые стулья.
function officeSet(B,sx,sz,x,z,items,turn=0){
  const f=frame(B,0,0,turn);
  const parts=items.map(([id,u,v,a=0])=>{
    const [dx,dz]=f.pt(u,v),rot=f.th+a*HP,d=PROPS[id];
    const swap=Math.abs(Math.sin(rot))>.7;
    return {id,dx,dz,rot,w:swap?d.d:d.w,h:swap?d.w:d.d};
  });
  const positions=[];
  for(let i=1.5;i<B.hw;i+=.5)for(let j=1.5;j<B.hd;j+=.5)
    positions.push([sx*i,sz*j,(i-x)**2+(j-z)**2]);
  positions.sort((a,b)=>a[2]-b[2]);
  for(const [px,pz] of positions){
    if(!parts.every(p=>{
      const u=px+p.dx,v=pz+p.dz;
      const a=sx*u-p.w/2,b=sz*v-p.h/2;
      return a>=1.2&&b>=1.2&&(B.type!=='boss'||Math.max(a,b)>=4)&&B.free(u,v,p.w,p.h,0);
    }))continue;
    // Комплект проверен целиком. Край сиденья и столешницы могут
    // попасть в одну ячейку 0,5 м при фактическом зазоре между ними.
    const out=parts.map(p=>B.put(p.id,px+p.dx,pz+p.dz,p.rot,{force:true}));
    return out;
  }
  return null;
}
const sectors=[[-1,-1],[1,-1],[1,1],[-1,1]];
// У мебели из набора Kenney спинка вдоль +Z. У проектора там клавиатура.
function station(B,sx,sz,x,z,executive=false){
  const pieces=[['holo_desk',0,0],['office_chair',0,1]];
  if(executive)pieces.push(['chair_cushion',-.5,-1,2],['chair_cushion',.5,-1,2]);
  const set=officeSet(B,sx,sz,x,z,pieces,sz<0?180:0);
  if(set?.[0])B.on(B.pick(['bottle','can','plant_small']),set[0],.54,.16);
  return set;
}
function lounge(B,sx,sz,x,z){
  const set=officeSet(B,sx,sz,x,z,[['table_glass',0,0],['sofa',0,1.5],['armchair',-1.5,0,-1],['armchair',1.5,0,1]],sz<0?180:0);
  if(set?.[0]){
    const t=set[0]; B.put('rug',t.x,t.z,t.rot);B.on('books',t,-.25,0);B.on('can',t,.35,0);
  }
  return set;
}
function briefing(B,sx,sz,x,z,city){
  const group=[[city?'holo_table':'table',0,0]];
  for(const sign of [-1,1])for(const u of city?[-1,0,1]:[-.5,.5])
    group.push(['office_chair',u,sign*(city?1.5:1),sign>0?0:2]);
  const set=officeSet(B,sx,sz,x,z,group,B.hw>B.hd?90:0);
  if(!city&&set?.[0]){B.on('laptop',set[0],-.35,0);B.on('bottle',set[0],.4,.1);}
  return set;
}
// Рабочая стена может иметь дверь, но не панорамное стекло.
// Отсчёт от угла позволяет сохранить пары шкафов по обе стороны проёма.
function officeWalls(B,rows,limit=8,first=0){
  let n=0;
  const area=B.w*B.d;
  // В маленьких комнатах оставляем места под базу уборщика и сервисные доки.
  const runs=Math.min(limit,Math.max(2,Math.floor(area/54)));
  for(let i=0;i<4;i++){
    const k=(first+i)%4;
    if(B.cell.outer?.[k])continue;
    const span=k%2?B.hd:B.hw,depth=k%2?B.hw:B.hd;
    for(const sign of [-1,1]){
      if(n>=runs)return;
      let u=span-1;
      const row=rows[n++%rows.length];
      for(const id of row){
        if(['safe','coffee_arm'].includes(id)&&B.props.some(p=>p.id===id))continue;
        const d=PROPS[id],w=Math.ceil(d.w*2)/2;
        u-=Math.ceil(w)/2;
        const v=depth-Math.ceil((d.d/2+.05)*2)/2;
        if(u-w/2<1.5)break;
        const x=k%2?(k===1?v:-v):sign*u,z=k%2?sign*u:(k===2?v:-v);
        const p=B.put(id,x,z,-k*HP+(d.k?PI:0),{pad:0});
        if(p){
          if(id==='bsink')B.put('mirror',x+Math.sin(k*HP)*.33,z-Math.cos(k*HP)*.33,p.rot);
          if(id==='kcab')B.on('microwave',p);
          if(id==='kcab_drawer')B.on('coffee',p);
          if(id==='bookcase_low')B.on('plant_small',p);
        }
        u-=Math.ceil(w)/2;
      }
    }
  }
}
const printRow=['copier','filing','filing','plant'];
const libraryRow=['bookcase_wide','bookcase_open','bookcase_low','plant'];
const drinksRow=['water_cooler','plant','bookcase_low'];
// Низкие разделители на внутренней границе зон, рядом с проходом.
function dividers(B){
  if(B.w*B.d<280)return;
  for(const [sx,sz] of sectors){
    const a=sx===sz?90:0;
    officeSet(B,sx,sz,3,3,[['smart_partition',0,0],['plant',1.5,0]],a);
  }
}
function cafePair(B,sx,sz){
  // Компактная пара у угла для комнат с четырьмя дверями.
  const set=officeSet(B,sx,sz,3,3,[['table_round',0,0],['chair',sx,0,sx],['chair',0,sz,sz>0?0:2]]);
  if(set?.[0])B.on('bottle',set[0],.25,0);
  return set;
}

add('office', ['normal', 'start', 'arena', 'champion'], function openspace(B) {
  B.floorTex='carpet';
  for(const [sx,sz] of sectors){
    for(let z=2.5;z<=B.hd-2;z+=4)for(let x=2.5;x<=B.hw-1.5;x+=3){
      if(x>2.5&&z>2.5&&sx===sz)continue;
      const set=station(B,sx,sz,x,z);
      const desk=set?.[0];
      if(desk&&z===2.5&&x===2.5)B.put('smart_partition',desk.x,desk.z-sz,0,{pad:0});
    }
  }
  officeWalls(B,[printRow,drinksRow,libraryRow,['filing','filing','plant']],4);
  B.lampGrid(3.5,{fixture:'ceiling_lamp',dark:.15});guards(B,1);
});
add('office', ['normal', 'boss', 'arena'], function meeting(B) {
  B.floorTex='carpet';
  const x=B.hw*.55,z=B.hd*.55;
  let city=false;
  for(const [sx,sz] of sectors){
    if(!city&&briefing(B,sx,sz,x,z,true)){city=true;continue;}
    if(sx===sz&&lounge(B,sx,sz,x,z))continue;
    if(B.w*B.d<250&&sz>0)continue;
    if(!briefing(B,sx,sz,x,z,false))station(B,sx,sz,x,z);
  }
  dividers(B);
  officeWalls(B,[libraryRow,drinksRow,printRow,['bookcase_low','bookcase_low','plant']]);
  B.lampGrid(4,{fixture:'ceiling_lamp'});
});
add('office', ['normal', 'shop', 'vending', 'quiet'], function kitchenette(B) {
  B.floorTex='tiles_floor';B.wallTex='office_wall';
  officeWalls(B,[['fridge','ksink','kcab','kcab_drawer'],['coffee_arm','water_cooler'],['kcab_drawer','ksink','kcab'],drinksRow]);
  for(const [sx,sz] of sectors){
    if(sx>0&&sz>0&&lounge(B,sx,sz,B.hw*.52,B.hd*.52))continue;
    const seats=[['table_round',0,0],['chair',1,0,1],['chair',-1,0,-1]];
    const full=[...seats,['chair',0,1.5],['chair',0,-1.5,2]];
    const set=officeSet(B,sx,sz,B.hw*.55,B.hd*.55,full)||officeSet(B,sx,sz,3,3,seats);
    if(set?.[0]){B.on('bottle',set[0],-.35,0);B.on('can',set[0],.3,.15);}
    else cafePair(B,sx,sz);
    if(B.w*B.d>=380&&sx!==sz)officeSet(B,sx,sz,B.hw-3,B.hd-3,full);
  }
  dividers(B);
  B.lampGrid(3.5,{fixture:'ceiling_lamp'});
});
add('office', ['normal', 'mini', 'secret'], function toilets(B) {
  B.floorTex='tiles_white';B.wallTex='tiles_white';
  // Один компактный санузел в углу. В первую очередь ищем место для двух кабин.
  let bank=null;
  search: for(const count of [2,1])for(const k of [0,2,1,3]){
    if(B.cell.outer?.[k])continue;
    const depth=k%2?B.hw:B.hd,span=k%2?B.hd:B.hw;
    for(const sign of [-1,1]){
      const f=frame(B,0,0,-90*k),width=1.5*count;
      const u=sign*(span-1.5),mid=u-sign*(count-1)*.75;
      const [x,z]=f.pt(mid,-depth+1.25);
      if(!B.free(x,z,...f.dims(width+.12,2.38),0))continue;
      for(let j=0;j<=count;j++){
        f.box(u+sign*(.75-j*1.5),1.08,-depth+1.25,.10,2.16,2.5,'metal',0x435557);
        if(j===count)break;
        const at=u-sign*j*1.5;
        f.put('toilet',at,-depth+1,180);
        f.put('wc_door',at,-depth+2.5);
      }
      // Исключить внутренность кабин из сетки появления и маршрутов NPC.
      B.mark(...f.pt(mid,-depth+1.25),...f.dims(width,2.5));
      if(depth>=6&&B.free(...f.pt(mid,-depth+4),...f.dims(width,.12),0))
        f.box(mid,1,-depth+4,width,2,.12,'tiles_white',0x94abaf);
      bank={k,x,z};break search;
    }
  }
  // Одна умывальная зона с зеркалами. Не вешать их на панораму.
  for(const offset of [2,1,3,0]){
    const k=((bank?.k??0)+offset)%4;
    if(B.cell.outer?.[k])continue;
    const f=frame(B,0,0,-90*k),depth=k%2?B.hw:B.hd,span=k%2?B.hd:B.hw;
    let sinks=0;
    for(const sign of [-1,1]){
      for(let u=span-1;u>=2.5&&sinks<2;u--){
        if(!f.put('bsink',sign*u,-depth+.5,180,{force:false,pad:0}))continue;
        f.put('mirror',sign*u,-depth+.16,180);sinks++;
      }
      if(sinks)break;
    }
    if(sinks)break;
  }
  if(B.w*B.d>=140){
    officeWalls(B,[['locker','locker','locker','trashcan'],['plant','water_cooler']],3,(bank?.k??0)+1);
    for(const [sx,sz] of sectors){
      if(bank&&bank.x*sx>0&&bank.z*sz>0)continue;
      officeSet(B,sx,sz,3,3,[['bench',0,0],['bench',1,0],['plant',-1,0]],sz<0?180:0);
    }
  }
  B.lampGrid(4,{fixture:'ceiling_lamp',dark:.2,flicker:1});
  if(bank)B.emit('drip',bank.x,1,bank.z);
  guards(B,1);
});
add('office', ['normal', 'treasure', 'boss'], function director(B) {
  B.floorTex='parquet';B.wallTex='wood_dark';
  const x=B.hw*.55,z=B.hd*.55;
  station(B,-1,-1,x,z,true)||station(B,-1,-1,x,z);
  lounge(B,1,1,x,z)||briefing(B,1,1,x,z,false);
  station(B,1,-1,x,z);
  briefing(B,-1,1,x,z,false);
  dividers(B);
  if(B.w*B.d>=380){
    lounge(B,1,-1,B.hw-3,B.hd-3);
    officeSet(B,-1,1,3,3,[['bookcase_low',0,0],['bookcase_low',1,0],['plant',2,0]]);
  }
  officeWalls(B,[['safe','bookcase_wide','plant'],libraryRow,printRow,drinksRow]);
  B.lampGrid(4,{fixture:'ceiling_lamp',col:0xffe8c0});
});
// Сервисная консоль и доступные с обеих сторон ряды стоек.
function serviceRows(B,archive){
  const id=archive?'shelf_metal':'server';
  for(const [sx,sz] of sectors){
    if(sx===-1&&sz===-1){
      station(B,sx,sz,3,3);
      continue;
    }
    for(let x=2.5;x<=B.hw-1.5;x+=3.5){
      for(let z=2.5;z<=B.hd-1.5;z+=archive?2:1){
        // Между блоками по три стойки оставляем поперечный проход.
        if(!archive&&(z-2.5)%5>=3)continue;
        B.put(id,sx*x,sz*z,-sx*HP,{pad:0});
      }
    }
  }
  officeWalls(B,archive?[printRow,['filing','filing','filing','filing'],libraryRow]:
    [['console','ac_unit'],['ac_unit','filing']],4);
}
add('office', ['normal', 'arena', 'hives', 'nest'], function serverroom(B) {
  B.floorTex='metal';B.wallTex='office_wall';serviceRows(B,false);
  B.lampGrid(4,{fixture:'ceiling_lamp',col:0xc0d8ff,dark:.3});B.emit('server',0,1,0);guards(B,2);
});
add('office', ['normal', 'wshop', 'mystery'], function archive(B) {
  B.floorTex='linoleum';serviceRows(B,true);
  B.lampGrid(4.5,{fixture:'ceiling_lamp',dark:.35,flicker:1});guards(B,1);
});

// ================================================================== НЕБОСКРЁБЫ
add('skyscraper', ['normal','arena','champion','corridor'], skySpan);
add('skyscraper', ['normal', 'start', 'arena', 'champion'], function ruinOffice(B) {
  for (const k of [-1,1]) {
    fracture(B,k*(B.hw-3),k*(B.hd-2),0);
    fracture(B,k*(B.hw-2),-k*(B.hd-3),HP);
  }
  B.floorTex = B.pick(['carpet', 'concrete', 'tiles_floor']);
  for (const k of [-1,1]) for(let i=-1;i<=1;i++) {
    const x=k*Math.round(B.hw*.55),z=i*3;
    if (Math.abs(z)<1 && B.doors[k>0?1:3]) continue;
    if(B.free(x,z,2.5,2.5)) deskPod(B,x,z,-k*HP,{aligned:true});
  }
  for (let i = 0; i < 4; i++) B.put('pillar_square', B.R(-B.hw + 3, B.hw - 3), B.R(-B.hd + 3, B.hd - 3), 0);
  gridCover(B, ['rubble', 'rubble', 'partition', 'filing', 'cblock', 'rebar', 'copier'], 9);

  clutter(B, 'office', 14); guards(B, 2);
});
add('skyscraper', ['normal', 'boss', 'arena', 'quiet'], function rooftop(B) {
  B.floorTex = 'concrete';
  B.put('water_tank', B.R(-B.hw + 3, -2), B.R(-B.hd + 3, -2));
  for (let i = 0; i < 4; i++) B.put('ac_unit', B.R(-B.hw + 2, B.hw - 2), B.R(-B.hd + 2, B.hd - 2), 0, { pad: .8 });
  B.put('antenna', B.hw - 2, -B.hd + 2); if (B.type === 'boss') B.floorPatches = [{ x: 0, z: 0, w: 8, d: 8, tex: 'hazard', tile: 4 }];
  cover(B, ['cblock', 'pipe', 'spool', 'barrel', 'gas_cyl', 'scaffold'], 6);
  clutter(B, 'site', 8); guards(B, 2);
});
add('skyscraper', ['normal', 'shop', 'treasure', 'forge', 'augment', 'mini'], function lobbyRuin(B) {
  B.indoor = true; B.H = 3.6; B.ceilTex = 'concrete_dark'; B.wallTex = 'marble'; B.floorTex = 'marble';
  for (let i = -1; i <= 1; i += 2) for (let j = -1; j <= 1; j += 2) B.put('pillar', i * B.hw * .45, j * B.hd * .45, 0);
  B.put('checkout', 0, -B.hd * .5, 0); B.put('sofa', -B.hw * .5, B.hd * .1, HP); B.put('sofa', B.hw * .5, B.hd * .1, -HP); B.put('table_glass', 0, B.hd * .1, 0);
  B.scatter(['plant', 'rubble', 'rubble'], 5);
  B.lampGrid(5, { fixture: 'ceiling_lamp', dark: 0.5, flicker: 1 }); clutter(B, 'office', 8);
});

// ================================================================== МЕТРО
// эскалаторы-проходы: примерно каждая четвёртая дверь между комнатами метро; с одной стороны вниз, с другой — вверх
function planEscalators(floor) {
  for (const c of floor.cells.values()) for (let s = 0; s < 4; s++) {
    if ((s !== 1 && s !== 2) || !c.doors[s] || (c.doorEsc && c.doorEsc[s]) || (c.secret || []).includes(s)) continue;   // каждую пару дверей — один раз (с запада и севера)
    const nb = floor.cells.get(floor.key(c.x + DIRS[s][0], c.y + DIRS[s][1])); if (!nb || !nb.doors[OPP[s]] || (nb.doorEsc && nb.doorEsc[OPP[s]])) continue;
    if (c.type === 'boss' || nb.type === 'boss' || c.big || nb.big) continue;
    const rng = makeRng(((c.seed >>> 0) + s * 104729 + (c.x * 131 + c.y * 977) * 7) >>> 0); rng(); rng();   // разогнать: соседние зёрна дают похожие первые числа
    if (rng() > 0.22) continue;
    const down = rng() < 0.5; (c.doorEsc ||= {})[s] = down ? 'down' : 'up'; (nb.doorEsc ||= {})[OPP[s]] = down ? 'up' : 'down';
  }
}
// декоративный эскалатор у глухой стены (не на стене с путём): с платформы — вверх, из вестибюля — вниз
function escalatorDeco(B, dir, avoid = []) {
  const idx = { N: 0, E: 1, S: 2, W: 3 };
  const sides = sideWithoutDoor(B).filter((s) => !avoid.includes(idx[s]) && (idx[s] % 2 ? B.d : B.w) >= 9);
  if (!sides.length) return;
  const s = idx[B.pick(sides)], len = s % 2 ? B.d : B.w, t = B.R(-0.25, 0.25) * len;
  const [x, z] = [[t, -B.hd + 0.5], [B.hw - 0.5, t], [t, B.hd - 0.5], [-B.hw + 0.5, t]][s];
  escalatorAt(B, x, z, { dir, lanes: len >= 14 ? B.pick([2, 3]) : 2, run: B.pick([14, 16, 20]), running: B.chance(0.7) });
  return 'NESW'[s];
}
// путь: щебень, шпалы, два рельса (колея 1520), контактный рельс, порталы тоннелей на обоих торцах.
// axis 'x' — путь идёт вдоль X на z = off; 'z' — вдоль Z на x = off. Возвращает true, если поезд может пройти.
function track(B, axis, off, o = {}) {
  const TW = 3.4, ext = 9.5, len = axis === 'x' ? B.w : B.d, total = len + ext * 2;
  const ends = axis === 'x' ? [1, 3] : [0, 2];
  // торцевые проёмы не должны налезать на двери по центру стены
  const clash = ends.some((sd) => B.doors[sd] && Math.abs(off) - TW / 2 - 0.15 < DOOR_W / 2 + 0.25);
  const through = !clash && !o.deadEnd;
  axis === 'x' ? B.mark(0, off, B.w, TW, false) : B.mark(off, 0, TW, B.d, false);
  (B.floorPatches ||= []).push(axis === 'x' ? { x: 0, z: off, w: B.w, d: TW, tex: 'ballast', tile: 1.5 } : { x: off, z: 0, w: TW, d: B.d, tex: 'ballast', tile: 1.5 });
  if (through) for (const sd of ends) (B.wallGaps ||= []).push({ side: sd, a: off - TW / 2 - 0.1, b: off + TW / 2 + 0.1, h: 3.9, depth: ext });
  const span = through ? total : len - 0.4;
  const NC = { noCol: true, noNav: true };
  const box = (along, y, lat, la, h, lw, tex, col, tile) => axis === 'x' ? B.solidBox(along, y, off + lat, la, h, lw, tex, col, { ...NC, tile }) : B.solidBox(off + lat, y, along, lw, h, la, tex, col, { ...NC, tile });
  for (let a = -span / 2 + 0.3; a <= span / 2; a += 0.72) box(a, 0.045, 0, 0.24, 0.09, 2.55, 'wood_dark', 0x8a7a6a, 1);
  for (const k of [-0.76, 0.76]) { box(0, 0.16, k, span, 0.12, 0.08, 'metal', 0xd8dce0, 1); box(0, 0.1, k, span, 0.03, 0.18, 'metal_dark', 0x9a9a9a, 1); }
  // контактный рельс на изоляторах и защитный короб
  const cr = (o.contact ?? 1) * 1.42;
  for (let a = -span / 2 + 1; a <= span / 2; a += 3) box(a, 0.15, cr, 0.14, 0.2, 0.14, null, 0xc8c0a0, 1);
  box(0, 0.3, cr, span, 0.08, 0.12, 'metal', 0x8a8a8a, 1);
  box(0, 0.4, cr + 0.06 * Math.sign(cr), span, 0.04, 0.3, 'wood', 0xa08860, 1);
  // край платформы: светлая полоса и бордюр
  if (o.edge) {
    const e = o.edge * (TW / 2 + 0.25);
    (B.floorPatches ||= []).push(axis === 'x' ? { x: 0, z: off + e, w: B.w, d: 0.4, tex: null, col: 0xd8c860 } : { x: off + e, z: 0, w: 0.4, d: B.d, tex: null, col: 0xd8c860 });
    box(0, 0.08, o.edge * (TW / 2 + 0.03), len, 0.16, 0.06, 'marble', 0xc8c0b0, 1);
  }
  (B.tracks ||= []).push({ axis, off, len, ext, through, stop: !!o.stop, edge: o.edge || 0 });
  return through;
}
add('metro', ['normal', 'start', 'boss', 'arena', 'colonnade'], function platform(B) {
  B.floorTex = 'marble'; B.wallTex = 'tiles_blue'; B.H = Math.max(B.H, 4.6);
  const horiz = B.w >= B.d;
  const half = horiz ? B.hd : B.hw;
  const trackSide = horiz ? (B.doors[2] ? -1 : 1) : (B.doors[1] ? -1 : 1);
  const off = trackSide * (half - 2.0);
  track(B, horiz ? 'x' : 'z', off, { stop: true, edge: -trackSide, contact: trackSide });
  // эскалатор наверх — у стены напротив пути
  { const ok = horiz ? (trackSide > 0 ? 0 : 2) : (trackSide > 0 ? 3 : 1); if (B.chance(0.65)) escalatorDeco(B, 'up', [0, 1, 2, 3].filter((q) => q !== ok)); }   // торцы — тоннели, за путём — путь
  // колонны и лавки на платформе, подальше от края
  const n = Math.max(2, Math.round((horiz ? B.w : B.d) / 5));
  for (let i = 0; i < n; i++) { const t = -1 + (i + .5) * 2 / n; const a = t * (horiz ? B.hw : B.hd) * .9; for (const k of [-1, 1]) { const o2 = -trackSide * (half * 0.35) + k * half * 0.22; horiz ? B.put('pillar', a, o2, 0) : B.put('pillar', o2, a, 0); } if (B.chance(.6)) horiz ? B.put('bench', a + 1.4, -trackSide * half * 0.35, B.chance(.5) ? 0 : PI) : B.put('bench', -trackSide * half * 0.35, a + 1.4, HP); }
  B.lampGrid(4.5, { fixture: 'ceiling_lamp', col: 0xffe0b0, dark: 0.3 });
  // знак метро и табличка станции (атлас автора metro_signs) на стене за путём, рядом табло прибытия и указатели
  { const sd = horiz ? (trackSide > 0 ? 'S' : 'N') : (trackSide > 0 ? 'E' : 'W');
    B.wall(sd, 'metro_icon', -0.42, { y: 2.75, n: 15 }); B.wall(sd, 'station_sign', -0.05, { y: 2.45 });
    if (B.chance(0.7)) B.wall(sd, 'metro_screen', 0.45, { y: 2.35, n: B.pick([3, 4, 5, 6, 7]) }); }
  cover(B, ['trashcan', 'bench', 'sandbags', 'crate'], 4);
  clutter(B, 'street', 10); B.emit('drip', 0, 2, 0); guards(B, 2);
});
add('metro', ['normal', 'corridor', 'arena'], function tunnel(B) {
  B.floorTex = 'concrete_dark'; B.wallTex = 'concrete_dark'; B.ceilTex = 'concrete_dark'; B.H = 4.4;
  const horiz = B.w >= B.d;
  const half = horiz ? B.hd : B.hw;
  const side = B.chance(.5) ? 1 : -1;
  const off = side * (half - 2.1);
  track(B, horiz ? 'x' : 'z', off, { contact: side });
  // в широком тоннеле — второй путь-тупик с брошенным составом (укрытие)
  if (half > 6.2) { const off2 = -side * (half - 2.1); track(B, horiz ? 'x' : 'z', off2, { deadEnd: true, contact: -side }); horiz ? B.put('train', B.R(-B.hw * .2, B.hw * .2), off2, HP, { force: true }) : B.put('train', off2, B.R(-B.hd * .2, B.hd * .2), 0, { force: true }); }
  // служебные ниши и мусор на обходном проходе
  for (let i = 0; i < 6; i++) { const a = B.R(-.8, .8) * (horiz ? B.hw : B.hd); const lat = -side * B.R(0, half - 4.2); horiz ? B.put(B.pick(['crate', 'spool', 'barrel', 'cblock', 'rubble']), a, lat) : B.put(B.pick(['crate', 'spool', 'barrel', 'cblock', 'rubble']), lat, a); }
  B.lampGrid(5, { fixture: 'hanging_bulb', col: 0xffc080, dark: 0.45, flicker: 1, i: 1.2 });
  B.emit('drip', 0, 2, 0); clutter(B, 'site', 8); guards(B, 2);
});
add('metro', ['normal', 'shop', 'vending', 'treasure', 'wshop'], function vestibule(B) {
  B.floorTex = 'marble'; B.wallTex = 'marble';
  const esc = B.chance(0.6) ? escalatorDeco(B, 'down') : null;   // вниз, к поездам
  const row = B.chance(.5) ? 'x' : 'z';
  for (let i = -3; i <= 3; i++) if (Math.abs(i) > 0) row === 'x' ? B.put('turnstile', i * 1.2, -B.hd * .2, HP, { pad: .05 }) : B.put('turnstile', -B.hw * .2, i * 1.2, 0, { pad: .05 });
  B.put('ticket_booth', B.hw * .5, B.hd * .4, 0); B.put('kiosk', -B.hw * .5, B.hd * .4, 0);
  // у глухих стен (не у эскалатора): у одной автоматы и билетные кассы, на другой экраны и указатели (атлас автора metro_screens)
  const ws = sideWithoutDoor(B).filter((s) => s !== esc);
  if (ws[0]) B.wallRow(ws[0], ['vending', 'ticket_machine', 'bench', 'ticket_machine', 'trashcan'], { space: .6 });
  if (ws[1]) { B.wall(ws[1], 'metro_screen', -0.35, { y: 1.5, n: B.pick([3, 12, 8]) }); B.wall(ws[1], 'metro_screen', 0.35, { y: 1.5, n: B.pick([1, 9, 10, 11, 13]) }); B.wall(ws[1], 'metro_icon', 0, { y: 2.5, n: B.pick([16, 17, 18, 20]) }); }
  B.lampGrid(4, { fixture: 'ceiling_lamp', col: 0xfff0d0 }); clutter(B, 'street', 8); guards(B, 1);
});
add('metro', ['normal', 'quiet', 'augment', 'forge', 'mini'], function serviceRoom(B) {
  B.floorTex = 'concrete_dark'; B.wallTex = 'tiles_blue'; B.H = 3;
  const s = sideWithoutDoor(B); B.wallRow(s[0] || 'N', ['locker'], {}); B.wall(s[1] || 'E', 'console', 0); B.put('generator', 0, B.hd * .3, 0);
  tableSet(B, -B.hw * .4, -B.hd * .2, 0, { table: 'steel_table', chair: 'chair', n: 2, npc: .5, items: ['radio', 'can'] });
  B.lampGrid(4, { fixture: 'hanging_bulb', i: 1.2 }); B.emit('generator', 0, 1, 0); clutter(B, 'mil', 6);
});

// ================================================================== ШОССЕ
// трасса через комнату шоссе: по оси дверей (на линейном этаже — вдоль линии), к боковым дверям — съезды;
// две соседние двери — поворот трассы. Съезд линейного этажа (hwSide) — узкая дорога: 2 полосы или улица (o.side)
function hwRoads(B, o = {}) {
  const toBld = (s) => !!(B.cell.nbIn && B.cell.nbIn[s] && B.cell.nbIn[s].indoor), has = (s) => !!B.doors[s] && !toBld(s);
  const rd = [0, 1, 2, 3].filter(has), corner = rd.length === 2 && rd[0] % 2 !== rd[1] % 2;
  const ew = has(1) || has(3), ns = has(0) || has(2);
  // тупик съезда: дорога от двери кончается площадкой посередине, а не упирается в глухой край
  const stub = !!B.cell.hwSide && rd.length === 1;
  const main = corner || stub ? undefined : has(1) && has(3) ? 'x' : has(0) && has(2) ? 'z' : ew && !ns ? 'x' : ns && !ew ? 'z' : B.w >= B.d ? 'x' : 'z';
  const across = main === 'x' ? B.d : main === 'z' ? B.w : Math.min(B.w, B.d);
  const nl = B.cell.hwSide ? 2 : across >= 22 ? 4 : 2;
  const prof = B.cell.hwSide && o.side ? o.side : 'highway', over = prof === 'highway' ? { lanes: nl } : { side: 0, lamps: 0, cross: false, lights: false };
  doorRoads(B, prof, { main, stub, over, side: 'street', sideOver: { side: 0, lamps: 0, cross: false, lights: false, park: 0 }, reserve: o.reserve ?? false });
  const spans = (B.roads || []).map(roadSpan);
  // на отрезке S в точке a — перекрёсток с другой дорогой (в пределах её ширины + pad)
  const near = (S, a, pad) => spans.some((q) => q !== S && q.zAx !== S.zAx && S.c >= q.lo - 0.5 && S.c <= q.hi + 0.5 && Math.abs(a - q.c) < q.hw + pad);
  return { spans, M: spans[0], near };
}
// пробка: трасса через комнату (глухой конец — заслон), к боковым дверям — съезды Т-стыком, на перекрёстке — улица поперёк
add('highway', ['normal', 'start', 'boss', 'arena', 'champion', 'corridor'], function jam(B) {
  B.floorTex = B.pick(['dirt', 'grass', 'dirt']);
  const { spans, M, near } = hwRoads(B);
  const horiz = !M.zAx, HW = M.hw;
  // указатели над дорогой: соседние зоны шоссе (в стартовой комнате — всегда), столбики и знак скорости у обочины
  const SPAN = 2 * HW + 1.2, nearZ = Object.keys(LINKS.highway || {});
  if ((B.type === 'start' || B.chance(0.5)) && M.hi - M.lo > 14 && !B.cell.hwSide) for (let t = 0; t < 12; t++) {
    const a = snap(B.R(M.lo + 6, M.hi - 6)); if (near(M, a, 6)) continue;
    const k = SPAN > 16 ? 2 : 1, pool = nearZ.slice();
    const signs = Array.from({ length: k }, () => { const ln = signLines(B, pool, 2); for (const l of ln) { const i = pool.findIndex((z) => l.startsWith(ROAD_NAMES[z] + " ")); if (i >= 0) pool.splice(i, 1); } return { lines: ln }; });
    const [x, z] = M.at(a, 0); signGantry(B, x, z, horiz ? 90 : 0, { span: SPAN, signs }); break;
  }
  for (let a = M.lo + 4; a < M.hi - 2; a += 20) { if (near(M, a, 3)) continue; const [x, z] = M.at(a, HW + 0.7); kmPost(B, x, z, horiz ? 180 : 270, { v: B.Ri(3, 140) }); }
  if (B.chance(0.4)) { const a = snap(B.R(M.lo + 4, M.hi - 4)); if (!near(M, a, 3)) { const [x, z] = M.at(a, -(HW + 0.6)); speedSign(B, x, z, horiz ? 0 : 90, { v: B.pick([40, 60, 90]) }); } }
  // машины по полосам каждого отрезка трассы, вплотную, с перекосами; у перекрёстков и съездов — свободно
  for (const S of spans) {
    if (S.P.barrier !== true) continue;
    for (let l = 0; l < S.P.lanes; l++) {
      const off = -S.W2 + (l + 0.5) * S.P.lw;
      for (let a = S.lo + 2.5; ;) {
        const id = B.chance(.12) ? 'truck' : B.chance(.08) ? 'bus' : B.chance(.25) ? 'car_burnt' : 'car';
        const len = PROPS[id].d; if (a + len > S.hi - 1.6) break;   // ряд не доходит до края
        const [cx, cz] = S.at(a + len / 2, off);
        if ((B.type === 'boss' && Math.hypot(cx, cz) < 5) || near(S, a + len / 2, 2.5 + len / 2)) { a += 2; continue; }
        // перекос: у длинных (автобус, фура) меньше — иначе бортом в соседнюю полосу
        if (B.chance(0.7)) { const [x, z] = S.at(a + len / 2, off + B.R(-.3, .3)); B.put(id, x, z, (S.zAx ? 0 : HP) + B.R(-.12, .12) * Math.min(1, 4.2 / len), { pad: .3, messy: true }); }
        a += len + B.R(1.2, 4);
      }
    }
  }
  buildRoads(B);
  // рекламный щит за обочиной, лицом к трассе
  if (!B.cell.hwSide && B.chance(0.55)) { const side = B.chance(0.5) ? 1 : -1, v = side * (HW + 2.2), across = (horiz ? B.hd : B.hw) - 0.6;
    if (Math.abs(v) + 0.3 < across) for (let t = 0; t < 8; t++) { const a = snap(B.R(M.lo + 6, M.hi - 6)); if (near(M, a, 7)) continue; const [x, z] = M.at(a, v); if (!B.free(x, z, horiz ? 3.8 : 0.6, horiz ? 0.6 : 3.8, 0.1)) continue;
      billboardF(B, frame(B, x, z, horiz ? (side > 0 ? 180 : 0) : (side > 0 ? 270 : 90))); break; } }
  cover(B, ['cone', 'cone', 'tire', 'sign', 'barrel'], 6, { pad: .4 });
  cover(B, ['jersey'], 2, { pad: .4, rot: horiz ? 0 : HP, area: [-B.hw + 2, -B.hd + 2, B.hw - 2, B.hd - 2] });   // блоки — вдоль дороги, не наискось и не впритык к краю
  clutter(B, 'street', 10); guards(B, 3);
});
// заправка у дороги: навес на столбах над островком с колонками, касса-ларёк, машина у колонки
add('highway', ['normal', 'shop', 'vending', 'quiet'], function gasStation(B) {
  B.floorTex = B.pick(['dirt', 'concrete_dark']);
  const { M, near } = hwRoads(B, { side: 'street', reserve: true });
  // пара брошенных машин на дороге — до сборки сети
  for (let i = 0; i < 2; i++) { const a = snap(B.R(M.lo + 5, M.hi - 5)); if (near(M, a, 6)) continue; const [x, z] = M.at(a, B.pick([-1, 1]) * (M.W2 - 1.6)); B.put(B.pick(['car', 'car_burnt']), x, z, (M.zAx ? 0 : HP) + B.R(-.1, .1), { pad: .3, messy: true }); }
  buildRoads(B);
  const p = place(B, 9.5, 6.6, { pad: 0.3, center: true, tries: 900 });
  if (p) {
    const F = frame(B, p.x, p.z, p.rot);
    for (const [u, v] of [[-3, -2], [3, -2], [-3, 2], [3, 2]]) F.put('pillar_square', u, v, 0, { force: true });
    F.box(0, 0.08, 0, 3.4, 0.16, 1.1, 'concrete', 0xa8a49c, { noNav: true, noCol: true });
    F.put('gas_pump', -1.1, 0, 0, { force: true }); F.put('gas_pump', 1.1, 0, 0, { force: true });
    F.put(B.chance(0.6) ? 'car' : 'car_burnt', 0, 2.0, 90, { force: true });
    const [rx, rz] = F.pt(0, 0), odd = p.rot % 180 !== 0;
    (B.roofs ||= []).push({ x: rx, z: rz, w: odd ? 5.4 : 8.2, d: odd ? 8.2 : 5.4, h: 4, tex: 'metal', keep: true });
    for (const u of [-1.8, 1.8]) { const [lx, lz] = F.pt(u, 0); B.light(lx, lz, { y: 3.8, col: 0xffffff, i: 1.6, d: 10, fixture: false }); }
  }
  { const q = place(B, 2.6, 2.2, { wall: true, face: true, pad: 0.3 }); if (q) B.put('kiosk', q.x, q.z, q.rot * PI / 180, { force: true }); }
  cover(B, ['barrel', 'barrel_red', 'tire', 'dumpster', 'cone', 'gas_can'], 7, { area: [-B.hw + 2, -B.hd + 2, B.hw - 2, B.hd - 2] });
  clutter(B, 'street', 10); guards(B, 2);
});
// под эстакадой: трасса от дверей, поперёк над ней — мост на опорах, под мостом лагерь
add('highway', ['normal', 'arena', 'columns'], function overpass(B) {
  B.floorTex = B.pick(['dirt', 'concrete_dark']);
  const { M, near } = hwRoads(B, { reserve: true });
  let a = 0; for (let t = 0; t < 12; t++) { const q = snap(B.R(M.lo + 8, M.hi - 8)); if (!near(M, q, 8)) { a = q; break; } }
  for (let i = 0; i < 3; i++) { const u = snap(B.R(M.lo + 4, M.hi - 4)); if (near(M, u, 6) || Math.abs(u - a) < 6) continue; const [x, z] = M.at(u, B.R(-M.W2 + 1.2, M.W2 - 1.2)); B.put('car_burnt', x, z, (M.zAx ? 0 : HP) + B.R(-.4, .4), { pad: .3, messy: true }); }
  buildRoads(B);
  // мост: плита на высоте 6,2–7 м поперёк трассы через всю комнату и поле за краем, по краям — парапеты
  const half = (M.zAx ? B.hw : B.hd) + 15, Dk = 10, [cx, cz] = M.at(a, 0);
  B.solidBox(cx, 6.6, cz, M.zAx ? half * 2 : Dk, 0.8, M.zAx ? Dk : half * 2, 'concrete', 0x9a968c, { noNav: true, tile: 3 });
  for (const k of [-1, 1]) { const [x, z] = M.at(a + k * (Dk / 2 - 0.15), 0); B.solidBox(x, 7.4, z, M.zAx ? half * 2 : 0.3, 0.8, M.zAx ? 0.3 : half * 2, 'concrete', 0xb0aca2, { noNav: true, noCol: true }); }
  // опоры: два ряда под краями плиты, по обе стороны проезжей части, дальше через 8 м
  const lim = (M.zAx ? B.hw : B.hd) - 0.8;
  for (let v = M.hw + 1.4; v < half; v += 8) for (const k of [-1, 1]) for (const r of [-1, 1]) {
    const [x, z] = M.at(a + r * (Dk / 2 - 1.2), k * v), inRoom = Math.abs(k * v) < lim;
    B.solidBox(x, 3.1, z, 1.1, 6.2, 1.1, 'concrete', 0xa8a49c, inRoom ? {} : { noNav: true, noCol: true });
  }
  for (const v of [-M.W2 / 2, M.W2 / 2]) { const [x, z] = M.at(a, v); B.light(x, z, { y: 6.0, col: 0xffd8a0, i: 1.2, d: 11, fixture: false, flicker: B.chance(0.3) ? 1 : 0 }); }
  // лагерь бездомных в стороне от дороги
  { const p = place(B, 6, 5, { pad: 0.5, tries: 700 }); if (p) { const F = frame(B, p.x, p.z, p.rot); F.put('tent', -1.2, -0.8, 0); F.put('fire_barrel', 1.4, 0.8, 0); F.put('mattress', -1.4, 1.4, 90); const [nx, nz] = F.pt(0.3, 1.6); B.npc(nx, nz, B.R(0, 6.28), 'Sit'); const [fx, fz] = F.pt(1.4, 0.8); B.light(fx, fz, { y: 1.2, col: 0xff8a3a, i: 1.3, d: 6, fixture: false, flicker: 1 }); } }
  cover(B, ['jersey', 'dumpster', 'cblock', 'tire'], 6, { area: [-B.hw + 2, -B.hd + 2, B.hw - 2, B.hd - 2] });
  clutter(B, 'street', 12); guards(B, 2);
});

// ================================================================== ПОРТ

// ================================================================== ТЦ
add('mall', ['normal', 'start', 'boss', 'arena'], function atrium(B) {
  B.floorTex = 'marble'; B.wallTex = 'plaster'; B.H = 5.5;
  if (B.type !== 'boss') B.put('fountain', 0, 0, 0);
  for (let i = -1; i <= 1; i += 2) for (let j = -1; j <= 1; j += 2) { B.put('planter', i * B.hw * .55, j * B.hd * .55, 0); B.put('bench', i * B.hw * .3, j * B.hd * .55, HP); }
  for (let i = -1; i <= 1; i += 2) B.put('pillar', i * B.hw * .3, 0, 0);
  const s = sideWithoutDoor(B); if (s[0]) B.wall(s[0], 'escalator', 0.5, { force: true });
  B.put('kiosk', B.R(-B.hw * .5, B.hw * .5), B.R(-B.hd * .3, B.hd * .3), 0);
  B.lampGrid(5, { fixture: 'ceiling_lamp', col: 0xfff0d8, dark: 0.3 }); B.emit('water', 0, .5, 0);
  clutter(B, 'shop', 10); guards(B, 2);
});
add('mall', ['normal', 'arena', 'champion'], function clothes(B) {
  B.floorTex = 'linoleum';
  for (let x = -B.hw + 2.5; x < B.hw - 2; x += 2.6) for (let z = -B.hd + 2.5; z < B.hd - 2; z += 2.2) if (B.chance(.7)) B.put(B.chance(.7) ? 'clothes_rack' : 'mannequin', x + B.R(-.3, .3), z, B.chance(.5) ? 0 : HP);
  const s = sideWithoutDoor(B); if (s[0]) { B.wall(s[0], 'checkout', 0.5); B.wallRow(s[0], ['mannequin'], { space: .8 }); }
  for (const side of s.slice(1, 2)) for (let t = -.6; t <= .61; t += .6) B.wall(side, 'partition', t);
  B.lampGrid(3.5, { fixture: 'ceiling_lamp', dark: 0.3 }); clutter(B, 'shop', 8); guards(B, 2);
});
add('mall', ['normal', 'shop', 'vending'], function supermarket(B) {
  B.floorTex = 'tiles_floor'; B.wallTex = 'tiles_white';
  shelfRows(B, 'gondola', { gap: 2.1, axis: 'x', breakEvery: 5 });
  const s = sideWithoutDoor(B); if (s[0]) B.wallRow(s[0], ['fridge', 'fridge', 'fridge_small'], {});
  for (let i = 0; i < 3; i++) B.put('checkout', -B.hw * .6 + i * 2.5, B.hd - 2, 0);
  for (let i = 0; i < 4; i++) B.put('cart', B.R(-B.hw + 2, B.hw - 2), B.R(-B.hd + 2, B.hd - 2), B.R(0, 6));
  B.lampGrid(4, { fixture: 'ceiling_lamp', dark: 0.3 }); B.emit('fridge', 0, 1, 0); clutter(B, 'shop', 18); guards(B, 2);
});
add('mall', ['normal', 'quiet', 'arena'], function foodcourt(B) {
  B.floorTex = 'tiles_floor';
  for (let x = -B.hw + 3; x < B.hw - 2.5; x += 3.2) for (let z = -B.hd + 4; z < B.hd - 2.5; z += 3) if (B.chance(.8)) tableSet(B, x, z, B.chance(.5) ? 0 : HP, { table: 'table_round', chair: 'chair_round', n: 4, npc: .15, items: ['can', 'bottle', 'coffee'] });
  const s = sideWithoutDoor(B); if (s[0]) B.wallRow(s[0], ['checkout', 'kcab', 'ksink', 'stove', 'fridge'], { space: .1 });
  B.lampGrid(4, { fixture: 'ceiling_lamp' }); clutter(B, 'shop', 14); guards(B, 1);
});
add('mall', ['normal', 'treasure', 'wshop', 'mystery'], function electronics(B) {
  B.floorTex = 'carpet';
  const s = sideWithoutDoor(B);
  for (const side of s.slice(0, 2)) { const row = B.wallRow(side, ['tv_cabinet'], { space: .3 }); for (const r of row) B.on('tv', r, 0, 0); }
  for (let i = 0; i < 4; i++) { const t = B.put('table', B.R(-B.hw + 3, B.hw - 3), B.R(-B.hd + 3, B.hd - 3), B.chance(.5) ? 0 : HP, { pad: .9 }); if (t) { B.on('laptop', t, -.4, 0); B.on('laptop', t, .4, 0); B.on('monitor', t, 0, 0); } }
  B.scatter(['speaker', 'speaker', 'tv_crt', 'box'], 5);
  B.lampGrid(3.5, { fixture: 'ceiling_lamp' }); clutter(B, 'shop', 8); guards(B, 2);
});

// ================================================================== БОЛЬШИЕ ОТКРЫТЫЕ ЛОКАЦИИ
// дорога-полоса вдоль оси; держим её свободной от случайного реквизита
function road(B, axis, off, w, tex = 'dirt', o = {}) {
  const len = (axis === 'z' ? B.d : B.w) + 2;
  const P = (a, b, ww, tx, y) => (B.floorPatches ||= []).push(axis === 'z' ? { x: off + a, z: 0, w: ww, d: len, tex: tx, y } : { x: 0, z: off + a, w: len, d: ww, tex: tx, y });
  P(0, 0, w, tex, 0.012);
  if (o.ruts) for (const s of [-1, 1]) P(s * w * 0.22, 0, 0.55, 'mud', 0.016);
  if (o.side) for (const s of [-1, 1]) P(s * (w / 2 + o.side / 2), 0, o.side, o.sideTex || 'concrete', 0.014);
  if (o.line) P(0, 0, 0.16, 'white', 0.018);
  const W2 = w + (o.side || 0) * 2;
  B.rect(axis === 'z' ? off : 0, axis === 'z' ? 0 : off, axis === 'z' ? W2 : B.w, axis === 'z' ? B.d : W2, (k) => { if (!B.occ[k]) B.occ[k] = 2; });
}
// по каким осям есть двери: дороги ведут к ним
const doorAxes = (B) => ({ z: !!(B.doors[0] || B.doors[2]), x: !!(B.doors[1] || B.doors[3]) });
// забор по периметру участка с калиткой на стороне gate (0 N, 1 E, 2 S, 3 W)
function fenceRect(B, cx, cz, w, d, gate) {
  const sides = [[cx, cz - d / 2, w, 0], [cx + w / 2, cz, d, 1], [cx, cz + d / 2, w, 2], [cx - w / 2, cz, d, 3]];
  for (const [x, z, Ln, s] of sides) {
    const n = Math.max(1, Math.round(Ln / 2)), rot = s % 2 ? HP : 0;
    for (let i = 0; i < n; i++) {
      const t = -Ln / 2 + (i + 0.5) * Ln / n;
      if (s === gate && Math.abs(t) < 1.7) continue;   // калитка
      if (B.chance(0.07)) continue;                    // дыра в заборе
      B.put('fence', s % 2 ? x : x + t, s % 2 ? z + t : z, rot + (B.chance(0.25) ? B.R(-0.12, 0.12) : 0), { force: true });
    }
  }
}
const DIRV = [[0, -1], [1, 0], [0, 1], [-1, 0]];
function building(B, x, z, w, d, faces) {
  const h = B.R(7, 15), tex = B.pick(['brick', 'brick_white', 'plaster', 'concrete', 'brick']);
  B.solidBox(x, h / 2, z, w, h, d, tex, 0xffffff, { tile: 3 });
  // окна на сторонах, что смотрят на улицу
  for (const s of faces) {
    const out = DIRV[s], Ln = s % 2 ? d : w, n = Math.max(1, Math.floor(Ln / 2.6));
    for (let k = 0; k < n; k++) for (let fl = 0; fl < Math.floor(h / 3); fl++) {
      const t = -Ln / 2 + (k + 0.5) * Ln / n; const lit = B.chance(0.1);
      const gg = new THREE.PlaneGeometry(1.1, 1.3);
      if (s % 2) gg.rotateY(out[0] > 0 ? HP : -HP); else if (out[1] > 0) gg.rotateY(0); else gg.rotateY(PI);
      const px = s % 2 ? x + out[0] * (w / 2 + 0.02) : x + t, pz = s % 2 ? z + t : z + out[1] * (d / 2 + 0.02);
      gg.translate(px, (fl === 0 ? 1.6 : 1.9) + fl * 3, pz);
      B.addStatic(gg, mat(null, fl === 0 && B.chance(0.3) ? 0x3a3020 : lit ? 0xd8b060 : 0x141a1e, { basic: true }));
    }
    // витрина/вход на первом этаже
    if (B.chance(0.6)) { const px = s % 2 ? x + out[0] * (w / 2 + 0.03) : x + B.R(-w / 4, w / 4), pz = s % 2 ? z + B.R(-d / 4, d / 4) : z + out[1] * (d / 2 + 0.03); B.label(B.pick(['ПРОДУКТЫ', 'АПТЕКА', 'ХОЗТОВАРЫ', 'РЕМОНТ ОБУВИ', 'ЛОМБАРД', 'КУЛИНАРИЯ']), px, 3.1, pz, s === 0 ? PI : s === 2 ? 0 : s === 1 ? HP : -HP, { w: 160, h: 32, size: 14, pw: 2.6, ph: 0.5, bg: '#1a2a3a', fg: '#e8d8a0' }); }
  }
}

// лесные планировки — в lay_forest.js (по файлу на зону)
registerForest({ add, road, guards, clutter });
// город — lay_town.js; лавке в магазине место у глухой стены держим заранее
function vendorReserve(B) {
  const side = sideWithoutDoor(B, ['N', 'S', 'E', 'W'])[0] || 'N';
  const L = { N: (u, v) => [u, -B.hd + v], S: (u, v) => [-u, B.hd - v], E: (u, v) => [B.hw - v, u], W: (u, v) => [-B.hw + v, -u] }[side];
  const along = side === 'N' || side === 'S'; const [cx, cz] = L(0, 2.6);
  B.rect(cx, cz, along ? 10 : 5.4, along ? 5.4 : 10, (k) => { if (!B.occ[k]) B.occ[k] = 2; });
}
registerTown({ add, road, guards, clutter, vendorReserve });
// клуб INSOMNIA — комната точки высадки клуба (lay_club.js), выбирается правилом town ниже
registerClub({ add });
// порт — lay_port.js (NEON объявлен ниже, поэтому отдаём через функцию)
registerPort({ add, guards, clutter, neon: () => NEON });
registerDepot({ add, buildTemplate });   // Убежище (главное меню): шаблон depotDoc, если своего нет

// ================================================================== планировщик зоны
// Заранее решаем, какая комната где: улица или здание, корабль, пристань, лавка. Тогда каждая дверь
// строится по смыслу — с улицы в дом ведёт подъезд, из дома на улицу — выход со светом.
// планировки со своей геометрией: колонны и «Г»-массы от типа комнаты им не нужны
const NO_SHAPE = new Set(['skySpan','jam', 'gasStation', 'overpass', 'quay', 'deck', 'bridge', 'containerShop', 'terminal', 'fair', 'grocery', 'flat', 'cabin', 'warehouse', 'clearing', 'izba', 'river', 'camp', 'village', 'turbaza', 'roadside', 'street_', 'courtyard', 'checkpoint', 'garages', 'market', 'crossroads', 'stairwell', 'basement', 'fishmarket', 'club']);
const MIN_SIZE = { undergroundParking: [26,22], quay: [24, 22], deck: [16, 26], terminal: [24, 24], containerShop: [16, 14], bridge: [10, 8], fair: [16, 16], izba: [17, 17], courtyard: [22, 20], garages: [22, 18], market: [16, 16], flat: [12, 10], grocery: [12, 11], stairwell: [9, 8], basement: [10, 9], street_: [14, 14], fishmarket: [16, 16], warehouse: [14, 12], gasStation: [30, 32], club: [22, 22] };
export const INDOOR_LAYOUTS = new Set(['flat', 'grocery', 'cabin', 'lobbyRuin', 'warehouse', 'bridge', 'stairwell', 'basement', 'club']);
const OUT_TYPES = new Set(['start', 'boss', 'arena', 'champion', 'mutator']);
const RULES = {
  town: (c, rng) => (c.type === 'point' && c.pointId === 'club' ? 'club' : ['shop', 'wshop', 'vending'].includes(c.type) ? 'grocery' : ['treasure', 'quiet', 'sacrifice', 'mystery'].includes(c.type) ? 'flat' : ['mini', 'secret'].includes(c.type) ? (rng() < 0.5 ? 'stairwell' : 'basement') : ['forge', 'augment', 'nest', 'hives'].includes(c.type) ? 'basement' : null),
  forest: (c) => (['shop', 'wshop'].includes(c.type) ? 'fair' : ['treasure', 'quiet', 'sacrifice'].includes(c.type) ? 'izba' : ['nest', 'hives'].includes(c.type) ? 'clearing' : null),
  construction: (c) => (['shop', 'wshop', 'forge', 'quiet', 'treasure', 'mini', 'vending', 'augment', 'sacrifice'].includes(c.type) ? 'cabin' : null),
  highway: (c) => (c.hwCross ? 'jam' : ['shop', 'wshop', 'vending', 'quiet'].includes(c.type) ? 'gasStation' : null),
  port: (c, rng) => {
    if (c.ship === 'deck') return 'deck'; if (c.ship === 'bridge') return 'bridge';
    if (['shop', 'wshop', 'vending'].includes(c.type)) return 'containerShop';
    if (['treasure', 'vault', 'forge', 'augment', 'mystery', 'quiet', 'sacrifice', 'mini', 'secret', 'nest', 'hives'].includes(c.type)) return 'warehouse';
    if (c.shipSide != null || c.type === 'boss') return 'quay';
    const r = rng(); return r < 0.4 ? 'quay' : r < 0.65 ? 'terminal' : r < 0.82 ? 'fishmarket' : 'warehouse';
  },
};
// Корабль стоит боком к берегу. За трапом отдельная палуба, рубка в её торце.
// Добавляем ветвь на свободных клетках, сохраняя исходные комнаты и их двери.
function planShip(floor) {
  if (floor.tpl || floor.test || floor.tutorial || [...floor.cells.values()].some(c=>c.ship)) return;
  const empty=(x,y)=>x>=0 && y>=0 && x<GW && y<GH && !floor.cells.has(floor.key(x,y));
  function link(parent,s,ship){
    const c={x:parent.x+DIRS[s][0],y:parent.y+DIRS[s][1],dist:(parent.dist||0)+1,
      type:'normal',doors:[false,false,false,false],ship};
    parent.doors[s]=true; c.doors[OPP[s]]=true;
    prepCell(c);
    floor.cells.set(floor.key(c.x,c.y),c);
    return c;
  }
  const shores=shuffle([...floor.cells.values()].filter(c=>!c.tplName && !c.forceLay && !prefersAuthored(c) && c.type!=='boss' && !['quiet','nest','hives','mini','vault'].includes(c.type)));
  for(const pier of shores) for(const s of shuffle([0,1,2,3])){
    const x=pier.x+DIRS[s][0],y=pier.y+DIRS[s][1];
    if(pier.doors[s] || pier.secret?.includes(s) || !empty(x,y)) continue;
    const front=shuffle([(s+1)%4,(s+3)%4]).find(k=>empty(x+DIRS[k][0],y+DIRS[k][1]));
    if(front==null) continue;
    pier.shipSide=s;
    const deck=link(pier,s,'deck');
    deck.quaySide=OPP[s]; deck.bow=front;
    link(deck,front,'bridge');
    return;
  }
}
// Развилка занимает только проходы с подходящими участками по обе стороны.
function planFork(floor){
  const next=(c,s)=>floor.cells.get(floor.key(c.x+DIRS[s][0],c.y+DIRS[s][1]));
  const usable=c=>c&&!c.big&&!c.tplName&&!c.forceLay&&!c.indoor&&
    (c.tpl?.t.name==='gen_clearing'||(!c.tpl&&['clearing','river'].includes(c.lay))||
     (c.tpl?.t.name==='gen_river'&&c.tpl.t.items.filter(i=>i.k==='water').length===1&&
       c.tpl.t.items.every(i=>i.k==='water'?!i.fork:i.k==='prop'&&(i.id.startsWith('tree_')||['rock','fern','outcrop','azalea','bush','stump','log'].includes(i.id)))))&&
    !['boss','point','transit','start','shop','treasure','vault','secret'].includes(c.type);
  const choices=[];
  for(const c of floor.cells.values()){
    if(!usable(c))continue;
    for(let s=0;s<4;s++){
      if(!c.doors[s]||!usable(next(c,s)))continue;
      for(const b of [(s+1)%4,(s+3)%4]){
        if(!c.doors[b]||!usable(next(c,b)))continue;
        const inlet=(s+2)%4;
        if(c.doors[inlet]&&!usable(next(c,inlet)))continue;
        choices.push({c,s,b,inlet});
      }
    }
  }
  if(!choices.length)return;
  const {c,s,b,inlet}=choices[(choices[0].c.seed>>>0)%choices.length];
  const horiz=!!(s%2), flow=s===1||s===2?1:-1, fork=b===1||b===2?1:-1;
  const span=(horiz?c.d:c.w)/2, reach=(horiz?c.w:c.d)/2;
  const off=-fork*Math.min(span*.45,6);
  function set(q,h,offset,direction,extra={}){
    if(!q.tpl)q.lay='river';
    q.riverLine={routed:true,horiz:h,off:offset,width:3.2+(q.seed>>>0)%5*.38,bend:1.2,flow:direction,...extra};
  }
  set(c,horiz,off,flow,{fork,falls:c.doors[inlet]?0:-flow});
  set(next(c,s),horiz,off,flow);
  set(next(c,b),!horiz,flow*Math.min(reach*.36,4.5),fork);
  if(c.doors[inlet])set(next(c,inlet),horiz,off,flow);
}
function planRiver(floor) {
  if(floor.tpl || floor.test || floor.tutorial)return;
  // Авторские участки с четырьмя симметричными выходами можно разворачивать вместе.
  const authored=[...floor.cells.values()].filter(c=>c.tpl?.t.name==='gen_river' &&
    !c.tplName && !c.forceLay && c.tpl.t.rotate && c.tpl.t.doors?.every(Boolean) &&
    !c.tpl.t.doorCfg && c.tpl.t.items.some(i=>i.k==='water'&&i.bank));
  const pending=new Set(authored);
  for(const first of authored){
    if(!pending.has(first))continue;
    const run=axis=>{
      const list=[first],other=axis==='x'?'y':'x';
      for(const sign of [-1,1]){
        let n=first;
        while((n=authored.find(c=>pending.has(c)&&c[axis]===n[axis]+sign&&c[other]===first[other])))list.push(n);
      }
      return list;
    };
    const x=run('x'),z=run('y'),row=x.length>=z.length?x:z;
    const water=first.tpl.t.items.find(i=>i.k==='water'&&i.bank);
    const k=row.length===1?first.tpl.k:Number((water.w>=water.d)!==(row===x));
    for(const c of row){
      pending.delete(c);
      c.tpl={...c.tpl,k};
      c.w=k%2?c.tpl.t.d:c.tpl.t.w;c.d=k%2?c.tpl.t.w:c.tpl.t.d;
    }
  }
  const cells=[...floor.cells.values()].filter(c=>(!c.tpl||c.tpl.t.name==='gen_clearing')&&!c.forceLay&&!c.tplName&&!c.big&&
    ['river','clearing'].includes(c.lay)&&['normal','arena','champion','timedfight','duel'].includes(c.type));
  const rivers=cells.filter(c=>c.lay==='river'||c.tpl?.t.name==='gen_clearing');
  if(!rivers.length)return;
  let best=[];
  for(const start of rivers)for(const horiz of [true,false]){
    const axis=horiz?'x':'y', across=horiz?'y':'x';
    const row=cells.filter(c=>c[across]===start[across]);
    const chain=[start];
    for(const dir of [-1,1]){
      let n=start;
      while((n=row.find(c=>c[axis]===n[axis]+dir)))chain.push(n);
    }
    if(chain.length>best.length)best=chain;
  }
  const horiz=best.length===1 ? !!(best[0].doors[0]||best[0].doors[2]) : best[0].y===best[1].y;
  const span=Math.min(...best.map(c=>horiz?c.d:c.w))/2;
  const width=Math.max(2,Math.min(3+(best[0].seed>>>0)%5*.45,span-2));
  const off=Math.min(span*.5,span-width/2-2.75);
  for(const c of rivers)if(!best.includes(c))c.lay='clearing';
  best.sort((a,b)=>horiz?a.x-b.x:a.y-b.y);
  for(const c of best){
    if(!c.tpl)c.lay='river';
    const localWidth=Math.max(2,width+(((c.seed>>>0)%7)-3)*.42);
    const bend=Math.max(0,Math.min(3.2,off-localWidth/2-2.65));
    const falls=c===best[0]&&!c.doors[horiz?3:0]?-1:c===best.at(-1)&&!best[0].riverLine?.falls&&!c.doors[horiz?1:2]?1:0;
    // Один пологий берег остаётся для пеших противников.
    const cliff=(c.seed>>>0)%3===0?1:0;
    c.riverLine={horiz,off,width:localWidth,bend,falls,cliff};
  }
}
export function planFloor(floor, zoneId) {
  const Z = T[zoneId] || T.office, zone = ZONES[zoneId];
  if (zoneId === 'metro') planEscalators(floor);
  if (zoneId === 'port') planShip(floor);
  floor.tplUsed = {};
  for (const c of floor.cells.values()) {
    const rng = makeRng((c.seed >>> 0) + 4242);
    // Сначала профильная карта. Сохраняем исходный план на случай, если
    // ни одна правка редактора не подходит по дверям или лимитам.
    let sel = pickRoomTpl(c, zoneId, rng, floor);
    if (!sel) {
      planCell(c, zoneId, rng);
      const fixed = c.forceLay || c.hwCross || c.ship || c.shipSide != null || c.big ||
        ['boss', 'point', 'transit', 'hub', 'tut'].includes(c.type) ||
        ['club', 'quay', 'deck', 'bridge'].includes(c.lay);
      const alternatives = new Set();
      if (!fixed) {
        for (const fn of [...(Z[kindOf(c.type)] || []), ...(Z.normal || [])]) {
          if (c.noLay?.includes(fn.name) || ['club', 'quay', 'deck', 'bridge'].includes(fn.name)) continue;
          if (zone.outdoor && OUT_TYPES.has(c.type) && INDOOR_LAYOUTS.has(fn.name)) continue;
          alternatives.add(fn.name);
        }
      }
      sel = pickRoomTpl(c, zoneId, rng, floor, c.lay, alternatives);
    }
    if (sel) {
      assignTpl(c, sel, zone);
      if (sel.t.replaces) { c.lay = sel.t.replaces; c.tplOver = true; }
      // В случайном этаже даже ручная сокровищница должна выдавать награду.
      c.ensureReward = !floor.tpl && !floor.test && !floor.tutorial && !c.tplName &&
        ['treasure', 'vault', 'secret', 'trap'].includes(c.type);
      doorWants(c, floor);
    }
    c.planned = true;
  }
  if(zoneId==='forest'){
    planRiver(floor);
    if(!floor.tpl&&!floor.test&&!floor.tutorial)planFork(floor);
  }
  for (const c of floor.cells.values()) {
    if (zoneId === 'office') {
      c.outer = DIRS.map(([dx, dz]) => c.lay !== 'undergroundParking' && !floor.cells.has(floor.key(c.x+dx,c.y+dz)));
      if (!c.tpl) c.lifts = DIRS.map(([dx,dz],s) => c.doors[s] && (c.lay==='undergroundParking' || floor.cells.get(floor.key(c.x+dx,c.y+dz))?.lay==='undergroundParking' || (Math.min(c.x,c.x+dx)*7 + Math.min(c.y,c.y+dz)*3 + s%2)%4 === 0));
    }
    c.nbIn = [0, 1, 2, 3].map((s) => {
      if (!c.doors[s] && !(c.secret || []).includes(s)) return null;
      const n = floor.cells.get(floor.key(c.x + DIRS[s][0], c.y + DIRS[s][1]));
      return n ? { indoor: n.indoor, lay: n.lay, type: n.type, ship: n.ship, sign: n.sign } : null;
    });
  }
}

// ================================================================== общие спец-комнаты
export function kindOf(type) {
  if (['lshape', 'tshape', 'cross', 'normal', 'duel', 'switches', 'timedfight', 'trap'].includes(type)) return 'normal';
  if (['mutator'].includes(type)) return 'arena';
  if (type === 'sacrifice') return 'quiet';
  return type;
}
function blockShape(B) {
  const t = B.type;
  const indoor = B.indoor;
  const mass = (x, z, w, d) => {
    if (indoor) {
      // Вдоль стекла оставляем открытый обход угловых перегородок.
      if (B.zoneId === 'office') {
        if (B.cell.outer?.[x > 0 ? 1 : 3]) { w -= 2.5; x -= Math.sign(x)*1.25; }
        if (B.cell.outer?.[z > 0 ? 2 : 0]) { d -= 2.5; z -= Math.sign(z)*1.25; }
        if (w < .5 || d < .5) return;
      }
      B.solidBox(x, B.H / 2, z, w, B.H, d, B.wallTex, 0xd0d0d0); return;
    }
    const style = B.zone.edge;
    if (style === 'treeline') { for (let i = 0; i < Math.round(w * d / 3); i++) B.put(B.pick(['tree_pine', 'tree_pine', 'rock', 'bush']), x + B.R(-w / 2 + .5, w / 2 - .5), z + B.R(-d / 2 + .5, d / 2 - .5), 0, { force: true }); B.colliders.push([x, 2, z, w / 2, 2, d / 2]); B.mark(x, z, w, d, true); }
    else if (style === 'containers') { B.solidBox(x, 1.3, z, w, 2.6, d, 'container_' + B.pick(['red', 'blue', 'green']), 0xffffff, { tile: 1.3 }); }
    else B.solidBox(x, 2.5, z, w, 5, d, B.pick(['brick', 'concrete', 'brick_white']), 0xffffff, { tile: 2 });
  };
  const qw = B.hw - DOOR_W / 2 - 1.2, qd = B.hd - DOOR_W / 2 - 1.2;
  if (t === 'lshape') { const sx = B.chance(.5) ? 1 : -1, sz = B.chance(.5) ? 1 : -1; mass(sx * (B.hw - qw / 2), sz * (B.hd - qd / 2), qw, qd); }
  if (t === 'tshape') { const sz = B.chance(.5) ? 1 : -1; for (const sx of [-1, 1]) mass(sx * (B.hw - qw * .8 / 2), sz * (B.hd - qd * .8 / 2), qw * .8, qd * .8); }
  if (t === 'cross') { for (const sx of [-1, 1]) for (const sz of [-1, 1]) mass(sx * (B.hw - qw * .7 / 2), sz * (B.hd - qd * .7 / 2), qw * .7, qd * .7); }
  if (t === 'colonnade' || t === 'columns') { const step = 4; for (let x = -B.hw + 3; x < B.hw - 2; x += step) for (const z of [-B.hd * .3, B.hd * .3]) if (B.free(x, z, .8, .8, 0)) B.put(indoor && B.zoneId !== 'office' ? 'pillar' : 'pillar_square', x, z, 0, { force: true }); }
}
// лавка: прилавок у глухой стены, за ним продавец-андроид, полки с товаром, неон, свет
const NEON = { shop: ['#5affd0', 0x5affd0, 'ЛАВКА'], wshop: ['#ff5a3a', 0xff5a3a, 'ОРУЖИЕ'] };
function vendorStall(B, t) {
  const side = sideWithoutDoor(B, ['N', 'S', 'E', 'W'])[0] || 'N';
  const hw = B.hw, hd = B.hd, indoor = B.indoor;
  // u — вдоль стены, v — от стены внутрь комнаты
  // на улице края нет стены — прилавок отступает от него, чтобы полки не вылезали за край
  const V0 = indoor ? 0 : 0.6;
  const L = { N: (u, v) => [u, -hd + v + V0, 0], S: (u, v) => [-u, hd - v - V0, PI], E: (u, v) => [hw - v - V0, u, -HP], W: (u, v) => [-hw + v + V0, -u, HP] }[side];
  const along = side === 'N' || side === 'S';
  { const [cx, cz] = L(0, 2.2); B.rect(cx, cz, along ? 9 : 4.6, along ? 4.6 : 9, (k) => { B.occ[k] = 0; }); }
  { const [cx, cz] = L(0, 2.9), rw = along ? 9.6 : 6.2, rd = along ? 6.2 : 9.6;   // вся лавка с лавочкой и бочками перед прилавком
    // что стояло на месте лавки (бочки, укрытия), убираем — иначе прилавок встаёт сквозь них
    B.props = B.props.filter((p) => p.o.pf || Math.abs(p.x - cx) > rw / 2 + (p.fw ?? p.def.w) / 2 || Math.abs(p.z - cz) > rd / 2 + (p.fd ?? p.def.d) / 2); }
  const put = (id, u, v, r = 0, o = {}) => { const [x, z, a] = L(u, v); return B.put(id, x, z, a + r, { force: true, ...o }); };
  const [neonCss, neonHex, word] = NEON[t] || NEON.shop;
  // прилавок
  const c1 = put('checkout', -1.05, 2.35, PI), c2 = put('checkout', 1.05, 2.35, PI);
  for (const c of [c1, c2]) if (c) { B.on(B.pick(['can', 'bottle', 'radio', 'lamp_table']), c, -.5, 0); B.on(t === 'wshop' ? 'ammo_box' : B.pick(['can', 'books', 'plant_small']), c, .45, 0); }
  put('crate', -2.6, 2.35, 0); put('crate', 2.6, 2.35, 0);   // торцы прилавка — за стойку не пролезть
  // за спиной продавца
  put('shelf_metal', -2.3, 0.35); put('shelf_metal', 2.3, 0.35);
  if (t === 'wshop') { put('gas_mask_rack', 0, 0.2); put('mil_crate', -3.9, 1.1, HP); put('mil_crate', 3.9, 1.1, HP); put('ammo_box', 3.7, 2.2, 0); }
  else { put('fridge', -3.9, 0.5); put('box', 3.8, 0.6, 0); put('box', 3.9, 1.3, 0); put('radio', -2.3, 0.35, 0, { y: 1.05 }); }
  const glass = B.cell.outer?.['NESW'.indexOf(side)];
  if (indoor && !glass) { put('poster', -1.2, 0.03); put('poster', 1.2, 0.03); }
  // перед прилавком
  put('rug', 0, 4.1);
  put('bench', B.chance(.5) ? -3.4 : 3.4, 5.0, HP);
  if (!indoor) { put('barrel', -3.9, 3.0); put('fire_barrel', 3.9, 3.6); }
  put(B.pick(['plant', 'vending', 'trashcan']), -4.2, 4.6);
  // свет: тёплая лампа над стойкой и цветной неон на стене
  { const [x, z] = L(0, 1.9); B.light(x, z, { y: indoor ? B.H - .2 : 2.9, col: 0xffc890, i: 1.9, d: 7.5, flicker: 0, fixture: indoor ? 'hanging_bulb' : false }); }
  { const [x, z] = L(0, 0.6); B.light(x, z, { y: 2.4, col: neonHex, i: 1.3, d: 5.5, flicker: 0, fixture: false }); }
  { const [x, z, a] = L(0, glass ? 2.35 : 0.08); B.label(word, x, indoor ? Math.min(B.H - 0.45, 2.55) : 2.6, z, a, { w: 192, h: 40, size: 20, pw: 2.6, ph: 0.55, bg: '#0a0612', border: neonCss, fg: neonCss }); }
  if (glass) for (const k of [-1,1]) {
    const [x,z] = L(k,2.35);
    const bottom = Math.min(B.H-.45,2.55)+.25;
    B.solidBox(x,(B.H+bottom)/2,z,.035,B.H-bottom,.035,'metal_dark',0x96939a,{noCol:true,noNav:true});
  }
  if (!indoor) { const [x, z] = L(0, 1.6); roofed(B, x, z, along ? 7.2 : 3.6, along ? 3.6 : 7.2, 2.7, 'wood_dark'); }
  const [vx, vz, va] = L(0, 1.45);
  B.vendor = { x: vx, z: vz, rot: va, kind: t };
}
function special(B) {
  const t = B.type;
  const back = sideWithoutDoor(B)[0];
  const C = (id, x = 0, z = 0, r = 0) => {
    const d = PROPS[id], hw = (d ? d.w : 1) / 2 + 0.4, hd = (d ? d.d : 1) / 2 + 0.4;
    // в стену или отбойник не ставить: точку подвигаем к центру
    for (let k = 0; k < 10 && (B.wallRects || []).some((w) => x + hw > w.x0 && x - hw < w.x1 && z + hd > w.z0 && z - hd < w.z1); k++) { x *= 0.8; z *= 0.8; }
    B.props = B.props.filter((p) => p.o.pf || Math.abs(p.x - x) > hw + (p.fw ?? p.def.w) / 2 || Math.abs(p.z - z) > hd + (p.fd ?? p.def.d) / 2);   // по настоящему следу (повёрнутый грузовик длинный)
    B.rect(x, z, 2, 2, (k) => { B.occ[k] = 0; }); return B.put(id, x, z, r, { force: true });
  };
  if (t === 'shop' && !B.vendor) vendorStall(B, 'shop');
  const has = (f) => B.props.some(f);
  if ((t === 'treasure' || t === 'secret' || t === 'vault' || t === 'trap') && !has((p) => p.treasure)) { const p = C('pedestal', 0, 0); if (p) p.treasure = true; }
  if (t === 'wshop' && !B.vendor) vendorStall(B, 'wshop');
  if (t === 'vending' && !has((p) => p.id === 'vending')) { C('vending', -1, 0); C('vending', 1, 0); }
  if (t === 'forge' && !has((p) => p.id === 'workbench')) C('workbench', 0, 0);
  if (t === 'augment' && !has((p) => p.id === 'aug_station')) C('aug_station', 0, 0);
  if (t === 'sacrifice' && !has((p) => p.id === 'altar')) { const p = C('altar', 0, 0); }
  if (t === 'mystery' && !has((p) => p.id === 'mystery_box')) C('mystery_box', 0, 0);
  if (t === 'point' && (!B.cell.tpl || B.cell.tplOver)) pointSign(B);
  if (t === 'quiet') { if (B.indoor) { C('sofa', 0, 1.2, PI); C('lamp_floor', 1.4, 1.4); } else C('campfire', 0, 0); B.quietHeal = true; }
  if ((t === 'nest' || t === 'hives') && !has((p) => p.nest)) { const n = t === 'nest' ? 1 : B.Ri(3, 4); for (let i = 0; i < n; i++) { const a = i / n * PI * 2; const p = C('nest', n === 1 ? 0 : Math.cos(a) * B.hw * .55, n === 1 ? 0 : Math.sin(a) * B.hd * .55); if (p) p.nest = true; } }
  if (t === 'nest' || t === 'hives') {
    const units = B.props.filter(p => p.nest);
    units.forEach((p,i) => {
      if (!p.o.fabType) p.o.fabType = ['normal','heavy','shield','normal'][units.length === 1 ? B.Ri(0,3) : i % 4];
    });
  }
}
// точка высадки без своей комнаты из редактора (game.js placePoint): вывеска места (pointSign, «INSOMNIA») у глухой стены и
// неон под ней — видно, куда пришла, без подсказок. На улице вывеска на двух стойках. Своя комната вывеску ставит сама
function pointSign(B) {
  const word = B.cell.pointSign; if (!word) return;
  // у планировки клуба своя вывеска (LED-стена INSOMNIA) и свой ход «К боссу» (гермодверь, lay_club.js)
  if (B.cell.lay === 'club' && !B.cell.tpl) return;
  // глухой стены нет — у северной сбоку от двери, там же игра ставит зону «К боссу» (setupExits в game.js)
  const free = sideWithoutDoor(B, ['N', 'E', 'W', 'S']).find(s => !B.cell.outer?.['NESW'.indexOf(s)]);
  const side = free || [...'NESW'].find(s => !B.cell.outer?.['NESW'.indexOf(s)]) || 'N';
  const off = free ? 0 : Math.max(3, (side === 'N' || side === 'S' ? B.hw : B.hd) - 3.5);
  const hw = B.hw, hd = B.hd, indoor = B.indoor, V0 = indoor ? 0.08 : 1;
  const [x, z, a] = { N: [off, -hd + V0, 0], S: [off, hd - V0, PI], E: [hw - V0, off, -HP], W: [-hw + V0, off, HP] }[side];
  const y = indoor ? Math.min(B.H - 0.5, 2.7) : 3.2, along = side === 'N' || side === 'S';
  B.label(word, x, y, z, a, { w: 160, h: 40, size: 22, pw: 3.2, ph: 0.8, bg: '#0a0612', border: '#5affd0', fg: '#5affd0' });
  if (!indoor) for (const k of [-1, 1]) B.solidBox(x + (along ? k * 1.5 : 0), (y - 0.4) / 2, z + (along ? 0 : k * 1.5), 0.12, y - 0.4, 0.12, 'metal_dark', 0xffffff);
  const [lx, lz] = { N: [off, -hd + 1.5], S: [off, hd - 1.5], E: [hw - 1.5, off], W: [-hw + 1.5, off] }[side];
  B.light(lx, lz, { y: y - 0.3, col: 0x5affd0, i: 1.4, d: 7, flicker: 0, fixture: false });
  // у клуба в помещении: плакаты 18+ по бокам от зоны «К боссу» и стойки с бухлом подальше (атласы автора, prefabs.js barRack)
  if (B.cell.pointId === 'club' && indoor) {
    const at = (t, d) => ({ N: [t, -hd + d], S: [t, hd - d], E: [hw - d, t], W: [-hw + d, t] }[side]), c0 = along ? x : z, lim = (along ? hw : hd) - 0.6;
    const deg = ((Math.round(a * 180 / PI) % 360) + 360) % 360;
    for (const k of [-1, 1]) {
      if (Math.abs(c0 + k * 1.75) < lim) { const [qx, qz] = at(c0 + k * 1.75, 0.03); B.put('poster_adult', qx, qz, a, { y: 1.35 }); }
      if (Math.abs(c0 + k * 3.9) < lim - 0.4) { const [sx, sz] = at(c0 + k * 3.9, 0.2); barRack(B, sx, sz, deg, {}); }
    }
  }
}
// инфотерминал с новостной сводкой (news.js) — в некоторых комнатах, у стены экраном в комнату
function infoTerminal(B) {
  if (B.type === 'boss' || B.type === 'secret' || B.cell.lay === 'undergroundParking') return;
  if (makeRng((B.cell.seed >>> 0) + 777)() >= (B.zoneId === 'forest' ? 0.05 : 0.12)) return;
  const p = place(B, 0.9, 0.5, { wall: true, face: true, pad: 0.4, tries: 300 });
  if (p) B.put('info_terminal', p.x, p.z, p.rot * PI / 180, { force: true });
}
// планировка генератора для одной клетки: по правилам зоны, типу комнаты или заданная (forceLay)
export function planCell(c, zoneId, rng = makeRng((c.seed >>> 0) + 4242)) {
  const Z = T[zoneId] || T.office, zone = ZONES[zoneId];
  const kind = c.big && Z.big ? 'big' : kindOf(c.type);
  c.tpl = null;
  let name = RULES[zoneId] ? RULES[zoneId](c, rng) : null;
  if (c.big && Z.big && zoneId !== 'port') name = null;
  if (name && c.noLay && c.noLay.includes(name)) name = null;
  if (c.forceLay && BY_NAME[zoneId + ':' + c.forceLay]) name = c.forceLay;
  let fn = name && BY_NAME[zoneId + ':' + name];
  if (!fn) {
    let pool = (Z[kind] || Z.normal).slice();
    // открытые зоны: старт, босс, арены и большие участки — только на улице
    if (zone.outdoor && (OUT_TYPES.has(c.type) || c.big)) pool = pool.filter((f) => !INDOOR_LAYOUTS.has(f.name));
    if (!pool.length) pool = (Z.normal || []).filter((f) => !INDOOR_LAYOUTS.has(f.name));
    // планировки, которые правила своей версии сюда не пустили (planFloor). Других для этого типа нет (лавка метро бывает
    // только в вестибюле) — берём из обычных планировок зоны, чтобы похожая комната не повторялась; совсем нечего — какие есть
    if (c.noLay) {
      const ok = (f) => !c.noLay.includes(f.name) && !(zone.outdoor && (OUT_TYPES.has(c.type) || c.big) && INDOOR_LAYOUTS.has(f.name));
      const p2 = pool.filter(ok), p3 = (Z.normal || []).filter(ok);
      pool = p2.length ? p2 : p3.length ? p3 : pool;
    }
    if(zoneId==='office'&&pool.length>1&&c.w*c.d>225)
      pool=pool.filter(f=>f.name!=='toilets');
    fn = pool[Math.floor(rng() * pool.length)] || (Z.normal || [])[0];
  }
  if (c.ship === 'deck') {
    c.w=c.quaySide%2?18:32; c.d=c.quaySide%2?32:18;
  }
  if (c.ship === 'bridge') {c.w=14;c.d=12;}
  if(fn === skySpan){ c.w=Math.max(c.w,16); c.d=Math.max(c.d,16); }
  c.lay = fn.name;
  c.indoor = !zone.outdoor || INDOOR_LAYOUTS.has(fn.name);
  const ms = MIN_SIZE[c.lay]; if (ms && !c.big && !c.ship) { const [a, b] = c.lay === 'deck' && (c.doors[1] || c.doors[3]) && !(c.doors[0] || c.doors[2]) ? [ms[1], ms[0]] : ms; c.w = Math.max(c.w, a); c.d = Math.max(c.d, b); }
  return c;
}
// комната генератора (или шаблон) целиком → документ редактора: оболочка и все предметы по отдельности
// noSpecial: без спец-объектов типа комнаты (пьедестал, прилавок, алтарь) — их добавит игра по типу клетки
export function recordRoom(cell, zoneId, opt = {}) {
  const zone = ZONES[zoneId];
  const c = { ...cell, doors: cell.doors.slice(), secret: (cell.secret || []).slice(), state: { destroyed: new Set(), taken: new Set() } };
  const B = new RoomBuilder(c, zone, zoneId); B.begin();
  const items = recordBuild(B, () => layoutContent(B, opt));
  const hx = (v) => '#' + ((v >>> 0).toString(16).padStart(6, '0'));
  const doc = {
    v: 1, title: (c.tpl ? c.tpl.t.title || c.lay : c.lay) + ' · ' + c.type, w: B.w, d: B.d, indoor: !!B.indoor, H: B.indoor ? B.H : 0,
    floor: B.floorTex || '', wall: B.wallTex || '', ceil: B.indoor ? B.ceilTex || '' : '', edge: B.edgeStyle || '', edgeNone: B.edgeNone || [], noMargin: !!B.noMargin,
    doors: [0, 1, 2, 3].map((s) => !!c.doors[s] || c.secret.includes(s)), types: [c.big ? 'big' : c.type], weight: 1, on: false, rotate: true,
    special: opt.noSpecial ? 'auto' : 'manual', enemies: B.npcs.length ? 'auto' : 'manual', sign: '', items, zone: zoneId,
  };
  if (opt.replaces) doc.replaces = opt.replaces;
  if (B.floorCol != null) doc.floorCol = hx(B.floorCol); if (B.wallCol != null) doc.wallCol = hx(B.wallCol);
  if (B.horizon!=null) doc.horizon=B.horizon;
  if (B.fogFar>0) doc.fog=B.fogFar;
  if (B.quietHeal) doc.quietHeal = true;
  if (B.floorClip) doc.floorClip = { side: B.floorClip.side, d: Math.abs(B.floorClip.at) };
  if (B.doorCfg && B.doorCfg.some(Boolean)) doc.doorCfg = B.doorCfg.map((c) => (c ? { ...c } : null));
  return doc;
}
// наполнение комнаты без оболочки (пол, стены, кромка строит finish)
export function layoutContent(B, opt = {}) {
  // Убежище: только своя планировка — без спецобъектов, неона наугад и инфотерминалов
  if (B.type === 'hub' && !B.cell.tpl) { (T[B.zoneId]?.hub || T.depot.hub)[0](B); return; }
  if (B.cell.tpl) {
    buildTemplate(B, B.cell.tpl.t, B.cell.tpl.k);
    if(B.zoneId==='forest' && (B.cell.tpl.t.name==='gen_clearing'||B.cell.riverLine?.routed) && !B.editor){
      if(B.channel){
        const {horiz,off,half,bank}=B.channel;
        const F=frame(B,horiz?0:off,horiz?off:0,horiz?0:90);
        for(const k of [-1,1])F.box(0,-.87,k*(half+bank*.4),2.98,1.74,bank*1.1,'rock',0x867f70,{noNav:true});
        F.box(0,.1,0,3,.2,2*(half+bank)+.8,'wood',0xa88a68,{noNav:true});
        B.emit('water',horiz?0:off,.2,horiz?off:0);
      }
      for(let i=0;i<42;i++){
        const x=B.R(-B.hw+2,B.hw-2), z=B.R(-B.hd+2,B.hd-2);
        if(Math.abs(x)>2&&Math.abs(z)>2)B.put(i<5?'outcrop':B.pick(['fern','azalea','fern']),x,z,B.R(0,6.28),{nature:true});
      }
    }
    // своя версия генераторной планировки с ручными спецобъектами — вывеска точки всё равно
    if (B.tplSpecial && !opt.noSpecial && B.type !== 'hub') special(B);
    else if (B.type === 'point' && B.cell.tplOver && !opt.noSpecial) pointSign(B);
    else if (B.cell.ensureReward && !opt.noSpecial && !B.props.some(p => p.treasure)) {
      const spot = place(B, 1.2, 1.2, { center: true, pad: 0.6 });
      const p = spot && B.put('pedestal', spot.x, spot.z);
      if (p) p.treasure = true;
    }
    return;
  }
  // центр бережём под спец-объекты
  if (!['normal', 'lshape', 'tshape', 'cross', 'colonnade', 'columns', 'corridor', 'mini', 'arena', 'mutator', 'champion', 'duel', 'boss', 'trap', 'switches', 'timedfight'].includes(B.type)) B.rect(0, 0, 4.5, 4.5, (k) => { B.occ[k] = 2; });
  if (B.type === 'boss') B.rect(0, 0, 8, 8, (k) => { B.occ[k] = 2; });
  if (!NO_SHAPE.has(B.cell.lay)) blockShape(B);
  const Z = T[B.zoneId] || T.office;
  const kind = B.cell.big && Z.big ? 'big' : kindOf(B.type);
  const fns = Z[kind] || Z.normal;
  const planned = B.cell.lay && BY_NAME[B.zoneId + ':' + B.cell.lay];
  const layout=planned || B.pick(fns);
  layout(B);
  if(B.zoneId==='office'&&['openspace','director','meeting','kitchenette','serverroom'].includes(layout.name)){
    const placeUnit=id=>{
      for(const side of ['N','E','S','W']){
        const k='NESW'.indexOf(side);if(B.cell.outer?.[k])continue;
        const hx=k%2?B.hd:B.hw;
        for(let t=2;t<=hx-1;t+=1.5)for(const sign of [-1,1]){
          const d=PROPS[id],inset=Math.ceil((d.d/2+.08)*2)/2;
          const x=k%2?(k===1?1:-1)*(B.hw-inset):sign*t;
          const z=k%2?sign*t:(k===2?1:-1)*(B.hd-inset);
          if(B.put(id,x,z,-k*HP,{pad:.1}))return;
        }
      }
    };
    if(layout.name==='kitchenette'&&!B.props.some(p=>p.id==='coffee_arm'))placeUnit('coffee_arm');
    if(['director','serverroom'].includes(layout.name))placeUnit('android_dock');
    placeUnit('cleaner_dock');
    if(B.cell.outer?.some(Boolean))placeUnit('window_cleaner');
  }
  // неон 2050-го: офисы — всегда, ТЦ и небоскрёбы — часто, помещения городка — иногда
  const NEON_K = { office: 1, mall: 1, skyscraper: 0.9, town: 0.55, metro: 0.7, bunker: 0.4, construction: 0.25, port: 0.35 }[B.zoneId] || 0;
  // клуб обставлен целиком и светится сам (экраны, плитка): случайный неон и кибер-детали с лампами ему не нужны
  const own = B.cell.lay === 'club' || B.cell.lay === 'undergroundParking';
  if (B.indoor && NEON_K && !own && B.chance(NEON_K)) neonDress(B, { sign: B.zoneId === 'office' ? 0.55 : 0.7, tubes: B.zoneId === 'bunker' ? 1 : 2 });
  // кибер-детали: замки у дверей, камеры, терминалы, соты, треугольный свет (бункер — без рекламы)
  const CYB = { office: 1, mall: 0.9, skyscraper: 1, metro: 0.8, bunker: 0.9, town: 0.4, port: 0.5, construction: 0.3 }[B.zoneId] || 0;
  if (B.indoor && CYB && !own && B.chance(CYB)) cyberDress(B, B.zoneId === 'bunker' ? { ids: ['terminal_wall', 'hex_light', 'vent_hex', 'door_panel'], ceil: 0.3 } : {});
  if (opt.noSpecial) return;
  special(B);
  infoTerminal(B);
}
export function layoutRoom(B) {
  B.begin();
  layoutContent(B);
  floorLitter(B);
  envDress(B);
  return B.finish();
}
// мелкий мусор на полу и в комнатах автора: смятые банки, пачки и листовки из атласов, кучками у стен и по углам.
// Плоский, без физики и навигации, слит со статикой комнаты (один меш на материал). Автор 2026-12-02: «нужно больше всякого мусора».
// Кучек на 100 м²; в Убежище не сорим
const LITTER_K = { town: 1.1, metro: 1.1, highway: 0.5, port: 0.7, construction: 0.6, mall: 0.6, office: 0.4, skyscraper: 0.25, bunker: 0.35 };
const LITTER_IDS = ['can_crushed', 'can_crushed', 'pack_litter', 'pack_litter', 'flyer'];
// капель и течи (envfx.js) в сырых помещениях: [мин, макс] капающих мест и шанс струи; ставятся и в комнаты автора
const WET = { metro: [1, 4, 0.35], bunker: [1, 3, 0.35], construction: [0, 3, 0.3], port: [0, 2, 0.25], town: [0, 2, 0.12], mall: [0, 1, 0.08], office: [0, 1, 0.05] };
function envDress(B) {
  const w = WET[B.zoneId]; if (!w || !B.indoor || B.type === 'hub' || (B.cell && B.cell.hub)) return;
  if (B.props.some((p) => p.id === 'water_drip' || p.id === 'water_leak')) return;
  const n = w[0] + Math.floor(B.R(0, w[1] - w[0] + 1));
  for (let i = 0; i < n; i++) { const x = B.R(-B.hw + 1, B.hw - 1), z = B.R(-B.hd + 1, B.hd - 1); if (B.free(x, z, 0.4, 0.4, 0)) B.put('water_drip', x, z, 0, { force: true }); }
  if (!B.chance(w[2])) return;
  // струя — у стены, там, где свободно
  for (let k = 0; k < 16; k++) {
    const s = Math.floor(B.R(0, 4)), t = B.R(-0.7, 0.7), o = B.R(0.6, 1.1);
    const [x, z] = [[t * B.hw, -B.hd + o], [B.hw - o, t * B.hd], [t * B.hw, B.hd - o], [-B.hw + o, t * B.hd]][s];
    if (B.free(x, z, 1, 1, 0)) { B.put('water_leak', x, z, 0, { force: true }); return; }
  }
}
function floorLitter(B) {
  if(B.weakFloors) return;
  const k = LITTER_K[B.zoneId]; if (!k || B.type === 'hub' || (B.cell && B.cell.hub)) return;
  const nc = Math.min(28, Math.round((B.w * B.d) / 100 * k * B.R(0.7, 1.2)));
  for (let c = 0; c < nc; c++) {
    // половина кучек жмётся к стенам: туда мусор и сметает
    let cx = B.R(-B.hw + 0.8, B.hw - 0.8), cz = B.R(-B.hd + 0.8, B.hd - 0.8);
    if (B.chance(0.5)) { if (B.chance(0.5)) cx = Math.sign(cx || 1) * (B.hw - B.R(0.4, 1.2)); else cz = Math.sign(cz || 1) * (B.hd - B.R(0.4, 1.2)); }
    const n = 2 + Math.floor(B.R(0, 4));
    for (let i = 0; i < n; i++) {
      const x = cx + B.R(-0.9, 0.9), z = cz + B.R(-0.9, 0.9);
      if (Math.abs(x) > B.hw - 0.2 || Math.abs(z) > B.hd - 0.2 || !B.free(x, z, 0.25, 0.25, 0)) continue;
      const ry = B.R(0, 6.28);
      // банки и пачки ещё крупнее: на тёмном полу иначе одни точки
      const id = B.pick(LITTER_IDS), k = id === 'flyer' ? 1 : 1.4;
      for (const p of propParts(id)) { p.geo.scale(k, k, k); p.geo.rotateY(ry); p.geo.translate(x, 0, z); B.addStatic(p.geo, p.m); }
    }
  }
}
// для редактора этажей: какие планировки генератора есть у зоны
export const layoutNames = (zone) => Object.keys(BY_NAME).filter((k) => k.startsWith(zone + ':')).map((k) => k.slice(zone.length + 1));
// для редактора: планировки зоны и в каких комнатах генератор их ставит (big — большие участки)
export const layoutInfo = (zone) => layoutNames(zone).map((name) => ({ name, kinds: Object.entries(T[zone] || {}).filter(([, fns]) => fns.some((f) => f.name === name)).map(([k]) => k), indoor: INDOOR_LAYOUTS.has(name) }));
