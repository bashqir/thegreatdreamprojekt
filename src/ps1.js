// PS1-конвейер: дрожащие вершины, аффинные текстуры, низкое разрешение,
// 15-битный цвет с матрицей Байера. Материалы — патч стандартных Lambert/Basic.
import * as THREE from 'three';
import { tex } from './textures.js';

export const PS1 = {
  // искажение текстур и дрожь вершин приглушены: на полную они «плывут» и мешают играть
  uniforms: { uSnap: { value: new THREE.Vector2(160, 120) }, uAffine: { value: 0.12 }, uTime: { value: 0 } },
  // героиня всегда близко к камере: дрожание мельче, аффинность почти выключена — иначе лицо «плывёт»
  heroUniforms: { uSnap: { value: new THREE.Vector2(640, 480) }, uAffine: { value: 0.08 }, uTime: { value: 0 } },
  height: 480,
};

function patch(shader) {
  const U = this && this.userData && this.userData.hero ? PS1.heroUniforms : PS1.uniforms;
  shader.uniforms.uSnap = U.uSnap;
  shader.uniforms.uAffine = U.uAffine;
  shader.uniforms.uTime = U.uTime;
  // пол и заплатки пола (ground) не дрожат: иначе сетка пола и сетка асфальта поверх него искажаются по-разному,
  // и на расстоянии пол пятнами просвечивает сквозь дорогу (слои всего в 1–2 см друг над другом)
  const snap = !(this && this.userData && this.userData.nosnap);
  shader.vertexShader = 'uniform vec2 uSnap;\nuniform float uAffine;\nvarying vec3 vAffUv;\n' + shader.vertexShader
    .replace('#include <project_vertex>', `#include <project_vertex>
      if (${snap ? 'true' : 'false'} && gl_Position.w > 0.0) {
        vec2 ndc = gl_Position.xy / gl_Position.w;
        ndc = floor(ndc * uSnap + 0.5) / uSnap;
        gl_Position.xy = ndc * gl_Position.w;
      }`)
    .replace(/}\s*$/, `
      #ifdef USE_MAP
        vAffUv = vec3(vMapUv * gl_Position.w, gl_Position.w);
      #endif
    }`);
  shader.fragmentShader = 'uniform float uAffine;\nvarying vec3 vAffUv;\n' + shader.fragmentShader
    .replace('#include <map_fragment>', `
      #ifdef USE_MAP
        vec2 affUv = mix(vMapUv, vAffUv.xy / max(vAffUv.z, 1e-4), uAffine);
        vec4 sampledDiffuseColor = texture2D( map, affUv );
        diffuseColor *= sampledDiffuseColor;
      #endif`);
}

