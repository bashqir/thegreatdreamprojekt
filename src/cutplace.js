// Место катсцены: депо, комната или уровень из редактора уровней, арена босса. Нужен редактору катсцен (cuted.js)
// и «Тесту в игре» (index.html?cut=ИМЯ, main.js). where: 'depot' | 'room:ЗОНА/ШАБЛОН' | 'boss:ID'.
import { W } from './state.js';
import { newRun, loadRoom, enterHideout } from './game.js';
import { ZONES, ZONE_IDS } from './zones.js';
import { BOSSES } from './bosses.js';
import { TPL } from './tpl.js';

export const bossZone = (id) => ZONE_IDS.find((z) => ZONES[z] && ZONES[z].boss === id) || 'town';
// все места для выбора в редакторе: [where, название]
export function cutPlaces() {
  const out = [['depot', 'Депо (Убежище)']];
  for (const [id, B] of Object.entries(BOSSES)) out.push(['boss:' + id, `Арена босса: ${B.nm}`]);
  for (const t of TPL.rooms) { if (['prefab', 'model', 'depot'].includes(t.zone)) continue; out.push([`room:${t.zone}/${t.name}`, `Комната: ${(ZONES[t.zone] && ZONES[t.zone].nm) || t.zone} / ${t.title || t.name}`]); }
  return out;
}
export const placeName = (where) => (cutPlaces().find((p) => p[0] === (where || 'depot')) || [0, where])[1];
// открыть место (вместо обычного начала игры). Вернёт false, если такого места нет.
// Рейд здесь — тестовый (W.test): гибель или выход только перезагружают страницу, рюкзак и склад не трогаются
export function openCutPlace(where = 'depot') {
  const w = String(where || 'depot');
  if (w.startsWith('boss:')) {
    const id = w.slice(5); if (!BOSSES[id]) return false;
    const zone = bossZone(id);
    newRun([zone, ...ZONE_IDS.filter((z) => z !== zone).slice(0, 4)]);
    const c = [...W.floor.cells.values()].find((x) => x.type === 'boss'); if (!c) return false;
    if (id === 'architect') c.final = true; else c.bossId = id;
    loadRoom(c, 2); W.test = { cut: true };
    return true;
  }
  if (w.startsWith('room:')) {
    const [zone, name] = w.slice(5).split('/'); if (!ZONES[zone] || !TPL.rooms.some((t) => t.zone === zone && t.name === name)) return false;
    W.test = { room: name, as: '' }; try { newRun([zone, ...ZONE_IDS.filter((z) => z !== zone).slice(0, 4)]); } finally { W.test = { cut: true }; }
    return true;
  }
  enterHideout({});
  return true;
}
