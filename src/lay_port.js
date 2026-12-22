// Порт: грузовой причал с морем ниже кромки (и кораблём у борта, если на него можно зайти), контейнерный терминал,
// палуба, рубка, портовый склад, рыбный рынок, лавка в контейнере. Правила — .claude/skills/room-design.
// Морская полоса пристани — запретная зона (B.noGo): враги и боссы появляются только на суше.
import * as THREE from 'three';
import { mat } from './ps1.js';
import { DOOR_W } from './room.js';
import { frame, lanes, place, LAYER, snap, fits, furnish, cutWall } from './prefabs.js';

const PI = Math.PI, HP = PI / 2;
const DV = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const SIDE = ['N', 'E', 'S', 'W'];
const doorSides = (B) => [0, 1, 2, 3].filter((s) => B.doors[s]);
const freeSides = (B) => [0, 1, 2, 3].filter((s) => !B.doors[s] && !B.secret.includes(s));
const rotFacingIn = (s) => [0, 270, 180, 90][s];
const seaSideOf = (B) => (B.cell.shipSide != null ? B.cell.shipSide : freeSides(B)[0]);
const CCOL = ['container_red', 'container_blue', 'container_green', 'container_orange'];

// ---------------------------------------------------------------- префабы
// штабель контейнеров на одном месте, 1–3 яруса
export function stack(B, x, z, rot, h) {
  for (let k = 0; k < h; k++) B.put('container', x, z, rot * PI / 180, { force: true, y: k * 2.6, pf: true });
}
// ряд штабелей вдоль локальной оси x, только там, где свободно
export function containerRow(B, x, z, rot, n, maxH = 3) {
  const F = frame(B, x, z, rot); let put = 0;
  for (let i = 0; i < n; i++) {
    const [px, pz] = F.pt(-((n - 1) * 2.6) / 2 + i * 2.6, 0);
    const [w, d] = F.dims(2.45, 6.1);
    if (!fits(B, null, px, pz, w, d, { h: 2.6 })) continue;
    if (B.chance(0.12)) continue;   // выпавшее место
    stack(B, px, pz, F.rot, B.Ri(1, maxH)); B.mark(px, pz, w, d, true); put++;
  }
  return put;
}
// груз на поддонах: ящики в два яруса
export function cargo(B, x, z, rot) {
  const F = frame(B, x, z, rot);
  for (const [lx, lz] of [[-0.65, 0], [0.65, 0]]) {
    F.put('pallet', lx, lz, 0);
    const big = B.chance(0.6);
    F.put(big ? 'crate' : 'crate_small', lx, lz, 0, { y: 0.14 });
    if (big && B.chance(0.6)) F.put('crate_small', lx, lz, 0, { y: 0.94 });
  }
}
// портальный кран на рельсах: две пары ног, ферма, кабина, стрела над водой. Ноги — препятствия, под краном проезд
export function portCrane(B, x, z, rot, boomLen = 14) {
  const F = frame(B, x, z, rot);
  const span = 6.5, gauge = 6;
  for (const a of [-1, 1]) for (const b of [-1, 1]) F.box(a * span / 2, 5, b * gauge / 2, 0.55, 10, 0.55, 'metal', 0xc8a030);
  for (const b of [-1, 1]) F.box(0, 9.7, b * gauge / 2, span + 0.6, 0.6, 0.55, 'metal', 0xc8a030, { noNav: true, noCol: true });
  F.box(0, 10.4, 0, span + 0.4, 0.8, gauge + 0.6, 'metal', 0xc8a030, { noNav: true, noCol: true });
  F.box(0, 12, -0.6, 2.4, 2.4, 2.4, 'metal', 0xd8d0c0, { noNav: true, noCol: true });
  { const g = new THREE.PlaneGeometry(2.0, 0.9); g.translate(0, 12.3, -1.81); g.rotateY(0); F.geo(g, mat(null, 0x22323c, { basic: true })); }
  F.box(0, 12.6, -gauge / 2 - boomLen / 2, 0.6, 0.6, boomLen, 'metal', 0xc8a030, { noNav: true, noCol: true });
  for (const b of [-1, 1]) F.patch(b * span / 2, 0, 0.3, 200, 'metal_dark', LAYER.line);   // рельсы вдоль кромки
}
function shipHull(B, s, dist, len, o = {}) {
  const d = DV[s], along = s % 2 === 0;
  const cx = d[0] * (dist + 7), cz = d[1] * (dist + 7);
  const W_ = along ? len : 14, D_ = along ? 14 : len;
  B.solidBox(cx, -0.94, cz, W_, 1.86, D_, 'metal', 0x34424e, { noNav: true, noCol: true, tile: 3 });
  B.solidBox(cx, -1.55, cz, W_ + 0.1, 0.4, D_ + 0.1, 'metal', 0x7a2a20, { noNav: true, noCol: true });
  const rx = d[0] * (dist + 0.25), rz = d[1] * (dist + 0.25);
  for (const hy of [.55,1.05]) for (const k of [-1,1]) {
    const run=(len-DOOR_W-.4)/2, u=k*(run/2+DOOR_W/2+.2);
    B.solidBox(rx+(along?u:0),hy,rz+(along?0:u),along?run:.05,.05,along?.05:run,null,0xd8d8d0,{noNav:true,noCol:true});
  }
  const ax = along ? 1 : 0, az = along ? 0 : 1, end = len / 2 - 6;
  const sx = cx + ax * end, sz = cz + az * end;
  B.solidBox(sx, 4.2, sz, along ? 8 : 10, 7.6, along ? 10 : 8, 'white', 0xe8e8e0, { noNav: true, noCol: true });
  B.solidBox(sx - ax * 1.5, 9.2, sz - az * 1.5, 1.8, 2.6, 1.8, 'metal', 0xa83020, { noNav: true, noCol: true });
  for (let k = -3; k <= 3; k++) { const g = new THREE.PlaneGeometry(1.2, 0.8); const p = along ? [sx + k * 1.1, sz - d[1] * 5.02] : [sx - d[0] * 5.02, sz + k * 1.1]; g.rotateY([0, -HP, PI, HP][(s + 2) % 4] + PI); g.translate(p[0], 7, p[1]); B.addStatic(g, mat(null, B.chance(0.3) ? 0xd8c070 : 0x22323c, { basic: true })); }
  B.solidBox(cx - ax * end * 0.6, 4, cz - az * end * 0.6, 0.35, 8, 0.35, 'metal', 0xd8d8d0, { noNav: true, noCol: true });
  B.light(cx - ax * end * 0.6, cz - az * end * 0.6, { y: 7.8, col: 0xffe0a0, i: 1.6, d: 14, fixture: false, flicker: 0 });
  if (o.name) B.label(o.name, d[0] * (dist + 0.02), -0.4, d[1] * (dist + 0.02), [0, -HP, PI, HP][s] + PI, { w: 160, h: 32, size: 18, pw: 3.6, ph: 0.7, bg: '#34424e', fg: '#e8e8e0', border: '#34424e' });
}
// лавка в открытом контейнере у глухой стены
function vendorContainer(B, t, NEON) {
  const side = freeSides(B)[0] ?? 0, half = side % 2 ? B.hw : B.hd;
  const F = frame(B, DV[side][0] * (half - 0.2), DV[side][1] * (half - 0.2), rotFacingIn(side));
  F.reserve(0, 2.4, 9, 5.2);
  const tex = B.pick(CCOL);
  F.box(0, 1.3, 0.25, 6.3, 2.6, 0.12, tex);
  for (const k of [-1, 1]) F.box(k * 3.1, 1.3, 1.4, 0.12, 2.6, 2.4, tex);
  F.box(0, 2.66, 1.4, 6.4, 0.12, 2.5, tex, 0xffffff, { noNav: true, noCol: true });
  F.box(0, 0.06, 1.4, 6.2, 0.12, 2.4, 'metal_dark', 0x8a8a8a, { noNav: true, noCol: true });
  for (const k of [-1, 1]) F.box(k * 3.55, 1.3, 2.8, 0.08, 2.4, 1.1, tex, 0xdddddd, { noNav: true, noCol: true });
  const [neonCss, neonHex, word] = (NEON && NEON[t]) || ['#5affd0', 0x5affd0, 'ЛАВКА'];
  const c1 = F.put('checkout', -1.05, 2.5, 180), c2 = F.put('checkout', 1.05, 2.5, 180);
  for (const c of [c1, c2]) if (c) B.on(t === 'wshop' ? 'ammo_box' : B.pick(['can', 'bottle', 'radio']), c, 0.3, 0);
  F.put('shelf_metal', -1.6, 0.6, 0); F.put('shelf_metal', 1.6, 0.6, 0);
  F.label(word, 0, 3.05, 2.7, 0, { w: 192, h: 40, size: 20, pw: 2.6, ph: 0.55, bg: '#0a0612', border: neonCss, fg: neonCss });
  F.light(0, 1.4, { y: 2.4, col: 0xffc890, i: 1.8, d: 7 }); F.light(0, 3.4, { y: 3, col: neonHex, i: 1.2, d: 6 });
  F.put('barrel', -4.4, 2.5, 0); F.put('crate', 4.4, 2.5, 0);
  const [vx, vz] = F.pt(0, 1.55); B.vendor = { x: vx, z: vz, rot: F.th, kind: t };
}

