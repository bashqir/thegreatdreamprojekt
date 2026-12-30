import { hangakuHair, inkHair } from './hangaku-hair.js';
import * as THREE from 'three';

let skin;
const frames=new Map();
function frame(shape){
  if(!skin.image?.width)return skin;
  if(frames.has(shape))return frames.get(shape);
  const c=document.createElement('canvas');c.width=c.height=512;
  const g=c.getContext('2d');g.drawImage(skin.image,0,0);inkHair(g);
  // Replace the painted frown as well, including on the resting frame.
  g.drawImage(skin.image,64,314,36,10,64,324,36,12);
  const w=shape==='O'?6:11,h=shape==='EI'?4:shape?9:0;
  for(let x=-w;x<=w;x++){
    const y=323+Math.round(3*x*x/(w*w)),depth=Math.round(h*Math.sqrt(1-x*x/(w*w)));
    g.fillStyle='#280e20';g.fillRect(82+x,y,1,depth+2);
    if(shape!=='O' && depth>3){g.fillStyle='#e7dce5';g.fillRect(82+x,y+1,1,2);}
    if(depth>6){g.fillStyle='#c34665';g.fillRect(82+x,y+depth-2,1,2);}
  }
  const map=new THREE.CanvasTexture(c);
  map.flipY=false;map.colorSpace=THREE.SRGBColorSpace;
  map.magFilter=map.minFilter=THREE.NearestFilter;map.generateMipmaps=false;
  frames.set(shape,map);return map;
}
export function dressHangaku(actor){
  skin ||= new THREE.TextureLoader().load('assets/enemies/club_punk.png');
  skin.flipY=false;skin.colorSpace=THREE.SRGBColorSpace;
  skin.magFilter=skin.minFilter=THREE.NearestFilter;skin.generateMipmaps=false;
  const mats=[];
  actor.rig.root.traverse(o=>{
    if(!o.isMesh||!o.material.map)return;
    o.geometry=hangakuHair(o.geometry);
    mats.push(o.material);o.material.emissive.setHex(0x515164);
  });
  const show=shape=>{for(const m of mats)m.map=m.emissiveMap=frame(shape);};
  let next=0;
  actor.speakVowel=shape=>{
    const now=performance.now();
    if(shape && now<next)return;
    clearTimeout(actor.lipTimer);
    show(shape);
    next=shape?now+112:0;
    if(shape)actor.lipTimer=setTimeout(()=>show(null),74);
  };
  show(null);
  actor.ensureSkin=()=>{if(skin.image?.width){show(null);actor.ensureSkin=null;}};
}

export function barSpot(room){
  const desk=room.props.find(o=>o.id==='club_dj_booth');
  if(!desk)return null;
  const angle=desk.rot||0,s=Math.sin(angle),c=Math.cos(angle);
  const x=desk.x-3.34*c+17.2*s,z=desk.z+3.34*s+17.2*c;
  const seat=room.props.find(o=>o.id==='stool'&&o.alive&&Math.hypot(o.x-x,o.z-z)<.55);
  if(seat)return {x:seat.x,z:seat.z,y:seat.y,rot:angle,seat};
  return {x:desk.x-5.35*c+17*s,z:desk.z+5.35*s+17*c,y:.3,rot:angle+Math.PI};
}
