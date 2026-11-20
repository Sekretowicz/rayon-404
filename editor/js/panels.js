'use strict';
// Боковые панели: инструменты, слои, типы зданий, свойства.

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

// Живое редактирование: один шаг undo на серию правок в одном поле
let editSession = false;
function live(fn, after) {
  return ev => {
    if (!editSession) { pushUndo(); editSession = true; }
    fn(ev);
    changed();
    if (after) after();
  };
}
document.addEventListener('focusout', () => { editSession = false; });

const fmt = v => (typeof v === 'number' ? String(Math.round(v * 100) / 100) : (v ?? ''));
const row = (label, ...ctrl) => h('label', { class: 'row' }, h('span', { class: 'lbl' }, label), h('span', { class: 'ctl' }, ...ctrl));

function numInput(get, set, o = {}) {
  const inp = h('input', { type: 'number', value: o.digits ? String(+(+get()).toFixed(o.digits)) : fmt(get()), step: o.step ?? 1, min: o.min, max: o.max, disabled: o.disabled });
  inp.addEventListener('input', live(() => { const v = parseFloat(inp.value); if (!isNaN(v)) set(v); }, o.live));
  inp.addEventListener('change', () => { editSession = false; if (o.after) o.after(); });
  return inp;
}
const num = (label, get, set, o) => row(label, numInput(get, set, o));

function text(label, get, set, o = {}) {
  const inp = h('input', { type: 'text', value: get() ?? '', placeholder: o.placeholder || '' });
  inp.addEventListener('input', live(() => set(inp.value), o.live));
  inp.addEventListener('change', () => { editSession = false; if (o.after) o.after(); });
  return row(label, inp);
}

function selectInput(options, get, set, o = {}) {
  const s = h('select', { disabled: o.disabled }, Object.entries(options).map(([k, v]) => h('option', { value: k }, typeof v === 'string' ? v : v.label)));
  s.value = get();
  s.addEventListener('change', () => { pushUndo(); set(s.value); changed(); editSession = false; if (o.after) o.after(); });
  return s;
}
const select = (label, options, get, set, o) => row(label, selectInput(options, get, set, o));

function colorInput(get, set, o = {}) {
  const inp = h('input', { type: 'color', value: get() || '#cccccc', disabled: o.disabled });
  inp.addEventListener('input', live(() => set(inp.value), o.live));
  inp.addEventListener('change', () => { editSession = false; if (o.after) o.after(); });
  return inp;
}
const color = (label, get, set, o) => row(label, colorInput(get, set, o));

function check(label, get, set, o = {}) {
  const c = h('input', { type: 'checkbox', checked: !!get() });
  c.addEventListener('change', () => { pushUndo(); set(c.checked); changed(); if (o.after) o.after(); });
  return h('label', { class: 'row check' }, c, h('span', {}, label));
}

const info = (label, value) => h('div', { class: 'row info' }, h('span', { class: 'lbl' }, label), h('span', { class: 'val' }, value));
const btn = (label, onclick, cls = '') => h('button', { class: cls, onclick, type: 'button' }, label);
const sub = title => h('div', { class: 'subhead' }, title);

function parseVal(s) {
  if (/^-?\d+(\.\d+)?$/.test(s.trim())) return parseFloat(s);
  if (s === 'true') return true;
  if (s === 'false') return false;
  return s;
}

// Редактор произвольных свойств (метаданные для движка)
function propsEditor(obj, title = 'Свойства для движка', inherited) {
  obj.props = obj.props || {};
  const box = h('div', { class: 'props-ed' });
  const draw = () => {
    box.innerHTML = '';
    box.append(sub(title));
    if (inherited) for (const [k, v] of Object.entries(inherited)) {
      if (k in obj.props) continue;
      box.append(h('div', { class: 'kv inherited', title: 'Наследуется от типа' }, h('input', { value: k, disabled: true }), h('input', { value: String(v), disabled: true }),
        btn('✎', () => { pushUndo(); obj.props[k] = v; changed(); draw(); }, 'mini')));
    }
    for (const k of Object.keys(obj.props)) {
      const kIn = h('input', { value: k, placeholder: 'ключ' });
      const vIn = h('input', { value: String(obj.props[k]), placeholder: 'значение' });
      kIn.addEventListener('change', () => {
        const nk = kIn.value.trim();
        if (!nk || nk === k) return;
        pushUndo();
        const entries = Object.entries(obj.props).map(([kk, vv]) => [kk === k ? nk : kk, vv]);
        obj.props = Object.fromEntries(entries);
        changed(); draw();
      });
      vIn.addEventListener('input', live(() => { obj.props[k] = parseVal(vIn.value); }));
      box.append(h('div', { class: 'kv' }, kIn, vIn, btn('×', () => { pushUndo(); delete obj.props[k]; changed(); draw(); }, 'mini')));
    }
    box.append(btn('＋ свойство', () => {
      pushUndo();
      let k = 'key', i = 1;
      while (k in obj.props) k = 'key' + (++i);
      obj.props[k] = '';
      changed(); draw();
    }, 'mini wide'));
  };
  draw();
  return box;
}

// ---------- левая панель ----------
const TOOLS = [
  { id: 'select', label: 'Выбор', ic: '↖', key: 'V' },
  { id: 'lasso', label: 'Лассо', ic: '➰', key: 'L' },
  { id: 'road', label: 'Дорога', ic: '═', key: 'R' },
  { id: 'terrain', label: 'Рельеф', ic: '≈', key: 'T' },
  { id: 'building', label: 'Здание', ic: '▣', key: 'B' },
  { id: 'object', label: 'Объект', ic: '✦', key: 'O' },
  { id: 'fence', label: 'Забор', ic: '▦', key: 'W' },
  { id: 'district', label: 'Район', ic: '⬡', key: 'D' },
  { id: 'ruler', label: 'Линейка', ic: '📏', key: 'M' },
  { id: 'pan', label: 'Рука', ic: '✋', key: 'H' },
];

