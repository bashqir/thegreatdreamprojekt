import * as THREE from 'three';
import { W } from './state.js';
// Лента, которую заметает боёк за последние 0,2 с: от древка до края бойка. Кадр рисуется в 320×240 (PS1Post),
// поэтому пиксели крупные; прозрачности нет — пиксель либо есть, либо нет (упорядоченный дизеринг Байера 4×4),
// цвет тремя полосами: свежий край почти белый, середина розовая, хвост вишнёвый
const TR_N = 40, TR_LIFE = 0.2;
const TR_A = new THREE.Vector3(0, 0.4, 0), TR_B = new THREE.Vector3(0, 0.98, 0);   // точки на молоте (оси молота: древко вдоль +Y)
let trailMat = null, whiteTrail = null;
function trailMaterial() {
  return trailMat ||= new THREE.ShaderMaterial({
    uniforms: { uHot: { value: new THREE.Color(0xfff2f8) }, uMid: { value: new THREE.Color(0xff8fc0) }, uOld: { value: new THREE.Color(0xa02a64) } },
    vertexShader: `attribute float aAge; attribute float aSide; varying float vA; varying float vS;
      void main(){ vA = aAge; vS = aSide; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uHot, uMid, uOld; varying float vA; varying float vS;
      float b2(vec2 a){ a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
      float b4(vec2 a){ return b2(0.5 * a) * 0.25 + b2(a); }
      void main(){
        float k = (1.0 - clamp(vA, 0.0, 1.0)) * smoothstep(0.0, 0.5, vS) * (0.75 + 0.25 * vS);
        if (k <= b4(gl_FragCoord.xy) * 0.94 + 0.03) discard;
        vec3 c = k > 0.7 ? uHot : k > 0.36 ? uMid : uOld;
        gl_FragColor = vec4(c, 1.0);
      }`,
    side: THREE.DoubleSide, depthWrite: false, fog: false,
  });
}
export class WeaponTrail {
  constructor(a=TR_A,b=TR_B,white=false) {
    this.start=a; this.end=b; this.life=TR_LIFE; this.skip=0;
    this.pts = []; this.last = null;
    const g = new THREE.BufferGeometry();
    this.P = new Float32Array(TR_N * 6); this.A = new Float32Array(TR_N * 2);
    const side = new Float32Array(TR_N * 2); for (let i = 0; i < TR_N; i++) side[i * 2 + 1] = 1;
    g.setAttribute('position', new THREE.BufferAttribute(this.P, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAge', new THREE.BufferAttribute(this.A, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    const idx = []; for (let i = 0; i < TR_N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx); g.setDrawRange(0, 0);
    const mat=trailMaterial();
    if(white && !whiteTrail){
      whiteTrail=mat.clone();
      for(const key of ['uHot','uMid','uOld'])whiteTrail.uniforms[key].value.setHex(0xffffff);
    }
    this.mesh = new THREE.Mesh(g, white?whiteTrail:mat);
    this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.renderOrder = 3;
  }
  // положение молота в этом кадре; между кадрами — промежуточные (по дуге: поворот slerp), чтобы след был гладким
  sample(obj, on) {
    const q = obj.getWorldQuaternion(new THREE.Quaternion()), p = obj.getWorldPosition(new THREE.Vector3());
    if (on) {
      const L = this.last, n = L ? 3 : 1;
      for (let s = 1; s <= n; s++) {
        const u = s / n, qq = L ? L.q.clone().slerp(q, u) : q, pp = L ? L.p.clone().lerp(p, u) : p;
        this.pts.unshift({ a: this.start.clone().applyQuaternion(qq).add(pp), b: this.end.clone().applyQuaternion(qq).add(pp), t: W.time });
      }
      if (this.pts.length > TR_N) this.pts.length = TR_N;
    }
    this.last = on ? { q, p } : null;
  }
  update() {
    const P = this.pts; while (P.length && W.time - P[P.length - 1].t > this.life) P.pop();
    const n = P.length, g = this.mesh.geometry;
    this.mesh.visible = n >= 2; if (n < 2) { g.setDrawRange(0, 0); return; }
    for (let i = 0; i < n; i++) {
      const p = P[i], k = (W.time - p.t) / this.life;
      this.P.set([p.a.x, p.a.y, p.a.z, p.b.x, p.b.y, p.b.z], i * 6);
      this.A[i * 2] = this.A[i * 2 + 1] = Math.max(k, i / (TR_N - 1));
    }
    g.attributes.position.needsUpdate = true; g.attributes.aAge.needsUpdate = true;
    const start=Math.min(this.skip,n-1);
    g.setDrawRange(start*6, (n - 1 - start) * 6);
  }
  clear() { this.pts.length = 0; this.last = null; this.update(); }
}

