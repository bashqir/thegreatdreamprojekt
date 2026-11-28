// Каталог для редактора уровней: русские названия предметов, группы палитры, текстуры, кромки.
import { GUNS } from './weapons.js';
export const PROP_NM = {
  ws_bench_tools: 'Верстак со стендом', ws_shop_bench: 'Цеховой верстак', ws_weld_table: 'Сварочный стол', ws_stock_rack: 'Стеллаж под металл',
  ws_toolchest: 'Инструментальный шкаф', ws_toolbox: 'Ящик для инструментов', ws_vise: 'Тиски', ws_anvil: 'Наковальня', ws_generator: 'Генератор бензиновый',
  ws_drill: 'Дрель', ws_hammer: 'Молоток', ws_screwdriver: 'Отвёртка', ws_wrench: 'Гаечный ключ', ws_crowbar: 'Лом',
  ws_power_hammer: 'Кузнечный молот', ws_forge: 'Горн', ws_anvil_stump: 'Наковальня на пне', ws_tong_rack: 'Стойка для клещей', ws_quench: 'Бак для закалки',
  ws_bucket: 'Ведро', ws_stool: 'Табурет',
  car_sedan: 'Седан', car_hatch: 'Хэтчбек', car_police: 'Полицейская машина', car_taxi: 'Такси', car_suv: 'Внедорожник', car_sport: 'Спорткар', car_sport2: 'Спорткар (второй)',
  chair: 'Стул', chair_cushion: 'Стул мягкий', chair_round: 'Стул круглый', office_chair: 'Офисное кресло', stool: 'Табурет барный',
  table: 'Стол', table_cloth: 'Стол со скатертью', table_round: 'Стол круглый', table_cross: 'Стол крестовой', table_coffee: 'Журнальный столик', table_glass: 'Столик стеклянный',
  desk: 'Письменный стол', desk_corner: 'Угловой стол', side_table: 'Тумба с ящиками', nightstand: 'Тумбочка', bed: 'Кровать', bed_double: 'Кровать двуспальная', bunk: 'Двухъярусная кровать',
  sofa: 'Диван', sofa_long: 'Диван угловой', armchair: 'Кресло', ottoman: 'Пуф', bookcase: 'Книжный шкаф', bookcase_open: 'Стеллаж открытый', bookcase_wide: 'Шкаф широкий', bookcase_low: 'Стеллаж низкий', books: 'Книги',
  tv_cabinet: 'Тумба под ТВ', tv: 'Телевизор', tv_old: 'Телевизор старый', monitor: 'Монитор', keyboard: 'Клавиатура', laptop: 'Ноутбук', box: 'Коробка', box_open: 'Коробка открытая',
  fridge: 'Холодильник', fridge_small: 'Холодильник малый', stove: 'Плита', kcab: 'Кухонный шкаф', kcab_drawer: 'Кухонный шкаф с ящиками', ksink: 'Кухонная мойка', kupper: 'Навесной шкаф', microwave: 'Микроволновка', coffee: 'Кофеварка', blender: 'Блендер',
  toilet: 'Унитаз', bsink: 'Раковина', bath: 'Ванна', shower: 'Душ', mirror: 'Зеркало', bcabinet: 'Шкафчик ванной', washer: 'Стиральная машина', dryer: 'Сушилка',
  plant: 'Растение', plant_small: 'Цветок в горшке', lamp_floor: 'Торшер', lamp_table: 'Настольная лампа', trashcan: 'Урна', coatrack: 'Вешалка', rug: 'Ковёр', rug_round: 'Ковёр круглый', radio: 'Радио', speaker: 'Колонка',
  bench: 'Лавка', bench_low: 'Скамья низкая', teddy: 'Плюшевый мишка', ceiling_fan: 'Вентилятор потолочный', pillow: 'Подушка',
  crate: 'Ящик', crate_small: 'Ящичек', mil_crate: 'Армейский ящик', ammo_box: 'Цинк патронов', barrel: 'Бочка', barrel_red: 'Бочка взрывная', gas_can: 'Канистра', gas_cyl: 'Газовый баллон', pallet: 'Поддон',
  sandbags: 'Мешки с песком', jersey: 'Бетонный блок дорожный', cblock: 'Бетонный блок', rubble: 'Обломки', trash_bag: 'Мешок мусора', bucket: 'Ведро', bottle: 'Бутылка', can: 'Банка', tire: 'Покрышка', plank: 'Доска', pipe: 'Труба', spool: 'Катушка кабеля',
  lamp_post: 'Фонарный столб', fire_barrel: 'Бочка с огнём', campfire: 'Костёр', tv_crt: 'Кинескопный ТВ', wardrobe: 'Шкаф платяной', dresser: 'Комод', stove_old: 'Печка-буржуйка', pech: 'Русская печь',
  water_cooler: 'Кулер', filing: 'Картотека', copier: 'Копир', whiteboard: 'Доска маркерная', partition: 'Перегородка офисная', server: 'Серверная стойка', locker: 'Шкафчик', steel_table: 'Стол железный', console: 'Пульт',
  generator: 'Генератор', shelf_metal: 'Стеллаж металлический', gondola: 'Стеллаж магазинный', checkout: 'Касса', clothes_rack: 'Вешалка с одеждой', mannequin: 'Манекен', cart: 'Тележка', fountain: 'Фонтан', planter: 'Клумба',
  escalator: 'Эскалатор', vending: 'Торговый автомат', ticket_booth: 'Касса билетная', turnstile: 'Турникет', pillar: 'Колонна', pillar_square: 'Колонна квадратная', train: 'Вагон', car: 'Машина', car_burnt: 'Машина сгоревшая', truck: 'Грузовик', bus: 'Автобус',
  guardrail: 'Отбойник', sign: 'Дорожный знак', cone: 'Конус', gas_pump: 'Колонка АЗС', container: 'Контейнер', bollard: 'Кнехт', rope_coil: 'Бухта троса', fish_crate: 'Ящик с рыбой', forklift: 'Погрузчик',
  tree_pine: 'Ель', tree_birch: 'Берёза', tree_dead: 'Сухое дерево', bush: 'Куст', stump: 'Пень', log: 'Бревно', rock: 'Камень', haystack: 'Стог', well: 'Колодец', woodpile: 'Поленница', fence: 'Забор (секция)', cart_wood: 'Телега', tent: 'Палатка', scarecrow: 'Пугало',
  kiosk: 'Ларёк', bus_stop: 'Остановка', dumpster: 'Мусорный бак', swing: 'Качели', scaffold: 'Леса строительные', mixer: 'Бетономешалка', rebar: 'Арматура', ibeam: 'Двутавр', cpipe: 'Бетонная труба', bricks: 'Поддон кирпича', portapotty: 'Биотуалет', wheelbarrow: 'Тачка',
  trailer: 'Бытовка', ac_unit: 'Кондиционер', water_tank: 'Водонапорный бак', antenna: 'Антенна', hospital_bed: 'Больничная койка', gas_mask_rack: 'Стойка противогазов', map_table: 'Стол с картой', mattress: 'Матрас', icon_corner: 'Икона', carpet_wall: 'Ковёр на стену',
  poster: 'Плакат', ceiling_lamp: 'Лампа потолочная', hanging_bulb: 'Лампочка на проводе', safe: 'Сейф', altar: 'Алтарь (жертва)', pedestal: 'Пьедестал', workbench: 'Верстак (мастерская)', aug_station: 'Станция имплантов', mystery_box: 'Ящик загадки', nest: 'Гнездо', info_terminal: 'Инфотерминал (новостная сводка)',
  keypad: 'Кодовый замок (кейпад)', card_reader: 'Считыватель карт', door_panel: 'Пульт двери', terminal_wall: 'Терминал настенный', terminal_kiosk: 'Терминал-стойка (сводка)', holo_table: 'Голостол', server_neon: 'Сервер с неоном',
  hex_light: 'Светильник-соты', tri_lamp: 'Треугольный светильник', light_strip: 'Световая полоса', sec_camera: 'Камера наблюдения', ad_screen: 'Рекламный экран', cyber_pillar: 'Колонна с подсветкой', aug_chair: 'Кресло имплантации',
  cables: 'Кабели на полу', vent_hex: 'Решётка-соты', laser_fence: 'Лазерное ограждение', neon_arrow: 'Неоновая стрелка', neon_frame: 'Неоновая рамка проёма', data_pylon: 'Дата-пилон', hex_wall: 'Панель-соты (стена)', holo_sign: 'Голограмма-табло', neon_kanji: 'Неоновые иероглифы',
};
// группы палитры; что не попало — в «Прочее»
export const PROP_GROUPS = [
  ['Мастерская', ['ws_shop_bench', 'ws_bench_tools', 'ws_weld_table', 'ws_stock_rack', 'ws_toolchest', 'ws_toolbox', 'ws_vise', 'ws_anvil', 'ws_generator', 'ws_power_hammer', 'ws_forge', 'ws_anvil_stump', 'ws_tong_rack', 'ws_quench', 'ws_bucket', 'ws_stool', 'ws_drill', 'ws_hammer', 'ws_screwdriver', 'ws_wrench', 'ws_crowbar']],
  ['Жильё', ['bed', 'bed_double', 'bunk', 'mattress', 'nightstand', 'wardrobe', 'dresser', 'sofa', 'sofa_long', 'armchair', 'ottoman', 'table', 'table_cloth', 'table_round', 'table_cross', 'table_coffee', 'table_glass', 'chair', 'chair_cushion', 'chair_round', 'stool', 'bookcase', 'bookcase_open', 'bookcase_wide', 'bookcase_low', 'books', 'tv_cabinet', 'tv', 'tv_old', 'tv_crt', 'rug', 'rug_round', 'carpet_wall', 'icon_corner', 'plant', 'plant_small', 'lamp_floor', 'lamp_table', 'coatrack', 'radio', 'speaker', 'teddy', 'pillow', 'mirror', 'pech', 'stove_old', 'poster']],
  ['Кухня и ванная', ['fridge', 'fridge_small', 'stove', 'kcab', 'kcab_drawer', 'ksink', 'kupper', 'microwave', 'coffee', 'blender', 'toilet', 'bsink', 'bath', 'shower', 'bcabinet', 'washer', 'dryer']],
  ['Офис', ['desk', 'desk_corner', 'side_table', 'office_chair', 'monitor', 'keyboard', 'laptop', 'filing', 'copier', 'whiteboard', 'partition', 'server', 'locker', 'water_cooler', 'console', 'map_table', 'safe']],
  ['Магазин и ТЦ', ['checkout', 'gondola', 'shelf_metal', 'clothes_rack', 'mannequin', 'cart', 'vending', 'kiosk', 'fountain', 'planter', 'escalator', 'ticket_booth', 'turnstile', 'pillar', 'pillar_square']],
  ['Склад и укрытия', ['crate', 'crate_small', 'mil_crate', 'ammo_box', 'box', 'box_open', 'pallet', 'barrel', 'barrel_red', 'gas_can', 'gas_cyl', 'sandbags', 'jersey', 'cblock', 'generator', 'spool', 'steel_table', 'gas_mask_rack', 'hospital_bed', 'fish_crate', 'rope_coil', 'bollard', 'container', 'forklift']],
  ['Улица и транспорт', ['car', 'car_sedan', 'car_hatch', 'car_police', 'car_taxi', 'car_suv', 'car_sport', 'car_sport2', 'car_burnt', 'truck', 'bus', 'train', 'lamp_post', 'bus_stop', 'dumpster', 'trashcan', 'bench', 'bench_low', 'swing', 'guardrail', 'sign', 'cone', 'gas_pump', 'fire_barrel', 'ac_unit', 'antenna', 'water_tank', 'portapotty', 'trailer']],
  ['Стройка', ['scaffold', 'mixer', 'rebar', 'ibeam', 'cpipe', 'bricks', 'wheelbarrow', 'plank', 'pipe', 'rubble']],
  ['Природа и село', ['tree_pine', 'tree_birch', 'tree_dead', 'bush', 'stump', 'log', 'rock', 'haystack', 'well', 'woodpile', 'fence', 'cart_wood', 'tent', 'scarecrow', 'campfire']],
  ['Мусор', ['trash_bag', 'bucket', 'bottle', 'can', 'tire']],
  ['Свет', ['ceiling_lamp', 'hanging_bulb', 'ceiling_fan']],
  ['Кибер и неон', ['keypad', 'card_reader', 'door_panel', 'terminal_wall', 'terminal_kiosk', 'holo_table', 'server_neon', 'hex_light', 'tri_lamp', 'light_strip', 'sec_camera', 'ad_screen', 'cyber_pillar', 'aug_chair', 'cables', 'vent_hex', 'laser_fence', 'neon_arrow', 'neon_frame', 'data_pylon', 'hex_wall', 'holo_sign', 'neon_kanji']],
  ['Игровые', ['info_terminal', 'pedestal', 'workbench', 'aug_station', 'mystery_box', 'altar', 'nest']],
];
// предметы, которые ставятся с произвольным углом без нарушения правил (природа, мусор)
// оружие (props.js: gun_<id> лежит, gunw_<id> на стене) — из тех же моделей, что в руках
const GUN_IDS = Object.keys(GUNS);
for (const id of GUN_IDS) { PROP_NM['gun_' + id] = GUNS[id].nm; PROP_NM['gunw_' + id] = GUNS[id].nm + ' — на стене'; }
PROP_GROUPS.push(['Оружие: лежит (стол, пол, ящик)', GUN_IDS.map((id) => 'gun_' + id)], ['Оружие: на стене', GUN_IDS.map((id) => 'gunw_' + id)]);

