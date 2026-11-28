// Героиня в плаще: управление, камера через плечо, оружие, кувырок, пинок, урон.
import * as THREE from 'three';
import { W, emit, later } from './state.js';
import { Rig } from './character.js';
import { ASSETS } from './assets.js';
import { GUNS, PROJ, newGun, gunModel, gunMods, effMag, effReload } from './weapons.js';
import { hitscan, spawnProjectile, damageProp, explode } from './combat.js';
import { GROUPS } from './physics.js';
import { audio } from './audio.js';
import { input } from './input.js';
import { blobShadow } from './fx.js';
import { attachDialogueFace } from './dialogue-faces.js';
import { Life } from './life.js';
import { Reloader, updateDropped, clearDropped } from './reloadanim.js';
import { windNow } from './gimmicks.js';
import { rand, pick, clamp, damp, dampAngle, angDiff } from './util.js';
import { later as __later, cancel as __cancel } from './state.js';
const setTimeout = (fn, ms = 0) => __later(ms / 1000, fn);
const clearTimeout = (h) => __cancel(h);

export function baseStats() {
  return {
    hp: 100, maxHp: 100, regen: 0, damage: 14, fireRateMul: 1, moveSpeed: 5.4, pelletBonus: 0, pierce: 0, spreadMul: 1, range: 40,
    critChance: 0.05, critMult: 2, lifesteal: 0, damageReduction: 0, dodge: 0, coinMult: 1, bossDmg: 1, magBonus: 0, reloadMul: 1,
    explosive: 0, priceMult: 1, eMagBonus: 0, bounceBonus: 0, luck: 0, healMul: 1, bombDmgMul: 1, sphereCards: 3,
    firstShotBuff: false, runGun: false, stim: false, baryga: false, adrenaline: false, berserk: false, killstreak: false, revive: false, thorns: false, magnet: false,
    armorShield: 0, armorShieldMax: 0, bombs: 2, ammo: 60, ammoMax: 100, repair: 3, repairMax: 3, hpDropCap: 15, ammoDropCap: 8,
    dashMax: 2, henCount: 0, droneCount: 0,
  };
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
    this.slots = slots || { electro: newGun('epistol'), primary: newGun('pistol'), secondary: null };
    this.active = 'primary';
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
    this.invuln = 0; this.hurtT = 0; this.dead = false; this.kickCd = 0; this.recoil = 0; this.camKick = 0;
    this.stepT = 0; this.slowT = 0; this.reloading = false; this.speedNow = 0; this.shieldRegenT = 0; this.streak = 0; this.streakT = 0;
    this.gunObj = null; this.gunId = null; this.akimboObj = null;
    this.reloader = new Reloader(this);   // перезарядка руками — у каждого типа ствола своя (reloadanim.js)
    // плечо камеры: 1 — правое, −1 — левое (Q/E в прицеле); наклон корпуса −1..1; вид от первого лица (V)
    this.shoulder = 1; this.shBlend = 1; this.lean = 0;
    try { this.fp = localStorage.getItem('hood_fp') === '1'; } catch (e) { this.fp = false; }
    this.equip(this.active, true);
  }
  get hp() { return this.stats.hp; } set hp(v) { this.stats.hp = v; }
  get maxHp() { return this.stats.maxHp; }
  gun() { return this.slots[this.active]; }
  // ---------------------------------------------------------------- спавн в комнате
  enterRoom(pos, yaw) {
    if (this.reloader) this.reloader.cancel(); clearDropped();   // гильзы и магазины прошлой комнаты
    if (this.ch) { try { W.phys.removeCharacter(this.ch); } catch (e) { } }
    this.ch = W.phys.character(pos.x, 0.85, pos.z, 0.3, 0.5, GROUPS.player);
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
  equip(slot, silent = false) {
    const g = this.slots[slot]; if (!g) return;
    if (this.gun() && this.gun() !== g) { this.gun().reloading = false; }
    this.active = slot; this.reloading = false; if (this.reloader) this.reloader.cancel();
    if (this.gunObj) { W.scene && W.scene.remove(this.gunObj); }
    if (this.akimboObj) { W.scene && W.scene.remove(this.akimboObj); this.akimboObj = null; }
    const m = gunModel(g.id); this.gunObj = m.obj; this.gunInfo = m.info; this.gunId = g.id;
    if (gunMods(g).akimbo) { const m2 = gunModel(g.id); this.akimboObj = m2.obj; }
    if (W.scene) { W.scene.add(this.gunObj); if (this.akimboObj) W.scene.add(this.akimboObj); }
    this.drawT = 0.35;
    if (!silent) { audio.play(GUNS[g.id].draw || 'gun_draw', { vol: 0.7 }); emit('hud'); }
  }
  cycle(dir) {
    const order = ['primary', 'secondary', 'electro'].filter((k) => this.slots[k]);
    const i = order.indexOf(this.active); this.equip(order[(i + dir + order.length) % order.length]);
  }
  ammoW(type) { return Math.max(1, PROJ[type].weight); }
  canFire(g) {
    const d = GUNS[g.id], P = PROJ[d.proj];
    if (d.mag > 0) return g.loaded > 0;
    if (P.electro) return true;
    return this.stats.ammo >= this.ammoW(d.proj) * gunMods(g).ammo * 0.25;
  }
  startReload() {
    const g = this.gun(); const d = GUNS[g.id];
    if (!g || d.mag <= 0 || g.reloading || g.loaded >= effMag(this.stats, g)) return;
    const P = PROJ[d.proj];
    if (!P.electro && this.stats.ammo < this.ammoW(d.proj)) { audio.play('empty', { vol: 0.6 }); emit('toast', 'Нет патронов'); return; }
    if (gunMods(g).feed) return;
    g.reloading = true; g.reloadT = effReload(this.stats, g); this.reloading = true;
    if (!gunMods(g).akimbo) this.reloader.start(g);
    audio.play(d.ro || 'bulletout', { vol: 0.8 });
    this.reloadMid = false;
    emit('noise', this.pos, 7);
  }
  interruptReload() { const g = this.gun(); if (g && g.reloading) { g.reloading = false; this.reloading = false; this.reloader.cancel(); emit('toast', 'Перезарядка сорвана'); } }
  finishReload(g) {
    const d = GUNS[g.id], P = PROJ[d.proj]; const need = effMag(this.stats, g) - g.loaded;
    if (P.electro) g.loaded = effMag(this.stats, g);
    else { const w = this.ammoW(d.proj); const can = Math.min(need, Math.floor(this.stats.ammo / w)); g.loaded += can; this.stats.ammo -= can * w; }
    g.reloading = false; this.reloading = false; g.firstShot = true; this.reloader.cancel();
    audio.play(d.ri || 'bulletin', { vol: 0.8 });
    emit('hud');
  }
  fire(dt) {
    const g = this.gun(); if (!g || this.drawT > 0 || this.rolling) return;
    const d = GUNS[g.id], P = PROJ[d.proj], mods = gunMods(g), S = this.stats;
    if (g.reloading) return;
    if (!this.canFire(g)) { if (input.pressed('fire')) { audio.play('empty', { vol: 0.6 }); if (d.mag > 0) this.startReload(); } return; }
    let rate = d.rate * S.fireRateMul * mods.rate;
    if (S.adrenaline && S.hp < S.maxHp * 0.3) rate *= 1.4;
    if (S.runGun && this.speedNow > 1) rate *= 1.15;
    if (this.flywheel) rate *= 1 + this.flywheel * 0.08;
    if (d.spinup) { g.spin = Math.min(1, g.spin + dt * 1.6); rate *= 0.35 + g.spin * 0.65; }
    if (g.cd > 0) return;
    g.cd = 1 / rate;
    // боеприпас
    if (d.mag > 0) { if (!mods.feed) g.loaded--; else { const w = this.ammoW(d.proj) * mods.ammo; if (this.stats.ammo < w) return; this.stats.ammo -= w; } }
    else if (!P.electro) this.stats.ammo = Math.max(0, this.stats.ammo - this.ammoW(d.proj) * mods.ammo * 0.25);
    const muz0 = this.gunObj.localToWorld(this.gunInfo.muz.clone());   // настоящее дуло — для вспышки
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
    let spread = d.spread * S.spreadMul * mods.spread * (this.aimBlend > 0.5 ? 0.6 : 1) * (this.speedNow > 2 && !S.runGun ? 1.5 : 1);
    const pellets = d.pellets + (d.pellets > 1 || S.pelletBonus ? S.pelletBonus : 0) * 1;
    let dmg = P.dmg * S.damage * mods.dmg;
    if (S.berserk && S.hp < S.maxHp * 0.3) dmg *= 1.4;
    if (S.killstreak) dmg *= 1 + Math.min(0.5, this.streak * 0.05);
    let crit = S.critChance + mods.crit; if (S.firstShotBuff && g.firstShot) crit = 1;
    g.firstShot = false; this.lastShotT = W.time;
    const n = mods.akimbo ? pellets * 2 : pellets;
    for (let i = 0; i < n; i++) {
      const dir = base.clone();
      if (spread > 0) { const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread; const up = new THREE.Vector3(0, 1, 0); const right = new THREE.Vector3().crossVectors(dir, up).normalize(); const u2 = new THREE.Vector3().crossVectors(right, dir); dir.addScaledVector(right, Math.cos(a) * r).addScaledVector(u2, Math.sin(a) * r).normalize(); }
      const o = { team: 'player', dmg: dmg, crit, critMult: S.critMult, pierce: S.pierce + (d.pierce || 0) + mods.pierce, bounce: (d.bounce || 0) + S.bounceBonus, source: this, range: S.range * (d.proj === 'rail' ? 2 : 1), push: d.proj === 'rail' ? 6 : d.pellets > 1 ? 1.5 : 1.2, headMul: 2 };
      if (P.hitscan) hitscan(muz, dir, { ...o, beam: !!P.beam, col: P.col, tracerChance: d.pellets > 1 ? 0.5 : 0.9 });
      else spawnProjectile(d.proj, muz.clone(), dir, { ...o, speed: P.spd, areaMul: 1 + S.explosive * 0.3, dmg: dmg });
      if (S.explosive && P.hitscan && Math.random() < 0.35) { const h = W.phys.ray(muz, dir, 40, GROUPS.rayWorld); if (h) explode(h.point.clone().addScaledVector(h.normal, .2), 1.2 + S.explosive, dmg * 0.6, 'player', { selfMul: 0.2 }); }
    }
    // звук, вспышка, отдача
    audio.play(d.snd, { vol: 0.95, important: true, jit: 0.05 });
    if (d.proj === 'bullet' || d.proj === 'rifle') setTimeout(() => audio.syn('tink', { pos: this.pos.clone().add(new THREE.Vector3(rand(-.5, .5), 0.05, rand(-.5, .5))), vol: 0.4 }), rand(250, 500));
    // от первого лица дуло у самого глаза — вспышка меньше, иначе закрывает весь экран
    if (W.fx) { const fk = this.fp ? (this.aimBlend > 0.5 ? 0.22 : 0.4) : 1; W.fx.flash(muz0, (d.proj === 'fire' ? 0.2 : 0.45 + d.pellets * 0.04) * fk, 0.05, P.col); W.fx.light(muz0, P.col, 3 * (this.fp ? 0.5 : 1), 6, 0.06); if (P.hitscan && !this.fp) W.fx.smoke(muz0, 1, 0x7a7a7a); }
    const kick = { pistol: .5, ricochet: .8, smg: .25, lmg: .3, shotgun: 1.6, dbl: 2, carbine: .9, sniper: 2.2, railgun: 2, rocket: 1.6, xbow: .6, chicken: .9, flamer: .05, epistol: .4, eshotgun: 1.2 }[g.id] ?? .6;
    this.recoil = Math.min(1.5, this.recoil + kick * 0.5); this.camKick += kick * 0.012;
    W.shake = Math.max(W.shake, kick * 0.06);
    emit('noise', muz, d.proj === 'xbow' ? 8 : 28);
    if (d.mag > 0 && g.loaded <= 0) setTimeout(() => this.startReload(), 120);
    if (d.pump) setTimeout(() => audio.play('sg_ro', { vol: 0.4, rate: 1.3 }), 320);
    emit('hud');
  }
  // ---------------------------------------------------------------- кувырок, пинок
  roll(dir) {
    if (this.rolling || this.dashCharges <= 0) return;
    this.dashCharges--; this.dashT = 3;
    this.rolling = true; this.rollT = 0.5; this.rollDir.copy(dir.lengthSq() > 0.01 ? dir : this.forward()).setY(0).normalize();
    this.invuln = Math.max(this.invuln, 0.42);
    this.rig.play('Roll', { speed: 1.45, fadeIn: 0.04, fadeOut: 0.12 });
    audio.play('dodge', { vol: 0.8 }); audio.play('slide', { vol: 0.4 });
    this.interruptReload();
  }
  kick() {
    if (this.kickCd > 0 || this.rolling) return;
    this.kickCd = this.stats.katana ? 0.6 : 0.75;
    this.rig.play('Kick', { speed: 1.6, fadeIn: 0.05 });
    audio.play(pick(['foot_sw1', 'foot_sw2', 'foot_sw3']), { vol: 0.8 });
    setTimeout(() => {
      const c = this.pos.clone().add(this.forward().multiplyScalar(0.9)).setY(0.8);
      let hit = false;
      for (const e of W.enemies) {
        if (e.dead) continue;
        const d = e.pos.distanceTo(c);
        if (d < (this.stats.katana ? 2.6 : 1.4)) { e.damage(this.stats.katana ? 120 : 22 + this.stats.damage * 0.8, { dir: this.forward(), point: e.chestPos(), push: 10, kind: 'melee' }); if (e.stun !== undefined) e.stun = Math.max(e.stun || 0, 0.6); hit = true; }
      }
      // пинаем реквизит: стулья летят
      W.phys.pushAt(c, this.forward().add(new THREE.Vector3(0, 0.3, 0)), 14, 0.9);
      for (const pr of W.room.props) if (pr.alive && pr.obj && pr.def.hp) { const pp = pr.obj.getWorldPosition(V); if (pp.distanceTo(c) < 1.1) damageProp(pr, 20, this.forward(), c, { push: 5 }); }
      if (hit) { audio.play(pick(['foot_h1', 'foot_h2', 'foot_h3']), { vol: 1 }); W.shake = 0.25; W.hitstop = 0.05; }
    }, 140);
  }
  pullTo(target, speed) { this.pull = { target: target.clone(), speed, t: 0.5 }; this.interruptReload(); }
  // ---------------------------------------------------------------- урон
  damage(dmg, o = {}) {
    if (W.god) return;   // отладка: бессмертие (devmenu.js)
    if (this.dead || W.mode !== 'play') return;
    if (o.source && o.source.harmless) return;   // обучение: охранный бот стреляет, но не ранит
    if (this.invuln > 0 && !o.silent) return;
    if (this.invuln > 0 && o.silent) return;
    const S = this.stats;
    if (!o.silent && Math.random() < S.dodge) return;   // уклонилась — без надписи (автор)
    let d = dmg * (1 - S.damageReduction);
    if (S.armorShield > 0) { const a = Math.min(S.armorShield, d); S.armorShield -= a; d -= a; }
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
  heal(n) { const S = this.stats; S.hp = Math.min(S.maxHp, S.hp + n * (S.healMul || 1)); emit('hud'); }
  die() {
    if (this.reloader) this.reloader.cancel();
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
    this.invuln -= dt; this.hurtT -= dt; this.kickCd -= dt; this.drawT -= dt; this.slowT -= dt;
    this.recoil = damp(this.recoil, 0, 9, dt); this.camKick = damp(this.camKick, 0, 7, dt);
    if (this.dashCharges < S.dashMax) { this.dashT -= dt; if (this.dashT <= 0) { this.dashCharges++; this.dashT = 3; emit('hud'); } }
    if (S.regen || this.regenBoost) this.heal((S.regen + (this.regenBoost || 0)) * dt);
    if (S.armorShieldMax > 0) { this.shieldRegenT -= dt; if (this.shieldRegenT <= 0 && S.armorShield < S.armorShieldMax) S.armorShield = Math.min(S.armorShieldMax, S.armorShield + dt * 5); }
    this.streakT -= dt; if (this.streakT <= 0) this.streak = 0;
    for (const k of ['primary', 'secondary', 'electro']) { const g = this.slots[k]; if (!g) continue; g.cd -= dt; if (k !== this.active) g.spin = 0; }
    if (this.dead) { this.rig.locomotion(dt, 0, 0, 0); this.rig.update(dt); this.rig.simulateCloak(dt); this.group.position.copy(this.pos); return; }
    // --- ввод
    const lk = input.look(); this.camYaw -= lk.x * input.sens; this.camPitch = clamp(this.camPitch - lk.y * input.sens, -1.15, 0.75);
    const mv = input.move();
    // cf — вперёд по камере, cr — вправо по камере (взгляд +Z, вверх +Y ⇒ право = −X)
    const cf = new THREE.Vector3(Math.sin(this.camYaw), 0, Math.cos(this.camYaw)), cr = new THREE.Vector3(-cf.z, 0, cf.x);
    // cr указывает влево от камеры (правая рука героини — −X): правее = −cr
    const want = new THREE.Vector3().addScaledVector(cf, mv.y).addScaledVector(cr, mv.x);
    if (want.lengthSq() > 1) want.normalize();
    this.aiming = input.held('aim');
    this.aimBlend = damp(this.aimBlend, this.aiming ? 1 : 0, 12, dt);
    this.sprinting = input.held('sprint') && mv.y > 0.3 && !this.aiming && !input.held('fire');
    let speed = S.moveSpeed * (this.sprinting ? 1.45 : 1) * (this.aiming ? 0.62 : 1) * (this.slowT > 0 ? 0.55 : 1) * (W.room?.slowAt?.(this.pos) ? 0.6 : 1);
    if (this.stimT > 0) { this.stimT -= dt; speed *= 1.4; }
    if (input.pressed('roll')) this.roll(want.lengthSq() > 0.01 ? want : cf);
    const hub = !!(W.run && W.run.hub);   // в Убежище — без пинков, бомб и стрельбы
    if (input.pressed('kick') && !hub) this.kick();
    if (input.pressed('reload')) this.startReload();
    // в прицеле Q/E — наклон и плечо камеры (Q — влево, E — вправо), без прицела — смена ствола и «взять»
    let leanT = 0;
    if (this.aiming) {
      if (input.held('swap')) { leanT = -1; this.shoulder = -1; } else if (input.held('use')) { leanT = 1; this.shoulder = 1; }
    } else if (input.pressed('swap')) this.cycle(1);
    this.lean = damp(this.lean, leanT, 9, dt);
    this.shBlend = damp(this.shBlend, this.shoulder, 8, dt);
    if (input.pressed('fp')) { this.fp = !this.fp; try { localStorage.setItem('hood_fp', this.fp ? '1' : '0'); } catch (e) { } emit('toast', this.fp ? 'Вид от первого лица' : 'Вид от третьего лица'); }
    if (input.wheel()) this.cycle(input.wheel() > 0 ? 1 : -1);
    for (const [k, sl] of [['w1', 'primary'], ['w2', 'secondary'], ['w3', 'electro']]) if (input.pressed(k) && this.slots[sl] && this.active !== sl) this.equip(sl);
    if (input.pressed('bomb') && !hub) this.throwBomb();
    if (input.pressed('heal') && !hub) this.useRepair();
    // --- движение
    const acc = 1 - Math.exp(-dt * (this.rolling ? 20 : 12));
    let target = want.multiplyScalar(speed);
    if (this.rolling) { this.rollT -= dt; target = this.rollDir.clone().multiplyScalar(8.5); if (this.rollT <= 0) this.rolling = false; }
    if (this.pull) { this.pull.t -= dt; const to = this.pull.target.clone().sub(this.pos).setY(0); if (to.length() < 1.6 || this.pull.t <= 0) this.pull = null; else target = to.normalize().multiplyScalar(this.pull.speed); }
    this.vel.x += (target.x - this.vel.x) * acc; this.vel.z += (target.z - this.vel.z) * acc;
    if (this.knock) { this.vel.add(this.knock); this.knock.multiplyScalar(Math.exp(-dt * 10)); if (this.knock.lengthSq() < 0.01) this.knock = null; }
    this.ch.vy = this.ch.grounded ? -1 : this.ch.vy - 22 * dt;
    const n = W.phys.moveCharacter(this.ch, this.vel.x * dt, this.ch.vy * dt, this.vel.z * dt, GROUPS.player);
    const prev = this.pos.clone();
    this.pos.set(n.x, n.y - 0.8, n.z);
    this.speedNow = prev.distanceTo(this.pos) / Math.max(dt, 1e-4);
    // --- безделье: через 20 с — выходки, через 2 минуты — садится играть в приставку
    {
      const g0 = this.gun();
      const busyNow = this.fp || mv.x || mv.y || input.held('fire') || input.held('aim') || input.pressed('kick') || input.pressed('roll') || input.pressed('reload') || this.rolling || (W.room && W.room.locked) || (g0 && g0.reloading) || this.hurtT > 0;
      const looking = Math.abs(lk.x) + Math.abs(lk.y) > 4;
      if (busyNow) { this.idleT = 0; this.nextFidget = 20; if (this.fidget || this.sitting) this.endFidget(); }
      else {
        if (!looking || this.sitting) this.idleT = (this.idleT || 0) + dt;
        if (!this.fidget && !this.sitting) {
          if (this.idleT >= 120) this.startSit();
          else if (this.idleT >= (this.nextFidget ?? 20)) this.startFidget();
        }
      }
      if (this.fidget) { this.fidget.t += dt; if (this.fidget.t >= this.fidget.dur) this.endFidget(true); }
      if (this.sitting) this.updateConsole(dt);
    }
    // --- поворот: к прицелу (стрейф), при спринте — по ходу; в безделье — к камере
    const showOff = this.fidget ? (this.fidget.name === 'Wave' ? Math.PI : Math.PI - 0.55) : this.sitting ? Math.PI - 0.5 : null;
    const tgtYaw = showOff !== null ? this.camYaw + showOff : this.sprinting ? Math.atan2(this.vel.x, this.vel.z) : this.rolling ? Math.atan2(this.rollDir.x, this.rollDir.z) : this.camYaw;
    this.yaw = dampAngle(this.yaw, tgtYaw, this.rolling ? 18 : 14, dt);
    // --- стрельба
    const g = this.gun();
    if (g) {
      if (g.reloading) { g.reloadT -= dt; if (g.reloadT <= 0) this.finishReload(g); }
      const d = GUNS[g.id];
      if (d.slot === 'electro' && d.mag > 0 && !g.reloading && g.loaded < effMag(S, g)) { g.recharge = (g.recharge || 0) + dt; if (g.recharge > effReload(S, g) / effMag(S, g)) { g.recharge = 0; g.loaded++; emit('hud'); } }
      const want2 = !(W.run && W.run.hub) && (d.mode === 'auto' ? input.held('fire') : input.pressed('fire'));
      if (want2 && !this.sprinting) this.fire(dt); else if (d.spinup) g.spin = Math.max(0, g.spin - dt * 2);
      if (want2 && this.sprinting) this.sprinting = false;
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
  showGun(v) { v = v && !this._unarmed; if (this.gunObj) this.gunObj.visible = v; if (this.akimboObj) this.akimboObj.visible = v; }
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
    const rig = this.rig;
    // первое лицо сжимает шею и голову в конце кадра — до анимации возвращаем им размер
    for (const b of [rig.bones.neck, rig.bones.head]) if (b) b.scale.setScalar(1);
    this.group.position.copy(this.pos); rig.root.rotation.y = this.yaw;
    const f = this.forward(), r = new THREE.Vector3(-f.z, 0, f.x);
    const fw = (this.vel.x * f.x + this.vel.z * f.z) / this.stats.moveSpeed, rt = (this.vel.x * r.x + this.vel.z * r.z) / this.stats.moveSpeed;
    rig.locomotion(dt, fw, rt, Math.hypot(this.vel.x, this.vel.z), { runSpeed: this.stats.moveSpeed, sprint: this.sprinting, fall: !this.ch.grounded && this.ch.vy < -6, pose: this.sitting ? 'SitPlay' : undefined });
    rig.update(dt);
    // в Убежище — без оружия: ствол убран, руки свободны, поверх клипов — дыхание и привычки (life.js)
    const unarmed = !!(W.run && W.run.hub);
    if (unarmed !== !!this._unarmed) {
      this._unarmed = unarmed;
      if (unarmed) { if (!this.life) this.life = new Life(rig, { role: 'hero' }); } else { this.life = null; rig.restore = null; }
      this.showGun(!unarmed);
    }
    if (unarmed && this.gunObj && this.gunObj.visible) this.showGun(false);
    // корпус к прицелу
    const aimPitch = Math.asin(clamp(this.aimDir.y, -0.95, 0.95));
    const busy = this.rolling || (rig.over && ['Kick', 'Roll'].includes(rig.over.a.getClip().name));
    if (this.fidget || this.sitting) {
      // выходки: руки свободны; в «Привет» смотрит в камеру, иначе голову ведёт сам клип
      if (this.life) this.life.snap();
      if (this.fidget && this.fidget.name === 'Wave') rig.headLook(this.camPos, 0.85, 1.1);
      if (this.fidget && this.fidget.name === 'Toss') this.tossGun();
    } else if (unarmed) {
      if (!busy) rig.leanSpine(this.lean * 0.3);
      this.life.update(dt, { still: this.speedNow < 0.4, talking: this.talk > 0, work: false });
      rig.headLook(rig.bones.head.getWorldPosition(new THREE.Vector3()).addScaledVector(this.aimDir, 30), busy ? 0 : 0.55, 1.0);
    } else {
      if (!busy && !this.sprinting) rig.aimSpine(aimPitch * 0.6 + this.recoil * 0.05, 0, 1);
      if (!busy) rig.leanSpine(this.lean * 0.55);
      this.holdGun(busy ? 0 : this.sprinting ? 0.35 : 1, dt);
      // голова смотрит туда же, куда прицел, но в пределах шеи (вниз до 43°, вверх до 37°, вбок до 57°)
      rig.headLook(rig.bones.head.getWorldPosition(new THREE.Vector3()).addScaledVector(this.aimDir, 30), busy ? 0 : 0.85, 1.0);
    }
    // где глаза — после наклонов корпуса и доворота головы, до сжатия шеи: по ним ставится камера от первого лица
    if (rig.bones.head) { this.eyeBase ||= new THREE.Vector3(); rig.bones.head.getWorldPosition(this.eyeBase); }
    // первое лицо: шею и голову (с капюшоном) сжимаем в точку — камера стоит на их месте, тело и руки видно
    if (this.fp) { const nb = rig.bones.neck || rig.bones.head; if (nb) { nb.scale.setScalar(0.001); nb.updateMatrixWorld(true); } }
    // ветер плаща от движения
    const wv = new THREE.Vector3(-this.vel.x * 2, 0, -this.vel.z * 2); const gw = windNow(); if (gw) wv.add(gw);
    rig.simulateCloak(dt, wv);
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
    const oneHand = d.hand && !gunMods(this.gun()).akimbo;
    // точка хвата: перед грудью/у плеча, по линии на точку прицела
    const base = d.shoulder ? shoulder.clone().add(new THREE.Vector3(0, 0.08, 0)) : chest.clone().addScaledVector(side, oneHand ? 0.12 : 0.1).add(new THREE.Vector3(0, oneHand ? 0.06 : -0.02, 0));
    const dir = aimPt.clone().sub(base).normalize();
    const reach = (oneHand ? 0.42 : 0.3) - this.recoil * 0.06 + (this.aimBlend * 0.06);
    let pos = base.clone().addScaledVector(dir, reach);
    // опущенное оружие при спринте/кувырке
    const low = chest.clone().addScaledVector(this.forward(), 0.25).addScaledVector(side, 0.15).add(new THREE.Vector3(0, -0.35, 0));
    const lowDir = this.forward().clone().add(new THREE.Vector3(0, -0.6, 0)).normalize();
    pos.lerp(low, 1 - w);
    const look = dir.clone().lerp(lowDir, 1 - w).normalize();
    // от первого лица в прицеле ствол встаёт по центру под глаз — как прицеливание через мушку
    if (this.fp && this.aimBlend > 0.01 && w > 0.5) {
      const cu = new THREE.Vector3(0, 1, 0).addScaledVector(this.aimDir, -this.aimDir.y).normalize();
      // у длинных стволов позади рукояти приклад — отодвигаем ствол на его длину, иначе он закрывает экран
      const rear = (this.gunInfo.len || 0.3) * (d.grip ? d.grip[0] : 0.3), longGun = !oneHand;
      const ads = this.camPos.clone().addScaledVector(this.aimDir, Math.max(0.45, rear + 0.16)).addScaledVector(cu, longGun ? -0.17 : -0.14);
      // труба на плече (ракетница) — сбоку от глаза, на стороне плеча, а не перед ним
      if (d.shoulder) ads.addScaledVector(new THREE.Vector3(-Math.cos(this.camYaw), 0, Math.sin(this.camYaw)), 0.24 * (this.shBlend >= 0 ? 1 : -1)).addScaledVector(cu, 0.06);
      pos.lerp(ads, this.aimBlend * 0.9); look.lerp(this.aimDir, this.aimBlend).normalize();
    }
    // перезарядка: руками по сценарию ствола (reloadanim.js); с двумя стволами — просто вниз-внутрь
    const gg = this.gun();
    const RL = gg && gg.reloading && this.reloader.active() && !this.akimboObj ? this.reloader : null;
    const ru = RL ? clamp(1 - gg.reloadT / RL.st.tot, 0, 1) : 0, rp = RL ? RL.gunPose(ru) : null;
    if (rp) pos.add(new THREE.Vector3(0, -rp.down, 0)).addScaledVector(sideS, -rp.inward);
    else if (gg && gg.reloading) { pos.add(new THREE.Vector3(0, -0.12, 0)); look.add(new THREE.Vector3(0, -0.5, 0)).normalize(); }
    g.position.copy(pos); g.lookAt(pos.clone().add(look));
    if (rp) { g.rotateZ(rp.roll * (off === 'L' ? 1 : -1)); g.rotateX(-rp.up + rp.pitch); }
    g.rotateX(-this.recoil * 0.18);
    g.updateMatrixWorld(true);
    // точка «рукоять» — центр рукояти; кость кисти — это запястье, оно лежит позади и чуть выше,
    // иначе ладонь оказывается под стволом и героиня держит пушку за кончик рукояти
    const GT = W.gripTune || GRIP_OFS;
    const grip = g.localToWorld(this.gunInfo.grip.clone().add(GT.r)), sup = g.localToWorld(this.gunInfo.sup.clone().add(GT.l));
    const poleMain = grip.clone().addScaledVector(sideS, 0.5).add(new THREE.Vector3(0, -0.6, -0.1));
    rig.armIK(main, grip, poleMain, 1);
    rig.handAlong(main, look.clone().add(new THREE.Vector3(0, -0.4, 0)), 0.7);
    // ладонь ведущей руки — к рукояти с внешней стороны (тыльная сторона наружу, большой палец сверху),
    // поддерживающей — снизу и к стволу. Ось +X ствола смотрит влево от героини
    const gq = g.getWorldQuaternion(new THREE.Quaternion());
    const inward = new THREE.Vector3(main === 'R' ? 1 : -1, 0, 0).applyQuaternion(gq), gup = new THREE.Vector3(0, 1, 0).applyQuaternion(gq);
    rig.handRoll(main, inward, 1);
    if (this.akimboObj) {
      const p2 = pos.clone().addScaledVector(sideS, -0.32); this.akimboObj.position.copy(p2); this.akimboObj.lookAt(p2.clone().add(look)); this.akimboObj.updateMatrixWorld(true);
      rig.armIK(off, this.akimboObj.localToWorld(this.gunInfo.grip.clone().add(GT.r)), p2.clone().addScaledVector(sideS, -0.6).add(new THREE.Vector3(0, -0.6, 0)), 1);
      rig.handAlong(off, look.clone().add(new THREE.Vector3(0, -0.4, 0)), 0.7); rig.handRoll(off, inward.clone().negate(), 1);
    } else {
      const poleOff = sup.clone().addScaledVector(sideS, -0.6).add(new THREE.Vector3(0, -0.7, 0));
      if (RL) {
        const lookNow = new THREE.Vector3(0, 0, 1).applyQuaternion(gq);
        const tgt = RL.offHand(ru, g, this.gunInfo, off, lookNow);
        rig.armIK(off, tgt, tgt.clone().addScaledVector(sideS, -0.6).add(new THREE.Vector3(0, -0.7, 0)), 1);
        rig.handRoll(off, gup.clone().addScaledVector(inward, -1).normalize(), 0.5);
        RL.attach(off, g, lookNow);
      } else {
        rig.armIK(off, sup, poleOff, gg && gg.reloading ? 0.3 : 1);
        rig.handRoll(off, gup.clone().addScaledVector(inward, -1).normalize(), gg && gg.reloading ? 0.3 : 0.9);
      }
    }
  }
  // ---------------------------------------------------------------- камера
  updateCamera(cam, dt) {
    if (this.fp) return this.updateCameraFP(cam, dt);
    const sh = this.aimBlend;
    const pivot = this.pos.clone().add(new THREE.Vector3(0, 1.48 - sh * 0.05, 0));
    const fwd = new THREE.Vector3(Math.sin(this.camYaw) * Math.cos(this.camPitch), Math.sin(this.camPitch), Math.cos(this.camYaw) * Math.cos(this.camPitch));
    const right = new THREE.Vector3(-Math.cos(this.camYaw), 0, Math.sin(this.camYaw));
    // плечо (правое/левое) плюс выглядывание при наклоне; при наклоне камера чуть ниже
    const dist = 2.7 - sh * 1.35, up = 0.18 - Math.abs(this.lean) * 0.08;
    const off = (0.55 - sh * 0.05) * this.shBlend + this.lean * 0.22;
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
    this.camPos.lerp(want, hit ? 1 : 1 - Math.exp(-dt * 25));
    cam.position.copy(this.camPos);
    const shake = W.shake; W.shake = damp(W.shake, 0, 6, dt);
    cam.position.x += (Math.random() - 0.5) * shake * 0.15; cam.position.y += (Math.random() - 0.5) * shake * 0.15;
    const lookAt = cam.position.clone().add(fwd.clone().add(new THREE.Vector3(0, this.camKick, 0)));
    cam.lookAt(lookAt);
    cam.rotateZ(-this.lean * 0.07);   // при наклоне горизонт чуть заваливается
    cam.fov = damp(cam.fov, (this.sprinting ? 78 : 70) - sh * (GUNS[this.gunId]?.ads ? 40 : 18), 10, dt); cam.updateProjectionMatrix();
    // точка прицела: луч из центра экрана
    const camDir = new THREE.Vector3(); cam.getWorldDirection(camDir);
    let aimPt = cam.position.clone().addScaledVector(camDir, 60);
    const h = W.phys.ray(cam.position.clone().addScaledVector(camDir, dist * 0.9), camDir, 60, GROUPS.rayWorld);
    if (h) aimPt = h.point;
    for (const e of W.enemies) { if (e.dead) continue; const hb = e.hitbox(); if (!hb) continue; const c = hb.caps[0][1]; const v = c.clone().sub(cam.position); const along = v.dot(camDir); if (along < 1 || (h && along > h.toi + dist)) continue; const perp = v.sub(camDir.clone().multiplyScalar(along)).length(); if (perp < hb.caps[0][2]) { aimPt = cam.position.clone().addScaledVector(camDir, along); break; } }
    W.aimPoint = aimPt;
    this.aimDir.copy(camDir);
    audio.setListener(cam.position, camDir);
  }
  // экспериментальный вид от первого лица: камера в голове (сглаженно), тело и руки со стволом видно внизу
  updateCameraFP(cam, dt) {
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
    const shake = W.shake; W.shake = damp(W.shake, 0, 6, dt);
    cam.position.x += (Math.random() - 0.5) * shake * 0.1; cam.position.y += (Math.random() - 0.5) * shake * 0.1;
    cam.lookAt(cam.position.clone().add(fwd.clone().add(new THREE.Vector3(0, this.camKick, 0))));
    cam.rotateZ(-this.lean * 0.1);
    cam.fov = damp(cam.fov, (this.sprinting ? 84 : 78) - sh * (GUNS[this.gunId]?.ads ? 52 : 30), 10, dt); cam.updateProjectionMatrix();
    const camDir = new THREE.Vector3(); cam.getWorldDirection(camDir);
    let aimPt = cam.position.clone().addScaledVector(camDir, 60);
    const h = W.phys.ray(cam.position.clone().addScaledVector(camDir, 0.35), camDir, 60, GROUPS.rayWorld);
    if (h) aimPt = h.point;
    for (const e of W.enemies) { if (e.dead) continue; const hb = e.hitbox(); if (!hb) continue; const c = hb.caps[0][1]; const v = c.clone().sub(cam.position); const along = v.dot(camDir); if (along < 1 || (h && along > h.toi + 0.35)) continue; const perp = v.sub(camDir.clone().multiplyScalar(along)).length(); if (perp < hb.caps[0][2]) { aimPt = cam.position.clone().addScaledVector(camDir, along); break; } }
    W.aimPoint = aimPt;
    this.aimDir.copy(camDir);
    audio.setListener(cam.position, camDir);
  }
  // ---------------------------------------------------------------- расходники
  throwBomb() {
    const S = this.stats; if (S.bombs <= 0) { audio.play('empty', { vol: 0.5 }); return; }
    S.bombs--; emit('hud');
    const from = this.chestPos().add(new THREE.Vector3(0, 0.3, 0)).addScaledVector(this.forward(), 0.3);
    const dir = this.aimDir.clone().add(new THREE.Vector3(0, 0.35, 0)).normalize();
    const pj = spawnProjectile('grenade', from, dir, { team: 'player', dmg: 60 * S.bombDmgMul, speed: 13, col: 0x2a2a2a, areaMul: 1.2 });
    pj.isBomb = true;
    audio.play('hook_throw', { vol: 0.6, rate: 1.4 });
  }
  useRepair() {
    const S = this.stats;
    if (S.repair <= 0) { emit('healFromInv'); return; }   // ремкомплектов нет — аптечка или еда из инвентаря
    if (S.hp >= S.maxHp) return;
    S.repair--; this.heal(35); audio.play('repair', { vol: 0.9 }); W.fx && W.fx.ring(this.pos, 1.5, 0x60ffb0, 0.5);
    if (S.stim) this.stimT = 5;
    emit('hud');
  }
}
