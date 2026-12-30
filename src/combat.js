// Бой: хитскан, снаряды, взрывы, урон по врагам/игроку/реквизиту, разрушение и обломки.
import * as THREE from 'three';
import { W, emit } from './state.js';
import { setTarget } from './range.js';
import { PROJ } from './weapons.js';
import { MATS, PROPS, buildProp } from './props.js';
import { GROUPS } from './physics.js';
import { mat } from './ps1.js';
import { audio } from './audio.js';
import { rand, pick, clamp } from './util.js';
import { later as __later, cancel as __cancel } from './state.js';
import { chickenSprite } from './reloadanim.js';
import { ASSETS, grenadeMesh } from './assets.js';
import { updateGrenInd, hideGrenInd } from './grenind.js';
const setTimeout = (fn, ms = 0) => __later(ms / 1000, fn);
const clearTimeout = (h) => __cancel(h);

const V = new THREE.Vector3(), V2 = new THREE.Vector3();
// настоящая Санко (на ход врага W.player подменяется спутницей — companions.js)
export const hero = () => W.heroRef || W.player;
// по кому бьёт команда: Санко ('player') и спутница ('ally') — по врагам; враги и мир — по Санко и спутницам в комнате
function foes(team) {
  if(W.run?.hub)return [];
  if (team === 'player' || team === 'ally') return W.enemies;
  const h = hero(), L = h && !h.dead ? [h] : [];
  for (const a of W.allies || []) if (!a.dead && a.ch) L.push(a);
  return L;
}

// ---------------------------------------------------------------- попадание лучом
// цели-персонажи: сфера головы + капсула тела (у каждого .hit(): {head, body:[a,b,r]})
function rayCharacters(o, d, maxT, team, skip=false) {
  let best = null;
  for (const e of foes(team)) {
    if (e.dead || e.untargetable || (skip&&e.takano&&!e.takano.exposed)) continue;
    const hb = e.hitbox(); if (!hb) continue;
    // голова
    if (hb.head) { const t = raySphere(o, d, hb.head, hb.headR); if (t !== null && t < maxT && (!best || t < best.t)) best = { t, e, head: true }; }
    for (const cap of hb.caps) { const t = rayCapsule(o, d, cap[0], cap[1], cap[2]); if (t !== null && t < maxT && (!best || t < best.t)) best = { t, e, head: false }; }
  }
  if(best?.e.takano&&!best.e.takano.exposed){
    best.e.takano.dodge(d);
    return rayCharacters(o,d,maxT,team,true);
  }
  return best;
}
function raySphere(o, d, c, r) {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - r * r;
  const h = b * b - cc; if (h < 0) return null; const t = -b - Math.sqrt(h); return t > 0 ? t : null;
}
function rayCapsule(o, d, a, b, r) {
  // приближение: несколько сфер вдоль отрезка
  let best = null; const n = 4;
  for (let i = 0; i <= n; i++) { V2.lerpVectors(a, b, i / n); const t = raySphere(o, d, V2, r); if (t !== null && (best === null || t < best)) best = t; }
  return best;
}

