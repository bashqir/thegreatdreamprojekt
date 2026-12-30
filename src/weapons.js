// Оружие: таблицы из старой игры (стволы, снаряды, аффиксы, дефекты, редкости) + 3D-модели.
import * as THREE from 'three';
import { setupLMG } from './lmg.js';
import { setupM3 } from './pump.js';
import { sidearm } from './sidearms.js';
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
  civilian: { nm: 'CivAR', spd: 0, dmg: 2, area: 0, weight: 2, hitscan: true, col: 0xffe08a, hit: 'spark', life: 1 },
  bullet: { nm: 'Пулька', spd: 0, dmg: 1, area: 0, weight: 1, col: 0xffe08a, hit: 'spark', hitscan: true },
  rifle: { nm: 'Винт. пуля', spd: 0, dmg: 3, area: 0, weight: 2, col: 0xfff2c0, hit: 'spark', hitscan: true },
  shock: { nm: 'Электроразряд', spd: 34, dmg: 1, area: 0, weight: 0, r: 0.14, col: 0x7fd6ff, hit: 'zap', life: 1.4, electro: true },
  grenade: { nm: 'Граната', spd: 20, dmg: 10, area: 2.6, weight: 9, r: 0.12, col: 0xb8242a, hit: 'boom', life: 5, fuse: 2.0, bounce: 2, grav: 14 },
  fire: { nm: 'Огн. сгусток', spd: 11, dmg: 2, area: 0.8, weight: 4, r: 0.2, col: 0xff7a2a, hit: 'flame', life: 0.55, burn: true },
  rail: { nm: 'Рельс. болт', spd: 0, dmg: 10, area: 0, weight: 9, col: 0xaef0ff, hit: 'spark', hitscan: true, pierce: 99, beam: true },
  rocket: { nm: 'Ракета', spd: 20, dmg: 15, area: 3.0, weight: 15, r: 0.15, col: 0xffb03a, hit: 'boom', life: 5, smoke: true },
  chicken: { nm: 'Курица', spd: 18, dmg: 8, area: 0.9, weight: 8, r: 0.16, col: 0xf0d0a0, hit: 'feathers', life: 5, grav: 9, bounce: 1 },
  bolt: { nm: 'Болт', spd: 60, dmg: 3, area: 0, weight: 2, r: 0.05, col: 0xd8d0c0, hit: 'spark', life: 1.5 },
  // тяжёлая пуля «Vanquish»: втрое с лишним сильнее пистолетной, патронов из запаса берёт вдвое больше
  magnum: { nm: 'Тяжёлая пуля', spd: 0, dmg: 3.5, area: 0, weight: 2, col: 0xffd890, hit: 'spark', hitscan: true },
};
// m — модель: [glb, имя]; grip/sup/muz — доли габарита (u вдоль от приклада к дулу, v снизу вверх)
export const GUNS = {
  epistol: { ds: 'Штатный электропистолет обходчиков метро. Батарея сама восполняет заряд, даже когда пистолет лежит в кобуре.', nm: 'Электропистолетик', proj: 'shock', slot: 'electro', mag: 3, reload: 2.5, regen: true, mode: 'semi', pellets: 1, spread: 0.03, rate: 5, start: true, m: 'epistol', flip: true, grip: [.154, .32], sup: [.23, .28], muz: [1, .906], hand: 1, kick: .3, snd: 'rayshot', ro: 'eg_ro', ri: 'eg_ri', draw: 'dw_epistol' },
  eshotgun: { ds: 'Электродробовик аварийных бригад Токио. Его разработали после серии нападений ремонтных дронов на электриков.', nm: 'Электродробовик', proj: 'shock', slot: 'electro', mag: 5, reload: 2.5, regen: true, mode: 'semi', pellets: 5, spread: 0.22, rate: 2.5, m: 'eshotgun', modelScale:1.5, flip:true, grip: [.28, .26], sup: [.60, .48], muz: [1, .71], kick: .9, shove: .7, snd: 'rayshot', ro: 'eg_ro', ri: 'eg_ri', draw: 'dw_eshotgun' },
  pistol: { ds: 'До Великого Сна с таким пистолетом выходил на смену каждый второй патрульный Токио. Теперь их выдают полицейским андроидам.', nm: 'Пистолет', proj: 'bullet', slot: 'primary', mag: 16, reload: 2.0, mode: 'semi', pellets: 1, spread: 0.025, rate: 5, start: true, m: 'pistol', flip: true, grip: [.19, .37], sup: [.27, .33], muz: [1, .821], hand: 1, kick: .55, snd: ['pist_f1', 'pist_f2', 'pist_f3', 'pist_f4'], ro: 'bulletout', ri: 'bulletin', draw: 'gun_draw' },
  shotgun: { ds: 'Полицейский дробовик для штурмовых групп. Впервые появился в сводках во время облав на подпольные фабрики андроидов.', nm: 'Дробовик', proj: 'bullet', slot: 'primary', mag: 6, reload: 1.8, mode: 'semi', pellets: 7, spread: 0.2, rate: 1.5, m: 'shotgun', flip:true, grip: [.102, .31], sup: [.70, .48], muz: [1, .78], kick: 2.4, shove: 1.65, snd: ['sg_f1', 'sg_f2', 'sg_f3'], ro: 'sg_ro', ri: 'sg_ri', draw: 'dw_shotgun', pump: true },
  smg: { ds: 'Самопальный ПП из грубого листового металла. Подпольные мастерские под эстакадой выпускают его в обмен на запчасти для андроидов.', nm: 'Самопальный ПП', proj: 'bullet', slot: 'primary', mag: 30, reload: 1.4, mode: 'auto', pellets: 1, spread: 0.05, rate: 10, m: 'pipegun', flip: true, grip: [.35, .34], sup: [.87, .59], muz: [1, .77], kick: .24, snd: ['osa_f1', 'osa_f2', 'osa_f3'], ro: 'osa_ro', ri: 'osa_ri', draw: 'dw_smg' },
  lmg: { ds: 'Пулемёт с пограничных застав. «Молотилкой» его прозвали за характерный стук, который по мере разгона сливается в сплошной гул.', nm: 'Пулемёт «Молотилка»', proj: 'bullet', slot: 'primary', mag: 60, reload: 2.2, mode: 'auto', pellets: 1, spread: 0.08, rate: 11, spinup: true, m: 'lmg', modelScale:1.5, flip:true, grip: [.276,.353], sup: [.642,.236], muz: [1,.74], kick: .3, snd: ['osa_f1', 'osa_f2'], ro: 'rifleout', ri: 'riflein', draw: 'dw_carbine' },
  dbl: { ds: 'Охотничья двустволка из Окутамы. Когда в горах появились первые группы Порченных, лесничества раздали свои запасы местным жителям.', nm: 'Двустволка', proj: 'bullet', slot: 'primary', mag: 2, reload: 1.6, mode: 'auto', pellets: 6, spread: 0.2, rate: 1.5, m: 'dbl', flip:true, grip: [.31, .46], sup: [.69, .4], muz: [1, .68], kick: 4.3, shove: 5.3, climb: .023, snd: ['db_f1', 'db_f2', 'db_f3'], ro: 'db_ro', ri: 'sg_ri', draw: 'dw_shotgun' },
  // «Vanquish» — тяжёлый пистолет-револьвер, модель автора (FF/vanquish.zip → assets/guns_author.glb, tools/convert_author_guns.py, 2026-12-09).
  // 6 в барабане, два выстрела в секунду: между ними барабан полсекунды доворачивается на камору (weapons.js cylinderPose). Сильная отдача: kick — подброс ствола и камеры (player.js), climb — прицел уходит вверх (рад за выстрел),
  // push — толчок цели. Выстрел — звук автора (FF/sfx00050.wav → assets/sfx/vanquish_f.wav); sndRate — тон выстрела, если понадобится
  vanquish: { ds: 'Тяжёлый револьвер для андроидов с усиленными суставами. Гражданскую версию Vanquish так и не допустили к продаже.', nm: 'Тяжёлый пистолет «Vanquish»', proj: 'magnum', slot: 'primary', mag: 6, reload: 2.0, mode: 'semi', pellets: 1, spread: 0.02, rate: 2, m: 'vanquish', grip: [.18, .3], sup: [.16, .24], muz: [1, .86], hand: 1, kick: 2.6, climb: 0.05, push: 3.5, shove: 1.4, snd: 'vanquish_f', ro: 'bulletout', ri: 'bulletin', draw: 'gun_draw' },
  ricochet: { ds: 'Экспериментальный револьвер для боёв в подземных галереях. Его пули выдерживают два рикошета.', nm: 'Рикошетница', proj: 'bullet', slot: 'primary', mag: 6, reload: 1.2, mode: 'semi', pellets: 1, spread: 0.03, rate: 4, bounce: 2, m: ['weapons', 'revolver', 1.1], grip: [.28, .3], sup: [.26, .25], muz: [1, .8], hand: 1, kick: .95, snd: ['e_rev1', 'e_rev2', 'e_rev3'], ro: 'bulletout', ri: 'bulletin', draw: 'gun_draw' },
  civar: { ds: 'Винтовка для гражданских нужд. Защита дома, спортивная стрельба, отстрел диких дронов и киберкабанов.', nm: 'XTREME CivAR Mk1', proj: 'civilian', slot:'primary', mag:30, reload:98/40.2, mode:'auto', pellets:1, spread:.032, rate:10.5, m:'civar', flip:true, grip:[.293,.36], sup:[.65,.53], muz:[1,.695], kick:.66, climb:.0075, snd:'rifleshot', ro:'rifleout', ri:'riflein', draw:'dw_carbine' },
  carbine: { ds: 'Карабин железнодорожной охраны. Его выдавали бригадам сопровождения на грузовых линиях между портом и столицей.', nm: 'Карабин', proj: 'rifle', slot: 'primary', mag: 10, reload: 1.2, mode: 'semi', pellets: 1, spread: 0.012, rate: 4, m: 'carbine', modelScale:1.3, flip:true, grip: [.408, .235], sup: [.79, .46], muz: [1, .715], kick: .9, climb: .012, snd: 'carbine_new', ro: 'rifleout', ri: 'riflein', draw: 'dw_carbine' },
  xbow: { ds: 'Магазинный арбалет горных охотников. После Великого Сна его выпуском занялась артель Свободных в Окутаме.', nm: 'Арбалет-репитёр', proj: 'bolt', slot: 'primary', mag: 8, reload: 1.5, mode: 'semi', pellets: 1, spread: 0.01, rate: 2.5, pierce: 3, m: 'xbow', flip: true, grip: [.35, .3], sup: [.6, .45], muz: [1, .6], kick: .55, snd: 'rifleshot', ro: 'rifleout', ri: 'riflein', draw: 'dw_carbine' },
  railgun: { ds: 'Оружие нового поколения. Создано, чтобы сбивать тяжёлые винтокрылы и выводить из строя боевых мехов.', nm: 'Рельсотрон', proj: 'rail', slot: 'primary', mag: 3, reload: 1.8, mode: 'semi', pellets: 1, spread: 0, rate: 1.2, m: 'railgun', modelScale:1.5, flip:true, grip: [.297, .411], sup: [.69, .58], muz: [1, .74], kick: 2.1, shove: 1.1, climb: .03, snd: ['rg_f1', 'rg_f2'], ro: 'rg_ro', ri: 'rg_ri', draw: 'dw_railgun' },
  sniper: { ds: 'Винтовка береговой охраны Токийского залива. Её заказали для борьбы с беспилотными катерами, прорывавшимися в порт.', nm: 'Снайперка', proj: 'rail', slot: 'primary', mag: 3, reload: 1.6, mode: 'semi', pellets: 1, spread: 0, rate: 1.0, ads: true, m: ['weapons', 'sniper', .85], grip: [.32, .3], sup: [.55, .5], muz: [1, .65], kick: 2.3, shove: 1.2, climb: .045, snd: 'rifleshot', ro: 'rifleout', ri: 'riflein', draw: 'dw_railgun' },
  flamer: { ds: 'Огнемёт портовой санитарной службы. Им выжигали колонии чужеродных организмов в трюмах грузовых судов.', nm: 'Огнемёт', proj: 'fire', slot: 'primary', mag: 0, reload: 0, mode: 'auto', pellets: 1, spread: 0.12, rate: 12, m: 'flamer', grip: [.3, .35], sup: [.6, .45], muz: [1, .6], kick: .04, snd: 'flame_f', draw: 'dw_rocket' },
  rocket: { ds: 'Компактная модификация боевого ракетомёта. Береговая охрана заказала её для экипажей малых патрульных катеров.', nm: 'Ракетница', proj: 'rocket', slot: 'primary', mag: 1, reload: 1.5, mode: 'semi', pellets: 1, spread: 0.01, rate: 2, m: 'rocket', grip: [.59, .22], sup: [.72, .47], muz: [1, .72], shoulder: true, kick: 1.8, shove: 2, climb: .02, snd: 'rocketshot', ro: 'rocketout', ri: 'rocketin', draw: 'dw_rocket' },
  chicken: { ds: 'Экспериментальная система срочной доставки живой птицы. Испытания прекратили после первой же жалобы из соседней префектуры.', nm: 'Куриная «Кудах-3000»', proj: 'chicken', slot: 'primary', mag: 4, reload: 1.8, mode: 'semi', pellets: 1, spread: 0.05, rate: 3, m: 'chicken', grip: [.15, .2], sup: [.5, .45], muz: [1, .6], kick: .9, shove: .4, snd: ['chick0', 'chick1', 'chick2'], ro: 'rocketout', ri: 'rocketin', draw: 'dw_rocket' },
};
export const GUN_RARITY = { smg: 'common', shotgun: 'common', dbl: 'uncommon', carbine: 'uncommon', civar: 'rare', ricochet: 'uncommon', vanquish: 'rare', eshotgun: 'rare', chicken: 'rare', xbow: 'rare', flamer: 'rare', railgun: 'epic', lmg: 'epic', rocket: 'legend', sniper: 'legend' };
for (const id in GUNS) GUNS[id].rr = GUN_RARITY[id] || null;
export const GUN_PRICE = { pistol: 150, smg: 320, shotgun: 340, dbl: 300, ricochet: 380, vanquish: 460, lmg: 520, carbine: 300, civar: 440, xbow: 420, railgun: 1200, sniper: 680, flamer: 440, rocket: 700, chicken: 560, eshotgun: 400 };
export const gunPrice = (id, z) => Math.round((GUN_PRICE[id] || 600) * 1.5 * (1 + 0.15 * (z - 1)) / 10) * 10;
export const dropGunIds = () => Object.keys(GUNS).filter((k) => !GUNS[k].start);

