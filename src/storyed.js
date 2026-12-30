import { ZONES } from './zones.js';
// Редактор сюжета (story.html): диалоги — деревом узлов, задания — цепочками, правила, персонажи. Данные — data/story.json.
// Граф: тащить карточку за шапку, тянуть связь из кружка справа к другой карточке, колесо — масштаб, тащить фон — сдвиг,
// двойной клик по фону — новый узел, Delete — удалить выделенное, Ctrl+S — сохранить, Ctrl+Z — отменить.
import { voiceLine, voiceFile } from './androidvoice.js';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const h = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'cls') e.className = v; else if (k.startsWith('on')) e[k] = v; else if (v !== false && v != null) e.setAttribute(k, v); } for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c)); return e; };

let S = { v: 1, chars: {}, dialogues: {}, quests: {}, rules: [] };
let tab = 'dlg', cur = null, sel = null, selEdge = null, dirty = false, undo = [];
const view = { x: 40, y: 40, k: 1 };
const EMO = [['neutral', 'спокойно'], ['joy', 'радость'], ['angry', 'злость'], ['sad', 'грусть']];
const ACT_HELP = [
  ['money:+800', 'дать кредиты'], ['money:-300', 'забрать кредиты'], ['item:wires', 'положить вещь на склад'], ['item:bolts*3', 'несколько вещей'],
  ['debt:5000', 'долг = N'], ['pay_debt', 'отдать долг (сколько есть)'], ['res:doc', 'жилец переезжает в Убежище'], ['squad:join:kanna', 'спутница идёт в рейд'], ['squad:leave', 'в рейд — одна'],
  ['quest:start:ID', 'начать задание'], ['quest:done:ID', 'закрыть задание'], ['flag:имя', 'поставить флаг'], ['unflag:имя', 'снять флаг'],
  ['reset:fails', 'сбросить счётчик провалов'], ['reset:bosses', 'сбросить счётчик боссов'],
  ['scene:ДИАЛОГ', 'сыграть диалог в депо, когда Санко вернётся'], ['cut:КАТСЦЕНА', 'сыграть катсцену в депо, когда Санко вернётся'], ['talk:ДИАЛОГ', 'сразу следующий диалог'], ['toast:Текст', 'подсказка на экране'],
  ['open:trade:armory', 'окно торговли модуля'], ['open:upgrades:fab', 'экран улучшений модуля'], ['open:stash', 'склад'], ['open:sell', 'склад с продажей'], ['recruit', 'позвать в Убежище (лавка рейда)'],
];
const COND_HELP = [['module:gen>=1', 'уровень модуля'], ['res:doc', 'жилец живёт в депо'], ['!res:doc', 'не живёт'], ['squad:kanna', 'спутница идёт в рейд'], ['quest:doc=active', 'задание идёт (active / done / none)'],
  ['flag:имя', 'флаг стоит'], ['money>=500', 'кредиты'], ['coins>=100', 'монеты в рейде'], ['debt>0', 'долг'], ['fails>=5', 'провалов с начала задания'], ['bosses>=1', 'боссов с начала задания'],
  ['hub', 'дело в депо'], ['raid', 'дело в рейде'], ['count:имя>=3', 'счётчик (действие count:имя — +1); count:buy_ключ — покупки у торговца'], ['hp<50', 'здоровье Санко, %'], ['rnd<30', 'случайно, в 30 случаях из 100'],
  ['bar:heal', 'в баре клуба есть такой напиток (any, heal, ID, бонус)'], ['crowd>=5', 'посетителей в клубе'], ['guest:ключ', 'гость в клубе (заготовка)'], ['a & b', 'и то, и другое']];
// реплики торговцев: случаи, которые выбирает игра (как в storydata.js BARK_KINDS)
const BARKS = [
  ['hi', 'Здоровается', 'Санко открыла торговлю: подошла к прилавку в рейде, открыла окно станции в депо, пришла в Скупку'],
  ['buy', 'Санко купила', 'После каждой покупки (в депо — и после услуги мастерской)'],
  ['broke', 'Не хватает денег', 'Санко нажала на то, на что не хватает монет или кредитов'],
  ['sell', 'Санко продала хабар', 'Только в Скупке у Шустрилы: после каждой продажи'],
  ['bye', 'Прощается', 'Санко закрыла торговлю. В депо — подписью поверх игры'],
];
// где игра ставит торговцев (это задаётся в коде: shop.js, hideout.js) — ключ персонажа менять нельзя
const SHOP_WHERE = {
  ripple: 'Лавка рейда — через раз с Эхо.', echo: 'Лавка рейда — через раз с Рябью.',
  cinder: 'Оружейный прилавок рейда — после того, как Фитиль переехала в депо.',
  wick: 'Оружейный прилавок рейда, пока её не позвали; потом — Оружейная в депо.',
  patch: 'Лавка рейда (в половине лавок), пока её не позвали; потом — Фабрикатор в депо.',
  doc: 'Ремонт корпусов в депо (медикаменты).', shoha: 'Скупка в депо (продажа хабара).',
  vending: 'Торговые автоматы в рейде: всегда еда, напиток, патроны и хлам.',
  jackie: 'Барменша клуба INSOMNIA (точка «Бармен» или сама за самой длинной стойкой клуба): свежие напитки. В разговоре есть условия bar:…, crowd, dancers, hp, rnd, jackie:calm, jackie:friendly и подстановки {drink_…} — см. начало storydata.js.',
};
// спутницы (companions.js): реплики в рейде — свои случаи; зоны — как в zones.js
const ALLIES = ['kanna'];
const ZONE_NM = ['metro','town','highway','forest','construction','office','mall','port','bunker','skyscraper'].map(id=>[id,ZONES[id].nm]);
const ALLY_BARKS = [
  ['room_club', 'Клуб INSOMNIA', 'Реакция на особую комнату после боя'],
  ['room_garage', 'Автомастерская', 'Реакция на особую комнату после боя'],
  ['room_portal', 'Старый тоннель', 'Реакция на особую комнату после боя'],
  ['room_delovaya', 'Подземная парковка', 'Реакция на особую комнату после боя'],
  ['room_pit', 'Котлован', 'Реакция на особую комнату после боя'],
  ['room_treasure', 'Сокровищница', 'Реакция на особую комнату после боя'],
  ['room_secret', 'Тайник', 'Реакция на особую комнату после боя'],
  ['room_mystery', 'Загадочный ящик', 'Реакция на особую комнату после боя'],
  ['room_shop', 'Лавка', 'Реакция на особую комнату после боя'],
  ['room_wshop', 'Оружейная', 'Реакция на особую комнату после боя'],
  ['room_forge', 'Мастерская', 'Реакция на особую комнату после боя'],
  ['room_augment', 'Импланты', 'Реакция на особую комнату после боя'],
  ['room_vending', 'Автоматы', 'Реакция на особую комнату после боя'],
  ['room_sacrifice', 'Жертвенник', 'Реакция на особую комнату после боя'],
  ['room_quiet', 'Привал', 'Реакция на особую комнату после боя'],

  ['lowhp', 'Мало здоровья', 'В бою здоровье упало ниже трети. Дальше, пока низкое, — изредка, при новых ранах'],
  ['perch', 'Позиция сверху', 'Запрыгнула на возвышенность, откуда будет стрелять (не каждый раз)'],
  ['melee', 'Молот', 'Враг подошёл к Санко: взяла молот или прыгнула с ним с возвышенности'],
  ...ZONE_NM.map(([z, nm]) => ['zone_' + z, `${nm}: осматривается`, `Пара секунд в новой комнате зоны «${nm}», если не дерутся. В первой комнате зоны — почти всегда, дальше — примерно в трети комнат`]),
];
SHOP_WHERE.kanna = 'Спутница: реплики в рейде строкой титров, как у врагов (не чаще раза в 6 с, у каждого случая своя пауза).';
const isAlly = (id) => ALLIES.includes(id);
const barkKinds = (id) => (isAlly(id) ? ALLY_BARKS : BARKS);
const isVendor = (C) => !!(C && C.barks);
const HUB_ONLY = ['shoha', 'doc'];   // торгуют только в депо — разговора в лавке рейда у них нет
const kindsOf = (id, B) => (isAlly(id) ? ALLY_BARKS : BARKS.filter(([k]) => (B[k] || []).length || (id === 'shoha' ? ['hi', 'sell', 'bye'] : ['hi', 'buy', 'broke', 'bye']).includes(k)));

