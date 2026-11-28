// «Живые» позы поверх клипов: дыхание, перенос веса, привычки (рука на бедре, скрещённые руки, поправить очки…),
// жесты в разговоре, кивки, пока слушает, и работа у своей станции. Всё процедурно — IK рук и повороты костей
// в осях корпуса, — поэтому подходит любому скелету Rig (и Искре, и Море с одним Idle).
// Оси корпуса: вперёд +Z, влево +X, вверх +Y. Поворот вокруг «вправо» на +a — наклон вперёд/вниз.
import * as THREE from 'three';
import { rotateBoneWorld } from './character.js';
import { clamp } from './util.js';

const sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const env = (t, dur, a = 0.45, b = 0.5) => sm(Math.min(t / a, (dur - t) / b, 1));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);

// чем занята у станции и какие у неё привычки
export const ROLES = {
  wick: { work: 'gun', fid: ['hip', 'neck', 'shrug', 'check', 'cross', 'look'] },
  patch: { work: 'tinker', fid: ['wipe', 'stretch', 'neck', 'hip', 'look'] },
  doc: { work: 'notes', fid: ['glasses', 'cross', 'chin', 'look', 'glasses'] },
  shoha: { work: 'count', fid: ['hip', 'cross', 'look', 'shrug', 'chin'] },
  hero: { work: null, fid: ['hip', 'neck', 'stretch', 'look', 'check', 'shrug'] },
  any: { work: null, fid: ['hip', 'cross', 'look', 'shrug', 'neck'] },
};
const FIDDUR = { hip: [4, 7], cross: [4, 8], chin: [3, 5], glasses: [1.6, 1.9], neck: [2.2, 3], wipe: [1.8, 2.2], stretch: [2.8, 3.4], shrug: [1.4, 1.8], check: [2.5, 3.5], look: [2.6, 3.6] };

