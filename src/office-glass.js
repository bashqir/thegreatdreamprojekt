import * as T from 'three';
import { W } from './state.js';
import { audio } from './audio.js';

export function breakPane(p,point=p.center){
  if(p.broken)return false;
  p.broken=true;p.mesh.visible=false;
  p.collider?.setEnabled(false);
  const state=W.room.cell.state ||= {};
  (state.brokenPanes ||= {})[p.key]=true;
  audio.syn('glass',{pos:point,vol:.95});
  W.fx?.chips(point,p.normal,0xabdeed,16);
  W.fx?.emit(point.x,point.y,point.z,7,{col:0xe1faff,speed:3,dir:p.normal,spread:.95,life:.65,size:.096,grav:14,bounce:.25});
  return true;
}
export function blastPanes(c,r){
  for(const p of W.room?.panes||[]){
    if(p.broken)continue;
    const [x,y,z,w,h,d]=p.box;
    const q=c.clone().clamp(new T.Vector3(x-w,y-h,z-d),new T.Vector3(x+w,y+h,z+d));
    const len=q.distanceTo(c);
    if(len>r)continue;
    const hit=W.phys.ray(c,q.clone().sub(c).normalize(),len+.05);
    if(!hit||hit.owner===p)breakPane(p,q);
  }
}

export function kickWindow(player,enemy){
  if(!W.room.panes?.length)return false;
  if(enemy&&(!enemy.def.lightKick||enemy.arrive||enemy.isBoss||enemy.dead||enemy.def.fly))return false;
  const dir=player.forward(),origin=(enemy||player).pos.clone();origin.y+=1.1;
  if(enemy){
    const delta=origin.clone().sub(player.pos).setY(0);
    if(delta.dot(dir)<=0||!W.phys.los(player.pos.clone().setY(origin.y),origin))return false;
  }
  for(const p of W.room.panes){
    const cos=-dir.dot(p.normal);
    if(cos<.707)continue;
    const t=origin.clone().sub(p.center).dot(p.normal)/cos;
    if(t<0||t>1.5)continue;
    const q=origin.clone().addScaledVector(dir,t);
    if(Math.hypot(q.x-p.center.x,q.z-p.center.z)>p.span/2-(enemy?.radius||.08)-.05)continue;
    const hit=W.phys.ray(origin,dir,t+.02);
    if(hit&&hit.owner!==p)continue;
    if(!enemy)return breakPane(p,q);
    // Событие смерти проходит внутри комнаты, за окном движется только модель.
    const start=enemy.pos.clone();
    enemy.die({kind:'window',dir,source:player});
    if(enemy.shadow)enemy.shadow.visible=false;
    W.hazards.push({t:0,update(dt){
      this.t+=dt;
      const f=this.t,dist=f*6.8;
      if(dist+.23>=t)breakPane(p,q);
      enemy.group.position.copy(start).addScaledVector(dir,dist);
      enemy.group.position.y+=6.8*f-10*f*f+.48*Math.min(1,f*9);
      enemy.group.rotation.set(-f*4,0,f*2.2,'YXZ');
      if(f>1.45)this.done=true;
    },dispose(){enemy.group.visible=false;}});
    return true;
  }
  return false;
}
