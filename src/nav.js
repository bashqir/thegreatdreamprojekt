// Система навигации (модуль Убежища, id 'drezina'): куда поезд может довезти Санко и куда из зоны можно уйти дальше пешком.
// Дороги — LINKS в zones.js (только «вперёд», от метро наружу; правятся и в редакторе уровней, вкладка «Переходы»).
// Точки высадки — STATIONS ниже. Ехать можно туда, где точка уже открыта и хватает уровня модуля.
// Точка открывается, когда Санко впервые доходит до её зоны в рейде (пешком, через выходы у босса); метро открыто с начала.
// Глубина зоны — сколько дорог от метро (метро 1). Сложность зоны (W.run.zoneIdx) — по глубине: высадка дальше — сразу жарче.
// Зона, из которой дальше дорог нет, — конец дороги: там финальный босс и только эвакуация.
import { ZONES, LINKS } from './zones.js';
import { modLv } from './hideout.js';

// nm/sub клуба и автомастерской — от автора; остальные названия — черновики (docs/navigation.md)
export const STATIONS = [
  { id: 'metro', zone: 'metro', lv: 1, open: true, nm: 'Станции метро', tt: 'соседняя станция', sub: 'состав идёт по линии до соседней станции' },   // tt — подпись в катсцене выезда
  { id: 'club', zone: 'town', lv: 2, nm: 'Клуб', sub: 'высадка у клуба в Городе' },
  { id: 'garage', zone: 'highway', lv: 2, nm: 'Автомастерская', sub: 'высадка у автомастерской на шоссе' },
  { id: 'portal', zone: 'forest', lv: 3, nm: 'Старый тоннель', sub: 'заросший выход тоннеля в лесу' },
  { id: 'delovaya', zone: 'office', lv: 3, nm: 'Станция «Деловая»', sub: 'под бизнес-центром' },
  { id: 'pit', zone: 'construction', lv: 3, nm: 'Котлован новой станции', sub: 'недостроенная станция под стройкой' },
];
export const STATION = Object.fromEntries(STATIONS.map((s) => [s.id, s]));
export const HOME = 'metro';   // корень дорог
// короткие названия зон и цвет карточки — для экрана навигации
export const SHORT = { metro: 'Метро', town: 'Город', highway: 'Шоссе', mall: 'ТЦ', forest: 'Лес', bunker: 'Бункер', office: 'Офисы', construction: 'Стройка', skyscraper: 'Небоскрёбы', port: 'Порт' };
export const TINT = { metro: '#6ab04a', town: '#c84a3a', highway: '#4a9ad0', mall: '#d86aa0', forest: '#5a8a3a', bunker: '#9a6a3a', office: '#d0c04a', construction: '#d8862a', skyscraper: '#8a9aaa', port: '#3a8ab0' };
// экран навигации по уровню модуля: 1 — одна кнопка «В РЕЙД» (к метро), 2 — карточки 2×2, 3 — 2×4 (свободные клетки — под будущие точки)
export const GRID = { 1: 0, 2: 4, 3: 8 };

// глубина от метро по дорогам (обход в ширину); зоны, куда дорог нет, — без глубины
export function depthOf() {
  const D = { [HOME]: 1 }, q = [HOME];
  while (q.length) { const a = q.shift(); for (const b of Object.keys(LINKS[a] || {})) if (ZONES[b] && !ZONES[b].hub && D[b] == null) { D[b] = D[a] + 1; q.push(b); } }
  return D;
}
// куда из зоны можно уйти дальше (без уже пройденных в этом рейде)
export const nextZones = (zid, visited = []) => Object.keys(LINKS[zid] || {}).filter((z) => ZONES[z] && !ZONES[z].hub && z !== zid && !visited.includes(z));
export const isEndZone = (zid, visited = []) => !nextZones(zid, visited).length;
// все дороги, по которым можно пройти от зоны: { nodes, edges }
export function roadsFrom(zid) {
  const nodes = [zid], edges = [];
  for (let i = 0; i < nodes.length; i++) for (const b of nextZones(nodes[i])) { edges.push([nodes[i], b]); if (!nodes.includes(b)) nodes.push(b); }
  return { nodes, edges };
}
// дороги от зоны слоями: [[зона], [соседи], [следующие]…] — для подписи на экране маршрута
export function roadLayers(zid) {
  const L = [[zid]], seen = new Set([zid]);
  for (;;) { const nx = []; for (const a of L[L.length - 1]) for (const b of nextZones(a)) if (!seen.has(b)) { seen.add(b); nx.push(b); } if (!nx.length) return L; L.push(nx); }
}

// состояние в мете рейдов (hood_meta_v1): m.nav = { open: [id точек], last: id последней выбранной }
export function navState(m) {
  // первый раз — зоны из прошлых рейдов (история маршрутов) считаются найденными
  if (!m.nav) { m.nav = { open: [], last: HOME }; for (const h of m.history || []) for (const z of h.z || []) for (const s of STATIONS) if (s.zone === z && !m.nav.open.includes(s.id)) m.nav.open.push(s.id); }
  const n = m.nav;
  n.open ||= [];
  for (const s of STATIONS) if (s.open && !n.open.includes(s.id)) n.open.push(s.id);
  return n;
}
export const navLv = (m) => modLv(m, 'drezina');
// можно ли ехать к точке: { ok, open, lvOk }
export function stationState(m, s) {
  const open = navState(m).open.includes(s.id), lvOk = navLv(m) >= s.lv;
  return { ok: open && lvOk, open, lvOk };
}
// Санко дошла до зоны — открыть её точки высадки; вернуть только что открытые
export function discover(m, zid) {
  const n = navState(m), got = [];
  for (const s of STATIONS) if (s.zone === zid && !n.open.includes(s.id)) { n.open.push(s.id); got.push(s); }
  return got;
}
