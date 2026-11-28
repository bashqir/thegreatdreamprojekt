// Плашка «сейчас играет»: крутящаяся пластинка, исполнитель и название. Выезжает справа при смене трека (music.onTrack),
// через несколько секунд уезжает. В рейде — под мини-картой, в Убежище (карты нет) — в том же углу. Без пометок (автор: «радио» не нужно).
// Живёт внутри #hud: в катсценах, меню и на заставке её не видно.
// Пластинка пиксельная, как весь интерфейс: 24×24 пикселя арта, растянута в PIX.S раз без сглаживания,
// крутится кадрами (наклейка с полосой и пылинка на бороздках), блик стоит на месте — как у настоящей.
import { music } from './music.js';
import { PIX, PAL, cv, onScaleChange } from './pixui.js';

const SHOW = 6.5;          // сколько секунд висит
const VN = 24, FR = 12, FMS = 150;   // размер пластинки в пикселях арта, кадров на оборот, мс на кадр (≈ 33 об/мин)
const css = document.createElement('style');
css.textContent = `#nowPlaying{position:absolute;right:var(--p6,12px);top:var(--p6,12px);display:flex;align-items:center;gap:var(--p3,8px);padding:var(--p2,5px) var(--p4,10px) var(--p2,5px) var(--p3,8px);
 max-width:min(calc(var(--s,2) * 230px),52vw);font-size:var(--t1,15px);pointer-events:none;opacity:0;transform:translateX(30%);transition:opacity .45s steps(5),transform .45s steps(5);z-index:5}
#nowPlaying.on{opacity:1;transform:none}
#nowPlaying .vin{flex:none;image-rendering:pixelated}
#nowPlaying .tx{min-width:0;display:flex;flex-direction:column;line-height:1.1}
#nowPlaying .ar{font-size:var(--t0,12px);color:var(--dim,#8a877e);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#nowPlaying .ti{font-size:var(--t1,15px);color:#ece4d8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:var(--out,none)}
#nowPlaying .nt{color:var(--gold,#ffd060);margin-right:.35em}`;
document.head.appendChild(css);

// цвет наклейки — по зоне
const COL = { menu: '#c8a040', town: '#c84a3a', club: '#c84ac8', highway: '#4a9ad0', mall: '#d86aa0', skyscraper: '#8a9aaa', metro: '#6ab04a', port: '#3a8ab0', office: '#d0c04a', bunker: '#9a6a3a', construction: '#d8862a', drema: '#e03a2a' };
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const TAU = Math.PI * 2;
const dAng = (a, b) => Math.abs((((a - b) % TAU) + TAU * 1.5) % TAU - Math.PI);
const cache = {};
// кадры оборота для цвета наклейки: попиксельно, палитра интерфейса (pixui PAL)
export function frames(col) {
  if (cache[col]) return cache[col];
  const L = hex(col), Ld = L.map((v) => v * 0.6), GR = [32, 24, 29], out = [];
  for (let f = 0; f < FR; f++) {
    const c = cv(VN, VN), g = c.getContext('2d'), im = g.createImageData(VN, VN), a = (f / FR) * TAU;
    const sx = Math.cos(a) * 8.5, sy = Math.sin(a) * 8.5, ux = Math.cos(a), uy = Math.sin(a);
    for (let y = 0; y < VN; y++) for (let x = 0; x < VN; x++) {
      const dx = x + 0.5 - VN / 2, dy = y + 0.5 - VN / 2, r = Math.hypot(dx, dy);
      if (r > 11.6) continue;
      const ang = Math.atan2(dy, dx);
      let p;
      if (r > 11) p = PAL.out0;                       // контур
      else if (r > 10.2) p = PAL.out1;                // край диска
      else if (r < 1) p = PAL.ink2;                   // дырка
      else if (r < 4.2) {                             // наклейка: ободок и полоса через центр — по ней видно вращение
        p = r > 3.5 ? Ld : L;
        if (r < 3.5 && Math.abs(dx * uy - dy * ux) < 0.6) p = Ld;
      } else {                                        // винил: бороздки, неподвижный блик, пылинка крутится
        p = PAL.ink;
        for (const k of [5.6, 7.6, 9.4]) if (Math.abs(r - k) < 0.45) p = GR;
        const s = Math.min(dAng(ang, -2.36), dAng(ang, 0.79));
        if (r > 5.5 && r < 9.8 && s < 0.26) p = s < 0.1 ? PAL.lo : PAL.out1;
        if (Math.hypot(dx - sx, dy - sy) < 0.75) p = PAL.hi;
      }
      const i = (y * VN + x) * 4; im.data[i] = p[0]; im.data[i + 1] = p[1]; im.data[i + 2] = p[2]; im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0); out.push(c);
  }
  return (cache[col] = out);
}

let el = null, timer = 0, spin = 0, vin = null, fr = null, fi = 0;
function box() {
  if (el && el.isConnected) return el;
  const hud = document.getElementById('hud'); if (!hud) return null;
  el = document.createElement('div'); el.id = 'nowPlaying'; el.className = 'pf'; hud.appendChild(el);
  return el;
}
const fitVin = () => { if (vin) { vin.style.width = vin.style.height = VN * PIX.S + 'px'; } };
onScaleChange(fitVin);
function draw() { if (!vin || !fr) return; const g = vin.getContext('2d'); g.clearRect(0, 0, VN, VN); g.drawImage(fr[fi % FR], 0, 0); fi++; }
function show({ title, key }) {
  const b = box(); if (!b || !title) return;
  const i = title.indexOf(' — '), artist = i > 0 ? title.slice(0, i) : '', name = i > 0 ? title.slice(i + 3) : title;
  b.innerHTML = `<canvas class="vin" width="${VN}" height="${VN}"></canvas><div class="tx"><span class="ar">${artist}</span><span class="ti"><span class="nt">♪</span>${name}</span></div>`;
  vin = b.firstChild; vin.getContext('2d').imageSmoothingEnabled = false; fitVin();
  fr = frames(COL[key] || '#c8a040'); fi = 0; draw();
  clearInterval(spin); spin = setInterval(draw, FMS);
  // под мини-картой, если она есть; в Убежище её нет — в самом углу
  const mb = document.getElementById('minibox'), r = mb && mb.offsetParent ? mb.getBoundingClientRect() : null, hr = b.parentElement.getBoundingClientRect();
  b.style.top = r && r.height ? `${Math.round(r.bottom - hr.top + 6)}px` : '';
  b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
  clearTimeout(timer); timer = setTimeout(() => { b.classList.remove('on'); setTimeout(() => { if (!b.classList.contains('on')) clearInterval(spin); }, 600); }, SHOW * 1000);
}
music.onTrack = show;
