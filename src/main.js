// Точка входа: загрузка, Убежище (главное меню: депо метро со станциями), маршрут, склад, настройки, игровой цикл.
import { W } from './state.js';
import { initPhysics } from './physics.js';
import { loadAll } from './assets.js';
import { audio } from './audio.js';
import { input } from './input.js';
import { hud } from './hud.js';
import { PS1 } from './ps1.js';
import { ZONES } from './zones.js';
import { STATIONS, STATION, SHORT, TINT, GRID, HOME, navState, navLv, stationState, roadsFrom } from './nav.js';
import { loadTemplates } from './tpl.js';
import { initScene, newRun, update, render, setMode, enterHideout, hubTrainArrive } from './game.js';
import { MOD, MODULES, modLv, canUpgrade, doUpgrade, countItem, hubState, hasRes, RESIDENTS, RES_WHERE, FAB, canCraft, craft, HUB_NPC } from './hideout.js';
import { residentGreet } from './shop.js';
import { initStory, startIntro, storyHubCheck, storyRaidEnd, questLines, debtLeft, payDebt, docHint, runDialogue, testDialogue, caption, testCut, cutOf } from './story.js';
import { loadStory, dlgOf, bark, charOf } from './storydata.js';
import './devmenu.js';
import './questbook.js';   // книга заданий (J)
import './tutorial.js';    // обучение «Задворки»: подсказки и комнаты
import './nowplaying.js';  // плашка «сейчас играет» у мини-карты
import { PROJ, GUN_RARITY, RARITY, AFFIXES, DEFECTS, canAffix, rollAffix } from './weapons.js';
import {
  loadRaid, saveRaid, RANKS, CUR, GUNS, SHOP_GUNS, TIERS, SHOP_ITEMS, UPGRADES, implantSlots, implantText,
  buyGun, buyImplant, buyItem, buyUpgrade, sellAll, junkValue, BAG, IMPLANTS,
} from './raid.js';
import { Inv } from './invui.js';
import { ITEMS, iconURL, itemPrice, isGun, isImp, itemName, gridValue, newUid, autoPlace, KR, kr } from './loot.js';
import { initTitle } from './title.js';
import { BUILD } from './build.js';
import { MenuGlobe } from './menu3d.js';
import { music } from './music.js';
import { initPix, installCSS, onScaleChange, PIX, setUiScale } from './pixui.js';

const $ = (id) => document.getElementById(id);
const scr = (id) => { for (const s of document.querySelectorAll('.scr')) s.classList.toggle('on', s.id === id); if (id) hud.prompt(null); document.body.classList.toggle('scron', !!id); document.body.classList.toggle('navholo', id === 'routeScr'); hideModBtn(); };   // открыт экран — подсказка «[E] …» и строка депо не просвечивают
const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
let route = null;
let ready = false;

// ---------- звуки интерфейса: сэмплы, не синтез
const ui = {
  hover() { if (audio.ready) audio.play('btn0', { vol: 0.25, rev: 0, jit: 0.04 }); },
  click() { if (audio.ready) audio.play('btn1', { vol: 0.5, rev: 0.05, jit: 0.03 }); },
  buy() { if (audio.ready) audio.play('buy', { vol: 0.6, rev: 0.1 }); },
  deny() { if (audio.ready) audio.play('empty', { vol: 0.5, rev: 0 }); },
  equip() { if (audio.ready) audio.play(['swap0', 'swap1'], { vol: 0.55, rev: 0.05 }); },
  tick() { if (audio.ready) audio.play('btn0', { vol: 0.3, rev: 0, rate: 1.4 }); },
  rank() { if (audio.ready) { audio.play('jewel', { vol: 0.7, rev: 0.4, rate: 0.85 }); audio.play('explode', { vol: 0.18, rev: 0.6, rate: 0.6 }); } },
  whoosh() { if (audio.ready) { audio.play('dodge', { vol: 0.8, rev: 0.7, rate: 0.55, jit: 0 }); audio.play('slide', { vol: 0.5, rev: 0.8, rate: 0.5, delay: 0.9, jit: 0 }); } },
};

// ---------- настройки
const SET = { sens: 0.0022, inv: false, vol: 0.9, mus: 1, res: 480, fog: 1, hum: 1, fs: true };
try { Object.assign(SET, JSON.parse(localStorage.getItem('hood_set') || '{}')); } catch (e) { }
SET.res = 480;   // единственное разрешение рендера: ниже картинка режется
function saveSet() { try { localStorage.setItem('hood_set', JSON.stringify(SET)); } catch (e) { } }
// ---------- полный экран (решение автора 2026-11-26): сам при старте игры (настройка «Во весь экран», по умолчанию да),
// кнопка в паузе, Alt+Enter. В полном экране Esc закреплён за игрой (Keyboard Lock в Chrome): выйти — зажать Esc,
// кнопкой в паузе или Alt+Enter. На itch.io работает так же (окно игры там разрешает полный экран)
const isFS = () => !!document.fullscreenElement;
function setFS(on) {
  try {
    if (on && !isFS()) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => { try { navigator.keyboard?.lock?.(['Escape'])?.catch(() => { }); } catch (e) { } }).catch(() => { });
    else if (!on && isFS()) document.exitFullscreen().catch(() => { });
  } catch (e) { }
}
addEventListener('keydown', (e) => { if (e.code === 'Enter' && e.altKey && !e.repeat) { e.preventDefault(); setFS(!isFS()); } });
document.addEventListener('fullscreenchange', () => { const b = document.getElementById('bPFs'); if (b) b.textContent = isFS() ? 'В окне' : 'Во весь экран'; });
// Tab закрывает меню так же, как Esc (решение автора 2026-11-26): пауза, экраны депо, прокачка, навигация, F9, книга заданий,
// лавка и терминал в рейде. Инвентарь Tab закрывает сам (raidinv.js). В диалогах, катсценах, выборе находки и после гибели — нет
const TAB_CLOSES = new Set(['pause', 'hubui', 'dev', 'book', 'shop', 'term']);
addEventListener('keydown', (e) => {
  if (e.code !== 'Tab' || e.repeat || !TAB_CLOSES.has(W.mode)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true, cancelable: true }));
  for (const k of ['Tab', 'Escape']) { input.hit.delete(k); input.down.delete(k); }
}, true);
function applySet() {
  input.sens = SET.sens; input.invertY = !!SET.inv;
  W._vol = SET.vol; W.fogK = SET.fog;
  if (audio.master) audio.master.gain.value = SET.vol;
  if (audio.music) audio.music.gain.value = 0.7 * SET.mus;
  music.syncSend();   // эхо радио в комнате — вровень с громкостью музыки
  if (audio.setHum) audio.setHum(SET.hum ?? 1);
  if (PS1.height !== SET.res) { PS1.height = SET.res; if (W.refit) W.refit(); }
}
function bindSettings() {
  $('sSens').value = SET.sens; $('sInv').checked = !!SET.inv; $('sVol').value = SET.vol; $('sMus').value = SET.mus; $('sHum').value = SET.hum ?? 1;
  $('sFog').value = SET.fog; $('sUi').value = String(PIX.mul || 0); $('sFs').checked = SET.fs !== false;
}
$('sFs').onchange = (e) => { SET.fs = e.target.checked; saveSet(); setFS(SET.fs); ui.click(); };
$('sSens').oninput = (e) => { SET.sens = parseFloat(e.target.value); applySet(); saveSet(); };
$('sInv').onchange = (e) => { SET.inv = e.target.checked; applySet(); saveSet(); ui.click(); };
$('sVol').oninput = (e) => { SET.vol = parseFloat(e.target.value); applySet(); saveSet(); };
$('sHum').oninput = (e) => { SET.hum = parseFloat(e.target.value); applySet(); saveSet(); };
$('sVol').onchange = () => ui.click();
$('sMus').oninput = (e) => { SET.mus = parseFloat(e.target.value); applySet(); saveSet(); };
$('sFog').onchange = (e) => { SET.fog = parseFloat(e.target.value); applySet(); saveSet(); ui.click(); };
$('sUi').onchange = (e) => { setUiScale(parseInt(e.target.value, 10) || 0); ui.click(); };
// пауза: те же настройки
$('sens').oninput = (e) => { SET.sens = parseFloat(e.target.value); applySet(); saveSet(); };
$('vol').oninput = (e) => { SET.vol = parseFloat(e.target.value); applySet(); saveSet(); };

