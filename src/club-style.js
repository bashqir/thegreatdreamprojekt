import * as T from 'three';
import { makeRng } from './util.js';
import { paintTop, styleTop } from './club-top.js';
import { paintPants, stylePants } from './club-pants.js';
import { paintFace, paintCivilianFace, styleFace } from './club-face.js';
import { paintHair, styleHair, maleEars, SHAG } from './club-hair.js';

// 10 columns of clothes and hair, then the original skin and six portraits.
const kits=new WeakMap(), cols=15, rows=9;
// 78..93 occupy the lower right, 94..95 fill the last two slots on row 7.
const tileX=n=>n>=96?n-96:n<78?n%10:n>=94?n-86:10+(n-78)%4;
const tileY=n=>n>=96?8:n<78?Math.floor(n/10):n>=94?7:4+Math.floor((n-78)/4);

function everyday(ctx,n){
  const [ink,cloth,edge,trim]=[
    ['#141521','#292b39','#414351','#948985'],
    ['#17202b','#304052','#4b5c6e','#a2ada7'],
    ['#271b23','#513039','#744954','#c4a695'],
    ['#191e20','#343f3b','#4d5c51','#a09878'],
    ['#302933','#665966','#887783','#c3b4b1'],
    ['#29252b','#4d4443','#645a54','#b4a694']
  ][n%6];
  const box=(c,x,y,w,h)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
  box(cloth,0,0,128,128);
  if(n<90){
    box(ink,0,0,128,10);box(edge,0,10,128,2);
    for(const x of [0,78,88,122])box(ink,x,0,6,112);
    if(n%2){box(ink,43,0,3,111);box(edge,43,0,1,111);box(trim,43,16,2,6);}
    if(n%3===0){box(edge,51,34,13,12);box(ink,51,36,13,1);box(trim,59,34,3,2);}
    box(ink,0,91,128,20);box(edge,0,91,128,2);
    if(n%3===1)for(const y of [62,67])box(edge,88,y,40,2);
    [ink,cloth,edge,trim,edge].forEach((c,i)=>box(c,24*i,112,24,16));
  }else for(const x of [0,64]){
    box(ink,x,0,64,12);box(edge,x,12,64,2);box(edge,x+32,14,2,86);
    if(n%2){box(ink,x+24,22,17,19);box(cloth,x+25,24,15,16);box(edge,x+24,22,17,4);}
    box(ink,x,97,64,31);box(edge,x,98,64,2);
    for(let y=103;y<118;y+=4)box(cloth,x+8,y,16,2);
    box(edge,x,122,64,3);
  }
}
// Request prints only on the first club visit. Both skeletons share the same sources.
let prints;
function loadPrints(){
  return prints ??= Promise.all(['tops','pants'].map(async part=>{
    const img=new Image();
    img.src='assets/atlas/insomnia-'+part+'.webp';
    try{
      await img.decode();
      const c=document.createElement('canvas');
      c.width=c.height=384;
      const ctx=c.getContext('2d');
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(img,0,0,384,384);
      return c;
    }catch(e){console.warn('Insomnia',part,e);return null;}
  }));
}
// Front and back share one material. Screen-blend the print so the black
// background disappears into the cloth instead of leaving a square patch.
function embroidered(ctx,n,print){
  const k=n%6,back=n>=102;
  everyday(ctx,84+k);
  if(!print)return;
  ctx.save();
  ctx.globalCompositeOperation='screen';
  ctx.imageSmoothingEnabled=true;
  const stamp=(x,y,size,alpha)=>{
    ctx.globalAlpha=alpha;
    ctx.drawImage(print,((k+2)%6)*64+2,k*64+2,60,60,x,y,size,size);
  };
  if(back){
    if(k%2===0)stamp(16,16,56,.66);
  }else if(k===3)stamp(96,36,24,.76);
  else if(k%2)stamp(23,18,42,.73);
  else stamp(48,18,22,.86);
  ctx.restore();
}
function atlas(src,luna){
  const c=document.createElement('canvas'),tile=document.createElement('canvas');
  c.width=cols*128;c.height=rows*128;tile.width=tile.height=128;
  const g=c.getContext('2d'),ctx=tile.getContext('2d');
  g.drawImage(src.image,1280,0,512,512);
  function draw(images=[],count=luna?108:111){
    for(let n=0;n<count;n++){
      ctx.save();ctx.clearRect(0,0,128,128);ctx.imageSmoothingEnabled=false;
      const paint=n<36?paintTop:n<72?paintPants:n<78?paintHair:paintFace;
      if(n>=108)paintCivilianFace(ctx,false,n-108,src.image);
      else if(n>=96)embroidered(ctx,n,images[0]);
      else if(n>=84)everyday(ctx,n);
      else paint(ctx,luna,n>=78?n-78:Math.floor(n/6)%6,n%6,src.image,images[n<36?0:1]);
      ctx.restore();
      g.drawImage(tile,tileX(n)*128,tileY(n)*128);
    }
  }
  draw();
  const map=new T.CanvasTexture(c);

  map.flipY=false;map.colorSpace=src.colorSpace;
  map.generateMipmaps=false;map.minFilter=map.magFilter=T.NearestFilter;
  return {map,load(){loadPrints().then(images=>{draw(images);map.needsUpdate=true;});}};
}
const fields={position:3,normal:3,skinWeight:4,skinIndex:4,uv:2};
function buffers(n){
  const out={};
  for(const [key,size] of Object.entries(fields))
    out[key]=key==='skinIndex'?new Uint16Array(n*size):new Float32Array(n*size);
  return out;
}

