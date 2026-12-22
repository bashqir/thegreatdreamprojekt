// Киберкатана. Лента использует тот же материал и интерполяцию, что молот Канны.
import * as T from 'three';
import { W, emit } from './state.js';
import { ASSETS } from './assets.js';
import { audio } from './audio.js';
import { GROUPS } from './physics.js';
import { damageProp } from './combat.js';
import { WeaponTrail } from './weapontrail.js';

const up = new T.Vector3(0,1,0);
const ramp = (t,a,b) => T.MathUtils.smoothstep(t,a,b);
export function resetBlade(p) {
  if (!p.bladeFx) return;
  const {obj,trail}=p.bladeFx;
  obj.removeFromParent(); trail.mesh.removeFromParent(); trail.mesh.geometry.dispose();
  p.bladeFx=p.blade=null;
}

export function startBlade(p,thrust) {
  if (!p.bladeFx) {
    const obj=new T.Group(), model=ASSETS.cyberkatana.clone(true);
    model.position.y=-.22; obj.add(model);
    const trail=new WeaponTrail(new T.Vector3(0,.18,0),new T.Vector3(0,1.02,0));
    W.scene.add(obj,trail.mesh); p.bladeFx={obj,trail};
  }
  p.bladeFx.obj.visible=true;
  p.bladeFx.trail.clear();
  p.kickCd=thrust ? .88:.64;
  p.blade={thrust,t:0,dir:new T.Vector3(Math.sin(p.camYaw),0,Math.cos(p.camYaw)),hit:new Set()};
  p.showGun(false);
}

export function bladeMotion(p,dt) {
  const b=p.blade;
  if (!b) return;
  b.t+=dt;
  if (b.t >= .58) {
    p.blade=null; p.bladeFx.obj.visible=false; p.showGun(true);
    return;
  }
  if (!b.sound && b.t>=.12) {
    b.sound=true; audio.play(b.thrust?'kat_sw3':['kat_sw1','kat_sw2'],{vol:.85});
  }
  if (b.thrust && b.t>=.10 && b.t<.37) {
    const speed=18*ramp(b.t,.10,.155)*(1-ramp(b.t,.28,.37));
    p.vel.x=b.dir.x*speed; p.vel.z=b.dir.z*speed;
  }
}

export function bladeHit(p) {
  const b=p.blade;
  if (!b || b.t<(b.thrust ? .12:.19) || b.t>.39) return;
  const hand=p.chestPos();
  const intersects=point=>{
    const d=point.clone().sub(hand), len=d.length(), f=d.dot(b.dir);
    if (b.thrust ? f<-.35 || f>1.8 || d.lengthSq()-f*f>.52 : len>2.6) return false;
    return len<.1 || !W.phys.ray(hand,d.normalize(),len-.1,GROUPS.rayStatic);
  };
  for (const e of W.enemies) {
    if(e.dead||e.removed||b.hit.has(e))continue;
    const point=e.chestPos();
    if(!intersects(point))continue;
    b.hit.add(e);
    e.damage(b.thrust?180:120,{kind:'melee',point,dir:b.dir.clone(),push:b.thrust?5:9});
    W.shake=Math.max(W.shake,.16);
    if(!b.impact){audio.play(['kat_h1','kat_h2','kat_h3'],{vol:.65});b.impact=true;}
  }
  if (!b.sweep) {
    b.sweep=true;
    const c=hand.clone().addScaledVector(b.dir,1);c.y=p.pos.y+.8;
    emit('kick',c,b.dir);
    for(const pr of W.room.props) {
      if(!pr.alive || !pr.def.hp || !pr.obj) continue;
      const at=pr.obj.getWorldPosition(new T.Vector3());at.y+=Math.min(.8,pr.def.h*.5);
      if(intersects(at))damageProp(pr,30,b.dir.clone(),at,{push:5});
    }
  }
}

// После камеры. В первом лице траектория привязана к кадру, в третьем к плечу.
export function bladePose(p,cam) {
  if (!p.bladeFx) return;
  const {obj,trail}=p.bladeFx,b=p.blade;
  if(!b){trail.update();return;}
  p.showGun(false);
  const t=b.t,rig=p.rig,fp=p.fp;
  const f=fp?cam.getWorldDirection(new T.Vector3()):b.dir;
  const side=new T.Vector3().crossVectors(f,up).normalize(), u=new T.Vector3().crossVectors(side,f);
  const pull=ramp(t,0,.135), cut=ramp(t,.125,.365), back=ramp(t,.38,.58);
  const jab=ramp(t,.105,.205)*(1-ramp(t,.31,.52));
  const angle=1.48-3.05*cut, reach=.26+.26*Math.cos(angle);
  const pos=fp?cam.position.clone():rig.bones.chest.getWorldPosition(new T.Vector3());
  const dir=f.clone();
  if (b.thrust) {
    pos.addScaledVector(f,.26+.36*jab).addScaledVector(side,.29-.16*jab)
       .addScaledVector(u,(fp?-.24:-.12)+.15*jab-.3*(1-pull+back));
    dir.addScaledVector(u,.48*(1-jab)+.05).addScaledVector(side,-.18);
  } else {
    pos.addScaledVector(f,reach).addScaledVector(side,.42*Math.sin(angle)+.09)
       .addScaledVector(u,(fp?-.12:.12)+.15*pull-.36*cut-.4*(1-pull+back));
    dir.multiplyScalar(Math.cos(angle)).addScaledVector(side,Math.sin(angle))
       .addScaledVector(u,.56-.9*cut+.38*back);
  }
  dir.normalize();
  const shoulder=rig.bones.upperarmR.getWorldPosition(new T.Vector3());
  const arm=rig.armLen.R;
  if(fp&&arm) {
    const k=T.MathUtils.clamp(shoulder.distanceTo(pos)*1.08/(arm[0]+arm[1]),1.45,2.6);
    rig.armK.R=k;rig.bones.upperarmR.scale.setScalar(k);
  }
  rig.armIK('R',pos,pos.clone().addScaledVector(side,.48).addScaledVector(u,-.52),1);
  rig.handAlong('R',dir,1);
  if(fp)rig.snapHand('R',pos);
  obj.position.copy(rig.bones.handR.getWorldPosition(new T.Vector3()));
  obj.quaternion.setFromUnitVectors(up,dir);
  obj.rotateY(b.thrust?Math.PI/2:.38);
  // Вблизи камеры лента закрывала клинок. Оставляем тонкий просвет в один кадр.
  trail.skip=fp?3:0;
  trail.life=fp ? .115 : .2;
  trail.sample(obj,t>.11&&t<.42);trail.update();
}