function renderTools() {
  const box = $('#tools');
  box.innerHTML = '';
  for (const t of TOOLS) {
    box.append(h('button', { class: 'tool' + (App.ui.tool === t.id ? ' active' : ''), title: `${t.label} (${t.key})`, onclick: () => setTool(t.id) },
      h('span', { class: 'ic' }, t.ic), h('span', {}, t.label), h('span', { class: 'k' }, t.key)));
  }
}

function setUi(fn) { return v => { fn(v); saveLocal(); requestRender(); }; }

function renderToolOptions() {
  const box = $('#toolOptions');
  box.innerHTML = '';
  const ui = App.ui, t = ui.tool;
  const s = (label, options, get, set) => {
    const el = h('select', {}, Object.entries(options).map(([k, v]) => h('option', { value: k }, typeof v === 'string' ? v : (v.label || v.name))));
    el.value = get();
    el.addEventListener('change', () => { set(el.value); saveLocal(); requestRender(); renderToolOptions(); });
    return row(label, el);
  };
  const hint = txt => h('p', { class: 'hint' }, txt);
  // число настройки инструмента (не документа: без undo)
  const uiNum = (label, get, set, step) => {
    const inp = h('input', { type: 'number', value: fmt(get()), step });
    inp.addEventListener('change', () => { const v = parseFloat(inp.value); if (!isNaN(v)) { set(v); saveLocal(); } inp.value = fmt(get()); });
    return row(label, inp);
  };
  box.append(h('h3', {}, 'Параметры инструмента'));
  if (t === 'select' || t === 'lasso') {
    box.append(s('Что считать попавшим', { inside: 'целиком внутри (дома и объекты — по центру)', touch: 'хоть частью (дороги, контуры, дома)' }, () => ui.selMode || 'inside', v => ui.selMode = v));
    box.append(h('div', { class: 'btns' }, btn('Инвертировать', () => Sel.invert()), btn('Такие же', () => Sel.selectSimilar()),
      btn('Внутри контура', () => Sel.selectInsideShape()), btn('К выделению', () => Sel.zoomToSelection())));
    box.append(hint(t === 'lasso'
      ? 'Обведите область, не отпуская кнопку, — или щёлкайте по точкам: клик у первой точки, Enter или двойной щелчок замыкают контур. Shift — добавить, Alt — вычесть, Backspace — убрать точку, Esc — отмена.'
      : 'Клик — выбрать, Shift — добавить, рамка — выделить несколько (Alt — вычесть). Ctrl+перетаскивание — лассо. Тяните узлы; двойной клик по линии — новый узел; Alt+клик по узлу — удалить его.'));
  } else if (t === 'ruler') {
    box.append(hint('Щелчками отмечайте точки — показываются длины звеньев и общая длина. Esc или Рука — очистить.'));
  } else if (t === 'road') {
    box.append(s('Тип дороги', ROAD_PRESETS, () => ui.roadPreset, v => ui.roadPreset = v));
    const p = ROAD_PRESETS[ui.roadPreset];
    box.append(hint(`${p.width} м, полос: ${p.lanes}, тротуар ${p.sidewalk} м, ${DIRECTIONS[p.direction].toLowerCase()}. Клики — точки, двойной клик / Enter / ПКМ — завершить. Shift — угол кратный 15°. Узлы и линии других дорог притягивают — так получаются перекрёстки.`));
  } else if (t === 'terrain') {
    box.append(s('Тип', TERRAIN_KINDS, () => ui.terrainKind, v => ui.terrainKind = v));
    box.append(hint(TERRAIN_KINDS[ui.terrainKind].shape === 'line'
      ? 'Линейный объект: ширина задаётся в свойствах. Двойной клик / Enter — завершить.'
      : 'Контур: клик по первой точке, Enter или двойной клик — замкнуть.'));
  } else if (t === 'building') {
    const types = Object.fromEntries(App.doc.buildingTypes.map(x => [x.id, x.name]));
    box.append(s('Тип здания', types, () => ui.currentType, v => ui.currentType = v));
    const c = h('input', { type: 'checkbox', checked: ui.alignToRoad });
    c.addEventListener('change', () => { ui.alignToRoad = c.checked; saveLocal(); });
    box.append(h('label', { class: 'row check' }, c, h('span', {}, 'Фасадом к ближайшей дороге')));
    box.append(hint(`Поворот без дороги: ${ui.placeRot}° (Q / E). Alt — ставить без выравнивания.`));
  } else if (t === 'object') {
    if (!ObjLib.loaded) {
      box.append(hint('Библиотека ассетов не загружена: ' + (ObjLib.error || '…') + '. Откройте редактор через сервер из корня игры или загрузите файл каталога.'),
        h('div', { class: 'btns' }, btn('Библиотека ассетов…', () => $('#libInput').click())));
      return;
    }
    // палитра: ассеты по категориям, значок — сам рисунок ассета
    const cats = {};
    for (const id of ObjLib.ids()) (cats[ObjLib.get(id).category || 'Разное'] ||= []).push(id);
    for (const [cat, ids] of Object.entries(cats)) {
      box.append(h('div', { class: 'subhead' }, cat));
      const grid = h('div', { class: 'asset-grid' });
      for (const id of ids) {
        const a = ObjLib.get(id), b = h('button', { class: 'asset' + (ui.objAsset === id ? ' active' : ''), type: 'button', title: `${a.name} (${id})`,
          onclick: () => { ui.objAsset = id; saveLocal(); renderToolOptions(); } });
        b.innerHTML = assetIcon(id, 30);
        b.append(h('span', {}, a.name));
        grid.append(b);
      }
      box.append(grid);
    }
    const c = h('input', { type: 'checkbox', checked: ui.alignToRoad });
    c.addEventListener('change', () => { ui.alignToRoad = c.checked; saveLocal(); });
    box.append(h('label', { class: 'row check' }, c, h('span', {}, 'У бордюра ближайшей дороги, лицом к ней')));
    box.append(uiNum('От края дороги, м', () => ui.objCurb, v => ui.objCurb = v, 0.1));
    box.append(hint(`Поворот без дороги: ${ui.placeRot}° (Q / E). Alt — ставить без выравнивания.`));
    box.append(h('div', { class: 'subhead' }, 'Вдоль выделенных дорог'));
    box.append(uiNum('Шаг, м', () => ui.objStep, v => ui.objStep = Math.max(2, v), 5));
    box.append(s('Стороны', { both: 'обе (вразбежку)', right: 'справа по ходу точек', left: 'слева по ходу точек' }, () => ui.objSides, v => ui.objSides = v));
    box.append(h('div', { class: 'btns' }, btn('Расставить вдоль дорог', placeAlongSelectedRoads, 'primary')));
    box.append(hint('Выделите дороги инструментом «Выбор» (Shift — несколько), затем нажмите кнопку. Точки на проезжей части других дорог и внутри зданий пропускаются.'));
  } else if (t === 'fence') {
    if (!ObjLib.loaded) { box.append(hint('Библиотека ассетов не загружена: ' + (ObjLib.error || '…'))); return; }
    const ids = chainAssets();
    if (!ids.length) { box.append(hint('В библиотеке нет ассетов-секций (поле chain в objects.json).')); return; }
    if (!ids.includes(ui.fenceAsset)) ui.fenceAsset = ids[0];
    const grid = h('div', { class: 'asset-grid' });
    for (const id of ids) {
      const a = ObjLib.get(id), b = h('button', { class: 'asset' + (ui.fenceAsset === id ? ' active' : ''), type: 'button', title: `${a.name} (${id})`,
        onclick: () => { ui.fenceAsset = id; saveLocal(); renderToolOptions(); } });
      b.innerHTML = assetIcon(id, 30);
      b.append(h('span', {}, a.name));
      grid.append(b);
    }
    box.append(grid);
    box.append(s('Как ставить', { links: 'звено за звеном', path: 'по ломаной' }, () => ui.fenceMode, v => ui.fenceMode = v, { after: renderToolOptions }));
    const c = h('input', { type: 'checkbox', checked: ui.fenceSnap });
    c.addEventListener('change', () => { ui.fenceSnap = c.checked; saveLocal(); });
    box.append(h('label', { class: 'row check' }, c, h('span', {}, 'Прилипать к дорогам')));
    if (ui.fenceMode !== 'links') box.append(uiNum('От края тротуара, м', () => ui.fenceOff, v => ui.fenceOff = v, 0.1));
    const fl = h('input', { type: 'checkbox', checked: ui.fenceFlip });
    fl.addEventListener('change', () => { ui.fenceFlip = fl.checked; saveLocal(); });
    box.append(h('label', { class: 'row check' }, fl, h('span', {}, 'Лицом наоборот')));
    box.append(hint(ui.fenceMode === 'links' ? 'Первый клик — начало (у дороги — вдоль края тротуара; у конца стоящей секции — продолжить её). Каждый следующий клик — одно звено от конца предыдущего в сторону курсора; Shift — углы по 15°, Backspace — убрать звено, Enter / ПКМ / двойной клик — готово. Звенья можно вести куда угодно — по кругу, зигзагом. Alt — без привязки.' : 'Клик — точка забора, Enter / двойной клик / ПКМ — готово, клик по первой точке (от трёх) — замкнуть. Две точки у одной стороны одной дороги — забор идёт вдоль неё по изгибам. Alt — точка без привязки к дороге, Shift — углы по 15°, Backspace — убрать точку. Секции — обычные объекты: ломаются по отдельности; цепочка выделяется целиком кнопкой в панели секции.'));
  } else if (t === 'district') {
    box.append(row('Цвет', (() => { const c = h('input', { type: 'color', value: ui.districtColor }); c.addEventListener('input', () => { ui.districtColor = c.value; saveLocal(); }); return c; })()));
    box.append(hint('Обведите район. Районы — оверлей: не мешают выбирать объекты под ними, выбираются за границу или подпись.'));
  } else if (t === 'pan') {
    box.append(hint('Перетаскивание карты. Также работает средняя / правая кнопка мыши и пробел.'));
  }
}

