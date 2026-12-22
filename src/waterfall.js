// Локальные координаты [поперёк русла, высота, вниз по течению].
import * as THREE from 'three';
import { mat } from './ps1.js';

function randomStream(seed) {
  return () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
}

// Длинные полосы воды с короткими рваными гребнями. Бесшовное повторение по Y.
let current;
function waterMaterial() {
  if (current) return current;
  const rand = randomStream(721), w = 128, h = 256;
  const bytes = new Uint8Array(w*h*4);
  const palette = [0x284958,0x38616d,0x517f89,0x73a2a9,0x98c1c3,0xbcdedb,0xe2f3ed];
  for (let x=0;x<w;x++) {
    const base=2+Math.sin(x*.45)*.7+rand()*1.7;
    for (let y=0;y<h;y++) {
      const n=base+Math.sin(y*Math.PI/32+x*.2)*.85+rand()*.65;
      const c=palette[Math.floor(n)];
      bytes.set([c>>16,c>>8&255,c&255,255],(y*w+x)*4);
    }
  }
  for(let i=0;i<720;i++){
    const x=Math.floor(rand()*w),y=Math.floor(rand()*h),len=3+rand()*26;
    const c=palette[i%5===0?0:4+i%3];
    for(let j=0;j<len;j++){
      if(j>len*.7 && rand()<.4)continue;
      bytes.set([c>>16,c>>8&255,c&255,255],(((y+j)%h)*w+x)*4);
    }
  }
  const map=new THREE.DataTexture(bytes,w,h);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.colorSpace=THREE.SRGBColorSpace;
  map.needsUpdate=true;
  current=mat(null,0xffffff,{basic:true,vc:true,side:'double',ground:true,waterfall:true});
  current.map=map;
  return current;
}

