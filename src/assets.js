// Загрузка GLB: героиня, андроиды, мебель Kenney, оружие. Всё переводится на PS1-материалы.
import * as THREE from 'three';
import { loadDevices } from './hackmodels.js';
import { loadMultitool } from './multitool.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ps1ify } from './ps1.js';
import { addDeathKneel } from './poses.js';
import { loadAtlases } from './atlas.js';
import { clubMats } from './club.js';

export const ASSETS = { girl: null, enemies: {}, furniture: {}, furnSize: {}, weapons: {}, residents: {} };
// модель гранаты: около 13 см в высоту, центр — в середине корпуса
export function grenadeMesh() {
  const g = new THREE.Group(), m = ASSETS.grenade.clone(true); const b = new THREE.Box3().setFromObject(m), s = 0.13 / Math.max(0.01, b.max.y - b.min.y);
  m.scale.setScalar(s); m.position.copy(b.getCenter(new THREE.Vector3()).multiplyScalar(-s)); g.add(m); g.userData.model = true; return g;
}
// + Bastion — Боевая Единица Рассвета (friendly-robots/Bastion, клипы героини перенесены tools/retarget_androids.py)
export const ANDROIDS = ['Ripple', 'Cinder', 'Echo', 'Splice', 'Hush', 'Siren', 'Relay', 'Warden', 'Bastion', 'Granit'];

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
// перенос клипов Санко (tools/retarget_androids.py) портит сдвиг таза там, где тело сильно поворачивается (падение, кувырок):
// у Канны тело уходило под пол. Сдвиг таза таких клипов берём у Санко, в масштабе роста по клипу Idle
function fixHips(clips, src) {
  const hp = (c) => c && c.tracks.find((t) => t.name === 'hips.position');
  const ki = hp(clips.Idle), si = hp(src.Idle); if (!ki || !si || !si.values[1]) return;
  const k = ki.values[1] / si.values[1], off = [ki.values[0] - si.values[0] * k, 0, ki.values[2] - si.values[2] * k];
  for (const n of Object.keys(clips)) {
    const kt = hp(clips[n]), st = hp(src[n]); if (!kt || !st || kt.values.length !== st.values.length) continue;
    let bad = false; for (let i = 0; i < kt.values.length && !bad; i++) bad = Math.abs(kt.values[i] - (st.values[i] * k + off[i % 3])) > 0.05;
    if (bad) for (let i = 0; i < kt.values.length; i++) kt.values[i] = st.values[i] * k + off[i % 3];
  }
}

