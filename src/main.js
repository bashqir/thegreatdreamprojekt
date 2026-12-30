// Точка входа: загрузка, Убежище (главное меню: депо метро со станциями), маршрут, склад, настройки, игровой цикл.
import { W } from './state.js';
import { initPhysics } from './physics.js';
import { loadAll } from './assets.js';
import { audio } from './audio.js';
import { input } from './input.js';
import { hud } from './hud.js';
import { PS1 } from './ps1.js';
import { ZONES } from './zones.js';
import { STATIONS, STATION, SHORT, navState, stationState } from './nav.js';
import { navigationMap } from './navmap.js';
import { loadTemplates } from './tpl.js';
import { initScene, newRun, update, render, setMode, enterHideout, hubTrainArrive } from './game.js';
import { MOD, MODULES, modLv, canUpgrade, doUpgrade, countItem, hubState, hasRes, RESIDENTS, RES_WHERE, HUB_NPC, RECIPES, RECIPE_TIERS, CRAFT_N, matchRecipe, findIngredients, wickOffer, buyMod, modPrice } from './hideout.js';
import { residentGreet } from './shop.js';
import { allyOrder } from './companions.js';
import { initStory, startIntro, storyHubCheck, storyRaidEnd, questLines, debtLeft, payDebt, docHint, runDialogue, testDialogue, caption, testCut, cutOf } from './story.js';
import { loadStory, dlgOf, bark, charOf } from './storydata.js';
import './devmenu.js';
import './questbook.js';   // книга заданий (J)
import './tutorial.js';    // Пролог и подсказки КПК
import './nowplaying.js';  // плашка «сейчас играет» у мини-карты
import { PROJ, GUN_RARITY, RARITY, AFFIXES, DEFECTS } from './weapons.js';
import {
  loadRaid, saveRaid, RANKS, CUR, GUNS, SHOP_GUNS, TIERS, SHOP_ITEMS, UPGRADES, implantSlots, implantText,
  buyGun, buyImplant, buyItem, buyUpgrade, sellAll, junkValue, BAG, IMPLANTS,
} from './raid.js';
import { gearPanels, gearSlot, Inv } from './invui.js';
import { openInv } from './raidinv.js';
import { inspectPanel } from './inspect.js';
import { setHints, HINT } from './hints.js';
// подсказки управления по экранам (hints.js); склад и прилавки ставят свои в buildStash
const SCR_HINTS = { routeScr: [HINT.back, HINT.pick], pauseScr: [HINT.resume], stationScr: [HINT.back], cardScr: [HINT.pick] };
import { stackCount, consumeOne, ITEMS, iconURL, setIcon, itemPrice, isGun, isImp, isMod, MOD_RR, itemName, gridValue, newUid, autoPlace, removeItem, KR, kr } from './loot.js';
import { settingsPanel } from './settings.js';
import { initTitle } from './title.js';
import { BUILD } from './build.js';
import { MenuGlobe } from './menu3d.js';
import { music } from './music.js';
import { initPix, installCSS, onScaleChange, PIX, setUiScale, setCell, cellURL, kitPanel, fitCells } from './pixui.js';

const $ = (id) => document.getElementById(id);
const scr = (id) => { for (const s of document.querySelectorAll('.scr')) s.classList.toggle('on', s.id === id); if (id) hud.prompt(null); document.body.classList.toggle('scron', !!id); hideModBtn(); setHints(SCR_HINTS[id] || null); };   // открыт экран — подсказка «[E] …» и строка депо не просвечивают
const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
let route = null;
let ready = false;

// ---------- звуки интерфейса: сэмплы, не синтез
const ui = {
  hover() { if (audio.ready) audio.cue('hover', 'btn0', { vol: 0.25, rev: 0, jit: 0.04 }); },
  click() { if (audio.ready) audio.cue('click', 'btn1', { vol: 0.5, rev: 0.05, jit: 0.03 }); },
  buy() { if (audio.ready) audio.play('buy', { vol: 0.6, rev: 0.1 }); },
  deny() { if (audio.ready) audio.play('empty', { vol: 0.5, rev: 0 }); },
  equip() { if (audio.ready) audio.cue('equip', ['swap0', 'swap1'], { vol: 0.55, rev: 0.05 }); },
  tick() { if (audio.ready) audio.cue('tick', 'btn0', { vol: 0.3, rev: 0, jit: 0 }); },
  rank() { if (audio.ready) { audio.play('jewel', { vol: 0.7, rev: 0.4, rate: 0.85 }); audio.play('explode', { vol: 0.18, rev: 0.6, rate: 0.6 }); } },
  whoosh() { if (audio.ready) { audio.play('dodge', { vol: 0.8, rev: 0.7, rate: 0.55, jit: 0 }); audio.play('slide', { vol: 0.5, rev: 0.8, rate: 0.5, delay: 0.9, jit: 0 }); } },
};

// ---------- настройки
const SETTINGS_DEFAULTS = { sens: 0.0022, inv: false, vol: 0.9, mus: 1, res: 480, fog: 1, hum: 1, fs: true, noflash: false };
const SET = {...SETTINGS_DEFAULTS};
try { Object.assign(SET, JSON.parse(localStorage.getItem('hood_set') || '{}')); } catch (e) { }
SET.res = 480;   // единственное разрешение рендера: ниже картинка режется
function saveSet() { try { localStorage.setItem('hood_set', JSON.stringify(SET)); } catch (e) { } }
// ---------- полный экран (решение автора 2026-11-26): сам при старте игры (настройка «Во весь экран», по умолчанию да),
// кнопка в паузе, F10 или Alt+Enter. В полном экране Esc закреплён за игрой (Keyboard Lock в Chrome): выйти — зажать Esc,
// кнопкой в паузе или Alt+Enter. На itch.io работает так же (окно игры там разрешает полный экран)
const isFS = () => !!document.fullscreenElement;
function setFS(on) {
  try {
    if (on && !isFS()) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => { try { navigator.keyboard?.lock?.(['Escape'])?.catch(() => { }); } catch (e) { } }).catch(() => { });
    else if (!on && isFS()) document.exitFullscreen().catch(() => { });
  } catch (e) { }
}
addEventListener('keydown', (e) => { if (!e.repeat && (e.code === 'F10' || e.code === 'Enter' && e.altKey)) { e.preventDefault(); setFS(!isFS()); } });   // F10 (автор) или Alt+Enter
document.addEventListener('fullscreenchange', () => { const b = document.getElementById('bPFs'); if (b) b.textContent = isFS() ? 'В окне' : 'Во весь экран'; });
// Tab закрывает меню так же, как Esc (решение автора 2026-11-26): пауза, экраны депо, прокачка, навигация, F9, книга заданий,
// лавка и терминал в рейде. Инвентарь Tab закрывает сам (raidinv.js). В диалогах, катсценах, выборе находки и после гибели — нет
const TAB_CLOSES = new Set(['pause', 'hubui', 'dev', 'book', 'shop', 'term', 'evac']);
addEventListener('keydown', (e) => {
  if ($('settingsScr').classList.contains('on') || e.code !== 'Tab' || e.repeat || !TAB_CLOSES.has(W.mode)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true, cancelable: true }));
  for (const k of ['Tab', 'Escape']) { input.hit.delete(k); input.down.delete(k); }
}, true);
function applySet() {
  input.sens = SET.sens; input.invertY = !!SET.inv;
  W._vol = SET.vol; W.fogK = SET.fog;
  W.noFlash = !!SET.noflash;   // режим без мерцания и вспышек (автор 2026-12-03, для светочувствительных игроков)
  if (audio.master) audio.master.gain.value = SET.vol;
  if (audio.music) audio.music.gain.value = 0.7 * SET.mus;
  music.syncSend();   // эхо радио в комнате — вровень с громкостью музыки
  if (audio.setHum) audio.setHum(SET.hum ?? 1);
  if (PS1.height !== SET.res) { PS1.height = SET.res; if (W.refit) W.refit(); }
}
let setBack = 'menu';
const bindSettings = settingsPanel(SET, SETTINGS_DEFAULTS, id => {
  applySet(); saveSet();
  if (id === 'fs') setFS(SET.fs);
}, () => ui.click(), () => scr(setBack));
function openSettings(from,tab='video') {
  setBack=from;
  ui.click(); scr('settingsScr'); bindSettings(tab);
}

