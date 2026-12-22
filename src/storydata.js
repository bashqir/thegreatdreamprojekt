// Сюжетные данные: персонажи, диалоги, задания, правила — game/data/story.json (правится в редакторе сюжета, story.html).
// Здесь — загрузка, условия, действия, движок заданий. Сцены и камера — story.js, окна — main.js (через W.hooks.storyUi).
//
// Условие — строка, части через «&», «!» в начале — «не»:
//   money>=N  coins>=N (монеты рейда)  debt>0  fails>=N  bosses>=N  runs>=N  (сравнения: >= <= > < = !=)
//   module:ID>=N    res:ID    quest:ID=active|done|none    flag:ИМЯ    hub (в депо)    raid (в рейде)    true
//   zone:ID (рейд в этой зоне)   ally:stay (спутнице велено стоять)   ally_hp<N (здоровье спутницы, %)
//   point:ID (дилемма точки высадки решена, поезд туда возит; ID — club, garage, portal, delovaya, pit)
//   count:ИМЯ>=N (счётчик: count:ИМЯ в действиях +1; buy_КЛЮЧ — сколько раз Санко покупала у торговца КЛЮЧ)
//   hp<N (здоровье Санко, %)   rnd<N (случайное 0…99, каждый раз новое)
//   бар клуба: bar:any  bar:heal  bar:ID напитка или бонус свежего (rate dmg speed armor regen crit reload) — такой напиток есть в продаже
//   crowd>=N  dancers>=N (посетители клуба в комнате, из них на танцполе)   guest:КЛЮЧ (гость в клубе — заготовка, W.room.guests)
// Подстановки в тексте: {debt} {money} {coins} {fails} {bosses} {hp} {crowd} {dancers}, в баре — {drink_any} {drink_heal} {drink_rate}…
// Действие — строка:
//   money:+N  money:-N   item:ID  item:ID*N   debt:N   pay_debt   res:ID
//   quest:start:ID   quest:done:ID   flag:ИМЯ   unflag:ИМЯ   reset:fails   reset:bosses   count:ИМЯ (+1)   count:ИМЯ=0
//   scene:ДИАЛОГ (сыграть в депо, когда вернётся)   cut:КАТСЦЕНА (так же)   talk:ДИАЛОГ (сразу после этого)   toast:ТЕКСТ
//   open:trade:МОДУЛЬ  open:upgrades:МОДУЛЬ  open:stash  open:sell   recruit (позвать в Убежище — в лавке рейда)
//   ally:stay  ally:follow (спутнице в рейде: стой здесь / за мной — после разговора)
//   point:ID (дилемма точки высадки решена: мини-задание или верный разговор; поезд теперь туда возит)
import { W } from './state.js';
import { jackieAct, jackieScore } from './jackie.js';
import { hubState, modLv, hasRes, addRes } from './hideout.js';
import { newUid, autoPlace } from './loot.js';
import { STATION, trialDone, winPoint } from './nav.js';

export const STORY = { v: 1, chars: {}, dialogues: {}, quests: {}, rules: [], cuts: {}, ready: false };
export async function loadStory() {
  try {
    const r = await fetch('data/story.json', { cache: 'no-store' });
    if (r.ok) Object.assign(STORY, await r.json());
  } catch (e) { console.warn('story.json', e); }
  STORY.ready = true;
  return STORY;
}
const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
export const charOf = (key) => STORY.chars[key] || { nm: key, col: '#ffd060' };

