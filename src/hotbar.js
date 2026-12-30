import { input, bindings, keyName } from './input.js';
import { drawBlade } from './blade.js';
import { W } from './state.js';
import * as THREE from 'three';
import { itemModel, ITEMS, setIcon, stackCount, isGun } from './loot.js';

const slots = ['primary','secondary','electro','melee','gadget'];
const grids = ['pockets','backpack','secure'];
const keys = Array.from({length:10},(_,i)=>'w'+((i+1)%10));
const storage = 'hood_hotbar_v1';
let refs = [], refresh = 0;
try {
  const saved = JSON.parse(localStorage.getItem(storage));
  if (Array.isArray(saved)) refs = saved.slice(0,10);
} catch {}
const currentBar = () => W.run?.lesson?.bar || refs;
function save(i,ref,panels) {
  if(W.run?.lesson){
    const lesson=W.run.lesson, previous=lesson.bar[i];
    if(previous?.gun && !lesson.bar.some((r,j)=>i!==j && r?.gun===previous.gun)
        && equipped(previous,k=>W.player.slots[k]?.id)){
      if(!ref)return;
      const free=keys.findIndex((_,j)=>!lesson.bar[j]);
      if(free<0)return;
      lesson.bar[free]=previous;
    }
    lesson.bar[i]=ref;
    refresh=0; renderBar(panels); return;
  }
  refs[i]=ref;
  try { localStorage.setItem(storage,JSON.stringify(refs)); } catch {}
  refresh=0;
  renderBar(panels);
}
function equipped(ref,gun) {
  return ref?.gun && slots.slice(0,3).find(k=>gun(k)===ref.gun);
}
function resolve(ref,inv) {
  let first=null, count=0;
  for (const k of grids) {
    const G=inv[k];
    if (!G) continue;
    for (const it of G.items) if (!it.hid && !it.personal && !it.g?.base && !it.base && it.id===ref.id && it.gun===ref.gun) {
      if (!first || it.uid===ref.uid) first={it,G};
      count+=stackCount(it);
    }
  }
  return first && {...first,count};
}
// A saved shortcut is a preference, never an item in its own right.
function lookup(i,inv,gear) {
  const ref=currentBar()[i];
  if(ref) {
    const found=resolve(ref,inv);
    if(found) return {...found,bound:true};
    const slot=slots.find(k=>{
      const it=gear(k);
      return it && it.id===ref.id && it.gun===ref.gun;
    });
    if(slot) return {slot,it:gear(slot),bound:true};
  }
  const slot=!W.run?.lesson && slots[i], it=slot && gear(slot);
  return it ? {slot,it} : null;
}
function liveItem(p,k) {
  const g=p.slots[k];
  return g ? (g.base ? null : {id:'gun',gun:g.id}) : W.run.gear?.[k];
}
function label(i) { return keyName(bindings.keys(keys[i]).find(Boolean)); }
function draw(el,it,count) {
  const sig=(it?.id||'')+':'+(it?.gun||'')+':'+count;
  if (el.dataset.sig===sig) return;
  el.dataset.sig=sig;
  el.replaceChildren();
  if (!it) return;
  const img=document.createElement('img');
  setIcon(img,it);
  el.append(img);
  if (count!=null) {
    const n=document.createElement('b');
    n.textContent=count;
    el.append(n);
  }
}
export function renderBar(P) {
  const rack=P.primary?.el?.closest('#gunRack,#ri_gunRack');
  if (!rack) return;
  const inv=Object.fromEntries(grids.map(k=>[k,P[k]?.G]));
  keys.forEach((key,i)=>{
    let cell=rack.children[i];
    if (!cell) {
      cell=document.createElement('div');
      cell.className='rk';
      cell.innerHTML='<i></i>';
      rack.append(cell);
    }
    cell.dataset.hotbar=i;
    cell.firstElementChild.textContent=label(i);
    let box=cell.querySelector('.quickIcon');
    if (!box) {
      box=document.createElement('div');
      box.className='quickIcon islot';
      cell.append(box);
    }
    const hit=lookup(i,inv,k=>{const it=P[k]?.get();return it?.g?.base ? null : it;});
    const bound=!!hit?.bound;
    cell.classList.toggle('bound',bound);
    box.hidden=!bound && !!slots[i] && !W.run?.lesson;
    cell.classList.toggle('lessonSlot',!!W.run?.lesson);
    if (!bound) { draw(box,null); box.oncontextmenu=box.onpointerenter=null; return; }
    const it=hit.it;
    draw(box,it,isGun(it)||it.id==='cyberkatana'?null:hit.count??stackCount(it));
    box.onpointerenter=()=>P.primary.inspect?.(it,'');
    box.oncontextmenu=e=>{ e.preventDefault(); save(i,null,P); };
  });
}
export const canBind = (from,it) => grids.includes(from) && !it.hid && !it.personal && !it.g?.base && !it.base &&
  !!(ITEMS[it.id]?.use || it.id==='multitool' || it.id==='grenade' || it.id==='cyberkatana' || isGun(it));
