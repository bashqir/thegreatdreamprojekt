import * as T from 'three';
import {mat} from './ps1.js';
import {W} from './state.js';

// Локальные координаты вдоль и поперёк основного русла.
export function riverPaths(B,c,flow,fork){
  const reach=c.horiz?B.hw:B.hd, cross=c.horiz?B.hd:B.hw;
  c.flow=c.falls?-Math.sign(c.falls):(+flow<0?-1:1);
  c.fork=Math.sign(+fork||0);
  const point=(u,v)=>new T.Vector3(c.horiz?u:v,c.waterY,c.horiz?v:u);
  const main=u=>point(u,c.center(u));
  c.paths=[{len:2*reach,at:t=>main((2*t-1)*reach*c.flow)}];
  c.distance=(x,z)=>Math.abs((c.horiz?z:x)-c.center(c.horiz?x:z))-c.half;
  if(!c.fork)return;
  const span=cross-c.fork*c.off;
  if(span<=0){c.fork=0;return;}
  const width=Math.min(c.half,Math.max(1.2,reach*.18));
  const split=c.flow*Math.min(reach*.36,4.5);
  const start=c.center(split);
  const len=cross-c.fork*start;
  const axis=v=>{
    const f=Math.max(0,Math.min(1,c.fork*(v-start)/Math.max(.5,len-1)));
    return split+c.flow*Math.min(2,len*.21)*Math.sin(f*Math.PI)**2;
  };
  c.branchOff=split;
  c.branchHalf=width;
  c.paths.push({len,at:t=>{const v=start+c.fork*t*len;return point(axis(v),v);}});
  const base=c.distance;
  c.distance=(x,z)=>{
    const u=c.horiz?x:z,v=c.horiz?z:x;
    return Math.min(base(x,z),Math.hypot(u-axis(v),Math.min(0,c.fork*(v-start)))-width);
  };
}

// Одна сетка на слиянии, без наложения двух плоскостей воды.
export function forkTerrain(B){
  const c=B.channel, half=c.length/2, cross=(c.horiz?B.hd:B.hw)+15;
  const lo=Math.min(-cross,c.off-c.half-c.bank-8),hi=Math.max(cross,c.off+c.half+c.bank+8);
  const nx=Math.min(240,Math.ceil(half*2/.45)),nz=Math.min(240,Math.ceil((hi-lo)/.45));
  const vertices=[],uv=[],faces=[],groups=[[],[],[]],wet=[],depth=[];
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
    const u=(i/nx*2-1)*half,v=lo+(hi-lo)*j/nz;
    const x=c.horiz?u:v,z=c.horiz?v:u,d=c.distance(x,z);
    const steep=c.cliff===2||c.cliff===Math.sign(v-c.center(u));
    const h=steep&&c.cliff ? (d>0?0:c.waterY-.38) : d<0 ? c.waterY+Math.max(-.38,d*.5) : c.waterY*Math.max(0,1-d/c.bank);
    vertices.push(x,h,z);uv.push(x/2,z/2);depth.push(d);
    if(!i||!j)continue;
    const a=j*(nx+1)+i,b=a-1,f=a-nx-1,g=f-1;
    const tri=c.horiz?[g,b,f,f,b,a]:[g,f,b,f,a,b];
    faces.push(...tri);
    const min=Math.min(depth[a],depth[b],depth[f],depth[g]);
    groups[min<-.15?2:min<c.bank?1:0].push(...tri);
    if(min<.1)wet.push(...tri);
  }
  B.riverMesh=[new Float32Array(vertices),new Uint32Array(faces)];
  function geometry(indices,water){
    const g=new T.BufferGeometry(),pos=[],tex=[];
    for(const k of indices){pos.push(vertices[3*k],water?c.waterY:vertices[3*k+1],vertices[3*k+2]);tex.push(uv[k*2],uv[k*2+1]);}
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(tex,2));g.computeVertexNormals();return g;
  }
  groups.forEach((list,i)=>{if(list.length)B.addStatic(B.horizonMesh(geometry(list,false),15,2,true),mat([B.floorTex,'dirt','mud'][i],0xffffff,{ground:true}));});
  c.surface=geometry(wet,true);
  B.floorPatches=(B.floorPatches||[]).filter(p=>c.distance(p.x,p.z)>c.bank+Math.hypot(p.w,p.d)/2);
}

export function riverGuide(parent,c,layer){
  const guide=new T.Group();guide.userData.routeGuide=true;parent.add(guide);
  for(const [index,path] of c.paths.entries()){
    const points=[],n=Math.max(2,Math.ceil(path.len/3));
    for(let i=0;i<n;i++){
      const a=path.at(i/n),b=path.at((i+1)/n),v=b.clone().sub(a).normalize();
      const p=new T.Vector3(v.z,0,-v.x);
      const q=(s,t)=>b.clone().addScaledVector(p,s).addScaledVector(v,-t).toArray();
      const l=b.distanceTo(a),k=Math.min(.57,l*.32);
      points.push(...q(0,0),...q(k,1.5*k),...q(-k,1.5*k));
      points.push(...q(.065,k),...q(-.065,k),...q(.065,l),...q(.065,l),...q(-.065,k),...q(-.065,l));
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));
    const mesh=new T.Mesh(g,new T.MeshBasicMaterial({color:index?0xffcc66:0x42ebff,side:T.DoubleSide,depthTest:false,depthWrite:false,transparent:true,fog:false}));
    mesh.layers.set(layer);mesh.renderOrder=8;guide.add(mesh);
  }
}

export function riverFoam(room,c){
  const n=24, mesh=new T.InstancedMesh(new T.BoxGeometry(.046,.016,.32),mat(null,0xaccfd2,{basic:true}),c.paths.length*n);
  mesh.frustumCulled=false;room.group.add(mesh);
  const marker=new T.Object3D();
  room.flowFoam=time=>{
    for(let i=0;i<mesh.count;i++){
      const branch=i>=n,path=c.paths[branch?1:0];
      const u=(i*.618+time*(1.15+.09*(i%4))/path.len)%1;
      const p=path.at(u),q=path.at(u+.005);
      const yaw=Math.atan2(q.x-p.x,q.z-p.z);
      const shift=Math.sin(i*7.7)*Math.min(2,(branch?c.branchHalf:c.half)*.62);
      marker.position.set(p.x+Math.cos(yaw)*shift,p.y+.026,p.z-Math.sin(yaw)*shift);
      marker.rotation.y=yaw;
      marker.scale.setScalar(Math.min(1,u*12,(1-u)*12)*(.7+.15*(i%4)));
      marker.updateMatrix();mesh.setMatrixAt(i,marker.matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;
  };
  W.hazards.push({update(){},dispose(){mesh.dispose();}});
  room.flowFoam(0);
}
