import * as T from 'three';
import {M4} from './carbine-motion.js';
import {sample} from './viewmotion.js';

const phase=(f,a,b)=>T.MathUtils.smoothstep(f,a,b);
const beat=(f,a,b,c,d)=>phase(f,a,b)*(1-phase(f,c,d));
export const carbinePlan={ev:[[3/81,'lift'],[9/81,'release'],[41/81,'insert'],[54/81,'rack'],[59/81,'snap']]};

function rotation(q,v,i,sign,weight=1){
  const axis=new T.Vector3(v[i],sign*v[i+1],sign*v[i+2]);
  const angle=axis.length();
  return angle<1e-6?q.identity():q.setFromAxisAngle(axis.divideScalar(angle),angle*weight);
}

export function carbineDraw(d,g,sign){
  const f=d.manual ? 3+38*(d.u-.36)/.64 : d.u*46, v=d.m4??=new Float32Array(7);
  sample(M4.draw,7,f/46,v);
  const w=d.manual?beat(f,3,11,28,40):1;
  g.translateX(sign*v[0]*w).translateY(v[1]*w-(d.manual?0:.31*(1-phase(f,0,9)))).translateZ(v[2]*w+.08*beat(f,0,8,26,38)*w);
  g.quaternion.multiply(rotation(new T.Quaternion(),v,3,sign,.8*w));
  d.reach=d.rack?beat(f,d.manual?3:2,9,25,36):0;
  d.pull=d.rack?v[6]*w:0;
  if(d.part)d.part.position.z=d.rest-d.stroke*d.pull;
}

export function carbinePose(st,u,aim){
  const v=st.frame??=new Float32Array(15), f=u*81;
  sample(M4.reload,15,u,v);
  const lift=beat(f,0,12,51,70);
  return {
    down:-v[1]-(.132-.045*aim)*lift,
    inward:v[0]+(.038-.046*aim)*lift,
    pull:-v[2]-.086*lift-.028*beat(f,45,52,59,68),
    rotation:rotation(new T.Quaternion(),v,3,1,.84*beat(f,0,4,73,81))
  };
}

export function carbineHand(st,u,g,off,support){
  const sign=off==='L'?1:-1, f=u*81, v=st.frame;
  const mag=st.mag;
  // В исходном клипе магазин переносится под экраном на кадре 22.
  const exit=phase(f,8,22);
  st.old.visible=f<22;
  st.old.position.copy(st.seat);
  st.old.position.y-=.53*exit;
  st.old.position.z+=.09*exit;
  st.old.rotation.x=-.64*exit;
  mag.visible=f>=24;
  const loose=1-phase(f,37,42);
  mag.position.copy(st.seat);
  mag.position.x+=sign*v[9]*loose;
  mag.position.y+=v[10]-.24*(1-phase(f,24,31));
  mag.position.z+=v[11]*.58*loose;
  rotation(mag.quaternion,v,12,sign,loose);
  const hand=new T.Vector3(sign*v[6],v[7],v[8]);
  const contact=new T.Vector3(sign*.046,-.083,-.063).applyQuaternion(mag.quaternion).add(mag.position);
  hand.lerp(g.worldToLocal(mag.parent.localToWorld(contact)),beat(f,19,28,43,48));
  // После посадки магазина Санко довзводит рукоятку за целиком.
  const pull=beat(f,51,56,57,60);
  st.bolt.position.z=st.restZ-.058*pull;
  const lever=g.worldToLocal(st.bolt.getWorldPosition(new T.Vector3()));
  lever.add(new T.Vector3(sign*.05,-.02,-.039));
  hand.lerp(lever,beat(f,44,51,58,65));
  return g.localToWorld(hand).lerp(support,1-beat(f,0,6,61,73));
}