// ---------- планета и меню
$('load').style.display = 'none';
let globe = null;
const TICKER = ['ОЧАГИ ПОСТ-АНДРОГЕННЫХ БЕДСТВИЙ: 37% СЕКТОРОВ', 'СВЯЗЬ С ОРБИТОЙ НЕСТАБИЛЬНА', 'СЕРВИСНЫЕ АНДРОИДЫ НЕ ОТВЕЧАЮТ НА КОМАНДЫ ОТЗЫВА', 'ЛЕС: ВИДЕЛИ ЛЕШЕГО У ЛЮКА БУНКЕРА', 'МЕТРО: ПОЕЗДА ХОДЯТ БЕЗ МАШИНИСТОВ', 'ПОРТ: ТУМАН НЕ РАССЕИВАЕТСЯ 41 ДЕНЬ', 'ТЦ «ГАЛАКТИКА»: МАНЕКЕНЫ МЕНЯЮТ ПОЗЫ', 'КТО-ТО В ПЛАЩЕ ИДЁТ С ЗАПАДА', 'СКУПЩИК НА СКЛАДЕ ПЛАТИТ КРЕДИТАМИ ЗА ЛЮБОЙ ХЛАМ'];
// holo — голограмма терминала (экран навигации: { x, ly, z } — место планеты в кадре), иначе обычная планета
function ensureGlobe(intro, holo = null) {
  if (!globe) { globe = new MenuGlobe($('menucv'), $('glabels')); window.globe = globe; }
  globe.setHolo(!!holo, holo);
  if (!globe.running) globe.start();
  if (intro) globe.intro();
}
function showMenu(intro = true) {
  if (music.cur && !['menu', 'result', 'win'].includes(music.cur)) music.play('menu');
  ensureGlobe(intro);
  globe.showRoute(null);
  $('tickerin').textContent = TICKER.join('   ◆   ') + '   ◆   ';
  $('ticker').style.display = 'block';
  scr('menu'); menuLine();
}
function hideMenu() { if (globe) globe.stop(); $('ticker').style.display = 'none'; }
// тест из редактора уровней: index.html?test=room&zone=forest&name=izba&as=normal (или test=floor)
const TQ = new URLSearchParams(location.search);
if (TQ.get('test') && ZONES[TQ.get('zone')]) W.test = TQ.get('test') === 'floor' ? { floor: TQ.get('name') } : { room: TQ.get('name'), as: TQ.get('as') || '' };
initTitle(() => {
  if (SET.fs !== false && !W.test && !TQ.has('cuted')) setFS(true);   // клик по заставке — жест игрока, полный экран разрешён
  audio.init(); audio.resume(); applySet(); music.init(audio);
  // радио в депо — только когда есть ток (Генераторная 1-го уровня); до того в Убежище тихо
  music.gate = (k) => k !== 'menu' || !(W.run && W.run.hub) || modLv(loadRaid(), 'gen') >= 1;
  if (W.test) {
    input.lock($('gl'));
    scr(null);   // экран меню в разметке открыт по умолчанию — в тесте его текст висел поверх игры
    hideMenu(); hud.show(true); newRun([TQ.get('zone')]); hud.buffs(); setMode('play'); applySet();
    return;
  }
  // редактор катсцен: index.html?cuted=1 (&cut=ИМЯ или &where=МЕСТО) — место катсцены без игры, своя камера и панели (cuted.js)
  if (TQ.has('cuted')) {
    hideMenu(); scr(null); $('ticker').style.display = 'none'; hud.show(false); applySet(); music.stop && music.stop();
    import('./cuted.js').then((M) => M.startCutEditor({ open: TQ.get('cut'), where: TQ.get('where') })).catch((e) => { console.error(e); alert('Редактор катсцен не загрузился: ' + e.message); });
    return;
  }
  // тест из редактора катсцен: index.html?cut=ИМЯ — не в депо: сразу в её место (арена босса, комната), катсцена — по своему случаю
  const tc = TQ.get('cut') && cutOf(TQ.get('cut'));
  if (tc && (tc.where || 'depot') !== 'depot') {
    W.cutTest = TQ.get('cut');   // сыграет, даже если уже была («один раз»)
    hideMenu(); scr(null); $('ticker').style.display = 'none'; $('hud').classList.remove('hubmode'); hud.show(true);
    import('./cutplace.js').then((M) => {
      if (!M.openCutPlace(tc.where)) { hud.toast('Место катсцены не найдено: ' + tc.where, 5000); return; }
      hud.buffs(); setMode('play'); applySet(); input.lock($('gl'));
      if ((tc.on || 'cut') === 'cut') setTimeout(() => testCut(TQ.get('cut')), 600);
      else hud.toast({ enter: 'Катсцена — при входе', zone: 'Катсцена — в зоне-триггере: дойди до неё', boss_intro: 'Катсцена — перед боем', boss_dead: 'Катсцена — после победы над боссом (F9 — отладка: убить всех)' }[tc.on] || '', 6000);
    });
    return;
  }
  // новая игра — вступление (обучающий рейд); ?intro=1 — посмотреть вступление, не трогая прогресс
  const m0 = loadRaid(), st0 = initStory(m0); saveRaid(m0);
  if (TQ.get('intro') === '1' || st0.intro !== 'done') { hideMenu(); scr(null); startIntro({ preview: st0.intro === 'done' }); return; }
  enterHub(); ui.whoosh();
  // тест из редактора сюжета: index.html?dlg=ID — диалог сразу в депо
  if (TQ.get('dlg') && dlgOf(TQ.get('dlg'))) setTimeout(() => testDialogue(TQ.get('dlg')), 600);
  // тест из редактора катсцен: index.html?cut=ИМЯ — катсцена сразу в депо
  else if (TQ.get('cut') && cutOf(TQ.get('cut'))) setTimeout(() => testCut(TQ.get('cut')), 600);
}, () => ready);
// сюжет зовёт: обучающий рейд и депо после катсцены
W.hooks.storyStartTutorial = () => { hideMenu(); scr(null); $('ticker').style.display = 'none'; $('hud').classList.remove('hubmode'); hud.show(true); newRun(['town'], { tutorial: true }); hud.buffs(); setMode('play'); applySet(); input.lock($('gl')); };
W.hooks.storyEnterHub = (o) => { hideMenu(); scr(null); $('ticker').style.display = 'none'; $('hud').classList.add('hubmode'); hud.show(true); enterHideout(o); applySet(); hubLine(); music.play('menu'); };
W.hooks.storyHubLine = () => hubLine();
// отладка поменяла мету — депо пересобирается на месте
W.hooks.devRefresh = () => { if (W.run && W.run.hub && W.player) enterHideout({ pos: W.player.pos.clone(), yaw: W.player.yaw }); hubLine(); };