// ---------- планета и меню
$('load').style.display = 'none';
let globe = null;
const TICKER = ['ОЧАГИ ПОСТ-АНДРОГЕННЫХ БЕДСТВИЙ: 37% СЕКТОРОВ', 'СВЯЗЬ С ОРБИТОЙ НЕСТАБИЛЬНА', 'СЕРВИСНЫЕ АНДРОИДЫ НЕ ОТВЕЧАЮТ НА КОМАНДЫ ОТЗЫВА', 'ЛЕС: ВИДЕЛИ ЛЕШЕГО У ЛЮКА БУНКЕРА', 'МЕТРО: ПОЕЗДА ХОДЯТ БЕЗ МАШИНИСТОВ', 'ПОРТ: ТУМАН НЕ РАССЕИВАЕТСЯ 41 ДЕНЬ', 'ТЦ «ГАЛАКТИКА»: МАНЕКЕНЫ МЕНЯЮТ ПОЗЫ', 'КТО-ТО В ПЛАЩЕ ИДЁТ С ЗАПАДА', 'СКУПЩИК НА СКЛАДЕ ПЛАТИТ КРЕДИТАМИ ЗА ЛЮБОЙ ХЛАМ'];
function ensureGlobe(intro) {
  if (!globe) { globe = new MenuGlobe($('menucv'), $('glabels')); window.globe = globe; }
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
W.hooks.storyStartTutorial = (panorama=false) => { hideMenu(); scr(null); $('ticker').style.display = 'none'; $('hud').classList.remove('hubmode'); hud.show(true); newRun(['town'], { tutorial: true, panorama }); hud.buffs(); setMode('play'); applySet(); input.lock($('gl')); };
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
    routeMap = navigationMap(W.renderer, $('navPin'), $('navSide'));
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
let station = null, routeMap;
function showRoute() {
  hideMenu();
  scr('routeScr');
  const m = loadRaid(), n = navState(m), ok = (id) => STATION[id] && stationState(m, STATION[id]).ok;
  if (!ok(station)) station = ok(n.last) ? n.last : (STATIONS.find(s => ok(s.id)) || STATIONS[0]).id;
  const list = $('routeView'), go = $('bGo');
  routeMap.access(new Set(STATIONS.filter(s => ok(s.id)).map(s => s.zone)));
  const places = [...STATIONS, ...Object.keys(SHORT).filter(z => !STATIONS.some(s => s.zone === z)).map(zone => ({zone}))];
  list.replaceChildren();
  function select(s, row, enabled, instant) {
    list.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
    row.setAttribute('aria-pressed','true');
    route = enabled ? [s.zone] : null;
    if (enabled) station = s.id;
    go.disabled = !enabled;
    $('navPin').classList.toggle('locked', !enabled);
    $('navLabel').textContent = enabled ? s.nm : SHORT[s.zone];
    routeMap.focus(s.zone, instant);
  }
  for (const [i,s] of places.entries()) {
    const row = document.createElement('button'), enabled = !!ok(s.id);
    row.className = 'navPlace' + (enabled ? '' : ' locked');
    row.dataset.zone = s.zone;
    row.setAttribute('aria-pressed','false');
    row.innerHTML = `<span>${String(i+1).padStart(2,'0')}</span><b>${SHORT[s.zone]}</b><small>${s.id ? (enabled ? s.nm : '???') : ''}</small><i></i>`;
    if (!enabled) row.setAttribute('aria-label', SHORT[s.zone] + ', высадка закрыта');
    row.onclick = () => {
      if (row.getAttribute('aria-pressed') === 'true') return;
      ui.tick(); select(s, row, enabled, false);
    };
    if (enabled) row.ondblclick = () => go.click();
    list.append(row);
    if (s.id === station) select(s, row, enabled, true);
  }
  list.querySelector('[aria-pressed="true"]')?.scrollIntoView({block:'nearest'});
}
let diving = false;
$('bStart').onclick = () => { audio.init(); audio.resume(); ui.click(); showRoute(); };
$('bGo').onclick = () => {
  if (diving || !route || !stationState(loadRaid(), STATION[station]).ok) return; diving = true;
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
$('bKeys').onclick = () => openSettings('menu','keys');
$('bSettings').onclick = () => openSettings('menu');
$('bStash').onclick = () => { ui.click(); openStash('shop', 'menu'); };
{ const b = document.createElement('button'); b.className = 'btn'; b.id = 'bStashUpg'; b.textContent = 'Улучшения'; $('bStashBack').after(b);
  b.onclick = () => { ui.click(); if (stashInv) { stashInv.destroy(); stashInv = null; } openUpgrades(MOD.locker && stCur === 'locker' ? 'locker' : 'stash'); }; }
$('bStashBack').onclick = () => { ui.click(); popShow(false); if (SM && SM.bench && autoPlace(SM.stash, SM.bench)) { SM.bench = null; saveRaid(SM); } if (SM) craftReturn(); if (stashInv) { stashInv.destroy(); stashInv = null; } if (stashBack === 'hub') { const t = stashTrade; stashTrade = null; if (t) trBye(t); else if (stashSell) trBye('junk'); backToHub(true); return; } if (stashBack === 'route') showRoute(); else { scr(stashBack === 'result' ? 'resultScr' : 'menu'); menuLine(); } };
$('bResStash').onclick = () => { ui.click(); openStash('shop', 'result'); };
$('bAgain').onclick = () => { ui.click(); showRoute(); };
$('bMenu').textContent = 'В Убежище';
$('bMenu').onclick = () => { ui.click(); enterHub({ revive: !lastWin }); };
document.addEventListener('mouseover', (e) => { const b = e.target.closest && e.target.closest('.btn,.tab,.item,.trtile,.ktab'); if (b && b !== document._hov) { document._hov = b; ui.hover(); } });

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
// панель осмотра: у склада — всплывающая у курсора (popmode), у Скупки и торговцев — колонка/центр
const stashInsp = inspectPanel($('inspCol'));
// склад: окно с вращающейся вещью всплывает у курсора, снизу — описание (без кнопок). Сама колонка справа убрана,
// поэтому сетки инвентаря и склада шире (решение автора 2026-12-13)
const stashPop = $('stashPop'); let popX = 0, popY = 0;
function popPlace() {
  if (!stashPop.classList.contains('on')) return;
  const w = stashPop.offsetWidth, h = stashPop.offsetHeight;
  let x = popX + 18, y = popY + 14;
  if (x + w > innerWidth - 8) x = Math.max(8, popX - w - 18);
  const edge = gunRack.offsetHeight ? gunRack.getBoundingClientRect().top : innerHeight;
  if (y + h > edge - 8) y = Math.max(8, edge - h - 8);
  stashPop.style.left = Math.round(x) + 'px'; stashPop.style.top = Math.round(y) + 'px';
}
function popShow(on) { stashPop.classList.toggle('on', !!on); if (on) popPlace(); }
// окно-поп-ап вместо колонки: чистый склад и Скупка. У торговцев и на экране осмотра — прежняя колонка/центр
function popScreen() { return !stashTrade || stashTrade === 'junk'; }
$('stashScr').addEventListener('pointermove', (e) => {
  popX = e.clientX; popY = e.clientY;
  if (stashInv && stashInv.drag) popShow(false); else popPlace();
});
$('stashScr').addEventListener('pointerleave', () => popShow(false));
$('stashScr').addEventListener('pointerover', (e) => {   // ушла с вещи на пустую клетку — окно скрыть
  popX = e.clientX; popY = e.clientY;
  if (!stashPop.classList.contains('on') || !popScreen()) return;
  if (!e.target.closest('.iitem')) popShow(false);
});
function buildStash() {
  if (stashInv) { stashInv.destroy(); stashInv = null; }
  { const sc = $('stashScr').querySelector('.shopcol'), body = $('stashBody'), tm = isTmode(), pop = popScreen(); layoutTrade(tm); trSel = null;
    $('stashScr').classList.toggle('popmode', pop); popShow(false);
    $('stashScr').classList.toggle('cleanstash', !stashTrade);   // чистый склад: левой колонки нет, заголовок/деньги/«Назад» — строкой сверху (ui.css)
    $('stashGear').style.display = stashTrade ? '' : 'none';   // на чистом складе колонку «снаряжение/импланты» убрали (автор 2026-12-13): импланты — во вкладке Tab
    if (tm) { /* окно осмотра — в центре, крупно (layoutTrade) */ } else if (pop) { $('stashPop').appendChild(stashInsp.el); stashInsp.el.classList.remove('compact'); } else { sc.insertBefore(stashInsp.el, body); stashInsp.el.classList.add('compact'); }
    $('inspCol').style.display = pop ? 'none' : ''; stashInsp.show(null); }
  SM = loadRaid();
  if (stashTrade !== 'fab' && SM.craft && SM.craft.some(Boolean)) craftReturn();   // забытое в сетке Латки — обратно на склад
  const E = SM.equip;
  // у торговца справа видна одна сетка (склад или инвентарь вкладкой): клетки считаем по ней
  const cell = isTmode() ? Math.max(26, Math.min(44, Math.floor((innerWidth * 0.3 - 40) / Math.max(10, SM.stash.w))))
    : Math.max(26, Math.min(44, Math.floor((innerWidth - 120 - Math.min(330, innerWidth * 0.24) - 4 * 26) / (5 + Math.max(5, E.backpack.w) + 10))));
  setCell(Math.max(PIX.S * 13, Math.floor(cell / PIX.S) * PIX.S));
  // The first three hotkeys are shortcuts too. They cannot store a weapon.
  const keyCell=k=>({kind:'slot',el:$('sl_'+k),get:()=>null,accept:()=>false});
  const panels = {
    ...gearPanels(E,'sl_'),
    primary:keyCell('primary'), secondary:keyCell('secondary'), electro:keyCell('electro'),
    pockets: { kind: 'grid', el: $('g_pockets'), G: E.pockets, accept: (it) => !isGun(it) },
    backpack: { kind: 'grid', el: $('g_backpack'), G: E.backpack },
    secure: { kind: 'grid', el: $('g_secure'), G: E.secure, accept: (it) => !isGun(it) },
    stash: { kind: 'grid', el: $('g_stash'), G: SM.stash },
  };
  if (stashSell) panels.sell = { kind: 'sell', el: $('sellZone'), html: 'ПРОДАТЬ' };
  if (stashTrade === 'armory' && modLv(SM, 'armory') >= 2) panels.bench = { kind: 'slot', el: benchEl, get: () => SM.bench || null, set: (it) => { SM.bench = it; }, accept: (it) => isGun(it), label: 'ствол' };
  // у Латки: сетка крафта 3×3 (c0…c8) и ячейка результата (cres): забрал результат — вещи из сетки ушли в дело (craftDone)
  if (stashTrade === 'fab') {
    SM.craft = Array.from({ length: CRAFT_N }, (_, i) => (SM.craft && SM.craft[i]) || null); CR = { sig: null, m: null, taken: false };
    for (const id of ['pistol','epistol']) {
      const gun = {uid:newUid(),id:'gun',gun:id,personal:true,mods:SM.personalMods?.[id] || {affixes:[],defects:[]},r:0};
      panels['personal_'+id] = {kind:'slot', el:personalSlots[id],
        get:()=>SM.craft.some(it=>it?.personal && it.gun===id) ? null : gun,
        set:it=>{ if (it) { gun.mods=it.mods; (SM.personalMods ??= {})[id]=it.mods; } },
        accept:it=>!!it.personal && it.gun===id, label:''};
    }
    for (let i = 0; i < CRAFT_N; i++) panels['c' + i] = { kind: 'slot', el: craftEls[i], get: () => SM.craft[i] || null, set: (it) => { SM.craft[i] = it; }, accept: () => true, label: '' };
    panels.cres = { kind: 'slot', el: craftResEl, get: craftPreview, set: (it) => { CR.taken = !it; }, accept: () => false, label: '' };
  }
  const ie = $('sl_imps'); ie.innerHTML = '';
  if (stashTrade) for (let i = 0; i < implantSlots(SM); i++) {   // слоты имплантов есть только у торговцев/Скупки: на чистом складе панели нет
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
      // у Латки ПКМ кладёт вещь в первую свободную ячейку сетки, из сетки и результата — обратно на склад
      if (stashTrade === 'fab') {
        if (it.personal && (key === 'cres' || isCraftKey(key))) return ['personal_'+it.gun];
        if (key === 'cres' || isCraftKey(key)) return isGun(it) ? ['stash', 'backpack'] : ['stash', 'backpack', 'pockets', 'secure'];
        const free = []; for (let i = 0; i < CRAFT_N; i++) if (!SM.craft[i]) free.push('c' + i);
        if (free.length) return free;
      }
      if (key === 'stash' && gearSlot(it)) return [gearSlot(it),'backpack'];
      if (key === 'stash' && isTmode() && !isGun(it)) return ['pockets', 'backpack', 'secure'];
      if (key === 'stash') { if (isGun(it)) return ['backpack']; if (isImp(it)) { const ik = Object.keys(panels).filter((k) => k.startsWith('imp')); return ik.length ? ik.sort((a, b) => (panels[a].get() ? 1 : 0) - (panels[b].get() ? 1 : 0)) : ['pockets', 'backpack', 'secure']; } return ['pockets', 'backpack', 'secure']; }
      return ['stash'];
    },
    info: (it) => (isGun(it) ? `<div>${gunInfo(it.gun).ds}</div>` : ''),
    inspect: (it, x) => { stashInsp.show(it, x); if (isTmode()) { trBuy.classList.add('off'); fitShow(); } else if (popScreen()) popShow(!!it); },
    onChange: () => { if (stashTrade === 'fab' && CR.taken) craftDone(); saveStash(); if (stashTrade) { trPick = null; renderTrader(); } },
  });
  // нет рюкзака или подсумка (комната снаряги не построена) — их полей не показываем
  for (const [g, t] of [['g_backpack', 'bagTitle'], ['g_secure', null]]) { const el = $(g), w = g === 'g_backpack' ? E.backpack.w : E.secure.w; el.style.display = w ? '' : 'none'; (t ? $(t) : el.previousElementSibling).style.display = w ? '' : 'none'; }
  $('sellZone').style.display = stashSell ? '' : 'none'; $('bSellAll').style.display = stashSell ? '' : 'none';
  $('bStashUpg').style.display = 'none';   // прокачка — маленькой кнопкой снизу справа (modBtn)
  { const h = $('stashScr').querySelector('.eqcol h1'); if (h) h.textContent = TR_TITLE[stashTrade || stashMod] || 'СКЛАД'; }
  $('shopTitle').textContent = stashTrade ? (MOD[stashTrade]?.who || TR_TITLE[stashTrade] || '') : '';   // вкладка панели прилавка: кто торгует
  // правая колонка — только у торговца; у Скупки её нет: реплики Шустрилы и строка сообщений живут в левой колонке под «Назад»
  { const shop = $('stashScr').querySelector('.shopcol'); shop.style.display = stashTrade && stashTrade !== 'junk' ? '' : 'none';
    const noteEl = $('stashNote'), bodyEl = $('stashBody');
    if (stashTrade === 'junk') $('bStashBack').after(bodyEl, noteEl); else shop.querySelector('.tabs').after(bodyEl, noteEl); }
  stashHead(); renderShop(); note('');
  // подсказки: у Шустрилы — быстрая продажа, у торговцев — покупка кликом
  setHints(!isTmode() ? [HINT.back, HINT.drag, HINT.quick, HINT.rotate, ...(stashSell ? [HINT.sell] : stashTrade ? [HINT.buy] : [])]
    : stashTrade === 'fab' ? [HINT.back, HINT.pick, HINT.drag, HINT.quick, HINT.rotate] : [HINT.back, HINT.pick, [['m:l', '×2'], 'купить'], HINT.drag, HINT.quick]);
  // клетки — под экран по ширине и высоте (fitCells): сетки растягиваются, пока экран не встанет целиком
  fitStash();
  const current = stashInv;
  if (document.fonts.status !== 'loaded') document.fonts.ready.then(() => { if (current === stashInv) fitStash(); });
}
// Расчёт только для видимой вкладки.
function fitStash() {
  const sc = $('stashScr'); if (!sc.clientWidth || !stashInv || stashInv.drag) return;
  const was = stashInv.C, tm = isTmode();
  const grids = Object.values(stashInv.m.panels).filter((P) => P.kind === 'grid').map((P) => ({ el: P.el, w: P.G.w, h: P.G.h }));
  const bottom = rackU();
  sc.style.setProperty('--rackh', bottom * PIX.S + 'px');   // место под стойку стволов: прилавку и окну модели (ui.css)
  const wrap = sc.querySelector('.stashwrap');
  if (wrap.offsetWidth) {
    const frame = wrap.parentElement.getBoundingClientRect().bottom - wrap.getBoundingClientRect().bottom;
    wrap.style.maxHeight = Math.max(50, Math.floor(sc.clientHeight-bottom*PIX.S-wrap.getBoundingClientRect().top-frame-2))+'px';
  }
  const c = fitCells(sc, grids, {
    cols: tm ? [trSide] : [sc.querySelector('.eqcol'), $('invTitle').parentNode, $('stashTitle').parentNode],

    bottom, lo: 9,
  });
  if (c && c !== was) stashInv.render();
  if (tm) fitShow(); else popPlace();
}
// окно поменяло размер, пока экран открыт: клетки под новую ширину и высоту (иначе экран обрезается по краю)
addEventListener('resize', () => { if ($('stashScr').classList.contains('on')) fitStash(); });
// сетка Латки — во всю ширину центра: 3 клетки, стрелка и результат в полторы клетки; клетка кратна пикселю арта
function fitCraft() {
  const S = PIX.S, H = innerHeight - S * (rackU() - 40), w =trShow.clientWidth - S * 20 - S * 34, h = H * 0.4;   // стойка снизу забирает высоту
  const n = Math.max(14, Math.min(48, Math.floor(Math.min(w / 4.5, h / 3) / S)));
  craftBox.style.setProperty('--cc', n * S + 'px'); craftBox.style.setProperty('--f-ccell', `url(${cellURL(n)})`);
  // окно осмотра под сеткой — сколько остаётся по высоте (шапка, рамки, название с описанием, строка подсказок)
  trShow.style.setProperty('--fabv', Math.max(100, Math.floor(H * 0.98 - S * 220 - 3 * n * S)) + 'px');
}
// центр прилавка не налезает на стойку стволов: длинное название или описание — окно модели меньше, пока низ колонки над стойкой
function fitShow() {
  if (!isTmode() || !gunRack.isConnected || !trShow.isConnected) return;
  const S = PIX.S, v = stashTrade === 'fab' ? '--fabv' : '--trv', iv = trShow.querySelector('.insp .iv'); if (!iv) return;
  if (matchMedia('(max-width: 580px) and (orientation:portrait)').matches) {
    if (v === '--fabv') fitCraft();
    return;
  }
  if (v === '--trv') trShow.style.removeProperty('--trv'); else fitCraft();   // с исходного размера: у короткого названия окно снова крупное
  trShow.classList.remove('tight');
  const lim = gunRack.getBoundingClientRect().top - S * 4;
  const low = () => Math.max(0, ...[...trShow.children].map((c) => (c.offsetParent ? c.getBoundingClientRect().bottom : 0)));
  if (low() > lim) trShow.classList.add('tight');   // сначала название мельче, потом окно модели
  const excess = low() - lim;
  if (excess > 0) trShow.style.setProperty(v, Math.max(S * 28, iv.offsetHeight - Math.ceil(excess / S) * S) + 'px');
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
  for (const t of document.querySelectorAll('#stashScr .shopcol .tab')) t.style.display = 'none';
  if (stashTrade) { renderTrader(); return; }
  $('stashBody').innerHTML = '';
}

