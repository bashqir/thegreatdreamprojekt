import * as T from 'three';
import { mat } from './ps1.js';

// Ломаные ветви с общими вершинами соседних колец. Шесть развилок у сухостоя.
function wood(path, sides, data) {
  const {p,uv,ix} = data;
  let last;
  for (let i=0; i<path.length; i++) {
    const [x,y,z,r] = path[i], base = p.length/3;
    const axis = new T.Vector3(...path[Math.min(i+1,path.length-1)]).sub(new T.Vector3(...path[Math.max(0,i-1)])).normalize();
    const u = new T.Vector3(0,0,1).cross(axis).normalize(), v = axis.clone().cross(u);
    for(let j=0;j<sides;j++){
      const a = j*Math.PI*2/sides, off=u.clone().multiplyScalar(r*Math.cos(a)).addScaledVector(v,r*Math.sin(a));
      p.push(x+off.x,y+off.y,z+off.z); uv.push(j/sides,y*.65);
      const k=(j+1)%sides;
      if(i) ix.push(last+j,last+k,base+j,base+j,last+k,base+k);
    }
    last=base;
  }
  for(let j=1;j<sides-1;j++) ix.push(last,last+j,last+j+1);
}
const cache = new Map();
export function woodland(id) {
  if (cache.has(id)) return cache.get(id).clone();
  const g=new T.Group(), data={p:[],uv:[],ix:[]}, dry=id==='tree_dead', cedar=id==='tree_sugi', pine=id==='tree_matsu';
  const trunk=cedar ? [[0,0,0,.32],[.03,1,0,.21],[0,4,.03,.13],[0,7,0,.02]] :
    [[0,0,0,.32],[-.09,.55,.04,.22],[.1,1.55,0,.17],[-.09,2.4,.03,.135],[.17,3.28,-.06,.105],[.05,4.12,-.02,.067],[.39,4.96,-.13,.018]];
  wood(trunk,5,data);
  const canopy=(x,y,z,w,h,color)=>{
    const geo=new T.IcosahedronGeometry(1,0), a=geo.attributes.position;
    for(let j=0;j<a.count;j++) {
      const px=a.getX(j), py=a.getY(j), pz=a.getZ(j);
      a.setXYZ(j,px*w,py*h+.13*Math.sin(px*4+pz*7),pz*w*.85);
    }
    geo.computeVertexNormals();
    const m=new T.Mesh(geo,mat(pine?'pine':'leaves',color,{side:'double'}));
    m.position.set(x,y,z);m.rotation.y=y*3;g.add(m);
  };
  if(cedar){
    for(let j=0;j<5;j++){
      const tree=new T.Mesh(new T.ConeGeometry(1.48-.24*j,2.65,7),mat('pine',j%2?0xe0ffdb:0xffffff));
      tree.position.y=2.95+.82*j;tree.rotation.y=j*.63;g.add(tree);
    }
  } else {
    for(let j=0;j<6;j++){
      const a=j*2.39, c=Math.cos(a),s=Math.sin(a),[x,y,z]=trunk[2+Math.floor(j/2)];
      const l=(dry?1.12:1.75)-j*.085, rise=.6+j*.11;
      const tip=[x+c*l,y+rise,z+s*l,.012];
      wood([[x,y,z,.105-j*.008],[x+c*l*.66,y+.28,z+s*l*.66,.062],tip],3,data);
      if(!dry) canopy(...tip.slice(0,3),pine?1.35:1.45,pine?.41:.87,pine?(j%2?0xffffff:0xe9ffbd):(j%2?0xffce73:0xff9a59));
    }
    if(!dry) canopy(.25,4.97,0,1.29,pine?.49:.9,pine?0xffffff:0xffda73);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(data.p,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(data.uv,2));
  geo.setIndex(data.ix);geo.computeVertexNormals();
  g.add(new T.Mesh(geo,mat('bark',dry?0x918679:0xffffff,{side:'double'})));
  g.traverse(o=>{ if(o.geometry) o.geometry.userData.shared=true; });
  g.userData.prop=id;cache.set(id,g);return g.clone();
}
