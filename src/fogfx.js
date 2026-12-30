// Дымка только у границ отрисовки (решение автора): вблизи видно ясно, к краю — мгла на улице
// и тьма в помещениях; она прячет края комнат. Парящие клубы и пелена над землёй выключены
// (портили вид локаций) — код оставлен, включаются полями puffs/ground в MIST. Пепел — на улице.
import * as THREE from 'three';
import { W } from './state.js';
import { fbm } from './util.js';

// цвет и дальность дымки по зонам: улица — светлая молочная, внутри — тёмная пыль
export const MIST = {
  forest: { col: 0x7c8478, near: 12, far: 34, ash: 0.5, puffs: 0 },
  town: { col: 0x8e8a84, near: 12, far: 34, ash: 1, puffs: 0 },
  construction: { col: 0x9a917f, near: 13, far: 36, ash: 0.8, puffs: 0 },
  highway: { col: 0x8c8a88, near: 14, far: 38, ash: 1, puffs: 0 },
  port: { col: 0x7e8892, near: 12, far: 35, ash: 0.4, puffs: 0 },
  skyscraper: { col: 0x8a8c90, near: 13, far: 36, ash: 1, puffs: 0 },
  bunker: { col: 0x14160f, near: 7, far: 26, ash: 0, puffs: 0, dark: true },
  office: { col: 0x1a1c1e, near: 8, far: 28, ash: 0, puffs: 0, dark: true },
  metro: { col: 0x101214, near: 7, far: 27, ash: 0, puffs: 0, dark: true },
  mall: { col: 0x1c1a18, near: 8, far: 30, ash: 0, puffs: 0, dark: true },
};
let F = null;
function puffTexture() {
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'), im = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x / S - 0.5, dy = y / S - 0.5, r = Math.sqrt(dx * dx + dy * dy) * 2;
    const n = fbm(x / 22 + 3, y / 22 + 7, 4);
    const a = Math.max(0, 1 - r) ** 1.6 * (0.35 + n * 0.9);
    const i = (y * S + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = Math.min(255, a * 255);
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function groundTexture() {
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'), im = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    // бесшовный шум: усредняем со сдвигами
    const n = fbm(x / 18, y / 18, 4) * 0.5 + fbm((x + S) / 18, y / 18, 4) * 0.25 + fbm(x / 18, (y + S) / 18, 4) * 0.25;
    const a = Math.max(0, n - 0.38) * 1.6;
    const i = (y * S + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = Math.min(255, a * 255);
  }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 5); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function initMist(scene) {
  const tex = puffTexture();
  const puffs = [];
  for (let i = 0; i < 46; i++) {
    const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0, color: 0xffffff, fog: true, rotation: Math.random() * 6.28 });
    const s = new THREE.Sprite(m); s.visible = false; scene.add(s);
    puffs.push({ s, a: 0, life: 0, spin: (Math.random() - 0.5) * 0.05 });
  }
  const gt = groundTexture();
  const ground = [0, 1].map((k) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), new THREE.MeshBasicMaterial({ map: k ? gt.clone() : gt, transparent: true, depthWrite: false, opacity: 0.4, fog: true, color: 0xffffff }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.25 + k * 0.45; m.renderOrder = 2; scene.add(m); return m;
  });
  ground[1].material.map.repeat.set(3.3, 3.3); ground[1].material.map.needsUpdate = true;
  // пепел
  const N = 700, pos = new Float32Array(N * 3), ph = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 34; pos[i * 3 + 1] = Math.random() * 12; pos[i * 3 + 2] = (Math.random() - 0.5) * 34; ph[i] = Math.random() * 6.28; }
  const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const ash = new THREE.Points(ag, new THREE.PointsMaterial({ color: 0xbab6ae, size: 0.034, sizeAttenuation: true, transparent: true, opacity: 0.7, depthWrite: false, fog: true }));
  ash.frustumCulled = false; scene.add(ash);
  F = { puffs, ground, ash, ph, cfg: MIST.town, t: 0, wind: new THREE.Vector3(0.35, 0, 0.12), center: new THREE.Vector3() };
}
// вызвать после настройки света комнаты
export function applyMist(room, zoneId) {
  if (!F) return;
  const c = room.cell?.tplName === 'pro_road'
    ? { col: 0x45536f, near: 15, far: 85, ash: 0, puffs: 0 }
    : MIST[zoneId] || MIST.town;
  const indoorRoom = room.indoor;
  const k = 1 / (W.fogK || 1);
  // помещение в уличной зоне — темнее и ближе, но без молочной дымки
  const dark = c.dark || indoorRoom;
  const col = new THREE.Color(dark && !c.dark ? 0x16171a : c.col);
  W.scene.fog.color.copy(col);
  // помещение в уличной зоне: тьма с 7 м; тёмные зоны — по своей таблице
  W.scene.fog.near = (dark && !c.dark ? 7 : c.near) * k;
  W.scene.fog.far = (dark && !c.dark ? 24 : c.far) * k * (room.dark ? 0.7 : 1) * (room.cell?.big ? 1.12 : 1);
  // своя дальность тумана из редактора: ближняя граница — в той же пропорции, что у зоны
  if (room.fogFar > 0) { const r = W.scene.fog.near / Math.max(1, W.scene.fog.far); W.scene.fog.far = room.fogFar * k; W.scene.fog.near = W.scene.fog.far * r; }
  // камера видит чуть дальше тумана (иначе на больших картах дальние дома обрезаются)
    if(room.cell.panorama){
      W.scene.fog.color.set(0x42435c);
      W.scene.fog.near=26;W.scene.fog.far=106;
    }
  if (W.camera) { const cf = Math.max(140, W.scene.fog.far + 40); if (W.camera.far !== cf) { W.camera.far = cf; W.camera.updateProjectionMatrix(); } }
  W.renderer.setClearColor(col);
  F.cfg = c; F.dark = dark; F.col = col;
  const puffCol = dark ? new THREE.Color(0x3a3a38).lerp(col, 0.3) : col.clone().lerp(new THREE.Color(0xffffff), 0.35);
  F.nPuffs = Math.min(F.puffs.length, Math.round(F.puffs.length * 0.85 * (dark ? c.puffs * 0.6 : c.puffs) * (W.fogK && W.fogK < 1 ? 0.6 : 1)));
  F.puffs.forEach((p, i) => { p.s.material.color.copy(puffCol); p.s.visible = i < F.nPuffs; p.a = 0; p.life = 0; p.s.material.opacity = 0; });
  F.ground.forEach((g, k) => { g.position.y = (room.below ? -room.below : 0) + 0.25 + k * 0.45; });
  for (const g of F.ground) { g.visible = !!c.ground && (!dark || zoneId === 'metro' || zoneId === 'bunker'); g.material.color.copy(dark ? new THREE.Color(0x4a4a48) : puffCol); g.material.opacity = dark ? 0.18 : 0.38; }
  F.ash.visible = !indoorRoom && c.ash > 0; F.ash.material.opacity = 0.85 * c.ash;
  F.reset = true;
}
const V = new THREE.Vector3();
function respawn(p, around, far) {
  const a = Math.random() * Math.PI * 2, r = (far ? 14 : 3) + Math.random() * (far ? 10 : 18);
  p.s.position.set(around.x + Math.cos(a) * r, 0.4 + Math.random() * (F.dark ? 1.6 : 2.6), around.z + Math.sin(a) * r);
  const sz = (F.dark ? 4 : 6) + Math.random() * (F.dark ? 4 : 8);
  p.s.scale.set(sz, sz * (0.45 + Math.random() * 0.25), 1);
  p.a = 0; p.life = 10 + Math.random() * 14; p.max = (F.dark ? 0.12 : 0.22) + Math.random() * (F.dark ? 0.1 : 0.2);
}
export function updateMist(dt, cam) {
  if (!F || !cam) return;
  F.t += dt;
  const ctr = W.player ? W.player.pos : cam.position;
  if (F.reset) { F.reset = false; for (let i = 0; i < F.nPuffs; i++) { respawn(F.puffs[i], ctr, false); F.puffs[i].a = Math.random(); } }
  const wind = F.wind;
  for (let i = 0; i < F.nPuffs; i++) {
    const p = F.puffs[i], s = p.s;
    s.position.addScaledVector(wind, dt * (0.6 + (i % 5) * 0.12));
    s.material.rotation += p.spin * dt;
    p.life -= dt;
    const d = V.copy(s.position).sub(ctr).setY(0).length();
    const camD = s.position.distanceTo(cam.position);
    if (d > 26 || p.life <= 0 && p.a <= 0.01) { respawn(p, ctr, d > 26); continue; }
    const target = p.life > 0 ? 1 : 0;
    p.a += (target - p.a) * Math.min(1, dt * 0.5);
    // вблизи камеры клуб тает, чтобы не закрывал обзор
    const near = Math.min(1, Math.max(0, (camD - 1.5) / 4));
    s.material.opacity = p.a * p.max * near;
  }
  for (let k = 0; k < F.ground.length; k++) {
    const g = F.ground[k]; g.position.x = ctr.x; g.position.z = ctr.z;
    const m = g.material.map; m.offset.x = (ctr.x / 70 * m.repeat.x + F.t * (0.006 + k * 0.004)) % 1; m.offset.y = (-ctr.z / 70 * m.repeat.y + F.t * (0.003 + k * 0.002)) % 1;
  }
  if (F.ash.visible) {
    const a = F.ash.geometry.attributes.position.array, ph = F.ph;
    for (let i = 0; i < ph.length; i++) {
      let x = a[i * 3], y = a[i * 3 + 1], z = a[i * 3 + 2];
      y -= dt * (0.35 + (i % 7) * 0.05); x += Math.sin(F.t * 0.7 + ph[i]) * dt * 0.25 + wind.x * dt * 0.6; z += Math.cos(F.t * 0.5 + ph[i]) * dt * 0.2 + wind.z * dt * 0.6;
      // держим облако пепла вокруг камеры
      if (y < 0) y += 12; if (x - cam.position.x > 17) x -= 34; if (x - cam.position.x < -17) x += 34; if (z - cam.position.z > 17) z -= 34; if (z - cam.position.z < -17) z += 34;
      a[i * 3] = x; a[i * 3 + 1] = y; a[i * 3 + 2] = z;
    }
    F.ash.geometry.attributes.position.needsUpdate = true;
    F.ash.position.y = cam.position.y - 5;
  }
}
