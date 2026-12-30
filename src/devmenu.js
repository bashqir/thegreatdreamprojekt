// Отладка (F9 или «Отладка» в паузе): сброс прогресса с резервной копией и читы — чтобы гонять игру как есть.
// Сброс кладёт текущее сохранение в hood_meta_v1_bak: «Вернуть сохранение» возвращает его обратно.
import { W, emit } from './state.js';
import { input } from './input.js';
import { hud } from './hud.js';
import { loadRaid, saveRaid, fitGrid, STASH, BAG, SECURE } from './raid.js';
import { MODULES, hubState, addRes } from './hideout.js';
import { newUid, autoPlace } from './loot.js';
import { cutOf, initStory, DEBT, GEN_GIFT } from './story.js';
import { loadRoom } from './game.js';
import { SKILL_COST } from './skill-info.js';

const KEY = 'hood_meta_v1', BAK = 'hood_meta_v1_bak';
const st = document.createElement('style');
st.textContent = `#devScr{position:fixed;right:2vw;top:6vh;z-index:70;max-height:86vh;overflow:auto;width:min(calc(var(--s) * 320px),92vw);display:none;padding:var(--p4) var(--p6);scrollbar-width:thin}
#devScr.on{display:block}
#devScr h3{font-family:'SGPix','Tiny5',monospace;font-size:var(--t1);color:var(--gold);margin:var(--p4) 0 var(--p2)}
#devScr .btn{display:block;width:100%;min-width:0;margin:var(--p1) 0;font-size:var(--t0);text-align:left;padding:var(--p1) var(--p4)}
#devScr .row{display:flex;gap:var(--p2)} #devScr .row .btn{flex:1}
#devScr .small{font-size:var(--t0);color:var(--dim);line-height:1.2}
#devScr .hd{display:flex;justify-content:space-between;align-items:baseline}
#devScr .note{font-size:var(--t0);color:var(--gold);min-height:1.2em;margin-top:var(--p2)}`;
document.head.appendChild(st);
const el = document.createElement('div'); el.id = 'devScr'; el.className = 'pf'; document.body.appendChild(el);

let open = false, prevMode = null, armed = null, note = '';
const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
// изменить мету и обновить депо (если стоим в нём)
function meta(fn, msg) {
  const m = loadRaid(); initStory(m); hubState(m); fn(m);
  fitGrid(m.stash, ...STASH(m)); fitGrid(m.equip.backpack, ...BAG(m)); fitGrid(m.equip.secure, ...SECURE(m));
  saveRaid(m); if (W.run) W.run.meta = m;
  if (W.run && W.run.hub) emit('devRefresh');
  say(msg);
}
const say = (t) => { note = t || ''; render(); };
function give(m, ids) { let n = 0; for (const id of ids) if (autoPlace(m.stash, { uid: newUid(), id, x: 0, y: 0, r: 0 })) n++; return n; }
const UPG_ITEMS = ['wires', 'wires', 'wires', 'battery', 'battery', 'car_bat', 'car_bat', 'bolts', 'bolts', 'bolts', 'bolts', 'tape', 'tape', 'wrench', 'drill', 'rope', 'rope', 'plugs', 'plugs', 'cpu', 'cpu', 'gpu', 'gas', 'gas', 'matches', 'matches', 'vodka'];

function spentXP(ranks) {
  let total = 0;
  for (const [id, costs] of Object.entries(SKILL_COST)) {
    for (let i = 0; i < costs.length && i < (ranks?.[id] | 0); i++) total += costs[i];
  }
  return total;
}

function changeSkills(reset) {
  const m = loadRaid(), amount = reset ? spentXP(m.sankoSkills) : 1000;
  if (reset) m.sankoSkills = {};
  m.sankoXP = (m.sankoXP ?? 0) + amount;
  saveRaid(m);
  const live = W.run?.meta;
  if (live) {
    live.sankoXP = m.sankoXP;
    if (reset) {
      live.sankoSkills = m.sankoSkills;
      if (W.player) {
        W.player.applySkills();
        // Бонусные ремкомплекты могли уже израсходовать.
        const stats = W.player.stats;
        stats.repair = Math.max(0, stats.repair);
        hud.update();
      }
    }
    // Повторно открыть активную вкладку, чтобы обновить цены и кнопки покупки.
    if (W.mode === 'inv') {
      const tab = document.querySelector('#ri_invPanel .ktab.on[data-t="sanko"]');
      if (tab) { tab.classList.remove('on'); tab.click(); }
    }
  }
  say(reset ? `Навыки сброшены. Возвращено ${amount} XP` : '+1000 XP');
}

