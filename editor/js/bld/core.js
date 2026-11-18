// Редактор зданий и площадок «Район 404» — ядро: состояние, геометрия, каталог, история, файлы.
// Классические скрипты с общей областью (порядок — editor/building.html): core → sites → check → draw → tools → panels → main.
// Каталог — data/interiors.json, здания — citymaps/<карта>.citymap.json, планы — maps/<карта>.interiors.json (формат: editor/spec/INTERIORS.md).
// Оси плана — метры карты: (0, 0) — якорь, +x вдоль ширины / оси станции, +y вглубь (вниз по экрану), фасад здания — сверху (−y).
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const k in attrs) {
    if (k === 'class') e.className = attrs[k]; else if (k.startsWith('on')) e[k] = attrs[k]; else if (k === 'html') e.innerHTML = attrs[k]; else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
};
const fmt = v => Math.round(v * 100) / 100;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const PI = Math.PI;
const clone = o => JSON.parse(JSON.stringify(o));

// ---------------------------------------------------------------- состояние
const S = {
  cat: null,                 // каталог data/interiors.json
  mapId: '', map: null,      // исходник карты
  doc: null,                 // файл планов { format, version: 2, map, buildings: {id: план}, sites: {id: план} }
  bList: [],                 // здания карты для выбора
  ref: null,                 // геометрия станций метро (maps/<карта>.metro-ref.json) или null
  site: null,                // что редактируем: { id, kind: 'building'|'site', label, poly, w, d, anchor?, refSt? }
  plan: null, li: 0,         // план и номер редактируемого уровня
  tool: 'select', sel: null,
  view: { x: 0, y: 0, k: 20 },
  opt: { wall: 'inner', open: 'door', floor: 'wood', item: 'table', rot: 0, stair: 'stairs', trig: 'message', layers: { floors: true, ref: true, trig: true, other: true } },
  draft: null, drag: null, mouse: [0, 0], mouseW: [0, 0], pick: null,
  hist: [], histI: -1, dirty: false,
  walk: null, issues: null, reach: null, keys: new Set(),
};
const LV = () => S.plan.levels[S.li];

