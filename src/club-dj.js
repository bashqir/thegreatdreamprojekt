// Coordinates are local to the performer. +Z points toward the dance floor.
import { Vector3, Quaternion, MathUtils } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { npcFloor } from './npc-floor.js';

const V = Vector3, pi = Math.PI;
const d = new V(), side = new V(), joint = new V(), axis = new V(), inv = new Quaternion();
const via = new V(), turn = new Quaternion();
function aim(b, child, direction, parentQ, outward=0) {
  inv.copy(parentQ).invert();
  axis.copy(child.position).normalize();
  direction.applyQuaternion(inv).normalize();
  if (outward) {
    // An overhead punch crosses the antipode of the hanging arm. Route via the side.
    via.set(outward,0,0);
    b.quaternion.setFromUnitVectors(via,direction).multiply(turn.setFromUnitVectors(axis,via));
  } else b.quaternion.setFromUnitVectors(axis,direction);
}
function reach(a,b,c,origin,target,pole,parentQ,outward=0) {
  const l = b.position.length(), r = c.position.length();
  d.subVectors(target,origin);
  const dist = MathUtils.clamp(d.length(),Math.abs(l-r)+.001,l+r-.0001);
  d.normalize();
  const along = (dist*dist+l*l-r*r)/(2*dist);
  side.copy(pole).addScaledVector(d,-pole.dot(d)).normalize();
  joint.copy(d).multiplyScalar(along).addScaledVector(side,Math.sqrt(Math.max(0,l*l-along*along)));
  d.multiplyScalar(dist).sub(joint);
  aim(a,b,joint,parentQ,outward);
  inv.multiplyQuaternions(parentQ,a.quaternion);
  aim(b,c,d,inv);
  c.quaternion.multiplyQuaternions(parentQ,a.quaternion).multiply(b.quaternion).invert();
}

export function spawnDJ(room,asset) {
  const p = room.props.find(o => o.id === 'club_dj_booth');
  if (!p || !asset) return;
  const root = clone(asset), bones = {};
  root.traverse(o => {
    if (o.isBone) bones[o.name] = o;
    if (o.isSkinnedMesh) o.frustumCulled = false;
  });
  const s = p.s || 1, yaw = p.rot || 0, size = 1+.28*(s-1);
  root.rotation.y = yaw;
  root.position.set(-.193*s,0,-.47*s-.218*size).applyQuaternion(root.quaternion);
  root.position.x += p.x; root.position.z += p.z;
  root.position.y = npcFloor(room,root.position.x,root.position.z,p.y || 0);
  root.scale.setScalar(size);
  room.group.add(root);
  room.dj = {bones, rest:bones.hips.position.clone(), ratio:s/size,
    deck:((p.y || 0)+s*.967-root.position.y)/size};
  danceDJ(room.dj,0,1);
}

const shoulder = new V(), hip = new V(), goal = new V(), pole = new V(), chest = new V();
const torso = new Quaternion(), wrist = new Quaternion();
const hands = [new V(),new V(),new V(),new V()];
export function danceDJ({bones:b,rest,ratio,deck},beat,energy) {
  const t = beat*pi, groove = Math.sin(t), hit = Math.cos(2*t), drive = Math.sin(t*2-.5);
  const part = Math.floor(beat/8)%4, local = beat%8;
  const mix = MathUtils.smoothstep(local,6.65,8);
  const weight = i => (i===part ? 1-mix : i===(part+1)%4 ? mix : 0);
  const scratch = weight(0), pump = weight(1), cue = weight(2), drop = weight(3);
  const lift = drop*(.5-.5*Math.cos(t*.5));
  const lean = .28+.1*scratch+.11*cue-.21*pump-.26*lift;
  const sway = energy*(.07*groove+.055*Math.sin(.5*t)) + .065*scratch;
  b.hips.position.copy(rest).add(goal.set(sway,-.088-.045*hit*energy+.032*lift,.014));
  b.hips.rotation.set(0,.14*groove,-.08*drive);
  b.chest.rotation.set(lean+.098*drive*energy,.26*Math.cos(t-.4)*energy,-.19*groove*energy);
  b.head.rotation.set(.16*scratch+.20*Math.sin(t*2-1.1)*energy-.22*(pump+lift),
    -.36*Math.sin(t*.5-.8)-.25*cue,.17*Math.cos(t-.35));
  torso.multiplyQuaternions(b.hips.quaternion,b.chest.quaternion);
  chest.copy(b.chest.position).applyQuaternion(b.hips.quaternion).add(b.hips.position);
  for (const k of ['L','R']) {
    const sign = k==='L' ? 1 : -1;
    const thigh=b['thigh'+k], knee=b['knee'+k], foot=b['foot'+k];
    hip.copy(thigh.position).applyQuaternion(b.hips.quaternion).add(b.hips.position);
    goal.set(sign*.233,.098,sign*.066);
    reach(thigh,knee,foot,hip,goal,pole.set(sign*.45,0,1),b.hips.quaternion);
    foot.rotateY(sign*.17);
    const arm=b['arm'+k], elbow=b['elbow'+k], hand=b['hand'+k];
    shoulder.copy(arm.position).applyQuaternion(torso).add(chest);
    const jog = .366*ratio, z = .106+.33*ratio, h = deck+.143;
    // Alternate platter strokes with fader cuts.
    hands[0].set(sign>0 ? jog+.064*drive : -.086, h+.02*(1-hit),sign>0 ? z+.065*hit : .35+.065*groove);
    // One arm punches overhead while the other works the mixer.
    if (sign<0) hands[1].copy(shoulder).add(goal.set(-.23-.13*groove,.36-.16*hit,.21+.08*drive));
    else hands[1].set(.1,h+.026*drive,.41);
    // Listen with one hand at the ear and sweep the opposite jog.
    if (sign>0) hands[2].set(.201,.015,.075).applyQuaternion(b.head.quaternion).add(b.head.position).applyQuaternion(torso).add(chest);
    else hands[2].set(-jog+.076*groove,h+.018*hit,z-.025);
    // Both arms open into a V, then cut down on the next downbeat.
    hands[3].copy(shoulder).add(goal.set(sign*(.24+.15*Math.sin(.5*t)),.46,.11))
      .lerp(goal.set(sign*.17,h,.41),.5+.5*Math.cos(t*.5));
    goal.copy(hands[part]).lerp(hands[(part+1)%4],mix);
    reach(arm,elbow,hand,shoulder,goal,pole.set(sign,-.32-(sign>0 ? .85*cue : 0),-.35),torso,sign);
    const up = (sign<0 ? pump : 0) + lift;
    const listen = sign>0 ? cue : 0;
    wrist.setFromAxisAngle(axis.set(1,0,0),-.69-2.27*up-2.26*listen);
    wrist.premultiply(turn.setFromAxisAngle(axis.set(0,0,1),-.48*sign*up+.15*listen));
    if (listen) wrist.premultiply(inv.identity().slerp(torso,listen));
    hand.quaternion.multiply(wrist);
  }
}



