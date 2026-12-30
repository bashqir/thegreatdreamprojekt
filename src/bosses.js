import { dressHangaku } from './hangaku-face.js';
import { Brawl } from './hangaku.js';
import { Takano } from './takano.js';
import { CityWing } from './citywing.js';
// Боссы: по одному на зону + финальный боевой модуль ДРЁМЫ (id 'architect' — исторический). Собраны из «приёмов» с телеграфом.
import * as THREE from 'three';
import { W, emit } from './state.js';
import { gibEnemy } from './gibs.js';
import { Printer, PRINT_MOVES } from './printer.js';
import { Guardian, GUARD_MOVES } from './guardian.js';
import { Rig } from './character.js';
import { ASSETS } from './assets.js';
import { spawnProjectile, explode, hitscan } from './combat.js';
import { GROUPS, R } from './physics.js';
import { audio } from './audio.js';
import { mat } from './ps1.js';
import { blobShadow } from './fx.js';
import { rand, pick, clamp, dampAngle, chance } from './util.js';
import { later as __later, cancel as __cancel } from './state.js';
const setTimeout = (fn, ms = 0) => __later(ms / 1000, fn);
const clearTimeout = (h) => __cancel(h);

export const BOSSES = {
  cityWing: { nm: 'Капитан Такано', hp: 240, model: 'cityWing', size: 1.68, spd: 3.2, moves: ['fan'], col: 0xeb50ff },
  leshy: { nm: 'Леший', hp: 900, model: 'tree', size: 3.4, spd: 2.2, moves: ['roots', 'logs', 'summonHounds', 'sweep'], col: 0x6a8a3a },
  warden: { nm: 'Надзиратель', hp: 950, model: 'Warden', scale: 2.0, spd: 3.2, moves: ['charge', 'fan', 'summonGuards', 'net', 'charge'], col: 0xd86a8a },
  colossus: { nm: 'Колосс KASANE-07', hp: 780, model: 'mech', size: 5.97, spd: 1.8, moves: ['stomp', 'blocks', 'charge', 'debris'], printerMoves: PRINT_MOVES, col: 0xb43d3c },
  necro: { nm: 'Некромант-диспетчер', hp: 1000, model: 'Relay', scale: 1.9, spd: 2.6, moves: ['raise', 'orbs', 'teleport', 'ring'], col: 0x8a6ac8 },
  overseer: { nm: 'Смотрящий', hp: 950, model: 'eye', size: 2.4, spd: 3, fly: true, moves: ['beam', 'fan', 'teleport', 'summonDrones', 'ring'], col: 0x7a5cc4 },
  artil: { nm: 'Артиллерист', hp: 1000, model: 'Hush', scale: 2.0, spd: 2.2, moves: ['mortar', 'snipe', 'mortar', 'fan'], col: 0x5a7a4a },
  guardian: { nm: 'Гвардеец', hp: 1000, model: 'guardian', size: 2.62, spd: 4.0, moves: Object.keys(GUARD_MOVES), col: 0xff7554 },
  exec: { nm: 'Палач', hp: 980, model: 'Siren', scale: 1.85, spd: 5.5, moves: ['dash', 'combo', 'dash', 'ring'], col: 0xb04a2a },
  butcher: { nm: 'Мясник', hp: 1000, model: 'Warden', scale: 2.0, spd: 3.0, moves: ['hook', 'flame', 'summonHounds', 'stomp'], col: 0xa23a4a },
  foursome: { nm: 'Четверо', hp: 380, model: 'group', spd: 3.4, moves: ['quartet'], col: 0x4a7aa0 },
  // мини-босс точки высадки «Клуб» (nav.js trial): Свободный, бой не насмерть — на 10% здоровья сдаётся (yieldAt, автор
  // 2026-12-02). mute — без реплик злодея в приёмах и фазах. Имя и модель — черновик: кто это, решает автор
  club_free: { nm: 'Буйная незнакомка', hp: 520, model: 'Echo', scale: 1.1, spd: 5.2, moves: [], mini: true, yieldAt: 0.1, mute: true, col: 0x5affd0 },
  architect: { nm: 'Боевой модуль ДРЁМЫ', hp: 2600, model: 'architect', size: 3.2, spd: 2.6, fly: true, moves: ['walls', 'ring', 'fan', 'teleport', 'stomp', 'beam', 'summonGuards'], phases: 3, final: true, col: 0xd0a02e },
};

// ---------------------------------------------------------------- опасности (телеграф)
export function hazardCircle(pos, r, delay, onFire, col = 0xff3020) {
  const m = new THREE.Mesh(new THREE.RingGeometry(r * 0.92, r, 28), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.position.set(pos.x, 0.05, pos.z); W.scene.add(m);
  const fill = new THREE.Mesh(new THREE.CircleGeometry(r, 28), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.25, depthWrite: false }));
  fill.rotation.x = -Math.PI / 2; fill.position.set(pos.x, 0.04, pos.z); fill.scale.setScalar(0.01); W.scene.add(fill);
  W.hazards.push({ t: 0, update(dt) { this.t += dt; const k = Math.min(1, this.t / delay); fill.scale.setScalar(k); if (this.t >= delay) { onFire(pos); this.done = true; } }, dispose() { W.scene.remove(m); W.scene.remove(fill); } });
}
export function shockwave(center, speed, maxR, dmg, col = 0xffb040) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  m.rotation.x = -Math.PI / 2; m.position.set(center.x, 0.15, center.z); W.scene.add(m);
  audio.syn('boom', { pos: center, vol: 0.8 });
  if (audio.buffers.stand03) audio.impactBass(center, dmg, true);
  W.shake = 0.35;
  W.hazards.push({ r: 0.5, hit: false, update(dt) { this.r += speed * dt; m.scale.setScalar(this.r); m.material.opacity = 0.9 * (1 - this.r / maxR); const p = W.player; if (p && !this.hit && !p.rolling) { const d = Math.hypot(p.pos.x - center.x, p.pos.z - center.z); if (Math.abs(d - this.r) < 0.45) { this.hit = true; p.damage(dmg, { dir: new THREE.Vector3(p.pos.x - center.x, 0, p.pos.z - center.z).normalize(), push: 9, kind: 'blast' }); } } if (this.r >= maxR) this.done = true; }, dispose() { W.scene.remove(m); } });
}
let acidFrame = -1;
export function acidPool(pos, r, t, dps) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 16), mat('water', 0x8aff4a, { basic: true }));
  m.rotation.x = -Math.PI / 2; m.position.set(pos.x, 0.03, pos.z); W.scene.add(m);
  W.hazards.push({ t: 0, update(dt) { this.t += dt; const p = W.player; if (p && acidFrame !== W.gtime && Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z) < r) { acidFrame = W.gtime; p.damage(dps * dt, { kind: 'acid', silent: true }); p.slowT = 0.3; } if (Math.random() < 0.2) W.fx.emit(pos.x + rand(-r, r) * .7, 0.1, pos.z + rand(-r, r) * .7, 1, { col: 0x9aff5a, speed: .5, life: .6, size: .08, grav: -1 }); if (this.t > t) this.done = true; }, dispose() { W.scene.remove(m); } });
}