// ---------------------------------------------------------------- состояние сюжета в мете
const st = (m) => (m.story ||= { intro: 'new', q: {}, debt: 0, fails: 0, pending: [] });
// кого Санко берёт в рейд (m.squad; не задано — Канна, как companions.js squadOf; '' — никого)
const squadId = (m) => (m.squad !== undefined ? m.squad : 'kanna');
// ally_hp — здоровье спутницы в рейде, в процентах (нет спутницы — 100)
const allyHp = () => { const a = (W.allies || []).find((x) => x.ch && !x.lost); return a ? Math.round(a.dead ? 0 : (a.hp / a.maxHp) * 100) : 100; };
const heroHp = () => { const S = W.player && W.player.stats; return S && S.maxHp ? Math.round((S.hp / S.maxHp) * 100) : 100; };
// переменные, которые знают другие модули (shop.js — бар клуба, crowd.js — посетители): имя → функция; число или строка
export const STORY_VARS = {};
// свои условия вида ПРЕФИКС:АРГУМЕНТ (bar:heal, guest:jackie): префикс → (аргумент, мета) → да/нет
export const STORY_COND = {
  jackieTopic: (id,m) => !!m.story?.jackieTopics?.includes(id),
  jackieNew: (group,m) => !!dlgOf('shop_jackie')?.nodes[group]?.opts?.some(o =>
    o.if?.startsWith('!jackieTopic:') && cond(m,o.if)),
  jackie: (stage,m) => stage==='friendly' ? jackieScore(m)>=10 : stage==='calm' && jackieScore(m)>=0,
};
const vars = (m) => {
  const s = st(m), v = { money: m.money || 0, coins: (W.run && !W.run.hub && W.run.coins) || 0, debt: Math.max(0, s.debt || 0), fails: s.fails || 0, bosses: s.bosses || 0, runs: m.runs || 0, wins: m.wins || 0, ally_hp: allyHp(), hp: heroHp(), rnd: Math.floor(Math.random() * 100) };
  for (const [k, f] of Object.entries(STORY_VARS)) { try { v[k] = f(); } catch (e) { v[k] = 0; } }
  return v;
};
// подстановки в тексте: {debt} {money} {coins} {fails} {bosses} и всё из vars; строки как есть
export function fill(m, text) { const v = vars(m); return String(text ?? '').replace(/\{(\w+)\}/g, (_, k) => (k in v ? (typeof v[k] === 'string' ? v[k] : fmt(v[k])) : `{${k}}`)); }

// ---------------------------------------------------------------- условия
const CMP = { '>=': (a, b) => a >= b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '<': (a, b) => a < b, '=': (a, b) => a == b, '!=': (a, b) => a != b };
function atom(m, s) {
  s = s.trim(); if (!s || s === 'true') return true;
  if (s[0] === '!') return !atom(m, s.slice(1));
  let mm;
  if ((mm = s.match(/^module:(\w+)\s*(>=|<=|!=|>|<|=)\s*(\d+)$/))) return CMP[mm[2]](modLv(m, mm[1]), +mm[3]);
  if ((mm = s.match(/^res:(\w+)$/))) return hasRes(m, mm[1]);
  if ((mm = s.match(/^squad:(\w+)$/))) return squadId(m) === mm[1];
  if ((mm = s.match(/^quest:(\w+)\s*=\s*(active|done|none)$/))) { const q = st(m).q[mm[1]] || 'none'; return q === mm[2]; }
  if ((mm = s.match(/^flag:(\w+)$/))) return !!(st(m).flags || {})[mm[1]];
  if ((mm = s.match(/^intro\s*=\s*(\w+)$/))) return st(m).intro === mm[1];
  if (s === 'hub') return !!(W.run && W.run.hub);
  if (s === 'raid') return !!(W.run && !W.run.hub);
  if ((mm = s.match(/^zone:(\w+)$/))) return !!(W.run && !W.run.hub) && W.zoneId === mm[1];
  if (s === 'ally:stay') return (W.allies || []).some((a) => a.ch && a.mode === 'stay');
  if ((mm = s.match(/^count:(\w+)\s*(>=|<=|!=|>|<|=)\s*(\d+)$/))) return CMP[mm[2]]((st(m).cnt || {})[mm[1]] || 0, +mm[3]);
  if ((mm = s.match(/^(\w+):(\w+)$/)) && STORY_COND[mm[1]]) { try { return !!STORY_COND[mm[1]](mm[2], m); } catch (e) { return false; } }
  if ((mm = s.match(/^point:(\w+)$/))) { const P = STATION[mm[1]]; return !!P && m.nav ? (m.nav.open || []).includes(P.id) && trialDone(m, P) : false; }
  if ((mm = s.match(/^(\w+)\s*(>=|<=|!=|>|<|=)\s*(-?\d+)$/))) { const v = vars(m); if (mm[1] in v) return CMP[mm[2]](v[mm[1]], +mm[3]); }
  console.warn('условие?', s); return false;
}
export function cond(m, expr) { if (!expr) return true; return String(expr).split('&').every((a) => atom(m, a)); }

