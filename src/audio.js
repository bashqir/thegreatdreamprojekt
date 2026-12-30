// Звук: сэмплы из старой игры + синтез. HRTF-позиционирование, реверб по
// акустике комнаты, окклюзия фильтром, процедурный эмбиент и музыка.
import { rand, pick } from './util.js';
import { STAND03 } from './stand03.js';
import { STAND04 } from './stand04.js';

// мужские голоса убраны (2026-11-25): реплики роботов rb_*, вскрики и смерть Санко sp/mp/lp/dth — файлы лежат в assets/sfx, не грузятся
import { voiceLine, voiceFile } from './androidvoice.js';
// tools/shotgun_sfx.py, seconds within shotguns.ogg
const SHOTGUN_CLIPS = {rack:1.36,insert:2.12,open:2.50,pair:2.88,close:3.26,draw:3.64,floor:4.02};
const SFX_FILES = `shot.wav fire rayshot rayout rayin rifleshot rifleout riflein rocketshot rocketout rocketin explode take jewel empty chickhit chick0 chick1 chick2 bulletin bulletout buy step0 step1 step2 step3 step4 step5 step6 step7 step8 btn0 btn1 swap0 swap1 osa_f1 osa_f2 osa_f3 osa_ro osa_ri sg_f1 sg_f2 sg_f3 sg_ro sg_ri db_f1 db_f2 db_f3 db_ro rg_f1 rg_f2 rg_ro rg_ri eg_ro eg_ri repair hook_throw hook_pull slide dodge parry hit1 hit2 fs1 fs2 fs3 fs4 fs5 fs6 gun_draw kat_draw kat_sw1 kat_sw2 kat_sw3 foot_sw1 foot_sw2 foot_sw3 foot_h1 foot_h2 foot_h3 kat_h1 kat_h2 kat_h3 e_rev1 e_rev2 e_rev3 e_rifle e_gatling e_laser1 e_laser2 e_alien1 e_alien2 e_alien3 e_incin e_lpist1 e_lpist2 e_lpist3 e_lpist4 mine_arm pist_f1 pist_f2 pist_f3 pist_f4 dw_carbine dw_eshotgun dw_epistol dw_smg dw_railgun dw_rocket dw_shotgun heartbeat flame_f carbine_new.ogg loot_small.ogg loot_medium.ogg loot_heavy.ogg vanquish_f.wav car-horn-beep truck-horn-pls roll parkour osa_charge osa_fly`.split(/\s+/);

// Шаги Санко (автор 2026-12-12): робошаги fs* (как у спутницы Канны), питч вверх на 35% через playbackRate —
// длина сэмпла при этом укорачивается, автора это устраивает.
// STEP_LP — приглушение по мягкой поверхности, чтобы робошаг не звучал одинаково везде.
const STEP_PITCH = 1.35;
const STEP_LP = { carpet: 800, water: 1000, dirt: 1200, grass: 1300, sand: 1300, gravel: 2600, wood: 3000 };

// Раздельные лимиты: цепь взрывов не занимает места для выстрела Санко или реплики.
const LIMIT = { world: 18, blast: 4, local: 10, player: 8, speech: 12, loop: 8 };
const MAX_EMITTERS = 6;

