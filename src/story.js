// Сюжет: сцены, камера, проигрыватель диалогов. Реплики, задания и правила — в данных (game/data/story.json, редактор — story.html),
// движок условий и заданий — storydata.js. Состояние — в мете рейдов: m.story = { intro, q, debt, fails, bosses, pending, track, flags, rules }.
// Пролог: трасса, водосброс, встреча с Шустрилой на старой ветке и intro_depot.
// Реплики — ЧЕРНОВИК по пунктам автора (docs/intro_script.md), ждут правки.
import { lolaLine, lolaScreen, tvOn } from './lola.js';
import * as THREE from 'three';
import { W, emit } from './state.js';
import { SKILL_COST } from './skill-info.js';
import { input } from './input.js';
import { hud } from './hud.js';
import { audio } from './audio.js';
import { loadRaid, saveRaid } from './raid.js';
import { hubState, modLv, hasRes, addRes } from './hideout.js';
import { spawnResident, hangakuAtBar } from './shop.js';
import { newUid, autoPlace } from './loot.js';
import { GROUPS } from './physics.js';
import { kitPanel } from './pixui.js';
import { STORY, act, cond, questTick, questLinesOf, dlgOf, resolve, textOf, optsOf, speaker, fill } from './storydata.js';
import { music } from './music.js';
import { clearProjectiles } from './combat.js';

const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
export const DEBT = 5000;            // Санко должна Шустриле
export const GEN_GIFT = { money: 800, items: ['wires'] };   // хватает ровно на Генераторную ур. 1
export const DOC_FAILS = 5;          // после стольких провалов Шустрила находит Дока сама

// ---------------------------------------------------------------- состояние
// Старое сохранение (уже играли до сюжета) — вступление пропускается, Док и Генераторная остаются как были.
export function initStory(m) {
  if (m.story) return m.story;
  if ((m.runs || 0) > 0 || m.hub) {
    m.story = { intro: 'done', q: {}, debt: 0, fails: 0, pending: [], legacy: true };
    addRes(m, 'doc');
    hubState(m); if ((m.hub.lv.gen || 0) < 1) m.hub.lv.gen = 1; if ((m.hub.lv.junk || 0) < 1) m.hub.lv.junk = 1;
  } else {
    m.story = { intro: 'new', q: {}, debt: 0, fails: 0, pending: [] };
    m.money = 0;   // первые кредиты даст Шустрила
  }
  return m.story;
}
const S = (m) => initStory(m);
const active = (m, id) => S(m).q[id] === 'active';
export const debtLeft = (m) => Math.max(0, S(m).debt || 0);

// строки заданий для депо (под заголовком): отслеживаемые, а если не выбрано — все активные
export const questLines = (m) => questLinesOf(m);
// подсказка на станции Дока
export function docHint(m) { return active(m, 'doc') ? 'победи босса в рейде, или Шустрила найдёт её сама' : 'Шустрила подскажет, где её искать'; }
// вернуть долг: сколько есть, но не больше остатка
export function payDebt(m) { const before = m.money; act(m, ['pay_debt']); return before - m.money; }
// действия про окна и речь, которые вернул движок: тосты, окна (main.js), следующий разговор
function runPost(list, v) {
  for (const a of list || []) {
    if (a.startsWith('toast:')) hud.toast(a.slice(6), 5000);
    else if (a.startsWith('talk:')) { const id = a.slice(5); globalThis.setTimeout(() => runDialogue(id, v), 50); }
    else emit('storyUi', a, v);
  }
}

// ---------------------------------------------------------------- события
// конец рейда: провалы копятся; задания и правила проверяются
export function storyRaidEnd(win, run) {
  if (W.storyPreview || (run && run.tutorial)) return;
  const m = loadRaid(), st = S(m);
  if (!win) st.fails = (st.fails || 0) + 1;
  const out = questTick(m); saveRaid(m);
  runPost(out.filter((a) => a.startsWith('toast:')));
}
// босс повержен в рейде
W.hooks.storyBoss = (b) => {
  if (W.storyPreview || !W.run || W.run.hub || W.run.tutorial) return;
  const m = loadRaid(), st = S(m); st.bosses = (st.bosses || 0) + 1;
  // катсцена «после боя» на арене: условие — по состоянию на момент победы, до заданий и правил
  const cutId = b && b.id && !W.cutEditor ? pickCut('boss:' + b.id, 'boss_dead', m) : null;
  const out = questTick(m); saveRaid(m); if (W.run.meta) Object.assign(W.run.meta, { res: m.res, story: m.story });
  const toasts = out.filter((a) => a.startsWith('toast:'));
  if (cutId) later(2.6, async () => { await playCut(cutId); runPost(toasts); });
  else later(2.5, () => runPost(toasts));
};
const later = (s, fn) => globalThis.setTimeout(fn, s * 1000);

// депо: задания двигаются, отложенные сцены (диалоги) играются по одному
export function storyHubCheck() {
  if (W.storyPreview || cine) return;
  const m = loadRaid(), st = S(m); if (st.intro !== 'done') return;
  const out = questTick(m);
  const ev = (st.pending || []).shift(); saveRaid(m);
  runPost(out.filter((a) => a.startsWith('toast:')));
  if (ev && ev.startsWith('cut:')) playCut(ev.slice(4));   // катсцена из действия cut:ИМЯ
  else if (ev) sceneTalk(ev);
  else { const id = pickCut('depot', 'enter', m); if (id) playCut(id); else emit('storyHubLine'); }   // катсцена «при входе в депо»
}