// ---------------------------------------------------------------- действия
// меняют мету; то, что про окна и речь (open, toast, talk, recruit), возвращают списком — их делает вызывающий
export function act(m, list, out = []) {
  for (const raw of list || []) {
    const a = String(raw).trim(); if (!a) continue; let mm;
    const s = st(m);
    if (W.storyPreview && !/^(toast|open|talk)/.test(a)) continue;   // просмотр вступления: прогресс не трогаем
    if (a.startsWith('jackie:')) jackieAct(m,a.slice(7));
    else if ((mm = a.match(/^money:([+-]?\d+)$/))) m.money = Math.max(0, (m.money || 0) + +mm[1]);
    else if ((mm = a.match(/^item:(\w+)(?:\*(\d+))?$/))) { for (let i = 0; i < (+mm[2] || 1); i++) autoPlace(m.stash, { uid: newUid(), id: mm[1], x: 0, y: 0, r: 0 }); }
    else if ((mm = a.match(/^debt:(\d+)$/))) s.debt = +mm[1];
    else if (a === 'pay_debt') { const left = Math.max(0, s.debt || 0), pay = Math.min(left, m.money || 0); if (pay > 0) { m.money -= pay; s.debt = left - pay; out.push(`toast:Шустрила взяла ${fmt(pay)} КР.` + (s.debt > 0 ? ` Осталось ${fmt(s.debt)} КР` : ' Долг закрыт')); } else out.push('toast:Кредитов нет'); }
    else if ((mm = a.match(/^squad:join:(\w+)$/))) m.squad = mm[1];
    else if (a === 'squad:leave') m.squad = '';
    else if ((mm = a.match(/^res:(\w+)$/))) { addRes(m, mm[1]); if (W.run && W.run.meta && W.run.meta !== m) (W.run.meta.res ||= {})[mm[1]] = true; }
    else if ((mm = a.match(/^quest:start:(\w+)$/))) startQuest(m, mm[1], out);
    else if ((mm = a.match(/^quest:done:(\w+)$/))) doneQuest(m, mm[1], out);
    else if ((mm = a.match(/^flag:(\w+)$/))) (s.flags ||= {})[mm[1]] = true;
    else if ((mm = a.match(/^unflag:(\w+)$/))) { if (s.flags) delete s.flags[mm[1]]; }
    else if ((mm = a.match(/^reset:(fails|bosses)$/))) s[mm[1]] = 0;
    else if ((mm = a.match(/^count:(\w+)(=0)?$/))) { s.cnt ||= {}; s.cnt[mm[1]] = mm[2] ? 0 : (s.cnt[mm[1]] || 0) + 1; }
    else if ((mm = a.match(/^point:(\w+)$/))) {
      const P = STATION[mm[1]];
      if (P && winPoint(m, P)) { if (W.run && W.run.meta && W.run.meta !== m) winPoint(W.run.meta, P); if (W.room && W.room.point === P) W.room.cell.trialWon = true; out.push('toast:Новая точка высадки: ' + P.nm); }
    }
    else if ((mm = a.match(/^scene:(\w+)$/))) (s.pending ||= []).push(mm[1]);
    else if ((mm = a.match(/^cut:(\w+)$/))) (s.pending ||= []).push('cut:' + mm[1]);
    else out.push(a);   // toast:… open:… talk:… recruit
  }
  return out;
}

