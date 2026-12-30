// Колосс. Все таймеры живут в игровом времени, контакты принадлежат одному приёму.
import * as T from 'three';
import {W} from './state.js';
import {audio} from './audio.js';
import {mat} from './ps1.js';
import {spawnPickup} from './roguelite.js';

const V=T.Vector3, PI=Math.PI, clamp=T.MathUtils.clamp;
const dir=y=>new V(Math.sin(y),0,Math.cos(y));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const mix=T.MathUtils.lerp;
const ease=t=>T.MathUtils.smoothstep(t,0,1);
const flat=p=>p.clone().setY(0);
const at=(p,y)=>p.clone().setY(y);
const box=new T.BoxGeometry(), ring=new T.RingGeometry(.80,1,32).rotateX(-PI/2);
let concrete;
function solid(){return concrete ||= mat('concrete',0xaaa99e);}
const signal=new T.MeshBasicMaterial({color:0xff3421,transparent:true,opacity:.96,depthWrite:false});
const border=new T.MeshBasicMaterial({color:0x311c25,depthWrite:false});
const heat=new T.MeshBasicMaterial({color:0xff5429});
const steam=new T.MeshBasicMaterial({color:0xffd5a1});
const minimum=60;
// Время от фиксации предупреждения до начала удара (секунды).
const lockTime={stamp:.48,cut:.5,purge:.46,ram:.57};
const plan={ // замах, рабочая фаза, отдых, повтор, урон
  seam:[1,1.4,.8,6,12], piles:[.85,1.25,1.2,8,16], cut:[.9,.35,1,5,18],
  stamp:[1.1,.22,1.6,5,24], purge:[1.3,.6,1,9,20], ram:[1.2,.85,1.8,10,22],
  reject:[1.5,.25,1.4,12,18]
};
export const PRINT_MOVES=Object.keys(plan);
function mesh(parent,geo,material,pos,x,y,z,yaw=0){
  const obj=new T.Mesh(geo,material);obj.position.copy(pos);
  obj.scale.set(x,y,z);obj.rotation.y=yaw;parent.add(obj);return obj;
}
function line(parent,a,b,r,m){
  const obj=mesh(parent,box,m,a.clone().lerp(b,.5),r,r,a.distanceTo(b));
  obj.lookAt(b);return obj;
}
function offset(o,y,d){return o.clone().addScaledVector(dir(y),d);}
function angle(p,q){return Math.atan2(q.x-p.x,q.z-p.z);}
function sound(name,p,vol=.73,pitch=.75){audio.syn(name,{pos:p,vol,pitch});}

