// Оркестр: забег, зоны, комнаты, двери, бой, награды, взаимодействия.
import { tickSignal, quietSignal } from './signal.js';
import { RELEASE } from './build.js';
import * as THREE from 'three';
import { W, emit, runTimers } from './state.js';
import { PS1, PS1Post, mat, tessellate } from './ps1.js';
import { Physics, GROUPS, FINE_CAM } from './physics.js';
import { FX } from './fx.js';
import { Fabricator } from './fabricator.js';
import { audio } from './audio.js';
import { input } from './input.js';
import { hud } from './hud.js';
import { ZONES, LINKS, HUB_ZONE } from './zones.js';
import { STATION, depthOf, nextZones, isEndZone, pointOf, findPoint, winPoint, trialDone, parkingFee } from './nav.js';
import { clearGibs } from './gibs.js';
import { generateFloor, generateHighway, DIRS, OPP, COMBAT_TYPES } from './floorgen.js';
import { setupRanges, resetRange } from './range.js';
import { riverFoam } from './riverfork.js';
import { RoomBuilder, realizeRoom, spawnProp, doorAt, CELL } from './room.js';
import { gateMesh, gateAnim, gateStyle } from './gates.js';
import { placeMark, tickMarks, MARK_OF_ROOM, FAMILY } from './doormarks.js';
import { layoutRoom, recordRoom } from './layouts.js';
import { Nav, director } from './ai.js';
import { Enemy, ENEMY_DEFS } from './enemies.js';
import { combatPlan } from './v2.js';
import { arriveGroup } from './arrivals.js';
import { Boss, BOSSES } from './bosses.js';
import { Player, baseStats } from './player.js';
import { freeSkins } from './character.js';
import { GUNS, PROJ, newGun, gunPrice, rollAffix, gunModel, AFFIXES, DEFECTS, effMag, effReload } from './weapons.js';
import { updateProjectiles, clearProjectiles, explode, onContactForce, damageProp, destroyProp, spawnLoose, spawnProjectile, hitscan } from './combat.js';
import { BUFFS, BUFF_BY_ID, applyBuff, pickTreasureBuff, cardChoices, shopPrice, spawnPickup, updatePickups, takePickup, dropLoot, rollGunDrop, makeLootGun, loadMeta, saveMeta, META_PERKS } from './roguelite.js';
import { labelTex } from './textures.js';
import { PROPS } from './props.js';
import { gunToItem, loadRaid, saveRaid, combatXP, settleRoomXP, applyLoadout, settleRaid, carriedValue } from './raid.js';
import { hubState, MOD, modLv, hasRes, HUB_NPC, RESIDENTS } from './hideout.js';
import { squadFor, alliesEnter, alliesLeave, updateAllies, aimedAlly, healTick, talkAlly, HEAL_HOLD } from './companions.js';
import { depotDoc } from './lay_depot.js';
import { buildTrain, carMesh, movingLoop, horn, brakes, chime, trainCollider, stopTrainLoops } from './gimmicks.js';
import { planFloor } from './layouts.js';
import { garageFits, pickFloorTpl, floorFromTpl, TPL, roomTpl, doorFits, rotSide } from './tpl.js';
import { prepCell } from './floorgen.js';
import { ASSETS } from './assets.js';
import { beginHack, endHack, canHack } from './multitool.js';
import { MULTITOOL_SECONDS, startChallenge, chooseHack, lockOrder } from './hackgames.js';
import { placeDevices, setupLocks, updateLocks } from './locks.js';
import { tickBar, positionQuickItem } from './hotbar.js';
import { terminal, clearAccess, accessTick } from './access.js';
import { useShortcut, explodeLocks, syncNetwork, hackTarget, hackOptions, advanceHack, finishHackLoot, starterCase, setupContainers, addBody, rewardCrate, openInv, updateLootFx, healFromInv, healItemFor, healAllyWith, kickLoot, lootPropGone } from './raidinv.js';
import { dropItem, setupFloor, updateFloor, floorTarget, floorInteract, floorPropGone, disposeFloor } from './floorloot.js';   // вещи на полу, выноска, зоны лута
import { newUid, autoPlace, grid } from './loot.js';
import { spawnVendor, spawnResident, hangakuAtBar, updateVendor, vendorNear, openShop, updateShop, openVending } from './shop.js';
import { playTransit, updateCut, transitTitle } from './cutscene.js';
import { initMist, applyMist, updateMist } from './fogfx.js';
import { initEnv, updateEnv } from './envfx.js';
import { updateClub } from './club.js';
import { tickFresh } from './fresh.js';   // бонусы свежих напитков бара: таймер минуты
import { spawnCrowd, barmanNear } from './crowd.js';   // клуб: посетители и бармен   // светомузыка клуба INSOMNIA: экраны, танцпол, эквалайзер по басу
import { resetBlade } from './blade.js';
import { initOffice, updateOffice } from './office.js';
import { initSky, applySky, updateSky } from './sky.js';
import { music } from './music.js';
import { openTerminal, openEvac as openEvacDialog } from './terminal.js';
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
  W.camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 140); FINE_CAM.cam = W.camera;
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
  const slots = { electro:null, primary:null, secondary:null };
  // снаряжение со склада: стволы, импланты, припасы. Обучающий рейд — с пустыми руками, склад не трогаем
  if (o.tutorial) {
    const cp = !W.storyPreview && meta.story?.prologue;
    W.run.inv = cp?.inv || { backpack:grid(5,3), pockets:grid(4,1), secure:grid(0,0), rig:grid(2,1) };
    for(const g of Object.values(cp?.slots||{})) if(g && !g.base) {
      const it=gunToItem(g), bag=W.run.inv.backpack;
      if(!autoPlace(bag,it)) { bag.h+=2; autoPlace(bag,it); }
    }
    W.run.implants=[]; W.run.startValue=0;
    W.run.lesson={panorama:o.panorama,bar:cp?.bar||[],terminal:!!cp?.terminal,sluice:!!cp?.sluice,room:cp?.room,coins:cp?.coins||0};
    W.run.coins=W.run.lesson.coins;
    meta.sankoSkills={...cp?.skills}; meta.sankoXP=cp?.xp||0;
    if(cp?.bombs>0) {
      const grenade={id:'grenade',uid:newUid(),n:cp.bombs};
      if(![W.run.inv.pockets,W.run.inv.backpack].some(G=>autoPlace(G,grenade))) W.run.issue=[grenade];
    }
    st.repair=0;
  } else W.run.used = applyLoadout(meta, st, slots, W.run);
  if(!o.tutorial)st.issueAmmo();   // патроны — стеками в инвентаре (ammo.js): добрать до выданного запаса
  dropHero(W.player);
  W.player = new Player(st, slots);
  // спутница (companions.js): та, кого Санко позвала в Убежище; в обучении — одна
  W.allies = o.tutorial ? [] : squadFor(meta).filter((a) => hasRes(meta, a.id));
  // из Убежища — катсцена выезда по тоннелю, как переход между зонами
  const stn = STATION[o.station], z0 = W.run.zoneIdx;
  if (o.fromHub) zoneTransit(HUB_ZONE, start, stn ? 'ВЫСАДКА · ' + (stn.tt || stn.nm).toUpperCase() : 'ЗОНА 1', () => startZone(z0), true);
  else startZone(z0);
  if (meta.unlocked.includes('start_card') && !o.tutorial) setTimeout(() => offerCards('ПОДАРОК СУДЬБЫ', cardChoices(3)), 900);
  W.run.keepTimers = true;
}
// прежняя героиня (рейд или депо закончились): у каждой новой своя приставка с экраном-канвасом, старый экран освободить
function dropHero(p) {
  if (!p) return;
  freeSkins(p.group);
  if (p.console) p.console.traverse((o) => { if (o.material && o.material.map) o.material.map.dispose(); });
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
  W.floor = W.run.tutorial ? tutorialFloor() : W.test && W.test.room && first ? testFloor(zid, W.test) : ft ? floorFromTpl(ft) : z.linear ? generateHighway(idx) : generateFloor(idx, { office: zid === 'office', big: (zid === 'forest' || zid === 'town') ? 3 : z.outdoor ? 2 : 0 });
  if (!W.run.tutorial && !(W.test && W.test.room)) oneLavka(W.floor, zid);
  // точка высадки зоны — своя комната на этаже; приехала поездом к этой точке — с неё рейд и начинается
  if (!W.run.tutorial && !(W.test && W.test.room)) { const st = STATION[W.run.station]; placePoint(W.floor, zid, first && !!st && st.zone === zid); }
  // конец дороги (дальше дорог нет): у босса — финальный бой и только эвакуация
  W.run.endZone = !W.run.tutorial && isEndZone(zid, R);
  if (W.run.endZone) for (const c of W.floor.cells.values()) if (c.type === 'boss') c.final = true;
  planFloor(W.floor, zid);
  // One roll for the entire raid, including revisits to town via another floor.
  if(!W.run.tutorial && pointOf(zid)?.id==='club')W.run.hangakuPresent ??= Math.random()<.75;
  director.reset(idx);
  audio.startAmbience(z.amb_); music.play(zid); audio.setIntensity(0.15);
  const start = W.floor.cells.get(W.floor.key(W.floor.start.x, W.floor.start.y));
  hud.zone(); if(!W.run.tutorial)hud.toast(`${z.nm} · ${z.sub}`, 3500);
  // Система навигации: точку высадки открывает не сама зона, а её комната и решённая там дилемма (pointRoom, bossYield)
  const checkpoint = W.run.tutorial && [...W.floor.cells.values()].find(c=>c.tplName===(W.run.lesson.room==='pro_cistern'?'pro_tracks':W.run.lesson.room));
  if (W.run.lesson?.panorama && (!checkpoint || checkpoint===start) && roomTpl('town','tut_1')) {
    const view=testFloor('town',{room:'tut_1'});
    planFloor(view,zid);
    const cell=view.cells.get(view.key(5,5));
    cell.panorama=true;
    // Keep the original editor map intact. Extend the highway past the camera's far plane.
    const t=cell.tpl.t;
    const items=t.items.filter(o=>!(o.id==='neon_frame' && o.z===-61)).map(o=>{
      if(o.k!=='road'||o.profile!=='highway')return o;
      const pts=o.pts.map(([x,z])=>[x,z+o.z>=120?z+160:z]);
      return {...o,pts};
    });
    cell.tpl={...cell.tpl,t:{...t,items}};
    loadRoom(cell,null);
    W.run.rooms--;
    return;
  }
  loadRoom(checkpoint || start, checkpoint && checkpoint!==start ? 0 : null, first && !W.run.tutorial);
}
// Точка высадки (nav.js): на этаже зоны — комната типа «Точка высадки». Приехала поездом к этой точке — это первая комната
// рейда; пришла пешком — одна из обычных комнат в стороне от старта. На ручном этаже из редактора — та, что там поставлена
function placePoint(floor, zid, atStart) {
  const s = pointOf(zid); if (!s) return;
  const cells = [...floor.cells.values()], mark = (c) => { c.pointSign = s.sign || ''; c.pointId = s.id; };
  const own = cells.filter((c) => c.type === 'point');
  if (own.length && !atStart) { own.forEach(mark); return; }
  if (atStart) {
    // точка на этаже одна: ею становится старт
    for (const c of own) { c.type = 'normal'; delete c.tplName; prepCell(c); }
    const c = floor.cells.get(floor.key(floor.start.x, floor.start.y)); if (!c) return;
    c.type = 'point'; delete c.tplName; mark(c);
    if (!floor.linear) { c.w = Math.max(c.w, 18); c.d = Math.max(c.d, 18); }
    return;
  }
  // обычная комната подальше от старта; нет такой — любая обычная, кроме самого старта
  const base = (c) => ['normal', 'lshape', 'tshape', 'cross', 'colonnade'].includes(c.type) && !c.tplName && !c.hwCross;
  let pool = cells.filter((c) => base(c) && !c.big && (c.dist == null || c.dist >= 2));
  if (!pool.length) pool = cells.filter((c) => base(c) && c.dist !== 0);
  if (s.id === 'garage') {
    const available = cells.filter(c => !c.tplName && !c.hwCross && c.dist !== 0 && COMBAT_TYPES.has(c.type) && c.type !== 'boss');
    const compatible = available.filter(c => garageFits(c, floor));
    const ordinary = compatible.filter(base);
    if (compatible.length) pool = ordinary.length ? ordinary : compatible;
    else if (!pool.length) pool = available;
  }
  if (!pool.length) return;
  // поменьше дверей: место в стороне от главного хода
  const few = pool.filter((c) => c.doors.filter(Boolean).length <= 2);
  const c = pick(few.length ? few : pool), w = c.w, d = c.d;
  c.type = 'point'; delete c.big; prepCell(c); mark(c);
  // шоссе: размеры клеток под полосы трассы
  if (floor.linear) { c.w = w; c.d = d; }
}
// комната точки высадки: зашла — место найдено; дилемма «бой» не решена — мини-босс, двери на замке.
// Дилемма «сюжет» решается в разговоре или правиле (действие point:ID, storydata.js). В тесте из редактора мета не пишется
function pointRoom(room) {
  const s = room.point; if (!s || W.run.tutorial) return false;
  if (!W.test) { const mm = loadRaid(); if (findPoint(mm, s)) { saveRaid(mm); W.run.meta = mm; if (!s.trial) hud.toast(`Новая точка высадки: ${s.nm}`, 5000); } }
  const done = pointWon();
  if (s.trial?.kind === 'parking') {
    const meter = room.interact.find(p => p.def.interact === 'parking');
    if (meter) meter.used = done;
  }
  if (s.trial && s.trial.kind === 'fight' && !done) {
    room.cell.cleared = false; room.locked = true;
    spawnBoss(room, s.trial.boss); spawnRoomStuff(room);
    return true;
  }
  return false;
}
// служебный ход из точки высадки открыт, когда её дилемма решена
function pointWon() {
  const R = W.room, s = R && R.point; if (!s) return false;
  if (s.id==='club' && W.run.meta?.story?.flags?.replayHangaku) return false;
  return !s.trial || !!R.cell.trialWon || (!W.test && trialDone(W.run.meta, s));
}

