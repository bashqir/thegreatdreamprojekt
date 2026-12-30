import * as T from 'three';
import { LMG } from './lmg-motion.js';
import { sample } from './viewmotion.js';
import { audio } from './audio.js';

const V=T.Vector3;
const ease=(f,a,b)=>T.MathUtils.smoothstep(f,a,b);
const beat=(f,a,b,c,d)=>ease(f,a,b)*(1-ease(f,c,d));
const steel=new T.MeshLambertMaterial({color:0x43484a});
const dark=new T.MeshLambertMaterial({color:0x242527});
const tray=new T.BoxGeometry(.089,.035,.267);
const handle=new T.BoxGeometry(.115,.021,.033);
const tab=new T.BoxGeometry(.025,.037,.047);

// Geometry is centered in the GLB. Keep the receiver coordinates for all moving parts.
export function setupLMG(holder){
  const root=holder.getObjectByName('lmg');
  const base=new T.Mesh(tray,dark);
  base.position.set(0,.032,-.026);
  const bolt=new T.Mesh(handle,steel);
  bolt.name='lmg_handle';
  bolt.position.set(.041,.045,-.017);
  const knob=new T.Mesh(tab,dark);
  knob.position.x=.054;
  bolt.add(knob);
  root.add(base,bolt);
  const drum=root.getObjectByName('lmg_drum');
  drum.userData.seat=drum.position.toArray();
}

const draw=new Float32Array(7), parts=new Float32Array(5);
export function drawLMG(d,obj,sign){
  const u=d.manual ? .21+.79*(d.u-.36)/.64 : d.u;
  sample(LMG.draw,7,u,draw);
  const w=d.manual ? ease(u,.21,.35) : 1;
  obj.translateX(draw[0]*sign*w*.74);
  const lift=beat(u,.14,.365,.60,.82)*w;
  obj.translateY(draw[1]*w*.82+.108*lift);
  obj.translateZ(draw[2]*w*.68+.042*lift);
  const axis=new V(draw[3],sign*draw[4],sign*draw[5]);
  const angle=axis.length();
  if(angle>0)obj.rotateOnAxis(axis.normalize(),angle*.75*w);
  d.reach=d.rack ? beat(u,.21,.39,.56,.81)*w : 0;
  if(d.part)d.part.position.z=d.rest-.112*draw[6]*w;
}

export function resetLMG(st){
  if(!st?.drum)return;
  st.drum.position.fromArray(st.drum.userData.seat);
  st.drum.rotation.set(0,0,0);
  st.drum.visible=true;
  st.handle.position.z=-.017;
}

export function reloadLMG(st,u,g,off,support){
  if(!st.drum){
    st.drum=g.getObjectByName('lmg_drum');
    st.handle=g.getObjectByName('lmg_handle');
  }
  const {drum,handle:bolt}=st, f=u*251, sign=off==='L'?1:-1;
  // Retarget only magazine and charging handle tracks. The feed cover stays fixed.
  const out=beat(f,49,89,101,154);
  sample(LMG.reload,5,(105+56*ease(f,46,158))/251,parts);
  drum.position.fromArray(drum.userData.seat);
  drum.position.x+=sign*out*(.095-.1*parts[2]);
  drum.position.y+=out*(-.305+.13*parts[3]);
  drum.position.z+=out*(.12*parts[4]-.061);
  drum.rotation.z=-sign*out*.39;
  drum.rotation.x=-out*.26;
  drum.visible=f<86 || f>=105;
  sample(LMG.reload,5,(18+26*ease(f,178,225))/251,parts);
  bolt.position.z=-.017-.112*parts[0];
  for(const [t,name,vol,rate] of [[48,'bulletout',.55,.86],[154,'riflein',.7,1.04],
      [194,'bulletout',.5,.9],[210,'bulletin',.56,1.15]]){
    if(f>=t && st.lastLMG<t)audio.play(name,{vol,rate,jit:.025});
  }
  st.lastLMG=f;
  const hand=support.clone();
  const hold=beat(f,4,43,188,214);
  const reach=beat(f,156,187,214,249);
  const mag=drum.localToWorld(new V(sign*.123,-.047,-.021));
  const lever=bolt.localToWorld(new V(.062,-.023,-.043));
  return hand.lerp(mag,hold).lerp(lever,reach);
}