export const AFFIXES = {
  calibrated: { nm: 'Пристрелянный', ds: 'Разброс уменьшен на 80%' },
  sharp: { nm: 'Заточенный', ds: '+50% урона снаряда' }, fast: { nm: 'Ускоренный', ds: 'скорострельность ×2' },
  wide: { nm: 'Расширенный', ds: '+50% магазина' }, feed: { nm: 'Прямое питание', ds: 'не требует перезарядки — тянет прямо из запаса' },
  akimbo: { nm: 'Акимбо', ds: 'второй ствол: бьют по очереди, темп ×2, магазин ×2' }, vamp: { nm: 'Кровопийца', ds: 'убитые роняют лечащие сгустки вдвое щедрее' },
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
  if (id==='calibrated') return false; // tutorial only
  if (!g || (g.affixes || []).includes(id) || (g.affixes || []).length >= MAX_AFFIXES) return false;
  const d = GUNS[g.id], pr = PROJ[d.proj];
  if (id === 'choke') return d.pellets >= 4;
  if (id === 'feed') return d.mag > 0 && !pr.electro;
  if (id === 'light') return !pr.electro;
  if (id === 'akimbo') return d.hand === 1;
  return true;
}
export function rollAffix(g) { const b = Object.keys(AFFIXES).filter((a) => canAffix(g, a)); return b.length ? pick(b) : null; }
export function rollDefect(g) { const b = Object.keys(DEFECTS).filter((d) => !(g.defects || []).includes(d)); return b.length ? pick(b) : null; }
export function gunMods(g, stats) {
  const m = { dmg: 1, rate: 1, mag: 1, reload: 1, spread: 1, pierce: 0, crit: 0, ammo: 1, akimbo: false, feed: false, vamp: false };
  if (!g) return m;
  for (const a of g.affixes || []) {
    if (a === 'calibrated') m.spread *= .2;
    if (a === 'sharp') m.dmg *= 1.5; if (a === 'fast') m.rate *= 2; if (a === 'wide') m.mag *= 1.5; if (a === 'choke') m.spread *= 0.45;
    if (a === 'ap') m.pierce += 2; if (a === 'preda') m.crit += 0.12; if (a === 'light') m.ammo *= 0.5;
    if (a === 'akimbo' && GUNS[g.id].hand === 1 && gunRank(stats,g.id) === 3) { m.mag *= 2; m.akimbo = true; } if (a === 'feed') m.feed = true; if (a === 'vamp') m.vamp = true;
  }
  for (const d of g.defects || []) {
    if (d === 'cracked') m.dmg *= 0.75; if (d === 'sticky') m.rate *= 0.75; if (d === 'dented') m.mag *= 0.7;
    if (d === 'jammed') m.reload *= 1.45; if (d === 'loose') m.spread *= 1.7; if (d === 'greedy') m.ammo *= 2;
  }
  return m;
}
export function newGun(id) { const d = GUNS[id]; return { id, loaded: d.mag > 0 ? d.mag : 0, reloading: false, reloadT: 0, spin: 0, cd: 0, affixes: [], defects: [], firstShot: true, burst: 0 }; }
export function effMag(p, g) { const d = GUNS[g.id]; if (d.mag <= 0) return 0; let m = d.mag + (d.slot === 'primary' ? (p.magBonus || 0) : 0) + (d.slot === 'electro' ? (p.eMagBonus || 0) : 0); return Math.max(1, Math.round(m * gunMods(g,p).mag)); }
// В таблице GUNS остаются характеристики оружия до штрафов за неопытность.
export const HEAVY_FIRE = {
  lmg:     { count:5, cost:5, fan:.115, delay:.38, damage:1, ds:'Залп из пяти пуль веером.' },
  railgun: { count:1, fan:0, delay:1.55, damage:1, pierce:4, ds:'Весь магазин за один луч. Каждый заряд даёт рикошет.' },
  rocket:  { count:3, cost:4, fan:.12, delay:1, damage:1, ds:'После секунды наведения выпускает три ракеты по цене четырёх.' },
  flamer:  { count:5, cost:10, fan:.32, delay:.48, damage:1, speed:1.65, ds:'Широкая дальнобойная струя. Расход 10 патронов.' },
  chicken: { count:0, reserve:80, delay:.8, damage:1, ds:'За 80 патронов выпускает живую курицу. Кусает врагов 30 секунд.' },
};
export const MEDIUM_PERKS = {
  smg:'Без штрафа к точности на ходу и в спринте.',
  civar:'Первые три пули после паузы пробивают ещё одну цель.',
  carbine:'Первый выстрел из магазина наносит двойной урон.',
  shotgun:'При прицеливании осыпь вдвое уже.',
  dbl:'Залп из двух стволов отбрасывает врагов втрое сильнее.',
  eshotgun:'Разряды прошивают ещё две цели.',
  xbow:'Болты летят вдвое быстрее.',
  sniper:'Попадание в голову наносит четырёхкратный урон.',
};
export function gunSkill(id) {
  return GUNS[id].hand === 1 ? 'oneHand' : HEAVY_FIRE[id] ? 'heavy' : 'medium';
}
export function gunRank(p,id) { return p?.training?.[gunSkill(id)] || 0; }
export function recoilFactor(p,id) {
  return [3, 2, 1, 0.5][gunRank(p,id)];
}
export function effReload(p, g) {
  const d = GUNS[g.id], rank = gunRank(p,g.id);
  const k = g.id === 'pistol' ? (rank ? 1/1.5 : 1) : [1.25,1.125,1,1][rank];
  return d.reload * k * (d.slot === 'primary' ? (p.reloadMul || 1) : 1) * gunMods(g).reload;
}
export function baseSpread(id,p) {
  const rank = gunRank(p,id), spread = GUNS[id].spread;
  return rank >= 2 ? spread : (rank ? 1.4 : 1.8) * (spread || .005);
}

