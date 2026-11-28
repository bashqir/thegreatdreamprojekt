// Оружие: таблицы из старой игры (стволы, снаряды, аффиксы, дефекты, редкости) + 3D-модели.
import * as THREE from 'three';
import { ASSETS } from './assets.js';
import { RNG, pick, shuffle } from './util.js';

export const RARITY = {
  common: { t: 0, nm: 'Ширпотреб', col: '#b8b4ac', w: 40 },
  uncommon: { t: 1, nm: 'Ходовой', col: '#5ad06a', w: 25 },
  rare: { t: 2, nm: 'Редкий', col: '#4a9fff', w: 20 },
  epic: { t: 3, nm: 'Эпический', col: '#c8a2ff', w: 10 },
  legend: { t: 4, nm: 'Легендарный', col: '#ffcf5a', w: 5 },
};
export const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legend'];
const PITY = { rare: 7, epic: 12 };
export function rollRarity(run, luck = 0) {
  const P = run.pity || (run.pity = { rare: 0, epic: 0 });
  let forced = null;
  if (P.epic >= PITY.epic) forced = 3; else if (P.rare >= PITY.rare) forced = 2;
  let key;
  if (forced != null) {
    const pool = RARITY_ORDER.slice(forced); let tot = 0; for (const k of pool) tot += RARITY[k].w;
    let r = RNG() * tot; key = pool[pool.length - 1]; for (const k of pool) { r -= RARITY[k].w; if (r <= 0) { key = k; break; } }
  } else {
    const w = RARITY_ORDER.map((k) => RARITY[k].w); const shift = Math.min(w[0] - 5, luck * 50);
    w[0] -= shift; w[3] += shift * 0.6; w[4] += shift * 0.4;
    let tot = 0; for (const x of w) tot += x; let r = RNG() * tot; key = 'legend';
    for (let i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) { key = RARITY_ORDER[i]; break; } }
  }
  const t = RARITY[key].t; P.rare = t >= 2 ? 0 : P.rare + 1; P.epic = t >= 3 ? 0 : P.epic + 1;
  return key;
}
export function rarityFallbackOrder(run, luck) {
  const start = RARITY_ORDER.indexOf(rollRarity(run, luck)); const order = [start];
  for (let d = 1; d < RARITY_ORDER.length; d++) { if (start - d >= 0) order.push(start - d); if (start + d < RARITY_ORDER.length) order.push(start + d); }
  return order.map((i) => RARITY_ORDER[i]);
}