// ---------- итог рейда: ранг, очки, кредиты, потери
let lastWin = true, resultSerial = 0;
let recoveryFit;
addEventListener('resize',()=>recoveryFit?.());
function recoveryReport(res,visible){
  const m=loadRaid(), log=$('recoveryLog'), reboot=$('rebootSanko');
  const operator=hasRes(m,'doc') && modLv(m,'repair')>=1 ? 'DOC' : 'SHUSTRILA';
  const lines=[
    ['[RX.001] Backup power enabled.','boot'],
    ['[RX.002] reserve !wake(core) => OK'],
    ['[RX.003] SANKO ?pulse => WEAK'],
    [''],['RATTLE >> memory ?read(lastRaid)'],
    ['РЕЙД ПРОВАЛЕН','failure'],
    ...res.lines.map(([label,value,points])=>[
      [label,String(value),(points>0?'+':'')+fmt(points)],'rxStat'
    ]),
    [['Очки','',fmt(res.score)],'rxStat total'],
    ['Потеряно: '+(res.lostNames?.join(', ')||'ничего')],
    ...(res.kept?[['В подсумке: '+fmt(res.kept)+' КР']]:[]),
    [''],
    ['РАНГ '+res.rank.r+' / '+res.rank.nm,'total'],
    ['Бонус ранга: +'+fmt(res.rank.bonus)+' КР'],
    ['Начислено: +'+fmt(res.money)+' КР    Баланс: '+fmt(m.money)+' КР'],
    [''],['DEPOT !link(SANKO) => OK','boot']
  ];
  log.replaceChildren();log.scrollTop=0;
  reboot.disabled=true;
  reboot.classList.toggle('quiet',!!W.noFlash);
  reboot.textContent=operator+' >> SANKO !wake(body)';
  reboot.onclick=()=>{if(!visible())return;reboot.disabled=true;$('bMenu').click();};
  // Measure the final text before typing, including wrapped names of lost items.
  const rows=lines.map(([entry,style=''])=>{
    const row=document.createElement('div');row.className=style;
    for(const text of Array.isArray(entry)?entry:[entry]){
      const span=document.createElement('span');
      span.textContent=text||'\u00a0';row.append(span);
    }
    log.append(row);
    return row;
  });
  const fit=()=>{
    if(!visible())return;
    const stats=rows.filter(r=>r.classList.contains('rxStat'));
    const base=parseFloat(getComputedStyle(log).fontSize);
    const fixed=rows.reduce((sum,r)=>sum+(r.classList.contains('rxStat')?0:r.getBoundingClientRect().height),0);
    const line=Math.floor((log.clientHeight-fixed)/stats.length);
    const size=Math.max(base,Math.floor(Math.min(line/1.05,log.clientWidth/20)/2)*2);
    log.style.setProperty('--rx-size',size+'px');
    log.style.setProperty('--rx-line',Math.max(size,Math.min(line,size*1.35))+'px');
    log.scrollTop=log.scrollHeight;
  };
  fit();
  rows.forEach(row=>row.style.visibility='hidden');
  let index=0,offset=0,row;
  function print(){
    if(!visible())return;
    if(index===lines.length){
      fit();
      reboot.disabled=false;
      reboot.focus({preventScroll:true});
      return;
    }
    const [entry,style='']=lines[index];
    const fields=Array.isArray(entry)?entry:[entry];
    const text=fields.join('');
    if(!offset){
      row=rows[index];row.style.visibility='';
      if(text.startsWith('РАНГ '))ui.rank();
    }
    offset+=index===0?2:6;
    let remaining=offset;
    fields.forEach((value,i)=>{
      const part=row.children[i];
      part.textContent=value.slice(0,Math.max(0,remaining))||'\u00a0';
      part.classList.toggle('typing',remaining>0 && remaining<value.length);
      remaining-=value.length;
    });
    if(offset>=text.length){
      offset=0;index++;
    }
    log.scrollTop=Math.max(0,row.offsetTop+row.offsetHeight-log.clientHeight);
    setTimeout(print,offset?12:index===1?290:!text?150:30);
  }
  recoveryFit=fit;
  setTimeout(print,260);
}
W.hooks.raidResult = (res, win, run) => {
  recoveryFit=null;
  const serial = ++resultSerial;
  const visible = () => serial === resultSerial && $('resultScr').classList.contains('on');
  lastWin = win;
  try { storyRaidEnd(win, run); } catch (e) { console.warn('story', e); }
  music.play(win ? 'win' : 'result');
  $('resultScr').classList.toggle('dead',!win);
  hideMenu();
  $('ticker').style.display = 'none';
  if(!win){
    scr('resultScr');
    recoveryReport(res,visible);
    return;
  }
  const rk = $('resRank'); rk.textContent = res.rank.r; rk.style.color = res.rank.col;
  rk.style.animation = 'none'; rk.style.visibility = 'hidden';
  $('resTitle').textContent = 'ЭВАКУАЦИЯ';
  $('resName').textContent = `${res.rank.nm} · ${fmt(res.score)} очков`;
  $('resLines').innerHTML = res.lines.map((l, i) => `<tr style="animation-delay:${0.25 + i * 0.13}s"><td>${l[0]}</td><td>${l[1]}</td><td class="${l[2] < 0 ? 'neg' : ''}">${l[2] > 0 ? '+' : ''}${fmt(l[2])}</td></tr>`).join('')
    + `<tr style="animation-delay:${0.25 + res.lines.length * 0.13}s"><td>Бонус ранга ${res.rank.r}</td><td></td><td>+${fmt(res.rank.bonus)} ${CUR}</td></tr>`;
  const m = loadRaid();
  $('resGear').innerHTML = 'Вынесено хабара на '+kr(res.carried || 0);
  const money = $('resMoney'), counter = document.createTextNode('+0');
  money.replaceChildren(counter);
  money.insertAdjacentHTML('beforeend', KR);
  $('resultScr').querySelector('.raidStats').scrollTop = $('resGear').scrollTop = 0;
  scr('resultScr');
  // по строчке, потом печать ранга и счётчик кредитов
  res.lines.forEach((_, i) => setTimeout(() => { if (visible()) ui.tick(); }, 250 + i * 130));
  const tRank = 300 + (res.lines.length + 1) * 130;
  setTimeout(() => { if (serial !== resultSerial) return; rk.style.visibility = 'visible'; rk.style.animation = ''; if (visible()) ui.rank(); }, tRank);
  const t0 = performance.now() + tRank + 400, dur = 1100;
  const count = (now) => {
    if (serial !== resultSerial) return;
    const u = Math.min(1, Math.max(0, (now - t0) / dur));
    const value = '+' + fmt(res.money * (1 - Math.pow(1 - u, 3)));
    if (counter.data !== value) counter.data = value;
    if (u < 1) requestAnimationFrame(count);
    else {
      money.insertAdjacentHTML('beforeend', '<span>На счету ' + fmt(m.money) + KR + '</span>');
      if (visible()) ui.buy();
      $('bMenu').classList.remove('late');
    }
  };
  setTimeout(() => requestAnimationFrame(count), tRank + 400);
  setTimeout(() => { if (serial === resultSerial) $('bMenu').classList.remove('late'); }, tRank + 2000);
};