const LAYER_NAMES = { districts: 'Районы (оверлей)', labels: 'Подписи', objects: 'Объекты', buildings: 'Здания', roads: 'Дороги', terrain: 'Рельеф', grid: 'Сетка', underlay: 'Подложка' };

function renderLayers() {
  const box = $('#layers');
  box.innerHTML = '';
  for (const [k, name] of Object.entries(LAYER_NAMES)) {
    const st = App.ui.layers[k];
    const lockable = k !== 'labels' && k !== 'grid' && k !== 'underlay';
    const eye = h('button', { class: 'mini icon' + (st.visible ? '' : ' off'), title: 'Показать / скрыть', onclick: () => { st.visible = !st.visible; layerChanged(); } }, st.visible ? '👁' : '—');
    const lock = lockable ? h('button', { class: 'mini icon lock' + (st.locked ? ' on' : ''), title: 'Заблокировать от выбора', onclick: () => { st.locked = !st.locked; layerChanged(); } }, st.locked ? '🔒' : '🔓') : h('span', { class: 'mini-spacer' });
    let count = '';
    if (k === 'roads') count = App.doc.roads.length; else if (k === 'terrain') count = App.doc.terrain.length;
    else if (k === 'buildings') count = App.doc.buildings.length; else if (k === 'districts') count = App.doc.districts.length;
    else if (k === 'objects') count = App.doc.objects.length;
    else if (k === 'underlay') count = (App.doc.meta.underlays || []).length;
    box.append(h('div', { class: 'layer-row' + (st.visible ? '' : ' hidden') }, eye, h('span', { class: 'lname' }, name), h('span', { class: 'cnt' }, count), lock));
    if (k === 'underlay') {
      for (const u of App.doc.meta.underlays || []) {
        box.append(h('div', { class: 'ul-item' + (App.sel.includes(u.id) ? ' active' : ''), title: 'Открыть настройки подложки',
          onclick: () => { App.sel = [u.id]; App.activeNode = null; selectionChanged(); } },
          h('span', { class: 'tname' }, u.name || u.id), u.locked ? '🔒' : '', u.visible === false ? '—' : ''));
      }
      box.append(btn('＋ картинка-подложка…', () => cmdAddUnderlay(), 'mini ul-add'));
    }
  }
}
function layerChanged() {
  sceneDirty = true;
  App.sel = App.sel.filter(id => { const it = App.find(id); return it && (it.kind === 'btype' || App.ui.layers[LAYER_OF[it.kind]].visible); });
  renderLayers(); renderProps(); saveLocal(); requestRender();
}

