import { Vector3 } from 'three';
import { W } from './state.js';
import { makeRng } from './util.js';
import { devices, deviceNames, deviceModel, poseDevice } from './hackmodels.js';
import { doorAt } from './room.js';
import { DIRS, OPP } from './floorgen.js';
import { spawnPickup } from './roguelite.js';
import { loadRaid, saveRaid } from './raid.js';
import { hud } from './hud.js';
import { audio } from './audio.js';

const isDoor=id=>id==='airlock'||id==='security_door';
const isPanel=id=>id==='hack_reader'||id==='hack_keypad';
const generated=()=>!W.floor.tpl && !W.floor.test && !W.test && !W.run.tutorial && !W.run.hub;

// После штатной планировки. Не меняем генератор случайных чисел и индексы её предметов.
export function placeDevices(B) {
  const c=B.cell;
  if(!generated() || c.ship || c.tplName || c.forceLay || B.channel || B.deckMask ||
     !['normal','quiet','mini','treasure','vault','secret','start'].includes(c.type))return;
  const rng=makeRng((c.seed>>>0)+71831);
  const office=W.zoneId==='office';
  const pc=office && (c.type==='start'||rng()<.36);
  if(!pc && (c.type==='start' || rng()>.38))return;
  const pool=['card_safe','cargo_case','cargo_case'];
  if(['town','mall','office','metro'].includes(W.zoneId))pool.push('atm','atm','computer');
  const id=pc?'computer':pool[Math.floor(rng()*pool.length)];
  if(B.props.some(p=>p.id===id))return;
  for(let i=0;i<120;i++){
    const s=Math.floor(rng()*4), u=rng()*1.6-.8;
    const inset=i<48?1:1+rng()*(Math.min(B.hw,B.hd)-3);
    const x=s%2 ? (s===1?1:-1)*(B.hw-inset) : u*B.hw;
    const z=s%2 ? u*B.hd : (s===2?1:-1)*(B.hd-inset);
    if(Math.hypot(x,z)<2.5)continue;
    const rot=-s*Math.PI/2;
    if(!B.free(x+.35*Math.sin(rot),z+.35*Math.cos(rot),1.75,1.75,.05))continue;
    if(id==='computer' && !B.put('desk',x,z,rot,{nobreak:true}))continue;
    const pr=B.put(id,x,z,rot,id==='computer'?{on:true,y:.73}:{});
    if(pr){pr.key='auto:'+id;return;}
  }
}
function attach(room,id,x,y,z,rot,sx=1,sy=1) {
  const obj=deviceModel(id), [,w,d,h]=devices[id];
  obj.position.set(x,y,z); obj.rotation.y=rot; obj.scale.set(sx,sy,1);
  room.group.add(obj);
  return {id,x,y,z,rot,obj,s:1,nobreak:true,alive:true,def:{w:w*sx,d,h:h*sy,mat:'metal',hp:0}};
}
function animate(room,pr,instant) {
  if(pr.fixed && isDoor(pr.id)){
    W.phys.removeBody(pr.fixed.body,pr.fixed.collider);
    pr.fixed=null;
  }
  if(instant)poseDevice(pr.obj,1);
  else room.opening.push({obj:pr.obj,t:0});
}
export function updateLocks(room,dt) {
  const list=room?.opening;
  for(let i=(list?.length||0)-1;i>=0;i--){
    const a=list[i],t=a.t=Math.min(1,a.t+dt*2);
    poseDevice(a.obj,t*t*(3-2*t));
    if(t===1)list.splice(i,1);
  }
}
// Замок не должен перекрывать единственный путь к другим комнатам.
function optionalVault(c) {
  if(c.type!=='vault')return false;
  const {cells,key}=W.floor;
  const exits=DIRS.flatMap(([dx,dy],s)=>c.doors[s]?[cells.get(key(c.x+dx,c.y+dy))]:[]).filter(Boolean);
  if(exits.length<=1)return true;
  const seen=new Set([exits[0]]);
  for(const q of seen)for(const [s,[dx,dy]] of DIRS.entries()){
    if(!q.doors[s] || q.secret?.includes(s))continue;
    const next=cells.get(key(q.x+dx,q.y+dy));
    if(next && next!==c && next.type!=='treasure')seen.add(next);
  }
  return exits.every(q=>seen.has(q));
}
function dropCoins(L,n) {
  const pos=L.pos.clone().add(new Vector3(0,.8,.68).multiplyScalar(L.prop.s||1).applyQuaternion(L.prop.obj.quaternion));
  for(let i=0;i<n;i++)spawnPickup('coin',pos,{value:5,atmKey:L.key});
}
export function setupLocks(room) {
  const c=room.cell, done=c.state.unlocked ||= {};
  room.opening=[];
  const locks=room.locks=[];
  function register(pr,key,extra={}) {
    const L={kind:pr.id,nm:deviceNames[pr.id],prop:pr,key,pos:pr.obj.position,...extra};
    locks.push(L);
    if(done[key]){
      L.spilled=true;
      if(pr.id==='atm')dropCoins(L,c.state.atmCoins?.[key]||0);
      if(!L.fragile)animate(room,pr,true);
      if(L.panel)animate(room,L.panel,true);
    }
    return L;
  }
  for(const pr of room.props)if(devices[pr.id]&&!isPanel(pr.id))
    register(pr,'device:'+pr.key,{lockLevel:pr.lockLevel});
  // Панель и замок используют одно разрешение, включая запрет обхода.
  for(const pr of room.props)if(isPanel(pr.id)){
    const door=locks.filter(l=>isDoor(l.kind)||['card_safe','cargo_case','wall_cache'].includes(l.kind)).sort((a,b)=>a.pos.distanceToSquared(pr.obj.position)-b.pos.distanceToSquared(pr.obj.position))[0];
    if(door){
      door.access=pr.id==='hack_keypad'?'pin':'card';
      door.lockLevel=pr.lockLevel||door.lockLevel;
      door.sealed ||= pr.sealed;
      door.pin=pr.pin||door.pin;
      (door.panels ||= []).push(register(pr,door.key,{door}));
    }
  }
  for(const f of room.fragile){
    // У секретного выхода нет наружного терминала. Цель находится перед коллизией.
    const rot=-f.side*Math.PI/2, off=f.T/2+.06;
    const pos=new Vector3(f.x+Math.sin(rot)*off,f.y+.35,f.z+Math.cos(rot)*off);
    const pr={id:'wall_cache',x:pos.x,y:pos.y,z:pos.z,rot,alive:true,s:1,
      obj:{position:pos},def:{w:.4,d:.08,h:1.55,mat:'concrete'}};
    register(pr,'secret:'+f.side,{fragile:f,nm:f.forest?'Тайник под камнями':f.city?'Тайник в кладке':'Стена-тайник'});
  }
  if(!generated())return configureAccess(room);
  for(const {side,office,nm,local} of plannedGates(c)){
    const D=doorAt(room,side,.22), rot=-side*Math.PI/2;
    const id=office?'security_door':'airlock', [,w,d,h]=devices[id];
    const pr=attach(room,id,D.x,D.y,D.z,rot,D.w/w,D.h/h);
    const panel=attach(room,office?'hack_keypad':'hack_reader',D.x,D.y+1.18,D.z,rot);
    panel.obj.translateX(D.w*.45).translateZ(d/2+.05);
    const L=register(pr,'gate:'+side,{panel,side,keypad:office,nm});
    L.sealed=local;
    if(!L.spilled)pr.fixed=W.phys.staticBox(D.x,D.y+D.h/2,D.z,D.w/2,D.h/2,d/2,rot,pr);
  }
  configureAccess(room);
}
const modes={computer:'pc',airlock:'card',card_safe:'card',security_door:'pin',cargo_case:'pin',atm:'bank',safe:'pin'};
export const accessMode=L=>L.access||modes[L.kind]||'lock';
export const floorPin=()=>String(1000+((W.floor.cells.values().next().value?.seed??0)>>>0)%9000);
function configureAccess(room){
  const c=room.cell;
  for(const L of [...room.locks,...room.loot||[]]){
    if(L.door)continue;
    L.sealed=!!(L.sealed||L.prop?.sealed) && !W.run.tutorial;
    if(W.run.tutorial&&accessMode(L)==='card')L.access='lock';
    L.lockLevel ||= L.prop?.lockLevel;
    if(['bank','pc'].includes(accessMode(L))){
      const accounts=c.state.accounts||={};
      if(accounts[L.key]){L.account=accounts[L.key];continue;}
      const n=k=>Math.floor(Math.random()*k), pick=a=>a[n(a.length)];
      const human=n(3)!==0;
      const owner=human?pick(['Акира','Юки','Нао','Сора','Каору','Хару','Рин'])+' '+pick(['Мори','Сато','Танака','Ито','Араи','Судзуки','Като']):'V'+(1+n(5))+' / '+(100000+n(900000));
      L.account=accounts[L.key]={owner,human,login:pick(['umi','mori','ren','koi','aka','yama'])+(10+n(90)),
        pass:String(100000+n(900000)),number:String(10000000+n(90000000)),balance:8,
        infoXP:L.kind==='computer'&&!W.run.tutorial&&!W.run.hub&&n(4)===0?[50,75,100][n(3)]:0};
    }
    if(accessMode(L)==='pin'){
      const id=c.x+','+c.y+'/'+L.key;
      let h=c.seed|0;
      for(const ch of id)h=Math.imul(h^ch.charCodeAt(0),16777619);
      L.pin=String(L.pin||L.prop?.pin||(L.keypad?floorPin():1000+(h>>>0)%9000)).padStart(4,'0');
    }
  }
}
function* plannedGates(c){
  if(c.ship||c.tplName||c.type==='secret')return;
  for(const [side,[dx,dy]] of DIRS.entries()){
    if(!c.doors[side]||c.secret?.includes(side))continue;
    const nb=W.floor.cells.get(W.floor.key(c.x+dx,c.y+dy));
    if(!nb||nb.visited||nb.ship||nb.tplName)continue;
    const office=W.zoneId==='office'&&nb.type==='treasure';
    if(!office&&!optionalVault(nb))continue;
    yield {key:'gate:'+side,side,office,local:((c.seed+side)>>>0)%(office?3:4)===0,
      pin:office?floorPin():undefined,nm:office?'Кейпад сокровищницы':'Гермодверь хранилища'};
  }
}
// До загрузки комнаты топология известна, а случайный реквизит ещё не создан.
export function scanFloor(){
  if(!generated())return;
  for(const c of W.floor.cells.values()){
    if(!c.state||c.visited||!c.doors)continue;
    const net=c.state.network=[...plannedGates(c)];
    for(const s of c.secret||[])if(!c.secretOpen?.[s])net.push({key:'secret:'+s,nm:'Скрытый проход'});
    for(const a of net)a.open=!!c.state.pendingAccess?.[a.key];
  }
}
export function accessCodes(){
  const list=[];
  for(const c of W.floor.cells.values())for(const item of c.state?.network||[])
    if(item.pin&&!item.open)list.push({...item,where:c.x+','+c.y});
  return list;
}
function reveal(room,L) {
  const f=L.fragile;
  f.open=true;room.group.remove(f.mesh);
  f.mesh.traverse(o=>{if(o.geometry && !o.geometry.userData?.shared)o.geometry.dispose();});
  W.phys.removeBody(f.col.body,f.col.collider);
  const c=room.cell, floor=W.floor;
  (c.secretOpen ||= [])[f.side]=true;c.doors[f.side]=true;
  const nb=floor.cells.get(floor.key(c.x+DIRS[f.side][0],c.y+DIRS[f.side][1]));
  if(nb)nb.mapped=true;
  if(nb && floor.officeGrid)for(const [s,[dx,dy]] of DIRS.entries()){
    const host=floor.cells.get(floor.key(nb.x+dx,nb.y+dy));
    if(host?.secret?.includes(OPP[s])){
      host.doors[OPP[s]]=true;
      (host.secretOpen ||= [])[OPP[s]]=true;
    }
  }
  audio.play('jewel',{vol:.9});W.fx.dust(new Vector3(f.x,f.y+1,f.z),30,0xa8a49a);
  hud.minimap();
}
export function openDevice(room,L,bust,at) {
  const done=room.cell.state.unlocked;
  if(done[L.key] || L.spilled || !L.prop.alive)return false;
  done[L.key]=true;
  const address=room.cell.state.network?.find(a=>a.key===L.key);
  if(address)address.open=true;
  for(const peer of room.locks)if(peer.key===L.key){
    peer.spilled=true;
    if(!peer.fragile)animate(room,peer.prop,false);
    if(peer.panel)animate(room,peer.panel,false);
  }
  let msg='Доступ открыт';
  if(L.fragile){
    reveal(room,L);msg='Тайник открыт';
  } else if(L.kind==='computer'){
    if(W.run.tutorial && L.training)msg=W.hooks.lessonTerminal();
    else {
      if(!W.test && !W.run.tutorial && !W.run.hub){
        const m=loadRaid();
        m.sankoXP=(m.sankoXP||0)+10; W.run.meta.sankoXP=m.sankoXP;saveRaid(m);
      }
      msg=W.test||W.run.tutorial||W.run.hub?'Компьютер открыт':'Компьютер · +10 XP';
    }
  } else if(L.kind==='atm'){
    msg='Счёт открыт';
  } else if(!isDoor(L.kind)&&!isPanel(L.kind)){
    const kind=L.kind==='cargo_case'?'mil_crate':'safe';
    bust({...L,kind,rich:true},at.clone().sub(L.pos).setY(0).normalize(),at);
    msg='Тайник открыт';
  }
  hud.toast(msg,3500);
  return true;
}
export function withdraw(L){
  if(!L.spilled||!W.room.locks.includes(L)||L.kind!=='atm'||!L.account.balance)return;
  const n=L.account.balance;
  L.account.balance=0;
  (W.room.cell.state.atmCoins ||= {})[L.key]=n;
  dropCoins(L,n);
}
export function blastCaches(room,c,r,bust){
  for(const L of room.locks||[]){
    if(L.kind!=='wall_cache'||L.spilled)continue;
    const p=L.fragile||L.prop;
    if(Math.hypot(c.x-p.x,c.z-p.z)<r+1.4)openDevice(room,L,bust,c);
  }
}

