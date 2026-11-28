// Персонаж на скелете: смешивание локомоции, разовые клипы, IK рук к оружию,
// доворот корпуса к прицелу и верлет-физика плаща.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { clamp, smooth } from './util.js';

const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3(), V4 = new THREE.Vector3(), V5 = new THREE.Vector3();
const Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), Q3 = new THREE.Quaternion();
const UPV = new THREE.Vector3(0, 1, 0);

// общие имена → варианты (имена в three уже без точек)
const ALIAS = {
  hips: ['hips', 'pelvis'], spine: ['spine'], chest: ['chest'], neck: ['neck'], head: ['head'], root: ['root'],
  shoulderL: ['shoulderL', 'clavicleL'], shoulderR: ['shoulderR', 'clavicleR'],
  upperarmL: ['upperarmL', 'upper_armL'], upperarmR: ['upperarmR', 'upper_armR'],
  forearmL: ['forearmL'], forearmR: ['forearmR'], handL: ['handL'], handR: ['handR'],
  thighL: ['thighL'], thighR: ['thighR'], shinL: ['shinL'], shinR: ['shinR'], footL: ['footL'], footR: ['footR'],
};

export function boneAxisWorld(bone, out) {
  // направление кости: на ребёнка, иначе локальная +Y
  const kid = bone.children.find((c) => c.isBone);
  bone.getWorldPosition(V5);
  if (kid) { kid.getWorldPosition(out); return out.sub(V5).normalize(); }
  return out.set(0, 1, 0).applyQuaternion(bone.getWorldQuaternion(Q3)).normalize();
}
// повернуть кость так, чтобы точка cur (мир) ушла в des (мир)
export function aimBone(bone, curWorld, desWorld) {
  bone.getWorldPosition(V5);
  const a = V3.copy(curWorld).sub(V5), b = V4.copy(desWorld).sub(V5);
  if (a.lengthSq() < 1e-8 || b.lengthSq() < 1e-8) return;
  a.normalize(); b.normalize();
  Q1.setFromUnitVectors(a, b);
  bone.getWorldQuaternion(Q2);
  Q1.multiply(Q2);
  bone.parent.getWorldQuaternion(Q2).invert();
  bone.quaternion.copy(Q2.multiply(Q1));
  bone.updateMatrixWorld(true);
}
// добавить мировой поворот к кости
export function rotateBoneWorld(bone, qWorld) {
  bone.getWorldQuaternion(Q2);
  Q1.copy(qWorld).multiply(Q2);
  bone.parent.getWorldQuaternion(Q2).invert();
  bone.quaternion.copy(Q2.multiply(Q1));
  bone.updateMatrixWorld(true);
}

