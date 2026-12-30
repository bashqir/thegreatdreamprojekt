// Один профиль для рендера, коллизии и посадки объектов в редакторе и игре.
import * as T from 'three';
import {mat} from './ps1.js';

const clamp=x=>Math.min(1,Math.max(0,x));
const smooth=x=>x*x*(3-2*x);
export function addRelief(B,it,x,z,r){
  const a=r*Math.PI/180;
  (B.relief ||= []).push({x,z,c:Math.cos(a),s:Math.sin(a),w:it.w/2,d:it.d/2,
    rise:it.rise??-2,rim:Math.max(.15,it.rim??3),trail:!!it.trail});
}
function inset(p,x,z){
  const dx=x-p.x,dz=z-p.z;
  const u=Math.abs(dx*p.c-dz*p.s),v=Math.abs(dx*p.s+dz*p.c);
  if(p.trail)return Math.min(p.w-u,p.d-v);
  if(u>p.w||v>p.d)return -1;
  const a=u/p.w,b=v/p.d;
  return (1-Math.sqrt(Math.sqrt(a**4+b**4)))*Math.min(p.w,p.d);
}

export function trunkPose(height,x,z,yaw,scale){
  const half=3.65*scale,dx=half*Math.cos(yaw),dz=-half*Math.sin(yaw);
  const a=height(x-dx,z-dz), b=height(x+dx,z+dz);
  return {y:(a+b)*.5-.14*scale,tilt:Math.atan2(b-a,2*half)};
}

