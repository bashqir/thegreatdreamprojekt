import * as THREE from 'three';
import { W } from './state.js';
import { GROUPS } from './physics.js';
import { audio } from './audio.js';
import { WeaponTrail } from './weapontrail.js';

const V=THREE.Vector3;
const sat=x=>Math.min(1,Math.max(0,x));
const ease=x=>{x=sat(x);return x*x*(3-2*x);};

// Одна временная шкала для позы, перемещения, следа и проверки попадания.
// Каждое окно серии может попасть ровно один раз.
// Темп приёмов: 0,78 — все окна короче на 22% (автор, 17.12.2026).
// Ускоряем только удар. Дальность считаем по исходной длительности движения.
const PACE=.78;
const move=(wind,active,rest,o)=>{
  const duration=active*PACE;
  const snap=o.speed ? .55 : .36;
  return {wind:wind*PACE,active:duration*snap,rest:rest*PACE,...o,travel:(o.speed||0)*duration};
};
export const GUARD_MOVES={
  cut:    move(.57, .34, .83, {reach:2.85, arc:1.28, dmg:13, hits:[[.26,.74]]}),
  back:   move(.71, .39, 1.02,{reach:2.85, arc:1.38, dmg:15, hits:[[.25,.78]]}),
  cross:  move(.76, .99, 1.34,{reach:2.95, arc:1.12, dmg:10, hits:[[.09,.27],[.73,.91]]}),
  cleave: move(1.12,.42, 1.62,{reach:3.26, arc:.48, dmg:24, hits:[[.54,.84]]}),
  spiral: {wind:.68,active:1.14,rest:1.55,reach:2.92,arc:Math.PI,dmg:11,speed:10,travel:11.4,
    hits:[0,1,2].map(i=>[(i+.12)/3,(i+.78)/3])},
  wheel:  move(1.04,.69, 1.46,{reach:2.75, arc:Math.PI, dmg:17, hits:[[.08,.94]]}),
  rush:   move(.88, .59, 2.10,{reach:2.24, arc:.53, dmg:17, hits:[[.06,.99]], speed:23}),
  vault:  move(1.14,.81, 2.35,{reach:2.6, arc:Math.PI, dmg:20, hits:[[.79,.96]], speed:14}),
};

// Guardian 07 хранится одним мешем. Привязка в координатах исходной модели.
// Жёсткие пластины и древко поворачиваются целиком, сгибы делят вес между костями.
// Швы UV дублируют вершины. Восстанавливаем связность ниже плеч,
// чтобы край плаща рядом с локтем не тянулся за предплечьем.
function regions(geo,limit){
  const pos=geo.attributes.position, parent=new Int32Array(pos.count), seen=new Map();
  function find(i){while(parent[i]!==i)i=parent[i];return i;}
  for(let i=0;i<pos.count;i++){
    const key=[pos.getX(i),pos.getY(i),pos.getZ(i)].map(x=>Math.round(x*1e5)).join(',');
    parent[i]=seen.get(key)??i; seen.set(key,parent[i]);
  }
  const f=geo.index.array;
  for(let i=0;i<f.length;i++){
    const a=f[i],b=f[i%3===2?i-2:i+1];
    if(pos.getY(a)<limit && pos.getY(b)<limit)parent[find(a)]=find(b);
  }
  const arms=new Set(),legs=new Set();
  for(let i=0;i<pos.count;i++){
    const y=pos.getY(i);
    if(y<.1)legs.add(find(i));
    if(y>.86 && y<1.01 && Math.abs(pos.getX(i))>.39)arms.add(find(i));
  }
  return Array.from(parent,(_,i)=>arms.has(find(i))?'arm':legs.has(find(i))?'leg':'body');
}

