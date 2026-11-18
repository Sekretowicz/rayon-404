// Редактор зданий «Район 404»: план здания (стены, двери, окна, полы, мебель) в метрах.
// Чистый JS без сборки. Каталог — data/interiors.json, здания — citymaps/<карта>.citymap.json,
// планы — maps/<карта>.interiors.json (формат: editor/spec/INTERIORS.md, в игре читает js/interiors.js).
// Оси плана — как у здания в CityMap: (0, 0) — центр, +x вдоль ширины, +y вдоль глубины, фасад — сверху (−y).
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const k in attrs) {
    if (k === 'class') e.className = attrs[k]; else if (k.startsWith('on')) e[k] = attrs[k]; else if (k === 'html') e.innerHTML = attrs[k]; else e.setAttribute(k, attrs[k]);
  }
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
};
const fmt = v => Math.round(v * 100) / 100;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const PI = Math.PI;

// ---------------------------------------------------------------- состояние
const S = {
  cat: null,                 // каталог data/interiors.json
  mapId: '', map: null,      // исходник карты
  doc: null,                 // файл планов { format, version, map, buildings: { id: plan } }
  bList: [],                 // здания карты для выбора
  bId: '', b: null,          // выбранное здание: { id, label, w, d, floors, rot, poly: [[x,y]…] (м, оси дома) }
  plan: null, fi: 0,         // план здания и номер редактируемого этажа
  tool: 'select', sel: null, // выбор: { kind: 'wall'|'open'|'room'|'item', ... }
  view: { x: 0, y: 0, k: 20 },
  opt: { wall: 'inner', open: 'door', floor: 'wood', item: 'table', rot: 0 },
  draft: null, drag: null, mouse: [0, 0], mouseW: [0, 0], snapInfo: null,
  hist: [], histI: -1, dirty: false,
  walk: null, issues: null, keys: new Set(),
};
const cv = $('#cv'), ctx = cv.getContext('2d');
const FL = () => S.plan.floors[S.fi];

// ---------------------------------------------------------------- загрузка
async function jget(url) { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(url + ': HTTP ' + r.status); return r.json(); }

async function boot() {
  try { S.cat = await jget('../data/interiors.json'); } catch (e) { toast('Нет каталога data/interiors.json (' + e.message + '). Откройте через сервер: python tools/play.py --editor', 6000); return; }
  let maps = [];
  try { maps = (await jget('../maps/maps.json')).maps.filter(m => !m.procedural).map(m => m.id); } catch (e) { /* нет списка — только файл с диска */ }
  const sel = $('#mapSel');
  for (const id of maps) sel.append(el('option', { value: id }, id));
  sel.onchange = () => loadMap(sel.value);
  bindUI();
  resize(); window.addEventListener('resize', resize);
  const q = new URLSearchParams(location.search), want = q.get('map') || maps[0];
  if (want) { sel.value = want; await loadMap(want, q.get('b')); }
  frame();
}

async function loadMap(id, openId) {
  toast('Загрузка карты «' + id + '»…');
  try { S.map = await jget('../citymaps/' + id + '.citymap.json'); } catch (e) { toast('Не удалось загрузить карту: ' + e.message, 5000); return; }
  S.mapId = id;
  let doc = null;
  try { doc = await jget('../maps/' + id + '.interiors.json'); } catch (e) { /* файла ещё нет */ }
  const draft = readDraft(id);
  if (draft && (!doc || JSON.stringify(draft) !== JSON.stringify(doc)) && confirm('Найден несохранённый черновик планов карты «' + id + '». Восстановить?')) { doc = draft; S.dirty = true; }
  S.doc = doc && doc.format === 'r404-interiors' ? doc : { format: 'r404-interiors', version: 1, map: id, buildings: {} };
  indexBuildings(); renderPicker(); closeBuilding();
  toast('Карта «' + id + '»: зданий ' + S.bList.length + ', с планом ' + Object.keys(S.doc.buildings).length);
  if (openId) openBuilding(openId);
}

function indexBuildings() {
  const T = {}; for (const t of S.map.buildingTypes || []) T[t.id] = t;
  S.bList = (S.map.buildings || []).map(cb => {
    const t = T[cb.typeId] || {}, o = cb.overrides || {}, p = cb.props || {};
    const w = o.width ?? t.width ?? 10, d = o.depth ?? t.depth ?? 10;
    const label = p.name || (p.addr_street ? p.addr_street + (p.addr_housenumber ? ', ' + p.addr_housenumber : '') : '') || cb.id;
    return { id: cb.id, label, kind: p.osm_building || p.building || '—', w, d, floors: o.floors ?? t.floors ?? 1, rot: cb.rot || 0, cx: cb.x, cy: cb.y,
      fp: cb.footprint && cb.footprint.length >= 3 ? cb.footprint : null, props: p };
  });
}

// ---------------------------------------------------------------- выбор здания
function renderPicker() {
  const kinds = [...new Set(S.bList.map(b => b.kind))].sort(), ks = $('#bKind'), cur = ks.value;
  ks.replaceChildren(el('option', { value: '' }, 'любой тип'), ...kinds.map(k => el('option', { value: k }, k)));
  ks.value = kinds.includes(cur) ? cur : '';
  const q = $('#bSearch').value.trim().toLowerCase(), kind = ks.value, only = $('#bOnly').checked, box = $('#bList');
  const list = S.bList.filter(b => (!kind || b.kind === kind) && (!only || S.doc.buildings[b.id]) &&
    (!q || (b.label + ' ' + b.id + ' ' + b.kind).toLowerCase().includes(q)));
  box.replaceChildren(...list.slice(0, 150).map(b => el('div', { class: 'bitem', onclick: () => openBuilding(b.id), title: b.id + ' · ' + b.kind },
    el('b', {}, (S.doc.buildings[b.id] ? '● ' : '') + b.label), el('small', {}, fmt(b.w) + '×' + fmt(b.d) + ' м · ' + b.floors + ' эт.'))));
  if (list.length > 150) box.append(el('div', { class: 'hint' }, 'Показаны первые 150 из ' + list.length + ' — уточните поиск.'));
  if (!list.length) box.append(el('div', { class: 'hint' }, 'Ничего не найдено.'));
}

