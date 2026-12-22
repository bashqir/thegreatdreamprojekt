// Джиггл груди (автор 2026-12-09: «если удастся добавить джиггл физику груди, будет бомба»).
// Костей груди у моделей нет, поэтому так: пружина на CPU отстаёт от грудной кости (её разгон тянет пружину в обратную
// сторону), а вершинный шейдер сдвигает вершины области груди (в позе привязки) на смещение пружины. Смещение уже в осях
// меша после скиннинга, поэтому PS1-дрожание и свет считаются как обычно. Стоит только на барменше Джеки (crowd.js).
import * as THREE from 'three';

// область в позе привязки (оси меша, метры): центр, радиус по горизонтали и вертикали (выше центра — уже, чтобы не тянуть
// ключицы), спереди от какой глубины z. Подобрано по кольцам вершин модели Medic (model1_ps1: выступ на y 1,30–1,34)
export const MEDIC_BUST = { c: [0, 1.325, 0.09], rx: 1 / 0.8, ryUp: 2.2, ryDn: 1.3, r0: 0.06, r1: 0.15, z0: 0.05, z1: 0.11 };

const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _a = new THREE.Vector3(), _q = new THREE.Quaternion();

export function addJiggle(rig, mesh, area = MEDIC_BUST, o = {}) {
  const bone = rig.bones[o.bone || 'chest']; if (!bone || !mesh) return null;
  const U = { uJig: { value: new THREE.Vector3() } };
  const A = area, f = (x) => x.toFixed(4);
  const code = `
    {
      vec3 jd = position - vec3(${f(A.c[0])}, ${f(A.c[1])}, ${f(A.c[2])});
      float jy = jd.y * (jd.y > 0.0 ? ${f(A.ryUp)} : ${f(A.ryDn)});
      float jr = length(vec2(jd.x * ${f(A.rx)}, jy));
      float jw = (1.0 - smoothstep(${f(A.r0)}, ${f(A.r1)}, jr)) * smoothstep(${f(A.z0)}, ${f(A.z1)}, position.z);
      transformed += uJig * jw;
    }
    #include <project_vertex>`;
  for (const m of [].concat(mesh.material)) {
    const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
    m.onBeforeCompile = function (sh, r) {
      if (prev) prev.call(this, sh, r);
      sh.uniforms.uJig = U.uJig;
      sh.vertexShader = 'uniform vec3 uJig;\n' + sh.vertexShader.replace('#include <project_vertex>', code);
    };
    m.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : '') + '|jig'; };
    m.needsUpdate = true;
  }
  // пружина: смещение off и скорость vel в мировых осях. Частота ~11 рад/с, затухание слабое — пара покачиваний
  const J = { U, mesh, bone, off: new THREE.Vector3(), vel: new THREE.Vector3(), last: null, lastV: new THREE.Vector3(),
    k: o.k ?? 120, c: o.c ?? 3.2, gain: o.gain ?? 1.0, max: o.max ?? 0.022, idle: o.idle ?? 0 };
  J.update = (dt) => jiggleStep(J, dt);
  return J;
}

function jiggleStep(J, dt) {
  if (!(dt > 0)) return;
  dt = Math.min(dt, 1 / 30);
  J.bone.getWorldPosition(_p);
  if (!J.last) { J.last = _p.clone(); return; }
  _v.copy(_p).sub(J.last).divideScalar(dt);            // скорость груди
  _a.copy(_v).sub(J.lastV).divideScalar(dt);           // разгон
  J.last.copy(_p); J.lastV.copy(_v);
  if (_a.lengthSq() > 900) _a.setLength(30);           // телепорт, смена комнаты — не дёргать
  // вертикаль мягче горизонтали: грудь подпрыгивает сильнее, чем качается вбок
  _a.y *= 1.6;
  // рывок вбок или вперёд тоже подбрасывает: без этого в разговоре (шаг к стойке, наклон) грудь только качалась
  _a.y -= 0.5 * Math.hypot(_a.x, _a.z);
  // пружина: разгон тела тянет смещение назад, пружина возвращает
  J.vel.addScaledVector(_a, -J.gain * dt).addScaledVector(J.off, -J.k * dt).multiplyScalar(Math.max(0, 1 - J.c * dt));
  J.off.addScaledVector(J.vel, dt);
  if (J.off.length() > J.max) { J.off.setLength(J.max); J.vel.multiplyScalar(0.5); }
  // в оси меша (после скиннинга): только поворот
  J.mesh.getWorldQuaternion(_q).invert();
  J.U.uJig.value.copy(J.off).applyQuaternion(_q);
}
