// Оркестр: забег, зоны, комнаты, двери, бой, награды, взаимодействия.
import { RELEASE } from './build.js';
import * as THREE from 'three';
import { W, emit, runTimers } from './state.js';
import { PS1, PS1Post, mat, tessellate } from './ps1.js';
import { Physics, GROUPS } from './physics.js';
import { FX } from './fx.js';
import { audio } from './audio.js';
import { input } from './input.js';
import { hud } from './hud.js';
import { ZONES, LINKS, HUB_ZONE } from './zones.js';
import { STATION, depthOf, nextZones, isEndZone, discover } from './nav.js';
import { clearGibs } from './gibs.js';
import { generateFloor, generateHighway, DIRS, OPP, COMBAT_TYPES } from './floorgen.js';
import { RoomBuilder, realizeRoom, spawnProp, doorAt } from './room.js';
import { gateMesh, gateAnim, gateStyle } from './gates.js';
import { layoutRoom, recordRoom } from './layouts.js';
import { Nav, director } from './ai.js';
import { Enemy, ENEMY_DEFS } from './enemies.js';
import { Boss, BOSSES } from './bosses.js';
import { Player, baseStats } from './player.js';
import { GUNS, PROJ, newGun, gunPrice, rollAffix, gunModel, AFFIXES, DEFECTS, effMag, effReload } from './weapons.js';
import { updateProjectiles, clearProjectiles, explode, onContactForce, damageProp, spawnLoose, spawnProjectile, hitscan } from './combat.js';
import { BUFFS, BUFF_BY_ID, applyBuff, pickTreasureBuff, cardChoices, shopPrice, spawnPickup, updatePickups, takePickup, dropLoot, rollGunDrop, makeLootGun, loadMeta, saveMeta, META_PERKS } from './roguelite.js';
import { labelTex } from './textures.js';
import { loadRaid, saveRaid, applyLoadout, settleRaid, carriedValue } from './raid.js';
import { hubState, MOD, modLv, hasRes, HUB_NPC, RESIDENTS } from './hideout.js';
import { depotDoc } from './lay_depot.js';
import { buildTrain, carMesh, movingLoop, horn, brakes, chime, trainCollider } from './gimmicks.js';
import { planFloor } from './layouts.js';
import { pickFloorTpl, floorFromTpl, TPL, roomTpl, doorFits, rotSide } from './tpl.js';
import { prepCell } from './floorgen.js';
import { setupContainers, addBody, rewardCrate, nearestLoot, lootText, openInv, autoAmmo, updateLootFx, healFromInv } from './raidinv.js';
import { newUid, autoPlace, grid } from './loot.js';
import { spawnVendor, spawnResident, updateVendor, vendorNear, openShop, updateShop, openVending } from './shop.js';
import { playTransit, updateCut, transitTitle } from './cutscene.js';
import { initMist, applyMist, updateMist } from './fogfx.js';
import { initSky, applySky, updateSky } from './sky.js';
import { music } from './music.js';
import { openTerminal } from './terminal.js';
import { initGimmicks, updateGimmicks, disposeGimmicks, onPropDamaged, onPropDestroyed, onShotRay } from './gimmicks.js';
import { RNG, rand, randi, pick, shuffle, clamp, seedRng, useRandom, makeRng } from './util.js';
import { later as __later, cancel as __cancel } from './state.js';
const setTimeout = (fn, ms = 0) => __later(ms / 1000, fn);
const clearTimeout = (h) => __cancel(h);

const $ = (id) => document.getElementById(id);
const LIGHT_POOL = 8;
let sun, hemi, pool = [];
let fade = 0, fadeTarget = 0, pendingTransition = null;

// ---------------------------------------------------------------- сцена
export function initScene(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  r.setPixelRatio(1);
  r.outputColorSpace = THREE.SRGBColorSpace;
  W.renderer = r;
  W.scene = new THREE.Scene();
  W.camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 140);
  W.post = new PS1Post(r); W.post.setSize(innerWidth, innerHeight);
  hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1); W.scene.add(hemi);
  sun = new THREE.DirectionalLight(0xffffff, 1); sun.position.set(8, 14, 5); W.scene.add(sun); W.scene.add(sun.target);
  for (let i = 0; i < LIGHT_POOL; i++) { const l = new THREE.PointLight(0xffffff, 0, 10, 1.3); W.scene.add(l); pool.push(l); }
  // фонарик героини: включается сам в тёмных комнатах и при отключениях
  W.flashlight = new THREE.SpotLight(0xfff2d8, 0, 22, 0.42, 0.5, 1.2); W.scene.add(W.flashlight); W.scene.add(W.flashlight.target);
  W.fx = new FX(W.scene);
  W.scene.fog = new THREE.Fog(0x000000, 6, 40);
  initMist(W.scene); initSky(W.scene);
  W.camera.aspect = W.post.aspect; W.camera.updateProjectionMatrix();
  // смена окна, масштаба Windows (devicePixelRatio) и полноэкранного режима
  const refit = () => { W.post.setSize(innerWidth, innerHeight); W.camera.aspect = W.post.aspect; W.camera.updateProjectionMatrix(); };
  W.refit = refit;
  addEventListener('resize', refit);
  const watchDpr = () => { const mq = matchMedia(`(resolution: ${devicePixelRatio}dppx)`); mq.addEventListener('change', () => { refit(); watchDpr(); }, { once: true }); };
  watchDpr();
  wireHooks();
}

// ---------------------------------------------------------------- забег
export function newRun(route, o = {}) {
  if (W.room) disposeRoom();   // прежняя комната (Убежище или прошлый рейд) уходит до новой героини
  useRandom();
  const meta = loadRaid();
  // маршрут — пройденные в рейде зоны (растёт у выходов); первая — точка высадки. zoneIdx — глубина зоны от метро (сложность)
  const start = (route && route[0]) || 'metro';
  W.run = { route: [start], station: o.station || null, zoneIdx: depthOf()[start] || 1, coins: 0, owned: {}, pity: null, kills: 0, rooms: 0, bosses: 0, dmgTaken: 0, t0: performance.now(), meta, tutorial: !!o.tutorial };
  const st = baseStats();
  const slots = { electro: newGun('epistol'), primary: newGun('pistol'), secondary: null };
  // снаряжение со склада: стволы, импланты, припасы. Обучающий рейд — с пустыми руками, склад не трогаем
  if (o.tutorial) {
    const pk = grid(4, 1); for (const id of ['bandage', 'bandage', 'ammo']) autoPlace(pk, { uid: newUid(), id, x: 0, y: 0, r: 0 });
    W.run.inv = { backpack: grid(0, 0), pockets: pk, secure: grid(0, 0) }; W.run.implants = []; W.run.startValue = 0;
  } else W.run.used = applyLoadout(meta, st, slots, W.run);
  W.player = new Player(st, slots);
  // из Убежища — катсцена выезда по тоннелю, как переход между зонами
  const stn = STATION[o.station], z0 = W.run.zoneIdx;
  if (o.fromHub) zoneTransit(HUB_ZONE, start, stn ? 'ВЫСАДКА · ' + (stn.tt || stn.nm).toUpperCase() : 'ЗОНА 1', () => startZone(z0), true);
  else startZone(z0);
  if (meta.unlocked.includes('start_card') && !o.tutorial) setTimeout(() => offerCards('ПОДАРОК СУДЬБЫ', cardChoices(3)), 900);
  W.run.keepTimers = true;
}
// переход между зонами: своя катсцена (редактор катсцен, случай «переход», откуда → куда, в комнате из редактора уровней)
// или автоматическая сцена (cutscene.js). num — подпись над названием зоны; now — без первого затемнения (выезд из Убежища: экран уже тёмный)
function zoneTransit(from, to, num, then, now = false) {
  const id = W.hooks.pickTransit ? W.hooks.pickTransit(from, to) : null, C = id && W.hooks.cutData ? W.hooks.cutData(id) : null;
  const w = C && String(C.where || ''), [tz, tn] = w && w.startsWith('room:') ? w.slice(5).split('/') : [];
  const tpl = tz && ZONES[tz] && roomTpl(tz, tn);
  const go = (fn) => (now ? fn() : transition(fn));
  if (!tpl) { go(() => playTransit(from, to, num, (cleanup) => transition(() => { cleanup(); then(); }))); return; }
  go(() => {
    // комната перехода — отдельная клетка вне этажа, в стиле своей зоны; бой, тайники и катсцены «при входе» здесь не работают
    W.zoneId = tz; W.zone = ZONES[tz];
    const c = { x: -99, y: -99, type: 'transit', doors: [false, false, false, false], secret: [] };
    prepCell(c); c.tplName = tn; c.cleared = true; c.visited = c.mapped = true; c.dist = 0;
    W.inTransit = true; setMode('play');
    loadRoom(c, null);
    music.play(to); transitTitle(to, num, (LINKS[from] || {})[to] || '');
    const done = () => { W.inTransit = false; transitTitle(null); transition(then); };
    Promise.resolve(W.hooks.playTransitCut(id)).then(done, (e) => { console.error('переход', e); done(); });
  });
}
// на этаже ровно одна лавка, и она есть всегда (решение автора 2026-11-25). На Шоссе, пока Фитиля не позвали, лавка — его
// оружейный прилавок (wshop), иначе — обычная лавка. Лишние лавки ручных этажей — обычными комнатами; нет лавки — тупик ею
function oneLavka(floor, zid) {
  const res = (W.run.meta && W.run.meta.res) || {}, kind = zid === 'highway' && !res.wick ? 'wshop' : 'shop';
  const cells = [...floor.cells.values()], lav = cells.filter((c) => c.type === 'shop' || c.type === 'wshop');
  let keep = lav.find((c) => c.type === kind) || lav[0];
  if (!keep) { const free = cells.filter((c) => c.type === 'normal'), dead = free.filter((c) => c.doors.filter(Boolean).length === 1); keep = (dead.length ? dead : free)[0]; }
  const retype = (c, t) => { c.type = t; delete c.tplName; prepCell(c); };
  for (const c of lav) if (c !== keep) retype(c, 'normal');
  if (keep && keep.type !== kind) retype(keep, kind);
}
export function startZone(idx) {
  W.run.zoneIdx = idx; W.run.leaving = false;
  const R = W.run.route, zid = R[R.length - 1], first = R.length === 1; const z = ZONES[zid];
  W.zoneId = zid; W.zone = z;
  // этаж: тест из редактора → ручной этаж зоны (по весу против генератора) → генератор
  const ft = W.test && first && W.test.floor ? TPL.floors.find((f) => f.zone === zid && f.name === W.test.floor) : W.test && W.test.room ? null : pickFloorTpl(zid);
  W.floor = W.run.tutorial ? tutorialFloor() : W.test && W.test.room && first ? testFloor(zid, W.test) : ft ? floorFromTpl(ft) : z.linear ? generateHighway(idx) : generateFloor(idx, { big: (zid === 'forest' || zid === 'town') ? 3 : z.outdoor ? 2 : 0 });
  if (!W.run.tutorial && !(W.test && W.test.room)) oneLavka(W.floor, zid);
  // конец дороги (дальше дорог нет): у босса — финальный бой и только эвакуация
  W.run.endZone = !W.run.tutorial && isEndZone(zid, R);
  if (W.run.endZone) for (const c of W.floor.cells.values()) if (c.type === 'boss') c.final = true;
  planFloor(W.floor, zid);
  director.reset(idx);
  audio.startAmbience(z.amb_); music.play(zid); audio.setIntensity(0.15);
  const start = W.floor.cells.get(W.floor.key(W.floor.start.x, W.floor.start.y));
  hud.zone(); hud.toast(`${z.nm} · ${z.sub}`, 3500);
  // Система навигации: дошла до зоны — её точка высадки открыта, поезд сможет довезти сюда
  if (!W.test && !W.run.tutorial) {
    const mm = loadRaid(), got = discover(mm, zid);
    if (got.length) { saveRaid(mm); W.run.meta = mm; for (const s of got) hud.toast(`Новая точка высадки: ${s.nm}`, 5000); }
  }
  loadRoom(start, null);
}

