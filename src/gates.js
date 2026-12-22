// Переходы между комнатами: как выглядит запертый проход (ворота) и чем обрамлён открытый.
// Один код для игры и редактора — в редакторе видно ровно то, что будет в игре.
import * as THREE from 'three';
import { mat, tessellate } from './ps1.js';

// запертый: '' — как в зоне (в здании рольставня, на улице пелена)
export const GATE_STYLES = [['', 'Как в зоне'], ['shutter', 'Рольставня'], ['elevator','Лифт'], ['bars', 'Решётка'], ['door', 'Стальная дверь'], ['barricade', 'Баррикада'], ['veil', 'Красная пелена'], ['laser', 'Лазерная завеса']];
// открытый: обрамление проёма (поверх стены или кромки)
export const OPEN_STYLES = [['', 'Простой проём'], ['frame', 'Рамка с лампой'], ['elevator','Лифт'], ['gate', 'Распахнутые ворота'], ['arch', 'Арка (подворотня)'], ['neon', 'Неоновая рамка'], ['sign', 'Знак выхода (зелёный)']];
export const FADE_STYLES = ['veil', 'laser'];

// ворота шириной w и высотой h; начало — низ по центру проёма, плоскость — вдоль оси X
// anim: lift — уезжает вверх, slide — в стену, sink — в пол, fade — гаснет
export function gateMesh(style, w, h) {
  const g = new THREE.Group();
  const box = (bw, bh, bd, x, y, tex, col, rz = 0) => { const m = new THREE.Mesh(tessellate(new THREE.BoxGeometry(bw, bh, bd), 3), mat(tex, col)); m.position.set(x, y, 0); m.rotation.z = rz; g.add(m); return m; };
  const glow = (col, op) => { const m = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }); m.userData.fade = op; return m; };
  let anim = 'lift';
  if (style === 'elevator') {
    anim='split';
    for (const sign of [-1,1]) {
      const door=box(w/2-.012,h,.11,sign*w/4,h/2,'metal',0x807d79);
      const inset=box(.046,h,.13,sign*.038,h/2,'metal_dark',0x29262b);
      for(const m of [door,inset]) { m.userData.start=m.position.x; m.userData.sign=sign; }
    }
  } else if (style === 'bars') {
    const n = Math.max(3, Math.round(w / 0.2));
    for (let i = 0; i <= n; i++) box(0.05, h, 0.05, -w / 2 + 0.06 + i * (w - 0.12) / n, h / 2, 'metal_dark', 0x8a8c8e);
    for (const y of [0.2, h / 2, h - 0.12]) box(w, 0.08, 0.08, 0, y, 'metal_dark', 0x5a5c5e);
  } else if (style === 'door') {
    anim = 'slide';
    box(w, h, 0.12, 0, h / 2, 'metal', 0x8a8e92);
    box(w * 0.96, 0.22, 0.14, 0, h * 0.32, null, 0xc8a020);                     // жёлтая полоса
    box(0.08, 0.5, 0.16, w / 2 - 0.25, h * 0.48, 'metal_dark', 0x3a3c3e);       // ручка-засов
  } else if (style === 'barricade') {
    anim = 'sink';
    const n = Math.max(3, Math.round(h / 0.45));
    for (let i = 0; i < n; i++) box(w + 0.3, 0.22, 0.09, 0, 0.3 + i * (h - 0.5) / (n - 1), 'wood', i % 2 ? 0x8a7050 : 0xa08060, (i % 3 - 1) * 0.06);
    for (const k of [-1, 1]) box(0.14, h + 0.2, 0.14, k * (w / 2 - 0.15), h / 2, 'wood_dark', 0xffffff, k * 0.05);
    for (const k of [-1, 1]) box(Math.hypot(w, h) * 0.9, 0.18, 0.08, 0, h / 2, 'wood', 0x9a7a58, k * Math.atan2(h, w));
  } else if (style === 'veil') {
    anim = 'fade';
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.6, h + 0.5), glow(0xff3a2a, 0.35)); m.position.y = (h + 0.5) / 2; g.add(m);
  } else if (style === 'laser') {
    anim = 'fade';
    for (const k of [-1, 1]) { const p = box(0.16, h, 0.16, k * (w / 2 + 0.08), h / 2, 'metal_dark', 0x4a4c4e); p.userData.keep = true; }
    const mb = glow(0xff2a3a, 0.85);
    for (let y = 0.25; y < h - 0.1; y += 0.3) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.025, 0.025), mb); b.position.y = y; g.add(b); }
    const haze = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glow(0xff2a3a, 0.08)); haze.position.y = h / 2; g.add(haze);
  } else {
    box(w, h, 0.1, 0, h / 2, 'corrugated', 0x9a9a90);
  }
  return { obj: g, anim };
}
// кадр анимации: g.t — 0 заперто … 1 открыто
export function gateAnim(g, time = 0) {
  // y0 — низ проёма (дверь на высоте)
  const t = g.t, o = g.obj, y0 = g.y0 || 0;
  if (g.anim === 'split') {
    const k=t*t*(3-2*t);
    for(const part of o.children) part.position.x=part.userData.start+part.userData.sign*(g.W/2+.05)*k;
    o.visible=t<.999;
  } else if (g.anim === 'lift') { o.position.y = y0 + t * (g.H + 0.05); o.visible = g.indoor || t < 0.97; }
  else if (g.anim === 'sink') { o.position.y = y0 - t * (g.H + 0.15); o.visible = t < 0.97; }
  else if (g.anim === 'slide') { const d = t * (g.W + 0.05); o.position.set(g.x + (g.ry ? 0 : d), y0, g.z + (g.ry ? -d : 0)); o.visible = g.indoor || t < 0.97; }
  else {
    // гаснет только свечение; стойки лазерной завесы остаются у проёма
    o.traverse((m) => { const f = m.material && m.material.userData.fade; if (f != null) { m.visible = t < 0.95; m.material.opacity = (1 - t) * f * (0.85 + Math.sin(time * 8) * 0.15); } });
  }
}
// стиль запертых ворот с учётом «как в зоне»
export const gateStyle = (D, indoor, toBuilding) => D.closed || (D.open==='elevator' ? 'elevator' : '') || (indoor || toBuilding ? 'shutter' : 'veil');