// ---------- Убежище: главное меню — депо метро. Подходишь к станции, E — её панель
let stCur = null;
const stEl = document.createElement('div'); stEl.className = 'scr side'; stEl.id = 'stationScr'; document.body.appendChild(stEl);
const hubInfo = document.createElement('div'); hubInfo.id = 'hubinfo'; $('hud').appendChild(hubInfo);
{
  const st = document.createElement('style');
  st.textContent = `#hud.hubmode #minibox, #hud.hubmode:not(.inrange) #hudR, #hud.hubmode #hudL, #hud.hubmode:not(.inrange) #hudX, #hud.hubmode #buffs, #hud.hubmode #wtag, #hud.hubmode #boss { display: none !important; }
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
  // Фабрикатор: простецкие рецепты не требуют прокачки — сетка открыта, как только Латка живёт в депо
  if (a && !resMiss && (l > 0 || a[1] === 'sell' || (id === 'fab' && hasRes(m, 'patch')))) { setMode('hubui'); input.unlock(); runAct(a, id); return; }
  openModPanel(id);
};
function runAct(a, id) { if (a[1] === 'stash') openStash('shop', 'hub', false, null, id); else if (a[1] === 'inv') openInv(null); else if (a[1] === 'trade') openTrade(id); else if (a[1] === 'sell') openTrade('junk'); else { showRoute(); modBtn(id, () => showRoute()); } }
// экран «Улучшения»: все модули сверху, выбранный — уровни, цена, «Построить / Улучшить». U в депо или кнопка на складе и в торговле
function openUpgrades(id) { stCur = id || stCur || 'gen'; setMode('hubui'); input.unlock(); renderStation(); scr('stationScr'); }
// ---------- прокачка модуля: на экране каждого модуля снизу справа маленькая кнопка «▲ ур.», по ней — минимальная панель:
// что даст следующий уровень, цена (или «хлам в депо»), «Улучшить». Модуль без своего экрана (или не построен) — сразу панель
let upMod = null, upAfter = null;
function hideModBtn() { const b = document.getElementById('modUpBtn'), p = document.getElementById('modUpPop'); if (b) { b.style.display = 'none'; if (b.parentNode !== document.body) document.body.appendChild(b); } if (p) p.classList.remove('on'); upMod = null; upAfter = null; }
function modBtn(id, after) {
  let b = $('modUpBtn'); if (!b) { b = document.createElement('button'); b.id = 'modUpBtn'; b.className = 'pf'; document.body.appendChild(b); b.onclick = () => { ui.click(); const p = $('modUpPop'); if (p && p.classList.contains('on')) p.classList.remove('on'); else renderUpPop(); }; }
  if (!$('modUpPop')) { const p = document.createElement('div'); p.id = 'modUpPop'; p.className = 'pf'; document.body.appendChild(p); }
  const header = document.querySelector('#stashScr.on > .eqcol');
  if (header) header.insertBefore(b, $('bStashBack'));
  else if (b.parentNode !== document.body) document.body.appendChild(b);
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
  P.classList.add('on'); if (!document.querySelector('.scr.on')) setHints([HINT.close]);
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
function closeUpPop() { const P = $('modUpPop'); if (P) P.classList.remove('on'); if (!document.querySelector('.scr.on')) setHints(null); if (!document.querySelector('.scr.on')) { hideModBtn(); backToHub(false); } }
function openModPanel(id) { stCur = id; setMode('hubui'); input.unlock(); scr(null); modBtn(id, null); renderUpPop(); }
addEventListener('keydown', (e) => { if (e.code !== 'Escape' || !(W.run && W.run.hub)) return; const P = $('modUpPop'); if (P && P.classList.contains('on')) { e.stopPropagation(); closeUpPop(); } else if ($('stashScr').classList.contains('on') && stashBack === 'hub') { $('bStashBack').click(); } }, true);
for (const type of ['keydown','mousedown']) addEventListener(type, (e) => { if (!e.repeat && input.matches('upgrades', e.code || 'Mouse'+e.button) && W.mode === 'play' && W.run && W.run.hub && !W.run.departing) { e.preventDefault(); ui.click(); openUpgrades(stCur || 'gen'); } });
// ---------------- разговор с жильцом у его станции — диалог talk_<жилец> из данных (story.json, редактор story.html)
W.hooks.npcTalk = (v) => {
  if (performance.now() - (W.cineEndT || 0) < 600) return;   // только что долистали прошлый разговор
  if (dlgOf('talk_' + v.id)) runDialogue('talk_' + v.id, v); else W.hooks.station(v.st);
};
// разговор со спутницей в рейде вне боя (E): диалог raid_<спутница>
W.hooks.allyTalk = (a) => {
  if (performance.now() - (W.cineEndT || 0) < 600) return;
  runDialogue('raid_' + a.id, a);
};
// действия диалогов про окна: open:trade:МОДУЛЬ, open:upgrades:МОДУЛЬ, open:stash, open:sell; приказы спутнице: ally:stay, ally:follow
W.hooks.storyUi = (a, v) => {
  const [k, x, y] = a.split(':');
  if (k === 'ally') { allyOrder(v, x); return; }
  if (k !== 'open') return;
  if (x === 'trade') openTrade(y); else if (x === 'upgrades') openUpgrades(y);
  else if (x === 'sell') openTrade('junk');
  else if (x === 'stash') { setMode('hubui'); input.unlock(); openStash('shop', 'hub', false, null, 'stash'); }
  hubLine();
};
const ACTIONS = { stash: ['Открыть склад', 'stash'], radio: ['Карта рейдов', 'route'], drezina: ['Выбрать точку высадки и ехать', 'route'], armory: ['Торговля и мастерская Фитиля', 'trade'], fab: ['Мастерская Латки', 'trade'], junk: ['Продать хабар Шустриле', 'sell'], locker: ['Снаряжение', 'inv'], repair: ['Медикаменты у Дока', 'trade'], lab: ['Импланты', 'trade'] };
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
const GUN_TIERS = [['smg', 'shotgun', 'dbl', 'carbine'], ['ricochet', 'vanquish', 'civar', 'xbow', 'eshotgun', 'flamer'], ['lmg', 'sniper', 'railgun', 'rocket', 'chicken']];
const PRICE = { defect: 250 };   // аффиксы за кредиты Фитиль больше не ставит — продаёт моды (hideout.js wickOffer)
function openTrade(kind) { trCur = kind; trNote = ''; trPick = null; trOffer = null; trBark = null; stBark(kind, 'hi'); setMode('hubui'); input.unlock(); openStash('shop', 'hub', kind === 'junk', kind, kind); }
// реплики жильцов-торговцев (story.json, вкладка «Торговцы» редактора сюжета): строка под заголовком окна, жилец шевелит губами
let trBark = null;
const whoAt = (st) => (HUB_NPC.find((x) => x[1] === st) || [])[0];
function stBark(st, kind) {
  const key = whoAt(st); if (!key) return null;
  const t = bark(loadRaid(), key, kind); if (!t) return null;
  audio.greet(key, t, charOf(key).voice);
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
// ---------- сетка крафта Латки (автор 2026-12-09): 3×3 ячейки, стрелка, ячейка результата. Вещи лежат в SM.craft (hideout.js matchRecipe).
// Результат — предпросмотр (CR.m.out); унёс его из ячейки — вещи из сетки уходят в дело (craftDone). Ушёл от Латки — сетка возвращается на склад
const personalSlots = {pistol:document.createElement('div'),epistol:document.createElement('div')};
const craftEls = Array.from({ length: CRAFT_N }, () => { const d = document.createElement('div'); d.className = 'ccell'; return d; });
const craftResEl = document.createElement('div'); craftResEl.className = 'cres';
const craftBox = document.createElement('div'); craftBox.className = 'craftbox';
{ const g = document.createElement('div'); g.className = 'cgrid'; for (const e of craftEls) g.appendChild(e); const a = document.createElement('div'); a.className = 'carrow'; a.textContent = '→'; craftBox.append(g, a, craftResEl);
  document.documentElement.style.setProperty('--f-ccell', `url(${cellURL(20)})`); }
let CR = { sig: null, m: null, taken: false };
const isCraftKey = (k) => /^c\d$/.test(k);
function craftPreview() {
  if (CR.taken || !SM || !SM.craft) return null;
  const lv = modLv(SM, 'fab'), sig = SM.craft.map((x) => (x ? x.uid : '')).join(',') + '|' + lv;
  if (sig !== CR.sig) { CR.sig = sig; CR.m = matchRecipe(SM.craft, lv); }
  return CR.m ? CR.m.out : null;
}
function craftDone() {
  const M = CR.m; CR.taken = false; CR.sig = null; CR.m = null; if (!M) return;
  for (let i = 0; i < CRAFT_N; i++) if (SM.craft[i] && M.used.includes(SM.craft[i].uid)) SM.craft[i] = null;
  stBark('fab', 'buy'); ui.buy(); if (M.r.kind !== 'item') ui.rank();
  const aff = isGun(M.out) ? M.out.mods.affixes.map((a) => AFFIXES[a]?.nm).filter(Boolean).join(', ') : '';
  note(`Латка собрала: ${itemName(M.out)}${aff ? ' · ' + aff : ''}`, '#5ad06a');
  stashInv.render();
}
// сетку — на склад; true, если всё влезло
function craftReturn() {
  if (!SM || !SM.craft) return true; let ch = false;
  for (let i = 0; i < SM.craft.length; i++) { const it = SM.craft[i]; if (it && (it.personal || autoPlace(SM.stash, it))) { SM.craft[i] = null; ch = true; } }
  if (ch) saveRaid(SM);
  return SM.craft.every((x) => !x);
}
// книга рецептов: клик по рецепту — сетка на склад, нужные вещи со склада и из инвентаря в сетку
function craftFill(r) {
  if (!craftReturn()) { ui.deny(); note('Склад забит', '#ff9a6a'); stashInv.render(); renderTrader(); return; }
  const E = SM.equip, src = findIngredients([SM.stash, E.backpack, E.pockets, E.secure], r);
  if (!src) { ui.deny(); stashInv.render(); renderTrader(); return; }
  src.forEach((q, i) => { SM.craft[i] = consumeOne(q.G,q.it); });
  ui.tick(); saveStash(); stashInv.render(); renderTrader();
}
// ---------- прилавок крупно (автор 2026-12-09, ориентир Resident Evil 4 и Deus Ex): слева товары плитками с ценой, в центре
// крупная вращающаяся модель того, что под мышью или выбрано: название, редкость, цифры и кнопка «Купить»; справа склад
// и инвентарь вкладками. У Латки в центре большая сетка крафта, под ней осмотр, книга рецептов слева плитками.
// Шустрила (скупка) и сам склад — прежним экраном
const TMODE = new Set(['armory', 'repair', 'fab', 'lab']);
const isTmode = () => TMODE.has(stashTrade);
const trShow = document.createElement('div'); trShow.className = 'invcol trshow'; trShow.id = 'trShow';
const trCraft = document.createElement('div'); trCraft.className = 'kpanel trcraft';
const trBuy = document.createElement('div'); trBuy.className = 'trbuy off';
trBuy.innerHTML = '<span class="trp"></span><button class="btn">Купить</button>';
const trSide = document.createElement('div'); trSide.className = 'invcol trside'; trSide.id = 'trSide';
const trTabs = document.createElement('div'); trTabs.className = 'tabs trtabs';
trTabs.innerHTML = '<button class="tab on" data-v="st">Склад</button><button class="tab" data-v="inv">Инвентарь</button>';
trSide.appendChild(trTabs);
let trSel = null, trGoods = [];   // выбранный товар (ключ; '' — ничего), товары прилавка в порядке плиток
for (const b of trTabs.children) b.onclick = () => { ui.click(); trSide.classList.toggle('vinv', b.dataset.v === 'inv'); for (const x of trTabs.children) x.classList.toggle('on', x === b); fitStash(); };
trSide.addEventListener('pointerleave', () => trShowSel());
trBuy.querySelector('.btn').onclick = () => { const g = trGoods.find((x) => x.key === trSel); if (g) trAct(g); };
// стойка стволов снизу (автор 2026-12-09, «Стойка внизу», как панель быстрого доступа в Deus Ex): слоты снаряжения
// стоят в стойке всегда — и у торговцев, и на складе (2026-12-13). Раскладывает их один список: «основной/запасной/электро».
// rackU() — сколько пикселей арта снизу занимает стойка (со строкой подсказок под ней)
const RACK = ['primary', 'secondary', 'electro','melee','gadget'];
const rackU = () => (gunRack.isConnected && gunRack.offsetHeight ? Math.ceil((innerHeight - gunRack.getBoundingClientRect().top) / PIX.S) + 4 : 40);
const gunRack = document.createElement('div'); gunRack.id = 'gunRack';
gunRack.innerHTML = RACK.map((k, i) => `<div class="rk"><i>${[1,2,3,"F","G"][i]}</i></div>`).join('');
RACK.forEach((k, i) => gunRack.children[i].appendChild($('sl_' + k)));
$('stashScr').appendChild(gunRack);
function layoutTrade(on) {
  const sc = $('stashScr'), inv = $('invTitle').parentNode, st = $('stashTitle').parentNode, shop = sc.querySelector('.shopcol');
  sc.classList.toggle('tmode', on); sc.classList.toggle('tfab', on && stashTrade === 'fab');
  if (on) {
    inv.classList.add('trinv'); st.classList.add('trst'); trSide.append(st, inv);
    trShow.innerHTML = '';
    if (stashTrade === 'fab') { trCraft.appendChild(craftBox); trShow.appendChild(trCraft); }
    stashInsp.el.classList.remove('compact'); trShow.append(stashInsp.el, trBuy);
    shop.after(trShow); trShow.after(trSide); kitPanel(trCraft);
  } else if (trSide.isConnected) { const ic = $('inspCol'); sc.insertBefore(inv, ic); sc.insertBefore(st, ic); trShow.remove(); trSide.remove(); }
}
// плитка товара: наведение — показать в центре, клик — выбрать, клик по выбранному — купить (рецепт — сразу в сетку)
function trTile(g) {
  const d = document.createElement('div');
  d.className = 'trtile' + (g.wide ? ' wide' : '') + (g.lock ? ' lock' : g.can ? '' : ' no') + (g.key === trSel ? ' sel' : '');
  d.innerHTML = g.lock ? '???' : `<img>${g.p ? `<span class="tp">${String(g.p).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}</span>` : ''}`;   // на плитке — число, полная цена в центре
  if (!g.lock) setIcon(d.querySelector('img'), g.it);
  d.onpointerenter = () => trShowGood(g);
  d.onpointerleave = () => trShowSel();
  d.onclick = () => { if (g.lock) return ui.deny(); if (g.now || trSel === g.key) return trAct(g); trSel = g.key; ui.tick(); renderTrader(); };
  return d;
}
function trAct(g) {
  if (g.lock || g.still) return; if (!g.can) { ui.deny(); return; }
  trSel = g.key; g.buy();
  if (trSel === '' && !g.now) trShowGood({ ...g, price: '' });   // купленный штучный товар остаётся в окне, уже без цены
}
function trShowGood(g) {
  if (!isTmode()) return;
  if (!g || g.lock) { stashInsp.show(null, '', g ? { name: '???' } : {}); trBuy.classList.add('off'); return; }
  stashInsp.show(g.it, g.extra || '', { name: g.name, col: g.col, bare: g.bare, noPrice: true });
  trBuy.classList.toggle('off', !g.price);
  trBuy.querySelector('.trp').innerHTML = g.price || ''; trBuy.querySelector('.btn').disabled = !g.can;
  fitShow();
}
function trShowSel() { trShowGood(trGoods.find((x) => x.key === trSel) || null); }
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
  // товары плитками: it — что показать в центре, buy — купить; уникальный товар (мод, имплант на выбор) после покупки снимает выбор
  trGoods = [];
  const tiles = () => add(div('trtiles', ''));
  const put = (T, g) => { trGoods.push(g); T.appendChild(trTile(g)); };
  const good = (key, it, p, buy, o = {}) => ({ key, it, p, price: kr(p), can: SM.money >= p, buy, ...o });
  const randImp = () => good('imp:rand', { id: 'imp', im: { tier: 'rare' } }, 300, () => { const r = buyImplant(SM); if (r === 'money' || r === 'full') return fail(r); done(`Имплант: ${implantText(r.im)}`); }, { name: 'Случайный имплант', bare: true });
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
      }
    }
    if (lv >= 1) {
      const lot = SHOP_ITEMS.find(s => s.id === 'ammo');
      const name = `Патроны ×${lot.n}`;
      add(head(name.toUpperCase()));
      put(tiles(), good('ammo', { id: lot.id, n: lot.n }, lot.price, () => {
        const r = buyItem(SM, lot.id);
        if (typeof r === 'string') return fail(r);
        done(`Куплено: ${name}`);
      }, { name }));
    }
    if (lv >= 1) {
      add(head('СНАРЯЖЕНИЕ'));
      const row = tiles();
      for (const lot of SHOP_ITEMS.filter(s => gearSlot(s) || s.id === 'grenade' || s.id === 'multitool')) {
        const name = ITEMS[lot.id].nm;
        put(row, good('gear:'+lot.id,{id:lot.id},lot.price,()=>{
          const r=buyItem(SM,lot.id);
          if(typeof r==='string')return fail(r);
          done(`Куплено: ${name}`);
        },{wide:lot.id==='cyberkatana'}));
      }
    }
    // моды вместо аффиксов (автор 2026-12-09): 3 / 5 / 8 случайных по уровню Оружейной, ставит их Латка в сетке крафта
    { const was = JSON.stringify(SM.wickMods || null), offer = wickOffer(SM).filter((o) => !o.sold); if (JSON.stringify(SM.wickMods) !== was) saveRaid(SM);
      if (offer.length) { add(head('МОДЫ')); const T = tiles();
        for (const o of offer) {
          const p = modPrice(o.af);
          put(T, good('mod:' + SM.wickMods.list.indexOf(o), { id: 'mod', af: o.af }, p, () => { const r = buyMod(SM, o); if (typeof r === 'string') return fail(r); trSel = ''; done(`Куплено: ${itemName(r)}`); }));
        } } }
    add(head('СТВОЛЫ')); const T = tiles();
    for (let t = 0; t < Math.min(3, lv); t++) for (const id of GUN_TIERS[t]) {
      if (!SHOP_GUNS[id] || !GUNS[id]) continue; const g = gunInfo(id), p = SHOP_GUNS[id];
      put(T, good('gun:' + id, { id: 'gun', gun: id, mods: { affixes: [], defects: [] } }, p, () => { const r = buyGun(SM, id); if (r === 'money' || r === 'full') return fail(r); done(`Куплено: ${g.nm}`); },
        { wide: true, extra: `<div class="it" style="color:${g.col}">${g.rar}</div><div>${g.ds}</div>` }));
    }
  } else if (k === 'repair') {
    add(head('МЕДИКАМЕНТЫ')); const T = tiles();
    for (const s of SHOP_ITEMS.filter((q) => ITEMS[q.id]?.cat === 'med')) { const d = ITEMS[s.id]; put(T, good('med:' + s.id, { id: s.id }, s.price, () => { const r = buyItem(SM, s.id); if (r === 'money' || r === 'full') return fail(r); done(`Куплено: ${d.nm}`); })); }
    // Док продаёт и импланты (решение автора 2026-12-01); станция имплантов строится отдельно
    add(head('ИМПЛАНТЫ'));
    put(tiles(), randImp());
  } else if (k === 'fab') {
    add(head('ПИСТОЛЕТЫ САНКО'));
    add(div('personalGuns','')).append(...Object.values(personalSlots));
    // сетка 3×3 → результат — в центре (layoutTrade); здесь книга рецептов плитками: четыре уровня, выше уровня станции — «???».
    // Клик по рецепту — сетка на склад, нужные вещи в сетку (craftFill); в центре — что выйдет и чего сколько есть
    const E = SM.equip, grids = [SM.stash, E.backpack, E.pockets, E.secure], inGrid = { items: SM.craft.filter(Boolean) };
    const have = (key) => { const tag = key.startsWith('tag:') ? key.slice(4) : null; return [...grids, inGrid].reduce((s, G) => s + (G ? G.items.filter((x) => !x.hid && (tag ? (ITEMS[x.id]?.tags || []).includes(tag) : x.id === key)).reduce((sum,x)=>sum+stackCount(x),0) : 0), 0); };
    RECIPE_TIERS.forEach((tn, t) => {
      add(div('slotline ctier' + (t > lv ? ' shut' : ''), tn)); const T = tiles();
      for (const r of RECIPES.filter((q) => q.lv === t)) {
        const key = 'rec:' + r.id;
        if (t > lv) { put(T, { key, lock: true }); continue; }
        if (r.kind === 'item') {
          const need = Object.entries(r.need).map(([id, n]) => {
            const tag = id.startsWith('tag:') ? id.slice(4) : null, h = have(id);
            const pic = iconURL({ id: tag ? 'ramune' : id }), nm = tag ? 'газировка ' : '';
            return `<span class="rq ${h >= n ? 'ok' : 'no'}"><img src="${pic}"${tag ? ' title="любая газировка"' : ''}>${nm}${h}/${n}</span>`;
          }).join('');
          put(T, { key, it: { id: r.id }, can: !!findIngredients([...grids, inGrid], r), now: true, buy: () => craftFill(r), extra: `<div class="rqs">${need}</div>` });
        } else if (r.kind === 'akimbo') {
          put(T, { key, it: { id: 'gun', gun: 'pistol', mods: { affixes: ['akimbo'], defects: [] } }, wide: true, can: !!findIngredients([...grids, inGrid], r), now: true, buy: () => craftFill(r),
            name: r.nm, bare: true, extra: '<div class="iu">два одинаковых одноручных ствола</div>' });
        } else put(T, { key, it: { id: 'mod', af: 'sharp' }, can: true, still: true, name: r.nm, bare: true, extra: '<div class="iu">ствол и до трёх модов</div>' });
      }
    });
  } else if (k === 'lab') {
    add(head('ИМПЛАНТЫ'));
    put(tiles(), randImp());
    if (lv >= 2) {
      const best = lv >= 3, price = best ? 1200 : 600;
      if (!trOffer) trOffer = Array.from({ length: 5 }, () => { const ids = Object.keys(IMPLANTS), stat = ids[Math.floor(Math.random() * ids.length)]; const T = best ? (Math.random() < 0.6 ? TIERS[1] : TIERS[2]) : TIERS[Math.random() < 0.6 ? 0 : Math.random() < 0.75 ? 1 : 2]; const im = { stat, tier: T.t, val: IMPLANTS[stat].base * T.k * (0.9 + Math.random() * 0.2) }; if (IMPLANTS[stat].int) im.val = Math.max(1, Math.round(T.k)); return im; });
      add(head('НА ВЫБОР')); const O = tiles();
      trOffer.forEach((im, i) => { if (!im) return; const T = TIERS.find((x) => x.t === im.tier); put(O, good('imp:o' + i, { id: 'imp', im }, price, () => { if (SM.money < price) return fail('money'); const it = { uid: newUid(), id: 'imp', im, x: 0, y: 0, r: 0 }; if (!autoPlace(SM.stash, it)) return fail('full'); SM.money -= price; trOffer[i] = null; trSel = ''; done(`Имплант: ${implantText(im)}`); },
        { name: implantText(im), col: T.col, extra: `<div class="it" style="color:${T.col}">${T.nm}</div>` })); });
    }
  }
  // по умолчанию выбран первый товар; плитки нарисованы — центр показывает выбранное
  if (isTmode()) { if (trSel == null) trSel = (trGoods.find((g) => !g.lock) || { key: '' }).key; for (const d of B.querySelectorAll('.trtile')) d.classList.remove('sel'); const i = trGoods.findIndex((g) => g.key === trSel); if (i >= 0) B.querySelectorAll('.trtile')[i].classList.add('sel'); trShowSel(); }
}

// экран навигации из Убежища: назад в депо — Esc (на экране только кнопка «В РЕЙД» — решение автора)
addEventListener('keydown', (e) => { if (e.code === 'Escape' && $('routeScr').classList.contains('on') && W.run && W.run.hub && !diving) { ui.click(); backToHub(false); } });
// пауза: настройки и управление — отсюда (главного меню больше нет)
{
  const box = $('pauseScr').querySelector('.box'), q = $('bQuit');
  const mk = (id, t, fn) => { const b = document.createElement('button'); b.className = 'btn'; b.id = id; b.textContent = t; b.onclick = fn; box.insertBefore(b, q); };
  mk('bPSet', 'Настройки', () => openSettings('pauseScr'));
  mk('bPKeys', 'Управление', () => openSettings('pauseScr','keys'));
  mk('bPFs', isFS() ? 'В окне' : 'Во весь экран', () => { ui.click(); setFS(!isFS()); });
}


// ---------- пауза
$('bResume').onclick = () => resume();
$('bQuit').onclick = () => { if (W.run && W.run.hub) { location.reload(); return; } if(W.run?.tutorial){ scr(null); W.hooks.finishLesson(true); return; } scr(null); W.player && W.player.die(); setMode('play'); };
function pause() { if (W.mode !== 'play') return; setMode('pause'); $('bQuit').textContent = W.run && W.run.hub ? 'На заставку' : W.run?.tutorial ? 'Пропустить пролог' : 'Сдаться'; scr('pauseScr'); input.unlock(); }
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
// При открытии статичного экрана оставляем последний кадр в canvas.
const frozenModes = new Set(['inv', 'pause', 'hubui', 'dead', 'cards']);
let frozenMode = null, frozenFade;
let last = performance.now();
function loop(t) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  if (W.mode === 'play' && input.pressed('pause')) pause();
  const t0 = W.prof ? performance.now() : 0;
  try { update(dt); } catch (e) { console.error(e); }
  const player = W.player;
  music.setNightcore(!!(player?.turboMax && player.spdT > 0 && !player.dead && W.mode !== 'menu' && W.mode !== 'dead'));
  const t1 = W.prof ? performance.now() : 0;
  $('clickhint').style.display = W.mode === 'play' && input.needsClick() ? 'block' : 'none';
  const freeze = !W.cut && frozenModes.has(W.mode);
  const fade = W.post.uniforms.uFade.value;
  const routeVisible = $('routeScr').classList.contains('on');
  if (routeVisible) {
    const depot = W.run?.hub && W.room && !W.cut;
    // Буфер теряется при изменении размера. В остальное время повторно депо не рисуем.
    if (depot && W.post.lastScene !== W.scene) render();
    routeMap.draw(t, depot ? W.post.rt.texture : null);
  } else if (W.room || W.cut) {
    // Карта маршрута занимает тот же canvas. После неё и resize нужен свежий кадр.
    if (!freeze || frozenMode !== W.mode || W.post.lastScene !== W.scene || fade !== frozenFade) render();
  } else { W.renderer.setRenderTarget(null); W.renderer.setClearColor(0x050506); W.renderer.clear(); }
  frozenMode = freeze && !routeVisible ? W.mode : null;
  frozenFade = fade;
  if (W.prof) profFrame(t1 - t0, performance.now() - t1);
  input.endFrame();
  requestAnimationFrame(loop);
}
window.W = W; // для отладки
boot();
