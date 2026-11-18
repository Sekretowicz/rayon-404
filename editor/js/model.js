'use strict';
// Модель документа карты. Координаты — метры, x вправо, y вниз.

const FORMAT_VERSION = 2;
const GENERATOR = 'CityMap Editor 0.2';
// Система координат зафиксирована форматом (spec/FORMAT.md): совпадает с пикселями изображения
const CRS = Object.freeze({ units: 'm', axes: 'x-right-y-down', rotation: 'deg-cw', origin: 'top-left' });

const uid = p => p + '_' + Math.random().toString(36).slice(2, 9);
const round2 = v => Math.round(v * 100) / 100;
const normRot = a => round2(((a % 360) + 360) % 360) % 360; // [0, 360)

const ROAD_PRESETS = {
  highway: { label: 'Магистраль', width: 24, lanes: 6, sidewalk: 4, radius: 60, direction: 'two-way', surface: 'asphalt', corner: 'fillet' },
  avenue:  { label: 'Проспект',   width: 16, lanes: 4, sidewalk: 4, radius: 40, direction: 'two-way', surface: 'asphalt', corner: 'fillet' },
  street:  { label: 'Улица',      width: 8,  lanes: 2, sidewalk: 3, radius: 12, direction: 'two-way', surface: 'asphalt', corner: 'fillet' },
  lane:    { label: 'Переулок',   width: 5,  lanes: 1, sidewalk: 1.5, radius: 6, direction: 'forward', surface: 'asphalt', corner: 'fillet' },
  alley:   { label: 'Проезд (грунт)', width: 4, lanes: 0, sidewalk: 0, radius: 6, direction: 'two-way', surface: 'dirt', corner: 'spline' },
  path:    { label: 'Пешеходная',  width: 3, lanes: 0, sidewalk: 0, radius: 4, direction: 'two-way', surface: 'paving', corner: 'spline' },
};

const ROAD_SURFACES = {
  asphalt: { label: 'Асфальт', color: '#5b5f66' },
  paving:  { label: 'Плитка / брусчатка', color: '#b9ad99' },
  dirt:    { label: 'Грунт', color: '#b39a74' },
};

// Железные дороги: шаблоны. gauge — колея, spacing — межпутье (между осями соседних путей), м
const RAIL_PRESETS = {
  main:   { label: 'Ж/д магистраль',  tracks: 2, gauge: 1.52, spacing: 4.1, electrified: true,  corner: 'fillet', radius: 300 },
  branch: { label: 'Ж/д ветка',        tracks: 1, gauge: 1.52, spacing: 4.1, electrified: false, corner: 'fillet', radius: 150 },
  siding: { label: 'Подъездной путь',  tracks: 1, gauge: 1.52, spacing: 4.1, electrified: false, corner: 'fillet', radius: 60 },
  tram:   { label: 'Трамвай',          tracks: 2, gauge: 1.52, spacing: 3.1, electrified: true,  corner: 'fillet', radius: 20 },
  narrow: { label: 'Узкоколейка',      tracks: 1, gauge: 0.75, spacing: 3.0, electrified: false, corner: 'spline', radius: 40 },
};
// Ширина насыпи (балластной призмы) по верху, м: от крайних рельсов наружу — шпала и обочина
const railBed = w => Math.max(1, (Math.max(1, w.tracks | 0) - 1) * (+w.spacing || 0) + (+w.gauge || 1.52) + 2.6);
// Оси путей: смещения от осевой линии, м (положительное — вправо по ходу точек)
const railOffsets = w => { const n = Math.max(1, w.tracks | 0), sp = +w.spacing || 0; return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * sp); };

const DIRECTIONS = { 'two-way': 'Двустороннее', forward: 'Одностороннее (по точкам)', backward: 'Одностороннее (против)' };
const CORNER_MODES = { sharp: 'Острые углы', fillet: 'Скругление радиусом', spline: 'Плавная кривая (сплайн)' };

