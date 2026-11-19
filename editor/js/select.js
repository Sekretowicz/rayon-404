'use strict';
// Выделение произвольной формы (лассо) и удобства для плавной работы: инверсия, «такие же», выделение внутри контура,
// буфер обмена, приближение к выделению, линейка. Состояние — в App (lasso, ruler, cursor), рисует его R.overlay.

const Sel = (() => {
  const L = () => App.ui.layers, ok = k => L()[k].visible && !L()[k].locked;
  let clip = null;   // буфер обмена: { items: [{kind, obj}], cx, cy }

  // ---------- геометрия ----------
  function pip(poly, p) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
  }
  function cross(o, a, b) { return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x); }
  function segHit(a, b, c, d) {
    const d1 = cross(a, b, c), d2 = cross(a, b, d), d3 = cross(c, d, a), d4 = cross(c, d, b);
    return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
  }
  function edges(pts, closed) {
    const e = [];
    for (let i = 0; i + 1 < pts.length; i++) e.push([pts[i], pts[i + 1]]);
    if (closed && pts.length > 2) e.push([pts[pts.length - 1], pts[0]]);
    return e;
  }
  function bbox(pts) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    return { x0, y0, x1, y1 };
  }

  // Контур объекта в виде точек: линия/полигон — свои точки, здание — прямоугольник, объект — точка.
  function outline(it) {
    const o = it.obj;
    if (o.points) return { pts: o.points, closed: it.kind === 'district' || (it.kind === 'terrain' && R.terrainClosed(o)) };
    if (it.kind === 'building') {
      const e = effectiveBuilding(App.doc, o), a = o.rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
      return { pts: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const lx = u * e.width / 2, ly = v * e.depth / 2; return { x: o.x + lx * c - ly * s, y: o.y + lx * s + ly * c }; }), closed: true, center: o };
    }
    return { pts: [{ x: o.x, y: o.y }], closed: false, center: o };
  }

  // mode: 'inside' — целиком внутри (здание и объект — по центру); 'touch' — хотя бы частично
  function hit(it, poly, mode) {
    const { pts, closed, center } = outline(it);
    if (mode === 'inside') return center ? pip(poly, center) : pts.every(p => pip(poly, p));
    if (pts.some(p => pip(poly, p))) return true;
    const pe = edges(poly, true);
    for (const [a, b] of edges(pts, closed)) for (const [c, d] of pe) if (segHit(a, b, c, d)) return true;
    return closed && pip(pts, poly[0]);
  }

  // Выделяемые сейчас объекты: видимые и не заблокированные слои
  function candidates() {
    const d = App.doc, out = [];
    const add = (layer, kind, list) => { if (ok(layer)) for (const obj of list) out.push({ kind, obj }); };
    add('roads', 'road', d.roads); add('terrain', 'terrain', d.terrain); add('buildings', 'building', d.buildings);
    add('objects', 'object', d.objects || []); add('districts', 'district', d.districts);
    return out;
  }

  // op: 'set' | 'add' | 'sub'
  function apply(poly, op, mode) {
    const found = candidates().filter(it => hit(it, poly, mode)).map(it => it.obj.id);
    if (op === 'add') App.sel = [...new Set(App.sel.concat(found))];
    else if (op === 'sub') { const s = new Set(found); App.sel = App.sel.filter(id => !s.has(id)); }
    else App.sel = found;
    App.activeNode = null;
    selectionChanged();
    return found.length;
  }
  const opOf = e => (e.altKey ? 'sub' : e.shiftKey ? 'add' : 'set');
  const modeOf = () => App.ui.selMode || 'inside';
  const rectPoly = (a, b) => [{ x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }, { x: a.x, y: b.y }];

  // ---------- лассо ----------
  // От руки: нажать и вести. По точкам: щелчки, замкнуть — клик у первой точки / Enter / двойной щелчок.
  function lassoStart(e, w, fromSelectTool) {
    const lz = App.lasso;
    if (lz && lz.mode === 'poly') {
      const first = lz.pts[0];
      if (lz.pts.length >= 3 && Math.hypot(w.x - first.x, w.y - first.y) < 10 / App.ui.zoom) { lassoFinish(); return; }
      lz.pts.push({ x: w.x, y: w.y }); requestRender(); updateHint(); return;
    }
    App.lasso = { mode: 'free', pts: [{ x: w.x, y: w.y }], op: opOf(e), only: fromSelectTool };
    App.drag = { type: 'lasso', sx: e.clientX, sy: e.clientY };
  }
  function lassoMove(e, w) {
    const lz = App.lasso, d = App.drag;
    if (!lz || !d) return false;
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 3) d.moved = true;
    if (d.moved) {
      const last = lz.pts[lz.pts.length - 1];
      if (Math.hypot(w.x - last.x, w.y - last.y) > 3 / App.ui.zoom) lz.pts.push({ x: w.x, y: w.y });
    }
    return true;
  }
  function lassoUp(d) {   // отпустили кнопку после нажатия
    const lz = App.lasso;
    if (!lz) return;
    if (d.moved && lz.pts.length >= 3) { lassoFinish(); return; }
    if (lz.only) { App.lasso = null; return; }   // Ctrl+клик в «Выборе» — не начинаем многоугольник
    lz.mode = 'poly'; updateHint();   // просто щелчок — дальше по точкам
  }
  function lassoFinish() {
    const lz = App.lasso;
    App.lasso = null; updateHint();
    if (!lz) return;
    const pts = lz.pts.filter((p, i) => !i || Math.hypot(p.x - lz.pts[i - 1].x, p.y - lz.pts[i - 1].y) > 0.01);
    if (pts.length < 3) { requestRender(); return; }
    const n = apply(pts, lz.op, modeOf());
    toast(n ? `Выделено: ${n}` : 'В контуре ничего нет');
  }
  function lassoCancel() { if (App.lasso) { App.lasso = null; App.drag = App.drag && App.drag.type === 'lasso' ? null : App.drag; updateHint(); requestRender(); return true; } return false; }
  function lassoBack() {
    const lz = App.lasso;
    if (!lz) return false;
    lz.pts.pop(); if (!lz.pts.length) App.lasso = null;
    updateHint(); requestRender(); return true;
  }

  // ---------- прямоугольная рамка ----------
  function marqueeApply(a, b, e, add) {
    const op = e && e.altKey ? 'sub' : add ? 'add' : 'set';
    return apply(rectPoly(a, b), op, modeOf());
  }

  // ---------- операции над выделением ----------
  function invert() {
    const cur = new Set(App.sel), rest = candidates().map(it => it.obj.id).filter(id => !cur.has(id));
    App.sel = rest; App.activeNode = null; selectionChanged();
    toast(`Выделение инвертировано: ${rest.length}`);
  }
  function selectSimilar() {
    const items = App.sel.map(id => App.find(id)).filter(it => it && it.kind !== 'btype');
    if (!items.length) return toast('Сначала выделите объект');
    const key = it => it.kind + '|' + (it.kind === 'building' ? it.obj.typeId : it.kind === 'object' ? it.obj.asset : it.kind === 'road' ? it.obj.preset : it.kind === 'terrain' ? it.obj.kind : '');
    const keys = new Set(items.map(key)), found = candidates().filter(it => keys.has(key(it))).map(it => it.obj.id);
    App.sel = [...new Set(App.sel.concat(found))]; selectionChanged();
    toast(`Таких же: ${found.length}`);
  }
  function selectInsideShape() {   // выделить всё внутри выбранного замкнутого контура (район, площадь…)
    const shapes = App.sel.map(id => App.find(id)).filter(it => it && it.obj.points && outline(it).closed);
    if (!shapes.length) return toast('Выделите район или замкнутый контур рельефа');
    const own = new Set(shapes.map(s => s.obj.id)), found = new Set();
    for (const s of shapes) for (const it of candidates()) if (!own.has(it.obj.id) && hit(it, s.obj.points, modeOf())) found.add(it.obj.id);
    App.sel = [...found]; App.activeNode = null; selectionChanged();
    toast(found.size ? `Внутри контура: ${found.size}` : 'Внутри контура ничего нет');
  }
  function selectionBox() {
    const pts = [];
    for (const id of App.sel) { const it = App.find(id); if (it && it.kind !== 'btype' && it.kind !== 'underlay') pts.push(...outline(it).pts); }
    return pts.length ? bbox(pts) : null;
  }
  function zoomToSelection() {
    const b = selectionBox();
    if (!b) return fit();
    const r = svg.getBoundingClientRect(), pad = 60, w = Math.max(b.x1 - b.x0, 10), h = Math.max(b.y1 - b.y0, 10);
    const z = Math.max(0.05, Math.min(40, (r.width - pad * 2) / w, (r.height - pad * 2) / h));
    App.ui.zoom = z; App.ui.tx = r.width / 2 - (b.x0 + b.x1) / 2 * z; App.ui.ty = r.height / 2 - (b.y0 + b.y1) / 2 * z;
    requestRender(); saveLocal();
  }
  function info() {   // подпись для строки состояния
    const b = selectionBox();
    if (!b || !App.sel.length) return '';
    return `выбрано ${App.sel.length} · ${(b.x1 - b.x0).toFixed(0)}×${(b.y1 - b.y0).toFixed(0)} м`;
  }

  // ---------- буфер обмена ----------
  function copy(cut) {
    const items = App.sel.map(id => App.find(id)).filter(it => it && it.kind !== 'btype' && it.kind !== 'underlay');
    if (!items.length) return toast('Нечего копировать');
    const b = selectionBox();
    clip = { items: items.map(it => ({ kind: it.kind, obj: JSON.parse(JSON.stringify(it.obj)) })), cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2 };
    toast(`${cut ? 'Вырезано' : 'Скопировано'}: ${items.length}`);
    if (cut) deleteSelection();
  }
  const LIST_OF = { road: 'roads', terrain: 'terrain', building: 'buildings', object: 'objects', district: 'districts' };
  function paste() {
    if (!clip) return toast('Буфер пуст');
    const g = App.doc.meta.gridSize || 5, at = App.cursor || { x: clip.cx + g * 2, y: clip.cy + g * 2 };
    let dx = at.x - clip.cx, dy = at.y - clip.cy;
    if (App.ui.snapGrid) { dx = Math.round(dx / g) * g; dy = Math.round(dy / g) * g; }
    pushUndo();
    const ids = [];
    for (const { kind, obj } of clip.items) {
      const c = JSON.parse(JSON.stringify(obj));
      c.id = uid(obj.id.split('_')[0]);
      if (c.points) c.points.forEach(p => { p.x = round2(p.x + dx); p.y = round2(p.y + dy); }); else { c.x = round2(c.x + dx); c.y = round2(c.y + dy); }
      (App.doc[LIST_OF[kind]] ||= []).push(c); ids.push(c.id);
    }
    App.sel = ids; App.activeNode = null;
    selectionChanged(); changed(); renderTypes(); renderLayers();
    toast(`Вставлено: ${ids.length}`);
  }

  // ---------- линейка ----------
  function rulerClick(w) {
    const r = App.ruler || (App.ruler = { pts: [] });
    r.pts.push({ x: w.x, y: w.y }); updateHint(); requestRender();
  }
  function rulerClear() { if (App.ruler) { App.ruler = null; updateHint(); requestRender(); return true; } return false; }
  function rulerLength() { const p = App.ruler ? App.ruler.pts : []; let s = 0; for (let i = 1; i < p.length; i++) s += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); return s; }

  // ---------- слои с клавиатуры ----------
  const LAYER_KEYS = { Digit1: 'terrain', Digit2: 'roads', Digit3: 'buildings', Digit4: 'objects', Digit5: 'districts', Digit6: 'labels', Digit7: 'grid' };
  function toggleLayerKey(code) {
    const k = LAYER_KEYS[code];
    if (!k) return false;
    const st = App.ui.layers[k]; st.visible = !st.visible; layerChanged();
    toast(`${LAYER_NAMES[k]}: ${st.visible ? 'показаны' : 'скрыты'}`);
    return true;
  }

  return { pip, hit, apply, opOf, modeOf, lassoStart, lassoMove, lassoUp, lassoFinish, lassoCancel, lassoBack, marqueeApply,
    invert, selectSimilar, selectInsideShape, zoomToSelection, info, copy, paste, rulerClick, rulerClear, rulerLength, toggleLayerKey };
})();