function renderTypes() {
  const box = $('#types');
  box.innerHTML = '';
  const counts = {};
  App.doc.buildings.forEach(b => counts[b.typeId] = (counts[b.typeId] || 0) + 1);
  for (const t of App.doc.buildingTypes) {
    const active = App.sel.length === 1 && App.sel[0] === t.id;
    box.append(h('div', {
      class: 'type-item' + (active ? ' active' : '') + (App.ui.currentType === t.id ? ' current' : ''),
      onclick: () => { App.ui.currentType = t.id; App.sel = [t.id]; App.activeNode = null; selectionChanged(); renderToolOptions(); },
      ondblclick: () => { App.ui.currentType = t.id; setTool('building'); },
      title: 'Клик — редактировать тип, двойной клик — ставить такие здания',
    }, h('span', { class: 'swatch', style: `background:${t.color}` }), h('span', { class: 'tname' }, t.name),
      h('span', { class: 'tmeta' }, `${t.floors} эт.`), h('span', { class: 'cnt' }, counts[t.id] || 0)));
  }
  renderLayers();
}

function addType(from) {
  pushUndo();
  const t = makeBuildingType(from ? { ...JSON.parse(JSON.stringify(from)), id: uid('bt'), name: from.name + ' (копия)' } : {});
  App.doc.buildingTypes.push(t);
  App.ui.currentType = t.id;
  App.sel = [t.id];
  selectionChanged(); changed(); renderToolOptions();
  return t;
}

// ---------- свойства ----------
function updateHint() {
  if (App.calib) { $('#stHint').textContent = 'Калибровка: две точки с известным расстоянием · Esc — отмена'; return; }
  const m = {
    select: 'Выбор: клик / рамка (Alt — вычесть) · Ctrl+перетаскивание — лассо · Del — удалить · Ctrl+D/C/V — дублировать/копировать/вставить · Ctrl+I — инверсия · Z — к выделению',
    lasso: App.lasso && App.lasso.mode === 'poly' ? 'Лассо по точкам: клик — точка · клик у первой точки / Enter / двойной щелчок — замкнуть · Backspace — назад · Esc — отмена' : 'Лассо: ведите с зажатой кнопкой или щёлкайте по точкам · Shift — добавить · Alt — вычесть',
    ruler: App.ruler ? `Линейка: ${Sel.rulerLength().toFixed(1)} м · клик — следующая точка · Esc — очистить` : 'Линейка: клик — первая точка',
    road: App.drawing ? 'Клик — точка · Enter / двойной клик / ПКМ — завершить · Backspace — убрать точку · Esc — отмена' : 'Клик — начать дорогу',
    terrain: App.drawing ? 'Клик — точка · Enter — завершить · Backspace — убрать точку · Esc — отмена' : 'Клик — начать контур',
    district: App.drawing ? 'Клик — точка · клик по первой точке / Enter — замкнуть · Esc — отмена' : 'Клик — начать границу района',
    building: 'Клик — поставить здание · Q/E — поворот · Alt — без выравнивания по дороге',
    fence: App.drawing ? 'Клик — точка · Enter / двойной клик / ПКМ — завершить · клик по первой точке — замкнуть · Alt — без привязки к дороге · Backspace — убрать точку · Esc — отмена' : 'Клик — начать забор (у дороги прилипает к краю тротуара)',
    object: 'Клик — поставить объект · Q/E — поворот · Alt — без выравнивания по дороге',
    pan: 'Тяните карту · колесо — масштаб',
  };
  $('#stHint').textContent = m[App.ui.tool] || '';
}

function renderAllPanels() {
  $('#mapName').value = App.doc.meta.name;
  renderTools(); renderToolOptions(); renderTypes(); renderProps();
}

$('#mapName').addEventListener('input', live(() => { App.doc.meta.name = $('#mapName').value; }));

function renderProps() {
  const P = $('#props'), title = $('#propTitle');
  P.innerHTML = '';
  if (App.sel.length === 0) { title.textContent = 'Карта'; return mapPanel(P); }
  if (App.sel.length > 1) { title.textContent = `Выбрано объектов: ${App.sel.length}`; return multiPanel(P); }
  const it = App.find(App.sel[0]);
  if (!it) { App.sel = []; return renderProps(); }
  ({ road: roadPanel, terrain: terrainPanel, building: buildingPanel, object: objectPanel, district: districtPanel, btype: typePanel, underlay: underlayPanel })[it.kind](P, it.obj, title);
}

