import * as T from 'three';
import {makeRng} from './util.js';
import {W} from './state.js';

function cleaner(room,office,p,bot){
  const rng=makeRng(room.cell.seed+317+Math.round(p.x*71+p.z*101));
  room.group.attach(bot);
  const home=bot.position.clone(),radius=p.o.radius||8;
  let path=[],timer=0,round=0,entry,goals;
  return dt=>{
    if(!p.alive){bot.visible=false;return;}
    timer-=dt;
    if(!path.length && timer<=0 && office.space.length){
      timer=.25;
      if(!goals){
        goals=office.space.filter(g=>g.distanceTo(home)<=radius);
        entry=goals.slice().sort((a,b)=>a.distanceToSquared(home)-b.distanceToSquared(home))
          .find(g=>W.phys.los(home.clone().setY(.12),g.clone().setY(.12)));
      }
      if(!entry)return;
      const returning=round>=3;
      const goal=returning?entry:goals[Math.floor(rng()*goals.length)];
      const launch=bot.position.distanceTo(home)<.06;
      path=office.nav.path(launch?entry:bot.position,goal)||[];
      if(launch)path.unshift(entry);
      if(returning){if(path.length||bot.position.distanceTo(entry)<.25)path.push(home);round=0;}
      else if(path.length)round++;
    }
    if(!path.length)return;
    const delta=path[0].clone().sub(bot.position).setY(0);
    const dist=delta.length();
    if(dist<.045){path.shift();if(!path.length)timer=round===0?3:.32;return;}
    delta.normalize();
    const origin=bot.position.clone();origin.y+=.095;
    const obstacle=W.phys.ray(origin,delta,.29);
    if(obstacle&&obstacle.owner!==p){path=[];timer=.3;round=0;return;}
    bot.position.addScaledVector(delta,Math.min(dist,dt*.93));
    const diff=Math.atan2(delta.x,delta.z)-bot.rotation.y;
    bot.rotation.y+=Math.atan2(Math.sin(diff),Math.cos(diff))*(1-Math.exp(-dt*9));
  };
}

export function automation(room,office){
  const ticks=[],cleanup=[];
  let count=0,clock=0;
  for(const p of room.props){
    if(!p.def.tech)continue;
    const obj=p.obj;
    const screen=obj.getObjectByName('screen'),city=obj.getObjectByName('city');
    const tint=obj.getObjectByName('tint'),claw=obj.getObjectByName('claw');
    const bot=obj.getObjectByName('cleaner');
    if(bot&&!office.nav.multi&&count++<2)ticks.push(cleaner(room,office,p,bot));
    if(city)cleanup.push(()=>city.dispose());
    if(tint){
      tint.material=tint.material.clone();
      cleanup.push(()=>tint.material.dispose());
    }
    if(p.id==='window_cleaner'){
      const pane=room.panes.filter(w=>!w.washer).sort((a,b)=>a.center.distanceToSquared(obj.position)-b.center.distanceToSquared(obj.position))[0];
      if(!pane){obj.visible=false;continue;}
      pane.washer=true;
      obj.position.copy(pane.center).addScaledVector(pane.normal,-.22);
      obj.rotation.y=Math.atan2(pane.normal.x,pane.normal.z);
      ticks.push(()=>{
        obj.visible=!pane.busy&&!pane.broken;
        obj.position.y=pane.center.y-.27+Math.sin(clock*.55)*(pane.h*.5-.34);
      });
    }
    if(screen||city||tint||claw)ticks.push((dt,panic)=>{
      if(!p.alive||!obj.visible)return;
      if(screen)screen.position.y=(p.id==='holo_desk'?1.14:1.85)+.018*Math.sin(Math.floor(clock*10)*.32+p.x);
      if(city)city.rotation.y+=dt*(panic?.09:.38);
      if(tint)tint.material.opacity=T.MathUtils.damp(tint.material.opacity,panic?.66:.26,5,dt);
      if(claw){
        const t=clock%7;
        claw.position.x=-.28+.66*(T.MathUtils.smoothstep(t,2,3.8)-T.MathUtils.smoothstep(t,5,6.8));
        claw.position.y=1.07+.11*Math.sin(Math.PI*T.MathUtils.smoothstep(t,2,3.8));
      }
    });
  }
  return {update(dt,panic){clock+=dt;for(const tick of ticks)tick(dt,panic);},
    dispose(){for(const fn of cleanup)fn();}};
}