// + брошенный инструмент мастерской — под любым углом
export const FREE_ROT = /^(tree_|bush|stump|rock|log$|haystack|trash_bag|bottle|can$|tire|rubble|plank|pipe|ws_(hammer|screwdriver|wrench|crowbar|drill|bucket|toolbox|stool)$)/;

export const TEX_NM = {
  esc_steps: 'Ступени эскалатора',
  wall_paint_green: 'Побелка, низ зелёный', wall_paint_red: 'Побелка, низ красный', tiles_metro: 'Плитка метро белая', tiles_metro_green: 'Плитка метро, зелёная полоса', tiles_metro_red: 'Плитка метро, красная полоса',
  concrete: 'Бетон', concrete_dark: 'Бетон тёмный', plaster: 'Штукатурка', wallpaper_green: 'Обои зелёные', wallpaper_rose: 'Обои с розами', wallpaper_beige: 'Обои бежевые', office_wall: 'Стена офиса',
  wood: 'Доски', wood_dark: 'Доски тёмные', parquet: 'Паркет', logs: 'Брёвна', tiles_white: 'Плитка белая', tiles_blue: 'Плитка голубая', tiles_floor: 'Плитка пола', linoleum: 'Линолеум', carpet: 'Ковролин', carpet_red: 'Ковёр красный',
  office_ceiling: 'Потолок офисный', asphalt: 'Асфальт', dirt: 'Земля', mud: 'Грязь', grass: 'Трава', forest_floor: 'Лесная подстилка', sand: 'Песок', rock: 'Скала', bark: 'Кора', birch: 'Береста', leaves: 'Листва', pine: 'Хвоя',
  water: 'Вода', sea: 'Море', brick: 'Кирпич', brick_white: 'Белый кирпич', metal: 'Металл', metal_dark: 'Металл тёмный', rust: 'Ржавчина', corrugated: 'Профнастил', container_red: 'Контейнер красный', container_blue: 'Контейнер синий',
  container_green: 'Контейнер зелёный', container_orange: 'Контейнер оранжевый', fabric: 'Ткань', fabric_blue: 'Ткань синяя', cardboard: 'Картон', crate: 'Ящичные доски', military: 'Хаки', marble: 'Мрамор', glass: 'Стекло', rubble: 'Щебень',
  ballast: 'Балласт', train_body: 'Вагон', rail: 'Рельсы', road: 'Дорога с разметкой', hazard: 'Жёлто-чёрная', screen: 'Экран', books: 'Корешки книг', shelf_goods: 'Товар на полках', sign_metro: 'Знак метро', camo: 'Камуфляж', hivis: 'Сигнальная', white: 'Белая', noise: 'Шум',
};
export const EDGES = [['', 'Как в зоне'], ['treeline', 'Лес стеной'], ['facade', 'Фасады домов'], ['fence', 'Забор профнастил'], ['barrier', 'Отбойники'], ['containers', 'Контейнеры'], ['ruin', 'Руины'], ['rail', 'Леера (палуба)'], ['none', 'Ничего']];
export const POSES = [['Idle', 'Стоит'], ['patrol', 'Патруль'], ['Sit', 'Сидит'], ['Talk', 'Разговаривает']];
export const SIDE_NM = ['Север (−Z)', 'Восток (+X)', 'Юг (+Z)', 'Запад (−X)'];
