// Клуб INSOMNIA (точка высадки в Городе): картинки экранов, плитка танцпола, светящиеся детали моделей набора, светомузыка.
// Модели — assets/club.glb (tools/build_club.py), авторы и лицензии — docs/club_insomnia.md.
// В моделях материалы glow_* светятся сами (MeshBasicMaterial того же цвета, ламп не тратят),
// screen_* — экраны, их картинка рисуется здесь на холсте (низкое разрешение, как у PS1).
// Светомузыка (автор 2026-12-07: «В + лёгкий А», затем «слишком медленная… диско-шар пускай тоже»): анализатор на выходе
// music.js ловит удары; на удар танцпол делает шаг узора, подсветка, экраны и блики шара вспыхивают. Шаг не чаще раза
// в 0,34 с — не больше 3 вспышек в секунду (порог светочувствительной эпилепсии). Шар крутится, блики бегут по залу,
// лампы сцены и шара плавно меняют цвет (только цвет). LED-стена крутит сцены. Режим без мерцания (W.noFlash):
// ни вспышек, ни шагов — цвета плавно переходят не чаще раза в секунду, всё движется медленнее.
import * as THREE from 'three';
import { mat } from './ps1.js';
import { registerTex } from './textures.js';
import { JP_FONT } from './jp.js';
import { W } from './state.js';
import { music } from './music.js';