class AudioSys {
  active = { world: 0, blast: 0, local: 0, player: 0, speech: 0, loop: 0 };
  hrtfCount = 0;
  synthCount = 0;
  recent = new Map();
  constructor() { this.ready = false; this.buffers = {}; this.voices = 0; this.listenerPos = { x: 0, y: 0, z: 0 }; this.occluder = null; this.emitters = []; }
  init() {
    if (this.ctx) return;
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    // мастер-компрессор: взрывы не рвут динамики, тихое слышно
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -16; this.comp.knee.value = 10; this.comp.ratio.value = 4; this.comp.attack.value = 0.004; this.comp.release.value = 0.25;
    this.master.connect(this.comp).connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.gain.value = 1; this.sfx.connect(this.master);
    this.music = ctx.createGain(); this.music.gain.value = 0.42; this.music.connect(this.master);
    this.amb = ctx.createGain(); this.amb.gain.value = 0.55; this.amb.connect(this.master);
    // «уши» под водой/оглушение — общий фильтр на эффекты
    this.deaf = ctx.createBiquadFilter(); this.deaf.type = 'lowpass'; this.deaf.frequency.value = 20000;
    this.deaf.connect(this.sfx);
    this.reverb = ctx.createConvolver(); this.revGain = ctx.createGain(); this.revGain.gain.value = 0.3;
    this.reverb.connect(this.revGain).connect(this.master);
    this.revSend = ctx.createGain(); this.revSend.gain.value = 1; this.revSend.connect(this.reverb);
    this.setAcoustics({ size: 0.5, decay: 1.2, wet: 0.25, damp: 6000 });
    this.noiseBuf = this.makeNoise(2);
    this.ready = true;
    this.loadAll();
  }
  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume(); }
  async loadAll() {
    await Promise.all([voiceFile, 'vertibird.ogg', 'siren_echo.ogg', 'coin_soft.wav', 'takano_cue.ogg', 'takano_combat.ogg', 'mag_pull.wav', 'stand03.ogg', 'stand04.ogg', 'shotguns.ogg', ...SFX_FILES].map(async (f) => {
      const name = f.includes('.') ? f.split('.')[0] : f;
      const file = f.includes('.') ? f : f + '.mp3';
      try {
        const r = await fetch('assets/sfx/' + file);
        const ab = await r.arrayBuffer();
        this.buffers[name] = await this.ctx.decodeAudioData(ab);
      } catch (e) { /* нет — значит синтез */ }
    }));
  }
  makeNoise(sec) {
    const b = this.ctx.createBuffer(1, this.ctx.sampleRate * sec, this.ctx.sampleRate);
    const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  // импульсный отклик: экспоненциально затухающий шум с фильтрацией высоких
  setAcoustics({ size = 0.5, decay = 1.2, wet = 0.25, damp = 6000 }) {
    if (!this.ctx) return;
    const sr = this.ctx.sampleRate, len = Math.floor(sr * Math.max(0.2, decay));
    const b = this.ctx.createBuffer(2, len, sr);
    const pre = Math.floor(sr * 0.008 * (1 + size * 3));
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0; const a = Math.exp(-2 * Math.PI * damp / sr);
      for (let i = 0; i < len; i++) {
        if (i < pre) { d[i] = 0; continue; }
        const t = (i - pre) / sr;
        const env = Math.pow(1 - (i - pre) / (len - pre), 2.2) * Math.exp(-t * (3.5 / decay));
        // ранние отражения — редкие щелчки
        const early = (i - pre) < sr * 0.06 * (1 + size) && Math.random() < 0.004 ? (Math.random() * 2 - 1) * 2.5 : 0;
        const n = (Math.random() * 2 - 1) + early;
        lp = lp * a + n * (1 - a);
        d[i] = lp * env;
      }
    }
    this.reverb.buffer = b;
    this.revGain.gain.setTargetAtTime(wet, this.ctx.currentTime, 0.3);
  }
  setListener(pos, fwd, up = { x: 0, y: 1, z: 0 }) {
    if (!this.ctx) return;
    const L = this.ctx.listener, t = this.ctx.currentTime;
    this.listenerPos = pos;
    if (this.emitters.length && t >= (this.nextMix || 0)) this.mixEmitters(t);
    if (L.positionX) {
      L.positionX.setTargetAtTime(pos.x, t, 0.02); L.positionY.setTargetAtTime(pos.y, t, 0.02); L.positionZ.setTargetAtTime(pos.z, t, 0.02);
      L.forwardX.setTargetAtTime(fwd.x, t, 0.02); L.forwardY.setTargetAtTime(fwd.y, t, 0.02); L.forwardZ.setTargetAtTime(fwd.z, t, 0.02);
      L.upX.value = up.x; L.upY.value = up.y; L.upZ.value = up.z;
    } else { L.setPosition(pos.x, pos.y, pos.z); L.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z); }
  }
  // выход голоса: позиционирование + окклюзия + реверб
  route(node, o, hrtf = false) {
    const ctx = this.ctx;
    let out = node, pan = null;
    if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; out.connect(f); out = f; }
    if (o.pos) {
      const p = pan = ctx.createPanner();
      p.panningModel = hrtf ? 'HRTF' : 'equalpower'; p.distanceModel = 'inverse';
      p.refDistance = o.ref ?? 2.2; p.rolloffFactor = o.roll ?? 1.1; p.maxDistance = 80;
      p.positionX.value = o.pos.x; p.positionY.value = o.pos.y; p.positionZ.value = o.pos.z;
      // окклюзия: стена между нами — глухо
      if (this.occluder && !o.noOcc && this.occluder(o.pos)) {
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; out.connect(f); out = f;
      }
      out.connect(p); out = p;
    }
    const g = ctx.createGain(); g.gain.value = o.vol ?? 1; out.connect(g); g.pan = pan;
    g.connect(o.bus || this.deaf);
    if (o.rev !== 0) {
      const send = ctx.createGain(); send.gain.value = o.rev ?? 0.6; g.connect(send); send.connect(this.revSend);
    }
    return g;
  }
  // Реплики с печатью вызывают функцию по мере вывода текста. Не ставим в очередь
  // звук пропущенных строк. Для титров без печати играем по таймеру.
  dialogue(id, text, pitch, ms) {
    const timeline = [];
    const cues = voiceLine(id, text, pitch, ms, timeline);
    if (!cues) return null;
    clearTimeout(this.greeting);
    let i = 0, cursor = 0;
    const speak = (at, pos) => {
      if (!cues[i] || cues[i].at > at) return;
      const cue = cues[i++];
      this.play('android_vowels', pos ? { ...cue, pos, vol: .22 } : cue);
      return cue.mouth;
    };
    speak.visible = at => {
      while (cursor < timeline.length && timeline[cursor] <= at) cursor++;
      return cursor;
    };
    speak.seconds = ((timeline.at(-1) || 0) * (ms ?? 28) + 100) / 1000;
    return speak;
  }
  greet(id, text, pitch) {
    const cues = voiceLine(id, text, pitch);
    if (!cues || !this.ready) return;
    clearTimeout(this.greeting);
    const start = performance.now();
    const next = i => {
      const c = cues[i];
      if (!c) return;
      this.greeting = setTimeout(() => {
        if (performance.now() - start < c.at*28 + 80) this.play('android_vowels', c);
        next(i+1);
      }, Math.max(0, start + (c.at-1)*28 - performance.now()));
    };
    next(0);
  }
  // Общая обработка на канал, отдельные слоги не создают собственные линии задержки.
  voiceBus(kind) {
    const buses = this.voiceBuses ||= {};
    if (buses[kind]) return buses[kind];
    const city = kind === 'drema', enemy = kind === 'hostile', ctx = this.ctx;
    const input = ctx.createBiquadFilter(), filter = ctx.createBiquadFilter();
    input.type = 'highpass'; input.frequency.value = city ? 220 : enemy ? 105 : 115;
    filter.frequency.value = city ? 1730 : enemy ? 4050 : 2450;
    if (city) input.connect(filter);
    else {
      const bass = ctx.createBiquadFilter();
      bass.type = 'lowshelf'; bass.frequency.value = enemy ? 340 : 285;
      bass.gain.value = enemy ? 4 : 3.5;
      input.connect(bass).connect(filter);
    }
    let out = filter;
    if (!city) {
      const grit = ctx.createWaveShaper();
      grit.curve = Float32Array.from({ length: 1025 }, (_, i) =>
        Math.tanh((i/512-1)*(enemy ? 10 : 4)) * (enemy ? .21 : .32));
      filter.connect(grit); out = grit;
    }
    const dry = ctx.createGain(); dry.gain.value = city ? .43 : enemy ? .82 : .63;
    out.connect(dry).connect(city ? this.amb : this.deaf);
    const taps = city ? [[.135,.38],[.29,.26],[.48,.19],[.71,.12],[.99,.07]]
      : enemy ? [[.016,.37],[.051,.15]] : [[.067,.36],[.144,.27],[.23,.20],[.355,.14],[.52,.10],[.72,.07],[.94,.04]];
    for (const [time, level] of taps) {
      const d = ctx.createDelay(1), g = ctx.createGain();
      d.delayTime.value = time; g.gain.value = level;
      out.connect(d).connect(g).connect(city ? this.amb : this.deaf);
    }
    if (kind === 'metroPA') {
      const send = ctx.createGain();
      send.gain.value = 1.15;
      out.connect(send).connect(this.revSend);
    }
    return buses[kind] = input;
  }
  worldLine(kind, text, actor) {
    if (!this.ready || !this.buffers.android_vowels) return;
    const ms = kind === 'drema' ? 45 : kind === 'metroPA' ? 36 : 23;
    const cues = voiceLine(kind, text, 1.2, ms);
    if (!cues?.length) return;
    const lines = this.worldLines ||= new Map();
    lines.set(kind, { cues, ms, actor, elapsed: 0, index: 0 });
    return (cues.at(-1).at - 1)*ms + 300;
  }
  tickLines(dt) {
    if (!this.worldLines?.size) return;
    for (const [kind,line] of this.worldLines) {
      line.elapsed += dt*1000;
      const { actor, cues, ms } = line, c = cues[line.index];
      if (actor?.dead) { this.worldLines.delete(kind); continue; }
      if (line.elapsed < (c.at-1)*ms) continue;
      const enemy = kind === 'hostile', city = kind === 'drema';
      const opts = { ...c, bus: this.voiceBus(kind), pos: actor?.pos, ref: 6,
        rev: city ? .84 : enemy ? .34 : 1.55, vol: city ? .24 : enemy ? .39 : .31 };
      this.play('android_vowels', opts);
      if (enemy) this.play('android_vowels', { ...opts, rate: c.rate*.79, delay: .022, vol: .15 });
      if (++line.index === cues.length) this.worldLines.delete(kind);
    }
  }
  // Два независимых голоса. Залп дроби и цепочка разрушений не суммируют саб.
  impactBass(pos, damage, blast = false, mat = '') {
    if (!this.ready || !(damage > 0) || !Number.isFinite(damage)) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const lane = blast ? 'blastTail' : 'hitTail', prev = this[lane];
    const weight = mat === 'glass' || mat === 'ceramic' ? .5 : mat === 'wood' ? .78 : 1;
    const power = damage / (damage + (blast ? 12 : 7));
    const level = blast ? .15 + power * .46 : (.045 + power * .31) * weight;
    if (prev && t - prev.time < (blast ? .09 : .042) && level <= prev.level * 1.15) return;
    if (prev && t < prev.end) prev.gain.gain.setTargetAtTime(0, t, .009);
    const duration = blast ? .29 + .47 * power : .1 + .21 * power;
    const low = blast ? 55 - 20 * power : 93 - 43 * power;
    const voice = ctx.createGain();
    voice.gain.setValueAtTime(0, t);
    voice.gain.linearRampToValueAtTime(level, t + .006);
    voice.gain.exponentialRampToValueAtTime(level * .25, t + duration * .42);
    voice.gain.exponentialRampToValueAtTime(.0001, t + duration);
    const tone = ctx.createOscillator();
    tone.frequency.setValueAtTime(low * (blast ? 2.45 : 1.9), t);
    tone.frequency.exponentialRampToValueAtTime(low, t + duration * .29);
    tone.frequency.exponentialRampToValueAtTime(low * .88, t + duration);
    tone.connect(voice);
    // Вторая гармоника сохраняет удар на маленьких динамиках.
    const harmonic = this.osc('sine', low * 3, t, duration * .78, { f1: low * 2, ft: duration * .25, v: .21, a: .004 });
    harmonic.connect(voice);
    const gain = this.route(voice, { pos, hrtf: false, rev: .04, ref: blast ? 5 : 2.2, roll: blast ? .7 : 1.1 });
    tone.start(t); tone.stop(t + duration);
    this[lane] = { time:t, end:t+duration, gain, level };
    return this[lane];
  }
  lootImpact(size, pos, speed) {
    if (!this.ctx || speed < .7) return;
    const now = this.ctx.currentTime;
    this.dropTimes ||= {};
    if (now - (this.dropTimes[size] ?? -1) < .075) return;
    this.dropTimes[size] = now;
    this.play('loot_'+size, {pos:pos.clone(), vol:Math.min(.62,.16+speed*.067), jit:.08, rev:.22});
  }
  // Имена событий не зависят от общих исходников оружия и кнопок.
  shotgun(key, vol, pos) {
    const rack=key==='rack';
    return this.play('shotguns',{offset:SHOTGUN_CLIPS[key],duration:rack?.71:.33,vol,pos,rev:.13,rate:1,jit:rack?0:.035});
  }
  cue(key, fallback, o = {}) {
    if(key==='dbl' && this.buffers.shotguns)
      return this.play('shotguns',{...o,offset:0,duration:1.31,jit:.02,rev:.36});
    const clip = STAND04[key];
    if (!clip || !this.buffers.stand04) return this.play(fallback, o);
    const [offset, duration] = clip, t = this.ctx.currentTime;
    this.cues ||= new Map();
    const voices = this.cues.get(key) || [];
    // Одна длинная запись на струю, с мягким перезапуском при удержании.
    if (key === 'flamer') {
      const held = t - this.lastFlame < .18;
      this.lastFlame = t;
      if (held && voices.length && t - voices[0].start < 1.15) return voices[0].handle;
    }
    const limit = key === 'flamer' || key === 'hover' || key === 'tick' || key === 'equip' ? 1 :
      key === 'smg' || key === 'lmg' || key === 'civar' ? 3 : 2;
    const handle = this.play('stand04', { ...o, offset, duration, event: key });
    if (!handle) return null;
    if (voices.length >= limit) {
      const old = voices.shift();
      if (old.end > t) old.handle.stop(key === 'flamer' ? .06 : .012);
    }
    voices.push({ start:t, end:t+duration/handle.src.playbackRate.value, handle });
    this.cues.set(key, voices);
    return handle;
  }
  play(name, o = {}) {
    if (!this.ready) return null;
    if (Array.isArray(name)) name = pick(name);
    const buf = this.buffers[name];
    if (!buf) { if (SYN[name]) return this.syn(name, o); return null; }
    const group = o.loop ? 'loop' : name === 'android_vowels' ? 'speech' :
      o.event === 'boom' ? 'blast' : o.important ? 'player' : o.pos ? 'world' : 'local';
    const count = this.active[group];
    if (count >= LIMIT[group]) return null;
    let near = false;
    if (group === 'world' || group === 'blast') {
      if (o.pos) {
        const a = this.listenerPos, b = o.pos, ref = o.ref ?? 2.2;
        const d = Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z);
        near = d <= ref * 3;
        // Резерв для ближних событий. До создания узлов и проверки стен.
        if (!near && count >= LIMIT[group] * .65) return null;
      }
      // Дубли одного события в залпе. Различаем клипы банка и отложенные удары.
      const id = (o.event || name) + ':' + near + ':' + (o.delay || 0);
      const now = this.ctx.currentTime;
      if (now < this.recent.get(id)) return null;
      this.recent.set(id, now + (group === 'blast' ? .08 : near ? .018 : .04));
    }
    const hrtf = near && o.hrtf !== false && this.hrtfCount < 4;
    const ctx = this.ctx, s = ctx.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = (o.rate ?? 1) * (1 + (o.jit ?? 0.06) * (Math.random() * 2 - 1));
    if (o.loop) s.loop = true;
    const g = this.route(s, o, hrtf);
    const when = ctx.currentTime + (o.delay || 0);
    if (o.duration != null) s.start(when, o.offset || 0, o.duration);
    else s.start(when, o.offset || 0);
    this.voices++; this.active[group]++;
    if (hrtf) this.hrtfCount++;
    s.onended = () => {
      this.voices--; this.active[group]--;
      if (hrtf) this.hrtfCount--;
    };
    return { src: s, gain: g, pan: g.pan, stop: (t = 0.05) => { try { g.gain.setTargetAtTime(0, ctx.currentTime, t); s.stop(ctx.currentTime + t * 6); } catch (e) { } } };
  }
  syn(name, o = {}) {
    if (!this.ready) return null;
    if (name === 'coin') {
      // У сейфа монеты подбираются пачкой. Несколько монет дают один тихий отклик.
      const t = this.ctx.currentTime;
      if (t < (this.nextCoin || 0)) return null;
      this.nextCoin = t + .095;
      if (this.buffers.coin_soft) return this.play('coin_soft', { ...o, rev: .08, jit: .025 });
      return SYN.coin(this, o);
    }
    let key = name;
    if (name === 'impact') {
      // Для стен остаётся короткий удар по материалу. Длинные звуки разрушения идут отдельно.
      key = o.mat === 'metal' ? 'impactMetal' : o.mat === 'flesh' ? 'impact' : null;
    }
    if ((key === 'ui' || key === 'card') && this.buffers.stand04 && STAND04[key]) {
      const base = key === 'ui' ? 520 : 440;
      return this.cue(key, null, { ...o, rate: Math.max(.5, Math.min(2, (o.f || base)/base)),
        bus: o.bus || this.master, rev: key === 'ui' ? .05 : 1, jit: 0 });
    }
    const variants = this.buffers.stand03 && STAND03[key];
    if (variants) {
      this.lastTake ||= {};
      const n = variants.length, prev = this.lastTake[key];
      const i = n === 1 ? 0 : prev == null ? Math.floor(Math.random()*n) : (prev + 1 + Math.floor(Math.random()*(n-1))) % n;
      this.lastTake[key] = i;
      const [offset, duration] = variants[i];
      const opts = { ...o, offset, duration, event: key, rate: o.pitch ?? o.rate ?? 1 };
      if (key === 'boom') {
        opts.ref = 5; opts.roll = .7; opts.rev = 1.2; opts.important = true;
        if (o.big) opts.rate *= .88;
      }
      if (key === 'ui' || key === 'card') {
        const base = key === 'ui' ? 520 : 440;
        opts.rate *= Math.max(.5, Math.min(2, (o.f || base)/base));
        opts.bus = o.bus || this.master; opts.rev = key === 'ui' ? .05 : 1; opts.jit = 0;
      }
      if (key === 'hammer') {
        for (const delay of [.45,.9]) this.play('stand03', { ...opts, delay: (o.delay || 0) + delay });
      }
      if (key === 'tink') opts.vol = (o.vol ?? 1) * .5;
      if (key === 'rico') opts.delay = (o.delay || 0) + .02;
      if (key === 'impactMetal' && Math.random() < .18) this.syn('rico', o);
      return this.play('stand03', opts);
    }
    if (this.synthCount >= 16 && !(name === 'step' && this.buffers.fs1)) return null;
    try { return SYN[name] ? SYN[name](this, o) : null; } catch (e) { return null; }
  }
  // Звук катушек следует за игровым временем, включая замедление и паузу.
  railTick(g,pulse) {
    const ctx=this.ctx;
    if(!ctx)return;
    const t=ctx.currentTime;
    const stage=g?.id!=='railgun' ? null : pulse ? 'charge' :
      g.cd>1e-8 && g.coolDuration ? 'cool' : null;
    let v=this.railVoice;
    if(v && (v.gun!==g || v.stage!==stage || t>=v.until)){
      v.gain.gain.setTargetAtTime(0,t,.006);
      for(const src of v.sources)src.stop(t+.04);
      if(v.gun===g && v.stage==='cool' && g.cd<=1e-8){
        // Короткое закрытие клапана.
        this.noise(t,.076,{type:'bandpass',f:2650,f1:780,q:2,v:.22}).connect(this.deaf);
        this.osc('triangle',420,t,.09,{f1:160,v:.065}).connect(this.deaf);
      }
      this.railVoice=v=null;
    }
    if(!stage)return;
    const charging=stage==='charge';
    if(!v){
      const gain=ctx.createGain(), air=ctx.createBiquadFilter(), mix=ctx.createGain();
      const core=ctx.createOscillator(), whine=ctx.createOscillator(), noise=ctx.createBufferSource();
      gain.gain.value=0;
      gain.connect(this.deaf);
      core.type='triangle';
      core.connect(gain);
      whine.connect(mix).connect(gain);
      mix.gain.value=charging?.32:.13;
      noise.buffer=this.noiseBuf;
      noise.loop=true;
      air.type='bandpass';
      air.Q.value=charging?3.5:1.1;
      const hiss=ctx.createGain();
      hiss.gain.value=charging?.52:3.4;
      noise.connect(air).connect(hiss).connect(gain);
      v=this.railVoice={stage,gun:g,gain,air,core,whine,sources:[core,whine,noise],until:t};
      for(const src of v.sources)src.start(t);
    }
    // Не оставлять гул, если вкладка перестала получать кадры.
    if(v.until-t<.18){
      v.until=t+.48;
      for(const src of v.sources)src.stop(v.until);
    }
    const u=charging ? Math.min(1,pulse.elapsed/pulse.duration) : 1-g.cd/g.coolDuration;
    const pitch=charging ? 83+276*u*u : 206*Math.pow(.28,u);
    const volume=charging ? .035+.12*u : .13*(1-.76*u)*Math.min(1,u*7);
    const tau=g.ammoMode?.006:.018;
    v.core.frequency.setTargetAtTime(pitch,t,tau);
    v.whine.frequency.setTargetAtTime(pitch*(charging?2.36-.34*u:1.54),t,tau);
    v.air.frequency.setTargetAtTime(charging ? 640+2400*u*u : 3700*Math.pow(.115,u),t,tau);
    v.gain.gain.setTargetAtTime(volume,t,tau);
  }
  // ---------- синтезаторные помощники
  osc(type, f, t0, dur, o = {}) {
    const ctx = this.ctx, os = ctx.createOscillator(); os.type = type; os.frequency.setValueAtTime(f, t0);
    if (o.f1) os.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t0 + (o.ft ?? dur));
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(o.v ?? 0.5, t0 + (o.a ?? 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    os.connect(g); os.start(t0); os.stop(t0 + dur + 0.05);
    g.sourceNode = os;
    return g;
  }
  noise(t0, dur, o = {}) {
    const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = o.type || 'lowpass'; f.frequency.setValueAtTime(o.f ?? 2000, t0); f.Q.value = o.q ?? 0.7;
    if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t0 + (o.ft ?? dur));
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(o.v ?? 0.5, t0 + (o.a ?? 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f).connect(g); s.start(t0, Math.random() * 1.5); s.stop(t0 + dur + 0.05);
    g.sourceNode = s;
    return g;
  }
  bundle(nodes, o) {
    const m = this.ctx.createGain();
    for (const n of nodes) {
      n.connect(m);
      if (n.sourceNode) {
        this.synthCount++;
        n.sourceNode.onended = () => { this.synthCount--; };
      }
    }
    this.route(m, o); return m;
  }
  // ---------- эмбиент
  startAmbience(def) {
    this.stopAmbience();
    if (!this.ctx || !def) return;
    const ctx = this.ctx, t = ctx.currentTime, nodes = [];
    const bed = ctx.createGain(); bed.gain.value = 0; bed.gain.setTargetAtTime(1, t, 1.5); bed.connect(this.amb);
    for (const L of def.layers || []) {
      if (L.kind === 'noise') {
        const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
        const f = ctx.createBiquadFilter(); f.type = L.ft || 'lowpass'; f.frequency.value = L.f; f.Q.value = L.q || 0.7;
        const g = ctx.createGain(); g.gain.value = L.v;
        if (L.lfo) { const lo = ctx.createOscillator(); lo.frequency.value = L.lfo; const lg = ctx.createGain(); lg.gain.value = L.lfoAmt ?? L.f * 0.5; lo.connect(lg).connect(f.frequency); lo.start(); nodes.push(lo); const lo2 = ctx.createOscillator(); lo2.frequency.value = L.lfo * 0.37; const lg2 = ctx.createGain(); lg2.gain.value = L.v * 0.6; lo2.connect(lg2).connect(g.gain); lo2.start(); nodes.push(lo2); }
        s.connect(f).connect(g).connect(bed); s.start(); nodes.push(s);
      } else if (L.kind === 'pad') {
        // эмбиент-пэд: аккорд из расстроенных пар, фильтр и громкость медленно «дышат» (Лес — вместо музыки)
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = L.f || 700; f.Q.value = 0.6;
        const g = ctx.createGain(); g.gain.value = L.v;
        const lo = ctx.createOscillator(); lo.frequency.value = L.lfo || 0.05; const lg = ctx.createGain(); lg.gain.value = (L.f || 700) * 0.5; lo.connect(lg).connect(f.frequency); lo.start(); nodes.push(lo);
        const lo2 = ctx.createOscillator(); lo2.frequency.value = (L.lfo || 0.05) * 0.61; const lg2 = ctx.createGain(); lg2.gain.value = L.v * 0.6; lo2.connect(lg2).connect(g.gain); lo2.start(); nodes.push(lo2);
        const dt = L.detune || 5;
        for (const fr of L.notes || []) for (const d of [-dt, dt]) { const o = ctx.createOscillator(); o.type = L.wave || 'triangle'; o.frequency.value = fr; o.detune.value = d; const og = ctx.createGain(); og.gain.value = 1 / ((L.notes.length || 1) * 2); o.connect(og).connect(f); o.start(); nodes.push(o); }
        f.connect(g).connect(bed);
      } else if (L.kind === 'hum') {
        // фоновый гул зоны — тоже «Гул техники» (ползунок в настройках) и вдвое тише прежнего
        const hb = ctx.createGain(); hb.gain.value = this.humVol ?? 1; hb.connect(bed); (this.humAmb ||= []).push(hb);
        for (const [fr, v] of L.partials) { const o = ctx.createOscillator(); o.type = L.wave || 'sine'; o.frequency.value = fr; const g = ctx.createGain(); g.gain.value = v * L.v * 0.5; o.connect(g).connect(hb); o.start(); nodes.push(o); }
      }
    }
    // случайные события: птицы, капли, собаки вдали, скрипы, поезда
    const ev = () => {
      if (!this.ambOn) return;
      const e = pick(def.events || []);
      if (e && SYN[e]) {
        const a = Math.random() * Math.PI * 2, r = rand(6, 30);
        this.syn(e, { pos: { x: this.listenerPos.x + Math.cos(a) * r, y: this.listenerPos.y + rand(-1, 6), z: this.listenerPos.z + Math.sin(a) * r }, vol: rand(0.25, 0.6), bus: this.amb, noOcc: true });
      }
      this.ambTimer = setTimeout(ev, rand(def.gap?.[0] ?? 2, def.gap?.[1] ?? 7) * 1000);
    };
    this.ambOn = true; this.ambNodes = nodes; this.ambBed = bed;
    this.ambTimer = setTimeout(ev, 1500);
  }
  stopAmbience() {
    this.ambOn = false; clearTimeout(this.ambTimer);
    if (this.ambBed) { const b = this.ambBed, ns = this.ambNodes; b.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4); setTimeout(() => { ns.forEach((n) => { try { n.stop(); } catch (e) { } }); b.disconnect(); }, 2500); }
    this.ambBed = null; this.ambNodes = [];
    for (const e of this.emitters) e.stop(0.2);
    this.emitters = [];
  }
  // позиционный луп в комнате (холодильник, лампа, костёр, сервер, радио)
  setHum(v) { this.humVol = v; if (this.humBus) this.humBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1); for (const g of this.humAmb || []) g.gain.setTargetAtTime(v, this.ctx.currentTime, 0.1); }
  emitter(kind, pos) {
    if (!this.ctx) return { stop() { } };
    const e = { kind, pos, sound: null, stop(tc) {
      this.stopped = true;
      this.sound?.stop(tc);
      this.sound = null;
    } };
    this.emitters.push(e);
    this.nextMix = 0;
    return e;
  }
  // Координаты слушателя актуальны после входа в комнату. Даём уже звучащим
  // объектам фору по расстоянию, чтобы на границе не переключались туда-сюда.
  mixEmitters(t) {
    this.nextMix = t + .2;
    const p = this.listenerPos, list = [];
    for (const e of this.emitters) {
      if (!e.kind || e.stopped) continue; // в списке также есть обработчики остановки дронов
      const b = e.pos;
      e.rank = ((p.x-b.x)**2 + (p.y-b.y)**2 + (p.z-b.z)**2) * (e.sound ? .7 : 1);
      list.push(e);
    }
    list.sort((a,b) => a.rank - b.rank);
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (i < MAX_EMITTERS) e.sound ||= this.startEmitter(e.kind, e.pos);
      else if (e.sound) { e.sound.stop(.04); e.sound = null; }
    }
  }
  startEmitter(kind, pos) {
    const ctx = this.ctx, nodes = [], m = ctx.createGain(); m.gain.value = 0;
    const add = (n) => { n.connect(m); nodes.push(n); };
    // генератор и холодильник вдвое тише прежнего (автор: гул техники)
    if (kind === 'fridge' || kind === 'server' || kind === 'generator' || kind === 'neon') {
      const base = { fridge: 50, server: 120, generator: 33, neon: 100 }[kind];
      for (const [k, v] of [[1, 0.5], [2, 0.25], [3, 0.12], [5.02, 0.05]]) { const o = ctx.createOscillator(); o.type = kind === 'neon' ? 'sawtooth' : 'sine'; o.frequency.value = base * k; const g = ctx.createGain(); g.gain.value = v * (kind === 'neon' ? 0.05 : kind === 'server' ? 0.07 : 0.09); o.connect(g); add(g); o.start(); nodes.push(o); }
      if (kind === 'server' || kind === 'generator') { const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = kind === 'server' ? 3000 : 400; const g = ctx.createGain(); g.gain.value = kind === 'server' ? 0.02 : 0.025; s.connect(f).connect(g); add(g); s.start(); nodes.push(s); }
    } else if (kind === 'fire') {
      const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; const g = ctx.createGain(); g.gain.value = 0.25;
      const lo = ctx.createOscillator(); lo.frequency.value = 7; const lg = ctx.createGain(); lg.gain.value = 0.15; lo.connect(lg).connect(g.gain); lo.start(); nodes.push(lo);
      s.connect(f).connect(g); add(g); s.start(); nodes.push(s);
      const crackle = () => { if (!m._alive) return; this.syn('crackle', { pos, vol: 0.25 }); m._t = setTimeout(crackle, rand(80, 600)); }; m._alive = true; crackle();
    } else if (kind === 'water') {
      const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 0.6; const g = ctx.createGain(); g.gain.value = 0.18;
      const lo = ctx.createOscillator(); lo.frequency.value = 0.3; const lg = ctx.createGain(); lg.gain.value = 600; lo.connect(lg).connect(f.frequency); lo.start(); nodes.push(lo);
      s.connect(f).connect(g); add(g); s.start(); nodes.push(s);
    } else if (kind === 'radio') {
      // радиоприёмник: шипение + обрывки мелодии
      const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2500; f.Q.value = 1.5; const g = ctx.createGain(); g.gain.value = 0.05; s.connect(f).connect(g); add(g); s.start(); nodes.push(s);
      const notes = [0, 3, 7, 10, 12, 7, 5, 3]; let i = 0;
      const tick = () => { if (!m._alive) return; const t0 = ctx.currentTime; const fr = 330 * Math.pow(2, notes[i++ % notes.length] / 12); const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = fr; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1200; const gg = ctx.createGain(); gg.gain.setValueAtTime(0.0001, t0); gg.gain.exponentialRampToValueAtTime(0.04, t0 + 0.02); gg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3); o.connect(bp).connect(gg).connect(m); o.start(t0); o.stop(t0 + 0.35); m._t = setTimeout(tick, 320); };
      m._alive = true; tick();
    } else if (kind === 'drip') {
      const tick = () => { if (!m._alive) return; this.syn('drip', { pos, vol: 0.35 }); m._t = setTimeout(tick, rand(600, 2600)); }; m._alive = true; tick();
    }
    // гул (холодильник, сервер, генератор, неон) — через свою шину: её громкость — «Гул техники» в настройках
    const hum = kind === 'fridge' || kind === 'server' || kind === 'generator' || kind === 'neon';
    if (hum && !this.humBus) { this.humBus = ctx.createGain(); this.humBus.gain.value = this.humVol ?? 1; this.humBus.connect(this.amb); }
    const out = this.route(m, { pos, vol: 1, rev: 0.4, bus: hum ? this.humBus : this.amb, ref: 1.5, roll: 1.4, noOcc: true });
    m.gain.setTargetAtTime(1, ctx.currentTime, 0.5);
    return { stop: (tc = 0.2) => {
      m._alive = false; clearTimeout(m._t);
      m.gain.setTargetAtTime(0, ctx.currentTime, tc);
      for (const n of nodes) n.stop?.(ctx.currentTime + 6 * tc);
      setTimeout(() => out.disconnect(), 6000 * tc + 50);
    } };
  }
  // ---------- музыка: процедурный секвенсор, слои по интенсивности
  startMusic(def) {
    this.stopMusic();
    if (!this.ctx || !def) return;
    this.mdef = def; this.mstep = 0; this.mOn = true; this.intensity = this.intensity ?? 0.2;
    this.mNext = this.ctx.currentTime + 0.1;
    this.mBus = this.ctx.createGain(); this.mBus.gain.value = 0; this.mBus.gain.setTargetAtTime(1, this.ctx.currentTime, 2); this.mBus.connect(this.music);
    // гул-подложка
    const pad = this.ctx.createGain(); pad.gain.value = 0.05; pad.connect(this.mBus); this.mPad = pad; this.mPadOsc = [];
    for (const k of [1, 1.5, 2.01]) { const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = def.root * k / 2; const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300; const lo = this.ctx.createOscillator(); lo.frequency.value = 0.07 * k; const lg = this.ctx.createGain(); lg.gain.value = 180; lo.connect(lg).connect(f.frequency); lo.start(); o.connect(f).connect(pad); o.start(); this.mPadOsc.push(o, lo); }
    this.mTimer = setInterval(() => this.schedule(), 50);
  }
  stopMusic() {
    this.mOn = false; clearInterval(this.mTimer);
    if (this.mBus) { const b = this.mBus, os = this.mPadOsc; b.gain.setTargetAtTime(0, this.ctx.currentTime, 0.8); setTimeout(() => { os.forEach((o) => { try { o.stop(); } catch (e) { } }); b.disconnect(); }, 4000); }
    this.mBus = null;
  }
  setIntensity(v) { this.intensity = v; }
  schedule() {
    if (!this.mOn) return;
    const d = this.mdef, ctx = this.ctx, spb = 60 / d.bpm / 4;
    while (this.mNext < ctx.currentTime + 0.2) {
      const s = this.mstep % 64, t = this.mNext, I = this.intensity, bar = Math.floor(this.mstep / 16) % 4;
      const scale = d.scale; const deg = (n) => d.root * Math.pow(2, (scale[((n % scale.length) + scale.length) % scale.length] + 12 * Math.floor(n / scale.length)) / 12);
      const out = this.mBus;
      const g = (n, v) => { const x = ctx.createGain(); x.gain.value = v; n.connect(x); x.connect(out); };
      // бас-остинато
      if (d.bass[s % d.bass.length] !== null && I > 0.05) {
        const n = d.bass[s % d.bass.length] + d.prog[bar]; g(this.oscN('sawtooth', deg(n) / 2, t, spb * 1.8, 0.0, 380 + I * 900), 0.22);
      }
      // ударные — только когда бой
      if (I > 0.45) {
        if (d.kick[s % 16]) { g(this.osc('sine', 140, t, 0.28, { f1: 38, ft: 0.12, v: 0.9 }), 0.7); }
        if (d.snare[s % 16]) { g(this.noise(t, 0.18, { type: 'bandpass', f: 1800, q: 0.6, v: 0.6 }), 0.45); g(this.osc('triangle', 190, t, 0.1, { f1: 120, v: 0.4 }), 0.3); }
        if (I > 0.65 && s % 2 === 0) g(this.noise(t, 0.04, { type: 'highpass', f: 7000, v: 0.3 }), 0.25);
        if (I > 0.85 && d.kick[(s + 8) % 16] && s % 4 === 2) g(this.noise(t, 0.08, { type: 'lowpass', f: 400, v: 0.6 }), 0.3);
      } else if (s % 16 === 0 && I > 0.1) {
        g(this.osc('sine', 60, t, 1.2, { f1: 40, v: 0.5 }), 0.35);  // далёкий удар-«сердце»
      }
      // мелодия-обрывки
      if (d.lead[s % d.lead.length] !== null && (I > 0.3 || (bar === 3 && Math.random() < 0.5))) {
        g(this.oscN(d.leadWave || 'square', deg(d.lead[s % d.lead.length] + d.prog[bar] + 7), t, spb * 2.5, 0.0, 1800), 0.05 + I * 0.04);
      }
      this.mPad.gain.setTargetAtTime(0.04 + (1 - I) * 0.05, t, 0.5);
      this.mNext += spb; this.mstep++;
    }
  }
  oscN(type, f, t, dur, a, lp) {
    const ctx = this.ctx, o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
    const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(lp, t); fl.frequency.exponentialRampToValueAtTime(lp * 0.3, t + dur);
    const gg = ctx.createGain(); gg.gain.setValueAtTime(0.0001, t); gg.gain.exponentialRampToValueAtTime(0.5, t + 0.008); gg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(fl).connect(gg); o.start(t); o.stop(t + dur + 0.05); return gg;
  }
}

