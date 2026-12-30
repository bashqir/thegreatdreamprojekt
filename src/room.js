// Строитель комнаты-арены. Комната центрирована в нуле: x∈[-w/2,w/2], z∈[-d/2,d/2].
// Двери по центрам стен: N (−z), E (+x), S (+z), W (−x).
import * as THREE from 'three';
import { buildRelief } from './relief.js';
import { addWaterfall } from './waterfall.js';
import { riverPaths, forkTerrain } from './riverfork.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { W } from './state.js';
import { mat, tessellate } from './ps1.js';
import { PROPS, buildProp, MATS } from './props.js';
import { GROUPS } from './physics.js';
import { makeRng, clamp, rand } from './util.js';
import { labelTex } from './textures.js';
import { placeMark, FAMILY } from './doormarks.js';
import { audio } from './audio.js';
import { MIST } from './fogfx.js';
import { buildEscalator, escLanes } from './escalator.js';

export const DOOR_W = 2.4, DOOR_H = 2.7, CELL = 0.5;
// дверь стороны s (0 С, 1 В, 2 Ю, 3 З): сдвиг вдоль стены, ширина, высота, вид запертой и открытой.
// Без настроек шаблона — по центру стены, 2,4 × 2,7. R — строитель комнаты или готовая комната.
// inset — точка на столько метров внутрь от края (минус — наружу).
// y — низ проёма над полом комнаты (автор 2026-12-02: двери на этажах подъезда); только в помещении
import { officeGlass } from './districts.js';
export function doorAt(R, s, inset = 0) {
  const c = (R.doorCfg && R.doorCfg[s]) || {};
  const len = s % 2 ? R.d : R.w, w = Math.max(1, Math.min(+c.w > 0 ? +c.w : DOOR_W, len - 1));
  const lim = Math.max(0, len / 2 - w / 2 - 0.5), off = Math.max(-lim, Math.min(lim, +c.off || 0));
  const h = Math.max(1.8, +c.h > 0 ? +c.h : DOOR_H);
  const y = R.indoor === false ? 0 : Math.max(0, Math.min(+c.y || 0, R.H ? R.H - 1.9 : 99));
  const p = [[off, -R.hd + inset], [R.hw - inset, off], [off, R.hd - inset], [-R.hw + inset, off]][s];
  const lift = R.cell?.lifts?.[s] || c.closed==='elevator' || c.open==='elevator';
  return { off,w,h,y,x:p[0],z:p[1],closed:c.closed || (lift?'elevator':''),open:c.open || (lift?'elevator':'') };
}
export const SIDES = ['N', 'E', 'S', 'W'];
// дверь-эскалатор: 'down' | 'up' — из плана этажа (cell.doorEsc) или из настроек двери в редакторе (doorCfg[s].esc)
const escAt = (R, s) => (R.cell && R.cell.doorEsc && R.cell.doorEsc[s]) || (R.doorCfg && R.doorCfg[s] && R.doorCfg[s].esc) || '';