// ---------------------------------------------------------------- кино: затемнение, титры, реплики, камера
let cine = null;   // { skip, next }
const css = document.createElement('style');
css.textContent = `#cineFade{position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity .6s;z-index:60}
#cineCard{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;flex-direction:column;z-index:61;pointer-events:none;opacity:0;transition:opacity .8s;text-align:center}
#cineCard .cineName{font-size:var(--t3)}
#cineCard small{display:block;font-size:var(--t1);color:var(--dim);margin-top:var(--p4)}
/* окно реплики (автор: «закрывает экран»): нижняя полоса кадра во всю ширину, поверх чёрной полосы кино; ответы в один ряд */
#cineDlg{position:fixed;left:50%;transform:translateX(-50%);bottom:1.5vh;z-index:62;display:none;pointer-events:none;box-sizing:border-box;width:min(calc(var(--s) * 360px),72vw)}
#cineDlg.kpanel{padding:calc(var(--s) * (var(--kb) + var(--kph) + 5) * 1px) calc(var(--s) * (var(--kb) + 9) * 1px) calc(var(--s) * (var(--kb) + 6) * 1px) !important}
#cineDlg .cineWho{font-weight:normal;margin-right:var(--p4)}
#cineDlg .ktitle .cineName{font-size:var(--t0);text-shadow:none}
#cineDlg .ktitle .cineRole{font-size:var(--tm)}
#cineDlg .cineOpts{border:none!important;border-image:none!important;padding:0!important;margin-top:var(--p3)!important}
.cineName{font-family:'SGPix','Tiny5',monospace;font-size:var(--t2);line-height:1;text-shadow:var(--p2) var(--p2) 0 var(--ink2)}
.cineRole{color:var(--dim);font-size:var(--t0)}
#cineDlg .shopplate{margin-bottom:var(--p2)}
#cineDlg .cineLine{min-height:2.4em;padding:0 var(--p8) 0 0;font-size:var(--t0);line-height:1.2;color:#ece4d8}
.cineNext{position:absolute;right:calc(var(--s) * (var(--kb) + 5) * 1px);bottom:calc(var(--s) * (var(--kb) + 3) * 1px);display:inline-block;width:calc(var(--s) * 6px);height:calc(var(--s) * 9px);background:var(--f-arrow) center/contain no-repeat;image-rendering:pixelated;transform:rotate(90deg);animation:cineBlink 1s steps(2) infinite}
@keyframes cineBlink{50%{opacity:0}}
#cineDlg .cineOpts{margin-top:var(--p2);padding:var(--p1) var(--p4);pointer-events:auto}
#cineDlg .cineOpt{font-size:var(--t0);line-height:1.15;padding:var(--p1) var(--p2);cursor:pointer;color:#ece4d8}
#cineDlg .cineOpt b{color:var(--dim);margin-right:var(--p2);font-weight:normal}
#cineDlg .cineOpt.on{color:var(--gold)}
#cineCap{position:fixed;left:50%;top:calc(11vh + 2vh);transform:translateX(-50%);z-index:62;display:none;pointer-events:none;max-width:min(calc(var(--s) * 460px),80vw);padding:var(--p2) var(--p6);font-size:var(--t1);line-height:1.15;color:#ece4d8}
body.cine #hud{display:none!important}`;
document.head.appendChild(css);
const mk = (id) => { const d = document.createElement('div'); d.id = id; document.body.appendChild(d); return d; };
const fadeEl = mk('cineFade'), cardEl = mk('cineCard'), dlgEl = mk('cineDlg'), capEl = mk('cineCap'); capEl.className = 'pf';
const sleep = (s) => new Promise((r) => { if (cine && cine.skip) return r(); globalThis.setTimeout(r, s * 1000); });
async function fade(to, dur = 0.8) { fadeEl.style.transition = `opacity ${cine && cine.skip ? 0.05 : dur}s`; fadeEl.style.opacity = to; await sleep(dur); }
async function card(text, sub = '', dur = 2.6) {
  cardEl.innerHTML = `<div class="cineName">${text}</div>` + (sub ? `<small>${sub}</small>` : ''); cardEl.style.opacity = 1; await sleep(dur); cardEl.style.opacity = 0; await sleep(0.8);
}
const COL = {}, ROLE = {};   // цвет и подпись — из данных (charOf), здесь — запас для caption()
// реплика: печатается по буквам; клик / E / пробел — допечатать, ещё раз — дальше (Esc — пропустить сцену). Камера — на говорящую
function say(who, text, o = {}) {
  return new Promise((res) => {
    if (!cine || cine.skip) return res();
    if (o.shot !== false) dxShot(!!o.hero);
    const npc = o.npc || null; if (npc && npc.face && o.emo) try { npc.face.setEmotion(o.emo); } catch (e) { }
    dlgEl.style.display = 'block'; let n = 0, done = false;
    const col = o.col || COL[who] || '#ffd060', role = o.role ?? ROLE[who];
    // окно реплики по рефу автора: панель с вкладкой-именем (pixui.js kitPanel), текст внутри, стрелка «дальше» в углу.
    // Каркас строится раз на реплику, по буквам меняется только текст
    dlgEl.classList.add('kpanel');
    // окно реплики — нижняя полоса кадра во всю ширину (автор: окно не должно закрывать экран): имя цветом в начале строки,
    // без подписи роли, текст в одну-две строки. Портрета нет: лицо говорящего и так крупно показывает камера диалога
    // окно по центру внизу, на чёрной полосе кадра; имя — во вкладке, как у панелей инвентаря
    dlgEl.dataset.plate = 'none';   // имя прямо во вкладке, без плашки с рамкой (автор)
    dlgEl.innerHTML = `<div class="ktitle"><span class="cineName" style="color:${col}">${who}</span></div><div class="cineLine"><span class="cineTxt"></span></div>`;
    const line = dlgEl.querySelector('.cineTxt'); kitPanel(dlgEl);
    const draw = () => { line.innerHTML = `${text.slice(0, n)}${done && !o.autoSec ? '<span class="cineNext"></span>' : ''}`; };
    if (npc) npc.talk = Math.max(1.2, text.length * 0.045);
    const fin = () => { npc?.speakVowel?.(null); if (o.noWait) { cine.next = null; res(); } };   // ответы появляются сразу, без лишнего нажатия
    // A broken-off interjection starts on the first beat, even with a leading ellipsis.
    const speak = audio.dialogue(o.key, o.rushed ? text.replace(/^…/, ' ') : text, o.pitch, 14);
    let clock = 0;
    if(o.key==='pda')lolaLine(+o.autoSec||speak?.seconds||text.length*.014,o.emo);
    if (npc && speak) npc.talk = speak.seconds;
    const tick = globalThis.setInterval(() => { clock += 2; n = speak ? speak.visible(clock) : clock; if (n >= text.length) { n = text.length; done = true; globalThis.clearInterval(tick); fin(); } draw(); if (speak) { const vowel=speak(clock); if(!done && vowel)npc?.speakVowel?.(vowel); } else if(npc?.speakVowel && clock%10===0)npc.speakVowel(['A','O','EI'][clock/10%3]); else if (n % 6 === 0 && audio.ready) audio.play('btn0', { vol: 0.08, rev: 0, rate: o.hero ? 1.2 : 1.5 }); }, 28);
    draw();
    let call;
    if(o.key==='pda' && o.autoSec>0){
      dlgEl.style.display='none';
      if(o.radio){
        call=lolaScreen();
        call.c.style.cssText='position:fixed;right:4%;bottom:22%;width:min(39vw,55vh);z-index:10000;pointer-events:none;image-rendering:pixelated';
        document.body.append(call.c); tvOn(call.c);
        const start=performance.now();
        call.draw(text,0,o.emo);
        cine.tasks.push(()=>{
          if(!call.c.isConnected)return false;
          call.draw(text,(performance.now()-start)/1000,o.emo);
          return true;
        });
      }
    }
    if (+o.autoSec > 0) {
      const finish = () => {
        globalThis.clearTimeout(timer); globalThis.clearInterval(tick); call?.c.remove();
        dlgEl.style.display = 'none';
        cine.next = cine.skipNow = null;
        if (npc) {npc.talk = 0; npc.speakVowel?.(null);}
        res();
      };
      const timer = o.trackTimed?null:globalThis.setTimeout(finish, o.autoSec * 1000);
      cine.next = () => { n = text.length; done = true; globalThis.clearInterval(tick); if(npc?.takano)npc.speakVowel?.(null); draw(); };
      cine.skipNow = finish;
      return;
    }
    cine.next = () => { if (!done) { n = text.length; done = true; globalThis.clearInterval(tick); draw(); if (npc) npc.talk = 0.4; fin(); return; } globalThis.clearInterval(tick); cine.next = null; dlgEl.style.display = 'none'; if (npc) npc.talk = 0; res(); };
    cine.skipNow = () => { npc?.speakVowel?.(null); globalThis.clearInterval(tick); dlgEl.style.display = 'none'; res(); };
  });
}
// подпись поверх игры (не останавливает бой): голос ДРЁМЫ по рации
export function caption(who, text, sec = 5) {
  if(who==='pda')lolaLine(sec);
  const c = STORY.chars[who] || {}; audio.greet(who, text, c.voice); capEl.innerHTML = `<span class="cineName" style="color:${c.col || '#fff'};font-size:var(--t1)">${c.nm || who}</span> ${text}`; capEl.style.display = 'block';
  caption.until = performance.now() + sec * 1000;
  globalThis.clearTimeout(caption.t); caption.t = globalThis.setTimeout(() => { capEl.style.display = 'none'; }, sec * 1000);
}
// реплика спутницы в рейде (companions.js say): строкой титров, как у врагов и динамиков (автор: отдельное окошко лишнее),
// имя её цветом. Пока висит подпись рации ДРЁМЫ — молчит; false — промолчала
W.hooks.allyBark = (who, text, sec) => {
  if (cine || performance.now() < (caption.until || 0)) return false;
  const c = STORY.chars[who] || {};
  hud.subtitle(`<span style="color:${c.col || '#ffd060'}">${c.nm || who}</span>`, text, sec * 1000); return true;
};
addEventListener('keydown', (e) => {
  if (!cine) return;
  if (cine.pick) {
    const n = cine.pick.n, d = e.code.match(/^Digit([1-9])$/);
    if (d && +d[1] <= n) { e.preventDefault(); e.stopImmediatePropagation(); cine.pick.done(+d[1] - 1); return; }
    if (['ArrowDown', 'KeyS', 'ArrowUp', 'KeyW'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); cine.pick.move(e.code === 'ArrowDown' || e.code === 'KeyS' ? 1 : -1); return; }
    if (input.matches('use', e.code) || ['Space', 'Enter'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); cine.pick.done(cine.pick.i); return; }
    if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); cine.pick.done(n - 1); return; }   // Esc — последний вариант («Пока»)
  }
  if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); cine.skip = true; if (cine.skipNow) cine.skipNow(); return; }
  if (input.matches('use', e.code) || ['Space', 'Enter'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); if (cine.next) cine.next(); }
}, true);
addEventListener('mousedown', () => { if (cine && cine.next && !cine.pick) cine.next(); });