// ---------------------------------------------------------------- модель
const box = new THREE.Box3();
// ось трубы: средняя точка вершин у дула (z дальше zMin) в системе держателя
function tubeAxis(obj, zMin) {
  const v = new THREE.Vector3(); let sx = 0, sy = 0, n = 0;
  obj.traverse((o) => { if (!o.isMesh) return; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (v.z > zMin) { sx += v.x; sy += v.y; n++; } } });
  return n ? { x: sx / n, y: sy / n } : null;
}
// Сменный элемент рельсотрона. Общая геометрия и пиксельная обёртка для всех экземпляров.
let cellMesh;
function railCell() {
  if (!cellMesh) {
    const canvas=document.createElement('canvas');
    canvas.width=32; canvas.height=32;
    const c=canvas.getContext('2d');
    c.fillStyle='#252932'; c.fillRect(0,0,32,32);
    for(let i=0;i<32;i+=8){
      c.fillStyle='#515964'; c.fillRect(i,5,7,22);
      c.fillStyle='#323943'; c.fillRect(i+1,7,5,17);
      c.fillStyle='#84efff'; c.fillRect(i+2,9,3,11);
      c.fillStyle='#defaff'; c.fillRect(i+2,9,1,11);
    }
    c.fillStyle='#98a3ae'; c.fillRect(0,3,32,1); c.fillRect(0,27,32,2);
    c.fillStyle='#e3ad52'; c.fillRect(0,23,32,2);
    const map=new THREE.CanvasTexture(canvas);
    map.magFilter=map.minFilter=THREE.NearestFilter; map.generateMipmaps=false;
    map.colorSpace=THREE.SRGBColorSpace;
    const cap=new THREE.MeshLambertMaterial({color:0x343b45});
    cellMesh=new THREE.Mesh(new THREE.CylinderGeometry(.036,.036,.112,10),
      [new THREE.MeshBasicMaterial({map}),cap,cap]);
    cellMesh.name='rail_cell';
    // OBJ: центр выемки Z=2.241, рукоять Z=3.576, масштаб 0.17 м.
    // Сечение гнезда 34 × 68 мм, верх батареи утоплен на 12 мм.
    cellMesh.scale.set(.44,1,.85);
    // Потолок гнезда поднимается на 11.4 мм к дулу.
    const pos=cellMesh.geometry.attributes.position;
    for(let i=0;i<pos.count;i++) {
      if(pos.getY(i)>0) pos.setY(i,pos.getY(i)+pos.getZ(i)*.85*.168);
    }
    cellMesh.geometry.computeVertexNormals();
    cellMesh.position.set(0,-.012,.227);
  }
  return cellMesh.clone();
}