// ---------------------------------------------------------------- каталог
const wallDef = w => S.cat.walls[w.style] || S.cat.walls.inner;
const opDef = o => S.cat.openings[o.kind] || S.cat.openings.door;
const opW = o => o.w ?? opDef(o).w_m;
const itemDef = it => S.cat.items[it.id];
const itemRect = it => { const D = itemDef(it); return D ? D.size_m : [1, 1]; };
const stairDef = st => S.cat.stairs[st.kind] || S.cat.stairs.stairs;
const GRID = () => S.cat.grid_m;
const wallLen = w => dist(w.a, w.b);
const pointOn = (w, t) => [w.a[0] + (w.b[0] - w.a[0]) * t, w.a[1] + (w.b[1] - w.a[1]) * t];
// управляемая дверь: с uid или автоматическая — открывается и закрывается в игре
const isCtl = o => !!(o.uid || o.auto);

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
const inRect = (r, p) => p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3];
function toLocal(it, p) { const a = (it.rot || 0) * PI / 180, dx = p[0] - it.x, dy = p[1] - it.y; return [dx * Math.cos(a) + dy * Math.sin(a), -dx * Math.sin(a) + dy * Math.cos(a)]; }
function itemHit(it, p) { const l = toLocal(it, p), [w, h] = itemRect(it); return Math.abs(l[0]) <= w / 2 && Math.abs(l[1]) <= h / 2; }
function polyArea(P) { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; }
// контур, сдвинутый внутрь на d (угол — по пересечению сдвинутых сторон): наружная стена целиком лежит в доме, её внешняя грань — контур
function insetPoly(P, d) {
  const n = P.length; let area = 0; for (let i = 0; i < n; i++) { const p = P[i], q = P[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
  const sg = area > 0 ? 1 : -1, lines = P.map((p, i) => {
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
// прямоугольник стенами того же стиля по его краям (для верхних уровней)
const stairRect = st => { const L = dist(st.a, st.b) || 1, ux = (st.b[0] - st.a[0]) / L, uy = (st.b[1] - st.a[1]) / L, hw = (st.w ?? stairDef(st).w_m) / 2;
  return { L, ux, uy, hw, poly: [[st.a[0] - uy * hw, st.a[1] + ux * hw], [st.b[0] - uy * hw, st.b[1] + ux * hw], [st.b[0] + uy * hw, st.b[1] - ux * hw], [st.a[0] + uy * hw, st.a[1] - ux * hw]] }; };

// твёрдое для человека: отрезки-капсулы (метры) на уровне. Те же правила, что в js/interiors.js
function solids(lv) {
  const out = [];
  for (const wl of lv.walls) {
    const D = wallDef(wl), L = wallLen(wl); if (L < .05) continue;
    const ux = (wl.b[0] - wl.a[0]) / L, uy = (wl.b[1] - wl.a[1]) / L, at = s => [wl.a[0] + ux * s, wl.a[1] + uy * s];
    const ops = (wl.open || []).map(o => ({ o, O: opDef(o), s0: Math.max(0, o.t * L - opW(o) / 2), s1: Math.min(L, o.t * L + opW(o) / 2) })).sort((p, q) => p.s0 - q.s0);
    let u0 = 0;
    for (const x of ops) { if (x.O.solid) continue; if (x.s0 > u0) out.push({ a: at(u0), b: at(x.s0), r: D.thick_m / 2, wall: wl }); u0 = Math.max(u0, x.s1); }
    if (u0 < L) out.push({ a: at(u0), b: at(L), r: D.thick_m / 2, wall: wl });
  }
  for (const it of lv.items) {
    const De = itemDef(it); if (!De || !De.solid) continue;
    const [w, h] = De.size_m, lg = Math.max(w, h), sh = Math.min(w, h), half = (lg - sh) / 2, ax = w >= h ? [1, 0] : [0, 1], a = (it.rot || 0) * PI / 180, c = Math.cos(a), s = Math.sin(a);
    const loc = k => [it.x + ax[0] * k * c - ax[1] * k * s, it.y + ax[0] * k * s + ax[1] * k * c];
    out.push({ a: loc(-half), b: loc(half), r: Math.max(sh / 2 - .02, .05), item: it });
  }
  return out;
}
// где можно стоять на уровне: земля — везде, выше — плиты перекрытия (комнаты) или контур здания, если комнат нет; метро-платформа — по подложке
function slabsOf(lv) {
  if (lv.z <= .2) return null;
  const rs = lv.rooms.filter(r => r.slab !== false).map(r => r.rect);
  if (rs.length) return rs;
  if (lv.bind === 'metro' && S.site && S.site.refSt) { const P = S.site.refSt.plat; return [[P.u0, -P.v, P.u1, P.v]]; }
  return S.site && S.site.kind === 'building' ? 'footprint' : [];
}
function onSlab(lv, p) {
  const sl = slabsOf(lv); if (!sl) return true;
  if (sl === 'footprint') return inPoly(S.site.poly, p);
  return sl.some(r => inRect(r, p));
}

// ---------------------------------------------------------------- миграция v1 → v2
function migratePlan(pl) {
  if (!pl.levels) { pl.levels = pl.floors || []; delete pl.floors; }
  pl.levels.forEach((L, i) => {
    if (L.z == null) L.z = fmt(i * S.cat.levels.height_m);
    L.walls = L.walls || []; L.rooms = L.rooms || []; L.items = L.items || []; L.stairs = L.stairs || []; L.triggers = L.triggers || [];
    L.name = L.name || String(i + 1);
  });
  return pl;
}
function newLevel(name, z, poly) { return { name, z, walls: poly ? outerWalls(poly) : [], rooms: [], items: [], stairs: [], triggers: [] }; }
function uniqueUid(prefix) {
  const used = new Set(allUids().map(x => x.uid)); let i = 1; while (used.has(prefix + i)) i++; return prefix + i;
}
// все uid плана: двери, предметы, триггеры — для ссылок из действий
function allUids() {
  const out = [];
  if (!S.plan) return out;
  S.plan.levels.forEach((L, li) => {
    for (const w of L.walls) for (const o of w.open || []) if (o.uid) out.push({ uid: o.uid, kind: 'door', li, o });
    for (const it of L.items) if (it.uid) out.push({ uid: it.uid, kind: 'item', li, o: it });
    for (const t of L.triggers) if (t.uid) out.push({ uid: t.uid, kind: 'trigger', li, o: t });
  });
  return out;
}

// ---------------------------------------------------------------- история
const snapshot = () => JSON.stringify(S.plan);
function pushHist(first) {
  const s = snapshot();
  if (!first && S.hist[S.histI] === s) return;
  S.hist = S.hist.slice(0, S.histI + 1); S.hist.push(s); if (S.hist.length > 150) S.hist.shift(); S.histI = S.hist.length - 1;
  if (!first) { S.dirty = true; S.issues = null; S.reach = null; saveDraft(); updDirty(); }
}
function undo(d) {
  const i = S.histI + d; if (i < 0 || i >= S.hist.length) return;
  S.histI = i; S.plan = JSON.parse(S.hist[i]); S.li = Math.min(S.li, S.plan.levels.length - 1); S.sel = null; S.dirty = true; S.issues = null; S.reach = null; saveDraft(); updDirty(); renderTabs(); renderProps();
}
const commit = () => { pushHist(); renderProps(); };

// ---------------------------------------------------------------- файлы
async function jget(url) { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(url + ': HTTP ' + r.status); return r.json(); }
const DRAFT = id => 'r404int2.' + id;
function readDraft(id) { try { const s = localStorage.getItem(DRAFT(id)); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
function saveDraft() { try { putPlanInDoc(); localStorage.setItem(DRAFT(S.mapId), JSON.stringify(S.doc)); } catch (e) { /* localStorage недоступен */ } }
function updDirty() { $('#dirty').textContent = S.dirty ? '● не сохранено' : ''; }
// чистый вид плана для файла: округление, без служебных полей
function cleanPlan(plan) {
  const r2 = p => [fmt(p[0]), fmt(p[1])], r4 = v => fmt(v * 1000) / 1000;
  const out = {};
  if (plan.name) out.name = plan.name;
  if (plan.anchor) out.anchor = plan.anchor;
  if (plan.station) out.station = clone(plan.station);
  if (plan.floor) out.floor = plan.floor;
  out.levels = plan.levels.map(L => {
    const o = { name: L.name, z: fmt(L.z) };
    if (L.bind) o.bind = L.bind;
    o.walls = L.walls.map(w => { const q = { a: r2(w.a), b: r2(w.b), style: w.style };
      if (w.open && w.open.length) q.open = w.open.map(x => { const y = { t: r4(x.t), kind: x.kind }; if (x.w != null) y.w = fmt(x.w); if (x.uid) y.uid = x.uid; if (x.auto) y.auto = true; if (x.locked) y.locked = true; if (x.start === 'open') y.start = 'open'; return y; });
      return q; });
    o.rooms = L.rooms.map(r => { const q = { rect: r.rect.map(fmt), floor: r.floor }; if (r.name) q.name = r.name; if (r.slab === false) q.slab = false; return q; });
    o.items = L.items.map(i => { const q = { id: i.id, x: fmt(i.x), y: fmt(i.y), rot: i.rot || 0 }; if (i.uid) q.uid = i.uid; if (i.off) q.off = true; return q; });
    o.stairs = L.stairs.map(s => { const q = { a: r2(s.a), b: r2(s.b), kind: s.kind, to: s.to }; if (s.w != null) q.w = fmt(s.w); if (s.dir < 0) q.dir = -1; return q; });
    o.triggers = L.triggers.map(t => { const q = { shape: t.shape }; if (t.uid) q.uid = t.uid; if (t.name) q.name = t.name; if (t.preset) q.preset = t.preset;
      if (t.shape === 'circle') q.circle = t.circle.map(fmt); else q.rect = t.rect.map(fmt);
      q.on = t.on; q.who = t.who; if (t.event) q.event = t.event; if (t.once) q.once = true; if (t.cooldown_s) q.cooldown_s = t.cooldown_s; q.actions = clone(t.actions || []); return q; });
    return o;
  });
  return out;
}
function planIsEmpty(p) {
  return p.levels.length <= 1 && p.levels.every(L => !L.rooms.length && !L.items.length && !L.stairs.length && !L.triggers.length && L.walls.every(w => w.style === 'outer' && !(w.open || []).length));
}
function putPlanInDoc() {
  if (!S.plan || !S.site) return;
  const sec = S.site.kind === 'building' ? 'buildings' : 'sites', box = S.doc[sec] || (S.doc[sec] = {});
  if (S.site.kind === 'site') { S.plan.name = S.site.label; S.plan.anchor = S.site.anchor; }
  if (S.site.kind === 'building' && planIsEmpty(S.plan) && !box[S.site.id]) return;
  box[S.site.id] = cleanPlan(S.plan);
}
function docText() { putPlanInDoc(); S.doc.version = 2; return JSON.stringify(S.doc, null, 1) + '\n'; }
async function save() {
  if (!S.mapId) return;
  const text = docText();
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
function toast(text, ms = 2600) { const t = $('#toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), ms); }