// ------------------------------------------------------------- геометрия
function bendChannel(g,c){
  const pos=g.attributes.position;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i), shift=c.center(c.horiz?x:z)-c.off;
    if(c.horiz)pos.setZ(i,z+shift);else pos.setX(i,x+shift);
  }
  g.computeVertexNormals();
}
function quadGrid(w, d, step, uvScale, y = 0, flip = false) {
  const nx = Math.max(1, Math.round(w / step)), nz = Math.max(1, Math.round(d / step));
  const g = new THREE.PlaneGeometry(w, d, nx, nz); g.rotateX(flip ? Math.PI / 2 : -Math.PI / 2); g.translate(0, y, 0);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / uvScale, uv.getY(i) * d / uvScale);
  return g;
}
function wallBox(w, h, t, tile = 2, y0 = null, origin = null) {
  // грани режем на куски ~1,5 м по всем осям: на длинных треугольниках аффинная текстура PS1 «плывёт» дугами
  const sg = (v) => Math.max(1, Math.min(48, Math.round(v / 1.5)));
  const g = new THREE.BoxGeometry(w, h, t, sg(w), sg(h), sg(t));
  const uv = g.attributes.uv, pos = g.attributes.position, nrm = g.attributes.normal;
  // UV по мировым метрам по наибольшим осям грани
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i));
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const v = y0 == null ? y / tile : (y + h / 2 + y0) / tile;
    if (ny > 0.5) uv.setXY(i, x / tile, z / tile); else if (nx > 0.5) uv.setXY(i, z / tile, v); else uv.setXY(i, (x + (origin ?? 0)) / tile, v);
  }
  // запечённое затенение у пола — тёмный низ (PS1-«AO»)
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) + h / 2 + (origin == null ? 0 : y0); const k = clamp(0.55 + y * 0.25, 0.55, 1); col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export class RoomBuilder {
  constructor(cell, zone, zoneId, opts = {}) {
    this.cell = cell; this.zone = zone; this.zoneId = zoneId;
    this.type = cell.type; this.w = cell.w; this.d = cell.d; this.hw = cell.w / 2; this.hd = cell.d / 2;
    this.rng = makeRng(cell.seed);
    this.doors = cell.doors.slice();
    this.secret = cell.secret || [];
    this.indoor = !zone.outdoor; this.H = zone.ceilH || 3.2;
    // двери-эскалаторы этажа шире и выше обычных (две ленты)
    if (cell.doorEsc) { this.doorCfg = [0, 1, 2, 3].map((s) => (cell.doorEsc[s] ? { w: 3.0, h: 3.0 } : null)); }
    this.group = new THREE.Group();
    this.staticParts = new Map(); // material -> [geo]
    this.props = []; this.lights = []; this.npcs = []; this.emitters = []; this.interact = []; this.gates = []; this.fragile = [];
    this.water = []; this.hazards = []; this.exits = []; this.signs = []; this.doorMarks = [];
    this.gx = Math.ceil(this.w / CELL); this.gz = Math.ceil(this.d / CELL);
    this.occ = new Uint8Array(this.gx * this.gz);     // 1 — занято реквизитом (для расстановки)
    this.block = new Uint8Array(this.gx * this.gz);   // 1 — непроходимо (для навигации)
    this.floorTex = zone.floor; this.wallTex = zone.wall; this.ceilTex = zone.ceil;
    this.surf = zone.surf;
    this.idCounter = 0;
    this.reserveDoors();
  }
  R(a = 0, b = 1) { return a + (b - a) * this.rng(); }
  Ri(a, b) { return Math.floor(a + (b - a + 1) * this.rng()); }
  pick(arr) { return arr[Math.floor(this.rng() * arr.length)]; }
  chance(p) { return this.rng() < p; }
  // ---------- сетка занятости
  ci(x, z) { return [Math.floor((x + this.hw) / CELL), Math.floor((z + this.hd) / CELL)]; }
  rect(x, z, w, d, fn) {
    const [x0, z0] = this.ci(x - w / 2, z - d / 2), [x1, z1] = this.ci(x + w / 2 - 1e-3, z + d / 2 - 1e-3);
    for (let i = Math.max(0, x0); i <= Math.min(this.gx - 1, x1); i++) for (let j = Math.max(0, z0); j <= Math.min(this.gz - 1, z1); j++) if (fn(i + j * this.gx) === false) return false;
    return true;
  }
  free(x, z, w, d, pad = 0.15) {
    if (x - w / 2 < -this.hw + 0.05 || x + w / 2 > this.hw - 0.05 || z - d / 2 < -this.hd + 0.05 || z + d / 2 > this.hd - 0.05) return false;
    return this.rect(x, z, w + pad * 2, d + pad * 2, (k) => !this.occ[k]);
  }
  mark(x, z, w, d, blockNav = true) { this.rect(x, z, w, d, (k) => { this.occ[k] = 1; if (blockNav) this.block[k] = 1; }); }
  reserveDoors() {
    for (let s = 0; s < 4; s++) if (this.doors[s] || this.secret.includes(s)) {
      const [x, z, w, d] = this.doorZone(s, 3.2, 3.4);
      this.rect(x, z, w, d, (k) => { this.occ[k] = 2; });
    }
  }
  doorZone(s, w, depth) {
    const D = doorAt(this, s), o = D.off; w = Math.max(w, D.w + 0.8);
    if (s === 0) return [o, -this.hd + depth / 2, w, depth];
    if (s === 2) return [o, this.hd - depth / 2, w, depth];
    if (s === 1) return [this.hw - depth / 2, o, depth, w];
    return [-this.hw + depth / 2, o, depth, w];
  }
  // ---------- статика (сливается в один меш на материал)
  addStatic(geo, m) { if (!this.staticParts.has(m)) this.staticParts.set(m, []); this.staticParts.get(m).push(geo); }
  solidBox(x, y, z, w, h, d, tex, col = 0xffffff, o = {}) {
    if (y + h / 2 < -0.3 && !o.noNav) o = { ...o, noNav: true };   // целиком под полом (нижний уровень) — навигации не мешает
    // hide — невидимый коллайдер (закрыть проход сквозь декор: лестницы, балконы)
    if (!o.hide) { const g = wallBox(w, h, d, o.tile || 2, y - h / 2, o.align ? (o.ry ? -z : x) : null); if (o.ry) g.rotateY(o.ry); g.translate(x, y, z); this.addStatic(g, mat(tex, col, o.stable ? { vc:true, stable:true } : { vc:true })); }
    const ca = Math.abs(Math.cos(o.ry || 0)), sa = Math.abs(Math.sin(o.ry || 0));
    const hx = (w * ca + d * sa) / 2, hz = (w * sa + d * ca) / 2;
    // Высокие декоративные фасады без физики тоже закрывают воздушный коридор.
    if (o.noCol && (!o.hide || o.airOnly) && y + h / 2 > 3 && Math.max(w, h, d) >= 1.5) (this.airBoxes ||= []).push(new THREE.Box3(
      new THREE.Vector3(x - hx, y - h / 2, z - hz), new THREE.Vector3(x + hx, y + h / 2, z + hz)));
    // o.fine — объект для точной проверки пуль (модель из редактора); хранится десятым элементом
    if (!o.noCol) { const C = o.ry && Math.abs(Math.sin(2 * o.ry)) > 0.01 ? [x, y, z, w / 2, h / 2, d / 2, o.ry] : [x, y, z, hx, h / 2, hz]; if (o.fine) { while (C.length < 9) C.push(0); C.push({ fine: o.fine }); } this.colliders.push(C); if (h > 0.35 && y + h / 2 > 0.3) (this.wallRects ||= []).push({ x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz }); }
    if (!o.noNav) this.mark(x, z, hx * 2, hz * 2, true);
  }
  // ---------- реквизит
  put(id, x, z, rot = 0, o = {}) {
    const d = PROPS[id]; if (!d) return null;
    // ниже пола (нижний уровень под эстакадой): только модель, без физики, прочности и навигации
    if ((o.y ?? 0) < -0.3) { this.edgeProps.push([id, x, z, rot, o.y, o.s || 1, true, o]); return null; }
    const sw = Math.abs(Math.sin(rot)) > 0.7; const fw = (sw ? d.d : d.w) * (o.s || 1), fd = (sw ? d.w : d.d) * (o.s || 1);
    if(this.channel && !o.authored && (o.nature || o.litter)){
      const {horiz,off,half,bank}=this.channel;
      if(this.channel.distance(x,z)<bank+Math.max(fd,fw)/2)return null;
    }
    if (!o.force && !o.on && !d.flat && d.solid !== false && !d.hang && !d.ceil && !this.free(x, z, fw, fd, o.pad ?? 0.12)) return null;
    const key = this.cell.type + ':' + (this.idCounter++);
    if (this.cell.state.destroyed.has(key)) return null;
    // nobreak — «Неразрушаемый» из редактора (автор 2026-12-01, для машин): попадания видны, но прочность не тратится
    const pr = { key, id, def: d, x, z, y: o.y ?? (d.hang ? d.hang : 0), rot, s: o.s || 1, o, hp: (d.hp || 0) * (o.hpMul || 1), fw, fd, nobreak: !!o.nobreak };
    if (d.ceil) pr.y = o.ceilY ?? this.H - 0.02;
    // в депо всё приварено (spawnProp) — и подвижный реквизит там препятствие для путей жильцов (автор 2026-12-01: «гуляющие НПЦ проходят сквозь предметы»)
    if (d.arch) {
      for (const sign of [-1,1]) {
        const s=o.s||1, u=sign*3.95*s;
        this.mark(x+Math.cos(rot)*u,z-Math.sin(rot)*u,3.8*s,3.8*s);
      }
    } else if (!o.on && (d.solid !== false) && !d.flat && !d.hang && !d.ceil) this.mark(x, z, fw, fd, (!d.dyn && !d.low) || !!(this.cell && this.cell.hub));
    this.props.push(pr);
    return pr;
  }
  on(id, parent, dx = 0, dz = 0, rot = null) {
    if (!parent) return null;
    const top = parent.def.top ?? parent.def.h;
    const c = Math.cos(parent.rot), s = Math.sin(parent.rot);
    return this.put(id, parent.x + dx * c + dz * s, parent.z - dx * s + dz * c, rot ?? parent.rot, { on: true, y: parent.y + top });
  }
  // к стене: s — сторона, t∈[-1,1] вдоль стены
  wall(side, id, t, o = {}) {
    const d = PROPS[id]; if (!d) return null;
    const gap = o.gap ?? 0.02;
    let x, z, rot;
    if (side === 'N') { rot = 0; z = -this.hd + d.d / 2 + gap; x = t * (this.hw - d.w / 2 - 0.1); }
    if (side === 'S') { rot = Math.PI; z = this.hd - d.d / 2 - gap; x = t * (this.hw - d.w / 2 - 0.1); }
    if (side === 'E') { rot = -Math.PI / 2; x = this.hw - d.d / 2 - gap; z = t * (this.hd - d.w / 2 - 0.1); }
    if (side === 'W') { rot = Math.PI / 2; x = -this.hw + d.d / 2 + gap; z = t * (this.hd - d.w / 2 - 0.1); }
    return this.put(id, x, z, rot, o);
  }
  // заполнить стену подряд (пропуская двери)
  wallRow(side, ids, o = {}) {
    const len = (side === 'N' || side === 'S') ? this.w : this.d;
    const out = []; let pos = -len / 2 + (o.start ?? 0.3);
    let i = 0;
    while (pos < len / 2 - 0.3) {
      const id = Array.isArray(ids) ? ids[i++ % ids.length] : ids;
      const d = PROPS[id]; if (!d) break;
      const half = len / 2 - d.w / 2 - 0.1;
      const c = pos + d.w / 2;
      const t = half > 0 ? c / half : 0;
      if (Math.abs(t) <= 1) { const p = this.wall(side, id, t, o); if (p) { out.push(p); pos += d.w + (o.space ?? 0.05); continue; } }
      pos += 0.5;
    }
    return out;
  }
  scatter(ids, n, o = {}) {
    const out = []; const area = o.area || [-this.hw + 1, -this.hd + 1, this.hw - 1, this.hd - 1];
    for (let k = 0, tries = 0; k < n && tries < n * 12; tries++) {
      const id = Array.isArray(ids) ? this.pick(ids) : ids;
      const x = this.R(area[0], area[2]), z = this.R(area[1], area[3]);
      const p = this.put(id, x, z, o.rot ?? this.R(0, Math.PI * 2), o);
      if (p) { out.push(p); k++; }
    }
    return out;
  }
  // мусор поверх пола — без проверки на занятость (бутылки, банки)
  litter(ids, n, area) {
    area = area || [-this.hw + .6, -this.hd + .6, this.hw - .6, this.hd - .6];
    for (let k = 0; k < n; k++) { const id = this.pick(ids); const x = this.R(area[0], area[2]), z = this.R(area[1], area[3]); this.put(id, x, z, this.R(0, 6.28), { force: true, litter: true }); }
  }
  light(x, z, o = {}) {
    const y = o.y ?? (this.indoor ? this.H - 0.15 : 3.5);
    this.lights.push({ x, y, z, col: o.col ?? this.zone.lampCol ?? 0xfff0d0, i: o.i ?? 1.6, d: o.d ?? 10, flicker: o.flicker ?? (this.chance(0.12) ? 1 : 0) });
    if (o.fixture !== false && this.indoor) this.put(o.fixture || 'ceiling_lamp', x, z, o.rot ?? 0, { force: true });
  }
  lampGrid(step = 5, o = {}) {
    const nx = Math.max(1, Math.round(this.w / step)), nz = Math.max(1, Math.round(this.d / step));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      if (o.dark && this.chance(o.dark)) continue;
      this.light(-this.hw + (i + 0.5) * this.w / nx, -this.hd + (j + 0.5) * this.d / nz, o);
    }
  }
  npc(x, z, rot, pose = 'Idle', o = {}) { this.npcs.push({ x, z, rot, pose, ...o }); }
  emit(kind, x, y, z) { this.emitters.push({ kind, x, y, z }); }
  label(text, x, y, z, ry, o = {}) { this.signs.push({ text, x, y, z, ry, o }); }
  // знак у проёма sd (doormarks.js): середина проёма на линии края комнаты, слева (k −1), справа — знак соседней комнаты
  doorMark(kind, sd, w, h) {
    const out = [[0, -1], [1, 0], [0, 1], [-1, 0]][sd.s];
    this.doorMarks.push({ kind, s: sd.s, x: sd.cx - out[0] * 0.2, z: sd.cz - out[1] * 0.2, w: w ?? DOOR_W, y: 0, h: h ?? DOOR_H, k: -1 });
  }
  // всё, что fn построит (статика, преграды, свет, надписи, реквизит), поднять на dy: дверь на высоте строится как у пола
  lifted(dy, fn) {
    const nS = new Map([...this.staticParts].map(([m, L]) => [m, L.length])), nC = this.colliders.length, nAir = this.airBoxes?.length || 0, nL = this.lights.length, nG = this.signs.length, nP = this.props.length, nM = this.doorMarks.length;
    fn();
    for (let i = nM; i < this.doorMarks.length; i++) this.doorMarks[i].y += dy;
    for (const [m, L] of this.staticParts) for (let i = nS.get(m) || 0; i < L.length; i++) L[i].translate(0, dy, 0);
    for (let i = nC; i < this.colliders.length; i++) this.colliders[i][1] += dy;
    for (let i = nAir; i < (this.airBoxes?.length || 0); i++) this.airBoxes[i].translate(new THREE.Vector3(0, dy, 0));
    for (let i = nL; i < this.lights.length; i++) this.lights[i].y += dy;
    for (let i = nG; i < this.signs.length; i++) this.signs[i].y += dy;
    for (let i = nP; i < this.props.length; i++) this.props[i].y += dy;
  }
  water_(x, z, w, d, o = {}) { this.water.push({ x, z, w, d, ...o }); }

  // ---------- настил: пол эстакады или моста; всё ниже — декорация нижнего уровня
  deck(x, z, w, d) { (this.decks ||= []).push({ x, z, w, d }); }
  // Stretch only the background vertices. Keep the physics mesh, navigation and
  // playable terrain samples identical even at the maximum draw distance.
  horizonMesh(g, base=15, tile=2, positiveV=false) {
    const m=this.horizon;
    if(this.indoor || m==null || m===base) return g;
    const {position:p,uv}=g.attributes;
    const road=(!this.channel && !this.relief?.length && !this.decks?.length) ? this.groundExt : null;
    const ends=road ? [-road.z0,road.x1,road.z1,-road.x0] : null;
    const edge=(x,h,side)=>{
      if(this.floorClip?.side===side) return 0;
      const out=Math.abs(x)-h;
      if(out<=0) return 0;
      const end=ends ? ends[side]-h : 0;
      const extent=Math.max(base,end||0);
      const delta=Math.max(m,end||0)-extent;
      const t=Math.min(1,out/extent);
      return Math.sign(x)*delta*(delta>0 ? t*t*t : t);
    };
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),z=p.getZ(i);
      const dx=edge(x,this.hw,x<0?3:1),dz=edge(z,this.hd,z<0?0:2);
      if(!dx&&!dz)continue;
      p.setX(i,x+dx);p.setZ(i,z+dz);
      uv.setXY(i,uv.getX(i)+dx/tile,uv.getY(i)+(positiveV?dz:-dz)/tile);
    }
    g.userData.horizon=true;
    return g;
  }
  buildDecks() {
    const gx = this.gx, gz = this.gz, M = new Uint8Array(gx * gz);
    for (const d of this.decks) this.rect(d.x, d.z, d.w, d.d, (k) => { M[k] = 1; });
    this.deckMask = M;
    // нижний уровень: земля на глубине below, с запасом за края комнаты
    const dep = this.below > 0 ? this.below : 8; this.below = dep;
    const mg = 60, lo = quadGrid(this.w + mg * 2, this.d + mg * 2, 4, this.belowTile || 3, -dep);
    this.addStatic(this.horizonMesh(lo,mg,this.belowTile || 3), mat(this.belowTex || 'asphalt', this.belowCol ?? 0xffffff, { ground: true }));
    this.colliders.push([0, -dep - 0.5, 0, this.hw + mg, 0.5, this.hd + mg]);
    // пол настила: маска режется на прямоугольники без перекрытий, текстура — по мировым координатам
    const done = new Uint8Array(gx * gz);
    for (let j = 0; j < gz; j++) for (let i = 0; i < gx; i++) {
      const k = i + j * gx; if (!M[k] || done[k]) continue;
      let i1 = i; while (i1 + 1 < gx && M[i1 + 1 + j * gx] && !done[i1 + 1 + j * gx]) i1++;
      let j1 = j;
      for (;;) { if (j1 + 1 >= gz) break; let ok = true; for (let ii = i; ii <= i1; ii++) if (!M[ii + (j1 + 1) * gx] || done[ii + (j1 + 1) * gx]) { ok = false; break; } if (!ok) break; j1++; }
      for (let jj = j; jj <= j1; jj++) for (let ii = i; ii <= i1; ii++) done[ii + jj * gx] = 1;
      const x0 = -this.hw + i * CELL, x1 = -this.hw + (i1 + 1) * CELL, z0 = -this.hd + j * CELL, z1 = -this.hd + (j1 + 1) * CELL;
      const g = quadGrid(x1 - x0, z1 - z0, 2, 2); g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
      const uv = g.attributes.uv, p = g.attributes.position; for (let n = 0; n < uv.count; n++) uv.setXY(n, p.getX(n) / 2, -p.getZ(n) / 2);
      this.addStatic(g, mat(this.floorTex, this.floorCol ?? 0xffffff, { ground: true }));
      this.colliders.push([(x0 + x1) / 2, -0.25, (z0 + z1) / 2, (x1 - x0) / 2, 0.25, (z1 - z0) / 2]);
    }
    // вне настила ходить нельзя; по краю — невидимый бортик (держит только персонажей)
    const edge = new Uint8Array(gx * gz);
    for (let j = 0; j < gz; j++) for (let i = 0; i < gx; i++) {
      const k = i + j * gx; if (M[k]) continue;
      this.block[k] = 1; this.occ[k] = 1;
      let nb = false;
      for (let dj = -1; dj <= 1 && !nb; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < gx && jj < gz && M[ii + jj * gx]) { nb = true; break; } }
      if (nb) edge[k] = 1;
    }
    for (const tile of this.weakFloors || []) this.rect(tile.x,tile.z,tile.w,tile.d,k=>{edge[k]=0;});
    this.guardCols = [];
    for (let j = 0; j < gz; j++) for (let i = 0; i < gx; i++) {
      if (!edge[i + j * gx]) continue;
      let i1 = i; while (i1 + 1 < gx && edge[i1 + 1 + j * gx]) i1++;
      for (let ii = i; ii <= i1; ii++) edge[ii + j * gx] = 0;
      this.guardCols.push([-this.hw + (i + i1 + 1) * CELL / 2, 1.2, -this.hd + (j + 0.5) * CELL, (i1 - i + 1) * CELL / 2, 1.2, CELL / 2]);
    }
  }
  // заплатки пола (дорожки, асфальт, грунт, разметка): у каждой своя высота слоя; q — четверти поворота,
  // при нечётном текстура поворачивается вместе с заплаткой (разметка дороги идёт вдоль неё)
  river(horiz, off, width, bank=2.25, requested=0, along=0, bend=0, falls=0, cliff=0, flow=1, fork=0) {
    // Границы комнаты ограничивают только сетку навигации. Русло может быть снаружи.
    const half=width/2;
    bank=Math.max(.9,bank);
    cliff=Number(cliff)||0;
    const waterY=cliff===2?-1.65:-Math.min(1.25,bank*.84);
    const length=Math.max((horiz?this.w:this.d)+30,requested+2*Math.abs(along));
    const reach=(horiz?this.hw:this.hd)-1;
    const curve=Math.min(Math.max(0,+bend||0),Math.max(0,reach*.24));
    // Прямые вставки у моста и на обоих стыках.
    const center=t=>{
      const u=(Math.abs(t)-2)/(reach-2);
      return u>0 && u<1 ? off+Math.sign(t)*curve*Math.sin(Math.PI*u)**2 : off;
    };
    this.channel={horiz,off,half,bank,waterY,length,center,curve,cliff,falls:+falls||0};

    riverPaths(this,this.channel,flow,fork);
    this.water_(horiz?0:off,horiz?off:0,horiz?length:half*2+.06,horiz?half*2+.06:length,
      {y:waterY,bank,bend:curve,falls,cliff,flow,fork,channel:this.channel});
    this.mark(horiz?0:off,horiz?off:0,horiz?length:2*(half+bank),horiz?2*(half+bank):length,false);
    return this.channel;
  }
  waterfall(){
    const {horiz,off,half,waterY,falls}=this.channel;
    const side=Math.sign(falls), end=side*((horiz?this.hw:this.hd)+3);
    const point=(u,y,v)=>new THREE.Vector3(horiz?end+side*u:off+v,y,horiz?off+v:end+side*u);
    const width=half*1.68, top=6.4;
    const p=point(0,waterY,0);
    this.fall={p,width,top,horiz,side};
    this.emit('water',p.x,p.y+.6,p.z);
  }
  buildRiver(){
    const {horiz,off,half,bank,waterY,length:len}=this.channel;
    const span=(horiz?this.hd:this.hw)+15;
    const {curve,center,falls,cliff}=this.channel;
    if(falls)this.waterfall();
    if(this.channel.fork)return forkTerrain(this);
    const toe=Math.min(half*.7,.82), bed=waterY-Math.min(.38,toe*.65);
    const left=off-half,right=off+half;
    // Одинаковый профиль сетки и коллайдеров. За дальним берегом тоже остаётся суша.
    const profile=[[Math.min(-span,left-bank-8),0],[left-bank,0],
      [left-bank*.69,waterY*.22],[left,waterY],[left+toe,bed],
      [right-toe,bed],[right,waterY],[right+bank*.69,waterY*.22],
      [right+bank,0],[Math.max(span,right+bank+8),0]];
    // Вертикальная грань с ровной площадкой наверху для штатного tryParkour.
    const low=cliff===-1||cliff===2, high=cliff===1||cliff===2;
    if(low){profile[2]=[left-.04,0]; profile[3]=[left,bed];}
    if(high){profile[7]=[right+.04,0]; profile[6]=[right,bed];}
    for(let i=1;i<profile.length;i++){
      const [a,y0]=profile[i-1],[b,y1]=profile[i],mid=(a+b)/2;
      const angle=Math.atan2(y1-y0,b-a), size=Math.hypot(y1-y0,b-a);
      const w=horiz?len:size,d=horiz?size:len;
      const g=quadGrid(w,d,2,2);
      if(horiz)g.rotateX(-angle);else g.rotateZ(angle);
      g.translate(horiz?0:mid,(y0+y1)/2,horiz?mid:0);
      if(curve)bendChannel(g,this.channel);
      const ledge=(i===3&&low)||(i===7&&high);
      this.addStatic(this.horizonMesh(g),mat(ledge?'rock':i===1||i===9?this.floorTex:i===2||i===8?'grass':i>=4&&i<=6?'mud':'dirt',0xffffff,{ground:true}));
      if(curve)continue;
      const shift=.22*Math.sin(angle);
      this.colliders.push([horiz?0:mid+shift,(y0+y1)/2-.22*Math.cos(angle),horiz?mid+shift:0,
        w/2,.22,d/2,0,horiz?-angle:0,horiz?0:angle]);
    }
    if(curve){
      const vertices=[], indices=[], n=Math.round(len/2), stride=profile.length;
      for(let j=0;j<=n;j++){
        const t=(j/n-.5)*len;
        for(const [x,y] of profile){
          const q=x+center(t)-off;
          vertices.push(horiz?t:q,y,horiz?q:t);
        }
        if(j)for(let i=0;i<stride-1;i++){
          const a=(j-1)*stride+i,b=a+stride;
          if(horiz)indices.push(a,a+1,b,b,a+1,b+1);
          else indices.push(a,b,a+1,b,b+1,a+1);
        }
      }
      this.riverMesh=[new Float32Array(vertices),new Uint32Array(indices)];
    }
    const axis=horiz?'z':'x',size=horiz?'d':'w';
    this.floorPatches=(this.floorPatches||[]).flatMap(p=>{
      const a=p[axis]-p[size]/2,b=a+p[size],parts=[];
      for(const [lo,hi] of [[a,Math.min(b,off-half-bank-curve)],[Math.max(a,off+half+bank+curve),b]])
        if(hi-lo>.01)parts.push({...p,[axis]:(lo+hi)/2,[size]:hi-lo});
      return parts;
    });
  }
  buildPatches() {
    for (const p of this.floorPatches || []) {
      const gg = quadGrid(p.w, p.d, p.relief ? .4 : 2, p.tile || 2, p.y ?? 0.01);
      if (p.q % 2) { const uv = gg.attributes.uv; for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), v = uv.getY(i); uv.setXY(i, v, -u); } }
      gg.translate(p.x, 0, p.z);
      if(p.relief){
        const a=gg.attributes.position;
        for(let i=0;i<a.count;i++)a.setY(i,a.getY(i)+this.heightAt(a.getX(i),a.getZ(i)));
        gg.computeVertexNormals();
      }
      if (p.wuv) { const uv = gg.attributes.uv, ps = gg.attributes.position, t = p.tile || 2; for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) / t, -ps.getZ(i) / t); }
      // ground: слой пола без дрожания вершин — ровно лежит над полом, не просвечивает и не вылезает поверх предметов
      this.addStatic(gg, mat(p.tex, p.col ?? 0xffffff, { ground: true }));
    }
  }
  // ------------------------------------------------------------- финальная сборка
  begin() { this.airBoxes = []; this.colliders = []; this.edgeProps = []; }
  finish() {
    const g = this.group, z = this.zone;
    // пол: обычный — во всю комнату; у эстакады и моста — только настил, а внизу земля на глубине
    if (this.decks && this.decks.length) { this.buildDecks(); if (!this.edgeStyle) this.edgeStyle = 'none'; }
    else if(!this.indoor && (this.relief?.length || this.channel?.ford)){
      if(this.channel?.falls)this.waterfall();
      const exits=[];
      for(let s=0;s<4;s++)if(this.doors[s]||this.secret.includes(s)||this.cell.secretOpen?.[s])
        exits.push({...doorAt(this,s),side:s});
      buildRelief(this,exits);
    } else if(this.channel) this.buildRiver();
    else {
      const m = this.indoor || this.noMargin ? 0 : 15;
      let x0 = -this.hw - m, x1 = this.hw + m, z0 = -this.hd - m, z1 = this.hd + m;
      const ge = this.groundExt;   // дороги ушли за край дальше поля — земля под ними
      if (ge && m) { x0 = Math.min(x0, ge.x0); x1 = Math.max(x1, ge.x1); z0 = Math.min(z0, ge.z0); z1 = Math.max(z1, ge.z1); }
      const c = this.floorClip;   // { side, at } — за этой линией пола нет (море ниже причала)
      if (c) { if (c.side === 0) z0 = c.at; if (c.side === 2) z1 = c.at; if (c.side === 1) x1 = c.at; if (c.side === 3) x0 = c.at; }
      const fl = quadGrid(x1 - x0, z1 - z0, 2, 2); fl.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
      this.addStatic(this.horizonMesh(fl), mat(this.floorTex, this.floorCol ?? 0xffffff, { ground: true }));
    }
    this.buildPatches();
    if (!this.channel && !this.deckMask && !this.heightAt) this.colliders.push([0, -0.5, 0, this.hw + 20, 0.5, this.hd + 20]);
    // стены/границы
    this.buildBounds();
    if (this.indoor && this.ceilTex) { const c = quadGrid(this.w, this.d, 2, 2, this.H, true); this.addStatic(c, mat(this.ceilTex, 0xffffff)); }
    // потолок помещения — твёрдый: дроны и боссы не пролетают, пули и гранаты бьются, камера не заходит
    if (this.indoor) this.colliders.push([0, this.H + 0.25, 0, this.hw + 1, 0.25, this.hd + 1]);
    this.mergeStatic(g);
    return this;
  }
  // сливаем статику: один меш на материал (редактор зовёт отдельно для каждого предмета)
  mergeStatic(g = this.group) {
    for (const [m, geos] of this.staticParts) {
      const gs = geos.map((x) => { const y = x.index ? x.toNonIndexed() : x; if (!y.attributes.color) { const c = new Float32Array(y.attributes.position.count * 3).fill(1); y.setAttribute('color', new THREE.BufferAttribute(c, 3)); } for (const k of Object.keys(y.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) y.deleteAttribute(k); return m.map && !x.userData.horizon && !m.userData?.skipTessellation ? tessellate(y, 3) : y; });
      const merged = mergeGeometries(gs, false);
      const mesh = new THREE.Mesh(merged, m.vertexColors ? m : this.vcMat(m));
      g.add(mesh);
    }
  }
  vcMat(m) { // материалу без vertexColors подсунем копию с ними (для пола/потолка)
    if (!this._vc) this._vc = new Map();
    if (this._vc.has(m)) return this._vc.get(m);
    const c = m.clone(); c.vertexColors = true; c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey;
    this._vc.set(m, c); return c;
  }
  // границы комнаты
  buildBounds() {
    const z = this.zone, T = 0.4, H = this.indoor ? this.H : 4.5;
    const sides = [
      { s: 0, len: this.w, cx: 0, cz: -this.hd - T / 2, ry: 0 },
      { s: 1, len: this.d, cx: this.hw + T / 2, cz: 0, ry: Math.PI / 2 },
      { s: 2, len: this.w, cx: 0, cz: this.hd + T / 2, ry: 0 },
      { s: 3, len: this.d, cx: -this.hw - T / 2, cz: 0, ry: Math.PI / 2 },
    ];
    for (const sd of sides) {
      const door = this.doors[sd.s] || (this.cell.secretOpen && this.cell.secretOpen[sd.s]);
      const secret = this.secret.includes(sd.s) && !door;
      // проёмы: дверь + дополнительные (порталы тоннелей и т.п.)
      const holes = [];
      const D = doorAt(this, sd.s);
      if (door || secret) holes.push([D.off - D.w / 2, D.off + D.w / 2, D.h]);
      // сторона, сдвинутая к середине двери: всё, что строится у проёма, берёт её
      const dy = this.indoor ? D.y : 0;
      const sdD = { ...sd, cx: sd.ry ? sd.cx : sd.cx + D.off, cz: sd.ry ? sd.cz + D.off : sd.cz, dw: D.w, dh: this.indoor ? Math.min(D.h, H - dy) : D.h, dy, open: D.open };
      for (const gp of this.wallGaps || []) if (gp.side === sd.s) holes.push([gp.a, gp.b, gp.h]);
      if (this.zoneId==='office' && this.indoor && this.cell.outer?.[sd.s] && !holes.length && officeGlass(this,sd.s)) continue;
      holes.sort((p, q) => p[0] - q[0]);
      const segs = []; let cur = -sd.len / 2 - T;
      for (const [a, b] of holes) { if (a > cur + 0.02) segs.push([cur, a]); cur = Math.max(cur, b); }
      if (sd.len / 2 + T > cur + 0.02) segs.push([cur, sd.len / 2 + T]);
      for (const gp of this.wallGaps || []) if (gp.side === sd.s && this.indoor) {
        const c = (gp.a + gp.b) / 2, L = gp.b - gp.a, lh = H - gp.h;
        const x = sd.ry ? sd.cx : sd.cx + c, zz = sd.ry ? sd.cz + c : sd.cz;
        if (lh > 0.05) this.solidBox(x, gp.h + lh / 2, zz, L, lh, T, this.wallTex, this.wallCol ?? 0xffffff, { ry: sd.ry, noNav: true });
        if (gp.esc) buildEscalator(this, sd.s, c, { ...gp.esc, h: gp.h });   // эскалатор за проёмом
        else this.tunnelMouth(sd, c, L, gp.h, gp.depth ?? 9);
      }
      for (const [a, b] of segs) {
        const L = b - a, c = (a + b) / 2;
        const x = sd.ry ? sd.cx : sd.cx + c, zz = sd.ry ? sd.cz + c : sd.cz;
        if (this.indoor) { this.solidBox(x, H / 2, zz, L, H, T, this.wallTex, this.wallCol ?? 0xffffff, { ry: sd.ry, noNav: true, align: secret }); continue; }
        // выезды дорог: невидимая стена остаётся целой, фасады/заборы расступаются на ширину улицы
        const opens = (this.edgeOpen || []).filter((o) => o.side === sd.s);
        if (!opens.length) { this.edgeSegment(sd, x, zz, L, T, H); continue; }
        this.colliders.push([x, this.channel?1.5:2.5, zz, (sd.ry ? T : L) / 2 + 0.2, this.channel?4:3, (sd.ry ? L : T) / 2 + 0.2]);
        // Только внутри закрытого отрезка: двери, секреты и проходы уже вырезаны.
        const segment = (lo, hi, road) => {
          if (hi - lo < 0.02) return;
          const mid = (lo + hi) / 2;
          const sx = sd.ry ? sd.cx : mid, sz = sd.ry ? mid : sd.cz;
          if (road) this.closedEdge(sd, sx, sz, hi - lo, T);
          else this.edgeSegment(sd, sx, sz, hi - lo, T, H, true);
        };
        let cursor = a;
        for (const o of opens.sort((u, v) => u.a - v.a)) {
          if (o.b <= cursor || o.a >= b) continue;
          segment(cursor, o.a, false);
          segment(Math.max(cursor, o.a), Math.min(b, o.b), true);
          cursor = Math.min(b, o.b);
        }
        segment(cursor, b, false);
      }
      if (!this.indoor) for (const o of (this.edgeOpen || []).filter((q) => q.side === sd.s && !q.noFlank)) this.edgeFlank(sd, o);
      if ((door || secret) && this.indoor) {
        // перемычка над проёмом; у двери на высоте ещё и стена под ней
        const x = sdD.cx, zz = sdD.cz, dh = sdD.dh, dw = sdD.dw, lh = H - dy - dh;
        if (lh > 0.05) this.solidBox(x, dy + dh + lh / 2, zz, dw, lh, T, this.wallTex, this.wallCol ?? 0xffffff, { ry: sd.ry, noNav: true, align: secret });
        if (dy > 0.02) this.solidBox(x, dy / 2, zz, dw, dy, T, this.wallTex, this.wallCol ?? 0xffffff, { ry: sd.ry, noNav: true, align: secret });
        // наличник заходит в проём на 4 см и закрывает торец стены: в одной плоскости с торцом он мерцал (дрожание вершин PS1)
        if (door) for (const k of [-1, 1]) this.solidBox(sd.ry ? x : x + k * (dw / 2 + 0.02), dy + dh / 2, sd.ry ? zz + k * (dw / 2 + 0.02) : zz, 0.12, dh, T + 0.08, 'wood_dark', 0xffffff, { ry: sd.ry, noNav: true, noCol: true });
      }
      if(this.cell.noPortal)continue;
      const nb = this.cell.nbIn ? this.cell.nbIn[sd.s] : null;
      if (door && !this.indoor && nb && nb.indoor) this.entrance(sdD, nb);
      else if (door && this.indoor && dy > 0.02) {
        // дверь на высоте: тамбур, выход и обрамление строятся как у пола и поднимаются целиком; под тамбуром — опора
        this.lifted(dy, () => { if (nb && !nb.indoor) this.exitOut(sdD, H - dy, nb); else this.vestibule(sdD, H - dy); this.doorDress(sdD, H - dy); });
        const dir = [[0, -1], [1, 0], [0, 1], [-1, 0]][sd.s], ox = sdD.cx + dir[0] * 2.2, oz = sdD.cz + dir[1] * 2.2;
        this.solidBox(ox, dy / 2, oz, sd.ry ? 4 : sdD.dw + 0.4, dy, sd.ry ? sdD.dw + 0.4 : 4, null, 0xffffff, { hide: true, noNav: true });
      }
      else if (door && this.indoor && nb && !nb.indoor) this.exitOut(sdD, H, nb);
      else if (door && this.indoor && escAt(this, sd.s)) buildEscalator(this, sd.s, D.off, { dir: escAt(this, sd.s), lanes: escLanes(D.w), passage: true, running: true, h: Math.min(D.h, H) });
      else if (door) this.vestibule(sdD, H);
      if (door && !(this.indoor && dy > 0.02)) this.doorDress(sdD, H);
      if (secret) this.fragileWall(sdD, H, T);
    }
  }
  // портал тоннеля: тёмная труба за стеной, рельсы уходят в неё (рельсы кладёт планировка)
  tunnelMouth(sd, c, L, h, depth) {
    const dir = [[0, -1], [1, 0], [0, 1], [-1, 0]][sd.s];
    const base = sd.ry ? [sd.cx, sd.cz + c] : [sd.cx + c, sd.cz];
    const ox = base[0] + dir[0] * (depth / 2 + 0.2), oz = base[1] + dir[1] * (depth / 2 + 0.2);
    const wT = 0.3;
    for (const k of [-1, 1]) {
      if (sd.ry) this.solidBox(ox, h / 2 + 0.3, oz + k * (L / 2 + wT / 2), depth, h + 0.6, wT, 'concrete_dark', 0x6a6a6a, { noNav: true, noCol: true, tile: 2 });
      else this.solidBox(ox + k * (L / 2 + wT / 2), h / 2 + 0.3, oz, wT, h + 0.6, depth, 'concrete_dark', 0x6a6a6a, { noNav: true, noCol: true, tile: 2 });
    }
    this.solidBox(ox, h + 0.15, oz, sd.ry ? depth : L + 0.6, 0.3, sd.ry ? L + 0.6 : depth, 'concrete_dark', 0x4a4a4a, { noNav: true, noCol: true });
    const fl = quadGrid(sd.ry ? depth : L, sd.ry ? L : depth, 2, 2, 0.004); fl.translate(ox, 0, oz); this.addStatic(fl, mat('ballast', 0x7a7a7a));
    // кольца тюбингов — чтобы тоннель читался в темноте
    for (let i = 1; i < depth; i += 1.5) {
      const rx = base[0] + dir[0] * i, rz = base[1] + dir[1] * i;
      this.solidBox(rx, h + 0.02, rz, sd.ry ? 0.15 : L + 0.5, 0.12, sd.ry ? L + 0.5 : 0.15, 'metal_dark', 0x777777, { noNav: true, noCol: true });
    }
    // невидимая стенка для людей (поезду не мешает — он не физический)
    this.gateCols = this.gateCols || [];
    this.gateCols.push(sd.ry ? [base[0] + dir[0] * 0.4, h / 2, base[1], 0.15, h / 2, L / 2] : [base[0], h / 2, base[1] + dir[1] * 0.4, L / 2, h / 2, 0.15]);
  }
  // за дверью — тамбур в темноту: видно, что мир продолжается
  vestibule(sd, H, open = false) {
    const dir = [[0, -1], [1, 0], [0, 1], [-1, 0]][sd.s];
    const L = 4;
    const ox = sd.cx + dir[0] * (L / 2 + 0.2), oz = sd.cz + dir[1] * (L / 2 + 0.2);
    if (this.indoor) {
      const wT = 0.2;
      const DW = sd.dw ?? DOOR_W, DH = sd.dh ?? DOOR_H;
      const along = sd.ry ? [L, DW] : [DW, L];
      for (const k of [-1, 1]) {
        if (sd.ry) this.solidBox(ox, H / 2, oz + k * (DW / 2 + wT / 2), L, H, wT, this.wallTex, 0x555555, { noNav: true });
        else this.solidBox(ox + k * (DW / 2 + wT / 2), H / 2, oz, wT, H, L, this.wallTex, 0x555555, { noNav: true });
      }
      this.solidBox(ox, DH + 0.1, oz, along[0], 0.2, along[1], this.ceilTex || this.wallTex, 0x444444, { noNav: true, noCol: true });
      // дальний «чёрный» конец
      const ex = sd.cx + dir[0] * (L + 0.3), ez = sd.cz + dir[1] * (L + 0.3);
      if (!open) this.solidBox(ex, H / 2, ez, sd.ry ? 0.2 : DW + 0.4, H, sd.ry ? DW + 0.4 : 0.2, null, 0x050505, { noNav: true });
      // пол тамбура начинается у внутренней грани стены: под проёмом на толщину стены был провал (тёмная полоса на пороге);
      // у двери на высоте порог — верх стены под проёмом
      const f0 = sd.dy > 0.02 ? 0.2 : -0.2, fL = L + 0.2 - f0;
      const fl = quadGrid(sd.ry ? fL : DW, sd.ry ? DW : fL, 2, 2, 0.005); fl.translate(sd.cx + dir[0] * (f0 + fL / 2), 0, sd.cz + dir[1] * (f0 + fL / 2)); this.addStatic(fl, mat(this.floorTex, 0x777777, { ground: true }));
    }
  }
  // вход в здание с улицы: фасад с дверным проёмом, козырёк, вывеска, фонарь, окна
  entrance(sd, nb) {
    const out = [[0, -1], [1, 0], [0, 1], [-1, 0]][sd.s], zid = this.zoneId;
    const ship = nb.lay === 'bridge' || nb.lay === 'hold';
    const style = ship ? 'ship' : { town: 'house', construction: 'cabin', port: 'shed', skyscraper: 'tower', highway: 'house', forest: 'log' }[zid] || 'house';
    let Wf = style === 'cabin' ? 6.5 : style === 'log' ? 8 : 13; const depth = style === 'cabin' ? 3 : 7;
    const Hb = { house: this.R(9, 13), tower: 16, shed: 7, cabin: 2.9, log: 3.2, ship: 7.5 }[style];
    const tex = { house: this.pick(['brick', 'brick_white', 'plaster', 'brick']), tower: 'concrete', shed: 'corrugated', cabin: 'corrugated', log: 'logs', ship: 'white' }[style];
    const col = style === 'cabin' ? 0x7a9ab8 : 0xffffff;
    const base = [sd.cx + out[0] * (depth / 2 - 0.2), sd.cz + out[1] * (depth / 2 - 0.2)];
    const along = (t) => (sd.ry ? [base[0], base[1] + t] : [base[0] + t, base[1]]);
    const DW = sd.dw ?? DOOR_W, dw = DW / 2 + 0.1, dh = Math.min(sd.dh ?? DOOR_H, Hb - 0.3); Wf = Math.max(Wf, dw * 2 + 3);
    // стены по бокам от проёма и перемычка
    for (const k of [-1, 1]) { const L = Wf / 2 - dw; const [x, z] = along(k * (dw + L / 2)); this.solidBox(x, Hb / 2, z, L, Hb, depth, tex, col, { ry: sd.ry, noNav: true, tile: 2 }); }
    { const [x, z] = along(0); this.solidBox(x, dh + (Hb - dh) / 2, z, dw * 2, Hb - dh, depth, tex, col, { ry: sd.ry, noNav: true, noCol: true, tile: 2 }); }
    // лицевая плоскость фасада совпадает с границей комнаты; всё навесное — чуть перед ней
    const face = [sd.cx - out[0] * 0.24, sd.cz - out[1] * 0.24];
    // тёмная прихожая сразу за дверью
    { const bx = face[0] + out[0] * 1.5, bz = face[1] + out[1] * 1.5; this.solidBox(bx, Math.min(Hb, 4) / 2, bz, sd.ry ? 0.2 : dw * 2 + 0.2, Math.min(Hb, 4), sd.ry ? dw * 2 + 0.2 : 0.2, null, 0x050505, { noNav: true, noCol: true });
      const fl = quadGrid(sd.ry ? 1.5 : dw * 2, sd.ry ? dw * 2 : 1.5, 1, 1, 0.02); fl.translate(face[0] + out[0] * 0.8, 0, face[1] + out[1] * 0.8); this.addStatic(fl, mat('concrete_dark', 0x3a3a3a)); }
    // наличник и распахнутая дверь
    for (const k of [-1, 1]) this.solidBox(sd.ry ? face[0] : face[0] + k * (dw + 0.04), dh / 2, sd.ry ? face[1] + k * (dw + 0.04) : face[1], 0.14, dh, 0.25, style === 'log' ? 'wood_dark' : 'metal_dark', 0xffffff, { ry: sd.ry, noNav: true, noCol: true });
    { const leaf = new THREE.BoxGeometry(DW * 0.9, dh - 0.05, 0.06); leaf.translate(DW * 0.45, (dh - 0.05) / 2, 0); leaf.rotateY((sd.ry ? Math.PI / 2 : 0) + (sd.s === 0 || sd.s === 3 ? 1 : -1) * 1.9); leaf.translate(sd.ry ? face[0] : face[0] - dw, 0, sd.ry ? face[1] - dw : face[1]); this.addStatic(leaf, mat(style === 'log' ? 'wood' : style === 'shed' ? 'corrugated' : 'metal', style === 'house' ? 0x6a5a4a : 0xb0b0b0)); }
    // козырёк и вывеска
    if (style !== 'log') { const cx = face[0] - out[0] * 0.6, cz = face[1] - out[1] * 0.6; this.solidBox(cx, dh + 0.25, cz, sd.ry ? 1.2 : DW + 1.2, 0.12, sd.ry ? DW + 1.2 : 1.2, 'metal_dark', 0xffffff, { noNav: true, noCol: true }); }
    const ty = nb.type;
    const word = nb.sign || (ship ? 'РУБКА' : ty === 'shop' ? 'ЛАВКА' : ty === 'wshop' ? 'ОРУЖИЕ' : ty === 'vending' ? 'АВТОМАТЫ' : ty === 'forge' ? 'МАСТЕРСКАЯ' : ty === 'quiet' ? 'ПРИВАЛ'
      : { flat: 'ПОДЪЕЗД ' + this.Ri(1, 6), stairwell: 'ПОДЪЕЗД ' + this.Ri(1, 6), basement: 'ПОДВАЛ', grocery: 'МАГАЗИН', cabin: 'БЫТОВКА №' + this.Ri(2, 9), warehouse: 'СКЛАД №' + this.Ri(1, 14), lobbyRuin: 'ВХОД', hold: 'ТРЮМ' }[nb.lay] || 'ВХОД');
    const ry = [0, -Math.PI / 2, Math.PI, Math.PI / 2][sd.s];   // лицом внутрь комнаты
    this.label(word, face[0] - out[0] * 0.05, dh + 0.62, face[1] - out[1] * 0.05, ry, { w: 160, h: 32, size: 14, pw: 2, ph: 0.4, bg: ty === 'shop' || ty === 'wshop' ? '#0a0612' : '#1a2a3a', fg: ty === 'shop' ? '#5affd0' : ty === 'wshop' ? '#ff5a3a' : '#e8e0c0', border: ty === 'shop' ? '#5affd0' : ty === 'wshop' ? '#ff5a3a' : '#d8d0b0' });
    this.light(face[0] - out[0] * 0.8, face[1] - out[1] * 0.8, { y: dh + 0.4, col: ty === 'shop' ? 0x5affd0 : ty === 'wshop' ? 0xff6a3a : 0xffd8a0, i: 1.3, d: 6, fixture: false, flicker: 0 });
    // окна на фасаде
    if (style === 'house' || style === 'tower' || style === 'ship') {
      const n = Math.max(2, Math.floor(Wf / 2.4)), floors = Math.max(1, Math.floor((Hb - 1) / 3));
      for (let k = 0; k < n; k++) for (let fl = 0; fl < floors; fl++) {
        const t = -Wf / 2 + (k + 0.5) * Wf / n; if (fl === 0 && Math.abs(t) < dw + 0.7) continue;
        const y = (ship ? Hb - 1.6 : 1.7 + fl * 3); if (ship && fl > 0) continue;
        const g = new THREE.PlaneGeometry(ship ? 1.6 : 1.1, ship ? 0.9 : 1.3);
        g.rotateY(ry); const p = sd.ry ? [face[0] - out[0] * 0.02, face[1] + t] : [face[0] + t, face[1] - out[1] * 0.02];
        g.translate(p[0], y, p[1]); this.addStatic(g, mat(null, this.chance(0.1) ? 0xd8b060 : ship ? 0x2a3a44 : 0x141a1e, { basic: true }));
      }
    }
    // порог
    { const g = quadGrid(sd.ry ? 0.8 : DW + 0.6, sd.ry ? DW + 0.6 : 0.8, 1, 1, 0.03); g.translate(face[0] - out[0] * 0.4, 0, face[1] - out[1] * 0.4); this.addStatic(g, mat('concrete_dark', 0xaaaaaa)); }
  }
  // выход из здания на улицу: в проёме дневной свет и вывеска «ВЫХОД»
  exitOut(sd, H, nb) {
    this.vestibule(sd, H, true);
    const dir = [[0, -1], [1, 0], [0, 1], [-1, 0]][sd.s];
    const mc = (MIST[this.zoneId] || MIST.town).col;
    const day = new THREE.Color(mc).lerp(new THREE.Color(0xffffff), 0.35).getHex();
    const ex = sd.cx + dir[0] * 4.3, ez = sd.cz + dir[1] * 4.3;
    const DW = sd.dw ?? DOOR_W;
    this.solidBox(ex, H / 2, ez, sd.ry ? 0.1 : DW + 0.4, H, sd.ry ? DW + 0.4 : 0.1, null, day, { noNav: true, noCol: true });
    this.light(sd.cx - dir[0] * 1.2, sd.cz - dir[1] * 1.2, { y: 1.8, col: day, i: 1.4, d: 6, fixture: false, flicker: 0 });
    // лицом внутрь комнаты
    const ry = [0, -Math.PI / 2, Math.PI, Math.PI / 2][sd.s];
    // у корабля табличка «ПАЛУБА»; у выхода на улицу зелёный знак выхода (doormarks.js), с другой стороны проёма, чем знак соседней комнаты
    if (nb.ship === 'deck') this.label('ПАЛУБА', sd.cx - dir[0] * 0.25, Math.min((sd.dh ?? DOOR_H) + 0.25, H - 0.2), sd.cz - dir[1] * 0.25, ry, { w: 96, h: 24, size: 12, pw: 0.9, ph: 0.24, bg: '#0a3a1a', fg: '#8affa0', border: '#5ad06a' });
    else this.doorMark('exit', sd, DW, sd.dh ?? DOOR_H);
  }
  fragileWall(sd, H, T) {
    const hh = this.indoor ? Math.min(sd.dh ?? DOOR_H, H) : 3;
    const x = sd.cx, z = sd.cz;
    const style=this.edgeNone?.includes(sd.s) ? 'none' : (this.edgeStyle || this.zone.edge);
    const forest=!this.indoor && (style==='treeline' || this.zoneId==='forest');
    const city=!this.indoor && !forest && style==='facade';
    const fence=!this.indoor && !forest && style==='fence';
    const street=!this.indoor && !forest && (style==='none' || style==='barrier');
    const facade=this.cacheFacade?.[sd.s] || 'brick';
    const w=sd.dw ?? DOOR_W;
    if(city) {
      // Верхний этаж остаётся на месте, когда нижняя кладка выбита.
      const ry=-sd.s*Math.PI/2, nx=Math.sin(ry), nz=Math.cos(ry);
      this.solidBox(x-nx*1.2,hh+3,z-nz*1.2,w,6,2.2,facade,0xffffff,
        {ry:sd.ry,noNav:true,noCol:true,tile:3,align:true});
      for(const y of [4.8,7.8]) {
        const window=new THREE.PlaneGeometry(Math.min(1.1,w*.68),1.3);
        window.rotateY(ry).translate(x-nx*.08,y,z-nz*.08);
        this.addStatic(window,mat(null,0x141a1e,{basic:true}));
      }
    }
    this.fragile.push({ side: sd.s, x, z, ry: sd.ry, w, h:hh, T, y:sd.dy||0,forest,city,fence,street,facade,style });
  }
  // обрамление открытого перехода (настройка двери «Открытая»): рамка, ворота, арка, неон, табличка
  doorDress(sd, H) {
    const st = sd.open; if (!st) return;
    const out = [[0, -1], [1, 0], [0, 1], [-1, 0]][sd.s];
    const bx = sd.cx - out[0] * 0.2, bz = sd.cz - out[1] * 0.2;              // середина проёма на линии края комнаты
    const P = (u, t) => (sd.ry ? [bx + out[0] * t, bz + u] : [bx + u, bz + out[1] * t]);   // u — вдоль стены, t — наружу (минус — в комнату)
    const box = (u, t, y, a, hh, c, tex, col) => { const [x, z] = P(u, t); this.solidBox(x, y, z, sd.ry ? c : a, hh, sd.ry ? a : c, tex, col, { noNav: true, noCol: true }); };
    const glow = (u, t, y, a, hh, c, col) => { const [x, z] = P(u, t); const g = new THREE.BoxGeometry(sd.ry ? c : a, hh, sd.ry ? a : c); g.translate(x, y, z); this.addStatic(g, mat(null, col, { basic: true })); };
    const w = sd.dw, h = sd.dh, ry = [0, -Math.PI / 2, Math.PI, Math.PI / 2][sd.s], inH = this.indoor ? H : 99;
    if (st === 'elevator') {
      for(const k of [-1,1]){
        box(k*(w/2+.14),-.05,h/2,.27,h,.36,'metal_dark',0x5c5753);
        glow(k*(w/2+.14),-.24,1.35,.07,.17,.025,0xffbb60);
      }
      box(0,-.06,h+.12,w+.54,.23,.38,'metal',0x595856);
      glow(0,-.27,h+.12,.54,.07,.025,0x9ad4b4);
      box(0,.06,.015,w,.03,.5,'metal',0x999389);
    } else if (st === 'frame') {
      for (const k of [-1, 1]) box(k * (w / 2 + 0.12), -0.05, Math.min(h + 0.3, inH) / 2, 0.22, Math.min(h + 0.3, inH), 0.5, 'metal_dark', 0x5a5c5e);
      if (h + 0.5 <= inH) box(0, -0.05, h + 0.4, w + 0.7, 0.2, 0.5, 'metal_dark', 0x5a5c5e);
      glow(0, -0.36, Math.min(h + 0.22, inH - 0.1), 0.6, 0.07, 0.18, 0xfff0c0);
      const [lx, lz] = P(0, -0.7); this.light(lx, lz, { y: Math.min(h + 0.1, inH - 0.15), col: 0xffe0b0, i: 1.1, d: 6, fixture: false, flicker: 0 });
    } else if (st === 'gate') {
      // столбы и две створки, распахнутые наружу
      for (const k of [-1, 1]) {
        box(k * (w / 2 + 0.2), 0, Math.min(h + 0.5, inH) / 2, 0.35, Math.min(h + 0.5, inH), 0.35, 'concrete', 0xb0aca0);
        const L = w / 2 - 0.05, a = 1.75, du = -k * Math.cos(a), dt = Math.sin(a);
        const dx = sd.ry ? out[0] * dt : du, dz = sd.ry ? du : out[1] * dt;
        const [hx, hz] = P(k * (w / 2), 0.05), hh = Math.min(h, inH) - 0.3;
        const g = new THREE.BoxGeometry(L, hh, 0.06); g.translate(L / 2, hh / 2 + 0.15, 0); g.rotateY(Math.atan2(-dz, dx)); g.translate(hx, 0, hz);
        this.addStatic(g, mat('corrugated', 0x9aa4a0));
      }
    } else if (st === 'arch') {
      if (this.indoor) {
        // массивный портал по внутренней стороне стены
        for (const k of [-1, 1]) box(k * (w / 2 + 0.25), -0.12, Math.min(h, inH) / 2, 0.5, Math.min(h, inH), 0.25, 'concrete', 0xa8a49a);
        if (h + 0.4 <= inH) box(0, -0.12, h + 0.2, w + 1, 0.4, 0.25, 'concrete', 0xa8a49a);
      } else {
        // подворотня: проход сквозь дом — стены по бокам и перекрытие над проходом, наружу 3 м
        const dep = 3, Hb = h + 0.8 + this.R(3, 6), tex = this.pick(['brick', 'brick_white', 'plaster']);
        for (const k of [-1, 1]) box(k * (w / 2 + 0.5), dep / 2 - 0.2, Hb / 2, 1.1, Hb, dep, tex, 0xffffff);
        box(0, dep / 2 - 0.2, h + (Hb - h) / 2, w - 0.1, Hb - h, dep, tex, 0xffffff);
        box(0, -0.3, h + 0.1, w + 0.3, 0.2, 0.2, 'concrete', 0x9a968e);
        const [lx, lz] = P(0, 1.4); this.light(lx, lz, { y: h - 0.15, col: 0xffc890, i: 0.9, d: 5, fixture: false, flicker: 1 });
      }
    } else if (st === 'neon') {
      const col = this.pick([0xff3aa0, 0x3ae0ff, 0xb05aff]), top = Math.min(h + 0.12, inH - 0.08);
      for (const k of [-1, 1]) glow(k * (w / 2 + 0.12), -0.06, top / 2, 0.06, top, 0.06, col);
      glow(0, -0.06, top, w + 0.3, 0.06, 0.06, col);
      const [lx, lz] = P(0, -0.6); this.light(lx, lz, { y: top * 0.8, col, i: 1.0, d: 5, fixture: false, flicker: 0 });
    } else if (st === 'sign') {
      // знак выхода: зелёный светильник зоны сбоку от проёма (doormarks.js), без таблички
      const y = Math.min(h + 0.3, inH - 0.15);
      this.doorMark('exit', sd, w, h);
      const [gx, gz] = P(0, -0.5); this.light(gx, gz, { y, col: 0x6aff8a, i: 0.6, d: 4, fixture: false, flicker: 0 });
    }
  }
  // уличная граница: визуальная полоса + невидимая стена
  // стороны улицы за краем комнаты у выезда дороги: дома, забор или лес вдоль дороги (только вид)
  edgeFlank(sd, o) {
    const style = this.edgeNone && this.edgeNone.includes(sd.s) ? 'none' : (this.edgeStyle || this.zone.edge);
    if (!['facade', 'ruin', 'fence', 'treeline'].includes(style)) return;
    const out = [[0, -1], [1, 0], [0, 1], [-1, 0]][sd.s], ns = !sd.ry;
    const e = ns ? sd.cz - out[1] * 0.2 : sd.cx - out[0] * 0.2;        // линия края комнаты
    const t0 = style === 'facade' || style === 'ruin' ? 2.3 : 0.3, t1 = 15, len = t1 - t0, tm = (t0 + t1) / 2;
    for (const k of [-1, 1]) {
      const u = k < 0 ? o.a : o.b;                                      // край проёма; дома стоят снаружи от него
      const P = (uu, t) => (ns ? [uu, e + out[1] * t] : [e + out[0] * t, uu]);
      if (style === 'facade' || style === 'ruin') {
        const hgt = style === 'facade' ? this.R(9, 15) : this.R(2, 5), [x, z] = P(u + k * 1.1, tm);
        this.solidBox(x, hgt / 2, z, ns ? 2.2 : len, hgt, ns ? len : 2.2, style === 'facade' ? this.pick(['brick', 'brick_white', 'plaster']) : 'concrete', 0xffffff, { noNav: true, noCol: true, tile: 3 });
        if (style === 'facade') for (let t = t0 + 1.2; t < t1 - 0.6; t += 2.2) for (let fl = 0; fl < Math.floor(hgt / 3); fl++) {
          const [px, pz] = P(u - k * 0.02, t), gg = new THREE.PlaneGeometry(1.1, 1.3);
          if (ns) gg.rotateY(k < 0 ? Math.PI / 2 : -Math.PI / 2); else if (k > 0) gg.rotateY(Math.PI);
          gg.translate(px, 1.8 + fl * 3, pz); this.addStatic(gg, mat(null, this.chance(0.08) ? 0xd8b060 : 0x141a1e, { basic: true }));
        }
      } else if (style === 'fence') {
        const [x, z] = P(u + k * 0.3, tm); this.solidBox(x, 1.2, z, ns ? 0.1 : len, 2.4, ns ? len : 0.1, 'corrugated', 0xd0c8b8, { noNav: true, noCol: true, tile: 1.2 });
      } else for (let t = t0 + 1; t < t1; t += 2.2) { const [x, z] = P(u + k * this.R(0.8, 2.5), t); this.edgeProps.push([this.pick(['tree_pine','tree_sugi','tree_matsu','tree_momiji','tree_birch','tree_sugi']), x, z]); }
    }
  }
  // Маркировка совпадает с краем существующей коллизии. Собирается в статические меши комнаты.
  closedEdge(sd, x, z, L, T, concrete = false) {
    const vertical = !!sd.ry, sign = sd.s === 0 || sd.s === 3 ? -1 : 1;
    const axis = (vertical ? x : z) - sign * (T / 2 + 0.16);
    const mid = vertical ? z : x;
    const draw = (lo, hi) => {
      const length = hi - lo;
      if (length < 0.02) return;
      const box = (u, y, w, h, depth, tex, col, tile = 2) =>
        this.solidBox(vertical ? axis : u, y, vertical ? u : axis, w, h, depth, tex, col,
          { ry: sd.ry, noNav: true, noCol: true, tile });
      if (concrete) {
        const count = Math.ceil(length / 2), step = length / count;
        box((lo + hi) / 2, .14, length, .28, .54, 'concrete_dark', 0xaaaaaa);
        for (let i = 0; i < count; i++) {
          const u = lo + (i + .5) * step, w = step * .989;
          box(u, .55, w, .56, .31, 'concrete', 0xcec8b9);
          box(u, .69, w, .18, .325, 'hazard', 0xffe6bc, 1.55);
        }
      } else {
        const count = Math.ceil(length / 2.8);
        box((lo + hi) / 2, .86, length, .16, .035, 'hazard', 0xffebc0, 1.45);
        for (let i = 0; i <= count; i++) {
          const u = lo + .04 + i * (length - .08) / count;
          box(u, .51, .08, 1.02, .08, 'metal_dark', 0xadaca6);
          box(u, .98, .09, .09, .09, null, 0xff7638);
        }
      }
    };
    if (!this.deckMask) return draw(mid - L / 2, mid + L / 2);
    // На мостах размечаем только те части края, до которых доходит настил.
    const n = vertical ? this.gz : this.gx, half = vertical ? this.hd : this.hw;
    let first = -1;
    for (let i = 0; i <= n; i++) {
      const k = vertical ? i * this.gx + (sign > 0 ? this.gx - 1 : 0)
        : i + (sign > 0 ? (this.gz - 1) * this.gx : 0);
      if (i < n && this.deckMask[k]) { if (first < 0) first = i; }
      else if (first >= 0) {
        draw(Math.max(mid - L / 2, first * CELL - half), Math.min(mid + L / 2, i * CELL - half));
        first = -1;
      }
    }
  }
  edgeSegment(sd, x, z, L, T, H, noCol = false) {
    if (!noCol) this.colliders.push([x, this.channel?1.5:2.5, z, (sd.ry ? T : L) / 2 + 0.2, this.channel?4:3, (sd.ry ? L : T) / 2 + 0.2]);
    // У причала реальная граница проходит по берегу, а не в воздухе над морем.
    if(this.floorClip?.side===sd.s && this.zoneId==='port') return;
    const style = this.edgeNone && this.edgeNone.includes(sd.s) ? 'none' : (this.edgeStyle || this.zone.edge);
    if (style === 'none' || style === 'barrier') return this.closedEdge(sd, x, z, L, T, style === 'barrier');
    const n = Math.max(1, Math.round(L / 2.2));
    const along = (k) => { const t = -L / 2 + (k + 0.5) * L / n; return sd.ry ? [x, z + t] : [x + t, z]; };
    const out = [[0, -1], [1, 0], [0, 1], [-1, 0]][sd.s];
    if (style === 'rail') {
      // палуба: леера, борт уходит вниз к воде
      const hull = this.hullDepth || 5.5;
      this.solidBox(x + out[0] * 0.2, -hull / 2 + 0.25, z + out[1] * 0.2, L, hull + 0.5, 0.3, 'metal', this.hullCol || 0x4a5a66, { ry: sd.ry, noNav: true, noCol: true, tile: 2 });
      for (const hy of [0.55, 1.05]) this.solidBox(x - out[0] * 0.1, hy, z - out[1] * 0.1, L, 0.05, 0.05, null, 0xd8d8d0, { ry: sd.ry, noNav: true, noCol: true });
      const np = Math.max(1, Math.round(L / 1.6));
      for (let k = 0; k <= np; k++) { const t = -L / 2 + k * L / np; const px = sd.ry ? x : x + t, pz = sd.ry ? z + t : z; this.solidBox(px - out[0] * 0.1, 0.55, pz - out[1] * 0.1, 0.05, 1.1, 0.05, null, 0xd8d8d0, { noNav: true, noCol: true }); }
      return;
    }
    if (style === 'treeline') {
      for (let k = 0; k < n; k++) for (let r = 0; r < 3; r++) {
        const [px, pz] = along(k); const off = 0.6 + r * 1.7 + this.R(-.4, .4);
        this.edgeProps.push([this.pick(['tree_pine','tree_sugi','tree_matsu','tree_momiji','tree_birch','tree_sugi']), px + out[0] * off + (sd.ry ? 0 : this.R(-.6, .6)), pz + out[1] * off + (sd.ry ? this.R(-.6, .6) : 0)]);
        if (this.chance(0.5)) this.edgeProps.push(['bush', px + out[0] * (off - 0.6), pz + out[1] * (off - 0.6)]);
      }
    } else if (style === 'facade' || style === 'ruin') {
      const tex = style === 'facade' ? this.pick(['brick', 'brick_white', 'plaster']) : 'concrete';
      if(style==='facade' && this.secret.includes(sd.s)) (this.cacheFacade ||= {})[sd.s]=tex;
      const hgt = style === 'facade' ? this.R(9, 15) : this.R(2, 5);
      this.solidBox(x + out[0] * 1.2, hgt / 2, z + out[1] * 1.2, L, hgt, 2.2, tex, 0xffffff, { ry: sd.ry, noNav: true, noCol: true, tile: 3 });
      // окна
      if (style === 'facade') for (let k = 0; k < n; k++) for (let fl = 0; fl < Math.floor(hgt / 3); fl++) {
        const [px, pz] = along(k); const lit = this.chance(0.08);
        const gg = new THREE.PlaneGeometry(1.1, 1.3); if (sd.ry) gg.rotateY(-out[0] * Math.PI / 2); else if (out[1] > 0) gg.rotateY(Math.PI);
        gg.translate(px + out[0] * 0.08, 1.8 + fl * 3, pz + out[1] * 0.08);
        this.addStatic(gg, mat(null, lit ? 0xd8b060 : 0x141a1e, { basic: true }));
      }
      if (style === 'ruin') for (let k = 0; k < n; k++) { const [px, pz] = along(k); if (this.chance(.5)) this.edgeProps.push(['rubble', px - out[0] * .2, pz - out[1] * .2]); if (this.chance(.3)) this.edgeProps.push(['rebar', px, pz]); }
    } else if (style === 'fence') {
      this.solidBox(x + out[0] * 0.3, 1.2, z + out[1] * 0.3, L, 2.4, 0.1, 'corrugated', 0xd0c8b8, { ry: sd.ry, noNav: true, noCol: true, tile: 1.2 });
      for (let k = 0; k < n; k++) { const [px, pz] = along(k); this.solidBox(px + out[0] * .3, 1.3, pz + out[1] * .3, .1, 2.6, .1, 'metal_dark', 0xffffff, { noNav: true, noCol: true }); }
    } else if (style === 'containers') {
      for (let k = 0; k < Math.max(1, Math.round(L / 6.2)); k++) {
        const t = -L / 2 + (k + 0.5) * L / Math.max(1, Math.round(L / 6.2));
        const px = sd.ry ? x : x + t, pz = sd.ry ? z + t : z;
        this.edgeProps.push(['container', px + out[0] * 1.4, pz + out[1] * 1.4, sd.ry ? 0 : Math.PI / 2]);
        if (this.chance(0.6)) this.edgeProps.push(['container', px + out[0] * 1.4, pz + out[1] * 1.4, sd.ry ? 0 : Math.PI / 2, 2.6]);
      }
    }
  }
}
// --- конвертация описания в объекты сцены и физику
// Точный контур сохраняет проход под сводом. Не меняем индексы лута
// и ключи разрушений старых комнат для заглублённых декораций.
function solidMesh(ph,obj){
  obj.updateMatrixWorld(true);
  obj.traverse(m=>{
    if(!m.isMesh)return;
    const g=m.geometry, v=g.attributes.position.clone().applyMatrix4(m.matrixWorld);
    const indices=g.index?new Uint32Array(g.index.array):Uint32Array.from({length:v.count},(_,i)=>i);
    ph.riverMesh(v.array,indices);
  });
}
export function realizeRoom(B) {
  const room = { airBoxes: B.airBoxes, cell: B.cell, zone: B.zone, w: B.w, d: B.d, hw: B.hw, hd: B.hd, H: B.H, indoor: B.indoor, group: B.group, props: [], gates: [], fragile: [], npcs: B.npcs, interact: [], exits: [], surf: B.surf, water: B.water, block: B.block, gx: B.gx, gz: B.gz, lights: B.lights, colliderIds: [], dynamicLights: [] };
  const ph = W.phys;
  room.panes=B.panes||[];
  for(const pane of room.panes)if(!pane.broken)pane.collider=ph.staticBox(...pane.box,0,pane).collider;
  room.emitters = B.emitters; room.weakFloors=B.weakFloors;
  room.heightAt=B.heightAt;
  if(B.riverMesh)ph.riverMesh(...B.riverMesh);
  for (const c of B.colliders) { if (c[7] || c[8]) ph.staticBoxR(c[0], c[1], c[2], c[3], c[4], c[5], c[6] || 0, c[7] || 0, c[8] || 0); else { const s = ph.staticBox(c[0], c[1], c[2], c[3], c[4], c[5], c[6] || 0, c[9] || null); s; } }
  for (const c of B.gateCols || []) ph.gateBox(c[0], c[1], c[2], c[3], c[4], c[5]);
  for (const c of B.guardCols || []) ph.guardBox(c[0], c[1], c[2], c[3], c[4], c[5]);
  room.below = B.deckMask ? B.below : 0; room.deckMask = B.deckMask || null;
  room.doorCfg = B.doorCfg || null;
  room.tracks = B.tracks || [];
  // граничный реквизит (деревья, контейнеры)
  for (const [id, x, z, ry = 0, y = 0, s = 1, deco = false, opts] of B.edgeProps || []) {
    // deco включает вручную заглублённые предметы. Чистим только случайную кромку.
    if(!deco && B.channel && B.channel.distance(x,z)<B.channel.bank) continue;
    const o = id==='tent' ? buildProp(id,opts,{x,z}) : buildProp(id); if (!o) continue;
    o.position.set(x, y, z); o.rotation.y = ry + (id.startsWith('tree') && !deco ? Math.random() * 6 : 0); if (s !== 1) o.scale.setScalar(s); B.group.add(o);
    if(PROPS[id]?.rockMesh && !B.deckMask){
      o.position.y+=B.heightAt?.(x,z)??0;
      solidMesh(ph,o);
    }
    // фонари нижнего уровня светят (в общем пуле ламп)
    const L = deco && PROPS[id] && PROPS[id].light;
    if (L) { const c = Math.cos(ry), sn = Math.sin(ry), lz = L.z || 0; room.lights.push({ x: x + sn * lz, y: y + L.y, z: z + c * lz, col: L.col, i: L.i, d: L.d, flicker: L.flicker || 0 }); }
  }
  // клуб INSOMNIA (автор 2026-12-09: «весь декор бара приварен к местам, чтобы физика не ломала локацию»): в комнате
  // с клубной мебелью (club_*) весь реквизит — неподвижные тела, и пули его не ломают (тайник там высыпается, как тяжёлый)
  room.weldAll = B.props.some((p) => p && typeof p.id === 'string' && p.id.startsWith('club_'));
  for (const pr of B.props) {
    if (pr.o.route) (room.traffic ||= []).push(pr);
    else if (pr.o.craneLoad) (room.craneLoads ||= []).push(pr);
    else spawnProp(room, pr);
  }
  // вода
  if(B.fall) room.updateFalls=addWaterfall(B.group,B.fall);
  for (const wv of B.water) {
    const g = wv.channel?.surface || quadGrid(wv.w,wv.d,wv.channel?2:1.5,3,wv.y??.04);
    if(!wv.channel?.surface){
      g.translate(wv.x,0,wv.z);
      if(wv.channel?.curve)bendChannel(g,wv.channel);
    }
    if(wv.channel && !g.userData.horizon) B.horizonMesh(g,15,wv.channel.surface?2:3,!!wv.channel.surface);
    const m = new THREE.Mesh(g, mat(wv.tex || 'water', 0xffffff)); m.userData.water = true; B.group.add(m);
    if (wv.block) ph.staticBox(wv.x, 1, wv.z, wv.w / 2, 1.5, wv.d / 2);
    room.waterAnim = room.waterAnim || []; room.waterAnim.push(m);
  }
  // вывески
  for (const s of B.signs) {
    const t = labelTex(s.text, s.o);
    // paint — краска на стене (освещается, фон прозрачный); clear — светящиеся буквы без таблички
    const sm = s.o.paint ? new THREE.MeshLambertMaterial({ map: t, alphaTest: 0.5 }) : new THREE.MeshBasicMaterial({ map: t, alphaTest: s.o.clear ? 0.5 : 0 });
    if(s.o.decal)Object.assign(sm,{polygonOffset:true,polygonOffsetFactor:-1.5,polygonOffsetUnits:-1});
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s.o.pw || 2, s.o.ph || 0.5), sm);
    m.position.set(s.x, s.y, s.z); m.rotation.y = s.ry; B.group.add(m);
  }
  // знаки у проёмов (doormarks.js): светильник зоны вместо таблички; знаки соседних комнат добавляет game.js (buildGates)
  room.marks = B.doorMarks.map((m) => placeMark(B.group, m.kind, FAMILY[B.zoneId], { ...m, hw: B.hw, hd: B.hd, H: B.H, indoor: B.indoor }));
  // тайные стены
  for (const f of B.fragile) {
    const m = hiddenPassage(B,f);
    B.group.add(m);
    const col = ph.staticBox(f.x, (f.y || 0) + f.h / 2, f.z, (f.ry ? f.T : f.w) / 2, f.h / 2, (f.ry ? f.w : f.T) / 2);
    room.fragile.push({ ...f, mesh: m, col, open: false });
  }
  return room;
}
// Только визуальная маскировка. Вся группа снимается вместе с единственной коллизией прохода.
function hiddenPassage(B,f) {
  const root=new THREE.Group();
  root.position.set(f.x,f.y,f.z);
  root.rotation.y=-f.side*Math.PI/2;
  if(f.forest) {
    const place=(id,x,y,z,scale,angle)=>{
      const obj=buildProp(id);
      obj.position.set(x,y,z); obj.rotation.y=angle; obj.scale.setScalar(scale); root.add(obj);
    };
    const n=Math.max(2,Math.ceil(f.w/1.6));
    for(let i=0;i<n;i++){
      const u=f.w*((i+.5)/n-.5);
      place(i%2?'tree_sugi':'tree_pine',u,-.25,-1.7-i%2,.9+i%3*.1,i*2.7);
      place('outcrop',u,-.24,-.78,i%2 ? .83 : 1.04,i*2.2);
      place('bush',u+.17,-.14,.08,1.05,i);
    }
    return root;
  }
  if(f.street) {
    // Продолжение той же ленты или бетонной кромки, без коробки посреди улицы.
    const parts=B.staticParts;
    B.staticParts=new Map();
    try {
      B.closedEdge({ry:f.ry,s:f.side},f.x,f.z,f.w,f.T,f.style==='barrier');
      root.position.set(0,0,0);root.rotation.y=0;
      for(const [material,geos] of B.staticParts)for(const geo of geos)
        root.add(new THREE.Mesh(geo,material));
    } finally { B.staticParts=parts; }
    return root;
  }
  const tile=f.fence?1.2:f.city?3:2;
  const height=f.fence?2.4:f.h, thickness=f.fence ? .1 : f.T;
  const g=wallBox(f.w,height,thickness,tile,f.y,f.ry?-f.z:f.x);
  // Сохранить направление UV соседних стен даже на обратной стороне.
  if(f.side===1 || f.side===2) g.rotateY(Math.PI);
  const surface=B.indoor?B.wallTex:f.city?f.facade:f.fence?'corrugated':'concrete';
  const face=f.fence?-.25:f.city?-.1:f.T/2;
  g.translate(0,height/2,face-thickness/2);
  root.add(new THREE.Mesh(g,mat(surface,B.indoor?(B.wallCol??0xffffff):f.fence?0xd0c8b8:0xffffff,{vc:true})));
  // Две короткие разветвлённые трещины без прямоугольного контура.
  const vertices=[];
  function crack(x,y,path,width){
    for(const [dx,dy] of path){
      const a=width*dy/Math.hypot(dx,dy), b=-width*dx/Math.hypot(dx,dy);
      const X=x+dx,Y=y+dy;
      vertices.push(x+a,y+b,0,x-a,y-b,0,X+a,Y+b,0,X+a,Y+b,0,x-a,y-b,0,X-a,Y-b,0);
      x=X;y=Y;width*=.87;
    }
  }
  crack(0,0,[[.036,-.074],[-.057,-.04],[.026,-.09],[-.065,-.076],[.012,-.056]],.011);
  crack(-.021,-.114,[[-.073,-.015],[-.041,-.052]],.006);
  crack(.14,-.27,[[-.02,-.038],[.039,-.068],[-.02,-.057]],.006);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  const trace=new THREE.Mesh(geo,mat(null,0x161316,{basic:true,side:'double',transparent:true,opacity:.68}));
  trace.position.set(-.04,Math.min(f.h*.82,1.48),face+.012);
  root.add(trace);
  return root;
}