// Sample the playable grid at its original resolution. Beyond the near field,
// add rows at terrain features instead of stretching the finished hills.
function axis(half,near,margin,density,edits,key){
  const limit=half+margin;
  const n=Math.min(360,Math.ceil(near*density));
  const points=[-limit,limit];
  for(let i=0;i<=n;i++){
    const x=i*(2*near/n)-near;
    if(Math.abs(x)<=limit)points.push(x);
  }
  for(const sign of [-1,1]){
    for(let d=near+10;d<limit;d+=10)points.push(sign*d);
    if(limit<=near)continue;
    for(const p of edits){
      const center=sign*p[key],a=Math.abs(p.c),b=Math.abs(p.s);
      const radius=key==='x'?p.w*a+p.d*b:p.w*b+p.d*a;
      if(center+radius<near||center-radius>limit)continue;
      const lo=Math.max(near,center-radius),hi=Math.min(limit,center+radius);
      const count=Math.max(2,Math.min(16,Math.ceil((hi-lo)/1.5)));
      for(let j=0;j<=count;j++)points.push(sign*(lo+(hi-lo)*j/count));
      for(const d of [center,center-radius+p.rim,center+radius-p.rim])
        if(d>lo&&d<hi)points.push(sign*d);
    }
  }
  points.sort((a,b)=>a-b);
  const out=[];
  for(const x of points)if(!out.length||x-out[out.length-1]>.005)out.push(x);
  out[out.length-1]=limit;
  return out;
}
function cellAt(axis,x){
  let a=0,b=axis.length-1;
  while(b-a>1){const mid=(a+b)>>1;if(axis[mid]<=x)a=mid;else b=mid;}
  return a;
}
export function buildRelief(B,exits=[]){
  const c=B.channel, edits=B.relief||[], cuts=edits.filter(p=>!p.trail), paths=edits.filter(p=>p.trail);
  const hw=Math.max(B.hw+15,c?(c.horiz?c.length/2:Math.abs(c.off)+c.half+c.bank+6):0);
  const hd=Math.max(B.hd+15,c?(!c.horiz?c.length/2:Math.abs(c.off)+c.half+c.bank+6):0);
  const density=paths.length ? 6 : 4;
  const margin=B.horizon??15;
  const xs=axis(B.hw,hw,Math.max(margin,hw-B.hw>15?hw-B.hw:0),density,edits,'x');
  const zs=axis(B.hd,hd,Math.max(margin,hd-B.hd>15?hd-B.hd:0),density,edits,'z');
  const nx=xs.length-1,nz=zs.length-1,stride=nx+1;
  const pos=new Float32Array(stride*(nz+1)*3),uv=new Float32Array(stride*(nz+1)*2);
  const depth=new Float32Array(stride*(nz+1));
  const groups=[[],[],[],[]],wet=[],faces=[];
  // Режем пограничные треугольники по контуру тропы, не меняя высоту и физику.
  const mask=new Float32Array(depth.length), splitPos=[],splitUV=[];
  function divide(a,b,f){
    const tri=[a,b,f], parts=[[],[]];
    for(let i=0;i<3;i++){
      const v=tri[i],w=tri[(i+1)%3],side=Number(mask[v]>0);
      parts[side].push(v);
      if(side===Number(mask[w]>0))continue;
      const t=mask[v]/(mask[v]-mask[w]), id=depth.length+splitPos.length/3;
      for(let j=0;j<3;j++)splitPos.push(pos[v*3+j]+(pos[w*3+j]-pos[v*3+j])*t);
      for(let j=0;j<2;j++)splitUV.push(uv[v*2+j]+(uv[w*2+j]-uv[v*2+j])*t);
      parts[0].push(id);parts[1].push(id);
    }
    parts.forEach((p,i)=>{for(let j=2;j<p.length;j++)groups[i].push(p[0],p[j-1],p[j]);});
  }
  for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
    const x=xs[i],z=zs[j],k=j*stride+i;
    let h=0;
    for(const p of cuts){
      const m=inset(p,x,z);
      if(m>0)h+=p.rise*smooth(clamp(m/Math.min(p.rim,p.w,p.d)));
    }
    // Стыки с соседними комнатами оставляем ровными.
    if(h)for(const e of exits){
      const along=e.side%2?z-e.z:x-e.x;
      const across=e.side%2?x-e.x:z-e.z;
      const gap=Math.max(Math.abs(across)-1,Math.abs(along)-e.w/2-1);
      h*=smooth(clamp(gap/2));
    }
    let dist=c?c.distance(x,z):999;
    if(c?.ford){
      const u=c.horiz?x:z;
      dist+=.19*Math.sin(u*1.35)+.12*Math.cos(u*2.7)+.09*Math.sin(x*2+z);
    }
    let inside=-1000;
    for(const p of paths)inside=Math.max(inside,inset(p,x,z));
    mask[k]=inside+.09*Math.sin(2.4*x+z)+.065*Math.cos(z*3.1-x);
    if(c){
      const side=c.horiz?z-c.center(x):x-c.center(z);
      const steep=c.cliff&&(c.cliff===2||c.cliff===Math.sign(side));
      const bed=c.ford ? .21 : .38;
      const river=steep?(dist>0?0:c.waterY-bed):dist<0?c.waterY+Math.max(-bed,dist*.5):c.waterY*clamp(1-dist/c.bank);
      h=river+h*smooth(clamp((dist-c.bank)/3));
    }
    pos.set([x,h,z],3*k);uv.set([x/2,z/2],2*k);depth[k]=dist;
    if(!i||!j)continue;
    const a=k-stride-1,b=k-1,f=k-stride;
    const tri=[a,b,f,f,b,k];
    const dx=x-xs[i-1],dz=z-zs[j-1];
    if(x<=hw+.001&&xs[i-1]>=-hw-.001&&z<=hd+.001&&zs[j-1]>=-hd-.001)faces.push(...tri);
    const near=Math.min(depth[a],depth[b],depth[f],dist);
    const slope=Math.max(Math.abs(h-pos[3*b+1])/dx,Math.abs(h-pos[3*f+1])/dz);
    if(slope>1.19 && Math.abs(x)<B.hw && Math.abs(z)<B.hd){
      const [ix,iz]=B.ci(x-dx/2,z-dz/2);
      B.block[ix+iz*B.gx]=1;
    }
    const ground=near<-.15?2:slope>.85?3:near<(c?.bank||0)?1:0;
    if(ground||Math.max(mask[a],mask[b],mask[f],mask[k])<=0)groups[ground].push(...tri);
    else if(Math.min(mask[a],mask[b],mask[f],mask[k])>0)groups[1].push(...tri);
    else {divide(a,b,f);divide(f,b,k);}
    if(near<.1)wet.push(...tri);
  }
  B.riverMesh=[pos,new Uint32Array(faces)];
  function joined(base,extra){
    if(!extra.length)return base;
    const all=new Float32Array(base.length+extra.length);
    all.set(base);all.set(extra,base.length);return all;
  }
  const renderPos=joined(pos,splitPos),renderUV=joined(uv,splitUV);
  function grid(indices,water=false){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(renderPos,3));
    g.setAttribute('uv',new T.BufferAttribute(renderUV,2));
    g.setIndex(indices);
    const m=g.toNonIndexed();
    m.userData.horizon=true;
    if(water)m.attributes.position.array.forEach((v,i,a)=>{if(i%3===1)a[i]=c.waterY;});
    m.computeVertexNormals();
    return m;
  }
  groups.forEach((g,i)=>{if(g.length)B.addStatic(grid(g),mat([B.floorTex,'dirt','mud','rock'][i],0xffffff,{ground:true}));});
  if(c)c.surface=grid(wet,true);
  // Барицентрическая высота по той же диагонали, что у Rapier.
  B.heightAt=(x,z)=>{
    if(x<xs[0]||x>xs[nx]||z<zs[0]||z>zs[nz])return 0;
    const i=cellAt(xs,x),j=cellAt(zs,z);
    const a=3*(j*stride+i)+1,s=(x-xs[i])/(xs[i+1]-xs[i]),t=(z-zs[j])/(zs[j+1]-zs[j]);
    const h0=pos[a],hx=pos[a+3],hz=pos[a+3*stride],h1=pos[a+3*stride+3];
    return s+t<=1?h0*(1-s-t)+hx*s+hz*t:h1*(s+t-1)+hx*(1-t)+hz*(1-s);
  };
  for(const p of B.props){
    if(p.o.on||p.def.ceil||p.def.hang)continue;
    if(p.id==='fallen_sugi'){
      const pose=trunkPose(B.heightAt,p.x,p.z,p.rot,p.s);
      p.y+=pose.y; p.tilt=pose.tilt;
    }else p.y+=B.heightAt(p.x,p.z);
  }
  for(const q of B.floorPatches||[])q.relief=true;
}
