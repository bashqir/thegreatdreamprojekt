import * as T from 'three';
import { W } from './state.js';
import { clad } from './collector.js';

export function waterworks(room,hall){
  const group=room.group;
  function part(geo,x,y,z,tile=2,color=0xffffff){
    const material=tile<0?new T.MeshBasicMaterial({color}):new T.MeshLambertMaterial({side:T.DoubleSide});
    const mesh=new T.Mesh(geo,material);
    if(tile>=0){clad(mesh,tile);material.color.setHex(color);}
    mesh.position.set(x,y,z);group.add(mesh);return mesh;
  }
  const box=(x,y,z,w,h,d,...style)=>part(new T.BoxGeometry(w,h,d),x,y,z,...style);
  const band=(x,z,r=2.08)=>part(new T.RingGeometry(1.84,r,20),x,1.52,z,2);
  function tube(x,start,end,sideDoor=false){
    const cuts=[start];
    for(let z=start+3;z<end-.3;z+=3)if(!sideDoor||z<-.5||z>2.5)cuts.push(z);
    if(sideDoor)cuts.push(-.3,2.3);
    cuts.push(end);cuts.sort((a,b)=>a-b);
    for(let i=1;i<cuts.length;i++){
      const lo=cuts[i-1],hi=cuts[i],gap=sideDoor&&lo===-.3;
      const shell=new T.CylinderGeometry(1.98,1.98,hi-lo,20,1,true,gap?Math.PI*.73:0,gap?Math.PI*1.54:Math.PI*2);
      part(shell,x,1.52,(lo+hi)/2,i%2,0xc0caca).rotation.x=Math.PI/2;
      if(i<cuts.length-1)band(x,hi,1.985);
    }
    // Keep feet and camera away from the narrow lower arc.
    for(const sign of [-1,1]){
      const ranges=sideDoor&&sign===1?[[start,-.3],[2.3,end]]:[[start,end]];
      for(const [a,b] of ranges)W.phys.staticBox(x+sign*1.75,1.6,(a+b)/2,.32,1.6,(b-a)/2);
    }
  }
  if(hall){
    tube(8,-26,-9.69);tube(-8,-11,-9.69);
    for(const s of [-1,1]){
      const x=s*8;
      // Back the circular flange across the corners of the rectangular wall opening.
      part(new T.RingGeometry(1.95,3.55,20),x,1.52,-9.74,1,0x939b95);
      band(x,-9.65,2.43);
      for(let i=0;i<16;i++){
        const a=i*Math.PI/8;
        box(x+2.2*Math.sin(a),1.52+2.2*Math.cos(a),-9.61,.12,.12,.11,2,0x737b7c);
      }
      box(x,4.35,-9.65,2.1,.13,.16,-1,s>0?0x72ffd6:0xf95324);
      for(const h of [5.4,6.12]){
        part(new T.CylinderGeometry(.27,.27,36,10),s*11.7,h,8,2,h>6?0xa66c4e:0x96a8af).rotation.x=Math.PI/2;
        for(let z=-8;z<25;z+=6)part(new T.CylinderGeometry(.35,.35,.19,10),s*11.7,h,z,2).rotation.x=Math.PI/2;
      }
    }
    for(let i=-5;i<=5;i++)box(-8+i*.34,1.9,-9.91,.115,4,.13,2);
    box(-8,1.7,-9.8,4.1,.16,.12,2);
    // Settling basin with a rotating scraper and a fixed inspection bridge.
    const pool=part(new T.PlaneGeometry(9.42,14.44),0,.8,5,3,0x649888);
    pool.rotation.x=-Math.PI/2;
    W.phys.staticBox(0,.35,5,4.7,.35,7.2);
    const rotor=new T.Group();rotor.position.set(0,.89,5);group.add(rotor);
    for(const z of [-1,1])rotor.attach(box(0,.89,5+z*2.15,.22,.16,4.3,2,0xcda058));
    part(new T.CylinderGeometry(.54,.65,1.35,12),0,1.25,5,2);
    box(0,1.19,5,10.2,.23,1.55,2);W.phys.staticBox(0,1.19,5,5.1,.115,.775);
    for(const s of [-1,1]){
      for(const x of [-4,4])box(x,2.34,5+s*.72,.16,.13,.16,-1,0xffbc53);
      for(let i=-4;i<=4;i+=2)box(i,1.75,5+s*.72,.055,1,.055,2,0xffbb60);
      box(0,2.24,5+s*.72,8.1,.08,.08,2,0xffbb60);
      W.phys.staticBox(0,1.78,5+s*.72,4.05,.5,.04);
    }
    return (dt,time)=>{rotor.rotation.y=time*.22;};
  }
  tube(0,-13,13,true);
  for(const z of [-.3,2.3])box(1.86,1.34,z,.6,2.68,.16,2);
  box(1.86,2.68,1,.6,.16,2.76,2);
  box(1.76,2.54,1,.44,.08,1.45,-1,0xffdf96);
  box(4.5,3.55,1,5,.16,6.72,1);
  const gate=new T.Group();group.add(gate);
  gate.attach(box(0,1.75,-4,4,3.8,.28,2,0x879a9b));
  for(let i=0;i<6;i++)gate.attach(box(0,.24+i*.55,-3.8,3.95,.11,.14,2,0x556061));
  for(let i=-5;i<=5;i++){
    const stripe=box(i*.31,.53,-3.83,.31,.26,.04,-1,i%2?0xe5a029:0x211e21);
    gate.attach(stripe);
  }
  const lamp=box(0,2.6,-3.7,1.22,.13,.08,-1,0xff4b25);
  let barrier=W.phys.staticBox(0,1.9,-4,2,2,.17);
  return dt=>{
    if(!W.run.lesson.sluice)return;
    lamp.material.color.setHex(0x5fffb0);
    gate.position.y=Math.min(3.9,gate.position.y+dt*2.9);
    if(barrier&&gate.position.y>2.1){
      W.phys.removeBody(barrier.body,barrier.collider);barrier=null;
    }
  };
}