export function registerPort({ add, guards, clutter, neon }) {
  // ------------------------------------------------------------ пристань: море ниже кромки, кран на рельсах, контейнеры в глубине, груз на поддонах
  add('port', 'plan', function quay(B) {
    const s = seaSideOf(B);
    if (s === undefined) return terminalLayout(B);
    const ship = B.cell.shipSide === s;
    B.floorTex = 'concrete';
    const o = DV[s], along = s % 2 === 0, half = along ? B.hd : B.hw, len = along ? B.w : B.d;
    const sb = Math.max(3, Math.min(9, snap(half * 0.55), half-4)), e = half - sb, sign = along ? o[1] : o[0];
    B.floorClip = { side: s, at: sign * e };
    B.edgeNone = [s];
    B.water_(along ? 0 : sign * (e + 80), along ? sign * (e + 80) : 0, along ? 320 : 160, along ? 160 : 320, { tex: 'sea', block: false, shore:true, y: -1.8 });
    const P = (u, v) => (along ? [u, sign * v] : [sign * v, u]);
    // морская полоса: занята, непроходима, и в ней никто не появляется
    { const [x, z] = P(0, e + sb / 2); B.mark(x, z, along ? B.w : sb, along ? sb : B.d, true);
      const r = along ? { x0: -B.hw - 1, x1: B.hw + 1, z0: sign > 0 ? e : -B.hd - 1, z1: sign > 0 ? B.hd + 1 : -e } : { x0: sign > 0 ? e : -B.hw - 1, x1: sign > 0 ? B.hw + 1 : -e, z0: -B.hd - 1, z1: B.hd + 1 };
      (B.noGo ||= []).push({ ...r, nx: along ? 0 : -sign, nz: along ? -sign : 0 }); }
    { const [x, z] = P(0, e + 0.2); B.solidBox(x, -0.9, z, along ? len + 30 : 0.4, 1.8, along ? 0.4 : len + 30, 'concrete_dark', 0x8a8a8a, { noNav: true, noCol: true }); }
    { const [x, z] = P(0, e - 0.12); B.solidBox(x, 0.09, z, along ? len + 30 : 0.24, 0.18, along ? 0.24 : len + 30, 'hazard', 0xffffff, { noNav: true, noCol: true }); }
    for (let u = -len / 2 + 2; u < len / 2 - 1; u += 3.2) { const [x, z] = P(u, e + 0.45); B.solidBox(x, -0.7, z, along ? 0.9 : 0.35, 0.9, along ? 0.35 : 0.9, null, 0x1a1a1a, { noNav: true, noCol: true }); }
    const gap = ship ? DOOR_W / 2 + 0.05 : 0;
    for (const [a, b] of gap ? [[-len / 2 - 15, -gap], [gap, len / 2 + 15]] : [[-len / 2 - 15, len / 2 + 15]]) { const [x, z] = P((a + b) / 2, e + 0.1); B.colliders.push([x, 1, z, along ? (b - a) / 2 : 0.15, 1.2, along ? 0.15 : (b - a) / 2]); }
    if (ship) {
      { const [x, z] = P(0, e + sb / 2); (B.floorPatches ||= []).push({ x, z, w: along ? DOOR_W : sb + 1.8, d: along ? sb + 1.8 : DOOR_W, tex: 'wood', y: 0.04 }); B.rect(x, z, along ? DOOR_W : sb, along ? sb : DOOR_W, (k) => { B.occ[k] = 2; B.block[k] = 0; }); }
      for (const k of [-1, 1]) { const [x, z] = P(k * (DOOR_W / 2 + 0.06), e + sb / 2); B.solidBox(x, 0.95, z, along ? 0.05 : sb, 0.05, along ? sb : 0.05, null, 0xd8d8d0, { noNav: true, noCol: true }); B.colliders.push([x, 1, z, along ? 0.06 : sb / 2, 1.2, along ? sb / 2 : 0.06]); for (let v = 0; v <= sb; v += 1.6) { const [px, pz] = P(k * (DOOR_W / 2 + 0.06), e + v); B.solidBox(px, 0.5, pz, 0.05, 1, 0.05, null, 0xd8d8d0, { noNav: true, noCol: true }); } }
      // Сплошной настил до порога и за линию перехода, огни у борта.
      const [tx,tz]=P(0,e+(sb+1.6)/2);
      B.solidBox(tx,-.12,tz,along?DOOR_W:sb+2,.28,along?sb+2:DOOR_W,'wood_dark',0x907750,{noNav:true,hide:true});
      for(const k of [-1,1]){
        const [px,pz]=P(k*1.5,e-.5);
        B.solidBox(px,.6,pz,.16,1.2,.16,'hazard',0xdfc79a,{noNav:true,noCol:true});
        B.light(px,pz,{y:1.3,col:k<0?0xff8352:0x79efd5,i:1.35,d:5,fixture:false,flicker:0});
      }
      shipHull(B, s, half + 0.3, len + 26, { name: B.pick(['«ЗАРЯ»', '«ВОЛНА-3»', '«СЕВЕРЯНКА»', '«КАПИТАН ГРЕЙ»']) });
    } else {
      const [fx, fz] = P(snap(B.R(-len / 4, len / 4)), half + 38);
      B.solidBox(fx, 0, fz, along ? 44 : 11, 5, along ? 11 : 44, 'metal', 0x2a3440, { noNav: true, noCol: true });
      B.solidBox(fx + (along ? 14 : 0), 6, fz + (along ? 0 : 14), 8, 7, 8, 'white', 0xb8b8b0, { noNav: true, noCol: true });
      for (let i = 0; i < 4; i++) { const [bx, bz] = P(B.R(-len / 2, len / 2), e + B.R(4, 20)); B.solidBox(bx, -1.4, bz, 0.5, 0.9, 0.5, 'metal', i % 2 ? 0xc83020 : 0xe8e8e0, { noNav: true, noCol: true }); }
      { const [bx, bz] = P(snap(B.R(-len / 3, len / 3)), e + 1.8); B.solidBox(bx, -1.5, bz, along ? 5 : 1.8, 0.8, along ? 1.8 : 5, 'wood', 0x8a6a4a, { noNav: true, noCol: true }); }
    }
    B.emit('water', ...P(0, e + 2), 0);
    lanes(B, 3);
    // кран — герой: стоит на рельсах у кромки, стрелой над водой (ставится раньше кнехтов)
    { const u = snap(B.R(-len / 4, len / 4)); const [cx, cz] = P(u, e - 3.8);
      const legs = [[-3.25, -3], [3.25, -3], [-3.25, 3], [3.25, 3]].map(([a, b]) => frame(B, cx, cz, rotFacingIn(s)).pt(a, b));
      if (legs.every(([lx, lz]) => fits(B, null, lx, lz, 0.6, 0.6, { h: 10 }))) portCrane(B, cx, cz, rotFacingIn(s), 14); }
    // кнехты по кромке с шагом 5 м, бухты троса у каждого второго
    for (let u = -len / 2 + 2.5, i = 0; u < len / 2 - 2; u += 5, i++) { if (ship && Math.abs(u) < 2.6) continue; const [x, z] = P(snap(u), e - 0.6); if (fits(B, null, x, z, 0.45, 0.45)) B.put('bollard', x, z, 0, { force: true }); if (i % 2) { const [x2, z2] = P(snap(u) + 1.0, e - 0.7); if (fits(B, null, x2, z2, 0.7, 0.7)) B.put('rope_coil', x2, z2, 0, { force: true }); } }
    // штабели вдоль задней стены, фонари вдоль кромки
    { const back = (s + 2) % 4, bh = back % 2 ? B.hw : B.hd, F = frame(B, DV[back][0] * (bh - 3.4), DV[back][1] * (bh - 3.4), rotFacingIn(back));
      containerRow(B, F.x, F.z, F.rot, Math.floor((len - 3) / 2.6), 3); }
    for (let u = -len / 2 + 5; u < len / 2; u += 11) { const [x, z] = P(snap(u), e - 2.2); if (fits(B, null, x, z, 0.4, 0.4)) { B.put('lamp_post', x, z, 0, { force: true }); B.light(x, z, { y: 4.3, col: 0xffe0b0, i: 1.2, d: 10, fixture: false, flicker: 0 }); } }
    // груз на поддонах, погрузчик, будка стивидоров
    for (let i = 0; i < 3; i++) { const p = place(B, 2.6, 1.4, { pad: 0.5, area: along ? [-B.hw + 1, sign > 0 ? -B.hd + 1 : -e + 1, B.hw - 1, sign > 0 ? e - 1.5 : B.hd - 1] : [sign > 0 ? -B.hw + 1 : -e + 1, -B.hd + 1, sign > 0 ? e - 1.5 : B.hw - 1, B.hd - 1] }); if (p) cargo(B, p.x, p.z, p.rot); }
    { const p = place(B, 1.4, 2.8, { pad: 0.4 }); if (p) B.put('forklift', p.x, p.z, p.rot * PI / 180, { force: true }); }
    { const p = place(B, 2.2, 1.7, { pad: 0.4, wall: true, face: true }); if (p) { B.put('ticket_booth', p.x, p.z, p.rot * PI / 180, { force: true }); B.light(p.x, p.z, { y: 2.8, col: 0xffe0b0, i: 1.0, d: 6, fixture: false }); } }
    B.spawn = along ? [0, -sign * Math.max(0, half * 0.35)] : [-sign * Math.max(0, half * 0.35), 0];
    clutter(B, 'street', 6); guards(B, 3);
  });
  // ------------------------------------------------------------ контейнерный терминал: кран над проездом ставится первым, штабели — вокруг его ног
  function terminalLayout(B) {
    B.floorTex = 'asphalt';
    lanes(B, 3);
    (B.floorPatches ||= []).push({ x: 0, z: 0, w: 5, d: B.d + 2, tex: 'concrete', y: LAYER.path }, { x: 0, z: 0, w: B.w + 2, d: 5, tex: 'concrete', y: LAYER.path + 0.001 });
    const z0 = snap(B.R(-B.hd * 0.35, B.hd * 0.35));
    const legs = [[-4.2, z0 - 2], [4.2, z0 - 2], [-4.2, z0 + 2], [4.2, z0 + 2]];
    if (legs.every(([x, z]) => fits(B, null, x, z, 0.6, 0.6, { h: 11 }))) {
      for (const [x, z] of legs) B.solidBox(x, 5.5, z, 0.5, 11, 0.5, 'metal', 0x2a6ac8);
      B.solidBox(0, 11.2, z0, 9.4, 0.8, 4.6, 'metal', 0x2a6ac8, { noNav: true, noCol: true });
      B.put('container', 0, z0, HP, { force: true, y: 6.2, pf: true });
      for (const k of [-1, 1]) B.solidBox(k * 1.8, 9.9, z0, 0.04, 2.0, 0.04, null, 0x222222, { noNav: true, noCol: true });
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      for (let x = 4.0; x < B.hw - 1.3; x += 2.75) for (let z = 3.8; z < B.hd - 3.1; z += 6.7) {
        const px = snap(sx * x, 0.25), pz = snap(sz * z, 0.25);
        if (!fits(B, null, px, pz, 2.45, 6.1, { h: 2.6, pad: 0.15 })) continue;
        stack(B, px, pz, 0, B.Ri(1, 3)); B.mark(px, pz, 2.5, 6.2, true);
      }
    }
    { const p = place(B, 2.6, 8.4, { pad: 0.4 }); if (p) B.put('truck', p.x, p.z, p.rot * PI / 180, { force: true }); }
    { const p = place(B, 1.4, 2.8, { pad: 0.4 }); if (p) B.put('forklift', p.x, p.z, p.rot * PI / 180, { force: true }); }
    for (const [x, z] of [[2.9, -B.hd * 0.45], [-2.9, B.hd * 0.45], [2.9, B.hd * 0.45], [-2.9, -B.hd * 0.45]]) { const px = snap(x), pz = snap(z); if (fits(B, null, px, pz, 0.4, 0.4)) { B.put('lamp_post', px, pz, 0, { force: true }); B.light(px, pz, { y: 4.3, col: 0xe8f0ff, i: 1.3, d: 11, fixture: false, flicker: 0 }); } }
    for (let i = 0; i < 2; i++) { const p = place(B, 2.6, 1.4, { pad: 0.5 }); if (p) cargo(B, p.x, p.z, p.rot); }
    clutter(B, 'street', 6); guards(B, 3);
  }
  add('port', 'plan', function terminal(B) { terminalLayout(B); });
  // ------------------------------------------------------------ палуба: люки по оси, контейнеры у бортов, кнехты парами, лебёдки, мачта, шлюпка
  add('port', 'plan', function deck(B) {
    B.surf='metal'; B.floorTex = 'metal'; B.floorCol = 0x9a7464; B.noMargin = true; B.edgeStyle = 'rail'; B.hullDepth = 5.5; B.hullCol = 0x34424e;
    B.water_(0, 0, 320, 320, { tex: 'sea', block: false, y: -5.5 });
    const nb = B.cell.nbIn || [], longX = B.w >= B.d, L = longX ? B.hw : B.hd, Wd = longX ? B.hd : B.hw;
    const P = (u, v) => (longX ? [u, v] : [v, u]);
    lanes(B,3);
    // Две свободные дорожки вдоль бортов и поперечная полоса от сходней.
    for(const k of [-1,1]){
      const [x,z]=P(0,k*(Wd-1.6));
      B.rect(x,z,longX?B.w:2.6,longX?2.6:B.d,i=>{B.occ[i]=2;});
      for(const v of [Wd-2.85,1.45]){
        const [px,pz]=P(0,k*v);
        (B.floorPatches ||= []).push({x:px,z:pz,w:longX?L*2-1:.1,d:longX?.1:L*2-1,tex:'white',col:0xc9a65a,y:.018});
      }
    }
    // Ходовые огни на крайних стойках и полосы у сходней.
    for(const k of [-1,1]) {
      const [x,z]=P(0,k*(Wd-.3)),col=k<0?0xc45541:0x50ac91;
      for(const end of [-1,1]){
        const [px,pz]=P(end*(L-1),k*(Wd-.35));
        B.solidBox(px,.74,pz,.12,1.48,.12,'metal_dark',0x635e58,{noCol:true,noNav:true});
        const lamp=new THREE.BoxGeometry(.2,.2,.2);lamp.translate(px,1.53,pz);
        B.addStatic(lamp,mat(null,col,{basic:true}));
      }
      if(B.cell.quaySide!=null && (longX?DV[B.cell.quaySide][1]:DV[B.cell.quaySide][0])===k)
        B.floorPatches.push({x,z,w:longX?DOOR_W:.42,d:longX?.42:DOOR_W,tex:'hazard',y:.025});
    }
    const cargoDeck=B.chance(.5);
    // трюмные люки — по продольной оси, в стороне от поперечных проходов
    for (const t of [-0.45, 0.45]) { const [hx, hz] = P(snap(t * L), 0); const [hw, hd] = longX ? [4.4, 3.4] : [3.4, 4.4]; if (fits(B, null, hx, hz, hw, hd, { h: 0.8 })) { B.solidBox(hx, 0.4, hz, hw, 0.8, hd, 'metal_dark', 0x6a6a5a); B.solidBox(hx, 0.82, hz, hw - 0.2, 0.05, hd - 0.2, 'metal', 0x8a3a2a, { noNav: true, noCol: true }); (B.wallRects ||= []).push({ x0: hx - hw / 2, x1: hx + hw / 2, z0: hz - hd / 2, z1: hz + hd / 2 }); } }
    // контейнеры принайтовлены у бортов, вдоль корпуса
    for(const k of [-1,1])for(const end of [-1,1]){
      const [x,z]=P(end*snap(L*.56),k*4.5);
      if (cargoDeck || k===end) {
        const rot=longX?90:0;
        if(fits(B,null,x,z,longX?6.2:2.5,longX?2.5:6.2)) stack(B,x,z,rot,cargoDeck?2:1);
      } else {
        if(fits(B,null,x,z,3,3)) cargo(B,x,z,longX?0:90);
        const [fx,fz]=P(end*4.5,k*4.5);
        B.put('forklift',fx,fz,longX?HP:0);
      }
    }
    // кнехты парами и бухты троса — у бортов с шагом 6 м
    for (const k of [-1, 1]) for (let u = -L + 2; u < L - 1.5; u += 6) { const [x, z] = P(snap(u), k * (Wd - 0.6)); if (fits(B, null, x, z, 1.1, 0.5)) { B.put('bollard', x - (longX ? 0.3 : 0), z - (longX ? 0 : 0.3), 0, { force: true }); B.put('bollard', x + (longX ? 0.3 : 0), z + (longX ? 0 : 0.3), 0, { force: true }); } }
    // лебёдки у концов люков
    for (const t of [-0.75, 0.75]) { const [x, z] = P(snap(t * L), 0); if (fits(B, null, x, z, 1.1, 1.1)) B.put('spool', x, z, longX ? HP : 0, { force: true }); }
    // мачта с огнём
    { const [mx, mz] = P(0, snap(-Wd * 0.45)); if (fits(B, null, mx, mz, 0.6, 0.6)) { B.solidBox(mx, 4.5, mz, 0.4, 9, 0.4, 'metal', 0xd8d8d0); B.solidBox(mx, 8.3, mz, longX ? 0.12 : 1.6, 0.12, longX ? 1.6 : 0.12, 'metal', 0xd8d8d0, { noNav: true, noCol: true }); B.light(mx, mz, { y: 8.6, col: 0xffe0a0, i: 1.8, d: 16, fixture: false, flicker: 0 }); } }
    // шлюпка на шлюпбалках за бортом
    const side = [0, 1, 2, 3].find((q) => !B.doors[q] && (longX ? q % 2 === 0 : q % 2 === 1));
    if (side !== undefined) { const d = DV[side], al = side % 2 === 0, bx = d[0] * (B.hw + 0.9) * (al ? 0 : 1), bz = d[1] * (B.hd + 0.9) * (al ? 1 : 0); B.solidBox(bx, 1.4, bz, al ? 5 : 1.6, 0.9, al ? 1.6 : 5, 'metal', 0xe86a20, { noNav: true, noCol: true }); for (const kk of [-1.8, 1.8]) B.solidBox(bx - d[0] * 0.9 + (al ? kk : 0), 1.6, bz - d[1] * 0.9 + (al ? 0 : kk), 0.12, 2.2, 0.12, 'metal', 0xd8d8d0, { noNav: true, noCol: true }); }
    // надстройка на палубе, если рубки по соседству нет
    if (!nb.some((n) => n && n.lay === 'bridge')) {
      const back = [0, 1, 2, 3].find((q) => !B.doors[q] && (longX ? q % 2 === 1 : q % 2 === 0));
      if (back !== undefined) { const d = DV[back], al = back % 2 === 0, ww = al ? 7 : 4.4, wd = al ? 4.4 : 7; const sx = d[0] * (B.hw - wd / 2 - 0.4) * (al ? 0 : 1), sz = d[1] * (B.hd - wd / 2 - 0.4) * (al ? 1 : 0);
        if (fits(B, null, sx, sz, ww, wd, { h: 6.6 })) { B.solidBox(sx, 3.3, sz, ww, 6.6, wd, 'white', 0xe8e8e0); B.solidBox(sx, 7.4, sz, 1.6, 1.8, 1.6, 'metal', 0xa83020, { noNav: true, noCol: true });
          for (const [fx, fz, ry, Ln] of [[0, -wd / 2, PI, ww], [0, wd / 2, 0, ww], [ww / 2, 0, HP, wd], [-ww / 2, 0, -HP, wd]]) for (const y of [2.2, 5]) { const n = Math.floor(Ln / 1.5); for (let k = 0; k < n; k++) { const t = -Ln / 2 + (k + 0.5) * Ln / n; const g = new THREE.PlaneGeometry(y > 4 ? 1.2 : 0.55, y > 4 ? 0.8 : 0.55); g.rotateY(ry); g.translate(sx + fx * 1.003 + (fz ? t : 0), y, sz + fz * 1.003 + (fx ? t : 0)); B.addStatic(g, mat(null, B.chance(0.2) ? 0xd8c070 : 0x22323c, { basic: true })); } } } }
    }
    // трап к причалу за дверью
    for (let q = 0; q < 4; q++) if (B.doors[q] && nb[q] && nb[q].lay === 'quay') { const d = DV[q], al = q % 2 === 0, bx = d[0] * (B.hw + 3), bz = d[1] * (B.hd + 3); B.solidBox(bx + d[0] * 6, -0.4, bz + d[1] * 6, al ? 40 : 12, 0.8, al ? 12 : 40, 'concrete', 0xa0a0a0, { noNav: true, noCol: true }); const g = new THREE.BoxGeometry(al ? DOOR_W : 6.5, 0.08, al ? 6.5 : DOOR_W); g.translate(bx, 0, bz); B.addStatic(g, mat('wood', 0xa08060)); }
    guards(B, 3); clutter(B, 'site', 4);
  });
  // ------------------------------------------------------------ рубка: окна в туман, пульт с экранами и радаром, штурвал, телеграф, штурманский стол
  add('port', 'plan', function bridge(B) {
    B.indoor = true; B.H = 3; B.wallTex = 'white'; B.ceilTex = 'metal'; B.floorTex = 'linoleum';
    lanes(B);
    for (let q = 0; q < 4; q++) {
      if (B.doors[q]) continue;
      const d = DV[q], al = q % 2 === 0, Ln = al ? B.w : B.d, ry = [0, -HP, PI, HP][q];
      const g = new THREE.PlaneGeometry(Ln - 1, 1.15); g.rotateY(ry); g.translate(d[0] * (B.hw - 0.03) * (al ? 0 : 1), 1.85, d[1] * (B.hd - 0.03) * (al ? 1 : 0)); B.addStatic(g, mat(null, 0xb8c4cc, { basic: true }));
      for (let t = -Ln / 2 + 0.5; t <= Ln / 2 - 0.5; t += 1.4) B.solidBox(al ? t : d[0] * (B.hw - 0.06), 1.85, al ? d[1] * (B.hd - 0.06) : t, al ? 0.08 : 0.06, 1.2, al ? 0.06 : 0.08, 'metal', 0x3a3a3a, { noNav: true, noCol: true });
    }
    lanes(B,3);
    const front = freeSides(B)[0] ?? 0, half = front % 2 ? B.hw : B.hd;
    const F = frame(B, DV[front][0] * half, DV[front][1] * half, rotFacingIn(front));
    F.box(0, 0.5, 0.45, Math.min(6, (front % 2 ? B.d : B.w) - 2), 1, 0.8, 'metal_dark', 0x5a5e62);
    for (const u of [-2, -0.7, 0.7, 2]) { const g = new THREE.PlaneGeometry(0.9, 0.5); g.rotateX(-0.6); g.translate(u, 1.12, 0.62); F.geo(g, mat(null, u > 1 ? 0x30e070 : u < -1 ? 0x30c0ff : 0x60f0a0, { basic: true })); }
    { const g = new THREE.CircleGeometry(0.35, 16); g.rotateX(-HP); g.translate(-2.6, 1.03, 0.7); F.geo(g, mat(null, 0x20a050, { basic: true })); }
    { F.box(0, 0.5, 1.7, 0.3, 1, 0.3, 'wood_dark'); const wg = new THREE.TorusGeometry(0.42, 0.05, 6, 16); wg.translate(0, 1.15, 1.7); F.geo(wg, mat('wood', 0x8a5a32)); for (let i = 0; i < 8; i++) { const sp = new THREE.BoxGeometry(0.04, 1.1, 0.04); sp.rotateZ(i * PI / 4); sp.translate(0, 1.15, 1.7); F.geo(sp, mat('wood', 0x8a5a32)); } }
    F.box(1.6, 0.55, 1.6, 0.35, 1.1, 0.35, 'metal', 0xc8a030); F.box(1.6, 1.2, 1.6, 0.5, 0.35, 0.2, 'metal', 0xe8e0c0, { noNav: true, noCol: true });
    const R = { x0: -B.hw + 0.05, x1: B.hw - 0.05, z0: -B.hd + 0.05, z1: B.hd - 0.05 };
    furnish(B, R, [{ id: 'map_table', island: true, clear: 1.0 }, { id: 'locker', walls: SIDE.filter((_, q) => q !== front && !B.doors[q]) }, { id: 'office_chair', island: true, clear: 0.3 }]);
    F.put('radio', 2.6, 0.45, 0, { y: 1.0 });
    B.light(0, 0, { col: 0xe8f0ff, i: 1.3, d: 8 }); F.light(0, 1, { y: 2.6, col: 0xff3030, i: 0.6, d: 5, flicker: 1 });
    clutter(B, 'office', 4); guards(B, 1);
  });
  // ------------------------------------------------------------ портовый склад: стеллажные ряды с проходами для погрузчика, конторка, ворота, погрузчик
  add('port', 'plan', function warehouse(B) {
    B.indoor = true; B.H = 6; B.ceilTex = 'corrugated'; B.wallTex = 'corrugated'; B.floorTex = 'concrete';
    lanes(B, 3);
    const R = { x0: -B.hw + 0.05, x1: B.hw - 0.05, z0: -B.hd + 0.05, z1: B.hd - 0.05 };
    // конторка в углу: стеклянная выгородка, стол, кресло, картотека
    { const cx = (B.chance(0.5) ? 1 : -1), cz = (B.chance(0.5) ? 1 : -1);
      const x0 = cx > 0 ? B.hw - 3.4 : -B.hw, x1 = cx > 0 ? B.hw : -B.hw + 3.4, z0 = cz > 0 ? B.hd - 3.4 : -B.hd, z1 = cz > 0 ? B.hd : -B.hd + 3.4;
      const ox = cx > 0 ? x0 : x1, oz = cz > 0 ? z0 : z1;
      if (fits(B, null, (x0 + x1) / 2, (z0 + z1) / 2, 3.4, 3.4, { h: 2 })) {
        cutWall(B, 'x', oz, x0, x1, [(x0 + x1) / 2], { h: 2.4, tex: 'metal', dw: 1.0 });
        cutWall(B, 'z', ox, z0, z1, [], { h: 2.4, tex: 'metal' });
        const inner = { x0: x0 + (cx > 0 ? 0.1 : 0), x1: x1 - (cx > 0 ? 0 : 0.1), z0: z0 + (cz > 0 ? 0.1 : 0), z1: z1 - (cz > 0 ? 0 : 0.1) };
        const desk = furnish(B, inner, [{ id: 'desk', walls: [cz > 0 ? 'S' : 'N', cx > 0 ? 'E' : 'W'] }, { id: 'filing', walls: [cx > 0 ? 'E' : 'W', cz > 0 ? 'S' : 'N'] }, { id: 'office_chair', island: true, clear: 0.1 }])[0];
        if (desk) B.on('lamp_table', desk, 0.5, 0);
        B.light((x0 + x1) / 2, (z0 + z1) / 2, { y: 2.3, col: 0xfff0d0, i: 1.1, d: 5, fixture: false });
      } }
    // стеллажи: пары спиной к спине, ряды через 3,6 м
    const alongX = B.w >= B.d;
    for (let off = -(alongX ? B.hd : B.hw) + 2.4; off < (alongX ? B.hd : B.hw) - 2.4; off += 3.6) {
      for (let t = -(alongX ? B.hw : B.hd) + 2; t < (alongX ? B.hw : B.hd) - 2; t += 1.85) {
        for (const k of [-0.27, 0.27]) {
          const [x, z] = alongX ? [snap(t, 0.25), off + k] : [off + k, snap(t, 0.25)];
          if (fits(B, R, x, z, alongX ? 1.8 : 0.5, alongX ? 0.5 : 1.8, { h: 2, pad: 0.02 })) {
            const sh = B.put('shelf_metal', x, z, (alongX ? 0 : HP) + (k > 0 ? 0 : PI), { force: true, pf: true });
            if (sh && B.chance(0.5)) B.on(B.pick(['box', 'box_open', 'crate_small']), sh, 0, 0);
          }
        }
      }
    }
    // разметка проходов, ворота-рольставни на глухой стене, погрузчик, поддоны
    for (const s of freeSides(B).slice(0, 1)) { const half = s % 2 ? B.hw : B.hd, L = s % 2 ? B.d : B.w, F = frame(B, DV[s][0] * (half - 0.05), DV[s][1] * (half - 0.05), rotFacingIn(s)); for (const u of [-L / 4, L / 4]) { F.box(snap(u), 1.7, 0.03, 3.2, 3.4, 0.06, 'corrugated', 0x8a8a7a, { noNav: true, noCol: true }); F.box(snap(u), 3.5, 0.05, 3.4, 0.2, 0.08, 'hazard', 0xffffff, { noNav: true, noCol: true }); F.label('ВОРОТА ' + B.Ri(1, 9), snap(u), 3.9, 0.08, 0, { w: 128, h: 24, size: 13, pw: 1.3, ph: 0.26, bg: '#2a2a2a', fg: '#ffd060' }); } }
    { const p = place(B, 1.4, 2.8, { pad: 0.4 }); if (p) B.put('forklift', p.x, p.z, p.rot * PI / 180, { force: true }); }
    for (let i = 0; i < 3; i++) { const p = place(B, 2.6, 1.4, { pad: 0.4, wall: true }); if (p) cargo(B, p.x, p.z, p.rot); }
    B.lampGrid(6, { fixture: 'hanging_bulb', col: 0xffd8a0, dark: 0.3, i: 2, d: 12 });
    clutter(B, 'shop', 6); guards(B, 2);
  });
  // ------------------------------------------------------------ рыбный рынок у воды: ряды столов со рыбой, ящики со льдом, лодки на козлах, сети
  add('port', 'plan', function fishmarket(B) {
    B.floorTex = 'concrete';
    lanes(B, 3);
    const zAx = B.d >= B.w, long = zAx ? B.hd : B.hw, P = (u, v) => (zAx ? [v, u] : [u, v]);
    for (const k of [-1, 1]) for (let t = -long + 2.4; t < long - 2.4; t += 2.4) {
      const [x, z] = P(snap(t, 0.25), k * 3.0);
      if (!fits(B, null, x, z, zAx ? 0.9 : 1.7, zAx ? 1.7 : 0.9, { h: 1 })) continue;
      const T = B.put('steel_table', x, z, zAx ? HP : 0, { force: true, pf: true });
      if (T) { B.on('fish_crate', T, -0.4, 0); B.on('fish_crate', T, 0.4, 0); }
      const [bx, bz] = P(snap(t, 0.25), k * 3.95); if (fits(B, null, bx, bz, 0.5, 0.5)) B.put('crate_small', bx, bz, 0, { force: true });
    }
    // лодки на козлах вдоль стены
    for (let i = 0; i < 2; i++) { const p = place(B, 5.4, 2.0, { wall: true, pad: 0.4 }); if (!p) continue; const F = frame(B, p.x, p.z, p.rot); for (const u of [-1.6, 1.6]) F.box(u, 0.4, 0, 0.12, 0.8, 1.4, 'wood_dark'); F.box(0, 1.05, 0, 5, 0.5, 1.6, 'wood', 0x5a7a9a, { noNav: true }); F.box(0, 1.3, 0, 4.4, 0.06, 1.2, 'wood', 0x8a6a4a, { noNav: true, noCol: true }); }
    // сети на стене, бочки, ларёк «РЫБА»
    for (const s of freeSides(B).slice(0, 1)) { const half = s % 2 ? B.hw : B.hd, F = frame(B, DV[s][0] * (half - 0.05), DV[s][1] * (half - 0.05), rotFacingIn(s)); const g = new THREE.PlaneGeometry(4, 1.6); g.translate(0, 1.6, 0.06); F.geo(g, mat('fabric', 0x5a6a5a, { side: 'double' })); }
    { const p = place(B, 2.6, 2.1, { wall: true, face: true, pad: 0.4 }); if (p) { B.put('kiosk', p.x, p.z, p.rot * PI / 180, { force: true }); B.light(p.x, p.z, { y: 2.8, col: 0xffe0b0, i: 1.0, d: 6, fixture: false }); } }
    for (let i = 0; i < 2; i++) { const p = place(B, 1.3, 0.7, { pad: 0.4, wall: true }); if (p) { const F = frame(B, p.x, p.z, p.rot); F.put('barrel', -0.32, 0, 0); F.put('barrel', 0.32, 0, 0); } }
    for (let i = 0; i < 2; i++) { const p = place(B, 0.5, 0.5, { pad: 1.5, center: true }); if (p) { B.put('lamp_post', p.x, p.z, 0, { force: true }); B.light(p.x, p.z, { y: 4.3, col: 0xffe0b0, i: 1.2, d: 9, fixture: false }); } }
    clutter(B, 'street', 6); guards(B, 3);
  });
  // ------------------------------------------------------------ лавка в контейнере на задворках терминала
  add('port', 'plan', function containerShop(B) {
    B.floorTex = 'asphalt';
    lanes(B, 3);
    vendorContainer(B, B.type === 'wshop' ? 'wshop' : 'shop', neon && neon());
    for (const s of freeSides(B).slice(1)) { const half = s % 2 ? B.hw : B.hd, L = s % 2 ? B.d : B.w; const F = frame(B, DV[s][0] * (half - 3.4), DV[s][1] * (half - 3.4), rotFacingIn(s)); containerRow(B, F.x, F.z, F.rot, Math.floor((L - 2) / 2.6), 2); }
    for (let i = 0; i < 2; i++) { const p = place(B, 2.6, 1.4, { pad: 0.5 }); if (p) cargo(B, p.x, p.z, p.rot); }
    { const p = place(B, 1.4, 2.8, { pad: 0.4 }); if (p) B.put('forklift', p.x, p.z, p.rot * PI / 180, { force: true }); }
    for (let i = 0; i < 2; i++) { const p = place(B, 0.5, 0.5, { pad: 1.5 }); if (p) { B.put('lamp_post', p.x, p.z, 0, { force: true }); B.light(p.x, p.z, { y: 4.3, col: 0xffe0b0, i: 1.2, d: 9, fixture: false }); } }
    clutter(B, 'street', 4);
  });
}
