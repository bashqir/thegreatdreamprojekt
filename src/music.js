// Музыка — саундтрек SGII OST файлами (assets/music/ost, подборки по ключам — ost.js, список — docs/soundtrack.md).
// Ключ — зона (town, mall, metro, highway, skyscraper, office, port, bunker, construction), menu (Убежище и меню), club,
// drema — бой с ДРЁМОЙ, takano — вступление и бой с капитаном.
// Нет подборки (Лес, экраны итогов) — тишина: в Лесу звучит только эмбиент зоны.
// Две «деки» — смена трека плавным переходом; трек доиграл — следующий из той же подборки, подряд не повторяется.
// Убежище — «по радио» (полоса как у приёмника, лёгкий перегруз, тише), и только когда у депо есть ток:
// music.gate(ключ) решает, можно ли играть (main.js: в депо — с Генераторной 1-го уровня)
// Радио из редактора уровней (setEmitters): музыка звучит из точки в комнате — панорама, затухание с расстоянием,
// эхо по акустике зоны (общий ревербератор audio.revSend). Пока радио есть — «плоский» выход приглушён
import { OST } from './ost.js';

export const PLAYLIST = OST;   // для редактора катсцен (шаг «Музыка») — те же ключи
const RADIO = new Set(['menu']);
const shaper = (k) => { const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); } return c; };

