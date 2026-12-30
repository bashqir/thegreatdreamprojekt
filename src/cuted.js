// Редактор катсцен: index.html?cuted=1 (&cut=ИМЯ или &where=МЕСТО). Настоящее место из игры (депо, арена босса, комната из редактора уровней); слева — катсцены и актёры, справа — шаги и свойства шага.
// Камера: ПКМ — обзор, WASD — лететь, Q/E — ниже/выше, Shift — быстрее, колесо — вперёд/назад, СКМ — сдвиг.
// K — записать вид камеры в выбранный «Кадр» (или добавить новый кадр), H — посмотреть кадр без панелей, Delete — удалить шаг,
// Ctrl+D — копия шага, Ctrl+Z — отменить, Ctrl+S — сохранить. Актёры стоят так, как будут стоять после выбранного шага.
// Данные — STORY.cuts; сохраняется только раздел cuts в data/story.json (остальное берётся с диска как есть).
// Катсцены этого места редактор держит в мировых координатах (_w), при сохранении — обратно в координаты места (story.js: cutXform).
// Проигрыватель — playCut в story.js, тот же, что в игре.
import * as THREE from 'three';
import { W } from './state.js';
import { STORY } from './storydata.js';
import { playCut, cutCast, cutUncast, cutPlace, cutFrame, cutXform, CUT_GEST, CUT_FID } from './story.js';
import { openCutPlace, cutPlaces, placeName } from './cutplace.js';
import { PLAYLIST } from './music.js';
import { ZONES } from './zones.js';
import { update as gUpdate } from './game.js';
import { audio } from './audio.js';

const D2R = Math.PI / 180, R2D = 180 / Math.PI;
const h = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'cls') e.className = v; else if (k.startsWith('on')) e[k] = v; else if (v !== false && v != null) e.setAttribute(k, v); } for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c)); return e; };
const r2 = (x) => Math.round(x * 100) / 100, r05 = (x) => Math.round(x * 20) / 20;
const nm = (k) => (k === 'boss' ? (W.boss && W.boss.def.nm) || 'Босс' : k === 'hero' ? (STORY.chars.hero && STORY.chars.hero.nm) || 'Санко' : (STORY.chars[k] && STORY.chars[k].nm) || k || '—');
const colOf = (k) => (k === 'boss' ? '#ff7a5a' : (STORY.chars[k] && STORY.chars[k].col) || '#ffd060');
const TYPES = [['shot', '🎥', 'Кадр'], ['line', '💬', 'Реплика'], ['dialogue', '🗨', 'Диалог'], ['move', '🚶', 'Идти'], ['turn', '↻', 'Повернуться'], ['look', '👁', 'Смотреть'],
  ['anim', '🤸', 'Анимация'], ['wait', '⏱', 'Пауза'], ['fade', '◐', 'Затемнение'], ['card', '▤', 'Титр'], ['sound', '♪', 'Звук'], ['music', '🎵', 'Музыка'], ['do', '⚙', 'Действия']];
const TY = Object.fromEntries(TYPES.map(([k, i, n]) => [k, { i, n }]));
const EMO = [['neutral', 'спокойно'], ['joy', 'радость'], ['angry', 'злость'], ['sad', 'грусть'], ['skeptical', 'скепсис'], ['serious', 'серьёзность'], ['surprise', 'удивление']];
const KINDS = [['fid', 'привычка'], ['gest', 'жест'], ['clip', 'клип один раз'], ['pose', 'поза, пока не сменят']];

let place = 'depot', F = null, cur = null, sel = null, dirty = false, undo = [], K = null, base = {}, heroHome = null, pick = null, frameView = false, playing = false;
let yaw = 0, pitch = 0, rmb = false, mmb = false, stMsg = '', stBad = false;
const keys = new Set();
const cut = () => (cur && STORY.cuts[cur]) || null;
const firstHere = () => Object.keys(STORY.cuts).find((id) => (STORY.cuts[id].where || 'depot') === place) || null;   // править можно только катсцены этого места
const rotOf = (v) => (v === W.player || v.isBoss ? v.yaw : v.rot || 0);
const objOf = (k) => (k === 'hero' ? W.player : (K && K.cast[k]) || null);
const actorKeys = () => { const C = cut(); return ['hero', ...Object.keys((C && C.actors) || {}).filter((k) => k !== 'hero')]; };
const headOf = (v) => (v.isBoss ? v.headPos() : v.rig.bones.head ? v.rig.bones.head.getWorldPosition(new THREE.Vector3()) : v.pos.clone().setY(v.pos.y + 1.45));
let root, elL, elR, elB, tipEl;

export function startCutEditor(o = {}) {
  STORY.cuts ||= {};
  W.cutEditor = true;   // катсцены по случаям (вход, зона, босс) в редакторе сами не запускаются
  // место: у открываемой катсцены — её, иначе из адреса, иначе депо
  const C0 = o.open && STORY.cuts[o.open];
  place = (C0 && C0.where) || o.where || 'depot';
  if (!openCutPlace(place)) { place = 'depot'; openCutPlace('depot'); }
  // враги стоят и мешают смотреть — убрать (босс остаётся: он актёр)
  for (const e of W.enemies.slice()) if (!e.isBoss) { try { e.remove(); } catch (er) { } }
  W.enemies.splice(0, W.enemies.length, ...W.enemies.filter((e) => e.isBoss));
  // пара кадров в игре — Санко убирает оружие (в депо) и «оживает», потом игра замирает: дальше правит редактор
  W.mode = 'play'; try { gUpdate(1 / 60); gUpdate(1 / 60); } catch (e) { console.warn(e); }
  W.mode = 'edit';
  F = cutFrame(place);
  for (const [id, C] of Object.entries(STORY.cuts)) if ((C.where || 'depot') === place) STORY.cuts[id] = { ...cutXform(C, F, true), _w: 1 };
  heroHome = { x: W.player.pos.x, z: W.player.pos.z, rot: W.player.yaw };
  const p = W.player.pos, b = W.boss;
  if (b) { const m = p.clone().lerp(b.pos, 0.5); W.camera.position.set(p.x + (p.z - b.pos.z) * 0.35, p.y + 4.5, p.z + (b.pos.x - p.x) * 0.35); W.camera.lookAt(m.x, 1.2, m.z); }
  else { W.camera.position.set(p.x, p.y + 4.2, p.z + 6.5); W.camera.lookAt(p.x, p.y + 1, p.z); }
  syncAngles();
  buildUi(); bindInput();
  const here = Object.keys(STORY.cuts).filter((id) => (STORY.cuts[id].where || 'depot') === place);
  cur = C0 && here.includes(o.open) ? o.open : here[0] || null;
  W.editTick = tick;
  recast(); renderAll();
  addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
}

