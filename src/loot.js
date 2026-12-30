// Хабар: база предметов, сетки инвентаря (как в Таркове), таблицы лута контейнеров и 3D-иконки.
// Предмет — { uid, id, x, y, r }, у ствола ещё gun/mods, у импланта im. r=1 — повёрнут на 90°.
import * as THREE from 'three';
import { supplyCase, lootSurface } from './loot-art.js';
import { GUNS, GUN_RARITY, RARITY, AFFIXES, gunModel } from './weapons.js';
import { buildProp } from './props.js';
import { furniture, ASSETS, grenadeMesh } from './assets.js';

export const CUR = 'КР';
export const KR = '<i class="kr"></i>';   // иконка кредитов (ui.css .kr)
export const kr = (n) => `<span class="krv">${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${KR}</span>`;
let uidN = 0;
export const newUid = () => 'i' + Date.now().toString(36) + (uidN++).toString(36) + Math.random().toString(36).slice(2, 5);

// Лицо рулона изоленты: витки и блик — в текстуре (автор 2026-12-12: мелочь рисуем текстурой, а не кусочками
// примитивов). 32×32, тянется с NearestFilter, поэтому рисунок остаётся пиксельным.
let tapeTex = null;
function tapeFace() {
  if (tapeTex) return tapeTex;
  const S = 32, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d');
  c.fillStyle = '#2a4fc0'; c.fillRect(0, 0, S, S);
  c.strokeStyle = '#2445ad'; c.lineWidth = 1;
  for (const r of [8, 11, 14]) { c.beginPath(); c.arc(16, 16, r, 0, Math.PI * 2); c.stroke(); }
  // блик: в текстуре вертикальная полоска — на лице рулона она ляжет горизонтальной вверху слева
  c.fillStyle = '#cfe0ff'; c.fillRect(12, 22, 2, 6);
  tapeTex = new THREE.CanvasTexture(cv);
  tapeTex.magFilter = tapeTex.minFilter = THREE.NearestFilter;
  tapeTex.generateMipmaps = false; tapeTex.colorSpace = THREE.SRGBColorSpace;
  return tapeTex;
}

