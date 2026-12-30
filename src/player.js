// Героиня в плаще: управление, камера через плечо, оружие, кувырок, пинок, урон.
import { startBlade, bladeMotion, bladeHit, bladePose, resetBlade } from './blade.js';
import { consumeOne } from './loot.js';
import { ammoProps } from './ammo.js';
import * as THREE from 'three';
import { holdPhone, endHack } from './multitool.js';
import { W, emit, later } from './state.js';
import { Rig } from './character.js';
import { ASSETS, grenadeMesh } from './assets.js';
import { rangeAt } from './range.js';
import { kickWindow } from './office-glass.js';
import { beginDraw, stopDraw, tickDraw, drawPose, drawHand } from './drawanim.js';
import { electricTick } from './electric.js';
import { kickSlide, sidearmTick } from './sidearms.js';
import { GUNS, PROJ, newGun, gunModel, gunMods, effMag, effReload, baseSpread, cylinderPose, gunRank, recoilFactor, HEAVY_FIRE } from './weapons.js';
import { hitscan, spawnProjectile, damageProp, explode, grenLed } from './combat.js';
import { GROUPS } from './physics.js';
import { audio } from './audio.js';
import { combatStride, prepareStride, resetStride, wallStride } from './combatstride.js';
import { startDodge, resetDodge, animateDodge } from './dodgepose.js';
import { flopPose, flopCamera, SLAP } from './fatroll.js';
import { releaseChicken } from './chicken.js';
import { input } from './input.js';
import { blobShadow } from './fx.js';
import { attachDialogueFace } from './dialogue-faces.js';
import { Life } from './life.js';
import { ViewMotion } from './viewmotion.js';
import { poseM3,pumpSound,shellPlan } from './pump.js';
import { Reloader, updateDropped, clearDropped } from './reloadanim.js';
import { windNow } from './gimmicks.js';
import { rand, pick, clamp, damp, dampAngle, angDiff } from './util.js';
import { later as __later, cancel as __cancel } from './state.js';
// граната: скорость броска вдоль прицела, небольшая добавка вверх, запал (с; горит, пока держишь G)
const GREN = { spd: 13, up: 1.6, fuse: 2.8 };
// лампочка на красных вставках крышки (в группе grenadeMesh: мелкие красные щели, не большой красный цилиндр корпуса)
const COOK_LED = new THREE.Vector3(0.0205, 0.0559, -0.0338);
// замах поддерживающей руки при броске (автор 2026-12-13) и вынимание гранаты слева
const THROW_T = 0.32, DRAW_T = 0.36;
// дуга полёта, кольцо места взрыва и таймер под прицелом
let grenLine = null, grenRing = null, grenTimer = null;
function grenadeUi(pr, left = 0) {
  if (!pr) { if (grenLine) grenLine.visible = false; if (grenRing) grenRing.visible = false; if (grenTimer) grenTimer.style.display = 'none'; return; }
  if (!grenLine) {
    grenLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0xffd060, dashSize: 0.18, gapSize: 0.12, transparent: true, opacity: 0.9, depthWrite: false }));
    grenLine.frustumCulled = false; grenLine.renderOrder = 5;
    grenRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 32), new THREE.MeshBasicMaterial({ color: 0xff5030, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }));
    grenRing.renderOrder = 5;
    grenTimer = document.createElement('div'); grenTimer.id = 'grenT'; document.body.appendChild(grenTimer);
  }
  if (grenLine.parent !== W.scene) { W.scene.add(grenLine); W.scene.add(grenRing); }
  grenLine.geometry.dispose(); grenLine.geometry = new THREE.BufferGeometry().setFromPoints(pr.pts); grenLine.computeLineDistances(); grenLine.visible = true;
  grenRing.visible = true; grenRing.position.copy(pr.end).addScaledVector(pr.n, 0.04); grenRing.lookAt(pr.end.clone().add(pr.n)); grenRing.scale.setScalar(pr.r);
  grenTimer.style.display = 'block'; grenTimer.textContent = left.toFixed(1);
  grenTimer.classList.toggle('hot', left < 1);
}
// оптика снайперки от первого лица: тёмные края, тонкая сетка; обычный прицел на это время прячется
let scopeEl = null;
function scopeOverlay(on) {
  if (!scopeEl) { scopeEl = document.createElement('div'); scopeEl.id = 'scopeov'; scopeEl.innerHTML = '<i class="sv"></i><i class="sh"></i><i class="sd"></i>'; document.body.appendChild(scopeEl); }
  scopeEl.style.display = on ? 'block' : 'none';
  const x = document.getElementById('hudX'); if (x) x.style.visibility = on ? 'hidden' : '';
}
const setTimeout = (fn, ms = 0) => __later(ms / 1000, fn);
const clearTimeout = (h) => __cancel(h);

// патроны (ammo, ammoMax) — свойства поверх стеков в инвентаре (ammo.js)
export function baseStats() {
  return ammoProps({
    hp: 100, maxHp: 100, regen: 0, damage: 14, fireRateMul: 1, moveSpeed: 5.4, pelletBonus: 0, pierce: 0, spreadMul: 1, range: 40,
    critChance: 0.05, critMult: 2, lifesteal: 0, damageReduction: 0, dodge: 0, coinMult: 1, bossDmg: 1, magBonus: 0, reloadMul: 1,
    explosive: 0, priceMult: 1, eMagBonus: 0, bounceBonus: 0, luck: 0, healMul: 1, bombDmgMul: 1, sphereCards: 3,
    firstShotBuff: false, runGun: false, stim: false, baryga: false, adrenaline: false, berserk: false, killstreak: false, revive: false, thorns: false, magnet: false,
    armorShield: 0, armorShieldMax: 0, repair: 3, repairMax: 3, hpDropCap: 15, ammoDropCap: 8,
    dashMax: 2, henCount: 0, droneCount: 0,
  });
}

