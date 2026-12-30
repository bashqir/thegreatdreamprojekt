import { buildTrain, movingLoop } from './gimmicks.js';
import { lastTank } from './last-tank.js';
import { waterworks } from './waterworks.js';
import {Guardian, GUARD_MOVES} from './guardian.js';
import { collector, clad } from './collector.js';
import { handset } from './lola.js';
import { music } from './music.js';
import * as THREE from 'three';
import { W } from './state.js';
import { ASSETS } from './assets.js';
import { gunModel } from './weapons.js';
import { Rig, aimBone } from './character.js';
import { audio } from './audio.js';

const red=new THREE.Color(0xff3d27);
const v=(x,y,z)=>new THREE.Vector3(x,y,z);
function mesh(parent,geo,color,x,y,z,options={}){
  const obj=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color,...options}));
  obj.position.set(x,y,z);parent.add(obj);return obj;
}
const block=(parent,color,x,y,z,w,h,d)=>mesh(parent,new THREE.BoxGeometry(w,h,d),color,x,y,z);
function aircraft(parent){
  if(!ASSETS.vertibird)return ()=>{};
  const hull=ASSETS.vertibird.clone(true);parent.add(hull);hull.scale.setScalar(1.5);
  const rotors=['rotorR','rotorL'].map(k=>hull.getObjectByName(k));
  const lamp=new THREE.SpotLight(0xdbf2ff,0,34,.205,.57,1.35);
  parent.add(lamp,lamp.target);
  return (dt,time,target,x,y,z,locked=false)=>{
    hull.position.set(x,y,z);
    hull.rotation.y=Math.atan2(x-target.x,z-target.z);
    rotors.forEach((r,i)=>{if(r)r.rotation.y+=dt*(i?28:-28);});
    lamp.position.set(x,y-.8,z);
    lamp.target.position.copy(target);
    lamp.intensity=(locked?18:10)*Math.pow(lamp.position.distanceTo(target),lamp.decay);
    lamp.angle=locked?.15:.21;
  };
}
// Blocking is tied to editor shots so waiting on a line never advances a stunt.
// The road cut stays on the upper deck for physics. Only the cinematic
// rig crosses the gap; the next room supplies the walkable sewer floor.
function bridgeLeap(root,p){
  const water=-8, duration=1.28, speed=5.55, gravity=15.4;
  const launch=(water+.5*gravity*duration*duration)/duration;
  const landingX=103.8+speed*duration;
  const spray=new THREE.Group();root.add(spray);spray.visible=false;
  spray.position.set(landingX,water,-58);
  const drops=[];
  for(let i=0;i<38;i++){
    const a=2.4*i;
    const o=block(spray,i%3?0x8dbcc1:0xd9f4ed,0,0,0,.09,.16,.09);
    drops.push({o,x:Math.sin(a)*(1+i%4),z:Math.cos(a)*(1+i%4),vy:3+i%5});
  }
  const rings=[0,1,2].map(()=>{
    const o=mesh(spray,new THREE.RingGeometry(.93,1,16),0xb9e8ed,0,.04,0,{transparent:true,depthWrite:false});
    o.rotation.x=-Math.PI/2;return o;
  });
  audio.syn('swoosh',{vol:.65});
  let t=0,wet=false,stepAt=.48;
  return dt=>{
    t+=dt;
    const u=t-duration;
    if(u<0){
      p.cutWalk=0;p.cutPose='Fall';
      const k=t/duration, tuck=Math.sin(Math.PI*Math.pow(k,.72));
      const ax=v(0,0,-1),rig=p.rig;
      rig.root.updateMatrixWorld(true);
      rig.bend('spine',ax,.31*tuck);
      rig.bend('thighL',ax,-.82*tuck);rig.bend('shinL',ax,.97*tuck);
      rig.bend('thighR',ax,.22*tuck);rig.bend('shinR',ax,.73*tuck);
      rig.bend('upperarmL',ax,.64*tuck);rig.bend('upperarmR',ax,-.6*tuck);
      p.group.position.set(103.8+speed*t,launch*t-.5*gravity*t*t,-58);
      return;
    }
    if(!wet){
      wet=true;spray.visible=true;audio.syn('thud',{vol:.48});
      audio.syn('canalSplash',{vol:.94});
    }
    if(u>=stepAt){audio.syn('canalSplash',{vol:.19});stepAt+=.34;}
    p.cutPose=null;p.cutWalk=u>.25?.58:0;
    p.group.position.set(landingX+.52*(1-Math.exp(-7*u))+Math.max(0,u-.25)*2.65,
      water-.32*(1-Math.exp(-16*u))-.86*Math.sin(Math.min(1,u/.43)*Math.PI),-58);
    for(const {o,x,z,vy} of drops){
      o.position.set(x*u,vy*u-9*u*u,z*u);o.visible=o.position.y>0;
    }
    rings.forEach((o,i)=>{
      const k=Math.max(0,u-i*.12);
      o.scale.setScalar(.3+k*3.4);o.material.opacity=Math.max(0,.84-k*.85);
    });
  };
}
function overpassPose(p,pad,t){
  const rig=p.rig,b=rig.bones,axis=v(0,0,-1);
  const at=name=>b[name].getWorldPosition(v());
  rig.root.updateWorldMatrix(true,true);
  // Anchor the seat above the concrete coping (0.46 m), regardless of clip drift.
  const hip=at('thighR').lerp(at('thighL'),.5);
  p.group.position.add(v(p.pos.x,.578,p.pos.z).sub(hip));
  p.group.updateMatrixWorld(true);
  const phase=t*3.1+.32*Math.sin(t*.8);
  rig.bend('spine',axis,.54+.014*Math.sin(t*1.7));
  rig.bend('chest',axis,.19);
  const wrists=[];
  for(const s of [-1,1]){
    const side=s>0?'R':'L',swing=Math.sin(phase+(s>0?0:3.05));
    const thigh='thigh'+side,shin='shin'+side,foot='foot'+side;
    aimBone(b[thigh],at(shin),at(thigh).add(v(.37,.02,.012*s)));
    aimBone(b[shin],at(foot),at(shin).add(v(.08+.17*swing,-.4,.015*s)));
    rig.bend(foot,axis,.1+.08*Math.cos(phase)*s);
    const arm='upperarm'+side,fore='forearm'+side,hand='hand'+side;
    // Keep the elbows against the tops of the thighs. The device follows the wrists.
    const rest=at(shin).add(v(-.063,.093,.003*s));
    aimBone(b[arm],at(fore),rest);
    aimBone(b[fore],at(hand),at(fore).add(v(.117,.084,-.006*s)));
    wrists.push(at(hand));
  }
  pad.rotation.set(-.83,-Math.PI/2,.01*Math.sin(t*1.27),'YXZ');
  pad.position.copy(wrists[0]).lerp(wrists[1],.5).sub(v(0,-.116,.019).applyQuaternion(pad.quaternion));
  pad.updateMatrixWorld(true);
  for(const s of [-1,1]){
    const side=s>0?'R':'L';
    rig.handAlong(side,pad.localToWorld(v(.105*s,-.053,-.017)).sub(at('hand'+side)));
    rig.handRoll(side,v(-.7,.64,-s*.4));
  }
  rig.headLook(pad.position,.8,1);
}
function cityIntro(){
  const title=document.getElementById('cutTitle'), fade=document.getElementById('cineFade');
  const [num,zone,sub,skip]=title.children;
  const old=[num.textContent,zone.textContent,sub.textContent];
  const lines=['2050 год','40 лет после Трагедии','22 года с момента второго Эксперимента','Десять лет после начала Великого Сна'];
  const hero=W.player.group, visible=hero.visible;
  hero.visible=false;
  music.stop();
  skip.hidden=true;
  title.classList.add('chronicle');
  num.textContent=zone.textContent=sub.textContent='';
  fade.style.transition='none';fade.style.opacity=1;
  let time=0,flightEnd=Infinity;
  return {
    cue(step){
      if(step.flight==='city')flightEnd=time+step.dur;
    },
    tick(dt){
      time+=dt;
      const text=lines.map((l,i)=>l.slice(0,Math.max(0,Math.floor((time-5-i*3)*20)+1)));
      title.classList.toggle('on',time>=5&&time<17);
      zone.textContent=text[0];sub.textContent=text.slice(1).join('\n');
      fade.style.opacity=Math.min(1,Math.max(0,(18.5-time)/1.5,1-(flightEnd-time)/1.2));
      return true;
    },
    dispose(){
      hero.visible=visible;
      title.classList.remove('on','chronicle');skip.hidden=false;
      [num.textContent,zone.textContent,sub.textContent]=old;
      fade.style.opacity=1;
    }
  };
}
// The editor controls shots and beats, the actors keep contact between shots.
function ambush(p,sh,root){
  if(!sh)return;
  const {obj:gun}=gunModel('pistol',{noRoll:true});
  root.add(gun);gun.visible=false;sh.group.visible=false;
  // The passing cars mask her approach. Keep the camera on the maintenance path.
  const train=buildTrain(),rumble=movingLoop(),source=v(0,1,-14.1);
  train.position.set(-42,.13,-14.1);root.add(train);
  const headlight=new THREE.PointLight(0xffe6aa,0,9);
  headlight.position.set(20.3,1.65,1);train.add(headlight);
  function clearTrain(){
    if(!train.parent)return;
    rumble?.stop();train.removeFromParent();
    train.traverse(o=>o.geometry?.dispose());
    train.userData.beam.material.dispose();
  }
  p.pos.y=0;p.group.position.copy(p.pos);
  p.parkour=null;p.rolling=false;p.rollT=0;
  let time=0,draw=false,raised=false,hold=0,fear=0,release=false;
  const smooth=x=>x*x*(3-2*x);
  const tremor=k=>Math.sin(23*time+k)*(.65+.35*Math.sin(3*time+k));
  return {
    dispose:clearTrain,
    cue(s){
      if(s.t==='shot'&&draw)sh.group.visible=!s.isolate;
      if(s.beat==='draw'){
        sh.group.visible=gun.visible=draw=true;
        p.cutPose='Idle';
        audio.play('rifleout',{vol:.44,rate:1.22});
      }
      if(s.beat==='freeze'){raised=true;audio.syn('metal',{vol:.25,pitch:1.9});}
      if(s.beat==='lower'){release=true;audio.play('mag_pull',{vol:.22});}
      if(s.beat==='relax')raised=false;
    },
    tick(dt){
      time+=dt;
      if(train.parent){
        const x=train.position.x=-42+time*22;
        source.x=Math.max(-20,Math.min(20,x*.6));
        rumble?.set(source,.65*Math.min(1,Math.max(0,(42-Math.abs(x))/16)),22);
        headlight.intensity=W.noFlash?0:34;
        if(x>42||draw)clearTrain();
      }
      hold=Math.min(1,Math.max(0,hold+dt*(release?-1.35:draw?3.5:0)));
      fear=Math.min(1,Math.max(0,fear+dt*(raised?1.7:-1.25)));
      const w=smooth(fear),h=smooth(hold);
      if(w>0){
        p.face?.setEmotion('sad');
        const rig=p.rig;
        p.group.position.copy(p.pos).add(v(0,-.025,-.025).multiplyScalar(w));
        p.group.updateMatrixWorld(true);
        rig.headLook(p.pos.clone().add(v(.05,1.04,-1)),w*.8,.7);
        for(const k of [-1,1]){
          const side=k>0?'R':'L';
          const hand=p.pos.clone().add(v(k*.28+.002*tremor(k),1.32+.04*k+.003*tremor(2*k),-.22));
          rig.armIK(side,hand,p.pos.clone().add(v(k*.5,.74,.03)),w);
          rig.handAlong(side,v(k*.1,1,-.15),w);
          rig.handRoll(side,v(0,0,-1),w);
        }
      }else if(!p.cutWalk){
        if(release){p.cutPose=null;p.face?.setEmotion('neutral');}
        p.group.position.copy(p.pos);
      }
      if(!draw)return;
      if(release&&!h){gun.visible=false;return;}
      const rig=sh.rig;
      // Shustrila holds her own line of aim. Only her arm follows the grip.
      const wrist=sh.pos.clone().add(v(.29,.83,-.18).lerp(v(.15,1.255,-.38),h));
      const aim=v(0,-1.7*(1-h),-1).normalize();
      rig.armIK('R',wrist,sh.pos.clone().add(v(.34,.83,-.22)),1);
      rig.handAlong('R',aim,1);rig.handRoll('R',v(-1,0,0),1);
      gun.position.copy(wrist);
      gun.lookAt(gun.position.clone().add(aim));
    }
  };
}
export function lessonStage(id,cast){
  if(id==='pro_city')return cityIntro();
  if(!['pro_depart','pro_jump','pro_depot','pro_land'].includes(id))return;
  const p=W.player,root=new THREE.Group();W.room.group.add(root);
  let time=0,leap=null,rise=null;
  const opening=id==='pro_depart';
  if(id==='pro_land'){
    p.pos.y=.03;
    p.rolling=false;p.rollT=0;p.parkour=null;
    if(p.rig.over?.a.getClip().name==='Roll'){
      p.rig.over.a.stop();p.rig.over=null;
    }
    p.camPitch=-.09;
    p.camPos.set(.7,1.76,77.8);
  }

  const pad=opening?handset(root):null;
  const arrest=id==='pro_depot'?ambush(p,cast?.shoha,root):null;
  let motor=null,alertAt=null;
  const squad=new THREE.Group();root.add(squad);squad.visible=false;
  const water=opening?audio.emitter('water',v(10,-1,60)):null;
  let pump;
  if(opening){
    if(W.room.introAircraft)W.room.introAircraft.visible=false;
    music.stop();
    const glow=new THREE.PointLight(0x9fe5ff,.12,1.3);
    glow.position.set(8.29,.94,60);root.add(glow);
  }
  const patrol=[];
  if(opening&&ASSETS.enemies.Hush)for(const x of [-2,3]){
    const rig=new Rig(ASSETS.enemies.Hush);
    rig.root.position.set(x,0,67);rig.root.rotation.y=Math.PI;squad.add(rig.root);patrol.push(rig);
  }
  const fly=opening?aircraft(squad):null;
  if(id==='pro_depot')audio.syn('train',{vol:.38});

  const fp=p.fp,drawn=!!p.gunObj?.visible;
  p.showGun(false);
  if(fp){
    p.fp=false;p.fpArms();
    for(const bone of [p.rig.bones.neck,p.rig.bones.head])bone?.scale.setScalar(1);
  }
  const tick=dt=>{
    time+=dt;
    leap?.(dt);
    arrest?.tick(dt);
    if(opening){

      if(squad.visible){
        const t=time-alertAt;
        for(const r of patrol){r.locomotion(dt,0,0,0,{});r.update(dt);}
        fly(dt,t,p.pos,2,Math.max(5.5,12-t*1.7),71);
      }
      if(rise){
        rise.time+=dt;
        const u=Math.min(1,rise.time/.55), w=1-u*u*(3-2*u);
        for(const [bone,q,pos] of rise.bones){
          bone.quaternion.slerp(q,w);
          if(pos)bone.position.lerp(pos,w);
        }
        p.group.position.copy(p.pos).lerp(rise.origin,w);
        p.group.position.y+=.36*Math.sin(Math.PI*u);
        p.group.updateMatrixWorld(true);
        if(u===1)rise=null;
      }
      pad.visible=p.cutPose==='Sit';
      if(pad.visible){
        pad.tick(dt);
        overpassPose(p,pad,time);
      }
    }
    return true;
  };
  return {tick,cue(step){
    arrest?.cue(step);
    if(id==='pro_jump'&&step.t==='move')audio.play('parkour',{vol:.62});
    if(id==='pro_jump'&&step.t==='shot'&&step.followHero&&step.dur>0)leap=bridgeLeap(root,p);
    if(!opening)return;

    if(step.t==='anim' && step.name==='-' && p.cutPose==='Sit'){
      // Land on the road side of the coping before the patrol turn.
      p.pos.x-=.93;
      rise={time:0,origin:p.group.position.clone(),bones:p.rig.clipBase.map(([b])=>
        [b,b.quaternion.clone(),b===p.rig.bones.hips?b.position.clone():null])};
    }
    if(step.who==='pda')pad.respond(step.text,step.emo);
    if(step.page==='pump' && !pump)pump=audio.emitter('generator',v(7,-1,57));
    if(step.who==='drema' && !squad.visible){
      alertAt=time;squad.visible=true;
      motor=audio.play('vertibird',{vol:.33,loop:true});
      music.play('town');
    }
  },dispose(){

    if(opening && !squad.visible)music.play('town');
    if(leap){p.cutWalk=0;p.cutPose=null;root.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});}
    arrest?.dispose();
    if(arrest)p.face?.setEmotion('neutral');
    p.fp=fp;p.showGun(drawn);p.rig.root.rotation.x=0;p.group.position.copy(p.pos);
    for(const rig of patrol)rig.dispose();
    water?.stop();pump?.stop();
    if(motor)motor.stop();
    root.removeFromParent();
    pad?.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose();});
  }};
}
function outfall(group){
  const ring=(radius,h,z,col)=>{
    const g=new THREE.CylinderGeometry(radius,radius,h,24,1,true);
    clad(mesh(group,g,col,0,-5,z,{side:THREE.DoubleSide}),h<1?2:0).rotation.x=Math.PI/2;
  };
  ring(2.85,5.6,-74.7,0x444b50);
  ring(2.53,5.6,-74.7,0x18202a);
  mesh(group,new THREE.CircleGeometry(2.55,24),0x060b13,0,-5,-77.4);
  for(const z of [-76.9,-74.7,-72]){
    ring(3,.23,z,0x697176);
    clad(mesh(group,new THREE.RingGeometry(2.54,3,24),0xffffff,0,-5,z+.12),2);
  }
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8;
    block(group,0x303743,2.77*Math.sin(a),-5+2.77*Math.cos(a),-71.85,.14,.14,.1);
  }
  for(const s of [-1,1]){
    block(group,0x34404a,s*3.4,-5,-75,.52,6,5);
    block(group,0xffbb54,s*3.4,-2,-72.4,.37,.22,.38);
  }
  clad(block(group,0x434a4d,0,.24,-74.7,10.4,2.8,5.4),2);

}
const sectorNames={
  pro_watch:['監視室','SECURITY',0x69ecd4],
  pro_echo:['水門操作室','GATE CONTROL',0x76ceff],
  pro_control:['水門操作室','GATE CONTROL',0x91f6db],
  pro_spill:['緊急放流','OVERFLOW',0xff844b],
  pro_cistern:['北調圧水槽','NORTH TANK',0xffca69],

};
function wayfinding(id,R){
  const [jp,en]=sectorNames[id];
  const c=document.createElement('canvas');c.width=320;c.height=88;
  const g=c.getContext('2d');
  g.fillStyle='#484a44';g.fillRect(0,0,320,88);
  g.fillStyle='#cec8ab';g.fillRect(3,3,314,82);
  g.fillStyle='#27403e';g.fillRect(6,6,308,76);
  g.fillStyle='#ded9bc';g.fillRect(8,8,304,72);
  g.fillStyle='#254041';g.font='bold 34px sans-serif';g.fillText(jp,20,47,218);
  g.font='bold 16px monospace';g.fillText('04 / '+en,22,70);
  g.fillRect(249,8,63,72);g.fillStyle='#ddd7b8';
  g.beginPath();for(const [x,y] of [[258,44],[280,19],[302,44],[286,44],[286,68],[274,68],[274,44]])g.lineTo(x,y);g.fill();
  for(let i=0;i<1900;i++){
    const x=(i*127.31)%320,y=(Math.sin(i*17)+1)*44;
    g.fillStyle=i%3?'#3a291522':'#ffd78d22';g.fillRect(x,y,1+i%3,1);
  }
  for(const x of [12,307])for(const y of [12,76]){g.fillStyle='#514633';g.fillRect(x,y,3,3);}
  const map=new THREE.CanvasTexture(c);map.colorSpace=THREE.SRGBColorSpace;map.magFilter=THREE.NearestFilter;
  const z=id==='pro_watch'?-.71:id==='pro_echo'?-9.62:id==='pro_control'?-3.62:-R.hd+.06,h=id==='pro_control'?3.04:id==='pro_echo'?4.95:3.55,x=id==='pro_echo'?8:0;
  const plate=new THREE.Mesh(new THREE.BoxGeometry(2.42,.69,.07),new THREE.MeshLambertMaterial({color:0x57534c}));
  plate.position.set(x,h,z);R.group.add(plate);
  const front=new THREE.Mesh(new THREE.PlaneGeometry(2.4,.66),new THREE.MeshLambertMaterial({map,color:0xbbafa0}));
  front.position.set(x,h,z+.038);R.group.add(front);
  R.guideTexture=map;
}
// Follow the surviving strips of deck. Keep the junction playable during the drop.
const escapeLane=[[12,-54],[44,-54],[58,-62],[72,-62],[84,-54],[95,-54],[101,-58]];
export function escapeTarget(x){
  return escapeLane.find(([end])=>end>x+.5)||[104,-58];
}
function pursuit(group){
  let g,elapsed=0,landed=false;
  const b={pos:v(0,14,-57),vel:v(),group:new THREE.Group(),height:3.85,yaw:0};
  return (dt,p)=>{
    if(!g){
      if(p.z>-42||!ASSETS.guardian)return;
      group.add(b.group);g=new Guardian(b,ASSETS.guardian);
      audio.syn('guardDrive',{pos:b.pos,vol:.9});
    }
    elapsed+=dt;
    const m=GUARD_MOVES.vault, k=Math.min(1,elapsed/.58);
    if(!landed){
      b.pos.y=14*(1-k*k);
      g.action={name:'vault',m,time:m.wind+m.active*(.39+.42*k)};
      if(k===1){
        landed=true;W.shake=Math.max(W.shake,.31);
        audio.syn('thud',{pos:b.pos,vol:1});
        audio.syn('guardShield',{pos:b.pos,vol:.8});
        for(let i=0;i<12;i++)W.fx.dust(v(Math.sin(i*.524)*2,.1,-57+Math.cos(i*.524)*2),4);
      }
    }else if(g.action){
      const a=g.action,prev=a.time;
      a.time+=dt*(a.name==='vault'?2:1);
      const strike=a.m.wind+a.m.active*.4;
      if(a.name==='cut'&&prev<strike&&a.time>=strike){
        audio.syn('guardSlash',{pos:b.pos,vol:.65});
        const dir=p.clone().sub(b.pos);
        if(dir.length()<3.4 && dir.x*Math.sin(b.yaw)+dir.z*Math.cos(b.yaw)>0)
          W.player.damage(8,{dir:dir.normalize(),melee:true,push:3});
      }
      if(a.time>a.m.wind+a.m.active+a.m.rest)g.action=null;
    }else{
      const dx=p.x-b.pos.x,dz=p.z-b.pos.z;
      b.vel.set(0,0,0);
      if(Math.hypot(dx,dz)<3){
        b.yaw=Math.atan2(dx,dz);
        g.action={name:'cut',m:GUARD_MOVES.cut,time:0};
      }else{
        const tx=p.z>-50?THREE.MathUtils.clamp(p.x,-6,6):Math.max(-10,p.x);
        const tz=p.z>-50&&Math.abs(b.pos.x)>7?-54:p.z;
        const sign=Math.sign(tx-b.pos.x);
        // Follow the same bends if the player doubles back.
        let x=tx,z=tz;
        for(const [end,lane] of escapeLane){
          if((end-b.pos.x)*sign>.4 && (x-end)*sign>=0){
            x=end;z=lane;
          }
        }
        b.vel.set(x-b.pos.x,0,z-b.pos.z);
        if(b.vel.length()>.2){
          b.vel.setLength(Math.min(8,5.6+Math.max(0,dx)*.1));
          b.yaw=Math.atan2(b.vel.x,b.vel.z);
          b.pos.addScaledVector(b.vel,dt);
        }
      }
    }
    g.pose(dt);
  };
}
// Lock once, then walk a burst along the road. No tracking during fire.
function strafeRun(group,room){
  const fly=aircraft(group), source=v(0,9,66), aim=v(), origin=v(), axis=v(), hit=v();
  let next=2.2, index=12, motor;
  room.group.addEventListener('removed',()=>motor?.stop(.08));
  return (dt,time,p)=>{
    group.visible=true;
    const turn=THREE.MathUtils.smoothstep(p.x,1,16);
    source.set(THREE.MathUtils.lerp(Math.sin(time*.6)*5,p.x-12,turn),
      9+Math.cos(time),THREE.MathUtils.lerp(p.z+12,-47,turn));
    if(!motor)motor=audio.play('vertibird',{pos:source,ref:12,vol:.46,rate:.94,loop:true,noOcc:true});
    if(motor?.pan){
      motor.pan.positionX.value=source.x;motor.pan.positionY.value=source.y;motor.pan.positionZ.value=source.z;
    }
    if(index===12 && time>=next-.48){
      axis.set(p.z<-50?1:0,0,p.z<-50?0:-1);
      origin.copy(p).setY(.95);
      index=0;
    }
    const firing=index<12;
    if(firing)aim.copy(origin).addScaledVector(axis,Math.max(0,index-2));
    else aim.set(p.x+Math.sin(time*2)*1.25,0,p.z+Math.cos(time*2)*1.25);
    aim.y=0;
    fly(dt,time,aim,source.x,source.y,source.z,firing);
    if(!firing||time<next+index*.1)return;
    const offset=.26*Math.sin(index*2.4);
    hit.copy(origin).addScaledVector(axis,index-2);
    hit.x+=axis.z*offset;hit.z-=axis.x*offset;
    const dir=hit.clone().sub(source);
    // Compare the actual ray with the torso, then continue misses down to the road.
    const u=THREE.MathUtils.clamp((p.y+.95-source.y)/dir.y,0,-source.y/dir.y);
    const miss=Math.hypot(source.x+u*dir.x-p.x,source.z+u*dir.z-p.z);
    const struck=miss<.72;
    hit.copy(source).addScaledVector(dir,struck?u:(.06-source.y)/dir.y);
    W.fx.tracer(source,hit,0xffb452,.105);
    audio.play('e_gatling',{pos:source,ref:13,vol:.72,rate:.89,jit:.04,rev:.16});
    if(struck)W.player.damage(7,{dir:dir.normalize()});
    else{
      const i=Math.floor((hit.x+room.hw)*2),j=Math.floor((hit.z+room.hd)*2);
      if(room.deckMask?.[i+j*room.gx]){
        W.fx.dust(hit,3);
        audio.syn('impact',{pos:hit,vol:.68,ref:4,mat:'concrete'});
        if(miss<3)W.shake=Math.max(W.shake,.052);
      }
    }
    if(++index===12)next=time+1.85;
  };
}
export function decorateLesson(id,R){
  const group=R.group;
  if(id==='pro_road'){
    const chase=new THREE.Group();group.add(chase);chase.visible=false;R.introAircraft=chase;
    const portal=new THREE.Group();group.add(portal);
    portal.rotation.y=-Math.PI/2;portal.position.set(41.15,-1.15,-58);
    outfall(portal);
    const pursue=pursuit(group);
    const attack=strafeRun(chase,R);
    return (dt,time)=>{
      const p=W.player.pos;
      pursue(dt,p);
      attack(dt,time,p);
    };
  }
  if(id==='pro_pipe')return collector(R);
  if(sectorNames[id])wayfinding(id,R);
  if(id==='pro_echo'||id==='pro_control')return waterworks(R,id==='pro_echo');
  if(id==='pro_tracks')return lastTank(R);
  const water=[],alarms=[];
  if(id==='pro_spill'||id==='pro_cistern'){
    for(const s of [-1,1])for(let z=-R.hd+10;z<R.hd;z+=20){
      const x=s*(R.hw-.6);
      const shell=mesh(group,new THREE.CylinderGeometry(2.2,2.2,1.5,12),0x445661,x,2.45,z);
      shell.rotation.z=Math.PI/2;
      const front=mesh(group,new THREE.CircleGeometry(1.86,12),0x101923,x-s*.78,2.45,z,{side:THREE.DoubleSide});
      front.rotation.y=Math.PI/2;
      for(let j=-3;j<=3;j++)block(group,0x546975,x-s*.82,2.45,z+j*.47,.12,Math.sqrt(3.42-(j*.47)**2)*2,.1);
      alarms.push(block(group,0xff4837,x-s*.84,4.52,z,.1,.2,.9));
    }
  }
  for(const side of [-1,1]){
    const x=side*(R.hw-2),h=R.H||6;
    if(id!=='pro_control'){
      const channel=mesh(group,new THREE.PlaneGeometry(3.9,R.hd*2),0x226072,x,.035,0,{transparent:true,opacity:.69,depthWrite:false});
      channel.rotation.x=-Math.PI/2;
      for(let j=0;j<R.hd;j++)water.push([x+Math.sin(j*23),j*2-R.hd,.25+j%4*.19]);
    }
    for(const dy of [0,.48]){
      const pipe=mesh(group,new THREE.CylinderGeometry(.2,.2,R.hd*2,8),dy?0x434850:0x743c2e,x,h-1-dy,0);
      pipe.rotation.x=Math.PI/2;
    }
    for(let z=6-R.hd;z<R.hd;z+=10){
      block(group,0x393e47,0,h-.35,z,R.hw*2,.68,1.25);
      block(group,0xa1e3eb,side*2,h-.72,z,2.4,.08,.23);
      block(group,0xfa5534,side*(R.hw-3),2.25,z+.73,.42,.14,.08);
    }
  }
  const ripples=new THREE.InstancedMesh(new THREE.BoxGeometry(1,.007,.04),new THREE.MeshBasicMaterial({color:0x6199a2}),water.length);
  group.add(ripples);R.guideRipples=ripples;
  const matrix=new THREE.Matrix4();
  return (dt,time)=>{
    for(const lamp of alarms)lamp.material.color.setScalar(.6+.25*Math.sin(time*4)).multiply(red);
    for(let i=0;i<water.length;i++){
      const w=water[i];
      w[1]+=dt*(id==='pro_spill'?5:.55);
      if(w[1]>R.hd)w[1]-=2*R.hd;
      matrix.makeScale(w[2],1,1).setPosition(w[0],.04,w[1]);
      ripples.setMatrixAt(i,matrix);
    }
    ripples.instanceMatrix.needsUpdate=true;
  };
}