export class Rig {
  constructor(asset, opts = {}) {
    this.root = SkeletonUtils.clone(asset.scene);
    this.root.traverse((o) => {
      if (o.isMesh) {
        o.frustumCulled = false;
        if (opts.ownMaterials) {
          const cl = (m) => { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; if (opts.hero) { c.userData.hero = true; c.customProgramCacheKey = () => 'ps1hero' + m.type; } return c; };
          o.material = Array.isArray(o.material) ? o.material.map(cl) : cl(o.material);
        }
      }
    });
    this.bones = {}; const all = {};
    this.root.traverse((o) => { if (o.isBone) all[o.name] = o; });
    for (const [k, list] of Object.entries(ALIAS)) for (const n of list) if (all[n]) { this.bones[k] = all[n]; break; }
    this.allBones = all;
    this.mixer = new THREE.AnimationMixer(this.root);
    this.actions = {};
    for (const [n, clip] of Object.entries(asset.clips)) {
      const a = this.mixer.clipAction(clip); a.enabled = true; a.setEffectiveWeight(0); a.play();
      if (['Roll', 'Kick', 'Punch', 'Hit', 'DeathBack', 'DeathFwd', 'DeathKneel', 'LieRest'].includes(n)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.stop(); }
      this.actions[n] = a;
    }
    this.w = { Idle: 1, Walk: 0, Run: 0, Strafe: 0, Sprint: 0, Fall: 0, Sit: 0, Talk: 0 };
    this.special = null;   // родной клип андроида как «idle»
    this.over = null;      // разовый клип поверх
    this.dead = false;
    this.armLen = {};
    this.root.updateMatrixWorld(true);
    for (const s of ['L', 'R']) {
      const a = this.bones['upperarm' + s], b = this.bones['forearm' + s], c = this.bones['hand' + s];
      if (a && b && c) this.armLen[s] = [a.getWorldPosition(V1).distanceTo(b.getWorldPosition(V2)), b.getWorldPosition(V1).distanceTo(c.getWorldPosition(V2))];
    }
    if (opts.cloak) this.initCloak();
    // ладонь в системе кисти: в позе привязки (руки «буквой А») ладонь смотрит вниз, к телу.
    // Костей пальцев нет — без этого кисть держала ствол плашмя, ладонью вниз
    this.palmLocal = {};
    for (const s of ['L', 'R']) {
      const c = this.bones['hand' + s]; if (!c) continue;
      const ax = boneAxisWorld(c, new THREE.Vector3()), dn = new THREE.Vector3(0, -1, 0);
      dn.addScaledVector(ax, -dn.dot(ax)).normalize();
      this.palmLocal[s] = dn.applyQuaternion(c.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
    }
    // направление лица в системе кости головы. Замеряем в позе Idle (в ней героиня смотрит вперёд,
    // корень — в +Z): в позе привязки кости повёрнуты как попало, и лицо выходило «вверх-назад» на 129° —
    // доворот головы запрокидывал её
    if (this.bones.head) {
      const idle = this.actions.Idle;
      if (idle) { idle.setEffectiveWeight(1); this.mixer.update(0); this.root.updateMatrixWorld(true); }
      const hq = this.bones.head.getWorldQuaternion(new THREE.Quaternion()).invert();
      const body = new THREE.Vector3(0, 0, 1).applyQuaternion(this.root.getWorldQuaternion(new THREE.Quaternion()));
      this.headFwd = body.applyQuaternion(hq).normalize();
      if (idle) { idle.setEffectiveWeight(0); this.mixer.update(0); this.root.updateMatrixWorld(true); }
    }
  }
  // --- локомоция: fwd/right в долях скорости бега, мировая скорость для темпа
  locomotion(dt, fwd, right, speed, o = {}) {
    if (this.dead) return;
    const sp = Math.hypot(fwd, right);
    const moving = smooth(clamp(sp / 0.35, 0, 1));
    const tgt = { Idle: 0, Walk: 0, Run: 0, Strafe: 0, Sprint: 0, Fall: 0, Sit: 0, Talk: 0 };
    let base = 1;
    if (o.fall) { tgt.Fall = 1; base = 0; }
    else if (o.pose && this.actions[o.pose]) { tgt[o.pose] = 1; base = 0; this.w[o.pose] ??= 0; }
    if (base) {
      tgt.Idle = 1 - moving;
      const den = Math.abs(fwd) + Math.abs(right) + 1e-4;
      const fw = moving * Math.abs(fwd) / den, rw = moving * Math.abs(right) / den;
      if (o.sprint) tgt.Sprint = fw; else if (sp < 0.55 && this.actions.Walk) tgt.Walk = fw; else tgt.Run = fw;
      tgt.Strafe = rw;
      const rate = clamp(speed / (o.runSpeed || 5), 0.55, 1.5);
      if (this.actions.Run) this.actions.Run.timeScale = (fwd >= 0 ? 1 : -1) * rate * (o.rateMul || 1);
      if (this.actions.Walk) this.actions.Walk.timeScale = (fwd >= 0 ? 1 : -1) * clamp(speed / 2.5, 0.6, 1.4);
      if (this.actions.Sprint) this.actions.Sprint.timeScale = rate * 0.85;
      if (this.actions.Strafe) this.actions.Strafe.timeScale = (right > 0 ? -1 : 1) * rate;
    }
    const k = 1 - Math.exp(-dt * 10);
    let ow = 0;
    if (this.over) {
      const ov = this.over; ov.t += dt * (ov.a.timeScale || 1);
      const fi = clamp(ov.t / ov.fadeIn, 0, 1), fo = ov.hold ? 1 : clamp((ov.dur - ov.t) / ov.fadeOut, 0, 1);
      ow = Math.min(fi, fo) * ov.weight;
      ov.a.setEffectiveWeight(ow);
      if (!ov.hold && ov.t >= ov.dur) { ov.a.setEffectiveWeight(0); ov.a.stop(); const cb = ov.onEnd; this.over = null; ow = 0; cb && cb(); }
    }
    // и те позы, что сейчас не нужны (например, «сидит с приставкой»), плавно гасим до нуля —
    // раньше поза пропадала из целей и её вес навсегда оставался в смеси, ломая все анимации
    for (const n of new Set([...Object.keys(tgt), ...Object.keys(this.w)])) {
      if (!this.actions[n]) continue;
      if (!(n in tgt)) tgt[n] = 0;
      this.w[n] = (this.w[n] ?? 0) + (tgt[n] - (this.w[n] ?? 0)) * k;
      let w = this.w[n] * (1 - ow);
      if (n === 'Idle' && this.special) w = 0;
      this.actions[n].setEffectiveWeight(w);
    }
    if (this.special) this.special.setEffectiveWeight(this.w.Idle * (1 - ow));
  }
  // разовый клип: fadeIn/fadeOut сек, hold — держать последний кадр (смерть)
  play(name, o = {}) {
    const a = this.actions[name]; if (!a) { o.onEnd && o.onEnd(); return null; }
    if (this.over && this.over.a !== a) { this.over.a.setEffectiveWeight(0); this.over.a.stop(); }
    a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true;
    a.timeScale = o.speed || 1; a.play();
    const dur = a.getClip().duration / (o.speed || 1);
    this.over = { a, t: 0, dur: a.getClip().duration, fadeIn: o.fadeIn ?? 0.08, fadeOut: o.fadeOut ?? 0.15, weight: o.weight ?? 1, hold: !!o.hold, onEnd: o.onEnd };
    return dur;
  }
  setSpecial(name) {
    const a = this.actions[name]; if (!a) return;
    a.setLoop(THREE.LoopRepeat); a.play(); this.special = a;
  }
  // restore: кости, которые слой поверх клипов (life.js) трогал в прошлом кадре, возвращаются к позе клипа.
  // Микшер пишет в кость только когда значение клипа изменилось — без этого добавки копились от кадра к кадру
  update(dt) { if (this.restore) for (const r of this.restore) r[0].quaternion.copy(r[1]); this.mixer.update(dt); this.root.updateMatrixWorld(true); }

  // --- прицел корпусом: pitch (рад, + вверх) и yaw-смещение
  aimSpine(pitch, yaw = 0, weight = 1) {
    const sp = this.bones.spine, ch = this.bones.chest, nk = this.bones.neck;
    if (!sp || !ch) return;
    // правая ось персонажа в мире
    const right = V1.set(-1, 0, 0).applyQuaternion(this.root.getWorldQuaternion(Q3)).normalize();
    // шея не гнётся вместе с корпусом: голову ставит headLook на точный угол, иначе наклоны
    // складываются и при взгляде вниз голова уходит в грудь
    const parts = [[sp, 0.4], [ch, 0.6]];
    for (const [b, f] of parts) {
      if (!b) continue;
      Q1.setFromAxisAngle(right, -pitch * f * weight);
      Q2.setFromAxisAngle(UPV, yaw * f * weight);
      Q1.premultiply(Q2);
      rotateBoneWorld(b, Q1);
    }
  }
  // --- наклон корпуса вбок вокруг оси «вперёд» персонажа: angle > 0 — вправо
  leanSpine(angle) {
    const sp = this.bones.spine, ch = this.bones.chest; if (!sp || !ch || Math.abs(angle) < 1e-3) return;
    const fwd = V1.set(0, 0, 1).applyQuaternion(this.root.getWorldQuaternion(Q3)).normalize();
    for (const [b, f] of [[sp, 0.45], [ch, 0.55]]) { Q1.setFromAxisAngle(fwd, angle * f); rotateBoneWorld(b, Q1); }
  }
  // --- двухзвенный IK руки
  armIK(side, target, pole, weight = 1) {
    const a = this.bones['upperarm' + side], b = this.bones['forearm' + side], c = this.bones['hand' + side];
    if (!a || !b || !c || !this.armLen[side]) return;
    const [l1, l2] = this.armLen[side];
    const pa = a.getWorldPosition(new THREE.Vector3());
    const tgt = V2.copy(target);
    if (weight < 1) { const cur = c.getWorldPosition(V1); tgt.lerpVectors(cur, target, weight); }
    const toT = tgt.clone().sub(pa); let d = toT.length(); const n = toT.normalize();
    d = clamp(d, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
    const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    const pp = pole.clone().sub(pa); const bend = pp.sub(n.clone().multiplyScalar(pp.dot(n)));
    if (bend.lengthSq() < 1e-6) bend.set(0, -1, 0); bend.normalize();
    const elbow = pa.clone().addScaledVector(n, l1 * cosA).addScaledVector(bend, l1 * sinA);
    const hand = pa.clone().addScaledVector(n, d);
    aimBone(a, b.getWorldPosition(new THREE.Vector3()), elbow);
    aimBone(b, c.getWorldPosition(new THREE.Vector3()), hand);
  }
  // кисть — по направлению оружия
  handAlong(side, dirWorld, weight = 1) {
    const c = this.bones['hand' + side]; if (!c) return;
    const p = c.getWorldPosition(new THREE.Vector3());
    const cur = boneAxisWorld(c, new THREE.Vector3()).multiplyScalar(0.1).add(p);
    const des = dirWorld.clone().normalize().multiplyScalar(0.1).add(p);
    if (weight < 1) des.lerp(cur, 1 - weight);
    aimBone(c, cur, des);
  }
  // поворот кисти вокруг её оси, чтобы ладонь смотрела в сторону palmDirWorld
  handRoll(side, palmDirWorld, weight = 1) {
    const c = this.bones['hand' + side], pl = this.palmLocal && this.palmLocal[side]; if (!c || !pl) return;
    const axis = boneAxisWorld(c, new THREE.Vector3());
    const cur = pl.clone().applyQuaternion(c.getWorldQuaternion(new THREE.Quaternion()));
    const a = cur.addScaledVector(axis, -cur.dot(axis)), b = palmDirWorld.clone().addScaledVector(axis, -palmDirWorld.dot(axis));
    if (a.lengthSq() < 1e-6 || b.lengthSq() < 1e-6) return;
    a.normalize(); b.normalize();
    let ang = Math.acos(clamp(a.dot(b), -1, 1)); if (new THREE.Vector3().crossVectors(a, b).dot(axis) < 0) ang = -ang;
    rotateBoneWorld(c, new THREE.Quaternion().setFromAxisAngle(axis, ang * weight));
  }
  // взгляд: «вперёд» для лица замерен в позе покоя (у экспортированной кости ось не Z),
  // поворот ограничен шеей — не дальше maxAng от направления корпуса
  // Взгляд ставится на абсолютный угол в осях корпуса, с пределами: вбок ±maxYaw, вниз до pitchMin,
  // вверх до pitchMax. Сглаживание — тоже в осях корпуса, иначе при повороте голова отстаёт.
  // Цель за спиной: голова остаётся на том плече, где была, а не перескакивает.
  headLook(targetWorld, weight = 0.7, maxYaw = 1.0, pitchMin = -0.75, pitchMax = 0.65) {
    const h = this.bones.head; if (!h || !this.headFwd) return;
    if (weight <= 0.001) { this._lookL = null; return; }
    const p = h.getWorldPosition(new THREE.Vector3());
    const hq = h.getWorldQuaternion(new THREE.Quaternion());
    const cur = this.headFwd.clone().applyQuaternion(hq).normalize();
    const rq = this.root.getWorldQuaternion(new THREE.Quaternion()), rqi = rq.clone().invert();
    const d = targetWorld.clone().sub(p).normalize().applyQuaternion(rqi);
    let yaw = Math.atan2(d.x, d.z);
    if (Math.abs(yaw) > maxYaw) yaw = (this._lookYaw != null && Math.abs(yaw) > 2.4 ? Math.sign(this._lookYaw || 1) : Math.sign(yaw)) * maxYaw;
    const pitch = clamp(Math.asin(clamp(d.y, -1, 1)), pitchMin, pitchMax);
    this._lookYaw = yaw;
    const loc = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    this._lookL = this._lookL ? this._lookL.lerp(loc, 0.3).normalize() : loc;
    const des = this._lookL.clone().applyQuaternion(rq).lerp(cur, 1 - weight).normalize();
    aimBone(h, p.clone().addScaledVector(cur, 0.3), p.clone().addScaledVector(des, 0.3));
  }

  // --- плащ: 4 колонки × 3 звена, верлет
  initCloak() {
    const cols = ['Ls', 'Lb', 'Rb', 'Rs'];
    this.cloak = { cols: [], ok: false };
    for (const c of cols) {
      const bs = [1, 2, 3].map((i) => this.allBones[`cloak${c}${i}`]).filter(Boolean);
      if (bs.length !== 3) return;
      this.cloak.cols.push({ bones: bs, p: [], pp: [], L: [] });
    }
    this.root.updateMatrixWorld(true);
    for (const col of this.cloak.cols) {
      const pts = col.bones.map((b) => b.getWorldPosition(new THREE.Vector3()));
      const L2 = pts[2].distanceTo(pts[1]);
      const tip = boneAxisWorld(col.bones[2], new THREE.Vector3()).multiplyScalar(L2).add(pts[2]);
      pts.push(tip);
      // в локальных координатах корня — для сброса
      const inv = this.root.matrixWorld.clone().invert();
      col.rest = pts.map((p) => p.clone().applyMatrix4(inv));
      col.L = [pts[0].distanceTo(pts[1]), pts[1].distanceTo(pts[2]), L2];
      col.p = pts.map((p) => p.clone()); col.pp = pts.map((p) => p.clone());
    }
    this.cloak.ok = true;
  }
  resetCloak() {
    if (!this.cloak || !this.cloak.ok) return;
    this.root.updateWorldMatrix(true, true);
    for (const col of this.cloak.cols) for (let i = 0; i < 4; i++) { col.p[i].copy(col.rest[i]).applyMatrix4(this.root.matrixWorld); col.pp[i].copy(col.p[i]); }
  }
  simulateCloak(dt, wind = null) {
    const C = this.cloak; if (!C || !C.ok) return;
    dt = Math.min(dt, 1 / 30);
    const m = this.root.matrixWorld, inv = this.root.matrixWorld.clone().invert();
    const grav = -14 * dt * dt;
    const hips = this.bones.hips.getWorldPosition(new THREE.Vector3());
    const chest = this.bones.chest.getWorldPosition(new THREE.Vector3());
    const legs = ['L', 'R'].map((s) => [this.bones['thigh' + s].getWorldPosition(new THREE.Vector3()), this.bones['shin' + s].getWorldPosition(new THREE.Vector3()), this.bones['foot' + s].getWorldPosition(new THREE.Vector3())]);
    for (const col of C.cols) {
      col.bones[0].getWorldPosition(col.p[0]); col.pp[0].copy(col.p[0]);
      for (let i = 1; i < 4; i++) {
        const p = col.p[i], pp = col.pp[i];
        let vx = (p.x - pp.x) * 0.94, vy = (p.y - pp.y) * 0.94, vz = (p.z - pp.z) * 0.94;
        const vl = Math.hypot(vx, vy, vz); if (vl > 0.25) { const k = 0.25 / vl; vx *= k; vy *= k; vz *= k; }
        pp.copy(p);
        p.x += vx; p.y += vy + grav; p.z += vz;
        if (wind) { p.x += wind.x * dt * dt * i; p.z += wind.z * dt * dt * i; }
      }
    }
    const tmp = new THREE.Vector3(), loc = new THREE.Vector3();
    for (let it = 0; it < 4; it++) {
      for (const col of C.cols) {
        for (let i = 1; i < 4; i++) {
          const a = col.p[i - 1], b = col.p[i];
          tmp.subVectors(b, a); const d = tmp.length() || 1e-5; const L = col.L[i - 1];
          const diff = (d - L) / d;
          if (i === 1) b.addScaledVector(tmp, -diff);
          else { a.addScaledVector(tmp, diff * 0.3); b.addScaledVector(tmp, -diff * 0.7); }
        }
      }
      // ширина полотна между соседними колонками
      for (let c = 0; c < C.cols.length - 1; c++) {
        for (let i = 1; i < 4; i++) {
          const a = C.cols[c].p[i], b = C.cols[c + 1].p[i];
          const ra = C.cols[c].rest[i], rb = C.cols[c + 1].rest[i];
          const rest = ra.distanceTo(rb);
          tmp.subVectors(b, a); const d = tmp.length() || 1e-5;
          if (d < rest * 0.55 || d > rest * 1.35) { const tgt = d < rest * 0.55 ? rest * 0.55 : rest * 1.35; const k = (d - tgt) / d * 0.5; a.addScaledVector(tmp, k); b.addScaledVector(tmp, -k); }
        }
      }
      // тело: капсула корпуса и ноги, пол
      for (const col of C.cols) for (let i = 1; i < 4; i++) {
        const p = col.p[i];
        loc.copy(p).applyMatrix4(inv);
        // корпус — капсула по оси Y, радиус 0.2; плащ спереди не заходит
        const r = 0.19 + i * 0.02;
        const dxz = Math.hypot(loc.x, loc.z);
        if (loc.y > 0.25 && dxz < r) { const k = r / (dxz || 1e-4); loc.x *= k; loc.z *= k; }
        const front = (Math.abs(col.rest[i].x) > 0.2 ? 0.06 : -0.06) + 0.02 * i;
        if (loc.z > front && Math.abs(loc.x) < 0.24) loc.z = front;
        if (loc.y < 0.04) loc.y = 0.04;
        p.copy(loc).applyMatrix4(m);
        for (const [th, sh, ft] of legs) {
          for (const [a, b] of [[th, sh], [sh, ft]]) {
            const ab = tmp.subVectors(b, a); const t = clamp(V1.subVectors(p, a).dot(ab) / ab.lengthSq(), 0, 1);
            const q = V2.copy(a).addScaledVector(ab, t); const dd = V3.subVectors(p, q); const L = dd.length();
            if (L < 0.14) p.copy(q).addScaledVector(dd.normalize(), 0.14);
          }
        }
      }
    }
    // разлетелось (телепорт, рывок) — сбрасываем колонку
    for (const col of C.cols) if (col.p[3].distanceTo(col.p[0]) > 1.4 || !isFinite(col.p[3].x)) { for (let i = 0; i < 4; i++) { col.p[i].copy(col.rest[i]).applyMatrix4(m); col.pp[i].copy(col.p[i]); } }
    // применяем к костям
    for (const col of C.cols) {
      for (let i = 0; i < 3; i++) {
        const b = col.bones[i];
        const cur = i < 2 ? col.bones[i + 1].getWorldPosition(new THREE.Vector3()) : boneAxisWorld(b, new THREE.Vector3()).multiplyScalar(col.L[2]).add(b.getWorldPosition(new THREE.Vector3()));
        aimBone(b, cur, col.p[i + 1]);
      }
    }
  }
  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.root); }
}
