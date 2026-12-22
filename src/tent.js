// Авторская tent.zip, Blockbench. Номера вершин и граней сохранены из model.obj.
import * as THREE from 'three';
import { mat } from './ps1.js';

const vertices = [
  [0,0.5,0.5],[0,1.5,-2.125],[0,1.5,0.5],[0,1.625,-2.26875],
  [0,1.625,0.540625],[-1.366025,0,-2.125],[-1.366025,0,0.5],[-1.458445,0.084165,-2.125],
  [-1.458445,0.084165,0.5],[1.366025,0,-2.125],[1.366025,0,0.5],[1.458445,0.084165,-2.125],
  [1.458445,0.084165,0.5],[-0.018896,-0.015625,-2.113888],[-0.047756,-0.015625,-2.05845],[0.035402,-0.015625,-2.015161],
  [0.035402,1.5,-2.015161],[-0.047756,1.5,-2.05845],[-0.018896,1.5,-2.113888],
];
const faces = [
  [6,10,11,7],[7,11,3],[5,4,8,9],[6,8,4,2],
  [3,5,9,7],[7,9,8,6],[7,3,2,6],[12,4,5,13],
  [4,12,10,2],[13,5,3,11],[12,13,11,10],[2,3,11,10],
  [17,18,19],[18,17,16,15],[19,18,15,14],[17,19,14,16],
];
const colors = [
  ['olive','Оливковый',0x909553], ['rust','Кирпичный',0xbc6244],
  ['blue','Сизый',0x5883a1], ['sand','Песочный',0xc6a571],
  ['pine','Хвойный',0x478173], ['wine','Бордовый',0xa54e59],
];
export const tentColors = colors.map(([id,name])=>[id,name]);
export const campColor = (seed,i)=>colors[((seed>>>0)+i)%colors.length][0];

const cache = new Map();
function makeTent(tint) {
  const pos=[],uv=[],rgb=[];
  const cloth=new THREE.Color(tint), pole=new THREE.Color(0x95816a);
  faces.forEach((face,i)=>{
    const shade = [0.09,.28,1,.48,.52,.25,.25,1,.48,.52,.25,.25][i];
    const col = i>=12 ? pole : cloth.clone().multiplyScalar(shade);
    for(let j=1;j<face.length-1;j++){
      for(const id of [face[0],face[j],face[j+1]]){
        const [x,y,z]=vertices[id-1];
        // Вход вдоль +Z. Опорная площадь совпадает с прежней коллизией.
        const u=(.540625-z)/2.809375, v=y/1.625;
        pos.push(-x*1.2/1.458445,v*1.6,(u-.5)*2.6);
        if(i>=12) uv.push(.13,.5);
        else if(i===1) uv.push(.5+x/2.917,v);
        else if(i===0) uv.push(.5+x/2.917,u);
        else uv.push(u,v);
        rgb.push(col.r,col.g,col.b);
      }
    }
  });
  const g=new THREE.BufferGeometry();
  for(const [key,data,n] of [['position',pos,3],['uv',uv,2],['color',rgb,3]])
    g.setAttribute(key,new THREE.Float32BufferAttribute(data,n));
  g.computeVertexNormals();
  g.userData.shared=true;
  return g;
}

export function tent(o,at) {
  const seed=o.seed ?? (Math.round((at?.x||0)*100)*73856093 ^ Math.round((at?.z||0)*100)*19349663);
  const [id,,tint]=colors.find(c=>c[0]===o.model) || colors[(seed>>>0)%colors.length];
  if(!cache.has(id)) cache.set(id,makeTent(tint));
  const g=new THREE.Group();
  g.add(new THREE.Mesh(cache.get(id),mat('tent_canvas',0xffffff,{vc:true,side:'double'})));
  g.userData.prop='tent';
  g.userData.tentColor=id;
  return g;
}
