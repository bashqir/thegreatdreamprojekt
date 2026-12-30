// Ввод: клавиатура + мышь с pointer lock. pressed — только в кадре нажатия.
const DEFAULT = {
  up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'], roll: ['Space'], kick: ['KeyF'], reload: ['KeyR'], railMode: ['KeyB'], use: ['KeyE'], swap: ['KeyQ'],
  w1: ['Digit1'], w2: ['Digit2'], w3: ['Digit3'], ...Object.fromEntries([4,5,6,7,8,9,0].map(n=>['w'+n,['Digit'+n]])), bomb: ['KeyG'], heal: ['KeyH'], map: ['KeyM'], inv: ['Tab', 'KeyI'], pause: ['Escape', 'KeyP'], fp: ['KeyV'],
  book: ['KeyJ'], upgrades: ['KeyU'], squad: ['Mouse1'], fire: ['Mouse0'], altFire: ['KeyT'], aim: ['Mouse2'],
};
// Коды физических клавиш работают и с русской раскладкой.
export const ACTIONS = [
  ['Движение', {up:'Вперёд',down:'Назад',left:'Влево',right:'Вправо',sprint:'Спринт',roll:'Перекат и паркур',fp:'Смена камеры'}],
  ['Бой', {fire:'Огонь',aim:'Прицел',reload:'Перезарядка',altFire:'Режим огня',railMode:'Питание рельсотрона',kick:'Ближний бой',bomb:'Граната',heal:'Ремкомплект',squad:'Команда напарнику'}],
  ['Оружие', {...Object.fromEntries([1,2,3,4,5,6,7,8,9,0].map(n=>['w'+n,'Хотбар '+n])),swap:'Смена оружия / наклон влево'}],
  ['Действия', {use:'Действие / наклон вправо',inv:'Инвентарь',map:'Карта',book:'Задания',upgrades:'Модули убежища',pause:'Пауза'}],
];
const names = {Mouse0:'ЛКМ',Mouse1:'СКМ',Mouse2:'ПКМ',Mouse3:'Мышь 4',Mouse4:'Мышь 5',
  Space:'Пробел',Escape:'Esc',ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→',
  ShiftLeft:'Л. Shift',ShiftRight:'Пр. Shift',ControlLeft:'Л. Ctrl',ControlRight:'Пр. Ctrl',
  AltLeft:'Л. Alt',AltRight:'Пр. Alt',Backquote:'~',Minus:'−',Equal:'=',BracketLeft:'[',BracketRight:']',
  Backslash:'\\',Semicolon:';',Quote:"'",Comma:',',Period:'.',Slash:'/',CapsLock:'Caps',Backspace:'Backspace'};
