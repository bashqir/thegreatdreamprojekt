// Инвентарь с перетаскиванием: сетки, слоты, зона продажи. Общий для склада и рейда.
// R — повернуть при перетаскивании, двойной клик — использовать, ПКМ — быстро переложить, Shift+клик — продать (если есть скупщик).
// Стак (патроны) на такой же стак — досыпать. Унесла вещь за окно инвентаря — onDrop (в рейде: выбросить на пол).
import { renderBar, bindBar, canBind } from './hotbar.js';
import { dims, fits, removeItem, autoPlace, newUid, setIcon, itemName, itemPrice, itemColor, itemCat, CAT, CUR, KR, ITEMS, isGun, isImp, implantLine, IMPL_TIER, baseDims } from './loot.js';

const cellPx = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cell')) || 46;
const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const short = (s) => { const w = s.replace(/[«»"]/g, '').split(/\s+/); return (w[0].length > 9 ? w[0].slice(0, 8) + '.' : w[0]); };

const stackOf = (it) => ITEMS[it.id]?.stack || 0;
import { stackCount as cnt, sameStack, consumeOne } from './loot.js';
const covers = (o, x, y) => { const [w, h] = dims(o); return x >= o.x && x < o.x + w && y >= o.y && y < o.y + h; };
let tipEl = null;
function tip() { if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'itip'; document.body.appendChild(tipEl); } return tipEl; }

export const gearSlot = it => it.id === 'cyberkatana' ? 'melee' : null;
export function gearPanels(gear, prefix) {
  const panel = (key, title) => {
    const el = document.getElementById(prefix+key);
    el.setAttribute('aria-label',title);
    return { kind:'slot', el, get:()=>gear[key] || null, set:it=>{gear[key]=it;},
      accept:it=>gearSlot(it)===key, label:'' };
  };
  return { melee:panel('melee','Ближний бой'), gadget:panel('gadget','Гаджет') };
}

export class Inv {
  // model: { panels: {key: {kind:'grid'|'slot'|'sell', el, G?, get?, set?, accept?, label?}}, onUse?, onSell?, quick?, info?, onChange?, sound? }
  constructor(model) {
    this.m = model;
    if (model.panels.primary) model.panels.primary.inspect = model.inspect; this.drag = null;
    this._move = (e) => this.move(e); this._up = (e) => this.up(e); this._key = (e) => this.key(e);
    addEventListener('pointermove', this._move); addEventListener('pointerup', this._up); addEventListener('keydown', this._key, true);
    this.render();
  }
  destroy() { removeEventListener('pointermove', this._move); removeEventListener('pointerup', this._up); removeEventListener('keydown', this._key, true); this.cancel(); this.hideTip(); this.dead = true; }
  snd(k) { if (this.m.sound) this.m.sound(k); }
  render() {
    const C = cellPx(); this.C = C;
    renderBar(this.m.panels);
    for (const key in this.m.panels) {
      const P = this.m.panels[key]; const el = P.el; if (!el) continue;
      el.dataset.ipanel = key; el.innerHTML = ''; if (el.dataset.base == null) el.dataset.base = el.className.split(/\s+/).filter((c) => c && !['igrid', 'islot', 'isell', 'locked', 'hlok', 'hlbad'].includes(c)).join(' '); const base = el.dataset.base ? el.dataset.base + ' ' : '';
      if (P.kind === 'grid') {
        el.className = base + 'igrid' + (P.cls ? ' ' + P.cls : '');
        el.style.width = P.G.w * C + 'px'; el.style.height = P.G.h * C + 'px';
        for (const it of P.G.items) el.appendChild(this.itemEl(it, key, C));
      } else if (P.kind === 'slot') {
        el.className = base + 'islot' + (P.cls ? ' ' + P.cls : '');
        const it = P.get();
        if (it) el.appendChild(this.itemEl(it, key, C, true));
        else { const l = document.createElement('div'); l.className = 'islotlbl'; l.textContent = P.label || ''; el.appendChild(l); }
        if (P.locked) el.classList.add('locked');
      } else if (P.kind === 'sell') { el.className = base + 'isell'; el.innerHTML = P.html || 'ПРОДАТЬ'; }
    }
  }
  itemEl(it, key, C, inSlot = false) {
    const [w, h] = dims(it), [bw, bh] = baseDims(it);
    const d = document.createElement('div'); d.className = 'iitem' + (it.hid ? ' hid' : ''); d.dataset.uid = it.uid;
    const cat = itemCat(it);
    d.style.background = CAT[cat]?.bg || '#2a2a2a';
    d.style.borderColor = it.hid ? '#3a3a3a' : itemColor(it) + '99';
    if (inSlot) { d.style.left = '0'; d.style.top = '0'; d.style.width = '100%'; d.style.height = '100%'; }
    else { d.style.left = it.x * C + 'px'; d.style.top = it.y * C + 'px'; d.style.width = w * C + 'px'; d.style.height = h * C + 'px'; }
    if (it.hid) { d.innerHTML = '<div class="iq">?</div>'; return d; }
    const img = document.createElement('img'); setIcon(img, it); img.draggable = false; img.className = 'iic';
    if (inSlot) { img.style.cssText = 'position:absolute;inset:6px;width:calc(100% - 12px);height:calc(100% - 12px);object-fit:contain'; }
    else if (it.r) { img.style.width = bw * C + 'px'; img.style.height = bh * C + 'px'; img.style.transform = `translateX(${h * C}px) rotate(90deg)`; img.style.transformOrigin = '0 0'; }
    else { img.style.width = bw * C + 'px'; img.style.height = bh * C + 'px'; }
    d.appendChild(img);
    if (stackOf(it)) { const t = document.createElement('div'); t.className = 'icnt'; t.textContent = cnt(it); d.appendChild(t); }
    if (isImp(it)) { const t = document.createElement('div'); t.className = 'ipr'; t.textContent = IMPL_TIER[it.im.tier]?.nm[0].toUpperCase(); t.style.color = itemColor(it); d.appendChild(t); }
    d.addEventListener('pointerdown', (e) => this.down(e, it, key));
    d.addEventListener('dblclick', (e) => { e.preventDefault(); if (this.m.onUse) { this.m.onUse(it, key); this.render(); this.changed(); } });
    d.addEventListener('contextmenu', (e) => { e.preventDefault(); this.quickMove(it, key); });
    // навёл мышь — вещь в панели осмотра (inspect.js), без неё — старая всплывающая подсказка
    d.addEventListener('pointerenter', (e) => { if (this.drag) return; if (this.m.inspect) this.m.inspect(it, this.m.info ? this.m.info(it) : ''); else this.showTip(it, e); });
    d.addEventListener('pointerleave', () => this.hideTip());
    return d;
  }
  changed() { if (this.m.onChange) this.m.onChange(); }
  // ---------------------------------------------------------------- подсказка
  showTip(it, e) {
    if (this.drag) return;
    const T = tip(); const cat = itemCat(it);
    let h = `<b style="color:${itemColor(it)}">${itemName(it)}</b><small>${CAT[cat]?.nm || ''}</small>`;
    if (isImp(it)) h += `<div>${implantLine(it.im)} · ${IMPL_TIER[it.im.tier]?.nm}</div>`;
    const u = ITEMS[it.id]?.use; if (u) h += `<div class="iuse">${u.nm}${u.hp ? ` +${u.hp} HP` : ''}${u.ammo ? ` +${u.ammo} патр.` : ''}${u.bomb ? ' +1 граната' : ''}${u.spd ? ` +ускорение ${u.t || 6} с` : ''}</div>`;
    if (this.m.info) { const x = this.m.info(it); if (x) h += x; }
    h += `<div class="ipr2">≈ ${fmt(itemPrice(it))}${KR}</div>`;
    T.innerHTML = h; T.style.display = 'block';
    const r = e.currentTarget.getBoundingClientRect();
    T.style.left = Math.min(innerWidth - 240, r.right + 8) + 'px'; T.style.top = Math.min(innerHeight - 140, r.top) + 'px';
  }
  hideTip() { if (tipEl) tipEl.style.display = 'none'; }
  // ---------------------------------------------------------------- перетаскивание
  down(e, it, key) {
    if (e.button !== 0 || it.hid) return;
    const P = this.m.panels[key]; if (P.locked) return;
    if (e.shiftKey && this.m.onSell) { e.preventDefault(); this.sellFrom(it, key); return; }
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    const split = e.shiftKey && stackOf(it) && cnt(it) > 1, n = split ? Math.floor(cnt(it) / 2) : 0;
    const dragIt = split ? { ...it, uid: newUid(), n } : it;
    this.drag = { it: dragIt, source: split ? it : null, split: n, key, r: it.r || 0, offX: e.clientX - r.left, offY: e.clientY - r.top, sx: e.clientX, sy: e.clientY, started: false, src: e.currentTarget, inSlot: P.kind === 'slot' };
    if (this.drag.inSlot) { const [w, h] = dims(it, this.drag.r); this.drag.offX = Math.min(this.drag.offX, w * this.C / 2); this.drag.offY = Math.min(this.drag.offY, h * this.C / 2); }
  }
  startGhost() {
    const D = this.drag; D.started = true; this.hideTip();
    const g = this.itemEl(D.it, D.key, this.C); g.classList.add('ghost'); g.style.position = 'fixed'; g.style.left = '0'; g.style.top = '0';
    document.body.appendChild(g); D.ghost = g; D.src.style.opacity = '0.3';
    this.applyGhostRot();
    this.snd('pick');
  }
  applyGhostRot() {
    const D = this.drag, C = this.C, it = D.it, [w, h] = dims(it, D.r), [bw, bh] = baseDims(it);
    D.ghost.style.width = w * C + 'px'; D.ghost.style.height = h * C + 'px';
    const img = D.ghost.querySelector('.iic');
    if (img) { img.style.cssText = ''; img.className = 'iic'; img.style.width = bw * C + 'px'; img.style.height = bh * C + 'px'; img.style.transformOrigin = '0 0'; img.style.transform = D.r ? `translateX(${h * C}px) rotate(90deg)` : 'none'; }
  }
  key(e) {
    if (!this.drag || !this.drag.started) return;
    if (e.code === 'KeyR') { e.preventDefault(); e.stopPropagation(); const D = this.drag; D.r = D.r ? 0 : 1; const t = D.offX; D.offX = D.offY; D.offY = t; this.applyGhostRot(); this.move(D.last); this.snd('rot'); }
    if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); this.cancel(); }
  }
  move(e) {
    const D = this.drag; if (!D || !e) return; D.last = e;
    if (!D.started) { if (Math.hypot(e.clientX - D.sx, e.clientY - D.sy) < 4) return; this.startGhost(); }
    const gx = e.clientX - D.offX, gy = e.clientY - D.offY;
    D.ghost.style.transform = `translate(${gx}px, ${gy}px)`;
    D.ghost.style.visibility = 'hidden';
    const under = document.elementFromPoint(e.clientX, e.clientY);
    D.ghost.style.visibility = 'visible';
    const pel = under && under.closest('[data-ipanel]');
    this.clearHL();
    D.target = null;
    D.ghost.classList.toggle('out', !!this.m.onDrop && !pel && !(under && under.closest('.invcol,[data-hotbar]')));
    const bar = under?.closest('[data-hotbar]');
    if (bar && (canBind(D.key,D.it) || !pel || this.m.panels[pel.dataset.ipanel]?.accept?.(D.it)!==true)) {
      this.hlEl = bar.querySelector('.islot:not([hidden])');
      if (bar.classList.contains('bound')) this.hlEl=bar.querySelector('.quickIcon');
      this.hlEl?.classList.add(canBind(D.key,D.it) ? 'hlok' : 'hlbad');
      return;
    }
    if (!pel) return;
    const key = pel.dataset.ipanel, P = this.m.panels[key]; if (!P) return;
    if (P.kind === 'grid') {
      const r = pel.getBoundingClientRect();
      // стак на такой же неполный стак — досыпать
      if (stackOf(D.it) && !P.locked && (!P.accept || P.accept(D.it) === true)) {
        const px = Math.floor((e.clientX - r.left - pel.clientLeft) / this.C), py = Math.floor((e.clientY - r.top - pel.clientTop) / this.C);
        const o = P.G.items.find((q) => q !== D.it && q !== D.source && sameStack(q,D.it) && !q.hid && covers(q, px, py));
        if (o && cnt(o) < stackOf(o)) {
          const hl = document.createElement('div'); hl.className = 'ihl ok';
          hl.style.left = o.x * this.C + 'px'; hl.style.top = o.y * this.C + 'px'; hl.style.width = this.C + 'px'; hl.style.height = this.C + 'px';
          pel.appendChild(hl); this.hl = hl; D.target = { key, merge: o }; return;
        }
      }
      // от внутреннего края: у сетки пиксельная рамка
      const cx = Math.round((gx - r.left - pel.clientLeft) / this.C), cy = Math.round((gy - r.top - pel.clientTop) / this.C);
      const src = this.m.panels[D.key];
      const ok = !P.locked && !(src.kind === 'slot' && src.keep) && (!P.accept || P.accept(D.it) === true) && fits(P.G, D.it, cx, cy, D.r, D.key === key ? D.it : null);
      const [w, h] = dims(D.it, D.r);
      const hl = document.createElement('div'); hl.className = 'ihl ' + (ok ? 'ok' : 'bad');
      hl.style.left = Math.max(0, cx) * this.C + 'px'; hl.style.top = Math.max(0, cy) * this.C + 'px'; hl.style.width = Math.min(w, P.G.w) * this.C + 'px'; hl.style.height = Math.min(h, P.G.h) * this.C + 'px';
      pel.appendChild(hl); this.hl = hl;
      D.target = ok ? { key, x: cx, y: cy } : null;
    } else if (P.kind === 'slot') {
      const ok = !P.locked && P.accept(D.it) === true && key !== D.key;
      pel.classList.add(ok ? 'hlok' : 'hlbad'); this.hlEl = pel;
      D.target = ok ? { key } : null;
    } else if (P.kind === 'sell') { pel.classList.add('hlok'); this.hlEl = pel; D.target = { key, sell: true }; }
  }
  clearHL() { if (this.hl) { this.hl.remove(); this.hl = null; } if (this.hlEl) { this.hlEl.classList.remove('hlok', 'hlbad'); this.hlEl = null; } }
  cancel() { const D = this.drag; if (!D) return; if (D.ghost) D.ghost.remove(); if (D.src) D.src.style.opacity = ''; this.clearHL(); this.drag = null; }
  up(e) {
    const D = this.drag; if (!D) return;
    if (!D.started) { this.drag = null; return; }
    const T = D.target; this.cancel();
    const cell = document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-hotbar]');
    if (cell && (canBind(D.key,D.it) || !(T && this.m.panels[T.key]?.kind === 'slot' && this.m.panels[T.key].accept(D.it) === true))) {
      this.snd(bindBar(cell,D.key,D.source || D.it,this.m.panels) ? 'drop' : 'deny');
      return;
    }
    if (!T) {
      if (D.split) { this.snd('deny'); return; }
      const src = this.m.panels[D.key], el = document.elementFromPoint(e.clientX, e.clientY);
      if (this.m.onDrop && !(el && el.closest('.invcol')) && !src.locked && !(src.kind === 'slot' && src.keep)) {
        this.take(D.it, D.key);
        if (this.m.onDrop(D.it, D.key)) { this.snd('drop'); this.render(); this.changed(); } else { this.putBack(D.it, D.key); this.snd('deny'); }
        return;
      }
      this.snd('deny'); return;
    }
    if (T.merge) {
      const o = T.merge, t = Math.min(stackOf(o) - cnt(o), cnt(D.it));
      o.n = cnt(o) + t;
      if (D.split) D.source.n = cnt(D.source) - t;
      else { D.it.n = cnt(D.it) - t; if (D.it.n <= 0) this.take(D.it, D.key); }
      this.snd('drop'); this.render(); this.changed(); return;
    }
    if (T.sell) { this.sellFrom(D.it, D.key); return; }
    if (this.moveTo(D.it, D.key, T.key, T.x, T.y, D.r)) { if (D.split) D.source.n = cnt(D.source) - D.split; this.snd('drop'); this.render(); this.changed(); } else this.snd('deny');
  }
  // ---------------------------------------------------------------- операции
  take(it, key) { const P = this.m.panels[key]; if (P.kind === 'grid') removeItem(P.G, it); else if (P.kind === 'slot') P.set(null); }
  moveTo(it, fromKey, toKey, x, y, r) {
    const A = this.m.panels[fromKey], B = this.m.panels[toKey]; if (!A || !B) return false;
    if (it.personal && toKey !== 'personal_'+it.gun && (!/^c\d$/.test(toKey) || fromKey==='cres' || B.get())) return false;
    if (it.g?.base && B.kind==='grid') return false;
    if (A.kind === 'slot' && A.keep && B.kind !== 'slot') return false;   // этот слот нельзя оставить пустым — только обмен
    if (B.kind === 'grid') {
      if (B.accept && B.accept(it) !== true) return false;
      if (x == null) { // автоукладка
        if (A.kind === 'grid' && A === B) return false;
        const save = { x: it.x, y: it.y, r: it.r };
        this.take(it, fromKey);
        if (autoPlace(B.G, it)) return true;
        Object.assign(it, save); this.putBack(it, fromKey); return false;
      }
      if (!fits(B.G, it, x, y, r, fromKey === toKey ? it : null)) return false;
      this.take(it, fromKey);
      it.x = x; it.y = y; it.r = r; B.G.items.push(it);
      return true;
    }
    if (B.kind === 'slot') {
      if (B.accept(it) !== true) return false;
      const cur = B.get();
      if (cur?.personal) return false;
      if (/^c\d$/.test(toKey) && A.kind === 'grid' && cnt(it)>1 && it.id !== 'ammo') {
        if (cur || !A.G.items.includes(it)) return false;
        B.set(consumeOne(A.G,it)); return true;
      }
      const save = { x: it.x, y: it.y, r: it.r };
      this.take(it, fromKey);
      if (cur && !(cur.g?.base && A.kind==='grid')) {
        // старое из слота — на место нового
        let placed = false;
        if (A.kind === 'grid') { if ((!A.accept || A.accept(cur) === true) && fits(A.G, cur, save.x, save.y, cur.r || 0, null)) { cur.x = save.x; cur.y = save.y; A.G.items.push(cur); placed = true; } else if ((!A.accept || A.accept(cur) === true) && autoPlace(A.G, cur)) placed = true; }
        else if (A.kind === 'slot') { if (A.accept(cur) === true) { A.set(cur); placed = true; } }
        if (!placed) { Object.assign(it, save); this.putBack(it, fromKey); return false; }
      }
      B.set(it);
      return true;
    }
    return false;
  }
  putBack(it, key) { const P = this.m.panels[key]; if (P.kind === 'grid') P.G.items.push(it); else P.set(it); }
  quickMove(it, key) {
    if (it.hid || !this.m.quick) return;
    const P = this.m.panels[key]; if (P.locked) return;
    const targets = this.m.quick(it, key) || [];
    for (const t of targets) { if (this.moveTo(it, key, t)) { this.snd('drop'); this.render(); this.changed(); return; } }
    this.snd('deny');
  }
  sellFrom(it, key) {
    if (!this.m.onSell || it.hid) return;
    const P = this.m.panels[key]; if (P.locked) return;
    if (this.m.onSell(it, key)) { this.take(it, key); this.snd('sell'); this.render(); this.changed(); } else this.snd('deny');
  }

}