// order — порядок отрисовки внутри слоя рельефа
const TERRAIN_KINDS = {
  plaza:  { label: 'Площадь',      fill: '#e2ddd3', stroke: '#c7c0b3', shape: 'polygon', order: 0 },
  sand:   { label: 'Песок / пляж', fill: '#eedfae', stroke: '#d8c48a', shape: 'polygon', order: 1 },
  hill:   { label: 'Холм',         fill: '#ddd0a6', stroke: '#c2b283', shape: 'polygon', order: 2, pattern: 'hill' },
  park:   { label: 'Парк / газон', fill: '#b9dca0', stroke: '#93c276', shape: 'polygon', order: 3 },
  forest: { label: 'Лес',          fill: '#93c47d', stroke: '#6d9f59', shape: 'polygon', order: 4, pattern: 'forest' },
  lake:   { label: 'Озеро / пруд', fill: '#8cc3e6', stroke: '#5f9fca', shape: 'polygon', order: 5 },
  river:  { label: 'Река / канал', fill: '#8cc3e6', stroke: '#5f9fca', shape: 'line',    order: 6 },
};

const ROOF_TYPES = { flat: 'Плоская', pitched: 'Двускатная', hip: 'Вальмовая' };

// Поля прототипа, которые экземпляр может переопределить
const BUILDING_FIELDS = {
  width:       { label: 'Ширина, м', type: 'number', step: 0.5 },
  depth:       { label: 'Глубина, м', type: 'number', step: 0.5 },
  floors:      { label: 'Этажей', type: 'number', step: 1 },
  floorHeight: { label: 'Высота этажа', type: 'number', step: 0.1 },
  color:       { label: 'Цвет', type: 'color' },
  roof:        { label: 'Крыша', type: 'select', options: ROOF_TYPES },
};

const DISTRICT_COLORS = ['#e0603a', '#3a7be0', '#8a4fd8', '#1f9e6e', '#d4a017', '#d63a84', '#2aa3b8'];

function makeBuildingType(over = {}) {
  return Object.assign({ id: uid('bt'), name: 'Новый тип', color: '#cbbba3', width: 20, depth: 12,
    floors: 3, floorHeight: 3, roof: 'flat', props: {} }, over);
}

function defaultBuildingTypes() {
  return [
    makeBuildingType({ id: 'bt_khrush', name: 'Пятиэтажка', color: '#d8c9a8', width: 60, depth: 12, floors: 5, floorHeight: 2.7, props: { entrances: 4, era: '1960' } }),
    makeBuildingType({ id: 'bt_panel9', name: 'Девятиэтажка', color: '#c6ccd3', width: 75, depth: 13, floors: 9, floorHeight: 2.8, props: { entrances: 5, elevator: true } }),
    makeBuildingType({ id: 'bt_house', name: 'Частный дом', color: '#e2b98f', width: 10, depth: 9, floors: 2, floorHeight: 3, roof: 'pitched', props: { residents: 4 } }),
    makeBuildingType({ id: 'bt_shop', name: 'Магазин', color: '#9fc3c9', width: 30, depth: 20, floors: 1, floorHeight: 4.5, props: { shop: 'grocery' } }),
  ];
}

function newDoc() {
  return {
    format: 'citymap', version: FORMAT_VERSION,
    meta: { name: 'Новый город', width: 1200, height: 800, gridSize: 5, crs: Object.assign({}, CRS), underlays: [] },
    propDefs: [],
    buildingTypes: defaultBuildingTypes(),
    roads: [], railways: [], terrain: [], buildings: [], districts: [], objects: [],
  };
}

// Миграция и приведение к текущей версии — см. js/format.js
function normalizeDoc(d) { return migrateDoc(d).doc; }

function makeRoad(points, presetKey, name) {
  const p = ROAD_PRESETS[presetKey] || ROAD_PRESETS.street;
  return { id: uid('r'), name: name || '', preset: presetKey, width: p.width, lanes: p.lanes, sidewalk: p.sidewalk,
    direction: p.direction, surface: p.surface, corner: p.corner, radius: p.radius,
    points: points.map(q => ({ x: round2(q.x), y: round2(q.y) })), props: {} };
}

