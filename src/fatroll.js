// Фаза, угол корпуса и углы бёдер и голеней от вертикали в плоскости движения.
// Ноги идут вразнобой после шлепка, затем колени подбираются для второго толчка.
const POSE = [
  [0,    0,    3.14,3.14,3.14,3.14],
  [.14,  .68,  2.26,3.65,2.1, 3.8],
  [.23,  1.65, 2.63,4.56,2.8, 4.7],
  [.32,  3.22, 4.4, 6.35,4.65,6.17],
  [.405, 4.66, 5.85,6.68,6.17,7.36],
  [.46,  4.86, 6.52,7.02,6.05,6.68],
  [.54,  4.72, 6.15,7.52,6.85,7.1],
  [.62,  4.8,  6.66,7.23,6.28,7.6],
  [.68,  4.62, 5.94,7.54,6.1, 7.79],
  [.78,  5.93, 7.15,9.52,7.35,9.4],
  [.86,  7.01, 7.82,10.05,7.95,10.2],
  [1,    6.28, 9.42,9.42,9.42,9.42],
];
export const SLAP = POSE[4][0];
const smooth = x => { x=Math.min(1,Math.max(0,x)); return x*x*(3-2*x); };
const bump = (u,center,width) => smooth(1-Math.abs(u-center)/width);

export function flopPose(p,u) {
  const rig=p.rig, bones=rig.bones;
  const w=smooth(u/.15)*smooth((1-u)/.15);
  if (!w || !bones.hips || !bones.head) return;
  let i=1;
  while (POSE[i][0]<u) i++;
  const a=POSE[i-1], b=POSE[i], k=smooth((u-a[0])/(b[0]-a[0]));
  const angle=j=>a[j]+(b[j]-a[j])*k;
  const forward=p.forward(), axis=forward.clone().set(forward.z,0,-forward.x);
  const point=key=>bones[key].getWorldPosition(p.pos.clone());
  const delta=(from,to,goal)=>{
    const v=point(to).sub(point(from));
    const d=goal-Math.atan2(v.dot(forward),v.y);
    return Math.atan2(Math.sin(d),Math.cos(d))*w;
  };
  const root=rig.root;
  const hips=point('hips');
  root.rotateX(delta('hips','head',angle(1)));
  root.updateMatrixWorld(true);
  root.position.add(hips.sub(point('hips')));
  root.updateMatrixWorld(true);
  const flat=smooth((u-.32)/.09)*smooth((.76-u)/.1);
  for(const [side,index,sign] of [['L',2,1],['R',4,-1]]) {
    const thigh='thigh'+side, shin='shin'+side;
    rig.bend(thigh,axis,delta(thigh,shin,angle(index)));
    rig.bend(shin,axis,delta(shin,'foot'+side,angle(index+1)));
    rig.bend(thigh,forward,sign*.19*flat);
    rig.bend('upperarm'+side,forward,sign*.64*flat);
  }
  // Опора последовательно переходит с ботинок на плечи, спину и обратно.
  let low=Infinity;
  for(const key of ['footL','footR','shinL','shinR','hips','chest','head','handL','handR']) {
    const radius=key==='head' ? .19 : key==='hips'||key==='chest' ? .15 : .075;
    low=Math.min(low,point(key).y-p.pos.y-radius);
  }
  root.position.y+=-low*w+.065*bump(u,.46,.055);
  root.updateMatrixWorld(true);
}

export function flopCamera(cam,u) {
  cam.rotateX(-.11*bump(u,.22,.21)+.36*bump(u,.485,.18)+.21*bump(u,.61,.16)
    -.135*bump(u,.82,.16));
  cam.rotateZ(.14*bump(u,.38,.24)-.075*bump(u,.56,.14)+.055*bump(u,.81,.16));
}
