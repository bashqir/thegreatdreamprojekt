import { M4 } from './carbine-motion.js';
import { tracks } from './fp-tracks.js';

// Имя исходного клипа, длительность визуального импульса, его вес, инерция шага.
// Последний массив синхронизирует кадры источника с событиями PLAN (только FP).
const profiles = {
  pistol:    ['glock18', .24, 1, .72, [9,25,38]],
  epistol:   ['fiveseven', .21, .32, .62, [13,33]],
  carbine:   ['m4a1', .21, .94, 1],
  civar:     ['ak47', .17, .86, 1.04],
  smg:       ['mp5', .14, .68, .84, [21,53,68]],
  sniper:    ['scout', .37, .48, 1.25, [36,74,96]],
  lmg:       ['m249', .19, .84, 1.36, [110,157,200]],
  shotgun:   ['m3', .32, .19, 1.21],
  dbl:       ['m3', .38, .23, 1.16],
  eshotgun:  ['sg550', .28, .82, 1.08, [22,56]],
  railgun:   ['sg550', .39, 1.26, 1.32, [22,56]],
  vanquish:  ['deagle', .34, .24, .88],
  ricochet:  ['p228', .28, .26, .8],
  xbow:      ['sg550', .26, .57, 1.12],
  chicken:   ['m3', .3, .11, 1.04],
  rocket:    ['scout', .43, .32, 1.28],
  flamer:    ['m249', .12, .09, 1.18],
};
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
export function sample(data,stride,u,out) {
  const end=data.length-stride, f=u*(end/stride), b=Math.floor(f)*stride, t=f-Math.floor(f);
  const a=Math.max(0,b-stride), c=Math.min(end,b+stride), d=Math.min(end,c+stride);
  for(let i=0;i<stride;i++){
    const m=(data[c+i]-data[a+i])*.5, n=(data[d+i]-data[b+i])*.5, h=data[c+i]-data[b+i];
    out[i]=(data[b+i]+t*(m+t*(3*h-2*m-n+t*(m+n-2*h))))*.0001;
  }
}

// Смешиваем хвосты соседних импульсов, не сбрасывая позу в начале очереди.
export class ViewMotion {
  constructor(){
    this.shots=[];
    this.tmp=new Float32Array(6);
    this.pose=new Float32Array(6);
  }
  equip(id,obj){
    this.lmg=id==='lmg' ? obj.getObjectByName('lmg_trigger') : null;
    this.trigger=id==='carbine'?obj.getObjectByName('carbine_trigger'):null;
    this.slide=id==='carbine'?obj.getObjectByName('carbine_bolt'):id==='smg'?obj.getObjectByName('pipe_slide'):null;
    if(this.slide)this.slide.userData.restZ=this.slide.position.z;
    this.slideT=1;
    this.profile=profiles[id];
    this.shots.length=this.index=0;
  }
  fire(){
    if(this.slide||this.lmg)this.slideT=0;
    if(!this.profile)return;
    const variants=this.profile[0]==='m4a1' ? M4.shots : tracks[this.profile[0]].shots;
    this.shots.push({clip:variants[this.index++%variants.length],t:0});
  }
  tick(dt){
    if(this.lmg && this.slideT<1){
      this.slideT=Math.min(1,this.slideT+dt/.088);
      this.lmg.rotation.x=.22*(1-smooth(this.slideT));
    }
    if(this.slide && this.slideT<1){
      this.slideT=Math.min(1,this.slideT+dt/.094);
      const t=this.slideT;
      const back=smooth(t/.32)*(1-smooth((t-.39)/.61));
      this.slide.position.z=this.slide.userData.restZ-(this.trigger ? .034 : .049)*back;
      if(this.trigger)this.trigger.rotation.x=-.19*(1-smooth(t));
    }
    if(!this.shots.length)return;
    for(const shot of this.shots) shot.t+=dt/this.profile[1];
    while(this.shots.length && this.shots[0].t>=1)this.shots.shift();
  }
  apply(p,w,bob,sign){
    const v=this.pose, t=p.bobT, inertia=this.profile?.[3]??1;
    const walk=bob*(p.reloading ? .32 : 1), swing=Math.cos(t-.4*inertia);
    v[0]=-.007*walk*swing;
    v[1]=.006*walk*Math.sin(2*t+.45-.35*inertia);
    v[2]=.004*walk*Math.cos(2*t-.5);
    v[3]=-.017*walk*Math.sin(2*t-.5*inertia);
    v[4]=.019*walk*swing/inertia;
    v[5]=.029*walk*inertia*Math.sin(t+.3);
    for(const shot of this.shots){
      sample(shot.clip,6,shot.t,this.tmp);
      const mix=this.profile[2]*w*(1-.64*p.aimBlend)*smooth((1-shot.t)*3);
      for(let j=0;j<6;j++)v[j]+=this.tmp[j]*mix;
    }
    const g=p.gunObj;
    g.translateX(sign*v[0]).translateY(v[1]).translateZ(v[2]);
    g.rotateX(v[3]).rotateY(sign*v[4]).rotateZ(sign*v[5]);
  }
}

