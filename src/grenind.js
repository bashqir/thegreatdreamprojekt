// Индикатор гранаты (автор 2026-12-09: «как в Call of Duty»). Живая граната рядом — вокруг прицела значок гранаты
// со стрелкой в её сторону: вверх — впереди, вниз — за спиной. Без текста (feedback-no-hints): только значок;
// ближе к взрыву — ярче. Своя граната показывается, только если вернулась к Санко (отскок, бросок под ноги).
// Рисуется в пиксельный холст размером экран / (PIX.S·2): значок крупнее пикселя интерфейса вдвое. Зовёт combat.updateProjectiles.
import * as THREE from 'three';
import { W } from './state.js';
import { PIX } from './pixui.js';

const RED = '#ff3a2a', HI = '#ffb0a0', INK = '#12060a';
const G = { el: null, g: null, icon: null, t: 0 };
const V = new THREE.Vector3();

// значок 10×12: тело — круг, сверху запал, справа скоба, слева кольцо чеки
function iconCanvas() {
  const w = 12, h = 14, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), on = [];
  const put = (x, y, k) => { on.push([x + 1, y + 1, k]); };
  for (let y = 0; y < 12; y++) for (let x = 0; x < 10; x++) {
    const body = (x - 4.5) ** 2 + (y - 7.5) ** 2 <= 16.5;
    const cap = x >= 3 && x <= 6 && y >= 2 && y <= 3;
    const lever = (x === 7 && y >= 2 && y <= 5) || (y === 2 && x >= 6 && x <= 8);
    const ring = Math.abs(x - 1) + Math.abs(y - 1) === 1;
    if (body) put(x, y, (x === 2 && y >= 6 && y <= 7) || (x === 3 && y === 5) ? 2 : 1);
    else if (cap || lever || ring) put(x, y, 1);
  }
  // контур: всё вокруг закрашенного
  g.fillStyle = INK;
  for (const [x, y] of on) g.fillRect(x - 1, y - 1, 3, 3);
  for (const [x, y, k] of on) { g.fillStyle = k === 2 ? HI : RED; g.fillRect(x, y, 1, 1); }
  return c;
}
function ui() {
  if (G.el) return;
  const el = document.createElement('canvas'); el.id = 'grenind';
  el.style.cssText = 'position:fixed;left:0;top:0;z-index:6;pointer-events:none;image-rendering:pixelated;display:none';
  document.body.appendChild(el);
  G.el = el; G.g = el.getContext('2d'); G.icon = iconCanvas();
}
export function hideGrenInd() { if (G.el) G.el.style.display = 'none'; }

export function updateGrenInd(dt) {
  const p = W.heroRef || W.player, cam = W.camera;
  if (!p || p.dead || !cam || W.mode !== 'play') { hideGrenInd(); return; }
  // какие гранаты опасны: в радиусе взрыва с запасом, примерно на одной высоте
  const live = [];
  for (const q of W.projectiles) {
    if (q.type !== 'grenade') continue;
    if (q.team === 'player' && (q.P.life ?? 5) - q.life < 0.6) continue;
    const area = q.P.area * (q.areaMul || 1), dx = q.pos.x - p.pos.x, dz = q.pos.z - p.pos.z, d = Math.hypot(dx, dz);
    if (d > area * 1.6 + 1 || Math.abs(q.pos.y - p.pos.y) > 4) continue;
    live.push({ dx, dz, k: 1 - THREE.MathUtils.clamp((d - area * 0.4) / (area * 1.2 + 1), 0, 1) });
  }
  if (!live.length) { hideGrenInd(); return; }
  ui();
  const S = PIX.S * 2, Wd = Math.ceil(innerWidth / S), Hd = Math.ceil(innerHeight / S);
  if (G.el.width !== Wd || G.el.height !== Hd) { G.el.width = Wd; G.el.height = Hd; G.el.style.width = Wd * S + 'px'; G.el.style.height = Hd * S + 'px'; }
  G.el.style.display = 'block';
  const g = G.g; g.imageSmoothingEnabled = false; g.clearRect(0, 0, Wd, Hd);
  G.t += dt;
  // взгляд камеры по земле: вперёд — вверх экрана, вправо — вправо
  cam.getWorldDirection(V); let fx = V.x, fz = V.z; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
  const cx = Math.round(Wd / 2), cy = Math.round(Hd / 2), R = Math.round(Math.min(Wd, Hd) * 0.1) + 18;
  for (const L of live) {
    const fwd = L.dx * fx + L.dz * fz, right = L.dx * -fz + L.dz * fx, a = Math.atan2(right, fwd);
    const sx = Math.sin(a), sy = -Math.cos(a);
    const ix = Math.round(cx + sx * R), iy = Math.round(cy + sy * R);
    // пульс не мигает в режиме «без мерцания»
    g.globalAlpha = (0.55 + 0.45 * L.k) * (W.noFlash ? 1 : 0.8 + 0.2 * Math.sin(G.t * 14));
    g.drawImage(G.icon, ix - 6, iy - 7);
    // стрелка наружу от значка: сплошной пиксельный треугольник (центры пикселей внутри), с тёмным контуром
    const px = -sy, py = sx, bx = cx + sx * (R + 9), by = cy + sy * (R + 9);
    const tri = [[bx + sx * 5, by + sy * 5], [bx + px * 4.5, by + py * 4.5], [bx - px * 4.5, by - py * 4.5]];
    const pix = triPixels(tri);
    g.fillStyle = INK; for (const [X, Y] of pix) g.fillRect(X - 1, Y - 1, 3, 3);
    g.fillStyle = RED; for (const [X, Y] of pix) g.fillRect(X, Y, 1, 1);
  }
  g.globalAlpha = 1;
}
function triPixels(t) {
  const out = [], x0 = Math.floor(Math.min(t[0][0], t[1][0], t[2][0])), x1 = Math.ceil(Math.max(t[0][0], t[1][0], t[2][0]));
  const y0 = Math.floor(Math.min(t[0][1], t[1][1], t[2][1])), y1 = Math.ceil(Math.max(t[0][1], t[1][1], t[2][1]));
  const side = (a, b, x, y) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const X = x + 0.5, Y = y + 0.5, d0 = side(t[0], t[1], X, Y), d1 = side(t[1], t[2], X, Y), d2 = side(t[2], t[0], X, Y);
    if ((d0 >= 0 && d1 >= 0 && d2 >= 0) || (d0 <= 0 && d1 <= 0 && d2 <= 0)) out.push([x, y]);
  }
  return out;
}