export class Life {
  constructor(rig, o = {}) {
    this.rig = rig; this.role = ROLES[o.role] || ROLES.any; this.t = Math.random() * 20;
    this.fid = null; this.fidIn = 1 + Math.random() * 3; this.gest = null; this.gestIn = 0.3; this.nodIn = 2;
    this.workW = 0; this.workOn = true; this.workT = 6 + Math.random() * 10; this.rummage = null; this.rumIn = 8 + Math.random() * 8;
    this.busy = false;   // занята работой — голову к Санко не поворачивать
    const R = {};
    for (const s of ['L', 'R']) R[s] = rig.armLen[s] ? rig.armLen[s][0] + rig.armLen[s][1] : 0.4;
    this.R = R;
    this.P = {}; for (const k of ['hips', 'chest', 'neck', 'head', 'shL', 'shR']) this.P[k] = new THREE.Vector3();
    this.reqs = [];
    const keys = ['hips', 'spine', 'chest', 'neck', 'head', 'shoulderL', 'shoulderR', 'upperarmL', 'upperarmR', 'forearmL', 'forearmR', 'handL', 'handR'];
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
  arm(s, tgt, pole, w, palmUp = 0) { if (w > 0.01) this.reqs.push({ s, tgt, pole, w, palmUp }); }
  pole(s, x, y, z) { const k = s === 'L' ? 1 : -1; return this.P['sh' + s].clone().add(new THREE.Vector3(k * x, y, z)); }
  rot(key, axis, ang) { const b = this.rig.bones[key]; if (!b || Math.abs(ang) < 1e-4) return; Q.setFromAxisAngle(this.ax[axis], ang); rotateBoneWorld(b, Q); }

  // кадр без слоя (играет разовый клип) — запомнить позу клипа, чтобы restore не вернул старую
  snap() { for (const r of this.rig.restore || []) r[1].copy(r[0].quaternion); this.reqs.length = 0; }
  // s: { talking, listening, near (м до Санко), work (можно работать), still (героиня стоит) }
  update(dt, s = {}) {
    const rig = this.rig; if (rig.dead || !rig.bones.chest) return;
    for (const r of rig.restore || []) r[1].copy(r[0].quaternion);   // поза клипа до наших добавок
    this.t += dt; this.frame(); this.reqs.length = 0;
    const t = this.t;
    // дыхание и перенос веса — всегда
    const sway = Math.sin(t * 0.47), br = Math.sin(t * 1.75);
    this.rot('hips', 'fwd', 0.022 * sway); this.rot('spine', 'fwd', -0.012 * sway); this.rot('chest', 'fwd', -0.014 * sway);
    this.rot('chest', 'right', -0.018 * br); this.rot('shoulderL', 'fwd', 0.012 * br); this.rot('shoulderR', 'fwd', -0.012 * br);
    // работа у станции: циклы «работает — перерыв», в разговоре и вблизи Санко — нет
    const canWork = !!this.role.work && s.work !== false && !s.talking && !s.listening && (s.near ?? 99) > 2.6;
    this.workT -= dt; if (this.workT <= 0) { this.workOn = !this.workOn; this.workT = this.workOn ? 10 + Math.random() * 9 : 3 + Math.random() * 3; }
    const wantW = canWork && this.workOn ? 1 : 0;
    this.workW += (wantW - this.workW) * (1 - Math.exp(-dt * 3));
    this.busy = this.workW > 0.5;
    if (this.workW > 0.01) this.work(this.role.work, this.workW, dt);
    // жесты в разговоре
    if (s.talking) {
      this.gestIn -= dt;
      if (!this.gest && this.gestIn <= 0) { const k = pick(['present', 'present', 'spread', 'point', 'nod', 'beat']); this.gest = { k, s: Math.random() < 0.6 ? 'R' : 'L', t: 0, dur: k === 'nod' ? 0.7 : 0.9 + Math.random() * 0.6 }; }
      this.rot('chest', 'up', 0.035 * Math.sin(t * 1.3));
    }
    if (this.gest) { const g = this.gest; g.t += dt; const e = env(g.t, g.dur, 0.22, 0.35); this.gesture(g, e, g.t / g.dur); if (g.t >= g.dur) { this.gest = null; this.gestIn = s.talking ? 0.15 + Math.random() * 0.7 : 99; } }
    if (!s.talking && this.gestIn > 50) this.gestIn = 0.2;
    // слушает: изредка кивает
    if (s.listening && !s.talking) { this.nodIn -= dt; if (this.nodIn <= 0 && !this.gest) { this.gest = { k: 'nod', s: 'R', t: 0, dur: 0.7 }; this.nodIn = 2.5 + Math.random() * 4; } }
    // привычки — когда не работает и не жестикулирует
    const free = this.workW < 0.3 && !s.talking && s.still !== false;
    if (!this.fid) { this.fidIn -= dt; if (free && this.fidIn <= 0) { const k = s.listening ? pick(['hip', 'cross', 'chin']) : pick(this.role.fid); const [a, b] = FIDDUR[k]; this.fid = { k, t: 0, dur: (s.listening ? 1.6 : 1) * (a + Math.random() * (b - a)), s: Math.random() < 0.5 ? 'L' : 'R' }; } }
    if (this.fid) { const f = this.fid; if (!free) f.t = Math.max(f.t, f.dur - 0.5); f.t += dt; const e = env(f.t, f.dur, 0.5, 0.5); this.fidget(f, e, f.t / f.dur); if (f.t >= f.dur) { this.fid = null; this.fidIn = 3 + Math.random() * 6; } }
    // руки — в конце, по порядку (каждый следующий запрос смешивается с уже полученной позой)
    for (const r of this.reqs) {
      rig.armIK(r.s, this.W(r.tgt), this.W(r.pole), r.w);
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
    void P;
  }

  gesture(g, e, k) {
    const s = g.s, D = (x, y, z) => new THREE.Vector3(x, y, z), sx = s === 'L' ? 1 : -1;
    if (g.k === 'present') {       // ладонь вперёд-вверх, «вот смотри»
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