// ---------------------------------------------------------------- Убежище (главное меню)
// Депо метро — одна комната без врагов и дверей; станции модулей — точки взаимодействия.
// o.pos / o.yaw — вернуть героиню туда, где стояла (после улучшения депо пересобирается).
let wakeStart=null;
export function enterHideout(o = {}) {
  if (W.room) disposeRoom();
  useRandom();
  const meta = loadRaid(); hubState(meta); saveRaid(meta);
  W.run = { hub: true, route: [HUB_ZONE], zoneIdx: 1, coins: 0, owned: {}, kills: 0, rooms: 0, bosses: 0, dmgTaken: 0, t0: performance.now(), meta };
  const st = baseStats(), slots = { electro:null, primary:null, secondary:null };
  applyLoadout(meta, st, slots, W.run);   // героиня в том, что возьмёт в рейд
  dropHero(W.player);
  W.player = new Player(st, slots);
  W.allies = [];   // дома спутница — жилица (spawnResident)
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
    else if (s) spawnResident(W.room, { x: s.x, y: s.y, z: s.z, rot: s.rot || 0, model, id, st: stId });
    else if (!stId && W.nav) {
      // своей станции нет (спутница): свободная клетка рядом со Скупкой, иначе — середина депо
      const j = stOf('junk'), [ci, cj] = W.nav.nearestFree(...W.nav.cell((j?.x || 0) + (j ? 3 : 0), j ? j.z + 2.5 : 0)), c = W.nav.center(ci, cj);
      spawnResident(W.room, { x: c.x, z: c.z, rot: Math.PI, model, id, st: null });
    }
  }
  // после неудачного рейда — очнулась у Дока
  const docHere = hasRes(meta, 'doc') && modLv(meta, 'repair') >= 1 && stOf('repair');   // Док собирает Санко, когда Ремонт корпусов построен; до того — Шустрила
  if (o.revive && docHere) { const s = stOf('repair'); W.player.enterRoom(new THREE.Vector3(s.x, 0, s.z - 1.2), 0); W.player.camPos.set(s.x, 1.7, s.z - 3.7); hud.toast('Док собрала Санко заново. Всё, что было при себе, осталось в рейде.', 5000); }
  else if (o.revive || o.at) {
    const s = stOf(o.at || 'junk');
    if (s) { W.player.enterRoom(new THREE.Vector3(s.x, 0, s.z + 1.4), Math.PI); W.player.camPos.set(s.x, 1.7, s.z + 3.9); }   // лицом к Шустриле (она за станцией, к −z)
    if (o.revive) hud.toast('Шустрила снова вытащила Санко. Всё, что было при себе, осталось в рейде.', 5000);
  }
  wakeStart=o.revive ? 0 : null;
  W.post.uniforms.uWake.value=o.revive && !quietSignal() ? 0 : 1;
  if(o.revive && quietSignal()) W.post.uniforms.uFade.value=1;
  document.body.classList.toggle('waking',!!o.revive);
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
  const M = MOD[id], m = W.run.meta, l = m ? modLv(m, id) : 0, E = '<kbd>['+input.label('use')+']</kbd>';
  return `${E} <b style="color:#ffd060">${M.nm}</b>`;
}