async function boot() {
  const st = $('titlestart');
  $('buildtag').textContent = BUILD;
  try {
    await initPhysics();
    initScene($('gl'));
    await loadAll((k) => { st.textContent = 'ЗАГРУЗКА ' + Math.round(k * 100) + '%'; });
    await loadTemplates();
    await loadStory();   // диалоги, задания, правила — data/story.json
    await initPix(); installCSS(); onScaleChange(() => installCSS());
  } catch (e) { st.textContent = 'ОШИБКА: ' + e.message; console.error(e); return; }
  ready = true; st.textContent = W.test ? 'ТЕСТ: ' + (W.test.room || W.test.floor) : TQ.has('cuted') ? 'РЕДАКТОР КАТСЦЕН' : 'НАЧАТЬ ИГРУ'; st.classList.add('ready');
  applySet(); menuLine();
  requestAnimationFrame(loop);
}
const rankOf = (r) => RANKS.find((x) => x.r === r) || RANKS[RANKS.length - 1];
function menuLine() {
  const m = loadRaid();
  const best = m.history.length ? m.history.reduce((b, h) => (RANKS.findIndex((x) => x.r === h.r) < RANKS.findIndex((x) => x.r === b) ? h.r : b), 'D') : '—';
  $('metaLine').innerHTML = `${kr(m.money)} · Рейдов: ${m.runs} · Эвакуаций: ${m.wins} · Лучший ранг: ${best}`;
  $('rankLine').innerHTML = m.history.slice(0, 10).map((h) => `<span style="color:${rankOf(h.r).col};border-color:${rankOf(h.r).col}55" title="${fmt(h.s)} очков">${h.r}</span>`).join('');
}
// Система навигации: куда поезд довезёт (точки высадки, nav.js). Ехать можно к найденной точке, если хватает уровня модуля.
// Ур. 1 — одна кнопка «В РЕЙД» (к метро); ур. 2 — карточки 2×2; ур. 3 — 2×4. Закрытые карточки — «???», без подсказок.
let station = null;
function showRoute() {
  const m = loadRaid(), n = navState(m), ok = (id) => STATION[id] && stationState(m, STATION[id]).ok;
  if (!ok(station)) station = ok(n.last) ? n.last : (STATIONS.find((s) => ok(s.id)) || STATIONS[0]).id;
  ensureGlobe(false, { sx: 0.5, z: 7 }); $('ticker').style.display = 'none';   // планета — голограммой терминала, как декор (решение автора); бегущей строки нет
  renderRoute();
  scr('routeScr');
}
function renderRoute(quiet = false) {
  const m = loadRaid(), lv = Math.max(1, Math.min(3, navLv(m))), N = GRID[lv] || 0, V = $('routeView');
  if (lv <= 1) station = HOME;
  // клетки поля: точки по порядку (STATIONS), сколько влезет; остаток — пустые «???» под будущие точки
  const cells = STATIONS.slice(0, N).map((s) => ({ s, ok: stationState(m, s).ok }));
  while (cells.length < N) cells.push({ s: null, ok: false });
  V.className = 'navgrid' + (N ? ' g' + N : ''); V.style.display = N ? '' : 'none';
  V.innerHTML = cells.map(({ s, ok }) => ok
    ? `<div class="navcard${s.id === station ? ' on' : ''}" data-s="${s.id}" style="--c:${TINT[s.zone] || '#c8a040'}"><i></i><b>${SHORT[s.zone] || ZONES[s.zone].nm}</b><small>${s.nm}</small></div>`
    : `<div class="navcard lock"><b>???</b></div>`).join('');
  for (const d of V.querySelectorAll('.navcard[data-s]')) {
    d.onclick = () => { if (station === d.dataset.s) return; ui.tick(); station = d.dataset.s; renderRoute(true); };
    d.ondblclick = () => $('bGo').click();
  }
  $('bGo').classList.toggle('solo', !N);
  // голограмма: на ур. 1 — над кнопкой по центру, на 2–3 — справа от карточек
  globe.setHolo(true, lv <= 1 ? { sx: 0, sy: 0.36, z: 7.8 } : lv === 2 ? { sx: 0.6, sy: 0, z: 6.8 } : { sx: 0.72, sy: 0, z: 7.4 });
  const R = roadsFrom(STATION[station].zone); route = [STATION[station].zone];
  globe.showRoute(R.nodes, R.edges, quiet);   // на голограмме — дороги от выбранной точки
}

let diving = false;
$('bStart').onclick = () => { audio.init(); audio.resume(); ui.click(); showRoute(); };
$('bGo').onclick = () => {
  if (diving || !route) return; diving = true;
  ui.click(); ui.whoosh();
  input.lock($('gl'));          // захват мыши — пока жест пользователя ещё свежий
  scr(null); $('ticker').style.display = 'none'; hideMenu();
  // из Убежища — сначала поезд подходит к перрону, потом затемнение и катсцена выезда
  const depart = (fn) => { if (W.run && W.run.hub) { setMode('play'); hud.toast('Поезд в рейд прибывает на перрон', 4000); hubTrainArrive(fn); } else fn(); };
  depart(() => {
    const f = $('flash'); f.style.transition = 'opacity .35s ease-in'; f.style.opacity = '1';
    setTimeout(() => {
      { const mm = loadRaid(); navState(mm).last = station; saveRaid(mm); }
      hideMenu(); $('hud').classList.remove('hubmode'); hud.show(true); newRun(route, { fromHub: true, station }); hud.buffs(); if (W.mode !== 'cut') setMode('play'); applySet();
      if (!input.locked) input.lock($('gl'));
      requestAnimationFrame(() => { f.style.transition = 'opacity 1.2s ease-out'; f.style.opacity = '0'; });
      diving = false;
    }, 280);
  });
};
$('bKeys').onclick = () => { ui.click(); scr('keysScr'); };
$('bKeysBack').onclick = () => { ui.click(); if (setBack === 'pauseScr') { scr('pauseScr'); return; } if (globe) globe.showRoute(null); scr('menu'); };
$('bSettings').onclick = () => { ui.click(); bindSettings(); scr('settingsScr'); };
$('bSetBack').onclick = () => { ui.click(); scr(setBack === 'pauseScr' ? 'pauseScr' : 'menu'); };
$('bStash').onclick = () => { ui.click(); openStash('shop', 'menu'); };
{ const b = document.createElement('button'); b.className = 'btn'; b.id = 'bStashUpg'; b.textContent = 'Улучшения'; $('bStashBack').after(b);
  b.onclick = () => { ui.click(); if (stashInv) { stashInv.destroy(); stashInv = null; } openUpgrades(MOD.locker && stCur === 'locker' ? 'locker' : 'stash'); }; }
$('bStashBack').onclick = () => { ui.click(); if (SM && SM.bench && autoPlace(SM.stash, SM.bench)) { SM.bench = null; saveRaid(SM); } if (stashInv) { stashInv.destroy(); stashInv = null; } if (stashBack === 'hub') { const t = stashTrade; stashTrade = null; if (t) trBye(t); else if (stashSell) trBye('junk'); backToHub(true); return; } if (stashBack === 'route') showRoute(); else { scr(stashBack === 'result' ? 'resultScr' : 'menu'); menuLine(); } };
$('bResStash').onclick = () => { ui.click(); ensureGlobe(false); openStash('shop', 'result'); };
$('bAgain').onclick = () => { ui.click(); showRoute(); };
$('bMenu').textContent = 'В Убежище';
$('bMenu').onclick = () => { ui.click(); enterHub({ revive: !lastWin }); };
document.addEventListener('mouseover', (e) => { const b = e.target.closest && e.target.closest('.btn,.tab,.item'); if (b && b !== document._hov) { document._hov = b; ui.hover(); } });

