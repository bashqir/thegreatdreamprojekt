// Убежище — депо метро. Модули с уровнями 0–3: цена (кредиты + вещи со склада), что дают.
// Состояние — в мете рейдов (hood_meta_v1): m.hub = { v, lv: { id: уровень } }.
// Уровни включают те же флаги m.unlocked, что старые «Апгрейды» (bag2, stash2, slot3, start_hp, start_card, insurance),
// поэтому старые сохранения переезжают без потерь, а эффекты в raid.js и game.js работают как прежде.
// soon: true — уровень придуман, но ещё не сделан (не покупается).
// free: true — уровень строится даром, из хлама в депо (вместо цены и вещей — фраза, main.js renderStation)
import { STASH, BAG, SECURE, fitGrid } from './raid.js';
import { stackCount, consumeOne, newUid, autoPlace, isGun, isMod, MOD_RR, MOD_PRICE, ITEMS } from './loot.js';
import { GUNS, AFFIXES, RARITY, RARITY_ORDER, MAX_AFFIXES, canAffix } from './weapons.js';

export const MODULES = [
  // Генераторная — первое улучшение: кредиты на неё даёт Шустрила после вступления (story.js)
  { id: 'gen', nm: 'Генераторная', place: 'тяговая подстанция', start: 0, lv: [
    { ds: 'Аварийные лампы: в депо есть свет; можно строить модули 1-го уровня', price: 800, items: { wires: 1 } },
    { ds: 'Шкафы подстанции гудят: модули 2-го уровня, свет в цеху', price: 2500, items: { car_bat: 2, wires: 3 } },
    { ds: 'Контактный рельс под током: модули 3-го уровня, неон на путях', price: 6000, items: { gas: 2, cpu: 1 } }] },
  { id: 'corner', nm: 'Уголок Санко', place: 'угол у последнего вагона', start: 1, lv: [
    { ds: 'Койка-зарядка' },
    { ds: '+20 макс. HP в каждом рейде', price: 1500, items: { tape: 2 }, unlock: ['start_hp'] },
    { ds: 'Регенерация +0,3 HP/с в рейде', price: 5000, items: { battery: 4, wires: 2 }, unlock: ['corner3'] }] },
  // Склад, Радиорубка, Система навигации, Жилой блок — с нуля (решение автора 2026-11-26), 1-й уровень даром
  { id: 'stash', nm: 'Склад', place: 'кладовая запчастей', start: 0, lv: [
    { ds: 'Склад 10×4', free: true },
    { ds: 'Склад 10×12', price: 2200, items: { bolts: 4, wrench: 1 }, unlock: ['stash2'] },
    { ds: 'Склад 10×20', price: 6500, items: { drill: 1, bolts: 6 }, unlock: ['stash3'] }] },
  // без снаряги у Санко только карманы; рюкзак и подсумок покупаются уровнями
  { id: 'locker', nm: 'Комната снаряги', place: 'раздевалка машинистов', start: 0, lv: [
    { ds: 'Рюкзак 4×5 и подсумок 2×2', price: 700, items: { tape: 1 } },
    { ds: 'Рюкзак 6×5 и подсумок 2×3', price: 2600, items: { rope: 1, tape: 2 } },
    { ds: 'Рюкзак 8×5 и подсумок 3×3', price: 6500, items: { rope: 2, wires: 2 } }] },
  // станция имплантов: сидит имплантолог (персонажа ещё нет — построить пока нельзя)
  { id: 'lab', nm: 'Станция имплантов', place: 'вагон-лаборатория', who: 'имплантолог', start: 0, lv: [
    { ds: 'Покупка случайных имплантов', price: 1500, items: { wires: 2 }, res: 'implanter' },
    { ds: 'Четыре разъёма имплантов (было два); выбор из пяти случайных', price: 4500, items: { cpu: 1, wires: 2 }, unlock: ['imp4'] },
    { ds: 'Ещё два разъёма, их импланты не теряются при гибели. Выбор из пяти лучшего качества', price: 10000, items: { cpu: 2, gpu: 1 }, unlock: ['imp6'] }] },
  // Док (она, девушка-андроид) собирает Санко после неудачного рейда, продаёт медикаменты.
  // Док появляется по заданию «Найди Дока» (story.js); до неё Санко из рейдов вытаскивает Шустрила
  // с нуля (решение автора 2026-11-26): строится даром, но только когда Дока нашли (res: 'doc' — canUpgrade)
  { id: 'repair', nm: 'Ремонт корпусов', place: 'смотровая канава', who: 'Док', start: 0, res: 'doc', lv: [
    { ds: 'Док собирает Санко после неудачного рейда; медикаменты', free: true },
    { ds: 'Страховка: при гибели стволы возвращаются на склад', price: 2500, items: { wrench: 1, wires: 2 }, unlock: ['insurance'] },
    { ds: 'Резервная копия: раз за рейд встать на месте с 30% HP', soon: true }] },
  { id: 'radio', nm: 'Радиорубка', place: 'диспетчерская на антресолях', start: 0, lv: [
    { ds: 'Карта рейдов на пульте', free: true },
    { ds: 'Выбор бафа в начале каждого рейда', price: 2000, items: { radio: 1, battery: 2 }, unlock: ['start_card'] },
    { ds: 'Заказы жильцов и связи', soon: true }] },
  // Система навигации (бывший «Поезд в рейд»; id прежний): куда поезд довезёт. Точки высадки и дороги — nav.js.
  // Точку надо сначала найти: дойти до её зоны в рейде пешком
  { id: 'drezina', nm: 'Система навигации', place: 'пульт у линии в рейд', start: 0, lv: [
    { ds: 'Поезд ходит только по станциям метро', free: true },
    { ds: 'Высадка в Городе у клуба и на Шоссе у автомастерской', price: 1800, items: { plugs: 2, gas: 1 } },
    { ds: 'Поезд идёт в Лес и сразу к Офисам или на Стройку', price: 5000, items: { car_bat: 1, wires: 2, cpu: 1 } }] },
  { id: 'living', nm: 'Жилой блок', place: 'вагоны на запасных путях', start: 0, lv: [
    { ds: '4 жильца', free: true }, { ds: '8 жильцов', soon: true }, { ds: '12 жильцов и общая комната', soon: true }] },
  // Оружейная: держит Фитиль — её надо найти в рейде и позвать в Убежище.
  // Аффиксы за кредиты больше не продаются (автор 2026-12-09): Фитиль продаёт случайные моды, по уровню 3 / 5 / 8 (WICK_MODS ниже)
  { id: 'armory', nm: 'Оружейная', place: 'верстаки у канав', who: 'Фитиль', start: 0, lv: [
    { ds: 'Фитиль продаёт оружие: ПП, дробовики, карабин; 3 случайных мода', price: 1500, items: { wrench: 1 }, res: 'wick' },
    { ds: 'Снять дефекты; 5 случайных модов; новые стволы на закупку', price: 4000, items: { drill: 1, bolts: 4 } },
    { ds: 'Ещё больше стволов; 8 случайных модов', price: 9000, items: { cpu: 1, plugs: 2 } }] },
  // Фабрикатор: ведёт Латка — сетка крафта 3×3 и книга рецептов (RECIPES ниже). Простецкие рецепты — без прокачки, пока Латка живёт в депо
  { id: 'fab', nm: 'Фабрикатор', place: 'компрессорная', who: 'Латка', start: 0, lv: [
    { ds: 'Простые рецепты: патроны и кофе из мелочи', price: 1200, items: { tape: 2, bolts: 2 }, res: 'patch' },
    { ds: 'Сложные рецепты: аптечки и гранаты', price: 3500, items: { wires: 3, battery: 2 } },
    { ds: 'Тонкие рецепты: стимуляторы', price: 9000, items: { car_bat: 1, cpu: 1 } }] },
  { id: 'archive', nm: 'Архив', place: 'кабинет нарядчика', start: 0, lv: [
    { ds: 'Найденные сводки сохраняются', soon: true }, { ds: 'Расшифровка дисков: лор и тайники', soon: true }, { ds: 'Карта очагов и бункеров', soon: true }] },
  // Ящик Мусорщиц — целиком Шустрилин: она сидит у него с начала, скупает хабар; находки — следующие уровни
  { id: 'junk', nm: 'Ящик Мусорщиц', place: 'у въезда', who: 'Шустрила', start: 1, lv: [
    { ds: 'Шустрила скупает хабар за кредиты' },
    { ds: 'Раз в 3 рейда Шустрила приносит находки: мелочь, провода, батарейки', soon: true },
    { ds: 'Больше находок, бывает техника. Чаще редкое: детали, импланты, памятные вещи', soon: true }] },
];
export const MOD = Object.fromEntries(MODULES.map((M) => [M.id, M]));

