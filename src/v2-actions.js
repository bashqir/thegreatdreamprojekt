import { Quaternion, Vector3 as V } from 'three';
import { W } from './state.js';
import { audio } from './audio.js';
import { voiceLine } from './androidvoice.js';
import { director, findCover } from './ai.js';
import { GROUPS } from './physics.js';
import { clamp, rand } from './util.js';
import { aimBone } from './character.js';

// Учитываем потери именно в текущей группе. На подкрепление реагируем сразу.
export function checkMorale(e) {
  const count = W.enemies.reduce((n, other) => n + (!other.dead && !other.removed && !other.isNest ? 1 : 0), 0);
  e.squadPeak = Math.max(count, e.squadPeak || 0);
  const flee = e.aware && count * 2 <= e.squadPeak;
  if (flee === !!e.flee) return;
  e.flee = flee;
  e.path = e.goal = null;
  e.seekAt = e.coverAt = e.burstLeft = 0;
  e.cryAt = W.time + .6;
  e.sobs = null;
  director.release(e);
}

function sob(e) {
  if (W.time >= e.cryAt) {
    e.sobs = voiceLine('hostile', 'уууу', 1.2);
    e.sobAt = W.time;
    e.cryAt = W.time + rand(3.2, 5);
  }
  if (!e.sobs?.length || W.time < e.sobAt) return;
  const cue = e.sobs.shift();
  const rate = [ .72, .82, .96, .88 ][e.sobs.length];
  const sound = audio.play('android_vowels', { ...cue, pos:e.pos, rate, vol:.51, ref:7, rev:.6 });
  if (sound) {
    const now = audio.ctx.currentTime;
    sound.src.playbackRate.setValueAtTime(rate, now);
    sound.src.playbackRate.linearRampToValueAtTime(rate * .84, now + .23);
  }
  e.sobAt = W.time + .265;
}

function hide(e, dt) {
  const hero = W.heroRef || W.player;
  const dist = hero.pos.distanceTo(e.pos);
  const hidden = dist > 3 && !W.nav.onRamp(e.pos) &&
    !W.phys.los(hero.headPos(), e.pos.clone().setY(e.pos.y + 1.2), GROUPS.rayWorld);
  sob(e);
  if (hidden) {
    e.path = e.goal = null;
    e.duck = true;
    e.move(dt, new V(), 0, hero.pos);
    return;
  }
  if (W.time >= e.seekAt && (!e.path?.length || e.blocked || dist < 3 || e.openRetreat)) {
    e.seekAt = W.time + 1;
    const c = findCover(e, hero.pos, { radius:16, pref:13, minRange:4, samples:96, hide:true });
    let path = c && W.nav.path(e.pos, c);
    e.openRetreat = !path?.length;
    if (e.openRetreat && dist < 12 && (!e.path?.length || e.blocked)) {
      // Если укрытия нет, отступает в пределах этажа, не пересекает всю карту.
      let best = dist, far;
      const nav = W.nav, layer = nav.layerOf(e.pos);
      for (let i=0; i<16; i++) {
        const a = i * Math.PI / 8, r = i%2 ? 5 : 8;
        const [x,z] = nav.cell(e.pos.x + Math.cos(a)*r, e.pos.z + Math.sin(a)*r);
        if (layer ? !nav.okL(layer,x,z) : !nav.ok(x,z)) continue;
        const point = nav.center(x,z).setY(nav.layers[layer].y);
        const d = point.distanceTo(hero.pos);
        if (d > best) { best = d; far = point; }
      }
      if (far) path = nav.path(e.pos,far);
    }
    if (path?.length) {
      e.path = path;
      e.pathTol = .3;
      e.goal = path.at(-1).clone();
    }
  }
  e.move(dt, e.follow(e.speed), e.speed * 1.65, null);
}