// Переносим события и точки контакта на шкалу исходного клипа один раз.
// При смене камеры и повторном вызове IK времена остаются теми же.
export function syncPlan(id,plan){
  const profile=profiles[id], marks=profile?.[4];
  if(!marks)return plan;
  const last=tracks[profile[0]].reload.length/9-1;
  const cues=plan.ev.filter(([,cue])=>cue!=='grab').map(([t])=>t);
  const retime=([u,...rest])=>{
    let i=0;
    while(i<cues.length && u>cues[i])i++;
    const start=cues[i-1]??0, end=cues[i]??1, a=marks[i-1]??0, b=marks[i]??last;
    return [(a+(b-a)*((u-start)/(end-start)))/last,...rest];
  };
  return {...plan,keys:plan.keys.map(retime),ev:plan.ev.map(retime)};
}

export function reloadMotion(st,u,o,aim){
  const profile=profiles[st.id];
  if(!profile?.[4])return;
  const v=st.motion??=new Float32Array(9);
  sample(tracks[profile[0]].reload,9,u,v);
  const fade=smooth(u/.04)*smooth((1-u)/.08);
  for(let j=0;j<6;j++)v[j]*=fade;
  const lift=smooth(u/.15)*smooth((1-u)/.14), hand=st.style==='grip'||st.id==='epistol';
  const weight=st.style==='cell' ? .55 : .78;
  const heavy=st.id==='lmg'||st.id==='railgun';
  o.down=.18*o.down-(hand ? .09 : heavy ? .155 : .132)*lift-.35*v[1];
  o.inward=(.078-.061*aim)*lift+.42*v[0];
  o.pull=-(hand ? .074 : heavy ? .099 : .085)*lift-.34*v[2];
  o.roll=o.roll*.19+weight*v[5];
  o.up=o.up*.22-weight*v[3];
  o.yaw=(hand ? .45 : .76)*v[4];
  if(st.id==='pistol'){
    const feed=smooth((u-.08)/.12)*smooth((.51-u)/.09);
    o.down-=.045*feed;
    o.pull-=.03*feed;
    o.roll+=.18*feed;
    o.yaw+=.14*feed;
  }
  if(st.id==='lmg'){
    const swap=smooth(u/.18)*(1-smooth((u-.61)/.14));
    const rack=smooth((u-.64)/.12)*(1-smooth((u-.85)/.15));
    const seat=smooth(1-Math.abs(u-.612)/.04);
    o.roll=.42*swap-.34*rack+.15*v[5];
    o.down=-.145*swap-.103*rack-.023*seat-.14*v[1];
    o.inward=.063*lift+.17*v[0];
    o.pull=-.084*lift-.13*v[2]+.031*seat;
    o.yaw=.16*swap+.1*rack+.19*v[4];
    o.up=.058*lift-.21*v[3];
  }
  if(st.id==='smg'){
    // Сначала показываем левый приёмник, затем правую рукоятку затвора.
    const side=(st.leftShoulder ? -1 : 1)*(2*smooth((u-.72)/.14)-1);
    o.roll=side*.29*lift+.13*v[5];
    o.inward=(.068+.06*side-.04*aim)*lift+.18*v[0];
    o.pull=-(.132+.023*aim)*lift-.15*v[2];
    o.down=-.076*lift-.16*v[1];
    o.up=.08*lift-.25*v[3];
    o.yaw=side*.20*lift+.15*v[4];
  }
}
