// Обучение «Задворки»: этаж town/tutorial из редактора уровней, комнаты tut_1…tut_6 (с юга на север).
// Здесь — подсказки с пиктограммами (клавиши, мышь) по шагам и то, что комнатам нужно сверх шаблона:
//   tut_1 дорога: ходьба, обзор, бег, кувырок, карта, двери
//   tut_2 охрана: Двойка V2 не ранит; стрельба, прицел, перезарядка, граната, разрушение, пинок; с него — монеты до 600
//   tut_3 лавка: ящик с лутом, инвентарь, пьедестал, автомат (только рикошетница), смена ствола, патроны, треснувшая стена (только взрывом)
//   tut_4 лечение: здоровье не ниже 5 %, ремкомплект, лечилки из инвентаря
//   tut_5 бой
//   tut_6 босс: непобедим, Санко проигрывает (game.js: tutorialBoss → story.js: спасение)
// Шаги закрываются в любом порядке; видно до четырёх незакрытых. Тексты — черновик.
import { W } from './state.js';
import { input } from './input.js';
import { audio } from './audio.js';
import { spawnPickup, makeLootGun } from './roguelite.js';
import { grid, autoPlace, newUid } from './loot.js';
import { vendKey } from './shop.js';

export const TUT_COINS = 600;        // столько монет на счету после охраны (Двойка V2)
export const TUT_GUARD_HP = 150;     // здоровье охраны: успеть пострелять, кинуть гранату, пнуть
export const TUT_RICOCHET = 500;     // цена рикошетницы в автомате обучения
const CHEST_LOOT = ['ammo', 'tape', 'medkit', 'tushonka'];

// ---------------------------------------------------------------- пиктограммы
const MOUSE = (b) => `<svg class="tm" viewBox="0 0 12 18" width="14" height="21"><rect x="1" y="1" width="10" height="16" rx="5" fill="#1a1a1e" stroke="#c8c0a8" stroke-width="1.2"/>`
  + (b === 'L' ? '<path d="M6 1.6 A4.4 4.4 0 0 0 1.6 6 V8 H6 Z" fill="#ffd060"/>' : b === 'R' ? '<path d="M6 1.6 A4.4 4.4 0 0 1 10.4 6 V8 H6 Z" fill="#ffd060"/>' : '')
  + '<line x1="1.6" y1="8" x2="10.4" y2="8" stroke="#c8c0a8" stroke-width="0.8"/><line x1="6" y1="1.6" x2="6" y2="8" stroke="#c8c0a8" stroke-width="0.8"/>'
  + (b === 'W' ? '<rect x="5" y="3" width="2" height="3.5" rx="1" fill="#ffd060"/>' : '')
  + (b === 'M' ? '<path d="M6 10.5 l-2 2.2 h4 z M6 15.5 l-2 -2.2 h4 z" fill="#ffd060"/>' : '') + '</svg>';
const DOOR = '<svg class="tm" viewBox="0 0 16 18" width="18" height="20"><rect x="2" y="2" width="12" height="15" fill="#1a1a1e" stroke="#c8c0a8" stroke-width="1.2"/><path d="M8 4 l-3 4 h6 z M8 15 l-3 -4 h6 z" fill="#ffd060"/></svg>';
const BOX = '<svg class="tm" viewBox="0 0 16 16" width="18" height="18"><rect x="2" y="3" width="12" height="11" fill="#6a4a2a" stroke="#c8c0a8" stroke-width="1.2"/><path d="M3 4 L13 13 M13 4 L3 13" stroke="#3a2a1a" stroke-width="1.4"/></svg>';
const CRACK = '<svg class="tm" viewBox="0 0 16 16" width="18" height="18"><rect x="1" y="1" width="14" height="14" fill="#5a5a60" stroke="#c8c0a8" stroke-width="1.2"/><path d="M8 1 L6 6 L9 8 L5 15 M9 8 L13 10" stroke="#1a1a1e" stroke-width="1.4" fill="none"/></svg>';
const COIN = '<span class="tk tc">◉</span>';
const HEART = '<svg class="tm" viewBox="0 0 16 14" width="18" height="16"><path d="M8 13 L2 7 A3 3 0 0 1 8 3 A3 3 0 0 1 14 7 Z" fill="#e05050" stroke="#c8c0a8" stroke-width="1"/></svg>';
const PIC = { LMB: MOUSE('L'), RMB: MOUSE('R'), MOUSE: MOUSE('M'), WHEEL: MOUSE('W'), DOOR, BOX, CRACK, COIN, HEART };
const keyHtml = (k) => PIC[k] || `<span class="tk">${k}</span>`;

