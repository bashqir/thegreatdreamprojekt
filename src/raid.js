// Рейды: ранг по итогам, кредиты, склад-сетка, экипировка, лавка, скупщик.
// Правила как в Таркове: что взял в рейд — на тебе. Погиб — теряешь стволы, импланты, рюкзак и карманы;
// подсумок не теряется никогда. Эвакуировался — всё, что вынес, твоё.
import { GUNS, newGun } from './weapons.js';
import { grid, autoPlace, newUid, itemPrice, gridValue, resizeGrid, itemName, itemCat, implantLine, IMPLANTS_NM, ITEMS, dims } from './loot.js';

import { addAmmo, ammoRoom } from './ammo.js';

const KEY = 'hood_meta_v1';
export const CUR = 'КР';
export const RANKS = [
  { r: 'S', min: 14000, col: '#ffd060', bonus: 700, nm: 'Легенда руин' },
  { r: 'A', min: 9000, col: '#ff9a3a', bonus: 450, nm: 'Охотник за андроидами' },
  { r: 'B', min: 5000, col: '#7fd6ff', bonus: 250, nm: 'Сталкер' },
  { r: 'C', min: 2000, col: '#a8c8a0', bonus: 120, nm: 'Выживший' },
  { r: 'D', min: -1e9, col: '#9a948a', bonus: 40, nm: 'Расходник' },
];
export const SHOP_GUNS = { smg: 350, shotgun: 400, dbl: 380, ricochet: 450, carbine: 520, civar: 740, xbow: 650, vanquish: 680, flamer: 700, eshotgun: 600, chicken: 900, railgun: 2200, lmg: 1200, sniper: 1500, rocket: 1600 };
export const IMPLANTS = {
  dmg: { base: 12 }, hp: { base: 15 }, spd: { base: 8 }, rof: { base: 10 }, crit: { base: 5 },
  reload: { base: 12 }, armor: { base: 8 }, dash: { base: 1, int: true }, ammo: { base: 25 }, regen: { base: 0.4 },
};
export const TIERS = [
  { t: 'common', nm: 'обычный', col: '#c8c0a8', k: 1, w: 60 },
  { t: 'rare', nm: 'редкий', col: '#4a9fff', k: 1.6, w: 30 },
  { t: 'epic', nm: 'эпический', col: '#c8a2ff', k: 2.4, w: 10 },
];
// расходники в лавке дороже, чем их берёт скупщик
export const SHOP_ITEMS = [
  { id: 'multitool', price: 300 },
  { id: 'medkit', price: 380 }, { id: 'stim', price: 680 },
  { id: 'cyberkatana', price: 1200 }, { id: 'ammo', price: 300, n: 50 }, { id: 'grenade', price: 330 }, { id: 'tushonka', price: 100 }, { id: 'water', price: 80 },
];
export const UPGRADES = [
  { id: 'bag2', nm: 'Туристический рюкзак', ds: 'Рюкзак 6×5 вместо 5×4', price: 1600 },
  { id: 'bag3', nm: 'Рейдовый рюкзак', ds: 'Рюкзак 7×6', price: 3800, need: 'bag2' },
  { id: 'secure2', nm: 'Подсумок «Гамма»', ds: 'Неотнимаемый подсумок 3×3 вместо 2×2', price: 3000 },
  { id: 'stash2', nm: 'Расширение склада', ds: '+8 рядов на складе', price: 2200 },
  { id: 'slot3', nm: 'Третий имплант-разъём', ds: 'Можно надеть три импланта', price: 1200 },
  { id: 'start_hp', nm: 'Закалённый корпус', ds: '+20 макс. HP в каждом рейде', price: 1500 },
  { id: 'start_card', nm: 'Подарок судьбы', ds: 'Выбор бафа в начале каждого рейда', price: 2000 },
  { id: 'insurance', nm: 'Страховка', ds: 'При гибели стволы возвращаются на склад', price: 2500 },
];
// Убежище: комната снаряги — без неё только карманы; рюкзак 4×4 → 6×4 → 8×4, подсумок 2×2 → 2×3 → 3×3 (покупаются)
const lockerLv = (m) => (m.hub && m.hub.lv && m.hub.lv.locker != null ? m.hub.lv.locker : m.unlocked.includes('bag3') || m.unlocked.includes('secure2') ? 3 : m.unlocked.includes('bag2') ? 2 : 0);
export const BAG = (m) => [[2, 5], [4, 5], [6, 5], [8, 5]][lockerLv(m)];
export const SECURE = (m) => [[0, 0], [2, 2], [2, 3], [3, 3]][lockerLv(m)];
// склад Убежища: 10×2 → 10×6 → 10×10
export const STASH = (m) => [10, m.unlocked.includes('stash3') ? 20 : m.unlocked.includes('stash2') ? 12 : 4];
// сетка под нужный размер: больше — растёт; меньше — ужимается, только если всё влезает (иначе остаётся как есть)
export function fitGrid(G, w, h) {
  if (!G) return G;
  if (w >= G.w && h >= G.h) { G.w = w; G.h = h; return G; }
  const N = grid(w, h);
  for (const it of G.items.slice().sort((a, b) => { const [aw, ah] = dims(a, 0), [bw, bh] = dims(b, 0); return bw * bh - aw * ah; })) { const c = { ...it }; if (!autoPlace(N, c)) { G.w = Math.max(G.w, w); G.h = Math.max(G.h, h); return G; } }
  G.w = w; G.h = h; G.items = N.items; return G;
}
const fitAll = (m) => { fitGrid(m.stash, ...STASH(m)); fitGrid(m.equip.backpack, ...BAG(m)); fitGrid(m.equip.secure, ...SECURE(m)); };
export const implantSlots = (m) => (m.unlocked.includes('imp6') ? 6 : m.unlocked.includes('imp4') ? 4 : m.unlocked.includes('slot3') ? 3 : 2);
// станция имплантов 3-го уровня: первые два импланта не теряются при гибели
export const safeImplants = (m) => (m.unlocked.includes('imp6') ? 2 : 0);
export const implantText = (im) => `${IMPLANTS_NM[im.stat]}: ${implantLine(im)}`;
const gunItem = (id, mods) => ({ ...(mods?.issued ? {issued:true} : {}), uid: newUid(), id: 'gun', gun: id, mods: { affixes: (mods?.affixes || []).slice(), defects: (mods?.defects || []).slice() }, x: 0, y: 0, r: 0 });
export const gunToItem = (g) => gunItem(g.id, g);