// Разбить длинные треугольники: на них аффинная текстура PS1 «плывёт» дугами (скаты крыш, трубы, косоуры).
// Ребро делится пополам, только если оно само длиннее maxEdge, — соседние треугольники режут общее ребро
// одинаково, щелей нет. Возвращает ту же геометрию, если резать нечего.
export function tessellate(geo, maxEdge = 2, maxDepth = 6) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const names = Object.keys(g.attributes), A = names.map((n) => g.attributes[n]), pos = g.attributes.position.array, n = g.attributes.position.count;
  const L2 = maxEdge * maxEdge;
  const e2 = (i, j) => (pos[i * 3] - pos[j * 3]) ** 2 + (pos[i * 3 + 1] - pos[j * 3 + 1]) ** 2 + (pos[i * 3 + 2] - pos[j * 3 + 2]) ** 2;
  let need = false;
  for (let i = 0; i < n && !need; i += 3) need = e2(i, i + 1) > L2 || e2(i + 1, i + 2) > L2 || e2(i + 2, i) > L2;
  if (!need) return geo;
  const out = names.map(() => []);
  const vert = (i) => A.map((a) => Array.from(a.array.subarray(i * a.itemSize, (i + 1) * a.itemSize)));
  const mid = (p, q) => p.map((arr, j) => arr.map((v, k) => (v + q[j][k]) / 2));
  const d2 = (p, q) => (p[0][0] - q[0][0]) ** 2 + (p[0][1] - q[0][1]) ** 2 + (p[0][2] - q[0][2]) ** 2;
  const emit = (p) => { for (let j = 0; j < p.length; j++) for (const v of p[j]) out[j].push(v); };
  const tri = (a, b, c, dp) => {
    const ab = d2(a, b) > L2, bc = d2(b, c) > L2, ca = d2(c, a) > L2;
    if (dp >= maxDepth || (!ab && !bc && !ca)) { emit(a); emit(b); emit(c); return; }
    const D = dp + 1;
    if (ab && bc && ca) { const m1 = mid(a, b), m2 = mid(b, c), m3 = mid(c, a); tri(a, m1, m3, D); tri(m1, b, m2, D); tri(m3, m2, c, D); tri(m1, m2, m3, D); return; }
    if (ab && bc) { const m1 = mid(a, b), m2 = mid(b, c); tri(m1, b, m2, D); tri(a, m1, m2, D); tri(a, m2, c, D); return; }
    if (bc && ca) { const m2 = mid(b, c), m3 = mid(c, a); tri(m2, c, m3, D); tri(a, b, m2, D); tri(a, m2, m3, D); return; }
    if (ca && ab) { const m1 = mid(a, b), m3 = mid(c, a); tri(a, m1, m3, D); tri(m1, b, c, D); tri(m1, c, m3, D); return; }
    if (ab) { const m = mid(a, b); tri(a, m, c, D); tri(m, b, c, D); return; }
    if (bc) { const m = mid(b, c); tri(a, b, m, D); tri(a, m, c, D); return; }
    const m = mid(c, a); tri(a, b, m, D); tri(m, b, c, D);
  };
  for (let i = 0; i < n; i += 3) tri(vert(i), vert(i + 1), vert(i + 2), 0);
  const r = new THREE.BufferGeometry();
  names.forEach((nm, j) => r.setAttribute(nm, new THREE.Float32BufferAttribute(out[j], A[j].itemSize)));
  return r;
}

const matCache = new Map();
// key: имя процедурной текстуры | null; color: hex; opts: {basic, emissive, transparent, opacity, side, vc, rep}
export function mat(texKey, color = 0xffffff, opts = {}) {
  const k = `${texKey}|${color}|${JSON.stringify(opts)}`;
  if (matCache.has(k)) return matCache.get(k);
  const p = { color: new THREE.Color(color) };
  if (texKey) p.map = tex(texKey);
  if (opts.vc) p.vertexColors = true;
  if (opts.decal) Object.assign(p,{polygonOffset:true,polygonOffsetFactor:-1.5,polygonOffsetUnits:-1});
  if (opts.transparent) { p.transparent = true; p.opacity = opts.opacity ?? 0.6; p.depthWrite = !!opts.depthWrite; }
  if (opts.alphaTest) p.alphaTest = opts.alphaTest;
  if (opts.side === 'double') p.side = THREE.DoubleSide;
  if (opts.emissive) { p.emissive = new THREE.Color(opts.emissive); p.emissiveIntensity = opts.ei ?? 1; }
  if (opts.blending === 'add') { p.blending = THREE.AdditiveBlending; p.transparent = true; p.depthWrite = false; }
  const m = opts.basic ? new THREE.MeshBasicMaterial(p) : new THREE.MeshLambertMaterial(p);
  if (opts.ground || opts.stable) m.userData.nosnap = true;   // пол и его слои — без дрожания вершин (см. patch)
  m.onBeforeCompile = patch;
  m.customProgramCacheKey = () => 'ps1' + (opts.basic ? 'b' : 'l') + (m.userData.nosnap ? 'g' : '');
  if (opts.fog === false) m.fog = false;
  m.userData.mk = { tex: texKey, col: color, opts };
  matCache.set(k, m);
  return m;
}
// материал для импортированной модели: сохраняем цвет/текстуру, но на наших шейдерах
export function ps1ify(m, extra = {}) {
  const p = { color: m.color ? m.color.clone() : new THREE.Color(0xffffff) };
  if (m.map) { p.map = m.map; m.map.magFilter = THREE.NearestFilter; m.map.minFilter = THREE.NearestFilter; m.map.generateMipmaps = false; m.map.needsUpdate = true; }
  if (m.transparent || m.alphaTest > 0) { p.alphaTest = Math.max(0.4, m.alphaTest || 0); }
  if (m.side === THREE.DoubleSide) p.side = THREE.DoubleSide;
  if (extra.detail && !p.map) p.map = tex(extra.detail);
  const n = new THREE.MeshLambertMaterial(p);
  n.name = m.name;
  n.onBeforeCompile = patch; n.customProgramCacheKey = () => 'ps1l';
  return n;
}
export function patchMaterial(m) { m.onBeforeCompile = patch; m.customProgramCacheKey = () => 'ps1' + m.type + (m.userData.nosnap?'g':''); return m; }