const V = new THREE.Vector3(), V2 = new THREE.Vector3(), Q = new THREE.Quaternion();
// смещение запястий от точек хвата в осях ствола (+Z — к дулу, +Y — вверх)
const GRIP_OFS = { r: new THREE.Vector3(0, 0.05, -0.1), l: new THREE.Vector3(0, -0.03, -0.07) };
// карманная приставка: корпус, кнопки, экран — канвас 32×24 с бегущей змейкой
function makeConsole() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.025, 0.1), new THREE.MeshLambertMaterial({ color: 0x3a3a46 }));
  g.add(body);
  const cv = document.createElement('canvas'); cv.width = 32; cv.height = 24;
  const ctx = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter;
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.065), new THREE.MeshBasicMaterial({ map: tex }));
  scr.rotation.x = -Math.PI / 2; scr.position.set(0, 0.0135, 0); g.add(scr);
  for (const [x, c] of [[-0.07, 0xc83a3a], [0.065, 0x3ac85a], [0.078, 0x3a6ac8]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.01, 0.012), new THREE.MeshBasicMaterial({ color: c })); b.position.set(x, 0.015, 0.01); g.add(b); }
  const snake = [[10, 12], [9, 12], [8, 12]]; let dir = [1, 0], food = [20, 8], acc = 0;
  g.userData.tick = (dt) => {
    acc += dt; if (acc < 0.12) return; acc = 0;
    const h = snake[0];
    if (Math.random() < 0.25) dir = Math.random() < 0.5 ? [dir[1], -dir[0]] : [-dir[1], dir[0]];
    // тянется к еде
    if (Math.random() < 0.5) { const dx = Math.sign(food[0] - h[0]), dy = Math.sign(food[1] - h[1]); if (dx && dir[0] !== -dx) dir = [dx, 0]; else if (dy && dir[1] !== -dy) dir = [0, dy]; }
    const n = [(h[0] + dir[0] + 32) % 32, (h[1] + dir[1] + 24) % 24]; snake.unshift(n);
    if (n[0] === food[0] && n[1] === food[1]) food = [Math.floor(Math.random() * 30) + 1, Math.floor(Math.random() * 22) + 1]; else snake.pop();
    if (snake.length > 40) snake.length = 3;
    ctx.fillStyle = '#9bbc0f'; ctx.fillRect(0, 0, 32, 24);
    ctx.fillStyle = '#306230'; for (const [x, y] of snake) ctx.fillRect(x, y, 1, 1);
    ctx.fillStyle = '#0f380f'; ctx.fillRect(food[0], food[1], 1, 1);
    tex.needsUpdate = true;
  };
  g.userData.tick(1);
  return g;
}
const FACE_MOUTHS = ['A', 'O', 'EI', 'MBP', 'U', 'rest'];
export class Player {
  constructor(stats, slots) {
    this.stats = stats || baseStats();
    this.applySkills();
    this.slots = slots || { electro: newGun('epistol'), primary: newGun('pistol'), secondary: null };
    this.active = this.slots.primary ? 'primary' : this.slots.secondary ? 'secondary' : this.slots.electro ? 'electro' : 'primary';
    this.rig = new Rig(ASSETS.girl, { cloak: true, ownMaterials: true, hero: true });
    // лицо: моргает, в диалогах шевелит губами (talk > 0), морщится от боли
    this.face = null; try { this.face = attachDialogueFace(this.rig.root); } catch (e) { this.face = null; }
    this.talk = 0; this.mt = 0; this.ouch = 0;
    this.group = new THREE.Group(); this.group.add(this.rig.root);
    this.shadow = blobShadow(0.42); this.group.add(this.shadow);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0;
    this.camYaw = 0; this.camPitch = -0.12; this.camDist = 2.6; this.aiming = false; this.aimBlend = 0;
    this.aimDir = new THREE.Vector3(0, 0, 1); this.camPos = new THREE.Vector3();
    this.dashCharges = this.stats.dashMax; this.dashT = 0; this.rolling = false; this.rollT = 0; this.rollDir = new THREE.Vector3();
    this.invuln = 0; this.hurtT = 0; this.dead = false; this.kickCd = 0; this.recoil = 0; this.camKick = 0; this.camKickX = 0;
    this.sprinting = false; this.sprintTime = 0;
    this.stepT = 0; this.slowT = 0; this.spdT = 0; this.spdMul = 1; this.turboMax = 0; this.rammed = new Set(); this.reloading = false; this.speedNow = 0; this.shieldRegenT = 0; this.streak = 0; this.streakT = 0;
    this.bobT = 0; this.bobW = 0;   // покачивание камеры и ствола в такт шагу (только вид от первого лица)
    this.akReloadW = 0;             // плавный уход стволов вниз на перезарядке акимбо
    this.cookW = 0; this.cookObj = null; this.cookBlink = 0;   // граната в руке на взводе
    this.grenDrawT = 0; this.throwT = 0;   // вынимание гранаты слева и замах рукой при броске
    this.gunObj = null; this.gunId = null; this.akimboObj = null;
    this.viewMotion = new ViewMotion();
    this.reloader = new Reloader(this);   // перезарядка руками — у каждого типа ствола своя (reloadanim.js)
    // плечо камеры: 1 — правое, −1 — левое (Q/E в прицеле); наклон корпуса −1..1; вид от первого лица (V)
    this.shoulder = 1; this.shBlend = 1; this.lean = 0;
    try { this.fp = localStorage.getItem('hood_fp') === '1'; } catch (e) { this.fp = false; }
    this.equip(this.active, true);
  }
  applySkills() {
    const ranks = W.run?.meta?.sankoSkills;
    const rank = id => clamp(ranks?.[id] | 0, 0, 3);
    const delta = rank('medicine') - (this.medicine || 0);
    this.stats.repairMax += delta;
    this.stats.repair += delta;
    this.stats.healMul += .1 * delta;
    this.medicine = rank('medicine');
    this.athletics = rank('athletics');
    this.awareness = rank('awareness');
    this.running = rank('run');
    this.stats.training = {oneHand:rank('oneHand'),medium:rank('medium'),heavy:rank('heavy')};
    const g = this.slots && this.gun();
    if (g && !!this.akimboObj !== gunMods(g,this.stats).akimbo) this.equip(this.active,true);
  }
  get hp() { return this.stats.hp; } set hp(v) { this.stats.hp = v; }
  get maxHp() { return this.stats.maxHp; }
  weaponAt(slot) { return slot==='pack' ? this.packGun : this.slots[slot]; }
  gun() { return this.weaponAt(this.active); }
  // ---------------------------------------------------------------- спавн в комнате
  enterRoom(pos, yaw) {
    this.pulseShot=null;
    resetBlade(this);
    this.sprinting = false; this.sprintTime = 0;
    this.wallT = this.wallSide = this.wallLean = 0;
    this.rammed.clear();
    if (this.reloader?.held) W.scene.add(this.reloader.held);
    clearDropped();   // гильзы и магазины прошлой комнаты
    if (this.cookObj) { this.cookDrop(); this.cook = null; this.cookW = 0; }
    this.grenDrawT = 0; this.throwT = 0;
    if (this.ch) { try { W.phys.removeCharacter(this.ch); } catch (e) { } }
    this.ch = W.phys.character(pos.x, (pos.y || 0) + 0.85, pos.z, 0.3, 0.5, GROUPS.player);
    // ступенька: до 35 см и с узким верхом — тонкие бордюры перешагиваются (раньше нужен был верх от 20 см шириной)
    this.ch.ctl.enableAutostep(0.35, 0.08, true);
    this.pos.copy(pos); this.yaw = yaw; this.camYaw = yaw; this.vel.set(0, 0, 0);
    W.scene.add(this.group); this.group.position.copy(this.pos); this.rig.root.rotation.y = yaw;
    this.group.updateWorldMatrix(true, true); this.rig.update(0); this.rig.resetCloak();
    this.invuln = Math.max(this.invuln, this.stats.carbon ? 6 : 2);
    if (this.gunObj) W.scene.add(this.gunObj);
    if (this.akimboObj) W.scene.add(this.akimboObj);
  }
  headPos() { if (this.fp && this.eyeBase) return this.eyeBase.clone().add(new THREE.Vector3(0, 0.08, 0)); return this.rig.bones.head ? this.rig.bones.head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.08, 0)) : this.pos.clone().add(new THREE.Vector3(0, 1.45, 0)); }
  chestPos() { return this.pos.clone().add(new THREE.Vector3(0, 1.05, 0)); }
  forward() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  hitbox() {
    if (this.dead) return null;
    return { head: this.headPos(), headR: 0.13, caps: [[this.pos.clone().setY(this.pos.y + 0.25), this.pos.clone().setY(this.pos.y + 1.2), 0.27]] };
  }
  // ---------------------------------------------------------------- оружие
  clearQuickItem() {
    if (!this.quickItem) return;
    this.quickItem.node?.removeFromParent();
    if(this.quickItem.sword && !this.blade && this.bladeFx) this.bladeFx.obj.visible=false;
    this.quickItem=null;
    this.showGun(!this._scoped && this.parkour?.kind!=='climb');
  }
  equip(slot, silent = false) {
    const g = this.weaponAt(slot); if (!g) return;
    this.pulseShot=null;
    if (!silent || this._drawGun!==g) this.clearQuickItem();
    const fresh = !silent || this._drawGun !== g;
    this._drawGun = g;
    stopDraw(this);
    this.active = slot; this.reloading = !!g.reloading;
    this.reloader.cancel();
    if (this.gunObj) { W.scene && W.scene.remove(this.gunObj); }
    if (this.akimboObj) { W.scene && W.scene.remove(this.akimboObj); this.akimboObj = null; }
    const m = gunModel(g.id); this.gunObj = m.obj; this.gunInfo = m.info; this.gunId = g.id; this.viewMotion.equip(g.id,m.obj);
    if (gunMods(g,this.stats).akimbo) { const m2 = gunModel(g.id); this.akimboObj = m2.obj; }
    if (W.scene) { W.scene.add(this.gunObj); if (this.akimboObj) W.scene.add(this.akimboObj); }
    if (g.reloading && !this.akimboObj) this.reloader.start(g);
    this.updateSidearms(g,0);
    this.drawT = fresh ? 0.35 : 0;
    if (fresh && (!W.run?.hub || this.inRange)) beginDraw(this);
    if (!silent) {
      if(g.id==='shotgun')audio.shotgun('draw',.46);
      else audio.play(GUNS[g.id].draw || 'gun_draw', { vol: 0.7 });
      emit('hud');
    }
  }
  cycle(dir) {
    this.clearQuickItem();
    const order = ['primary','secondary','electro'].filter(k=>this.slots[k]);
    const bag=W.run?.inv?.backpack;
    if(!W.run?.hub || this.inRange) for(const it of bag?.items||[]) {
      if(it.id==='gun' && !it.hid && !it.personal && !it.g?.base) order.push(it);
    }
    if(!order.length) return;
    const i=order.indexOf(this.active==='pack'?this.packItem:this.active);
    const next=order[i<0 ? (dir>0?0:order.length-1) : (i+dir+order.length)%order.length];
    if(typeof next==='string') this.equip(next);
    else emit('usePackGun',this,{it:next,G:bag});
  }
  ammoW(type) { return Math.max(1, PROJ[type].weight); }
  get inRange() { return !!(W.run?.hub && rangeAt(W.room,this.pos)); }
  canFire(g) {
    if(W.run?.hub && !this.inRange)return false;
    const d = GUNS[g.id], P = PROJ[d.proj];
    if (g.id==='railgun') {
      if (!g.ammoMode) return true;
      const mods=gunMods(g);
      if (mods.feed) return this.inRange || this.stats.ammo>=P.weight*mods.ammo;
    }
    if (d.mag > 0 && !gunMods(g).feed) return g.loaded > 0;
    if (d.mag > 0) return this.inRange || this.stats.ammo>=this.ammoW(d.proj)*gunMods(g).ammo;
    if (P.electro || this.inRange) return true;
    return this.stats.ammo >= this.ammoW(d.proj) * gunMods(g).ammo * 0.25;
  }
  toggleFire() {
    const g=this.gun();
    if (!g || !HEAVY_FIRE[g.id] || gunRank(this.stats,g.id)!==3 || this.pulseShot ||
        g.reloading || (W.run?.hub && !this.inRange)) return;
    if (g.id==='railgun' && !g.alt && !g.ammoMode) {
      this.toggleRail();
      if (!g.installing) return;
    }
    g.alt=!g.alt;
    audio.syn('metal',{vol:.33});
    emit('hud');
  }
  toggleRail() {
    const g=this.gun();
    if (g?.id!=='railgun' || g.reloading || this.pulseShot || g.cd>1e-8 ||
        this.drawT>0 || this.rolling || this.parkour || this.blade || (W.run?.hub && !this.inRange)) return;
    if (g.ammoMode) {
      g.ammoMode=false; g.alt=false;
      emit('hud');
    } else this.startReload(false,true);
  }
  startReload(manual = false, install = false, spent = 0) {
    const g = this.gun();
    if(!g || (W.run?.hub && !this.inRange))return;
    const d = GUNS[g.id];
    if(this.pulseShot) return;
    if(d.pump && g.cd>1e-8){g.queueReload=true;return;}
    if (g.id==='railgun' && (this.pulseShot || (!g.ammoMode && !install))) return;
    if (d.regen || d.mag <= 0 || g.reloading) return;
    if (!install && g.loaded >= effMag(this.stats,g)) { if(manual) beginDraw(this,true); return; }
    const P = PROJ[d.proj];
    const feed=gunMods(g).feed;
    if (feed && !install) return;
    if (!spent && !(install && g.loaded && !feed) && !this.inRange && !P.electro && this.stats.ammo < this.ammoW(d.proj)*(feed ? gunMods(g).ammo : 1)) { audio.play('empty', { vol: 0.6 }); emit('toast', 'Нет патронов'); return; }
    if (install) g.installing=true;
    stopDraw(this);
    g.reloading = true; g.reloadDuration = g.reloadT = effReload(this.stats, g); this.reloading = true;
    if(g.id==='dbl'){
      g.spent=spent;
      const need=effMag(this.stats,g)-g.loaded;
      g.dbLoad=Math.min(2,need,this.inRange ? need : Math.floor(this.stats.ammo/this.ammoW(d.proj)));
    }
    if(d.pump){
      const need=effMag(this.stats,g)-g.loaded;
      g.shellCount=this.inRange ? need : Math.min(need,Math.floor(this.stats.ammo/this.ammoW(d.proj)));
      g.shellPlan=shellPlan(g.shellCount);
      g.reloadT=g.reloadDuration*=.34+.66*g.shellCount/d.mag;
    }
    if (!gunMods(g,this.stats).akimbo) this.reloader.start(g);
    if (!d.pump && g.id!=='dbl' && g.id!=='lmg' && ((g.id !== 'civar' && g.id !== 'carbine' && g.id !== 'pistol') || this.akimboObj)) audio.play(d.ro || 'bulletout', { vol: 0.8 });
    this.reloadMid = false;
    emit('noise', this.pos, 7);
  }
  shotSpread(g, mods = gunMods(g)) {
    const expert = gunRank(this.stats,g.id) === 3;
    const move = expert && g.id==='smg' ? 1 : this.movementSpread();
    const aim = this.aimBlend > .5 ? (expert && g.id==='shotgun' ? .3 : .6) : 1;
    return baseSpread(g.id,this.stats) * this.stats.spreadMul * mods.spread * aim * move;
  }
  movementSpread() {
    if (this.sprinting) return this.stats.runGun ? 1.5 : 2.25;
    return this.speedNow > 2 && !this.stats.runGun ? 1.5 : 1;
  }
  finishReload(g) {
    const d = GUNS[g.id], P = PROJ[d.proj]; const need = effMag(this.stats, g) - g.loaded;
    // Повторная установка сохраняет остаток батареи. Пустая заряжается как при R.
    const reuse=g.installing && (g.loaded>0 || gunMods(g).feed);
    if (g.installing) { g.installing=false; g.ammoMode=true; }
    if(g.id==='dbl'){delete g.spent;delete g.dbLoad;}
    if(d.pump){delete g.shellPlan;delete g.shellCount;}
    else if (!reuse) {
      if (W.run?.hub || P.electro) g.loaded = effMag(this.stats, g);
      else { const w = this.ammoW(d.proj); const can = Math.min(need, Math.floor(this.stats.ammo / w)); g.loaded += can; this.stats.ammo -= can * w; }
    }
    g.reloading = false; g.firstShot = true;
    if (g === this.gun()) { this.reloading = false; this.reloader.cancel(); }
    if (!d.pump && g.id!=='dbl' && g.id!=='lmg' && ((g.id !== 'civar' && g.id !== 'carbine' && g.id !== 'pistol') || this.akimboObj)) audio.play(d.ri || 'bulletin', { vol: 0.8 });
    emit('hud');
  }
  updateSidearms(g,dt) {
    if(g.id==='railgun' || g.id==='eshotgun') {
      electricTick(this.gunObj,dt,g,effMag(this.stats,g),this.pulseShot,W);
      return;
    }
    if(g.id!=='pistol' && g.id!=='epistol')return;
    const pulse=this.pulseShot, phase=pulse ? pulse.elapsed/pulse.duration : -1;
    const cap=effMag(this.stats,g);
    sidearmTick(this.gunObj,dt,g,cap,this.akimboObj && this.akSide ? -1 : phase);
    if(this.akimboObj)sidearmTick(this.akimboObj,dt,g,cap,this.akSide ? phase : -1);
  }
  fire(dt, pulse=null) {
    const g = this.gun(); if (!g || this.drawT > 0 || this.rolling || this.parkour) return;
    const d = GUNS[g.id], P = PROJ[d.proj], mods = gunMods(g,this.stats), S = this.stats;
    const expert = gunRank(S,g.id) === 3;
    const alt = expert && g.alt && HEAVY_FIRE[g.id];
    const bird = alt && g.id==='chicken';
    const rail = alt && g.id==='railgun';
    if (g.reloading || (W.run?.hub && !this.inRange)) return;
    if (!bird && !this.canFire(g)) { if (input.pressed('fire')) { audio.play('empty', { vol: 0.6 }); if (d.mag > 0) this.startReload(); } return; }
    let rate = d.rate * S.fireRateMul * mods.rate;
    if (S.adrenaline && S.hp < S.maxHp * 0.3) rate *= 1.4;
    if (S.runGun && this.speedNow > 1) rate *= 1.15;
    if (this.flywheel) rate *= 1 + this.flywheel * 0.08;
    if (d.spinup) { g.spin = Math.min(1, g.spin + dt * 1.6); rate *= 0.35 + g.spin * 0.65; }
    // акимбо (автор 2026-12-09): стволы бьют по очереди, правый — левый; каждый в своём темпе, вместе — вдвое чаще
    const ak = !!(mods.akimbo && this.akimboObj);
    if (ak) rate *= 2;
    if (g.cd > 1e-8 || this.pulseShot) return;
    const energy=g.id==='railgun' && !g.ammoMode;
    // Заряженные ракеты уже оплачены при перезарядке. Остаток цены берём из запаса.
    let loadedCost=0, reserveCost=0;
    if (alt) {
      const rounds = rail ? (mods.feed ? effMag(S,g) : g.loaded) : alt.cost;
      if (bird) reserveCost=alt.reserve;
      else {
        if (d.mag && !mods.feed) loadedCost = g.id==='rocket' ? Math.min(rounds,g.loaded) : rounds;
        reserveCost = (rounds-loadedCost)*this.ammoW(d.proj)*mods.ammo*(d.mag ? 1 : .25);
      }
      if (loadedCost>g.loaded || (!this.inRange && S.ammo<reserveCost)) {
        if (input.pressed('fire')) audio.play('empty',{vol:.6});
        if (loadedCost>g.loaded && (this.inRange || S.ammo>=this.ammoW(d.proj))) this.startReload();
        return;
      }
      if (g.id==='rocket' && !pulse) {
        this.pulseShot={elapsed:0,duration:1};
        return;
      }
    }
    if(energy && !pulse) {
      this.pulseShot={elapsed:0,duration:1};
      return;
    }
    if((g.id==='epistol' || g.id==='railgun') && !pulse){
      this.pulseShot={elapsed:0,duration:Math.min(.085,.65/rate)};
      return;
    }
    if (d.proj === 'fire' && W.room?.office) {
      W.room.office.water.start();
      g.cd = 1 / rate;
      return;
    }
    // У CivAR учитываем долю кадра, прошедшую после окончания интервала.
    g.cd = 1 / rate - (g.id === 'civar' ? Math.min(g.overrun || 0, .9/rate) : 0);
    if(energy)g.cd=1;
    else if(pulse)g.cd=Math.max(0,g.cd-pulse.elapsed);
    if (alt) g.cd = Math.max(g.cd,alt.delay);
    if(g.id==='railgun')g.coolDuration=g.cd;
    const side = ak && !!this.akSide, fobj = side ? this.akimboObj : this.gunObj;   // side — второй ствол, в другой руке; первым бьёт основной
    if (ak) this.akSide = !side;
    const barrels=g.id==='dbl' && (mods.feed ? this.inRange || S.ammo>=2*this.ammoW(d.proj)*mods.ammo : g.loaded>=2) ? 2 : 1;
    const rounds = barrels;
    if (alt) {
      g.loaded -= loadedCost;
      if (!this.inRange && reserveCost) S.ammo-=reserveCost;
    } else if (!energy) {
      if (d.mag > 0 && !mods.feed) g.loaded-=rounds;
      else if (!this.inRange && (d.mag > 0 || !P.electro)) {
        const cost=this.ammoW(d.proj)*mods.ammo*rounds*(d.mag>0 ? 1 : .25);
        if (d.mag>0 && S.ammo<cost) return;
        S.ammo=Math.max(0,S.ammo-cost);
      }
    }
    const shotColor=g.id==='railgun' && g.ammoMode ? 0xb48cff : P.col;
    const muz0 = fobj.localToWorld(this.gunInfo.muz.clone());   // настоящее дуло выстрелившего ствола — для вспышки
    let muz = muz0.clone();
    const aimPt = W.aimPoint || muz.clone().add(this.aimDir.clone().multiplyScalar(20));
    // из-за укрытия: голова уже выглянула, а дуло ещё за стеной — тогда пуля идёт с линии взгляда
    // (от глаза или с камеры на глубине героини), иначе она бьёт в укрытие, хотя цель видно
    {
      const eye = W.camera.position.clone(), toMuz = muz.clone().sub(eye), L = toMuz.length(), tgtD = aimPt.distanceTo(muz);
      const dir0 = aimPt.clone().sub(muz).normalize();
      const blocked = (L > 0.05 && W.phys.ray(eye, toMuz.clone().normalize(), L, GROUPS.rayWorld)) || (tgtD > 0.6 && W.phys.ray(muz, dir0, Math.min(1.5, tgtD - 0.3), GROUPS.rayWorld));
      if (blocked) { const depth = this.fp ? 0.3 : Math.max(0.35, this.headPos().sub(eye).dot(this.aimDir)); muz = eye.addScaledVector(this.aimDir, depth); }
    }
    this.lastShotFrom = muz.clone();   // для отладки: откуда ушёл выстрел
    const base = aimPt.clone().sub(muz).normalize();
    const spread = this.shotSpread(g, mods) * (alt ? .25 : 1);
    const pellets = d.pellets + (d.pellets > 1 || S.pelletBonus ? S.pelletBonus : 0) * 1;
    let dmg = P.dmg * S.damage * mods.dmg * (alt ? alt.damage : 1);
    let extraPierce = alt?.pierce || 0;
    if (expert) {
      if (g.id==='carbine' && g.firstShot) dmg *= 2;
      if (g.id==='eshotgun') extraPierce += 2;
      if (g.id==='civar') {
        g.burst = W.time - (g.burstTime ?? -1) > .35 ? 1 : g.burst+1;
        g.burstTime = W.time;
        if (g.burst <= 3) extraPierce++;
      }
    }
    if (S.berserk && S.hp < S.maxHp * 0.3) dmg *= 1.4;
    if (S.killstreak) dmg *= 1 + Math.min(0.5, this.streak * 0.05);
    let crit = S.critChance + mods.crit; if (S.firstShotBuff && g.firstShot) crit = 1;
    g.firstShot = false; this.lastShotT = W.time;
    if (bird) releaseChicken(this,dmg*.12);
    const n = pellets*(alt ? alt.count : barrels);
    for (let i = 0; i < n; i++) {
      const dir = base.clone();
      if (alt && n>1) dir.applyAxisAngle(new THREE.Vector3(0,1,0),alt.fan*(2*i/(n-1)-1));
      if (spread > 0) { const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread; const up = new THREE.Vector3(0, 1, 0); const right = new THREE.Vector3().crossVectors(dir, up).normalize(); const u2 = new THREE.Vector3().crossVectors(right, dir); dir.addScaledVector(right, Math.cos(a) * r).addScaledVector(u2, Math.sin(a) * r).normalize(); }
      const o = { team: 'player', dmg: dmg, crit, critMult: S.critMult, pierce: S.pierce + (d.pierce || 0) + mods.pierce + extraPierce, bounce: (d.bounce || 0) + S.bounceBonus, source: this, range: S.range * (d.proj === 'rail' ? 2 : 1), push: d.push ?? (d.proj === 'rail' ? 6 : d.pellets > 1 ? 1.5 : 1.2), headMul: expert && g.id==='sniper' ? 4 : 2 };
      if (rail) {
        o.ricochetRail=true;
        o.bounce+=mods.feed ? effMag(S,g) : loadedCost;
      }
      if (expert && g.id==='dbl' && barrels===2) o.push *= 3;
      if (P.hitscan) hitscan(muz, dir, { ...o, beam: !!P.beam, col: shotColor, tracerChance: d.pellets > 1 ? 0.5 : 0.9 });
      else spawnProjectile(d.proj, muz.clone(), dir, { ...o, speed: P.spd * (expert && g.id==='xbow' ? 2 : alt?.speed || 1), areaMul: (1 + S.explosive * 0.3) * (alt?.radius || 1), dmg });
      if (S.explosive && P.hitscan && Math.random() < 0.35) { const h = W.phys.ray(muz, dir, 40, GROUPS.rayWorld); if (h) explode(h.point.clone().addScaledVector(h.normal, .2), 1.2 + S.explosive, dmg * 0.6, 'player', { selfMul: 0.2 }); }
    }
    // звук, вспышка, отдача
    audio.cue(g.id, d.snd, { vol: 0.95, important: true, jit: 0.05, rate: d.sndRate });
    if (!d.pump && g.id!=='dbl' && (d.proj === 'bullet' || d.proj === 'rifle')) setTimeout(() => audio.syn('tink', { pos: this.pos.clone().add(new THREE.Vector3(rand(-.5, .5), 0.05, rand(-.5, .5))), vol: 0.4 }), rand(250, 500));
    // от первого лица дуло у самого глаза — вспышка меньше, иначе закрывает весь экран
    if (W.fx) { const fk = this.fp ? (this.aimBlend > 0.5 ? 0.22 : 0.4) : 1; W.fx.flash(muz0, (d.proj === 'fire' ? 0.2 : 0.45 + d.pellets * 0.04) * fk, 0.05, shotColor); W.fx.light(muz0, shotColor, 3 * (this.fp ? 0.5 : 1), 6, 0.06); if (P.hitscan && !this.fp) W.fx.smoke(muz0, 1, 0x7a7a7a); }
    const recoilScale = recoilFactor(S,g.id);
    const kick = recoilScale * (d.kick ?? { pistol: .55, ricochet: .95, smg: .24, lmg: .3, shotgun: 1.7, dbl: 2.4, carbine: .9, sniper: 2.3, railgun: 2.1, rocket: 1.8, xbow: .55, chicken: .9, flamer: .04, epistol: .3, eshotgun: .9 }[g.id] ?? .6);
    if(g.id==='pistol')kickSlide(fobj);
    if(d.pump){
      g.pumpVariant=g.pumpVariant===0?1:0;
      g.pumpDuration=g.cd;
      g.queueReload=!mods.feed && g.loaded===0;
    }else if ((this.fp || g.id==='smg' || g.id==='carbine') && !ak) this.viewMotion.fire();
    this.recoil = Math.min(g.id==='dbl' ? 2.06 : 1.5, this.recoil + kick * 0.5); this.camKick += kick * 0.012;
    // боковой тычок камеры: у лёгких стволов почти нет, у дробовиков и крупного калибра заметный (каждый ствол — свой kick)
    this.camKickX += (Math.random() - 0.5) * kick * 0.018;
    // толчок самого стрелка назад (GUNS.shove): двустволка, ракетница, крупный калибр отбрасывают на шаг
    if (d.shove) { const b = this.aimDir.clone(); b.y = 0; if (b.lengthSq() > 1e-6) this.vel.addScaledVector(b.normalize(), -d.shove); }
    // с двумя стволами подбрасывает тот, что выстрелил (holdGun)
    if (ak) { if (side) this.kickB = Math.min(1.5, (this.kickB || 0) + kick * 0.5); else this.kickA = Math.min(1.5, (this.kickA || 0) + kick * 0.5); }
    W.shake = Math.max(W.shake, kick * 0.06);
    // тяжёлые стволы (GUNS.climb) уводят прицел вверх и чуть вбок: доводится в update за десятую долю секунды, обратно — мышью
    if (d.climb) { this.climbLeft = (this.climbLeft || 0) + d.climb * recoilScale; this.climbYaw = (this.climbYaw || 0) + (Math.random() - 0.5) * d.climb * recoilScale * 0.5; }
    // у револьвера с барабаном-узлом (Vanquish) барабан выстрелившего ствола доворачивается на камору за его паузу (weapons.js cylinderPose)
    { const C = fobj.userData.cyl; if (C) { C.n = (C.n || 0) + 1; C.dur = C.left = g.cd * (ak ? 2 : 1); } }
    W.room.flushBirds?.(this.pos);
    emit('noise', muz, d.proj === 'xbow' ? 8 : 28);
    if(g.id==='dbl' && !mods.feed)this.startReload(false,false,barrels);
    else if (!bird && !mods.feed && !d.pump && g.id!=='dbl' && !energy && !d.regen && d.mag > 0 && g.loaded <= 0) setTimeout(() => { if (this.gun()===g) this.startReload(); }, 120);
    emit('hud');
  }
  // ---------------------------------------------------------------- кувырок, пинок
  beginWallRun(want,forward) {
    if(this.athletics<2 || !this.ch.grounded || this.rolling || this.parkour ||
       this.pull || this.sitting || want.lengthSq()<.01) return false;
    const directions=[want.clone().normalize()];
    if(this.sprinting)for(const side of [-1,1])
      directions.push(new THREE.Vector3(-forward.z*side,0,forward.x*side));
    for(const dir of directions){
      const hit=W.phys.ray(this.chestPos(),dir,1.05,GROUPS.rayStatic);
      if(!hit || Math.abs(hit.normal.y)>.15 || hit.normal.dot(dir)>-.55)continue;
      const normal=hit.normal.clone().setY(0).normalize();
      const high=W.phys.ray(this.chestPos().setY(this.pos.y+1.85),dir,1.12,GROUPS.rayStatic);
      if(!high || high.normal.dot(normal)<.9)continue;
      this.wallNormal=normal;
      this.wallT=this.athletics>=3?5:3;
      this.wallLaunch=.33;
      this.wallPhase=0;
      this.ch.vy=5.8;
      this.vel.addScaledVector(normal,-this.vel.dot(normal));
      audio.play('parkour',{vol:.7});
      return true;
    }
    return false;
  }
  wallMotion(want,right,speed,dt){
    const n=this.wallNormal,into=n.clone().negate();
    const origin=this.chestPos();
    let hit=W.phys.ray(origin,into,1.12,GROUPS.rayStatic);
    if(!hit)hit=W.phys.ray(origin.setY(this.pos.y+.45),into,1.12,GROUPS.rayStatic);
    if(!hit || hit.normal.dot(n)<.9)return null;
    this.wallSide=into.dot(right);
    this.wallDistance=hit.toi;
    const climb=want.dot(into);
    const along=want.clone().addScaledVector(n,climb).multiplyScalar(Math.min(speed,10));
    // Pull toward a fixed offset, independent of movement input and aim.
    const gap=this.ch.radius+.095-hit.toi;
    along.addScaledVector(n,clamp(gap*12,-4,.8));
    this.wallLaunch=Math.max(0,this.wallLaunch-dt);
    const vertical=climb>.15?climb*2.7:climb<-.15?climb*3.1:-.32;
    this.ch.vy=this.wallLaunch>0?3.6+2.2*this.wallLaunch/.33:damp(this.ch.vy,vertical,14,dt);
    const motion=Math.hypot(want.length(),this.wallLaunch>0?1:0);
    this.wallPhase+=dt*Math.min(1,motion)*10;
    return along;
  }
  roll(dir) {
    if (this.rolling || this.parkour || this.dashCharges <= 0) return;
    this.dashCharges--; this.dashT = 3;
    // перекатом проходится всё ниже 0,7 м (автор 2026-12-01: «что слишком низко для перепрыгивания — проходимо перекатом»)
    this.ch.ctl.enableAutostep(0.7, 0.04, true);
    this.rolling = true; this.rollT = this.rollDur = [.74,.5,.54,.56][this.athletics]; this.rollDir.copy(dir.lengthSq() > 0.01 ? dir : this.forward()).setY(0).normalize();
    this.invuln = Math.max(this.invuln, [.3,.42,.46,.54][this.athletics]);
    if (this.athletics) startDodge(this);
    if (this.athletics < 3) this.rig.play('Roll', { speed: .725 / this.rollDur, fadeIn: 0.04, fadeOut: 0.12 });
    audio.play('roll', { vol: 0.85 });
  }
  // Контакты контроллера читаем до удаления тел. У летающих врагов нет коллайдера.
  turboImpact(prev, speed) {
    const dir = new THREE.Vector3(this.vel.x, 0, this.vel.z).normalize();
    const ctl = this.ch.ctl, hits = new Set();
    for (let i = 0; i < ctl.numComputedCollisions(); i++) {
      const hit = ctl.computedCollision(i);
      if (!hit?.collider || dir.dot(hit.normal1) > -0.15) continue;
      hits.add(hit.collider.handle);
    }
    const dx = this.pos.x - prev.x, dz = this.pos.z - prev.z;
    const dist2 = dx * dx + dz * dz;
    for (const e of this.rammed) {
      if (e.dead || e.removed || e.pos.distanceTo(this.pos) > 1.35 + (e.radius || 0.32)) this.rammed.delete(e);
    }
    let ramSnd = false;
    for (const e of W.enemies) {
      if (e.dead || e.removed || this.rammed.has(e)) continue;
      if (e.ch) {
        if (!hits.has(e.ch.collider.handle)) continue;
      } else {
        const x = e.pos.x - prev.x, z = e.pos.z - prev.z;
        const t = clamp((x * dx + z * dz) / Math.max(1e-6, dist2), 0, 1);
        const r = 0.34 + (e.isNest ? 0.8 : e.radius || 0.35);
        if (x * dir.x + z * dir.z <= 0 || (x - dx*t)**2 + (z - dz*t)**2 > r*r) continue;
        const chest = e.chestPos();
        if (Math.abs(chest.y - this.pos.y - 0.8) > 0.8 + r || !W.phys.los(this.chestPos(), chest, GROUPS.rayStatic)) continue;
      }
      this.rammed.add(e);
      e.damage(Math.round(speed * 4), { dir: dir.clone(), point: e.chestPos(), push: 16, kind: 'melee' });
      W.shake = Math.max(W.shake, 0.18);
      ramSnd = true;
    }
    if (ramSnd) audio.play(pick(['foot_h1', 'foot_h2', 'foot_h3']), { vol: 0.7 });
    for (const id of hits) {
      const pr = W.phys.colliderOwner.get(id);
      if (pr?.alive && pr.def?.hp && !pr.nobreak && !pr.nest) damageProp(pr, pr.hp, dir, null);
    }
  }
  slash() {
    if (!this.quickItem?.sword || !ASSETS.cyberkatana || this.kickCd>0 || this.rolling ||
        this.blade || this.parkour || this.cook || this.throwT>0 || this.dead || W.run.hub) return;
    startBlade(this,input.held('sprint') && input.held('up'));
  }
  kick() {
    if (this.kickCd > 0 || this.rolling) return;
    if (this.blade || this.parkour || this.cook || this.throwT > 0 || this.dead) return;
    const kickRoom=W.room;
    this.kickCd = 0.75;
    const power = this.sprinting ? 1.5 : 1;
    this.rig.play('Kick', { speed: 1.6, fadeIn: 0.05 });
    audio.play(pick(['foot_sw1', 'foot_sw2', 'foot_sw3']), { vol: 0.8 });
    setTimeout(() => {
      if(this.dead || W.player!==this || W.room!==kickRoom) return;
      const c = this.pos.clone().add(this.forward().multiplyScalar(0.9)).setY(this.pos.y+.8);
      let hit = false;
      for (const e of W.enemies) {
        if (e.dead) continue;
        const d = e.pos.distanceTo(c);
        if(d<1.4 && kickWindow(this,e)){hit=true;continue;}
        if (d < 1.4) { e.damage((22 + this.stats.damage * 0.8) * power, { dir: this.forward(), point: e.chestPos(), push: 10, kind: 'melee', counter:'kick' }); if (e.stun !== undefined) e.stun = Math.max(e.stun || 0, 0.6); hit = true; }
      }
      if(!hit)hit=kickWindow(this);
      // пинаем реквизит: стулья летят
      W.phys.pushAt(c, this.forward().add(new THREE.Vector3(0, 0.3, 0)), 14, 0.9);
      for (const pr of W.room.props) if (pr.alive && pr.obj && pr.def.hp) { const pp = pr.obj.getWorldPosition(V); if (pp.distanceTo(c) < 1.1) damageProp(pr, 20 * power, this.forward(), c, { push: 5 }); }
      emit('kick', c, this.forward());   // тайник разбивают ногой (raidinv.js)
      if (hit) { audio.play(pick(['foot_h1', 'foot_h2', 'foot_h3']), { vol: 0.75 }); W.shake = 0.25; W.hitstop = 0.05; }
    }, 140);
  }
  pullTo(target, speed) { this.pull = { target: target.clone(), speed, t: 0.5 }; }
  // ---------------------------------------------------------------- урон
  damage(dmg, o = {}) {
    if (W.god) return;   // отладка: бессмертие (devmenu.js)
    if (this.dead || W.mode !== 'play') return;
    if (o.source && o.source.harmless) return;   // обучение: охранный бот стреляет, но не ранит
    if (this.invuln > 0 && !o.silent) return;
    if (this.invuln > 0 && o.silent) return;
    const S = this.stats;
    if (!o.silent && !o.rollOnly && Math.random() < S.dodge) return;   // уклонилась — без надписи (автор)
    let d = dmg * (1 - S.damageReduction);
    if (S.armorShield > 0) { const a = Math.min(S.armorShield, d); S.armorShield -= a; d -= a; }
    if(d>=S.maxHp*.18)this.hitSignal=.32;
    S.hp -= d; this.shieldRegenT = 10; emit('playerHurt', d);
    if (W.hpFloor && W.run && W.run.tutorial && S.hp < S.maxHp * W.hpFloor) S.hp = S.maxHp * W.hpFloor;   // обучение, комната лечения: ниже порога не падает
    // вскрики Санко убраны (были мужские) — при ранении только звук удара
    if (!o.silent) { this.hurtT = 0.4; this.invuln = 0.25; this.ouch = 0.6; audio.play(pick(['hit1', 'hit2']), { vol: 0.5 + Math.min(0.4, d * 0.02) }); W.shake = Math.max(W.shake, Math.min(0.45, d * 0.02)); if (o.dir) emit('hurtDir', o.dir); }
    if (o.push && o.dir && this.ch) this.knock = o.dir.clone().setY(0).multiplyScalar(o.push * 0.7);
    if (S.thorns && o.melee && o.source && o.source.damage) o.source.damage(15, { dir: o.dir ? o.dir.clone().negate() : null });
    if (S.hp <= 0) {
      if (S.revive) { S.revive = false; S.hp = S.maxHp * 0.5; this.invuln = 2; emit('toast', 'Второе дыхание!'); audio.play('repair', { vol: 1 }); W.fx && W.fx.ring(this.pos, 4, 0xffffff, 0.6); return; }
      this.die();
    }
    emit('hud');
  }
  heal(n, passive=false) {
    const S=this.stats, before=S.hp;
    S.hp=Math.min(S.maxHp,S.hp+n*(S.healMul||1));
    if(!passive && S.hp>before && !this.healSignal)this.healSignal=.42;
    emit('hud');
  }
  die() {
    if (this.reloader) this.reloader.cancel();
    resetBlade(this);
    endHack(this);
    this.dead = true; this.stats.hp = 0;
    // гибель — оседает на колени и роняет голову (poses.js DeathKneel, решение автора 2026-11-25); нет клипа — прежний
    const dk = this.rig.actions.DeathKneel ? 'DeathKneel' : 'DeathBack';
    this.rig.play(dk, { hold: true }); this.rig.dead = true;
    // мёртвый скелет больше не смешивает позы (locomotion выходит сразу) — клип смерти включаем на полный вес сами, иначе она замирала стоя
    const da = this.rig.actions[dk]; if (da) { for (const x of Object.values(this.rig.actions)) if (x !== da) x.setEffectiveWeight(0); if (this.rig.special) this.rig.special.setEffectiveWeight(0); da.setEffectiveWeight(1); }
    audio.syn('thud', { vol: 1, pitch: 0.6 });   // смерть Санко: без голоса (прежний был мужской)
    if (this.gunObj) this.gunObj.visible = false;
    emit('playerDied');
  }
  // ---------------------------------------------------------------- кадр
  // лицо Санко — каждый кадр, и в игре, и в катсценах
  faceTick(dt) {
    this.talk -= dt; this.ouch -= dt; const f = this.face; if (!f) return;
    try {
      f.update(dt);
      if (this.talk > 0) { this.mt -= dt; if (this.mt <= 0) { this.mt = 0.09 + Math.random() * 0.08; f.setMouth(FACE_MOUTHS[Math.floor(Math.random() * FACE_MOUTHS.length)]); } }
      else if (this.ouch > 0) { if (this.mt !== -8) { this.mt = -8; f.setEmotion('angry'); f.setMouth('EI'); } }
      else if (this.mt !== -9) { this.mt = -9; f.setMouth('rest'); f.setEmotion('neutral'); }
    } catch (e) { }
  }
  update(dt) {
    this.faceTick(dt); updateDropped(dt);
    const S = this.stats;
    this.viewMotion.tick(dt);
    this.invuln -= dt; this.hurtT -= dt; this.kickCd -= dt; tickDraw(this,dt); this.slowT -= dt;
    this.recoil = damp(this.recoil, 0, this.gunId === 'civar' ? 14 : 9, dt); this.camKick = damp(this.camKick, 0, 7, dt); this.camKickX = damp(this.camKickX, 0, 7, dt);
    if (this.kickA) this.kickA = damp(this.kickA, 0, 9, dt); if (this.kickB) this.kickB = damp(this.kickB, 0, 9, dt);
    if (this.dashCharges < S.dashMax) { this.dashT -= dt; if (this.dashT <= 0) { this.dashCharges++; this.dashT = 3; emit('hud'); } }
    if (S.regen || this.regenBoost) this.heal((S.regen + (this.regenBoost || 0)) * dt,true);
    if (S.armorShieldMax > 0) { this.shieldRegenT -= dt; if (this.shieldRegenT <= 0 && S.armorShield < S.armorShieldMax) S.armorShield = Math.min(S.armorShieldMax, S.armorShield + dt * 5); }
    this.streakT -= dt; if (this.streakT <= 0) this.streak = 0;
    // Keep cooldowns, recharge and reload running for holstered backpack weapons.
    const weapons=this.tickingGuns ||= [];
    weapons.length=0;
    for(const slot of ['primary','secondary','electro']) if(this.slots[slot]) weapons.push(this.slots[slot]);
    if(W.run?.hub) { if(this.packGun) weapons.push(this.packGun); }
    else for(const it of W.run?.inv?.backpack?.items||[]) if(it.g) weapons.push(it.g);
    for(const g of weapons) {
      if (g.id === 'civar') g.overrun = g===this.gun() && g.cd>0 && g.cd<=dt && input.held('fire') ? dt-g.cd : 0;
      g.cd -= dt; if (g !== this.gun()) g.spin = 0;
      if(g.pumpDuration){
        if(g===this.gun() && !this.dead){
          const crossed=f=>g.cd<=g.pumpDuration*(1-f/34) && g.cd+dt>g.pumpDuration*(1-f/34);
          if(crossed(6))pumpSound();
          if(crossed(14))this.reloader.ejectShell(this.gunObj);
        }
        if(g.cd<=1e-8){
          g.pumpDuration=0;
          if(g.queueReload && g===this.gun() && !this.dead)this.startReload();
          g.queueReload=false;
        }
      }
    }
    if (this.dead) { this.clearQuickItem(); this.rig.locomotion(dt, 0, 0, 0); this.rig.update(dt); this.rig.simulateCloak(dt); this.group.position.copy(this.pos); return; }
    // --- ввод
    const lk = this.hack ? {x:0,y:0} : input.look(); this.camYaw -= lk.x * input.sens; this.camPitch = clamp(this.camPitch - lk.y * input.sens, -1.15, 0.75);
    if (this.climbLeft) {
      const k = Math.min(1, dt * 30), dp = this.climbLeft * k, dy = this.climbYaw * k;
      this.camPitch = clamp(this.camPitch + dp, -1.15, 0.75); this.camYaw += dy; this.climbLeft -= dp; this.climbYaw -= dy;
      if (Math.abs(this.climbLeft) < 1e-4) this.climbLeft = this.climbYaw = 0;
    }
    const mv = this.hack ? {x:0,y:0} : input.move();
    if (this.hack) this.camPitch = damp(this.camPitch, -.12, 12, dt);
    // cf — вперёд по камере, cr — вправо по камере (взгляд +Z, вверх +Y ⇒ право = −X)
    const cf = new THREE.Vector3(Math.sin(this.camYaw), 0, Math.cos(this.camYaw)), cr = new THREE.Vector3(-cf.z, 0, cf.x);
    // cr указывает влево от камеры (правая рука героини — −X): правее = −cr
    const want = new THREE.Vector3().addScaledVector(cf, mv.y).addScaledVector(cr, mv.x);
    if (want.lengthSq() > 1) want.normalize();
    this.aiming = !this.quickItem && !this.hack && input.held('aim') && !this.drawAction;
    this.aimBlend = damp(this.aimBlend, this.aiming ? 1 : 0, 12, dt);
    const sprint = input.held('sprint') && mv.y > 0.3 && !this.aiming && !this.rolling && !this.parkour && !this.pull;
    this.sprintTime = !sprint ? 0 : this.running === 3 ? 3 :
      this.sprinting ? Math.min(3, this.sprintTime + dt * (this.running ? 2 : 1)) : 0;
    this.sprinting = sprint;
    const turbo = this.spdT > 0 && this.turboMax > 0;
    const runSpeed = turbo ? this.spdMul + (this.turboMax - this.spdMul) * this.sprintTime / 3
      : 1.45 * (1 + 0.5 * this.sprintTime / 3) * [1,1,1.3,1.56][this.running];
    let speed = S.moveSpeed * (this.sprinting ? runSpeed : 1) * (this.aiming ? 0.62 : 1) * (this.slowT > 0 ? 0.55 : 1) * (W.room?.slowAt?.(this.pos) ? 0.6 : 1);
    if (this.stimT > 0) { this.stimT -= dt; speed *= 1.4; }
    if (this.spdT > 0) {
      if (!turbo || !sprint) speed *= this.spdMul;
      this.spdT = Math.max(0, this.spdT - dt);
      if (!this.spdT) { this.rammed.clear(); this.turboMax = 0; }
    }
    // пробел: у препятствия — паркур, иначе кувырок
    if (this.wallT>0) {
      this.wallT = !this.pull && !this.blade && !input.pressed('roll') ? Math.max(0,this.wallT-dt) : 0;
      if(this.wallT<1e-8){ this.wallT=0; this.ch.vy=Math.min(this.ch.vy,0); }
    } else if (!this.hack && !this.blade && input.pressed('roll')) {
      const dir = want.lengthSq() > .01 ? want : cf;
      if (!this.tryParkour(dir) && !this.beginWallRun(want,cf)) this.roll(dir);
    }
    if (this.rolling || this.parkour) this.sprinting = false;
    const hub = !!(W.run && W.run.hub);   // Пинки и бомбы отключены и в тире.
    if (!this.hack) {
      if (input.pressed('kick') && !hub) this.kick();
      if (input.pressed('railMode')) this.toggleRail();
      else if (input.pressed('altFire')) this.toggleFire();
      if (!this.quickItem && input.pressed('reload')) this.startReload(true);
      // в прицеле Q/E — наклон и плечо камеры (Q — влево, E — вправо), без прицела — смена ствола и «взять»
      let leanT = 0;
      if (this.aiming) {
        if (input.held('swap')) { leanT = -1; this.shoulder = -1; } else if (input.held('use')) { leanT = 1; this.shoulder = 1; }
      } else if (input.pressed('swap')) this.cycle(1);
      this.lean = damp(this.lean, leanT, 9, dt);
      this.shBlend = damp(this.shBlend, this.shoulder, 8, dt);
      if (input.pressed('fp')) { this.fp = !this.fp; try { localStorage.setItem('hood_fp', this.fp ? '1' : '0'); } catch (e) { } emit('toast', this.fp ? 'Вид от первого лица' : 'Вид от третьего лица'); }
      if (input.wheel()) this.cycle(input.wheel() > 0 ? 1 : -1);
      W.hooks.hotbar?.(this);
      if (!this.blade) this.bombTick(dt, hub);
      if (input.pressed('heal') && !hub) this.useRepair();
    }
    // --- движение
    const acc = 1 - Math.exp(-dt * (this.rolling ? 20 : 12));
    let target = (this.wallT > 0 ? want.clone() : want).multiplyScalar(speed);
    if (this.rolling && !this.parkour) this.tryParkour(this.rollDir, { roll: true });
    if (this.rolling) {
      this.rollT -= dt;
      const impact = this.rollDur * (1-SLAP);
      if (!this.athletics && !this.parkour && this.rollT <= impact && this.rollT+dt > impact && this.ch.grounded) {
        audio.syn('thud',{pos:this.pos,vol:.68});
        W.shake = Math.max(W.shake,.09);
      }
      target = this.rollDir.clone().multiplyScalar([4.3,8.5,10,10][this.athletics]);
      if (this.rollT <= 0) { this.rolling = false; this.ch.ctl.enableAutostep(0.35, 0.08, true); }
    }
    if (this.pull) { this.pull.t -= dt; const to = this.pull.target.clone().sub(this.pos).setY(0); if (to.length() < 1.6 || this.pull.t <= 0) this.pull = null; else target = to.normalize().multiplyScalar(this.pull.speed); }
    if(this.wallT>0) {
      const along=this.wallMotion(want,cr,speed,dt);
      if(along)target=along;
      else { this.wallT=0; this.ch.vy=Math.min(this.ch.vy,0); }
    }
    this.wallLean = damp(this.wallLean,this.wallT>0 ? this.wallSide : 0,10,dt);
    // Club patrons impede running, but leave dodges and knockback intact.
    if(W.room?.crowdDrag && this.ch.grounded && !this.blade?.thrust && !this.rolling) target.multiplyScalar(1-W.room.crowdDrag);
    this.vel.x += (target.x - this.vel.x) * acc; this.vel.z += (target.z - this.vel.z) * acc;
    if (this.knock) { this.vel.add(this.knock); this.knock.multiplyScalar(Math.exp(-dt * 10)); if (this.knock.lengthSq() < 0.01) this.knock = null; }
    bladeMotion(this,dt);
    const prev = this.pos.clone();
    if (this.parkour) this.parkourStep(dt);
    else {
      if(this.wallT<=0)this.ch.vy = this.ch.grounded ? -1 : this.ch.vy - 22 * dt;
      // Рывок проходит через персонажей, но останавливается у стен, декора и ворот.
      const lunging = this.blade?.thrust && this.blade.t >= .1 && this.blade.t < .37;
      const n = W.phys.moveCharacter(this.ch, this.vel.x * dt, this.ch.vy * dt, this.vel.z * dt, lunging ? GROUPS.rayMove : GROUPS.player);
      this.pos.set(n.x, n.y - 0.8, n.z);
      if(this.wallT>0 && this.ch.grounded && this.ch.vy<=0)this.wallT=0;
      bladeHit(this);
      if (this.spdT > 0 && turbo && !hub && !this.rolling && !this.pull && !this.aiming && (mv.x || mv.y)) {
        const impactSpeed = Math.hypot(this.vel.x, this.vel.z);
        if (impactSpeed > S.moveSpeed * 1.45) this.turboImpact(prev, impactSpeed);
      }
    }
    this.speedNow = prev.distanceTo(this.pos) / Math.max(dt, 1e-4);
    // покачивание от шага: фаза копится по пройденному пути, амплитуда — от скорости: на ходьбе еле заметно,
    // на бегу сильнее. Темп сознательно медленнее шагов (0.34 против 0.55 у stepT): на здешней скорости ходьбы
    // шаг выходит ~3 Гц, и боб в такт ему читался как тремор, а не как походка. В прыжке/кувырке/паркуре — гаснет
    {
      const v = this.speedNow;
      const w = clamp((v - 0.35) / Math.max(0.6, this.stats.moveSpeed * 1.35), 0, 1);
      this.bobW = damp(this.bobW, this.rolling || this.parkour || !this.ch.grounded ? 0 : w, 5, dt);
      // dt обязателен: без него фаза прыгала на ~9 рад за кадр и покачивание читалось как дрожь
      this.bobT += Math.max(0, v) * 0.34 * Math.PI * Math.min(1, this.bobW * 2) * dt;
    }
    // --- безделье: через 20 с — выходки, через 2 минуты — садится играть в приставку
    {
      const g0 = this.gun();
      const busyNow = this.fp || mv.x || mv.y || input.held('fire') || input.held('aim') || input.pressed('kick') || input.pressed('roll') || input.pressed('reload') || this.rolling || (W.room && W.room.locked) || (g0 && g0.reloading) || this.hurtT > 0;
      const looking = Math.abs(lk.x) + Math.abs(lk.y) > 4;
      // клуб (автор 2026-12-09): постояла без дела пару секунд, боя нет — убирает ствол и танцует в такт с толпой
      const clubOK = !!(W.room && W.room.club) && !(W.enemies || []).some((e) => !e.dead && !e.removed) && this.ch.grounded;
      if (busyNow || (this.dancing && !clubOK)) { if (this.dancing) this.endDance(); }
      if (busyNow) { this.idleT = 0; this.nextFidget = 20; if (this.fidget || this.sitting) this.endFidget(); }
      else {
        if (!looking || this.sitting || this.dancing) this.idleT = (this.idleT || 0) + dt;
        if (clubOK && !this.dancing && !this.sitting && this.idleT >= 2.5) { if (this.fidget) this.endFidget(); this.startDance(); }
        if (!this.fidget && !this.sitting && !this.dancing) {
          if (this.idleT >= 120) this.startSit();
          else if (this.idleT >= (this.nextFidget ?? 20)) this.startFidget();
        }
      }
      if (this.fidget) { this.fidget.t += dt; if (this.fidget.t >= this.fidget.dur) this.endFidget(true); }
      if (this.sitting) this.updateConsole(dt);
    }
    // --- поворот: к прицелу (стрейф), при спринте — по ходу; в безделье — к камере
    const showOff = this.fidget ? (this.fidget.name === 'Wave' ? Math.PI : Math.PI - 0.55) : this.sitting ? Math.PI - 0.5 : this.dancing ? Math.PI - 0.35 : null;
    // танцует вместе с напарницей (companions.js danceMode): лицом между камерой и ней
    const mate = this.dancing && (W.allies || []).find((a) => a.dancing);
    let danceYaw = null;
    if (mate && this.camPos) {
      const toC = new THREE.Vector3(this.camPos.x - this.pos.x, 0, this.camPos.z - this.pos.z).normalize(), toK = new THREE.Vector3(mate.pos.x - this.pos.x, 0, mate.pos.z - this.pos.z).normalize();
      toC.addScaledVector(toK, 1.4); danceYaw = Math.atan2(toC.x, toC.z);
    }
    const tgtYaw = danceYaw !== null ? danceYaw : showOff !== null ? this.camYaw + showOff : this.rolling ? (this.athletics && this.dodgePose ? this.dodgePose.yaw : Math.atan2(this.rollDir.x, this.rollDir.z)) : this.camYaw;
    this.yaw = dampAngle(this.yaw, tgtYaw, this.rolling ? 18 : 14, dt);
    // --- стрельба
    const g = this.gun();
    for (const current of weapons) {
      if (GUNS[current.id].regen) {
        const cap=effMag(S,current);
        if (current.loaded>=cap) { current.recharge=0; continue; }
        const period=effReload(S,current);
        current.recharge=(current.recharge || 0)+dt;
        if (current.recharge+1e-8>=period) {
          current.loaded++;
          current.recharge=current.loaded>=cap ? 0 : Math.max(0,current.recharge-period);
          if (current.loaded===cap) current.firstShot=true;
          emit('hud');
        }
        continue;
      }
      if (!current.reloading) continue;
      // По таймеру активного слота, один раз независимо от числа проходов IK.
      if(current.shellPlan){
        for(const [u,cue] of current.shellPlan.ev){
          const at=current.reloadDuration*(1-u);
          if(current.reloadT<=at || current.reloadT-dt>at)continue;
          if(cue==='insert'){
            const cost=this.ammoW(GUNS[current.id].proj);
            if(current.loaded>=effMag(S,current)||(!hub && S.ammo<cost))continue;
            if(!hub)S.ammo-=cost;
            current.loaded++;
            if(current===g)audio.shotgun('insert',.34);
            emit('hud');
          }else if(current===g)pumpSound();
        }
      }else if(current===g)this.reloader.pouchSound(g,dt);
      current.reloadT -= dt;
      if (current.reloadT <= 1e-8) this.finishReload(current);
    }
    if (g) {
      const d = GUNS[g.id];
      const armed = !this.quickItem && !this.blockQuickFire && !this.hack && (!hub || this.inRange);
      const want2 = armed && (d.pump || g.id==='dbl' ? (input.held('fire')||input.pressed('fire')) : d.mode === 'auto' ? input.held('fire') : input.pressed('fire'));
      if(this.pulseShot){
        const pulse=this.pulseShot;
        pulse.elapsed+=dt;
        if(this.blade || !armed || this.rolling || this.parkour)this.pulseShot=null;
        else if(pulse.elapsed+1e-8>=pulse.duration){
          this.pulseShot=null;
          this.fire(dt,pulse);
        }
      } else if (want2 && !this.blade) this.fire(dt); else if (d.spinup) g.spin = Math.max(0, g.spin - dt * 2);
      this.updateSidearms(g,dt);
    }
    // --- шаги
    if (!this.rolling && this.speedNow > 1.2) {
      this.stepT -= dt * this.speedNow * 0.55;
      if (this.stepT <= 0) { this.stepT = 1; const surf = W.room?.surfAt?.(this.pos) || W.room?.surf || 'concrete'; audio.syn('step', { surf, vol: this.sprinting ? 0.7 : 0.45, pos: this.pos.clone().setY(0.1), hrtf: false }); if (this.sprinting) emit('noise', this.pos, 9); }
    }
    this.animate(dt);
  }
  // ---------------------------------------------------------------- безделье
  startFidget() {
    const pool = ['Wave', 'Stretch', 'HeadDrop', 'Toss'].filter((n) => n !== this.lastFidget && this.rig.actions[n] && !(n === 'Toss' && this._unarmed));
    const name = pool[Math.floor(Math.random() * pool.length)]; if (!name) return;
    this.lastFidget = name;
    const speed = { Wave: 0.8, Stretch: 1, HeadDrop: 1, Toss: 1 }[name];
    const dur = this.rig.play(name, { speed, fadeIn: 0.35, fadeOut: 0.4 }) || 2;
    this.fidget = { name, t: 0, dur: name === 'Wave' ? 2.7 : dur };
    this.nextFidget = this.idleT + 14 + Math.random() * 6;
    this.showGun(name === 'Toss');
    if (name === 'HeadDrop') { later(1.3, () => this.fidget && this.fidget.name === 'HeadDrop' && audio.syn('thud', { pos: this.pos, vol: 0.8, pitch: 1.4 })); later(0.55, () => this.fidget && audio.syn('metal', { pos: this.headPos(), vol: 0.5, pitch: 2 })); }
    if (name === 'Toss') later(0.75, () => this.fidget && audio.syn('swoosh', { pos: this.headPos(), vol: 0.6 }));
  }
  endFidget(natural = false) {
    const ov = this.rig.over; if (ov && this.fidget && ov.a.getClip().name === this.fidget.name) ov.dur = Math.min(ov.dur, ov.t + ov.fadeOut * 0.6);
    if (this.fidget && this.fidget.name === 'Toss' && !natural) audio.syn('impact', { pos: this.pos, mat: 'metal', vol: 0.4 });
    this.fidget = null;
    if (this.sitting) { this.sitting = false; if (this.console) this.console.visible = false; }
    this.showGun(true);
  }
  // танец в клубе: слой life.js поверх Idle, такт и энергия — от толпы (crowd.js: W.clubBeat, W.clubEnergy)
  startDance() {
    this.dancing = true; this.danceOut = 0; this.showGun(false);
    if (!this.danceLife) { this.danceLife = new Life(this.rig, { role: 'hero' }); this.danceRestore = this.rig.restore; }
    this.rig.restore = this.danceRestore;   // кости, которые трогает слой, каждый кадр возвращаются к позе клипа
  }
  // конец танца: слой гаснет за 0,2 с поверх обычной позы со стволом
  endDance() { this.dancing = false; this.danceOut = 0.25; this.showGun(true); }
  showGun(v) { v = v && !this.quickItem && !this.hack && !this._unarmed && !this.blade; if (this.gunObj) this.gunObj.visible = v; if (this.akimboObj) this.akimboObj.visible = v; }
  startSit() {
    this.sitting = true; this.showGun(false);
    if (!this.console) this.console = makeConsole();
    if (!this.console.parent) W.scene.add(this.console);
    this.console.visible = true; this.beepT = 1.2;
    emit('toast', 'Она решила, что ты ушла за чаем');
  }
  updateConsole(dt) {
    const c = this.console; if (!c) return;
    const hl = this.rig.bones.handL.getWorldPosition(new THREE.Vector3()), hr = this.rig.bones.handR.getWorldPosition(new THREE.Vector3());
    const mid = hl.add(hr).multiplyScalar(0.5);
    const head = this.rig.bones.head.getWorldPosition(new THREE.Vector3());
    c.position.copy(mid).add(new THREE.Vector3(0, 0.04, 0));
    c.lookAt(head.add(new THREE.Vector3(0, 0.2, 0)));
    c.userData.tick(dt);
    this.beepT -= dt;
    if (this.beepT <= 0) {
      this.beepT = 0.18 + Math.random() * 0.5;
      const notes = [523, 587, 659, 784, 880, 1046];
      audio.syn('ui', { f: notes[Math.floor(Math.random() * notes.length)] * (Math.random() < 0.15 ? 0.5 : 1), vol: 0.22, pos: c.position.clone(), bus: undefined });
      if (Math.random() < 0.03) audio.syn('card', { f: 523, pos: c.position.clone(), vol: 0.35 });
    }
  }
  animate(dt) {
    resetDodge(this);
    resetStride(this);
    const rig = this.rig;
    // первое лицо сжимает шею и голову в конце кадра — до анимации возвращаем им размер
    for (const b of [rig.bones.neck, rig.bones.head]) if (b) b.scale.setScalar(1);
    this.group.position.copy(this.pos); rig.root.rotation.set(0, this.yaw, 0); rig.root.position.set(0, 0, 0);
    const f = this.forward(), r = new THREE.Vector3(-f.z, 0, f.x);
    const fw = (this.vel.x * f.x + this.vel.z * f.z) / this.stats.moveSpeed, rt = (this.vel.x * r.x + this.vel.z * r.z) / this.stats.moveSpeed;
    rig.locomotion(dt, fw, rt, Math.hypot(this.vel.x, this.vel.z), { runSpeed: this.stats.moveSpeed, sprint: this.sprinting, twist: true, fall: !!this.parkour || (!this.ch.grounded && this.ch.vy < -6), pose: this.sitting ? 'SitPlay' : undefined });
    const stride=prepareStride(this,dt,fw,rt);
    rig.update(dt);
    this.fpArms();
    this.bodyLean(dt);
    combatStride(this,stride);
    this.rollSpin();
    if(this.wallT>0 && !this.fp)wallStride(this);
    // в Убежище — без оружия: ствол убран, руки свободны, поверх клипов — дыхание и привычки (life.js)
    const unarmed = !this.gun() || (!!W.run?.hub && !this.inRange);
    if (unarmed !== !!this._unarmed) {
      this._unarmed = unarmed;
      if (unarmed) { if (!this.life) this.life = new Life(rig, { role: 'hero' }); } else { this.life = null; rig.restore = null; }
      this.showGun(!unarmed);
      if (unarmed) stopDraw(this);
      else if (this.gun()) beginDraw(this);
    }
    if (unarmed && this.gunObj && this.gunObj.visible) this.showGun(false);
    // корпус к прицелу
    const aimPitch = Math.asin(clamp(this.aimDir.y, -0.95, 0.95));
    const busy = this.rolling || !!this.parkour || (rig.over && ['Kick', 'Roll'].includes(rig.over.a.getClip().name));
    if (this.dancing && !this.fidget && !this.sitting) {
      this.danceLife.update(dt, { still: true, work: true, dance: true, beat: W.clubBeat, energy: W.clubEnergy });
      rig.root.position.y += this.danceLife.hop - this.danceLife.drop;
      rig.headLook(this.camPos, 0.35, 0.8);
    } else if (this.fidget || this.sitting) {
      // выходки: руки свободны; в «Привет» смотрит в камеру, иначе голову ведёт сам клип
      if (this.life) this.life.snap();
      if (this.fidget && this.fidget.name === 'Wave') rig.headLook(this.camPos, 0.85, 1.1);
      if (this.fidget && this.fidget.name === 'Toss') this.tossGun();
    } else if (this.dodgeStowed) {
      this.showGun(false);
    } else if (unarmed) {
      if (!busy) rig.leanSpine(this.lean * 0.3);
      this.life.update(dt, { still: this.speedNow < 0.4, talking: this.talk > 0, work: false });
      rig.headLook(rig.bones.head.getWorldPosition(new THREE.Vector3()).addScaledVector(this.aimDir, 30), busy ? 0 : 0.55, 1.0);
    } else {
      if (!busy) rig.aimSpine(aimPitch * 0.6 + this.recoil * 0.05, 0, 1);
      if (!busy) rig.leanSpine(this.lean * 0.55);
      if (this.blade) {
        this._gunCam=null;
        const u=this.blade.t;
        rig.leanSpine(this.blade.thrust ? -.24*Math.sin(u/.58*Math.PI) : .22*Math.sin(u/.58*Math.PI*2));
      } else if (!this.hack && !this.quickItem) this.holdGun(busy ? 0 : 1, dt);
      // голова смотрит туда же, куда прицел, но в пределах шеи (вниз до 43°, вверх до 37°, вбок до 57°)
      rig.headLook(rig.bones.head.getWorldPosition(new THREE.Vector3()).addScaledVector(this.aimDir, 30), busy ? 0 : 0.85, 1.0);
      // танец только что кончился: слой гаснет поверх позы со стволом, без рывка
      if (this.danceOut > 0 && this.danceLife) {
        this.danceOut -= dt;
        this.danceLife.update(dt, { still: false, work: true, quick: true, beat: W.clubBeat, energy: W.clubEnergy });
        rig.root.position.y += this.danceLife.hop - this.danceLife.drop;
        if (this.danceOut <= 0) rig.restore = null;
      }
    }
    this.parkourPose();

    // где глаза — после наклонов корпуса и доворота головы, до сжатия шеи: по ним ставится камера от первого лица
    if (rig.bones.head) { this.eyeBase ||= new THREE.Vector3(); rig.bones.head.getWorldPosition(this.eyeBase); }
    // первое лицо: шею и голову (с капюшоном) сжимаем в точку — камера стоит на их месте, тело и руки видно
    if (this.fp) { const nb = rig.bones.neck || rig.bones.head; if (nb) { nb.scale.setScalar(0.001); nb.updateMatrixWorld(true); } }
    // ветер плаща от движения
    const wv = new THREE.Vector3(-this.vel.x * 2, 0, -this.vel.z * 2); const gw = windNow(); if (gw) wv.add(gw);
    rig.simulateCloak(dt, wv);
  }
  // ---------------------------------------------------------------- паркур (автор 2026-12-01: перепрыгивать небольшие препятствия,
  // забираться в прыжке на автобусы и ларьки). Пробел у препятствия вместо переката: низкое (отбойник, стол, машина до 1,7 м) —
  // перемахнуть с упором рукой; высокое (ларёк, автобус, контейнер до 3,4 м) или длинное низкое — зацепиться за край и подтянуться.
  // Препятствие меряется лучами: передняя грань, профиль верха через каждые 25 см, место приземления, просвет над головой
  // o.roll — подскок в перекате: низкое (до 0,75 м) перекатом перемахивается, широкое — перекатом на него
  tryParkour(dir, o = {}) {
    if ((this.rolling && !o.roll) || this.parkour || this.sitting || !this.ch.grounded || !W.room) return false;
    const d = dir.clone().setY(0); if (d.lengthSq() < 0.01) return false; d.normalize();
    const R = W.room, y0 = this.pos.y, G = GROUPS.rayMove, DOWN = new THREE.Vector3(0, -1, 0), UP = new THREE.Vector3(0, 1, 0);
    const at = (h, p = this.pos) => new THREE.Vector3(p.x, y0 + h, p.z);
    // бортики настилов (эстакада, мост) и ворота — не перелезаем
    const bad = (h) => { const g = h.collider.collisionGroups() >>> 16; return (g & (16 | 64)) !== 0; };
    let front = null;
    for (const h of o.roll ? [0.2, 0.4, 0.6] : [0.45, 0.8, 1.15]) { const hit = W.phys.ray(at(h), d, o.roll ? 0.75 : 1.4, G); if (hit && Math.abs(hit.normal.y) < 0.6 && (!front || hit.toi < front.toi)) front = hit; }
    if (!front || bad(front)) return false;
    const ceil = R.indoor ? Math.min(y0 + 4.2, (R.H || 3) - 0.05) : y0 + 4.4;
    const topAt = (k) => { const p = this.pos.clone().addScaledVector(d, front.toi + k); const h = W.phys.ray(new THREE.Vector3(p.x, ceil, p.z), DOWN, ceil - y0 + 5, G); return h ? { y: h.point.y - y0, n: h.normal.y, p: h.point, h } : null; };
    // верх меряем у самой грани и чуть дальше: у тонкого (парапет крыши 14 см) за 16 см от грани уже пусто
    const tA = topAt(0.05), tB = topAt(0.16), t0 = tA && tB ? (tA.y >= tB.y ? tA : tB) : tA || tB;
    if (!t0 || t0.n < 0.7 || bad(t0.h)) return false;
    if (o.roll ? t0.y < 0.12 || t0.y > 0.75 : t0.y < 0.38 || t0.y > 3.4) return false;
    const edge = this.pos.clone().addScaledVector(d, front.toi).setY(y0 + t0.y);
    const mat = front.owner && front.owner.def ? front.owner.def.mat : null;
    // низкое: ищем, где верх снова уходит к полу — там приземлимся
    // На крышу Колосса нужно подняться и остаться, а не перелететь насквозь.
    if (t0.y <= 1.7 && t0.h.collider.collisionGroups() !== GROUPS.deck) {
      let top = t0.y, land = null;
      for (let k = 0.41; k <= 3.9; k += 0.25) {
        const t = topAt(k); if (!t) break;
        // за препятствием пол или обрыв до 4,5 м (парапет крыши — спрыгнуть вниз)
        if (t.y < 0.3) { if (t.y > -4.5) land = k; break; }
        if (t.y > (o.roll ? 0.8 : 1.75) || t.n < 0.6) { top = 99; break; }
        top = Math.max(top, t.y);
      }
      if (top < 99 && land !== null) {
        const far = front.toi + land, total = far + 0.5;
        // над препятствием свободно: проходят ноги и корпус
        for (const h of [top + 0.3, top + 0.9]) { const hit = W.phys.ray(at(h), d, total, G); if (hit) return false; }
        // место приземления: пол есть, вокруг не тесно. Прямо за препятствием тесно (ларёк вплотную) — чуть дальше или в сторону
        const side = new THREE.Vector3(-d.z, 0, d.x);
        const landAt = (dist, sh) => {
          const L = this.pos.clone().addScaledVector(d, dist).addScaledVector(side, sh);
          const g = W.phys.ray(at(top + 0.5, L), DOWN, top + 5.5, G); if (!g || g.point.y - y0 > 0.3 || g.point.y - y0 < -4.6) return null;
          L.y = g.point.y;
          for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (W.phys.ray(new THREE.Vector3(L.x, L.y + 0.9, L.z), new THREE.Vector3(sx, 0, sz), 0.3, G)) return null;
          return L;
        };
        let L = null;
        for (const ex of [0, 0.4, 0.8]) { for (const sh of [0, 0.35, -0.35, 0.6, -0.6]) { L = landAt(total + ex, sh); if (L) break; } if (L) break; }
        if (!L) return false;
        const p1 = this.pos.clone().addScaledVector(d, front.toi - 0.05).setY(y0 + top + 0.1);
        const p2 = this.pos.clone().addScaledVector(d, far + 0.05).setY(y0 + top + 0.1);
        if (o.roll) this.startParkour('rollvault', d, [this.pos.clone(), p1.setY(p1.y + 0.1), p2.setY(p2.y + 0.1), L], [0.08, clamp((far - front.toi) / 7, 0.06, 0.4), 0.12 + Math.max(0, y0 - L.y) * 0.08], edge, top, mat);
        else this.startParkour('vault', d, [this.pos.clone(), p1, p2, L], [0.17, clamp((far - front.toi) / 5.5, 0.1, 0.5), 0.17 + Math.max(0, y0 - L.y) * 0.08], edge, top, mat);
        return true;
      }
      // в перекате на широкое низкое (помост, ступень) — перекатом на него
      if (o.roll && top <= 0.8) {
        const T = topAt(0.5); if (!T || T.y > 0.8 || W.phys.ray(new THREE.Vector3(this.pos.x, y0 + T.y + 0.05, this.pos.z).addScaledVector(d, front.toi + 0.5), UP, 1.0, G)) return false;
        const p1 = this.pos.clone().addScaledVector(d, front.toi - 0.05).setY(y0 + T.y + 0.2), p2 = this.pos.clone().addScaledVector(d, front.toi + 0.35).setY(y0 + T.y + 0.1), p3 = this.pos.clone().addScaledVector(d, front.toi + 0.7).setY(y0 + T.y);
        this.startParkour('rollvault', d, [this.pos.clone(), p1, p2, p3], [0.08, 0.08, 0.1], edge, T.y, mat);
        return true;
      }
    }
    if (o.roll) return false;
    // высокое или длинное: наверху есть где стоять, над краем свободно на рост, над героиней — на прыжок
    const t1 = topAt(0.6); if (!t1 || Math.abs(t1.y - t0.y) > 0.3 || t1.n < 0.7) return false;
    const top = Math.max(t0.y, t1.y);
    const E = this.pos.clone().addScaledVector(d, front.toi + 0.6).setY(y0 + top);
    if (W.phys.ray(E.clone().add(new THREE.Vector3(0, 0.05, 0)), UP, 1.8, G)) return false;
    if (W.phys.ray(new THREE.Vector3(E.x, y0 + top + 0.9, E.z), d.clone().negate(), 0.6, G)) return false;
    if (W.phys.ray(at(1.6), UP, Math.max(0.1, top + 0.4 - 1.6), G)) return false;
    const hangY = Math.max(y0, y0 + top - 1.05);
    const p1 = this.pos.clone().addScaledVector(d, Math.max(0, front.toi - 0.34)).setY(hangY);
    const p2 = this.pos.clone().addScaledVector(d, front.toi + 0.2).setY(y0 + top + 0.04);
    const p3 = this.pos.clone().addScaledVector(d, front.toi + 0.6).setY(y0 + top);
    this.startParkour('climb', d, [this.pos.clone(), p1, p2, p3], [hangY > y0 + 0.2 ? 0.3 : 0.12, 0.42, 0.16], edge, top, mat);
    return true;
  }
  startParkour(kind, dir, pts, durs, edge, top, mat) {
    const factor = [1.55,1,.78,.7][this.athletics];
    durs = durs.map(t => t * factor);
    this.parkour = { kind, dir, pts, durs, t: 0, dur: durs.reduce((a, b) => a + b, 0), edge, top, mat, contact: false };
    this.vel.set(0, 0, 0); this.sprintCarry = this.sprinting;
    if (kind !== 'rollvault') audio.play('parkour', { vol: 0.75, rate: kind === 'climb' ? 0.9 : 1.05 });
    if (kind === 'climb') this.showGun(false);
  }
  // кадр паркура: тело ведём по ломаной (подъём, проход над препятствием или подтягивание, спуск), коллайдер — следом
  parkourStep(dt) {
    const K = this.parkour; K.t += dt;
    const [a, b, c] = K.durs, P = K.pts, t = K.t;
    const ease = (x) => 1 - (1 - x) * (1 - x), easeIn = (x) => x * x, sm = (x) => x * x * (3 - 2 * x);
    let p;
    if (t < a) { const u = t / a; p = P[0].clone().lerp(P[1], 0); p.x = P[0].x + (P[1].x - P[0].x) * sm(u); p.z = P[0].z + (P[1].z - P[0].z) * sm(u); p.y = P[0].y + (P[1].y - P[0].y) * ease(u); }
    else if (t < a + b) {
      const u = (t - a) / b;
      if (K.kind === 'climb') { p = new THREE.Vector3(); p.y = P[1].y + (P[2].y - P[1].y) * ease(Math.min(1, u * 1.35)); const hz = sm(clamp((u - 0.45) / 0.55, 0, 1)); p.x = P[1].x + (P[2].x - P[1].x) * hz; p.z = P[1].z + (P[2].z - P[1].z) * hz; }
      else { p = P[1].clone().lerp(P[2], u); p.y += 0.08 * Math.sin(Math.PI * u); }
      if (!K.contact) { K.contact = true; audio.syn(K.mat === 'metal' ? 'metal' : 'thud', { pos: K.edge, vol: 0.35, pitch: 1.5 }); }
    } else { const u = Math.min(1, (t - a - b) / c); p = P[2].clone().lerp(P[3], sm(u)); p.y = P[2].y + (P[3].y - P[2].y) * (K.kind === 'vault' ? easeIn(u) : sm(u)); }
    const prev = this.pos.clone();
    this.pos.copy(p);
    W.phys.placeCharacter(this.ch, p.x, p.y + 0.8, p.z);
    this.vel.copy(p).sub(prev).divideScalar(Math.max(dt, 1e-4)); this.vel.y = 0;
    if (K.t >= K.dur) {
      this.parkour = null; this.ch.vy = 0;
      audio.play(['fs1', 'fs3', 'fs5'], { vol: 0.7 }); audio.syn('thud', { pos: this.pos, vol: 0.3 });
      if (K.kind === 'rollvault') { this.vel.copy(K.dir).multiplyScalar(7); return; }
      this.landT = 0.28; this.landAmt = K.kind === 'vault' ? 0.9 : 0.6;
      if (K.kind === 'vault') this.vel.copy(K.dir).multiplyScalar(this.stats.moveSpeed * (this.sprintCarry ? 1.3 : 0.9));
      else { this.vel.set(0, 0, 0); this.showGun(true); }
    }
  }
  // поза паркура поверх клипа Fall: при перемахе — упор левой рукой в край и корпус набок; при подъёме — обе руки на краю,
  // корпус к стене и через край вперёд
  parkourPose() {
    const K = this.parkour, rig = this.rig; if (!K || this.fp || K.kind === 'rollvault') return;
    const [a, b, c] = K.durs, t = K.t, f = K.dir, right = new THREE.Vector3(-f.z, 0, f.x).negate();
    const yawQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    let tilt = 0, pitch = 0;
    if (K.kind === 'vault') { const u = clamp((t - a * 0.4) / (b + a * 0.6), 0, 1); tilt = 0.75 * Math.sin(Math.PI * u); pitch = 0.2 * Math.sin(Math.PI * u); }
    else { const u = clamp((t - a) / b, 0, 1); pitch = 0.5 * Math.sin(Math.PI * Math.min(1, u * 1.1)); }
    if (K.kind === 'vault') {
      const phase = Math.PI * t / K.dur;
      if (this.athletics === 3) { tilt *= 1.8; pitch -= .38 * Math.sin(phase); }
      if (!this.athletics) { tilt *= .42; pitch += .28 * Math.sin(phase * 3); }
    }
    const q = yawQ.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, 0, -tilt, 'XYZ')));
    const piv = new THREE.Vector3(0, 0.9, 0);
    rig.root.quaternion.copy(q); rig.root.position.copy(piv).sub(piv.clone().applyQuaternion(q));
    rig.root.updateMatrixWorld(true);
    // ноги поверх клипа Fall: ось сгиба — правая ось наклонённого корпуса; бедро вперёд — минус, голень назад — плюс
    const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const bump = (x0, x1) => { const u = clamp((t - x0) / Math.max(1e-3, x1 - x0), 0, 1); return Math.sin(Math.PI * u); };
    const legs = (s, th, sh) => { rig.bend('thigh' + s, ax, -th); rig.bend('shin' + s, ax, sh); };
    if (K.kind === 'vault') {
      // толчок: присела перед прыжком; над препятствием колени к груди; к приземлению ноги вытягиваются
      const crouch = bump(0, a * 0.9) * 0.35, tuck = bump(a * 0.5, a + b + c * 0.5);
      legs('L', crouch + tuck * 1.15, crouch * 2 + tuck * 1.6); legs('R', crouch + tuck * 0.85, crouch * 2 + tuck * 1.3);
    } else {
      // вис: ноги чуть болтаются; подтягивание: правое колено на край, левая следом; наверху — встаёт из приседа
      const hang = bump(0, a + b * 0.3) * 0.25, knee = bump(a + b * 0.15, a + b + c * 0.4), up = bump(a + b * 0.55, a + b + c);
      legs('R', hang + knee * 1.45, hang * 0.6 + knee * 1.7); legs('L', hang * 0.6 + up * 1.0, hang * 0.8 + up * 1.6);
    }
    rig.root.updateMatrixWorld(true);
    const E = K.edge;
    if (K.kind === 'vault') {
      const w = clamp(Math.min((t - a * 0.3) / (a * 0.7), (a + b - t) / 0.12 + 0.2), 0, 1);
      if (w > 0) rig.armIK('L', E.clone().addScaledVector(right, -0.15).addScaledVector(f, 0.1).add(new THREE.Vector3(0, 0.03, 0)), E.clone().add(new THREE.Vector3(0, 1, 0)).addScaledVector(right, -0.6), w);
    } else {
      const w = clamp(Math.min(t / (a * 0.8 + 0.01), (a + b + c * 0.3 - t) / 0.15), 0, 1);
      if (w > 0) for (const [s, k] of [['L', -1], ['R', 1]]) rig.armIK(s, E.clone().addScaledVector(right, 0.22 * k).addScaledVector(f, 0.08).add(new THREE.Vector3(0, 0.02, 0)), E.clone().add(new THREE.Vector3(0, -0.6, 0)).addScaledVector(f, -0.5).addScaledVector(right, 0.5 * k), w);
    }
  }
  // руки от первого лица — длиннее родных в 1,45 раза (кисти чуть крупнее), как у «оружейных» рук в шутерах: у Санко руки
  // короткие, и ствол с ладонями на рукояти иначе не попадает в кадр. От третьего лица — родные
  fpArms() {
    const rig = this.rig, k = this.fp && !this._unarmed && !this.dead ? 1.45 : 1;
    if (k === 1 && !this._armK) return;
    for (const s of ['L', 'R']) { const b = rig.bones['upperarm' + s]; if (b) b.scale.setScalar(k); }
    rig.armK = { L: k, R: k }; this._armK = k !== 1; rig.root.updateMatrixWorld(true);
  }
  // наклоны тела (автор 2026-12-01): вперёд — от скорости и разгона (на спринте сильнее), назад — при резком торможении,
  // вбок — в поворот на бегу и в сторону шага при беге вбок. Всё тело клонится от ступней; в прицеле — втрое меньше.
  // После прыжка с паркура — короткое приседание на приземлении
  bodyLean(dt) {
    const rig = this.rig;
    const f = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)), r = new THREE.Vector3(-f.z, 0, f.x);   // правая сторона героини
    const pv = this._lv || (this._lv = this.vel.clone());
    const acc = this.vel.clone().sub(pv).divideScalar(Math.max(dt, 1e-3)); pv.copy(this.vel);
    const om = angDiff(this._ly ?? this.yaw, this.yaw) / Math.max(dt, 1e-3); this._ly = this.yaw;
    const run = this.stats.moveSpeed || 5, fv = this.vel.dot(f), sv = this.vel.dot(r), spd = Math.hypot(this.vel.x, this.vel.z);
    const off = this.rolling || this.parkour || this.sitting || this.fidget || this.fp || this.dead || !this.ch.grounded;
    const k = off ? 0 : this.aiming ? 0.35 : 1;
    let tp = (0.06 * fv / run + (this.sprinting ? 0.09 : 0) + clamp(acc.dot(f), -25, 25) * 0.004) * k;
    let tr = (0.07 * sv / run - clamp(om, -6, 6) * spd * 0.012 + clamp(acc.dot(r), -25, 25) * 0.003) * k;
    this.leanP = damp(this.leanP || 0, clamp(tp, -0.12, 0.22), 7, dt);
    this.leanR = damp(this.leanR || 0, clamp(tr, -0.2, 0.2), 7, dt);
    // приземление: колени сгибаются, тело проседает и чуть клонится вперёд
    let dip = 0;
    if (this.landT > 0) { this.landT -= dt; dip = Math.sin(Math.PI * clamp(1 - this.landT / 0.28, 0, 1)) * this.landAmt; }
    if (this.rolling || this.parkour || (Math.abs(this.leanP) < 1e-3 && Math.abs(this.leanR) < 1e-3 && !dip)) return;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(this.leanP + dip * 0.35, 0, this.leanR, 'XYZ')));
    rig.root.quaternion.copy(q);
    if (dip) {
      const th = dip * 0.55, ax = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
      rig.root.position.y = -0.84 * (1 - Math.cos(th)) - 0.02 * dip;
      rig.root.updateMatrixWorld(true);
      for (const s of ['L', 'R']) { rig.bend('thigh' + s, ax, -th); rig.bend('shin' + s, ax, 2 * th); }
    }
    rig.root.updateMatrixWorld(true);
  }
  // перекат (автор 2026-12-01: «кажется, что Санко сжимается в клубок, а не перекатывается»): клип Roll крутит кость root вокруг
  // пяток, и сжатое тело переворачивается на месте. Поворот кости root из клипа гасим, от клипа остаётся поза (колени к груди,
  // руки), а весь корпус делает полный оборот вперёд вокруг центра сжатого тела, пока героиня катится по полу
  rollSpin() {
    const rig = this.rig, rb = rig.bones.root;
    const u = this.rolling ? clamp(1 - this.rollT / (this.rollDur || 0.5), 0, 1) : null;
    if (u === null || this.fp || !rb) return;
    if (!this.rootRest) { const src = ASSETS.girl && ASSETS.girl.scene.getObjectByName(rb.name); this.rootRest = src ? { q: src.quaternion.clone(), p: src.position.clone() } : { q: new THREE.Quaternion(), p: new THREE.Vector3() }; }
    rb.quaternion.copy(this.rootRest.q); rb.position.copy(this.rootRest.p);
    // разгон в начале, мягкое торможение в конце; центр поворота опускается вместе с телом и встаёт обратно
    const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2, ang = e * Math.PI * 2;
    if (this.athletics && this.dodgePose && !this.parkour) {
      animateDodge(this,u);
      if(this.athletics===3){
        this.dodgeStowed=true;
        this.showGun(false);
      }
      return;
    }
    const hp = 0.5 - 0.06 * Math.sin(Math.PI * u);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), ang));
    const P = new THREE.Vector3(0, hp, 0);
    rig.root.quaternion.copy(q); rig.root.position.copy(P).sub(P.clone().applyQuaternion(q));
    rig.root.updateMatrixWorld(true);
    if (!this.athletics && !this.parkour) flopPose(this,u);
  }
  // ствол летит вверх и возвращается в руку (клип Toss: бросок 0.32, поимка 0.75)
  tossGun() {
    const g = this.gunObj; if (!g || !this.fidget) return;
    const k = this.fidget.t / this.fidget.dur;
    const hand = this.rig.bones.handR, hp = hand.getWorldPosition(new THREE.Vector3());
    const fw = this.forward();
    if (k < 0.32 || k > 0.75) {
      g.position.copy(hp).addScaledVector(fw, 0.06);
      g.lookAt(hp.clone().addScaledVector(fw, 1).add(new THREE.Vector3(0, 0.3, 0)));
      this._tossFrom = null;
      if (k > 0.75 && !this._caught) { this._caught = true; audio.syn('impact', { pos: hp, mat: 'metal', vol: 0.35 }); }
      if (k < 0.32) this._caught = false;
      return;
    }
    if (!this._tossFrom) this._tossFrom = hp.clone();
    const u = (k - 0.32) / 0.43;
    const p = this._tossFrom.clone().lerp(hp, u); p.y += 4 * 1.5 * u * (1 - u);
    g.position.copy(p);
    g.rotation.set(u * Math.PI * 4, this.yaw, 0);
  }
  // ствол в той руке, на чьём плече камера: на левом плече — в левой, правая поддерживает.
  // Точка хвата плавно переезжает через грудь (shBlend), руки меняются на середине пути
  holdGun(w, dt) {
    const rig = this.rig, g = this.gunObj; if (!g) return;
    const chest = rig.bones.chest.getWorldPosition(new THREE.Vector3());
    const right = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw)); // правая сторона героини
    const hs = clamp(this.shBlend, -1, 1), main = hs >= 0 ? 'R' : 'L', off = main === 'R' ? 'L' : 'R';
    const side = right.clone().multiplyScalar(hs), sideS = right.clone().multiplyScalar(main === 'R' ? 1 : -1);
    const d = GUNS[this.gunId];
    const aimPt = W.aimPoint || chest.clone().addScaledVector(this.aimDir, 20);
    const shoulder = rig.bones['upperarm' + main].getWorldPosition(new THREE.Vector3());
    const oneHand = d.hand && !gunMods(this.gun(),this.stats).akimbo;
    // точка хвата: перед грудью/у плеча, по линии на точку прицела
    const base = d.shoulder ? shoulder.clone().add(new THREE.Vector3(0, 0.08, 0)) : chest.clone().addScaledVector(side, oneHand ? 0.12 : 0.1).add(new THREE.Vector3(0, oneHand ? 0.06 : -0.02, 0));
    const dir = aimPt.clone().sub(base).normalize();
    const reach = (oneHand ? 0.42 : 0.3) - this.recoil * 0.06 + (this.aimBlend * 0.06);
    let pos = base.clone().addScaledVector(dir, reach);
    // опущенное оружие при спринте/кувырке
    const low = chest.clone().addScaledVector(this.forward(), 0.25).addScaledVector(side, 0.15).add(new THREE.Vector3(0, -0.35, 0));
    const lowDir = this.forward().clone().add(new THREE.Vector3(0, -0.6, 0)).normalize();
    if (!this.fp && this.rolling && !this.athletics && !this.parkour) {
      // На спине прижать оружие к груди и отвести ствол от пола.
      const k = clamp((this.pos.y+.87-chest.y)/.55,0,1);
      low.y += .57*k;
      lowDir.y += .96*k;
      lowDir.normalize();
    }
    if (!this.fp && this.rolling && this.athletics>0 && !this.parkour) {
      const tuck=clamp((this.pos.y+1.12-chest.y)/.6,0,1);
      low.lerp(chest.clone().addScaledVector(side,.1).addScaledVector(this.forward(),.13),tuck);
      low.y=Math.max(low.y,this.pos.y+.25);
      lowDir.lerp(this.forward().addScaledVector(sideS,-.7).setY(.16).normalize(),tuck).normalize();
    }
    pos.lerp(low, 1 - w);
    const look = dir.clone().lerp(lowDir, 1 - w).normalize();
    // от первого лица (автор 2026-12-01: «многие стволы в прицеле закрывают обзор, снайперка тоже, Тройка их странно держит»):
    // ствол ставится от камеры, а не от груди. У бедра — справа снизу, в прицеле — ближе к центру, но ниже перекрестия,
    // приклад позади рукояти учтён; смотрит в точку прицела (не ближе 8 м, чтобы не косил внутрь). Труба на плече — сбоку.
    // Снайперка в прицеле — оптика (updateCameraFP): ствол спрятан
    let bobK = 0;
    if (this.fp) {
      const f = this.aimDir.clone(), cu = new THREE.Vector3(0, 1, 0).addScaledVector(f, -f.y).normalize();
      const r = new THREE.Vector3(-Math.cos(this.camYaw), 0, Math.sin(this.camYaw)).multiplyScalar(main === 'R' ? 1 : -1);
      const rear = (this.gunInfo.len || 0.3) * (d.grip ? d.grip[0] : 0.3), A = clamp(this.aimBlend, 0, 1);
      // в прицеле верх корпуса (top — от рукояти вверх) и бок (половина ширины) — чуть ниже и правее перекрестия, у каждого ствола
      // по его габариту: у автомата магазин вбок, у рельсы и карабина высокий корпус. У бедра — ещё ниже и правее
      const top = this.gunInfo.top || 0.12, half = ((this.gunInfo.size && this.gunInfo.size.x) || 0.08) / 2;
      const sA = Math.max(0.075, half + 0.035), uA = -Math.max(0.16, top + 0.02 + (rear + 0.25) * 0.05);
      // Затыльник ПП у груди, под нижним краем кадра. При вскидке поднимаем его к плечу.
      const P = this.gunId==='lmg' ? [[.216,-.367,.315],[.106,-.315,.338]] :
        this.gunId==='smg' ? [[.106,-.188,.204],[.072,-.157,.205]] :
        d.shoulder ? [[0.24, -0.1, 0.18], [0.22, -0.06, 0.16]] : oneHand ? [[sA + 0.08, uA - 0.05, 0.34], [sA, uA, 0.4]] : [[sA + 0.08, uA - 0.05, 0.27], [sA, uA, 0.25]];
      const s = P[0][0] + (P[1][0] - P[0][0]) * A, u = P[0][1] + (P[1][1] - P[0][1]) * A, fw = P[0][2] + (P[1][2] - P[0][2]) * A;
      // ствол жёстко на камере. Раньше дистанция решалась от анимированного плеча («на длине руки»), и при шаге
      // или повороте корпуса плечо гуляло — ствол ездил вдоль прицела и выпадал из ладони («за большой палец»).
      // Теперь позиция фиксирована, а кисть дотягивается до рукояти растяжением руки (armK, ниже)
      const base = this.camPos.clone().addScaledVector(r, s).addScaledVector(cu, u);
      const fpPos = base.addScaledVector(f, fw - this.recoil * 0.05);
      // покачивание ствола в такт шагу — только от первого лица, в прицеле тише (автор 2026-12-12).
      // Амплитуда примерно вдвое слабее камеры: кисти приклеены к стволу, и на полной камере ладони заметно трясло
      bobK = this.bobW * (1 - this.aimBlend * 0.8) * (0.45 + 0.55 * w);
      if (bobK > 0.002) {
        fpPos.y += Math.sin(this.bobT * 2 + 0.5) * 0.0040 * bobK;
        fpPos.addScaledVector(r, Math.cos(this.bobT) * 0.0030 * bobK);
        fpPos.addScaledVector(f, Math.sin(this.bobT * 2) * 0.0015 * bobK);
      }
      const far = W.aimPoint ? Math.max(8, W.aimPoint.distanceTo(this.camPos)) : 30;
      const fpLook = this.camPos.clone().addScaledVector(f, far).sub(fpPos).normalize();
      // опущенный (кувырок) — ниже и к себе
      const fpLow = this.camPos.clone().addScaledVector(r, 0.2).addScaledVector(cu, -0.42).addScaledVector(f, 0.22 + rear * 0.5);
      pos.copy(fpPos).lerp(fpLow, 1 - w); look.copy(fpLook).lerp(f.clone().addScaledVector(cu, -0.8).normalize(), 1 - w).normalize();
    }
    // перезарядка: руками по сценарию ствола (reloadanim.js); с двумя стволами — просто вниз-внутрь
    const gg = this.gun();
    const RL = gg && gg.reloading && this.reloader.active() && !this.akimboObj ? this.reloader : null;
    const ru = RL ? clamp(1 - gg.reloadT / RL.st.tot, 0, 1) : 0, rp = RL ? RL.gunPose(ru) : null;
    // перезарядка акимбо: стволы уходят вниз не рывком, а за ~0,15 с (автор 2026-12-12)
    this.akReloadW = damp(this.akReloadW, this.akimboObj && gg && gg.reloading ? 1 : 0, 12, dt);
    if (rp && this.fp && (rp.rotation || RL.st.motion)) {
      const across = new THREE.Vector3(-Math.cos(this.camYaw),0,Math.sin(this.camYaw));
      const vertical = across.clone().cross(this.aimDir).normalize();
      pos.addScaledVector(vertical,-rp.down).addScaledVector(across,(off==='L'?-1:1)*rp.inward);
    } else if (rp) pos.add(new THREE.Vector3(0, -rp.down, 0)).addScaledVector(sideS, -rp.inward);
    else if (this.akReloadW > 0.002) { pos.add(new THREE.Vector3(0, -0.12 * this.akReloadW, 0)); look.addScaledVector(new THREE.Vector3(0, -0.5, 0), this.akReloadW).normalize(); }
    if (rp?.pull) pos.addScaledVector(look, -rp.pull);
    // В паре кисти дают два смещённых по времени акцента поверх общего плавного опускания.
    const pairU = this.fp && this.akimboObj && gg?.reloading && gg.reloadDuration ? clamp(1 - gg.reloadT / gg.reloadDuration, 0, 1) : 0;
    this.pairBeat = 0;
    let beat = 0;
    if (pairU) {
      const accent = t => Math.sin(Math.PI * clamp(t, 0, 1)) ** 2 * this.akReloadW;
      beat = accent((pairU - 0.1) / 0.48);
      this.pairBeat = accent((pairU - 0.39) / 0.48);
    }
    g.position.copy(pos); g.lookAt(pos.clone().add(look));
    if(this.fp && gg?.id==='smg') {
      g.rotateY((main==='R'?1:-1)*(.055-.035*this.aimBlend)).rotateX(-.04);
    }
    if (beat) g.rotateZ((off === 'L' ? 1 : -1) * 0.32 * beat).rotateX(-0.15 * beat);
    if (rp?.rotation) {
      const q=rp.rotation;
      if (off!=='L') { q.y=-q.y; q.z=-q.z; }
      g.quaternion.multiply(q);
    } else if (rp) { if (rp.yaw) g.rotateY(rp.yaw*(off==='L'?1:-1)); g.rotateZ(rp.roll * (off === 'L' ? 1 : -1)); g.rotateX(-rp.up + rp.pitch); }
    g.rotateX(-(this.akimboObj ? this.kickA || 0 : this.recoil) * 0.18);
    if (this.fp && !this.akimboObj) this.viewMotion.apply(this,w,bobK,off==='L'?1:-1);
    else if (bobK > 0.002) g.rotateZ(Math.cos(this.bobT) * 0.007 * bobK);
    if(this.drawAction && this.akimboObj)this._pairBase=pos.clone();
    if (this.drawAction) drawPose(this,g,off==='L'?1:-1);
    if(d.pump)poseM3(g,gg,this.drawAction,RL?.st,off==='L'?1:-1,this.fp,this.aimBlend);
    // барабан: камора за выстрел, на перезарядке «барабаном» откидывается из паза и защёлкивается обратно
    cylinderPose(g, RL && RL.st.style === 'cyl' ? ru : -1, dt);
    if (this.akimboObj) cylinderPose(this.akimboObj, -1, dt);
    g.updateMatrixWorld(true);
    // в первом лице камера выставляется уже после рук (по кости головы, updateCameraFP) — запоминаем базис,
    // по которому поставлен ствол, чтобы потом перенести его на фактическую камеру (glueGunToCamera)
    if (this.fp) this._gunCam = {
      pos: this.camPos.clone(),
      // базис камеры: она смотрит вдоль -Z, а «вперёд» по yaw — +Z, отсюда yaw + π
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(this.camPitch, this.camYaw + Math.PI, 0, 'YXZ')),
      look: look.clone(), w,
    };
    this.handsOnGun(g, look, w);
  }
  // кисти на стволе: запястье ведущей — на рукоять, поддерживающей — на цевьё. В первом лице руки
  // дотягиваются до ствола растяжением (armK), потому что плечо анимировано и гуляет
  handsOnGun(g, look, w) {
    const rig = this.rig, pos = g.position;
    const right = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw)); // правая сторона героини
    const hs = clamp(this.shBlend, -1, 1), main = hs >= 0 ? 'R' : 'L', off = main === 'R' ? 'L' : 'R';
    const sideS = right.clone().multiplyScalar(main === 'R' ? 1 : -1);
    const gg = this.gun();
    const RL = gg && gg.reloading && this.reloader.active() && !this.akimboObj ? this.reloader : null;
    const ru = RL ? clamp(1 - gg.reloadT / RL.st.tot, 0, 1) : 0;
    // точка «рукоять» — центр рукояти; кость кисти — это запястье, оно лежит позади и чуть выше,
    // иначе ладонь оказывается под стволом и героиня держит пушку за кончик рукояти
    const GT = W.gripTune || GRIP_OFS;
    const grip = g.localToWorld(this.gunInfo.grip.clone().add(GT.r)), sup = g.localToWorld(this.gunInfo.sup.clone().add(GT.l));
    if(this.fp && gg?.id==='smg') {
      grip.copy(g.localToWorld(new THREE.Vector3(main==='R'?-.037:.037,-.015,-.069)));
      sup.copy(g.localToWorld(new THREE.Vector3(main==='R'?.025:-.025,-.008,.159)));
    }
    if(this.fp && gg?.id==='railgun') {
      grip.copy(g.localToWorld(new THREE.Vector3(main==='R'?-.014:.014,.012,-.056)));
    }
    if(gg?.id==='shotgun')sup.addScaledVector(new THREE.Vector3(0,0,-1).applyQuaternion(g.quaternion),g.userData.pumpTravel||0);
    const tactical=this.fp && !this.akimboObj && (gg?.id==='pistol'||gg?.id==='epistol');
    if(tactical){
      const sign=main==='R'?1:-1;
      grip.copy(g.localToWorld(new THREE.Vector3(-sign*.021,.008,-.072)));
      sup.copy(g.localToWorld(new THREE.Vector3(sign*.049,-.009,-.047)));
    }
    if(this.drawAction && !this.akimboObj) {
      if(gg?.id==='smg') drawHand(this,g,main==='R'?grip:sup,-1);
      else drawHand(this,g,sup,off==='L'?1:-1);
    }
    const pipeReload=RL && gg.id==='smg';
    if(pipeReload) RL.pipeHands(ru,g,main==='L'?grip:sup,main==='R'?grip:sup);
    // от первого лица ствол жёстко на камере: тянем руки до рукояти/цевья растяжением, чтобы кисть не отставала
    // от ствола при шаге и повороте корпуса (плечо анимировано и гуляет)
    if (this.fp && !this.akimboObj) {
      rig.armK = rig.armK || { L: 1, R: 1 };
      for (const [s, tgt] of [[main, grip], [off, sup]]) {
        const b = rig.bones['upperarm' + s]; if (!b) continue;
        const sh = b.getWorldPosition(new THREE.Vector3()), al = rig.armLen[s];
        if (!al) continue;
        // растяжение ставим и в armK (его читает IK), и в масштаб кости: иначе IK считает руку длиннее,
        // чем она есть, кисть уходит за предплечьем — у дробовика отрывалась ладонь (автор 2026-12-12)
        rig.armK[s] = clamp(Math.max(1.45, sh.distanceTo(tgt) / (al[0] + al[1]) * 1.08), 1, 2.6);
        b.scale.setScalar(rig.armK[s]);
      }
      rig.root.updateMatrixWorld(true);
    }
    // от первого лица левая рука берёт ствол там, куда дотягивается: от цевья назад к рукояти (у длинных — у магазина,
    // у пистолета — обхватывает рукоять)
    if (this.fp && !this.akimboObj) {
      const SL = rig.bones['upperarm' + off].getWorldPosition(new THREE.Vector3()), AL = rig.armLen[off], L2 = (AL ? AL[0] + AL[1] : 0.5) * ((rig.armK && rig.armK[off]) || 1) * 0.95;
      if (sup.distanceTo(SL) > L2) { const s0 = sup.clone(); let t = 1; for (; t > 0; t -= 0.05) { sup.copy(grip).lerp(s0, t); if (sup.distanceTo(SL) <= L2) break; } if (t <= 0) sup.copy(grip); }
    }
    const poleMain = grip.clone().addScaledVector(sideS, 0.5).add(new THREE.Vector3(0, -0.6, -0.1));
    rig.armIK(main, grip, poleMain, 1);
    // в первом лице направление кисти задаём целиком (без подмешивания анимации), иначе ладонь «гуляет» по стволу
    const handDir=look.clone().add(new THREE.Vector3(0,-.4,0));
    if(tactical)handDir.set(main==='R'?.22:-.22,-.14,1).applyQuaternion(g.quaternion);
    if(pipeReload){
      const dir=new THREE.Vector3((main==='R'?1:-1)*.36,.21,1).applyQuaternion(g.quaternion);
      handDir.lerp(dir,RL.st.handWeight);
    }
    rig.handAlong(main,handDir,this.fp ? 1 : .7);
    // ладонь ведущей руки — к рукояти с внешней стороны (тыльная сторона наружу, большой палец сверху),
    // поддерживающей — снизу и к стволу. Ось +X ствола смотрит влево от героини
    const gq = g.getWorldQuaternion(new THREE.Quaternion());
    const inward = new THREE.Vector3(main === 'R' ? 1 : -1, 0, 0).applyQuaternion(gq), gup = new THREE.Vector3(0, 1, 0).applyQuaternion(gq);
    const palmMain=pipeReload?inward.clone().addScaledVector(gup,RL.st.handRoll).normalize():inward;
    rig.handRoll(main,palmMain,1);
    // первое лицо: ладонь намертво на стволе — запястье точно в точку хвата, рука пускай гуляет
    if (this.fp) rig.snapHand(main, grip);
    if ((this.cookW > 0.02 || this.throwT > 0) && !RL) {
      this.cookHand(off, sup, sideS, main);
    } else if (this.akimboObj) {
      const p2 = pos.clone().addScaledVector(sideS, -0.32); this.akimboObj.position.copy(p2); this.akimboObj.lookAt(p2.clone().add(look)); this.akimboObj.rotateX(-(this.kickB || 0) * 0.18);
      if (this.fp && this.pairBeat) this.akimboObj.rotateZ((off === 'L' ? -1 : 1) * 0.32 * this.pairBeat).rotateX(-0.15 * this.pairBeat);
      if(this.drawAction){
        this.akimboObj.position.copy(this._pairBase).addScaledVector(sideS,-.32);
        this.akimboObj.lookAt(this.akimboObj.position.clone().add(look));
        drawPose(this,this.akimboObj,off==='L'?-1:1,true);
      }
      this.akimboObj.updateMatrixWorld(true);
      const grip2 = this.akimboObj.localToWorld(this.gunInfo.grip.clone().add(GT.r));
      if (this.fp) { const sh = rig.bones['upperarm' + off].getWorldPosition(new THREE.Vector3()), al = rig.armLen[off]; if (al) rig.armK[off] = clamp(Math.max(1.45, sh.distanceTo(grip2) / (al[0] + al[1]) * 1.08), 1, 2.6); }
      rig.armIK(off, grip2, p2.clone().addScaledVector(sideS, -0.6).add(new THREE.Vector3(0, -0.6, 0)), 1);
      rig.handAlong(off, look.clone().add(new THREE.Vector3(0, -0.4, 0)), this.fp ? 1 : 0.7); rig.handRoll(off, inward.clone().negate(), 1);
      if (this.fp) rig.snapHand(off, grip2);
    } else {
      const poleOff = sup.clone().addScaledVector(sideS, -0.6).add(new THREE.Vector3(0, -0.7, 0));
      if (RL && !pipeReload) {
        const lookNow = new THREE.Vector3(0, 0, 1).applyQuaternion(gq);
        const tgt = RL.offHand(ru, g, this.gunInfo, off, lookNow, sup);
        if (this.fp && rig.armLen[off]) {
          const shoulder = rig.bones['upperarm' + off];
          const origin = shoulder.getWorldPosition(new THREE.Vector3());
          const [upper, lower] = rig.armLen[off];
          const length = upper + lower;
          // The M249 hand leaves the long foregrip to work close to the receiver.
          const minimum=gg.id==='lmg' ? 1.45 : rig.armK[off];
          const scale = clamp(Math.max(minimum, origin.distanceTo(tgt) / length * 1.08), 1, 2.6);
          shoulder.scale.setScalar(scale);
          rig.armK[off] = scale;
          shoulder.updateMatrixWorld(true);
          tgt.sub(origin).clampLength(0, length * scale * 0.99).add(origin);
        }
        rig.armIK(off, tgt, tgt.clone().addScaledVector(sideS, -0.6).add(new THREE.Vector3(0, -0.7, 0)), 1);
        if (this.fp) {
          const palm = gup.clone().addScaledVector(inward,tactical?-2.4:-1).normalize();
          const axis = lookNow.clone().addScaledVector(inward, -0.6);
          axis.addScaledVector(palm, -axis.dot(palm)).normalize();
          if (RL.st.wrist) {
            const turn=gq.clone().multiply(RL.st.wrist).multiply(gq.clone().invert());
            axis.applyQuaternion(turn);
            palm.applyQuaternion(turn);
          } else axis.applyAxisAngle(palm, RL.twist * (off === 'L' ? 1 : -1));
          rig.handAlong(off, axis, 1);
          rig.handRoll(off, palm, 1);
          rig.snapHand(off, tgt);
        } else rig.handRoll(off, gup.clone().sub(inward).normalize(), 0.5);
        RL.attach(off, g, lookNow);
      } else {
        const rlW = gg && gg.reloading && !pipeReload ? 0.3 : 1;
        rig.armIK(off, sup, poleOff, rlW);
        if (this.fp && rlW === 1) {
          // поддерживающая: пальцы — вдоль ствола и внутрь, строго поперёк ладони, чтобы ладонь была намертво
          // на стволе и не тянулась за анимированной кистью
          const palmOff = gup.clone().addScaledVector(inward, tactical?-2.4:-1).normalize();
          const axOff = new THREE.Vector3(0, 0, 1).applyQuaternion(gq).addScaledVector(inward, -0.6);
          rig.handAlong(off, axOff.addScaledVector(palmOff, -axOff.dot(palmOff)).normalize(), 1);
        }
        rig.handRoll(off, gup.clone().addScaledVector(inward, tactical?-2.4:-1).normalize(), this.fp ? rlW : (gg && gg.reloading ? 0.3 : 0.9));
        if (this.fp && rlW === 1) rig.snapHand(off, sup);
      }
    }
  }
  // взведение гранаты (автор 2026-12-12): поддерживающая рука уходит с цевья к гранате, ведущая остаётся на стволе.
  // От первого лица граната поднимается слева в кадре, от третьего — к груди. Позиция гранаты — цель руки, а не
  // кость кисти: так она не отстаёт при двойном вызове handsOnGun (holdGun + glueGunToCamera) и в третьем лице.
  cookHand(off, sup, sideS, main) {
    const rig = this.rig, k = clamp(this.cookW, 0, 1);
    // вынимание слева: цель руки идёт от нижнего края кадра к месту у груди (автор 2026-12-13);
    // замах при броске: рука машет вперёд-влево и возвращается к стволу
    const ds = clamp(this.grenDrawT / DRAW_T, 0, 1), drawE = ds * ds * (3 - 2 * ds);
    let throwE = 0;
    if (this.throwT > 0) {
      const p = 1 - this.throwT / THROW_T;
      throwE = p < 0.32 ? p / 0.32 : Math.max(0, 1 - (p - 0.32) / 0.68);
    }
    const kk = Math.max(k, throwE);
    let tgt, offR, up;
    if (this.fp) {
      const f = this.aimDir.clone();
      const cu = new THREE.Vector3(0, 1, 0).addScaledVector(f, -f.y).normalize();
      offR = new THREE.Vector3(-Math.cos(this.camYaw), 0, Math.sin(this.camYaw)).multiplyScalar(main === 'R' ? -1 : 1);
      const hold = this.camPos.clone().addScaledVector(offR, 0.17).addScaledVector(cu, -0.15).addScaledVector(f, 0.31);
      const from = this.camPos.clone().addScaledVector(offR, 0.34).addScaledVector(cu, -0.42).addScaledVector(f, 0.16);
      const goal = from.lerp(hold, drawE);
      if (throwE > 0) goal.lerp(this.camPos.clone().addScaledVector(offR, 0.22).addScaledVector(f, 0.6).addScaledVector(cu, 0.02), throwE);
      tgt = sup.clone().lerp(goal, kk);
      up = cu;
    } else {
      offR = sideS.clone().multiplyScalar(-1);
      const chest = rig.bones.chest.getWorldPosition(new THREE.Vector3());
      const hold = chest.clone().addScaledVector(offR, 0.26).addScaledVector(this.forward(), 0.16).add(new THREE.Vector3(0, 0.02, 0));
      const from = chest.clone().addScaledVector(offR, 0.42).addScaledVector(this.forward(), 0.05).add(new THREE.Vector3(0, -0.4, 0));
      const goal = from.lerp(hold, drawE);
      if (throwE > 0) goal.lerp(chest.clone().addScaledVector(offR, 0.18).addScaledVector(this.forward(), 0.55).add(new THREE.Vector3(0, 0.08, 0)), throwE);
      tgt = sup.clone().lerp(goal, kk);
      up = new THREE.Vector3(0, 1, 0);
    }
    // запястье чуть позади центра гранаты — ладонь ложится на корпус, а не держит за кончик
    const wrist = tgt.clone().addScaledVector(offR, 0.05 * kk);
    const fingers = tgt.clone().sub(wrist).normalize();
    // рука дотягивается растяжением только от первого лица: от третьего — родная длина, кисть просто тянется к точке
    const al = rig.armLen[off];
    if (this.fp && al) { const sh = rig.bones['upperarm' + off].getWorldPosition(new THREE.Vector3()); rig.armK[off] = clamp(Math.max(1, sh.distanceTo(wrist) / (al[0] + al[1]) * 1.06), 1, 2.2); }
    rig.armIK(off, wrist, wrist.clone().addScaledVector(offR, 0.45).addScaledVector(up, -0.7), 1);
    rig.handAlong(off, fingers, kk);
    rig.handRoll(off, up.clone(), kk);
    if (this.fp) rig.snapHand(off, wrist);
    const o = this.cookObj;
    if (o) {
      // граната лежит в ладони: центр — на кости кисти, чуть вперёд по пальцам (кость уже поставлена IK/снапом)
      const hw = rig.bones['hand' + off].getWorldPosition(new THREE.Vector3());
      o.position.copy(hw).addScaledVector(fingers, 0.03 * kk);
      // крышка с красными щелями — к лицу/камере, верх чуть наклонён к игроку
      o.quaternion.setFromEuler(new THREE.Euler(-0.4, this.camYaw, 0.2, 'YXZ'));
    }
    // второй ствол при акимбо: пока рука занята гранатой, опускаем его к бедру
    if (this.akimboObj) {
      const p2 = this.gunObj.position.clone().addScaledVector(sideS, -0.34).add(new THREE.Vector3(0, -0.24, 0));
      this.akimboObj.position.copy(p2); this.akimboObj.lookAt(p2.clone().add(this.aimDir.clone().add(new THREE.Vector3(0, -0.6, 0)))); this.akimboObj.updateMatrixWorld(true);
    }
  }
  // ствол «жёстко на камере»: камера выставляется после рук (по кости головы в updateCameraFP), поэтому переносим
  // ствол и кисти с того базиса, по которому их поставил holdGun, на фактическую камеру. Иначе при шаге, стрейфе
  // и повороте ствол с рукой отстают на кадр (при 4 м/с это 6–8 см на экране) и уезжают вбок от прицела
  glueGunToCamera(cam) {
    const info = this._gunCam; this._gunCam = null;
    const g = this.gunObj;
    if (!this.fp || !info || !g || !g.visible) return;
    const dq = cam.quaternion.clone().multiply(info.q.invert());
    if (this.drawAction && this.akimboObj) this._pairBase.sub(info.pos).applyQuaternion(dq).add(cam.position);
    g.position.sub(info.pos).applyQuaternion(dq).add(cam.position);
    g.quaternion.premultiply(dq);
    g.updateMatrixWorld(true);
    this.handsOnGun(g, info.look.applyQuaternion(dq), info.w);
  }
  // ---------------------------------------------------------------- камера
  updateCamera(cam, dt) {
    if (this.fp) { this.updateCameraFP(cam, dt); bladePose(this,cam); return; }
    if (this._scoped) { this._scoped = false; scopeOverlay(false); this.showGun(true); }
    const sh = this.aimBlend;
    const pivot = this.pos.clone().add(new THREE.Vector3(0, 1.5 - sh * 0.05, 0));
    const fwd = new THREE.Vector3(Math.sin(this.camYaw) * Math.cos(this.camPitch), Math.sin(this.camPitch), Math.cos(this.camYaw) * Math.cos(this.camPitch));
    const right = new THREE.Vector3(-Math.cos(this.camYaw), 0, Math.sin(this.camYaw));
    // плечо (правое/левое) плюс выглядывание при наклоне; при наклоне камера чуть ниже
    // ближе и сбоку, через плечо (автор 2026-12-01: «как в Max Payne, только с видом сбоку»): было 2,7 м за спиной и 0,55 м вбок
    const pace = this.sprinting || (this.spdT>0 && this.turboMax)
      ? clamp((this.speedNow / this.stats.moveSpeed - 1) / 1.175,0,this.turboMax?1.6:1) : 0;
    this.pullback=damp(this.pullback||0,pace,5,dt);
    const dist = 1.8 - sh * .7 + .28*this.pullback*(1-sh), up = 0.1 - Math.abs(this.lean) * 0.08;
    const off = (0.7 - sh * 0.1) * this.shBlend + this.lean * 0.22;
    const sdir = right.clone().multiplyScalar(off < 0 ? -1 : 1), side = Math.abs(off);
    const shoulder = pivot.clone().addScaledVector(sdir, side).add(new THREE.Vector3(0, up, 0));
    // плечо не должно уходить в стену
    const sideHit = W.phys.ray(pivot, sdir, side + 0.2, GROUPS.rayCam);
    if (sideHit) shoulder.copy(pivot).addScaledVector(sdir, Math.max(0, sideHit.toi - 0.2)).add(new THREE.Vector3(0, up, 0));
    let want = shoulder.clone().addScaledVector(fwd, -dist);
    const back = want.clone().sub(shoulder); const L = back.length(); back.normalize();
    const hit = W.phys.ray(shoulder, back, L + 0.2, GROUPS.rayCam);
    if (hit) want = shoulder.clone().addScaledVector(back, Math.max(0.15, hit.toi - 0.25));
    // потолок
    if (W.room && W.room.indoor) want.y = Math.min(want.y, W.room.H - 0.2);
    if (W.room && W.room.locked) { want.x = clamp(want.x, -W.room.hw + 0.25, W.room.hw - 0.25); want.z = clamp(want.z, -W.room.hd + 0.25, W.room.hd - 0.25); }
    // At coffee speeds long camera lag would add another metre of pullback.
    const follow=25+Math.max(0,this.speedNow-8)*2;
    this.camPos.lerp(want, hit ? 1 : 1 - Math.exp(-dt * follow));
    cam.position.copy(this.camPos);
    const shake = W.shake; W.shake = damp(W.shake, 0, 6, dt);
    cam.position.x += (Math.random() - 0.5) * shake * 0.15; cam.position.y += (Math.random() - 0.5) * shake * 0.15;
    const lookAt = cam.position.clone().add(fwd.clone().add(new THREE.Vector3(0, this.camKick, 0)).addScaledVector(new THREE.Vector3(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw)), this.camKickX));
    cam.lookAt(lookAt);
    cam.rotateZ(-this.lean * 0.07);   // при наклоне горизонт чуть заваливается
    cam.fov = damp(cam.fov, (this.sprinting ? 78 : 70) - sh * (GUNS[this.gunId]?.ads ? 40 : 18), 10, dt); cam.updateProjectionMatrix();
    // точка прицела: луч из центра экрана
    const camDir = new THREE.Vector3(); cam.getWorldDirection(camDir);
    let aimPt = cam.position.clone().addScaledVector(camDir, 60);
    const h = W.phys.rayFine(cam.position.clone().addScaledVector(camDir, dist * 0.9), camDir, 60, GROUPS.rayWorld);
    if (h) aimPt = h.point;
    for (const e of W.enemies) { if (e.dead) continue; const hb = e.hitbox(); if (!hb) continue; const c = hb.caps[0][1]; const v = c.clone().sub(cam.position); const along = v.dot(camDir); if (along < 1 || (h && along > h.toi + dist)) continue; const perp = v.sub(camDir.clone().multiplyScalar(along)).length(); if (perp < hb.caps[0][2]) { aimPt = cam.position.clone().addScaledVector(camDir, along); break; } }
    W.aimPoint = aimPt;
    this.aimDir.copy(camDir);
    bladePose(this,cam);
    audio.setListener(cam.position, camDir);
  }
  // экспериментальный вид от первого лица: камера в голове (сглаженно), тело и руки со стволом видно внизу
  updateCameraFP(cam, dt) {
    this._fpCam = true;
    const sh = this.aimBlend, rig = this.rig;
    const fwd = new THREE.Vector3(Math.sin(this.camYaw) * Math.cos(this.camPitch), Math.sin(this.camPitch), Math.cos(this.camYaw) * Math.cos(this.camPitch));
    const flat = new THREE.Vector3(Math.sin(this.camYaw), 0, Math.cos(this.camYaw));
    const head = this.eyeBase ? this.eyeBase.clone() : this.pos.clone().setY(this.pos.y + 1.5);
    // глаза — впереди кости головы; по горизонтали камера идёт за ними без отставания (иначе при шаге
    // она отстаёт назад и видно шею), сглаживается только качание вверх-вниз
    const want = head.addScaledVector(flat, 0.17).add(new THREE.Vector3(0, 0.05, 0));
    // наклон: глаза выглядывают ещё дальше вбок (из-за угла), но не заходят в стену
    if (Math.abs(this.lean) > 0.01) want.addScaledVector(new THREE.Vector3(-Math.cos(this.camYaw), 0, Math.sin(this.camYaw)), this.lean * 0.24);
    { const o = this.pos.clone().add(new THREE.Vector3(0, want.y - this.pos.y, 0)), d = want.clone().sub(o), L = d.length();
      if (L > 0.01) { const hit = W.phys.ray(o, d.clone().normalize(), L + 0.12, GROUPS.rayCam); if (hit) want.copy(o).addScaledVector(d.normalize(), Math.max(0, hit.toi - 0.12)); } }
    if (this.camPos.distanceTo(want) > 1.5) this.camPos.copy(want);
    else { this.camPos.x = want.x; this.camPos.z = want.z; this.camPos.y += (want.y - this.camPos.y) * (1 - Math.exp(-dt * 16)); }
    if (W.room && W.room.indoor) this.camPos.y = Math.min(this.camPos.y, W.room.H - 0.15);
    cam.position.copy(this.camPos);
    // покачивание от шага: лёгкое на ходьбе, заметнее на бегу; в прицеле тише (автор 2026-12-12)
    const bobC = this.bobW * (1 - this.aimBlend * 0.8);
    if (bobC > 0.002) {
      const cr = new THREE.Vector3(-Math.cos(this.camYaw), 0, Math.sin(this.camYaw));
      cam.position.y += Math.sin(this.bobT * 2) * 0.010 * bobC;
      cam.position.addScaledVector(cr, Math.cos(this.bobT) * 0.0050 * bobC);
      cam.position.addScaledVector(fwd, Math.cos(this.bobT * 2) * 0.0020 * bobC);
    }
    const shake = W.shake; W.shake = damp(W.shake, 0, 6, dt);
    cam.position.x += (Math.random() - 0.5) * shake * 0.1; cam.position.y += (Math.random() - 0.5) * shake * 0.1;
    cam.lookAt(cam.position.clone().add(fwd.clone().add(new THREE.Vector3(0, this.camKick, 0)).addScaledVector(new THREE.Vector3(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw)), this.camKickX)));
    cam.rotateZ(-this.lean * 0.1);
    if (bobC > 0.002) {
      // Шаг читается не сдвигом камеры (он виден лишь по параллаксу ближних предметов), а кивком и креном:
      // без поворота покачивание на дистанции давало единицы пикселей и было незаметно (автор 2026-12-12)
      cam.rotateX(Math.sin(this.bobT * 2) * 0.011 * bobC);
      cam.rotateZ(Math.cos(this.bobT) * 0.010 * bobC);
    }
    // оптика: у снайперки в прицеле — сетка и тёмные края, ствол и обычный прицел спрятаны; у остальных стволов зум скромнее,
    // чтобы ствол внизу справа оставался в кадре
    const gg = this.gun(), scope = !!(GUNS[this.gunId]?.ads && sh > 0.8 && !(gg && gg.reloading) && !this.rolling && !this.parkour);
    if (scope !== !!this._scoped) { this._scoped = scope; scopeOverlay(scope); this.showGun(!scope && !(this.parkour && this.parkour.kind === 'climb')); }
    const phase = this.rolling ? 1-this.rollT/this.rollDur : this.parkour ? this.parkour.t/this.parkour.dur : 0;
    const sway = this.athletics===3 ? .23 : !this.athletics ? .085 : 0;
    if (this.rolling && !this.athletics && !this.parkour) flopCamera(cam,phase);
    else if(this.rolling && this.athletics && this.dodgePose){
      const d=this.dodgePose, wave=sway*Math.sin(phase*Math.PI*2);
      cam.rotateZ(wave*d.side*(d.lateral?1:.32));
      if(!d.lateral)cam.rotateX(wave*(d.back?1:-1)*.52);
    } else cam.rotateZ(.14*this.wallLean + sway*Math.sin(phase*Math.PI*2));
    cam.fov = damp(cam.fov, (this.hack ? 56 : this.sprinting ? 84 : 78) - sh * (GUNS[this.gunId]?.ads ? 58 : 18), 10, dt); cam.updateProjectionMatrix();
    const camDir = new THREE.Vector3(); cam.getWorldDirection(camDir);
    let aimPt = cam.position.clone().addScaledVector(camDir, 60);
    const h = W.phys.rayFine(cam.position.clone().addScaledVector(camDir, 0.35), camDir, 60, GROUPS.rayWorld);
    if (h) aimPt = h.point;
    for (const e of W.enemies) { if (e.dead) continue; const hb = e.hitbox(); if (!hb) continue; const c = hb.caps[0][1]; const v = c.clone().sub(cam.position); const along = v.dot(camDir); if (along < 1 || (h && along > h.toi + 0.35)) continue; const perp = v.sub(camDir.clone().multiplyScalar(along)).length(); if (perp < hb.caps[0][2]) { aimPt = cam.position.clone().addScaledVector(camDir, along); break; } }
    W.aimPoint = aimPt;
    this.aimDir.copy(camDir);
    // ствол и кисти — на готовую камеру (иначе отстают на кадр от её сдвига при шаге/стрейфе)
    if (this.hack) holdPhone(this, cam);
    else this.glueGunToCamera(cam);
    audio.setListener(cam.position, camDir);
  }
  // ---------------------------------------------------------------- расходники
  // ---------------------------------------------------------------- граната (автор 2026-12-02)
  // Зажать G — чека выдернута: видна дуга полёта и место взрыва, под прицелом тикает запал. Пока держишь, запал горит:
  // можно подержать, чтобы граната рванула сразу у цели. Отпустила — бросок вперёд и вниз, низкой дугой (раньше уходила
  // высоко вверх). Передержала — рвётся в руке
  grenadeVel() {
    const from = this.chestPos().add(new THREE.Vector3(0, 0.25, 0)).addScaledVector(this.forward(), 0.3);
    const v = this.aimDir.clone().multiplyScalar(GREN.spd).add(new THREE.Vector3(0, GREN.up, 0));
    return { from, v };
  }
  bombTick(dt, hub) {
    const S = this.stats;
    // граната в руке на взводе (автор 2026-12-12): поднимается плавно, гаснет, когда запал брошен или погас
    this.throwT = Math.max(0, this.throwT - dt);
    const want = (this.cook && !hub && !this.dead) || this.throwT > 0;
    this.cookW = damp(this.cookW, want ? 1 : 0, 15, dt);
    if (!this.cook && this.throwT <= 0 && this.cookW < 0.02) this.cookDrop();
    if (hub || this.dead) { this.throwT = 0; if (this.cook) { this.cook = null; this.cookDrop(); } grenadeUi(null); return; }
    const quick = this.quickGrenade;
    this.quickGrenade = null;
    if (!this.cook && (quick || input.pressed('bomb'))) {
      if (quick?.take) quick.take();
      else if(W.run.gear?.gadget?.id==='grenade') {
        if(W.run.gear.gadget.n>1) W.run.gear.gadget.n--; else W.run.gear.gadget=null;
      } else {
        const grenade=it=>it.id==='grenade' && !it.hid;
        const G=Object.values(W.run.inv||{}).find(g=>g.items.some(grenade));
        if(!G) { audio.play('empty',{vol:.5}); return; }
        consumeOne(G,G.items.find(grenade));
      }
      emit('hud');
      this.cook = { t: 0, key:quick?.key }; this.cookBlink = 0; this.grenDrawT = 0; audio.syn('metal', { vol: 0.3, pitch: 2.2 }); audio.play('rifleout', { vol: 0.35, rate: 1.8 });
      this.cookDrop(); this.cookObj = grenadeMesh(); grenLed(this.cookObj, COOK_LED, 0.42); W.scene.add(this.cookObj);
    }
    if (!this.cook) { grenadeUi(null); return; }
    this.cook.t += dt; this.grenDrawT += dt;
    const left = GREN.fuse - this.cook.t;
    // лампочка на красных вставках: чем меньше запала, тем чаще (как у брошенной гранаты в combat.js)
    const L = this.cookObj && this.cookObj.userData.led;
    if (L) { const hz = left < 0.7 ? 10 : left < 1.4 ? 6 : 3.5; this.cookBlink += dt * hz; const on = W.noFlash || this.cookBlink % 1 < 0.45; L.core.visible = on; L.halo.visible = on && !W.noFlash; }
    if (left <= 0) {
      // передержала — в руке
      this.cook = null; this.cookDrop(); grenadeUi(null); emit('hud');
      explode(this.chestPos().addScaledVector(this.forward(), 0.3), PROJ.grenade.area * 1.2, 60 * S.bombDmgMul, 'player', { source: this, selfMul: 1 });
      return;
    }
    if (!input.held(this.cook.key || 'bomb')) { this.cook = null; this.cookDrop(); grenadeUi(null); this.throwBomb(left); return; }
    grenadeUi(this.predictGrenade(left), left);
  }
  // убрать гранату из руки (бросок, взрыв, смена комнаты)
  cookDrop() {
    if (this.cookObj) { this.cookObj.parent && this.cookObj.parent.remove(this.cookObj); this.cookObj = null; }
  }
  // путь гранаты тем же шагом, что у снаряда (combat.js): тяжесть, отскоки от стен и пола, запал
  predictGrenade(left) {
    const P = PROJ.grenade, { from, v } = this.grenadeVel(), pos = from.clone(), vel = v.clone(), pts = [pos.clone()];
    let bounces = P.bounce || 0, t = 0, n = null; const dt = 1 / 60, d = new THREE.Vector3();
    while (t < left && pts.length < 400) {
      vel.y -= P.grav * dt; const step = vel.length() * dt; d.copy(vel).normalize();
      const wh = W.phys.rayFine(pos, d, step + (P.r || 0.05), GROUPS.rayWorld);
      if (wh) {
        if (bounces > 0) { bounces--; vel.reflect(wh.normal).multiplyScalar(0.55); pos.copy(wh.point).addScaledVector(wh.normal, 0.05); n = wh.normal.clone(); }
        else { pos.copy(wh.point); n = wh.normal.clone(); pts.push(pos.clone()); break; }
      } else pos.addScaledVector(vel, dt);
      t += dt; if (pts.length < 2 || pts[pts.length - 1].distanceToSquared(pos) > 0.04) pts.push(pos.clone());
      if (vel.lengthSq() < 0.05 && n && n.y > 0.6) { t = left; break; }
    }
    return { pts, end: pos.clone(), n: n || new THREE.Vector3(0, 1, 0), r: P.area * 1.2 };
  }
  throwBomb(left = GREN.fuse) {
    const S = this.stats; emit('hud');
    const { from, v } = this.grenadeVel();
    const pj = spawnProjectile('grenade', from, v.clone().normalize(), { team: 'player', dmg: 60 * S.bombDmgMul, speed: v.length(), col: 0x2a2a2a, areaMul: 1.2 });
    pj.vel.copy(v); pj.fuse = Math.max(0.12, left); pj.isBomb = true;
    audio.play('hook_throw', { vol: 0.6, rate: 1.4 });
    this.throwT = THROW_T;
    if (this.rig) this.rig.play('Toss', { speed: 2.4, weight: 0.5, fadeIn: 0.04, fadeOut: 0.15 });
  }
  useRepair() {
    const S = this.stats;
    if (S.repair <= 0) { emit('healFromInv'); return; }   // ремкомплектов нет — аптечка или еда из инвентаря
    if (this.medicine === 3) {
      let ally = null, best = 2.4;
      for (const a of W.allies || []) {
        if (!a.dead || a.lost || (W.boss?.brawl&&!W.boss.dead)) continue;
        const d = this.pos.distanceTo(a.pos);
        if (d < best && W.phys.los(this.chestPos(),a.chestPos(),GROUPS.rayMove)) { ally = a; best = d; }
      }
      if (ally) {
        S.repair--; ally.revive();
        audio.play('repair',{vol:.9}); W.fx?.ring(ally.pos,1.5,0x60ffb0,.5); emit('hud');
        return;
      }
    }
    if (S.hp >= S.maxHp) return;
    S.repair--; this.heal(35); audio.play('repair', { vol: 0.9 }); W.fx && W.fx.ring(this.pos, 1.5, 0x60ffb0, 0.5);
    if (S.stim) this.stimT = 5;
    emit('hud');
  }
}