export function gunModel(id, o = {}) {   // o.noRoll — без поворота вокруг ствола (иконки, лежащие и подбираемые стволы)
  const d = GUNS[id];
  let src, scale = d.modelScale || ((id === 'pistol' || id === 'epistol') ? 1.1 : 1), flipSrc = !!d.flip, srcFwdPlusZ = false;
  if (Array.isArray(d.m)) {
    const [lib, name, s, plusZ] = d.m; src = ASSETS.weapons[name]; scale = s || 1; srcFwdPlusZ = !!plusZ;
  } else src = ASSETS.guns?.[d.m];
  const holder = new THREE.Group();
  if (!src) { const m = new THREE.Mesh(new THREE.BoxGeometry(.06, .12, .5), new THREE.MeshLambertMaterial({ color: 0x333333 })); holder.add(m); return { obj: holder, info: { grip: new THREE.Vector3(0, -.05, -.1), sup: new THREE.Vector3(0, 0, .1), muz: new THREE.Vector3(0, 0, .25), len: .5 } }; }
  const m = src.clone(true);
  // Локальная +X слева. Зеркалим только приёмник и магазин.
  if (id==='smg') for (const name of ['pipe_mag','pipe_trim']) {
    const part=m.getObjectByName(name);
    part.position.x*=-1;
    part.scale.x*=-1;
  }
  if (id === 'xbow') m.rotation.z += Math.PI / 2;
  const cyl = craneCylinder(m);
  // источники: дуло в -Z glTF (Blender +Y); у xbow наоборот. Приводим к «дуло в +Z».
  const inner = new THREE.Group(); inner.add(m);
  if (!(flipSrc || srcFwdPlusZ)) inner.rotation.y = Math.PI;
  inner.scale.setScalar(scale);
  holder.add(inner);
  holder.updateMatrixWorld(true);
  // Боковая деталь pipegun не смещает центр корпуса.
  box.setFromObject(m.getObjectByName('pipe_body') || inner);
  const mn = box.min, mx = box.max, sz = box.getSize(new THREE.Vector3());
  let P = (u, v) => new THREE.Vector3((mn.x + mx.x) / 2, mn.y + sz.y * v, mn.z + sz.z * u);
  // трубчатый ствол (tube): ось трубы — по вершинам у дула; точки хвата на оси со сдвигом по высоте, а не по габариту
  // точки на оси; сдвиг руки от оси (вниз под трубу) — после поворота, в системе, где верх уже верх
  if (d.tube) { const T = tubeAxis(inner, mn.z + sz.z * 0.85); if (T) P = (u) => new THREE.Vector3(T.x, T.y, mn.z + sz.z * u); }
  // muz[0]=0 у M4: значит дуло у противоположного края — у нас уже развёрнуто, берём u=1
  const info = { grip: P(d.grip[0], d.grip[1]), sup: P(d.sup[0], d.sup[1]), muz: P(1, d.muz[1]), len: sz.z, size: sz, bot: -sz.y * d.grip[1], top: sz.y * (1 - d.grip[1]), rear: -sz.z * d.grip[0] };   // bot/top/rear — края корпуса от рукояти (для перезарядки)
  if (id==='epistol') info.grip.x=info.sup.x=info.muz.x=0;
  if (id==='pistol'||id==='epistol') sidearm(holder,id);
  // pivot = рукоять
  inner.position.sub(info.grip);
  info.sup.sub(info.grip); info.muz.sub(info.grip); info.grip.set(0, 0, 0);
  // поворот вокруг ствола (roll): Габарит и края корпуса — уже после поворота
  if (d.roll && !o.noRoll) {
    const rg = new THREE.Group(); holder.remove(inner); rg.add(inner); rg.rotation.z = d.roll; holder.add(rg);
    const Z = new THREE.Vector3(0, 0, 1); info.sup.applyAxisAngle(Z, d.roll); info.muz.applyAxisAngle(Z, d.roll);
    holder.updateMatrixWorld(true); const b2 = new THREE.Box3().setFromObject(holder); info.size = b2.getSize(new THREE.Vector3()); info.top = b2.max.y; info.bot = b2.min.y;
  }
  if (d.tube) {
    // рука под трубой: правая — у спусковой скобы на grip[1] ниже оси, левая — на кожухе на sup[1] ниже оси
    const body = holder.children[0], gdy = d.grip[1] || 0; body.position.y -= gdy; info.sup.y += (d.sup[1] || 0) - gdy; info.muz.y -= gdy;
    holder.updateMatrixWorld(true); const b2 = new THREE.Box3().setFromObject(holder); info.size = b2.getSize(new THREE.Vector3()); info.top = b2.max.y; info.bot = b2.min.y; info.rear = b2.min.z;
  }
  if (id==='shotgun') setupM3(holder);
  if (id==='lmg') setupLMG(holder);
  if (id==='railgun') {
    const cell=railCell();
    cell.position.multiplyScalar(scale);
    cell.scale.multiplyScalar(scale);
    cell.visible=false;
    holder.add(cell);
  }
  if (cyl) holder.userData.cyl = cyl;
  return { obj: holder, info };
}

