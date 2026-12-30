import * as THREE from 'three';
import { ATLAS, atlasUV, mapUV } from './atlas.js';
import { buildProp } from './props.js';
import { W } from './state.js';
import { audio } from './audio.js';
import { lolaScreen, tvOn, lolaLine } from './lola.js';

export function clad(obj,index){
  if(!ATLAS.drain)return obj;
  mapUV(obj.geometry,atlasUV('drain',index));
  obj.material.map=ATLAS.drain.tex;
  obj.material.color.setHex(0xffffff);
  return obj;
}

const conversation=[
  [1,'hero','Лола, мы где?'],
  [4,'pda','В ливневом коллекторе. Я предлагала лестницу.','skeptical'],
  [9,'hero','А я сэкономила минут пять.'],
  [13,'pda','И залила мне разъём. Не подключай питание.','angry'],
  [18,'hero','Чего тут воды столько? Дождя же не было.'],
  [22,'pda','Впереди затор. Справа служебный шлюз.','serious'],
  [27,'hero','А пропуск у нас, конечно, есть?'],
  [30,'pda','Санко, попробуй взломать эту дверь.','joy']
];

export function collector(R){
  const group=new THREE.Group(),pos=[],uv=[];
  // Station coordinates are relative to the exit. Lengthen only the upstream end.
  const offset=50-R.hd,end=R.hd-offset;
  R.group.add(group);group.position.z=offset;
  const point=(a,z,r)=>[r*Math.sin(a),2.42+r*Math.cos(a),z];
  // One static mesh. Omit the right-hand sectors at the maintenance branch.
  function section(z,length,r,steel=false){
    for(let i=-9;i<9;i++){
      if(z===-32 && i>=2)continue;
      const a=i*Math.PI/12,b=a+Math.PI/12;
      const u=atlasUV('drain',steel?2:Math.abs(i+.5)>5?1:0);
      if(!u)continue;
      const v0=i<0?u.v0:u.v1,v1=i<0?u.v1:u.v0;
      const A=point(a,z,r),B=point(b,z,r),C=point(b,z+length,r),D=point(a,z+length,r);
      pos.push(...A,...B,...C,...A,...C,...D);
      uv.push(u.u0,v0,u.u0,v1,u.u1,v1,u.u0,v0,u.u1,v1,u.u1,v0);
    }
  }
  for(let z=-40;z<end;z+=4){
    section(z,Math.min(4,end-z),3.4);
    if(z%8===0 && z!==-32)section(z,.24,3.32,true);
  }
  // Match each facet with a solid strip. Keep the same opening on the east wall.
  const half=Math.PI/24;
  for(let i=-9;i<9;i++){
    const angle=(i+.5)*2*half, radius=3.4*Math.cos(half)+.09;
    const strip=(a,b)=>W.phys.staticBoxR(radius*Math.sin(angle),2.42+radius*Math.cos(angle),
      (a+b)/2+offset,3.4*Math.sin(half)+.002,.09,(b-a)/2,0,0,-angle);
    if(i>=2){strip(-40,-32);strip(-28,end);}
    else strip(-40,end);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.computeVertexNormals();
  const wall=new THREE.MeshLambertMaterial({map:ATLAS.drain?.tex,side:THREE.DoubleSide,emissive:0x151b21});
  group.add(new THREE.Mesh(geo,wall));
  // A collapsed grate caught pallets, bags and a drum, blocking the outlet.
  const jam=(id,x,y,z,rx,ry,rz,size=1)=>{
    const part=buildProp(id,{seed:421});
    if(!part)return;
    part.position.set(x,y,z);part.rotation.set(rx,ry,rz);
    part.scale.multiplyScalar(size);group.add(part);
  };
  const throat=new THREE.Mesh(new THREE.CircleGeometry(3.38,24),new THREE.MeshBasicMaterial({color:0x070b0e}));
  throat.position.set(0,2.42,-39.4);group.add(throat);
  const grate=new THREE.InstancedMesh(new THREE.BoxGeometry(.11,6,.13),new THREE.MeshLambertMaterial({color:0x41494b}),15);
  for(let i=0;i<15;i++)grate.setMatrixAt(i,new THREE.Matrix4().makeTranslation((i-7)*.43,2.6,-38.7));
  group.add(grate);
  for(let i=-2;i<=2;i++){
    jam('rubble',i*1.14,.28,-36.5,.1,i*.84,0,1.42);
    jam('trash_bag',i*1.05,.86,-36.4,.15,i*.4,.26*i,1.8);
    jam('trash_bag',i*1.05+.3,.31,-35.3,.25,i,.4,1.6);
  }
  jam('pallet',-.72,1.43,-36.4,1.21,.2,-.44,2.3);
  jam('pallet',1.45,1.17,-36.15,.85,-.37,.22,1.6);
  jam('barrel',.33,.84,-35.04,.23,.12,1.68,1.34);
  jam('tire',-1.6,.87,-34.9,1.07,.15,.25,1.5);
  jam('trash_bag',1.84,1.37,-36.32,.21,.23,.4,1.4);
  // The walkable top follows the highest pallet. Small loose props share one
  // collider per pile so vault rays never catch on a bag or a pallet slat.
  const heaps=[[88,1.08,1.26],[54,1.32,1.86],[17,1.18,1.55],[-12,1.46,2.1]];
  R.collectorHeaps=heaps.map(([z,height,depth],j)=>{
    const face=z+depth/2;
    W.phys.staticBox(0,height/2,z+offset,3.22,height/2,depth/2);
    for(let i=-2;i<=2;i++){
      const sign=(i+j)%2?1:-1,x=i*1.1;
      jam('rubble',x,.26,z,0,i+j,0,1.25);
      jam('trash_bag',x+.14*sign,height-.79,face-.36,.09,sign*j,.2*sign,1.43);
      if(j%2)jam('trash_bag',x-.15*sign,.44,z-.42,.21,i,.3,1.5);
    }
    // Debris wedged against the curved sides closes the high walking line.
    for(const s of [-1,1]){
      W.phys.staticBox(s*2.7,1,z+offset,.55,1,depth*.49);
      jam('rubble',s*2.33,.68,z,.06,j*.61,.32*s,1.23);
      jam('trash_bag',s*2.56,.91,z,-.2,j+s,.16*s,1.68);
      if((j+s+1)%3)jam('tire',s*2.18,1.32,z+.33,.78,j,.55*s,1.24);
    }
    const side=j%2?1:-1;
    jam('pallet',0,height-.19,z,.04,.05*side,.025,1.32);
    jam('pallet',side*1.76,.86,face-.18,1.17,side*.18,.12,1.23);
    if(j===1||j===3)jam('barrel',-side*1.02,height-.44,z,.05,.18,side*Math.PI/2,1.4);
    else jam('tire',-side*1.82,height-.18,z,.12,j,.06,1.15);
    return new THREE.Vector3(0,height-.76,face+offset);
  });
  const level=.32;
  // Continue the channel into the branch, up to a raised metal threshold.
  const waterMap=atlasUV('drain',3);
  const surface=new THREE.MeshLambertMaterial({map:ATLAS.drain?.tex,emissive:0x0b282c,transparent:true,opacity:.88});
  function sheet(x,z,width,length){
    const tiles=Math.ceil(length/4);
    const geo=new THREE.PlaneGeometry(width,length,1,tiles).rotateX(-Math.PI/2).toNonIndexed();
    const u=geo.attributes.uv;
    for(let i=0;i<u.count;i++)u.setY(i,Math.max(0,Math.min(1,u.getY(i)*tiles-(tiles-1-Math.floor(i/6)))));
    if(waterMap)mapUV(geo,waterMap);
    const water=new THREE.Mesh(geo,surface);water.position.set(x,level,z);group.add(water);
  }
  sheet(0,(end-39.4)/2,6.6,end+39.4);
  sheet(4,-30,1.4,4);
  const sill=clad(new THREE.Mesh(new THREE.BoxGeometry(1.02,.345,3.1),new THREE.MeshLambertMaterial({color:0x515e5a})),2);
  sill.position.set(5.2,.1725,-30);group.add(sill);
  W.phys.staticBox(5.2,.1725,offset-30,.51,.1725,1.55);
  const led=new THREE.MeshBasicMaterial({color:0xffbb60});
  for(const z of [-32,-28]){
    const bar=new THREE.Mesh(new THREE.BoxGeometry(.09,2.38,.09),led);
    bar.position.set(3.21,1.56,z);group.add(bar);
  }
  // Pixel steps around expanding horizontal circles, one instanced draw.
  const rings=new THREE.InstancedMesh(new THREE.BoxGeometry(.115,.006,.065),new THREE.MeshBasicMaterial({color:0x7db9b4}),144);
  rings.frustumCulled=false;rings.count=0;group.add(rings);R.guideRipples=rings;
  const m=new THREE.Matrix4(),waves=[],prev=new THREE.Vector3();
  const {c,draw}=lolaScreen();
  c.style.cssText='position:absolute;left:4%;bottom:22%;width:min(32vw,36vh);pointer-events:none;image-rendering:pixelated;display:none';
  document.getElementById('hud').append(c);
  R.disposeCollector=()=>{c.remove();grate.dispose();grate.material.dispose();throat.material.dispose();for(const mat of [wall,surface,sill.material,led,rings.material])mat.dispose();};
  let index=0,emotion='neutral',reply='',start=0,last=-1,next=0;
  const door=R.locks.find(l=>l.kind==='airlock');
  return (dt,time)=>{
    const p=W.player.pos,localZ=p.z-offset;
    if(door?.spilled){index=conversation.length;reply='';}
    else if(localZ< -20 && index<7)index=7;
    else if(localZ< -6 && index<5)index=5;
    if(index<conversation.length && time>=next && (time>=conversation[index][0] || localZ< -6)){
      const [,who,line,mood]=conversation[index++];
      emotion=mood||'neutral';
      next=time+3.65;
      if(who!=='pda')W.hooks.allyBark(who,line,3.55);
      else lolaLine(3.55,emotion);
      audio.greet(who,line,who==='pda'?1.45:1.2);
      reply=who==='pda'?line:'';start=time;
    }
    const show=reply && time-start<3.55;
    if(show && c.style.display==='none')tvOn(c);
    c.style.display=show?'block':'none';
    if(show)draw(reply,time-start,emotion);
    if((Math.abs(p.x)<2.8 || (p.x>0&&p.x<4.7&&Math.abs(localZ+30)<2)) && localZ>-39 && p.y<level && time-last>.24 && prev.distanceToSquared(p)>.16){
      last=time;prev.copy(p);waves.push({x:p.x,z:localZ,t:time});
    }
    while(waves.length && time-waves[0].t>1)waves.shift();
    let n=0;
    for(const w of waves){
      const f=time-w.t,r=.2+f*.79;
      for(let j=0;j<28;j++){
        if(f>.66 && j%2)continue;
        const x=w.x+Math.round(Math.sin(j*Math.PI/14)*r*16)/16;

        const z=w.z+Math.round(Math.cos(j*Math.PI/14)*r*16)/16;
        if(Math.abs(x)>2.7 && !(x>0 && x<4.7 && Math.abs(z+30)<1.9))continue;
        rings.setMatrixAt(n++,m.makeScale(1-f*.6,1,1).setPosition(x,level+.012,z));
      }
    }
    rings.count=n;if(n)rings.instanceMatrix.needsUpdate=true;
  };
}