const ACTS = {
  // ---- прогресс
  reset: () => {
    if (armed !== 'reset') { armed = 'reset'; say('Ещё раз — и прогресс сотрётся (копия останется)'); return; }
    const cur = localStorage.getItem(KEY); if (cur) localStorage.setItem(BAK, cur);
    localStorage.removeItem(KEY); location.href = location.pathname;
  },
  restore: () => { const b = localStorage.getItem(BAK); if (!b) return say('Копии нет'); localStorage.setItem(KEY, b); localStorage.removeItem(BAK); location.href = location.pathname; },
  intro: () => { location.href = location.pathname + '?intro=1'; },
  skipIntro: () => meta((m) => {
    const s = m.story; if (s.intro === 'done') return;
    s.intro = 'done'; s.q.gen = 'active'; s.q.debt = 'active'; s.debt = DEBT; m.money += GEN_GIFT.money; give(m, GEN_GIFT.items);
  }, 'Вступление пропущено: как после разговора с Шустрилой'),
  // ---- ресурсы
  resetEncounters: () => {
    const reset = m => {
      const story = m.story ||= {};
      const flags = story.flags ||= {};
      delete flags.hangaku_rematch;
      flags.replayHangaku = true;
      story.cutsSeen = (story.cutsSeen || []).filter(id =>
        !['club_brawl','club_rematch','club_after'].includes(id));
    };
    const m = loadRaid();
    reset(m);
    saveRaid(m);
    if (W.run?.meta) reset(W.run.meta);
    for (const cell of W.floor?.cells?.values() || [])
      if (cell.pointId === 'club') delete cell.trialWon;
    say('При следующем входе в INSOMNIA Хангаку встретит тебя впервые. Высадка сохранена.');
  },
  resetBossIntro: () => {
    const m = loadRaid();
    const seen = m.story?.cutsSeen || [];
    const keep = id => cutOf(id)?.on !== 'boss_intro';
    const remaining = seen.filter(keep);
    if (remaining.length === seen.length) return say('Вступления боссов уже доступны при следующей встрече.');
    m.story.cutsSeen = remaining;
    saveRaid(m);
    const live = W.run?.meta?.story;
    if (live?.cutsSeen) live.cutsSeen = live.cutsSeen.filter(keep);
    say('При следующей встрече катсцена сыграет снова.');
  },
  xp: () => changeSkills(false),
  resetSkills: () => {
    if (armed !== 'resetSkills') { armed = 'resetSkills'; say('Подтверди сброс навыков повторным нажатием'); return; }
    armed = null;
    changeSkills(true);
  },
  money1: () => meta((m) => { m.money += 1000; }, '+1 000 КР'),
  money10: () => meta((m) => { m.money += 10000; }, '+10 000 КР'),
  items: () => { let n = 0; meta((m) => { n = give(m, UPG_ITEMS); }, ''); say(`Вещи на улучшения: положено ${n} из ${UPG_ITEMS.length}${n < UPG_ITEMS.length ? ' — склад забит' : ''}`); },
  bigStash: () => meta((m) => { m.hub.lv.stash = 3; for (const f of ['stash2', 'stash3']) if (!m.unlocked.includes(f)) m.unlocked.push(f); }, 'Склад 10×10'),
  // ---- Убежище
  gen: () => meta((m) => { m.hub.lv.gen = Math.min(3, (m.hub.lv.gen || 0) + 1); }, 'Генераторная +1'),
  maxAll: () => meta((m) => {
    for (const M of MODULES) {
      let l = m.hub.lv[M.id] || 0;
      while (l < M.lv.length && !M.lv[l].soon) { for (const f of M.lv[l].unlock || []) if (!m.unlocked.includes(f)) m.unlocked.push(f); l++; }
      m.hub.lv[M.id] = l;
    }
  }, 'Все модули — до последнего готового уровня'),
  residents: () => meta((m) => { for (const r of ['wick', 'patch', 'doc', 'shoha']) addRes(m, r); const s = m.story; if (s.q.doc === 'active') s.q.doc = 'done'; }, 'Фитиль, Латка и Док живут в депо'),
  // ---- задания
  docLead: () => meta((m) => { const s = m.story; s.q.gen = 'done'; s.q.doc = 'active'; }, 'Задание «Найди Дока» открыто'),
  fail: () => meta((m) => { const s = m.story; s.fails = (s.fails || 0) + 1; if (s.q.doc === 'active' && s.fails >= 5) { s.q.doc = 'done'; addRes(m, 'doc'); s.pending.push('docByShoha'); } }, 'Записан проваленный рейд'),
  debt: () => meta((m) => { const s = m.story; if (s.q.debt !== 'active') return; s.debt = 0; s.q.debt = 'done'; s.pending.push('debtPaid'); }, 'Долг Шустриле закрыт'),
  // ---- рейд
  god: () => { W.god = !W.god; say(W.god ? 'Бессмертие включено' : 'Бессмертие выключено'); },
  kill: () => { let n = 0; for (const e of W.enemies.slice()) if (!e.dead && e.damage) { e.damage(1e6, {}); n++; } say(n ? `Убито: ${n}` : 'Врагов нет'); },
  heal: () => { const p = W.player; if (!p) return; p.stats.hp = p.stats.maxHp; p.stats.ammo = Math.min(p.stats.ammoMax, p.stats.ammo + 200); emit('hud'); say('Здоровье и патроны полные'); },
  map: () => { if (!W.floor) return; for (const c of W.floor.cells.values()) c.mapped = true; hud.minimap(); say('Карта этажа открыта'); },
  boss: () => {
    if (!W.floor || (W.run && W.run.hub)) return say('Только в рейде');
    const c = [...W.floor.cells.values()].find((q) => q.type === 'boss'); if (!c) return say('Босса на этаже нет');
    close(); loadRoom(c, 3);
  },
};