function footprintPoly(b) {
  return (b.fp ? b.fp.map(p => [p.x * b.w, p.y * b.d]) : [[-b.w / 2, -b.d / 2], [b.w / 2, -b.d / 2], [b.w / 2, b.d / 2], [-b.w / 2, b.d / 2]]).map(p => [fmt(p[0]), fmt(p[1])]);
}
// Контур, сдвинутый внутрь на d (угол — по пересечению сдвинутых сторон): наружная стена целиком лежит в доме, её внешняя грань — контур
function insetPoly(P, d) {
  const n = P.length; let area = 0; for (let i = 0; i < n; i++) { const p = P[i], q = P[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
  const sg = area > 0 ? 1 : -1, lines = P.map((p, i) => {            // сторона, сдвинутая вглубь: точка и направление
    const q = P[(i + 1) % n], L = dist(p, q) || 1, ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L;
    return { x: p[0] - uy * d * sg, y: p[1] + ux * d * sg, ux, uy };
  });
  return P.map((p, i) => {
    const A = lines[(i + n - 1) % n], B = lines[i], den = A.ux * B.uy - A.uy * B.ux;
    if (Math.abs(den) < 1e-6) return [fmt(B.x), fmt(B.y)];
    const t = ((B.x - A.x) * B.uy - (B.y - A.y) * B.ux) / den;
    return [fmt(A.x + A.ux * t), fmt(A.y + A.uy * t)];
  });
}
function outerWalls(poly) {
  const P = insetPoly(poly, S.cat.walls.outer.thick_m / 2);
  return P.map((p, i) => ({ a: p.slice(), b: P[(i + 1) % P.length].slice(), style: 'outer', open: [] }));
}

function openBuilding(id) {
  const b = S.bList.find(x => x.id === id); if (!b) return toast('Нет здания ' + id);
  S.bId = id; S.b = Object.assign({}, b, { poly: footprintPoly(b) });
  S.plan = S.doc.buildings[id] ? JSON.parse(JSON.stringify(S.doc.buildings[id])) : { floors: [{ name: '1', walls: outerWalls(S.b.poly), rooms: [], items: [] }] };
  S.fi = 0; S.sel = null; S.draft = null; S.walk = null; S.issues = null; S.hist = []; S.histI = -1;
  pushHist(true);
  $('#secPick').hidden = true; $('#secTools').hidden = false;
  $('#bTitle').textContent = b.label + ' · ' + b.id;
  setTool('select'); fitView(); renderTabs(); renderProps();
  history.replaceState(null, '', '?map=' + S.mapId + '&b=' + id);
}
function closeBuilding() {
  S.bId = ''; S.b = null; S.plan = null; S.sel = null;
  $('#secPick').hidden = false; $('#secTools').hidden = true; $('#secPal').hidden = true;
  $('#bTitle').textContent = 'здание не выбрано'; $('#floorTabs').replaceChildren(); renderProps();
}

function fitView() {
  const P = S.b.poly, xs = P.map(p => p[0]), ys = P.map(p => p[1]);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  S.view.k = Math.min(cv.width / (w + 8), cv.height / (h + 8), 60);
  S.view.x = (Math.max(...xs) + Math.min(...xs)) / 2; S.view.y = (Math.max(...ys) + Math.min(...ys)) / 2;
}

// ---------------------------------------------------------------- геометрия
const w2s = p => [(p[0] - S.view.x) * S.view.k + cv.width / 2, (p[1] - S.view.y) * S.view.k + cv.height / 2];
const s2w = p => [(p[0] - cv.width / 2) / S.view.k + S.view.x, (p[1] - cv.height / 2) / S.view.k + S.view.y];
function segProj(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1, t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2, 0, 1);
  const q = [a[0] + dx * t, a[1] + dy * t]; return { t, q, d: dist(p, q) };
}
function inPoly(P, p) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
const wallLen = w => dist(w.a, w.b);
const wallDef = w => S.cat.walls[w.style] || S.cat.walls.inner;
const opDef = o => S.cat.openings[o.kind] || S.cat.openings.door;
const opW = o => o.w ?? opDef(o).w_m;
const itemDef = it => S.cat.items[it.id];
const itemRect = it => { const D = itemDef(it); return D ? D.size_m : [1, 1]; };
function toLocal(it, p) { const a = (it.rot || 0) * PI / 180, dx = p[0] - it.x, dy = p[1] - it.y; return [dx * Math.cos(a) + dy * Math.sin(a), -dx * Math.sin(a) + dy * Math.cos(a)]; }
function itemHit(it, p) { const l = toLocal(it, p), [w, h] = itemRect(it); return Math.abs(l[0]) <= w / 2 && Math.abs(l[1]) <= h / 2; }

// твёрдое для человека: отрезки-капсулы (метры). Те же правила, что в js/interiors.js
function solids(fl) {
  const out = [];
  for (const wl of fl.walls) {
    const D = wallDef(wl), L = wallLen(wl); if (L < .05) continue;
    const ux = (wl.b[0] - wl.a[0]) / L, uy = (wl.b[1] - wl.a[1]) / L, at = s => [wl.a[0] + ux * s, wl.a[1] + uy * s];
    const ops = (wl.open || []).map(o => ({ O: opDef(o), s0: Math.max(0, o.t * L - opW(o) / 2), s1: Math.min(L, o.t * L + opW(o) / 2) })).sort((p, q) => p.s0 - q.s0);
    let u0 = 0;
    for (const o of ops) { if (o.O.solid) continue; if (o.s0 > u0) out.push({ a: at(u0), b: at(o.s0), r: D.thick_m / 2, wall: wl }); u0 = Math.max(u0, o.s1); }
    if (u0 < L) out.push({ a: at(u0), b: at(L), r: D.thick_m / 2, wall: wl });
  }
  for (const it of fl.items) {
    const De = itemDef(it); if (!De || !De.solid) continue;
    const [w, h] = De.size_m, lg = Math.max(w, h), sh = Math.min(w, h), half = (lg - sh) / 2, ax = w >= h ? [1, 0] : [0, 1], a = (it.rot || 0) * PI / 180, c = Math.cos(a), s = Math.sin(a);
    const loc = k => [it.x + ax[0] * k * c - ax[1] * k * s, it.y + ax[0] * k * s + ax[1] * k * c];
    out.push({ a: loc(-half), b: loc(half), r: Math.max(sh / 2 - .02, .05), item: it });
  }
  return out;
}

// ---------------------------------------------------------------- история
function snapshot() { return JSON.stringify(S.plan); }
function pushHist(first) {
  const s = snapshot();
  if (!first && S.hist[S.histI] === s) return;
  S.hist = S.hist.slice(0, S.histI + 1); S.hist.push(s); if (S.hist.length > 120) S.hist.shift(); S.histI = S.hist.length - 1;
  if (!first) { S.dirty = true; S.issues = null; S.reach = null; saveDraft(); updDirty(); }
}
function undo(d) {
  const i = S.histI + d; if (i < 0 || i >= S.hist.length) return;
  S.histI = i; S.plan = JSON.parse(S.hist[i]); S.fi = Math.min(S.fi, S.plan.floors.length - 1); S.sel = null; S.dirty = true; S.issues = null; saveDraft(); updDirty(); renderTabs(); renderProps();
}
const commit = () => { pushHist(); renderProps(); };

// ---------------------------------------------------------------- сохранение
const DRAFT = id => 'r404int.' + id;
function readDraft(id) { try { const s = localStorage.getItem(DRAFT(id)); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
function saveDraft() { try { putPlanInDoc(); localStorage.setItem(DRAFT(S.mapId), JSON.stringify(S.doc)); } catch (e) { /* localStorage недоступен */ } }
function updDirty() { $('#dirty').textContent = S.dirty ? '● не сохранено' : ''; }
function cleanPlan(plan) {
  const r2 = p => [fmt(p[0]), fmt(p[1])];
  return {
    floors: plan.floors.map(f => ({
      name: f.name,
      walls: f.walls.map(w => { const o = { a: r2(w.a), b: r2(w.b), style: w.style }; if (w.open && w.open.length) o.open = w.open.map(x => { const q = { t: fmt(x.t * 1000) / 1000, kind: x.kind }; if (x.w != null) q.w = fmt(x.w); return q; }); return o; }),
      rooms: f.rooms.map(r => ({ rect: r.rect.map(fmt), floor: r.floor, name: r.name || undefined })),
      items: f.items.map(i => ({ id: i.id, x: fmt(i.x), y: fmt(i.y), rot: i.rot || 0 })),
    })),
    ...(plan.floor ? { floor: plan.floor } : {}),
  };
}
function putPlanInDoc() {
  if (!S.plan || !S.bId) return;
  const p = cleanPlan(S.plan), empty = p.floors.every(f => !f.rooms.length && !f.items.length && f.walls.every(w => w.style === 'outer' && !(w.open || []).length));
  if (empty && !S.doc.buildings[S.bId]) return;
  S.doc.buildings[S.bId] = p;
}
async function save() {
  if (!S.mapId) return;
  putPlanInDoc();
  const text = JSON.stringify(S.doc, null, 1) + '\n';
  try {
    const r = await fetch('../maps/' + S.mapId + '.interiors.json', { method: 'PUT', body: text, headers: { 'Content-Type': 'application/json' } });
    if (!r.ok) throw new Error(r.status === 400 ? await r.text() : 'HTTP ' + r.status);
    S.dirty = false; updDirty(); try { localStorage.removeItem(DRAFT(S.mapId)); } catch (e) { /* */ }
    toast('Записано: maps/' + S.mapId + '.interiors.json. Обновите страницу игры.'); renderPicker();
  } catch (e) {
    download(text); toast('Сервер не принимает запись (' + e.message + ') — файл скачан. Положите его в maps/' + S.mapId + '.interiors.json', 6000);
  }
}
function download(text) {
  const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: S.mapId + '.interiors.json' });
  document.body.append(a); a.click(); a.remove();
}

// ---------------------------------------------------------------- привязка и подбор
const GRID = () => S.cat.grid_m;
function snapGrid(p, g = GRID()) { return [Math.round(p[0] / g) * g, Math.round(p[1] / g) * g]; }
// привязка точки стены: конец другой стены → точка на стене → сетка; без Shift — ось от прошлой точки
function snapWallPt(p, from, free) {
  const r = 14 / S.view.k;
  let best = null, bd = r;
  for (const w of FL().walls) for (const e of [w.a, w.b]) { const d = dist(p, e); if (d < bd) { bd = d; best = e.slice(); } }
  if (best) return { p: best, why: 'узел' };
  for (const w of FL().walls) { const q = segProj(p, w.a, w.b); if (q.d < bd * .6 && q.t > 0 && q.t < 1) return { p: snapAlong(w, q.q), why: 'на стене' }; }
  let g = snapGrid(p);
  if (from && !free) {
    const dx = Math.abs(p[0] - from[0]), dy = Math.abs(p[1] - from[1]);
    if (dy < dx * .18) g = [snapGrid(p)[0], from[1]]; else if (dx < dy * .18) g = [from[0], snapGrid(p)[1]];
  }
  return { p: g, why: 'сетка' };
}
function snapAlong(w, q) {   // точка на стене: вдоль стены — по сетке
  const pr = segProj(snapGrid(q), w.a, w.b); return pr.q.map(fmt);
}
function pickWall(p, tol) {
  let best = null, bd = tol ?? 12 / S.view.k;
  for (const w of FL().walls) { const q = segProj(p, w.a, w.b), d = q.d - wallDef(w).thick_m / 2; if (d < bd) { bd = d; best = { w, t: q.t, q: q.q }; } }
  return best;
}
function pickOpen(p) {
  for (const w of FL().walls) {
    const q = segProj(p, w.a, w.b), L = wallLen(w);
    if (q.d > wallDef(w).thick_m / 2 + 8 / S.view.k) continue;
    for (const o of w.open || []) if (Math.abs(q.t * L - o.t * L) <= opW(o) / 2) return { w, o };
  }
  return null;
}
function pickRoom(p) { const rs = FL().rooms; for (let i = rs.length - 1; i >= 0; i--) { const [x0, y0, x1, y1] = rs[i].rect; if (p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1) return rs[i]; } return null; }
function pickItem(p) { const it = FL().items; for (let i = it.length - 1; i >= 0; i--) if (itemHit(it[i], p)) return it[i]; return null; }
function pick(p) {
  const it = pickItem(p); if (it) return { kind: 'item', it };
  const op = pickOpen(p); if (op) return { kind: 'open', w: op.w, o: op.o };
  const w = pickWall(p); if (w) return { kind: 'wall', w: w.w };
  const r = pickRoom(p); if (r) return { kind: 'room', r };
  return null;
}
// куда ставить мебель: у стены — спиной к ней
function placeItem(id, p, free) {
  const De = S.cat.items[id], [w, h] = De.size_m; let rot = S.opt.rot, q = snapGrid(p, .25);
  if (!free && !De.ceiling) {
    let best = null, bd = Math.max(w, h) / 2 + .7;
    for (const wl of FL().walls) { const pr = segProj(p, wl.a, wl.b); if (pr.d < bd && pr.t > 0 && pr.t < 1) { bd = pr.d; best = { wl, pr }; } }
    if (best) {
      const { wl, pr } = best, L = wallLen(wl), ux = (wl.b[0] - wl.a[0]) / L, uy = (wl.b[1] - wl.a[1]) / L;
      let nx = -uy, ny = ux; if ((p[0] - pr.q[0]) * nx + (p[1] - pr.q[1]) * ny < 0) { nx = -nx; ny = -ny; }   // нормаль в сторону курсора
      const th = wallDef(wl).thick_m / 2, deg = Math.round(Math.atan2(-nx, ny) * 180 / PI / 90) * 90;
      rot = ((deg % 360) + 360) % 360;                                  // локальный +y смотрит в комнату, спина — у стены
      q = [pr.q[0] + nx * (th + h / 2), pr.q[1] + ny * (th + h / 2)];
      const g = snapGrid(q, .25); q = Math.abs(nx) > .5 ? [q[0], g[1]] : [g[0], q[1]];   // вдоль стены — по сетке
    }
  }
  return { id, x: fmt(q[0]), y: fmt(q[1]), rot };
}

// ---------------------------------------------------------------- проверка
function check() {
  const out = [], P = S.b.poly, pr = S.cat.person_r_m;
  S.plan.floors.forEach((fl, fi) => {
    const tag = S.plan.floors.length > 1 ? 'Этаж ' + fl.name + ': ' : '';
    const add = (level, text, at) => out.push({ level, text: tag + text, at, fi });
    const door = fl.walls.some(w => w.style === 'outer' && (w.open || []).some(o => !opDef(o).solid && opDef(o).draw !== 'window'));
    if (fi === 0 && !door) add('err', 'нет входа: поставьте дверь или проём в наружной стене', null);
    for (const w of fl.walls) {
      if (wallLen(w) < .3) add('warn', 'очень короткая стена', w.a);
      if (!inPoly(P, w.a) && !fl.walls.some(x => x.style === 'outer' && dist(x.a, w.a) < .01)) { const q = nearEdge(P, w.a); if (q > .3) add('warn', 'конец стены вне контура здания', w.a); }
      const L = wallLen(w);
      for (const o of w.open || []) {
        const O = opDef(o), ww = opW(o);
        if (!O.solid && ww < pr * 2 + .1) add('err', O.name + ' уже человека (' + fmt(ww) + ' м, нужно от ' + fmt(pr * 2 + .1) + ' м)', pointOn(w, o.t));
        if (o.t * L - ww / 2 < -.01 || o.t * L + ww / 2 > L + .01) add('warn', O.name + ' выходит за стену', pointOn(w, o.t));
      }
      const ops = (w.open || []).slice().sort((p, q) => p.t - q.t);
      for (let i = 1; i < ops.length; i++) if ((ops[i].t - ops[i - 1].t) * L < (opW(ops[i]) + opW(ops[i - 1])) / 2 - .01) add('err', 'проёмы перекрываются', pointOn(w, ops[i].t));
    }
    for (const it of fl.items) {
      if (!itemDef(it)) { add('err', 'нет предмета «' + it.id + '» в каталоге', [it.x, it.y]); continue; }
      if (!inPoly(P, [it.x, it.y])) add('warn', itemDef(it).name + ' за пределами здания', [it.x, it.y]);
    }
    const sol = fl.items.filter(i => itemDef(i) && itemDef(i).solid);
    for (let i = 0; i < sol.length; i++) for (let j = i + 1; j < sol.length; j++) {
      const a = sol[i], b = sol[j]; if (dist([a.x, a.y], [b.x, b.y]) < .01 || itemOverlap(a, b)) add('warn', itemDef(a).name + ' пересекается с ' + itemDef(b).name, [a.x, a.y]);
    }
    for (const r of fl.rooms) if (r.rect[2] - r.rect[0] < 1 || r.rect[3] - r.rect[1] < 1) add('warn', 'комната «' + (r.name || '?') + '» меньше 1 м', [r.rect[0], r.rect[1]]);
    // проходимость: заливка с шагом 0.25 м снаружи у дверей
    if (fi === 0 && door) {
      const reach = reachMap(fl);
      for (const r of fl.rooms) {
        const c = [(r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2];
        if (!reach.test(c) && !reach.nearTest(c, Math.min(r.rect[2] - r.rect[0], r.rect[3] - r.rect[1]) / 2)) add('err', 'комната «' + (r.name || 'без названия') + '» недоступна: человек не пройдёт через двери и мебель', c);
      }
      const frac = reach.fraction(P);
      if (frac < .55) add('warn', 'доступно только ' + Math.round(frac * 100) + '% площади здания', null);
      S.reach = reach;
    }
  });
  S.issues = out; renderProps(); toast(out.length ? 'Замечаний: ' + out.length : 'Всё в порядке');
}
function nearEdge(P, p) { let m = 1e9; for (let i = 0; i < P.length; i++) m = Math.min(m, segProj(p, P[i], P[(i + 1) % P.length]).d); return m; }
function pointOn(w, t) { return [w.a[0] + (w.b[0] - w.a[0]) * t, w.a[1] + (w.b[1] - w.a[1]) * t]; }
function itemOverlap(a, b) {   // грубо: центры одного в прямоугольнике другого с учётом углов
  const [w, h] = itemRect(a), k = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]], sh = .08;
  const c = (it, w, h) => k.map(([u, v]) => { const an = (it.rot || 0) * PI / 180; const x = u * (w / 2 - sh), y = v * (h / 2 - sh); return [it.x + x * Math.cos(an) - y * Math.sin(an), it.y + x * Math.sin(an) + y * Math.cos(an)]; });
  return c(a, w, h).some(p => itemHit(b, p)) || c(b, ...itemRect(b)).some(p => itemHit(a, p));
}
function reachMap(fl) {
  const st = .25, pr = S.cat.person_r_m, sol = solids(fl), P = S.b.poly, m = 4;
  const xs = P.map(p => p[0]), ys = P.map(p => p[1]), x0 = Math.min(...xs) - m, y0 = Math.min(...ys) - m, nx = Math.ceil((Math.max(...xs) + m - x0) / st), ny = Math.ceil((Math.max(...ys) + m - y0) / st);
  const blocked = new Uint8Array(nx * ny), seen = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const p = [x0 + (i + .5) * st, y0 + (j + .5) * st];
    for (const s of sol) if (segProj(p, s.a, s.b).d < s.r + pr - .03) { blocked[j * nx + i] = 1; break; }
  }
  const idx = p => { const i = Math.floor((p[0] - x0) / st), j = Math.floor((p[1] - y0) / st); return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i; };
  const q = [];
  for (const w of fl.walls) if (w.style === 'outer') for (const o of w.open || []) {
    if (opDef(o).solid) continue;
    const c = pointOn(w, o.t), L = wallLen(w), nxv = -(w.b[1] - w.a[1]) / L, nyv = (w.b[0] - w.a[0]) / L;
    for (const sg of [-1, 1]) { const p = [c[0] + nxv * sg * 1.6, c[1] + nyv * sg * 1.6]; if (!inPoly(P, p)) { const k = idx(p); if (k >= 0 && !blocked[k] && !seen[k]) { seen[k] = 1; q.push(k); } } }
  }
  for (let h = 0; h < q.length; h++) {
    const k = q[h], i = k % nx, j = (k - i) / nx;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= ny) continue; const n = b * nx + a; if (!blocked[n] && !seen[n]) { seen[n] = 1; q.push(n); } }
  }
  const test = p => { const k = idx(p); return k >= 0 && !!seen[k]; };
  return {
    test, x0, y0, nx, ny, seen, blocked, st,
    nearTest(c, r) { for (let a = 0; a < 16; a++) for (const rr of [.5, r * .5, r * .9]) if (test([c[0] + Math.cos(a * PI / 8) * rr, c[1] + Math.sin(a * PI / 8) * rr])) return true; return false; },
    fraction(poly) { let tot = 0, ok = 0; for (let j = 0; j < ny; j += 2) for (let i = 0; i < nx; i += 2) { const p = [x0 + (i + .5) * st, y0 + (j + .5) * st]; if (!inPoly(poly, p)) continue; tot++; if (seen[j * nx + i] || blocked[j * nx + i] === 1 && nearSeen(i, j)) ok++; } return tot ? ok / tot : 1; },
  };
  function nearSeen(i, j) { for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const ii = i + a, jj = j + b; if (ii >= 0 && jj >= 0 && ii < nx && jj < ny && seen[jj * nx + ii]) return true; } return false; }
}

