// Хабар в рейде: контейнеры в комнатах, останки андроидов, ящики наград, окно обыска (Tab — инвентарь).
// На полу ничего не валяется: всё, что раньше выпадало ромбиками, лежит в контейнерах.
import * as THREE from 'three';
import { PIX } from './pixui.js';
import { W } from './state.js';
import { input } from './input.js';
import { audio } from './audio.js';
import { hud } from './hud.js';
import { GUNS, newGun } from './weapons.js';
import { buildProp } from './props.js';
import { makeRng } from './util.js';
import { Inv } from './invui.js';
import { CONTAINERS, rollLoot, grid, autoPlace, newUid, ITEMS, isGun, isImp, itemName, itemPrice, gridValue, dims, implantLine, IMPL_TIER } from './loot.js';
import { gunToItem, loadRaid, saveRaid } from './raid.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const item = (id) => ({ uid: newUid(), id, x: 0, y: 0, r: 0 });
// вероятность, что предмет мебели вообще можно обыскать
const CHANCE = { wardrobe: .9, dresser: .9, safe: 1, filing: .85, locker: .85, server: .7, console: .6, fridge: .8, fridge_small: .7, mil_crate: .8, ammo_box: .7, crate: .45, crate_small: .35, dumpster: .6, trash_bag: .3, kcab: .5, side_table: .6, nightstand: .6, bookcase: .4, checkout: .8, kiosk: .8, generator: .5, shelf_metal: .5, gondola: .4, box: .3, cart_wood: .6, tent: .8, car: .55, car_burnt: .3, truck: .8, container: .5, fish_crate: .3 };

