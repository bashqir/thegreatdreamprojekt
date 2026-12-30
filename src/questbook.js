// Книга заданий (J, или «Задания» в паузе): активные и выполненные, шаги, «Следить». В том же пиксельном стиле, что и остальные окна.
// Отслеживаемые задания — в строке депо и в углу экрана в рейде (если не выбрано ни одного — все активные).
import { setHints, HINT } from './hints.js';
import { W } from './state.js';
import { input } from './input.js';
import { audio } from './audio.js';
import { loadRaid, saveRaid } from './raid.js';
import { questView, toggleTrack, questLinesOf } from './storydata.js';

const st = document.createElement('style');
st.textContent = `#questScr .qwrap{width:min(calc(var(--s) * 430px),88vw);max-height:76vh;overflow:auto;scrollbar-width:thin;scrollbar-color:var(--bev) var(--ink);pointer-events:auto;padding-right:var(--p4)}
#questScr .qtabs{display:flex;gap:var(--p4);margin:0 0 var(--p6)}
#questScr .qtab{cursor:pointer;font-size:var(--t0);padding:var(--p1) var(--p6);border:calc(var(--s) * 4px) solid transparent;border-image:var(--f-chip) 4 fill / calc(var(--s) * 4px) repeat;image-rendering:pixelated;color:var(--dim)}
#questScr .qtab.on,#questScr .qtab:hover{border-image-source:var(--f-chiphov);color:var(--gold)}
#questScr .qcard{margin:0 0 var(--p6);padding:var(--p4) var(--p6);cursor:pointer}
#questScr .qhead{display:flex;justify-content:space-between;align-items:baseline;gap:var(--p6)}
#questScr .qtitle{font-family:'SGPix','Tiny5',monospace;font-size:var(--t1);line-height:1;color:var(--fg);text-shadow:var(--p2) var(--p2) 0 var(--ink2)}
#questScr .qgiver{font-size:var(--t0)}
#questScr .qdesc{font-size:var(--t0);color:var(--dim);margin:var(--p2) 0 var(--p2);line-height:1.2}
#questScr .qstep{font-size:var(--t0);line-height:1.25;color:#ece4d8;margin:var(--p1) 0}
#questScr .qstep.done{color:#8ad06a}
#questScr .qtrack{font-size:var(--t0);color:var(--dim);white-space:nowrap}
#questScr .qcard.tr .qtrack{color:var(--gold)}
#questScr .qempty{font-size:var(--t0);color:var(--dim);margin:var(--p6) 0}
#questScr .qfoot{font-size:var(--t0);color:var(--dim2);margin-top:var(--p6)}
#questHud{position:fixed;left:16px;top:58px;z-index:9;display:none;pointer-events:none;font-size:var(--t0);line-height:1.3;color:#9fd0ff;text-shadow:0 1px 0 #000,0 0 6px #000;max-width:min(calc(var(--s) * 300px),46vw)}`;
document.head.appendChild(st);
const el = document.createElement('div'); el.className = 'scr side'; el.id = 'questScr'; document.body.appendChild(el);
const qhud = document.createElement('div'); qhud.id = 'questHud'; document.body.appendChild(qhud);

let open = false, tab = 'active', prev = null;
function render() {
  const m = loadRaid(), all = questView(m), list = all.filter((q) => (tab === 'active' ? q.state === 'active' : q.state === 'done'));
  const nA = all.filter((q) => q.state === 'active').length, nD = all.length - nA;
  el.innerHTML = `<h1 class="px">ЗАДАНИЯ</h1>
    <div class="qtabs"><span class="qtab${tab === 'active' ? ' on' : ''}" data-t="active">Активные · ${nA}</span><span class="qtab${tab === 'done' ? ' on' : ''}" data-t="done">Выполненные · ${nD}</span></div>
    <div class="qwrap">${list.length ? list.map((q) => `<div class="qcard pf${q.tracked ? ' tr' : ''}" data-q="${q.id}">
      <div class="qhead"><span class="qtitle">${q.title}</span>${q.state === 'active' ? `<span class="qtrack">${q.tracked ? '◆ слежу' : '◇ следить'}</span>` : ''}</div>
      ${q.giver ? `<div class="qgiver" style="color:${q.giver.col || '#ffd060'}">${q.giver.nm}</div>` : ''}
      ${q.desc ? `<div class="qdesc">${q.desc}</div>` : ''}
      ${q.steps.map((p) => `<div class="qstep${p.done ? ' done' : ''}">${p.done ? '✓' : '◆'} ${p.text}</div>`).join('')}
    </div>`).join('') : `<div class="qempty">${tab === 'active' ? 'Активных заданий нет.' : 'Пока ничего не выполнено.'}</div>`}</div>
    <div class="qfoot">Клик по заданию — следить за ним (строка в депо и в углу экрана в рейде). J / Esc — закрыть</div>`;
  for (const t of el.querySelectorAll('.qtab')) t.onclick = () => { tab = t.dataset.t; click(); render(); };
  for (const c of el.querySelectorAll('.qcard[data-q]')) c.onclick = () => { if (tab !== 'active') return; const mm = loadRaid(); toggleTrack(mm, c.dataset.q); saveRaid(mm); if (W.run) W.run.meta = mm; click(); render(); refreshQuestHud(); W.hooks.storyHubLine && W.hooks.storyHubLine(); };
}
const click = () => { if (audio.ready) audio.cue('click', 'btn1', { vol: 0.4, rev: 0.05 }); };
export function openQuestBook() {
  if (open) return; open = true; prev = W.mode;
  if (W.mode === 'play') W.mode = 'book';
  input.unlock(); render(); el.classList.add('on'); click(); setHints([HINT.back]);
}
export function closeQuestBook() {
  if (!open) return; open = false; el.classList.remove('on'); setHints(null);
  if (W.mode === 'book') { W.mode = 'play'; input.hit.clear(); input.lock(document.getElementById('gl')); }
}
for (const type of ['keydown','mousedown']) addEventListener(type, (e) => {
  if (input.matches('book',e.code || 'Mouse'+e.button) && !e.repeat) {
    if (open) { e.preventDefault(); closeQuestBook(); return; }
    if (W.mode === 'play' && W.run && !W.run.departing) { e.preventDefault(); openQuestBook(); }
    return;
  }
  if (open && e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeQuestBook(); }
}, true);
// в рейде — отслеживаемые задания в углу (в депо их показывает строка депо)
export function refreshQuestHud() {
  const show = W.run && !W.run.hub && !W.run.tutorial && W.mode === 'play';
  if (!show) { qhud.style.display = 'none'; return; }
  const lines = questLinesOf((W.run && W.run.meta) || loadRaid());
  qhud.innerHTML = lines.map((t) => `◆ ${t}`).join('<br>'); qhud.style.display = lines.length ? 'block' : 'none';
}
setInterval(refreshQuestHud, 1000);
// кнопка в паузе
const pb = document.getElementById('bResume');
if (pb) { const d = document.createElement('button'); d.className = 'btn'; d.id = 'bQuests'; d.textContent = 'Задания (J)'; pb.after(d); d.onclick = () => openQuestBook(); }