// ---------------------------------------------------------------- урон реквизиту
export function damageProp(pr, dmg, dir, point, o = {}) {
  if (!pr || !pr.alive) return;
  if (pr.fabricator) return pr.fabricator.damage(dmg, { dir, point });
  const d = pr.def;
  if(W.run?.hub){
    if(!pr.rangeTarget || dmg<=0)return;
    const c=pr.obj.getWorldPosition(new THREE.Vector3());
    if(!pr.rec)c.y+=d.h*pr.s*.5;
    setTarget(pr,false);
    const m=MATS[d.mat];
    if (d.mat === 'metal') audio.cue('metalHit', 'metal', {pos:c,vol:.65});
    else audio.syn(m.snd,{pos:c,vol:.65});
    if (!o.blast) audio.impactBass(c, dmg, false, d.mat);
    W.fx?.chips(c,dir?.clone().negate(),m.chips,10);
    return;
  }
  // толчок
  if (pr.rec && dir) { const b = pr.rec.body; b.wakeUp(); const k = Math.min(6, dmg * 0.05 + (o.push || 0)) * (d.small ? 0.25 : 1); b.applyImpulseAtPoint({ x: dir.x * k, y: dir.y * k + k * 0.2, z: dir.z * k }, point || b.translation(), true); }
  if (!o.blast && (point || d.hp)) audio.impactBass(point || pr.obj.getWorldPosition(V), dmg, false, d.mat);
  if (d.mat === 'metal' && dmg > 0 && !o.blast && (!d.hp || pr.nobreak || pr.hp > dmg))
    audio.cue('metalHit', 'metal', { pos: point || pr.obj.getWorldPosition(V), vol: .7 });
  emit('propDamaged', pr, dir);
  if (!d.hp) return;
  if (!pr.nobreak) pr.hp -= dmg;
  const M = MATS[d.mat] || MATS.wood;
  if (point && W.fx) { W.fx.chips(point, dir ? dir.clone().negate() : null, M.chips, 3); if (M.sparks) W.fx.sparks(point, 3); }
  if (pr.hp <= 0) destroyProp(pr, dir, point, o);
}
export function destroyProp(pr, dir, point, o = {}) {
  if (W.run?.hub || !pr.alive || pr.nobreak || (pr.fabricator && !pr.fabricator.dead)) return;
  pr.alive = false;
  const d = pr.def, M = MATS[d.mat] || MATS.wood;
  const pos = pr.obj.getWorldPosition(new THREE.Vector3());
  const bb = new THREE.Box3().setFromObject(pr.obj); const size = bb.getSize(new THREE.Vector3()); const c = bb.getCenter(new THREE.Vector3());
  pr.obj.parent && pr.obj.parent.remove(pr.obj);
  if (pr.rec) W.phys.removeRec(pr.rec);
  if (pr.fixed) W.phys.removeBody(pr.fixed.body, pr.fixed.collider);
  if (pr.room && pr.room.cell) pr.room.cell.state.destroyed.add(pr.key);
  // свет предмета гаснет
  if (pr.room) for (const L of pr.room.lights) if (L.prop === pr) { L.dead = true; }
  if (pr.emitter) pr.emitter.stop(0.1);
  const sound = { pos: c, vol: clamp(0.5 + size.x * size.y * size.z, 0.5, 1.4) };
  if (d.mat === 'metal') audio.cue('metalHit', 'metal', sound);
  else audio.syn(M.snd, sound);
  // то, что стояло сверху (вещь на столе, ящик на ящике), не висит в воздухе со своей коллизией: падает или ломается
  if (pr.room) for (const q of pr.room.props) if (q !== pr && q.alive && restsOn(q, pr)) dropProp(q);
  // обломки
  spawnDebris(c, size, M, dir, d.mat, pr);
  if (W.fx) { W.fx.dust(c, 6 + Math.round(size.length() * 6), M.chips); if (M.sparks) W.fx.sparks(c, 14); if (d.mat === 'glass' || d.mat === 'electro') W.fx.emit(c.x, c.y, c.z, 20, { col: 0xd8f0ff, speed: 3.5, life: 0.7, size: 0.04, grav: 14, bounce: 0.3 }); }
  // высыпается содержимое (книги, коробки, банки)
  if (d.spill) { const n = Math.round(rand(3, 7)); for (let i = 0; i < n; i++) { const sp = spawnLoose(d.spill, c.x + rand(-size.x / 2, size.x / 2), c.y + rand(0, size.y / 2), c.z + rand(-size.z / 2, size.z / 2)); if (sp && dir) sp.rec.body.applyImpulse({ x: dir.x * 0.5 + rand(-.3, .3), y: rand(0, .5), z: dir.z * 0.5 + rand(-.3, .3) }, true); } }
  if (d.loot && Math.random() < d.loot) emit('lootFromProp', c, d.lootKind || 'any');
  if (d.boom) {
    const room = W.room;
    setTimeout(() => { if (room === W.room) explode(c, d.boom.r, d.boom.dmg, 'world', { burn: d.boom.burn }); }, 60 + Math.random() * 120);
  }
  W.shake = Math.max(W.shake, Math.min(0.25, size.length() * 0.05));
  emit('propDestroyed', pr, dir);
}
// стоит ли q на p: низ q на уровне верха p и центр над его площадью
function restsOn(q, p) {
  const top = (p.y || 0) + (p.def.top ?? p.def.h) * (p.s || 1);
  if (Math.abs((q.y || 0) - top) > 0.15 || (q.y || 0) < 0.05) return false;
  const c = Math.cos(p.rot), s = Math.sin(p.rot), dx = q.x - p.x, dz = q.z - p.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.abs(lx) <= p.def.w / 2 * (p.s || 1) + 0.05 && Math.abs(lz) <= p.def.d / 2 * (p.s || 1) + 0.05;
}
// опора пропала: лёгкое ломается, остальное становится физическим и падает
function dropProp(q) {
  const d = q.def;
  if (q.rec) { q.rec.body.wakeUp(); return; }
  if (!q.fixed || !q.obj || !W.room) return;
  if (d.hp && d.hp <= 40) { destroyProp(q, null, null); return; }
  W.phys.removeBody(q.fixed.body, q.fixed.collider); q.fixed = null;
  const s = q.s || 1, hh = d.h / 2 * s, holder = new THREE.Group(); holder.position.set(q.x, (q.y || 0) + hh, q.z); holder.rotation.y = q.rot;
  const o = q.obj; o.parent && o.parent.remove(o); o.position.set(0, -hh, 0); o.rotation.set(0, 0, 0); holder.add(o); W.room.group.add(holder); q.obj = holder;
  q.rec = W.phys.dynamic(holder, { type: 'box', hx: Math.max(.03, d.w / 2 * s), hy: Math.max(.03, hh), hz: Math.max(.03, d.d / 2 * s) }, { density: 300, owner: q });
}
// россыпь — физические мелочи после разрушения
export function spawnLoose(id, x, y, z) {
  const d = PROPS[id]; if (!d || !W.room) return null;
  const o = buildProp(id); if (!o) return null;
  const hh = d.h / 2; const holder = new THREE.Group(); holder.position.set(x, y + hh, z); holder.rotation.y = Math.random() * 6; o.position.set(0, -hh, 0); holder.add(o);
  W.room.group.add(holder);
  const pr = { key: 'loose' + Math.random(), id, def: d, alive: true, hp: d.hp || 5, room: W.room, obj: holder, x, z };
  pr.rec = W.phys.dynamic(holder, { type: 'box', hx: Math.max(.03, d.w / 2), hy: Math.max(.03, hh), hz: Math.max(.03, d.d / 2) }, { density: 300, owner: pr, events: true, forceThreshold: 30 });
  W.room.props.push(pr); W.props.push(pr);
  return pr;
}
const debrisGeo = new THREE.BoxGeometry(1, 1, 1);
export function spawnDebris(c, size, M, dir, matKey, pr) {
  const vol = size.x * size.y * size.z;
  const n = clamp(Math.round(4 + vol * 10), 4, 14);
  const m = mat(matKey === 'glass' ? 'glass' : matKey === 'wood' ? 'wood' : matKey === 'metal' || matKey === 'electro' ? 'metal_dark' : matKey === 'concrete' ? 'concrete' : 'noise', M.col);
  const live = W.phys.bodies.filter((b) => b.debris).length;
  for (let i = 0; i < n; i++) {
    if (live + i > 160) break;
    const s = Math.max(0.05, Math.min(0.45, Math.cbrt(vol / n) * rand(0.5, 1.1)));
    const sx = s * rand(0.6, 1.6), sy = s * rand(0.3, 1), sz = s * rand(0.6, 1.4);
    const mesh = new THREE.Mesh(debrisGeo, m); mesh.scale.set(sx, sy, sz);
    mesh.position.set(c.x + rand(-size.x, size.x) * 0.35, c.y + rand(-size.y, size.y) * 0.35, c.z + rand(-size.z, size.z) * 0.35);
    mesh.rotation.set(rand(0, 6), rand(0, 6), rand(0, 6));
    W.room.group.add(mesh);
    const rec = W.phys.dynamic(mesh, { type: 'box', hx: sx / 2, hy: sy / 2, hz: sz / 2 }, { density: 300, groups: GROUPS.debris, life: rand(7, 12), rest: 0.25 });
    rec.debris = true; rec.baseScale = 1;
    // масштаб лежит на меше, а угасание в physics.step трогает scale — запоминаем
    rec.mesh.userData.s = [sx, sy, sz];
    rec.onExpire = null;
    const k = rand(1, 3) * Math.max(0.3, Math.cbrt(sx * sy * sz) * 4);
    const dx = (dir ? dir.x * 2 : 0) + rand(-1.5, 1.5), dz = (dir ? dir.z * 2 : 0) + rand(-1.5, 1.5);
    rec.body.applyImpulse({ x: dx * k * rec.body.mass() * 0.6, y: rand(1, 3) * rec.body.mass() * 0.8, z: dz * k * rec.body.mass() * 0.6 }, true);
    rec.body.applyTorqueImpulse({ x: rand(-1, 1) * 0.02, y: rand(-1, 1) * 0.02, z: rand(-1, 1) * 0.02 }, true);
  }
}

