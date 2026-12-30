import {Vector3,Quaternion} from 'three';
import {aimBone} from './character.js';

const up=new Vector3(0,1,0);
const ramp=(t,a,b)=>{const k=Math.max(0,Math.min(1,(t-a)/(b-a)));return k*k*(3-2*k);};
const at=b=>b.getWorldPosition(new Vector3());
const rot=(axis,a)=>new Quaternion().setFromAxisAngle(axis,a);

export function startDodge(p){
  const dir=p.rollDir;
  const forward=new Vector3(Math.sin(p.camYaw),0,Math.cos(p.camYaw));
  const across=new Vector3().crossVectors(forward,up);
  const x=dir.dot(across),z=dir.dot(forward);
  p.dodgePose={yaw:p.camYaw,side:x<0?-1:1,lateral:Math.abs(x)>Math.abs(z),back:z<0,anchors:{}};
}

// Restore before the mixer runs. Some locomotion clips leave tracks untouched.
export function resetDodge(p){
  if(p.dodgeBones){
    for(const [bone,q] of p.dodgeBones)bone.quaternion.copy(q);
    p.dodgeBones=null;
  }
  if(p.dodgeStowed && (!p.rolling || p.fp || p.parkour)){
    p.dodgeStowed=false;
    p.showGun(p.parkour?.kind!=='climb');
  }
}

export function dodgeTiming(phase,support){
  const shift=support-.5;
  const t=phase-shift*Math.sin(Math.PI*phase)/Math.sin(Math.PI*support);
  const travel=ramp(t,.035,.965)*.62+t*.38;
  return {t,travel};
}