// ---------------------------------------------------------------- контейнеры комнаты
// Ценный хабар — только в редких тайниках: не больше одного на комнату, в среднем раз в 3–4 комнаты.
// Тайник помечен отблеском, чтобы не обшаривать каждый шкаф и не терять темп.
const CHEST_W = { safe: 5, mil_crate: 4, locker: 3, wardrobe: 3, crate: 2, dresser: 2, filing: 2, server: 2, car: 2, truck: 3, container: 3, fridge: 1.5, tent: 2, cart_wood: 1.5, checkout: 1.5, kiosk: 1.5, ammo_box: 1, shelf_metal: 1 };
const ROOM_CHANCE = { treasure: 1, secret: 1, vault: 1, mystery: .5, champion: .6, arena: .45, quiet: .4 };
export function setupContainers(room) {
  const c = room.cell, st = c.state;
  st.pl ||= {}; st.extra ||= [];
  room.loot = [];
  const rng = makeRng((c.seed >>> 0) + 991);
  const T = c.type;
  const chance = T === 'boss' || T === 'shop' || T === 'wshop' || T === 'start' ? 0 : ROOM_CHANCE[T] ?? 0.24;
  // тайники, отмеченные в редакторе: свой шанс у каждого, случайный тайник тогда не нужен
  const marked = room.props.map((pr, idx) => [pr, idx]).filter(([pr]) => pr.chest && CONTAINERS[pr.id]);
  for (const [pr, idx] of marked) {
    if (rng() >= pr.chest) continue;
    const L = { kind: pr.id, nm: CONTAINERS[pr.id].nm, prop: pr, key: 'p' + idx, rich: true, get pos() { const o = pr.obj; return o ? new THREE.Vector3(o.position.x, 0, o.position.z) : new THREE.Vector3(pr.x, 0, pr.z); } };
    if (st.pl[L.key]) { L.G = st.pl[L.key]; L.searched = true; }
    L.glint = makeGlint(); L.glint.position.set(pr.x, (pr.def.h || 1) * (pr.s || 1) + 0.35, pr.z); room.group.add(L.glint);
    room.loot.push(L);
  }
  if (!marked.length && rng() < chance) {
    const cand = []; room.props.forEach((pr, idx) => { if (CHEST_W[pr.id]) cand.push([pr, idx, CHEST_W[pr.id]]); });
    if (cand.length) {
      let t = 0; for (const x of cand) t += x[2]; let q = rng() * t; let pick = cand[0];
      for (const x of cand) { q -= x[2]; if (q <= 0) { pick = x; break; } }
      const [pr, idx] = pick, kind = pr.id;
      const L = { kind, nm: CONTAINERS[kind].nm, prop: pr, key: 'p' + idx, rich: true, get pos() { const o = pr.obj; return o ? new THREE.Vector3(o.position.x, 0, o.position.z) : new THREE.Vector3(pr.x, 0, pr.z); } };
      if (st.pl[L.key]) { L.G = st.pl[L.key]; L.searched = true; }
      L.glint = makeGlint(); L.glint.position.set(pr.x, (pr.def.h || 1) * (pr.s || 1) + 0.35, pr.z); room.group.add(L.glint);
      room.loot.push(L);
    }
  }
  // останки элит, тайники боссов — из прошлых посещений
  for (const e of st.extra) addExtraMesh(room, e);
}
// отблеск над тайником: крестик-звёздочка, мигает, пока внутри что-то есть
let glintTex = null;
function makeGlint() {
  if (!glintTex) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 32; const g = cv.getContext('2d');
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,240,190,1)'); gr.addColorStop(.25, 'rgba(255,200,90,.6)'); gr.addColorStop(1, 'rgba(255,160,40,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32); g.fillStyle = 'rgba(255,250,220,.95)'; g.fillRect(15, 2, 2, 28); g.fillRect(2, 15, 28, 2);
    glintTex = new THREE.CanvasTexture(cv); glintTex.magFilter = THREE.NearestFilter;
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(0.45); return s;
}
function lootRng() { return Math.random; }
export function ensureGrid(L) {
  if (L.G) return L.G;
  const st = W.room.cell.state;
  L.G = rollLoot(L.kind, W.zoneId, W.run.zoneIdx, lootRng(), L.rich);
  if (L.key) st.pl[L.key] = L.G;
  return L.G;
}
// останки андроида / ящик / тайник: меш + запись в состоянии комнаты
function addExtraMesh(room, e) {
  const g = new THREE.Group(); g.position.set(e.x, 0, e.z); g.rotation.y = e.rot || 0;
  if (e.kind === 'body') {
    const M = (c, emi) => (emi ? new THREE.MeshBasicMaterial({ color: c }) : new THREE.MeshLambertMaterial({ color: c }));
    const r = makeRng(Math.floor(e.x * 100 + e.z * 7) >>> 0);
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(.12 + r() * .25, .05 + r() * .08, .08 + r() * .2), M([0x3a3e46, 0x5a5e66, 0xc8c8c0, 0x2a2a2e][i % 4])); m.position.set((r() - .5) * .9, .04, (r() - .5) * .9); m.rotation.set(r() * .4, r() * 6, r() * .4); g.add(m); }
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.035, 6, 4), M(0xff3020, true)); eye.position.set(.1, .06, 0); g.add(eye); e._eye = eye;
  } else {
    const o = buildProp(e.kind === 'boss' ? 'mil_crate' : e.prop || 'mil_crate');
    if (o) { if (e.kind === 'boss') o.scale.setScalar(1.25); g.add(o); }
    if (e.kind === 'boss' || e.kind === 'reward') {
      const glow = new THREE.Mesh(new THREE.RingGeometry(.55, .75, 20), new THREE.MeshBasicMaterial({ color: e.kind === 'boss' ? 0xffb347 : 0x8adfff, transparent: true, opacity: .45, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.rotation.x = -Math.PI / 2; glow.position.y = .03; g.add(glow); e._glow = glow;
    }
  }
  room.group.add(g); e._mesh = g;
  const L = { kind: e.kind === 'reward' ? 'mil_crate' : e.kind, nm: e.nm, G: e.G, extra: e, pos: new THREE.Vector3(e.x, 0, e.z) };
  room.loot.push(L);
  return L;
}
function addExtra(e) {
  const room = W.room; if (!room) return null;
  room.cell.state.extra ||= [];
  room.cell.state.extra.push(e);
  return addExtraMesh(room, e);
}
// убитый андроид оставляет детали + то, что раньше выпадало на пол
export function addBody(enemy, extras = []) {
  const p = enemy.pos;
  const G = rollLoot('body', W.zoneId, W.run.zoneIdx, Math.random, true);
  for (const id of extras) { const it = item(id); it.hid = true; autoPlace(G, it); }
  return addExtra({ kind: 'body', nm: `Останки: ${enemy.def?.nm || 'андроид'}`, x: p.x, z: p.z, rot: Math.random() * 6, G });
}
// награда за зачистку / за босса — ящик посреди комнаты
export function rewardCrate(pos, kind, extras = [], nm) {
  const G = kind === 'boss' ? rollLoot('boss', W.zoneId, W.run.zoneIdx, Math.random, true) : rollLoot('safe', W.zoneId, W.run.zoneIdx, Math.random, true);
  if (kind !== 'boss') { G.w = 5; G.h = 4; }
  for (const it of extras) { it.hid = true; if (!autoPlace(G, it)) { G.h += 2; autoPlace(G, it); } }
  return addExtra({ kind, nm: nm || (kind === 'boss' ? 'Тайник босса' : 'Ящик с припасами'), x: pos.x, z: pos.z, rot: 0, G });
}
// реквизит с «лутом» разбили — содержимое остаётся кучкой обломков
export function propLoot(pos, kindHint) {
  const id = kindHint === 'food' ? (Math.random() < .5 ? 'tushonka' : 'water') : kindHint === 'ammo' ? 'ammo' : kindHint === 'coins' ? 'cash' : null;
  const G = grid(3, 2);
  if (id) autoPlace(G, item(id)); else { const R = rollLoot('crate_small', W.zoneId, W.run.zoneIdx); for (const it of R.items) autoPlace(G, it); }
  if (!G.items.length) return;
  for (const it of G.items) it.hid = true;
  addExtra({ kind: 'body', nm: 'Обломки', x: pos.x, z: pos.z, rot: Math.random() * 6, G });
}
// монеты больше не катаются по полу — сразу в кошелёк
export function creditCoins(n, pos) {
  const S = W.player.stats; n = Math.round(n * (S.coinMult || 1)); if (n <= 0) return;
  W.run.coins += n; hud.update();
  if (pos && hud.coinNum) hud.coinNum(pos, n);
  audio.play('take', { vol: 0.25, rate: 1.6, pos });
}
// перевод старых выпадений в предметы: hp → бинт, ammo → патроны, bomb → граната, repair → аптечка
export function dropToItems(kind = 'any') {
  const r = Math.random(), S = W.player.stats, out = [];
  if (kind === 'food') out.push('tushonka'); else if (kind === 'ammo') out.push('ammo');
  else if (r < 0.14) out.push('bandage'); else if (r < 0.36) out.push('ammo'); else if (r < 0.40) out.push('grenade'); else if (r < 0.42 + (S.luck || 0)) out.push('medkit');
  return out;
}
export function nearestLoot(p, maxD = 1.7) {
  let best = null, bd = maxD;
  for (const L of W.room?.loot || []) { const d = Math.hypot(L.pos.x - p.x, L.pos.z - p.z); if (d < bd) { bd = d; best = L; } }
  return best;
}
export function lootText(L) {
  const E = '<kbd>[E]</kbd>';
  if (L.G && L.searched && !L.G.items.length) return `${E} ${L.nm} <span style="color:#7f8f98">(пусто)</span>`;
  return `${E} ${L.searched ? 'Открыть' : 'Обыскать'}: ${L.nm}`;
}
export function updateLootFx(t) {
  for (const L of W.room?.loot || []) {
    if (L.glint) { const full = !L.searched || (L.G && L.G.items.length); L.glint.visible = !!full && (Math.sin(t * 2.2 + L.pos.x) > -0.3); L.glint.material.opacity = 0.55 + Math.sin(t * 6) * 0.35; L.glint.scale.setScalar(0.38 + Math.sin(t * 4) * 0.08); } const e = L.extra; if (!e) continue; if (e._glow) e._glow.material.opacity = (L.G && L.G.items.length ? .3 : .06) + Math.sin(t * 3) * .12; if (e._eye) e._eye.visible = (t * 1.3 + e.x) % 1 < .5; }
}

// ---------------------------------------------------------------- окно инвентаря
let inv = null, cur = null, slotIt = {};
export const invOpen = () => !!inv;
function gunAccept(slot) { return (it) => isGun(it) && (GUNS[it.gun].slot === (slot === 'electro' ? 'electro' : 'primary')); }
function wrapGun(g) { if (!g) return null; const it = gunToItem(g); it.g = g; return it; }
function gunOf(it) { if (!it) return null; if (it.g) return it.g; const g = newGun(it.gun); g.affixes = (it.mods?.affixes || []).slice(); g.defects = (it.mods?.defects || []).slice(); return g; }
export function openInv(L = null) {
  if (inv || !W.player || W.player.dead) return;
  const p = W.player, run = W.run;
  W.mode = 'inv'; input.unlock(); hud.prompt(null);
  cur = L; if (L) L.opened = true; if (run) run.invOpens = (run.invOpens || 0) + 1;   // обучение: «открыть ящик», «инвентарь»
  const cell = Math.max(28, Math.min(46, Math.floor((innerWidth - 260) / (5 + 7 + (L ? 7 : 0) + 3))));
  document.documentElement.style.setProperty('--cell', Math.max(PIX.S * 13, Math.floor(cell / PIX.S) * PIX.S) + 'px');
  slotIt = { primary: wrapGun(p.slots.primary), secondary: wrapGun(p.slots.secondary), electro: wrapGun(p.slots.electro) };
  const setGun = (k) => (it) => {
    slotIt[k] = it; p.slots[k] = gunOf(it);
    if (!p.slots[p.active]) p.active = 'primary';
    p.equip(p.active, true); hud.update();
  };
  const panels = {
    primary: { kind: 'slot', el: $('ri_primary'), get: () => slotIt.primary, set: setGun('primary'), accept: gunAccept('primary'), label: 'основной', keep: true },
    secondary: { kind: 'slot', el: $('ri_secondary'), get: () => slotIt.secondary, set: setGun('secondary'), accept: gunAccept('secondary'), label: 'запасной' },
    electro: { kind: 'slot', el: $('ri_electro'), get: () => slotIt.electro, set: setGun('electro'), accept: gunAccept('electro'), label: 'электро', keep: true },
    pockets: { kind: 'grid', el: $('ri_pockets'), G: run.inv.pockets, accept: (it) => !isGun(it) },
    backpack: { kind: 'grid', el: $('ri_backpack'), G: run.inv.backpack },
    secure: { kind: 'grid', el: $('ri_secure'), G: run.inv.secure, accept: (it) => !isGun(it) },
  };
  // импланты в рейде не снимаются — просто показываем
  const ie = $('ri_imps'); ie.innerHTML = '';
  (run.implants || []).forEach((im, i) => { const d = document.createElement('div'); d.className = 'slotimp'; ie.appendChild(d); panels['imp' + i] = { kind: 'slot', el: d, get: () => im, set: () => { }, accept: () => false, locked: true }; });
  if (!(run.implants || []).length) ie.innerHTML = '<span class="small">нет</span>';
  // нет рюкзака или подсумка (комната снаряги не построена) — их полей не показываем
  for (const k of ['backpack', 'secure']) { const el = $('ri_' + k), on = run.inv[k] && run.inv[k].w > 0; el.style.display = on ? '' : 'none'; if (el.previousElementSibling) el.previousElementSibling.style.display = on ? '' : 'none'; }
  const lc = $('ri_lootcol');
  if (L) {
    const G = ensureGrid(L);
    lc.style.display = 'flex'; $('ri_lootnm').textContent = L.nm.toUpperCase();
    panels.loot = { kind: 'grid', el: $('ri_loot'), G, accept: () => true };
  } else lc.style.display = 'none';
  inv = new Inv({
    panels,
    sound: (k) => { if (k === 'pick') audio.play(['swap0', 'swap1'], { vol: .35, rev: 0 }); else if (k === 'drop') audio.play('take', { vol: .35, rev: 0, rate: 1.1 }); else if (k === 'deny') audio.play('empty', { vol: .4, rev: 0 }); else if (k === 'rot') audio.play('btn0', { vol: .25, rev: 0 }); },
    onUse: (it, key) => useItem(it, panels[key]),
    quick: (it, key) => (key === 'loot' ? (isGun(it) ? ['secondary', 'backpack'] : ['pockets', 'backpack', 'secure']) : panels.loot ? ['loot'] : key === 'backpack' ? ['pockets', 'secure'] : ['backpack']),
    info: (it) => (isGun(it) ? gunInfo(it) : ''),
    onChange: () => valLine(),
  });
  valLine();
  if (L) {
    const fresh = !L.searched; L.searched = true;
    if (fresh) audio.play('slide', { vol: .5, rev: .2, rate: 1.2 });
    inv.reveal(L.G, (it) => audio.play(itemPrice(it) >= 600 ? 'jewel' : 'btn0', { vol: itemPrice(it) >= 600 ? .5 : .3, rev: .1 }));
  }
  $('invScr').classList.add('on');
  $('bTakeAll').onclick = () => takeAll();
}
function gunInfo(it) { const d = GUNS[it.gun]; const mods = [...(it.mods?.affixes || []), ...(it.mods?.defects || [])]; return `<div>маг. ${d.mag || '∞'} · ${d.rate}/с${mods.length ? ' · модов: ' + mods.length : ''}</div>`; }
function valLine() { const v = gridValue(W.run.inv.backpack) + gridValue(W.run.inv.pockets) + gridValue(W.run.inv.secure); $('ri_invTitle').innerHTML = `ИНВЕНТАРЬ <span class="krv">${fmt(v)}<i class="kr"></i></span>`; $('riVal').innerHTML = ''; }
function takeAll() {
  if (!inv || !cur || !cur.G) return;
  const G = cur.G; let moved = 0;
  for (const it of G.items.slice()) {
    if (it.hid) continue;
    for (const key of isGun(it) ? ['backpack'] : ['backpack', 'pockets', 'secure']) { if (inv.moveTo(it, 'loot', key)) { moved++; break; } }
  }
  inv.render(); valLine();
  audio.play(moved ? 'take' : 'empty', { vol: .45, rev: 0 });
  if (G.items.some((i) => !i.hid)) hud.toast('Всё не влезло');
}
function useItem(it, P) {
  const d = ITEMS[it.id]; if (!d || !d.use || P.kind !== 'grid') return;
  if (W.run && W.run.hub) { audio.play('empty', { vol: .4 }); return; }
  const S = W.player.stats, u = d.use;
  if (u.hp && S.hp >= S.maxHp && !u.regen) { hud.toast('Здоровье и так полное'); audio.play('empty', { vol: .4 }); return; }
  if (u.ammo && S.ammo >= S.ammoMax) { hud.toast('Патронов под завязку'); audio.play('empty', { vol: .4 }); return; }
  P.G.items.splice(P.G.items.indexOf(it), 1);
  if (u.hp) W.player.heal(u.hp);
  if (u.regen) { W.player.regenBoost = (W.player.regenBoost || 0) + u.regen; const pl = W.player; setTimeout(() => { pl.regenBoost = Math.max(0, (pl.regenBoost || 0) - u.regen); }, (u.t || 10) * 1000); }
  if (u.ammo) S.ammo = Math.min(S.ammoMax, S.ammo + u.ammo);
  if (u.bomb) S.bombs = (S.bombs || 0) + u.bomb;
  audio.play(u.ammo ? 'bulletin' : u.bomb ? 'gun_draw' : 'repair', { vol: .7 });
  if (W.run) W.run.itemsUsed = (W.run.itemsUsed || 0) + 1;   // обучение: «вылечиться из инвентаря»
  hud.toast(`${d.use.nm}: ${d.nm}`); hud.update(); valLine();
}
// Убежище: инвентарь Санко — это её снаряжение на складе (с ним она уйдёт в рейд)
function saveHubGear() {
  const m = loadRaid(), E = m.equip, run = W.run, p = W.player;
  E.pockets = run.inv.pockets; E.backpack = run.inv.backpack; E.secure = run.inv.secure;
  for (const k of ['primary', 'secondary', 'electro']) { const g = p.slots[k]; E[k] = g && !g.base ? gunToItem(g) : null; }
  saveRaid(m); run.meta = m;
}
export function closeInv() {
  if (!inv) return;
  if (W.run && W.run.hub) saveHubGear();
  inv.destroy(); inv = null; cur = null;
  $('invScr').classList.remove('on');
  W.mode = 'play'; input.lock($('gl'));
  audio.play('swap1', { vol: .3, rev: 0, rate: .8 });
}
addEventListener('keydown', (e) => { if (!inv) return; if (e.code === 'Tab' || e.code === 'KeyI' || e.code === 'Escape' || e.code === 'KeyE' && !e.repeat && performance.now() - (inv.t0 || 0) > 250) { e.preventDefault(); closeInv(); input.hit.delete(e.code); input.down.delete(e.code); } });
// патроны кончились, а в рюкзаке есть пачка — распечатать при перезарядке
export function autoAmmo(th = 1) {
  const S = W.player.stats; if (S.ammo >= th || !W.run.inv || W.run.hub) return false;
  for (const G of [W.run.inv.pockets, W.run.inv.backpack, W.run.inv.secure]) {
    const it = G.items.find((i) => i.id === 'ammo');
    if (it) { G.items.splice(G.items.indexOf(it), 1); S.ammo = Math.min(S.ammoMax, S.ammo + ITEMS.ammo.use.ammo); hud.toast('Распечатала пачку патронов'); audio.play('bulletin', { vol: .7 }); hud.update(); return true; }
  }
  return false;
}
// H без ремкомплектов: лечение из инвентаря — сначала медицина (подходящая по силе), потом еда
export function healFromInv() {
  const S = W.player.stats; if (!W.run || !W.run.inv || W.run.hub) return false;
  if (S.hp >= S.maxHp) { hud.toast('Здоровье и так полное'); return true; }
  const miss = S.maxHp - S.hp, cand = [];
  for (const G of [W.run.inv.pockets, W.run.inv.backpack, W.run.inv.secure]) for (const it of G.items) { const d = ITEMS[it.id]; if (d && d.use && d.use.hp) cand.push({ it, G, d, med: d.cat === 'med' ? 0 : 1 }); }
  if (!cand.length) { hud.toast('Нечем лечиться: ни ремкомплектов, ни аптечек'); audio.play('empty', { vol: .4 }); return true; }
  // медицина раньше еды; среди них — самая слабая, что закрывает недостачу, иначе самая сильная
  cand.sort((a, b) => a.med - b.med || ((a.d.use.hp >= miss ? 0 : 1) - (b.d.use.hp >= miss ? 0 : 1)) || (a.d.use.hp >= miss ? a.d.use.hp - b.d.use.hp : b.d.use.hp - a.d.use.hp));
  const { it, G } = cand[0];
  useItem(it, { kind: 'grid', G });
  return true;
}