// ---------------------------------------------------------------- задания
export function startQuest(m, id, out = []) {
  const s = st(m), Q = STORY.quests[id]; if (!Q || s.q[id]) return out;
  s.q[id] = 'active'; act(m, Q.onStart, out);
  return out;
}
export function doneQuest(m, id, out = []) {
  const s = st(m), Q = STORY.quests[id]; if (!Q || s.q[id] === 'done') return out;
  s.q[id] = 'done'; s.track = (s.track || []).filter((t) => t !== id);
  act(m, Q.onDone, out);
  for (const n of Q.next || []) startQuest(m, n, out);
  return out;
}
// шаги выполнены → задание закрыто (по цепочке); правила-триггеры. Вернёт действия про окна и речь
export function questTick(m) {
  const s = st(m), out = [];
  for (let guard = 0; guard < 8; guard++) {
    let changed = false;
    for (const [id, Q] of Object.entries(STORY.quests)) {
      if (s.q[id] !== 'active') continue;
      if ((Q.steps || []).length && Q.steps.every((p) => cond(m, p.done))) { doneQuest(m, id, out); changed = true; }
    }
    for (const R of STORY.rules || []) {
      if (R.once && (s.rules || []).includes(R.id)) continue;
      if (!cond(m, R.when)) continue;
      act(m, R.do, out); if (R.once) (s.rules ||= []).push(R.id); changed = true;
    }
    if (!changed) break;
  }
  return out;
}
// для книги заданий и строки депо
export function questView(m) {
  const s = st(m), list = [];
  for (const [id, Q] of Object.entries(STORY.quests)) {
    const state = s.q[id]; if (!state) continue;
    const steps = (Q.steps || []).map((p) => ({ text: fill(m, p.text), done: state === 'done' || cond(m, p.done) }));
    list.push({ id, state, title: Q.title || id, giver: Q.giver ? charOf(Q.giver) : null, desc: fill(m, Q.desc || ''), steps, tracked: (s.track || []).includes(id) });
  }
  return list;
}
export function toggleTrack(m, id) { const s = st(m); s.track ||= []; const i = s.track.indexOf(id); if (i >= 0) s.track.splice(i, 1); else s.track.push(id); }
// строки «◆ задание: текущий шаг» — отслеживаемые, а если ни одного не выбрано — все активные
export function questLinesOf(m) {
  const v = questView(m).filter((q) => q.state === 'active'); const tr = v.filter((q) => q.tracked);
  return (tr.length ? tr : v).map((q) => { const cur = q.steps.find((p) => !p.done) || q.steps[q.steps.length - 1]; return cur ? `${q.title}: ${cur.text}` : q.title; });
}

// ---------------------------------------------------------------- диалоги: обход дерева (без экрана — его делает story.js / shop.js)
export const dlgOf = (id) => STORY.dialogues[id] || null;
// узел-развилка (go): первый подходящий переход; текст — один из вариантов
export function resolve(m, D, id) {
  for (let g = 0; g < 16 && id; g++) {
    const n = D.nodes[id]; if (!n) return null;
    if (n.go && !n.text) { const j = n.go.find((x) => cond(m, x.if)); id = j ? j.to : null; continue; }
    return { id, n };
  }
  return null;
}
export const textOf = (m, n) => fill(m, Array.isArray(n.text) ? n.text[Math.floor(Math.random() * n.text.length)] : n.text);
export const optsOf = (m, n) => (n.opts || []).filter((o) => cond(m, o.if)).map((o) => ({ ...o, text: fill(m, o.text) }));
// ---------------------------------------------------------------- реплики торговцев: chars.<ключ>.barks.<случай> — строка или { text, if }
// случай выбирает игра (открыла торговлю, купила, не хватило денег…); из подходящих по условию берётся случайная, подряд — не одна и та же
export const BARK_KINDS = [['hi', 'Здоровается: открыли торговлю'], ['buy', 'Санко купила'], ['broke', 'Не хватает денег'], ['sell', 'Санко продала хабар'], ['bye', 'Прощается: торговлю закрыли']];
// у спутниц свои случаи (companions.js say, редактор — storyed.js ALLY_BARKS): lowhp, perch, melee, zone_<зона>
const lastBark = {};
export function bark(m, key, kind) {
  const L = (((STORY.chars[key] || {}).barks || {})[kind] || []).map((x) => (typeof x === 'string' ? { text: x } : x)).filter((x) => x && x.text && cond(m, x.if));
  if (!L.length) return null;
  const pool = L.length > 1 ? L.filter((x) => x.text !== lastBark[key + kind]) : L, t = pool[Math.floor(Math.random() * pool.length)].text;
  lastBark[key + kind] = t;
  return fill(m, t);
}
// кто говорит: npc — собеседница диалога, hero — Санко, иначе ключ персонажа
export function speaker(D, who) { const key = who === 'hero' ? 'hero' : !who || who === 'npc' ? D.npc : who; return { key, hero: key === 'hero', ...charOf(key) }; }
