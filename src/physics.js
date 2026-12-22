// Обёртка над Rapier: мир на комнату, группы столкновений, лучи, взрывы.
import RAPIER from '../vendor/rapier.es.js';
import * as THREE from 'three';

export let R = null;
export const G = { STATIC: 1, PROP: 2, DEBRIS: 4, CHAR: 8, GATE: 16, PLAYER: 32, GUARD: 64 };
const grp = (member, filter) => ((member & 0xffff) << 16) | (filter & 0xffff);
export const GROUPS = {
  static: grp(G.STATIC, 0xffff),
  prop: grp(G.PROP, G.STATIC | G.PROP | G.DEBRIS | G.CHAR | G.PLAYER),
  debris: grp(G.DEBRIS, G.STATIC | G.PROP | G.DEBRIS),
  char: grp(G.CHAR, G.STATIC | G.PROP | G.GATE | G.CHAR | G.PLAYER | G.GUARD),
  player: grp(G.PLAYER, G.STATIC | G.PROP | G.GATE | G.CHAR | G.GUARD),
  gate: grp(G.GATE, G.CHAR | G.PLAYER),
  // бортик по краю настила (эстакада, мост): держит только персонажей — пули и камера проходят
  guard: grp(G.GUARD, G.CHAR | G.PLAYER),
  // фильтры запросов
  rayWorld: grp(0xffff, G.STATIC | G.PROP),
  rayAll: grp(0xffff, G.STATIC | G.PROP | G.DEBRIS),
  rayMove: grp(0xffff, G.STATIC | G.PROP | G.GATE | G.GUARD),
  rayStatic: grp(0xffff, G.STATIC),
  rayCam: grp(0xffff, G.STATIC | G.GATE),
};

export async function initPhysics() { await RAPIER.init(); R = RAPIER; }
// точная проверка по модели: у реквизита — его объект в сцене, у моделей из редактора — их треугольники (owner.fine)
const FRC = new THREE.Raycaster(), FO = new THREE.Vector3(), FD = new THREE.Vector3();
export const FINE_CAM = { cam: null };   // спрайтам в модели лучу нужна камера (game.js ставит W.camera)
const fineOf = (ow) => (!ow ? null : ow.fine ? ow.fine : ow.obj && ow.def ? ow.obj : null);

export class Physics {
  constructor() {
    this.world = new R.World({ x: 0, y: -18, z: 0 });
    this.world.timestep = 1 / 60;
    this.bodies = [];         // {body, mesh, onSleep}
    this.colliderOwner = new Map(); // handle -> owner object
    this.acc = 0;
    this.eventQueue = new R.EventQueue(true);
    this.contactHandlers = new Map();
  }
  free() { this.world.free(); this.eventQueue.free(); }