// ---------------------------------------------------------------- данные, отмена, сохранение
function edit(fn, re = false) { undo.push(JSON.stringify(STORY.cuts)); if (undo.length > 100) undo.shift(); fn(); dirty = true; if (re) recast(); else applyPose(); renderAll(); }
function doUndo() { const s = undo.pop(); if (!s) return; STORY.cuts = JSON.parse(s); if (!cut() || (cut().where || 'depot') !== place) cur = firstHere(); const C = cut(); if (C && sel != null && sel >= C.steps.length) sel = null; dirty = true; recast(); renderAll(); }
async function save() {
  try {
    const disk = await (await fetch('data/story.json', { cache: 'no-store' })).json();
    disk.cuts = {};   // катсцены этого места — из мировых координат обратно в координаты места
    for (const [id, C] of Object.entries(STORY.cuts)) { if (C._w) { const L = cutXform(C, F, false); delete L._w; disk.cuts[id] = L; } else disk.cuts[id] = JSON.parse(JSON.stringify(C)); }
    const r = await fetch('/dev/data?path=story.json', { method: 'POST', body: JSON.stringify(disk, null, 1) });
    if (!r.ok) throw new Error(r.status === 400 ? 'сервер не пускает story.json — перезапусти tools/serve.py' : 'HTTP ' + r.status);
    dirty = false; status('Сохранено: data/story.json');
  } catch (e) { status('Не сохранилось: ' + e.message, true); }
}
function status(t, bad = false) { stMsg = t; stBad = bad; renderBar(); }
function tip(t) { tipEl.textContent = t; tipEl.style.display = t ? 'block' : 'none'; }

// ---------------------------------------------------------------- актёры: кто где стоит после выбранного шага
function recast() {
  if (K) { cutUncast(K); K = null; }
  cutPlace(W.player, heroHome.x, heroHome.z, heroHome.rot); W.player.cutPose = null; W.cineLook = null;
  const C = cut(); base = {};
  if (C) { C.actors ||= {}; C.steps ||= []; K = cutCast(C); }
  for (const k of actorKeys()) { const v = objOf(k); if (v) base[k] = { x: v.pos.x, z: v.pos.z, rot: rotOf(v) }; }
  applyPose();
}
function simulate(upto) {
  const C = cut(), st = {}, segs = [];
  for (const k of actorKeys()) if (base[k]) st[k] = { ...base[k], pose: null, look: null };
  ((C && C.steps) || []).forEach((s, i) => {
    if (i > upto || s.off) return; const a = st[s.who];
    if (s.t === 'move' && a && s.to) { const [tx, tz] = s.to, d = Math.hypot(tx - a.x, tz - a.z); const hd = d > 0.05 ? Math.atan2(tx - a.x, tz - a.z) : a.rot; segs.push({ i, from: [a.x, a.z], to: [tx, tz] }); a.x = tx; a.z = tz; a.rot = s.rot !== '' && s.rot != null ? +s.rot * D2R : hd; }
    else if (s.t === 'turn' && a) { const f = st[s.face]; a.rot = f ? Math.atan2(f.x - a.x, f.z - a.z) : (+s.rot || 0) * D2R; }
    else if (s.t === 'anim' && a && s.kind === 'pose') a.pose = s.name === '-' ? null : s.name;
    else if (s.t === 'look' && a) a.look = s.at || null;
  });
  return { st, segs };
}
function applyPose() {
  const { st } = simulate(sel == null ? -1 : sel);
  for (const [k, a] of Object.entries(st)) { const v = objOf(k); if (!v) continue; cutPlace(v, a.x, a.z, a.rot); if (v === W.player) v.cutPose = a.pose; else v.pose = a.pose; }
  for (const [k, a] of Object.entries(st)) { const v = objOf(k), t = a.look && objOf(a.look); const hp = t ? headOf(t) : null; if (v === W.player) W.cineLook = hp; else if (v) v.lookTarget = hp; }
  drawHelpers();
}

// ---------------------------------------------------------------- подсказки в кадре: камеры кадров, пути, взгляды актёров
const helpers = new THREE.Group();
function lines(pts, col) {
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true, fog: false }));
  l.renderOrder = 999; l.frustumCulled = false; helpers.add(l);
}
function drawHelpers() {
  for (const c of [...helpers.children]) { c.geometry.dispose(); c.material.dispose(); helpers.remove(c); }
  if (!helpers.parent && W.scene) W.scene.add(helpers);
  const C = cut(); helpers.visible = !!C && !frameView && !playing; if (!C) return;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  C.steps.forEach((s, i) => {
    if (s.t !== 'shot' || !s.pos || !s.look || i === sel) return;
    const P = V(...s.pos), f = V(...s.look).sub(P).normalize(), rt = new THREE.Vector3().crossVectors(f, V(0, 1, 0)).normalize(), up = new THREE.Vector3().crossVectors(rt, f);
    const L = 0.55, hh = L * Math.tan(((s.fov || 40) * D2R) / 2), hw = hh * (W.camera.aspect || 1.6), c = P.clone().addScaledVector(f, L);
    const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => c.clone().addScaledVector(rt, a * hw).addScaledVector(up, b * hh));
    const pts = []; for (let k = 0; k < 4; k++) pts.push(P, q[k], q[k], q[(k + 1) % 4]);
    pts.push(c.clone().addScaledVector(up, hh * 1.15).addScaledVector(rt, -hw * 0.3), c.clone().addScaledVector(up, hh * 1.5), c.clone().addScaledVector(up, hh * 1.5), c.clone().addScaledVector(up, hh * 1.15).addScaledVector(rt, hw * 0.3));
    lines(pts, 0x7fb8ff);
  });
  const { segs } = simulate(C.steps.length);
  for (const g of segs) { const a = V(g.from[0], 0.04, g.from[1]), b = V(g.to[0], 0.04, g.to[1]), c = g.i === sel ? 0xffd060 : 0x8affa0; lines([a, b, b.clone().add(V(-0.15, 0, -0.15)), b.clone().add(V(0.15, 0, 0.15)), b.clone().add(V(-0.15, 0, 0.15)), b.clone().add(V(0.15, 0, -0.15))], c); }
  for (const k of actorKeys()) {   // актёр: кружок и стрелка — куда смотрит
    const v = objOf(k); if (!v || (k === 'hero' && !(C.actors.hero))) continue;
    const x = v.pos.x, z = v.pos.z, r = rotOf(v), pts = [];
    for (let a = 0; a < 16; a++) { const a0 = (a / 16) * Math.PI * 2, a1 = ((a + 1) / 16) * Math.PI * 2; pts.push(V(x + Math.sin(a0) * 0.38, 0.03, z + Math.cos(a0) * 0.38), V(x + Math.sin(a1) * 0.38, 0.03, z + Math.cos(a1) * 0.38)); }
    pts.push(V(x, 0.03, z), V(x + Math.sin(r) * 0.75, 0.03, z + Math.cos(r) * 0.75));
    lines(pts, new THREE.Color(colOf(k)).getHex());
  }
}