// ---------------------------------------------------------------- загрузка, сохранение, отмена
async function load() {
  try { const r = await fetch('data/story.json', { cache: 'no-store' }); if (r.ok) S = await r.json(); } catch (e) { }
  S.chars ||= {}; S.dialogues ||= {}; S.quests ||= {}; S.rules ||= [];
  cur = Object.keys(S.dialogues)[0] || null; renderAll();
}
async function save() {
  try {
    // катсцены правит свой редактор — берём их с диска как есть, чтобы не затереть
    try { const d = await (await fetch('data/story.json', { cache: 'no-store' })).json(); if (d.cuts) S.cuts = d.cuts; } catch (e) { }
    const r = await fetch('/dev/data?path=story.json', { method: 'POST', body: JSON.stringify(S, null, 1) });
    if (!r.ok) throw new Error(r.status === 400 ? 'сервер не пускает story.json — перезапусти tools/serve.py' : 'HTTP ' + r.status);
    dirty = false; status('Сохранено: data/story.json');
  } catch (e) { status('Не сохранилось: ' + e.message, true); }
}
function edit(fn) { undo.push(JSON.stringify(S)); if (undo.length > 80) undo.shift(); fn(); dirty = true; renderAll(); }
function doUndo() { const s = undo.pop(); if (!s) return; S = JSON.parse(s); dirty = true; renderAll(); }
let stMsg = '', stBad = false;
function status(t, bad = false) { stMsg = t; stBad = bad; renderStatus(); }
function renderStatus() {
  const errs = check();
  $('status').innerHTML = `<span>${Object.keys(S.dialogues).length} диалогов · ${Object.keys(S.quests).length} заданий · ${Object.values(S.chars).filter(isVendor).length} торговцев · ${S.rules.length} правил</span>`
    + (dirty ? '<span class="dirty">● не сохранено (Ctrl+S)</span>' : '<span>сохранено</span>')
    + (errs.length ? `<span class="err" id="stErr">⚠ ${errs.length} — открыть проверку</span>` : '<span style="color:var(--ok)">ошибок нет</span>')
    + (stMsg ? `<span style="color:${stBad ? 'var(--bad)' : 'var(--ok)'}">${esc(stMsg)}</span>` : '');
  if ($('stErr')) $('stErr').onclick = showCheck;
}
addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

// ---------------------------------------------------------------- проверка
function refsIn(list) { return (list || []).map(String); }
function check() {
  const out = [], cutIds = new Set(Object.keys(S.cuts || {})), dlgIds = new Set(Object.keys(S.dialogues)), qIds = new Set(Object.keys(S.quests)), chars = new Set(['hero', 'npc', ...Object.keys(S.chars)]);
  const actRefs = (where, list, go) => { for (const a of refsIn(list)) { let m;
    if ((m = a.match(/^(scene|talk):(\w+)/)) && !dlgIds.has(m[2])) out.push({ t: `${where}: нет диалога «${m[2]}»`, go });
    if ((m = a.match(/^quest:(start|done):(\w+)/)) && !qIds.has(m[2])) out.push({ t: `${where}: нет задания «${m[2]}»`, go });
    if ((m = a.match(/^cut:(\w+)/))) { if (!cutIds.has(m[1])) out.push({ t: `${where}: нет катсцены «${m[1]}»`, go }); else if ((S.cuts[m[1]].where || 'depot') !== 'depot') out.push({ t: `${where}: катсцена «${m[1]}» не в депо — cut: играет только в депо, у неё свой случай`, go }); } } };
  for (const [id, D] of Object.entries(S.dialogues)) {
    const go = { tab: 'dlg', cur: id }; const N = D.nodes || {};
    if (!N[D.start]) out.push({ t: `Диалог «${id}»: нет стартового узла`, go });
    if (D.npc && !S.chars[D.npc]) out.push({ t: `Диалог «${id}»: нет персонажа «${D.npc}»`, go });
    const reach = new Set(), q = [D.start];
    while (q.length) { const k = q.pop(); if (!k || reach.has(k) || !N[k]) continue; reach.add(k); for (const t of targets(N[k])) q.push(t); }
    for (const [nid, n] of Object.entries(N)) {
      const g2 = { tab: 'dlg', cur: id, sel: nid };
      for (const t of targets(n)) if (!N[t]) out.push({ t: `«${id}» / ${nid}: ведёт в несуществующий узел «${t}»`, go: g2 });
      if (!reach.has(nid)) out.push({ t: `«${id}» / ${nid}: до узла нельзя дойти`, go: g2 });
      if (n.who && !chars.has(n.who)) out.push({ t: `«${id}» / ${nid}: неизвестный говорящий «${n.who}»`, go: g2 });
      if (!n.go && (n.text == null || n.text === '' || (Array.isArray(n.text) && !n.text.filter(Boolean).length))) out.push({ t: `«${id}» / ${nid}: пустая реплика`, go: g2 });
      actRefs(`«${id}» / ${nid}`, n.do, g2); for (const o of n.opts || []) actRefs(`«${id}» / ${nid}`, o.do, g2);
    }
  }
  for (const [id, Q] of Object.entries(S.quests)) {
    const go = { tab: 'quest', cur: id };
    if (!(Q.steps || []).length) out.push({ t: `Задание «${id}»: нет шагов`, go });
    for (const n of Q.next || []) if (!qIds.has(n)) out.push({ t: `Задание «${id}»: следующее «${n}» не найдено`, go });
    actRefs(`Задание «${id}»`, Q.onStart, go); actRefs(`Задание «${id}»`, Q.onDone, go);
  }
  S.rules.forEach((R, i) => actRefs(`Правило «${R.id || i}»`, R.do, { tab: 'rule', cur: i }));
  for (const k of Object.keys(SHOP_WHERE)) if (!S.chars[k]) out.push({ t: `Торговец «${k}» нужен игре (${SHOP_WHERE[k]}) — персонажа нет`, go: { tab: 'char', cur: null } });
  for (const [k, C] of Object.entries(S.chars)) if (isVendor(C)) for (const [kind, title] of barkKinds(k)) (C.barks[kind] || []).forEach((x, i) => { if (!String(typeof x === 'string' ? x : x && x.text || '').trim()) out.push({ t: `${isAlly(k) ? 'Спутница' : 'Торговец'} «${C.nm || k}»: пустая реплика (${title}, ${i + 1})`, go: { tab: 'shop', cur: k } }); });
  return out;
}
function showCheck() {
  const errs = check();
  modal(h('div', {}, h('h3', {}, errs.length ? `Найдено: ${errs.length}` : 'Ошибок нет'),
    h('div', { cls: 'errs' }, errs.map((e) => h('div', { onclick: () => { closeModal(); tab = e.go.tab; cur = e.go.cur; sel = e.go.sel || null; renderAll(); } }, e.t))),
    h('div', { style: 'margin-top:10px' }, h('button', { onclick: closeModal }, 'Закрыть'))));
}
$('bCheck').onclick = showCheck;

// ---------------------------------------------------------------- модальное окно
function modal(content) { const w = $('mwin'); w.innerHTML = ''; w.append(content); $('modal').classList.add('on'); }
function closeModal() { $('modal').classList.remove('on'); }
$('modal').onclick = (e) => { if (e.target === $('modal')) closeModal(); };
$('bHelp').onclick = () => modal(h('div', { cls: 'help' },
  h('h3', {}, 'Как пользоваться'),
  h('p', {}, 'Граф: тащи карточку за шапку; связь — тяни из кружка справа от варианта (или «далее») на другую карточку; колесо — масштаб; тащи фон — сдвиг; двойной клик по фону — новый узел; Delete — удалить выделенную карточку или связь; Ctrl+S — сохранить; Ctrl+Z — отменить.'),
  h('p', {}, 'Узел — реплика: кто говорит (npc — собеседница диалога, hero — Санко), эмоция, текст (несколько вариантов — выбирается случайный), действия, «далее» или варианты ответа. Развилка — узел без реплики: идёт по первому подходящему условию.'),
  h('p', {}, 'В тексте можно подставлять: {debt} {money} {coins} {fails} {bosses}.'),
  h('h3', {}, 'Торговцы'),
  h('p', {}, 'Короткие реплики на случай: здоровается, Санко купила, не хватает денег, продала хабар (Скупка), прощается. Из подходящих по условию берётся случайная, одна и та же подряд не повторяется. Условие у реплики необязательно: например, hub — только в депо, raid — только в рейде. Enter в строке — новая реплика ниже.'),
  h('p', {}, 'Разговор с торговцем — диалог shop_<ключ> (в лавке рейда появляется «Поговорить»; вариант без «ведёт к» возвращает к товару). recruit_<ключ> — позвать в Убежище.'),
  h('h3', {}, 'Условия'), h('div', {}, COND_HELP.map(([c, t]) => h('div', {}, h('code', {}, c), ' — ', t))),
  h('h3', {}, 'Действия'), h('div', {}, ACT_HELP.map(([c, t]) => h('div', {}, h('code', {}, c), ' — ', t))),
  h('h3', {}, 'Катсцены'),
  h('p', {}, 'Постановка с камерой, актёрами, ходьбой и анимациями — в редакторе катсцен (кнопка «Катсцены ↗»). В игру катсцену зовёт действие cut:ИМЯ — играет в депо, когда Санко там окажется. Внутри катсцены можно сыграть диалог отсюда — с вариантами ответа.'),
  h('h3', {}, 'Задания и правила'),
  h('p', {}, 'Задание закрывается само, когда выполнены все шаги (условие шага). При старте и закрытии выполняются действия; «дальше» — задания, которые начнутся после него. Правило срабатывает, когда выполнено условие (проверяется в депо, в конце рейда и после босса); «один раз» — только первый раз.'),
  h('button', { onclick: closeModal }, 'Понятно')));

