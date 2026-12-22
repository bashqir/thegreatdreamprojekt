import * as T from 'three';
import { mat } from './ps1.js';
import { makeRng } from './util.js';

const trim={noCol:true,noNav:true};
function girder(B,a,b,r,color) {
  const d=b.clone().sub(a);
  const g=new T.BoxGeometry(r,d.length(),r);
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.normalize()));
  g.translate((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2);
  B.addStatic(g,mat('metal',color));
}

// Стрела за периметром, над площадкой лебёдка и противовес.
export function crane(B) {
  const x=-B.hw-4,z=-B.hd-2, ochre=0xc58a38;
  const point=(u,y,v)=>new T.Vector3(x+u,y,z+v);
  const box=(u,y,v,w,h,d,c,tex='metal')=>B.solidBox(x+u,y,z+v,w,h,d,tex,c,trim);
  for(const s of [-1,1]){
    for(const k of [-1,1]) box(s,8,k,.2,16,.2,ochre);
    for(let i=0;i<8;i++){
      const a=i%2?1:-1;
      girder(B,point(s,i*2,a),point(s,i*2+2,-a),.12,ochre);
      girder(B,point(a,i*2,s),point(-a,i*2+2,s),.12,ochre);
    }
    for(const y of [15,16]) box(5,y,s*.55,24,.13,.13,ochre);
    for(let j=-7;j<17;j++) girder(B,point(j,15+Math.abs(j%2),s*.55),point(j+1,16-Math.abs(j%2),s*.55),.09,ochre);
    girder(B,point(0,19,0),point(s>0?16:-6,16,s*.5),.065,0x444040);
  }
  box(0,17.5,0,.32,3,.32,ochre);box(-5.5,14.4,0,2.5,1.3,1.8,0x918a7f,'concrete');
  box(2,14,0,2,1.9,1.6,ochre);box(2,14.3,.82,1.8,.85,.06,0x294457,'glass');
  box(12,11,0,.065,8,.065,0x373132);box(12,7,0,.8,.55,.5,0xffffff,'hazard');
}

const glazing = new T.MeshBasicMaterial({ color:0x97ccdf, transparent:true, opacity:.095,
  side:T.DoubleSide, depthWrite:false, fog:false });
let facade;
// Мелкие окна в общей пиксельной текстуре. Башни и крыши дают параллакс.
function cityMaterial() {
  if (facade) return facade;
  const canvas=document.createElement('canvas'), rng=makeRng(2050);
  canvas.width=64; canvas.height=128;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#192033'; ctx.fillRect(0,0,64,128);
  for(let y=0;y<128;y+=8) {
    const lit=rng()<.28;
    ctx.fillStyle='#31394b';ctx.fillRect(0,y,64,1);
    for(let x=0;x<64;x+=8) {
      ctx.fillStyle=rng() < (lit ? .62 : .12) ? (rng()<.35?'#efb687':'#8fc3d2') : '#292f43';
      ctx.fillRect(x+1,y+2,6,4);
      ctx.fillStyle='#161c2b';ctx.fillRect(x+4,y+2,1,4);
    }
  }
  const map=new T.CanvasTexture(canvas);
  map.magFilter=T.NearestFilter;map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;
  return facade=new T.MeshBasicMaterial({map,vertexColors:true,fog:false});
}
const roof = new T.MeshBasicMaterial({color:0x25283a,vertexColors:true,fog:false});
const beacon = new T.MeshBasicMaterial({color:0xff614e,vertexColors:true,fog:false});
function officeCity(B,s,at) {
  const rng=makeRng(2050+s), offset=((s%2?B.cell.y:B.cell.x)-5)*18;
  for(let row=0;row<2;row++) for(let i=-6;i<=6;i++) {
    const u=i*16+row*8-offset, dist=21+row*28+rng()*7;
    const w=8+rng()*5, top=-16+rng()*(row?37:25);
    if(Math.abs(u)>68) continue;
    const [x,z]=at(u,-dist), h=top+48;
    const g=new T.BoxGeometry(w,h,w), uv=g.attributes.uv;
    for(let j=0;j<uv.count;j++) {
      if(Math.abs(g.attributes.normal.getY(j))>.5) uv.setXY(j,0,0);
      else uv.setXY(j,uv.getX(j)*w/14,uv.getY(j)*h/32);
    }
    const colors=[];
    for(let j=0;j<uv.count;j++) {
      const k=(row ? .6 : 1)*(g.attributes.normal.getX(j) ? .56 : 1);
      colors.push(k,k,k);
    }
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    B.addStatic(g.translate(x,top-h/2,z),cityMaterial());
    B.addStatic(new T.BoxGeometry(w*.55,1.3,w*.42).translate(x,top+.65,z),roof);
    if(rng()<.38) {
      B.addStatic(new T.BoxGeometry(.16,4,.16).translate(x,top+3,z),roof);
      B.addStatic(new T.BoxGeometry(.34,.34,.34).translate(x,top+5,z),beacon);
    }
  }
}