// ---------------------------------------------------------------- камера редактора
function syncAngles() { const d = W.camera.getWorldDirection(new THREE.Vector3()); yaw = Math.atan2(-d.x, -d.z); pitch = Math.asin(Math.max(-1, Math.min(1, d.y))); }
function applyAngles() { W.camera.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')); }
const typing = () => { const a = document.activeElement; return !!a && ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName); };
let barT = 0;
function tick(dt) {
  if (playing || typing()) return;
  const f = W.camera.getWorldDirection(new THREE.Vector3()), r = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize(), m = new THREE.Vector3();
  if (keys.has('KeyW')) m.add(f); if (keys.has('KeyS')) m.sub(f); if (keys.has('KeyD')) m.add(r); if (keys.has('KeyA')) m.sub(r);
  if (keys.has('KeyE')) m.y += 1; if (keys.has('KeyQ')) m.y -= 1;
  if (m.lengthSq()) { W.camera.position.addScaledVector(m.normalize(), (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 9 : 3) * dt); if ((barT += dt) > 0.25) { barT = 0; renderBar(); } }
}
function camShot() { const c = W.camera, d = c.getWorldDirection(new THREE.Vector3()), p = c.position; return { pos: [r2(p.x), r2(p.y), r2(p.z)], look: [r2(p.x + d.x * 4), r2(p.y + d.y * 4), r2(p.z + d.z * 4)], fov: Math.round(c.fov) }; }
function viewShot(s) { if (!s || !s.pos || !s.look) return; W.camera.position.set(...s.pos); W.camera.lookAt(new THREE.Vector3(...s.look)); if (s.fov) { W.camera.fov = +s.fov; W.camera.updateProjectionMatrix(); } syncAngles(); renderBar(); }
function groundAt(e) {
  const cv = W.renderer.domElement, R = cv.getBoundingClientRect();
  const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(((e.clientX - R.left) / R.width) * 2 - 1, -((e.clientY - R.top) / R.height) * 2 + 1), W.camera);
  const o = ray.ray.origin, d = ray.ray.direction; if (Math.abs(d.y) < 1e-4) return null; const t = -o.y / d.y; if (t <= 0) return null;
  return [r05(o.x + d.x * t), r05(o.z + d.z * t)];
}

function bindInput() {
  const cv = W.renderer.domElement;
  cv.addEventListener('contextmenu', (e) => { if (W.mode === 'edit') e.preventDefault(); });
  cv.addEventListener('mousedown', (e) => {
    if (W.mode !== 'edit') return;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (e.button === 2) { rmb = true; e.preventDefault(); } else if (e.button === 1) { mmb = true; e.preventDefault(); } else if (e.button === 0 && pick) pickClick(e);
  });
  addEventListener('mouseup', (e) => { if (e.button === 2) rmb = false; if (e.button === 1) mmb = false; });
  addEventListener('mousemove', (e) => {
    if (W.mode !== 'edit') return;
    if (rmb) { yaw -= e.movementX * 0.0035; pitch = Math.max(-1.5, Math.min(1.5, pitch - e.movementY * 0.0035)); applyAngles(); }
    else if (mmb) { const f = W.camera.getWorldDirection(new THREE.Vector3()), r = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize(), u = new THREE.Vector3().crossVectors(r, f); W.camera.position.addScaledVector(r, -e.movementX * 0.01).addScaledVector(u, e.movementY * 0.01); }
    else if (pick && pick.kind === 'actor' && pick.phase === 'rot') { const g = groundAt(e); if (g && Math.hypot(g[0] - pick.at[0], g[1] - pick.at[1]) > 0.1) { pick.rot = Math.atan2(g[0] - pick.at[0], g[1] - pick.at[1]); cutPlace(objOf(pick.key), pick.at[0], pick.at[1], pick.rot); } }
  });
  cv.addEventListener('wheel', (e) => { if (W.mode !== 'edit') return; e.preventDefault(); W.camera.position.addScaledVector(W.camera.getWorldDirection(new THREE.Vector3()), -Math.sign(e.deltaY) * (e.shiftKey ? 2 : 0.5)); renderBar(); }, { passive: false });
  // клавиши редактора; до игры они не доходят (там — пауза, инвентарь, книга заданий)
  document.addEventListener('keydown', (e) => {
    if (W.mode !== 'edit') return;
    e.stopPropagation();
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.code === 'KeyS') { e.preventDefault(); save(); return; }
    if (typing()) { if (e.code === 'Escape') document.activeElement.blur(); return; }
    if (mod && e.code === 'KeyZ') { e.preventDefault(); doUndo(); return; }
    if (mod && e.code === 'KeyD') { e.preventDefault(); dupStep(); return; }
    if (mod || e.altKey) return;
    keys.add(e.code);
    if (e.code === 'Escape') { if (pick) { pick = null; tip(''); applyPose(); } else if (frameView) toggleFrame(); }
    else if (e.code === 'KeyH') toggleFrame();
    else if (e.code === 'KeyK') recordShot();
    else if (e.code === 'Delete') delStep();
    else if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
  }, true);
  document.addEventListener('keyup', (e) => { keys.delete(e.code); if (W.mode === 'edit') e.stopPropagation(); }, true);
  addEventListener('blur', () => { keys.clear(); rmb = mmb = false; });
}
function pickClick(e) {
  const g = groundAt(e); if (!g) return;
  const P = pick;
  if (P.kind === 'actor') {
    if (P.phase === 'pos') { P.at = g; P.phase = 'rot'; P.rot = rotOf(objOf(P.key)); cutPlace(objOf(P.key), g[0], g[1], P.rot); tip('Теперь — куда смотрит: клик по полу. Esc — отмена'); return; }
    pick = null; tip(''); edit(() => { cut().actors[P.key] = { ...(cut().actors[P.key] || {}), at: P.at, rot: Math.round(P.rot * R2D) }; }, true); return;
  }
  if (P.kind === 'move') { pick = null; tip(''); edit(() => { cut().steps[P.i].to = g; }); }
}
function startPick(p) { pick = p; tip(p.kind === 'actor' ? `${nm(p.key)}: клик по полу — куда поставить. Esc — отмена` : 'Клик по полу — куда идти. Esc — отмена'); }
function toggleFrame() {
  frameView = !frameView; root.classList.toggle('hide', frameView); document.body.classList.toggle('letterbox', frameView); drawHelpers();
  tip(frameView ? 'Кадр без панелей — H или Esc вернёт панели' : ''); if (frameView) setTimeout(() => { if (frameView) tip(''); }, 1800);
}

