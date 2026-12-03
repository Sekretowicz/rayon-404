'use strict';
// Состояние редактора, ввод мышью/клавиатурой, undo/redo, файлы.

const LS_DOC = 'citymap.doc.v1', LS_UI = 'citymap.ui.v1';

const App = {
  doc: null,
  ui: {
    tool: 'select', zoom: 1, tx: 0, ty: 0,
    snapGrid: true, snapNodes: true, alignToRoad: true, selMode: 'inside',
    layers: {
      terrain: { visible: true, locked: false }, roads: { visible: true, locked: false },
      buildings: { visible: true, locked: false }, objects: { visible: true, locked: false }, districts: { visible: true, locked: false },
      labels: { visible: true, locked: true }, grid: { visible: true, locked: true },
      underlay: { visible: true, locked: false },
    },
    roadPreset: 'street', terrainKind: 'lake', currentType: 'bt_khrush', placeRot: 0, districtColor: DISTRICT_COLORS[0],
    objAsset: 'street_lamp', objCurb: 0.6, objStep: 30, objSides: 'both',
    fenceAsset: 'fence_grille', fenceMode: 'links', fenceSnap: true, fenceOff: 0.5, fenceFlip: false,
  },
  sel: [], activeNode: null, drawing: null, drag: null, preview: null, ghost: null, snapHint: null, marquee: null, lasso: null, ruler: null, cursor: null,
  calib: null, undo: [], redo: [], spaceDown: false,
  find(id) {
    const d = this.doc;
    for (const [kind, list] of [['road', d.roads], ['terrain', d.terrain], ['building', d.buildings], ['object', d.objects || []], ['district', d.districts],
      ['btype', d.buildingTypes], ['underlay', d.meta.underlays || []]]) {
      const obj = list.find(o => o.id === id);
      if (obj) return { kind, obj, list };
    }
    return null;
  },
};

const LAYER_OF = { road: 'roads', terrain: 'terrain', building: 'buildings', object: 'objects', district: 'districts', underlay: 'underlay' };
const $ = s => document.querySelector(s);
const svg = $('#canvas'), gGround = $('#gGround'), gScene = $('#gScene'), gOverlay = $('#gOverlay'), gWorld = $('#world');
const gUnder = $('#gUnder'), gGrid = $('#gGrid');
const SVG_NS = 'http://www.w3.org/2000/svg';

// ---------- изображения подложек ----------
// В документе во время работы src = "mem:<ключ>", сами картинки лежат здесь и в IndexedDB.
// Так история отмены и автосохранение не копируют мегабайты. В файл картинка встраивается как data: URI.
const ImageStore = new Map();
let imagesVersion = 0;
const IDB = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      const rq = indexedDB.open('citymap', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('images');
      rq.onsuccess = () => res(this.db = rq.result);
      rq.onerror = () => rej(rq.error);
    });
  },
  async tx(mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const t = db.transaction('images', mode), st = t.objectStore('images');
      const out = fn(st);
      t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
      t.onerror = () => rej(t.error);
    });
  },
  put(key, val) { return this.tx('readwrite', st => st.put(val, key)).catch(() => {}); },
  del(key) { return this.tx('readwrite', st => st.delete(key)).catch(() => {}); },
  async all() {
    const db = await this.open();
    return new Promise((res, rej) => {
      const out = new Map(), rq = db.transaction('images').objectStore('images').openCursor();
      rq.onsuccess = () => { const c = rq.result; if (c) { out.set(c.key, c.value); c.continue(); } else res(out); };
      rq.onerror = () => rej(rq.error);
    });
  },
};

function storeImage(dataURL, name) {
  const key = uid('img');
  ImageStore.set(key, { dataURL, name });
  IDB.put(key, { dataURL, name });
  imagesVersion++;
  return 'mem:' + key;
}
function imageHref(src) {
  if (src && src.startsWith('mem:')) return (ImageStore.get(src.slice(4)) || {}).dataURL || '';
  return src || '';
}
// data: → mem: (после открытия файла)
function inflateImages(doc) {
  for (const u of doc.meta.underlays || []) if (typeof u.src === 'string' && u.src.startsWith('data:')) u.src = storeImage(u.src, u.name || '');
  return doc;
}
// mem: → data: (для сохранения в файл)
function deflateDoc(doc) {
  const d = JSON.parse(JSON.stringify(doc));
  for (const u of d.meta.underlays || []) {
    if (!u.src.startsWith('mem:')) continue;
    const img = ImageStore.get(u.src.slice(4));
    u.src = img ? img.dataURL : (u.name || 'missing');
  }
  return d;
}

let underSig = null;
function renderUnderlays() {
  const L = App.ui.layers.underlay, list = App.doc.meta.underlays || [];
  const sig = JSON.stringify([L.visible, imagesVersion, list]);
  if (sig === underSig) return;
  underSig = sig;
  gUnder.innerHTML = '';
  if (!L.visible) return;
  const el = (tag, attrs) => { const e = document.createElementNS(SVG_NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  for (const u of list) {
    if (u.visible === false) continue;
    const g = el('g', { transform: `translate(${u.x} ${u.y}) rotate(${u.rotation || 0}) scale(${u.metersPerPixel})` });
    const href = imageHref(u.src);
    const img = el('image', { width: u.widthPx, height: u.heightPx, preserveAspectRatio: 'none', opacity: u.opacity ?? 0.5 });
    if (href) img.setAttribute('href', href);
    if (u.locked) img.setAttribute('pointer-events', 'none'); else img.setAttribute('data-id', u.id);
    g.append(img);
    g.append(el('rect', { width: u.widthPx, height: u.heightPx, fill: href ? 'none' : 'rgba(255,122,26,.08)', stroke: href ? '#7b8190' : '#ff7a1a',
      'stroke-dasharray': '6 4', 'vector-effect': 'non-scaling-stroke', 'pointer-events': 'none' }));
    gUnder.append(g);
  }
}

function addUnderlayFromFile(file) {
  const rd = new FileReader();
  rd.onload = () => {
    const dataURL = rd.result, im = new Image();
    im.onload = () => {
      const relink = App.relinkId && App.find(App.relinkId);
      App.relinkId = null;
      pushUndo();
      const src = storeImage(dataURL, file.name);
      if (relink) {
        const u = relink.obj;
        // Сохраняем размер на карте, если поменялось разрешение файла
        if (u.widthPx !== im.naturalWidth) u.metersPerPixel = Math.round(u.metersPerPixel * u.widthPx / im.naturalWidth * 1e6) / 1e6;
        Object.assign(u, { src, name: file.name, widthPx: im.naturalWidth, heightPx: im.naturalHeight });
        toast('Файл подложки заменён');
      } else {
        const M = App.doc.meta, empty = !App.doc.roads.length && !App.doc.buildings.length && !App.doc.terrain.length;
        const mpp = Math.min(M.width / im.naturalWidth, M.height / im.naturalHeight);
        const u = { id: uid('u'), name: file.name, src, widthPx: im.naturalWidth, heightPx: im.naturalHeight,
          x: 0, y: 0, metersPerPixel: Math.round(mpp * 1e4) / 1e4, rotation: 0, opacity: 0.6, visible: true, locked: false };
        (M.underlays = M.underlays || []).push(u);
        App.sel = [u.id];
        toast(empty ? 'Подложка добавлена. Задайте масштаб по известному расстоянию — кнопка «Калибровать».'
          : 'Подложка добавлена поверх карты. Подвиньте её и откалибруйте масштаб.');
      }
      App.ui.layers.underlay.visible = true;
      selectionChanged(); changed(); renderLayers();
    };
    im.onerror = () => toast('Не удалось прочитать изображение');
    im.src = dataURL;
  };
  rd.readAsDataURL(file);
}
$('#underlayInput').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) addUnderlayFromFile(f); else App.relinkId = null; });
function cmdAddUnderlay(relinkId) { App.relinkId = relinkId || null; $('#underlayInput').click(); }