export const keyName = c => c ? names[c] || c.replace(/^(Key|Digit)/,'').replace('Numpad','Num ') : '+';
const storage='hood_bindings_v1';
const defaults=()=>Object.fromEntries(Object.entries(DEFAULT).map(([id,[a,b]])=>[id,[a,b||'']]));
const valid = c => typeof c==='string' && /^(Key[A-Z]|Digit\d|Mouse[0-4]|Numpad\w+|(Shift|Control|Alt)(Left|Right)|Arrow(Up|Down|Left|Right)|F[1-7]|Tab|Space|Enter|CapsLock|Backspace|Insert|Delete|Home|End|PageUp|PageDown|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|Backquote)$/.test(c);
function readBindings() {
  const keys=defaults(), used=new Set();
  try {
    const raw=JSON.parse(localStorage.getItem(storage));
    if(!raw) return keys;
    for(const id of Object.keys(keys)) {
      let pair=raw[id];
      if (!pair && /^w[4-90]$/.test(id)) {
        const taken=Object.values(raw).flat();
        const code=[keys[id][0],'Numpad'+id[1],...Array.from({length:10},(_,i)=>'Numpad'+i)].find(c=>!taken.includes(c)&&!used.has(c));
        pair=[code,''];
      }
      if(!Array.isArray(pair)||pair.length!==2||!pair.some(Boolean)) return defaults();
      for(const c of pair) if(c) {
        if(used.has(c)||(!valid(c)&&c!=='Escape')) return defaults();
        used.add(c);
      }
      keys[id]=pair;
    }
    return keys.pause[0]==='Escape' ? keys : defaults();
  } catch { return defaults(); }
}
let MAP=readBindings();
export const bindings = {
  keys:id=>MAP[id].slice(), valid,
  owner(code) {
    if(code) for(const [id,pair] of Object.entries(MAP)) if(pair.includes(code)) return [id,pair.indexOf(code)];
  },
  set(id,slot,code) {
    const old=MAP[id][slot], taken=this.owner(code);
    if(old==='Escape'||(code&&!valid(code))||(!code&&!MAP[id][1-slot])) return false;
    if(taken && !old && !MAP[taken[0]][1-taken[1]]) {
      if(MAP[id][1-slot]==='Escape') return false;
      slot=1-slot;
    }
    if(taken) MAP[taken[0]][taken[1]]=MAP[id][slot];
    MAP[id][slot]=code;
    return persist();
  },
  reset(){ MAP=defaults(); return persist(); }
};
function persist() {
  input.clear();
  window.dispatchEvent(new Event('bindingschange'));
  try {localStorage.setItem(storage,JSON.stringify(MAP)); return true;} catch {return false;}
}
class Input {
  clear() { this.down.clear(); this.endFrame(); }
  matches(id,code) { return !!code && MAP[id].includes(code); }
  label(id) { return keyName(MAP[id].find(Boolean)); }
  constructor() {
    this.down = new Set(); this.hit = new Set(); this.mx = 0; this.my = 0; this.wh = 0;
    this.sens = 0.0022; this.invertY = false;
    this.locked = false; this.everLocked = false; this.active = false;
    // free — запасной режим только там, где браузер вообще не умеет захват (встроенные окна)
    this.free = false; this.lockFails = 0; this.lockPending = false;
    addEventListener('keydown', (e) => { if (e.repeat || document.getElementById('settingsScr')?.classList.contains('on')) return; this.down.add(e.code); this.hit.add(e.code); if (['Tab', 'Space'].includes(e.code) || (this.active && bindings.owner(e.code))) e.preventDefault(); });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('mousedown', (e) => { if (document.getElementById('settingsScr')?.classList.contains('on')) return; const c = 'Mouse' + e.button; this.down.add(c); this.hit.add(c); });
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
      this.lockPending = false;
      this.locked = !!document.pointerLockElement;
      if (this.locked) { this.everLocked = true; this.lockFails = 0; this.free = false; }
      // захват пришёл с опозданием, а мышь уже нужна курсором (окно открылось сразу после конца разговора) — отпустить
      if (this.locked && !this.active) { try { document.exitPointerLock(); } catch (e) { } return; }
      if (this.onLock) this.onLock(this.locked);
    });
    document.addEventListener('pointerlockerror', () => { if (!this.lockPromise && this.lockPending) this.failed(); });
  }
  failed(err) {
    // после Esc Chrome секунду не даёт снова захватить — это не повод сдаваться
    this.lockPending = false;
    this.lockFails++;
    const hard = err && (err.name === 'WrongDocumentError' || err.name === 'NotSupportedError');
    if (!this.everLocked && (hard || this.lockFails >= 3)) this.free = true;
  }
  // вызывать из обработчика клика/кнопки (жест пользователя)
  lock(el) {
    this.active = true;
    if (!el.requestPointerLock) { this.free = true; return; }
    if (document.pointerLockElement === el || this.lockPending || this.free) return;
    this.lockPending = true;
    const request = raw => {
      const fail = err => {
        if (raw && err?.name === 'NotSupportedError' && this.active) request(false);
        else this.failed(err);
      };
      try {
        const result = raw ? el.requestPointerLock({ unadjustedMovement: true }) : el.requestPointerLock();
        this.lockPromise = !!result?.catch;
        result?.catch(fail);
      } catch (err) {
        if (raw) request(false); else this.failed(err);
      }
    };
    request(true);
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
