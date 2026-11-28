// Инвентарь с перетаскиванием: сетки, слоты, зона продажи. Общий для склада и рейда.
// R — повернуть при перетаскивании, двойной клик — использовать, ПКМ — быстро переложить, Shift+клик — продать (если есть скупщик).
import { dims, fits, removeItem, autoPlace, iconURL, itemName, itemPrice, itemColor, itemCat, CAT, CUR, KR, ITEMS, isGun, isImp, implantLine, IMPL_TIER, baseDims } from './loot.js';

const cellPx = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cell')) || 46;
const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const short = (s) => { const w = s.replace(/[«»"]/g, '').split(/\s+/); return (w[0].length > 9 ? w[0].slice(0, 8) + '.' : w[0]); };

let tipEl = null;
function tip() { if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'itip'; document.body.appendChild(tipEl); } return tipEl; }

export class Inv {
  // model: { panels: {key: {kind:'grid'|'slot'|'sell', el, G?, get?, set?, accept?, label?}}, onUse?, onSell?, quick?, info?, onChange?, sound? }
  constructor(model) {
    this.m = model; this.drag = null;
    this._move = (e) => this.move(e); this._up = (e) => this.up(e); this._key = (e) => this.key(e);
    addEventListener('pointermove', this._move); addEventListener('pointerup', this._up); addEventListener('keydown', this._key, true);
    this.render();
  }
  destroy() { removeEventListener('pointermove', this._move); removeEventListener('pointerup', this._up); removeEventListener('keydown', this._key, true); this.cancel(); this.hideTip(); this.dead = true; }
  snd(k) { if (this.m.sound) this.m.sound(k); }
  render() {
    const C = cellPx(); this.C = C;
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
    const img = document.createElement('img'); img.src = iconURL(it); img.draggable = false; img.className = 'iic';
    if (inSlot) { img.style.cssText = 'position:absolute;inset:6px;width:calc(100% - 12px);height:calc(100% - 12px);object-fit:contain'; }
    else if (it.r) { img.style.width = bw * C + 'px'; img.style.height = bh * C + 'px'; img.style.transform = `translateX(${h * C}px) rotate(90deg)`; img.style.transformOrigin = '0 0'; }
    else { img.style.width = bw * C + 'px'; img.style.height = bh * C + 'px'; }
    d.appendChild(img);
    const nm = document.createElement('div'); nm.className = 'inm'; nm.textContent = short(itemName(it)); d.appendChild(nm);
    if (isImp(it)) { const t = document.createElement('div'); t.className = 'ipr'; t.textContent = IMPL_TIER[it.im.tier]?.nm[0].toUpperCase(); t.style.color = itemColor(it); d.appendChild(t); }
    d.addEventListener('pointerdown', (e) => this.down(e, it, key));
    d.addEventListener('dblclick', (e) => { e.preventDefault(); if (this.m.onUse) { this.m.onUse(it, key); this.render(); this.changed(); } });
    d.addEventListener('contextmenu', (e) => { e.preventDefault(); this.quickMove(it, key); });
    d.addEventListener('pointerenter', (e) => this.showTip(it, e));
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
    const u = ITEMS[it.id]?.use; if (u) h += `<div class="iuse">${u.nm}${u.hp ? ` +${u.hp} HP` : ''}${u.ammo ? ` +${u.ammo} патр.` : ''}${u.bomb ? ' +1 граната' : ''}</div>`;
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
    this.drag = { it, key, r: it.r || 0, offX: e.clientX - r.left, offY: e.clientY - r.top, sx: e.clientX, sy: e.clientY, started: false, src: e.currentTarget, inSlot: P.kind === 'slot' };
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
    if (!pel) return;
    const key = pel.dataset.ipanel, P = this.m.panels[key]; if (!P) return;
    if (P.kind === 'grid') {
      const r = pel.getBoundingClientRect();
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
    if (!T) { this.snd('deny'); return; }
    if (T.sell) { this.sellFrom(D.it, D.key); return; }
    if (this.moveTo(D.it, D.key, T.key, T.x, T.y, D.r)) { this.snd('drop'); this.render(); this.changed(); } else this.snd('deny');
  }
  // ---------------------------------------------------------------- операции
  take(it, key) { const P = this.m.panels[key]; if (P.kind === 'grid') removeItem(P.G, it); else if (P.kind === 'slot') P.set(null); }
  moveTo(it, fromKey, toKey, x, y, r) {
    const A = this.m.panels[fromKey], B = this.m.panels[toKey]; if (!A || !B) return false;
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
      const save = { x: it.x, y: it.y, r: it.r };
      this.take(it, fromKey);
      if (cur) {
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
  // обыск: предметы проявляются по одному
  reveal(G, onEach) {
    const hidden = G.items.filter((i) => i.hid).sort((a, b) => a.y - b.y || a.x - b.x);
    let k = 0;
    const step = () => {
      if (this.dead) return;
      const it = hidden[k++]; if (!it) return;
      it.hid = false; this.render(); if (onEach) onEach(it);
      setTimeout(step, 170 + Math.min(330, itemPrice(it) / 8));
    };
    if (hidden.length) setTimeout(step, 220);
    return hidden.length;
  }
}
