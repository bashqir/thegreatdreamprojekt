// Сюжетные данные: персонажи, диалоги, задания, правила — game/data/story.json (правится в редакторе сюжета, story.html).
// Здесь — загрузка, условия, действия, движок заданий. Сцены и камера — story.js, окна — main.js (через W.hooks.storyUi).
//
// Условие — строка, части через «&», «!» в начале — «не»:
//   money>=N  coins>=N (монеты рейда)  debt>0  fails>=N  bosses>=N  runs>=N  (сравнения: >= <= > < = !=)
//   module:ID>=N    res:ID    quest:ID=active|done|none    flag:ИМЯ    hub (в депо)    raid (в рейде)    true
// Действие — строка:
//   money:+N  money:-N   item:ID  item:ID*N   debt:N   pay_debt   res:ID
//   quest:start:ID   quest:done:ID   flag:ИМЯ   unflag:ИМЯ   reset:fails   reset:bosses
//   scene:ДИАЛОГ (сыграть в депо, когда вернётся)   cut:КАТСЦЕНА (так же)   talk:ДИАЛОГ (сразу после этого)   toast:ТЕКСТ
//   open:trade:МОДУЛЬ  open:upgrades:МОДУЛЬ  open:stash  open:sell   recruit (позвать в Убежище — в лавке рейда)
import { W } from './state.js';
import { hubState, modLv, hasRes, addRes } from './hideout.js';
import { newUid, autoPlace } from './loot.js';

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
const vars = (m) => { const s = st(m); return { money: m.money || 0, coins: (W.run && !W.run.hub && W.run.coins) || 0, debt: Math.max(0, s.debt || 0), fails: s.fails || 0, bosses: s.bosses || 0, runs: m.runs || 0, wins: m.wins || 0 }; };
// подстановки в тексте: {debt} {money} {coins} {fails} {bosses}
export function fill(m, text) { const v = vars(m); return String(text ?? '').replace(/\{(\w+)\}/g, (_, k) => (k in v ? fmt(v[k]) : `{${k}}`)); }

// ---------------------------------------------------------------- условия
const CMP = { '>=': (a, b) => a >= b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '<': (a, b) => a < b, '=': (a, b) => a == b, '!=': (a, b) => a != b };
function atom(m, s) {
  s = s.trim(); if (!s || s === 'true') return true;
  if (s[0] === '!') return !atom(m, s.slice(1));
  let mm;
  if ((mm = s.match(/^module:(\w+)\s*(>=|<=|!=|>|<|=)\s*(\d+)$/))) return CMP[mm[2]](modLv(m, mm[1]), +mm[3]);
  if ((mm = s.match(/^res:(\w+)$/))) return hasRes(m, mm[1]);
  if ((mm = s.match(/^quest:(\w+)\s*=\s*(active|done|none)$/))) { const q = st(m).q[mm[1]] || 'none'; return q === mm[2]; }
  if ((mm = s.match(/^flag:(\w+)$/))) return !!(st(m).flags || {})[mm[1]];
  if ((mm = s.match(/^intro\s*=\s*(\w+)$/))) return st(m).intro === mm[1];
  if (s === 'hub') return !!(W.run && W.run.hub);
  if (s === 'raid') return !!(W.run && !W.run.hub);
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
    if ((mm = a.match(/^money:([+-]?\d+)$/))) m.money = Math.max(0, (m.money || 0) + +mm[1]);
    else if ((mm = a.match(/^item:(\w+)(?:\*(\d+))?$/))) { for (let i = 0; i < (+mm[2] || 1); i++) autoPlace(m.stash, { uid: newUid(), id: mm[1], x: 0, y: 0, r: 0 }); }
    else if ((mm = a.match(/^debt:(\d+)$/))) s.debt = +mm[1];
    else if (a === 'pay_debt') { const left = Math.max(0, s.debt || 0), pay = Math.min(left, m.money || 0); if (pay > 0) { m.money -= pay; s.debt = left - pay; out.push(`toast:Шустрила взяла ${fmt(pay)} КР.` + (s.debt > 0 ? ` Осталось ${fmt(s.debt)} КР` : ' Долг закрыт')); } else out.push('toast:Кредитов нет'); }
    else if ((mm = a.match(/^res:(\w+)$/))) { addRes(m, mm[1]); if (W.run && W.run.meta && W.run.meta !== m) (W.run.meta.res ||= {})[mm[1]] = true; }
    else if ((mm = a.match(/^quest:start:(\w+)$/))) startQuest(m, mm[1], out);
    else if ((mm = a.match(/^quest:done:(\w+)$/))) doneQuest(m, mm[1], out);
    else if ((mm = a.match(/^flag:(\w+)$/))) (s.flags ||= {})[mm[1]] = true;
    else if ((mm = a.match(/^unflag:(\w+)$/))) { if (s.flags) delete s.flags[mm[1]]; }
    else if ((mm = a.match(/^reset:(fails|bosses)$/))) s[mm[1]] = 0;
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