// варианты ответа Санко под последней репликой; вернёт номер выбранного
function choose(labels) {
  return new Promise((res) => {
    if (!cine || cine.skip) return res(labels.length - 1);   // пропуск сцены — последний вариант («Пока»)
    const box = document.createElement('div'); box.className = 'cineOpts pf'; dlgEl.appendChild(box); dlgEl.style.display = 'block';
    const nx = dlgEl.querySelector('.cineNext'); if (nx) nx.remove();
    const P = cine.pick = { n: labels.length, i: 0, done: null, move: null };
    // варианты — компактные плашки по размеру текста в ряд, номер на клавише; выбранная — жёлтая, с жёлтыми скобками
    // плашки строятся один раз; наведение и стрелки только переключают подсветку (перерисовка под мышью съедала клик)
    input.unlock();
    box.innerHTML = labels.map((t, k) => `<div class="cineOpt" data-k="${k}"><kbd>${k + 1}</kbd><span>${t}</span></div>`).join('');
    const els = [...box.querySelectorAll('.cineOpt')];
    const draw = () => els.forEach((el, k) => el.classList.toggle('on', k === P.i));
    for (const el of els) {
      el.onmouseenter = () => { if (P.i !== +el.dataset.k) { P.i = +el.dataset.k; draw(); if (audio.ready) audio.cue('hover', 'btn0', { vol: 0.15, rev: 0 }); } };
      el.onmousedown = (ev) => { ev.stopPropagation(); };
      el.onclick = (ev) => { ev.stopPropagation(); P.done(+el.dataset.k); };
    }
    P.move = (d) => { P.i = (P.i + d + P.n) % P.n; draw(); if (audio.ready) audio.cue('tick', 'btn0', { vol: 0.2, rev: 0 }); };
    P.done = (k) => { cine.pick = null; box.remove(); if(!W.editTick)input.lock(document.getElementById('gl')); if (audio.ready) audio.cue('click', 'btn1', { vol: 0.4, rev: 0.05 }); res(k); };
    draw();
  });
}
// диалог из данных: реплики по дереву, варианты ответа, действия. Вызывается внутри уже начатой сцены; вернёт действия про окна
// o.establish — первая реплика на общем плане, потом — планы Deus Ex
async function playDialogue(id, v, o = {}) {
  const D = dlgOf(id), post = []; if (!D) { console.warn('диалог?', id); return post; }
  const apply = (list) => { if (!list || !list.length) return; const mm = loadRaid(); act(mm, list, post); saveRaid(mm); if (W.run) W.run.meta = mm; };
  let cur = D.start, first = true;
  for (let g = 0; g < 300 && cur; g++) {
    const m = loadRaid(), r = resolve(m, D, cur); if (!r) break;
    const n = r.n, sp = speaker(D, n.who), opts = optsOf(m, n);
    if (n.text != null && n.text !== '') {
      await say(sp.nm, textOf(m, n), { key: sp.key, pitch: sp.voice, npc: sp.hero ? W.player : v, emo: n.emo || 'neutral', col: sp.col, role: sp.role, hero: sp.hero, noWait: opts.length > 0, shot: o.establish && first ? false : undefined });
      if (o.establish && first) dxBegin();
      first = false;
    }
    apply(n.do);
    if (opts.length) { const k = await choose(opts.map((x) => x.text)), op = opts[k]; apply(op.do); cur = op.to || null; }
    else cur = n.next || null;
  }
  return post;
}
// разговор с жильцом (E у его станции): Санко встаёт на ~1,5 м, лицом друг к другу, планы Deus Ex
export async function runDialogue(id, v) {
  if (cine || !dlgOf(id)) return false;
  begin(); cine.npc = v;
  const p = W.player;
  if (v) {
    // вплотную — шаг назад (её голова закрыла бы собеседницу на плане через плечо), далеко — шаг ближе
    const MIN = 1.35, MAX = 1.9, AT = 1.5;
    const dx = p.pos.x - v.pos.x, dz = p.pos.z - v.pos.z, d0 = Math.hypot(dx, dz);
    if (d0 < MIN || d0 > MAX) {
      const ux = d0 > 0.05 ? dx / d0 : Math.sin(v.rot || 0), uz = d0 > 0.05 ? dz / d0 : Math.cos(v.rot || 0);
      const at = standNear(v.pos, Math.atan2(ux, uz), AT, p.pos);
      // нет свободного места — разговор с того места, где стоит. В рейде — шаг на месте (enterRoom ставит на пол и чистит гильзы комнаты)
      if (at && W.run && !W.run.hub && p.ch) { W.phys.placeCharacter(p.ch, at.x, p.pos.y + 0.8, at.z); p.pos.set(at.x, p.pos.y, at.z); p.group.position.copy(p.pos); }
      else if (at) p.enterRoom(new THREE.Vector3(at.x, p.pos.y, at.z), p.yaw);
    }
    const yaw = Math.atan2(v.pos.x - p.pos.x, v.pos.z - p.pos.z);
    p.yaw = p.camYaw = yaw; p.rig.root.rotation.y = yaw; p.rig.update(0);
    // собеседница поворачивается к Санко; у спутницы поворот свой (модель внутри группы с полоской здоровья)
    const r = Math.atan2(p.pos.x - v.pos.x, p.pos.z - v.pos.z);
    if (v.setYaw) v.setYaw(r); else { v.rot = r; v.group.rotation.y = r; v.rig.update(0); }
    dxBegin();
  }
  const post = await playDialogue(id, v);
  end(); emit('storyHubLine');
  runPost(post, v);
  return true;
}
const residentOf = (key) => (W.room && W.room.residents || []).find((r) => r.id === key) || null;