// ---------- калибровка масштаба по двум точкам ----------
function startCalib(id) {
  if (App.drawing) finishDrawing();
  App.calib = { id, pts: [], cursor: null };
  svg.dataset.calib = '1'; $('#viewport').dataset.calib = '1';
  $('#calibBanner').textContent = 'Калибровка: щёлкните две точки на подложке с известным расстоянием между ними · Esc — отмена';
  updateHint();
  requestRender();
}
function stopCalib() {
  App.calib = null;
  delete svg.dataset.calib; delete $('#viewport').dataset.calib;
  updateHint();
  requestRender();
}
function finishCalib() {
  const c = App.calib, it = App.find(c.id);
  const [a, b] = c.pts, d = Geo.dist(a, b);
  stopCalib();
  if (!it || d < 1e-3) return toast('Точки совпадают — калибровка отменена');
  const ans = prompt(`Сейчас между точками ${d.toFixed(2)} м.\nРеальное расстояние, м:`, d.toFixed(1));
  const D = parseFloat(String(ans ?? '').replace(',', '.'));
  if (!(D > 0)) return toast('Калибровка отменена');
  pushUndo();
  const u = it.obj, k = D / d;
  // Масштабируем вокруг первой точки: она остаётся на месте
  u.metersPerPixel = Math.round(u.metersPerPixel * k * 1e6) / 1e6;
  u.x = round2(a.x + k * (u.x - a.x));
  u.y = round2(a.y + k * (u.y - a.y));
  changed(); renderProps();
  toast(`Масштаб: ${u.metersPerPixel.toFixed(4)} м/пикс · подложка ${(u.widthPx * u.metersPerPixel).toFixed(0)} × ${(u.heightPx * u.metersPerPixel).toFixed(0)} м`);
}

function fitMapToUnderlay(u) {
  const c = underlayCorners(u);
  const minX = Math.min(...c.map(p => p.x)), minY = Math.min(...c.map(p => p.y));
  const hasObjects = App.doc.roads.length || App.doc.buildings.length || App.doc.terrain.length || App.doc.districts.length;
  pushUndo();
  if ((minX < 0 || minY < 0) && !hasObjects) { u.x = round2(u.x - Math.min(0, minX)); u.y = round2(u.y - Math.min(0, minY)); }
  else if (minX < 0 || minY < 0) toast('Часть подложки левее/выше начала карты — она останется за границей');
  const c2 = underlayCorners(u);
  App.doc.meta.width = Math.ceil(Math.max(...c2.map(p => p.x)));
  App.doc.meta.height = Math.ceil(Math.max(...c2.map(p => p.y)));
  changed(); renderProps(); fit();
}

// ---------- рендер-цикл ----------
let rafPending = false, sceneDirty = true, lastSceneZoom = null;
function requestRender() {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(() => {
    rafPending = false;
    const ui = App.ui, r = svg.getBoundingClientRect();
    gWorld.setAttribute('transform', `translate(${ui.tx} ${ui.ty}) scale(${ui.zoom})`);
    gGrid.innerHTML = ui.layers.grid.visible ? R.grid(App.doc.meta, { zoom: ui.zoom, tx: ui.tx, ty: ui.ty, vw: r.width, vh: r.height }) : '';
    renderUnderlays();
    if (sceneDirty || lastSceneZoom !== ui.zoom) {
      gGround.innerHTML = R.ground(App.doc, ui, null);
      gScene.innerHTML = R.scene(App.doc, ui, ui.zoom);
      sceneDirty = false; lastSceneZoom = ui.zoom;
    }
    gOverlay.innerHTML = R.overlay(App);
    $('#stZoom').textContent = Math.round(ui.zoom * 100) + '%';
    $('#stSel').textContent = Sel.info();
  });
}

// Правки карты НЕ сохраняются сами: только кнопка «Сохранить» / Ctrl+S (saveDoc).
// Автоматически запоминается лишь вид и настройки интерфейса (saveLocal).
let saveTimer = null, docDirty = false;
function setDirty(v) {
  docDirty = v;
  const b = document.querySelector('[data-cmd="save"]');
  if (b) { b.classList.toggle('dirty', v); b.textContent = v ? 'Сохранить *' : 'Сохранить'; }
  document.title = (v ? '* ' : '') + 'CityMap Editor';
}
function changed() {
  sceneDirty = true;
  requestRender();
  if (!docDirty) setDirty(true);
}
function saveLocal() {
  try { localStorage.setItem(LS_UI, JSON.stringify(App.ui)); }
  catch (e) { /* квота/приватный режим — не критично */ }
}
function saveDoc() {
  try { localStorage.setItem(LS_DOC, JSON.stringify(App.doc)); return true; }
  catch (e) { return false; }
}
window.addEventListener('beforeunload', e => { if (docDirty) { e.preventDefault(); e.returnValue = ''; } });