// старые флаги → уровни модулей (переезд сохранений)
const LEGACY = [['bag2', 'locker', 2], ['bag3', 'locker', 3], ['secure2', 'locker', 3], ['stash2', 'stash', 2], ['slot3', 'lab', 2],
  ['start_hp', 'corner', 2], ['start_card', 'radio', 2], ['insurance', 'repair', 2]];
export function hubState(m) {
  if (!m.hub) {
    m.hub = { v: 1, lv: {} };
    for (const [flag, id, l] of LEGACY) if ((m.unlocked || []).includes(flag)) m.hub.lv[id] = Math.max(m.hub.lv[id] || 0, l);
    // купленное раньше не должно упираться в Генераторную
    const old = Object.values(m.hub.lv); if (old.length) m.hub.lv.gen = Math.max(1, ...old);   // новая игра — с нуля: Генераторную покупают на кредиты Шустрилы
    // на 3-м уровне шкафчика оба флага (рюкзак 7×6 и подсумок 3×3)
    if (m.hub.lv.locker >= 3) for (const f of ['bag2', 'bag3', 'secure2']) if (!m.unlocked.includes(f)) m.unlocked.push(f);
  }
  for (const M of MODULES) m.hub.lv[M.id] ??= M.start;
  return m.hub;
}
export const modLv = (m, id) => hubState(m).lv[id] ?? 0;
// жильцы Убежища: m.res { id: true }. Шустрила живёт с начала (START_RES); Дока находят по заданию, Фитиля и Латку — в рейдах
export const RESIDENTS = { wick: 'Фитиль', patch: 'Латка', shoha: 'Шустрила', implanter: 'имплантолог', doc: 'Док', kanna: 'Канна' };
// Канна ждёт в Депо, пока Санко не пригласит её в рейд.
const START_RES = ['shoha', 'kanna'];
export const hasRes = (m, id) => START_RES.includes(id) || !!(m.res && m.res[id]);
// кто из жильцов стоит у какой станции в депо: [жилец, станция, модель]
// где жилец ждёт в рейде, пока его не позвали (подсказка на станции)
export const RES_WHERE = { wick: 'у оружейного прилавка', patch: 'за прилавком лавки' };
// станции нет (null) — спутница: стоит у точки «Жилец» из редактора, без неё — рядом со Скупкой
export const HUB_NPC = [['wick', 'armory', 'Wick'], ['patch', 'fab', 'Patch'], ['shoha', 'junk', 'Mora'], ['doc', 'repair', 'Doc'], ['kanna', null, 'Kanna']];
// как жилец проводит время (автор 2026-12-01): stay — стоит на месте (торговцы), zone — гуляет в круге вокруг своей точки,
// free — ходит по всему депо (спутники). В редакторе — у точки «Жилец» (walk, радиус wr); без флага — по жильцу
export const WALK_MODES = [['stay', 'стоит на месте'], ['zone', 'гуляет в зоне'], ['free', 'гуляет свободно']];
export const WALK_DEF = { wick: 'stay', patch: 'stay', doc: 'zone', shoha: 'zone', kanna: 'free' };
export const walkOf = (id, walk) => walk || WALK_DEF[id] || 'stay';
export function addRes(m, id) { (m.res ||= {})[id] = true; }
// сколько вещей с таким id лежит на складе
export const countItem = (m, id) => m.stash.items.reduce((s,it)=>s+(it.id===id ? stackCount(it) : 0),0);
// можно ли поднять модуль: { ok, why, L (следующий уровень), lvNow }
export function canUpgrade(m, id) {
  const M = MOD[id], now = modLv(m, id), L = M && M.lv[now];
  if (!L) return { ok: false, why: 'max', lvNow: now };
  if (L.soon) return { ok: false, why: 'soon', L, lvNow: now };
  if (L.res && !hasRes(m, L.res)) return { ok: false, why: 'res', res: L.res, L, lvNow: now };
  if (M.res && !hasRes(m, M.res)) return { ok: false, why: 'res', res: M.res, L, lvNow: now };   // станция работает только с жильцом (Ремонт — Док)
  if (id !== 'gen' && now + 1 > modLv(m, 'gen')) return { ok: false, why: 'gen', L, lvNow: now };
  if ((L.price || 0) > m.money) return { ok: false, why: 'money', L, lvNow: now };
  for (const [it, n] of Object.entries(L.items || {})) if (countItem(m, it) < n) return { ok: false, why: 'items', L, lvNow: now };
  return { ok: true, L, lvNow: now };
}
// ---------------------------------------------------------------- Фабрикатор: рецепты Латки (вещи берутся со склада, готовое кладётся туда же)
export const FAB = [
  { id: 'coffee_energy', lv: 1, need: { coffee_can: 1, 'tag:soda': 1 } },   // автор 2026-12-12: из любой газировки и банки кофе
  { id: 'ammo', lv: 1, need: { bolts: 3, matches: 1 } },
  { id: 'medkit', lv: 2, need: { tape: 2, vodka: 1 } },
  { id: 'grenade', lv: 2, need: { bolts: 3, battery: 1, wires: 1 } },
  { id: 'stim', lv: 3, need: { medkit: 1, battery: 2, wires: 1 } },
];
// рецепт может просить группу вещей: 'tag:soda' — любая вещь с тегом soda (автор 2026-12-12)
const needTag = (k) => (k.startsWith('tag:') ? k.slice(4) : null);
const itemHasNeed = (it, k) => { const t = needTag(k); return t ? (ITEMS[it.id]?.tags || []).includes(t) : it.id === k; };
const needMatch = (its, need) => {
  const left = its.slice();
  for (const [k, n] of Object.entries(need)) {
    let c = 0;
    for (let i = left.length - 1; i >= 0 && c < n; i--) if (itemHasNeed(left[i], k)) { left.splice(i, 1); c++; }
    if (c < n) return false;
  }
  return !left.length;
};
export const canCraft = (m, r) => !!findIngredients([m.stash],{...r,kind:'item'});
// собрать: 'items' — не хватает мелочи, 'full' — некуда положить (тогда всё возвращается как было), иначе — новая вещь
export function craft(m, r) {
  if (!canCraft(m, r)) return 'items';
  const keep = m.stash.items;
  m.stash.items = keep.map(x=>({...x}));
  for (const q of findIngredients([m.stash],{...r,kind:'item'})) consumeOne(q.G,q.it);
  const it = { uid: newUid(), id: r.id, x: 0, y: 0, r: 0 };
  if (!autoPlace(m.stash, it)) { m.stash.items = keep; return 'full'; }
  return it;
}
// ---------------------------------------------------------------- сетка крафта 3×3 и книга рецептов Латки (автор 2026-12-09)
// Четыре уровня рецептов: простецкие — без прокачки станции (хватит того, что Латка живёт в депо), простые — Фабрикатор ур. 1,
// сложные — ур. 2, тонкие — ур. 3. Рецепт без формы: важно, что лежит в сетке, а не где. Лишняя вещь в сетке — рецепта нет.
// Вещи кладут в сетку со склада и инвентаря; m.craft — 9 ячеек (сохраняются, если окно закрыли, а склад забит)
export const RECIPE_TIERS = ['Простецкие', 'Простые', 'Сложные', 'Тонкие'];
export const RECIPES = [
  // два одинаковых одноручных ствола (GUNS hand: 1) → один ствол с аффиксом «Акимбо»; модом акимбо не продаётся
  { id: 'akimbo', lv: 0, kind: 'akimbo', nm: 'Акимбо' },
  // ствол и от одного до трёх модов → ствол с их аффиксами (не больше MAX_AFFIXES всего, без повторов, canAffix)
  { id: 'mods', lv: 0, kind: 'mods', nm: 'Установка модов' },
  // расходники из мелочи — прежние рецепты Фабрикатора, уровни те же
  ...FAB.map((r) => ({ ...r, kind: 'item' })),
];
const REC = Object.fromEntries(RECIPES.map((r) => [r.id, r]));
export const CRAFT_N = 9;
const affOf = (it) => (it.mods && it.mods.affixes) || [];
const defOf = (it) => (it.mods && it.mods.defects) || [];
const gunAff = (it) => ({ id: it.gun, affixes: affOf(it).slice(), defects: defOf(it).slice() });
const gunCopy = (it, affixes) => ({ ...(it.issued ? {issued:true} : {}), ...(it.personal ? {personal:true} : {}), uid: newUid(), id: 'gun', gun: it.gun, mods: { affixes, defects: defOf(it).slice() }, x: 0, y: 0, r: 0 });
export const isOneHand = (it) => isGun(it) && GUNS[it.gun]?.hand === 1;
// что выйдет из сетки при уровне станции lv: { r, out, used } или null. used — uid вещей, которые уйдут в дело
export function matchRecipe(cells, lv) {
  const its = cells.filter(Boolean); if (!its.length) return null;
  const guns = its.filter(isGun), mods = its.filter(isMod), rest = its.filter((x) => !isGun(x) && !isMod(x));
  let r = null, out = null;
  if (its.length === 2 && guns.length === 2 && guns[0].gun === guns[1].gun && isOneHand(guns[0])) {
    // основа — ствол побогаче (больше аффиксов, меньше дефектов), на который ещё встаёт акимбо; второй уходит в дело
    const base = guns.some(g=>g.personal) ? guns.find(g=>g.personal && canAffix(gunAff(g),'akimbo')) : guns.slice().sort((a, b) => affOf(b).length - affOf(a).length || defOf(a).length - defOf(b).length).find((g) => canAffix(gunAff(g), 'akimbo'));
    if (base) { r = REC.akimbo; out = gunCopy(base, [...affOf(base), 'akimbo']); }
  } else if (guns.length === 1 && mods.length >= 1 && mods.length <= MAX_AFFIXES && !rest.length) {
    const g = gunAff(guns[0]); let ok = true;
    for (const md of mods) { if (!AFFIXES[md.af] || !canAffix(g, md.af)) { ok = false; break; } g.affixes.push(md.af); }
    if (ok) { r = REC.mods; out = gunCopy(guns[0], g.affixes); }
  } else if (!guns.length && !mods.length) {
    const needN = (q) => Object.values(q.need).reduce((a, b) => a + b, 0);
    r = RECIPES.find((q) => q.kind === 'item' && needN(q) === rest.length && needMatch(rest, q.need)) || null;
    if (r) out = { uid: newUid(), id: r.id, x: 0, y: 0, r: 0 };
  }
  if (!r || r.lv > lv) return null;
  return { r, out, used: its.map((x) => x.uid) };
}
// книга рецептов: найти в сетках (склад, рюкзак…) всё, что нужно рецепту. [{ G, it }] или null
export function findIngredients(grids, r) {
  const all = []; for (const G of grids) if (G) for (const it of G.items) if (!it.hid) for(let j=0;j<(r.kind==='item' && it.id!=='ammo' ? stackCount(it) : 1);j++) all.push({ G, it });
  if (r.kind === 'item') {
    const out = [];
    for (const [k, n] of Object.entries(r.need)) { const f = all.filter((q) => itemHasNeed(q.it, k) && !out.includes(q)).slice(0, n); if (f.length < n) return null; out.push(...f); }
    return out;
  }
  if (r.kind === 'akimbo') {
    // a — основа (на неё встанет акимбо), b — уйдёт в дело: берём пару, где теряется меньше всего аффиксов, потом основу побогаче
    let best = null, bs = Infinity;
    for (const a of all) {
      if (!isOneHand(a.it) || !canAffix(gunAff(a.it), 'akimbo')) continue;
      for (const b of all) {
        if (b === a || !isGun(b.it) || b.it.gun !== a.it.gun) continue;
        const s = affOf(b.it).length * 10 - affOf(a.it).length;
        if (s < bs) { bs = s; best = [a, b]; }
      }
    }
    return best;
  }
  return null;   // установка модов — какой ствол и какие моды, решает игрок
}
// ---------------------------------------------------------------- Оружейная: случайные моды у Фитиля (автор 2026-12-09)
// Сколько модов на прилавке по уровню станции; ассортимент обновляется после каждого рейда (m.runs), купленное до тех пор не возвращается
export const WICK_MODS = [0, 3, 5, 8];
// аффикс мода: сначала редкость по весам RARITY (как у стволов), потом аффикс этой редкости
export function rollModAffix(rng = Math.random) {
  const tiers = RARITY_ORDER.filter((t) => Object.values(MOD_RR).includes(t));
  let tot = 0; for (const t of tiers) tot += RARITY[t].w;
  let x = rng() * tot, tier = tiers[tiers.length - 1];
  for (const t of tiers) { x -= RARITY[t].w; if (x <= 0) { tier = t; break; } }
  const ids = Object.keys(MOD_RR).filter((a) => MOD_RR[a] === tier);
  return ids[Math.floor(rng() * ids.length)];
}
export const newMod = (af) => ({ uid: newUid(), id: 'mod', af, x: 0, y: 0, r: 0 });
export const modPrice = (af) => MOD_PRICE[MOD_RR[af]] || 300;
export function wickOffer(m) {
  const n = WICK_MODS[modLv(m, 'armory')] || 0;
  if (!m.wickMods || m.wickMods.run !== m.runs) m.wickMods = { run: m.runs, list: [] };
  const L = m.wickMods.list; while (L.length < n) L.push({ af: rollModAffix() });
  return L.slice(0, n);
}
export function buyMod(m, o) {
  if (o.sold) return 'sold';
  const p = modPrice(o.af); if (m.money < p) return 'money';
  const it = newMod(o.af); if (!autoPlace(m.stash, it)) return 'full';
  m.money -= p; o.sold = true; return it;
}
export function doUpgrade(m, id) {
  const c = canUpgrade(m, id); if (!c.ok) return c;
  const L = c.L;
  m.money -= L.price || 0;
  for (const [it, n] of Object.entries(L.items || {})) { let k = n; m.stash.items = m.stash.items.filter((x) => { if (k > 0 && x.id === it) { const take=Math.min(k,stackCount(x)); k-=take; if(take===stackCount(x)) return false; x.n-=take; } return true; }); }
  hubState(m).lv[id] = c.lvNow + 1;
  for (const f of L.unlock || []) if (!m.unlocked.includes(f)) m.unlocked.push(f);
  fitGrid(m.stash, ...STASH(m)); fitGrid(m.equip.backpack, ...BAG(m)); fitGrid(m.equip.secure, ...SECURE(m));
  return { ok: true, L, lv: c.lvNow + 1 };
}