function makeRailway(points, presetKey, name) {
  const p = RAIL_PRESETS[presetKey] || RAIL_PRESETS.main;
  return { id: uid('rw'), name: name || '', preset: presetKey, tracks: p.tracks, gauge: p.gauge, spacing: p.spacing,
    electrified: p.electrified, corner: p.corner, radius: p.radius,
    points: points.map(q => ({ x: round2(q.x), y: round2(q.y) })), props: {} };
}

function makeTerrain(kind, points, extra = {}) {
  const k = TERRAIN_KINDS[kind];
  return Object.assign({ id: uid('t'), kind, name: '', smooth: kind !== 'plaza',
    width: k.shape === 'line' ? 30 : undefined, elevation: kind === 'hill' ? 15 : (kind === 'lake' || kind === 'river' ? -3 : 0),
    points: points.map(q => ({ x: round2(q.x), y: round2(q.y) })), props: {} }, extra);
}

function makeDistrict(points, name, color) {
  return { id: uid('d'), name, color, smooth: false, points: points.map(q => ({ x: round2(q.x), y: round2(q.y) })), props: {} };
}

function makeBuilding(typeId, x, y, rot = 0) {
  return { id: uid('b'), typeId, x: round2(x), y: round2(y), rot: normRot(rot), overrides: {}, props: {} };
}

// Объект-ассет (фонарь, столбик…): ассет из библиотеки (js/assets.js), точка и поворот; −y ассета — его «лицо»
function makeObject(asset, x, y, rot = 0) {
  return { id: uid('o'), asset, x: round2(x), y: round2(y), rot: normRot(rot), props: {} };
}

// Эффективные параметры экземпляра = прототип + переопределения
function effectiveBuilding(doc, b) {
  const t = doc.buildingTypes.find(t => t.id === b.typeId) || {};
  const e = {};
  for (const f of Object.keys(BUILDING_FIELDS)) e[f] = (b.overrides && b.overrides[f] !== undefined) ? b.overrides[f] : t[f];
  e.width = +e.width || 10; e.depth = +e.depth || 10; e.floors = +e.floors || 1; e.floorHeight = +e.floorHeight || 3;
  e.color = e.color || '#cccccc';
  e.props = Object.assign({}, t.props, b.props);
  e.typeName = t.name || '(тип удалён)';
  e.height = round2(e.floors * e.floorHeight);
  return e;
}

// ---------- подложки (spec/FORMAT.md §4.2) ----------
function underlayToWorld(u, px, py) {
  const t = (u.rotation || 0) * Math.PI / 180, s = u.metersPerPixel, c = Math.cos(t), n = Math.sin(t);
  return { x: u.x + s * (px * c - py * n), y: u.y + s * (px * n + py * c) };
}
function worldToUnderlay(u, X, Y) {
  const t = (u.rotation || 0) * Math.PI / 180, s = u.metersPerPixel, c = Math.cos(t), n = Math.sin(t);
  const dx = X - u.x, dy = Y - u.y;
  return { x: (dx * c + dy * n) / s, y: (-dx * n + dy * c) / s };
}
const underlayCorners = u => [[0, 0], [u.widthPx, 0], [u.widthPx, u.heightPx], [0, u.heightPx]].map(([a, b]) => underlayToWorld(u, a, b));
const underlayCenter = u => underlayToWorld(u, u.widthPx / 2, u.heightPx / 2);

// Вставка узла в дорогу на ближайший сегмент (для Т-образных примыканий)
function insertNodeOnRoad(road, p, tol = 0.6) {
  let best = null;
  for (let i = 0; i < road.points.length - 1; i++) {
    const h = Geo.segDist(p, road.points[i], road.points[i + 1]);
    if (h.d < tol && h.t > 0.001 && h.t < 0.999 && (!best || h.d < best.d)) best = { i, d: h.d };
  }
  if (!best) return false;
  road.points.splice(best.i + 1, 0, { x: round2(p.x), y: round2(p.y), r: 0 });
  return true;
}

