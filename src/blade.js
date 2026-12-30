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
// Only the equipped sword owns this material. The loot and Takano share the source mesh.
function bladeLight(model) {
  const mesh=model.getObjectByName('cyberkatana_body');
  const source=mesh.material, material=mesh.material=source.clone();
  const light={value:new T.Vector2()};
  material.customProgramCacheKey=()=> 'sanko-blade';
  material.onBeforeCompile=function(shader,renderer){
    source.onBeforeCompile.call(this,shader,renderer);
    shader.uniforms.uBlade=light;
    shader.vertexShader='varying vec2 vSteel;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vSteel=position.xy;');
    shader.fragmentShader='varying vec2 vSteel; uniform vec2 uBlade;\n'+shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',`
      // Local Y of cyberkatana_body: guard -.296, point +.586.
      float steel=smoothstep(-.296,-.29,vSteel.y);
      totalEmissiveRadiance+=steel*uBlade.x*diffuseColor.rgb*vec3(.39,.75,.93);
      if(uBlade.y>=0.0 && steel>0.0){
        float along=(.58559-vSteel.y)/.8816;
        float d=uBlade.y-along;
        float band=smoothstep(-.032,0.,d)*(1.-smoothstep(.0,.19,d));
        float bend=.014*sin(187.*along)+.008*sin(389.*along);
        float arc=1.-smoothstep(.003,.012,abs(vSteel.x-bend));
        totalEmissiveRadiance+=band*vec3(.13,.74,1.)+arc*band*vec3(2.,2.,2.);
      }`);
  };
  return {material,light};
}

export function resetBlade(p) {
  if (!p.bladeFx) return;
  const {obj,trail}=p.bladeFx;
  p.bladeFx.material.dispose();
  obj.removeFromParent(); trail.mesh.removeFromParent(); trail.mesh.geometry.dispose();
  p.bladeFx=p.blade=null;
}

function ensureBlade(p) {
  if (!p.bladeFx) {
    const obj=new T.Group(), model=ASSETS.cyberkatana.clone(true);
    model.position.y=-.22; obj.add(model);
    const trail=new WeaponTrail(new T.Vector3(0,.18,0),new T.Vector3(0,1.02,0));
    W.scene.add(obj,trail.mesh); p.bladeFx={obj,trail,...bladeLight(model),start:W.time};
  }
}
export function drawBlade(p,i) {
  if(!ASSETS.cyberkatana || p.cook || p.throwT>0 || p.blade) return;
  ensureBlade(p);
  p.quickItem={i,sword:true,start:W.time};
  p._gunCam=null;
  p.pulseShot=null;
  p.showGun(false);
  audio.play('kat_draw',{vol:.75});
}
export function startBlade(p,thrust) {
  ensureBlade(p);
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
    e.damage(b.thrust?180:120,{kind:'melee',counter:'blade',point,dir:b.dir.clone(),push:b.thrust?5:9});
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
  if(p.quickItem?.sword && !p.bladeFx) ensureBlade(p);
  if (!p.bladeFx) return;
  const {obj,trail}=p.bladeFx,b=p.blade;
  const held=p.quickItem?.sword && !p.dead && !p.parkour && !p.hack && !p.cook && !p.rolling && !W.debugCam;
  obj.visible=!!(held || b);
  if(!obj.visible){trail.update();return;}
  p.showGun(false);
  const t=b?.t||0,rig=p.rig,fp=p.fp;
  const elapsed=W.time-p.bladeFx.start, phase=(elapsed+14)%15;
  p.bladeFx.light.value.set(W.noFlash?1:1+.105*Math.sin(elapsed*2.7),!W.noFlash&&phase<1?phase:-1);
  // Use the entire view basis, including camera lean. In third person follow the body.
  const basis=fp?cam.getWorldQuaternion(new T.Quaternion()):new T.Quaternion().setFromAxisAngle(up,
    Math.atan2(b?.dir.x??Math.sin(p.yaw),b?.dir.z??Math.cos(p.yaw))+Math.PI);
  const f=new T.Vector3(0,0,-1).applyQuaternion(basis);
  const side=new T.Vector3(1,0,0).applyQuaternion(basis),u=new T.Vector3(0,1,0).applyQuaternion(basis);
  const pull=ramp(t,0,.135), cut=ramp(t,.125,.365), back=ramp(t,.38,.58);
  const jab=ramp(t,.105,.205)*(1-ramp(t,.31,.52));
  const angle=1.48-3.05*cut, reach=.26+.26*Math.cos(angle);
  const pos=fp?cam.position.clone():rig.bones.chest.getWorldPosition(new T.Vector3());
  const dir=f.clone();
  if (b?.thrust) {
    pos.addScaledVector(f,.26+.36*jab).addScaledVector(side,.29-.16*jab)
       .addScaledVector(u,(fp?-.24:-.12)+.15*jab-.3*(1-pull+back));
    dir.addScaledVector(u,.48*(1-jab)+.05).addScaledVector(side,-.18);
  } else {
    pos.addScaledVector(f,reach).addScaledVector(side,.42*Math.sin(angle)+.09)
       .addScaledVector(u,(fp?-.12:.12)+.15*pull-.36*cut-.4*(1-pull+back));
    dir.multiplyScalar(Math.cos(angle)).addScaledVector(side,Math.sin(angle))
       .addScaledVector(u,.56-.9*cut+.38*back);
  }
  let roll=b?.thrust?Math.PI/2:.38;
  if(held) {
    // Release the wrist across the frame, overshoot, then settle into guard.
    const age=W.time-p.quickItem.start;
    const rise=ramp(age,0,.32), sweep=ramp(age,.16,.51), settle=ramp(age,.46,.74);
    const walk=Math.min(1,(p.speedNow||0)/6), step=Math.sin(p.stepT||0)*walk;
    const breath=Math.sin(W.time*2.35);
    const rest=fp?cam.position.clone():rig.bones.upperarmR.getWorldPosition(new T.Vector3());
    const axis=f.clone();
    if(fp) {
      const h=.32*Math.tan(cam.fov*Math.PI/360);
      rest.addScaledVector(f,.32+.045*(1-settle)+.008*step)
          .addScaledVector(side,h*Math.min(.6*cam.aspect,.94)*(.22+.94*sweep-.16*settle)+.009*step)
          .addScaledVector(u,h*(-2.14+1.43*rise-.46*settle-.08*walk)+.005*breath+.008*step);
      axis.multiplyScalar(.27+.28*(1-sweep))
          .addScaledVector(side,-.85+1.86*sweep-.31*settle+.022*breath)
          .addScaledVector(u,.14+.92*rise-.21*settle-.11*walk+.035*step);
    } else {
      rest.addScaledVector(f,.1-.34*walk+.048*step)
          .addScaledVector(side,.13+.08*walk+.13*(1-settle))
          .addScaledVector(u,-.52+.13*(rise-settle)+.008*breath+.045*walk);
      axis.multiplyScalar(.76-.92*walk).addScaledVector(side,.74+.34*walk)
          .addScaledVector(u,-.29+.48*rise-.22*settle-.22*walk+.075*step);
    }
    const w=b ? 1-ramp(t,0,.125)+ramp(t,.385,.58) : 1;
    pos.lerp(rest,w);
    dir.lerp(axis.normalize(),w);
    roll=T.MathUtils.lerp(roll,.5+.87*(1-sweep)-.21*(1-settle),w);
  }
  dir.normalize();
  const shoulder=rig.bones.upperarmR.getWorldPosition(new T.Vector3());
  const arm=rig.armLen.R;
  if(fp&&arm) {
    const k=T.MathUtils.clamp(shoulder.distanceTo(pos)*1.08/(arm[0]+arm[1]),1.45,2.6);
    rig.armK ??= {L:1,R:1};
    rig.armK.R=k;rig.bones.upperarmR.scale.setScalar(k);
    p._armK=true;
    rig.bones.upperarmR.updateMatrixWorld(true);
  }
  rig.armIK('R',pos,pos.clone().addScaledVector(side,.48).addScaledVector(u,-.52),1);
  const palm=side.clone().negate();
  const fingers=dir.clone().addScaledVector(f,.63).addScaledVector(side,-.45).normalize();
  const grip=new T.Vector3();
  if(fp) {
    // Rotate the grip and wrist together, including during the return from a swing.
    const guard=f.clone().multiplyScalar(.27).addScaledVector(side,.7).addScaledVector(u,.85).normalize();
    const turn=new T.Quaternion().setFromUnitVectors(guard,dir);
    fingers.copy(f).addScaledVector(side,-.72).addScaledVector(u,.18).normalize().applyQuaternion(turn);
    palm.applyQuaternion(turn);
    grip.copy(side).add(f).multiplyScalar(.01).applyQuaternion(turn)
        .addScaledVector(fingers,.115).addScaledVector(dir,-.135);
  }
  rig.handAlong('R',fingers,1);
  rig.handRoll('R',palm,1);
  if(fp)rig.snapHand('R',pos);
  obj.position.copy(rig.bones.handR.getWorldPosition(new T.Vector3()));
  if(fp) obj.scale.set(1.32,1.58,1.38); else obj.scale.setScalar(1);
  if(fp) obj.position.add(grip);
  else obj.position.addScaledVector(fingers,.062).addScaledVector(dir,.022);
  // Resolve blade twist in grip space so turning cannot spin the cutting edge.
  const localDir=new T.Vector3(dir.dot(side),dir.dot(u),-dir.dot(f));
  obj.quaternion.setFromUnitVectors(up,localDir).premultiply(basis);
  obj.rotateY(roll);
  if (b && !b.thrust) {
    // Local +X is the edge. Align it with the sweep tangent, keeping +Y along the blade.
    const weight=ramp(t,.025,.125)*(1-ramp(t,.385,.55));
    const edge=f.clone().multiplyScalar(Math.sin(angle))
      .addScaledVector(side,-Math.cos(angle)).addScaledVector(u,-.9/3.05);
    const normal=new T.Vector3().crossVectors(edge,dir);
    if (weight>0 && normal.lengthSq()>1e-6) {
      normal.normalize();
      edge.crossVectors(dir,normal);
      const frame=new T.Matrix4().makeBasis(edge,dir,normal);
      obj.quaternion.slerp(new T.Quaternion().setFromRotationMatrix(frame),weight);
    }
  }
  // Вблизи камеры лента закрывала клинок. Оставляем тонкий просвет в один кадр.
  trail.skip=fp?3:0;
  trail.life=fp ? .115 : .2;
  trail.sample(obj,t>.11&&t<.42);trail.update();
}
