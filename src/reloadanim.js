// Перезарядка руками: у каждого типа ствола своя — магазин, короб, батарея, патроны по одному с помпой,
// переломка двустволки, барабан, снаряд в дуло (ракета, курица). Ствол наклоняется, вторая рука ходит
// по ключевым точкам (гнездо, подсумок, затвор), в руке — блочная модель магазина / патрона / батареи,
// старый магазин и гильзы падают на пол и через несколько секунд исчезают.
import * as THREE from 'three';
import { W } from './state.js';
import { audio } from './audio.js';
import { mat } from './ps1.js';
import { resetLMG, reloadLMG } from './lmg.js';
import { reloadMotion, syncPlan } from './viewmotion.js';
import { pistolHand } from './sidearms.js';
import {shellPlan,shellPose,shellHand} from './pump.js';
import { carbinePlan, carbinePose, carbineHand } from './carbine.js';
import { CIVAR } from './civar-motion.js';
import { clamp } from './util.js';

const sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
// какой ствол как заряжается
const STYLE = {
  pistol: 'grip', ricochet: 'cyl', vanquish: 'cyl', epistol: 'cell', eshotgun: 'cell', railgun: 'cell',
  smg: 'mag', carbine: 'mag', sniper: 'mag', lmg: 'box', xbow: 'clip',
  shotgun: 'shell', dbl: 'break', rocket: 'rocket', chicken: 'chicken',
};
export const reloadStyle = (id) => STYLE[id] || 'mag';

// ---------------------------------------------------------------- блочные модели
let chickTex = null;
function chickenSprite(size = 0.26) {
  if (!chickTex) { chickTex = new THREE.TextureLoader().load('assets/sprites/chicken.png'); chickTex.magFilter = THREE.NearestFilter; chickTex.minFilter = THREE.NearestFilter; chickTex.colorSpace = THREE.SRGBColorSpace; }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: chickTex, alphaTest: 0.5, fog: true }));
  s.scale.set(size, size, 1); return s;
}
export { chickenSprite };
const G = {};
const geo = (k, f) => (G[k] ||= f());
function item(kind) {
  const g = new THREE.Group();
  const add = (gm, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(gm, m); o.position.set(x, y, z); g.add(o); return o; };
  const metal = mat(null, 0x2b2e33), dark = mat(null, 0x1b1c1f), brass = mat(null, 0xc9a04a), red = mat(null, 0xb3261e), olive = mat(null, 0x4f5a2e);
  switch (kind) {
    case 'grip': add(geo('pmag', () => new THREE.BoxGeometry(0.022, 0.075, 0.034)), metal); add(geo('pmag2', () => new THREE.BoxGeometry(0.018, 0.008, 0.026)), brass, 0, 0.04, 0); break;
    case 'mag': add(geo('rmag', () => new THREE.BoxGeometry(0.026, 0.1, 0.05)), dark, 0, -0.01, 0); add(geo('rmag2', () => new THREE.BoxGeometry(0.02, 0.008, 0.04)), brass, 0, 0.044, 0); break;
    case 'box': add(geo('lbox', () => new THREE.BoxGeometry(0.07, 0.075, 0.1)), olive); add(geo('lbelt', () => new THREE.BoxGeometry(0.012, 0.012, 0.09)), brass, 0.035, 0.035, 0); break;
    case 'clip': add(geo('bclip', () => new THREE.BoxGeometry(0.04, 0.03, 0.16)), mat(null, 0x5a3a22)); add(geo('btip', () => new THREE.BoxGeometry(0.03, 0.01, 0.02)), metal, 0, 0.018, 0.08); break;
    case 'cell': add(geo('cell', () => new THREE.BoxGeometry(0.03, 0.06, 0.045)), metal); add(geo('cellg', () => new THREE.BoxGeometry(0.032, 0.014, 0.047)), mat(null, 0x7ff6ff, { basic: true }), 0, 0.01, 0); break;
    case 'shell': g.userData.hull=true; add(geo('shell', () => new THREE.CylinderGeometry(0.011, 0.011, 0.05, 6)), red); add(geo('shellb', () => new THREE.CylinderGeometry(0.012, 0.012, 0.012, 6)), brass, 0, -0.025, 0); break;
    case 'shell2': for (const x of [-0.012, 0.012]) { add(geo('shell', () => new THREE.CylinderGeometry(0.011, 0.011, 0.05, 6)), red, x); add(geo('shellb', () => new THREE.CylinderGeometry(0.012, 0.012, 0.012, 6)), brass, x, -0.025, 0); } break;
    case 'casing': add(geo('cas', () => new THREE.CylinderGeometry(0.005, 0.005, 0.02, 5)), brass); break;
    case 'hull': add(geo('hull', () => new THREE.CylinderGeometry(0.011, 0.011, 0.045, 6)), mat(null, 0x7a2a22)); break;
    case 'loader': add(geo('ldr', () => new THREE.CylinderGeometry(0.024, 0.024, 0.02, 6)), metal); add(geo('ldr2', () => new THREE.CylinderGeometry(0.02, 0.02, 0.018, 6)), brass, 0, 0.016, 0); break;
    case 'rocket': { const b = add(geo('rkt', () => new THREE.CylinderGeometry(0.04, 0.04, 0.24, 6)), olive); b.rotation.x = Math.PI / 2; const c = add(geo('rktc', () => new THREE.ConeGeometry(0.04, 0.09, 6)), red, 0, 0, 0.16); c.rotation.x = Math.PI / 2; break; }
    case 'chicken': g.add(chickenSprite(0.24)); break;
  }
  g.traverse((o) => { o.castShadow = false; });
  return g;
}

