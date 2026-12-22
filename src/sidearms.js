import * as THREE from 'three';
import { patchMaterial } from './ps1.js';
import { glock } from './sidearm-motion.js';

const parts = new WeakMap(), displays = new Map(), pulses = new WeakMap();
const smooth = x => { x = Math.max(0, Math.min(1,x)); return x*x*(3-2*x); };

// Один квадрат авторской модели. Яркие деления показывают готовые выстрелы.
// Материалы общие для всех экземпляров с одинаковым показанием.
function display(n, cap) {
  const key = cap + '/' + n;
  if (displays.has(key)) return displays.get(key);
  const w=12, h=cap*4+1, pixels=new Uint8Array(w*h*4);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const edge=x===0 || x===w-1 || y%4===0;
    const on=y<4*n;
    pixels.set(edge?[9,33,48,255]:on?(y%4===3?[186,252,255,255]:[48,211,255,255]):[20,67,92,255],4*(y*w+x));
  }
  const map=new THREE.DataTexture(pixels,w,h);
  map.colorSpace=THREE.SRGBColorSpace; map.needsUpdate=true;
  const m=patchMaterial(new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide}));
  displays.set(key,m);
  return m;
}

// Полоса света движется по поверхности в локальных координатах оружия.
function pulseMaterial(mesh,frame,wire=false){
  let frames=pulses.get(mesh);
  if(!frames){frames=[mesh];pulses.set(mesh,frames);}
  if(frames[frame])return frames[frame];
  const m=mesh.clone();
  m.customProgramCacheKey=()=> 'sidearmPulse';
  m.onBeforeCompile=function(s){
    mesh.onBeforeCompile.call(this,s);
    s.uniforms.front={value:wire ? -.022+(frame-1)*.018 : -.03+(frame-1)*.014};
    s.vertexShader='varying float barrelZ;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nbarrelZ=position.z;');
    s.fragmentShader='varying float barrelZ; uniform float front;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      float d = front - barrelZ;
      totalEmissiveRadiance += vec3(.55,1.3,1.9) * (1.-smoothstep(.007,.028,abs(d))) +
        vec3(.01,.22,.52) * smoothstep(-.012,.0,d)*(1.-smoothstep(.0,.07,d));`);
  };
  frames[frame]=m;
  return m;
}
export function sidearm(obj,id){
  if(id==='pistol'){
    const slide=obj.getObjectByName('pistol_slide');
    if(slide)parts.set(obj,{slide,home:slide.position.z,age:1});
  }
  if(id==='epistol'){
    const panel=obj.getObjectByName('charge_panel'), barrel=obj.getObjectByName('energy_barrel');
    if(!panel || !barrel)return;
    panel.material=display(3,3);
    const wire=obj.getObjectByName('energy_wire');
    parts.set(obj,{panel,barrel,base:barrel.material,wire,cable:wire.material});
  }
}
export function kickSlide(obj){
  const a=parts.get(obj);
  if(a?.slide)a.age=0;
}
export function sidearmTick(obj,dt,g,cap,phase){
  const a=parts.get(obj);
  if(!a)return;
  if(a.panel){
    a.panel.material=display(Math.min(g.loaded,cap),cap);
    a.wire.material=pulseMaterial(a.cable,phase<0 || phase>.47 ? 0 : 1+Math.round(7*phase),true);
    a.barrel.material=pulseMaterial(a.base,phase<.2 ? 0 : 1+Math.round(8*(phase-.2)));
  }else{
    a.age+=dt;
    const f=Math.min(5,a.age*46),i=Math.min(4,Math.floor(f));
    let back=THREE.MathUtils.lerp(glock.slide[i],glock.slide[i+1],f-i);
    if(!g.loaded && f>=2)back=.042*(g.reloading?1-smooth((1-g.reloadT/g.reloadDuration-.61)/.065):1);
    a.slide.position.z=a.home-back;
  }
}

function path(mesh,seat,track,t,sign){
  const f=Math.max(0,Math.min(track.length-1,t)),i=Math.min(track.length-2,Math.floor(f));
  mesh.position.fromArray(track[i]).lerp(new THREE.Vector3().fromArray(track[i+1]),f-i);
  mesh.position.x*=sign;
  mesh.position.add(seat);
  mesh.rotation.z=-sign*.24*smooth((-mesh.position.y+seat.y-.11)/.17);
}

// У Glock две независимые траектории. Ладонь подаёт новый магазин,
// старый по выходе из шахты продолжает падать без привязки к кисти.
export function pistolHand(st,u,g,off,support,fp){
  const sign=off==='L'?1:-1, f=u*60;
  if(!st.mag){
    st.mag=g.getObjectByName('pistol_mag');
    st.seat=st.mag.position.clone();
    st.old=st.mag.clone();st.old.name='pistol_old';st.mag.parent.add(st.old);
  }
  path(st.old,st.seat,glock.out,f-8,sign);
  st.old.visible=f<17;
  path(st.mag,st.seat,glock.into,Math.max(1,f-8),sign);
  st.mag.visible=f>=9;
  const hand=new THREE.Vector3(sign*.024,-.074,-.056).applyQuaternion(st.mag.quaternion).add(st.mag.position);
  const target=st.mag.parent.localToWorld(hand);
  const reach=smooth(f/9)*(1-smooth((f-26)/7));
  target.lerp(support,1-reach);
  if(fp){
    const a=parts.get(g),grasp=smooth((f-29)/8)*(1-smooth((f-44)/10));
    const pull=(st.empty?1:smooth((f-37)/6))*(1-smooth((f-44)/3));
    if(a?.slide)a.slide.position.z=a.home-.042*pull;
    target.lerp(g.localToWorld(new THREE.Vector3(sign*.069,.066,.038-.042*pull)),grasp);
    st.wrist??=new THREE.Quaternion();
    st.wrist.setFromEuler(new THREE.Euler(-.24*reach,-sign*.20*reach,-sign*(.36*reach+.64*grasp)));
    return target;
  }
  const release=(st.empty?1:0)*smooth((f-29)/6)*(1-smooth((f-38)/6));
  const thumb=g.localToWorld(new THREE.Vector3(sign*.057,.009,-.062));
  target.lerp(thumb,release);
  st.wrist??=new THREE.Quaternion();
  st.wrist.setFromEuler(new THREE.Euler(-.24*reach,-sign*.20*reach,-sign*.36*reach));
  return target;
}