// ---------------------------------------------------------------- шаги
function defStep(t) {
  const C = cut(), who = Object.keys(C.actors).find((k) => k !== 'hero') || 'hero';
  switch (t) {
    case 'shot': return { t, ...camShot(), dur: 0 };
    case 'line': return { t, who: 'hero', text: 'Новая реплика', emo: 'neutral', cam: 'keep' };
    case 'dialogue': return { t, id: Object.keys(STORY.dialogues)[0] || '' };
    case 'move': return { t, who, to: null, run: false };
    case 'turn': return { t, who, face: 'hero', dur: 0.5 };
    case 'look': return { t, who, at: 'hero' };
    case 'anim': return { t, who, kind: 'fid', name: 'shrug' };
    case 'wait': return { t, sec: 1 };
    case 'fade': return { t, to: 1, dur: 0.8 };
    case 'card': return { t, text: 'Титр', sub: '', dur: 2.6 };
    case 'sound': return { t, name: 'btn1' };
    case 'music': return { t, name: place === 'boss:architect' ? 'drema' : 'menu' };
    case 'do': return { t, acts: [] };
  }
  return { t };
}
function addStep(t) {
  const C = cut(); if (!C) return;
  const at = sel == null ? C.steps.length : sel + 1;
  edit(() => { C.steps.splice(at, 0, defStep(t)); sel = at; });
  if (t === 'move') startPick({ kind: 'move', i: at });
  if (t === 'shot') tip('Кадр записан с текущей камеры');
}
function delStep() { const C = cut(); if (!C || sel == null) return; edit(() => { C.steps.splice(sel, 1); sel = C.steps.length ? Math.min(sel, C.steps.length - 1) : null; }); }
function dupStep() { const C = cut(); if (!C || sel == null) return; edit(() => { C.steps.splice(sel + 1, 0, JSON.parse(JSON.stringify(C.steps[sel]))); sel++; }); }
function moveStep(d) { const C = cut(); if (!C || sel == null) return; const j = sel + d; if (j < 0 || j >= C.steps.length) return; edit(() => { const t = C.steps[sel]; C.steps[sel] = C.steps[j]; C.steps[j] = t; sel = j; }); }
function select(i) { sel = i; const s = cut() && cut().steps[i]; if (s && s.t === 'shot') viewShot(s); applyPose(); renderAll(); }
function recordShot() {
  const C = cut(); if (!C) return; const s = sel != null && C.steps[sel];
  if (s && s.t === 'shot') { edit(() => Object.assign(s, camShot())); tip('Кадр записан'); setTimeout(() => tip(''), 1200); } else addStep('shot');
}
function errOf(s) {
  const C = cut(), act = (k) => k === 'hero' || (C.actors && C.actors[k] && (k !== 'boss' || W.boss));
  if (s.t === 'shot' && (!s.pos || !s.look)) return 'кадр не записан';
  if (['move', 'turn', 'look', 'anim'].includes(s.t) && !act(s.who)) return 'нет такого актёра';
  if (s.t === 'move' && !s.to) return 'нет точки';
  if (s.t === 'line' && !String(s.text || '').trim()) return 'пустая реплика';
  if (s.t === 'dialogue' && !STORY.dialogues[s.id]) return 'нет такого диалога';
  if (s.t === 'anim' && !s.name) return 'не выбрана анимация';
  return '';
}
function sumOf(s) {
  const lab = (L, k) => (L.find((x) => x[0] === k) || [0, k])[1];
  switch (s.t) {
    case 'shot': return s.pos ? `fov ${s.fov || '—'}${+s.dur ? ` · переход ${s.dur} с` : ' · склейка'}` : 'не записан';
    case 'line': return `${nm(s.who)}: ${String(s.text || '').slice(0, 46)}`;
    case 'dialogue': return s.id || '—';
    case 'move': return `${nm(s.who)} ${s.run ? 'бежит' : 'идёт'}${s.wait === false ? ' · не ждать' : ''}`;
    case 'turn': return `${nm(s.who)} → ${s.face ? nm(s.face) : (s.rot || 0) + '°'}`;
    case 'look': return `${nm(s.who)} → ${s.at ? nm(s.at) : 'никуда'}`;
    case 'anim': return `${nm(s.who)}: ${s.kind === 'gest' ? lab(CUT_GEST, s.name) : s.kind === 'fid' ? lab(CUT_FID, s.name) : (s.name || '—') + (s.kind === 'pose' ? ' (поза)' : '')}`;
    case 'wait': return `${s.sec || 1} с`;
    case 'fade': return `${+s.to ? 'в чёрное' : 'из чёрного'} · ${s.dur || 0.8} с`;
    case 'card': return `«${s.text || ''}»`;
    case 'sound': return s.name || '—';
    case 'music': return s.name || 'тишина';
    case 'do': return (s.acts || []).join(' · ') || '—';
  }
  return '';
}