class Music {
  constructor() { this.cur = null; this.want = null; this.last = {}; this.vol = 0.8; this.gate = null; this.ready = false; }
  brawl(intro){
    this.syncIntro=intro;
    if(intro)this.setNightcore(false);
    this.play('brawl',true);
    return this.decks?.[this.di]?.el;
  }
  takano(intro){
    this.syncIntro=intro;
    if(intro)this.setNightcore(false);
    this.play('takano',true);
    return this.decks?.[this.di]?.el;
  }
  prepareBoss(key){
    // The local game server does not implement byte ranges. A blob URL makes
    // seeking work even before the first frame of the track has played.
    if(!this[key+'Url'])this[key+'Url']=fetch(OST[key][0].f)
      .then(r=>{if(!r.ok)throw Error(r.status);return r.blob();})
      .then(blob=>URL.createObjectURL(blob))
      .catch(()=>{this[key+'Url']=null;return OST[key][0].f;});
    return this[key+'Url'];
  }
  finishIntro(skip){
    this.syncIntro=false;
    const el=this.decks?.[this.di]?.el;
    const start=this.cur==='brawl'?56:this.cur==='takano'?48:0;
    if(el&&start&&skip){
      if(el.readyState>=1)el.currentTime=start;
      else this.decks[this.di].seek=start;
    }
  }
  setNightcore(on) {
    if(this.syncIntro)on=false;
    if (!this.decks || !!this.nightcore === on) return;
    this.nightcore = on;
    for (const { el } of this.decks) {
      el.preservesPitch = !on;
      el.defaultPlaybackRate = el.playbackRate = on ? 1.25 : 1;
    }
  }
  init(audio) {
    if (this.audio) return Promise.resolve();
    this.audio = audio;
    try {
      const ctx = audio.ctx;
      this.fOut = ctx.createGain();
      this.dry = ctx.createGain(); this.wet = ctx.createGain(); this.wet.gain.value = 0;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 320; hp.Q.value = 0.7;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3300; lp.Q.value = 0.7;
      const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 1400; pk.gain.value = 4; pk.Q.value = 0.8;
      const sh = ctx.createWaveShaper(); sh.curve = shaper(1.8); sh.oversample = '2x';
      const rg = ctx.createGain(); rg.gain.value = 0.5;
      this.flat = ctx.createGain(); this.flat.connect(audio.music);   // обычный выход (без радио в комнате)
      this.fOut.connect(this.dry); this.dry.connect(this.flat);
      this.fOut.connect(hp); hp.connect(lp); lp.connect(pk); pk.connect(sh); sh.connect(rg); rg.connect(this.wet); this.wet.connect(this.flat);
      this.rg = rg; this.em = [];
      const deck = () => { const el = new Audio(); el.preload = 'auto'; const g = ctx.createGain(); g.gain.value = 0; ctx.createMediaElementSource(el).connect(g); g.connect(this.fOut); const d = { el, g }; el.onended = () => { if (this.on && this.decks[this.di] === d) this.next(); }; return d; };
      this.decks = [deck(), deck()]; this.di = 0; this.ready = true;
    } catch (e) { console.warn('музыка не подключилась —', e.message); }
    if (this.want) { const w = this.want; this.want = null; this.play(w, true); }
    if (this.wantEm) { const w = this.wantEm; this.wantEm = null; this.setEmitters(w); }
    return Promise.resolve();
  }
  // радио в комнате: list — [{ x, y, z, vol, ref, rev, tone: 'radio' | 'clean' }] или null (музыка снова обычная)
  setEmitters(list) {
    if (!this.ready) { this.wantEm = list; return; }
    const ctx = this.audio.ctx, t = ctx.currentTime, L = (list || []).filter(Boolean);
    for (const e of this.em) { e.g.gain.cancelScheduledValues(t); e.g.gain.setTargetAtTime(0, t, 0.3); setTimeout(() => { try { e.src.disconnect(e.g); } catch (er) { } e.out.disconnect(); e.send.disconnect(); }, 1600); }
    this.em = [];
    this.flat.gain.cancelScheduledValues(t); this.flat.gain.setTargetAtTime(L.length ? 0 : 1, t, 0.35);
    for (const r of L) {
      const src = r.tone === 'clean' ? this.fOut : this.rg, g = ctx.createGain(); g.gain.value = 0; src.connect(g);
      const p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = Math.max(0.5, +r.ref || 4); p.rolloffFactor = 1; p.maxDistance = 80;
      p.positionX.value = r.x; p.positionY.value = r.y; p.positionZ.value = r.z;
      const out = ctx.createGain(); g.connect(p); p.connect(out); out.connect(this.audio.music);
      const send = ctx.createGain(); out.connect(send); send.connect(this.audio.revSend);
      // приёмник тише чистого звука (полоса и перегруз), выровнять
      g.gain.setTargetAtTime((r.vol ?? 1) * (r.tone === 'clean' ? 1 : 1.6), t, 0.35);
      this.em.push({ src, g, out, send, rev: r.rev ?? 0.6 });
    }
    this.syncSend();
  }
  // эхо радио идёт мимо шины музыки — держать его громкость вровень с ползунком «Музыка» (main.js applySet)
  syncSend() { if (!this.audio || !this.audio.music) return; const m = this.audio.music.gain.value; for (const e of this.em || []) e.send.gain.value = e.rev * m; }
  // list — ключ подборки; force — перезапустить, даже если уже играет. Нет подборки или gate не пускает — тишина
  play(list, force = false) {
    if (!this.ready) { this.want = list; return; }
    if (this.cur === list && this.on && !force) return;
    this.cur = list;
    if (!OST[list] || !OST[list].length || (this.gate && !this.gate(list))) { this.fadeOut(); return; }
    this.next();
  }
  next() {
    const L = OST[this.cur]; if (!L || !L.length || !this.decks) return;
    let i = Math.floor(Math.random() * L.length); if (L.length > 1 && i === this.last[this.cur]) i = (i + 1) % L.length;
    this.last[this.cur] = i;
    const ctx = this.audio.ctx, t = ctx.currentTime, old = this.decks[this.di];
    this.di ^= 1; const d = this.decks[this.di];
    old.g.gain.cancelScheduledValues(t); old.g.gain.setTargetAtTime(0, t, 0.5);
    setTimeout(() => { if (this.decks[this.di] !== old) old.el.pause(); }, 3000);
    d.g.gain.cancelScheduledValues(t); d.g.gain.setValueAtTime(0, t);
    const radio = RADIO.has(this.cur), key = this.cur;
    const token=d.token={};
    d.seek=this.syncIntro?0:key==='brawl'?56:key==='takano'?48:0;
    const start=src=>{
      if(!this.on||this.decks[this.di]!==d||token!==d.token)return;
      d.el.onloadedmetadata=()=>{
        if(d.token===token&&d.seek){d.el.currentTime=d.seek;d.seek=0;}
      };
      d.el.src=src;
    d.el.play().then(() => {
      d.g.gain.setTargetAtTime(this.vol, ctx.currentTime, 0.6);
      if (this.onTrack) try { this.onTrack({ title: L[i].t, key }); } catch (e) { }   // плашка «сейчас играет» (nowplaying.js)
    }).catch((e) => console.warn('музыка:', L[i].f, e.message));
    };
    this.on = true; this.track = L[i].t;
    if(key==='takano'||key==='brawl'){
      d.el.pause();d.el.removeAttribute('src');d.el.load();
      this.prepareBoss(key).then(start);
    }else start(L[i].f);
    this.dry.gain.setTargetAtTime(radio ? 0 : 1, t, 0.3); this.wet.gain.setTargetAtTime(radio ? 1 : 0, t, 0.3);
  }
  fadeOut() {
    if (!this.decks || !this.on) return; this.on = false; this.track = null;
    const t = this.audio.ctx.currentTime; for (const d of this.decks) { d.g.gain.cancelScheduledValues(t); d.g.gain.setTargetAtTime(0, t, 0.5); }
    setTimeout(() => { if (!this.on) for (const d of this.decks) d.el.pause(); }, 2500);
  }
  stop() { this.cur = null; this.want = null; this.fadeOut(); }
}
export const music = new Music();