// ---------------------------------------------------------------- хитскан
// o: {team, dmg, range, pierce, bounce, crit, critMult, beam, col, source, push, headMul}
export function hitscan(origin, dir, o) {
  let left = (o.pierce || 0) + 1, bounces = o.bounce || 0, dist = o.range || 60;
  let from = origin.clone(), d = dir.clone().normalize();
  let hitAny = false;
  for (let seg = 0, limit = 6 + bounces; seg < limit && dist > 0 && left > 0; seg++) {
    if (!W.run?.hub && o.team === 'player') emit('shotRay', from, d);
    const wh = W.phys.rayFine(from, d, dist, GROUPS.rayWorld);
    const wt = wh ? wh.toi : dist;
    // персонажи до стены
    let ch = rayCharacters(from, d, wt, o.team);
    const skip = new Set();
    while (ch && left > 0) {
      const p = from.clone().addScaledVector(d, ch.t);
      applyHit(ch.e, o, p, d, ch.head);
      hitAny = true;
      left--; skip.add(ch.e);
      if (left <= 0) { tracerTo(from, p, o); return true; }
      // следующий за ним
      let nb = null;
      for (const e of foes(o.team)) { if (!e || e.dead || skip.has(e)||e.takano&&!e.takano.exposed) continue; const hb = e.hitbox(); if (!hb) continue; for (const cap of hb.caps) { const t = rayCapsule(from, d, cap[0], cap[1], cap[2]); if (t !== null && t > ch.t && t < wt && (!nb || t < nb.t)) nb = { t, e, head: false }; } }
      ch = nb;
    }
    const end = from.clone().addScaledVector(d, wt);
    tracerTo(from, end, o);
    if (!wh) break;
    // поверхность
    const pr = wh.owner;
    if(pr?.glass){breakPane(pr,wh.point);break;}
    const matKey = pr && pr.def ? MATS[pr.def.mat]?.hit || 'wood' : (W.room?.surf === 'grass' || W.room?.surf === 'dirt' ? 'concrete' : 'concrete');
    if (pr?.def?.mat !== 'metal') audio.syn('impact', { pos: wh.point, mat: matKey, vol: 0.7 });
    if (W.fx) {
      W.fx.chips(wh.point, wh.normal, pr && pr.def ? (MATS[pr.def.mat]?.chips ?? 0x9a948a) : 0x9a948a, 5);
      W.fx.dust(wh.point, 2, 0x8a847a, wh.normal);
      if (pr && pr.def && MATS[pr.def.mat]?.sparks) W.fx.sparks(wh.point, 6, wh.normal);
      if (!pr || !pr.rec) W.fx.decal(wh.point, wh.normal, o.beam ? 'scorch' : 'hole', o.beam ? 0.3 : 0.1);
    }
    if (pr?.fabricator && skip.has(pr.fabricator)) break;
    if (pr && pr.def) damageProp(pr, o.dmg * (o.propMul ?? 1), d, wh.point, { push: o.push || 1 });
    else {
      audio.impactBass(wh.point, o.dmg, false, matKey);
      if (!W.run?.hub && pr && pr.fragile) emit('fragileHit', pr, o.dmg);
    }
    if(!W.run?.hub) W.phys.pushAt(wh.point, d, (o.push || 1) * 0.4, 0.3);
    if (o.beam && !o.ricochetRail) { left--; from = wh.point.clone().addScaledVector(d, 0.05); dist -= wt; continue; }
    if (bounces > 0) {
      bounces--; d.reflect(wh.normal).normalize(); from = wh.point.clone().addScaledVector(wh.normal, 0.02); dist -= wt;
      audio.syn('rico', { pos: wh.point, vol: 0.5 }); continue;
    }
    break;
  }
  return hitAny;
}
function tracerTo(a, b, o) {
  if (!W.fx) return;
  if (o.beam) W.fx.beam(a, b, o.col ?? 0xaef0ff, 0.3);
  else if (Math.random() < (o.tracerChance ?? 0.7)) W.fx.tracer(a, b, o.col ?? 0xffe0a0, 0.05);
}
function applyHit(e, o, p, d, head) {
  let dmg = o.dmg * (head ? (o.headMul ?? 2) : 1);
  let crit = false;
  if (o.team === 'player') { if (Math.random() < (o.crit || 0)) { dmg *= o.critMult || 2; crit = true; } }
  e.damage(dmg, { dir: d, point: p, head, crit, source: o.source, kind: o.kind || 'bullet', push: o.push });
}