// холсты экранов и танцпола; st — состояние светомузыки (для проверки: st.steps — время шагов)
export const CLUB = { canvases: {}, floors: [], glows: [], screens: [], st: null };
const STEP_MIN = 0.34;   // самый короткий промежуток между вспышками, с (меньше 3 в секунду)

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function texOf(c) {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function reg(key, c) { const t = texOf(c); registerTex(key, t); CLUB.canvases[key] = { c, g: c.getContext('2d'), t }; return t; }
// маленький детерминированный генератор (картинки одинаковые от запуска к запуску)
function rnd(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const hash = (a, b, c, d) => { let h = (a * 374761393 + b * 668265263 + c * 2147483647 + d * 1274126177) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// сетка светодиодов поверх картинки: каждый второй ряд и столбец темнее (готовый слой, чтобы не рисовать каждый кадр)
function ledGrid(g, w, h, k = 0.35) { g.fillStyle = `rgba(0,0,0,${k})`; for (let x = 1; x < w; x += 2) g.fillRect(x, 0, 1, h); for (let y = 1; y < h; y += 2) g.fillRect(0, y, w, 1); }
const masks = {};
function gridMask(w, h, k) { const key = `${w}x${h}:${k}`; if (!masks[key]) { const [c, g] = canvas(w, h); ledGrid(g, w, h, k); masks[key] = c; } return masks[key]; }

// ---------------------------------------------------------------- LED-стена: сцены по кругу (t — время, nf — без мерцания)
const LED = [128, 72];
const TICKER = 'インソムニア ・ 不眠 ・ 眠らない夜 ・ ';
let ledSky = null, tickW = 0;
// закат: прорези солнца сползают, сетка горизонта бежит на зрителя (на удар меняет цвет), блик по надписи, бегущая строка
function sceneSynth(g, t, nf, k) {
  const [Wd, H] = LED;
  if (!ledSky) {
    const [c, s] = canvas(Wd, H), gr = s.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#0a0216'); gr.addColorStop(0.55, '#3a0848'); gr.addColorStop(0.62, '#ff3aa8'); gr.addColorStop(0.66, '#12041e'); gr.addColorStop(1, '#05020a');
    s.fillStyle = gr; s.fillRect(0, 0, Wd, H); ledSky = c;
  }
  g.drawImage(ledSky, 0, 0);
  g.fillStyle = '#ffb040'; g.beginPath(); g.arc(Wd / 2, 44, 17, Math.PI, 0); g.fill();
  g.fillStyle = '#3a0848'; const so = (t * (nf ? 2 : 8)) % 4;
  for (let i = 0; i < 5; i++) { const y = 28 + i * 4 + so; if (y > 27 && y < 44) g.fillRect(Wd / 2 - 18, Math.floor(y), 36, 1 + Math.floor((y - 27) / 6)); }
  g.strokeStyle = !nf && k % 2 ? '#ff5ad0' : '#3af0ff'; g.lineWidth = 1;
  const ph = (t * (nf ? 0.6 : 2.2)) % 1;
  const hl = (y) => { g.beginPath(); g.moveTo(0, Math.floor(y) + 0.5); g.lineTo(Wd, Math.floor(y) + 0.5); g.stroke(); };
  hl(46); for (let i = 0; i < 7; i++) { const u = i + ph, y = 46 + u * u * 0.6 + u * 2; if (y < H) hl(y); }
  for (let i = -8; i <= 8; i++) { g.beginPath(); g.moveTo(Wd / 2 + i * 4, 46); g.lineTo(Wd / 2 + i * 22, H); g.stroke(); }
  logo(g, t, nf, 22);
  g.textAlign = 'left'; g.font = `bold 8px ${JP_FONT}`; g.fillStyle = '#3af0ff';
  if (!tickW) tickW = Math.max(40, g.measureText(TICKER).width);
  for (let x = -((t * (nf ? 12 : 30)) % tickW); x < Wd; x += tickW) g.fillText(TICKER, Math.floor(x), 31);
}
// надпись клуба с тенью; блик пробегает раз в 2,5 с (без мерцания нет)
function logo(g, t, nf, y, size = 19) {
  const Wd = LED[0];
  g.textAlign = 'center'; g.font = `bold ${size}px "Arial Black", Arial, sans-serif`;
  g.fillStyle = '#12041e'; g.fillText('INSOMNIA', Wd / 2 + 1, y + 1); g.fillStyle = '#ff5ad0'; g.fillText('INSOMNIA', Wd / 2, y);
  if (!nf) { const x = ((t % 2.5) / 0.9) * (Wd + 40) - 20; if (x < Wd + 20) { g.save(); g.beginPath(); g.rect(x - 5, 0, 10, LED[1]); g.clip(); g.fillStyle = '#ffd6f2'; g.fillText('INSOMNIA', Wd / 2, y); g.restore(); } }
}
// дождь катаканы: столбцы знаков падают, голова светлая, хвост гаснет; в центре надпись
const RAIN = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン眠不夢夜';
function sceneRain(g, t, nf) {
  const [Wd, H] = LED;
  g.fillStyle = '#04020a'; g.fillRect(0, 0, Wd, H);
  g.font = `bold 8px ${JP_FONT}`; g.textAlign = 'left';
  for (let c = 0; c < 16; c++) {
    const sp = (nf ? 9 : 26) + hash(c, 1, 2, 3) * (nf ? 8 : 30), head = ((t * sp + hash(c, 4, 5, 6) * 120) % (H + 60)) - 8;
    for (let n = 0; n < 7; n++) {
      const y = Math.floor(head - n * 8); if (y < -2 || y > H + 8) continue;
      const ch = RAIN[Math.floor(hash(c, Math.floor(y / 8), Math.floor(t * (nf ? 2 : 7)), 9) * RAIN.length)];
      g.fillStyle = n === 0 ? '#e8ffff' : c % 3 ? `rgba(58,240,255,${0.9 - n * 0.12})` : `rgba(255,90,208,${0.9 - n * 0.12})`;
      g.fillText(ch, c * 8, y);
    }
  }
  g.fillStyle = 'rgba(4,2,10,.75)'; g.fillRect(14, 24, Wd - 28, 22);
  // надпись с «глитчем»: полосы сдвигаются на 2 px несколько раз в секунду
  logo(g, t, nf, 42);
  if (!nf) for (let i = 0; i < 2; i++) { const y = 26 + Math.floor(hash(i, Math.floor(t * 5), 1, 2) * 16), dx = Math.floor(hash(i, Math.floor(t * 5), 3, 4) * 5) - 2; g.drawImage(g.canvas, 14, y, Wd - 28, 2, 14 + dx, y, Wd - 28, 2); }
}
// спектр трека: 32 полосы с отражением, сверху надпись
const SPEC = new Float32Array(32), PEAK = new Float32Array(32);
function sceneSpectrum(g, t, nf) {
  const [Wd, H] = LED, base = 58;
  const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#0c0420'); gr.addColorStop(1, '#020108'); g.fillStyle = gr; g.fillRect(0, 0, Wd, H);
  for (let i = 0; i < 32; i++) {
    const h = Math.max(1, Math.round(Math.min(1, SPEC[i]) * 40)), x = i * 4;
    for (let y = 0; y < h; y++) { const f = y / 40; g.fillStyle = f > 0.75 ? '#ff3aa8' : f > 0.45 ? '#b04aff' : '#3af0ff'; g.fillRect(x, base - 1 - y, 3, 1); }
    g.fillStyle = 'rgba(58,240,255,.25)'; g.fillRect(x, base + 1, 3, Math.min(12, Math.round(h * 0.3)));
    g.fillStyle = '#ffffff'; g.fillRect(x, base - 2 - Math.round(PEAK[i] * 40), 3, 1);
  }
  logo(g, t, nf, 14, 13);
}
// тоннель: рамки летят на зрителя (каждую точку рамка пересекает меньше 3 раз в секунду), в центре «眠らない»
function sceneTunnel(g, t, nf) {
  const [Wd, H] = LED, N = 6, sp = nf ? 0.15 : 0.45;
  g.fillStyle = '#06020c'; g.fillRect(0, 0, Wd, H);
  const cols = ['#ff3aa8', '#8a4aff', '#3af0ff'];
  for (let i = 0; i < N; i++) {
    const u = (t * sp + i / N) % 1, s = u * u * 1.3, w = Wd * s, h = H * s, n = Math.floor(t * sp + i / N) * N + i;
    g.strokeStyle = cols[((n % 3) + 3) % 3]; g.lineWidth = 1 + Math.floor(u * 2.5);
    g.strokeRect(Math.floor(Wd / 2 - w / 2) + 0.5, Math.floor(H / 2 - h / 2) + 0.5, Math.floor(w), Math.floor(h));
  }
  g.textAlign = 'center'; g.font = `bold 16px ${JP_FONT}`; g.fillStyle = '#05020a'; g.fillText('眠らない', Wd / 2 + 1, H / 2 + 7); g.fillStyle = '#ffd6f2'; g.fillText('眠らない', Wd / 2, H / 2 + 6);
}
// крупные «不眠» с цветным сдвигом и катящейся полосой развёртки
function sceneKanji(g, t, nf) {
  const [Wd, H] = LED, d = Math.round(Math.sin(t * (nf ? 1 : 4)) * 2);
  g.fillStyle = '#08020e'; g.fillRect(0, 0, Wd, H);
  g.textAlign = 'center'; g.font = `bold 40px ${JP_FONT}`;
  g.fillStyle = '#3af0ff'; g.fillText('不眠', Wd / 2 - d, 48); g.fillStyle = '#ff3aa8'; g.fillText('不眠', Wd / 2 + d, 48); g.fillStyle = '#ffe6f6'; g.fillText('不眠', Wd / 2, 48);
  const y = Math.floor((t * (nf ? 10 : 40)) % (H + 10)) - 5; g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, y, Wd, 4);
  g.font = 'bold 8px Arial, sans-serif'; g.fillStyle = '#ff5ad0'; g.fillText('INSOMNIA · 24H · NO SLEEP', Wd / 2, 66);
}
// The source sheets stay in CPU memory. Only the existing small LED and TV
// canvases are uploaded to WebGL. Don't preload these in the depot or editor.
const sheets=new Map();
// Three passes per original four-second loop. Scene changes still follow the beat.
const VJ_FPS=12*3;
const vjFrame=t=>Math.floor(t*VJ_FPS);
function vj(name){
  const scene=(g,t,nf,k)=>{
    const image=sheets.get(name);
    if(!image?.naturalWidth){sceneRain(g,t,nf,k);return;}
    // A still with a long dissolve keeps baked tracking errors out of noFlash.
    const frame=nf?9:vjFrame(t)%48;
    g.drawImage(image,(frame%8)*128,(frame>>3)*72,128,72,0,0,128,72);
  };
  scene.sheet=name;
  return scene;
}
const SCENES=[vj('skull'),sceneRain,vj('acid'),sceneSpectrum,vj('iris'),sceneTunnel,
  vj('chrome'),sceneKanji,vj('moth'),sceneSynth,vj('gates')];
// Primary and counter-light for each LED cue, in playlist order.
const cues = [
  [0x953aff,0x24eeff], [0x16e9d1,0xff288f], [0xbaff08,0xff3896],
  [0x20ecff,0xa747ff], [0xff2978,0x475aff], [0x663cff,0x18ffdc],
  [0x3455ff,0xb96aff], [0xff309e,0x34edff], [0xff951e,0xff218c],
  [0xf51eab,0x713bff], [0xff194d,0x8041ff]
].map(pair=>pair.map(hex=>new THREE.Color(hex)));
const keyLight=new THREE.Color(), rimLight=new THREE.Color();
function cueLights(nf) {
  const next=cues[ST.scene], prev=cues[ST.prevScene] || next;
  const f=THREE.MathUtils.smoothstep(ST.t-ST.sceneT,0,nf?2:0.55);
  keyLight.copy(prev[0]).lerp(next[0],f);
  rimLight.copy(prev[1]).lerp(next[1],f);
}
function prepareVJ(index,prev){
  const keep=new Set();
  for(const i of [index,prev,(index+1)%SCENES.length]){
    const name=SCENES[i]?.sheet;
    if(!name)continue;
    keep.add(name);
    if(sheets.has(name))continue;
    const image=new Image();
    image.decoding='async';
    image.src=new URL('../assets/vj/'+name+'.webp',import.meta.url).href;
    sheets.set(name,image);
    image.decode().catch(()=>{}); // The rain scene also covers a missing sheet.
  }
  for(const name of sheets.keys())if(!keep.has(name))sheets.delete(name);
}
let ledOff=null;
function drawLed(g,t,nf,s=0,prev=-1,f=1,k=0){
  SCENES[s](g,t,nf,k);
  if(prev>=0&&f<1){
    ledOff ||= canvas(...LED);
    const [c,o]=ledOff;
    SCENES[prev](o,t,nf,k);
    if(nf){
      g.globalAlpha=1-f;g.drawImage(c,0,0);g.globalAlpha=1;
    }else{
      // A torn, two-colour scan front wipes the last image away on a downbeat.
      for(let y=0;y<72;y+=3){
        const x=Math.floor(THREE.MathUtils.clamp(162*f-17+28*hash(y,s,0,9),0,128));
        if(x<128)g.drawImage(c,x,y,128-x,3,x,y,128-x,3);
        if(x>0&&x<128){
          g.fillStyle=y%2?'#e7ff28':'#f523b9';
          g.fillRect(x-1,y,2+(y%5),3);
        }
      }
    }
  }
  g.drawImage(gridMask(LED[0],LED[1],.3),0,0);
}
// боковые панели: иероглифы «не спать» столбиком и эквалайзер
const SIDE = [40, 72];
function drawLedSide(g, t, nf, eq, k = 0) {
  const [Wd, H] = SIDE;
  g.fillStyle = '#06020c'; g.fillRect(0, 0, Wd, H);
  g.textAlign = 'center'; g.font = `bold 15px ${JP_FONT}`;
  ['眠', 'ら', 'な', 'い'].forEach((ch, i) => { g.fillStyle = (i + (nf ? 0 : k)) % 2 ? '#3af0ff' : '#ff3aa8'; g.fillText(ch, Wd / 2, 15 + i * 13); });
  for (let i = 0; i < 9; i++) {
    const h = 1 + Math.round(Math.min(1, eq[i]) * 13);
    for (let j = 0; j < h; j++) { g.fillStyle = j > 11 ? '#ff3a5a' : j > 7 ? '#ffd23a' : '#3aff9a'; g.fillRect(2 + i * 4, H - 2 - j, 3, 1); }
  }
  g.drawImage(gridMask(Wd, H, 0.3), 0, 0);
}
// экраны на стенах: широко открытый глаз. Зрачок рывками смотрит по сторонам, на удар раз в 4 с моргает (без мерцания нет)
const TV = [64, 36];
const eyePath = (g) => { g.beginPath(); g.moveTo(10, 16); g.quadraticCurveTo(32, -2, 54, 16); g.quadraticCurveTo(32, 34, 10, 16); g.closePath(); };
function drawTv(g, t, nf, blinkAt = -9) {
  const [Wd, H] = TV;
  g.fillStyle = '#05060c'; g.fillRect(0, 0, Wd, H);
  g.save(); eyePath(g); g.clip();
  g.fillStyle = '#d8d0e0'; g.fillRect(8, 0, 48, 34);
  g.strokeStyle = '#c83a5a'; g.lineWidth = 1; for (const [x0, y0, x1, y1] of [[13, 15, 20, 13], [14, 18, 21, 19], [51, 15, 44, 12], [50, 18, 43, 20]]) { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
  // взгляд: новая точка каждые 0,6 с, переход за 0,1 с (без мерцания — плавно бродит)
  let ex, ey;
  if (nf) { ex = 32 + Math.sin(t * 0.7) * 6; ey = 16 + Math.sin(t * 1.1) * 1.5; }
  else { const n = Math.floor(t / 0.6), f = Math.min(1, (t / 0.6 - n) / 0.17), a = [hash(n, 1, 0, 0), hash(n, 2, 0, 0)], b = [hash(n - 1, 1, 0, 0), hash(n - 1, 2, 0, 0)]; ex = 32 + ((b[0] + (a[0] - b[0]) * f) - 0.5) * 16; ey = 16 + ((b[1] + (a[1] - b[1]) * f) - 0.5) * 4; }
  g.fillStyle = '#3af0ff'; g.beginPath(); g.arc(ex, ey, 8, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#05060c'; g.beginPath(); g.arc(ex, ey, 3.5, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffffff'; g.fillRect(Math.round(ex) + 2, Math.round(ey) - 4, 2, 2);
  if (!nf) { const p = t - blinkAt, lid = p >= 0 && p < 0.3 ? (p < 0.15 ? p / 0.15 : (0.3 - p) / 0.15) : 0; if (lid > 0) { g.fillStyle = '#2a1830'; g.fillRect(8, 0, 48, Math.round(17 * lid)); g.fillRect(8, 34 - Math.round(17 * lid), 48, 17); } }
  g.restore();
  g.fillStyle = '#ff5ad0'; g.font = `bold 7px ${JP_FONT}`; g.textAlign = 'center'; g.fillText('眠らない夜', 32, 33);
  g.fillStyle = 'rgba(0,0,0,.35)'; for (let y = 0; y < H; y += 2) g.fillRect(0, y, Wd, 1);
}
// кинескопы: настроечные полосы сверху, снег снизу (снег живой; без мерцания стоит)
const CRT = [32, 24];
function drawCrt(g, t, nf, r = Math.random) {
  const [Wd, H] = CRT;
  const bars = ['#c8c8c8', '#c8c83a', '#3ac8c8', '#3ac83a', '#c83ac8', '#c83a3a', '#3a3ac8'];
  bars.forEach((b, i) => { g.fillStyle = b; g.fillRect(Math.floor(i * Wd / 7), 0, Math.ceil(Wd / 7), 15); });
  for (let y = 15; y < H; y++) for (let x = 0; x < Wd; x++) { const v = Math.floor(r() * 200) + 30; g.fillStyle = `rgb(${v},${v},${v + 15})`; g.fillRect(x, y, 1, 1); }
  g.fillStyle = 'rgba(0,0,0,.3)'; for (let y = 0; y < H; y += 2) g.fillRect(0, y, Wd, 1);
}
const SCREENS = { screen_led: ['club_led', LED], screen_ledside: ['club_ledside', SIDE], screen_tv: ['club_tv', TV], screen_crt: ['club_crt', CRT] };
let ready = false;
// экраны стоят на моделях из glTF: у их UV начало сверху, холст не переворачиваем (flipY = false)
function initScreens() {
  if (ready) return; ready = true;
  const eq0 = [0.2, 0.55, 0.8, 0.6, 0.45, 0.7, 0.35, 0.5, 0.25];
  const first = { club_led: (g) => drawLed(g, 0, false), club_ledside: (g) => drawLedSide(g, 0, false, eq0), club_tv: (g) => drawTv(g, 0, false), club_crt: (g) => drawCrt(g, 0, false, rnd(31)) };
  for (const [key, [w, h]] of Object.values(SCREENS)) { const [c, g] = canvas(w, h); first[key](g); reg(key, c).flipY = false; }
  reg('club_rubber', drawRubber());
}

// резиновое покрытие мошпита: тёмное, в пятнах и затёртое
function drawRubber() {
  const S = 64, [c, g] = canvas(S, S), r = rnd(91);
  g.fillStyle = '#1a1a1c'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 700; i++) { const v = 18 + Math.floor(r() * 26); g.fillStyle = `rgb(${v},${v},${v + 2})`; g.fillRect(Math.floor(r() * S), Math.floor(r() * S), 1, 1); }
  for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(70,70,74,${0.15 + r() * 0.2})`; g.fillRect(Math.floor(r() * S), Math.floor(r() * S), 2 + Math.floor(r() * 9), 1); }
  return c;
}

// ---------------------------------------------------------------- танцпол: плитки 0,5 м со швами, горящие — своим цветом
const DANCE_COLS = ['#ff3aa8', '#3af0ff', '#8a4aff', '#ffb03a', '#3a6aff', '#ff3a5a'];
const DANCE_RGB = DANCE_COLS.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
const DARK = '#16121c', P = 8;
// узоры шага k: номер цвета или -1 (плитка не горит). Узор меняется каждые 8 шагов
const PATS = [
  (i, j, k, F) => { const d = Math.floor(Math.hypot(i - (F.nx - 1) / 2, j - (F.nz - 1) / 2)); return ((d - k) % 4 + 4) % 4 < 2 ? ((d >> 1) + F.seed) % 6 : -1; },   // волна от центра
  (i, j, k) => ((i + j + k) % 2 ? -1 : (k >> 1) % 6),                                                                                       // шахматка
  (i, j, k, F) => { const u = i + j - k + 600; return u % 6 < 2 ? (Math.floor(u / 6) + F.seed) % 6 : -1; },                              // диагонали
  (i, j, k, F) => (hash(i, j, k, F.seed) < 0.55 ? Math.floor(hash(j, i, k + 7, F.seed) * 6) : -1),                                         // россыпь
  (i, j, k) => ((((i - k) % 5) + 5) % 5 === 0 ? 1 : (((j - k) % 5) + 5) % 5 === 0 ? 0 : -1),                                              // бегущая сетка
  (i, j, k, F) => { const a = Math.atan2(j - (F.nz - 1) / 2, i - (F.nx - 1) / 2), s = Math.floor((a / Math.PI + 1) * 4 + k) % 8; return s % 2 ? -1 : (s >> 1) % 6; },   // вертушка
];
function tile(g, i, j, col, lit) {
  g.fillStyle = lit ? col : DARK; g.fillRect(i * P + 1, j * P + 1, P - 2, P - 2);
  if (lit) { g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(i * P + 3, j * P + 3, P - 6, P - 6); }
}
// шаг k узора (обычный режим)
function drawFloor(F, k) {
  // Plane UVs run from the stage into the room. Editor floors use world X/Z.
  const cols=F.cols ||= Array(6);
  for(let n=0;n<6;n++) cols[n]=_c1.copy(keyLight).lerp(rimLight,n/5).multiplyScalar(.46).getStyle();
  const crest=keyLight.getStyle(), tail=rimLight.getStyle();
  const span=F.across?F.nx:F.nz;
  const g = F.g, pat = PATS[Math.floor(k / 8) % PATS.length];
  g.fillStyle = '#050407'; g.fillRect(0, 0, F.nx * P, F.nz * P);
  for (let i = 0; i < F.nx; i++) for (let j = 0; j < F.nz; j++) { 
    const row=F.across?i:j, side=F.across?j:i;
    const d=(F.reverse?span-1-row:row)+Math.abs(side-(F.across?F.nz:F.nx)*.5)*.24;
    let lag=Infinity;
    for(const start of ST.waves){
      const offset=(ST.t-start)*(span+6)/.94-d;
      if(offset>=0) lag=Math.min(lag,offset);
    }
    const c=pat(i,j,k,F);
    if(lag<4){
      g.globalAlpha=lag<1.6?1:.8-(lag-1.6)*.23;
      tile(g,i,j,lag<1.6?crest:tail,true);
      g.globalAlpha=1;
    } else tile(g,i,j,cols[c],c>=0);
   }
  F.t.needsUpdate = true;
}
// режим без мерцания: горящие плитки те же (исходная россыпь), цвет плавно переходит к соседнему в палитре (f 0..1)
function drawFloorSoft(F, r0, f) {
  const g = F.g; g.fillStyle = '#050407'; g.fillRect(0, 0, F.nx * P, F.nz * P);
  for (let i = 0; i < F.nx; i++) for (let j = 0; j < F.nz; j++) {
    const c = F.base[i * F.nz + j]; if (c < 0) { tile(g, i, j, DARK, false); continue; }
    const a = DANCE_RGB[(c + r0) % 6], b = DANCE_RGB[(c + r0 + 1) % 6];
    tile(g, i, j, `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)},${Math.round(a[1] + (b[1] - a[1]) * f)},${Math.round(a[2] + (b[2] - a[2]) * f)})`, true);
  }
  F.t.needsUpdate = true;
}
export function danceTex(nx, nz, seed = 1) {
  initScreens();
  const key = `club_dance_${nx}x${nz}_${seed}`;
  if (CLUB.canvases[key]) return key;
  const [c] = canvas(nx * P, nz * P), r = rnd(seed * 977 + 13);
  const base = []; for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const lit = r() < 0.62, col = Math.floor(r() * DANCE_COLS.length); base.push(lit ? col : -1); }
  const t = reg(key, c), F = { key, nx, nz, seed, base, c, g: c.getContext('2d'), t };
  drawFloorSoft(F, 0, 0);
  CLUB.floors.push(F);
  return key;
}

// плитки из редактора (club_dancefloor, 2×2 м): у каждой свой холст 4×4, и узор повторялся кусками. При входе в комнату
// соседние плитки (стык ребром или углом, одна высота) сливаются в один танцпол: общий холст на всю площадь, каждой плитке
// своя часть UV — волна, вертушка и диагонали идут по всему полу сразу. Возвращает габариты танцполов (для ламп)
const _v = new THREE.Vector3();
function unifyTiles(R) {
  const floorTex = new Set(CLUB.floors.map((F) => F.t)), tiles = [];
  for (const p of R.props || []) {
    if (!p || p.id !== 'club_dancefloor' || !p.obj) continue;
    const ms = []; p.obj.updateMatrixWorld(true);
    p.obj.traverse((o) => { if (o.isMesh && o.material && floorTex.has(o.material.map)) ms.push(o); });
    if (ms.length) tiles.push({ p, ms });
  }
  const par = tiles.map((_, i) => i), root = (i) => (par[i] === i ? i : (par[i] = root(par[i])));
  for (let a = 0; a < tiles.length; a++) for (let b = a + 1; b < tiles.length; b++) {
    const A = tiles[a].p, Bp = tiles[b].p;
    if (Math.abs(A.x - Bp.x) <= 2.05 && Math.abs(A.z - Bp.z) <= 2.05 && Math.abs((A.y || 0) - (Bp.y || 0)) < 0.1) par[root(a)] = root(b);
  }
  const groups = new Map(); tiles.forEach((t, i) => { const r = root(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(t); });
  const rects = []; let n = 0;
  for (const g of groups.values()) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const t of g) for (const m of t.ms) { const pa = m.geometry.attributes.position; for (let i = 0; i < pa.count; i++) { _v.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld); x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); z0 = Math.min(z0, _v.z); z1 = Math.max(z1, _v.z); } }
    rects.push([x0, z0, x1, z1]);
    if (g.length < 2) continue;
    const nx = Math.min(96, Math.max(1, Math.round((x1 - x0) / 0.5))), nz = Math.min(96, Math.max(1, Math.round((z1 - z0) / 0.5)));
    const key = danceTex(nx, nz, ((R.cell && R.cell.seed) >>> 0) % 7 + 1 + n++), m = mat(key, 0xffffff, { basic: true, ground: true });
    const floor=CLUB.floors.find(f=>f.key===key);
    const stage=R.props.find(p=>p?.id==='club_stage');
    const dx=(stage?.x??0)-(x0+x1)/2, dz=(stage?.z??0)-(z0+z1)/2;
    floor.across=!!stage && Math.abs(dx)>Math.abs(dz);
    floor.reverse=!!stage && (floor.across?dx:dz)>0;
    for (const t of g) for (const ms of t.ms) {
      const geo = ms.geometry.clone(), pa = geo.attributes.position, uv = new Float32Array(pa.count * 2);
      // холст перевёрнут (flipY): верхняя строка — меньший z
      for (let i = 0; i < pa.count; i++) { _v.fromBufferAttribute(pa, i).applyMatrix4(ms.matrixWorld); uv[i * 2] = (_v.x - x0) / (x1 - x0); uv[i * 2 + 1] = 1 - (_v.z - z0) / (z1 - z0); }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); ms.geometry = geo; ms.material = m;
    }
  }
  return rects;
}
// танцполы этой комнаты: перерисовываются только они
function roomFloors(R) {
  const byTex = new Map(CLUB.floors.map((F) => [F.t, F])), out = new Set();
  if (R.group) R.group.traverse((o) => { if (o.isMesh && o.material && byTex.has(o.material.map)) out.add(byTex.get(o.material.map)); });
  return out.size ? [...out] : CLUB.floors;
}

// ---------------------------------------------------------------- материалы моделей набора
// glow_* и экраны — свои материалы клуба (опция club: в кэше ps1.js отдельно от неона других комнат): их яркость пульсирует
const glowCache = new Map();
export function clubMats(root) {
  initScreens();
  const swap = (m) => {
    const n = (m && m.name) || '';
    if (n.startsWith('screen_')) {
      const s = SCREENS[n.split('.')[0]], sm = mat(s ? s[0] : 'club_crt', 0xffffff, { basic: true, club: 1 });
      if (!CLUB.screens.includes(sm)) CLUB.screens.push(sm);
      return sm;
    }
    if (n.startsWith('glow_')) {
      const hex = m.color ? m.color.getHex() : 0xffffff;
      if (!glowCache.has(hex)) { const gm = mat(null, hex, { basic: true, club: 1 }); glowCache.set(hex, gm); CLUB.glows.push({ m: gm, base: gm.color.clone() }); }
      return glowCache.get(hex);
    }
    return m;
  };
  root.traverse((o) => { if (!o.isMesh) return; o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material); });
}
// текстура резинового пола и экранов — для планировки (до загрузки моделей ключи могут понадобиться)
export function clubTex() { initScreens(); }

// ---------------------------------------------------------------- светомузыка
const ST = CLUB.st = {
  waves: [], lastBass:-9, bassAvg:0, floorFrame:-1, t: 0, acc: 0, crtAcc: 0, k: 0, lastStep: -9, quietT: 9, fa: 0, prev: [0, 0, 0], eq: new Float32Array(9), eqT: new Float32Array(9),
  room: null, on: false, floors: [], nf: null, soft0: -9, rot: 0, steps: [], dirty: true, pulse: 0, scene: 0, prevScene: -1, sceneT: 0, blinkT: -9, disco: null,
};
let an = null, fd = null;
// анализатор на выходе музыки до общей громкости (ползунок «Музыка» на него не влияет); подключается один раз
function analyser() {
  if (an !== null) return an || null;
  if (!music.ready || !music.fOut) return null;
  try { an = music.audio.ctx.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0; music.fOut.connect(an); fd = new Uint8Array(an.frequencyBinCount); } catch (e) { an = false; }
  return an || null;
}
// шаг: узор танцпола, вспышка подсветки, экранов и бликов. Смена сцены LED-стены и моргание глаза — на том же шаге,
// чтобы вспышек не становилось больше
function step() {
  if(ST.quietT>1 && ST.t-ST.lastBass>=STEP_MIN){ ST.waves.push(ST.t); ST.lastBass=ST.t; }
  ST.k++; ST.lastStep = ST.t; ST.dirty = true; ST.pulse = 1;
  if (ST.t - ST.sceneT >= 8) { ST.prevScene = ST.scene; ST.scene = (ST.scene + 1) % SCENES.length; ST.sceneT = ST.t; prepareVJ(ST.scene,ST.prevScene); }
  if (ST.t - ST.blinkT >= 4) ST.blinkT = ST.t;
  ST.steps.push(ST.t); if (ST.steps.length > 96) ST.steps.shift();
}
// удар — резкий прирост спектра (бас, середина, верх) против его среднего за полсекунды
function listen(dt, nf) {
  const A = analyser(); let tot = 0, flux = 0;
  if (A) {
    A.getByteFrequencyData(fd);
    const hz = A.context.sampleRate / A.fftSize;
    const band = (f0, f1) => { let s = 0, n = 0; for (let i = Math.max(1, Math.floor(f0 / hz)); i <= Math.ceil(f1 / hz) && i < fd.length; i++) { s += fd[i]; n++; } return n ? s / n / 255 : 0; };
    const b = [band(45, 140), band(140, 400), band(2000, 8000)];
    const rise=Math.max(0,b[0]-ST.prev[0]);
    ST.bassAvg+=(rise-ST.bassAvg)*Math.min(1,dt/.65);
    if(!nf && b[0]>.32 && rise>Math.max(.035,ST.bassAvg*1.65) && ST.t-ST.lastBass>=STEP_MIN){
      ST.lastBass=ST.t;
      ST.waves.push(ST.t);
    }
    flux = Math.max(0, b[0] - ST.prev[0]) + 0.5 * Math.max(0, b[1] - ST.prev[1]) + 0.5 * Math.max(0, b[2] - ST.prev[2]); ST.prev = b;
    for (let i = 0; i < 9; i++) { const v = band(50 * Math.pow(200, i / 9), 50 * Math.pow(200, (i + 1) / 9)); ST.eqT[i] = v; tot += v; }
    for (let i = 0; i < 32; i++) {
      const v = Math.max(0, (band(40 * Math.pow(300, i / 32), 40 * Math.pow(300, (i + 1) / 32)) - 0.2) / 0.65);
      SPEC[i] += (v - SPEC[i]) * Math.min(1, dt * (v > SPEC[i] ? (nf ? 4 : 30) : (nf ? 2 : 8)));
      PEAK[i] = Math.max(SPEC[i], PEAK[i] - dt * (nf ? 0.3 : 0.6));
    }
  }
  const live = tot > 0.4;
  ST.quietT = live ? 0 : ST.quietT + dt;
  // эквалайзер боковых панелей: подъём быстрый, спад быстрый; без мерцания плавно. Тишина — полосы качаются сами
  for (let i = 0; i < 9; i++) {
    const tgt = ST.quietT > 1 ? 0.3 + 0.25 * Math.sin(ST.t * (2.5 + i * 0.9) + i) : Math.max(0, (ST.eqT[i] - 0.25) / 0.6);
    const kk = tgt > ST.eq[i] ? (nf ? 3 : 30) : (nf ? 1.5 : 9);
    ST.eq[i] += (tgt - ST.eq[i]) * Math.min(1, dt * kk);
  }
  ST.fa += (flux - ST.fa) * Math.min(1, dt / 0.6);
  if (nf) return;
  const since = ST.t - ST.lastStep;
  if (since < STEP_MIN) return;
  // музыки нет — шаг по таймеру; есть — на удар, а без ударов не дольше 0,6 с
  if (ST.quietT > 1 ? since >= 0.42 : flux > Math.max(0.015, ST.fa * 2) || since >= 0.6) step();
}

// ---------------------------------------------------------------- диско-шар: крутится, блики бегут по стенам, полу и потолку
const SPOTS = 160;
function discoSetup(R) {
  const pr = (R.props || []).find((p) => p && p.id === 'club_discoball');
  if (!pr || !pr.obj || !R.group) return null;
  const r = rnd(5), dirs = new Float32Array(SPOTS * 3), pos = new Float32Array(SPOTS * 3), col = new Float32Array(SPOTS * 3);
  for (let i = 0; i < SPOTS; i++) {
    const y = -1 + r() * 1.75, a = r() * Math.PI * 2, s = Math.sqrt(Math.max(0, 1 - y * y));   // кроме макушки: там штанга
    dirs.set([Math.cos(a) * s, y, Math.sin(a) * s], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({ size: 0.2, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const pts = new THREE.Points(geo, m); pts.frustumCulled = false; pts.renderOrder = 2; R.group.add(pts);
  return { pr, dirs, pos, geo, m, pts, c: [pr.x, (pr.y || 0) + 0.34, pr.z], hw: R.hw - 0.05, hd: R.hd - 0.05, H: (R.H || 4) - 0.05, ang: 0 };
}
function discoTick(D, dt, nf) {
  if (!D.pr.alive) { D.pts.visible = false; return; }
  const w = nf ? 0.25 : 0.9; D.ang += w * dt; if (D.pr.obj) D.pr.obj.rotation.y += w * dt;
  const ca = Math.cos(D.ang), sa = Math.sin(D.ang), [cx, cy, cz] = D.c;
  for (let i = 0; i < SPOTS; i++) {
    const x0 = D.dirs[i * 3], y = D.dirs[i * 3 + 1], z0 = D.dirs[i * 3 + 2], x = x0 * ca - z0 * sa, z = x0 * sa + z0 * ca;
    let t = 1e9;
    if (x > 1e-4) t = Math.min(t, (D.hw - cx) / x); else if (x < -1e-4) t = Math.min(t, (-D.hw - cx) / x);
    if (z > 1e-4) t = Math.min(t, (D.hd - cz) / z); else if (z < -1e-4) t = Math.min(t, (-D.hd - cz) / z);
    if (y > 1e-4) t = Math.min(t, (D.H - cy) / y); else if (y < -1e-4) t = Math.min(t, (0.05 - cy) / y);
    const sparkle=nf?.85:.58+.55*Math.pow(Math.cos(D.ang*2+i*7.3),6);
    D.geo.attributes.color.setXYZ(i,sparkle,sparkle,sparkle);
    D.pos[i * 3] = cx + x * t; D.pos[i * 3 + 1] = cy + y * t; D.pos[i * 3 + 2] = cz + z * t;
  }
  D.geo.attributes.color.needsUpdate=true;
  D.geo.attributes.position.needsUpdate = true;
  const kick=nf?0:Math.max(0,1-(ST.t-ST.lastBass)/.32);
  D.m.size=.21+.08*kick;
  D.m.color.copy(rimLight).lerp(keyLight,.5+.45*Math.sin(D.ang*2)).lerp(_c1.setHex(0xffffff),.38)
    .multiplyScalar(nf?.48:.68+.45*kick);
}

// ---------------------------------------------------------------- лампы сцены и шара: только цвет, плавно по кругу палитры
const _c1 = new THREE.Color(), _hsl = {};
// Keep bar and corridor lights independent.
function tagLamps(R, rects) {
  if ((R.lights || []).some((l) => l.club)) return;   // своя планировка клуба: лампы помечены в lay_club.js
  for (const p of R.props || []) if (p && p.id === 'club_stage') rects.push([p.x - 3, p.z - 3, p.x + 3, p.z + 3]);
  const near = (l) => rects.some(([x0, z0, x1, z1]) => l.x > x0 - 4 && l.x < x1 + 4 && l.z > z0 - 4 && l.z < z1 + 4);
  for (const l of R.lights || []) {
    if (l.club || l.col == null || !(l.d >= 12 || l.i >= 2) || !near(l)) continue;
    _c1.set(l.col).getHSL(_hsl, THREE.SRGBColorSpace); if (_hsl.s < 0.45 || _hsl.l < 0.2 || _hsl.l > 0.85) continue;
    l.club = 'auto'; l.ph = ((l.x * 0.05 + l.z * 0.035) % 1 + 1) % 1;
  }
}
function lampsTick(R, nf) {
  for (const l of R.lights || []) {
    if(!l.club) continue;
    const phase=l.ph??(l.club==='stage'?0:.5);
    const mix=.5-.46*Math.cos(phase*Math.PI*2+.76*Math.sin(ST.t*(nf?.35:1.5)));
    _c1.copy(keyLight).lerp(rimLight,mix);
    l.col = _c1.getHex(); if (l.light) l.light.color.copy(_c1);
  }
}
// яркость подсветки и экранов: на шаге вспыхивает и за 0,15 с гаснет до рабочей; без мерцания ровная
function glowTick(nf, off = false) {
  const k = off ? 1 : nf ? 0.85 : 0.62 + 0.38 * ST.pulse, ks = off ? 1 : nf ? 0.95 : 0.85 + 0.15 * ST.pulse;
  for (const G of CLUB.glows) G.m.color.copy(G.base).multiplyScalar(k);
  for (const m of CLUB.screens) m.color.setScalar(ks);
}

// каждый кадр игры (game.js update): только в комнате с клубными предметами
export function updateClub(dt) {
  const R = W.room;
  if (R !== ST.room) {
    if (ST.disco) { ST.disco.m.dispose(); ST.disco = null; }
    if (ST.on) glowTick(false, true);
    ST.waves.length=0; ST.lastBass=-9; ST.bassAvg=0;
    ST.room = R; ST.on = !!(R && ((R.cell && R.cell.lay === 'club') || (R.props || []).some((p) => p && typeof p.id === 'string' && p.id.startsWith('club_'))));
    ST.dirty = true; ST.nf = null;
    if (!ST.on) sheets.clear();
    if (ST.on) { prepareVJ(ST.scene,ST.prevScene); tagLamps(R, unifyTiles(R)); ST.floors = roomFloors(R); ST.disco = discoSetup(R); }
  }
  if (!ST.on || !ready || !(dt > 0)) return;
  ST.t += dt;
  const nf = !!W.noFlash;
  if (nf !== ST.nf) { ST.nf = nf; ST.waves.length=0; ST.dirty = true; ST.soft0 = ST.t; ST.pulse = 0; }
  listen(dt, nf);
  ST.pulse = Math.max(0, ST.pulse - dt / 0.15);
  // танцпол: шаг узора сразу, в такт
  cueLights(nf);
  const floorFrame=Math.floor(ST.t*24);
  while(ST.waves.length && ST.t-ST.waves[0]>1){ ST.waves.shift(); ST.dirty=true; }
  if(!nf && (ST.dirty || (floorFrame!==ST.floorFrame && (ST.waves.length || ST.t-ST.sceneT<.6)))){
    for(const F of ST.floors) drawFloor(F,ST.k);
    ST.floorFrame=floorFrame; ST.dirty=false;
  }
  if (ST.disco) discoTick(ST.disco, dt, nf);
  lampsTick(R, nf); glowTick(nf);
  // без мерцания: новый сдвиг палитры танцпола раз в секунду, переход 0,8 с; сцены стены — раз в 12 с, переход 1 с
  if (nf && ST.t - ST.sceneT >= 12) { ST.prevScene = ST.scene; ST.scene = (ST.scene + 1) % SCENES.length; ST.sceneT = ST.t; prepareVJ(ST.scene,ST.prevScene); }
  const C=CLUB.canvases, sf=Math.min(1,(ST.t-ST.sceneT)/(nf?1:.38));
  const mirror=SCENES[ST.scene].sheet || (sf<1 && SCENES[ST.prevScene]?.sheet);
  const fast=mirror && !nf;
  const frame=vjFrame(ST.t);
  ST.acc+=dt;
  const refresh=ST.acc>=1/20;
  if(fast ? frame!==ST.lastVjFrame : refresh){
    drawLed(C.club_led.g,ST.t,nf,ST.scene,ST.prevScene,sf,ST.k);
    C.club_led.t.needsUpdate=true;
    if(mirror){
      C.club_tv.g.drawImage(C.club_led.c,0,0,...TV);
      C.club_tv.t.needsUpdate=true;
    }
  }
  ST.lastVjFrame=fast?frame:-1;
  if(!refresh)return;
  ST.acc=0;
  if (nf) {
    if (ST.t - ST.soft0 >= 1) { ST.soft0 = ST.t; ST.rot = (ST.rot + 1) % 6; }
    const f = Math.min(1, (ST.t - ST.soft0) / 0.8);
    if (f < 1 || ST.dirty) { const s = f * f * (3 - 2 * f); for (const F of ST.floors) drawFloorSoft(F, ST.rot, s); ST.dirty = false; }
  }
  // Keep the side panels and CRT noise on their original slower clock.
  drawLedSide(C.club_ledside.g, ST.t, nf, ST.eq, ST.k); C.club_ledside.t.needsUpdate = true;
  if(!mirror){
    drawTv(C.club_tv.g,ST.t,nf,ST.blinkT);
    C.club_tv.t.needsUpdate=true;
  }
  ST.crtAcc += 1 / 20; if (!nf && ST.crtAcc >= 1 / 15) { ST.crtAcc = 0; drawCrt(C.club_crt.g, ST.t, nf); C.club_crt.t.needsUpdate = true; }
}
