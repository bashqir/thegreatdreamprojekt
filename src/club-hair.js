import { BufferGeometry, Float32BufferAttribute, Uint16BufferAttribute, Vector3 } from 'three';

// Root, shadow, body, reflected colour, specular stripe.
const dyes = [
  ['#090b1a','#15172e','#29294a','#535c98','#91d8ff'],
  ['#390f35','#89164e','#e72d76','#ff709f','#ffe4cd'],
  ['#09233a','#09536a','#0ba7ac','#42eacc','#d0fff2'],
  ['#18151e','#28232f','#413849','#645568','#978494'],
  ['#24181c','#352326','#573a32','#795044','#af8260'],
  ['#383340','#534e5a','#807985','#b7adae','#e7deda'],
];

export function paintHair(ctx, luna, style, variant, srcImage) {
  const dye = dyes[variant];
  ctx.save();
  function bar(tone,x,y,w,h) {
    ctx.fillStyle = dye[tone];
    ctx.fillRect(x,y,w,Math.min(h,128-y));
  }
  // Two-pixel fibres grouped in broad locks. Broken bands read at a distance.
  bar(0,0,0,128,128);
  for (let x=0; x<128; x+=2) {
    const i=x>>1, noise=(i*37+i*i*13)%31, lane=i%8;
    const shine=34+Math.round(7*Math.cos(x*.098))+noise%5;
    const bright=lane===2 || lane===3 || (i>=44 && i<=47);
    bar(1,x,6+noise%9,2,119);
    if (!lane) continue;
    bar(2,x,15+noise%13,2,95+noise%9);
    if (bright) bar(3,x,23+noise%7,2,64+noise);
    bar(bright?4:3,x,shine,2,5+noise%8);
    if (lane<5) bar(3,x,shine+17,2,2);
    if (lane===2 || lane===6) bar(4,x,86+noise%9,2,4);
    bar(1,x,108+noise%14,2,6);
  }
  ctx.restore();
}

const clamp = x => Math.max(0,Math.min(1,x));
export const SHAG=7; // 6 keeps the original model and its UVs.

// Short, angular rim like the DJ's, with the lobe tucked into the jaw.
export function maleEars(geo){
  const pos=[],uv=[];
  const outline=[[96,1383,28],[111,1392,10],[123,1362,2],[110,1333,15],[100,1330,23],[91,1356,31]];
  for(const s of [-1,1]){
    function tri(a,b,c,shadow=false){
      for(const [x,y,z] of s>0?[a,c,b]:[a,b,c]){
        pos.push(s*x*.001,y*.001,z*.001);
        uv.push((shadow?12.5:4.5)/128,4.5/128);
      }
    }
    const inner=outline.map(([x,y,z])=>[.53*x+54,.53*y+640,.53*z+11]);
    for(let i=0;i<outline.length;i++){
      const j=(i+1)%outline.length;
      tri(outline[i],outline[j],inner[i]);
      tri(inner[i],outline[j],inner[j]);
      tri(inner[i],inner[j],[106,1361,15],i===1||i===2||i===3);
      tri(outline[j],outline[i],[78,1360,0]);
    }
  }
  return headGeometry(geo,1448*3,pos,uv);
}