function pushUndo() {
  App.undo.push(JSON.stringify(App.doc));
  if (App.undo.length > 200) App.undo.shift();
  App.redo.length = 0;
}
function undo() {
  if (!App.undo.length) return toast('Нечего отменять');
  App.redo.push(JSON.stringify(App.doc));
  App.doc = JSON.parse(App.undo.pop());
  afterDocReplace();
}
function redo() {
  if (!App.redo.length) return;
  App.undo.push(JSON.stringify(App.doc));
  App.doc = JSON.parse(App.redo.pop());
  afterDocReplace();
}
function afterDocReplace() {
  App.sel = App.sel.filter(id => App.find(id));
  App.activeNode = null; App.drawing = null;
  renderAllPanels(); changed();
}

// ---------- вид ----------
function toWorld(e) {
  const r = svg.getBoundingClientRect();
  return { x: (e.clientX - r.left - App.ui.tx) / App.ui.zoom, y: (e.clientY - r.top - App.ui.ty) / App.ui.zoom };
}
function fit() {
  const r = svg.getBoundingClientRect(), M = App.doc.meta, pad = 30;
  const z = Math.min((r.width - pad * 2) / M.width, (r.height - pad * 2) / M.height);
  App.ui.zoom = Math.max(0.05, z);
  App.ui.tx = (r.width - M.width * App.ui.zoom) / 2;
  App.ui.ty = (r.height - M.height * App.ui.zoom) / 2;
  requestRender();
}
function zoomAt(sx, sy, factor) {
  const ui = App.ui, nz = Math.max(0.05, Math.min(40, ui.zoom * factor));
  const wx = (sx - ui.tx) / ui.zoom, wy = (sy - ui.ty) / ui.zoom;
  ui.zoom = nz; ui.tx = sx - wx * nz; ui.ty = sy - wy * nz;
  requestRender();
  clearTimeout(saveTimer); saveTimer = setTimeout(saveLocal, 400);
}

// ---------- привязка ----------
function snapPoint(p, opts = {}) {
  const z = App.ui.zoom, tol = 12 / z;
  App.snapHint = null;
  if (App.ui.snapNodes && opts.nodes) {
    let best = null, bd = tol;
    for (const r of App.doc.roads) r.points.forEach((q, i) => {
      if (opts.exclude && opts.exclude.id === r.id && opts.exclude.i === i) return;
      const d = Geo.dist(p, q);
      if (d < bd) { bd = d; best = { x: q.x, y: q.y, type: 'node', roadId: r.id }; }
    });
    if (!best && opts.edges) {
      for (const r of App.doc.roads) {
        if (opts.exclude && opts.exclude.id === r.id) continue;
        for (let i = 0; i < r.points.length - 1; i++) {
          const h = Geo.segDist(p, r.points[i], r.points[i + 1]);
          if (h.d < bd && h.t > 0.001 && h.t < 0.999) { bd = h.d; best = { x: h.q.x, y: h.q.y, type: 'edge', roadId: r.id }; }
        }
      }
    }
    if (best) { App.snapHint = best; return { x: best.x, y: best.y, snap: best }; }
  }
  if (opts.from && opts.shift) {
    const a = Math.atan2(p.y - opts.from.y, p.x - opts.from.x), st = Math.PI / 12;
    const aa = Math.round(a / st) * st;
    let L = Geo.dist(p, opts.from);
    if (App.ui.snapGrid) L = Math.round(L / App.doc.meta.gridSize) * App.doc.meta.gridSize;
    return { x: opts.from.x + Math.cos(aa) * L, y: opts.from.y + Math.sin(aa) * L };
  }
  if (App.ui.snapGrid) {
    const g = App.doc.meta.gridSize || 5;
    return { x: Math.round(p.x / g) * g, y: Math.round(p.y / g) * g };
  }
  return { x: p.x, y: p.y };
}

const currentType = () => App.doc.buildingTypes.find(t => t.id === App.ui.currentType) || App.doc.buildingTypes[0];

// Размещение здания фасадом к ближайшей дороге
function placementFor(w, noAlign) {
  const t = currentType();
  if (!t) return null;
  if (App.ui.alignToRoad && !noAlign) {
    let best = null;
    for (const r of App.doc.roads) {
      const s = R.roadSamples(r);
      if (s.length < 2) continue;
      const h = Geo.nearestOnPolyline(s, w);
      const half = r.width / 2 + (+r.sidewalk || 0);
      const target = half + 2 + t.depth / 2;
      if (h.d < target + 30 && (!best || h.d - half < best.score)) best = { h, s, target, score: h.d - half };
    }
    if (best) {
      const { h, s, target } = best;
      const tan = Geo.norm(Geo.sub(s[h.i + 1], s[h.i])), n = { x: -tan.y, y: tan.x };
      const side = Math.sign(Geo.dot(Geo.sub(w, h.q), n)) || 1;
      let rot = Math.atan2(tan.y, tan.x) * 180 / Math.PI + (side < 0 ? 180 : 0);
      rot = ((rot % 360) + 360) % 360;
      return { x: h.q.x + n.x * side * target, y: h.q.y + n.y * side * target, rot, type: t, aligned: true };
    }
  }
  const p = snapPoint(w);
  return { x: p.x, y: p.y, rot: App.ui.placeRot, type: t };
}

// Размещение объекта: у бордюра ближайшей дороги (отступ objCurb м от края проезжей части), «лицом» (−y ассета) к дороге
function objPlacementFor(w, noAlign) {
  const asset = App.ui.objAsset;
  if (!ObjLib.get(asset)) return null;
  if (App.ui.alignToRoad && !noAlign) {
    let best = null;
    for (const r of App.doc.roads) {
      if (r.preset === 'path') continue;
      const s = R.roadSamples(r);
      if (s.length < 2) continue;
      const h = Geo.nearestOnPolyline(s, w), half = r.width / 2;
      if (h.d < half + (+r.sidewalk || 0) + 6 && (!best || h.d - half < best.score)) best = { h, s, half, score: h.d - half };
    }
    if (best) {
      const { h, s, half } = best;
      const tan = Geo.norm(Geo.sub(s[h.i + 1], s[h.i])), n = { x: -tan.y, y: tan.x };
      const side = Math.sign(Geo.dot(Geo.sub(w, h.q), n)) || 1, dist = half + App.ui.objCurb;
      const rot = normRot(Math.atan2(tan.y, tan.x) * 180 / Math.PI + (side < 0 ? 180 : 0));
      return { x: h.q.x + n.x * side * dist, y: h.q.y + n.y * side * dist, rot, asset, aligned: true };
    }
  }
  const p = snapPoint(w);
  return { x: p.x, y: p.y, rot: App.ui.placeRot, asset };
}