// ---------------------------------------------------------------- шаги по комнатам. done(T, S, room) — выполнен ли; info: N — пояснение, закроется само через N с
const STEPS = {
  tut_1: [
    { id: 'move', k: ['W', 'A', 'S', 'D'], t: 'Идти', done: (T) => T.moved > 4 },
    { id: 'look', k: ['MOUSE'], t: 'Смотреть по сторонам', done: (T) => T.turned > 1.5 },
    { id: 'sprint', k: ['Shift'], t: 'Спринт', done: (T) => T.sprintT > 1 },
    { id: 'roll', k: ['Пробел'], t: 'Перекат', done: (T) => T.rolled },
    { id: 'map', k: ['M'], t: 'Карта этажа', done: (T) => T.mapped },
    { id: 'doors', k: ['DOOR'], t: 'Комнаты соединены дверями и проходами. Здесь путь один - на север. Пока в комнате враги, двери заперты', info: 9 },
  ],
  tut_2: [
    { id: 'fire', k: ['LMB'], t: 'Стрелять', done: (T) => T.fired },
    { id: 'aim', k: ['RMB'], t: 'Прицел', done: (T) => T.aimT > 0.5 },
    { id: 'reload', k: ['R'], t: 'Перезарядка', done: (T) => T.reloaded },
    { id: 'bomb', k: ['G'], t: 'Граната', done: (T) => T.bombed },
    { id: 'break', k: ['BOX'], t: 'Ящики и бочки ломаются. И не только они.', done: (T, S, R) => brokenProps(R) > T.broken0 },
    { id: 'kick', k: ['F'], t: 'Ближний бой', done: (T) => T.kicked },
    { id: 'guard', k: ['LMB'], t: 'Победи Двойку V2 — откроется проход', done: (T, S, R) => R.cell.cleared },
    { id: 'coins', k: ['COIN'], t: 'С противника и из некоторых разрушенных предметов выпадают монеты. А также иногда здоровье и патроны.', done: () => W.run.coins >= TUT_COINS },
  ],
  tut_3: [
    { id: 'chest', k: ['F'], t: 'Разбить ящик.', done: (T, S, R) => (R.loot || []).some((L) => L.spilled) },
    { id: 'inv', k: ['Tab'], t: 'Инвентарь', done: () => (W.run.invOpens || 0) > 0 },
    { id: 'tre', k: ['E'], t: 'Пилоны усиляют Синко до конца рейда', done: (T, S, R) => R.cell.state.taken.has('tre') },
    { id: 'buy', k: ['E', 'COIN'], t: 'По пути вам будут встречаться торговцы, у которых можно покупать снарягу. Попробуйте купить револьвер в торговом автомате', done: () => hasGun('ricochet') },
    { id: 'swap', k: ['1', '2', '3', 'WHEEL'], t: 'Сменить ствол', done: (T) => T.swapped },
    { id: 'ammo', k: ['R'], t: 'Патроны имеют общий запас на все стволы. Электро-оружие стреляет без патронов, только перезаряжается', info: 10 },
    { id: 'secret', k: ['CRACK', 'G'], t: 'В некоторых стенах и дверях есть трещины. Их можно пробивать взрывом - гранатой или, к примеру, взрывной бочкой.', done: (T, S, R) => !!(R.cell.secretOpen && R.cell.secretOpen.some(Boolean)) },
  ],
  tut_4: [
    { id: 'fight', k: ['DOOR'], t: 'Чтобы пройти дальше ликвидируйте всех врагов.', info: 7 },
    { id: 'repair', k: ['H'], t: 'Ремкомплект быстро латает корпус. Когда кончаются ремкомплекты используются лечащие предметы из инвентаря.', done: (T, S) => S.repair < T.rep0 },
    { id: 'item', k: ['Tab', 'HEART'], t: 'Еда, изолента, аптечки лечат и из инвентаря (TAB): двойной клик по предмету', done: () => (W.run.itemsUsed || 0) > 0 },
    { id: 'restock', k: ['COIN'], t: 'Ремкомплекты пополняют продавцы в лавках - "Пополнить аптечки"', info: 9 },
  ],
  tut_5: [
    { id: 'fight', k: ['LMB'], t: 'Чтобы пройти дальше ликвидируйте всех врагов', done: (T, S, R) => R.cell.cleared },
  ],
  tut_6: [],
};
const brokenProps = (R) => (R.props || []).filter((p) => p.def && p.def.hp && p.alive === false).length;
const hasGun = (id) => { const s = W.player.slots; if (['primary', 'secondary', 'electro'].some((k) => s[k] && s[k].id === id)) return true; const inv = W.run.inv; return !!inv && [inv.pockets, inv.backpack].some((G) => G && G.items.some((it) => it.gun === id)); };

