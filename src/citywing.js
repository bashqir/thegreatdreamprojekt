import { aimBone } from './character.js';
import { ASSETS } from './assets.js';
import { WeaponTrail } from './weapontrail.js';
import { dodgeTiming } from './dodgepose.js';
import * as T from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { W } from './state.js';
import { patchMaterial } from './ps1.js';

const UP=new T.Vector3(0,1,0),smooth=T.MathUtils.smoothstep;
// Object-space cells stay attached to the feathers as the rig turns.
function neon(map,phase){
  const m=patchMaterial(new T.MeshBasicMaterial({map,side:T.DoubleSide,transparent:true,depthWrite:false,toneMapped:false}));
  const patch=m.onBeforeCompile;
  m.customProgramCacheKey=()=> 'city-wing-v1';
  m.onBeforeCompile=function(shader){
    patch.call(this,shader);
    shader.uniforms.uWing=phase;
    shader.vertexShader='varying vec2 vWing;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vWing=position.xy;');
    shader.fragmentShader='varying vec2 vWing; uniform vec3 uWing;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 cell=floor(vWing*10.0);
      float noise=fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453);
      float wave=length((cell*.1-vec2(sign(cell.x)*.34,5.25))*vec2(.78,1.))*.21;
      float age=uWing.x-(noise*.26+wave);
      float fault=uWing.z*sign(cell.x);
      if(age<=0.||fault>noise+.08)discard;
      diffuseColor.rgb=diffuseColor.rgb*vec3(2.4,1.65,1.45)*uWing.y+vec3(.18,.012,.09);
      diffuseColor.rgb+=vec3(.85,.45,.75)*(1.-smoothstep(.0,.09,age));
      diffuseColor.a*=.78+.12*uWing.y;
    `);
  };
  return m;
}
// CityRig Helmet: the chin is split along the centre, with mirrored UV islands.
function mouthFrame(base,wide){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(base.image,0,0);
  const rows=wide?[6,5,4,3,2]:[5,4,3];
  rows.forEach((width,i)=>{
    ctx.fillStyle=i===0?'#52394f':i===rows.length-1?'#80526a':'#321f37';
    ctx.fillRect(3,141+i,width,1);
    ctx.fillRect(156-width,149+i,width,1);
  });
  // Texture.clone shares its Source. Keep the original closed face untouched.
  const frame=base.clone();
  frame.source=new T.Source(canvas);
  frame.needsUpdate=true;
  return frame;
}

export class CityWing {
  constructor(b,source){
    this.b=b;this.t=this.stride=this.walk=0;
    this.phase={value:new T.Vector3()};
    const root=this.root=clone(source);
    this.bones={};root.updateMatrixWorld(true);
    root.traverse(o=>{
      if(o.isBone){
        const inv=o.parent.getWorldQuaternion(new T.Quaternion()).invert();
        this.bones[o.name]={o,rest:o.quaternion.clone(),x:new T.Vector3(1,0,0).applyQuaternion(inv),
          y:new T.Vector3(0,1,0).applyQuaternion(inv),z:new T.Vector3(0,0,1).applyQuaternion(inv)};
      }
      if(o.isMesh&&o.material.name==='Neon'){
        this.light=o.material=neon(o.material.map,this.phase);o.renderOrder=2;
      }else if(o.isMesh){
        if(o.material.name==='Helmet' && o.material.map?.image?.width===256){
          const face=this.faceMaterial=o.material=patchMaterial(o.material.clone());
          const closed=face.map;
          this.mouthFrames=[mouthFrame(closed,false),mouthFrame(closed,true)];
          b.speakVowel=vowel=>{
            clearTimeout(this.mouthTimer);
            face.map=face.emissiveMap=vowel?this.mouthFrames[vowel==='EI'?0:1]:closed;
            // Voice cues are at least 84 ms apart. Close even without a next cue.
            if(vowel)this.mouthTimer=setTimeout(()=>b.speakVowel(null),65);
          };
        }
        o.material.emissiveMap=o.material.map;
        o.material.emissive.setHex(0xffffff);
        o.material.emissiveIntensity=.85;
      }
    });
    this.q=new T.Quaternion();
    this.gear();
    root.scale.setScalar(b.height/6.6875);
    b.group.add(root);this.pose(0);
  }
  turn(name,x=0,y=0,z=0){
    const j=this.bones[name],q=j.o.quaternion.copy(j.rest);
    if(x)q.premultiply(this.q.setFromAxisAngle(j.x,x));
    if(y)q.premultiply(this.q.setFromAxisAngle(j.y,y));
    if(z)q.premultiply(this.q.setFromAxisAngle(j.z,z));
  }
  gear(){
    const socket=(joint,x,y,z)=>{
      const bone=this.bones[joint].o,anchor=new T.Group();
      anchor.quaternion.copy(bone.getWorldQuaternion(new T.Quaternion())).invert();
      anchor.position.set(x,y,z).applyQuaternion(anchor.quaternion);
      bone.add(anchor);return anchor;
    };
    this.tips=['L','R'].map((s,i)=>socket('wingTip'+s,(i?1:-1)*.837,2.458,-.009));
    this.ribbons=this.tips.map((tip,i)=>{
      const k=i?1:-1;
      const r=new WeaponTrail(new T.Vector3(),new T.Vector3(-.26*k,-.24,0));
      r.life=.32;
      r.mesh.material=r.mesh.material.clone();
      const u=r.mesh.material.uniforms;
      u.uHot.value.setHex(0xfbffff);u.uMid.value.setHex(0xb372ff);u.uOld.value.setHex(0x592389);
      W.room.group.add(r.mesh);
      return r;
    });
    this.jet=socket('chest',0,.52,-.81);
    this.exhaust=0;
    this.port=socket('handL',-.22,-.06,-.12);
    this.grip=socket('handR',0,-.24,0);
    this.soles=['L','R'].flatMap(s=>[-.21,.65].map(z=>socket('foot'+s,0,-.466,z)));
    this.offGrip=socket('handL',0,-.24,0);
    this.guardGlow={value:0};
    this.belt=socket('hips',.69,.13,.06);
    const sword=this.sword=new T.Group(),model=ASSETS.cyberkatana.clone(true);
    const scale=this.b.height/3.8;
    model.position.y=-.22;sword.scale.set(2.35,1.95,2.35).multiplyScalar(scale);
    model.traverse(o=>{
      if(!o.isMesh)return;
      const m=o.material=patchMaterial(o.material.clone());
      const patch=m.onBeforeCompile;
      m.customProgramCacheKey=()=> 'takano-violet-guard';
      const glow=this.guardGlow;
      m.onBeforeCompile=function(shader,renderer){
        shader.uniforms.uGuard=glow;
        shader.fragmentShader='uniform float uGuard;\n'+shader.fragmentShader;
        patch.call(this,shader,renderer);
        shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`
          float edge=max(diffuseColor.b,max(diffuseColor.r,diffuseColor.g));
          diffuseColor.rgb=vec3(.55,.14,1.)*edge;
          totalEmissiveRadiance+=mix(vec3(.52,.095,1.),vec3(2.4,1.35,.08),uGuard)*edge;
        `);
      };
    });
    sword.add(model);this.b.group.add(sword);
    const trail=this.trail=new WeaponTrail(new T.Vector3(0,.35*scale,0),new T.Vector3(0,2*scale,0));
    trail.mesh.material=trail.mesh.material.clone();
    const u=trail.mesh.material.uniforms;
    u.uHot.value.setHex(0xffefff);u.uMid.value.setHex(0xbf66ff);u.uOld.value.setHex(0x6322ba);
    W.room.group.add(trail.mesh);
  }
  dispose(){
    if(this.mouthFrames){
      this.b.speakVowel(null);
      delete this.b.speakVowel;
      for(const frame of this.mouthFrames)frame.dispose();
      this.faceMaterial.dispose();
      this.mouthFrames=null;
    }
    this.light.dispose();
    for(const r of this.ribbons){
      r.mesh.removeFromParent();r.mesh.geometry.dispose();r.mesh.material.dispose();
    }
    this.trail.mesh.removeFromParent();this.trail.mesh.geometry.dispose();this.trail.mesh.material.dispose();
    this.sword.traverse(o=>{if(o.isMesh)o.material.dispose();});
  }
  muzzle(){return this.port.getWorldPosition(new T.Vector3());}
  // Two-bone solve to the centres of the fists. Keep both elbows outside the torso.
  swordArm(side,fist,target,weight){
    const upper=this.bones['upperarm'+side].o,lower=this.bones['forearm'+side].o;
    const at=o=>o.getWorldPosition(new T.Vector3());
    const shoulder=at(upper),elbow=at(lower),hand=at(fist);
    const a=shoulder.distanceTo(elbow),b=elbow.distanceTo(hand);
    const axis=hand.lerp(target,weight).sub(shoulder);
    const d=T.MathUtils.clamp(axis.length(),Math.abs(a-b)+.001,a+b-.001);
    axis.normalize();
    const along=(a*a-b*b+d*d)/(2*d);
    const pole=new T.Vector3(side==='R'?1:-1,-1.2,-.55).applyAxisAngle(UP,this.b.yaw);
    pole.addScaledVector(axis,-pole.dot(axis)).normalize();
    const bend=shoulder.clone().addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
    aimBone(upper,elbow,bend);
    aimBone(lower,at(fist),shoulder.addScaledVector(axis,d));
  }
  runningGuard(weight,cut){
    const world=o=>o.getWorldPosition(new T.Vector3());
    const centre=world(this.bones.upperarmR.o).lerp(world(this.bones.upperarmL.o),.5);
    const local=(x,y,z)=>new T.Vector3(x,y,z).applyAxisAngle(UP,this.b.yaw);
    const arc=Math.sin(cut*Math.PI);
    const lift=this.b.takano.highStrike*cut;
    centre.add(local(.11-.21*cut,-.19+.13*arc+.32*lift,.2+.095*arc));
    const axis=local(.7-1.6*cut,.62-.94*cut+1.6*lift,.32+.77*arc).normalize();
    this.swordArm('R',this.grip,centre.clone().addScaledVector(axis,.059),weight);
    this.swordArm('L',this.offGrip,centre.addScaledVector(axis,-.059),weight);
    const right=world(this.grip),left=world(this.offGrip);
    this.sword.position.lerp(this.b.group.worldToLocal(left.clone().lerp(right,.5)),weight);
    this.sword.quaternion.slerp(this.q.setFromUnitVectors(UP,right.sub(left).normalize()),weight);
  }
  blade(draw,slash){
    const sword=this.sword,group=this.b.group;
    const pos=a=>group.worldToLocal(a.getWorldPosition(new T.Vector3()));
    sword.position.copy(pos(this.belt)).lerp(pos(this.grip),draw);
    const dir=new T.Vector3(.06,-.4,-1).normalize();
    const cut=new T.Vector3(.95-slash*1.72,.92-slash*1.68,.22+Math.sin(slash*Math.PI)).normalize();
    sword.quaternion.setFromUnitVectors(UP,dir).slerp(this.q.setFromUnitVectors(UP,cut),draw);
    sword.quaternion.premultiply(this.root.quaternion);
    const a=this.b.takano,m=a.mode;
    const weight=m==='weave'?smooth(a.time,0,.2):m==='cut'?1-smooth(-a.untilHit,.15,.36):m==='rebound'?1-smooth(a.time,0,.32):0;
    this.guardGlow.value=(m==='cut'&&a.untilHit>0)||a.counterable?1:0;
    if(weight>0)this.runningGuard(weight,m==='cut'?smooth(-a.untilHit,-.10,.14):0);
    this.trail.sample(sword,a.exposed||m==='cut'&&a.untilHit<.14&&a.untilHit>-.19);
    this.trail.update();
  }
  cartwheel(a){
    const root=this.root,back=a.mode==='spring',phase=back?a.progress:1-a.evade/a.span;
    const {t,travel}=dodgeTiming(phase,back?.47:.45);
    const w=Math.sin(Math.PI*t),split=Math.sin(Math.PI*smooth(t,.06,.94));
    const tilt=-(back?1:a.sign)*Math.PI*2*travel;
    root.rotation.set(back?tilt:0,a.rollYaw,back?0:tilt,'YXZ');
    root.position.set(0,0,0);
    this.turn('spine',back?-.34*w+.48*Math.sin(2*Math.PI*t):.22*w);this.turn('chest',0);this.turn('head',.1);
    for(const s of ['L','R']){
      const k=s==='R'?1:-1,lead=k*a.sign;
      if(back){
        const lift=smooth(t,0,.32)*(1-smooth(t,.62,.98));
        const tuck=Math.sin(Math.PI*smooth(t,.63,1));
        this.turn('upperarm'+s,-.32-2.76*lift,0,k*.13);
        this.turn('forearm'+s,-.13-.28*tuck);
        this.turn('thigh'+s,.34*w+k*.42*split-.92*tuck,0,k*.085);
        this.turn('shin'+s,.25*w+1.23*tuck);
        this.turn('foot'+s,.34*w-.37*tuck);
        continue;
      }
      const reach=smooth(t,.03,.43-lead*.065)*(1-smooth(t,.57-lead*.065,.98));
      this.turn('upperarm'+s,-.26*w,0,k*(.12+reach*2.89));
      this.turn('forearm'+s,-.1);
      this.turn('thigh'+s,-.28*w,0,k*split*1.04);
      this.turn('shin'+s,.25*w);
      this.turn('foot'+s,.08*w);
    }
    root.updateWorldMatrix(true,true);
    const hip=this.bones.hips.o.getWorldPosition(new T.Vector3()).sub(this.b.pos);
    root.position.set(-hip.x,0,-hip.z);
    let floor=Infinity;
    for(const s of ['L','R']){
      for(const [joint,margin] of [['hand',.26],['foot',.245],['head',.43],['hips',.34]]){
        floor=Math.min(floor,(this.bones[joint+s]||this.bones[joint]).o.matrixWorld.elements[13]-margin*this.b.height/3.8);
      }
    }
    // Toe clearance as the legs whip underneath the hips.
    const toes=back?.098*Math.sin(Math.PI*smooth(phase,.59,.99)):0;
    root.position.y=this.b.pos.y-floor+toes;
  }
  pose(dt){
    const b=this.b,a=b.takano,t=this.t+=dt,m=a.mode,p=a.progress;
    const intro=m==='intro',launch=intro?a.launch:-1;
    const dying=m==='overload';
    const spring=m==='spring',fall=m==='fall',rolling=spring||a.evade>0&&a.roll,hover=launch>1.1||dying||m==='waltz'||m==='feint'||m==='carpet'||m==='landing'||m==='spiral'||m==='sweep'||m==='flank'||m==='fork'||m==='rise'||m==='air'||m==='draw'||m==='escape';
    const run=m==='weave',cut=m==='cut',bounce=m==='rebound';
    const guard=run?smooth(a.time,0,.22):cut?1-smooth(-a.untilHit,-.10,.28):bounce?1-smooth(p,0,.36):0;
    const broken=dying||b.phase===3,stall=a.stall||0;
    const flicker=broken&&!W.noFlash?Math.sin(t*9.3)*Math.pow(.5+.5*Math.sin(t*4.3),6):0;
    const dance=m==='waltz'&&!broken,bankTurn=m==='feint'?Math.sin(Math.PI*smooth(p,.32,1)):0;
    const roll=dance?smooth(p,.52,.71):0;
    const palm=m==='palm',spin=broken?0:m==='spiral'?smooth(p,.1,.91):dance?smooth(p,.17,.36):0;
    const wind=palm?smooth(a.time,0,.32)*(1-smooth(-a.untilHit,-.09,.04)):0;
    const strike=palm?smooth(-a.untilHit,-.09,.03)*(1-smooth(-a.untilHit,.10,.41)):0;
    const dive=m==='dive',slash=dive?a.diveSwing:m==='recover'?1:0;
    const draw=fall?1-smooth(p,0,.48):dive?1:m==='draw'?smooth(p,.17,.76):m==='recover'?1-smooth(p,.06,.95):0;
    const speed=Math.hypot(b.vel.x,b.vel.z),fast=Math.min(1,speed/7);
    this.walk=T.MathUtils.damp(this.walk,(m==='ground'||run||cut||intro)&&!rolling?Math.min(1,speed/2):0,12,dt);
    this.stride+=dt*Math.min(run?18:11,speed*2.35);
    const step=Math.sin(this.stride)*this.walk;
    const fold=fall?1:spring?1-smooth(p,.62,1):rolling?Math.sin(Math.PI*(1-a.evade/a.span)):0;
    const airborne=hover||dive||bounce;
    const wingsOut=airborne&&(!intro||launch>2)&&!(m==='landing'&&p>.7)&&!(dive&&p>.83);
    this.wingOpen=T.MathUtils.clamp((this.wingOpen||0)+dt*(wingsOut?3.8:-7),0,1);
    const deploy=intro?smooth(launch,2,3.54):airborne?smooth(this.wingOpen,0,1):0,wave=Math.sin(t*3.35);
    // First draw during the opening shot, before takeoff. With deployment
    // at zero the neon shader discards every pixel.
    const prime=intro && a.time<.35 && launch<0;
    this.light.visible=deploy>0 || prime;
    this.phase.value.set(Math.floor(deploy*18)/18,W.noFlash?1:(dive?1.7:b.phase>=2?1.35:1)+.46*wave+(a.bloom||0),
      broken&&!W.noFlash?T.MathUtils.clamp(stall*.93+flicker,-1,1):0);
    this.root.rotation.set(0,b.yaw,0,'YXZ');
    this.root.position.set(0,-.042*step*step-(fall?.095:0),0);
    const lateral=T.MathUtils.clamp((b.vel.x*Math.cos(b.yaw)-b.vel.z*Math.sin(b.yaw))/10,-1,1);
    this.bank=T.MathUtils.damp(this.bank||0,rolling?0:-lateral*(hover?.48:.24),12,dt);
    this.flight=T.MathUtils.damp(this.flight||0,hover?1:0,13,dt);
    const lead=Math.abs(this.bank)>.2?Math.sign(this.bank):(this.lead||1);
    this.lead=lead;
    this.kneeSide=T.MathUtils.damp(this.kneeSide??lead,lead,9,dt);
    const fly=this.flight,beat=Math.sin(t*5.7),bank=this.bank;
    const arc=Math.sin(spin*Math.PI);
    const barrel=roll*Math.PI*2*a.side;
    this.root.rotation.z=bank*.58+arc*.42*a.side+barrel+bankTurn*.95*a.side+stall*.88;
    // Rotate about the waist so the body stays centred on the flight path.
    if(roll>0&&roll<1){
      this.root.position.x+=Math.cos(b.yaw)*Math.sin(barrel);
      this.root.position.z-=Math.sin(b.yaw)*Math.sin(barrel);
      this.root.position.y+=1-Math.cos(barrel);
    }
    this.root.rotation.y+=a.side*spin*Math.PI*2;
    this.root.rotation.x=-arc*.32+stall*.36+(m==='feint'?.92*Math.sin(p*2*Math.PI):0);
    this.root.position.y+=fly*.063*beat-.1*wind-.077*guard;
    const twist=stall*.53+.27*guard+fly*(.24*Math.sin(t*3.1)+bank*.52)+wind*.64-strike*.78;
    this.turn('hips',0,twist,fly*.115*Math.sin(t*3.1-.6));
    const flourish=Math.sin(Math.PI*p);
    const sweep=m==='sweep'?(a.cross.x*Math.cos(b.yaw)-a.cross.z*Math.sin(b.yaw))*flourish:0;
    const spread=m==='fork'?flourish:0;
    const lean=run||cut||bounce?.13+.86*guard-(bounce?.54*Math.sin(Math.PI*p):0):palm?.18+.32*strike:m==='flank'?.3+.52*(1-smooth(p,0,.32)):fall?.86:dive?.82-.48*slash:m==='escape'?-.32:fly*(.29+.12*beat)+.14*fast;
    this.turn('spine',lean+.02*wave,-step*.11+bank*.65-twist*.48,bank*.42);
    this.turn('chest',-.035-.15*Math.max(0,b.flash),-.1*step-twist*.35+.44*sweep+draw*(.48-.94*slash));
    this.turn('head',.16-lean*(.55+.28*guard)+.2*Number(hover),.15*step-bank*.45-twist*.17,-bank*.68);
    const aim=a.mark||W.player?.pos,dist=aim?Math.hypot(aim.x-b.pos.x,aim.z-b.pos.z):10;
    const pitch=Math.atan2(b.pos.y+b.height*.79-(aim?.y||0)-(m==='ground'?1:0),dist);
    for(const s of ['L','R']){
      const k=s==='L'?1:-1,f=step*k;
      const knee=.04+Math.max(0,k*Math.cos(this.stride))*this.walk*(run?1.06:.62);
      const bent=broken?.5+.43*k*Math.sin(t*9):.5*(1+k*this.kneeSide);
      const legSweep=fly*(T.MathUtils.lerp(.26+.14*Math.sin(t*5.7-.85),-.88+.15*beat,bent))-.34*wind;
      this.turn('thigh'+s,fall?-.72+k*.27:dive?.56:legSweep-(run?.79:.45)*f-knee*.42-.24*guard,0,-k*(.04+fly*.13));
      this.turn('shin'+s,fall?1.18:dive?.28:knee+.36*guard+.58*wind+fly*(T.MathUtils.lerp(.12+.09*beat,1.53-.18*Math.sin(t*5.7-.48),bent)));
      this.turn('foot'+s,hover||dive?.52+.1*k:.34*f-.52*knee);
      if(palm&&s==='L'){
        this.turn('upperarmL',-.42+.65*wind-(1.6+.86*a.highStrike)*strike,0,-.65*wind);
        this.turn('forearmL',-.23-1.81*wind);
      }else if(s==='L'&&!draw&&m!=='recover'&&!fall){
        this.turn('upperarmL',-1.22+pitch-lean-a.kick*.29,0,-.08+.38*sweep);
        this.turn('forearmL',-.35-.24*a.kick);
      }else{
        this.turn('upperarm'+s,fly*(.56+.21*beat)+.38*f-draw*(k===1?-.7:2.05-.93*slash),0,-k*(.09+.025*wave+draw*.72+spread*.95+fly*(.48+.23*beat+.84*arc)+Math.abs(bank)));
        this.turn('forearm'+s,-.23-.43*fast-.37*draw);
      }
      this.turn('wing'+s,0,-k*(.68*(1-deploy)+.12+.09*wave+(dive?.74:.95*fold+.56*guard)),k*(.13+.06*wave-.42*spread+.28*k*sweep+fly*(.32+.14*beat+.42*arc)+k*bank*.65+Math.max(0,k*stall)*1.12+Math.max(0,k*flicker)*.47));
      this.turn('wingTip'+s,0,-k*.13*Math.sin(t*3.35-.65));
    }
    if(run||cut){
      let floor=Infinity;
      for(const sole of this.soles){
        sole.updateWorldMatrix(true,false);
        floor=Math.min(floor,sole.matrixWorld.elements[13]);
      }
      this.root.position.y+=T.MathUtils.clamp(b.pos.y-floor,-.04,.15);
    }
    if(intro){
      // Eight measured strides over the approach, tied to distance on the music clock.
      const distance=a.introDistance||0,phase=distance*8*Math.PI/5.3;
      const walk=smooth(distance,0,.24)*(1-smooth(distance,5.02,5.3));
      const stride=walk*Math.sin(phase),shift=walk*Math.cos(phase);
      // Settle just after heel contact, then rise over the planted leg.
      const settle=walk*Math.pow(Math.sin(phase-.22),6);
      this.turn('hips',0,.105*stride,-.041*shift);
      this.root.position.x=.022*shift;
      this.root.position.y+=.042*step*step-.021*stride*stride-.014*settle;
      const reach=a.reach||0,dodge=a.flinch||0;
      const breath=Math.sin(t*2.7),speaking=a.speaker==='boss';
      const order=speaking&&a.gesture===1?smooth(a.speech,0,.7)*(1-smooth(a.speech,2.6,4.2)):0;
      const hush=speaking&&a.gesture===2?Math.sin(Math.PI*smooth(a.speech,0,3.8)):0;
      const nod=speaking?Math.sin(Math.PI*smooth(a.speech,.12,1.25)):0;
      const brace=launch<0?0:Math.sin(Math.PI*smooth(launch,0,1.42));
      const open=smooth(launch,1,3.1),climb=smooth(launch,3.5,4.6)*(1-smooth(launch,6.1,7.8));
      this.root.position.y-=.13*brace+.24*dodge;
      this.turn('spine',.04+.013*breath+.46*brace-.17*open+.16*reach+.28*dodge,-.24+.17*open+.42*dodge-.155*stride,.055*Math.sin(t*.85)+.43*dodge+.031*shift);
      this.turn('chest',-.035-.012*breath,.12+.17*order);
      this.turn('head',.025+.11*nod-.18*brace+.43*open,.12-.15*order-.17*hush+.05*stride,-.13*hush+.01*shift);
      for(const s of ['L','R']){
        const k=s==='L'?1:-1;
        this.turn('upperarm'+s,.06+.05*k+.22*climb+.255*k*stride-(k>0?order*1.1+1.55*reach:hush*.64)+.52*dodge,0,-k*(.12+.94*open-.66*climb+.29*reach));
        this.turn('forearm'+s,-.21-(k>0?.47*order:1.55*hush));
        if(!open){
          const swing=Math.max(0,k*shift),load=Math.max(0,k*stride)*settle;
          this.turn('thigh'+s,-.54*brace+.09*k*(1-walk)-.405*k*stride-.16*swing-.05*load-.53*dodge,0,-k*(.12-.14*walk+.32*dodge));
          this.turn('shin'+s,1.04*brace+.1+.49*swing+.10*load+1.02*dodge);
          this.turn('foot'+s,.34*k*stride-.30*swing-.05*load);
        }
      }
    }
    if(dying){
      const flop=Math.sin(p*22),collapse=smooth(p,.76,1);
      this.root.rotation.x+=.38*flop-.64*collapse;
      this.turn('spine',-.42+.38*flop,.2*flop,-.28*stall);
      this.turn('head',-.35+.76*collapse);
      for(const s of ['L','R']){
        const k=s==='L'?1:-1;
        this.turn('upperarm'+s,.45+.35*k*flop,0,-k*(.32+.92*collapse+.22*flop));
        this.turn('forearm'+s,-.26-.36*Math.max(0,k*flop));
        this.turn('thigh'+s,.25+.24*k*flop,0,-k*.12);
        this.turn('shin'+s,.26+.36*Math.max(0,-k*flop));
      }
    }
    if(rolling)this.cartwheel(a);
    this.blade(draw,slash);
    for(let i=0;i<2;i++){
      const r=this.ribbons[i];
      if(this.second!==b.phase)r.mesh.material.uniforms.uMid.value.setHex(broken?0xff458b:b.phase===2?0x67edff:0xb372ff);
      if(!airborne){
        if(r.mesh.visible||r.last)r.clear();
        if(prime){
          r.P.fill(0,0,12);
          r.mesh.geometry.attributes.position.needsUpdate=true;
          r.mesh.geometry.setDrawRange(0,6);
          r.mesh.visible=true;
        }
        continue;
      }
      r.sample(this.tips[i],deploy>.6);
      r.update();
    }
    this.second=b.phase;
    if(dt>0&&airborne&&deploy>.1&&W.fx){
      this.exhaust+=dt*(dive||speed>6?108:54);
      const n=Math.floor(this.exhaust);
      if(!n)return;
      this.exhaust-=n;
      const jet=this.jet.getWorldPosition(new T.Vector3());
      const dir=b.vel.clone().multiplyScalar(-1).setY(dive?9:-6).normalize();
      W.fx.emit(jet.x,jet.y,jet.z,n,{col:0x9d3eff,col2:0xffddff,dir,spread:.17,speed:7,life:.21,size:.14,grav:0});
    }
  }
}
