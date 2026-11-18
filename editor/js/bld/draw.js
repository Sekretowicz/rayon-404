// Редактор зданий — рисование плана на Canvas 2D.
'use strict';
const cv = $('#cv'), ctx = cv.getContext('2d');
const D = () => Math.min(devicePixelRatio || 1, 2);
function resize() { const r = cv.parentElement.getBoundingClientRect(), d = D(); cv.width = r.width * d; cv.height = r.height * d; cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px'; }
let lastT = 0;
function frame(t = 0) {
  const dt = Math.min(.05, (t - lastT) / 1000 || .016); lastT = t;
  if (S.walk) walkStep(dt);
  draw(); requestAnimationFrame(frame);
}

function draw() {
  const d = D(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#0f1115'; ctx.fillRect(0, 0, cv.width, cv.height);
  if (!S.site) { ctx.fillStyle = '#6b7280'; ctx.font = (14 * d) + 'px system-ui'; ctx.textAlign = 'center'; ctx.fillText('Выберите здание или площадку слева', cv.width / 2, cv.height / 2); return; }
  const k = S.view.k; ctx.save(); ctx.translate(cv.width / 2, cv.height / 2); ctx.scale(k, k); ctx.translate(-S.view.x, -S.view.y);
  const lw = px => px * d / k, lv = LV(), F0 = S.cat.floors, defF = F0[S.plan.floor] || F0[S.cat.default_floor], L = S.opt.layers, P = S.site.poly;
  // сетка
  ctx.lineWidth = lw(1); ctx.strokeStyle = 'rgba(255,255,255,.05)'; ctx.beginPath();
  const a = s2w([0, 0]), b = s2w([cv.width, cv.height]);
  for (let x = Math.floor(a[0]); x <= b[0]; x++) { ctx.moveTo(x, a[1]); ctx.lineTo(x, b[1]); }
  for (let y = Math.floor(a[1]); y <= b[1]; y++) { ctx.moveTo(a[0], y); ctx.lineTo(b[0], y); }
  ctx.stroke();
  if (L.ref) drawRef(lw);
  // соседние уровни призраками
  S.plan.levels.forEach((o, i) => { if (i === S.li) return; ctx.globalAlpha = Math.abs(o.z - lv.z) < 5 ? .18 : .08; drawGhostLevel(o, lw); ctx.globalAlpha = 1; });
  // пол: земля — всё пятно здания; выше — только перекрытия, остальное — дыра
  const upper = lv.z > .2, sl = slabsOf(lv);
  ctx.beginPath(); P.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath();
  if (S.site.kind === 'building') {
    if (!upper) { ctx.fillStyle = defF.color; ctx.fill(); }
    else if (sl === 'footprint') { ctx.fillStyle = defF.color; ctx.fill(); }
    else { ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.setLineDash([lw(5), lw(4)]); ctx.lineWidth = lw(1.5); ctx.stroke(); ctx.setLineDash([]); }
  } else { ctx.strokeStyle = 'rgba(255,255,255,.2)'; ctx.setLineDash([lw(5), lw(4)]); ctx.lineWidth = lw(1.5); ctx.stroke(); ctx.setLineDash([]); }
  if (upper && sl && sl !== 'footprint' && lv.bind !== 'metro') for (const r of sl) { ctx.fillStyle = defF.color; ctx.fillRect(r[0], r[1], r[2] - r[0], r[3] - r[1]); ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = lw(2); ctx.strokeRect(r[0], r[1], r[2] - r[0], r[3] - r[1]); }
  if (L.floors) {
    ctx.save(); if (S.site.kind === 'building' && !upper) { ctx.beginPath(); P.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.clip(); }
    for (const r of lv.rooms) drawFloor(F0[r.floor] || defF, r.rect, lw);
    ctx.restore();
    for (const r of lv.rooms) { const [x0, y0, x1, y1] = r.rect; ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.font = (11 * d / k) + 'px system-ui'; ctx.textAlign = 'center'; ctx.fillText((r.name || '') + (r.name ? ' · ' : '') + fmt((x1 - x0) * (y1 - y0)) + ' м²' + (upper && r.slab === false ? ' (без плиты)' : ''), (x0 + x1) / 2, y0 + 14 * d / k); }
  }
  // недоступные человеку места (после проверки с ошибками)
  const R = S.reach && S.reach[S.li];
  if (R && S.issues && S.issues.some(i => i.level === 'err')) {
    ctx.fillStyle = 'rgba(255,70,70,.28)';
    for (let j = 0; j < R.ny; j++) for (let i = 0; i < R.nx; i++) { const kk = j * R.nx + i; if (R.seen[kk] || R.blocked[kk]) continue; const p = [R.x0 + (i + .5) * R.st, R.y0 + (j + .5) * R.st]; if (upper ? onSlab(lv, p) : S.site.kind === 'building' && inPoly(P, p)) ctx.fillRect(R.x0 + i * R.st, R.y0 + j * R.st, R.st, R.st); }
  }
  if (L.other) {
    for (const it of lv.items) if (!itemDef(it) || !itemDef(it).ceiling) drawItem(it);
    drawStairsHere(lw);
    drawWalls(lv, lw);
    for (const it of lv.items) if (itemDef(it) && itemDef(it).ceiling) drawItem(it);
  }
  if (L.trig) drawTriggers(lv, lw);
  drawSel(lw);
  drawToolGhost(lw);
  if (S.walk) {
    const W = S.walk; ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = lw(1.5); ctx.beginPath(); W.trail.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
    ctx.fillStyle = 'rgba(255,200,60,.85)'; ctx.beginPath(); ctx.arc(W.p[0], W.p[1], S.cat.person_r_m, 0, 7); ctx.fill(); ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = lw(2); ctx.stroke();
  }
  if (S.issues) for (const is of S.issues) if (is.at && is.fi === S.li) { ctx.strokeStyle = is.level === 'err' ? '#ff5b5b' : '#ffb454'; ctx.lineWidth = lw(2); ctx.beginPath(); ctx.arc(is.at[0], is.at[1], 14 * d / k, 0, 7); ctx.stroke(); }
  ctx.restore();
}

// подложка: геометрия станции метро, выгруженная из игры (tools/metro_ref.js)
function drawRef(lw) {
  const st = S.site.refSt; if (!st) return;
  ctx.save(); ctx.globalAlpha = .9;
  const v = st.deck_v, lo = st.plat.u0, hi = st.plat.u1;
  ctx.fillStyle = '#242a35'; ctx.fillRect(lo - 6, -v, hi - lo + 12, 2 * v);                                   // пролёт эстакады
  ctx.fillStyle = '#4b4f57'; for (const sg of [-1, 1]) ctx.fillRect(lo - 6, sg * st.track_v - st.train_w / 2, hi - lo + 12, st.train_w);   // пути
  ctx.fillStyle = '#8f949c'; ctx.fillRect(lo, -st.plat.v, hi - lo, 2 * st.plat.v);                             // платформа
  ctx.strokeStyle = 'rgba(180,200,255,.35)'; ctx.lineWidth = lw(1); ctx.strokeRect(-st.plat_len / 2, -st.canopy_v, st.plat_len, 2 * st.canopy_v);   // навес
  for (const vs of st.vestibules || []) { ctx.beginPath(); vs.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.fillStyle = 'rgba(80,110,160,.25)'; ctx.fill(); ctx.strokeStyle = 'rgba(120,160,230,.6)'; ctx.stroke(); }
  const SP = S.plan && S.plan.station;
  for (const e of SP ? [] : st.escalators || []) { const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L * e.w / 2, ny = dx / L * e.w / 2;
    ctx.fillStyle = 'rgba(255,211,77,.35)'; ctx.beginPath(); ctx.moveTo(e.a[0] + nx, e.a[1] + ny); ctx.lineTo(e.b[0] + nx, e.b[1] + ny); ctx.lineTo(e.b[0] - nx, e.b[1] - ny); ctx.lineTo(e.a[0] - nx, e.a[1] - ny); ctx.closePath(); ctx.fill(); }
  for (const dr of SP ? [] : st.doors || []) { ctx.fillStyle = '#ff6b6b'; ctx.beginPath(); ctx.arc(dr.p[0], dr.p[1], lw(5), 0, 7); ctx.fill(); }
  for (const p of st.pavilions || []) { ctx.fillStyle = '#6fd08c'; ctx.beginPath(); ctx.arc(p.p[0], p.p[1], lw(6), 0, 7); ctx.fill(); }
  for (const c of st.candidates || []) { ctx.beginPath(); c.pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.setLineDash([lw(4), lw(4)]); ctx.strokeStyle = 'rgba(120,160,230,.35)'; ctx.lineWidth = lw(1); ctx.stroke(); ctx.setLineDash([]); }
  if (SP) drawStationSpec(st, SP, lw);
  ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.font = lw(11) + 'px system-ui'; ctx.textAlign = 'left'; ctx.fillText('подложка станции ' + st.id + ' (z=' + st.z + ' м): путь, платформа, эскалаторы — не редактируются', lo, -v - lw(6));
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
function drawWalls(lv, lw) {
  for (const w of lv.walls) {
    const D0 = wallDef(w), { pieces, ops, ux, uy } = wallPieces(w);
    ctx.lineCap = 'butt'; ctx.strokeStyle = D0.color; ctx.lineWidth = D0.thick_m;
    for (const [p, q] of pieces) { ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
    ctx.strokeStyle = D0.top; ctx.lineWidth = lw(1.2);
    for (const [p, q] of pieces) { ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
    for (const op of ops) {
      const O = op.O, th = D0.thick_m, ctl = isCtl(op.o);
      if (O.draw === 'window') { ctx.strokeStyle = '#2f5d73'; ctx.lineWidth = th; ctx.beginPath(); ctx.moveTo(op.p[0], op.p[1]); ctx.lineTo(op.q[0], op.q[1]); ctx.stroke(); ctx.strokeStyle = O.color; ctx.lineWidth = th * .55; ctx.stroke(); }
      else if (O.draw === 'door' || ctl) {
        ctx.strokeStyle = op.o.locked ? S.cat.doors.locked : O.color; ctx.lineWidth = ctl ? th * 1.2 : lw(3); ctx.beginPath(); ctx.moveTo(op.p[0], op.p[1]); ctx.lineTo(op.q[0], op.q[1]); ctx.stroke();
        if (!ctl) { ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.lineWidth = lw(1); const r = opW(op.o), an = Math.atan2(uy, ux); ctx.beginPath(); ctx.arc(op.p[0], op.p[1], r, an, an + PI / 2); ctx.stroke(); }
        else { ctx.fillStyle = '#fff'; ctx.font = lw(10) + 'px system-ui'; ctx.textAlign = 'center'; ctx.fillText((op.o.auto ? '⇄ ' : '') + (op.o.uid || ''), op.c[0], op.c[1] - th - lw(3)); }
      } else { ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = lw(1); ctx.setLineDash([lw(4), lw(4)]); ctx.beginPath(); ctx.moveTo(op.p[0], op.p[1]); ctx.lineTo(op.q[0], op.q[1]); ctx.stroke(); ctx.setLineDash([]); }
    }
  }
}
function drawGhostLevel(lv, lw) {
  for (const r of lv.rooms) { if (lv.z > .2 && r.slab === false) continue; ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(r.rect[0], r.rect[1], r.rect[2] - r.rect[0], r.rect[3] - r.rect[1]); }
  for (const w of lv.walls) { const D0 = wallDef(w); ctx.strokeStyle = D0.color; ctx.lineWidth = D0.thick_m; ctx.beginPath(); ctx.moveTo(w.a[0], w.a[1]); ctx.lineTo(w.b[0], w.b[1]); ctx.stroke(); }
  for (const st of lv.stairs) drawStair(st, lw, .6);
}
// лестницы этого уровня и приходящие сюда с других: плита со ступенями, стрелка вверх
function drawStair(st, lw, alpha = 1, label) {
  const R = stairRect(st), ST = stairDef(st); ctx.save(); ctx.globalAlpha = alpha;
  ctx.fillStyle = ST.edge; ctx.beginPath(); R.poly.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = ST.color; ctx.lineWidth = lw(2); ctx.beginPath();
  const n = Math.max(3, Math.round(R.L / .3));
  for (let i = 1; i < n; i++) { const f = i / n, x = st.a[0] + (st.b[0] - st.a[0]) * f, y = st.a[1] + (st.b[1] - st.a[1]) * f; ctx.moveTo(x - R.uy * R.hw * .85, y + R.ux * R.hw * .85); ctx.lineTo(x + R.uy * R.hw * .85, y - R.ux * R.hw * .85); }
  ctx.stroke();
  const m = [(st.a[0] + st.b[0]) / 2, (st.a[1] + st.b[1]) / 2];
  ctx.fillStyle = '#ffd34d'; ctx.beginPath(); ctx.moveTo(m[0] + R.ux * .6, m[1] + R.uy * .6); ctx.lineTo(m[0] - R.ux * .3 - R.uy * .35, m[1] - R.uy * .3 + R.ux * .35); ctx.lineTo(m[0] - R.ux * .3 + R.uy * .35, m[1] - R.uy * .3 - R.ux * .35); ctx.fill();
  if (label) { ctx.fillStyle = '#fff'; ctx.font = lw(11) + 'px system-ui'; ctx.textAlign = 'center'; ctx.fillText(label, m[0], m[1] - R.hw - lw(5)); }
  ctx.restore();
}
function drawStairsHere(lw) {
  S.plan.levels.forEach((L, i) => L.stairs.forEach(st => {
    if (i === S.li) drawStair(st, lw, 1, '→ ' + (S.plan.levels[st.to] ? S.plan.levels[st.to].name : '?'));
    else if (st.to === S.li) drawStair(st, lw, .75, '← ' + L.name);
  }));
}
function trigColor(t) { const P = S.cat.trigger_presets[t.preset]; return P ? P.color : '#6fb3ff'; }
function drawTriggers(lv, lw) {
  for (const t of lv.triggers) {
    const col = trigColor(t); ctx.fillStyle = col + '2e'; ctx.strokeStyle = col; ctx.lineWidth = lw(1.5); ctx.setLineDash([lw(5), lw(3)]);
    let c;
    if (t.shape === 'circle') { ctx.beginPath(); ctx.arc(t.circle[0], t.circle[1], t.circle[2], 0, 7); ctx.fill(); ctx.stroke(); c = [t.circle[0], t.circle[1]]; }
    else { const [x0, y0, x1, y1] = t.rect; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); c = [(x0 + x1) / 2, (y0 + y1) / 2]; }
    ctx.setLineDash([]); const P = S.cat.trigger_presets[t.preset];
    ctx.fillStyle = '#fff'; ctx.font = lw(12) + 'px system-ui'; ctx.textAlign = 'center'; ctx.fillText((P ? P.icon + ' ' : '⚑ ') + (t.name || t.uid || ''), c[0], c[1] + lw(4));
  }
}
function drawSel(lw) {
  const s = S.sel; if (!s) return; ctx.strokeStyle = '#3f86ff'; ctx.fillStyle = '#fff'; ctx.lineWidth = lw(2);
  const knob = p => { ctx.beginPath(); ctx.rect(p[0] - lw(4), p[1] - lw(4), lw(8), lw(8)); ctx.fill(); ctx.stroke(); };
  if (s.kind === 'wall') { const th = wallDef(s.w).thick_m + lw(4); ctx.lineWidth = th; ctx.strokeStyle = 'rgba(63,134,255,.35)'; ctx.beginPath(); ctx.moveTo(s.w.a[0], s.w.a[1]); ctx.lineTo(s.w.b[0], s.w.b[1]); ctx.stroke(); ctx.strokeStyle = '#3f86ff'; ctx.lineWidth = lw(2);
    if (s.w.style !== 'outer') { knob(s.w.a); knob(s.w.b); }
    const m = pointOn(s.w, .5); ctx.fillStyle = '#9fc0ff'; ctx.font = lw(12) + 'px system-ui'; ctx.textAlign = 'center'; ctx.fillText(fmt(wallLen(s.w)) + ' м', m[0], m[1] - wallDef(s.w).thick_m - lw(6)); }
  else if (s.kind === 'open') { const { ops } = wallPieces(s.w); const op = ops.find(o => o.o === s.o); if (op) { ctx.lineWidth = wallDef(s.w).thick_m + lw(5); ctx.strokeStyle = 'rgba(63,134,255,.5)'; ctx.beginPath(); ctx.moveTo(op.p[0], op.p[1]); ctx.lineTo(op.q[0], op.q[1]); ctx.stroke(); } }
  else if (s.kind === 'room') { const [x0, y0, x1, y1] = s.r.rect; ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); for (const c of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) knob(c); }
  else if (s.kind === 'item') { const [w, h] = itemRect(s.it); ctx.save(); ctx.translate(s.it.x, s.it.y); ctx.rotate((s.it.rot || 0) * PI / 180); ctx.setLineDash([lw(4), lw(3)]); ctx.strokeRect(-w / 2, -h / 2, w, h); ctx.setLineDash([]); ctx.restore(); }
  else if (s.kind === 'stairs') { const R = stairRect(s.st); ctx.beginPath(); R.poly.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.stroke(); knob(s.st.a); knob(s.st.b);
    const to = S.plan.levels[s.st.to]; if (to) { ctx.fillStyle = '#9fc0ff'; ctx.font = lw(12) + 'px system-ui'; ctx.textAlign = 'center'; ctx.fillText(fmt(R.L) + ' м, подъём ' + fmt(Math.abs(to.z - LV().z)) + ' м', (s.st.a[0] + s.st.b[0]) / 2, (s.st.a[1] + s.st.b[1]) / 2 + R.hw + lw(14)); } }
  else if (s.kind === 'trigger') { const t = s.t; if (t.shape === 'circle') { ctx.beginPath(); ctx.arc(t.circle[0], t.circle[1], t.circle[2], 0, 7); ctx.stroke(); knob([t.circle[0] + t.circle[2], t.circle[1]]); } else { const [x0, y0, x1, y1] = t.rect; ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); for (const c of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) knob(c); } }
}
function drawToolGhost(lw) {
  const m = S.mouseW, T = S.tool;
  if (S.pick) { ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = lw(2); ctx.beginPath(); ctx.arc(m[0], m[1], lw(10), 0, 7); ctx.stroke(); return; }
  if (T === 'wall') {
    const dr = S.draft, sn = snapWallPt(m, dr && dr.pts[dr.pts.length - 1], S.keys.has('ShiftLeft') || S.keys.has('ShiftRight'));
    const D0 = S.cat.walls[S.opt.wall];
    if (dr) { ctx.strokeStyle = 'rgba(63,134,255,.8)'; ctx.lineWidth = D0.thick_m; ctx.beginPath(); dr.pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.lineTo(sn.p[0], sn.p[1]); ctx.stroke();
      const l = dist(dr.pts[dr.pts.length - 1], sn.p); ctx.fillStyle = '#9fc0ff'; ctx.font = lw(12) + 'px system-ui'; ctx.textAlign = 'left'; ctx.fillText(fmt(l) + ' м', sn.p[0] + lw(10), sn.p[1] - lw(10)); }
    ctx.fillStyle = sn.why === 'сетка' ? '#9fc0ff' : '#6fd08c'; ctx.beginPath(); ctx.arc(sn.p[0], sn.p[1], lw(4), 0, 7); ctx.fill();
  } else if (T === 'open') {
    const w = pickWall(m, 20 / S.view.k); if (w) { const O = S.cat.openings[S.opt.open], L = wallLen(w.w), ww = O.w_m, t = clamp(snapOpenT(w.w, w.t), ww / 2 / L, 1 - ww / 2 / L), c = pointOn(w.w, t), ux = (w.w.b[0] - w.w.a[0]) / L, uy = (w.w.b[1] - w.w.a[1]) / L;
      ctx.strokeStyle = 'rgba(111,208,140,.9)'; ctx.lineWidth = wallDef(w.w).thick_m + lw(4); ctx.beginPath(); ctx.moveTo(c[0] - ux * ww / 2, c[1] - uy * ww / 2); ctx.lineTo(c[0] + ux * ww / 2, c[1] + uy * ww / 2); ctx.stroke(); }
  } else if ((T === 'room' || (T === 'trig' && S.cat.trigger_presets[S.opt.trig].shape === 'rect')) && S.drag && S.drag.kind === 'newRect') {
    const [a, b] = [S.drag.a, snapGrid(m, T === 'trig' ? .25 : GRID())]; ctx.fillStyle = 'rgba(63,134,255,.2)'; ctx.strokeStyle = '#3f86ff'; ctx.lineWidth = lw(2);
    ctx.fillRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])); ctx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
    ctx.fillStyle = '#9fc0ff'; ctx.font = lw(12) + 'px system-ui'; ctx.textAlign = 'left'; ctx.fillText(fmt(Math.abs(a[0] - b[0])) + '×' + fmt(Math.abs(a[1] - b[1])) + ' м', b[0] + lw(8), b[1] - lw(8));
  } else if (T === 'trig' && S.drag && S.drag.kind === 'newCircle') {
    const r = dist(S.drag.a, m); ctx.fillStyle = 'rgba(63,134,255,.2)'; ctx.strokeStyle = '#3f86ff'; ctx.lineWidth = lw(2); ctx.beginPath(); ctx.arc(S.drag.a[0], S.drag.a[1], r, 0, 7); ctx.fill(); ctx.stroke();
  } else if (T === 'stairs' && S.draft) {
    const dr = S.draft, sn = snapWallPt(m, dr.a, S.keys.has('ShiftLeft')), st = { a: dr.a, b: sn.p.slice(), kind: S.opt.stair, to: stairTarget() };
    if (dist(st.a, st.b) > .1) drawStair(st, lw, .7, fmt(dist(st.a, st.b)) + ' м');
  } else if (T === 'item') {
    const it = placeItem(S.opt.item, m, S.keys.has('AltLeft') || S.keys.has('AltRight')); drawItem(it, .6);
    const [w, h] = itemRect(it); ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(it.rot * PI / 180); ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = lw(1); ctx.strokeRect(-w / 2, -h / 2, w, h); ctx.restore();
  }
  if (!S.walk && (T === 'item' || T === 'wall')) { ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = lw(1); ctx.setLineDash([lw(3), lw(3)]); ctx.beginPath(); ctx.arc(m[0], m[1], S.cat.person_r_m, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
}

// конструкция станции из плана (plan.station): эскалаторы, двери, будки — считаем так же, как metro.js (metroPlan, mkEnd), без выгрузки из игры
function drawStationSpec(st, SP, lw) {
  const lane = st.escalators && st.escalators.length ? Math.abs(st.escalators[0].a[1]) : 1.065, ew = st.escalators && st.escalators.length ? st.escalators[0].w : 2.13;
  for (const E of SP.ends || []) {
    if (E.vestibule) {
      const r = E.door_u >= E.edge_u ? 1 : -1, ub = E.edge_u + r * (E.run_m ?? 10.67);
      ctx.fillStyle = 'rgba(255,211,77,.35)'; for (const sg of [-1, 1]) ctx.fillRect(Math.min(E.edge_u, ub), sg * lane - ew / 2, Math.abs(ub - E.edge_u), ew);
      ctx.lineWidth = lw(2); ctx.strokeStyle = '#6fd08c'; ctx.beginPath(); ctx.moveTo(E.edge_u, -st.deck_v); ctx.lineTo(E.edge_u, st.deck_v); ctx.stroke();      // ровный торец: верх эскалатора
      ctx.strokeStyle = '#ff6b6b'; ctx.beginPath(); ctx.moveTo(E.door_u, -st.deck_v); ctx.lineTo(E.door_u, st.deck_v); ctx.stroke();                              // скошенный торец: двери
      ctx.fillStyle = '#ff6b6b'; ctx.beginPath(); ctx.arc(E.door_u, 0, lw(5), 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = lw(11) + 'px system-ui'; ctx.textAlign = 'center'; ctx.fillText(E.vestibule, (E.edge_u + E.door_u) / 2, -st.deck_v - lw(8));
      const c = (st.candidates || []).find(q => q.id === E.vestibule);
      if (c) { ctx.beginPath(); c.pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.fillStyle = 'rgba(80,110,160,.28)'; ctx.fill(); ctx.strokeStyle = 'rgba(120,160,230,.8)'; ctx.stroke(); }
    } else {
      const hu = E.hut_u ?? E.sg * 18; ctx.fillStyle = 'rgba(111,208,140,.5)'; ctx.fillRect(hu - 2.2, -1.2, 4.4, 2.4);
      ctx.fillStyle = '#fff'; ctx.font = lw(11) + 'px system-ui'; ctx.textAlign = 'center'; ctx.fillText('будка', hu, -1.6);
      if (E.pavilion) { ctx.fillStyle = 'rgba(111,208,140,.45)'; ctx.fillRect(E.pavilion.u - 2.5, E.pavilion.v - 1.8, 5, 3.6); ctx.fillText('павильон', E.pavilion.u, E.pavilion.v - 2.2); }
    }
  }
}
