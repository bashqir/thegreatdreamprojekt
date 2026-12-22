// Боевые модификации Рассвета. Общие меши исходников и их клипы не меняем.
import * as THREE from 'three';
import { W } from './state.js';
import { depthOf } from './nav.js';
import { ASSETS } from './assets.js';
import { mat, patchMaterial } from './ps1.js';
import { audio } from './audio.js';
import { GROUPS } from './physics.js';
import { findCover } from './ai.js';
import { aimBone } from './character.js';
import { clamp, chance } from './util.js';

const V = THREE.Vector3, up = new V(0,1,0);
const names = { Splice: 'Строитель', Hush: 'Снайпер', Siren: 'Подрывник', Relay: 'Хакер', Warden: 'Полиция' };
export function addCombatTypes(defs) {
  function add(id, data) {
    const base = defs[id];
    defs[id+'BM'] = { ...base, model:'Echo', variant:id, nm:base.nm+' · Боевая модификация · '+names[id], ...data };
  }
  add('Splice',{ role:'blade', native:null, low:false, hp:42, spd:3.6, melee:11 });
  add('Hush',{ arsenal:false, gun:'sniper', aim:1.9, dmg:30, range:60, pref:24, shotSnd:'rifleshot' });
  add('Siren',{ role:'bomber', armless:false, hp:30, spd:5.7 });
  add('Relay',{ role:'hacker', gun:null, melee:5, hp:24, spd:3.2 });
  add('Warden',{ role:'blade', gun:null, oneHand:false, charge:false, melee:12, spd:3.8, frontArmor:.74 });
  defs.GuardPatrol = { nm:'Гвардеец патруля', role:'guard', hp:330, spd:3.6, coins:32, voice:'mil', height:2.08 };
}

// Только генерация. Конкретный тип из редактора всегда имеет приоритет.
export function combatPlan(types) {
  if (W.run?.tutorial || !W.room) return types;
  const layer = Math.min(3, depthOf()[W.zoneId] ?? 1);
  if (layer === 1) return types;
  const bmChance = layer === 2 ? .12 : .31;
  const room=W.room, used=new Set(W.enemies.filter(e=>!e.dead).map(e=>e.type));
  const guard = ['bunker','skyscraper'].includes(W.zoneId) && !used.has('GuardPatrol') && chance(.32);
  return types.map((id,i)=>{
    if (guard && i===0) return 'GuardPatrol';
    if (!names[id] || used.has(id+'BM') || !chance(bmChance)) return id;
    if (id==='Hush' && room.indoor && !room.cell.big && room.w*room.d<700 && !W.nav.multi) return id;
    if (id==='Relay' && !W.allies?.some(a=>!a.dead)) return id;
    used.add(id+'BM');
    return id+'BM';
  });
}