// Tailor each cut once per skeleton. Keep UV seams and flat normals intact.
function cut(src,luna,part,style){
  const geo=src.toNonIndexed(),p=geo.attributes.position;
  const ids=[],hidden=new Set(),mapped=new Set();
  for(let i=0;i<p.count;i+=3){
    const f=i/3;
    const owner=f<168?3:f>=(luna?764:1448)?2:
      (p.getY(i)+p.getY(i+1)+p.getY(i+2))/3<.84?1:0;
    if(owner===part)ids.push(i);
  }
  const fn=[styleTop,stylePants,styleHair,styleFace][part];
  const extra=style===6?null:fn(geo,luna,style,(i,u,v)=>{
    mapped.add(i);geo.attributes.uv.setXY(i,u,v);
  },f=>hidden.add(f));
  return packCut(extra,{geo,ids,hidden,mapped,luna,part});
}

function packCut(extra,{geo,ids=[],hidden,mapped,luna,part}={}){
  const indices=[],unique=new Map(),vertices=[];
  function append(a,i,local,back=false){
    const data=[];
    for(const [key,size] of Object.entries(fields)){
      const attr=a[key];
      for(let j=0;j<size;j++)data.push(attr.array[i*size+j]);
    }
    const key=back+ (local?'l':'s')+data.join(',');
    let n=unique.get(key);
    if(n===undefined){
      n=vertices.length;unique.set(key,n);vertices.push({data,local,back});
    }
    indices.push(n);
  }
  for(const i of ids){
    const f=i/3;
    if(hidden.has(f))continue;
    const p=geo.attributes.position;
    const back=part===0 && (luna?f>=342&&f<418:f>=194&&f<294)
      && p.getZ(i)+p.getZ(i+1)+p.getZ(i+2)<0;
    for(let j=i;j<i+3;j++)append(geo.attributes,j,mapped.has(j),back);
  }
  if(extra?.isBufferGeometry)for(let i=0;i<extra.attributes.position.count;i++)append(extra.attributes,i,true);
  const count=vertices.length,attrs=buffers(count),local=[],rear=[];
  for(let i=0;i<count;i++){
    const v=vertices[i];let k=0;
    for(const [key,size] of Object.entries(fields))
      for(let j=0;j<size;j++)attrs[key][i*size+j]=v.data[k++];
    if(v.back)rear.push(i*2);
    if(v.local)local.push(i*2);
    else {attrs.uv[i*2]=10+4*attrs.uv[i*2];attrs.uv[i*2+1]*=4;}
  }
  return {attrs,count,local,rear,indices:new Uint16Array(indices)};
}

