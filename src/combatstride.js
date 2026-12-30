// Sanko's grounded combat gait. The mixer still owns actions and upper-body IK.
// All targets are in the character's facing frame, independent of the camera.
import {Vector3, Quaternion} from 'three';
import {aimBone} from './character.js';

const up=new Vector3(0,1,0), tau=Math.PI*2;
const sat=x=>Math.min(1,Math.max(0,x));
const smooth=x=>sat(x)**2*(3-2*sat(x));
const mix=(a,b,k)=>a+(b-a)*k;
const at=b=>b.getWorldPosition(new Vector3());
const names=['hips','spine','chest','neck','thighL','shinL','footL','thighR','shinR','footR'];

// Some clips have sparse rotation channels. Never feed last frame's IK into them.
export function resetStride(p){
  const g=p.stridePose;
  if(!g?.applied)return;
  for(const [bone,q] of g.saved)bone.quaternion.copy(q);
  g.applied=false;
}

function leg(b,side,target,pole,yaw,pitch,w){
  const thigh=b['thigh'+side],calf=b['shin'+side],foot=b['foot'+side];
  const hip=at(thigh),knee=at(calf),ankle=at(foot);
  const a=knee.distanceTo(hip),c=ankle.distanceTo(knee);
  const dir=ankle.clone().lerp(target,w).sub(hip);
  // Ease into full extension instead of snapping the knee straight at the reach limit.
  const length=Math.max(Math.abs(a-c)+.001,dir.length());
  const soft=a+c-.038;
  const d=length<=soft ? length : soft+.036*(1-Math.exp((soft-length)/.036));
  dir.normalize();
  const along=(a*a+d*d-c*c)/(2*d);
  const bend=pole.addScaledVector(dir,-pole.dot(dir)).normalize();
  const joint=hip.clone().addScaledVector(dir,along).addScaledVector(bend,Math.sqrt(Math.max(0,a*a-along*along)));
  const old=foot.getWorldQuaternion(new Quaternion());
  aimBone(thigh,knee,joint);
  aimBone(calf,at(foot),hip.addScaledVector(dir,d));
  // Local +Y points down the boot. Preserve a flat sole on the supporting foot.
  const goal=new Quaternion().setFromAxisAngle(up,yaw)
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),pitch))
    .multiply(new Quaternion(0,.532,.847,0).normalize());
  foot.quaternion.copy(calf.getWorldQuaternion(new Quaternion()).invert().multiply(old.slerp(goal,w)));
  foot.updateMatrixWorld(true);
}

function strideState(p){
  return p.stridePose??={phase:0,weight:0,x:0,z:0,sprint:0,speed:0,
    saved:names.map(name=>[p.rig.bones[name],new Quaternion()])};
}

// Brace both feet against the wall, leaving upper-body aiming and weapon IK free.
export function wallStride(p){
  const rig=p.rig,b=rig.bones,g=strideState(p);
  for(const [bone,q] of g.saved)q.copy(bone.quaternion);
  g.applied=true;
  const n=p.wallNormal,across=new Vector3(-n.z,0,n.x);
  const k=smooth(Math.min((.33-p.wallLaunch)/.16,p.wallT/.12));
  rig.root.rotateZ(-.26*p.wallLean*k);
  rig.root.updateMatrixWorld(true);
  const forward=p.forward(),right=new Vector3(-forward.z,0,forward.x);
  if(across.dot(right)<0)across.negate();
  for(const sign of [-1,1]){
    const beat=sign*Math.cos(p.wallPhase);
    const target=p.pos.clone().addScaledVector(n,.10-p.wallDistance+.065*Math.max(0,beat))
      .addScaledVector(across,sign*.15+.12*beat*p.wallSide);
    target.y+=.36+.14*beat;
    const pole=forward.clone().addScaledVector(n,.62).addScaledVector(right,sign*.45);
    leg(b,sign>0?'R':'L',target,pole,p.yaw,-.66,k);
  }
}

