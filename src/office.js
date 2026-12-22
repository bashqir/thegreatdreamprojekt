import * as T from 'three';
import { W } from './state.js';
import { audio } from './audio.js';
import { ASSETS } from './assets.js';
import { Nav } from './ai.js';
import { Life } from './life.js';
import { makeRng } from './util.js';
import {automation} from './office-automation.js';
import { officeRig } from './office-staff.js';

const sprayMat = new T.LineBasicMaterial({color:0xb1def5,transparent:true,opacity:.26,depthWrite:false});
const steel = new T.MeshBasicMaterial({color:0x626574});
const bulb = new T.MeshBasicMaterial({color:0xdc4936});
const wet = new T.MeshBasicMaterial({color:0x7197b0,transparent:true,opacity:.08,depthWrite:false});
function sprinklers(room) {
  const nx=Math.ceil(room.w/5), nz=Math.ceil(room.d/5), n=nx*nz;
  const heads=new T.InstancedMesh(new T.CylinderGeometry(.13,.065,.09,8),steel,n);
  const bulbs=new T.InstancedMesh(new T.CylinderGeometry(.04,.06,.085,6),bulb,n);
  const drops=[], m=new T.Matrix4(), h=room.H-.13;
  // Отдельный поток для эффекта, чтобы его плотность не влияла на расстановку сотрудников.
  const waterRng=makeRng(room.cell.seed+20052);
  const depth=Math.max(0,Math.min(.72,h-2.15));
  for(let i=0;i<n;i++) {
    const x=(i%nx+.5)*room.w/nx-room.hw, z=(Math.floor(i/nx)+.5)*room.d/nz-room.hd;
    heads.setMatrixAt(i,m.makeTranslation(x,h+.08,z));
    bulbs.setMatrixAt(i,m.makeTranslation(x,h,z));
    for(let k=0;k<9;k++) {
      const mist=k<8;
      const a=waterRng()*Math.PI/4+(mist?k*Math.PI/4:i*2.4), r=mist ? .65+waterRng()*.55 : 1.35*waterRng();
      drops.push({x,z,dx:Math.cos(a)*r,dz:Math.sin(a)*r,phase:waterRng(),
        speed:mist ? 2.5+waterRng() : 1.15+waterRng()*.35, fall:mist ? depth : h, span:mist ? .135 : .012});

    }
  }
  const pos=new T.BufferAttribute(new Float32Array(drops.length*6),3).setUsage(T.DynamicDrawUsage);
  const spray=new T.LineSegments(new T.BufferGeometry().setAttribute('position',pos),sprayMat);
  spray.frustumCulled=false;
  const sheen=new T.Mesh(new T.PlaneGeometry(room.w,room.d),wet);
  sheen.rotation.x=-Math.PI/2;sheen.position.y=.008;
  spray.visible=sheen.visible=false;
  room.group.add(heads,bulbs,spray,sheen);
  const state={left:0, heads, bulbs, spray, sheen, start(){
    if(!this.left) {
      spray.visible=sheen.visible=true;
      this.sound=audio.emitter('water',new T.Vector3(0,h,0));
      for(const actor of [W.player,...W.enemies,...(W.allies||[])]) {
        if(actor?.burnT>0) actor.burnT=actor.burnDps=0;
      }
    }
    this.left=12;
  }, update(dt){
    if(!this.left)return;
    this.left=Math.max(0,this.left-dt);
    if(!this.left){
      spray.visible=sheen.visible=false;
      this.sound.stop();
      const i=audio.emitters.indexOf(this.sound);
      if(i>=0)audio.emitters.splice(i,1);
      return;
    }
    let i=0;
    for(const d of drops){
      const f=d.phase=(d.phase+dt*d.speed)%1, t=Math.min(1,f+d.span);
      pos.setXYZ(i++,d.x+d.dx*f,h-d.fall*f*f,d.z+d.dz*f);
      pos.setXYZ(i++,d.x+d.dx*t,h-d.fall*t*t,d.z+d.dz*t);
    }
    pos.needsUpdate=true;
  }};
  return state;
}

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
function danger(p) {
  let d=distance(p,W.player.pos);
  for(const e of W.enemies) if(!e.dead&&!e.removed&&e.pos)d=Math.min(d,distance(p,e.pos));
  return d;
}