// Paths use the bind pose in millimetres, +Z towards the face. Each station
// gives the centre and two radii. Keep one transverse axis along the path.
function extensions(geo, root, luna, style) {
  const pos=[], uv=[];
  function emit(p,u,v) {
    pos.push(p.x*.001,p.y*.001,p.z*.001);
    uv.push(.04+.92*u,.04+.92*v);
  }
  function lock(path, n=6, axis=[1,0,0]) {
    const centres=path.map(([x,y,z])=>new Vector3(x,y,z));
    let prev;
    for (let k=0; k<path.length; k++) {
      const dir=centres[Math.min(k+1,path.length-1)].clone()
        .sub(centres[Math.max(0,k-1)]).normalize();
      const b=dir.clone().cross(new Vector3(...axis)).normalize();
      const a=b.clone().cross(dir);
      const ring=[];
      for (let j=0; j<n; j++) {
        const t=2*Math.PI*j/n;
        ring.push(centres[k].clone().addScaledVector(a,path[k][3]*Math.cos(t))
          .addScaledVector(b,path[k][4]*Math.sin(t)));
      }
      if (prev) for (let j=0; j<n; j++) {
        const next=(j+1)%n, u=j/n, w=(j+1)/n;
        const v=(k-1)/(path.length-1), end=k/(path.length-1);
        emit(prev[j],u,v); emit(prev[next],w,v); emit(ring[j],u,end);
        if (path[k][3]) {
          emit(ring[j],u,end); emit(prev[next],w,v); emit(ring[next],w,end);
        }
      }
      prev=ring;
    }
  }
  if (luna) {
    if (style===2) for (const s of [-1,1]) {
      lock([[s*115,1470,-57,35,34],[s*156,1415,-84,44,40],
        [s*177,1270,-104,32,28],[s*154,1150,-147,21,19],[s*181,1090,-160,0,0]]);
    }
    if (style===3) {
      lock([[0,1490,-54,41,36],[0,1576,-113,61,46],[0,1540,-204,69,50],
        [0,1410,-228,44,35],[0,1260,-196,0,0]],8);
    }
    if (style===4) {
      lock([[-70,1460,30,30,32],[-100,1370,57,38,33],
        [-118,1250,95,32,27],[-86,1120,139,0,0]]);
    }
    if (style===5) for (let i=-2; i<=2; i++) {
      const h=Math.abs(i);
      lock([[i*36,1490,-22,27,42],[i*51,1545-h*12,-39,23,36],
        [i*86,1660-h*40,-82,0,0]],5,[0,0,1]);
    }
  } else if(style===SHAG){
    // Uneven bangs skim the brows. The middle part breaks to one side.
    for(const [x,dx,y] of [[-60,-14,1388],[-41,-9,1407],[-22,-10,1394],
      [-5,9,1385],[15,11,1404],[34,6,1396],[52,17,1381]]){
      const curve=x*x*.007;
      lock([[x*.45,1500,30,11,9],[x*.8,1485,87-curve,20,16],
        [x,1440,105-curve,16,10],[x+dx,y,111-curve,0,0]],5);
    }
    for(const s of [-1,1]){
      // Stagger the cheek, temple and nape layers. Keep roots inside the cap.
      for(const [z,x,y,flare] of [[65,89,1310,3],[43,104,1280,-6],
        [19,111,1332,19],[-6,110,1260,-13],[-34,108,1300,11],[-60,93,1245,-5]]){
        lock([[s*x*.55,1492,z*.46,15,12],[s*x*.96,1450,z,29,21],
          [s*x,1376,z+3,24,16],[s*(x+flare),y+s*7,z+8,0,0]],4,[0,0,1]);
      }
      for(let i=0;i<3;i++){
        const x=21+i*30;
        lock([[s*x*.56,1498,-28,14,12],[s*x,1430,-105+i*i*7,33,22],
          [s*x,1334,-104+i*i*7,29,19],[s*(x-13),1218+i*19+s*6,-76+i*i*5,0,0]],4);
      }
      lock([[s*64,1475,19,12,10],[s*107,1432,24,22,17],
        [s*132,1371,32,0,0]],5,[0,0,1]);
      lock([[s*65,1460,-38,11,10],[s*110,1408,-40,24,19],
        [s*134,1350,-66,0,0]],4,[0,0,1]);
    }
  } else {
    // Gvozd: bury roots in the cap and taper along the cheekbone.
    for (const s of [-1,1]) {
      const long=style===3 || style===5;
      lock([[s*72,1475,22,10,9],[s*90,1448,38,19,12],
        [s*98,1423,39,13,8],[s*102,long?1384:1401,32,0,0]],6,[0,0,1]);
    }
    if (style===0) {
      // Short textured crop, broken fringe.
      for (let i=-2; i<=2; i++) {
        const h=Math.abs(i);
        lock([[i*20,1480,43,12,10],[i*26,1464,94-h*h*5,18,11],
          [i*29+10,1436+(i%2)*7,104-h*h*5,0,0]]);
      }
    } else if (style===1) {
      // Low tousled crest, swept back from the forehead.
      for (let i=-2; i<=2; i++) {
        const h=Math.abs(i);
        lock([[i*26,1480,40,16,16],[i*30,1516-h*7,53,24,20],
          [i*34+9,1553-h*16,24+i*7,15,12],[i*36+21,1561-h*18,-19+i*9,0,0]]);
      }
    } else if (style===2) {
      // Brushed-up wave with a low side part.
      for (let i=-1; i<=1; i++) {
        lock([[i*35-9,1465,57,15,11],[i*38-8,1498,84-i*i*9,27,19],
          [i*37+7,1533-i*i*10,62,26,17],[i*31+41,1510-i*i*9,-9,0,0]]);
      }
    } else if (style===3) {
      // Centre part, two overlapping layers on each side.
      for (const s of [-1,1]) {
        lock([[s*18,1487,27,12,11],[s*48,1494,67,26,19],
          [s*80,1450,64,21,14],[s*93,1391,54,0,0]],6,[0,1,1]);
        lock([[s*12,1492,47,10,10],[s*25,1481,95,24,15],
          [s*47,1446,97,18,11],[s*72,1410,84,0,0]]);
      }
    } else if (style===4) {
      // Diagonal fringe, progressively shorter towards the part.
      for (let i=0; i<3; i++) {
        lock([[-48+i*23,1482,31,11,10],[-40+i*26,1489+i*7,84,23,16],
          [-13+i*33,1451+i*8,104-i*i*5,20,11],
          [25+i*32,1408+i*12,108-i*i*13,0,0]],6,[1,1,0]);
      }
    } else if (style===5) {
      // Slicked back, layered at the nape.
      for (let i=-1; i<=1; i++) {
        lock([[i*48,1462,-54,19,16],[i*56,1410,-94+i*i*15,37,25],
          [i*62,1343,-104+i*i*14,28,18],[i*78,1256+i*i*43,-129,0,0]]);
      }
    }
  }
  if (!pos.length) return null;
  return headGeometry(geo,root,pos,uv);
}

