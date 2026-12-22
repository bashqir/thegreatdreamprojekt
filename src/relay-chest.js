import * as THREE from 'three';
import { mat } from './ps1.js';

// Релейный сейф. Облицовка и светящаяся табличка общие для всех экземпляров.
let plate;
function panel() {
  if (plate) return plate;
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 24;
  const ctx = cv.getContext('2d');
  const box = (x,y,w,h,c) => { ctx.fillStyle = c; ctx.fillRect(x,y,w,h); };
  box(0,0,64,24,'#171725'); box(1,1,62,22,'#745562'); box(2,2,60,20,'#262437');
  for (const x of [4,46]) {
    for (let i=0;i<5;i++) {
      box(x,5+3*i,14,2,'#121423');
      box(x,5+3*i,12-2*i,1,i<3?'#ac80b8':'#eaa070');
    }
  }
  for (const x of [20,41]) { box(x,0,3,24,'#0e111f'); box(x,2,2,5,'#c29e82'); box(x,17,2,5,'#a37462'); }
  const glyph = ['01110','10001','00001','00010','00100','00000','00100'];
  glyph.forEach((s,y) => [...s].forEach((v,x) => { if (v==='1') box(27+x*2,5+y*2,2,2,'#f3cfff'); }));
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.minFilter = map.magFilter = THREE.NearestFilter; map.generateMipmaps = false;
  plate = new THREE.MeshBasicMaterial({ map });
  return plate;
}

export function relayChest() {
  const root = new THREE.Group(), lid = new THREE.Group();
  root.userData.prop = 'mystery_box';
  lid.name = 'relayLid'; lid.position.set(0,.53,-.33); root.add(lid);
  const dark = mat('metal_dark',0x77718b), trim = mat('metal',0xaf7963);
  const light = mat(null,0xd193ff,{ basic:true });
  function block(parent,w,h,d,x,y,z,m) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);
    mesh.position.set(x,y,z); parent.add(mesh);
  }
  block(root,.98,.12,.68,0,.06,0,dark);
  block(root,.94,.38,.62,0,.30,0,[dark,dark,light,dark,panel(),panel()]);
  for (const x of [-.44,.44]) block(root,.09,.43,.68,x,.31,0,trim);
  block(root,.94,.035,.61,0,.505,0,light);
  block(lid,1,.11,.70,0,.055,.33,dark);
  block(lid,.85,.055,.53,0,.135,.33,[trim,trim,panel(),dark,trim,trim]);
  for (const x of [-.36,.36]) block(lid,.06,.145,.69,x,.076,.33,trim);
  return root;
}