function mapPanel(P) {
  const d = App.doc, m = d.meta;
  P.append(
    text('Название', () => m.name, v => { m.name = v; $('#mapName').value = v; }),
    num('Ширина, м', () => m.width, v => m.width = Math.max(50, v), { step: 50 }),
    num('Высота, м', () => m.height, v => m.height = Math.max(50, v), { step: 50 }),
    num('Шаг сетки, м', () => m.gridSize, v => m.gridSize = Math.max(0.5, v), { step: 0.5 }),
    sub('Состав'),
    info('Дорог', `${d.roads.length} (${Math.round(d.roads.reduce((s, r) => s + Geo.length(R.roadSamples(r)), 0))} м)`),
    info('Объектов рельефа', d.terrain.length),
    info('Зданий / типов', `${d.buildings.length} / ${d.buildingTypes.length}`),
    info('Районов', d.districts.length),
    info('Объектов', d.objects.length),
    info('Формат', `citymap v${d.version} · м, x→ y↓`),
    h('div', { class: 'btns' }, btn('Новая карта', cmdNew), btn('Демо-город', cmdDemo), btn('Проверить формат', cmdValidate)),
    sub('Карта по картинке'),
    h('p', { class: 'hint' }, 'Создайте новую карту, добавьте подложку, откалибруйте масштаб по известному расстоянию и подгоните размер карты. Потом обводите дороги, кварталы и воду инструментами.'),
    h('div', { class: 'btns' }, btn('＋ Подложка…', () => cmdAddUnderlay())),
    sub('Библиотека ассетов объектов'),
    info('Источник', ObjLib.loaded ? `${ObjLib.source} · ${ObjLib.ids().length} шт.` : (ObjLib.error || 'не загружена')),
    h('div', { class: 'btns' }, btn('Загрузить файл библиотеки…', () => $('#libInput').click())),
    sub('Горячие клавиши'),
    h('div', { class: 'keys' },
      ...[['V L R T B O W D M H', 'инструменты (L — лассо, W — забор, M — линейка)'], ['Колесо / ПКМ / пробел', 'масштаб и сдвиг'], ['F', 'вписать карту'], ['G', 'привязка к сетке'],
        ['Ctrl+Z / Ctrl+Shift+Z', 'отмена / повтор'], ['Ctrl+D', 'дублировать'], ['Ctrl+C / X / V', 'копировать / вырезать / вставить к курсору'], ['Ctrl+A / Ctrl+I', 'выделить всё / инвертировать'], ['Shift+A', 'выделить такие же'], ['I', 'выделить всё внутри выбранного контура'], ['Z', 'приблизить к выделению'], ['Ctrl+перетаскивание', 'лассо из «Выбора»'], ['1–7', 'слои: рельеф, дороги, здания, объекты, районы, подписи, сетка'], ['Del', 'удалить объект / узел'],
        ['Q / E (+Shift)', 'поворот на 15° (1°)'], ['Стрелки (+Shift)', 'сдвиг на шаг сетки'], ['Ctrl+S', 'сохранить JSON']]
        .map(([k, v]) => h('div', {}, h('kbd', {}, k), ' ', v))),
  );
}

function multiPanel(P) {
  const items = App.sel.map(id => App.find(id)).filter(Boolean);
  const by = {};
  items.forEach(it => by[it.kind] = (by[it.kind] || 0) + 1);
  const names = { road: 'Дорог', terrain: 'Рельефа', building: 'Зданий', object: 'Объектов', district: 'Районов', btype: 'Типов' };
  P.append(h('div', { class: 'btns' }, btn('Инвертировать', () => Sel.invert()), btn('Такие же', () => Sel.selectSimilar()), btn('К выделению', () => Sel.zoomToSelection())));
  for (const [k, n] of Object.entries(by)) P.append(info(names[k], n));
  const bs = items.filter(it => it.kind === 'building');
  if (bs.length && bs.length === items.length) {
    P.append(sub('Здания'));
    const types = Object.fromEntries(App.doc.buildingTypes.map(t => [t.id, t.name]));
    const same = bs.every(b => b.obj.typeId === bs[0].obj.typeId) ? bs[0].obj.typeId : '';
    const s = h('select', {}, h('option', { value: '' }, '— разные —'), Object.entries(types).map(([k, v]) => h('option', { value: k }, v)));
    s.value = same;
    s.addEventListener('change', () => { if (!s.value) return; pushUndo(); bs.forEach(b => b.obj.typeId = s.value); changed(); renderTypes(); });
    P.append(row('Сменить тип', s));
    P.append(h('div', { class: 'btns' }, btn('⟲ 15°', () => rotateSelected(-15)), btn('⟳ 15°', () => rotateSelected(15)),
      btn('Сбросить переопределения', () => { pushUndo(); bs.forEach(b => b.obj.overrides = {}); changed(); })));
  }
  P.append(h('div', { class: 'btns' }, btn('Копировать', () => Sel.copy(false)), btn('Дублировать', duplicateSelection), btn('Удалить', deleteSelection, 'danger')));
}

function nodeSection(P, ob, kind) {
  const i = App.activeNode;
  if (i === null || !ob.points[i]) return;
  const p = ob.points[i];
  P.append(sub(`Узел №${i + 1} из ${ob.points.length}`));
  P.append(num('X', () => p.x, v => p.x = v, { step: 0.5 }), num('Y', () => p.y, v => p.y = v, { step: 0.5 }));
  if (kind === 'road' && ob.corner === 'fillet') {
    const own = p.r !== undefined;
    const c = h('input', { type: 'checkbox', checked: own });
    c.addEventListener('change', () => { pushUndo(); if (c.checked) p.r = ob.radius; else delete p.r; changed(); renderProps(); });
    P.append(row('Свой радиус', c, numInput(() => own ? p.r : ob.radius, v => p.r = Math.max(0, v), { disabled: !own, step: 1 })));
  }
  P.append(h('div', { class: 'btns' }, btn('Удалить узел', () => deleteNode(App.find(ob.id), i), 'danger')));
}