export function officeGlass(B,s) {
  const len=s%2?B.d:B.w, w=len-1.5, h=B.H-1.05, y=.68+h/2;
  if(w<3 || h<1) return false;
  const dir=[-1,1,1,-1][s], at=(u,depth)=>s%2?[dir*(B.hw-depth),u]:[u,dir*(B.hd-depth)];
  function section(u,cy,a,b,t,depth,wall=false){
    const [px,pz]=at(u,depth);
    B.solidBox(px,cy,pz,s%2?t:a,b,s%2?a:t,wall?B.wallTex:'metal_dark',
      wall?(B.wallCol??0xffffff):0x484248,{noNav:true});
  }
  // Непрерывная коллизия фасада. Видимая стена только вокруг проёма.
  const [cx,cz]=at(0,-.2);
  (B.guardCols ||= []).push([cx,B.H/2,cz,s%2?.2:len/2+.4,B.H/2,s%2?len/2+.4:.2]);
  for(const k of [-1,1]) section(k*(w/2+.575),B.H/2,1.15,B.H,.4,-.2,true);
  // Нахлёст вдоль потолка и пола закрывает щели от округления вершин PS1.
  section(0,B.H-.035,len+.18,.11,.24,.025);
  section(0,.035,len+.18,.11,.24,.025);
  section(0,.34,w,.68,.4,-.2,true);
  section(0,B.H-.185,w,.37,.4,-.2,true);
  const n=Math.ceil(w/2.5),span=w/n;
  for(let i=0;i<n;i++){
    const [x,z]=at((i+.5)*span-w/2,-.09), key=s+'_'+i;
    const mesh=new T.Mesh(new T.PlaneGeometry(span,h),glazing);
    mesh.position.set(x,y,z);
    if(s%2)mesh.rotation.y=Math.PI/2;
    mesh.name='officeGlass';B.group.add(mesh);
    const normal=new T.Vector3(s%2?-dir:0,0,s%2?0:-dir);
    const broken=!!B.cell.state?.brokenPanes?.[key];
    mesh.visible=!broken;
    (B.panes ||= []).push({glass:true,key,mesh,normal,center:mesh.position,span,h,broken,
      box:[x,y,z,s%2?.025:span/2-.04,h/2,s%2?span/2-.04:.025]});
  }
  for(let i=0;i<=n;i++)section(w*(i/n-.5),y,.085,h+.07,.18,-.045);
  section(0,.64,w+.18,.12,.52,-.1);
  section(0,y+h/2,w+.1,.12,.23,-.055);
  // Поперечину убрали, чтобы между стойками оставался цельный проём.
  officeCity(B,s,at);
  return true;
}

// Неровная кромка плиты, выкрашенный бетон и оголённая арматура.
export function fracture(B,x,z,ry) {
  if(!B.free(x,z,ry?.5:3,ry?3:.5,.2))return;
  const line=[[-1.5,0],[-1.5,2.85],[-1.18,2.7],[-.98,2.79],[-.8,2.17],[-.51,2.04],[-.26,1.26],[.18,1.54],[.49,1.26],[.64,.8],[1.04,.91],[1.5,.51],[1.5,0]];
  const shape=new T.Shape(line.map(([a,b])=>new T.Vector2(a,b)));
  const panel=new T.ExtrudeGeometry(shape,{depth:.38,bevelSegments:1,bevelSize:.042,bevelThickness:.04});
  panel.translate(0,0,-.19);panel.rotateY(ry);panel.translate(x,0,z);
  B.addStatic(panel,mat('concrete',0xb3a99b));
  for(let i=0;i<6;i++){
    const u=-1.25+i*.5, h=[2.65,2.05,1.24,1.34,.83,.62][i];
    const pt=(a,b,c)=>new T.Vector3(x+(ry?c:a),b,z+(ry?-a:c));
    girder(B,pt(u,h-.25,0),pt(u+.1,h+.38,.08),.035,0x86482e);
    const [px,pz]=[ry?x:x+u,ry?z-u:z];
    B.solidBox(px,h/2,pz,.5,h,.5,null,0xffffff,{hide:true});
  }
}

// Разрыв перекрытия. Край и центр остаются проходимыми при любом состоянии плит.
export function skySpan(B) {
  B.floorTex='concrete'; B.below=15; B.belowTex='asphalt';
  if(B.w<14 || B.d<13) return;
  const gap=4, side=(B.d-gap)/2;
  for(const s of [-1,1]){
    B.deck(0,s*(side+gap)/2,B.w,side);
    B.deck(s*(B.hw-1.5),0,3,gap);
    fracture(B,s*(B.hw-3),s*(B.hd-2),0);
    B.put('rebar',s*2.5,-s*(B.hd-2),0);
    B.put('cblock',s*3,-s*(B.hd-3.5),0);
  }
  B.deck(0,0,3,gap);
  for(let j=-1;j<=1;j++){
    B.solidBox(j,.02,0,.96,.04,4.4,'metal_dark',0xb09b80,trim);
    B.solidBox(j,-.41,0,.18,.82,4,'metal',0x81422b,trim);
    B.solidBox(j,-.82,0,.94,.13,4,'metal_dark',0x9a5341,trim);
  }
  for(const k of [-1,1]) {
    const x=k*3;
    B.solidBox(x,.012,k*2.15,2,.022,.28,'hazard',0xdbbe83,trim);
    (B.weakFloors ||= []).push({x,z:0,w:2,d:4});
    B.solidBox(0,-.38,k*2.07,B.w,.72,.14,'concrete_dark',0x958578,trim);
    B.solidBox(k*(B.hw-2),-7,1,1.3,14,1.3,'concrete',0x837d75,trim);
  }
  B.rect(0,0,B.w,4.5,k=>{B.occ[k]=2;});
}
