// Отладочный стенд (в игру не подключается). В консоли:
//   const T = await import('/src/devtest.js'); T.simBoss('leshy', 40); T.allRooms(); T.view('metro','normal')
import * as THREE from 'three';
import { W } from './state.js';
import * as G from './game.js';
import { ZONES, ZONE_IDS } from './zones.js';

export const errs = [];
let hooked = false;
function hookErrors() {
  if (hooked) return; hooked = true;
  const oe = console.error;
  console.error = (...a) => { errs.push(a.map((x) => (x && x.stack ? x.stack.split('\n').slice(0, 3).join(' | ') : String(x))).join(' ').slice(0, 400)); oe(...a); };
  addEventListener('error', (e) => errs.push(e.message + ' ' + (e.filename || '') + ':' + e.lineno));
}
function hideUi() { document.querySelectorAll('.scr').forEach((s) => s.classList.remove('on')); document.getElementById('hud').classList.add('on'); document.getElementById('load').style.display = 'none'; }
export function room(zid, type, o = {}) {
  hookErrors();
  const zone = ZONES[zid]; const keep = zone.boss; if (o.boss && o.boss !== 'architect') zone.boss = o.boss;
  G.newRun([zid, ...ZONE_IDS.filter((z) => z !== zid).slice(0, 4)]);
  const cells = [...W.floor.cells.values()];
  const c = cells.find((x) => x.type === type) || cells[0];
  if (o.boss === 'architect') c.final = true;
  if (o.cleared !== undefined) c.cleared = o.cleared;
  G.loadRoom(c, o.from ?? 2);
  zone.boss = keep;
  W.mode = 'play'; hideUi();
  if (o.god) { W.player.stats.maxHp = W.player.stats.hp = 99999; }
  return c;
}
export function step(sec, fn) { const N = Math.round(sec * 60); for (let i = 0; i < N; i++) { G.update(1 / 60); fn && fn(i); } }
export function simBoss(id, secs = 40, zid = id === 'foursome' ? 'mall' : 'office') {
  room(zid, 'boss', { boss: id, god: true });
  const b = W.boss; const e0 = errs.length;
  const moves = {}; let dmg = 0; const byKind = {}; const P = W.player; const orig = P.damage.bind(P);
  P.damage = (d, o = {}) => { P.invuln = 0; const h = P.stats.hp; orig(d, o); const k = o.kind || (o.melee ? 'melee' : 'proj'); byKind[k] = (byKind[k] || 0) + (h - P.stats.hp); dmg += h - P.stats.hp; };
  const phases = new Set([1]); let last = null, maxProj = 0, maxEn = 0;
  const N = secs * 60;
  step(secs, (i) => {
    if (b.lastMove !== last) { last = b.lastMove; if (last) moves[last] = (moves[last] || 0) + 1; }
    phases.add(b.phase); maxProj = Math.max(maxProj, W.projectiles.length); maxEn = Math.max(maxEn, W.enemies.filter((e) => !e.dead && !e.isBoss).length);
    if (i > N * 0.2 && i % 30 === 0 && !b.dead) { const t = b.quartet ? b.quartet.find((m) => !m.dead) : b; if (t) t.damage((b.maxHp || 1000) * 0.012, { point: t.chestPos(), dir: new THREE.Vector3(0, 0, -1) }); }
  });
  return { id, dead: !!b.dead, hp: Math.round(b.hp) + '/' + Math.round(b.maxHp), phases: [...phases].join(''), moves, dps: +(dmg / secs).toFixed(1), byKind: Object.fromEntries(Object.entries(byKind).map(([k, v]) => [k, Math.round(v)])), maxProj, maxMinions: maxEn, dist: +b.pos.distanceTo(P.pos).toFixed(1), errs: errs.slice(e0, e0 + 3) };
}
export function allRooms(reps = 1) {
  hookErrors(); const bad = new Map(); let n = 0;
  for (let r = 0; r < reps; r++) for (const zid of ZONE_IDS) {
    G.newRun([zid, ...ZONE_IDS.filter((z) => z !== zid).slice(0, 4)]); W.mode = 'play';
    for (const c of W.floor.cells.values()) {
      try { G.loadRoom(c, null); step(0.3); n++; } catch (e) { const k = e.message + ' @ ' + (e.stack || '').split('\n')[1]; bad.set(k, (bad.get(k) || []).concat(zid + ':' + c.type)); }
    }
  }
  return { rooms: n, errors: [...bad.entries()].map(([k, v]) => k + ' <= ' + v.slice(0, 5).join(',')) };
}
// снимок: обзорная камера (над комнатой) или камера на цель
export function view(zid, type, o = {}) {
  const c = room(zid, type, { cleared: o.cleared ?? true, god: true, boss: o.boss });
  const R = W.room;
  W.debugCam = o.cam || { pos: new THREE.Vector3(R.hw * 0.6, Math.min(R.indoor ? R.H - 0.25 : 10, 10), R.hd * 0.95), target: new THREE.Vector3(-R.hw * 0.1, 0, -R.hd * 0.2) };
  step(o.warm ?? 0.5);
  G.render();
  return c.type + ' ' + c.w + 'x' + c.d;
}
export function shot() { G.render(); }
// снимок через canvas: в скрытой панели обычный скриншот показывает старый кадр
export async function snap(cam) {
  if (cam) W.debugCam = cam;
  step(1 / 60); G.render();
  const url = document.getElementById('gl').toDataURL('image/jpeg', 0.85);
  let img = document.getElementById('dbgimg');
  if (!img) { img = document.createElement('img'); img.id = 'dbgimg'; img.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:99;image-rendering:pixelated;pointer-events:none'; document.body.appendChild(img); }
  img.src = url; await new Promise((r) => setTimeout(r, 150));
  return url.length;
}
export function unsnap() { const i = document.getElementById('dbgimg'); if (i) i.remove(); W.debugCam = null; }
export function around(target, dist = 6, h = 3, ang = 0.6) { return { pos: target.clone().add(new THREE.Vector3(Math.sin(ang) * dist, h, Math.cos(ang) * dist)), target: target.clone().add(new THREE.Vector3(0, 1.4, 0)) }; }
export { G, W, THREE };

// ---------------------------------------------------------------- аудит планировок (см. .claude/skills/room-design)
import { auditRoom } from './audit.js';
import { ZONES as _Z } from './zones.js';
function* roomsOf(zid, n) {
  G.newRun([zid, ...ZONE_IDS.filter((z) => z !== zid).slice(0, 4)]); G.setMode('play');
  let got = 0;
  for (let k = 0; k < 40 && got < n; k++) {
    W.run.zoneIdx = 1; G.startZone(1);
    for (const c of W.floor.cells.values()) { if (got >= n) break; G.loadRoom(c, null); got++; yield c; }
  }
}
export async function audit(zid, n = 24, o = {}) {
  hookErrors(); const rows = [];
  for (const c of roomsOf(zid, n)) {
    if (o.only && !o.only.includes(c.lay)) continue;
    const R = auditRoom(W.lastB);
    rows.push({ lay: c.lay, type: c.type, size: `${c.w}x${c.d}`, err: R.errors, overlap: R.overlap.length, wall: R.wall.length, oob: R.oob.length, blocked: R.blocked.join('') || '', rot: R.rot.length, zfight: R.zfight, dens: R.density, ex: [...R.overlap.slice(0, 2), ...R.wall.slice(0, 2)].join(' ') });
  }
  const tot = rows.reduce((s, r) => ({ err: s.err + r.err, overlap: s.overlap + r.overlap, wall: s.wall + r.wall, blocked: s.blocked + (r.blocked ? 1 : 0), rot: s.rot + r.rot, zfight: s.zfight + r.zfight }), { err: 0, overlap: 0, wall: 0, blocked: 0, rot: 0, zfight: 0 });
  console.table(rows);
  return { tot, rows };
}
// лист обзора: n комнат зоны сверху в перспективе, сохраняется в tools/review/<zone>.png
export async function sheet(zid, n = 12, o = {}) {
  const cols = o.cols || 4, tw = o.tw || 480, th = o.th || 300;
  const cv = document.createElement('canvas'); cv.width = cols * tw; cv.height = Math.ceil(n / cols) * th;
  const g = cv.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, cv.width, cv.height);
  let i = 0;
  for (const c of roomsOf(zid, n)) {
    const R = auditRoom(W.lastB), Bm = W.lastB;
    const span = Math.max(Bm.w, Bm.d);
    W.debugCam = { pos: new THREE.Vector3(span * 0.08, span * 0.85, Bm.hd + span * 0.42), target: new THREE.Vector3(0, 0, -Bm.hd * 0.08) };
    step(1 / 30);
    W.scene.fog.near = 60; W.scene.fog.far = 220;
    G.render();
    g.drawImage(document.getElementById('gl'), (i % cols) * tw, Math.floor(i / cols) * th, tw, th);
    g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect((i % cols) * tw, Math.floor(i / cols) * th, tw, 22);
    g.fillStyle = R.errors ? '#ff8a6a' : '#8affa0'; g.font = '13px monospace';
    g.fillText(`${c.lay} · ${c.type} · ${c.w}×${c.d} · ошибок ${R.errors} (пересеч ${R.overlap.length}, стены ${R.wall.length}, проход ${R.blocked.join('') || '—'})`, (i % cols) * tw + 6, Math.floor(i / cols) * th + 15);
    i++;
  }
  W.debugCam = null;
  const url = cv.toDataURL('image/png');
  try { await fetch(`/dev/save?name=${o.name || zid}.png`, { method: 'POST', body: url }); } catch (e) { }
  let img = document.getElementById('dbgimg'); if (!img) { img = document.createElement('img'); img.id = 'dbgimg'; img.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;object-fit:contain;background:#000;z-index:99;pointer-events:none'; document.body.appendChild(img); }
  img.src = url; await new Promise((r) => setTimeout(r, 200));
  return i;
}
// кадр в файл tools/review/<name>.png — когда панель браузера скрыта и скриншот не снять
export async function save(name, cam) {
  if (cam) W.debugCam = cam;
  step(1 / 60); G.render();
  const url = document.getElementById('gl').toDataURL('image/png');
  try { await fetch(`/dev/save?name=${name}.png`, { method: 'POST', body: url }); } catch (e) { }
  return url.length;
}
// склеить сохранённые кадры tools/review/<name>.png в один лист <out>.png
export async function joinShots(names, out, h = 420) {
  const ims = await Promise.all(names.map((n) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = `/tools/review/${n}.png?${Date.now()}`; })));
  const ok = ims.map((im, k) => [im, names[k]]).filter((x) => x[0]);
  const ws = ok.map(([i]) => Math.round(i.width * h / i.height));
  const c = document.createElement('canvas'); c.width = ws.reduce((a, b) => a + b, 0) || 1; c.height = h; const g = c.getContext('2d');
  let x = 0; ok.forEach(([im, nm], k) => { g.drawImage(im, x, 0, ws[k], h); g.fillStyle = '#000a'; g.fillRect(x, 0, 220, 24); g.fillStyle = '#fff'; g.font = '16px monospace'; g.fillText(nm, x + 6, 17); x += ws[k]; });
  await fetch(`/dev/save?name=${out}.png`, { method: 'POST', body: c.toDataURL('image/png') });
  return c.width;
}
