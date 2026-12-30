// «Живые» позы поверх клипов: дыхание, перенос веса, привычки (рука на бедре, скрещённые руки, поправить очки…),
// жесты в разговоре, кивки, пока слушает, и работа у своей станции. Всё процедурно — IK рук и повороты костей
// в осях корпуса, — поэтому подходит любому скелету Rig (и Искре, и Море с одним Idle).
// Оси корпуса: вперёд +Z, влево +X, вверх +Y. Поворот вокруг «вправо» на +a: корпус и голова отклоняются назад,
// кость, идущая вниз (бедро), уходит концом вперёд (проверено замером и кадром сбоку 2026-12-09).
import * as THREE from 'three';
import { rotateBoneWorld } from './character.js';
import { clamp } from './util.js';

const sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const env = (t, dur, a = 0.45, b = 0.5) => sm(Math.min(t / a, (dur - t) / b, 1));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3();

// чем занята у станции и какие у неё привычки
export const ROLES = {
  wick: { work: 'gun', fid: ['hip', 'neck', 'shrug', 'check', 'cross', 'look'] },
  patch: { work: 'tinker', fid: ['wipe', 'stretch', 'neck', 'hip', 'look'] },
  doc: { work: 'notes', fid: ['glasses', 'cross', 'chin', 'look', 'glasses'] },
  shoha: { work: 'count', fid: ['hip', 'cross', 'look', 'shrug', 'chin'] },
  hero: { work: null, fid: ['hip', 'neck', 'stretch', 'look', 'check', 'shrug'] },
  any: { work: null, fid: ['hip', 'cross', 'look', 'shrug', 'neck'] },
  // клуб INSOMNIA (crowd.js): бармен за стойкой, танцует, пьёт у стойки, просто стоит
  jackie: { work: null, fid: ['hip','chin','look','cross','neck'] },
  barman: { work: 'bar', fid: ['wipe', 'hip', 'look', 'cross'] },
  dancer: { work: 'dance', fid: ['look', 'neck'] },
  drinker: { work: 'drink', fid: ['hip', 'look', 'shrug'] },
  patron: { work: null, fid: ['hip', 'cross', 'look', 'shrug', 'neck'] },
  // посадки и стойка (автор 2026-12-09: «разные анимации сидения»): поверх клипа Sit, у стойки — поверх Idle
  pouf: { work: 'pouf', fid: ['look'] },       // низкий пуф: колени высоко, локти на коленях
  bag: { work: 'bag', fid: ['look'] },         // кресло-мешок: утонула, откинулась, руки в стороны
  stool: { work: 'stool', fid: ['look'] },     // барный стул: ноги на подножке, локоть на стойке, стакан
  chair: { work: 'chair', fid: ['look', 'neck'] },   // стул, диван: прямо, руки на бёдрах
  leaner: { work: 'lean', fid: ['look'] },     // стоит у стойки, облокотилась
};
// эти занятия не бросают, когда Санко подходит близко
const LOOSE = new Set(['dance', 'drink', 'bar', 'cower', 'pouf', 'bag', 'stool', 'chair', 'lean']);
// а эти — поза, а не дело: без перерывов
const ALWAYS = new Set(['dance', 'pouf', 'bag', 'stool', 'chair', 'lean']);
const FIDDUR = { hip: [4, 7], cross: [4, 8], chin: [3, 5], glasses: [1.6, 1.9], neck: [2.2, 3], wipe: [1.8, 2.2], stretch: [2.8, 3.4], shrug: [1.4, 1.8], check: [2.5, 3.5], look: [2.6, 3.6] };