// камера: плавно к точке и взгляду
const V = new THREE.Vector3(), L = new THREE.Vector3();
function shot(pos, look, dur = 0, fov = null) {
  if (dur <= 0) { W.camera.position.copy(pos); W.camera.lookAt(look); if (fov) { W.camera.fov = fov; W.camera.updateProjectionMatrix(); } }
  const lookFrom = dur > 0 ? (cine.cam ? cine.cam.lookNow.clone() : W.camera.position.clone().add(W.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(4))) : look.clone();
  cine.cam = { from: W.camera.position.clone(), to: pos.clone(), look: look.clone(), lookFrom, lookNow: look.clone(), t: 0, dur, fovFrom: W.camera.fov, fovTo: fov || null };
}
// ---------------- диалог как в Deus Ex: крупно лицо говорящей через плечо слушающей, каждая смена говорящей — новый план.
// Камера всегда по одну сторону линии взглядов (правило 180°), за реплику — лёгкий наезд. Узкий объектив — лица крупнее
const HEAD = new THREE.Vector3();
function headOf(hero) {
  if (hero) {
    const p = W.player, h = p.rig.bones.head ? p.rig.bones.head.getWorldPosition(new THREE.Vector3()) : p.pos.clone().setY(p.pos.y + 1.4);
    if (!p.dead && h.y < p.pos.y + 1.0) h.set(p.pos.x, p.pos.y + 1.4, p.pos.z);   // поза ещё не обновилась после шага — голова на обычной высоте
    return h;
  }
  const v = npcOf(); if (!v) return null;
  return v.rig.bones.head ? v.rig.bones.head.getWorldPosition(new THREE.Vector3()) : v.pos.clone().setY(1.5);
}
function dxShot(hero) {
  if (!cine || !cine.dx) return;
  const S = headOf(hero), Lh = headOf(!hero); if (!S || !Lh) return;
  if (cine.lastWho === hero && cine.cam) return;   // та же говорящая — план не меняем
  cine.lastWho = hero;
  const d = S.clone().sub(Lh).setY(0); const dist = d.length(); d.normalize();
  const side = cine.axis;   // одна сторона для обоих планов
  const down = !hero && W.player.dead;  // слушающая лежит (Санко после боя): её глазами — снизу вверх
  let pos = down ? Lh.clone().add(new THREE.Vector3(0, 0.3, 0)).addScaledVector(d, 0.05)
    : Lh.clone().addScaledVector(d, -0.55).addScaledVector(side, 0.4).add(new THREE.Vector3(0, 0.05, 0));
  // через плечо не влезает (стена за спиной) — глазами слушающей
  if (!down && (!spotOk(pos.x, pos.z, 0.15) || !camOk(pos, S))) pos = Lh.clone().addScaledVector(d, 0.15).add(new THREE.Vector3(0, 0.04, 0));
  const look = S.clone().addScaledVector(side, -0.05).add(new THREE.Vector3(0, -0.03, 0));
  shot(pos, look, 0); shot(pos.clone().lerp(S, 0.1), look, 7);
}
// начать разговор двоих: сторона камеры, узкий объектив, взгляды друг на друга
function dxBegin() {
  const a = headOf(true), b = headOf(false); if (!a || !b) return;
  const d = b.clone().sub(a).setY(0).normalize(); cine.axis = new THREE.Vector3(d.z, 0, -d.x); cine.dx = true; cine.lastWho = null;
  if (!cine.fov0) { cine.fov0 = W.camera.fov; W.camera.fov = 34; W.camera.updateProjectionMatrix(); }
  const v = npcOf(); if (v) v.lookTarget = a;   // собеседница — в глаза Санко
  W.cineLook = b;                                // Санко — в глаза Шустриле (game.js, режим кино)
}
function dxEnd() {
  if (cine && cine.fov0) { W.camera.fov = cine.fov0; W.camera.updateProjectionMatrix(); }
  const v = npcOf(); if (v) v.lookTarget = null; W.cineLook = null;
}
W.cineTick = (dt) => {
  if (!cine) return;
  if(cine.trackClock)dt=cine.trackClock();
  if (cine.tasks && cine.tasks.length) cine.tasks = cine.tasks.filter((f) => f(dt));   // катсцена: ходьба, повороты, взгляды
  const c = cine.cam; if (!c) return;
  c.t += dt; const k = c.dur > 0 ? Math.min(1, c.t / c.dur) : 1, e = k * k * (3 - 2 * k);
  if(c.path){
    // Position and gaze share knot times. Slow only at the ends of the flight.
    const u=k<.1?5*k*k/.9:k>.9?1-5*(1-k)**2/.9:(k-.05)/.9;
    c.path.getPoint(u,V);c.gaze.getPoint(u,c.lookNow);
  }else{
    V.lerpVectors(c.from, c.to, e); c.lookNow.lerpVectors(c.lookFrom, c.look, e);
  }
  W.camera.position.copy(V);
  if(c.followHero)c.lookNow.copy(W.player.group.position).y+=.72;
  W.camera.lookAt(c.lookNow);
  if (c.fovTo) { const f = c.fovFrom + (c.fovTo - c.fovFrom) * e; if (Math.abs(W.camera.fov - f) > 1e-3) { W.camera.fov = f; W.camera.updateProjectionMatrix(); } }
};
function begin() {
  cine = { skip: false, next: null, cam: null };
  // Timed scenes can outlast browser user activation. Only choose() needs a cursor.
  W.mode = 'cine'; input.clear(); document.body.classList.add('letterbox', 'cine'); dlgEl.style.display = 'none';
}
// o.keep — не возвращать в игру (просмотр из редактора катсцен: дальше решает редактор)
function end(o = {}) {
  dxEnd();
  cine = null; dlgEl.style.display = 'none'; document.body.classList.remove('letterbox', 'cine');
  input.clear();   // Esc, которым пропустили сцену, не должен открыть паузу
  W.cineEndT = performance.now();          // и E, которым долистали, не открывает разговор заново
  fadeEl.style.transition = 'opacity .6s'; fadeEl.style.opacity = 0; cardEl.style.opacity = 0;
  if (!o.keep) { W.mode = 'play'; input.lock(document.getElementById('gl')); }
}
// место в комнате: внутри стен и не в мебели (сетка навигации)
function spotOk(x, z, m = 0.6) {
  const R = W.room, N = W.nav; if (!R || Math.abs(x) > R.hw - m || Math.abs(z) > R.hd - m) return false;
  if (!N) return true; const [i, j] = N.cell(x, z); return N.ok(i, j);
}
const seeOk = (a, b) => !W.nav || W.nav.lineFree(W.nav.cell(a.x, a.z), W.nav.cell(b.x, b.z));
// встать можно: клетки под капсулой свободны, капсула (0,3 м) не задевает мебель, и дойти туда можно по прямой
function standOk(x, z, from) {
  if (!spotOk(x, z, 0.5)) return false;
  for (const [dx, dz] of [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) if (!spotOk(x + dx, z + dz, 0.2)) return false;
  const y0 = W.player ? W.player.pos.y : 0;
  if (W.phys) {
    let hit = false;
    for (const y of [0.45, 0.95, 1.45]) W.phys.overlapBall({ x, y: y0 + y, z }, 0.3, GROUPS.rayMove, () => { hit = true; });
    if (hit) return false;
    if (from && !W.phys.los({ x: from.x, y: y0 + 0.9, z: from.z }, { x, y: y0 + 0.9, z }, GROUPS.rayMove)) return false;
  }
  if (from && !seeOk(from, { x, z })) return false;
  return true;
}
// свободное место на расстоянии r от точки: сначала в нужную сторону, потом всё шире веером
function standNear(c, a0, r, from) {
  for (const da of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4])
    for (const rr of [r, r - 0.15, r + 0.15]) {
      const a = a0 + da, x = c.x + Math.sin(a) * rr, z = c.z + Math.cos(a) * rr;
      if (standOk(x, z, from)) return { x, z };
    }
  return null;
}
// камера не внутри мебели и видит лицо говорящей
function camOk(pos, target) {
  if (!W.phys) return true;
  let hit = false; W.phys.overlapBall(pos, 0.12, GROUPS.rayWorld, () => { hit = true; });
  return !hit && W.phys.los(pos, target, GROUPS.rayWorld);
}
// свободное место по кругу вокруг точки
function besideSpot(p, r = 1.1, a0 = 0.6) {
  for (let k = 0; k < 12; k++) { const a = a0 + k * Math.PI / 6, x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r; if (spotOk(x, z, 0.5)) return { x, z }; }
  return { x: p.x + r, z: p.z };
}
// камера по кругу вокруг цели: в комнате, с прямой видимостью; score — какое направление лучше
function camAround(target, dists, h, score, need = null) {
  let best = null, bs = -1e9;
  for (const d of dists) for (let k = 0; k < 16; k++) {
    const a = k * Math.PI / 8, x = target.x + Math.sin(a) * d, z = target.z + Math.cos(a) * d;
    if (!spotOk(x, z, 0.35) || !seeOk({ x, z }, target) || (need && need.some((q) => !seeOk({ x, z }, q)))) continue;
    const s = (score ? score(x, z) : 0) + d * 0.2; if (s > bs) { bs = s; best = new THREE.Vector3(x, h, z); }
  }
  return best || new THREE.Vector3(target.x + 1.5, h + 0.6, target.z + 1.5);
}
// двое в кадре: камера сбоку от линии между ними, чуть выше
function twoShot(a, b, dist = 3.4) {
  const mid = a.clone().add(b).multiplyScalar(0.5), dir = b.clone().sub(a).setY(0).normalize();
  const pos = camAround(mid, [dist, dist - 0.8, dist + 0.8, 2.2], 1.55, (x, z) => -Math.abs((x - mid.x) * dir.x + (z - mid.z) * dir.z) * 2, [a, b]);
  return { pos, look: mid.clone().add(new THREE.Vector3(0, 1.15, 0)) };
}
const shoha = () => (W.room && W.room.residents || []).find((r) => r.id === 'shoha') || null;
const npcOf = () => (cine && cine.npc) || shoha();
// Шустрила в кадре обязательна: если в депо нет её точки и Ящика, ставим перед Санко
function ensureShoha(near, dist = 2.2) {
  let v = shoha(); if (v) return v;
  const p = W.player.pos, yaw = W.player.yaw || 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  let x = near ? near.x : p.x + fx * dist, z = near ? near.z : p.z + fz * dist;
  if (!near && !spotOk(x, z, 0.5)) ({ x, z } = besideSpot(p, dist, yaw + Math.PI));
  v = spawnResident(W.room, { x, z, rot: Math.atan2(p.x - x, p.z - z), model: 'Mora', id: 'shoha', st: 'junk' });
  return v;
}

// разговор лицом к лицу: Санко встаёт перед Шустрилой, Шустрила поворачивается к ней
function faceToFace(v, d = 1.4) {
  const at = standNear(v.pos, v.rot || 0, d, null) || standNear(v.pos, Math.atan2(W.player.pos.x - v.pos.x, W.player.pos.z - v.pos.z), d, null);
  const x = at ? at.x : W.player.pos.x, z = at ? at.z : W.player.pos.z;
  const yaw = Math.atan2(v.pos.x - x, v.pos.z - z);   // героиня смотрит по (sin yaw, cos yaw)
  W.player.enterRoom(new THREE.Vector3(x, 0, z), yaw);
  const r = Math.atan2(x - v.pos.x, z - v.pos.z); v.rot = r; v.group.rotation.y = r;
}

