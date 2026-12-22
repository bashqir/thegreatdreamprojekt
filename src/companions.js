// Спутницы (автор 2026-12-02). Жилица Убежища, которую Санко берёт в рейд: m.squad — её id, '' — Санко идёт одна,
// не задано — Канна (она жилица по умолчанию). У каждой строгий набор приёмов (COMPANIONS[id].pool), других она не использует.
// Канна — «жёсткий боевичок»: запрыгивает на возвышенность (ящик, машина, контейнер, ларёк) и бьёт оттуда из базуки;
// враг подошёл к Санко — спрыгивает, берёт молот и защищает её.
// Враги: Enemy.update спрашивает pickFoe — часть из них переключается на спутницу (на их ход W.player подменяется ею,
// настоящая Санко — W.heroRef). Дружественного огня нет: команда 'ally' бьёт только врагов (combat.js foes / explode).
// 0 HP — лежит; встаёт сама, когда в комнате тихо (40% HP); лечилка Санко (прицел + держать E) поднимает сразу.
// Ушла из комнаты, пока лежит, — встаёт с 25% и идёт следом.
// Команда — T: просто нажать — «за мной» / «стой здесь»; с прицелом на враге — «бей его».
// Вне боя с ней можно поговорить (E): диалог raid_<id> из data/story.json. Реплики в бою и в пути — chars.<id>.barks
import * as THREE from 'three';
import { W, emit } from './state.js';
import { ASSETS } from './assets.js';
import { Rig } from './character.js';
import { G, GROUPS } from './physics.js';
import { audio } from './audio.js';
import { spawnProjectile } from './combat.js';
import { blobShadow } from './fx.js';
import { attachDialogueFace } from './dialogue-faces.js';
import { Life } from './life.js';
import { input } from './input.js';
import { bark, dlgOf, charOf } from './storydata.js';
import { rand, clamp, dampAngle, angDiff } from './util.js';

export const COMPANIONS = {
  kanna: {
    nm: 'Канна', acc: 'Канну', gen: 'Канны', model: 'Kanna', col: 0xff8fc0, hp: 100, speed: 5.4,
    // строгий набор: возвышенность, базука, молот
    pool: ['perch', 'bazooka', 'hammer'],
    rocket: { dmg: 46, speed: 22, area: 0.85, cd: 2.4, min: 3.5, range: 32 },
    hammer: { dmg: 58, reach: 1.9, push: 13, stun: 0.9, cd: 0.95 },
    // прыжок с молотом с возвышенности (автор 2026-12-02): враг в 6 м — сверху на него, удар по площади; дальше — просто спрыгивает
    leap: { r: 6, dmg: 74, area: 2.3, push: 16, stun: 1.3 },
    guardR: 4.5,     // враг ближе к Санко — молот
    perchMax: 3.4,   // на что запрыгивает
  },
};
export const squadOf = (m) => { const id = m && m.squad !== undefined ? m.squad : 'kanna'; return id && COMPANIONS[id] ? id : null; };
export function squadFor(m) {
  const id = squadOf(m); if (!id || !ASSETS.companions || !ASSETS.companions[COMPANIONS[id].model]) return [];
  try { return [new Companion(id)]; } catch (e) { console.warn('спутница', e); return []; }
}

// капсула спутницы: стены, мебель, ворота, враги; Санко сквозь неё проходит (не запирает в проходах)
const ALLY = ((G.CHAR & 0xffff) << 16) | ((G.STATIC | G.PROP | G.GATE | G.CHAR | G.GUARD) & 0xffff);
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0), ZERO = new THREE.Vector3();
// над площадкой что-то нарисовано (навес, козырёк, крыша без коллайдера): лучи физики его не видят, а глаз видит.
// Луч по видимым мешам комнаты; проверяется лениво, один раз на площадку
const RC = new THREE.Raycaster();
const shown = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
function coveredAbove(p) {
  const R = W.room; if (!R || !R.group) return false;
  RC.set(new THREE.Vector3(p.x, p.y + 0.2, p.z), UP); RC.near = 0; RC.far = 2.6; RC.camera = W.camera;   // спрайтам (вывески, лампы) луч нужен с камерой
  try { return RC.intersectObject(R.group, true).some((h) => h.object.isMesh && shown(h.object)); } catch (e) { return false; }
}
const zmul = () => 1 + 0.15 * (((W.run && W.run.zoneIdx) || 1) - 1);
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

// ---------------------------------------------------------------- кадры молота
// В осях тела (вправо, вверх, вперёд от ступней): g — рукоять, d — древко (к бойку), f — куда смотрит ударная грань.
// Удар идёт через верхний кадр (T): иначе поворот больше 180° и молот пошёл бы короткой дугой — между ног
const HK = {
  guard: { g: [0.08, 0.95, 0.28], d: [0.25, 0.9, -0.25], f: [0, 0.27, 0.96] },
  slamW: { g: [0.12, 1.55, -0.02], d: [0, 0.24, -0.97], f: [0, 0.97, 0.24] },
  slamT: { g: [0.06, 1.45, 0.35], d: [0, 0.77, 0.64], f: [0, -0.64, 0.77] },
  slamS: { g: [0.02, 1.0, 0.42], d: [0, -0.6, 0.8], f: [0, -0.8, -0.6] },
  sideW: { g: [0.3, 1.15, -0.02], d: [0.78, 0.25, -0.63], f: [0.63, 0, 0.78] },
  sideT: { g: [0.1, 1.15, 0.42], d: [0.1, 0.1, 0.99], f: [-0.99, 0, 0.1] },
  sideS: { g: [-0.15, 1.05, 0.38], d: [-0.8, 0.05, 0.6], f: [-0.6, 0, -0.8] },
};
// замах, удар (до попадания), возврат в стойку
const SWING = { slam: { w: 0.22, s: 0.12, r: 0.32 }, side: { w: 0.19, s: 0.11, r: 0.28 } };
const ease = (x) => x * x * (3 - 2 * x), easeIn = (x) => x * x;

// ---------------------------------------------------------------- след молота (автор 2026-12-02: «красивые пикселизированные трейлы»)
import { WeaponTrail as HammerTrail } from './weapontrail.js';

// ---------------------------------------------------------------- реплики (автор 2026-12-02)
// Тексты — data/story.json, chars.<id>.barks.<случай>, правятся в редакторе сюжета. Случаи: lowhp — мало здоровья,
// perch — заняла позицию сверху, melee — перешла на молот (и прыжок с ним), zone_<зона> — осматривается в зоне.
// Показываются строкой титров, как реплики врагов (story.js W.hooks.allyBark → hud.subtitle); пока говорит рация ДРЁМЫ — молчит
const BARK_CD = { lowhp: 22, perch: 16, melee: 12, zone: 45 };
const MOUTHS = ['A', 'O', 'EI', 'MBP', 'U', 'rest'];
const BARK_EMO = { lowhp: 'sad', perch: 'joy', melee: 'angry', zone: 'joy' };
const titleEl = document.getElementById('cutTitle');   // титр зоны (cutscene.js)

// оружие — свои объекты в сцене. Базука: ствол вдоль +Z группы (у модели дуло в −X), начало — пистолетная рукоять.
// Молот: древко вдоль +Y, начало — середина обмотки, ударная грань в −X
function holder(src, kind) {
  const g = new THREE.Group(); if (!src) return g;
  const m = src.clone(true); m.position.set(0, 0, 0);
  if (kind === 'baz') m.rotation.y = Math.PI / 2;
  m.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
  g.add(m); return g;
}
// полоска над головой: здоровье, а пока лежит — сколько осталось до подъёма
function hpBar(col) {
  const g = new THREE.Group(); g.position.y = 2.02; g.visible = false;
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.075), new THREE.MeshBasicMaterial({ color: 0x1a1016, transparent: true, opacity: 0.8, depthTest: false, fog: false }));
  const fg = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.04).translate(0.29, 0, 0), new THREE.MeshBasicMaterial({ color: col, depthTest: false, fog: false }));
  fg.position.set(-0.29, 0, 0.001); bg.renderOrder = 7; fg.renderOrder = 8; g.add(bg, fg); g.userData.fg = fg;
  return g;
}
// кольцо на полу «стой здесь»
function stayRing(col) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 24), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.7, depthWrite: false, fog: false, side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.renderOrder = 2; m.visible = false; return m;
}
// свободное место рядом с Санко (вход в комнату, догнать): по бокам, чуть впереди, по прямой от неё
function spotNear(pos, yaw, back = false) {
  const f = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(back ? -1 : 1), r = new THREE.Vector3(-f.z, 0, f.x), N = W.nav;
  let alt = null;   // навсетка против (клетка у мебели), но пройти можно — запасной вариант
  for (const [a, b] of [[1.0, 0.8], [-1.0, 0.8], [0, 1.5], [1.6, 0.2], [-1.6, 0.2], [0.8, 2.2], [-0.8, 2.2], [0, 2.8]]) {
    const q = pos.clone().addScaledVector(r, a).addScaledVector(f, b);
    if (!W.phys.los(new THREE.Vector3(pos.x, pos.y + 0.9, pos.z), new THREE.Vector3(q.x, pos.y + 0.9, q.z), GROUPS.rayMove)) continue;
    if (N && !N.okAt(q)) { alt ||= q; continue; }
    return q;
  }
  return alt || pos.clone().addScaledVector(f, 1.0);
}
// бортики настилов и ворота — не стоять на них
const badHit = (h) => ((h.collider.collisionGroups() >>> 16) & (G.GATE | G.GUARD)) !== 0;
const underRoof = (x, z) => (W.room.roofs || []).some((rf) => Math.abs(x - rf.x) < rf.w / 2 + 0.3 && Math.abs(z - rf.z) < rf.d / 2 + 0.3);