function placeObject(e, w) {
  const pl = objPlacementFor(w, e.altKey);
  if (!pl) return toast(ObjLib.loaded ? 'Выберите ассет в параметрах инструмента' : 'Библиотека ассетов не загружена (панель карты → «Библиотека ассетов…»)');
  pushUndo();
  const o = makeObject(pl.asset, pl.x, pl.y, pl.rot);
  App.doc.objects.push(o);
  App.sel = [o.id];
  selectionChanged(); changed(); renderLayers();
}

// Расставить выбранный ассет вдоль выделенных дорог (параметры — в настройках инструмента «Объект»)
function placeAlongSelectedRoads() {
  const roads = App.sel.map(id => App.find(id)).filter(it => it && it.kind === 'road').map(it => it.obj);
  if (!roads.length) return toast('Сначала выделите дороги (инструмент «Выбор», Shift — несколько)');
  if (!ObjLib.get(App.ui.objAsset)) return toast('Выберите ассет');
  pushUndo();
  const made = [];
  for (const r of roads) made.push(...objectsAlongRoad(App.doc, r, App.ui.objAsset, { step: App.ui.objStep, off: App.ui.objCurb, sides: App.ui.objSides }));
  App.doc.objects.push(...made);
  App.sel = made.map(o => o.id);
  selectionChanged(); changed(); renderLayers();
  toast(`Поставлено объектов: ${made.length}`);
}

// ---------- указатель ----------
svg.addEventListener('contextmenu', e => e.preventDefault());
svg.addEventListener('wheel', e => {
  e.preventDefault();
  const r = svg.getBoundingClientRect();
  zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
}, { passive: false });

svg.addEventListener('pointerdown', e => {
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  const w = toWorld(e), tool = App.ui.tool;
  if (e.button === 1 || (e.button === 0 && (App.spaceDown || tool === 'pan')) || (e.button === 2 && !App.drawing)) {
    App.drag = { type: 'pan', sx: e.clientX, sy: e.clientY, tx: App.ui.tx, ty: App.ui.ty };
    svg.setPointerCapture(e.pointerId); svg.classList.add('panning');
    return;
  }
  if (e.button === 2) { finishDrawing(); return; }
  if (e.button !== 0) return;
  if (App.calib) {
    App.calib.pts.push({ x: w.x, y: w.y });
    if (App.calib.pts.length === 2) finishCalib(); else requestRender();
    return;
  }
  svg.setPointerCapture(e.pointerId);
  if (tool === 'select') selectDown(e, w);
  else if (tool === 'road' || tool === 'terrain' || tool === 'district' || tool === 'fence') drawDown(e, w);
  else if (tool === 'building') placeBuilding(e, w);
  else if (tool === 'object') placeObject(e, w);
  else if (tool === 'lasso') Sel.lassoStart(e, w, false);
  else if (tool === 'ruler') Sel.rulerClick(w);
});

function cloneGeom(o) { return o.points ? { points: o.points.map(p => ({ ...p })) } : { x: o.x, y: o.y }; }

function selectDown(e, w) {
  const h = e.target.closest('[data-handle]');
  if (h && App.sel.length === 1) {
    const id = App.sel[0], it = App.find(id);
    if (h.dataset.handle === 'rot') { App.drag = { type: 'rotate', id, sx: e.clientX, sy: e.clientY }; return; }
    if (h.dataset.handle.startsWith('bay:')) {   // ручка въезда-гаража: тянуть вдоль стены, у другой стены — перескочить на неё
      App.activeNode = +h.dataset.handle.slice(4);
      App.drag = { type: 'bay', id, i: App.activeNode, sx: e.clientX, sy: e.clientY };
      renderProps(); requestRender();
      return;
    }
    const i = +h.dataset.handle;
    App.activeNode = i;
    if (e.altKey) { deleteNode(it, i); return; }
    App.drag = { type: 'node', id, i, sx: e.clientX, sy: e.clientY };
    renderProps(); requestRender();
    return;
  }
  const t = e.target.closest('[data-id]');
  if (t) {
    const id = t.dataset.id;
    if (e.shiftKey) App.sel = App.sel.includes(id) ? App.sel.filter(x => x !== id) : App.sel.concat(id);
    else if (!App.sel.includes(id)) App.sel = [id];
    App.activeNode = null;
    const ids = App.sel.filter(x => { const k = App.find(x)?.kind; return k && k !== 'btype' && !App.ui.layers[LAYER_OF[k]].locked; });
    App.drag = { type: 'move', start: w, sx: e.clientX, sy: e.clientY, orig: ids.map(x => ({ id: x, g: cloneGeom(App.find(x).obj) })) };
    selectionChanged();
    return;
  }
  if (e.ctrlKey || e.metaKey) { Sel.lassoStart(e, w, true); return; }   // Ctrl+перетаскивание по пустому — лассо
  if (!e.shiftKey && !e.altKey && App.sel.length) { App.sel = []; App.activeNode = null; selectionChanged(); }
  App.drag = { type: 'marquee', add: e.shiftKey };
  App.marquee = { a: w, b: w };
}

function drawDown(e, w) {
  const tool = App.ui.tool, dr = App.drawing;
  const isLine = tool === 'road' || tool === 'fence' || (tool === 'terrain' && TERRAIN_KINDS[App.ui.terrainKind].shape === 'line');
  const last = dr && dr.points[dr.points.length - 1];
  if (dr && !isLine && dr.points.length >= 3 && Geo.dist(w, dr.points[0]) < 10 / App.ui.zoom) { finishDrawing(); return; }
  if (dr && tool === 'fence' && App.ui.fenceMode !== 'links' && dr.points.length >= 3 && Geo.dist(w, dr.points[0]) < 10 / App.ui.zoom) { finishDrawing(true); return; }   // забор по кругу: клик у первой точки
  const p = tool === 'fence' ? fencePoint(w, e, last) : snapPoint(w, { nodes: tool === 'road', edges: tool === 'road', from: last, shift: e.shiftKey });
  const q = { x: round2(p.x), y: round2(p.y) };
  if (!dr) {
    App.drawing = { tool, isLine, points: [q], snaps: [p.snap || null] };
  } else {
    if (Geo.dist(last, q) < 3 / App.ui.zoom) return; // повторный клик (двойной клик)
    dr.points.push(q); dr.snaps.push(p.snap || null);
  }
  updateHint(); requestRender();
}