// ---------- склад: экипировка, рюкзак, склад-сетка, скупщик, лавка
let stashTab = 'shop', stashBack = 'menu', stashInv = null, SM = null;
let stashSell = false, stashMod = null;   // склад открыт у Шустрилы: можно продавать; stashMod — чей это экран
let stashTrade = null;   // склад открыт у торговца: правая колонка — его прилавок (renderTrader)
// mod — модуль, чей это экран: снизу справа маленькая кнопка прокачки (modBtn)
function openStash(tab, back, sell = false, trade = null, mod = null) { stashTab = tab === 'up' ? 'up' : 'shop'; stashBack = back; stashSell = !!sell; stashTrade = trade || null; stashMod = mod; scr('stashScr'); buildStash(); if (back === 'hub' && (mod || trade)) modBtn(mod || trade, () => buildStash()); }
for (const t of document.querySelectorAll('#stashScr .tab')) t.onclick = () => { ui.click(); stashTab = t.dataset.t; renderShop(); };
const gunInfo = (id) => {
  const d = GUNS[id], p = PROJ[d.proj]; const r = RARITY[GUN_RARITY[id] || 'common'];
  return { nm: d.nm, col: r.col, rar: r.nm, ds: `урон ${d.pellets > 1 ? `${p.dmg}×${d.pellets}` : p.dmg} · ${d.rate}/с · маг. ${d.mag || '∞'}${d.slot === 'electro' ? ' · электро' : ''}` };
};
// реплика Шустрилы в скупке (story.json: chars.shoha.barks) — строкой после записи о продаже
const sellBark = (kind) => { const b = stBark('junk', kind); return b ? `<br><b style="color:${charOf(b.key).col}">${charOf(b.key).nm}:</b> <span style="color:#e8e2d4">${b.text}</span>` : ''; };
function note(t, col) { const n = $('stashNote'); n.innerHTML = t; n.style.color = col || ''; }
function saveStash() { SM.equip.implants = SM.equip.implants.filter(Boolean); saveRaid(SM); stashHead(); }
function stashHead() {
  $('stashMoney').innerHTML = kr(SM.money);
  const E = SM.equip;
  // шапки колонок: «Инвентарь» (карманы, рюкзак, подсумок) и «Склад» со стоимостью вещей
  $('invTitle').innerHTML = `ИНВЕНТАРЬ ${kr(gridValue(E.pockets) + gridValue(E.backpack) + gridValue(E.secure))}`;
  $('stashTitle').innerHTML = `СКЛАД ${kr(gridValue(SM.stash))}`;
  $('impTitle').textContent = `ИМПЛАНТЫ (${E.implants.filter(Boolean).length}/${implantSlots(SM)})`;
  const jv = junkValue(SM); const b = $('bSellAll'); b.innerHTML = jv ? `Продать весь хабар ${kr(jv)}` : 'Продать весь хабар'; b.disabled = !jv;
}
function buildStash() {
  if (stashInv) { stashInv.destroy(); stashInv = null; }
  SM = loadRaid();
  const E = SM.equip;
  const cell = Math.max(26, Math.min(44, Math.floor((innerWidth - 120 - Math.min(330, innerWidth * 0.24) - 4 * 26) / (5 + Math.max(5, E.backpack.w) + 10))));
  document.documentElement.style.setProperty('--cell', Math.max(PIX.S * 13, Math.floor(cell / PIX.S) * PIX.S) + 'px');
  const gunAcc = (slot) => (it) => isGun(it) && GUNS[it.gun].slot === slot;
  const slot = (k, label, slotType) => ({ kind: 'slot', el: $('sl_' + k), get: () => E[k], set: (it) => { E[k] = it; }, accept: gunAcc(slotType), label });
  const panels = {
    primary: slot('primary', 'основной', 'primary'), secondary: slot('secondary', 'запасной', 'primary'), electro: slot('electro', 'электро', 'electro'),
    pockets: { kind: 'grid', el: $('g_pockets'), G: E.pockets, accept: (it) => !isGun(it) },
    backpack: { kind: 'grid', el: $('g_backpack'), G: E.backpack },
    secure: { kind: 'grid', el: $('g_secure'), G: E.secure, accept: (it) => !isGun(it) },
    stash: { kind: 'grid', el: $('g_stash'), G: SM.stash },
  };
  if (stashSell) panels.sell = { kind: 'sell', el: $('sellZone'), html: 'ПРОДАТЬ' };
  if (stashTrade === 'armory' && modLv(SM, 'armory') >= 2) panels.bench = { kind: 'slot', el: benchEl, get: () => SM.bench || null, set: (it) => { SM.bench = it; }, accept: (it) => isGun(it), label: 'ствол' };
  const ie = $('sl_imps'); ie.innerHTML = '';
  for (let i = 0; i < implantSlots(SM); i++) {
    const d = document.createElement('div'); d.className = 'slotimp'; ie.appendChild(d);
    panels['imp' + i] = { kind: 'slot', el: d, get: () => E.implants[i] || null, set: (it) => { E.implants[i] = it; }, accept: (it) => isImp(it), label: '+' };
  }
  stashInv = new Inv({
    panels,
    sound: (k) => { if (k === 'pick') ui.equip(); else if (k === 'drop') ui.tick(); else if (k === 'deny') ui.deny(); else if (k === 'sell') ui.buy(); else if (k === 'rot') ui.hover(); },
    onSell: (it) => { if (!stashSell) { ui.deny(); return false; } const p = itemPrice(it); SM.money += p; note(`Шустрила взяла «${itemName(it)}» за ${kr(p)}` + sellBark('sell'), '#ffd060'); return true; },
    onUse: () => { ui.deny(); },
    quick: (it, key) => {
      if (panels.bench && isGun(it) && key !== 'bench' && !SM.bench) return ['bench'];   // ПКМ по стволу у Фитиля — на верстак
      if (key === 'stash') { if (isGun(it)) return GUNS[it.gun].slot === 'electro' ? ['electro'] : (!E.primary ? ['primary'] : ['secondary', 'primary']); if (isImp(it)) return Object.keys(panels).filter((k) => k.startsWith('imp')).sort((a, b) => (panels[a].get() ? 1 : 0) - (panels[b].get() ? 1 : 0)); return ['pockets', 'backpack', 'secure']; }
      return ['stash'];
    },
    info: (it) => (isGun(it) ? `<div>${gunInfo(it.gun).ds}</div>` : ''),
    onChange: () => { saveStash(); if (stashTrade) { trPick = null; renderTrader(); } },
  });
  // нет рюкзака или подсумка (комната снаряги не построена) — их полей не показываем
  for (const [g, t] of [['g_backpack', 'bagTitle'], ['g_secure', null]]) { const el = $(g), w = g === 'g_backpack' ? E.backpack.w : E.secure.w; el.style.display = w ? '' : 'none'; (t ? $(t) : el.previousElementSibling).style.display = w ? '' : 'none'; }
  $('sellZone').style.display = stashSell ? '' : 'none'; $('bSellAll').style.display = stashSell ? '' : 'none';
  $('bStashUpg').style.display = 'none';   // прокачка — маленькой кнопкой снизу справа (modBtn)
  { const h = $('stashScr').querySelector('.eqcol h1'); if (h) h.textContent = TR_TITLE[stashTrade || stashMod] || 'СКЛАД'; }
  // правая колонка — только у торговца (без пояснений и списков: решение автора 2026-11-26)
  $('stashScr').querySelector('.shopcol').style.display = stashTrade ? '' : 'none';
  stashHead(); renderShop(); note('');
  // не влезло по ширине (крупный шрифт, узкое окно) — клетки поменьше, пока экран не встанет целиком
  const sc = $('stashScr'); let c = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--cell')) || 44;
  for (let i = 0; i < 12 && sc.scrollWidth > sc.clientWidth + 1 && c > PIX.S * 13; i++) { c -= PIX.S; document.documentElement.style.setProperty('--cell', c + 'px'); stashInv.render(); }
}
$('bSellAll').onclick = () => { if (!SM) return; const r = sellAll(SM); saveRaid(SM); if (r.n) { ui.buy(); note(`Шустрила забрала ${r.n} предм. за ${kr(r.sum)}` + sellBark('sell'), '#ffd060'); } stashInv.render(); stashHead(); };
function shopRow(icon, html, price, can, onBuy) {
  const d = document.createElement('div'); d.className = 'item' + (can ? '' : ' no');
  d.innerHTML = `${icon ? `<img src="${icon}">` : ''}<div class="nm">${html}</div><div class="pr">${price}</div>`;
  d.onclick = can ? onBuy : () => ui.deny();
  return d;
}
const head = (t) => { const d = document.createElement('div'); d.className = 'slotline'; d.textContent = t; return d; };
const h4note = (t) => { const d = document.createElement('div'); d.className = 'small'; d.style.marginTop = '8px'; d.textContent = t; return d; };
function bought(r, nm) {
  if (r === 'money') { ui.deny(); note('Не хватает кредитов', '#ff9a6a'); return false; }
  if (r === 'full') { ui.deny(); note('Склад забит', '#ff9a6a'); return false; }
  saveRaid(SM); ui.buy(); stashInv.render(); stashHead(); renderShop(); note(`Куплено: ${nm}`, '#5ad06a'); return true;
}
function renderShop() {
  for (const t of document.querySelectorAll('#stashScr .tab')) t.style.display = 'none';
  if (stashTrade) { renderTrader(); return; }
  $('stashBody').innerHTML = '';
}