// ---------------------------------------------------------------- тест ходьбы
function walkStart() {
  const fl = FL(); let p = null;
  for (const w of fl.walls) if (w.style === 'outer') for (const o of w.open || []) if (!p && !opDef(o).solid) {
    const c = pointOn(w, o.t), L = wallLen(w), nx = -(w.b[1] - w.a[1]) / L, ny = (w.b[0] - w.a[0]) / L;
    for (const sg of [-1, 1]) { const q = [c[0] + nx * sg * 1.2, c[1] + ny * sg * 1.2]; if (!p && inPoly(S.b.poly, [c[0] - nx * sg * 1.2, c[1] - ny * sg * 1.2])) p = q; }
  }
  if (!p) p = s2w([cv.width / 2, cv.height / 2]);
  S.walk = { p, sol: solids(fl), trail: [p.slice()] }; S.view.k = Math.max(S.view.k, 28); $('[data-cmd=walk]').classList.add('on');
  toast('Тест ходьбы: WASD / стрелки; T — выйти. Круг — человек в масштабе игры.');
}
function walkStep(dt) {
  const W = S.walk, k = S.keys, sp = 5.5;
  let dx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0), dy = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
  if (!dx && !dy) return;
  const l = Math.hypot(dx, dy); dx = dx / l * sp * dt; dy = dy / l * sp * dt;
  const pr = S.cat.person_r_m;
  for (const [mx, my] of [[dx, 0], [0, dy]]) {
    W.p[0] += mx; W.p[1] += my;
    for (let it = 0; it < 3; it++) for (const s of W.sol) {
      const q = segProj(W.p, s.a, s.b), need = s.r + pr;
      if (q.d < need) { const nx = q.d > 1e-6 ? (W.p[0] - q.q[0]) / q.d : 1, ny = q.d > 1e-6 ? (W.p[1] - q.q[1]) / q.d : 0; W.p[0] = q.q[0] + nx * need; W.p[1] = q.q[1] + ny * need; }
    }
  }
  const tr = W.trail; if (dist(tr[tr.length - 1], W.p) > .3) { tr.push(W.p.slice()); if (tr.length > 300) tr.shift(); }
  S.view.x += (W.p[0] - S.view.x) * .2; S.view.y += (W.p[1] - S.view.y) * .2;
}