export function bindBar(cell,from,it,P) {
  if (!canBind(from,it)) return false;
  save(+cell.dataset.hotbar,{id:it.id,gun:it.gun,uid:it.uid},P);
  return true;
}
let bar;
function fitHUD() {
  const left=document.getElementById('hudL').getBoundingClientRect();
  const right=document.getElementById('hudR').getBoundingClientRect();
  const gap=right.left-left.right-16;
  const raised=gap<315;
  const width=Math.min(innerHeight*.56+27,innerWidth*.58,raised ? innerWidth-16 : gap);
  const mid=raised ? innerWidth/2 : Math.max(left.right+8+width/2,Math.min(innerWidth/2,right.left-8-width/2));
  bar.style.width=width+'px';
  bar.style.left=mid+'px';
  bar.style.bottom=raised ? Math.ceil(innerHeight-Math.min(left.top,right.top)+6)+'px' : '';
}
function paint(p) {
  if (!bar) {
    bar=document.createElement('div');
    bar.id='quickHUD';
    const hud=document.getElementById('hud');
    hud.append(bar);
    const resize=new ResizeObserver(fitHUD);
    for(const node of [hud,document.getElementById('hudL'),document.getElementById('hudR')]) resize.observe(node);
    fitHUD();
    bar.innerHTML='<div><i></i><div class="quickIcon"></div></div>'.repeat(10);
  }
  keys.forEach((k,i)=>{
    const cell=bar.children[i], hit=lookup(i,W.run.inv||{},s=>liveItem(p,s)), it=hit?.it;
    const n=it && !isGun(it) && it.id!=='cyberkatana' ? hit.count??stackCount(it) : null;
    const name=label(i);
    if(cell.firstChild.textContent!==name) cell.firstChild.textContent=name;
    cell.classList.toggle('active',p.quickItem ? i===p.quickItem.i : !!it && (hit.slot===p.active || it===p.packItem && p.active==='pack'));
    draw(cell.lastChild,it,n);

  });
}
const previews = new Map();
function preview(it) {
  if (previews.has(it.id)) return previews.get(it.id);
  const {obj,view}=itemModel(it);
  const node=new THREE.Group();
  node.add(obj);
  // Centre the actual rotated mesh over the palm and ground its lowest vertex.
  obj.rotateY(view==='iso' ? -.52 : -.22);
  const bounds=new THREE.Box3().setFromObject(obj,true);
  const center=bounds.getCenter(new THREE.Vector3());
  center.y=bounds.min.y;
  obj.position.sub(center);
  const size=bounds.getSize(new THREE.Vector3());
  const span=it.id==='grenade' ? .17 : .215;
  node.userData.baseScale=span/Math.max(.001,size.x,size.y,size.z);
  previews.set(it.id,node);
  return node;
}

