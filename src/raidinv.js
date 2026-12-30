import { raisePda, lowerPda, resetPda, bindLolaPortrait } from './lola.js';
// Хабар в рейде: тайники в комнатах, ящик босса, окно инвентаря (Tab).
// Решение автора 2026-12-09: контейнеры не открываются. Тайник разбивают ногой (F), хабар высыпается на пол (floorloot.js);
// с элит хабар сыплется сразу. Вещь можно выбросить: утащить её мышью за окно инвентаря.
import { deviceModel } from './hackmodels.js';
import { consumeOne } from './loot.js';
import * as THREE from 'three';
import { PIX, setCell, fitCells, kitTabs, kitPanel, emojiIcon, panel as pixPanel, smallText, PAL, cv } from './pixui.js';
import { BUFF_BY_ID } from './roguelite.js';
import { W } from './state.js';
import { openDevice, blastCaches, accessMode } from './locks.js';
import { lockProfile } from './hackgames.js';
import { input } from './input.js';
import { audio } from './audio.js';
import { hud } from './hud.js';
import { GUNS, newGun, RARITY } from './weapons.js';
import { buildProp } from './props.js';
import { makeRng } from './util.js';
import { gearPanels, gearSlot, Inv } from './invui.js';
import { setHints, HINT } from './hints.js';
import { inspectPanel } from './inspect.js';
import { SKILL_RANKS, SKILL_INFO, SKILL_COST } from './skill-info.js';
let rInsp = null;   // панель осмотра справа (inspect.js)
import { CONTAINERS, rollLoot, grid, autoPlace, newUid, ITEMS, isGun, isImp, itemName, gridValue, dims, implantLine, IMPL_TIER, setIcon, itemColor } from './loot.js';
import { gunToItem, loadRaid, saveRaid, implantText } from './raid.js';
import { FRESH_MUL } from './fresh.js';
import { applyItemUse } from './itemuse.js';
import { floorPropGone, spill, dropItem } from './floorloot.js';
import { isAmmo } from './ammo.js';
import { destroyProp } from './combat.js';
import { MATS } from './props.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const item = (id) => { const it = { uid: newUid(), id, x: 0, y: 0, r: 0 }; if (id === 'ammo') it.n = 10 + Math.floor(Math.random() * 25); return it; };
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
  const lootKey=(pr,idx)=>pr.key ? 'prop:'+pr.key : 'p'+idx;
  function addChest(pr,idx) {
    const key=lootKey(pr,idx), kind=pr.id;
    const L={kind,nm:CONTAINERS[kind].nm,prop:pr,key,rich:true,
      get pos(){const v=pr.obj?.position||pr;return new THREE.Vector3(v.x,0,v.z);}
    };
    if(st.pl[key]){L.G=st.pl[key];}
    if(st.spilled?.[key])L.spilled=true;
    L.glint=makeGlint();
    L.glint.position.set(pr.x,(pr.y||0)+(pr.def.h||1)*(pr.s||1)+.35,pr.z);
    room.group.add(L.glint);
    room.loot.push(L);
  }
  // Выбор сохраняется даже если соседний реквизит уничтожен и индексы сдвинулись.
  if(!st.chestKeys){
    const keys=st.chestKeys=[];
    const marked=room.props.filter(pr=>pr.chest && CONTAINERS[pr.id]);
    for(const pr of marked)if(rng()<pr.chest)keys.push(lootKey(pr,room.props.indexOf(pr)));
    if(!marked.length && rng()<chance){
      const cand=room.props.filter(pr=>CHEST_W[pr.id]);
      let q=rng()*cand.reduce((n,pr)=>n+CHEST_W[pr.id],0);
      for(const pr of cand)if((q-=CHEST_W[pr.id])<=0){
        keys.push(lootKey(pr,room.props.indexOf(pr)));
        break;
      }
    }
  }
  room.props.forEach((pr,i)=>{
    if(CONTAINERS[pr.id] && st.chestKeys.includes(lootKey(pr,i)))addChest(pr,i);
  });
  // тайники боссов — из прошлых посещений (разбитые уже высыпались)
  for (const e of st.extra) if (!e.spilled && e.kind !== 'body') addExtraMesh(room, e);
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
  const g = new THREE.Group(); g.position.set(e.x, e.y || 0, e.z); g.rotation.y = e.rot || 0;
  if (e.kind === 'body') {
    const M = (c, emi) => (emi ? new THREE.MeshBasicMaterial({ color: c }) : new THREE.MeshLambertMaterial({ color: c }));
    const r = makeRng(Math.floor(e.x * 100 + e.z * 7) >>> 0);
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(.12 + r() * .25, .05 + r() * .08, .08 + r() * .2), M([0x3a3e46, 0x5a5e66, 0xc8c8c0, 0x2a2a2e][i % 4])); m.position.set((r() - .5) * .9, .04, (r() - .5) * .9); m.rotation.set(r() * .4, r() * 6, r() * .4); g.add(m); }
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.035, 6, 4), M(0xff3020, true)); eye.position.set(.1, .06, 0); g.add(eye); e._eye = eye;
  } else {
    const o = e.starter ? deviceModel('cargo_case') : buildProp(e.kind === 'boss' ? 'mil_crate' : e.prop || 'mil_crate');
    if (e.starter) {
      const reader=o.getObjectByName('ic_reader');
      if (reader) reader.visible=false;
    }
    if (o) { if (e.kind === 'boss') o.scale.setScalar(1.25); g.add(o); }
    if (!e.starter && (e.kind === 'boss' || e.kind === 'reward')) {
      const glow = new THREE.Mesh(new THREE.RingGeometry(.55, .75, 20), new THREE.MeshBasicMaterial({ color: e.kind === 'boss' ? 0xffb347 : 0x8adfff, transparent: true, opacity: .45, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.rotation.x = -Math.PI / 2; glow.position.y = .03; g.add(glow); e._glow = glow;
    }
  }
  room.group.add(g); e._mesh = g;
  const L = { kind: e.kind === 'reward' ? 'mil_crate' : e.kind, nm: e.nm, G: e.G, extra: e, pos: new THREE.Vector3(e.x, e.y || 0, e.z) };
  room.loot.push(L);
  return L;
}
export function starterCase(pos,rot,items) {
  const G=W.run.tutorial?grid(5,3):grid(5,1);
  for (const it of items) autoPlace(G,it);
  return addExtra({starter:true,kind:'reward',nm:W.run.tutorial?'Контейнер':'Оружейный контейнер',x:pos.x,y:pos.y,z:pos.z,rot:rot+Math.PI,G});
}
function addExtra(e) {
  const room = W.room; if (!room) return null;
  room.cell.state.extra ||= [];
  room.cell.state.extra.push(e);
  return addExtraMesh(room, e);
}
// убитая элита: детали и припасы сыплются на пол сразу
export function addBody(enemy, extras = []) {
  const p = enemy.pos;
  const G = rollLoot('body', W.zoneId, W.run.zoneIdx, Math.random, true);
  const items = G.items.splice(0); for (const id of extras) items.push(item(id));
  const at = new THREE.Vector3(p.x, (p.y || 0) + 0.9, p.z), dir = W.player ? new THREE.Vector3(p.x - W.player.pos.x, 0, p.z - W.player.pos.z).normalize() : null;
  const room = W.room;
  setTimeout(() => { if (W.room === room) spill(items, at, dir, true); }, 220);
}
// награда за зачистку / за босса — ящик посреди комнаты
export function rewardCrate(pos, kind, extras = [], nm) {
  const G = kind === 'boss' ? rollLoot('boss', W.zoneId, W.run.zoneIdx, Math.random, true) : rollLoot('safe', W.zoneId, W.run.zoneIdx, Math.random, true);
  if (kind !== 'boss') { G.w = 5; G.h = 4; }
  for (const it of extras) { if (!autoPlace(G, it)) { G.h += 2; autoPlace(G, it); } }
  return addExtra({ kind, nm: nm || (kind === 'boss' ? 'Тайник босса' : 'Ящик с припасами'), x: pos.x, z: pos.z, rot: 0, G });
}
// реквизит с «лутом» разбили — содержимое высыпается на пол
export function propLoot(pos, kindHint) {
  const id = kindHint === 'food' ? (Math.random() < .5 ? 'tushonka' : 'water') : kindHint === 'ammo' ? 'ammo' : kindHint === 'coins' ? 'cash' : null;
  const items = id ? [item(id)] : rollLoot('crate_small', W.zoneId, W.run.zoneIdx).items.splice(0);
  if (items.length) spill(items, pos, null);
}
// монеты больше не катаются по полу — сразу в кошелёк
export function creditCoins(n, pos) {
  const S = W.player.stats; n = Math.round(n * (S.coinMult || 1)); if (n <= 0) return;
  W.run.coins += n; hud.update();
  if (pos && hud.coinNum) hud.coinNum(pos, n);
  audio.play('take', { vol: 0.25, rate: 1.6, pos });
}
// перевод старых выпадений в предметы: hp → изолента, ammo → патроны, bomb → граната, repair → аптечка
export function dropToItems(kind = 'any') {
  const r = Math.random(), S = W.player.stats, out = [];
  if (kind === 'food') out.push('tushonka'); else if (kind === 'ammo') out.push('ammo');
  else if (r < 0.14) out.push('tape'); else if (r < 0.36) out.push('ammo'); else if (r < 0.40) out.push('grenade'); else if (r < 0.42 + (S.luck || 0)) out.push('medkit');
  return out;
}
// Обычные тайники разбивают. У электроники с мультитулом есть отдельное действие.
export function updateLootFx(t) {
  const rank = W.player?.awareness || 0;
  const bright = rank >= 2;
  const pulse = W.noFlash ? 0 : Math.sin(t * 6);
  for (const L of W.room?.loot || []) {
    // пнули, но не разбили — ящик вздрагивает
    if (L.wob > 0) { L.wob = Math.max(0, L.wob - 1 / 60); const o = L.prop ? L.prop.obj : L.extra && L.extra._mesh; if (o) { o.rotation.z = Math.sin(L.wob * 60) * L.wob * 0.25; if (!L.wob) o.rotation.z = 0; } }
    const near = rank > 0 || (W.player && W.player.pos.distanceToSquared(L.prop?.obj?.position || L.pos) < 2.5**2);
    if (L.glint) {
      const full = !L.spilled && (!L.G || L.G.items.length);
      L.glint.visible = !!full && !!near && (bright || W.noFlash || Math.sin(t*2.2+L.glint.position.x)>-.3);
      L.glint.material.opacity = bright ? .85 + pulse*.15 : .55 + pulse*.35;
      L.glint.scale.setScalar((bright ? .62 : .38) + (W.noFlash ? 0 : Math.sin(t*4)*.08));
    }
    const e = L.extra; if (!e) continue; if (e._glow) e._glow.visible = !!near; if (e._glow) e._glow.material.opacity = (L.G && L.G.items.length ? .3 : .06) + Math.sin(t * 3) * .12; if (e._eye) e._eye.visible = !!near && (t * 1.3 + e.x) % 1 < .5; }
}

// ---------------------------------------------------------------- разбить тайник
// пинков до вскрытия: хлипкое — с одного, мебель — с двух, тяжёлое (сейф, машина, контейнер) — с трёх-четырёх; тяжёлое не ломается, а распахивается
const HEAVY = new Set(['car', 'car_burnt', 'truck', 'container', 'safe', 'server', 'console', 'fridge', 'fridge_small', 'generator', 'kiosk', 'checkout', 'dumpster', 'wardrobe', 'locker', 'shelf_metal', 'gondola', 'ws_toolchest', 'ws_shop_bench', 'filing', 'tent', 'bookcase']);
const FLIMSY = new Set(['crate_small', 'box', 'trash_bag', 'fish_crate', 'ammo_box', 'nightstand']);
const kicksFor = (L) => (L.extra ? 2 : L.kind === 'safe' ? 4 : HEAVY.has(L.kind) ? 3 : FLIMSY.has(L.kind) ? 1 : 2);
// расстояние от точки пинка до площади тайника (повёрнутый прямоугольник реквизита или круг ящика)
function kickDist(L, c) {
  const pr = L.prop;
  if (!pr) return Math.max(0, Math.hypot(L.pos.x - c.x, L.pos.z - c.z) - 0.55);
  // физический реквизит (машину) пинок сдвигает: берём, где он сейчас
  const o = pr.rec && pr.obj ? pr.obj : null, px = o ? o.position.x : pr.x, pz = o ? o.position.z : pr.z, rot = o ? o.rotation.y : pr.rot || 0;
  const d = pr.def, s = pr.s || 1, co = Math.cos(rot), sn = Math.sin(rot), dx = c.x - px, dz = c.z - pz;
  const lx = Math.abs(dx * co - dz * sn) - d.w / 2 * s, lz = Math.abs(dx * sn + dz * co) - d.d / 2 * s;
  return Math.hypot(Math.max(0, lx), Math.max(0, lz));
}
const electronic = new Set(['safe','server','console']);
export function hackOptions(target) {
  const profile=lockProfile(target,W.run), inv=W.run.inv;
  if(target.sealed||target.spilled)return {profile,manual:false,tool:null,max:0};
  let tool=null, max=0;
  for(const grid of [inv?.pockets,inv?.backpack,inv?.secure])for(const it of grid?.items||[]){
    if(it.id!=='multitool')continue;
    const power=Math.min(5,(it.power??ITEMS.multitool.power)+profile.rank);
    max=Math.max(max,power);
    if(power>=profile.level && (!tool || power<tool.power))tool={grid,it,power};
  }
  return {profile,manual:profile.manualMax>=profile.level,tool,max};
}
function reachable(L,p){
  return nearDevice(L,p)||!!(!L.spilled&&L.prop?.alive&&L.panels?.some(a=>nearDevice(a,p)));
}
function nearDevice(L, p) {
  return L.prop?.alive && (!L.spilled||L.kind==='computer'||L.kind==='atm') && Math.abs((L.prop.y || 0) - p.pos.y) < 1.6 &&
    kickDist(L, p.pos) <= 1.5 && (!L.G || L.G.items.length);
}
export function hackTarget(p) {
  if (p.dead || !W.room) return null;
  let best = null, dist = Infinity;

  for (const list of [W.room.locks,W.room.loot]) for (const L of list||[]) {
    if (list===W.room.loot && !electronic.has(L.kind)) continue;
    if (!nearDevice(L,p)) continue;
    const dx = L.prop.x - p.pos.x, dz = L.prop.z - p.pos.z, d = Math.hypot(dx,dz);
    if (L.fragile && d>1.05) continue;
    if (d < dist && dx*Math.sin(p.camYaw) + dz*Math.cos(p.camYaw) > (L.fragile ? .965 : .88)*d) {
      const eye = p.headPos(), pr = L.prop;
      const ray = new THREE.Vector3(pr.x, (pr.y || 0) + pr.def.h * (pr.s || 1) * .55, pr.z).sub(eye);
      const length = ray.length();
      const hit = W.phys.ray(eye, ray.normalize(), length);
      if(hit && hit.owner!==pr && hit.owner!==L.door?.prop && !L.panels?.some(a=>a.prop===hit.owner))continue;
      best = L;
      dist = d;
    }
  }
  if(!best)return null;
  const device=best.door||best;
  device.focusProp=best===device?device.panel:best.prop;
  return device;
}
export function findCard(L){
  const I=W.run.inv;
  for(const g of [I?.pockets,I?.backpack,I?.secure]){
    const it=g?.items.find(i=>i.id==='keycard'&&L.cardId&&i.cardId===L.cardId);
    if(it)return {g,it};
  }
}
function issueCard(room,L){
  const st=room.cell.state, cards=st.cards||={};
  if(!cards[L.key]){
    const serial=W.floor.cardSerial=(W.floor.cardSerial||0)+1;
    const cardId=newUid(), tag=cardId.slice(-5).toUpperCase()+'.'+serial;
    cards[L.key]={cardId,tag};
    const it={id:'keycard',uid:newUid(),cardId,tag,r:0,x:0,y:0};
    // Только на стороне входа. Никогда не запираем карту в её же сейфе.
    placeAccessItem(room,it);
  }
  Object.assign(L,cards[L.key]);
}
function releaseLock(L,at){
  if(!L.prop?.alive||L.spilled)return false;
  if(W.room.locks.includes(L))return openDevice(W.room,L,bust,at);
  if(!W.room.loot.includes(L)||!electronic.has(L.kind))return false;
  bust(L,at.clone().sub(L.pos).setY(0).normalize(),at);
  return true;
}
export function authorize(p,L,value){
  if(p.dead||!reachable(L,p)||L.spilled||L.training)return false;
  switch(accessMode(L)){
    case 'pin': if(value!==L.pin)return false;break;
    case 'card': {
      const card=findCard(L);
      if(!card||!releaseLock(L,p.pos))return false;
      consumeOne(card.g,card.it);hud.update();return true;
    }
    case 'bank': case 'pc':
      if(value?.login!==L.account.login||value?.pass!==L.account.pass)return false;
      break;
    default:return false;
  }
  return releaseLock(L,p.pos);
}
function placeAccessItem(room,it){
  const pos=room.entry.clone();
  // Оставляем ключ на полу в пределах видимости от входа.
  for(let i=0;i<32;i++){
    const q=W.nav.randomFree(room.entry,3), delta=q.clone().sub(room.entry),d=delta.length();
    if(d>12||d<2||Math.abs(delta.y)>.6||(!q.x&&!q.z))continue;
    if(!W.phys.ray(room.entry.clone().add(new THREE.Vector3(0,.5,0)),delta.normalize(),d)){pos.copy(q);break;}
  }
  pos.y+=.32;
  spill([it],pos);
}
// Храним на этаже только адреса устройств. Меши и физика живут одну комнату.
export function syncNetwork(room){
  const st=room.cell.state;
  const list=st.network=[];
  const clues=st.clues||={};
  if(!W.run.tutorial)for(const L of [...room.locks,...room.loot]){
    if(L.door||L.spilled||st.pendingAccess?.[L.key]||clues[L.key]||(!L.account&&!L.pin))continue;
    clues[L.key]=true;
    if(!L.sealed && Math.random()>.55)continue;
    const a=L.account;
    placeAccessItem(room,{id:'letter',uid:newUid(),r:0,x:0,y:0,
      accessNote:a?L.nm+' '+a.number+' / '+a.login+' / '+a.pass:L.nm+' / ПИН '+L.pin});
  }
  for(const L of [...room.locks,...room.loot]){
    if(L.door||!L.prop?.alive||L.training||!['airlock','security_door','card_safe','cargo_case','safe','wall_cache','atm'].includes(L.kind))continue;
    if(st.pendingAccess?.[L.key]){
      delete st.pendingAccess[L.key];
      if(!L.sealed)releaseLock(L,W.player.pos);
    }
    if(!L.spilled&&accessMode(L)==='card'&&!W.run.tutorial)issueCard(room,L);
    list.push({key:L.key,nm:L.nm,pin:L.pin,open:!!L.spilled,local:L.sealed||L.kind==='atm'});
  }
}
export function remoteUnlock(c,item){
  if(item.open||item.local||!c.state.network.includes(item))return false;
  if(c===W.room.cell){
    const L=[...W.room.locks,...W.room.loot].find(l=>l.key===item.key&&!l.door);
    if(!L||!releaseLock(L,W.player.pos))return false;
  }else (c.state.pendingAccess||={})[item.key]=true;
  return item.open=true;
}
export function explodeLocks(c,r){
  if(W.room)blastCaches(W.room,c,r,bust);
}
// Успех подтверждаем один раз и только у той же цели.
export function finishHackLoot(p) {
  const target=p.hack?.target;
  if (!target || p.dead || !reachable(target,p)) return false;
  const {manual,tool}=hackOptions(target);
  if(p.hack.manual ? !manual : !tool)return false;
  if(!releaseLock(target,p.pos))return false;
  if(!p.hack.manual) {
    const i=tool.grid.items.indexOf(tool.it);
    if(i>=0)consumeOne(tool.grid,tool.it);
  }
  return true;
}
export function advanceHack(p,dt) {
  if (p.dead || !reachable(p.hack.target,p) || !hackOptions(p.hack.target).tool) return false;
  p.hack.time+=dt;
  return true;
}
export function kickLoot(c, dir) {
  for (const L of W.room?.loot || []) {
    if ((L.extra?.starter && Math.abs(L.pos.y-c.y)>1.5) || L.spilled || (L.prop && !L.prop.alive) || kickDist(L, c) > 0.6) continue;
    if (L.prop) floorPropGone(L.prop, dir);
    L.hits = (L.hits || 0) + 1; L.wob = 0.25;
    const mat = L.prop ? L.prop.def.mat : 'wood', M = MATS[mat] || MATS.wood;
    if (W.fx) W.fx.chips(c, dir ? dir.clone().negate() : null, M.chips, 5);
    audio.syn(M.snd, { pos: c, vol: 0.7 });
    W.shake = Math.max(W.shake, 0.12);
    if (L.hits >= kicksFor(L)) bust(L, dir, c);
  }
}
// вскрыть: хабар — на пол, хлипкое разлетается в щепки, тяжёлое остаётся стоять пустым
function bust(L, dir, at) {
  const st = W.room.cell.state;
  const address=st.network?.find(a=>a.key===L.key);
  if(address)address.open=true;
  L.spilled = true; (st.spilled ||= {})[L.key || 'x'] = 1;
  const G = ensureGrid(L), items = G.items.splice(0);
  const pr = L.prop, e = L.extra;
  const breaks = pr && pr.alive && pr.def.hp && !pr.nobreak && !HEAVY.has(L.kind);
  let pos = new THREE.Vector3(L.pos.x, pr ? (pr.y || 0) + Math.min(0.9, (pr.def.top ?? pr.def.h ?? 1) * (pr.s || 1)) : L.pos.y+0.7, L.pos.z);
  // тяжёлое остаётся стоять: хабар вываливается из него наружу, со стороны пинка (иначе застрял бы внутри или на крыше)
  if (pr && pr.alive && !breaks && at) {
    const d = pr.def, s = pr.s || 1, v = new THREE.Vector3(at.x - pr.x, 0, at.z - pr.z); if (v.lengthSq() < 1e-4) v.set(1, 0, 0); v.normalize();
    const co = Math.cos(pr.rot || 0), sn = Math.sin(pr.rot || 0), lx = v.x * co - v.z * sn, lz = v.x * sn + v.z * co;
    const k = Math.min(Math.abs(lx) > 1e-3 ? d.w / 2 * s / Math.abs(lx) : 99, Math.abs(lz) > 1e-3 ? d.d / 2 * s / Math.abs(lz) : 99) + 0.2;
    pos = new THREE.Vector3(pr.x + v.x * k, (pr.y || 0) + 0.7, pr.z + v.z * k);
  }
  if (L.glint) L.glint.visible = false;
  if (pr) { if (breaks) destroyProp(pr, dir, at || pos); else { if (W.fx) W.fx.dust(pos, 10, (MATS[pr.def.mat] || MATS.wood).chips); audio.syn('metal', { pos, vol: 0.9 }); } }
  if (e) {
    e.spilled = true;
    if (e._mesh) { W.room.group.remove(e._mesh); e._mesh = null; }
    if (W.fx) { W.fx.dust(pos, 16, MATS.wood.chips); W.fx.sparks(pos, 10); }
    audio.syn('wood', { pos, vol: 1.2 }); W.shake = Math.max(W.shake, 0.22);
    W.room.loot.splice(W.room.loot.indexOf(L), 1);
  }
  if(e?.starter) {
    const I=W.run.inv;
    for(const it of items.slice()) {
      if(!isGun(it) && it.id!=='grenade') continue;
      const grids=isGun(it)?[I.backpack]:[I.pockets,I.backpack];
      if(grids.some(G=>autoPlace(G,it))) {
        items.splice(items.indexOf(it),1);
        hud.pickup(itemName(it),itemColor(it));
      }
    }
    hud.update();
  }
  spill(items, pos, dir);
}
// тайник прострелили или взорвали — тоже высыпается
export function lootPropGone(pr, dir) {
  const L = (W.room?.loot || []).find((q) => q.prop === pr && !q.spilled);
  if (L) bust(L, dir, null);
}

// ---------------------------------------------------------------- окно инвентаря
let inv = null, slotIt = {};
export const invOpen = () => !!inv;
function gunAccept(slot) { return (it) => isGun(it) && !it.issued && !W.run.tutorial && (GUNS[it.gun].slot === (slot === 'electro' ? 'electro' : 'primary')); }
function wrapGun(g) { if (!g || g.base) return null; const it = gunToItem(g); it.g = g; return it; }
function gunOf(it) { if (!it) return null; if (it.g) return it.g; const g = newGun(it.gun); if(it.issued) g.issued=true; g.affixes = (it.mods?.affixes || []).slice(); g.defects = (it.mods?.defects || []).slice(); return g; }
export function openInv() {
  if (inv || !W.player || W.player.dead) return;
  resetPda($('invScr'));
  const p = W.player, run = W.run;
  W.mode = 'inv'; input.unlock(); hud.prompt(null);
  if (run) run.invOpens = (run.invOpens || 0) + 1;   // обучение: «открыть ящик», «инвентарь»
  const cell = Math.max(28, Math.min(46, Math.floor((innerWidth - 260) / (5 + 7 + 3))));
  setCell(Math.max(PIX.S * 13, Math.floor(cell / PIX.S) * PIX.S));
  slotIt = { primary: wrapGun(p.slots.primary), secondary: wrapGun(p.slots.secondary), electro: wrapGun(p.slots.electro) };
  const setGun = (k) => (it) => {
    slotIt[k] = it; p.slots[k] = gunOf(it);
    if (!p.gun()) p.active = ['primary','secondary','electro'].find(s=>p.slots[s]) || 'primary';
    p.equip(p.active, true); hud.update();
  };
  const panels = {
    ...gearPanels(run.gear ||= {},'ri_'),
    primary: { kind: 'slot', el: $('ri_primary'), get: () => slotIt.primary, set: setGun('primary'), accept: gunAccept('primary'), label: 'основной', keep: true },
    secondary: { kind: 'slot', el: $('ri_secondary'), get: () => slotIt.secondary, set: setGun('secondary'), accept: gunAccept('secondary'), label: 'запасной' },
    electro: { kind: 'slot', el: $('ri_electro'), get: () => slotIt.electro, set: setGun('electro'), accept: gunAccept('electro'), label: 'электро', keep: true },
    pockets: { kind: 'grid', el: $('ri_pockets'), G: run.inv.pockets, accept: (it) => !isGun(it) },
    rig: { kind: 'grid', el: $('ri_rig'), G: run.inv.rig || (run.inv.rig = grid(0, 0)), accept: (it) => isAmmo(it) },
    backpack: { kind: 'grid', el: $('ri_backpack'), G: run.inv.backpack },
    secure: { kind: 'grid', el: $('ri_secure'), G: run.inv.secure, accept: (it) => !isGun(it) },
  };
  // нет рюкзака или подсумка (комната снаряги не построена) — их полей не показываем
  for (const k of ['backpack', 'secure', 'rig']) { const el = $('ri_' + k), on = run.inv[k] && run.inv[k].w > 0; el.style.display = on ? '' : 'none'; if (el.previousElementSibling) el.previousElementSibling.style.display = on ? '' : 'none'; }
  const lc = $('ri_lootcol');
  $('invScr').classList.remove('hasLoot');
  $('invScr').classList.toggle('lessonInv',!!run.tutorial);
  lc.style.display='none';
  if (!rInsp) {
    rInsp = inspectPanel($('ri_inspCol'));
    bindLolaPortrait(rInsp.el.querySelector('.iv'));
  }
  rInsp.show(null);
  tabsSetup();
  inv = new Inv({
    panels,
    sound: (k) => { if (k === 'pick') audio.cue('equip', ['swap0', 'swap1'], { vol: .35, rev: 0 }); else if (k === 'drop') audio.play('take', { vol: .35, rev: 0, rate: 1.1 }); else if (k === 'deny') audio.play('empty', { vol: .4, rev: 0 }); else if (k === 'rot') audio.cue('tick', 'btn0', { vol: .25, rev: 0 }); },
    onUse: (it, key) => useItem(it, panels[key]),
    quick: (it,key) => gearSlot(it) && key!==gearSlot(it) ? [gearSlot(it),'backpack','pockets'] :
      isAmmo(it) && key!=='rig' && run.inv.rig.w ? ['rig',key==='backpack'?'pockets':'backpack'] :
      key==='backpack' ? (isGun(it)?[]:['pockets','secure']) : ['backpack'],
    // утащила вещь за окно — выбросить на пол (в Убежище нельзя)
    onDrop: run.hub || run.tutorial ? null : (it) => { if (it.g && it.g.base) return false; if (it.g) { const g = it.g; delete it.g; it.gun = g.id; it.mods = { affixes: (g.affixes || []).slice(), defects: (g.defects || []).slice() }; } return dropItem(it); },
    info: (it) => (isGun(it) ? gunInfo(it) : ''),
    inspect: (it, x) => rInsp.show(it, x),
    onChange: () => {
      if(p.packItem && !run.inv.backpack.items.includes(p.packItem)) {
        const previous=p.packGun;
        p.packItem=p.packGun=null;
        if(p.active==='pack') {
          const order=['primary','secondary','electro'];
          p.active=order.find(k=>p.slots[k]===previous) || order.find(k=>p.slots[k]) || 'primary';
          if(p.gun()) p.equip(p.active,true);
          else { p.showGun(false); p.gunId=null; p.reloader.cancel(); p.reloading=false; }
        }
      }
      valLine();hud.update();
    },
  });
  valLine();
  $('invScr').classList.add('on');
  fitInv();
  raisePda($('invScr'));
  const current = inv;
  if (document.fonts.status !== 'loaded') document.fonts.ready.then(() => { if (inv === current) fitInv(); });
  setHints(W.run && W.run.hub ? [HINT.back, HINT.drag, HINT.quick, HINT.rotate] : [HINT.back, HINT.use, HINT.drag, HINT.quick, HINT.rotate]);
}
// клетки под экран по ширине и высоте (автор 2026-12-09: «растяжение инвентаря по размеру экрана», как в Deus Ex); вещь в руке — не трогаем
addEventListener('resize', fitInv);
function fitInv() {
  if (!inv || inv.drag) return; const sc = $('invScr'), was = inv.C;
  // During the flip, client rectangles include the perspective transform.
  if(sc.classList.contains('pda-moving')){
    sc.addEventListener('pda-ready',fitInv,{once:true});
    return;
  }
  const grids = Object.values(inv.m.panels).filter((P) => P.kind === 'grid').map((P) => ({ el: P.el, w: P.G.w, h: P.G.h }));
  const rack = $('ri_gunRack').getBoundingClientRect();
  const stacked = matchMedia('(max-width: 580px) and (orientation:portrait)').matches;
  const edge = rack.top - 8 - (stacked ? Math.floor(innerHeight * .29) : 0);
  const bottom = rack.height ? Math.ceil((innerHeight - edge) / PIX.S) : 70;
  const panel = $('ri_invPanel');
  sc.style.setProperty('--sheetH', Math.floor(edge - panel.getBoundingClientRect().top) + 'px');
  const c = fitCells(sc, grids, { cols: [panel, $('ri_lootcol')], bottom, lo: 8 });
  if (c && c !== was) { inv.render(); if (panel.dataset.view === 'buffs') buffCells(); }
  kitPanel($('ri_invPanel'));   // ушки — под новую ширину панели
  if ($('ri_invPanel').dataset.view === 'imp') drawSilhouette();
}
// ---------------------------------------------------------------- вкладки панели инвентаря (автор 2026-12-09, как в Deus Ex):
// ушки «Инвентарь», «Импланты», «Бафы», «Санко» (pixui.js kitTabs). Размер панели задаёт инвентарь, остальные виды лежат поверх
// Координаты и размеры в пикселях исходных атласов.
const EXTRA_SKILLS = [1881, 836, 'assets/ui/sanko_skills_extra.png'];
const SANKO_SKILLS = [
  ['run', 'Скорость бега', 20, 0, 414, 350],
  ['athletics', 'Атлетика', 65, 38, 856, 756, EXTRA_SKILLS],
  ['medicine', 'Самопомощь', 487, 0, 364, 350],
  ['awareness', 'Внимательность', 887, 0, 363, 350],
  ['oneHand', 'Владение одноручным оружием', 1297, 0, 421, 350],
  ['medium', 'Владение средним оружием', 1720, 0, 442, 350],
  ['heavy', 'Владение тяжёлым оружием', 15, 364, 529, 346],
  ['melee', 'Ближний бой', 548, 364, 427, 346],
  ['gadgets', 'Обращение с гаджетами', 1038, 63, 795, 722, EXTRA_SKILLS],
  ['partners', 'Бой с напарниками', 999, 365, 513, 346],
  ['hacking', 'Взлом', 1564, 365, 469, 346],
];
function showSanko(selected = W.run?.lesson?.terminal ? (W.player.athletics ? 'oneHand':'athletics') : 'run') {
  const panel = $('ri_sanko'), meta = W.run?.meta;
  const ranks = meta?.sankoSkills || {}, max = SKILL_RANKS.length - 1;
  panel.innerHTML = '<div class="skpoints"><span></span><b></b></div><div class="skrows"></div>';
  panel.querySelector('.skpoints span').textContent = (meta?.sankoXP ?? 0) + ' XP';
  panel.querySelector('b').textContent = 'Следующий ранг';
  const rows = panel.lastElementChild;
  for (const [id, label, x, y, w, h, sheet] of SANKO_SKILLS) {
    const row = document.createElement('div'), level = Math.max(0, Math.min(max, ranks[id] | 0));
    row.className = 'skrow';
    row.innerHTML = '<i aria-hidden="true"></i><span></span><div class="skrank" role="img"></div>';
    const icon = row.firstElementChild, rank = row.lastElementChild;
    const [width, height, src] = sheet || [2172, 724];
    if (src) icon.style.backgroundImage = 'url("' + src + '")';
    icon.style.aspectRatio = w + '/' + h;
    icon.style.backgroundSize = 100*width/w + '% ' + 100*height/h + '%';
    icon.style.backgroundPosition = 100*x/(width-w) + '% ' + 100*y/(height-h) + '%';
    row.children[1].textContent = label;
    rank.setAttribute('aria-label', 'Ранг ' + level + ' из ' + max);
    for (let n = 0; n < max; n++) rank.appendChild(document.createElement('i')).classList.toggle('earned', n < level);
    const preview = () => {
      rows.querySelector('.selected')?.classList.remove('selected');
      row.classList.add('selected');
      const info = SKILL_INFO[id];
      rInsp.show(null, info[0] + '<div class="skill-level">' + SKILL_RANKS[level] +
        '</div><div class="ix">' + info[level + 1] + '</div>', { name: label, skillIcon: icon });
    };
    const cost = SKILL_COST[id]?.[level];
    row.dataset.skill=id;
    const training=W.run.tutorial;
    if (cost && !W.test && (!training || (W.run.lesson.terminal && !level && ['athletics','oneHand'].includes(id)))) {
      const buy = document.createElement('button');
      buy.className = 'skbuy';
      buy.textContent = cost + ' XP';
      buy.disabled = !(meta?.sankoXP >= cost);
      buy.setAttribute('aria-label', label + ', ' + SKILL_RANKS[level+1] + ', ' + cost + ' XP');
      buy.onclick = event => {
        event.stopPropagation();
        const m = training ? meta : loadRaid();
        if ((m.sankoSkills?.[id] | 0) !== level || !(m.sankoXP >= cost)) return;
        (m.sankoSkills ||= {})[id] = level + 1;
        m.sankoXP -= cost;
        if(!training)saveRaid(m);
        meta.sankoSkills = m.sankoSkills;
        meta.sankoXP = m.sankoXP;
        W.player.applySkills();
        audio.cue('buy','btn0',{vol:.5});
        const top = rows.scrollTop;
        showSanko(id);
        panel.lastElementChild.scrollTop = top;
        hud.update();
      };
      row.append(buy);
    }
    row.tabIndex = 0;
    row.addEventListener('pointerenter', preview);
    row.addEventListener('focus', preview);
    row.addEventListener('click', preview);
    rows.appendChild(row);
    if (id === selected) preview();
  }
}
let tabsOn = false;
function tabsSetup() {
  const P = $('ri_invPanel'), view = (t) => { for (const v of P.querySelectorAll('.kview')) v.classList.toggle('on', v.dataset.v === t); };
  if (!tabsOn) { tabsOn = true; kitTabs(P, (t) => { view(t); hideBuffTip(); if (t === 'sanko') showSanko(); else rInsp.show(null); if (t === 'imp') { implList(); drawSilhouette(); } if (t === 'buffs') buffCells(); audio.cue('tick', 'btn0', { vol: .25, rev: 0 }); }); }
  // открыла инвентарь — снова на вкладке «Инвентарь» (обыск ящика, перетаскивание)
  const first = P.querySelector('.ktab[data-t="inv"]');
  if (!first.classList.contains('on')) { for (const x of first.parentNode.children) x.classList.toggle('on', x === first); P.dataset.view = 'inv'; view('inv'); kitPanel(P); }
}
// импланты: силуэт Санко (картинка автора) и пока просто список поставленных имплантов
function implList() {
  const L = $('ri_implist'); L.innerHTML = '';
  const its = (W.run && W.run.implants) || [];
  if (!its.length) { L.innerHTML = '<span class="small">нет</span>'; return; }
  for (const it of its) {
    const d = document.createElement('div'); d.className = 'kir';
    d.innerHTML = `<img><span style="color:${itemColor(it)}">${implantText(it.im)}</span>`;   // редкость — цветом
    setIcon(d.firstElementChild,it); L.appendChild(d);
  }
}
// силуэт: тёмное на картинке — фигура; сводим к пикселям арта и красим голограммой: тусклая заливка, светлый контур.
// Файла нет — вкладка показывает только список
const SIL_URL = 'assets/ui/sanko_silhouette.png';
let silImg = null, silKey = '';
function drawSilhouette() {
  if (!silImg) { silImg = new Image(); silImg.onload = drawSilhouette; silImg.src = SIL_URL; return; }
  if (!silImg.naturalWidth) return;
  // высота — во весь свободный кусок вкладки, в пикселях арта: на экране ровно ×PIX.S, без дробного растяжения
  const c = $('ri_sil'), box = c.parentNode, S = PIX.S, img = silImg, IW = img.naturalWidth, IH = img.naturalHeight;
  const bw = box.clientWidth, bh = box.clientHeight; if (bh < 24 * S) return;
  let Wd, H, k;
  const b = silBlock(img);
  if (b > 1) { Wd = Math.round(IW / b); H = Math.round(IH / b); k = Math.max(1, Math.floor(Math.min(bw / Wd, bh / H))); }   // картинка — пиксель-арт: её пиксели целым множителем
  else { k = S; H = Math.floor(bh / S); Wd = Math.max(1, Math.round(IW * H / IH)); const maxW = Math.floor(bw / S); if (Wd > maxW) { Wd = maxW; H = Math.round(IH * Wd / IW); } }
  const key = Wd + 'x' + H + '@' + k; if (key === silKey) return; silKey = key;
  c.style.width = Wd * k + 'px'; c.style.height = H * k + 'px';
  // сведение со сглаживанием (доля покрытия), потом порог: край ровный, без рваных пикселей
  const src = cv(Wd, H), sg = src.getContext('2d'); sg.imageSmoothingEnabled = true; sg.imageSmoothingQuality = 'high';
  sg.fillStyle = '#fff'; sg.fillRect(0, 0, Wd, H); sg.drawImage(img, 0, 0, Wd, H); const D = sg.getImageData(0, 0, Wd, H).data;
  const on = new Uint8Array(Wd * H); for (let i = 0; i < Wd * H; i++) on[i] = D[i * 4] + D[i * 4 + 1] + D[i * 4 + 2] < 384 ? 1 : 0;
  c.width = Wd; c.height = H; const g = c.getContext('2d'), o = g.createImageData(Wd, H), A = o.data;
  const at = (x, y) => x >= 0 && y >= 0 && x < Wd && y < H && on[y * Wd + x];
  for (let y = 0; y < H; y++) for (let x = 0; x < Wd; x++) {
    if (!at(x, y)) continue;
    const edge = !at(x - 1, y) || !at(x + 1, y) || !at(x, y - 1) || !at(x, y + 1), col = edge ? [168, 150, 143] : (x + y) % 2 ? [60, 53, 57] : [52, 46, 50], i = (y * Wd + x) * 4;
    A[i] = col[0]; A[i + 1] = col[1]; A[i + 2] = col[2]; A[i + 3] = 255;
  }
  g.putImageData(o, 0, 0);
}
// размер «пикселя» картинки: НОД длин всех полос тёмное/светлое по строкам и столбцам (увеличенный пиксель-арт даёт кратные)
let silB = 0;
function silBlock(img) {
  if (silB) return silB;
  const IW = img.naturalWidth, IH = img.naturalHeight, g = cv(IW, IH).getContext('2d'); g.drawImage(img, 0, 0);
  const D = g.getImageData(0, 0, IW, IH).data, dark = (x, y) => { const i = (y * IW + x) * 4; return D[i + 3] > 128 && D[i] + D[i + 1] + D[i + 2] < 384; };
  const gcd = (a, b) => (b ? gcd(b, a % b) : a); let G = 0;
  // только полосы между двумя сменами: крайние могут быть обрезаны
  const run = (n, at) => { let l = 0, seen = false; for (let i = 1; i < n; i++) { if (at(i) === at(i - 1)) { l++; continue; } if (seen) G = gcd(G, l + 1); seen = true; l = 0; } };
  for (let y = 0; y < IH && G !== 1; y += 3) run(IW, (x) => dark(x, y));
  for (let x = 0; x < IW && G !== 1; x += 3) run(IH, (y) => dark(x, y));
  return (silB = G || 1);
}
// бафы за забег (W.run.owned) — столбиком клеток 1×1 в порядке подбора; наведение — окно с описанием
function buffCells() {
  const box = $('ri_buffs'); box.innerHTML = ''; hideBuffTip();
  // клетка рисуется в пикселях арта под текущий размер клетки инвентаря (fitInv перерисует)
  const S = PIX.S, N = Math.max(16, Math.round((parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cell')) || 40) / S));
  for (const [id, n] of Object.entries((W.run && W.run.owned) || {})) {
    const b = BUFF_BY_ID[id]; if (!b) continue;
    const c = cv(N, N), g = c.getContext('2d'), ic = N - 8;
    g.drawImage(pixPanel(N, N, { c: 4, ol: 1, bv: 2, seed: id.length }), 0, 0);
    g.drawImage(emojiIcon(b.ic, ic), 4, 4);
    if (n > 1) { const t = smallText(String(n), PAL.gold_); g.drawImage(t, N - t.width - 2, N - t.height - 1); }
    const d = document.createElement('div'); d.className = 'kbuff'; d.appendChild(c);
    d.onpointerenter = () => showBuffTip(d, b, n); d.onpointerleave = hideBuffTip;
    box.appendChild(d);
  }
}
let buffTip = null;
function showBuffTip(el, b, n) {
  if (!buffTip) { buffTip = document.createElement('div'); buffTip.className = 'itip'; document.body.appendChild(buffTip); }
  const R = RARITY[b.rr] || RARITY.common;
  buffTip.innerHTML = `<b style="color:${b.cursed ? '#ff6a6a' : R.col}">${b.nm}</b><small>${R.nm}${n > 1 ? ' · ×' + n : ''}</small><div class="iuse">${b.ds}</div>`;
  buffTip.style.display = 'block';
  const r = el.getBoundingClientRect(), tw = buffTip.offsetWidth, th = buffTip.offsetHeight;
  buffTip.style.left = (r.right + 8 + tw > innerWidth ? r.left - 8 - tw : r.right + 8) + 'px'; buffTip.style.top = Math.max(4, Math.min(innerHeight - th - 4, r.top)) + 'px';
}
function hideBuffTip() { if (buffTip) buffTip.style.display = 'none'; }
function gunInfo(it) { const d = GUNS[it.gun]; const mods = [...(it.mods?.affixes || []), ...(it.mods?.defects || [])]; return `<div>маг. ${d.mag || '∞'} · ${d.rate}/с${mods.length ? ' · модов: ' + mods.length : ''}</div>`; }
function valLine() { const v = gridValue(W.run.inv.backpack) + gridValue(W.run.inv.pockets) + gridValue(W.run.inv.secure); $('ri_invTitle').textContent = 'ИНВЕНТАРЬ'; $('riVal').innerHTML = `<span class="krv">${fmt(v)}<i class="kr"></i></span>`; }   // стоимость под сетками: три ушка с ней не влезают
export function useShortcut(p,{it,G},key) {
  if (it.id==='grenade') {
    if (!p.blade && !p.cook) p.quickGrenade={key,take:()=>consumeOne(G,it)};
    return;
  }
  if (!isGun(it)) return useItem(it,{kind:'grid',G});
  if (!G.items.includes(it) || it.g?.base || it.base || it.personal || (W.run.hub && !p.inRange)) return;
  // Practice never writes live weapon state to the stash.
  if(p.packItem===it && p.active==='pack') return;
  p.packItem=it;
  if(W.run.hub) {
    p.practiceGuns ||= new WeakMap();
    if(!p.practiceGuns.has(it)) p.practiceGuns.set(it,gunOf({...it,g:null}));
    p.packGun=p.practiceGuns.get(it);
  } else p.packGun=it.g ||= gunOf(it);
  p.equip('pack',true);
  hud.update();
}
function useItem(it, P) {
  const d = ITEMS[it.id]; if (!d || !d.use || P.kind !== 'grid') return;
  if (W.run && W.run.hub) { audio.play('empty', { vol: .4 }); return; }
  const r = applyItemUse(d, it); if (!r.ok) return;
  consumeOne(P.G,it);
  hud.toast(`${d.use.nm}: ${d.nm}${r.fresh ? ` · ${r.fresh.ic} ${r.fresh.nm} на минуту` : ''}`); hud.update(); valLine();
}
// Убежище: инвентарь Санко — это её снаряжение на складе (с ним она уйдёт в рейд)
function saveHubGear() {
  const m = loadRaid(), E = m.equip, run = W.run, p = W.player;
  E.melee = run.gear?.melee || null; E.gadget = run.gear?.gadget || null;
  E.pockets = run.inv.pockets; E.backpack = run.inv.backpack; E.secure = run.inv.secure;
  for (const k of ['primary', 'secondary', 'electro']) { const g = p.slots[k]; E[k] = g && !g.base ? gunToItem(g) : null; }
  saveRaid(m); run.meta = m;
}
export function closeInv() {
  if (!inv) return;
  if (W.run && W.run.hub) saveHubGear();
  inv.destroy(); inv = null; hideBuffTip();
  lowerPda($('invScr'));
  $('invScr').classList.remove('on'); setHints(null);
  W.mode = 'play'; input.lock($('gl'));
  audio.play('swap1', { vol: .3, rev: 0, rate: .8 });
}
addEventListener('keydown', (e) => { if (!inv || e.repeat) return; if (input.matches('inv',e.code) || e.code === 'Escape' || input.matches('use',e.code) && performance.now() - (inv.t0 || 0) > 250) { e.preventDefault(); closeInv(); input.hit.delete(e.code); input.down.delete(e.code); } });
// лечилка из инвентаря под недостачу miss: сначала медицина, потом еда; среди них — самая слабая, что закрывает недостачу, иначе самая сильная
function healPick(miss) {
  const cand = [];
  for (const G of [W.run.inv.pockets, W.run.inv.backpack, W.run.inv.secure]) for (const it of G.items) { const d = ITEMS[it.id]; if (d && d.use && d.use.hp && !d.use.spd) cand.push({ it, G, d, med: d.cat === 'med' ? 0 : 1 }); }
  if (!cand.length) return null;
  cand.sort((a, b) => a.med - b.med || ((a.d.use.hp >= miss ? 0 : 1) - (b.d.use.hp >= miss ? 0 : 1)) || (a.d.use.hp >= miss ? a.d.use.hp - b.d.use.hp : b.d.use.hp - a.d.use.hp));
  return cand[0];
}
// H без ремкомплектов: лечение из инвентаря
export function healFromInv() {
  const S = W.player.stats; if (!W.run || !W.run.inv || W.run.hub) return false;
  if (S.hp >= S.maxHp) { hud.toast('Здоровье и так полное'); return true; }
  const c = healPick(S.maxHp - S.hp);
  if (!c) { hud.toast('Нечем лечиться: ни ремкомплектов, ни аптечек'); audio.play('empty', { vol: .4 }); return true; }
  useItem(c.it, { kind: 'grid', G: c.G });
  return true;
}
// спутница: предмет лечит её на ту же долю здоровья, что Санко с базовыми 100 HP (аптечка — 35%)
export function healItemFor(a) {
  if(a.dead&&W.boss?.brawl&&!W.boss.dead)return null;
  if (!W.run || !W.run.inv || W.run.hub) return null;
  return healPick((a.maxHp - a.hp) / a.maxHp * 100);
}
export function healAllyWith(a, c) {
  if(a.dead&&W.boss?.brawl&&!W.boss.dead)return;
  consumeOne(c.G,c.it);
  a.heal(a.maxHp * c.d.use.hp * (c.it.fresh ? FRESH_MUL : 1) / 100);
  if (W.run) W.run.itemsUsed = (W.run.itemsUsed || 0) + 1;
  hud.update();
}