// ---------------------------------------------------------------- возвышенности комнаты
// Верх препятствий сетки навигации: ровный (крестик лучей), высотой 0,9–3,4 м над полом рядом, над головой свободно,
// рядом свободная клетка, откуда прыгать, дуга прыжка не упирается в стены. Крыши домов — нет (наклонные модели поверх плиты)
function scanPerches(maxH) {
  const N = W.nav, R = W.room; if (!N || !N.hard) return [];
  const out = [], ceil = R.indoor ? Math.min((R.H || 3) - 0.05, 4.8) : 5.5, Gm = GROUPS.rayMove;
  for (let j = 1; j < N.gz - 1; j += 2) for (let i = 1; i < N.gx - 1; i += 2) {
    if (!N.hard[i + j * N.gx]) continue;
    const c = N.center(i, j);
    if (underRoof(c.x, c.z)) continue;
    const h = W.phys.ray(new THREE.Vector3(c.x, ceil, c.z), DOWN, ceil + 0.5, Gm); if (!h || h.normal.y < 0.85 || badHit(h)) continue;
    const y = h.point.y; if (y < 0.85) continue;
    let ok = true;
    for (const [dx, dz] of [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) { const g = W.phys.ray(new THREE.Vector3(c.x + dx, y + 0.4, c.z + dz), DOWN, 0.8, Gm); if (!g || Math.abs(g.point.y - y) > 0.1) { ok = false; break; } }
    if (!ok || W.phys.ray(new THREE.Vector3(c.x, y + 0.05, c.z), UP, 1.8, Gm)) continue;
    let L = null, bl = 1e9;
    for (let dj = -5; dj <= 5; dj++) for (let di = -5; di <= 5; di++) { if (!N.ok(i + di, j + dj)) continue; const q = N.center(i + di, j + dj), d = Math.hypot(q.x - c.x, q.z - c.z); if (d < bl && d <= 2.4) { bl = d; L = q; } }
    if (!L) continue;
    const g0 = W.phys.ray(new THREE.Vector3(L.x, Math.min(y, 1.5), L.z), DOWN, 4, Gm); L.y = g0 ? g0.point.y : 0;
    const hh = y - L.y; if (hh < 0.85 || hh > maxH) continue;
    const top = y + 1.3;
    if (!W.phys.los(new THREE.Vector3(L.x, L.y + 1.0, L.z), new THREE.Vector3(L.x, top + 0.4, L.z), Gm)) continue;
    if (!W.phys.los(new THREE.Vector3(L.x, top + 0.4, L.z), new THREE.Vector3(c.x, top, c.z), Gm)) continue;
    if (out.some((q) => Math.hypot(q.p.x - c.x, q.p.z - c.z) < 1.2)) continue;
    out.push({ p: new THREE.Vector3(c.x, y, c.z), L, h: hh });
  }
  return out;
}

// ---------------------------------------------------------------- кого бьют враги
// Раз в 2,5–4,5 с враг решает заново. Тянет к спутнице: она ближе, она его бьёт, она рядом с молотом.
// На неё — не больше 60% врагов в бою; Санко погибла — все на спутницу. Боссы бьют только Санко
export function pickFoe(e, dt) {
  const p = W.player, A = W.allies;
  if (!A || !A.length || e.isBoss || !p) return p;
  if (e.foe && e.foe !== p && (e.foe.dead || !e.foe.ch)) e.foe = null;
  e.foeT = (e.foeT ?? rand(0, 1.5)) - dt;
  if (e.foe && e.foeT > 0) return e.foe;
  e.foeT = rand(2.5, 4.5);
  let a = null, dA = 1e9;
  for (const x of A) if (!x.dead && x.ch) { const d = e.pos.distanceTo(x.pos); if (d < dA) { dA = d; a = x; } }
  if (!a) return (e.foe = p);
  const dP = e.pos.distanceTo(p.pos);
  let w = p.dead ? 1 : 0.25;
  if (dA < dP * 0.7) w += 0.3;
  if ((e.provokedT || 0) > W.time) w += 0.35;
  if ((a.swing || W.time - (a.hammerT ?? -9) < 2) && dA < 4) w += 0.25;
  if (!p.dead && e.foe !== a) { let on = 0, aw = 0; for (const x of W.enemies) if (!x.dead && x.aware) { aw++; if (x.foe === a) on++; } if (on >= Math.ceil(aw * 0.6)) w = 0; }
  return (e.foe = Math.random() < w ? a : p);
}

// ---------------------------------------------------------------- спутница
export class Companion {
  constructor(id) {
    const D = this.def = COMPANIONS[id], A = ASSETS.companions[D.model];
    this.id = id; this.isAlly = true; this.nm = D.nm;
    this.rig = new Rig(A, { ownMaterials: true });
    this.face = null; try { this.face = attachDialogueFace(this.rig.root); } catch (e) { this.face = null; }
    this.group = new THREE.Group(); this.group.add(this.rig.root);
    this.shadow = blobShadow(0.4); this.group.add(this.shadow);
    this.bar = hpBar(D.col); this.group.add(this.bar);
    this.ring = stayRing(D.col);
    this.baz = holder(A.bazooka, 'baz'); this.ham = holder(A.hammer, 'ham');
    this.maxHp = this.hp = D.hp;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0; this.aimDir = new THREE.Vector3(0, 0, 1);
    this.dead = false; this.ch = null; this.speedNow = 0; this.rolling = false; this.reloading = false; this.slowT = 0;
    this.mode = 'follow'; this.stayAt = null; this.focus = null; this.focusT = 0;
    this.wpn = 'bazooka'; this.armed = false; this.drawT = 0; this.cd = 1; this.swingCd = 0; this.swing = null; this.swingN = 0;
    this.jump = null; this.perch = null; this.perchGoal = null; this.perchT = -9; this.perches = null; this.badPerch = new Set();
    this.kick = 0; this.calmT = 9; this.flash = 0; this.invuln = 0; this.healT = 0; this.upT = 0; this.landT = 0; this.hurtFace = 0; this.lostT = 0;
    this.path = null; this.pathT = -9; this.pathGoal = null; this.stuckT = 0; this.walking = false; this.stepT = 0;
    this.vis = []; this.visT = -9; this.side = Math.random() < 0.5 ? 1 : -1;
    this.trail = new HammerTrail();
    this.talk = 0; this.mt = -9; this.speech = null; this.barkT = -99; this.barkAt = {}; this.barkEmo = null; this.lookTarget = null;
    this.seenRooms = new WeakSet();
    this.roomT0 = 0; this.roomSaid = true; this.zoneSeen = null;
  }
  // разговор (story.js runDialogue): повернуться к Санко
  setYaw(r) { this.yaw = r; this.rig.root.rotation.y = r; this.group.position.copy(this.pos); this.rig.update(0); }
  // ---------------------------------------------------------------- реплики
  say(kind, chance = 1) {
    if (this.dead || !this.ch || W.mode !== 'play' || Math.random() > chance) return false;
    const grp = kind.startsWith('zone_') ? 'zone' : kind, now = W.time;
    if (now - this.barkT < 6 || now - (this.barkAt[grp] ?? -99) < (BARK_CD[grp] || 12)) return false;
    const text = bark((W.run && W.run.meta) || {}, this.id, kind); if (!text) return false;
    const sec = clamp(1.8 + text.length * 0.055, 2.6, 6);
    if (!(W.hooks.allyBark && W.hooks.allyBark(this.id, text, sec))) return false;
    this.barkT = now; this.barkAt[grp] = now; this.barkEmo = BARK_EMO[grp] || null;
    this.talk = Math.min(sec - 0.5, 0.5 + text.length * 0.04);
    this.speech = audio.dialogue(this.id, text, charOf(this.id).voice, 40);
    if (this.speech) this.talk = this.speech.seconds;
    this.speechTime = 0;
    return true;
  }
  // рот шевелится, пока говорит; в бою и в пути — с «бормотанием» (в диалоге его печатает окно реплики)
  mouthTick(dt, blips) {
    if (this.talk > 0) {
      this.talk -= dt; this.mt -= dt;
      if (blips && this.speech) {
        this.speechTime += dt;
        const mouth = this.speech(this.speechTime * 25, this.pos);
        if (mouth) { this.face?.setMouth(mouth); this.mt = .1; }
      }
      if (this.mt <= 0) {
        this.mt = 0.08 + Math.random() * 0.07;
        if (this.face) try { this.face.setMouth(MOUTHS[Math.floor(Math.random() * MOUTHS.length)]); } catch (e) { }
      }
    } else if (this.mt !== -9) { this.mt = -9; this.speech = null; this.barkEmo = null; if (this.face) try { this.face.setMouth('rest'); } catch (e) { } }
  }
  // разговор идёт (режим кино): стоит, слушает, говорит; оружие за спиной, полоски здоровья в кадре нет
  cineTick(dt) {
    if (!this.ch || this.dead) return;
    const R = this.rig; this.group.position.copy(this.pos); R.root.rotation.y = this.yaw; R.root.position.set(0, 0, 0);
    R.locomotion(dt, 0, 0, 0, { pose: this.talk > 0 && R.actions.Talk ? 'Talk' : undefined }); R.update(dt);
    this.armed = false; this.swing = null; this.poseWeapons(dt); this.trail.clear();
    if (this.lookTarget) R.headLook(this.lookTarget, 0.9, 1.1);
    this.mouthTick(dt, false);
    if (this.face) try { this.face.update(dt); } catch (e) { }
    this.bar.visible = false;
  }
  interruptReload() { }
  headPos() { const h = this.rig.bones.head; return h ? h.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.08, 0)) : this.pos.clone().add(new THREE.Vector3(0, 1.5, 0)); }
  chestPos() { return this.pos.clone().add(new THREE.Vector3(0, 1.0, 0)); }
  forward() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  hitbox() {
    if (this.dead || !this.ch) return null;
    return { head: this.headPos(), headR: 0.13, caps: [[this.pos.clone().setY(this.pos.y + 0.25), this.pos.clone().setY(this.pos.y + 1.15), 0.26]] };
  }
  // ---------------------------------------------------------------- урон, падение, подъём
  damage(dmg, o = {}) {
    if (this.dead || !this.ch || this.invuln > 0 || W.mode !== 'play' || W.god) return;
    if (o.source && o.source.isAlly) return;
    // 100 HP (автор 2026-12-02: пробовали 50, вернули 100); с молотом в руках урон вдвое меньше — её фишка в ближнем бою
    const d = dmg * (this.wpn === 'hammer' && this.armed ? 0.5 : 1), was = this.hp, low = this.maxHp * 0.35;
    this.hp -= d; this.flash = 0.1; this.hurtFace = 0.6; this.calmT = 0;
    if (this.hp > 0 && this.hp < low) this.say('lowhp', was >= low ? 1 : 0.2);
    if (o.point && W.fx) W.fx.sparks(o.point, 5, o.dir || null, 0xffd0e0);
    audio.syn('impact', { pos: o.point || this.chestPos(), mat: 'metal', vol: 0.45 });
    if (o.push && o.dir && !this.jump) this.knock = o.dir.clone().setY(0).multiplyScalar(o.push * 0.4);
    if (this.hp <= 0) { this.down(o); return; }
    if (d > this.maxHp * 0.1 && !this.swing && !this.jump) this.rig.play('Hit', { weight: 0.6, fadeIn: 0.04, fadeOut: 0.2 });
  }
  burn(t, dps) { if (W.room?.office) { W.room.office.water.start(); return; } this.burnT = Math.max(this.burnT || 0, t); this.burnDps = Math.max(this.burnDps || 0, dps); }
  down(o = {}) {
    this.dead = true; this.hp = 0; this.swing = null; this.jump = null; this.perch = null; this.perchGoal = null; this.path = null; this.healT = 0; this.upT = 0; this.burnT = 0;
    const back = o.dir ? (o.dir.x * Math.sin(this.yaw) + o.dir.z * Math.cos(this.yaw)) < 0 : true, clip = back ? 'DeathBack' : 'DeathFwd';
    this.rig.root.position.set(0, 0, 0); this.rig.play(clip, { hold: true, fadeIn: 0.06 }); this.rig.dead = true;
    // мёртвый скелет не смешивает позы (locomotion выходит сразу): клип падения — на полный вес сами
    const da = this.rig.actions[clip]; if (da) { for (const x of Object.values(this.rig.actions)) if (x !== da) x.setEffectiveWeight(0); da.setEffectiveWeight(1); }
    audio.syn('clank', { pos: this.chestPos(), vol: 0.8 }); audio.syn('thud', { pos: this.pos, vol: 0.7, pitch: 0.7 });
    if (W.fx) W.fx.sparks(this.chestPos(), 14);
    for (const e of W.enemies) if (e.foe === this) { e.foe = null; e.foeT = 0; }
    this.setFace('sad');
  }
  // встаёт: сама после боя (40%), от лечилки Санко (сколько вылечила, не меньше 25%), при уходе из комнаты — молча (25%)
  revive(hp = this.maxHp * 0.4, quiet = false) {
    this.dead = false; this.hp = Math.min(this.maxHp, hp); this.invuln = 1.5; this.healT = 0; this.upT = 0; this.calmT = 0;
    const R = this.rig; R.dead = false;
    // клип падения гаснет за 0,8 с: встаёт, а не выпрыгивает в стойку
    if (R.over) { R.over.hold = false; R.over.t = 10; R.over.dur = 10.8; R.over.fadeOut = 0.8; }
    if (!quiet) { audio.play('repair', { pos: this.pos, vol: 0.8 }); if (W.fx) W.fx.ring(this.pos.clone().setY(this.pos.y + 0.1), 1.6, this.def.col, 0.5); }
    this.setFace('joy');
  }
  heal(n) {
    if (this.dead) { this.revive(Math.max(n, this.maxHp * 0.25)); return; }
    this.hp = Math.min(this.maxHp, this.hp + n);
    audio.play('repair', { pos: this.pos, vol: 0.8 }); if (W.fx) W.fx.ring(this.pos.clone().setY(this.pos.y + 0.1), 1.2, 0x60ffb0, 0.4);
    this.setFace('joy');
  }
  // в комнате никого не осталось (последняя волна тоже кончилась)
  roomQuiet() {
    const R = W.room; if (!R || R.locked || R.arrivePending > 0) return false;
    return !W.enemies.some((e) => !e.dead && !e.removed);
  }
  setFace(emo) { if (!this.face || this._emo === emo) return; this._emo = emo; try { this.face.setEmotion(emo); } catch (e) { } }
  // ---------------------------------------------------------------- комната
  enterRoom(pos, yaw) {
    if (this.ch) { try { W.phys.removeCharacter(this.ch); } catch (e) { } }
    const at = spotNear(pos, yaw);
    this.ch = W.phys.character(at.x, at.y + 0.85, at.z, 0.28, 0.5, ALLY);
    this.ch.ctl.enableAutostep(0.35, 0.08, true);
    this.pos.copy(at); this.yaw = yaw; this.vel.set(0, 0, 0); this.knock = null;
    this.jump = this.swing = this.perch = this.perchGoal = this.path = this.focus = this.stayAt = null; this.perches = null; this.badPerch.clear();
    this.mode = 'follow'; this.walking = false; this.stuckT = 0; this.invuln = 1.5;
    // след молота в сцене с самого входа (невидим): шейдер соберётся при прогреве комнаты, а не на первом ударе
    W.scene.add(this.group, this.baz, this.ham, this.ring, this.trail.mesh); this.ring.visible = false; this.trail.clear();
    this.group.position.copy(this.pos); this.rig.root.rotation.y = yaw; this.group.updateMatrixWorld(true); this.rig.update(0);
    this.roomT0 = W.time; this.roomSaid = false; this.talk = 0; this.lookTarget = null;
  }
  leaveRoom() { W.scene.remove(this.group, this.baz, this.ham, this.ring, this.trail.mesh); this.ch = null; this.perches = null; }
  // ---------------------------------------------------------------- движение
  moveStep(dt, want, spd, face) {
    const acc = 1 - Math.exp(-dt * 10);
    this.vel.x += (want.x * spd - this.vel.x) * acc; this.vel.z += (want.z * spd - this.vel.z) * acc;
    if (this.knock) { this.vel.add(this.knock); this.knock.multiplyScalar(Math.exp(-dt * 8)); if (this.knock.lengthSq() < 0.01) this.knock = null; }
    const ch = this.ch; ch.vy = ch.grounded ? -1 : ch.vy - 20 * dt;
    const bx = this.pos.x, bz = this.pos.z;
    const n = W.phys.moveCharacter(ch, this.vel.x * dt, ch.vy * dt, this.vel.z * dt, ALLY);
    this.pos.set(n.x, n.y - (ch.halfH + ch.radius), n.z);
    const moved = Math.hypot(this.pos.x - bx, this.pos.z - bz);
    this.blocked = want.lengthSq() > 0.1 && moved < spd * dt * 0.25;
    this.speedNow = moved / Math.max(dt, 1e-4);
    const tgt = face ? Math.atan2(face.x - this.pos.x, face.z - this.pos.z) : this.vel.lengthSq() > 0.3 ? Math.atan2(this.vel.x, this.vel.z) : this.yaw;
    this.yaw = dampAngle(this.yaw, tgt, 10, dt);
  }
  // к точке по сетке навигации; true — дошла
  goTo(goal, dt, spd, face, tol = 0.45) {
    const N = W.nav, other = N && N.otherFloor(this.pos, goal);
    if (!other && flat(this.pos, goal) < tol) { this.path = null; this.moveStep(dt, ZERO, 0, face); return true; }
    if (!this.path || W.time - this.pathT > 0.6 || !this.pathGoal || flat(this.pathGoal, goal) > 1 || Math.abs(this.pathGoal.y - goal.y) > 1.5) {
      this.pathT = W.time; this.pathGoal = goal.clone(); this.path = (N && N.path(this.pos, goal)) || [goal.clone()];
    }
    const want = new THREE.Vector3();
    while (this.path.length) { const nx = this.path[0], dx = nx.x - this.pos.x, dz = nx.z - this.pos.z, L = Math.hypot(dx, dz); if (L < (this.path.length === 1 ? tol : 0.5)) { this.path.shift(); continue; } want.set(dx / L, 0, dz / L);
      const ra = N && N.multi && N.rampAim(this.pos, nx); if (ra) want.copy(ra);   // на марше — по середине
      break; }
    if (!this.path.length) { const dx = goal.x - this.pos.x, dz = goal.z - this.pos.z, L = Math.hypot(dx, dz); if (L > tol) want.set(dx / L, 0, dz / L); }
    this.moveStep(dt, want, spd * (this.slowT > 0 ? 0.6 : 1), face);
    this.stuckT = this.blocked ? this.stuckT + dt : Math.max(0, this.stuckT - dt);
    if (this.stuckT > 0.9) { this.path = null; }
    return false;
  }
  teleportNear() {
    const p = W.player, at = spotNear(p.pos, p.yaw, true);
    this.pos.copy(at); W.phys.placeCharacter(this.ch, at.x, at.y + 0.8, at.z); this.vel.set(0, 0, 0);
    this.path = null; this.stuckT = 0; this.perch = null; this.jump = null;
  }
  // ---------------------------------------------------------------- прыжок на возвышенность и вниз
  startJump(to, kind) {
    const a = this.pos.clone(), dh = flat(a, to), leap = kind === 'leap';
    this.jump = { a, b: to.clone(), t: 0, kind, crouch: kind === 'up' ? 0.14 : leap ? 0.1 : 0.06,
      dur: leap ? clamp(0.42 + dh * 0.05, 0.5, 0.8) : clamp(0.4 + dh * 0.05 + Math.abs(to.y - a.y) * 0.07, 0.45, 0.85),
      peak: Math.max(a.y, to.y) + (kind === 'up' ? 0.55 : leap ? 0.9 : 0.35) };
    this.vel.set(0, 0, 0); this.path = null; this.swing = null; this.knock = null;
    audio.play('dodge', { pos: a, vol: 0.55, rate: 0.9 });
  }
  jumpStep(dt) {
    const J = this.jump; J.t += dt;
    if (this.swing && this.swing.leap) { this.swing.t += dt; this.calmT = 0; }   // молот над головой, удар — к приземлению
    if (J.t < J.crouch) { this.yaw = dampAngle(this.yaw, Math.atan2(J.b.x - J.a.x, J.b.z - J.a.z), 14, dt); return; }   // присела перед толчком
    if (!J.pushed) { J.pushed = true; if (W.fx) W.fx.dust(J.a.clone().setY(J.a.y + 0.1), 6, 0x9a948a); }
    const u = clamp((J.t - J.crouch) / J.dur, 0, 1), c = 2 * J.peak - (J.a.y + J.b.y) / 2;
    this.pos.set(J.a.x + (J.b.x - J.a.x) * u, (1 - u) * (1 - u) * J.a.y + 2 * u * (1 - u) * c + u * u * J.b.y, J.a.z + (J.b.z - J.a.z) * u);
    W.phys.placeCharacter(this.ch, this.pos.x, this.pos.y + 0.8, this.pos.z);
    if (flat(J.a, J.b) > 0.2) this.yaw = dampAngle(this.yaw, Math.atan2(J.b.x - J.a.x, J.b.z - J.a.z), 12, dt);
    if (u >= 1) {
      this.jump = null; this.ch.vy = 0; this.landT = J.kind === 'leap' ? 0.35 : 0.25;
      audio.play(['fs1', 'fs3', 'fs5'], { pos: this.pos, vol: 0.7 }); audio.syn('thud', { pos: this.pos, vol: 0.5 });
      if (W.fx) W.fx.dust(this.pos.clone().setY(this.pos.y + 0.1), 8, 0x9a948a);
      if (J.kind === 'leap') this.leapHit();
      else if (J.kind === 'up') this.say('perch', 0.55);
    }
  }
  // ---------------------------------------------------------------- прыжок с молотом с возвышенности
  // Враг в радиусе leap.r от неё (по земле, не летает): приземлиться перед ним, по дуге — ничего не мешает. Иначе — false
  tryLeap(e) {
    const L = this.def.leap, N = W.nav; if (!L || !N || !e || e.dead) return false;
    const d = flat(e.pos, this.pos); if (d > L.r || d < 1) return false;
    const dir = e.pos.clone().sub(this.pos).setY(0).normalize(), top = this.pos.y;
    let at = null;
    for (const off of [0.9, 1.3, 0.55, 1.7]) {
      const q = e.pos.clone().addScaledVector(dir, -off), [i, j] = N.cell(q.x, q.z); if (!N.ok(i, j)) continue;
      const g = W.phys.ray(new THREE.Vector3(q.x, top + 0.5, q.z), DOWN, top + 4, GROUPS.rayMove); if (!g || g.point.y > top - 0.4 || badHit(g)) continue;
      q.y = g.point.y; at = q; break;
    }
    if (!at) return false;
    const mid = this.pos.clone().lerp(at, 0.5).setY(Math.max(top, at.y) + 1.6);
    if (!W.phys.los(this.pos.clone().setY(top + 1.3), mid, GROUPS.rayMove) || !W.phys.los(mid, at.clone().setY(at.y + 1.1), GROUPS.rayMove)) return false;
    this.perch = null; this.perchGoal = null; this.wpn = 'hammer'; this.armed = true; this.drawT = 0;
    this.startJump(at, 'leap');
    // удар идёт по кадрам молота «сверху»: замах — весь полёт, удар — в последние 0,1 с, попадание — при приземлении (leapHit)
    const J = this.jump, tot = J.crouch + J.dur;
    this.swing = { kind: 'slam', t: 0, w: Math.max(0.2, tot - 0.1), s: 0.1, r: 0.34, hit: true, leap: true, tgt: e };
    this.swingCd = this.def.hammer.cd; this.hammerT = W.time;
    audio.syn('swoosh', { pos: this.pos, vol: 0.8, pitch: 0.8 });
    this.say('melee', 0.9);
    return true;
  }
  // приземлилась: удар по площади — рядом полный урон, к краю 60%; оглушает (боссов — нет), отбрасывает
  leapHit() {
    const L = this.def.leap, c = this.pos.clone(); let any = false;
    this.ham.updateMatrixWorld(true);
    const head = this.ham.localToWorld(new THREE.Vector3(0, 0.73, 0)).setY(c.y + 0.1);
    for (const e of W.enemies) {
      if (e.dead || !e.hitbox || !e.hitbox()) continue;
      const to = e.pos.clone().sub(c).setY(0), d = to.length();
      if (d > L.area + (e.isBoss ? 0.9 : 0) || Math.abs((e.pos.y || 0) - c.y) > (e.def && e.def.fly ? 1.8 : 1.4)) continue;
      const k = d < 1.2 ? 1 : 1 - 0.4 * clamp((d - 1.2) / Math.max(0.1, L.area - 1.2), 0, 1);
      const dir = d > 0.3 ? to.normalize().setY(0.35).normalize() : this.forward().setY(0.35).normalize();
      e.damage(L.dmg * zmul() * k, { dir, point: e.chestPos ? e.chestPos() : head, source: this, kind: 'melee', melee: true, push: L.push * k });
      if (!e.dead && !e.isBoss) e.stun = Math.max(e.stun || 0, L.stun);
      if (!e.dead) e.provokedT = W.time + 3;
      any = true;
    }
    if (W.fx) { W.fx.dust(head, 22, 0x9a948a); W.fx.ring(head.clone().setY(c.y + 0.05), L.area, 0xffd0e0, 0.4); W.fx.ring(head.clone().setY(c.y + 0.06), L.area * 0.55, this.def.col, 0.3); W.fx.chips(head, UP, 0x8a8478, 10); }
    W.shake = Math.max(W.shake, 0.32); emit('noise', c, 18);
    audio.syn('thud', { pos: head, vol: 1, pitch: 0.55 }); audio.syn('concrete', { pos: head, vol: 0.8 });
    if (any) { W.hitstop = Math.max(W.hitstop, 0.07); audio.play(['foot_h1', 'foot_h2', 'foot_h3'], { pos: head, vol: 0.8 }); audio.syn('metal', { pos: head, vol: 1, pitch: 0.6 }); if (W.fx) W.fx.sparks(head.clone().setY(c.y + 0.4), 14, UP, 0xffe0f0); }
    W.phys.pushAt && W.phys.pushAt(head, UP, 6, L.area);
  }
  onPerch() { return !!this.perch && !this.jump && this.pos.y > this.perch.L.y + 0.6; }
  // где приземлиться: свободная клетка у подножия, ближе к нужному месту
  landSpot(toward) {
    const N = W.nav, c = this.pos; let best = null, bs = 1e9;
    for (let k = 0; k < 16; k++) {
      const a = k / 16 * Math.PI * 2;
      for (const r of [1.6, 2.2, 2.8]) {
        const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, [i, j] = N.cell(x, z); if (!N.ok(i, j)) continue;
        const g = W.phys.ray(new THREE.Vector3(x, c.y + 0.5, z), DOWN, c.y + 4, GROUPS.rayMove); if (!g || g.point.y > c.y - 0.5) continue;
        if (!W.phys.los(new THREE.Vector3(c.x, c.y + 1.2, c.z), new THREE.Vector3(x, c.y + 1.2, z), GROUPS.rayMove)) continue;
        const s = Math.hypot(x - toward.x, z - toward.z); if (s < bs) { bs = s; best = new THREE.Vector3(x, g.point.y, z); }
      }
    }
    return best || (this.perch ? this.perch.L.clone() : null);
  }
  jumpDown(toward) {
    const at = this.landSpot(toward); this.perch = null;
    if (at) this.startJump(at, 'down');
  }
  findPerch(foes) {
    if (!this.perches) this.perches = scanPerches(this.def.perchMax);
    const P = this.perches; if (!P.length) return null;
    const S = W.player.pos, near = foes.slice(0, 8), cand = [];
    for (const q of P) {
      if (this.badPerch.has(q)) continue;
      const ds = flat(q.p, S), dk = flat(q.L, this.pos); if (ds < 2 || ds > 14 || dk > 20) continue;
      if (near.some((e) => flat(e.pos, q.p) < 3.2)) continue;   // не прыгать врагам под нос
      if (q.cover == null) q.cover = coveredAbove(q.p);
      if (q.cover) continue;
      cand.push([q, q.h * 1.2 - dk * 0.25 - Math.abs(ds - 6) * 0.3]);
    }
    cand.sort((a, b) => b[1] - a[1]);
    let best = null, bs = -1e9;
    for (const [q, s0] of cand.slice(0, 12)) {
      const eye = q.p.clone().setY(q.p.y + 1.5); let vis = 0;
      for (const e of near) if (W.phys.los(eye, e.chestPos(), GROUPS.rayWorld)) vis++;
      if (!vis) continue;
      const s = s0 + vis * 3; if (s > bs) { bs = s; best = q; }
    }
    if (best && flat(best.L, this.pos) > 1 && !(W.nav && W.nav.path(this.pos, best.L))) { this.badPerch.add(best); return null; }
    return best;
  }
  // ---------------------------------------------------------------- оружие
  wantWpn(w) {
    if (this.wpn === w && this.armed) return;
    if (w === 'hammer') this.say('melee', 0.5);
    this.wpn = w; this.armed = true; this.drawT = 0.3;
    audio.syn('metal', { pos: this.pos, vol: 0.35, pitch: w === 'hammer' ? 0.8 : 1.3 });
  }
  muzzle() { this.baz.updateMatrixWorld(true); return this.baz.localToWorld(new THREE.Vector3(0, 0.144, 0.62)); }
  // скорость цели — по её смещению (у врагов vel не всегда честный), сглаженно
  track(t, dt) {
    const k = this.tk;
    if (!k || k.e !== t) { this.tk = { e: t, p: t.pos.clone(), v: new THREE.Vector3() }; return; }
    if (dt > 0) { const v = t.pos.clone().sub(k.p).divideScalar(dt); if (v.length() < 14) k.v.lerp(v, Math.min(1, dt * 6)); }
    k.p.copy(t.pos);
  }
  // упреждение на время полёта ракеты; наземным — в ноги (по земле рядом достанет взрыв)
  leadPoint(t) {
    const Rk = this.def.rocket, fly = t.def && t.def.fly;
    const p = fly ? t.chestPos() : t.pos.clone().setY(t.pos.y + 0.45);
    const v = this.tk && this.tk.e === t ? this.tk.v : null;
    if (v) p.addScaledVector(v.clone().setY(0), Math.min(1.2, flat(p, this.pos) / Rk.speed) * 0.9);
    return p;
  }
  tryFire(t) {
    const Rk = this.def.rocket;
    if (this.cd > 0 || this.drawT > 0 || this.wpn !== 'bazooka' || this.jump) return false;
    const aim = this.leadPoint(t);
    const d = flat(aim, this.pos); if (d < Rk.min || d > Rk.range) return false;
    if (flat(t.pos, W.player.pos) < 2.2) return false;   // вплотную к Санко — это дело молота
    if (Math.abs(angDiff(this.yaw, Math.atan2(aim.x - this.pos.x, aim.z - this.pos.z))) > 0.3) return false;
    const m = this.muzzle(); if (!W.phys.los(m, aim, GROUPS.rayWorld)) return false;
    spawnProjectile('rocket', m, aim.clone().sub(m).normalize(), { team: 'ally', dmg: Rk.dmg * zmul(), speed: Rk.speed, source: this, areaMul: Rk.area, col: this.def.col });
    this.cd = Rk.cd * rand(0.9, 1.15); this.kick = 1;
    audio.play('rocketshot', { pos: m, vol: 0.85 }); emit('noise', m, 25);
    if (W.fx) { W.fx.smoke(m, 5, 0x9a8a90); W.fx.flash(m, 0.5, 0.06, 0xffa0c0); W.fx.smoke(this.baz.localToWorld(new THREE.Vector3(0, 0.144, -0.45)), 5, 0x8a8a8a); }
    return true;
  }
  startSwing(e) {
    const kind = this.swingN++ % 2 ? 'side' : 'slam';
    this.swing = { kind, t: 0, hit: false, tgt: e, ...SWING[kind] };
    this.swingCd = this.def.hammer.cd; this.hammerT = W.time;
    audio.syn('swoosh', { pos: this.pos, vol: 0.7 });
  }
  swingHit(kind) {
    const H = this.def.hammer, f = this.forward(); let any = false;
    this.ham.updateMatrixWorld(true);
    const head = this.ham.localToWorld(new THREE.Vector3(0, 0.73, 0));
    for (const e of W.enemies) {
      if (e.dead || !e.hitbox || !e.hitbox()) continue;
      const to = e.pos.clone().sub(this.pos).setY(0), d = to.length();
      if (d > H.reach + (e.isBoss ? 1.1 : 0.5) || Math.abs((e.pos.y || 0) - this.pos.y) > (e.def && e.def.fly ? 1.4 : 1.6)) continue;
      if (d > 0.3 && to.normalize().dot(f) < (kind === 'side' ? -0.1 : 0.35)) continue;
      const dir = d > 0.3 ? to.clone().setY(0.25).normalize() : f.clone();
      e.damage(H.dmg * zmul() * (kind === 'slam' ? 1.15 : 1), { dir, point: e.chestPos ? e.chestPos() : head, source: this, kind: 'melee', melee: true, push: H.push });
      if (!e.dead && !e.isBoss) e.stun = Math.max(e.stun || 0, H.stun);
      any = true;
    }
    if (kind === 'slam') { if (W.fx) { W.fx.dust(head.clone().setY(this.pos.y + 0.1), 14, 0x9a948a); W.fx.ring(head.clone().setY(this.pos.y + 0.05), 1.4, 0xffd0e0, 0.3); } W.shake = Math.max(W.shake, 0.18); audio.syn('thud', { pos: head, vol: 0.8, pitch: 0.7 }); }
    if (any) { W.hitstop = Math.max(W.hitstop, 0.05); audio.play(['foot_h1', 'foot_h2', 'foot_h3'], { pos: head, vol: 0.75 }); audio.syn('metal', { pos: head, vol: 0.9, pitch: 0.7 }); audio.syn('clank', { pos: head, vol: 0.6 }); if (W.fx) W.fx.sparks(head, 10, f, 0xffe0f0); }
    W.phys.pushAt && W.phys.pushAt(head, f, 4, 1.4);
  }
  // ---------------------------------------------------------------- решения
  threats() {
    const out = [];
    for (const e of W.enemies) {
      if (e.dead || e.removed || !e.hitbox || !(e.aware || e.isBoss)) continue;
      if (e.arrive && e.arrive.t < 0) continue;
      if (flat(e.pos, this.pos) > 34) continue;
      out.push(e);
    }
    out.sort((a, b) => flat(a.pos, this.pos) - flat(b.pos, this.pos));
    return out;
  }
  // кого видно с её места (глаза; раз в 0,25 с)
  visible(foes) {
    if (W.time - this.visT < 0.25) return this.vis;
    this.visT = W.time; const eye = this.pos.clone().setY(this.pos.y + 1.5);
    this.vis = foes.slice(0, 8).filter((e) => W.phys.los(eye, e.chestPos(), GROUPS.rayWorld));
    return this.vis;
  }
  pickTarget(foes) {
    const vis = this.visible(foes); if (!vis.length) return null;
    if (this.focus && vis.includes(this.focus)) return this.focus;
    const S = W.player.pos;
    return vis.slice().sort((a, b) => flat(a.pos, S) * 0.7 + flat(a.pos, this.pos) * 0.3 - (flat(b.pos, S) * 0.7 + flat(b.pos, this.pos) * 0.3))[0];
  }
  update(dt) {
    if (!this.ch) return;
    this.invuln -= dt; this.flash -= dt; this.cd -= dt; this.swingCd -= dt; this.drawT -= dt; this.landT -= dt; this.slowT -= dt; this.hurtFace -= dt;
    this.kick = Math.max(0, this.kick - dt * 5);
    if (this.burnT > 0 && !this.dead) { this.burnT -= dt; this.hp -= this.burnDps * dt * 0.7; if (W.fx && Math.random() < 0.4) W.fx.fire(this.chestPos(), 1); if (this.hp <= 0) this.down({}); }
    if (this.dead) {
      this.upT = this.roomQuiet() ? this.upT + dt : 0;
      if (this.upT > 1.2) this.revive(); else { this.downTick(dt); return; }
    }
    if (this.focus && (this.focus.dead || W.time > this.focusT)) this.focus = null;
    if (this.perch && !this.jump && this.pos.y < this.perch.L.y + 0.4 && W.time - (this.perch.t || 0) > 1) this.perch = null;   // сбили вниз
    const wasD = this.dancing; this.dancing = false;
    if(this.hackT>0){
      this.hackT=Math.max(0,this.hackT-dt);
      this.swing=null;this.trail.clear();this.armed=false;
      this.vel.set(0,0,0);
      this.rig.locomotion(dt,0,0,0,{pose:'Idle'});
      this.downTick(dt);
      this.rig.bones.head.rotation.x=.38;
      if(Math.random()<dt*6)W.fx?.sparks(this.headPos(),2);
      return;
    }
    if (this.jump) this.jumpStep(dt);
    else if (this.swing) this.swingStep(dt);
    else {
      const foes = this.threats(), g = this.guardTarget(foes);
      if (g) this.guardMode(g, dt);
      else if (foes.length) this.fightMode(foes, dt);
      else if (W.player && W.player.dancing && this.mode !== 'stay' && !this.onPerch()) this.danceMode(dt);
      else this.followMode(dt);
    }
    if (wasD && !this.dancing) this.danceOut = 0.3;
    this.aimDir.copy(this.forward());
    this.animate(dt);
    this.trail.update();
    if (this.swing && this.swing.t >= this.swing.w + this.swing.s + this.swing.r) this.swing = null;
  }
  // удар молотом идёт до конца, даже если цель уже упала. На замахе и ударе — рывок за целью (собаки отскакивают после укуса)
  swingStep(dt) {
    const S = this.swing; S.t += dt; this.calmT = 0;
    if (this.wpn !== 'hammer') { this.wpn = 'hammer'; this.armed = true; }
    const T = S.tgt && !S.tgt.dead ? S.tgt : null, d = T ? flat(T.pos, this.pos) : 9;
    const go = T && S.t < S.w + S.s && d > 1.15;
    this.moveStep(dt, go ? T.pos.clone().sub(this.pos).setY(0).normalize() : ZERO, go ? clamp((d - 1.0) * 7, 2, 8) : 0, T ? T.pos : null);
  }
  // враг у Санко (ближе guardR) или вплотную к самой Канне. В «стой здесь» — только себя
  guardTarget(foes) {
    const S = W.player.pos, R = this.def.guardR; let best = null, bd = 1e9;
    for (const e of foes) {
      if (e.isNest || (e.def && (e.def.fly || e.def.stationary))) continue;
      // враг этажом ниже под Санко ей не угрожает: не прыгать на него с молотом, а идти к ней
      const N = W.nav, ds = N && N.otherFloor(e.pos, S) ? 1e9 : flat(e.pos, S), dk = N && N.otherFloor(e.pos, this.pos) ? 1e9 : flat(e.pos, this.pos);
      const near = this.mode === 'stay' ? dk < 2.5 : ds < R || dk < 2.0 || (e === this.focus && dk < 3);
      if (!near) continue;
      const s = Math.min(ds, dk * 1.3); if (s < bd) { bd = s; best = e; }
    }
    return best;
  }
  guardMode(e, dt) {
    // с возвышенности: враг в 6 м — прыжок с молотом прямо на него; не дотянуться — спрыгнуть и бежать драться
    if (this.onPerch()) { this.calmT = 0; this.perchGoal = null; if (!this.tryLeap(e)) { this.wantWpn('hammer'); this.jumpDown(e.pos); } return; }
    this.wantWpn('hammer'); this.calmT = 0; this.perchGoal = null;
    const d = flat(e.pos, this.pos);
    if (d < this.def.hammer.reach * 1.1 && this.swingCd <= 0 && this.drawT <= 0) { this.startSwing(e); this.moveStep(dt, ZERO, 0, e.pos); return; }
    if (d > 1.2) this.goTo(e.pos, dt, d > 4 ? 8.5 : 6.5, d < 4 ? e.pos : null, 1.0);
    else this.moveStep(dt, ZERO, 0, e.pos);
  }
  fightMode(foes, dt) {
    this.wantWpn('bazooka'); this.calmT = 0;
    const tgt = this.pickTarget(foes), S = W.player.pos;
    if (tgt) this.track(tgt, dt);
    const aimP = tgt ? this.leadPoint(tgt) : null;
    // на возвышенности: стоит и стреляет; Санко ушла далеко или никого не видно 3 с — вниз
    if (this.onPerch()) {
      this.moveStep(dt, ZERO, 0, aimP);
      if (tgt) { this.lostT = 0; this.tryFire(tgt); } else this.lostT += dt;
      if (flat(S, this.pos) > 15 || this.lostT > 3) this.jumpDown(S);
      return;
    }
    // ищет возвышенность (раз в 1,2 с); нашла — бежит к месту толчка и прыгает
    if (this.mode !== 'stay' && !this.perchGoal && W.time - this.perchT > 1.2) { this.perchT = W.time; this.perchGoal = this.findPerch(foes); this.perchGoalT = W.time; }
    if (this.perchGoal) {
      const q = this.perchGoal;
      if (flat(q.L, this.pos) < 0.6) { this.perchGoal = null; this.perch = q; q.t = W.time; this.startJump(q.p, 'up'); return; }
      if (W.time - this.perchGoalT > 6 || flat(q.p, S) > 16) { this.badPerch.add(q); this.perchGoal = null; }
      else { this.goTo(q.L, dt, 6.2, null, 0.4); return; }
    }
    // с земли: держится у Санко (в «стой здесь» — на своём месте), стреляет
    const home = this.mode === 'stay' ? this.stayAt : null;
    if (home && flat(home, this.pos) > 0.8) { this.goTo(home, dt, 5.5, aimP); return; }
    // Санко на другом этаже — к ней по лестнице; на самой лестнице или у входа на неё не стоит (пробка)
    const stairs = W.nav && W.nav.multi && (W.nav.otherFloor(S, this.pos) || W.nav.nearLinkEnd(this.pos));
    if (!home && (flat(S, this.pos) > 9 || (!tgt && flat(S, this.pos) > 4) || stairs)) { this.goTo(this.followGoal(), dt, 6, aimP); return; }
    this.moveStep(dt, ZERO, 0, aimP);
    if (tgt) this.tryFire(tgt);
  }
  // за плечом Санко: 2,2 м позади и 1,3 м сбоку (сторона своя)
  followGoal() {
    const p = W.player, f = p.forward(), r = new THREE.Vector3(-f.z, 0, f.x);
    for (const s of [this.side, -this.side]) {
      const g = p.pos.clone().addScaledVector(f, -2.2).addScaledVector(r, 1.3 * s);
      if (W.nav && (!W.nav.okAt(g) || (W.nav.multi && W.nav.nearLinkEnd(g)))) continue;
      return g;
    }
    return p.pos.clone();
  }
  followMode(dt) {
    this.calmT += dt; if (this.calmT > 2.5) this.armed = false;
    this.perchGoal = null;
    // осматривается: через пару секунд в новой комнате, если не дерутся. В первой комнате зоны — почти всегда.
    // Пока на экране титр зоны («ОСТАВЛЕННОЕ МЕТРО») и секунду после — ждёт, чтобы не говорить поверх него
    if (titleEl && titleEl.classList.contains('on')) this.titleT = W.time;
    if (!this.roomSaid && W.time - this.roomT0 > 2.5 && W.time - (this.titleT ?? -9) > 1.2 && this.calmT > 1.5 && W.zoneId) {
      const cell = W.room.cell;
      const kind = 'room_' + (W.room.point?.id || (W.room.barman ? 'club' : cell.type));
      if (charOf(this.id).barks?.[kind]?.length) {
        // Не терять реплику из-за рации или недавнего боя.
        this.roomSaid = this.seenRooms.has(cell) || this.say(kind);
        if (this.roomSaid) this.seenRooms.add(cell);
        else this.roomT0 = W.time - 2;
      } else {
        this.roomSaid = true;
        const first = this.zoneSeen !== W.zoneId; this.zoneSeen = W.zoneId;
        this.say('zone_' + W.zoneId, first ? 0.9 : 0.3);
      }
    }
    if (this.onPerch()) { this.jumpDown(W.player.pos); return; }
    // Санко на другом этаже — «далеко», даже если прямо над головой: идёт к ней по лестнице
    const p = W.player, d = flat(p.pos, this.pos) + (W.nav && W.nav.otherFloor(p.pos, this.pos) ? 6 : 0);
    if (this.mode === 'stay') { if (flat(this.stayAt, this.pos) > 0.6) this.goTo(this.stayAt, dt, 4); else this.moveStep(dt, ZERO, 0, d < 8 ? p.pos : null); return; }
    if (d > 24 || (this.stuckT > 3 && d > 5)) { this.teleportNear(); return; }
    // идёт, когда Санко отошла на 4,5 м; останавливается у точки за плечом
    if (!this.walking && d > 4.5) this.walking = true;
    if (this.walking) {
      const done = this.goTo(this.followGoal(), dt, d > 9 ? 7.6 : d > 5.5 ? 5.4 : 3.0, null, 0.6);
      if (done || d < 2.4) this.walking = false;
    } else {
      // стоит. Санко смотрит в её сторону — повернётся к Санко (раньше смотрела туда же, куда Санко, и отворачивалась);
      // иначе смотрит, куда Санко. Поворот с мёртвой зоной: за каждым движением мыши не крутится
      let face = null;
      if (d < 6) {
        const f = p.forward(), toK = this.pos.clone().sub(p.pos).setY(0).normalize();
        const at = f.dot(toK) > 0.3 ? p.pos : p.pos.clone().addScaledVector(f, 3);
        const dy = Math.abs(angDiff(this.yaw, Math.atan2(at.x - this.pos.x, at.z - this.pos.z)));
        if (dy > 0.9) this.turning = true; else if (dy < 0.12) this.turning = false;
        if (this.turning) face = at;
      }
      this.moveStep(dt, ZERO, 0, face);
    }
  }
  // клуб (автор 2026-12-09): Санко танцует — подходит к ней спереди сбоку, встаёт лицом к ней и танцует в тот же такт
  danceSpot() {
    // от направления на камеру, а не от взгляда Санко: Санко доворачивается к ней, и место не уезжало бы по кругу
    const p = W.player, c = p.camPos || W.camera.position, f = new THREE.Vector3(c.x - p.pos.x, 0, c.z - p.pos.z).normalize();
    for (const k of [this.side || 1, -(this.side || 1)]) {
      const a = 0.95 * k, g = p.pos.clone().add(new THREE.Vector3(f.x * Math.cos(a) - f.z * Math.sin(a), 0, f.x * Math.sin(a) + f.z * Math.cos(a)).multiplyScalar(1.15));
      if (!W.nav || W.nav.okAt(g)) return g;
    }
    return null;
  }
  danceMode(dt) {
    this.calmT += dt; if (this.calmT > 2.5) this.armed = false;
    const p = W.player, g = this.danceSpot(); if (!g) { this.followMode(dt); return; }
    if (flat(g, this.pos) > 0.4 && !this.danceAt) { this.goTo(g, dt, 3.0, null, 0.3); return; }
    this.danceAt = flat(g, this.pos) < 1.2;   // пришла — танцует, пока Санко не уйдёт дальше
    if (!this.danceAt) return;
    this.moveStep(dt, ZERO, 0, p.pos);
    this.dancing = true;
  }
  downTick(dt) {
    const ch = this.ch; ch.vy = ch.grounded ? -1 : ch.vy - 20 * dt;
    const n = W.phys.moveCharacter(ch, 0, ch.vy * dt, 0, ALLY); this.pos.set(n.x, n.y - (ch.halfH + ch.radius), n.z);
    this.group.position.copy(this.pos); this.rig.update(dt);
    this.armed = false; this.poseWeapons(dt); this.trail.update();
    this.barTick(); this.talk = 0; this.mouthTick(dt, false);
    if (this.face) try { this.face.update(dt); } catch (e) { }
  }
  // ---------------------------------------------------------------- поза
  animate(dt) {
    const R = this.rig; this.group.position.copy(this.pos); R.root.rotation.y = this.yaw; R.root.position.set(0, 0, 0);
    const J = this.jump, fall = !!J && J.t >= J.crouch;
    const f = this.forward(), r = new THREE.Vector3(-f.z, 0, f.x), sp = Math.hypot(this.vel.x, this.vel.z);
    R.locomotion(dt, (this.vel.x * f.x + this.vel.z * f.z) / 5, (this.vel.x * r.x + this.vel.z * r.z) / 5, sp, { runSpeed: 5, sprint: sp > 6.8, fall });
    R.update(dt);
    // присед: перед толчком и после приземления
    const ck = J && !fall ? clamp(J.t / J.crouch, 0, 1) : this.landT > 0 ? this.landT / 0.25 : 0;
    if (ck > 0) {
      const ax = new THREE.Vector3(1, 0, 0).applyAxisAngle(UP, this.yaw);
      for (const s of ['L', 'R']) { R.bend('thigh' + s, ax, -0.75 * ck); R.bend('shin' + s, ax, 1.4 * ck); }
      R.root.position.y = -0.2 * ck; R.root.updateMatrixWorld(true);
    }
    this.poseWeapons(dt);
    // танец (danceMode): слой life.js поверх Idle; кончился — гаснет за 0,3 с
    if (this.dancing || this.danceOut > 0) {
      if (!this.life) { this.life = new Life(R, { role: 'hero' }); this.lifeRestore = R.restore; }
      R.restore = this.lifeRestore; this.danceOut = (this.danceOut || 0) - dt;
      this.life.update(dt, { still: this.dancing, work: true, dance: this.dancing, quick: !this.dancing, beat: W.clubBeat, energy: W.clubEnergy });
      R.root.position.y += this.life.hop - this.life.drop;
      if (!this.dancing && this.danceOut <= 0) R.restore = null;
    }
    if (!this.dancing) this.danceAt = false;
    const look = this.swing && this.swing.tgt && !this.swing.tgt.dead ? this.swing.tgt.chestPos() : this.armed && this.vis[0] && !this.vis[0].dead ? this.vis[0].chestPos() : W.player && flat(W.player.pos, this.pos) < 7 ? W.player.headPos() : null;
    if (look) R.headLook(look, 0.65);
    // лицо: в бою злая, с молотом — тем более; ранили — морщится; говорит реплику — с её настроением
    this.setFace(this.hurtFace > 0 || this.swing ? 'angry' : this.talk > 0 && this.barkEmo ? this.barkEmo : this.armed ? 'angry' : 'neutral');
    this.mouthTick(dt, true);
    if (this.face) try { this.face.update(dt); } catch (e) { }
    if (this.flash > 0 !== this._fl) { this._fl = this.flash > 0; R.root.traverse((o) => { if (o.isMesh && o.material && o.material.emissive) o.material.emissive.setHex(this._fl ? 0x604050 : 0x000000); }); }
    this.barTick();
    // шаги
    if (!J && sp > 1) { this.stepT -= dt * sp * 0.6; if (this.stepT <= 0) { this.stepT = 1; audio.play(['fs1', 'fs2', 'fs3', 'fs4', 'fs5', 'fs6'], { pos: this.pos, vol: 0.3, rate: 1.15 }); } }
    // кольцо «стой здесь»
    this.ring.visible = this.mode === 'stay' && !!this.stayAt;
    if (this.ring.visible) { this.ring.position.set(this.stayAt.x, this.stayAt.y + 0.04, this.stayAt.z); this.ring.material.opacity = 0.5 + Math.sin(W.time * 3) * 0.2; }
  }
  barTick() {
    const b = this.bar, show = this.dead || this.hp < this.maxHp - 0.5;
    b.visible = show; if (!show) return;
    // держит E с лечилкой — полоса белая, это ход лечения; иначе здоровье (лежит — пустая)
    const hl = this.healT > 0, fg = b.userData.fg, k = hl ? clamp(this.healT / HEAL_HOLD, 0, 1) : this.dead ? 0 : clamp(this.hp / this.maxHp, 0, 1);
    fg.scale.x = Math.max(0.001, k); fg.material.color.setHex(hl ? 0xffffff : this.def.col);
    if (W.camera) b.quaternion.copy(W.camera.quaternion);
    b.position.y = this.dead ? 0.7 : 2.02;
  }
  // оружие: в руках то, что нужно сейчас, второе — за спиной
  poseWeapons() {
    const R = this.rig, f = this.forward(), rt = new THREE.Vector3(-f.z, 0, f.x);
    const chest = R.bones.chest ? R.bones.chest.getWorldPosition(new THREE.Vector3()) : this.pos.clone().setY(this.pos.y + 1.25);
    const inHand = this.armed && !this.dead && (!this.jump || this.jump.kind === 'leap') && this.drawT <= 0.15;
    const back = (obj, X, Y, Z, at) => { obj.position.copy(at); obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)); obj.updateMatrixWorld(true); };
    // за спиной: базука наискось дулом над левым плечом, молот бойком над правым
    if (!(inHand && this.wpn === 'bazooka')) {
      const Z = UP.clone().multiplyScalar(0.75).addScaledVector(rt, -0.65).normalize(), Y = f.clone().negate(), X = new THREE.Vector3().crossVectors(Y, Z);
      back(this.baz, X, Y, Z, chest.clone().addScaledVector(f, -0.1).addScaledVector(UP, -0.05));
    }
    if (!(inHand && this.wpn === 'hammer')) {
      const Y = UP.clone().multiplyScalar(0.8).addScaledVector(rt, 0.6).normalize(), X = new THREE.Vector3().crossVectors(Y, f).normalize(), Z = new THREE.Vector3().crossVectors(X, Y);
      back(this.ham, X, Y, Z, chest.clone().addScaledVector(f, -0.19).addScaledVector(UP, -0.38).addScaledVector(rt, -0.12));
    }
    if (!inHand || this.wpn !== 'hammer') this.trail.sample(this.ham, false);
    if (!inHand) return;
    const sL = R.bones.upperarmL, sR = R.bones.upperarmR; if (!sL || !sR) return;
    if (this.wpn === 'bazooka') this.poseBazooka(f, rt);
    else this.poseHammer(f, rt);
  }
  // базука на правом плече: ствол на цель, правая — на рукояти, левая — под стволом спереди. Отдача — назад вдоль ствола
  poseBazooka(f, rt) {
    const R = this.rig, t = this.vis[0] && !this.vis[0].dead ? this.vis[0].chestPos() : this.pos.clone().addScaledVector(f, 8).setY(this.pos.y + (this.speedNow > 1 ? 0.6 : 1.1));
    const sh0 = R.bones.upperarmR.getWorldPosition(new THREE.Vector3());
    const pitch = clamp(Math.atan2(t.y - sh0.y, Math.max(0.5, flat(t, sh0))), -0.7, 0.6);
    R.aimSpine(pitch * 0.55, 0, 1);
    const S = R.bones.upperarmR.getWorldPosition(new THREE.Vector3()).addScaledVector(UP, 0.13).addScaledVector(rt, 0.03);
    const Z = t.clone().sub(S).normalize(), Y = UP.clone().addScaledVector(Z, -UP.dot(Z)).normalize(), X = new THREE.Vector3().crossVectors(Y, Z);
    const o = S.clone().addScaledVector(Y, -0.15).addScaledVector(Z, 0.24 - 0.09 * this.kick);
    this.baz.position.copy(o); this.baz.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)); this.baz.updateMatrixWorld(true);
    const down = UP.clone().negate();
    const shR = R.bones.upperarmR.getWorldPosition(new THREE.Vector3()), shL = R.bones.upperarmL.getWorldPosition(new THREE.Vector3());
    R.armIK('R', o.clone().addScaledVector(Y, -0.05), shR.clone().addScaledVector(down, 0.6).addScaledVector(rt, 0.35).addScaledVector(f, -0.1), 1);
    R.armIK('L', this.baz.localToWorld(new THREE.Vector3(0, 0.03, 0.34)), shL.clone().addScaledVector(down, 0.6).addScaledVector(rt, -0.4), 1);
  }
  // молот двумя руками: стойка или удар по кадрам HK (рукоять — интерполяция, поворот — slerp)
  poseHammer(f, rt) {
    const R = this.rig, S = this.swing;
    const body = (a) => this.pos.clone().addScaledVector(rt, a[0]).addScaledVector(UP, a[1]).addScaledVector(f, a[2]);
    const dirB = (a) => new THREE.Vector3().addScaledVector(rt, a[0]).addScaledVector(UP, a[1]).addScaledVector(f, a[2]).normalize();
    const quatOf = (k) => { const Y = dirB(k.d), F = dirB(k.f), Fx = F.addScaledVector(Y, -F.dot(Y)).normalize(), X = Fx.negate(), Z = new THREE.Vector3().crossVectors(X, Y); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)); };
    let a = HK.guard, b = HK.guard, u = 0, pitch = 0, yaw = 0;
    if (S) {
      const K = S.kind === 'slam' ? [HK.slamW, HK.slamT, HK.slamS] : [HK.sideW, HK.sideT, HK.sideS], t = S.t, h = S.s / 2;
      if (t < S.w) { a = HK.guard; b = K[0]; u = ease(t / S.w); }
      else if (t < S.w + h) { a = K[0]; b = K[1]; u = easeIn((t - S.w) / h); }
      else if (t < S.w + S.s) { a = K[1]; b = K[2]; u = (t - S.w - h) / h; }
      else { a = K[2]; b = HK.guard; u = ease(clamp((t - S.w - S.s) / S.r, 0, 1)); }
      const imp = clamp(1 - Math.abs(t - S.w - S.s) / 0.25, 0, 1);
      if (S.kind === 'slam') pitch = -0.4 * imp + 0.15 * clamp(1 - Math.abs(t - S.w) / S.w, 0, 1);
      else yaw = t < S.w + S.s ? 0.5 * ease(clamp(t / S.w, 0, 1)) - 1.0 * clamp((t - S.w) / S.s, 0, 1) : -0.5 * (1 - u);
    }
    if (pitch || yaw) R.aimSpine(pitch, yaw, 1);
    this.ham.position.copy(body(a.g).lerp(body(b.g), u));
    this.ham.quaternion.copy(quatOf(a).slerp(quatOf(b), u)); this.ham.updateMatrixWorld(true);
    const down = UP.clone().negate();
    const shR = R.bones.upperarmR.getWorldPosition(new THREE.Vector3()), shL = R.bones.upperarmL.getWorldPosition(new THREE.Vector3());
    R.armIK('R', this.ham.localToWorld(new THREE.Vector3(0, -0.07, 0)), shR.clone().addScaledVector(down, 0.5).addScaledVector(rt, 0.4).addScaledVector(f, -0.15), 1);
    R.armIK('L', this.ham.localToWorld(new THREE.Vector3(0, 0.09, 0)), shL.clone().addScaledVector(down, 0.5).addScaledVector(rt, -0.4).addScaledVector(f, -0.15), 1);
    // след: с конца замаха до чуть после удара
    this.trail.sample(this.ham, !!S && S.t > (S.leap ? S.w - 0.08 : S.w * 0.75) && S.t < S.w + S.s + 0.07);
    // попадание — после позы, в кадре, когда боёк внизу
    if (S && !S.hit && S.t >= S.w + S.s) { S.hit = true; this.swingHit(S.kind); }
  }
}