// ---------------------------------------------------------------- Убежище (главное меню)
// Депо метро — одна комната без врагов и дверей; станции модулей — точки взаимодействия.
// o.pos / o.yaw — вернуть героиню туда, где стояла (после улучшения депо пересобирается).
export function enterHideout(o = {}) {
  if (W.room) disposeRoom();
  useRandom();
  const meta = loadRaid(); hubState(meta); saveRaid(meta);
  W.run = { hub: true, route: [HUB_ZONE], zoneIdx: 1, coins: 0, owned: {}, kills: 0, rooms: 0, bosses: 0, dmgTaken: 0, t0: performance.now(), meta };
  const st = baseStats(), slots = { electro: newGun('epistol'), primary: newGun('pistol'), secondary: null };
  applyLoadout(meta, st, slots, W.run);   // героиня в том, что возьмёт в рейд
  W.player = new Player(st, slots);
  W.zoneId = HUB_ZONE; W.zone = ZONES[HUB_ZONE];
  const doc = roomTpl(HUB_ZONE, 'depot') || depotDoc();   // своё депо из редактора или по умолчанию
  const c = { x: 0, y: 0, type: 'hub', doors: [false, false, false, false], secret: [], hub: true };
  prepCell(c); c.w = doc.w || 44; c.d = doc.d || 34; c.seed = 20500; c.cleared = true; c.visited = c.mapped = true; c.dist = 0;
  c.tpl = { t: doc, k: 0 }; c.lay = 'tpl:' + (doc.name || 'depot');
  c.hubLv = { ...meta.hub.lv };
  W.floor = { cells: new Map([['0,0', c]]), key: (x, y) => x + ',' + y, start: { x: 0, y: 0 }, hub: true };
  director.reset(1);
  audio.startAmbience(W.zone.amb_); audio.setIntensity(0.05);
  loadRoom(c, null);
  initTrains(W.room);
  // жильцы стоят на своих станциях (Фитиль — там, где торгует): точка «Жилец» из редактора, иначе — на самой станции, лицом по её повороту
  const stOf = (id) => (W.room.stations || []).find((s) => s.id === id);
  for (const [id, stId, model] of HUB_NPC) {
    if (!hasRes(meta, id)) continue;
    const spot = (W.room.npcSpots || []).find((q) => q.id === id), s = stOf(stId);
    if (spot) spawnResident(W.room, { ...spot, model, id, st: stId });
    else if (s) spawnResident(W.room, { x: s.x, z: s.z, rot: s.rot || 0, model, id, st: stId });
  }
  // после неудачного рейда — очнулась у Дока
  const docHere = hasRes(meta, 'doc') && modLv(meta, 'repair') >= 1 && stOf('repair');   // Док собирает Санко, когда Ремонт корпусов построен; до того — Шустрила
  if (o.revive && docHere) { const s = stOf('repair'); W.player.enterRoom(new THREE.Vector3(s.x, 0, s.z - 1.2), 0); W.player.camPos.set(s.x, 1.7, s.z - 3.7); hud.toast('Док собрала Санко заново. Всё, что было при себе, осталось в рейде.', 5000); }
  else if (o.revive || o.at) {
    const s = stOf(o.at || 'junk');
    if (s) { W.player.enterRoom(new THREE.Vector3(s.x, 0, s.z + 1.4), Math.PI); W.player.camPos.set(s.x, 1.7, s.z + 3.9); }   // лицом к Шустриле (она за станцией, к −z)
    if (o.revive) hud.toast('Шустрила снова вытащила Санко. Всё, что было при себе, осталось в рейде.', 5000);
  }
  if (o.pos) { const yw = o.yaw ?? W.player.yaw; W.player.enterRoom(o.pos.clone(), yw); W.player.camPos.copy(o.pos).add(new THREE.Vector3(-Math.sin(yw) * 2.5, 1.7, -Math.cos(yw) * 2.5)); }
}
// ---------------------------------------------------------------- поезда Убежища
// Тот же состав, что ходит по тоннелям метро (gimmicks.js). far — проходит вдалеке сам, раз в полминуты;
// raid — ждёт в тоннеле и по вызову приходит к перрону; parked — стоящий вагон (жилой блок)
function initTrains(room) {
  room.trains = [];
  for (const L of room.hubLines || []) {
    const ax = Math.abs(Math.sin(L.rot)) > 0.5 ? 'z' : 'x';
    if (L.role === 'parked') {
      const c = carMesh(12, 1, null); c.position.set(L.x, 0, L.z); c.rotation.y = ax === 'z' ? -Math.PI / 2 : 0; room.group.add(c);
      W.phys.staticBox(L.x, 1.9, L.z, ax === 'x' ? 6 : 1.4, 1.9, ax === 'x' ? 1.4 : 6);
      continue;
    }
    const g = buildTrain(); room.group.add(g);
    const far = L.role === 'far', T = { L, g, ax, len: g.userData.len, state: far ? 'wait' : 'away', t: far ? 4 + Math.random() * 6 : 0, s: 0, dir: 1, v: 0, snd: null };
    T.col = trainCollider(T.len, ax);   // состав твёрдый, пока виден (gimmicks.js)
    T.s = -(L.len / 2 + T.len / 2 + 6); placeTrain(T); room.trains.push(T);
  }
}
const trainP = (T, s, y = 0) => (T.ax === 'x' ? new THREE.Vector3(T.L.x + s, y, T.L.z) : new THREE.Vector3(T.L.x, y, T.L.z + s));
function placeTrain(T) {
  T.g.position.copy(trainP(T, T.s));
  T.g.rotation.y = (T.ax === 'z' ? -Math.PI / 2 : 0) + (T.dir > 0 ? 0 : Math.PI);   // кабиной по ходу
  T.g.visible = Math.abs(T.s) < T.L.len / 2 + T.len / 2 + 4;
  if (T.col) T.col.set(T.g.position, T.g.visible);
  if (T.snd) T.snd.set(trainP(T, T.s, 1.2), clamp(0.2 + T.v / 19, 0, 1.1), T.v);
}
function updateTrains(dt) {
  for (const T of W.room.trains || []) {
    const out = T.L.len / 2 + T.len / 2 + 6;
    if (T.L.role === 'far') {
      if (T.state === 'wait') { T.t -= dt; if (T.t <= 0) { T.state = 'run'; T.dir = Math.random() < 0.5 ? 1 : -1; T.s = -T.dir * out; T.v = 17; T.snd = movingLoop(); horn(trainP(T, T.s, 1.6)); } }
      else { T.s += T.dir * T.v * dt; if (Math.abs(T.s) > out && Math.sign(T.s) === T.dir) { T.state = 'wait'; T.t = 25 + Math.random() * 20; if (T.snd) { T.snd.stop(); T.snd = null; } } }
    } else if (T.state === 'arrive') {
      // торможение к перрону: середина состава встаёт у точки линии
      const a = 5.5; T.v = Math.max(0, Math.min(17, Math.sqrt(2 * a * Math.max(0, -T.s))));
      T.s = Math.min(0, T.s + T.v * dt + 0.02 * dt);
      if (-T.s < 9 && !T.braked) { T.braked = true; brakes(trainP(T, T.s, 1)); }
      if (-T.s < 0.05 || T.v < 0.15 && -T.s < 0.6) {
        T.s = 0; T.v = 0; T.state = 'stand'; if (T.snd) { T.snd.stop(); T.snd = null; }
        chime(); audio.syn('shutter', { pos: trainP(T, 0, 1), vol: 0.5 }); emit('subtitle', 'Динамики', 'Поезд в рейд. Двери открываются.');
        const cb = T.cb; T.cb = null; if (cb) setTimeout(cb, 1600);
      }
    }
    placeTrain(T);
  }
}
// поезд в рейд подходит к перрону; cb — когда встал и открыл двери (дальше затемнение и катсцена)
export function hubTrainArrive(cb) {
  const T = (W.room && W.room.trains || []).find((q) => q.L.role === 'raid');
  if (!T) { cb(); return; }
  W.run.departing = true;
  T.state = 'arrive'; T.cb = cb; T.dir = 1; T.braked = false; T.s = -(T.L.len / 2 + T.len / 2 + 6); T.v = 17; T.snd = movingLoop();
  horn(trainP(T, T.s, 1.6));
}

// строка подсказки у станции
function stationText(id) {
  const M = MOD[id], m = W.run.meta, l = m ? modLv(m, id) : 0, E = '<kbd>[E]</kbd>';
  return `${E} <b style="color:#ffd060">${M.nm}</b>`;
}