// ---------------------------------------------------------------- рисование
function resize() { const r = cv.parentElement.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); cv.width = r.width * d; cv.height = r.height * d; cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px'; if (S.b) { /* вид не трогаем */ } }
let last = 0;
function frame(t = 0) {
  const dt = Math.min(.05, (t - last) / 1000 || .016); last = t;
  if (S.walk) walkStep(dt);
  draw(); requestAnimationFrame(frame);
}
const D = () => Math.min(devicePixelRatio || 1, 2);

function draw() {
  const d = D(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#0f1115'; ctx.fillRect(0, 0, cv.width, cv.height);
  if (!S.b) { ctx.fillStyle = '#6b7280'; ctx.font = (14 * d) + 'px system-ui'; ctx.textAlign = 'center'; ctx.fillText('Выберите здание в списке слева', cv.width / 2, cv.height / 2); return; }
  const k = S.view.k; ctx.save(); ctx.translate(cv.width / 2, cv.height / 2); ctx.scale(k, k); ctx.translate(-S.view.x, -S.view.y);
  const lw = px => px * d / k;
  const fl = FL(), F0 = S.cat.floors, defF = F0[S.plan.floor] || F0[S.cat.default_floor];
  // сетка
  ctx.lineWidth = lw(1); ctx.strokeStyle = 'rgba(255,255,255,.05)'; ctx.beginPath();
  const a = s2w([0, 0]), b = s2w([cv.width, cv.height]);
  for (let x = Math.floor(a[0]); x <= b[0]; x++) { ctx.moveTo(x, a[1]); ctx.lineTo(x, b[1]); }
  for (let y = Math.floor(a[1]); y <= b[1]; y++) { ctx.moveTo(a[0], y); ctx.lineTo(b[0], y); }
  ctx.stroke();
  // нижний этаж призраком
  if (S.fi > 0) { ctx.globalAlpha = .22; drawFloorWalls(S.plan.floors[S.fi - 1], d, k); ctx.globalAlpha = 1; }
  // пол
  const P = S.b.poly; ctx.beginPath(); P.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath();
  ctx.fillStyle = defF.color; ctx.fill();
  ctx.save(); ctx.clip();
  for (const r of fl.rooms) { const F = F0[r.floor] || defF; drawFloor(F, r.rect, lw); }
  ctx.restore();
  // подписи комнат
  for (const r of fl.rooms) {
    const [x0, y0, x1, y1] = r.rect; ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.font = (11 * d / k) + 'px system-ui'; ctx.textAlign = 'center';
    ctx.fillText((r.name || '') + (r.name ? ' · ' : '') + fmt((x1 - x0) * (y1 - y0)) + ' м²', (x0 + x1) / 2, y0 + 14 * d / k);
  }
  // области, недоступные человеку (после проверки)
  if (S.reach && S.issues && S.fi === 0 && S.issues.some(i => i.level === 'err')) {
    const R = S.reach; ctx.fillStyle = 'rgba(255,70,70,.28)';
    for (let j = 0; j < R.ny; j++) for (let i = 0; i < R.nx; i++) { const k = j * R.nx + i; if (R.seen[k] || R.blocked[k]) continue; const p = [R.x0 + (i + .5) * R.st, R.y0 + (j + .5) * R.st]; if (inPoly(P, p)) ctx.fillRect(R.x0 + i * R.st, R.y0 + j * R.st, R.st, R.st); }
  }
  // мебель
  for (const it of fl.items) if (!itemDef(it) || !itemDef(it).ceiling) drawItem(it);
  drawWalls(fl, d, k, lw);
  for (const it of fl.items) if (itemDef(it) && itemDef(it).ceiling) drawItem(it);
  // выбор
  drawSel(lw);
  // заготовка стены, призраки, рамка комнаты
  drawGhost(lw);
  // тест ходьбы
  if (S.walk) {
    const W = S.walk; ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = lw(1.5); ctx.beginPath(); W.trail.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
    ctx.fillStyle = 'rgba(255,200,60,.85)'; ctx.beginPath(); ctx.arc(W.p[0], W.p[1], S.cat.person_r_m, 0, 7); ctx.fill();
    ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = lw(2); ctx.stroke();
  }
  // замечания
  if (S.issues) for (const is of S.issues) if (is.at && is.fi === S.fi) { ctx.strokeStyle = is.level === 'err' ? '#ff5b5b' : '#ffb454'; ctx.lineWidth = lw(2); ctx.beginPath(); ctx.arc(is.at[0], is.at[1], 14 * d / k, 0, 7); ctx.stroke(); }
  ctx.restore();
}

function drawFloor(F, rect, lw) {
  const [x0, y0, x1, y1] = rect; ctx.fillStyle = F.color; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  if (F.pattern === 'none') return;
  ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, x1 - x0, y1 - y0); ctx.clip(); ctx.strokeStyle = F.line; ctx.lineWidth = lw(1); ctx.beginPath();
  const st = F.pattern === 'tiles' ? 1 : .7;
  for (let x = Math.ceil(x0 / st) * st; x < x1; x += st) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
  if (F.pattern === 'tiles') for (let y = Math.ceil(y0 / st) * st; y < y1; y += st) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
  ctx.stroke(); ctx.restore();
}
function drawItem(it, alpha) {
  const De = itemDef(it); ctx.save(); ctx.translate(it.x, it.y); ctx.rotate((it.rot || 0) * PI / 180);
  if (alpha != null) ctx.globalAlpha = alpha;
  if (!De) { ctx.fillStyle = '#ff5b5b'; ctx.fillRect(-.5, -.5, 1, 1); ctx.restore(); return; }
  const C = De.colors, col = c => c && (c[0] === '$' ? C[c.slice(1)] : c);
  for (const d of De.draw) {
    const f = col(d.fill), sk = col(d.stroke);
    if (d.rect) { const [x, y, w, h] = d.rect; ctx.fillStyle = f || '#888'; ctx.beginPath(); if (d.r && ctx.roundRect) ctx.roundRect(x - w / 2, y - h / 2, w, h, d.r); else ctx.rect(x - w / 2, y - h / 2, w, h); ctx.fill(); }
    else if (d.circle) { const [x, y, r] = d.circle; ctx.fillStyle = f || '#888'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
    else if (d.line) { ctx.strokeStyle = sk || f || '#000'; ctx.lineWidth = d.lw || .1; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(d.line[0], d.line[1]); ctx.lineTo(d.line[2], d.line[3]); ctx.stroke(); }
  }
  ctx.restore();
}
function wallPieces(w) {
  const L = wallLen(w), ux = (w.b[0] - w.a[0]) / L, uy = (w.b[1] - w.a[1]) / L, at = s => [w.a[0] + ux * s, w.a[1] + uy * s];
  const ops = (w.open || []).map(o => ({ o, O: opDef(o), s0: Math.max(0, o.t * L - opW(o) / 2), s1: Math.min(L, o.t * L + opW(o) / 2) })).sort((p, q) => p.s0 - q.s0);
  const pieces = []; let s = 0;
  for (const o of ops) { if (o.s0 > s) pieces.push([at(s), at(o.s0)]); s = Math.max(s, o.s1); }
  if (s < L) pieces.push([at(s), at(L)]);
  return { pieces, ops: ops.map(o => ({ ...o, p: at(o.s0), q: at(o.s1), c: at((o.s0 + o.s1) / 2) })), ux, uy };
}
function drawWalls(fl, d, k, lw) {
  for (const w of fl.walls) {
    const D0 = wallDef(w), { pieces, ops, ux, uy } = wallPieces(w);
    ctx.lineCap = 'butt'; ctx.strokeStyle = D0.color; ctx.lineWidth = D0.thick_m;
    for (const [p, q] of pieces) { ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
    ctx.strokeStyle = D0.top; ctx.lineWidth = lw(1.2);
    for (const [p, q] of pieces) { ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
    for (const op of ops) {
      const O = op.O, th = D0.thick_m;
      if (O.draw === 'window') { ctx.strokeStyle = '#2f5d73'; ctx.lineWidth = th; ctx.beginPath(); ctx.moveTo(op.p[0], op.p[1]); ctx.lineTo(op.q[0], op.q[1]); ctx.stroke();
        ctx.strokeStyle = O.color; ctx.lineWidth = th * .55; ctx.stroke(); }
      else if (O.draw === 'door') {
        ctx.strokeStyle = O.color; ctx.lineWidth = lw(3); ctx.beginPath(); ctx.moveTo(op.p[0], op.p[1]); ctx.lineTo(op.q[0], op.q[1]); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.lineWidth = lw(1); const r = opW(op.o), an = Math.atan2(uy, ux);
        ctx.beginPath(); ctx.arc(op.p[0], op.p[1], r, an, an + PI / 2); ctx.stroke();
      } else { ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = lw(1); ctx.setLineDash([lw(4), lw(4)]); ctx.beginPath(); ctx.moveTo(op.p[0], op.p[1]); ctx.lineTo(op.q[0], op.q[1]); ctx.stroke(); ctx.setLineDash([]); }
    }
  }
}
function drawFloorWalls(fl, d, k) {
  for (const w of fl.walls) { const D0 = wallDef(w); ctx.strokeStyle = D0.color; ctx.lineWidth = D0.thick_m; ctx.beginPath(); ctx.moveTo(w.a[0], w.a[1]); ctx.lineTo(w.b[0], w.b[1]); ctx.stroke(); }
}
function drawSel(lw) {
  const s = S.sel; if (!s) return; ctx.strokeStyle = '#3f86ff'; ctx.fillStyle = '#fff'; ctx.lineWidth = lw(2);
  const knob = p => { ctx.beginPath(); ctx.rect(p[0] - lw(4), p[1] - lw(4), lw(8), lw(8)); ctx.fill(); ctx.stroke(); };
  if (s.kind === 'wall') { const th = wallDef(s.w).thick_m + lw(4); ctx.lineWidth = th; ctx.strokeStyle = 'rgba(63,134,255,.35)'; ctx.beginPath(); ctx.moveTo(s.w.a[0], s.w.a[1]); ctx.lineTo(s.w.b[0], s.w.b[1]); ctx.stroke(); ctx.strokeStyle = '#3f86ff'; ctx.lineWidth = lw(2);
    if (s.w.style !== 'outer') { knob(s.w.a); knob(s.w.b); }
    const m = [(s.w.a[0] + s.w.b[0]) / 2, (s.w.a[1] + s.w.b[1]) / 2]; ctx.fillStyle = '#9fc0ff'; ctx.font = lw(12) + 'px system-ui'; ctx.textAlign = 'center'; ctx.fillText(fmt(wallLen(s.w)) + ' м', m[0], m[1] - wallDef(s.w).thick_m - lw(6)); }
  else if (s.kind === 'open') { const { ops } = wallPieces(s.w); const op = ops.find(o => o.o === s.o); if (op) { ctx.lineWidth = wallDef(s.w).thick_m + lw(5); ctx.strokeStyle = 'rgba(63,134,255,.5)'; ctx.beginPath(); ctx.moveTo(op.p[0], op.p[1]); ctx.lineTo(op.q[0], op.q[1]); ctx.stroke(); } }
  else if (s.kind === 'room') { const [x0, y0, x1, y1] = s.r.rect; ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); for (const c of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) knob(c); }
  else if (s.kind === 'item') { const [w, h] = itemRect(s.it); ctx.save(); ctx.translate(s.it.x, s.it.y); ctx.rotate((s.it.rot || 0) * PI / 180); ctx.setLineDash([lw(4), lw(3)]); ctx.strokeRect(-w / 2, -h / 2, w, h); ctx.setLineDash([]); ctx.restore(); }
}
function drawGhost(lw) {
  const m = S.mouseW, T = S.tool;
  if (T === 'wall') {
    const dr = S.draft, sn = snapWallPt(m, dr && dr.pts[dr.pts.length - 1], S.keys.has('ShiftLeft') || S.keys.has('ShiftRight')); S.snapInfo = sn;
    const D0 = S.cat.walls[S.opt.wall];
    if (dr) { ctx.strokeStyle = 'rgba(63,134,255,.8)'; ctx.lineWidth = D0.thick_m; ctx.beginPath(); dr.pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.lineTo(sn.p[0], sn.p[1]); ctx.stroke();
      const l = dist(dr.pts[dr.pts.length - 1], sn.p); ctx.fillStyle = '#9fc0ff'; ctx.font = lw(12) + 'px system-ui'; ctx.textAlign = 'left'; ctx.fillText(fmt(l) + ' м', sn.p[0] + lw(10), sn.p[1] - lw(10)); }
    ctx.fillStyle = sn.why === 'сетка' ? '#9fc0ff' : '#6fd08c'; ctx.beginPath(); ctx.arc(sn.p[0], sn.p[1], lw(4), 0, 7); ctx.fill();
  } else if (T === 'open') {
    const w = pickWall(m, 20 / S.view.k); if (w) { const O = S.cat.openings[S.opt.open], L = wallLen(w.w), ww = O.w_m, t = clamp(snapOpenT(w.w, w.t, ww), ww / 2 / L, 1 - ww / 2 / L), c = pointOn(w.w, t), ux = (w.w.b[0] - w.w.a[0]) / L, uy = (w.w.b[1] - w.w.a[1]) / L;
      ctx.strokeStyle = 'rgba(111,208,140,.9)'; ctx.lineWidth = wallDef(w.w).thick_m + lw(4); ctx.beginPath(); ctx.moveTo(c[0] - ux * ww / 2, c[1] - uy * ww / 2); ctx.lineTo(c[0] + ux * ww / 2, c[1] + uy * ww / 2); ctx.stroke(); }
  } else if (T === 'room' && S.drag && S.drag.kind === 'newRoom') {
    const [a, b] = [S.drag.a, snapGrid(m)]; ctx.fillStyle = 'rgba(63,134,255,.2)'; ctx.strokeStyle = '#3f86ff'; ctx.lineWidth = lw(2); ctx.fillRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])); ctx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
    ctx.fillStyle = '#9fc0ff'; ctx.font = lw(12) + 'px system-ui'; ctx.textAlign = 'left'; ctx.fillText(fmt(Math.abs(a[0] - b[0])) + '×' + fmt(Math.abs(a[1] - b[1])) + ' м', b[0] + lw(8), b[1] - lw(8));
  } else if (T === 'item') {
    const it = placeItem(S.opt.item, m, S.keys.has('AltLeft') || S.keys.has('AltRight')); drawItem(it, .6);
    const [w, h] = itemRect(it); ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(it.rot * PI / 180); ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = lw(1); ctx.strokeRect(-w / 2, -h / 2, w, h); ctx.restore();
  }
  if (!S.walk && (T === 'item' || T === 'wall')) { ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = lw(1); ctx.setLineDash([lw(3), lw(3)]); ctx.beginPath(); ctx.arc(m[0], m[1], S.cat.person_r_m, 0, 7); ctx.stroke(); ctx.setLineDash([]); }   // человек для сравнения
}
function snapOpenT(w, t, ww) { const L = wallLen(w), s = Math.round(t * L / .25) * .25; return s / L; }

