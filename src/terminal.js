// Инфотерминал: новостная сводка из news.js. У каждого терминала своя (запоминается за комнатой),
// за забег без повторов, пока сводки не кончатся. Канон — docs/story_decisions.md.
import { W } from './state.js';
import { input } from './input.js';
import { hud } from './hud.js';
import { audio } from './audio.js';
import { NEWS } from './news.js';

let el = null;
function build() {
  const st = document.createElement('style');
  st.textContent = `
#termDlg { position: fixed; inset: 0; display: none; align-items: center; justify-content: center; z-index: 40; background: rgba(0,0,0,.55); }
#termDlg.on { display: flex; }
#termDlg .tpanel { position: relative; width: min(calc(var(--s) * 470px), 94vw); max-height: 86vh; display: flex; flex-direction: column; color: #9ee6ff; font-family: 'SGPix','Tiny5',monospace; font-size: var(--t0); line-height: 1.25; overflow: hidden;
  border: calc(var(--s) * 7px) solid transparent; border-image: var(--f-term) 7 fill / calc(var(--s) * 7px) repeat; image-rendering: pixelated; }
#termDlg .tpanel::after { content: ''; position: absolute; inset: 0; pointer-events: none; background: repeating-linear-gradient(0deg, rgba(0,0,0,.3) 0 var(--p1), transparent var(--p1) var(--p2)); }
#termDlg .t-hd { display: flex; justify-content: space-between; gap: var(--p6); color: #5ab8d8; text-transform: uppercase; border-bottom: var(--p1) solid #1e5a70; padding: var(--p2) var(--p6) var(--p2); }
#termDlg .t-title { padding: var(--p4) var(--p6) var(--p1); font-size: var(--t1); line-height: 1.05; color: #d8f6ff; text-transform: uppercase; text-shadow: var(--p1) var(--p1) 0 #02080c; }
#termDlg .t-body { padding: var(--p2) var(--p6) var(--p4); overflow-y: auto; scrollbar-color: #2a7a96 #04090d; }
#termDlg .t-body p { margin: var(--p4) 0; }
#termDlg .t-gl { color: #ff8a6a; animation: termGl 2.3s steps(1) infinite; }
@keyframes termGl { 0% { opacity: 1; } 47% { opacity: .25; } 52% { opacity: 1; transform: translateX(var(--p1)); } 55% { transform: none; } 80% { opacity: .6; } }
#termDlg .t-ft { color: #3a8aa8; text-transform: uppercase; display: flex; justify-content: space-between; border-top: var(--p1) solid #1e5a70; padding: var(--p2) var(--p6) var(--p2); }
#termDlg .t-blink { animation: termBlink 1s steps(2) infinite; }
#termDlg .t-opt { padding: var(--p2) var(--p3); margin: var(--p2) 0; cursor: pointer; border-left: var(--p1) solid #1e5a70; color: #6fb4cc; }
#termDlg .t-opt b { color: #9ee6ff; font-weight: normal; text-transform: uppercase; }
#termDlg .t-opt.sel { background: rgba(58,216,240,.13); border-left-color: #3ad8f0; }
#termDlg .t-opt.sel b { color: #e8fcff; }
#termDlg .t-opt .t-sub { display: block; margin-top: var(--p1); color: #4a9ab8; }
@keyframes termBlink { 50% { opacity: 0; } }`;
  document.head.append(st);
  el = document.createElement('div'); el.id = 'termDlg';
  el.innerHTML = `<div class="tpanel"><div class="t-hd"><span class="t-src"></span><span class="t-date"></span></div><div class="t-title"></div><div class="t-body"></div>
    <div class="t-ft"><span></span><span class="t-blink">█</span></div></div>`;
  el.addEventListener('click', (e) => { if (e.target === el) closeTerminal(); });
  document.body.append(el);
}
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const markup = (s) => esc(s).replace(/~([^~]+)~/g, '<span class="t-gl">$1</span>');
// какая сводка у этого терминала: запоминаем за комнатой, новые — из ещё не прочитанных за забег
function pickNews(pr) {
  const st = W.room?.cell?.state, key = pr ? pr.key : 'x';
  const memo = st ? (st.news ||= {}) : {};
  if (memo[key] != null) return NEWS[memo[key]];
  const seen = W.run ? (W.run.newsSeen ||= new Set()) : new Set();
  let pool = NEWS.map((_, i) => i).filter((i) => !seen.has(i) && !Object.values(memo).includes(i));
  if (!pool.length) pool = NEWS.map((_, i) => i);
  const i = pool[Math.floor(Math.random() * pool.length)];
  memo[key] = i; seen.add(i);
  return NEWS[i];
}
export function openTerminal(pr) {
  if (W.mode !== 'play') return;
  if (!el) build();
  const n = pickNews(pr);
  el.querySelector('.t-src').innerHTML = markup(n.src); el.querySelector('.t-date').innerHTML = markup(n.date || '');
  el.querySelector('.t-title').innerHTML = markup(n.title);
  el.querySelector('.t-ft').firstElementChild.textContent = '';
  const body = el.querySelector('.t-body'); body.innerHTML = n.body.map((p) => `<p>${markup(p)}</p>`).join(''); body.scrollTop = 0; body.onclick = null;
  W.mode = 'term'; input.unlock(); hud.prompt(null);
  el.classList.add('on');
  audio.cue('click', 'btn1', { vol: 0.45, rev: 0.2, rate: 0.8 });
}
export function closeTerminal() {
  if (!el || W.mode !== 'term') return;
  el.classList.remove('on');
  W.mode = 'play';
  audio.cue('tick', 'btn0', { vol: 0.3, rev: 0, rate: 0.9 });
  input.lock(document.getElementById('gl'));
}
// терминал эвакуации: тот же оверлей, но список пунктов. Пункты и их действия готовит game.js
let evac = null;
export function openEvac(opts) {
  if (W.mode !== 'play' || !opts || !opts.length) return;
  if (!el) build();
  el.querySelector('.t-src').textContent = 'ТЕРМИНАЛ ЭВАКУАЦИИ';
  el.querySelector('.t-date').textContent = '';
  el.querySelector('.t-title').textContent = 'Куда дальше?';
  el.querySelector('.t-ft').firstElementChild.textContent = 'W/S — выбор · E — подтвердить';
  const body = el.querySelector('.t-body');
  body.innerHTML = '<p>Канал с Убежищем открыт. Маршрут можно выбрать здесь.</p>' +
    opts.map((o, i) => `<div class="t-opt${i ? '' : ' sel'}" data-i="${i}"><b>${esc(o.nm)}</b>${o.sub ? `<span class="t-sub">${esc(o.sub)}</span>` : ''}</div>`).join('');
  body.scrollTop = 0;
  body.onclick = (e) => { const d = e.target.closest && e.target.closest('.t-opt'); if (!d || !evac) return; evacSel(+d.dataset.i); evacGo(); };
  evac = { sel: 0, opts };
  W.mode = 'evac'; input.unlock(); hud.prompt(null);
  el.classList.add('on');
  audio.cue('click', 'btn1', { vol: 0.45, rev: 0.2, rate: 0.8 });
}
function evacSel(i) {
  if (!evac) return;
  evac.sel = (i + evac.opts.length) % evac.opts.length;
  const body = el.querySelector('.t-body'); let node = null;
  body.querySelectorAll('.t-opt').forEach((d, k) => { d.classList.toggle('sel', k === evac.sel); if (k === evac.sel) node = d; });
  if (node && node.scrollIntoView) node.scrollIntoView({ block: 'nearest' });
}
function evacHide() {
  evac = null;
  if (el) { el.classList.remove('on'); el.querySelector('.t-body').onclick = null; }
}
export function closeEvac() {
  if (!evac || W.mode !== 'evac') return;
  evacHide(); W.mode = 'play'; input.hit.clear();
  audio.cue('tick', 'btn0', { vol: 0.3, rev: 0, rate: 0.9 });
  input.lock(document.getElementById('gl'));
}
function evacGo() {
  if (!evac || W.mode !== 'evac') return;
  const o = evac.opts[evac.sel]; if (!o) return;
  evacHide(); W.mode = 'play'; input.hit.clear();
  audio.cue('tick', 'btn0', { vol: 0.35, rev: 0, rate: 0.9 });
  if (o.act) o.act();   // эвакуация сама уводит в 'dead'; переход в зону оставляет 'play'
  if (W.mode === 'play' && !input.locked) input.lock(document.getElementById('gl'));
}
addEventListener('keydown', (e) => {
  if (W.mode !== 'evac' || !evac || e.repeat) return;
  if (e.code === 'Escape') { e.preventDefault(); closeEvac(); return; }
  if (e.code === 'ArrowDown' || e.code === 'KeyS') { e.preventDefault(); evacSel(evac.sel + 1); audio.cue('tick', 'btn0', { vol: 0.25, rev: 0, rate: 1.1 }); return; }
  if (e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); evacSel(evac.sel - 1); audio.cue('tick', 'btn0', { vol: 0.25, rev: 0, rate: 1.1 }); return; }
  if (e.code === 'Enter' || e.code === 'Space' || input.matches('use', e.code)) { e.preventDefault(); evacGo(); }
});
addEventListener('keydown', (e) => {
  if (W.mode !== 'term' || e.repeat) return;
  if (e.code === 'Escape' || input.matches('use', e.code) || e.code === 'Space') { e.preventDefault(); closeTerminal(); }
  if (e.code === 'ArrowDown' || e.code === 'ArrowUp' || e.code === 'KeyS' || e.code === 'KeyW') { const b = el.querySelector('.t-body'); b.scrollTop += (e.code === 'ArrowDown' || e.code === 'KeyS' ? 1 : -1) * 80; }
});
