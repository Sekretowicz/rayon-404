// Редактор зданий — привязка, выбор объектов, инструменты и ввод мышью и клавиатурой.
'use strict';

// ---------------------------------------------------------------- привязка и подбор
function snapGrid(p, g = GRID()) { return [Math.round(p[0] / g) * g, Math.round(p[1] / g) * g]; }
// привязка точки стены или лестницы: конец другой стены → точка на стене → сетка; без Shift — ось от прошлой точки
function snapWallPt(p, from, free) {
  const r = 14 / S.view.k, lv = LV();
  let best = null, bd = r;
  for (const w of lv.walls) for (const e of [w.a, w.b]) { const d = dist(p, e); if (d < bd) { bd = d; best = e.slice(); } }
  if (best) return { p: best, why: 'узел' };
  for (const w of lv.walls) { const q = segProj(p, w.a, w.b); if (q.d < bd * .6 && q.t > 0 && q.t < 1) return { p: snapAlong(w, q.q), why: 'на стене' }; }
  let g = snapGrid(p);
  if (from && !free) {
    const dx = Math.abs(p[0] - from[0]), dy = Math.abs(p[1] - from[1]);
    if (dy < dx * .18) g = [snapGrid(p)[0], from[1]]; else if (dx < dy * .18) g = [from[0], snapGrid(p)[1]];
  }
  return { p: g, why: 'сетка' };
}
function snapAlong(w, q) { const pr = segProj(snapGrid(q), w.a, w.b); return pr.q.map(fmt); }
const snapOpenT = (w, t) => { const L = wallLen(w), s = Math.round(t * L / .25) * .25; return s / L; };
function pickWall(p, tol) {
  let best = null, bd = tol ?? 12 / S.view.k;
  for (const w of LV().walls) { const q = segProj(p, w.a, w.b), d = q.d - wallDef(w).thick_m / 2; if (d < bd) { bd = d; best = { w, t: q.t, q: q.q }; } }
  return best;
}
function pickOpen(p) {
  for (const w of LV().walls) {
    const q = segProj(p, w.a, w.b), L = wallLen(w);
    if (q.d > wallDef(w).thick_m / 2 + 8 / S.view.k) continue;
    for (const o of w.open || []) if (Math.abs(q.t * L - o.t * L) <= opW(o) / 2) return { w, o };
  }
  return null;
}
const pickRoom = p => { const rs = LV().rooms; for (let i = rs.length - 1; i >= 0; i--) if (inRect(rs[i].rect, p)) return rs[i]; return null; };
const pickItem = p => { const it = LV().items; for (let i = it.length - 1; i >= 0; i--) if (itemHit(it[i], p)) return it[i]; return null; };
const pickStairs = p => LV().stairs.find(st => inPoly(stairRect(st).poly, p)) || null;
const pickTrigger = p => { const ts = LV().triggers; for (let i = ts.length - 1; i >= 0; i--) { const t = ts[i]; if (t.shape === 'circle' ? dist(p, t.circle) <= t.circle[2] : inRect(t.rect, p)) return t; } return null; };
function pick(p) {
  const it = pickItem(p); if (it) return { kind: 'item', it };
  const op = pickOpen(p); if (op) return { kind: 'open', w: op.w, o: op.o };
  const st = pickStairs(p); if (st) return { kind: 'stairs', st };
  const w = pickWall(p); if (w) return { kind: 'wall', w: w.w };
  const t = pickTrigger(p); if (t) return { kind: 'trigger', t };
  const r = pickRoom(p); if (r) return { kind: 'room', r };
  return null;
}
// куда ставить мебель: у стены — спиной к ней
function placeItem(id, p, free) {
  const De = S.cat.items[id], [w, h] = De.size_m; let rot = S.opt.rot, q = snapGrid(p, .25);
  if (!free && !De.ceiling) {
    let best = null, bd = Math.max(w, h) / 2 + .7;
    for (const wl of LV().walls) { const pr = segProj(p, wl.a, wl.b); if (pr.d < bd && pr.t > 0 && pr.t < 1) { bd = pr.d; best = { wl, pr }; } }
    if (best) {
      const { wl, pr } = best, L = wallLen(wl), ux = (wl.b[0] - wl.a[0]) / L, uy = (wl.b[1] - wl.a[1]) / L;
      let nx = -uy, ny = ux; if ((p[0] - pr.q[0]) * nx + (p[1] - pr.q[1]) * ny < 0) { nx = -nx; ny = -ny; }
      const th = wallDef(wl).thick_m / 2, deg = Math.round(Math.atan2(-nx, ny) * 180 / PI / 90) * 90;
      rot = ((deg % 360) + 360) % 360;                                  // локальный +y смотрит в комнату, спина — у стены
      q = [pr.q[0] + nx * (th + h / 2), pr.q[1] + ny * (th + h / 2)];
      const g = snapGrid(q, .25); q = Math.abs(nx) > .5 ? [q[0], g[1]] : [g[0], q[1]];
    }
  }
  return { id, x: fmt(q[0]), y: fmt(q[1]), rot };
}
// на какой уровень ведёт новая лестница
function stairTarget() {
  const n = S.plan.levels.length, want = S.opt.stairTo;
  if (want != null && want !== S.li && S.plan.levels[want]) return want;
  const up = S.plan.levels.map((L, i) => [L.z, i]).filter(([z]) => z > LV().z).sort((a, b) => a[0] - b[0])[0];
  if (up) return up[1];
  const dn = S.plan.levels.map((L, i) => [L.z, i]).filter(([z]) => z < LV().z).sort((a, b) => b[0] - a[0])[0];
  return dn ? dn[1] : (S.li + 1) % n;
}

