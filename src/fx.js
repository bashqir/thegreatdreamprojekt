// Эффекты: частицы (один Points-буфер), трассеры, пробоины, вспышки, свет-пул, тени-кляксы.
import * as THREE from 'three';
import { sparkTex, blobTex } from './textures.js';
import { mat, PS1 } from './ps1.js';
import { rand } from './util.js';
import { W } from './state.js';

const MAXP = 5000;
export class FX {
  constructor(scene) {
    this.scene = scene;
    // --- частицы
    const g = new THREE.BufferGeometry();
    this.pPos = new Float32Array(MAXP * 3); this.pCol = new Float32Array(MAXP * 3); this.pSize = new Float32Array(MAXP);
    g.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.pSize, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      uniforms: { map: { value: sparkTex() }, uH: { value: 240 }, uSnap: PS1.uniforms.uSnap },
      vertexShader: `attribute float size; varying vec3 vC; uniform float uH; uniform vec2 uSnap;
        void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
          if (gl_Position.w > 0.0) { vec2 n = gl_Position.xy / gl_Position.w; n = floor(n * uSnap + 0.5) / uSnap; gl_Position.xy = n * gl_Position.w; }
          gl_PointSize = max(1.0, size * uH * 0.6 / -mv.z); }`,
      fragmentShader: `uniform sampler2D map; varying vec3 vC; void main(){ vec4 t = texture2D(map, gl_PointCoord); if (t.a < 0.4) discard; gl_FragColor = vec4(vC * t.rgb, 1.0); }`,
      vertexColors: true, depthWrite: true, transparent: false,
    });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; scene.add(this.points);
    this.parts = []; // {x,y,z,vx,vy,vz,life,max,r,g,b,size,grav,drag,fade,glow}
    // --- трассеры (линии)
    const tg = new THREE.BufferGeometry();
    this.tPos = new Float32Array(400 * 6); this.tCol = new Float32Array(400 * 6);
    tg.setAttribute('position', new THREE.BufferAttribute(this.tPos, 3).setUsage(THREE.DynamicDrawUsage));
    tg.setAttribute('color', new THREE.BufferAttribute(this.tCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.tracerLines = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.tracerLines.frustumCulled = false; scene.add(this.tracerLines);
    this.tracers = [];
    // --- пробоины
    this.decals = [];
    this.decalGeo = new THREE.PlaneGeometry(1, 1);
    this.decalMats = {
      hole: new THREE.MeshBasicMaterial({ map: blobTex(), color: 0x111111, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }),
      scorch: new THREE.MeshBasicMaterial({ map: blobTex(), color: 0x050505, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }),
      blood: new THREE.MeshBasicMaterial({ map: blobTex(), color: 0x1a8aa0, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }),
      oil: new THREE.MeshBasicMaterial({ map: blobTex(), color: 0x101418, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }),
    };
    // --- вспышки-спрайты
    this.flashes = [];
    this.flashMat = new THREE.SpriteMaterial({ map: blobTex(), color: 0xffd080, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    // --- пул точечных света: количество постоянно (шейдеры не пересобираются)
    this.dyn = [];
    for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xffaa55, 0, 8, 1.6); scene.add(l); this.dyn.push({ l, t: 0, max: 0, i0: 0 }); }
    // --- шоки-кольца
    this.rings = [];
  }
  clearRoom() {
    for (const d of this.decals) this.scene.remove(d);
    this.decals.length = 0; this.parts.length = 0; this.tracers.length = 0;
    for (const f of this.flashes) this.scene.remove(f.s); this.flashes.length = 0;
    for (const r of this.rings) this.scene.remove(r.m); this.rings.length = 0;
    for (const d of this.dyn) { d.l.intensity = 0; d.t = 0; }
  }
  // --- частицы
  emit(x, y, z, n, o = {}) {
    const col = new THREE.Color(o.col ?? 0xffffff);
    for (let i = 0; i < n; i++) {
      if (this.parts.length >= MAXP) this.parts.shift();
      const sp = o.speed ?? 3, dir = o.dir;
      let vx = rand(-1, 1), vy = rand(-1, 1), vz = rand(-1, 1);
      if (dir) { const s = o.spread ?? 0.5; vx = dir.x + rand(-s, s); vy = dir.y + rand(-s, s); vz = dir.z + rand(-s, s); }
      const L = Math.hypot(vx, vy, vz) || 1, k = sp * rand(0.4, 1) / L;
      const c2 = o.col2 != null ? col.clone().lerp(new THREE.Color(o.col2), Math.random()) : col;
      this.parts.push({ x, y, z, vx: vx * k, vy: vy * k + (o.up ?? 0), vz: vz * k, life: 0, max: (o.life ?? 0.5) * rand(0.6, 1.3), r: c2.r, g: c2.g, b: c2.b, size: (o.size ?? 0.06) * rand(0.7, 1.3), grav: o.grav ?? 9, drag: o.drag ?? 1.5, fade: o.fade ?? true, grow: o.grow ?? 0, bounce: o.bounce ?? 0 });
    }
  }
  sparks(p, n = 10, dir = null, col = 0xffd080) { this.emit(p.x, p.y, p.z, n, { col, col2: 0xff8030, speed: 6, dir, spread: 0.7, life: 0.35, size: 0.04, grav: 14, bounce: 0.4 }); }
  dust(p, n = 8, col = 0x9a948a, dir = null) { this.emit(p.x, p.y, p.z, n, { col, speed: 1.2, dir, spread: 1, life: 0.9, size: 0.12, grav: -0.3, drag: 3, grow: 0.25 }); }
  smoke(p, n = 6, col = 0x3a3a3a) { this.emit(p.x, p.y, p.z, n, { col, col2: 0x555555, speed: 0.8, life: 1.8, size: 0.25, grav: -1.2, drag: 2, grow: 0.5, up: 0.6 }); }
  fire(p, n = 6) { this.emit(p.x, p.y, p.z, n, { col: 0xffd040, col2: 0xff3010, speed: 0.6, life: 0.45, size: 0.18, grav: -3, drag: 2, grow: -0.2, up: 1 }); }
  blood(p, dir, n = 10) { this.emit(p.x, p.y, p.z, n, { col: 0x2ab8d0, col2: 0x0a5a70, speed: 3.5, dir, spread: 0.6, life: 0.6, size: 0.05, grav: 12 }); }  // у андроидов — охладитель
  chips(p, dir, col, n = 8) { this.emit(p.x, p.y, p.z, n, { col, speed: 3.5, dir, spread: 0.8, life: 0.7, size: 0.045, grav: 14, bounce: 0.3 }); }
  explosion(p, r = 3) {
    this.emit(p.x, p.y, p.z, 60, { col: 0xffe080, col2: 0xff4010, speed: r * 3.2, life: 0.4, size: 0.3, grav: -1, drag: 5, grow: 0.6 });
    this.emit(p.x, p.y, p.z, 30, { col: 0x2a2a2a, col2: 0x5a5048, speed: r * 1.2, life: 2.2, size: 0.5, grav: -1.5, drag: 2.5, grow: 0.8, up: 1 });
    this.sparks(p, 40, null, 0xffd080);
    this.light(p, 0xff9040, 14, r * 4, 0.35);
    this.flash(p, r * 0.9, 0.08, 0xffb060);
    this.emit(p.x, p.y, p.z, 24, { col: 0xffa040, col2: 0xff5010, speed: r * 1.4, life: 0.55, size: 0.45, grav: -2, drag: 4, grow: 0.4, up: 1.2 });
    this.ring(p, r);
  }
  ring(p, r, col = 0xffb070, t = 0.35, sector = null) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 24, 1, sector ? sector.yaw - Math.PI/2 - sector.half : 0, sector ? 2*sector.half : Math.PI*2), new THREE.MeshBasicMaterial({ color: col, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(p.x, sector ? p.y + .06 : .06, p.z); this.scene.add(m);
    this.rings.push({ m, t: 0, max: t, r });
  }
  // --- трассер
  tracer(a, b, col = 0xffe0a0, life = 0.06) { if (this.tracers.length < 400) this.tracers.push({ a: a.clone(), b: b.clone(), c: new THREE.Color(col), t: 0, life }); }
  beam(a, b, col = 0x80e0ff, life = 0.25) { this.tracer(a, b, col, life); const d = b.clone().sub(a); const n = Math.min(60, Math.floor(d.length() * 3)); for (let i = 0; i < n; i++) { const p = a.clone().addScaledVector(d, i / n); this.emit(p.x, p.y, p.z, 1, { col, speed: 0.4, life: 0.5, size: 0.05, grav: 0 }); } }
  // --- пробоина
  decal(p, n, kind = 'hole', size = 0.12) {
    const m = new THREE.Mesh(this.decalGeo, this.decalMats[kind]);
    m.position.copy(p).addScaledVector(n, 0.01);
    m.lookAt(p.clone().add(n)); m.rotateZ(Math.random() * 6.28);
    m.scale.setScalar(size * rand(0.8, 1.2));
    this.scene.add(m); this.decals.push(m);
    if (this.decals.length > 260) this.scene.remove(this.decals.shift());
  }
  flash(p, s = 0.6, t = 0.05, col = 0xffd080) {
    const sp = new THREE.Sprite(this.flashMat.clone()); sp.material.color.set(col);
    sp.position.copy(p); sp.scale.setScalar(s); this.scene.add(sp); this.flashes.push({ s: sp, t: 0, max: t, s0: s, k0: W.noFlash ? 0.45 : 1 });
  }
  // вспышка света. W.noFlash (режим без мерцания): выстрелы почти не светят — очередь иначе мигает комнатой с частотой
  // стрельбы; взрыв светит слабее и разгорается-гаснет мягко, без удара светом
  light(p, col, intensity, dist, t) {
    if (W.noFlash) { if (t < 0.15) intensity *= 0.15; else { intensity *= 0.35; t *= 2.5; } }
    let best = this.dyn[0]; for (const d of this.dyn) if (d.t <= 0 || d.t < best.t) best = d;
    best.l.position.copy(p); best.l.color.set(col); best.l.distance = dist; best.max = t; best.t = t; best.i0 = intensity; best.l.intensity = intensity;
  }
  update(dt, cam) {
    // частицы
    const P = this.parts; let n = 0;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i]; p.life += dt;
      if (p.life >= p.max) { P[i] = P[P.length - 1]; P.pop(); continue; }
      const dr = Math.exp(-p.drag * dt);
      p.vx *= dr; p.vz *= dr; p.vy = p.vy * dr - p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.02) { p.y = 0.02; if (p.bounce) { p.vy = -p.vy * p.bounce; p.vx *= 0.6; p.vz *= 0.6; } else { p.vy = 0; p.vx *= 0.5; p.vz *= 0.5; } }
    }
    for (let i = 0; i < P.length; i++) {
      const p = P[i], k = p.fade ? 1 - p.life / p.max : 1;
      this.pPos[n * 3] = p.x; this.pPos[n * 3 + 1] = p.y; this.pPos[n * 3 + 2] = p.z;
      this.pCol[n * 3] = p.r * k; this.pCol[n * 3 + 1] = p.g * k; this.pCol[n * 3 + 2] = p.b * k;
      this.pSize[n] = Math.max(0.01, p.size * (1 + p.grow * p.life / p.max * 4)); n++;
    }
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; g.attributes.size.needsUpdate = true;
    this.points.material.uniforms.uH.value = PS1.height;
    // трассеры
    let tn = 0;
    for (let i = this.tracers.length - 1; i >= 0; i--) { const t = this.tracers[i]; t.t += dt; if (t.t > t.life) this.tracers.splice(i, 1); }
    for (const t of this.tracers) {
      const k = 1 - t.t / t.life;
      this.tPos.set([t.a.x, t.a.y, t.a.z, t.b.x, t.b.y, t.b.z], tn * 6);
      this.tCol.set([t.c.r * k * 0.4, t.c.g * k * 0.4, t.c.b * k * 0.4, t.c.r * k, t.c.g * k, t.c.b * k], tn * 6);
      tn++;
    }
    const tg = this.tracerLines.geometry; tg.setDrawRange(0, tn * 2); tg.attributes.position.needsUpdate = true; tg.attributes.color.needsUpdate = true;
    // вспышки
    for (let i = this.flashes.length - 1; i >= 0; i--) { const f = this.flashes[i]; f.t += dt; const k = 1 - f.t / f.max; f.s.material.opacity = k * (f.k0 ?? 1); f.s.scale.setScalar(f.s0 * (0.8 + 0.4 * k)); if (f.t >= f.max) { this.scene.remove(f.s); f.s.material.dispose(); this.flashes.splice(i, 1); } }
    for (let i = this.rings.length - 1; i >= 0; i--) { const r = this.rings[i]; r.t += dt; const k = r.t / r.max; r.m.scale.setScalar(0.2 + r.r * k); r.m.material.opacity = 1 - k; if (r.t >= r.max) { this.scene.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); this.rings.splice(i, 1); } }
    for (const d of this.dyn) { if (d.t > 0) { d.t -= dt; d.l.intensity = Math.max(0, d.i0 * (d.t / d.max)); } else d.l.intensity = 0; }
  }
}
// тень-клякса под персонажем
const shadowMat = new THREE.MeshBasicMaterial({ map: blobTex(), color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
export function blobShadow(r = 0.45) { const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), shadowMat); m.rotation.x = -Math.PI / 2; m.renderOrder = 1; return m; }