// ---------------------------------------------------------------- окно подсказок
const css = document.createElement('style');
css.textContent = `#tutBox{position:fixed;left:2vw;top:20vh;z-index:40;display:none;pointer-events:none;max-width:min(calc(var(--s,2) * 220px),40vw);padding:var(--p2,6px) var(--p4,10px)}
#tutBox .tr{display:flex;align-items:center;gap:8px;margin:var(--p1,3px) 0;font-size:var(--tm,15px);line-height:1.15;color:#ece4d8;transition:opacity .5s,transform .4s}
#tutBox .tr.cur{color:#fff}
#tutBox .tr.done{opacity:.45} #tutBox .tr.done .tx{text-decoration:line-through}
#tutBox .tr.new{opacity:0;transform:translateX(-14px)}
#tutBox .tks{display:flex;gap:3px;flex:none;align-items:center}
#tutBox .tk{display:inline-block;min-width:1.5em;padding:1px 4px;text-align:center;font-family:'SGPix','Tiny5',monospace;font-size:var(--tm,15px);color:#ffd060;background:#1a1a1e;border:2px solid #c8c0a8;border-bottom-width:4px;border-radius:3px;line-height:1.1}
#tutBox .tk.tc{color:#ffd060;border-color:#8a7a40}
#tutBox .tm{display:block;height:1.45em;width:auto}
#tutBox .ok{color:#8ad06a;font-family:'SGPix','Tiny5',monospace;flex:none;width:1em}`;
document.head.appendChild(css);
const box = document.createElement('div'); box.id = 'tutBox'; box.className = 'pf'; document.body.appendChild(box);

let T = null;   // состояние текущей комнаты обучения
const tplOf = (c) => (c && (c.tplName || (c.tpl && c.tpl.t && c.tpl.t.name))) || '';
function render(force = false) {
  if (!T) { box.style.display = 'none'; return; }
  T.vis = false;
  const left = T.steps.filter((s) => !T.done.has(s.id)), show = [...T.steps.filter((s) => T.flash.has(s.id)), ...left.slice(0, 4)];
  const sig = show.map((s) => s.id + (T.done.has(s.id) ? '+' : '')).join(',');
  if (!force && sig === T.sig) return; T.sig = sig;
  if (!show.length) { box.style.display = 'none'; return; }
  T.vis = true;
  box.innerHTML = show.map((s, i) => `<div class="tr${T.done.has(s.id) ? ' done' : i === T.flash.size ? ' cur' : ''}${T.fresh.has(s.id) ? ' new' : ''}" data-id="${s.id}"><span class="ok">${T.done.has(s.id) ? '✓' : ''}</span><span class="tks">${s.k.map(keyHtml).join('')}</span><span class="tx">${s.t}</span></div>`).join('');
  box.style.display = 'block'; T.vis = true;
  if (T.fresh.size) { const f = [...T.fresh]; T.fresh.clear(); setTimeout(() => { for (const id of f) { const el = box.querySelector(`.tr[data-id="${id}"]`); if (el) el.classList.remove('new'); } }, 40); }
}