  staticBox(x, y, z, hx, hy, hz, rotY = 0, owner = null, friction = 0.8) {
    const bd = R.RigidBodyDesc.fixed().setTranslation(x, y, z);
    if (rotY) { const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY); bd.setRotation(q); }
    const body = this.world.createRigidBody(bd);
    const c = this.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setCollisionGroups(GROUPS.static).setFriction(friction), body);
    if (owner) this.colliderOwner.set(c.handle, owner);
    return { body, collider: c };
  }
  // наклонённый неподвижный блок (скаты крыш): поворот по осям Y, затем X и Z
  riverMesh(vertices,indices) {
    this.world.createCollider(R.ColliderDesc.trimesh(vertices,indices,R.TriMeshFlags.FIX_INTERNAL_EDGES).setCollisionGroups(GROUPS.static));
  }
  staticBoxR(x, y, z, hx, hy, hz, ry = 0, rx = 0, rz = 0) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
    const body = this.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y, z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }));
    const c = this.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setCollisionGroups(GROUPS.static).setFriction(0.9), body);
    return { body, collider: c };
  }
  staticCyl(x, y, z, hh, r, owner = null) {
    const body = this.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y, z));
    const c = this.world.createCollider(R.ColliderDesc.cylinder(hh, r).setCollisionGroups(GROUPS.static), body);
    if (owner) this.colliderOwner.set(c.handle, owner);
    return { body, collider: c };
  }
  guardBox(x, y, z, hx, hy, hz) {
    const body = this.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y, z));
    const c = this.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setCollisionGroups(GROUPS.guard), body);
    return { body, collider: c };
  }
  gateBox(x, y, z, hx, hy, hz) {
    const body = this.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y, z));
    const c = this.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setCollisionGroups(GROUPS.gate), body);
    return { body, collider: c };
  }
  // shape: {type:'box', hx,hy,hz} | {type:'cyl', hh, r} | {type:'ball', r}
  dynamic(mesh, shape, opts = {}) {
    const p = mesh.position, q = mesh.quaternion;
    const bd = (opts.fixed ? R.RigidBodyDesc.fixed() : R.RigidBodyDesc.dynamic())
      .setTranslation(p.x, p.y, p.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      .setLinearDamping(opts.ldamp ?? 0.2).setAngularDamping(opts.adamp ?? 0.6).setCcdEnabled(!!opts.ccd);
    if (opts.sleep) bd.setSleeping(true);
    const body = this.world.createRigidBody(bd);
    let cd;
    if (shape.type === 'box') cd = R.ColliderDesc.cuboid(shape.hx, shape.hy, shape.hz);
    else if (shape.type === 'cyl') cd = R.ColliderDesc.cylinder(shape.hh, shape.r);
    else cd = R.ColliderDesc.ball(shape.r);
    if (shape.oy) cd.setTranslation(0, shape.oy, 0);
    cd.setDensity(opts.density ?? 400).setFriction(opts.friction ?? 0.7).setRestitution(opts.rest ?? 0.15)
      .setCollisionGroups(opts.groups ?? GROUPS.prop);
    if (opts.events) cd.setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(opts.forceThreshold ?? 40);
    const collider = this.world.createCollider(cd, body);
    const rec = { body, collider, mesh, owner: opts.owner || null, life: opts.life ?? Infinity, fade: 0 };
    if (opts.owner) this.colliderOwner.set(collider.handle, opts.owner);
    if (!opts.fixed) this.bodies.push(rec);
    return rec;
  }
  removeRec(rec) {
    if (!rec || rec.removed) return;
    rec.removed = true;
    this.colliderOwner.delete(rec.collider.handle);
    this.world.removeRigidBody(rec.body);
    const i = this.bodies.indexOf(rec); if (i >= 0) this.bodies.splice(i, 1);
  }
  removeBody(body, collider) {
    if (collider) this.colliderOwner.delete(collider.handle);
    this.world.removeRigidBody(body);
  }
  step(dt, onContact) {
    this.acc += Math.min(dt, 0.1);
    let n = 0;
    while (this.acc >= this.world.timestep && n < 4) {
      this.world.step(this.eventQueue);
      this.acc -= this.world.timestep; n++;
    }
    if (onContact) this.eventQueue.drainContactForceEvents((e) => onContact(e.collider1(), e.collider2(), e.maxForceMagnitude()));
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const r = this.bodies[i];
      if (!r.mesh) continue;
      const t = r.body.translation(), q = r.body.rotation();
      r.mesh.position.set(t.x, t.y, t.z);
      r.mesh.quaternion.set(q.x, q.y, q.z, q.w);
      if (t.y < -30) { r.life = 0; }
      if (r.life !== Infinity) {
        r.life -= dt;
        if (r.life < 1) { const s = Math.max(0.01, r.life); const u = r.mesh.userData.s; if (u) r.mesh.scale.set(u[0] * s, u[1] * s, u[2] * s); else r.mesh.scale.setScalar(s * (r.baseScale || 1)); }
        if (r.life <= 0) { r.mesh.parent && r.mesh.parent.remove(r.mesh); this.removeRec(r); if (r.onExpire) r.onExpire(); }
      }
    }
  }
  // луч: вернёт {point, normal, toi, collider, owner} или null
  ray(o, d, max, groups = GROUPS.rayWorld, excludeCollider = null, pred = null) {
    const ray = new R.Ray(o, d);
    const hit = this.world.castRayAndGetNormal(ray, max, true, undefined, groups, excludeCollider || undefined, undefined, pred || undefined);
    if (!hit) return null;
    const t = hit.timeOfImpact ?? hit.toi;
    return {
      toi: t, point: new THREE.Vector3(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t),
      normal: new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z), collider: hit.collider,
      owner: this.colliderOwner.get(hit.collider.handle) || null,
    };
  }
  // луч для пуль и взгляда (автор 2026-12-02: «хитбоксы автомобилей всё ещё квадратные — невозможно вести перестрелки на шоссе»):
  // коробка столкновения предмета — только первый отбор. Попал в коробку машины, автобуса, мебели, модели из редактора —
  // проверяем треугольники самой модели; мимо модели (над капотом, под днищем, в окно без стекла) — летит дальше
  rayFine(o, d, max, groups = GROUPS.rayWorld) {
    let skip = null;
    for (let k = 0; k < 6; k++) {
      const h = this.ray(o, d, max, groups, null, skip ? (c) => !skip.has(c.handle) : null);
      if (!h) return null;
      const fine = fineOf(h.owner);
      if (!fine) return h;
      FRC.set(FO.set(o.x, o.y, o.z), FD.set(d.x, d.y, d.z)); FRC.near = Math.max(0, h.toi - 0.08); FRC.far = max; FRC.camera = FINE_CAM.cam;
      fine.updateMatrixWorld(true);
      let m = null; try { m = FRC.intersectObject(fine, true).find((x) => x.face && !(x.object.material && x.object.material.userData && x.object.material.userData.noHit)); } catch (e) { m = null; }
      if (m) {
        const n = m.face.normal.clone().transformDirection(m.object.matrixWorld); if (n.dot(FD) > 0) n.negate();
        return { toi: m.distance, point: m.point.clone(), normal: n, collider: h.collider, owner: h.owner };
      }
      (skip ||= new Set()).add(h.collider.handle);
    }
    return null;
  }
  los(a, b, groups = GROUPS.rayWorld) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z; const L = Math.hypot(dx, dy, dz);
    if (L < 1e-3) return true;
    const h = this.rayFine(a, { x: dx / L, y: dy / L, z: dz / L }, L - 0.05, groups);
    return !h;
  }
  // всё, что в шаре — для взрывов и пинков
  overlapBall(c, r, groups, cb) {
    const shape = new R.Ball(r);
    this.world.intersectionsWithShape(c, { x: 0, y: 0, z: 0, w: 1 }, shape, (col) => { cb(col); return true; }, undefined, groups);
  }
  explosion(c, radius, force) {
    this.overlapBall(c, radius, grp(0xffff, G.PROP | G.DEBRIS), (col) => {
      const b = col.parent(); if (!b || !b.isDynamic()) return;
      const t = b.translation(); const dx = t.x - c.x, dy = t.y - c.y + 0.3, dz = t.z - c.z;
      const d = Math.max(0.3, Math.hypot(dx, dy, dz)); const k = force * (1 - Math.min(1, d / radius)) * b.mass() / d;
      b.wakeUp();
      b.applyImpulse({ x: dx * k, y: dy * k + k * 0.4, z: dz * k }, true);
      b.applyTorqueImpulse({ x: (Math.random() - 0.5) * k * 0.3, y: (Math.random() - 0.5) * k * 0.3, z: (Math.random() - 0.5) * k * 0.3 }, true);
    });
  }
  pushAt(point, dir, impulse, radius = 0.4) {
    this.overlapBall(point, radius, grp(0xffff, G.PROP | G.DEBRIS), (col) => {
      const b = col.parent(); if (!b || !b.isDynamic()) return;
      b.wakeUp();
      b.applyImpulseAtPoint({ x: dir.x * impulse, y: dir.y * impulse + impulse * 0.15, z: dir.z * impulse }, point, true);
    });
  }
  // персонажный контроллер
  character(x, y, z, radius, halfH, groups = GROUPS.char) {
    const body = this.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z));
    const collider = this.world.createCollider(R.ColliderDesc.capsule(halfH, radius).setCollisionGroups(groups), body);
    const ctl = this.world.createCharacterController(0.03);
    ctl.enableAutostep(0.35, 0.2, true);
    ctl.enableSnapToGround(0.3);
    ctl.setMaxSlopeClimbAngle(50 * Math.PI / 180);
    ctl.setApplyImpulsesToDynamicBodies(true);
    ctl.setCharacterMass(70);
    ctl.setSlideEnabled(true);
    return { body, collider, ctl, radius, halfH, vy: 0, grounded: true };
  }
  moveCharacter(ch, dx, dy, dz, groups) {
    ch.ctl.computeColliderMovement(ch.collider, { x: dx, y: dy, z: dz }, R.QueryFilterFlags.EXCLUDE_SENSORS, groups);
    const m = ch.ctl.computedMovement();
    const t = ch.body.translation();
    const n = { x: t.x + m.x, y: t.y + m.y, z: t.z + m.z };
    ch.body.setNextKinematicTranslation(n);
    ch.body.setTranslation(n, true);
    ch.grounded = ch.ctl.computedGrounded();
    return n;
  }
  // поставить персонажа в точку без проверки столкновений (паркур ведёт тело по своей траектории)
  placeCharacter(ch, x, y, z) { const n = { x, y, z }; ch.body.setNextKinematicTranslation(n); ch.body.setTranslation(n, true); ch.grounded = false; }
  removeCharacter(ch) {
    this.world.removeCharacterController(ch.ctl);
    this.world.removeRigidBody(ch.body);
  }
}