// ---------------------------------------------------------------- снаряды
const projGeo = { ball: new THREE.IcosahedronGeometry(1, 0), bolt: new THREE.CylinderGeometry(0.015, 0.015, 0.5, 4).rotateX(Math.PI / 2), rocket: new THREE.CylinderGeometry(0.06, 0.08, 0.5, 6).rotateX(Math.PI / 2) };
export function spawnProjectile(type, pos, dir, o) {
  if (type === 'fire' && W.room?.office) { W.room.office.water.start(); return null; }
  const P = PROJ[type] || PROJ.shock;
  const sp = (o.speed ?? P.spd) * (o.speedMul || 1);
  const geo = type === 'bolt' ? projGeo.bolt : type === 'rocket' ? projGeo.rocket : projGeo.ball;
  const col = o.col ?? P.col;
  // курица — плоский спрайт из первого SCAPEGOAT, остальное — простые меши
  // граната — модель автора (assets/grenade.glb), кувыркается в полёте
  const m = type === 'chicken' ? chickenSprite(0.42) : type === 'grenade' && ASSETS.grenade ? grenadeMesh() : new THREE.Mesh(geo, mat(null, col, { basic: true, fog: true }));
  if (geo === projGeo.ball && type !== 'chicken' && !m.userData.model) m.scale.setScalar(P.r || 0.1);
  if (type === 'grenade' && m.userData.model) { m.scale.setScalar(2); grenLed(m); }   // автор 2026-12-09: вдвое крупнее, мигает красным
  m.position.copy(pos); W.scene.add(m);
  if (type === 'bolt' || type === 'rocket') m.lookAt(pos.clone().add(dir));
  const pj = { type, P, pos: pos.clone(), vel: dir.clone().normalize().multiplyScalar(sp), mesh: m, life: o.life ?? P.life ?? 3, fuse: P.fuse, bounces: P.bounce || 0, ...o, hit: new Set(), pierceLeft: (o.pierce || 0) + 1 };
  if (P.grav) pj.vel.y += sp * 0.25;
  W.projectiles.push(pj);
  return pj;
}
export function updateProjectiles(dt) {
  const list = W.projectiles;
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.life -= dt;
    if (p.P.grav) p.vel.y -= p.P.grav * dt;
    if (p.homing && p.team === 'enemy' && hero()) { const t = hero().chestPos(); V.subVectors(t, p.pos).normalize().multiplyScalar(p.vel.length()); p.vel.lerp(V, Math.min(1, dt * p.homing)); }
    const step = p.vel.length() * dt; const d = p.vel.clone().normalize();
    // мир
    const wh = W.phys.rayFine(p.pos, d, step + (p.P.r || 0.05), GROUPS.rayWorld);
    // персонажи
    const ch = rayCharacters(p.pos, d, wh ? wh.toi : step + 0.1, p.team);
    let dead = p.life <= 0;
    if (p.type === 'fire') { if (W.fx) W.fx.fire(p.pos, 1); p.mesh.scale.setScalar(0.12 + (1 - p.life / (p.P.life || 0.6)) * 0.4); }
    if (p.type === 'rocket' && W.fx && Math.random() < 0.8) W.fx.smoke(p.pos, 1, 0x6a6a6a);
    if (p.type === 'shock' && W.fx && Math.random() < 0.6) W.fx.emit(p.pos.x, p.pos.y, p.pos.z, 1, { col: 0x9fe8ff, speed: 0.6, life: 0.25, size: 0.05, grav: 0 });
    if (p.type === 'chicken') p.mesh.material.rotation += dt * 10;
    if (p.mesh.userData.model) { const s = p.vel.length(); p.mesh.rotation.x += dt * s * 1.6; p.mesh.rotation.z += dt * s * 0.7; }
    // огонёк гранаты: чем меньше запала, тем чаще; «без мерцания» — горит ровно, без ореола
    if (p.mesh.userData.led) { const L = p.mesh.userData.led, f = p.fuse ?? 2, hz = f < 0.7 ? 10 : f < 1.4 ? 6 : 3.5; p.blink = (p.blink || 0) + dt * hz; const on = W.noFlash || p.blink % 1 < 0.45; L.core.visible = on; L.halo.visible = on && !W.noFlash; }
    if (ch && !p.hit.has(ch.e)) {
      const hp = p.pos.clone().addScaledVector(d, ch.t);
      if (p.P.area > 0 && p.type !== 'fire') { explode(hp, p.P.area * (p.areaMul || 1), p.dmg, p.team, { source: p.source, grenade:p.type==='grenade', chicken: p.type === 'chicken' }); dead = true; }
      else {
        applyHit(ch.e, { ...p, team: p.team, kind: p.type === 'fire' ? 'fire' : p.type === 'shock' ? 'shock' : 'bullet' }, hp, d, ch.head);
        if (p.type === 'fire') ch.e.burn && ch.e.burn(3, p.dmg * 0.3);
        if (p.type === 'shock') audio.syn('zap', { pos: hp, vol: 0.6 });
        p.hit.add(ch.e); p.pierceLeft--; if (p.pierceLeft <= 0) dead = true;
      }
    } else if (wh) {
      if(wh.owner?.glass)breakPane(wh.owner,wh.point);
      if (p.P.area > 0 && !(p.type === 'grenade' && p.bounces > 0) && !(p.type === 'chicken' && p.bounces > 0)) {
        explode(wh.point.clone().addScaledVector(wh.normal, 0.1), p.P.area * (p.areaMul || 1), p.dmg, p.team, { source: p.source, grenade:p.type==='grenade', chicken: p.type === 'chicken', burn: p.type === 'fire' });
        dead = true;
      } else if (p.bounces > 0) {
        p.bounces--; p.vel.reflect(wh.normal).multiplyScalar(0.55); p.pos.copy(wh.point).addScaledVector(wh.normal, 0.05);
        audio.syn(p.type === 'chicken' ? 'thud' : 'metal', { pos: wh.point, vol: 0.4, pitch: 1.6 });
        if (p.type === 'chicken') audio.play(['chick0', 'chick1', 'chick2'], { pos: wh.point, vol: 0.6 });
      } else {
        if (wh.owner && wh.owner.def) damageProp(wh.owner, p.dmg, d, wh.point, { push: 1 });
        else audio.impactBass(wh.point, p.dmg);
        if (p.type === 'shock') { audio.syn('zap', { pos: wh.point, vol: 0.5 }); W.fx && W.fx.sparks(wh.point, 8, wh.normal, 0x9fe8ff); }
        else if (wh.owner?.glass) { /* Осколки уже созданы. */ }
        else if (p.type === 'bolt') { if (wh.owner?.def?.mat !== 'metal') audio.syn('impact', { pos: wh.point, mat: 'wood' }); W.fx && W.fx.decal(wh.point, wh.normal, 'hole', 0.06); }
        else if (p.type === 'fire') { W.fx && W.fx.fire(wh.point, 4); }
        else { if (wh.owner?.def?.mat !== 'metal') audio.syn('impact', { pos: wh.point, mat: 'concrete', vol: 0.5 }); W.fx && W.fx.sparks(wh.point, 5, wh.normal); }
        dead = true;
      }
    } else p.pos.addScaledVector(p.vel, dt);
    if (p.fuse !== undefined && p.type === 'grenade') { p.fuse -= dt; if (p.fuse <= 0) { explode(p.pos.clone(), p.P.area * (p.areaMul || 1), p.dmg, p.team, { source: p.source, grenade:p.type==='grenade' }); dead = true; } }
    if (!dead && p.life <= 0 && p.P.area > 0 && p.type !== 'fire') { explode(p.pos.clone(), p.P.area * (p.areaMul || 1), p.dmg, p.team, { source: p.source, grenade:p.type==='grenade', chicken: p.type === 'chicken' }); dead = true; }
    p.mesh.position.copy(p.pos);
    if ((p.type === 'bolt' || p.type === 'rocket') && p.vel.lengthSq() > 0.01) p.mesh.lookAt(p.pos.clone().add(p.vel));
    if (dead) { W.scene.remove(p.mesh); list.splice(i, 1); }
  }
  updateGrenInd(dt);
}
export function clearProjectiles() { for (const p of W.projectiles) W.scene.remove(p.mesh); W.projectiles.length = 0; hideGrenInd(); }
// красный огонёк на гранате (у запала, сверху модели высотой 0,13 до масштаба): ядро и аддитивный ореол, без источника света
const LED = { core: new THREE.IcosahedronGeometry(0.012, 0), halo: new THREE.IcosahedronGeometry(0.024, 1),
  cm: new THREE.MeshBasicMaterial({ color: 0xff2a20 }), hm: new THREE.MeshBasicMaterial({ color: 0xff2010, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }) };