function demoDoc() {
  const d = newDoc();
  d.meta.name = 'Демо-город';
  const P = arr => arr.map(([x, y]) => ({ x, y }));
  const road = (pts, preset, name, extra) => { const r = Object.assign(makeRoad(P(pts), preset, name), extra || {}); d.roads.push(r); return r; };

  // Рельеф
  d.terrain.push(makeTerrain('park', P([[860, 70], [1130, 60], [1150, 300], [870, 315]]), { name: 'Парк Победы', smooth: false }));
  d.terrain.push(makeTerrain('lake', P([[930, 130], [1010, 110], [1070, 150], [1060, 230], [990, 250], [935, 215]]), { name: 'оз. Круглое' }));
  d.terrain.push(makeTerrain('river', P([[0, 560], [300, 610], [600, 540], [900, 630], [1200, 585]]), { name: 'р. Быстрая', width: 42 }));
  d.terrain.push(makeTerrain('forest', P([[20, 650], [190, 640], [360, 690], [350, 785], [30, 790]]), { name: 'Сосновый бор' }));
  d.terrain.push(makeTerrain('sand', P([[860, 660], [1000, 650], [1060, 690], [880, 700]]), { name: 'Пляж' }));
  d.terrain.push(makeTerrain('plaza', P([[440, 160], [540, 160], [540, 230], [440, 230]]), { name: 'Площадь Ленина', smooth: false }));

  // Дороги (общие узлы = перекрёстки)
  const mira = road([[0, 300], [200, 300], [300, 300], [420, 300], [560, 300], [700, 360], [820, 360], [1200, 360]], 'avenue', 'пр. Мира', { radius: 60 });
  road([[420, 40], [420, 140], [420, 300], [420, 460], [420, 780]], 'street', 'ул. Центральная');
  road([[200, 40], [200, 140], [200, 300]], 'street', 'ул. Западная');
  road([[60, 140], [200, 140], [300, 140], [420, 140], [760, 140], [820, 220], [820, 360]], 'street', 'ул. Северная', { radius: 30 });
  road([[300, 140], [300, 300]], 'lane', 'пер. Тихий');
  road([[420, 460], [700, 460], [820, 360]], 'street', 'ул. Южная', { radius: 30 });
  road([[860, 320], [920, 290], [1000, 300], [1080, 280], [1140, 320]], 'path', 'аллея');

  // Железная дорога: переезд через ул. Центральную (пересечение без общего узла — переезд, а не перекрёсток)
  d.railways.push(makeRailway(P([[0, 505], [300, 500], [600, 482], [900, 500], [1200, 472]]), 'main', 'Ж/д Северная'));

  // Здания
  const B = (t, x, y, rot = 0) => d.buildings.push(makeBuilding(t, x, y, rot));
  // rot=0 — «фасад» (локальная -Y) смотрит на север
  B('bt_khrush', 250, 279, 180); B('bt_khrush', 250, 162);
  B('bt_khrush', 330, 220, 270); B('bt_khrush', 395, 220, 90);
  B('bt_panel9', 620, 165); B('bt_panel9', 630, 262, 180);
  B('bt_shop', 495, 270, 180);
  B('bt_khrush', 490, 381); B('bt_khrush', 600, 381); B('bt_khrush', 490, 441, 180); B('bt_khrush', 600, 441, 180);
  for (let y = 650; y <= 750; y += 25) { B('bt_house', 437, y, 270); B('bt_house', 403, y, 90); }
  d.buildings[d.buildings.length - 1].overrides = { color: '#d98f7a', floors: 1 }; // пример переопределения

  // Объекты: фонари вдоль проспекта (ассеты — библиотека js/assets.js)
  d.objects.push(...objectsAlongRoad(d, mira, 'street_lamp', { step: 35 }));

  // Районы
  d.districts.push(makeDistrict(P([[180, 20], [790, 20], [790, 330], [700, 330], [700, 500], [180, 500]]), 'Центр', '#e0603a'));
  d.districts.push(makeDistrict(P([[0, 620], [1200, 610], [1200, 800], [0, 800]]), 'Заречье', '#3a7be0'));
  d.districts.push(makeDistrict(P([[840, 40], [1180, 40], [1180, 340], [840, 340]]), 'Озёрный', '#1f9e6e'));
  return d;
}
