// 10 зон и дороги между ними. Куда можно уехать и уйти — Система навигации (nav.js).
// Дороги — только там, где их можно объяснить: из леса есть люк в бункер, но не дверь в офис.

export const ZONES = {
  forest: {
    nm: 'Лес', sub: 'лесные тропы, реки, водопады', outdoor: true,
    fog: 0x2a3328, fogNear: 8, fogFar: 46, sky: 0x3a4438, sun: 0x9fb090, sunI: 1.1, amb: 0x56604c, ambI: 1.15,
    floor: 'forest_floor', floorAlt: ['grass', 'dirt', 'mud'], wall: 'pine', edge: 'treeline', ceil: null,
    surf: 'grass', acoustics: { size: 1, decay: 1.4, wet: 0.12, damp: 3000 },
    // музыки в Лесу нет (решение автора) — ветер, птицы и тихий эмбиент-пэд (ля минор, «дышит»)
    amb_: { layers: [{ kind: 'noise', f: 500, v: 0.05, lfo: 0.08, lfoAmt: 300 }, { kind: 'noise', f: 2400, ft: 'bandpass', q: 0.4, v: 0.015 }, { kind: 'pad', notes: [55, 82.41, 110, 130.81, 164.81], v: 0.05, f: 620, lfo: 0.035, detune: 6 }], events: ['bird', 'bird', 'crow', 'bird', 'creak', 'bark', 'wind'], gap: [1.5, 6] },
    music: { bpm: 84, root: 55, scale: [0, 3, 5, 7, 10], bass: [0, null, null, 0, null, null, 3, null, 0, null, null, 0, null, 5, null, null], lead: [null, null, 7, null, 5, null, null, null, 3, null, null, null, null, null, 2, null], kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1], prog: [0, -2, 3, -4], leadWave: 'triangle' },
    enemies: ['Splice', 'Splice', 'Hush', 'Relay', 'hound', 'hound', 'drone', 'Bastion'], boss: 'leshy',
    exitSign: 'ЛЕСНАЯ ТРОПА',
  },
  town: {
    nm: 'Улицы Мегаполиса', sub: 'жилые кварталы, переулки, магазины', outdoor: true,
    fog: 0x3a3632, fogNear: 10, fogFar: 52, sky: 0x4a4640, sun: 0xc0a888, sunI: 1.0, amb: 0x6a625a, ambI: 1.1,
    floor: 'asphalt', floorAlt: ['dirt', 'concrete'], wall: 'brick', edge: 'facade', ceil: null,
    surf: 'concrete', acoustics: { size: 1, decay: 1.8, wet: 0.2, damp: 4000 },
    amb_: { layers: [{ kind: 'noise', f: 400, v: 0.06, lfo: 0.05, lfoAmt: 250 }], events: ['bark', 'crow', 'creak', 'clank', 'wind', 'bark'], gap: [2, 7] },
    music: { bpm: 92, root: 49, scale: [0, 2, 3, 7, 8], bass: [0, null, 0, null, null, 0, null, 7, 0, null, 0, null, null, 3, null, null], lead: [null, null, null, 3, null, 2, null, 0, null, null, null, null, 7, null, null, null], kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], prog: [0, 0, -4, -2] },
    enemies: ['Relay', 'Warden', 'Splice', 'Siren', 'Hush', 'hound', 'drone', 'Bastion', 'Granit'], boss: 'cityWing',
    exitSign: 'ГОРОД',
  },
  construction: {
    nm: 'Стройплощадка', sub: 'каркасы, леса, бытовки', outdoor: true,
    fog: 0x48443a, fogNear: 10, fogFar: 55, sky: 0x5a564a, sun: 0xd8c098, sunI: 1.15, amb: 0x6e665a, ambI: 1.1,
    floor: 'dirt', floorAlt: ['concrete', 'sand'], wall: 'concrete', edge: 'fence', ceil: null,
    surf: 'gravel', acoustics: { size: 1, decay: 1.6, wet: 0.18, damp: 4500 },
    amb_: { layers: [{ kind: 'noise', f: 600, v: 0.07, lfo: 0.06, lfoAmt: 400 }], events: ['clank', 'hammer', 'creak', 'wind', 'clank'], gap: [2, 6] },
    music: { bpm: 104, root: 46, scale: [0, 1, 5, 7, 8], bass: [0, 0, null, 0, null, 0, 1, null, 0, 0, null, 0, null, 5, null, 1], lead: [null, null, null, null, 7, null, 8, null, null, null, null, null, 5, null, null, null], kick: [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], prog: [0, 1, 0, -2] },
    enemies: ['Relay', 'Warden', 'Siren', 'Siren', 'Splice', 'drone', 'turret', 'Bastion', 'Granit'], boss: 'colossus',
    exitSign: 'СТРОЙКА',
  },
  bunker: {
    nm: 'Подземный бункер', sub: 'гермодвери, казармы, генераторы', outdoor: false,
    fog: 0x141812, fogNear: 5, fogFar: 30, sky: 0x000000, sun: 0x000000, sunI: 0, amb: 0x3a4236, ambI: 0.75, ceilH: 3.0,
    floor: 'concrete_dark', floorAlt: ['metal', 'concrete'], wall: 'concrete', edge: 'wall', ceil: 'concrete_dark', lampCol: 0xd8e8b0,
    surf: 'concrete', acoustics: { size: 0.5, decay: 2.2, wet: 0.45, damp: 3500 },
    amb_: { layers: [{ kind: 'hum', partials: [[50, 0.3], [100, 0.15], [150, 0.06]], v: 0.12 }, { kind: 'noise', f: 300, v: 0.05 }], events: ['drip', 'drip', 'clank', 'creak', 'drip'], gap: [1, 4] },
    music: { bpm: 78, root: 41, scale: [0, 1, 3, 6, 7], bass: [0, null, null, null, 0, null, null, 1, 0, null, null, null, 0, null, 6, null], lead: [null, null, null, null, null, null, 6, null, null, null, null, null, null, null, 7, null], kick: [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], prog: [0, 0, 1, -1] },
    enemies: ['Relay', 'Warden', 'Warden', 'Hush', 'Splice', 'turret', 'drone', 'Bastion', 'Granit'], boss: 'necro',
    exitSign: 'ГЕРМОДВЕРЬ',
  },
  office: {
    nm: 'Офисное здание', sub: 'опенспейсы, переговорки, серверные', outdoor: false,
    fog: 0x22241f, fogNear: 6, fogFar: 34, sky: 0x000000, sun: 0, sunI: 0, amb: 0x5a5c52, ambI: 0.85, ceilH: 3.0,
    floor: 'carpet', floorAlt: ['linoleum', 'tiles_floor'], wall: 'office_wall', edge: 'wall', ceil: 'office_ceiling', lampCol: 0xe8f0e0,
    surf: 'carpet', acoustics: { size: 0.35, decay: 0.8, wet: 0.22, damp: 5000 },
    amb_: { layers: [{ kind: 'hum', partials: [[60, 0.2], [120, 0.18], [180, 0.05]], v: 0.08 }, { kind: 'noise', f: 5000, ft: 'highpass', v: 0.006 }], events: ['creak', 'clank', 'drip'], gap: [3, 9] },
    music: { bpm: 96, root: 52, scale: [0, 2, 3, 7, 9], bass: [0, null, 7, null, 0, null, 7, null, 3, null, 10, null, 3, null, 10, null].map((v) => v), lead: [0, null, 2, null, 3, null, null, null, 2, null, 0, null, null, null, null, null], kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], prog: [0, -3, -5, -2], leadWave: 'square' },
    enemies: ['Relay', 'Relay', 'Siren', 'Hush', 'Warden', 'turret', 'drone', 'Bastion'], boss: 'overseer',
    exitSign: 'БИЗНЕС-ЦЕНТР',
  },
  skyscraper: {
    nm: 'Остовы Старого мира', sub: 'высотки до Трагедии, пролёты между башнями', outdoor: true, highrise: true,
    fog: 0x5a6068, fogNear: 12, fogFar: 70, sky: 0x6a7078, sun: 0xd8d0c0, sunI: 1.25, amb: 0x707680, ambI: 1.15, ceilH: 3.6,
    floor: 'concrete', floorAlt: ['carpet', 'tiles_floor', 'rubble'], wall: 'concrete', edge: 'ruin', ceil: 'concrete_dark',
    surf: 'concrete', acoustics: { size: 1, decay: 1.2, wet: 0.12, damp: 6000 },
    amb_: { layers: [{ kind: 'noise', f: 700, v: 0.14, lfo: 0.09, lfoAmt: 500 }, { kind: 'noise', f: 2200, ft: 'bandpass', q: 3, v: 0.03, lfo: 0.13, lfoAmt: 900 }], events: ['creak', 'wind', 'clank', 'crow'], gap: [2, 6] },
    music: { bpm: 100, root: 44, scale: [0, 2, 3, 5, 7, 8, 10], bass: [0, null, null, 0, 7, null, 0, null, 0, null, null, 0, 10, null, 8, null], lead: [null, null, 7, null, null, 8, null, 7, null, null, 5, null, 3, null, null, null], kick: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], prog: [0, -4, -2, -5] },
    enemies: ['Relay', 'Hush', 'Hush', 'Splice', 'Warden', 'drone', 'drone', 'Bastion'], boss: 'artil',
    exitSign: 'ЛИФТОВАЯ ШАХТА',
  },
  metro: {
    nm: 'Метрополитен', sub: 'платформы, тоннели, вестибюли', outdoor: false,
    fog: 0x121418, fogNear: 6, fogFar: 36, sky: 0, sun: 0, sunI: 0, amb: 0x3a4048, ambI: 0.7, ceilH: 4.6,
    floor: 'marble', floorAlt: ['tiles_floor', 'concrete_dark'], wall: 'tiles_blue', edge: 'wall', ceil: 'plaster', lampCol: 0xf0e0b8,
    surf: 'tile', acoustics: { size: 1, decay: 3.2, wet: 0.5, damp: 3000 },
    amb_: { layers: [{ kind: 'noise', f: 120, v: 0.12 }, { kind: 'hum', partials: [[42, 0.3], [84, 0.1]], v: 0.08 }], events: ['drip', 'train', 'creak', 'drip', 'clank'], gap: [2, 8] },
    music: { bpm: 88, root: 43, scale: [0, 1, 3, 5, 7, 8, 11], bass: [0, null, null, null, 0, null, 1, null, 0, null, null, null, 0, null, 11, null], lead: [null, null, null, 7, null, null, 8, null, null, null, null, 7, null, 5, null, null], kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], prog: [0, 1, 0, -1] },
    enemies: ['Relay', 'Splice', 'Splice', 'Siren', 'Siren', 'Hush', 'hound'], boss: 'guardian',
    exitSign: 'МЕТРО',
  },
  highway: {
    nm: 'Шоссе', sub: 'развязки, эстакады, автомастерские', outdoor: true, linear: true,   // этаж — линия вперёд-назад, два перекрёстка
    fog: 0x4c4a48, fogNear: 14, fogFar: 70, sky: 0x5c5a56, sun: 0xd0b890, sunI: 1.2, amb: 0x6a6660, ambI: 1.1,
    floor: 'asphalt', floorAlt: ['asphalt'], wall: 'concrete', edge: 'barrier', ceil: null,
    surf: 'concrete', acoustics: { size: 1, decay: 1.2, wet: 0.08, damp: 4000 },
    amb_: { layers: [{ kind: 'noise', f: 350, v: 0.08, lfo: 0.04, lfoAmt: 200 }], events: ['wind', 'car', 'crow', 'thunder', 'creak'], gap: [3, 9] },
    music: { bpm: 112, root: 49, scale: [0, 3, 5, 7, 10], bass: [0, null, 0, 0, null, 0, null, 3, 0, null, 0, 0, null, 5, null, 3], lead: [null, null, null, null, 7, null, null, 10, null, null, null, null, 7, null, 5, null], kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], prog: [0, -2, -4, -2] },
    enemies: ['Relay', 'Warden', 'Warden', 'Hush', 'hound', 'drone', 'turret', 'Bastion', 'Granit'], boss: 'exec',
    exitSign: 'ТРАССА М-11',
  },
  port: {
    nm: 'Морской порт', sub: 'контейнеры, краны, пирсы', outdoor: true,
    fog: 0x3e4a52, fogNear: 10, fogFar: 60, sky: 0x4c5a64, sun: 0xb8c0c8, sunI: 1.1, amb: 0x5c6870, ambI: 1.15,
    floor: 'concrete', floorAlt: ['asphalt', 'sand'], wall: 'corrugated', edge: 'containers', ceil: null,
    surf: 'concrete', acoustics: { size: 1, decay: 1.5, wet: 0.15, damp: 4000 },
    amb_: { layers: [{ kind: 'noise', f: 300, v: 0.1, lfo: 0.11, lfoAmt: 250 }], events: ['gull', 'wave', 'gull', 'foghorn', 'creak', 'clank', 'wave'], gap: [1.5, 6] },
    music: { bpm: 90, root: 46, scale: [0, 2, 3, 7, 8], bass: [0, null, null, 0, null, null, 7, null, 0, null, null, 0, null, null, 8, null], lead: [null, null, 3, null, 2, null, 0, null, null, null, null, null, 7, null, null, null], kick: [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1], prog: [0, -4, -2, 0] },
    enemies: ['Relay', 'Hush', 'Splice', 'Warden', 'Siren', 'drone', 'hound', 'Bastion', 'Granit'], boss: 'butcher',
    exitSign: 'ПОРТ',
  },
  mall: {
    nm: 'Торговый центр', sub: 'атриум, магазины, фудкорт', outdoor: false,
    fog: 0x262428, fogNear: 7, fogFar: 40, sky: 0, sun: 0, sunI: 0, amb: 0x5a5660, ambI: 0.85, ceilH: 4.2,
    floor: 'marble', floorAlt: ['tiles_floor', 'linoleum'], wall: 'plaster', edge: 'wall', ceil: 'office_ceiling', lampCol: 0xfff0d8,
    surf: 'tile', acoustics: { size: 0.9, decay: 2.6, wet: 0.38, damp: 4500 },
    amb_: { layers: [{ kind: 'hum', partials: [[60, 0.2], [120, 0.1]], v: 0.06 }, { kind: 'noise', f: 250, v: 0.04 }], events: ['muzak', 'creak', 'drip', 'clank'], gap: [3, 10] },
    music: { bpm: 108, root: 52, scale: [0, 2, 4, 7, 9], bass: [0, null, 4, null, 7, null, 4, null, 5, null, 9, null, 7, null, 4, null], lead: [7, null, 9, null, 7, null, 4, null, 2, null, 4, null, null, null, null, null], kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], prog: [0, -3, 5, -5], leadWave: 'triangle' },
    enemies: ['Relay', 'Siren', 'Siren', 'Splice', 'Warden', 'Hush', 'drone', 'Bastion'], boss: 'foursome',
    exitSign: 'ТЦ «ГАЛАКТИКА»',
  },
};
// Убежище — брошенное электродепо метро (главное меню игры). В маршруты рейдов и на планету не попадает.
ZONES.depot = {
  nm: 'Убежище', sub: 'электродепо метро', outdoor: false, hub: true,
  fog: 0x14161a, fogNear: 14, fogFar: 62, sky: 0, sun: 0, sunI: 0, amb: 0x6a6e76, ambI: 1.25, ceilH: 7,
  floor: 'concrete', floorAlt: [], wall: 'concrete_dark', edge: 'wall', ceil: 'metal_dark', lampCol: 0xffd8a0,
  surf: 'concrete', acoustics: { size: 1.4, decay: 3.6, wet: 0.45, damp: 2600 },
  amb_: { layers: [{ kind: 'hum', partials: [[50, 0.25], [100, 0.08]], v: 0.06 }, { kind: 'noise', f: 140, v: 0.05 }], events: ['drip', 'creak', 'drip', 'clank'], gap: [3, 10] },
  music: ZONES.metro.music, enemies: [], boss: null, exitSign: 'ДЕПО',
};
export const HUB_ZONE = 'depot';
export const ZONE_IDS = Object.keys(ZONES).filter((id) => !ZONES[id].hub);

