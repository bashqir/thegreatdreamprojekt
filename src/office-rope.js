import * as T from 'three';
import {W} from './state.js';
import {audio} from './audio.js';
import {breakPane} from './office-glass.js';

const cableMat=new T.MeshBasicMaterial({color:0x252432});
const cableGeo=new T.CylinderGeometry(.022,.022,1,5);
const ease=T.MathUtils.smoothstep;

export function windowEntry(pos){
  let best=null,score=Infinity;
  for(const pane of W.room.panes){
    if(pane.busy||pane.span<1.35||pane.h<1.85)continue;
    const n=pane.normal,land=pane.center.clone().setY(0).addScaledVector(n,1.85);
    if(land.distanceTo(W.player.pos)<4||W.enemies.some(e=>!e.dead&&e.pos.distanceTo(land)<.9))continue;
    const [i,j]=W.nav.cell(land.x,land.z);
    if(!W.nav.ok(i,j,false))continue;
    const start=pane.center.clone().setY(1.25).addScaledVector(n,.16);
    const tangent=new T.Vector3(n.z,0,-n.x);
    if([-.32,0,.32].some(k=>{
      const pt=start.clone().addScaledVector(tangent,k);
      return W.phys.ray(pt,n,2.1)||W.phys.ray(pt.setY(.77),n,2.1);
    }))continue;
    const dist=land.distanceToSquared(pos);
    if(dist<score){best={pane,land};score=dist;}
  }
  return best;
}

export function startWindow(e,slot,delay){
  const {pane,land}=slot,n=pane.normal;
  const anchor=pane.center.clone().addScaledVector(n,-1.08).setY(W.room.H+4);
  const line=new T.Mesh(cableGeo,cableMat);
  line.visible=false;W.room.group.add(line);
  const a=e.arrive={kind:'windowRope',t:-delay,dur:1.65,land,pane,line,anchor};
  pane.busy=true;
  e.pos.copy(land);e.group.visible=false;
  e.ch?.collider.setEnabled(false);
  e.yaw=Math.atan2(n.x,n.z);
  if(e.shadow)e.shadow.visible=false;
  a.release=()=>{
    line.removeFromParent();pane.busy=false;
    e.ch?.collider.setEnabled(true);
    if(e.shadow)e.shadow.visible=true;
    if(e.gun&&a.t<a.dur)e.gun.visible=false;
    e.rig.root.rotation.set(0,e.yaw,0);
  };
}
export function windowStep(e,dt){
  const a=e.arrive,{t,pane,line,anchor,land}=a,n=pane.normal;
  const down=ease(t,.24,.97),swing=ease(t,.89,1.53),settle=ease(t,1.26,1.59);
  if(!line.visible){line.visible=true;audio.syn('clank',{pos:pane.center,vol:.55});}
  const span=(anchor.y+.45)*Math.max(.005,ease(t,0,.36)*(1-ease(t,1.31,1.65)));
  line.scale.y=span;line.position.copy(anchor);line.position.y-=span/2;
  e.pos.copy(anchor).addScaledVector(n,2.93*swing);
  e.pos.y=1.02+(W.room.H+1)*(1-down)+.20*Math.sin(Math.PI*swing)-1.02*settle;
  if(swing>.23&&!pane.broken)breakPane(pane);
  e.group.position.copy(e.pos);
  const rig=e.rig;
  rig.locomotion(dt,0,0,0,{fall:true,runSpeed:5});rig.update(dt);
  const kick=ease(t,.86,1.12)*(1-ease(t,1.23,1.51)),tuck=Math.sin(Math.PI*settle);
  rig.root.rotation.set(-.64*kick+.52*tuck,e.yaw,.18*kick,'YXZ');
  for(const side of ['L','R']){
    const thigh=rig.bones['thigh'+side],shin=rig.bones['shin'+side];
    if(thigh)thigh.rotation.x-=kick*(side==='L'?1.05:1.27)+.65*tuck;
    if(shin)shin.rotation.x+=.98*tuck;
    const arm=rig.bones['upperarm'+side];
    if(arm&&t<1.14){
      const pole=arm.getWorldPosition(new T.Vector3()),grip=anchor.clone().setY(pole.y+(side==='L'?.24:-.12));
      pole.x+=(side==='L'?1:-1)*n.z*.44;pole.z-=(side==='L'?1:-1)*n.x*.44;
      rig.armIK(side,grip,pole,1-ease(t,.93,1.14));
    }
  }
  // Обе ладони на тросе. Ствол висит за спиной до выхода из переката.
  if(e.gun){
    if(t<1.46){
      const chest=rig.bones.chest;
      e.gun.visible=!!chest;
      if(chest){
        chest.getWorldPosition(e.gun.position).sub(e.group.position);
        const sling=rig.root.quaternion;
        e.gun.position.add(new T.Vector3(-.12,-.08,-.24).applyQuaternion(sling));
        e.gun.quaternion.copy(sling).multiply(new T.Quaternion().setFromEuler(new T.Euler(-1.02,Math.PI/2,0,'YXZ')));
      }
    }else e.holdGun(dt);
  }
  if(t<a.dur)return true;
  a.release();e.arrive=null;e.pos.copy(land);e.group.position.copy(land);
  if(e.ch){W.phys.placeCharacter(e.ch,land.x,e.ch.halfH+e.ch.radius+.02,land.z);e.ch.vy=0;e.ch.grounded=true;}
  audio.syn('thud',{pos:land,vol:.65});e.notice(W.player.pos,true);
  return false;
}