// реквизит → меш + физика
export function spawnProp(room, pr) {
  if (pr.id === 'mystery_box' && room.cell.state.draws?.[pr.key]) return null;
  const d = pr.def;
  if (pr.id === 'nest' && pr.o.fabType === 'heavy') pr.s = (pr.o.s || 1) * 1.28;
  const obj = buildProp(pr.id, pr.o, pr);
  if (!obj) return null;
  obj.position.set(pr.x, pr.y, pr.z); obj.rotation.y = pr.rot;
  if(pr.tilt)obj.rotation.z=pr.tilt; if (pr.s !== 1) obj.scale.setScalar(pr.s);
  room.group.add(obj);
  pr.obj = obj; pr.room = room; pr.alive = true;
  const ph = W.phys;
  const dk = obj.userData.kid && PROPS[obj.userData.kid] ? PROPS[obj.userData.kid] : d;
  const hw = dk.w / 2 * pr.s, hh = dk.h / 2 * pr.s, hd = dk.d / 2 * pr.s;
  const ox = (d.cx || 0) * pr.s, oz = (d.cz || 0) * pr.s, cR = Math.cos(pr.rot), sR = Math.sin(pr.rot);
  const px = pr.x + ox * cR + oz * sR, pz = pr.z - ox * sR + oz * cR;
  // в депо всё приварено к месту (автор 2026-12-01): подвижный реквизит там — неподвижное тело той же формы
  const weld = !!(room.cell && room.cell.hub) || !!room.weldAll;
  if (room.weldAll) pr.nobreak = true;
  if (d.solid !== false && !d.flat && !d.hang && !d.ceil) {
    if (d.dyn) {
      // центр тела = центр габарита; меш внутри смещаем
      const holder = new THREE.Group(); holder.position.set(pr.x, pr.y + hh, pr.z); holder.rotation.y = pr.rot;
      room.group.remove(obj); obj.position.set(0, -hh, 0); obj.rotation.set(0, 0, 0); holder.add(obj); room.group.add(holder);
      const shape = d.shape === 'cyl' ? { type: 'cyl', hh, r: Math.max(hw, hd) } : d.shape === 'ball' ? { type: 'ball', r: Math.max(hw, hh, hd) } : { type: 'box', hx: Math.max(0.03, hw), hy: Math.max(0.03, hh), hz: Math.max(0.03, hd) };
      const dens = d.density ?? MATS[d.mat]?.dens ?? 500;
      pr.rec = ph.dynamic(holder, shape, { fixed: weld, density: dens * (d.small ? 0.6 : 0.25), owner: pr, sleep: true, events: !!(d.boom || d.mat === 'glass' || d.small), forceThreshold: d.small ? 25 : 120, groups: d.small ? GROUPS.prop : GROUPS.prop });
      pr.obj = holder;
    } else if (d.rockMesh) {
      // Та же поверхность для пуль и движения, в том числе под каменным сводом.
      solidMesh(ph,obj);
    } else if (d.boxes) {
      // стеллаж: твёрдые полки, стенки и верх по отдельности (props.js boxes: центр и полуразмеры) — на полки ставят предметы
      for (const [bx, by, bz, bw, bh, bd] of d.boxes) { const s = pr.s, wx = pr.x + (bx * cR + bz * sR) * s, wz = pr.z + (-bx * sR + bz * cR) * s; const c = ph.staticBox(wx, pr.y + by * s, wz, bw * s, bh * s, bd * s, pr.rot, pr); pr.fixed = pr.fixed || c; }
    } else {
      const c = ph.staticBox(px, pr.y + hh, pz, hw, hh, hd, pr.rot, pr);
      pr.fixed = c;
    }
  }
  if (d.light) {
    const L = d.light; const c = Math.cos(pr.rot), s = Math.sin(pr.rot); const lz = L.z || 0;
    room.lights.push({ x: pr.x + s * lz, y: pr.y + L.y, z: pr.z + c * lz, col: L.col, i: L.i, d: L.d, flicker: L.flicker || 0, prop: pr });
  }
  if (d.emit && !(pr.o && pr.o.mute)) room.emitters.push({ kind: d.emit, x: pr.x, y: pr.y + 0.5, z: pr.z, prop: pr });   // mute — «без гула» из редактора
  if (d.interact) room.interact.push(pr);
  if (d.fire) pr.fire = d.fire;
  room.props.push(pr);
  return pr;
}