// ---------------------------------------------------------------- панели
const CSS = `#cutEd{position:fixed;inset:0;pointer-events:none;z-index:80;font:13px/1.35 'Segoe UI',Tahoma,sans-serif;color:#d8d4c8}
#cutEd.hide .pan{display:none}
#cutEd *{box-sizing:border-box}
#cutEd .pan{position:absolute;pointer-events:auto;background:rgba(20,22,25,.94);border:1px solid #2a2d32;overflow:auto}
#ceL{left:0;top:0;bottom:36px;width:280px}
#ceR{right:0;top:0;bottom:36px;width:350px;display:flex;flex-direction:column}
#ceB{left:0;right:0;bottom:0;height:36px;display:flex;gap:6px;align-items:center;padding:0 8px;overflow:hidden}
#cutEd h4{margin:10px 10px 5px;color:#ffc860;font-size:12px;letter-spacing:.06em;display:flex;gap:4px;align-items:center;font-weight:700}
#cutEd h4 span{flex:1}
#cutEd button,#cutEd select,#cutEd input,#cutEd textarea{font:inherit;font-size:12.5px;color:#d8d4c8;background:#1d2024;border:1px solid #2e3237;border-radius:4px;padding:3px 7px;margin:0;line-height:1.3;height:auto;min-height:0;text-transform:none;letter-spacing:0;box-shadow:none;text-shadow:none;image-rendering:auto;outline:none}
#cutEd input:focus,#cutEd textarea:focus,#cutEd select:focus{border-color:#7a5e22}
#cutEd button{cursor:pointer;white-space:nowrap}
#cutEd button:hover{border-color:#4a4e55;background:#262a30}
#cutEd button.pri{background:#3a2e14;border-color:#7a5e22;color:#ffc860}
#cutEd button.bad{color:#ff7a5a}
#cutEd button.mini{padding:1px 6px;font-size:12px}
#cutEd .li{padding:5px 10px;border-top:1px solid #1f2226;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#cutEd .li:hover{background:#1e2125} #cutEd .li.on{background:#2e2716}
#cutEd .li small{color:#8a877e;display:block;overflow:hidden;text-overflow:ellipsis}
#cutEd .li.off{opacity:.45} #cutEd .li.err{box-shadow:inset 3px 0 0 #ff7a5a}
#cutEd .li .n{display:inline-block;width:22px;color:#6a6860;font-size:11px}
#cutEd .sec{padding:2px 10px 10px}
#cutEd label{display:block;margin:8px 0 2px;color:#8a877e;font-size:11.5px}
#cutEd label.ck{display:flex;gap:6px;align-items:center;color:#cfc8b8;font-size:12.5px}
#cutEd input[type=text],#cutEd textarea,#cutEd select{width:100%}
#cutEd input[type=checkbox]{width:auto;padding:0}
#cutEd input[type=range]{padding:0;flex:1}
#cutEd textarea{resize:vertical;min-height:52px}
#cutEd .row{display:flex;gap:5px;align-items:center;flex-wrap:wrap}
#cutEd .note{color:#8a877e;font-size:11.5px;margin:6px 0}
#cutEd .err{color:#ff7a5a;font-size:12px;margin:6px 0}
#cutEd .act{display:grid;grid-template-columns:minmax(0,1fr) 48px 48px 44px 26px 24px;gap:3px;align-items:center;padding:3px 10px}
#cutEd .act input{width:100%;padding:2px 3px;font-size:11.5px}
#cutEd .act b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#cutEd .num{width:72px}
#cutEd .steps{position:relative;flex:0 1 auto;max-height:46%;overflow:auto;border-bottom:1px solid #2a2d32}
#cutEd .insp{flex:1;overflow:auto}
#cutEd .stat{color:#8a877e;font-size:12px;margin-left:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1}
#cutEd .sep{width:1px;height:22px;background:#2a2d32;margin:0 3px}
#ceTip{position:fixed;left:50%;top:12px;transform:translateX(-50%);background:rgba(0,0,0,.75);color:#ffc860;padding:5px 12px;border-radius:4px;font:12.5px 'Segoe UI',sans-serif;z-index:81;pointer-events:none;display:none}`;
function buildUi() {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  root = h('div', { id: 'cutEd' }); elL = h('div', { cls: 'pan', id: 'ceL' }); elR = h('div', { cls: 'pan', id: 'ceR' }); elB = h('div', { cls: 'pan', id: 'ceB' });
  root.append(elL, elR, elB); document.body.appendChild(root);
  tipEl = h('div', { id: 'ceTip' }); document.body.appendChild(tipEl);
  document.title = 'SCAPEGOAT II — редактор катсцен';
}
function renderAll() { renderLeft(); renderRight(); renderBar(); }
function renderBar() {
  if (!elB) return;
  elB.innerHTML = '';
  elB.append(
    h('button', { cls: 'pri', onclick: () => preview(false), title: 'Проиграть катсцену с начала (прогресс не меняется)' }, '▶ С начала'),
    h('button', { onclick: () => preview(true), title: 'Всё до выбранного шага проматывается мгновенно' }, '▶ С шага'),
    h('button', { onclick: toggleFrame, title: 'Кадр во весь экран, с полосами кино' }, 'Кадр (H)'),
    h('span', { cls: 'sep' }),
    h('button', { cls: 'pri', onclick: save }, 'Сохранить'),
    h('button', { onclick: () => { if (!cur) return; if (dirty) status('Сначала сохрани — игра читает story.json с диска', true); else window.open('index.html?cut=' + encodeURIComponent(cur), '_blank'); }, title: 'Новая вкладка: депо, катсцена играет по-настоящему (прогресс меняется)' }, 'Тест в игре ↗'),
    h('button', { onclick: () => window.open('story.html', '_blank') }, 'Сюжет ↗'),
    h('span', { cls: 'stat' }, (dirty ? '● не сохранено · ' : '') + (stMsg ? stMsg + ' · ' : '') + `камера fov ${Math.round(W.camera.fov)} · ПКМ — обзор, WASD/QE — лететь, Shift — быстрее, K — записать кадр`),
  );
  const s = elB.querySelector('.stat'); if (stBad) s.style.color = '#ff7a5a'; else if (dirty) s.style.color = '#ffc860';
}
function renderLeft() {
  const sy = elL.scrollTop; elL.innerHTML = '';
  elL.append(h('h4', {}, h('span', {}, 'КАТСЦЕНЫ'),
    h('button', { cls: 'mini', title: 'Новая катсцена', onclick: newCut }, '＋'),
    h('button', { cls: 'mini', title: 'Копия', onclick: () => { if (!cur) return; const id = prompt('Имя копии (латиницей):', cur + '_copy'); if (!id || !/^\w+$/.test(id) || STORY.cuts[id]) return; edit(() => { STORY.cuts[id] = JSON.parse(JSON.stringify(cut())); STORY.cuts[id].title += ' (копия)'; cur = id; sel = null; }, true); } }, '⎘'),
    h('button', { cls: 'mini', title: 'Переименовать', onclick: () => { if (!cur) return; const id = prompt('Новое имя (латиницей). Ссылки cut:' + cur + ' в сюжете поправь сам — «Проверка» в редакторе сюжета их покажет.', cur); if (!id || id === cur || !/^\w+$/.test(id) || STORY.cuts[id]) return; edit(() => { STORY.cuts[id] = STORY.cuts[cur]; delete STORY.cuts[cur]; cur = id; }); } }, '✎'),
    h('button', { cls: 'mini bad', title: 'Удалить', onclick: () => { if (!cur || !confirm(`Удалить катсцену «${cur}»?`)) return; edit(() => { delete STORY.cuts[cur]; cur = firstHere(); sel = null; }, true); } }, '×')));
  // место: другое — редактор откроется там (несохранённое спросит)
  const ps = h('select', { title: 'Открыть редактор в другом месте' }); for (const [w, n] of cutPlaces()) { const op = h('option', { value: w }, n); if (w === place) op.selected = true; ps.append(op); }
  ps.onchange = () => goPlace(ps.value, null);
  elL.append(h('div', { cls: 'sec', style: 'padding-bottom:4px' }, h('label', {}, 'Место'), ps));
  const ids = Object.keys(STORY.cuts), here = ids.filter((id) => (STORY.cuts[id].where || 'depot') === place), other = ids.filter((id) => !here.includes(id));
  if (!here.length) elL.append(h('div', { cls: 'sec note' }, 'Здесь катсцен пока нет — создай кнопкой ＋. Камера встанет как сейчас, первый шаг — этот кадр.'));
  for (const id of here) { const C = STORY.cuts[id]; elL.append(h('div', { cls: 'li' + (id === cur ? ' on' : ''), onclick: () => { if (id === cur) return; cur = id; sel = null; recast(); renderAll(); } }, h('b', {}, C.title || id), h('small', {}, `${id} · ${ON_NM[C.on || 'cut'] || C.on} · шагов ${(C.steps || []).length}`))); }
  if (other.length) {
    elL.append(h('div', { cls: 'sec note', style: 'margin:6px 0 0;padding-bottom:0' }, 'В других местах (откроется там):'));
    for (const id of other) { const C = STORY.cuts[id]; elL.append(h('div', { cls: 'li off', onclick: () => goPlace(C.where || 'depot', id) }, h('b', {}, '↗ ' + (C.title || id)), h('small', {}, `${id} · ${placeName(C.where)}`))); }
  }
  const C = cut(); if (!C) return;
  const sec = h('div', { cls: 'sec' });
  const ti = h('input', { type: 'text' }); ti.value = C.title || ''; ti.onchange = () => edit(() => { C.title = ti.value; });
  const onL = ONS.filter(([k]) => onFits(k)), onS = h('select'); for (const [k, n] of onL) { const op = h('option', { value: k }, n); if ((C.on || 'cut') === k) op.selected = true; onS.append(op); }
  onS.onchange = () => edit(() => { C.on = onS.value; });
  const ifI = h('input', { type: 'text', placeholder: 'пусто — всегда; например quest:doc=active & !res:doc' }); ifI.value = C.if || ''; ifI.onchange = () => edit(() => { if (ifI.value.trim()) C.if = ifI.value.trim(); else delete C.if; });
  const ck = (key, label, def) => { const c = h('input', { type: 'checkbox' }); c.checked = C[key] == null ? def : !!C[key]; c.onchange = () => edit(() => { C[key] = c.checked; }); return h('label', { cls: 'ck' }, c, label); };
  const zsel = (key) => { const s = h('select'); for (const [z, n] of [['*', '— любая'], ...Object.entries(ZONES).map(([k, Z]) => [k, Z.nm])]) { const op = h('option', { value: z }, n); if ((C[key] || '*') === z) op.selected = true; s.append(op); } s.onchange = () => edit(() => { C[key] = s.value; }); return s; };
  sec.append(h('label', {}, 'Название'), ti, h('label', {}, 'Когда играет'), onS,
    ...((C.on || 'cut') === 'transit' ? [h('label', {}, 'Откуда'), zsel('from'), h('label', {}, 'Куда'), zsel('to')] : []),
    h('label', {}, 'Условие'), ifI,
    (C.on || 'cut') !== 'cut' ? ck('once', 'только один раз', (C.on || 'cut') !== 'transit') : null,
    place !== 'depot' ? ck('clear', 'убрать врагов перед сценой (кроме босса)', (C.on || 'cut') === 'boss_dead') : null,
    h('div', { cls: 'note' }, onNote(C)));
  elL.append(sec);
  // актёры
  const add = h('select', { title: 'Добавить актёра' }); add.append(h('option', { value: '' }, '+ актёр…'));
  if (W.boss && !C.actors.boss) add.append(h('option', { value: 'boss' }, `${nm('boss')} (босс)`));
  for (const [k, ch] of Object.entries(STORY.chars)) { if (C.actors[k] || (k !== 'hero' && !ch.model)) continue; add.append(h('option', { value: k }, `${ch.nm || k}${k === 'hero' ? ' (Санко)' : ''}`)); }
  add.onchange = () => { const k = add.value; if (!k) return; const v = k === 'hero' ? W.player : k === 'boss' ? W.boss : (W.room.residents || []).find((r) => r.id === k); let at, rot = 0;
    if (v) { at = [r05(v.pos.x), r05(v.pos.z)]; rot = Math.round(rotOf(v) * R2D); } else { const R = W.renderer.domElement.getBoundingClientRect(); at = groundAt({ clientX: R.left + R.width / 2, clientY: R.top + R.height * 0.6 }) || [r05(W.player.pos.x + 1.5), r05(W.player.pos.z)]; }
    edit(() => { C.actors[k] = { at, rot }; }, true); if (!v) startPick({ kind: 'actor', key: k, phase: 'pos' }); };
  elL.append(h('h4', {}, h('span', {}, 'АКТЁРЫ'), add));
  elL.append(h('div', { cls: 'act', style: 'color:#6a6860;font-size:11px;padding-top:0;padding-bottom:0' }, h('span', {}, 'кто'), h('span', {}, 'x'), h('span', {}, 'z'), h('span', {}, 'угол'), h('span'), h('span')));
  const keysA = Object.keys(C.actors);
  if (!keysA.length) elL.append(h('div', { cls: 'sec note' }, 'Санко стоит, где стояла. Добавь актёров — жильцы депо играют сами себя, остальные появятся на время сцены.'));
  for (const k of keysA) {
    const A = C.actors[k], num = (i, val, set) => { const e = h('input', { type: 'number', step: i === 2 ? '15' : '0.1' }); e.value = val ?? ''; e.onchange = () => edit(() => set(e.value === '' ? null : +e.value), true); return e; };
    elL.append(h('div', { cls: 'act' }, h('b', { style: `color:${colOf(k)}` }, nm(k)),
      num(0, A.at ? A.at[0] : '', (x) => { if (x == null) delete A.at; else A.at = [x, A.at ? A.at[1] : r05(objOf(k).pos.z)]; }),
      num(1, A.at ? A.at[1] : '', (z) => { if (z == null) delete A.at; else A.at = [A.at ? A.at[0] : r05(objOf(k).pos.x), z]; }),
      num(2, A.rot ?? '', (r) => { if (r == null) delete A.rot; else A.rot = r; }),
      h('button', { cls: 'mini', title: 'Поставить кликом по полу', onclick: () => startPick({ kind: 'actor', key: k, phase: 'pos' }) }, '📍'),
      h('button', { cls: 'mini bad', title: 'Убрать актёра', onclick: () => edit(() => { delete C.actors[k]; }, true) }, '×')));
  }
  requestAnimationFrame(() => { elL.scrollTop = sy; }); elL.scrollTop = sy;
  elL.append(h('div', { cls: 'sec note' }, 'Где стоят актёры — в начале сцены. На поле видно, где они будут после выбранного шага: кружок и стрелка взгляда. Синие рамки — камеры кадров, зелёные линии — пути.'));
}
// когда играет: что подходит месту
const ON_NM = { cut: 'по действию cut:', enter: 'при входе', zone: 'в зоне-триггере', boss_intro: 'перед боем', boss_dead: 'после боя', transit: 'переход между зонами' };
const ONS = [['cut', 'по действию cut:ИМЯ (депо)'], ['enter', 'при входе в место'], ['zone', 'в зоне-триггере (редактор уровней)'], ['boss_intro', 'перед боем — Санко вошла на арену'], ['boss_dead', 'после боя — босс повержен'], ['transit', 'переход между зонами (откуда → куда)']];
const onFits = (k) => (place === 'depot' ? ['cut', 'enter', 'zone'].includes(k) : place.startsWith('boss:') ? ['boss_intro', 'boss_dead', 'zone'].includes(k) : ['enter', 'zone', 'transit'].includes(k));
function onNote(C) {
  const on = C.on || 'cut';
  return {
    cut: `Играет, когда диалог, задание или правило выполнит действие cut:${cur} — как только Санко окажется в депо.`,
    enter: place === 'depot' ? 'Играет, когда Санко приходит в депо и подходит условие.' : 'Играет, когда Санко входит в эту комнату и подходит условие.',
    zone: `Поставь в редакторе уровней «Триггер катсцены» с именем ${cur} — Санко зайдёт в него, и катсцена сыграет.`,
    boss_intro: 'Играет, когда Санко входит на арену, до боя. Координаты — от босса: на любой арене этого босса сцена встанет так же.',
    transit: 'Вместо автоматической сцены перехода: игра загрузит эту комнату и сыграет катсцену, потом — новая зона. «*» — любая зона. Санко идёт шагами «Идти»; титр зоны появится сам.',
    boss_dead: 'Играет через пару секунд после победы, на арене. Условие проверяется в момент победы, до заданий и правил. Босса как актёра уже нет.',
  }[on] || '';
}
// открыть редактор в другом месте (и, если надо, сразу катсцену там)
function goPlace(w, id) {
  if (dirty && !confirm('Есть несохранённое. Сохранить и перейти?')) { renderLeft(); return; }
  const go = () => { location.href = 'index.html?cuted=1' + (id ? '&cut=' + encodeURIComponent(id) : '&where=' + encodeURIComponent(w)); };
  if (dirty) save().then(() => { if (!dirty) go(); }); else go();
}
function newCut() {
  const id = prompt('Имя катсцены (латиницей, без пробелов):', 'cut_' + (Object.keys(STORY.cuts).length + 1)); if (!id || !/^\w+$/.test(id) || STORY.cuts[id]) return;
  const on = place === 'depot' ? 'cut' : place.startsWith('boss:') ? 'boss_intro' : 'enter';
  edit(() => { STORY.cuts[id] = { title: 'Новая катсцена', where: place, on, _w: 1, actors: {}, steps: [{ t: 'shot', ...camShot(), dur: 0 }, { t: 'line', who: 'hero', text: 'Новая реплика', emo: 'neutral', cam: 'keep' }] }; cur = id; sel = 0; }, true);
}
function renderRight() {
  const ps = elR.querySelector('.steps'), sy = ps ? ps.scrollTop : 0, iy = (elR.querySelector('.insp') || {}).scrollTop || 0; elR.innerHTML = '';
  const C = cut(); if (!C) { elR.append(h('div', { cls: 'sec note' }, 'Выбери или создай катсцену слева.')); return; }
  const add = h('select'); add.append(h('option', { value: '' }, '+ шаг…')); for (const [k, i, n] of TYPES) add.append(h('option', { value: k }, `${i} ${n}`));
  add.onchange = () => { if (add.value) addStep(add.value); };
  elR.append(h('h4', {}, h('span', {}, 'ШАГИ'), add));
  const list = h('div', { cls: 'steps' });
  C.steps.forEach((s, i) => {
    const T = TY[s.t] || { i: '?', n: s.t }, er = errOf(s);
    list.append(h('div', { cls: 'li' + (i === sel ? ' on' : '') + (s.off ? ' off' : '') + (er ? ' err' : ''), title: er, onclick: () => select(i) }, h('span', { cls: 'n' }, i + 1), `${T.i} ${T.n}`, h('small', {}, (er ? '⚠ ' + er + ' · ' : '') + sumOf(s))));
  });
  if (!C.steps.length) list.append(h('div', { cls: 'sec note' }, 'Шагов нет. Добавь «+ шаг…» или нажми K — кадр с текущей камеры.'));
  elR.append(list); list.scrollTop = sy;
  const ins = h('div', { cls: 'insp sec' }); elR.append(ins);
  const s = sel != null && C.steps[sel]; if (!s) { ins.append(h('div', { cls: 'note' }, 'Выбери шаг. Шаги идут по порядку; реплика ждёт клика игрока, ходьба — пока актёр не дойдёт (если не снять «ждать»).')); return; }
  inspect(ins, s, C); ins.scrollTop = iy;
  const on = list.querySelector('.li.on'); if (on && (on.offsetTop < list.scrollTop || on.offsetTop > list.scrollTop + list.clientHeight - 30)) list.scrollTop = on.offsetTop - 40;
}