const cache = new Map();
// Отделяем голову в локальных координатах кости, чтобы её можно было снять и бросить.
function piece(id,part) {
  const key=id+part;
  if (cache.has(key)) return cache.get(key);
  const mesh=ASSETS.enemies[id].scene.getObjectByProperty('isSkinnedMesh',true);
  const geo=mesh.geometry.clone(), {position:p,skinIndex:j,skinWeight:w}=geo.attributes;
  const joint=n=>mesh.skeleton.bones.findIndex(b=>b.name===n);
  const head=joint('head');
  const indices=[], a=geo.index.array;
  for(let i=0;i<a.length;i+=3){
    const tri=[a[i],a[i+1],a[i+2]];
    const isHead=tri.filter(n=>j.getX(n)===head && w.getX(n)>.4).length>=2;
    if(part==='head'?isHead:!isHead) indices.push(...tri);
  }
  geo.setIndex(indices);
  if(part==='head'){
    geo.applyMatrix4(mesh.skeleton.boneInverses[head].clone().multiply(mesh.bindMatrix));
    geo.deleteAttribute('skinWeight'); geo.deleteAttribute('skinIndex');
  }
  cache.set(key,geo);
  return geo;
}
const cube=new THREE.BoxGeometry(), disc=new THREE.CylinderGeometry(1,1,1,10);
function block(parent,color,x,y,z,w,h,d,shape=cube) {
  const obj=new THREE.Mesh(shape,mat(null,color));
  obj.position.set(x,y,z); obj.scale.set(w,h,d); parent.add(obj); return obj;
}
// Пиксельная маркировка полицейского щита, один общий материал на патруль.
let policePaint;
function shieldPaint(){
  if(policePaint)return policePaint;
  const canvas=document.createElement('canvas');canvas.width=48;canvas.height=60;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#5e3948';ctx.fillRect(0,0,48,60);
  ctx.strokeStyle='#c98094';ctx.strokeRect(2.5,2.5,43,55);
  ctx.fillStyle='#251e2a';ctx.fillRect(4,4,40,52);
  ctx.fillStyle='#dc7a91';ctx.fillRect(0,42,48,3);
  ctx.fillStyle='#d7deec';ctx.fillRect(0,46,48,2);
  ctx.textAlign='center';ctx.font='bold 10px monospace';ctx.fillText('POLICE',24,16);
  ctx.font='bold 15px sans-serif';ctx.fillText('警察',24,35);
  for(const x of [2,44])for(const y of [2,55])ctx.fillRect(x,y,2,2);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  map.magFilter=map.minFilter=THREE.NearestFilter;map.generateMipmaps=false;
  policePaint=patchMaterial(new THREE.MeshLambertMaterial({map}));
  return policePaint;
}
function gear(e){const g=new THREE.Group();e.group.add(g);return g;}
// Цвета формы по референсу V2: ткань, тень, рукава, сапоги.
// Координаты до скиннинга: разметка следует за телом и при движении.
const uniformColors = {
  Splice: [0xd33336, 0x92212a, 0xd33336, 0xc32c30],
  Hush:   [0x305149, 0x192f2c, 0x305149, 0x243f37],
  Siren:  [0xffdb26, 0xd18c19, 0xe7e8ef, 0xf6ac27],
  Relay:  [0x91cbea, 0x5287ac, 0x91cbea, 0x27628b],
  Warden: [0xfa95a8, 0xb55372, 0xfa95a8, 0xf287a0],
};
function uniform(m, id) {
  const [coat,shade,sleeve,boot]=uniformColors[id].map(c=>new THREE.Color(c));
  const ps1=m.onBeforeCompile;
  m.onBeforeCompile=function(shader,renderer){
    ps1.call(this,shader,renderer);
    Object.assign(shader.uniforms,{coat:{value:coat},shade:{value:shade},sleeve:{value:sleeve},boot:{value:boot}});
    shader.vertexShader='varying vec3 restV2;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nrestV2=position;');
    shader.fragmentShader='varying vec3 restV2; uniform vec3 coat, shade, sleeve, boot;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec3 ink=diffuseColor.rgb;
      float y=restV2.y, x=abs(restV2.x);
      float violet=ink.b-max(ink.r,ink.g);
      if(violet>0.005 && ink.b>0.014){
        bool arm=x>0.154 && y>0.87;
        bool leg=y<0.44;
        bool jacket=y>0.927 && x<0.154;
        vec3 base=leg ? boot : (arm ? sleeve : coat);
        vec3 dark=leg||arm ? base*0.49 : shade;
        if(!leg && !arm && !jacket) {
          // Графитовые юбка, перчатки и пояс.
          diffuseColor.rgb=vec3(.72,.79,.92)*ink.g;
        } else {
          float tone=ink.b;
          vec3 dye=mix(dark,base,smoothstep(.15,.49,tone));
          dye=mix(dye,vec3(1.),.19*smoothstep(.49,.74,tone));
          diffuseColor.rgb=mix(vec3(.015,.018,.024),dye,smoothstep(.022,.14,tone));
        }
      }`);
  };
  m.customProgramCacheKey=()=> 'ps1-v2-uniform';
}
const black=0x202633, orange=0xf59a34;
export function dress(e){
  const id=e.def.variant, body=e.rig.root.getObjectByProperty('isSkinnedMesh',true);
  const head=e.rig.bones.head;
  {
    body.geometry=piece('Echo','body');
    uniform(body.material,id);
    const original=ASSETS.enemies[id].scene.getObjectByProperty('isSkinnedMesh',true);
    e.mask=new THREE.Mesh(piece(id,'head'),original.material);
    head.add(e.mask);
  }
  if(id==='Splice'){
    block(e.rig.bones.chest,0xb32a30,0,0,-.17,.29,.35,.15);
  }
  if(id==='Siren'){
    block(e.mask,0xfab52a,0,.254,0,.145,.091,.149,disc);
    block(e.mask,0xe89817,0,.215,.022,.153,.022,.163,disc);
  }
  if(id==='Hush'){

    block(head,0x30443d,0,.077,.102,.108,.073,.035);
    block(head,black,0,.144,.111,.202,.057,.038);
    block(head,0x94bb9c,-.045,.144,.136,.07,.029,.012);
  }
  if(id==='Relay'){
    const g=e.laptop=gear(e);
    block(g,black,0,0,0,.44,.03,.29);
    const lid=block(g,black,0,.136,.153,.44,.265,.022);
    lid.rotation.x=.16;
    const screen=block(g,0x4abcaf,0,.136,.138,.403,.226,.007);
    screen.rotation.x=.16;
    block(g,0x49d5ba,0,.14,.17,.13,.035,.01).rotation.x=.16;
    g.visible=false;
    block(head,black,.122,.115,0,.033,.08,.063);
  }
  if(id==='Warden'){
    const g=e.shieldMesh=gear(e);
    block(g,0x263957,0,-.12,0,.74,.92,.07).material=shieldPaint();
    for(const x of [-.325,.325])block(g,black,x,.42,0,.09,.19,.07);
    block(g,black,0,.55,0,.74,.09,.07);
    block(g,0xe2889e,0,.29,.04,.72,.045,.014);
    e.club=gear(e);
    block(e.club,black,0,0,.23,.055,.055,.64);
    block(e.club,0x65ccff,0,0,.52,.064,.064,.08);
    block(head,0xf695a8,0,.248,0,.176,.092,.17,disc).rotation.z=.1;
    block(head,black,0,.209,0,.154,.034,.151,disc);
    block(head,0xd66a87,0,.195,.104,.129,.019,.106,disc);
  }
}

function building(e){
  const p=e.pos, f=e.forward(), c=p.clone().addScaledVector(f,1.65);
  const alongX=Math.abs(f.z)>Math.abs(f.x), axis=alongX?'x':'z';
  // В поле проёма никого не должно быть, в том числе в момент подъёма панели.
  const inside=q=>Math.abs(q.y-c.y)<1.9 && Math.abs(q.x-c.x)<(alongX?1.95:.75) && Math.abs(q.z-c.z)<(alongX?.75:1.95);
  if([W.heroRef||W.player,...W.enemies,...(W.allies||[])].some(a=>!a.dead&&inside(a.pos)))return;
  const nav=W.nav,layer=nav.layers[nav.layerOf(p)],cells=new Set();
  for(let u=-1.38;u<=1.39;u+=.23){
    const q=c.clone();q[axis]+=u;
    const [i,j]=nav.cell(q.x,q.z);
    if(!nav.okL(nav.layerOf(p),i,j))return;
    cells.add(i+j*nav.gx);
    const hit=W.phys.ray(q.addScaledVector(up,2),up.clone().negate(),2.3,GROUPS.rayWorld);
    if(!hit||Math.abs(hit.point.y-c.y)>.28)return;
  }
  const wall=new THREE.Group();wall.position.copy(c);wall.rotation.y=alongX?0:Math.PI/2;
  block(wall,0x525c66,0,.92,0,3,1.84,.22);
  block(wall,orange,0,1.85,0,3.04,.12,.26);
  W.room.group.add(wall);
  const phys=W.phys, floor=layer.hard, saved=[...cells].map(k=>[k,layer.soft[k]]);
  const col=phys.staticBox(c.x,c.y+.95,c.z,1.5,.95,.12,wall.rotation.y);
  for(const k of cells)floor[k]=layer.soft[k]=1;
  nav.flows?.clear();
  audio.syn('metal',{pos:c}); W.fx?.dust(c,8);
  W.hazards.push({t:0,update(dt){
    this.t+=dt;
    if(e.dead)this.t=Math.max(6,this.t);
    wall.scale.y=clamp(Math.min(this.t,6.35-this.t)/.35,.01,1);
    this.done=this.t>=6.35;
  },dispose(){
    wall.removeFromParent();
    phys.removeBody(col.body,col.collider);
    for(const [k,s] of saved){floor[k]=0;layer.soft[k]=s;}
    nav.flows?.clear();
  }});
}

function bowl(e,target) {
  const mesh=e.mask;
  W.room.group.attach(mesh);
  const center=mesh.position.clone(), dir=target.pos.clone().sub(center).setY(0).normalize();
  const axis=new V(dir.z,0,-dir.x);
  const ground=e.pos.y+.155;
  let vy=1;
  audio.syn('swoosh',{pos:center});
  W.hazards.push({t:0,update(dt){
    this.t+=dt;
    const old=center.clone();
    vy-=17*dt;
    center.addScaledVector(dir,dt*10); center.y+=vy*dt;
    const floor=W.phys.ray(center.clone().setY(Math.max(old.y,center.y)+.3),up.clone().negate(),2,GROUPS.rayStatic);
    if(floor && center.y<floor.point.y+.155){center.y=floor.point.y+.155;vy=Math.abs(vy)>.95?-vy*.22:0;}
    const step=center.clone().sub(old);
    if(this.t>3 || center.y<ground-4 || W.phys.ray(old,step.clone().normalize(),step.length(),GROUPS.rayWorld)){this.done=true;return;}
    mesh.rotateOnWorldAxis(axis,dt*18);
    mesh.position.copy(center).sub(new V(0,.12,0).applyQuaternion(mesh.quaternion));
    for(const a of [W.heroRef||W.player,...(W.allies||[])]){
      if(a.dead || center.y<a.pos.y-.1 || center.y>a.pos.y+1.75 || Math.hypot(center.x-a.pos.x,center.z-a.pos.z)>.55)continue;
      a.damage(12*e.dmgMul,{dir,source:e,push:6});this.done=true;break;
    }
  },dispose(){mesh.removeFromParent();W.fx?.sparks(center,6);}});
}

function highCover(e,target){
  const n=W.nav;
  if(!n.multi || n.onRamp(e.pos))return null;
  let best=null,score=-Infinity;
  for(let l=1;l<n.layers.length;l++){
    const layer=n.layers[l];
    if(layer.y<e.pos.y+.7)continue;
    const stride=Math.max(1,Math.floor(layer.hard.length/400));
    for(let i=0;i<layer.hard.length;i+=stride){
      if(layer.hard[i]||!layer.foot[i])continue;
      const c=n.center(i%n.gx,Math.floor(i/n.gx)).setY(layer.y);
      const d=c.distanceTo(target);
      if(d<9||d>48||c.distanceTo(e.pos)>32)continue;
      const s=layer.y-.38*Math.abs(d-22)-.18*c.distanceTo(e.pos);
      if(s+5<=score || !W.phys.los(c.clone().addScaledVector(up,1.35),target,GROUPS.rayWorld))continue;
      const hidden=!W.phys.los(c.clone().addScaledVector(up,.68),target,GROUPS.rayWorld);
      if(s+(hidden?5:0)>score){score=s+(hidden?5:0);best=c;}
    }
  }
  return best && n.path(e.pos,best)?.length ? best : null;
}

export function tactics(e,dt){
  if(!e.aware||e.stun>0||e.reactT>0)return false;
  const id=e.def.variant, p=W.player, dist=p.pos.distanceTo(e.pos);
  const hold=()=>e.move(dt,new V(),0,p.pos);
  if(id==='Splice'){
    if(e.seesPlayer && dist>4 && dist<15 && e.special<=0 && !W.nav.onRamp(e.pos)){
      e.buildT=.62;e.special=10;e.rig.play('Punch');
    }
    if(e.buildT>0){
      hold();e.buildT-=dt;
      if(e.buildT<=0)building(e);
      return true;
    }
  }
  if(id==='Hush'){
    if(e.special<=0){
      e.special=4;
      const goal=highCover(e,p.chestPos());
      if(goal){e.setGoal(goal);e.perchT=9;}
    }
    if(e.perchT>0 && e.path?.length){
      e.laser.visible=false;e.aimT=0;
      e.perchT-=dt;e.move(dt,e.follow(e.speed),e.speed,null);return true;
    }
    if(e.seesPlayer && dist>10 && e.pos.y<=p.pos.y+1 && !W.nav.onRamp(e.pos)
      && W.phys.los(e.pos.clone().addScaledVector(up,.42),p.chestPos(),GROUPS.rayWorld)
      && W.phys.los(e.pos.clone().addScaledVector(up,.35),e.pos.clone().addScaledVector(up,.35).addScaledVector(e.forward(),-1.25),GROUPS.rayWorld)){
      e.lie=true;hold();e.shoot(dt,dist);return true;
    }
  }
  if(id==='Relay'){
    if(!W.allies?.some(a=>a.ch&&!a.dead)){
      e.move(dt,e.pathDir(p.pos)||p.pos.clone().sub(e.pos).setY(0).normalize(),e.speed,p.pos);
      e.melee(dt,dist);return true;
    }
    if(!e.coverAt || W.time>=e.coverAt){
      e.coverAt=W.time+6;
      const c=findCover(e,p.pos,{pref:13,radius:9,samples:42});
      if(c && W.nav.path(e.pos,c)?.length)e.setGoal(c);
    }
    if(e.path?.length && !e.blocked){e.move(dt,e.follow(e.speed),e.speed,null);return true;}
    hold();e.kneel=true;
    const ally=W.allies?.find(a=>a.ch&&!a.dead&&!a.jump&&!a.hackT&&a.pos.distanceTo(e.pos)<23);
    if(ally && e.special<=0){
      e.special=10;ally.hackT=3.5;
      W.fx?.beam(e.chestPos(),ally.chestPos(),.6,0x55ffdc);
      audio.syn('veil',{pos:ally.pos,vol:.55});
    } else if(!ally && dist<1.35)e.melee(dt,dist);
    return true;
  }
  if(id==='Siren'){
    if(!e.headless){
      if(!e.wind && e.seesPlayer && dist<16){e.wind=.8;audio.syn('clank',{pos:e.pos});}
      if(e.wind>0){
        hold();e.wind-=dt;
        if(e.wind<=0){bowl(e,p);e.headless=true;e.special=.85;}
        return true;
      }
    } else {
      if(e.special>0){hold();return true;}
      if(e.fuse>0 || (dist<2.1 && W.phys.los(e.chestPos(),p.chestPos()))){
        if(!e.fuse){e.fuse=.55;audio.syn('foghorn',{pos:e.pos,vol:.4});}
        hold();e.flash=.1;e.fuse-=dt;
        if(e.fuse<=0){e.kamikaze=true;e.die({kind:'blast'});}
        return true;
      }
    }
    const dir=e.pathDir(p.pos)||p.pos.clone().sub(e.pos).setY(0).normalize();
    e.move(dt,dir,e.speed*(e.headless?1.4:.6),p.pos);return true;
  }
  return false;
}

export function poseVariant(e,dt){
  const rig=e.rig,b=rig.bones,root=rig.root;
  const f=e.forward(),side=new V(f.z,0,-f.x);
  const at=(x,y,z)=>e.pos.clone().addScaledVector(f,z).addScaledVector(side,x).addScaledVector(up,y);
  const hand=(s,target)=>rig.armIK(s,target,at(s==='R'?-.54:.54,.64,.06));
  if(e.def.variant==='Hush'){
    e.flat=(e.flat||0)+clamp((e.lie?1:0)-(e.flat||0),-dt*4,dt*4);
    const a=1.48*e.flat;
    root.rotation.order='YXZ';root.rotation.x=a;
    root.position.copy(f).multiplyScalar(-1.07*Math.sin(a));
    root.position.y=.15*e.flat;
    root.updateMatrixWorld(true);
    if(e.flat>.01){
      const h=b.head, atHead=h.getWorldPosition(new V());
      const look=rig.headFwd.clone().applyQuaternion(h.getWorldQuaternion(new THREE.Quaternion()));
      aimBone(h,atHead.clone().add(look),atHead.clone().add(f).addScaledVector(up,.04));
    }
  }
  if(e.laptop){
    e.laptop.visible=!!e.kneel;
    root.position.y=e.kneel?-.43:0;root.updateMatrixWorld(true);
    if(e.kneel){
      rig.headLook(at(0,.66,.55),.9);
      e.laptop.position.copy(f).multiplyScalar(.37).setY(.53);e.laptop.rotation.y=e.yaw;
      for(const s of ['L','R']){
        const k=s==='R'?-1:1;
        const thigh=b['thigh'+s],shin=b['shin'+s],foot=b['foot'+s];
        if(thigh&&shin&&foot){
          const sole=foot.getWorldQuaternion(new THREE.Quaternion());
          aimBone(thigh,shin.getWorldPosition(new V()),at(k*.12,k>0?.06:.43,k>0?.15:.43));
          aimBone(shin,foot.getWorldPosition(new V()),at(k*.12,.09,k>0?-.32:.25));
          foot.quaternion.copy(foot.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(sole));
        }
        hand(s,at(k*.11,.56+.013*Math.sin(W.time*27*k),.31));
      }
    }
  }
  if(e.mask&&!e.headless&&e.wind>0){
    const t=clamp(1-e.wind/.8,0,1);
    const lift=clamp((t-.24)/.28,0,1);
    const swing=clamp((t-.52)/.48,0,1);
    const c=b.head.getWorldPosition(new V()).addScaledVector(up,.12+.14*lift-.44*swing)
      .addScaledVector(f,.09*lift+.38*swing);
    e.mask.position.copy(b.head.worldToLocal(c.clone())).y-=.12;
    for(const k of [-1,1]){
      const target=c.clone().addScaledVector(side,k*.13);
      rig.armIK(k<0?'R':'L',target,at(k*.46,1.08,.14),Math.min(1,t*5));
    }
  }
  if(e.club){
    e.shieldMesh.position.copy(at(.13,.88,.4)).sub(e.pos);e.shieldMesh.rotation.y=e.yaw;
    hand('L',at(.22,.97,.32));
    const a=clamp((1-e.cd)*3,0,1);
    e.club.position.copy(at(-.42,.97+.25*Math.sin(a*Math.PI),.22+.26*Math.sin(a*Math.PI))).sub(e.pos);
    e.club.rotation.set(-.58+1.18*Math.sin(a*Math.PI),e.yaw-.22,0,'YXZ');
    hand('R',e.club.position.clone().add(e.pos));
  }
}