// ---------------------------------------------------------------- ввод
function evPos(e) { const r = cv.getBoundingClientRect(), d = D(); return [(e.clientX - r.left) * d, (e.clientY - r.top) * d]; }
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => {
  e.preventDefault(); const p = evPos(e), before = s2w(p), f = Math.exp(-e.deltaY * .0015);
  S.view.k = clamp(S.view.k * f, 4, 200); const after = s2w(p); S.view.x += before[0] - after[0]; S.view.y += before[1] - after[1];
}, { passive: false });
cv.addEventListener('mousedown', e => {
  cv.focus(); if (!S.b) return; const p = evPos(e), w = s2w(p); S.mouse = p; S.mouseW = w;
  if (e.button === 1 || e.button === 2 || S.keys.has('Space')) { S.drag = { kind: 'pan', p, v: { ...S.view } }; return; }
  if (e.button !== 0 || S.walk) return;
  const T = S.tool, fl = FL();
  if (T === 'select') {
    const h = handleAt(w); if (h) { S.drag = { kind: 'handle', ...h, moved: false }; return; }
    const s = pick(w); S.sel = s; renderProps();
    if (s) {
      if (s.kind === 'item') S.drag = { kind: 'item', it: s.it, off: [w[0] - s.it.x, w[1] - s.it.y], moved: false };
      else if (s.kind === 'wall' && s.w.style !== 'outer') S.drag = { kind: 'wall', w: s.w, from: w, a: s.w.a.slice(), b: s.w.b.slice(), moved: false };
      else if (s.kind === 'open') S.drag = { kind: 'open', ...s, moved: false };
      else if (s.kind === 'room') S.drag = { kind: 'room', r: s.r, from: w, rect: s.r.rect.slice(), moved: false };
    }
  } else if (T === 'wall') {
    const sn = snapWallPt(w, S.draft && S.draft.pts[S.draft.pts.length - 1], e.shiftKey);
    if (!S.draft) S.draft = { pts: [sn.p] };
    else { const last = S.draft.pts[S.draft.pts.length - 1]; if (dist(last, sn.p) < .05) return; fl.walls.push({ a: last.slice(), b: sn.p.slice(), style: S.opt.wall, open: [] }); S.draft.pts.push(sn.p); commit(); }
  } else if (T === 'open') {
    const hit = pickWall(w, 20 / S.view.k); if (!hit) return;
    const O = S.cat.openings[S.opt.open], L = wallLen(hit.w), t = clamp(snapOpenT(hit.w, hit.t, O.w_m), O.w_m / 2 / L, 1 - O.w_m / 2 / L);
    if (O.w_m > L) return toast('Стена короче проёма');
    if ((hit.w.open || []).some(o => Math.abs(o.t - t) * L < (opW(o) + O.w_m) / 2 - .01)) return toast('Здесь уже есть проём');
    const o = { t: fmt(t * 1000) / 1000, kind: S.opt.open }; (hit.w.open || (hit.w.open = [])).push(o); S.sel = { kind: 'open', w: hit.w, o }; commit();
  } else if (T === 'room') { S.drag = { kind: 'newRoom', a: snapGrid(w) }; }
  else if (T === 'item') { const it = placeItem(S.opt.item, w, e.altKey); fl.items.push(it); S.sel = { kind: 'item', it }; commit(); }
  else if (T === 'erase') { const s = pick(w); if (s) { S.sel = s; delSel(); } }
});
cv.addEventListener('dblclick', e => { if (S.tool === 'wall') endDraft(); });
window.addEventListener('mousemove', e => {
  if (!S.b) return; const p = evPos(e), w = s2w(p); S.mouse = p; S.mouseW = w;
  $('#stCoords').textContent = 'x ' + fmt(w[0]) + '  y ' + fmt(w[1]) + ' м';
  const dr = S.drag; if (!dr) return;
  if (dr.kind === 'pan') { S.view.x = dr.v.x - (p[0] - dr.p[0]) / S.view.k; S.view.y = dr.v.y - (p[1] - dr.p[1]) / S.view.k; return; }
  const free = e.altKey;
  if (dr.kind === 'item') { const q = free ? [w[0] - dr.off[0], w[1] - dr.off[1]] : snapGrid([w[0] - dr.off[0], w[1] - dr.off[1]], .25); if (q[0] !== dr.it.x || q[1] !== dr.it.y) { dr.moved = true; dr.it.x = fmt(q[0]); dr.it.y = fmt(q[1]); renderPropsSoft(); } }
  else if (dr.kind === 'handle') { dr.moved = true; dragHandle(dr, w, e.shiftKey); }
  else if (dr.kind === 'wall') { const g = snapGrid([w[0] - dr.from[0], w[1] - dr.from[1]]); dr.moved = true; dr.w.a = [dr.a[0] + g[0], dr.a[1] + g[1]]; dr.w.b = [dr.b[0] + g[0], dr.b[1] + g[1]]; }
  else if (dr.kind === 'room') { const g = snapGrid([w[0] - dr.from[0], w[1] - dr.from[1]]); dr.moved = true; const r = dr.rect; dr.r.rect = [r[0] + g[0], r[1] + g[1], r[2] + g[0], r[3] + g[1]]; }
  else if (dr.kind === 'open') { const L = wallLen(dr.w), q = segProj(w, dr.w.a, dr.w.b), ww = opW(dr.o), t = clamp(snapOpenT(dr.w, q.t, ww), ww / 2 / L, 1 - ww / 2 / L);
    if (!(dr.w.open || []).some(o => o !== dr.o && Math.abs(o.t - t) * L < (opW(o) + ww) / 2 - .01)) { dr.o.t = fmt(t * 1000) / 1000; dr.moved = true; } }
});
window.addEventListener('mouseup', e => {
  const dr = S.drag; S.drag = null; if (!dr) return;
  if (dr.kind === 'newRoom') {
    const a = dr.a, b = snapGrid(S.mouseW), r = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    if (r[2] - r[0] >= 1 && r[3] - r[1] >= 1) { const room = { rect: r, floor: S.opt.floor, name: roomName() }; FL().rooms.push(room); S.sel = { kind: 'room', r: room }; commit(); }
  } else if (dr.moved) commit();
});
function roomName() { return 'Комната ' + (FL().rooms.length + 1); }
function handleAt(w) {
  const s = S.sel, r = 10 / S.view.k; if (!s) return null;
  if (s.kind === 'wall' && s.w.style !== 'outer') { for (const e of ['a', 'b']) if (dist(w, s.w[e]) < r) return { what: 'wallEnd', w: s.w, end: e }; }
  if (s.kind === 'room') { const [x0, y0, x1, y1] = s.r.rect; for (const [i, c] of [[[0, 1], [x0, y0]], [[2, 1], [x1, y0]], [[2, 3], [x1, y1]], [[0, 3], [x0, y1]]]) if (dist(w, c) < r) return { what: 'roomCorner', r: s.r, ix: i }; }
  return null;
}
function dragHandle(dr, w, free) {
  if (dr.what === 'wallEnd') { const from = dr.w[dr.end === 'a' ? 'b' : 'a']; dr.w[dr.end] = snapWallPt(w, from, free).p; }
  else if (dr.what === 'roomCorner') { const g = snapGrid(w), R = dr.r.rect; R[dr.ix[0]] = g[0]; R[dr.ix[1]] = g[1]; if (R[0] > R[2]) { R.splice(0, 4, R[2], R[1], R[0], R[3]); dr.ix = [dr.ix[0] === 0 ? 2 : 0, dr.ix[1]]; } if (R[1] > R[3]) { R.splice(0, 4, R[0], R[3], R[2], R[1]); dr.ix = [dr.ix[0], dr.ix[1] === 1 ? 3 : 1]; } }
}
function endDraft() { S.draft = null; }
function delSel() {
  const s = S.sel, fl = FL(); if (!s) return;
  if (s.kind === 'item') fl.items.splice(fl.items.indexOf(s.it), 1);
  else if (s.kind === 'room') fl.rooms.splice(fl.rooms.indexOf(s.r), 1);
  else if (s.kind === 'open') s.w.open.splice(s.w.open.indexOf(s.o), 1);
  else if (s.kind === 'wall') { if (s.w.style === 'outer') return toast('Наружные стены не удаляются (кнопка «Пересоздать наружные стены» — слева в свойствах здания)'); fl.walls.splice(fl.walls.indexOf(s.w), 1); }
  S.sel = null; commit();
}
window.addEventListener('keydown', e => {
  if (e.target.matches('input, select, textarea')) { if (e.key === 'Escape') e.target.blur(); return; }
  S.keys.add(e.code);
  if (e.code === 'Space' && S.b) e.preventDefault();
  if (e.ctrlKey || e.metaKey) {
    if (e.code === 'KeyZ') { e.preventDefault(); undo(e.shiftKey ? 1 : -1); }
    else if (e.code === 'KeyY') { e.preventDefault(); undo(1); }
    else if (e.code === 'KeyS') { e.preventDefault(); save(); }
    else if (e.code === 'KeyD' && S.sel && S.sel.kind === 'item') { e.preventDefault(); const c = { ...S.sel.it, x: S.sel.it.x + .5, y: S.sel.it.y + .5 }; FL().items.push(c); S.sel = { kind: 'item', it: c }; commit(); }
    return;
  }
  if (!S.b) return;
  const K = { KeyV: 'select', KeyW: 'wall', KeyD: 'open', KeyB: 'room', KeyF: 'item', KeyX: 'erase' };
  if (S.walk) { if (e.code === 'KeyT' || e.code === 'Escape') walkStop(); return; }
  if (K[e.code]) { setTool(K[e.code]); return; }
  if (e.code === 'Delete' || e.code === 'Backspace') delSel();
  else if (e.code === 'Escape') { if (S.draft) endDraft(); else { S.sel = null; renderProps(); } }
  else if (e.code === 'Enter') endDraft();
  else if (e.code === 'KeyR') rotateSel(e.shiftKey ? -15 : 90);
  else if (e.code === 'KeyT') walkStart();
  else if (e.code === 'KeyC') check();
  else if (e.code === 'Home') fitView();
});
window.addEventListener('keyup', e => S.keys.delete(e.code));
window.addEventListener('blur', () => S.keys.clear());
function rotateSel(d) {
  if (S.tool === 'item' && !S.sel) { S.opt.rot = (S.opt.rot + d + 360) % 360; return; }
  const s = S.sel; if (!s || s.kind !== 'item') { S.opt.rot = (S.opt.rot + d + 360) % 360; return; }
  s.it.rot = (((s.it.rot || 0) + d) % 360 + 360) % 360; commit();
}
function walkStop() { S.walk = null; $('[data-cmd=walk]').classList.remove('on'); }