// ---------------------------------------------------------------- вкладки и список слева
for (const t of document.querySelectorAll('#top .tab')) t.onclick = () => { tab = t.dataset.tab; cur = firstOf(tab); sel = null; selEdge = null; renderAll(); };
const firstOf = (t) => (t === 'dlg' ? Object.keys(S.dialogues)[0] : t === 'quest' ? Object.keys(S.quests)[0] : t === 'rule' ? (S.rules.length ? 0 : null) : t === 'shop' ? Object.keys(S.chars).find((k) => isVendor(S.chars[k])) : Object.keys(S.chars)[0]) ?? null;
const barkCount = (C) => Object.values(C.barks || {}).reduce((a, L) => a + (L || []).length, 0);
$('flt').oninput = () => renderList();
function renderList() {
  const f = $('flt').value.toLowerCase(), L = $('list'); L.innerHTML = '';
  const items = tab === 'dlg' ? Object.entries(S.dialogues).map(([id, D]) => [id, D.title || id, `${id} · ${charName(D.npc)} · ${Object.keys(D.nodes || {}).length} узл.`])
    : tab === 'quest' ? Object.entries(S.quests).map(([id, Q]) => [id, Q.title || id, `${id} · ${charName(Q.giver)} · шагов ${(Q.steps || []).length}`])
    : tab === 'rule' ? S.rules.map((R, i) => [i, R.id || `правило ${i + 1}`, R.when || ''])
    : tab === 'shop' ? Object.entries(S.chars).filter(([, C]) => isVendor(C)).map(([id, C]) => [id, C.nm || id, `${id}${C.role ? ' · ' + C.role : ''} · ${barkCount(C) || 'нет'} реплик`])
    : Object.entries(S.chars).map(([id, C]) => [id, C.nm || id, `${id}${C.role ? ' · ' + C.role : ''}`]);
  for (const [id, title, sub] of items) {
    if (f && !(String(title) + sub).toLowerCase().includes(f)) continue;
    L.append(h('div', { cls: 'li' + (id === cur ? ' on' : ''), onclick: () => { cur = id; sel = null; selEdge = null; renderAll(); } }, h('b', {}, title), h('small', {}, sub)));
  }
}
const charName = (k) => (k === 'hero' ? (S.chars.hero?.nm || 'Санко') : k ? (S.chars[k]?.nm || k) : '—');
const charCol = (k) => (S.chars[k]?.col || '#ffd060');
const newId = (pre, taken) => { let i = 1; while (taken[pre + i] !== undefined) i++; return pre + i; };
$('bAdd').onclick = () => {
  if (tab === 'dlg') { const id = prompt('Имя диалога (латиницей):', newId('dialog_', S.dialogues)); if (!id || S.dialogues[id]) return; edit(() => { S.dialogues[id] = { title: id, npc: Object.keys(S.chars).find((k) => k !== 'hero') || 'hero', start: 'n1', nodes: { n1: { who: 'npc', text: 'Новая реплика', emo: 'neutral', pos: [0, 0] } } }; cur = id; }); }
  else if (tab === 'quest') { const id = prompt('Имя задания (латиницей):', newId('quest_', S.quests)); if (!id || S.quests[id]) return; edit(() => { S.quests[id] = { title: 'Новое задание', giver: 'shoha', desc: '', steps: [{ text: 'Сделать что-то', done: 'flag:' + id + '_done' }] }; cur = id; }); }
  else if (tab === 'rule') edit(() => { S.rules.push({ id: 'rule' + (S.rules.length + 1), when: 'flag:x', do: ['toast:Сработало'], once: true }); cur = S.rules.length - 1; });
  else if (tab === 'shop') {
    const free = Object.keys(S.chars).filter((k) => k !== 'hero' && !isVendor(S.chars[k]));
    const id = prompt(`Ключ персонажа-торговца (латиницей).${free.length ? ' Уже есть, без реплик: ' + free.join(', ') + '.' : ''}\nНовый торговец появится в игре, только когда его поставят в код (shop.js).`, free[0] || 'vendor' + (Object.keys(S.chars).length + 1));
    if (!id || isVendor(S.chars[id])) return;
    edit(() => { if (S.chars[id]) S.chars[id].barks = {}; else S.chars[id] = { nm: id, role: 'торговка', col: '#ffd060', barks: {} }; cur = id; });
  }
  else { const id = prompt('Ключ персонажа (латиницей):', 'npc' + (Object.keys(S.chars).length + 1)); if (!id || S.chars[id]) return; edit(() => { S.chars[id] = { nm: id, role: '', col: '#ffd060' }; cur = id; }); }
};
$('bDup').onclick = () => {
  if (cur == null) return;
  if (tab === 'dlg') { const id = prompt('Имя копии:', cur + '_copy'); if (!id || S.dialogues[id]) return; edit(() => { S.dialogues[id] = JSON.parse(JSON.stringify(S.dialogues[cur])); S.dialogues[id].title += ' (копия)'; cur = id; }); }
  else if (tab === 'quest') { const id = prompt('Имя копии:', cur + '_copy'); if (!id || S.quests[id]) return; edit(() => { S.quests[id] = JSON.parse(JSON.stringify(S.quests[cur])); cur = id; }); }
  else if (tab === 'rule') edit(() => { S.rules.push(JSON.parse(JSON.stringify(S.rules[cur]))); cur = S.rules.length - 1; });
};