// тест комнаты из редактора: она в центре, у каждой её двери — обычная комната
// обучающий этаж: старт → две боевые комнаты → засада отряда ДРЁМЫ (на месте босса), в линию на восток
function tutorialFloor() {
  // обучение «Задворки»: этаж из редактора уровней (зона town, этаж tutorial) — комнаты tut_1…tut_6 правятся там же
  const ft = TPL.floors.find((f) => f.zone === 'town' && f.name === 'tutorial');
  if (ft) { const F = floorFromTpl(ft); F.tutorial = true; return F; }
  const cells = new Map(), key = (x, y) => x + ',' + y, types = ['start', 'normal', 'normal', 'boss'];
  const E = DIRS.findIndex((d) => d[0] === 1 && d[1] === 0);
  types.forEach((t, i) => { const c = { x: 5 + i, y: 5, type: t, doors: [false, false, false, false], secret: [] }; if (i > 0) c.doors[OPP[E]] = true; if (i < types.length - 1) c.doors[E] = true; cells.set(key(c.x, c.y), c); });
  for (const c of cells.values()) { prepCell(c); c.dist = c.x - 5; }
  const st = cells.get(key(5, 5)); st.visited = st.mapped = true;
  return { cells, key, start: { x: 5, y: 5 }, tutorial: true };
}
// обучение, последняя комната: бой с непобедимым боссом (здоровье не ниже 60%), ДРЁМА по рации; через 40 с Санко останавливают
function tutorialBoss(room) {
  room.locked = true; spawnBoss(room); if (W.boss) W.boss.invincible = 0.6;
  let n = 0; const radio = () => { if (!W.run || !W.run.tutorial || W.player.dead || W.room !== room) return; emit('dreamRadio', n++); if (n < 3) setTimeout(radio, 9000); };
  setTimeout(radio, 1500);
  setTimeout(() => { if (W.run && W.run.tutorial && !W.player.dead && W.room === room) { W.player.stats.revive = false; W.player.die(); } }, 40000);
}
// засада: волны элиты отряда ДРЁМЫ, двери не открываются; не пала сама — через полминуты её останавливают
function dreamSquad(room) {
  room.locked = true; room.dream = true; director.alert = true; audio.setIntensity(1);   // музыка зоны не меняется (у боёв своих треков пока нет)
  const types = ['Warden', 'Relay', 'Hush'].filter((t) => ENEMY_DEFS[t]);
  let wave = 0;
  const next = () => {
    if (!W.run || !W.run.tutorial || W.player.dead || W.room !== room) return;
    for (let i = 0; i < 2 + wave; i++) spawnEnemy(types[(wave + i) % types.length], W.nav.randomFree(room.entry, 9), { elite: true, aware: true });
    emit('dreamRadio', wave); wave++;
    if (wave < 6) setTimeout(next, 8000);
  };
  hud.toast('☠ Отряд ДРЁМЫ', 3500); setTimeout(next, 800);
  setTimeout(() => { if (W.run && W.run.tutorial && !W.player.dead && W.room === room) { W.player.stats.revive = false; W.player.die(); } }, 32000);
}
function testFloor(zid, T) {
  const t = roomTpl(zid, T.room); const cells = new Map(), key = (x, y) => x + ',' + y;
  const c = { x: 5, y: 5, type: T.as || (t && t.types && t.types[0] && t.types[0] !== 'big' ? t.types[0] : 'normal'), doors: [false, false, false, false], secret: [] };
  const allow = (t && t.doors) || [true, true, true, true];
  for (let s = 0; s < 4; s++) if (allow[s]) c.doors[s] = true;
  prepCell(c); c.tplName = T.room; c.dist = 0; cells.set(key(5, 5), c);
  for (let s = 0; s < 4; s++) if (c.doors[s]) { const n = { x: 5 + DIRS[s][0], y: 5 + DIRS[s][1], type: 'normal', doors: [false, false, false, false], secret: [] }; n.doors[OPP[s]] = true; prepCell(n); n.dist = 1; cells.set(key(n.x, n.y), n); }
  c.visited = c.mapped = true;
  return { cells, key, start: { x: 5, y: 5 }, test: true };
}
// F8 — текущая комната целиком в редактор уровней (там: «Открыть» → «Из игры»)
addEventListener('keydown', (e) => {
  if (RELEASE || e.code !== 'F8' || !W.room || W.mode !== 'play') return;
  e.preventDefault();
  try {
    const c = W.room.cell;
    if (c.tpl && c.tpl.t.name) {
      localStorage.setItem('ed_import', JSON.stringify({ zone: c.tpl.t.zone || W.zoneId, name: c.tpl.t.name, title: c.tpl.t.title || c.tpl.t.name, at: Date.now() }));
      hud.toast(`Это ваша комната «${c.tpl.t.title || c.tpl.t.name}» — в редакторе «Открыть» → «Из игры» откроет её файл`, 4000);
    } else {
      const doc = recordRoom(c, W.zoneId, { noSpecial: true, replaces: c.lay });
      localStorage.setItem('ed_import', JSON.stringify({ zone: W.zoneId, doc, lay: c.lay, at: Date.now() }));
      hud.toast(`Планировка «${c.lay}» — в редакторе «Открыть» → «Из игры»: правка заменит её в игре`, 4000);
    }
  } catch (err) { console.warn(err); hud.toast('Не получилось скопировать комнату'); }
});
// радио в комнате: музыка звучит из него (позиция, эхо зоны). Своя подборка у радио — играет она, вышли — снова музыка зоны.
// Комната перехода и комнаты без радио — музыка обычная
function roomRadio(room) {
  const L = !W.inTransit && room.radios && room.radios.length ? room.radios : null;
  const key = L && (L.find((r) => r.key) || {}).key;
  if (key) { W.radioKey = key; music.play(key); }
  else if (W.radioKey) { W.radioKey = null; music.play(W.run && W.run.hub ? 'menu' : W.zoneId); }
  music.setEmitters(L);
}
// ---------------------------------------------------------------- комната
function disposeRoom() {
  const R = W.room; if (!R) return;
  disposeGimmicks();
  for (const e of W.enemies) if (e.remove) e.remove(); else if (e.group?.parent) e.group.parent.remove(e.group);
  W.enemies = []; W.pickups = []; clearProjectiles(); W.boss = null; hud.boss(null);
  W.timers = W.timers.filter((h) => h.keep);
  for (const h of W.hazards) h.dispose && h.dispose(); W.hazards = [];
  audio.emitters.forEach((e) => e.stop(0.1)); audio.emitters = [];
  W.scene.remove(R.group);
  R.group.traverse((o) => { if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose?.(); });
  if (W.player) { W.scene.remove(W.player.group); if (W.player.gunObj) W.scene.remove(W.player.gunObj); if (W.player.akimboObj) W.scene.remove(W.player.akimboObj); }
  W.fx.clearRoom();
  if (W.player && W.player.ch) { try { W.phys.removeCharacter(W.player.ch); } catch (e) { } W.player.ch = null; }
  if (W.phys) W.phys.free();
  W.room = null;
}
export function loadRoom(cell, fromDir) {
  disposeRoom();
  W.phys = new Physics();
  const z = W.zone;
  const B = new RoomBuilder(cell, z, W.zoneId);
  layoutRoom(B);
  const room = realizeRoom(B);
  room.dark = !room.indoor || cell.hub ? false : (cell.type !== 'boss' && cell.type !== 'start' && makeRng(cell.seed + 7)() < 0.15);
  room.stations = B.stations || null; room.npcSpots = B.npcSpots || null; room.hubLines = B.hubLines || null; room.escalators = B.escalators || null;
  room.noGo = B.noGo || [];
  room.tplEnemies = B.tplEnemies || null; room.bossSpot = B.bossSpot || null; room.exitSpots = B.exitSpots || null;
  room.roofs = []; room.slow = B.slowWater; room.quietHeal = B.quietHeal; room.fogFar = B.fogFar || 0; room.vendorSpot = B.vendor || null;
  room.cutZones = B.cutZones ? B.cutZones.map((q) => ({ ...q })) : null;   // зоны-триггеры катсцен (редактор уровней)
  room.radios = B.radios ? B.radios.map((q) => ({ ...q })) : null;         // радио — источники музыки (редактор уровней)
  for (const rf of B.roofs || []) {
    const m = new THREE.Mesh(tessellate(new THREE.BoxGeometry(rf.w, 0.15, rf.d), 3), mat(rf.tex, 0xffffff)); m.position.set(rf.x, rf.h + 0.08, rf.z); room.group.add(m);
    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0, rf.w * 0.6, 1.2, 4), mat(rf.tex, 0xcccccc)); ridge.rotation.y = Math.PI / 4; ridge.scale.z = rf.d / rf.w; ridge.position.set(rf.x, rf.h + 0.75, rf.z); if (!rf.keep) room.group.add(ridge);
    room.roofs.push({ ...rf, meshes: rf.keep ? [m] : [m, ridge] });
    W.phys.staticBox(rf.x, rf.h + 0.08, rf.z, rf.w / 2, 0.08, rf.d / 2);   // навес твёрдый
  }
  // крыши домов-префабов
  for (const rg of B.roofGeos || []) {
    const meshes = rg.parts.map((p) => { const m = new THREE.Mesh(tessellate(p.g, 3), mat(p.tex, p.col ?? 0xffffff, p.basic ? { basic: true, side: 'double' } : p.ground ? { side: 'double', ground: true } : { side: 'double' })); room.group.add(m); return m; });
    // y — высота группы (этаж здания или крыша): прячется, только когда игрок ниже неё
    room.roofs.push({ x: rg.x, z: rg.z, w: rg.w, d: rg.d, y: rg.y, meshes });
    if (rg.noSlab) continue;   // у этажей здания перекрытия и коллайдеры свои (там лестницы)
    // перекрытие дома на высоте карниза: летающие не проходят крышу насквозь
    let y0 = Infinity; for (const m of meshes) { m.geometry.computeBoundingBox(); y0 = Math.min(y0, m.geometry.boundingBox.min.y); }
    if (isFinite(y0) && y0 > 1.6) W.phys.staticBox(rg.x, y0 + 0.1, rg.z, rg.w / 2, 0.1, rg.d / 2);
  }
  W.lastB = B;
  W.room = room; W.scene.add(room.group);
  W.nav = new Nav(room);
  // поверхность под ногами
  const fsurf = { carpet: 'carpet', carpet_red: 'carpet', tiles_white: 'tile', tiles_floor: 'tile', marble: 'tile', linoleum: 'tile', wood: 'wood', parquet: 'wood', metal: 'metal', grass: 'grass', forest_floor: 'grass', dirt: 'dirt', mud: 'dirt', sand: 'sand', rail: 'gravel' }[B.floorTex] || 'concrete';
  room.surf = fsurf;
  room.surfAt = (p) => { for (const w of room.water) if (!w.block && Math.abs(p.x - w.x) < w.w / 2 && Math.abs(p.z - w.z) < w.d / 2) return 'water'; return fsurf; };
  room.slowAt = (p) => room.surfAt(p) === 'water' && !(room.slow && false);
  // освещение
  setupLighting(room);
  // акустика
  const ac = z.acoustics;
  if (room.indoor) { const size = clamp(room.w * room.d / 500, 0.2, 1.5); audio.setAcoustics({ size, decay: clamp(0.5 + size * 1.4 + (z.outdoor ? 0 : ac.decay * 0.4), 0.5, 4), wet: clamp(ac.wet + size * 0.1, 0.15, 0.6), damp: room.surf === 'carpet' ? 2500 : ac.damp }); }
  else audio.setAcoustics(ac);
  audio.occluder = (pos) => !W.phys.los(W.camera.position, pos, GROUPS.rayStatic);
  // в депо стойки серверов молчат: их гул в Убежище был невыносим (автор, 2026-11-26)
  for (const e of room.emitters) { if (W.run && W.run.hub && e.kind === 'server') continue; const em = audio.emitter(e.kind, new THREE.Vector3(e.x, e.y, e.z)); if (e.prop) e.prop.emitter = em; }
  roomRadio(room);
  W.props = room.props;
  // игрок
  cell.visited = true; cell.mapped = true; W.run.rooms++;
  let pos = new THREE.Vector3(0, 0, 0), yaw = 0;
  if (fromDir !== null && fromDir !== undefined) {
    // у двери, через которую вошли (дверь может стоять не по центру стены)
    const ent = OPP[fromDir], D = doorAt(room, ent, 1.8);
    pos.set(D.x, 0, D.z); yaw = [0, -Math.PI / 2, Math.PI, Math.PI / 2][ent];
  } else if (B.spawn) { pos.set(B.spawn[0], 0, B.spawn[1]); yaw = B.spawnRot ?? Math.PI; } else { pos.set(0, 0, room.hd * 0.4); yaw = Math.PI; }
  // комната на эстакаде или мосту: точка входа вне настила — на ближайший настил (иначе героиня упадёт вниз)
  if (room.deckMask) pos = onDeck(room, pos);
  room.entry = pos.clone(); room.entryDir = fromDir;
  W.player.enterRoom(pos, yaw);
  W.player.camPos.copy(pos).add(new THREE.Vector3(-Math.sin(yaw) * 2.5, 1.7, -Math.cos(yaw) * 2.5));
  // содержимое
  director.reset(W.run.zoneIdx);
  room.locked = false;
  populate(room);
  if (!cell.hub) setupContainers(room);   // в Убежище со стеллажей и шкафчиков ничего не вынести
  if (room.vendorSpot) spawnVendor(room);
  if (room.locked) closeGates(room); else buildGates(room, false);
  initGimmicks(room);
  hud.minimap(); hud.update(); hud.boss(null);
  audio.setIntensity(room.locked ? 0.35 : 0.15);
  if (W.run.tutorial) emit('tutorialRoom', cell);
  emit('storyRoom', room);   // катсцена «при входе» в комнату из редактора уровней
}
// ближайшая к точке клетка настила (поиск по кольцам сетки 0,5 м)
function onDeck(room, p) {
  const M = room.deckMask, gx = room.gx, gz = room.gz, C = 0.5;
  const ci = Math.max(0, Math.min(gx - 1, Math.floor((p.x + room.hw) / C))), cj = Math.max(0, Math.min(gz - 1, Math.floor((p.z + room.hd) / C)));
  // свободная клетка навигации (с отступом от бортиков и отбойников), иначе просто клетка настила
  const ok = (i, j) => (W.nav ? W.nav.ok(i, j) : true) && M[i + j * gx];
  if (ok(ci, cj)) return p;
  for (let r = 1; r < Math.max(gx, gz); r++) for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) {
    if (Math.abs(di) !== r && Math.abs(dj) !== r) continue;
    const i = ci + di, j = cj + dj; if (i < 1 || j < 1 || i >= gx - 1 || j >= gz - 1 || !ok(i, j)) continue;
    return new THREE.Vector3(-room.hw + (i + 0.5) * C, 0, -room.hd + (j + 0.5) * C);
  }
  return p;
}
function setupLighting(room) {
  const z = W.zone;
  const fogC = new THREE.Color(z.fog);
  W.scene.fog.color.copy(fogC); const fk = 1 / (W.fogK || 1); W.scene.fog.near = z.fogNear * (room.indoor && z.outdoor ? 0.7 : 1) * fk; W.scene.fog.far = z.fogFar * (room.dark ? 0.6 : 1) * fk;
  W.renderer.setClearColor(room.indoor && !z.outdoor ? 0x000000 : (z.sky || z.fog));
  const indoorInOutdoor = room.indoor && z.outdoor;
  sun.color.set(z.sun || 0xffffff); sun.intensity = (room.indoor ? 0 : z.sunI) * 2.2;
  hemi.color.set(z.amb); hemi.groundColor.set(0x1a1814);
  hemi.intensity = (room.indoor ? (indoorInOutdoor ? 0.55 : z.ambI) : z.ambI) * (room.dark ? 0.35 : 1) * 1.4;
  // пул лампочек
  let L = room.lights.filter((l) => !l.dead);
  if (room.dark) L = L.filter((l, i) => l.prop || i % 3 === 0);
  const trains = (room.tracks || []).some((t) => t.through);
  W.trainLight = trains ? pool[LIGHT_POOL - 1] : null;
  // ламп больше, чем источников в пуле (большие карты, улицы с фонарями): горят ближайшие к игроку,
  // набор пересобирается на ходу, новая лампа разгорается за треть секунды
  room.poolN = trains ? LIGHT_POOL - 1 : LIGHT_POOL;
  room.lightCands = L; room.activeLights = []; room.slots = new Array(room.poolN).fill(null); room.lightT = -1;
  for (const l of L) { l.light = null; l.base = l.i * 5.5; l.k = 1; }
  for (let i = 0; i < LIGHT_POOL; i++) if (pool[i] !== W.trainLight) pool[i].intensity = 0;
  applyMist(room, W.zoneId);
  applySky(room, W.zoneId);
  assignLights(room, true);
}
function assignLights(room, first = false) {
  const C = room.lightCands; if (!C) return;
  const P = W.player ? W.player.pos : null;
  let want;
  if (C.length <= room.poolN || !P) want = C.slice(0, room.poolN);
  else {
    const d2 = (l) => (l.x - P.x) ** 2 + (l.z - P.z) ** 2;
    want = C.filter((l) => !l.dead).sort((a, b) => d2(a) - d2(b)).slice(0, room.poolN);
  }
  const keep = new Set(want), slots = room.slots;
  for (let i = 0; i < slots.length; i++) if (slots[i] && !keep.has(slots[i])) { slots[i].light = null; slots[i] = null; pool[i].intensity = 0; }
  for (const l of want) {
    if (slots.includes(l)) continue;
    const i = slots.indexOf(null); if (i < 0) break;
    const p = pool[i]; slots[i] = l; l.light = p; l.k = first ? 1 : 0;
    p.position.set(l.x, l.y, l.z); p.color.set(l.col); p.distance = l.d * 1.25; p.intensity = l.base * l.k;
  }
  room.activeLights = slots.filter(Boolean);
}
// ворота: рольставни в помещениях, «пелена» на улице
function buildGates(room, closed) {
  room.gates = [];
  for (let s = 0; s < 4; s++) {
    if (!room.cell.doors[s]) continue;
    const D = doorAt(room, s, -0.2), ry = s % 2 ? Math.PI / 2 : 0;
    // вид — из настроек двери; «как в зоне»: дверь в здание (с улицы или изнутри) — рольставня, между уличными участками — пелена
    const toBuilding = !!(room.cell.nbIn && room.cell.nbIn[s] && room.cell.nbIn[s].indoor);
    const style = gateStyle(D, room.indoor, toBuilding);
    const H = room.indoor ? Math.min(D.h, room.H) : toBuilding ? D.h : Math.max(3, D.h);
    const gm = gateMesh(style, D.w, H);
    gm.obj.position.set(D.x, 0, D.z); gm.obj.rotation.y = ry; room.group.add(gm.obj);
    const g = { s, obj: gm.obj, anim: gm.anim, H, W: D.w, indoor: room.indoor, open: !closed, t: closed ? 0 : 1, col: null, x: D.x, z: D.z, ry };
    gateAnim(g, 0);
    if (closed) g.col = W.phys.gateBox(D.x, H / 2, D.z, ry ? 0.15 : D.w / 2, H / 2, ry ? D.w / 2 : 0.15);
    room.gates.push(g);
  }
  // таблички за дверьми: куда ведёт
  for (let s = 0; s < 4; s++) if (room.cell.doors[s]) {
    const nb = W.floor.cells.get(W.floor.key(room.cell.x + DIRS[s][0], room.cell.y + DIRS[s][1]));
    if (!nb) continue;
    const tag = { boss: '☠', shop: 'ЛАВКА', treasure: '★', wshop: 'ОРУЖИЕ', forge: 'МАСТЕРСКАЯ', augment: 'СТАНЦИЯ', vending: 'АВТОМАТЫ', sacrifice: 'АЛТАРЬ', quiet: 'ПРИВАЛ', mystery: '?', secret: '' }[nb.type];
    if (!tag || !nb.visited && nb.type !== 'boss' && nb.type !== 'shop' && nb.type !== 'treasure') continue;
    const D = doorAt(room, s, 0.05), p = [D.x, D.z];
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.3), new THREE.MeshBasicMaterial({ map: labelTex(tag, { w: 96, h: 24, size: 12, bg: nb.type === 'boss' ? '#5a1010' : '#1c2a3a' }) }));
    m.position.set(p[0], (room.indoor ? Math.min(D.h, room.H - 0.3) : Math.max(2.8, D.h + 0.1)) + 0.25, p[1]); m.rotation.y = [0, -Math.PI / 2, Math.PI, Math.PI / 2][s]; room.group.add(m);
  }
}
function closeGates(room) {
  buildGates(room, true);
  audio.syn(room.gates.some((g) => g.anim !== 'fade') ? 'shutter' : 'veil', { vol: 0.9 });
}
function openGates(room) {
  for (const g of room.gates) { if (g.col) { W.phys.removeBody(g.col.body, g.col.collider); g.col = null; } g.open = true; }
  audio.syn(room.indoor ? 'shutter' : 'veil', { vol: 0.8 });
}
// ---------------------------------------------------------------- население
function planEnemies(cell) {
  const z = W.zone, zi = W.run.zoneIdx;
  let n = clamp(2 + zi + randi(0, 2), 2, 9);
  if (cell.type === 'mini') n = randi(2, 3);
  if (cell.type === 'corridor' || cell.type === 'colonnade') n += 1;
  if (cell.big) n += randi(3, 5);
  // огромные ручные карты (шоссе): ещё по врагу на каждые ~50×50 м сверх обычной комнаты
  const area = (cell.w || 0) * (cell.d || 0); if (area > 3000) n += Math.min(8, Math.round((area - 3000) / 2500));
  const out = []; for (let i = 0; i < n; i++) out.push(pick(z.enemies));
  return out;
}
// запретные зоны комнаты (вода у причала): точку появления выносим на сушу
function landPos(p) {
  const R = W.room; if (!R || !R.noGo || !R.noGo.length) return p;
  for (const r of R.noGo) {
    if (p.x > r.x0 - 0.8 && p.x < r.x1 + 0.8 && p.z > r.z0 - 0.8 && p.z < r.z1 + 0.8) {
      if (r.nx > 0) p.x = r.x1 + 1.4; else if (r.nx < 0) p.x = r.x0 - 1.4;
      if (r.nz > 0) p.z = r.z1 + 1.4; else if (r.nz < 0) p.z = r.z0 - 1.4;
    }
  }
  p.x = clamp(p.x, -R.hw + 1, R.hw - 1); p.z = clamp(p.z, -R.hd + 1, R.hd - 1);
  return p;
}
const inNoGo = (x, z) => (W.room?.noGo || []).some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
export function spawnEnemy(type, pos, o = {}) {   // экспорт — для отладочного стенда (devtest)
  // дружелюбные андроиды (Рябь, Искра, Эхо) врагами не бывают — откуда бы их ни позвали
  if (ENEMY_DEFS[type]?.ally) type = pick(W.zone.enemies.filter((t) => !ENEMY_DEFS[t]?.ally));
  // Боевая Единица Рассвета — не больше одной живой в комнате и не в самой первой зоне (метро); лишняя — обычный враг зоны
  if (type === 'Bastion' && ((W.run && W.run.zoneIdx < 2) || W.enemies.some((x) => x.type === 'Bastion' && !x.dead))) type = pick(W.zone.enemies.filter((t) => t !== 'Bastion' && !ENEMY_DEFS[t]?.ally));
  const e = new Enemy(type, landPos(pos.clone ? pos.clone() : pos), o); W.enemies.push(e); return e;
}
function populate(room) {
  const c = room.cell, T = c.type;
  room.spawned = false;
  if (c.cleared) { spawnRoomStuff(room); return; }
  if (T === 'boss' && W.run.tutorial) { if (c.bossId) tutorialBoss(room); else dreamSquad(room); return; }
  if (T === 'boss') { spawnBoss(room); spawnMarked(room, 0); room.locked = true; return; }
  if (T === 'trap') { spawnRoomStuff(room); return; }
  if (!COMBAT_TYPES.has(T)) { spawnRoomStuff(room); return; }
  room.locked = true;
  // ручные точки врагов из редактора: в обычном бою — все с волной 0, на арене — по волнам
  if (room.tplEnemies && room.tplEnemies.length && T !== 'arena' && T !== 'mutator') { spawnMarked(room, 0); if (T === 'nest' || T === 'hives') spawnNests(room); spawnRoomStuff(room); if (T === 'champion') hud.toast('Логово чемпиона'); return; }
  if (T === 'arena' || T === 'mutator') { c.wave = 0; spawnWave(room); }
  else if (T === 'champion') { const tp = pick(W.zone.enemies.filter((x) => ENEMY_DEFS[x] && !ENEMY_DEFS[x].fly && x !== 'turret')); spawnEnemy(tp, W.nav.randomFree(room.entry, 8), { elite: true }); for (let i = 0; i < 2; i++) spawnEnemy(pick(W.zone.enemies), W.nav.randomFree(room.entry, 8)); hud.toast('Логово чемпиона'); }
  else if (T === 'nest' || T === 'hives') { spawnNests(room); for (let i = 0; i < 2; i++) spawnEnemy(pick(W.zone.enemies), W.nav.randomFree(room.entry, 8)); }
  else spawnPlanned(room, planEnemies(c));
  spawnRoomStuff(room);
}
function spawnPlanned(room, plan) {
  const spots = shuffle(room.npcs.slice());
  for (const tp of plan) {
    const d = ENEMY_DEFS[tp];
    let s = null;
    if (d && !d.fly && d.role !== 'turret' && d.role !== 'hound') { while (spots.length && !s) { const c = spots.pop(); if (Math.hypot(c.x - room.entry.x, c.z - room.entry.z) > 6) s = c; } }
    if (s) spawnEnemy(tp, new THREE.Vector3(s.x, 0, s.z), { rot: s.rot, pose: s.pose === 'Sit' && tp !== 'Splice' ? 'Sit' : s.pose === 'Talk' ? 'Talk' : 'Idle' });
    else spawnEnemy(tp, W.nav.randomFree(room.entry, 7), { pose: Math.random() < 0.3 ? 'patrol' : 'Idle' });
  }
}
function spawnMarked(room, wave, o = {}) {
  let n = 0;
  for (const m of room.tplEnemies || []) {
    if ((m.wave || 0) !== wave) continue;
    const tp = m.type && ENEMY_DEFS[m.type] && !ENEMY_DEFS[m.type].ally ? m.type : pick(W.zone.enemies);
    const e = spawnEnemy(tp, new THREE.Vector3(m.x, 0, m.z), { rot: m.rot, pose: o.aware ? 'Idle' : m.pose, elite: m.elite, aware: o.aware, ...o.mods });
    if (o.aware && e.notice) e.notice(W.player.pos, true);
    n++;
  }
  return n;
}
function spawnWave(room) {
  const c = room.cell; c.wave++;
  if (room.tplEnemies && room.tplEnemies.some((m) => m.wave === c.wave || (c.wave === 1 && !m.wave))) {
    const mods = c.mutator === 'armored' ? { hpMul: 1.6 } : {};
    if (c.wave === 1) spawnMarked(room, 0, { aware: true, mods });
    spawnMarked(room, c.wave, { aware: true, mods });
    hud.toast(`Волна ${c.wave}/${c.waves}`); audio.setIntensity(0.7);
    return;
  }
  const n = clamp(3 + W.run.zoneIdx + c.wave, 3, 10);
  const mods = c.mutator === 'armored' ? { hpMul: 1.6 } : {};
  for (let i = 0; i < n; i++) {
    // двери со стороны воды (трап к кораблю) волну не выпускают
    const doors = [0, 1, 2, 3].filter((s) => { if (!c.doors[s]) return false; const D = doorAt(room, s, 1.5); return !inNoGo(D.x, D.z); });
    let pos = W.nav.randomFree(room.entry, 6);
    if (doors.length && Math.random() < 0.6) { const s = pick(doors), D = doorAt(room, s, 1.5); pos = new THREE.Vector3(D.x, 0, D.z); pos.x += rand(-0.8, 0.8); pos.z += rand(-0.8, 0.8); if (pos.distanceTo(W.player.pos) < 5) pos = W.nav.randomFree(W.player.pos, 7); }
    setTimeout(() => { if (W.room === room) { const e = spawnEnemy(pick(W.zone.enemies), pos, { aware: true, ...mods }); e.notice(W.player.pos, true); W.fx.emit(pos.x, 1, pos.z, 20, { col: 0xff4030, speed: 3, life: .5, size: .08, grav: 0 }); } }, i * 250);
  }
  hud.toast(`Волна ${c.wave}/${c.waves}` + (c.mutator ? ` · мутатор: ${{ fast: 'Скорость', armored: 'Броня', frenzy: 'Ярость' }[c.mutator]}` : ''));
  audio.setIntensity(0.7);
}
// гнёзда: неподвижные цели, рожают мелочь
class Nest {
  constructor(pr) { this.pr = pr; this.pos = new THREE.Vector3(pr.x, 0, pr.z); this.maxHp = this.hp = 140 + W.run.zoneIdx * 60; this.t = rand(2, 4); this.def = { nm: 'Гнездо', role: 'nest' }; this.aware = true; this.isNest = true; }
  hitbox() { if (this.dead) return null; return { head: null, caps: [[this.pos.clone().setY(0.4), this.pos.clone().setY(1.3), 0.8]] }; }
  chestPos() { return this.pos.clone().setY(1); } headPos() { return this.pos.clone().setY(1.5); }
  damage(d, o = {}) { if (this.dead) return; this.hp -= d; W.fx.sparks(o.point || this.chestPos(), 5); emit('enemyHit', this, d, o); if (this.hp <= 0) { this.dead = true; explode(this.chestPos(), 3, 30, 'world'); if (this.pr.obj) this.pr.obj.visible = false; emit('enemyKilled', this, o); } }
  notice() { } hear() { }
  update(dt) { if (this.dead) return; this.t -= dt; if (this.t <= 0 && W.enemies.filter((e) => !e.dead && !e.isNest).length < 8) { this.t = rand(4, 6.5); const tp = pick(['Splice', 'drone', 'hound', 'Splice']); const e = spawnEnemy(tp, this.pos.clone().add(new THREE.Vector3(rand(-1.5, 1.5), 0, rand(-1.5, 1.5))), { aware: true }); e.notice(W.player.pos, true); W.fx.smoke(this.chestPos(), 6); audio.syn('growl', { pos: this.pos, vol: 0.8 }); } }
  remove() { }
}
function spawnNests(room) { for (const pr of room.props) if (pr.nest) W.enemies.push(new Nest(pr)); }
function spawnBoss(room) {
  const bs = room.bossSpot;
  const id = room.cell.final ? 'architect' : room.cell.bossId || (bs && bs.id) || W.zone.boss;
  // у обычных боссов своих треков нет — играет музыка зоны; бой с ДРЁМОЙ (финал) — её тема (Sewerslvt — Pandora's Box)
  if (id === 'architect') music.play('drema');
  const b = new Boss(id, landPos(bs ? new THREE.Vector3(bs.x, 0, bs.z) : new THREE.Vector3(0, 0, -room.hd * 0.35)));
  W.enemies.push(b); W.boss = b;
  emit('storyBossSpawn', b);   // система координат арены для катсцен и катсцена «перед боем»
  hud.toast(`☠ ${b.def.nm}`, 3000);
  director.alert = true; audio.setIntensity(1);
  if (b.quartet !== undefined) {}
}
function spawnRoomStuff(room) {
  const c = room.cell, T = c.type;
  const st = c.state;
  // предметы на пьедесталах
  for (const pr of room.interact) {
    const d = pr.def;
    if (d.interact === 'pedestal') {
      const top = new THREE.Vector3(pr.x, 1.35, pr.z);
      if (pr.treasure && !st.taken.has('tre')) {
        if (T === 'vault' && !c.cleared) { pr.lockedTre = true; }
        c.treBuff = c.treBuff || pickTreasureBuff();
        pr.item = spawnPickup('buff', top, { buff: c.treBuff, still: true, slot: 'tre', pedestal: pr });
        if (T === 'trap' && !c.cleared) pr.item.trap = true;
      }
      if (pr.shopSlot !== undefined) {
        c.shop = c.shop || planShop();
        const it = c.shop[pr.shopSlot];
        if (it && !it.sold) pr.item = it.kind === 'buff' ? spawnPickup('buff', top, { buff: it.id, still: true, price: it.price, shopItem: it }) : spawnPickup(it.kind === 'gun' ? 'gun' : 'repair', top, { gun: it.gun, still: true, price: it.price, shopItem: it, float: 1.3 });
      }
      if (pr.gunSlot !== undefined) {
        c.wshop = c.wshop || [0, 1].map(() => { const id = rollGunDrop(); return { kind: 'gun', gun: makeLootGun(id), price: gunPrice(id, W.run.zoneIdx) }; });
        const it = c.wshop[pr.gunSlot]; if (it && !it.sold) pr.item = spawnPickup('gun', top, { gun: it.gun, still: true, price: it.price, shopItem: it });
      }
    }
  }
  if (room.quietHeal && !st.taken.has('rest')) { st.taken.add('rest'); W.player.heal(W.player.maxHp * 0.4); hud.toast('Привал: силы восстановлены'); audio.play('repair', { vol: 0.8 }); }
  if (T === 'secret' && !st.taken.has('coins')) { st.taken.add('coins'); for (let i = 0; i < 10; i++) spawnPickup('coin', new THREE.Vector3(rand(-2, 2), 0.5, rand(-2, 2)), { value: 4 }); setTimeout(() => { if (W.room === room) rewardCrate(new THREE.Vector3(0, 0, 1.8), 'reward', [], 'Тайник'); }, 0); }
  // выходы из зоны
  if (T === 'boss' && c.cleared) spawnExits(room);
}
function planShop() {
  const ids = []; let g = 0; while (ids.length < 2 && g++ < 40) { const b = pick(BUFFS); if (!ids.includes(b.id) && (b.stack || !W.run.owned[b.id])) ids.push(b.id); }
  const out = ids.map((id) => ({ kind: 'buff', id, price: shopPrice(id) }));
  out.push({ kind: 'repair', price: Math.round((50 + W.run.zoneIdx * 15) / 5) * 5 });
  return out;
}
// ---------------------------------------------------------------- выходы
function spawnExits(room) {
  const r = W.run, fwd = r.tutorial ? [] : nextZones(W.zoneId, r.route);
  // босс охраняет и выход из рейда, и дороги дальше (Система навигации — nav.js)
  const zb = -room.hd + 2.5, X = [-4.5, 4.5, -9, 9].map((x) => Math.max(-room.hw + 2, Math.min(room.hw - 2, x)));
  if (!fwd.length) room.exits = [{ final: !r.tutorial, evac: true, pos: new THREE.Vector3(0, 0, zb) }];
  else room.exits = [{ evac: true, pos: new THREE.Vector3(0, 0, zb) }, ...fwd.slice(0, 4).map((z, i) => ({ zone: z, alt: i > 0, spot: ['next', 'alt', 'alt2', 'alt3'][i], pos: new THREE.Vector3(X[i], 0, zb) }))];
  // места выходов из редактора (evac, next, alt; третьей и четвёртой дороге — свои, иначе по умолчанию)
  const XS = room.exitSpots;
  if (XS) for (const ex of room.exits) { const p = XS[ex.evac ? 'evac' : ex.spot]; if (p) { ex.pos.set(p.x, 0, p.z); ex.ry = p.rot; } }
  for (const ex of room.exits) {
    const g = new THREE.Group(); g.position.copy(ex.pos); if (ex.ry) g.rotation.y = ex.ry;
    const fr = mat('metal_dark', 0xffffff);
    for (const x of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3, 0.2), fr); p.position.set(x * 1.1, 1.5, 0); g.add(p); }
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.25, 0.25), fr); top.position.y = 3; g.add(top);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2.8), new THREE.MeshBasicMaterial({ color: ex.evac ? 0xffd070 : ex.alt ? 0x8ac0ff : 0xa0ffb0, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
    glow.position.y = 1.45; g.add(glow); ex.glow = glow;
    const txt = ex.evac ? 'ЭВАКУАЦИЯ' : ZONES[ex.zone].exitSign;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.45), new THREE.MeshBasicMaterial({ map: labelTex(txt, { w: 192, h: 36, size: 14, bg: ex.evac ? '#4a3a10' : ex.alt ? '#1a2a4a' : '#1a3a22' }) }));
    sign.position.set(0, 3.45, 0.14); g.add(sign);
    room.group.add(g); ex.group = g;
  }
}
// ---------------------------------------------------------------- переходы
function checkDoors() {
  const p = W.player, R = W.room; if (!p || !R || R.locked || pendingTransition) return;
  const c = R.cell;
  for (let s = 0; s < 4; s++) {
    if (!c.doors[s] && !(c.secretOpen && c.secretOpen[s])) continue;
    const out = s === 0 ? -p.pos.z - R.hd : s === 2 ? p.pos.z - R.hd : s === 1 ? p.pos.x - R.hw : -p.pos.x - R.hw;
    const D = doorAt(R, s), lat = s % 2 ? Math.abs(p.pos.z - D.off) : Math.abs(p.pos.x - D.off);
    if (out > 0.45 && lat < D.w / 2 + 1.2) {
      const nb = W.floor.cells.get(W.floor.key(c.x + DIRS[s][0], c.y + DIRS[s][1]));
      if (nb) { transition(() => loadRoom(nb, s)); return; }
    }
  }
}
// ---------------------------------------------------------------- прогрев шейдеров
// Первый кадр новой комнаты и первый взрыв / разряд / трассер за сессию компилировали шейдеры прямо в кадре — рывок на
// 20–250 мс. Теперь это делается заранее, пока экран затемнён при переходе: материалы комнаты — compileAsync,
// эффекты боя — один раз за сессию «немой репетицией» далеко под полом. Экран проявляется, когда всё готово (не дольше 1,2 с)
let fxWarm = false;
function warmFx() {
  if (fxWarm || !W.fx || !W.room || W.room.cell.hub) return; fxWarm = true;
  const far = new THREE.Vector3(0, -300, 0), dn = new THREE.Vector3(0, -1, 0), M = audio.master, g0 = M ? M.gain.value : null;
  if (M) M.gain.value = 0;
  try {
    W.fx.explosion(far, 3); W.fx.decal(far.clone(), new THREE.Vector3(0, 1, 0), 'scorch', 2); W.fx.decal(far.clone(), new THREE.Vector3(0, 1, 0), 'hole', 0.12);
    W.fx.flash(far, 0.5, 0.05, 0xffffff); W.fx.sparks(far, 4); W.fx.smoke(far, 3); W.fx.fire(far, 2); W.fx.dust(far, 3);
    for (const [k, P] of Object.entries(PROJ)) {
      if (P.hitscan) hitscan(far.clone(), dn.clone(), { team: 'world', dmg: 0, range: 3, col: P.col, tracerChance: 1, beam: !!P.beam });
      else spawnProjectile(k, far.clone(), dn.clone(), { team: 'world', dmg: 0, speed: 1, life: 0.05 });
    }
  } catch (e) { console.warn('прогрев эффектов', e); }
  globalThis.setTimeout(() => { if (M && g0 != null) M.gain.value = g0; }, 250);   // настоящее время: игра может стоять
}
function warmRoom(done) {
  let fin = false; const go = () => { if (fin) return; fin = true; if (fxWarm && W.projectiles) clearProjectiles(); W.shake = 0; done(); };
  try { warmFx(); } catch (e) { }
  try { const r = W.renderer.compileAsync ? W.renderer.compileAsync(W.scene, W.camera) : null; if (r && r.then) r.then(go, go); else { W.renderer.compile(W.scene, W.camera); go(); } } catch (e) { go(); }
  globalThis.setTimeout(go, 1200);
}
function transition(fn) {
  pendingTransition = fn; fadeTarget = 1;
}
// ---------------------------------------------------------------- бой: зачистка, награды
function checkClear() {
  const R = W.room; if (!R || !R.locked || R.dream) return;
  if (W.enemies.some((e) => !e.dead && !e.removed)) return;
  const c = R.cell;
  if ((c.type === 'arena' || c.type === 'mutator') && c.wave < c.waves) { if (!R.waveT) R.waveT = W.time + 1.8; if (W.time >= R.waveT) { R.waveT = 0; spawnWave(R); } return; }
  R.locked = false; c.cleared = true; openGates(R);
  audio.setIntensity(0.15); director.alert = false;
  W.boss = null; hud.boss(null);
  hud.toast(c.type === 'boss' ? 'Босс повержен' : 'Комната зачищена');
  // обучение: награды за зачистку нет — что выпадает, решает tutorial.js (Двойка V2 — ровно до 600 монет)
  if (W.run.tutorial) { hud.minimap(); return; }
  // награды
  const center = new THREE.Vector3(0, 0.8, 0);
  if (c.type === 'boss') {
    offerCards('ТРОФЕЙ БОССА', cardChoices(W.player.stats.sphereCards));
    spawnPickup('gun', new THREE.Vector3(-1.5, 1.2, 0), { gun: makeLootGun(rollGunDrop()), float: 1.2 });
    for (let i = 0; i < 12; i++) spawnPickup('coin', center.clone(), { value: 6 });
    spawnPickup('hp', center.clone(), { value: 30 });
    // ценное — в тайнике босса
    rewardCrate(new THREE.Vector3(2.2, 0, 1.5), 'boss', []);
    spawnExits(R);
    W.slowT = 1.2;
  } else if (c.type === 'arena' || c.type === 'mutator' || c.type === 'champion' || c.type === 'nest' || c.type === 'hives') {
    spawnPickup('buff', new THREE.Vector3(0, 1.2, 0), { buff: pickTreasureBuff() });
    dropLoot(center, 'any', 10);
  } else if (c.type === 'vault') {
    for (const pr of R.interact) if (pr.lockedTre) pr.lockedTre = false;
  } else {
    const rr = Math.random();
    if (rr < 0.22) spawnPickup('buff', new THREE.Vector3(0, 1.2, 0), { buff: pickTreasureBuff() });
    else if (rr < 0.4) spawnPickup('gun', new THREE.Vector3(0, 1.2, 0), { gun: makeLootGun(rollGunDrop()), float: 1.2 });
    else dropLoot(center, 'any', 6);
  }
  hud.minimap();
}
export function offerCards(title, ids) {
  if (!ids.length) return;
  W.mode = 'cards'; input.unlock();
  audio.syn('card', { f: 440 });
  hud.cards(title, ids, (id) => {
    hud.closeCards(); applyBuff(id);
    const b = BUFF_BY_ID[id]; hud.toast(`${b.ic} ${b.nm}: ${b.ds}`);
    audio.play('jewel', { vol: 0.8 });
    W.mode = 'play'; input.lock($('gl'));
  });
}
// ---------------------------------------------------------------- взаимодействие
function nearestInteract() {
  const p = W.player, R = W.room; if (!p || !R) return null;
  let best = null, bd = 2.0;
  const cand = (pos, info) => { const d = Math.hypot(pos.x - p.pos.x, pos.z - p.pos.z); if (d < bd) { bd = d; best = info; } };
  // Убежище: только станции модулей (верстак, медкресло и прочее — декорация)
  // в Убежище: жильцы (с ними говорят) и станции без жильца
  if (W.run && W.run.hub) {
    if (W.run.departing) return null;
    const busy = new Set((R.residents || []).map((r) => r.st));
    for (const r of R.residents || []) { bd = Math.max(bd, 2.4); cand(r.pos, { npc: r }); }
    for (const s of R.stations || []) if (!busy.has(s.id)) cand(new THREE.Vector3(s.x, 0, s.z), { station: s });
    return best;
  }
  for (const k of W.pickups) if (k.kind === 'gun' || k.kind === 'buff' || k.price) cand(k.pos, { pick: k });
  for (const pr of R.interact) if (pr.def.interact !== 'pedestal' && pr.def.interact !== 'safe' && !pr.used) cand(new THREE.Vector3(pr.x, 0, pr.z), { prop: pr });
  { const L = nearestLoot(p.pos, bd); if (L) { best = { loot: L }; bd = Math.hypot(L.pos.x - p.pos.x, L.pos.z - p.pos.z); } }
  { const v = vendorNear(p.pos); if (v) best = { vendor: v }; }
  for (const ex of R.exits || []) cand(ex.pos, { exit: ex });
  return best;
}
function interactText(it) {
  const S = W.player.stats, coins = W.run.coins, E = '<kbd>[E]</kbd>';
  if (it.npc) return `<kbd>[E]</kbd> <b style="color:#ffd060">${RESIDENTS[it.npc.id] || it.npc.id}</b>`;
  if (it.station) return stationText(it.station.id);
  if (it.pick) {
    const k = it.pick;
    if (k.pedestal && k.pedestal.lockedTre) return 'Сначала зачисти комнату';
    const pr = k.price ? ` за <span style="color:#ffd060">${k.price}</span>${coins < k.price ? ' (не хватает)' : ''}` : '';
    if (k.kind === 'buff') { const b = BUFF_BY_ID[k.buff]; return `${E} ${k.price ? 'Купить' : 'Взять'} ${b.ic} ${b.nm}${pr}<br><span style="color:#c8c0a8">${b.ds}</span>`; }
    if (k.kind === 'gun') { const g = k.gun; const mods = [...(g.affixes || []).map((a) => AFFIXES[a].nm), ...(g.defects || []).map((d) => DEFECTS[d].nm)].join(', '); return `${E} ${k.price ? 'Купить' : 'Взять'} «${GUNS[g.id].nm}»${mods ? ' (' + mods + ')' : ''}${pr}`; }
    if (k.kind === 'repair') return `${E} Купить ремкомплект${pr}`;
  }
  if (it.prop) {
    const t = it.prop.def.interact, z = W.run.zoneIdx;
    if (t === 'vending') return `${E} Торговый автомат`;
    if (t === 'forge') return `${E} Мастерская: ${W.player.gun().defects?.length ? 'убрать дефект' : 'новый аффикс'} стволу за ${150 + z * 50}`;
    if (t === 'augment') return `${E} Станция: улучшение тела за ${200 + z * 60}`;
    if (t === 'altar') return `${E} Алтарь: отдать 15 макс. HP за редкую находку`;
    if (t === 'mystery') return `${E} Загадочный ящик: 200`;
    if (t === 'safe') return `${E} Открыть сейф`;
    if (t === 'terminal') return `${E} Инфотерминал: сводка`;
  }
  if (it.loot) return lootText(it.loot);
  if (it.vendor) return `${E} <b style="color:${it.vendor.def.col}">${it.vendor.def.nm}</b> <span style="color:#c8c0a8">${it.vendor.def.role}</span>`;
  if (it.exit) return it.exit.evac ? `${E} Эвакуироваться <span class="krv">${carriedValue(W.run)}<i class="kr"></i></span>` : `${E} ${ZONES[it.exit.zone].nm}: ${(LINKS[W.zoneId] || {})[it.exit.zone] || ''}`;
  return '';
}
function doInteract(it) {
  const S = W.player.stats, z = W.run.zoneIdx;
  if (it.npc) { emit('npcTalk', it.npc); return; }
  if (it.station) { emit('station', it.station.id); return; }
  const pay = (n) => { if (W.run.coins < n) { audio.play('empty', { vol: 0.6 }); hud.toast('Не хватает монет'); return false; } W.run.coins -= n; audio.play('buy', { vol: 0.8 }); hud.update(); return true; };
  if (it.pick) {
    const k = it.pick;
    if (k.pedestal && k.pedestal.lockedTre) return;
    if (k.price && !pay(k.price)) return;
    if (k.shopItem) k.shopItem.sold = true;
    if (k.slot) W.room.cell.state.taken.add(k.slot);
    if (k.kind === 'repair') { S.repairMax = Math.max(S.repairMax, S.repair + 1); S.repair++; audio.play('repair'); }
    else takePickup(k);
    W.room.group.remove(k.mesh); W.pickups.splice(W.pickups.indexOf(k), 1);
    // ловушка — без подсказки: захлопнулись двери, и так ясно
    if (k.trap) { W.room.locked = true; closeGates(W.room); spawnWave(W.room); W.room.cell.waves = 1; W.room.cell.type = 'trap'; }
    hud.update();
    return;
  }
  if (it.prop) {
    const pr = it.prop, t = pr.def.interact;
    if (t === 'terminal') { openTerminal(pr); return; }
    if (t === 'vending') { openVending(pr); return; }
    if (t === 'forge') { const g = W.player.gun(); if (!pay(150 + z * 50)) return; if (g.defects?.length) { const d = g.defects.pop(); hud.toast(`Убран дефект: ${DEFECTS[d].nm}`); } else { const a = rollAffix(g); if (a) { g.affixes.push(a); hud.toast(`Аффикс «${AFFIXES[a].nm}»: ${AFFIXES[a].ds}`); W.player.equip(W.player.active, true); } else hud.toast('Стволу больше некуда'); } audio.syn('hammer', { vol: 0.8 }); }
    if (t === 'augment') { if (!pay(200 + z * 60)) return; pr.used = true; const pool = ['swift', 'katana', 'carbon', 'flywh', 'vest', 'medkit', 'revive', 'collect'].filter((id) => !W.run.owned[id] || BUFF_BY_ID[id].stack); offerCards('СТАНЦИЯ УЛУЧШЕНИЙ', shuffle(pool).slice(0, 3)); }
    if (t === 'altar') { if (S.maxHp <= 40) { hud.toast('Корпус не выдержит'); return; } S.maxHp -= 15; S.hp = Math.min(S.hp, S.maxHp); pr.used = true; audio.play('dth2', { vol: 0.6 }); const ids = []; for (const b of shuffle(BUFFS.slice())) { if (['epic', 'legend', 'rare'].includes(b.rr) && (!W.run.owned[b.id] || b.stack)) ids.push(b.id); if (ids.length >= 3) break; } offerCards('ЖЕРТВА ПРИНЯТА', ids); }
    if (t === 'mystery') { if (!pay(200)) return; pr.used = true; const top = new THREE.Vector3(pr.x, 1.2, pr.z + 1); if (Math.random() < 0.08) { spawnLoose('teddy', pr.x, 1, pr.z + 1); hud.toast('Мишка. Просто мишка.'); } else spawnPickup('gun', top, { gun: makeLootGun(rollGunDrop()), float: 1.2 }); audio.play('jewel', { vol: 0.8 }); }
    if (t === 'safe') { pr.used = true; for (let i = 0; i < 8; i++) spawnPickup('coin', new THREE.Vector3(pr.x, 1, pr.z), { value: 5 }); audio.syn('metal', { vol: 0.7 }); }
    hud.update(); return;
  }
  if (it.loot) { openInv(it.loot); return; }
  if (it.vendor) { openShop(); return; }
  if (it.exit) {
    const ex = it.exit;
    if (ex.evac) { if (W.run.leaving) return; W.run.leaving = true; endRun(true); return; }
    // затемнение → катсцена перехода → затемнение → новая зона (глубже на одну дорогу). Уже уходим — второй раз не срабатывает
    if (W.run.leaving) return; W.run.leaving = true;
    const from = W.zoneId, to = ex.zone, idx = W.run.zoneIdx + 1;
    W.run.route.push(to);
    zoneTransit(from, to, isEndZone(to, W.run.route) ? 'КОНЕЦ ДОРОГИ' : `ЗОНА ${W.run.route.length}`, () => startZone(idx));
  }
}
function takeGun(g) {
  const p = W.player; const isE = PROJ[GUNS[g.id].proj].electro;
  let slot = isE ? 'electro' : !p.slots.secondary ? 'secondary' : (p.active === 'electro' ? 'primary' : p.active);
  const old = p.slots[slot];
  p.slots[slot] = g; p.equip(slot);
  if (old && !old.base) {
    const it = { uid: newUid(), id: 'gun', gun: old.id, mods: { affixes: old.affixes || [], defects: old.defects || [] }, x: 0, y: 0, r: 0 };
    if (W.run.inv && autoPlace(W.run.inv.backpack, it)) hud.toast(`«${GUNS[old.id].nm}» убран в рюкзак`);
    else spawnPickup('gun', p.pos.clone().add(new THREE.Vector3(0, 1, 0)).addScaledVector(p.forward(), -0.8), { gun: old, float: 1.0 });
  }
  { const tags = [...g.affixes.map((a) => AFFIXES[a].nm), ...g.defects.map((d) => DEFECTS[d].nm)]; hud.toast(`«${GUNS[g.id].nm}»` + (tags.length ? ': ' + tags.join(', ') : '')); }
}
// ---------------------------------------------------------------- хуки
function wireHooks() {
  const H = W.hooks;
  H.hud = () => hud.update();
  H.healFromInv = () => healFromInv();
  H.buffs = () => hud.buffs();
  H.toast = (t) => hud.toast(t);
  H.subtitle = (who, l) => hud.subtitle(who, l);
  H.hurtDir = (d) => hud.hurtDir(d);
  H.takeGun = (g) => takeGun(g);
  H.combatStart = () => audio.setIntensity(0.75);
  H.noise = (pos, r) => { for (const e of W.enemies) if (!e.dead && e.hear) e.hear(pos, r); };
  H.enemyHit = (e, dm, o) => { if (!o || o.source !== W.player) { if (!(o && o.team === 'player')) { } } hud.hit(false); if (o && o.point) hud.dmgNum(o.point, dm, o.crit); };
  H.enemyKilled = (e, o) => {
    W.run.kills++; hud.hit(true);
    const S = W.player.stats;
    if (S.lifesteal) W.player.heal(S.lifesteal);
    W.player.streak++; W.player.streakT = 3;
    if (S.flywheel) { W.player.flywheel = Math.min(3, (W.player.flywheel || 0) + 1); clearTimeout(W.player._fwT); W.player._fwT = setTimeout(() => (W.player.flywheel = 0), 4000); }
    if (!e.isBoss && !e.isNest && !e.noDrop) dropLoot(e.chestPos(), 'any', e.def.coins || 4);
    if (e.onKilled) e.onKilled(e);   // обучение: свой лут (Двойка V2 — монеты на 600)
    // элитные андроиды изредка оставляют детали — это уже хабар
    if (e.elite && !e.isBoss && Math.random() < 0.5) addBody(e);
    const g = W.player.gun(); if (g && (g.affixes || []).includes('vamp') && Math.random() < 0.5) spawnPickup('hp', e.chestPos(), { value: 6 });
    W.hitstop = 0.04;
  };
  // катсцена после боя (спасение в обучении): с поля убрать всех — враги и босс (у Boss нет remove), их ловушки, пули, обломки
  H.clearFight = () => {
    for (const e of W.enemies) { try { if (e.remove) e.remove(); else { if (e.group && e.group.parent) e.group.parent.remove(e.group); if (e.rig && e.rig.dispose) e.rig.dispose(); if (e.laser) W.scene.remove(e.laser); e.removed = true; } } catch (er) { console.warn('clearFight', er); } }
    W.enemies = []; W.boss = null; hud.boss(null);
    for (const h of W.hazards) { try { h.dispose && h.dispose(); } catch (er) { } } W.hazards = [];
    clearProjectiles(); clearGibs(); director.alert = false;
    if (W.room) W.room.calm = true;   // запоздалые волны (таймеры) — сразу прочь, см. update
  };
  H.playerDied = () => setTimeout(() => (W.run && W.run.tutorial ? emit('tutorialDied') : endRun(false)), 1800);   // обучение — дальше катсцена, рейд не засчитывается
  H.bossKilled = (b) => { setTimeout(() => music.play(W.zoneId), 3500); W.slowT = 1.5; audio.setIntensity(0.1); W.run.bosses = (W.run.bosses || 0) + 1; emit('storyBoss', b); };
  H.playerHurt = (d) => { if (W.run) W.run.dmgTaken = (W.run.dmgTaken || 0) + d; };
  H.lootFromProp = (c, kind) => dropLoot(c, kind, kind === 'any' ? 3 : 0);
  // подмога (Четвёрка V2 зовёт, когда своих мало); в обучении её нет
  H.reinforce = (n) => { const R = W.room; if (!R || (W.run && W.run.tutorial)) return; for (let i = 0; i < n; i++) { const doors = [0, 1, 2, 3].filter((s) => R.cell.doors[s]); const s = pick(doors.length ? doors : [0]); const D = doorAt(R, s, 1.5), pos = new THREE.Vector3(D.x, 0, D.z); const e = spawnEnemy(pick(['Relay', 'Relay', 'Warden']), pos, { aware: true }); e.notice(W.player.pos, true); } };
  H.bossSummon = (b, type, n) => { for (let i = 0; i < n; i++) { const pos = b.pos.clone().add(new THREE.Vector3(rand(-3, 3), 0, rand(-3, 3))); pos.x = clamp(pos.x, -W.room.hw + 1, W.room.hw - 1); pos.z = clamp(pos.z, -W.room.hd + 1, W.room.hd - 1); const e = spawnEnemy(type, pos, { aware: true, hpMul: 0.7 }); e.notice(W.player.pos, true); W.fx.smoke(pos.clone().setY(.5), 5); } };
  H.bossRaise = (b, n) => { const corpses = W.enemies.filter((e) => e.dead && e.rig && !e.removed && !e.isBoss); for (let i = 0; i < n; i++) { const c = corpses[i]; const pos = c ? c.pos.clone() : W.nav.randomFree(W.player.pos, 6); if (c) c.remove(); const e = spawnEnemy(c ? c.type : 'Splice', pos, { aware: true, hpMul: 0.6 }); e.notice(W.player.pos, true); W.fx.emit(pos.x, 0.5, pos.z, 25, { col: 0xb080ff, speed: 2, life: .8, size: .08, grav: -2 }); } };
  H.architectWalls = (b, n) => { for (let i = 0; i < n; i++) { const at = W.nav.randomFree(W.player.pos, 3.5); if (at.distanceTo(W.player.pos) < 2.5) continue; raiseWall(at, Math.random() < 0.5 ? 0 : Math.PI / 2); } };
  H.spawnQuartet = (boss, kinds) => { const R = W.room; boss.quartet = kinds.map((k, i) => { const a = i / 4 * Math.PI * 2; const e = spawnEnemy(k, new THREE.Vector3(Math.cos(a) * R.hw * 0.5, 0, Math.sin(a) * R.hd * 0.5 - 2), { aware: true, hpMul: 3.2 }); e.notice(W.player.pos, true); return e; }); boss.quartetMax = boss.quartet.reduce((s, m) => s + m.maxHp, 0); };
  H.dropPropAt = (id, c) => { spawnLoose(id, c.x, 0.5, c.z); };
  H.spawnAt = (type, pos, o = {}) => { const e = spawnEnemy(type, pos, { aware: true, ...o }); e.notice(W.player.pos, true); W.fx.smoke(pos.clone().setY(0.6), 4); };
  H.propDamaged = (pr, dir) => onPropDamaged(pr, dir);
  H.propDestroyed = (pr, dir) => onPropDestroyed(pr, dir);
  H.shotRay = (o, d) => onShotRay(o, d);
  H.explosion = (c, r) => {
    const R = W.room; if (!R) return;
    for (const f of R.fragile) {
      if (f.open) continue;
      if (Math.hypot(c.x - f.x, c.z - f.z) < r + 1.4) {
        f.open = true; R.group.remove(f.mesh); W.phys.removeBody(f.col.body, f.col.collider);
        R.cell.secretOpen = R.cell.secretOpen || []; R.cell.secretOpen[f.side] = true; R.cell.doors[f.side] = true;
        const nb = W.floor.cells.get(W.floor.key(R.cell.x + DIRS[f.side][0], R.cell.y + DIRS[f.side][1])); if (nb) nb.mapped = true;
        hud.toast('Тайник!'); audio.play('jewel', { vol: 0.9 }); W.fx.dust(new THREE.Vector3(f.x, 1, f.z), 30, 0xa8a49a);
        hud.minimap();
      }
    }
  };
}
// боевой модуль ДРЁМЫ: стена вырастает из пола
function raiseWall(at, ry) {
  const R = W.room;
  const m = new THREE.Mesh(new THREE.BoxGeometry(3, 2.4, 0.4), mat('concrete', 0xd8c890));
  m.position.set(at.x, -1.2, at.z); m.rotation.y = ry; R.group.add(m);
  let t = 0; const col = W.phys.staticBox(at.x, 1.2, at.z, ry ? 0.2 : 1.5, 1.2, ry ? 1.5 : 0.2);
  W.fx.dust(at.clone().setY(.3), 20); audio.syn('concrete', { pos: at, vol: 1 });
  W.hazards.push({ t: 0, update(dt) { this.t += dt; m.position.y = Math.min(1.2, -1.2 + this.t * 6); if (this.t > 9) { m.position.y -= dt * 4; if (this.t > 9.7) { this.done = true; } } }, dispose() { R.group.remove(m); try { W.phys.removeBody(col.body, col.collider); } catch (e) { } } });
}
// ---------------------------------------------------------------- кадр
// отладка: W.prof = {} — сколько мс уходит на части кадра; итог кадра и пики собирает main.js (loop)
let _pt = 0;
const pm = (k) => { const P = W.prof; if (!P) return; const t = performance.now(); P.cur[k] = (P.cur[k] || 0) + t - _pt; _pt = t; };
export function update(dt) {
  if (W.prof) { W.prof.cur = {}; _pt = performance.now(); }
  if (fadeTarget !== fade) { fade = clamp(fade + Math.sign(fadeTarget - fade) * dt * 6, 0, 1); if (fade >= 1 && pendingTransition) { const f = pendingTransition; pendingTransition = null; f(); warmRoom(() => { if (!pendingTransition) fadeTarget = 0; }); } }
  W.post.uniforms.uFade.value = fade;
  if (W.run && W.run.hub && W.room && W.room.trains && W.mode !== 'pause') updateTrains(dt);
  if (W.mode === 'cut') { updateCut(dt); return; }
  // кино (сцены, катсцены) и редактор катсцен: персонажи живут, камерой правит сцена или редактор
  if (W.mode === 'cine' || W.mode === 'edit') {
    updateVendor(dt);
    const p = W.player, wk = p ? p.cutWalk || 0 : 0;   // катсцена: Санко идёт (доля скорости бега) или держит позу
    if (p) { p.faceTick(dt); if (!p.dead) p.rig.locomotion(dt, wk, 0, wk * 5, { pose: wk ? undefined : p.cutPose && p.rig.actions[p.cutPose] ? p.cutPose : p.talk > 0 && p.rig.actions.Talk ? 'Talk' : undefined }); p.rig.update(dt); if (p.life && p._unarmed && !p.dead) p.life.update(dt, { talking: p.talk > 0, listening: p.talk <= 0, work: false, still: !wk }); if (!p.dead && W.cineLook) p.rig.headLook(W.cineLook, 0.9, 1.1); }
    // босс в кадре: дышит; актёр катсцены — идёт (cutWalk) и смотрит (lookTarget)
    const b = W.boss; if (b && !b.dead && b.vel && b.animate) { const bw = b.cut ? b.cutWalk || 0 : 0, f = b.forward(); b.vel.set(f.x * bw * 4, 0, f.z * bw * 4); b.animate(dt); if (b.lookTarget && b.rig) b.rig.headLook(b.lookTarget, 0.9, 1.1); }
    if (W.mode === 'cine' && W.cineTick) W.cineTick(dt);
    if (W.mode === 'edit' && W.editTick) W.editTick(dt);
    W.post.uniforms.uHurt.value = 0; W.post.uniforms.uLow.value = 0;   // красная кайма боя в кадре не нужна
    updateMist(dt, W.camera); updateSky(dt, W.camera); W.fx.update(dt, W.camera); W.time += dt; PS1.uniforms.uTime.value = W.time;
    return;
  }
  if (W.mode === 'shop') { updateMist(dt, W.camera); updateSky(dt, W.camera); updateShop(dt); W.fx.update(dt, W.camera); PS1.uniforms.uTime.value = (W.time += dt * 0.0); return; }
  if (W.mode !== 'play') return;
  if (W.room && W.room.cutZones && W.hooks.cutZones) W.hooks.cutZones();
  if (W.run && W.run.tutorial && W.hooks.tutorialTick) W.hooks.tutorialTick(dt);   // подсказки обучения (tutorial.js)
  // замедление после босса / хитстоп
  let sdt = dt;
  if (W.slowT > 0) { W.slowT -= dt; sdt *= 0.35; }
  if (W.hitstop > 0) { W.hitstop -= dt; sdt *= 0.1; }
  W.post.uniforms.uSlow.value = W.slowT > 0 ? 0.6 : 0;
  W.time += sdt; W.gtime += sdt;
  runTimers(); pm('timers');
  const p = W.player;
  if (input.pressed('inv') && !p.dead) { openInv(null); return; }   // в Убежище — тоже инвентарь Санко (склад — только у станции «Склад»)
  if (input.pressed('reload')) autoAmmo();
  // патроны: меньше 10 в запасе — пачка из инвентаря распечатывается сама
  if (!W.run.hub && p.stats.ammo < 10 && W.time - (W._amT || 0) > 0.5) { W._amT = W.time; autoAmmo(10); }
  updateLootFx(W.time);
  updateVendor(sdt);
  pm('misc'); p.update(sdt); pm('player');
  p.updateCamera(W.camera, dt);
  updateMist(sdt, W.camera); updateSky(sdt, W.camera); pm('sky');
  if (W.debugCam) { W.camera.position.copy(W.debugCam.pos); W.camera.lookAt(W.debugCam.target); }
  director.update(sdt); pm('director');
  // после боя (катсцена спасения) комната «спокойна»: запоздалые волны по таймерам сразу убираются
  if (W.room && W.room.calm && W.enemies.length) W.hooks.clearFight();
  for (let i = W.enemies.length - 1; i >= 0; i--) { const e = W.enemies[i]; e.update(sdt); if (e.removed) W.enemies.splice(i, 1); }
  pm('enemies'); updateGimmicks(sdt); pm('gimmicks');
  updateProjectiles(sdt); pm('projectiles');
  for (let i = W.hazards.length - 1; i >= 0; i--) { const h = W.hazards[i]; h.update(sdt); if (h.done) { h.dispose && h.dispose(); W.hazards.splice(i, 1); } }
  pm('hazards'); W.phys.step(sdt, onContactForce); pm('physics');
  updatePickups(sdt); pm('pickups');
  W.fx.update(sdt, W.camera); pm('fx');
  // свет: мерцание
  if (W.room.lightCands && W.room.lightCands.length > W.room.poolN && W.time - W.room.lightT > 0.25) { W.room.lightT = W.time; assignLights(W.room); }
  for (const l of W.room.activeLights || []) {
    if (!l.light) continue;
    if (l.dead || (l.prop && !l.prop.alive)) { l.light.intensity = 0; continue; }
    if (l.k < 1) { l.k = Math.min(1, l.k + dt * 3); if (!l.flicker) l.light.intensity = l.base * l.k; }
    if (l.flicker) l.light.intensity = l.base * l.k * (Math.random() < 0.06 ? 0.1 : 0.85 + Math.random() * 0.3);
    if (l.prop && l.prop.obj && l.prop.rec) { const pp = l.prop.obj.position; l.light.position.set(pp.x, pp.y + (l.y - l.prop.y) * 0.6, pp.z); }
  }
  // фонарик
  { const fl = W.flashlight, on = W.room.dark && !p.dead; fl.intensity += ((on ? 30 : 0) - fl.intensity) * Math.min(1, dt * 6); if (fl.intensity > 0.05) { fl.position.copy(p.headPos()).add(new THREE.Vector3(0, 0.1, 0)).addScaledVector(p.forward(), 0.3); if (W.aimPoint) fl.target.position.copy(W.aimPoint); } }
  // огонь реквизита
  for (const pr of W.room.props) if (pr.fire && pr.alive && Math.random() < 0.6) W.fx.fire(new THREE.Vector3(pr.x + rand(-.15, .15), (pr.def.h || .5) + 0.1, pr.z + rand(-.15, .15)), 1);
  // вода
  for (const m of W.room.waterAnim || []) if (m.material.map) m.material.map.offset.x = (W.time * 0.03) % 1;
  // эскалаторы: ступени сдвигаются на одну по кругу
  for (const e of W.room.escalators || []) { const f = (W.time * e.speed) % 1; e.mesh.position.set(e.dx * f, e.dy * f, e.dz * f); }
  // крыши
  for (const rf of W.room.roofs || []) { const inside = Math.abs(p.pos.x - rf.x) < rf.w / 2 && Math.abs(p.pos.z - rf.z) < rf.d / 2 && (rf.y == null || p.pos.y < rf.y - 0.3); for (const m of rf.meshes) m.visible = !inside; }   // было «!inside || rf.keep && false» — давало undefined, и крыша не пряталась
  // выходы мерцают
  for (const ex of W.room.exits || []) if (ex.glow) ex.glow.material.opacity = 0.35 + Math.sin(W.time * 3) * 0.12;
  // ворота
  for (const g of W.room.gates || []) { const target = g.open ? 1 : 0; g.t += (target - g.t) * Math.min(1, dt * 4); gateAnim(g, W.time); }
  pm('room'); checkClear(); checkDoors(); pm('clear');
  // взаимодействие
  const it = nearestInteract();
  hud.prompt(it ? interactText(it) : null);
  if (it && input.pressed('use') && !p.aiming) doInteract(it);
  // HUD
  if (W.boss) hud.boss(W.boss);
  const ae = W.enemies.find((e) => !e.dead && e.hitbox && (() => { const hb = e.hitbox(); if (!hb) return false; const c = hb.caps[0][1]; return W.aimPoint && c.distanceTo(W.aimPoint) < 0.8; })());
  hud.xhair(!!ae);
  {
    const g = p.gun();
    if (g) {
      const d = GUNS[g.id], P = PROJ[d.proj], S = p.stats;
      const sp = d.spread * S.spreadMul * (p.aimBlend > 0.5 ? 0.6 : 1) * (p.speedNow > 2 && !S.runGun ? 1.5 : 1) + (p.recoil || 0) * 0.02;
      hud.reticle({ gun: g.id, mag: d.mag > 0 ? effMag(S, g) : 0, loaded: g.loaded, reserve: S.ammo, reserveMax: P.electro ? 0 : S.ammoMax,
        reloadK: g.reloading ? 1 - g.reloadT / Math.max(0.01, effReload(S, g)) : null, spread: sp, electro: !!P.electro });
    }
  }
  if (input.pressed('map')) hud.toggleMap();
  // эстакада или мост: упала с настила (толчок, баг) — назад на вход, вниз ходить незачем
  if (W.room.deckMask && p.pos.y < -1.5 && !p.dead) p.enterRoom(W.room.entry.clone(), p.yaw);
  W.post.uniforms.uHurt.value = Math.max(0, p.hurtT) * 1.6;
  W.post.uniforms.uLow.value = clamp(1 - p.stats.hp / (p.stats.maxHp * 0.35), 0, 1);
  if (p.stats.hp < p.stats.maxHp * 0.3 && !p.dead) { W._hb = (W._hb || 0) - dt; if (W._hb <= 0) { W._hb = 0.5 + p.stats.hp / p.stats.maxHp * 2; audio.syn('heart', { vol: 0.7 }); } }
  if (!W._hudT || W.time - W._hudT > 0.12) { W._hudT = W.time; hud.update(); }
  PS1.uniforms.uTime.value = W.time;
}
// небо — к камере прямо перед кадром: камеру могли сдвинуть после обновления (отладка, катсцены)
export function render() { if (W.cut) W.post.render(W.cut.scene, W.cut.cam); else { updateSky(0, W.camera); W.post.render(W.scene, W.camera); } }
// ---------------------------------------------------------------- конец
export function endRun(win) {
  if (W.mode === 'dead') return;
  W.mode = 'dead'; input.unlock();
  music.setEmitters(null); W.radioKey = null;   // экран итогов — музыка уже не из радио комнаты
  const r = W.run, m = loadRaid();
  // тест из редактора: сохранение не трогаем, просто начинаем заново
  if (W.test) { hud.toast(win ? 'Тест пройден' : 'Тест: погибла', 2500); globalThis.setTimeout(() => location.reload(), 2200); return; }
  const res = settleRaid(m, r, win, W.player ? W.player.slots : {});
  hud.show(false);
  audio.setIntensity(0.05);
  emit('raidResult', res, win, r);
}
export function setMode(m) { W.mode = m; }