// скорость — м/с (×1.25 к тайлам старой игры), снаряды bullet/rifle/rail — мгновенные с трассером
export const PROJ = {
  bullet: { nm: 'Пулька', spd: 0, dmg: 1, area: 0, weight: 1, col: 0xffe08a, hit: 'spark', hitscan: true },
  rifle: { nm: 'Винт. пуля', spd: 0, dmg: 3, area: 0, weight: 2, col: 0xfff2c0, hit: 'spark', hitscan: true },
  shock: { nm: 'Электроразряд', spd: 34, dmg: 1, area: 0, weight: 0, r: 0.14, col: 0x7fd6ff, hit: 'zap', life: 1.4, electro: true },
  grenade: { nm: 'Граната', spd: 20, dmg: 10, area: 2.6, weight: 9, r: 0.12, col: 0xb8242a, hit: 'boom', life: 5, fuse: 2.0, bounce: 2, grav: 14 },
  fire: { nm: 'Огн. сгусток', spd: 11, dmg: 2, area: 0.8, weight: 4, r: 0.2, col: 0xff7a2a, hit: 'flame', life: 0.55, burn: true },
  rail: { nm: 'Рельс. болт', spd: 0, dmg: 10, area: 0, weight: 9, col: 0xaef0ff, hit: 'spark', hitscan: true, pierce: 99, beam: true },
  rocket: { nm: 'Ракета', spd: 20, dmg: 15, area: 3.0, weight: 15, r: 0.15, col: 0xffb03a, hit: 'boom', life: 5, smoke: true },
  chicken: { nm: 'Курица', spd: 18, dmg: 8, area: 0.9, weight: 8, r: 0.16, col: 0xf0d0a0, hit: 'feathers', life: 5, grav: 9, bounce: 1 },
  bolt: { nm: 'Болт', spd: 60, dmg: 3, area: 0, weight: 2, r: 0.05, col: 0xd8d0c0, hit: 'spark', life: 1.5 },
};
// m — модель: [glb, имя]; grip/sup/muz — доли габарита (u вдоль от приклада к дулу, v снизу вверх)
export const GUNS = {
  epistol: { nm: 'Электропистолетик', proj: 'shock', slot: 'electro', mag: 3, reload: 3.0, mode: 'semi', pellets: 1, spread: 0.03, rate: 6, start: true, m: 'epistol', grip: [.3, .25], sup: [.28, .2], muz: [1, .75], hand: 1, snd: 'rayshot', ro: 'eg_ro', ri: 'eg_ri', draw: 'dw_epistol' },
  eshotgun: { nm: 'Электродробовик', proj: 'shock', slot: 'electro', mag: 5, reload: 3.5, mode: 'semi', pellets: 5, spread: 0.22, rate: 3, m: 'eshotgun', grip: [.33, .25], sup: [.62, .5], muz: [1, .7], snd: 'rayshot', ro: 'eg_ro', ri: 'eg_ri', draw: 'dw_eshotgun' },
  pistol: { nm: 'Пистолет', proj: 'bullet', slot: 'primary', mag: 12, reload: 1.0, mode: 'semi', pellets: 1, spread: 0.025, rate: 5, start: true, m: 'pistol', grip: [.28, .25], sup: [.26, .2], muz: [1, .8], hand: 1, snd: ['pist_f1', 'pist_f2', 'pist_f3', 'pist_f4'], ro: 'bulletout', ri: 'bulletin', draw: 'gun_draw' },
  shotgun: { nm: 'Дробовик', proj: 'bullet', slot: 'primary', mag: 6, reload: 1.8, mode: 'semi', pellets: 7, spread: 0.2, rate: 1.5, m: 'shotgun', grip: [.3, .4], sup: [.62, .55], muz: [1, .8], snd: ['sg_f1', 'sg_f2', 'sg_f3'], ro: 'sg_ro', ri: 'sg_ri', draw: 'dw_shotgun', pump: true },
  smg: { nm: 'Автомат «Оса»', proj: 'bullet', slot: 'primary', mag: 30, reload: 1.4, mode: 'auto', pellets: 1, spread: 0.05, rate: 10, m: 'smg', grip: [.45, .12], sup: [.7, .55], muz: [1, .7], snd: ['osa_f1', 'osa_f2', 'osa_f3'], ro: 'osa_ro', ri: 'osa_ri', draw: 'dw_smg' },
  lmg: { nm: 'Пулемёт «Молотилка»', proj: 'bullet', slot: 'primary', mag: 60, reload: 2.2, mode: 'auto', pellets: 1, spread: 0.08, rate: 11, spinup: true, m: ['weapons', 'rifle', 1.25, true], grip: [.62, .2], sup: [.82, .45], muz: [0, .65], snd: ['osa_f1', 'osa_f2'], ro: 'rifleout', ri: 'riflein', draw: 'dw_carbine' },
  dbl: { nm: 'Двустволка', proj: 'bullet', slot: 'primary', mag: 2, reload: 1.6, mode: 'semi', pellets: 6, spread: 0.2, rate: 3, m: 'dbl', grip: [.33, .45], sup: [.58, .55], muz: [1, .75], snd: ['db_f1', 'db_f2', 'db_f3'], ro: 'db_ro', ri: 'sg_ri', draw: 'dw_shotgun' },
  ricochet: { nm: 'Рикошетница', proj: 'bullet', slot: 'primary', mag: 6, reload: 1.2, mode: 'semi', pellets: 1, spread: 0.03, rate: 4, bounce: 2, m: ['weapons', 'revolver', 1.1], grip: [.28, .3], sup: [.26, .25], muz: [1, .8], hand: 1, snd: ['e_rev1', 'e_rev2', 'e_rev3'], ro: 'bulletout', ri: 'bulletin', draw: 'gun_draw' },
  carbine: { nm: 'Карабин', proj: 'rifle', slot: 'primary', mag: 10, reload: 1.2, mode: 'semi', pellets: 1, spread: 0.012, rate: 4, m: 'carbine', grip: [.47, .22], sup: [.68, .5], muz: [1, .7], snd: 'rifleshot', ro: 'rifleout', ri: 'riflein', draw: 'dw_carbine' },
  xbow: { nm: 'Арбалет-репитёр', proj: 'bolt', slot: 'primary', mag: 8, reload: 1.5, mode: 'semi', pellets: 1, spread: 0.01, rate: 2.5, pierce: 3, m: 'xbow', flip: true, grip: [.35, .3], sup: [.6, .45], muz: [1, .6], snd: 'swoosh', ro: 'rifleout', ri: 'riflein', draw: 'dw_carbine' },
  railgun: { nm: 'Рельсотрон', proj: 'rail', slot: 'primary', mag: 3, reload: 1.8, mode: 'semi', pellets: 1, spread: 0, rate: 1.2, m: 'railgun', grip: [.25, .15], sup: [.55, .45], muz: [1, .6], snd: ['rg_f1', 'rg_f2'], ro: 'rg_ro', ri: 'rg_ri', draw: 'dw_railgun' },
  sniper: { nm: 'Снайперка', proj: 'rail', slot: 'primary', mag: 3, reload: 1.6, mode: 'semi', pellets: 1, spread: 0, rate: 1.0, ads: true, m: ['weapons', 'sniper', .85], grip: [.32, .3], sup: [.55, .5], muz: [1, .65], snd: 'rifleshot', ro: 'rifleout', ri: 'riflein', draw: 'dw_railgun' },
  flamer: { nm: 'Огнемёт', proj: 'fire', slot: 'primary', mag: 0, reload: 0, mode: 'auto', pellets: 1, spread: 0.12, rate: 12, m: 'flamer', grip: [.3, .35], sup: [.6, .45], muz: [1, .6], snd: 'flame_f', draw: 'dw_rocket' },
  rocket: { nm: 'Ракетница', proj: 'rocket', slot: 'primary', mag: 1, reload: 1.5, mode: 'semi', pellets: 1, spread: 0.01, rate: 2, m: 'rocket', grip: [.5, .15], sup: [.72, .35], muz: [1, .6], shoulder: true, snd: 'rocketshot', ro: 'rocketout', ri: 'rocketin', draw: 'dw_rocket' },
  chicken: { nm: 'Куриная «Кудах-3000»', proj: 'chicken', slot: 'primary', mag: 4, reload: 1.8, mode: 'semi', pellets: 1, spread: 0.05, rate: 3, m: 'chicken', grip: [.15, .2], sup: [.5, .45], muz: [1, .6], snd: ['chick0', 'chick1', 'chick2'], ro: 'rocketout', ri: 'rocketin', draw: 'dw_rocket' },
};
export const GUN_RARITY = { smg: 'common', shotgun: 'common', dbl: 'uncommon', carbine: 'uncommon', ricochet: 'uncommon', eshotgun: 'rare', chicken: 'rare', xbow: 'rare', flamer: 'rare', railgun: 'epic', lmg: 'epic', rocket: 'legend', sniper: 'legend' };
for (const id in GUNS) GUNS[id].rr = GUN_RARITY[id] || null;
export const GUN_PRICE = { pistol: 150, smg: 320, shotgun: 340, dbl: 300, ricochet: 380, lmg: 520, carbine: 300, xbow: 420, railgun: 600, sniper: 680, flamer: 440, rocket: 700, chicken: 560, eshotgun: 400 };
export const gunPrice = (id, z) => Math.round((GUN_PRICE[id] || 600) * 1.5 * (1 + 0.15 * (z - 1)) / 10) * 10;
export const dropGunIds = () => Object.keys(GUNS).filter((k) => !GUNS[k].start);