// ---------------------------------------------------------------- панели
const TOOLS = [['select', '↖', 'Выбор', 'V'], ['wall', '▭', 'Стена', 'W'], ['open', '🚪', 'Проём', 'D'], ['room', '▦', 'Комната', 'B'], ['item', '🛋', 'Мебель', 'F'], ['erase', '✖', 'Стереть', 'X']];
function setTool(t) {
  S.tool = t; S.draft = null; if (t !== 'select' && t !== 'erase') { /* выбор оставляем */ }
  $('#tools').replaceChildren(...TOOLS.map(([id, ic, n, k]) => el('button', { class: 'tool' + (id === t ? ' active' : ''), onclick: () => setTool(id), title: n + ' (' + k + ')' }, el('span', { class: 'ic' }, ic), n, el('span', { class: 'k' }, k))));
  const o = $('#toolOpts'); o.replaceChildren();
  const sel = (key, map, label, extra) => { const s = el('select', { onchange: () => { S.opt[key] = s.value; if (extra) extra(); } }, ...Object.entries(map).map(([id, v]) => el('option', { value: id }, v.name + (v.w_m ? ' · ' + v.w_m + ' м' : '')))); s.value = S.opt[key]; return el('div', { class: 'row' }, el('label', {}, label), s); };
  if (t === 'wall') o.append(sel('wall', Object.fromEntries(Object.entries(S.cat.walls).filter(([k]) => k !== 'outer')), 'Тип стены'), el('div', { class: 'hint' }, 'Клик — точка, двойной клик / Enter — закончить. Без Shift стена выравнивается по осям. Тянется от узла и к стене.'));
  if (t === 'open') o.append(sel('open', S.cat.openings, 'Вид'), el('div', { class: 'hint' }, 'Наведите на стену и щёлкните. В режиме выбора проём можно сдвинуть вдоль стены. Человек в игре проходит в проём от 0,8 м.'));
  if (t === 'room') o.append(sel('floor', S.cat.floors, 'Покрытие'), el('div', { class: 'hint' }, 'Протяните прямоугольник: пол комнаты. Углы выбранной комнаты тянутся.'));
  if (t === 'item') o.append(el('div', { class: 'hint' }, 'Выберите предмет ниже. R — повернуть, у стены предмет сам встаёт спиной к ней, Alt — без привязки.'));
  if (t === 'select') o.append(el('div', { class: 'hint' }, 'Клик — выбрать, перетаскивание — двигать. Delete — удалить, R — повернуть, Ctrl+D — копия. Колесо — масштаб, средняя кнопка или Пробел+мышь — сдвиг.'));
  $('#secPal').hidden = t !== 'item'; if (t === 'item') renderPalette();
  $('#stHint').textContent = { select: 'Выбор и перемещение', wall: 'Стена: клик — точка, Enter — закончить', open: 'Клик по стене — поставить проём', room: 'Протяните комнату', item: 'Клик — поставить предмет', erase: 'Клик — удалить' }[t];
}
function itemIcon(id) {
  const c = el('canvas', { width: 96, height: 72 }), De = S.cat.items[id], [w, h] = De.size_m, k = Math.min(80 / w, 56 / h);
  const g = c.getContext('2d'); g.translate(48, 36); g.scale(k, k);
  const C = De.colors, col = v => v && (v[0] === '$' ? C[v.slice(1)] : v);
  for (const d of De.draw) { const f = col(d.fill), sk = col(d.stroke);
    if (d.rect) { const [x0, y0, w0, h0] = d.rect; g.fillStyle = f || '#888'; g.beginPath(); if (d.r && g.roundRect) g.roundRect(x0 - w0 / 2, y0 - h0 / 2, w0, h0, d.r); else g.rect(x0 - w0 / 2, y0 - h0 / 2, w0, h0); g.fill(); }
    else if (d.circle) { g.fillStyle = f || '#888'; g.beginPath(); g.arc(d.circle[0], d.circle[1], d.circle[2], 0, 7); g.fill(); }
    else if (d.line) { g.strokeStyle = sk || f || '#000'; g.lineWidth = d.lw || .1; g.lineCap = 'round'; g.beginPath(); g.moveTo(d.line[0], d.line[1]); g.lineTo(d.line[2], d.line[3]); g.stroke(); } }
  return c;
}
function renderPalette() {
  const box = $('#palette'); box.replaceChildren();
  const cats = {}; for (const [id, it] of Object.entries(S.cat.items)) (cats[it.category] || (cats[it.category] = [])).push(id);
  for (const [cn, ids] of Object.entries(cats)) {
    box.append(el('div', { class: 'pal-cat' }, cn), el('div', { class: 'pal' }, ...ids.map(id => el('button', { class: id === S.opt.item ? 'on' : '', title: S.cat.items[id].name + ' · ' + S.cat.items[id].size_m.join('×') + ' м', onclick: () => { S.opt.item = id; S.sel = null; renderPalette(); } }, itemIcon(id), S.cat.items[id].name))));
  }
}
function renderTabs() {
  const box = $('#floorTabs'); if (!S.plan) return; box.replaceChildren();
  S.plan.floors.forEach((f, i) => box.append(el('button', { class: i === S.fi ? 'on' : '', onclick: () => { S.fi = i; S.sel = null; S.issues = null; renderTabs(); renderProps(); } }, 'Этаж ' + f.name)));
  box.append(el('button', { title: 'Добавить этаж (наружные стены копируются)', onclick: addFloor }, '＋'));
}
function addFloor() {
  const n = S.plan.floors.length + 1, base = S.plan.floors[0];
  S.plan.floors.push({ name: String(n), walls: base.walls.filter(w => w.style === 'outer').map(w => ({ a: w.a.slice(), b: w.b.slice(), style: 'outer', open: JSON.parse(JSON.stringify(w.open || [])) })), rooms: [], items: [] });
  S.fi = n - 1; commit(); renderTabs(); toast('Этаж ' + n + ' добавлен. В игре сейчас играется только первый этаж.');
}