// ---------- итог рейда: ранг, очки, кредиты, потери
let lastWin = true;
W.hooks.raidResult = (res, win, run) => {
  lastWin = win;
  try { storyRaidEnd(win, run); } catch (e) { console.warn('story', e); }
  music.play(win ? 'win' : 'result');
  // гибель (решение автора 2026-11-25): чёрный экран, итоги и затем ТОЛЬКО кнопка «Вернуться в Убежище»; эвакуация — как раньше, с планетой
  const RS = $('resultScr'); RS.classList.toggle('dead', !win);
  for (const id of ['bAgain', 'bResStash']) $(id).style.display = win ? '' : 'none';
  $('bMenu').textContent = win ? 'В Убежище' : 'Вернуться в Убежище'; $('bMenu').classList.toggle('late', !win);
  if (win) { ensureGlobe(true); globe.showRoute(run.route); } else hideMenu();
  $('ticker').style.display = 'none';
  const rk = $('resRank'); rk.textContent = res.rank.r; rk.style.color = res.rank.col;
  rk.style.animation = 'none'; rk.style.visibility = 'hidden';
  $('resTitle').textContent = win ? 'ЭВАКУАЦИЯ' : 'РЕЙД ПРОВАЛЕН';
  $('resName').textContent = `${res.rank.nm} · ${fmt(res.score)} очков`;
  $('resLines').innerHTML = res.lines.map((l, i) => `<tr style="animation-delay:${0.25 + i * 0.13}s"><td>${l[0]}</td><td>${l[1]}</td><td class="${l[2] < 0 ? 'neg' : ''}">${l[2] > 0 ? '+' : ''}${fmt(l[2])}</td></tr>`).join('')
    + `<tr style="animation-delay:${0.25 + res.lines.length * 0.13}s"><td>Бонус ранга ${res.rank.r}</td><td></td><td>+${fmt(res.rank.bonus)} ${CUR}</td></tr>`;
  const m = loadRaid();
  const lostTxt = win ? `Вынесено хабара на ${kr(res.carried || 0)}`
    : (res.lostNames && res.lostNames.length ? `<span style="color:#ff8a6a">Потеряно: ${res.lostNames.join(', ')}</span>${res.kept ? `<br>В подсумке уцелело на ${kr(res.kept)}` : ''}` : 'Терять было нечего.');
  $('resGear').innerHTML = lostTxt;
  $('resMoney').innerHTML = `+0${KR}`;
  scr('resultScr');
  // по строчке, потом печать ранга и счётчик кредитов
  res.lines.forEach((_, i) => setTimeout(ui.tick, 250 + i * 130));
  const tRank = 300 + (res.lines.length + 1) * 130;
  setTimeout(() => { rk.style.visibility = 'visible'; rk.style.animation = ''; void rk.offsetWidth; ui.rank(); }, tRank);
  const t0 = performance.now() + tRank + 400, dur = 1100;
  const count = (now) => {
    const u = Math.min(1, Math.max(0, (now - t0) / dur));
    $('resMoney').innerHTML = `+${fmt(res.money * (1 - Math.pow(1 - u, 3)))}${KR}` + (u >= 1 ? `  ·  на счету ${fmt(m.money)}${KR}` : '');
    if (u < 1) requestAnimationFrame(count); else { ui.buy(); $('bMenu').classList.remove('late'); }
  };
  requestAnimationFrame(count);
  setTimeout(() => $('bMenu').classList.remove('late'), tRank + 2000);   // на случай, если кадры не идут (вкладка в фоне)
};