function roadPanel(P, r, title) {
  title.textContent = 'Дорога';
  const L = Geo.length(R.roadSamples(r));
  P.append(
    text('Название', () => r.name, v => r.name = v, { placeholder: 'ул. …' }),
    select('Шаблон', Object.assign({ custom: 'Свой' }, ROAD_PRESETS), () => ROAD_PRESETS[r.preset] ? r.preset : 'custom', v => {
      const p = ROAD_PRESETS[v];
      r.preset = v;
      if (p) for (const k of ['width', 'lanes', 'sidewalk', 'direction', 'surface', 'corner', 'radius']) r[k] = p[k];
    }, { after: renderProps }),
    num('Ширина проезжей, м', () => r.width, v => r.width = Math.max(1, v), { step: 0.5 }),
    num('Полос', () => r.lanes, v => r.lanes = Math.max(0, Math.round(v)), { min: 0, max: 12 }),
    num('Тротуар, м', () => r.sidewalk, v => r.sidewalk = Math.max(0, v), { step: 0.5 }),
    select('Покрытие', ROAD_SURFACES, () => r.surface, v => r.surface = v),
    sub('Направление движения'),
    select('Движение', DIRECTIONS, () => r.direction, v => r.direction = v),
    h('div', { class: 'btns' }, btn('⇄ Развернуть направление точек', () => { pushUndo(); r.points.reverse(); App.activeNode = null; changed(); renderProps(); })),
    sub('Геометрия'),
    select('Углы', CORNER_MODES, () => r.corner, v => r.corner = v, { after: renderProps }),
  );
  if (r.corner === 'fillet') P.append(num('Радиус, м', () => r.radius, v => r.radius = Math.max(0, v), { step: 1 }));
  P.append(info('Длина', `${L.toFixed(1)} м`), info('Узлов', r.points.length));
  nodeSection(P, r, 'road');
  P.append(propsEditor(r));
  P.append(h('div', { class: 'btns' }, btn('Дублировать', duplicateSelection), btn('Удалить дорогу', () => { App.activeNode = null; deleteSelection(); }, 'danger')));
}

function terrainPanel(P, t, title) {
  const k = TERRAIN_KINDS[t.kind] || TERRAIN_KINDS.park;
  title.textContent = 'Рельеф: ' + k.label;
  const same = Object.fromEntries(Object.entries(TERRAIN_KINDS).filter(([, v]) => v.shape === k.shape));
  const pts = R.terrainSamples(t);
  P.append(
    text('Название', () => t.name, v => t.name = v),
    select('Тип', same, () => t.kind, v => t.kind = v, { after: renderProps }),
    check('Сглаживать контур (сплайн)', () => t.smooth, v => t.smooth = v),
  );
  if (k.shape === 'line') P.append(num('Ширина, м', () => t.width, v => t.width = Math.max(1, v), { step: 1 }));
  P.append(num('Отметка высоты, м', () => t.elevation ?? 0, v => t.elevation = v, { step: 0.5 }));
  P.append(k.shape === 'line' ? info('Длина', `${Geo.length(pts).toFixed(1)} м`) : info('Площадь', `${(Geo.area(pts) / 10000).toFixed(2)} га`));
  nodeSection(P, t, 'terrain');
  P.append(propsEditor(t));
  P.append(h('div', { class: 'btns' }, btn('Дублировать', duplicateSelection), btn('Удалить', () => { App.activeNode = null; deleteSelection(); }, 'danger')));
}

function districtPanel(P, d, title) {
  title.textContent = 'Район';
  const s = R.districtSamples(d);
  const inside = App.doc.buildings.filter(b => Geo.pointInPoly(b, s));
  const floorArea = inside.reduce((acc, b) => { const e = effectiveBuilding(App.doc, b); return acc + e.width * e.depth * e.floors; }, 0);
  P.append(
    text('Название', () => d.name, v => d.name = v),
    color('Цвет', () => d.color, v => d.color = v),
    check('Сглаживать границу', () => d.smooth, v => d.smooth = v),
    info('Площадь', `${(Geo.area(s) / 10000).toFixed(2)} га`),
    info('Зданий внутри', inside.length),
    info('Площадь этажей', `${Math.round(floorArea).toLocaleString('ru')} м²`),
    h('div', { class: 'btns' }, btn('Выделить здания района', () => { if (inside.length) { App.sel = inside.map(b => b.id); selectionChanged(); } })),
  );
  nodeSection(P, d, 'district');
  P.append(propsEditor(d));
  P.append(h('div', { class: 'btns' }, btn('Удалить район', () => { App.activeNode = null; deleteSelection(); }, 'danger')));
}

