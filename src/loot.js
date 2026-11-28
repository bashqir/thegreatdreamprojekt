// Хабар: база предметов, сетки инвентаря (как в Таркове), таблицы лута контейнеров и 3D-иконки.
// Предмет — { uid, id, x, y, r }, у ствола ещё gun/mods, у импланта im. r=1 — повёрнут на 90°.
import * as THREE from 'three';
import { GUNS, GUN_RARITY, RARITY, gunModel } from './weapons.js';
import { buildProp } from './props.js';
import { furniture } from './assets.js';

export const CUR = 'КР';
export const KR = '<i class="kr"></i>';   // иконка кредитов (ui.css .kr)
export const kr = (n) => `<span class="krv">${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${KR}</span>`;
let uidN = 0;
export const newUid = () => 'i' + Date.now().toString(36) + (uidN++).toString(36) + Math.random().toString(36).slice(2, 5);

// ---------------------------------------------------------------- база предметов
// cat: junk хлам · tech электроника · val ценности · andr детали андроидов · med медицина · food провизия · ammo · intel
// f — частота, tags — где встречается, ic — из чего рисовать иконку
const P = (o) => o;
export const ITEMS = {
  bolts: P({ nm: 'Болты и гайки', w: 1, h: 1, price: 35, cat: 'junk', f: 10, tags: ['junk', 'tool', 'car'], ic: { b: [['c', .022, .1, 0, 0, 0, 0x9a9a9a, 'x'], ['c', .04, .025, -.02, .045, 0, 0x8a8a8a, 'y', 6], ['c', .04, .025, .03, -.04, .01, 0x7a7a7a, 'y', 6], ['c', .018, .08, .01, .0, .05, 0xa0a0a0, 'z']] } }),
  tape: P({ nm: 'Изолента', w: 1, h: 1, price: 55, cat: 'junk', f: 9, tags: ['junk', 'tool', 'home'], ic: { b: [['t', .06, .03, 0, 0, 0, 0x2a3a9a], ['c', .035, .06, 0, 0, 0, 0xd0c8a0, 'z']] } }),
  matches: P({ nm: 'Спички', w: 1, h: 1, price: 25, cat: 'junk', f: 8, tags: ['home', 'food', 'junk'], ic: { b: [['b', .1, .06, .02, 0, 0, 0, 0xd8a030], ['b', .1, .015, .021, 0, .02, 0, 0x6a2a1a]] } }),
  cigs: P({ nm: 'Сигареты «Прима»', w: 1, h: 1, price: 80, cat: 'junk', f: 7, tags: ['home', 'junk', 'metro', 'car'], ic: { b: [['b', .06, .09, .025, 0, 0, 0, 0xc83020], ['b', .062, .025, .026, 0, .035, 0, 0xe8e0d0]] } }),
  wires: P({ nm: 'Медные провода', w: 2, h: 1, price: 110, cat: 'junk', f: 7, tags: ['tool', 'tech', 'junk', 'car'], ic: { b: [['t', .1, .012, -.05, 0, 0, 0xc87a3a], ['t', .09, .012, .04, 0, .01, 0xb86a2a], ['t', .08, .012, .0, .02, -.01, 0xd88a4a]] } }),
  battery: P({ nm: 'Батарейки', w: 1, h: 1, price: 70, cat: 'tech', f: 9, tags: ['tech', 'tool', 'mil', 'home', 'metro'], ic: { b: [['c', .022, .1, -.026, 0, 0, 0x2a2a2a, 'y'], ['c', .022, .1, .026, 0, 0, 0x2a2a2a, 'y'], ['c', .023, .03, -.026, .035, 0, 0xd8a020, 'y'], ['c', .023, .03, .026, .035, 0, 0xd8a020, 'y']] } }),
  plugs: P({ nm: 'Свечи зажигания', w: 1, h: 1, price: 120, cat: 'junk', f: 6, tags: ['car', 'tool'], ic: { b: [['c', .015, .12, -.02, 0, 0, 0xe8e8e0, 'y'], ['c', .022, .03, -.02, -.03, 0, 0x8a8a8a, 'y', 6], ['c', .015, .12, .03, 0, 0, 0xe8e8e0, 'y'], ['c', .022, .03, .03, -.03, 0, 0x8a8a8a, 'y', 6]] } }),
  wrench: P({ nm: 'Набор ключей', w: 2, h: 1, price: 240, cat: 'junk', f: 5, tags: ['tool', 'car'], ic: { b: [['b', .3, .025, .03, 0, 0, 0, 0xa8aab0], ['t', .03, .012, -.15, 0, 0, 0xa8aab0], ['b', .26, .02, .025, .01, .045, 0, 0x8a8c90]] } }),
  drill: P({ nm: 'Дрель', w: 2, h: 2, price: 460, cat: 'junk', f: 3, tags: ['tool'], ic: { b: [['b', .22, .07, .07, 0, .06, 0, 0x2a6ac8], ['b', .06, .16, .06, -.04, -.04, 0, 0x2a2a2a], ['c', .012, .1, .15, .06, 0, 0x9a9a9a, 'x']] } }),
  car_bat: P({ nm: 'Автоаккумулятор', w: 2, h: 2, price: 380, cat: 'junk', f: 3, tags: ['car'], ic: { b: [['b', .26, .18, .17, 0, 0, 0, 0x2a2a2a], ['b', .27, .02, .18, 0, .1, 0, 0x3a6ac8], ['c', .018, .03, -.08, .12, 0, 0xc83020, 'y'], ['c', .018, .03, .08, .12, 0, 0x9a9a9a, 'y']] } }),
  gas: P({ nm: 'Канистра бензина', w: 2, h: 2, price: 200, cat: 'junk', f: 4, tags: ['car', 'tool', 'mil'], ic: { p: 'gas_can' } }),
  rope: P({ nm: 'Моток верёвки', w: 2, h: 2, price: 60, cat: 'junk', f: 4, tags: ['tool', 'port', 'junk'], ic: { p: 'rope_coil' } }),
  books: P({ nm: 'Старые книги', w: 2, h: 1, price: 45, cat: 'junk', f: 6, tags: ['home', 'intel'], ic: { f: 'books' } }),
  teddy: P({ nm: 'Плюшевый мишка', w: 2, h: 2, price: 140, cat: 'junk', f: 3, tags: ['home'], ic: { f: 'bear' } }),
  vhs: P({ nm: 'Видеокассета', w: 1, h: 1, price: 120, cat: 'junk', f: 5, tags: ['home', 'intel'], ic: { b: [['b', .19, .025, .1, 0, 0, 0, 0x1a1a1a], ['b', .1, .026, .05, 0, .0, .0, 0xe8e0c8], ['c', .02, .028, -.05, 0, 0, 0xffffff, 'y'], ['c', .02, .028, .05, 0, 0, 0xffffff, 'y']] } }),
  tokens: P({ nm: 'Жетоны метро', w: 1, h: 1, price: 90, cat: 'junk', f: 6, tags: ['metro', 'home'], ic: { b: [['c', .03, .006, -.02, 0, 0, 0xc8a050, 'z'], ['c', .03, .006, .02, .01, .01, 0xd8b060, 'z'], ['c', .03, .006, 0, -.025, .02, 0xb89040, 'z']] } }),
  // провизия и медицина
  tushonka: P({ nm: 'Тушёнка', w: 1, h: 1, price: 60, cat: 'food', f: 9, tags: ['food', 'mil', 'home'], use: { hp: 10, nm: 'Съесть' }, ic: { p: 'can' } }),
  water: P({ nm: 'Бутылка воды', w: 1, h: 2, price: 50, cat: 'food', f: 8, tags: ['food', 'home', 'mil'], use: { hp: 6, nm: 'Выпить' }, ic: { p: 'bottle' } }),
  vodka: P({ nm: 'Водка «Столичная»', w: 1, h: 2, price: 160, cat: 'food', f: 4, tags: ['food', 'home', 'port'], use: { hp: 4, nm: 'Глотнуть' }, ic: { b: [['c', .035, .2, 0, 0, 0, 0xd8e8f0, 'y'], ['c', .015, .06, 0, .13, 0, 0xd8e8f0, 'y'], ['c', .036, .07, 0, 0, 0, 0xc83020, 'y'], ['c', .016, .02, 0, .17, 0, 0xc8a020, 'y']] } }),
  fish: P({ nm: 'Вяленая вобла', w: 2, h: 1, price: 70, cat: 'food', f: 5, tags: ['food', 'port'], use: { hp: 8, nm: 'Съесть' }, ic: { b: [['s', .05, 0, 0, 0, 0xb8904a, { sx: 3.2 }], ['b', .05, .06, .01, .17, 0, 0, 0xa8803a]] } }),
  bandage: P({ nm: 'Бинт', w: 1, h: 1, price: 60, cat: 'med', f: 8, tags: ['med', 'home', 'mil'], use: { hp: 12, nm: 'Перевязаться' }, ic: { b: [['c', .04, .06, 0, 0, 0, 0xf0f0e8, 'z'], ['c', .012, .061, 0, 0, 0, 0xd8d8c8, 'z']] } }),
  medkit: P({ nm: 'Аптечка АИ-2', w: 1, h: 1, price: 240, cat: 'med', f: 5, tags: ['med', 'mil'], use: { hp: 35, nm: 'Лечиться' }, ic: { b: [['b', .12, .08, .03, 0, 0, 0, 0xe8701a], ['b', .05, .014, .031, 0, 0, 0, 0xffffff], ['b', .014, .05, .031, 0, 0, 0, 0xffffff]] } }),
  stim: P({ nm: 'Стимулятор «Пропитал»', w: 1, h: 1, price: 420, cat: 'med', f: 2, tags: ['med', 'mil'], use: { hp: 20, regen: 2, t: 12, nm: 'Уколоться' }, ic: { b: [['c', .012, .1, 0, 0, 0, 0xd8f0ff, 'x'], ['c', .013, .04, .0, 0, 0, 0x2ad87a, 'x'], ['c', .003, .05, .075, 0, 0, 0xcccccc, 'x'], ['c', .02, .01, -.055, 0, 0, 0x3a3a3a, 'x']] } }),
  // боеприпасы
  ammo: P({ nm: 'Пачка патронов', w: 1, h: 1, price: 150, cat: 'ammo', f: 8, tags: ['ammo', 'mil'], use: { ammo: 40, nm: 'Снарядить' }, ic: { b: [['b', .1, .06, .06, 0, 0, 0, 0x5a6a3a], ['b', .1, .02, .061, 0, .01, 0, 0xc8b878]] } }),
  grenade: P({ nm: 'Граната Ф-1', w: 1, h: 1, price: 220, cat: 'ammo', f: 4, tags: ['ammo', 'mil'], use: { bomb: 1, nm: 'В разгрузку' }, ic: { b: [['s', .045, 0, 0, 0, 0x4a5a2a, { sy: 1.25, det: 1 }], ['c', .014, .03, 0, .06, 0, 0x8a8a7a, 'y'], ['b', .012, .06, .012, .02, .05, 0, 0x8a8a7a]] } }),
  // электроника
  phone: P({ nm: 'Смартфон', w: 1, h: 1, price: 320, cat: 'tech', f: 5, tags: ['tech', 'home', 'val'], ic: { b: [['b', .07, .14, .01, 0, 0, 0, 0x1a1a1a], ['b', .06, .12, .002, 0, 0, .006, 0x3a7ac8, 1]] } }),
  radio: P({ nm: 'Рация «Кенвуд»', w: 1, h: 2, price: 420, cat: 'tech', f: 4, tags: ['tech', 'mil'], ic: { b: [['b', .06, .14, .035, 0, 0, 0, 0x2a2a2a], ['c', .006, .1, .015, .12, 0, 0x1a1a1a, 'y'], ['b', .04, .03, .002, 0, .03, .018, 0x6ac83a, 1]] } }),
  hdd: P({ nm: 'Жёсткий диск', w: 1, h: 1, price: 360, cat: 'tech', f: 5, tags: ['tech', 'intel'], ic: { b: [['b', .1, .14, .02, 0, 0, 0, 0xb8bcc0], ['b', .06, .04, .021, 0, .03, 0, 0xe8e0d0], ['c', .035, .022, 0, -.02, 0, 0x8a8e92, 'z']] } }),
  flash: P({ nm: 'Флешка с данными', w: 1, h: 1, price: 480, cat: 'intel', f: 4, tags: ['intel', 'tech'], ic: { b: [['b', .025, .07, .01, 0, 0, 0, 0xc82a2a], ['b', .018, .025, .006, 0, .045, 0, 0xc8c8c8]] } }),
  cpu: P({ nm: 'Процессор', w: 1, h: 1, price: 650, cat: 'tech', f: 3, tags: ['tech'], ic: { b: [['b', .1, .1, .008, 0, 0, 0, 0x2a6a3a], ['b', .07, .07, .006, 0, 0, .006, 0xc8ccd0]] } }),
  gpu: P({ nm: 'Видеокарта', w: 2, h: 1, price: 1500, cat: 'tech', f: 1.2, tags: ['tech'], ic: { b: [['b', .3, .11, .02, 0, 0, 0, 0x1a3a2a], ['b', .28, .1, .03, 0, 0, .02, 0x2a2a2e], ['c', .04, .01, -.07, 0, .04, 0x4a4a52, 'z'], ['c', .04, .01, .07, 0, .04, 0x4a4a52, 'z'], ['b', .02, .12, .03, -.16, 0, 0, 0xb8bcc0]] } }),
  laptop: P({ nm: 'Ноутбук', w: 3, h: 2, price: 1100, cat: 'tech', f: 1.5, tags: ['tech', 'intel'], ic: { f: 'laptop' } }),
  // ценности
  cash: P({ nm: 'Пачка купюр', w: 1, h: 1, price: 260, cat: 'val', f: 6, tags: ['val', 'home'], ic: { b: [['b', .15, .02, .07, 0, 0, 0, 0x6a9a5a], ['b', .02, .022, .071, 0, 0, 0, 0xe8e0c8]] } }),
  watch: P({ nm: 'Часы «Полёт»', w: 1, h: 1, price: 560, cat: 'val', f: 3, tags: ['val', 'home'], ic: { b: [['c', .04, .012, 0, 0, 0, 0xd8b040, 'z', 16], ['c', .034, .013, 0, 0, .001, 0xf0ece0, 'z', 16], ['b', .03, .12, .008, 0, 0, -.004, 0x4a2a1a]] } }),
  gold: P({ nm: 'Золотая цепь', w: 1, h: 1, price: 900, cat: 'val', f: 2, tags: ['val', 'home'], ic: { b: [['t', .045, .008, -.02, 0, 0, 0xe8c040], ['t', .04, .008, .02, .01, .01, 0xd8b030], ['t', .03, .008, 0, -.03, 0, 0xe8c040]] } }),
  icon: P({ nm: 'Икона в окладе', w: 2, h: 2, price: 1700, cat: 'val', f: .8, tags: ['val', 'home'], ic: { b: [['b', .24, .3, .02, 0, 0, 0, 0xc8a030], ['b', .18, .24, .021, 0, 0, .001, 0x5a2a1a], ['s', .035, 0, .05, .012, 0xe8c040, { sy: 1.2 }]] } }),
  keycard: P({ nm: 'Ключ-карта доступа', w: 1, h: 1, price: 850, cat: 'intel', f: 1.2, tags: ['intel', 'mil', 'tech'], ic: { b: [['b', .085, .055, .003, 0, 0, 0, 0xe8e8e0], ['b', .085, .012, .004, 0, .012, 0, 0xc83020], ['b', .02, .02, .004, -.025, -.01, 0, 0xd8b040]] } }),
  docs: P({ nm: 'Секретные документы', w: 1, h: 2, price: 1000, cat: 'intel', f: 1.2, tags: ['intel', 'mil'], ic: { b: [['b', .14, .2, .015, 0, 0, 0, 0xc8a870], ['b', .06, .03, .016, .02, .05, 0, 0xc82a2a]] } }),
  // детали андроидов
  servo: P({ nm: 'Сервопривод', w: 1, h: 1, price: 260, cat: 'andr', f: 8, tags: ['andr'], ic: { b: [['b', .08, .06, .06, 0, 0, 0, 0x4a4e56], ['c', .02, .05, .045, 0, 0, 0xb8bcc0, 'x'], ['c', .03, .07, 0, .0, 0, 0x2a2e36, 'z']] } }),
  optic: P({ nm: 'Оптический сенсор', w: 1, h: 1, price: 380, cat: 'andr', f: 6, tags: ['andr'], ic: { b: [['c', .04, .05, 0, 0, 0, 0x2a2e36, 'z', 10], ['s', .026, 0, 0, .025, 0xff3020, { emi: 1 }]] } }),
  cell: P({ nm: 'Силовая ячейка', w: 1, h: 2, price: 520, cat: 'andr', f: 4, tags: ['andr', 'tech'], ic: { b: [['c', .04, .18, 0, 0, 0, 0x3a3e46, 'y', 8], ['c', .042, .05, 0, 0, 0, 0x30e0ff, 'y', 8, 1]] } }),
  plating: P({ nm: 'Бронепластина корпуса', w: 2, h: 2, price: 320, cat: 'andr', f: 5, tags: ['andr'], ic: { b: [['b', .26, .3, .03, 0, 0, 0, 0xd8d8d0], ['b', .2, .02, .032, 0, .06, 0, 0x8a8a8a], ['b', .2, .02, .032, 0, -.06, 0, 0x8a8a8a]] } }),
  core: P({ nm: 'Ядро андроида', w: 1, h: 1, price: 1300, cat: 'andr', f: 1, tags: ['andr'], ic: { b: [['s', .045, 0, 0, 0, 0x40f0ff, { emi: 1, det: 1 }], ['t', .06, .006, 0, 0, 0, 0xb8bcc0], ['t', .06, .006, 0, 0, 0, 0xb8bcc0, { ry: 1.57 }]] } }),
  boss_core: P({ nm: 'Сердце босса', w: 2, h: 2, price: 4200, cat: 'andr', f: 0, tags: [], ic: { b: [['s', .1, 0, 0, 0, 0xff3020, { emi: 1, det: 1 }], ['t', .14, .012, 0, 0, 0, 0xd8b040], ['t', .13, .012, 0, 0, 0, 0xd8b040, { ry: 1.57 }], ['t', .12, .01, 0, 0, 0, 0x8a8a8a, { rx: 1.57 }]] } }),
};
// стволы в сетке (ширина × высота)
export const GUN_SIZE = { epistol: [2, 1], pistol: [2, 1], ricochet: [2, 1], smg: [3, 2], eshotgun: [3, 2], chicken: [3, 2], xbow: [3, 2], shotgun: [4, 1], dbl: [4, 1], carbine: [4, 1], railgun: [4, 2], flamer: [4, 2], sniper: [5, 1], lmg: [5, 2], rocket: [5, 2] };
export const GUN_SELL = { pistol: 80, epistol: 90, smg: 180, shotgun: 200, dbl: 190, ricochet: 220, carbine: 260, xbow: 320, flamer: 350, eshotgun: 300, chicken: 450, railgun: 550, lmg: 600, sniper: 750, rocket: 800 };
export const IMPL_TIER = { common: { nm: 'обычный', col: '#c8c0a8', k: 1 }, rare: { nm: 'редкий', col: '#4a9fff', k: 1.6 }, epic: { nm: 'эпический', col: '#c8a2ff', k: 2.4 } };
export const CAT = {
  junk: { nm: 'Хлам', bg: '#2e2c26' }, tech: { nm: 'Электроника', bg: '#1c303c' }, val: { nm: 'Ценности', bg: '#3e3214' }, andr: { nm: 'Детали андроидов', bg: '#34203a' },
  med: { nm: 'Медицина', bg: '#3c1a1a' }, food: { nm: 'Провизия', bg: '#263218' }, ammo: { nm: 'Боеприпасы', bg: '#342a14' }, intel: { nm: 'Информация', bg: '#1a2638' },
  gun: { nm: 'Оружие', bg: '#22262a' }, imp: { nm: 'Имплант', bg: '#18282a' },
};

