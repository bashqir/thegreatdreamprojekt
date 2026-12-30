import { Group } from 'three';

// Габариты в метрах. Последнее число — смещение центра GLB вдоль +Z.
export const devices = {
  airlock:       ['Гермодверь', 2.98, .42, 2.66, -.03],
  security_door: ['Дверь с замком', 1.39, .25, 2.38, -.02],
  card_safe:     ['Электронный сейф', .84, .76, .94, -.28],
  cargo_case:    ['Защищённый контейнер', 1.18, .8, .69, .02],
  wall_cache:    ['Стенной тайник', 1.2, .41, 1.24, -.135],
  computer:      ['Компьютер', .6, .76, .59, .09],
  atm:           ['Банкомат', .86, .72, 1.87, .01],
  hack_keypad:   ['Кейпад', .2, .084, .32, .042],
  hack_reader:   ['Считыватель карт', .18, .07, .27, .035],
};
export const deviceNames = Object.fromEntries(Object.entries(devices).map(([id,d])=>[id,d[0]]));
const models = new Map(), motions = new WeakMap();
export async function loadDevices(loader) {
  const root = new URL('../assets/hacking/', import.meta.url);
  const {models:spec} = await (await fetch(new URL('nodes.json',root))).json();
  await Promise.all(Object.entries(devices).map(async ([id,d])=>{
    const file = ({hack_keypad:'keypad',hack_reader:'card_reader'})[id] || id;
    const {scene} = await loader.loadAsync(new URL(file+'.glb',root).href);
    scene.position.z -= d[4];
    scene.traverse(o=>{if(o.geometry)o.geometry.userData.shared=true;});
    models.set(id,{scene,nodes:spec[file].nodes});
  }));
}
export function deviceModel(id) {
  const {scene,nodes}=models.get(id), obj=new Group(), model=scene.clone(true);
  obj.userData.prop=id;
  obj.add(model);
  const tracks=[];
  for(const [name,{motion}] of Object.entries(nodes)){
    if(!motion)continue;
    const part=model.getObjectByName(name);
    if(!part)throw new Error(id+' / '+name);
    const [axis,value]=motion.split(' '), rot=axis.startsWith('r');
    const v=rot ? part.rotation : part.position, key=axis.at(-1);
    tracks.push({v,key,base:v[key],delta:Number(value)*(rot?Math.PI/180:1)});
  }
  motions.set(obj,tracks);
  return obj;
}
export function poseDevice(obj,t) {
  for(const {v,key,base,delta} of motions.get(obj)||[])v[key]=base+delta*t;
}