function headGeometry(geo,root,pos,uv){
  const joints=[],weights=[];
  const {skinIndex,skinWeight}=geo.attributes;
  // The source cap is rigidly weighted to the head on both models.
  const head = attr => [attr.getX(root),attr.getY(root),attr.getZ(root),attr.getW(root)];
  const ids=head(skinIndex), influence=head(skinWeight);
  for (let i=0; i<pos.length; i+=3) {
    joints.push(...ids);
    weights.push(...influence);
  }
  const out=new BufferGeometry();
  out.setAttribute('position',new Float32BufferAttribute(pos,3));
  out.setAttribute('uv',new Float32BufferAttribute(uv,2));
  out.setAttribute('skinIndex',new Uint16BufferAttribute(joints,4));
  out.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
  out.computeVertexNormals();
  return out;
}

export function styleHair(geo,luna,style,uvMap,hide) {
  const {position:p,uv,normal}=geo.attributes;
  const start=luna?764:1448;
  const a=new Vector3(), b=new Vector3(), c=new Vector3();
  for (let f=start; f<p.count/3; f++) {
    const bun=luna && f>=785 && f<847;
    const fringe=luna && f>=847 && f<871;
    const temple=luna && f>=871 && f<883;
    // Keep only the male scalp. The original quiff and temple blocks
    // are separate islands, followed by clothing accessories.
    if (f>=(luna?883:1506) || (bun && style!==0 && style!==2) ||
        (fringe && style===3) || (temple && style===5)) {
      hide(f);
      continue;
    }
    const first=f*3;
    for (let i=first; i<first+3; i++) {
      let x=p.getX(i), y=p.getY(i), z=p.getZ(i);
      let u=(uv.getX(i)*512-154)/76, v=(uv.getY(i)*512-138)/74;
      if (luna) {
        // Twin buns, bell bob, cable tails, high pony, side sweep, spike crown.
        if (bun && style===2) {
          x*=.94;
          y=1.47+(y-1.47)*.76;
        } else if (fringe) {
          const tip=clamp((1.5-y)/.11);
          y+=tip*[.012,.025,.006,0,.017,.041][style];
          if (style===4) { x-=.047*tip; z+=.012*tip; }
        } else if (temple) {
          const tip=clamp((1.47-y)/.18);
          if (style===1) { x*=1+.34*tip; y-=.054*tip; }
          if (style===3 || style===2) y+=.078*tip;
          if (style===4) y+=x>0?.094*tip:-.07*tip;
        } else if (!bun && style===1) {
          const hem=clamp((1.42-y)/.1);
          x*=1+.31*hem; z*=1+.22*hem; y+=(1.245-y)*hem;
        }
      } else {
        v=1-v;
        const top=clamp((y-1.445)/.075);
        if (style===1) y+=top*.012;
        if (style===2) { y+=top*(.017+.12*z); z+=.009*top; }
        if (style===3) { x*=1+.09*top; y+=top*(.007+.16*Math.abs(x)); }
        if (style===4) { x+=.012*top; y+=top*(.016+.09*x); }
        if (style===5) { z-=.032*top; y+=.014*top; }
      }
      p.setXYZ(i,x,y,z);
      uvMap(i,.035+.93*clamp(u),.035+.93*clamp(v));
    }
    a.fromBufferAttribute(p,first);
    b.fromBufferAttribute(p,first+1).sub(a);
    c.fromBufferAttribute(p,first+2).sub(a);
    b.cross(c).normalize();
    for (let i=first; i<first+3; i++) normal.setXYZ(i,b.x,b.y,b.z);
  }
  p.needsUpdate=normal.needsUpdate=uv.needsUpdate=true;
  return extensions(geo,start*3,luna,style);
}