// ---------------------------------------------------------------- база предметов
// cat: junk хлам · tech электроника · val ценности · andr детали андроидов · med медицина · food провизия · ammo · intel
// f — частота, tags — где встречается, ic — из чего рисовать иконку
const P = (o) => o.use ? {stack:10, ...o} : o;
export const ITEMS = {
  bolts: P({ nm: 'Болты и гайки', w: 1, h: 1, price: 35, cat: 'junk', f: 10, tags: ['junk', 'tool', 'car'], ic: { b: [['c', .022, .1, 0, 0, 0, 0x9a9a9a, 'x'], ['c', .04, .025, -.02, .045, 0, 0x8a8a8a, 'y', 6], ['c', .04, .025, .03, -.04, .01, 0x7a7a7a, 'y', 6], ['c', .018, .08, .01, .0, .05, 0xa0a0a0, 'z']] }, ds: 'Болты и гайки вперемешку, ржавые и не очень. Ходовой крепёж в мастерских.' }),
  // изолента и лечит, и идёт в крафт (решение автора 2026-12-12): синяя, сплющенная, с бликами
  tape: P({ nm: 'Изолента', w: 1, h: 1, price: 55, cat: 'junk', f: 9, tags: ['junk', 'tool', 'home', 'med'], use: { hp: 12, nm: 'Замотаться' }, ic: { b: [['c', .042, .026, 0, 0, 0, 0x2a4fc0, 'z', 8, 0, tapeFace()], ['c', .015, .031, 0, 0, 0, 0x0e1836, 'z', 8]] }, ds: 'Синяя изолента, рулон почти целый. У андроидов идёт на всё: проводку, ручки, шланги, треснувший корпус. Санко заматывает ею трещины в боку.' }),
  matches: P({ nm: 'Спички', w: 1, h: 1, price: 25, cat: 'junk', f: 8, tags: ['home', 'food', 'junk'], ic: { b: [['b', .1, .06, .02, 0, 0, 0, 0xd8a030], ['b', .1, .015, .021, 0, .02, 0, 0x6a2a1a]] }, ds: 'Спички из депо. Головки крошатся, но огонь дают.' }),
  cigs: P({ nm: 'Сигареты «БеломорХ»', w: 1, h: 1, price: 80, cat: 'junk', f: 7, tags: ['home', 'junk', 'metro', 'car'], ic: { p: 'cig_pack', o: { lbl: 48 } }, ds: 'Папиросы с угольным фильтром. В обмене пачка дороже денег.' }),
  wires: P({ nm: 'Медные провода', w: 2, h: 1, price: 110, cat: 'junk', f: 7, tags: ['tool', 'tech', 'junk', 'car'], ic: { b: [['t', .1, .012, -.05, 0, 0, 0xc87a3a], ['t', .09, .012, .04, 0, .01, 0xb86a2a], ['t', .08, .012, .0, .02, -.01, 0xd88a4a]] }, ds: 'Медные провода, смотанные в кольцо. Медь сдаётся дороже.' }),
  battery: P({ nm: 'Батарейки', w: 1, h: 1, price: 70, cat: 'tech', f: 9, tags: ['tech', 'tool', 'mil', 'home', 'metro'], ic: { b: [['c', .022, .1, -.026, 0, 0, 0x2a2a2a, 'y'], ['c', .022, .1, .026, 0, 0, 0x2a2a2a, 'y'], ['c', .023, .03, -.026, .035, 0, 0xd8a020, 'y'], ['c', .023, .03, .026, .035, 0, 0xd8a020, 'y']] }, ds: 'Батарейки из автоматов и фонарей. Заряжены наполовину.' }),
  plugs: P({ nm: 'Свечи зажигания', w: 1, h: 1, price: 120, cat: 'junk', f: 6, tags: ['car', 'tool'], ic: { b: [['c', .015, .12, -.02, 0, 0, 0xe8e8e0, 'y'], ['c', .022, .03, -.02, -.03, 0, 0x8a8a8a, 'y', 6], ['c', .015, .12, .03, 0, 0, 0xe8e8e0, 'y'], ['c', .022, .03, .03, -.03, 0, 0x8a8a8a, 'y', 6]] }, ds: 'Свечи зажигания в масле, из старого двигателя.' }),
  wrench: P({ nm: 'Набор ключей', w: 2, h: 1, price: 240, cat: 'junk', f: 5, tags: ['tool', 'car'], ic: { b: [['b', .3, .025, .03, 0, 0, 0, 0xa8aab0], ['t', .03, .012, -.15, 0, 0, 0xa8aab0], ['b', .26, .02, .025, .01, .045, 0, 0x8a8c90]] }, ds: 'Набор ключей на кольце. Размеры не подписаны, подбирать на глаз.' }),
  drill: P({ nm: 'Дрель', w: 2, h: 2, price: 460, cat: 'junk', f: 3, tags: ['tool'], ic: { b: [['b', .22, .07, .07, 0, .06, 0, 0x2a6ac8], ['b', .06, .16, .06, -.04, -.04, 0, 0x2a2a2a], ['c', .012, .1, .15, .06, 0, 0x9a9a9a, 'x']] }, ds: 'Дрель с патроном под сверло на восемь. Кабель обрезан, мотор крутит.' }),
  car_bat: P({ nm: 'Автоаккумулятор', w: 2, h: 2, price: 380, cat: 'junk', f: 3, tags: ['car'], ic: { b: [['b', .26, .18, .17, 0, 0, 0, 0x2a2a2a], ['b', .27, .02, .18, 0, .1, 0, 0x3a6ac8], ['c', .018, .03, -.08, .12, 0, 0xc83020, 'y'], ['c', .018, .03, .08, .12, 0, 0x9a9a9a, 'y']] }, ds: 'Автоаккумулятор, тяжёлый. Держит заряд, если не ронять.' }),
  // инструмент и хозяйственный хлам: модели мастерской и улицы
  crowbar: P({ nm: 'Лом', w: 2, h: 1, price: 220, cat: 'junk', f: 3, tags: ['tool', 'junk', 'car'], ic: { p: 'loot_crowbar' }, ds: 'Стальной лом с загнутым концом. Вскрывает двери и ящики, вес чувствуется в руке.' }),
  hammer: P({ nm: 'Молоток', w: 2, h: 1, price: 160, cat: 'junk', f: 4, tags: ['tool', 'junk', 'home'], ic: { p: 'loot_hammer' }, ds: 'Слесарный молоток на дубовой ручке. Ручка тёмная от ладони.' }),
  wrench_key: P({ nm: 'Ключ гаечный', w: 2, h: 1, price: 200, cat: 'junk', f: 3, tags: ['tool', 'junk', 'car'], ic: { p: 'loot_wrench' }, ds: 'Рожковый ключ на тридцать два. В мастерских за такой платят как за новый.' }),
  screwdriver: P({ nm: 'Отвёртка', w: 1, h: 2, price: 120, cat: 'junk', f: 4, tags: ['tool', 'junk', 'home'], ic: { p: 'loot_screwdriver' }, ds: 'Крестовая отвёртка, ручка потёртая. Ею разбирают почти всё в городе.' }),
  bucket_metal: P({ nm: 'Ведро', w: 2, h: 2, price: 70, cat: 'junk', f: 3, tags: ['tool', 'junk', 'home'], ic: { p: 'loot_bucket' }, ds: 'Оцинкованное ведро с вмятиной сбоку. Носят воду и уголь.' }),
  tire: P({ nm: 'Покрышка', w: 2, h: 2, price: 240, cat: 'junk', f: 2, tags: ['car', 'tool', 'junk'], ic: { p: 'loot_tire' }, ds: 'Лысая покрышка на литом диске. Резину принимают дороже металла.' }),
  cable_spool: P({ nm: 'Катушка с кабелем', w: 2, h: 2, price: 150, cat: 'junk', f: 3, tags: ['tool', 'tech', 'junk'], ic: { p: 'loot_spool' }, ds: 'Деревянная катушка с обмоткой. Медь внутри — ходовая валюта мастерских.' }),
  plank: P({ nm: 'Доска с гвоздями', w: 3, h: 1, price: 50, cat: 'junk', f: 3, tags: ['tool', 'junk'], ic: { p: 'loot_plank' }, ds: 'Обрезок доски, гвозди торчат вверх. Годится на растопку.' }),
  pipe: P({ nm: 'Труба с муфтой', w: 3, h: 1, price: 90, cat: 'junk', f: 2, tags: ['tool', 'junk', 'mil'], ic: { p: 'loot_pipe' }, ds: 'Кусок ржавой трубы с двумя муфтами. В укрытиях из таких делают стойки и ловушки.' }),
  cone: P({ nm: 'Конус дорожный', w: 1, h: 1, price: 60, cat: 'junk', f: 3, tags: ['junk', 'tool', 'car'], ic: { p: 'loot_cone' }, ds: 'Оранжевый конус с отражающей полосой и сколом на боку. Ставят у ям и перекрытий.' }),
  trashcan: P({ nm: 'Урна', w: 2, h: 2, price: 80, cat: 'junk', f: 3, tags: ['home', 'junk'], ic: { p: 'loot_trashcan' }, ds: 'Металлическая урна с крышкой.' }),
  pillow: P({ nm: 'Подушка', w: 2, h: 1, price: 90, cat: 'junk', f: 3, tags: ['home', 'junk'], ic: { p: 'loot_pillow' }, ds: 'Подушка в серую полоску. Спать можно, на ветошь тоже пойдёт.' }),
  blender: P({ nm: 'Блендер', w: 2, h: 2, price: 300, cat: 'junk', f: 1.5, tags: ['home', 'tech', 'junk'], ic: { p: 'loot_blender' }, ds: 'Кухонный блендер, чаша треснула. Мотор живой.' }),
  hookah: P({ nm: 'Кальян «Инсомния»', w: 2, h: 2, price: 550, cat: 'junk', f: 1.2, tags: ['junk', 'home', 'val'], ic: { p: 'loot_hookah' }, ds: 'Кальян из клуба. Колба целая, шланг прожжён, латунь тяжёлая.' }),
  cigs_mild: P({ nm: 'Сигареты «Майлд 7»', w: 1, h: 1, price: 95, cat: 'junk', f: 3, tags: ['junk', 'home', 'metro'], ic: { p: 'cig_pack', o: { lbl: 44 } }, ds: 'Пачка с голубой горой на этикетке. На обмене ценится чуть выше «БеломорХ».' }),
  gas: P({ nm: 'Канистра бензина', w: 2, h: 2, price: 200, cat: 'junk', f: 4, tags: ['car', 'tool', 'mil'], ic: { p: 'gas_can' }, ds: 'Канистра бензина с завинченной крышкой. Полная.' }),
  rope: P({ nm: 'Моток верёвки', w: 2, h: 2, price: 60, cat: 'junk', f: 4, tags: ['tool', 'port', 'junk'], ic: { p: 'rope_coil' }, ds: 'Моток верёвки с узлом на конце. Восемь метров, если растянуть.' }),
  books: P({ nm: 'Старые книги', w: 2, h: 1, price: 45, cat: 'junk', f: 6, tags: ['home', 'intel'], ic: { f: 'books' }, ds: 'Старые книги в твёрдых обложках.' }),
  teddy: P({ nm: 'Плюшевый мишка', w: 2, h: 2, price: 140, cat: 'junk', f: 3, tags: ['home'], ic: { f: 'bear' }, ds: 'Плюшевый мишка с оторванным ухом.' }),
  vhs: P({ nm: 'Видеокассета', w: 1, h: 1, price: 120, cat: 'junk', f: 5, tags: ['home', 'intel'], ic: { b: [['b', .19, .025, .1, 0, 0, 0, 0x1a1a1a], ['b', .1, .026, .05, 0, .0, .0, 0xe8e0c8], ['c', .02, .028, -.05, 0, 0, 0xffffff, 'y'], ['c', .02, .028, .05, 0, 0, 0xffffff, 'y']] }, ds: 'Видеокассета с наклейкой от руки. Что на ней записано, знал только владелец.' }),
  tokens: P({ nm: 'Жетоны метро', w: 1, h: 1, price: 90, cat: 'junk', f: 6, tags: ['metro', 'home'], ic: { b: [['c', .03, .006, -.02, 0, 0, 0xc8a050, 'z'], ['c', .03, .006, .02, .01, .01, 0xd8b060, 'z'], ['c', .03, .006, 0, -.025, .02, 0xb89040, 'z']] }, ds: 'Жетоны метро на кольце. Турникеты в городе давно не работают.' }),
  // провизия и медицина
  tushonka: P({ nm: 'Энергетик «RED BYTE»', w: 1, h: 1, price: 60, cat: 'food', f: 9, tags: ['food', 'mil', 'home', 'soda'], use: { hp: 10, nm: 'Выпить' }, ic: { p: 'can', o: { lbl: 13 } }, ds: 'Энергетик для андроидов: литий, синтетический таурин, вкус красной ягоды. Будит контуры после простоя.' }),
  water: P({ nm: 'Бутылка воды', w: 1, h: 2, price: 50, cat: 'food', f: 8, tags: ['food', 'home', 'mil'], use: { hp: 6, nm: 'Выпить' }, ic: { p: 'bottle', o: { lbl: 73 } }, ds: 'Вода с электролитами. Андроиду охлаждает контуры, человеку просто вода.' }),
  vodka: P({ nm: 'Лимонад с электролитами', w: 1, h: 2, price: 160, cat: 'food', f: 4, tags: ['food', 'home', 'port', 'soda'], use: { hp: 4, nm: 'Глотнуть' }, ic: { p: 'bottle', o: { lbl: 74 } }, ds: 'Газировка с калием, натрием и лимоном. Возвращает проводимость после перегрева.' }),
  fish: P({ nm: 'Вяленая вобла', w: 2, h: 1, price: 70, cat: 'food', f: 5, tags: ['food', 'port'], use: { hp: 8, nm: 'Съесть' }, ic: { b: [['s', .05, 0, 0, 0, 0xb8904a, { sx: 3.2 }], ['b', .05, .06, .01, .17, 0, 0, 0xa8803a]] }, ds: 'Вяленая вобла, солёная. Из тех, что продают у перехода.' }),
  // рескины для торговых автоматов: еда и питьё для андроидов (этикетки из assets/atlas/labels)
  ion_charge: P({ nm: 'Энергетик «Ион-заряд»', w: 1, h: 1, price: 70, cat: 'food', f: 3, tags: ['food', 'metro', 'home', 'soda'], use: { hp: 8, regen: 1, t: 10, nm: 'Выпить' }, ic: { p: 'can', o: { lbl: 18 } }, ds: 'Ионный энергетик для андроидов. Держит заряд ещё десяток секунд после последнего глотка.' }),
  adrena: P({ nm: 'Энергетик «Адрена X»', w: 1, h: 1, price: 75, cat: 'food', f: 2, tags: ['food', 'metro', 'soda'], use: { hp: 9, nm: 'Выпить' }, ic: { p: 'can', o: { lbl: 15 } }, ds: 'Кислотно-зелёный энергетик. На банке мелко: «для синтетических организмов, людям не больше одной в сутки».' }),
  ramune: P({ nm: 'Рамунэ «Электро»', w: 1, h: 1, price: 45, cat: 'food', f: 3, tags: ['food', 'home', 'soda'], use: { hp: 5, nm: 'Выпить' }, ic: { p: 'can', o: { lbl: 8 } }, ds: 'Шипучка с шариком в горлышке и солями калия. Курьеры берут её чаще остальных.' }),
  melon_soda: P({ nm: 'Дынная содовая', w: 1, h: 1, price: 45, cat: 'food', f: 3, tags: ['food', 'home', 'soda'], use: { hp: 5, nm: 'Выпить' }, ic: { p: 'can', o: { lbl: 9 } }, ds: 'Зелёная газировка с электролитами. Очень сладкая.' }),
  sakura_cola: P({ nm: 'Сакура-кола', w: 1, h: 1, price: 50, cat: 'food', f: 2, tags: ['food', 'home', 'metro', 'soda'], use: { hp: 6, nm: 'Выпить' }, ic: { p: 'can', o: { lbl: 21 } }, ds: 'Кола с лепестками сакуры и магнием. По рекламе смазывает суставные приводы.' }),
  beer_z: P({ nm: 'Пиво «Зет»', w: 1, h: 1, price: 70, cat: 'food', f: 2, tags: ['food', 'home', 'port'], use: { hp: 4, nm: 'Глотнуть' }, ic: { p: 'can', o: { lbl: 76 } }, ds: 'Светлое пиво на электролитной воде. Андроида не берёт.' }),
  beer_dark: P({ nm: 'Тёмное пиво', w: 1, h: 1, price: 80, cat: 'food', f: 2, tags: ['food', 'home', 'port'], use: { hp: 5, nm: 'Глотнуть' }, ic: { p: 'can', o: { lbl: 77 } }, ds: 'Тёмное пиво с графитовой пастой. Для андроидов старых серий.' }),
  chuhai: P({ nm: 'Стронг-тюхай 9%', w: 1, h: 1, price: 85, cat: 'food', f: 2, tags: ['food', 'home', 'port'], use: { hp: 3, regen: 1, t: 8, nm: 'Глотнуть' }, ic: { p: 'can', o: { lbl: 90 } }, ds: 'Крепкий цитрусовый коктейль. У андроидов от него лёгкая перезагрузка: мир плывёт, боль уходит.' }),
  green_tea: P({ nm: 'Зелёный чай «Альфа»', w: 1, h: 1, price: 45, cat: 'food', f: 3, tags: ['food', 'home', 'metro'], use: { hp: 5, nm: 'Выпить' }, ic: { p: 'can', o: { lbl: 24 } }, ds: 'Холодный зелёный чай. Без сахара, с натрием и антиоксидантами для синтетической кожи.' }),
  can_coffee: P({ nm: 'Кофе «М» в банке', w: 1, h: 1, price: 55, cat: 'food', f: 3, tags: ['food', 'metro', 'home'], use: { hp: 4, regen: .5, spd: 3, turboMax: 5, t: 15, nm: 'Выпить' }, ic: { p: 'can', o: { lbl: 27 } }, ds: 'Горячий кофе из автомата, банка греется сама. С электролитами.' }),
  coffee_energy: P({ nm: 'Кофейный энергетик «Турбо»', w: 1, h: 1, price: 850, cat: 'food', f: 1.4, tags: ['food', 'home', 'metro'], use: { hp: 6, spd: 3, turboMax: 5, t: 60, nm: 'Выпить залпом' }, ic: { p: 'can', o: { lbl: 69 } }, ds: 'Густая кофейная смесь с двойным кофеином. Целую минуту басы колотят в висках, а двери хочется открывать с разбега.' }),
  yakitori: P({ nm: 'Якитори в банке', w: 1, h: 1, price: 75, cat: 'food', f: 3, tags: ['food', 'mil', 'home'], use: { hp: 11, nm: 'Съесть' }, ic: { p: 'tin', o: { lbl: 29 } }, ds: 'Куриные шашлычки в соусе. Белок и электролиты.' }),
  curry_tin: P({ nm: 'Карри в банке', w: 1, h: 1, price: 80, cat: 'food', f: 2, tags: ['food', 'mil', 'port'], use: { hp: 12, nm: 'Съесть' }, ic: { p: 'tin', o: { lbl: 31 } }, ds: 'Острое карри с рисом. Перец синтетический.' }),
  saba: P({ nm: 'Скумбрия в собственном соку', w: 1, h: 1, price: 65, cat: 'food', f: 3, tags: ['food', 'port', 'home'], use: { hp: 10, nm: 'Съесть' }, ic: { p: 'tin', o: { lbl: 30 } }, ds: 'Скумбрия в собственном соку. Рыбий жир с солями для андроидов.' }),
  ration_a01: P({ nm: 'Паёк андроида A-01', w: 2, h: 1, price: 120, cat: 'food', f: 2, tags: ['food', 'mil', 'tech'], use: { hp: 18, nm: 'Съесть' }, ic: { p: 'food_box', o: { lbl: 36 } }, ds: 'Суточный паёк: гель, микросмазка, плитка с графеном. Вкус нейтральный, как и обещано.' }),
  maint_jelly: P({ nm: 'Сервисное желе', w: 2, h: 1, price: 140, cat: 'food', f: 1.5, tags: ['food', 'med', 'tech'], use: { hp: 6, regen: 1.5, t: 12, nm: 'Выдавить' }, ic: { p: 'food_box', o: { lbl: 39 } }, ds: 'Желе в мягкой пачке. Медленно разносит электролиты по корпусу.' }),
  energy_gum: P({ nm: 'Энергожвачка', w: 1, h: 1, price: 40, cat: 'food', f: 3, tags: ['food', 'junk', 'metro'], use: { hp: 3, nm: 'Разжевать' }, ic: { p: 'gum_pack', o: { lbl: 58 } }, ds: 'Жвачка с ионной крошкой. Бодрит на пять минут.' }),
  // напитки и еда из автоматов и холодильников: этикетки автора (assets/atlas/labels)
  ichigo_soda: P({ nm: 'Сода «Итиго»', w: 1, h: 1, price: 55, cat: 'food', f: 3.5, tags: ['food', 'home', 'junk', 'soda'], use: { hp: 5, nm: 'Выпить' }, ic: { p: 'can', o: { lbl: 10 } }, ds: 'Клубничная газировка из автомата. Пахнет ягодным ароматизатором.' }),
  lemon_c: P({ nm: 'Лимонад «Лемон C»', w: 1, h: 1, price: 50, cat: 'food', f: 3.5, tags: ['food', 'home', 'junk', 'soda'], use: { hp: 5, nm: 'Выпить' }, ic: { p: 'can', o: { lbl: 11 } }, ds: 'Лимонный лимонад с витамином C. Очень кислый.' }),
  pepsin: P({ nm: 'Кола «Пепсин»', w: 1, h: 1, price: 60, cat: 'food', f: 3, tags: ['food', 'home', 'metro', 'soda'], use: { hp: 6, nm: 'Выпить' }, ic: { p: 'can', o: { lbl: 12 } }, ds: 'Местная кола. Вкус как у больших брендов, цена вдвое ниже.' }),
  monster_z: P({ nm: 'Энергетик «Кайдзю Z»', w: 1, h: 1, price: 80, cat: 'food', f: 3, tags: ['food', 'metro', 'mil', 'soda'], use: { hp: 9, nm: 'Выпить' }, ic: { p: 'can', o: { lbl: 14 } }, ds: 'Энергетик с когтистым зверем на банке. Бодрит.' }),
  yuzu_soda: P({ nm: 'Сода «Юдзу»', w: 1, h: 1, price: 60, cat: 'food', f: 2.5, tags: ['food', 'home', 'port', 'soda'], use: { hp: 6, nm: 'Выпить' }, ic: { p: 'can', o: { lbl: 22 } }, ds: 'Сода с юдзу. Пахнет цитрусом.' }),
  oolong: P({ nm: 'Улун в банке', w: 1, h: 1, price: 55, cat: 'food', f: 3, tags: ['food', 'home', 'metro'], use: { hp: 5, nm: 'Выпить' }, ic: { p: 'can', o: { lbl: 25 } }, ds: 'Холодный улун в банке. Пьют вместо воды.' }),
  hojicha: P({ nm: 'Ходзи-чай в банке', w: 1, h: 1, price: 55, cat: 'food', f: 2.5, tags: ['food', 'home'], use: { hp: 5, nm: 'Выпить' }, ic: { p: 'can', o: { lbl: 26 } }, ds: 'Жареный зелёный чай. Пахнет дымом.' }),
  shochu: P({ nm: 'Сёчу', w: 1, h: 2, price: 170, cat: 'food', f: 2, tags: ['food', 'home', 'port'], use: { hp: 3, nm: 'Глотнуть' }, ic: { p: 'bottle', o: { lbl: 80 } }, ds: 'Сёчу с простой этикеткой. Крепче саке, дешевле виски.' }),
  umeshu: P({ nm: 'Умэсю', w: 1, h: 2, price: 190, cat: 'food', f: 1.6, tags: ['food', 'home', 'val'], use: { hp: 4, nm: 'Глотнуть' }, ic: { p: 'bottle', o: { lbl: 81 } }, ds: 'Сливовое вино. Сладкое, липкое, на обмене ценится.' }),
  sparkling_wine: P({ nm: 'Игристое вино', w: 1, h: 2, price: 240, cat: 'food', f: 1.4, tags: ['food', 'home', 'val'], use: { hp: 4, nm: 'Глотнуть' }, ic: { p: 'bottle', o: { lbl: 82 } }, ds: 'Игристое вино в бутылке с фольгой на горлышке.' }),
  vodka_st: P({ nm: 'Водка «Хакусан»', w: 1, h: 2, price: 200, cat: 'food', f: 1.6, tags: ['food', 'home', 'val'], use: { hp: 2, nm: 'Глотнуть' }, ic: { p: 'liquor', o: { lbl: 4 } }, ds: 'Импортная водка. Этикетка на японском.' }),
  beef_tin: P({ nm: 'Говядина «Гюнику»', w: 1, h: 1, price: 110, cat: 'food', f: 2, tags: ['food', 'mil', 'home'], use: { hp: 16, nm: 'Съесть' }, ic: { p: 'tin', o: { lbl: 28 } }, ds: 'Говядина в собственном соку.' }),
  meatball_tin: P({ nm: 'Мясные шарики в банке', w: 1, h: 1, price: 90, cat: 'food', f: 2.5, tags: ['food', 'home', 'mil'], use: { hp: 14, nm: 'Съесть' }, ic: { p: 'tin', o: { lbl: 32 } }, ds: 'Тефтели в густом соусе.' }),
  tuna_tin: P({ nm: 'Тунец в банке', w: 1, h: 1, price: 80, cat: 'food', f: 3, tags: ['food', 'port', 'home'], use: { hp: 12, nm: 'Съесть' }, ic: { p: 'tin', o: { lbl: 33 } }, ds: 'Тунец хлопьями. Едят с рисом или так.' }),
  veg_tin: P({ nm: 'Овощи в банке', w: 1, h: 1, price: 60, cat: 'food', f: 3, tags: ['food', 'home'], use: { hp: 8, nm: 'Съесть' }, ic: { p: 'tin', o: { lbl: 34 } }, ds: 'Овощи в банке. На этикетке грядка, внутри смесь овощей.' }),
  fruit_tin: P({ nm: 'Фрукты в сиропе', w: 1, h: 1, price: 75, cat: 'food', f: 2.5, tags: ['food', 'home', 'val'], use: { hp: 10, nm: 'Съесть' }, ic: { p: 'tin', o: { lbl: 35 } }, ds: 'Фрукты в сиропе.' }),
  android_a02: P({ nm: 'Паёк андроида A-02', w: 2, h: 1, price: 130, cat: 'food', f: 2, tags: ['food', 'mil', 'tech'], use: { hp: 16, nm: 'Съесть' }, ic: { p: 'food_box', o: { lbl: 37 } }, ds: 'Усиленный паёк: гель, микроэлементы, плитка. Хватает на сутки, если не бегать.' }),
  synth_protein: P({ nm: 'Синтетический протеин', w: 2, h: 1, price: 110, cat: 'food', f: 2, tags: ['food', 'tech', 'mil'], use: { hp: 12, nm: 'Съесть' }, ic: { p: 'food_box', o: { lbl: 40 } }, ds: 'Порошок для людей и стройматериал для андроидов. Разводить чистой водой.' }),
  sake_jelly: P({ nm: 'Саке-желе', w: 1, h: 1, price: 90, cat: 'food', f: 2, tags: ['food', 'home', 'val'], use: { hp: 6, regen: .5, t: 10, nm: 'Выдавить' }, ic: { p: 'food_box', o: { lbl: 60 } }, ds: 'Саке в мягкой пачке. Тёплое, пьянит медленно.' }),
  beer_light: P({ nm: 'Пиво «Саппоро X»', w: 1, h: 1, price: 75, cat: 'food', f: 3, tags: ['food', 'home', 'port'], use: { hp: 4, nm: 'Глотнуть' }, ic: { p: 'beer_can', o: { lbl: 1 } }, ds: 'Светлое пиво из автомата. Холодное.' }),
  beer_dry: P({ nm: 'Пиво «Асахи Драй»', w: 1, h: 1, price: 80, cat: 'food', f: 2.5, tags: ['food', 'home', 'port'], use: { hp: 4, nm: 'Глотнуть' }, ic: { p: 'beer_can', o: { lbl: 2 } }, ds: 'Сухое пиво в серебряной банке.' }),
  medkit: P({ nm: 'Рекомплект первой помощи', w: 1, h: 1, price: 240, cat: 'med', f: 5, tags: ['med', 'mil'], use: { hp: 35, nm: 'Лечиться' }, ic: { b: [['b', .12, .08, .03, 0, 0, 0, 0xe8701a], ['b', .05, .014, .031, 0, 0, 0, 0xffffff], ['b', .014, .05, .031, 0, 0, 0, 0xffffff]] }, ds: 'Рекомплект первой помощи: бинт, жгут, обезболивающее. Срок годности вышел наполовину.' }),
  stim: P({ nm: 'Стимулятор «Пропитал»', w: 1, h: 1, price: 420, cat: 'med', f: 2, tags: ['med', 'mil'], use: { hp: 20, regen: 2, t: 12, nm: 'Уколоться' }, ic: { b: [['c', .012, .1, 0, 0, 0, 0xd8f0ff, 'x'], ['c', .013, .04, .0, 0, 0, 0x2ad87a, 'x'], ['c', .003, .05, .075, 0, 0, 0xcccccc, 'x'], ['c', .02, .01, -.055, 0, 0, 0x3a3a3a, 'x']] }, ds: 'Стимулятор в шприц-тюбике для внутримышечного укола.' }),
  syringe: P({ nm: 'Шприц с обезболивающим', w: 1, h: 2, price: 180, cat: 'med', f: 4, tags: ['med', 'home', 'mil'], use: { hp: 15, nm: 'Уколоться' }, ic: { p: 'loot_syringe' }, ds: 'Одноразовый шприц с мутным раствором. Инструкции на нём нет.' }),
  pills: P({ nm: 'Таблетки от боли', w: 1, h: 1, price: 140, cat: 'med', f: 4, tags: ['med', 'home'], use: { hp: 10, nm: 'Выпить' }, ic: { p: 'loot_pills' }, ds: 'Баночка обезболивающего без половины этикетки.' }),
  ampoule: P({ nm: 'Ампула «Сюри»', w: 1, h: 1, price: 260, cat: 'med', f: 2.5, tags: ['med', 'mil', 'tech'], use: { hp: 8, regen: 1.5, t: 10, nm: 'Разбить и выпить' }, ic: { p: 'loot_ampoule' }, ds: 'Стеклянная ампула с зелёным ремонтным гелем. Пьют из горлышка.' }),
  tourniquet: P({ nm: 'Жгут', w: 1, h: 1, price: 90, cat: 'med', f: 3, tags: ['med', 'mil', 'home'], use: { hp: 6, nm: 'Перетянуть' }, ic: { p: 'loot_tourniquet' }, ds: 'Резиновый жгут с пряжкой. Останавливает кровь.' }),
  // боеприпасы
  // патроны — стак до 100 в клетке (ammo.js), it.n — сколько штук; price — за штуку
  cyberkatana: P({ nm: 'Киберкатана', w: 3, h: 1, price: 600, cat: 'melee', f: 0, tags: [], ds: 'Киберкатану создал преступный синдикат андроидов. Первый клинок полиция изъяла после бойни в ночном клубе.' }),
  ammo: P({ nm: 'Патроны', w: 1, h: 1, price: 4, stack: 100, cat: 'ammo', f: 8, tags: ['ammo', 'mil'], ic: { b: [['b', .1, .06, .06, 0, 0, 0, 0x5a6a3a], ['b', .1, .02, .061, 0, .01, 0, 0xc8b878]] }, ds: 'Патроны россыпью.' }),
  grenade: P({ nm: 'Граната Ф-1', w: 1, h: 1, price: 220, cat: 'ammo', f: 4, tags: ['ammo', 'mil'], stack: 10, ic: { b: [['s', .045, 0, 0, 0, 0x4a5a2a, { sy: 1.25, det: 1 }], ['c', .014, .03, 0, .06, 0, 0x8a8a7a, 'y'], ['b', .012, .06, .012, .02, .05, 0, 0x8a8a7a]] }, ds: 'Граната Ф-1 с целым запалом.' }),
  // электроника
  multitool: P({ stack:10, nm: 'Мультитул M-07', w: 1, h: 2, price: 180, cat: 'tech', f: 3, power: 2, tags: ['tech','tool'], ds: 'Одноразовый дешифратор. Гарантированно открывает замки до второго уровня. Каждый ранг взлома повышает предел на один уровень.' }),
  phone: P({ nm: 'Смартфон', w: 1, h: 1, price: 320, cat: 'tech', f: 5, tags: ['tech', 'home', 'val'], ic: { b: [['b', .07, .14, .01, 0, 0, 0, 0x1a1a1a], ['b', .06, .12, .002, 0, 0, .006, 0x3a7ac8, 1]] }, ds: 'Смартфон с треснувшим экраном. Включается.' }),
  radio: P({ nm: 'Рация «Кенвуд»', w: 1, h: 2, price: 420, cat: 'tech', f: 4, tags: ['tech', 'mil'], ic: { b: [['b', .06, .14, .035, 0, 0, 0, 0x2a2a2a], ['c', .006, .1, .015, .12, 0, 0x1a1a1a, 'y'], ['b', .04, .03, .002, 0, .03, .018, 0x6ac83a, 1]] }, ds: 'Рация «Кенвуд» с антенной. Работает на одной частоте с другими такими же.' }),
  hdd: P({ nm: 'Жёсткий диск', w: 1, h: 1, price: 360, cat: 'tech', f: 5, tags: ['tech', 'intel'], ic: { b: [['b', .1, .14, .02, 0, 0, 0, 0xb8bcc0], ['b', .06, .04, .021, 0, .03, 0, 0xe8e0d0], ['c', .035, .022, 0, -.02, 0, 0x8a8e92, 'z']] }, ds: 'Жёсткий диск на пару терабайт. Что на нём, без компьютера не узнать.' }),
  flash: P({ nm: 'Флешка с данными', w: 1, h: 1, price: 480, cat: 'intel', f: 4, tags: ['intel', 'tech'], ic: { b: [['b', .025, .07, .01, 0, 0, 0, 0xc82a2a], ['b', .018, .025, .006, 0, .045, 0, 0xc8c8c8]] }, ds: 'Флешка с наклейкой «не трогать». Данные внутри ещё читаются.' }),
  cpu: P({ nm: 'Процессор', w: 1, h: 1, price: 650, cat: 'tech', f: 3, tags: ['tech'], ic: { b: [['b', .1, .1, .008, 0, 0, 0, 0x2a6a3a], ['b', .07, .07, .006, 0, 0, .006, 0xc8ccd0]] }, ds: 'Процессор в зелёной подложке. Греется, значит живой.' }),
  gpu: P({ nm: 'Видеокарта', w: 2, h: 1, price: 1500, cat: 'tech', f: 1.2, tags: ['tech'], ic: { b: [['b', .3, .11, .02, 0, 0, 0, 0x1a3a2a], ['b', .28, .1, .03, 0, 0, .02, 0x2a2a2e], ['c', .04, .01, -.07, 0, .04, 0x4a4a52, 'z'], ['c', .04, .01, .07, 0, .04, 0x4a4a52, 'z'], ['b', .02, .12, .03, -.16, 0, 0, 0xb8bcc0]] }, ds: 'Видеокарта с двумя вентиляторами. Стоит дороже всей остальной электроники в комнате.' }),
  laptop: P({ nm: 'Ноутбук', w: 3, h: 2, price: 1100, cat: 'tech', f: 1.5, tags: ['tech', 'intel'], ic: { f: 'laptop' }, ds: 'Ноутбук с потёртой клавиатурой. Батарея держит минут двадцать.' }),
  keyboard: P({ nm: 'Клавиатура', w: 3, h: 1, price: 320, cat: 'tech', f: 3, tags: ['tech', 'home', 'intel'], ic: { p: 'loot_keyboard' }, ds: 'Механическая клавиатура, буквы стёрты. Щёлкает громко.' }),
  mouse: P({ nm: 'Компьютерная мышь', w: 1, h: 1, price: 140, cat: 'tech', f: 3, tags: ['tech', 'home'], ic: { p: 'loot_mouse' }, ds: 'Мышь с потёртой кнопкой. Работает.' }),
  monitor: P({ nm: 'Монитор «Дэнки»', w: 2, h: 2, price: 750, cat: 'tech', f: 2, tags: ['tech', 'home', 'intel'], ic: { p: 'loot_monitor' }, ds: 'Монитор с ручкой для переноски. В темноте показывает помехи.' }),
  speaker: P({ nm: 'Колонка «Ото»', w: 2, h: 2, price: 420, cat: 'tech', f: 2, tags: ['tech', 'home'], ic: { p: 'loot_speaker' }, ds: 'Напольная колонка из клуба. Динамик целый, на корпусе чужие наклейки.' }),
  speaker_small: P({ nm: 'Мини-колонка', w: 1, h: 1, price: 210, cat: 'tech', f: 3, tags: ['tech', 'home'], ic: { p: 'loot_speaker_small' }, ds: 'Настольная колонка с ремешком. Играет тихо.' }),
  tv_old: P({ nm: 'Ламповый телевизор', w: 3, h: 2, price: 900, cat: 'tech', f: 1.5, tags: ['tech', 'home', 'val'], ic: { p: 'loot_tv' }, ds: 'Телевизор в деревянном корпусе. Ловит помехи.' }),
  crt_mon: P({ nm: 'Кинескопный монитор', w: 1, h: 1, price: 480, cat: 'tech', f: 2, tags: ['tech', 'intel', 'home'], ic: { p: 'loot_crt' }, ds: 'Монитор из клуба с ручкой сверху. По экрану бегут зелёные полосы.' }),
  coffee_machine: P({ nm: 'Кофемашина', w: 2, h: 2, price: 800, cat: 'tech', f: 1.2, tags: ['tech', 'home', 'val'], ic: { p: 'loot_coffee' }, ds: 'Рожковая кофемашина с латунной группой. Кофе в городе чаще растворимый.' }),
  microwave: P({ nm: 'Микроволновка', w: 2, h: 2, price: 640, cat: 'tech', f: 1.5, tags: ['tech', 'home'], ic: { p: 'loot_microwave' }, ds: 'Микроволновка с вертушкой. Греет еду.' }),
  radio_nami: P({ nm: 'Приёмник «Нами»', w: 2, h: 1, price: 460, cat: 'tech', f: 2, tags: ['tech', 'home', 'intel'], ic: { p: 'loot_radio' }, ds: 'Сетевой приёмник с растянутой антенной. На длинных волнах ещё ловит чей-то голос.' }),
  // ценности
  cash: P({ nm: 'Пачка купюр', w: 1, h: 1, price: 260, cat: 'val', f: 6, tags: ['val', 'home'], ic: { b: [['b', .15, .02, .07, 0, 0, 0, 0x6a9a5a], ['b', .02, .022, .071, 0, 0, 0, 0xe8e0c8]] }, ds: 'Пачка купюр, перетянутая резинкой.' }),
  watch: P({ nm: 'Часы «Полёт»', w: 1, h: 1, price: 560, cat: 'val', f: 3, tags: ['val', 'home'], ic: { b: [['c', .04, .012, 0, 0, 0, 0xd8b040, 'z', 16], ['c', .034, .013, 0, 0, .001, 0xf0ece0, 'z', 16], ['b', .03, .12, .008, 0, 0, -.004, 0x4a2a1a]] }, ds: 'Часы «Полёт» с металлическим браслетом. На ходу.' }),
  gold: P({ nm: 'Золотая цепь', w: 1, h: 1, price: 900, cat: 'val', f: 2, tags: ['val', 'home'], ic: { b: [['t', .045, .008, -.02, 0, 0, 0xe8c040], ['t', .04, .008, .02, .01, .01, 0xd8b030], ['t', .03, .008, 0, -.03, 0, 0xe8c040]] }, ds: 'Золотая цепь, тяжёлая. Берут на вес.' }),
  icon: P({ nm: 'Икона в окладе', w: 2, h: 2, price: 1700, cat: 'val', f: .8, tags: ['val', 'home'], ic: { b: [['b', .24, .3, .02, 0, 0, 0, 0xc8a030], ['b', .18, .24, .021, 0, 0, .001, 0x5a2a1a], ['s', .035, 0, .05, .012, 0xe8c040, { sy: 1.2 }]] }, ds: 'Икона в окладе, краска потемнела.' }),
  // семейные ценности: кольца, серьги, монеты, карманные часы, шкатулка
  ring: P({ nm: 'Кольцо с камнем', w: 1, h: 1, price: 950, cat: 'val', f: 2, tags: ['val', 'home'], ic: { p: 'loot_ring' }, ds: 'Тонкое кольцо с голубым камнем. Камень не настоящий.' }),
  earrings: P({ nm: 'Серьги с камнями', w: 1, h: 1, price: 780, cat: 'val', f: 2, tags: ['val', 'home'], ic: { p: 'loot_earrings' }, ds: 'Пара серебряных серёг, у одной сломана застёжка. Сдают и по одной.' }),
  coins_old: P({ nm: 'Монеты старой чеканки', w: 1, h: 1, price: 320, cat: 'val', f: 2.5, tags: ['val', 'home', 'metro'], ic: { p: 'loot_coin' }, ds: 'Тяжёлые монеты старой чеканки с гербом.' }),
  pocket_watch: P({ nm: 'Часы карманные', w: 1, h: 1, price: 1200, cat: 'val', f: 1.4, tags: ['val', 'home'], ic: { p: 'loot_pocketwatch' }, ds: 'Карманные часы на цепочке. Отстают на минуту в день, по ним сверяют смены в Убежище.' }),
  casket: P({ nm: 'Шкатулка с инкрустацией', w: 2, h: 2, price: 1500, cat: 'val', f: 1, tags: ['val', 'home'], ic: { p: 'loot_casket' }, ds: 'Деревянная шкатулка с латунной инкрустацией. Внутри пахнет нафталином.' }),
  coffee_can: P({ nm: 'Банка кофе', w: 1, h: 1, price: 480, cat: 'val', f: 1.2, tags: ['val', 'home', 'food'], ic: { p: 'loot_coffeejar' }, ds: 'Жестяная банка молотого кофе. Настоящий кофе пропал с полок девять лет назад, такие банки остались на старых складах.' }),
  keycard: P({ nm: 'Ключ-карта доступа', w: 1, h: 1, price: 850, cat: 'intel', f: 0, tags: ['intel', 'mil', 'tech'], ic: { b: [['b', .085, .055, .003, 0, 0, 0, 0xe8e8e0], ['b', .085, .012, .004, 0, .012, 0, 0xc83020], ['b', .02, .02, .004, -.025, -.01, 0, 0xd8b040]] }, ds: 'Ключ-карта с красной полосой доступа.' }),
  docs: P({ nm: 'Секретные документы', w: 1, h: 2, price: 1000, cat: 'intel', f: 1.2, tags: ['intel', 'mil'], ic: { b: [['b', .14, .2, .015, 0, 0, 0, 0xc8a870], ['b', .06, .03, .016, .02, .05, 0, 0xc82a2a]] }, ds: 'Секретные документы в папке с печатью.' }),
  // бумаги и носители: дискета, диск, письмо, блокнот
  floppy: P({ nm: 'Дискета 3,5″', w: 1, h: 1, price: 350, cat: 'intel', f: 2.5, tags: ['intel', 'tech', 'home'], ic: { p: 'loot_floppy' }, ds: 'Дискета на 1,44 мегабайта. На наклейке чьим-то почерком: «НЕ СТИРАТЬ».' }),
  cd: P({ nm: 'Лазерный диск', w: 1, h: 1, price: 380, cat: 'intel', f: 2, tags: ['intel', 'tech'], ic: { p: 'loot_cd' }, ds: 'Диск с радужным отливом, царапина поперёк дорожки. Половина данных читается.' }),
  letter: P({ nm: 'Письмо', w: 1, h: 1, price: 220, cat: 'intel', f: 3, tags: ['intel', 'home', 'metro'], ic: { p: 'loot_letter' }, ds: 'Запечатанный конверт с маркой. Без обратного адреса.' }),
  notebook: P({ nm: 'Записная книжка', w: 1, h: 2, price: 320, cat: 'intel', f: 2, tags: ['intel', 'home', 'tech'], ic: { p: 'loot_notebook' }, ds: 'Книжка в клеёнчатой обложке, исписана кодами и явками. Последняя страница вырвана.' }),
  // детали андроидов
  servo: P({ nm: 'Сервопривод', w: 1, h: 1, price: 260, cat: 'andr', f: 8, tags: ['andr'], ic: { b: [['b', .08, .06, .06, 0, 0, 0, 0x4a4e56], ['c', .02, .05, .045, 0, 0, 0xb8bcc0, 'x'], ['c', .03, .07, 0, .0, 0, 0x2a2e36, 'z']] }, ds: 'Сервопривод с вала.' }),
  optic: P({ nm: 'Оптический сенсор', w: 1, h: 1, price: 380, cat: 'andr', f: 6, tags: ['andr'], ic: { b: [['c', .04, .05, 0, 0, 0, 0x2a2e36, 'z', 10], ['s', .026, 0, 0, .025, 0xff3020, { emi: 1 }]] }, ds: 'Оптический сенсор с красной линзой. Видит в темноте.' }),
  cell: P({ nm: 'Силовая ячейка', w: 1, h: 2, price: 520, cat: 'andr', f: 4, tags: ['andr', 'tech'], ic: { b: [['c', .04, .18, 0, 0, 0, 0x3a3e46, 'y', 8], ['c', .042, .05, 0, 0, 0, 0x30e0ff, 'y', 8, 1]] }, ds: 'Силовая ячейка андроида. Заряжена наполовину, судя по индикатору.' }),
  plating: P({ nm: 'Бронепластина корпуса', w: 2, h: 2, price: 320, cat: 'andr', f: 5, tags: ['andr'], ic: { b: [['b', .26, .3, .03, 0, 0, 0, 0xd8d8d0], ['b', .2, .02, .032, 0, .06, 0, 0x8a8a8a], ['b', .2, .02, .032, 0, -.06, 0, 0x8a8a8a]] }, ds: 'Бронепластина корпуса с двумя рёбрами. Краска облезла, металл целый.' }),
  core: P({ nm: 'Ядро андроида', w: 1, h: 1, price: 1300, cat: 'andr', f: 1, tags: ['andr'], ic: { b: [['s', .045, 0, 0, 0, 0x40f0ff, { emi: 1, det: 1 }], ['t', .06, .006, 0, 0, 0, 0xb8bcc0], ['t', .06, .006, 0, 0, 0, 0xb8bcc0, { ry: 1.57 }]] }, ds: 'Ядро андроида, ещё тёплое. Используется как запчасть.' }),
  boss_core: P({ nm: 'Сердце босса', w: 2, h: 2, price: 4200, cat: 'andr', f: 0, tags: [], ic: { b: [['s', .1, 0, 0, 0, 0xff3020, { emi: 1, det: 1 }], ['t', .14, .012, 0, 0, 0, 0xd8b040], ['t', .13, .012, 0, 0, 0, 0xd8b040, { ry: 1.57 }], ['t', .12, .01, 0, 0, 0, 0x8a8a8a, { rx: 1.57 }]] }, ds: 'Сердце босса, размером с кулак. Тяжёлое, светится и не остывает.' }),
  // модификация ствола (автор 2026-12-09): несёт один аффикс (it.af), продаёт Фитиль, ставит Латка в сетке крафта.
  // Модель пока заглушка: белая коробка с надписью MOD (modBox ниже). Цена и цвет — по редкости аффикса (MOD_RR)
  mod: P({ nm: 'Модификация', w: 1, h: 1, price: 150, cat: 'mod', f: 0, tags: [], ds: 'Съёмная деталь ствола: ставится в гнездо и меняет характеристики оружия.' }),
};
// редкость аффиксов-модов; akimbo модом не бывает (собирается у Латки из двух одинаковых одноручных стволов)
export const MOD_RR = { wide: 'common', light: 'common', choke: 'common', preda: 'uncommon', vamp: 'uncommon', ap: 'uncommon', sharp: 'rare', fast: 'epic', feed: 'legend' };
export const MOD_PRICE = { common: 300, uncommon: 450, rare: 650, epic: 950, legend: 1400 };   // у Фитиля; скупка — половина
export const isMod = (it) => it.id === 'mod';
// стволы в сетке (ширина × высота)
export const GUN_SIZE = { epistol: [2, 1], pistol: [2, 1], ricochet: [2, 1], vanquish: [2, 1], smg: [3, 2], eshotgun: [3, 2], chicken: [3, 2], xbow: [3, 2], shotgun: [4, 1], dbl: [4, 1], carbine: [4, 1], civar: [4, 2], railgun: [4, 2], flamer: [4, 2], sniper: [5, 1], lmg: [5, 2], rocket: [5, 2] };
export const GUN_SELL = { pistol: 80, epistol: 90, smg: 180, shotgun: 200, dbl: 190, ricochet: 220, vanquish: 300, carbine: 260, civar: 370, xbow: 320, flamer: 350, eshotgun: 300, chicken: 450, railgun: 550, lmg: 600, sniper: 750, rocket: 800 };
export const IMPL_TIER = { common: { nm: 'обычный', col: '#c8c0a8', k: 1 }, rare: { nm: 'редкий', col: '#4a9fff', k: 1.6 }, epic: { nm: 'эпический', col: '#c8a2ff', k: 2.4 } };
export const CAT = {
  junk: { nm: 'Хлам', bg: '#2e2c26' }, tech: { nm: 'Электроника', bg: '#1c303c' }, val: { nm: 'Ценности', bg: '#3e3214' }, andr: { nm: 'Детали андроидов', bg: '#34203a' },
  med: { nm: 'Медицина', bg: '#3c1a1a' }, food: { nm: 'Провизия', bg: '#263218' }, ammo: { nm: 'Боеприпасы', bg: '#342a14' }, intel: { nm: 'Информация', bg: '#1a2638' },
  melee: { nm: 'Ближний бой', bg: '#30202f' },
  gun: { nm: 'Оружие', bg: '#22262a' }, imp: { nm: 'Имплант', bg: '#18282a' }, mod: { nm: 'Модификация', bg: '#2a2a30' },
};