// ---------------------------------------------------------------- свойства экземпляра
export const isGun = (it) => it.id === 'gun';
export const isImp = (it) => it.id === 'imp';
export function baseDims(it) { if (isGun(it)) return GUN_SIZE[it.gun] || [3, 1]; if (isImp(it)) return [1, 1]; const d = ITEMS[it.id]; return d ? [d.w, d.h] : [1, 1]; }
export function dims(it, r = it.r) { const [w, h] = baseDims(it); return r ? [h, w] : [w, h]; }
export function itemName(it) {
  if (isGun(it)) return GUNS[it.gun]?.nm || it.gun;
  if (isImp(it)) return IMPLANTS_NM[it.im.stat] || 'Имплант';
  return ITEMS[it.id]?.nm || it.id;
}
export function itemCat(it) { return isGun(it) ? 'gun' : isImp(it) ? 'imp' : (ITEMS[it.id]?.cat || 'junk'); }
export function itemPrice(it) {
  if (isGun(it)) return Math.round((GUN_SELL[it.gun] || 200) * (1 + 0.25 * ((it.mods?.affixes || []).length) - 0.2 * ((it.mods?.defects || []).length)));
  if (isImp(it)) return Math.round(160 * (IMPL_TIER[it.im.tier]?.k || 1));
  return ITEMS[it.id]?.price || 10;
}
export function itemColor(it) {
  if (isGun(it)) return RARITY[GUN_RARITY[it.gun] || 'common'].col;
  if (isImp(it)) return IMPL_TIER[it.im.tier]?.col || '#c8c0a8';
  const p = itemPrice(it); return p >= 1200 ? '#ffcf5a' : p >= 600 ? '#c8a2ff' : p >= 300 ? '#4a9fff' : '#c8c0a8';
}
// подписи имплантов — тут, чтобы не тянуть raid.js
export const IMPLANTS_NM = { dmg: 'Боевой процессор', hp: 'Усиленный каркас', spd: 'Сервоприводы ног', rof: 'Разогнанный спуск', crit: 'Оптический модуль', reload: 'Ловкие пальцы', armor: 'Бронепластины', dash: 'Гироскоп', ammo: 'Подсумок', regen: 'Наноремонт' };
export const IMPLANTS_UNIT = { dmg: '% урона', hp: ' к макс. HP', spd: '% скорости', rof: '% скорострельности', crit: '% крита', reload: '% к перезарядке', armor: ' щита', dash: ' заряд кувырка', ammo: ' к запасу патронов', regen: ' HP/с' };
export function implantLine(im) { const v = im.stat === 'dash' ? Math.round(im.val) : Math.round(im.val * 10) / 10; return `+${v}${IMPLANTS_UNIT[im.stat]}`; }