function row(label, node) { return el('div', { class: 'row' }, el('label', {}, label), node); }
function num(v, on, step = .5) { const i = el('input', { type: 'number', step, value: fmt(v) }); i.onchange = () => { const x = parseFloat(i.value); if (Number.isFinite(x)) on(x); }; return i; }
function selOf(map, cur, on) { const s = el('select', {}, ...Object.entries(map).map(([id, v]) => el('option', { value: id }, v.name))); s.value = cur; s.onchange = () => on(s.value); return s; }
let softTimer = 0;
function renderPropsSoft() { clearTimeout(softTimer); softTimer = setTimeout(renderProps, 60); }
function renderProps() {
  const box = $('#props'), title = $('#propTitle'); box.replaceChildren();
  if (!S.b) { title.textContent = 'Свойства'; box.append(el('div', { class: 'hint' }, 'Выберите здание слева. Планы лежат в maps/<карта>.interiors.json и подхватываются игрой при запуске.')); return; }
  const s = S.sel, fl = FL(), ch = () => { commit(); };
  if (s && s.kind === 'wall') {
    title.textContent = 'Стена'; const w = s.w;
    box.append(row('Тип', w.style === 'outer' ? el('span', {}, 'наружная') : selOf(Object.fromEntries(Object.entries(S.cat.walls).filter(([k]) => k !== 'outer')), w.style, v => { w.style = v; ch(); })),
      kv('Длина', fmt(wallLen(w)) + ' м'), kv('Толщина', wallDef(w).thick_m + ' м'));
    if (w.style !== 'outer') box.append(row('Начало', pair(w.a, ch)), row('Конец', pair(w.b, ch)));
    box.append(el('div', { class: 'hint' }, 'Проёмы: ' + ((w.open || []).length || 'нет')), el('button', { class: 'mini danger', onclick: delSel }, 'Удалить стену'));
  } else if (s && s.kind === 'open') {
    title.textContent = 'Проём'; const o = s.o, L = wallLen(s.w);
    box.append(row('Вид', selOf(S.cat.openings, o.kind, v => { o.kind = v; delete o.w; ch(); })),
      row('Ширина, м', num(opW(o), v => { o.w = clamp(v, .5, L); ch(); }, .1)),
      row('Положение', num(o.t * L, v => { o.t = clamp(v / L, opW(o) / 2 / L, 1 - opW(o) / 2 / L); ch(); }, .25)),
      kv('Стена', fmt(L) + ' м'), el('button', { class: 'mini danger', onclick: delSel }, 'Удалить проём'));
  } else if (s && s.kind === 'room') {
    title.textContent = 'Комната'; const r = s.r;
    box.append(row('Название', (() => { const i = el('input', { value: r.name || '', placeholder: 'Кухня' }); i.onchange = () => { r.name = i.value; ch(); }; return i; })()),
      row('Покрытие', selOf(S.cat.floors, r.floor, v => { r.floor = v; ch(); })),
      row('x от / до', rectPair(r.rect, 0, 2, ch)), row('y от / до', rectPair(r.rect, 1, 3, ch)),
      kv('Площадь', fmt((r.rect[2] - r.rect[0]) * (r.rect[3] - r.rect[1])) + ' м²'), el('button', { class: 'mini danger', onclick: delSel }, 'Удалить комнату'));
  } else if (s && s.kind === 'item') {
    const it = s.it, De = itemDef(it); title.textContent = De ? De.name : 'Предмет';
    box.append(row('Поворот', (() => { const sl = el('select', {}, ...[0, 90, 180, 270].map(v => el('option', { value: v }, v + '°'))); if (![0, 90, 180, 270].includes(it.rot || 0)) sl.append(el('option', { value: it.rot }, it.rot + '°')); sl.value = it.rot || 0; sl.onchange = () => { it.rot = +sl.value; ch(); }; return sl; })()),
      row('x, y', pair([it.x, it.y], ch, v => { it.x = v[0]; it.y = v[1]; }, .25)),
      De ? kv('Размер', De.size_m.join(' × ') + ' м') : null, De ? kv('Твёрдый', De.solid ? 'да' : 'нет') : null,
      el('div', { class: 'row two' }, el('button', { class: 'mini', onclick: () => { const c = { ...it, x: it.x + .5, y: it.y + .5 }; fl.items.push(c); S.sel = { kind: 'item', it: c }; commit(); } }, 'Копия'), el('button', { class: 'mini danger', onclick: delSel }, 'Удалить')));
  } else {
    title.textContent = S.b.label;
    const b = S.b, area = polyArea(b.poly);
    box.append(kv('Адрес / id', b.id), kv('Тип OSM', b.kind), kv('Размер', fmt(b.w) + ' × ' + fmt(b.d) + ' м'), kv('Площадь пятна', fmt(area) + ' м²'), kv('Этажей в карте', b.floors),
      row('Пол по умолчанию', selOf(S.cat.floors, S.plan.floor || S.cat.default_floor, v => { S.plan.floor = v; ch(); })),
      kv('Стен / комнат / предметов', fl.walls.length + ' / ' + fl.rooms.length + ' / ' + fl.items.length),
      el('div', { class: 'row two' }, el('button', { class: 'mini', onclick: () => { if (confirm('Пересоздать наружные стены по контуру? Двери и окна в них пропадут.')) { fl.walls = fl.walls.filter(w => w.style !== 'outer').concat(outerWalls(S.b.poly)); S.sel = null; commit(); } } }, 'Пересоздать наружные стены'),
        el('button', { class: 'mini danger', onclick: () => { if (confirm('Очистить план этажа?')) { fl.walls = outerWalls(S.b.poly); fl.rooms = []; fl.items = []; S.sel = null; commit(); } } }, 'Очистить этаж')),
      el('div', { class: 'row two' }, el('button', { class: 'mini', onclick: () => { if (S.plan.floors.length > 1) { if (confirm('Удалить этаж ' + fl.name + '?')) { S.plan.floors.splice(S.fi, 1); S.fi = 0; renderTabs(); commit(); } } else toast('Единственный этаж не удалить'); } }, 'Удалить этаж'),
        el('button', { class: 'mini danger', onclick: () => { if (confirm('Убрать план этого здания из карты? Дом снова станет обычным.')) { delete S.doc.buildings[S.bId]; S.plan = { floors: [{ name: '1', walls: outerWalls(S.b.poly), rooms: [], items: [] }] }; S.fi = 0; S.dirty = true; saveDraft(); updDirty(); renderTabs(); renderPicker(); renderProps(); } } }, 'Убрать план')),
      el('button', { class: 'mini wide', onclick: () => { closeBuilding(); renderPicker(); history.replaceState(null, '', '?map=' + S.mapId); } }, '← К списку зданий'));
    if (S.issues) {
      box.append(el('h3', { style: 'margin-top:12px' }, 'Проверка'));
      if (!S.issues.length) box.append(el('div', { class: 'issue ok' }, 'Замечаний нет: вход есть, двери проходимы, комнаты достижимы.'));
      for (const is of S.issues) box.append(el('div', { class: 'issue ' + is.level, onclick: () => { if (is.fi !== S.fi) { S.fi = is.fi; renderTabs(); } if (is.at) { S.view.x = is.at[0]; S.view.y = is.at[1]; } } }, is.text));
    }
  }
}
const kv = (k, v) => el('div', { class: 'kv' }, el('span', {}, k), el('b', {}, v));
function pair(p, ch, set, step = .5) { const a = num(p[0], v => { set ? set([v, p[1]]) : (p[0] = v); ch(); }, step), b = num(p[1], v => { set ? set([p[0], v]) : (p[1] = v); ch(); }, step); const d = el('div', { class: 'row two', style: 'margin:0;flex:1' }, a, b); return d; }
function rectPair(r, i, j, ch) { const d = el('div', { class: 'row two', style: 'margin:0;flex:1' }, num(r[i], v => { r[i] = Math.min(v, r[j] - 1); ch(); }), num(r[j], v => { r[j] = Math.max(v, r[i] + 1); ch(); })); return d; }
function polyArea(P) { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; }