// ---------------------------------------------------------------- модели
function proceduralBoss(kind, col) {
  const g = new THREE.Group();
  const B = (w, h, d, x, y, z, m, p = g) => { const k = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); k.position.set(x, y, z); p.add(k); return k; };
  const parts = {};
  if (kind === 'tree') {
    const bark = mat('bark', 0x8a6a5a), moss = mat('leaves', 0x9ad060), eye = mat(null, 0xd8ff40, { basic: true }), core = mat(null, 0x7aff50, { basic: true }), horn = mat('bark', 0xd8c8b0);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(.55, .85, 2.6, 7), bark); body.position.y = 1.9; g.add(body);
    // морда: дупло-рот, большие светящиеся глаза, сердцевина
    B(.3, .2, .08, -.24, 2.75, .52, eye); B(.3, .2, .08, .24, 2.75, .52, eye);
    B(.5, .14, .06, 0, 2.35, .6, mat(null, 0x0a0804, { basic: true }));
    const heart = new THREE.Mesh(new THREE.OctahedronGeometry(.28, 0), core); heart.position.set(0, 1.75, .62); g.add(heart); parts.heart = heart;
    // моховая «шуба» и рога-ветви вместо кроны ели
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; const m = new THREE.Mesh(new THREE.IcosahedronGeometry(.45, 0), moss); m.position.set(Math.cos(a) * .6, 3.1 + Math.sin(i) * .15, Math.sin(a) * .6); g.add(m); }
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const h = new THREE.Mesh(new THREE.CylinderGeometry(.05, .12, 1.4 - k * .3, 4), horn); h.position.set(s * (.4 + k * .35), 3.9 + k * .35, -.1); h.rotation.z = -s * (.5 + k * .35); g.add(h); }
    for (const s of [-1, 1]) { const arm = new THREE.Group(); arm.position.set(s * .6, 2.6, 0); const a = new THREE.Mesh(new THREE.CylinderGeometry(.12, .2, 2.2, 5), bark); a.position.y = -1; arm.add(a); arm.rotation.z = s * .6; g.add(arm); parts['arm' + s] = arm; }
    for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.2, .35, 1.2, 5), bark); l.position.set(s * .35, .6, 0); g.add(l); }
  } else if (kind === 'mech') {
    const y = mat('metal', 0xd8a020), d = mat('metal_dark', 0xffffff), r = mat('rust', 0xffffff), e = mat(null, 0xff4020, { basic: true });
    B(2.2, 1.4, 1.6, 0, 2.4, 0, y); B(1.2, .7, .9, 0, 3.4, .2, d); B(.6, .15, .05, 0, 3.45, .66, e);
    for (const s of [-1, 1]) { B(.6, 1.8, .7, s * .8, .9, 0, r); B(.8, .3, 1.1, s * .8, .15, .1, d); const arm = new THREE.Group(); arm.position.set(s * 1.4, 2.8, 0); B(.6, 2, .6, 0, -1, 0, y, arm); B(.9, .6, .9, 0, -2.1, 0, d, arm); g.add(arm); parts['arm' + s] = arm; }
  } else if (kind === 'eye') {
    const s = mat('metal_dark', 0xffffff), w = mat(null, 0xe8e0d0), p = mat(null, 0x7a5cc4, { basic: true });
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), w); g.add(ball); ball.position.y = 0;
    const iris = new THREE.Mesh(new THREE.CircleGeometry(.45, 12), p); iris.position.z = .98; ball.add(iris);
    const pup = new THREE.Mesh(new THREE.CircleGeometry(.18, 8), mat(null, 0x050505, { basic: true })); pup.position.z = .99; ball.add(pup);
    for (let i = 0; i < 6; i++) { const t = new THREE.Mesh(new THREE.BoxGeometry(.12, .12, 1.6), s); const a = i / 6 * Math.PI * 2; t.position.set(Math.cos(a) * .8, Math.sin(a) * .8, -.9); t.lookAt(Math.cos(a) * 1.6, Math.sin(a) * 1.6, -2.2); g.add(t); }
    parts.ball = ball;
  } else if (kind === 'architect') {
    const gold = mat('metal', 0xd0a02e), dk = mat('metal_dark', 0xffffff), e = mat(null, 0xfff0a0, { basic: true });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.1, 0), gold); g.add(core); parts.core = core;
    const eye = new THREE.Mesh(new THREE.IcosahedronGeometry(.35, 0), e); g.add(eye);
    for (let i = 0; i < 4; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(1.7 + i * .35, .06, 4, 16), i % 2 ? dk : gold); r.rotation.x = i * .7; g.add(r); parts['ring' + i] = r; }
    for (let i = 0; i < 8; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(.4, .4, .4), dk); g.add(c); parts['cube' + i] = c; }
  }
  g.userData.parts = parts;
  return g;
}