export function loadRaid() {
  let m; try { m = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { m = {}; }
  if (m.res?.jackie) {
    ((m.story ||= {}).flags ||= {}).jackie_warm = true;
    delete m.res.jackie;
  }
  m.runs ??= 0; m.wins ??= 0; m.best ??= 0; m.unlocked ??= [];
  if (m.money == null) m.money = 600 + Math.round((m.shards || 0) * 30);   // старые осколки → кредиты
  m.history ??= [];
  if (!m.v2) {   // переезд со списочного склада на сетку
    const old = (m.stash && !m.stash.items) ? m.stash : {}; const L = m.loadout || {};
    const S = grid(...STASH(m));
    const E = { primary: null, secondary: null, electro: null, implants: [], backpack: grid(...BAG(m)), pockets: grid(4, 1), secure: grid(...SECURE(m)) };
    for (const g of old.guns || []) {
      const it = gunItem(g.id);
      if (GUNS[g.id]?.slot === 'electro' && L.electro === g.uid) E.electro = it;
      else if (L.primary === g.uid) E.primary = it; else if (L.secondary === g.uid) E.secondary = it; else autoPlace(S, it);
    }
    for (const im of old.implants || []) { const it = { uid: newUid(), id: 'imp', im: { stat: im.stat, tier: im.tier, val: im.val }, x: 0, y: 0, r: 0 }; if ((L.implants || []).includes(im.uid)) E.implants.push(it); else autoPlace(S, it); }
    for (const s of old.supplies || []) autoPlace(S, { uid: newUid(), id: s.id === 'crate' ? 'medkit' : 'cash', x: 0, y: 0, r: 0 });
    // на старт: изолента и тушёнка в карманах
    autoPlace(E.pockets, { uid: newUid(), id: 'tape', x: 0, y: 0, r: 0 }); autoPlace(E.pockets, { uid: newUid(), id: 'tushonka', x: 0, y: 0, r: 0 });
    m.stash = S; m.equip = E; m.v2 = true; delete m.loadout;
  }
  fitAll(m);
  const gear=m.equip;
  // Practice-only objects must never turn into saleable inventory.
  const loan=it=>it?.id==='gun' && (it.base || it.g?.base || it.personal);
  for(const key of ['primary','secondary','electro']) if(loan(gear[key])) gear[key]=null;
  for(const G of [gear.backpack,gear.pockets,gear.secure,m.stash]) {
    G.items=G.items.filter(it=>!loan(it));
    for(const it of G.items) if(it.id==='gun') delete it.g;
  }
  function storeOverflow(it) {
    if(!autoPlace(m.stash,it)) {
      m.stash.h+=Math.max(...dims(it));
      autoPlace(m.stash,it);
    }
  }
  for(const key of ['primary','secondary','electro']) {
    const it=gear[key];
    if(!it) continue;
    // Old rack contents go into real cells. Preserve overflow in storage.
    if(!autoPlace(gear.backpack,it)) storeOverflow(it);
    gear[key]=null;
  }
  if(gear.gadget?.id==='grenade') {
    if(![gear.pockets,gear.backpack].some(G=>autoPlace(G,gear.gadget))) storeOverflow(gear.gadget);
    gear.gadget=null;
  }
  m.equip.implants ??= [];
  // бинт стал изолентой (автор 2026-12-12): в старых сохранениях это та же вещь
  (function fix(o) { if (Array.isArray(o)) o.forEach(fix); else if (o && typeof o === 'object') { if (o.id === 'bandage') o.id = 'tape'; for (const k in o) fix(o[k]); } })(m);
  return m;
}
// Учитываем все волны одной комнаты, но сохраняем опыт только после зачистки.
export function combatXP(room, enemy, boss = false) {
  if (!room?.locked || room.dream || enemy.isAlly || enemy.isNest) return;
  if (boss) {
    if (enemy.id && !enemy.def?.mini) room.xpBoss = enemy.id === 'plague' ? 'guardian' : enemy.id;
    return;
  }
  if (enemy.isBoss || enemy.bossMember || enemy.launcher) return;
  const role = enemy.def?.role;
  const xp = enemy.elite ? 10 : enemy.type === 'drone' ? 0.5 :
    ['heavy', 'launcher', 'guard'].includes(role) ? 3 : 1;
  room.pendingXP = (room.pendingXP || 0) + xp;
}

export function settleRoomXP(run, room) {
  if (!run?.meta || run.hub || run.tutorial || room.cell.xpPaid) return 0;
  room.cell.xpPaid = true;
  let xp = room.pendingXP || 0;
  const id = room.xpBoss;
  let m;
  try { m = JSON.parse(localStorage.getItem(KEY)) || run.meta; } catch { m = run.meta; }
  const rewards = m.xpBosses ||= {};
  if (id && !rewards[id] && !run.meta.xpBosses?.[id]) {
    rewards[id] = true;
    xp += 300;
  }
  if (!xp) return 0;
  m.sankoXP = (m.sankoXP || 0) + xp;
  run.meta.sankoXP = m.sankoXP;
  run.meta.xpBosses = rewards;
  saveRaid(m);
  return xp;
}
export function saveRaid(m) { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch (e) { } }

// ---------------------------------------------------------------- лавка
export function buyGun(m, id) {
  const p = SHOP_GUNS[id]; if (m.money < p) return 'money';
  const it = gunItem(id); if (!autoPlace(m.stash, it)) return 'full';
  m.money -= p; return it;
}
export function buyImplant(m) {
  const price = 300; if (m.money < price) return 'money';
  const ids = Object.keys(IMPLANTS); const stat = ids[Math.floor(Math.random() * ids.length)];
  let r = Math.random() * 100, tier = TIERS[0]; for (const T of TIERS) { r -= T.w; if (r <= 0) { tier = T; break; } }
  const im = { stat, tier: tier.t, val: IMPLANTS[stat].base * tier.k * (0.85 + Math.random() * 0.3) };
  if (IMPLANTS[stat].int) im.val = Math.max(1, Math.round(tier.k));
  const it = { uid: newUid(), id: 'imp', im, x: 0, y: 0, r: 0 };
  if (!autoPlace(m.stash, it)) return 'full';
  m.money -= price; return it;
}
export function buyItem(m, id) {
  const s = SHOP_ITEMS.find((x) => x.id === id); if (!s) return 'none'; if (m.money < s.price) return 'money';
  if (id === 'ammo') {
    // Продажа целой пачкой. Сначала проверяем место, затем пополняем стеки.
    if (ammoRoom(m.stash) < s.n) return 'full';
    addAmmo(s.n, m.stash);
    m.money -= s.price;
    return { id, n: s.n };
  }
  const it = { uid: newUid(), id, x: 0, y: 0, r: 0 }; if (!autoPlace(m.stash, it)) return 'full';
  m.money -= s.price; return it;
}
export function buyUpgrade(m, id) {
  const u = UPGRADES.find((x) => x.id === id); if (!u || m.unlocked.includes(id) || m.money < u.price || (u.need && !m.unlocked.includes(u.need))) return false;
  m.money -= u.price; m.unlocked.push(id);
  fitAll(m);
  return true;
}
// ---------------------------------------------------------------- скупщик
export const JUNK_CATS = ['junk', 'andr', 'val', 'tech', 'intel'];
export function sellAll(m, cats = JUNK_CATS) {
  let sum = 0, n = 0;
  m.stash.items = m.stash.items.filter((it) => { if (cats.includes(itemCat(it))) { sum += itemPrice(it); n++; return false; } return true; });
  m.money += sum; return { sum, n };
}
export const junkValue = (m, cats = JUNK_CATS) => m.stash.items.reduce((s, it) => s + (cats.includes(itemCat(it)) ? itemPrice(it) : 0), 0);

// ---------------------------------------------------------------- в рейд
const clone = (x) => JSON.parse(JSON.stringify(x));
export function applyLoadout(m, S, slots, run) {
  const E = m.equip;
  const mk = (it) => { const g = newGun(it.gun); if(it.issued) g.issued=true; g.affixes = (it.mods?.affixes || []).slice(); g.defects = (it.mods?.defects || []).slice(); return g; };
  const base = (id) => { const g = mk({gun:id, mods:m.personalMods?.[id]}); g.base = true; return g; };
  for (const k of ['primary','secondary','electro']) slots[k]=E[k] ? mk(E[k]) : null;
  if (run.hub) {
    // Loaners for the practice range only.
    if (!slots.primary && !slots.secondary) slots.primary=base('pistol');
    slots.electro ??= base('epistol');
  } else {
    const guns=[E.primary,E.secondary,E.electro,...[E.backpack,E.pockets,E.secure].flatMap(G=>G?.items||[])]
      .filter(it=>it?.id==='gun' && GUNS[it.gun]);
    run.issue=[];
    for(const id of ['pistol','epistol']) {
      const electric=id==='epistol';
      if(guns.some(it=>(GUNS[it.gun].slot==='electro')===electric)) continue;
      const item=gunItem(id,m.personalMods?.[id]);
      item.issued=true;
      run.issue.push(item);
    }
    run.issuedIds=run.issue.map(it=>it.gun);
  }
  for (const it of E.implants) {
    const v = it.im.val;
    switch (it.im.stat) {
      case 'dmg': S.damage *= 1 + v / 100; break; case 'hp': S.maxHp += Math.round(v); S.hp += Math.round(v); break;
      case 'spd': S.moveSpeed *= 1 + v / 100; break; case 'rof': S.fireRateMul *= 1 + v / 100; break;
      case 'crit': S.critChance += v / 100; break; case 'reload': S.reloadMul *= 1 - v / 100; break;
      case 'armor': S.armorShieldMax += v; S.armorShield += v; break; case 'dash': S.dashMax += Math.round(v); break;
      case 'ammo': S.ammoMax += Math.round(v); S.ammo += Math.round(v); break; case 'regen': S.regen += v; break;
    }
  }
  if (m.unlocked.includes('start_hp')) { S.maxHp += 20; S.hp += 20; }
  if (m.unlocked.includes('corner3')) S.regen += 0.3;   // Уголок Санко, ур. 3
  run.inv = { backpack: clone(E.backpack), pockets: clone(E.pockets), secure: clone(E.secure) };
  if(!run.hub) {
    const grenades={id:'grenade',uid:newUid(),n:m.unlocked.includes('start_bombs')?4:2};
    if(![run.inv.pockets,run.inv.backpack].some(G=>autoPlace(G,grenades))) run.issue.push(grenades);
  }
  run.implants = E.implants.map(clone);
  run.gear = { melee: clone(E.melee || null), gadget: clone(E.gadget || null) };
  run.startValue = gearValue(run) + gridValue(E.backpack) + gridValue(E.pockets) + gridValue(E.secure);
}
const gearValue = run => Object.values(run.gear || {}).reduce((n,it) => it ? n+itemPrice(it) : n,0);
export const carriedValue = (run) => (run.inv ? gearValue(run) + gridValue(run.inv.backpack) + gridValue(run.inv.pockets) + gridValue(run.inv.secure) + gridValue(run.inv.rig) : 0);

// ---------------------------------------------------------------- итог
export function scoreRun(run, win) {
  const t = Math.round((performance.now() - run.t0) / 1000);
  // зоны, пройденные в этом рейде (маршрут — пройденные зоны); бонус эвакуации — по глубине зоны и за конец дороги
  const zn = (run.route || []).length, zones = win ? zn : zn - 1;
  const loot = Math.max(0, carriedValue(run) - (run.startValue || 0));
  const lines = [
    ['Зоны', zones, zones * 1500], ['Андроиды', run.kills, run.kills * 25], ['Боссы', run.bosses || 0, (run.bosses || 0) * 600],
    ['Комнаты', run.rooms, run.rooms * 40], ['Эвакуация', win ? 'да' : 'нет', win ? 1500 + run.zoneIdx * 500 + (run.endZone ? 2000 : 0) : 0],
    ['Найдено хабара', `${loot} ${CUR}`, win ? Math.round(loot / 4) : 0],
    ['Время', `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, win ? Math.max(0, 1800 - t) : 0],
    ['Получено урона', Math.round(run.dmgTaken || 0), -Math.round((run.dmgTaken || 0) * 1.5)],
  ];
  const score = Math.max(0, lines.reduce((s, l) => s + l[2], 0));
  const rank = RANKS.find((r) => score >= r.min);
  const money = Math.round(score / 10) + rank.bonus;
  return { score, rank, money, lines, t, loot };
}
export function settleRaid(m, run, win, slots = {}) {
  const res = scoreRun(run, win);
  // Mods move with the actual sidearm rather than being cloned every raid.
  for (const id of run.issuedIds || []) if (m.personalMods) delete m.personalMods[id];
  if (!win) {
    delete m.personalMods;
    // A suspended crafting grid must not restore mods lost in the raid.
    if (m.craft) m.craft = m.craft.map(it=>it?.personal ? null : it);
  } else {
    for (const g of Object.values(slots)) if (g?.base && (g.id==='pistol' || g.id==='epistol')) {
      (m.personalMods ??= {})[g.id] = gunToItem(g).mods;
    }
  }
  m.money += res.money; m.runs++; if (win) m.wins++; m.best = Math.max(m.best, win ? run.zoneIdx : run.zoneIdx - 1);
  m.history.unshift({ r: res.rank.r, s: res.score, z: run.route, w: win, d: Date.now() }); m.history.length = Math.min(m.history.length, 20);
  const E = m.equip; const inv = run.inv || { backpack: grid(...BAG(m)), pockets: grid(4, 1), secure: grid(...SECURE(m)) };
  for(const it of inv.backpack.items) if(it.g) {
    it.mods=gunToItem(it.g).mods;
    delete it.g;
  }
  const lost = [];
  const gunOf = (g) => (g && !g.base ? gunToItem(g) : null);
  if (win) {
    E.melee = run.gear?.melee || null; E.gadget = run.gear?.gadget || null;
    E.primary = gunOf(slots.primary); E.secondary = gunOf(slots.secondary); E.electro = gunOf(slots.electro);
    E.backpack = inv.backpack; E.pockets = inv.pockets; E.secure = inv.secure;
    // разгрузка — только на рейд: патроны из неё уходят в рюкзак, карманы или на склад
    for (const it of (inv.rig && inv.rig.items) || []) if (!autoPlace(E.backpack, it) && !autoPlace(E.pockets, it) && !autoPlace(m.stash, it)) lost.push(itemName(it));
    res.carried = carriedValue(run);
  } else {
    const ins = m.unlocked.includes('insurance');
    for (const k of ['melee','gadget']) {
      const it = run.gear?.[k];
      if (it && !(ins && autoPlace(m.stash,it))) lost.push(itemName(it));
      E[k] = null;
    }
    for (const k of ['primary', 'secondary', 'electro']) {
      const g = slots[k]; if (!g || g.base) { E[k] = null; continue; }
      if (ins) { const it = gunToItem(g); if (it.issued) it.mods={affixes:[],defects:[]}; if (!autoPlace(m.stash, it)) lost.push(itemName(it)); } else lost.push(GUNS[g.id].nm);
      E[k] = null;
    }
    const keep = E.implants.slice(0, safeImplants(m));
    for (const it of E.implants.slice(keep.length)) lost.push(implantText(it.im));
    E.implants = keep;
    res.lostValue = gridValue(inv.backpack) + gridValue(inv.pockets) + gridValue(inv.rig);
    const n = inv.backpack.items.length + inv.pockets.items.length + ((inv.rig && inv.rig.items.length) || 0);
    if (n) lost.push(`рюкзак и карманы (${n} шт. на ${res.lostValue} ${CUR})`);
    E.backpack = grid(...BAG(m)); E.pockets = grid(4, 1); E.secure = inv.secure;
    res.kept = gridValue(inv.secure);
  }
  res.lostNames = lost;
  saveRaid(m);
  return res;
}
export { GUNS, ITEMS };
