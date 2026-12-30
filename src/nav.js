// Система навигации (модуль Убежища, id 'drezina'): куда поезд может довезти Санко и куда из зоны можно уйти дальше пешком.
// Дороги — LINKS в zones.js (только «вперёд», от метро наружу; правятся и в редакторе уровней, вкладка «Переходы»).
// Точки высадки — STATIONS ниже. Ехать можно туда, где точка уже открыта и хватает уровня модуля.
// Точка высадки — место в зоне (комната типа «Точка высадки», 'point'): на этаже её зоны она есть всегда, кроме метро.
// Чтобы поезд туда возил, надо найти это место и решить его дилемму (автор 2026-12-02): бой, мини-задание или верный
// разговор. trial: { kind: 'fight', boss } — мини-босс прямо в комнате (сдаётся на 10% здоровья); kind: 'story' — решается
// сюжетом (действие point:ID в разговоре или правиле, редактор сюжета). Без trial точка открыта, как только Санко туда зашла.
// Приехала поездом — стартует в этой комнате; оттуда служебный ход сразу к боссу или этаж пешком; уехать — только через босса.
// Метро открыто с начала.
// Глубина зоны — сколько дорог от метро (метро 1). Сложность зоны (W.run.zoneIdx) — по глубине: высадка дальше — сразу жарче.
// Зона, из которой дальше дорог нет, — конец дороги: там финальный босс и только эвакуация.
import { ZONES, LINKS } from './zones.js';
import { modLv } from './hideout.js';

// nm/sub клуба и автомастерской — от автора; остальные названия — черновики (docs/navigation.md)
export const STATIONS = [
  { id: 'metro', zone: 'metro', lv: 1, open: true, nm: 'Станции метро', tt: 'соседняя станция', sub: 'состав идёт по линии до соседней станции' },   // tt — подпись в катсцене выезда
  // Клуб INSOMNIA (название автора 2026-12-02) — пристанище Свободных и Азимовых; дилемма — бой со Свободным мини-боссом (bosses.js club_free)
  // mus — своя подборка саундтрека в комнате точки (ost.js): у Клуба Sewerslvt «Cyberia lyr2»
  { id: 'club', zone: 'town', lv: 2, nm: 'INSOMNIA', sub: 'высадка у клуба в Мегаполисе', sign: 'INSOMNIA', mus: 'club', trial: { kind: 'fight', boss: 'club_free' } },
  { id: 'garage', zone: 'highway', lv: 2, nm: 'Автомастерская', sub: 'высадка у автомастерской на шоссе' },
  { id: 'portal', zone: 'forest', lv: 3, nm: 'Старый тоннель', sub: 'заросший выход тоннеля в лесу' },
  { id: 'delovaya', zone: 'office', lv: 3, nm: 'Подземная парковка', sub: 'паркинг B1 бизнес-центра', trial: { kind: 'parking' } },
  { id: 'pit', zone: 'construction', lv: 3, nm: 'Котлован новой станции', sub: 'недостроенная станция под стройкой' },
];
export const STATION = Object.fromEntries(STATIONS.map((s) => [s.id, s]));
export const HOME = 'metro';   // корень дорог
// Порядок высадок сохраняется независимо от порядка ключей ZONES.
export const SHORT = Object.fromEntries(
  ['metro','town','highway','mall','forest','bunker','office','construction','skyscraper','port'].map(id=>[id,ZONES[id].nm])
);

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

// состояние в мете рейдов (hood_meta_v1): m.nav = { open: [id найденных точек], won: [id точек с решённой дилеммой], last }
export function navState(m) {
  // первый раз — зоны из прошлых рейдов (история маршрутов) считаются найденными
  if (!m.nav) { m.nav = { open: [], last: HOME }; for (const h of m.history || []) for (const z of h.z || []) for (const s of STATIONS) if (s.zone === z && !m.nav.open.includes(s.id)) m.nav.open.push(s.id); }
  const n = m.nav;
  n.open ||= []; n.won ||= [];
  // Старый доступ к Деловой переносится один раз. Новая отметка о посещении
  // парковки без оплаты больше не считается разрешением на высадку.
  if (!n.parkingMeter) {
    if (n.open.includes('delovaya') && !n.won.includes('delovaya')) n.won.push('delovaya');
    n.parkingMeter = true;
  }
  for (const s of STATIONS) if (s.open && !n.open.includes(s.id)) n.open.push(s.id);
  return n;
}
export const parkingFee = run => 250 * Math.max(0,run.route.length-1);
export const navLv = (m) => modLv(m, 'drezina');
// дилемма точки решена (или её нет)
export const trialDone = (m, s) => !s.trial || navState(m).won.includes(s.id);
// можно ли ехать к точке: найдена, дилемма решена и хватает уровня модуля. { ok, open, won, lvOk }
export function stationState(m, s) {
  const open = navState(m).open.includes(s.id), won = trialDone(m, s), lvOk = navLv(m) >= s.lv;
  return { ok: open && won && lvOk, open, won, lvOk };
}
// точка высадки зоны, у которой в рейде есть своя комната (метро — сама линия, комнаты нет)
export const pointOf = (zid) => STATIONS.find((s) => s.zone === zid && !s.open) || null;
// Санко нашла место (зашла в комнату точки) — true, если только что
export function findPoint(m, s) {
  const n = navState(m); if (n.open.includes(s.id)) return false;
  n.open.push(s.id); return true;
}
// дилемма решена: точка найдена и открыта для поезда — true, если только что
export function winPoint(m, s) {
  const n = navState(m); findPoint(m, s);
  if (n.won.includes(s.id)) return false;
  n.won.push(s.id); return true;
}