function buildingPanel(P, b, title) {
  const t = App.doc.buildingTypes.find(x => x.id === b.typeId);
  const e = effectiveBuilding(App.doc, b);
  title.textContent = 'Здание';
  const types = Object.fromEntries(App.doc.buildingTypes.map(x => [x.id, x.name]));
  P.append(
    row('Тип', selectInput(types, () => b.typeId, v => b.typeId = v, { after: () => { renderProps(); renderTypes(); } }),
      btn('↗', () => { App.sel = [b.typeId]; selectionChanged(); }, 'mini')),
    num('X', () => b.x, v => b.x = v, { step: 0.5 }),
    num('Y', () => b.y, v => b.y = v, { step: 0.5 }),
    num('Поворот, °', () => b.rot, v => b.rot = normRot(v), { step: 15 }),
    sub('Параметры (☐ — из типа, ☑ — своё значение)'),
  );
  for (const [f, def] of Object.entries(BUILDING_FIELDS)) {
    const own = b.overrides[f] !== undefined;
    const c = h('input', { type: 'checkbox', checked: own, title: 'Переопределить для этого здания' });
    c.addEventListener('change', () => {
      pushUndo();
      if (c.checked) b.overrides[f] = t ? t[f] : e[f]; else delete b.overrides[f];
      changed(); renderProps();
    });
    const get = () => own ? b.overrides[f] : (t ? t[f] : e[f]);
    const set = v => {
      if (f === 'floors') v = Math.max(1, Math.round(v));
      else if (def.type === 'number') v = Math.max(0.1, v);
      b.overrides[f] = v;
    };
    let ctl;
    if (def.type === 'number') ctl = numInput(get, set, { step: def.step, disabled: !own });
    else if (def.type === 'color') ctl = colorInput(get, set, { disabled: !own });
    else ctl = selectInput(def.options, get, set, { disabled: !own });
    P.append(h('label', { class: 'row ovr' + (own ? ' own' : '') }, h('span', { class: 'lbl' }, c, ' ', def.label), h('span', { class: 'ctl' }, ctl)));
  }
  P.append(info('Высота', `${e.height} м`), info('Площадь этажей', `${Math.round(e.width * e.depth * e.floors)} м²`));
  P.append(h('div', { class: 'btns' },
    btn('Сбросить переопределения', () => { pushUndo(); b.overrides = {}; changed(); renderProps(); }),
    btn('Сделать новым типом', () => {
      const nt = addType(Object.assign({}, t || {}, Object.fromEntries(Object.keys(BUILDING_FIELDS).map(k => [k, e[k]])), { name: e.typeName }));
      b.typeId = nt.id; b.overrides = {};
      App.sel = [b.id]; selectionChanged(); changed();
      toast(`Создан тип «${nt.name}», здание переведено на него`);
    })));
  baysSection(P, b, e);
  P.append(propsEditor(b, 'Свойства экземпляра', t && t.props));
  P.append(h('div', { class: 'btns' }, btn('Дублировать', duplicateSelection), btn('Удалить', deleteSelection, 'danger')));
}

// Въезды-гаражи здания (building.bays): здание снаружи остаётся цельным прямоугольником, ниши — места заезда внутрь (в игре — мастерская, склад)
function baysSection(P, b, e) {
  const list = b.bays || [];
  P.append(sub('Въезды (гаражи)'));
  list.forEach((y, i) => {
    const card = h('div', { class: 'baycard' + (App.activeNode === i ? ' act' : '') },
      h('div', { class: 'baytitle', onclick: () => { App.activeNode = App.activeNode === i ? null : i; renderProps(); requestRender(); } }, `Въезд ${i + 1} — ${BAY_SERVICES[(y.props && y.props.service) || ''] || y.props.service}`),
      select('Стена', BAY_SIDES, () => y.side, v => { y.side = v; y.offset = 0; }, { after: renderProps }),
      num('Смещение, м', () => y.offset, v => y.offset = round2(v), { step: 0.5 }),
      num('Ширина, м', () => y.width, v => y.width = Math.max(0.5, round2(v)), { step: 0.5 }),
      num('Глубина, м', () => y.depth, v => y.depth = Math.max(0.5, round2(v)), { step: 0.5 }),
      select('Назначение', Object.assign({}, BAY_SERVICES, y.props && y.props.service && !(y.props.service in BAY_SERVICES) ? { [y.props.service]: y.props.service } : {}),
        () => (y.props && y.props.service) || '', v => { y.props = y.props || {}; if (v) y.props.service = v; else delete y.props.service; }, { after: renderProps }),
      h('div', { class: 'btns' }, btn('Убрать въезд', () => { pushUndo(); b.bays.splice(i, 1); if (!b.bays.length) delete b.bays; App.activeNode = null; changed(); renderProps(); }, 'danger')));
    P.append(card);
  });
  P.append(h('div', { class: 'btns' }, btn('＋ Добавить въезд', () => {
    const y = makeBay({ depth: Math.min(6, Math.max(1, Math.floor(e.depth * 0.6))), props: list.length ? {} : { service: 'repaint' } });
    let side = 'front', off = freeBayOffset(e, list, side, y.width);
    for (const sd of ['back', 'right', 'left']) { if (off !== null) break; side = sd; off = freeBayOffset(e, list, side, y.width); }
    if (off === null) { toast('На стенах нет свободного места'); return; }
    Object.assign(y, { side, offset: off });
    pushUndo(); (b.bays = b.bays || []).push(y); App.activeNode = b.bays.length - 1; changed(); renderProps();
  })));
  P.append(h('p', { class: 'hint' }, 'Ниша — прямоугольник у стены, открытый наружу: снаружи здание остаётся цельным. Жёлтую ручку на стене можно тянуть вдоль неё и на другую стену. «Назначение» — props.service для игры (мастерская, склад).'));
}

