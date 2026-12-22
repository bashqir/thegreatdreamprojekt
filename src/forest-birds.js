import * as T from 'three';
// птичка.zip, model.obj
const vertices=[0.0, 0.40966, -0.36647, 0.0, 0.07752, -0.08687, 0.0625, 0.31492, 0.14383, 0.09375, 0.39584, -0.17692, 0.07812, 0.10363, 0.07159, 0.07812, 0.15436, -0.13225, 0.25, 0.33908, 0.45206, 0.09375, 0.51231, -0.2039, 0.16305, 0.09057, -0.12483, -0.0625, 0.31492, 0.14383, -0.09375, 0.39584, -0.17692, -0.07812, 0.10363, 0.07159, -0.07812, 0.15436, -0.13225, -0.25, 0.33908, 0.45206, -0.09375, 0.51231, -0.2039, -0.16305, 0.09057, -0.12483, 0.0625, 0.31492, 0.14383, 0.09375, 0.39584, -0.17692, 0.25, 0.17709, 0.01058, 0.21875, 0.09617, 0.34696, -0.0625, 0.31492, 0.14383, -0.09375, 0.39584, -0.17692, -0.25, 0.17709, 0.01058, -0.21875, 0.09617, 0.34696], indices=[9, 2, 3, 9, 3, 10, 5, 4, 11, 5, 11, 12, 4, 2, 9, 4, 9, 11, 10, 3, 5, 10, 5, 12, 9, 13, 6, 9, 6, 2, 3, 7, 14, 3, 14, 10, 7, 0, 14, 3, 0, 10, 3, 2, 4, 3, 4, 5, 0, 7, 3, 1, 4, 8, 11, 9, 10, 11, 10, 12, 14, 0, 10, 11, 1, 15, 19, 18, 17, 19, 17, 16, 21, 22, 23, 21, 23, 20];

export function flock(room,trees) {
  const count=14, geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geo.setIndex(indices);
  const material=new T.MeshBasicMaterial({color:0,fog:false,side:T.DoubleSide});
  const birds=new T.InstancedMesh(geo,material,count);
  birds.frustumCulled=false; birds.visible=false; room.group.add(birds);
  const obj=new T.Object3D(), data=[];
  let time=-1, cooldown=0;
  return {
    flush(origin){
      if(cooldown>0)return;
      const candidates=trees.filter(t=>t.alive!==false&&Math.hypot(t.x-origin.x,t.z-origin.z)>5);
      const tree=candidates[Math.floor(Math.random()*candidates.length)];
      const a=Math.random()*Math.PI*2;
      const x=tree?.x??Math.sin(a)*room.hw,z=tree?.z??Math.cos(a)*room.hd;
      const y=tree?(tree.y||0)+(tree.def.h-.65)*(tree.s||1):6;
      const yaw=Math.atan2(x-origin.x,z-origin.z);
      time=0; cooldown=15; data.length=0;
      for(let i=0;i<count;i++)data.push({x:x+Math.sin(i),y:y+Math.random(),z:z+Math.cos(i),
        a:yaw+(Math.random()-.5)*1.6,s:5+Math.random()*4});
      birds.visible=true;
    },
    update(dt){
      cooldown-=dt;
      if(time<0)return;
      time+=dt;
      if(time>7){time=-1;birds.visible=false;return;}
      const pos=geo.attributes.position;
      for(let k=0;k<pos.count;k++){
        const w=Math.max(0,Math.abs(vertices[k*3])-.1);
        pos.setX(k,vertices[k*3]+Math.sign(vertices[k*3])*w*1.6);
        pos.setY(k,vertices[k*3+1]+w*Math.sin(time*23)*2.4);
      }
      pos.needsUpdate=true;
      data.forEach((b,i)=>{
        const t=Math.max(0,time-i*.045),d=b.s*t;
        obj.position.set(b.x+Math.sin(b.a)*d,b.y+3*(1-Math.exp(-t*2))+d*.27,b.z+Math.cos(b.a)*d);
        obj.rotation.set(.32,b.a+Math.PI,.17*Math.sin(i+t*4),'YXZ');
        obj.scale.setScalar(.68*Math.min(1,7-time)); obj.updateMatrix();
        birds.setMatrixAt(i,obj.matrix);
      });
      birds.instanceMatrix.needsUpdate=true;
    },
    dispose(){geo.dispose();material.dispose();birds.dispose();}
  };
}