function skeleton(source) {
  const geo=source.geometry.clone(), pos=geo.attributes.position;
  const upper=regions(geo,1.53), lower=regions(geo,1.04);
  const bones=[], pivots=[];
  function joint(name,parent,x,y,z=0){
    const b=new THREE.Bone(), pivot=new V(x,y,z);
    b.name=name; b.position.copy(pivot);
    if(parent){ parent.add(b); b.position.sub(pivots[bones.indexOf(parent)]); }
    bones.push(b); pivots.push(pivot); return b;
  }
  const hips=joint('hips',null,0,1.04), body=joint('body',hips,0,1.17);
  const head=joint('head',body,0,1.69);
  const arms=[],legs=[],knees=[],feet=[],elbows=[];
  for(const s of [-1,1]){
    arms.push(joint('arm'+s,body,.322*s,1.58));
    elbows.push(joint('elbow'+s,arms.at(-1),.408*s,1.267));
    legs.push(joint('leg'+s,hips,.161*s,1.054));
    knees.push(joint('knee'+s,legs.at(-1),.23*s,.593));
    feet.push(joint('foot'+s,knees.at(-1),.285*s,.164));
  }
  const hand=joint('hand',elbows[0],-.42,.994);
  const idx=new Uint16Array(pos.count*4), weights=new Float32Array(pos.count*4);
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i), side=+(x>0), ax=Math.abs(x);
    let b=body,c=hips,k=ease((y-1.04)/.21);
    if(y>1.685 && ax<.15){ b=head; c=body; k=ease((y-1.685)/.06); }
    else if(x<0 && (lower[i]==='arm'||Math.abs(z)>.45)){
      b=hand; k=1;
    } else if(upper[i]==='arm'){
      b=elbows[side]; c=arms[side]; k=ease((1.37-y)/.18);
      if(y>1.43){ b=arms[side]; c=body; k=ease((1.57-y)/.14); }
    } else if(lower[i]==='leg'){
      if(y<.29){ b=feet[side]; c=knees[side]; k=ease((.29-y)/.12); }
      else { b=knees[side]; c=legs[side]; k=ease((.68-y)/.145); }
    }
    idx[i*4]=bones.indexOf(b); idx[i*4+1]=bones.indexOf(c);
    weights[i*4]=k; weights[i*4+1]=1-k;
  }
  geo.setAttribute('skinIndex',new THREE.BufferAttribute(idx,4));
  geo.setAttribute('skinWeight',new THREE.BufferAttribute(weights,4));
  const mesh=new THREE.SkinnedMesh(geo,source.material.clone());
  mesh.add(hips); mesh.bind(new THREE.Skeleton(bones)); mesh.frustumCulled=false;
  return {mesh,hips,body,head,arms,elbows,hand,legs,knees,feet};
}

// Две кости в продольной плоскости. Длины от бедра до колена и от колена до ботинка.
function plant(r,i,drop,z,raise,toe){
  const thigh=.461, shin=.429;
  const y=thigh+shin-drop-raise;
  const knee=Math.acos(THREE.MathUtils.clamp((y*y+z*z-thigh*thigh-shin*shin)/(2*thigh*shin),-1,1));
  const hip=-Math.atan2(z,y)-Math.atan2(shin*Math.sin(knee),thigh+shin*Math.cos(knee));
  r.legs[i].rotation.x=hip;
  r.knees[i].rotation.x=knee;
  r.feet[i].rotation.x=toe-hip-knee;
}

// Обычные стражи сохраняют свой темп. У босса вторая фаза ускоряет и серии.
const standard={run:1,turn:5.6,track:7,lock:.52,rest:1,pause:.2};
const assault={run:1.45,turn:9,track:10,lock:.82,rest:.52,pause:.035};
const fury={run:1.82,turn:12,track:14,lock:.9,rest:.37,pause:.015};