export const AFFIXES = {
  sharp: { nm: 'Заточенный', ds: '+50% урона снаряда' }, fast: { nm: 'Ускоренный', ds: 'скорострельность ×2' },
  wide: { nm: 'Расширенный', ds: '+50% магазина' }, feed: { nm: 'Прямое питание', ds: 'не требует перезарядки — тянет прямо из запаса' },
  akimbo: { nm: 'Акимбо', ds: 'второй ствол: залп ×2, магазин ×2' }, vamp: { nm: 'Кровопийца', ds: 'убитые роняют лечащие сгустки вдвое щедрее' },
  light: { nm: 'Облегчённый', ds: 'патроны тратятся вдвое медленнее' }, choke: { nm: 'Кучность', ds: 'только дробовики: дробь собирается к центру' },
  ap: { nm: 'Бронебойный', ds: 'пробивает на 2 цели больше' }, preda: { nm: 'Хищный', ds: '+12% шанса крита' },
};
export const DEFECTS = {
  cracked: { nm: 'треснувший ствол', ds: '−25% урона' }, sticky: { nm: 'заедающий', ds: '−25% скорострельности' },
  dented: { nm: 'помятый магазин', ds: '−30% магазина' }, jammed: { nm: 'клинящий', ds: '+45% времени перезарядки' },
  loose: { nm: 'разболтанный', ds: '+70% разброса' }, greedy: { nm: 'прожорливый', ds: 'жрёт вдвое больше патронов' },
};
export const MAX_AFFIXES = 3;
export function canAffix(g, id) {
  if (!g || (g.affixes || []).includes(id) || (g.affixes || []).length >= MAX_AFFIXES) return false;
  const d = GUNS[g.id], pr = PROJ[d.proj];
  if (id === 'choke') return d.pellets >= 4;
  if (id === 'feed') return d.mag > 0 && !pr.electro;
  if (id === 'light') return !pr.electro;
  if (id === 'akimbo') return !['rocket', 'chicken'].includes(d.proj) && !d.shoulder;
  return true;
}
export function rollAffix(g) { const b = Object.keys(AFFIXES).filter((a) => canAffix(g, a)); return b.length ? pick(b) : null; }
export function rollDefect(g) { const b = Object.keys(DEFECTS).filter((d) => !(g.defects || []).includes(d)); return b.length ? pick(b) : null; }
export function gunMods(g) {
  const m = { dmg: 1, rate: 1, mag: 1, reload: 1, spread: 1, pierce: 0, crit: 0, ammo: 1, akimbo: false, feed: false, vamp: false };
  if (!g) return m;
  for (const a of g.affixes || []) {
    if (a === 'sharp') m.dmg *= 1.5; if (a === 'fast') m.rate *= 2; if (a === 'wide') m.mag *= 1.5; if (a === 'choke') m.spread *= 0.45;
    if (a === 'ap') m.pierce += 2; if (a === 'preda') m.crit += 0.12; if (a === 'light') m.ammo *= 0.5;
    if (a === 'akimbo') { m.mag *= 2; m.akimbo = true; } if (a === 'feed') m.feed = true; if (a === 'vamp') m.vamp = true;
  }
  for (const d of g.defects || []) {
    if (d === 'cracked') m.dmg *= 0.75; if (d === 'sticky') m.rate *= 0.75; if (d === 'dented') m.mag *= 0.7;
    if (d === 'jammed') m.reload *= 1.45; if (d === 'loose') m.spread *= 1.7; if (d === 'greedy') m.ammo *= 2;
  }
  return m;
}
export function newGun(id) { const d = GUNS[id]; return { id, loaded: d.mag > 0 ? d.mag : 0, reloading: false, reloadT: 0, spin: 0, cd: 0, affixes: [], defects: [], firstShot: true, burst: 0 }; }
export function effMag(p, g) { const d = GUNS[g.id]; if (d.mag <= 0) return 0; let m = d.mag + (d.slot === 'primary' ? (p.magBonus || 0) : 0) + (d.slot === 'electro' ? (p.eMagBonus || 0) : 0); return Math.max(1, Math.round(m * gunMods(g).mag)); }
export function effReload(p, g) { return GUNS[g.id].reload * (GUNS[g.id].slot === 'primary' ? (p.reloadMul || 1) : 1) * gunMods(g).reload; }

