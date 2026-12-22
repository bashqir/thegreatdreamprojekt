// Общие пиксельные материалы для осмотра, иконок и выпавших предметов.
import * as THREE from 'three';

const maps = new Map(), materials = new Map(), models = new Map();
function surface(name) {
  if (maps.has(name)) return maps.get(name);
  const c = document.createElement('canvas');
  c.width = 32; c.height = 24;
  const ctx = c.getContext('2d');
  const box = (x,y,w,h,color) => { ctx.fillStyle = color; ctx.fillRect(x,y,w,h); };
  const ink = '#20232a', pale = '#e6d9ac', rust = '#cd713d';
  const marker = name.startsWith('mark:');
  if (!marker) {
    box(0,0,32,24, name === 'ammo' ? '#62674a' : name === 'repair' ? '#35484b' : '#f3f0e9');
    for (let i = 0; i < 95; i++) box((i*19+i*i*3)%31, (i*7+Math.floor(i/4))%24, i%4 ? 1 : 2,1,'#462d1924');
    box(0,0,32,1,'#fff6cd66'); box(0,23,32,1,'#20171177');
    box(0,1,1,22,'#fff6cd38'); box(31,1,1,22,'#20171144');
    if (name === 'metal') {
      box(1,3,30,1,'#251e1938'); box(1,4,30,1,'#ffffff70');
      for (const x of [3,27]) for (const y of [6,19]) box(x,y,2,1,'#27282a78');
    }
    if (name === 'ammo' || name === 'repair') {
      box(0,5,32,2,ink); box(0,7,32,1,'#f8eab044');
      for (const x of [3,25]) {
        box(x,0,4,24,ink); box(x+1,0,2,23,'#484749');
        box(x,4,4,5,'#a5a18e'); box(x+1,6,2,2,ink);
      }
      box(8,9,16,12,name === 'ammo' ? pale : rust);
      if (name === 'ammo') {
        for (const x of [11,15,19]) {
          box(x,13,3,5,ink); box(x+1,11,1,2,ink); box(x,19,3,1,ink);
        }
        box(10,2,12,2,rust);
      } else {
        for (let i=0;i<8;i++) box(11+i,18-i,3,2,ink);
        box(17,11,2,4,ink); box(17,14,5,2,ink); box(21,13,2,2,ink);
        box(12,2,8,2,'#83cfb5');
      }
    }
  } else {
    // Маленькая пиктограмма с тёмной обводкой и стрелкой вниз.
    const [_, kind, color] = name.split(':');
    const glyph = ({
      ammo: ['.#.#.#.','.#.#.#.','.#.#.#.','.#.#.#.','.......','.#.#.#.'],
      hp: ['..###..','..###..','#######','#######','..###..','..###..'],
      repair: ['....#..','....#.#','...####','..##...','.##....','##.....'],
      bomb: ['...###.','..#....','.###...','#####..','#####..','.###...'],
      coin: ['..###..','.#...#.','.#.#.#.','.#.#.#.','.#...#.','..###..'],
    })[kind] || ['...#...','..###..','.##.##.','.##.##.','..###..','...#...'];
    box(7,0,18,16,ink); box(8,1,16,1,color);
    glyph.forEach((s,y) => [...s].forEach((p,x) => { if (p === '#') box(9+x*2,3+y*2,2,2,color); }));
    for (let i=0;i<6;i++) { box(9+i,16+i,14-2*i,1,ink); if(i<5) box(11+i,16+i,10-2*i,1,color); }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false;
  maps.set(name,t); return t;
}

export function lootSurface(name, color = 0xffffff) {
  const key = name + ':' + color;
  if (!materials.has(key)) materials.set(key, new THREE.MeshLambertMaterial({ color, map: surface(name) }));
  return materials.get(key);
}

export function supplyCase(kind) {
  if (!models.has(kind)) {
    const g = new THREE.Group();
    const box = (w,h,d,x,y,z,m) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);
      o.position.set(x,y,z); g.add(o);
    };
    const kit = kind === 'repair', w = kit ? .16 : .11, d = kit ? .075 : .06;
    const shell = lootSurface('metal', kit ? 0x375257 : 0x656945), face = lootSurface(kind);
    box(w,.08,d,0,0,0,[shell,shell,shell,shell,face,face]);
    if (kit) {
      const trim = lootSurface('grain',0x22262b);
      for (const x of [-.03,.03]) box(.012,.022,.018,x,.05,0,trim);
      box(.072,.012,.018,0,.063,0,trim);
    }
    models.set(kind,g);
  }
  return models.get(kind).clone();
}

export function dropMark(kind, y) {
  const color = ({ ammo:'#ffca60', hp:'#ff746b', repair:'#85f7ce', bomb:'#ff9559', coin:'#ffd564' })[kind] || '#c3aeff';
  const key = 'mark:' + kind + ':' + color;
  if (!materials.has(key)) materials.set(key, new THREE.SpriteMaterial({ map: surface(key), depthWrite:false, fog:true }));
  const sprite = new THREE.Sprite(materials.get(key));
  const size = kind === 'coin' ? .23 : .34;
  sprite.scale.set(size,size*.75,1); sprite.position.y = y;
  return sprite;
}