// Точка забора: прилипает к линии вдоль ближайшей дороги (Alt — без привязки), иначе — сетка / Shift-углы как у других инструментов
function fencePoint(w, e, last) {
  const ui = App.ui;
  if (ui.fenceMode === 'links' && last) {   // звено за звеном: конец звена — на длине секции от конца предыдущего, в сторону курсора (Shift — углы по 15°)
    let a = Math.atan2(w.y - last.y, w.x - last.x);
    if (e.shiftKey) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
    const L = chainStep(ui.fenceAsset);
    App.snapHint = null;
    return { x: round2(last.x + Math.cos(a) * L), y: round2(last.y + Math.sin(a) * L) };
  }
  if (!last && !e.altKey) {   // начало — у конца уже стоящей секции того же ассета, чтобы продолжить забор
    const L = chainStep(ui.fenceAsset), tol = 12 / ui.zoom;
    let best = null, bd = tol;
    for (const o of App.doc.objects) {
      if (o.asset !== ui.fenceAsset) continue;
      const r = o.rot * Math.PI / 180;
      for (const s of [-1, 1]) {
        const q = { x: o.x + Math.cos(r) * L / 2 * s, y: o.y + Math.sin(r) * L / 2 * s }, d = Geo.dist(w, q);
        if (d < bd) { bd = d; best = q; }
      }
    }
    if (best) { App.snapHint = best; return { x: round2(best.x), y: round2(best.y) }; }
  }
  const rs = ui.fenceSnap && !e.altKey && (!last || ui.fenceMode !== 'links') ? fenceRoadSnap(w, ui.fenceOff) : null;
  if (rs) { App.snapHint = { x: rs.x, y: rs.y }; return { x: rs.x, y: rs.y, snap: rs }; }
  return snapPoint(w, { from: last, shift: e.shiftKey });
}

// Забор: секции вдоль нарисованной цепочки точек — обычные объекты с общим props.chain
function finishFence(dr, closed) {
  const runs = fenceRuns(dr.points, dr.snaps, closed), secs = fenceSections(runs, App.ui.fenceAsset, App.ui.fenceFlip);
  if (!secs.length) return toast('Забор слишком короткий');
  pushUndo();
  const cid = uid('fc'), made = secs.map(q => { const o = makeObject(App.ui.fenceAsset, q.x, q.y, q.rot); o.props.chain = cid; return o; });
  App.doc.objects.push(...made);
  App.sel = made.map(o => o.id); App.activeNode = null;
  selectionChanged(); changed(); renderLayers();
  toast(`Забор: ${made.length} секций` + (made.length >= FENCE_MAX ? ' (предел — остальное не поставлено)' : ''));
}

function finishDrawing(closed) {
  const dr = App.drawing;
  if (!dr) return;
  App.drawing = null; App.preview = null; App.snapHint = null;
  if (dr.points.length < (dr.isLine ? 2 : 3)) { requestRender(); updateHint(); return; }
  if (dr.tool === 'fence') { finishFence(dr, closed === true); updateHint(); return; }
  pushUndo();
  let obj;
  if (dr.tool === 'road') {
    obj = makeRoad(dr.points, App.ui.roadPreset);
    // Т-примыкания: вставляем узел в дорогу, на сегмент которой прилипли
    dr.snaps.forEach((s, i) => {
      if (s && s.type === 'edge') { const r = App.doc.roads.find(r => r.id === s.roadId); if (r) insertNodeOnRoad(r, dr.points[i]); }
    });
    App.doc.roads.push(obj);
  } else if (dr.tool === 'terrain') {
    obj = makeTerrain(App.ui.terrainKind, dr.points);
    App.doc.terrain.push(obj);
  } else {
    obj = makeDistrict(dr.points, 'Район ' + (App.doc.districts.length + 1), App.ui.districtColor);
    App.doc.districts.push(obj);
    App.ui.districtColor = DISTRICT_COLORS[(DISTRICT_COLORS.indexOf(App.ui.districtColor) + 1) % DISTRICT_COLORS.length];
    renderToolOptions();
  }
  App.sel = [obj.id]; App.activeNode = null;
  selectionChanged(); changed(); updateHint();
}

function placeBuilding(e, w) {
  const pl = placementFor(w, e.altKey);
  if (!pl) return toast('Сначала создайте тип здания');
  pushUndo();
  const b = makeBuilding(pl.type.id, pl.x, pl.y, pl.rot);
  App.doc.buildings.push(b);
  App.sel = [b.id];
  selectionChanged(); changed(); renderTypes();
}