// ---------------------------------------------------------------- сетки
export const grid = (w, h) => ({ w, h, items: [] });
export function fits(G, it, x, y, r, ignore = it) {
  const [w, h] = dims(it, r);
  if (x < 0 || y < 0 || x + w > G.w || y + h > G.h) return false;
  for (const o of G.items) {
    if (o === ignore || o.uid === ignore?.uid) continue;
    const [ow, oh] = dims(o);
    if (x < o.x + ow && x + w > o.x && y < o.y + oh && y + h > o.y) return false;
  }
  return true;
}
export function autoPlace(G, it, prefer = [0, 1]) {
  for (const r of prefer) for (let y = 0; y < G.h; y++) for (let x = 0; x < G.w; x++) if (fits(G, it, x, y, r, null)) { it.x = x; it.y = y; it.r = r; G.items.push(it); return true; }
  return false;
}
export function removeItem(G, it) { const i = G.items.indexOf(it); if (i >= 0) G.items.splice(i, 1); return i >= 0; }
export function resizeGrid(G, w, h) { G.w = Math.max(G.w, w); G.h = Math.max(G.h, h); return G; }
export const gridValue = (G) => (G ? G.items.reduce((s, it) => s + itemPrice(it), 0) : 0);

// ---------------------------------------------------------------- контейнеры и лут
export const CONTAINERS = {
  crate: { nm: 'Деревянный ящик', g: [4, 3], n: [1, 3], tags: { junk: 3, tool: 2, food: 1, tech: .3 } },
  crate_small: { nm: 'Ящичек', g: [3, 2], n: [1, 2], tags: { junk: 3, food: 1, tool: 1 } },
  mil_crate: { nm: 'Армейский ящик', g: [5, 3], n: [2, 4], tags: { ammo: 3, med: 2, mil: 2, tech: .4 } },
  ammo_box: { nm: 'Цинк', g: [2, 2], n: [1, 2], tags: { ammo: 4, mil: 1 } },
  wardrobe: { nm: 'Шкаф', g: [4, 5], n: [1, 3], tags: { home: 3, val: 1, junk: 1 } },
  dresser: { nm: 'Комод', g: [4, 3], n: [1, 3], tags: { home: 2, val: 1.4, junk: 1 } },
  side_table: { nm: 'Тумбочка', g: [2, 2], n: [0, 2], tags: { home: 2, val: 1, med: .6 } },
  nightstand: { nm: 'Тумбочка', g: [2, 2], n: [0, 2], tags: { home: 2, val: 1, med: .6 } },
  bookcase: { nm: 'Книжный шкаф', g: [4, 4], n: [1, 2], tags: { home: 2, intel: 1 } },
  filing: { nm: 'Картотека', g: [3, 3], n: [1, 3], tags: { intel: 3, tech: 1, val: .4 } },
  locker: { nm: 'Шкафчик', g: [3, 4], n: [1, 3], tags: { med: 2, tool: 1, tech: 1, mil: .5 } },
  safe: { nm: 'Сейф', g: [3, 2], n: [2, 3], tags: { val: 4, intel: 2 } },
  server: { nm: 'Серверная стойка', g: [3, 3], n: [1, 3], tags: { tech: 4, intel: 1 } },
  console: { nm: 'Пульт', g: [3, 2], n: [1, 2], tags: { tech: 3, intel: 1 } },
  dumpster: { nm: 'Мусорный бак', g: [5, 4], n: [1, 4], tags: { junk: 5, food: .5, home: .5 } },
  trash_bag: { nm: 'Мусорный пакет', g: [3, 2], n: [0, 2], tags: { junk: 4 } },
  fridge: { nm: 'Холодильник', g: [3, 4], n: [1, 3], tags: { food: 4 } },
  fridge_small: { nm: 'Холодильник', g: [3, 3], n: [1, 2], tags: { food: 4 } },
  kcab: { nm: 'Кухонный шкаф', g: [3, 2], n: [0, 2], tags: { food: 2, home: 1 } },
  checkout: { nm: 'Касса', g: [2, 2], n: [1, 2], tags: { val: 2, junk: 1 } },
  kiosk: { nm: 'Ларёк', g: [4, 3], n: [1, 3], tags: { food: 2, junk: 2, val: .5, metro: .5 } },
  generator: { nm: 'Генератор', g: [3, 2], n: [1, 2], tags: { tool: 3, tech: 1 } },
  // мастерская: ящики с инструментом и тумба верстака
  ws_toolchest: { nm: 'Инструментальный шкаф', g: [4, 3], n: [1, 3], tags: { tool: 4, junk: 1, tech: .5 } },
  ws_toolbox: { nm: 'Ящик с инструментами', g: [3, 2], n: [1, 2], tags: { tool: 3, junk: 1 } },
  ws_shop_bench: { nm: 'Тумба верстака', g: [3, 3], n: [1, 3], tags: { tool: 3, junk: 2, tech: .5 } },
  shelf_metal: { nm: 'Стеллаж', g: [4, 3], n: [1, 3], tags: { tool: 2, junk: 2, tech: .5 } },
  gondola: { nm: 'Полки магазина', g: [4, 2], n: [1, 2], tags: { food: 2, home: 1 } },
  box: { nm: 'Коробка', g: [3, 2], n: [0, 2], tags: { junk: 2, home: 1 } },
  cart_wood: { nm: 'Телега', g: [4, 3], n: [1, 2], tags: { junk: 2, food: 1, tool: 1 } },
  tent: { nm: 'Палатка', g: [4, 3], n: [1, 3], tags: { food: 2, med: 1, mil: 1 } },
  car: { nm: 'Багажник', g: [5, 3], n: [1, 3], tags: { tool: 2, junk: 2, car: 3 } },
  car_burnt: { nm: 'Сгоревшая машина', g: [3, 2], n: [0, 2], tags: { junk: 3, car: 1 } },
  truck: { nm: 'Кузов грузовика', g: [6, 4], n: [2, 4], tags: { tool: 2, mil: 1, car: 2 } },
  container: { nm: 'Контейнер', g: [6, 4], n: [1, 4], tags: { junk: 2, tool: 2, val: .5, tech: 1, port: 1 } },
  fish_crate: { nm: 'Рыбный ящик', g: [3, 2], n: [0, 2], tags: { food: 3, junk: 1, port: 1 } },
  body: { nm: 'Останки андроида', g: [3, 3], n: [1, 3], tags: { andr: 6, ammo: .6, tech: .5, med: .3 } },
  boss: { nm: 'Тайник босса', g: [5, 4], n: [3, 5], tags: { val: 2, tech: 2, andr: 2, intel: 2 } },
};
// уклон зоны: в бункере — армейское, в офисе — бумаги и электроника
export const ZONE_TAGS = {
  forest: { food: 1.5, home: 1.4, tool: 1.1 }, town: { home: 1.5, val: 1.2, car: 1.1 }, construction: { tool: 2, junk: 1.2 }, bunker: { mil: 2, med: 1.5, intel: 1.5, ammo: 1.4 },
  office: { intel: 2, tech: 1.6 }, skyscraper: { tech: 1.5, val: 1.6, intel: 1.2 }, metro: { junk: 1.4, metro: 3, tech: 1.1 }, highway: { car: 2.5, tool: 1.3 },
  port: { food: 1.4, val: 1.3, port: 2, car: 1 }, mall: { tech: 1.6, home: 1.3, val: 1.3 },
};
function weightedPick(rng, list) { let t = 0; for (const [, w] of list) t += w; let r = rng() * t; for (const [v, w] of list) { r -= w; if (r <= 0) return v; } return list[list.length - 1][0]; }
export function rollLoot(kind, zoneId, zoneIdx, rng = Math.random, rich = false) {
  const C = CONTAINERS[kind] || CONTAINERS.crate;
  const G = grid(C.g[0], C.g[1]);
  const zt = ZONE_TAGS[zoneId] || {};
  const pool = [];
  for (const id in ITEMS) {
    const d = ITEMS[id]; if (!d.f) continue;
    let w = 0; for (const t of d.tags) w = Math.max(w, (C.tags[t] || 0) * (zt[t] || 1));
    if (!w) continue;
    const deep = d.price >= 600 ? 1 + (zoneIdx - 1) * 0.3 : 1;   // ценное чаще в глубоких зонах
    const rk = rich ? (d.price >= 250 ? 2.6 : d.cat === 'junk' ? 0.35 : 1) : 1;   // в тайниках — вкусное, а не болты
    pool.push([id, w * d.f * deep * rk]);
  }
  const n = Math.max(rich ? 2 : 0, C.n[0] + Math.floor(rng() * (C.n[1] - C.n[0] + 1)) + (rng() < 0.08 * zoneIdx ? 1 : 0) + (rich ? 1 : 0));
  if (kind === 'boss') autoPlace(G, { uid: newUid(), id: 'boss_core', x: 0, y: 0, r: 0 });
  for (let i = 0; i < n && pool.length; i++) { const id = weightedPick(rng, pool); autoPlace(G, { uid: newUid(), id, x: 0, y: 0, r: 0 }); }
  for (const it of G.items) it.hid = true;     // содержимое видно только после обыска
  return G;
}

