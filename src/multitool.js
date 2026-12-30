import { Vector3 } from 'three';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';

// Metres, front +Z. Pass elapsed game seconds to update().
export async function loadMultitool() {
  const url = new URL('../assets/multitool/multitool.glb', import.meta.url);
  const { scene: model } = await new GLTFLoader().loadAsync(url.href);
  const skull = model.getObjectByName('skull');
  const glass = model.getObjectByName('glass');
  for (const mesh of [glass, skull]) {
    mesh.material.depthWrite = false;
    mesh.material.forceSinglePass = true;
  }
  skull.renderOrder = 1;
  const atlas = skull.material.map;
  function update(seconds) {
    const frame = Math.floor(seconds * 12) & 7;
    atlas.offset.set((frame % 4) / 4, frame >= 4 ? .5 : 0);
  }
  function dispose() {
    model.removeFromParent();
    model.traverse(mesh => {
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      mesh.material.map.dispose();
      mesh.material.dispose();
    });
  }
  return { model, update, dispose };
}




export function canHack(p) {
  return !( p.hack || p.dead || p.rolling || p.parkour || p.pull || p.wallT > 0 ||
      p.cook || p.throwT > 0 || p.blade || p.drawAction || p.gun()?.reloading || p.pulseShot ||
      p.rig.over?.a.getClip().name === 'Kick');
}
export function beginHack(p, tool, target) {
  if(!tool || !canHack(p))return;
  p.hack = { tool, target, time: 0, fp: p.fp, pitch: p.camPitch };
  p.fp = true;
  p._gunCam = null;
  p.showGun(false);
  document.getElementById('hudX').style.visibility = 'hidden';
}

export function endHack(p) {
  if (!p.hack) return;
  p.hack.challenge?.close();
  if(p.hack.manual){p.hack=null;return;}
  const { tool, fp, pitch } = p.hack;
  tool.model.removeFromParent();
  tool.model.position.set(0,0,0);
  tool.model.quaternion.identity();
  tool.update(0);
  p.hack = null;
  p.fp = fp;
  p.camPitch = pitch;
  p.showGun(true);
  document.getElementById('hudX').style.visibility = '';
}

// Called after the FP camera has settled, using the same basis for both wrists.
export function holdPhone(p, cam) {
  const { tool, time } = p.hack;
  const phone = tool.model, rig = p.rig;
  if (!phone.parent) p.group.parent.add(phone);
  const u = Math.min(1, time / .32);
  const down = 1 - u * u * (3 - 2 * u);
  phone.position.set(.085 * down, -.007 - .31 * down, -.245 - .06 * down)
    .applyQuaternion(cam.quaternion).add(cam.position);
  phone.quaternion.copy(cam.quaternion);
  phone.rotateX(-.42 * down);
  phone.rotateZ(-.15 * down + .012 * Math.sin(time * 3));
  tool.update(time);
  rig.armK ??= { L: 1, R: 1 };
  p._armK = true;
  const vector = (x,y,z) => new Vector3(x,y,z).applyQuaternion(phone.quaternion);
  for (const [side, sign] of [['L',-1],['R',1]]) {
    const wrist = vector(.080 * sign, -.146, .045).add(phone.position);
    const arm = rig.bones['upperarm' + side], lengths = rig.armLen[side];
    const reach = arm.getWorldPosition(new Vector3()).distanceTo(wrist);
    rig.armK[side] = Math.min(2.6, Math.max(1.45, reach * 1.08 / (lengths[0] + lengths[1])));
    arm.scale.setScalar(rig.armK[side]);
    arm.updateMatrixWorld(true);
    rig.armIK(side, wrist, vector(.4 * sign, -.55, .28).add(wrist));
    rig.handAlong(side, vector(-.13 * sign, 1, -.53).normalize(), 1);
    rig.handRoll(side, vector(-sign, 0, 0), 1);
    rig.snapHand(side, wrist);
  }
}