// ---------------------------------------------------------------- свойства шага
function fld(obj, key, o = {}) {
  const val = obj[key]; let el;
  const commit = (v) => edit(() => { if ((v === '' || v == null) && o.omit) delete obj[key]; else obj[key] = v; }, !!o.re);
  if (o.list) { el = h('select'); for (const [v, t] of o.list) { const op = h('option', { value: v }, t); if (String(val ?? '') === String(v)) op.selected = true; el.append(op); } el.onchange = () => commit(o.num ? +el.value : el.value); }
  else if (o.area) { el = h('textarea', { rows: o.rows || 3 }); el.value = val ?? ''; el.onchange = () => commit(el.value); }
  else if (o.bool) { const c = h('input', { type: 'checkbox' }); c.checked = o.def != null && val == null ? o.def : !!val; c.onchange = () => commit(c.checked); return h('label', { cls: 'ck' }, c, o.bool); }
  else if (o.num) { el = h('input', { type: 'number', step: o.step || '0.1', cls: 'num' }); el.value = val ?? ''; el.onchange = () => commit(el.value === '' ? (o.omit ? '' : 0) : +el.value); }
  else { el = h('input', { type: 'text', placeholder: o.ph || '' }); el.value = val ?? ''; if (o.datalist) el.setAttribute('list', o.datalist); el.onchange = () => commit(el.value); }
  return el;
}
const L = (t) => h('label', {}, t);
const actorList = (withHero = true, extra = []) => [...extra, ...(withHero ? [['hero', nm('hero')]] : []), ...Object.keys(cut().actors).filter((k) => k !== 'hero').map((k) => [k, nm(k)])];
function clipsOf(k) { const v = objOf(k); return v ? Object.keys(v.rig.actions).sort() : []; }
function inspect(r, s, C) {
  const T = TY[s.t] || { i: '?', n: s.t };
  r.append(h('h4', { style: 'margin:4px 0 2px' }, h('span', {}, `${T.i} ${T.n} · шаг ${sel + 1}`)));
  const er = errOf(s); if (er) r.append(h('div', { cls: 'err' }, '⚠ ' + er));
  switch (s.t) {
    case 'shot': {
      r.append(h('div', { cls: 'row', style: 'margin-top:4px' }, h('button', { cls: 'pri', onclick: recordShot }, 'Записать кадр с камеры (K)'), h('button', { onclick: () => viewShot(s) }, 'Встать в кадр')));
      const rg = h('input', { type: 'range', min: '15', max: '90', step: '1' }); rg.value = s.fov || Math.round(W.camera.fov); const rv = h('span', { style: 'width:34px;text-align:right' }, rg.value);
      rg.oninput = () => { rv.textContent = rg.value; W.camera.fov = +rg.value; W.camera.updateProjectionMatrix(); };
      rg.onchange = () => edit(() => { s.fov = +rg.value; });
      r.append(L('Угол обзора (fov): меньше — крупнее, «телевик»'), h('div', { cls: 'row' }, rg, rv),
        L('Переход от прошлого кадра, с (0 — склейка)'), fld(s, 'dur', { num: true }), fld(s, 'wait', { bool: 'дождаться конца перехода, потом следующий шаг' }),
        h('div', { cls: 'note' }, s.pos ? `камера ${s.pos.join(', ')} → взгляд ${s.look.join(', ')}` : 'Встань камерой как нужно и нажми «Записать кадр».'),
        h('div', { cls: 'note' }, 'Выбранный кадр — то, что видит камера редактора. Синие рамки на поле — остальные кадры.'));
      break;
    }
    case 'line': {
      const voices = [['hero', nm('hero')], ...(W.boss ? [['boss', nm('boss') + ' (босс)']] : []), ...Object.keys(C.actors).filter((k) => k !== 'boss').filter((k) => k !== 'hero').map((k) => [k, nm(k)]), ...Object.keys(STORY.chars).filter((k) => k !== 'hero' && !C.actors[k]).map((k) => [k, nm(k) + ' (голос)'])];
      r.append(L('Кто говорит'), fld(s, 'who', { list: voices }), L('Эмоция'), fld(s, 'emo', { list: EMO }), L('Текст'), fld(s, 'text', { area: true }),
        L('Автопереход, с (0 для ручного)'), fld(s, 'autoSec', { num: true }), L('Камера'), fld(s, 'cam', { list: [['keep', 'кадр не менять'], ['dx', 'через плечо, как в разговоре (Deus Ex)']] }));
      if (s.cam === 'dx' && s.who === 'hero') r.append(L('С кем говорит'), fld(s, 'to', { list: actorList(false, [['', '—']]) }));
      r.append(h('div', { cls: 'note' }, 'Игрок листает реплику кликом или E. «Через плечо» — Санко и собеседница по разные стороны кадра; один из двух — всегда Санко. Подстановки: {money} {debt} {fails} {bosses}.'));
      break;
    }
    case 'dialogue': {
      r.append(L('Диалог из редактора сюжета'), fld(s, 'id', { list: Object.entries(STORY.dialogues).map(([k, D]) => [k, `${D.title || k} (${k})`]) }),
        h('div', { cls: 'note' }, 'Играется деревом — с вариантами ответа и действиями. Камера — через плечо (собеседница — из диалога; если она среди актёров, разговор с ней).'));
      break;
    }
    case 'move': {
      r.append(L('Кто'), fld(s, 'who', { list: actorList() }),
        h('div', { cls: 'row', style: 'margin-top:8px' }, h('button', { cls: 'pri', onclick: () => startPick({ kind: 'move', i: sel }) }, '📍 Указать точку на полу'), h('span', { cls: 'note' }, s.to ? `→ ${s.to[0]}, ${s.to[1]}` : 'точка не задана')),
        fld(s, 'run', { bool: 'бегом' }), L('Повернуться в конце, градусы (пусто — по ходу)'), fld(s, 'rot', { num: true, step: '15', omit: true }),
        fld(s, 'wait', { bool: 'ждать, пока дойдёт', def: true }),
        h('div', { cls: 'note' }, 'Идёт по прямой — проверь, что путь свободен. Без «ждать» следующие шаги идут сразу, пока актёр шагает.'));
      break;
    }
    case 'turn': {
      r.append(L('Кто'), fld(s, 'who', { list: actorList() }), L('К кому'), fld(s, 'face', { list: actorList(true, [['', '— на угол']]) }));
      if (!s.face) r.append(L('Угол, градусы'), fld(s, 'rot', { num: true, step: '15' }));
      r.append(L('За сколько секунд'), fld(s, 'dur', { num: true }));
      break;
    }
    case 'look': {
      r.append(L('Кто'), fld(s, 'who', { list: actorList() }), L('На кого смотрит'), fld(s, 'at', { list: actorList(true, [['', '— перестать']]) }),
        h('div', { cls: 'note' }, 'Голова следит за головой цели, пока не сменят.'));
      break;
    }
    case 'anim': {
      r.append(L('Кто'), fld(s, 'who', { list: actorList() }), L('Что'), fld(s, 'kind', { list: KINDS }));
      const names = s.kind === 'gest' ? CUT_GEST : s.kind === 'fid' ? CUT_FID : s.kind === 'pose' ? [['-', '— обычная'], ...clipsOf(s.who).map((c) => [c, c])] : clipsOf(s.who).map((c) => [c, c]);
      r.append(L(s.kind === 'clip' || s.kind === 'pose' ? 'Клип модели' : 'Движение'), fld(s, 'name', { list: [['', '—'], ...names] }));
      if (s.kind !== 'pose') r.append(fld(s, 'wait', { bool: 'дождаться конца' }));
      r.append(h('div', { cls: 'note' }, 'Привычки и жесты — живые позы поверх клипа (как у жильцов в депо), подходят любой модели. Клипы — свои у каждой модели. Поза держится, пока её не сменят на «обычную».'));
      break;
    }
    case 'wait': r.append(L('Секунд'), fld(s, 'sec', { num: true })); break;
    case 'fade': r.append(L('Куда'), fld(s, 'to', { list: [[1, 'в чёрное'], [0, 'из чёрного']], num: true }), L('За сколько секунд'), fld(s, 'dur', { num: true })); break;
    case 'card': r.append(L('Текст'), fld(s, 'text'), L('Подпись'), fld(s, 'sub'), L('Сколько секунд'), fld(s, 'dur', { num: true }), h('div', { cls: 'note' }, 'Титр крупно по центру, как «2050 год» во вступлении. Обычно — на чёрном.')); break;
    case 'sound': {
      let dl = document.getElementById('ceSfx'); if (!dl) { dl = h('datalist', { id: 'ceSfx' }); document.body.appendChild(dl); } dl.innerHTML = ''; for (const k of Object.keys(audio.buffers || {}).sort()) dl.append(h('option', { value: k }));
      r.append(L('Звук'), h('div', { cls: 'row' }, fld(s, 'name', { datalist: 'ceSfx' }), h('button', { cls: 'mini', onclick: () => { try { audio.resume && audio.resume(); audio.play(s.name, { vol: 0.8 }); } catch (e) { } } }, '▶')));
      break;
    }
    case 'music': {
      r.append(L('Музыка'), fld(s, 'name', { list: [['', '— тишина'], ...Object.keys(PLAYLIST).map((k) => [k, k === 'boss' ? 'босс' : k === 'menu' ? 'Убежище (меню)' : k])] }),
        h('div', { cls: 'note' }, 'Меняет музыку с этого места; после сцены она так и остаётся. Вернуть — ещё один шаг «Музыка».'));
      break;
    }
    case 'do': {
      const a = h('textarea', { rows: 4, placeholder: 'по одному на строку: money:+800, item:wires, quest:start:doc…' }); a.value = (s.acts || []).join('\n');
      a.onchange = () => edit(() => { s.acts = a.value.split('\n').map((x) => x.trim()).filter(Boolean); });
      r.append(L('Действия'), a, h('div', { cls: 'note' }, 'Те же, что в редакторе сюжета (Справка). При просмотре из редактора прогресс не меняется.'));
      break;
    }
  }
  r.append(h('div', { style: 'margin-top:10px' }, fld(s, 'off', { bool: 'шаг выключен (пропускается)' })),
    h('div', { cls: 'row', style: 'margin-top:8px' },
      h('button', { cls: 'mini', onclick: () => moveStep(-1), title: 'Выше' }, '↑'), h('button', { cls: 'mini', onclick: () => moveStep(1), title: 'Ниже' }, '↓'),
      h('button', { cls: 'mini', onclick: dupStep, title: 'Копия (Ctrl+D)' }, '⎘ копия'), h('button', { cls: 'mini bad', onclick: delStep, title: 'Удалить (Delete)' }, '× удалить')));
}

// ---------------------------------------------------------------- просмотр: тот же проигрыватель, что в игре; прогресс не меняется
async function preview(fromSel) {
  const C = cut(); if (!C || playing) return;
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  playing = true; pick = null; tip(''); if (frameView) toggleFrame();
  const cs = { p: W.camera.position.clone(), q: W.camera.quaternion.clone(), fov: W.camera.fov };
  root.classList.add('hide'); drawHelpers();
  if (K) { cutUncast(K); K = null; } cutPlace(W.player, heroHome.x, heroHome.z, heroHome.rot); W.player.cutPose = null; W.cineLook = null;
  const from = fromSel && sel != null ? C.steps.slice(0, sel).filter((s) => !s.off).length : 0;
  try { audio.resume && audio.resume(); await playCut(cur, { data: JSON.parse(JSON.stringify(C)), world: true, preview: true, editor: true, from }); } catch (e) { console.error(e); status('Ошибка при просмотре: ' + e.message, true); }
  W.mode = 'edit'; playing = false; root.classList.remove('hide');
  W.camera.position.copy(cs.p); W.camera.quaternion.copy(cs.q); W.camera.fov = cs.fov; W.camera.updateProjectionMatrix(); syncAngles();
  recast(); renderAll();
}