// ---------------------------------------------------------------- ввод
function evPos(e) { const r = cv.getBoundingClientRect(), d = D(); return [(e.clientX - r.left) * d, (e.clientY - r.top) * d]; }
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => {
  e.preventDefault(); const p = evPos(e), before = s2w(p), f = Math.exp(-e.deltaY * .0015);
  S.view.k = clamp(S.view.k * f, 3, 200); const after = s2w(p); S.view.x += before[0] - after[0]; S.view.y += before[1] - after[1];
}, { passive: false });
cv.addEventListener('mousedown', e => {
  cv.focus(); if (!S.site) return; const p = evPos(e), w = s2w(p); S.mouse = p; S.mouseW = w;
  if (e.button === 1 || e.button === 2 || S.keys.has('Space')) { S.drag = { kind: 'pan', p, v: { ...S.view } }; return; }
  if (e.button !== 0 || S.walk) return;
  if (S.pick) { const cb = S.pick.cb; S.pick = null; cb(snapGrid(w, .25).map(fmt)); return; }
  const T = S.tool, lv = LV();
  if (T === 'select') {
    const h = handleAt(w); if (h) { S.drag = { kind: 'handle', ...h, moved: false }; return; }
    const s = pick(w); S.sel = s; renderProps();
    if (s) {
      if (s.kind === 'item') S.drag = { kind: 'item', it: s.it, off: [w[0] - s.it.x, w[1] - s.it.y], moved: false };
      else if (s.kind === 'wall' && s.w.style !== 'outer') S.drag = { kind: 'wall', w: s.w, from: w, a: s.w.a.slice(), b: s.w.b.slice(), moved: false };
      else if (s.kind === 'open') S.drag = { kind: 'open', ...s, moved: false };
      else if (s.kind === 'room') S.drag = { kind: 'room', r: s.r, from: w, rect: s.r.rect.slice(), moved: false };
      else if (s.kind === 'stairs') S.drag = { kind: 'stairs', st: s.st, from: w, a: s.st.a.slice(), b: s.st.b.slice(), moved: false };
      else if (s.kind === 'trigger') S.drag = { kind: 'trigger', t: s.t, from: w, rect: s.t.rect && s.t.rect.slice(), circle: s.t.circle && s.t.circle.slice(), moved: false };
    }
  } else if (T === 'wall') {
    const sn = snapWallPt(w, S.draft && S.draft.pts[S.draft.pts.length - 1], e.shiftKey);
    if (!S.draft) S.draft = { pts: [sn.p] };
    else { const last = S.draft.pts[S.draft.pts.length - 1]; if (dist(last, sn.p) < .05) return; lv.walls.push({ a: last.slice(), b: sn.p.slice(), style: S.opt.wall, open: [] }); S.draft.pts.push(sn.p); commit(); }
  } else if (T === 'open') {
    const hit = pickWall(w, 20 / S.view.k); if (!hit) return;
    const O = S.cat.openings[S.opt.open], L = wallLen(hit.w), t = clamp(snapOpenT(hit.w, hit.t), O.w_m / 2 / L, 1 - O.w_m / 2 / L);
    if (O.w_m > L) return toast('Стена короче проёма');
    if ((hit.w.open || []).some(o => Math.abs(o.t - t) * L < (opW(o) + O.w_m) / 2 - .01)) return toast('Здесь уже есть проём');
    const o = { t: fmt(t * 1000) / 1000, kind: S.opt.open }; (hit.w.open || (hit.w.open = [])).push(o); S.sel = { kind: 'open', w: hit.w, o }; commit();
  } else if (T === 'room') { S.drag = { kind: 'newRect', a: snapGrid(w) }; }
  else if (T === 'trig') { const P = S.cat.trigger_presets[S.opt.trig]; S.drag = P.shape === 'circle' ? { kind: 'newCircle', a: snapGrid(w, .25) } : { kind: 'newRect', a: snapGrid(w, .25) }; }
  else if (T === 'stairs') {
    const sn = snapWallPt(w, S.draft && S.draft.a, e.shiftKey);
    if (!S.draft) S.draft = { a: sn.p };
    else if (dist(S.draft.a, sn.p) >= 1) { const st = { a: S.draft.a, b: sn.p.slice(), kind: S.opt.stair, to: stairTarget() }; lv.stairs.push(st); S.draft = null; S.sel = { kind: 'stairs', st }; commit(); }
  } else if (T === 'item') { const it = placeItem(S.opt.item, w, e.altKey); lv.items.push(it); S.sel = { kind: 'item', it }; commit(); }
  else if (T === 'erase') { const s = pick(w); if (s) { S.sel = s; delSel(); } }
});
cv.addEventListener('dblclick', () => { if (S.tool === 'wall') S.draft = null; });
window.addEventListener('mousemove', e => {
  if (!S.site) return; const p = evPos(e), w = s2w(p); S.mouse = p; S.mouseW = w;
  $('#stCoords').textContent = 'x ' + fmt(w[0]) + '  y ' + fmt(w[1]) + ' м · ' + LV().name + ' z=' + LV().z;
  const dr = S.drag; if (!dr) return;
  if (dr.kind === 'pan') { S.view.x = dr.v.x - (p[0] - dr.p[0]) / S.view.k; S.view.y = dr.v.y - (p[1] - dr.p[1]) / S.view.k; return; }
  const free = e.altKey;
  if (dr.kind === 'item') { const q = free ? [w[0] - dr.off[0], w[1] - dr.off[1]] : snapGrid([w[0] - dr.off[0], w[1] - dr.off[1]], .25); if (q[0] !== dr.it.x || q[1] !== dr.it.y) { dr.moved = true; dr.it.x = fmt(q[0]); dr.it.y = fmt(q[1]); renderPropsSoft(); } }
  else if (dr.kind === 'handle') { dr.moved = true; dragHandle(dr, w, e.shiftKey); }
  else if (dr.kind === 'wall') { const g = snapGrid([w[0] - dr.from[0], w[1] - dr.from[1]]); dr.moved = true; dr.w.a = [dr.a[0] + g[0], dr.a[1] + g[1]]; dr.w.b = [dr.b[0] + g[0], dr.b[1] + g[1]]; }
  else if (dr.kind === 'stairs') { const g = snapGrid([w[0] - dr.from[0], w[1] - dr.from[1]]); dr.moved = true; dr.st.a = [dr.a[0] + g[0], dr.a[1] + g[1]]; dr.st.b = [dr.b[0] + g[0], dr.b[1] + g[1]]; }
  else if (dr.kind === 'trigger') { const g = snapGrid([w[0] - dr.from[0], w[1] - dr.from[1]], .25); dr.moved = true; if (dr.rect) { const r = dr.rect; dr.t.rect = [r[0] + g[0], r[1] + g[1], r[2] + g[0], r[3] + g[1]]; } else dr.t.circle = [dr.circle[0] + g[0], dr.circle[1] + g[1], dr.circle[2]]; }
  else if (dr.kind === 'room') { const g = snapGrid([w[0] - dr.from[0], w[1] - dr.from[1]]); dr.moved = true; const r = dr.rect; dr.r.rect = [r[0] + g[0], r[1] + g[1], r[2] + g[0], r[3] + g[1]]; }
  else if (dr.kind === 'open') { const L = wallLen(dr.w), q = segProj(w, dr.w.a, dr.w.b), ww = opW(dr.o), t = clamp(snapOpenT(dr.w, q.t), ww / 2 / L, 1 - ww / 2 / L);
    if (!(dr.w.open || []).some(o => o !== dr.o && Math.abs(o.t - t) * L < (opW(o) + ww) / 2 - .01)) { dr.o.t = fmt(t * 1000) / 1000; dr.moved = true; } }
});
window.addEventListener('mouseup', () => {
  const dr = S.drag; S.drag = null; if (!dr) return;
  if (dr.kind === 'newRect') {
    const st = S.tool === 'trig' ? .25 : GRID(), a = dr.a, b = snapGrid(S.mouseW, st), r = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    if (S.tool === 'room') { if (r[2] - r[0] >= 1 && r[3] - r[1] >= 1) { const room = { rect: r, floor: S.opt.floor, name: 'Комната ' + (LV().rooms.length + 1) }; LV().rooms.push(room); S.sel = { kind: 'room', r: room }; commit(); } }
    else if (r[2] - r[0] >= .5 && r[3] - r[1] >= .5) addTrigger({ shape: 'rect', rect: r });
  } else if (dr.kind === 'newCircle') { const r = Math.max(dist(dr.a, S.mouseW), 0); addTrigger({ shape: 'circle', circle: [dr.a[0], dr.a[1], r >= .4 ? fmt(r) : 1] }); }
  else if (dr.moved) commit();
});
function addTrigger(geom) {
  const P = S.cat.trigger_presets[S.opt.trig];
  const t = { uid: uniqueUid('trig_'), name: P.name, preset: S.opt.trig, ...geom, on: P.on, who: P.who, actions: clone(P.actions) };
  if (P.event) t.event = P.event; if (P.cooldown_s) t.cooldown_s = P.cooldown_s; if (P.once) t.once = true;
  LV().triggers.push(t); S.sel = { kind: 'trigger', t }; commit();
}
function handleAt(w) {
  const s = S.sel, r = 10 / S.view.k; if (!s) return null;
  if (s.kind === 'wall' && s.w.style !== 'outer') { for (const e of ['a', 'b']) if (dist(w, s.w[e]) < r) return { what: 'wallEnd', w: s.w, end: e }; }
  if (s.kind === 'stairs') { for (const e of ['a', 'b']) if (dist(w, s.st[e]) < r) return { what: 'stairEnd', st: s.st, end: e }; }
  if (s.kind === 'room' || s.kind === 'trigger' && s.t.shape === 'rect') { const o = s.kind === 'room' ? s.r : s.t, [x0, y0, x1, y1] = o.rect; for (const [i, c] of [[[0, 1], [x0, y0]], [[2, 1], [x1, y0]], [[2, 3], [x1, y1]], [[0, 3], [x0, y1]]]) if (dist(w, c) < r) return { what: 'rectCorner', o, ix: i, fine: s.kind === 'trigger' }; }
  if (s.kind === 'trigger' && s.t.shape === 'circle') { const c = s.t.circle; if (dist(w, [c[0] + c[2], c[1]]) < r) return { what: 'circleR', t: s.t }; }
  return null;
}
function dragHandle(dr, w, free) {
  if (dr.what === 'wallEnd') { const from = dr.w[dr.end === 'a' ? 'b' : 'a']; dr.w[dr.end] = snapWallPt(w, from, free).p; }
  else if (dr.what === 'stairEnd') { const from = dr.st[dr.end === 'a' ? 'b' : 'a']; dr.st[dr.end] = snapWallPt(w, from, free).p; }
  else if (dr.what === 'circleR') { dr.t.circle[2] = Math.max(.4, fmt(dist(w, dr.t.circle))); }
  else if (dr.what === 'rectCorner') {
    const g = snapGrid(w, dr.fine ? .25 : GRID()), R = dr.o.rect; R[dr.ix[0]] = g[0]; R[dr.ix[1]] = g[1];
    if (R[0] > R[2]) { R.splice(0, 4, R[2], R[1], R[0], R[3]); dr.ix = [dr.ix[0] === 0 ? 2 : 0, dr.ix[1]]; }
    if (R[1] > R[3]) { R.splice(0, 4, R[0], R[3], R[2], R[1]); dr.ix = [dr.ix[0], dr.ix[1] === 1 ? 3 : 1]; }
  }
}
function delSel() {
  const s = S.sel, lv = LV(); if (!s) return;
  if (s.kind === 'item') lv.items.splice(lv.items.indexOf(s.it), 1);
  else if (s.kind === 'room') lv.rooms.splice(lv.rooms.indexOf(s.r), 1);
  else if (s.kind === 'open') s.w.open.splice(s.w.open.indexOf(s.o), 1);
  else if (s.kind === 'stairs') lv.stairs.splice(lv.stairs.indexOf(s.st), 1);
  else if (s.kind === 'trigger') lv.triggers.splice(lv.triggers.indexOf(s.t), 1);
  else if (s.kind === 'wall') { if (s.w.style === 'outer') return toast('Наружные стены не удаляются (кнопка «Пересоздать наружные стены» — в свойствах уровня)'); lv.walls.splice(lv.walls.indexOf(s.w), 1); }
  S.sel = null; commit();
}
function rotateSel(d) {
  const s = S.sel;
  if (!s || s.kind !== 'item') { S.opt.rot = (S.opt.rot + d + 360) % 360; return; }
  s.it.rot = (((s.it.rot || 0) + d) % 360 + 360) % 360; commit();
}
window.addEventListener('keydown', e => {
  if (e.target.matches('input, select, textarea')) { if (e.key === 'Escape') e.target.blur(); return; }
  S.keys.add(e.code);
  if (e.code === 'Space' && S.site) e.preventDefault();
  if (e.ctrlKey || e.metaKey) {
    if (e.code === 'KeyZ') { e.preventDefault(); undo(e.shiftKey ? 1 : -1); }
    else if (e.code === 'KeyY') { e.preventDefault(); undo(1); }
    else if (e.code === 'KeyS') { e.preventDefault(); save(); }
    else if (e.code === 'KeyD' && S.sel && S.sel.kind === 'item') { e.preventDefault(); const c = { ...S.sel.it, x: S.sel.it.x + .5, y: S.sel.it.y + .5 }; delete c.uid; LV().items.push(c); S.sel = { kind: 'item', it: c }; commit(); }
    return;
  }
  if (!S.site) return;
  const K = { KeyV: 'select', KeyW: 'wall', KeyD: 'open', KeyB: 'room', KeyF: 'item', KeyL: 'stairs', KeyG: 'trig', KeyX: 'erase' };
  if (S.walk) { if (e.code === 'KeyT' || e.code === 'Escape') walkStop(); return; }
  if (K[e.code]) { setTool(K[e.code]); return; }
  if (e.code === 'Delete' || e.code === 'Backspace') delSel();
  else if (e.code === 'Escape') { if (S.pick) S.pick = null; else if (S.draft) S.draft = null; else { S.sel = null; renderProps(); } }
  else if (e.code === 'Enter') S.draft = null;
  else if (e.code === 'KeyR') rotateSel(e.shiftKey ? -15 : 90);
  else if (e.code === 'KeyT') walkStart();
  else if (e.code === 'KeyC') check();
  else if (e.code === 'Home') fitView();
  else if (e.code === 'PageUp' && S.li < S.plan.levels.length - 1) { S.li++; S.sel = null; renderTabs(); renderProps(); }
  else if (e.code === 'PageDown' && S.li > 0) { S.li--; S.sel = null; renderTabs(); renderProps(); }
});
window.addEventListener('keyup', e => S.keys.delete(e.code));
window.addEventListener('blur', () => S.keys.clear());
