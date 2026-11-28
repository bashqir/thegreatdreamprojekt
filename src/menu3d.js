// Главное меню: вращающаяся планета (день/ночь, огни городов, очаги пост-андрогенных бедствий, облака, атмосфера),
// орбиты со спутниками, метки 10 зон и дуги маршрута забега.
// Голограмма (setHolo) — экран Системы навигации в депо: планета как проекция терминала — голубые контуры суши, сетка,
// строки развёртки, бегущая полоса и мерцание; без звёзд и облаков. Холст накладывается «экраном» (CSS screen) поверх депо.
import * as THREE from 'three';
import { fbm, hash2 } from './util.js';
import { ZONES, ZONE_IDS } from './zones.js';
import { pixelFit } from './ps1.js';

// где «лежат» зоны на планете (широта, долгота) — один регион, чтобы маршрут читался
const GEO = { forest: [52, 8], town: [40, 24], construction: [30, 37], bunker: [55, 31], office: [26, 17], skyscraper: [17, 29], metro: [36, 9], highway: [46, 47], port: [20, 3], mall: [25, 51] };
const R = 1;
const near = (a, ref) => a + Math.round((ref - a) / 360) * 360;   // тот же угол, ближайший к ref
const easeOut = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const easeInOut = (x) => { x = Math.min(1, Math.max(0, x)); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const easeIn = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * x; };
const ll = (lat, lon, r = R) => { const la = lat * Math.PI / 180, lo = lon * Math.PI / 180; return new THREE.Vector3(r * Math.cos(la) * Math.sin(lo), r * Math.sin(la), r * Math.cos(la) * Math.cos(lo)); };

function planetTextures() {
  const W = 512, H = 256;
  const day = document.createElement('canvas'); day.width = W; day.height = H;
  const night = document.createElement('canvas'); night.width = W; night.height = H;
  const rot = document.createElement('canvas'); rot.width = W; rot.height = H;
  const dg = day.getContext('2d'), ng = night.getContext('2d'), rg = rot.getContext('2d');
  const di = dg.createImageData(W, H), ni = ng.createImageData(W, H), ri = rg.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const lat = (0.5 - y / H) * Math.PI;
    for (let x = 0; x < W; x++) {
      const lon = (x / W) * Math.PI * 2;
      // шум по сфере — без шва на долготе
      const px = Math.cos(lat) * Math.cos(lon), py = Math.sin(lat), pz = Math.cos(lat) * Math.sin(lon);
      const h = fbm(px * 2.2 + 11 + pz * 0.7, py * 2.2 + pz * 1.9 + 7, 5) + (fbm(pz * 5 + 3, px * 5 - py * 3, 3) - 0.5) * 0.18;
      const ice = Math.abs(py) > 0.94 - fbm(px * 4, pz * 4, 2) * 0.08;
      const land = h > 0.52;
      const i = (y * W + x) * 4;
      let r, g, b;
      if (ice) { r = 200; g = 208; b = 214; }
      else if (land) { const k = (h - 0.52) * 4; r = 52 + k * 60; g = 64 + k * 30; b = 38 + k * 10; if (h > 0.66) { r = 96; g = 88; b = 74; } }
      else { const k = Math.max(0, 0.52 - h) * 3; r = 12; g = 30 - k * 10; b = 58 - k * 20; }
      di.data[i] = r; di.data[i + 1] = g; di.data[i + 2] = b; di.data[i + 3] = 255;
      // огни городов: только на суше, кучками
      const city = land && !ice && fbm(px * 9 + 1, pz * 9 + py * 4, 3) > 0.6 && hash2(x, y) > 0.55;
      const c = city ? 180 + hash2(x + 3, y) * 75 : 0;
      ni.data[i] = c; ni.data[i + 1] = c * 0.78; ni.data[i + 2] = c * 0.42; ni.data[i + 3] = 255;
      // очаги пост-андрогенных бедствий — пятна, которые пульсируют красным
      const rv = land && fbm(px * 3.5 + 20, pz * 3.5 + py * 2, 3) > 0.62 ? 255 : 0;
      ri.data[i] = rv; ri.data[i + 1] = rv * 0.15; ri.data[i + 2] = rv * 0.1; ri.data[i + 3] = 255;
    }
  }
  dg.putImageData(di, 0, 0); ng.putImageData(ni, 0, 0); rg.putImageData(ri, 0, 0);
  const T = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearFilter; return t; };
  // облака
  const cl = document.createElement('canvas'); cl.width = W; cl.height = H; const cg = cl.getContext('2d'); const ci = cg.createImageData(W, H);
  for (let y = 0; y < H; y++) { const lat = (0.5 - y / H) * Math.PI; for (let x = 0; x < W; x++) { const lon = (x / W) * Math.PI * 2; const px = Math.cos(lat) * Math.cos(lon), py = Math.sin(lat), pz = Math.cos(lat) * Math.sin(lon); const v = fbm(px * 3 + 40, pz * 3 + py * 2.5, 4); const a = Math.max(0, v - 0.5) * 3.2; const i = (y * W + x) * 4; ci.data[i] = ci.data[i + 1] = ci.data[i + 2] = 235; ci.data[i + 3] = Math.min(255, a * 255); } }
  cg.putImageData(ci, 0, 0);
  return { day: T(day), night: T(night), rot: T(rot), clouds: T(cl) };
}