const v=(x,y,z)=>new THREE.Vector3(x,y,z);
const worldUp=v(0,1,0);
export function positionQuickItem(p,cam) {
  const q=p.quickItem, node=q?.node;
  if (!node) return;
  node.visible=!p.dead && !p.hack && !p.blade && !p.cook && !W.debugCam && !p.parkour;
  if (!node.visible) return;
  const rig=p.rig, arm=rig.bones.upperarmR, hand=rig.bones.handR;
  const t=W.time-q.start, rise=Math.max(0,1-t/.24)**2;
  const basis=node.quaternion;
  if (p.fp) basis.copy(cam.quaternion);
  else basis.setFromAxisAngle(worldUp,p.yaw+Math.PI);
  basis.multiply(new THREE.Quaternion().setFromAxisAngle(v(1,0,0),-.08*rise+.024*Math.sin(t*3)));
  const dir=(x,y,z)=>v(x,y,z).applyQuaternion(basis);
  const up=dir(0,1,0), fingers=dir(-.45,0,-1).normalize();
  const shoulder=arm.getWorldPosition(v());
  let wrist;
  if (p.fp) {
    const h=.34*Math.tan(cam.fov*Math.PI/360);
    const palm=dir(Math.min(.67,.52*cam.aspect)*h,(-.69-.75*rise+.012*Math.sin(t*4))*h,-.34).add(cam.position);
    const lengths=rig.armLen.R;
    // Keep the palm centred even when the arm stretches during a sprint.
    let k=1.45;
    for(let i=0;i<2;i++) {
      wrist=palm.clone().addScaledVector(fingers,-.079*k);
      k=THREE.MathUtils.clamp(shoulder.distanceTo(wrist)*1.08/(lengths[0]+lengths[1]),1.45,2.6);
    }
    rig.armK ??= {L:1,R:1};
    rig.armK.R=k;
    p._armK=true;
    arm.scale.setScalar(k);
    arm.updateMatrixWorld(true);
  } else wrist=dir(.01,-.16-.17*rise,-.39).add(shoulder);
  rig.armIK('R',wrist,dir(.48,-.64,.18).add(wrist),1);
  rig.handAlong('R',fingers);
  rig.handRoll('R',up);
  if (p.fp) rig.snapHand('R',wrist);
  // Sanko's glove extends 18 mm along local -Z at native scale.
  const scale=hand.getWorldScale(v()).x;
  hand.getWorldPosition(node.position);
  node.position.addScaledVector(fingers,.079*scale).addScaledVector(up,.019*scale+.002);
  node.position.sub(p.group.position);
  node.scale.setScalar(node.userData.baseScale*(p.fp ? 1 : .72));
}
function selectItem(p,i,it) {
  if (p.cook || p.blade || p.throwT>0) return;
  const node=preview(it);
  p.group.add(node);
  p.quickItem={i,node,start:W.time};
  p._gunCam=null;
  p.pulseShot=null;
  p.showGun(false);
}
function getHeld(p,i) {
  return lookup(i,W.run.inv||{},s=>liveItem(p,s));
}
export function tickBar(p,use) {
  const now=performance.now();
  let changed=false;
  if (p.blockQuickFire && !input.held('fire')) p.blockQuickFire=false;
  for (let i=0;i<keys.length;i++) if (input.pressed(keys[i])) {
    const hit=getHeld(p,i);
    if (!hit || p.blade) break;
    const old=p.quickItem;
    p.clearQuickItem();
    if (isGun(hit.it)) {
      if(hit.G) { if(!W.run.hub || p.inRange) use(hit,keys[i]); }
      else if(p.active!==hit.slot) p.equip(hit.slot);
    } else if (!W.run.hub && old?.i!==i) {
      if(hit.it.id==='cyberkatana') drawBlade(p,i);
      else if(ITEMS[hit.it.id]?.cat==='med') use(hit,keys[i]);
      else selectItem(p,i,hit.it);
    }
    changed=true;
    break;
  }
  if (p.quickItem) {
    const {i}=p.quickItem, hit=getHeld(p,i);
    if(p.quickItem.sword) {
      if(hit?.it.id!=='cyberkatana'||W.run.hub||input.pressed('bomb')) p.clearQuickItem();
      else if(!changed && input.pressed('fire')) p.slash();
    } else if (!hit || previews.get(hit.it.id)!==p.quickItem.node || p.blade || input.pressed('bomb')) {
      p.clearQuickItem();
    } else if (!changed && input.pressed('fire')) {
      p.blockQuickFire=true;
      if (hit.G) use(hit,'fire');
      else p.quickGrenade={key:'fire'};
      if (hit.it.id!=='multitool' || p.hack) p.clearQuickItem();
      refresh=0;
    }
  }
  const gun=p.gun();
  if (changed || p.barGun!==gun || p.barSlot!==p.active || p.barIndex!==p.quickItem?.i || !p.barUntil) {
    p.barGun=gun;
    p.barSlot=p.active;
    p.barIndex=p.quickItem?.i;
    p.barUntil=now+5000;
    refresh=0;
  }
  if (now>=p.barUntil) { bar?.classList.add('asleep'); return; }
  if (now>=refresh) { paint(p); bar.classList.remove('asleep'); refresh=now+120; }
}
