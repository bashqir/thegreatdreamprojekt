import * as T from 'three';
import { W } from './state.js';
import { audio } from './audio.js';
import { GROUPS } from './physics.js';

const clamp=x=>Math.min(1,Math.max(0,x));
const V=(...a)=>new T.Vector3(...a);
const strikeSpeed=1.18;
const moves=[
  {hits:[.29],end:.67,reach:1.75,dmg:12},
  {hits:[.38,.65],end:1.12,reach:1.85,dmg:10},
  {hits:[.54],end:1.18,reach:1.6,dmg:23}
];
const kinds=[['table_round','table','table_coffee'],['stool','chair','ottoman','club_beanbag'],['club_sectional','club_booth']];
function release(pr){
  // Room-local removal only. destroyProp would persist the damage and drop loot.
  pr.alive=false;
  if(pr.rec){W.phys.removeRec(pr.rec);pr.rec=null;}
  if(pr.fixed){
    for(const [handle,owner] of W.phys.colliderOwner){
      if(owner!==pr)continue;
      const col=W.phys.world.getCollider(handle);
      if(col)W.phys.removeBody(col.parent(),col);
    }
    pr.fixed=null;
  }
}
function lift(pr){
  const obj=pr.obj,box=new T.Box3().setFromObject(obj),g=new T.Group();
  box.getCenter(g.position);
  W.room.group.add(g);release(pr);g.attach(obj);
  for(const item of W.room.props){
    if(!item.alive||!item.obj||!['bottle','can','beer_can','liquor','club_hookah','tin','can_crushed'].includes(item.id))continue;
    if(item.y>=box.max.y-.15&&item.y<box.max.y+.18&&item.x>=box.min.x&&item.x<=box.max.x&&item.z>=box.min.z&&item.z<=box.max.z){
      release(item);g.attach(item.obj);
    }
  }
  const size=box.getSize(V()).multiplyScalar(.46);
  return {g,start:g.position.clone(),size,heavy:size.length()>1};
}
function drop(item,dir=V()){
  const {g,size}=item;
  const {body}=W.phys.dynamic(g,{type:'box',hx:size.x,hy:size.y,hz:size.z},{density:38,ccd:true,ldamp:1.3,adamp:1.6});
  body.setLinvel(dir.clone().multiplyScalar(2.4),true);
  body.setAngvel(V(3,1,2),true);
  audio.syn('clank',{pos:g.position,vol:.8});
}
export class Brawl {
  constructor(b){
    this.b=b;this.turn=0;this.kind=0;this.t=0;this.mode='open';this.skip=new Set();
  }
  // Before the encounter she is a visitor. Only a clear sight line starts dialogue.
  search(dt){
    const b=this.b,p=W.player;
    if(!this.seek)this.seek={wait:6,distance:0,scan:0,check:0,turn:1};
    const s=this.seek;
    b.vel.set(0,0,0);
    if((s.wait-=dt)>0){b.animate(dt);return false;}
    const dist=b.pos.distanceTo(p.pos);
    if((s.check-=dt)<=0){
      s.check=.12;
      const bearing=Math.atan2(p.pos.x-b.pos.x,p.pos.z-b.pos.z);
      const facing=Math.cos(bearing-b.yaw-(s.look||0));
      s.sees=(dist<3.6 || facing>.12) && W.phys.los(b.chestPos(),p.headPos(),GROUPS.rayStatic);
      if(s.sees){
        s.last=p.pos.clone();s.scan=0;s.distance=0;
        if(dist<3.45 && Math.abs(p.pos.y-b.pos.y)<.8){
          b.face(p.pos,dt,20);this.path=null;this.route=0;
          return true;
        }
      }
    }
    const before=b.pos.clone();
    if(s.scan>0){
      s.scan-=dt;
      s.look=s.turn*Math.sin((1-s.scan/1.85)*Math.PI*2)*1.12;
      b.yaw+=s.look*dt*.8;
    }else{
      // Follow the last sighting or check the part of the room where footsteps came from.
      if(!s.target || s.sees){
        s.target=s.last || p.pos.clone();
        if(!s.sees)this.route=0;
      }
      s.look=s.sees?0:.46*Math.sin(s.distance*1.35);
      this.chase(s.target,dt,s.sees?2.45:1.55);
      if(!s.sees && (s.distance>=5.6 || b.pos.distanceTo(s.target)<1 || b.stuck>.55)){
        s.scan=1.85;s.turn*=-1;s.distance=0;s.target=s.last=null;
        b.vel.set(0,0,0);
      }
    }
    b.integrate(dt);s.distance+=before.distanceTo(b.pos);b.animate(dt);
    const a=b.yaw+s.look;
    b.rig?.headLook(s.sees?p.headPos():V(b.pos.x+Math.sin(a)*3,b.pos.y+1.5,b.pos.z+Math.cos(a)*3),.95,1.15);
    return false;
  }
  finish(){
    if(this.item)drop(this.item);
    this.item=null;
  }
  start(mode){
    this.t=0;this.mode=mode;this.path=null;this.route=0;
  }
  chase(target,dt,speed){
    const b=this.b;
    if((this.route-=dt)<=0){
      this.route=.36;
      const dest=target.clone();dest.y+=.8;
      this.path=W.nav&&(!W.phys.los(b.chestPos(),dest,GROUPS.rayStatic)||b.stuck>.2)?W.nav.path(b.pos,target):null;
    }
    while(this.path?.length&&this.path[0].distanceTo(b.pos)<.65)this.path.shift();
    const next=this.path?.[0]||target;
    b.face(next,dt,14);
    b.vel.copy(next).sub(b.pos).setY(0).normalize().multiplyScalar(speed);
  }
  pick(){
    const b=this.b;
    for(let i=0;i<kinds.length;i++){
      const list=kinds[this.kind++%kinds.length];
      let best,score=Infinity;
      for(const pr of W.room.props){
        if(pr===W.room.hangakuSeat||!pr.alive||!pr.obj?.parent||!list.includes(pr.id)||this.skip.has(pr))continue;
        const d=Math.hypot(pr.x-b.pos.x,pr.z-b.pos.z)+Math.abs(pr.y-b.pos.y)*6;
        if(d<score){score=d;best=pr;}
      }
      if(best)return best;
    }
  }
  tick(dt){
    const b=this.b,p=W.player;
    b.vel.set(0,0,0);
    if(b.clubIntro)return;
    // Advance both the strike pose and its hit events on the same clock.
    this.t+=dt*(this.mode==='strike'?strikeSpeed:1);
    const t=this.t;
    const partner=W.allies?.find(a=>!a.dead&&!a.lost);
    if(this.mode==='open'||(partner&&!this.ally&&!this.item)){
      const a=partner;
      if(!a){this.start('hunt');return;}
      this.ally=a;
      const at=b.pos.clone().addScaledVector(b.forward(),1.42);
      a.pos.copy(at);a.vel.set(0,0,0);a.yaw=b.yaw+Math.PI;
      if(a.ch)W.phys.placeCharacter(a.ch,at.x,at.y+.8,at.z);
      this.attack(1);return;
    }
    if(this.mode==='strike'){
      const m=moves[this.move],a=this.ally,target=a||p,hit=m.hits[this.index];
      if(t<m.hits[0]-.12)b.face(target.pos,dt,17);
      if(hit!=null&&t>hit-.14){
        const f=b.forward();
        b.vel.copy(f).multiplyScalar((this.move===2?6:3.2)*strikeSpeed);
        if(t>=hit){
          this.index++;
          audio.syn('swoosh',{pos:b.pos});
          const d=target.pos.clone().sub(b.pos);
          if(a){
            if(!a.dead)a.down({dir:f});
            this.ally=null;this.start('open');
          }else if(d.length()<m.reach&&d.normalize().dot(f)>.34&&W.phys.los(b.chestPos(),p.chestPos(),GROUPS.rayStatic)){
            p.damage(m.dmg*b.dmgMul,{dir:f,source:b,melee:true,push:this.move===2?10:4});
          }else return;
          W.shake=.28;audio.syn('thud',{pos:target.pos});
        }
      }
      if(t>=m.end)this.start('hunt');
      return;
    }
    if(this.mode==='fetch'){
      const pr=this.prop,at=V(pr.x,pr.y,pr.z);
      if(!pr.alive||t>3.5){this.skip.add(pr);this.start('hunt');this.fallback=true;return;}
      if(at.distanceTo(b.pos)>Math.max(1.55,Math.min(2.3,(pr.fw||1)*.55+.72))||Math.abs(at.y-b.pos.y)>1){
        this.chase(at,dt,7);return;
      }
      this.item=lift(pr);this.start('lift');audio.syn('thud',{pos:b.pos});return;
    }
    if(this.mode==='lift'){
      const item=this.item,dur=item.heavy?1.13:.84;
      b.face(p.pos,dt,10);
      const u=clamp(t/dur),k=clamp(u*1.6);
      item.g.position.lerpVectors(item.start,b.pos.clone().add(V(0,2.1,0)).addScaledVector(b.forward(),.48+.38*Math.sin(u*6)),k*k*(3-2*k));
      item.g.rotation.z=.23*Math.sin(u*4);
      if(u>=1){
        item.start.copy(item.g.position);item.end=p.chestPos().clone();
        item.dur=Math.max(.24,item.start.distanceTo(item.end)/(item.heavy?18:24));
        this.start('flight');audio.syn('swoosh',{pos:b.pos});
      }
      return;
    }
    if(this.mode==='flight'){
      const item=this.item,g=item.g,u=clamp(t/item.dur);
      const next=item.start.clone().lerp(item.end,u);
      next.y+=4*u*(1-u)*Math.min(1.65,item.dur*1.3);
      const delta=next.clone().sub(g.position),len=delta.length(),dir=delta.normalize();
      const wall=len&&W.phys.ray(g.position,dir,len,GROUPS.rayStatic);
      const closest=new T.Line3(g.position,next).closestPointToPoint(p.chestPos(),true,V());
      const hit=!wall&&closest.distanceTo(p.chestPos())<(item.heavy?1.12:.72);
      g.position.copy(wall?wall.point:next);g.rotation.x+=dt*6;g.rotation.z+=dt*3;
      if(hit||wall||u>=1){
        if(hit)p.damage((item.heavy?29:18)*b.dmgMul,{dir,source:b,push:9});
        drop(item,wall?V():dir);this.item=null;W.shake=.22;this.start('rest');
      }
      return;
    }
    if(this.mode==='rest'){if(t>.41)this.start('hunt');return;}
    if(b.phase>=2&&!this.fallback){
      this.prop=this.pick();
      if(this.prop){this.start('fetch');return;}
    }
    if(b.pos.distanceTo(p.pos)>2.05){this.chase(p.pos,dt,6.2);if(t>3)this.fallback=false;return;}
    this.fallback=false;this.skip.clear();this.attack(this.turn++%3);
  }
  attack(move){this.start('strike');this.move=move;this.index=0;}
  pose(){
    const b=this.b,r=b.rig;
    if(!r||b.clubIntro)return;
    const f=b.forward(),side=V(f.z,0,-f.x),t=this.t;
    const strike=this.mode==='strike',head=strike&&this.move===2;
    const lift=this.mode==='lift',u=lift?t/(this.item.heavy?1.13:.84):0;
    const swing=hit=>Math.max(0,1-Math.abs(t-hit)/.17);
    const jab=strike?swing(moves[this.move].hits[0]):0,hook=strike&&this.move===1?swing(.65):0;
    const lean=head?1.05*jab-.24:lift?.65*Math.cos(Math.PI*u):.22*(jab+hook);
    r.bend('chest',side,lean);r.bend('neck',side,head?.46*jab:0);
    r.bend('spine',V(0,1,0),head?0:.46*(jab-hook));
    for(const k of [-1,1]){
      const push=head?0:k===1?jab:hook;
      const wrist=b.pos.clone().addScaledVector(side,k*(lift?.33:.21-.12*push)).addScaledVector(f,lift?.48+.33*Math.sin(u*6):.3+.64*push);
      wrist.y+=lift?.65+1.37*Math.sin(u*1.92):1.31-.16*push;
      r.armIK(k===1?'R':'L',wrist,b.pos.clone().addScaledVector(side,k*.56).add(V(0,.64,0)),strike||lift?1:.68);
    }
  }
}
