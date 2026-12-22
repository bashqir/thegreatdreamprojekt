// Ввод: клавиатура + мышь с pointer lock. pressed — только в кадре нажатия.
const MAP = {
  up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'], roll: ['Space'], kick: ['KeyF'], reload: ['KeyR'], use: ['KeyE'], swap: ['KeyQ'],
  w1: ['Digit1'], w2: ['Digit2'], w3: ['Digit3'], bomb: ['KeyG'], heal: ['KeyH'], map: ['KeyM'], inv: ['Tab', 'KeyI'], pause: ['Escape', 'KeyP'], fp: ['KeyV'],
  a1: ['KeyZ'], a2: ['KeyX'], a3: ['KeyC'], squad: ['KeyT'], fire: ['Mouse0'], aim: ['Mouse2'],
};
class Input {
  constructor() {
    this.down = new Set(); this.hit = new Set(); this.mx = 0; this.my = 0; this.wh = 0;
    this.sens = 0.0022; this.invertY = false;
    this.locked = false; this.everLocked = false; this.active = false;
    // free — запасной режим только там, где браузер вообще не умеет захват (встроенные окна)
    this.free = false; this.lockFails = 0;
    addEventListener('keydown', (e) => { if (e.repeat) return; this.down.add(e.code); this.hit.add(e.code); if (['Tab', 'Space'].includes(e.code)) e.preventDefault(); });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('mousedown', (e) => { const c = 'Mouse' + e.button; this.down.add(c); this.hit.add(c); });
    addEventListener('mouseup', (e) => this.down.delete('Mouse' + e.button));
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (!(this.locked || (this.free && this.active))) return;
      // при входе в захват Chrome иногда шлёт гигантский скачок — режем
      const dx = Math.max(-160, Math.min(160, e.movementX || 0)), dy = Math.max(-160, Math.min(160, e.movementY || 0));
      this.mx += dx; this.my += dy;
    });
    addEventListener('wheel', (e) => { this.wh += Math.sign(e.deltaY); }, { passive: true });
    addEventListener('blur', () => this.down.clear());
    document.addEventListener('pointerlockchange', () => {
      this.locked = !!document.pointerLockElement;
      if (this.locked) { this.everLocked = true; this.lockFails = 0; this.free = false; }
      // захват пришёл с опозданием, а мышь уже нужна курсором (окно открылось сразу после конца разговора) — отпустить
      if (this.locked && !this.active) { try { document.exitPointerLock(); } catch (e) { } return; }
      if (this.onLock) this.onLock(this.locked);
    });
    document.addEventListener('pointerlockerror', () => this.failed());
  }
  failed(err) {
    // после Esc Chrome секунду не даёт снова захватить — это не повод сдаваться
    this.lockFails++;
    const hard = err && (err.name === 'WrongDocumentError' || err.name === 'NotSupportedError');
    if (!this.everLocked && (hard || this.lockFails >= 3)) this.free = true;
  }
  // вызывать из обработчика клика/кнопки (жест пользователя)
  lock(el) {
    this.active = true;
    if (this.locked || !el.requestPointerLock || this.free) return;
    const plain = () => { try { const r = el.requestPointerLock(); if (r && r.catch) r.catch((e) => this.failed(e)); } catch (e) { this.failed(e); } };
    try {
      const r = el.requestPointerLock({ unadjustedMovement: true });
      // unadjustedMovement поддерживается не везде — тогда обычный захват
      if (r && r.catch) r.catch((e) => { if (e && e.name === 'NotSupportedError') plain(); else this.failed(e); });
    } catch (e) { plain(); }
  }
  unlock() { this.active = false; if (document.exitPointerLock && (this.locked || document.pointerLockElement)) document.exitPointerLock(); }
  needsClick() { return this.active && !this.locked && !this.free; }
  held(a) { return MAP[a].some((c) => this.down.has(c)); }
  pressed(a) { return MAP[a].some((c) => this.hit.has(c)); }
  move() { return { x: (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0), y: (this.held('up') ? 1 : 0) - (this.held('down') ? 1 : 0) }; }
  look() { return { x: this.mx, y: this.invertY ? -this.my : this.my }; }
  wheel() { return this.wh; }
  endFrame() { this.hit.clear(); this.mx = 0; this.my = 0; this.wh = 0; }
}
export const input = new Input();