// дороги: откуда → куда можно уйти через выход у босса, и как это выглядит. Только «вперёд» — от метро наружу
// (Система навигации — nav.js; правятся и в редакторе уровней, вкладка «Переходы»).
// Зона, из которой дальше дорог нет, — конец дороги: финальный босс и эвакуация
export const LINKS = {
  metro: { town: 'выход на улицы Мегаполиса', highway: 'выход к развязке шоссе' },
  town: { office: 'проспект к бизнес-центру', construction: 'забор недостроя' },
  highway: { mall: 'съезд к ТЦ', forest: 'съезд в лес', port: 'развязка к порту' },
  forest: { bunker: 'люк бункера в овраге' },
  office: { skyscraper: 'лифт на верхние этажи' },
  construction: { skyscraper: 'грузовой подъёмник каркаса' },
  mall: {}, bunker: {}, skyscraper: {}, port: {},
};
// из Убежища — на поезде к точке высадки (nav.js STATIONS; катсцена выезда читает слово «тоннель»/«станция»).
// Зоны без точки высадки — для тестов и катсцен из редактора
LINKS.depot = {
  metro: 'на поезде по линии до соседней станции', town: 'на поезде по тоннелю к клубу', highway: 'на поезде по тоннелю к автомастерской у шоссе',
  forest: 'на поезде по старому тоннелю к лесу', office: 'на поезде до подземной парковки', construction: 'на поезде по тоннелю к котловану новой станции',
  bunker: 'на поезде по служебному тоннелю к бункеру', skyscraper: 'на поезде по тоннелю к шахте небоскрёбов', port: 'на поезде по тоннелю до конечной «Морская»',
  mall: 'на поезде по тоннелю к переходу в ТЦ',
};