// ------------------------------------------------------------------ целочисленное масштабирование
// Низкое разрешение растягиваем только в целое число раз (в физических пикселях экрана):
// иначе при дробном масштабе (окно 1013 px / 240 = 4.22) пиксели получаются разной ширины
// и картинка «плывёт» и рябит при движении камеры. Лишнее (меньше одного «пикселя») обрезается.
export function pixelFit(canvas, targetH, cssW = innerWidth, cssH = innerHeight) {
  const dpr = window.devicePixelRatio || 1;
  const dw = Math.max(1, Math.round(cssW * dpr)), dh = Math.max(1, Math.round(cssH * dpr));
  const s = Math.max(1, Math.round(dh / targetH));
  const w = Math.ceil(dw / s), h = Math.ceil(dh / s);
  const st = canvas.style;
  st.width = (w * s / dpr) + 'px'; st.height = (h * s / dpr) + 'px';
  st.left = Math.floor((cssW - w * s / dpr) / 2) + 'px'; st.top = Math.floor((cssH - h * s / dpr) / 2) + 'px';
  st.right = 'auto'; st.bottom = 'auto';
  return { w, h, s, bw: w * s, bh: h * s };
}

// ------------------------------------------------------------------ пост-эффект
export class PS1Post {
  constructor(renderer) {
    this.renderer = renderer;
    this.rt = new THREE.WebGLRenderTarget(320, 240, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, type: THREE.HalfFloatType });
    this.uniforms = {
      tDiffuse: { value: this.rt.texture }, uRes: { value: new THREE.Vector2(320, 240) },
      uFade: { value: 0 }, uHurt: { value: 0 }, uLow: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 },
      uDither: { value: 1 }, uSlow: { value: 0 }, uWake: { value: 1 },
    };
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.uniforms, depthTest: false, depthWrite: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        #ifdef NAV_HOLO
          uniform sampler2D tDepot;
          uniform float uSurface;
        #endif
        uniform float uWake;
        uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uFade, uHurt, uLow, uTime, uFlash, uDither, uSlow;
        varying vec2 vUv;
        float bayer(vec2 p){
          int x = int(mod(p.x, 4.0)), y = int(mod(p.y, 4.0));
          int i = x + y * 4;
          float m[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
          for (int k = 0; k < 16; k++) if (k == i) return m[k] / 16.0 - 0.5;
          return 0.0;
        }
        vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
        void main(){
          vec2 px = floor(vUv * uRes);
          vec2 uv = (px + 0.5) / uRes;
          vec3 c;
          float ab = uHurt * 1.5 / uRes.x;
          if(uWake < 1.0){
            float focus = 1.0-smoothstep(.22,.96,uWake);
            float block = uWake < .32 ? 8.0 : uWake < .49 ? 4.0 : uWake < .68 ? 2.0 : 1.0;
            uv = (floor(px/block)*block + block*.5)/uRes;
            ab = focus*(.024 + .012*cos(18.0*uWake));
          }
          vec3 leftSample = texture2D(tDiffuse,uv+vec2(ab,0.)).rgb;
          vec3 middle = texture2D(tDiffuse,uv).rgb;
          vec3 rightSample = texture2D(tDiffuse,uv-vec2(ab,0.)).rgb;
          c = toSRGB(max(uWake < 1.0 ? middle : vec3(leftSample.r,middle.g,rightSample.b),0.0));
          // низкое здоровье — выцветание и красная кромка
          float lum = dot(c, vec3(0.299, 0.587, 0.114));
          c = mix(c, vec3(lum) * vec3(1.05, 0.9, 0.9), uLow * 0.5);
          vec2 q = vUv - 0.5;
          float vig = smoothstep(0.85, 0.25, length(q * vec2(1.2, 1.0)));
          c *= mix(1.0, vig, 0.55);
          c = mix(c, vec3(0.6, 0.0, 0.0), clamp(uHurt * 0.35 + uLow * 0.25 * (1.0 - vig), 0.0, 0.6));
          c = mix(c, vec3(1.0, 0.95, 0.85), uFlash);
          c = mix(c, c * vec3(0.8, 0.95, 1.15), uSlow);
          if(uWake < 1.0){
            // Grayscale tube with two displaced monochrome exposures.
            float focus = 1.0-smoothstep(.22,.96,uWake);
            vec3 weights = vec3(.299,.587,.114);
            float red = dot(toSRGB(max(leftSample,0.)),weights);
            float blue = dot(toSRGB(max(rightSample,0.)),weights);
            vec3 fringe = max(vec3(red-lum,0.,blue-lum),0.);
            c = mix(c,vec3(lum)*1.2 + fringe*1.65,focus);
            vec2 aperture=vec2(smoothstep(.01,.14,uWake),.009+smoothstep(.115,.30,uWake));
            vec2 mask=1.-smoothstep(aperture,aperture+3./uRes,abs(q)*2.);
            float beam=smoothstep(.0,.05,uWake)*(1.-smoothstep(.105,.16,uWake));
            c=smoothstep(.0,.025,uWake)*mask.x*mask.y*mix(c,vec3(.82,.95,1.),beam);
          }
          // 15-бит + Байер
          float d = bayer(px) * uDither;
          c = floor(c * 31.0 + 0.5 + d) / 31.0;
          #ifdef NAV_HOLO
            float edge = smoothstep(0.35,1.12,length((uv-vec2(0.66,0.5))*vec2(1.92,1.47)));
            float cover = max(1.0-smoothstep(0.18,0.49,uv.x),edge*0.83);
            // Два цвета проекции. Фон берём из уже отрисованного кадра депо.
            vec3 phosphor = vec3(0.24, 1.0, 0.95);
            vec3 weights = vec3(0.25, 0.60, 0.15);
            float light = dot(c,weights);
            float ink = clamp((light-0.09)*1.5,0.0,1.0);
            ink *= 1.0 - 0.16 * step(3.0,mod(gl_FragCoord.y,4.0));
            ink *= (1.0-cover)*uSurface;
            float depot = dot(toSRGB(max(texture2D(tDepot,vUv).rgb,vec3(0.0))),weights);
            float opacity = mix(0.70,0.85,ink);
            c = phosphor * mix(sqrt(clamp(depot,0.0,1.0)),ink,opacity);
          #endif
          c *= (1.0 - uFade);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  setSize(w, h) {
    const f = pixelFit(this.renderer.domElement, PS1.height, w, h);
    const W = f.w, H = f.h;
    this.fit = f;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(f.bw, f.bh, false);
    this.rt.setSize(W, H);
    this.lastScene = null;
    this.uniforms.uRes.value.set(W, H);
    this.aspect = W / H;
    PS1.uniforms.uSnap.value.set(W * 0.6, H * 0.6);
    PS1.heroUniforms.uSnap.value.set(W, H);
  }
  render(scene, camera) {
    const r = this.renderer;
    r.setRenderTarget(this.rt); r.clear(); r.render(scene, camera);
    this.lastScene = scene;
    r.setRenderTarget(null); r.render(this.scene, this.cam);
  }
}