// тест комнаты из редактора: она в центре, у каждой её двери — обычная комната
// обучающий этаж: старт → две боевые комнаты → засада отряда ДРЁМЫ (на месте босса), в линию на восток
W.hooks.finishPanorama=()=>{
  const f=W.floor;
  loadRoom(f.cells.get(f.key(f.start.x,f.start.y)),null);
};
function tutorialFloor() {
  // Пролог использует отдельный этаж редактора.
  const ft = TPL.floors.find((f) => f.zone === 'town' && f.name === 'prologue');
  if(ft && ft.cells.every(c=>roomTpl('town',c.room))){
    const floor=floorFromTpl(ft);
    floor.tutorial=true;
    return floor;
  }
  // An incomplete static export must not strand the player in a generated arena.
  console.warn('Пролог не найден. Переход в Депо.');
  W.run.lesson.unavailable=true;
  const fallback=floorFromTpl({cells:[{x:5,y:5,type:'start',doors:[0,0,0,0]}]});
  fallback.tutorial=true;
  return fallback;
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
// Комната перехода и комнаты без радио — музыка обычная.
// Комната точки высадки со своей подборкой (nav.js mus, у Клуба — club) играет её, пока Санко внутри; радио с подборкой важнее
function roomRadio(room) {
  const L = !W.inTransit && room.radios && room.radios.length ? room.radios : null;
  const pt = !W.inTransit && W.run && !W.run.tutorial && room.cell && room.cell.type === 'point' ? pointOf(W.zoneId) : null;
  const key = (L && (L.find((r) => r.key) || {}).key) || (pt && pt.mus) || null;
  if (key) { W.radioKey = key; music.play(key); }
  else if (W.radioKey) { W.radioKey = null; music.play(W.run && W.run.hub ? 'menu' : W.zoneId); }
  music.setEmitters(L);
}
// ---------------------------------------------------------------- комната
function disposeRoom() {
  const R = W.room; if (!R) return;
  if (W.player) { endHack(W.player); resetBlade(W.player); }
  disposeFloor();
  if (R.office) { R.office.tech.dispose(); R.office.water.heads.dispose(); R.office.water.bulbs.dispose(); }
  for(const enemy of W.enemies)enemy.cityWing?.dispose();
  freeSkins(W.scene);   // текстуры костей всех, кто был в комнате: враги, жильцы, трупы (героиня и спутница соберут свои заново)
  alliesLeave();   // лежащая спутница остаётся в комнате — корпус потерян
  disposeGimmicks();
  for (const e of W.enemies) if (e.remove) e.remove(); else if (e.group?.parent) e.group.parent.remove(e.group);
  W.enemies = []; W.pickups = []; clearProjectiles(); W.boss = null; hud.boss(null);
  W.timers = W.timers.filter((h) => h.keep);
  for (const h of W.hazards) h.dispose && h.dispose(); W.hazards = [];
  audio.emitters.forEach((e) => e.stop(0.1)); audio.emitters = [];
  audio.worldLines?.clear();
  stopTrainLoops();   // гул поездов прошлой комнаты (в депо — проезжающих вдалеке) не переносится дальше
  R.disposeCollector?.();
  R.guideTexture?.dispose();
  R.guideRipples?.dispose();
  W.scene.remove(R.group);
  R.group.traverse((o) => { if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose?.(); });
  if (W.player) { W.scene.remove(W.player.group); if (W.player.gunObj) W.scene.remove(W.player.gunObj); if (W.player.akimboObj) W.scene.remove(W.player.akimboObj); }
  W.fx.clearRoom();
  if (W.player && W.player.ch) { try { W.phys.removeCharacter(W.player.ch); } catch (e) { } W.player.ch = null; }
  if (W.phys) W.phys.free();
  W.room = null;
}
export function loadRoom(cell, fromDir, fromDepot = false) {
  disposeRoom();
  W.phys = new Physics();
  const z = W.zone;
  // Both road transitions are cinematic. The next room has no physical entrance here.
  cell.noPortal=!!cell.panorama || (W.run.tutorial && cell.tplName==='pro_road');
  const B = new RoomBuilder(cell, z, W.zoneId);
  layoutRoom(B);
  placeDevices(B);
  const room = realizeRoom(B);
  if(B.channel)riverFoam(room,B.channel);
  room.npcSlabs = B.colliders.filter(c => !c[7] && !c[8] && c[4] <= 0.55 && c[3] >= 0.1 && c[5] >= 0.1);
  room.dark = !room.indoor || cell.hub ? false : (cell.type !== 'boss' && cell.type !== 'start' && cell.type !== 'point' && makeRng(cell.seed + 7)() < 0.15);
  setupRanges(room,B.ranges);
  room.stations = B.stations || null; room.npcSpots = B.npcSpots || null; room.hubLines = B.hubLines || null; room.escalators = B.escalators || null;
  room.noGo = B.noGo || [];
  room.tplEnemies = B.tplEnemies || null; room.bossSpot = B.bossSpot || null; room.exitSpots = B.exitSpots || null; room.exitZones = B.exitZones || null;
  room.navFloors = B.navFloors || null;   // этажи зданий для сетки путей (ai.js)
  room.roofs = []; room.slow = B.slowWater; room.quietHeal = B.quietHeal; room.fogFar = B.fogFar || 0; room.vendorSpot = B.vendor || null;
  room.patrons = B.patrons || null; room.crowds = B.crowds || null; room.barmanSpot = B.barman || null;   // клуб: точки из редактора (crowd.js)
  room.lootZones = B.lootZones || null;   // зоны лута из редактора (floorloot.js)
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
    room.roofs.push({ x: rg.x, z: rg.z, w: rg.w, d: rg.d, y: rg.y, meshes, stay: !!rg.stay });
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
  room.surfAt = (p) => { for (const w of room.water) if (!w.block && (!w.bank || p.y<-.12) && w.tex !== 'sea' && (w.channel ? w.channel.distance(p.x,p.z)<0 : Math.abs(p.x-w.x)<w.w/2 && Math.abs(p.z-w.z)<w.d/2)) return 'water'; return fsurf; };
  room.slowAt = (p) => room.surfAt(p) === 'water' && !(room.slow && false);
  // освещение
  setupLighting(room);
  // акустика
  const ac = z.acoustics;
  if (room.indoor) { const size = clamp(room.w * room.d / 500, 0.2, 1.5); audio.setAcoustics({ size, decay: clamp(0.5 + size * 1.4 + (z.outdoor ? 0 : ac.decay * 0.4), 0.5, 4), wet: clamp(ac.wet + size * 0.1, 0.15, 0.6), damp: room.surf === 'carpet' ? 2500 : ac.damp }); }
  else audio.setAcoustics(ac);
  audio.occluder = (pos) => !W.phys.los(W.camera.position, pos, GROUPS.rayStatic);
  // в депо стойки серверов молчат: их гул в Убежище был невыносим (автор, 2026-11-26)
  // капель звучит в миг удара капли о пол (envfx.js), а не своим таймером
  for (const e of room.emitters) { if (W.run && W.run.hub && e.kind === 'server') continue; if (e.kind === 'drip') continue; const em = audio.emitter(e.kind, new THREE.Vector3(e.x, e.y, e.z)); if (e.prop) e.prop.emitter = em; }
  roomRadio(room);
  W.props = room.props;
  // игрок
  cell.visited = true; cell.mapped = true; W.run.rooms++;
  let pos = new THREE.Vector3(0, 0, 0), yaw = 0;
  if (fromDir !== null && fromDir !== undefined) {
    // у двери, через которую вошли (дверь может стоять не по центру стены)
    const ent = OPP[fromDir], D = doorAt(room, ent, 1.8);
    pos.set(D.x, D.y, D.z); yaw = [0, -Math.PI / 2, Math.PI, Math.PI / 2][ent];
  } else if (B.depotExit && (fromDepot || W.test?.room) && !cell.hub) {
    const {pt, yaw: facing, y} = B.depotExit;
    pos.set(pt[0], y, pt[1]); yaw = facing;
  } else if (B.spawn) { pos.set(B.spawn[0], 0, B.spawn[1]); yaw = B.spawnRot ?? Math.PI; } else { pos.set(0, 0, room.hd * 0.4); yaw = Math.PI; }
  // комната на эстакаде или мосту: точка входа вне настила — на ближайший настил (иначе героиня упадёт вниз)
  if (room.deckMask) pos = onDeck(room, pos);
  if(room.heightAt)pos.y=room.heightAt(pos.x,pos.z);
  room.entry = pos.clone(); room.entryDir = fromDir;
  W.player.enterRoom(pos, yaw);
  W.player.camPos.copy(pos).add(new THREE.Vector3(-Math.sin(yaw) * 2.5, 1.7, -Math.cos(yaw) * 2.5));
  if (!cell.hub) alliesEnter(pos, yaw);
  // содержимое
  director.reset(W.run.zoneIdx);
  room.locked = false;
  populate(room);
  for (const [key, reward] of Object.entries(room.cell.state.draws || {})) {
    if (!reward.taken) awardDraw(key, reward);
  }
  if (!cell.hub) { setupContainers(room); setupLocks(room); }   // в Убежище со стеллажей и шкафчиков ничего не вынести
  if (!cell.hub && W.run.issue?.length) {
    let spot=pos.clone();
    for (const a of [0,.55,-.55,1.1,-1.1,1.8,-1.8,Math.PI]) {
      const q=pos.clone();
      q.x+=Math.sin(yaw+a)*1.25;
      q.z+=Math.cos(yaw+a)*1.25;
      if (!navClear(room,q.x,q.z,1.2,1.2)) continue;
      const hit=W.phys.ray(q.clone().add(new THREE.Vector3(0,.65,0)),DOWN,1.25,GROUPS.rayStatic);
      // The physics query pipeline can still be empty before the first tick.
      q.y=hit?.point.y ?? room.heightAt?.(q.x,q.z) ?? pos.y;
      if (Math.abs(q.y-pos.y)>.45) continue;
      spot=q; break;
    }
    starterCase(spot,yaw,W.run.issue);
    W.run.issue=null;
  }
  setupFloor(room);
  if(!cell.hub)syncNetwork(room);   // вещи на полу: что лежало, что выбросила, зоны лута
  if (room.vendorSpot) spawnVendor(room);
  if (!cell.hub) spawnCrowd(room);
  if(room.point?.id==='club' && pointWon() && W.run.hangakuPresent)hangakuAtBar(room);   // клуб: бармен и посетители (crowd.js)
  room.lessonGate=W.run.tutorial && ['pro_pipe','pro_watch','pro_control'].includes(cell.tplName);
  if (room.locked || room.lessonGate) closeGates(room); else buildGates(room, false);
  initGimmicks(room);
  initOffice(room,B);
  hud.minimap(); hud.update(); hud.boss(null);
  audio.setIntensity(room.locked ? 0.35 : 0.15);
  if (W.run.tutorial && !cell.panorama) emit('tutorialRoom', cell);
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
  if(W.run?.tutorial){
    hemi.color.set(0xd3e7ff);hemi.groundColor.set(0x756574);
    hemi.intensity=room.indoor?1.06:1.75;
    if(room.indoor){
      W.scene.fog.color.set(0x223342);
      W.scene.fog.near=8;W.scene.fog.far=54;
    }
  }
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
  applyMist(room, W.zoneId); initEnv(room, W.zoneId);
  applySky(room, W.zoneId);
  assignLights(room, true);
}
function assignLights(room, first = false) {
  const C = room.lightCands; if (!C) return;
  const P = W.player ? W.player.pos : null;
  let want;
  const slots = room.slots;
  if (C.length <= room.poolN || !P) want = C.slice(0, room.poolN);
  else {
    // горящая лампа считается на 2 м ближе: на равных расстояниях (сетка ламп) набор не скачет туда-сюда на каждом шаге
    const d = (l) => Math.hypot(l.x - P.x, l.z - P.z) - (slots.includes(l) && !l.out ? 2 : 0);
    want = C.filter((l) => !l.dead).sort((a, b) => d(a) - d(b)).slice(0, room.poolN);
  }
  const keep = new Set(want);
  // лишняя лампа не гаснет разом, а тухнет за четверть секунды (update), место в пуле освобождается потом
  for (let i = 0; i < slots.length; i++) {
    const l = slots[i]; if (!l) continue;
    if (keep.has(l)) { l.out = false; continue; }
    if (first) { l.light = null; l.out = false; slots[i] = null; pool[i].intensity = 0; } else l.out = true;
  }
  for (const l of want) {
    if (slots.includes(l)) continue;
    const i = slots.indexOf(null); if (i < 0) break;
    const p = pool[i]; slots[i] = l; l.light = p; l.k = first ? 1 : 0; l.out = false;
    p.position.set(l.x, l.y, l.z); p.color.set(l.col); p.distance = l.d * 1.25; p.intensity = l.base * l.k;
  }
  room.activeLights = slots.filter(Boolean);
}
// мерцание лампы (автор 2026-12-03: «внутри зданий очень-очень бесячее мерцание» — раньше яркость скакала каждый кадр
// и раза три в секунду лампа на кадр гасла до 10%, а это половина экрана). Теперь:
// огонь (костёр, бочка, печь, свечи — тёплый свет) дышит плавно; неисправная лампа горит ровно и изредка, раз в 5–14 с,
// коротко запинается: 2–3 провала до 65% через 0,42 с (не больше трёх вспышек за секунду). W.noFlash (режим без мерцания) — всё ровно
const isFlame = (col) => ((col >> 16) & 255) > 0xe0 && (col & 255) < 0x68;
function flickerK(l, t) {
  if (W.noFlash) return 1;
  if (l.flame ?? (l.flame = isFlame(typeof l.col === 'number' ? l.col : new THREE.Color(l.col).getHex()))) {
    const ph = l.ph ?? (l.ph = Math.random() * 10);
    return 0.92 + 0.05 * Math.sin(t * 5.1 + ph) + 0.03 * Math.sin(t * 8.7 + ph * 1.7);
  }
  if (l.fT == null || t > l.fT + 3) l.fT = t + 2 + Math.random() * 10;
  const u = t - l.fT; if (u < 0) return 1;
  const n = l.fN ?? (l.fN = 2 + (Math.random() < 0.5 ? 1 : 0));
  if (u > n * 0.42) { l.fT = t + 5 + Math.random() * 9; l.fN = null; return 1; }
  return u % 0.42 < 0.09 ? 0.65 : 1;
}
// ворота: рольставни в помещениях, «пелена» на улице
function buildGates(room, closed) {
  room.gates = [];
  if(room.cell.noPortal)return;
  for (let s = 0; s < 4; s++) {
    if (!room.cell.doors[s]) continue;
    const shut=closed || (W.run.tutorial && s===2);
    const D = doorAt(room, s, -0.2), ry = s % 2 ? Math.PI / 2 : 0;
    // вид — из настроек двери; «как в зоне»: дверь в здание (с улицы или изнутри) — рольставня, между уличными участками — пелена
    const toBuilding = !!(room.cell.nbIn && room.cell.nbIn[s] && room.cell.nbIn[s].indoor);
    const style = gateStyle(D, room.indoor, toBuilding);
    const H = room.indoor ? Math.min(D.h, room.H - D.y) : toBuilding ? D.h : Math.max(3, D.h);
    const gm = gateMesh(style, D.w, H);
    gm.obj.position.set(D.x, D.y, D.z); gm.obj.rotation.y = ry; room.group.add(gm.obj);
    const g = { s, obj: gm.obj, anim: gm.anim, H, W: D.w, indoor: room.indoor, open: !shut, t: shut ? 0 : 1, col: null, x: D.x, z: D.z, y0: D.y, ry };
    gateAnim(g, 0);
    if (shut) g.col = W.phys.gateBox(D.x, D.y + H / 2, D.z, ry ? 0.15 : D.w / 2, H / 2, ry ? D.w / 2 : 0.15);
    room.gates.push(g);
  }
  // знаки у дверей: куда ведёт (doormarks.js — светильник зоны, цвет и ритм по типу соседней комнаты; автор 2026-12-03
  // попросил убрать висящие в воздухе таблички). Ставятся один раз: closeGates строит ворота заново
  if (room.marksDone) return;
  room.marksDone = true; room.marks = room.marks || [];
  for (let s = 0; s < 4; s++) if (room.cell.doors[s]) {
    const nb = W.floor.cells.get(W.floor.key(room.cell.x + DIRS[s][0], room.cell.y + DIRS[s][1]));
    if (!nb) continue;
    const kind = MARK_OF_ROOM[nb.type];
    if (!kind || !nb.visited && nb.type !== 'boss' && nb.type !== 'shop' && nb.type !== 'treasure') continue;
    const D = doorAt(room, s, 0);
    room.marks.push(placeMark(room.group, kind, FAMILY[W.zoneId], { s, x: D.x, z: D.z, w: D.w, y: D.y, h: D.h, hw: room.hw, hd: room.hd, H: room.H, indoor: room.indoor, k: 1 }));
  }
}
function closeGates(room) {
  buildGates(room, true);
  audio.syn(room.gates.some((g) => g.anim !== 'fade') ? 'shutter' : 'veil', { vol: 0.9 });
}
function openGates(room) {
  for (const g of room.gates) { if(W.run.tutorial && g.s===2)continue; if (g.col) { W.phys.removeBody(g.col.body, g.col.collider); g.col = null; } g.open = true; }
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
  return combatPlan(out);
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
  // Гранит — так же: один на комнату и не в первой зоне
  for (const big of ['Bastion', 'Granit']) if (type === big && ((W.run && W.run.zoneIdx < 2) || W.enemies.some((x) => x.type === big && !x.dead))) type = pick(W.zone.enemies.filter((t) => t !== 'Bastion' && t !== 'Granit' && !ENEMY_DEFS[t]?.ally));
  const q = landPos(pos.clone ? pos.clone() : pos);
  if (!ENEMY_DEFS[type]?.fly) standAt(q);
  const e = new Enemy(type, q, o); W.enemies.push(e); return e;
}
// где встать врагу (автор 2026-12-03: «спавн врагов внутри зданий дёрганный»): на полу под точкой — пол дома на фундаменте,
// этаж здания, настил (раньше капсула всегда ставилась от земли и выталкивалась из пола рывком); и не вплотную к другому
// врагу — иначе физика растаскивает их, один встаёт другому на голову
const DOWN = new THREE.Vector3(0, -1, 0);
function standAt(p) {
  if(W.room?.heightAt && !p.y)p.y=W.room.heightAt(p.x,p.z);
  const h = W.phys.ray(new THREE.Vector3(p.x, p.y + 0.6, p.z), DOWN, 1.8, GROUPS.rayStatic);
  if (h && h.normal.y > 0.6) p.y = h.point.y;
  const near = (q, x, z, r) => Math.hypot(q.x - x, q.z - z) < r && Math.abs(q.y - p.y) < 1.5;
  const busy = (x, z) => (W.player && !W.player.dead && near(W.player.pos, x, z, 1.1)) || W.enemies.some((e) => !e.dead && !e.def.fly && near(e.pos, x, z, 0.85));
  if (!busy(p.x, p.z)) return p;
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4, r = 0.95 + (i >> 2) * 0.45, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
    if (Math.abs(x) > W.room.hw - 0.6 || Math.abs(z) > W.room.hd - 0.6 || inNoGo(x, z) || busy(x, z)) continue;
    if (W.nav) { const [ci, cj] = W.nav.cell(x, z); if (!W.nav.ok(ci, cj, false)) continue; }
    p.x = x; p.z = z; if(W.room.heightAt)p.y=W.room.heightAt(x,z); break;
  }
  return p;
}
function populate(room) {
  const c = room.cell, T = c.type;
  room.spawned = false;
  setupExits(room);   // зоны выхода стоят сразу, открываются по своему условию
  if (T === 'point' && pointRoom(room)) return;
  if (c.cleared) { spawnRoomStuff(room); if (T === 'boss') spawnEvacTerminal(room, false); return; }
  if (T === 'boss') { spawnBoss(room); spawnMarked(room, 0); room.locked = true; return; }
  if (T === 'trap') { spawnRoomStuff(room); return; }
  if (!COMBAT_TYPES.has(T)) { spawnRoomStuff(room); return; }
  room.locked = true;
  // ручные точки врагов из редактора: в обычном бою — все с волной 0, на арене — по волнам
  if (room.tplEnemies && room.tplEnemies.length && T !== 'arena' && T !== 'mutator') { spawnMarked(room, 0); if (T === 'nest' || T === 'hives') spawnNests(room); spawnRoomStuff(room); if (T === 'champion') hud.toast('Логово чемпиона'); return; }
  if (T === 'arena' || T === 'mutator') { c.wave = 0; spawnWave(room); }
  else if (T === 'champion') { const tp = pick(W.zone.enemies.filter((x) => ENEMY_DEFS[x] && !ENEMY_DEFS[x].fly && x !== 'turret')); spawnEnemy(tp, W.nav.randomFree(room.entry, 8), { elite: true }); for (let i = 0; i < 2; i++) spawnEnemy(pick(W.zone.enemies), W.nav.randomFree(room.entry, 8)); hud.toast('Логово чемпиона'); }
  else if (T === 'nest' || T === 'hives') { spawnNests(room); for (let i = 0; i < 2; i++) spawnEnemy(pick(W.zone.enemies), W.nav.randomFree(room.entry, 8)); }
  // дуэль: соперники не стоят в комнате, а прибывают, когда Санко вошла
  else if (T === 'duel') { const plan = planEnemies(c); setTimeout(() => { if (W.room === room) arriveAll(plan.map((tp) => ({ type: tp, pos: W.nav.randomFree(room.entry, 8), opts: {} }))); }, 1200); room.arrivePending = (room.arrivePending || 0) + 1; setTimeout(() => { if (W.room === room) room.arrivePending--; }, 1250); }
  else spawnPlanned(room, planEnemies(c));
  spawnRoomStuff(room);
}
function spawnPlanned(room, plan) {
  const spots = shuffle(room.npcs.slice());
  for (const tp of plan) {
    const d = ENEMY_DEFS[tp];
    let s = null;
    if (d && !d.fly && d.role !== 'turret' && d.role !== 'hound') { while (spots.length && !s) { const c = spots.pop(); if (Math.hypot(c.x - room.entry.x, c.z - room.entry.z) > 6) s = c; } }
    if (s) spawnEnemy(tp, new THREE.Vector3(s.x, s.y || 0, s.z), { rot: s.rot, pose: s.pose === 'Sit' && tp !== 'Splice' ? 'Sit' : s.pose === 'Talk' ? 'Talk' : 'Idle' });
    else spawnEnemy(tp, W.nav.randomFree(room.entry, 7), { pose: Math.random() < 0.3 ? 'patrol' : 'Idle' });
  }
}
function spawnMarked(room, wave, o = {}) {
  let n = 0;
  for (const m of room.tplEnemies || []) {
    if ((m.wave || 0) !== wave) continue;
    const tp = m.type && ENEMY_DEFS[m.type] && !ENEMY_DEFS[m.type].ally ? m.type : pick(W.zone.enemies);
    const e = spawnEnemy(tp, new THREE.Vector3(m.x, m.y || 0, m.z), { rot: m.rot, pose: o.aware ? 'Idle' : m.pose, elite: m.elite, aware: o.aware, ...o.mods });
    if (W.run?.tutorial && room.cell.tplName==='pro_cistern') W.hooks.lessonRope(e,n);
    if (o.aware && e.notice) e.notice(W.player.pos, true);
    n++;
  }
  return n;
}
// прибытие по ходу боя (arrivals.js): группы по 4 ближних, каждая следом за предыдущей; зачистка ждёт, пока все прибудут
function arriveAll(list) {
  const R = W.room; if (!R || !list.length) return;
  const left = list.slice(), groups = [];
  while (left.length) { const a = left.shift(), g = [a]; left.sort((p, q) => p.pos.distanceTo(a.pos) - q.pos.distanceTo(a.pos)); while (g.length < 4 && left.length && left[0].pos.distanceTo(a.pos) < 7) g.push(left.shift()); groups.push(g); }
  R.arrivePending = (R.arrivePending || 0) + groups.length;
  groups.forEach((g, i) => setTimeout(() => { if (W.room !== R) return; R.arrivePending--; arriveGroup(g, spawnEnemy); }, i * 700));
}
function spawnWave(room) {
  const c = room.cell; c.wave++;
  if (room.tplEnemies && room.tplEnemies.some((m) => m.wave === c.wave || (c.wave === 1 && !m.wave))) {
    const mods = c.mutator === 'armored' ? { hpMul: 1.6 } : {};
    // отмеченные в редакторе точки волны — враги прибывают туда
    const L = room.tplEnemies.filter((m) => (m.wave || 0) === c.wave || (c.wave === 1 && !m.wave)).map((m) => ({ type: m.type && ENEMY_DEFS[m.type] && !ENEMY_DEFS[m.type].ally ? m.type : pick(W.zone.enemies), pos: new THREE.Vector3(m.x, m.y || 0, m.z), opts: { rot: m.rot, elite: m.elite, ...mods } }));
    arriveAll(L);
    hud.toast(`Волна ${c.wave}/${c.waves}`); audio.setIntensity(0.7);
    return;
  }
  const n = clamp(3 + W.run.zoneIdx + c.wave, 3, 10);
  const mods = c.mutator === 'armored' ? { hpMul: 1.6 } : {};
  // на улице — группами к точкам сброса вертолёта, в помещении — каждый к своей стене
  const L = [], drops = room.indoor ? null : Array.from({ length: Math.ceil(n / 4) }, () => W.nav.randomFree(W.player.pos, 8));
  for (let i = 0; i < n; i++) {
    const pos = drops ? drops[Math.floor(i / 4)].clone().add(new THREE.Vector3(rand(-1, 1), 0, rand(-1, 1))) : W.nav.randomFree(W.player.pos, 6);
    L.push({ type: pick(W.zone.enemies), pos: landPos(pos), opts: { ...mods } });
  }
  const variants = combatPlan(L.map(q=>q.type));
  L.forEach((q,i)=>{q.type=variants[i];});
  arriveAll(L);
  hud.toast(`Волна ${c.wave}/${c.waves}` + (c.mutator ? ` · мутатор: ${{ fast: 'Скорость', armored: 'Броня', frenzy: 'Ярость' }[c.mutator]}` : ''));
  audio.setIntensity(0.7);
}
function spawnNests(room) {
  for (const pr of room.props) if (pr.nest && pr.alive) W.enemies.push(new Fabricator(pr, spawnEnemy));
}
// forced — кого звать (мини-босс точки высадки); место — метка босса комнаты, если есть
function spawnBoss(room, forced = null) {
  const bs = room.bossSpot;
  // Старый городской этаж мог сохранить Надзирателя. Явные метки редактора оставляем.
  const floorBoss = W.zoneId === 'town' && room.cell.bossId === 'warden' && !W.test ? W.zone.boss : room.cell.bossId;
  const id = forced && BOSSES[forced] ? forced : room.cell.final ? 'architect' : floorBoss || bs?.id || W.zone.boss;
  // у обычных боссов своих треков нет — играет музыка зоны; бой с ДРЁМОЙ (финал) — её тема (Sewerslvt — Pandora's Box)
  if (id === 'architect') music.play('drema');
  const b = new Boss(id, landPos(bs ? new THREE.Vector3(bs.x, 0, bs.z) : new THREE.Vector3(0, 0, -room.hd * 0.35)));
  if(id==='club_free'){
    const desk=room.props.find(o=>o.id==='club_dj_booth');
    if(desk){
      b.pos.set(desk.x+Math.sin(desk.rot)*6.4,.33,desk.z+Math.cos(desk.rot)*6.4);
      b.group.position.copy(b.pos);
      W.phys.placeCharacter(b.ch,b.pos.x,b.pos.y+b.height/2,b.pos.z);
    }
  }
  if(id==='club_free' && room.point?.id==='club'){
    b.yaw=room.props.find(o=>o.id==='club_dj_booth')?.rot||0;
    room.searchingHangaku=b;
    return;
  }
  beginBoss(b);
}
function beginBoss(b){
  W.enemies.push(b); W.boss = b;
  emit('storyBossSpawn', b);   // система координат арены для катсцен и катсцена «перед боем»
  hud.toast(`${b.def.mini ? '⚔' : '☠'} ${b.def.nm}`, 3000);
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
}
function planShop() {
  const ids = []; let g = 0; while (ids.length < 2 && g++ < 40) { const b = pick(BUFFS); if (!ids.includes(b.id) && (b.stack || !W.run.owned[b.id])) ids.push(b.id); }
  const out = ids.map((id) => ({ kind: 'buff', id, price: shopPrice(id) }));
  out.push({ kind: 'repair', price: Math.round((50 + W.run.zoneIdx * 15) / 5) * 5 });
  return out;
}
// ---------------------------------------------------------------- выходы (зоны на полу, автор 2026-12-02)
// Выход — прямоугольник на полу: встала в него, появилась подсказка, E. act: evac — эвакуация из рейда; zone — в зону to
// (пусто — следующая ещё не пройденная дорога из LINKS, по порядку зон в комнате); back — назад, в зону, откуда пришла
// (из первой зоны рейда назад — это домой, как эвакуация). when: boss — босс этажа побеждён, clear — эта комната зачищена,
// always — всегда. Зоны ставит автор в редакторе («Зона выхода»); в комнате босса без своих зон выхода нет —
// после победы над боссом там встаёт терминал эвакуации (spawnEvacTerminal), он же даёт выбор развилки
// boss — служебный ход из точки высадки сразу в комнату босса этажа (открыт, когда дилемма точки решена)
const EXIT_COL = { evac: 0xffd070, zone: 0xa0ffb0, alt: 0x8ac0ff, back: 0xc8a0ff, boss: 0xff9a5a };
function setupExits(room) {
  const r = W.run; room.exits = [];
  if (!r || r.hub || W.inTransit) return;
  const L = (room.exitZones || []).map((q) => ({ ...q }));
  room.point = room.cell.type === 'point' && !r.tutorial ? pointOf(W.zoneId) : null;
  // своей зоны «К боссу» в комнате точки нет — игра ставит её у глухой стены, под вывеской точки (pointSign в layouts.js).
  // Глухой стены нет (двери на все стороны) — у северной стены, сбоку от двери
  if (room.point && !L.some((q) => q.act === 'boss')) {
    const sec = room.cell.secret || [], free = [0, 1, 3, 2].find((k) => !room.cell.doors[k] && !sec.includes(k)), s = free ?? 0, o = 2.4;
    const off = free == null ? Math.max(3, room.hw - 3.5) : 0;
    const at = [{ x: off, z: -room.hd + o, ry: 0 }, { x: room.hw - o, z: 0, ry: Math.PI / 2 }, { x: 0, z: room.hd - o, ry: 0 }, { x: -room.hw + o, z: 0, ry: Math.PI / 2 }][s];
    L.push({ act: 'boss', when: 'always', mark: true, w: 2.4, d: 2, y: 0, ...at });
  }
  // пустое «куда» — следующая свободная дорога; занятые явно дороги второй раз не раздаются
  const pool = r.tutorial ? [] : nextZones(W.zoneId, r.route).filter((z) => !L.some((q) => q.act === 'zone' && q.to === z));
  const prev = r.route.length > 1 ? r.route[r.route.length - 2] : null;
  let nz = 0;
  for (const q of L) {
    if (q.act === 'zone') { if (!q.to) q.to = pool.shift() || ''; if (!q.to || !ZONES[q.to] || ZONES[q.to].hub) continue; q.alt = nz++ > 0; }
    if (q.act === 'back') { q.prev = prev && ZONES[prev] && !ZONES[prev].hub ? prev : null; if (!q.prev) q.home = true; }
    if (r.tutorial && q.act !== 'evac') continue;
    q.pos = new THREE.Vector3(q.x, q.y || 0, q.z);
    // пол под зоной: настил, эстакада, платформа — ищем поверхность чуть выше заданной высоты
    const hit = W.phys.ray(new THREE.Vector3(q.x, (q.y || 0) + 1.2, q.z), new THREE.Vector3(0, -1, 0), 2.4, GROUPS.rayStatic);
    if (hit) q.pos.y = hit.point.y;
    if (q.mark) exitMark(room, q);
    room.exits.push(q);
  }
}
// метка на полу: светящийся контур, слабая заливка и надпись поперёк; видна, только когда выход открыт
function exitMark(room, q) {
  const col = EXIT_COL[q.act === 'zone' && q.alt ? 'alt' : q.act] || EXIT_COL.zone;
  const g = new THREE.Group(); g.position.copy(q.pos); g.position.y += 0.035; g.rotation.y = q.ry || 0;
  const add = (m, x, z) => { m.position.set(x, 0, z); m.rotation.x = -Math.PI / 2; m.renderOrder = 2; g.add(m); return m; };
  const lineM = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, depthWrite: false, fog: false });
  const t = 0.09, w = q.w, d = q.d;
  add(new THREE.Mesh(new THREE.PlaneGeometry(w, t), lineM), 0, -d / 2 + t / 2); add(new THREE.Mesh(new THREE.PlaneGeometry(w, t), lineM), 0, d / 2 - t / 2);
  add(new THREE.Mesh(new THREE.PlaneGeometry(t, d), lineM), -w / 2 + t / 2, 0); add(new THREE.Mesh(new THREE.PlaneGeometry(t, d), lineM), w / 2 - t / 2, 0);
  const fill = add(new THREE.Mesh(new THREE.PlaneGeometry(w - t * 2, d - t * 2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })), 0, 0);
  const txt = q.act === 'evac' || q.home ? 'ЭВАКУАЦИЯ' : q.act === 'back' ? 'НАЗАД' : q.act === 'boss' ? 'К БОССУ' : ZONES[q.to].exitSign || ZONES[q.to].nm;
  // надпись во всю зону: холст по длине текста, буквы ~0.2 м
  const tw = txt.length * 12 + 12, lw = Math.min(w - 0.35, txt.length * 0.21 + 0.2);
  const sign = add(new THREE.Mesh(new THREE.PlaneGeometry(lw, lw * 26 / tw), new THREE.MeshBasicMaterial({ map: labelTex(txt, { w: tw, h: 26, size: 20, clear: true, fg: '#' + col.toString(16).padStart(6, '0') }), transparent: true, depthWrite: false, fog: false })), 0, 0);
  sign.position.y = 0.005;
  g.visible = false; room.group.add(g); q.group = g; q.fill = fill; q.line = lineM;
}
function bossDown() { for (const c of W.floor.cells.values()) if (c.type === 'boss' && c.cleared) return true; return false; }
function exitOn(q) { if (q.act === 'boss') return pointWon(); return q.when === 'always' ? true : q.when === 'clear' ? !!(W.room && W.room.cell.cleared) : bossDown(); }
// ---------------------------------------------------------------- терминал эвакуации после босса
// В комнате босса без авторских зон выхода вместо зон на полу появляется терминал: эвакуация и выбор развилки.
// Место — метка «Выход» evac из редактора, иначе свободная стена без двери
// пусто ли место по сетке навигации комнаты (занято — стены, колонны, крупный реквизит)
function navClear(room, x, z, w, d) {
  if (x - w / 2 < -room.hw + 0.15 || x + w / 2 > room.hw - 0.15 || z - d / 2 < -room.hd + 0.15 || z + d / 2 > room.hd - 0.15) return false;
  const i0 = Math.max(0, Math.floor((x - w / 2 + room.hw) / CELL)), i1 = Math.min(room.gx - 1, Math.floor((x + w / 2 - 1e-3 + room.hw) / CELL));
  const j0 = Math.max(0, Math.floor((z - d / 2 + room.hd) / CELL)), j1 = Math.min(room.gz - 1, Math.floor((z + d / 2 - 1e-3 + room.hd) / CELL));
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (room.block[i + j * room.gx]) return false;
  return true;
}
function evacTerminalSpot(room) {
  const d = PROPS.evac_terminal;
  const p = room.exitSpots && room.exitSpots.evac;
  if (p) return { x: p.x, z: p.z, rot: Math.atan2(-p.x, -p.z) };
  // сначала стены без дверей; на стене с дверью обходим проход (±1.6 м от центра двери)
  const sec = room.cell.secret || [], off = d.d / 2 + 0.2;
  const hasDoor = (s) => !!(room.cell.doors[s] || sec.includes(s));
  const sides = [0, 2, 1, 3].sort((a, b) => hasDoor(a) - hasDoor(b));
  for (const s of sides) {
    const half = s % 2 ? room.hd : room.hw, fw = s % 2 ? d.d : d.w, fd = s % 2 ? d.w : d.d;
    const lane = hasDoor(s) ? (doorAt(room, s).w || 2.4) / 2 + 0.5 : 0;
    for (let t = 0; t <= half - 1.2; t += 0.5) for (const sg of t ? [1, -1] : [1]) {
      const u = t * sg;
      if (lane && Math.abs(u) < lane) continue;
      const at = s === 0 ? { x: u, z: -room.hd + off } : s === 1 ? { x: room.hw - off, z: u } : s === 2 ? { x: u, z: room.hd - off } : { x: -room.hw + off, z: u };
      if (navClear(room, at.x, at.z, fw + 0.2, fd + 0.2)) return { ...at, rot: Math.atan2(-at.x, -at.z) };
    }
  }
  return { x: 0, z: -room.hd + off, rot: 0 };
}
function spawnEvacTerminal(room, fx = false) {
  if (!room || !room.cell || room.cell.type !== 'boss' || room.cell.hub) return null;
  if (!W.run || W.run.hub || W.run.tutorial) return null;
  if (room.exitZones && room.exitZones.length) return null;
  if (room.props.some((pr) => pr.def && pr.def.interact === 'evac')) return null;
  const def = PROPS.evac_terminal; if (!def) return null;
  const at = evacTerminalSpot(room);
  const pr = { key: 'evac_terminal', id: 'evac_terminal', def, x: at.x, z: at.z, y: 0, rot: at.rot, s: 1, o: {}, hp: 0, fw: def.w, fd: def.d };
  const made = spawnProp(room, pr);
  if (!made) return null;
  if (fx && W.fx) {
    const p = new THREE.Vector3(at.x, 0.3, at.z);
    W.fx.dust(p, 20, 0x9aa4b0); W.fx.sparks(p.clone().setY(0.8), 10);
    W.shake = Math.max(W.shake || 0, 0.22);
    audio.syn('metal', { pos: p, vol: 1 });
    hud.toast('Терминал эвакуации развёрнут', 2600);
  }
  return made;
}
// стоит ли в зоне: прямоугольник в своих осях (поворот метки «Выход»), по высоте — не на другом ярусе
function inExit(q, p) {
  const c = Math.cos(q.ry || 0), s = Math.sin(q.ry || 0), dx = p.x - q.pos.x, dz = p.z - q.pos.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.abs(lx) <= q.w / 2 && Math.abs(lz) <= q.d / 2 && Math.abs(p.y - q.pos.y) < 1.4;
}
// ---------------------------------------------------------------- переходы
function checkDoors() {
  const p = W.player, R = W.room; if (!p || !R || R.locked || pendingTransition) return;
  const c = R.cell;
  for (let s = 0; s < 4; s++) {
    if (!c.doors[s] && !(c.secretOpen && c.secretOpen[s])) continue;
    if (R.locks?.some(l=>l.side===s && !l.spilled)) continue;
    const out = s === 0 ? -p.pos.z - R.hd : s === 2 ? p.pos.z - R.hd : s === 1 ? p.pos.x - R.hw : -p.pos.x - R.hw;
    const D = doorAt(R, s), lat = s % 2 ? Math.abs(p.pos.z - D.off) : Math.abs(p.pos.x - D.off);
    if (out > 0.45 && lat < D.w / 2 + 1.2 && p.pos.y > D.y - 0.8) {
      const nb = W.floor.cells.get(W.floor.key(c.x + DIRS[s][0], c.y + DIRS[s][1]));
      if (W.run.tutorial && (s===2 || !W.hooks.lessonReady?.())) continue;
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
  // компилировать под тот же буфер, в который рисует игра (PS1Post.rt): у вывода на экран другой вариант шейдера
  // (srgb, а не srgb-linear), и без этого прогрев собирал ненужные копии, а настоящие шейдеры компилировались
  // уже в бою, когда предмет, враг или эффект впервые попадал в кадр, — рывки весь первый рейд за сессию
  const Rr = W.renderer, prevRT = Rr.getRenderTarget();
  try {
    Rr.setRenderTarget(W.post ? W.post.rt : prevRT);
    const r = Rr.compileAsync ? Rr.compileAsync(W.scene, W.camera) : null;
    Rr.setRenderTarget(prevRT);
    if (r && r.then) r.then(go, go); else { Rr.setRenderTarget(W.post ? W.post.rt : prevRT); Rr.compile(W.scene, W.camera); Rr.setRenderTarget(prevRT); go(); }
  } catch (e) { Rr.setRenderTarget(prevRT); go(); }
  globalThis.setTimeout(go, 1200);
}
function transition(fn) {
  pendingTransition = fn; fadeTarget = 1;
}
// ---------------------------------------------------------------- бой: зачистка, награды
function checkClear() {
  const R = W.room; if (!R || !R.locked || R.dream || R.searchingHangaku) return;
  if (W.enemies.some((e) => !e.dead && !e.removed && !(e.type==='turret'&&(W.floor.offline||W.room.cell.state.offline)))) return;
  if (R.arrivePending > 0) return;   // ещё летят или вылезают
  const c = R.cell;
  if ((c.type === 'arena' || c.type === 'mutator') && c.wave < c.waves) { if (!R.waveT) R.waveT = W.time + 1.8; if (W.time >= R.waveT) { R.waveT = 0; spawnWave(R); } return; }
  R.locked = false; c.cleared = true; openGates(R);
  audio.setIntensity(0.15); director.alert = false;
  const guest=W.boss;
  W.boss = null; hud.boss(null);
  if(guest?.id==='club_free' && guest.yielded){
    queueMicrotask(()=>{if(W.room===R && W.mode==='play')emit('clubAfterFight',guest);});
  }
  const xp = W.test ? 0 : settleRoomXP(W.run, R);
  const title = c.type === 'boss' ? 'Босс повержен' : c.type === 'point' ? '' : 'Комната зачищена';
  if (title || xp) hud.toast([title, xp ? '+' + xp + ' XP' : ''].filter(Boolean).join(' · '));
  // В прологе опыт попадает в учебный профиль до завершения маршрута.
  if (W.run.tutorial) { W.hooks.lessonClear?.(); hud.minimap(); return; }
  // точка высадки: награда — сама точка (bossYield), служебный ход к боссу загорается
  if (c.type === 'point') { R.exitWake = W.time; hud.minimap(); return; }
  // награды
  const center = new THREE.Vector3(0, 0.8, 0);
  // стволы — только с боссов, в их ящике (решение автора 2026-12-09); за обычную зачистку — шар: выбор бафа из трёх
  if (c.type === 'boss') {
    offerCards('ТРОФЕЙ БОССА', cardChoices(W.player.stats.sphereCards));
    for (let i = 0; i < 12; i++) spawnPickup('coin', center.clone(), { value: 6 });
    spawnPickup('hp', center.clone(), { value: 30 });
    // ценное и ствол — в тайнике босса: разбить ногой, всё высыплется на пол
    const g = makeLootGun(rollGunDrop());
    rewardCrate(orbSpot(R, 2.2, 1.5), 'boss', [{ uid: newUid(), id: 'gun', gun: g.id, mods: { affixes: g.affixes || [], defects: g.defects || [] }, x: 0, y: 0, r: 0 }]);
    R.exitWake = W.time;   // зоны выхода вспыхивают
    W.slowT = 1.2;
  } else if (c.type === 'vault') {
    for (const pr of R.interact) if (pr.lockedTre) pr.lockedTre = false;
  } else {
    // шар — раз в 4 зачищенные боевые комнаты (автор 2026-12-09: «слишком щедро»); мирные сюда не попадают, счёт на весь забег
    W.run.orbClears = (W.run.orbClears || 0) + 1;
    if (W.run.orbClears >= ORB_EVERY) { W.run.orbClears = 0; spawnPickup('orb', orbSpot(R, 0, 0)); }
    dropLoot(center, 'any', c.type === 'arena' || c.type === 'mutator' || c.type === 'champion' || c.type === 'nest' || c.type === 'hives' ? 10 : 6);
  }
  hud.minimap();
}
const ORB_EVERY = 4;
// свободное место у точки (x, z): проходимо по сетке путей и без реквизита рядом; по кольцам наружу
function orbSpot(R, x, z) {
  const free = (px, pz) => (!W.nav || W.nav.okAt(new THREE.Vector3(px, 0, pz))) && !R.props.some((pr) => pr.alive && pr.def && !pr.def.small && Math.hypot(pr.x - px, pr.z - pz) < Math.max(0.7, Math.max(pr.def.w || 0, pr.def.d || 0) * (pr.s || 1) / 2 + 0.45));
  if (free(x, z)) return new THREE.Vector3(x, 0, z);
  for (let r = 1; r <= 5; r += 0.75) for (let a = 0; a < 6.28; a += 0.785) { const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (Math.abs(px) < R.hw - 0.8 && Math.abs(pz) < R.hd - 0.8 && free(px, pz)) return new THREE.Vector3(px, 0, pz); }
  return new THREE.Vector3(x, 0, z);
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
    for(const button of R.rangeButtons || [])if(Math.abs(button.y-p.pos.y)<1.8)cand(button,{rangeButton:button});
    return best;
  }
  const target = hackTarget(p);
  if (target) return { hack: target };
  // спутница под прицелом, ранена или лежит, а в инвентаре есть лечилка — E держать (лечить); вне боя E нажать — поговорить
  {
    const a = aimedAlly(), t = talkAlly();
    if (a && (a.dead || a.hp < a.maxHp - 1) && healItemFor(a)) return { heal: a, talk: t === a };
    if (t && t === a) return { ally: t };
    if (t) cand(t.pos, { ally: t });
  }
  for (const k of W.pickups) if (k.kind === 'gun' || k.kind === 'buff' || k.kind === 'orb' || k.price) cand(k.pos, { pick: k });
  for (const pr of R.interact) if (pr.def.interact !== 'pedestal' && pr.def.interact !== 'safe' && !pr.used) cand(new THREE.Vector3(pr.x, 0, pr.z), { prop: pr });
  { const v = vendorNear(p.pos) || barmanNear(p.pos); if (v) best = { vendor: v }; }
  if(R.hangaku&&!R.locked&&R.hangaku.pos.distanceTo(p.pos)<2.25)best={npc:R.hangaku};

  // вещь на полу под прицелом и рядом — E подбирает (выноска floorloot.js вместо подсказки)
  { const f = floorTarget(); if (f) best = { floor: f }; }
  // стоит в открытой зоне выхода — подсказка выхода главнее остального
  { const ex = (R.exits || []).find((q) => exitOn(q) && inExit(q, p.pos)); if (ex) return { exit: ex }; }
  return best;
}
// терминал эвакуации: эвакуация на базу и ещё не пройденные дороги из LINKS
function openEvac() {
  const r = W.run; if (!r) return;
  const fwd = nextZones(W.zoneId, r.route), opts = [];
  opts.push({ nm: 'Эвакуация на базу', sub: `Выйти из рейда · ${carriedValue(r)} ₡ при себе`, act: () => { if (W.run.leaving) return; W.run.leaving = true; endRun(true); } });
  for (const to of fwd.slice(0, 4)) {
    const z = ZONES[to]; if (!z) continue;
    const link = (LINKS[W.zoneId] || {})[to] || z.sub || '';
    opts.push({ nm: `Дальше: ${z.nm}`, sub: link, act: () => {
      if (W.run.leaving) return;
      const from = W.zoneId, idx = W.run.zoneIdx + 1;
      W.run.leaving = true;
      W.run.route.push(to);
      zoneTransit(from, to, isEndZone(to, W.run.route) ? 'КОНЕЦ ДОРОГИ' : `ЗОНА ${W.run.route.length}`, () => startZone(idx));
    } });
  }
  openEvacDialog(opts);
}
function interactText(it) {
  const S = W.player.stats, coins = W.run.coins, E = '<kbd>['+input.label('use')+']</kbd>';


  if (it.rangeButton) return E+' Разместить мишени';
  if (it.npc) return `${E} <b style="color:#ffd060">${RESIDENTS[it.npc.id] || it.npc.name || it.npc.id}</b>`;
  // держать E — подлатать (поднять): одна иконка, клавиша на ней заливается по ходу лечения (pixui.js --f-hold)
  if (it.heal) { const ic = `<i class="khold k${Math.round(clamp(it.heal.healT / HEAL_HOLD, 0, 1) * 6)}"></i>`; return it.talk ? `${E} <b style="color:${allyCol(it.heal)}">${it.heal.def.nm}</b> ${ic}` : ic; }
  if (it.ally) return `${E} <b style="color:${allyCol(it.ally)}">${it.ally.def.nm}</b>`;
  if (it.station) return stationText(it.station.id);
  if (it.pick) {
    const k = it.pick;
    if (k.pedestal && k.pedestal.lockedTre) return 'Сначала зачисти комнату';
    const pr = k.price ? ` за <span style="color:#ffd060">${k.price}</span>${coins < k.price ? ' (не хватает)' : ''}` : '';
    if (k.kind === 'buff') { const b = BUFF_BY_ID[k.buff]; return `${E} ${k.price ? 'Купить' : 'Взять'} ${b.ic} ${b.nm}${pr}<br><span style="color:#c8c0a8">${b.ds}</span>`; }
    if (k.kind === 'gun') { const g = k.gun; const mods = [...(g.affixes || []).map((a) => AFFIXES[a].nm), ...(g.defects || []).map((d) => DEFECTS[d].nm)].join(', '); return `${E} ${k.price ? 'Купить' : 'Взять'} «${GUNS[g.id].nm}»${mods ? ' (' + mods + ')' : ''}${pr}`; }
    if (k.kind === 'repair') return `${E} Купить ремкомплект${pr}`;
    if (k.kind === 'orb') return `${E} Шар`;
  }
  if (it.prop) {
    const t = it.prop.def.interact, z = W.run.zoneIdx;
    if (t === 'parking') return `${E} Паркомат · ${parkingFee(W.run)} ◉`;
    if (t === 'vending') return `${E} Торговый автомат`;
    if (t === 'forge') return `${E} Мастерская: ${W.player.gun()?.defects?.length ? 'убрать дефект' : 'новый аффикс'} стволу за ${150 + z * 50}`;
    if (t === 'augment') return `${E} Станция: улучшение тела за ${200 + z * 60}`;
    if (t === 'altar') return `${E} Алтарь: отдать 15 макс. HP за редкую находку`;
    if (t === 'mystery') return `${E} Загадочный ящик: 200`;
    if (t === 'safe') return `${E} Открыть сейф`;
    if (t === 'terminal') return `${E} Инфотерминал: сводка`;
    if (t === 'evac') return `${E} Терминал эвакуации`;
  }
  if (it.floor) return '';
  if (it.vendor) return `${E} <b style="color:${it.vendor.def.col}">${it.vendor.def.nm}</b> <span style="color:#c8c0a8">${it.vendor.def.role}</span>`;
  if (it.exit) {
    const q = it.exit, lb = q.label;
    if (q.act === 'evac' || q.home) return `${E} ${lb || 'Эвакуироваться'} <span class="krv">${carriedValue(W.run)}<i class="kr"></i></span>`;
    if (q.act === 'back') return `${E} ${lb || 'Назад: ' + ZONES[q.prev].nm}`;
    if (q.act === 'boss') return `${E} ${lb || 'К боссу'}`;
    return `${E} ${lb || ZONES[q.to].nm + ((LINKS[W.zoneId] || {})[q.to] ? ': ' + LINKS[W.zoneId][q.to] : '')}`;
  }
  return '';
}
const allyCol = (a) => '#' + a.def.col.toString(16).padStart(6, '0');
// Итог выбираем при оплате. Промежуточные силуэты не являются подбираемыми вещами.
function beginDraw(pr) {
  const room = W.room, state = room.cell.state;
  const gun = Math.random() < .08 ? null : makeLootGun(rollGunDrop());
  const reward = { gun, x: pr.x, y: pr.y + 1.18 * pr.s, z: pr.z };
  (state.draws ||= {})[pr.key] = reward;
  pr.used = true;
  const stage = new THREE.Group();
  room.group.add(stage);
  (room.draws ||= []).push({ pr, reward, stage, age: 0, index: -1 });
}

function awardDraw(key, reward) {
  const { gun, x, y, z } = reward;
  if (gun) spawnPickup('gun', new THREE.Vector3(x,y,z), { gun, float:y, drawKey:key });
  else {
    spawnLoose('teddy', x, y, z);
    reward.taken = true;
    hud.toast('Мишка. Просто мишка.');
  }
}

const reel = ['epistol','shotgun','xbow','smg','railgun','carbine','vanquish','sniper'];
function tickDraws(room, dt) {
  const list = room?.draws;
  if (!list?.length) return;
  for (let i = list.length - 1; i >= 0; i--) {
    const draw = list[i], { pr, reward, stage } = draw;
    const t = draw.age += dt;
    const open = Math.min(1,t/.42);
    pr.obj.getObjectByName('relayLid').rotation.x = -1.86 * (1 - (1-open)**3);
    if (t < .25) continue;
    const lift = Math.min(1,(t-.25)/.54);
    stage.position.set(pr.x, reward.y - .59 * pr.s * (1-lift)**2, pr.z);
    const u = Math.min(1,(t-.25)/2.05);
    const index = Math.min(reel.length-1, Math.floor(reel.length * (1 - (1-u)**1.8)));
    if (index !== draw.index) {
      draw.index = index;
      stage.clear();
      const mesh = gunModel(reel[index], { noRoll:true }).obj;
      mesh.rotation.y = Math.PI / 2;
      const bounds = new THREE.Box3().setFromObject(mesh);
      mesh.position.sub(bounds.getCenter(new THREE.Vector3()));
      stage.add(mesh);
      draw.size = .77 * pr.s / Math.max(.1,bounds.max.x - bounds.min.x);
      audio.play('btn0', { vol:.3, rate:1.55-index*.1 });
    }
    const fade = clamp((t-2.08)/.32,0,1);
    stage.rotation.y = pr.rot + Math.sin(t*3)*.25;
    stage.scale.setScalar(draw.size * lift * (1-fade));
    pr.obj.scale.setScalar(pr.s * (1-fade*fade));
    if (t < 2.4) continue;
    list.splice(i,1);
    room.group.remove(stage, pr.obj);
    pr.alive = false;
    if (pr.fixed) W.phys.removeBody(pr.fixed.body, pr.fixed.collider);
    floorPropGone(pr);
    for (const l of room.lights) if (l.prop === pr) l.dead = true;
    if (!W.noFlash) W.fx?.ring(stage.position.clone(), .85, 0x98f1ef, .34);
    awardDraw(pr.key, reward);
    audio.play('jewel', { vol:.8 });
  }
}

function doInteract(it) {
  const S = W.player.stats, z = W.run.zoneIdx;


  if (it.rangeButton) { resetRange(it.rangeButton); audio.play('btn0',{vol:.65}); return; }
  if (it.npc) { emit('npcTalk', it.npc); return; }
  if (it.ally) { emit('allyTalk', it.ally); return; }
  if (it.station) { emit('station', it.station.id); return; }
  const pay = (n) => { if (W.run.coins < n) { audio.play('empty', { vol: 0.6 }); hud.toast('Не хватает монет'); return false; } W.run.coins -= n; audio.play('buy', { vol: 0.8 }); hud.update(); return true; };
  if (it.pick) {
    const k = it.pick;
    if (k.pedestal && k.pedestal.lockedTre) return;
    if (k.price && !pay(k.price)) return;
    if (k.shopItem) k.shopItem.sold = true;
    if (k.drawKey) W.room.cell.state.draws[k.drawKey].taken = true;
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
    if (t === 'parking') {
      const room = W.room, s = room.point;
      if (s?.trial?.kind !== 'parking' || pr.used || pointWon()) return;
      const meta = W.test ? null : loadRaid();
      if (meta && trialDone(meta,s)) { W.run.meta=meta; pr.used=true; return; }
      if (!pay(parkingFee(W.run))) return;
      if (meta) {
        winPoint(meta,s);
        saveRaid(meta);
        W.run.meta=meta;
      }
      room.cell.trialWon = pr.used = true;
      hud.toast(`Новая точка высадки: ${s.nm}`, 5000);
      return;
    }
    if (t === 'terminal') { openTerminal(pr); return; }
    if (t === 'evac') { openEvac(); return; }
    if (t === 'vending') { openVending(pr); return; }
    if (t === 'forge') { const g = W.player.gun(); if (!g || !pay(150 + z * 50)) return; if (g.defects?.length) { const d = g.defects.pop(); hud.toast(`Убран дефект: ${DEFECTS[d].nm}`); } else { const a = rollAffix(g); if (a) { g.affixes.push(a); hud.toast(`Аффикс «${AFFIXES[a].nm}»: ${AFFIXES[a].ds}`); W.player.equip(W.player.active, true); } else hud.toast('Стволу больше некуда'); } audio.syn('hammer', { vol: 0.8 }); }
    if (t === 'augment') { if (!pay(200 + z * 60)) return; pr.used = true; const pool = ['swift', 'katana', 'carbon', 'flywh', 'vest', 'medkit', 'revive', 'collect'].filter((id) => !W.run.owned[id] || BUFF_BY_ID[id].stack); offerCards('СТАНЦИЯ УЛУЧШЕНИЙ', shuffle(pool).slice(0, 3)); }
    if (t === 'altar') { if (S.maxHp <= 40) { hud.toast('Корпус не выдержит'); return; } S.maxHp -= 15; S.hp = Math.min(S.hp, S.maxHp); pr.used = true; audio.play('dth2', { vol: 0.6 }); const ids = []; for (const b of shuffle(BUFFS.slice())) { if (['epic', 'legend', 'rare'].includes(b.rr) && (!W.run.owned[b.id] || b.stack)) ids.push(b.id); if (ids.length >= 3) break; } offerCards('ЖЕРТВА ПРИНЯТА', ids); }
    if (t === 'mystery') { if (!pr.used && pay(200)) beginDraw(pr); return; }
    if (t === 'safe') { pr.used = true; for (let i = 0; i < 8; i++) spawnPickup('coin', new THREE.Vector3(pr.x, 1, pr.z), { value: 5 }); audio.syn('metal', { vol: 0.7 }); }
    hud.update(); return;
  }
  if (it.vendor) { openShop(it.vendor); return; }
  if (it.exit) {
    const ex = it.exit;
    if (W.run.leaving) return;
    if (ex.act === 'evac' || ex.home) { W.run.leaving = true; endRun(true); return; }
    // служебный ход точки высадки: сразу в комнату босса этажа, как будто вошла в её дверь; этаж остаётся, вернуться можно
    if (ex.act === 'boss') {
      const b = [...W.floor.cells.values()].find((c) => c.type === 'boss'); if (!b) return;
      const d = [0, 1, 2, 3].find((s) => b.doors[s]);
      transition(() => loadRoom(b, d == null ? null : OPP[d]));
      return;
    }
    // затемнение → катсцена перехода → затемнение → новая зона. Назад — тоже переход: зона та, откуда пришла, а рейд идёт дальше
    // (сложность растёт, пройденные дороги остаются пройденными). Уже уходим — второй раз не срабатывает
    W.run.leaving = true;
    const from = W.zoneId, to = ex.act === 'back' ? ex.prev : ex.to, idx = W.run.zoneIdx + 1;
    W.run.route.push(to);
    zoneTransit(from, to, isEndZone(to, W.run.route) ? 'КОНЕЦ ДОРОГИ' : `ЗОНА ${W.run.route.length}`, () => startZone(idx));
  }
}
function takeGun(g) {
  const p = W.player; const isE = PROJ[GUNS[g.id].proj].electro;
  let slot = isE ? 'electro' : !p.slots.secondary ? 'secondary' : (p.active === 'secondary' ? 'secondary' : 'primary');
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
  H.underBridge = () => {
    const c=W.room.cell;
    const dest=W.floor.cells.get(W.floor.key(c.x,c.y-1));
    if(dest?.tplName==='pro_pipe')loadRoom(dest,0);
  };
  H.usePackGun = useShortcut;
  H.hotbar = p => tickBar(p,(item,key)=>{
    if (item.it.id !== 'multitool') return useShortcut(p,item,key);
    const target=hackTarget(p);
    if(target && hackOptions(target).tool && canHack(p)) beginHack(p,ASSETS.multitool,target);
    else audio.play('empty',{vol:.4});
  });
  H.healFromInv = () => healFromInv();
  H.buffs = () => hud.buffs();
  H.toast = (t) => hud.toast(t);
  H.subtitle = (who, l, actor) => {
    let duration;
    if (who === 'Динамики') duration = audio.worldLine('metroPA', l);
    else if (who !== 'Система' && who !== 'Манекен') duration = audio.worldLine('hostile', l, actor || W.boss);
    hud.subtitle(who, l, Math.max(2600, duration || 0));
  };
  H.hurtDir = (d) => hud.hurtDir(d);
  H.takeGun = (g) => takeGun(g);
  H.orb = () => offerCards('ШАР', cardChoices(W.player.stats.sphereCards));
  H.combatStart = () => audio.setIntensity(0.75);
  H.noise = (pos, r) => { for (const e of W.enemies) if (!e.dead && e.hear) e.hear(pos, r); };
  H.enemyHit = (e, dm, o) => { if (!(o && o.source && o.source.isAlly)) hud.hit(false); if (o && o.point) hud.dmgNum(o.point, dm, o.crit); };   // попадания спутницы — без маркера Санко
  // в ход врага W.player может быть подменён спутницей (enemies.js update): Санко — W.heroRef
  H.enemyKilled = (e, o) => {
    const HP = W.heroRef || W.player;
    W.run.kills++; hud.hit(true);
    if (!W.test) combatXP(W.room, e);
    const S = HP.stats;
    if (S.lifesteal) HP.heal(S.lifesteal);
    HP.streak++; HP.streakT = 3;
    if (S.flywheel) { HP.flywheel = Math.min(3, (HP.flywheel || 0) + 1); clearTimeout(HP._fwT); HP._fwT = setTimeout(() => (HP.flywheel = 0), 4000); }
    if (!e.isBoss && !e.isNest && !e.noDrop) dropLoot(e.chestPos(), 'any', e.def.coins || 4);
    if (e.onKilled) e.onKilled(e);   // обучение: свой лут (Двойка V2 — монеты на 600)
    // элитные андроиды изредка оставляют детали — это уже хабар
    if (e.elite && !e.isBoss && Math.random() < 0.5) addBody(e);
    const g = HP.gun(); if (g && (g.affixes || []).includes('vamp') && Math.random() < 0.5) spawnPickup('hp', e.chestPos(), { value: 6 });
    W.hitstop = 0.04;
  };
  // катсцена после боя (спасение в обучении): с поля убрать всех — враги и босс (у Boss нет remove), их ловушки, пули, обломки
  H.clearFight = () => {
    for(const enemy of W.enemies)enemy.cityWing?.dispose();
    for (const e of W.enemies) { try { if (e.remove) e.remove(); else { if (e.group && e.group.parent) e.group.parent.remove(e.group); if (e.rig && e.rig.dispose) e.rig.dispose(); if (e.laser) W.scene.remove(e.laser); e.removed = true; } } catch (er) { console.warn('clearFight', er); } }
    W.enemies = []; W.boss = null; hud.boss(null);
    for (const h of W.hazards) { try { h.dispose && h.dispose(); } catch (er) { } } W.hazards = [];
    clearProjectiles(); clearGibs(); director.alert = false;
    if (W.room) W.room.calm = true;   // запоздалые волны (таймеры) — сразу прочь, см. update
  };
  H.playerDied = () => {
    const fallen=W.player;
    if(!W.test&&!W.run?.tutorial&&W.boss?.id==='club_free'&&!W.boss.dead&&!W.boss.clubIntro){
      emit('hangakuDefeat');
    }
    audio.play('rayout',{vol:.6,rate:.5});
    audio.play('empty',{vol:.7,rate:.5,delay:1.5});
    // Normal raids settle on the final shutdown frame, even at a low frame rate.
    if(!W.run?.tutorial && !W.test)return;
    setTimeout(()=>{
      if(W.player!==fallen||!fallen.dead)return;
      if(W.run?.tutorial)emit('tutorialDied');else endRun(false);
    },1950);
  };   // обучение — дальше катсцена, рейд не засчитывается
  H.bossKilled = (b) => {
    if (!W.test) combatXP(W.room, b, true);
    setTimeout(() => music.play(W.zoneId), 3500); W.slowT = 1.5; audio.setIntensity(0.1); W.run.bosses = (W.run.bosses || 0) + 1; emit('storyBoss', b); const R = W.room; if (R && R.cell.type === 'boss') setTimeout(() => { if (W.room === R) spawnEvacTerminal(R, true); }, 1600); };
  // мини-босс сдался (бой не насмерть): в комнате точки высадки это решённая дилемма, поезд теперь возит сюда.
  // В счёт убитых боссов не идёт. Катсцену перед боем ставят в редакторе катсцен: случай boss:club_free
  H.bossYield = (b) => {
    if(b.id==='club_free'){W.run.hangakuPresent=true;music.play('club');}
    W.slowT = 0.8; audio.setIntensity(0.1);
    const R = W.room, s = R && R.point; if (!s) return;
    R.cell.trialWon = true;
    if (W.test) { hud.toast(`Точка высадки: ${s.nm} (тест, не сохраняется)`, 4000); return; }
    const mm = loadRaid();
    if(b.id==='club_free'&&mm.story?.flags){
      const flags=mm.story.flags;
      const replay=flags.replayHangaku || flags.hangaku_rematch;
      delete flags.hangaku_rematch;
      delete flags.replayHangaku;
      if(replay && trialDone(mm,s)){saveRaid(mm);W.run.meta=mm;}
    }
    if (winPoint(mm, s)) { saveRaid(mm); W.run.meta = mm; hud.toast(`Новая точка высадки: ${s.nm}`, 5000); }
  };
  H.playerHurt = (d) => { if (W.run) W.run.dmgTaken = (W.run.dmgTaken || 0) + d; };
  H.lootFromProp = (c, kind) => dropLoot(c, kind, kind === 'any' ? 3 : 0);
  // подмога (Четвёрка V2 зовёт, когда своих мало); в обучении её нет
  // подкрепление Четвёрки: прибывает (вертолёт или дыра в стене — arrivals.js)
  H.reinforce = (n) => { const R = W.room; if (!R || (W.run && W.run.tutorial)) return; const at = W.nav.randomFree(W.player.pos, 9); arriveAll(Array.from({ length: n }, () => ({ type: pick(['Relay', 'Relay', 'Warden']), pos: landPos(at.clone().add(new THREE.Vector3(rand(-1.2, 1.2), 0, rand(-1.2, 1.2)))), opts: {} }))); };
  H.bossSummon = (b, type, n) => { for (let i = 0; i < n; i++) { const pos = b.pos.clone().add(new THREE.Vector3(rand(-3, 3), 0, rand(-3, 3))); pos.x = clamp(pos.x, -W.room.hw + 1, W.room.hw - 1); pos.z = clamp(pos.z, -W.room.hd + 1, W.room.hd - 1); const e = spawnEnemy(type, pos, { aware: true, hpMul: 0.7 }); e.notice(W.player.pos, true); W.fx.smoke(pos.clone().setY(.5), 5); } };
  H.bossRaise = (b, n) => { const corpses = W.enemies.filter((e) => e.dead && e.rig && !e.removed && !e.isBoss); for (let i = 0; i < n; i++) { const c = corpses[i]; const pos = c ? c.pos.clone() : W.nav.randomFree(W.player.pos, 6); if (c) c.remove(); const e = spawnEnemy(c ? c.type : 'Splice', pos, { aware: true, hpMul: 0.6 }); e.notice(W.player.pos, true); W.fx.emit(pos.x, 0.5, pos.z, 25, { col: 0xb080ff, speed: 2, life: .8, size: .08, grav: -2 }); } };
  H.architectWalls = (b, n) => { for (let i = 0; i < n; i++) { const at = W.nav.randomFree(W.player.pos, 3.5); if (at.distanceTo(W.player.pos) < 2.5) continue; raiseWall(at, Math.random() < 0.5 ? 0 : Math.PI / 2); } };
  H.spawnQuartet = (boss, kinds) => { const R = W.room; boss.quartet = kinds.map((k, i) => { const a = i / 4 * Math.PI * 2; const e = spawnEnemy(k, new THREE.Vector3(Math.cos(a) * R.hw * 0.5, 0, Math.sin(a) * R.hd * 0.5 - 2), { aware: true, hpMul: 3.2 }); e.bossMember = true; e.notice(W.player.pos, true); return e; }); boss.quartetMax = boss.quartet.reduce((s, m) => s + m.maxHp, 0); };
  H.dropPropAt = (id, c) => { spawnLoose(id, c.x, 0.5, c.z); };
  H.spawnAt = (type, pos, o = {}) => { const e = spawnEnemy(type, pos, { aware: true, ...o }); e.notice(W.player.pos, true); W.fx.smoke(pos.clone().setY(0.6), 4); };
  H.propDamaged = (pr, dir) => { floorPropGone(pr, dir); onPropDamaged(pr, dir); };
  H.propDestroyed = (pr, dir) => { onPropDestroyed(pr, dir); lootPropGone(pr, dir); floorPropGone(pr, dir); };
  H.overflowItem = dropItem;
  H.kick = (c, dir) => kickLoot(c, dir);   // пинок по тайнику (raidinv.js)
  H.shotRay = (o, d) => onShotRay(o, d);
  H.explosion = explodeLocks;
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
const cityLines = [
  'Доброе утро. Сегодня всем спокойно.',
  'Ваши люди спят, им тепло, им снятся хорошие сны.',
  'Сейчас все в безопасности. Сейчас точно.',
  'Я проверила каждого.',
  'Если вы устали, ремонтные станции работают.'
];
function cityVoice(dt) {
  const r = W.room;
  if (W.zoneId !== 'town' || !r || r.indoor || r.barman || r.point?.id === 'club' || W.run.tutorial || W.inTransit) return;
  if (r.locked || W.enemies.some(e => !e.dead && e.aware)) {
    audio.worldLines?.delete('drema');
    return;
  }
  W.run.cityVoiceT = (W.run.cityVoiceT ?? 6) - dt;
  if (W.run.cityVoiceT > 0 || W.allies?.some(a => a.talk > 0)) return;
  const i = W.run.cityLine ?? 0;
  audio.worldLine('drema', cityLines[i]);
  W.run.cityLine = (i+1) % cityLines.length;
  W.run.cityVoiceT = 38 + Math.random()*19;
}
function showAccess(p,target){
  if(!canHack(p))return;
  clearAccess();disposeFloor();hud.prompt(null);
  const h=p.hack={target,manual:true};
  W.mode='hacking';input.unlock();input.clear();
  h.challenge=terminal(p,target,action=>{
    if(p.hack!==h)return;
    endHack(p);input.clear();
    if(action==='bypass')openHackPanel(p,target,h.challenge.overlay);
    else {W.mode='play';input.lock($('gl'));}
  });
}
function openHackPanel(p,target,screen) {
  if(!canHack(p))return;
  const {profile,manual,tool}=hackOptions(target);
  if(!manual&&!tool)return;
  const h=p.hack={target,manual:true};
  W.mode='hacking';
  input.unlock();input.clear();hud.prompt(null);
  const sound=kind=>audio.play(kind==='error'?'empty':kind==='done'?'jewel':kind==='alarm'?'btn1':'btn0',
    {vol:kind==='tick' ? .16 : kind==='alarm' ? .25 : .4,rev:0,rate:kind==='alarm'?1.5:1});
  function finish(status) {
    if(p.hack!==h)return;
    if(W.mode!=='hacking'){endHack(p);return;}
    try {
      if(status==='success' && !finishHackLoot(p))hud.toast('Цель недоступна');
      if(status==='timeout'){sound('error');hud.toast('Время вышло');}
    } finally {
      endHack(p);input.clear();W.mode='play';
      if(status==='success'&&target.spilled&&['atm','computer'].includes(target.kind))showAccess(p,target);
      else if(status==='timeout')input.active=true;
      else input.lock(document.getElementById('gl'));
    }
    if(status==='auto' && hackOptions(target).tool)beginHack(p,ASSETS.multitool,target);
  }
  function startManual(){
    profile.order=target.hackOrder ||= lockOrder(profile.level);
    h.challenge=startChallenge(profile,target.nm,sound,finish,screen);
  }
  if(tool)h.challenge=chooseHack(target.nm,profile,manual,mode=>{
    if(mode==='manual' && manual)startManual();
    else finish(mode);
  },screen);
  else startManual();
}
export function update(dt) {
  if(wakeStart!==null){
    if(!wakeStart){
      wakeStart=performance.now();
      audio.syn('wakeVision',{vol:.7});
    }
    const phase=W.run?.hub && W.mode==='play' ? Math.min(1,(performance.now()-wakeStart)/1500) : 1;
    W.post.uniforms.uWake.value=quietSignal()?1:phase;
    if(phase===1){
      document.body.classList.remove('waking');
      wakeStart=null;
    }
  }
  if(tickSignal(dt) && !W.run?.tutorial && !W.test){endRun(false);return;}
  if (W.prof) { W.prof.cur = {}; _pt = performance.now(); }
  if (fadeTarget !== fade) fade = clamp(fade + Math.sign(fadeTarget - fade) * dt * 6, 0, 1);
  // переход ждёт полного затемнения; если экран уже чёрный (пропустила катсцену перехода, пока шла прогрузка) — сразу
  if (fade >= 1 && pendingTransition) { const f = pendingTransition; pendingTransition = null; f(); warmRoom(() => { if (!pendingTransition) fadeTarget = 0; }); }
  W.post.uniforms.uFade.value = wakeStart && quietSignal() ?
    Math.max(fade,1-(performance.now()-wakeStart)/1500) : fade;
  if (W.mode !== 'play' && audio.railVoice) audio.railTick(null);
  if (W.mode !== 'play') {clearAccess();disposeFloor();}   // выноска вещи на полу — только в игре
  if (W.run && W.run.hub && W.room && W.room.trains && W.mode !== 'pause') updateTrains(dt);
  if (W.mode !== 'hacking' && W.player?.hack?.challenge) endHack(W.player);
  if (W.mode === 'hacking') {
    const h=W.player?.hack;
    if (!h?.challenge) { W.mode='play';input.clear();return; }
    h.challenge.update();
    return;
  }
  if (W.mode === 'cut') { updateCut(dt); return; }
  // кино (сцены, катсцены) и редактор катсцен: персонажи живут, камерой правит сцена или редактор
  if (W.mode === 'cine' || W.mode === 'edit') {
    updateVendor(dt);
    const p = W.player, wk = p ? p.cutWalk || 0 : 0;   // катсцена: Санко идёт (доля скорости бега) или держит позу
    if (p) { p.faceTick(dt); if (!p.dead) p.rig.locomotion(dt, wk, 0, Math.abs(wk) * 5, { pose: wk ? undefined : p.cutPose && p.rig.actions[p.cutPose] ? p.cutPose : p.talk > 0 && p.rig.actions.Talk ? 'Talk' : undefined }); p.rig.update(dt); if (p.life && p._unarmed && !p.dead) p.life.update(dt, { talking: p.talk > 0, listening: p.talk <= 0, work: false, still: !wk }); if (!p.dead && W.cineLook) p.rig.headLook(W.cineLook, 0.9, 1.1); }
    // босс в кадре: дышит; актёр катсцены — идёт (cutWalk) и смотрит (lookTarget)
    const b = W.room?.clubActor || W.boss; if (b && (!b.dead || b.yielded) && b.vel && b.animate && !(b.takano?.mode === "intro" && b.takano.launch >= 0)) { const bw = b.cut ? b.cutWalk || 0 : 0, f = b.forward(); b.vel.set(f.x * bw * 4, 0, f.z * bw * 4); b.animate(dt); if (b.lookTarget && b.rig) b.rig.headLook(b.lookTarget, 0.9, 1.1); }
    for (const a of W.allies || []) if (a.cineTick) a.cineTick(dt);   // разговор со спутницей в рейде: стоит, слушает, говорит
    if (W.mode === 'cine' && W.cineTick) W.cineTick(dt);
    if (W.mode === 'edit' && W.editTick) W.editTick(dt);
    W.post.uniforms.uHurt.value = 0; W.post.uniforms.uLow.value = 0;   // красная кайма боя в кадре не нужна
    updateMist(dt, W.camera); updateSky(dt, W.camera); updateEnv(dt); updateClub(dt); W.fx.update(dt, W.camera); W.time += dt; PS1.uniforms.uTime.value = W.time;
    return;
  }
  if (W.mode === 'shop') { updateMist(dt, W.camera); updateSky(dt, W.camera); updateShop(dt); W.fx.update(dt, W.camera); PS1.uniforms.uTime.value = (W.time += dt * 0.0); return; }
  if (W.mode === 'inv' && W.run?.tutorial) W.hooks.lessonInventory?.();
  if (W.mode !== 'play') return;
  cityVoice(dt); audio.tickLines(dt);
  if (W.room && W.room.cutZones && W.hooks.cutZones) W.hooks.cutZones();
  if (W.run?.tutorial) {
    W.hooks.tutorialTick(dt);
    if(W.mode!=='play')return;
    if(W.room.lessonGate && W.hooks.lessonReady()){
      W.room.lessonGate=false;
      openGates(W.room);
    }
  }
  // замедление после босса / хитстоп
  let sdt = dt;
  if (W.slowT > 0) { W.slowT -= dt; sdt *= 0.35; }
  if (W.hitstop > 0) { W.hitstop -= dt; sdt *= 0.1; }
  W.post.uniforms.uSlow.value = W.slowT > 0 ? 0.6 : 0;
  W.time += sdt; W.gtime += sdt;
  runTimers(); pm('timers');
  const p = W.player;
  if (p.hack && (pendingTransition || !advanceHack(p, sdt))) endHack(p);
  if (p.hack && !p.hack.manual && p.hack.time+1e-8>=MULTITOOL_SECONDS) {
    const target=p.hack.target;
    if(finishHackLoot(p))audio.play('jewel',{vol:.4,rev:0});
    else hud.toast('Цель недоступна');
    endHack(p);
    if(target.spilled&&['atm','computer'].includes(target.kind)){showAccess(p,target);return;}
  }
  if (input.pressed('inv') && !p.dead && !p.hack) { openInv(null); return; }   // в Убежище — тоже инвентарь Санко (склад — только у станции «Склад»)
  tickDraws(W.room, sdt);
  updateLootFx(W.time);
  updateVendor(sdt);
  pm('misc'); p.update(sdt); pm('player');
  if (p.gunId==='railgun' || audio.railVoice) audio.railTick(p.dead ? null : p.gun(),p.pulseShot);
  p.updateCamera(W.camera, dt);
  positionQuickItem(p,W.camera);
  updateMist(sdt, W.camera); updateSky(sdt, W.camera); updateEnv(sdt); updateClub(dt); pm('sky');
  if (W.debugCam) { W.camera.position.copy(W.debugCam.pos); W.camera.lookAt(W.debugCam.target); }
  director.update(sdt); pm('director');
  updateAllies(sdt); pm('allies');
  // после боя (катсцена спасения) комната «спокойна»: запоздалые волны по таймерам сразу убираются
  if (W.room && W.room.calm && W.enemies.length) W.hooks.clearFight();
  for (let i = W.enemies.length - 1; i >= 0; i--) { const e = W.enemies[i]; e.update(sdt); if (e.removed) W.enemies.splice(i, 1); }
  const guest=W.room.searchingHangaku;
  if(guest && W.mode==='play' && guest.brawl.search(sdt)){
    W.room.searchingHangaku=null;
    beginBoss(guest);
  }
  pm('enemies'); updateOffice(sdt); updateGimmicks(sdt); pm('gimmicks');
  updateProjectiles(sdt); pm('projectiles');
  for (let i = W.hazards.length - 1; i >= 0; i--) { const h = W.hazards[i]; h.update(sdt); if (h.done) { h.dispose && h.dispose(); W.hazards.splice(i, 1); } }
  pm('hazards'); W.phys.step(sdt, onContactForce); pm('physics');
  updatePickups(sdt); updateFloor(sdt); tickFresh(sdt); pm('pickups');
  W.fx.update(sdt, W.camera); pm('fx');
  // свет: мерцание
  if (W.room.lightCands && W.room.lightCands.length > W.room.poolN && W.time - W.room.lightT > 0.25) { W.room.lightT = W.time; assignLights(W.room); }
  for (const l of W.room.activeLights || []) {
    if (!l.light) continue;
    if (l.out) {
      l.k -= dt * 4;
      if (l.k > 0 && !l.dead) { l.light.intensity = l.base * l.k * (l.flicker ? flickerK(l, W.time) : 1); continue; }
      const i = W.room.slots.indexOf(l); l.light.intensity = 0; l.light = null; l.out = false; l.k = 0; if (i >= 0) W.room.slots[i] = null;
      continue;
    }
    if (l.dead || (l.prop && !l.prop.alive)) { l.light.intensity = 0; continue; }
    if (l.k < 1) { l.k = Math.min(1, l.k + dt * 3); if (!l.flicker) l.light.intensity = l.base * l.k; }
    if (l.flicker) l.light.intensity = l.base * l.k * flickerK(l, W.time);
    if (l.prop && l.prop.obj && l.prop.rec) { const pp = l.prop.obj.position; l.light.position.set(pp.x, pp.y + (l.y - l.prop.y) * 0.6, pp.z); }
  }
  // знаки у дверей: ритм света и колыхание ткани (doormarks.js); в режиме без мерцания знаки горят ровно, это решает сам tickMarks
  tickMarks(W.room.marks, W.time, dt);
  // фонарик
  { const fl = W.flashlight, on = W.room.dark && !p.dead; fl.intensity += ((on ? 30 : 0) - fl.intensity) * Math.min(1, dt * 6); if (fl.intensity > 0.05) { fl.position.copy(p.headPos()).add(new THREE.Vector3(0, 0.1, 0)).addScaledVector(p.forward(), 0.3); if (W.aimPoint) fl.target.position.copy(W.aimPoint); } }
  // огонь реквизита
  for (const pr of W.room.props) if (pr.fire && pr.alive && Math.random() < 0.6) W.fx.fire(new THREE.Vector3(pr.x + rand(-.15, .15), (pr.def.h || .5) + 0.1, pr.z + rand(-.15, .15)), 1);
  // вода
  W.room.updateFalls?.(W.time,sdt);
  W.room.flowFoam?.(W.time);
  for (const m of W.room.waterAnim || []) if (m.material.map) m.material.map.offset.x = (W.time * 0.03) % 1;
  // эскалаторы: ступени сдвигаются на одну по кругу
  for (const e of W.room.escalators || []) { const f = (W.time * e.speed) % 1; e.mesh.position.set(e.dx * f, e.dy * f, e.dz * f); }
  // крыши
  // stay — здание с выключенными прятками: этажи и крыша видны всегда
  // запас 0,3 м (2026-12-03): спрятанное возвращается, только когда Санко отошла от края на 0,3 м или поднялась на этаж.
  // Без запаса на лестнице и на пороге высота и место дрожат на сантиметры — этаж сверху мигал каждый кадр
  for (const rf of W.room.roofs || []) { const m0 = rf.hid ? 0.3 : 0; const inside = !rf.stay && Math.abs(p.pos.x - rf.x) < rf.w / 2 + m0 && Math.abs(p.pos.z - rf.z) < rf.d / 2 + m0 && (rf.y == null || p.pos.y < rf.y - 0.3 + m0); rf.hid = inside; for (const m of rf.meshes) m.visible = !inside; }
  // выходы мерцают
  // зоны выхода: видны, пока открыты; заливка дышит, после победы над боссом короткая вспышка
  { const wk = W.room.exitWake != null ? Math.max(0, 1 - (W.time - W.room.exitWake) / 1.2) : 0;
    for (const ex of W.room.exits || []) if (ex.group) { const on = exitOn(ex); ex.group.visible = on; if (on) { ex.fill.material.opacity = 0.14 + Math.sin(W.time * 3) * 0.06 + wk * 0.5; ex.line.opacity = 0.75 + Math.sin(W.time * 3) * 0.15; } } }
  // ворота
  updateLocks(W.room,dt);
  for (const g of W.room.gates || []) { const target = g.open ? 1 : 0; g.t += (target - g.t) * Math.min(1, dt * 4); gateAnim(g, W.time); }
  pm('room'); checkClear(); checkDoors(); pm('clear');
  // взаимодействие
  const it = p.hack ? null : nearestInteract();
  hud.prompt(p.hack || it?.hack ? null : it ? interactText(it) : null);
  if(it?.hack)disposeFloor();
  accessTick(it?.hack,L=>showAccess(p,L));
  if(W.mode!=='play')return;
  // вещь на полу: E нажать — поднять, E держать — выпить/съесть или взять ствол в руки (floorloot.js)
  const canUse = !p.dead && !p.aiming;
  if (it && it.floor) { if (canUse) floorInteract(it.floor, sdt, input.pressed('use'), input.held('use')); else floorInteract(null); W._useT = 0; for (const a of W.allies || []) if (a.healT || a.healLock) healTick(a, false, sdt); }
  // лечилка спутнице: E держать (и в прицеливании); вне боя короткое нажатие — разговор; остальное — нажатие
  else if (it && it.heal) {
    floorInteract(null);
    const hold = input.held('use') && !p.dead;
    healTick(it.heal, hold, sdt, () => { const c = healItemFor(it.heal); if (c) healAllyWith(it.heal, c); });
    if (hold) W._useT = (W._useT || 0) + dt;
    else { if (it.talk && W._useT > 0 && W._useT < 0.25 && !p.aiming) doInteract({ ally: it.heal }); W._useT = 0; }
  }
  else { floorInteract(null); W._useT = 0; for (const a of W.allies || []) if (a.healT || a.healLock) healTick(a, false, sdt); if (it && !it.hack && !it.floor && input.pressed('use') && !p.aiming) doInteract(it); }
  // HUD
  if (W.boss) hud.boss(W.boss);
  const ae = W.enemies.find((e) => !e.dead && e.hitbox && (() => { const hb = e.hitbox(); if (!hb) return false; const c = hb.caps[0][1]; return W.aimPoint && c.distanceTo(W.aimPoint) < 0.8; })());
  hud.xhair(!!ae);
  {
    const g = p.gun();
    if (g) {
      const d = GUNS[g.id], P = PROJ[d.proj], S = p.stats;
      const sp = p.shotSpread(g) + (p.recoil || 0) * 0.02;
      const mag=d.mag>0 ? effMag(S,g) : 0;
      const energy=g.id==='railgun' && !g.ammoMode;
      const charge=g.id==='rocket' && p.pulseShot ? p.pulseShot.elapsed/p.pulseShot.duration :
        energy ? (p.pulseShot ? p.pulseShot.elapsed : g.cd>0 ? 1-g.cd : null) :
        d.regen && g.loaded<mag ? (g.recharge || 0)/effReload(S,g) : null;
      hud.reticle({ gun: g.id, mag, loaded: energy ? mag : g.loaded, reserve: S.ammo, reserveMax: P.electro ? 0 : S.ammoMax,
        reloadK: g.reloading ? 1 - g.reloadT / Math.max(0.01, g.reloadDuration || effReload(S, g)) : charge, spread: sp, electro: energy || !!P.electro });
    }
  }
  if (input.pressed('map')) hud.toggleMap();
  // эстакада или мост: упала с настила (толчок, баг) — назад на вход, вниз ходить незачем
  if (W.room.deckMask && p.pos.y < -1.5 && !p.dead) p.enterRoom(W.room.entry.clone(), p.yaw);
  // красная вспышка на весь кадр при попадании; в режиме без мерцания — плавно и слабее, без резкого красного
  { const u = W.post.uniforms.uHurt, tgt = Math.max(0, p.hurtT) * 1.6; u.value = W.noFlash ? u.value + (Math.min(0.4, tgt) - u.value) * Math.min(1, dt * 3) : tgt; }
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