function toast(text, ms = 2600) { const t = $('#toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), ms); }

function bindUI() {
  $('#bSearch').oninput = renderPicker; $('#bKind').onchange = renderPicker; $('#bOnly').onchange = renderPicker;
  const cmd = {
    undo: () => undo(-1), redo: () => undo(1), save, download: () => { putPlanInDoc(); download(JSON.stringify(S.doc, null, 1) + '\n'); },
    walk: () => { if (!S.b) return; S.walk ? walkStop() : walkStart(); }, check: () => { if (S.b) check(); },
    openMapFile: () => $('#mapFile').click(), openPlans: () => $('#plansFile').click(),
  };
  for (const b of document.querySelectorAll('[data-cmd]')) b.onclick = () => cmd[b.dataset.cmd]();
  $('#mapFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { S.map = JSON.parse(await f.text()); S.mapId = f.name.replace(/\.citymap\.json$|\.json$/, ''); S.doc = { format: 'r404-interiors', version: 1, map: S.mapId, buildings: {} }; indexBuildings(); renderPicker(); closeBuilding(); toast('Карта «' + S.mapId + '»: зданий ' + S.bList.length); } catch (err) { toast('Не карта: ' + err.message); } e.target.value = ''; };
  $('#plansFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const d = JSON.parse(await f.text()); if (d.format !== 'r404-interiors') throw new Error('нужен format "r404-interiors"'); S.doc = d; S.dirty = true; updDirty(); renderPicker(); closeBuilding(); toast('Планов: ' + Object.keys(d.buildings).length); } catch (err) { toast('Не файл планов: ' + err.message); } e.target.value = ''; };
  window.addEventListener('beforeunload', e => { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });
  setTool('select'); renderProps();
}
boot();
