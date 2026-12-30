import * as THREE from 'three';
import { W, emit } from './state.js';
import { audio } from './audio.js';
import { rand, pick } from './util.js';
import { explode, destroyProp } from './combat.js';

const displays = [];
function counter(n) {
  if (displays[n]) return displays[n];
  const canvas = document.createElement('canvas');
  canvas.width = 48; canvas.height = 32;
  const g = canvas.getContext('2d');
  g.fillStyle = '#09141c'; g.fillRect(0,0,48,32);
  g.fillStyle = n ? '#80ffff' : '#ffb439';
  g.fillRect(0,0,48,1); g.fillRect(0,31,48,1);
  const digits = ['111101101101111','010110010010111','111001111100111','111001111001111','101101111001001','111100111001111'];
  [0,n].forEach((d,i) => {
    for (let j=0;j<15;j++) if (digits[d][j]==='1') g.fillRect(10+i*16+(j%3)*4,4+Math.floor(j/3)*4,4,4);
  });
  for(let i=0;i<5;i++) {
    if(i===n) g.fillStyle='#34434a';
    g.fillRect(5+i*8,26,6,3);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.minFilter = map.magFilter = THREE.NearestFilter;
  map.colorSpace = THREE.SRGBColorSpace;
  return displays[n] = new THREE.SpriteMaterial({map,depthWrite:false});
}

export class Fabricator {
  constructor(pr, spawn) {
    this.pr = pr; pr.fabricator = this; pr.nobreak = false;
    this.spawn = spawn;
    this.pos = pr.obj.position.clone();
    this.kind = pr.o.fabType || 'normal';
    this.heavy = this.kind === 'heavy';
    this.def = {nm: this.heavy ? 'Большой фабрикатор' : this.kind === 'shield' ? 'Защищённый фабрикатор' : 'Мобильный фабрикатор', role:'nest'};
    this.isNest = this.aware = true;
    this.hp = this.maxHp = (140 + W.run.zoneIdx * 60) * (this.heavy ? 1.6 : 1);
    this.t = this.heavy ? rand(6,8) : rand(2,4);
    this.scan = new THREE.Mesh(new THREE.BoxGeometry(1.05,.034,.89),new THREE.MeshBasicMaterial({color:0xbfffff}));
    pr.obj.add(this.scan);
    if(this.kind === 'shield') {
      this.stock = pr.room.cell.state.fabStock ||= {};
      this.remaining = this.stock[pr.key] ?? 5;
      this.sign = new THREE.Sprite(counter(this.remaining));
      this.sign.scale.set(1.38,.92,1); this.sign.position.y = 2.56;
      pr.obj.add(this.sign);
      this.field = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5,1),
        new THREE.MeshBasicMaterial({color:0x36dfff, transparent:true, opacity:.22, depthWrite:false}));
      this.field.position.y = .94;
      this.field.scale.y = .9;
      this.field.visible = !!this.remaining;
      this.scan.visible = !!this.remaining;
      pr.obj.add(this.field);
    }
  }
  at(y) { return this.pos.clone().setY(this.pos.y + y*this.pr.s); }
  chestPos() { return this.at(1); }
  headPos() { return this.at(1.85); }
  hitbox() {
    if(this.dead) return null;
    return {head:null,caps:[[this.at(.8),this.at(1.2),.82*this.pr.s]]};
  }
  notice() {}
  hear() {}
  damage(d,o={}) {
    if(this.dead || !(d>0)) return;
    W.fx.sparks(o.point || this.chestPos(),5);
    if(this.remaining) { this.field.material.opacity = W.noFlash ? .25 : .54; return; }
    this.hp -= d;
    emit('enemyHit',this,d,o);
    if(this.hp>0) return;
    this.dead = true;
    this.remove();
    destroyProp(this.pr,null,this.chestPos());
    explode(this.chestPos(),3,30,'world');
    emit('enemyKilled',this,o);
  }
  outlet() {
    const start = this.pr.rot;
    for(const radius of [1.95*this.pr.s,3.5,5,7]) for(let i=0;i<12;i++){
      const a = start + (i%2 ? -1 : 1)*Math.ceil(i/2)*Math.PI/6;
      const p = this.pos.clone();
      p.x += radius*Math.sin(a); p.z += radius*Math.cos(a);
      if(!W.nav.ok(...W.nav.cell(p.x,p.z),false) || p.distanceTo(W.player.pos)<1.6) continue;
      if(W.enemies.every(e=>e.dead || e.pos.distanceTo(p)>1.45)) return p;
    }
    // В тесной авторской комнате выходы могут быть застроены со всех сторон.
    if (this.remaining) {
      const p = W.nav.randomFree(W.player.pos, 3);
      if (p && W.nav.ok(...W.nav.cell(p.x,p.z),false) &&
          W.enemies.every(e=>e.dead || e.pos.distanceTo(p)>1.45)) return p;
    }
  }
  update(dt) {
    if(this.dead || this.remaining===0) return;
    this.scan.position.y = 1.13 + .45*Math.sin(W.time*5);
    if(this.field) this.field.material.opacity = Math.max(.19,this.field.material.opacity-dt*1.6);
    this.t -= dt;
    if(this.t>0) return;
    this.t = .5;
    if(W.enemies.filter(e=>!e.dead && !e.removed && !e.isNest).length>=8) return;
    const pos = this.outlet();
    if(!pos) return;
    const pool = this.heavy ? ['Warden'] : ['Splice','hound','drone','Splice'];
    if(this.heavy && W.run.zoneIdx>=2) for(const t of ['Bastion','Granit'])
      if(!W.enemies.some(e=>!e.dead && e.type===t)) pool.push(t);
    const e = this.spawn(pick(pool),pos,{aware:true});
    e.notice(W.player.pos,true);
    this.t = this.heavy ? rand(11,14) : rand(4,6.5);
    W.fx.smoke(e.chestPos(),6);
    W.fx.sparks(this.chestPos(),10);
    audio.syn('metal',{pos:this.pos,vol:.72});
    if(this.remaining){
      this.stock[this.pr.key] = --this.remaining;
      this.sign.material = counter(this.remaining);
      if(!this.remaining){
        this.field.visible = this.scan.visible = false;
        W.fx.sparks(this.headPos(),18);
      }
    }
  }
  remove() {
    this.sign?.removeFromParent();
    for(const obj of [this.field,this.scan]) if(obj?.parent) {
      obj.removeFromParent(); obj.geometry.dispose(); obj.material.dispose();
    }
  }
}