// ---------------------------------------------------------------- синтез
const SYN = {
  wakeVision(A,o){
    const t=A.ctx.currentTime;
    A.bundle([
      A.noise(t,.052,{type:'bandpass',f:1950,q:.9,v:.36}),
      A.osc('sine',52,t,.65,{f1:138,ft:.29,v:.36,a:.07}),
      A.noise(t+.16,.42,{type:'bandpass',f:450,f1:3600,ft:.28,q:2,v:.22,a:.08}),
      A.osc('triangle',290,t+.42,.21,{f1:680,ft:.12,v:.09}),
      A.osc('sine',840,t+.74,.09,{f1:640,v:.10}),
      A.osc('sine',1070,t+1.24,.24,{f1:1050,v:.105})
    ],{...o,rev:.09,important:true});
  },
  boom(A, o) { // взрыв: щелчок, рёв шума вниз, саб
    const t = A.ctx.currentTime, k = o.big ? 1.4 : 1;
    const n = [A.noise(t, 1.6 * k, { f: 5000, f1: 120, ft: 0.9 * k, v: 1.0 }), A.osc('sine', 90, t, 1.1 * k, { f1: 28, ft: 0.8, v: 1.0 }), A.noise(t, 0.05, { type: 'highpass', f: 2500, v: 0.9 })];
    A.bundle(n, { ...o, ref: 5, roll: 0.7, rev: 1.2, vol: (o.vol ?? 1) * 1.1, important: true });
    // отзвук-гроза по комнате
    const n2 = [A.noise(t + 0.15, 2.2 * k, { f: 600, f1: 80, v: 0.35, a: 0.2 })]; A.bundle(n2, { vol: 0.4 * (o.vol ?? 1), rev: 1.5 });
  },
  glass(A, o) {
    const t = A.ctx.currentTime, n = [A.noise(t, 0.35, { type: 'highpass', f: 3500, v: 0.7 })];
    for (let i = 0; i < 7; i++) n.push(A.osc('sine', rand(2500, 7000), t + rand(0, 0.25), rand(0.05, 0.25), { v: 0.15 }));
    A.bundle(n, { ...o, rev: 0.9 });
  },
  wood(A, o) {
    const t = A.ctx.currentTime;
    A.bundle([A.noise(t, 0.22, { type: 'bandpass', f: rand(500, 900), q: 1.5, v: 0.9 }), A.osc('triangle', rand(120, 200), t, 0.12, { f1: 60, v: 0.6 }), A.noise(t + 0.05, 0.3, { type: 'bandpass', f: 1800, q: 2, v: 0.3 })], { ...o, rev: 0.7 });
  },
  metal(A, o) {
    const t = A.ctx.currentTime, f = rand(300, 700) * (o.pitch || 1);
    A.bundle([A.osc('sine', f, t, 0.9, { v: 0.4 }), A.osc('sine', f * 2.76, t, 0.6, { v: 0.25 }), A.osc('sine', f * 5.4, t, 0.3, { v: 0.15 }), A.noise(t, 0.04, { type: 'highpass', f: 3000, v: 0.6 })], { ...o, rev: 0.9 });
  },
  canalSplash(A, o) {
    const t=A.ctx.currentTime;
    A.bundle([
      A.noise(t,.22,{type:'lowpass',f:940,f1:185,v:1}),
      A.noise(t+.028,.59,{type:'bandpass',f:3200,f1:680,q:.7,v:.58,a:.033}),
      A.noise(t+.21,.47,{type:'highpass',f:2100,v:.18,a:.06})
    ],{...o,rev:.42});
  },
  thud(A, o) {
    const t = A.ctx.currentTime;
    A.bundle([A.osc('sine', rand(70, 110) * (o.pitch || 1), t, 0.18, { f1: 40, v: 0.8 }), A.noise(t, 0.08, { f: 700, v: 0.5 })], { ...o, rev: 0.5 });
  },
  ceramic(A, o) {
    const t = A.ctx.currentTime, n = [A.noise(t, 0.2, { type: 'bandpass', f: 2600, q: 1, v: 0.7 })];
    for (let i = 0; i < 4; i++) n.push(A.osc('sine', rand(1800, 3800), t + rand(0, 0.12), 0.18, { v: 0.15 }));
    A.bundle(n, { ...o, rev: 0.8 });
  },
  concrete(A, o) {
    const t = A.ctx.currentTime;
    A.bundle([A.noise(t, 0.6, { f: 1500, f1: 200, v: 0.9 }), A.osc('sine', 60, t, 0.4, { f1: 30, v: 0.7 }), A.noise(t + 0.1, 0.9, { type: 'bandpass', f: 3000, q: 0.5, v: 0.15, a: 0.1 })], { ...o, rev: 1 });
  },
  plastic(A, o) {
    const t = A.ctx.currentTime;
    A.bundle([A.noise(t, 0.12, { type: 'bandpass', f: rand(1200, 2200), q: 3, v: 0.7 }), A.osc('square', rand(300, 500), t, 0.05, { v: 0.15 })], { ...o, rev: 0.5 });
  },
  paper(A, o) {
    const t = A.ctx.currentTime; A.bundle([A.noise(t, 0.3, { type: 'highpass', f: 2500, v: 0.4, a: 0.05 })], { ...o, rev: 0.4 });
  },
  tink(A, o) { // гильза/осколок
    const t = A.ctx.currentTime, f = rand(3000, 5500);
    A.bundle([A.osc('sine', f, t, 0.12, { v: 0.25 }), A.osc('sine', f * 1.5, t + 0.05, 0.08, { v: 0.12 })], { ...o, rev: 0.4, vol: (o.vol ?? 1) * 0.5 });
  },
  impact(A, o) { // пуля в поверхность
    const t = A.ctx.currentTime, m = o.mat || 'concrete';
    const F = { concrete: 2200, wood: 900, metal: 3800, glass: 5000, flesh: 500, dirt: 700, fabric: 600, ceramic: 3000, plastic: 1600, paper: 2500 }[m] || 2000;
    const n = [A.noise(t, m === 'flesh' ? 0.12 : 0.07, { type: 'bandpass', f: F, q: 1.2, v: 0.8 })];
    if (m === 'metal') n.push(A.osc('sine', rand(1500, 3000), t, 0.25, { v: 0.2 }));
    if (m === 'flesh') n.push(A.osc('sine', 110, t, 0.1, { f1: 60, v: 0.6 }));
    A.bundle(n, { ...o, rev: 0.6 });
    if (m !== 'flesh' && Math.random() < 0.18) A.syn('rico', o);
  },
  rico(A, o) {
    const t = A.ctx.currentTime + 0.02, f = rand(1800, 3200);
    A.bundle([A.osc('sine', f, t, 0.35, { f1: f * 0.55, ft: 0.35, v: 0.18 })], { ...o, rev: 0.8 });
  },
  whiz(A, o) { // пролёт пули мимо уха
    const t = A.ctx.currentTime;
    A.bundle([A.noise(t, 0.12, { type: 'bandpass', f: 3500, f1: 1500, q: 4, v: 0.5, a: 0.03 })], { ...o, rev: 0.2 });
  },
  zap(A, o) {
    const t = A.ctx.currentTime;
    A.bundle([A.osc('sawtooth', rand(800, 1200), t, 0.18, { f1: 200, v: 0.3 }), A.noise(t, 0.12, { type: 'highpass', f: 4000, v: 0.4 })], { ...o, rev: 0.6 });
  },
  laser(A, o) {
    const t = A.ctx.currentTime;
    A.bundle([A.osc('square', 1600, t, 0.25, { f1: 180, v: 0.25 }), A.osc('sine', 800, t, 0.3, { f1: 100, v: 0.3 })], { ...o, rev: 0.8 });
  },
  enemyShot(A, o) {
    const t = A.ctx.currentTime;
    A.bundle([A.noise(t, 0.25, { f: 3500, f1: 300, v: 0.8 }), A.osc('sine', 160, t, 0.12, { f1: 50, v: 0.6 })], { ...o, rev: 1.0 });
  },
  shutter(A, o) { // рольставня
    const t = A.ctx.currentTime, n = [];
    for (let i = 0; i < 9; i++) n.push(A.noise(t + i * 0.07, 0.06, { type: 'bandpass', f: 900 + i * 40, q: 2, v: 0.5 }));
    n.push(A.osc('sine', 70, t + 0.6, 0.3, { f1: 40, v: 0.8 }));
    A.bundle(n, { ...o, rev: 1 });
  },
  veil(A, o) {
    const t = A.ctx.currentTime;
    A.bundle([A.osc('sawtooth', 55, t, 1.0, { f1: 110, v: 0.3, a: 0.2 }), A.osc('sine', 880, t, 0.8, { f1: 220, v: 0.1 }), A.noise(t, 0.8, { type: 'bandpass', f: 600, f1: 3000, q: 3, v: 0.3, a: 0.2 })], { ...o, rev: 1.2 });
  },
  pickup(A, o) {
    const t = A.ctx.currentTime;
    A.bundle([A.osc('square', 660, t, 0.08, { v: 0.12 }), A.osc('square', 990, t + 0.06, 0.1, { v: 0.12 })], { ...o, rev: 0.3 });
  },
  coin(A, o) {
    const t = A.ctx.currentTime;
    A.bundle([A.osc('sine', 485, t, .14, { v: .26 }), A.osc('sine', 728, t + .024, .15, { v: .14 })], { ...o, rev: .08 });
  },
  ui(A, o) {
    const t = A.ctx.currentTime;
    A.bundle([A.osc('square', o.f || 520, t, 0.06, { v: 0.08 })], { ...o, rev: 0.05, bus: A.master });
  },
  card(A, o) {
    const t = A.ctx.currentTime, f = o.f || 440;
    A.bundle([A.osc('triangle', f, t, 0.5, { v: 0.2 }), A.osc('triangle', f * 1.5, t + 0.08, 0.5, { v: 0.15 }), A.osc('triangle', f * 2, t + 0.16, 0.7, { v: 0.12 })], { ...o, rev: 1, bus: A.master });
  },
  growl(A, o) { // голос мутанта
    const t = A.ctx.currentTime, f = rand(70, 130) * (o.pitch || 1);
    const os = A.osc('sawtooth', f, t, 0.7, { f1: f * 0.7, v: 0.4, a: 0.05 });
    const n = A.noise(t, 0.6, { type: 'bandpass', f: 600, q: 2, v: 0.3, a: 0.05 });
    A.bundle([os, n], { ...o, rev: 0.8 });
  },
  bark(A, o) { // собака вдали
    const t = A.ctx.currentTime;
    for (let i = 0; i < (o.n || 2); i++) A.bundle([A.osc('sawtooth', rand(380, 450), t + i * 0.32, 0.12, { f1: 250, v: 0.3 }), A.noise(t + i * 0.32, 0.1, { type: 'bandpass', f: 1200, q: 2, v: 0.3 })], { ...o, rev: 1.2 });
  },
  bird(A, o) {
    const t = A.ctx.currentTime, f = rand(2500, 4200), n = [];
    const k = Math.floor(rand(2, 6));
    for (let i = 0; i < k; i++) n.push(A.osc('sine', f * rand(0.9, 1.15), t + i * rand(0.08, 0.14), 0.07, { f1: f * rand(0.7, 1.3), v: 0.15 }));
    A.bundle(n, { ...o, rev: 0.9 });
  },
  crow(A, o) { const t = A.ctx.currentTime; A.bundle([A.osc('sawtooth', 600, t, 0.3, { f1: 400, v: 0.3 }), A.noise(t, 0.3, { type: 'bandpass', f: 1400, q: 3, v: 0.3 })], { ...o, rev: 1.2 }); },
  gull(A, o) { const t = A.ctx.currentTime; A.bundle([A.osc('triangle', 1500, t, 0.4, { f1: 900, v: 0.25 }), A.osc('triangle', 1700, t + 0.45, 0.3, { f1: 1000, v: 0.2 })], { ...o, rev: 1 }); },
  foghorn(A, o) { const t = A.ctx.currentTime; A.bundle([A.osc('sawtooth', 82, t, 3, { v: 0.3, a: 0.4 }), A.osc('sawtooth', 123, t, 3, { v: 0.2, a: 0.4 })], { ...o, rev: 1.5, vol: (o.vol ?? 1) * 0.5 }); },
  wave(A, o) { const t = A.ctx.currentTime; A.bundle([A.noise(t, 3, { f: 400, f1: 2500, ft: 1.2, v: 0.4, a: 1.0 })], { ...o, rev: 0.3 }); },
  creak(A, o) { const t = A.ctx.currentTime; A.bundle([A.osc('sawtooth', rand(90, 160), t, 0.9, { f1: rand(60, 200), v: 0.15, a: 0.2 })], { ...o, rev: 1.2 }); },
  drip(A, o) { const t = A.ctx.currentTime, f = rand(1200, 2400); A.bundle([A.osc('sine', f, t, 0.08, { f1: f * 2, ft: 0.05, v: 0.3 })], { ...o, rev: 1.8 }); },
  clank(A, o) { SYN.metal(A, { ...o, pitch: 0.5, vol: (o.vol ?? 1) * 0.5 }); },
  train(A, o) { const t = A.ctx.currentTime; A.bundle([A.noise(t, 6, { f: 200, f1: 900, ft: 3, v: 0.5, a: 2.5 }), A.osc('sawtooth', 45, t, 6, { v: 0.15, a: 2.5 })], { ...o, rev: 1.5, vol: (o.vol ?? 1) * 0.7 }); },
  car(A, o) { const t = A.ctx.currentTime; A.bundle([A.noise(t, 3, { f: 300, f1: 1200, ft: 1.5, v: 0.3, a: 1.2 }), A.osc('sawtooth', 70, t, 3, { f1: 110, v: 0.08, a: 1.2 })], { ...o, rev: 0.6 }); },
  thunder(A, o) { const t = A.ctx.currentTime; A.bundle([A.noise(t, 4, { f: 300, f1: 60, ft: 3, v: 0.7, a: 0.05 })], { ...o, rev: 2, vol: (o.vol ?? 1) * 0.7 }); },
  muzak(A, o) { const t = A.ctx.currentTime, fs = [523, 659, 784, 659]; A.bundle(fs.map((f, i) => A.osc('triangle', f * 0.98, t + i * 0.3, 0.5, { v: 0.06 })), { ...o, rev: 2 }); },
  wind(A, o) { const t = A.ctx.currentTime; A.bundle([A.noise(t, 4, { type: 'bandpass', f: 400, f1: 900, ft: 2, q: 3, v: 0.4, a: 1.5 })], { ...o, rev: 0.3 }); },
  crackle(A, o) { const t = A.ctx.currentTime; A.bundle([A.noise(t, 0.02, { type: 'highpass', f: 2000, v: rand(0.2, 0.6) })], { ...o, rev: 0.3 }); },
  hammer(A, o) { const t = A.ctx.currentTime; for (let i = 0; i < 3; i++) A.bundle([A.osc('sine', 900, t + i * 0.45, 0.1, { v: 0.2 }), A.noise(t + i * 0.45, 0.05, { type: 'bandpass', f: 2500, v: 0.3 })], { ...o, rev: 1.5 }); },
  heart(A, o) { const t = A.ctx.currentTime; A.bundle([A.osc('sine', 55, t, 0.15, { f1: 35, v: 0.8 }), A.osc('sine', 50, t + 0.18, 0.15, { f1: 32, v: 0.6 })], { ...o, rev: 0.1, bus: A.master }); },
  guardSlash(A,o) {
    const t=A.ctx.currentTime,k=o.pitch||1;
    A.bundle([
      A.noise(t,.16,{type:'bandpass',f:3300*k,f1:420,q:1.1,v:.65,a:.012}),
      A.osc('triangle',720*k,t,.145,{f1:115*k,v:.23,a:.01}),
      A.osc('sine',167*k,t+.018,.13,{f1:51,v:.44}),
      A.osc('sine',1280*k,t+.046,.28,{f1:960*k,v:.055})
    ],{...o,rev:.48});
  },
  guardDrive(A,o) {
    const t=A.ctx.currentTime,d=o.spin?.64:.47;
    A.bundle([
      A.osc('sawtooth',68,t,d,{f1:o.spin?330:194,v:.085,a:d*.76}),
      A.osc('sine',104,t,d,{f1:480,v:.19,a:d*.82}),
      A.noise(t,d,{type:'bandpass',f:340,f1:2600,q:2,v:.27,a:d*.72})
    ],{...o,rev:.38});
  },
  guardShield(A,o) {
    const t=A.ctx.currentTime;
    A.bundle([1,1.5,2].map((k,i)=>A.osc('sine',(o.off?490:112)*k,t+i*.046,.56,
      {f1:(o.off?84:450)*k,v:.22/k,a:.055})),{...o,rev:.88});
  },
  swoosh(A, o) { const t = A.ctx.currentTime; A.bundle([A.noise(t, 0.25, { type: 'bandpass', f: 700, f1: 2500, q: 2, v: 0.5, a: 0.06 })], { ...o, rev: 0.3 }); },
  step(A, o) { // шаг героини: робошаги fs* как у Канны, питч вверх на 35%; сэмплы ещё не загружены — прежний синтез
    const s = o.surf || 'concrete';
    if (A.buffers.fs1) { A.play(pick(['fs1', 'fs2', 'fs3', 'fs4', 'fs5', 'fs6']), { ...o, rate: STEP_PITCH, lp: STEP_LP[s] }); return; }
    const t = A.ctx.currentTime;
    const P = { grass: [900, 0.12, 'lowpass'], dirt: [700, 0.1, 'lowpass'], wood: [500, 0.08, 'bandpass'], metal: [2500, 0.06, 'bandpass'], tile: [3000, 0.04, 'bandpass'], carpet: [400, 0.06, 'lowpass'], water: [1200, 0.2, 'bandpass'], concrete: [1600, 0.05, 'bandpass'], gravel: [2200, 0.12, 'bandpass'], sand: [1500, 0.14, 'lowpass'] }[s] || [1500, 0.06, 'bandpass'];
    const n = [A.noise(t, P[1], { type: P[2], f: P[0], q: 1, v: 0.35 })];
    if (s === 'wood') n.push(A.osc('triangle', rand(90, 130), t, 0.06, { v: 0.2 }));
    if (s === 'metal') n.push(A.osc('sine', rand(400, 600), t, 0.15, { v: 0.05 }));
    A.bundle(n, { ...o, rev: 0.4 });
  },
};
export const audio = new AudioSys();