svg.addEventListener('pointermove', e => {
  const w = toWorld(e);
  $('#stCoords').textContent = `x ${w.x.toFixed(1)}  y ${w.y.toFixed(1)} м`;
  const d = App.drag, tool = App.ui.tool;
  App.cursor = w;
  if (d && d.type === 'lasso') { Sel.lassoMove(e, w); requestRender(); return; }
  if (App.lasso || App.ruler) requestRender();
  if (App.calib && !d) { App.calib.cursor = w; requestRender(); return; }
  if (d) {
    const moved = Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 3;
    if (d.type === 'pan') {
      App.ui.tx = d.tx + e.clientX - d.sx; App.ui.ty = d.ty + e.clientY - d.sy;
    } else if (d.type === 'move') {
      if (!d.started && !moved) return;
      if (!d.started) { pushUndo(); d.started = true; }
      let dx = w.x - d.start.x, dy = w.y - d.start.y;
      if (App.ui.snapGrid) { const g = App.doc.meta.gridSize; dx = Math.round(dx / g) * g; dy = Math.round(dy / g) * g; }
      for (const o of d.orig) {
        const ob = App.find(o.id)?.obj;
        if (!ob) continue;
        if (o.g.points) ob.points = o.g.points.map(p => ({ ...p, x: round2(p.x + dx), y: round2(p.y + dy) }));
        else { ob.x = round2(o.g.x + dx); ob.y = round2(o.g.y + dy); }
      }
      sceneDirty = true;
    } else if (d.type === 'node') {
      if (!d.started && !moved) return;
      if (!d.started) { pushUndo(); d.started = true; }
      const it = App.find(d.id);
      const p = snapPoint(w, { nodes: it.kind === 'road', exclude: { id: d.id, i: d.i } });
      Object.assign(it.obj.points[d.i], { x: round2(p.x), y: round2(p.y) });
      sceneDirty = true;
    } else if (d.type === 'bay') {
      if (!d.started && !moved) return;
      if (!d.started) { pushUndo(); d.started = true; }
      const b = App.find(d.id).obj, y = b.bays[d.i], ee = effectiveBuilding(App.doc, b);
      const a = b.rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), dx = w.x - b.x, dy = w.y - b.y;
      const lx = dx * c + dy * s, ly = -dx * s + dy * c;   // курсор в осях здания
      const dist = { front: Math.abs(ly + ee.depth / 2), back: Math.abs(ly - ee.depth / 2), right: Math.abs(lx - ee.width / 2), left: Math.abs(lx + ee.width / 2) };
      y.side = Object.keys(dist).reduce((m, k) => (dist[k] < dist[m] ? k : m));
      const vertical = y.side === 'left' || y.side === 'right', L = vertical ? ee.depth : ee.width, lim = Math.max(0, L / 2 - y.width / 2);
      y.offset = round2(clamp(Math.round((vertical ? ly : lx) * 2) / 2, -lim, lim));
      sceneDirty = true;
    } else if (d.type === 'rotate') {
      if (!d.started) { pushUndo(); d.started = true; }
      const b = App.find(d.id).obj;
      let a = Math.atan2(w.y - b.y, w.x - b.x) * 180 / Math.PI + 90;
      a = e.shiftKey ? a : Math.round(a / 15) * 15;
      b.rot = normRot(a);
      sceneDirty = true;
    } else if (d.type === 'marquee') {
      App.marquee.b = w;
    }
    requestRender();
    return;
  }
  if (tool === 'road' || tool === 'terrain' || tool === 'district' || tool === 'fence') {
    const last = App.drawing && App.drawing.points[App.drawing.points.length - 1];
    App.preview = tool === 'fence' ? fencePoint(w, e, last) : snapPoint(w, { nodes: tool === 'road', edges: tool === 'road', from: last, shift: e.shiftKey });
  } else App.snapHint = null;
  App.ghost = tool === 'building' ? placementFor(w, e.altKey) : tool === 'object' ? objPlacementFor(w, e.altKey) : null;
  requestRender();
});

svg.addEventListener('pointerup', e => {
  const d = App.drag;
  App.drag = null;
  svg.classList.remove('panning');
  if (!d) return;
  if (d.type === 'pan') { saveLocal(); return; }
  if (d.type === 'lasso') { Sel.lassoUp(d); requestRender(); return; }
  if (d.type === 'marquee') {
    const { a, b } = App.marquee;
    App.marquee = null;
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
    if (x1 - x0 > 1 / App.ui.zoom && y1 - y0 > 1 / App.ui.zoom) {
      const n = Sel.marqueeApply(a, b, e, d.add);
      if (n) toast(`Выделено: ${n}`);
    }
    requestRender();
    return;
  }
  if (d.started) { changed(); renderProps(); }
});

svg.addEventListener('pointerleave', () => { App.ghost = null; App.snapHint = null; requestRender(); });

svg.addEventListener('dblclick', e => {
  if (App.lasso) { Sel.lassoFinish(); return; }
  if (App.drawing) { finishDrawing(); return; }
  if (App.ui.tool !== 'select') return;
  const t = e.target.closest('[data-id]');
  if (!t) return;
  const it = App.find(t.dataset.id);
  if (!it || !it.obj.points) return;
  const w = toWorld(e), pts = it.obj.points;
  const closed = it.kind === 'district' || (it.kind === 'terrain' && R.terrainClosed(it.obj));
  const h = Geo.nearestOnPolyline(pts, w, closed);
  pushUndo();
  pts.splice(h.i + 1, 0, { x: round2(h.q.x), y: round2(h.q.y) });
  App.sel = [it.obj.id]; App.activeNode = h.i + 1;
  selectionChanged(); changed();
  toast('Узел добавлен');
});

// ---------- операции ----------
function minPoints(it) { return it.kind === 'road' || (it.kind === 'terrain' && !R.terrainClosed(it.obj)) ? 2 : 3; }

function deleteNode(it, i) {
  if (it.obj.points.length <= minPoints(it)) return toast('Меньше узлов нельзя — удалите объект целиком');
  pushUndo();
  it.obj.points.splice(i, 1);
  App.activeNode = null;
  changed(); renderProps();
}

function deleteSelection() {
  if (App.activeNode !== null && App.sel.length === 1) {
    const it = App.find(App.sel[0]);
    if (it && it.obj.points) return deleteNode(it, App.activeNode);
  }
  if (!App.sel.length) return;
  const types = App.sel.map(id => App.find(id)).filter(it => it && it.kind === 'btype');
  if (types.length) return deleteType(types[0].obj);
  pushUndo();
  for (const id of App.sel) { const it = App.find(id); if (it) it.list.splice(it.list.indexOf(it.obj), 1); }
  App.sel = []; App.activeNode = null;
  selectionChanged(); changed(); renderTypes();
}

function deleteType(t) {
  const n = App.doc.buildings.filter(b => b.typeId === t.id).length;
  if (n && !confirm(`Удалить тип «${t.name}» вместе с ${n} зданиями?`)) return;
  pushUndo();
  App.doc.buildings = App.doc.buildings.filter(b => b.typeId !== t.id);
  App.doc.buildingTypes = App.doc.buildingTypes.filter(x => x !== t);
  if (App.ui.currentType === t.id) App.ui.currentType = App.doc.buildingTypes[0]?.id || null;
  App.sel = []; selectionChanged(); changed(); renderTypes(); renderToolOptions();
}