// ---------------------------------------------------------------- свойства экземпляра
export const isGun = (it) => it.id === 'gun';
export const isImp = (it) => it.id === 'imp';
export function baseDims(it) { if (isGun(it)) return GUN_SIZE[it.gun] || [3, 1]; if (isImp(it)) return [1, 1]; const d = ITEMS[it.id]; return d ? [d.w, d.h] : [1, 1]; }
export function dims(it, r = it.r) { const [w, h] = baseDims(it); return r ? [h, w] : [w, h]; }
export function itemName(it) {
  if(it.accessNote)return 'Записка · '+it.accessNote.split(' / ')[0];
  if(it.id==='keycard'&&it.tag)return 'Разовый ключ '+it.tag;
  if (isGun(it)) return GUNS[it.gun]?.nm || it.gun;
  if (isImp(it)) return IMPLANTS_NM[it.im.stat] || 'Имплант';
  if (isMod(it)) return `Мод «${AFFIXES[it.af]?.nm || '?'}»`;
  return ITEMS[it.id]?.nm || it.id;
}
export function itemCat(it) { return isGun(it) ? 'gun' : isImp(it) ? 'imp' : (ITEMS[it.id]?.cat || 'junk'); }
export function itemPrice(it) {
  if(it.accessNote||it.cardId)return 0;
  if (isGun(it) && it.issued) return 50;
  if (isGun(it)) return Math.round((GUN_SELL[it.gun] || 200) * (1 + 0.25 * ((it.mods?.affixes || []).length) - 0.2 * ((it.mods?.defects || []).length)));
  if (isImp(it)) return Math.round(160 * (IMPL_TIER[it.im.tier]?.k || 1));
  if (it.id === 'ammo') return Math.round(ITEMS.ammo.price * (it.n == null ? 40 : it.n));
  if (isMod(it)) return Math.round((MOD_PRICE[MOD_RR[it.af]] || 300) / 2);
  return (ITEMS[it.id]?.price || 10) * stackCount(it);
}
export function itemColor(it) {
  if (isGun(it)) return RARITY[GUN_RARITY[it.gun] || 'common'].col;
  if (isImp(it)) return IMPL_TIER[it.im.tier]?.col || '#c8c0a8';
  if (isMod(it)) return RARITY[MOD_RR[it.af] || 'common'].col;
  const p = itemPrice(it) / (it.id==='ammo' ? 1 : stackCount(it)); return p >= 1200 ? '#ffcf5a' : p >= 600 ? '#c8a2ff' : p >= 300 ? '#4a9fff' : '#c8c0a8';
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
export const stackCount = it => ITEMS[it.id]?.stack ? it.n ?? (it.id === 'ammo' ? 40 : 1) : 1;
export const sameStack = (a,b) => a.id === b.id && !!a.fresh === !!b.fresh && (a.power ?? ITEMS[a.id]?.power) === (b.power ?? ITEMS[b.id]?.power);
export function consumeOne(G,it) {
  if (stackCount(it) > 1) {
    it.n = stackCount(it)-1;
    return {...it,uid:newUid(),n:1};
  }
  removeItem(G,it);
  return it;
}
export function autoPlace(G, it, prefer = [0, 1]) {
  const cap = ITEMS[it.id]?.stack;
  if (cap && it.id !== 'ammo' && !it.hid) {
    // Commit only if the entire remainder fits. Callers retry another grid on failure.
    let left = stackCount(it);
    const plan = [];
    for (const q of G.items) if (q !== it && !q.hid && sameStack(q,it) && stackCount(q)<cap) {
      const n = Math.min(left,cap-stackCount(q));
      plan.push([q,stackCount(q)+n]);
      if (!(left -= n)) break;
    }
    if (plan.length) {
      if (left && !placeEmpty(G,it,prefer)) return false;
      if (left) it.n = left;
      for (const [q,n] of plan) q.n=n;
      return true;
    }
  }
  return placeEmpty(G,it,prefer);
}
function placeEmpty(G,it,prefer) {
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
function lootPool(tags, zoneId, zoneIdx, rich) {
  const zt = ZONE_TAGS[zoneId] || {}, pool = [];
  for (const id in ITEMS) {
    const d = ITEMS[id]; if (!d.f) continue;
    let w = 0; for (const t of d.tags) w = Math.max(w, (tags[t] || 0) * (zt[t] || 1));
    if (!w) continue;
    const deep = d.price >= 600 ? 1 + (zoneIdx - 1) * 0.3 : 1;   // ценное чаще в глубоких зонах
    const rk = rich ? (d.price >= 250 ? 2.6 : d.cat === 'junk' ? 0.35 : 1) : 1;   // в тайниках — вкусное, а не болты
    pool.push([id, w * d.f * deep * rk]);
  }
  return pool;
}
// вещь по пулу; патроны — неполным стаком
function rollOne(pool, rng, rich) { const id = weightedPick(rng, pool); const it = { uid: newUid(), id, x: 0, y: 0, r: 0 }; if (id === 'ammo') it.n = 15 + Math.floor(rng() * (rich ? 50 : 30)); return it; }
// зона лута (floorloot.js): n вещей по тегам зоны — сразу списком, без сетки
export const ZONE_LOOT = {
  any: { junk: 2, home: 2, food: 1.6, med: 1, tool: 1, tech: .6, val: .4, ammo: .9 },
  food: { food: 4 }, med: { med: 4, food: .5 }, ammo: { ammo: 4, mil: 1 }, tech: { tech: 4, intel: 1 }, val: { val: 4, intel: .6 },
  tool: { tool: 4, junk: 1, car: .5 }, mil: { mil: 3, ammo: 2, med: 1 }, intel: { intel: 4, tech: 1 }, junk: { junk: 4, home: 1 },
};
export function rollItems(tag, n, zoneId, zoneIdx, rng = Math.random) {
  const pool = lootPool(ZONE_LOOT[tag] || ZONE_LOOT.any, zoneId, zoneIdx, false), out = [];
  for (let i = 0; i < n && pool.length; i++) out.push(rollOne(pool, rng, false));
  return out;
}
export function rollLoot(kind, zoneId, zoneIdx, rng = Math.random, rich = false) {
  const C = CONTAINERS[kind] || CONTAINERS.crate;
  const G = grid(C.g[0], C.g[1]);
  const pool = lootPool(C.tags, zoneId, zoneIdx, rich);
  const n = Math.max(rich ? 2 : 0, C.n[0] + Math.floor(rng() * (C.n[1] - C.n[0] + 1)) + (rng() < 0.08 * zoneIdx ? 1 : 0) + (rich ? 1 : 0));
  if (kind === 'boss') autoPlace(G, { uid: newUid(), id: 'boss_core', x: 0, y: 0, r: 0 });
  for (let i = 0; i < n && pool.length; i++) autoPlace(G, rollOne(pool, rng, rich));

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
function partMesh(p, finish = 'metal') {
  const [k] = p; let g, col, x, y, z, o = {};
  const axis = (geo, a) => { if (a === 'x') geo.rotateZ(Math.PI / 2); else if (a === 'z') geo.rotateX(Math.PI / 2); return geo; };
  if (k === 'b') { const [, w, h, d, px, py, pz, c, em] = p; g = new THREE.BoxGeometry(w, h, d); x = px; y = py; z = pz; col = c; o.emi = em; }
  else if (k === 'c') { const [, rr, h, px, py, pz, c, a, seg, em, tx] = p; g = axis(new THREE.CylinderGeometry(rr, rr, h, seg || 10), a); x = px; y = py; z = pz; col = c; o.emi = em; o.tx = tx; }
  else if (k === 's') { const [, rr, px, py, pz, c, oo = {}] = p; g = new THREE.IcosahedronGeometry(rr, oo.det ?? 1); if (oo.sx) g.scale(oo.sx, 1, 1); if (oo.sy) g.scale(1, oo.sy, 1); x = px; y = py; z = pz; col = c; o = oo; }
  else if (k === 't') { const [, R, rr, px, py, pz, c, oo = {}] = p; g = new THREE.TorusGeometry(R, rr, 6, 18); x = px; y = py; z = pz; col = c; o = oo; }
  const m = o.tx
    ? new THREE.Mesh(g, [new THREE.MeshLambertMaterial({ color: col }), new THREE.MeshLambertMaterial({ map: o.tx }), new THREE.MeshLambertMaterial({ map: o.tx })])
    : new THREE.Mesh(g, o.emi ? new THREE.MeshBasicMaterial({ color: col }) : lootSurface(finish, col));
  m.position.set(x, y, z); if (o.rx) m.rotation.x = o.rx; if (o.ry) m.rotation.y = o.ry;
  return m;
}
// заглушка модели мода: белая коробка, на крышке и боках пиксельная надпись MOD (буквы 5×5 и 4×5, без шрифтов)
const MOD_GLYPH = { M: ['#...#', '##.##', '#.#.#', '#...#', '#...#'], O: ['.##.', '#..#', '#..#', '#..#', '.##.'], D: ['###.', '#..#', '#..#', '#..#', '###.'] };
let modTex = null;
function modLabel() {
  if (modTex) return modTex;
  const cv = document.createElement('canvas'); cv.width = 19; cv.height = 9;
  const c = cv.getContext('2d'); c.fillStyle = '#f2f0ea'; c.fillRect(0, 0, 19, 9); c.fillStyle = '#16161a';
  let x = 2; for (const ch of 'MOD') { const g = MOD_GLYPH[ch]; g.forEach((row, y) => { for (let i = 0; i < row.length; i++) if (row[i] === '#') c.fillRect(x + i, 2 + y, 1, 1); }); x += g[0].length + 1; }
  modTex = new THREE.CanvasTexture(cv); modTex.magFilter = modTex.minFilter = THREE.NearestFilter; modTex.generateMipmaps = false; modTex.colorSpace = THREE.SRGBColorSpace;
  return modTex;
}
function modBox() {
  const plain = new THREE.MeshLambertMaterial({ color: 0xf2f0ea }), lbl = new THREE.MeshLambertMaterial({ map: modLabel() });
  // грани BoxGeometry: +x −x +y −y +z −z; надпись — спереди, сзади и сверху
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.12), [plain, plain, lbl, plain, lbl, lbl]);
  const g = new THREE.Group(); g.add(m); return g;
}
function iconObject(it) {
  if (it.id === 'multitool' && ASSETS.multitool) return { obj: ASSETS.multitool.model.clone(true), view: 'front' };
  if (it.id === 'cyberkatana' && ASSETS.cyberkatana) {
    const obj = ASSETS.cyberkatana.clone(true); obj.rotation.z = -Math.PI/2;
    return { obj, view:'side' };
  }
  // граната — модель автора
  if (it.id === 'grenade' && ASSETS.grenade) { const g = grenadeMesh(); g.scale.setScalar(0.7); return { obj: g, view: 'front' }; }
  if (it.id === 'ammo' || it.id === 'repair') return { obj: supplyCase(it.id), view: 'front' };
  if (isMod(it)) return { obj: modBox(), view: 'front' };
  if (isGun(it)) { const { obj } = gunModel(it.gun, { noRoll: true }); const h = new THREE.Group(); obj.rotation.y = Math.PI / 2; h.add(obj); return { obj: h, view: 'side' }; }
  if (isImp(it)) {
    const col = new THREE.Color(IMPL_TIER[it.im.tier]?.col || '#c8c0a8');
    const g = new THREE.Group();
    g.add(partMesh(['b', .1, .1, .012, 0, 0, 0, 0x1a2a2a]));
    g.add(partMesh(['b', .05, .05, .014, 0, 0, .002, col.getHex(), 1]));
    for (let i = -2; i <= 2; i++) { g.add(partMesh(['b', .008, .03, .006, i * .018, .06, 0, 0xd8b040])); g.add(partMesh(['b', .008, .03, .006, i * .018, -.06, 0, 0xd8b040])); }
    return { obj: g, view: 'front' };
  }
  const d = ITEMS[it.id]; const ic = d?.ic || {};
  if (ic.p) { const o = buildProp(ic.p, ic.o || {}); if (o) return { obj: o, view: 'iso' }; }
  if (ic.f) { const o = furniture(ic.f); if (o) return { obj: o, view: 'iso' }; }
  const g = new THREE.Group(); for (const p of ic.b || [['b', .1, .1, .1, 0, 0, 0, 0x8a8a8a]]) g.add(partMesh(p, ['food', 'med'].includes(d?.cat) || p[0] !== 'b' ? 'grain' : 'metal'));
  return { obj: g, view: 'front' };
}
export const itemModel = (it) => iconObject(it);   // 3D модель вещи для панели осмотра (inspect.js)
const VIEWS = { side: [0.12, 0.25], front: [0.35, 0.45], iso: [0.7, 0.42] };   // [рыскание, тангаж]
// иконка мода рисуется пикселями сразу в 24×24: в 3D-рендере такого размера буквы MOD рассыпаются
function modIcon() {
  const S = ICON_PX, cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d');
  const x0 = 1, x1 = 19, y0 = 9, y1 = 20, D = 3;   // передняя грань и глубина коробки
  c.fillStyle = '#fbfaf5'; for (let k = 1; k <= D; k++) c.fillRect(x0 + k, y0 - k, x1 - x0 + 1, 1);         // крышка
  c.fillStyle = '#b9b5aa'; for (let k = 1; k <= D; k++) c.fillRect(x1 + k, y0 - k + 1, 1, y1 - y0);          // бок
  c.fillStyle = '#e8e5dc'; c.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1);                                     // перед
  c.fillStyle = '#9a968c'; c.fillRect(x0, y1, x1 - x0 + 1, 1);
  c.fillStyle = '#16161a'; let x = x0 + 2;
  for (const ch of 'MOD') { const g = MOD_GLYPH[ch]; g.forEach((row, y) => { for (let i = 0; i < row.length; i++) if (row[i] === '#') c.fillRect(x + i, y0 + 3 + y, 1, 1); }); x += g[0].length + 1; }
  return cv.toDataURL('image/png');
}
const iconKey = it => isGun(it) ? 'g:' + it.gun : isImp(it) ? 'm:' + it.im.tier : it.id;
// Холодные миниатюры по одной за кадр. Совпадающие предметы делят один снимок.
const iconJobs = new Map();
let iconsPending = false;
export function setIcon(img, it) {
  const key = iconKey(it);
  if (iconCache.has(key)) { img.src = iconCache.get(key); return; }
  if (!iconJobs.has(key)) iconJobs.set(key, { it, images: [] });
  iconJobs.get(key).images.push(img);
  if (!iconsPending) { iconsPending = true; requestAnimationFrame(nextIcon); }
}
function nextIcon() {
  for (const [key, job] of iconJobs) {
    iconJobs.delete(key);
    if (!job.images.some(img => img.isConnected)) continue;
    const publish = url => { for (const img of job.images) if (img.isConnected && url) img.src = url; };
    const immediate = iconURL(job.it, publish);
    if (immediate) publish(immediate);
    break;
  }
  iconsPending = !!iconJobs.size;
  if (iconsPending) requestAnimationFrame(nextIcon);
}
export function iconURL(it, publish = null) {
  const key = iconKey(it);
  if (iconCache.has(key)) return iconCache.get(key);
  if (isMod(it)) { const u = modIcon(); iconCache.set(key, u); return u; }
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
    T.scene.remove(holder);
    if (typeof publish === 'function' && T.cv.toBlob) {
      T.cv.toBlob(blob => {
        if (!iconCache.has(key) && blob) iconCache.set(key,URL.createObjectURL(blob));
        publish(iconCache.get(key) || iconURL(it));
      },'image/png');
      return '';
    }
    url = T.cv.toDataURL('image/png');
  } catch (e) { console.warn('icon', key, e); }
  iconCache.set(key, url);
  return url;
}
