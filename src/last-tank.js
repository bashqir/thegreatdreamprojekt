import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {tex,labelTex} from './textures.js';
import * as T from 'three';
import { W,emit } from './state.js';
import { clad } from './collector.js';
import { audio } from './audio.js';
import { lolaLine,lolaScreen,tvOn } from './lola.js';
import { autoPlace,newUid } from './loot.js';

const V=(...a)=>new T.Vector3(...a);
function issue(){
  const {pockets,backpack}=W.run.inv;
  const g={id:'grenade',uid:newUid(),n:1,r:0,x:0,y:0};
  if(!autoPlace(pockets,g)&&!autoPlace(backpack,g))return false;
  emit('hud');return true;
}
export function lastTank(R){
  const root=R.group,scenery=[];
  function mesh(geo,x,y,z,tint,tile=-1,parent=root){
    const m=tile<0?new T.MeshBasicMaterial():new T.MeshLambertMaterial({side:T.DoubleSide});
    const obj=new T.Mesh(geo,m);scenery.push(obj);
    if(tile>=0)clad(obj,tile);
    m.color.setHex(tint);obj.position.set(x,y,z);parent.add(obj);return obj;
  }
  const box=(x,y,z,w,h,d,...args)=>mesh(new T.BoxGeometry(w,h,d),x,y,z,...args);
  const solid=(x,y,z,w,h,d)=>W.phys.staticBox(x,y,z,w/2,h/2,d/2);
  // Two settling bays with a common service path.
  const surfaces=[];
  for(const s of [-1,1]){
    const x=6*s;
    for(const dx of [-3.6,3.6]){
      box(x+dx,.41,5,.32,.82,18,0xc0c1b4,0);solid(x+dx,.41,5,.32,.82,18);
      box(x+dx,.85,5,.34,.07,18,0xa58a54,2);
    }
    for(const z of [-4,14]){
      box(x,.41,z,7.2,.82,.32,0xc0c1b4,0);solid(x,.41,z,7.2,.82,.32);
    }
    const pool=mesh(new T.PlaneGeometry(7,18),x,.62,5,0x538979,3);
    pool.rotation.x=-Math.PI/2;surfaces.push(pool);
    solid(x,.22,5,7,.44,18);
    for(let i=0;i<3;i++){
      const z=5+i*.38;
      box(x,1.08,z,7.6,.18,.35,0x767367,2);
    }
    solid(x,1.08,5.38,7.6,.18,1.14);
    for(let z=-5;z<=17;z+=5){
      box(x,5.62,z,11.4,.36,.32,0x747e7f,2);
      box(x,5.4,z,2,.08,.23,0xcbebf6);
    }
  }
  const signs=(x,y,z,text,bg,w=2.5,h=.65)=>{
    const panel=mesh(new T.PlaneGeometry(w,h),x,y,z,0xffffff);
    panel.material.map=labelTex(text,{w:256,h:64,size:33,bg,border:'#b9bca6',fg:'#f5ecd0'});
  };
  const pipe=(x,y,z,r,len,axis,col)=>{
    const m=mesh(new T.CylinderGeometry(r,r,len,12),x,y,z,col,2);
    if(axis==='z')m.rotation.x=Math.PI/2;
    if(axis==='x')m.rotation.z=Math.PI/2;
    return m;
  };
  // Common supply pipe and vertical returns with bolted collars.
  pipe(0,4.52,-7.76,.39,23,'x',0xa6643e);
  for(const s of [-1,1]){
    const x=s*6;
    pipe(x,4.52,6.45,.35,28.5,'z',0x9b6b46);
    pipe(x,4.52,20.68,.48,.12,'z',0x4a4640);
    pipe(x,3.55,-1,.53,2.1,'y',0x6a8684);
    for(const z of [-6.6,-3.3,1.3,5.3,8.5,12,16,19])pipe(x,4.52,z,.43,.15,'z',0x485555);
    for(const y of [2.54,3.83,4.49])pipe(x,y,-1,.62,.18,'y',0x495552);
    for(const y of [1.73,2.22])box(x,y,4.86,7.3,.065,.065,0xe8a843,2);
    for(let i=-3;i<=3;i+=1.5)box(x+i,1.7,4.86,.064,1.13,.064,0xe8a843,2);
    solid(x,1.68,4.86,7.3,1.16,.07);
    signs(x,2.52,-8.65,s<0?'沈殿池   05 A':'沈殿池   05 B','#154948');
    box(x,3.12,-8.57,2.66,.08,.23,0xffdb9c);
    // Motor enclosure and reduction gear above each scraper.
    box(x,1.52,5.47,1.38,.73,.68,0x546c73,2);
    solid(x,1.52,5.47,1.38,.73,.68);
    pipe(x,1.94,5.47,.31,.89,'x',0x95764a);
    pipe(x,.94,5.47,.16,.75,'y',0x353c3f);
    signs(x,1.53,5.825,'危険  回転中','#8d3022',1.04,.34);
    for(const z of [1,11]){
      box(x,4.95,z,10.8,.22,.22,0x586365,2);
      for(const dx of [-3,3])box(x+dx,5.48,z,.12,1.06,.12,0x696b64,2);
    }
  }
  // One running outfall, one isolated return. Segmented foam and vibration rings.
  const stream=mesh(new T.CylinderGeometry(.42,.55,1.9,10,1,true),-6,1.57,-1,0x87b8ac,3);
  const spray=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({color:0xb4e3d6}),72);
  spray.frustumCulled=false;root.add(spray);
  const waves=new T.InstancedMesh(new T.RingGeometry(.94,1,16),new T.MeshBasicMaterial({color:0x79b9ad,side:T.DoubleSide}),8);
  waves.frustumCulled=false;root.add(waves);
  const mat=new T.Matrix4();
  let rumbleAt=-1;
  function flow(t){
    if(rumbleAt<0&&W.player.pos.z<12){
      rumbleAt=t;audio.syn('train',{vol:.33,pos:V(0,1,-9)});
    }
    const age=t-rumbleAt;
    const shake=rumbleAt<0?0:Math.max(0,1-Math.abs(age-1.6)/1.6);
    stream.rotation.y=Math.floor(t*12)*.17;
    for(let i=0;i<72;i++){
      const a=i*2.4,f=(i*.279+t*(i<24?1.9:1.28))%1;
      const d=i<24?.47:.42+f*.79;
      const y=i<24?2.45-f*1.72:.66+f*(1-f)*.94;
      mat.makeScale(.055,i<24?.28:.055,.06).setPosition(-6+d*Math.cos(a),y,-1+d*Math.sin(a));
      spray.setMatrixAt(i,mat);
    }
    for(let i=0;i<8;i++){
      const u=(i*.25+t*(i<4?.48:1.15))%1;
      const size=i<4?.57+u*2.35:shake*(.32+u*2.5);
      mat.makeRotationX(-Math.PI/2).scale(V(size,size,1)).setPosition(i<4?-6:6,.65,-1);
      waves.setMatrixAt(i,mat);
    }
    waves.instanceMatrix.needsUpdate=spray.instanceMatrix.needsUpdate=true;
    if(shake>.5&&slab.visible&&Math.floor(t*6)!==lastDust){
      lastDust=Math.floor(t*6);W.fx.dust(V(.12,2,-8.62),2,0xa8a098);
    }
  }
  let lastDust=-1;
  // Circular segmental lining. Leave a side opening towards the cracked wall.
  const cz=-14.1,cy=1.05,r=4.65;
  for(let i=-6;i<=6;i++){
    const gap=i===0?.52:0;
    const tube=mesh(new T.CylinderGeometry(r,r,3.6,32,1,true,gap,Math.PI*2-gap*2),3.6*i,cy,cz,i%2?0x838991:0x939799,0);
    tube.rotation.z=Math.PI/2;
    const joint=mesh(new T.RingGeometry(r-.17,r+.04,32),3.6*i+1.8,cy,cz,0x505761,2);
    joint.rotation.y=Math.PI/2;
  }
  for(const s of [-1,1]){
    box(0,.15,cz+s*.74,46,.2,.11,0x9c9b9b,2);
    box(0,.26,cz+s*.74,46,.04,.14,0xa4a4ab,2);
    // Keep the service walk clear at the breach where both actors turn.
    if(s>0)box(0,.065,cz+1.44,46,.13,.18,0xa58459,2);
    else box(0,.19,cz-1.72,46,.28,.18,0xa58459,2);
    const cap=mesh(new T.CircleGeometry(r,32),s*22.9,cy,cz,0x06080c);
    cap.rotation.y=-s*Math.PI/2;
    for(const dy of [0,.16,.32])box(0,.48+dy,cz-4.25,46,.09,.13,0x302a2c,2);
    box(s*12.5,1.72,cz+4.35,21,.29,.07,0xb83431);
  }
  box(0,1.72,cz-4.35,46,.29,.07,0xb83431);
  for(let x=-22;x<=22;x+=.8)box(x,.05,cz,.22,.11,2.38,0x6a584e,2);
  for(let x=-18;x<=18;x+=6){
    box(x,3.54,cz-3.52,1.45,.2,.24,0x454451,2);
    box(x,3.41,cz-3.5,1.22,.07,.17,0xf7dfb4);
    box(x,.62,cz-4.14,.12,.65,.36,0x555458,2);
  }
  // Light the maintenance side, leaving the far end of the bore in shadow.
  for(const s of [-1,1]){
    for(let i=0;i<5;i++){
      const x=s*(3.25+i*4.6);
      box(x,2.4,cz+4.12,.96,.13,.16,0xffdba0);
      box(x,2.56,cz+4.17,1.15,.18,.24,0x53504b,2);
      box(x,.27,cz+3.89,.38,.09,.08,0xffb145);
      for(const y of [2.26,2.49,2.72])box(x,y,cz-4.1,.08,.08,.42,0x676056,2);
    }
    if(s===1)for(const y of [2.26,2.49,2.72])box(0,y,cz-4.01,46,.066,.08,0x202126,2);
    const signal=s*10;
    box(signal,1.02,cz-2.37,.11,2.04,.12,0x787777,2);
    box(signal,1.83,cz-2.37,.33,.96,.46,0x303134,2);
    for(let i=0;i<3;i++){
      const lamp=mesh(new T.CircleGeometry(.128,10),signal-s*.18,2.14-i*.31,cz-2.37,
        i===(s<0?0:2)?(s<0?0xff3821:0x50ffc6):0x0d1113);
      lamp.rotation.y=-s*Math.PI/2;
    }
  }
  for(const x of [-12,0,12]){
    signs(x,1.67,cz-4.21,'← 車両基地   R','#952128',3.3,.8);
    box(x,2.13,cz-4.19,3.37,.065,.16,0xead8b4);
  }
  const lamp=new T.PointLight(0xffc692,13,6);
  lamp.position.set(-1.6,2.64,-11.16);root.add(lamp);
  // Crumbled edges frame the opening, leaving the central path clear.
  for(const s of [-1,1]){
    for(let i=0;i<8;i++){
      const depth=.12+((i*7+s+2)%5)*.064;
      const chip=box(s*(1.8-depth*.35),.2+i*.405,-9,depth,.46,.58,0xb7b2a7,0);
      chip.material.map=tex('concrete');chip.rotation.z=s*Math.sin(i*3.6)*.28;
    }
  }
  for(let i=-4;i<=4;i++){
    const chip=box(i*.395,3.21,-9,.45,.17+.18*Math.abs(Math.sin(i*4)),.57,0xbcbab6,0);
    chip.material.map=tex('concrete');chip.rotation.z=.21*Math.cos(i*6);
  }
  const slab=new T.Group();root.add(slab);
  box(0,1.625,-9,3.61,3.26,.6,0xdddddd,0,slab).material.map=tex('concrete');
  const barrier=solid(0,1.625,-9,3.6,3.25,.6);
  for(const line of [
    [[-.46,3.25],[-.2,2.78],[-.31,2.5],[.18,1.86],[-.23,1.48],[.08,.86],[-.43,.44],[-.54,0]],
    [[.18,1.86],[.63,2.04],[.85,1.92],[1.11,2.38],[1.74,2.5]],
    [[-.23,1.48],[-.7,1.84],[-1.3,1.65],[-1.54,1.8]],
    [[.08,.86],[.38,.74],[.51,.49],[1.17,.23]]
  ])for(let i=1;i<line.length;i++){
    const [x,y]=line[i-1],[u,v]=line[i];
    box((x+u)/2,(y+v)/2,-8.69,Math.hypot(u-x,v-y)+.025,line.length>5?.067:.035,.012,0x211e1a,-1,slab).rotation.z=Math.atan2(v-y,u-x);
  }
  // Bake static geometry by material and atlas. Dynamic water, signs and breach stay separate.
  const groups=new Map();
  for(const item of scenery){
    if(item.parent!==root||surfaces.includes(item)||item===stream||item.geometry.type==='PlaneGeometry')continue;
    const m=item.material,key=m.type+':'+(m.map?.uuid||'');
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(item);
  }
  for(const items of groups.values()){
    if(items.length<2)continue;
    const material=items[0].material.clone();
    material.vertexColors=true;material.color.setHex(0xffffff);
    const geos=items.map(o=>{
      o.updateMatrix();
      const g=o.geometry.applyMatrix4(o.matrix),n=g.attributes.position.count;
      const colors=new T.BufferAttribute(new Float32Array(n*3),3);
      for(let i=0;i<n;i++)o.material.color.toArray(colors.array,i*3);
      g.setAttribute('color',colors);
      return g;
    });
    const combined=mergeGeometries(geos,false);
    if(!combined){material.dispose();continue;}
    root.add(new T.Mesh(combined,material));
    for(const o of items){o.removeFromParent();o.geometry.dispose();o.material.dispose();}
  }
  scenery.length=0;
  let given=false,retry=0,start=-1;
  const {c,draw}=lolaScreen();
  c.style.cssText='position:absolute;left:4%;bottom:22%;width:min(32vw,36vh);pointer-events:none;image-rendering:pixelated;display:none';
  document.getElementById('hud').append(c);R.disposeCollector=()=>{c.remove();spray.dispose();waves.dispose();};
  R.breach=(at,radius)=>{
    if(!slab.visible||at.distanceTo(V(0,1,-8.7))>Math.min(radius,5))return;
    slab.visible=false;R.breached=true;c.remove();
    W.phys.removeBody(barrier.body,barrier.collider);
    W.fx.dust(V(0,1,-8.7),36,0xa2998c);
    W.fx.emit(0,1.5,-9,48,{col:0x92877a,speed:5,life:1.1,size:.14,grav:13,bounce:.32});
    for(let i=0;i<22;i++)box((i%2?1:-1)*(.77+Math.random()),.04,-9+Math.random()*1.8-.9,.24,.14,.31,0xb9aba2,0).rotation.set(i,.7*i,0);
  };
  return (dt,time)=>{
    flow(time);
    for(const p of surfaces)p.position.y=.62+.018*Math.sin(time*2);
    if(R.breached)return;
    const has=Object.values(W.run.inv).some(g=>g.items.some(i=>i.id==='grenade'&&!i.hid));
    const busy=W.player.cook||W.projectiles.some(p=>p.type==='grenade'&&p.team==='player');
    if(has||busy)retry=0;else retry+=dt;
    if(!given||retry>1.8){
      if(issue()){given=true;retry=0;}
      R.fullPockets=!given||retry>1.8;
    }
    if(has)R.fullPockets=false;
    const line='Санко, гляди. Бетон весь в трещинах. Попробуй взорвать стену.';
    if(start<0&&W.player.pos.z<4){
      start=time;lolaLine(4.6,'serious');audio.greet('pda',line,1.45);tvOn(c);
    }
    if(start>=0&&time-start<4.6){c.style.display='block';draw(line,time-start,'serious');}
    else c.style.display='none';
  };
}

