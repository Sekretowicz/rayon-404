'use strict';
// Живая сцена редактора в DOM: кэш SVG по объектам, отсечение того, что далеко за краем экрана, и точечная правка DOM.
// Части объектов рисует render.js (R.item); здесь решается, когда и что перерисовать:
//  - правка одного объекта (перетаскивание, поле в панели) меняет в DOM только его элементы;
//  - зум перестраивает сцену, только когда сменилась ступень масштаба (R.zoomStep), и не на каждом шаге колеса;
//  - сдвиг перестраивает её, только когда экран вышел за отрисованную область (экран + запас по краям).

const Scene = (() => {
  const SVGNS = 'http://www.w3.org/2000/svg';
  const MARGIN = 0.6;               // запас отрисованной области: доля размера экрана с каждой стороны
  const MASS_CHANGE = 1500;         // больше правок за раз — дешевле перестроить сцену целиком
  let root = null, border = null;
  const layerEl = {}, slotEl = {};
  let slotIdx = {};                 // слот → Map(id → [элементы]); строится лениво после полной перестройки
  // kind → Map(id → { obj, sig, box, lod, parts, shown })
  const cache = { terrain: new Map(), road: new Map(), building: new Map(), object: new Map(), district: new Map() };
  let lod = null, ext = null, visSig = '', libVer = -1, typeSigs = null;
  let needFull = true, scanAll = false;
  const dirtyIds = new Set();
  let quietUntil = 0, quietTimer = null;
  const stats = { full: 0, patched: 0, lastMs: 0 };

  function init(g) {
    root = g;
    root.innerHTML = '';
    for (const lay of R.LAYER_ORDER) {
      const lg = document.createElementNS(SVGNS, 'g');
      lg.setAttribute('class', 'layer layer-' + lay);
      root.append(lg); layerEl[lay] = lg;
      for (const S of R.SLOTS) if (S.layer === lay) {
        const tmp = document.createElementNS(SVGNS, 'g');
        tmp.innerHTML = R.slotOpen(S) + R.slotClose(S);
        const el = tmp.firstChild;
        lg.append(el); slotEl[S.slot] = el;
      }
    }
    border = document.createElementNS(SVGNS, 'rect');
    border.setAttribute('fill', 'none'); border.setAttribute('stroke', '#7b8190'); border.setAttribute('class', 'nohit');
    root.append(border);
  }

  // ---------- сигнатуры: изменился ли объект ----------
  function sigOf(kind, o) {
    let s = JSON.stringify(o);
    if (kind === 'building') s += typeSigs[o.typeId] || '';
    else if (kind === 'object') s += '|' + libVer;
    return s;
  }
  function refreshTypeSigs(doc) {
    typeSigs = {};
    for (const t of doc.buildingTypes || []) typeSigs[t.id] = JSON.stringify(t);
  }

  const hit = (b, e) => b[0] <= e[2] && b[2] >= e[0] && b[1] <= e[3] && b[3] >= e[1];

  // ---------- полная перестройка ----------
  function rebuild(doc, L) {
    const t0 = performance.now();
    const acc = {};
    for (const S of R.SLOTS) acc[S.slot] = [];
    refreshTypeSigs(doc);
    for (const [kind, key] of R.KINDS) {
      const C = cache[kind], seen = new Set(), vis = R.kindVisible(L, kind);
      for (const o of doc[key] || []) {
        let e = C.get(o.id);
        seen.add(o.id);
        if (!e || e.obj !== o || e.sig === null) { e = { obj: o, sig: sigOf(kind, o), box: null, lod: null, parts: null, shown: false }; C.set(o.id, e); }
        e.shown = false;
        if (!vis) continue;
        if (!e.box) gen(kind, e, doc, L);                       // рамка от другой ступени масштаба годится для отсечения
        if (!e.box || !hit(e.box, ext)) continue;
        if (!e.parts || e.lod !== lod) gen(kind, e, doc, L);
        if (!e.parts) continue;
        for (const k in e.parts) if (e.parts[k]) acc[k].push(e.parts[k]);
        e.shown = true;
      }
      for (const id of [...C.keys()]) if (!seen.has(id)) C.delete(id);
    }
    for (const S of R.SLOTS) slotEl[S.slot].innerHTML = acc[S.slot].join('');
    slotIdx = {};
    needFull = false; scanAll = false; dirtyIds.clear();
    stats.full++; stats.lastMs = performance.now() - t0;
  }
  function gen(kind, e, doc, L) {
    const it = R.item(kind, e.obj, doc, L, lod);
    e.lod = lod;
    if (!it) { e.box = null; e.parts = null; return; }
    e.box = it.box; e.parts = it.parts;
  }

  // ---------- точечная правка ----------
  function idx(slot) {
    let m = slotIdx[slot];
    if (m) return m;
    m = slotIdx[slot] = new Map();
    for (const el of slotEl[slot].children) {
      const id = el.getAttribute('data-id') || el.getAttribute('data-o');
      if (!id) continue;
      let a = m.get(id); if (!a) m.set(id, a = []); a.push(el);
    }
    return m;
  }
  function removeEls(id) {
    for (const S of R.SLOTS) {
      const m = idx(S.slot), a = m.get(id);
      if (!a) continue;
      for (const el of a) el.remove();
      m.delete(id);
    }
  }
  function insertParts(list) {             // list: [{id, parts}]
    const by = {};
    for (const { parts } of list) for (const k in parts) if (parts[k]) (by[k] = by[k] || []).push(parts[k]);
    for (const slot in by) {
      const holder = slot === 'ldef' ? document.createElementNS(SVGNS, 'defs') : document.createElementNS(SVGNS, 'g');
      holder.innerHTML = by[slot].join('');
      const m = idx(slot), el = slotEl[slot];
      for (const c of [...holder.children]) {
        const id = c.getAttribute('data-id') || c.getAttribute('data-o');
        el.append(c);
        if (id) { let a = m.get(id); if (!a) m.set(id, a = []); a.push(c); }
      }
    }
  }
  // changes: Map(kind → Set(id)) — что перерисовать; удалённые объекты — те, кого больше нет в документе
  function patch(doc, L, changes, removed) {
    const ins = [];
    for (const [kind, id] of removed) { removeEls(id); cache[kind].delete(id); }
    for (const [kind, ids] of changes) {
      const vis = R.kindVisible(L, kind), C = cache[kind];
      for (const id of ids) {
        const e = C.get(id);
        if (!e) continue;
        if (e.shown) { removeEls(id); e.shown = false; }
        e.parts = null; e.box = null;
        if (!vis) continue;
        gen(kind, e, doc, L);
        if (e.box && hit(e.box, ext) && e.parts) { ins.push({ id, parts: e.parts }); e.shown = true; }
      }
    }
    if (ins.length) insertParts(ins);
    stats.patched += ins.length + removed.length;
  }

  // Найти изменения: все объекты (scanAll) или только перечисленные id
  function collect(doc) {
    const changes = new Map(), removed = [];
    let n = 0;
    const mark = (kind, id) => { let s = changes.get(kind); if (!s) changes.set(kind, s = new Set()); s.add(id); n++; };
    if (scanAll) {
      refreshTypeSigs(doc);
      for (const [kind, key] of R.KINDS) {
        const C = cache[kind], seen = new Set();
        for (const o of doc[key] || []) {
          seen.add(o.id);
          const e = C.get(o.id), sig = sigOf(kind, o);
          if (e && e.obj === o && e.sig === sig) continue;
          if (e && e.obj !== o && e.sig === sig) { e.obj = o; continue; }   // тот же объект после отмены — рисунок тот же
          if (e) { e.obj = o; e.sig = sig; } else C.set(o.id, { obj: o, sig, box: null, lod: null, parts: null, shown: false });
          mark(kind, o.id);
          if (n > MASS_CHANGE) return null;
        }
        for (const id of C.keys()) if (!seen.has(id)) removed.push([kind, id]);
      }
    } else {
      for (const id of dirtyIds) {
        const it = App.find(id);
        if (!it) { for (const kind in cache) if (cache[kind].has(id)) removed.push([kind, id]); continue; }
        if (!cache[it.kind]) continue;
        const C = cache[it.kind], e = C.get(id);
        const sig = sigOf(it.kind, it.obj);
        if (e) { e.obj = it.obj; e.sig = sig; } else C.set(id, { obj: it.obj, sig, box: null, lod: null, parts: null, shown: false });
        mark(it.kind, id);
      }
      if (n > MASS_CHANGE) return null;
    }
    return { changes, removed };
  }

  // ---------- кадр ----------
  // view: { zoom, tx, ty, vw, vh }
  function update(doc, ui, view) {
    const L = ui.layers, now = performance.now();
    for (const lay of R.LAYER_ORDER) {
      const st = L[lay];
      layerEl[lay].style.display = st.visible ? '' : 'none';
      layerEl[lay].classList.toggle('locked', !!st.locked || lay === 'labels');
    }
    const M = doc.meta;
    border.setAttribute('width', M.width); border.setAttribute('height', M.height);
    border.setAttribute('stroke-width', 1.5 / view.zoom);

    const vs = R.LAYER_ORDER.map(k => L[k].visible ? 1 : 0).join('');
    if (vs !== visSig) { visSig = vs; needFull = true; }
    const ver = ObjLib.version || 0;
    if (ver !== libVer) { libVer = ver; needFull = true; for (const e of cache.object.values()) { e.sig = null; e.box = null; e.parts = null; } }

    const z = view.zoom, step = R.zoomStep(z);
    const v = [-view.tx / z, -view.ty / z, (view.vw - view.tx) / z, (view.vh - view.ty) / z];
    const inside = ext && v[0] >= ext[0] && v[1] >= ext[1] && v[2] <= ext[2] && v[3] <= ext[3];
    const quiet = now < quietUntil;           // крутят колесо: ждём паузы, сцену пока просто масштабирует transform
    const refit = lod === null || needFull || ((step !== lod || !inside) && !quiet);
    if ((step !== lod || !inside) && quiet && !needFull) scheduleQuiet();
    const t0 = performance.now();
    let c = null, mass = false;
    if (scanAll || dirtyIds.size) {
      c = collect(doc);
      scanAll = false; dirtyIds.clear();
      if (!c) { mass = true; for (const C of Object.values(cache)) C.clear(); }   // правок слишком много — проще нарисовать всё заново
    }
    if (refit || mass) {
      if (c) for (const [kind, ids] of c.changes) for (const id of ids) { const e = cache[kind].get(id); if (e) { e.box = null; e.parts = null; } }
      if (refit) {
        lod = step;
        const mx = (v[2] - v[0]) * MARGIN, my = (v[3] - v[1]) * MARGIN;
        ext = [v[0] - mx, v[1] - my, v[2] + mx, v[3] + my];
      }
      rebuild(doc, L);
      return;
    }
    if (c) { patch(doc, L, c.changes, c.removed); stats.lastMs = performance.now() - t0; }
  }
  function scheduleQuiet() {
    clearTimeout(quietTimer);
    quietTimer = setTimeout(() => requestRender(), Math.max(0, quietUntil - performance.now()) + 10);
  }

  return {
    init, update, stats,
    // что-то в документе поменялось: ids — только эти объекты (быстро), без ids — найти изменения сравнением
    touch(ids) { if (ids) for (const id of ids) dirtyIds.add(id); else scanAll = true; },
    invalidate() { needFull = true; for (const C of Object.values(cache)) C.clear(); },
    quiet(ms = 180) { quietUntil = performance.now() + ms; },
  };
})();
