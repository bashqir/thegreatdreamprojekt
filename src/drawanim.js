// Первое лицо. Время меняется один раз в update, обе установки IK читают одну фазу.
import * as T from 'three';
import {drawLMG} from './lmg.js';
import {carbineDraw} from './carbine.js';
import {audio} from './audio.js';

const ease=(u,a,b)=>T.MathUtils.smoothstep(u,a,b);
const beat=(u,a,b,c,d)=>ease(u,a,b)*(1-ease(u,c,d));
const rackable=new Set(['pistol','civar','carbine','sniper','lmg','smg','shotgun','xbow']);
const nodes={lmg:['lmg_handle',.112],carbine:['carbine_bolt',.058],pistol:['pistol_slide',.042],smg:['pipe_slide',.05],civar:['civar_bolt',.068]};

export function stopDraw(p){
  const d=p.drawAction;
  if(!d)return;
  if(d.part)d.part.position.z=d.rest;
  p.drawAction=null;
  p.drawT=0;
}

export function beginDraw(p,manual=false){
  const gun=p.gun(),id=gun.id;
  const rack=rackable.has(id)&&!p.akimboObj&&gun.loaded>0;
  if(!p.fp||gun.reloading||(manual&&(!rack||p.drawT>0)))return;
  const [name,stroke]=nodes[id]||[];
  const part=name&&rack?p.gunObj.getObjectByName(name):null;
  const rest=part?(part.userData.restZ??part.position.z):0;
  p.drawT=manual?.64:1;
  p.drawAction={rack,part,rest,stroke,u:manual?.36:0,manual,
    light:!!p.akimboObj||['pistol','epistol','ricochet','vanquish'].includes(id)};
}

export function tickDraw(p,dt){
  const d=p.drawAction;
  if(!d){p.drawT-=dt;return;}
  if(!p.fp||p.gun()?.reloading||p.blade){stopDraw(p);return;}
  const prev=d.u;
  d.u=Math.min(1,prev+dt);
  p.drawT=1-d.u;
  if(d.rack){
    const m4=p.gunId==='carbine';
    const pull=m4 ? (d.manual?.495:11/46) : .55;
    const snap=m4 ? (d.manual?.747:26/46) : .70;
    if(p.gunId==='lmg'){
      const phase=t=>d.manual?.21+.79*(t-.36)/.64:t;
      if(phase(prev)<.4 && phase(d.u)>=.4)audio.play('bulletout',{vol:.49,rate:.9});
      if(phase(prev)<.53 && phase(d.u)>=.53)audio.play('bulletin',{vol:.58,rate:1.04});
    }else if(p.gunId==='shotgun'){
      const phase=d.manual ? (d.u-.36)/.64 : d.u, last=d.manual ? (prev-.36)/.64 : prev;
      const at=d.manual?.12:.23;
      if(last<at && phase>=at) audio.shotgun('rack',.49);
    }else{
      if(prev<pull&&d.u>=pull)audio.play('bulletout',{rate:1.42,vol:.36});
      if(prev<snap&&d.u>=snap)audio.play('bulletin',{rate:1.32,vol:.55});
    }
  }
  if(d.u>=1-1e-7)stopDraw(p);
}

// Вынос из-за нижней кромки, поворот затвором к кисти, короткий удар при возврате.
export function drawPose(p,obj,sign,second=false){
  const d=p.drawAction;
  if(!d)return;
  if(p.gunId==='shotgun')return;
  if(p.gunId==='lmg')return drawLMG(d,obj,sign);
  if(p.gunId==='carbine')return carbineDraw(d,obj,sign);
  const u=d.u,low=d.manual?0:1-ease(u,second?.075:0,d.light?.42:.49);
  const tilt=d.rack?beat(u,d.manual?.36:.15,.54,.72,.99):beat(u,.12,.39,.45,.91);
  const snap=d.rack?beat(u,.68,.72,.725,.84):0;
  const reach=d.rack?beat(u,.375,.54,.672,.895):0;
  const pull=d.rack?beat(u,.54,.655,.675,p.gunId==='shotgun'?.79:.722):0;
  const right=new T.Vector3(-Math.cos(p.camYaw),0,Math.sin(p.camYaw));
  const up=right.clone().cross(p.aimDir).normalize();
  obj.position.addScaledVector(up,-low*(d.light?.46:.56)+.052*tilt+.012*snap)
    .addScaledVector(right,sign*(.105*low-(p.akimboObj?.018:.056)*tilt))
    .addScaledVector(p.aimDir,-.105*low-.032*tilt-.019*pull+.014*snap);
  obj.rotateY(sign*(.42*low+.14*tilt)).rotateX(.68*low-.11*tilt+.045*snap)
    .rotateZ(sign*(-.56*low+(d.rack?-.48:.22)*tilt));
  d.reach=reach;d.pull=pull;
  if(d.part)d.part.position.z=d.rest-d.stroke*pull;
}

export function drawHand(p,g,sup,sign){
  const d=p.drawAction;
  if(!d)return;
  if(!d.manual){
    const float=beat(d.u,0,.19,.22,.43);
    sup.addScaledVector(new T.Vector3(sign*.12,-.135,-.08).applyQuaternion(g.quaternion),float);
  }
  if(!d.reach)return;
  const id=p.gunId,info=p.gunInfo;
  let aim;
  if(id==='shotgun')aim=sup.clone().addScaledVector(new T.Vector3(0,0,-1).applyQuaternion(g.quaternion),.09*d.pull);
  else {
    if(id==='lmg'){
      sup.lerp(d.part.localToWorld(new T.Vector3(.062,-.023,-.043)),d.reach);
      return;
    }
    if(id==='carbine'){
      const lever=d.part.getWorldPosition(new T.Vector3());
      lever.add(new T.Vector3(sign*.05,-.02,-.039).applyQuaternion(g.quaternion));
      sup.lerp(lever,d.reach);
      return;
    }
    const at=id==='pistol'?[sign*.069,.066,.038-.042*d.pull]:
      id==='smg'?[-.066,.056,.09-.05*d.pull]:
      id==='civar'?[sign*.076,.088,.103-.068*d.pull]:
      [sign*.062,(info.top||.2)*.58,info.sup.z*.25-.074*d.pull];
    aim=g.localToWorld(new T.Vector3(...at));
  }
  sup.lerp(aim,d.reach);
}