function duplicateSelection() {
  const items = App.sel.map(id => App.find(id)).filter(it => it && it.kind !== 'btype');
  if (!items.length) return;
  pushUndo();
  const off = (App.doc.meta.gridSize || 5) * 2, ids = [];
  for (const it of items) {
    const c = JSON.parse(JSON.stringify(it.obj));
    c.id = uid(it.obj.id.split('_')[0]);
    if (c.points) c.points.forEach(p => { p.x += off; p.y += off; }); else { c.x += off; c.y += off; }
    it.list.push(c); ids.push(c.id);
  }
  App.sel = ids; selectionChanged(); changed(); renderTypes();
}

function nudge(dx, dy) {
  const items = App.sel.map(id => App.find(id)).filter(it => it && it.kind !== 'btype');
  if (!items.length) return;
  pushUndo();
  for (const it of items) {
    if (it.obj.points) it.obj.points.forEach(p => { p.x = round2(p.x + dx); p.y = round2(p.y + dy); });
    else { it.obj.x = round2(it.obj.x + dx); it.obj.y = round2(it.obj.y + dy); }
  }
  changed(); renderProps();
}

function rotateSelected(da) {
  const bs = App.sel.map(id => App.find(id)).filter(it => it && (it.kind === 'building' || it.kind === 'object'));
  if ((App.ui.tool === 'building' || App.ui.tool === 'object') && !bs.length) {
    App.ui.placeRot = ((App.ui.placeRot + da) % 360 + 360) % 360;
    renderToolOptions(); requestRender(); return;
  }
  if (!bs.length) return;
  pushUndo();
  bs.forEach(it => { it.obj.rot = normRot(it.obj.rot + da); });
  changed(); renderProps();
}

function setTool(t) {
  if (App.drawing) finishDrawing();
  Sel.lassoCancel(); if (t !== 'ruler') Sel.rulerClear();
  App.ui.tool = t; App.ghost = null; App.preview = null; App.snapHint = null;
  svg.dataset.tool = t;
  renderTools(); renderToolOptions(); updateHint(); requestRender();
}

function selectionChanged() { renderProps(); renderTypes(); requestRender(); }

// ---------- клавиатура ----------
window.addEventListener('keydown', e => {
  if (e.target.matches('input, textarea, select')) { if (e.key === 'Escape') e.target.blur(); return; }
  const ctrl = e.ctrlKey || e.metaKey, c = e.code;
  if (ctrl && c === 'KeyZ') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (ctrl && c === 'KeyY') { e.preventDefault(); redo(); return; }
  if (ctrl && c === 'KeyS') { e.preventDefault(); cmdSave(); return; }
  if (ctrl && c === 'KeyD') { e.preventDefault(); duplicateSelection(); return; }
  if (ctrl && c === 'KeyI') { e.preventDefault(); Sel.invert(); return; }
  if (ctrl && c === 'KeyC') { e.preventDefault(); Sel.copy(false); return; }
  if (ctrl && c === 'KeyX') { e.preventDefault(); Sel.copy(true); return; }
  if (ctrl && c === 'KeyV') { e.preventDefault(); Sel.paste(); return; }
  if (ctrl && c === 'KeyA') {
    e.preventDefault();
    const L = App.ui.layers, ok = k => L[k].visible && !L[k].locked;
    App.sel = [].concat(ok('roads') ? App.doc.roads : [], ok('terrain') ? App.doc.terrain : [], ok('buildings') ? App.doc.buildings : [], ok('objects') ? App.doc.objects : [], ok('districts') ? App.doc.districts : []).map(o => o.id);
    selectionChanged(); return;
  }
  if (c === 'Space') { if (!App.spaceDown) { App.spaceDown = true; svg.classList.add('grab'); } e.preventDefault(); return; }
  if (ctrl || e.altKey) return;
  if (Sel.toggleLayerKey(c)) return;
  const g = (App.doc.meta.gridSize || 5) * (e.shiftKey ? 10 : 1);
  switch (c) {
    case 'KeyV': setTool('select'); break;
    case 'KeyR': setTool('road'); break;
    case 'KeyT': setTool('terrain'); break;
    case 'KeyB': setTool('building'); break;
    case 'KeyO': setTool('object'); break;
    case 'KeyW': setTool('fence'); break;
    case 'KeyD': setTool('district'); break;
    case 'KeyH': setTool('pan'); break;
    case 'KeyL': setTool('lasso'); break;
    case 'KeyM': setTool('ruler'); break;
    case 'KeyZ': Sel.zoomToSelection(); break;
    case 'KeyI': Sel.selectInsideShape(); break;
    case 'KeyF': fit(); break;
    case 'KeyA': if (e.shiftKey) Sel.selectSimilar(); break;
    case 'KeyG': App.ui.snapGrid = !App.ui.snapGrid; $('#snapGrid').checked = App.ui.snapGrid; toast('Привязка к сетке: ' + (App.ui.snapGrid ? 'вкл' : 'выкл')); break;
    case 'KeyQ': rotateSelected(e.shiftKey ? -1 : -15); break;
    case 'KeyE': rotateSelected(e.shiftKey ? 1 : 15); break;
    case 'Enter': case 'NumpadEnter': if (App.lasso) Sel.lassoFinish(); else finishDrawing(); break;
    case 'Escape':
      if (Sel.lassoCancel() || Sel.rulerClear()) break;
      if (App.calib) { stopCalib(); toast('Калибровка отменена'); }
      else if (App.drawing) { App.drawing = null; App.preview = null; updateHint(); }
      else { App.sel = []; App.activeNode = null; selectionChanged(); }
      requestRender(); break;
    case 'Backspace': case 'Delete':
      e.preventDefault();
      if (Sel.lassoBack()) break;
      if (App.drawing) {
        App.drawing.points.pop(); App.drawing.snaps.pop();
        if (!App.drawing.points.length) App.drawing = null;
        requestRender();
      } else deleteSelection();
      break;
    case 'ArrowLeft': e.preventDefault(); nudge(-g, 0); break;
    case 'ArrowRight': e.preventDefault(); nudge(g, 0); break;
    case 'ArrowUp': e.preventDefault(); nudge(0, -g); break;
    case 'ArrowDown': e.preventDefault(); nudge(0, g); break;
  }
});
window.addEventListener('keyup', e => { if (e.code === 'Space') { App.spaceDown = false; svg.classList.remove('grab'); } });
window.addEventListener('resize', () => requestRender());

