// Клипы, собранные в коде поверх модели. Гибель Санко «DeathKneel» (решение автора 2026-11-25: прежняя — смешно падала
// на спину): удар, она оседает на колени, корпус и голова клонятся вперёд, руки повисают — «отключилась».
// Повороты — как в hooded-girl/rig/rig_girl.py: r(кость, x, y, z) в градусах от позы покоя, оси кости Блендера
// (+X — «махнуть вперёд / согнуть»), порядок углов Блендера XYZ; сдвиг — l(кость, …) в осях кости.
import * as THREE from 'three';

const D2R = Math.PI / 180;
const sm = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

function kneelPose(t) {
  const R = {}, L = {};
  const r = (n, x = 0, y = 0, z = 0) => { const a = R[n] || (R[n] = [0, 0, 0]); a[0] += x; a[1] += y; a[2] += z; };
  const l = (n, x = 0, y = 0, z = 0) => { const a = L[n] || (L[n] = [0, 0, 0]); a[0] += x; a[1] += y; a[2] += z; };
  const hit = t < 0.2 ? Math.sin(Math.PI * t / 0.2) : 0;   // вздрогнула от попадания
  const knee = sm((t - 0.08) / 0.5);                        // оседает на колени
  const slump = sm((t - 0.35) / 0.6);                       // клонится вперёд
  const settle = sm((t - 0.9) / 0.6);                       // голова дотягивает вниз и чуть набок
  r('spine', -14 * hit); r('chest', -8 * hit); r('head', -18 * hit);
  // колени: бёдра почти отвесно, голени назад по полу, стопы вытянуты носком назад
  l('hips', 0, -0.43 * knee, 0);
  for (const s of ['L', 'R']) { r('thigh' + s, 10 * knee); r('shin' + s, -100 * knee); r('foot' + s, KNEE_FOOT * knee); }
  r('thighL', 0, 0, 6 * knee); r('thighR', 0, 0, -6 * knee);
  // корпус и голова
  r('hips', 4 * slump); r('spine', 16 * slump + 4 * settle); r('chest', 12 * slump); r('head', 30 * slump + 10 * settle, 4 * settle, 8 * settle);
  // руки висят вдоль тела (как arms_down в rig_girl.py), кисти у колен
  r('upperarmL', 10 * slump - 8 * hit, 0, -28 + 8 * slump); r('upperarmR', 6 * slump - 8 * hit, 0, 28 - 8 * slump);
  r('forearmL', 16 + 12 * slump); r('forearmR', 16 + 18 * slump);
  return { R, L };
}
export let KNEE_FOOT = 70;   // наклон стопы на коленях (подбирался на глаз)

// без сознания, лёжа на спине (сцены, где Санко находят): как конец DeathBack, но руки вдоль тела, не кверху
// (автор: «почему у неё руки кверху?»), одна нога согнута, голова набок
function lyingPose() {
  const R = {}, L = {};
  const r = (n, x = 0, y = 0, z = 0) => { const a = R[n] || (R[n] = [0, 0, 0]); a[0] += x; a[1] += y; a[2] += z; };
  r('root', -88); L.hips = [0, -0.3, 0];
  r('spine', 8); r('chest', 2); r('head', -6, 0, 18);
  r('thighL', 22, 0, 8); r('shinL', -38); r('thighR', 4, 0, -5); r('shinR', -8);
  r('upperarmL', 8, 0, -34); r('upperarmR', 4, 0, 30); r('forearmL', 22); r('forearmR', 14);
  return { R, L };
}

// добавить клипы в ассет (до создания Rig): asset = { scene, clips }
export function addDeathKneel(asset, dur = 1.6) {
  if (!asset || !asset.scene) return;
  if (!asset.clips.DeathKneel) asset.clips.DeathKneel = bake(asset, 'DeathKneel', kneelPose, dur, 48);
  if (!asset.clips.LieRest) asset.clips.LieRest = bake(asset, 'LieRest', lyingPose, 0.2, 1);
}
function bake(asset, name, poseFn, dur, N) {
  const bones = {}; asset.scene.traverse((o) => { if (o.isBone && !/^cloak/i.test(o.name)) bones[o.name] = o; });
  if (!bones.hips || !bones.thighL) return undefined;
  const times = [], Q = {}, P = {};
  for (const n of Object.keys(bones)) Q[n] = [];
  const e = new THREE.Euler(), q = new THREE.Quaternion(), v = new THREE.Vector3();
  for (let i = 0; i <= N; i++) {
    const t = i / N; times.push(t * dur);
    const { R, L } = poseFn(t);
    for (const [n, b] of Object.entries(bones)) {
      const a = R[n] || [0, 0, 0];
      e.set(a[0] * D2R, a[1] * D2R, a[2] * D2R, 'ZYX');   // Блендер XYZ = three ZYX
      q.copy(b.quaternion).multiply(new THREE.Quaternion().setFromEuler(e));
      Q[n].push(q.x, q.y, q.z, q.w);
      if (L[n]) { (P[n] ||= []); v.set(...L[n]).applyQuaternion(b.quaternion).add(b.position); P[n].push(v.x, v.y, v.z); }
    }
  }
  const tracks = [];
  for (const n of Object.keys(bones)) tracks.push(new THREE.QuaternionKeyframeTrack(n + '.quaternion', times, Q[n]));
  for (const n of Object.keys(P)) tracks.push(new THREE.VectorKeyframeTrack(n + '.position', times, P[n]));
  return new THREE.AnimationClip(name, dur, tracks);
}