// ---------------------------------------------------------------- вступление
// 1) титр → обучающий рейд (main.js: W.hooks.storyStartTutorial)
export async function startIntro(o = {}) {
  W.storyPreview = !!o.preview;
  begin(); fadeEl.style.transition = 'none'; fadeEl.style.opacity = 1;

  emit('storyStartTutorial',true);
  W.mode='cine';
  if(W.run.lesson.unavailable)return W.hooks.finishLesson(true);
  cine.skip=false;
  if(W.room.cell.panorama){
    try { await playCut('pro_city',{inside:true}); }
    finally { emit('finishPanorama'); }
  }
  if(W.room.cell.tplName==='pro_road')await playCut('pro_depart',{inside:true});
  end();
  if (!W.storyPreview) { const m = loadRaid(); S(m).intro = 'raid'; saveRaid(m); }
}
W.hooks.bridgeCut = async () => {
  begin();
  await playCut('pro_jump',{inside:true});
  emit('underBridge');
  if(W.room.cell.tplName==='pro_pipe'){
    W.room.landed=true;
    await playCut('pro_land',{inside:true});
  }
  end();
};
W.hooks.tutorialDied = () => {
  if(!W.run?.tutorial)return;
  emit('storyStartTutorial');
};
W.hooks.finishLesson = async (skip=false) => {
  const run=W.run;
  if(!run?.tutorial || run.lesson.finishing)return;
  run.lesson.finishing=true;
  emit('hideLesson');
  begin();
  if(!skip)await playCut('pro_depot',{inside:true});
  await fade(1,.4);
  if(!W.storyPreview){
    const m=loadRaid(), st=S(m);
    if(!st.prologuePaid){
      const skills=m.sankoSkills ||= {};
      let xp=run.meta.sankoXP+(run.lesson.terminal?0:1500);
      for(const id of ['athletics','oneHand']){
        if(!run.meta.sankoSkills[id])xp-=SKILL_COST[id][0];
        skills[id]=Math.max(skills[id]||0,1);
      }
      m.sankoXP=(m.sankoXP||0)+Math.max(0,xp);
      st.prologuePaid=true;
    }
    delete st.prologue;
    saveRaid(m);
  }
  emit('storyEnterHub',{at:'junk'});
  W.mode='cine';
  cine.skip=false;
  await hubIntro();
};

// 3) разговор в депо и первые кредиты
async function hubIntro() {
  // есть катсцена intro_depot (редактор катсцен) — вступление в депо ставит она, а не автоматика ниже
  if (cutOf('intro_depot')) {
    ensureShoha();
    const post = (await playCut('intro_depot', { inside: true })) || [];
    if (!W.storyPreview) { const m = loadRaid(); S(m).intro = 'done'; saveRaid(m); if (W.run) W.run.meta = m; }
    end(); emit('storyHubLine');
    if (W.storyPreview) hud.toast('Просмотр вступления: прогресс не менялся', 6000); else runPost(post);
    W.storyPreview = false;
    return;
  }
  const p = W.player, v = ensureShoha(); faceToFace(v);
  const T = p.pos.clone(), Sh = v.pos.clone();
  const s0 = twoShot(T, Sh, 3.6);
  shot(s0.pos, s0.look, 0); shot(s0.pos.clone().add(new THREE.Vector3(0, -0.15, 0)).lerp(s0.look, 0.12), s0.look, 3);
  await fade(0, 2.0);
  dxBegin();
  const post = await playDialogue('intro_depot', v);   // в конце узла «Держи…» — кредиты, провода, долг, первые задания
  if (!W.storyPreview) { const m = loadRaid(); S(m).intro = 'done'; saveRaid(m); if (W.run) W.run.meta = m; }
  end();
  emit('storyHubLine');
  if (W.storyPreview) hud.toast('Просмотр вступления: прогресс не менялся', 6000); else runPost(post, v);
  W.storyPreview = false;
}

// ---------------------------------------------------------------- сцены в депо (scene:ДИАЛОГ из заданий и правил)
async function sceneTalk(id, o = {}) {
  const D = dlgOf(id); if (!D) return;
  let v = residentOf(D.npc); if (!v && D.npc === 'shoha') v = ensureShoha();
  // тест из редактора сюжета: собеседницы нет в депо — ставим её модель перед Санко
  if (!v && o.spawn && STORY.chars[D.npc]?.model) {
    const p = W.player.pos, yaw = W.player.yaw || 0;
    let x = p.x + Math.sin(yaw) * 2.2, z = p.z + Math.cos(yaw) * 2.2;
    if (!spotOk(x, z, 0.5)) ({ x, z } = besideSpot(p, 2.2, yaw));
    v = spawnResident(W.room, { x, z, rot: Math.atan2(p.x - x, p.z - z), model: STORY.chars[D.npc].model, id: D.npc, st: null });
  }
  if (!v) { const m = loadRaid(); let cur = D.start; for (let g = 0; g < 40 && cur; g++) { const r = resolve(m, D, cur); if (!r) break; if (r.n.text) hud.toast(`${speaker(D, r.n.who).nm}: ${textOf(m, r.n)}`, 5000); cur = r.n.next; } return; }
  begin(); cine.npc = v; faceToFace(v); W.player.rig.update(0); v.rig.update(0);
  dxBegin();
  const post = await playDialogue(id, v);
  end(); emit('storyHubLine'); runPost(post, v);
}
// редактор сюжета → index.html?dlg=ID: сыграть диалог в депо (собеседница встанет перед Санко, если её там нет)
export const testDialogue = (id) => sceneTalk(id, { spawn: true });