export class Boss {
  constructor(id, pos, o = {}) {
    if (id==='plague') id='guardian';  // старые этажи
    const d = this.def = id==='club_free'?{...BOSSES[id]}:BOSSES[id]; this.id = id;
    const z = W.run ? W.run.zoneIdx : 1;
    this.dmgMul = 1 + 0.2 * (z - 1); this.maxHp = this.hp = d.hp * (1 + 0.15 * (z - 1)) * (o.hpMul || 1);
    this.pos = pos.clone(); this.yaw = Math.PI; this.vel = new THREE.Vector3();
    this.group = new THREE.Group(); W.room.group.add(this.group);
    this.group.add(blobShadow(d.size ? d.size * .5 : (d.scale || 1) * .5));
    if(id==='club_free')this.brawl=new Brawl(this);
    this.isBoss = true; this.aware = true; this.seesPlayer = true; this.def.role = 'boss';
    this.moveT = 2.5; this.queue = []; this.phase = 1; this.flash = 0; this.stun = 0;
    if(id==='cityWing' && ASSETS.cityWing){
      this.height=d.size;this.radius=.34;
      this.takano=new Takano(this);
      this.cityWing=new CityWing(this,ASSETS.cityWing);
    } else if(id==='colossus' && ASSETS.printer){
      this.height=d.size;this.radius=1.85;
      this.printer=new Printer(this,ASSETS.printer);
    } else if (id==='guardian' && ASSETS.guardian) {
      this.height=d.size; this.radius=.49;
      this.guardian=new Guardian(this,ASSETS.guardian);
    } else if (ASSETS.enemies[d.model]) {
      this.rig = new Rig(ASSETS.enemies[d.model], { ownMaterials: true }); this.rig.root.scale.setScalar(d.scale); this.group.add(this.rig.root);
      if(id==='club_free')dressHangaku(this);
      this.height = 1.55 * d.scale; this.radius = 0.35 * d.scale;
    } else if (d.model !== 'group') {
      this.model = proceduralBoss(id==='guardian'||id==='cityWing'?'mech':d.model, d.col); this.group.add(this.model);
      this.height = d.size; this.radius = d.size * 0.28;
      if (d.fly) { this.pos.y = W.room && W.room.indoor ? Math.min(2.2, Math.max(1.2, W.room.H - this.height * 0.55)) : 2.2; }
    }
    if (d.model === 'group') this.initQuartet();
    if(this.printer){
      this.ch=W.phys.character(pos.x,pos.y+1.72,pos.z,1.5,.2,GROUPS.char);
      // Крыша движется вместе с шасси. Луч паркура её видит, попадания считают капсулы.
      W.phys.world.createCollider(R.ColliderDesc.cuboid(1.4,.62,1.4)
        .setTranslation(0,1.07,0).setCollisionGroups(GROUPS.deck),this.ch.body);
    }else if (!d.fly && d.model !== 'group') this.ch = W.phys.character(pos.x, 1, pos.z, Math.min(1, this.radius), Math.max(0.3, this.height / 2 - this.radius), GROUPS.char);
    if(id==='cityWing')W.phys.placeCharacter(this.ch,pos.x,pos.y+this.height/2+.03,pos.z);
    if (id==='guardian') {
      if (!this.guardian) this.guardian=new Guardian(this,null);
      W.phys.placeCharacter(this.ch,pos.x,pos.y+this.height/2+.03,pos.z);
    }
    this.group.position.copy(this.pos);
    audio.syn('foghorn', { vol: 1 });   // тревога при появлении босса (без голоса)
  }
  headPos() {
    if(this.printer)return this.printer.tip.clone();
    if(this.guardian?.rig) return this.guardian.rig.head.localToWorld(new THREE.Vector3(0,.14,0));
    return this.pos.clone().add(new THREE.Vector3(0, this.height * 0.9, 0)); }
  chestPos() {
    if(this.printer)return this.pos.clone().setY(this.pos.y+2.6);
    if(this.guardian?.rig) return this.guardian.rig.body.localToWorld(new THREE.Vector3(0,.21,0));
    return this.pos.clone().add(new THREE.Vector3(0, this.height * 0.62, 0)); }
  forward() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  hitbox() {
    if (this.dead || this.untargetable) return null;
    if(this.printer)return this.printer.hitbox();
    if (this.def.model === 'group') return null;
    const base = this.pos.clone().setY(this.pos.y + (this.def.fly ? -this.height * .3 : this.radius));
    if(this.guardian?.jump) base.y+=this.guardian.jump;
    return { head: this.headPos(), headR: this.radius * 0.6, caps: [[base, this.chestPos().add(new THREE.Vector3(0, this.height * .15, 0)), this.radius * 1.15]] };
  }
  damage(dmg, o = {}) {
    if(this.dead)return;
    if(this.brawl && (this.brawl.ally || (this.brawl.mode==='open'&&W.allies?.some(a=>!a.dead&&!a.lost))))return;
    if(this.takano&&!this.takano.exposed){
      if(o.counter)this.takano.parry(o.point);
      return;
    }
    const bm = (W.player && W.player.stats.bossDmg) || 1;
    if (this.guardian) {
      if (this.guardian.shield>0) return;
      if (o.kind==='train') {
        if (o.speed>=9) dmg=this.hp;
        else this.guardian.stagger();
      } else if (o.dir) {
        const facing=this.yaw+(this.guardian.spin||0);
        if(o.dir.x*Math.sin(facing)+o.dir.z*Math.cos(facing)>1e-6) dmg*=1.5;
      }
    }
    let dealt=this.guardian && o.kind==='train' ? dmg : dmg * bm * (this.armorT > 0 ? 0.3 : 1);
    if(this.takano)dealt=this.takano.takeDiveHit(dealt,o.counter);
    if(this.printer)this.printer.absorb(dealt*(this.printer.weak(o.point)?1.5:1),o);
    else this.hp -= dealt;
    this.flash = 0.06;
    if (this.invincible) this.hp = Math.max(this.hp, this.maxHp * this.invincible);   // обучение: непобедимый босс
    if(this.takano&&this.hp>0){
      const phase=this.hp<=this.maxHp*.2?3:this.hp<=this.maxHp*.5?2:1;
      if(phase>this.phase)this.takano.ignite(phase);
    }
    if(this.guardian && this.phase===1 && this.hp>0 && this.hp<=this.maxHp*.5){
      this.phase=2;
      this.guardian.enrage();
    }
    emit('enemyHit', this, this.takano?dealt:dmg, o);
    if (o.point && W.fx) W.fx.sparks(o.point, 6, o.dir);
    audio.syn('impact', { pos: o.point || this.chestPos(), mat: 'metal', vol: 0.7 });
    const pct = this.hp / this.maxHp;
    const ph = this.def.phases || 2;
    const want = pct < 0.33 && ph >= 3 ? 3 : pct < 0.5 ? 2 : 1;
    if (!this.takano && !this.printer && !this.guardian && want > this.phase) { this.phase = want; this.onPhase(); }
    if (this.def.yieldAt && this.hp <= this.maxHp * this.def.yieldAt) { this.giveUp(); return; }
    if (this.hp <= 0) this.die(o);
  }
  // бой не насмерть: на yieldAt здоровья противник останавливается и больше не цель (dead), но не падает — стоит, смотрит на Санко
  giveUp() {
    this.brawl?.finish();
    this.hp = Math.max(1, this.hp); this.dead = true; this.yielded = true; this.act = null; this.actDone = false; this.vel.set(0, 0, 0);
    W.shake = 0.2; audio.syn('card', { f: 330 });
    emit('bossYield', this);
  }
  onPhase() {
    if(this.brawl)return;
    if (!this.def.mute) emit('subtitle', this.def.nm, this.phase === 2 ? 'Достаточно игр.' : 'Я перестрою этот мир без тебя!');
    W.shake = 0.5; audio.syn('foghorn', { vol: 1 });
    shockwave(this.pos, 9, 16, 18 * this.dmgMul, this.def.col);
    this.armorT = 1.2; this.moveT = 1.5;
  }
  die(o = {}) {
    if(this.dead||this.takano?.mode==='overload')return;
    if(this.takano){
      if(this.ch){W.phys.removeCharacter(this.ch);this.ch=null;}
      this.takano.overload();
      return;
    }
    this.finishDeath(o);
  }
  finishDeath(o){
    if(this.dead)return;
    this.dead = true; this.hp = 0;
    if (this.ch) { W.phys.removeCharacter(this.ch); this.ch = null; }
    if(this.cityWing){
      const center=this.chestPos();
      try{this.gibbed=gibEnemy(this,o);}catch(err){console.warn('Такано',err);}
      this.cityWing.trail.clear();
      for(const ribbon of this.cityWing.ribbons)ribbon.clear();
      this.group.visible=false;
      W.fx?.explosion(center,3.8);
      W.fx?.sparks(center,48,null,0xd66cff);
      this.takano.sound('blast',1,.98,center);
      audio.syn('boom',{pos:center,big:true,vol:.55});
      W.shake=Math.max(W.shake,.42);
    }else if(this.printer){
      this.printer.clear();W.fx.explosion(this.chestPos(),3);
      audio.syn('boom',{pos:this.pos,big:true,vol:1});W.shake=.5;
    } else if(this.guardian){
      const center=this.chestPos();
      try { this.gibbed=gibEnemy(this,o); } catch(err){ console.warn('Гвардеец',err); }
      W.fx?.explosion(center,2);
      audio.syn('boom',{pos:center,big:true,vol:.95});
      audio.syn('metal',{pos:center,vol:.8,pitch:.65});
      W.shake=Math.max(W.shake,.36);
    } else for (let i = 0; i < 6; i++) setTimeout(() => explode(this.chestPos().add(new THREE.Vector3(rand(-1.5, 1.5), rand(-1, 1), rand(-1.5, 1.5))), 2, 0, 'world'), i * 180);
    if (this.rig) { this.rig.play('DeathBack', { hold: true }); this.rig.dead = true; }
    if (this.quartet) for (const m of this.quartet) if (!m.dead) m.die({});
    emit('bossKilled', this);
  }
  // --- ход
  update(dt) {
    if(this.retired)return;
    if (this.yielded) {
      if (W.player) this.face(W.player.pos, dt, 3);
      this.vel.set(0, 0, 0); this.group.position.copy(this.pos);
      if (this.rig) { this.rig.root.rotation.y = this.yaw; this.rig.locomotion(dt, 0, 0, 0, this.rig.actions.Talk ? { pose: 'Talk' } : {}); this.rig.update(dt); }
      else if (this.model) this.model.rotation.y = this.yaw;
      return;
    }
    if(this.printer){
      if(!this.dead)this.printer.update(dt);
      else {this.group.position.y=Math.max(-7,this.group.position.y-dt*1.45);this.group.rotation.z=Math.min(1.4,this.group.rotation.z+dt*.5);}
      return;
    }
    if (this.guardian) { this.guardian.update(dt); return; }
    if(this.takano){if(!this.dead)this.takano.update(dt);return;}
    if (this.dead) { if (this.rig) this.rig.update(dt); if (this.model) { this.model.position.y = Math.max(-this.height, this.model.position.y - dt * 0.8); this.model.rotation.z += dt * .2; } return; }
    if (this.quartet) { this.updateQuartet(dt); return; }
    this.flash -= dt; this.armorT -= dt; this.stun -= dt;
    const p = W.player; if (!p) return;
    if(this.brawl){this.brawl.tick(dt);this.integrate(dt);this.animate(dt);this.brawl.pose();return;}
    const dist = this.pos.distanceTo(p.pos);
    if (this.def.aura && dist < this.def.aura.r) p.damage(this.def.aura.dps * this.dmgMul * dt, { kind: 'acid', silent: true });
    if (this.act) { this.act(dt); if (this.actDone) { this.act = null; this.actDone = false; } }
    else {
      this.moveT -= dt * (this.phase === 1 ? 1 : 1.35);
      // ходит к игроку, держит дистанцию
      const want = p.pos.clone().sub(this.pos).setY(0); const L = want.length(); want.normalize();
      if (this.ch && W.nav) {
        this.losT = (this.losT || 0) - dt;
        if (this.losT <= 0) { this.losT = 0.3; this.clear = W.phys.los(this.chestPos(), p.chestPos(), GROUPS.rayStatic); }
        if (!this.clear || this.stuck > 0.5) { const fd = W.nav.flowDir(this.pos, p.pos); if (fd) want.copy(fd); }
      }
      const pref = ['overseer', 'artil', 'necro', 'architect'].includes(this.id) ? 9 : 2.5;
      const sp = this.def.spd * (L > pref ? 1 : L < pref - 2 ? -0.6 : 0);
      this.vel.lerp(want.multiplyScalar(sp), 1 - Math.exp(-dt * 4));
      this.face(p.pos, dt);
      if (this.moveT <= 0) { this.startMove(); }
      // ближний удар, если вплотную
      if (dist < this.radius + 1.3 && (this.meleeCd = (this.meleeCd || 0) - dt) <= 0) { this.meleeCd = 1.5; p.damage(11 * this.dmgMul, { dir: p.pos.clone().sub(this.pos).setY(0).normalize(), push: 8, melee: true }); if (this.rig) this.rig.play('Punch', { speed: 1.2 }); audio.syn('swoosh', { pos: this.pos }); }
    }
    this.integrate(dt);
    this.animate(dt);
  }
  face(t, dt, k = 5) { this.yaw = dampAngle(this.yaw, Math.atan2(t.x - this.pos.x, t.z - this.pos.z), k, dt); }
  integrate(dt) {
    if (this.ch) {
      this.ch.vy = this.ch.grounded ? -1 : this.ch.vy - 20 * dt;
      const before = this.pos.clone();
      const n = W.phys.moveCharacter(this.ch, this.vel.x * dt, this.ch.vy * dt, this.vel.z * dt, GROUPS.char);
      this.pos.set(n.x, n.y - (this.ch.halfH + this.ch.radius), n.z);
      const wantSp = Math.hypot(this.vel.x, this.vel.z);
      this.stuck = wantSp > 0.5 && this.pos.distanceTo(before) < wantSp * dt * 0.3 ? (this.stuck || 0) + dt : Math.max(0, (this.stuck || 0) - dt * 0.5);
    } else {
      this.pos.addScaledVector(this.vel, dt);
      this.pos.x = clamp(this.pos.x, -W.room.hw + 1.5, W.room.hw - 1.5); this.pos.z = clamp(this.pos.z, -W.room.hd + 1.5, W.room.hd - 1.5);
      // летающий босс в помещении — под потолком, а не в нём
      if (this.def.fly) { const top = W.room.indoor ? W.room.H - this.height * 0.55 : 9; this.pos.y = Math.min(Math.max(1.2, top), 2.4 + Math.sin(W.time * 1.4) * 0.4); }
    }
  }
  animate(dt) {
    this.ensureSkin?.();
    if(this.cityWing){this.group.position.copy(this.pos);this.cityWing.pose(dt);return;}
    if(this.printer){this.printer.pose(dt);return;}
    this.group.position.copy(this.pos);
    if (this.rig) {
      this.rig.root.rotation.y = this.yaw;
      const f = this.forward(), r = new THREE.Vector3(-f.z, 0, f.x);
      const sp = Math.hypot(this.vel.x, this.vel.z) / (this.def.scale || 1);
      this.rig.locomotion(dt, (this.vel.x * f.x + this.vel.z * f.z) / 5 / (this.def.scale || 1), (this.vel.x * r.x + this.vel.z * r.z) / 5 / (this.def.scale || 1), sp, { runSpeed: 5, pose:(this.clubIntro||this.yielded) && this.talk>0 && this.rig.actions.Talk?'Talk':undefined });
      this.rig.update(dt);
      if (this.flash > 0 !== this._fl) { this._fl = this.flash > 0; this.rig.root.traverse((o) => { if (o.isMesh && o.material.emissive) o.material.emissive.setHex(this._fl ? 0x803030 : this.id==='club_free'?0x515164:0); }); }
    } else if (this.model) {
      this.model.rotation.y = this.yaw;
      const P = this.model.userData.parts, t = W.time;
      if (P.arm1) { P.arm1.rotation.x = Math.sin(t * 2) * 0.4; P['arm-1'].rotation.x = -Math.sin(t * 2) * 0.4; }
      if (P.ball && W.player) { P.ball.lookAt(W.player.headPos()); }
      if (P.heart) { const k = 1 + Math.sin(t * 5) * 0.15; P.heart.scale.setScalar(k); P.heart.rotation.y += dt * 2; }
      if (P.core) { P.core.rotation.y += dt; for (let i = 0; i < 4; i++) { P['ring' + i].rotation.y += dt * (0.5 + i * 0.3); P['ring' + i].rotation.z += dt * 0.2 * (i % 2 ? 1 : -1); } for (let i = 0; i < 8; i++) { const a = t * 0.8 + i / 8 * Math.PI * 2; P['cube' + i].position.set(Math.cos(a) * 2.6, Math.sin(a * 1.3) * 0.8, Math.sin(a) * 2.6); P['cube' + i].rotation.x += dt; } }
    }
  }
  // --- выбор приёма
  startMove() {
    const moves = this.def.moves;
    let m = pick(moves);
    if (m === this.lastMove && moves.length > 1) m = pick(moves);
    this.lastMove = m;
    this.moveT = (this.def.final ? rand(1.4, 2.2) : rand(2.2, 3.4)) / (this.phase > 1 ? 1.2 : 1) / (this.phase > 2 ? 1.25 : 1);
    const f = MOVES[m]; if (f) f(this);
  }
  // --- «Четверо»: манекены двигаются, только когда на них не смотрят
  initQuartet() {
    this.quartet = [];
    this.untargetable = true;
    const kinds = ['Relay', 'Siren', 'Hush', 'Warden'];
    emit('spawnQuartet', this, kinds);
  }
  updateQuartet(dt) {
    const alive = this.quartet.filter((m) => !m.dead);
    this.hp = alive.reduce((s, m) => s + m.hp, 0); this.maxHp = this.quartetMax;
    if (!alive.length && !this.dead) { this.dead = true; emit('bossKilled', this); }
    const p = W.player; if (!p) return;
    for (const m of this.quartet) if (m.dead && m.rig) m.rig.mixer.timeScale = 1;
    const enraged = alive.length <= 2;
    if (enraged && !this.enraged) { this.enraged = true; emit('subtitle', this.def.nm, 'Хватит прятаться в её взгляде!'); W.shake = 0.4; }
    for (const m of alive) {
      const to = m.pos.clone().sub(p.pos).setY(0).normalize();
      const looked = !enraged && to.dot(p.aimDir) > 0.82 && W.phys.los(p.headPos(), m.chestPos(), GROUPS.rayStatic);
      // под взглядом — каменеет и не ходит, но стрелки всё равно стреляют
      m.frozen = looked;
      m.speed = looked ? 0 : m.def.spd * (enraged ? 1.8 : 2.4);
      if (looked) { m.vel.set(0, 0, 0); if (m.def.role === 'blade' || m.def.role === 'flamer') m.cd = Math.max(m.cd, 0.3); }
      if (m.rig) m.rig.mixer.timeScale = looked ? 0.05 : 1;
      if (enraged) m.buff = 1;
    }
    if (alive.length && W.time - (this.blinkT || 0) > 5) {
      // кто-то из невидимых подкрадывается за спину
      const hidden = alive.filter((m) => !m.frozen && m.ch);
      if (hidden.length && Math.random() < 0.02) { this.blinkT = W.time; const m = pick(hidden); const back = p.pos.clone().addScaledVector(p.aimDir.clone().setY(0).normalize(), -4); back.x = clamp(back.x, -W.room.hw + 1, W.room.hw - 1); back.z = clamp(back.z, -W.room.hd + 1, W.room.hd - 1); m.ch.body.setTranslation({ x: back.x, y: 0.9, z: back.z }, true); m.pos.set(back.x, 0, back.z); audio.syn('creak', { pos: back, vol: 1 }); }
    }
  }
}

