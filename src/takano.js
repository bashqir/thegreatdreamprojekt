import {Vector3,MathUtils} from 'three';
import {W} from './state.js';
import {GROUPS} from './physics.js';
import {spawnProjectile} from './combat.js';
import {audio} from './audio.js';
import {gunModel} from './weapons.js';
import {lolaScreen,tvOn} from './lola.js';

// Anime [Pro Sound Effects], source IDs, offsets and lengths in seconds.
const clips={
  bolt:[0,0.36], // GDnC2
  pulse:[0.44,0.32], // s1hQX
  rocket:[0.84,0.55], // FA1p0
  roll:[1.47,0.35], // VT1Qz
  dash:[1.9,0.42], // 9dpwk
  lift:[2.4,0.78], // IDFSU
  arc:[3.26,0.5], // XQ07t
  fault:[3.84,0.46], // YoXmk
  surge:[4.38,1.45], // urchb
  blast:[5.91,2.45], // O7Fx5
  slice:[8.44,0.46], // f9LNb
};
const vec=(x=0,y=0,z=0)=>new Vector3(x,y,z);
const flat=(a,b)=>a.clone().sub(b).setY(0);
const valid=a=>a?.ch&&!a.dead&&a.isAlly&&typeof a.down==='function';
const ease=t=>t*t*(3-2*t);
const duration={intro:48,overload:2.55,ground:3,waltz:3.25,carpet:2.55,feint:1.55,landing:.62,weave:2.1,cut:.70,rebound:.64,palm:1.205,spiral:1.08,escape:.86,rise:.58,air:2.2,sweep:2.35,fork:2.55,flank:1.75,draw:.56,dive:.875,recover:.36,fall:.4,spring:.54};