// ---------- файлы ----------
function download(name, text, mime = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const fileBase = () => (App.doc.meta.name || 'city').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'city';

function cmdSave() {
  const errors = validateDoc(App.doc).filter(i => i.level === 'error').length;
  // Картинки подложек встраиваются в файл как data: URI — файл карты самодостаточен
  download(fileBase() + '.citymap.json', JSON.stringify(deflateDoc(App.doc), null, 1));
  const ok = saveDoc();
  if (ok) setDirty(false);
  const warn = ok ? '' : ' (в браузере сохранить не удалось — нет места)';
  toast(errors ? `Сохранено, но есть ошибки формата: ${errors} (кнопка «Проверить формат»)${warn}` : 'Карта сохранена' + warn);
}
function cmdExport() { download(fileBase() + '.engine.json', JSON.stringify(bakeForEngine(App.doc), null, 1)); toast('Экспорт для движка готов'); }
function cmdSvg() {
  const M = App.doc.meta;
  const ui = Object.assign({}, App.ui, { layers: Object.assign({}, App.ui.layers, { grid: { visible: false } }) });
  const s = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${M.width} ${M.height}" width="${M.width}" height="${M.height}">` +
    `<style>text{font-family:Segoe UI,Arial,sans-serif;text-anchor:middle;dominant-baseline:middle}.rlabel{fill:#fff;font-weight:600}.tlabel{font-style:italic}.dlabel{font-weight:700;text-transform:uppercase;letter-spacing:.15em}</style>` +
    `<defs>${R.defs}</defs>${R.ground(App.doc, ui, null)}${R.scene(App.doc, ui, 1)}</svg>`;
  download(fileBase() + '.svg', s, 'image/svg+xml');
}
function cmdNew() {
  if (!confirm('Создать новую пустую карту? Текущая останется в истории отмены.')) return;
  pushUndo(); App.doc = newDoc(); App.sel = []; afterDocReplace(); fit();
}
function cmdDemo() {
  if (!confirm('Загрузить демо-город? Текущая карта останется в истории отмены.')) return;
  pushUndo(); App.doc = demoDoc(); App.sel = []; afterDocReplace(); fit();
}
$('#fileInput').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let doc, notes;
  try {
    ({ doc, notes } = migrateDoc(JSON.parse(await file.text())));
  } catch (err) { return alert('Не удалось открыть файл:\n' + err.message); }
  const issues = validateDoc(doc), errors = issues.filter(i => i.level === 'error');
  if (errors.length && !confirm(`Файл не проходит проверку формата (ошибок: ${errors.length}).\n\n${formatIssues(issues)}\n\nВсё равно открыть?`)) return;
  pushUndo(); App.doc = inflateImages(doc); App.sel = []; afterDocReplace(); fit();
  toast('Открыто: ' + file.name + (notes.length ? ' · ' + notes.join('; ') : ''));
});

function cmdValidate() {
  const issues = validateDoc(App.doc);
  if (!issues.length) return toast(`Формат v${FORMAT_VERSION}: ошибок нет`);
  alert(`Проверка формата v${FORMAT_VERSION}: ошибок ${issues.filter(i => i.level === 'error').length}, предупреждений ${issues.filter(i => i.level === 'warn').length}\n\n${formatIssues(issues, 30)}`);
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-cmd]');
  if (!b) return;
  ({
    new: cmdNew, demo: cmdDemo, open: () => $('#fileInput').click(), save: cmdSave, export: cmdExport, svg: cmdSvg,
    undo, redo, fit, addType: () => addType(), addUnderlay: () => cmdAddUnderlay(), loadLib: () => $('#libInput').click(),
  })[b.dataset.cmd]?.();
});

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

// ---------- старт ----------
function boot() {
  $('#defs').innerHTML = R.defs;
  let doc = null;
  try { const s = localStorage.getItem(LS_DOC); if (s) doc = normalizeDoc(JSON.parse(s)); } catch (e) { doc = null; }
  App.doc = inflateImages(doc || demoDoc());
  // Картинки подложек из IndexedDB; заодно удаляем те, на которые карта больше не ссылается
  IDB.all().then(all => {
    const used = new Set((App.doc.meta.underlays || []).filter(u => u.src.startsWith('mem:')).map(u => u.src.slice(4)));
    for (const [k, v] of all) { if (used.has(k)) { if (!ImageStore.has(k)) ImageStore.set(k, v); } else if (!ImageStore.has(k)) IDB.del(k); }
    imagesVersion++; requestRender();
  }).catch(() => toast('IndexedDB недоступна — подложки не переживут перезагрузку страницы'));
  let hadView = false;
  try {
    const u = JSON.parse(localStorage.getItem(LS_UI) || 'null');
    if (u) {
      const layers = Object.assign({}, App.ui.layers);
      for (const k of Object.keys(layers)) if (u.layers && u.layers[k]) layers[k] = Object.assign({}, layers[k], u.layers[k]);
      Object.assign(App.ui, u, { layers, tool: 'select' });
      hadView = true;
    }
  } catch (e) { /* ignore */ }
  $('#snapGrid').checked = App.ui.snapGrid;
  $('#snapNodes').checked = App.ui.snapNodes;
  $('#snapGrid').addEventListener('change', e => { App.ui.snapGrid = e.target.checked; saveLocal(); });
  $('#snapNodes').addEventListener('change', e => { App.ui.snapNodes = e.target.checked; saveLocal(); });
  svg.dataset.tool = 'select';
  renderAllPanels(); updateHint();
  // Библиотека ассетов объектов (js/assets.js): без неё объекты видны красными метками
  ObjLib.load().then(ok => { if (!ok) toast('Библиотека ассетов: ' + ObjLib.error); sceneDirty = true; renderAllPanels(); requestRender(); });
  $('#libInput').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { ObjLib.fromFile(await file.text(), file.name); } catch (err) { return alert('Не удалось загрузить библиотеку ассетов:\n' + err.message); }
    sceneDirty = true; renderAllPanels(); requestRender();
    toast(`Библиотека ассетов: ${ObjLib.ids().length} шт. из ${file.name}`);
  });
  // Вписываем после раскладки, иначе размер холста ещё нулевой
  requestAnimationFrame(() => { if (hadView && App.ui.zoom > 0.05) requestRender(); else fit(); });
}