// ---------------------------------------------------------------- граф
const world = $('world'), svg = $('edges'), mid = $('mid');
const applyView = () => { world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`; };
function targets(n) { const t = []; if (n.next) t.push(n.next); for (const o of n.opts || []) if (o.to) t.push(o.to); for (const g of n.go || []) if (g.to) t.push(g.to); return t; }
// раскладка узлов без позиции: по глубине от старта
function autoLayout(nodes, start, getPos, setPos, nextOf) {
  const depth = {}, q = [[start, 0]]; const seen = new Set();
  while (q.length) { const [k, d] = q.shift(); if (!k || seen.has(k) || !nodes[k]) continue; seen.add(k); depth[k] = d; for (const t of nextOf(nodes[k])) q.push([t, d + 1]); }
  let extra = 0; for (const k of Object.keys(nodes)) if (!(k in depth)) depth[k] = (Object.values(depth).reduce((a, b) => Math.max(a, b), 0) + 1 + (extra++ % 2));
  const rows = {};
  for (const k of Object.keys(nodes)) { if (getPos(nodes[k])) continue; const d = depth[k]; rows[d] = (rows[d] || 0) + 1; setPos(nodes[k], [d * 300, (rows[d] - 1) * 190]); }
}
let fitKey = null;
function fitView() {
  const cs = Object.values(cards); if (!cs.length) return;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const { c } of cs) { const x = parseFloat(c.style.left), y = parseFloat(c.style.top); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + c.offsetWidth); y1 = Math.max(y1, y + c.offsetHeight); }
  const W0 = mid.clientWidth, H0 = mid.clientHeight, pad = 40;
  view.k = Math.max(0.3, Math.min(1, (W0 - pad * 2) / (x1 - x0), (H0 - pad * 2) / (y1 - y0)));
  view.x = pad - x0 * view.k + Math.max(0, (W0 - pad * 2 - (x1 - x0) * view.k) / 2) * 0; view.y = pad - y0 * view.k;
  applyView(); drawEdges();
}
function renderGraph() {
  for (const c of [...world.querySelectorAll('.card')]) c.remove();
  svg.innerHTML = ''; $('hint').textContent = ''; applyView();
  $('sheet').classList.toggle('on', tab === 'shop'); if (tab === 'shop') { renderSheet(); return; }
  if (tab === 'dlg' && S.dialogues[cur]) renderDlgGraph(S.dialogues[cur]);
  else if (tab === 'quest') renderQuestGraph();
  else $('hint').textContent = tab === 'rule' ? 'Правила — список слева, свойства — справа.' : 'Персонажи — список слева, свойства — справа.';
  applyView();
  const fk = tab + '|' + (tab === 'dlg' ? cur : ''); if (fk !== fitKey) { fitKey = fk; fitView(); }
}
// карточка: шапка (тащить), тело, выходы (кружки — тянуть связь)
function card(key, x, y, head, body, outs, o = {}) {
  const c = h('div', { cls: 'card' + (sel === key ? ' sel' : '') + (o.start ? ' start' : '') + (o.err ? ' err' : ''), 'data-k': key });
  c.style.left = x + 'px'; c.style.top = y + 'px';
  const ch = h('div', { cls: 'ch' }, ...head); c.append(ch, h('div', { cls: 'port in' }));
  if (body) c.append(body);
  if (outs.length) { const os = h('div', { cls: 'outs' }); for (const out of outs) { const r = h('div', { cls: 'out' }, ...out.label); const p = h('div', { cls: 'port' + (out.to ? ' linked' : '') + (out.fixed ? ' fixed' : ''), title: out.fixed ? 'Связь задаёт действие quest:start в сцене — меняется там' : 'Тяни на другую карточку' }); p.onmousedown = out.fixed ? (e) => e.stopPropagation() : (e) => startLink(e, key, out.key, p); r.append(p); os.append(r); out.el = p; } c.append(os); }
  ch.onmousedown = (e) => startDrag(e, key, c);
  c.onmousedown = (e) => { if (e.button === 0 && !e.target.classList.contains('port')) { sel = key; selEdge = null; renderInspector(); for (const q of world.querySelectorAll('.card.sel')) q.classList.remove('sel'); c.classList.add('sel'); } e.stopPropagation(); };
  world.append(c);
  return { c, outs };
}
let cards = {};
function renderDlgGraph(D) {
  const N = D.nodes ||= {};
  autoLayout(N, D.start, (n) => n.pos, (n, p) => { n.pos = p; }, targets);
  cards = {};
  const errs = new Set(check().filter((e) => e.go.cur === cur && e.go.sel).map((e) => e.go.sel));
  for (const [id, n] of Object.entries(N)) {
    const router = !!n.go && !n.text;
    const who = router ? 'развилка' : charName(n.who === 'npc' || !n.who ? D.npc : n.who);
    const variants = Array.isArray(n.text) ? n.text : [n.text];
    const body = router ? null : h('div', { cls: 'cb' }, (variants[0] || '').slice(0, 140) + ((variants[0] || '').length > 140 ? '…' : ''),
      variants.length > 1 ? h('span', { cls: 'more' }, `  +${variants.length - 1} вар.`) : null,
      n.do && n.do.length ? h('div', { cls: 'acts' }, '⚙ ' + n.do.join(' · ')) : null);
    const outs = [];
    if (router) (n.go || []).forEach((g, i) => outs.push({ key: 'go:' + i, to: g.to, label: [g.if ? 'если ' : 'иначе', g.if ? h('small', {}, g.if) : null] }));
    else if ((n.opts || []).length) n.opts.forEach((o, i) => outs.push({ key: 'opt:' + i, to: o.to, label: [`${i + 1}. ${o.text}`, o.if ? h('small', {}, `  [${o.if}]`) : null, o.do && o.do.length ? h('small', {}, `  ⚙ ${o.do.join(' · ')}`) : null, !o.to ? h('small', {}, '  → конец') : null] }));
    else outs.push({ key: 'next', to: n.next, label: [n.next ? 'далее' : h('small', {}, 'конец (тяни, чтобы продолжить)')] });
    const whoKey = n.who === 'npc' || !n.who ? D.npc : n.who;
    cards[id] = card(id, n.pos[0], n.pos[1], [h('span', { cls: 'who', style: `color:${router ? 'var(--dim)' : charCol(whoKey)}` }, who + (n.emo && n.emo !== 'neutral' && !router ? ` · ${EMO.find((e) => e[0] === n.emo)?.[1] || n.emo}` : '')), h('span', { cls: 'id' }, id)], body, outs, { start: id === D.start, err: errs.has(id) });
  }
  drawEdges();
  $('hint').textContent = 'Двойной клик по фону — новая реплика · тяни из кружка — связь · Delete — удалить';
}
// какие задания начинают действия (в том числе через сцены scene:/talk: — на 3 шага в глубину)
function questStarts(list, depth = 3, seen = new Set()) {
  const out = new Set();
  for (const a of list || []) { let m;
    if ((m = String(a).match(/^quest:start:(\w+)/))) out.add(m[1]);
    else if ((m = String(a).match(/^(scene|talk):(\w+)/)) && depth > 0 && !seen.has(m[2]) && S.dialogues[m[2]]) { seen.add(m[2]);
      for (const n of Object.values(S.dialogues[m[2]].nodes || {})) { for (const x of questStarts(n.do, depth - 1, seen)) out.add(x); for (const o of n.opts || []) for (const x of questStarts(o.do, depth - 1, seen)) out.add(x); } } }
  return [...out];
}
const viaOf = (q) => questStarts(q.onDone).filter((n) => !(q.next || []).includes(n) && S.quests[n]);
function renderQuestGraph() {
  const Q = S.quests;
  const linked = new Set(Object.values(Q).flatMap((q) => [...(q.next || []), ...viaOf(q)]));
  autoLayout(Q, Object.keys(Q).find((k) => !linked.has(k)) || Object.keys(Q)[0], (q) => q.pos, (q, p) => { q.pos = p; }, (q) => [...(q.next || []), ...viaOf(q)]);
  cards = {};
  for (const [id, q] of Object.entries(Q)) {
    const body = h('div', { cls: 'cb' }, q.desc ? q.desc.slice(0, 110) : '', ...(q.steps || []).map((p) => h('div', { cls: 'acts' }, '◆ ' + p.text + '  [' + (p.done || '—') + ']')),
      q.onDone && q.onDone.length ? h('div', { cls: 'acts' }, '✓ ' + q.onDone.join(' · ')) : null);
    const outs = [...(q.next || []).map((n, i) => ({ key: 'next:' + i, to: n, label: ['дальше: ' + (Q[n]?.title || n)] })),
      ...viaOf(q).map((n, i) => ({ key: 'via:' + i, to: n, fixed: true, label: [h('small', {}, 'через сцену → '), Q[n]?.title || n] })),
      { key: 'next:+', to: null, label: [h('small', {}, '+ следующее задание (тяни)')] }];
    cards[id] = card(id, q.pos[0], q.pos[1], [h('span', { cls: 'who', style: `color:${charCol(q.giver)}` }, q.title || id), h('span', { cls: 'id' }, id)], body, outs);
    if (id === cur && !sel) sel = id;
  }
  drawEdges();
  $('hint').textContent = 'Цепочки заданий: тяни «+ следующее задание» на другое задание · Delete — удалить связь или задание';
}
function portPos(el) { const r = el.getBoundingClientRect(), m = mid.getBoundingClientRect(); return [(r.left + r.width / 2 - m.left - view.x) / view.k, (r.top + r.height / 2 - m.top - view.y) / view.k]; }
function inPos(key) { const c = cards[key]; if (!c) return null; return portPos(c.c.querySelector('.port.in')); }
function curve(a, b) { const dx = Math.max(40, Math.abs(b[0] - a[0]) * 0.5); return `M${a[0]},${a[1]} C${a[0] + dx},${a[1]} ${b[0] - dx},${b[1]} ${b[0]},${b[1]}`; }
function drawEdges() {
  svg.innerHTML = '';
  for (const [from, c] of Object.entries(cards)) for (const out of c.outs) {
    if (!out.to || !cards[out.to]) continue;
    const a = portPos(out.el), b = inPos(out.to);
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', curve(a, b));
    const ek = from + '|' + out.key; if (selEdge === ek) p.classList.add('sel'); if (out.key.startsWith('go') || out.fixed) p.classList.add('go');
    p.onmousedown = (e) => { e.stopPropagation(); selEdge = ek; sel = null; drawEdges(); renderInspector(); };
    svg.append(p);
  }
}
// перетаскивание карточки
function startDrag(e, key, c) {
  if (e.button !== 0) return; e.stopPropagation(); e.preventDefault();
  const obj = tab === 'dlg' ? S.dialogues[cur].nodes[key] : S.quests[key]; const p0 = obj.pos.slice(), mx = e.clientX, my = e.clientY; let moved = false;
  sel = key; selEdge = null; for (const q of world.querySelectorAll('.card.sel')) q.classList.remove('sel'); c.classList.add('sel'); renderInspector();
  const mv = (ev) => { const dx = (ev.clientX - mx) / view.k, dy = (ev.clientY - my) / view.k; if (!moved && Math.hypot(dx, dy) > 2) { moved = true; undo.push(JSON.stringify(S)); } obj.pos = [Math.round((p0[0] + dx) / 10) * 10, Math.round((p0[1] + dy) / 10) * 10]; c.style.left = obj.pos[0] + 'px'; c.style.top = obj.pos[1] + 'px'; drawEdges(); };
  const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); if (moved) { dirty = true; renderStatus(); } };
  addEventListener('mousemove', mv); addEventListener('mouseup', up);
}
// связь: из выхода на карточку
function startLink(e, from, outKey, portEl) {
  e.stopPropagation(); e.preventDefault();
  const tmp = document.createElementNS('http://www.w3.org/2000/svg', 'path'); tmp.classList.add('drag'); svg.append(tmp);
  const a = portPos(portEl);
  const mv = (ev) => { const m = mid.getBoundingClientRect(); tmp.setAttribute('d', curve(a, [(ev.clientX - m.left - view.x) / view.k, (ev.clientY - m.top - view.y) / view.k])); };
  const up = (ev) => {
    removeEventListener('mousemove', mv); removeEventListener('mouseup', up); tmp.remove();
    const t = document.elementFromPoint(ev.clientX, ev.clientY), c = t && t.closest('.card'); if (!c) { drawEdges(); return; }
    const to = c.dataset.k; if (to === from && tab === 'quest') return;
    edit(() => setLink(from, outKey, to));
  };
  addEventListener('mousemove', mv); addEventListener('mouseup', up);
}
function setLink(from, outKey, to) {
  if (tab === 'dlg') {
    const n = S.dialogues[cur].nodes[from]; const [k, i] = outKey.split(':');
    if (k === 'next') n.next = to; else if (k === 'opt') n.opts[+i].to = to; else if (k === 'go') n.go[+i].to = to;
  } else {
    const q = S.quests[from]; q.next ||= []; const [, i] = outKey.split(':');
    if (i === '+') { if (!q.next.includes(to)) q.next.push(to); } else q.next[+i] = to;
  }
}
function delEdge(ek) {
  const [from, outKey] = ek.split('|'); const [k, i] = outKey.split(':');
  if (k === 'via') { status('Эту связь задаёт действие quest:start в сцене — удали его там', true); return; }
  edit(() => {
    if (tab === 'dlg') { const n = S.dialogues[cur].nodes[from]; if (k === 'next') delete n.next; else if (k === 'opt') delete n.opts[+i].to; else if (k === 'go') delete n.go[+i].to; }
    else { const q = S.quests[from]; q.next.splice(+i, 1); }
    selEdge = null;
  });
}
// ---------------------------------------------------------------- торговцы: реплики по случаям (вместо графа — таблица)
// правка строки не перерисовывает таблицу (фокус не теряется); добавить/убрать — перерисовывает
function quiet(fn) { undo.push(JSON.stringify(S)); if (undo.length > 80) undo.shift(); fn(); dirty = true; renderStatus(); renderList(); }
let focusAfter = null;
function renderSheet() {
  const el = $('sheet'); el.innerHTML = '';
  const C = S.chars[cur]; if (!isVendor(C)) { el.append(h('div', { cls: 'sub' }, 'Торговцев нет — добавь кнопкой ＋')); return; }
  const B = C.barks;
  el.append(h('h2', { style: `color:${C.col || 'var(--acc)'}` }, C.nm || cur, h('span', { style: 'color:var(--dim);font-size:13px;font-weight:400' }, `  ${C.role || ''} · ${cur}`)),
    h('div', { cls: 'sub' }, (SHOP_WHERE[cur] || 'В игре пока не стоит — место задаётся в коде.') + ' Реплика выбирается случайно из подходящих по условию. Enter — новая строка ниже.'));
  for (const [kind, title, when] of kindsOf(cur, B)) {
    const L = B[kind] || [];
    const box = h('div', { cls: 'kind' }, h('h4', {}, title + (L.length ? `  · ${L.length}` : '')), h('div', { cls: 'when' }, when));
    if (L.length) box.append(h('div', { cls: 'hd' }, h('span'), h('span', {}, 'Реплика'), h('span', {}, 'Условие (пусто — всегда)'), h('span')));
    else box.append(h('div', { cls: 'empty' }, 'Реплик нет — торговец промолчит.'));
    L.forEach((x, i) => {
      const o = typeof x === 'string' ? { text: x } : { ...x };
      const t = h('textarea', { rows: 1, placeholder: 'Текст реплики' }); t.value = o.text || '';
      const grow = () => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }; t.oninput = grow; requestAnimationFrame(grow); setTimeout(grow, 0);
      const c = h('input', { type: 'text', cls: 'cond', placeholder: 'hub, raid, flag:…' }); c.value = o.if || '';
      const put = () => quiet(() => { const v = { text: t.value }; if (c.value.trim()) v.if = c.value.trim(); B[kind][i] = v.if ? v : v.text; row.classList.toggle('bad', !t.value.trim()); });
      t.onchange = put; c.onchange = put;
      t.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); put(); focusAfter = [kind, i + 1]; edit(() => { B[kind].splice(i + 1, 0, ''); }); } };
      const row = h('div', { cls: 'ln' + (o.text && o.text.trim() ? '' : ' bad'), 'data-k': kind, 'data-i': i }, h('span', { cls: 'n' }, i + 1), t, c,
        h('button', { cls: 'mini bad', title: 'Убрать реплику', onclick: () => edit(() => { B[kind].splice(i, 1); if (!B[kind].length) delete B[kind]; }) }, '×'));
      box.append(row);
    });
    box.append(h('button', { cls: 'mini', style: 'margin:4px 0 0 28px', onclick: () => { focusAfter = [kind, L.length]; edit(() => { (B[kind] ||= []).push(''); }); } }, '+ реплика'));
    el.append(box);
  }
  if (focusAfter) { const q = el.querySelector(`.ln[data-k="${focusAfter[0]}"][data-i="${focusAfter[1]}"] input`); focusAfter = null; if (q) q.focus(); }
}
// сдвиг, масштаб, новый узел
mid.onmousedown = (e) => {
  if (e.target.closest('.card') || e.target.closest('#sheet') || e.target.tagName === 'path') return;
  sel = null; selEdge = null; renderGraph(); renderInspector();
  const mx = e.clientX - view.x, my = e.clientY - view.y;
  const mv = (ev) => { view.x = ev.clientX - mx; view.y = ev.clientY - my; applyView(); };
  const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); drawEdges(); };
  addEventListener('mousemove', mv); addEventListener('mouseup', up);
};
mid.onwheel = (e) => {
  if (e.target.closest('#sheet')) return;
  e.preventDefault(); const m = mid.getBoundingClientRect(), px = e.clientX - m.left, py = e.clientY - m.top;
  const k2 = Math.min(1.8, Math.max(0.3, view.k * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
  view.x = px - (px - view.x) * (k2 / view.k); view.y = py - (py - view.y) * (k2 / view.k); view.k = k2; applyView(); drawEdges();
};
mid.ondblclick = (e) => {
  if (e.target.closest('.card') || e.target.closest('#sheet')) return;
  const m = mid.getBoundingClientRect(), x = (e.clientX - m.left - view.x) / view.k, y = (e.clientY - m.top - view.y) / view.k;
  if (tab === 'dlg' && S.dialogues[cur]) { const N = S.dialogues[cur].nodes; const id = newId('n', N); edit(() => { N[id] = { who: 'npc', text: 'Новая реплика', emo: 'neutral', pos: [Math.round(x / 10) * 10, Math.round(y / 10) * 10] }; sel = id; }); }
  else if (tab === 'quest') { const id = prompt('Имя задания (латиницей):', newId('quest_', S.quests)); if (!id || S.quests[id]) return; edit(() => { S.quests[id] = { title: 'Новое задание', giver: 'shoha', desc: '', steps: [{ text: 'Сделать что-то', done: 'flag:' + id + '_done' }], pos: [Math.round(x), Math.round(y)] }; cur = id; sel = id; }); }
};
addEventListener('keydown', (e) => {
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') { e.preventDefault(); save(); return; }
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !typing) { e.preventDefault(); doUndo(); return; }
  if (typing) return;
  if (e.code === 'Delete' || e.code === 'Backspace') {
    if (selEdge) delEdge(selEdge);
    else if (sel && tab === 'dlg') delNode(sel);
    else if (sel && tab === 'quest') delQuest(sel);
  }
});
function delNode(id) {
  const D = S.dialogues[cur]; if (id === D.start && !confirm('Это стартовый узел. Удалить?')) return;
  edit(() => { delete D.nodes[id]; for (const n of Object.values(D.nodes)) { if (n.next === id) delete n.next; for (const o of n.opts || []) if (o.to === id) delete o.to; for (const g of n.go || []) if (g.to === id) delete g.to; } sel = null; });
}
function delQuest(id) { if (!confirm(`Удалить задание «${id}»?`)) return; edit(() => { delete S.quests[id]; for (const q of Object.values(S.quests)) q.next = (q.next || []).filter((n) => n !== id); cur = firstOf('quest'); sel = null; }); }

// ---------------------------------------------------------------- инспектор
const R = () => $('right');
const lab = (t) => h('label', {}, t);
// поле ввода, привязанное к объекту: меняет данные и перерисовывает граф (без потери фокуса)
function field(obj, key, o = {}) {
  const val = obj[key];
  let el;
  if (o.type === 'select') { el = h('select'); for (const [v, t] of o.list) { const op = h('option', { value: v }, t); if (String(val ?? '') === String(v)) op.selected = true; el.append(op); } el.onchange = () => commit(el.value); }
  else if (o.type === 'area') { el = h('textarea', { rows: o.rows || 3 }); el.value = val ?? ''; el.onchange = () => commit(el.value); }
  else if (o.type === 'bool') { el = h('input', { type: 'checkbox' }); el.checked = !!val; el.onchange = () => commit(el.checked); }
  else if (o.type === 'color') { el = h('input', { type: 'color' }); el.value = val || '#ffd060'; el.onchange = () => commit(el.value); }
  else { el = h('input', { type: 'text', placeholder: o.ph || '' }); el.value = val ?? ''; el.onchange = () => commit(el.value); }
  function commit(v) { edit(() => { if (o.set) o.set(v); else if (v === '' && o.omit) delete obj[key]; else obj[key] = v; }); }
  return el;
}
// список строк (действия): одна на строку
function linesField(obj, key, ph) {
  const el = h('textarea', { rows: Math.max(2, (obj[key] || []).length + 1), placeholder: ph || 'по одному на строку' }); el.value = (obj[key] || []).join('\n');
  el.onchange = () => edit(() => { const L = el.value.split('\n').map((s) => s.trim()).filter(Boolean); if (L.length) obj[key] = L; else delete obj[key]; });
  return el;
}
function helpSelect(list, onPick, title) { const s = h('select', { title }); s.append(h('option', { value: '' }, title)); for (const [c, t] of list) s.append(h('option', { value: c }, `${c} — ${t}`)); s.onchange = () => { if (s.value) onPick(s.value); s.value = ''; }; return s; }
function addTo(area, v) { area.value = (area.value ? area.value.replace(/\s+$/, '') + '\n' : '') + v; area.dispatchEvent(new Event('change')); }
const nodeList = (D, withEnd = true) => [...(withEnd ? [['', '— конец']] : []), ...Object.keys(D.nodes).map((k) => [k, `${k}: ${String((Array.isArray(D.nodes[k].text) ? D.nodes[k].text[0] : D.nodes[k].text) || (D.nodes[k].go ? 'развилка' : '')).slice(0, 34)}`])];
const charList = (withNpc) => [...(withNpc ? [['npc', 'собеседница диалога'], ['hero', `${S.chars.hero?.nm || 'Санко'} (героиня)`]] : []), ...Object.entries(S.chars).filter(([k]) => !withNpc || k !== 'hero').map(([k, c]) => [k, `${c.nm || k} (${k})`])];

function renderInspector() {
  const r = R(); r.innerHTML = '';
  if (tab === 'dlg') { const D = S.dialogues[cur]; if (!D) { r.append(h('div', { cls: 'note' }, 'Создай диалог кнопкой ＋')); return; } if (sel && D.nodes[sel]) inspNode(r, D, sel); else inspDialogue(r, D); }
  else if (tab === 'quest') { const Q = S.quests[sel || cur]; if (Q) inspQuest(r, sel || cur, Q); else r.append(h('div', { cls: 'note' }, 'Создай задание кнопкой ＋ или двойным кликом по фону')); }
  else if (tab === 'rule') { const Rl = S.rules[cur]; if (Rl) inspRule(r, Rl); else r.append(h('div', { cls: 'note' }, 'Создай правило кнопкой ＋')); }
  else if (tab === 'shop') { const C = S.chars[cur]; if (isVendor(C)) inspVendor(r, cur, C); else r.append(h('div', { cls: 'note' }, 'Добавь торговца кнопкой ＋')); }
  else { const C = S.chars[cur]; if (C) inspChar(r, cur, C); }
  if (selEdge) r.prepend(h('div', { cls: 'box' }, 'Выделена связь. ', h('button', { cls: 'mini bad', onclick: () => delEdge(selEdge) }, 'Удалить связь (Delete)')));
}
function inspDialogue(r, D) {
  r.append(h('h3', {}, 'Диалог'), lab('Имя (латиницей)'), renameField(cur, S.dialogues, (nid) => { cur = nid; }),
    lab('Название'), field(D, 'title'), lab('Собеседница (npc)'), field(D, 'npc', { type: 'select', list: charList(false) }),
    lab('Стартовый узел'), field(D, 'start', { type: 'select', list: nodeList(D, false) }),
    h('div', { cls: 'note' }, 'Имена, по которым игра ищет диалоги: talk_<жилец> — разговор у станции (talk_shoha, talk_wick…), raid_<спутница> — разговор в рейде вне боя (raid_kanna), shop_<торговец> — «Поговорить» в лавке рейда (shop_ripple, shop_echo…), recruit_<торговец> — позвать в Убежище, intro_rescue / intro_depot / radio_drema — вступление. Остальные зовутся действиями scene:… и talk:… из заданий, правил и других диалогов.'),
    h('div', { cls: 'row', style: 'margin-top:10px;flex-wrap:wrap' },
      h('button', { onclick: () => playPreview(cur) }, '▶ Проиграть'),
      h('button', { onclick: () => window.open('index.html?dlg=' + encodeURIComponent(cur), '_blank') }, 'Тест в игре ↗'),
      h('button', { onclick: () => edit(() => { for (const n of Object.values(D.nodes)) delete n.pos; }) }, 'Разложить заново'),
      h('button', { cls: 'bad', onclick: () => { if (confirm(`Удалить диалог «${cur}»?`)) edit(() => { delete S.dialogues[cur]; cur = firstOf('dlg'); }); } }, 'Удалить')),
    h('div', { cls: 'note' }, '«Тест в игре» открывает депо и сразу играет диалог с собеседницей (если её нет в депо — она встаёт перед Санко). Прогресс при этом меняется — для проверки удобно отладочное «Сбросить прогресс» (F9).'));
}
function renameField(id, coll, after) {
  const el = h('input', { type: 'text' }); el.value = id;
  el.onchange = () => { const nid = el.value.trim(); if (!nid || nid === id || coll[nid]) { el.value = id; return; } edit(() => { coll[nid] = coll[id]; delete coll[id]; renameRefs(id, nid, coll); after(nid); }); };
  return el;
}
// переименование: ссылки тоже переезжают
function renameRefs(a, b, coll) {
  if (coll === S.dialogues) { const fix = (L) => L && L.map((x) => x.replace(new RegExp(`^(scene|talk):${a}$`), `$1:${b}`)); for (const D of Object.values(S.dialogues)) for (const n of Object.values(D.nodes || {})) { if (n.do) n.do = fix(n.do); for (const o of n.opts || []) if (o.do) o.do = fix(o.do); } for (const Q of Object.values(S.quests)) { Q.onStart = fix(Q.onStart); Q.onDone = fix(Q.onDone); } for (const Rl of S.rules) Rl.do = fix(Rl.do); }
  if (coll === S.quests) { const fix = (L) => L && L.map((x) => x.replace(new RegExp(`^quest:(start|done):${a}$`), `quest:$1:${b}`)); const fixC = (c) => c && c.replace(new RegExp(`quest:${a}=`, 'g'), `quest:${b}=`); for (const D of Object.values(S.dialogues)) for (const n of Object.values(D.nodes || {})) { if (n.do) n.do = fix(n.do); for (const o of n.opts || []) { if (o.do) o.do = fix(o.do); o.if = fixC(o.if); } for (const g of n.go || []) g.if = fixC(g.if); } for (const Q of Object.values(S.quests)) { Q.onStart = fix(Q.onStart); Q.onDone = fix(Q.onDone); Q.next = (Q.next || []).map((n) => (n === a ? b : n)); } for (const Rl of S.rules) { Rl.do = fix(Rl.do); Rl.when = fixC(Rl.when); } }
}
function inspNode(r, D, id) {
  const n = D.nodes[id], router = !!n.go && !n.text;
  r.append(h('h3', {}, router ? 'Развилка' : 'Реплика'),
    lab('Имя узла'), (() => { const el = h('input', { type: 'text' }); el.value = id; el.onchange = () => { const nid = el.value.trim(); if (!nid || nid === id || D.nodes[nid]) { el.value = id; return; } edit(() => { D.nodes[nid] = n; delete D.nodes[id]; if (D.start === id) D.start = nid; for (const m of Object.values(D.nodes)) { if (m.next === id) m.next = nid; for (const o of m.opts || []) if (o.to === id) o.to = nid; for (const g of m.go || []) if (g.to === id) g.to = nid; } sel = nid; }); }; return el; })(),
    h('div', { cls: 'row', style: 'margin-top:6px' },
      h('button', { cls: 'mini', onclick: () => edit(() => { D.start = id; }) }, D.start === id ? '▶ стартовый' : 'Сделать стартовым'),
      h('button', { cls: 'mini', onclick: () => edit(() => { if (router) { delete n.go; n.who = 'npc'; n.text = 'Новая реплика'; } else { n.go = [{ if: 'flag:x', to: '' }, { to: '' }]; delete n.text; delete n.opts; delete n.next; } }) }, router ? 'Сделать репликой' : 'Сделать развилкой'),
      h('button', { cls: 'mini bad', onclick: () => delNode(id) }, 'Удалить')));
  if (router) {
    r.append(lab('Переходы — первый подходящий'));
    (n.go || []).forEach((g, i) => r.append(h('div', { cls: 'box' }, lab('Если (пусто — иначе)'), field(g, 'if', { omit: true, ph: 'module:armory>=1' }), lab('Куда'), field(g, 'to', { type: 'select', list: nodeList(D) }),
      h('button', { cls: 'mini bad', onclick: () => edit(() => n.go.splice(i, 1)) }, 'убрать'))));
    r.append(h('button', { cls: 'mini', onclick: () => edit(() => n.go.push({ to: '' })) }, '+ переход'));
    return;
  }
  r.append(lab('Кто говорит'), field(n, 'who', { type: 'select', list: charList(true) }), lab('Эмоция'), field(n, 'emo', { type: 'select', list: EMO }));
  const variants = Array.isArray(n.text) ? n.text : [n.text ?? ''];
  r.append(lab(variants.length > 1 ? 'Текст — варианты (берётся случайный)' : 'Текст'));
  variants.forEach((t, i) => { const a = h('textarea', { rows: 3 }); a.value = t || ''; a.onchange = () => edit(() => { const v = Array.isArray(n.text) ? n.text.slice() : [n.text ?? '']; v[i] = a.value; n.text = v.length > 1 ? v : v[0]; }); r.append(h('div', { cls: 'row' }, a, variants.length > 1 ? h('button', { cls: 'mini bad', onclick: () => edit(() => { const v = n.text.slice(); v.splice(i, 1); n.text = v.length > 1 ? v : v[0]; }) }, '×') : null)); });
  r.append(h('button', { cls: 'mini', onclick: () => edit(() => { n.text = [...(Array.isArray(n.text) ? n.text : [n.text ?? '']), '']; }) }, '+ вариант текста'));
  const acts = linesField(n, 'do'); r.append(lab('Действия после реплики'), acts, helpSelect(ACT_HELP, (v) => addTo(acts, v), 'вставить действие…'));
  r.append(lab('Варианты ответа Санко'));
  (n.opts || []).forEach((o, i) => {
    const oa = linesField(o, 'do');
    r.append(h('div', { cls: 'box' }, lab(`${i + 1}. Текст`), field(o, 'text'), lab('Ведёт к'), field(o, 'to', { type: 'select', list: nodeList(D), omit: true }),
      lab('Показывать, если'), field(o, 'if', { omit: true, ph: 'пусто — всегда' }), lab('Действия при выборе'), oa, helpSelect(ACT_HELP, (v) => addTo(oa, v), 'вставить действие…'),
      h('div', { cls: 'row', style: 'margin-top:4px' }, i > 0 ? h('button', { cls: 'mini', onclick: () => edit(() => { const t = n.opts[i - 1]; n.opts[i - 1] = n.opts[i]; n.opts[i] = t; }) }, '↑') : null,
        h('button', { cls: 'mini bad', onclick: () => edit(() => { n.opts.splice(i, 1); if (!n.opts.length) delete n.opts; }) }, 'убрать вариант'))));
  });
  r.append(h('div', { cls: 'row' }, h('button', { cls: 'mini', onclick: () => edit(() => { (n.opts ||= []).push({ text: 'Ответ' }); delete n.next; }) }, '+ вариант ответа')));
  if (!(n.opts || []).length) r.append(lab('Далее (без вариантов)'), field(n, 'next', { type: 'select', list: nodeList(D), omit: true }));
  r.append(h('div', { cls: 'note' }, 'Подстановки в тексте: {debt} {money} {fails} {bosses}. Условия и действия — «Справка».'));
}
function inspQuest(r, id, q) {
  r.append(h('h3', {}, 'Задание'), lab('Имя (латиницей)'), renameField(id, S.quests, (nid) => { cur = nid; sel = nid; }),
    lab('Название'), field(q, 'title'), lab('Кто дал'), field(q, 'giver', { type: 'select', list: [['', '—'], ...charList(false)], omit: true }), lab('Описание'), field(q, 'desc', { type: 'area' }));
  r.append(lab('Шаги — задание закрывается, когда выполнены все'));
  (q.steps ||= []).forEach((p, i) => r.append(h('div', { cls: 'box' }, lab(`${i + 1}. Текст`), field(p, 'text'), lab('Выполнен, когда'), field(p, 'done', { ph: 'module:gen>=1' }),
    h('button', { cls: 'mini bad', onclick: () => edit(() => q.steps.splice(i, 1)) }, 'убрать шаг'))));
  r.append(h('button', { cls: 'mini', onclick: () => edit(() => q.steps.push({ text: 'Новый шаг', done: 'flag:x' })) }, '+ шаг'));
  const a1 = linesField(q, 'onStart'), a2 = linesField(q, 'onDone');
  r.append(lab('При старте'), a1, helpSelect(ACT_HELP, (v) => addTo(a1, v), 'вставить действие…'), lab('При выполнении'), a2, helpSelect(ACT_HELP, (v) => addTo(a2, v), 'вставить действие…'));
  r.append(lab('Дальше по цепочке'), h('div', { cls: 'note' }, (q.next || []).length ? q.next.map((n) => S.quests[n]?.title || n).join(', ') : 'нет — тяни в графе из «+ следующее задание»'));
  r.append(h('div', { cls: 'row', style: 'margin-top:10px' }, h('button', { cls: 'bad', onclick: () => delQuest(id) }, 'Удалить задание')));
  r.append(h('div', { cls: 'note' }, 'Задание начинают действием quest:start:' + id + ' — в диалоге, другом задании или правиле.'));
}
function inspRule(r, Rl) {
  const a = linesField(Rl, 'do');
  r.append(h('h3', {}, 'Правило'), lab('Имя'), field(Rl, 'id'), lab('Когда'), field(Rl, 'when', { ph: 'quest:doc=active & bosses>=1' }),
    lab('Что сделать'), a, helpSelect(ACT_HELP, (v) => addTo(a, v), 'вставить действие…'), lab('Только один раз'), field(Rl, 'once', { type: 'bool' }),
    h('div', { cls: 'note' }, 'Правила проверяются в депо, в конце рейда и после победы над боссом.'),
    h('div', { cls: 'row', style: 'margin-top:10px' }, h('button', { cls: 'bad', onclick: () => { if (confirm('Удалить правило?')) edit(() => { S.rules.splice(cur, 1); cur = firstOf('rule'); }); } }, 'Удалить')));
}
function inspChar(r, id, C) {
  r.append(h('h3', {}, 'Персонаж'), lab('Ключ'), renameField(id, S.chars, (nid) => { cur = nid; for (const D of Object.values(S.dialogues)) { if (D.npc === id) D.npc = nid; for (const n of Object.values(D.nodes || {})) if (n.who === id) n.who = nid; } for (const Q of Object.values(S.quests)) if (Q.giver === id) Q.giver = nid; }),
    lab('Имя'), field(C, 'nm'), lab('Подпись (роль)'), field(C, 'role', { omit: true }), lab('Цвет имени'), field(C, 'col', { type: 'color' }),
    lab('Модель (для «Теста в игре», если её нет в депо)'), field(C, 'model', { omit: true, ph: 'Mora, Wick, Patch, Doc' }),
    h('div', { cls: 'note' }, 'Ключ hero — героиня. Ключи жильцов совпадают с игрой: shoha, wick, patch, doc.'));
}

// торговец: имя, подпись, цвет, голос; разговоры с ним — ссылки в диалоги (открыть или создать)
function inspVendor(r, id, C) {
  const voice = h('input', { type: 'range', min: '0.7', max: '1.8', step: '0.05' }); voice.value = C.voice || 1.2;
  const vLab = h('span', { style: 'color:var(--dim)' }, ' ' + (+voice.value).toFixed(2));
  voice.oninput = () => { vLab.textContent = ' ' + (+voice.value).toFixed(2); };
  voice.onchange = () => quiet(() => { C.voice = +voice.value; });
  r.append(h('h3', {}, isAlly(id) ? 'Спутница' : 'Торговец'), lab('Имя'), field(C, 'nm'), lab('Подпись (роль)'), field(C, 'role', { omit: true }), lab('Цвет имени'), field(C, 'col', { type: 'color' }),
    lab('Голос — высота «бормотания» при печати реплики'), h('div', { cls: 'row' }, voice, vLab, h('button', { cls: 'mini', onclick: () => blip(id, +voice.value) }, '▶')),
    h('div', { cls: 'note' }, `Ключ: ${id}. По нему игра находит торговца — менять его нельзя. ${SHOP_WHERE[id] || ''}`));
  const link = (dlg, what, mk) => {
    const has = !!S.dialogues[dlg];
    return h('div', { cls: 'box' }, h('div', {}, h('b', {}, what), h('span', { style: 'color:var(--dim)' }, '  ' + dlg)),
      h('div', { cls: 'row', style: 'margin-top:4px' }, has
        ? h('button', { cls: 'mini', onclick: () => { tab = 'dlg'; cur = dlg; sel = null; renderAll(); } }, `Открыть (${Object.keys(S.dialogues[dlg].nodes || {}).length} узл.)`)
        : mk ? h('button', { cls: 'mini', onclick: () => edit(() => { S.dialogues[dlg] = mk(); tab = 'dlg'; cur = dlg; sel = null; }) }, '+ Создать') : h('span', { cls: 'note' }, 'нет')));
  };
  const blank = (title) => () => ({ title, npc: id, start: 'n1', nodes: { n1: { who: 'npc', text: 'Новая реплика', emo: 'neutral', pos: [0, 0] } } });
  r.append(lab('Разговоры'));
  if (isAlly(id)) {
    r.append(link('talk_' + id, 'В депо (E)', blank(`${C.nm || id} в депо`)), link('raid_' + id, 'В рейде, вне боя (E)', blank(`${C.nm || id} в рейде`)),
      h('div', { cls: 'note' }, 'В разговоре в рейде есть условия ally_hp<N (здоровье спутницы, %), ally:stay (ей велено стоять), zone:ID (зона рейда) и действия ally:stay / ally:follow (после разговора: стой здесь / за мной). Точки высадки: условие point:ID (дилемма точки решена) и действие point:ID (решить её разговором или заданием; ID — club, garage, portal, delovaya, pit).'));
    return;
  }
  if (!HUB_ONLY.includes(id) || S.dialogues['shop_' + id]) r.append(link('shop_' + id, 'В лавке рейда — «Поговорить»', blank(`${C.nm || id}: разговор в лавке`)));
  if (['wick', 'patch'].includes(id) || S.dialogues['recruit_' + id]) r.append(link('recruit_' + id, 'Позвать в Убежище', blank(`Рейд: позвать ${C.nm || id}`)));
  if (['shoha', 'wick', 'patch', 'doc'].includes(id) || S.dialogues['talk_' + id]) r.append(link('talk_' + id, 'В депо — у станции (E)', blank(`${C.nm || id} у станции`)));
  r.append(h('div', { cls: 'note' }, 'Вариант ответа без «ведёт к» в разговоре в лавке возвращает к товару. Реплика без вариантов показывает кнопку «Дальше» или «К товару».'),
    h('div', { cls: 'row', style: 'margin-top:10px' }, h('button', { cls: 'bad', onclick: () => { if (confirm(`Убрать у «${C.nm || id}» все реплики торговли? Сам персонаж останется.`)) edit(() => { delete C.barks; cur = firstOf('shop'); }); } }, 'Убрать из торговцев')));
}
// «голос» торговца: короткие писки, как в игре при печати реплики
let actx = null, previewBank;
async function blip(id, rate) {
  try {
    actx ||= new AudioContext();
    await actx.resume();
    const cues = voiceLine(id, 'Санко, привет! Ну как дела?', rate);
    if (cues) {
      previewBank ||= await fetch('assets/sfx/' + voiceFile).then(r => r.arrayBuffer()).then(b => actx.decodeAudioData(b));
      const start = actx.currentTime;
      for (const c of cues) {
        const s = actx.createBufferSource(), gain = actx.createGain();
        s.buffer = previewBank; s.playbackRate.value = c.rate; gain.gain.value = c.vol;
        s.connect(gain).connect(actx.destination);
        s.start(start + (c.at-1)*.028, c.offset, c.duration);
      }
      return;
    }
    const t0 = actx.currentTime;
    for (let i = 0; i < 6; i++) { const o = actx.createOscillator(), g = actx.createGain(); o.type = 'square'; o.frequency.value = 520 * rate * (0.85 + Math.random() * 0.4); g.gain.setValueAtTime(0.0001, t0 + i * 0.056); g.gain.exponentialRampToValueAtTime(0.03, t0 + i * 0.056 + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.056 + 0.04); o.connect(g).connect(actx.destination); o.start(t0 + i * 0.056); o.stop(t0 + i * 0.056 + 0.05); }
  } catch (e) { }
}

// ---------------------------------------------------------------- проигрывание в редакторе (текстом)
function playPreview(id) {
  const D = S.dialogues[id]; let k = D.start; const log = h('div');
  const step = () => {
    for (let g = 0; g < 20; g++) { const n = D.nodes[k]; if (n && n.go && !n.text) { const j = n.go.find((x) => !x.if) || n.go[0]; k = j && j.to; } else break; }
    const n = D.nodes[k]; if (!n) { log.append(h('div', { cls: 'note' }, '— конец —')); return; }
    const who = n.who === 'npc' || !n.who ? D.npc : n.who, txt = Array.isArray(n.text) ? n.text[0] : n.text;
    log.append(h('div', { cls: 'say' }, h('b', { style: `color:${charCol(who)}` }, charName(who) + (n.emo && n.emo !== 'neutral' ? ` (${n.emo})` : '')), txt || '', n.do ? h('div', { cls: 'act' }, '⚙ ' + n.do.join(' · ')) : null));
    if ((n.opts || []).length) { const box = h('div'); n.opts.forEach((o) => box.append(h('button', { cls: 'opt', onclick: () => { box.remove(); log.append(h('div', { cls: 'act' }, `→ «${o.text}»` + (o.do ? '  ⚙ ' + o.do.join(' · ') : ''))); k = o.to; step(); } }, o.text + (o.if ? `  [если ${o.if}]` : '')))); log.append(box); }
    else { const b = h('button', { cls: 'opt', onclick: () => { b.remove(); k = n.next; step(); } }, n.next ? 'дальше ›' : 'конец'); log.append(b); }
    log.parentElement && (log.parentElement.scrollTop = 1e9);
  };
  modal(h('div', {}, h('h3', {}, '▶ ' + (D.title || id)), h('div', { cls: 'note' }, 'Условия не проверяются: развилки идут по ветке «иначе», варианты показаны все.'), log, h('div', { style: 'margin-top:10px' }, h('button', { onclick: closeModal }, 'Закрыть'))));
  step();
}

// ---------------------------------------------------------------- отрисовка
function renderAll() {
  for (const t of document.querySelectorAll('#top .tab')) t.classList.toggle('on', t.dataset.tab === tab);
  if (cur == null || (tab === 'dlg' && !S.dialogues[cur]) || (tab === 'quest' && !S.quests[cur]) || (tab === 'char' && !S.chars[cur]) || (tab === 'shop' && !isVendor(S.chars[cur])) || (tab === 'rule' && !S.rules[cur])) cur = firstOf(tab);
  renderList(); renderGraph(); renderInspector(); renderStatus();
}
$('bSave').onclick = save;
load();