// ---------- Убежище: главное меню — депо метро. Подходишь к станции, E — её панель
let stCur = null;
const stEl = document.createElement('div'); stEl.className = 'scr side'; stEl.id = 'stationScr'; document.body.appendChild(stEl);
const hubInfo = document.createElement('div'); hubInfo.id = 'hubinfo'; $('hud').appendChild(hubInfo);
{
  const st = document.createElement('style');
  st.textContent = `#hud.hubmode #minibox, #hud.hubmode #hudR, #hud.hubmode #hudL, #hud.hubmode #hudX, #hud.hubmode #buffs, #hud.hubmode #wtag, #hud.hubmode #boss { display: none !important; }
#hubinfo { display: none; position: absolute; left: var(--p8); top: var(--p6); font-family: 'SGPix','Tiny5',monospace; font-size: var(--tm); line-height: 1.3; color: #c8c0a8; text-shadow: 0 1px 0 #000; }
#hud.hubmode #hubinfo { display: block; } body.scron #hubinfo { display: none !important; } #hubinfo b { color: #ffd060; }
#stationScr .lvrow { margin: 4px 0; padding: 6px 8px; border: 1px solid #3a3226; background: rgba(20,18,14,.75); }
#stationScr .lvrow.done { border-color: #5a8a4a; } #stationScr .lvrow.next { border-color: #ffd060; } #stationScr .lvrow.soon { opacity: .55; }
#stationScr .mods { display:flex; flex-wrap:wrap; gap:var(--p2); margin:var(--p2) 0 var(--p6); }
#stationScr .modchip { cursor:pointer; font-size:var(--t0); padding:var(--p1) var(--p4); border:calc(var(--s) * 4px) solid transparent; border-image:var(--f-chip) 4 fill / calc(var(--s) * 4px) repeat; image-rendering:pixelated; }
#stationScr .modchip small { color:var(--dim); } #stationScr .modchip:hover, #stationScr .modchip.on { border-image-source:var(--f-chiphov); color:var(--gold); }
#stationScr .cost { margin: 8px 0; } #stationScr .cost span { margin-right: 12px; } #stationScr .ok { color: #8ad06a; } #stationScr .no { color: #ff8a6a; } #tradeScr small span.ok { color: #8ad06a; } #tradeScr small span.no { color: #ff8a6a; }`;
  document.head.appendChild(st);
}
function hubLine() { const m = loadRaid(); const q = questLines(m).map((t) => `<br><span style="color:#9fd0ff">◆ ${t}</span>`).join(''); hubInfo.innerHTML = `<b>УБЕЖИЩЕ</b> ${kr(m.money)}${q}`; }
function enterHub(o = {}) {
  hideMenu(); scr(null); $('ticker').style.display = 'none';
  $('hud').classList.add('hubmode'); hud.show(true);
  enterHideout(o); setMode('play'); applySet(); hubLine();
  music.play('menu');
  input.lock($('gl'));
  storyHubCheck();
}
// вернуться в депо (rebuild — пересобрать: уровни или снаряжение поменялись)
function backToHub(rebuild) {
  if (!(W.run && W.run.hub)) { enterHub(); return; }   // после рейда депо ещё не загружено
  scr(null); hideMenu(); $('ticker').style.display = 'none';
  if (rebuild && W.player) enterHideout({ pos: W.player.pos.clone(), yaw: W.player.yaw });
  setMode('play'); hubLine(); input.lock($('gl')); music.play('menu');
  storyHubCheck();
}
W.hooks.station = (id) => {
  const m = loadRaid(); hubState(m); const M = MOD[id], l = modLv(m, id), resMiss = M.res && !hasRes(m, M.res), a = ACTIONS[id];
  ui.click(); stCur = id;
  if (a && !resMiss && (l > 0 || a[1] === 'sell')) { setMode('hubui'); input.unlock(); runAct(a, id); return; }
  openModPanel(id);
};
function runAct(a, id) { if (a[1] === 'stash') openStash('shop', 'hub', false, null, id); else if (a[1] === 'trade') openTrade(id); else if (a[1] === 'sell') openTrade('junk'); else { showRoute(); modBtn(id, () => showRoute()); } }
// экран «Улучшения»: все модули сверху, выбранный — уровни, цена, «Построить / Улучшить». U в депо или кнопка на складе и в торговле
function openUpgrades(id) { stCur = id || stCur || 'gen'; setMode('hubui'); input.unlock(); renderStation(); scr('stationScr'); }
// ---------- прокачка модуля: на экране каждого модуля снизу справа маленькая кнопка «▲ ур.», по ней — минимальная панель:
// что даст следующий уровень, цена (или «хлам в депо»), «Улучшить». Модуль без своего экрана (или не построен) — сразу панель
let upMod = null, upAfter = null;
function hideModBtn() { const b = document.getElementById('modUpBtn'), p = document.getElementById('modUpPop'); if (b) b.style.display = 'none'; if (p) p.classList.remove('on'); upMod = null; upAfter = null; }
function modBtn(id, after) {
  let b = $('modUpBtn'); if (!b) { b = document.createElement('button'); b.id = 'modUpBtn'; b.className = 'pf'; document.body.appendChild(b); b.onclick = () => { ui.click(); const p = $('modUpPop'); if (p && p.classList.contains('on')) p.classList.remove('on'); else renderUpPop(); }; }
  if (!$('modUpPop')) { const p = document.createElement('div'); p.id = 'modUpPop'; p.className = 'pf'; document.body.appendChild(p); }
  upMod = id; upAfter = after || null;
  const m = loadRaid(), M = MOD[id]; if (!M) { hideModBtn(); return; }
  b.innerHTML = `▲ <small>ур. ${modLv(m, id)}/${M.lv.length}</small>`; b.style.display = 'inline-block';
}
// что нужно на уровень — иконками: кредиты, вещи со склада (иконка и есть/надо); не хватает Генераторной — молния и уровень;
// нет жильца — «???» (без подсказок, кого и где искать)
function reqChips(m, id, L, l) {
  const M = MOD[id], out = [];
  if ((L.res && !hasRes(m, L.res)) || (M.res && !hasRes(m, M.res))) out.push('<span class="rq no">???</span>');
  if (id !== 'gen' && l + 1 > modLv(m, 'gen')) out.push(`<span class="rq no"><i class="ico-gen"></i>${l + 1}</span>`);
  if (!L.free) {
    if (L.price) out.push(`<span class="rq ${m.money >= L.price ? 'ok' : 'no'}">${kr(L.price)}</span>`);
    for (const [iid, n] of Object.entries(L.items || {})) { const h = countItem(m, iid); out.push(`<span class="rq ${h >= n ? 'ok' : 'no'}"><img src="${iconURL({ id: iid })}">${ITEMS[iid]?.nm || iid} ${h}/${n}</span>`); }
  }
  return out.length ? `<div class="rqs">${out.join('')}</div>` : '';
}
function renderUpPop() {
  const P = $('modUpPop'); if (!P || !upMod) return;
  const m = loadRaid(); hubState(m); const M = MOD[upMod], l = modLv(m, upMod), c = canUpgrade(m, upMod), L = c.L;
  let body = '';
  if (!L) body = '<div class="ud">Максимальный уровень</div>';
  else if (L.soon) body = `<div class="ud"><b>ур. ${l + 1}</b><span>${L.ds}</span></div><div class="uc dim">скоро</div>`;
  else {
    const junk = L.free ? '<div class="uc">Кажется, в Депо лежит достаточно хлама чтобы построить это.</div>' : '';
    body = `<div class="ud"><b>ур. ${l + 1}</b><span>${L.ds}</span></div>${junk}${reqChips(m, upMod, L, l)}<button class="btn" id="modUpGo"${c.ok ? '' : ' disabled'}>${l ? 'Улучшить' : 'Построить'}</button>`;
  }
  P.innerHTML = `<div class="ut"><b>${M.nm}</b><span>ур. ${l}/${M.lv.length}</span><i id="modUpX">×</i></div>${body}`;
  P.classList.add('on');
  $('modUpX').onclick = () => { ui.click(); closeUpPop(); };
  const go = $('modUpGo'); if (go) go.onclick = () => {
    const mm = loadRaid(), r = doUpgrade(mm, upMod); if (!r.ok) { ui.deny(); renderUpPop(); return; }
    saveRaid(mm); ui.buy(); ui.rank(); if (upMod === 'gen') music.play('menu');
    const id = upMod, after = upAfter;
    // депо пересобирается (новые вещи и свет на станции), экран модуля — тоже
    enterHideout({ pos: W.player.pos.clone(), yaw: W.player.yaw }); setMode('hubui'); hubLine();
    if (after) after(); else { const a = ACTIONS[id], M2 = MOD[id]; if (a && !(M2.res && !hasRes(mm, M2.res))) { runAct(a, id); } }
    modBtn(id, upAfter || after); renderUpPop();
  };
}
// закрыть панель; если под ней нет экрана модуля — назад в депо
function closeUpPop() { const P = $('modUpPop'); if (P) P.classList.remove('on'); if (!document.querySelector('.scr.on')) { hideModBtn(); backToHub(false); } }
function openModPanel(id) { stCur = id; setMode('hubui'); input.unlock(); scr(null); modBtn(id, null); renderUpPop(); }
addEventListener('keydown', (e) => { if (e.code !== 'Escape' || !(W.run && W.run.hub)) return; const P = $('modUpPop'); if (P && P.classList.contains('on')) { e.stopPropagation(); closeUpPop(); } else if ($('stashScr').classList.contains('on') && stashBack === 'hub') { $('bStashBack').click(); } }, true);
addEventListener('keydown', (e) => { if (e.code === 'KeyU' && W.mode === 'play' && W.run && W.run.hub && !W.run.departing) { e.preventDefault(); ui.click(); openUpgrades(stCur || 'gen'); } });
// ---------------- разговор с жильцом у его станции — диалог talk_<жилец> из данных (story.json, редактор story.html)
W.hooks.npcTalk = (v) => {
  if (performance.now() - (W.cineEndT || 0) < 600) return;   // только что долистали прошлый разговор
  if (dlgOf('talk_' + v.id)) runDialogue('talk_' + v.id, v); else W.hooks.station(v.st);
};
// действия диалогов про окна: open:trade:МОДУЛЬ, open:upgrades:МОДУЛЬ, open:stash, open:sell
W.hooks.storyUi = (a) => {
  const [k, x, y] = a.split(':');
  if (k !== 'open') return;
  if (x === 'trade') openTrade(y); else if (x === 'upgrades') openUpgrades(y);
  else if (x === 'sell') openTrade('junk');
  else if (x === 'stash') { setMode('hubui'); input.unlock(); openStash('shop', 'hub', false, null, 'stash'); }
  hubLine();
};
const ACTIONS = { stash: ['Открыть склад', 'stash'], radio: ['Карта рейдов', 'route'], drezina: ['Выбрать точку высадки и ехать', 'route'], armory: ['Торговля и мастерская Фитиля', 'trade'], fab: ['Мастерская Латки', 'trade'], junk: ['Продать хабар Шустриле', 'sell'], locker: ['Снаряжение', 'stash'], repair: ['Медикаменты у Дока', 'trade'], lab: ['Импланты', 'trade'] };
function renderStation() {
  const m = loadRaid(); hubState(m);
  const M = MOD[stCur], l = modLv(m, stCur), c = canUpgrade(m, stCur);
  const rows = M.lv.map((L, i) => { const cls = i < l ? 'done' : L.soon ? 'soon' : i === l ? 'next' : ''; return `<div class="lvrow ${cls}"><b>Ур. ${i + 1}</b>${L.ds}${i < l ? ' <span class="ok">✓</span>' : L.soon ? ' <i>(скоро)</i>' : ''}</div>`; }).join('');
  // цена следующего уровня — иконками, как в панели прокачки (reqChips); без строк «нужен жилец…», «найди…»
  let cost = '';
  if (c.L && c.L.free) cost = '<div class="cost">Кажется, в Депо лежит достаточно хлама чтобы построить это.</div>';   // 1-й уровень даром (hideout.js free)
  if (c.L && !c.L.soon) cost += `<div class="cost">${reqChips(m, stCur, c.L, l)}</div>`;
  const chips = MODULES.map((Q) => { const ql = modLv(m, Q.id); return `<span class="modchip${Q.id === stCur ? ' on' : ''}" data-m="${Q.id}">${Q.nm}<small> ${ql}</small></span>`; }).join('');
  stEl.innerHTML = `<h1 class="px">УЛУЧШЕНИЯ</h1><div class="mods">${chips}</div><h2 class="px">${M.nm}</h2>
    <div class="small">ур. ${l}/${M.lv.length} · ${kr(m.money)}</div>${rows}${cost}
    <button class="btn" id="stUp"${c.ok ? '' : ' disabled'}>${l ? 'Улучшить' : 'Построить'}</button>
    <button class="btn" id="stBack">Назад</button>`;
  for (const c of stEl.querySelectorAll('.modchip')) c.onclick = () => { ui.tick(); stCur = c.dataset.m; renderStation(); };
  $('stUp').onclick = () => {
    const mm = loadRaid(), r = doUpgrade(mm, stCur);
    if (!r.ok) { ui.deny(); renderStation(); return; }
    saveRaid(mm); ui.buy(); ui.rank(); if (stCur === 'gen') music.play('menu');   // дали ток — заиграло радио
    // депо пересобирается: на станции появляются новые вещи и свет
    enterHideout({ pos: W.player.pos.clone(), yaw: W.player.yaw }); setMode('hubui'); hubLine(); renderStation();
  };
  $('stBack').onclick = () => { ui.click(); backToHub(false); };
}
// ---------- торговля у жильцов: Фитиль (Оружейная), Док (медикаменты), станция имплантов. Покупки — на склад
const trEl = document.createElement('div'); trEl.className = 'scr side'; trEl.id = 'tradeScr'; document.body.appendChild(trEl);
let trCur = null, trNote = '', trPick = null, trOffer = null;
// стволы на закупку по уровню Оружейной
const GUN_TIERS = [['smg', 'shotgun', 'dbl', 'carbine'], ['ricochet', 'xbow', 'eshotgun', 'flamer'], ['lmg', 'sniper', 'railgun', 'rocket', 'chicken']];
const PRICE = { defect: 250, affix: 450, pick: 900 };
function openTrade(kind) { trCur = kind; trNote = ''; trPick = null; trOffer = null; trBark = null; stBark(kind, 'hi'); setMode('hubui'); input.unlock(); openStash('shop', 'hub', kind === 'junk', kind, kind); }
// реплики жильцов-торговцев (story.json, вкладка «Торговцы» редактора сюжета): строка под заголовком окна, жилец шевелит губами
let trBark = null;
const whoAt = (st) => (HUB_NPC.find((x) => x[1] === st) || [])[0];
function stBark(st, kind) {
  const key = whoAt(st); if (!key) return null;
  const t = bark(loadRaid(), key, kind); if (!t) return null;
  trBark = { key, text: t }; residentGreet(st, Math.max(1.2, t.length * 0.045), kind === 'broke' ? 'neutral' : 'joy');
  return trBark;
}
const barkLine = (b) => (b ? `<div class="small bark" style="margin:4px 0 6px;color:#e8e2d4"><b style="color:${charOf(b.key).col}">${charOf(b.key).nm}:</b> ${b.text}</div>` : '');
// ушла от прилавка — прощание подписью поверх депо
function trBye(st) { const key = whoAt(st), t = key && bark(loadRaid(), key, 'bye'); if (t) { caption(key, t, 3.5); residentGreet(st, Math.max(1.2, t.length * 0.045)); } }
// все стволы Санко: в слотах и на складе
function myGuns(m) { const out = []; for (const k of ['primary', 'secondary', 'electro']) if (m.equip[k]) out.push({ it: m.equip[k], where: k === 'electro' ? 'электро' : k === 'primary' ? 'основной' : 'запасной' }); for (const it of m.stash.items) if (isGun(it)) out.push({ it, where: 'склад' }); return out; }
const gunObj = (it) => ({ id: it.gun, affixes: (it.mods ||= { affixes: [], defects: [] }).affixes ||= [], defects: it.mods.defects ||= [] });
// ---------- прилавок торговца — правая колонка экрана склада (рядом снаряжение, рюкзак и склад, всё перетаскивается).
// Работает с тем же SM, что и сетки: покупка сразу видна на складе. Оружейная: верстак — ствол кладут в ячейку, услуги — для него
const TR_TITLE = { armory: 'ОРУЖЕЙНАЯ', repair: 'ДОК', fab: 'ФАБРИКАТОР', lab: 'ИМПЛАНТЫ', junk: 'СКУПКА', stash: 'СКЛАД', locker: 'СНАРЯЖЕНИЕ' };
const benchEl = document.createElement('div'); benchEl.className = 'slotgun'; benchEl.id = 'sl_bench';
function renderTrade() { if (stashTrade && SM) renderTrader(); }
function renderTrader() {
  const B = $('stashBody'); B.innerHTML = ''; if (!SM || !stashTrade) return;
  hubState(SM); const k = stashTrade, lv = modLv(SM, k), Mo = MOD[k];
  const add = (el) => { B.appendChild(el); return el; };
  const div = (cls, html) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };
  if (trBark) add(div('small bark', `<b style="color:${charOf(trBark.key).col}">${charOf(trBark.key).nm}:</b> ${trBark.text}`));
  const done = (msg) => { stBark(k, 'buy'); saveStash(); stashInv.render(); renderTrader(); ui.buy(); note(msg, '#5ad06a'); };
  const fail = (r) => { ui.deny(); note(r === 'full' ? 'Склад забит' : r === 'items' ? 'Не хватает мелочи' : 'Не хватает кредитов', '#ff9a6a'); if (r === 'money' && stBark(k, 'broke')) renderTrader(); };
  const buyRow = (icon, html, price, can, fn) => add(shopRow(icon, html, price, can, () => { fn(); }));
  if (k === 'armory') {
    // верстак сверху: ствол кладут туда (перетащить или ПКМ), услуги — сразу под ним
    if (lv >= 2) {
      add(head('ВЕРСТАК'));
      add(benchEl);
      const it = SM.bench;
      if (it && isGun(it)) {
        const g = gunObj(it), d = GUNS[it.gun], mods = [...g.affixes.map((a) => AFFIXES[a]?.nm), ...g.defects.map((x) => DEFECTS[x]?.nm)].filter(Boolean).join(', ');
        add(div('small', `<b>${d.nm}</b>${mods ? ' · ' + mods : ''}`));
        if (g.defects.length) buyRow(null, `<b>Снять дефект</b><small>${DEFECTS[g.defects[0]]?.nm || ''}</small>`, kr(PRICE.defect), SM.money >= PRICE.defect, () => { if (SM.money < PRICE.defect) return fail('money'); const x = g.defects.shift(); SM.money -= PRICE.defect; done(`Убран дефект: ${DEFECTS[x]?.nm}`); });
        const can = Object.keys(AFFIXES).some((a) => canAffix(g, a));
        if (can) buyRow(null, '<b>Случайный аффикс</b>', kr(PRICE.affix), SM.money >= PRICE.affix, () => { if (SM.money < PRICE.affix) return fail('money'); const a = rollAffix(g); if (!a) return fail('money'); g.affixes.push(a); SM.money -= PRICE.affix; done(`Аффикс «${AFFIXES[a].nm}»: ${AFFIXES[a].ds}`); ui.rank(); });
        if (lv >= 3 && can) {
          if (trPick) for (const a of Object.keys(AFFIXES).filter((q) => canAffix(g, q))) buyRow(null, `<b>· ${AFFIXES[a].nm}</b><small>${AFFIXES[a].ds}</small>`, kr(PRICE.pick), SM.money >= PRICE.pick, () => { if (SM.money < PRICE.pick || !canAffix(g, a)) return fail('money'); g.affixes.push(a); SM.money -= PRICE.pick; trPick = null; done(`Аффикс «${AFFIXES[a].nm}»`); ui.rank(); });
          else buyRow(null, '<b>Аффикс на выбор…</b>', '›', true, () => { trPick = true; renderTrader(); });
        }
      }
    }
    add(head('СТВОЛЫ'));
    for (let t = 0; t < Math.min(3, lv); t++) for (const id of GUN_TIERS[t]) {
      if (!SHOP_GUNS[id] || !GUNS[id]) continue; const g = gunInfo(id), p = SHOP_GUNS[id];
      buyRow(iconURL({ id: 'gun', gun: id }), `<b style="color:${g.col}">${g.nm}</b><small>${g.rar} · ${g.ds}</small>`, kr(p), SM.money >= p, () => { const r = buyGun(SM, id); if (r === 'money' || r === 'full') return fail(r); done(`Куплено: ${g.nm}`); });
    }
  } else if (k === 'repair') {
    add(head('МЕДИКАМЕНТЫ'));
    for (const s of SHOP_ITEMS.filter((q) => ITEMS[q.id]?.cat === 'med')) { const d = ITEMS[s.id]; buyRow(iconURL({ id: s.id }), `<b>${d.nm}</b><small>${d.use ? `${d.use.nm}${d.use.hp ? ' · +' + d.use.hp + ' HP' : ''}${d.use.regen ? ' · регенерация' : ''}` : ''}</small>`, kr(s.price), SM.money >= s.price, () => { const r = buyItem(SM, s.id); if (r === 'money' || r === 'full') return fail(r); done(`Куплено: ${d.nm}`); }); }
  } else if (k === 'fab') {
    add(head('РЕЦЕПТЫ'));
    for (const r of FAB.filter((q) => q.lv <= lv)) {
      const d = ITEMS[r.id], ok = canCraft(SM, r);
      // что нести — иконками вещей со склада: есть/надо
      const need = Object.entries(r.need).map(([id, n]) => { const h = countItem(SM, id); return `<span class="rq ${h >= n ? 'ok' : 'no'}"><img src="${iconURL({ id })}">${ITEMS[id]?.nm || id} ${h}/${n}</span>`; }).join('');
      buyRow(iconURL({ id: r.id }), `<b>${d.nm}</b><small class="rqs">${need}</small>`, ok ? 'собрать' : '', ok, () => { const x = craft(SM, r); if (typeof x === 'string') return fail(x); done(`Латка собрала: ${d.nm}`); });
    }
  } else if (k === 'lab') {
    add(head('ИМПЛАНТЫ'));
    buyRow(iconURL({ id: 'imp', im: { tier: 'rare' } }), '<b>Случайный имплант</b>', kr(300), SM.money >= 300, () => { const r = buyImplant(SM); if (r === 'money' || r === 'full') return fail(r); done(`Имплант: ${implantText(r.im)}`); });
    if (lv >= 2) {
      const best = lv >= 3, price = best ? 1200 : 600;
      if (!trOffer) trOffer = Array.from({ length: 5 }, () => { const ids = Object.keys(IMPLANTS), stat = ids[Math.floor(Math.random() * ids.length)]; const T = best ? (Math.random() < 0.6 ? TIERS[1] : TIERS[2]) : TIERS[Math.random() < 0.6 ? 0 : Math.random() < 0.75 ? 1 : 2]; const im = { stat, tier: T.t, val: IMPLANTS[stat].base * T.k * (0.9 + Math.random() * 0.2) }; if (IMPLANTS[stat].int) im.val = Math.max(1, Math.round(T.k)); return im; });
      add(head('НА ВЫБОР'));
      trOffer.forEach((im, i) => { if (!im) return; const T = TIERS.find((x) => x.t === im.tier); buyRow(iconURL({ id: 'imp', im }), `<b style="color:${T.col}">${implantText(im)}</b><small>${T.nm}</small>`, kr(price), SM.money >= price, () => { if (SM.money < price) return fail('money'); const it = { uid: newUid(), id: 'imp', im, x: 0, y: 0, r: 0 }; if (!autoPlace(SM.stash, it)) return fail('full'); SM.money -= price; trOffer[i] = null; done(`Имплант: ${implantText(im)}`); }); });
    }
  }
}

