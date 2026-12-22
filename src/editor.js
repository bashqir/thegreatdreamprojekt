// Редактор уровней SCAPEGOAT II (editor.html): комнаты — предметы, префабы, стены, пол, логика (враги, босс,
// игрок, выходы, продавец); этажи — клетки, двери, типы, какие комнаты где; переходы между зонами.
// Комната собирается тем же кодом, что и в игре (tpl.js → placeItem), поэтому что видно — то и будет.
import * as THREE from 'three';
import { W } from './state.js';
import { loadAll } from './assets.js';
import { PS1, mat, tessellate } from './ps1.js';
import { riverGuide } from './riverfork.js';
import { RoomBuilder, realizeRoom, doorAt } from './room.js';
import { gateMesh, gateAnim, gateStyle, GATE_STYLES, OPEN_STYLES } from './gates.js';
import { trunkPose } from './relief.js';
import { tentColors } from './tent.js';
import { PROPS, CAR_MODELS, buildProp } from './props.js';
import { ZONES, ZONE_IDS, LINKS, HUB_ZONE } from './zones.js';
import { MODULES, MOD, RESIDENTS, HUB_NPC, WALK_MODES, walkOf } from './hideout.js';
import { depotDoc } from './lay_depot.js';
import { buildTrain, carMesh } from './gimmicks.js';
import { PREFABS, ROOM_TYPES, placeItem, applyShell, buildTemplate, hex, TPL, loadTemplates, doorFits, recordBuild, userPrefab, userPrefabs, overridesOf, userModel, userModels } from './tpl.js';
import { buildBuilding, newBuilding, floorY, floorGrid, floorWalls, wallNear, roomAt, stairPlan, cutMask, inRect, STAIR_TYPES, roomGid, OP_KINDS, opSpec, opW, BG } from './building.js';
import { partsFromGLTF, partsFromOBJ, tokenParts, tokenContours, packModel, loadImage, imgURL, TOKEN_DEF, modelReady } from './umodels.js';
import { auditRoom } from './audit.js';
import { ENEMY_DEFS } from './enemies.js';
import { BOSSES } from './bosses.js';
import { CONTAINERS } from './loot.js';
import { TEX_KEYS } from './textures.js';
import { makeRng } from './util.js';
import { layoutNames, planCell, recordRoom, layoutInfo } from './layouts.js';
import { prepCell } from './floorgen.js';
import { LAYER } from './prefabs.js';
import { PROP_NM, PROP_GROUPS, FREE_ROT, TEX_NM, EDGES, POSES, SIDE_NM, PATRON_MODELS, PATRON_NM, PATRON_ACTS } from './edcat.js';
import { MIST } from './fogfx.js';
import { ATLAS, picsOf, picOf, posterRef, picSeed } from './atlas.js';
import { ROAD_PROFILES, buildRoads } from './roads.js';
import { PLAYLIST } from './music.js';
// радио — источник музыки: какие подборки можно поставить (ключ → как назвать)
const RADIO_KEYS = { '': 'музыка зоны', menu: 'Убежище (SAFEHOUSE)', town: 'Город', club: 'Клуб', highway: 'Шоссе', mall: 'ТЦ', metro: 'Метро', office: 'Офисы', construction: 'Стройка', skyscraper: 'Небоскрёбы', port: 'Порт', bunker: 'Бункер', drema: 'Бой с ДРЁМОЙ' };

const $ = (id) => document.getElementById(id);
const PI = Math.PI, OPP = [2, 3, 0, 1], DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const h = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'cls') e.className = v; else if (k.startsWith('on')) e[k] = v; else if (k === 'html') e.innerHTML = v; else e.setAttribute(k, v); } for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c)); return e; };
const clone = (o) => JSON.parse(JSON.stringify(o));
const r2 = (v) => Math.round(v * 100) / 100;
const snapTo = (v, s) => Math.round(v / s) * s;
let toastT = 0;
function toast(t, ms = 2200) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), ms); }
const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
// имя файла латиницей из названия
const TR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
const slug = (s) => (s || '').toLowerCase().split('').map((c) => TR[c] ?? c).join('').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'room_' + Date.now().toString(36);
const okName = (s) => /^[a-z0-9_\-]+$/.test(s || '');

// ================================================================== состояние
const ED = { view: 'room', pal: 'props', tool: null, ghostR: 0, sel: new Set(), plan: true, walk: false, grid: true, lanes: false, roofs: false, ps1: false, fog: false, search: '', door: -1, gates: false };
// двери комнаты в редакторе: та же функция, что в игре (сдвиг, ширина, высота, вид)
const docR = () => ({ w: doc.w, d: doc.d, hw: doc.w / 2, hd: doc.d / 2, doorCfg: doc.doorCfg || null, indoor: !!doc.indoor, H: doc.H || ZONES[doc.zone]?.ceilH || 3.2 });
const doorOf = (s) => doorAt(docR(), s);
function doorCfgSet(s, key, v) {
  doc.doorCfg ||= [null, null, null, null]; const c = (doc.doorCfg[s] ||= {});
  if (v === '' || v === null || v === undefined) delete c[key]; else c[key] = v;
  if (!Object.keys(c).length) doc.doorCfg[s] = null;
  if (!doc.doorCfg.some(Boolean)) delete doc.doorCfg;
}
// дверь под точкой пола: у самой стены, в пределах проёма
function doorHit(p) {
  for (let s = 0; s < 4; s++) {
    if (!doc.doors[s]) continue; const D = doorOf(s);
    const along = s % 2 ? p.z : p.x, across = s % 2 ? Math.abs(p.x - D.x) : Math.abs(p.z - D.z);
    if (across < 1.6 && Math.abs(along - D.off) < D.w / 2 + 0.4) return s;
  }
  return -1;
}
let doc = null, cur = { zone: 'forest', name: '' };
let fdoc = null, fcur = { zone: 'forest', name: '' }, fsel = null, ftype = 'normal';
const undo = [], redo = [];
let uidN = 1;
const newSeed = () => (Math.random() * 1e9) >>> 0;
function newDoc(zone = 'forest') {
  const Z = ZONES[zone];
  return { v: 1, title: 'Новая комната', w: 20, d: 20, indoor: !Z.outdoor, H: 0, floor: '', wall: '', ceil: '', edge: '', edgeNone: [], doors: [true, true, true, true], types: ['normal'], weight: 1, on: true, rotate: true, special: 'auto', enemies: 'manual', sign: '', noMargin: false, items: [], zone };
}
function newFloor(zone = 'forest') { return { v: 1, title: 'Новый этаж', zone, weight: 1, on: true, cells: [{ x: 5, y: 5, type: 'start', doors: [0, 0, 0, 0] }] }; }
// номера элементов: у загруженных (черновик) они уже есть — счётчик сдвигаем за самый большой, иначе новые совпадут со старыми
const tagItems = (d) => { for (const it of d.items) { const m = /^i(\d+)$/.exec(it.u || ''); if (m) uidN = Math.max(uidN, +m[1] + 1); } for (const it of d.items) { if (!it.u) it.u = 'i' + (uidN++); if (!it.seed) it.seed = newSeed(); } return d; };
const cleanDoc = (d) => { const o = clone(d); delete o.zone; for (const it of o.items) delete it.u; return o; };

// ================================================================== рендер
const cv = $('cv');
const R = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
R.outputColorSpace = THREE.SRGBColorSpace;
import { initSky, applySky, updateSky } from './sky.js';
const scene = new THREE.Scene();
initSky(scene);
scene.fog = new THREE.Fog(0x000000, 200, 600);
const hemi = new THREE.HemisphereLight(0xffffff, 0x1a1814, 1.4); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(8, 14, 5); scene.add(sun); scene.add(sun.target);
const POOL = 12, pool = [];
for (let i = 0; i < POOL; i++) { const l = new THREE.PointLight(0xffffff, 0, 10, 1.3); scene.add(l); pool.push(l); }
const camP = new THREE.PerspectiveCamera(60, 1, 0.05, 600);
const camO = new THREE.OrthographicCamera(-10, 10, 10, -10, -200, 400);
const V = { tx: 0, tz: 0, yaw: 0.7, pitch: 0.85, dist: 30, half: 13 };
// прогулка: камера на высоте глаз, как в игре; yaw 0 — смотрим на север (−Z)
const WK = { x: 0, y: 1.6, z: 0, yaw: 0, pitch: -0.1 };
const shellRoot = new THREE.Group(), itemsRoot = new THREE.Group(), overRoot = new THREE.Group(), ghostRoot = new THREE.Group();
scene.add(shellRoot, itemsRoot, overRoot, ghostRoot);
const cam = () => (ED.plan ? camO : camP);
let vw = 1, vh = 1;
function resize() {
  const r = $('mid').getBoundingClientRect(); vw = Math.max(1, r.width); vh = Math.max(1, r.height);
  const k = ED.ps1 ? Math.max(1, Math.round(vh / 480)) : 1;
  R.setPixelRatio(ED.ps1 ? 1 : Math.min(2, devicePixelRatio)); R.setSize(Math.round(vw / k), Math.round(vh / k), false);
  cv.classList.toggle('px', ED.ps1);
  PS1.uniforms.uSnap.value.set(ED.ps1 ? vw / k * 0.6 : 1e5, ED.ps1 ? vh / k * 0.6 : 1e5); PS1.uniforms.uAffine.value = ED.ps1 ? 0.12 : 0;
  if (ED.view === 'floor') drawFloor();
}
new ResizeObserver(resize).observe($('mid'));
function camUpdate() {
  const a = vw / vh;
  camO.left = -V.half * a; camO.right = V.half * a; camO.top = V.half; camO.bottom = -V.half; camO.updateProjectionMatrix();
  camO.position.set(V.tx, 150, V.tz); camO.up.set(0, 0, -1); camO.lookAt(V.tx, 0, V.tz);
  camP.aspect = a; camP.fov = ED.walk ? 70 : 60; camP.updateProjectionMatrix();
  if (ED.walk) {
    const c = Math.cos(WK.pitch);
    camP.position.set(WK.x, WK.y, WK.z);
    camP.lookAt(WK.x - Math.sin(WK.yaw) * c, WK.y + Math.sin(WK.pitch), WK.z - Math.cos(WK.yaw) * c);
    return;
  }
  const cp = Math.cos(V.pitch);
  camP.position.set(V.tx + Math.sin(V.yaw) * cp * V.dist, Math.sin(V.pitch) * V.dist, V.tz + Math.cos(V.yaw) * cp * V.dist);
  camP.lookAt(V.tx, 0, V.tz);
}
let previewFalls, previewHeight;
function frameLoop() {
  requestAnimationFrame(frameLoop);
  if (ED.view !== 'room') return;
  keyPan();
  camUpdate();
  if (ED.walk) walkRoofs();
  if (lightsDirty) updateLights();
  updateGizmo();
  previewFalls?.(performance.now()*.001);
  updateSky(0, cam());
  R.render(scene, cam());
}

// ================================================================== сборка предметов тем же кодом, что в игре
const PHYS = new Proxy({}, { get: () => () => ({}) });
// Убежище: какие уровни модулей показывать (элементы с req видны только при своём уровне)
const ALL_ZONES = [...ZONE_IDS, HUB_ZONE];
const hubPreview = () => { const v = ED.hubLv ?? 'start'; return Object.fromEntries(MODULES.map((M) => [M.id, v === 'start' ? M.start : +v])); };
function mkB(doors) {
  const hub = doc.zone === HUB_ZONE;
  const cell = { type: hub ? 'hub' : 'normal', w: doc.w, d: doc.d, seed: 1, doors: (doors || doc.doors).slice(), secret: [], state: { destroyed: new Set(), taken: new Set() }, nbIn: null, hubLv: hub ? hubPreview() : undefined };
  const B = new RoomBuilder(cell, ZONES[doc.zone], doc.zone); B.begin(); applyShell(B, doc); return B;
}
function disposeGroup(g) { g.traverse((o) => { if(o.parent?.userData.routeGuide){ o.material?.map?.dispose(); o.material?.dispose(); if(o.isSprite) return; } if (o.geometry && !o.geometry.userData?.shared && !o.userData.keepGeo) o.geometry.dispose?.(); }); }
function realize(B) {
  W.phys = PHYS;
  const room = realizeRoom(B);
  for (const rg of B.roofGeos || []) for (const p of rg.parts) { const m = new THREE.Mesh(tessellate(p.g, 3), mat(p.tex, p.col ?? 0xffffff, p.basic ? { basic: true, side: 'double' } : p.ground ? { side: 'double', ground: true } : { side: 'double' })); m.userData.roof = { x: rg.x, z: rg.z, w: rg.w, d: rg.d, y: rg.y, bld: !!rg.noSlab, kind: rg.kind || 'roof', stay: !!rg.stay }; B.group.add(m); }
  for (const rf of B.roofs || []) { const m = new THREE.Mesh(tessellate(new THREE.BoxGeometry(rf.w, 0.15, rf.d), 3), mat(rf.tex, 0xffffff)); m.position.set(rf.x, rf.h + 0.08, rf.z); m.userData.roof = { x: rf.x, z: rf.z, w: rf.w, d: rf.d }; B.group.add(m); }
  return room;
}
// подпись-спрайт над маркером
function tagSprite(text, col = '#ffffff', s = 1) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 48; const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(0, 0, 256, 48); g.font = 'bold 26px Segoe UI, sans-serif'; g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 25);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); sp.scale.set(2.2 * s, 0.42 * s, 1); sp.renderOrder = 5; return sp;
}
function capsule(col, hgt = 1.7, r = 0.32, op = 0.9) {
  const g = new THREE.Group(), m = new THREE.MeshLambertMaterial({ color: col, transparent: op < 1, opacity: op });
  const b = new THREE.Mesh(new THREE.CapsuleGeometry(r, hgt - 2 * r, 4, 10), m); b.position.y = hgt / 2; g.add(b);
  const a = new THREE.Mesh(new THREE.ConeGeometry(r * 0.55, r * 1.6, 6), new THREE.MeshBasicMaterial({ color: col })); a.rotation.x = PI / 2; a.position.set(0, hgt * 0.72, r + r * 0.8); g.add(a);
  const ring = new THREE.Mesh(new THREE.RingGeometry(r + 0.05, r + 0.15, 20), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })); ring.rotation.x = -PI / 2; ring.position.y = 0.05; g.add(ring);
  return g;
}
const enemyNm = (t) => (t ? (ENEMY_DEFS[t]?.nm || t) : 'любой');
const EXIT_WHEN = { boss: 'после босса', clear: 'комната зачищена', always: 'всегда' };
const EXIT_NM = { evac: ['ЭВАКУАЦИЯ', 0xffd070], next: ['ДАЛЬШЕ ПО МАРШРУТУ', 0xa0ffb0], alt: ['ЗАПАСНОЙ ВЫХОД', 0x8ac0ff] };
const VIS = {
  enemy(it, g) { const c = it.elite ? 0xff3a8a : it.wave ? 0xff9a3a : 0xff4a3a; g.add(capsule(c)); const s = tagSprite(enemyNm(it.type) + (it.elite ? ' ★' : '') + (it.wave ? ' · волна ' + it.wave : '') + (it.pose && it.pose !== 'Idle' ? ' · ' + (POSES.find((p) => p[0] === it.pose) || [, it.pose])[1] : ''), '#ffb0a0'); s.position.y = 2.2; g.add(s); },
  boss(it, g) { g.add(capsule(0xb06aff, 3.2, 0.8)); const s = tagSprite('БОСС: ' + (it.id ? BOSSES[it.id]?.nm || it.id : 'зоны'), '#e0c0ff', 1.3); s.position.y = 3.8; g.add(s); const c = new THREE.Mesh(new THREE.RingGeometry(3.9, 4.0, 48), new THREE.MeshBasicMaterial({ color: 0xb06aff, side: THREE.DoubleSide, transparent: true, opacity: 0.5 })); c.rotation.x = -PI / 2; c.position.y = 0.05; g.add(c); },
  player(it, g) { g.add(capsule(0x5aff8a)); const s = tagSprite('ИГРОК', '#a0ffc0'); s.position.y = 2.2; g.add(s); },
  vendor(it, g) { g.add(capsule(0x5affd0)); const s = tagSprite(it.kind === 'wshop' ? 'ПРОДАВЕЦ ОРУЖИЯ' : 'ПРОДАВЕЦ', '#a0fff0'); s.position.y = 2.2; g.add(s); },
  exit(it, g) {
    const [nm, col] = EXIT_NM[it.kind] || EXIT_NM.evac; const fr = new THREE.MeshLambertMaterial({ color: 0x555555 });
    for (const x of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3, 0.2), fr); p.position.set(x * 1.1, 1.5, 0); g.add(p); }
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.25, 0.25), fr); top.position.y = 3; g.add(top);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(2, 2.8), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false })); gl.position.y = 1.45; g.add(gl);
    const s = tagSprite(nm, '#' + col.toString(16).padStart(6, '0')); s.position.y = 3.6; g.add(s);
  },
  resident(it, g) {
    g.add(capsule(0xff9ad0, 1.55, 0.3)); const s = tagSprite('ЖИЛЕЦ: ' + (RESIDENTS[it.id] || it.id), '#ffc0e0'); s.position.y = 2.1; g.add(s);
    // гуляет в зоне — круг, где бродит
    if (walkOf(it.id, it.walk) === 'zone') { const r = +it.wr > 0 ? +it.wr : 4; const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.06, r, 48), new THREE.MeshBasicMaterial({ color: 0xff9ad0, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.06; g.add(m); }
  },
  // клуб (crowd.js): посетитель, толпа, бармен
  patron(it, g) { g.add(capsule(0xc080ff, it.act === 'sit' ? 1.1 : 1.6, 0.28)); const s = tagSprite('ПОСЕТИТЕЛЬ: ' + (PATRON_NM[it.model || ''] || it.model) + ' · ' + (PATRON_ACTS[it.act] || it.act), '#e0c0ff'); s.position.y = 2.1; g.add(s); },
  crowd(it, g) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.1, it.d), new THREE.MeshBasicMaterial({ color: 0xc080ff, transparent: true, opacity: 0.2, depthWrite: false })); m.position.y = 0.05; g.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: 0xc080ff })); e.position.copy(m.position); g.add(e);
    const s = tagSprite('ТОЛПА: ' + (it.n ?? 6) + ' чел. · ' + (PATRON_ACTS[it.act] || it.act), '#e0c0ff'); s.position.y = 1.4; g.add(s);
  },
  // зона лута (floorloot.js): вещи появляются внутри; на заданной высоте — на поверхности этой высоты
  lootzone(it, g) {
    const y = +it.y || 0;
    const m = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.06, it.d), new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.25, depthWrite: false })); m.position.y = y + 0.03; g.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: 0xffb040 })); e.position.copy(m.position); g.add(e);
    if (y > 0.01) { const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, y, 0)]), new THREE.LineBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.6 })); g.add(ln); }
    const a = it.n0 ?? 1, b = it.n1 ?? 2;
    const s = tagSprite('ЛУТ: ' + (a === b ? a : a + '–' + b) + ' · ' + (LOOT_TAGS.find((q) => q[0] === (it.tag || 'any')) || ['', 'любое'])[1] + ((it.chance ?? 1) < 1 ? ' · ' + Math.round((it.chance ?? 1) * 100) + '%' : ''), '#ffd890'); s.position.y = y + 0.9; g.add(s);
  },
  barman(it, g) { g.add(capsule(0x5fe0d0, 1.65, 0.3)); const s = tagSprite('БАРМЕН: свежие напитки', '#a0fff0'); s.position.y = 2.2; g.add(s); },
  station(it, g) { g.add(capsule(0xffd060, 1.4, 0.35)); const s = tagSprite('СТАНЦИЯ: ' + (MOD[it.id]?.nm || it.id), '#ffe080'); s.position.y = 2; g.add(s); },
  hubline(it, g) {
    const role = it.role || 'far';
    if (role === 'parked') g.add(carMesh(12, 1, null));
    else {
      if (role === 'raid') g.add(buildTrain());   // где встанет у перрона
      const ln = new THREE.Mesh(new THREE.BoxGeometry(it.len || 120, 0.06, 0.4), new THREE.MeshBasicMaterial({ color: role === 'raid' ? 0x5affd0 : 0x8ac0ff, transparent: true, opacity: 0.55, depthWrite: false })); ln.position.y = 0.08; g.add(ln);
    }
    const s = tagSprite({ far: 'ПОЕЗД ВДАЛЕКЕ (проходит сам)', raid: 'ПОЕЗД В РЕЙД — встаёт здесь', parked: 'СТОЯЩИЙ ВАГОН' }[role], '#a0e0ff'); s.position.y = 4.4; g.add(s);
  },
  blocker(it, g) {
    const hh = +it.h > 0 ? +it.h : 3, geo = new THREE.BoxGeometry(it.w, hh, it.d);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff5a3a, transparent: true, opacity: 0.18, depthWrite: false })); m.position.y = (+it.y || 0) + hh / 2; g.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0xff7a5a })); e.position.copy(m.position); g.add(e);
    const s = tagSprite('БЛОКАТОР ПУТИ', '#ffb0a0'); s.position.y = (+it.y || 0) + hh + 0.4; g.add(s);
  },
  // зона выхода: плоская рамка на полу, цвет по действию, над ней — что делает и когда открыта
  exitzone(it, g) {
    const col = { evac: 0xffd070, zone: 0xa0ffb0, back: 0xc8a0ff, boss: 0xff9a5a }[it.act] || 0xa0ffb0, y = +it.y || 0;
    const m = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.12, it.d), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.22, depthWrite: false })); m.position.y = y + 0.06; g.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: col })); e.position.copy(m.position); g.add(e);
    const what = it.act === 'evac' ? 'ЭВАКУАЦИЯ' : it.act === 'back' ? 'НАЗАД' : it.act === 'boss' ? 'К БОССУ' : '→ ' + (it.to ? (ZONES[it.to]?.nm || it.to) : 'след. дорога');
    const s = tagSprite('ВЫХОД: ' + what + ' · ' + (it.act === 'boss' ? 'дилемма решена' : EXIT_WHEN[it.when || 'boss'] || it.when), '#' + col.toString(16).padStart(6, '0')); s.position.y = y + 1.2; g.add(s);
  },
  range(it,g) {
    const h=it.h||3;
    const m=new THREE.Mesh(new THREE.BoxGeometry(it.w,h,it.d),new THREE.MeshBasicMaterial({color:0x68edbd,transparent:true,opacity:.09,depthWrite:false}));
    m.position.y=(it.y||0)+h/2;
    const edge=new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry),new THREE.LineBasicMaterial({color:0x68edbd}));
    edge.position.copy(m.position);
    const s=tagSprite('СТРЕЛЬБИЩЕ','#68edbd');s.position.y=m.position.y+h/2+.35;
    g.add(m,edge,s);
  },
  cutzone(it, g) { const m = new THREE.Mesh(new THREE.BoxGeometry(it.w, 2, it.d), new THREE.MeshBasicMaterial({ color: 0xffc860, transparent: true, opacity: 0.16, depthWrite: false })); m.position.y = 1; g.add(m); const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: 0xffc860 })); e.position.y = 1; g.add(e); const s = tagSprite('КАТСЦЕНА: ' + (it.cut || '—'), '#ffd890'); s.position.y = 2.4; g.add(s); },
  // радио — источник музыки: коробочка на высоте, круг — где играет в полную силу, дальше тише
  radio(it, g) {
    const y = +it.y || 0, b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.18), new THREE.MeshLambertMaterial({ color: 0x8a6a4a })); b.position.y = y + 0.15; g.add(b);
    const sp = new THREE.Mesh(new THREE.CircleGeometry(0.09, 12), new THREE.MeshBasicMaterial({ color: 0x1a1a1a })); sp.position.set(-0.12, y + 0.15, 0.095); g.add(sp);
    const r = Math.max(0.5, +it.ref || 4), ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.06, r, 48), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; g.add(ring);
    const s = tagSprite('РАДИО · ' + (RADIO_KEYS[it.key || ''] || it.key), '#ffd090'); s.position.y = y + 0.9; g.add(s);
  },
  nogo(it, g) { const m = new THREE.Mesh(new THREE.BoxGeometry(it.w, 0.6, it.d), new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.22, depthWrite: false })); m.position.y = 0.3; g.add(m); const s = tagSprite('СЮДА ВРАГИ НЕ ВСТАЮТ', '#ff9a8a'); s.position.y = 1; g.add(s); },
};
// Направляющая живёт только в редакторе и не участвует в выборе, привязке и миниатюрах.
const ROUTE_LAYER = 9;
camO.layers.enable(ROUTE_LAYER);
camP.layers.enable(ROUTE_LAYER);
function routeGuide(parent, routes) {
  for (const pr of routes || []) {
    const {half, yaw} = pr.o.route;
    const guide = new THREE.Group();
    guide.name = 'trafficGuide';
    guide.position.set(pr.x,pr.y+.12,pr.z); guide.rotation.y=yaw;
    const points=[];
    const tri=(a,b,c)=>points.push(a[0],0,a[1],b[0],0,b[1],c[0],0,c[1]);
    const bar=(w,a,b)=>{ tri([-w,a],[w,a],[w,b]); tri([-w,a],[w,b],[-w,b]); };
    bar(.065,-half,half-.55);
    bar(.58,-half,-half+.16);
    const count=Math.ceil(half*2/4);
    for(let i=1;i<=count;i++) {
      const z=half*(2*i/count-1), w=i===count ? .76 : .44;
      tri([-w,z-w*1.35],[w,z-w*1.35],[0,z]);
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    const path=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:0x50ebdc,side:THREE.DoubleSide,transparent:true,opacity:.92,depthWrite:false,depthTest:false,fog:false}));
    path.renderOrder=7; path.layers.set(ROUTE_LAYER); guide.add(path);
    const tag=tagSprite((half*2).toLocaleString('ru-RU')+' м','#83ffeb',2.4);
    tag.material.map.repeat.x=.56; tag.material.map.offset.x=.22;
    tag.scale.x*=.56; tag.material.depthWrite=false; tag.material.fog=false;
    tag.position.set(2.25,.25,0); tag.renderOrder=8; tag.layers.set(ROUTE_LAYER); guide.add(tag);
    guide.userData.routeGuide=true;
    parent.add(guide);
  }
}
function buildItem(it) {
  const g = new THREE.Group(); const lights = []; const extra = [];
  if (VIS[it.k]) { VIS[it.k](it, g); return { g, lights }; }
  const B = mkB();
  B.rng = makeRng((it.seed >>> 0) || 1);
  if (it.k === 'building' && ED.build && ED.build.u === it.u) B._bview = { u: it.u, floor: ED.build.floor, cut: ED.build.walls === 'low', down: ED.build.walls === 'down', noRoof: ED.build.tool !== 'roof' };
  if(it.k==='terrain'){
    const proxy=new THREE.Mesh(new THREE.BoxGeometry(it.w,.1,it.d),new THREE.MeshBasicMaterial({visible:false}));
    g.add(proxy); return {g,lights};
  }
  if(it.k==='water' && it.bank && !B.indoor){
    const proxy=new THREE.Mesh(new THREE.PlaneGeometry(it.w,it.d),new THREE.MeshBasicMaterial({visible:false}));
    proxy.rotation.x=-Math.PI/2; proxy.position.y=it.ford ? -.38 : +it.cliff===2?-1.65:-Math.min(1.25,Math.max(.9,it.bank)*.84);
    g.add(proxy); return {g,lights};
  }
  try { placeItem(B, it, 0, 0, 0); } catch (e) { console.warn('item', it, e); }
  // невидимый коллайдер — в редакторе каркасом, чтобы его было видно и можно было выбрать
  if (it.k === 'road') {
    const pts = (it.pts || []).map((p) => new THREE.Vector3(p[0], 0.12, p[1]));
    if (pts.length > 1) { g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x5ad6ff }))); for (const p of pts) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.08, 8), new THREE.MeshBasicMaterial({ color: 0x5ad6ff })); m.position.copy(p); g.add(m); } }
    const s2 = tagSprite('ДОРОГА · ' + (ROAD_PROFILES[it.profile]?.nm || it.profile), '#9ae6ff'); s2.position.set(pts[0]?.x || 0, 1, pts[0]?.z || 0); g.add(s2);
  }
  if (it.k === 'deck') { const odd = Math.round((it.r || 0) / 90) % 2 !== 0, w = it.w || 8, d = it.d || 4; const wf = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.1, d)), new THREE.LineBasicMaterial({ color: 0x5ad6ff })); wf.position.y = 0.06; g.add(wf); const s2 = tagSprite('НАСТИЛ', '#9ae6ff'); s2.position.y = 0.8; g.add(s2); }
  if (it.k === 'box' && it.hide) { const wf = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(it.w || 1, it.h || 1, it.d || 1)), new THREE.LineBasicMaterial({ color: 0xff9a3a })); wf.position.y = (it.y || 0) + (it.h || 1) / 2; g.add(wf); }
  B.buildPatches();   // заплатки пола: без этого в редакторе их не видно
  B.mergeStatic(B.group);
  const room = realize(B);
  for(const pr of room.traffic || []) {
    const model=buildProp(pr.id,pr.o,pr);
    if(model){ model.position.set(pr.x,pr.y,pr.z); model.rotation.y=pr.rot; B.group.add(model); }
  }
  g.add(B.group);
  for (const l of room.lights) lights.push({ x: l.x, y: l.y, z: l.z, col: l.col, i: l.i, d: l.d });
  if (B.vendor) { const m = capsule(0x5affd0, 1.7, 0.32, 0.55); m.position.set(B.vendor.x, 0, B.vendor.z); m.rotation.y = B.vendor.rot; g.add(m); }
  for (const n of B.npcs) { const m = capsule(0x888888, 1.6, 0.25, 0.35); m.position.set(n.x, 0, n.z); m.rotation.y = n.rot; m.userData.npcSpot = true; g.add(m); }
  if (it.k === 'light') { const b = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), new THREE.MeshBasicMaterial({ color: hex(it.col, 0xfff0d0) })); b.position.y = it.y ?? (B.indoor ? B.H - 0.15 : 3.2); g.add(b); const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(0, b.position.y, 0)]), new THREE.LineBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.4 })); g.add(ln); }
  if (it.k === 'prefab' && it.id === 'escalator') { const s = tagSprite('ЭСКАЛАТОР ' + ((it.o || {}).dir === 'up' ? '↑' : '↓') + ' — в ближайшей стене', '#a0e0ff'); s.position.y = 1.4; g.add(s); const m = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.9, 4), new THREE.MeshBasicMaterial({ color: 0x5ad6ff })); m.position.y = 0.5; g.add(m); }
  if (it.k === 'prop' && it.chest) { const s = tagSprite('ТАЙНИК ' + Math.round(it.chest * 100) + '%', '#ffd060', 0.8); s.position.y = (PROPS[it.id]?.h || 1) + 0.6; g.add(s); }
  if (it.k === 'prop' && it.tag) { const s = tagSprite({ treasure: 'СОКРОВИЩЕ', nest: 'ГНЕЗДО (враг)' }[it.tag] || it.tag, '#ffd060', 0.8); s.position.y = (PROPS[it.id]?.h || 1) + 0.6; g.add(s); }
  return { g, lights, routes:room.traffic };
}

// ================================================================== сцена ↔ документ
const recs = new Map();     // u → { it, key, g, proxy, lights }
let shellKey = '', shellLights = [], proxies = [], lightsDirty = true;
const shapeKey = (it) => { const o = { ...it }; delete o.x; delete o.z; delete o.r; delete o.u; return JSON.stringify(o); };
function placeRec(rec) {
  const it=rec.it, x=it.x||0, z=it.z||0, yaw=(it.r||0)*PI/180;
  const follow=previewHeight && ['prop','terrain','enemy','player'].includes(it.k) && !it.on && !it.low;
  const pose=follow && it.id==='fallen_sugi' ? trunkPose(previewHeight,x,z,yaw,it.s||1) : null;
  rec.g.position.set(x,pose ? pose.y : follow ? previewHeight(x,z) : 0,z);
  rec.g.rotation.set(0,yaw,pose?.tilt||0);
  rec.g.updateMatrixWorld(true);
}
function buildRec(rec) {
  if (rec.g) { itemsRoot.remove(rec.g); disposeGroup(rec.g); }
  const { g, lights, routes } = buildItem(rec.it);
  rec.g = g; rec.lights = lights; rec.key = shapeKey(rec.it);
  // невидимая коробка для выбора мышью
  g.updateMatrixWorld(true);
  const bb = new THREE.Box3();
  g.traverse((o) => { if ((o.isMesh || o.isLine) && !o.userData.npcSpot) { o.geometry.computeBoundingBox?.(); if (o.geometry.boundingBox) bb.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
  if (bb.isEmpty()) bb.set(new THREE.Vector3(-0.3, 0, -0.3), new THREE.Vector3(0.3, 0.6, 0.3));
  const sz = bb.getSize(new THREE.Vector3()).max(new THREE.Vector3(0.25, 0.12, 0.25)), c = bb.getCenter(new THREE.Vector3());
  // у крана рельсы на 200 м — коробку выбора ограничиваем комнатой
  if(rec.it.k==='water'&&rec.it.bank){ sz.x=rec.it.w; sz.z=rec.it.d; }
  else { sz.x = Math.min(sz.x, doc.w + 4); sz.z = Math.min(sz.z, doc.d + 4); }
  const px = new THREE.Mesh(new THREE.BoxGeometry(sz.x, sz.y, sz.z), new THREE.MeshBasicMaterial({ visible: false }));
  px.position.copy(c); px.userData.rec = rec; rec.vol = sz.x * sz.y * sz.z; rec.size = sz; rec.center = c;
  g.add(px); rec.proxy = px;
  routeGuide(g, routes);
  rec.roofs = []; for (const o of g.children) if (o.isGroup) o.traverse((m) => { if (m.userData.roof) rec.roofs.push(m); });
  roofVis(rec);
  itemsRoot.add(g); placeRec(rec);
}
// крыши: в плане и 3D — по кнопке, в прогулке видны всегда, кроме той, под которой стоишь (как в игре)
const _cl = new THREE.Vector3();
// этажи здания видны всегда (в «Стройке» выше текущего их просто не строят), крыши — по кнопке
function roofVis(rec) { for (const m of rec.roofs || []) m.visible = m.userData.roof.kind === 'floor' || ED.walk || ED.roofs || (ED.build && ED.build.u === rec.it.u); }
function walkRoofs() {
  for (const rec of recs.values()) {
    if (!rec.roofs || !rec.roofs.length) continue;
    _cl.set(WK.x, WK.y, WK.z); rec.g.worldToLocal(_cl);
    for (const m of rec.roofs) { const r = m.userData.roof; m.visible = r.stay || !(Math.abs(_cl.x - r.x) < r.w / 2 + 0.3 && Math.abs(_cl.z - r.z) < r.d / 2 + 0.3 && (r.y == null || WK.y - 1.6 < r.y - 0.3)); }
  }
}
function rebuildShell() {
  for (const o of [...shellRoot.children]) { shellRoot.remove(o); disposeGroup(o); }
  const B = mkB();
  for (const it of doc.items) {
    if (it.k === 'deck') { const odd = Math.round((it.r || 0) / 90) % 2 !== 0; B.deck(it.x || 0, it.z || 0, odd ? it.d : it.w, odd ? it.w : it.d); }
    else if (it.k === 'prefab' && PREFABS[it.id]?.deck) { const T = mkB(); try { placeItem(T, it, it.x || 0, it.z || 0, it.r || 0); } catch (e) { } for (const d of T.decks || []) B.deck(d.x, d.z, d.w, d.d); }
    else if(it.k==='terrain') placeItem(B,it,it.x||0,it.z||0,it.r||0);
    else if (it.k==='water' && it.bank && !B.channel && !B.indoor) {
      placeItem(B,it,it.x||0,it.z||0,it.r||0);
      // Вода и берега строятся вместе, включая часть за границей карты.
    }
    else if (it.k === 'road') placeItem(B, it, it.x || 0, it.z || 0, it.r || 0);
    else if (it.k === 'prefab' && it.id === 'escalator') placeItem(B, it, it.x || 0, it.z || 0, it.r || 0);   // проём и шахта — часть стены
  }
  if (B.roads) buildRoads(B);
  B.finish(); const room = realize(B);
  previewFalls=room.updateFalls;
  previewHeight=room.heightAt;
  if(B.channel)riverGuide(B.group,B.channel,ROUTE_LAYER);
  shellRoot.add(B.group); shellLights = room.lights.map((l) => ({ x: l.x, y: l.y, z: l.z, col: l.col, i: l.i, d: l.d }));
  const z = ZONES[doc.zone], indoor = B.indoor;
  sun.color.set(z.sun || 0xffffff); sun.intensity = (indoor ? 0 : z.sunI) * 2.2;
  hemi.color.set(z.amb); hemi.groundColor.set(0x1a1814); hemi.intensity = (indoor ? (z.outdoor ? 0.55 : z.ambI) : z.ambI) * 1.4 * (ED.fog ? 1 : 1.15);
  R.setClearColor(indoor && !z.outdoor ? 0x000000 : (z.sky || z.fog));
  // туман как в игре: таблица зоны или своя дальность комнаты
  const mc = MIST[doc.zone] || MIST.town, zdark = indoor && !mc.dark;
  let ff = zdark ? 24 : mc.far, fn = zdark ? 7 : mc.near; if (doc.fog > 0) { fn = doc.fog * fn / ff; ff = doc.fog; }
  scene.fog.color.set(zdark ? 0x16171a : mc.col ?? z.fog); scene.fog.near = ED.fog ? fn : 300; scene.fog.far = ED.fog ? ff : 900;
  applySky(B, doc.zone);
  buildOverlay();
}
function syncScene() {
  const sk = JSON.stringify({ ...doc, items: null, relief:doc.items.filter(it=>it.k==='terrain'), river:doc.items.find(it=>it.k==='water'&&it.bank), decks: doc.items.filter((it) => it.k === 'deck' || (it.k === 'prefab' && PREFABS[it.id]?.deck)).map((it) => [it.x, it.z, it.r, it.w, it.d, it.o]), roads: doc.items.filter((it) => it.k === 'road').map((it) => [it.x, it.z, it.r, it.pts, it.profile, it.lanes, it.side, it.lamps, it.cross, it.lights, it.park, it.bins, it.block]),
    esc: doc.items.filter((it) => it.k === 'prefab' && it.id === 'escalator').map((it) => [it.x, it.z, it.o]) });
  const full = sk !== shellKey;
  if (full) { shellKey = sk; rebuildShell(); }
  const seen = new Set();
  for (const it of doc.items) {
    seen.add(it.u);
    let rec = recs.get(it.u);
    if (!rec) { rec = { it }; recs.set(it.u, rec); buildRec(rec); continue; }
    rec.it = it;
    if (full || rec.key !== shapeKey(it)) buildRec(rec); else placeRec(rec);
  }
  for (const [u, rec] of recs) if (!seen.has(u)) { itemsRoot.remove(rec.g); disposeGroup(rec.g); recs.delete(u); ED.sel.delete(u); }
  proxies = [...recs.values()].map((r) => r.proxy);
  lightsDirty = true;
  drawSel();
  status();
}
function updateLights() {
  lightsDirty = false;
  const all = shellLights.slice(); const v = new THREE.Vector3();
  for (const rec of recs.values()) for (const l of rec.lights) { v.set(l.x, l.y, l.z).applyMatrix4(rec.g.matrixWorld); all.push({ x: v.x, y: v.y, z: v.z, col: l.col, i: l.i, d: l.d }); }
  all.sort((a, b) => Math.hypot(a.x - V.tx, a.z - V.tz) - Math.hypot(b.x - V.tx, b.z - V.tz));
  pool.forEach((p, i) => { const l = all[i]; if (!l) { p.intensity = 0; return; } p.position.set(l.x, l.y, l.z); p.color.set(l.col); p.distance = l.d * 1.25; p.intensity = l.i * 5.5; });
  $('stHint').dataset.lights = all.length;
}
// изменение документа: снимок для отмены → правка → пересборка
function snap() { const s = JSON.stringify(doc); if (undo[undo.length - 1] !== s) { undo.push(s); if (undo.length > 150) undo.shift(); } redo.length = 0; }
function changed(panel = true) { syncScene(); if (panel) renderRight(); lsSet('ed_room', { cur, doc }); }
function edit(fn, panel = true) { snap(); fn(); if (ED.build) bPruneOps(bItem()?.b); changed(panel); }
function doUndo() { if (!undo.length) return; redo.push(JSON.stringify(doc)); doc = JSON.parse(undo.pop()); changed(); toast('Отменено'); }
function doRedo() { if (!redo.length) return; undo.push(JSON.stringify(doc)); doc = JSON.parse(redo.pop()); changed(); toast('Повторено'); }
function setDoc(d, c) { doc = tagItems(d); cur = c; ED.sel.clear(); auditMarks = []; undo.length = 0; redo.length = 0; shellKey = ''; for (const rec of recs.values()) { itemsRoot.remove(rec.g); disposeGroup(rec.g); } recs.clear(); changed(); fitView(); }

// ================================================================== подложка: сетка, границы, двери, проходы, выделение
const LM = (c, o) => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false });
function buildOverlay() {
  for (const o of [...overRoot.children]) { overRoot.remove(o); o.geometry?.dispose(); }
  const hw = doc.w / 2, hd = doc.d / 2, y = 0.045;
  if (ED.grid) for (const [step, op] of [[0.5, 0.07], [1, 0.12], [5, 0.3]]) {
    const pts = [];
    for (let x = -hw; x <= hw + 1e-6; x += step) pts.push(new THREE.Vector3(x, y, -hd), new THREE.Vector3(x, y, hd));
    for (let z = -hd; z <= hd + 1e-6; z += step) pts.push(new THREE.Vector3(-hw, y, z), new THREE.Vector3(hw, y, z));
    overRoot.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), LM(0xffffff, op)));
  }
  const b = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd], [-hw, -hd]].map(([x, z]) => new THREE.Vector3(x, y + 0.01, z));
  overRoot.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(b), LM(0xffc860, 0.9)));
  // двери: зелёные — разрешены, в игре откроются только нужные этажу
  for (let s = 0; s < 4; s++) {
    if (!doc.doors[s]) continue;
    const D = doorOf(s), x = D.x, z = D.z, on = ED.door === s;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s % 2 ? 1.2 : D.w, s % 2 ? D.w : 1.2), new THREE.MeshBasicMaterial({ color: on ? 0xffd040 : 0x5aff8a, transparent: true, opacity: on ? 0.7 : 0.45, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -PI / 2; m.position.set(x, y + D.y + 0.02, z); overRoot.add(m);
    const sp = tagSprite('ДВЕРЬ ' + 'СВЮЗ'[s] + (D.w !== 2.4 ? ' · ' + D.w + ' м' : '') + (D.y > 0 ? ' · на ' + D.y + ' м' : ''), on ? '#ffe080' : '#a0ffc0', 0.8); sp.position.set(x - DIRS[s][0] * 1.4, D.y + 0.8, z - DIRS[s][1] * 1.4); overRoot.add(sp);
    if (ED.gates) {
      const P = doorAt(docR(), s, -0.2), Hr = doc.H || ZONES[doc.zone].ceilH || 3.2, H = doc.indoor ? Math.min(P.h, Hr - P.y) : Math.max(3, P.h);
      const gm = gateMesh(gateStyle(P, doc.indoor, false), P.w, H), ry = s % 2 ? PI / 2 : 0;
      gm.obj.rotation.y = ry; gm.obj.position.y = P.y; overRoot.add(gm.obj);
      gateAnim({ obj: gm.obj, anim: gm.anim, H, W: P.w, indoor: doc.indoor, t: 0, x: P.x, z: P.z, y0: P.y, ry }, 0);
      gm.obj.position.x = P.x; gm.obj.position.z = P.z;
    }
  }
  if (ED.lanes) {
    const lm = new THREE.MeshBasicMaterial({ color: 0x5aff8a, transparent: true, opacity: 0.14, depthWrite: false });
    for (let s = 0; s < 4; s++) {
      if (!doc.doors[s]) continue; const L = s % 2 ? hw : hd, o = doorOf(s).off;
      const R = [s === 0 ? [o, -L / 2, 2.4, L] : s === 2 ? [o, L / 2, 2.4, L] : s === 1 ? [L / 2, o, L, 2.4] : [-L / 2, o, L, 2.4]];
      if (Math.abs(o) > 0.01) R.push(s % 2 ? [0, o / 2, 2.4, Math.abs(o) + 2.4] : [o / 2, 0, Math.abs(o) + 2.4, 2.4]);   // от сдвинутой двери — к центру
      for (const [x, z, w, d] of R) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lm); m.rotation.x = -PI / 2; m.position.set(x, y + 0.03, z); overRoot.add(m); }
    }
  }
  for (const a of auditMarks) overRoot.add(a);
}
let selLines = [];
function drawSel() {
  for (const l of selLines) { l.parent?.remove(l); l.geometry.dispose(); } selLines = [];
  for (const u of ED.sel) {
    const rec = recs.get(u); if (!rec) continue;
    const s = rec.size, c = rec.center;
    const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(s.x + 0.08, s.y + 0.08, s.z + 0.08)), new THREE.LineBasicMaterial({ color: 0xffd060, depthTest: false, transparent: true }));
    box.position.copy(c); box.renderOrder = 6; rec.g.add(box); selLines.push(box);
  }
  status();
}

// ================================================================== палитра
const ITEM_DEF = {
  enemy: () => ({ k: 'enemy', type: '', pose: 'Idle', elite: false, wave: 0 }),
  boss: () => ({ k: 'boss', id: '' }), player: () => ({ k: 'player' }), vendor: (kind = 'shop') => ({ k: 'vendor', kind }),
  exit: (kind) => ({ k: 'exit', kind }),
  light: () => ({ k: 'light', col: '#fff0d0', i: 1.6, d: 10, flicker: false, fixture: '' }),
  label: () => ({ k: 'label', text: 'ВЫВЕСКА', y: 2.2, pw: 2, ph: 0.4, fg: '#e8e0c0', bg: '#1a2a3a' }),
  box: () => ({ k: 'box', w: 1, h: 1, d: 1, y: 0, tex: 'concrete', col: '#ffffff', solid: true }),
  wall: () => ({ k: 'wall', len: 4, h: 0, t: 0.2, tex: '', col: '#ffffff', gaps: [] }),
  patch: (tex = 'dirt', y = LAYER.path) => ({ k: 'patch', tex, y, w: 2, d: 2 }),
  patron: (act = 'dance') => ({ k: 'patron', model: '', act, seat: 0.45 }), crowd: () => ({ k: 'crowd', w: 6, d: 6, n: 6, act: 'dance' }), barman: () => ({ k: 'barman' }),
  lootzone: () => ({ k: 'lootzone', w: 1.2, d: 0.8, n0: 1, n1: 2, tag: 'any', chance: 1 }),
  water: () => ({ k: 'water', w: 4, d: 4, block: false }), nogo: () => ({ k: 'nogo', w: 4, d: 4 }), cutzone: () => ({ k: 'cutzone', w: 3, d: 3, cut: '' }), exitzone: () => ({ k: 'exitzone', w: 2.5, d: 2, y: 0, act: 'zone', to: '', when: 'boss', label: '', mark: true }), radio: () => ({ k: 'radio', y: 1, vol: 1, ref: 4, rev: 0.6, tone: 'radio', key: '' }), blocker: () => ({ k: 'blocker', w: 3, d: 0.5, h: 3 }), deck: () => ({ k: 'deck', w: 8, d: 4 }),
};
function palEntries() {
  const P = ED.pal, out = [];
  if (P === 'props') {
    const used = new Set();
    for (const [g, ids] of PROP_GROUPS) { out.push({ grp: g }); for (const id of ids) if (PROPS[id]) { used.add(id); out.push({ key: 'p:' + id, nm: PROP_NM[id] || id, sub: id, thumb: true, make: () => ({ k: 'prop', id }) }); } }
    const rest = Object.keys(PROPS).filter((id) => !used.has(id) && !PROPS[id].lootOnly);
    if (rest.length) { out.push({ grp: 'Прочее' }); for (const id of rest) out.push({ key: 'p:' + id, nm: PROP_NM[id] || id, sub: id, thumb: true, make: () => ({ k: 'prop', id }) }); }
  } else if (P === 'prefabs') {
    const mine = userPrefabs();
    out.push({ grp: 'Дороги — рисовать' });
    for (const [k, p] of Object.entries(ROAD_PROFILES)) out.push({ key: 'r:' + k, nm: p.nm, sub: 'щёлкайте точки · Enter — готово', ic: '═', tool: 'road', make: () => ({ k: 'road', profile: k, pts: [] }) });
    out.push({ grp: 'Свои модели и вывески' });
    out.push({ key: 'act:model', nm: 'Загрузить 3D-модель…', sub: 'GLB, GLTF, OBJ', ic: '⇪', act: () => openModelImport() });
    out.push({ key: 'act:token', nm: 'Картинка → вывеска…', sub: 'PNG с прозрачностью — объёмный жетон', ic: '▣', act: () => openTokenImport() });
    // свои модели; с полем group — отдельной группой (например, «Неоновые вывески»)
    const um = userModels(), umE = (t) => ({ key: 'm:' + t.name, nm: t.title || t.name, sub: `${t.src === 'token' ? 'вывеска' : 'модель'} · ${(t.size || []).slice(0, 2).map((v) => (+v).toFixed(1)).join('×')} м`, thumb: true, make: () => ({ k: 'model', id: t.name, solid: t.solid !== false }) });
    for (const t of um) if (!t.group) out.push(umE(t));
    for (const g of [...new Set(um.map((t) => t.group).filter(Boolean))]) { out.push({ grp: g }); for (const t of um) if (t.group === g) out.push(umE(t)); }
    out.push({ grp: 'Мои префабы' });
    if (!mine.length) out.push({ key: 'u:-', nm: 'Пока нет своих', sub: 'выделите предметы → «Сохранить как префаб»', ic: '·', make: null });
    for (const t of mine) out.push({ key: 'u:' + t.name, nm: t.title || t.name, sub: `свой · ${(t.items || []).length} частей`, thumb: true, make: () => ({ k: 'uprefab', id: t.name }) });
    let last = null;
    for (const p of Object.values(PREFABS).sort((a, b) => a.g.localeCompare(b.g))) {
      if (p.g !== last) { out.push({ grp: p.g }); last = p.g; }
      out.push({ key: 'f:' + p.id, nm: p.nm, sub: p.opts.length ? 'настраивается' : '', thumb: true, make: () => ({ k: 'prefab', id: p.id, o: Object.fromEntries(p.opts.map((o) => [o.key, o.def])) }) });
    }
  } else if (P === 'logic') {
    if (doc.zone === HUB_ZONE) {
      out.push({grp:'Стрельбище'});
      out.push({key:'l:range',nm:'Зона стрельбища',ic:'◎',tool:'rect',make:()=>({k:'range',w:6,d:12,h:3})});
      for(const id of ['range_target','range_button','can','bottle'])out.push({key:'l:'+id,nm:PROP_NM[id],ic:'◉',make:()=>({k:'prop',id})});
      out.push({ grp: 'Убежище: поезда' });
      out.push({ key: 'l:line_raid', nm: 'Поезд в рейд', sub: 'встаёт у этой точки; рельсы — префаб «Путь метро»', ic: '═', make: () => ({ k: 'hubline', role: 'raid', len: 130 }) });
      out.push({ key: 'l:line_far', nm: 'Поезд вдалеке', sub: 'проходит сам, для атмосферы', ic: '≈', make: () => ({ k: 'hubline', role: 'far', len: 130 }) });
      out.push({ key: 'l:line_parked', nm: 'Стоящий вагон', sub: 'тот же вагон, что в составах', ic: '▭', make: () => ({ k: 'hubline', role: 'parked', len: 12 }) });
      out.push({ grp: 'Убежище: станции модулей' });
      for (const M of MODULES) out.push({ key: 'l:st_' + M.id, nm: M.nm, sub: 'станция: подойти и нажать E', ic: '⌂', make: () => ({ k: 'station', id: M.id }) });
      out.push({ grp: 'Убежище: жильцы' });
      out.push({ grp: 'Убежище: звук' });
      out.push({ key: 'l:radio_hub', nm: 'Радио', sub: 'источник музыки депо: играет отсюда, с эхом', ic: '♫', make: ITEM_DEF.radio });
      out.push({ grp: 'Убежище: жильцы' });
      for (const [id, st] of HUB_NPC) out.push({ key: 'l:npc_' + id, nm: RESIDENTS[id], sub: st ? 'где стоит; у станции «' + (MOD[st]?.nm || st) + '»' : 'спутница: где стоит и откуда гуляет', ic: '☺', make: () => ({ k: 'resident', id }) });
    }
    out.push({ grp: 'Враги и босс' });
    out.push({ key: 'l:enemy', nm: 'Враг', sub: 'тип, поза, волна, элита', ic: '☠', make: ITEM_DEF.enemy });
    out.push({ key: 'l:enemy_e', nm: 'Элитный враг', sub: 'чемпион', ic: '★', make: () => ({ ...ITEM_DEF.enemy(), elite: true }) });
    out.push({ key: 'l:boss', nm: 'Босс', sub: 'место и кто именно', ic: '♛', make: ITEM_DEF.boss });
    out.push({ key: 'l:blocker', nm: 'Блокатор пути', sub: 'невидимая стенка: не пройти ни героине, ни врагам', ic: '▯', tool: 'rect', make: ITEM_DEF.blocker });
    out.push({ key: 'l:nogo', nm: 'Запретная зона', sub: 'враги здесь не появляются', ic: '⛔', tool: 'rect', make: ITEM_DEF.nogo });
    out.push({ key: 'l:deck', nm: 'Настил', sub: 'пол эстакады или моста; за краем — нижний уровень', ic: '▭', tool: 'rect', make: ITEM_DEF.deck });
    out.push({ key: 'l:cutzone', nm: 'Триггер катсцены', sub: 'Санко заходит — играет катсцена', ic: '🎬', tool: 'rect', make: ITEM_DEF.cutzone });
    out.push({ grp: 'Игрок и выходы' });
    out.push({ key: 'l:player', nm: 'Старт игрока', sub: 'для стартовой комнаты', ic: '◉', make: ITEM_DEF.player });
    out.push({ key: 'l:exitzone', nm: 'Зона выхода', sub: 'встала, E: эвакуация, другая зона или назад', ic: '▣', tool: 'rect', make: ITEM_DEF.exitzone });
    out.push({ key: 'l:exitzone_evac', nm: 'Зона эвакуации', sub: 'выход из рейда', ic: '⇪', tool: 'rect', make: () => ({ ...ITEM_DEF.exitzone(), act: 'evac' }) });
    out.push({ key: 'l:exitzone_back', nm: 'Зона «назад»', sub: 'в зону, откуда пришла', ic: '↩', tool: 'rect', make: () => ({ ...ITEM_DEF.exitzone(), act: 'back' }) });
    out.push({ key: 'l:exit_evac', nm: 'Место эвакуации', sub: 'где игра сама поставит зону эвакуации у босса', ic: '⇪', make: () => ITEM_DEF.exit('evac') });
    out.push({ key: 'l:exit_next', nm: 'Место перехода', sub: 'где игра сама поставит зону первой дороги', ic: '➜', make: () => ITEM_DEF.exit('next') });
    out.push({ key: 'l:exit_alt', nm: 'Место запасного перехода', sub: 'где игра сама поставит зону второй дороги', ic: '↪', make: () => ITEM_DEF.exit('alt') });
    out.push({ grp: 'Торговля и свет' });
    out.push({ key: 'l:vendor', nm: 'Продавец', sub: 'андроид за прилавком', ic: '$', make: () => ITEM_DEF.vendor('shop') });
    out.push({ key: 'l:vendor_w', nm: 'Продавец оружия', sub: '', ic: '⚔', make: () => ITEM_DEF.vendor('wshop') });
    out.push({ key: 'l:barman', nm: 'Бармен', sub: 'клуб: продаёт свежие напитки', ic: '🍸', make: ITEM_DEF.barman });
    out.push({ grp: 'Посетители' });
    out.push({ key: 'l:patron', nm: 'Посетитель', sub: 'кто и чем занят: танцует, болтает, сидит, пьёт у стойки', ic: '☺', make: () => ITEM_DEF.patron('dance') });
    out.push({ key: 'l:crowd', nm: 'Толпа', sub: 'сколько человек в прямоугольнике', ic: '⁂', tool: 'rect', make: ITEM_DEF.crowd });
    out.push({ grp: 'Лут' });
    out.push({ key: 'l:lootzone', nm: 'Зона лута', sub: 'вещи на полу или на столе внутри прямоугольника', ic: '▣', tool: 'rect', make: ITEM_DEF.lootzone });
    out.push({ key: 'l:light', nm: 'Лампа', sub: 'точечный свет, до 8 в кадре', ic: '✺', make: ITEM_DEF.light });
    out.push({ key: 'l:radio', nm: 'Радио', sub: 'источник музыки: играет отсюда, с эхом зоны', ic: '♫', make: ITEM_DEF.radio });
    out.push({ key: 'l:label', nm: 'Надпись', sub: 'вывеска, табличка', ic: 'А', make: ITEM_DEF.label });
  } else {
    out.push({ grp: 'Здания (конструктор)' });
    out.push({ key: 'act:bld', nm: 'Новое здание…', sub: 'комнаты рамкой, двери, окна, этажи, крыша', ic: '⌂', act: () => newBuildingHere() });
    out.push({ grp: 'Стены и объёмы' });
    out.push({ key: 'b:wall', nm: 'Стена с проёмами', sub: 'два клика, дальше цепочкой', ic: '▭', tool: 'wall', make: ITEM_DEF.wall });
    out.push({ key: 'b:box', nm: 'Блок', sub: 'платформа, тумба, колонна', ic: '■', make: ITEM_DEF.box });
    out.push({ grp: 'Пол (протянуть рамку)' });
    for (const [tex, y, nm] of [['dirt', LAYER.path, 'Тропа, земля'], ['asphalt', LAYER.path, 'Асфальт'], ['concrete', LAYER.path, 'Бетон'], ['sand', LAYER.path, 'Песок'], ['grass', LAYER.path, 'Трава'], ['mud', LAYER.rut, 'Грязь, колея'], ['wood', LAYER.path, 'Настил'], ['tiles_floor', LAYER.path, 'Плитка'], ['carpet_red', LAYER.decal, 'Ковёр, коврик'], ['white', LAYER.line, 'Разметка'], ['road', LAYER.path, 'Дорога']])
      out.push({ key: 'b:patch_' + tex, nm: nm, sub: TEX_NM[tex] || tex, tex, tool: 'rect', make: () => ITEM_DEF.patch(tex, y) });
    if(!doc.indoor)out.push({grp:'Рельеф'},
      {key:'b:basin',nm:'Котлован',ic:'▽',tool:'rect',make:()=>({k:'terrain',rise:-2,rim:4})},
      {key:'b:hill',nm:'Возвышенность',ic:'△',tool:'rect',make:()=>({k:'terrain',rise:2,rim:4})},
      {key:'b:trail',nm:'Лесная тропа',ic:'∿',tool:'rect',make:()=>({k:'terrain',trail:true})});
    out.push({ grp: 'Вода' });
    if(doc.zone==='forest')out.push({key:'b:river',nm:'Река с берегами',ic:'≈',tool:'rect',make:()=>({...ITEM_DEF.water(),bank:2.25,bend:2.5})});
    out.push({ key: 'b:water', nm: 'Вода (лужа, речка)', sub: 'можно сделать непроходимой', ic: '≈', tool: 'rect', make: ITEM_DEF.water });
  }
  const q = ED.search.trim().toLowerCase();
  if (!q) return out;
  return out.filter((e) => !e.grp && ((e.nm || '').toLowerCase().includes(q) || (e.sub || '').toLowerCase().includes(q)));
}
const shut = new Set(lsGet('ed_shut') || []);
function renderPal() {
  const el = $('pal'); el.innerHTML = '';
  if (ED.view === 'floor') { renderFloorPal(el); return; }
  let grp = null;
  for (const e of palEntries()) {
    if (e.grp) { grp = e.grp; const g = h('div', { cls: 'grp' + (shut.has(grp) ? ' shut' : '') }, e.grp); const name = grp; g.onclick = () => { shut.has(name) ? shut.delete(name) : shut.add(name); lsSet('ed_shut', [...shut]); renderPal(); }; el.append(g); continue; }
    if (grp && shut.has(grp) && !ED.search) continue;
    const ic = e.thumb ? h('img', { alt: '' }) : h('span', { cls: 'ic' }, e.ic || '');
    if (e.tex) { ic.style.background = '#333'; ic.textContent = ''; ic.style.backgroundImage = `url(${texThumb(e.tex)})`; ic.style.backgroundSize = 'cover'; }
    if (e.thumb) thumbFor(e, ic);
    const row = h('div', { cls: 'ent' + (ED.tool && ED.tool.key === e.key ? ' on' : ''), title: e.sub || '' }, ic, h('div', {}, e.nm, e.sub ? h('small', {}, e.sub) : null));
    row.onclick = () => { if (e.act) { e.act(); return; } if (!e.make) return; setTool(ED.tool && ED.tool.key === e.key ? null : e); };
    el.append(row);
  }
}
// миниатюры: отдельный маленький рендер, очередь по кадрам
const TH = { r: null, scene: null, cam: null, cache: new Map(), queue: [] };
function thumbFor(e, img) {
  if (TH.cache.has(e.key)) { img.src = TH.cache.get(e.key); return; }
  TH.queue.push([e, img]);
}
// Длинные и высокие декорации: вписываем сам силуэт, а не диагональ габарита.
function fittedThumb(g, c, s, view) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, .01, 4 * s);
  cam.position.fromArray(view).multiplyScalar(s).add(c); cam.lookAt(c); cam.updateMatrixWorld();
  const bounds = new THREE.Box3(), v = new THREE.Vector3(), mv = new THREE.Matrix4();
  g.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const p = o.geometry.attributes.position;
    mv.multiplyMatrices(cam.matrixWorldInverse, o.matrixWorld);
    for (let i = 0; i < p.count; i++) bounds.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(mv));
  });
  const size = bounds.getSize(v), r = Math.max(size.x, size.y) * .56;
  bounds.getCenter(v);
  cam.left = v.x - r; cam.right = v.x + r; cam.top = v.y + r; cam.bottom = v.y - r;
  cam.updateProjectionMatrix();
  return cam;
}
function thumbTick() {
  requestAnimationFrame(thumbTick);
  if (!TH.queue.length || !doc) return;
  if (!TH.r) {
    TH.r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true }); TH.r.setSize(80, 80); TH.r.outputColorSpace = THREE.SRGBColorSpace;
    TH.scene = new THREE.Scene(); TH.scene.add(new THREE.HemisphereLight(0xfff4e8, 0x30302a, 2.6)); const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(3, 6, 4); TH.scene.add(d);
    TH.cam = new THREE.PerspectiveCamera(35, 1, 0.05, 500);
  }
  for (let n = 0; n < 3 && TH.queue.length; n++) {
    const [e, img] = TH.queue.shift();
    if (TH.cache.has(e.key)) { img.src = TH.cache.get(e.key); continue; }
    // своя модель: ждём, пока догрузятся её текстуры, иначе миниатюра выйдет белой
    if (e.key.startsWith('m:')) { const Md = userModel(e.key.slice(2)); if (Md && !modelReady(Md)) { TH.queue.push([e, img]); break; } }
    let g; try { g = buildItem({ ...e.make(), seed: 7 }).g; } catch (err) { g = new THREE.Group(); }
    g.traverse((o) => { if (o.userData.roof) o.visible = true; if (o.isSprite || o.userData.npcSpot) o.visible = false; });
    TH.scene.add(g); g.updateMatrixWorld(true);
    const bb = new THREE.Box3(); g.traverse((o) => { if (o.isMesh && o.visible && o.geometry) { o.geometry.computeBoundingBox(); bb.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
    if (bb.isEmpty()) bb.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5));
    const c = bb.getCenter(new THREE.Vector3()), s = Math.max(0.3, bb.getSize(new THREE.Vector3()).length());
    if (e.key.startsWith('f:crane')) { c.set(0, 5, 0); }
    // вывеска-жетон — спереди, чтобы читалась
    const Mt = e.key.startsWith('m:') ? userModel(e.key.slice(2)) : null, front = Mt && Mt.src === 'token' && !(Mt.token && Mt.token.flat);
    if (front) TH.cam.position.set(c.x + s * 0.12, c.y + s * 0.08, c.z + s * 1.25); else TH.cam.position.set(c.x + s * 0.9, c.y + s * 0.75, c.z + s * 1.1);
    TH.cam.lookAt(c); TH.cam.far = s * 6; TH.cam.updateProjectionMatrix();
    const view = e.key.startsWith('p:') && PROPS[e.key.slice(2)]?.thumbView;
    TH.r.render(TH.scene, view ? fittedThumb(g, c, s, view) : TH.cam);
    const url = TH.r.domElement.toDataURL('image/png'); TH.cache.set(e.key, url); img.src = url;
    TH.scene.remove(g); disposeGroup(g);
  }
}
const texCache = new Map();
function texThumb(key) {
  if (texCache.has(key)) return texCache.get(key);
  const m = mat(key, 0xffffff), img = m.map && m.map.image; let url = '';
  try { if (img) { if (img.toDataURL) url = img.toDataURL(); else { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.putImageData(new ImageData(new Uint8ClampedArray(img.data.buffer.slice(0)), img.width, img.height), 0, 0); url = c.toDataURL(); } } } catch (e) { }
  texCache.set(key, url); return url;
}

// ================================================================== инструменты
let ghost = null;
function setTool(e) {
  ED.tool = e; ED.ghostR = 0; wallStart = null; rectStart = null; roadCancel(); clearGhost();
  if (e && (e.tool || 'place') === 'place') makeGhost();
  renderPal(); status();
}
function clearGhost() { for (const o of [...ghostRoot.children]) { ghostRoot.remove(o); disposeGroup(o); } ghost = null; }
function makeGhost() {
  clearGhost();
  const it = { ...ED.tool.make(), seed: 7 };
  const { g, routes } = buildItem(it); ghost = { g, it }; ghostRoot.add(g);
  g.traverse((o) => { if (o.userData.roof) o.visible = false; });
  const bb = new THREE.Box3().setFromObject(g); if (!bb.isEmpty()) { ghost.bb = bb.clone(); const b = new THREE.Box3Helper(bb, 0x5affd0); g.add(b); }
  routeGuide(g, routes);
  g.visible = false;
}
// куда встанет ставимое: предмет и вывеска — по поверхности под курсором (стена, стол, пол), остальное — на пол по сетке
function placeSpot(p, e) {
  const mk = ED.tool.make(), s = e && e.altKey ? 0.1 : 0.5, pm = mk.k === 'prop' || mk.k === 'model';
  if (e && pm && stickOn(mk)) { const S = surfSpot(e, mk); if (S) return { ...S, r: S.r ?? ED.ghostR }; }
  // «на пол»: по сетке; настенное — на свою обычную высоту
  const hy = pm && wallish(mk) && mk.k === 'prop' ? PROPS[mk.id].hang || 0 : 0;
  return { x: r2(snapTo(p.x, s)), z: r2(snapTo(p.z, s)), y: hy, r: ED.ghostR, mode: '' };
}
function ghostAt(p, e) {
  if (!ghost) return;
  const S = placeSpot(p, e); ghost.spot = S;
  const mk=ED.tool.make();
  if(previewHeight && ['prop','enemy','player'].includes(mk.k) && !S.mode)S.y+=previewHeight(S.x,S.z);
  ghost.g.position.set(S.x, S.y, S.z); ghost.g.rotation.y = S.r * PI / 180; ghost.g.visible = true;
  const bb = ghost.bb; spotTag(ghostRoot, ghost, S.mode, S.x, S.y + (bb ? bb.max.y : 1) + 0.45, S.z);
}
function placeAt(p, e) {
  const S = placeSpot(p, e);
  const it = { ...ED.tool.make(), x: S.x, z: S.z, r: S.r, seed: newSeed(), u: 'i' + (uidN++) };
  if(previewHeight && it.k==='prop' && S.mode==='top') S.y-=previewHeight(S.x,S.z);
  if (S.y) it.y = S.y;
  edit(() => { doc.items.push(it); ED.sel = new Set([it.u]); });
}
// рамки: пол, вода, запретная зона
let rectStart = null, rectMesh = null;
// высота поверхности под точкой для зоны лута: луч сверху вниз мимо крыш, ламп, зон и мелочей —
// столешница, полка, настил; ровного нет — пол (0). При размещении Ctrl — всегда пол.
const RECT_TOP = new Set(['prop', 'model', 'uprefab', 'prefab', 'box', 'mesh', 'deck', 'building']);
function rectTopY(x, z) {
  const Hr = doc.indoor ? Math.max(1.5, (doc.H || (ZONES[doc.zone] || {}).ceilH || 3.2) - 0.05) : 8;
  const gmap = new Map(); for (const rec of recs.values()) gmap.set(rec.g, rec);
  _pr.set(new THREE.Vector3(x, Hr, z), new THREE.Vector3(0, -1, 0)); _pr.far = Hr + 2;
  _pr.camera = cam();   // иначе Three падает на спрайтах-выносках, попавших в луч
  const hs = _pr.intersectObjects([shellRoot, itemsRoot], true), seen = new Set(), tops = [];
  for (const h of hs) {
    const o = h.object;
    if (seen.has(o) || !o.isMesh || o.userData.rec || o.userData.npcSpot || !h.face) continue;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m || m.visible === false || (m.transparent && m.opacity < 0.2) || !effVis(o)) continue;
    let rec = null; for (let q = o; q && !rec; q = q.parent) rec = gmap.get(q) || null;
    if ((rec && (!RECT_TOP.has(rec.it.k) || rec.it.k === 'road')) || o.userData.roof) continue;   // метки, лампы, крыши
    seen.add(o);
    const fn = h.face.normal.clone().transformDirection(o.matrixWorld);
    if (fn.y > 0.5) tops.push({ y: h.point.y, rec });
  }
  // у префаба-дома сверху крыша и потолок: если у того же префаба есть поверхность на 2 м ниже — это потолок
  const roofed = (rec) => !!rec && (rec.it.k === 'prefab' || rec.it.k === 'uprefab');
  const good = tops.filter((H) => !roofed(H.rec) || !tops.some((Q) => Q.rec === H.rec && Q.y < H.y - 2));
  if (!good.length) return 0;
  const y = good.reduce((a, b) => (b.y > a ? b.y : a), -1e9);
  return y > 0.1 ? r2(y) : 0;
}
// высота зоны лута при размещении: поверхность под центром прямоугольника, Ctrl — на пол
const rectY = (x, z, e) => (ED.tool && ED.tool.make().k === 'lootzone' && !(e && e.ctrlKey)) ? rectTopY(x, z) : 0;
function rectPreview(a, b, e) {
  if (rectMesh) { ghostRoot.remove(rectMesh); rectMesh.geometry.dispose(); }
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), z0 = Math.min(a.z, b.z), z1 = Math.max(a.z, b.z);
  rectMesh = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(0.5, x1 - x0), Math.max(0.5, z1 - z0)), new THREE.MeshBasicMaterial({ color: 0x5affd0, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }));
  rectMesh.rotation.x = -PI / 2; rectMesh.position.set((x0 + x1) / 2, rectY((x0 + x1) / 2, (z0 + z1) / 2, e) + 0.08, (z0 + z1) / 2); ghostRoot.add(rectMesh);
}
function rectCommit(a, b, e) {
  if (rectMesh) { ghostRoot.remove(rectMesh); rectMesh.geometry.dispose(); rectMesh = null; }
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), z0 = Math.min(a.z, b.z), z1 = Math.max(a.z, b.z);
  const w = Math.max(0.5, r2(x1 - x0)), d = Math.max(0.5, r2(z1 - z0));
  const it = { ...ED.tool.make(), x: r2((x0 + x1) / 2), z: r2((z0 + z1) / 2), r: 0, w, d, seed: newSeed(), u: 'i' + (uidN++) };
  const y = rectY(it.x, it.z, e); if (y > 0.01) it.y = y;
  edit(() => { doc.items.push(it); ED.sel = new Set([it.u]); });
}
// стена: два клика, дальше от конца — следующая
let wallStart = null, wallMesh = null;
function wallEnd(a, p) { const dx = p.x - a.x, dz = p.z - a.z; return Math.abs(dx) >= Math.abs(dz) ? { x: p.x, z: a.z } : { x: a.x, z: p.z }; }
function wallPreview(a, p) {
  if (wallMesh) { ghostRoot.remove(wallMesh); wallMesh.geometry.dispose(); }
  const b = wallEnd(a, p), L = Math.hypot(b.x - a.x, b.z - a.z); if (L < 0.25) return;
  const H = doc.indoor ? (doc.H || 3) : 2.6;
  wallMesh = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(b.x - a.x) || 0.2, H, Math.abs(b.z - a.z) || 0.2), new THREE.MeshBasicMaterial({ color: 0x5affd0, transparent: true, opacity: 0.35 }));
  wallMesh.position.set((a.x + b.x) / 2, H / 2, (a.z + b.z) / 2); ghostRoot.add(wallMesh);
}
function wallCommit(a, p) {
  const b = wallEnd(a, p), L = r2(Math.hypot(b.x - a.x, b.z - a.z)); if (L < 0.5) return a;
  const it = { ...ITEM_DEF.wall(), len: L, x: r2((a.x + b.x) / 2), z: r2((a.z + b.z) / 2), r: Math.abs(b.x - a.x) >= Math.abs(b.z - a.z) ? 0 : 90, seed: newSeed(), u: 'i' + (uidN++) };
  edit(() => { doc.items.push(it); ED.sel = new Set([it.u]); });
  return b;
}

// дорога: щелчки ставят точки по прямым; Enter или щелчок по последней точке — готово
var roadPts = null, roadMesh = null;   // var: setTool может вызываться до этой строки
const roadWorld = (it) => { const rad = (it.r || 0) * PI / 180, c = Math.cos(rad), s = Math.sin(rad); return (it.pts || []).map(([px, pz]) => [(it.x || 0) + px * c + pz * s, (it.z || 0) - px * s + pz * c]); };
// прилипание: к двери (конец — в середине стороны, у края), к осям и точкам других дорог (для стыков)
function roadSnap(q) {
  const hw = doc.w / 2, hd = doc.d / 2, D = doc.doors || [1, 1, 1, 1];
  for (let s = 0; s < 4; s++) { if (!D[s]) continue; const P = doorOf(s); if (Math.hypot(q.x - P.x, q.z - P.z) < Math.max(3.5, P.w / 2 + 1)) return { x: P.x, z: P.z }; }
  const out = { x: q.x, z: q.z };
  for (const it of doc.items) if (it.k === 'road') {
    const P = roadWorld(it);
    for (let i = 0; i + 1 < P.length; i++) {
      const [a, b] = [P[i], P[i + 1]];
      if (Math.abs(a[1] - b[1]) < 0.01) { if (Math.abs(q.z - a[1]) < 1.2 && q.x > Math.min(a[0], b[0]) - 1 && q.x < Math.max(a[0], b[0]) + 1) out.z = a[1]; }
      else if (Math.abs(q.x - a[0]) < 1.2 && q.z > Math.min(a[1], b[1]) - 1 && q.z < Math.max(a[1], b[1]) + 1) out.x = a[0];
    }
    for (const p of P) { if (Math.abs(q.x - p[0]) < 0.8) out.x = p[0]; if (Math.abs(q.z - p[1]) < 0.8) out.z = p[1]; }
  }
  return out;
}
function roadPreview(pts) {
  if (roadMesh) { ghostRoot.remove(roadMesh); disposeGroup(roadMesh); }
  roadMesh = new THREE.Group();
  const P = ROAD_PROFILES[ED.tool?.make().profile] || ROAD_PROFILES.street, hw = P.lanes * P.lw / 2 + P.sh, sw = P.side || 0;
  const band = (a, b, w, col, op, y) => { const L = Math.hypot(b.x - a.x, b.z - a.z) + w; const g = new THREE.PlaneGeometry(Math.abs(b.x - a.x) > 0.01 ? L : w, Math.abs(b.x - a.x) > 0.01 ? w : L); g.rotateX(-PI / 2); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false })); m.position.set((a.x + b.x) / 2, y, (a.z + b.z) / 2); roadMesh.add(m); };
  for (let i = 0; i + 1 < pts.length; i++) { if (sw) band(pts[i], pts[i + 1], (hw + sw) * 2, 0x8a8a80, 0.25, 0.05); band(pts[i], pts[i + 1], hw * 2, 0x5ad6ff, 0.35, 0.07); }
  for (const p of pts) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.1, 10), new THREE.MeshBasicMaterial({ color: 0xffe080 })); m.position.set(p.x, 0.12, p.z); roadMesh.add(m); }
  ghostRoot.add(roadMesh);
}
function roadCancel() { roadPts = null; if (roadMesh) { ghostRoot.remove(roadMesh); disposeGroup(roadMesh); roadMesh = null; } }
function roadFinish() {
  const pts = roadPts; roadCancel();
  if (!pts || pts.length < 2) return;
  const o = pts[0], it = { k: 'road', profile: ED.tool?.make().profile || 'street', x: r2(o.x), z: r2(o.z), r: 0, pts: pts.map((p) => [r2(p.x - o.x), r2(p.z - o.z)]), seed: newSeed(), u: 'i' + (uidN++) };
  edit(() => { doc.items.push(it); ED.sel = new Set([it.u]); });
  toast('Дорога готова: перекрёстки и стыки с другими дорогами строятся сами');
}

// ================================================================== мышь
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function setRay(e) { const r = cv.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, cam()); }
function groundAt(e, y = 0) { setRay(e); const o = ray.ray.origin, d = ray.ray.direction; if (Math.abs(d.y) < 1e-6) return null; const t = (y - o.y) / d.y; if (t < 0) return null; return o.clone().addScaledVector(d, t); }
// попадания по коробкам выбора: сначала самые маленькие (стул в доме, а не дом)
function pickAt(e) { setRay(e); const hits = ray.intersectObjects(proxies, false); return hits.sort((a, b) => a.object.userData.rec.vol - b.object.userData.rec.vol); }

// ================================================================== поверхность под курсором: стена, верх стола, пол
// Как в Sims: настенное встаёт на стену туда, куда целишься (спиной к ней, высота — по курсору), мелочь — на стол или ящик,
// мебель у стены — спиной к стене. Высоту руками выставлять не нужно. Ctrl — по-старому, просто на пол.
const _pr = new THREE.Raycaster(), _bbc = new Map();
const effVis = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
// настенные: у предмета задана высота подвеса или это вывеска из PNG
const wallish = (mk) => mk.k === 'prop' ? (PROPS[mk.id]?.hang > 0 && !PROPS[mk.id]?.ceil) : mk.k === 'model' ? userModel(mk.id)?.src === 'token' : false;
function localBB(mk) {
  const key = mk.k + ':' + mk.id + ':' + (mk.s || 1); let bb = _bbc.get(key); if (bb) return bb;
  const { g } = buildItem({ ...mk, seed: 7, x: 0, z: 0, r: 0, y: 0, u: undefined }); g.updateMatrixWorld(true);
  bb = new THREE.Box3(); g.traverse((o) => { if (o.isMesh && !o.userData.npcSpot) { o.geometry.computeBoundingBox(); bb.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
  disposeGroup(g);
  if (bb.isEmpty()) return new THREE.Box3(new THREE.Vector3(-0.25, 0, -0.05), new THREE.Vector3(0.25, 0.5, 0.05));
  _bbc.set(key, bb); return bb;
}
// первое настоящее попадание луча (не коробки выбора, не скрытое, не призрак)
function rayHit(R, skip, gmap) {
  const hs = R.intersectObjects([shellRoot, itemsRoot], true);
  for (const h of hs) {
    const o = h.object; if (!o.isMesh || o.userData.rec || o.userData.npcSpot || !h.face) continue;
    const m = Array.isArray(o.material) ? o.material[0] : o.material; if (!m || m.visible === false || (m.transparent && m.opacity < 0.2)) continue;
    if (!effVis(o)) continue;
    let rec = null; for (let q = o; q && !rec; q = q.parent) rec = gmap.get(q) || null;
    if (rec && skip && skip.has(rec.it.u)) continue;
    if (rec && rec.it.k === 'road') continue;
    const n = h.face.normal.clone().transformDirection(o.matrixWorld); if (n.dot(R.ray.direction) > 0) n.negate();
    return { p: h.point, n, rec, obj: o, dist: h.distance };
  }
  return null;
}
function surfSpot(e, mk, o = {}) {
  const d = mk.k === 'prop' ? PROPS[mk.id] : null; if (mk.k === 'prop' && (!d || d.ceil)) return null;
  const base = o.base || 0, wl = wallish(mk), bb = localBB(mk), fine = e.altKey ? 0.02 : 0.1, gs = e.altKey ? 0.1 : 0.5, hang = (d && d.hang) || 0;
  const gmap = new Map(); for (const rec of recs.values()) gmap.set(rec.g, rec);
  // стена годится: для настенного — любая вертикаль, для мебели — стены, здания, префабы и высокие предметы
  const okWall = (H) => Math.abs(H.n.y) < 0.45 && (wl || !H.rec || H.rec.it.k !== 'prop' || (PROPS[H.rec.it.id]?.h ?? 0) >= 1.6);
  const wallAt = (H, atCursor) => {
    const hx = H.n.x, hz = H.n.z, L = Math.hypot(hx, hz); if (L < 1e-4) return null;
    let deg = Math.atan2(hx / L, hz / L) * 180 / PI; const d90 = Math.round(deg / 90) * 90; deg = Math.abs(deg - d90) < 6 ? d90 : Math.round(deg);
    const th = deg * PI / 180, fx = Math.sin(th), fz = Math.cos(th), back = -bb.min.z + 0.01;
    let x = H.p.x + fx * back, z = H.p.z + fz * back;
    if (Math.abs(fz) > 0.99) x = snapTo(H.p.x, wl ? fine : gs); else if (Math.abs(fx) > 0.99) z = snapTo(H.p.z, wl ? fine : gs);
    let y = base;
    if (wl) y = atCursor ? Math.max(base, snapTo(H.p.y - (bb.min.y + bb.max.y) / 2, fine)) : base + hang;
    return { x: r2(x), z: r2(z), y: r2(y), r: ((deg % 360) + 360) % 360, mode: 'wall' };
  };
  setRay(e); const H = rayHit(ray, o.skip, gmap);
  if (H && okWall(H)) { const S = wallAt(H, !o.noAim); if (S) return S; }
  // верх стола, ящика, настила — только для не настенных и только если там ровная площадка (а не торец стены)
  if (H && !wl && H.n.y > 0.6 && H.p.y > base + 0.05) {
    const pr = H.rec && H.rec.it.k === 'prop' ? PROPS[H.rec.it.id] : null;
    let flat = !pr || pr.top != null || (pr.h ?? 9) <= 2.0;
    if (flat) { let ok = 0; for (const [dx, dz] of [[0.14, 0], [-0.14, 0], [0, 0.14], [0, -0.14]]) { _pr.set(new THREE.Vector3(H.p.x + dx, H.p.y + 0.3, H.p.z + dz), new THREE.Vector3(0, -1, 0)); _pr.far = 0.5; const q = _pr.intersectObject(H.obj, false)[0]; if (q && Math.abs(q.point.y - H.p.y) < 0.03) ok++; } flat = ok >= 4; }
    if (flat) return { x: r2(snapTo(H.p.x, fine)), z: r2(snapTo(H.p.z, fine)), y: r2(H.p.y), r: null, mode: 'top' };
  }
  // пол: если рядом стена — прижать к ней спиной (настенное — на свою высоту)
  // курсор над торцом стены или верхом шкафа (вид «План» сверху) — ищем ближнюю к курсору грань
  const over = H && H.n.y > 0.6 && H.p.y > base + 0.05;
  const g = H && H.n.y > 0.6 && !over ? H.p : over ? { x: H.p.x, z: H.p.z } : groundAt(e, base); if (!g) return null;
  const py = base + (wl ? hang + (bb.min.y + bb.max.y) / 2 : 0.6), reach = wl ? 0.9 : (bb.max.z - bb.min.z) / 2 + 0.5;
  let best = null, bk = 1e9;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    _pr.set(new THREE.Vector3(g.x, py, g.z), new THREE.Vector3(dx, 0, dz)); _pr.far = reach; let q = rayHit(_pr, o.skip, gmap); if (q && okWall(q) && q.dist < bk) { best = q; bk = q.dist; }
    if (over) { _pr.set(new THREE.Vector3(g.x + dx * 0.45, py, g.z + dz * 0.45), new THREE.Vector3(-dx, 0, -dz)); _pr.far = 0.45; q = rayHit(_pr, o.skip, gmap); if (q && okWall(q) && 0.45 - q.dist < bk) { best = q; bk = 0.45 - q.dist; } }
  }
  if (best) { const S = wallAt(best, false); if (S) return S; }
  return { x: r2(snapTo(g.x, gs)), z: r2(snapTo(g.z, gs)), y: r2(base + (wl ? hang : 0)), r: null, mode: 'floor' };
}
// режим установки: «на стену» (поверхность под курсором) или «на пол» (по сетке, ничего не прилипает).
// Запоминается отдельно для настенного (по умолчанию — на стену) и для остального (по умолчанию — на пол).
const stickOn = (mk) => (wallish(mk) ? ED.stickW !== false : ED.stickF === true);
function stickMk() {
  if (ED.build) return ED.build.tool === 'decor' && ED.build.decor ? { k: 'prop', id: ED.build.decor } : null;
  if (ED.tool && ED.tool.make && (ED.tool.tool || 'place') === 'place') { const m = ED.tool.make(); if (m && (m.k === 'prop' || m.k === 'model')) return m; }
  if (ED.sel.size === 1) { const r = recs.get([...ED.sel][0]); if (r && (r.it.k === 'prop' || r.it.k === 'model')) return r.it; }
  return null;
}
let lastMove = null;
function toggleStick() {
  const mk = stickMk(); if (!mk) return;
  const on = !stickOn(mk); if (wallish(mk)) ED.stickW = on; else ED.stickF = on;
  toast(on ? 'Ставим: на стену и на стол' : 'Ставим: на пол, без прилипания', 1600);
  if (ED.build) { renderBuildUI(); if (BLD.last) bHover(BLD.last.e); }
  else if (ghost && lastMove) { const p = groundAt(lastMove); if (p) ghostAt(p, lastMove); }
  status();
}
function spotTag(root, holder, mode, x, y, z) {
  const txt = { wall: 'на стену', top: 'сверху' }[mode] || '';
  if (holder.tagTxt !== txt) { if (holder.tag) { root.remove(holder.tag); holder.tag.material.map?.dispose(); holder.tag.material.dispose(); } holder.tag = txt ? tagSprite(txt, '#a0ffe0', 0.7) : null; holder.tagTxt = txt; if (holder.tag) root.add(holder.tag); }
  if (holder.tag) holder.tag.position.set(x, y, z);
}

// ================================================================== манипулятор (автор 2026-11-30: «удобные стрелочки для перемещения и скейлинга»)
// над выделенным: стрелки X (красная), Z (синяя), Y (зелёная, высота) — тянуть, предмет едет только по оси с шагом сетки
// (Alt — мелко); кубики на концах — размер: у коробки, пола, воды ширина/глубина/высота, у предметов палитры — общий масштаб
const GZ = new THREE.Group(); GZ.visible = false; GZ.renderOrder = 20; scene.add(GZ);
const GZ_AX = { x: [1, 0, 0, 0xff5a4a], y: [0, 1, 0, 0x7ad84a], z: [0, 0, 1, 0x4a9cff] };
const gzMeshes = [];
for (const [ax, [dx, dy, dz, col]] of Object.entries(GZ_AX)) {
  const m = new THREE.MeshBasicMaterial({ color: col, depthTest: false, depthWrite: false, transparent: true });
  const dir = new THREE.Vector3(dx, dy, dz), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6), m); shaft.position.copy(dir).multiplyScalar(0.5); shaft.quaternion.copy(q);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 10), m); cone.position.copy(dir).multiplyScalar(1.12); cone.quaternion.copy(q);
  const cube = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), m); cube.position.copy(dir).multiplyScalar(1.48);
  // толстые невидимые зоны захвата: попасть мышью легко
  const hitM = new THREE.MeshBasicMaterial({ visible: false });
  const grabMove = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.3, 6), hitM); grabMove.position.copy(dir).multiplyScalar(0.7); grabMove.quaternion.copy(q);
  const grabScale = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), hitM); grabScale.position.copy(cube.position);
  grabMove.userData.gz = { mode: 'move', ax }; grabScale.userData.gz = { mode: 'scale', ax };
  const g = new THREE.Group(); g.name = ax; g.add(shaft, cone, cube, grabMove, grabScale); g.userData.cube = cube; g.userData.grabScale = grabScale;
  for (const o of [shaft, cone, cube]) o.renderOrder = 20;
  GZ.add(g); gzMeshes.push(grabMove, grabScale);
}
// уклон набора зоны лута (loot.js ZONE_LOOT)
const LOOT_TAGS = [['any', 'любое'], ['food', 'еда и питьё'], ['med', 'медицина'], ['ammo', 'патроны'], ['tech', 'электроника'], ['val', 'ценности'], ['tool', 'инструмент'], ['mil', 'армейское'], ['intel', 'бумаги и данные'], ['junk', 'хлам']];
const GZ_RECT = ['terrain', 'range', 'patch', 'water', 'nogo', 'deck', 'cutzone', 'exitzone', 'crowd', 'lootzone'], GZ_UNI = ['prop', 'model', 'uprefab'];
const GZ_Y = ['range', 'prop', 'box', 'light', 'label', 'mesh', 'prefab', 'uprefab', 'wall', 'model', 'lootzone'];
// какой размер меняет кубик оси (с учётом поворота на 90°); null — масштаба нет
function gzSize(it, ax) {
  const odd = Math.round((((it.r || 0) % 180) + 180) % 180) === 90;
  if (it.k === 'box') return ax === 'y' ? 'h' : (ax === 'x') !== odd ? 'w' : 'd';
  if (GZ_RECT.includes(it.k)) return ax === 'y' ? null : (ax === 'x') !== odd ? 'w' : 'd';
  if (GZ_UNI.includes(it.k)) return 's';
  return null;
}
function gzCenter() {
  const c = new THREE.Vector3(), v = new THREE.Vector3(); let n = 0;
  for (const u of ED.sel) { const rec = recs.get(u); if (!rec) continue; c.add(v.copy(rec.center).applyMatrix4(rec.g.matrixWorld)); n++; }
  return n ? c.multiplyScalar(1 / n) : null;
}
function updateGizmo() {
  const L = [...ED.sel].map((u) => recs.get(u)).filter(Boolean);
  if (!L.length || ED.walk || ED.view !== 'room' || ED.tool || ED.build) { GZ.visible = false; return; }
  const c = gzCenter(); if (!c) { GZ.visible = false; return; }
  GZ.visible = true; GZ.position.copy(c);
  // размер на экране постоянный
  const k = ED.plan ? V.half * 0.16 : Math.max(0.6, cam().position.distanceTo(c) * 0.12); GZ.scale.setScalar(k);
  const one = L.length === 1 ? L[0].it : null;
  for (const g of GZ.children) {
    const ax = g.name, yAx = ax === 'y';
    g.visible = !(yAx && (ED.plan || !L.every((r) => GZ_Y.includes(r.it.k))));
    const sc = !!(one && gzSize(one, ax)); g.userData.cube.visible = sc; g.userData.grabScale.userData.off = !sc;
  }
}
function gizmoHit(e) {
  if (!GZ.visible) return null;
  setRay(e); GZ.updateMatrixWorld(true);
  const hs = ray.intersectObjects(gzMeshes.filter((m) => m.parent.visible && !m.userData.off), false);
  return hs.length ? hs[0].object.userData.gz : null;
}
// параметр точки на оси, ближайшей к лучу мыши
function axisParam(e, o, d) {
  setRay(e); const ro = ray.ray.origin, rd = ray.ray.direction, w0 = ro.clone().sub(o);
  const a = rd.dot(rd), b = rd.dot(d), c = d.dot(d), dd = rd.dot(w0), ee = d.dot(w0), den = a * c - b * b;
  if (Math.abs(den) < 1e-6) return null;
  return (a * ee - b * dd) / den;
}
function gizmoStart(e, gz) {
  const d = new THREE.Vector3(...GZ_AX[gz.ax].slice(0, 3)), o = GZ.position.clone(), t0 = axisParam(e, o, d); if (t0 == null) return null;
  const orig = new Map([...ED.sel].map((u) => { const it = recs.get(u).it; return [u, { x: it.x || 0, z: it.z || 0, y: it.y || 0, w: it.w, d: it.d, h: it.h, s: it.s || 1 }]; }));
  return { giz: gz, o, d, t0, orig, snapped: false, k: GZ.scale.x };
}
function gizmoMove(e, D) {
  const t = axisParam(e, D.o, D.d); if (t == null) return;
  const dt = t - D.t0, ax = D.giz.ax, fine = e.altKey;
  let any = false;
  for (const [u, o] of D.orig) {
    const rec = recs.get(u); if (!rec) continue; const it = rec.it;
    if (D.giz.mode === 'move') {
      const s = ax === 'y' ? (fine ? 0.02 : 0.1) : fine ? 0.1 : 0.5, v = r2(snapTo(o[ax] + dt, s));
      if ((it[ax] || 0) !== v) { if (!D.snapped) { snap(); D.snapped = true; } if (ax === 'y' && !v) delete it.y; else it[ax] = v; any = true; }
    } else {
      const key = gzSize(it, ax); if (!key) continue;
      let v;
      if (key === 's') v = Math.max(0.1, r2(snapTo(o.s * Math.max(0.05, 1 + dt / (1.48 * D.k)), fine ? 0.01 : 0.05)));
      else v = Math.max(fine ? 0.1 : 0.5, r2(snapTo((o[key] || 1) + dt, fine ? 0.1 : 0.5)));
      if ((key === 's' ? it.s || 1 : it[key]) !== v) { if (!D.snapped) { snap(); D.snapped = true; } it[key] = v; any = true; }
    }
  }
  if (!any) return;
  if (D.giz.mode === 'move' && ax !== 'y') { for (const u of D.orig.keys()) { const rec = recs.get(u); if (rec) placeRec(rec); } drawSel(); }
  else syncScene();
  lightsDirty = true;
}
let drag = null, cycle = { x: -1, y: -1, i: 0 };
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('pointerdown', (e) => {
  cv.setPointerCapture(e.pointerId);
  if (e.button === 2 || e.button === 1) { drag = { cam: true, pan: !ED.walk && (e.button === 1 || ED.plan), x: e.clientX, y: e.clientY, moved: 0 }; return; }
  if (e.button !== 0) return;
  if (ED.build) { bldPointer('down', e); return; }
  const p = groundAt(e); if (!p) return;
  const T = ED.tool;
  if (T) {
    const kind = T.tool || 'place';
    const s = e.altKey ? 0.1 : 0.5, q = { x: snapTo(p.x, s), z: snapTo(p.z, s) };
    if (kind === 'place') { placeAt(p, e); return; }
    if (kind === 'rect') { rectStart = q; drag = { rect: true }; return; }
    if (kind === 'wall') { wallStart = wallStart ? wallCommit(wallStart, q) : q; return; }
    if (kind === 'road') {
      const sq = roadSnap(q);
      if (!roadPts) { roadPts = [sq]; roadPreview(roadPts); status(); return; }
      const last = roadPts[roadPts.length - 1], nx = wallEnd(last, sq);
      if (Math.hypot(nx.x - last.x, nx.z - last.z) < 0.5) { roadFinish(); return; }
      roadPts.push(nx); roadPreview(roadPts); return;
    }
  }
  { const gz = gizmoHit(e); if (gz) { const D = gizmoStart(e, gz); if (D) { drag = D; return; } } }
  { const ds = doorHit(p); if (ds >= 0 && !e.shiftKey) { if (ED.sel.size) { ED.sel.clear(); drawSel(); } ED.door = ds; renderRight(); buildOverlay(); drag = { door: ds, moved: false }; return; } }
  if (ED.door >= 0) { ED.door = -1; buildOverlay(); }
  const hits = pickAt(e);
  if (e.altKey && hits.length) { if (Math.abs(cycle.x - e.clientX) < 4 && Math.abs(cycle.y - e.clientY) < 4) cycle.i++; else cycle = { x: e.clientX, y: e.clientY, i: 0 }; }
  const hit = hits.length ? hits[e.altKey ? cycle.i % hits.length : 0] : null;
  if (hit) {
    const u = hit.object.userData.rec.it.u;
    if (e.shiftKey) { ED.sel.has(u) ? ED.sel.delete(u) : ED.sel.add(u); drawSel(); renderRight(); return; }
    if (!ED.sel.has(u)) { ED.sel = new Set([u]); drawSel(); renderRight(); }
    const orig = new Map([...ED.sel].map((k) => { const it = recs.get(k).it; return [k, [it.x || 0, it.z || 0]]; }));
    drag = { move: true, p0: p, orig, lead: u, snapped: false };
  } else {
    if (!e.shiftKey && ED.sel.size) { ED.sel.clear(); drawSel(); renderRight(); }
    drag = { box: true, x: e.clientX, y: e.clientY, add: e.shiftKey };
  }
});
cv.addEventListener('pointermove', (e) => {
  lastMove = e;
  const p = groundAt(e);
  if (p) $('stPos').innerHTML = `x <b>${p.x.toFixed(1)}</b> z <b>${p.z.toFixed(1)}</b>`;
  if (ED.build && !(drag && drag.cam)) { bldPointer('move', e); return; }
  if (drag && drag.cam) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.pan) { const k = (ED.plan ? V.half * 2 : V.dist * 1.1) / vh; if (ED.plan) { V.tx -= dx * k; V.tz -= dy * k; } else { const c = Math.cos(V.yaw), s = Math.sin(V.yaw); V.tx -= (dx * c + dy * s) * k; V.tz -= (-dx * s + dy * c) * k; } }
    else if (ED.walk) { WK.yaw -= dx * 0.004; WK.pitch = Math.min(1.45, Math.max(-1.45, WK.pitch - dy * 0.004)); }
    else { V.yaw -= dx * 0.006; V.pitch = Math.min(1.5, Math.max(0.12, V.pitch + dy * 0.005)); }
    lightsDirty = true; return;
  }
  if (drag && drag.giz) { gizmoMove(e, drag); return; }
  if (drag && drag.door !== undefined && p) {
    const s = drag.door, D = doorOf(s), len = s % 2 ? doc.d : doc.w, lim = Math.max(0, len / 2 - D.w / 2 - 0.5);
    const v = Math.max(-lim, Math.min(lim, snapTo(s % 2 ? p.z : p.x, e.altKey ? 0.1 : 0.5)));
    if (Math.abs(v - D.off) > 1e-6) { if (!drag.moved) { snap(); drag.moved = true; } doorCfgSet(s, 'off', v ? r2(v) : ''); buildOverlay(); }
    return;
  }
  if (drag && drag.move && p) {
    const s = e.altKey ? 0.1 : 0.5;
    // настенный предмет или вывеска в режиме «на стену» тащится по стенам: высота и разворот — сами
    if (drag.orig.size === 1) {
      const rec = recs.get(drag.lead), it = rec.it;
      if ((it.k === 'prop' || it.k === 'model') && wallish(it) && stickOn(it)) {
        if (drag.y0 === undefined) { drag.y0 = it.y || 0; drag.r0 = it.r || 0; }
        const S = surfSpot(e, it, { skip: new Set([it.u]) });
        if (S) {
          if (!drag.snapped && (S.x !== (it.x || 0) || S.z !== (it.z || 0) || S.y !== (it.y || 0))) { snap(); drag.snapped = true; }
          it.x = S.x; it.z = S.z; it.r = S.r ?? drag.r0; if (S.y) it.y = S.y; else delete it.y;
          placeRec(rec); rec.g.position.y = (it.y || 0) - drag.y0; rec.g.updateMatrixWorld(true); drawSel();
          lightsDirty = true; return;
        }
      }
    }
    const [lx, lz] = drag.orig.get(drag.lead);
    const dx = snapTo(lx + p.x - drag.p0.x, s) - lx, dz = snapTo(lz + p.z - drag.p0.z, s) - lz;
    if (!drag.snapped && (dx || dz)) { snap(); drag.snapped = true; }
    for (const [k, [ox, oz]] of drag.orig) { const rec = recs.get(k); rec.it.x = r2(ox + dx); rec.it.z = r2(oz + dz); placeRec(rec); }
    lightsDirty = true; return;
  }
  if (drag && drag.box) { const m = $('marquee'), r = $('mid').getBoundingClientRect(); m.style.display = 'block'; m.style.left = Math.min(drag.x, e.clientX) - r.left + 'px'; m.style.top = Math.min(drag.y, e.clientY) - r.top + 'px'; m.style.width = Math.abs(e.clientX - drag.x) + 'px'; m.style.height = Math.abs(e.clientY - drag.y) + 'px'; return; }
  if (drag && drag.rect && p) { const s = e.altKey ? 0.1 : 0.5; rectPreview(rectStart, { x: snapTo(p.x, s), z: snapTo(p.z, s) }, e); return; }
  if (ED.tool && p) { const kind = ED.tool.tool || 'place'; if (kind === 'place') ghostAt(p, e); if (kind === 'wall' && wallStart) { const s = e.altKey ? 0.1 : 0.5; wallPreview(wallStart, { x: snapTo(p.x, s), z: snapTo(p.z, s) }); } if (kind === 'road' && roadPts) { const s = e.altKey ? 0.1 : 0.5, last = roadPts[roadPts.length - 1]; roadPreview([...roadPts, wallEnd(last, roadSnap({ x: snapTo(p.x, s), z: snapTo(p.z, s) }))]); } }
});
cv.addEventListener('pointerup', (e) => {
  if (ED.build && e.button === 0 && !(drag && drag.cam)) { drag = null; bldPointer('up', e); return; }
  const d = drag; drag = null;
  if (!d) return;
  if (d.move && d.snapped) changed();
  if (d.giz && d.snapped) changed();
  if (d.door !== undefined && d.moved) changed();
  if (d.rect && rectStart) { const p = groundAt(e); if (p) { const s = e.altKey ? 0.1 : 0.5; rectCommit(rectStart, { x: snapTo(p.x, s), z: snapTo(p.z, s) }, e); } rectStart = null; }
  if (d.box) {
    $('marquee').style.display = 'none';
    const r = cv.getBoundingClientRect(), x0 = Math.min(d.x, e.clientX) - r.left, x1 = Math.max(d.x, e.clientX) - r.left, y0 = Math.min(d.y, e.clientY) - r.top, y1 = Math.max(d.y, e.clientY) - r.top;
    if (x1 - x0 > 4 || y1 - y0 > 4) {
      if (!d.add) ED.sel.clear();
      const v = new THREE.Vector3();
      for (const rec of recs.values()) { v.copy(rec.center).applyMatrix4(rec.g.matrixWorld).project(cam()); const sx = (v.x + 1) / 2 * r.width, sy = (1 - v.y) / 2 * r.height; if (sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1) ED.sel.add(rec.it.u); }
      drawSel(); renderRight();
    }
  }
});
cv.addEventListener('wheel', (e) => { e.preventDefault(); if (ED.walk) { const st = -e.deltaY * 0.008, c = Math.cos(WK.pitch); WK.x -= Math.sin(WK.yaw) * c * st; WK.z -= Math.cos(WK.yaw) * c * st; WK.y = Math.min(40, Math.max((previewHeight?.(WK.x,WK.z)??0)+.3, WK.y + Math.sin(WK.pitch) * st)); walkMoved(); return; } const k = Math.exp(e.deltaY * 0.0012); if (ED.plan) V.half = Math.min(300, Math.max(2, V.half * k)); else V.dist = Math.min(520, Math.max(2, V.dist * k)); }, { passive: false });
cv.addEventListener('dblclick', () => { if (roadPts) { roadFinish(); return; } focusSel(); });
function fitView() { V.tx = 0; V.tz = 0; V.half = Math.max(doc.w, doc.d) * 0.62 + 1; V.dist = Math.max(doc.w, doc.d) * 1.25 + 4; lightsDirty = true; }
function focusSel() {
  const v = new THREE.Vector3(); let n = 0; const c = new THREE.Vector3();
  for (const u of ED.sel) { const rec = recs.get(u); if (!rec) continue; c.add(v.copy(rec.center).applyMatrix4(rec.g.matrixWorld)); n++; }
  if (!n) { fitView(); return; }
  c.divideScalar(n);
  if (ED.walk) { WK.x = c.x + Math.sin(WK.yaw) * 4; WK.z = c.z + Math.cos(WK.yaw) * 4; WK.y = 1.6; WK.pitch = -Math.atan2(1.6 - c.y, 4); walkMoved(); return; }
  V.tx = c.x; V.tz = c.z; V.half = Math.min(V.half, 8); V.dist = Math.min(V.dist, 12); lightsDirty = true;
}
// свет и центр 3D-вида идут за гуляющей камерой
function walkMoved() { V.tx = WK.x; V.tz = WK.z; lightsDirty = true; }
// три вида: план сверху, 3D вокруг точки, прогулка изнутри
function setCam(mode) {
  if (mode === 'walk' && !ED.walk) {
    const back = Math.min(6, V.dist * 0.4);
    WK.yaw = V.yaw; WK.x = V.tx + Math.sin(V.yaw) * back; WK.z = V.tz + Math.cos(V.yaw) * back; WK.y = 1.6; WK.pitch = -0.12;
    if (ED.plan) { WK.x = V.tx; WK.z = V.tz + 2; WK.yaw = 0; }
  }
  ED.plan = mode === 'plan'; ED.walk = mode === 'walk';
  if(ED.walk) camP.layers.disable(ROUTE_LAYER); else camP.layers.enable(ROUTE_LAYER);
  for (const rec of recs.values()) roofVis(rec);
  if (ED.walk) walkMoved();
  syncButtons(); status();
}

// ================================================================== клавиатура
const keys = new Set();
const typing = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'SELECT' || a.tagName === 'TEXTAREA'); };
let lastKeyT = performance.now();
function keyPan() {
  const now = performance.now(), dt = Math.min(0.1, (now - lastKeyT) / 1000); lastKeyT = now;
  if (typing() || !keys.size) return;
  if (ED.walk) {
    let f = 0, s = 0, u = 0;
    if (keys.has('KeyW')) f += 1; if (keys.has('KeyS')) f -= 1; if (keys.has('KeyD')) s += 1; if (keys.has('KeyA')) s -= 1; if (keys.has('Space')) u += 1; if (keys.has('KeyC')) u -= 1;
    if (!f && !s && !u) return;
    const sp = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 12 : 4) * dt, sy = Math.sin(WK.yaw), cy = Math.cos(WK.yaw);
    WK.x += (-sy * f + cy * s) * sp; WK.z += (-cy * f - sy * s) * sp; WK.y = Math.min(40, Math.max((previewHeight?.(WK.x,WK.z)??0)+.3, WK.y + u * sp));
    walkMoved(); return;
  }
  let dx = 0, dz = 0; const sp = (ED.plan ? V.half : V.dist) * 0.025;
  if (keys.has('KeyW')) dz -= 1; if (keys.has('KeyS')) dz += 1; if (keys.has('KeyA')) dx -= 1; if (keys.has('KeyD')) dx += 1;
  if (!dx && !dz) return;
  if (ED.plan) { V.tx += dx * sp; V.tz += dz * sp; } else { const c = Math.cos(V.yaw), s = Math.sin(V.yaw); V.tx += (dx * c + dz * s) * sp; V.tz += (-dx * s + dz * c) * sp; }
  lightsDirty = true;
}
let clip = null;
// Ctrl отдельным нажатием (без других клавиш) — переключить режим установки «на стену / на пол»
let ctrlTap = false;
addEventListener('keyup', (e) => { keys.delete(e.code); if (e.key === 'Control' && ctrlTap) { ctrlTap = false; if (!typing() && ED.view === 'room') toggleStick(); } });
addEventListener('blur', () => { keys.clear(); ctrlTap = false; });
addEventListener('pointerdown', () => { ctrlTap = false; }, true);
addEventListener('keydown', (e) => {
  ctrlTap = e.key === 'Control' && !e.repeat ? true : e.key === 'Control' ? ctrlTap : false;
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && e.code === 'KeyS') { e.preventDefault(); ED.view === 'floor' ? saveFloor() : ED.view === 'links' ? saveLinks() : saveRoom(); return; }
  if (typing()) return;
  if (ED.view === 'floor') { floorKey(e); return; }
  if (ED.view !== 'room') return;
  if (!ctrl && bldKey(e)) { e.preventDefault(); return; }
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.add(e.code);
  if (ED.walk && (e.code === 'Space' || e.code === 'KeyC') && !ctrl) { e.preventDefault(); keys.add(e.code); return; }
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code) && !ctrl) { keys.add(e.code); return; }
  if (ctrl && e.code === 'KeyZ') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); return; }
  if (ctrl && e.code === 'KeyY') { e.preventDefault(); doRedo(); return; }
  if (ctrl && e.code === 'KeyD') { e.preventDefault(); duplicate(1); return; }
  if (ctrl && e.code === 'KeyC') { clip = selItems().map(clone); toast(`Скопировано: ${clip.length}`); return; }
  if (ctrl && e.code === 'KeyV') { paste(); return; }
  if (ctrl && e.code === 'KeyA') { e.preventDefault(); ED.sel = new Set(doc.items.map((i) => i.u)); drawSel(); renderRight(); return; }
  if (roadPts && (e.code === 'Enter' || e.code === 'NumpadEnter')) { roadFinish(); return; }
  if (roadPts && e.code === 'Backspace') { roadPts.pop(); if (!roadPts.length) roadCancel(); else roadPreview(roadPts); return; }
  if (e.code === 'Escape') { if (roadPts) { roadCancel(); status(); return; } if (wallStart) { wallStart = null; if (wallMesh) { ghostRoot.remove(wallMesh); wallMesh = null; } return; } if (ED.tool) { setTool(null); return; } if (ED.door >= 0) { ED.door = -1; buildOverlay(); } ED.sel.clear(); drawSel(); renderRight(); return; }
  if (e.code === 'KeyR') { if (ED.tool) { ED.ghostR = (ED.ghostR + (e.shiftKey ? 270 : 90)) % 360; if (ghost) ghost.g.rotation.y = ED.ghostR * PI / 180; } else rotateSel(e.shiftKey ? -90 : 90); return; }
  if (e.code === 'KeyQ' || e.code === 'KeyE') { const a = e.code === 'KeyQ' ? 15 : -15; if (ED.tool && RIGHT_ONLY.has(ED.tool.make().k)) { toast('Префабы и стены ставятся только под 90° (R)'); return; } if (ED.tool) { ED.ghostR = (ED.ghostR + a + 360) % 360; if (ghost) ghost.g.rotation.y = ED.ghostR * PI / 180; } else rotateSel(a, true); return; }
  if (e.code === 'Delete' || e.code === 'Backspace') { delSel(); return; }
  if (e.code.startsWith('Arrow')) { e.preventDefault(); const s = e.altKey ? 0.1 : 0.5; const [dx, dz] = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.code]; moveSel(dx, dz); return; }
  if (e.code === 'PageUp' || e.code === 'PageDown') { e.preventDefault(); const dy = e.code === 'PageUp' ? 0.1 : -0.1; if (ED.sel.size) edit(() => { for (const it of selItems()) it.y = Math.max(0, r2((it.y || 0) + dy)); }); return; }
  if (e.code === 'Tab') { e.preventDefault(); toggleView(); return; }
  if (e.code === 'KeyG') { toggle('grid'); return; }
  if (e.code === 'KeyH') { toggle('roofs'); return; }
  if (e.code === 'KeyL') { toggle('lanes'); return; }
  if (e.code === 'KeyF') { focusSel(); return; }
});
const selItems = () => doc.items.filter((it) => ED.sel.has(it.u));
function selCenter() { const L = selItems(); if (!L.length) return [0, 0]; let x = 0, z = 0; for (const it of L) { x += it.x || 0; z += it.z || 0; } return [snapTo(x / L.length, 0.5), snapTo(z / L.length, 0.5)]; }
// поворот: одна вещь — вокруг себя; несколько — всей группой вокруг общего центра (дом не рассыпается).
// Префабы и стены строятся только под 90°, полы, вода и запретные зоны — только по осям
const RIGHT_ONLY = new Set(['prefab', 'wall', 'road']), AXIS_ONLY = new Set(['range', 'patch', 'water', 'nogo', 'deck', 'blocker', 'cutzone', 'exitzone', 'crowd', 'lootzone']);
function rotateSel(a) {
  const L = selItems(); if (!L.length) return;
  if (a % 90 && L.some((it) => RIGHT_ONLY.has(it.k))) { toast('Префабы и стены поворачиваются только на 90°. Чтобы повернуть на любой угол — разберите префаб на части', 3500); return; }
  edit(() => {
    const [cx, cz] = L.length > 1 ? selCenter() : [L[0].x || 0, L[0].z || 0];
    const th = -a * PI / 180, c = Math.round(Math.cos(th) * 1e6) / 1e6, s = Math.round(Math.sin(th) * 1e6) / 1e6;
    for (const it of L) {
      if (L.length > 1) { const dx = (it.x || 0) - cx, dz = (it.z || 0) - cz; it.x = r2(cx + dx * c - dz * s); it.z = r2(cz + dx * s + dz * c); }
      if (AXIS_ONLY.has(it.k) && a % 90) continue;
      it.r = Math.round((((it.r || 0) + a) % 360 + 360) % 360 * 10) / 10;
    }
  });
}
function moveSel(dx, dz) { if (!ED.sel.size) return; edit(() => { for (const it of selItems()) { it.x = r2((it.x || 0) + dx); it.z = r2((it.z || 0) + dz); } }, false); renderRight(); }
function delSel() { if (!ED.sel.size) return; edit(() => { doc.items = doc.items.filter((it) => !ED.sel.has(it.u)); ED.sel.clear(); }); }
function duplicate(off) { const L = selItems(); if (!L.length) return; const copies = L.map((it) => ({ ...clone(it), x: r2((it.x || 0) + off), z: r2((it.z || 0) + off), u: 'i' + (uidN++), seed: newSeed() })); edit(() => { doc.items.push(...copies); ED.sel = new Set(copies.map((c) => c.u)); }); }
// ---------- разбор префаба на части: общая запись постройки (tpl.js recordBuild)
function explode(it) {
  const B = mkB(); B.rng = makeRng((it.seed >>> 0) || 1);
  return recordBuild(B, () => placeItem(B, it, it.x || 0, it.z || 0, it.r || 0), { npcs: false });
}
// ---------- свои префабы: data/rooms/prefab/<имя>.json, предметы — относительно точки (0, 0)
const uniqName = (base) => { let n = base || 'prefab', i = 2; while (userPrefab(n)) n = `${base}_${i++}`; return n; };
const prefabSize = (items) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const i of items) { const x = i.x || 0, z = i.z || 0, hw = (i.w || 1) / 2, hd = (i.d || 1) / 2; x0 = Math.min(x0, x - hw); x1 = Math.max(x1, x + hw); z0 = Math.min(z0, z - hd); z1 = Math.max(z1, z + hd); } return items.length ? [r2(x1 - x0), r2(z1 - z0)] : [2, 2]; };
async function savePrefab(name, title, items) {
  const its = items.map((i) => { const o = clone(i); delete o.u; return o; });
  const [w, d] = prefabSize(its);
  try { await post(`rooms/prefab/${name}.json`, { v: 1, kind: 'prefab', title, w, d, on: false, types: [], items: its }); }
  catch (e) { toast('Не сохранилось: ' + e.message, 4000); return false; }
  await loadTemplates();
  TH.cache.delete('u:' + name); shellKey = ''; syncScene(); renderPal();   // все копии префаба в комнате обновятся
  return true;
}
// маленькое окно «введите название»
function ask(title, def = '') {
  return new Promise((res) => {
    const box = $('dlgBox'); box.innerHTML = '';
    const inpEl = h('input', { type: 'text' }); inpEl.value = def; inpEl.style.width = '100%';
    const done = (v) => { $('dlg').classList.remove('on'); res(v); };
    inpEl.onkeydown = (e) => { if (e.key === 'Enter') done(inpEl.value.trim()); if (e.key === 'Escape') done(null); };
    box.append(h('h3', {}, title), inpEl, h('div', { cls: 'row' }, h('button', { cls: 'pri', onclick: () => done(inpEl.value.trim()) }, 'Готово'), h('button', { onclick: () => done(null) }, 'Отмена')));
    $('dlg').classList.add('on'); setTimeout(() => inpEl.focus(), 30);
  });
}
async function selectionToPrefab() {
  const L = selItems(); if (!L.length) return;
  const title = await ask('Название префаба', 'Мой префаб'); if (!title) return;
  const [cx, cz] = selCenter(), name = uniqName(slug(title));
  const items = L.map((it) => ({ ...clone(it), x: r2((it.x || 0) - cx), z: r2((it.z || 0) - cz) }));
  if (!await savePrefab(name, title, items)) return;
  const inst = { k: 'uprefab', id: name, x: cx, z: cz, r: 0, seed: newSeed(), u: 'i' + (uidN++) };
  edit(() => { doc.items = doc.items.filter((i) => !ED.sel.has(i.u)); doc.items.push(inst); ED.sel = new Set([inst.u]); });
  toast(`Префаб «${title}» сохранён и стоит вместо выделенного`, 3500);
}
// встроенный префаб → свой: его постройка разбирается в точке (0, 0) и сохраняется как свой префаб
async function ownPrefab(it) {
  const B = mkB(); B.rng = makeRng((it.seed >>> 0) || 1);
  const items = recordBuild(B, () => placeItem(B, { ...it, x: 0, z: 0, r: 0 }, 0, 0, 0), { npcs: false });
  const title = await ask('Название своего префаба', (PREFABS[it.id]?.nm || it.id) + ' — мой'); if (!title) return;
  const name = uniqName(slug(title));
  if (!await savePrefab(name, title, items)) return;
  edit(() => { const i = doc.items.findIndex((q) => q.u === it.u); if (i >= 0) doc.items[i] = { k: 'uprefab', id: name, x: it.x || 0, z: it.z || 0, r: it.r || 0, seed: it.seed, u: it.u }; });
  toast(`«${title}» — теперь свой префаб. «Править префаб» — открыть и поменять детали`, 4000);
}
// правка своего префаба: открывается как отдельная «комната», назад — в ту, где были
function editPrefab(name) {
  const P = userPrefab(name); if (!P) { toast('Префаб не найден'); return; }
  if (!doc.prefabOf) ED.back = { doc: JSON.stringify(doc), cur: { ...cur } };
  const [w, d] = [Math.max(10, Math.ceil(P.w || 8) + 6), Math.max(10, Math.ceil(P.d || 8) + 6)];
  setDoc({ ...newDoc(doc.zone), title: P.title || name, w, d, indoor: false, edge: 'none', doors: [false, false, false, false], items: clone(P.items || []), prefabOf: name }, { zone: doc.zone, name: '' });
  toast('Правка префаба. «Сохранить» — обновит все его копии', 3500);
}
function backToRoom() { const b = ED.back; if (!b) return; ED.back = null; setDoc(JSON.parse(b.doc), b.cur); }
// ---------- комната генератора → ручная: собрать планировку «на запись»
// имя файла для своей версии планировки: gen_<планировка>, gen_<планировка>_2…
const genName = (zone, lay) => { const base = slug('gen_' + lay); let n = base, i = 2; while (TPL.rooms.some((t) => t.zone === zone && t.name === n)) n = `${base}_${i++}`; return n; };
// правка планировки генератора: генератор собирает её (со всеми дверьми, без спец-объектов типа комнаты —
// их игра добавит сама), редактор раскладывает на части; сохранённая версия заменит эту планировку в игре
function editLayout(zone, lay, seed = newSeed()) {
  const info = layoutInfo(zone).find((l) => l.name === lay);
  const big = info && info.kinds.includes('big') && info.kinds.length === 1;
  const c = { x: 5, y: 5, type: 'normal', doors: [true, true, true, true], secret: [] };
  if (big) c.big = true;
  prepCell(c); c.seed = seed >>> 0; c.forceLay = lay;
  planCell(c, zone);
  c.nbIn = [0, 1, 2, 3].map(() => ({ indoor: false, lay: '', type: 'normal' }));
  const d = recordRoom(c, zone, { noSpecial: true, replaces: lay });
  d.title = `Генератор: ${lay}`; d.on = true;
  setDoc(d, { zone, name: genName(zone, lay) });
  toast(`Планировка «${lay}»: ${d.items.length} частей. После «Сохранить» игра будет строить её так`, 4500);
}
async function openTplFile(zone, name) {
  const t = await fetch(`data/rooms/${zone}/${name}.json`, { cache: 'no-store' }).then((r) => r.json()); t.zone = zone;
  setDoc(t, { zone, name });
}
function explodeSel() {
  const L = selItems().filter((i) => i.k === 'prefab' || i.k === 'uprefab'); if (!L.length) return;
  const parts = new Map();
  for (const it of L) { try { parts.set(it.u, explode(it)); } catch (e) { console.warn(e); toast('Не удалось разобрать: ' + (userPrefab(it.id)?.title || PREFABS[it.id]?.nm || it.id)); return; } }
  const made = [];
  edit(() => {
    const out = [];
    for (const it of doc.items) {
      if (!parts.has(it.u)) { out.push(it); continue; }
      for (const p of parts.get(it.u)) { const n = { ...p, u: 'i' + (uidN++), seed: newSeed() }; out.push(n); made.push(n.u); }
    }
    doc.items = out; ED.sel = new Set(made);
  });
  toast(`Разобрано на части: ${made.length}. Отменить — Ctrl+Z`, 3500);
}
let lastMouse = null;
cv.addEventListener('pointermove', (e) => { lastMouse = e; });
function paste() {
  if (!clip || !clip.length) return;
  const p = lastMouse && groundAt(lastMouse); let cx = 0, cz = 0; for (const it of clip) { cx += it.x || 0; cz += it.z || 0; } cx /= clip.length; cz /= clip.length;
  const tx = p ? snapTo(p.x, 0.5) : cx + 1, tz = p ? snapTo(p.z, 0.5) : cz + 1;
  const copies = clip.map((it) => ({ ...clone(it), x: r2((it.x || 0) - snapTo(cx, 0.5) + tx), z: r2((it.z || 0) - snapTo(cz, 0.5) + tz), u: 'i' + (uidN++), seed: newSeed() }));
  edit(() => { doc.items.push(...copies); ED.sel = new Set(copies.map((c) => c.u)); });
}

// ================================================================== панель свойств
const TEX_LIST = [['', 'Как в зоне'], ...TEX_KEYS.map((k) => [k, TEX_NM[k] || k])];
function inp(obj, key, type, o = {}) {
  let el;
  const val = obj[key] ?? o.def ?? (type === 'num' ? 0 : '');
  const set = (v) => edit(() => { if (o.apply) o.apply(v); else obj[key] = v; }, o.panel !== false);
  if (type === 'num') { el = h('input', { type: 'number', step: o.step ?? 0.5 }); el.value = val; if (o.min != null) el.min = o.min; if (o.max != null) el.max = o.max; el.onchange = () => { let v = parseFloat(el.value); if (o.mixed && !isFinite(v)) return; if (!isFinite(v)) v = o.def ?? 0; if (o.min != null) v = Math.max(o.min, v); if (o.max != null) v = Math.min(o.max, v); set(r2(v)); }; }
  else if (type === 'text') { el = h('input', { type: 'text' }); el.value = val; el.onchange = () => set(el.value); }
  else if (type === 'bool') { el = h('input', { type: 'checkbox' }); el.checked = !!val; el.onchange = () => set(el.checked); }
  else if (type === 'color') { el = h('input', { type: 'color' }); el.value = typeof val === 'number' ? '#' + val.toString(16).padStart(6, '0') : (val || '#ffffff'); el.onchange = () => set(el.value); }
  else if (type === 'sel') { el = h('select'); for (const [v, nm] of o.list) { const op = h('option', { value: v }, nm); if (String(v) === String(val)) op.selected = true; el.append(op); } el.onchange = () => set(o.numeric ? parseFloat(el.value) : el.value); }
  return el;
}
const row = (label, ...els) => h('div', { cls: 'row' }, h('label', {}, label), ...els);
// компактный выбор из списка типов: выбранные стоят фишками (клик — убрать), новые добавляются из выпадающего списка
function pickChips(all, cur, set, none) {
  const box = h('div', { cls: 'chips pick' });
  for (const t of cur) { const c = h('span', { cls: 'chip on', title: 'Убрать' }, (all[t] || ROOM_TYPES[t] || t) + ' ×'); c.onclick = () => set(cur.filter((q) => q !== t)); box.append(c); }
  if (!cur.length && none) box.append(h('span', { cls: 'chip ghost' }, none));
  const left = Object.entries(all).filter(([t]) => !cur.includes(t));
  if (left.length) { const s = h('select', { cls: 'addsel' }); s.append(h('option', { value: '' }, '+ добавить')); for (const [t, nm] of left) s.append(h('option', { value: t }, nm)); s.onchange = () => { if (s.value) set([...cur, s.value]); }; box.append(s); }
  return box;
}
function renderRight() {
  if (ED.view === 'floor') { renderFloorRight(); return; }
  const el = $('right'); el.innerHTML = '';
  if (ED.build) { renderBuildRight(el); status(); return; }
  const L = selItems();
  if (L.length === 1) renderItem(el, L[0]);
  else if (L.length > 1) {
    el.append(h('h3', {}, `Выбрано: ${L.length}`));
    el.append(h('div', { cls: 'note' }, 'R — повернуть группу, стрелки — сдвинуть, Ctrl+D — копия, Del — удалить, Ctrl+C/V — копировать в другое место.'));
    el.append(h('div', { cls: 'row' }, h('button', { onclick: () => duplicate(1) }, 'Копия'), h('button', { onclick: () => rotateSel(90) }, 'Повернуть'), h('button', { onclick: delSel }, 'Удалить')));
    el.append(h('div', { cls: 'row' }, h('button', { cls: 'pri', onclick: selectionToPrefab }, 'Сохранить как префаб')), h('div', { cls: 'note' }, 'Выделенное станет одним своим префабом — его можно ставить в любые комнаты и править разом.'));
    { const n = L.filter((i) => i.k === 'prefab' || i.k === 'uprefab').length; if (n) el.append(h('div', { cls: 'row' }, h('button', { cls: 'pri', onclick: explodeSel }, `Разобрать префабы (${n})`))); }
    renderCommon(el, L);
  } else if (ED.door >= 0 && doc.doors[ED.door]) renderDoor(el, ED.door);
  else renderRoom(el);
  tidyPanel(el);
  status();
}
// настройки одной двери: место на стене, размер, вид запертой и открытой
function renderDoor(el, s) {
  const c = (doc.doorCfg && doc.doorCfg[s]) || {}, D = doorOf(s), len = s % 2 ? doc.d : doc.w;
  const set = (key) => ({ apply: (v) => doorCfgSet(s, key, v) });
  el.append(h('h3', {}, 'Дверь · ' + SIDE_NM[s]), h('button', { onclick: () => { ED.door = -1; buildOverlay(); renderRight(); } }, '← к настройкам комнаты'));
  el.append(h('h4', {}, 'Место и размер'));
  el.append(row('Сдвиг вдоль стены, м', inp(c, 'off', 'num', { step: 0.5, min: -(len / 2 - 1), max: len / 2 - 1, def: 0, ...set('off') }), h('small', { cls: 'note' }, s % 2 ? 'минус — к северу' : 'минус — к западу')));
  el.append(row('Ширина, м', inp(c, 'w', 'num', { step: 0.1, min: 1, max: Math.min(16, len - 1), def: 2.4, ...set('w') }), h('small', { cls: 'note' }, 'обычная 2,4')));
  el.append(row('Высота, м', inp(c, 'h', 'num', { step: 0.1, min: 1.8, max: 8, def: 2.7, ...set('h') }), h('small', { cls: 'note' }, doc.indoor ? 'не выше потолка' : 'для ворот и арки')));
  // низ проёма над полом (автор 2026-12-02): дверь на этаже здания-подъезда; под ней стена, за ней тамбур на той же высоте
  if (doc.indoor) {
    const Hr = doc.H || ZONES[doc.zone]?.ceilH || 3.2;
    el.append(row('Над полом, м', inp(c, 'y', 'num', { step: 0.05, min: 0, max: Math.max(0, r2(Hr - 1.9)), def: 0, apply: (v) => doorCfgSet(s, 'y', v > 0 ? v : '') }), h('small', { cls: 'note' }, 'низ проёма; 0 — у пола')));
    const lv = [...new Set(doc.items.filter((i) => i.k === 'building' && i.b).flatMap((i) => i.b.floors.map((_, f) => r2(floorY(i.b, f) + (+i.y || 0)))))].filter((v) => v > 0.5 && v < Hr - 1.8).sort((a, b) => a - b);
    if (lv.length) { const ch = h('div', { cls: 'chips' }); for (const v of lv) { const q = h('span', { cls: 'chip' + (Math.abs((+c.y || 0) - v) < 0.01 ? ' on' : '') }, v + ' м'); q.onclick = () => edit(() => doorCfgSet(s, 'y', v)); ch.append(q); } el.append(row('Полы этажей', ch, h('small', { cls: 'note' }, 'щелчок — дверь на этот этаж'))); }
    if (D.y > 0 && D.y + D.h > Hr) el.append(h('div', { cls: 'note warn' }, `Проём упирается в потолок — в игре высота ${r2(Hr - D.y)} м.`));
  }
  if (Math.abs(D.off - (+c.off || 0)) > 0.01) el.append(h('div', { cls: 'note warn' }, `Дверь упирается в угол — в игре сдвиг ${D.off} м.`));
  el.append(h('h4', {}, 'Запертая — пока идёт бой'));
  el.append(row('Вид', inp(c, 'closed', 'sel', { list: GATE_STYLES, ...set('closed') })));
  el.append(row('Показать запертыми', (() => { const cb = h('input', { type: 'checkbox', onchange: (e) => { ED.gates = e.target.checked; buildOverlay(); } }); cb.checked = ED.gates; return cb; })(), h('small', { cls: 'note' }, 'все двери комнаты')));
  el.append(h('h4', {}, 'Открытая'));
  el.append(row('Обрамление', inp(c, 'open', 'sel', { list: OPEN_STYLES, ...set('open') })));
  el.append(row('Эскалатор', inp(c, 'esc', 'sel', { list: [['', 'нет — обычная дверь'], ['down', 'вниз (в соседнюю комнату)'], ['up', 'вверх (в соседнюю комнату)']], ...set('esc') }), h('small', { cls: 'note' }, 'за дверью — шахта эскалатора; шагнёшь на ступени — переход. Ширина 2,4 — одна лента, 3+ — две')));
  // правила для генератора (tpl.js doorRulesOk): куда эта дверь может вести; поворачиваются вместе с комнатой
  el.append(h('h4', {}, 'Куда ведёт (генератор)'));
  el.append(row('Обязательная', inp(c, 'need', 'bool', { apply: (v) => doorCfgSet(s, 'need', v || '') }), h('small', { cls: 'note' }, 'комната встанет, только если с этой стороны есть проход')));
  el.append(row('Типы комнат', pickChips(Object.fromEntries(Object.entries(ROOM_TYPES).filter(([t]) => !['tut', 'transit'].includes(t))), c.to || [], (L) => edit(() => doorCfgSet(s, 'to', L.length ? L : '')), 'любые')));
  { const maps = Object.fromEntries(TPL.rooms.filter((t) => t.zone === doc.zone).map((t) => [t.name, (t.title || t.name) + (t.name === cur.name ? ' (эта)' : '')]));
    el.append(row('Карты', pickChips(maps, c.maps || [], (L) => edit(() => doorCfgSet(s, 'maps', L.length ? L : '')), Object.keys(maps).length ? 'любые' : 'любые (своих карт в зоне пока нет)'))); }
  el.append(row('Проход', inp(c, 'pass', 'sel', { list: [['', 'любой'], ['door', 'обычная дверь'], ['secret', 'тайная стена'], ['esc', 'эскалатор этажа']], ...set('pass') })));
  el.append(h('div', { cls: 'note' }, 'Несколько типов или карт — подойдёт любая из них. Карты: если сосед ещё не выбран, он будет одной из этих карт (если она подходит к его клетке по типу и дверям). Если правило выполнить нельзя, генератор ставит в клетку другую комнату.'));
  el.append(h('div', { cls: 'row' }, h('button', { onclick: () => edit(() => doorCfgSet(s, 'off', '')) }, 'По центру'), h('button', { onclick: () => edit(() => { if (doc.doorCfg) { doc.doorCfg[s] = null; if (!doc.doorCfg.some(Boolean)) delete doc.doorCfg; } }) }, 'Сбросить всё')));
  el.append(h('div', { cls: 'note' }, 'Зелёную дверь можно тащить мышью вдоль стены (шаг 0,5 м, с Alt — 0,1). Дороги прилипают к её середине. В игре дверь откроется, только если этаж ведёт в эту сторону; сдвиг и вид поворачиваются вместе с комнатой.'));
}
// картинка предмета из атласов автора (плакат, этикетка, табличка и экран метро): сетка миниатюр, щелчок — выбрать (поле pic).
// Подсвечена та, что сейчас на предмете; без выбора у предмета своя постоянная картинка по его номеру в комнате
function picPicker(it, set, items = [it]) {
  const S = picsOf(set); if (!S || !S.list.length) return [];
  const choice = i => i.pic != null ? +i.pic : picOf({ ps: picSeed(i.u) }, set);
  const mixed = items.some(i => choice(i) !== choice(it) || (i.pic == null) !== (it.pic == null));
  const cur = mixed ? null : choice(it);
  const box = h('div', {}); box.style.cssText = 'display:flex;flex-wrap:wrap;gap:3px;max-height:300px;overflow:auto;padding:2px;background:#0c0d10';
  for (const g of S.list) {
    const [a, i] = S.a === 'posters' ? posterRef(g) : [S.a, g], A = ATLAS[a]; if (!A || !A.rects[i]) continue;
    const [x, y, w, hh] = A.rects[i], k = Math.min(64 / w, 44 / hh, 1), c = h('canvas', { title: '№ ' + g });
    c.width = Math.max(8, Math.round(w * k)); c.height = Math.max(8, Math.round(hh * k)); c.getContext('2d').drawImage(A.img, x, y, w, hh, 0, 0, c.width, c.height);
    c.style.cssText = `cursor:pointer;image-rendering:pixelated;border:2px solid ${g === cur ? (it.pic != null ? '#5affd0' : '#c8a040') : 'transparent'}`;
    c.onclick = () => edit(() => { for (const i of items) i.pic = g; });
    box.append(c);
  }
  const tools = h('div', { cls: 'row' }, h('label', {}, 'Картинка'), h('span', { cls: 'note' }, mixed ? 'Разные' : it.pic != null ? '№ ' + it.pic : 'не выбрана (№ ' + cur + ' по номеру предмета)'));
  if (items.some(i => i.pic != null)) tools.append(h('button', { onclick: () => edit(() => { for (const i of items) delete i.pic; }) }, 'Сбросить'));
  return [tools, box];
}
// Одиночная панель и групповой инспектор используют одни определения полей.
// Для группы собираем описания без создания DOM и без записи значений по умолчанию.
const itemUI = { h, row, inp };
const commonLabels = {
  x: 'X', z: 'Z', r: 'Поворот °', y: 'Высота Y', low: 'Нижний уровень', s: 'Масштаб',
  w: 'Ширина', h: 'Высота', d: 'Глубина', tex: 'Текстура', col: 'Цвет', solid: 'Твёрдый',
};
function itemFields(it) {
  const fields = new Map();
  renderItem({ append() {} }, it, {
    h() {},
    inp(obj, key, type, o = {}) { return { obj, key, type, o }; },
    row(label, ...inputs) {
      for (const f of inputs) {
        if (!f) continue;
        const { obj, key, type, o } = f;
        const scope = o.scope || (obj === it ? '' : it.k);
        const shared = !scope && !(key === 'd' && it.k === 'light') && !(key === 'y' && it.k === 'patch') && commonLabels[key];
        const id = shared ? key : [scope || it.k, key, label].join(':');
        f.label = shared || ({ n0: 'Вещей от', n1: 'Вещей до', min: 'Уровень от', max: 'Уровень до' }[key] || label);
        f.name = scope ? scope + '.' + key : key;
        let v = obj[key] ?? o.def ?? (type === 'num' ? 0 : '');
        if (type === 'bool') v = !!v;
        if (type === 'sel') v = String(v === '' && !o.list.some(([a]) => a === '') ? o.list[0]?.[0] ?? '' : v);
        if (type === 'color') v = typeof v === 'number' ? '#' + v.toString(16).padStart(6, '0') : (v || '#ffffff').toLowerCase();
        f.value = v;
        fields.set(id, f);
      }
    },
  });
  return fields;
}
function renderCommon(el, items) {
  const maps = items.map(itemFields);
  el.append(h('h4', {}, 'Общие свойства'));
  for (const [id, first] of maps[0]) {
    const group = maps.map(m => m.get(id));
    const { type, label, value, name } = first;
    if (group.some(f => !f || f.type !== type || !!f.o.numeric !== !!first.o.numeric)) continue;
    const mixed = group.some(f => f.value !== value);
    const opts = { ...first.o, apply(v) {
      for (const { obj, key, o } of group) {
        if (o.apply) o.apply(v);
        else obj[key] = v;
      }
    } };
    if (type === 'num') {
      for (const { o } of group) {
        if (o.min != null) opts.min = Math.max(opts.min ?? -Infinity, o.min);
        if (o.max != null) opts.max = Math.min(opts.max ?? Infinity, o.max);
        opts.step = Math.min(opts.step ?? 0.5, o.step ?? 0.5);
      }
      if (opts.min > opts.max) continue;
      opts.mixed = mixed;
    }
    if (type === 'sel') {
      opts.list = opts.list.filter(([v]) => group.every(f => f.o.list.some(([a]) => a === v)));
      if (!opts.list.length) continue;
    }
    const input = inp({ value }, 'value', type, opts);
    input.dataset.field = name;
    const line = row(label, input);
    if (mixed) {
      line.classList.add('mixed');
      if (type === 'bool') { input.checked = false; input.indeterminate = true; }
      else if (type === 'sel') {
        const placeholder = new Option('Разные', '', true, true);
        placeholder.disabled = true;
        input.prepend(placeholder);
        input.selectedIndex = 0;
      } else if (type !== 'color') { input.value = ''; input.placeholder = 'Разные'; }
    }
    if (type === 'color') {
      const hex = h('input', { type: 'text', maxlength: 7, placeholder: mixed ? 'Разные' : '#RRGGBB', 'aria-label': label + ' HEX' });
      hex.value = mixed ? '' : input.value;
      hex.onchange = () => {
        const code = hex.value.trim().replace(/^#/, '');
        if (!/^[\da-f]{6}$/i.test(code)) { hex.value = mixed ? '' : input.value; return; }
        input.value = '#' + code;
        input.onchange();
      };
      line.append(hex);
    }
    for (const control of line.querySelectorAll('input[type=text],input[type=number]')) {
      const initial = control.value;
      control.onkeydown = e => {
        if (e.isComposing || !['Enter', 'Escape'].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') control.value = initial;
        control.blur();
      };
    }
    el.append(line);
  }
  if (!doc.prefabOf && doc.types?.length > 1) {
    const chips = h('div', { cls: 'chips pick' });
    for (const t of doc.types) {
      const count = items.filter(it => it.only?.includes(t)).length;
      const all = count === items.length;
      chips.append(h('button', { cls: 'chip' + (all ? ' on' : count ? ' partial' : ''), onclick: () => edit(() => {
        for (const it of items) {
          const types = (it.only || []).filter(v => v !== t);
          if (!all) types.push(t);
          if (types.length) it.only = types; else delete it.only;
        }
      }) }, (ROOM_TYPES[t] || t) + (count && !all ? ' · ' + count : '')));
    }
    el.append(row('Только для', chips));
  }
  const pic = items[0].k === 'prop' && PROPS[items[0].id]?.pic;
  if (pic && items.every(it => it.k === 'prop' && PROPS[it.id]?.pic === pic)) el.append(...picPicker(items[0], pic, items));
}
function renderItem(el, it, ui = itemUI) {
  const { h, row, inp } = ui, single = ui === itemUI;
  const nm = it.k === 'prop' ? (PROP_NM[it.id] || it.id) : it.k === 'prefab' ? (PREFABS[it.id]?.nm || it.id) : it.k === 'uprefab' ? (userPrefab(it.id)?.title || it.id) + ' (свой)' : it.k === 'model' ? (userModel(it.id)?.title || it.id) + (userModel(it.id)?.src === 'token' ? ' (вывеска)' : ' (модель)') : { mesh: it.roof ? 'Деталь крыши' : 'Деталь', enemy: 'Враг', boss: 'Босс', player: 'Старт игрока', exit: 'Выход', vendor: 'Продавец', light: 'Лампа', label: 'Надпись', box: 'Блок', wall: 'Стена', patch: 'Пол', terrain:it.trail?'Лесная тропа':'Рельеф', water: 'Вода', nogo: 'Запретная зона', range: 'Зона стрельбища', cutzone: 'Триггер катсцены', deck: 'Настил', road: 'Дорога', building: 'Здание', station: 'Станция Убежища', resident: 'Жилец Убежища', patron: 'Посетитель', crowd: 'Толпа', barman: 'Бармен', lootzone: 'Зона лута', hubline: 'Поезд Убежища', blocker: 'Блокатор пути' }[it.k];
  el.append(h('h3', {}, nm), h('button', { onclick: () => { ED.sel.clear(); drawSel(); renderRight(); } }, '← к настройкам комнаты'));
  el.append(h('h4', {}, 'Место'));
  el.append(row('X / Z', inp(it, 'x', 'num', { step: 0.5 }), inp(it, 'z', 'num', { step: 0.5 })));
  if (!['patch', 'water', 'nogo', 'deck', 'cutzone', 'range', 'exitzone'].includes(it.k)) el.append(row('Поворот °', inp(it, 'r', 'sel', { list: (FREE_ROT.test(it.id || '') || it.k === 'terrain' || it.k === 'model' || ![0, 90, 180, 270].includes(it.r || 0) ? Array.from({ length: 24 }, (_, i) => i * 15) : [0, 90, 180, 270]).map((a) => [a, a + '°']), numeric: true, def: 0 })));
  if (['prop', 'box', 'light', 'label', 'mesh', 'prefab', 'uprefab', 'wall', 'model'].includes(it.k)) el.append(row(it.k === 'mesh' ? 'Сдвиг по Y' : 'Высота Y', inp(it, 'y', 'num', { step: 0.05, min: -60, def: it.k === 'light' ? (doc.indoor ? 2.9 : 3.2) : 0 })));
  // нижний уровень: под настилом эстакады или моста — декорация (без физики и навигации)
  if (['prop', 'box', 'light', 'label', 'prefab', 'uprefab', 'wall', 'patch', 'water', 'model'].includes(it.k)) el.append(row('Нижний уровень', inp(it, 'low', 'bool', { def: false }), h('small', { cls: 'note' }, `опустить на глубину ${doc.below > 0 ? doc.below : 8} м — декорация под мостом`)));
  // предмет только для типа комнаты (автор): автоматы — если клетке выпали «Автоматы» и т.п.; иначе их нет
  if (single && !doc.prefabOf && (doc.types || []).length > 1) {
    el.append(row('Только для', pickChips(Object.fromEntries(doc.types.map((t) => [t, ROOM_TYPES[t] || t])), it.only || [], (L) => edit(() => { if (L.length) it.only = L; else delete it.only; }), 'всегда')));
    el.append(h('div', { cls: 'note' }, 'Ничего не выбрано — предмет есть всегда. Выбран тип — предмет появится, только если комнате выпал этот тип.'));
  }
  const K = it.k;
  if (K === 'building') {
    const b = it.b || {}, rooms = (b.floors || []).reduce((s, f) => s + f.rooms.length, 0);
    el.append(h('div', { cls: 'note' }, `Этажей: ${(b.floors || []).length} · комнат: ${rooms} · дверей и окон: ${(b.ops || []).length} · лестниц: ${(b.stairs || []).length}`));
    el.append(h('div', { cls: 'row' }, h('button', { cls: 'pri', onclick: () => enterBuild(it.u) }, 'Строить ▶')));
    if (it.b) el.append(row('Прятать верх', inp(it.b, 'hide', 'bool', { def: true })), h('small', { cls: 'note' }, 'этажи выше игрока и крыша прячутся, когда он внутри. Выключите, если здание — сама комната (подъезд): иначе пропадают потолки'));
    el.append(h('div', { cls: 'note' }, 'Стройка: комнаты рамкой, двери и окна щелчком по стене, лестницы на этаж выше, покраска стен и пола, крыша, фасад и обстановка у стен.'));
  }
  if (K === 'model') {
    const M = userModel(it.id);
    el.append(row('Масштаб', inp(it, 's', 'num', { step: 0.1, min: 0.05, max: 50, def: 1 }), h('small', { cls: 'note' }, M ? `${(M.size || []).map((v) => (+v * (+it.s || 1)).toFixed(2)).join(' × ')} м` : 'файл модели не найден')));
    el.append(row('Твёрдая', inp(it, 'solid', 'bool', { def: true }), h('small', { cls: 'note' }, 'невидимая коробка по габариту: не пройти, пули упираются')));
    if (single && M) {
      const btns = h('div', { cls: 'row' });
      if (M.src === 'token') btns.append(h('button', { cls: 'pri', onclick: () => openTokenImport(M) }, 'Настроить вывеску…'));
      else btns.append(h('button', { onclick: () => openModelImport(M) }, 'Высота, твёрдость…'));
      btns.append(h('button', { onclick: async () => { if (!confirm(`Удалить «${M.title || M.name}» из моделей? Её копии в комнатах исчезнут. Файл уедет в data/_trash.`)) return; await del(`rooms/model/${M.name}.json`); await loadTemplates(); TH.cache.delete('m:' + M.name); shellKey = ''; syncScene(); renderPal(); renderRight(); } }, 'Удалить модель'));
      el.append(btns, h('div', { cls: 'note' }, 'Модель одна на все комнаты: правка вывески обновит все её копии.'));
    }
  }
  if (K === 'prop') {
    const d = PROPS[it.id];
    el.append(row('Масштаб', inp(it, 's', 'num', { step: 0.05, min: 0.3, max: 3, def: 1 })));
    el.append(h('div', { cls: 'note' }, `Габарит ${d.w}×${d.d}×${d.h} м${d.hp ? ', ломается' : ', не ломается'}${d.dyn ? ', двигается от попаданий' : ''}.`));
    if (d.hp) el.append(row('Неразрушаемый', inp(it, 'nobreak', 'bool', { apply: (v) => { if (v) it.nobreak = true; else delete it.nobreak; } }), h('small', { cls: 'note' }, 'пули и взрывы его не ломают: машина не взорвётся')));
    if (CONTAINERS[it.id]) el.append(row('Тайник %', inp(it, 'chest', 'num', { step: 0.05, min: 0, max: 1, def: 0, apply: (v) => { if (v > 0) it.chest = v; else delete it.chest; } }), h('small', { cls: 'note' }, '0 — обычный, 1 — всегда с хабаром')));
    if (single && d.pic) el.append(...picPicker(it, d.pic));
    if (it.id === 'bar_shelf') el.append(row('Неон полок', inp(it, 'neon', 'sel', { list: [['', 'по номеру предмета'], ['pink', 'розовый'], ['cyan', 'голубой'], ['violet', 'фиолетовый']] })));
    if (PROPS[it.id]?.emit) el.append(row('Без звука', inp(it, 'mute', 'bool')));   // гудящие и шумящие предметы (сервер, генератор, холодильник…)
    if (it.id==='tent') el.append(row('Цвет', inp(it,'model','sel',{list:[['','Авто'],...tentColors]})));
    if (PROPS[it.id]?.ks) el.append(row('Модель', inp(it, 'model', 'sel', { list: [['', 'Случайная (по зерну)'], ...CAR_MODELS] })), h('div', { cls: 'note' }, 'Машина Quaternius. «Случайная» — по зерну элемента; «Вариант» в префабах её тоже перемешивает.'));
    if (it.id === 'pedestal') el.append(row('Сокровище', inp(it, 'tag', 'bool', { apply: (v) => { if (v) it.tag = 'treasure'; else delete it.tag; } })));
    if (it.id === 'nest') el.append(row('Живое гнездо', inp(it, 'tag', 'bool', { apply: (v) => { if (v) it.tag = 'nest'; else delete it.tag; } }), h('small', { cls: 'note' }, 'рожает врагов')));
  }
  if (K === 'prefab') {
    const P = PREFABS[it.id], options = it.o || {};
    for (const o of P.opts) el.append(row(o.nm, inp(options, o.key, o.type, { ...o, scope: 'o', apply: v => { (it.o ||= {})[o.key] = v; } })));
    el.append(row('Вариант', h('button', { onclick: () => edit(() => { it.seed = newSeed(); }) }, 'Перемешать')), h('div', { cls: 'note' }, 'Вариант меняет случайные детали префаба (цвета, мусор, какой гараж открыт).'));
    el.append(h('div', { cls: 'row' }, h('button', { onclick: () => ownPrefab(it) }, 'Сделать своим префабом')), h('div', { cls: 'note' }, 'Копия встроенного префаба как вашего: правите один раз — меняются все его копии в ваших комнатах. Хрущёвки генератора остаются прежними.'));
    el.append(h('div', { cls: 'row' }, h('button', { cls: 'pri', onclick: explodeSel }, 'Разобрать на части')), h('div', { cls: 'note' }, 'Префаб станет отдельными стенами, блоками, предметами, светом и деталями — правьте каждую. Настройки префаба после этого пропадут. Отменить — Ctrl+Z.'));
  }
  if (K === 'uprefab') {
    el.append(h('div', { cls: 'row' }, h('button', { cls: 'pri', onclick: () => editPrefab(it.id) }, 'Править префаб'), h('button', { onclick: explodeSel }, 'Разобрать на части')));
    el.append(row('Вариант', h('button', { onclick: () => edit(() => { it.seed = newSeed(); }) }, 'Перемешать')));
    el.append(h('div', { cls: 'note' }, 'Свой префаб: правка меняет все его копии во всех комнатах. «Разобрать» — только эту копию, на отдельные части.'));
  }
  if (K === 'enemy') {
    const z = ZONES[doc.zone];
    const list = [['', 'Любой из зоны'], ...[...new Set(z.enemies)].map((t) => [t, (ENEMY_DEFS[t]?.nm || t) + ' (зона)']), ...Object.keys(ENEMY_DEFS).filter((t) => !z.enemies.includes(t) && !ENEMY_DEFS[t].ally).map((t) => [t, ENEMY_DEFS[t].nm])];
    el.append(row('Кто', inp(it, 'type', 'sel', { list })));
    el.append(row('Поза', inp(it, 'pose', 'sel', { list: POSES })));
    el.append(row('Элита', inp(it, 'elite', 'bool')));
    el.append(row('Волна', inp(it, 'wave', 'sel', { list: [[0, 'Сразу'], [1, '1 (арена)'], [2, '2 (арена)'], [3, '3 (арена)']], numeric: true })));
    el.append(h('div', { cls: 'note' }, 'Враги появляются в боевых комнатах. «Сразу» — при входе; номера волн работают на аренах и в мутаторе.'));
  }
  if (K === 'boss') el.append(row('Кто', inp(it, 'id', 'sel', { list: [['', 'Босс зоны (' + (BOSSES[ZONES[doc.zone].boss]?.nm || '') + ')'], ...Object.entries(BOSSES).filter(([k]) => k !== 'architect').map(([k, b]) => [k, b.nm])] })), h('div', { cls: 'note' }, 'В финальной зоне маршрута всегда Архитектор. Центр 8×8 м держите свободным.'));
  if (K === 'exit') el.append(row('Куда', inp(it, 'kind', 'sel', { list: [['evac', 'Эвакуация'], ['next', 'Следующая зона'], ['alt', 'Запасная зона']] })), h('div', { cls: 'note' }, 'Место, где игра сама поставит зону выхода в комнате босса, если своих «Зон выхода» в комнате нет. Стрелка смотрит наружу.'));
  if (K === 'exitzone') {
    el.append(row('Что делает', inp(it, 'act', 'sel', { list: [['evac', 'Эвакуация из рейда'], ['zone', 'Переход в зону'], ['back', 'Назад, откуда пришла'], ['boss', 'К боссу (служебный ход точки)']] })));
    if (it.act === 'boss') el.append(h('div', { cls: 'note' }, 'Для комнаты «Точка высадки»: сразу в комнату босса этажа. Открыта, когда дилемма точки решена (поле «Открыта» не важно). Нет такой зоны в комнате точки — игра поставит её сама у глухой стены.'));
    if (it.act === 'zone') el.append(row('Куда', inp(it, 'to', 'sel', { list: [['', 'Следующая дорога (по порядку)'], ...ZONE_IDS.filter((z) => !ZONES[z].hub).map((z) => [z, ZONES[z].nm])] })));
    el.append(row('Открыта', inp(it, 'when', 'sel', { list: [['boss', 'После босса этажа'], ['clear', 'Комната зачищена'], ['always', 'Всегда']] })),
      row('Подсказка', inp(it, 'label', 'text')), row('Метка на полу', inp(it, 'mark', 'bool', { def: true })),
      row('Высота пола', inp(it, 'y', 'num', { step: 0.1 })), row('Размер', inp(it, 'w', 'num', { step: 0.5, min: 0.5 }), inp(it, 'd', 'num', { step: 0.5, min: 0.5 })),
      h('div', { cls: 'note' }, 'Санко встаёт в зону, появляется подсказка, E. «Следующая дорога» берёт соседние зоны маршрута по очереди: две такие зоны в комнате — две ветки. «Назад» из первой зоны рейда ведёт домой. Подсказка пустая — игра пишет сама. Если в комнате босса есть хоть одна своя зона, игра свои не ставит.'));
  }
  // клуб (crowd.js)
  const mdl = [['', 'случайный'], ...PATRON_MODELS.map((m) => [m, PATRON_NM[m] || m])], acts = Object.entries(PATRON_ACTS);
  if (K === 'patron') el.append(row('Кто', inp(it, 'model', 'sel', { list: mdl })), row('Занят', inp(it, 'act', 'sel', { list: acts })),
    ...(it.act === 'sit' ? [row('Сиденье, м', inp(it, 'seat', 'num', { step: 0.05, min: 0, max: 1.5, def: 0.45 }))] : []), row('Высота пола', inp(it, 'y', 'num', { step: 0.1 })),
    h('div', { cls: 'note' }, 'Стоит здесь лицом по стрелке. «Сидит» — сиденье на заданной высоте (диван 0,45, пуф 0,4, барный табурет 0,8). Болтающие рядом (до 2,2 м) говорят друг с другом по очереди. Без диалога, урона не получает; в бою пригибается.'));
  if (K === 'crowd') el.append(row('Человек', inp(it, 'n', 'num', { step: 1, min: 0, max: 30, def: 6 })), row('Заняты', inp(it, 'act', 'sel', { list: acts.filter(([k]) => k !== 'sit') })),
    row('Размер', inp(it, 'w', 'num', { step: 0.5, min: 1 }), inp(it, 'd', 'num', { step: 0.5, min: 1 })), row('Высота пола', inp(it, 'y', 'num', { step: 0.1 })),
    h('div', { cls: 'note' }, 'Люди встают вразброс по прямоугольнику, модели и оттенки одежды случайные. Танцуют лицом по стрелке. Если в комнате есть посетители или толпа, клуб сам никого не расставляет (толпа на 0 человек — пустой клуб).'));
  if (K === 'lootzone') el.append(row('Вещей', inp(it, 'n0', 'num', { step: 1, min: 0, max: 12, def: 1 }), inp(it, 'n1', 'num', { step: 1, min: 0, max: 12, def: 2 })), row('Что', inp(it, 'tag', 'sel', { list: LOOT_TAGS })),
    row('Шанс', inp(it, 'chance', 'num', { step: 0.05, min: 0, max: 1, def: 1 })), row('Размер', inp(it, 'w', 'num', { step: 0.1, min: 0.2 }), inp(it, 'd', 'num', { step: 0.1, min: 0.2 })), row('Высота, м', inp(it, 'y', 'num', { step: 0.1 })),
    h('div', { cls: 'note' }, 'Вещи появляются в прямоугольнике один раз за рейд, от «Вещей» до второго числа, с этим шансом. «Высота» — на чём стоит зона: 0 — пол, значение — поверхность на этой высоте (столешница, полка): лут ляжет туда, а вне поверхности — на пол. При размещении зона сама встаёт на поверхность под центром — Ctrl, чтобы остаться на полу; поднять готовую — PgUp/PgDn или зелёная стрелка. Сломают опору — вещь упадёт. «Что» — уклон набора, зона комнаты добавляет свой. Если в комнате нет ни одной зоны, игра иногда кладёт пару вещей на случайный стол сама. Вещь на полу: навести прицел — выноска с моделью и названием, E — подобрать.'));
  if (K === 'barman') el.append(row('Высота пола', inp(it, 'y', 'num', { step: 0.1 })), h('div', { cls: 'note' }, 'Девушка-медик за стойкой лицом по стрелке. E — бар: шесть свежих напитков по 1–3 банки, у свежего действие ×3 и бонус на минуту. Без этой точки бармен встаёт сам за самой длинной барной стойкой клуба.'));
  if (K === 'vendor') el.append(row('Товар', inp(it, 'kind', 'sel', { list: [['shop', 'Лавка'], ['wshop', 'Оружие']] })), h('div', { cls: 'note' }, 'Продавец-андроид встанет здесь лицом по стрелке. Прилавок ставьте сами или префабом.'));
  if (K === 'light') {
    el.append(row('Цвет', inp(it, 'col', 'color')), row('Яркость', inp(it, 'i', 'num', { step: 0.1, min: 0, max: 5, def: 1.6 })), row('Дальность', inp(it, 'd', 'num', { step: 0.5, min: 1, max: 30, def: 10 })));
    el.append(row('Мерцает', inp(it, 'flicker', 'bool')), row('Плафон', inp(it, 'fixture', 'sel', { list: [['', 'Нет'], ['ceiling_lamp', 'Потолочная лампа'], ['hanging_bulb', 'Лампочка на проводе']] })));
  }
  if (K === 'label') { el.append(row('Текст', inp(it, 'text', 'text')), row('Ширина', inp(it, 'pw', 'num', { step: 0.1, min: 0.2, def: 2 })), row('Высота', inp(it, 'ph', 'num', { step: 0.05, min: 0.1, def: 0.4 })), row('Буквы', inp(it, 'fg', 'color')), row('Фон', inp(it, 'bg', 'color'))); }
  if (K === 'mesh') { el.append(row('Текстура', inp(it, 'tex', 'sel', { list: TEX_LIST })), row('Оттенок', inp(it, 'col', 'color'))); el.append(h('div', { cls: 'note' }, it.roof ? 'Часть крыши дома: в игре прячется, когда героиня внутри. Форму не меняет — двигайте, поворачивайте, удаляйте.' : 'Готовая форма из префаба (колесо, тент, окно, скос). Форму не меняет — двигайте, поворачивайте, удаляйте или замените блоком.')); }
  if (K === 'box') { el.append(row('Ш × В × Г', inp(it, 'w', 'num', { step: 0.1, min: 0.05 }), inp(it, 'h', 'num', { step: 0.1, min: 0.05 }), inp(it, 'd', 'num', { step: 0.1, min: 0.05 })), row('Текстура', inp(it, 'tex', 'sel', { list: TEX_LIST })), row('Оттенок', inp(it, 'col', 'color')), row('Твёрдый', inp(it, 'solid', 'bool', { def: true })), row('Невидимый', inp(it, 'hide', 'bool', { def: false }))); }
  if (K === 'wall') {
    el.append(row('Длина', inp(it, 'len', 'num', { step: 0.5, min: 0.5 })), row('Высота', inp(it, 'h', 'num', { step: 0.1, min: 0, def: 0 }), h('small', { cls: 'note' }, '0 — до потолка')), row('Толщина', inp(it, 't', 'num', { step: 0.05, min: 0.05, def: 0.2 })));
    el.append(row('Текстура', inp(it, 'tex', 'sel', { list: TEX_LIST })), row('Оттенок', inp(it, 'col', 'color')));
    el.append(h('h4', {}, 'Проёмы'));
    if (single) (it.gaps ||= []).forEach((g, i) => el.append(h('div', { cls: 'gap' }, 'от центра', inp(g, 'at', 'num', { step: 0.5 }), 'ш', inp(g, 'w', 'num', { step: 0.1, min: 0.5 }), 'в', inp(g, 'h', 'num', { step: 0.1, min: 0.3 }), 'низ', inp(g, 'y', 'num', { step: 0.1, min: 0, def: 0 }), h('button', { onclick: () => edit(() => it.gaps.splice(i, 1)) }, '✕'))));
    el.append(h('div', { cls: 'row' }, h('button', { onclick: () => edit(() => it.gaps.push({ at: 0, w: 1.2, h: 2.1, y: 0 })) }, '+ дверь'), h('button', { onclick: () => edit(() => it.gaps.push({ at: 0, w: 1.2, h: 1.2, y: 0.9 })) }, '+ окно')));
    el.append(h('div', { cls: 'note' }, 'Дверь 1,1–1,3 × 2,1 м. «Низ» больше нуля — окно с подоконником.'));
  }
  if (K === 'patch') el.append(row('Размер', inp(it, 'w', 'num', { step: 0.5, min: 0.5 }), inp(it, 'd', 'num', { step: 0.5, min: 0.5 })), row('Текстура', inp(it, 'tex', 'sel', { list: TEX_LIST.slice(1) })), row('Слой', inp(it, 'y', 'sel', { list: [[LAYER.path, 'Дорожка 0,012'], [LAYER.rut, 'Колея, грядка 0,016'], [LAYER.line, 'Разметка 0,018'], [LAYER.decal, 'Пятно, коврик 0,03']], numeric: true })), h('div', { cls: 'note' }, 'Два пола на одном слое мерцают — пересекающиеся разносите по слоям.'));
  if(K==='terrain'){
    el.append(row('Размер, м',inp(it,'w','num',{min:.5,step:.5}),inp(it,'d','num',{min:.5,step:.5})));
    if(!it.trail)el.append(row('Высота, м',inp(it,'rise','num',{min:-10,max:12,step:.25})),row('Ширина склона, м',inp(it,'rim','num',{min:.25,max:40,step:.25})));
  }
  if(K==='water' && it.bank){
    el.append(row('Мелководье',inp(it,'ford','bool')));
    const h=it.w>=it.d;
    if(!+it.falls)el.append(row('Течение',inp(it,'flow','sel',{numeric:true,def:1,list:[[1,h?'На восток':'На юг'],[-1,h?'На запад':'На север']]})));
    el.append(row('Второй рукав',inp(it,'fork','sel',{numeric:true,def:0,list:[[0,'Нет'],[-1,h?'На север':'На запад'],[1,h?'На юг':'На восток']]})));
  }
  if(K==='water' && it.bank)el.append(row('Обрыв',inp(it,'cliff','sel',{numeric:true,list:[[0,'Нет'],[-1,it.w>=it.d?'Север':'Запад'],[1,it.w>=it.d?'Юг':'Восток'],[2,'Оба берега']]})),row('Изгиб, м',inp(it,'bend','num',{min:0,step:.25})),row('Водопад',inp(it,'falls','sel',{numeric:true,list:[[0,'Нет'],[-1,it.w>=it.d?'Запад':'Север'],[1,it.w>=it.d?'Восток':'Юг']]})));
  if (K === 'water') el.append(row('Откос реки, м', inp(it,'bank','num',{min:0,max:4,step:.25})),row('Размер', inp(it, 'w', 'num', { step: 0.5, min: 0.5 }), inp(it, 'd', 'num', { step: 0.5, min: 0.5 })), row('Непроходимая', inp(it, 'block', 'bool')));
  if (K === 'road') {
    el.append(row('Профиль', inp(it, 'profile', 'sel', { list: Object.entries(ROAD_PROFILES).map(([k, p]) => [k, p.nm]) })));
    el.append(row('Полос', inp(it, 'lanes', 'num', { step: 2, min: 0, max: 8, def: 0 }), h('small', { cls: 'note' }, '0 — как в профиле')));
    el.append(row('Тротуар', inp(it, 'side', 'sel', { list: [['', 'как в профиле'], ['0', 'нет'], ['1.5', '1,5 м'], ['2.5', '2,5 м'], ['3.5', '3,5 м'], ['5', '5 м']] })));
    el.append(row('Фонари', inp(it, 'lamps', 'bool', { def: true })), row('Урны у фонарей', inp(it, 'bins', 'bool')), row('Зебры и стоп-линии', inp(it, 'cross', 'bool', { def: true })), row('Светофоры', inp(it, 'lights', 'bool', { def: true })));
    el.append(row('Машины у бордюра', inp(it, 'park', 'num', { step: 0.1, min: 0, max: 1, def: 0 }), h('small', { cls: 'note' }, '0 — нет, 1 — все места')));
    el.append(row('Заслон на глухом конце', inp(it, 'block', 'bool'), h('small', { cls: 'note' }, 'конец у края без двери: блоки поперёк, за краем брошенные машины')));
    el.append(h('h4', {}, 'Точки (от начала дороги)'));
    if (single) (it.pts ||= []).forEach((p, i) => el.append(h('div', { cls: 'gap' }, `${i + 1}`, 'x', inp(p, 0, 'num', { step: 0.5 }), 'z', inp(p, 1, 'num', { step: 0.5 }), it.pts.length > 2 ? h('button', { onclick: () => edit(() => it.pts.splice(i, 1)) }, '✕') : '')));
    el.append(h('div', { cls: 'row' }, h('button', { onclick: () => edit(() => { const a = it.pts[it.pts.length - 1] || [0, 0], b = it.pts[it.pts.length - 2] || [a[0] - 10, a[1]]; const dx = Math.sign(a[0] - b[0]) * 10, dz = Math.sign(a[1] - b[1]) * 10; it.pts.push([a[0] + dx, a[1] + dz]); }) }, '+ точка')));
    el.append(h('div', { cls: 'note' }, 'Дорога идёт по прямым с поворотами 90°. Перекрёстки, Т-стыки, повороты, зебры, бордюры и фонари строятся сами — и с другими дорогами тоже. Конец у двери прилипает к её середине: дорога выходит в соседнюю комнату.'));
  }
  if (K === 'deck') el.append(row('Размер', inp(it, 'w', 'num', { step: 0.5, min: 1 }), inp(it, 'd', 'num', { step: 0.5, min: 1 })), row('Плита снизу', inp(it, 'slab', 'bool', { def: true })), row('Плита', inp(it, 'tex', 'sel', { list: TEX_LIST })), h('div', { cls: 'note' }, 'Есть настил — пол в комнате только на настилах. За краем пусто до нижнего уровня, по краю — невидимый бортик. Двери ставьте на настил. Префабы «Эстакада» и «Мост» кладут свой настил сами.'));
  if (K === 'blocker') el.append(row('Ш × Г', inp(it, 'w', 'num', { step: 0.5, min: 0.1 }), inp(it, 'd', 'num', { step: 0.5, min: 0.1 })), row('Высота', inp(it, 'h', 'num', { step: 0.5, min: 0.5, max: 20, def: 3 })), h('div', { cls: 'note' }, 'В игре не видно. Не пускает героиню и врагов (враги обходят по навигации). Пули, гранаты и камера проходят насквозь.'));
  if (K === 'nogo') el.append(row('Размер', inp(it, 'w', 'num', { step: 0.5, min: 0.5 }), inp(it, 'd', 'num', { step: 0.5, min: 0.5 })), h('div', { cls: 'note' }, 'Враги, босс и волны, попавшие сюда, выносятся к центру комнаты (вода у причала, крыша, обрыв).'));
  if (K === 'radio') el.append(
    row('Что играет', inp(it, 'key', 'sel', { list: Object.entries(RADIO_KEYS).filter(([k]) => !k || PLAYLIST[k]) })),
    row('Звук', inp(it, 'tone', 'sel', { list: [['radio', 'приёмник (узкая полоса)'], ['clean', 'чистый (колонка)']] })),
    row('Высота', inp(it, 'y', 'num', { step: 0.1, min: 0, max: 12, def: 1 })),
    row('Громкость', inp(it, 'vol', 'num', { step: 0.1, min: 0, max: 3, def: 1 })),
    row('В полную силу, м', inp(it, 'ref', 'num', { step: 0.5, min: 0.5, max: 40, def: 4 })),
    row('Эхо', inp(it, 'rev', 'num', { step: 0.1, min: 0, max: 2, def: 0.6 })),
    h('div', { cls: 'note' }, 'Музыка звучит из этой точки: дальше круга — тише, эхо — по акустике зоны (в метро гулко). В комнате без радио музыка обычная. «Что играет» — своя подборка в этой комнате, иначе — музыка зоны. Несколько радио в комнате играют одно и то же.'));
  if (K === 'range') el.append(row('Размер',inp(it,'w','num',{step:.5,min:.5}),inp(it,'d','num',{step:.5,min:.5})),row('Высота зоны',inp(it,'h','num',{step:.5,min:1,def:3})),row('Высота пола',inp(it,'y','num',{step:.1,def:0})));
  if (K === 'cutzone') el.append(row('Катсцена', inp(it, 'cut', 'text')), row('Размер', inp(it, 'w', 'num', { step: 0.5, min: 0.5 }), inp(it, 'd', 'num', { step: 0.5, min: 0.5 })), h('div', { cls: 'note' }, 'Имя катсцены из редактора катсцен (index.html?cuted=1). Санко заходит в зону — катсцена играет, если подходит её условие; «один раз» — тоже её настройка. В игре зона не видна.'));
  if (K === 'resident') el.append(row('Кто', inp(it, 'id', 'sel', { list: HUB_NPC.map(([id]) => [id, RESIDENTS[id]]) })),
    row('Ходит', inp(it, 'walk', 'sel', { list: WALK_MODES, def: walkOf(it.id, null) })),
    walkOf(it.id, it.walk) === 'zone' ? row('Радиус, м', inp(it, 'wr', 'num', { step: 0.5, min: 1.5, max: 20, def: 4 })) : '', h('div', { cls: 'note' }, 'Жилец встаёт сюда и смотрит по повороту. Если точки нет — стоит за своей станцией. Появляется, только когда живёт в Убежище.'));
  if (K === 'station') el.append(row('Модуль', inp(it, 'id', 'sel', { list: MODULES.map((M) => [M.id, M.nm]) })), h('div', { cls: 'note' }, 'E — своё дело станции (склад, карта, торговля); не построена — экран «Улучшения». Если у станции есть жилец (Фитиль — Оружейная, Латка — Фабрикатор, Шустрила — Ящик Мусорщиц), он встаёт прямо сюда, лицом по повороту, и с ним говорят. Точка «Жилец» — если нужно поставить его в другом месте.'));
  if (K === 'hubline') el.append(row('Линия', inp(it, 'role', 'sel', { list: [['raid', 'Поезд в рейд — встаёт здесь'], ['far', 'Поезд проходит вдалеке'], ['parked', 'Стоящий вагон']] })), row('Длина пути, м', inp(it, 'len', 'num', { step: 1, min: 12, max: 300, def: 130 })), h('div', { cls: 'note' }, 'Состав идёт вдоль стрелки. Рельсы под ним — префаб «Путь метро» (с тоннелями в торцах). Тот же состав, что ходит по метро в рейдах.'));
  // Убежище: элемент виден только при нужном уровне модуля
  if (doc.zone === HUB_ZONE && !['station', 'hubline', 'player', 'resident'].includes(K)) {
    const rq = it.req || {};
    const sel = inp(rq, 'm', 'sel', { scope: 'req', list: [['', 'всегда'], ...MODULES.map(M => [M.id, M.nm])],
      apply: v => { if (!v) delete it.req; else it.req = { min: 1, ...it.req, m: v }; } });
    const num = (key, def) => inp(rq, key, 'num', { scope: 'req', step: 1, min: 0, max: 3, def, apply: v => { rq[key] = Math.trunc(v); } });
    el.append(h('h4', {}, 'Убежище'), row('Виден, когда', sel), it.req ? row('Уровень от / до', num('min', 0), num('max', 3)) : null,
      h('div', { cls: 'note' }, 'Например: кровать — «Уголок Санко» от 2, матрас — до 1. Что видно сейчас — «Предпросмотр уровней» в настройках комнаты.'));
  }
  el.append(h('div', { cls: 'row' }, h('button', { onclick: () => duplicate(1) }, 'Копия'), h('button', { onclick: delSel }, 'Удалить')));
}
function renderRoom(el) {
  const z = ZONES[doc.zone];
  if (doc.prefabOf) {
    el.append(h('h3', {}, 'Префаб'), row('Название', inp(doc, 'title', 'text')), h('div', { cls: 'note' }, `Файл: prefab/${doc.prefabOf}. Точка (0, 0) — место, за которое префаб ставится и вокруг которого поворачивается.`));
    el.append(h('div', { cls: 'row' }, h('button', { cls: 'pri', onclick: saveRoom }, 'Сохранить префаб'), ED.back ? h('button', { onclick: backToRoom }, '← Назад в комнату') : null));
    el.append(h('div', { cls: 'note' }, `Частей: ${doc.items.length}. Поставить его в комнату — палитра «Префабы» → «Мои префабы».`));
    return;
  }
  el.append(h('h3', {}, 'Комната'));
  el.append(row('Название', inp(doc, 'title', 'text')));
  el.append(row('Заменяет', inp(doc, 'replaces', 'sel', { list: [['', 'Ничего — отдельная комната'], ...layoutNames(doc.zone).map((n) => [n, 'планировку «' + n + '»'])] })));
  if (doc.replaces) el.append(h('div', { cls: 'note keep' }, `Это ваша версия планировки генератора «${doc.replaces}»: игра строит её везде, где выбрала бы «${doc.replaces}». Тип и вес для неё не важны. Шанс, «за этаж», «дверей мин.» и «ведёт в» работают: если они не пускают её в клетку, генератор берёт туда другую планировку.`));
  const fn = h('input', { type: 'text', placeholder: 'латиницей, из названия' }); fn.value = cur.name; fn.onchange = () => { cur.name = fn.value.trim().toLowerCase(); lsSet('ed_room', { cur, doc }); };
  el.append(row('Файл', fn));
  el.append(row('Зона', inp(doc, 'zone', 'sel', { list: ALL_ZONES.map((k) => [k, ZONES[k].nm]), apply: (v) => { doc.zone = v; cur.zone = v; } })));
  if (doc.zone === HUB_ZONE) {
    const s = h('select'); for (const [v, n] of [['start', 'как в начале игры'], ['0', 'всё — не построено'], ['1', 'всё 1-го уровня'], ['2', 'всё 2-го уровня'], ['3', 'всё 3-го уровня']]) { const o = h('option', { value: v }, n); if (String(ED.hubLv ?? 'start') === v) o.selected = true; s.append(o); }
    s.onchange = () => { ED.hubLv = s.value; shellKey = ''; syncScene(); };
    el.append(h('h4', {}, 'Убежище — главное меню'), row('Предпросмотр уровней', s),
      h('div', { cls: 'note' }, `Это депо, в котором начинается игра. Сохраните с именем файла depot — игра возьмёт вашу версию вместо встроенной. Станции модулей и поезда — палитра «Логика».${cur.name && cur.name !== 'depot' ? ' Сейчас имя файла «' + cur.name + '» — игра его не возьмёт.' : ''}`));
  }
  el.append(row('Размер, м', inp(doc, 'w', 'num', { step: 1, min: 6, max: 256 }), '×', inp(doc, 'd', 'num', { step: 1, min: 6, max: 256 })));
  el.append(h('h4', {}, 'Вид'));
  el.append(row('Здание', inp(doc, 'indoor', 'bool'), h('small', { cls: 'note' }, doc.indoor ? 'стены, потолок; с улицы — вход' : 'улица: кромка вместо стен')));
  if (doc.indoor) el.append(row('Потолок, м', inp(doc, 'H', 'num', { step: 0.1, min: 0, max: 12, def: 0 }), h('small', { cls: 'note' }, '0 — как в зоне')));
  el.append(row('Пол', inp(doc, 'floor', 'sel', { list: TEX_LIST })));
  { const m = MIST[doc.zone] || MIST.town, zf = doc.indoor && !m.dark ? 24 : m.far;
    el.append(row('Туман до, м', inp(doc, 'fog', 'num', { step: 5, min: 0, max: 400, def: 0 }), h('small', { cls: 'note' }, `0 — как в зоне (${zf} м). Для больших карт — 60–150`))); }
    el.append(row('Нижний уровень, м', inp(doc, 'below', 'num', { step: 1, min: 0, max: 60, def: 0 }), h('small', { cls: 'note' }, '0 — 8 м; работает, когда в комнате есть настил (эстакада, мост)')));
    el.append(row('Земля внизу', inp(doc, 'belowFloor', 'sel', { list: TEX_LIST })));
  el.append(row(doc.indoor ? 'Стены' : 'Фасады', inp(doc, 'wall', 'sel', { list: TEX_LIST })));
  if (doc.indoor) el.append(row('Потолок', inp(doc, 'ceil', 'sel', { list: TEX_LIST })));
  else {
    el.append(row('Кромка', inp(doc, 'edge', 'sel', { list: EDGES.map(([k, n]) => [k, k ? n : n + ' (' + (EDGES.find((e) => e[0] === z.edge) || [, z.edge])[1] + ')']) })));
    el.append(row('Без кромки', h('div', { cls: 'chips' }, ...[0, 1, 2, 3].map((s) => { const on = (doc.edgeNone || []).includes(s); const c = h('span', { cls: 'chip' + (on ? ' on' : ''), title: SIDE_NM[s] }, 'СВЮЗ'[s]); c.onclick = () => edit(() => { doc.edgeNone = on ? doc.edgeNone.filter((q) => q !== s) : [...(doc.edgeNone || []), s]; }); return c; }))));
    el.append(row('Без поля 15 м', inp(doc, 'noMargin', 'bool'), h('small', { cls: 'note' }, 'для палубы, крыши')));
  }
  el.append(h('h4', {}, 'Двери'));
  el.append(h('div', { cls: 'chips' }, ...[0, 1, 2, 3].map((s) => { const c = h('span', { cls: 'chip' + (doc.doors[s] ? ' on' : ''), title: SIDE_NM[s] }, SIDE_NM[s]); c.onclick = () => edit(() => { doc.doors[s] = !doc.doors[s]; }); return c; })));
  el.append(h('div', { cls: 'note' }, 'Где у комнаты могут быть двери. Этаж откроет только нужные, остальные станут стеной — держите от всех разрешённых дверей проход 2,4 м (кнопка «Проходы»).'));
  { const L = [0, 1, 2, 3].filter((s) => doc.doors[s]);
    if (L.length) el.append(row('Настроить', h('div', { cls: 'chips' }, ...L.map((s) => { const cf = doc.doorCfg && doc.doorCfg[s]; const c = h('span', { cls: 'chip' + (cf ? ' on' : ''), title: 'место, размер, вид — ' + SIDE_NM[s] }, '⚙ ' + 'СВЮЗ'[s]); c.onclick = () => { ED.door = s; ED.sel.clear(); drawSel(); buildOverlay(); renderRight(); }; return c; })), h('small', { cls: 'note' }, 'или щёлкните дверь на плане'))); }
  el.append(row('Поворачивать', inp(doc, 'rotate', 'bool'), h('small', { cls: 'note' }, 'чтобы двери подошли к этажу')));
  el.append(h('h4', {}, 'Генерация'));
  el.append(row('Тип', pickChips(ROOM_TYPES, doc.types, (L) => edit(() => { doc.types = L.length ? L : ['normal']; }))));
  // правила генерации (автор 2026-11-30): шанс, сколько раз за этаж, сколько дверей минимум, в какие комнаты ведёт
  { const ch = h('input', { type: 'number', step: 5, placeholder: 'по весу' }); ch.min = 0; ch.max = 100; ch.value = doc.chance ?? ''; ch.onchange = () => edit(() => { const v = parseFloat(ch.value); if (isFinite(v)) doc.chance = Math.max(0, Math.min(100, Math.round(v))); else delete doc.chance; });
    el.append(row('Шанс, %', ch, h('small', { cls: 'note' }, 'с каким шансом встаёт, если подходит клетке; пусто — по весу'))); }
  if (doc.chance == null || doc.chance === '') el.append(row('Вес', inp(doc, 'weight', 'num', { step: 0.5, min: 0, max: 100 }), h('small', { cls: 'note' }, 'против генератора: у него 1')));
  el.append(row('За этаж, раз', inp(doc, 'maxPer', 'num', { step: 1, min: 0, max: 40, def: 0 }), h('small', { cls: 'note' }, 'не больше стольких раз на одном этаже; 0 — сколько угодно')));
  el.append(row('Дверей мин.', inp(doc, 'doorsMin', 'num', { step: 1, min: 0, max: 4, def: 0 }), h('small', { cls: 'note' }, 'встаёт только в клетку, где проходов не меньше')));
  el.append(row('Ведёт в', pickChips(Object.fromEntries(Object.entries(ROOM_TYPES).filter(([t]) => !['tut', 'transit'].includes(t))), doc.leadsTo || [], (L) => edit(() => { if (L.length) doc.leadsTo = L; else delete doc.leadsTo; }), 'в любые')));
  el.append(h('div', { cls: 'note' }, 'Соседние комнаты за дверями — только этих типов. Ничего не выбрано — в любые.'));
  el.append(row('В игре', inp(doc, 'on', 'bool'), h('small', { cls: 'note' }, 'выкл — только по этажу или тесту')));
  el.append(h('h4', {}, 'Логика'));
  el.append(row('Спец-объекты', inp(doc, 'special', 'sel', { list: [['auto', 'Как у генератора'], ['manual', 'Только мои']] })));
  el.append(h('div', { cls: 'note' }, '«Как у генератора»: пьедестал сокровищницы, автоматы, алтарь, прилавок лавки появятся сами, если их нет в комнате.'));
  el.append(row('Враги', inp(doc, 'enemies', 'sel', { list: [['manual', 'Ровно мои точки'], ['auto', 'Число и типы — генератор, места — мои']] })));
  el.append(row('Вывеска входа', inp(doc, 'sign', 'text'), h('small', { cls: 'note' }, 'над дверью с улицы')));
  // сводка
  const cnt = (k) => doc.items.filter((i) => i.k === k).length;
  el.append(h('h4', {}, 'Сводка'));
  el.append(h('div', { cls: 'note' }, `Предметов: ${doc.items.length} · врагов: ${cnt('enemy')} · ламп: ${cnt('light')} (+ из префабов) · босс: ${cnt('boss') ? 'есть' : 'по умолчанию'}`));
}
function status() {
  const t = ED.build ? `Стройка: <b>${(B_TOOLS.find((q) => q[0] === ED.build.tool) || [])[2] || ''}</b> · этаж <b>${ED.build.floor + 1}</b>` : ED.walk && !ED.tool && !ED.sel.size ? 'Прогулка: <b>WASD</b> — идти, <b>правая кнопка</b> — смотреть, <b>Space</b>/<b>C</b> — выше/ниже, <b>Shift</b> — быстрее, колесо — шаг вперёд' : ED.tool && ED.tool.tool === 'road' ? `Дорога «${ED.tool.nm}»: щёлкайте точки по прямым · <b>Enter</b> или щелчок по последней точке — готово · <b>Backspace</b> — назад · <b>Esc</b> — отмена. Прилипает к дверям и другим дорогам` : ED.tool ? `Ставим: <b>${ED.tool.nm}</b> · поворот ${ED.ghostR}°${['prop', 'model'].includes(ED.tool.make?.().k) ? ` · режим <b>${stickOn(ED.tool.make()) ? 'на стену' : 'на пол'}</b> (<b>Ctrl</b> — переключить)` : ''} · Esc — выход` : ED.sel.size ? `Выбрано: <b>${ED.sel.size}</b>` : '';
  $('stSel').innerHTML = t;
  $('stHint').innerHTML = ED.view === 'room' ? `${doc ? doc.w + '×' + doc.d + ' м · ' + ZONES[doc.zone].nm + ' · ' + (cur.name || 'не сохранено') : ''}` : '';
}

// ================================================================== файлы
async function post(path, body) { const r = await fetch('/dev/data?path=' + encodeURIComponent(path), { method: 'POST', body: JSON.stringify(body) }); if (!r.ok) throw new Error('сервер ответил ' + r.status); }
async function del(path) { const r = await fetch('/dev/del?path=' + encodeURIComponent(path), { method: 'POST', body: '' }); if (!r.ok) throw new Error('сервер ответил ' + r.status); }
async function saveRoom() {
  if (doc.prefabOf) { const ok = await savePrefab(doc.prefabOf, doc.title, doc.items); if (ok) toast('Префаб сохранён: все копии обновлены'); return ok; }
  if (!cur.name) cur.name = slug(doc.title);
  if (!okName(cur.name)) { toast('Имя файла — только латиница, цифры, _ и -'); return false; }
  try { await post(`rooms/${doc.zone}/${cur.name}.json`, cleanDoc(doc)); cur.zone = doc.zone; lsSet('ed_room', { cur, doc }); toast('Сохранено: ' + doc.zone + '/' + cur.name); await loadTemplates(); renderRight(); return true; }
  catch (e) { toast('Не сохранилось: ' + e.message + '. Редактор открыт через serve.py?', 4000); return false; }
}

// ================================================================== «Стройка»: конструктор зданий
// Режим строительства (автор 2026-12-08: «удобнее, как в Sims 4; интерфейс и удобство — из редактора Гиперболы»).
// Слева — столбик инструментов с клавишами и настройки инструмента, справа — этажи, вид и выбранное, в углу сцены — координаты.
// Комнаты рамкой (стены встают сами), слияние комнат, выбор: комнату тянуть за край (размер) или за середину (сдвиг),
// кувалда по стене — пролом, двери и окна на стены, лестницы трёх видов с перилами, вырезы в полу, покраска, крыша,
// фасад; обстановка — предметы прилипают к стене спиной, R — поворот.
const BLD = { root: new THREE.Group(), drag: null, ghost: null, ghostId: null, last: null, el: null, hud: null };
scene.add(BLD.root);
const WALL_TEX = ['plaster', 'wall_paint_green', 'wall_paint_red', 'tiles_metro', 'tiles_metro_green', 'tiles_metro_red', 'wallpaper_beige', 'wallpaper_green', 'wallpaper_rose', 'office_wall', 'tiles_white', 'tiles_blue', 'brick', 'brick_white', 'concrete', 'concrete_dark', 'wood', 'wood_dark', 'logs', 'metal', 'carbon', 'hex_panel', 'hex_gold', 'marble'];
const FLOOR_TEX = ['parquet', 'wood', 'wood_dark', 'linoleum', 'tiles_floor', 'tiles_white', 'carpet', 'carpet_red', 'concrete', 'concrete_dark', 'marble', 'metal', 'carbon', 'hex_panel'];
const ROOF_TEX = ['metal_dark', 'metal', 'corrugated', 'rust', 'wood_dark', 'concrete', 'container_red', 'container_blue', 'container_green', 'tiles_floor', 'carbon'];
const TRIM_TEX = ['wood_dark', 'wood', 'metal_dark', 'metal', 'concrete', 'carbon', 'marble'];
const STEP_TEX = ['wood_dark', 'wood', 'concrete', 'concrete_dark', 'metal', 'marble', 'carbon', 'tiles_floor'];
const RAIL_STYLES = [['metal', 'металл'], ['wood', 'дерево'], ['wall', 'бетонный бортик']];
// иконки инструментов: линии 24×24 цветом currentColor (как в редакторе Гиперболы)
const BIC = (d, col) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="color:${col}">${d}</svg>`;
const B_ICONS = {
  select: BIC('<path d="M5 3l13 8-6 1.5L9 19z" fill="currentColor" fill-opacity=".15"/><path d="M12 12.5l4.5 6"/>', '#4a9df0'),
  room: BIC('<rect x="3.5" y="4.5" width="17" height="15" rx="1" fill="currentColor" fill-opacity=".15"/><path d="M3.5 12h7M14 4.5V9"/>', '#f08a32'),
  merge: BIC('<rect x="2.5" y="6" width="8" height="12" rx="1"/><rect x="13.5" y="6" width="8" height="12" rx="1"/><path d="M8 12h8M14 10l2 2-2 2M10 10l-2 2 2 2"/>', '#3fb8a0'),
  erase: BIC('<path d="M14 6l4 4"/><path d="M15.5 3.5l5 5-2.5 2.5-5-5z" fill="currentColor" fill-opacity=".15"/><path d="M13 8.5L4 17.5 6.5 20l9-9"/>', '#e2453a'),
  door: BIC('<path d="M3 21h18M6 21V4h9v17"/><path d="M15 4l4 2v15"/><circle cx="12.5" cy="12.5" r=".9" fill="currentColor"/>', '#b07440'),
  window: BIC('<rect x="4" y="4" width="16" height="16" rx="1" fill="currentColor" fill-opacity=".12"/><path d="M12 4v16M4 12h16"/>', '#2fb3d4'),
  stairs: BIC('<path d="M3 20h4v-4h4v-4h4V8h4V4h2"/><path d="M3 20V9l10-6" stroke-opacity=".55"/>', '#d4ad2a'),
  cut: BIC('<path d="M3 8l9-4 9 4-9 4z" fill="currentColor" fill-opacity=".12"/><path d="M3 8v8l9 4 9-4V8"/><ellipse cx="12" cy="8" rx="3.4" ry="1.5" fill="currentColor" fill-opacity=".55"/>', '#9a8af5'),
  paintWall: BIC('<rect x="4" y="3" width="13" height="6" rx="1" fill="currentColor" fill-opacity=".15"/><path d="M17 6h3v5h-8v3"/><rect x="10.5" y="14" width="3" height="7" rx="1"/>', '#e064aa'),
  paintFloor: BIC('<path d="M5 11l7-7 7 7-7 7z" fill="currentColor" fill-opacity=".15"/><path d="M12 4v5"/><path d="M19.5 14.5s1.8 2.2 1.8 3.4a1.8 1.8 0 0 1-3.6 0c0-1.2 1.8-3.4 1.8-3.4z" fill="currentColor"/><path d="M3 21h11"/>', '#a86ee8'),
  roof: BIC('<path d="M2.5 12L12 4l9.5 8"/><path d="M5 10.5V20h14v-9.5"/><path d="M10 20v-5h4v5"/>', '#d0703e'),
  facade: BIC('<rect x="4" y="3" width="16" height="18" rx="1" fill="currentColor" fill-opacity=".12"/><path d="M8 7h2M14 7h2M8 11h2M14 11h2M8 15h2M14 15h2"/>', '#a3acb6'),
  decor: BIC('<path d="M5 12h14v3H5z" fill="currentColor" fill-opacity=".15"/><path d="M7 15v5M17 15v5M9 12V8a3 3 0 0 1 6 0v4"/>', '#5fbf62'),
};
// инструмент: ключ, клавиша, название, подсказка
const B_TOOLS = [
  ['select', 'V', 'Выбор', 'Щелчок — выбрать комнату, лестницу, вырез или пролом. Комнату тяните за край — меняется размер, за середину — сдвигается вместе с дверями, лестницами и вещами. Стрелки — сдвиг на 0,5 м, Del — удалить, Esc — снять выбор'],
  ['room', 'B', 'Комната', 'Тяните рамку: стены встанут сами. Комната поверх другой разделит её перегородкой. «Слияние комнат»: пристроенная к готовой комната открывается в неё, стены между ними нет'],
  ['merge', 'M', 'Слияние', 'Щелчок по стене между комнатами — слить их в одно помещение, стена исчезнет. Щелчок по пунктиру между слитыми — разделить снова'],
  ['erase', 'X', 'Кувалда', 'Щелчок по стене сносит метр стены, протяжка вдоль стены — целый кусок; стена между комнатами целиком — комнаты сливаются. Щелчок в комнате — снести предмет, проём, лестницу, вырез или саму комнату'],
  ['door', 'O', 'Двери', 'Щелчок по стене — поставить; по проёму — выбрать и настроить (тяните вдоль стены), Del — убрать'],
  ['window', 'N', 'Окна', 'Щелчок по стене — поставить; по окну — выбрать и настроить (тяните вдоль стены), Del — убрать'],
  ['stairs', 'I', 'Лестница', 'Щелчок — марш на этаж выше, R — поворот. Вид, ширина и перила — выше. Щелчок по готовой лестнице — выбрать и настроить. Наверху в полу будет проём с перилами'],
  ['cut', 'U', 'Вырез в полу', 'Тяните рамку по полу: в перекрытии будет дыра, по краю — перила. Овал — круглый вырез, во всю комнату — второй свет. Со второго этажа и выше'],
  ['paintWall', 'K', 'Стены', 'Щелчок по стене — покрасить помещение с этой стороны (слитые комнаты — целиком); снаружи — фасад. Shift — весь этаж'],
  ['paintFloor', 'P', 'Пол', 'Щелчок по комнате — покрытие пола. Shift — весь этаж'],
  ['roof', 'Y', 'Крыша', 'Вид и материал крыши'],
  ['facade', 'J', 'Фасад', 'Наружные стены, наличники, цоколь и перила здания'],
  ['decor', 'T', 'Обстановка', 'Выберите предмет: настенное встаёт на стену туда, куда целитесь, мелочь — на стол, мебель у стены — спиной к ней. Ctrl — переключить «на стену / на пол». R — поворот на 90° (Shift+R — на 15°), Alt — без сетки'],
];
const B_GROUPS = [['select'], ['room', 'merge', 'erase'], ['door', 'window', 'stairs', 'cut'], ['paintWall', 'paintFloor'], ['roof', 'facade', 'decor']];
const B_KEYS = Object.fromEntries(B_TOOLS.map((t) => ['Key' + t[1], t[0]]));
const bItem = () => ED.build && doc.items.find((i) => i.u === ED.build.u);
const bRot = (it) => { const th = (it.r || 0) * PI / 180; return [Math.round(Math.cos(th)), Math.round(Math.sin(th))]; };
const bLocal = (it, p) => { const [c, s] = bRot(it), dx = p.x - (it.x || 0), dz = p.z - (it.z || 0); return { x: dx * c - dz * s, z: dx * s + dz * c }; };
const bWorld = (it, lx, lz) => { const [c, s] = bRot(it); return { x: (it.x || 0) + lx * c + lz * s, z: (it.z || 0) - lx * s + lz * c }; };
const ensureFloor = (b, f) => { while (b.floors.length <= f) b.floors.push({ h: b.floors[b.floors.length - 1]?.h ?? 2.8, rooms: [] }); };
const rn = (r) => ({ x0: Math.min(r.x0, r.x1), x1: Math.max(r.x0, r.x1), z0: Math.min(r.z0, r.z1), z1: Math.max(r.z0, r.z1) });
function enterBuild(u) {
  const it = doc.items.find((i) => i.u === u); if (!it || it.k !== 'building') return;
  setTool(null); ED.sel.clear(); drawSel();
  const P = lsGet('ed_bld') || {};
  ED.build = { u, floor: 0, tool: 'room', walls: 'up', wall: 'plaster', floorTex: 'parquet', kind: 'door', rot: 0, decor: null, cat: PROP_GROUPS.findIndex((g) => g[0] === 'Кибер и неон'),
    merge: !!P.merge, ghost: P.ghost !== false, sel: null, stair: { type: 'straight', turn: 1, w: 1, rail: 'auto', tex: 'wood_dark', ...(P.stair || {}) }, cutShape: P.cutShape || 'rect', cutRail: P.cutRail !== false };
  if (ED.build.cat < 0) ED.build.cat = 0;
  // камера — на здание целиком (план и облёт)
  { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const F of it.b.floors || []) for (const r of F.rooms || []) { x0 = Math.min(x0, r.x0, r.x1); x1 = Math.max(x1, r.x0, r.x1); z0 = Math.min(z0, r.z0, r.z1); z1 = Math.max(z1, r.z0, r.z1); }
    if (x0 < x1) { const c = bWorld(it, (x0 + x1) / 2, (z0 + z1) / 2), sz = Math.max(x1 - x0, z1 - z0); V.tx = c.x; V.tz = c.z; V.half = Math.max(5, sz * 0.75 + 1.5); V.dist = Math.max(8, sz * 1.5 + 4); lightsDirty = true; } }
  document.body.classList.add('bld-on');
  // проёмы, оставшиеся без стены от удалённых раньше комнат (до того, как они уходили вместе со стеной)
  { const n = bPruneOps(it.b); if (n) lsSet('ed_room', { cur, doc }); }
  bRebuild(); renderBuildUI(); renderRight(); status();
}
// запомнить настройки инструментов между заходами
function bPrefs() { const S = ED.build; if (S) lsSet('ed_bld', { merge: S.merge, ghost: S.ghost, stair: S.stair, cutShape: S.cutShape, cutRail: S.cutRail }); }
function exitBuild() {
  if (!ED.build) return; const u = ED.build.u; bPrefs(); ED.build = null; BLD.drag = null; bClear(); bGhostOff();
  for (const k of ['el', 'hud']) if (BLD[k]) { BLD[k].remove(); BLD[k] = null; }
  document.body.classList.remove('bld-on'); cv.style.cursor = '';
  const rec = recs.get(u); if (rec) buildRec(rec); renderRight(); status();
}
function bRebuild() { const rec = ED.build && recs.get(ED.build.u); if (rec) buildRec(rec); }
// подсветка перерисовывается на каждом движении мыши: материалы и подписи у неё общие и не удаляются.
// Если удалять материал, three.js выбрасывает его шейдер и собирает заново на следующем кадре,
// а в Edge и Chrome на Windows это десятки миллисекунд в процессе GPU — редактор стоял колом
function bClear() { for (const o of [...BLD.root.children]) { BLD.root.remove(o); o.traverse((q) => { if (!q.isSprite && q.geometry && !q.geometry.userData.shared) q.geometry.dispose(); }); } }
function bGhostOff() { if (BLD.ghost) { ghostRoot.remove(BLD.ghost); disposeGroup(BLD.ghost); BLD.ghost = null; BLD.ghostId = null; } }
function bRefresh() { renderBuildUI(); renderRight(); if (BLD.last) bHover(BLD.last.e); }
// подсветка в системе здания
function bFrame(it) { BLD.root.position.set(it.x || 0, 0, it.z || 0); BLD.root.rotation.y = (it.r || 0) * PI / 180; }
const BMAT = new Map();
function bMat(kind, col, op = 1) {
  const k = kind + ':' + col + ':' + op; let m = BMAT.get(k); if (m) return m;
  if (kind === 'fill') m = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false });
  else if (kind === 'edge') m = new THREE.LineBasicMaterial({ color: col });
  else if (kind === 'dash') m = new THREE.LineDashedMaterial({ color: col, dashSize: 0.35, gapSize: 0.22, transparent: true, opacity: 0.85, depthTest: false });
  else m = new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true });
  BMAT.set(k, m); return m;
}
// одна коробка 1 × 1 × 1 на все рамки подсветки: размер — масштабом (не заводить буферы на каждую ступень)
const BOX1 = new THREE.BoxGeometry(1, 1, 1), EDGE1 = new THREE.EdgesGeometry(BOX1); BOX1.userData.shared = EDGE1.userData.shared = true;
function bBox(x0, z0, x1, z1, y, h, col, op = 0.35) {
  const m = new THREE.Mesh(BOX1, bMat('fill', col, op));
  m.scale.set(Math.max(0.05, Math.abs(x1 - x0)), Math.max(0.01, h), Math.max(0.05, Math.abs(z1 - z0))); m.position.set((x0 + x1) / 2, y + h / 2, (z0 + z1) / 2); BLD.root.add(m);
  const e = new THREE.LineSegments(EDGE1, bMat('edge', col)); e.scale.copy(m.scale); e.position.copy(m.position); BLD.root.add(e);
}
// подписи: текстура на каждый текст своя, но рисуется один раз (последние 48 держим, старые удаляем)
const BTAG = new Map();
function bTag(text, x, y, z, col = '#ffe080') {
  const k = text + '|' + col; let t = BTAG.get(k);
  if (t) BTAG.delete(k);
  else { t = tagSprite(text, col, 0.9); if (BTAG.size >= 48) { const [k0, o] = BTAG.entries().next().value; BTAG.delete(k0); o.material.map?.dispose(); o.material.dispose(); } }
  BTAG.set(k, t);
  const s = new THREE.Sprite(t.material); s.scale.copy(t.scale); s.renderOrder = t.renderOrder; s.position.set(x, y, z); BLD.root.add(s);
}
// контур по точкам [x, z] (замкнутый), поверх всего; dash — пунктиром
function bLine(pts, y, col, dash = false) {
  const g = new THREE.BufferGeometry().setFromPoints([...pts, pts[0]].map(([x, z]) => new THREE.Vector3(x, y, z)));
  const l = new THREE.Line(g, bMat(dash ? 'dash' : 'line', col)); if (dash) l.computeLineDistances(); l.renderOrder = 6; BLD.root.add(l); return l;
}
const rectPts = (r) => [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]];
const ovalPts = (r) => { const mx = (r.x0 + r.x1) / 2, mz = (r.z0 + r.z1) / 2, ax = (r.x1 - r.x0) / 2, az = (r.z1 - r.z0) / 2; return Array.from({ length: 32 }, (_, i) => [mx + Math.cos(i / 32 * PI * 2) * ax, mz + Math.sin(i / 32 * PI * 2) * az]); };
// полоса вдоль стены: линия ax/at, от a до c
function bSeg(ax, at, a, c, Y, hgt, col, op = 0.35, th = 0.3) { if (ax === 'x') bBox(a, at - th / 2, c, at + th / 2, Y, hgt, col, op); else bBox(at - th / 2, a, at + th / 2, c, Y, hgt, col, op); }
function bHud(t) { if (!BLD.hud) { BLD.hud = h('div', { id: 'bldHud' }); $('mid').append(BLD.hud); } BLD.hud.innerHTML = t; }
// куда встанет проём: стена, центр, влезает ли (проломы кувалдой — не двери и не окна, их тут не выбрать)
function bOpening(b, f, L) {
  const W = wallNear(b, f, L.x, L.z); if (!W) return null;
  const u = W.ax === 'x' ? L.x : L.z;
  const hit = (b.ops || []).find((o) => o.f === f && !OP_KINDS[o.kind]?.full && o.ax === W.ax && Math.abs(o.at - W.at) < 0.01 && Math.abs(o.c - u) < opW(o) / 2 + 0.05);
  const K = OP_KINDS[ED.build.kind] || OP_KINDS.door, pr = bProto(), w = pr.w || K.w, lo = W.wall.u0 + w / 2 + 0.1, hi = W.wall.u1 - w / 2 - 0.1;
  const c = Math.min(hi, Math.max(lo, W.c)), fits = hi >= lo && !(b.ops || []).some((o) => o !== hit && o.f === f && o.ax === W.ax && Math.abs(o.at - W.at) < 0.01 && Math.abs(o.c - c) < (opW(o) + w) / 2 + 0.05);
  return { W, hit, K, w, c, fits, P: opSpec({ kind: ED.build.kind, ...pr }, b.floors[f]?.h ?? 2.8) };
}
// настройки нового проёма — для каждого вида свои (что задано на панели до установки)
const bProto = () => { const S = ED.build; S.proto ||= {}; return (S.proto[S.kind] ||= {}); };
// выбранный проём (если он ещё есть в здании)
const bSelOp = (b) => (ED.build.selOp && (b.ops || []).includes(ED.build.selOp) ? ED.build.selOp : null);
// отрезок стены, на котором стоит проём
const bOpWall = (b, op) => floorWalls(b, op.f).find((w) => w.ax === op.ax && Math.abs(w.at - op.at) < 0.01 && op.c > w.u0 - 0.01 && op.c < w.u1 + 0.01);
// влезает ли проём op с центром c и шириной w (не за край стены и не на соседний)
function bOpFits(b, op, c, w) {
  const W = bOpWall(b, op); if (!W) return false;
  if (c - w / 2 < W.u0 + 0.1 - 1e-6 || c + w / 2 > W.u1 - 0.1 + 1e-6) return false;
  return !(b.ops || []).some((o) => o !== op && o.f === op.f && o.ax === op.ax && Math.abs(o.at - op.at) < 0.01 && Math.abs(o.c - c) < (opW(o) + w) / 2 + 0.05);
}
// ближайшая стена (merged — и границы слитых комнат): { w, u — место вдоль, side — сторона курсора ±1 }
function bWallAt(b, f, L, maxD, merged = false) {
  let best = null, bd = maxD;
  for (const w of floorWalls(b, f, merged)) { const [u, v] = w.ax === 'x' ? [L.x, L.z] : [L.z, L.x]; if (u < w.u0 - 0.1 || u > w.u1 + 0.1) continue; const d = Math.abs(v - w.at); if (d < bd) { bd = d; best = { w, u, side: v < w.at ? -1 : 1 }; } }
  return best;
}
// ---- выбранное: комната, лестница, вырез или пролом (ссылка на объект: после отмены она пропадает — выбор снимается)
function bSelOk(b) {
  const S = ED.build, s = S.sel, f = S.floor; if (!s) return null;
  const ok = s.k === 'room' ? (b.floors[f]?.rooms || []).includes(s.r) : s.k === 'cut' ? (b.floors[f]?.cuts || []).includes(s.c) : s.k === 'stair' ? (b.stairs || []).includes(s.s) && s.s.f === f : s.k === 'op' ? (b.ops || []).includes(s.op) && s.op.f === f : false;
  if (!ok) S.sel = null; return ok ? s : null;
}
// один и тот же объект выбора
const bSame = (a, c) => !!(a && c && a.k === c.k && (a.r || a.s || a.c || a.op) === (c.r || c.s || c.c || c.op));
// что под курсором: проём на стене, лестница, вырез, комната
function bPick(b, f, L) {
  const W = wallNear(b, f, L.x, L.z, 0.4);
  if (W) { const u = W.ax === 'x' ? L.x : L.z, op = (b.ops || []).find((o) => o.f === f && o.ax === W.ax && Math.abs(o.at - W.at) < 0.01 && Math.abs(o.c - u) < opW(o) / 2 + 0.05); if (op) return { k: 'op', op }; }
  const st = (b.stairs || []).find((s) => s.f === f && s.f + 1 < b.floors.length && stairPlan(b, s).rects.some((r) => inRect(r, L.x, L.z)));
  if (st) return { k: 'stair', s: st };
  const c = (b.floors[f]?.cuts || []).find((q) => inRect([Math.min(q.x0, q.x1), Math.max(q.x0, q.x1), Math.min(q.z0, q.z1), Math.max(q.z0, q.z1)], L.x, L.z));
  if (c) return { k: 'cut', c };
  const k = roomAt(b, f, L.x, L.z); if (k >= 0) return { k: 'room', r: b.floors[f].rooms[k] };
  return null;
}
// край выбранной комнаты под курсором: 'x0' | 'x1' | 'z0' | 'z1'
function bEdgeAt(r, L, tol = 0.35) {
  const q = rn(r), inZ = L.z > q.z0 - 0.2 && L.z < q.z1 + 0.2, inX = L.x > q.x0 - 0.2 && L.x < q.x1 + 0.2;
  let best = null, bd = tol;
  for (const [k, d, ok] of [['x0', Math.abs(L.x - q.x0), inZ], ['x1', Math.abs(L.x - q.x1), inZ], ['z0', Math.abs(L.z - q.z0), inX], ['z1', Math.abs(L.z - q.z1), inX]]) if (ok && d < bd) { bd = d; best = k; }
  return best;
}
// комната после протяжки края
function bEdgeRect(D) { const q = rn(D.r); q[D.edge] = D.v; return q; }
// сдвинуть выбранное на dx, dz (комната — вместе с проёмами на её стенах, лестницами, вырезами и вещами внутри)
function bMoveThing(b, f, s, dx, dz) {
  if (!dx && !dz) return;
  if (s.k === 'stair') { s.s.x = r2(s.s.x + dx); s.s.z = r2(s.s.z + dz); return; }
  if (s.k === 'cut') { for (const k of ['x0', 'x1']) s.c[k] = r2(s.c[k] + dx); for (const k of ['z0', 'z1']) s.c[k] = r2(s.c[k] + dz); return; }
  if (s.k !== 'room') return;
  const r = s.r, q = rn(r), near = (a, c) => Math.abs(a - c) < 0.01, it = bItem(), Y = floorY(b, f), hgt = b.floors[f]?.h ?? 2.8;
  for (const o of b.ops || []) {
    if (o.f !== f) continue;
    if (o.ax === 'z' && (near(o.at, q.x0) || near(o.at, q.x1)) && o.c > q.z0 - 0.01 && o.c < q.z1 + 0.01) { o.at = r2(o.at + dx); o.c = r2(o.c + dz); }
    else if (o.ax === 'x' && (near(o.at, q.z0) || near(o.at, q.z1)) && o.c > q.x0 - 0.01 && o.c < q.x1 + 0.01) { o.at = r2(o.at + dz); o.c = r2(o.c + dx); }
  }
  for (const st of b.stairs || []) if (st.f === f && inRect([q.x0, q.x1, q.z0, q.z1], st.x, st.z)) { st.x = r2(st.x + dx); st.z = r2(st.z + dz); }
  for (const c of b.floors[f].cuts || []) if (inRect([q.x0, q.x1, q.z0, q.z1], (c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2)) { for (const k of ['x0', 'x1']) c[k] = r2(c[k] + dx); for (const k of ['z0', 'z1']) c[k] = r2(c[k] + dz); }
  const o0 = bWorld(it, 0, 0), o1 = bWorld(it, dx, dz), wx = o1.x - o0.x, wz = o1.z - o0.z;
  for (const p of doc.items) {
    if (p.k !== 'prop') continue; const py = p.y ?? p.cy ?? 0; if (py < Y - 0.1 || py > Y + hgt + 0.1) continue;
    const l = bLocal(it, p); if (!inRect([q.x0, q.x1, q.z0, q.z1], l.x, l.z)) continue;
    p.x = r2(p.x + wx); p.z = r2(p.z + wz);
  }
  for (const k of ['x0', 'x1']) r[k] = r2(r[k] + dx); for (const k of ['z0', 'z1']) r[k] = r2(r[k] + dz);
}
// протяжка края комнаты: проёмы на этом краю едут вместе с ним
function bResize(b, f, r, edge, v) {
  const q = rn(r), old = q[edge]; if (Math.abs(old - v) < 1e-3) return;
  const ax = edge[0] === 'x' ? 'z' : 'x', [lo, hi] = ax === 'z' ? [q.z0, q.z1] : [q.x0, q.x1];
  for (const o of b.ops || []) if (o.f === f && o.ax === ax && Math.abs(o.at - old) < 0.01 && o.c > lo - 0.01 && o.c < hi + 0.01) o.at = r2(v);
  Object.assign(r, q); r[edge] = r2(v);
}
// ---- слияние комнат: группа g общая — стены между ними нет
function bMergeRooms(b, f, ka, kb) {
  const R = b.floors[f].rooms, ga = R[ka].g, gb = R[kb].g;
  const id = ga ?? gb ?? (Math.max(0, ...b.floors.flatMap((F) => F.rooms.map((r) => r.g ?? 0))) + 1);
  for (const r of R) if ((ga != null && r.g === ga) || (gb != null && r.g === gb)) r.g = id;
  R[ka].g = id; R[kb].g = id;
}
function bSplitRoom(b, f, k) {
  const R = b.floors[f].rooms, g = R[k].g; if (g == null) return; delete R[k].g;
  const rest = R.filter((r) => r.g === g); if (rest.length === 1) delete rest[0].g;
}
// касаются ли комнаты (общий кусок стены или наложение; угол к углу — нет)
function bTouch(A, B) { const a = rn(A), c = rn(B), ox = Math.min(a.x1, c.x1) - Math.max(a.x0, c.x0), oz = Math.min(a.z1, c.z1) - Math.max(a.z0, c.z0); return ox > -0.01 && oz > -0.01 && (ox > 0.01 || oz > 0.01); }
// ---- кувалда: кусок стены [a, c] на отрезке W. Стена между двумя комнатами целиком — комнаты сливаются;
// иначе — пролом во всю высоту на каждом куске линии (двери и окна на нём уходят, соседние проломы срастаются)
function bDemoSpan(D) {
  const W = D.W; if (!D.moved) { const c = snapTo(D.ua, BG); return [Math.max(W.u0, c - 0.5), Math.min(W.u1, c + 0.5)]; }
  return [Math.max(W.u0, snapTo(Math.min(D.ua, D.ub), BG)), Math.min(W.u1, snapTo(Math.max(D.ua, D.ub), BG))];
}
// проём живёт на стене: стена пропала (комнату удалили, сдвинули, слили с соседней) — проём уходит вместе с ней.
// Раньше он оставался в данных и всплывал дырой или дверью в новой комнате, нарисованной по той же линии
function bPruneOps(b) {
  if (!b || !b.ops || !b.ops.length) return 0;
  const n0 = b.ops.length, WL = new Map();
  b.ops = b.ops.filter((o) => {
    if (!WL.has(o.f)) WL.set(o.f, floorWalls(b, o.f));
    const w = opW(o), full = OP_KINDS[o.kind]?.full;
    return WL.get(o.f).some((q) => q.ax === o.ax && Math.abs(q.at - o.at) < 0.01 && (full ? o.c + w / 2 > q.u0 + 0.01 && o.c - w / 2 < q.u1 - 0.01 : o.c > q.u0 - 0.01 && o.c < q.u1 + 0.01));
  });
  return n0 - b.ops.length;
}
// пролом под курсором (на стене Wn): щелчок кувалдой по нему — заделать
function bGapAt(b, f, Wn, L) {
  const u = Wn.ax === 'x' ? L.x : L.z;
  return (b.ops || []).find((o) => o.f === f && OP_KINDS[o.kind]?.full && o.ax === Wn.ax && Math.abs(o.at - Wn.at) < 0.01 && Math.abs(o.c - u) < opW(o) / 2 + 0.05) || null;
}
function bDemolish(b, f, W, a, c) {
  if (c - a < 0.2) return false;
  if (W.a >= 0 && W.b >= 0 && a <= W.u0 + 0.01 && c >= W.u1 - 0.01) {
    b.ops = (b.ops || []).filter((o) => !(o.f === f && o.ax === W.ax && Math.abs(o.at - W.at) < 0.01 && o.c > W.u0 && o.c < W.u1));
    bMergeRooms(b, f, W.a, W.b); return 'merge';
  }
  b.ops ||= []; let n = 0;
  for (const q of floorWalls(b, f).filter((q) => q.ax === W.ax && Math.abs(q.at - W.at) < 0.01 && q.u1 > a + 0.01 && q.u0 < c - 0.01)) {
    let lo = Math.max(a, q.u0), hi = Math.min(c, q.u1); if (hi - lo < 0.2) continue;
    for (const o of b.ops.filter((o) => o.f === f && o.ax === q.ax && Math.abs(o.at - q.at) < 0.01 && o.c > q.u0 && o.c < q.u1)) {
      const w = opW(o), o0 = o.c - w / 2, o1 = o.c + w / 2;
      if (OP_KINDS[o.kind]?.full ? o1 < lo - 0.01 || o0 > hi + 0.01 : o.c < lo || o.c > hi) continue;
      if (OP_KINDS[o.kind]?.full) { lo = Math.min(lo, o0); hi = Math.max(hi, o1); }
      b.ops.splice(b.ops.indexOf(o), 1);
    }
    lo = Math.max(lo, q.u0); hi = Math.min(hi, q.u1);
    b.ops.push({ f, ax: q.ax, at: q.at, c: r2((lo + hi) / 2), w: r2(hi - lo), kind: 'gap' }); n++;
  }
  return n > 0;
}
// ---- лестница: влезает ли она целиком в одно помещение этажа (сквозь стену — нельзя)
function bStairOk(b, f, SP) {
  const R = b.floors[f]?.rooms || []; let g = null;
  for (const r of [...SP.frects, ...(SP.landing ? [SP.landing.r] : [])]) for (let x = r[0] + 0.1; x < r[1]; x += 0.25) for (let z = r[2] + 0.1; z < r[3]; z += 0.25) {
    const k = roomAt(b, f, x, z); if (k < 0) return false; const q = roomGid(R, k); if (g === null) g = q; else if (q !== g) return false;
  }
  // подход снизу и сход наверху: перед первой ступенью и за последней — площадка во всю ширину марша и ещё полметра,
  // в том же помещении и не у стены (иначе к маршу не подойти, враги лезут сбоку через перила).
  // Сход проверяется по верхнему этажу: там должен быть пол, а не проём
  const Pt = SP.path, n = Pt.length, hw = SP.D.w / 2 - 0.12;
  const pad = (P, Q, ff) => {
    const dx = P[0] - Q[0], dz = P[1] - Q[1], L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L, RR = b.floors[ff]?.rooms || [];
    if (!RR.length) return ff !== f;
    const cm = ff !== f ? cutMask(b, ff, floorGrid(b, ff)) : null, G = cm ? floorGrid(b, ff) : null;
    let gg = ff === f ? g : null;
    for (let a = 0; a <= 0.5; a += 0.25) for (let sd = -hw; sd <= hw + 1e-6; sd += hw) {
      const x = P[0] + ux * a - uz * sd, z = P[1] + uz * a + ux * sd, k = roomAt(b, ff, x, z); if (k < 0) return false;
      const q = roomGid(RR, k); if (gg === null) gg = q; else if (q !== gg) return false;
      if (cm && cm[Math.floor((x - G.x0) / BG) + Math.floor((z - G.z0) / BG) * G.gx]) return false;
      // поперёк хода — стена (внутренняя граница помещения или дверной простенок); вдоль борта марша стена не мешает
      const wn = !sd && wallNear(b, ff, x, z, 0.3); if (wn && (wn.ax === 'x') === (Math.abs(uz) > Math.abs(ux))) return false;
    }
    return true;
  };
  return pad(Pt[0], Pt[1], f) && pad(Pt[n - 1], Pt[n - 2], f + 1);
}
const bWithUp = (b, f) => (b.floors.length > f + 1 ? b : { ...b, floors: [...b.floors, { h: b.floors[f]?.h ?? 2.8, rooms: [] }] });
// предпросмотр лестницы: блоки ступеней и площадки
function bStairGhost(b, f, s, Y, col, op = 0.22) {
  const SP = stairPlan(bWithUp(b, f), s);
  for (const q of SP.blocks) bBox(q.x - q.w / 2, q.z - q.d / 2, q.x + q.w / 2, q.z + q.d / 2, Y, q.top, col, op);
  const A = SP.path[SP.path.length - 1]; bTag('▲ вверх', A[0], Y + SP.D.rise + 0.5, A[1], '#a0ffe0');
  return SP;
}
// обстановка: куда встанет предмет (у стены — спиной к ней)
// Сначала — поверхность под курсором (стена на высоте прицела, стол, пол у стены); Ctrl и потолочное — по-старому.
// Возвращает мировые x, z, y, r.
function bDecorSpot(b, f, L, e) {
  const id = ED.build.decor, d = PROPS[id]; if (!d) return null;
  const it = bItem(), Y = floorY(b, f), stick = stickOn({ k: 'prop', id });
  if (e && stick && !d.ceil) {
    const S = surfSpot(e, { k: 'prop', id }, { base: Y, noAim: ED.build.walls !== 'up' });
    if (S) return { ...S, r: S.r ?? (((ED.build.rot * 90 + (ED.build.rotFine || 0) + (it.r || 0)) % 360) + 360) % 360, wall: S.mode === 'wall', id, d };
  }
  const S = bDecorFlat(b, f, L, e, d, stick); if (!S) return null;
  const P = bWorld(it, S.lx, S.lz);
  return { x: r2(P.x), z: r2(P.z), y: r2(Y + (d.hang || 0)), r: ((S.rot + (it.r || 0)) % 360 + 360) % 360, wall: S.wall, mode: S.wall ? 'wall' : 'floor', id, d };
}
// по-старому: по точке на полу, у стены здания — спиной к ней (в системе здания)
function bDecorFlat(b, f, L, e, d, stick) {
  const s = e && e.altKey ? 0.1 : 0.5, dep = d.d || 0.5;
  let best = null, bd = dep / 2 + 0.6;
  for (const w of floorWalls(b, f)) {
    const [u, v] = w.ax === 'x' ? [L.x, L.z] : [L.z, L.x]; if (u < w.u0 + 0.1 || u > w.u1 - 0.1) continue;
    const dv = v - w.at; if (Math.abs(dv) < bd) { bd = Math.abs(dv); best = { w, u, sg: dv >= 0 ? 1 : -1 }; }
  }
  let lx = snapTo(L.x, s), lz = snapTo(L.z, s), rot = ED.build.rot * 90 + (ED.build.rotFine || 0), wall = false;
  if (best && stick) {
    const T = best.w.a < 0 || best.w.b < 0 ? 0.22 : 0.12, n = best.w.at + best.sg * (T / 2 + dep / 2 + 0.02), u = snapTo(best.u, s);
    if (best.w.ax === 'x') { lx = u; lz = n; rot = best.sg > 0 ? 0 : 180; } else { lz = u; lx = n; rot = best.sg > 0 ? 90 : 270; }
    wall = true;
  }
  return { lx, lz, rot, wall };
}
// контур выбранного и ручки на краях комнаты
function bSelDraw(b, f, Y) {
  const s = bSelOk(b); if (!s) return;
  const col = 0xffd060, D = BLD.drag;
  if (s.k === 'room') {
    const q = D && D.mode === 'edge' && D.r === s.r ? bEdgeRect(D) : rn(s.r), mv = D && D.mode === 'move' && D.hit === s ? D : null;
    const r = mv ? { x0: q.x0 + mv.dx, x1: q.x1 + mv.dx, z0: q.z0 + mv.dz, z1: q.z1 + mv.dz } : q;
    bLine(rectPts(r), Y + 0.06, col);
    for (const [x, z] of [[r.x0, (r.z0 + r.z1) / 2], [r.x1, (r.z0 + r.z1) / 2], [(r.x0 + r.x1) / 2, r.z0], [(r.x0 + r.x1) / 2, r.z1]]) bBox(x - 0.14, z - 0.14, x + 0.14, z + 0.14, Y, 0.28, col, 0.8);
    bTag(`${(r.x1 - r.x0).toFixed(1)} × ${(r.z1 - r.z0).toFixed(1)} м`, (r.x0 + r.x1) / 2, Y + 1.3, (r.z0 + r.z1) / 2, '#ffe080');
  } else if (s.k === 'stair') {
    const mv = D && D.mode === 'move' && D.hit === s ? D : null, st = mv ? { ...s.s, x: s.s.x + mv.dx, z: s.s.z + mv.dz } : s.s;
    const SP = stairPlan(b, st); for (const r of SP.rects) bLine([[r[0], r[2]], [r[1], r[2]], [r[1], r[3]], [r[0], r[3]]], Y + 0.06, col);
    if (mv) bStairGhost(b, f, st, Y, col, 0.18);
  } else if (s.k === 'cut') {
    const mv = D && D.mode === 'move' && D.hit === s ? D : null, q = rn(s.c), r = mv ? { x0: q.x0 + mv.dx, x1: q.x1 + mv.dx, z0: q.z0 + mv.dz, z1: q.z1 + mv.dz } : q;
    bLine(s.c.shape === 'oval' ? ovalPts(r) : rectPts(r), Y + 0.06, col);
  } else if (s.k === 'op') {
    const o = s.op, w = opW(o), hgt = b.floors[f]?.h ?? 2.8; bSeg(o.ax, o.at, o.c - w / 2, o.c + w / 2, Y, hgt, col, 0.3);
  }
}
// клетки будущего выреза (рамка x0..x1, z0..z1, форма) — прямоугольниками по рядам
function bCutCells(b, f, r, shape, Y, col) {
  const G = floorGrid(b, f); if (!G) return 0;
  const M = cutMask({ ...b, floors: b.floors.map((F, i) => (i === f ? { ...F, cuts: [{ ...r, shape }] } : F)) }, f, G); if (!M) return 0;
  let n = 0;
  for (let j = 0; j < G.gz; j++) { let i0 = -1; for (let i = 0; i <= G.gx; i++) { const on = i < G.gx && M[i + j * G.gx]; if (on) n++; if (on && i0 < 0) i0 = i; if (!on && i0 >= 0) { bBox(G.x0 + i0 * BG, G.z0 + j * BG, G.x0 + i * BG, G.z0 + (j + 1) * BG, Y - 0.02, 0.06, col, 0.45); i0 = -1; } } }
  return n;
}
function bHover(e) {
  const it = bItem(); if (!it) return; const b = it.b, S = ED.build, f = S.floor, Y = floorY(b, f), p = groundAt(e, Y); bClear(); bFrame(it);
  if (!p) return; const L = bLocal(it, p), T = S.tool, sn = (v) => snapTo(v, e.altKey ? 0.1 : BG), fh = b.floors[f]?.h ?? 2.8, D = BLD.drag;
  BLD.last = { L, e };
  let info = '', cur = '';
  // контур этажа ниже — ставить комнаты над комнатами
  if (S.ghost && f >= 1) for (const r of b.floors[f - 1]?.rooms || []) bLine(rectPts(rn(r)), Y + 0.03, 0x6aa8ff, true);
  // вырезы этажа — контуром
  for (const c of b.floors[f]?.cuts || []) bLine(c.shape === 'oval' ? ovalPts(rn(c)) : rectPts(rn(c)), Y + 0.04, 0x9a8af5, true);
  bSelDraw(b, f, Y);
  if (T === 'select') {
    if (D && D.mode === 'edge') { const q = bEdgeRect(D); info = `${(q.x1 - q.x0).toFixed(1)} × ${(q.z1 - q.z0).toFixed(1)} м`; cur = D.edge[0] === 'x' ? 'ew-resize' : 'ns-resize'; }
    else if (D && D.mode === 'move') { info = `сдвиг ${D.dx.toFixed(1)}, ${D.dz.toFixed(1)}`; cur = 'move'; }
    else {
      const s = bSelOk(b), ed = s && s.k === 'room' ? bEdgeAt(s.r, L) : null;
      if (ed) { cur = ed[0] === 'x' ? 'ew-resize' : 'ns-resize'; info = 'тяните край'; }
      else {
        const hit = bPick(b, f, L);
        if (hit && !bSame(s, hit)) {
          if (hit.k === 'room') { const q = rn(hit.r); bBox(q.x0, q.z0, q.x1, q.z1, Y, 0.04, 0x9ad6ff, 0.18); info = `комната ${(q.x1 - q.x0).toFixed(1)} × ${(q.z1 - q.z0).toFixed(1)} м`; }
          else if (hit.k === 'stair') { for (const r of stairPlan(b, hit.s).rects) bBox(r[0], r[2], r[1], r[3], Y, 0.05, 0x9ad6ff, 0.25); info = 'лестница'; }
          else if (hit.k === 'cut') { const q = rn(hit.c); bBox(q.x0, q.z0, q.x1, q.z1, Y, 0.05, 0x9ad6ff, 0.25); info = 'вырез'; }
          else { const o = hit.op, w = opW(o); bSeg(o.ax, o.at, o.c - w / 2, o.c + w / 2, Y, Math.min(fh, opSpec(o, fh).top), 0x9ad6ff, 0.3); info = (OP_KINDS[o.kind] || OP_KINDS.door).nm.toLowerCase(); }
        }
        if (bSame(s, hit)) cur = 'move';
      }
    }
  } else if (T === 'room') {
    const x1 = sn(L.x), z1 = sn(L.z);
    if (D && D.mode === 'room') { bBox(D.x0, D.z0, x1, z1, Y, 0.1, 0x5affd0, 0.25); info = `${Math.abs(x1 - D.x0).toFixed(1)} × ${Math.abs(z1 - D.z0).toFixed(1)} м`; bTag(info, (D.x0 + x1) / 2, Y + 1.2, (D.z0 + z1) / 2, '#a0ffe0'); }
    else bBox(x1 - 0.06, z1 - 0.06, x1 + 0.06, z1 + 0.06, Y, 0.6, 0x5affd0, 0.8);
    if (S.merge) info += (info ? ' · ' : '') + 'слияние';
  } else if (T === 'merge') {
    const H = bWallAt(b, f, L, 0.6, true);
    if (H && H.w.m) { bSeg(H.w.ax, H.w.at, H.w.u0, H.w.u1, Y, fh * 0.5, 0xffa040, 0.3, 0.16); info = 'разделить'; }
    else if (H && H.w.a >= 0 && H.w.b >= 0) { bSeg(H.w.ax, H.w.at, H.w.u0, H.w.u1, Y, fh, 0x5affd0, 0.35); info = 'слить'; }
    // пунктир по всем границам слитых комнат этажа
    for (const w of floorWalls(b, f, true)) if (w.m) bLine(w.ax === 'x' ? [[w.u0, w.at], [w.u1, w.at]] : [[w.at, w.u0], [w.at, w.u1]], Y + 0.05, 0xffa040, true);
  } else if (T === 'erase') {
    const seal = (o) => { const w = opW(o); bSeg(o.ax, o.at, o.c - w / 2, o.c + w / 2, Y, fh, 0x5affd0, 0.35); info = 'заделать пролом'; };
    if (D && D.mode === 'demo') { if (D.gap && !D.moved) seal(D.gap); else { const [a, c] = bDemoSpan(D); bSeg(D.W.ax, D.W.at, a, c, Y, fh, 0xff5a4a, 0.45); info = `снос ${(c - a).toFixed(1)} м`; } }
    else {
      const O = bOpening(b, f, L), Wn = wallNear(b, f, L.x, L.z, 0.35), Gp = Wn && bGapAt(b, f, Wn, L);
      if (O && O.hit) { const w = opW(O.hit); bSeg(O.hit.ax, O.hit.at, O.hit.c - w / 2, O.hit.c + w / 2, Y, Math.min(fh, opSpec(O.hit, fh).top), 0xff7a5a, 0.35); info = 'снести проём'; }
      else if (Gp) seal(Gp);
      else if (Wn) { const [a, c] = bDemoSpan({ W: Wn.wall, ua: Wn.ax === 'x' ? L.x : L.z, moved: false }); bSeg(Wn.ax, Wn.at, a, c, Y, fh, 0xff5a4a, 0.4); info = 'снести стену'; }
      else {
        const hit = bPick(b, f, L);
        if (hit && hit.k === 'stair') { for (const r of stairPlan(b, hit.s).rects) bBox(r[0], r[2], r[1], r[3], Y, 0.3, 0xff7a5a, 0.3); info = 'снести лестницу'; }
        else if (hit && hit.k === 'cut') { const q = rn(hit.c); bBox(q.x0, q.z0, q.x1, q.z1, Y, 0.05, 0xff7a5a, 0.3); info = 'заделать вырез'; }
        else if (hit && hit.k === 'room') { const q = rn(hit.r); bBox(q.x0, q.z0, q.x1, q.z1, Y, 0.05, 0xff7a5a, 0.3); info = 'снести комнату'; }
      }
    }
  } else if (T === 'door' || T === 'window') {
    // рамка проёма: ax/at — стена, c — центр, w — ширина, P — настройки
    const t = 0.3;
    const frameOp = (ax, at, c, w, P, col, op = 0.35) => { if (ax === 'x') bBox(c - w / 2, at - t, c + w / 2, at + t, Y + P.bot, P.top - P.bot, col, op); else bBox(at - t, c - w / 2, at + t, c + w / 2, Y + P.bot, P.top - P.bot, col, op); };
    const sel = bSelOp(b), OD = BLD.opDrag;
    if (sel && sel.f === f) { const P = opSpec(sel, fh), c = OD && OD.op === sel ? OD.c : sel.c; frameOp(sel.ax, sel.at, c, opW(sel), P, OD && OD.op === sel && !OD.ok ? 0xff7a5a : 0xffd060, 0.3); const q = sel.ax === 'x' ? [c, sel.at] : [sel.at, c]; bTag(`${opW(sel).toFixed(2)} × ${(P.top - P.bot).toFixed(2)} м`, q[0], Y + P.top + 0.4, q[1], '#ffe080'); }
    if (!OD) {
      const O = bOpening(b, f, L);
      if (O && O.hit) { if (O.hit !== sel) frameOp(O.hit.ax, O.hit.at, O.hit.c, opW(O.hit), opSpec(O.hit, fh), 0x9ad6ff, 0.3); }
      else if (O) { frameOp(O.W.ax, O.W.at, O.c, O.w, O.P, O.fits ? 0x5affd0 : 0xff7a5a); info = `${O.w.toFixed(2)} м`; }
    }
  } else if (T === 'stairs') {
    const hit = bPick(b, f, L);
    if (hit && hit.k === 'stair') { for (const r of stairPlan(b, hit.s).rects) bBox(r[0], r[2], r[1], r[3], Y, 0.05, 0x9ad6ff, 0.3); info = 'выбрать лестницу'; }
    else {
      const s = { f, x: sn(L.x), z: sn(L.z), dir: S.rot & 3, ...S.stair }, SP = stairPlan(bWithUp(b, f), s), ok = bStairOk(b, f, SP);
      bStairGhost(b, f, s, Y, ok ? 0x5affd0 : 0xff7a5a);
      info = `${STAIR_TYPES[SP.type]} · ${SP.D.w.toFixed(1)} м · ${SP.D.n} ступ.`;
    }
  } else if (T === 'cut') {
    if (f === 0) info = 'вырез — со второго этажа (PgUp)';
    else if (D && D.mode === 'cut') { const r = rn({ x0: D.x0, z0: D.z0, x1: sn(L.x), z1: sn(L.z) }); const n = bCutCells(b, f, r, S.cutShape, Y, 0x9a8af5); bLine(S.cutShape === 'oval' ? ovalPts(r) : rectPts(r), Y + 0.08, 0xc8beff); info = `${(r.x1 - r.x0).toFixed(1)} × ${(r.z1 - r.z0).toFixed(1)} м · клеток ${n}`; }
    else { const hit = bPick(b, f, L); if (hit && hit.k === 'cut') { const q = rn(hit.c); bBox(q.x0, q.z0, q.x1, q.z1, Y, 0.05, 0x9ad6ff, 0.3); info = 'выбрать вырез'; } else { const x1 = sn(L.x), z1 = sn(L.z); bBox(x1 - 0.06, z1 - 0.06, x1 + 0.06, z1 + 0.06, Y, 0.6, 0x9a8af5, 0.8); } }
  } else if (T === 'paintWall') {
    const W = wallNear(b, f, L.x, L.z, 1.0); if (W) { const v = (W.ax === 'x' ? L.z : L.x) - W.at, o = 0.12 * (v < 0 ? -1 : 1); bSeg(W.ax, W.at + o, W.wall.u0, W.wall.u1, Y, fh, 0xffd060, 0.4, 0.08); }
  } else if (T === 'paintFloor') {
    const k = roomAt(b, f, L.x, L.z), r = k >= 0 ? rn(b.floors[f].rooms[k]) : null; if (r) bBox(r.x0, r.z0, r.x1, r.z1, Y, 0.05, 0xffd060, 0.3);
  } else if (T === 'decor') {
    const DS = bDecorSpot(b, f, L, e);
    if (!DS) bGhostOff();
    else {
      if (BLD.ghostId !== DS.id) { bGhostOff(); const { g } = buildItem({ k: 'prop', id: DS.id, seed: 7 }); g.traverse((o) => { if (o.material) { o.material = (Array.isArray(o.material) ? o.material : [o.material]).map((m) => { const c = m.clone(); c.transparent = true; c.opacity = 0.6; return c; }); if (o.material.length === 1) o.material = o.material[0]; } }); BLD.ghost = g; BLD.ghostId = DS.id; ghostRoot.add(g); }
      BLD.ghost.position.set(DS.x, DS.d.ceil ? Y : DS.y, DS.z); BLD.ghost.rotation.y = DS.r * PI / 180;
      if (DS.mode === 'wall' || DS.mode === 'top') { const q = bLocal(it, DS); bTag(DS.mode === 'wall' ? 'на стену' : 'сверху', q.x, DS.y + (DS.d.h || 1) + 0.45, q.z, '#a0ffe0'); }
    }
  }
  cv.style.cursor = cur;
  bHud(`x <b>${L.x.toFixed(1)}</b> z <b>${L.z.toFixed(1)}</b> · этаж <b>${f + 1}</b>${info ? ' · ' + info : ''}`);
}
function bldPointer(type, e) {
  const it = bItem(); if (!it) { exitBuild(); return false; }
  const b = it.b, S = ED.build, f = S.floor, T = S.tool, D = BLD.drag;
  const q = groundAt(e, floorY(b, f)), L = q && bLocal(it, q), sn = (v) => snapTo(v, e.altKey ? 0.1 : BG);
  if (type === 'move') {
    // проём тащится вдоль своей стены
    const OD = BLD.opDrag;
    if (OD && L) { const w = opW(OD.op), c = r2(snapTo(OD.op.ax === 'x' ? L.x : L.z, e.altKey ? 0.05 : 0.25)), W = bOpWall(b, OD.op); const cc = W ? Math.min(W.u1 - w / 2 - 0.1, Math.max(W.u0 + w / 2 + 0.1, c)) : OD.op.c; OD.c = r2(cc); OD.ok = bOpFits(b, OD.op, OD.c, w); if (Math.abs(OD.c - OD.op.c) > 1e-3) OD.moved = true; }
    if (D && L) {
      if (D.mode === 'edge') { const v = sn(D.edge[0] === 'x' ? L.x : L.z), q0 = rn(D.r), lo = D.edge[1] === '0'; D.v = lo ? Math.min(v, q0[D.edge[0] + '1'] - 1) : Math.max(v, q0[D.edge[0] + '0'] + 1); }
      else if (D.mode === 'move') { D.dx = r2(sn(L.x - D.L0.x)); D.dz = r2(sn(L.z - D.L0.z)); }
      else if (D.mode === 'demo') { D.ub = D.W.ax === 'x' ? L.x : L.z; if (Math.hypot(e.clientX - D.sx, e.clientY - D.sy) > 6) D.moved = true; }
    }
    bHover(e); return true;
  }
  if (!L) { if (type === 'up') { BLD.drag = null; BLD.opDrag = null; } return true; }
  if (type === 'down') {
    if (T === 'select') {
      const s = bSelOk(b), ed = s && s.k === 'room' ? bEdgeAt(s.r, L) : null;
      if (ed) { BLD.drag = { mode: 'edge', r: s.r, edge: ed, v: rn(s.r)[ed] }; bHover(e); return true; }
      const hit = bPick(b, f, L);
      if (hit && hit.k === 'op' && !OP_KINDS[hit.op.kind]?.full) {
        // дверь или окно — их панель настройки (как у инструмента)
        S.tool = OP_KINDS[hit.op.kind]?.glass ? 'window' : 'door'; S.kind = hit.op.kind; S.selOp = hit.op; S.sel = null; bRefresh(); return true;
      }
      S.sel = bSame(s, hit) ? s : hit;
      if (S.sel && S.sel.k !== 'op') BLD.drag = { mode: 'move', hit: S.sel, L0: L, dx: 0, dz: 0 };
      renderRight(); bHover(e); return true;
    }
    if (T === 'room') { BLD.drag = { mode: 'room', x0: sn(L.x), z0: sn(L.z) }; return true; }
    if (T === 'cut') {
      if (f === 0) { toast('Первый этаж лежит на земле: вырез — со второго этажа (PgUp)'); return true; }
      const hit = bPick(b, f, L); if (hit && hit.k === 'cut') { S.sel = hit; bRefresh(); return true; }
      BLD.drag = { mode: 'cut', x0: sn(L.x), z0: sn(L.z) }; return true;
    }
    if (T === 'merge') {
      const H = bWallAt(b, f, L, 0.6, true); if (!H) return true;
      if (H.w.m) { const k = H.side < 0 ? H.w.a : H.w.b; edit(() => bSplitRoom(b, f, k)); toast('Комната отделена: между ними снова стена'); }
      else if (H.w.a >= 0 && H.w.b >= 0) { edit(() => bMergeRooms(b, f, H.w.a, H.w.b)); toast('Слито в одно помещение'); }
      bHover(e); return true;
    }
    if (T === 'erase') {
      const hit = pickAt(e).map((q2) => q2.object.userData.rec).find((r) => r.it.k === 'prop' && Math.abs((r.it.y || 0) - floorY(b, f)) < 2.5);
      if (hit) { edit(() => { doc.items = doc.items.filter((q2) => q2 !== hit.it); }); return true; }
      const O = bOpening(b, f, L); if (O && O.hit) { edit(() => { b.ops = b.ops.filter((q2) => q2 !== O.hit); }); bHover(e); return true; }
      const Wn = wallNear(b, f, L.x, L.z, 0.35);
      if (Wn) { const u = Wn.ax === 'x' ? L.x : L.z; BLD.drag = { mode: 'demo', W: Wn.wall, ua: u, ub: u, moved: false, sx: e.clientX, sy: e.clientY, gap: bGapAt(b, f, Wn, L) }; bHover(e); return true; }
      const pk = bPick(b, f, L);
      if (pk && pk.k === 'stair') edit(() => { b.stairs = b.stairs.filter((q2) => q2 !== pk.s); });
      else if (pk && pk.k === 'cut') edit(() => { b.floors[f].cuts = b.floors[f].cuts.filter((q2) => q2 !== pk.c); });
      else if (pk && pk.k === 'room') edit(() => { b.floors[f].rooms = b.floors[f].rooms.filter((q2) => q2 !== pk.r); });
      bHover(e); return true;
    }
    if (T === 'door' || T === 'window') {
      // щелчок по проёму — выбрать (и тащить вдоль стены), по стене — поставить новый с настройками панели
      const O = bOpening(b, f, L);
      if (!O) { if (S.selOp) { S.selOp = null; renderBuildUI(); } bHover(e); return true; }
      if (O.hit) {
        const cls = OP_KINDS[O.hit.kind]?.glass ? 'window' : 'door';
        S.selOp = O.hit; S.kind = O.hit.kind; if (S.tool !== cls) S.tool = cls;
        BLD.opDrag = { op: O.hit, c: O.hit.c, ok: true, moved: false }; renderBuildUI(); bHover(e); return true;
      }
      if (!O.fits) toast('Не влезает: стена короче проёма или мешает соседний');
      else { const op = { ...clone(bProto()), f, ax: O.W.ax, at: O.W.at, c: r2(O.c), w: O.w, kind: S.kind }; edit(() => { (b.ops ||= []).push(op); }); S.selOp = op; renderBuildUI(); }
      bHover(e); return true;
    }
    if (T === 'stairs') {
      const hit = bPick(b, f, L); if (hit && hit.k === 'stair') { S.sel = hit; bRefresh(); return true; }
      const s = { f, x: sn(L.x), z: sn(L.z), dir: S.rot & 3, ...clone(S.stair) };
      if (!bStairOk(b, f, stairPlan(bWithUp(b, f), s))) { toast('Лестнице нужно место: марш целиком в одной комнате, перед первой ступенью и за последней свободно'); return true; }
      edit(() => { ensureFloor(b, f + 1); (b.stairs ||= []).push(s); }); S.sel = { k: 'stair', s };
      if (!b.floors[f + 1].rooms.length) toast('Лестница готова: этаж выше — PgUp, там нарисуйте комнату над ней');
      bRefresh(); return true;
    }
    if (T === 'paintWall') {
      const W = wallNear(b, f, L.x, L.z, 1.0); if (!W) return true; const v = (W.ax === 'x' ? L.z : L.x) - W.at, ow = v < 0 ? W.wall.a : W.wall.b, tex = S.wall;
      edit(() => { const R = b.floors[f].rooms; if (ow < 0) b.ext.wall = tex; else if (e.shiftKey) for (const r of R) r.wall = tex; else { const g = R[ow].g; for (const r of R) if (r === R[ow] || (g != null && r.g === g)) r.wall = tex; } }); return true;
    }
    if (T === 'paintFloor') {
      const k = roomAt(b, f, L.x, L.z); if (k < 0) return true; const tex = S.floorTex;
      edit(() => { if (e.shiftKey) for (const r of b.floors[f].rooms) r.floor = tex; else b.floors[f].rooms[k].floor = tex; }); return true;
    }
    if (T === 'decor') {
      const DS = bDecorSpot(b, f, L, e); if (!DS) { toast('Выберите предмет в каталоге'); return true; }
      const Y = floorY(b, f), d = PROPS[DS.id], item = { k: 'prop', id: DS.id, x: DS.x, z: DS.z, r: DS.r, y: DS.y, seed: newSeed(), u: 'i' + (uidN++) };
      if (d.ceil) { item.cy = r2(Y + (b.floors[f]?.h ?? 2.8) - 0.02); delete item.y; }
      edit(() => { doc.items.push(item); }); return true;
    }
    return true;
  }
  if (type === 'up') {
    if (BLD.opDrag) { const OD = BLD.opDrag; BLD.opDrag = null; if (OD.moved && OD.ok) edit(() => { OD.op.c = OD.c; }); else if (OD.moved) toast('Сюда не влезает: край стены или соседний проём'); bHover(e); return true; }
    BLD.drag = null; if (!D) return true;
    if (D.mode === 'room') {
      const x1 = sn(L.x), z1 = sn(L.z);
      if (Math.abs(x1 - D.x0) >= 1 && Math.abs(z1 - D.z0) >= 1) {
        const nr = { x0: Math.min(D.x0, x1), z0: Math.min(D.z0, z1), x1: Math.max(D.x0, x1), z1: Math.max(D.z0, z1), floor: S.floorTex, wall: S.wall };
        let merged = 0;
        edit(() => { ensureFloor(b, f); const R = b.floors[f].rooms; R.push(nr); if (S.merge) { const k = R.length - 1; for (let q2 = 0; q2 < k; q2++) if (bTouch(R[q2], nr)) { bMergeRooms(b, f, q2, k); merged++; } } });
        if (merged) toast(`Слияние: открыто в соседние комнаты — ${merged}`);
      } else toast('Комната — не меньше 1 × 1 м');
    } else if (D.mode === 'cut') {
      const r = rn({ x0: D.x0, z0: D.z0, x1: sn(L.x), z1: sn(L.z) });
      if (r.x1 - r.x0 < 0.5 || r.z1 - r.z0 < 0.5) toast('Вырез — не меньше 0,5 × 0,5 м');
      else { const G = floorGrid(b, f), M = G && cutMask({ ...b, floors: b.floors.map((F, i) => (i === f ? { ...F, cuts: [{ ...r, shape: S.cutShape }] } : F)) }, f, G);
        if (!M || !M.some((v) => v)) toast('Вырез делается по полу комнаты');
        else { const c = { ...r, shape: S.cutShape, ...(S.cutRail ? {} : { rail: false }) }; edit(() => { (b.floors[f].cuts ||= []).push(c); }); S.sel = { k: 'cut', c }; renderRight(); } }
    } else if (D.mode === 'edge') { if (Math.abs(D.v - rn(D.r)[D.edge]) > 1e-3) edit(() => bResize(b, f, D.r, D.edge, D.v)); }
    else if (D.mode === 'move') { if (D.dx || D.dz) edit(() => bMoveThing(b, f, D.hit, D.dx, D.dz)); }
    else if (D.mode === 'demo' && D.gap && !D.moved) { edit(() => { b.ops = b.ops.filter((q) => q !== D.gap); }); toast('Пролом заделан: стена снова целая'); }
    else if (D.mode === 'demo') {
      const [a, c] = bDemoSpan(D); let res = false;
      edit(() => { res = bDemolish(b, f, D.W, a, c); });
      if (res === 'merge') toast('Стена снесена целиком: комнаты слились'); else if (!res) toast('Тут нечего сносить');
    }
    bHover(e); return true;
  }
  return false;
}
// удалить выбранное (комнату, лестницу, вырез, пролом)
function bDelSel(b) {
  const S = ED.build, s = bSelOk(b), f = S.floor; if (!s) return false;
  edit(() => {
    if (s.k === 'room') b.floors[f].rooms = b.floors[f].rooms.filter((q) => q !== s.r);
    if (s.k === 'stair') b.stairs = b.stairs.filter((q) => q !== s.s);
    if (s.k === 'cut') b.floors[f].cuts = b.floors[f].cuts.filter((q) => q !== s.c);
    if (s.k === 'op') b.ops = b.ops.filter((q) => q !== s.op);
  });
  S.sel = null; bRefresh(); return true;
}
function bldKey(e) {
  if (!ED.build) return false;
  const S = ED.build, it = bItem(), b = it && it.b;
  if (e.code === 'Escape') { if (BLD.drag) { BLD.drag = null; bClear(); } else if (BLD.opDrag) { BLD.opDrag = null; bClear(); } else if (S.sel) { S.sel = null; bRefresh(); } else if (S.selOp) { S.selOp = null; renderBuildUI(); bClear(); } else exitBuild(); return true; }
  if (e.code === 'Delete' || e.code === 'Backspace') {
    const op = b && bSelOp(b);
    if (op) { edit(() => { b.ops = b.ops.filter((q) => q !== op); }); S.selOp = null; renderBuildUI(); bClear(); return true; }
    if (b) bDelSel(b); return true;
  }
  if (e.code === 'KeyR') {
    const s = b && bSelOk(b);
    if (s && s.k === 'stair') edit(() => { s.s.dir = (s.s.dir + (e.shiftKey ? 3 : 1)) & 3; });
    else if (e.shiftKey && S.tool === 'decor') S.rotFine = ((S.rotFine || 0) + 15) % 90; else S.rot = (S.rot + (e.shiftKey ? 3 : 1)) % 4;
    if (BLD.last) bHover(BLD.last.e); return true;
  }
  if (e.code === 'PageUp') { bFloor(1); return true; } if (e.code === 'PageDown') { bFloor(-1); return true; }
  if (e.code.startsWith('Arrow') && b && bSelOk(b)) { const st = e.altKey ? 0.1 : BG, [dx, dz] = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.code]; edit(() => bMoveThing(b, S.floor, S.sel, dx, dz)); if (BLD.last) bHover(BLD.last.e); return true; }
  if (B_KEYS[e.code] && !e.altKey && !e.shiftKey) { bSetTool(B_KEYS[e.code]); return true; }
  return false;
}
function bSetTool(k) {
  const S = ED.build, was = S.tool; S.tool = k; BLD.drag = null; BLD.opDrag = null;
  if (k !== 'decor') bGhostOff();
  if ((k === 'roof') !== (was === 'roof')) bRebuild();
  renderBuildUI(); renderRight(); bClear(); status(); if (BLD.last) bHover(BLD.last.e);
}
function bFloorTo(f) {
  const it = bItem(); if (!it) return; const S = ED.build;
  S.floor = Math.max(0, Math.min(it.b.floors.length, f)); S.sel = null; S.selOp = null; S.confirmDel = false; BLD.drag = null;
  bRebuild(); renderBuildUI(); renderRight(); bClear(); if (BLD.last) bHover(BLD.last.e);
}
function bFloor(d) { if (ED.build) bFloorTo(ED.build.floor + d); }
// копия этажа над ним: комнаты, вырезы, окна, проломы и внутренние двери (входные двери наверху ни к чему)
function bCopyFloor(b, f) {
  edit(() => {
    const walls = floorWalls(b, f), cp = clone(b.floors[f]); b.floors.splice(f + 1, 0, cp);
    for (const o of b.ops || []) if (o.f > f) o.f++;
    for (const s of b.stairs || []) if (s.f > f) s.f++;
    for (const o of (b.ops || []).filter((q) => q.f === f)) {
      const K = OP_KINDS[o.kind] || OP_KINDS.door, W = walls.find((w) => w.ax === o.ax && Math.abs(w.at - o.at) < 0.01 && o.c > w.u0 - 0.01 && o.c < w.u1 + 0.01);
      if (!K.glass && !K.full && (!W || W.a < 0 || W.b < 0)) continue;
      b.ops.push({ ...clone(o), f: f + 1 });
    }
  });
  bFloorTo(f + 1); toast(`Этаж ${f + 1} скопирован наверх`);
}
function bDelFloor(b, f) {
  edit(() => {
    b.floors.splice(f, 1);
    b.ops = (b.ops || []).filter((o) => o.f !== f); for (const o of b.ops) if (o.f > f) o.f--;
    b.stairs = (b.stairs || []).filter((s) => s.f !== f); for (const s of b.stairs) if (s.f > f) s.f--;
    b.stairs = b.stairs.filter((s) => s.f + 1 < b.floors.length);
    if (!b.floors.length) b.floors.push({ h: 2.8, rooms: [] });
  });
  bFloorTo(Math.min(f, b.floors.length - 1)); toast('Этаж удалён · Ctrl+Z — вернуть');
}
// ---- панели
function bCss() {
  if (document.getElementById('bldCss')) return;
  const st = document.createElement('style'); st.id = 'bldCss';
  st.textContent = `body.bld-on #palTabs, body.bld-on #search, body.bld-on #pal { display: none }
#bldL { display: flex; height: 100%; min-height: 0 }
#bldL .brail { flex: none; display: flex; flex-direction: column; gap: 3px; padding: 6px 4px; border-right: 1px solid var(--line); overflow-y: auto; background: #121417 }
#bldL .tbtn { width: 40px; height: 40px; padding: 0; position: relative; display: flex; align-items: center; justify-content: center; background: #1b1e22; border: 1px solid #2a2d32; border-radius: 7px; flex: none }
#bldL .tbtn svg { width: 21px; height: 21px }
#bldL .tbtn kbd { position: absolute; right: 2px; bottom: 1px; font: 9px/1 ui-monospace, Consolas, monospace; color: var(--dim); background: none; border: 0; padding: 0 }
#bldL .tbtn:hover { border-color: #4a4f57 } #bldL .tbtn.on { background: #3a2e14; border-color: var(--acc) } #bldL .tbtn.on kbd { color: var(--acc) }
#bldL .rsep { height: 1px; background: var(--line); margin: 3px 2px; flex: none }
#bldL .bopt { flex: 1; min-width: 0; overflow-y: auto; padding: 8px 8px 14px; display: flex; flex-direction: column; gap: 7px }
#bldL .bopt h3 { margin: 0 }
.bhint { color: var(--dim); font-size: 11.5px; line-height: 1.4 }
.bsec { display: flex; flex-direction: column; gap: 4px }
.bsec .lbl, .row2 .lbl { font-size: 10px; color: var(--acc); text-transform: uppercase; letter-spacing: .06em }
.bsec .chips { display: flex; flex-wrap: wrap; gap: 4px }
.bsec .sws { display: flex; flex-wrap: wrap; gap: 4px }
.bsec .sw { width: 34px; height: 34px; border-radius: 6px; border: 2px solid #2a2d32; background-size: cover; image-rendering: pixelated; cursor: pointer; flex: none }
.bsec .sw.on { border-color: var(--acc) } .bsec .sw img { width: 100%; height: 100%; border-radius: 4px }
.row2 { display: flex; gap: 5px; flex-wrap: wrap; align-items: center } .row2 input[type=number] { width: 58px }
#bldHud { position: absolute; left: 10px; bottom: 10px; z-index: 4; font: 11px/1.4 ui-monospace, Consolas, monospace; color: #f2f0ea; background: rgba(0,0,0,.6); border-radius: 6px; padding: 4px 8px; pointer-events: none; white-space: nowrap }
#bldHud b { color: var(--acc); font-weight: 600 }
.bfl { display: flex; flex-direction: column; gap: 3px } .bfl button { text-align: left; display: flex; justify-content: space-between; gap: 6px; align-items: baseline }
.bfl button small { color: var(--dim) } .bfl button.on small { color: var(--acc) }
.bconfirm { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; padding: 6px; border: 1px solid var(--bad); border-radius: 6px; margin: 4px 0 }
button.danger { color: var(--bad) }`;
  document.head.append(st);
}
// строка выбора: метка и «пилюли»; образцы текстур
function bChips(box, label, list, cur, pick) {
  const c = h('div', { cls: 'chips' });
  for (const [k, nm] of list) { const x = h('span', { cls: 'chip' + (cur === k ? ' on' : '') }, nm); x.onclick = () => { pick(k); bRefresh(); }; c.append(x); }
  box.append(h('div', { cls: 'bsec' }, h('span', { cls: 'lbl' }, label), c));
}
function bSw(box, label, list, cur, pick) {
  const c = h('div', { cls: 'sws' });
  for (const t of list) { const sw = h('div', { cls: 'sw' + (cur === t ? ' on' : ''), title: TEX_NM[t] || t }); sw.style.backgroundImage = `url(${texThumb(t)})`; sw.onclick = () => { pick(t); bRefresh(); }; c.append(sw); }
  box.append(h('div', { cls: 'bsec' }, h('span', { cls: 'lbl' }, label), c));
}
function bNum(label, v, step, min, max, apply) {
  const e = h('input', { type: 'number', step, min, max }); e.value = r2(v);
  e.onchange = () => { let x = parseFloat(e.value); if (!isFinite(x)) { e.value = r2(v); return; } apply(r2(Math.max(min, Math.min(max, x)))); bRefresh(); };
  return [h('span', { cls: 'lbl' }, label), e];
}
// панель проёма: выбранного (правится сразу) или нового (так встанет следующий)
const LEAF_TEX = ['wood_dark', 'wood', 'metal_dark', 'metal', 'carbon', 'container_red', 'container_blue', 'container_green', 'rust'];
const OP_KEYS = ['b', 't', 'leaves', 'state', 'hinge', 'swing', 'glass', 'mull', 'trim', 'leafTex'];
function bOpPanel(b, S, cat) {
  const chips = (label, list, cur, pick) => bChips(cat, label, list, cur, pick), swRow = (label, list, cur, pick) => bSw(cat, label, list, cur, pick);
  let sel = bSelOp(b);
  if (sel && (OP_KINDS[sel.kind]?.glass ? 'window' : 'door') !== S.tool) sel = null;   // выбран проём другого инструмента
  if (!sel) S.selOp = null;
  const kinds = S.tool === 'door' ? ['door', 'double', 'arch'] : ['window', 'wide', 'pano'];
  const fh = b.floors[sel ? sel.f : S.floor]?.h ?? 2.8;
  const T = sel || bProto(), kind = sel ? sel.kind : S.kind, P = opSpec({ kind, ...T }, fh);
  // set: значение в выбранный проём (с отменой) или в настройки нового
  const set = (fn) => { if (sel) edit(() => fn(sel)); else fn(T); };
  cat.append(h('div', { cls: 'bhint' }, sel ? 'Выбран проём: настройки применяются сразу. Тяните его вдоль стены, Del — убрать, Esc — снять выбор' : 'Новый проём: настройте и щёлкните по стене. Щелчок по проёму — выбрать его'));
  chips('Вид', kinds.map((k) => [k, OP_KINDS[k].nm]), kind, (k) => { if (sel) { const w = OP_KINDS[k].w; edit(() => { sel.kind = k; delete sel.leaves; if (bOpFits(b, sel, sel.c, w)) sel.w = w; }); } else S.kind = k; });
  const W = sel && bOpWall(b, sel), maxW = W ? r2(W.u1 - W.u0 - 0.2) : 8;
  cat.append(h('div', { cls: 'row2' },
    ...bNum('Ширина, м', P.w, 0.05, 0.4, maxW, (x) => { if (sel && !bOpFits(b, sel, sel.c, x)) { toast('Так не влезает: край стены или соседний проём'); return; } set((o) => { o.w = x; }); }),
    ...bNum('Высота, м', P.top - P.bot, 0.05, 0.4, fh - 0.05, (x) => set((o) => { o.t = r2(Math.min(fh - 0.05, P.bot + x)); })),
    ...bNum('От пола, м', P.bot, 0.05, 0, fh - 0.5, (x) => set((o) => { const hh = P.top - P.bot; o.b = x; o.t = r2(Math.min(fh - 0.05, x + hh)); }))));
  if (!P.win) {
    chips('Створки', [[0, 'нет'], [1, 'одна'], [2, 'две']], P.leaves, (n) => set((o) => { o.leaves = n; }));
    if (P.leaves > 0) {
      chips('Дверь', [['open', 'открыта'], ['ajar', 'приоткрыта'], ['closed', 'закрыта (не пройти)']], P.state, (v) => set((o) => { o.state = v; }));
      chips('Открывается', [['in', 'внутрь'], ['out', 'наружу']], P.swing, (v) => set((o) => { o.swing = v; }));
      if (P.leaves === 1) chips('Петли', [['l', '◧ с одного края'], ['r', 'с другого ◨']], P.hinge, (v) => set((o) => { o.hinge = v; }));
      swRow('Створка', LEAF_TEX, P.leafTex, (t) => set((o) => { o.leafTex = t; }));
    }
  } else {
    chips('Стекло', [[true, 'есть'], [false, 'нет (пустая рама)']], P.glass, (v) => set((o) => { o.glass = v; }));
    chips('Рама', [['none', 'цельное'], ['v', 'две створки'], ['cross', 'крест'], ['h', 'с фрамугой'], ['grid', 'сетка']], P.mull, (v) => set((o) => { o.mull = v; }));
    chips('Створки', [['closed', 'закрыты'], ['open', 'распахнуты']], P.state, (v) => set((o) => { o.state = v; }));
    if (P.state === 'open' && !['v', 'cross', 'grid'].includes(P.mull)) chips('Петли', [['l', '◧ с одного края'], ['r', 'с другого ◨']], P.hinge, (v) => set((o) => { o.hinge = v; }));
  }
  chips('Наличник', [[true, 'есть'], [false, 'нет']], P.trim, (v) => set((o) => { if (v) delete o.trim; else o.trim = false; }));
  const row = h('div', { cls: 'row2' });
  row.append(h('button', { onclick: () => { set((o) => { for (const k of OP_KEYS) delete o[k]; o.w = sel ? (bOpFits(b, sel, sel.c, OP_KINDS[kind].w) ? OP_KINDS[kind].w : o.w) : undefined; if (o.w === undefined) delete o.w; }); bRefresh(); } }, 'Как у вида'));
  if (sel) row.append(h('button', { cls: 'danger', onclick: () => { edit(() => { b.ops = b.ops.filter((q) => q !== sel); }); S.selOp = null; bRefresh(); } }, 'Убрать'), h('button', { onclick: () => { S.selOp = null; bRefresh(); } }, 'Снять выбор'));
  cat.append(row);
}
// панель лестницы: выбранной (правится сразу) или новой
function bStairPanel(b, box, sel) {
  const S = ED.build, T = sel || S.stair, set = (fn) => { if (sel) edit(() => fn(sel)); else { fn(T); bPrefs(); } };
  bChips(box, 'Вид', Object.entries(STAIR_TYPES), STAIR_TYPES[T.type] ? T.type : 'straight', (v) => set((o) => { o.type = v; }));
  if (T.type === 'L' || T.type === 'U') bChips(box, 'Второй марш', [[-1, '↰ налево'], [1, 'направо ↱']], T.turn === -1 ? -1 : 1, (v) => set((o) => { o.turn = v; }));
  box.append(h('div', { cls: 'row2' }, ...bNum('Ширина, м', T.w || 1, 0.1, 0.8, 3, (x) => set((o) => { o.w = x; }))));
  bChips(box, 'Перила', [['auto', 'где нет стены'], ['all', 'со всех сторон'], ['none', 'без перил']], T.rail || 'auto', (v) => set((o) => { o.rail = v; }));
  bChips(box, 'Перила здания', RAIL_STYLES, b.ext.rail || 'metal', (v) => edit(() => { b.ext.rail = v; }));
  bSw(box, 'Ступени', STEP_TEX, T.tex || 'wood_dark', (t) => set((o) => { o.tex = t; }));
  if (sel) {
    const SP = stairPlan(b, sel);
    box.append(h('div', { cls: 'bhint' }, `${STAIR_TYPES[SP.type]}: ${SP.D.n} ступеней по ${(SP.D.sh * 100).toFixed(0)} см, подъём ${SP.D.rise.toFixed(2)} м`));
    box.append(h('div', { cls: 'row2' }, h('button', { onclick: () => edit(() => { sel.dir = (sel.dir + 1) & 3; }) }, 'Повернуть (R)'), h('button', { cls: 'danger', onclick: () => { edit(() => { b.stairs = b.stairs.filter((q) => q !== sel); }); S.sel = null; bRefresh(); } }, 'Убрать')));
  }
}
// панель выреза: выбранного или нового
function bCutPanel(b, box, sel) {
  const S = ED.build;
  bChips(box, 'Форма', [['rect', 'прямоугольник'], ['oval', 'овал']], sel ? sel.shape || 'rect' : S.cutShape, (v) => { if (sel) edit(() => { sel.shape = v; }); else { S.cutShape = v; bPrefs(); } });
  bChips(box, 'Перила по краю', [[true, 'есть'], [false, 'нет']], sel ? sel.rail !== false : S.cutRail, (v) => { if (sel) edit(() => { if (v) delete sel.rail; else sel.rail = false; }); else { S.cutRail = v; bPrefs(); } });
  bChips(box, 'Перила здания', RAIL_STYLES, b.ext.rail || 'metal', (v) => edit(() => { b.ext.rail = v; }));
  if (sel) { const q = rn(sel); box.append(h('div', { cls: 'bhint' }, `Вырез ${(q.x1 - q.x0).toFixed(1)} × ${(q.z1 - q.z0).toFixed(1)} м`), h('div', { cls: 'row2' }, h('button', { cls: 'danger', onclick: () => { edit(() => { b.floors[S.floor].cuts = b.floors[S.floor].cuts.filter((c) => c !== sel); }); S.sel = null; bRefresh(); } }, 'Заделать'))); }
}
// левая панель: столбик инструментов и настройки выбранного инструмента
function renderBuildUI() {
  bCss(); const it = bItem(); if (!it) return; const b = it.b, S = ED.build;
  b.ext ||= {}; b.roof ||= { type: 'gable', tex: 'metal_dark', pitch: 0.55 };
  if (BLD.el) BLD.el.remove();
  const el = h('div', { id: 'bldL' }); BLD.el = el; $('left').append(el);
  const rail = h('div', { cls: 'brail' });
  B_GROUPS.forEach((g, gi) => {
    if (gi) rail.append(h('div', { cls: 'rsep' }));
    for (const k of g) { const t = B_TOOLS.find((q) => q[0] === k), btn = h('button', { cls: 'tbtn' + (S.tool === k ? ' on' : ''), title: `${t[2]} (${t[1]})`, 'aria-label': t[2], onclick: () => bSetTool(k) }); btn.innerHTML = (B_ICONS[k] || '') + `<kbd>${t[1]}</kbd>`; rail.append(btn); }
  });
  const opt = h('div', { cls: 'bopt' }); el.append(rail, opt);
  const t = B_TOOLS.find((q) => q[0] === S.tool) || B_TOOLS[0];
  opt.append(h('h3', {}, `${t[2]} · ${t[1]}`));
  const sel = bSelOk(b);
  if (S.tool === 'room') {
    opt.append(h('button', { cls: S.merge ? 'on' : '', title: 'Новая комната, пристроенная к готовой, открывается в неё: стена между ними не строится', onclick: () => { S.merge = !S.merge; bPrefs(); bRefresh(); } }, `Слияние комнат: ${S.merge ? 'вкл' : 'выкл'}`));
    bSw(opt, 'Стены', WALL_TEX, S.wall, (x) => { S.wall = x; });
    bSw(opt, 'Пол', FLOOR_TEX, S.floorTex, (x) => { S.floorTex = x; });
  }
  if (S.tool === 'paintWall') bSw(opt, 'Стены', WALL_TEX, S.wall, (x) => { S.wall = x; });
  if (S.tool === 'paintFloor') bSw(opt, 'Пол', FLOOR_TEX, S.floorTex, (x) => { S.floorTex = x; });
  if (S.tool === 'door' && !['door', 'double', 'arch'].includes(S.kind)) S.kind = 'door';
  if (S.tool === 'window' && !['window', 'wide', 'pano'].includes(S.kind)) S.kind = 'window';
  if (S.tool === 'door' || S.tool === 'window') bOpPanel(b, S, opt);
  // слева — как встанет новая; выбранная настраивается справа
  if (S.tool === 'stairs') { if (sel && sel.k === 'stair') opt.append(h('div', { cls: 'bhint' }, 'Выбранная лестница настраивается справа. Здесь — как встанет новая')); bStairPanel(b, opt, null); }
  if (S.tool === 'cut') { if (S.floor === 0) opt.append(h('div', { cls: 'bhint' }, 'Первый этаж лежит на земле: вырез — со второго этажа (PgUp)')); else if (sel && sel.k === 'cut') opt.append(h('div', { cls: 'bhint' }, 'Выбранный вырез настраивается справа. Здесь — как встанет новый')); bCutPanel(b, opt, null); }
  if (S.tool === 'roof') {
    bChips(opt, 'Вид', [['flat', 'Плоская с парапетом'], ['gable', 'Двускатная'], ['hip', 'Вальмовая'], ['none', 'Без крыши']], b.roof.type, (k) => edit(() => { b.roof.type = k; }));
    bSw(opt, 'Кровля', ROOF_TEX, b.roof.tex, (x) => edit(() => { b.roof.tex = x; }));
    const pitch = h('input', { type: 'range', min: 0.2, max: 1.2, step: 0.05 }); pitch.value = b.roof.pitch ?? 0.55; pitch.onchange = () => edit(() => { b.roof.pitch = +pitch.value; });
    opt.append(h('div', { cls: 'bsec' }, h('span', { cls: 'lbl' }, 'Уклон'), pitch));
    bChips(opt, 'Игрок внутри', [[true, 'прятать верх'], [false, 'всё видно']], b.hide !== false, (v) => edit(() => { if (v) delete b.hide; else b.hide = false; }));
  }
  if (S.tool === 'facade') {
    bSw(opt, 'Фасад', WALL_TEX, b.ext.wall, (x) => edit(() => { b.ext.wall = x; }));
    bSw(opt, 'Наличники', TRIM_TEX, b.ext.trim, (x) => edit(() => { b.ext.trim = x; }));
    bSw(opt, 'Цоколь', ['concrete', 'concrete_dark', 'rock', 'brick', 'marble', 'carbon'], b.ext.base, (x) => edit(() => { b.ext.base = x; }));
    bChips(opt, 'Перила', RAIL_STYLES, b.ext.rail || 'metal', (v) => edit(() => { b.ext.rail = v; }));
  }
  if (S.tool === 'decor') {
    bChips(opt, 'Раздел', PROP_GROUPS.map((g, i) => [i, g[0]]), S.cat, (i) => { S.cat = i; });
    if (S.decor && PROPS[S.decor]) { const mk = { k: 'prop', id: S.decor }; bChips(opt, 'Ставить (Ctrl)', [[true, 'на стену и стол'], [false, 'на пол']], stickOn(mk), (v) => { if (wallish(mk)) ED.stickW = v; else ED.stickF = v; }); }
    const r = h('div', { cls: 'sws' });
    for (const id of (PROP_GROUPS[S.cat] || PROP_GROUPS[0])[1]) { if (!PROPS[id]) continue; const sw = h('div', { cls: 'sw' + (S.decor === id ? ' on' : ''), title: PROP_NM[id] || id }), img = h('img', { alt: '' }); sw.append(img); thumbFor({ key: 'p:' + id, make: () => ({ k: 'prop', id }) }, img); sw.onclick = () => { S.decor = id; bGhostOff(); bRefresh(); }; r.append(sw); }
    opt.append(h('div', { cls: 'bsec' }, h('span', { cls: 'lbl' }, 'Предмет'), r));
  }
  opt.append(h('div', { cls: 'bhint' }, t[3]));
}
// правая панель: здание, этажи, вид, выбранное
function renderBuildRight(el) {
  const it = bItem(); if (!it) return; const b = it.b, S = ED.build, nF = b.floors.length, f = S.floor;
  el.append(h('div', { cls: 'row' }, h('h3', { style: 'flex:1;margin:0' }, 'Здание'), h('button', { cls: 'pri', onclick: exitBuild }, 'Готово ✓')));
  const rooms = b.floors.reduce((s, F) => s + F.rooms.length, 0), cuts = b.floors.reduce((s, F) => s + (F.cuts || []).length, 0);
  el.append(h('div', { cls: 'note' }, `Этажей ${nF} · комнат ${rooms} · проёмов ${(b.ops || []).length} · лестниц ${(b.stairs || []).length}${cuts ? ' · вырезов ' + cuts : ''}`));
  el.append(h('h4', {}, 'Этажи'));
  const fl = h('div', { cls: 'bfl' });
  if (f >= nF) fl.append(h('button', { cls: 'on' }, `Этаж ${nF + 1}`, h('small', {}, 'новый: нарисуйте комнату')));
  for (let k = nF - 1; k >= 0; k--) { const F = b.floors[k]; fl.append(h('button', { cls: f === k ? 'on' : '', onclick: () => bFloorTo(k) }, `Этаж ${k + 1}`, h('small', {}, `${F.rooms.length} комн. · ${(F.h ?? 2.8).toFixed(1)} м`))); }
  el.append(fl);
  const act = h('div', { cls: 'row' });
  act.append(h('button', { title: 'Новый этаж сверху', onclick: () => bFloorTo(nF) }, '+ Этаж'));
  if (f < nF) act.append(h('button', { title: 'Копия этого этажа над ним: комнаты, окна, внутренние двери', onclick: () => bCopyFloor(b, f) }, 'Копия'), h('button', { cls: 'danger', onclick: () => { S.confirmDel = true; renderRight(); } }, 'Удалить'));
  el.append(act);
  if (S.confirmDel && f < nF) el.append(h('div', { cls: 'bconfirm' }, h('span', {}, `Удалить этаж ${f + 1} со всеми комнатами?`), h('button', { cls: 'danger', onclick: () => { S.confirmDel = false; bDelFloor(b, f); } }, 'Удалить'), h('button', { onclick: () => { S.confirmDel = false; renderRight(); } }, 'Отмена')));
  if (f < nF) { const hh = h('input', { type: 'number', step: 0.1, min: 2.2, max: 8, style: 'width:64px' }); hh.value = b.floors[f].h ?? 2.8; hh.onchange = () => edit(() => { b.floors[f].h = Math.max(2.2, Math.min(8, +hh.value || 2.8)); }); el.append(h('div', { cls: 'row' }, h('label', {}, 'Высота этажа, м'), hh)); }
  el.append(h('h4', {}, 'Вид'));
  bChips(el, 'Стены', [['up', 'высокие'], ['low', 'низкие'], ['down', 'убраны']], S.walls, (v) => { S.walls = v; bRebuild(); });
  bChips(el, 'Этаж ниже', [[true, 'контур'], [false, 'нет']], S.ghost, (v) => { S.ghost = v; bPrefs(); });
  el.append(h('div', { cls: 'row' }, h('button', { cls: ED.plan ? 'on' : '', onclick: () => { setCam('plan'); renderRight(); } }, 'План'), h('button', { cls: !ED.plan && !ED.walk ? 'on' : '', onclick: () => { setCam('orbit'); renderRight(); } }, '3D'), h('small', { cls: 'note' }, 'Tab')));
  el.append(h('h4', {}, 'Выбрано'));
  const s = bSelOk(b);
  if (!s) el.append(h('div', { cls: 'note' }, 'Ничего. Инструмент «Выбор» (V): щелчок по комнате, лестнице, вырезу или пролому'));
  else if (s.k === 'room') {
    const r = s.r, R = b.floors[f].rooms, k = R.indexOf(r), q = rn(r), grp = r.g != null ? R.filter((x) => x.g === r.g) : [r];
    el.append(h('div', { cls: 'note' }, `Комната ${(q.x1 - q.x0).toFixed(1)} × ${(q.z1 - q.z0).toFixed(1)} м${grp.length > 1 ? ` · слита ещё с ${grp.length - 1}` : ''}`));
    bSw(el, 'Пол', FLOOR_TEX, r.floor || 'parquet', (x) => edit(() => { r.floor = x; }));
    bSw(el, 'Стены', WALL_TEX, r.wall || 'plaster', (x) => edit(() => { for (const g of grp) g.wall = x; }));
    bChips(el, 'Свет', [[true, 'лампа'], [false, 'нет']], r.light !== false, (v) => edit(() => { if (v) delete r.light; else r.light = false; }));
    const row = h('div', { cls: 'row' });
    if (grp.length > 1) row.append(h('button', { title: 'Отделить от слитых: между ними снова стены', onclick: () => edit(() => bSplitRoom(b, f, k)) }, 'Отделить'));
    row.append(h('button', { cls: 'danger', onclick: () => bDelSel(b) }, 'Снести комнату'));
    el.append(row);
  } else if (s.k === 'stair') bStairPanel(b, el, s.s);
  else if (s.k === 'cut') bCutPanel(b, el, s.c);
  else if (s.k === 'op') {
    const o = s.op, K = OP_KINDS[o.kind] || OP_KINDS.door;
    el.append(h('div', { cls: 'note' }, `${K.nm} · ${opW(o).toFixed(2)} м`));
    el.append(h('div', { cls: 'row' }, h('button', { cls: 'danger', onclick: () => bDelSel(b) }, K.full ? 'Заделать (вернуть стену)' : 'Убрать')));
  }
  el.append(h('h4', {}, 'Клавиши'));
  el.append(h('div', { cls: 'bhint' }, 'Буквы на кнопках — инструменты. R — поворот, PgUp/PgDn — этаж, стрелки — сдвиг выбранного, Del — удалить, Esc — снять выбор (ещё раз — выйти), Ctrl+Z — отменить, Tab — план и 3D, WASD и правая кнопка — камера'));
}
function newBuildingHere() {
  const it = { k: 'building', x: r2(snapTo(V.tx, 1)), z: r2(snapTo(V.tz, 1)), r: 0, b: newBuilding(), seed: newSeed(), u: 'i' + (uidN++) };
  if (doc.indoor) it.b.roof.type = 'flat';
  edit(() => { doc.items.push(it); });
  enterBuild(it.u); toast('Стройка: тяните рамку — это комната. Esc или «Готово» — выйти', 4000);
}

// ================================================================== свои модели и вывески
// сохранить модель (новую — под свободным именем) и обновить всё, где она стоит
async function saveModel(doc, name, place) {
  if (!name) { const base = slug(doc.title) || 'model'; name = base; let i = 2; while (userModel(name)) name = `${base}_${i++}`; }
  try { await post(`rooms/model/${name}.json`, doc); } catch (e) { toast('Не сохранилось: ' + e.message, 4000); return null; }
  await loadTemplates(); TH.cache.delete('m:' + name); _bbc.clear(); shellKey = ''; syncScene(); renderPal(); renderRight();
  $('dlg').classList.remove('on');
  if (place) {
    // палитра «Префабы» — там свои модели; инструмент сразу ставит новую
    ED.pal = 'prefabs'; for (const q of document.querySelectorAll('#palTabs .tab')) q.classList.toggle('on', q.dataset.pal === 'prefabs');
    const e = palEntries().find((q) => q.key === 'm:' + name); if (e) setTool(e); else renderPal();
  }
  toast(place ? `«${doc.title}» готова — щёлкните, куда поставить` : `«${doc.title}» обновлена во всех комнатах`, 3500);
  return name;
}
const fileInp = (accept, multi, onpick) => { const f = h('input', { type: 'file', accept }); if (multi) f.multiple = true; f.onchange = () => { if (f.files.length) onpick([...f.files]); }; return f; };
const numInp = (v, step, min, max) => { const e = h('input', { type: 'number', step }); e.value = v; e.min = min; e.max = max; return e; };
const chk = (v) => { const e = h('input', { type: 'checkbox' }); e.checked = !!v; return e; };
// 3D-модель: GLB / GLTF (+ её файлы) / OBJ (+ картинка). Модель встаёт по центру, низом на пол, нужной высоты
function openModelImport(M = null) {
  const box = $('dlgBox'); box.innerHTML = '';
  box.append(h('h3', {}, M ? 'Модель: ' + (M.title || M.name) : 'Загрузить 3D-модель'), h('button', { onclick: () => $('dlg').classList.remove('on') }, 'Закрыть'));
  if (!M) box.append(h('div', { cls: 'note' }, 'GLB или GLTF. Если у GLTF текстуры и .bin лежат отдельно — выберите все файлы сразу. OBJ — геометрия и одна картинка-текстура (выберите вместе). FBX экспортируйте из Blender в GLB. Текстуры ужмутся до 256 px, как на PS1.'));
  const info = h('div', { cls: 'note' }, M ? `треугольников ~${M.tris || '?'} · текстур ${(M.textures || []).length}` : 'Файл не выбран.');
  const title = h('input', { type: 'text' }); title.value = M ? M.title || '' : '';
  const hgt = numInp(M ? (M.size || [1, 1, 1])[1] : 1, 0.05, 0.05, 200), solid = chk(M ? M.solid !== false : true);
  let src = null;
  if (!M) box.append(row('Файлы', fileInp('.glb,.gltf,.bin,.obj,.png,.jpg,.jpeg,.webp', true, async (files) => {
    info.textContent = 'Читаю…';
    try {
      const obj = files.some((f) => /\.obj$/i.test(f.name)), r = obj ? await partsFromOBJ(files) : await partsFromGLTF(files);
      const pk0 = packModel(r.parts, r.textures, {}); let h0 = pk0.size[1];
      const cm = h0 > 30; if (cm) h0 = h0 / 100;   // скорее всего сантиметры
      src = { ...r, kind: obj ? 'obj' : 'glb' }; hgt.value = +h0.toFixed(2);
      if (!title.value) title.value = files[0].name.replace(/\.[^.]+$/, '');
      info.textContent = `частей ${r.parts.length} · треугольников ${Math.round(pk0.tris)} · текстур ${r.textures.length} · размер ${pk0.size.map((v) => v.toFixed(2)).join(' × ')}${cm ? ' (похоже на сантиметры — высота пересчитана в метры)' : ''}${pk0.tris > 20000 ? ' · многовато для PS1: упростите в Blender (Decimate)' : ''}`;
    } catch (e) { console.warn(e); src = null; info.textContent = 'Не получилось прочитать: ' + e.message; }
  })));
  box.append(info, row('Название', title), row('Высота, м', hgt, h('small', { cls: 'note' }, 'вся модель масштабируется под неё')), row('Твёрдая', solid, h('small', { cls: 'note' }, 'по умолчанию для новых копий')));
  box.append(h('div', { cls: 'row' }, h('button', { cls: 'pri', onclick: async () => {
    const T = title.value.trim() || 'Модель';
    if (M) { const k = (+hgt.value || 1) / ((M.size || [1, 1, 1])[1] || 1); if (Math.abs(k - 1) > 1e-4) { toast('Высота меняется масштабом у каждой копии (поле «Масштаб»): модель не пересобирается', 4000); } await saveModel({ ...M, title: T, solid: solid.checked, zone: undefined, name: undefined }, M.name, false); return; }
    if (!src) { toast('Сначала выберите файл'); return; }
    const pk = packModel(src.parts, src.textures, { height: +hgt.value || 1 });
    await saveModel({ v: 1, kind: 'model', title: T, on: false, types: [], items: [], w: pk.size[0], d: pk.size[2], size: pk.size, src: src.kind, tris: Math.round(pk.tris), parts: pk.parts, textures: pk.textures, solid: solid.checked }, null, true);
  } }, M ? 'Сохранить' : 'Сохранить и поставить')));
  $('dlg').classList.add('on');
}
// вывеска-жетон из картинки: контур по прозрачности, толщина, лицо — картинка, торец — цвет
function openTokenImport(M = null) {
  const box = $('dlgBox'); box.innerHTML = '';
  const o = { ...TOKEN_DEF, ...(M && M.token ? M.token : {}) }; let img = null;
  box.append(h('h3', {}, M ? 'Вывеска: ' + (M.title || M.name) : 'Картинка → вывеска (жетон)'), h('button', { onclick: () => $('dlg').classList.remove('on') }, 'Закрыть'));
  box.append(h('div', { cls: 'note' }, 'Как жетоны в Tabletop Simulator: прозрачные места PNG вырезаются, остальное выдавливается на толщину. Картинка без прозрачности — ровная табличка. Розовая линия на превью — будущий край.'));
  const cv = h('canvas', { width: 260, height: 200, style: 'background:#2a2c30;image-rendering:pixelated;display:block;margin:6px 0;max-width:100%' });
  const info = h('div', { cls: 'note' }, 'Картинка не выбрана.');
  const title = h('input', { type: 'text' }); title.value = M ? M.title || '' : '';
  const hgt = numInp(o.h, 0.05, 0.05, 40), thick = numInp(Math.round(o.thick * 1000) / 10, 0.5, 0.2, 200), thr = numInp(o.thr, 8, 1, 254), res = numInp(o.res, 8, 16, 256);
  const back = h('select'); for (const [v, nm] of [['same', 'картинка (читается сзади)'], ['mirror', 'картинка зеркально'], ['edge', 'цвет торца']]) { const op = h('option', { value: v }, nm); if (v === o.back) op.selected = true; back.append(op); }
  const edgeAuto = chk(!o.edge), edgeCol = h('input', { type: 'color' }); edgeCol.value = o.edge || '#5a4a3a';
  const glow = chk(o.glow), flat = chk(o.flat);
  const opts = () => ({ h: +hgt.value || 1, thick: (+thick.value || 4) / 100, thr: +thr.value || 128, res: +res.value || 96, back: back.value, edge: edgeAuto.checked ? '' : edgeCol.value, glow: glow.checked, flat: flat.checked });
  const preview = () => {
    const g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height); if (!img) return;
    const iw = img.width, ih = img.height, k = Math.min(cv.width / iw, cv.height / ih), ox = (cv.width - iw * k) / 2, oy = (cv.height - ih * k) / 2;
    g.imageSmoothingEnabled = false; g.drawImage(img, ox, oy, iw * k, ih * k);
    try {
      const C = tokenContours(img, opts()); g.strokeStyle = '#ff3aa0'; g.lineWidth = 1.5;
      for (const L of C.loops) { g.beginPath(); L.forEach(([x, y], i) => (i ? g.lineTo(ox + x * k, oy + y * k) : g.moveTo(ox + x * k, oy + y * k))); g.closePath(); g.stroke(); }
      const r = tokenParts(img, opts());
      info.textContent = `контуров ${r.loops} · треугольников ${Math.round(r.tris)} · ${(img.width / img.height * opts().h).toFixed(2)} × ${opts().h.toFixed(2)} м, толщина ${(opts().thick * 100).toFixed(1)} см`;
    } catch (e) { info.textContent = e.message; }
  };
  for (const e of [hgt, thick, thr, res, back, edgeAuto, edgeCol, glow, flat]) e.onchange = preview;
  const setImg = async (url) => { img = await loadImage(url); preview(); };
  if (M && M.token && M.token.img) setImg(M.token.img);
  box.append(row('Картинка', fileInp('image/png,image/webp,image/gif,image/jpeg', false, async (files) => { if (!title.value) title.value = files[0].name.replace(/\.[^.]+$/, ''); const u = URL.createObjectURL(files[0]); await setImg(u); })));
  box.append(cv, info, row('Название', title), row('Высота, м', hgt, h('small', { cls: 'note' }, 'ширина — по пропорциям картинки')), row('Толщина, см', thick));
  box.append(row('Порог прозрачности', thr, h('small', { cls: 'note' }, '0–255: выше — край ближе к плотной части')), row('Детализация края', res, h('small', { cls: 'note' }, 'клеток по длинной стороне: 32 — грубо, 128 — точно')));
  box.append(row('Сзади', back), row('Цвет торца', edgeAuto, h('small', {}, 'авто'), edgeCol), row('Светится', glow, h('small', { cls: 'note' }, 'неон, экран, лайтбокс — без теней')), row('Лёжа', flat, h('small', { cls: 'note' }, 'на полу картинкой вверх, как жетон')));
  box.append(h('div', { cls: 'row' }, h('button', { cls: 'pri', onclick: async () => {
    if (!img) { toast('Сначала выберите картинку'); return; }
    let r; try { r = tokenParts(img, opts()); } catch (e) { toast(e.message, 4000); return; }
    const pk = packModel(r.parts, r.textures, {});
    const T = title.value.trim() || 'Вывеска';
    await saveModel({ v: 1, kind: 'model', title: T, on: false, types: [], items: [], w: pk.size[0], d: pk.size[2], size: pk.size, src: 'token', tris: Math.round(pk.tris), parts: pk.parts, textures: pk.textures, solid: M ? M.solid !== false : !opts().flat, token: { img: imgURL(img, 512), ...opts() } }, M ? M.name : null, !M);
  } }, M ? 'Сохранить (обновит все копии)' : 'Сохранить и поставить')));
  $('dlg').classList.add('on');
}
async function openDlg() {
  const idx = await fetch('data/index.json', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({ rooms: [], floors: [] }));
  const box = $('dlgBox'); box.innerHTML = '';
  const isFloor = ED.view === 'floor';
  const list = isFloor ? idx.floors || [] : idx.rooms || [];
  box.append(h('h3', {}, isFloor ? 'Этажи' : 'Комнаты'), h('button', { onclick: () => $('dlg').classList.remove('on') }, 'Закрыть'));
  if (!isFloor) openExtras(box);
  if (!list.length) box.append(h('div', { cls: 'note' }, 'Пока ничего не сохранено.'));
  for (const zid of isFloor ? ZONE_IDS : ALL_ZONES) {
    const L = list.filter((e) => e.zone === zid); if (!L.length) continue;
    box.append(h('h4', {}, ZONES[zid].nm));
    const wrap = h('div', { cls: 'list' });
    for (const e of L) {
      const info = isFloor ? `${e.cells} клеток · вес ${e.weight}` : `${e.w}×${e.d} м · ${(e.types || []).map((t) => ROOM_TYPES[t] || t).join(', ')} · вес ${e.weight}${e.on === false ? ' · выключен' : ''}`;
      wrap.append(h('div', { cls: 'it' }, h('span', {}, e.title || e.name, h('small', {}, e.name + ' · ' + info)), h('span', {},
        h('button', { onclick: async () => { const t = await fetch(`data/${isFloor ? 'floors' : 'rooms'}/${zid}/${e.name}.json`, { cache: 'no-store' }).then((r) => r.json()); t.zone = zid; $('dlg').classList.remove('on'); if (isFloor) setFloor(t, { zone: zid, name: e.name }); else setDoc(t, { zone: zid, name: e.name }); toast('Открыто: ' + e.name); } }, 'Открыть'), ' ',
        h('button', { onclick: async () => { if (!confirm(`Удалить «${e.title || e.name}»? Файл уедет в data/_trash.`)) return; await del(`${isFloor ? 'floors' : 'rooms'}/${zid}/${e.name}.json`); await loadTemplates(); openDlg(); } }, '✕'))));
    }
    box.append(wrap);
  }
  $('dlg').classList.add('on');
}
// в «Открыть»: комната из генератора, из игры (F8), свои префабы
function openExtras(box) {
  const close = () => $('dlg').classList.remove('on');
  box.append(h('h4', {}, 'Убежище — главное меню'), h('div', { cls: 'note' }, 'Депо метро, в котором игрок начинает игру: станции модулей, перрон с поездом в рейд. Сохраните как depot — игра возьмёт вашу версию.'));
  box.append(h('div', { cls: 'row' }, h('button', { cls: 'pri', onclick: async () => {
    const t = await fetch('data/rooms/depot/depot.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    close(); const d = t || depotDoc(); d.zone = HUB_ZONE; setDoc(d, { zone: HUB_ZONE, name: 'depot' });
    toast(t ? 'Открыто ваше Убежище' : 'Открыто встроенное Убежище — сохраните, и игра будет брать вашу версию', 4000);
  } }, 'Открыть Убежище (депо)')));
  box.append(h('h4', {}, 'Комнаты генератора'), h('div', { cls: 'note' }, 'Правка заменяет планировку в игре: где генератор выбрал бы её, будет ваша версия. Несколько вариантов — игра выбирает из них. Спец-объекты (пьедестал, прилавок, алтарь) игра добавит по типу комнаты сама.'));
  const gz = { zone: ED.genZone || doc.zone };
  const gwrap = h('div');
  const drawGen = () => {
    gwrap.innerHTML = '';
    const zs = h('select'); for (const z of ZONE_IDS) { const o = h('option', { value: z }, ZONES[z].nm); if (z === gz.zone) o.selected = true; zs.append(o); }
    zs.onchange = () => { gz.zone = ED.genZone = zs.value; drawGen(); };
    gwrap.append(row('Зона', zs));
    const list = h('div', { cls: 'list' });
    for (const L of layoutInfo(gz.zone)) {
      const mine = overridesOf(gz.zone, L.name);
      const where = L.kinds.map((k) => ({ normal: 'обычные', big: 'большие участки', arena: 'арены', boss: 'босс', start: 'старт', shop: 'лавка', treasure: 'сокровищница', secret: 'секретка', quiet: 'привал', corridor: 'коридор', colonnade: 'колоннада', columns: 'колонны', mini: 'малые', champion: 'чемпион', nest: 'гнёзда', hives: 'ульи', vault: 'хранилище', mystery: 'загадка', vending: 'автоматы', wshop: 'оружейная', forge: 'мастерская', augment: 'импланты' }[k] || k)).join(', ');
      const btns = h('span', {});
      // форма дверей варианта: по ней игра выбирает карту для комнаты этажа
      const shapeOf = (d = [1, 1, 1, 1]) => { const s = [0, 1, 2, 3].filter((i) => d[i]); return s.length === 4 ? 'перекрёсток' : s.length === 3 ? 'Т-стык' : s.length === 1 ? 'тупик' : s[0] % 2 === s[1] % 2 ? 'прямо' : 'поворот'; };
      for (const t of mine) btns.append(h('button', { title: (t.title || t.name) + (t.on === false ? ' · выключен' : ''), onclick: async () => { close(); await openTplFile(gz.zone, t.name); toast(`Правка вашей версии «${L.name}» · ${shapeOf(t.doors)}`); } }, mine.length > 1 ? shapeOf(t.doors) + (t.on === false ? ' (выкл)' : '') : 'Править'), ' ');
      btns.append(h('button', { cls: mine.length ? '' : 'pri', onclick: () => { close(); try { editLayout(gz.zone, L.name); } catch (e) { console.warn(e); toast('Генератор не справился: ' + e.message, 4000); } } }, mine.length ? '+ вариант' : 'Править'));
      list.append(h('div', { cls: 'it' }, h('span', {}, L.name + (L.indoor ? ' · здание' : ''), h('small', {}, (where || '—') + (mine.length ? ` · ваших версий: ${mine.length}` + (mine.some((t) => t.on === false) ? ' (часть выключена)' : '') : ' · как в генераторе'))), btns));
    }
    // своя стартовая комната: раньше она делила стартовую клетку с планировкой генератора (вес 1)
    // и старт наполовину оставался ею — отсюда «невозможно назначить новую стартовую» (автор 2026-12-12)
    const kindOf = (t) => (t.types && t.types.length ? t.types : ['normal']);
    const st = TPL.rooms.filter((t) => t.zone === gz.zone && !t.replaces && kindOf(t).includes('start'));
    if (st.length) {
      const on = st.filter((t) => t.on !== false), off = st.filter((t) => t.on === false);
      const row2 = h('div', { cls: 'it' }, h('span', {}, 'Старт — ваша комната',
        h('small', {}, !on.length ? 'все выключены — стартовую клетку соберёт генератор'
          : on.map((t) => t.name).join(', ') + ' · стартовая клетка всегда ваша, вес против генератора не играет')));
      for (const t of on) row2.append(h('button', { onclick: async () => { close(); await openTplFile(gz.zone, t.name); } }, 'Править'), ' ');
      if (off.length) row2.append(h('span', { cls: 'note' }, 'выключены: ' + off.map((t) => t.name).join(', ')));
      gwrap.append(row2);
    }
    gwrap.append(list);
  };
  drawGen(); box.append(gwrap);
  // из игры: F8 в игре кладёт текущую комнату сюда
  const imp = lsGet('ed_import');
  box.append(h('h4', {}, 'Из игры (F8)'));
  if (imp && imp.name) box.append(h('div', { cls: 'it' }, h('span', {}, imp.title || imp.name, h('small', {}, `ваша комната · ${ZONES[imp.zone]?.nm || imp.zone} · ${imp.name} · ${new Date(imp.at).toLocaleTimeString()}`)), h('button', { onclick: async () => { close(); await openTplFile(imp.zone, imp.name); toast('Открыт файл комнаты — правки сохранятся в неё'); } }, 'Открыть')));
  else if (imp && imp.doc) box.append(h('div', { cls: 'it' }, h('span', {}, imp.doc.title || 'комната', h('small', {}, `планировка генератора «${imp.lay || '?'}» · ${ZONES[imp.zone]?.nm || imp.zone} · ${imp.doc.w}×${imp.doc.d} м · ${imp.doc.items.length} частей · ${new Date(imp.at).toLocaleTimeString()}`)), h('button', { onclick: () => { close(); const d = clone(imp.doc); d.title = d.title || ('Генератор: ' + imp.lay); d.on = true; setDoc(d, { zone: imp.zone, name: imp.lay ? genName(imp.zone, imp.lay) : '' }); toast(imp.lay ? `Правка планировки «${imp.lay}»: после «Сохранить» игра будет строить её так` : 'Комната из игры открыта', 4000); } }, 'Править')));
  else box.append(h('div', { cls: 'note' }, 'В игре нажмите F8 — текущая комната появится здесь.'));
  // свои префабы
  const mine = userPrefabs();
  box.append(h('h4', {}, 'Мои префабы'));
  if (!mine.length) box.append(h('div', { cls: 'note' }, 'Пока нет. Выделите предметы → «Сохранить как префаб», или у встроенного префаба — «Сделать своим».'));
  const wrap = h('div', { cls: 'list' });
  for (const t of mine) wrap.append(h('div', { cls: 'it' }, h('span', {}, t.title || t.name, h('small', {}, `${t.name} · ${(t.items || []).length} частей`)), h('span', {},
    h('button', { onclick: () => { close(); editPrefab(t.name); } }, 'Править'), ' ',
    h('button', { onclick: async () => { if (!confirm(`Удалить префаб «${t.title || t.name}»? Его копии в комнатах исчезнут. Файл уедет в data/_trash.`)) return; await del(`rooms/prefab/${t.name}.json`); await loadTemplates(); shellKey = ''; syncScene(); renderPal(); openDlg(); } }, '✕'))));
  box.append(wrap, h('h4', {}, 'Сохранённые комнаты'));
}
$('dlg').onclick = (e) => { if (e.target.id === 'dlg') $('dlg').classList.remove('on'); };
$('bNew').onclick = () => { if (ED.view === 'floor') { setFloor(newFloor(fdoc ? fdoc.zone : 'forest'), { zone: fdoc ? fdoc.zone : 'forest', name: '' }); return; } setDoc(newDoc(doc ? doc.zone : 'forest'), { zone: doc ? doc.zone : 'forest', name: '' }); toast('Новая комната'); };
$('bOpen').onclick = openDlg;
$('bSave').onclick = () => (ED.view === 'floor' ? saveFloor() : ED.view === 'links' ? saveLinks() : saveRoom());
$('bTest').onclick = async () => {
  if (ED.view === 'room' && doc.prefabOf) { toast('Префаб тестируют в комнате: поставьте его туда и запустите тест комнаты', 3500); return; }
  if (ED.view === 'floor') { if (await saveFloor()) window.open(`index.html?test=floor&zone=${fdoc.zone}&name=${fcur.name}`, '_blank'); return; }
  if (ED.view !== 'room') return;
  if (await saveRoom()) window.open(`index.html?test=room&zone=${doc.zone}&name=${cur.name}&as=${$('testAs').value}`, '_blank');
};
$('testAs').append(h('option', { value: '' }, 'как: свой тип'), ...Object.entries(ROOM_TYPES).filter(([t]) => t !== 'big').map(([t, nm]) => h('option', { value: t }, 'как: ' + nm)));
$('bUndo').onclick = () => (ED.view === 'floor' ? fUndo() : doUndo());
$('bRedo').onclick = () => doRedo();

// ================================================================== аудит
let auditMarks = [];
$('bAudit').onclick = () => {
  if (ED.view === 'floor') { renderFloorRight(); return; }
  const B = mkB(); buildTemplate(B, doc, 0); const A = auditRoom(B);
  auditMarks = [];
  const pos = (s) => { const m = /@(-?[\d.]+),(-?[\d.]+)/.exec(s); return m ? [parseFloat(m[1]), parseFloat(m[2])] : null; };
  for (const s of [...A.overlap, ...A.wall]) { const p = pos(s); if (!p) continue; const m = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 3, 6), new THREE.MeshBasicMaterial({ color: 0xff3020 })); m.position.set(p[0], 1.5, p[1]); auditMarks.push(m); }
  buildOverlay();
  // логика комнаты
  const warn = [];
  const has = (k) => doc.items.some((i) => i.k === k);
  if (doc.types.includes('boss') && !has('exit')) warn.push('Комната босса: выходы встанут по умолчанию у северной стены.');
  if ((doc.types.includes('shop') || doc.types.includes('wshop')) && doc.special === 'manual' && !has('vendor') && !doc.items.some((i) => i.k === 'prefab' && (i.id === 'counter' || i.id === 'wagon'))) warn.push('Лавка без продавца: поставьте «Продавца» или префаб прилавка.');
  if (doc.types.includes('start') && !has('player')) warn.push('Старт: игрок появится у южной стены (точка не задана).');
  for (const it of doc.items) if (it.k === 'enemy' && doc.items.some((n) => n.k === 'nogo' && Math.abs(it.x - n.x) < n.w / 2 && Math.abs(it.z - n.z) < n.d / 2)) warn.push(`Враг в запретной зоне (${it.x}, ${it.z}) — его вынесет к центру.`);
  for (const it of doc.items) if (!(it.k==='water' && it.bank) && (Math.abs(it.x || 0) > doc.w / 2 || Math.abs(it.z || 0) > doc.d / 2)) warn.push(`За границей комнаты: ${it.k === 'prop' ? PROP_NM[it.id] || it.id : it.k} (${it.x}, ${it.z})`);
  const box = $('dlgBox'); box.innerHTML = '';
  box.append(h('h3', {}, A.errors ? `Аудит: ошибок ${A.errors}` : 'Аудит: чисто'), h('button', { onclick: () => $('dlg').classList.remove('on') }, 'Закрыть'));
  const sec = (t, L, cls = 'warn') => { if (!L.length) return; box.append(h('h4', {}, t)); for (const s of L) { const p = pos(String(s)); const r = h('div', { cls: 'it ' + cls, style: 'cursor:pointer' }, String(s).replace(/×/g, ' × ')); if (p) r.onclick = () => { V.tx = p[0]; V.tz = p[1]; V.half = 5; V.dist = 8; $('dlg').classList.remove('on'); }; box.append(r); } };
  sec('Пересечения твёрдых предметов', A.overlap); sec('Предмет в стене', A.wall); sec('За стенами здания', A.oob);
  sec('Перекрыт проход от двери к центру', A.blocked.map((s) => 'дверь ' + s));
  sec('Повороты не по 90° (кроме природы и мусора)', A.rot, 'note');
  if (A.zfight) sec('Мерцание полов', [`пересекающихся полов на одном слое: ${A.zfight}`]);
  sec('Логика', warn);
  box.append(h('div', { cls: 'note' }, `Плотность: ${A.density} твёрдых на 100 м² (улица 2–5, помещение 8–14). Красные столбики в сцене — места ошибок, клик по строке — камера туда.`));
  $('dlg').classList.add('on');
};

// ================================================================== вид
function toggle(k) { ED[k] = !ED[k]; syncButtons(); if (k === 'roofs') for (const rec of recs.values()) roofVis(rec); if (k === 'grid' || k === 'lanes') buildOverlay(); if (k === 'ps1') resize(); if (k === 'fog') { shellKey = ''; syncScene(); } }
function toggleView() { setCam(ED.plan ? 'orbit' : ED.walk ? 'plan' : 'walk'); }
function syncButtons() { $('bPlan').classList.toggle('on', ED.plan); $('b3d').classList.toggle('on', !ED.plan && !ED.walk); $('bWalk').classList.toggle('on', ED.walk); for (const [id, k] of [['bGrid', 'grid'], ['bLanes', 'lanes'], ['bRoofs', 'roofs'], ['bPs1', 'ps1'], ['bFog', 'fog']]) $(id).classList.toggle('on', !!ED[k]); }
$('bPlan').onclick = () => setCam('plan'); $('b3d').onclick = () => setCam('orbit'); $('bWalk').onclick = () => setCam('walk');
for (const [id, k] of [['bGrid', 'grid'], ['bLanes', 'lanes'], ['bRoofs', 'roofs'], ['bPs1', 'ps1'], ['bFog', 'fog']]) $(id).onclick = () => toggle(k);
$('bHelp').onclick = () => $('help').classList.toggle('on');
for (const t of document.querySelectorAll('#palTabs .tab')) t.onclick = () => { ED.pal = t.dataset.pal; for (const q of document.querySelectorAll('#palTabs .tab')) q.classList.toggle('on', q === t); renderPal(); };
$('search').oninput = (e) => { ED.search = e.target.value; renderPal(); };
for (const t of document.querySelectorAll('#top .tab')) t.onclick = () => setView(t.dataset.view);
function setView(v) {
  ED.view = v; for (const q of document.querySelectorAll('#top .tab')) q.classList.toggle('on', q.dataset.view === v);
  document.body.classList.toggle('view-floor', v === 'floor'); document.body.classList.toggle('view-links', v === 'links');
  cv.style.display = v === 'room' ? 'block' : 'none'; $('fcv').style.display = v === 'floor' ? 'block' : 'none';
  for (const id of ['bPlan', 'b3d', 'bWalk', 'bGrid', 'bLanes', 'bRoofs', 'bPs1', 'bFog', 'bRedo', 'testAs', 'mView']) $(id).style.display = v === 'room' ? '' : 'none';
  $('bAudit').style.display = v === 'links' ? 'none' : ''; $('bTest').style.display = v === 'links' ? 'none' : '';
  $('bNew').style.display = $('bOpen').style.display = v === 'links' ? 'none' : '';
  setTool(null); renderPal(); renderRight(); if (v === 'floor') { resize(); drawFloor(); } if (v === 'links') renderLinks();
}

// ================================================================== этаж
const fcv = $('fcv'), fg = fcv.getContext('2d');
const FCOL = { start: '#3aa860', point: '#2ac8a0', boss: '#c03a3a', shop: '#2aa8a0', wshop: '#c0602a', vending: '#2a8aa8', treasure: '#c8a030', secret: '#8a4ac8', vault: '#a88a30', arena: '#d0702a', champion: '#c84a6a', mutator: '#c85a3a', nest: '#6a8a2a', hives: '#5a7a2a', quiet: '#4a8a7a', forge: '#8a6a4a', augment: '#4a8ac8', mystery: '#8a5ac8', sacrifice: '#8a2a2a', trap: '#a85a2a', big: '#3a6a4a' };
const fundo = [];
function fsnap() { fundo.push(JSON.stringify(fdoc)); if (fundo.length > 100) fundo.shift(); }
function fUndo() { if (!fundo.length) return; fdoc = JSON.parse(fundo.pop()); fsel = null; fchanged(); }
function fchanged() { drawFloor(); renderFloorRight(); lsSet('ed_floor', { fcur, fdoc }); }
function setFloor(f, c) { fdoc = f; fcur = c; fsel = null; fundo.length = 0; fchanged(); }
const fcell = (x, y) => fdoc.cells.find((c) => c.x === x && c.y === y);
function fgeom() { const r = $('mid').getBoundingClientRect(); const s = Math.floor(Math.min(r.width, r.height) / 11.6); return { s, ox: Math.floor((r.width - s * 11) / 2), oy: Math.floor((r.height - s * 11) / 2), w: r.width, h: r.height }; }
function drawFloor() {
  if (!fdoc || ED.view !== 'floor') return;
  const G = fgeom(), dpr = devicePixelRatio || 1;
  fcv.width = G.w * dpr; fcv.height = G.h * dpr; fg.setTransform(dpr, 0, 0, dpr, 0, 0);
  fg.fillStyle = '#0b0c0e'; fg.fillRect(0, 0, G.w, G.h);
  const { s, ox, oy } = G;
  fg.strokeStyle = '#1c1f23'; fg.lineWidth = 1;
  for (let i = 0; i <= 11; i++) { fg.beginPath(); fg.moveTo(ox + i * s, oy); fg.lineTo(ox + i * s, oy + 11 * s); fg.stroke(); fg.beginPath(); fg.moveTo(ox, oy + i * s); fg.lineTo(ox + 11 * s, oy + i * s); fg.stroke(); }
  const P = 5;
  for (const c of fdoc.cells) {
    const x = ox + c.x * s, y = oy + c.y * s;
    fg.fillStyle = FCOL[c.big ? 'big' : c.type] || '#4a4e55'; fg.globalAlpha = 0.85; fg.fillRect(x + P, y + P, s - 2 * P, s - 2 * P); fg.globalAlpha = 1;
    if (fsel === c) { fg.strokeStyle = '#ffd060'; fg.lineWidth = 3; fg.strokeRect(x + P - 1, y + P - 1, s - 2 * P + 2, s - 2 * P + 2); }
    fg.fillStyle = '#fff'; fg.font = `600 ${Math.max(9, s * 0.15)}px Segoe UI`; fg.textAlign = 'center'; fg.textBaseline = 'middle';
    fg.fillText((ROOM_TYPES[c.type] || c.type).split(' ')[0], x + s / 2, y + s * 0.38);
    fg.font = `${Math.max(8, s * 0.12)}px Segoe UI`; fg.fillStyle = '#e8e4d8';
    const sub = c.room ? '▣ ' + c.room : c.lay ? '◇ ' + c.lay : c.big ? 'большой' : '';
    if (sub) fg.fillText(sub.length > 14 ? sub.slice(0, 13) + '…' : sub, x + s / 2, y + s * 0.62);
    if (c.type === 'boss' && c.boss) fg.fillText(BOSSES[c.boss]?.nm || c.boss, x + s / 2, y + s * 0.8);
  }
  // двери
  for (const c of fdoc.cells) for (const sd of [1, 2]) {
    const n = fcell(c.x + DIRS[sd][0], c.y + DIRS[sd][1]); if (!n) continue;
    const a = c.doors[sd], b = n.doors[OPP[sd]];
    const cx = ox + c.x * s + s / 2 + DIRS[sd][0] * s / 2, cy = oy + c.y * s + s / 2 + DIRS[sd][1] * s / 2;
    const L = s * 0.32;
    if (a === 2 || b === 2) { fg.strokeStyle = '#c08aff'; fg.setLineDash([4, 3]); fg.lineWidth = 4; }
    else if (a === 1 && b === 1) { fg.strokeStyle = '#8affa0'; fg.setLineDash([]); fg.lineWidth = 6; }
    else { fg.strokeStyle = '#000'; fg.setLineDash([]); fg.lineWidth = 3; }
    fg.beginPath();
    if (sd === 1) { fg.moveTo(cx - 6, cy); fg.lineTo(cx + 6, cy); if (!(a === 1 && b === 1) && !(a === 2 || b === 2)) { fg.moveTo(cx, cy - L); fg.lineTo(cx, cy + L); } }
    else { fg.moveTo(cx, cy - 6); fg.lineTo(cx, cy + 6); if (!(a === 1 && b === 1) && !(a === 2 || b === 2)) { fg.moveTo(cx - L, cy); fg.lineTo(cx + L, cy); } }
    fg.stroke(); fg.setLineDash([]);
  }
}
function fpos(e) { const r = fcv.getBoundingClientRect(), G = fgeom(); return [(e.clientX - r.left - G.ox) / G.s, (e.clientY - r.top - G.oy) / G.s]; }
function setEdge(c, sd, on) {
  const n = fcell(c.x + DIRS[sd][0], c.y + DIRS[sd][1]); if (!n) return;
  const sec = c.type === 'secret' ? c : n.type === 'secret' ? n : null;
  if (sec) { const host = sec === c ? n : c, hs = sec === c ? OPP[sd] : sd; host.doors[hs] = on ? 2 : 0; sec.doors[OPP[hs]] = on ? 1 : 0; if (on) for (let s2 = 0; s2 < 4; s2++) if (s2 !== OPP[hs] && sec.doors[s2]) { sec.doors[s2] = 0; const o = fcell(sec.x + DIRS[s2][0], sec.y + DIRS[s2][1]); if (o) o.doors[OPP[s2]] = 0; } return; }
  c.doors[sd] = on ? 1 : 0; n.doors[OPP[sd]] = on ? 1 : 0;
}
fcv.addEventListener('contextmenu', (e) => e.preventDefault());
fcv.addEventListener('pointerdown', (e) => {
  const [fx, fy] = fpos(e), i = Math.floor(fx), j = Math.floor(fy); if (i < 0 || j < 0 || i > 10 || j > 10) return;
  const u = fx - i, v = fy - j, c = fcell(i, j);
  // клик у границы двух комнат — дверь
  const sd = u < 0.2 ? 3 : u > 0.8 ? 1 : v < 0.2 ? 0 : v > 0.8 ? 2 : -1;
  if (c && sd >= 0 && e.button === 0 && fcell(i + DIRS[sd][0], j + DIRS[sd][1])) { fsnap(); const on = !(c.doors[sd] || fcell(i + DIRS[sd][0], j + DIRS[sd][1]).doors[OPP[sd]]); setEdge(c, sd, on); fchanged(); return; }
  if (e.button === 2) { if (!c) return; fsnap(); for (let s2 = 0; s2 < 4; s2++) { const n = fcell(i + DIRS[s2][0], j + DIRS[s2][1]); if (n) n.doors[OPP[s2]] = 0; } fdoc.cells = fdoc.cells.filter((q) => q !== c); if (fsel === c) fsel = null; fchanged(); return; }
  if (!c) {
    fsnap();
    const t = ftype === 'big' ? 'normal' : ftype;
    const n = { x: i, y: j, type: t, doors: [0, 0, 0, 0] }; if (ftype === 'big') n.big = true;
    fdoc.cells.push(n);
    for (let s2 = 0; s2 < 4; s2++) if (fcell(i + DIRS[s2][0], j + DIRS[s2][1])) { if (t === 'secret') { setEdge(n, s2, true); break; } setEdge(n, s2, true); }
    fsel = n; fchanged(); return;
  }
  if (e.shiftKey) { fsnap(); c.type = ftype === 'big' ? 'normal' : ftype; c.big = ftype === 'big' || undefined; fchanged(); return; }
  fsel = c; fchanged();
});
function floorKey(e) { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); fUndo(); } if (e.code === 'Delete' && fsel) { fsnap(); const c = fsel; for (let s2 = 0; s2 < 4; s2++) { const n = fcell(c.x + DIRS[s2][0], c.y + DIRS[s2][1]); if (n) n.doors[OPP[s2]] = 0; } fdoc.cells = fdoc.cells.filter((q) => q !== c); fsel = null; fchanged(); } }
function renderFloorPal(el) {
  el.append(h('div', { cls: 'grp' }, 'Тип новой комнаты'));
  for (const [t, nm] of Object.entries(ROOM_TYPES)) {
    const sw = h('span', { cls: 'ic', style: `background:${FCOL[t] || '#4a4e55'};width:22px;height:22px` });
    const r = h('div', { cls: 'ent' + (ftype === t ? ' on' : '') }, sw, h('div', {}, nm));
    r.onclick = () => { ftype = t; renderPal(); }; el.append(r);
  }
}
function fcheck() {
  const W_ = [], C = fdoc.cells;
  const st = C.filter((c) => c.type === 'start'); if (st.length !== 1) W_.push(`Стартовых комнат: ${st.length} (нужна одна)`);
  if (!C.some((c) => c.type === 'boss')) W_.push('Нет комнаты босса — зону не пройти');
  if (st.length) { const seen = new Set([st[0]]), q = [st[0]]; while (q.length) { const c = q.shift(); for (let s = 0; s < 4; s++) { if (!c.doors[s]) continue; const n = fcell(c.x + DIRS[s][0], c.y + DIRS[s][1]); if (n && !seen.has(n)) { seen.add(n); q.push(n); } } } const lost = C.filter((c) => !seen.has(c)); if (lost.length) W_.push(`Недостижимо от старта: ${lost.length} комн.`); }
  for (const c of C) if (c.room) { const t = TPL.rooms.find((r) => r.zone === fdoc.zone && r.name === c.room); if (!t) W_.push(`Нет шаблона «${c.room}»`); else { const cc = { doors: c.doors.map((v) => v === 1), secret: [0, 1, 2, 3].filter((s) => c.doors[s] === 2) }; if (!doorFits(t, cc).length) W_.push(`«${c.room}» (${c.x},${c.y}): двери шаблона не совпадают с этажом`); } }
  return W_;
}
function renderFloorRight() {
  const el = $('right'); el.innerHTML = '';
  if (!fdoc) return;
  const fset = (obj, key, type, o = {}) => { const e = inp({ ...obj }, key, type, o); const apply = (v) => { fsnap(); obj[key] = v; if (v === '' || v === 0 || v === false) { if (['room', 'lay', 'boss', 'mutator', 'w', 'd', 'big'].includes(key)) delete obj[key]; } fchanged(); };
    if (type === 'bool') e.onchange = () => apply(e.checked); else if (type === 'num') e.onchange = () => apply(parseFloat(e.value) || 0); else e.onchange = () => apply(e.value); return e; };
  el.append(h('h3', {}, 'Этаж'));
  el.append(row('Название', fset(fdoc, 'title', 'text')));
  const fn = h('input', { type: 'text', placeholder: 'латиницей' }); fn.value = fcur.name; fn.onchange = () => { fcur.name = fn.value.trim().toLowerCase(); lsSet('ed_floor', { fcur, fdoc }); }; el.append(row('Файл', fn));
  el.append(row('Зона', fset(fdoc, 'zone', 'sel', { list: ZONE_IDS.map((k) => [k, ZONES[k].nm]) })));
  el.append(row('Вес', fset(fdoc, 'weight', 'num', { step: 0.5, min: 0 }), h('small', { cls: 'note' }, 'генератор = 1')));
  el.append(row('В игре', fset(fdoc, 'on', 'bool')));
  const W_ = fcheck();
  el.append(h('h4', {}, 'Проверка'), W_.length ? h('div', {}, ...W_.map((s) => h('div', { cls: 'note warn' }, s))) : h('div', { cls: 'note good' }, 'Всё связно, старт и босс на месте.'));
  if (fsel) {
    const c = fsel;
    el.append(h('h4', {}, `Клетка ${c.x}, ${c.y}`));
    el.append(row('Тип', fset(c, 'type', 'sel', { list: Object.entries(ROOM_TYPES).filter(([t]) => t !== 'big') })));
    const rooms = TPL.rooms.filter((t) => t.zone === fdoc.zone);
    const cc = { doors: c.doors.map((v) => v === 1), secret: [0, 1, 2, 3].filter((s) => c.doors[s] === 2) };
    el.append(row('Комната', fset(c, 'room', 'sel', { list: [['', 'Авто (по типу)'], ...rooms.map((t) => [t.name, (t.title || t.name) + (doorFits(t, cc).length ? '' : ' ⚠ двери')])] })));
    el.append(row('Планировка', fset(c, 'lay', 'sel', { list: [['', 'Авто'], ...layoutNames(fdoc.zone).map((n) => [n, n])] }), h('small', { cls: 'note' }, 'если комната — авто')));
    el.append(row('Размер', fset(c, 'w', 'num', { step: 1, min: 0, max: 256 }), '×', fset(c, 'd', 'num', { step: 1, min: 0, max: 256 }), h('small', { cls: 'note' }, '0 — авто')));
    el.append(row('Большой участок', fset(c, 'big', 'bool')));
    if (c.type === 'boss') el.append(row('Босс', fset(c, 'boss', 'sel', { list: [['', 'Босс зоны'], ...Object.entries(BOSSES).filter(([k]) => k !== 'architect').map(([k, b]) => [k, b.nm])] })));
    if (c.type === 'mutator') el.append(row('Мутатор', fset(c, 'mutator', 'sel', { list: [['', 'Случайный'], ['fast', 'Скорость'], ['armored', 'Броня'], ['frenzy', 'Ярость']] })));
    if (c.type === 'arena' || c.type === 'mutator') el.append(row('Волн', fset(c, 'waves', 'num', { step: 1, min: 1, max: 6, def: 3 })));
    el.append(h('div', { cls: 'note' }, 'Двери: клик по границе двух клеток. У секретной комнаты граница — тайная стена (взрывом).'));
  } else el.append(h('div', { cls: 'note' }, 'Клик по клетке — её свойства. Тип новой клетки выбирается слева.'));
  floorMetrics(el);
  tidyPanel(el);
}
// ================================================================== вид панели свойств (автор 2026-11-30: «не громоздко, понятно»)
// после отрисовки: разделы под заголовками сворачиваются (что открыто — запоминается) и идут в понятном порядке,
// пояснения прячутся в «?» у своей строки (наведи — прочтёшь); кнопка «Пояснения» сверху показывает их все текстом
const SEC_ORDER = ['Генерация', 'Только для типа', 'Двери', 'Место', 'Вид', 'Убежище — главное меню', 'Метрики этажа', 'Проверка', 'Логика', 'Сводка'];
const SEC_SHUT = ['Вид', 'Логика', 'Сводка'];
const secOpen = lsGet('ed_sec') || {};
ED.notes = !!lsGet('ed_notes');
function tidyPanel(el) {
  const head = [], secs = []; let cur = null;
  for (const n of [...el.children]) { if (n.tagName === 'H4') { cur = { title: n.textContent, nodes: [] }; secs.push(cur); } else if (cur) cur.nodes.push(n); else head.push(n); }
  el.innerHTML = '';
  const tools = h('div', { cls: 'ptools' }, h('button', { cls: 'mini' + (ED.notes ? ' on' : ''), title: 'Показать все пояснения текстом', onclick: () => { ED.notes = !ED.notes; lsSet('ed_notes', ED.notes); ED.view === 'floor' ? renderFloorRight() : renderRight(); } }, 'Пояснения'));
  el.append(tools, ...head);
  const ord = (t) => { const i = SEC_ORDER.indexOf(t); return i < 0 ? 40 : i; };
  secs.map((s, i) => [s, i]).sort((a, b) => ord(a[0].title) - ord(b[0].title) || a[1] - b[1]).forEach(([s]) => {
    const d = h('details', { cls: 'sec' }); if (secOpen[s.title] ?? !SEC_SHUT.includes(s.title)) d.open = true;
    d.append(h('summary', {}, s.title), ...s.nodes);
    d.addEventListener('toggle', () => { secOpen[s.title] = d.open; lsSet('ed_sec', secOpen); });
    el.append(d);
  });
  if (!ED.notes) hideNotes(el);
}
function hideNotes(el) {
  for (const n of [...el.querySelectorAll('.note')]) {
    if (n.classList.contains('warn') || n.classList.contains('good') || n.classList.contains('keep')) continue;   // предупреждения и сводки видны всегда
    const txt = n.textContent.trim(); if (!txt) continue;
    const q = h('span', { cls: 'q', title: txt }, '?');
    if (n.tagName === 'SMALL' || n.closest('.row')) { n.replaceWith(q); continue; }
    const prev = n.previousElementSibling;
    if (prev && prev.classList && (prev.classList.contains('row') || prev.classList.contains('chips'))) { prev.append(q); n.remove(); }
    else { n.replaceWith(h('div', { cls: 'qline' }, q, h('span', {}, txt.length > 46 ? txt.slice(0, 44) + '…' : txt))); }
  }
}
// ================================================================== метрики этажа: каких комнат не хватает, какие обязательны, какие нет
const REQ_TYPES = ['start', 'boss', 'shop', 'treasure', 'secret', 'normal'];
function floorMetrics(el) {
  const zt = TPL.rooms.filter((t) => t.zone === fdoc.zone && t.on !== false && !t.replaces);
  const tplN = (ty) => zt.filter((t) => (t.types && t.types.length ? t.types : ['normal']).includes(ty)).length;
  const onF = (ty) => fdoc.cells.filter((c) => (c.type || 'normal') === ty).length;
  const line = (ty, req) => {
    const n = onF(ty), m = tplN(ty), miss = req && !n;
    const st = miss ? 'не хватает' : !m ? 'своей комнаты нет — соберёт генератор' : '';
    return h('div', { cls: 'mrow' + (miss ? ' bad' : !m ? ' dim' : '') }, h('b', {}, ROOM_TYPES[ty] || ty), h('span', {}, `на этаже ${n} · комнат ${m}`), st ? h('small', {}, st) : '');
  };
  el.append(h('h4', {}, 'Метрики этажа'));
  el.append(h('div', { cls: 'mhead' }, 'Обязательные'), ...REQ_TYPES.map((t) => line(t, true)));
  const opt = Object.keys(ROOM_TYPES).filter((t) => !REQ_TYPES.includes(t) && !['tut', 'transit', 'big'].includes(t));
  const used = opt.filter((t) => onF(t) || tplN(t)), none = opt.filter((t) => !onF(t) && !tplN(t));
  el.append(h('div', { cls: 'mhead' }, 'Необязательные'), ...used.map((t) => line(t, false)));
  if (none.length) el.append(h('div', { cls: 'note keep' }, 'Нет ни на этаже, ни своих комнат: ' + none.map((t) => ROOM_TYPES[t]).join(', ')));
  el.append(h('div', { cls: 'note keep' }, `Своих комнат в зоне «${ZONES[fdoc.zone]?.nm || fdoc.zone}»: ${zt.length}`));
}

async function saveFloor() {
  if (!fcur.name) fcur.name = slug(fdoc.title);
  if (!okName(fcur.name)) { toast('Имя файла — только латиница, цифры, _ и -'); return false; }
  const W_ = fcheck(); if (W_.some((s) => s.startsWith('Стартовых') || s.startsWith('Нет комнаты босса'))) { toast('Не сохранено: ' + W_[0], 3500); return false; }
  try { const o = clone(fdoc); delete o.zone; await post(`floors/${fdoc.zone}/${fcur.name}.json`, o); fcur.zone = fdoc.zone; await loadTemplates(); toast('Этаж сохранён: ' + fdoc.zone + '/' + fcur.name); renderFloorRight(); return true; }
  catch (e) { toast('Не сохранилось: ' + e.message, 4000); return false; }
}

// ================================================================== переходы между зонами
let links = null;
function renderLinks() {
  links ||= clone(LINKS);
  const el = $('linksView'); el.innerHTML = '';
  el.append(h('h3', {}, 'Переходы между зонами'), h('div', { cls: 'note' }, 'Дороги: из какой зоны в какую можно уйти через выход у босса, и подпись перехода (видна у выхода и в катсцене). Только вперёд, от метро наружу — Система навигации (nav.js). Глубина зоны (сложность) — число дорог от метро. Пройденные зоны в рейде не повторяются.'));
  const bad = ZONE_IDS.filter((z) => !Object.keys(links[z] || {}).length);
  if (bad.length) el.append(h('div', { cls: 'note' }, 'Конец дороги (дальше пути нет — финальный босс и эвакуация): ' + bad.map((z) => ZONES[z].nm).join(', ')));
  for (const a of ZONE_IDS) {
    el.append(h('h4', {}, ZONES[a].nm + ' →'));
    const t = h('table');
    for (const b of ZONE_IDS) {
      if (b === a) continue;
      const on = links[a] && links[a][b] != null;
      const cb = h('input', { type: 'checkbox' }); cb.checked = on;
      const tx = h('input', { type: 'text', placeholder: 'как выглядит переход' }); tx.value = on ? links[a][b] : ''; tx.disabled = !on;
      cb.onchange = () => { links[a] ||= {}; if (cb.checked) links[a][b] = tx.value || ZONES[b].nm.toLowerCase(); else delete links[a][b]; renderLinks(); };
      tx.onchange = () => { links[a][b] = tx.value; };
      t.append(h('tr', {}, h('td', {}, cb), h('td', {}, ZONES[b].nm), h('td', {}, tx)));
    }
    el.append(t);
  }
  el.append(h('div', { cls: 'row' }, h('button', { cls: 'pri', onclick: saveLinks }, 'Сохранить переходы'), h('button', { onclick: () => { links = clone(LINKS); renderLinks(); } }, 'Сбросить правки')));
}
async function saveLinks() { try { await post('links.json', links); for (const z of Object.keys(links)) LINKS[z] = links[z]; toast('Переходы сохранены'); } catch (e) { toast('Не сохранилось: ' + e.message, 4000); } }

// ================================================================== запуск
async function boot() {
  try {
    await loadAll((k) => { $('load').textContent = 'ЗАГРУЗКА ' + Math.round(k * 100) + '%'; });
    await loadTemplates();
  } catch (e) { $('load').textContent = 'ОШИБКА: ' + e.message; console.error(e); return; }
  $('load').style.display = 'none';
  const dr = lsGet('ed_room');
  if (dr && dr.doc && ZONES[dr.doc.zone]) setDoc(dr.doc, dr.cur || { zone: dr.doc.zone, name: '' }); else setDoc(newDoc('forest'), { zone: 'forest', name: '' });
  const df = lsGet('ed_floor');
  if (df && df.fdoc && ZONES[df.fdoc.zone]) { fdoc = df.fdoc; fcur = df.fcur || { zone: df.fdoc.zone, name: '' }; } else { fdoc = newFloor('forest'); }
  syncButtons(); resize(); renderPal(); renderRight();
  requestAnimationFrame(frameLoop); requestAnimationFrame(thumbTick);
  // для отладки из консоли: ED.shot() — кадр в картинку даже в фоновой вкладке
  window.ED = { ED, GZ, get doc() { return doc; }, recs, V, syncScene, setDoc, get fdoc() { return fdoc; }, setFloor, saveRoom, TPL, edit, setTool, palEntries, setView, toggle,
    setCam, WK, keys, keyPan, get cam() { return cam(); }, get ghost() { return ghost; }, BLD, explode, explodeSel, editLayout, openTplFile, selectionToPrefab, ownPrefab, editPrefab, backToRoom, openDlg, openModelImport, openTokenImport, enterBuild, exitBuild, newBuildingHere, bldPointer, bldKey, bSetTool, bFloorTo, renderBuildUI,
    shot() { resize(); camUpdate(); if (ED.walk) walkRoofs(); updateLights(); updateSky(0, cam()); R.render(scene, cam()); return cv.toDataURL('image/jpeg', 0.85); } };
}
boot();
