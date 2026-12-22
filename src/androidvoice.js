// Набор, основной тон. Порядок записей совпадает с tools/android_vowels.py.
export const profiles = {
  hero: [3, .97], shoha: [9, 1.01], wick: [1, .97], patch: [5, 1.04],
  doc: [4, .94], jackie: [2, .99], kanna: [2, 1.11], ripple: [6, 1.03],
  cinder: [0, 1.13], echo: [8, 1.03]
};
export const voiceFile = 'android_vowels.wav';
const last = new Map();
const vowels = { а:0, я:0, a:0, е:1, э:1, e:1, о:2, ё:2, у:2, ю:2, o:2, u:2, и:3, ы:3, i:3 };
const mouths = ['A','EI','O','EI'];

// at хранит время в тактах печати. Паузы удлиняют ту же шкалу для текста и звука.
export function voiceLine(id, text, pitch, ms = 28, timeline = null) {
  const broadcast = { metroPA: [7, .848], drema: [2, .88], hostile: [3, .72] };
  if (!Object.hasOwn(profiles, id) && !Object.hasOwn(broadcast, id)) return null;
  const [bank, tone] = profiles[id] || broadcast[id];
  const base = tone * (id === 'kanna' || broadcast[id] ? 1 : 1.045) * Math.pow((+pitch || 1.2) / 1.2, .26);
  // Диктор произносит короткий фрагмент, полный текст остаётся в субтитрах.
  if (id === 'metroPA') {
    const station = text.match(/«([^»]+)»/)?.[1];
    if (station) text = 'Станция ' + station;
  }
  const cues = [];
  let tick = 0, earliest = 1, pause = 0;
  for (let i=0; i<text.length; i++) {
    const ch = text[i].toLowerCase();
    const gap = /[.!?…]/.test(ch) ? 250 : /[,;:]/.test(ch) ? 125 : 0;
    tick++;
    if (gap) {
      pause = Math.max(pause, gap);
      const prev = cues.at(-1);
      if (prev && !prev.end) {
        prev.rate *= ch === '?' ? 1.105 : ch === '!' ? 1.05 : .95;
        prev.end = true;
      }
    } else if (pause && /[а-яёa-z0-9]/.test(ch)) {
      tick += Math.round(pause/ms);
      pause = 0;
    }
    const v = vowels[ch];
    if (v !== undefined) {
      tick = Math.max(tick, earliest);
      const pair = bank*8 + v*2;
      const slot = last.has(pair) ? 1-last.get(pair) : Math.floor(Math.random()*2);
      last.set(pair, slot);
      const lilt = id === 'kanna' ? 1 + .048*Math.sin(cues.length*1.35) : 1;
      const variation = id === 'metroPA' ? .008 : .027;
      const rate = base * lilt * (1 + (Math.random()*2-1)*variation) * (ch === 'у' || ch === 'ю' ? .92 : 1);
      cues.push({ mouth: mouths[v], at: tick, offset: (pair+slot)*.25,
        duration: .249, rate, jit: 0, rev: id === 'kanna' ? .26 : .38, vol: .215 });
      earliest = tick + Math.ceil((id === 'metroPA' ? 116 : id === 'kanna' ? 96 : 78)/ms);
    }
    if (timeline) timeline.push(tick);
  }
  if (id === 'metroPA' && cues.length > 3) {
    const count = Math.min(5, Math.max(3, Math.ceil(cues.length / 2)));
    return Array.from({ length: count }, (_, i) => {
      const cue = cues[Math.round(i * (cues.length - 1) / (count - 1))];
      return { ...cue, at: 1 + Math.round((i * 176 + (i >= 2 ? 80 : 0)) / ms),
        rate: cue.rate * (i === count - 1 ? .91 : 1) };
    });
  }
  return cues;
}