// экран навигации из Убежища: назад в депо — Esc (на экране только кнопка «В РЕЙД» — решение автора)
addEventListener('keydown', (e) => { if (e.code === 'Escape' && $('routeScr').classList.contains('on') && W.run && W.run.hub && !diving) { ui.click(); backToHub(false); } });
// пауза: настройки и управление — отсюда (главного меню больше нет)
{
  const box = $('pauseScr').querySelector('.box'), q = $('bQuit');
  const mk = (id, t, fn) => { const b = document.createElement('button'); b.className = 'btn'; b.id = id; b.textContent = t; b.onclick = fn; box.insertBefore(b, q); };
  mk('bPSet', 'Настройки', () => { ui.click(); bindSettings(); setBack = 'pauseScr'; scr('settingsScr'); });
  mk('bPKeys', 'Управление', () => { ui.click(); setBack = 'pauseScr'; scr('keysScr'); });
  mk('bPFs', isFS() ? 'В окне' : 'Во весь экран', () => { ui.click(); setFS(!isFS()); });
}
var setBack = 'menu';

// ---------- пауза
$('bResume').onclick = () => resume();
$('bQuit').onclick = () => { if (W.run && W.run.hub) { location.reload(); return; } scr(null); W.player && W.player.die(); setMode('play'); };
function pause() { if (W.mode !== 'play') return; setMode('pause'); $('sens').value = SET.sens; $('vol').value = SET.vol; $('bQuit').textContent = W.run && W.run.hub ? 'На заставку' : 'Сдаться'; scr('pauseScr'); input.unlock(); }
function resume() { scr(null); setMode('play'); input.lock($('gl')); audio.resume(); }
input.onLock = (locked) => { if (!locked && W.mode === 'play') pause(); };
$('gl').addEventListener('click', () => { if (W.mode === 'play' && !input.locked) input.lock($('gl')); });
$('hud').addEventListener('click', () => { if (W.mode === 'play' && !input.locked) input.lock($('gl')); });
addEventListener('keydown', (e) => { if (e.code === 'Escape' && W.mode === 'pause') resume(); else if (e.code === 'Escape' && W.mode === 'hubui' && (stEl.classList.contains('on') || trEl.classList.contains('on'))) { if (trEl.classList.contains('on')) trBye(trCur); backToHub(trEl.classList.contains('on')); } });