export class MenuGlobe {
  constructor(canvas, labelsEl) {
    this.cv = canvas; this.labels = labelsEl;
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false });
    this.r.setPixelRatio(1);
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x020306);
    this.cam = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    this.group = new THREE.Group(); this.scene.add(this.group);
    const tx = planetTextures();
    this.light = new THREE.Vector3(-0.6, 0.35, 0.72).normalize();
    this.planetMat = new THREE.ShaderMaterial({
      uniforms: { tDay: { value: tx.day }, tNight: { value: tx.night }, tRot: { value: tx.rot }, uL: { value: this.light }, uT: { value: 0 }, uHolo: { value: 0 }, uRes: { value: new THREE.Vector2(480, 270) } },
      vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position,1.); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform sampler2D tDay, tNight, tRot; uniform vec3 uL; uniform float uT, uHolo; uniform vec2 uRes; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main(){
          if (uHolo > 0.5) {
            // голограмма: суша — тусклая заливка и яркий контур, сетка 15°, кромка; очаги бедствий — рыжие; развёртка и мерцание
            vec3 dc = texture2D(tDay, vUv).rgb;
            float land = step(0.17, dc.r);
            float coast = clamp(fwidth(land), 0.0, 1.0);
            float deep = clamp(fwidth(floor(dc.b * 255.0 / 7.0)), 0.0, 1.0) * (1.0 - land);   // изобаты океана
            float city = step(0.3, texture2D(tNight, vUv).r) * land;
            vec2 f = abs(fract(vUv * vec2(24.0, 12.0) + 0.5) - 0.5);
            float grid = max(1.0 - smoothstep(0.0, 0.05, f.x), 1.0 - smoothstep(0.0, 0.05, f.y));
            float rim = pow(1.0 - max(dot(normalize(vN), vV), 0.0), 2.2);
            float rot = texture2D(tRot, vUv).r * land; float pulse = 0.55 + 0.45 * sin(uT * 1.7 + vUv.x * 40.0);
            float scan = 0.62 + 0.38 * step(0.5, fract(gl_FragCoord.y * 0.5));
            float sweep = exp(-pow((fract(gl_FragCoord.y / uRes.y * 0.8 + uT * 0.11) - 0.5) * 12.0, 2.0));
            float flick = 0.92 + 0.08 * sin(uT * 47.0) * sin(uT * 13.0);
            vec3 c = vec3(0.28, 0.82, 1.0) * (0.05 + land * 0.24 + coast * 1.0 + deep * 0.3 + grid * 0.14 + rim * 0.85 + city * 0.6) + vec3(1.0, 0.42, 0.14) * rot * pulse * 0.55;
            gl_FragColor = vec4(c * scan * flick * (1.0 + sweep * 0.7), 1.0); return;
          }
          float d = dot(normalize(vN), uL); float day = smoothstep(-0.12, 0.25, d);
          vec3 c = texture2D(tDay, vUv).rgb * (0.08 + 1.05 * max(d, 0.0));
          vec3 lights = texture2D(tNight, vUv).rgb * (1.0 - day) * 1.4;
          float rot = texture2D(tRot, vUv).r; float pulse = 0.55 + 0.45 * sin(uT * 1.7 + vUv.x * 40.0);
          vec3 corr = vec3(1.0, 0.16, 0.08) * rot * pulse * (0.35 + 0.9 * (1.0 - day));
          float rim = pow(1.0 - max(dot(normalize(vN), vV), 0.0), 3.0);
          vec3 atmo = vec3(0.25, 0.55, 1.0) * rim * (0.25 + 0.9 * smoothstep(-0.3, 0.6, d));
          gl_FragColor = vec4(c + lights + corr + atmo, 1.0); }`,
    });
    this.planet = new THREE.Mesh(new THREE.SphereGeometry(R, 64, 40), this.planetMat); this.group.add(this.planet);
    this.clouds = new THREE.Mesh(new THREE.SphereGeometry(R * 1.012, 48, 32), new THREE.MeshLambertMaterial({ map: tx.clouds, transparent: true, opacity: 0.32, depthWrite: false }));
    this.group.add(this.clouds);
    const atmo = new THREE.Mesh(new THREE.SphereGeometry(R * 1.09, 48, 32), new THREE.ShaderMaterial({
      uniforms: { uL: { value: this.light } }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide,
      vertexShader: `varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(mat3(modelMatrix)*normal); vP = (modelMatrix*vec4(position,1.)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: `uniform vec3 uL; varying vec3 vN; varying vec3 vP; void main(){ vec3 v = normalize(cameraPosition - vP); float rim = pow(1.0 - abs(dot(normalize(vN), v)), 2.4); float lit = 0.35 + 0.65 * smoothstep(-0.4, 0.6, dot(normalize(vN), uL)); gl_FragColor = vec4(vec3(0.3,0.6,1.0) * rim * lit * 1.4, rim * lit); }`,
    }));
    this.scene.add(atmo);
    const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.copy(this.light); this.scene.add(sun); this.scene.add(new THREE.AmbientLight(0x223344, 0.6));
    // звёзды
    const sg = new THREE.BufferGeometry(); const sp = new Float32Array(1800 * 3);
    for (let i = 0; i < 1800; i++) { const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(30 + Math.random() * 20); sp.set([v.x, v.y, v.z], i * 3); }
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xaab4c8, size: 0.09, sizeAttenuation: true })); this.scene.add(this.stars);
    // орбиты и спутники
    this.sats = [];
    for (let k = 0; k < 3; k++) {
      const rad = 1.35 + k * 0.22, tilt = [0.35, -0.6, 1.05][k];
      const pts = []; for (let i = 0; i <= 128; i++) { const a = i / 128 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * rad, 0, Math.sin(a) * rad)); }
      const orb = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: 0x5ac8ff, dashSize: 0.04, gapSize: 0.05, transparent: true, opacity: 0.35 }));
      orb.computeLineDistances(); orb.rotation.x = tilt; orb.rotation.z = tilt * 0.4; this.scene.add(orb);
      const sat = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.012, 0.012), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      const blink = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff4030 })); sat.add(blink);
      orb.add(sat); this.sats.push({ sat, blink, rad, sp: 0.18 + k * 0.07, ph: k * 2 });
    }
    // метки зон
    this.marks = {};
    for (const id of ZONE_IDS) {
      const [la, lo] = GEO[id];
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshBasicMaterial({ color: 0x8adfff }));
      m.position.copy(ll(la, lo, R * 1.005)); this.planet.add(m);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.018, 0.024, 16), new THREE.MeshBasicMaterial({ color: 0x8adfff, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
      ring.position.copy(ll(la, lo, R * 1.006)); ring.lookAt(ll(la, lo, 2)); this.planet.add(ring);
      const el = document.createElement('div'); el.className = 'gmark'; el.textContent = ZONES[id].nm; labelsEl.appendChild(el);
      this.marks[id] = { m, ring, el };
    }
    this.arcs = new THREE.Group(); this.planet.add(this.arcs);
    // анимации: intro (прилёт и раскрутка), spin (прокрут при смене маршрута), dive (нырок к стартовой зоне)
    this.spinOff = 0; this.spinFrom = 0; this.spinT = 1; this.spinDur = 1;
    this.introT = 1; this.dive = null; this.drag = null; this.dragVel = 0; this.userLon = 0;
    canvas.addEventListener('pointerdown', (e) => { if (this.dive) return; this.drag = { x: e.clientX, y: e.clientY }; this.dragVel = 0; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => { if (!this.drag) return; const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y; this.drag.x = e.clientX; this.drag.y = e.clientY; this.userLon += dx * 0.35; this.dragVel = dx * 0.35 / 0.016; this.userLat = Math.max(-40, Math.min(40, (this.userLat || 0) + dy * 0.2)); });
    const up = () => { this.drag = null; }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    this.focusLon = -35; this.targetLon = -35; this.focusLat = 30; this.targetLat = 30; this.t = 0; this.running = false; this.route = null;
    this.planet.rotation.y = this.focusLon * Math.PI / 180; this.clouds.rotation.y = this.planet.rotation.y;
    addEventListener('resize', () => this.resize()); this.resize();
  }
  resize() {
    // как и в игре: целое число физических пикселей на пиксель рендера
    const f = pixelFit(this.cv, Math.max(270, Math.round(innerHeight * (devicePixelRatio || 1) / 2)));
    this.r.setPixelRatio(1); this.r.setSize(f.w, f.h, false);
    this.cam.aspect = f.w / f.h; this.cam.updateProjectionMatrix();
    this.planetMat.uniforms.uRes.value.set(f.w, f.h);
  }
  // голограмма терминала (экран навигации) или обычная планета (итоги рейда).
  // view — где центр планеты в кадре у голограммы: { sx, sy — доли от центра экрана к краю (sx > 0 — правее, sy > 0 — выше), z — отдаление камеры }
  setHolo(on, view = null) {
    on = !!on; this.view = on ? view : null; if (this.holo === on) return; this.holo = on;
    this.planetMat.uniforms.uHolo.value = on ? 1 : 0;
    this.clouds.visible = !on; this.stars.visible = !on;
    this.scene.background = new THREE.Color(on ? 0x000000 : 0x020306);
    this.cv.classList.toggle('holo', on); this.labels.classList.toggle('holo', on);
  }
  // маршрут: дуги по большому кругу, по которым бегут огоньки. edges — свои пары [откуда, куда] (дороги от точки высадки);
  // без них — по порядку маршрута; quiet — без прокрута планеты (смена точки высадки на том же экране)
  showRoute(route, edges, quiet = false) {
    this.route = route;
    while (this.arcs.children.length) this.arcs.remove(this.arcs.children[0]);
    for (const id of ZONE_IDS) { const mk = this.marks[id]; const on = route && route.includes(id); mk.m.material.color.set(on ? 0xffb347 : 0x5a7a8a); mk.ring.material.color.set(on ? 0xffb347 : 0x3a5a6a); mk.el.classList.toggle('on', !!on); mk.el.dataset.n = on ? route.indexOf(id) + 1 : ''; }
    if (!route) return;
    this.pulses = [];
    const E = (edges || route.slice(1).map((z, i) => [route[i], z])).filter(([p, q]) => GEO[p] && GEO[q]);
    for (let i = 0; i < E.length; i++) {
      const a = ll(...GEO[E[i][0]]), b = ll(...GEO[E[i][1]]);
      const pts = []; for (let k = 0; k <= 40; k++) { const u = k / 40; const p = a.clone().lerp(b, u).normalize().multiplyScalar(R * (1.01 + Math.sin(Math.PI * u) * 0.08)); pts.push(p); }
      const curve = new THREE.CatmullRomCurve3(pts);
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.85 }));
      line.userData.i = i; line.geometry.setDrawRange(0, 0); this.arcs.add(line);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff0c0 })); this.arcs.add(dot);
      this.pulses.push({ curve, dot, ph: i * 0.3 });
    }
    // повернуть планету к стартовой зоне
    // регион маршрута — лицом к камере: долгота поворотом Y, широта наклоном X
    const c = route.reduce((a, id) => [a[0] + GEO[id][0] / route.length, a[1] + GEO[id][1] / route.length], [0, 0]);
    this.targetLon = near(-c[1], this.focusLon); this.targetLat = c[0] - 8;
    if (!quiet) { this.spinCount = (this.spinCount || 0) + 1; this.spinBy(this.spinCount % 2 ? 360 : -360, 1.6); }
    this.arcGrow = 0;
  }
  // быстрый прокрут планеты с плавным торможением
  spinBy(deg, dur = 1.5) { this.spinFrom = this.spinOff + deg; this.spinOff = this.spinFrom; this.spinT = 0; this.spinDur = dur; }
  // появление: камера влетает издалека, планета раскручивается и тормозит
  intro() { this.introT = 0; this.spinOff = 0; this.spinBy(-540, 2.6); this.userLon = 0; this.userLat = 0; }
  // нырок к стартовой зоне маршрута; onDone — когда экран залит вспышкой
  diveTo(id, onDone) {
    const g = GEO[id] || [30, 20];
    this.targetLon = near(-g[1], this.focusLon); this.targetLat = g[0];
    this.spinFrom = this.spinOff; this.spinT = 0; this.spinDur = 0.9;
    this.userLon = ((this.userLon % 360) + 540) % 360 - 180; this.userLat = 0;
    this.dive = { t: 0, dur: 2.1, onDone, fired: false };
  }
  start() { if (this.running) return; this.running = true; this.dive = null; this.cv.style.display = 'block'; this.labels.style.display = 'block'; let last = performance.now(); const f = (now) => { if (!this.running) return; const dt = Math.min(0.05, (now - last) / 1000); last = now; this.frame(dt); requestAnimationFrame(f); }; requestAnimationFrame(f); }
  stop() { this.running = false; this.cv.style.display = 'none'; this.labels.style.display = 'none'; }
  frame(dt) {
    this.t += dt;
    this.planetMat.uniforms.uT.value = this.t;
    // медленное вращение + доворот к маршруту
    const D = this.dive;
    // планета крутится всегда; на маршруте — медленнее, чтобы дуги успевали читаться
    if (!D) this.targetLon += dt * (this.route ? 5 : 9);
    if (!this.route && !D) this.targetLat = 30;
    // инерция после перетаскивания мышью
    if (!this.drag) { this.userLon += this.dragVel * dt; this.dragVel *= Math.exp(-dt * 2.5); if (D) { this.userLon *= Math.exp(-dt * 5); this.userLat = (this.userLat || 0) * Math.exp(-dt * 5); } else this.userLat = (this.userLat || 0) * Math.exp(-dt * 0.8); }
    const k = D ? 4 : 2.2;
    this.focusLon += (this.targetLon - this.focusLon) * Math.min(1, dt * k);
    this.focusLat += (this.targetLat - this.focusLat) * Math.min(1, dt * k);
    if (this.spinT < 1) { this.spinT = Math.min(1, this.spinT + dt / this.spinDur); this.spinOff = this.spinFrom * (1 - easeOut(this.spinT)); }
    this.introT = Math.min(1, this.introT + dt / 2.6);
    const lon = this.focusLon + this.spinOff + this.userLon, lat = this.focusLat + (this.userLat || 0);
    this.planet.rotation.y = lon * Math.PI / 180;
    this.planet.rotation.x = lat * Math.PI / 180;
    // маршрутные дуги «прорастают»
    if (this.arcGrow != null && this.arcGrow < 1) { this.arcGrow = Math.min(1, this.arcGrow + dt * 0.9); for (const ch of this.arcs.children) if (ch.isLine) ch.geometry.setDrawRange(0, Math.ceil(41 * easeOut(this.arcGrow * 1.4 - (ch.userData.i || 0) * 0.12))); }
    this.clouds.rotation.y = this.planet.rotation.y + this.t * 0.012; this.clouds.rotation.x = this.planet.rotation.x;
    for (const s of this.sats) { const a = this.t * s.sp + s.ph; s.sat.position.set(Math.cos(a) * s.rad, 0, Math.sin(a) * s.rad); s.blink.visible = (this.t * 2 + s.ph) % 1 < 0.2; }
    for (const p of this.pulses || []) { const u = ((this.t * 0.35 + p.ph) % 1); if (!(u >= 0)) continue; p.dot.position.copy(p.curve.getPoint(u)); p.dot.visible = !this.arcGrow || this.arcGrow >= 1; }
    for (const id in this.marks) { const mk = this.marks[id]; const s = 1 + 0.25 * Math.sin(this.t * 3 + id.length); mk.ring.scale.setScalar(s); }
    // камера чуть дышит; планета справа
    const ie = easeOut(this.introT);
    let cx = -1.25 + Math.sin(this.t * 0.07) * 0.05, cy = 0.1 + Math.sin(this.t * 0.05) * 0.04, cz = 5.6 + (1 - ie) * 16, lx = -1.25, ly = 0, fov = 32 + (1 - ie) * 18;
    // голограмма на экране навигации: своё место в кадре (над кнопкой или справа от карточек), плавно
    const V = this.view, th = Math.tan(16 * Math.PI / 180);
    if (V) {
      this.vk ||= { sx: 1.25 / (5.6 * th * this.cam.aspect), sy: 0, z: 5.6 };
      const k = Math.min(1, dt * 3); for (const a of ['sx', 'sy', 'z']) this.vk[a] += ((V[a] ?? 0) - this.vk[a]) * k;
      const hz = this.vk.z * th; lx = -this.vk.sx * hz * this.cam.aspect; ly = -this.vk.sy * hz;
      cx = lx + Math.sin(this.t * 0.07) * 0.05; cy = 0.1 + ly; cz = this.vk.z + (1 - ie) * 16;
    } else this.vk = null;
    this.group.scale.setScalar(1);
    this.cam.rotation.z = 0;
    if (D) {
      D.t += dt; const u = D.t / D.dur;
      const a = easeInOut(Math.min(1, u / 0.45));         // доворот к зоне и выход в центр кадра
      const b = easeIn(Math.max(0, (u - 0.35) / 0.65));   // падение к поверхности
      cx = cx * (1 - a); lx = lx * (1 - a); cy = cy * (1 - a);
      cz = 5.6 + (1.08 - 5.6) * b - a * 1.2 * (1 - b);
      fov = 32 + b * 38;
      this.cam.rotation.z = b * 0.5;
      this.dimLabels = b > 0.05;
      if (u >= 0.82 && !D.fired) { D.fired = true; if (D.onDone) D.onDone(); }
    } else this.dimLabels = this.introT < 0.75;
    if (this.cam.fov !== fov) { this.cam.fov = fov; this.cam.updateProjectionMatrix(); }
    this.cam.position.set(cx, cy, cz);
    const rz = this.cam.rotation.z; this.cam.lookAt(lx, ly, 0); this.cam.rotateZ(rz);
    this.r.render(this.scene, this.cam);
    // подписи меток
    const v = new THREE.Vector3(), camDir = new THREE.Vector3(); this.cam.getWorldDirection(camDir);
    for (const id in this.marks) {
      const mk = this.marks[id]; mk.m.getWorldPosition(v);
      const facing = v.clone().normalize().dot(this.cam.position.clone().sub(v).normalize()) > 0.15;
      v.project(this.cam);
      mk.el.style.display = facing && !this.dimLabels ? 'block' : 'none';
      mk.el.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px)`;
    }
  }
}