function render() {
  const m = loadRaid(); initStory(m); hubState(m);
  const s = m.story, inRaid = W.run && !W.run.hub && W.player, bak = !!localStorage.getItem(BAK);
  const q = Object.entries(s.q || {}).map(([k, v]) => `${k}: ${v === 'done' ? 'готово' : 'идёт'}`).join(' · ') || 'нет';
  const b = (id, t) => `<button class="btn" data-a="${id}">${t}</button>`;
  el.innerHTML = `<div class="hd"><h3>ОТЛАДКА</h3><span class="small">F9 — закрыть</span></div>
    <div class="small">${fmt(m.money)} КР · вступление: ${s.intro} · задания: ${q}${s.debt ? ` · долг ${fmt(s.debt)}` : ''} · провалов ${s.fails || 0}</div>
    <h3>Прогресс</h3>
    ${b('reset', armed === 'reset' ? 'Точно сбросить? Нажми ещё раз' : 'Новая игра — сбросить прогресс')}
    ${bak ? b('restore', 'Вернуть сохранение до сброса') : ''}
    ${b('intro', 'Посмотреть вступление (прогресс не меняется)')}
    ${s.intro !== 'done' ? b('skipIntro', 'Пропустить вступление') : ''}
    <h3>Навыки Санко · ${m.sankoXP ?? 0} XP</h3>
    ${b('xp', 'Дать 1000 XP')}
    ${b('resetSkills', armed === 'resetSkills' ? `Сбросить все навыки и вернуть ${spentXP(m.sankoSkills)} XP? Нажми ещё раз` : 'Сбросить все навыки')}
    <h3>Кредиты и вещи</h3>
    <div class="row">${b('money1', '+1 000 КР')}${b('money10', '+10 000 КР')}</div>
    ${b('items', 'Вещи на улучшения')}${b('bigStash', 'Склад 10×10')}
    <h3>Убежище</h3>
    ${b('gen', `Генераторная +1 (сейчас ${m.hub.lv.gen || 0})`)}${b('maxAll', 'Все модули до упора')}${b('residents', 'Позвать всех жильцов')}
    <h3>Задания</h3>
    ${b('docLead', 'Открыть «Найди Дока»')}${b('fail', 'Засчитать проваленный рейд')}${b('debt', 'Закрыть долг Шустриле')}
    <h3>Рейд</h3>
    ${b('resetBossIntro', 'Сбросить встречу с боссом')}
    ${b('resetEncounters', 'Сбросить уникальные встречи')}
    ${b('god', W.god ? 'Бессмертие: вкл' : 'Бессмертие: выкл')}
    ${inRaid ? b('kill', 'Убить всех в комнате') + b('heal', 'Здоровье и патроны') + b('map', 'Открыть карту') + b('boss', 'К боссу') : '<div class="small">Остальное — в рейде</div>'}
    <div class="note">${note}</div>`;
  for (const x of el.querySelectorAll('[data-a]')) x.onclick = () => { const a = x.dataset.a; if (a !== armed) armed = null; ACTS[a] && ACTS[a](); };
}
function show() {
  if (open) return; open = true; armed = null; note = '';
  prevMode = W.mode; if (W.mode === 'play') W.mode = 'dev';
  input.unlock(); render(); el.classList.add('on');
}
function close() {
  if (!open) return; open = false; el.classList.remove('on');
  if (prevMode === 'play' && W.mode === 'dev') { W.mode = 'play'; input.hit.clear(); input.lock(document.getElementById('gl')); }
}
addEventListener('keydown', (e) => {
  if (document.getElementById('settingsScr')?.classList.contains('on')) return;
  if (e.code === 'F9') { e.preventDefault(); e.stopImmediatePropagation(); if (open) close(); else if (!['cine', 'cut', 'dead'].includes(W.mode)) show(); return; }
  if (open && e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); }
}, true);
// кнопка в паузе
const pb = document.getElementById('bResume');
if (pb) { const d = document.createElement('button'); d.className = 'btn'; d.id = 'bDev'; d.textContent = 'Отладка (F9)'; pb.after(d); d.onclick = () => show(); }