// ---------------------------------------------------------------- катсцены из данных (story.json: cuts; редактор — index.html?cuted=1)
// cut = { title, where, on, if, once, clear, actors: { ключ: { at: [x, z], rot: градусы } }, steps: [...] }; ключ — hero (Санко), boss или персонаж из chars.
// where — место: 'depot' (по умолчанию) | 'room:ЗОНА/ШАБЛОН' (комната или уровень из редактора уровней) | 'boss:ID' (арена босса).
//   Координаты — в системе места: в депо как есть, в комнате — шаблона (в забеге комната может стоять с поворотом),
//   на арене — от босса: начало — где он появился, +z — к двери, откуда вошла Санко, +x — вправо от него.
// on — когда: 'cut' (действие cut:ИМЯ, только депо) | 'enter' (вход в депо или в комнату) | 'zone' (зона-триггер с этим именем)
//   | 'transit' (переход между зонами from → to, «*» — любая; место — комната из редактора уровней, обычно типа «Переход»)
//   | 'boss_intro' (перед боем) | 'boss_dead' (после победы, на арене). if — условие, once (по умолчанию да) — один раз,
//   clear — убрать врагов перед сценой (после боя — по умолчанию да).
// Жилец депо играет сам себя; кого в депо нет — встаёт по своей модели (chars.<ключ>.model) и уходит после сцены.
// После сцены жильцы возвращаются на свои места, Санко остаётся там, где её оставила сцена.
// Шаги по порядку (off: true — пропустить):
//   shot { pos, look, fov, dur, wait }        кадр: dur — переход от прошлого кадра (0 — склейка), wait — дождаться перехода
//   line { who, text, emo, cam, to }          реплика: cam 'keep' — кадр не менять, 'dx' — через плечо (с кем — to)
//   dialogue { id }                           дерево диалога из dialogues (с вариантами ответа), камера — через плечо
//   move { who, to: [x, z], rot, run, wait }  дойти до точки (по прямой), rot — куда повернуться в конце
//   turn { who, face, rot, dur }              повернуться к актёру face или на угол rot
//   look { who, at }                          смотреть на актёра at (пусто — перестать)
//   anim { who, kind, name, wait }            kind: clip — клип один раз, pose — поза, пока не сменят, gest — жест, fid — привычка
//   wait { sec }   fade { to: 1|0, dur }   card { text, sub, dur }   sound { name }   music { name } (пусто — тишина)   do { acts: [...] }
export const cutOf = (id) => (STORY.cuts || {})[id] || null;
export const CUT_GEST = [['present', 'показать рукой'], ['spread', 'развести руками'], ['point', 'указать'], ['nod', 'кивнуть'], ['beat', 'отбить такт']];
export const CUT_FID = [['hip', 'рука на бедре'], ['cross', 'скрестить руки'], ['chin', 'задуматься'], ['glasses', 'поправить очки'], ['neck', 'потереть шею'], ['wipe', 'утереть лоб'], ['stretch', 'потянуться'], ['shrug', 'пожать плечами'], ['check', 'осмотреть руку'], ['look', 'оглядеться']];
const FID_DUR = { hip: 5, cross: 6, chin: 4, glasses: 1.8, neck: 2.6, wipe: 2, stretch: 3.1, shrug: 1.6, check: 3, look: 3.1 };
const D2R = Math.PI / 180, r2 = (x) => Math.round(x * 100) / 100, r1 = (x) => Math.round(x * 10) / 10;
// ---------------- система координат места: { ox, oz, a } — начало и поворот (мир = начало + поворот(локальные))
export function bossFrame(b = W.boss, from = W.player && W.player.pos) {
  if (!b) return { ox: 0, oz: 0, a: 0 };
  return { ox: b.pos.x, oz: b.pos.z, a: from ? Math.atan2(from.x - b.pos.x, from.z - b.pos.z) : 0 };
}
export function cutFrame(where) {
  const R = W.room, w = String(where || 'depot'); if (!R) return { ox: 0, oz: 0, a: 0 };
  if (w.startsWith('boss:')) return R.cutFrame || bossFrame();
  if (w.startsWith('room:')) { const k = (R.cell && R.cell.tpl && R.cell.tpl.k) || 0; return { ox: 0, oz: 0, a: k * Math.PI / 2 }; }
  return { ox: 0, oz: 0, a: 0 };
}
const fW = (F, x, z) => { const c = Math.cos(F.a), s = Math.sin(F.a); return [F.ox + x * c + z * s, F.oz - x * s + z * c]; };
const fL = (F, x, z) => { const c = Math.cos(F.a), s = Math.sin(F.a), dx = x - F.ox, dz = z - F.oz; return [dx * c - dz * s, dx * s + dz * c]; };
// катсцена в мировых координатах места (toWorld) или обратно в координатах места — копия
export function cutXform(C, F, toWorld = true) {
  const D = JSON.parse(JSON.stringify(C)); if (!F || (!F.ox && !F.oz && !F.a)) return D;
  const P = toWorld ? fW : fL, da = (toWorld ? 1 : -1) * F.a / D2R;
  const rr = (deg) => (deg == null || deg === '' ? deg : r1((((+deg + da) % 360) + 360) % 360));
  const pt = (p) => P(F, p[0], p[1]).map(r2);
  for (const A of Object.values(D.actors || {})) { if (A.at) A.at = pt(A.at); if (A.rot != null) A.rot = rr(A.rot); }
  for (const s of D.steps || []) {
    if (s.t === 'shot' && s.pos && s.look) {
      for(const v of [s.pos,s.look,...(s.via||[]).flat()]){
        const [x,z]=pt([v[0],v[2]]);v[0]=x;v[2]=z;
      }
    }
    else if (s.t === 'move') { if (s.to) s.to = pt(s.to); if (s.rot != null && s.rot !== '') s.rot = rr(s.rot); }
    else if (s.t === 'turn' && !s.face && s.rot != null && s.rot !== '') s.rot = rr(s.rot);
  }
  return D;
}
// ---------------- какая катсцена играет: место, случай, условие, «один раз»
// W.cutTest — тест из редактора (index.html?cut=ИМЯ): эта катсцена играет, даже если уже была
function pickCut(where, on, m = loadRaid()) {
  const seen = S(m).cutsSeen || [];
  for (const [id, C] of Object.entries(STORY.cuts || {})) {
    if ((C.where || 'depot') !== where || (C.on || 'cut') !== on) continue;
    if (C.once !== false && seen.includes(id) && W.cutTest !== id) continue;
    if (!cond(m, C.if)) continue;
    return id;
  }
  return null;
}
function markSeen(id) { const m = loadRaid(), s = S(m); s.cutsSeen ||= []; if (!s.cutsSeen.includes(id)) s.cutsSeen.push(id); saveRaid(m); if (W.run && W.run.meta) Object.assign(W.run.meta, { story: m.story }); }
const tplNameOf = (c) => (c && (c.tplName || (c.tpl && c.tpl.t && c.tpl.t.name))) || null;
const raidOk = () => !(W.storyPreview || W.cutEditor || W.inTransit || !W.run || W.run.tutorial);
// переход между зонами: своя катсцена (on: 'transit', from / to — зона или «*» любая). Точное совпадение важнее «любой».
// По умолчанию играет каждый раз (once — только если отмечено)
W.hooks.pickTransit = (from, to) => {
  if (W.storyPreview || W.cutEditor || !W.run || W.run.tutorial) return null;
  const m = loadRaid(), seen = S(m).cutsSeen || []; let best = null, bs = -1;
  for (const [id, C] of Object.entries(STORY.cuts || {})) {
    if (C.on !== 'transit' || !String(C.where || '').startsWith('room:')) continue;
    const f = C.from || '*', t = C.to || '*';
    if ((f !== '*' && f !== from) || (t !== '*' && t !== to)) continue;
    if (C.once === true && seen.includes(id) && W.cutTest !== id) continue;
    if (!cond(m, C.if)) continue;
    const sc = (f !== '*' ? 2 : 0) + (t !== '*' ? 1 : 0); if (sc > bs) { bs = sc; best = id; }
  }
  return best;
};
W.hooks.cutData = (id) => cutOf(id);
W.hooks.playTransitCut = (id) => playCut(id);
// вход в комнату рейда из редактора уровней (клуб, свои уровни): катсцена «при входе»
W.hooks.storyRoom = (room) => {
  if (!raidOk() || W.run.hub || !room || cine) return;
  const nm = tplNameOf(room.cell); if (!nm) return;
  const id = pickCut(`room:${W.zoneId}/${nm}`, 'enter'); if (id) later(0.15, () => playCut(id));
};
// зоны-триггеры (редактор уровней: «Триггер катсцены»): Санко зашла — катсцена с этим именем, если подходит условие
W.hooks.cutZones = () => {
  if (cine || !raidOk()) return; const R = W.room, p = W.player; if (!R || !p || !R.cutZones) return;
  for (const Z of R.cutZones) {
    if (Z.fired || p.pos.x < Z.x0 || p.pos.x > Z.x1 || p.pos.z < Z.z0 || p.pos.z > Z.z1) continue;
    Z.fired = true; const C = cutOf(Z.id); if (!C) continue;
    const m = loadRaid(); if (C.once !== false && (S(m).cutsSeen || []).includes(Z.id) && W.cutTest !== Z.id) continue;
    if (!cond(m, C.if)) continue;
    playCut(Z.id); break;
  }
};
// босс появился: система координат арены и катсцена «перед боем» (пока она идёт, бой стоит)
W.hooks.hangakuDefeat=()=>{
  const m=loadRaid(),story=initStory(m);
  (story.flags ||= {}).hangaku_rematch=true;
  saveRaid(m);W.run.meta=m;
};
W.hooks.storyBossSpawn = (b) => {
  if (!W.room || !b) return; W.room.cutFrame = bossFrame(b, W.player && W.player.pos);
  if (!raidOk()) return;
  const id = b.takano&&W.test?.room&&cutOf('takano_intro')?'takano_intro':pickCut('boss:' + b.id, 'boss_intro');
  if(b.id==='club_free'){
    if(!id){b.def.nm='Хангаку';music.brawl(false);}
    else if(id==='club_brawl'||id==='club_rematch'){
      if(id==='club_rematch')b.def.nm='Хангаку';
      const desk=W.room.props.find(o=>o.id==='club_dj_booth');
      // On the open floor, frame the conversation along the actual approach.
      // In tight corners or upstairs use the authored stage blocking.
      if(desk && (Math.abs(b.pos.x)>4.8 || Math.abs(b.pos.z)>4.8 || b.pos.y>1.2)){
        W.room.cutFrame={ox:desk.x+Math.sin(desk.rot)*6.4,oz:desk.z+Math.cos(desk.rot)*6.4,a:desk.rot};
        b.pos.y=(W.room.props.find(o=>o.id==='club_dancefloor')?.y??.30)+.03;
      }
      b.clubIntro=true;
    }
  }
  if(b.takano&&!id)music.takano(false);
  if(id)later(b.takano||b.clubIntro?0:.15,()=>{
    if(W.boss!==b||b.dead)return;
    if(!cine)playCut(id,{preview:!!((b.takano||b.clubIntro)&&(W.test||W.cutTest))});
    else if(b.clubIntro){b.clubIntro=false; music.brawl(false);}
  });
};
// The duel has already been settled. Keep the yielded actor out of combat and the boss HUD.
W.hooks.clubAfterFight=async b=>{
  const room=W.room;
  if(!room || !b.yielded || cine || !cutOf('club_after') || W.player.dead)return;
  const entry=W.player.pos.clone(), yaw=W.player.yaw, origin=b.pos.clone(), oldFrame=room.cutFrame;
  b.def.nm='Хангаку';
  const desk=room.props.find(o=>o.id==='club_dj_booth');
  if(desk){
    room.cutFrame={ox:desk.x+Math.sin(desk.rot)*6.4,oz:desk.z+Math.cos(desk.rot)*6.4,a:desk.rot};
    b.pos.y=W.player.pos.y=.33;
  }
  room.clubActor=b;
  try {await playCut('club_after',{preview:!!W.test});}
  finally {
    room.clubActor=null;room.cutFrame=oldFrame;
    b.speakVowel?.(null);b.pos.copy(origin);b.group.position.copy(origin);
    if(W.room===room){hangakuAtBar(room,b);W.player.enterRoom(entry,yaw);W.player.camYaw=yaw;W.player.camPos.copy(entry).add(new THREE.Vector3(-Math.sin(yaw)*2.5,1.7,-Math.cos(yaw)*2.5));}
  }
};
const angLerp = (a, b, k) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * k; };
const rotOf = (v) => (v === W.player || v.isBoss ? v.yaw : v.rot || 0);
// поставить актёра: full — с обновлением позы (в начале сцены), без него — только место и поворот (каждый кадр ходьбы)
export function cutPlace(v, x, z, rot, full = true) {
  if (v.isBoss) {   // босс: своё тело (клипы или процедурная модель), ходьбу и взгляд ему ставит game.js в режиме кино
    v.pos.x = x; v.pos.z = z; v.group.position.copy(v.pos);
    if (rot != null) { v.yaw = rot; if (v.rig) v.rig.root.rotation.y = rot; else if (v.model) v.model.rotation.y = rot; }
    if (full) { v.group.updateMatrixWorld(true); if (v.rig) v.rig.update(0); }
    return;
  }
  if (v === W.player) { v.pos.set(x, v.pos.y, z); v.group.position.copy(v.pos); if (rot != null) { v.yaw = v.camYaw = rot; v.rig.root.rotation.y = rot; } }
  else { v.pos.set(x, 0, z); v.group.position.set(x, 0, z); if (rot != null) { v.rot = rot; v.group.rotation.y = rot; } }
  if (full) { v.group.updateMatrixWorld(true); v.rig.update(0); }
}
const setWalk = (v, f) => { if (v === W.player || v.isBoss) v.cutWalk = f; else v.walk = f; };
const setPose = (v, p) => { if (v === W.player) v.cutPose = p; else v.pose = p; };
function headPos(v) { if (v === W.player) return headOf(true); if (v.isBoss) return v.headPos(); return v.rig.bones.head ? v.rig.bones.head.getWorldPosition(new THREE.Vector3()) : v.pos.clone().setY(1.5); }
// актёры сцены
export function cutCast(C) {
  const K = { cast: {}, spawned: [], saved: [] };
  for (const [key, A] of Object.entries(C.actors || {})) {
    let v = key === 'hero' ? W.player : key === 'boss' ? (W.room.clubActor || (W.boss && !W.boss.dead ? W.boss : null)) : residentOf(key);
    if (!v && key === 'boss') continue;
    if (!v) {
      const ch = STORY.chars[key]; if (!ch || !ch.model) continue;
      const at = A.at || [W.player.pos.x + 1.5, W.player.pos.z];
      v = spawnResident(W.room, { x: at[0], z: at[1], rot: (A.rot || 0) * D2R, model: ch.model, id: key, st: null }); if (!v) continue;
      K.spawned.push(v);
    } else if (v !== W.player && !v.isBoss) K.saved.push([v, v.pos.clone(), v.rot || 0]);
    K.cast[key] = v; if (v !== W.player) v.cut = true;
    if (A.at) cutPlace(v, A.at[0], A.at[1], A.rot != null ? A.rot * D2R : undefined);
  }
  return K;
}
export function cutUncast(K) {
  for (const v of Object.values(K.cast)) { setWalk(v, 0); setPose(v, null); if (v !== W.player) { v.cut = false; v.lookTarget = null; } }
  for (const v of K.spawned) { v.group.removeFromParent(); const R = (W.room && W.room.residents) || []; const i = R.indexOf(v); if (i >= 0) R.splice(i, 1); delete K.cast[v.id]; }
  for (const [v, p, r] of K.saved) cutPlace(v, p.x, p.z, r);
  // босс остаётся, где его оставила сцена: тело физики — туда же
  const b = K.cast.boss; if (b && b.isBoss && !b.yielded) { b.cutWalk = 0; if (b.vel) b.vel.set(0, 0, 0); if (b.ch && W.phys) { try { W.phys.removeCharacter(b.ch); } catch (e) { } b.ch = W.phys.character(b.pos.x, 1, b.pos.z, Math.min(1, b.radius), Math.max(0.3, b.height / 2 - b.radius), GROUPS.char); } }
  W.cineLook = null;
}
// двигаются и меняют позы только актёры сцены (их вернут на места); остальные жильцы могут лишь говорить и быть собеседницей
const actorOf = (K, key) => (!key ? null : key === 'hero' ? W.player : K.cast[key] || null);
const voiceOf = (who) => (who === 'boss' ? { nm: (W.room?.clubActor||W.boss)?.def.nm || 'Босс', col: '#ff7a5a' } : STORY.chars[who] || { nm: who });
// fast — шаг без ожидания: просмотр «с шага» в редакторе проматывает всё до него
async function cutStep(s, K, fast) {
  const v = actorOf(K, s.who);
  switch (s.t) {
    case 'shot': {
      if (!s.pos || !s.look) return;
      cine.lastWho = null;   // следующая реплика «через плечо» поставит свой план
      shot(new THREE.Vector3(...s.pos), new THREE.Vector3(...s.look), fast ? 0 : +s.dur || 0, +s.fov || null);
      cine.cam.followHero=!!s.followHero;
      if(s.via?.length && cine.cam.dur){
        const c=cine.cam;
        const curve=(a,i,b)=>new THREE.CatmullRomCurve3([a,...s.via.map(pair=>new THREE.Vector3(...pair[i])),b]);
        c.path=curve(c.from,0,c.to);c.gaze=curve(c.lookFrom,1,c.look);
      }
      if (!fast && s.wait && s.dur > 0) await sleep(+s.dur);
      return;
    }
    case 'move': {
      if (!v || !s.to) return;
      const fx = v.pos.x, fz = v.pos.z, tx = s.to[0], tz = s.to[1], dist = Math.hypot(tx - fx, tz - fz);
      const head = dist > 0.05 ? Math.atan2(tx - fx, tz - fz) : rotOf(v), endRot = s.rot != null && s.rot !== '' ? +s.rot * D2R : head;
      if (fast || cine.skip || dist < 0.02) { cutPlace(v, tx, tz, endRot); return; }
      const dur = dist / (s.run ? 3.6 : 1.3), r0 = rotOf(v); let t = 0;
      const done = new Promise((res) => cine.tasks.push((dt) => {
        if (!cine) { res(); return false; }
        t += cine.skip ? 1e9 : dt; const k = Math.min(1, t / dur);
        if (k >= 1) { cutPlace(v, tx, tz, endRot, false); setWalk(v, 0); res(); return false; }
        cutPlace(v, fx + (tx - fx) * k, fz + (tz - fz) * k, angLerp(r0, s.backward ? endRot : head, Math.min(1, t / 0.35)), false); setWalk(v, (s.backward && v === W.player ? -1 : 1) * (s.run ? 1 : 0.3));
        return true;
      }));
      if (s.wait !== false) await done;
      return;
    }
    case 'turn': {
      if (!v) return;
      const f = actorOf(K, s.face), r1 = f ? Math.atan2(f.pos.x - v.pos.x, f.pos.z - v.pos.z) : (+s.rot || 0) * D2R, r0 = rotOf(v), dur = fast ? 0 : +s.dur || 0.5;
      if (dur <= 0 || cine.skip) { cutPlace(v, v.pos.x, v.pos.z, r1); return; }
      let t = 0;
      await new Promise((res) => cine.tasks.push((dt) => { if (!cine) { res(); return false; } t += cine.skip ? 1e9 : dt; const k = Math.min(1, t / dur), e = k * k * (3 - 2 * k); cutPlace(v, v.pos.x, v.pos.z, angLerp(r0, r1, e), false); if (k >= 1) { res(); return false; } return true; }));
      return;
    }
    case 'look': { if (v) { cine.looks[s.who] = s.at || null; if (!s.at) { if (v === W.player) W.cineLook = null; else v.lookTarget = null; } } return; }
    case 'anim': {
      if (!v || !s.name) return;
      if (s.kind === 'pose') { setPose(v, s.name === '-' ? null : s.name); return; }
      if (fast) return;
      if (s.kind === 'clip') { const d = v.rig.play(s.name, { fadeIn: 0.2, fadeOut: 0.25 }); if (s.wait && d) await sleep(d); return; }
      const L = v.life; if (!L) return;
      if (s.kind === 'gest') { L.gest = { k: s.name, s: 'R', t: 0, dur: s.name === 'nod' ? 0.7 : 1.2 }; L.gestIn = 99; if (s.wait) await sleep(L.gest.dur); }
      else if (s.kind === 'fid') { L.fid = { k: s.name, t: 0, dur: FID_DUR[s.name] || 2.5, s: 'R' }; if (s.wait) await sleep(L.fid.dur); }
      return;
    }
    case 'line': {
      if (fast) return;
      if(s.introduces && W.boss?.id==='club_free')W.boss.def.nm='Хангаку';
      const who = s.who || 'hero', ch = voiceOf(who), hero = who === 'hero';
      if (s.cam === 'dx') {   // через плечо: Санко и собеседница
        const other = hero ? actorOf(K, s.to) || residentOf(s.to) : v || residentOf(who);
        if (other && other !== W.player && cine.npc !== other) { cine.npc = other; dxBegin(); }
        else if (other && !cine.dx) dxBegin();
      }
      await say(s.speaker || ch.nm || who, fill(loadRaid(), s.text || ''), { autoSec: +s.autoSec || 0, radio:!!s.radio, rushed:s.rushed, trackTimed:s.trackTimed, key: who==='boss'&&W.boss?.takano?'takano':who==='boss'&&v?.id==='club_free'?'hangaku':who, pitch: ch.voice, npc: v || (hero ? W.player : residentOf(who)), emo: s.emo || 'neutral', col: ch.col, role: ch.role, hero, shot: s.cam === 'dx' ? undefined : false });
      return;
    }
    case 'dialogue': {
      if (fast) return;
      const D = dlgOf(s.id); if (!D) return;
      const nv = actorOf(K, D.npc) || residentOf(D.npc); if (nv && nv !== W.player) { cine.npc = nv; dxBegin(); }
      K.post.push(...await playDialogue(s.id, nv));
      return;
    }
    case 'wait':
      if (fast || cine.skip) return;
      if (s.gameTime) {
        let left = +s.sec;
        await new Promise(resolve => cine.tasks.push(dt => {
          left -= dt;
          if (!cine.skip && left > 0) return true;
          resolve(); return false;
        }));
      } else await sleep(+s.sec || 1);
      return;
    case 'fade': if (fast) { fadeEl.style.transition = 'none'; fadeEl.style.opacity = s.to ? 1 : 0; } else await fade(s.to ? 1 : 0, +s.dur || 0.8); return;
    case 'card': if (!fast) await card(s.text || '', s.sub || '', +s.dur || 2.6); return;
    case 'sound': if (!fast && s.name && audio.ready) audio.play(s.name, { vol: +s.vol || 0.8 }); return;
    case 'music': if (s.name) music.play(s.name, true); else music.stop(); return;
    case 'do': {
      if (fast || !(s.acts || []).length) return;
      const mm = loadRaid(); act(mm, s.acts, K.post); saveRaid(mm); if (W.run) W.run.meta = mm;
      return;
    }
  }
}
// сыграть катсцену в депо. o.data — несохранённая (редактор), o.from — начать с шага, o.preview — прогресс не трогать,
// o.editor — после сцены не возвращать в игру, o.inside — внутри уже идущей сцены (вступление). Вернёт действия про окна или null
// o.world — данные уже в мировых координатах (редактор катсцен)
export async function playCut(id, o = {}) {
  const C0 = o.data || cutOf(id); if (!C0 || !W.room || !W.player || (cine && !o.inside)) return null;
  const C = o.world ? C0 : cutXform(C0, cutFrame(C0.where));
  const prevPrev = W.storyPreview; if (o.preview) W.storyPreview = true;
  if (!o.preview && id && !o.data && !W.run?.tutorial) markSeen(id);
  // враги (кроме босса) уходят: после боя — по умолчанию
  if (o.clear ?? C.clear ?? (C.on === 'boss_dead')) { const keep = W.enemies.filter((e) => e.isBoss); for (const e of W.enemies) if (!e.isBoss) { try { e.remove(); } catch (er) { } } W.enemies.length = 0; W.enemies.push(...keep); clearProjectiles(); }
  if (!o.inside) begin();
  const fov0 = W.camera.fov; cine.tasks = []; cine.looks = {}; cine.cam = null;
  const intro=id==='takano_intro'&&W.boss?.takano;
  const entry=intro&&W.player.pos.clone();
  const rematch=id==='club_rematch'&&W.boss?.id==='club_free';
  const brawl=(id==='club_brawl'||rematch)&&W.boss?.id==='club_free';
  if(brawl){W.player.pos.y=W.boss.pos.y;W.boss.clubIntro=true;}
  const K = cutCast(C); K.post = [];
  const stage=intro?intro.introStage(entry):W.hooks.lessonStage?.(id,K.cast);
  if(stage)cine.tasks.push(stage.tick);
  // Sample the music cursor rather than accumulating the capped physics timestep.
  const sync=(intro||brawl)&&!rematch&&!o.editor&&!o.from;
  let elapsed=0,deadline=0;
  if(sync){
    const el=brawl?music.brawl(true):music.takano(true);
    let last=performance.now(),stalled=0,fallback=!el;
    cine.trackClock=()=>{
      const now=performance.now(),delta=(now-last)/1000;
      last=now;
      const cursor=el?.currentTime||0;
      stalled=cursor>elapsed?0:stalled+delta;
      if(cursor>0&&!el.error&&stalled<4)fallback=false;
      else if(stalled>5||el?.error)fallback=true;
      const old=elapsed;
      elapsed=fallback?elapsed+Math.min(delta,.1):Math.max(elapsed,cursor);
      return elapsed-old;
    };
  }
  // взгляды следят за головой цели
  cine.tasks.push(() => { if (!cine) return false; for (const [w, a] of Object.entries(cine.looks || {})) { if (!a) continue; const v = actorOf(K, w), t = actorOf(K, a); if (!v || !t) continue; const hp = headPos(t); if (v === W.player) W.cineLook = hp; else v.lookTarget = hp; } return true; });
  const steps = (C.steps || []).filter((s) => s && !s.off), from = Math.min(o.from || 0, steps.length);
  // экран чёрный (после рейда), а затемнения в сцене нет — проявить
  if (id!=='pro_city' && +fadeEl.style.opacity > 0.5 && !steps.some((s) => s.t === 'fade')) fade(0, 1.4);
  for (let i = 0; i < steps.length; i++) {
    if (!cine) break;
    try {
      const s=steps[i];
      if(!cine.skip)stage?.cue?.(s);
      if(sync&&cine.skip)break;
      if(sync&&(s.t==='wait'||s.t==='line'&&s.autoSec)){
        deadline+=+(s.autoSec||s.sec);
        const line=s.t==='line'?cutStep({...s,trackTimed:true},K,false):null;
        await new Promise(resolve=>cine.tasks.push(()=>{
          if(!cine.skip&&elapsed+1e-6<deadline)return true;
          if(line)cine.skipNow?.();
          resolve();return false;
        }));
        if(line)await line;
      }else await cutStep(s,K,i<from);
    }catch(e){console.error('катсцена',id,i,e);}
  }
  if (cine) { cine.tasks.length = 0; cine.looks = {}; }
  if(sync){
    music.finishIntro(cine.skip||music.decks?.[music.di]?.el.currentTime<(brawl?55.95:47.95));
    cine.trackClock=null;
  }
  if(rematch&&!o.editor){audio.syn('clank',{vol:.9});music.brawl(false);}
  if(brawl){
    const b=W.boss;
    b.clubIntro=false;b.def.nm='Хангаку';b.speakVowel?.(null);
    if(b.ch)W.phys.placeCharacter(b.ch,b.pos.x,b.pos.y+b.height/2,b.pos.z);
  }
  stage?.dispose();
  cutUncast(K);
  if(intro){
    const b=intro.b;
    W.phys.placeCharacter(b.ch,b.pos.x,b.pos.y+b.height/2,b.pos.z);
    const p=W.player;
    p.pos.copy(entry);p.group.position.copy(entry);
    p.yaw=Math.atan2(b.pos.x-entry.x,b.pos.z-entry.z);
    p.camPitch=Math.atan2(b.pos.y-entry.y,Math.max(1,Math.hypot(entry.x-b.pos.x,entry.z-b.pos.z)));
  }
  if(!W.room?.clubActor)W.player.enterRoom(W.player.pos.clone(), W.player.yaw);   // физика — туда, где Санко осталась
  if (!o.inside) end({ keep: !!o.editor });
  W.camera.fov = fov0; W.camera.updateProjectionMatrix();
  W.storyPreview = prevPrev;
  if (o.inside) return K.post;
  emit('storyHubLine');
  if (!o.preview) runPost(K.post);
  return K.post;
}
// редактор сюжета и катсцен → index.html?cut=ID: сыграть катсцену в депо
export const testCut = (id) => playCut(id);