export function grenLed(m, pos, k = 1) {
  const core = new THREE.Mesh(LED.core, LED.cm), halo = new THREE.Mesh(LED.halo, LED.hm);
  const at = pos || new THREE.Vector3(0, 0.066, 0);
  core.scale.setScalar(k); halo.scale.setScalar(k);
  core.position.copy(at); halo.position.copy(at); m.add(core, halo); m.userData.led = { core, halo };
}

// ---------------------------------------------------------------- взрыв
import {breakPane,blastPanes} from './office-glass.js';
export function explode(c, r, dmg, team, o = {}) {
  if(W.room?.panes?.length)blastPanes(c,r);
  if (!o.chicken) W.room?.office?.water.start();
  if (o.chicken) { audio.play('chickhit', { pos: c, vol: 1 }); W.fx && W.fx.emit(c.x, c.y, c.z, 40, { col: 0xf0e8d8, speed: 4, life: 1.6, size: 0.08, grav: 1.5, drag: 3 }); }
  else {
    audio.syn('boom', { pos: c, big: r > 3.5, vol: 1 });
    if (audio.buffers.stand03) audio.impactBass(c, dmg, true);
    else audio.play('explode', { pos: c, vol: 0.8, rate: 0.9 });
  }
  W.fx && (o.chicken ? W.fx.dust(c, 10, 0xf0e8d8) : W.fx.explosion(c, r));
  W.fx && !o.chicken && W.fx.decal(new THREE.Vector3(c.x, 0.02, c.z), new THREE.Vector3(0, 1, 0), 'scorch', r * 0.9);
  if(!W.run?.hub) W.phys.explosion(c, r * 1.6, o.chicken ? 3 : 9);
  // персонажи
  // свои своих не ранят: взрыв спутницы — только врагов, взрыв Санко спутницу не трогает
  const H = hero(), hitList = [...W.enemies];
  if (H) hitList.push(H);
  for (const a of W.allies || []) if (a.ch) hitList.push(a);
  for (const e of W.run?.hub ? [] : hitList) {
    if (!e || e.dead) continue;
    if (e.isNest) continue; // Взрыв учитывается один раз по корпусу.
    const mine = e === H || e.isAlly;
    if (team === 'enemy' && !mine && !o.friendly) continue;
    if ((team === 'player' || team === 'ally') && e.isAlly) continue;
    if (team === 'ally' && e === H) continue;
    const p = e.chestPos(); const dd = p.distanceTo(c);
    if (dd > r + 0.3) continue;
    if (!W.phys.los(c, p, GROUPS.rayStatic)) continue;
    const k = 1 - Math.min(1, dd / (r + 0.3)) * 0.7;
    let dm = dmg * k;
    if (e === H) { if (team === 'player') dm *= (o.selfMul ?? 0.35); if (team === 'world') dm *= 0.6; }
    if (e.isAlly && team === 'world') dm *= 0.6;
    const dir = p.clone().sub(c).normalize();
    e.damage(dm, { dir, point: p, kind: 'blast', source: o.source, push: 8 * k });
    if (o.burn && e.burn && !W.room?.office?.water.left) e.burn(3, dmg * 0.1);
  }
  // реквизит
  for (const pr of [...(W.room?.props || [])]) {
    if (!pr.alive || (!pr.def.hp && !pr.fabricator)) continue;
    const pp = pr.obj.getWorldPosition(V); const dd = Math.hypot(pp.x - c.x, pp.y + pr.def.h / 2 - c.y, pp.z - c.z);
    if (dd < r + Math.max(pr.def.w, pr.def.d) * 0.5) damageProp(pr, dmg * (1 - Math.min(1, dd / (r + 1)) * 0.6) * 1.5, pp.clone().sub(c).normalize(), null, { blast: true });
  }
  if(!W.run?.hub) emit('explosion', c, r, team);
  if(o.grenade&&team==='player')W.room?.breach?.(c,r);
  W.shake = Math.max(W.shake, clamp(0.6 - (H ? H.pos.distanceTo(c) / (r * 6) : 0), 0.15, 0.6));
  if (H && H.pos.distanceTo(c) < r * 2) audio.deafen && audio.deafen(0.6);
}
// столкновения физики: стекло бьётся, бочки взрываются от удара
export function onContactForce(c1, c2, force) {
  if(W.run?.hub)return;
  for (const c of [c1, c2]) {
    const pr = W.phys.colliderOwner.get(c);
    if (!pr || !pr.alive || !pr.def) continue;
    const d = pr.def;
    if (force > 400 && d.mat === 'glass') destroyProp(pr, null, null);
    else if (force > 900 && d.hp && d.hp < 30) damageProp(pr, force / 60, null, null);
    else if (force > 60 && (!pr._sndT || W.time - pr._sndT > 0.25)) {
      pr._sndT = W.time;
      const t = pr.rec && pr.rec.body.translation();
      if (t) audio.syn(d.mat === 'metal' ? 'metal' : d.mat === 'glass' ? 'tink' : d.mat === 'ceramic' ? 'tink' : 'thud', { pos: t, vol: clamp(force / 800, 0.1, 0.6), pitch: d.small ? 2 : 1 });
    }
  }
}