// ---------------------------------------------------------------- 3D-иконки
export const ICON_PX = 24;   // пикселей рендера на клетку: потом растягиваем с «пикселизацией»
const iconCache = new Map();
let TR = null;
function thumbRig() {
  if (TR) return TR;
  const cv = document.createElement('canvas');
  const r = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: false, preserveDrawingBuffer: true });
  r.setPixelRatio(1); r.outputColorSpace = THREE.SRGBColorSpace; r.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff4e8, 0x3a3a44, 2.4));
  const d = new THREE.DirectionalLight(0xffffff, 2.6); d.position.set(1.2, 2, 2.5); scene.add(d);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -50, 50);
  TR = { r, cv, scene, cam };
  return TR;
}
function partMesh(p) {
  const [k] = p; let g, col, x, y, z, o = {};
  const axis = (geo, a) => { if (a === 'x') geo.rotateZ(Math.PI / 2); else if (a === 'z') geo.rotateX(Math.PI / 2); return geo; };
  if (k === 'b') { const [, w, h, d, px, py, pz, c, em] = p; g = new THREE.BoxGeometry(w, h, d); x = px; y = py; z = pz; col = c; o.emi = em; }
  else if (k === 'c') { const [, rr, h, px, py, pz, c, a, seg, em] = p; g = axis(new THREE.CylinderGeometry(rr, rr, h, seg || 10), a); x = px; y = py; z = pz; col = c; o.emi = em; }
  else if (k === 's') { const [, rr, px, py, pz, c, oo = {}] = p; g = new THREE.IcosahedronGeometry(rr, oo.det ?? 1); if (oo.sx) g.scale(oo.sx, 1, 1); if (oo.sy) g.scale(1, oo.sy, 1); x = px; y = py; z = pz; col = c; o = oo; }
  else if (k === 't') { const [, R, rr, px, py, pz, c, oo = {}] = p; g = new THREE.TorusGeometry(R, rr, 6, 18); x = px; y = py; z = pz; col = c; o = oo; }
  const m = new THREE.Mesh(g, o.emi ? new THREE.MeshBasicMaterial({ color: col }) : new THREE.MeshLambertMaterial({ color: col }));
  m.position.set(x, y, z); if (o.rx) m.rotation.x = o.rx; if (o.ry) m.rotation.y = o.ry;
  return m;
}
function iconObject(it) {
  if (isGun(it)) { const { obj } = gunModel(it.gun); const h = new THREE.Group(); obj.rotation.y = Math.PI / 2; h.add(obj); return { obj: h, view: 'side' }; }
  if (isImp(it)) {
    const col = new THREE.Color(IMPL_TIER[it.im.tier]?.col || '#c8c0a8');
    const g = new THREE.Group();
    g.add(partMesh(['b', .1, .1, .012, 0, 0, 0, 0x1a2a2a]));
    g.add(partMesh(['b', .05, .05, .014, 0, 0, .002, col.getHex(), 1]));
    for (let i = -2; i <= 2; i++) { g.add(partMesh(['b', .008, .03, .006, i * .018, .06, 0, 0xd8b040])); g.add(partMesh(['b', .008, .03, .006, i * .018, -.06, 0, 0xd8b040])); }
    return { obj: g, view: 'front' };
  }
  const d = ITEMS[it.id]; const ic = d?.ic || {};
  if (ic.p) { const o = buildProp(ic.p); if (o) return { obj: o, view: 'iso' }; }
  if (ic.f) { const o = furniture(ic.f); if (o) return { obj: o, view: 'iso' }; }
  const g = new THREE.Group(); for (const p of ic.b || [['b', .1, .1, .1, 0, 0, 0, 0x8a8a8a]]) g.add(partMesh(p));
  return { obj: g, view: 'front' };
}
const VIEWS = { side: [0.12, 0.25], front: [0.35, 0.45], iso: [0.7, 0.42] };   // [рыскание, тангаж]
export function iconURL(it) {
  const key = isGun(it) ? 'g:' + it.gun : isImp(it) ? 'm:' + it.im.tier : it.id;
  if (iconCache.has(key)) return iconCache.get(key);
  let url = '';
  try {
    const T = thumbRig();
    const [bw, bh] = baseDims(it);
    const pw = bw * ICON_PX, ph = bh * ICON_PX;
    T.r.setSize(pw, ph, false);
    const { obj, view } = iconObject(it);
    const holder = new THREE.Group(); holder.add(obj); T.scene.add(holder);
    const [yaw, pitch] = VIEWS[view];
    // камера смотрит на предмет под углом; кадр подгоняем под габарит в осях камеры
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    T.cam.position.copy(dir.multiplyScalar(10)); T.cam.up.set(0, 1, 0); T.cam.lookAt(0, 0, 0); T.cam.updateMatrixWorld(true);
    holder.updateMatrixWorld(true);
    const inv = T.cam.matrixWorldInverse, v = new THREE.Vector3();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    holder.traverse((o) => { if (!o.isMesh) return; const pos = o.geometry.attributes.position; for (let i = 0; i < pos.count; i += Math.max(1, Math.floor(pos.count / 400))) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); } });
    if (!isFinite(x0)) { x0 = -1; x1 = 1; y0 = -1; y1 = 1; }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; let hw = (x1 - x0) / 2 * 1.12, hh = (y1 - y0) / 2 * 1.12;
    const asp = pw / ph; if (hw / hh > asp) hh = hw / asp; else hw = hh * asp;
    T.cam.left = cx - hw; T.cam.right = cx + hw; T.cam.top = cy + hh; T.cam.bottom = cy - hh; T.cam.updateProjectionMatrix();
    T.r.render(T.scene, T.cam);
    url = T.cv.toDataURL('image/png');
    T.scene.remove(holder);
  } catch (e) { console.warn('icon', key, e); }
  iconCache.set(key, url);
  return url;
}
