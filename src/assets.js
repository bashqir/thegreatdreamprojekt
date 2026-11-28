// Загрузка GLB: героиня, андроиды, мебель Kenney, оружие. Всё переводится на PS1-материалы.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ps1ify } from './ps1.js';
import { addDeathKneel } from './poses.js';

export const ASSETS = { girl: null, enemies: {}, furniture: {}, furnSize: {}, weapons: {}, residents: {} };
// + Bastion — Боевая Единица Рассвета (friendly-robots/Bastion, клипы героини перенесены tools/retarget_androids.py)
export const ANDROIDS = ['Ripple', 'Cinder', 'Echo', 'Splice', 'Hush', 'Siren', 'Relay', 'Warden', 'Bastion'];

const loader = new GLTFLoader();
const load = (url) => new Promise((res, rej) => loader.load(url, res, undefined, rej));

function convert(root, extra) {
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false; o.receiveShadow = false;
      if (Array.isArray(o.material)) o.material = o.material.map((m) => ps1ify(m, extra));
      else o.material = ps1ify(o.material, extra);
      if (o.isSkinnedMesh) o.frustumCulled = false;
    }
  });
}
const clipsByName = (anims) => { const m = {}; for (const a of anims) m[a.name.replace(/\.\d+$/, '')] = a; return m; };

export async function loadAll(progress = () => { }) {
  let done = 0; const total = 3 + ANDROIDS.length;
  const tick = (n) => progress(++done / total, n);
  // Санко с лицом для диалогов (dialogue-faces/Sanko.glb — та же модель + материал лица); если нет — обычная
  let girl; try { girl = await load('assets/dialogue-faces/Sanko.glb'); } catch (e) { girl = await load('assets/hooded_girl.glb'); } convert(girl.scene); ASSETS.girl = { scene: girl.scene, clips: clipsByName(girl.animations) }; addDeathKneel(ASSETS.girl); tick('героиня');
  // робот-собака врагов — модель Клёпы (friendly-robots/Rivet → assets/enemies/Hound.glb); анимация — в коде (enemies.js dogPose)
  try { const g = await load('assets/enemies/Hound.glb'); convert(g.scene); ASSETS.dog = { scene: g.scene, clips: clipsByName(g.animations) }; } catch (e) { console.warn('dog', e); }
  await Promise.all(ANDROIDS.map(async (n) => {
    try { const g = await load(`assets/enemies/${n}.glb`); convert(g.scene); ASSETS.enemies[n] = { scene: g.scene, clips: clipsByName(g.animations) }; } catch (e) { console.warn('enemy', n, e); }
    tick(n);
  }));
  // жильцы Убежища: Фитиль (Wick), Латка (Patch) и Док (Doc) собраны на скелете Искры (Cinder) — берём её анимации; лицо — dialogue-faces
  for (const nm of ['Wick', 'Patch', 'Doc']) {
    try { const g = await load(`assets/dialogue-faces/${nm}.glb`); convert(g.scene); if (ASSETS.enemies.Cinder) ASSETS.residents[nm] = { scene: g.scene, clips: ASSETS.enemies.Cinder.clips }; } catch (e) { console.warn(nm, e); }
  }
  // Шустрила — модель Моры (FF/mora): скелет свой, клип один — Mora_Idle, он и есть «Idle»
  try { const g = await load('assets/dialogue-faces/Mora.glb'); convert(g.scene); const c = clipsByName(g.animations); ASSETS.residents.Mora = { scene: g.scene, clips: c.Mora_Idle ? { Idle: c.Mora_Idle } : c }; } catch (e) { console.warn('Mora', e); }
  const furn = await load('assets/furniture.glb');
  // мебель Kenney — плоские цвета; добавляем «зерно», чтобы PS1-фильтр было на чём показать
  for (const child of furn.scene.children) {
    convert(child, { detail: 'noise' });
    child.position.set(0, 0, 0); child.rotation.set(0, 0, 0);
    const bb = new THREE.Box3().setFromObject(child); const s = bb.getSize(new THREE.Vector3());
    ASSETS.furniture[child.name] = child; ASSETS.furnSize[child.name] = s;
  }
  // машины Quaternius (Cars Bundle, CC0) — те же «мебельные» узлы: pivot — центр низа, длина вдоль Z
  try {
    const cars = await load('assets/cars.glb');
    for (const child of [...cars.scene.children]) { convert(child, { detail: 'noise' }); child.position.set(0, 0, 0); child.rotation.set(0, 0, 0); const bb = new THREE.Box3().setFromObject(child); ASSETS.furniture[child.name] = child; ASSETS.furnSize[child.name] = bb.getSize(new THREE.Vector3()); }
  } catch (e) { console.warn('cars.glb', e); }
  // мастерская (tools/build_workshop.py): готовые модели с Poly Pizza + свои; те же «мебельные» узлы — центр низа, лицом в +Z
  try {
    const ws = await load('assets/workshop.glb');
    for (const child of [...ws.scene.children]) { convert(child, { detail: 'noise' }); child.position.set(0, 0, 0); child.rotation.set(0, 0, 0); ASSETS.furniture[child.name] = child; ASSETS.furnSize[child.name] = new THREE.Box3().setFromObject(child).getSize(new THREE.Vector3()); }
  } catch (e) { console.warn('workshop.glb', e); }
  tick('мебель');
  const w = await load('assets/weapons.glb');
  for (const child of w.scene.children) { convert(child); ASSETS.weapons[child.name] = child; }
  const gg = await load('assets/guns.glb');
  ASSETS.guns = {};
  for (const child of gg.scene.children) { convert(child); child.position.set(0, 0, 0); ASSETS.guns[child.name] = child; }
  tick('оружие');
}

// экземпляр мебели (общая геометрия, свой Object3D)
export function furniture(name) {
  const src = ASSETS.furniture[name];
  if (!src) return null;
  return src.clone(true);
}