export function addWaterfall(group, {p,width,top,horiz,side}) {
  const rand=randomStream(316), level=p.y;
  function world([v,y,u]) {
    return [p.x+(horiz?-side*u:v),y,p.z+(horiz?v:-side*u)];
  }
  // Одна геометрия на материал, в том числе для всех выступов и обломков.
  function batch(material) {
    const pos=[],rgb=[],uv=[],color=new THREE.Color();
    function tri(a,b,c,col) {
      color.setHex(col);
      for(const pt of [a,b,c]){
        pos.push(...world(pt));
        rgb.push(color.r,color.g,color.b);
        uv.push(pt[3]??(pt[0]+pt[2]*.55)*.34,pt[4]??(pt[1]+pt[2]*.38)*.33);
      }
    }
    function finish() {
      const g=new THREE.BufferGeometry();
      for(const [name,arr,size] of [['position',pos,3],['color',rgb,3],['uv',uv,2]])
        g.setAttribute(name,new THREE.Float32BufferAttribute(arr,size));
      group.add(new THREE.Mesh(g,material));
    }
    return {tri,finish};
  }
  const opts={basic:true,vc:true,side:'double'};
  const rock=batch(mat('rock',0xffffff,opts)), water=batch(waterMaterial()), foam=batch(mat(null,0xffffff,opts));
  // Косой скол с уступом. Нижний край шире верхнего, мох свисает с освещённых граней.
  function slab(x,z,r,d,base,y,moss=false) {
    const tilt=(rand()-.5)*Math.min(.62,(y-base)*.38);
    const rim=[[-.95,-.7],[-.98,.33],[-.56,.91],[.24,1],[.9,.61],[1,-.72],[.13,-1]];
    const cap=rim.map(([a,b])=>[x+a*r,y+a*tilt+rand()*.13,z+b*d]);
    const foot=rim.map(([a,b])=>[x+a*r*(1+rand()*.32),base,z+b*d*(1+rand()*.35)]);
    const lip=cap.map(([v,h,u])=>[v,h-(.06+rand()*.19)*(moss?1:.4),u]);
    const mid=[x,y+.16,z];
    const shades=[0x495463,0x64727a,0x778383,0x556372,0x88908b];
    for(let i=0;i<rim.length;i++){
      const j=(i+1)%rim.length, a=lip[i], b=lip[j];
      rock.tri(foot[i],a,b,shades[Math.floor(rand()*5)]);
      rock.tri(b,foot[j],foot[i],shades[Math.floor(rand()*4)]);
      rock.tri(a,b,cap[i],moss?0x698a46:0x9ca6a0);
      rock.tri(cap[j],b,cap[i],moss?0x91aa52:0x9ca6a0);
      rock.tri(cap[i],cap[j],mid,moss?(i%2?0xa9cc60:0x8db451):0xbcc5bb);
    }
  }
  const half=width/2;
  slab(0,-3.3,half+3,2.95,level-2,top-.44);
  for(const s of [-1,1]){
    for(let i=0;i<5;i++){
      const x=s*(half+1.3+i*1.52), peak=top+rand()*2.9-i*.87;
      slab(x,-2,2.05,2.4,level-2,peak,true);
      slab(x,.05,1.56,1.08,level-1,peak*(.42+.4*rand()),true);
      slab(x+s*.4,1.25,1.65,.84,level-1,level+1.2+rand()*2.6,i%2===0);
    }
  }

  function splash(cx,z,r,y) {
    const edge=[],inner=[],outer=[];
    for(let i=0;i<18;i++){
      const a=i*Math.PI/9, x=Math.cos(a)*r, u=Math.sin(a)*.56, k=.9+rand()*.26;
      inner.push([cx+x*.57,y+.19+rand()*.16,z+u*.58]);
      edge.push([cx+x*k,y+.07+rand()*.09,z+u*k]);
      outer.push([cx+x*k*1.35,y+.045,z+u*k*1.82]);
    }
    for(let i=0;i<18;i++){
      const j=(i+1)%18;
      foam.tri([cx,y+.31,z],inner[i],inner[j],0xcce9e5);
      foam.tri(inner[i],inner[j],edge[i],i%3?0xc0dfdb:0x9bc7c9);
      foam.tri(edge[i],edge[j],inner[j],0x92c4ca);
      foam.tri(edge[i],edge[j],outer[i],0x4c838e);
      if(i%6)foam.tri(outer[i],outer[j],edge[j],0x366370);
    }
  }

  const hits=[];
  function pour(cx,w,height,end,start,reach,drift,phase) {
    const n=Math.max(3,Math.min(24,Math.ceil(w*3)));
    let last;
    for(let i=-1;i<=12;i++){
      const row=[], t=Math.max(0,i/12), f=t*t, z=i<0?start-3:start+t*reach;
      for(let j=0;j<=n;j++){
        const s=j/n-.5, wave=Math.sin(j*2.35+phase);
        const x=cx+drift*f+w*s*(1-.12*t+.24*f)+.035*Math.sin(t*8+phase)*t;
        const y=height-(height-end+.06)*f+.045*wave;
        row.push([x,y,z+wave*(.08+t*.09),phase+j*w/n*.16,phase+.032*wave-(i<0?-3:t*reach+f*(height-end)*.58)*.115]);
        if(last&&j){
          const shade=j===1||j===n?0xb5dae1:i===0?0x729da8:i<4?0xf9ffff:i<10?0xd4e7e9:0xe9fafa;
          water.tri(last[j-1],row[j-1],row[j],shade);
          water.tri(last[j],last[j-1],row[j],shade);
        }
      }
      last=row;
    }
    const count=Math.max(1,Math.min(14,Math.ceil(w/.86)));
    for(let i=0;i<count;i++){
      const x=cx+drift+w*((i+.5)/count-.5);
      splash(x,start+reach,w/count*.8+.14,end);
      hits.push([x,end,start+reach]);
    }
  }

  // Основная струя, тонкая боковая и двухступенчатый рукав.
  const ledge=level+(top-level)*.44;
  slab(.29*width,-.64,.24*width,1.94,level-1,ledge-.12);
  slab(.105*width,-.45,.085*width,1.23,level-1,top+.33,true);
  slab(-.315*width,-.6,.062*width,1.07,level-1,top-.58,true);
  pour(-.439*width,.089*width,top,level,-.16,1.48,-.012*width,.6);
  pour(-.135*width,.45*width,top,level,0,1.92,-.015*width,.19);
  pour(.319*width,.265*width,top,ledge,-.22,1,.004*width,.44);
  pour(.31*width,.204*width,ledge+.12,level,1.13,1.06,-.018*width,.85);
  pour(.46*width,.045*width,ledge+.08,level,1,.89,-.007*width,.27);
  for(let i=0;i<11;i++){
    const x=(i%2?1:-1)*half*(.62+rand()*.65);
    slab(x,1.37+rand()*1.25,.25+rand()*.52,.28+rand()*.35,level-.65,level+.13+rand()*.58);
  }
  rock.finish();water.finish();foam.finish();

  const spray=new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),mat(null,0xd4f2ee,{basic:true}),64);
  spray.frustumCulled=false;
  group.add(spray);
  const obj=new THREE.Object3D(), map=waterMaterial().map;
  function tick(time){
    map.offset.y=(time*.56)%1;
    for(let i=0;i<spray.count;i++){
      const [x,y,z]=hits[i%hits.length], f=(time*(1.12+i%7*.09)+i*.618)%1;
      const v=x+Math.sin(i*13.8)*f*.83, u=z+.18+f*(.36+i%5*.23);
      obj.position.set(p.x+(horiz?-side*u:v),y+.15+f*(1-f)*(1.32+i%8*.41),p.z+(horiz?v:-side*u));
      obj.scale.setScalar((.048+.025*(i%4))*(1-f*.84));
      obj.updateMatrix();spray.setMatrixAt(i,obj.matrix);
    }
    spray.instanceMatrix.needsUpdate=true;
  }
  tick(0);
  return tick;
}