// отладка: профиль кадра (W.prof = {} в консоли или F9) — средние по частям и 20 худших кадров с разбивкой
function profFrame(upd, rend) {
  const P = W.prof; P.n = (P.n || 0) + 1; P.sum ||= {}; P.spikes ||= [];
  const f = { ...(P.cur || {}), update: upd, render: rend, total: upd + rend, enemies: W.enemies ? W.enemies.length : 0, fx: W.fx && W.fx.count ? W.fx.count() : undefined };
  for (const [k, v] of Object.entries(f)) if (typeof v === 'number') P.sum[k] = (P.sum[k] || 0) + v;
  if (f.total > 25) { P.spikes.push({ at: +(W.time || 0).toFixed(1), ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(1) : v])) }); P.spikes.sort((a, b) => b.total - a.total); P.spikes.length = Math.min(P.spikes.length, 20); }
}
let last = performance.now();
function loop(t) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  if (W.mode === 'play' && input.pressed('pause')) pause();
  const t0 = W.prof ? performance.now() : 0;
  try { update(dt); } catch (e) { console.error(e); }
  const t1 = W.prof ? performance.now() : 0;
  $('clickhint').style.display = W.mode === 'play' && input.needsClick() ? 'block' : 'none';
  if (W.room || W.cut) render(); else { W.renderer.setRenderTarget(null); W.renderer.setClearColor(0x050506); W.renderer.clear(); }
  if (W.prof) profFrame(t1 - t0, performance.now() - t1);
  input.endFrame();
  requestAnimationFrame(loop);
}
window.W = W; // для отладки
boot();
