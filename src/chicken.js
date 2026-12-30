// Живая курица существует только в текущей комнате. Не занимает место в отряде.
import * as THREE from 'three';
import { W } from './state.js';
import { GROUPS } from './physics.js';
import { chickenSprite } from './reloadanim.js';
import { doorAt } from './room.js';
import { audio } from './audio.js';

const flat = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
export function releaseChicken(player, dmg) {
  const pos = player.pos.clone(), dir = player.aimDir.clone().setY(0).normalize();
  const sprite = chickenSprite(.69);
  const ch = W.phys.character(pos.x,pos.y+.43,pos.z,.14,.08,0);
  ch.ctl.setApplyImpulsesToDynamicBodies(false);
  sprite.position.copy(pos).y += .36;
  W.room.group.add(sprite);
  const safe = pos.clone();
  let age=0, seek=0, bite=0, path=[], target=null, goal=null, leaving=false;
  let stride=0, vy=2.3, fade=0;
  function findExit() {
    const exits = [];
    W.room.cell.doors.forEach((open,i)=>{
      if(!open) return;
      const d = doorAt(W.room,i,.42);
      exits.push(new THREE.Vector3(d.x,d.y,d.z));
    });
    exits.sort((a,b)=>a.distanceToSquared(pos)-b.distanceToSquared(pos));
    return exits.find(p=>W.nav.path(pos,p)) || exits[0] || W.room.entry || player.pos;
  }
  function chooseTarget() {
    let best=Infinity;
    target=null;
    for(const e of W.enemies) {
      if(e.dead || e.removed || e.isAlly || e.isNest || e.def?.fly || !e.pos) continue;
      const d=e.pos.distanceToSquared(pos);
      if(d<best){ best=d; target=e; }
    }
    if(target) goal=target.pos;
    else if(!goal || flat(pos,goal)<.6 || !path.length) goal=W.nav.randomFree(pos,2);
  }
  W.hazards.push({
    update(dt) {
      age+=dt; seek-=dt; bite-=dt;
      if(age>=30 && !leaving) {
        leaving=true; target=null; goal=findExit(); seek=0;
      }
      if(leaving && (fade || pos.distanceTo(goal)<.95 || age>43)) {
        fade+=dt; sprite.scale.setScalar(.69*Math.max(0,1-fade*5));
        if(fade>=.2) this.done=true;
        return;
      }
      if(seek<=0 || target?.dead || target?.removed) {
        seek=.36;
        if(!leaving) chooseTarget();
        path=(goal && W.nav.path(pos,goal)) || [];
      }
      const close=target && pos.distanceTo(target.pos)<1.07 &&
        W.phys.los(sprite.position,target.chestPos(),GROUPS.rayWorld);
      if(close && bite<=0 && !W.run.hub) {
        bite=.52;
        const point=target.chestPos();
        target.damage(dmg,{point,dir:point.clone().sub(pos).normalize(),source:player,kind:'melee',push:.4});
        W.fx.sparks(point,3);
        audio.play('chick1',{pos,vol:.32,jit:.15});
      }
      while(path.length && flat(pos,path[0])<.35) path.shift();
      const next=path[0] || goal;
      const speed=age<.2 ? 8 : close || !next ? 0 : leaving ? 6.8 : 5.2;
      if(age>=.2 && next) {
        dir.copy(next).sub(pos).setY(0).normalize();
        if(W.nav.multi) { const ramp=W.nav.rampAim(pos,next); if(ramp)dir.copy(ramp); }
      }
      vy=ch.grounded && vy<=0 ? -1 : Math.max(-18,vy-18*dt);
      const n=W.phys.moveCharacter(ch,dir.x*speed*dt,vy*dt,dir.z*speed*dt,GROUPS.rayMove);
      pos.set(n.x,n.y-.22,n.z);
      stride+=dt*speed*4;
      sprite.position.copy(pos).y+=.34+.055*Math.abs(Math.sin(stride))+.17*Math.max(0,bite-.3)/.22;
      sprite.material.rotation=.13*Math.sin(stride)+.42*Math.max(0,bite-.32)/.2;
      if(ch.grounded) safe.copy(pos);
      if(pos.y < -(W.room.below||0)-6) {
        pos.copy(safe);
        W.phys.placeCharacter(ch,pos.x,pos.y+.28,pos.z);
        vy=0; seek=0;
        if(!leaving) { target=null; goal=null; }
      }
    },
    dispose() {
      sprite.removeFromParent(); sprite.material.dispose();
      W.phys.removeCharacter(ch);
    }
  });
}