function summon(b, type, n) {
  const cap = 3 + b.phase * 2;
  const alive = W.enemies.filter((e) => !e.dead && !e.isBoss).length;
  const k = Math.min(n, cap - alive);
  if (k <= 0) { MOVES.fan(b); return; }
  emit('subtitle', b.def.nm, pick(['Ко мне!', 'Взять её!', 'Смена, на выход!']));
  emit('bossSummon', b, type, k);
}
// точка телепорта: не ближе 6 и не дальше 12 м от игрока
function teleportSpot() {
  let best = null;
  for (let i = 0; i < 30; i++) { const c = W.nav.randomFree(); const d = c.distanceTo(W.player.pos); if (d > 6 && d < 12) return c; if (!best || Math.abs(d - 9) < Math.abs(best.distanceTo(W.player.pos) - 9)) best = c; }
  return best;
}
const MOVES = {
  roots(b) { const p = W.player; emit('subtitle', b.def.nm, 'Земля помнит.'); for (let i = 0; i < (b.phase > 1 ? 5 : 3); i++) setTimeout(() => { if (b.dead) return; const at = p.pos.clone().add(new THREE.Vector3(rand(-1.5, 1.5), 0, rand(-1.5, 1.5))); hazardCircle(at, 1.6, 0.9, (c) => { audio.syn('wood', { pos: c, vol: 1.2 }); W.fx.chips(c.clone().setY(.3), new THREE.Vector3(0, 1, 0), 0x5a4026, 20); if (Math.hypot(p.pos.x - c.x, p.pos.z - c.z) < 1.6 && !p.rolling) p.damage(20 * b.dmgMul, { dir: new THREE.Vector3(0, 1, 0), push: 5 }); }, 0x8aff40); }, i * 420); },
  logs(b) { lobVolley(b, 3 + b.phase, 'log'); },
  blocks(b) { lobVolley(b, 3 + b.phase, 'block'); },
  mortar(b) { lobVolley(b, 4 + b.phase * 2, 'mortar'); },
  summonHounds(b) { summon(b, 'hound', 2 + b.phase); },
  summonGuards(b) { summon(b, b.phase > 1 ? 'Warden' : 'Relay', 1 + b.phase); },
  summonCrawlers(b) { summon(b, 'Splice', 2 + b.phase); },
  summonDrones(b) { summon(b, 'drone', 2 + b.phase); },
  raise(b) { const k = Math.min(3 + b.phase, 3 + b.phase * 2 - W.enemies.filter((e) => !e.dead && !e.isBoss).length); if (k <= 0) { MOVES.orbs(b); return; } emit('subtitle', b.def.nm, 'Встаньте. Смена не окончена.'); emit('bossRaise', b, k); },
  sweep(b) { shockwave(b.pos, 8, 12, 16 * b.dmgMul, 0x8aff40); if (b.phase > 1) setTimeout(() => !b.dead && shockwave(b.pos, 10, 14, 16 * b.dmgMul, 0x8aff40), 700); },
  stomp(b) { if (b.rig) b.rig.play('Kick', { speed: 1.2 }); setTimeout(() => { if (b.dead) return; shockwave(b.pos, 9, 15, 20 * b.dmgMul, b.def.col); if (b.phase > 1) setTimeout(() => !b.dead && shockwave(b.pos, 12, 16, 20 * b.dmgMul, b.def.col), 600); }, 350); },
  ring(b) { const n = 14 + b.phase * 4; for (let k = 0; k < (b.phase > 1 ? 2 : 1); k++) setTimeout(() => { if (b.dead) return; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + k * 0.2; spawnProjectile('shock', b.chestPos(), new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), { team: 'enemy', dmg: 9 * b.dmgMul, speed: 9, col: b.def.col, life: 4 }); } audio.syn('zap', { pos: b.pos, vol: 1 }); }, k * 500); },
  fan(b) { const p = W.player; let shots = 0; const n = 3 + b.phase; const fire = () => { if (b.dead || shots++ >= n) return; const base = Math.atan2(p.pos.x - b.pos.x, p.pos.z - b.pos.z); for (let i = -3; i <= 3; i++) { const a = base + i * 0.12; spawnProjectile('shock', b.chestPos(), new THREE.Vector3(Math.sin(a), (p.chestPos().y - b.chestPos().y) / 12, Math.cos(a)).normalize(), { team: 'enemy', dmg: 8 * b.dmgMul, speed: 15, col: 0xffa040 }); } audio.play('e_laser1', { pos: b.pos, vol: 0.9 }); setTimeout(fire, 380); }; fire(); },
  orbs(b) { for (let i = 0; i < 4 + b.phase; i++) setTimeout(() => { if (b.dead) return; const pj = spawnProjectile('shock', b.chestPos().add(new THREE.Vector3(rand(-1, 1), 1, rand(-1, 1))), new THREE.Vector3(0, 1, 0), { team: 'enemy', dmg: 12 * b.dmgMul, speed: 5, col: 0xb080ff, life: 6 }); pj.homing = 1.6; }, i * 250); },
  spit(b) { const p = W.player; for (let i = 0; i < 3 + b.phase; i++) setTimeout(() => { if (b.dead) return; const at = p.pos.clone().add(new THREE.Vector3(rand(-2, 2), 0, rand(-2, 2))); hazardCircle(at, 1.4, 0.8, (c) => acidPool(c, 1.6, 4, 8 * b.dmgMul), 0x8aff40); }, i * 300); },
  acid(b) { acidPool(b.pos.clone(), 2.6, 4.5, 9 * b.dmgMul); MOVES.lunge(b); },
  lunge(b) { const p = W.player; b.act = makeDash(b, p.pos.clone(), 13, 0.5, 18); },
  dash(b) { const p = W.player; let n = 1 + b.phase; const go = () => { if (b.dead || n-- <= 0) return; b.act = makeDash(b, p.pos.clone().add(p.vel ? p.vel.clone().multiplyScalar(0.3) : new THREE.Vector3()), 16, 0.35, 13, () => setTimeout(go, 250)); }; go(); },
  combo(b) { const p = W.player; b.act = makeDash(b, p.pos.clone(), 10, 0.3, 12, () => { if (b.dead) return; ringSlash(b, 2.6, 15 * b.dmgMul); }); if (p.hp < p.maxHp * 0.25 && !b.def.mute) emit('subtitle', b.def.nm, 'Казнь.'); },
  charge(b) { const p = W.player; emit('subtitle', b.def.nm, pick(['Стоять!', 'Ни шагу!'])); b.flash = 0.6; b.act = (dt) => { b.vel.multiplyScalar(0.8); b.face(p.pos, dt, 8); b._w = (b._w || 0) + dt; if (b._w > 0.6) { b._w = 0; b.act = makeDash(b, p.pos.clone(), 14, 1.2, 26, null, true); } }; },
  net(b) { const p = W.player; const pj = spawnProjectile('shock', b.chestPos(), p.chestPos().sub(b.chestPos()).normalize(), { team: 'enemy', dmg: 4, speed: 18, col: 0xd0d0d0 }); pj.net = true; setTimeout(() => { if (W.player && W.player.pos.distanceTo(pj.pos) < 2) W.player.slowT = 2.5; }, 600); emit('subtitle', b.def.nm, 'В сеть её!'); },
  teleport(b) { const at = teleportSpot(); W.fx.emit(b.pos.x, b.pos.y + 1, b.pos.z, 40, { col: b.def.col, speed: 4, life: .6, size: .1, grav: 0 }); audio.syn('veil', { pos: b.pos }); b.pos.set(at.x, b.pos.y, at.z); if (b.ch) b.ch.body.setTranslation({ x: at.x, y: 1.5, z: at.z }, true); W.fx.emit(at.x, b.pos.y + 1, at.z, 40, { col: b.def.col, speed: 4, life: .6, size: .1, grav: 0 }); },
  beam(b) {
    const p = W.player; let a = Math.atan2(p.pos.x - b.pos.x, p.pos.z - b.pos.z) - 1.2; const dur = 2.6, spd = 0.9 * (b.phase > 1 ? 1.4 : 1); let t = 0;
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 30), new THREE.MeshBasicMaterial({ color: b.def.col, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending })); W.scene.add(line);
    audio.play('e_laser2', { pos: b.pos, vol: 1, rate: 0.5 });
    b.act = (dt) => {
      t += dt; a += spd * dt; b.vel.set(0, 0, 0);
      const o = b.chestPos(); const pd = Math.max(2, Math.hypot(W.player.pos.x - o.x, W.player.pos.z - o.z)); const dir = new THREE.Vector3(Math.sin(a), (W.player.chestPos().y - o.y) / pd, Math.cos(a)).normalize();
      const hit = W.phys.ray(o, dir, 30, GROUPS.rayStatic); const L = hit ? hit.toi : 30;
      line.scale.z = L / 30; line.position.copy(o).addScaledVector(dir, L / 2); line.lookAt(o.clone().addScaledVector(dir, L)); line.material.opacity = t < 0.5 ? 0.25 : 0.85;
      if (t > 0.5 && W.player) { const q = W.player.chestPos().sub(o); const along = q.dot(dir); if (along > 0 && along < L) { const perp = q.sub(dir.clone().multiplyScalar(along)).length(); if (perp < 0.55 && !W.player.rolling) W.player.damage(32 * b.dmgMul * dt, { kind: 'beam', silent: true }); } }
      if (hit && Math.random() < 0.5) W.fx.sparks(hit.point, 2);
      if (t > dur) { W.scene.remove(line); b.actDone = true; }
    };
  },
  snipe(b) { const p = W.player; let t = 0; b.act = (dt) => { t += dt; b.vel.set(0, 0, 0); b.face(p.pos, dt, 6); if (t > 1.0) { const o = b.chestPos(); hitscan(o, p.chestPos().sub(o).normalize(), { team: 'enemy', dmg: 30 * b.dmgMul, range: 60, beam: true, col: 0xff4040, source: b }); audio.play('rg_f2', { pos: o, vol: 1, rate: 0.7 }); b.actDone = true; } }; },
  flame(b) { const p = W.player; let t = 0; b.act = (dt) => { t += dt; b.face(p.pos, dt, 3); b.vel.multiplyScalar(0.9); if (Math.random() < 0.7) { const d = b.forward(); d.x += rand(-.25, .25); d.z += rand(-.25, .25); d.y = rand(-.05, .05); spawnProjectile('fire', b.chestPos().addScaledVector(b.forward(), 1.2), d.normalize(), { team: 'enemy', dmg: 6 * b.dmgMul, speed: 12, life: .7 }); } if (!b._fs || W.time - b._fs > .5) { b._fs = W.time; audio.play('flame_f', { pos: b.pos, vol: 1 }); } if (t > 2.2) b.actDone = true; }; },
  hook(b) {
    const p = W.player; emit('subtitle', b.def.nm, 'Иди сюда!'); audio.play('hook_throw', { pos: b.pos, vol: 1 });
    const o = b.chestPos(); const dir = p.chestPos().sub(o).normalize();
    setTimeout(() => { if (b.dead || !W.player) return; const q = W.player.chestPos().sub(o); const along = q.dot(dir); const perp = q.sub(dir.clone().multiplyScalar(along)).length(); W.fx.tracer(o, o.clone().addScaledVector(dir, Math.max(2, along)), 0xd8d0c0, 0.4); if (perp < 1.1 && !W.player.rolling && W.phys.los(o, W.player.chestPos(), GROUPS.rayStatic)) { audio.play('hook_pull', { vol: 1 }); W.player.pullTo(b.pos, 14); W.player.damage(10 * b.dmgMul, { kind: 'hook' }); } }, 450);
  },
  debris(b) { for (let i = 0; i < 6 + b.phase * 2; i++) setTimeout(() => { if (b.dead) return; const at = W.nav.randomFree(); if (i % 2 === 0) at.copy(W.player.pos).add(new THREE.Vector3(rand(-2, 2), 0, rand(-2, 2))); hazardCircle(at, 1.3, 1.1, (c) => { explode(c.clone().setY(.4), 1.6, 22 * b.dmgMul, 'enemy'); }); }, i * 220); },
  walls(b) { emit('subtitle', b.def.nm, pick(['Я перестрою эту комнату.', 'Стены слушаются меня.', 'Новый план.'])); emit('architectWalls', b, 3 + b.phase * 2); },
  quartet() { },
};
function lobVolley(b, n, kind) {
  const p = W.player;
  for (let i = 0; i < n; i++) setTimeout(() => {
    if (b.dead) return;
    const at = p.pos.clone().add(new THREE.Vector3(rand(-2.5, 2.5), 0, rand(-2.5, 2.5)));
    if (i === 0) at.copy(p.pos);
    hazardCircle(at, kind === 'mortar' ? 1.8 : 1.4, 1.0, (c) => { explode(c.clone().setY(.3), kind === 'mortar' ? 2.2 : 1.8, 24 * b.dmgMul, 'enemy'); if (kind === 'log' || kind === 'block') { emit('dropPropAt', kind === 'log' ? 'log' : 'cblock', c); } });
    audio.play(kind === 'mortar' ? 'rocketshot' : 'hook_throw', { pos: b.pos, vol: 0.8, rate: 0.8 });
  }, i * 260);
}
function makeDash(b, target, speed, dur, dmg, after = null, wallStun = false) {
  const dir = target.clone().sub(b.pos).setY(0).normalize(); let t = 0, hit = false;
  audio.syn('swoosh', { pos: b.pos, vol: 1 });
  return (dt) => {
    t += dt; b.vel.copy(dir).multiplyScalar(speed); b.yaw = Math.atan2(dir.x, dir.z);
    if (Math.random() < 0.5) W.fx.dust(b.pos.clone().setY(.2), 2);
    const p = W.player;
    if (!hit && p && p.pos.distanceTo(b.pos) < b.radius + 1.0 && !p.rolling) { hit = true; p.damage(dmg * b.dmgMul, { dir, push: 12, melee: true }); W.shake = .4; }
    const edge = Math.abs(b.pos.x) > W.room.hw - b.radius - 0.8 || Math.abs(b.pos.z) > W.room.hd - b.radius - 0.8;
    if (t > dur || edge) { b.vel.set(0, 0, 0); if (edge && wallStun) { b.stun = 1.5; b.armorT = -1; W.shake = .5; audio.syn('metal', { pos: b.pos, pitch: .4 }); emit('subtitle', b.def.nm, '...!'); b.act = (dt2) => { b.vel.set(0, 0, 0); b.stun -= dt2; if (b.stun <= 0) b.actDone = true; }; return; } b.actDone = true; after && after(); }
  };
}
function ringSlash(b, r, dmg) {
  W.fx.ring(b.pos.clone().setY(1), r, 0xff6040, 0.25); audio.play(pick(['kat_sw1', 'kat_sw2', 'kat_sw3']), { pos: b.pos, vol: 1 });
  const p = W.player; if (p && p.pos.distanceTo(b.pos) < r + 0.5 && !p.rolling) p.damage(dmg, { dir: p.pos.clone().sub(b.pos).setY(0).normalize(), push: 8, melee: true });
}