// A run and its finishing cut are one attack. Takeoffs and recoveries are transitions.
const approachTime=.66, strikeTime=.805;
const contact={cut:.34,palm:.785,dive:strikeTime};
const warningLead=.38, breakLock=.145;
const attacks=new Set(['ground','weave','palm','escape','air','sweep','fork','flank','waltz','carpet','feint']);
const clamp01=x=>MathUtils.clamp(x,0,1);
export class Takano {
  constructor(b){
    this.b=b;this.side=1;this.evade=0;this.kick=0;this.follow=false;
    this.moves=0;this.targets=[];this.clock=0;this.highStrike=0;
    this.enter('ground');
  }
  sound(key,vol,rate=1,pos=this.b.pos){
    const [offset,duration]=clips[key];
    return audio.play('takano_combat',{event:'takano_'+key,offset,duration,pos,vol,rate,
      ref:key==='blast'?16:8,jit:key==='blast'?0:.05});
  }
  introStage(entry){
    const b=this.b,p=W.player,fp=p.fp,drawn=!!p.gunObj?.visible;
    // Some drivers defer compilation until the first draw. Submit distant
    // signs once in the opening shot; GPU clipping keeps them off screen.
    const signs=[];
    W.scene.traverse(o=>{
      if(o.frustumCulled && o.geometry?.type==='PlaneGeometry' && o.material?.isMeshBasicMaterial && o.material.map){
        signs.push(o);o.frustumCulled=false;
      }
    });
    const restoreSigns=()=>{for(const o of signs)o.frustumCulled=true;signs.length=0;};
    const floor=b.pos.y;
    p.fp=false;p.fpArms();p.showGun(false);
    (p.rig.bones.neck||p.rig.bones.head)?.scale.setScalar(1);
    this.enter('intro');this.evade=0;this.targets.length=0;
    const origin=b.pos.clone(),forward=flat(p.pos,origin).normalize(),side=vec(forward.z,0,-forward.x);
    const {obj:gun,info}=gunModel('pistol');
    gun.visible=false;W.scene.add(gun);
    const {c,draw}=lolaScreen();
    c.style.cssText='position:fixed;left:4%;bottom:22%;width:min(36vw,48vh);z-index:10000;pointer-events:none;image-rendering:pixelated;display:none';
    document.body.append(c);
    let call=null,panic=-1,fired=false,pulled=false;
    const ramp=(t,start,end)=>ease(clamp01((t-start)/(end-start)));
    this.introDistance=this.reach=this.flinch=0;
    // Keep the tremor in the hands and the prop, never on the camera.
    const tremor=(t,phase)=>Math.sin(43*t+phase)*.64+Math.sin(61*t-phase)*.36;
    const fearPose=(time,t)=>{
      const rig=p.rig,weight=ramp(time,4.7,6.3)*(1-ramp(this.launch,.3,1.5));
      if(!weight)return;
      const alarm=ramp(time,23,29.8),startle=ramp(t,.04,.21)*(1-ramp(t,.25,.88));
      const pleading=ramp(t,1.1,1.63)*(1-ramp(t,3.2,4.6));
      const shiver=weight*(.005+.008*alarm+.012*pleading+.009*startle);
      const hunch=weight*(.1+.08*alarm+.033*Math.sin(time*5)+.1*pleading);
      rig.bend('chest',side,-hunch);
      rig.bend('spine',side,.11*weight+.22*startle);
      rig.bend('neck',side,.54*hunch);
      rig.leanSpine(-.045*weight-.09*startle);
      for(const hand of ['R','L']){
        const k=hand==='R'?1:-1;
        rig.bend('shoulder'+hand,forward,k*weight*(.14+.09*alarm+.19*startle));
        if(k>0&&t>.13&&this.launch<1)continue;
        const x=k*(.115+.147*pleading)+shiver*tremor(time,k);
        const y=.97+.12*alarm+.16*startle+.087*pleading-.055*k+shiver*tremor(time,k*2);
        const wrist=p.pos.clone().addScaledVector(side,x).addScaledVector(forward,-.28-.11*pleading);
        wrist.y+=y;
        if(k>0&&t>=0)wrist.lerp(p.pos.clone().addScaledVector(side,.235).addScaledVector(forward,-.06).add(vec(0,.77,0)),ramp(t,0,.13));
        rig.armIK(hand,wrist,p.pos.clone().addScaledVector(side,k*.27).add(vec(0,.48,0)),weight);
        rig.handAlong(hand,vec(0,.54+.5*pleading,0).addScaledVector(side,-k*.68).addScaledVector(forward,-.32),weight);
      }
      return shiver;
    };
    this.launch=-1;this.speech=0;this.gesture=0;this.speaker='';
    audio.setIntensity(.08);
    return {
      cue:step=>{
        if(step.t==='wait'||step.t==='line'){
          call=step.who==='pda'?step:null;
          c.style.display=call?'block':'none';
          if(call)tvOn(c);
        }
        if(step.panic)panic=0;
        if(step.t==='line'){
          this.speaker=step.who;this.speech=0;
          if(step.who==='boss')this.gesture++;
        }
        if(step.launch){this.launch=0;this.speaker='';this.sound('fault',.46,.75);}
      },
      tick:dt=>{
        if(signs.length&&this.time>.1)restoreSigns();
        this.time+=dt;this.speech+=dt;
        if(call)draw(call.text,this.speech,call.emo);
        const shake=fearPose(this.time,panic<0?-1:panic+dt)||0;
        if(panic<0)this.introDistance=flat(b.pos,origin).length();
        if(panic>=0){
          const t=panic+=dt;
          this.reach=ramp(t,0,.16)*(1-ramp(t,.29,.49));
          this.flinch=ramp(t,.31,.51)*(1-ramp(t,.64,1.59));
          const evade=ramp(t,.32,.54),back=ramp(this.launch,3.55,6.85);
          b.pos.copy(origin).addScaledVector(forward,5.3*(1-back)).addScaledVector(side,-.60*evade*(1-back));
          b.yaw=Math.atan2(forward.x,forward.z)+.42*evade*(1-back);
          if(this.launch<0)b.group.position.copy(b.pos);
          // A cinematic prop only. No inventory swap, projectile or combat events.
          gun.visible=t>.13&&this.launch<1;
          if(gun.visible){
            if(!pulled){pulled=true;audio.play('gun_draw',{vol:.55});}
            const lift=ramp(t,.13,.4),kick=ramp(t,.42,.49)*(1-ramp(t,.49,.79)),lower=ramp(t,.91,2.22);
            const wrist=p.pos.clone().addScaledVector(side,.235-.11*lift+shake*tremor(this.time,1)).addScaledVector(forward,-.06-.43*lift+.13*kick+.18*lower);
            wrist.y+=.77+.53*lift+.12*kick-.31*lower+shake*tremor(this.time,2);
            const aim=forward.clone().negate().addScaledVector(side,-.13);
            aim.y=-1.9+2.01*lift+.47*kick-.68*lower+shake*2*tremor(this.time,2);aim.normalize();
            const rig=p.rig;
            rig.armIK('R',wrist,p.pos.clone().addScaledVector(side,.51).add(vec(0,.41,0)),1);
            rig.handAlong('R',aim,1);rig.handRoll('R',side.clone().negate(),1);
            gun.position.copy(rig.bones.handR.getWorldPosition(vec()));
            gun.lookAt(gun.position.clone().add(aim));
            gun.position.sub(info.grip.clone().applyQuaternion(gun.quaternion));
            if(!fired&&t>=.42){
              fired=true;
              const muzzle=gun.localToWorld(info.muz.clone());
              audio.play('pist_f1',{vol:.96});this.sound('dash',.54,1.16);
              W.fx.flash(muzzle,.52,.11,0xffd68a);W.fx.light(muzzle,0xffc470,4,5,.12);
              W.fx.tracer(muzzle,muzzle.clone().addScaledVector(forward,-18).addScaledVector(side,-2).add(vec(0,2,0)),0xffe6b2,.12);
              W.fx.smoke(muzzle,3,0xab9883);
            }
          }
        }
        if(this.launch<0)return true;
        const old=this.launch;
        this.launch+=dt;
        const u=this.launch;
        if(old<1.1&&u>=1.1){
          this.sound('lift',.9,.8);
          W.fx?.ring(b.pos,2.4,0xc979ff,.65);
          W.fx?.sparks(b.pos,22,vec(0,1,0),0xe297ff);
        }
        if(old<2.1&&u>=2.1){this.sound('surge',.56,1.23);audio.syn('guardShield',{pos:b.pos,vol:.5});}
        if(old<3.65&&u>=3.65){this.sound('dash',.94,.76);audio.setIntensity(.7);}
        const hover=ease(clamp01((u-1.1)/1.3)),soar=ease(clamp01((u-3.65)/3.08));
        b.pos.y=floor+(1.14*hover)+(5.46-floor)*soar+.24*Math.sin(Math.PI*soar);
        // Pose and sample the ribbons only after all three coordinates are final.
        b.animate(Math.min(dt,.05));
        return true;
      },
      dispose:()=>{
        restoreSigns();c.remove();gun.removeFromParent();b.pos.copy(origin);
        p.fp=fp;p.showGun(drawn);p.fpArms();
        b.pos.y=6.6;b.group.position.copy(b.pos);
        b.yaw=Math.atan2(entry.x-b.pos.x,entry.z-b.pos.z);
        this.enter('air');this.next=.75;this.speaker='';
        b.cityWing.wingOpen=1;b.animate(0);
        audio.setIntensity(1);
      }
    };
  }
  overload(){
    const b=this.b;
    b.hp=0;b.untargetable=true;
    this.enter('overload');
    this.evade=0;this.targets.length=0;this.kick=0;
    this.spinStart=b.yaw;
    this.axis=flat(vec(),b.pos).normalize();
    if(!this.axis.lengthSq())this.axis=b.forward();
    this.cross=vec(this.axis.z,0,-this.axis.x).multiplyScalar(this.side);
    this.sound('fault',.95,.75);
    audio.syn('guardDrive',{pos:b.pos,vol:.68});
  }
  lastFlight(dt){
    const b=this.b,prev=this.time;
    this.time+=dt;
    const t=this.progress;
    // Climb clear of street furniture before banking into the central plaza.
    const across=ease(clamp01((t-.18)/.69)),arc=Math.sin(Math.PI*across);
    const climb=ease(clamp01(t/.4)),drop=ease(clamp01((t-.82)/.18));
    const wobble=Math.sin(t*31)*Math.sin(Math.PI*t);
    const next=this.from.clone().multiplyScalar(1-across)
      .addScaledVector(this.cross,arc*(2.5+.55*wobble));
    next.y=this.from.y+(8.8-this.from.y)*climb+arc*1.35+.55*wobble-drop*1.4;
    b.vel.copy(next).sub(b.pos).multiplyScalar(1/Math.max(.001,dt));
    b.pos.copy(next);
    b.yaw=this.spinStart+this.side*(across*4.8+drop*1.45)+.25*wobble;
    this.stall=.83*Math.sin(t*22)+.17*Math.sin(t*53);
    this.bloom=drop*1.6;
    b.animate(dt);
    if(prev<.26&&this.time>=.26)this.sound('lift',.84,.77);
    if(prev<1.17&&this.time>=1.17)this.sound('surge',.87,1.08);
    if(Math.floor(prev*10)!==Math.floor(this.time*10)){
      const tip=b.cityWing.tips[this.stall>0?1:0].getWorldPosition(vec());
      W.fx?.sparks(tip,6,vec(0,-1,0),0xe483ff);
      W.fx?.smoke(b.chestPos(),1,0x453747);
    }
    if(t===1)b.finishDeath({kind:'blast'});
  }
  get exposed(){return this.mode==='dive';}
  get progress(){return Math.min(1,this.time/duration[this.mode]);}
  get untilHit(){return contact[this.mode]-this.time;}
  warn(){
    this.warned=true;
    // Anime Accent Metal Ping (vckbF), first hit. Keep the timing independent of distance.
    audio.play('takano_cue',{important:true,jit:0,vol:.85});
  }
  get counterable(){
    return this.exposed&&this.time>=approachTime&&this.time<strikeTime&&!this.struck;
  }
  get diveSwing(){return ease(clamp01((this.time-strikeTime+.085)/.145));}
  takeDiveHit(amount,counter){
    const hit=Math.min(amount,this.budget);
    this.budget-=hit;
    const interrupt=this.counterable&&(counter==='kick'||counter==='blade')&&
      W.phys.los(W.player.chestPos(),this.b.chestPos(),GROUPS.rayWorld);
    if(interrupt){
      const pos=this.b.chestPos();
      audio.play('parry',{pos,vol:1,rate:1.08});
      W.fx?.sparks(pos,18,this.b.forward(),0xffdc83);
    }
    if((interrupt||this.budget<=0)&&this.b.hp>hit)this.enter('fall');
    return hit;
  }
  ignite(phase=2){
    const b=this.b;
    b.phase=phase;this.bloom=1;
    if(phase===3)audio.syn('zap',{pos:b.pos,vol:.8});
    audio.play('osa_charge',{pos:b.pos,vol:.68,rate:1.18});
    audio.syn('guardShield',{pos:b.pos,vol:.52});
    W.fx?.sparks(b.chestPos(),24,vec(0,1,0),0x66eeff);
  }
  parry(point){
    const b=this.b;
    const cut=this.mode==='cut';
    const open=cut?this.time<contact.cut:this.mode==='palm'&&this.time>=.44&&this.time<contact.palm;
    if(!open||
       !W.phys.los(W.player.chestPos(),b.chestPos(),GROUPS.rayWorld))return;
    const pos=point||b.chestPos();
    audio.play('parry',{pos,vol:1,rate:1.08});
    W.fx?.sparks(pos,28,b.forward(),0xfff3aa);
    W.fx?.ring(b.pos,2.1,0xffee99,.22);
    W.hitstop=.075;
    if(cut){this.enter('rebound');return;}
    this.repulsed=true;
    this.enter('spring');
  }
  approach(){
    if(this.moves>=5)return 'draw';
    if(this.b.phase===3&&this.moves>=4)return Math.random()<.45?'feint':'draw';
    if(!this.patterns?.length)this.patterns=['air','sweep','fork','flank','carpet','waltz'];
    const options=this.patterns.filter(m=>m!==this.lastPattern);
    const mode=options[Math.floor(Math.random()*options.length)];
    this.patterns.splice(this.patterns.indexOf(mode),1);
    return this.lastPattern=mode;
  }
  chain(){
    const phase=this.b.phase;
    if(this.moves>=5)return 'draw';
    if(phase===2&&this.mode==='carpet'&&this.moves<=3&&Math.random()<.6)return 'landing';
    if(phase===2&&this.moves<4&&this.airCount<2)return this.approach();
    return Math.random()<(phase===1?.25:.55)?'feint':'draw';
  }
  predict(delay){
    const p=W.player,target=p.pos.clone();
    if(p.vel&&Math.random()<(this.b.phase===1?.28:.52)){
      const flight=this.b.pos.distanceTo(target)/19;
      target.add(p.vel.clone().setY(0).multiplyScalar(delay+flight).clampLength(0,5));
    }
    return target;
  }
  paintRocket(point,delay){
    const v=point.clone(),room=W.room;
    v.x=MathUtils.clamp(v.x,1-room.hw,room.hw-1);
    v.z=MathUtils.clamp(v.z,1-room.hd,room.hd-1);
    const floor=W.phys.ray(v.clone().add(vec(0,4,0)),vec(0,-1,0),12,GROUPS.rayWorld);
    if(floor)v.y=floor.point.y;
    v.y+=.06;
    this.targets.push({v,launch:this.clock+delay,mode:this.mode,paint:0});
  }
  tickRockets(dt){
    for(let i=this.targets.length-1;i>=0;i--){
      const q=this.targets[i];
      if(q.shot?!W.projectiles.includes(q.shot):q.mode!==this.mode){
        this.targets.splice(i,1);continue;
      }
      if(!q.shot&&this.clock>=q.launch){
        const origin=this.b.cityWing.muzzle();
        if(!W.phys.los(origin,q.v,GROUPS.rayWorld)){this.targets.splice(i,1);continue;}
        q.shot=this.shoot(true,q.v);
      }
      q.paint-=dt;
      if(q.paint>0||!W.fx)continue;
      q.paint=.085;
      const color=q.shot?0xff4928:0xffb03f;
      for(let j=0;j<12;j++){
        const angle=j*Math.PI/6;
        const edge=a=>q.v.clone().add(vec(2.07*Math.cos(a),0,2.07*Math.sin(a)));
        W.fx.tracer(edge(angle),edge(angle+.39),color,.13);
      }
    }
  }
  enter(mode){
    const b=this.b;
    if(mode==='dive'){this.moves=0;this.airCount=0;this.landed=false;}
    if(attacks.has(mode)){
      this.moves++;
      if(!['ground','weave','palm','escape'].includes(mode))this.airCount=(this.airCount||0)+1;
    }
    this.mode=mode;this.time=0;this.shots=0;this.from=b.pos.clone();
    this.next=mode==='ground'?.62:mode==='escape'?.22:.18;
    if(mode==='landing'){
      this.landed=true;this.evade=0;this.lastPalm=false;this.lastRush=false;
      audio.syn('swoosh',{pos:b.pos,vol:.55});
    }
    if(mode==='carpet'||mode==='feint'||mode==='waltz'){
      this.evade=0;this.side*=-1;
      const center=mode==='carpet'?this.predict(.7):W.player.pos.clone();
      const delta=flat(center,b.pos);
      this.axis=delta.lengthSq()>.01?delta.normalize():b.forward();
      this.cross=vec(this.axis.z,0,-this.axis.x).multiplyScalar(this.side);
      this.center=center;
      audio.syn('guardDrive',{pos:b.pos,vol:.55,spin:true});
      if(mode==='carpet'){
        for(let i=0;i<6;i++)this.paintRocket(center.clone().addScaledVector(this.axis,(i-2.5)*3.1),.7+.22*i);
      }
    }
    if(mode==='ground'){this.skipRush=this.lastRush;this.lastRush=false;}
    if(mode==='weave'){
      this.lastRush=true;
      this.runTime=MathUtils.clamp((flat(W.player.pos,b.pos).length()-4)/10,1.08,1.85);
      this.zig=this.side;
      this.evade=0;
      audio.play('kat_draw',{pos:b.pos,rate:1.26,vol:.86});
    }
    if(contact[mode]){
      this.evaded=false;
      this.lock=W.player.pos.clone();
      this.highStrike=0;
      this.warned=false;
    }
    if(mode==='cut'){
      const gap=flat(W.player.pos,b.pos);
      this.line=gap.lengthSq()>.01?gap.clone().normalize():b.forward();

      this.struck=false;
      this.warn();
      W.fx?.sparks(b.cityWing.grip.getWorldPosition(vec()),14,this.line,0xffd368);
    }
    if(mode==='rebound'){
      audio.syn('swoosh',{pos:b.pos,vol:.55});
      this.dir=this.line.clone().negate();
    }
    if(mode==='palm'){
      const gap=flat(W.player.pos,b.pos);
      this.palmDir=gap.lengthSq()>.01?gap.normalize():b.forward();
      this.struck=false;
      audio.play('osa_charge',{pos:b.pos,vol:.52,rate:1.55});
      W.fx?.sparks(b.cityWing.muzzle(),9,this.palmDir,0xffbc47);
    }
    if(mode==='spiral'){
      this.side*=-1;this.evade=0;
      const f=b.forward();
      this.dir=this.lane(vec(f.z,0,-f.x).multiplyScalar(this.side),6);
      audio.syn('guardDrive',{pos:b.pos,vol:.52,spin:true});
      this.sound('lift',.69,.94);
    }
    if(mode==='escape'||mode==='rise'){
      this.evade=0;this.side*=-1;
      this.dir=this.lane(mode==='escape'?flat(b.pos,W.player.pos).normalize():b.forward(),mode==='escape'?10:4);
      this.sound(mode==='rise'?'lift':'arc',.73);
    }
    this.mark=null;
    if(mode==='air')this.next=.02;
    if(mode==='flank'||mode==='sweep'||mode==='fork'){
      this.evade=0;
      const axis=flat(W.player.pos,b.pos).normalize();
      this.cross=vec(axis.z,0,-axis.x).multiplyScalar(this.side);
      if(mode==='flank')this.dir=this.lane(this.cross,8);
      this.next=mode==='flank'?1.1:mode==='fork'?.82:.7;
      audio.syn('swoosh',{pos:b.pos,vol:.72});
    }
    if(mode==='draw'){
      this.target=(!this.follow&&(W.allies||[]).find(valid))||W.player;
      this.evade=0;
      audio.play('kat_draw',{pos:b.pos,vol:1});
    }
    if(mode==='fall'){
      this.follow=false;this.evade=0;b.ch.vy=-15;
      audio.syn('swoosh',{pos:b.pos,vol:.8});
    }
    if(mode==='spring'){
      this.rollYaw=b.yaw;
      this.dir=b.forward().negate();
      audio.syn('impact',{pos:b.pos,mat:'metal',vol:.75});
      W.fx?.sparks(b.pos,10,vec(0,1,0),0xc787ff);
    }
    if(mode==='dive'){
      this.budget=40;
      this.evade=0;
      if(this.target!==W.player&&!valid(this.target))this.target=W.player;
      this.lock.copy(this.target.pos);
      this.diveDir=flat(this.lock,this.from);
      if(this.diveDir.lengthSq()<.01)this.diveDir.copy(b.forward());
      this.diveDir.normalize();
      audio.syn('guardDrive',{pos:b.pos,vol:.62});
      W.fx?.sparks(b.chestPos(),14,vec(0,1,0),0xc787ff);
      this.struck=false;
      audio.syn('swoosh',{pos:b.pos,vol:.9});
    }
  }
  // Score routes by clear distance, including the edge of the arena.
  lane(axis,length){
    const b=this.b,origin=b.pos.clone();origin.y+=.9;
    let best=-1,dir;
    for(const angle of [0,1,-1,1.57,-1.57,2.4,-2.4,Math.PI]){
      const v=axis.clone().applyAxisAngle(vec(0,1,0),angle*this.side);
      const h=W.phys.ray(origin,v,length+1,GROUPS.rayMove);
      const range=Math.min(length,(h?.toi??Infinity)-1,
        (W.room.hw-1-Math.sign(v.x)*origin.x)/(Math.abs(v.x)||.001),
        (W.room.hd-1-Math.sign(v.z)*origin.z)/(Math.abs(v.z)||.001));
      const score=range-Math.abs(angle)*.65;
      if(!dir||score>best){dir=v;best=score;}
      if(range>=length)break;
    }
    return dir;
  }
  dodge(dir){
    if(this.evade>0||this.retreat||!['ground','air','sweep','fork','flank','waltz','rise','escape','draw'].includes(this.mode))return;
    if(this.mode==='ground'&&this.progress===1)return;
    const b=this.b;
    this.side*=-1;
    const lateral=vec(dir.z,0,-dir.x).normalize();
    if(lateral.lengthSq()<.1)lateral.set(Math.cos(b.yaw),0,-Math.sin(b.yaw));
    this.roll=this.mode==='ground'&&b.pos.y<.4;
    this.evadeDir=this.lane(lateral.multiplyScalar(this.side),this.roll?5.8:3.8);
    this.evade=this.span=this.roll?.46:.25;
    this.sign=this.evadeDir.dot(vec(Math.cos(b.yaw),0,-Math.sin(b.yaw)))>0?1:-1;
    this.rollYaw=b.yaw;
    this.sound(this.roll?'roll':'dash',.66,this.roll?1.08:1.26);
  }
  anticipate(){
    const b=this.b;
    for(const p of W.projectiles){
      if(p.team!=='player'&&p.team!=='ally'||p.avoided===b)continue;
      const d=b.chestPos().sub(p.pos),t=d.dot(p.vel)/Math.max(.001,p.vel.lengthSq());
      if(t<0||t>.58||d.addScaledVector(p.vel,-t).lengthSq()>4.5)continue;
      if(!W.phys.los(p.pos,b.chestPos(),GROUPS.rayWorld))continue;
      p.avoided=b;this.dodge(p.vel);return;
    }
  }
  readAim(dt){
    // Instant rays have no flight time. React as the sight crosses the torso.
    const p=W.player,dir=p.aimDir;
    this.aimWait=Math.max(0,(this.aimWait||0)-dt);
    if(this.aimWait||!dir||!W.camera)return;
    const eye=W.camera.position,d=this.b.chestPos().sub(eye),along=d.dot(dir);
    if(along<0||along>50||d.addScaledVector(dir,-along).lengthSq()>1.1)return;
    if(!W.phys.los(eye,this.b.chestPos(),GROUPS.rayWorld))return;
    this.dodge(dir);this.aimWait=1.15;
  }
  // Paint fixed targets before firing. Dodging cannot move the painted pattern.
  pattern(dt){
    const fork=this.mode==='fork',flank=this.mode==='flank';
    const offsets=fork?[-3.8,3.8,0]:flank?[0]:[-4,-2,0,2,4];
    if(!this.mark){
      if(flank&&this.time<.48)return;
      const p=W.player;
      this.mark=fork?p.pos.clone():p.chestPos().clone();
      if(fork)this.mark.y+=.06;
      this.paint=0;
      audio.play('e_laser1',{pos:this.b.pos,rate:fork?.58:1.72,vol:.28});
    }
    const point=i=>this.mark.clone().addScaledVector(this.cross,offsets[i]);
    this.paint-=dt;
    if(this.paint<=0&&W.fx){
      this.paint=.08;
      for(let i=this.shots;i<offsets.length;i++){
        const v=point(i);
        if(fork){
          if(i===2&&this.shots<2)continue;
          for(let j=0;j<12;j++){
            const angle=j*Math.PI/6;
            W.fx.tracer(v.clone().add(vec(2.07*Math.cos(angle),0,2.07*Math.sin(angle))),
              v.clone().add(vec(2.07*Math.cos(angle+.38),0,2.07*Math.sin(angle+.38))),0xff8745,.12);
          }
        }else if(flank)W.fx.tracer(this.b.cityWing.muzzle(),v,0x68ffff,.11);
        else W.fx.sparks(v,2,vec(0,1,0),0xc787ff);
      }
    }
    if(this.shots>=offsets.length||this.time<this.next)return;
    const target=point(this.shots++);
    this.next+=fork?(this.shots===1?.12:.72):.21;
    return target;
  }
  shoot(rocket,target){
    const b=this.b,p=W.player,origin=b.cityWing.muzzle();
    const aim=target?.clone()||(rocket?p.pos.clone():p.chestPos().clone());
    if(rocket&&!target)aim.y+=.06;
    const dir=aim.sub(origin).normalize();
    const shot=spawnProjectile(rocket?'rocket':'shock',origin,dir,{
      team:'enemy',source:b,dmg:(rocket?13:7)*b.dmgMul,speed:rocket?19:this.mode==='flank'?42:26,
      areaMul:rocket?.69:1,col:rocket?0xff9358:0xc787ff,life:3
    });
    if(rocket)shot.mesh.scale.setScalar(.62);
    W.fx?.sparks(origin,5,dir,rocket?0xff9358:0xc787ff);
    const key=rocket?'rocket':this.mode==='waltz'||this.mode==='sweep'?'pulse':'bolt';
    this.sound(key,rocket?.67:.56,this.mode==='flank'?.78:1,origin);
    this.kick=1;return shot;
  }
  update(dt){
    const b=this.b,p=W.player;
    if(this.mode==='overload'){this.lastFlight(dt);return;}
    if(!p||p.dead)return;
    this.clock+=dt;
    this.bloom=Math.max(0,(this.bloom||0)-dt);
    this.time+=dt;b.flash=Math.max(0,b.flash-dt);this.kick=Math.max(0,this.kick-dt*7);
    const gap=flat(p.pos,b.pos),dist=gap.length();
    if(this.mode==='ground'&&this.time>.18&&!this.evade){
      const close=dist<5.8;
      const clear=Math.abs(p.pos.y-b.pos.y)<.8&&W.phys.los(b.chestPos(),p.chestPos(),GROUPS.rayWorld);
      if(b.phase>=2&&!this.skipRush&&dist>=4.5&&dist<=22&&clear){
        this.enter('weave');
      }else if((close||b.phase>=2&&this.time>=1.25&&dist<12)&&clear&&!this.lastPalm){
        this.lastPalm=true;
        this.enter('palm');
      }else if(close){this.lastPalm=false;this.retreat=true;}
    }
    if(this.retreat&&!this.evade){this.retreat=false;this.enter('escape');}
    if(!this.evade&&(this.mode==='ground'||this.mode==='air'))this.readAim(dt);
    if(!this.evade&&!this.exposed&&this.mode!=='fall'&&this.mode!=='spring')this.anticipate();
    const mode=this.mode,t=this.progress,move=vec();
    // A roll during the final approach breaks tracking for this strike only.
    if(contact[mode]&&!this.struck&&!this.evaded&&(mode!=='dive'||this.target===p)){
      if(!this.warned&&this.untilHit<=warningLead)this.warn();
      if(p.rolling&&this.untilHit<=breakLock)this.evaded=true;
      else this.lock.copy(p.pos);
    }
    if(mode==='palm'||mode==='cut'){
      const lift=clamp01((this.lock.y-b.pos.y)/1.35);
      this.highStrike=MathUtils.damp(this.highStrike,lift,22,dt);
      // Turn into the approach, then stay on the same side for the counter.
      if(!this.evaded&&this.time<(mode==='palm'?.46:.12)){
        const aim=flat(this.lock,b.pos);
        if(aim.lengthSq()>1)(mode==='palm'?this.palmDir:this.line).lerp(aim.normalize(),1-Math.exp(-dt*12)).normalize();
      }
    }
    const focus=mode==='cut'||mode==='rebound'?b.pos.clone().add(this.line):mode==='palm'?b.pos.clone().add(this.palmDir):mode==='draw'?this.target.pos:mode==='dive'?this.lock:p.pos;
    if(mode!=='spring'&&mode!=='fall'&&(!this.evade||!this.roll))b.face(focus,dt,17);
    let altitude=null,fire=false,nextMode;
    if(mode==='ground'){
      const aim=gap.normalize();
      move.copy(aim).multiplyScalar(MathUtils.clamp((dist-12)*2,0,9)*dt);
      move.addScaledVector(vec(aim.z,0,-aim.x),this.side*dt*(2.2+5.8*Math.pow(Math.sin(t*Math.PI*2),8)));
      if(this.time>=this.next&&!this.evade){
        fire='shock';this.next=this.time+(++this.shots%3===0?.85:.22);
      }
      if((t===1||b.phase>=2&&this.time>1.85)&&!this.evade&&!this.retreat){
        this.lastPalm=false;nextMode=b.phase===2?'spiral':'rise';
      }
    }else if(mode==='weave'){
      const run=Math.max(0,this.time-.22),u=Math.min(1,run/this.runTime);
      const aim=gap.normalize(),cross=vec(aim.z,0,-aim.x);
      const speed=MathUtils.clamp((dist-4)/Math.max(.14,this.runTime-run),0,13);
      if(run>0){
        move.copy(aim).multiplyScalar(dt*speed);
        move.addScaledVector(cross,this.zig*dt*11*Math.cos(3*Math.PI*u)*(1-ease(u**4)));
        if(Math.floor(run/.21)!==Math.floor((run-dt)/.21)){
          audio.play(['fs2','fs4','fs6'],{pos:b.pos,rate:1.28,vol:.48});
          W.fx?.sparks(b.pos,3,aim.clone().negate(),0xbb86ff);
        }
      }
      if(u===1||dist<2.8){
        nextMode=dist<6.7&&Math.abs(p.pos.y-b.pos.y)<.9&&W.phys.los(b.chestPos(),p.chestPos(),GROUPS.rayWorld)?'cut':'spiral';
      }
    }else if(mode==='cut'){
      const lunge=x=>ease(MathUtils.clamp(x/.205,0,1));
      if(!this.struck)move.copy(this.from).lerp(this.lock.clone().addScaledVector(this.line,-1.28),lunge(this.time))
        .sub(b.pos).setY(0).clampLength(0,dt*46);
      if(this.untilHit>0&&Math.floor(this.time*15)!==Math.floor((this.time-dt)*15))
        W.fx?.sparks(b.cityWing.grip.getWorldPosition(vec()),3,this.line,0xffd368);
      if(t===1)nextMode='spiral';
    }else if(mode==='rebound'){
      const prev=Math.max(0,(this.time-dt)/duration.rebound);
      move.copy(this.dir).multiplyScalar(5*((1-prev)**2-(1-t)**2));
      altitude=this.from.y+3.8*t*(1-t);
      if(t===1)nextMode='rise';
    }else if(mode==='palm'){
      const dash=x=>ease(MathUtils.clamp((x-.22)/.39,0,1));
      if(!this.struck)move.copy(this.from).lerp(this.lock.clone().addScaledVector(this.palmDir,-1.36),dash(this.time))
        .sub(b.pos).setY(0).clampLength(0,dt*48);
      if(this.time>=.22&&this.time-dt<.22)audio.play('kat_sw3',{pos:b.pos,vol:.38,rate:1.22});
      if(this.untilHit>0&&Math.floor(this.time*18)!==Math.floor((this.time-dt)*18))
        W.fx?.sparks(b.cityWing.muzzle(),3,this.palmDir,0xffc054);
      if(t===1)nextMode=b.phase===2?'spiral':'rise';
    }else if(mode==='spiral'){
      altitude=this.from.y+(6.6-this.from.y)*ease(t);
      const arc=x=>ease(MathUtils.clamp(x,0,1));
      const prev=Math.max(0,(this.time-dt)/duration.spiral);
      move.copy(this.dir).multiplyScalar(6*(arc(t)-arc(prev)));
      const bow=x=>Math.sin(Math.PI*x)**2;
      move.addScaledVector(vec(-this.dir.z,0,this.dir.x),this.side*2.7*(bow(t)-bow(prev)));
      if(t===1)nextMode=this.approach();
    }else if(mode==='escape'||mode==='rise'){
      const escape=mode==='escape';
      altitude=escape?this.from.y*(1-t)+3.6*4*t*(1-t):this.from.y+(6.6-this.from.y)*ease(t);
      move.copy(this.dir).multiplyScalar((escape?10:4)*(ease(t)-ease(Math.max(0,t-dt/duration[mode]))));
      if(escape&&this.shots<3&&this.time>=this.next){fire='rocket';this.shots++;this.next+=.25;}
      if(t===1)nextMode=escape?(b.phase===2?'spiral':'rise'):this.follow?'draw':this.approach();
    }else if(mode==='landing'){
      altitude=this.from.y*(1-ease(t));
      if(t===1)nextMode='ground';
    }else if(mode==='feint'){
      // An unarmed swoop, then a bank around the original target into the real draw.
      const dip=ease(clamp01(t/.42)),arc=ease(clamp01((t-.38)/.62));
      const radius=Math.min(8,flat(this.center,this.from).length()*.65+2);
      const end=this.center.clone().addScaledVector(this.axis,1.8);
      move.copy(this.from).lerp(end,dip)
        .addScaledVector(this.axis,radius*Math.sin(arc*Math.PI))
        .addScaledVector(this.cross,radius*arc).sub(b.pos).setY(0);
      altitude=this.from.y+(2.2-this.from.y)*dip+4.8*arc;
      if(t>=.38&&!this.shots){this.shots++;this.sound('arc',.8,.73);}
      if(t===1)nextMode='draw';
    }else if(mode==='carpet'){
      const pass=ease(clamp01((t-.08)/.88));
      const end=this.center.clone().addScaledVector(this.axis,10);
      move.copy(this.from).lerp(end,pass).sub(b.pos).setY(0).clampLength(0,dt*22);
      altitude=this.from.y+(6.6-this.from.y)*t+1.35*Math.sin(Math.PI*t);
      if(t===1)nextMode='draw';
    }else if(mode==='waltz'){
      const aim=gap.normalize(),turn=Math.cos(Math.PI*ease(clamp01((t-.42)/.21)));
      move.copy(aim).multiplyScalar(MathUtils.clamp((dist-8)*3,-9,10)*dt);
      move.addScaledVector(vec(aim.z,0,-aim.x),this.side*turn*dt*14);
      altitude=6.6+1.85*Math.sin(4*Math.PI*t);
      // Only shoot between rotations, when the firing arm is facing Sanko.
      if((t>=.17&&this.time-dt<duration.waltz*.17)||(t>=.52&&this.time-dt<duration.waltz*.52))
        this.sound('arc',.6,1.14);
      const beats=[.07,.14,.40,.48,.75,.83,.92];
      if(t>=beats[this.shots]){fire='shock';this.shots++;}
      if(t===1)nextMode='draw';
    }else if(mode==='air'){
      altitude=6.6+.55*Math.sin(t*Math.PI*2);
      const aim=gap.normalize();
      move.copy(aim).multiplyScalar(MathUtils.clamp(dist-10,-4,8)*dt);
      move.addScaledVector(vec(aim.z,0,-aim.x),this.side*dt*(8+3*Math.sin(t*Math.PI*2)));
      if(this.time>=this.next&&this.shots<6){
        this.paintRocket(this.predict(.36),.36);this.shots++;this.next+=.33;
      }
      if(t===1)nextMode='draw';
    }else if(mode==='sweep'||mode==='fork'||mode==='flank'){
      if(mode==='flank'){
        const dash=x=>ease(MathUtils.clamp(x/.48,0,1));
        move.copy(this.dir).multiplyScalar(8*(dash(this.time)-dash(this.time-dt)));
        altitude=this.from.y-3.1*Math.sin(Math.PI*t);
      }else{
        altitude=this.from.y+.48*Math.sin(Math.PI*2*t);
        if(mode==='sweep')move.copy(this.cross).multiplyScalar(3.2*dt);
      }
      fire=this.pattern(dt);
      if(t===1)nextMode='draw';
    }else if(mode==='draw'){
      altitude=this.from.y+1.6*ease(t);
      if(t===1)nextMode='dive';
    }else if(mode==='dive'){
      const ally=this.target!==p;
      if(ally&&valid(this.target))this.lock.copy(this.target.pos);
      // Continuous acceleration on approach. The close-range swing travels a fixed
      // distance so a long dive doesn't shorten the player's melee opportunity.
      const u=clamp01(this.time/approachTime);
      const f=.72*u+.28*u*u;
      const swing=clamp01((this.time-approachTime)/(duration.dive-approachTime));
      const end=this.lock.clone().addScaledVector(this.diveDir,-1.78+.57*swing);
      move.copy(this.from).lerp(end,f).sub(b.pos).setY(0);
      altitude=this.from.y+(end.y+.55*(1-swing)-this.from.y)*f;
      if(b.phase===3){
        const drift=Math.sin(u*3*Math.PI)*Math.sin(u*Math.PI)*(1-ease(clamp01((u-.58)/.37)));
        const line=flat(this.lock,this.from).normalize();
        move.addScaledVector(vec(line.z,0,-line.x),this.side*2.35*drift);
      }
      if(t===1)nextMode='recover';
    }else if(mode==='spring'){
      const prev=Math.max(0,(this.time-dt)/duration.spring);
      move.copy(this.dir).multiplyScalar(3.4*(ease(t)-ease(prev)));
      if(t===1){
        nextMode=this.repulsed?'rise':'ground';
        this.repulsed=false;
      }
    }else if(mode==='recover'&&t===1)nextMode=this.follow?'rise':'ground';
    if(this.evade>0&&!this.exposed){
      const a=1-this.evade/this.span;
      this.evade=Math.max(0,this.evade-dt);
      const travel=x=>.6*ease(x)+.4*x*(2-x);
      const shift=(travel(1-this.evade/this.span)-travel(a))*(this.roll?5.8:3.8);
      if(this.roll)move.set(0,0,0);
      move.addScaledVector(this.evadeDir,shift);
    }
    const flying=altitude!==null&&!['landing','rebound','dive','draw'].includes(mode);
    this.stall=b.phase===3&&(flying||mode==='dive')?
      Math.sin(this.clock*13)*Math.pow(.5+.5*Math.sin(this.clock*6.7),2):0;
    if(flying&&b.phase===3){
      altitude-=Math.abs(this.stall)*1.25;
      move.addScaledVector(vec(Math.cos(b.yaw),0,-Math.sin(b.yaw)),this.stall*dt*10);
      if(Math.abs(this.stall)>.65&&this.clock>=(this.crackle||0)){
        this.crackle=this.clock+.58;
        this.sound('fault',.54);
        W.fx?.sparks(b.chestPos(),9,vec(0,-1,0),0xff8adb);
      }
    }
    const ch=b.ch;
    ch.vy=mode==='fall'?Math.max(-30,ch.vy-dt*42):altitude!==null||ch.grounded?-1:Math.max(-24,ch.vy-dt*26);
    const limit=(v,h)=>MathUtils.clamp(v,1-h,h-1);
    const n=W.phys.moveCharacter(ch,limit(b.pos.x+move.x,W.room.hw)-b.pos.x,
      altitude===null?ch.vy*dt:altitude-b.pos.y,limit(b.pos.z+move.z,W.room.hd)-b.pos.z,GROUPS.char);
    b.vel.set(n.x-b.pos.x,0,n.z-b.pos.z).multiplyScalar(1/Math.max(.001,dt));
    b.pos.set(n.x,n.y-b.height*.5,n.z);
    if(mode==='fall'&&ch.grounded)nextMode='spring';
    b.animate(dt);
    this.tickRockets(dt);
    if(fire)this.shoot(fire==='rocket'||mode==='fork',fire.isVector3?fire:null);
    if(mode==='cut'&&this.time>=contact.cut&&!this.struck){
      this.struck=true;
      const delta=flat(p.pos,b.pos);
      this.sound('slice',.84,1.18);
      if(!this.evaded&&!p.rolling&&delta.length()<2.45&&Math.abs(p.pos.y-b.pos.y)<2.05&&
         delta.normalize().dot(this.line)>.5&&W.phys.los(b.chestPos(),p.chestPos(),GROUPS.rayWorld)){
        p.damage(22*b.dmgMul,{melee:true,rollOnly:true,dir:this.line.clone(),push:11});
        audio.play('kat_h2',{pos:p.pos,vol:.76});
      }
    }
    if(mode==='palm'&&this.time>=contact.palm&&!this.struck){
      this.struck=true;
      const delta=flat(p.pos,b.pos);
      audio.play('e_laser2',{pos:b.pos,rate:.72,vol:.55});
      W.fx?.sparks(b.cityWing.muzzle(),12,this.palmDir,0xffbc47);
      if(!this.evaded&&!p.rolling&&delta.length()<2.3&&Math.abs(p.pos.y-b.pos.y)<2.05&&
         delta.normalize().dot(this.palmDir)>.42&&W.phys.los(b.chestPos(),p.chestPos(),GROUPS.rayWorld))
        p.damage(16*b.dmgMul,{melee:true,rollOnly:true,dir:this.palmDir.clone(),push:9});
    }
    if(this.counterable&&this.time-dt<approachTime){
      W.fx?.sparks(b.cityWing.grip.getWorldPosition(vec()),9,b.forward(),0xffd368);
      audio.play('kat_sw1',{pos:b.pos,vol:.24,rate:1.32});
    }
    if(mode==='dive'&&this.time>=strikeTime&&!this.struck){
      const target=this.target;
      this.struck=true;
      if(!this.evaded&&!target.dead&&b.pos.distanceTo(target.pos)<3.15&&W.phys.los(b.chestPos(),target.chestPos(),GROUPS.rayWorld)){
        const dir=flat(target.pos,b.pos).normalize();
        if(valid(target))target.down({dir});
        else if(target===p&&!p.rolling)p.damage(28*b.dmgMul,{melee:true,rollOnly:true,dir,push:12});
        audio.play('kat_h1',{pos:b.pos,vol:.85});
      }
    }
    if(mode==='dive'&&t===1)this.follow=this.target!==p;
    if(nextMode==='draw'&&['air','sweep','fork','flank','waltz','carpet'].includes(mode))nextMode=this.chain();
    if(nextMode&&b.phase===3&&!this.landed&&this.moves<=3&&
       (mode==='cut'||mode==='palm'||mode==='escape')){
      this.landed=true;
      nextMode=mode==='escape'?'ground':mode==='cut'?'escape':'ground';
    }
    if(nextMode)this.enter(nextMode);
  }
}