// Пара точек на одном этаже: укрытие и место с открытой линией огня.
// Ищем на сетке комнаты только при смене позиции, не в каждом кадре.
function firingPosition(e, p, tier) {
  const nav = W.nav, eye = p.headPos(), target = p.chestPos();
  const floor = nav.layerOf(e.pos), y = nav.layers[floor].y;
  const free = q => nav.layerOf(q) === floor && nav.okAt(q) && !nav.nearLinkEnd(q);
  const clear = q => W.phys.los(q.clone().setY(y+1.25), target, GROUPS.rayWorld);
  const choices = [];
  const step = tier >= 2 ? Math.PI/8 : Math.PI/6;
  for (const radius of [0,1.4,3,5,7]) {
    if (radius > 5 && tier < 2) break;
    for (let a=0; a<Math.PI*2-.01; a+=radius ? step : 7) {
      const q = nav.center(...nav.cell(e.pos.x+radius*Math.cos(a),e.pos.z+radius*Math.sin(a))).setY(y);
      const d = q.distanceTo(p.pos);
      if (d < 2 || d > e.def.range-1 || !free(q) ||
          W.phys.los(q.clone().setY(y+1.1), eye, GROUPS.rayWorld)) continue;
      const side = new V(p.pos.z-q.z,0,q.x-p.pos.x).normalize();
      const peeks = [];
      for (const shift of [0,-.85,.85,-1.55,1.55]) {
        const at = q.clone().addScaledVector(side,shift);
        if (!free(at) || !clear(at) || (shift && !free(q.clone().lerp(at,.5)))) continue;
        peeks.push(at);
        if (!shift || tier < 2 || peeks.length === 2) break;
      }
      if (!peeks.length) continue;
      const repeat = e.lastCover && e.lastCover.distanceTo(q)<2 ? 9 : 0;
      const score = radius + .35*Math.abs(d-(e.def.rush ? 5 : 9)) + repeat - peeks.length;
      choices.push({q,peeks,score});
    }
  }
  choices.sort((a,b)=>a.score-b.score);
  for (const {q,peeks} of choices.slice(0,4)) {
    const path = nav.path(e.pos,q);
    if (!path || path.some(pt=>nav.layerOf(pt)!==floor)) continue;
    return { home:q, peeks, path, target:p, phase:'move', turns:0, since:W.time };
  }
  return null;
}

function endCover(e) {
  e.coverFight = e.path = e.goal = null;
  e.thinkT = e.aimT = e.burstLeft = 0;
  if (e.laser) e.laser.visible = false;
  director.release(e);
}

function engage(e, dt) {
  const p = W.player, tier = e.cqbTier, dist = e.pos.distanceTo(p.pos);
  let c = e.coverFight;
  if (e.stun > 0 || p.dead || !e.aware || e.reactT > 0 || dist < 1.6 || dist > 20 ||
      W.nav.onRamp(e.pos) || W.nav.otherFloor(e.pos,p.pos) || (c && c.target !== p)) {
    if (c) endCover(e);
    return false;
  }
  if (!c) {
    if (W.time < e.nextCover || (!e.seesPlayer && !(e.lastCover && W.time-e.lastSeenT<1.6)) || e.aimT || e.burstLeft > 0 || e.dash) return false;
    e.nextCover = W.time + 1.8 - tier*.22;
    const eye = e.headPos();
    if (!W.room.indoor && !W.phys.ray(eye, new V(0,1,0), 5, GROUPS.rayWorld)) return false;
    c = firingPosition(e,p,tier);
    if (!c) return false;
    e.coverFight = c;
    e.path = c.path; e.pathTol = .22; e.goal = c.home; e.perchT = 0;
    director.release(e);
  }
  const go = phase => { c.phase = phase; c.since = W.time; };
  const elapsed = W.time - c.since;
  const speed = e.speed * (1 + tier*.135) * (e.slow>0 ? .5 : 1);
  const hold = () => e.move(dt,new V(),0,p.pos);
  // При потере цели или недоступном маршруте возвращаем обычный поиск.
  if (elapsed > (c.phase === 'move' ? 5 : 4) || (e.blocked && e.jamT > .45) ||
      (c.phase === 'fire' && !e.seesPlayer && elapsed > .45)) {
    endCover(e);
    return false;
  }
  if (e.reloadT > 0) e.shoot(dt,dist); // штатный таймер перезарядки
  if (c.phase === 'move' && e.path?.length) {
    e.move(dt,e.follow(speed),speed,p.pos);
  } else if (c.phase === 'move' || c.phase === 'back') {
    const delta = c.home.clone().sub(e.pos).setY(0);
    if (delta.length() > .2) e.move(dt,delta.normalize(),speed,p.pos);
    else {
      hold();
      go('hide');
    }
  } else if (c.phase === 'hide') {
    hold(); e.duck = true;
    if (e.reloadT > 0) return true;
    if (c.turns >= (tier>=3 ? 1 : 2)) {
      e.lastCover = c.home;
      endCover(e);
      e.nextCover = W.time + .2;
    } else if (elapsed > 1.05 - tier*.18 && e.cd <= .22) go('peek');
  } else if (c.phase === 'peek') {
    const delta = c.peeks[c.turns % c.peeks.length].clone().sub(e.pos).setY(0);
    if (delta.length() > .13) e.move(dt,delta.normalize(),speed,p.pos);
    else { hold(); go('fire'); }
  } else {
    hold();
    if (e.crouchW > .05 || !e.seesPlayer) return true;
    const muzzle = e.muzzle();
    if (!W.phys.los(e.chestPos(),muzzle,GROUPS.rayWorld) ||
        !W.phys.los(muzzle,p.chestPos(),GROUPS.rayWorld)) {
      if (elapsed > .35) endCover(e);
      return true;
    }
    const mag = e.mag, shots = e.shotsHere || 0;
    e.shoot(dt,dist);
    if ((mag > e.mag && !e.burstLeft) || (e.shotsHere || 0) > shots) {
      c.turns++;
      go('back');
    }
  }
  return true;
}