// ---------------------------------------------------------------- барабан револьвера
// Барабан — отдельный узел «*_cyl» модели (tools/convert_author_guns.py): начало координат на его оси, ось — локальная Z (вдоль ствола).
// Кладём его в «кран»: ось крана тоже вдоль ствола, под барабаном и у левого бока (в glTF-модели левый бок — −X, дуло −Z),
// поворот крана на swing выкидывает барабан влево-вниз из паза рамки, как у настоящего револьвера
function craneCylinder(m) {
  let c = null; m.traverse((o) => { if (!c && /_cyl$/.test(o.name)) c = o; });
  if (!c || !c.parent) return null;
  const bb = new THREE.Box3().setFromObject(c), sz = bb.getSize(new THREE.Vector3()), r = Math.max(sz.x, sz.y) / 2;
  const crane = new THREE.Group(); crane.name = 'crane';
  crane.position.copy(c.position).add(new THREE.Vector3(-r * 0.6, -r, 0));
  c.parent.add(crane); crane.add(c); c.position.sub(crane.position);
  // rear — точка у казённого торца барабана (к рукояти, +Z модели): сюда тянется рука и отсюда сыплются гильзы
  return { crane, cyl: c, r, rear: sz.z * 0.4, swing: 0.95, open: 0, spin: null };   // swing ≈ 55°: на 100° барабан улетал слишком далеко
}
// поза барабана каждый кадр. Выстрел (player.fire: C.n += 1, C.dur = C.left = пауза этого ствола) — сразу после него барабан
// заметно и плавно доворачивается на следующую камору ровно за паузу; у Vanquish 0,5 с, с аффиксами скорострельности
// поворот ужимается вместе с ней. Счёт у каждой модели свой: в акимбо крутится только выстреливший ствол. На перезарядке u — её доля по стилю 'cyl' (reloadanim.js:
// откинуть к 0,16, гильзы 0,18, ускоритель 0,7, защёлкнуть к 0,81); u < 0 — не перезаряжаем
export function cylinderPose(obj, u, dt) {
  const C = obj && obj.userData.cyl; if (!C) return;
  const sm = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  if (u >= 0) C.open = sm((u - 0.07) / 0.09) * (1 - sm((u - 0.75) / 0.06));
  else C.open += (0 - C.open) * Math.min(1, dt * 14);
  C.crane.rotation.z = C.open * C.swing;
  if (C.left > 0) C.left = Math.max(0, C.left - dt);
  const n = C.n || 0, t = n > 0 && C.dur > 0 ? 1 - C.left / C.dur : 1;
  const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;   // разгон и торможение, без рывка
  C.spin = (n > 0 ? n - 1 + e : 0) * Math.PI / 3;
  C.cyl.rotation.z = -C.spin;
}