// Собственный маршрут мирных NPC. Не меняет поле движения противников.
function escape(v,office) {
  const other=office.staff.find(q=>q!==v);
  const space=office.space, rng=office.rng;
  let best=-Infinity, goal=null;
  for(let i=0;i<36;i++){
    const p=space[Math.floor(rng()*space.length)], d=distance(p,v.pos);
    if(d<1.6)continue;
    const separation=other?Math.min(4,distance(p,other.goal||other.pos)):0;
    const advance=v.direction ? ((p.x-v.pos.x)*v.direction.x+(p.z-v.pos.z)*v.direction.z)/d : 0;
    const score=danger(p)+.42*separation-.10*d+advance+rng()*.6;
    if(score>best){best=score;goal=p;}
  }
  if(goal) {
    const path=office.nav.path(v.pos,goal);
    if(path?.length){v.path=path;v.goal=goal;}
  }
  v.rethink=.45+rng()*.35;
}

export function initOffice(room,builder) {
  if(W.zoneId!=='office'||!room.indoor)return;
  const rng=makeRng(room.cell.seed+20051), staff=[];
  // Обычная навигация позволяет расталкивать кресла. Прохожие их обходят.
  const block=room.block.slice();
  for(const p of builder.props){
    if(p.o.on||p.y>1.75||p.def.flat||p.def.solid===false||p.def.hang||p.def.ceil)continue;
    if(p.def.dyn||p.def.low)builder.rect(p.x,p.z,p.fw,p.fd,k=>{block[k]=1;});
  }
  const nav=new Nav({...room,block});
  const office=room.office={rng,staff,nav,space:[],water:sprinklers(room)};
  office.tech=automation(room,office);
  if(nav.multi)return;
  // Один связный участок, чтобы оба сотрудника могли обойти столы.
  const visited=new Set(), stride=nav.gx;
  for(let k=0;k<nav.soft.length;k++){
    if(nav.soft[k]||visited.has(k))continue;
    const queue=[k];visited.add(k);
    for(let i=0;i<queue.length;i++)for(const j of [queue[i]-1,queue[i]+1,queue[i]-stride,queue[i]+stride]){
      if(nav.soft[j]===0&&!visited.has(j)){visited.add(j);queue.push(j);}
    }
    if(queue.length>office.space.length)office.space=queue;
  }
  office.space=office.space.map(k=>nav.center(k%stride,Math.floor(k/stride)));
  if(!office.space.length)return;
  for(const model of ['Luna','Gvozd']){
    if(!ASSETS.residents[model])continue;
    const rig=officeRig(model), group=new T.Group();
    let best=-Infinity;
    for(const p of office.space) {
      const score=Math.min(5,danger(p),staff.length?distance(p,staff[0].pos):Infinity)+rng();
      if(score>best){group.position.copy(p);best=score;}
    }
    group.add(rig.root);room.group.add(group);
    const pos=group.position;
    group.rotation.y=Math.atan2(W.player.pos.x-pos.x,W.player.pos.z-pos.z);
    const life=new Life(rig,{role:'patron'});
    rig.update(0);life.snap();
    staff.push({model,rig,life,group,pos,path:[],rethink:0,panic:false});
  }
  updateOffice(0);
}

export function updateOffice(dt) {
  const room=W.room,office=room?.office;
  if(!office)return;
  office.water.update(dt);
  const panic=room.locked||W.enemies.some(e=>!e.dead&&!e.removed);
  office.tech.update(dt,panic);
  const look=panic?null:W.player.headPos();
  for(const v of office.staff) {
    if(panic!==v.panic){
      v.panic=panic;v.rig.fear?.(panic);v.path=[];v.rethink=0;v.goal=null;v.direction=null;
    }
    if(panic&&(v.rethink-=dt)<=0){
      if(!v.path.length||danger(v.goal)<danger(v.pos)-.6||danger(v.path[0])<1.3)escape(v,office);
      else v.rethink=.25;
    }
    const next=v.path[0], target=next||W.player.pos;
    const yaw=Math.atan2(target.x-v.pos.x,target.z-v.pos.z)-v.group.rotation.y;
    v.group.rotation.y+=Math.atan2(Math.sin(yaw),Math.cos(yaw))*(1-Math.exp(-dt*(panic?16:5)));
    const speed=v.model==='Luna'?4.5:4.15;
    if(next){
      const d=distance(v.pos,next);
      (v.direction ||= new T.Vector3()).subVectors(next,v.pos).setY(0).normalize();
      if(d<=dt*speed){v.pos.copy(next);v.path.shift();}
      else v.pos.lerp(next,dt*speed/d);
    }
    v.rig.locomotion(dt,next?1:0,0,next?speed:0);
    v.rig.update(dt);v.life.snap();
    v.life.update(dt,{work:false,still:!next,cower:panic&&!next});
    v.group.position.y=-v.life.drop;
    if(!panic)v.rig.headLook(look,.95,1.15);
    else if(next){
      v.life.rot('chest','right',-.19);
      v.life.rot('neck','up',.32*Math.sin(W.time*3+speed*8));
    }
  }
}