export class Life {
  constructor(rig, o = {}) {
    this.rig = rig; this.role = ROLES[o.role] || ROLES.any; this.t = Math.random() * 20;
    this.fid = null; this.fidIn = 1 + Math.random() * 3; this.gest = null; this.gestIn = 0.3; this.nodIn = 2;
    this.workW = 0; this.workOn = true; this.workT = 6 + Math.random() * 10; this.rummage = null; this.rumIn = 8 + Math.random() * 8;
    this.busy = false;   // занята работой — голову к Санко не поворачивать
    this.style = Math.floor(Math.random() * 4);   // стиль танца (dance)
    this.lag = Math.random() * 0.12; this.amp = 0.8 + Math.random() * 0.4;   // у каждого чуть своё запаздывание и размах
    this.drop = 0;   // на сколько опустить тело (согнутые колени), чтобы стопы стояли на полу — crowd.js
    this.hop = 0;    // подскок в танце: на сколько поднять тело
    this.surf = null;   // высота столешницы стойки в мире — облокотиться, поставить стакан (crowd.js)
    this.style2 = null; this.swB = 0; this.nextSw = null;   // смена стиля танца с плавным переходом
    const R = {};
    for (const s of ['L', 'R']) R[s] = rig.armLen[s] ? rig.armLen[s][0] + rig.armLen[s][1] : 0.4;
    this.R = R;
    this.P = {}; for (const k of ['hips', 'chest', 'neck', 'head', 'shL', 'shR']) this.P[k] = new THREE.Vector3();
    this.reqs = [];
    const keys = ['hips', 'spine', 'chest', 'neck', 'head', 'shoulderL', 'shoulderR', 'upperarmL', 'upperarmR', 'forearmL', 'forearmR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
    rig.restore = keys.map((k) => rig.bones[k]).filter(Boolean).map((b) => [b, b.quaternion.clone()]);
  }
  // --- оси и опорные точки корпуса (в осях корпуса, по текущей позе)
  frame() {
    const rig = this.rig, root = rig.root, P = this.P, b = rig.bones;
    const at = (bone, out) => { if (bone) { bone.getWorldPosition(out); root.worldToLocal(out); } return out; };
    at(b.hips, P.hips); at(b.chest, P.chest); at(b.neck || b.head, P.neck); at(b.head, P.head); at(b.upperarmL, P.shL); at(b.upperarmR, P.shR);
    const rq = root.getWorldQuaternion(new THREE.Quaternion());
    this.ax = { right: new THREE.Vector3(-1, 0, 0).applyQuaternion(rq), fwd: new THREE.Vector3(0, 0, 1).applyQuaternion(rq), up: new THREE.Vector3(0, 1, 0).applyQuaternion(rq) };
  }
  // точка в осях корпуса → мир
  W(v) { return this.rig.root.localToWorld(v.clone()); }
  // рука: тянуться из плеча по направлению dir (оси корпуса) на долю длины руки frac
  reach(s, dir, frac) { const sh = this.P['sh' + s]; return sh.clone().addScaledVector(dir.clone().normalize(), this.R[s] * frac); }
  // запрос на IK руки: цель и «куда смотрит локоть» — в осях корпуса; palmUp — ладонью вверх
  arm(s, tgt, pole, w, palmUp = 0, counter = false, mix = 0) { if (w > 0.01) this.reqs.push({ s, tgt, pole, w, palmUp, counter, mix }); }
  pole(s, x, y, z) { const k = s === 'L' ? 1 : -1; return this.P['sh' + s].clone().add(new THREE.Vector3(k * x, y, z)); }
  rot(key, axis, ang) { const b = this.rig.bones[key]; if (!b || Math.abs(ang) < 1e-4) return; Q.setFromAxisAngle(this.ax[axis], ang); rotateBoneWorld(b, Q); }
  // ноги: bend — согнуть колени (бедро вперёд, голень назад, стопа параллельно полу), roll — наклон таза вбок, бёдра
  // его гасят; stepL/stepR — поднять колено (шаг на месте). Ноги от этого короче: this.drop — на сколько опустить тело,
  // чтобы на полу осталась опорная (нижняя) стопа
  legs(bend, roll = 0, stepL = 0, stepR = 0) {
    const b = this.rig.bones; if (!b.thighL || !b.shinL || !b.thighR || !b.shinR) return;
    let lift = 9;
    for (const s of ['L', 'R']) {
      const st = s === 'L' ? stepL : stepR, end = b['foot' + s] || b['shin' + s], y0 = end.getWorldPosition(V1).y;
      this.rot('thigh' + s, 'fwd', -roll); this.rot('thigh' + s, 'right', bend + st); this.rot('shin' + s, 'right', -2 * bend - st); this.rot('foot' + s, 'right', bend);
      lift = Math.min(lift, end.getWorldPosition(V1).y - y0);
    }
    this.drop = Math.max(0, this.drop + lift);
  }
  // кость → оси корпуса; высота в мире → оси корпуса
  loc(bone, out = new THREE.Vector3()) { bone.getWorldPosition(out); return this.rig.root.worldToLocal(out); }
  locY(y) { const r = this.rig.root; return (y - r.getWorldPosition(V2).y) / r.getWorldScale(V3).y; }

  // кадр без слоя (играет разовый клип) — запомнить позу клипа, чтобы restore не вернул старую
  snap() { for (const r of this.rig.restore || []) r[1].copy(r[0].quaternion); this.reqs.length = 0; }
  // s: { talking, listening, near (м до Санко), work (можно работать), still (героиня стоит), rest (поза на время разговора,
  //      например 'barrest': барменша оперлась руками о стойку — без неё клип покоя модели разводит руки) }
  update(dt, s = {}) {
    const rig = this.rig; if (rig.dead || !rig.bones.chest) return;
    for (const r of rig.restore || []) r[1].copy(r[0].quaternion);   // поза клипа до наших добавок
    this.t += dt; this.frame(); this.reqs.length = 0; this.drop = 0;
    const t = this.t;
    // дыхание и перенос веса — всегда
    const sway = Math.sin(t * 0.47), br = Math.sin(t * 1.75);
    this.rot('hips', 'fwd', 0.022 * sway); this.rot('spine', 'fwd', -0.012 * sway); this.rot('chest', 'fwd', -0.014 * sway);
    this.rot('chest', 'right', -0.018 * br); this.rot('shoulderL', 'fwd', 0.012 * br); this.rot('shoulderR', 'fwd', -0.012 * br);
    // Джеки: в свободной позе предплечья огибают бёдра. Контакт со стойкой задаёт IK ниже.
    if(this.role===ROLES.jackie || this.role===ROLES.barman){
      const swing = rig.w.Walk*.05 + rig.w.Run*.11 + rig.w.Talk*.04;
      for(const side of ['L','R']){
        const sign=side==='L'?1:-1;
        this.rot('upperarm'+side,'fwd',sign*(.044+swing));
        this.rot('upperarm'+side,'up',sign*rig.w.Talk*.16);
        this.rot('forearm'+side,'fwd',sign*.105);
      }
    }
    // работа у станции: циклы «работает — перерыв», в разговоре и вблизи Санко — нет.
    // Клуб: s.beat — доля удара музыки для танца, s.cower — в клубе бой, пригнуться (crowd.js)
    this.beat = s.beat; this.energy = s.energy ?? 1; this.hop = 0;
    // s.dance — танцевать вместо своей работы (Санко в клубе). Пока вес спадает, доигрывается прежнее занятие
    const want = s.dance ? 'dance' : this.role.work; if (want) this.kindNow = want;
    const kind = this.kindNow;
    const canWork = !!want && s.work !== false && !s.cower && (s.keepSeat || (!s.talking && !s.listening)) && ((s.near ?? 99) > 2.6 || LOOSE.has(want));
    this.workT -= dt; if (this.workT <= 0 && !(kind === 'bar' && this.workOn && t % 11 >= 6)) { this.workOn = !this.workOn; this.workT = this.workOn ? 10 + Math.random() * 9 : 3 + Math.random() * 3; }
    // танцуют без перерывов. Вес работы растёт и спадает с постоянной скоростью, а в позу идёт по S-кривой:
    // экспонента срывала руки с места в первый же кадр (замер 2026-12-09: скачок кисти 1 см за кадр)
    const wantW = canWork && (this.workOn || ALWAYS.has(want)) ? 1 : 0, rate = s.cower ? 4 : s.quick && wantW < this.workW ? 5 : 1.5;
    this.workW = wantW > this.workW ? Math.min(wantW, this.workW + dt * rate) : Math.max(wantW, this.workW - dt * rate);
    // бой в клубе — отдельный слой поверх работы с плавным наплывом: раньше поза менялась с танца на «пригнуться»
    // за один кадр (голова прыгала на 20 см)
    this.cowW = clamp((this.cowW || 0) + dt * (s.cower ? 4 : -1.5), 0, 1);
    const cw = sm(this.cowW);
    this.busy = this.workW > 0.5 || cw > 0.5;
    if (this.shaker) {
      this.shaker.visible = false;
      this.suppressShake = !canWork || cw > .01 || this.restW > .01;
    }
    if (this.workW > 0.01) this.work(kind, sm(this.workW), dt);
    this.hiding=!!s.hide;
    if (cw > 0.01) this.work('cower', cw, dt);
    // поза разговора: плавно, как работа; жесты ниже ложатся поверх неё
    if(this.role===ROLES.barman){
      if(s.rest==='barrest'){
        this.leanTimer=(this.leanTimer ?? 2+Math.random()*2)-dt;
        if(this.leanTimer<=0){
          this.leanIn=!this.leanIn;
          this.leanTimer=this.leanIn ? 11.18+10*Math.random() : 6+8*Math.random();
          if(this.leanIn)this.leanSide=Math.random()<.5 ? -1 : 1;
        }
      } else { this.leanTimer=null; this.leanIn=false; }
      this.leanT=clamp((this.leanT||0)+dt*(this.leanIn ? .85 : -1.05),0,1);
      this.lean=sm(this.leanT);
    }
    if (s.rest) { this.restKind = s.rest; this.restAt = s.restAt || this.restAt; }
    this.restW = clamp((this.restW || 0) + dt * (s.rest ? 1.6 : -1.6), 0, 1);
    if (this.restW > 0.01 && this.restKind) this.work(this.restKind, sm(this.restW), dt);
    // жесты в разговоре
    if(s.exchange) this.exchange(s.exchange);
    else if (s.talking) {
      this.gestIn -= dt;
      if (!this.gest && this.gestIn <= 0) { const k = this.lean>.5 ? pick(['tap','nod','aside','present']) : pick(['present', 'present', 'spread', 'point', 'nod', 'beat']); this.gest = { k, s: Math.random() < 0.6 ? 'R' : 'L', t: 0, dur: k === 'nod' ? 0.7 : 0.9 + Math.random() * 0.6 }; }
      this.rot('chest', 'up', 0.035 * Math.sin(t * 1.3));
    }
    if (this.gest) { const g = this.gest; g.t += dt; const e = env(g.t, g.dur, 0.22, 0.35); this.gesture(g, e, g.t / g.dur); if (g.t >= g.dur) { this.gest = null; this.gestIn = s.talking ? 0.15 + Math.random() * 0.7 : 99; } }
    if (!s.talking && this.gestIn > 50) this.gestIn = 0.2;
    // слушает: изредка кивает
    if (!s.exchange && s.listening && !s.talking) { this.nodIn -= dt; if (this.nodIn <= 0 && !this.gest) { this.gest = { k: 'nod', s: 'R', t: 0, dur: 0.7 }; this.nodIn = 2.5 + Math.random() * 4; } }
    // привычки — когда не работает и не жестикулирует
    const free = !s.exchange && !(this.lean>.05) && this.workW < 0.3 && cw < 0.3 && !s.talking && s.still !== false;
    if (!this.fid) { this.fidIn -= dt; if (free && this.fidIn <= 0) { const k = s.listening ? pick(['hip', 'cross', 'chin']) : pick(this.role.fid); const [a, b] = FIDDUR[k]; this.fid = { k, t: 0, dur: (s.listening ? 1.6 : 1) * (a + Math.random() * (b - a)), s: Math.random() < 0.5 ? 'L' : 'R' }; } }
    if (this.fid) { const f = this.fid; if (!free) f.t = Math.max(f.t, f.dur - 0.5); f.t += dt; const e = env(f.t, f.dur, 0.5, 0.5); this.fidget(f, e, f.t / f.dur); if (f.t >= f.dur) { this.fid = null; this.fidIn = 3 + Math.random() * 6; } }
    // руки — в конце, по порядку (каждый следующий запрос смешивается с уже полученной позой)
    for (const r of this.reqs) {
      rig.armIK(r.s, this.W(r.tgt), this.W(r.pole), r.w);
      if (r.mix) {
        const sign = r.s === 'L' ? 1 : -1;
        rig.handAlong(r.s, this.ax.fwd.clone().addScaledVector(this.ax.right, sign*.08), r.mix);
        const tilt = this.shaker?.rotation.z || 0;
        const inward = this.ax.right.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(this.ax.up, -Math.sin(tilt));
        rig.handRoll(r.s, inward.multiplyScalar(sign), r.mix);
      }
      if(r.counter){
        const along=this.ax.fwd.clone().addScaledVector(this.ax.up,-.24).addScaledVector(this.ax.right,r.s==='L' ? .22 : -.22);
        rig.handAlong(r.s,along,r.w);
        rig.handRoll(r.s,this.ax.up.clone().negate(),r.w);
      }
      if (r.palmUp > 0.01) rig.handRoll(r.s, UP, r.palmUp);
    }
  }

  work(kind, w, dt) {
    const t = this.t, P = this.P;
    const D = (x, y, z) => new THREE.Vector3(x, y, z);
    if (kind === 'gun') {          // Фитиль: перебирает ствол, иногда передёргивает затвор
      const rk = (t % 3.4) / 3.4, pull = rk > 0.82 ? Math.sin((rk - 0.82) / 0.18 * Math.PI) : 0;
      this.rot('spine', 'right', 0.08 * w); this.rot('chest', 'right', 0.05 * w); this.rot('neck', 'right', 0.3 * w); this.rot('head', 'right', 0.15 * w);
      this.arm('L', this.reach('L', D(-0.22, -0.55, 0.8), 0.8), this.pole('L', 0.3, -0.4, -0.1), w);
      this.arm('R', this.reach('R', D(0.2 , -0.58 + 0.1 * pull, 0.78 - 0.35 * pull), 0.78), this.pole('R', 0.3, -0.4, -0.15), w);
    } else if (kind === 'tinker') { // Латка: левая держит деталь, правая постукивает
      const p = (t * 1.5) % 1, h = p < 0.72 ? sm(p / 0.72) : 1 - sm((p - 0.72) / 0.28);
      this.rot('spine', 'right', 0.14 * w); this.rot('chest', 'right', 0.08 * w); this.rot('neck', 'right', 0.28 * w); this.rot('head', 'right', 0.12 * w);
      this.arm('L', this.reach('L', D(-0.12, -0.7, 0.72), 0.82), this.pole('L', 0.35, -0.35, -0.1), w);
      this.arm('R', this.reach('R', D(0.1, -0.72 + 0.35 * h, 0.7), 0.8 - 0.08 * h), this.pole('R', 0.35, -0.25 + 0.2 * h, -0.2), w);
    } else if (kind === 'notes') {  // Док: планшет в левой, правая пишет
      this.rot('neck', 'right', 0.36 * w); this.rot('head', 'right', 0.18 * w); this.rot('chest', 'right', 0.04 * w);
      this.arm('L', this.reach('L', D(-0.3, -0.5, 0.8), 0.72), this.pole('L', 0.3, -0.4, -0.05), w);
      const wx = 0.07 * Math.sin(t * 4.6) + 0.04 * Math.sin(t * 0.7), wy = 0.03 * Math.sin(t * 9.1);
      this.arm('R', this.reach('R', D(0.28 + wx, -0.5 + wy, 0.82), 0.74), this.pole('R', 0.3, -0.4, -0.1), w);
    } else if (kind === 'count') {  // Шустрила: пересчитывает купюры, время от времени роется в ящике
      this.rumIn -= dt; if (!this.rummage && this.rumIn <= 0) this.rummage = { t: 0, dur: 3.2 };
      let r = 0; if (this.rummage) { const R = this.rummage; R.t += dt; r = env(R.t, R.dur, 0.7, 0.8); if (R.t >= R.dur) { this.rummage = null; this.rumIn = 9 + Math.random() * 9; } }
      const fl = Math.max(0, Math.sin(t * 7.5)) * (1 - r);
      this.rot('spine', 'right', (0.06 + 0.4 * r) * w); this.rot('chest', 'right', (0.04 + 0.2 * r) * w); this.rot('neck', 'right', (0.3 + 0.1 * r) * w);
      this.arm('L', this.reach('L', D(-0.18 + 0.5 * r, -0.62 - 0.3 * r, 0.75), 0.75 + 0.2 * r), this.pole('L', 0.35, -0.35, -0.1), w);
      this.arm('R', this.reach('R', D(0.16 - 0.5 * r, -0.6 - 0.3 * r + 0.1 * fl, 0.76), 0.75 + 0.2 * r), this.pole('R', 0.35, -0.35, -0.1), w);
    }
    else if (kind === 'dance') {    // клуб: энергичный танец в такт. Стиль раз в 16–32 удара плавно сменяется другим
      // beat — непрерывный счёт ударов (crowd.js), удар приходится на целое. Все кривые на синусах: без изломов и рывков
      const B = (this.beat ?? t * 2) - this.lag, A = this.amp * (this.energy ?? 1) * w;
      if (this.nextSw == null) this.nextSw = Math.ceil(B / 16) * 16 + 16 * Math.floor(Math.random() * 2);
      if (this.style2 == null && B >= this.nextSw) { this.style2 = (this.style + 1 + Math.floor(Math.random() * 3)) % 4; this.swB = B; }
      let k = 0;
      if (this.style2 != null) { k = sm((B - this.swB) / 2); if (k >= 1) { this.style = this.style2; this.style2 = null; this.nextSw = this.swB + 16 * (1 + Math.floor(Math.random() * 2)); k = 0; } }
      const start = this.reqs.length;
      this.dance(this.style, B, A * (1 - k), w);
      if (this.style2 != null) {
        // При смене стиля смешиваем цели, чтобы локоть не решался дважды за кадр.
        const mid = this.reqs.length;
        this.dance(this.style2, B, A * k, w);
        for (let i = mid; i < this.reqs.length; i++) {
          const next = this.reqs[i], old = this.reqs.find((r, j) => j >= start && j < mid && r.s === next.s);
          if (old) { old.tgt.lerp(next.tgt, k); old.pole.lerp(next.pole, k); }
        }
        this.reqs.length = mid;
      }
        } else if (kind === 'drink') {  // у стойки: стакан в правой, время от времени к губам, голова чуть назад
      const c = (t % 7) / 7, sip = c > 0.78 ? 0.5 - 0.5 * Math.cos((c - 0.78) / 0.22 * Math.PI * 2) : 0;
      this.arm('R', this.reach('R', D(0.12 + 0.4 * sip, -0.45 + 0.85 * sip, 0.75 - 0.4 * sip), 0.62 - 0.14 * sip), this.pole('R', 0.4, -0.45, -0.15), w);
      this.rot('neck', 'right', 0.12 * sip * w); this.rot('head', 'right', 0.12 * sip * w);
    } else if (kind === 'bar') {    // бармен: наклонилась, протирает стойку, время от времени трясёт шейкер у груди
      const phase = t % 11;
      const mix = env(phase - 6, 4.8, .48, .48);
      const lift = env(phase - 6.5, 3.8, .56, .56);
      const pulse = env(phase - 7, 2.8, .32, .32);
      const jig = .051 * Math.sin(t * 22) * pulse;
      this.rot('spine', 'right', -.12 * (1 - lift) * w);
      this.rot('neck', 'right', -.25 * (1 - lift) * w);
      this.rot('chest', 'fwd', .48 * jig * w);
      const center = D(-.064 * lift + jig * .38, 1.18 + .23 * lift + jig, .339 - .024 * lift + jig * .32);
      const tilt = -.39 * lift + 1.3 * jig;
      if (this.shaker && mix > .98 && w > .98 && !this.suppressShake) {
        this.shaker.visible = true;
        this.shaker.position.copy(center);
        this.shaker.rotation.z = tilt;
      }
      for (const side of ['R', 'L']) {
        const sign = side === 'L' ? 1 : -1;
        const wipe = side === 'R' ? D(-.05 + .16*Math.cos(t*3.2), -.62, .78 + .08*Math.sin(t*3.2)) : D(.25,-.7,.6);
        const grip = D(side === 'L' ? .093 : -.098, sign*.05, -.115).applyAxisAngle(D(0,0,1), tilt).add(center);
        const target = this.reach(side, wipe, side === 'R' ? .85 : .8).lerp(grip, mix);
        this.arm(side, target, this.pole(side, .22, -.34, -.08), w, 0, false, mix*w);
      }
    } else if (kind === 'barrest') {   // барменша слушает: шагнула к стойке (crowd.js), подалась вперёд, ладони на краю стойки
      // restAt: { y — верх стойки, z — её ближний край } в осях корпуса от ступней (crowd.js barCounter); не нашли — по умолчанию
      const sw = Math.sin(t * 0.6), A = this.restAt || { y: 1.1, z: 0.32 };
      const bend=this.lean||0, shift=(this.leanSide||1)*bend;
      this.rot('spine','right',-(.085+.26*bend)*w);
      this.rot('chest','right',-(.035+.13*bend)*w);
      this.rot('neck','right',.22*bend*w);
      this.rot('hips','fwd',(.02*sw+.043*shift)*w);
      this.rot('head','fwd',-.055*shift*w);
      for(const side of ['L','R']){
        const sign=side==='L'?1:-1;
        const z=Math.min(.39,A.z+.02+.05*bend);
        this.arm(side,D(sign*(.181-.007*bend)+.005*sw,A.y+.080,z),this.pole(side,.105,-.29,-.11),w,0,true);
      }
    } else if (kind === 'pouf' || kind === 'bag' || kind === 'stool' || kind === 'chair' || kind === 'lean') {
      this.pose(kind, w);
    } else if (kind === 'cower') {  // бой в клубе: присела, пригнулась вперёд, руки к голове
      this.legs((this.hiding?.94:.38) * w);
      this.rot('spine', 'right', -0.35 * w); this.rot('chest', 'right', -0.25 * w); this.rot('neck', 'right', -0.3 * w);
      for (const q of ['L', 'R']) this.arm(q, this.reach(q, D((q === 'L' ? 1 : -1) * 0.2, 0.55, 0.45), 0.55), this.pole(q, 0.7, 0.2, 0.1), w);
    }
    void P;
  }

  // один стиль танца с весом A (повороты, ноги, подскок) и aw (руки). p — доля удара, удар на p = 0
  dance(st, B, A, aw) {
    if (A < 0.005 && aw < 0.005) return;
    const D = (x, y, z) => new THREE.Vector3(x, y, z), sx = (q) => (q === 'L' ? 1 : -1), TAU = Math.PI * 2;
    const c1 = Math.cos(TAU * B), dip = Math.pow(0.5 + 0.5 * c1, 1.5), air = 0.5 - 0.5 * c1;   // dip — на ударе, air — между ударами
    const sw = Math.sin(Math.PI * B), tw = Math.sin(Math.PI * B / 2 + this.lag * 20);         // за два и за четыре удара
    const lerp = (a, b, k) => a.clone().lerp(b, k);
    // Load the supporting leg first. The chest and head trail the downbeat.
    if(this.role===ROLES.dancer){
      const drive=Math.min(A,1.25*aw), side=Math.cos(Math.PI*B);
      const hit=Math.pow(.5+.5*Math.cos(TAU*(B-.075)),2);
      this.rot('hips','up',side*.19*drive);
      this.rot('spine','right',(.035-.24*hit)*drive);
      this.rot('chest','up',-.29*Math.cos(Math.PI*(B-.15))*drive);
      this.rot('head','right',-.13*Math.cos(TAU*(B-.15))*drive);
      this.rot('shoulderL','fwd',.18*drive*Math.max(0,side));
      this.rot('shoulderR','fwd',-.18*drive*Math.max(0,-side));
    }
    const power=this.role===ROLES.dancer?1:0;
    if (st === 0) {         // пружинит и качает кулаком вверх на каждый удар
      this.legs((0.1 + (0.22+.26*power) * dip) * A, 0.05 * sw * A);
      this.rot('hips', 'fwd', 0.05 * sw * A); this.rot('chest', 'up', 0.1 * tw * A); this.rot('chest', 'right', -0.08 * dip * A);
      this.rot('neck', 'right', -0.05 * dip * A); this.rot('head', 'right', -0.14 * dip * A);
      const u = 0.5 + 0.5 * c1;
      this.arm('R', lerp(this.reach('R', D(-0.2, 0.35, 0.5), 0.75), this.reach('R', D(-0.08, 1, 0.22), 0.95), u), this.pole('R', 0.6, 0.1, -0.3), aw);
      this.arm('L', this.reach('L', D(0.15, -0.2 - 0.1 * c1, 0.85), 0.55), this.pole('L', 0.5, -0.45, -0.15), aw);
    } else if (st === 1) {  // прыгает на месте, руки вверху покачиваются
      this.hop += (.065+.103*power) * air * air * A;
      this.legs((0.08 + (.26+.23*power) * dip) * A, 0.03 * sw * A);
      this.rot('chest', 'right', 0.06 * air * A); this.rot('head', 'right', 0.08 * air * A - 0.06 * dip * A); this.rot('chest', 'fwd', -0.05 * sw * A);
      for (const q of ['L', 'R']) this.arm(q, this.reach(q, D(sx(q) * 0.25 + 0.3 * sw + power*.32*dip, 0.95-power*.44*dip, 0.2), 0.93), this.pole(q, 0.6, 0.2, -0.2), aw);
    } else if (st === 2) {  // шаг на месте с подъёмом колена, руки работают как на бегу
      const sL = 0.5 * Math.pow(Math.max(0, sw), 2) * A, sR = 0.5 * Math.pow(Math.max(0, -sw), 2) * A;
      this.legs((0.08 + (.12+.22*power) * dip) * A, 0.06 * sw * A, sL, sR);
      this.rot('hips', 'fwd', 0.06 * sw * A); this.rot('chest', 'up', -0.14 * sw * A); this.rot('head', 'right', -0.1 * dip * A);
      for (const q of ['L', 'R']) { const f = sx(q) * sw; this.arm(q, this.reach(q, D(sx(q) * 0.12, -0.35 + (.18+.55*power) * f, 0.75 + 0.25 * f), 0.58+power*.28*Math.max(0,f)), this.pole(q, 0.35, -0.5, -0.3), aw); }
    } else {                // волна корпусом, руки «плывут» перед грудью из стороны в сторону
      this.legs((0.12 + (.18+.22*power) * dip) * A, 0.06 * sw * A);
      this.rot('spine', 'fwd', 0.08 * sw * A); this.rot('chest', 'right', -0.1 * dip * A); this.rot('chest', 'up', 0.08 * tw * A);
      this.rot('shoulderL', 'fwd', 0.07 * Math.max(0, sw) * A); this.rot('shoulderR', 'fwd', -0.07 * Math.max(0, -sw) * A);
      this.rot('head', 'right', -0.12 * dip * A); this.rot('head', 'fwd', 0.08 * sw * A);
      for (const q of ['L', 'R']) this.arm(q, this.reach(q, D(sx(q) * 0.1 + (.35+.38*power) * sw, -0.1 + (.1+.43*power) * c1, 0.7), 0.6+.24*power), this.pole(q, 0.6, -0.2, -0.2), aw);
    }
  }
  // посадки и стойка. surf — столешница стойки (в мире): локоть и стакан на неё
  pose(kind, w) {
    const t = this.t, b = this.rig.bones, D = (x, y, z) => new THREE.Vector3(x, y, z), sx = (q) => (q === 'L' ? 1 : -1);
    const c = ((t + this.lag * 40) % 8) / 8, sip = c > 0.78 ? 0.5 - 0.5 * Math.cos((c - 0.78) / 0.22 * Math.PI * 2) : 0;   // глоток раз в 8 с, без рывка в начале
    const vibe = -0.04 * Math.pow(0.5 + 0.5 * Math.cos(Math.PI * 2 * ((this.beat ?? t * 2) - this.lag)), 1.5);   // кивает в такт
    const mouth = () => this.loc(b.head).add(D(0, -0.06, 0.12));
    const sipR = (base, pole) => { this.arm('R', sip > 0.01 ? base.clone().lerp(mouth(), sip) : base, pole, w); if (sip > 0.01) { this.rot('head', 'right', 0.1 * sip * w); } };
    const top = this.surf != null ? this.locY(this.surf) : null;
    if (kind === 'pouf') {          // низкий пуф: колени высоко, наклонилась вперёд, локти на коленях, стакан в руках
      for (const q of ['L', 'R']) {
        this.rot('thigh' + q, 'right', -.125 * w); this.rot('shin' + q, 'right', (q==='L'?.105:.29) * w);
        this.rot('foot' + q, 'right', (q==='L'?.02:-.165) * w);
      }
      this.rot('spine', 'right', -0.22 * w); this.rot('chest', 'right', -0.1 * w); this.rot('neck', 'right', 0.18 * w); this.rot('head', 'right', (0.1 + vibe) * w);
      const kn = this.loc(b.shinL).add(this.loc(b.shinR)).multiplyScalar(0.5);
      this.arm('L', kn.clone().add(D(0.06, 0.12, 0.1)), this.pole('L', 0.3, -0.6, 0.1), w);
      sipR(kn.clone().add(D(-0.06, 0.14, 0.12)), this.pole('R', 0.3, -0.6, 0.1));
    } else if (kind === 'bag') {    // кресло-мешок: утонула и откинулась, ноги вытянуты, руки лежат по бокам
      this.rot('spine', 'right', 0.3 * w); this.rot('chest', 'right', 0.1 * w); this.rot('neck', 'right', -0.25 * w); this.rot('head', 'right', (-0.1 + vibe) * w);
      for (const q of ['L', 'R']) {
        const a = q === 'L' ? .52 : .37;
        this.rot('thigh' + q, 'right', -.03 * w); this.rot('shin' + q, 'right', a * w);
        this.rot('foot' + q, 'right', -(a - .03) * w);
      }
      for (const q of ['L', 'R']) this.arm(q, this.reach(q, D(sx(q) * 0.8, -0.6, -0.05), 0.9), this.pole(q, 0.5, 0.1, -0.4), w);
    } else if (kind === 'stool') {  // барный стул: ноги на подножке, левый локоть на стойке, стакан в правой
      this.rot('thighL', 'right', -0.15 * w); this.rot('thighR', 'right', -0.1 * w); this.rot('shinL', 'right', -0.3 * w); this.rot('shinR', 'right', -0.25 * w);
      this.rot('spine', 'right', -0.1 * w); this.rot('head', 'right', (0.06 + vibe) * w);
      if (top != null && this.P.shL.y - top > 0.12) {   // левое предплечье лежит на столешнице, в правой стакан у груди
        this.arm('L', D(this.P.shL.x - 0.1, top + 0.04, this.P.shL.z + 0.3), this.pole('L', 0.35, -0.55, 0), w);
        sipR(D(this.P.shR.x + 0.1, this.P.shR.y - 0.32, this.P.shR.z + 0.24), this.pole('R', 0.3, -0.5, -0.15));
      } else {
        for (const q of ['L', 'R']) this.arm(q, this.loc(b['shin' + q]).add(D(-sx(q) * 0.03, 0.06, -0.12)), this.pole(q, 0.3, -0.4, -0.2), w);
      }
    } else if (kind === 'chair') {  // стул, диван: прямо, чуть откинулась, руки на бёдрах, глоток
      if(this.lounge){
        for(const q of ['L','R']){
          this.rot('thigh'+q,'right',-.15*w);
          this.rot('shin'+q,'right',.22*w);
          this.rot('foot'+q,'right',-.07*w);
        }
        this.rot('chest','up',.12*w*Math.sin(t*.62));
      }
      this.rot('spine', 'right', 0.06 * w); this.rot('head', 'right', vibe * w);
      this.arm('L', this.loc(b.shinL).add(D(-0.03, 0.06, -0.12)), this.pole('L', 0.3, -0.4, -0.2), w);
      sipR(this.loc(b.shinR).add(D(0.03, 0.08, -0.1)), this.pole('R', 0.3, -0.4, -0.2));
    } else if (kind === 'lean') {   // стоит у стойки, правая со стаканом, вес на одной ноге
      this.legs(0.03 * w, 0, 0, 0.14 * w);
      this.rot('hips', 'fwd', 0.04 * w);
      const y = top != null ? top : this.P.shL.y - 0.3, gap = this.P.shL.y - y;
      if (gap > 0.24) {   // стойка ниже плеч на четверть метра и больше — наклонилась, оба предплечья на столешнице
        this.rot('spine', 'right', -0.22 * w); this.rot('chest', 'right', -0.06 * w); this.rot('neck', 'right', 0.15 * w); this.rot('head', 'right', (0.08 + vibe) * w);
        this.arm('L', D(this.P.shL.x - 0.1, y + 0.04, this.P.shL.z + 0.32), this.pole('L', 0.35, -0.55, 0), w);
        sipR(D(this.P.shR.x + 0.12, y + 0.09, this.P.shR.z + 0.3), this.pole('R', 0.35, -0.55, 0));
      } else {            // невысокий андроид, стойка почти по плечо: ладонь на краю столешницы, стакан у груди
        this.rot('head', 'right', vibe * w);
        if (gap > 0.04) this.arm('L', D(this.P.shL.x - 0.02, y + 0.03, this.P.shL.z + 0.3), this.pole('L', 0.3, -0.6, -0.1), w);
        sipR(D(this.P.shR.x + 0.1, this.P.shR.y - 0.34, this.P.shR.z + 0.22), this.pole('R', 0.3, -0.5, -0.15));
      }
    }
  }

  exchange({chat,mood,speaker,turn}) {
    const t=chat.t%4, side=turn?'L':'R', sign=turn?1:-1;
    const window=(start,end,ramp=.32)=>sm((t-start)/ramp)*sm((end-t)/ramp);
    const w=window(0,4,.5), beat=(k,start,end,strength=1,s=side)=>
      this.gesture({k,s},window(start,end)*strength,clamp((t-start)/(end-start),0,1));
    const tilt=(bone,axis,x)=>this.rot(bone,axis,x*w);
    if(mood===0){ // relaxed
      tilt('head','fwd',sign*.09);
      if(speaker){beat('present',.18,1.9);beat('spread',2,3.55,.65);}
      else{beat('nod',.85,1.6);beat('nod',2.45,3.24);}
    }else if(mood===1){ // angry interruption
      tilt('spine','right',speaker?-.24:.12);
      tilt('head','up',speaker?0:.28*Math.sin(t*9));
      if(speaker){beat('point',.12,1);beat('point',1,1.84);beat('spread',2,3.6);}
      else{beat('spread',.56,2);beat('point',2.65,3.94,.88);}
    }else if(mood===2){ // making a case, then a rebuttal
      tilt('chest','up',sign*.16*Math.sin(3*t));
      if(speaker){beat('present',.15,3.6);for(let n=0;n<3;n++)beat('beat',.38+n,1.26+n,1,turn?'R':'L');}
      else{this.fidget({k:'chin',s:side},window(0,2.4),t/4);beat('aside',2.4,3.92);}
    }else if(mood===3){
      if(speaker)beat('aside',0,1.66);
      const laugh=window(speaker?2:1.55,3.97,.45);
      this.rot('spine','right',laugh*(-.26+.095*Math.sin(19*t)));
      this.rot('head','right',laugh*(.31+.085*Math.sin(19*t-.6)));
      this.arm(side,this.loc(this.rig.bones.head).add(new THREE.Vector3(sign*.05,-.07,.15)),this.pole(side,.25,-.6,.1),laugh*.94);
    }else{
      tilt('spine','right',speaker?-.16:-.085);
      tilt('head','fwd',sign*(.19+.08*Math.sin(2*t)));
      tilt('head','up',sign*.32*window(1.6,3));
      if(speaker)beat('present',.4,2.7,.76);
      else this.fidget({k:'chin',s:side},window(.4,3.55),t/4);
    }
  }

  gesture(g, e, k) {
    const s = g.s, D = (x, y, z) => new THREE.Vector3(x, y, z), sx = s === 'L' ? 1 : -1;
    if(g.k==='tap'){
      const a=this.restAt || {y:1.1,z:.32};
      const tap=Math.sin(k*Math.PI*2)**2;
      this.arm(s,D(sx*.19,a.y+.080+.039*tap,Math.min(.39,a.z+.06)),this.pole(s,.09,-.27,-.11),e,0,true);
    } else if(g.k==='aside'){
      this.rot('chest','up',sx*.13*e);
      this.rot('head','fwd',-sx*.11*e);
      this.arm(s,this.reach(s,D(sx*.72,-.26,.62),.82),this.pole(s,.23,-.24,-.08),e,e);
    } else if (g.k === 'present') {       // ладонь вперёд-вверх, «вот смотри»
      this.arm(s, this.reach(s, D(sx * 0.35, -0.75 + 0.25 * k, 0.6), 0.8), this.pole(s, 0.35, -0.35, -0.15), e, e);
    } else if (g.k === 'spread') { // обе руки в стороны
      for (const q of ['L', 'R']) this.arm(q, this.reach(q, D((q === 'L' ? 1 : -1) * 0.75, -0.6, 0.4), 0.85), this.pole(q, 0.45, -0.3, -0.2), e, e);
      this.rot('shoulderL', 'fwd', 0.08 * e); this.rot('shoulderR', 'fwd', -0.08 * e);
    } else if (g.k === 'point') {  // показать рукой
      this.arm(s, this.reach(s, D(sx * 0.12, -0.2, 1), 0.95), this.pole(s, 0.3, -0.4, 0), e);
    } else if (g.k === 'beat') {   // короткий взмах кистью у пояса
      this.arm(s, this.reach(s, D(sx * 0.2, -0.8 + 0.15 * Math.sin(k * Math.PI * 2), 0.55), 0.8), this.pole(s, 0.35, -0.35, -0.2), e, e * 0.6);
    } else if (g.k === 'nod') {
      this.rot('neck', 'right', 0.16 * Math.sin(k * Math.PI) * e); this.rot('head', 'right', 0.1 * Math.sin(k * Math.PI * 2) * e);
    }
  }

  fidget(f, e, k) {
    const P = this.P, s = f.s, sx = s === 'L' ? 1 : -1, o = s === 'L' ? 'R' : 'L';
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    switch (f.k) {
      case 'hip': {                // рука на бедре, вес на ту же ногу
        const sh = P['sh' + s];
        this.arm(s, V(sh.x + sx * 0.07, sh.y - this.R[s] * 0.78, sh.z - 0.04), this.pole(s, 0.5, -0.15, -0.3), e);
        this.rot('hips', 'fwd', -sx * 0.04 * e); this.rot('chest', 'fwd', sx * 0.05 * e); break;
      }
      case 'cross': {              // руки скрещены на груди
        for (const q of ['L', 'R']) { const qx = q === 'L' ? 1 : -1; this.arm(q, P.chest.clone().add(V(-qx * 0.07, q === 'L' ? -0.02 : -0.05, 0.12)), this.pole(q, 0.3, -0.35, 0.12), e); }
        this.rot('chest', 'right', -0.03 * e); break;
      }
      case 'chin': {               // задумалась: рука у подбородка, другая держит локоть
        this.arm('R', P.head.clone().add(V(0, -0.1, 0.1)), this.pole('R', 0.15, -0.4, 0.2), e);
        this.arm('L', P.chest.clone().add(V(-0.05, -0.08, 0.13)), this.pole('L', 0.3, -0.35, 0.1), e);
        this.rot('neck', 'fwd', -0.07 * e); this.rot('neck', 'right', 0.06 * e); break;
      }
      case 'glasses': {            // Док поправляет очки
        const push = Math.sin(clamp((k - 0.35) / 0.3, 0, 1) * Math.PI);
        this.arm('R', P.head.clone().add(V(-0.015, 0.02 + 0.015 * push, 0.105)), this.pole('R', 0.3, -0.3, 0.2), e);
        this.rot('neck', 'right', 0.05 * e); break;
      }
      case 'neck': {               // потереть шею
        const rub = 0.02 * Math.sin(k * Math.PI * 6);
        this.arm(s, P.neck.clone().add(V(sx * 0.04 + rub, 0.03, -0.06)), this.pole(s, 0.25, 0.35, 0.25), e);
        this.rot('neck', 'right', 0.15 * e); this.rot('neck', 'fwd', sx * 0.08 * e); break;
      }
      case 'wipe': {               // утереть лоб
        this.arm('R', P.head.clone().add(V(-0.08 + 0.16 * sm(k), 0.07, 0.1)), this.pole('R', 0.35, -0.1, 0.2), e);
        this.rot('neck', 'right', 0.08 * e); break;
      }
      case 'stretch': {            // потянуться
        const up = Math.sin(clamp(k, 0, 1) * Math.PI);
        for (const q of ['L', 'R']) { const qx = q === 'L' ? 1 : -1; this.arm(q, P.head.clone().add(V(qx * 0.13, 0.32, -0.02)), this.pole(q, 0.45, 0.1, -0.15), e); }
        this.rot('chest', 'right', -0.14 * up * e); this.rot('neck', 'right', -0.12 * up * e); break;
      }
      case 'shrug': {              // пожать плечами
        const b = Math.sin(k * Math.PI);
        this.rot('shoulderL', 'fwd', 0.2 * b * e); this.rot('shoulderR', 'fwd', -0.2 * b * e); this.rot('neck', 'fwd', 0.06 * b * e); break;
      }
      case 'check': {              // разглядывает ладонь / ногти
        this.arm(s, this.reach(s, V(-sx * 0.2, -0.45, 0.85), 0.72), this.pole(s, 0.35, -0.35, -0.05), e, e);
        this.rot('neck', 'right', 0.32 * e); this.rot('neck', 'up', sx * 0.15 * e); break;
      }
      case 'look': {               // оглядеться
        this.rot('neck', 'up', 0.5 * Math.sin(k * Math.PI * 2) * e); this.rot('chest', 'up', 0.12 * Math.sin(k * Math.PI * 2) * e); break;
      }
    }
    void o;
  }
}