export function prepareStride(p,dt,fw,rt){
  const rig=p.rig,b=rig.bones;
  // A missed floor contact at a seam should not switch to the airborne pose.
  // Never mask a jump, a real drop or a parkour action.
  const prev=p.stridePose;
  if(prev)prev.airTime=p.ch.grounded?0:(prev.airTime||0)+dt;
  const seam=prev?.weight>=.002 && prev.airTime<.095 && p.ch.vy<=0 && p.ch.vy>-3.6;
  if(p.fp||p.dead||p.rolling||p.parkour||p.wallT>0||p.pull||p.blade||p.cook||p.hack||
      p.sitting||p.dancing||p.fidget||p.danceOut>0||(!p.ch.grounded&&!seam)||rig.over||p.landT>0){
    if(p.stridePose)p.stridePose.weight=0;
    return;
  }
  const speed=Math.hypot(fw,rt);
  if(speed<.015&&!p.stridePose?.weight)return;
  const g=strideState(p);
  const k=1-Math.exp(-dt*12);
  g.weight=mix(g.weight,smooth(speed/.36),k);
  if(g.weight<.002){g.weight=0;return;}
  if(speed>.015){
    const blend=g.weight<.1?1:k;
    g.x=mix(g.x,rt/speed,blend);
    g.z=mix(g.z,fw/speed,blend);
  }
  g.speed=mix(g.speed,speed,k);
  g.sprint=mix(g.sprint,p.sprinting?1:0,k);
  const hz=mix(1.08,1.49+.08*(g.x*g.x+Math.max(0,-g.z)),smooth((g.speed-.32)/.56))+g.sprint*.26;
  g.phase=(g.phase+dt*hz*Math.min(1.12,.8+.2*g.speed))%1;
  // All three source clips put the left foot under the hips half way through.
  // Account for mixer.update(dt) advancing each action by its own time scale.
  for(const name of ['Walk','Run','Sprint']){
    const a=rig.actions[name];
    if(!a)continue;
    const duration=a.getClip().duration;
    const cycle=.5+(rig.twBack?-g.phase:g.phase);
    a.time=((cycle+2)*duration-dt*a.getEffectiveTimeScale())%duration;
  }
  return g;
}

export function combatStride(p,g){
  if(!g)return;
  const rig=p.rig,b=rig.bones;
  for(const [bone,q] of g.saved)q.copy(bone.quaternion);
  g.applied=true;
  const w=g.weight,run=smooth((g.speed-.32)/.56),side=g.x*g.x,back=Math.max(0,-g.z);
  const drive=Math.max(0,g.z),dash=g.sprint,aim=p.aimBlend;
  const stride=mix(.225,.335-.05*back+.025*side,run)+.035*dash;
  // A single continuous cycle drives both feet, hip rotation and weight transfer.
  const angle=tau*g.phase;
  const sway=-Math.sin(angle+.18);
  const load=Math.cos(angle-.12);
  const narrow=(1-smooth(side))*(1-.45*back);
  const lane=mix(.106,.022+.012*dash+.008*aim,narrow);
  const f=p.forward(),r=new Vector3(-f.z,0,f.x);
  const travel=f.clone().multiplyScalar(g.z).addScaledVector(r,g.x);
  // Hips open toward the leading foot, shoulders remain on the line of fire.
  const hipYaw=-g.x*(.31+.25*drive-.39*back)-.105*sway;
  const shoulders=-.16*g.x+.075*sway*(1-aim*.7);
  const shift=(hipYaw-(rig.twistA||0))*w;
  rig.bend('hips',up,shift);
  rig.bend('spine',up,shoulders*w-shift);
  rig.bend('neck',up,-shoulders*w);
  const tilt=.045*load*narrow*w*(1-.45*dash);
  rig.bend('hips',f,tilt);
  rig.bend('spine',f,-tilt);
  rig.bend('chest',r,-(.055+.075*drive+.055*side)*run*w);
  const bounce=(.012+.012*run)*(1-.42*side)*(1-.45*aim);
  const height=.826-.048*side*run-.033*back*run-.028*aim+bounce*(1-2*run)*Math.cos(2*angle-.28);
  const pelvis=at(b.hips).sub(p.pos);
  const delta=r.clone().multiplyScalar(-load*(.016+.014*narrow)*(1-.35*dash)).sub(pelvis);
  delta.y+=height;
  rig.root.position.addScaledVector(delta,w);
  rig.root.updateMatrixWorld(true);
  for(const sign of [-1,1]){
    const phase=angle+(sign>0?Math.PI:0);
    // Pass through contact with continuous velocity. The heel peaks behind the body.
    const extent=-Math.sin(phase+(.16+.16*run)*Math.sin(phase));
    const lift=sat((.38-.62*Math.cos(phase+.58*drive*run)));
    const air=smooth(lift);
    const heel=air*(.043+run*(.028+.083*drive)+.035*dash);
    const toeOff=smooth(.98*Math.sin(phase));
    const landing=smooth(-Math.sin(phase))*(1-air);
    const pitch=toeOff*(.26+.43*run)*drive-.14*landing*drive-.12*air*back;
    // Shorten the crossing step, keeping the knees apart during side changes.
    const crossing=sat(-sign*g.x*extent);
    // Clear the supporting boot on the swing, then land near the centre line.
    const clearance=.063*narrow*(.5-.5*Math.cos(phase))**3;
    const target=p.pos.clone().addScaledVector(travel,stride*extent*(1-.46*crossing))
      .addScaledVector(r,sign*(lane+clearance))
      .addScaledVector(f,-sign*.135*g.x);
    target.y+=.094+heel+.021*toeOff*drive;
    const pole=f.clone().addScaledVector(r,sign*mix(.105+.20*side,-.04,narrow)+.24*g.x);
    leg(b,sign>0?'R':'L',target,pole,p.yaw+hipYaw*mix(.68,.08,narrow)-sign*mix(.085,.012,narrow),
      pitch,w);
  }
}