export function specialAction(e, dt) {
  if (e.flee) { hide(e, dt); return true; }
  return e.cqbTier != null && engage(e, dt);
}

// Сохраняем исходную позу перед добавками, даже если канал клипа статичен.
function savePose(rig, bone) {
  if (bone) (rig.restore ||= []).push([bone, bone.quaternion.clone()]);
}

export function combatPose(e, dt) {
  const rig = e.rig, b = rig.bones, f = e.forward();
  rig.restore = null;
  if (e.def.charge) {
    const wind = e.chargeWind > 0 ? 1 - e.chargeWind / .55 : 0;
    const hit = Math.max(0, (e.ramHit || 0) - dt);
    e.ramHit = hit;
    const target = e.charging ? 1 : hit ? hit / .32 : e.chargeStunT > 0 ? .48 : wind * .7;
    const recoil = Math.sin(Math.PI * hit / .32);
    e.brace = (e.brace || 0) + (target - (e.brace || 0)) * (1 - Math.exp(-dt * 18));
    if ((e.brace > .005 || recoil > 0) && b.spine && b.neck) {
      savePose(rig,b.spine);
      const base = b.spine.getWorldPosition(new V()), neck = b.neck.getWorldPosition(new V());
      const side = new V(f.z,0,-f.x);
      const lean = neck.clone().addScaledVector(f,.29 * e.brace - .24 * recoil).addScaledVector(side,-.11 * e.brace);
      lean.y -= .09 * e.brace;
      aimBone(b.spine,neck,lean);
      // Подставляет левое плечо, при ударе отбрасывает корпус назад.
      if (b.upperarmL && b.forearmL) {
        savePose(rig,b.upperarmL);
        const elbow = b.forearmL.getWorldPosition(new V());
        aimBone(b.upperarmL,elbow,elbow.clone().lerp(lean.clone().addScaledVector(f,.23).addScaledVector(side,-.2),e.brace));
      }
    }
    return;
  }
  if (e.cqbTier == null && !e.flee && !e.crouchW) return;
  const crouch = e.duck || (e.cqbTier != null && !e.coverFight && e.aware && e.seesPlayer &&
    !e.lie && !(e.flat > .01) && e.vel.lengthSq() < 1 && e.pos.distanceTo(W.player.pos) > 4 &&
    !W.nav.onRamp(e.pos) && W.phys.los(e.pos.clone().setY(e.pos.y+1.05),W.player.chestPos(),GROUPS.rayWorld));
  const w = e.crouchW = (e.crouchW || 0) + clamp((crouch ? 1 : 0) - (e.crouchW || 0), -6*dt, 5*dt);
  if (!e.def.variant) rig.root.position.y = 0;
  if (!w || e.kneel || e.flat > .01) return;
  const drop = .39 * w;
  rig.root.position.y -= drop;
  rig.root.updateMatrixWorld(true);
  for (const s of ['L','R']) {
    const thigh = b['thigh'+s], shin = b['shin'+s], foot = b['foot'+s];
    if (!thigh) continue;
    savePose(rig,thigh);
    const hip = thigh.getWorldPosition(new V());
    const knee = shin ? shin.getWorldPosition(new V()) : hip.clone().setY(hip.y-.4);
    const heel = foot?.getWorldPosition(new V()), sole = foot?.getWorldQuaternion(new Quaternion());
    if (heel) heel.y += drop;
    const bend = knee.clone().addScaledVector(f,Math.sqrt(Math.max(0,drop*(.44-drop*.25))));
    bend.y += drop*.5;
    aimBone(thigh,knee,bend);
    if (!foot || !shin) continue;
    savePose(rig,shin); savePose(rig,foot);
    aimBone(shin,foot.getWorldPosition(new V()),heel);
    foot.quaternion.copy(foot.parent.getWorldQuaternion(new Quaternion()).invert().multiply(sole));
  }
}

export function braceGun(e, pos, dir, f, side) {
  if (e.brace > .005) {
    pos.addScaledVector(f,-.21*e.brace).addScaledVector(side,.13*e.brace);
    pos.y -= .17*e.brace;
    dir.lerp(f.clone().setY(-.85), e.brace).normalize();
  }
}
