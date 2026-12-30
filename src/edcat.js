// Каталог для редактора уровней: русские названия предметов, группы палитры, текстуры, кромки.
import { GUNS } from './weapons.js';
import { deviceNames } from './hackmodels.js';
export const PROP_NM = {
  ...deviceNames,
  holo_desk:'Голографический компьютер',holo_table:'Голографический макет города',smart_partition:'Смарт-стекло',android_dock:'Док андроида',cleaner_dock:'Робот-пылесос с базой',coffee_arm:'Кофейный манипулятор',window_cleaner:'Мойщик окон',
  yard_lift: 'Ножничный подъёмник',
  yard_compressor: 'Воздушный компрессор',
  yard_fan: 'Цеховой вентилятор',
  yard_conveyor: 'Роликовый конвейер',
  yard_jack: 'Гидравлическая тележка',
  yard_ducts: 'Пакет воздуховодов',
  yard_survey: 'Геодезический нивелир',
  yard_dozer: 'Гусеничный бульдозер',
  yard_press: 'Гидравлический пресс',
  yard_silo: 'Силос для цемента',
  metro_drone: 'Дрон-курьер',
  metro_ramen: 'Тележка с раменом',
  metro_signal: 'Светофор',
  metro_scoot: 'Прокатный электросамокат',
  metro_palm: 'Неоновая пальма',
  metro_photo: 'Фотокабина',
  metro_fish: 'Вывеска «Неоновый карп»',
  metro_papers: 'Газетный автомат',
  metro_cleaner: 'Робот-дворник',
  metro_gate: 'Парковочный шлагбаум',
  fleet_bus: 'Городской автобус № 27',
  fleet_tipper: 'Грузовик-самосвал',
  fleet_semi: 'Фура с полуприцепом',

  ws_bench_tools: 'Верстак со стендом', ws_shop_bench: 'Цеховой верстак', ws_weld_table: 'Сварочный стол', ws_stock_rack: 'Стеллаж под металл',
  ws_toolchest: 'Инструментальный шкаф', ws_toolbox: 'Ящик для инструментов', ws_vise: 'Тиски', ws_anvil: 'Наковальня', ws_generator: 'Генератор бензиновый',
  ws_drill: 'Дрель', ws_hammer: 'Молоток', ws_screwdriver: 'Отвёртка', ws_wrench: 'Гаечный ключ', ws_crowbar: 'Лом',
  ws_power_hammer: 'Кузнечный молот', ws_forge: 'Горн', ws_anvil_stump: 'Наковальня на пне', ws_tong_rack: 'Стойка для клещей', ws_quench: 'Бак для закалки',
  ws_bucket: 'Ведро', ws_stool: 'Табурет',
  club_stage: 'Сцена', club_dj_booth: 'Стойка диджея', club_ledwall: 'LED-стена', club_ledside: 'LED-панель боковая', club_screen: 'Экран настенный',
  club_sub: 'Сабвуфер', club_pa: 'Колонка', club_wedge: 'Монитор сценический', club_movehead: 'Вращающаяся голова', club_movehead_hang: 'Вращающаяся голова (подвес)',
  club_par: 'Прожектор PAR', club_laser: 'Лазер', club_truss: 'Ферма 3 м', club_discoball: 'Диско-шар', club_dancefloor: 'Танцпол 2×2 (плитка)',
  club_crt: 'Телевизор-кинескоп', club_crt_mon: 'Монитор-кинескоп', club_booth: 'VIP-диван полукругом', club_sectional: 'Угловой диван', club_beanbag: 'Кресло-мешок',
  club_hookah: 'Кальян', club_barrier: 'Барьер у сцены', club_bar: 'Барная стойка', club_blast_door: 'Гермодверь',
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
  range_target: 'Мишень', range_button: 'Разместить мишени', sandbags: 'Мешки с песком', jersey: 'Бетонный блок дорожный', cblock: 'Бетонный блок', rubble: 'Обломки', trash_bag: 'Мешок мусора', bucket: 'Ведро', bottle: 'Бутылка', can: 'Банка', tire: 'Покрышка', plank: 'Доска', pipe: 'Труба', spool: 'Катушка кабеля',
  lamp_post: 'Фонарный столб', fire_barrel: 'Бочка с огнём', campfire: 'Костёр', tv_crt: 'Кинескопный ТВ', wardrobe: 'Шкаф платяной', dresser: 'Комод', stove_old: 'Печка-буржуйка', pech: 'Русская печь',
  water_cooler: 'Кулер', filing: 'Картотека', copier: 'Копир', whiteboard: 'Доска маркерная', partition: 'Перегородка офисная', server: 'Серверная стойка', locker: 'Шкафчик', steel_table: 'Стол железный', console: 'Пульт',
  generator: 'Генератор', shelf_metal: 'Стеллаж металлический', gondola: 'Стеллаж магазинный', checkout: 'Касса', clothes_rack: 'Вешалка с одеждой', mannequin: 'Манекен', cart: 'Тележка', fountain: 'Фонтан', planter: 'Клумба',
  escalator: 'Эскалатор', vending: 'Торговый автомат', ticket_booth: 'Касса билетная', turnstile: 'Турникет', pillar: 'Колонна', pillar_square: 'Колонна квадратная', train: 'Вагон', car: 'Машина', car_burnt: 'Машина сгоревшая', truck: 'Грузовик', bus: 'Автобус',
  guardrail: 'Отбойник', sign: 'Дорожный знак', cone: 'Конус', gas_pump: 'Колонка АЗС', container: 'Контейнер', bollard: 'Кнехт', rope_coil: 'Бухта троса', fish_crate: 'Ящик с рыбой', forklift: 'Погрузчик',
  tree_pine: 'Ель', tree_birch: 'Берёза', tree_dead: 'Сухое дерево', tree_sugi: 'Криптомерия суги', tree_matsu: 'Японская сосна', tree_momiji: 'Клён момидзи', cliff_peak:'Скальный пик', cliff_shelf:'Скальные уступы', cliff_arch:'Каменная арка', stone_blade:'Каменный зуб', fallen_sugi:'Поваленная криптомерия', outcrop:'Замшелые скалы', fern:'Папоротник', azalea:'Азалия', bush: 'Куст', stump: 'Пень', log: 'Бревно', rock: 'Камень', haystack: 'Стог', well: 'Колодец', woodpile: 'Поленница', takegaki: 'Бамбуковая ограда', fence: 'Забор (секция)', cart_wood: 'Телега', tent: 'Палатка', scarecrow: 'Пугало',
  kiosk: 'Ларёк', bus_stop: 'Остановка', dumpster: 'Мусорный бак', swing: 'Качели', scaffold: 'Леса строительные', mixer: 'Бетономешалка', rebar: 'Арматура', ibeam: 'Двутавр', cpipe: 'Бетонная труба', bricks: 'Поддон кирпича', portapotty: 'Биотуалет', wheelbarrow: 'Тачка',
  trailer: 'Бытовка', ac_unit: 'Кондиционер', water_tank: 'Водонапорный бак', antenna: 'Антенна', hospital_bed: 'Больничная койка', gas_mask_rack: 'Стойка противогазов', map_table: 'Стол с картой', mattress: 'Матрас', icon_corner: 'Икона', carpet_wall: 'Ковёр на стену',
  poster: 'Плакат', ceiling_lamp: 'Лампа потолочная', hanging_bulb: 'Лампочка на проводе', safe: 'Сейф', altar: 'Алтарь (жертва)', pedestal: 'Пьедестал', workbench: 'Верстак (мастерская)', aug_station: 'Станция имплантов', mystery_box: 'Ящик загадки', nest: 'Мобильный фабрикатор', info_terminal: 'Инфотерминал (новостная сводка)',
  keypad: 'Кодовый замок (кейпад)', card_reader: 'Считыватель карт', door_panel: 'Пульт двери', terminal_wall: 'Терминал настенный', terminal_kiosk: 'Терминал-стойка (сводка)', holo_table: 'Голостол', server_neon: 'Сервер с неоном',
  hex_light: 'Светильник-соты', tri_lamp: 'Треугольный светильник', light_strip: 'Световая полоса', sec_camera: 'Камера наблюдения', ad_screen: 'Рекламный экран', cyber_pillar: 'Колонна с подсветкой', aug_chair: 'Кресло имплантации',
  cables: 'Кабели на полу', vent_hex: 'Решётка-соты', laser_fence: 'Лазерное ограждение', neon_arrow: 'Неоновая стрелка', neon_frame: 'Неоновая рамка проёма', data_pylon: 'Дата-пилон', hex_wall: 'Панель-соты (стена)', holo_sign: 'Голограмма-табло', neon_kanji: 'Неоновые иероглифы',
};
// упаковка, бар и метро из атласов автора (atlas.js)
Object.assign(PROP_NM, {
  tin: 'Консервная банка', food_box: 'Пачка еды', cig_pack: 'Пачка сигарет', matchbox: 'Коробок спичек', gum_pack: 'Пачка жвачки',
  can_crushed: 'Смятая банка', pack_litter: 'Раздавленная пачка', beer_can: 'Банка пива', liquor: 'Бутылка спиртного',
  makoto_sign: 'Вывеска Makoto (квадратная)', makoto_banner: 'Вывеска Makoto (длинная)',
  makoto_shelf: 'Полки с товаром (наклейка)', makoto_poster: 'Постер автомастерской',
  bar_shelf: 'Стеллаж бара (пустой)', poster_adult: 'Плакат 18+', poster_big: 'Плакат большой',
  station_sign: 'Табличка станции', metro_screen: 'Экран метро', metro_icon: 'Указатель метро', ticket_machine: 'Билетный автомат',
});
// группы палитры; что не попало — в «Прочее»
export const PROP_GROUPS = [
  ['Взлом',Object.keys(deviceNames)],
  ['Мастерская', ['ws_shop_bench', 'ws_bench_tools', 'ws_weld_table', 'ws_stock_rack', 'ws_toolchest', 'ws_toolbox', 'ws_vise', 'ws_anvil', 'ws_generator', 'ws_power_hammer', 'ws_forge', 'ws_anvil_stump', 'ws_tong_rack', 'ws_quench', 'ws_bucket', 'ws_stool', 'ws_drill', 'ws_hammer', 'ws_screwdriver', 'ws_wrench', 'ws_crowbar']],
  ['Жильё', ['bed', 'bed_double', 'bunk', 'mattress', 'nightstand', 'wardrobe', 'dresser', 'sofa', 'sofa_long', 'armchair', 'ottoman', 'table', 'table_cloth', 'table_round', 'table_cross', 'table_coffee', 'table_glass', 'chair', 'chair_cushion', 'chair_round', 'stool', 'bookcase', 'bookcase_open', 'bookcase_wide', 'bookcase_low', 'books', 'tv_cabinet', 'tv', 'tv_old', 'tv_crt', 'rug', 'rug_round', 'carpet_wall', 'icon_corner', 'plant', 'plant_small', 'lamp_floor', 'lamp_table', 'coatrack', 'radio', 'speaker', 'teddy', 'pillow', 'mirror', 'pech', 'stove_old', 'poster']],
  ['Кухня и ванная', ['fridge', 'fridge_small', 'stove', 'kcab', 'kcab_drawer', 'ksink', 'kupper', 'microwave', 'coffee', 'blender', 'toilet', 'bsink', 'bath', 'shower', 'bcabinet', 'washer', 'dryer']],
  ['Офис 2050', ['holo_desk','holo_table','smart_partition','android_dock','cleaner_dock','coffee_arm','window_cleaner']],
  ['Офис', ['desk', 'desk_corner', 'side_table', 'office_chair', 'monitor', 'keyboard', 'laptop', 'filing', 'copier', 'whiteboard', 'partition', 'server', 'locker', 'water_cooler', 'console', 'map_table', 'safe']],
  ['Магазин и ТЦ', ['checkout', 'gondola', 'shelf_metal', 'clothes_rack', 'mannequin', 'cart', 'vending', 'kiosk', 'fountain', 'planter', 'escalator', 'ticket_booth', 'turnstile', 'pillar', 'pillar_square']],
  ['Склад и укрытия', ['crate', 'crate_small', 'mil_crate', 'ammo_box', 'box', 'box_open', 'pallet', 'barrel', 'barrel_red', 'gas_can', 'gas_cyl', 'sandbags', 'jersey', 'cblock', 'generator', 'spool', 'steel_table', 'gas_mask_rack', 'hospital_bed', 'fish_crate', 'rope_coil', 'bollard', 'container', 'forklift']],
  ['Улица и транспорт', ['car', 'car_sedan', 'car_hatch', 'car_police', 'car_taxi', 'car_suv', 'car_sport', 'car_sport2', 'car_burnt', 'truck', 'bus', 'train', 'lamp_post', 'bus_stop', 'dumpster', 'trashcan', 'bench', 'bench_low', 'swing', 'guardrail', 'sign', 'cone', 'gas_pump', 'fire_barrel', 'ac_unit', 'antenna', 'water_tank', 'portapotty', 'trailer',
    'fleet_bus', 'fleet_tipper', 'fleet_semi']],
  ['Стройка', ['scaffold', 'mixer', 'rebar', 'ibeam', 'cpipe', 'bricks', 'wheelbarrow', 'plank', 'pipe', 'rubble',
    'yard_lift', 'yard_compressor', 'yard_fan', 'yard_conveyor', 'yard_jack', 'yard_ducts', 'yard_survey', 'yard_dozer', 'yard_press', 'yard_silo']],
  ['Природа и село', ['tree_pine', 'tree_birch', 'tree_dead', 'tree_sugi', 'tree_matsu', 'tree_momiji', 'outcrop','cliff_peak','cliff_shelf','cliff_arch','stone_blade','fallen_sugi','fern','azalea','bush', 'stump', 'log', 'rock', 'haystack', 'well', 'woodpile', 'takegaki', 'fence', 'cart_wood', 'tent', 'scarecrow', 'campfire']],
  ['Мусор', ['trash_bag', 'bucket', 'bottle', 'can', 'tire', 'can_crushed', 'pack_litter', 'tin', 'food_box', 'cig_pack', 'matchbox', 'gum_pack']],
  ['Клуб', ['club_stage', 'club_dj_booth', 'club_ledwall', 'club_ledside', 'club_screen', 'club_sub', 'club_pa', 'club_wedge', 'club_movehead', 'club_movehead_hang', 'club_par', 'club_laser', 'club_truss', 'club_discoball', 'club_dancefloor', 'club_barrier', 'club_bar', 'club_booth', 'club_sectional', 'club_beanbag', 'club_hookah', 'club_crt', 'club_crt_mon', 'club_blast_door']],
  ['Автомастерская Makoto', ['makoto_sign', 'makoto_banner', 'makoto_shelf', 'makoto_poster']],
  ['Бар и клуб', ['bar_shelf', 'beer_can', 'liquor', 'stool', 'poster_adult', 'poster_big', 'poster']],
  ['Метро', ['station_sign', 'metro_screen', 'metro_icon', 'ticket_machine', 'turnstile', 'ticket_booth', 'escalator']],
  ['Свет', ['ceiling_lamp', 'hanging_bulb', 'ceiling_fan']],
  ['Кибер и неон', ['keypad', 'card_reader', 'door_panel', 'terminal_wall', 'terminal_kiosk', 'holo_table', 'server_neon', 'hex_light', 'tri_lamp', 'light_strip', 'sec_camera', 'ad_screen', 'cyber_pillar', 'aug_chair', 'cables', 'vent_hex', 'laser_fence', 'neon_arrow', 'neon_frame', 'data_pylon', 'hex_wall', 'holo_sign', 'neon_kanji',
    'metro_drone', 'metro_ramen', 'metro_signal', 'metro_scoot', 'metro_palm', 'metro_photo', 'metro_fish', 'metro_papers', 'metro_cleaner', 'metro_gate']],
  ['Игровые', ['info_terminal', 'pedestal', 'workbench', 'aug_station', 'mystery_box', 'altar', 'nest']],
];
// предметы, которые ставятся с произвольным углом без нарушения правил (природа, мусор)
// оружие (props.js: gun_<id> лежит, gunw_<id> на стене) — из тех же моделей, что в руках
const GUN_IDS = Object.keys(GUNS);
for (const id of GUN_IDS) { PROP_NM['gun_' + id] = GUNS[id].nm; PROP_NM['gunw_' + id] = GUNS[id].nm + ' — на стене'; }
PROP_GROUPS.push(['Оружие: лежит (стол, пол, ящик)', GUN_IDS.map((id) => 'gun_' + id)], ['Оружие: на стене', GUN_IDS.map((id) => 'gunw_' + id)]);

// + брошенный инструмент мастерской — под любым углом
export const FREE_ROT = /^(tree_|bush|stump|rock|log$|haystack|trash_bag|bottle|can$|can_crushed|pack_litter|tin$|food_box|cig_pack|matchbox|gum_pack|beer_can|liquor$|tire|rubble|plank|pipe|ws_(hammer|screwdriver|wrench|crowbar|drill|bucket|toolbox|stool)$)/;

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
// клуб (crowd.js): модели посетителей и их занятия
export const PATRON_MODELS = ['Luna', 'Gvozd', 'Ripple', 'Echo', 'Cinder'];
export const PATRON_NM = { '': 'случайный', Luna: 'Луна', Gvozd: 'Гвоздь', Ripple: 'Рябь', Echo: 'Эхо', Cinder: 'Искра', Medic: 'Медик' };
export const PATRON_ACTS = { dance: 'танцует', talk: 'болтает', sit: 'сидит', bar: 'пьёт у стойки', stand: 'стоит' };
export const SIDE_NM = ['Север (−Z)', 'Восток (+X)', 'Юг (+Z)', 'Запад (−X)'];
