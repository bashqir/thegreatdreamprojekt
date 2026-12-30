// Панель осмотра предмета (решение автора 2026-11-30): наводишь мышь на вещь в инвентаре, в окне крутится её 3D модель,
// ниже название, ещё ниже описание. Заменяет всплывающую подсказку. Один рендерер на все панели (склад, инвентарь рейда):
// его холст переезжает в ту панель, где сейчас показан предмет. Рендер мелкий (RES) и растягивается с пикселизацией, как иконки.
import * as THREE from 'three';
import { itemModel, itemName, itemColor, itemCat, itemPrice, CAT, ITEMS, KR, isGun, isImp, isMod, MOD_RR, implantLine, IMPL_TIER } from './loot.js';
import { AFFIXES, DEFECTS, RARITY, GUNS, HEAVY_FIRE, MEDIUM_PERKS, gunRank } from './weapons.js';
import { W } from './state.js';
import { freshLine } from './fresh.js';

const RES = 128;                 // пикселей рендера по стороне окна
const SPIN = 0.7, PITCH = 0.32;  // скорость вращения (рад/с) и наклон камеры
const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

let R = null;
function rig() {
  if (R) return R;
  const cv = document.createElement('canvas'); cv.width = cv.height = RES; cv.className = 'ivcv';
  const r = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: false });
  r.setPixelRatio(1); r.setSize(RES, RES, false); r.outputColorSpace = THREE.SRGBColorSpace; r.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff4e8, 0x3a3a44, 2.4));
  const d = new THREE.DirectionalLight(0xffffff, 2.6); d.position.set(1.2, 2, 2.5); scene.add(d);
  const cam = new THREE.PerspectiveCamera(28, 1, 0.01, 100);
  R = { cv, r, scene, cam, cur: null, a: 0, t: 0, run: false };
  return R;
}
// модели кэшируются по виду вещи: ствол по типу, имплант по редкости, остальное по id
const models = new Map();
const keyOf = (it) => (isGun(it) ? 'g:' + it.gun : isImp(it) ? 'm:' + it.im.tier + ':' + it.im.stat : 'i:' + it.id);
function modelOf(it) {
  const k = keyOf(it); if (models.has(k)) return models.get(k);
  let m = null;
  try {
    const { obj } = itemModel(it);
    const pivot = new THREE.Group(), inner = new THREE.Group(); inner.add(obj); pivot.add(inner);
    const box = new THREE.Box3().setFromObject(inner), c = box.getCenter(new THREE.Vector3());
    inner.position.sub(c);
    m = { pivot, r: Math.max(0.02, box.getSize(new THREE.Vector3()).length() / 2) };
  } catch (e) { console.warn('inspect', k, e); }
  models.set(k, m); return m;
}
function loop(now) {
  if (!R.run) return;
  if (!R.cv.isConnected) { R.run = false; return; }
  // экран склада или инвентаря закрыт, а холст остался в нём — не рисовать: иначе второй WebGL весь рейд рисовал невидимую модель
  const sc = R.cv.closest('.scr');
  if ((sc && !sc.classList.contains('on')) || R.cv.closest('.inspop:not(.on)') || !R.cur) { R.run = false; return; }
  if (R.t && now - R.t < 32) { requestAnimationFrame(loop); return; }
  const dt = Math.min(0.1, (now - (R.t || now)) / 1000); R.t = now;
  if (R.cur) { R.a += dt * SPIN; R.cur.pivot.rotation.y = R.a; }
  R.r.render(R.scene, R.cam);
  requestAnimationFrame(loop);
}
let pendingModel = 0;
function preview(view, it) {
  clearTimeout(pendingModel);
  if (!it) { if (R) { R.cv.remove(); setModel(null); } return; }
  const key = keyOf(it);
  if (R && R.cv.parentNode === view && R.cur && R.cur === models.get(key) && R.run) return;
  if (R) R.cv.remove();
  // Текст виден сразу. Быстро пройденные курсором модели не создаём.
  const show = () => {
    if (!view.isConnected || !view.closest('.scr.on')) return;
    view.appendChild(rig().cv); setModel(it);
  };
  if (models.has(key)) show(); else pendingModel = setTimeout(show, 65);
}
function setModel(it) {
  const S = rig();
  if (S.cur) S.scene.remove(S.cur.pivot);
  S.cur = it ? modelOf(it) : null;
  if (S.cur) {
    S.scene.add(S.cur.pivot);
    const dist = S.cur.r / Math.sin(THREE.MathUtils.degToRad(S.cam.fov / 2)) * 1.05;
    S.cam.position.set(0, Math.sin(PITCH) * dist, Math.cos(PITCH) * dist); S.cam.lookAt(0, 0, 0);
    S.cam.near = dist / 50; S.cam.far = dist * 4; S.cam.updateProjectionMatrix();
    S.a = isGun(it) ? 0.25 : 0.6;
  }
  if (S.cur && !S.run) { S.run = true; S.t = 0; requestAnimationFrame(loop); }
}
// описание: что это, что делает, характеристики, цена. ITEMS[id].ds — свой текст автора, если появится
function describe(it, extra) {
  const out = [];
  const cat = CAT[itemCat(it)]?.nm; if (cat) out.push(`<div class="ik">${cat}</div>`);
  if (isImp(it)) out.push(`<div>${implantLine(it.im)} · ${IMPL_TIER[it.im.tier]?.nm || ''}</div>`);
  if (isMod(it)) out.push(`<div class="it">${RARITY[MOD_RR[it.af]]?.nm || ''}</div><div class="iu">${AFFIXES[it.af]?.ds || ''}</div>`);
  if (ITEMS[it.id]?.stack) out.push(`<div>${it.n ?? (it.id === 'ammo' ? 40 : 1)} из ${ITEMS[it.id].stack}</div>`);   // стак (патроны, ammo.js)
  const u = ITEMS[it.id]?.use;
  // свежий напиток из бара: трейт и усиленное действие (fresh.js)
  if (u && it.fresh) out.push(`<div class="it">Свежий</div><div class="iu">${u.nm}: ${freshLine(it.id, u)}</div>`);
  else if (u) out.push(`<div class="iu">${u.nm}${u.hp ? ` +${u.hp} HP` : ''}${u.ammo ? ` +${u.ammo} патр.` : ''}${u.bomb ? ' +1 граната' : ''}${u.spd ? ` +ускорение ${u.t || 6} с` : ''}</div>`);
  if (extra) out.push(extra);
  if (isGun(it)) {
    const expert = gunRank(W.player?.stats,it.gun) === 3;
    const m = it.mods || {}, tags = [...(m.affixes || []).map((a) => a==='akimbo' && !expert ? 'Акимбо (???)' : AFFIXES[a]?.nm), ...(m.defects || []).map((d) => DEFECTS[d]?.nm)].filter(Boolean);
    const bonus = HEAVY_FIRE[it.gun]?.ds || MEDIUM_PERKS[it.gun];
    if (expert && bonus) out.push(`<div class="iu">${bonus}</div>`);
    if (tags.length) out.push(`<div class="it">${tags.join(', ')}</div>`);
  }
  const ds = it.accessNote ? String(it.accessNote).replaceAll('&','&amp;').replaceAll('<','&lt;').split(' / ').join('<br>') :
    it.cardId ? 'Одно использование. Подходит только к считывателю с тем же номером.' :
    isGun(it) ? GUNS[it.gun]?.ds : ITEMS[it.id]?.ds; if (ds) out.push(`<div class="ix">${ds}</div>`);
  out.push(`<div class="ip">≈ ${fmt(itemPrice(it))}${KR}</div>`);
  return out.join('');
}