// Объект-ассет: ассет, положение, сводка поведения из библиотеки и переопределения (props с путями light.color, breakable.hp…)
function objectPanel(P, o, title) {
  const a = ObjLib.get(o.asset), e = effectiveAsset(o);
  title.textContent = 'Объект';
  const ids = Object.fromEntries(ObjLib.ids().map(id => [id, ObjLib.get(id).name || id]));
  if (!a) ids[o.asset] = o.asset + ' (нет в библиотеке)';
  P.append(
    select('Ассет', ids, () => o.asset, v => o.asset = v, { after: renderProps }),
    num('X', () => o.x, v => o.x = round2(v), { step: 0.5 }),
    num('Y', () => o.y, v => o.y = round2(v), { step: 0.5 }),
    num('Поворот, °', () => o.rot, v => o.rot = normRot(v), { step: 15 }),
  );
  if (e) {
    const L = e.light, B = e.breakable, C = e.collider;
    P.append(sub('Поведение (из ассета с переопределениями)'),
      info('Твёрдый', C ? (C.shape === 'circle' ? `круг ⌀ ${round2(C.r_m * 2)} м` : `${C.size_m.join(' × ')} м`) : 'нет — проходимый'),
      info('Разрушаемый', B ? `прочность ${B.hp}` + (B.car_kmh != null ? `, машина сносит с ${B.car_kmh} км/ч` : '') + (B.respawn === false ? ', не восстанавливается' : ', восстанавливается за краем экрана') : 'нет'),
      info('Свет', L ? `${L.radius_m} м, ` + (L.on_from != null ? `с ${L.on_from} до ${L.on_to} ч` : 'когда темно') + (L.flicker ? `, мигает ${Math.round(L.flicker * 100)}%` : '') : 'нет'));
  }
  P.append(h('p', { class: 'hint' }, 'Переопределить поле ассета у этого объекта — ✎ у серой строки (или ключ вида light.color, breakable.hp, colors.pole). Значение false у раздела убирает его: light = false — фонарь без света, breakable = false — неразрушаемый.'));
  const chain = o.props && o.props.chain ? App.doc.objects.filter(q => q.props && q.props.chain === o.props.chain) : [];
  if (chain.length > 1) P.append(h('div', { class: 'btns' }, btn(`Выделить всю цепочку (${chain.length})`, () => { App.sel = chain.map(q => q.id); selectionChanged(); })));
  P.append(propsEditor(o, 'Переопределения и свойства', a ? assetScalars(a) : null));
  P.append(h('div', { class: 'btns' }, btn('Дублировать', duplicateSelection), btn('Удалить', deleteSelection, 'danger')));
}

function typePanel(P, t, title) {
  title.textContent = 'Тип здания';
  const inst = App.doc.buildings.filter(b => b.typeId === t.id);
  const upd = () => renderTypes();
  P.append(
    h('p', { class: 'hint' }, `Прототип. Изменения сразу применяются ко всем зданиям этого типа (${inst.length} шт.), кроме полей, переопределённых в конкретном здании.`),
    text('Название', () => t.name, v => t.name = v, { live: upd }),
    color('Цвет', () => t.color, v => t.color = v, { live: upd }),
    num('Ширина, м', () => t.width, v => t.width = Math.max(1, v), { step: 0.5 }),
    num('Глубина, м', () => t.depth, v => t.depth = Math.max(1, v), { step: 0.5 }),
    num('Этажей', () => t.floors, v => t.floors = Math.max(1, Math.round(v)), { live: upd }),
    num('Высота этажа, м', () => t.floorHeight, v => t.floorHeight = Math.max(1, v), { step: 0.1 }),
    select('Крыша', ROOF_TYPES, () => t.roof, v => t.roof = v),
    info('Высота', `${round2(t.floors * t.floorHeight)} м`),
    propsEditor(t, 'Свойства типа (наследуются)'),
    h('div', { class: 'btns' },
      btn(`Выделить все (${inst.length})`, () => { if (inst.length) { App.sel = inst.map(b => b.id); selectionChanged(); } }),
      btn('Ставить такие', () => { App.ui.currentType = t.id; setTool('building'); }),
      btn('Дублировать тип', () => addType(t)),
      btn('Удалить тип', () => deleteType(t), 'danger')),
  );
}

function underlayPanel(P, u, title) {
  title.textContent = 'Подложка';
  const hasImage = !!imageHref(u.src);
  const sizeM = () => `${(u.widthPx * u.metersPerPixel).toFixed(1)} × ${(u.heightPx * u.metersPerPixel).toFixed(1)} м`;
  // Поворот — вокруг центра картинки (в формате хранится поворот вокруг левого верхнего угла)
  const setRotation = v => {
    const c = underlayCenter(u);
    u.rotation = normRot(v);
    const c2 = underlayCenter(u);
    u.x = round2(u.x + c.x - c2.x); u.y = round2(u.y + c.y - c2.y);
  };
  const opacity = h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: u.opacity ?? 0.5 });
  opacity.addEventListener('input', live(() => { u.opacity = +opacity.value; }));
  P.append(
    text('Название', () => u.name, v => u.name = v, { after: renderLayers }),
    info('Файл', hasImage ? `${u.widthPx} × ${u.heightPx} пикс.` : 'не найден — укажите заново'),
    h('div', { class: 'btns' }, btn(hasImage ? 'Заменить файл…' : 'Указать файл…', () => cmdAddUnderlay(u.id), hasImage ? '' : 'primary')),
    sub('Масштаб и положение'),
    num('Метров в пикселе', () => u.metersPerPixel, v => { if (v > 0) u.metersPerPixel = v; }, { step: 0.001, digits: 6 }),
    info('Размер на карте', sizeM()),
    h('div', { class: 'btns' },
      btn('📏 Калибровать по двум точкам', () => startCalib(u.id), 'primary'),
      btn('Подогнать размер карты', () => fitMapToUnderlay(u))),
    h('p', { class: 'hint' }, 'Калибровка: щёлкните концы отрезка, длина которого известна (улица, квартал, масштабная линейка), и введите реальную длину. Калибруйте до обводки — объекты карты при этом не масштабируются.'),
    num('X левого верхнего, м', () => u.x, v => u.x = v, { step: 1 }),
    num('Y левого верхнего, м', () => u.y, v => u.y = v, { step: 1 }),
    num('Поворот, °', () => u.rotation || 0, setRotation, { step: 0.5 }),
    sub('Отображение'),
    row('Прозрачность', opacity),
    check('Показывать', () => u.visible !== false, v => u.visible = v, { after: renderLayers }),
    check('Зафиксировать (не выбирается щелчком по карте)', () => !!u.locked, v => u.locked = v, { after: renderLayers }),
    h('p', { class: 'hint' }, 'Подложка хранится в карте и встраивается в .citymap.json при сохранении. В экспорт для движка она не попадает.'),
    h('div', { class: 'btns' }, btn('Удалить подложку', deleteSelection, 'danger')),
  );
}