export class Guardian {
  constructor(b,asset){
    this.b=b;
    this.tempo=b.isBoss?assault:standard;
    this.step=0; this.wait=.72; this.recent=[];
    if(!asset)return;
    this.rig=skeleton(asset.getObjectByProperty('isMesh',true));
    this.scale=b.height/2.08333;
    this.rig.mesh.scale.setScalar(this.scale);
    b.group.add(this.rig.mesh);
    this.trail=new WeaponTrail(new V(0,0,.85*this.scale),new V(0,-.18,1.96*this.scale),true);
    W.room.group.add(this.trail.mesh);
    this.pose(0);
  }
  enrage(){
    this.enraged=true;
    this.tempo=fury;
    audio.syn('guardShield',{pos:this.b.pos,vol:.8});
    this.shield=8;
    this.surge=0;
    this.wait=Math.min(this.wait,.08);
    W.shake=Math.max(W.shake,.35);
    audio.syn('foghorn',{pos:this.b.pos,vol:.75});
  }
  begin(name,dist){
    const b=this.b, base=GUARD_MOVES[name];
    // Сохраняем исходную фазу уже начатого приёма при переходе через половину HP.
    const m={...base,rest:base.rest*this.tempo.rest};
    if(this.enraged && name==='spiral')m.active=.96;
    this.action={name,m,time:0,hit:0,dir:b.forward(),travel:Math.min(m.travel,dist+(name==='rush'?2.15:0))};
    if(name==='spiral')this.action.travel=Math.min(m.travel,dist+1.25);
    if(m.speed)audio.syn('guardDrive',{pos:b.pos,vol:.7,spin:name==='spiral'});
    this.recent.unshift(name); this.recent.length=Math.min(2,this.recent.length);
    b.lastMove=name; b.vel.set(0,0,0);
    audio.syn('metal',{pos:b.chestPos(),pitch:m.speed ? .68 : 1.1,vol:.45});
  }
  choose(dist){
    const pool=dist>3.1?['rush','vault']:['cut','back','cross','cleave','wheel',...(dist>2?['rush']:[])];
    if(this.b.isBoss && dist>3.1){
      // По одному каждого вида на тройку сближений, с новым порядком и без дубля на стыке.
      if(!this.approaches?.length)this.approaches=[...pool,'spiral'];
      const options=this.approaches.filter(id=>id!==this.b.lastMove);
      const id=options[Math.floor(Math.random()*options.length)]||this.approaches[0];
      this.approaches.splice(this.approaches.indexOf(id),1);
      this.begin(id,dist);
      return;
    }
    let list=pool.filter(x=>!this.recent.includes(x));
    if(!list.length)list=pool.filter(x=>x!==this.b.lastMove);
    // Ближняя связка после сближения. Повтор того же приёма исключён.
    if(this.enraged && dist<=3.1 && GUARD_MOVES[this.b.lastMove]?.speed)
      list=['cross','cut','back'].filter(id=>!this.recent.includes(id));
    this.begin(list[Math.floor(Math.random()*list.length)],dist);
  }
  stagger(){
    this.action=null; this.wait=1.1;
    this.b.vel.set(0,0,0);
    this.dazed=1.1;
  }
  update(dt){
    const b=this.b,p=W.player;
    if(b.dead){
      if(b.gibbed)return;
      if(this.trail)this.trail.mesh.visible=false;
      this.fall=(this.fall||0)+dt;
      const k=ease(this.fall/.68);
      b.group.rotation.x=-1.52*k;
      b.group.position.y=b.pos.y+.18*k;
      return;
    }
    if(this.shield>0){
      this.surge+=dt;
      this.shield=Math.max(0,this.shield-dt);
      if(this.shield<1e-7){this.shield=0;audio.syn('guardShield',{pos:b.pos,off:true,vol:.7});}
    }
    if(this.dazed>0){
      this.dazed-=dt; this.wait=0; b.integrate(dt); this.pose(dt); return;
    }
    b.flash-=dt;
    const to=p.pos.clone().sub(b.pos).setY(0),dist=to.length();
    const a=this.action;
    if(!a){
      this.wait-=dt;
      b.face(p.pos,dt,this.tempo.turn);
      const clear=W.phys.los(b.chestPos(),p.chestPos(),GROUPS.rayStatic);
      const path=(!clear||b.stuck>.45)&&W.nav?.flowDir(b.pos,p.pos);
      b.vel.copy(path||to.normalize()).multiplyScalar(dist>2.12||!clear?b.def.spd*this.tempo.run:0);
      if(this.wait<=0 && clear && dist<10.5 && b.forward().dot(to.normalize())>.68)this.choose(dist);
      b.integrate(dt);
    }else{
      const {m,name}=a, prev=(a.time-m.wind)/m.active;
      a.time+=dt;
      const t=(a.time-m.wind)/m.active;
      if(a.time<m.wind*this.tempo.lock){ b.face(p.pos,dt,this.tempo.track); a.dir=b.forward(); }
      // Фиксированный курс до конца восстановления, включая промахи.
      b.vel.set(0,0,0);
      if(m.speed && dt>0 && t>0 && prev<1){
        const progress=u=>name==='vault'?ease(u/.8):sat(u);
        b.vel.copy(a.dir).multiplyScalar((progress(t)-progress(prev))*a.travel/dt);
      }
      // Не позволяем рывку уйти за арену в тоннель поезда.
      for (const [axis,extent] of [['x',W.room.hw],['z',W.room.hd]]) {
        const speed=b.vel[axis], edge=extent-b.radius;
        if(speed && dt>0) b.vel[axis]=Math.sign(speed)*Math.min(Math.abs(speed),Math.max(0,edge-Math.sign(speed)*b.pos[axis])/dt);
      }
      b.integrate(dt);
      for(let i=0;i<m.hits.length;i++){
        const cue=name==='spiral'?i/3:i===1?.59:0;
        if(prev<cue && t>=cue)audio.syn('guardSlash',{pos:b.chestPos(),vol:.82,pitch:(m.dmg>=17?.78:1)+i*.13});
      }
      if(prev<1 && t>=1 && m.speed)audio.syn('thud',{pos:b.pos,vol:.83,pitch:.83});
      if((name==='vault'||name==='cleave') && prev<m.hits[0][0] && t>=m.hits[0][0]){
        audio.syn('thud',{pos:b.pos,vol:1,pitch:.67});
        W.fx?.dust(b.pos,10); W.shake=Math.max(W.shake,.23);
        audio.syn('metal',{pos:b.pos,pitch:.6,vol:1});
      }
      for(let i=0;i<m.hits.length;i++){
        const [start,end]=m.hits[i];
        if(t<start||prev>end||(a.hit&(1<<i))||p.rolling||p.dead)continue;
        const delta=p.pos.clone().sub(b.pos);
        if(Math.abs(delta.y)>1.55)continue;
        delta.y=0;
        if(delta.length()>m.reach || delta.normalize().dot(a.dir)<Math.cos(m.arc))continue;
        if(!W.phys.los(b.chestPos(),p.chestPos(),GROUPS.rayStatic))continue;
        a.hit|=1<<i;
        p.damage(m.dmg*b.dmgMul,{dir:delta,melee:true,source:b,push:m.speed?9:5});
      }
      if(a.time>=m.wind+m.active+m.rest){this.action=null;this.wait=this.tempo.pause;}
    }
    this.pose(dt);
  }
  pose(dt){
    const b=this.b, a=this.action, r=this.rig;
    if(!r){ b.group.position.copy(b.pos); b.model.rotation.y=b.yaw; return; }
    const speed=a?0:Math.hypot(b.vel.x,b.vel.z);
    this.gait=THREE.MathUtils.damp(this.gait||0,Math.min(1,speed/3),16,dt);
    this.heat=THREE.MathUtils.damp(this.heat||0,this.enraged?1:0,6,dt);
    this.clock=(this.clock||0)+dt*(2.8+this.heat*1.5);
    const breath=Math.sin(this.clock),heat=this.heat,walk=this.gait;
    this.step+=dt*(speed*2.8/this.scale+walk*1.8);
    const stride=Math.sin(this.step)*walk;
    let brace=0,drive=0,impact=0,turnStep=0,air=0,coil=0,rebound=0,lunge=0,push=0;
    const sway=Math.cos(this.step)*walk;
    let twist=0, lean=.06, lower=0, lift=.17, swing=-.19, pitch=.12, spin=0, jump=0, sweep=false, wind=0;
    if(a){
      const {name,m,time}=a, u=(time-m.wind)/m.active;
      const rest=sat((time-m.wind-m.active)/m.rest);
      const hold=1-ease((rest-.48)/.52);
      const prep=ease(time/m.wind)*hold;
      const hit=ease(u)*hold;
      wind=prep*(1-ease(u*3));
      // След от конца замаха до завершения проводки, включая оба взмаха серии.
      sweep=time>=m.wind-.035 && u<=1.05;
      // Подсед перед отрывом. Импульс затухает в начале восстановления.
      const load=time/m.wind;
      coil=ease(load/.7)*(1-ease((load-.76)/.38));
      brace=prep;
      const follow=Math.max(0,rest);
      rebound=Math.sin(follow*2*Math.PI)*Math.exp(-4*follow);
      impact=ease((u-.77)/.23)*(1-ease(rest/.58));
      drive=hit;
      const tired=ease(rest*5)*hold;
      lower=.09*prep+.15*tired; lean+=.26*tired;
      if(name==='wheel'||name==='spiral'){
        const turns=name==='spiral'?3:1;
        const phase=sat(u)*turns,partial=phase%1;
        spin=2*Math.PI*(Math.floor(phase)+ease(partial));
        turnStep=phase*2*Math.PI;
        if(turns===3){
          const pulse=Math.sin(phase*Math.PI)**2;
          lower+=pulse*.11;lean+=pulse*.14;
          lift+=.22*Math.sin(phase*Math.PI);
          pitch+=.18*Math.sin(phase*Math.PI);
        }
        twist=-.95*prep+.9*hit; lift+=.52*prep; swing-=1.23*prep; pitch-=.15*prep;
        lower+=.12*prep;
      }else if(name==='rush'){
        push=Math.sin(Math.PI*sat(u));
        lunge=(ease(u/.32)-ease((rest-.2)/.65));
        lean+=.22*push;
        twist=-.71*prep+.92*ease(u*4)*hold;
        lift+=.25*prep+.61*ease(u*5)*hold;
        swing+=.27*prep; pitch-=.15*prep;
        lean+=.41*hit; lower+=.11*prep;
      }else if(name==='cleave'||name==='vault'){
        const vault=name==='vault', peak=vault?ease((u-.58)/.26)*hold:hit;
        air=vault?Math.sin(Math.PI*sat(u/.8)):0;
        jump=air*.64;
        lift+=1.54*prep-1.11*peak; pitch+=-1.26*prep+1.37*peak;
        swing+=.34*prep; twist=-.33*prep+.56*peak;
        lean+=-.25*prep+.74*peak; lower+=.13*peak;
      }else{
        const rev=name==='back'?-1:1;
        const arc=name==='cross'?ease(u/.37)-ease((u-.59)/.41):ease(u);
        const turn=rev*(2*arc-1)*prep;
        drive=rev*arc*hold;
        twist=.72*turn; swing+=1.05*turn;
        lift+=.54*prep+.19*turn;
        pitch+=name==='back'?-.22*turn:.17*turn;
        lean+=.16*hit;
      }
    }
    if(this.dazed>0){const k=ease(this.dazed/.45); lower=.28*k;lean+=.64*k;}
    // Плечи ведут клинок, свободная рука уравновешивает замах.
    const idle=1-brace;
    // При включении щита расправляет плечи. Урон даёт короткую отдачу без сброса атаки.
    const surge=this.shield>0 ? Math.sin(Math.PI*sat(this.surge/.66))**2:0;
    this.flinch=THREE.MathUtils.damp(this.flinch||0,b.flash>0?1:0,b.flash>0?33:14,dt);
    lean-=.18*surge+.083*this.flinch*idle;
    const shift=.044*sway+.046*twist+.012*breath*idle;
    lean+=idle*(.018*breath+.13*heat+.19*walk)+.075*coil+.16*rebound;
    twist+=idle*(.13*stride+.06*Math.sin(this.clock*.53))+.15*rebound*drive;
    lift+=idle*(.038*breath+.23*heat)+.08*coil-.19*rebound;
    swing+=.12*rebound+.05*idle*Math.sin(this.clock-.7);
    pitch+=.12*rebound-.055*idle*breath;
    const drop=.048+.038*heat*idle+.06*coil+.079*impact+.43*lower+
      walk*(.073+.038*Math.cos(this.step*2));
    b.group.position.copy(b.pos);
    this.spin=spin; this.jump=jump*this.scale;
    r.mesh.rotation.y=b.yaw+spin;
    r.mesh.position.y=(jump-drop)*this.scale;
    r.hips.position.x=shift;
    r.body.rotation.set(lean,twist,-.12*twist-.055*sway,'YXZ');
    const target=W.player?.pos;
    const angle=target?Math.atan2(target.x-b.pos.x,target.z-b.pos.z)-b.yaw:0;
    const watch=THREE.MathUtils.clamp(Math.atan2(Math.sin(angle),Math.cos(angle)),-.62,.62);
    this.gaze=THREE.MathUtils.damp(this.gaze||0,watch*(1-brace*.8),11,dt);
    r.head.rotation.set(-lean*.65+.06*heat+.045*breath,this.gaze-twist*.76,.07*twist);
    r.arms[0].rotation.set(-lift+.12*stride,0,-.17-.23*wind);
    r.elbows[0].rotation.x=-.19-.24*wind;
    r.hand.rotation.set(pitch+lift+.19+.24*wind-lean,swing,.1*twist,'XYZ');
    r.arms[1].rotation.set(-.2-.56*stride-.53*wind+.61*drive+.18*rebound,-.24*twist,.18+.32*wind+.31*brace+.12*heat+.87*surge);
    r.elbows[1].rotation.x=-.36-.46*wind-.33*heat-.32*walk-.07*breath;
    for(let i=0;i<2;i++){
      const s=i?1:-1;
      const swingFoot=Math.max(0,s*sway);
      const pivot=Math.max(0,s*Math.sin(turnStep));
      const raise=.17*swingFoot+.12*pivot+air*(.22+s*.12)+(i===0?.19*push:0);
      const z=s*(.105+.1*brace+.1*drive+.35*stride-.105*walk+.105*lunge)+air*s*.18;
      plant(r,i,drop,z,raise,.22*swingFoot+.28*air+(i===0?.42*push:0));
    }
    r.mesh.material.emissive.setHex(b.flash>0?0x852727:0x000000);
    const light=r.mesh.material.emissive;
    if(this.shield>0){
      const glow=(.34+.1*Math.sin(this.shield*7))*Math.min(1,this.shield*3);
      light.setRGB(glow,glow,glow);
    }else if(this.enraged) light.r+=.12;
    light.r+=wind*.22;
    r.mesh.updateWorldMatrix(true,true);
    this.trail.sample(r.hand,sweep);
    this.trail.update();
  }
}
