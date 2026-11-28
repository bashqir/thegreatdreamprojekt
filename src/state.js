// Общий контекст мира — один объект, чтобы модули не цепляли друг друга по кругу.
export const W = {
  scene: null, camera: null, renderer: null, post: null, phys: null, fx: null,
  player: null, enemies: [], props: [], projectiles: [], pickups: [], hazards: [],
  room: null, floor: null, run: null, zone: null,
  time: 0, dt: 0, paused: true, mode: 'menu', slow: 1,
  aimPoint: null, shake: 0, hitstop: 0,
  hooks: {},  // колбэки между модулями: enemyKilled, toast, subtitle, ...
  gtime: 0, timers: [],
};
export function emit(name, ...a) { const f = W.hooks[name]; if (f) return f(...a); }

// отложенное действие в ИГРОВОМ времени: замирает на паузе, тянется в замедлении
export function later(sec, fn) { const h = { t: W.gtime + Math.max(0, sec), fn, dead: false }; W.timers.push(h); return h; }
export function cancel(h) { if (h) h.dead = true; }
export function runTimers() {
  if (!W.timers.length) return;
  const due = W.timers.filter((h) => !h.dead && h.t <= W.gtime);
  W.timers = W.timers.filter((h) => !h.dead && h.t > W.gtime);
  for (const h of due) { try { h.fn(); } catch (e) { console.error(e); } }
}