function assemble(parts,tiles){
  const geo=new T.BufferGeometry(),attrs=buffers(parts.reduce((n,p)=>n+p.count,0));
  const index=new Uint16Array(parts.reduce((n,p)=>n+p.indices.length,0));
  let start=0,next=0;
  parts.forEach(({attrs:a,count,local,rear,indices},i)=>{
    for(const key in fields)attrs[key].set(a[key],start*fields[key]);
    const tile=tiles[i],x=tileX(tile),y=tileY(tile);
    for(const j of local){
      attrs.uv[start*2+j]+=x;attrs.uv[start*2+j+1]+=y;
    }
    if(i===0&&tile>=96)for(const j of rear)attrs.uv[start*2+j]+=6;
    for(const j of indices)index[next++]=start+j;
    start+=count;
  });
  for(let i=0;i<attrs.uv.length;i+=2){attrs.uv[i]/=cols;attrs.uv[i+1]/=rows;}
  for(const key in fields)geo.setAttribute(key,new T.BufferAttribute(attrs[key],fields[key]));
  geo.setIndex(new T.BufferAttribute(index,1));geo.name='Insomnia';
  return geo;
}

export function dressGuest(rig,model,seed,merchant=false){
  if(model!=='Luna'&&model!=='Gvozd')return false;
  const luna=model==='Luna',mesh=rig.root.getObjectByProperty('isSkinnedMesh',true);
  const src=mesh?.geometry;
  if(src?.index?.count!==(luna?2997:4866)||!mesh.material.map?.image)return false;
  let kit=kits.get(src);
  if(!kit){
    kit={...atlas(mesh.material.map,luna),cuts:[[],[],[],[]]};
    kits.set(src,kit);
  }
  if(!merchant && kit.load){kit.load();kit.load=null;}
  const rng=makeRng(seed),roll=()=>Math.floor(rng()*6);
  const styles=[roll(),roll(),roll(),roll()];
  const tiles=[styles[0]*6+roll(),36+styles[1]*6+roll(),72+roll(),78+styles[3]];
  // Originals use the source UVs. Keep strong colours to one accent per outfit.
  const accent=rng();
  if(accent>.18)tiles[0]=(accent>.52?96:84)+roll();
  if(accent<=.18||accent>.29)tiles[1]=90+roll();
  if(rng()<.48 && luna)styles[2]=6;
  else if(accent<.29||rng()<.78)tiles[2]=[72,75,76,77][Math.floor(rng()*4)];
  if(rng()<.92)styles[3]=6;
  if(merchant){
    // Work clothes, no masks. The printed designs stay exclusive to the club.
    styles[3]=6;
    tiles[0]=84+roll();tiles[1]=90+roll();
    tiles[2]=[72,75,76,77][Math.floor(rng()*4)];
  }
  if(!luna){
    styles[3]=tiles[3]-78;
    if(rng()<.15)tiles[3]=108+Math.floor(rng()*3);
    if(rng()<1/7){
      styles[2]=SHAG;
      if(rng()<.5)tiles[2]=77;
    }
  }
  const parts=styles.map((s,i)=>kit.cuts[i][s]??=cut(src,luna,i,s));
  if(!luna && styles[2]!==SHAG){
    parts.push(kit.ears??=packCut(maleEars(src.toNonIndexed())));
    tiles.push(tiles[3]);
  }
  mesh.geometry=assemble(parts,tiles);
  mesh.material.map=kit.map;
  return true;
}
