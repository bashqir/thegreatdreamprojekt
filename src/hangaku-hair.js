import * as THREE from 'three';

// Echo.glb has the scalp, buns and fringe at triangles 866..998.
// Build a single shared variant in bind space, keeping the original draw call.
let hairMesh;
export function hangakuHair(src){
  if(hairMesh)return hairMesh;
  if(src.index?.count!==2997||src.attributes.position.count!==1612)return src;
  const g=new THREE.BufferGeometry(),indices=Array.from(src.index.array.slice(0,866*3));
  const points=[],tex=[];
  const point=(x,y,z,u,v)=>{
    tex.push((158+62*u)/512,(142+65*v)/512);
    points.push(x/1000,y/1000,z/1000);
    return 1612+points.length/3-1;
  };
  function join(a,b){
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length;
      indices.push(a[i],b[i],a[j],b[i],b[j],a[j]);
    }
  }
  // Ring sections run downwards, following the arc away from the jacket.
  function lock(rows,n=6){
    let prev;
    rows.forEach(([x,y,z,w,d],k)=>{
      const ring=[];
      for(let i=0;i<n;i++){
        const a=i*2*Math.PI/n;
        ring.push(point(x+w*Math.sin(a),y,z+d*Math.cos(a),i/n,k/(rows.length-1)));
      }
      if(prev)join(prev,ring);
      if(k===0||k===rows.length-1){
        const center=point(x,y,z,.5,k===0?0:1);
        for(let i=0;i<n;i++){
          const a=ring[i],b=ring[(i+1)%n];
          indices.push(center,k===0?a:b,k===0?b:a);
        }
      }
      prev=ring;
    });
  }
  // Fitted cap, short at the temples, swept back into the tie at the nape.
  let prev;
  for(const [y,w,d,z] of [[1531,1,1,-14],[1516,68,74,-12],[1471,106,116,-9],[1432,111,125,-6],[1388,109,121,-8],[1318,97,102,-10]]){
    const ring=[];
    for(let i=0;i<16;i++){
      const a=i*Math.PI/8,c=Math.cos(a),front=Math.max(0,c);
      const h=y===1318?1318+125*front+54*Math.pow(Math.sin(a),4):y===1388?1388+62*front:y===1432?1432+25*front:y;
      ring.push(point(w*Math.sin(a),h,z+d*c-(y===1432?11*front:0),i/16,(1531-h)/215));
    }
    if(prev)join(prev,ring);
    prev=ring;
  }
  const nape=point(0,1374,-42,.5,.95);
  for(let i=0;i<16;i++)indices.push(prev[i],nape,prev[(i+1)%16]);
  // Side part and two tapered locks framing the cheeks.
  for(const s of [-1,1]){
    lock([[-13,1525,53,6,6],[s*31-13,1509,75,41,29],[s*58-8,1485,82,42,32],
      [s*81,1446,78,31,30],[s*98,1405,57,19,26],[s*97,1351,64,15,20],
      [s*94,1296,75,11,15],[s*88,1239+s*8,90,1,1]]);
  }
  lock([[0,1450,-112,22,22],[0,1421,-131,42,41],[0,1393,-132,35,35],[0,1383,-130,23,19]]);
  lock([[0,1458,-180,2,2],[1,1450,-178,34,32],[3,1424,-181,54,49],
    [5,1386,-208,57,47],[10,1310,-220,49,39],[12,1230,-215,37,29],
    [7,1166,-198,20,16],[1,1136,-181,1,1]],8);
  lock([[18,1435,-177,12,16],[42,1380,-186,22,30],[48,1318,-192,18,23],[42,1230,-171,1,1]],5);
  lock([[-9,1441,-184,18,19],[-31,1377,-200,28,29],[-34,1300,-208,19,23],[-36,1190,-191,1,1]],5);
  // Rounded helix, inset concha and a soft lobe. Sample the skin and shadow
  // swatches from the face island, outside the eyes and mouth.
  for(const s of [-1,1]){
    let last;
    const earPoint=(x,y,z,u,v)=>{
      tex.push(u/512,v/512);
      points.push(s*x/1000,y/1000,z/1000);
      return 1612+points.length/3-1;
    };
    for(const [x,r,u,v] of [[85,1,25,326],[109,1,28,318],[118,.78,38,322],[113,.58,39,314],[110,.35,37,310]]){
      const ring=[];
      for(let i=0;i<9;i++){
        const a=i*2*Math.PI/9,dy=Math.cos(a),dz=Math.sin(a);
        ring.push(earPoint(x+dy*3-dz*4,1364+dy*31*r,24+(dz*(16+3*dy)-dy*6)*r,u,v));
      }
      if(last)s>0?join(last,ring):join(ring,last);
      last=ring;
    }
    const center=earPoint(109,1363,24,36,310);
    for(let i=0;i<9;i++){
      const a=last[i],b=last[(i+1)%9];
      indices.push(center,s>0?a:b,s>0?b:a);
    }
  }
  const added=points.length/3;
  for(const [key,attr] of Object.entries(src.attributes)){
    const a=new attr.array.constructor(attr.array.length+added*attr.itemSize);
    a.set(attr.array);
    if(key==='position')a.set(points,attr.array.length);
    if(key==='uv'||key==='uv1')a.set(tex,attr.array.length);
    if(key==='skinIndex'||key==='skinWeight'){
      for(let i=attr.array.length;i<a.length;i+=4)a[i]=key==='skinIndex'?19:1;
    }
    g.setAttribute(key,new THREE.BufferAttribute(a,attr.itemSize,attr.normalized));
  }
  g.setIndex(indices);g.computeVertexNormals();
  g.attributes.normal.array.set(src.attributes.normal.array);
  g.computeBoundingSphere();g.computeBoundingBox();
  return hairMesh=g;
}

// Only the old hair island is repainted. Sparse blue-black specular strands.
export function inkHair(ctx){
  for(let x=0;x<66;x++){
    const seed=(x*31+x*x*7)%23;
    for(let y=0;y<70;y++){
      const shine=Math.max(0,1-Math.abs(y-18-Math.round(Math.sin(x*.45)*2))/9);
      const k=5+(seed%8)+Math.floor(shine*(seed+5))+Math.floor(Math.sin(y*.16+x)*2);
      ctx.fillStyle='rgb('+k+','+(k+1)+','+(k+5+Math.round(shine*5))+')';
      ctx.fillRect(156+x,140+y,1,1);
    }
  }
}