export class Printer {
  constructor(b,src){
    this.b=b;this.age=0;this.pending=0;this.load=0;this.cool=0;this.delay=1.45;
    this.track=new V();this.sample=null;this.cooldowns={};this.prints=[];this.step=0;this.chain=0;this.cycle=0;this.crates=0;
    this.root=src.clone(true);b.group.add(this.root);
    this.arm=this.root.getObjectByName('gantry');
    this.head=this.root.getObjectByName('extruder');
    
    const hull=this.root.getObjectByName('chassis');
    hull.geometry=hull.geometry.clone();
    this.legs=hull.geometry.attributes.position;
    this.bind=this.legs.array.slice();
    const material=this.material=hull.material.clone();
    const base=hull.material.onBeforeCompile;
    material.onBeforeCompile=function(shader,renderer){
      base.call(this,shader,renderer);
      shader.uniforms.pressure={value:0};this.userData.flow=shader.uniforms.pressure;
      shader.fragmentShader='uniform float pressure;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1.,.035,.008)*smoothstep(.06,.22,diffuseColor.r-max(diffuseColor.g,diffuseColor.b))*pressure;');
    };
    material.customProgramCacheKey=()=> 'K07';
    this.root.traverse(m=>{if(m.isMesh)m.material=material;});
    this.fx=new T.Group();W.room.group.add(this.fx);
    this.guides=new T.Group();this.fx.add(this.guides);
    this.tip=new V();this.pose(0);
    b.remove=()=>{this.clear();material.dispose();hull.geometry.dispose();b.group.removeFromParent();b.removed=true;};
  }
  // Многослойный корпус передаёт нагрузку внутрь постепенно. Четыре секунды
  // запаса сглаживают очереди, излишек ускоряет сброс давления.
  absorb(dmg,o){
    const b=this.b,rate=b.maxHp/minimum;
    const offered=dmg+this.pending;
    const lost=b.maxHp-b.hp;
    const allowed=this.age>=minimum?b.hp:Math.max(0,this.age*rate-lost);
    const hit=Math.min(allowed,offered);
    this.pending=Math.min(4*rate,offered-hit);
    if(dmg>0){
      this.lastHit=o;
      if(this.cool<=0)this.load=Math.min(3,this.load+Math.max(0,offered-hit-this.pending)/rate*.12);
    }
    b.hp-=hit;
    if(b.phase===1&&b.hp<=b.maxHp*.5){
      b.phase=2;sound('foghorn',b.pos,1,.64);W.shake=Math.max(W.shake,.28);
    }
  }
  hitbox(){
    const b=this.b,base=b.pos,world=(x,y,z)=>new V(x,y,z).applyQuaternion(this.root.quaternion).add(base);
    const caps=[[world(0,2.6,-1.05),world(0,2.6,1.05),1.35]];
    for(const s of [-1,1])caps.push([world(s*1.85,.38,0),world(s*1.85,2.36,0),.68]);
    const top=this.head.getWorldPosition(new V()),pivot=this.arm.getWorldPosition(new V());
    caps.push([this.tip,top,.55]);
    for(let i=0;i<3;i++)caps.push([pivot.clone().lerp(top,i/3),pivot.clone().lerp(top,(i+1)/3),.48]);
    return {head:null,caps};
  }
  weak(p){return this.cool>0&&p&&p.distanceTo(this.tip)<1.65;}
  pose(dt){
    const b=this.b,a=this.attack;
    const t=a?.t||0,w=a?.wind||1,u=clamp(t/w,0,1),k=clamp((t-w)/(a?.dur||1),0,1);
    const power=this.cool>0?0:Math.max(.18,u*.9);
    if(this.material.userData.flow)this.material.userData.flow.value=b.phase===2&&!W.noFlash?power*(1+.48*Math.sin(this.age*7)):power*.65;
    this.material.emissive.setHex(b.flash>0&&!W.noFlash?0x682321:0);
    this.root.rotation.y=b.yaw+PI;
    this.step+=dt*b.vel.length()*2.6;
    const gait=Math.min(1,b.vel.length()/1.6);
    if(gait||this.moving){
      const p=this.legs.array;
      for(let i=0;i<p.length;i+=3){
        const x=this.bind[i],y=this.bind[i+1];if(y>2.1||Math.abs(x)<1.45)continue;
        const f=clamp((2.1-y)/1.3,0,1)*gait,phase=this.step+(x>0?PI:0);
        p[i+1]=y+Math.max(0,Math.sin(phase))*.24*f;
        p[i+2]=this.bind[i+2]+Math.cos(phase)*.42*f;
      }
      this.legs.needsUpdate=true;this.moving=!!gait;
    }
    const pivot=this.arm.position;
    let reach=6.25,tilt=.22+Math.sin(this.age*2)*.022,yaw=0;
    if(this.cool>0){tilt=-.32;reach=4.6;}
    if(a){
      const arc=a.id==='cut'||a.id==='seam';
      const target=arc?offset(a.origin,a.yaw+a.sign*(2*k-1)*a.arc,5):a.focus||a.impactPoint||a.target;
      const local=target.clone().sub(b.pos).applyQuaternion(this.root.quaternion.clone().invert()).sub(pivot);
      const aim=Math.atan2(-local.x,-local.z);
      const length=clamp(Math.hypot(local.x,local.z),2.15,6.65);
      const weight=ease(u*1.5);
      yaw=aim*weight;reach=mix(6.25,length,weight);
      if(arc||a.id==='stamp'||a.id==='piles'){
        // Решаем треугольник от оси стрелы к точке контакта с учётом
        // высоты подвеса и вертикального выноса сопла.
        const dy=(a.id==='cut'?1.4:.18)+2.58-pivot.y;
        const armY=this.head.position.y;
        const travel=clamp(Math.sqrt(Math.max(0,(length-.18)**2+dy*dy-armY**2)),2.1,6.25);
        const strikeTilt=Math.atan2(dy,length-.18)-Math.atan2(armY,travel);
        let pulse=weight;
        if(a.id==='stamp')pulse=ease((t-w+.12)/.21);
        if(a.id==='piles'){
          const delta=t-w;
          pulse=delta<-.16?0:1-ease(Math.abs(delta-.55*Math.round(delta/.55))/.16);
        }
        tilt=mix(.22+.18*weight,strikeTilt,pulse);
        reach=mix(reach,travel,pulse);
      }else if(a.id==='ram'){tilt-=.25*weight;reach-=.65*weight;}
      else if(a.id==='purge'){tilt=mix(.22,-.38,weight);reach=mix(6.25,3.5,weight);}
      else tilt-=.32*weight;
    }
    // Вытягиваем сопло к поверхности при ударе, даже когда каретка у основания.
    if(!a){
      const blend=dt?1-Math.exp(-8*dt):1;
      tilt=mix(this.arm.rotation.x,tilt,blend);
      yaw=mix(this.arm.rotation.y,0,blend);
      reach=mix(-this.head.position.z,reach,blend);
    }
    this.arm.rotation.set(tilt,yaw,0,'YXZ');
    this.head.position.z=-reach;this.head.rotation.x=-tilt;
    const lift=pivot.y+this.head.position.y*Math.cos(tilt)+reach*Math.sin(tilt);
    this.head.scale.y=clamp((lift-.1)/2.58,.65,1);
    if(this.cool>0)this.head.scale.y=1;
    b.group.position.copy(b.pos);
    this.tip.copy(this.head.localToWorld(new V(0,-2.58,-.18)));
  }

  erase(s){
    if(!s||!this.prints.includes(s))return;
    for(const p of s.parts){
      p.mesh.removeFromParent();
      if(p.col)W.phys.removeBody(p.col.body,p.col.collider);
      for(const [i,h,v] of p.cells){W.nav.hard[i]=h;W.nav.soft[i]=v;}
    }
    W.nav.flows?.clear();
    this.prints.splice(this.prints.indexOf(s),1);
  }
  clear(){
    for(const s of [...this.prints])this.erase(s);
    this.fx.removeFromParent();this.attack=null;this.pending=0;
  }
  site(pos,pile,preview=false){
    const nav=W.nav,r=pile?.58:.36,h=pile?1.95:.65;
    if(dist(this.b.pos,pos)<2.6||(!preview&&dist(W.player.pos,pos)<r+.46))return;
    // Чистая площадка вокруг сваи, включая отступ от выходов и от соседней печати.
    if(Math.abs(pos.x)>nav.hw-1.5||Math.abs(pos.z)>nav.hd-1.5)return;
    if((Math.abs(pos.x)>nav.hw-3&&Math.abs(pos.z)<2.4)||(Math.abs(pos.z)>nav.hd-3&&Math.abs(pos.x)<2.4))return;
    const cells=[];
    for(let x=-2;x<=2;x++)for(let z=-2;z<=2;z++){
      const [i,j]=nav.cell(pos.x+x*.5,pos.z+z*.5);
      if(!nav.ok(i,j,false)&&(pile||Math.max(Math.abs(x),Math.abs(z))<=1))return;
      const c=i+j*nav.gx;
      if(Math.abs(x)<=1&&Math.abs(z)<=1)cells.push([c,nav.hard[c],nav.soft[c]]);
    }
    if(W.phys.ray(at(pos,h+.22),new V(0,-1,0),h+.1))return;
    return cells;
  }
  put(a,pos,pile){
    const cells=this.site(pos,pile);
    if(!cells)return;
    const nav=W.nav,r=pile?.58:.36,h=pile?1.95:.65;
    if(!a.build){
      if(this.prints.length===3)this.erase(this.prints[0]);
      a.build={parts:[],center:pos.clone(),hot:2,hit:false,life:24};
      this.prints.push(a.build);
    }
    const s=a.build;s.hot=2;
    const yaw=pile?0:angle(a.origin,pos),width=pile?r:1.05;
    const m=mesh(this.fx,box,heat,at(pos,h/2),width*2,h,r*2,yaw);
    s.parts.push({mesh:m,pos:flat(pos),r,h,cells,born:this.age,yaw,width});
    for(const [i] of cells)nav.hard[i]=nav.soft[i]=1;
    nav.flows?.clear();
  }
  tickPrints(dt){
    const player=W.player;
    for(const s of [...this.prints]){
      s.life-=dt;if(s.life<=0&&s!==this.attack?.victim){this.erase(s);continue;}
      s.hot-=dt;
      for(let i=s.parts.length-1;i>=0;i--){
        const p=s.parts[i];
        if(p.col)continue;
        if(s.hot>0){
          if(!s.hit&&dist(player.pos,p.pos)<p.r+.33&&player.pos.y<p.h){
            s.hit=true;this.strike(p.pos,12);
          }
          p.mesh.scale.y=Math.max(.05,p.h*ease((this.age-p.born)*2));
          p.mesh.position.y=p.mesh.scale.y/2;
          continue;
        }
        if(dist(player.pos,p.pos)<p.width+.46||dist(this.b.pos,p.pos)<2){
          // Если в момент схватывания место занято, смесь осыпается.
          W.fx.dust(p.pos,5);p.mesh.removeFromParent();s.parts.splice(i,1);
          for(const [c,h,v] of p.cells){W.nav.hard[c]=h;W.nav.soft[c]=v;}
          W.nav.flows?.clear();continue;
        }
        p.mesh.material=solid();p.mesh.scale.y=p.h;p.mesh.position.y=p.h/2;
        p.col=W.phys.staticBox(p.pos.x,p.h/2,p.pos.z,p.width,p.h/2,p.r,p.yaw);
      }
      if(!s.parts.length)this.erase(s);
    }
  }
  supply(){
    if(this.crates>=8)return;
    const b=this.b;
    for(const angle of [1.4,-1.4,0,PI]){
      const pos=offset(b.pos,b.yaw+angle,3.1);
      if(!W.nav.ok(...W.nav.cell(pos.x,pos.z)))continue;
      spawnPickup('ammo',pos.setY(.75),{value:60});this.crates++;return;
    }
  }
  strike(from,dmg){
    const p=W.player;
    if(p.rolling||p.dead)return;
    p.damage(dmg*this.b.dmgMul,{kind:'blast',dir:flat(p.pos).sub(flat(from)).normalize(),push:7});
  }
  observe(dt){
    const p=W.player.pos;
    if(!this.sample)this.sample=flat(p);
    const dx=p.x-this.sample.x,dz=p.z-this.sample.z;
    this.sample.copy(p);
    if(dt<=0||dx*dx+dz*dz>400*dt*dt){this.track.setScalar(0);return;}
    const alpha=1-Math.exp(-dt*14);
    this.track.x=mix(this.track.x,dx/dt,alpha);
    this.track.z=mix(this.track.z,dz/dt,alpha);
  }
  // Экстраполяция по касательной и радиусу. Упреждение ограничено,
  // чтобы рывок или ускоритель позволяли обмануть наводку.
  predict(origin,seconds){
    const p=W.player.pos,yaw=angle(origin,p),r=dist(origin,p);
    const f=dir(yaw),side=this.track.x*f.z-this.track.z*f.x;
    const delta=clamp(side*seconds,-6,6)/Math.max(2.5,r);
    const goal=offset(origin,yaw+clamp(delta,-1.35,1.35),Math.max(1.8,r+clamp(this.track.dot(f)*seconds,-3,3)));
    goal.x=clamp(goal.x,1-W.room.hw,W.room.hw-1);
    goal.z=clamp(goal.z,1-W.room.hd,W.room.hd-1);
    return goal;
  }
  aim(a){
    const lock=lockTime[a.id];
    if(!lock||a.locked)return;
    const d=dist(a.origin,W.player.pos);
    let ahead=lock;
    if(a.id==='ram')ahead+=Math.min(7,d)/11;
    if(a.id==='cut')ahead+=a.dur*.4;
    if(a.id==='stamp')ahead+=.08;
    const q=this.predict(a.origin,ahead*(this.b.phase===2 ? .94 : .80));
    if(a.id==='stamp'&&dist(a.origin,q)>6)q.sub(a.origin).setLength(6).add(a.origin);
    a.target.copy(q);a.yaw=angle(a.origin,q);
    if(a.id==='stamp')a.sight.position.copy(q);
    else a.sight.rotation.y=a.yaw;
    if(a.t>=a.wind-lock){
      a.locked=true;
      a.sight.traverse(m=>{if(m.material===signal)m.material=steam;});
      sound('clank',a.target,.46,1.6);
    }
  }
  begin(id){
    const b=this.b,player=W.player;
    const [wind,dur,rest,cd,dmg]=plan[id];
    const origin=flat(b.pos),target=flat(player.pos);
    if(id==='seam')target.copy(this.predict(origin,.85));
    let yaw=angle(origin,target);
    const lateral=this.track.x*Math.cos(yaw)-this.track.z*Math.sin(yaw);
    // Не размечать шов в пустоте за краем арены. Поворот фиксируем до замаха.
    if(id==='seam'){
      let best=-1,chosen=yaw;
      for(const shift of [0,.55,-.55,1.1,-1.1,1.65,-1.65,PI]){
        let count=0;
        for(let j=-2;j<=2;j++)if(this.site(offset(origin,yaw+shift+j*PI/7.2,5),false,true))count++;
        if(count>best){best=count;chosen=yaw+shift;}
        if(count>=4)break;
      }
      yaw=chosen;target.copy(offset(origin,yaw,5));
    }
    const a=this.attack={id,wind,dur,rest,dmg,t:0,origin,target,yaw,count:0};
    a.sign=lateral>0?-1:1;
    if(id==='cut')a.dur=b.phase===2 ? .42 : .44;
    this.cooldowns[id]=this.age+cd;
    this.last=b.lastMove=id;
    const sight=a.sight=new T.Group();
    this.guides.add(sight);
    sight.position.copy(origin);sight.rotation.y=yaw;
    const mark=(p,r)=>{
      mesh(sight,ring,border,at(p,.052),r*1.09,1,r*1.09);
      mesh(sight,ring,signal,at(p,.063),r,1,r);
    };
    if(id==='stamp')mark(new V(),2);
    if(id==='cut'||id==='seam'){
      a.arc=(id==='cut'?(b.phase===2?146:116):50)*PI/180;
      const steps=id==='cut'?16:8;
      for(let j=-steps;j<=steps;j++)mark(dir(j*a.arc/steps).multiplyScalar(5),.22);
      // Начальная кромка замаха и направление движения головки.
      const start=-a.sign*a.arc;
      if(id==='cut'){
        for(const side of [-1,1]){
          const v=dir(side*a.arc);
          line(sight,at(v.clone(),.065),at(v.multiplyScalar(5.8),.065),.085,signal);
        }
      }
      for(const r of [4.5,5.5]){
        line(sight,at(dir(start).multiplyScalar(r),.09),
          at(dir(start+a.sign*.2).multiplyScalar(5),.09),.12,signal);
      }
    }
    if(id==='ram'||id==='purge'){
      const length=id==='ram'?9:20;
      for(const side of [-1,1]){
        const edge=new V(side*(id==='ram'?1.9:.8),0,length/2);
        mesh(sight,box,border,at(edge,.035),.21,.012,length);
        mesh(sight,box,signal,at(edge,.05),.095,.012,length);
      }
    }
    if(id==='reject'){
      a.victim=this.prints[0];a.origin=a.victim.parts[Math.floor(a.victim.parts.length/2)].pos.clone();a.yaw=angle(a.origin,target);
      for(const p of a.victim.parts)p.mesh.material=heat;
      for(let j=-3;j<=3;j++)line(this.guides,at(a.origin,.08),at(offset(a.origin,a.yaw+j*.21,8),.08),.06,signal);
    }
    this.aim(a);
    sound(id==='ram'?'foghorn':'clank',b.pos,.85,id==='cut'?1.2:.65);
  }
  choose(){
    const d=dist(this.b.pos,W.player.pos),phase=this.b.phase;
    // Если Санко выстроила таран через бетон, дать ей воспользоваться манёвром.
    const lineOfAttack=flat(W.player.pos).sub(flat(this.b.pos)).normalize();
    const lined=this.prints.some(s=>s.parts.some(p=>{
      const v=p.pos.clone().sub(flat(this.b.pos)),f=v.dot(lineOfAttack);
      return p.col&&f>2&&f<Math.min(10,d)&&Math.abs(v.x*lineOfAttack.z-v.z*lineOfAttack.x)<1.8;
    }));
    const pool=PRINT_MOVES.filter(id=>{
      if(this.last===id||this.cooldowns[id]>this.age)return false;
      if(id==='reject')return phase===2&&this.prints[0]?.hot<=0&&this.prints[0]?.life>2;
      if(id==='seam')return d<=6.4&&d>3.2;
      if(id==='cut')return d<=5.8;
      if(id==='stamp')return d<6;
      if(id==='ram')return d>5;
      return true;
    });
    if(!pool.length){this.delay=.25;return;}
    const circle=Math.abs(this.track.x*lineOfAttack.z-this.track.z*lineOfAttack.x)>3;
    if(lined&&pool.includes('ram'))this.begin('ram');
    else if(circle&&pool.includes('cut'))this.begin('cut');
    else this.begin(pool[Math.floor(Math.random()*pool.length)]);
  }
  impact(a,q,r){
    W.fx.dust(q,15);sound('concrete',q,.95,.7);
    W.shake=Math.max(W.shake,.22);
    if(dist(q,W.player.pos)<=r&&W.player.pos.y<1.8)this.strike(a.origin,a.dmg);
  }
  perform(dt){
    const a=this.attack,b=this.b,p=W.player;
    const t=a.t-a.wind,k=clamp(t/a.dur,0,1),u=flat(p.pos).sub(a.origin);
    const forward=dir(a.yaw),along=u.dot(forward),cross=Math.abs(u.x*forward.z-u.z*forward.x);
    const d=u.length(),theta=Math.atan2(u.x*forward.z-u.z*forward.x,along);
    if(a.id==='piles'){
      if(a.count<3&&t>=a.count*.55-.45&&!a.focus){
        // Первая свая гонит с места, следующие перекрывают путь.
        a.focus=this.predict(a.origin,[.13,.42,.33][a.count]);
        if(a.count===0&&!this.site(a.focus,true,true)){
          // На тесном участке ставим сваю со стороны выхода из укрытия.
          search:for(const gap of [1.1,2.1,3.1])for(const delta of [0,.9,-.9,1.57,-1.57]){
            const q=offset(a.focus,angle(a.focus,b.pos)+delta,gap);
            if(this.site(q,true,true)){a.focus=q;break search;}
          }
        }
        a.circle=mesh(this.guides,ring,signal,at(a.focus,.05),1.2,1,1.2);
        sound('clank',a.focus,.55,1.35);
      }
      if(a.focus&&t>=a.count*.55){
        this.impact(a,a.focus,1.2);
        this.put(a,a.focus,true);
        a.circle.removeFromParent();a.impactPoint=a.focus;a.focus=null;a.count++;
      }
    }
    if(t<0)return;
    if(!a.fired){a.fired=true;sound('metal',b.pos,.9,.65);}
    if(a.id==='seam'){
      const q=offset(a.origin,a.yaw+a.sign*(2*k-1)*a.arc,5);
      while(a.count<5&&k>=a.count/4){this.put(a,offset(a.origin,a.yaw+a.sign*(a.count/2-1)*a.arc,5),false);a.count++;sound('concrete',q,.45);}
      if(!a.hit&&!a.build?.hit&&dist(q,p.pos)<.76&&p.pos.y<.68){a.hit=true;if(a.build)a.build.hit=true;this.strike(a.origin,a.dmg);}
      W.fx.emit(q.x,.25,q.z,2,{col:0xff8135,speed:1.7,life:.3,size:.08,grav:4});
    }
    if(a.id==='stamp'&&!a.hit){
      if(k>=.36){this.impact(a,a.target,2);a.hit=true;}
    }
    if(a.id==='cut'){
      const sweep=(2*k-1)*a.arc;
      const q=at(offset(a.origin,a.yaw+a.sign*sweep,5),1.4);
      if(a.prev)line(this.guides,a.prev,q,.085,steam);
      a.prev=q;
      for(const s of [...this.prints])if(s.parts.some(h=>h.h>1&&dist(h.pos,q)<1.1))this.erase(s);
      if(!a.hit&&d<5.8&&d>1&&a.sign*theta>=sweep-.29-2*a.arc*dt/a.dur&&a.sign*theta<=sweep+.29&&p.pos.y<1.55){
        a.hit=true;if(W.phys.los(at(a.origin,1.35),p.chestPos()))this.strike(a.origin,a.dmg);
      }
    }
    if(a.id==='purge'){
      const start=at(a.origin,1.28);
      const len=W.phys.ray(start,forward,20)?.toi??20;
      if(!a.jet){
        a.jet=line(this.guides,this.tip,start.clone().addScaledVector(forward,len),.29,heat);
        sound('boom',start,.8);
      }
      W.fx.emit(this.tip.x,this.tip.y,this.tip.z,4,{col:0xffbc6c,dir:forward,spread:.06,speed:25,life:Math.min(.6,len/25),size:.12,grav:0});
      if(!a.hit&&cross<.8&&along>0&&along<len&&p.pos.y<1.55){a.hit=true;this.strike(a.origin,a.dmg);}
    }
    if(a.id==='ram'&&!a.crashed){
      b.vel.copy(forward).multiplyScalar(9/a.dur);
      if(!a.hit&&dist(b.pos,p.pos)<2&&p.pos.y<2.8){a.hit=true;this.strike(b.pos,a.dmg);}
      const obstacle=this.prints.find(s=>s.parts.some(h=>dist(h.pos,b.pos)<2.5));
      if(obstacle||b.stuck>.14){
        if(obstacle){
          this.erase(obstacle);
          this.supply();
          b.damage(b.maxHp*.08,{kind:'collision',point:b.chestPos()});
          if(b.dead)return;
        }
        b.vel.setScalar(0);a.crashed=true;a.rest=2.6;
        sound('boom',b.pos,1);W.shake=.45;
      }
    }
    if(a.id==='reject'&&!a.hit){
      this.erase(a.victim);a.hit=true;
      W.fx.explosion(at(a.origin,1),1.5);sound('boom',a.origin,1);
      if(d<8&&Math.abs(theta)<.68&&W.phys.los(at(a.origin,1.2),p.chestPos()))this.strike(a.origin,a.dmg);
    }
  }

  update(dt){
    const b=this.b,p=W.player;
    this.observe(dt);this.age+=dt;b.flash-=dt;this.delay-=dt;
    if(this.pending>0){
      this.absorb(0);
      if(b.hp<=0){b.die(this.lastHit);return;}
    }
    this.tickPrints(dt);
    b.vel.setScalar(0);
    if(this.cool>0){
      this.cool-=dt;
      if(Math.floor(this.cool*14)!==Math.floor((this.cool+dt)*14))
        W.fx.emit(this.tip.x,this.tip.y,this.tip.z,4,{col:0xd6e4db,speed:2,life:.6,size:.14,grav:-4});
    }else if(this.attack){
      const a=this.attack;
      a.t+=dt;
      this.aim(a);
      if(a.id!=='reject'&&a.t<a.wind)b.face(a.target,dt,10);
      if(a.t>=a.wind&&a.id!=='reject')b.yaw=a.yaw;
      this.perform(dt);
      if(b.dead)return;
      if(a.t>=a.wind+a.dur){
        this.guides.clear();this.attack=null;
        if(['seam','piles','stamp'].includes(a.id))this.load++;
        if(this.load>=3){
          this.load=0;this.cool=2.5;this.delay=2.5;this.chain=0;
          sound('foghorn',b.pos,.55,.5);
          this.cycle++;this.supply();
        }else if(b.phase===2&&!this.chain&&!a.crashed){
          this.delay=.26;this.chain=1;
        }else{this.delay=a.rest;this.chain=0;}
      }
    }else{
      b.face(p.pos,dt,4);
      const gap=dist(b.pos,p.pos);
      if(gap>7){
        const heading=b.stuck>.25?W.nav.flowDir(b.pos,p.pos):null;
        b.vel.copy(heading||b.forward()).multiplyScalar(b.phase===2?2.45:1.8);
      }
      else if(gap<4.5||Math.abs(b.pos.z)>W.room.hd-5||Math.abs(b.pos.x)>W.room.hw-5)b.vel.copy(b.forward()).multiplyScalar(-2.8);
      if(this.delay<=0)this.choose();
    }
    if(this.attack?.id==='ram'&&this.attack.t>=this.attack.wind&&this.attack.t<this.attack.wind+this.attack.dur){
      const end=offset(b.pos,this.attack.yaw,2.1);
      if(Math.abs(end.x)>W.room.hw||Math.abs(end.z)>W.room.hd){
        b.vel.setScalar(0);this.attack.crashed=true;this.attack.rest=2.6;
      }
    }
    b.integrate(dt);this.pose(dt);
  }
}