// ---------------------------------------------------------------- модель
const box = new THREE.Box3();
export function gunModel(id) {
  const d = GUNS[id];
  let src, scale = 1, flipSrc = !!d.flip, srcFwdPlusZ = false;
  if (Array.isArray(d.m)) {
    const [lib, name, s, plusZ] = d.m; src = ASSETS.weapons[name]; scale = s || 1; srcFwdPlusZ = !!plusZ;
  } else src = ASSETS.guns?.[d.m];
  const holder = new THREE.Group();
  if (!src) { const m = new THREE.Mesh(new THREE.BoxGeometry(.06, .12, .5), new THREE.MeshLambertMaterial({ color: 0x333333 })); holder.add(m); return { obj: holder, info: { grip: new THREE.Vector3(0, -.05, -.1), sup: new THREE.Vector3(0, 0, .1), muz: new THREE.Vector3(0, 0, .25), len: .5 } }; }
  const m = src.clone(true);
  // источники: дуло в -Z glTF (Blender +Y); у xbow наоборот. Приводим к «дуло в +Z».
  const inner = new THREE.Group(); inner.add(m);
  if (!(flipSrc || srcFwdPlusZ)) inner.rotation.y = Math.PI;
  inner.scale.setScalar(scale);
  holder.add(inner);
  holder.updateMatrixWorld(true);
  box.setFromObject(inner);
  const mn = box.min, mx = box.max, sz = box.getSize(new THREE.Vector3());
  const P = (u, v) => new THREE.Vector3((mn.x + mx.x) / 2, mn.y + sz.y * v, mn.z + sz.z * u);
  // muz[0]=0 у M4: значит дуло у противоположного края — у нас уже развёрнуто, берём u=1
  const info = { grip: P(d.grip[0], d.grip[1]), sup: P(d.sup[0], d.sup[1]), muz: P(1, d.muz[1]), len: sz.z, size: sz, bot: -sz.y * d.grip[1], top: sz.y * (1 - d.grip[1]), rear: -sz.z * d.grip[0] };   // bot/top/rear — края корпуса от рукояти (для перезарядки)
  // pivot = рукоять
  inner.position.sub(info.grip);
  info.sup.sub(info.grip); info.muz.sub(info.grip); info.grip.set(0, 0, 0);
  return { obj: holder, info };
}
