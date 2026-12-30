import * as T from 'three';
import {M3} from './m3-motion.js';
import {sample} from './viewmotion.js';
import {audio} from './audio.js';

const phase=(f,a,b)=>T.MathUtils.smoothstep(f,a,b);
const beat=(f,a,b,c,d)=>phase(f,a,b)*(1-phase(f,c,d));
const stroke=.115;
const well=new T.BoxGeometry(.008,.034,.098);
const cover=new T.BoxGeometry(.009,.029,.092);
const black=new T.MeshLambertMaterial({color:0x15141a});
const steel=new T.MeshLambertMaterial({color:0xa7a49f,emissive:0x171719});

export function setupM3(obj){
  const pump=obj.getObjectByName('m3_pump');
  pump.userData.home=pump.position.z;
  const port=new T.Mesh(well,black), bolt=new T.Mesh(cover,steel);
  port.name='m3_port'; bolt.name='m3_bolt';
  port.position.set(-.053,.105,.224);
  port.rotation.z=bolt.rotation.z=-.31;
  bolt.position.set(-.057,.106,.224);
  obj.add(port,bolt);
}

const tmp=new Float32Array(7);
function rotation(v,sign,w){
  const axis=new T.Vector3(v[3],sign*v[4],sign*v[5]);
  const a=axis.length();
  return new T.Quaternion().setFromAxisAngle(axis.normalize(),a*w);
}
function move(obj,v,sign,weight){
  obj.translateX(sign*v[0]*weight).translateY(v[1]*weight).translateZ(v[2]*weight);
  obj.quaternion.multiply(rotation(v,sign,weight));
}

// Фаза одна для корпуса, кисти и цевья, даже при двух проходах IK.
export function poseM3(obj,g,draw,st,sign,fp,aim){
  let k=0, tilt=0, tug=0, lock=0;
  if(draw){
    const u=draw.manual ? (draw.u-.36)/.64 : draw.u;
    sample(M3.draw,7,u,tmp);
    const w=draw.manual?beat(u,0,.29,.61,.89):1;
    move(obj,tmp,sign,w*.77);
    obj.translateY(draw.manual?0:-.43*(1-phase(u,0,.25)));
    k=tmp[6]*w;
    tilt=beat(u,.12,.325,.56,.82);
    tug=beat(u,.31,.405,.45,.56);
    lock=beat(u,.5,.56,.58,.68);
  }else if(st){
    k=st.pump || 0;
    const tail=st.tailFrame;
    tilt=beat(tail,1,10,19,30);
    tug=beat(tail,9,13,15,19);
    lock=beat(tail,16,19,20,25);
  }
  else if(g.pumpDuration && g.cd>0){
    const u=1-g.cd/g.pumpDuration;
    sample(M3.shots[g.pumpVariant],7,u,tmp);
    // Match the two transients of the unpitched recording with the rear and front stops.
    k=beat(u,.235,.392,.715,.854);
    tilt=beat(u,.135,.34,.75,.98);
    tug=beat(u,.25,.392,.48,.68);
    lock=beat(u,.75,.854,.86,.96);
    if(fp)move(obj,tmp,sign,(.77-.24*aim)*(1-phase(u,.82,1)));
  }
  // Show the right-hand port during extraction. Keep the muzzle steady in ADS.
  if(fp && tilt>0){
    const w=1-.56*aim;
    obj.translateX((.064*tilt+.016*tug)*w);
    obj.translateY((.036*tilt+.021*tug-.016*lock)*w);
    obj.translateZ((-.049*tug+.031*lock)*w);
    obj.rotateY((-.105*tilt-.067*tug+.045*lock)*w);
    obj.rotateX((-.088*tilt-.082*tug+.083*lock)*w);
    obj.rotateZ(-(.91*tilt+.096*tug-.07*lock)*w);
  }
  const pump=obj.getObjectByName('m3_pump');
  obj.userData.pumpTravel=stroke*T.MathUtils.clamp(k,0,1);
  pump.position.z=pump.userData.home-obj.userData.pumpTravel;
  obj.getObjectByName('m3_bolt').position.z=.224-obj.userData.pumpTravel;
}

// start_reload, insert × N, after_reload. Один патрон уже в начальном клипе.
export function shellPlan(n){
  const end=27+22*(n-1), total=end+32;
  const ev=Array.from({length:n},(_,i)=>[(18+22*i)/total,'insert']);
  ev.push([(end+2)/total,'pump']);
  return {end,total,ev};
}
export function shellPose(st,u,aim){
  const f=u*st.plan.total, end=st.plan.end;
  const tail=f>=end;
  if(tail)sample(M3.after_reload,7,(f-end)/32,tmp);
  else if(f<27)sample(M3.start_reload,7,f/27,tmp);
  else sample(M3.insert,7,((f-27)%22)/22,tmp);
  st.pump=tmp[6];
  st.tailFrame=f-end;
  const lift=beat(f,0,9,end,end+11);
  return {down:-tmp[1]*.72-(.15-.04*aim)*lift,
    inward:tmp[0]*.78+.035*lift,pull:-tmp[2]*.74-.044*lift,
    rotation:rotation(tmp,1,.83*(1-phase(f,end+24,end+32)))};
}

export function shellHand(st,u,obj,off,support,shell){
  const f=u*st.plan.total, sign=off==='L'?1:-1;
  const t=(f+4)%22;
  const reach=beat(f,0,9,st.plan.end-9,st.plan.end+5);
  const push=phase(t,15,22), low=1-phase(t,8,17), leave=phase(t,0,7);
  shell.visible=reach>0 && f<st.plan.end-8 && t>=7 && t<21.8;
  shell.scale.setScalar(1.23);
  shell.rotation.set(Math.PI/2+.24*low,sign*.28*low,0);
  shell.position.set(sign*(.04*low),.004-.33*low+.039*push,.215-.09*low+.064*push);
  const hand=shell.position.clone().add(new T.Vector3(sign*.054,-.045,-.066));
  if(f>=st.plan.end-9)hand.set(sign*.054,-.002,.213);
  else if(t<8)hand.set(sign*(.054+.04*leave),-.002-.35*leave,.213-.154*leave);
  return obj.localToWorld(hand).lerp(support,1-reach);
}

export function pumpSound(){
  audio.shotgun('rack',.57);
}