// панель в контейнере host: окно с моделью, название, описание
export function inspectPanel(host) {
  const el = document.createElement('div'); el.className = 'insp';
  el.innerHTML = '<div class="iv pfc"></div><div class="itx"><div class="in"></div><div class="id"></div></div>';
  if (host) host.appendChild(el);
  const view = el.querySelector('.iv'), nm = el.querySelector('.in'), ds = el.querySelector('.id');
  return {
    el,
    // o (прилавок, рецепты): name и col — своё название, bare — только extra без описания вещи, noPrice — без строки цены
    show(it, extra = '', o = {}) {
      if (el.classList.contains('skill-preview')) {
        el.classList.remove('skill-preview');
        view.querySelector('.skill-icon')?.remove();
      }
      if (o.skillIcon) {
        const icon = o.skillIcon.cloneNode(false);
        icon.className = 'skill-icon';
        el.classList.add('skill-preview');
        view.appendChild(icon);
      }
      if (!it || it.hid) { nm.textContent = o.name || ''; nm.style.color = ''; ds.innerHTML = o.name ? extra : ''; preview(view, null); return; }
      preview(view, it);
      nm.textContent = o.name || itemName(it); nm.style.color = o.col || itemColor(it);
      let h = o.bare ? extra : describe(it, extra);
      if (o.noPrice) h = h.replace(/<div class="ip">[^]*?<\/div>$/, '');
      ds.innerHTML = h;
    },
  };
}