export function animateDodge(p,t){
  const rig=p.rig,b=rig.bones,root=rig.root,dir=p.rollDir;
  const d=p.dodgePose;
  const expert=p.athletics===3;
  // Different anticipation and landing beats, independent of the gameplay clock.
  const phase=t, spring=expert && !d.lateral && d.back;
  const support=expert ? (d.lateral ? .61 : d.back ? .47 : .55) : (d.lateral ? .54 : .5);
  const shift=support-.5;
  const timing=dodgeTiming(phase,support);
  t=timing.t;
  const axis=new Vector3().crossVectors(up,dir);
  const weight=ramp(t,0,.19)*(1-ramp(t,.79,1));
  const travel=timing.travel;
  const theta=2*Math.PI*(spring ? travel+.077*Math.sin(2*Math.PI*travel) : travel);
  const spin=rot(axis,theta);
  p.dodgeBones=Object.values(b).filter(Boolean).map(bone=>[bone,bone.quaternion.clone()]);
  const hips=at(b.hips).sub(p.pos);
  const facing=rot(up,d.yaw);
  const right=new Vector3(-1,0,0).applyQuaternion(facing);
  const forward=new Vector3(0,0,1).applyQuaternion(facing);
  const face=d.lateral ? axis.clone().multiplyScalar(d.side) : dir.clone().multiplyScalar(d.back?-1:1);
  const yaw=rot(up,Math.atan2(face.x,face.z));
  const base=rot(up,p.yaw).slerp(yaw,weight);
  root.quaternion.copy(spin).multiply(base);
  if(!expert){
    // Roll diagonally over a shoulder. The existing tuck clip supplies the knees.
    const lean=d.lateral ? .14 : .46;
    root.quaternion.multiply(rot(new Vector3(0,0,1),lean*d.side*weight));
  }
  root.updateMatrixWorld(true);
  if(expert){
    // Align torso independently of leg swing and locomotion twist.
    const load=Math.sin(Math.PI*ramp(t,0,.33));
    const top=up.clone().addScaledVector(forward,load*(spring?.54:.38)).normalize().applyQuaternion(spin);
    const hip=at(b.hips);
    aimBone(b.hips,at(b.neck),hip.clone().add(top).lerp(at(b.neck),1-weight));
    const spread=Math.sin(Math.PI*ramp(t,.06,.94));
    const split=d.lateral ? 1.01 : spring ? .12 : .61;
    const crouch=.83*load+.52*Math.sin(Math.PI*ramp(t,.7,1));
    for(const side of ['L','R']){
      const sign=side==='R'?1:-1;
      const lead=sign*(d.lateral?d.side:d.back?-1:1);
      const thigh=b['thigh'+side], shin=b['shin'+side], foot=b['foot'+side];
      const leg=up.clone().negate().addScaledVector(right,sign*(spring?.09:.15))
        .addScaledVector(forward,crouch)
        .applyAxisAngle(axis,-lead*spread*split).normalize();
      const calf=leg.clone().addScaledVector(forward,-.24-.45*(1-spread)-2*crouch).normalize();
      for(const [joint,end,vec] of [[thigh,shin,leg],[shin,foot,calf]]){
        const target=at(joint).add(vec.applyQuaternion(spin).multiplyScalar(.38));
        aimBone(joint,at(end),at(end).lerp(target,weight));
      }
    }
  }
  // Recover the pivot from the posed skeleton, then lower to the contact plane.
  const body=at(b.hips).sub(p.pos);
  root.position.copy(hips).sub(body);
  root.updateMatrixWorld(true);
  const contact=Math.min(...['footL','footR','shinL','shinR','head','upperarmL','upperarmR','hips'].map(k=>
    at(b[k]).y-p.pos.y-(k==='head'?.175:k==='hips'?.14:k.startsWith('foot')?.09:.075)));
  const lift=expert ? (spring?.042:.06)*Math.sin(Math.PI*ramp(t,.08,.92)) : .012;
  root.position.y+=weight*(lift-contact);
  root.updateMatrixWorld(true);
  if(!expert)return;
  const sweep=Math.sin(Math.PI*ramp(t,0,.36));
  const stance=1-shift*Math.PI*Math.cos(Math.PI*support)/Math.sin(Math.PI*support);
  for(const side of ['L','R']){
    const sign=side==='R'?1:-1;
    const lead=sign*(d.lateral?d.side:d.back?-1:1);
    const mid=support-lead*(d.lateral?.045:spring?.004:.014);
    const delta=phase-mid;
    const reach=ramp(t,.04,.32)*(1-ramp(t,.66,.94));
    if(!reach)continue;
    const shoulder=at(b['upperarm'+side]);
    const swing=up.clone().addScaledVector(right,.29*sign).addScaledVector(dir,.38*lead)
      .normalize().applyQuaternion(spin);
    const goal=shoulder.clone().addScaledVector(swing,.36);
    // Reach down with the leading arm, or sweep both arms overhead for a back handspring.
    const windup=dir.clone().multiplyScalar(.16).addScaledVector(up,spring?.31:-.29)
      .addScaledVector(right,sign*.12);
    goal.lerp(windup.add(shoulder),sweep*(d.lateral && lead<0?.46:1));
    const plant=1-ramp(Math.abs(delta),spring?.056:.036,.145/stance);
    if(plant){
      const target=d.anchors[side] ||= p.pos.clone().addScaledVector(dir,-delta*p.rollDur*10)
        .addScaledVector(axis,(d.lateral?.05:.14)*sign);
      target.y=p.pos.y+.022;
      // Wall contact can shorten the actual travel before support.
      const offset=target.clone().sub(p.pos).dot(dir);
      if(Math.abs(offset)>.43)target.addScaledVector(dir,Math.sign(offset)*.43-offset);
      // Project onto the arm's reachable disc so the glove stays on the floor.
      const [upper,lower]=rig.armLen[side];
      const reach2=(upper+lower-.002)**2-(shoulder.y-target.y)**2;
      const offsetXZ=target.clone().sub(shoulder).setY(0);
      offsetXZ.clampLength(0,Math.sqrt(Math.max(0,reach2)));
      goal.lerp(offsetXZ.add(shoulder).setY(target.y),plant);
    }
    goal.y=Math.max(p.pos.y+.022,goal.y);
    const pole=shoulder.clone().addScaledVector(right,sign*.4).addScaledVector(forward,-.26);
    rig.armIK(side,goal,pole,reach);
    if(plant){
      rig.handAlong(side,forward.clone().addScaledVector(right,sign*.35).normalize(),plant);
      rig.handRoll(side,up.clone().negate(),plant);
    }
  }
}