export async function loadAll(progress = () => { }) {
  let done = 0; const total = 3 + ANDROIDS.length;
  const tick = (n) => progress(++done / total, n);
  // атласы постеров, этикеток и метро (atlas.js) — до первой комнаты
  await loadAtlases();
  // Санко с лицом для диалогов (dialogue-faces/Sanko.glb — та же модель + материал лица); если нет — обычная
  let girl; try { girl = await load('assets/dialogue-faces/Sanko.glb'); } catch (e) { girl = await load('assets/hooded_girl.glb'); } convert(girl.scene); ASSETS.girl = { scene: girl.scene, clips: clipsByName(girl.animations) }; addDeathKneel(ASSETS.girl); tick('героиня');
  try {
    const printer=await load('assets/enemies/K07.glb');
    convert(printer.scene);ASSETS.printer=printer.scene;
  } catch(e) { console.warn('K07',e); }
  try {
    const city=await load('assets/enemies/CityRig.glb');
    convert(city.scene);ASSETS.cityWing=city.scene;
  } catch(e) { console.warn('CityRig',e); }
  try {
    const guard=await load('assets/enemies/Guardian.glb');
    convert(guard.scene); ASSETS.guardian=guard.scene;
  } catch(e) { console.warn('Guardian',e); }
  // робот-собака врагов — модель Клёпы (friendly-robots/Rivet → assets/enemies/Hound.glb); анимация — в коде (enemies.js dogPose)
  try { const g = await load('assets/enemies/Hound.glb'); convert(g.scene); ASSETS.dog = { scene: g.scene, clips: clipsByName(g.animations) }; } catch (e) { console.warn('dog', e); }
  // дрон «Оса» — модель Шмеля (field-units/Bumble, решение автора 2026-12-01); винты крутит родной клип Bumble_Hover
  try { const g = await load('assets/enemies/Bumble.glb'); convert(g.scene); ASSETS.drone = { scene: g.scene, clips: g.animations }; } catch (e) { console.warn('drone', e); }
  // турель и граната — модели автора (FF/turret.zip, FF/grenade.zip, 2026-12-02)
  try { const g = await load('assets/enemies/Turret.glb'); convert(g.scene); ASSETS.turret = g.scene; } catch (e) { console.warn('turret', e); }
  try { const g = await load('assets/shaker.glb'); convert(g.scene); ASSETS.shaker = g.scene; } catch (e) { console.warn('shaker', e); }
  [ASSETS.multitool] = await Promise.all([loadMultitool(),loadDevices(loader)]);
  try { const g = await load('assets/grenade.glb'); convert(g.scene); ASSETS.grenade = g.scene; } catch (e) { console.warn('grenade', e); }
  await Promise.all(ANDROIDS.map(async (n) => {
    try { const g = await load(`assets/enemies/${n}.glb`); convert(g.scene); ASSETS.enemies[n] = { scene: g.scene, clips: clipsByName(g.animations) }; } catch (e) { console.warn('enemy', n, e); }
    tick(n);
  }));
  // жильцы Убежища: Фитиль (Wick), Латка (Patch) и Док (Doc) собраны на скелете Искры (Cinder) — берём её анимации; лицо — dialogue-faces
  for (const nm of ['Wick', 'Patch', 'Doc']) {
    try { const g = await load(`assets/dialogue-faces/${nm}.glb`); convert(g.scene); if (ASSETS.enemies.Cinder) ASSETS.residents[nm] = { scene: g.scene, clips: ASSETS.enemies.Cinder.clips }; } catch (e) { console.warn(nm, e); }
  }
  // клуб INSOMNIA (crowd.js): посетители Луна и Гвоздь (friendly-robots, скелет Искры — её клипы и свой жест)
  // и бармен — девушка-медик (FF/model1_ps1, tools/rig_medic.py: скелет и клипы Санко, лицо для диалогов)
  for (const nm of ['Luna', 'Gvozd']) {
    try { const g = await load(`assets/npc/${nm}.glb`); convert(g.scene); if (ASSETS.enemies.Cinder) ASSETS.residents[nm] = { scene: g.scene, clips: { ...ASSETS.enemies.Cinder.clips, ...clipsByName(g.animations) } }; } catch (e) { console.warn(nm, e); }
  }
  try { const g = await load('assets/dialogue-faces/Medic.glb'); convert(g.scene); ASSETS.residents.Medic = { scene: g.scene, clips: clipsByName(g.animations) }; } catch (e) { console.warn('Medic', e); }
  try {
    const g=await load('assets/dialogue-faces/Jackie.glb');
    convert(g.scene); ASSETS.residents.Jackie={scene:g.scene,clips:clipsByName(g.animations)};
  } catch(e) { ASSETS.residents.Jackie=ASSETS.residents.Medic; console.warn('Jackie',e); }
  // Шустрила — модель Моры (FF/mora). Стойка своя (Mora_Idle), остальные клипы (ходьба, бег, разговор) — Санко, перенесены tools/retarget_androids.py
  try { const g = await load('assets/dialogue-faces/Mora.glb'); convert(g.scene); const c = clipsByName(g.animations); if (c.Mora_Idle) { c.Idle = c.Mora_Idle; delete c.Mora_Idle; } ASSETS.residents.Mora = { scene: g.scene, clips: c }; } catch (e) { console.warn('Mora', e); }
  // спутницы: Канна (heart-twin, лицо из dialogue-faces, анимации Санко через tools/retarget_androids.py), молот и базука (heart-twin/props).
  // В Убежище она жилица на той же модели
  ASSETS.companions = {};
  try {
    const g = await load('assets/companions/Kanna.glb'); convert(g.scene); const clips = clipsByName(g.animations); fixHips(clips, ASSETS.girl.clips);
    const prop = async (n) => { try { const q = await load(`assets/companions/${n}.glb`); convert(q.scene); return q.scene; } catch (e) { console.warn(n, e); return null; } };
    ASSETS.companions.Kanna = { scene: g.scene, clips, hammer: await prop('RoseHammer'), bazooka: await prop('RoseBazooka') };
    ASSETS.residents.Kanna = { scene: g.scene, clips };
  } catch (e) { console.warn('Kanna', e); }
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
  // клуб INSOMNIA (tools/build_club.py): светящиеся glow_* и экраны screen_* заменяет club.js; узлы — центр низа, лицом в +Z
  try {
    const cl = await load('assets/club.glb');
    for (const child of [...cl.scene.children]) { convert(child, { detail: 'noise' }); clubMats(child); child.position.set(0, 0, 0); child.rotation.set(0, 0, 0); ASSETS.furniture[child.name] = child; ASSETS.furnSize[child.name] = new THREE.Box3().setFromObject(child).getSize(new THREE.Vector3()); }
  } catch (e) { console.warn('club.glb', e); }
  // стойка диджея — модель автора (docs/club_insomnia.md): лицом в +Z, в метрах. Опору ставим в центр низа сами.
  try {
    const dj = await load('assets/club/dj_booth.glb'), root = new THREE.Group(); root.name = 'club_dj_booth';
    convert(dj.scene); clubMats(dj.scene); root.add(dj.scene);
    const bb = new THREE.Box3().setFromObject(root), c = bb.getCenter(new THREE.Vector3());
    dj.scene.position.set(-c.x, -bb.min.y, -c.z);
    ASSETS.furniture.club_dj_booth = root; ASSETS.furnSize.club_dj_booth = bb.getSize(new THREE.Vector3());
  } catch (e) { console.warn('dj_booth.glb', e); }
  try {
    const dj = await load('assets/club/dj.glb');
    convert(dj.scene); ASSETS.clubDJ = dj.scene;
  } catch (e) { console.warn('club/dj.glb', e); }
  tick('мебель');
  const w = await load('assets/weapons.glb');
  for (const child of w.scene.children) { convert(child); ASSETS.weapons[child.name] = child; }
  const gg = await load('assets/guns.glb');
  ASSETS.guns = {};
  for (const child of gg.scene.children) { convert(child); child.position.set(0, 0, 0); ASSETS.guns[child.name] = child; }
  // стволы автора из Blockbench (tools/convert_author_guns.py): Vanquish
  try { const ga = await load('assets/guns_author.glb'); for (const child of [...ga.scene.children]) { convert(child); child.position.set(0, 0, 0); ASSETS.guns[child.name] = child; } } catch (e) { console.warn('guns_author.glb', e); }
  const custom = await load('assets/civar_katana.glb');
  convert(custom.scene);
  ASSETS.guns.civar = custom.scene.getObjectByName('civar');
  const bird = await load('assets/vertibird.glb');
  convert(bird.scene);
  ASSETS.vertibird = bird.scene.getObjectByName('vertibird');
  // Маска по красному каналу уже выбранного PS1-текселя корпуса.
  const hull = ASSETS.vertibird.getObjectByName('hull').material;
  const basePatch = hull.onBeforeCompile;
  hull.onBeforeCompile = function(shader, renderer) {
    basePatch.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      float redPanel = smoothstep(0.055, 0.19, diffuseColor.r - max(diffuseColor.g, diffuseColor.b));
      totalEmissiveRadiance += diffuseColor.rgb * 0.18 + vec3(0.88, 0.014, 0.004) * redPanel;`);
  };
  hull.customProgramCacheKey = () => 'ps1-vertibird';
  const pipe=await load('assets/pipegun.glb');
  convert(pipe.scene);
  ASSETS.guns.pipegun=pipe.scene.getObjectByName('pipegun');
  const arms=await load('assets/sidearms.glb');
  convert(arms.scene);
  for(const id of ['pistol','epistol']) ASSETS.guns[id]=arms.scene.getObjectByName(id);
  const [shotgun,dbl,lmg]=await Promise.all([load('assets/shotgun.glb'),load('assets/dbl.glb'),load('assets/lmg.glb')]);
  convert(lmg.scene);
  ASSETS.guns.lmg=lmg.scene.getObjectByName('lmg');
  convert(dbl.scene);
  ASSETS.guns.dbl=dbl.scene.getObjectByName('dbl');
  convert(shotgun.scene);
  ASSETS.guns.shotgun=shotgun.scene.getObjectByName('shotgun');
  const carbine=await load('assets/carbine.glb');
  convert(carbine.scene);
  ASSETS.guns.carbine=carbine.scene.getObjectByName('carbine');
  const electric=await load('assets/electric.glb');
  convert(electric.scene);
  for(const id of ['railgun','eshotgun']) ASSETS.guns[id]=electric.scene.getObjectByName(id);
  ASSETS.cyberkatana = custom.scene.getObjectByName('cyberkatana');
  tick('оружие');
}

// экземпляр мебели (общая геометрия, свой Object3D)
export function furniture(name) {
  const src = ASSETS.furniture[name];
  if (!src) return null;
  return src.clone(true);
}