// ---------------------------------------------------------------- упавшее на пол
const dropped = [];
function drop(kind, at, vel, spin = 6) {
  const o = typeof kind === 'string' ? item(kind) : kind; o.position.copy(at); W.scene.add(o);
  dropped.push({ o, v: vel.clone(), w: new THREE.Vector3((Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin), t: 0, floor: (W.player ? W.player.pos.y : 0) + 0.02, rest: false });
  while (dropped.length > 24) { const d = dropped.shift(); W.scene.remove(d.o); }
}
export function updateDropped(dt) {
  for (let i = dropped.length - 1; i >= 0; i--) {
    const d = dropped[i]; d.t += dt;
    if (!d.rest) {
      d.v.y -= 9.8 * dt; d.o.position.addScaledVector(d.v, dt);
      d.o.rotation.x += d.w.x * dt; d.o.rotation.y += d.w.y * dt; d.o.rotation.z += d.w.z * dt;
      if (d.o.position.y <= d.floor) {
        d.o.position.y = d.floor;
        if (Math.abs(d.v.y) > 1.2) { d.v.y *= -0.3; d.v.x *= 0.5; d.v.z *= 0.5; d.w.multiplyScalar(0.5); if (audio.ready && d.t < 2) {
          if (!d.o.userData.hull) audio.syn('metal', { pos: d.o.position.clone(), vol: 0.12, pitch: 2.2 });
          else if(!d.sounded){audio.shotgun('floor',.12,d.o.position.clone());d.sounded=true;}
        } }
        else { d.rest = true; d.o.rotation.x = Math.round(d.o.rotation.x / (Math.PI / 2)) * (Math.PI / 2); d.o.rotation.z = Math.round(d.o.rotation.z / (Math.PI / 2)) * (Math.PI / 2); }
      }
    }
    if (d.t > 8) { W.scene.remove(d.o); dropped.splice(i, 1); }
  }
}
export function clearDropped() { for (const d of dropped) W.scene.remove(d.o); dropped.length = 0; }

// ---------------------------------------------------------------- сценарии
// ключи левой (второй) руки: [u, точка, сдвиг]; события: [u, что]
// точки: sup (обычный хват), well (гнездо магазина), belt (подсумок на поясе), slide (затвор), port (окно дробовика),
// pump (цевьё), breech (казённик двустволки), cyl (барабан), back (за плечом), muzF (перед дулом), muz (дуло)
const PLAN = {
  grip: { roll: 0.35, up: 0.1, keys: [[0, 'sup'], [0.12, 'well'], [0.22, 'well', -0.07], [0.42, 'belt'], [0.52, 'belt'], [0.68, 'well', -0.06], [0.74, 'well'], [0.84, 'slide'], [0.9, 'slide', 0, -0.05], [1, 'sup']], ev: [[0.22, 'drop'], [0.48, 'grab'], [0.74, 'insert'], [0.89, 'rack']] },
  civar: { ev:[[3/98,'lift'],[19/98,'release'],[43/98,'insert'],[63/98,'rack'],[69/98,'snap']] },
  mag: { roll: 0.45, up: 0.15, keys: [[0, 'sup'], [0.12, 'well'], [0.22, 'well', -0.09], [0.42, 'belt'], [0.52, 'belt'], [0.68, 'well', -0.07], [0.75, 'well'], [0.85, 'slide'], [0.91, 'slide', 0, -0.06], [1, 'sup']], ev: [[0.22, 'drop'], [0.48, 'grab'], [0.75, 'insert'], [0.9, 'rack']] },
  box: { roll: 0.3, up: 0.05, keys: [[0, 'sup'], [0.14, 'well'], [0.26, 'well', -0.1], [0.46, 'belt'], [0.56, 'belt'], [0.72, 'well', -0.08], [0.8, 'well'], [0.88, 'slide'], [0.93, 'slide', 0, -0.06], [1, 'sup']], ev: [[0.26, 'drop'], [0.52, 'grab'], [0.8, 'insert'], [0.92, 'rack']] },
  clip: { roll: -0.25, up: 0.1, keys: [[0, 'sup'], [0.14, 'well'], [0.24, 'well', 0.08], [0.44, 'belt'], [0.54, 'belt'], [0.7, 'well', 0.07], [0.78, 'well'], [1, 'sup']], ev: [[0.24, 'drop'], [0.5, 'grab'], [0.78, 'insert']] },
  cell: { roll: 0.4, up: 0.12, keys: [[0, 'sup'], [0.14, 'well'], [0.26, 'well', -0.08], [0.46, 'belt'], [0.56, 'belt'], [0.74, 'well', -0.06], [0.82, 'well'], [1, 'sup']], ev: [[0.26, 'drop'], [0.52, 'grab'], [0.82, 'insert']] },
  shell: { roll: 0.95, up: 0.1, keys: [[0, 'sup'], [0.1, 'belt'], [0.2, 'port'], [0.3, 'belt'], [0.4, 'port'], [0.5, 'belt'], [0.6, 'port'], [0.7, 'pump'], [0.78, 'pump', 0, -0.08], [0.86, 'pump'], [1, 'sup']], ev: [[0.1, 'grab'], [0.2, 'insert'], [0.3, 'grab'], [0.4, 'insert'], [0.5, 'grab'], [0.6, 'insert'], [0.78, 'rack']] },
  break: { pitch: 0.7, open: [0.06, 0.74], keys: [[0, 'sup'], [0.12, 'sup'], [0.3, 'belt'], [0.4, 'belt'], [0.56, 'breech'], [0.64, 'breech'], [0.74, 'sup'], [1, 'sup']], ev: [[.15,'open'],[.285,'eject2'],[.60,'seat'],[.79,'snap']] },
  cyl: { roll: 0.8, up: 0.15, keys: [[0, 'sup'], [0.12, 'cyl'], [0.22, 'cyl'], [0.4, 'belt'], [0.48, 'belt'], [0.64, 'cyl'], [0.72, 'cyl'], [0.82, 'sup'], [1, 'sup']], ev: [[0.18, 'eject6'], [0.44, 'grab'], [0.7, 'insert'], [0.8, 'snap']] },
  rocket: { keys: [[0, 'sup'], [0.2, 'back'], [0.36, 'back'], [0.6, 'muzF'], [0.76, 'muz'], [0.86, 'sup'], [1, 'sup']], ev: [[0.3, 'grab'], [0.76, 'insert']] },
  chicken: { keys: [[0, 'sup'], [0.2, 'back'], [0.36, 'back'], [0.6, 'muzF'], [0.76, 'muz'], [0.86, 'sup'], [1, 'sup']], ev: [[0.3, 'grab'], [0.76, 'insert']] },
};
const HELD = { grip: 'grip', mag: 'mag', box: 'box', clip: 'clip', cell: 'cell', shell: 'shell', break: 'shell2', cyl: 'loader', rocket: 'rocket', chicken: 'chicken' };
const OLD = { grip: 'grip', mag: 'mag', box: 'box', clip: 'clip', cell: 'cell' };

// Масса задаёт запаздывание, размах задаёт дугу движения в кадре.
// Фазы зависят только от времени клипа: повторная постановка рук после камеры идемпотентна.
const MOTION = {
  pistol: [0.20, 0.84], epistol: [0.14, 0.72], ricochet: [0.34, 1.08], vanquish: [0.61, 0.95],
  smg: [0.38, 1.12], civar: [0.61, 1.06], carbine: [0.52, 0.98], sniper: [0.83, 0.75], lmg: [1, 0.88],
  shotgun: [0.62, 0.92], dbl: [0.67, 1.06], xbow: [0.45, 1.12], eshotgun: [0.48, 1.02],
  railgun: [0.85, 0.78], rocket: [0.96, 0.73], chicken: [0.25, 1.3],
};
const pulse = (u, center, span) => sm(1 - Math.abs(u - center) / span);
const travel = k => 16 * k * k * (1 - k) * (1 - k);

// Отдельный клип Mk1. Все кривые зависят от фазы, а не от количества вызовов IK.
const phase = (u,a,b) => sm((u-a)/(b-a));
// Два прохода IK за кадр читают один и тот же сэмпл. Кватернионы при экспорте
// приведены к согласованным знакам, после кубической интерполяции нормализуем.
function civarSample(st,u) {
  if (st.frameU===u) return st.frame;
  const f=u*98, i=Math.floor(f), t=f-i;
  const a=CIVAR[Math.max(0,i-1)], b=CIVAR[i], c=CIVAR[Math.min(98,i+1)], d=CIVAR[Math.min(98,i+2)];
  const v=st.frame ??= new Float32Array(b.length);
  for (let j=0;j<v.length;j++) {
    const m=(c[j]-a[j])*.5, n=(d[j]-b[j])*.5, delta=c[j]-b[j];
    v[j]=b[j]+t*(m+t*(3*delta-2*m-n+t*(m+n-2*delta)));
  }
  st.frameU=u;
  return v;
}
function civarPose(st,u,fp,aim) {
  const v=civarSample(st,u), f=u*98;
  const lift=phase(f,0,16)*(1-phase(f,68,85)), ads=fp?aim:0;
  return {
    down: -(fp?1:.7)*(v[1]+(.13-.01*ads)*lift),
    inward: v[0]+(.095-.07*ads)*lift,
    pull: -v[2]-(.04+.06*ads)*lift-.09*phase(f,51,61)*(1-phase(f,67,77)),
    rotation: new THREE.Quaternion().fromArray(v,3).normalize()
  };
}

// Начало вытягивания из подсумка. Для отдельных моделей клип заменяет обычное событие grab.
const pouchFrame={lmg:98/251,pistol:9/60, civar:8/98, carbine:21/81, smg:.45, railgun:.435};
export class Reloader {
  ejectShell(obj){
    const hull=item('shell');
    const vel=new THREE.Vector3(-1.85,1.25,-.28).applyQuaternion(obj.quaternion);
    hull.quaternion.copy(obj.quaternion);
    hull.rotateX(Math.PI/2);
    drop(hull,obj.getObjectByName('m3_port').getWorldPosition(new THREE.Vector3()),vel,19);
  }
  pouchSound(g,dt) {
    const plan=this.st?.plan;
    const at=pouchFrame[g.id] ?? (['sniper','lmg','xbow'].includes(g.id)
      ? plan?.ev.find(([,cue])=>cue==='grab')?.[0] : null);
    if(at==null)return;
    const mark=(1-at)*g.reloadDuration;
    if(g.reloadT<=mark || g.reloadT-dt>mark)return;
    const rate=g.id==='pistol'?1.16:g.id==='lmg'||g.id==='railgun'?.87:1;
    audio.play('mag_pull',{vol:.49,rev:.045,rate:rate*Math.max(1,Math.min(1.45,1.3/g.reloadDuration)),jit:.045});
  }
  constructor(player) { this.p = player; this.st = null; this.held = null; }
  start(g) {
    const style = reloadStyle(g.id); this.cancel();
    const [mass, arc] = MOTION[g.id] || [0.5, 1];
    this.st = { style, mass, arc, plan: g.id==='shotgun' ? shellPlan(g.shellCount||1) : g.id==='carbine' ? carbinePlan : g.id === 'civar' ? PLAN.civar : PLAN[style], id: g.id, done: new Set(), tot: g.reloadDuration || g.reloadT || 1 };
    if (this.p.fp) {
      this.st.plan=syncPlan(g.id,this.st.plan);
      if(g.id==='xbow'){
        const clip=this.st.plan;
        this.st.plan={...clip, keys:[...clip.keys.slice(0,-1),[.85,'slide'],[.925,'slide',0,-.085],[1,'sup']],
          ev:[...clip.ev,[.925,'rack']]};
      }
    }
    // Возврат в активный слот: восстановить предмет в руке без повтора звуков и эффектов.
    const u = 1 - g.reloadT / this.st.tot;
    let carrying = false;
    for (const [t, cue] of this.st.plan.ev) {
      if (t > u) continue;
      this.st.done.add(t);
      if (cue === 'grab' || cue === 'insert') carrying = cue === 'grab';
    }
    if(g.id==='pistol'){
      this.st.empty=!g.loaded;
      this.st.lastFrame=u*60;
      return;
    }
    if(g.id==='lmg'){
      this.st.lastLMG=u*251;
      this.twist=0;
      return;
    }
    if(g.id==='dbl'){
      Object.assign(this.st,{spent:g.spent||0,load:g.dbLoad||0,rounds:[]});
      return;
    }
    if(g.id==='smg'){ this.st.leftShoulder=this.p.shBlend<0; return; }
    if (g.id==='railgun') { this.st.install=!!g.installing; this.st.released=this.st.install || u>=.37; return; }
    if (carrying && g.id !== 'civar') { this.held = item(HELD[style]); W.scene.add(this.held); }
  }
  cancel() {
    this.cancelHeld();
    if (this.st?.part) this.st.part.visible = this.st.visible;
    if(this.st?.pipe){
      const {pipe,seat,slide,home}=this.st;
      pipe.position.copy(seat); pipe.visible=true; pipe.rotation.set(0,0,0); slide.position.z=home;
    }
    if (this.st?.cell) {
      const cell=this.st.cell;
      cell.position.copy(this.st.seat); cell.rotation.z=0; cell.visible=true;
    }
    resetLMG(this.st);
    if(this.st?.barrels)this.st.barrels.rotation.x=0;
    if(this.st?.rounds)for(const round of this.st.rounds)round.removeFromParent();
    this.st?.shell?.removeFromParent();
    this.st?.old?.removeFromParent();
    if (this.st?.mag) { this.st.mag.position.copy(this.st.seat); this.st.mag.rotation.set(0,0,0); this.st.mag.visible=true; }
    if (this.st?.bolt) this.st.bolt.position.z = this.st.restZ;
    this.st = null;
  }
  active() { return !!this.st; }
  // u 0..1 — доля перезарядки. Возвращает добавки к позе ствола
  gunPose(u) {
    if(this.st.id==='dbl'){
      const hold=sm((u-.08)/.18)*sm((1-u)/.19);
      const kick=this.st.spent ? pulse(u,.047,.047)-.4*pulse(u,.108,.054) : 0;
      const crack=pulse(u,.265,.072)-.44*pulse(u,.333,.063);
      const seat=this.st.load ? pulse(u,.601,.039)-.4*pulse(u,.645,.043) : 0;
      const snap=pulse(u,.791,.058)-.46*pulse(u,.853,.054)+.16*pulse(u,.912,.056);
      const w=this.p.fp ? 1 : .5;
      return {down:-.065*hold+w*(.068*crack+.015*seat-.064*snap),
        inward:.088*hold+w*(.021*crack-.022*snap),
        pull:-.045*hold+w*(.039*kick-.03*crack-.017*seat+.052*snap),
        pitch:.08*hold+w*(.192*crack+.05*seat),up:w*(.164*kick+.302*snap),
        roll:-.34*hold+w*(.112*kick-.15*crack+.067*seat+.21*snap),
        yaw:.127*hold+w*(.065*crack-.038*kick-.096*snap)};
    }
    if(this.st.id==='shotgun')return shellPose(this.st,u,this.p.aimBlend);
    if (this.st.id === 'carbine') return carbinePose(this.st,u,this.p.aimBlend);
    if (this.st.id === 'civar') return civarPose(this.st,u,this.p.fp,this.p.aimBlend);
    const P = this.st.plan, e = sm(Math.min(u / 0.12, (1 - u) / 0.14, 1));
    const o = { roll: (P.roll || 0) * e, pitch: 0, up: (P.up || 0) * e, down: 0.07 * e, inward: 0.05 * e };
    if (P.open) { const [a, b] = P.open; const k = u < a ? sm(u / a) : u < b ? 1 : 1 - sm((u - b) / 0.06); o.pitch = P.pitch * k; o.up = 0; }
    if (!this.p.fp) return o;
    const { mass, arc } = this.st;
    const lead = pulse(u, 0.055, 0.055);
    const lift = sm(u / (0.13 + mass * 0.08)) * sm((1 - u) / (0.16 + mass * 0.05));
    const settle = pulse(u, 0.956, 0.044);
    let bump = 0;
    for (const [t, cue] of P.ev) {
      if (cue === 'grab') continue;
      const amp = cue === 'drop' || cue.startsWith('eject') ? -0.5 : 1;
      const width = 0.033 + mass * 0.018;
      bump += amp * (pulse(u, t, width) - 0.42 * pulse(u, t + width, width));
    }
    const sway = Math.sin(2 * Math.PI * u) * lift;
    o.down = (0.049 + mass * 0.023) * lift + 0.012 * lead - 0.009 * bump - 0.005 * settle;
    o.inward = arc * (0.047 * lift + 0.014 * sway - 0.008 * lead);
    o.pull = (0.023 + 0.018 * mass) * lift + 0.009 * bump;
    o.roll = (P.roll ?? 0.21) * (lift - 0.064 * settle) + arc * (0.067 * sway - 0.035 * lead + 0.027 * bump);
    o.up = (P.up || 0) * lift + 0.038 * sway + 0.032 * bump - 0.026 * lead - 0.016 * settle;
    if (this.st.id==='railgun') {
      // Развернуть нижнее гнездо к камере и отвести кисти от объектива.
      o.roll+=.65*lift;
      o.pull-=.14*lift;
      o.down-=.079*lift;
      o.yaw=.57*lift;
    }
    reloadMotion(this.st,u,o,this.p.aimBlend);
    return o;
  }
  // точки в мире для текущей позы ствола
  anchor(name, g, info, sideOff) {
    const p = this.p, rig = p.rig, up = new THREE.Vector3(0, 1, 0), fw = p.forward();
    const L = (x, y, z) => g.localToWorld(new THREE.Vector3(x, y, z));
    const s = info.sup, bot = info.bot ?? -0.06, top = info.top ?? 0.05, sx = sideOff === 'L' ? 1 : -1;   // +X ствола — влево от героини
    if (p.fp && this.st.motion && name==='belt') {
      // Нижняя граница кадра вместо таза за камерой.
      const forward=p.aimDir;
      const side=new THREE.Vector3(-Math.cos(p.camYaw),0,Math.sin(p.camYaw));
      const up=side.clone().cross(forward).normalize();
      return p.camPos.clone().addScaledVector(forward,.37).addScaledVector(side,-sx*.18).addScaledVector(up,-.24);
    }
    switch (name) {
      case 'sup': return L(s.x, s.y - 0.03, s.z - 0.07);
      case 'well': { const st = this.st.style; if (st === 'grip') return L(0, bot - 0.02, -0.02); if (st === 'clip') return L(0, top + 0.03, s.z * 0.45); if (st === 'box') return L(sx * 0.05, bot * 0.5, s.z * 0.35); return L(0, bot * 0.6 - 0.02, s.z * 0.35); }
      case 'slide': return this.st.style === 'grip' ? (p.fp ? L(sx*.065,top-.036,.018) : L(sx * 0.01, top + 0.01, -0.02)) : L(sx * 0.04, top * 0.6, s.z * 0.15);
      case 'port': return L(sx * 0.02, bot * 0.4, s.z * 0.55);
      case 'pump': return L(s.x, s.y - 0.03, s.z - 0.05);
      case 'breech': return L(0, top * 0.6 + 0.02, 0.07);
      // у модели с барабаном-узлом (Vanquish, weapons.js craneCylinder) — казённый торец настоящего барабана, в том числе откинутого
      case 'cyl': { const C = g.userData.cyl; if (C) return C.cyl.localToWorld(new THREE.Vector3(0, 0, C.rear)); return L(sx * 0.04, top * 0.5, 0.05); }
      case 'muz': return L(sx * 0.03, 0, info.muz.z - 0.05);
      case 'muzF': return L(sx * 0.05, 0.05, info.muz.z + 0.25);
      case 'belt': { const h = rig.bones.hips.getWorldPosition(new THREE.Vector3()); const r = new THREE.Vector3(-fw.z, 0, fw.x); return h.addScaledVector(r, -sx * 0.17).addScaledVector(fw, 0.06).addScaledVector(up, 0.06); }   // r — вправо от героини
      case 'back': { const c = rig.bones.chest.getWorldPosition(new THREE.Vector3()); const r = new THREE.Vector3(-fw.z, 0, fw.x); return c.addScaledVector(up, 0.28).addScaledVector(fw, -0.12).addScaledVector(r, -sx * 0.12); }
    }
    return L(s.x, s.y, s.z);
  }
  // цель второй руки и события (выпал магазин, взят новый, вставлен…)
  // У ПП цевьё остаётся в опорной руке. Ведущая кисть и боковой
  // магазин используют одну траекторию в системе координат модели.
  pipeHands(u,g,left,right) {
    const st=this.st;
    if(!st.pipe) {
      st.pipe=g.getObjectByName('pipe_mag');
      st.slide=g.getObjectByName('pipe_slide');
      st.seat=st.pipe.position.clone();
      st.home=st.slide.userData.restZ ?? st.slide.position.z;
    }
    const mag=st.pipe;
    const reach=phase(u,.015,.165), out=phase(u,.17,.315)-phase(u,.635,.765);
    const low=phase(u,.295,.46)-phase(u,.48,.635);
    const seat=pulse(u,.769,.026)-.4*pulse(u,.797,.025);
    mag.position.copy(st.seat);
    mag.position.x+=.125*out+.035*low-.005*seat;
    mag.position.y-=.50*low;
    mag.position.z-=.105*low;
    mag.rotation.z=-.58*low;
    mag.rotation.y=.28*low;
    mag.visible=u<.45||u>=.485;
    const rack=phase(u,.84,.886)*(1-phase(u,.89,.928));
    if(u>.75)st.slide.position.z=st.home-.05*rack;
    const exchange=reach*(1-phase(u,.758,.838));
    const bolt=phase(u,.79,.84)*(1-phase(u,.902,.995));
    const hand=new THREE.Vector3(.028,-.022,-.061).applyQuaternion(mag.quaternion).add(mag.position);
    hand.y-=.088*travel(exchange);
    hand.x+=.052*travel(exchange);
    left.lerp(mag.parent.localToWorld(hand),exchange);
    const handle=st.slide.position.clone().add(new THREE.Vector3(-.053,-.022,-.04));
    handle.x-=.04*travel(bolt);
    right.lerp(st.slide.parent.localToWorld(handle),bolt);
    st.handWeight=this.p.shBlend<0 ? exchange : bolt;
    st.handRoll=st.handWeight*(this.p.shBlend<0 ? .4+.55*low : .2);
  }
  railHand(u,g,off,support) {
    const st=this.st, sign=off==='L'?1:-1;
    if (!st.cell) {
      st.cell=g.getObjectByName('rail_cell');
      st.seat=st.cell.position.clone();
    }
    const cell=st.cell;
    const take=phase(u,.13,.31), away=phase(u,.31,.43);
    const bring=phase(u,.46,.66), seat=phase(u,.66,.804);
    const out=take-seat, low=away-bring;
    cell.visible=(!st.install && u<.37) || u>=.46;
    cell.position.copy(st.seat);
    cell.position.y-=.14*out+.16*low;
    // Новая батарея появляется ниже рамки, затем входит в кадр вместе с кистью.
    if (this.p.fp) cell.position.y-=.21*phase(u,.36,.46)*(1-phase(u,.46,.63));
    // Внутри выемки батарея идёт строго вдоль оси гнезда.
    const clear=phase(out,.22,1);
    cell.position.x+=sign*(.045*clear+.145*low);
    cell.position.z+=.038*clear;
    cell.rotation.z=-sign*(.14*clear+.35*low);
    if(u>=.37 && !st.released) {
      st.released=true;
      const old=cell.clone();
      old.visible=true;
      old.quaternion.copy(cell.getWorldQuaternion(new THREE.Quaternion()));
      const velocity=new THREE.Vector3(sign*.45,-1.05,.14).applyQuaternion(g.quaternion);
      drop(old,cell.getWorldPosition(new THREE.Vector3()),velocity,6);
    }
    const hand=new THREE.Vector3(sign*.012,-.076-.056*(cell.scale.y-1),-.096).applyQuaternion(cell.quaternion).add(cell.position);
    const blend=phase(u,st.install ? .16 : 0,st.install ? .41 : .13)*(1-phase(u,.804,1));
    this.twist=.25*out;
    return g.localToWorld(hand).lerp(support,1-blend);
  }
  civarHand(u,g,off,support) {
    const st=this.st, v=civarSample(st,u), sign=off==='L'?1:-1, f=u*98;
    const place=(mesh,k,visible)=>{
      mesh.visible=visible;
      if (!visible) return;
      mesh.position.set(sign*v[k],v[k+1],v[k+2]).add(st.seat);
      mesh.quaternion.set(v[k+3],sign*v[k+4],sign*v[k+5],v[k+6]).normalize();
    };
    place(st.mag,11,f>=8);
    place(st.old,18,f<41);
    st.bolt.position.z=st.restZ+v[10];
    const hand=new THREE.Vector3(sign*v[7],v[8],v[9]);
    // Компенсация разницы в размере ладони и длине модели вдоль её локальной оси.
    const contact=phase(f,12,18)*(1-phase(f,49,54));
    if (contact>0) {
      const grip=new THREE.Vector3(sign*.034,-.068,-.022).applyQuaternion(st.mag.quaternion);
      grip.add(g.worldToLocal(st.mag.getWorldPosition(new THREE.Vector3())));
      hand.lerp(grip,contact);
    }
    const rack=phase(f,53,60)*(1-phase(f,67,73));
    const lever=g.worldToLocal(st.bolt.getWorldPosition(new THREE.Vector3()));
    lever.x-=.041; lever.y-=.052; lever.z-=.018;
    hand.lerp(lever,rack);
    const reach=phase(f,0,4)*(1-phase(f,75,84));
    st.wrist ??= new THREE.Quaternion();
    st.wrist.set(v[25],sign*v[26],sign*v[27],v[28]).normalize();
    st.wrist.slerp(new THREE.Quaternion(),1-reach);
    for (const [t,cue] of st.plan.ev) if(u>=t&&!st.done.has(t)){
      st.done.add(t);
      this.event(cue,g,this.p.gunInfo,off);
    }
    return g.localToWorld(hand).lerp(support,1-reach);
  }
  // Координаты патронников относительно оси шарнира авторской модели.
  breakHand(u,g,off,support){
    const st=this.st, part=st.barrels ||= g.getObjectByName('db_barrels');
    const sign=off==='L'?1:-1;
    const rise=(a,b)=>sm((u-a)/(b-a));
    const open=rise(.165,.275)-rise(.725,.79);
    part.rotation.x=.88*open+.095*pulse(u,.276,.046);
    const hand=part.localToWorld(new THREE.Vector3(0,.026,.13));
    const socket=i=>new THREE.Vector3((i?1:-1)*.036,.079,-.06);
    for(const [t,cue] of st.plan.ev){
      if(u<t || st.done.has(t))continue;
      st.done.add(t);
      if(cue==='open')audio.shotgun('open',.59);
      if(cue==='eject2'){
        for(let i=0;i<st.spent;i++){
          const hull=item('shell');
          hull.scale.setScalar(1.35);
          hull.quaternion.copy(part.getWorldQuaternion(new THREE.Quaternion()));
          hull.rotateX(Math.PI/2);
          const vel=new THREE.Vector3(i?.73:-.65,1.55+i*.24,-1.2).applyQuaternion(g.quaternion);
          drop(hull,part.localToWorld(socket(i)),vel,15);
        }
      }
      if(cue==='seat' && st.load)audio.shotgun('pair',.42);
      if(cue==='snap')audio.shotgun('close',.72);
    }
    if(!st.load)return hand.lerp(support,1-open);
    const reach=rise(.25,.39)-rise(.63,.74);
    const low=1-rise(.39,.55), push=rise(.54,.62);
    const at=socket(0);
    at.x=sign*.095*low;
    at.y+=.05*(1-push)-.37*low;
    at.z+=.044*push-.09*(1-push);
    for(let i=0;i<st.load;i++){
      if(!st.rounds[i]){
        const round=st.rounds[i]=item('shell');
        round.scale.setScalar(1.5);
        round.name='db_round'+i;
        part.add(round);
      }
      const round=st.rounds[i];
      round.visible=u>=.385 && u<.79;
      round.rotation.x=Math.PI/2-.28*low;
      round.position.copy(at);
      round.position.x+=st.load===1 ? socket(i).x*push : socket(i).x*(.52+.48*push);
    }
    st.wrist=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),part.rotation.x*reach);
    const palm=at.clone().add(new THREE.Vector3(sign*.032,-.046,-.081));
    return hand.lerp(part.localToWorld(palm),reach);
  }
  offHand(u, g, info, off, gunDir, support) {
    if(this.st.id==='lmg')return reloadLMG(this.st,u,g,off,support);
    if(this.st.id==='dbl')return this.breakHand(u,g,off,support);
    const st = this.st, P = st.plan, K = P.keys;
    if (st.id==='pistol') {
      const target=pistolHand(st,u,g,off,support,this.p.fp);
      for(const [frame,clip] of [[9,'bulletout'],[25,'bulletin'],[this.p.fp?44:38,'gun_draw']]){
        if(u*60<frame || st.lastFrame>=frame)continue;
        if(frame!==38 || st.empty) audio.play(clip,{vol:frame>=38 ? .28 : .72,rate:frame>=38 ? 1.55 : 1.08});
      }
      st.lastFrame=u*60;
      return target;
    }
    if(st.id==='shotgun'){
      if(!st.shell){st.shell=item('shell');st.shell.name='m3_round';g.add(st.shell);}
      return shellHand(st,u,g,off,support,st.shell);
    }
    if (st.id==='railgun') return this.railHand(u,g,off,support);
    if (st.id==='carbine') {
      if(!st.mag){
        st.mag=g.getObjectByName('carbine_mag');
        st.bolt=g.getObjectByName('carbine_bolt');
        st.restZ=st.bolt.userData.restZ ?? st.bolt.position.z;
        st.seat=st.mag.position.clone();
        st.old=st.mag.clone();
        st.old.name='carbine_old';
        st.mag.parent.add(st.old);
      }
      for(const [t,cue] of P.ev) if(u>=t && !st.done.has(t)){
        st.done.add(t);
        this.event(cue,g,info,off);
      }
      return carbineHand(st,u,g,off,support);
    }
    if (st.id === 'civar' && !st.mag) {
      this.cancelHeld();
      st.mag = g.getObjectByName('civar_mag'); st.bolt = g.getObjectByName('civar_bolt');
      st.seat = st.mag.position.clone(); st.restZ = st.bolt.position.z;
      st.old=st.mag.clone(); st.old.name='civar_old'; st.mag.parent.add(st.old);
    }
    if (st.mag) return this.civarHand(u,g,off,support);
    let i = 0; while (i < K.length - 2 && u > K[i + 1][0]) i++;
    const a = K[i], b = K[i + 1], k = sm((u - a[0]) / Math.max(1e-3, b[0] - a[0]));
    const pt = (key) => { const v = this.anchor(key[1], g, info, off); if (key[2]) v.addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(g.getWorldQuaternion(new THREE.Quaternion())), key[2]); if (key[3]) v.addScaledVector(gunDir, key[3]); return v; };
    const from = pt(a), to = pt(b);
    const tgt = from.clone().lerp(to, k);
    if (this.p.fp) {
      const sign = off === 'L' ? 1 : -1;
      const reach = Math.min(1, from.distanceTo(to) / 0.38);
      const arc = travel(k) * reach * st.arc;
      const q = g.getWorldQuaternion(new THREE.Quaternion());
      tgt.add(new THREE.Vector3(sign * 0.078, -0.031, 0.046).applyQuaternion(q).multiplyScalar(arc));
      const blend = sm(u / K[1][0]) * sm((1 - u) / (1 - K[K.length - 2][0]));
      // Между точками контакта повторяем дугу запястья оригинала.
      // В самих точках ведущими остаются размеры игровой модели.
      if (st.motion && st.id!=='sniper') {
        const v=st.motion;
        const wrist=g.localToWorld(new THREE.Vector3(sign*v[6],v[7],v[8]));
        tgt.lerp(wrist,arc*.48);
      }
      tgt.lerp(support, 1 - blend);
      this.twist = sign * arc * 0.4;
    } else this.twist = 0;
    for (const [eu, what] of P.ev) if (u >= eu && !st.done.has(eu)) { st.done.add(eu); this.event(what, g, info, off); }
    return tgt;
  }
  // предмет в руке — у ладони; звать после IK руки (до него кисть ещё в позе клипа)
  attach(off, g, gunDir) {
    if (!this.held) return;
    const h = this.p.rig.bones['hand' + off], hp = h.getWorldPosition(new THREE.Vector3());
    const kid = h.children.find((c) => c.isBone), along = kid ? kid.getWorldPosition(new THREE.Vector3()).sub(hp).normalize() : gunDir;
    this.held.position.copy(hp).addScaledVector(along, 0.06).add(new THREE.Vector3(0, -0.02, 0));
    this.held.quaternion.copy(g.getWorldQuaternion(new THREE.Quaternion()));
    if (this.twist) this.held.rotateZ(this.twist).rotateX(-Math.abs(this.twist) * 0.6);
  }
  event(what, g, info, off) {
    const st = this.st, sx = off === 'L' ? 1 : -1;
    const at = (name) => this.anchor(name, g, info, off);
    const fw = this.p.forward(), r = new THREE.Vector3(-fw.z, 0, fw.x).multiplyScalar(-sx);   // r — в сторону второй руки
    const vol = 0.35;
    if (st.mag) {
      if (what === 'lift') { audio.play('dw_carbine',{vol:.33,rate:1.16}); return; }
      if (what === 'release') { audio.play('rifleout',{vol:.75,rate:1.08}); return; }
      if (what === 'insert') { audio.play('riflein',{vol:.82,rate:1.1}); return; }
      if (what === 'rack') { audio.syn('metal',{pos:this.p.pos.clone(),vol:.35,pitch:1.55}); return; }
      if (what === 'snap') { audio.play('bulletin',{vol:.56,rate:1.32}); return; }
    }
    if (what === 'drop' && OLD[st.style]) drop(OLD[st.style], at('well'), new THREE.Vector3(0, st.style === 'clip' ? 1.2 : -0.5, 0).addScaledVector(r, 0.4));
    else if (what === 'grab') { this.cancelHeld(); this.held = item(HELD[st.style]); W.scene.add(this.held); }
    else if (what === 'insert') { this.cancelHeld(); if (audio.ready) audio.play(st.style === 'shell' ? 'sg_ri' : 'bulletin', { vol, rate: 1.15 }); }
    else if (what === 'rack') { if (audio.ready) audio.syn('metal', { pos: this.p.pos.clone(), vol: 0.25, pitch: 2.6 }); }
    else if (what === 'snap') { if (audio.ready) audio.syn('metal', { pos: this.p.pos.clone(), vol: 0.3, pitch: 1.8 }); }
    else if (what === 'eject2') for (const x of [-0.012, 0.012]) drop('hull', at('breech').addScaledVector(r, x), new THREE.Vector3(0, 1.6, 0).addScaledVector(fw, -0.8).addScaledVector(r, 0.3), 10);
    else if (what === 'eject6') for (let n = 0; n < 6; n++) drop('casing', at('cyl'), new THREE.Vector3((Math.random() - 0.5) * 0.4, -0.2, (Math.random() - 0.5) * 0.4), 12);
  }
  cancelHeld() { if (this.held) { this.held.parent && this.held.parent.remove(this.held); this.held = null; } }
}