// ---------------------------------------------------------------- снаружи: игровой цикл, команда, подъём
const live = () => (W.allies || []).filter((a) => !a.lost);
export function alliesEnter(pos, yaw) { for (const a of live()) { a.hackT=0; a.enterRoom(pos, yaw); } }
// ушла из комнаты: лежащая спутница поднимается и идёт следом (25%). Тело не теряется — союзник не должен быть обузой
export function alliesLeave() {
  for (const a of live()) {
    if (a.dead) a.revive(a.maxHp * 0.25, true);
    a.leaveRoom();
  }
  if (W.allies) W.allies = W.allies.filter((a) => !a.lost);
}
export function updateAllies(dt) {
  const A = W.allies; if (!A || !A.length || !W.player) return;
  if (input.pressed('squad') && !W.player.dead) squadCommand();
  for (const a of A) a.update(dt);
}
// враг под прицелом (центр капсулы у точки прицела)
function aimedEnemy() {
  const P = W.aimPoint; if (!P) return null;
  let best = null, bd = 1.2;
  for (const e of W.enemies) { if (e.dead || !e.hitbox) continue; const hb = e.hitbox(); if (!hb) continue; const d = hb.caps[0][1].distanceTo(P); if (d < bd) { bd = d; best = e; } }
  return best;
}
export function squadCommand() {
  const a = (W.allies || []).find((x) => !x.dead && x.ch); if (!a) return;
  const e = aimedEnemy();
  if (e) {
    a.focus = e; a.focusT = W.time + 10; a.mode = 'follow'; a.stayAt = null; a.visT = -9;
    if (W.fx) W.fx.ring(e.pos.clone().setY((e.pos.y || 0) + 0.1), 1.2, a.def.col, 0.5);
    audio.syn('card', { f: 660 });
    return;
  }
  if (a.mode === 'stay') { a.mode = 'follow'; a.stayAt = null; audio.syn('card', { f: 520 }); }
  else { a.mode = 'stay'; a.stayAt = a.pos.clone(); a.walking = false; audio.syn('card', { f: 380 }); }
  if (W.fx) W.fx.ring(a.pos.clone().setY(a.pos.y + 0.1), 0.9, a.def.col, 0.4);
}
// спутница под прицелом: луч камеры через центр экрана проходит у тела (от таза до головы; лежит — так же), рядом с Санко
export function aimedAlly(maxD = 3.6) {
  const C = W.camera, S = W.player; if (!C || !S) return null;
  const o = C.getWorldPosition(new THREE.Vector3()), d = C.getWorldDirection(new THREE.Vector3());
  let best = null, bt = 1e9;
  for (const a of W.allies || []) {
    if (!a.ch || a.lost || flat(a.pos, S.pos) > maxD) continue;
    const B = a.rig.bones, A0 = B.hips ? B.hips.getWorldPosition(new THREE.Vector3()) : a.pos.clone().setY(a.pos.y + 0.9);
    const A1 = B.head ? B.head.getWorldPosition(new THREE.Vector3()) : a.pos.clone().setY(a.pos.y + 1.5), r = a.dead ? 0.55 : 0.45;
    for (let i = 0; i <= 6; i++) {
      const q = A0.clone().lerp(A1, i / 6), t = q.clone().sub(o).dot(d); if (t <= 0) continue;
      if (o.clone().addScaledVector(d, t).distanceTo(q) < r && t < bt) { bt = t; best = a; }
    }
  }
  return best;
}
// поговорить (E, автор 2026-12-02: «вне боя должна быть возможность поговорить»): спутница под прицелом или вплотную,
// на ногах, в комнате тихо, а в данных есть разговор raid_<id>
export function talkAlly() {
  const S = W.player; if (!S || S.dead || !W.allies || !W.allies.length) return null;
  let a = aimedAlly(3.6);
  if (!a) { let bd = 1.9; for (const x of W.allies) { if (!x.ch || x.lost) continue; const d = flat(x.pos, S.pos); if (d < bd) { bd = d; a = x; } } }
  if (!a || a.dead || a.jump || a.swing || a.onPerch() || !a.roomQuiet() || !dlgOf('raid_' + a.id)) return null;
  return a;
}
// приказ из разговора (действия ally:stay / ally:follow): как клавиша T
export function allyOrder(a, what) {
  if (!a || !a.isAlly) a = (W.allies || []).find((x) => !x.dead && x.ch); if (!a) return;
  if (what === 'stay') { a.mode = 'stay'; a.stayAt = a.pos.clone(); a.walking = false; }
  else if (what === 'follow') { a.mode = 'follow'; a.stayAt = null; }
}
// держит E с лечилкой — копится HEAL_HOLD с; готово — done() тратит предмет. Ещё раз — только отпустив E
export const HEAL_HOLD = 1.2;
export function healTick(a, hold, dt, done) {
  if (!hold) { a.healLock = false; a.healT = Math.max(0, a.healT - dt * 2); return; }
  if (a.healLock) return;
  a.healT += dt;
  if (a.healT >= HEAL_HOLD) { a.healT = 0; a.healLock = true; if (done) done(); }
}