// ---------------------------------------------------------------- вход в комнату обучения (game.js: loadRoom → emit tutorialRoom)
W.hooks.tutorialRoom = (cell) => {
  W.hpFloor = 0;
  const id = tplOf(cell), R = W.room, S = W.player.stats, run = W.run;
  run.tut ||= {}; const doneBefore = new Set(run.tut[id] || []);
  T = STEPS[id] ? { id, steps: STEPS[id], done: doneBefore, flash: new Set(), fresh: new Set(STEPS[id].map((s) => s.id).filter((x) => !doneBefore.has(x))), sig: '', t: 0, shown: {},
    moved: 0, turned: 0, sprintT: 0, aimT: 0, last: W.player.pos.clone(), yaw: W.player.camYaw, active: W.player.active, broken0: brokenProps(R), rep0: S.repair } : null;
  if (id === 'tut_2') {
    S.bombs = Math.max(S.bombs || 0, 2);
    for (const e of W.enemies) if (!e.dead) {
      e.harmless = true; e.noDrop = true; e.dmgMul = 0;   // стреляет, но не ранит; лута по умолчанию нет — свой
      e.hp = e.maxHp = Math.max(e.maxHp || e.hp || 0, TUT_GUARD_HP);
      e.onKilled = (en) => {   // пять монет — ровно до 600 на счету
        const need = Math.max(0, TUT_COINS - W.run.coins), base = Math.floor(need / 5);
        for (let i = 0; i < 5; i++) { const p = en.chestPos().clone(); p.x += (Math.random() - 0.5) * 1.2; p.z += (Math.random() - 0.5) * 1.2; spawnPickup('coin', p, { value: i < 4 ? base : need - base * 4 }); }
      };
    }
  }
  if (id === 'tut_3') {
    S.bombs = Math.max(S.bombs || 0, 1);   // стену с трещинами берёт только взрыв
    // ящик: свой лут (в нём и лечилки для комнаты лечения), автомат: только рикошетница
    const st = cell.state; st.pl ||= {};
    for (const L of R.loot || []) { if (L.G || st.pl[L.key]) continue; const G = grid(5, 3); for (const it of CHEST_LOOT) autoPlace(G, { uid: newUid(), id: it, x: 0, y: 0, r: 0, ...(it === 'ammo' ? { n: 30 } : {}) }); L.G = G; st.pl[L.key] = G; }
    const vm = (R.props || []).find((p) => p.def && p.def.interact === 'vending');
    if (vm) { cell.vend ||= {}; const key = vendKey(vm); if (!cell.vend[key]) { const g = makeLootGun('ricochet'); g.affixes = []; g.defects = []; cell.vend[key] = [{ kind: 'gun', gun: g, price: TUT_RICOCHET }]; } }
  }
  if (id === 'tut_4') { W.hpFloor = 0.05; S.repairMax = Math.max(S.repairMax || 0, 1); S.repair = Math.max(S.repair || 0, 1); if (T) T.rep0 = S.repair; }
  render(true);
};

// ---------------------------------------------------------------- каждый кадр в игре (game.js, режим play)
W.hooks.tutorialTick = (dt) => {
  if (!T || !W.room || !W.player) return;
  const p = W.player, S = p.stats, R = W.room;
  T.t += dt;
  const d = Math.hypot(p.pos.x - T.last.x, p.pos.z - T.last.z); if (d < 2) T.moved += d; T.last.copy(p.pos);
  let dy = Math.abs((p.camYaw || 0) - T.yaw); if (dy > Math.PI) dy = Math.PI * 2 - dy; T.turned += dy; T.yaw = p.camYaw || 0;
  if (p.sprinting && d > 0.01) T.sprintT += dt;
  if (input.held('aim')) T.aimT += dt;
  if (input.pressed('roll') || p.rolling) T.rolled = true;
  if (input.pressed('map')) T.mapped = true;
  if (input.pressed('fire')) T.fired = true;
  if (input.pressed('reload')) T.reloaded = true;
  if (input.pressed('bomb')) T.bombed = true;
  if (input.pressed('kick')) T.kicked = true;
  if (p.active !== T.active) { if (hasGun('ricochet')) T.swapped = true; T.active = p.active; }
  // пояснения закрываются сами, пока их видно
  const left = T.steps.filter((s) => !T.done.has(s.id)), vis = new Set(left.slice(0, 4).map((s) => s.id));
  let changed = false;
  for (const s of T.steps) {
    if (T.done.has(s.id)) continue;
    let ok = false;
    if (s.info) { if (vis.has(s.id)) { T.shown[s.id] = (T.shown[s.id] || 0) + dt; ok = T.shown[s.id] >= s.info; } }
    else { try { ok = !!s.done(T, S, R); } catch (e) { ok = false; } }
    if (ok) {
      T.done.add(s.id); T.flash.add(s.id); changed = true;
      (W.run.tut[T.id] ||= []).push(s.id);
      if (!s.info && audio.ready) audio.cue('click', 'btn1', { vol: 0.35, rev: 0.05, rate: 1.3 });
      const sid = s.id, me = T; setTimeout(() => { if (T === me) { me.flash.delete(sid); render(); } }, 1600);
      for (const n of T.steps) if (!T.done.has(n.id) && !vis.has(n.id)) T.fresh.add(n.id);
    }
  }
  if (changed) render();
};
// вне обучения окно не висит
setInterval(() => { box.style.display = W.run && W.run.tutorial && ['play', 'inv', 'pause'].includes(W.mode) && T && T.vis ? 'block' : 'none'; }, 400);
