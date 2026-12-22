// Контекстные подсказки управления в меню (решение автора 2026-11-30): строка внизу экрана, клавиши нарисованы клавишами,
// кнопки мыши — пиксельной мышкой с подсвеченной кнопкой (pixui.js: --f-mousel / --f-mouser / --f-mousem).
// setHints([[['Tab'], 'назад'], [['m:l', '×2'], 'использовать'], [['Shift', 'm:l'], 'быстро продать']]) — показать, setHints(null) — убрать.
// Токены: 'm:l' / 'm:r' / 'm:m' — левая, правая, колесо мыши; '×2' и подобное — подпись к кнопке; остальное — клавиша.
const el = document.createElement('div'); el.id = 'khints'; document.body.appendChild(el);
let cur = '';
const tok = (k) => (k.startsWith('m:') ? `<i class="kmouse ${k.slice(2)}"></i>` : /^[×x]\d$/.test(k) ? `<small>${k}</small>` : `<kbd>${k}</kbd>`);
export function setHints(list) {
  const html = list && list.length ? list.map(([keys, txt]) => `<span class="kh">${keys.map(tok).join('<b>+</b>').replace(/<b>\+<\/b><small>/g, '<small>')}<span>${txt}</span></span>`).join('') : '';
  if (html === cur) return; cur = html;
  el.innerHTML = html; el.style.display = html ? 'flex' : 'none';
}
// готовые наборы для меню
export const HINT = {
  back: [['Tab'], 'назад'],
  close: [['Tab'], 'закрыть'],
  resume: [['Tab'], 'продолжить'],
  drag: [['m:l'], 'перетащить'],
  quick: [['m:r'], 'быстро переложить'],
  rotate: [['R'], 'повернуть'],
  use: [['m:l', '×2'], 'использовать'],
  sell: [['Shift', 'm:l'], 'быстро продать'],
  buy: [['m:l'], 'купить'],
  pick: [['m:l'], 'выбрать'],
};
