// Редактор зданий — проверка плана (ошибки, проходимость) и тест ходьбы.
'use strict';

function nearEdge(P, p) { let m = 1e9; for (let i = 0; i < P.length; i++) m = Math.min(m, segProj(p, P[i], P[(i + 1) % P.length]).d); return m; }
function itemOverlap(a, b) {   // грубо: углы и центр одного — внутри другого
  const [w, h] = itemRect(a), k = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]], sh = .08;
  const c = (it, w, h) => k.map(([u, v]) => { const an = (it.rot || 0) * PI / 180; const x = u * (w / 2 - sh), y = v * (h / 2 - sh); return [it.x + x * Math.cos(an) - y * Math.sin(an), it.y + x * Math.sin(an) + y * Math.cos(an)]; });
  return c(a, w, h).some(p => itemHit(b, p)) || c(b, ...itemRect(b)).some(p => itemHit(a, p));
}
// стыки этажей: для уровня li — откуда можно прийти по лестнице. {st, from: li другого уровня, here: [x, y] — точка у конца на этом уровне, out: [x, y] — шаг за него}
function stairLinks(li) {
  const out = [];
  S.plan.levels.forEach((L, i) => L.stairs.forEach(st => {
    const R = stairRect(st);
    if (i === li) out.push({ st, from: st.to, here: st.a, out: [st.a[0] - R.ux * .7, st.a[1] - R.uy * .7], end: 'a' });
    else if (st.to === li) out.push({ st, from: i, here: st.b, out: [st.b[0] + R.ux * .7, st.b[1] + R.uy * .7], end: 'b' });
  }));
  return out;
}

function check() {
  const out = [], P = S.site.poly, pr = S.cat.person_r_m, bld = S.site.kind === 'building', pl = S.plan;
  const add = (li, level, text, at) => out.push({ level, text: (pl.levels.length > 1 ? 'Уровень «' + pl.levels[li].name + '»: ' : '') + text, at, fi: li });
  const seen = new Map();
  for (const u of allUids()) { if (seen.has(u.uid)) add(u.li, 'err', 'uid «' + u.uid + '» повторяется — ссылки на него неоднозначны', null); seen.set(u.uid, u); }
  const zs = new Set(); pl.levels.forEach((L, i) => { if (zs.has(L.z)) add(i, 'err', 'два уровня на одной высоте z=' + L.z, null); zs.add(L.z); });
  pl.levels.forEach((lv, li) => {
    const ground = lv.z <= .2;
    const door = lv.walls.some(w => w.style === 'outer' && (w.open || []).some(o => !opDef(o).solid && opDef(o).draw !== 'window'));
    if (bld && ground && !door) add(li, 'err', 'нет входа: поставьте дверь или проём в наружной стене', null);
    for (const w of lv.walls) {
      const L = wallLen(w);
      if (L < .3) add(li, 'warn', 'очень короткая стена', w.a);
      if (bld && !inPoly(P, w.a) && nearEdge(P, w.a) > .3) add(li, 'warn', 'конец стены вне контура здания', w.a);
      for (const o of w.open || []) {
        const O = opDef(o), ww = opW(o);
        if (!O.solid && ww < pr * 2 + .1) add(li, 'err', O.name + ' уже человека (' + fmt(ww) + ' м, нужно от ' + fmt(pr * 2 + .1) + ' м)', pointOn(w, o.t));
        if (o.t * L - ww / 2 < -.01 || o.t * L + ww / 2 > L + .01) add(li, 'warn', O.name + ' выходит за стену', pointOn(w, o.t));
        if (O.solid && isCtl(o)) add(li, 'warn', 'окно не может быть управляемой дверью', pointOn(w, o.t));
      }
      const ops = (w.open || []).slice().sort((p, q) => p.t - q.t);
      for (let i = 1; i < ops.length; i++) if ((ops[i].t - ops[i - 1].t) * L < (opW(ops[i]) + opW(ops[i - 1])) / 2 - .01) add(li, 'err', 'проёмы перекрываются', pointOn(w, ops[i].t));
    }
    for (const it of lv.items) {
      if (!itemDef(it)) { add(li, 'err', 'нет предмета «' + it.id + '» в каталоге', [it.x, it.y]); continue; }
      if (bld && !inPoly(P, [it.x, it.y])) add(li, 'warn', itemDef(it).name + ' за пределами здания', [it.x, it.y]);
      if (!ground && !onSlab(lv, [it.x, it.y]) && lv.bind !== 'metro') add(li, 'warn', itemDef(it).name + ' висит в воздухе: под ним нет перекрытия этого уровня', [it.x, it.y]);
    }
    const sol = lv.items.filter(i => itemDef(i) && itemDef(i).solid);
    for (let i = 0; i < sol.length; i++) for (let j = i + 1; j < sol.length; j++) if (itemOverlap(sol[i], sol[j])) add(li, 'warn', itemDef(sol[i]).name + ' пересекается с ' + itemDef(sol[j]).name, [sol[i].x, sol[i].y]);
    for (const r of lv.rooms) if (r.rect[2] - r.rect[0] < 1 || r.rect[3] - r.rect[1] < 1) add(li, 'warn', 'комната «' + (r.name || '?') + '» меньше 1 м', [r.rect[0], r.rect[1]]);
    // лестницы
    for (const st of lv.stairs) {
      const to = pl.levels[st.to], R = stairRect(st), ST = stairDef(st);
      if (!to || st.to === li) { add(li, 'err', 'лестница ведёт в несуществующий уровень', st.a); continue; }
      const dz = Math.abs(to.z - lv.z), need = dz * S.cat.levels.min_stairs_run_per_m;
      if (st.kind === 'stairs' && R.L < need - .01) add(li, 'warn', 'лестница слишком крутая: на подъём ' + fmt(dz) + ' м нужно хотя бы ' + fmt(need) + ' м длины, а есть ' + fmt(R.L), st.a);
      if (!onSlab(lv, st.a) && !(lv.z <= .2) && lv.bind !== 'metro') add(li, 'err', 'начало лестницы не на перекрытии своего уровня', st.a);
      if (to.z > .2 && !onSlab(to, st.b) && to.bind !== 'metro') add(li, 'err', 'конец лестницы не на перекрытии уровня «' + to.name + '»: сойти некуда', st.b);
      if (R.hw * 2 < pr * 2 + .1) add(li, 'err', 'лестница уже человека', st.a);
    }
    // триггеры
    for (const t of lv.triggers) {
      const at = t.shape === 'circle' ? t.circle : t.rect, nm = t.name || t.uid || 'триггер';
      if (t.shape === 'circle' ? !(t.circle[2] > 0) : !(t.rect[2] > t.rect[0] && t.rect[3] > t.rect[1])) add(li, 'err', nm + ': пустая зона', t.shape === 'circle' ? t.circle : t.rect);
      if (!S.cat.events[t.on]) add(li, 'err', nm + ': неизвестное событие «' + t.on + '»', at);
      if (!S.cat.who[t.who]) add(li, 'err', nm + ': неизвестно, кто запускает («' + t.who + '»)', at);
      if (t.on === 'event' && !t.event) add(li, 'err', nm + ': не указан сигнал', at);
      if (!(t.actions || []).length) add(li, 'warn', nm + ': нет действий', at);
      for (const a of t.actions || []) {
        const A = S.cat.actions[a.do];
        if (!A) { add(li, 'err', nm + ': нет действия «' + a.do + '» в каталоге', at); continue; }
        for (const k in A.params) {
          const P0 = A.params[k];
          if (P0.type === 'ref') { const u = seen.get(a[k]); if (!a[k]) add(li, 'err', nm + ': «' + A.name + '» — не выбран ' + P0.label.toLowerCase(), at); else if (!u || u.kind !== P0.ref) add(li, 'err', nm + ': «' + A.name + '» ссылается на несуществующий ' + P0.ref + ' «' + a[k] + '»', at); }
          if (P0.type === 'level' && a[k] != null && !pl.levels[a[k]]) add(li, 'err', nm + ': нет уровня ' + a[k], at);
        }
      }
    }
  });
  // конструкция станции метро (plan.station)
  const SP = pl.station;
  if (SP) {
    const cands = S.site.refSt ? S.site.refSt.candidates.map(c => c.id) : null, sgs = [];
    for (const E of SP.ends || []) {
      if (E.sg !== -1 && E.sg !== 1) add(0, 'err', 'станция: у конца sg должен быть −1 или 1', null);
      if (E.vestibule) {
        if (cands && !cands.includes(E.vestibule)) add(0, 'warn', 'станция: дом «' + E.vestibule + '» не из кандидатов (transportation / train_station рядом)', null);
        if (!S.bList.some(b => b.id === E.vestibule)) add(0, 'err', 'станция: на карте нет дома «' + E.vestibule + '»', null);
        if (Math.abs(E.door_u - E.edge_u) < 15) add(0, 'err', 'станция: торцы вестибюля «' + E.vestibule + '» ближе 15 м — это не вестибюль', [E.edge_u, 0]);
        if (E.sg * E.edge_u < 0) add(0, 'warn', 'станция: сторона конца не совпадает со стороной ровного торца', [E.edge_u, 0]);
      }
      sgs.push(E.sg);
    }
    if (!(SP.ends || []).length) add(0, 'err', 'станция: нет ни одного конца (вестибюль или будка)', null);
  }
  // связность этажей и проходимость
  pl.levels.forEach((lv, li) => {
    if (lv.z > .2 && lv.bind !== 'metro' && !stairLinks(li).length) add(li, 'err', 'на этот уровень не ведёт ни одна лестница', null);
  });
  S.reach = {};
  pl.levels.forEach((lv, li) => {
    const seeds = reachSeeds(lv, li); if (!seeds.length) return;
    const R = reachMap(lv, seeds); S.reach[li] = R;
    for (const r of lv.rooms) {
      const c = [(r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2];
      if (!R.test(c) && !R.nearTest(c, Math.min(r.rect[2] - r.rect[0], r.rect[3] - r.rect[1]) / 2)) add(li, 'err', 'комната «' + (r.name || 'без названия') + '» недоступна: человек не пройдёт через двери, лестницы и мебель', c);
    }
    const sl = slabsOf(lv);
    if (sl && sl.length) { const f = R.fraction(sl === 'footprint' ? P : null, sl === 'footprint' ? null : sl); if (f < .5) add(li, 'warn', 'доступно только ' + Math.round(f * 100) + '% площади перекрытия', null); }
    else if (!sl && bld) { const f = R.fraction(P); if (f < .55) add(li, 'warn', 'доступно только ' + Math.round(f * 100) + '% площади здания', null); }
  });
  S.issues = out; renderProps(); toast(out.length ? 'Замечаний: ' + out.length : 'Всё в порядке');
}
// откуда считать проходимость: земля здания — с улицы у дверей; выше — от лестниц; метро-платформа — от эскалаторов подложки
function reachSeeds(lv, li) {
  const seeds = [], bld = S.site.kind === 'building';
  if (lv.z <= .2 && bld) {
    for (const w of lv.walls) if (w.style === 'outer') for (const o of w.open || []) {
      if (opDef(o).solid) continue;
      const c = pointOn(w, o.t), L = wallLen(w), nx = -(w.b[1] - w.a[1]) / L, ny = (w.b[0] - w.a[0]) / L;
      for (const sg of [-1, 1]) { const p = [c[0] + nx * sg * 1.6, c[1] + ny * sg * 1.6]; if (!inPoly(S.site.poly, p)) seeds.push(p); }
    }
  }
  for (const k of stairLinks(li)) seeds.push(k.out.slice());
  if (lv.bind === 'metro' && S.site.refSt) for (const e of S.site.refSt.escalators || []) seeds.push([e.b[0] + (e.b[0] - e.a[0]) * .1, e.b[1] + (e.b[1] - e.a[1]) * .1]);
  return seeds;
}
function reachMap(lv, seeds) {
  const st = .25, pr = S.cat.person_r_m, sol = solids(lv), P = S.site.poly, m = 4;
  const xs = P.map(p => p[0]), ys = P.map(p => p[1]), x0 = Math.min(...xs) - m, y0 = Math.min(...ys) - m, nx = Math.ceil((Math.max(...xs) + m - x0) / st), ny = Math.ceil((Math.max(...ys) + m - y0) / st);
  const blocked = new Uint8Array(nx * ny), seen = new Uint8Array(nx * ny), upper = lv.z > .2;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const p = [x0 + (i + .5) * st, y0 + (j + .5) * st];
    if (upper && !onSlab(lv, p)) { blocked[j * nx + i] = 1; continue; }
    for (const s of sol) if (segProj(p, s.a, s.b).d < s.r + pr - .03) { blocked[j * nx + i] = 1; break; }
  }
  const idx = p => { const i = Math.floor((p[0] - x0) / st), j = Math.floor((p[1] - y0) / st); return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i; };
  const q = [];
  for (const p of seeds) { const k = idx(p); if (k >= 0 && !blocked[k] && !seen[k]) { seen[k] = 1; q.push(k); } }
  for (let h = 0; h < q.length; h++) {
    const k = q[h], i = k % nx, j = (k - i) / nx;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= ny) continue; const n = b * nx + a; if (!blocked[n] && !seen[n]) { seen[n] = 1; q.push(n); } }
  }
  const test = p => { const k = idx(p); return k >= 0 && !!seen[k]; };
  const nearSeen = (i, j) => { for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const ii = i + a, jj = j + b; if (ii >= 0 && jj >= 0 && ii < nx && jj < ny && seen[jj * nx + ii]) return true; } return false; };
  return {
    test, x0, y0, nx, ny, seen, blocked, st,
    nearTest(c, r) { for (let a = 0; a < 16; a++) for (const rr of [.5, r * .5, r * .9]) if (test([c[0] + Math.cos(a * PI / 8) * rr, c[1] + Math.sin(a * PI / 8) * rr])) return true; return false; },
    // доля достижимой площади: внутри контура poly или внутри прямоугольников rects
    fraction(poly, rects) { let tot = 0, ok = 0; for (let j = 0; j < ny; j += 2) for (let i = 0; i < nx; i += 2) { const p = [x0 + (i + .5) * st, y0 + (j + .5) * st]; if (poly ? !inPoly(poly, p) : !rects.some(r => inRect(r, p))) continue; tot++; if (seen[j * nx + i] || blocked[j * nx + i] === 1 && nearSeen(i, j)) ok++; } return tot ? ok / tot : 1; },
  };
}

// ---------------------------------------------------------------- тест ходьбы
function walkStart() {
  const lv = LV(); let p = null;
  const seeds = reachSeeds(lv, S.li);
  if (seeds.length) p = seeds[0].slice();
  if (!p) p = s2w([cv.width / 2, cv.height / 2]);
  S.walk = { p, li: S.li, on: null, trail: [p.slice()] }; S.view.k = Math.max(S.view.k, 28); $('[data-cmd=walk]').classList.add('on');
  toast('Тест ходьбы: WASD / стрелки; T — выйти. Круг — человек в масштабе игры. По лестницам можно подниматься.');
}
function walkStop() { S.walk = null; $('[data-cmd=walk]').classList.remove('on'); }
function walkStep(dt) {
  const W = S.walk, k = S.keys, sp = 5.5, pr = S.cat.person_r_m;
  let dx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0), dy = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
  if (!dx && !dy) return;
  const l = Math.hypot(dx, dy); dx = dx / l * sp * dt; dy = dy / l * sp * dt;
  for (const [mx, my] of [[dx, 0], [0, dy]]) {
    const np = [W.p[0] + mx, W.p[1] + my];
    if (W.on) {                                                  // на лестнице: только между перил, на концах — выход на уровень
      const st = W.on, R = stairRect(st), d = [np[0] - st.a[0], np[1] - st.a[1]], f = (d[0] * R.ux + d[1] * R.uy) / R.L, lat = -d[0] * R.uy + d[1] * R.ux;
      if (Math.abs(lat) > R.hw - .05) continue;
      W.p = np;
      if (f >= 1) { W.li = st.to; W.on = null; } else if (f <= 0) { W.li = st.from; W.on = null; }
      continue;
    }
    const lv = S.plan.levels[W.li];
    // вход на лестницу: с торца своего уровня
    let entered = false;
    for (const link of stairLinks(W.li)) {
      const st = link.st, R = stairRect(st);
      if (!inPoly(R.poly, np)) continue;
      const f = ((np[0] - st.a[0]) * R.ux + (np[1] - st.a[1]) * R.uy) / R.L;
      const ok = link.end === 'a' ? f < .2 : f > .8;
      if (ok) { W.on = { a: st.a, b: st.b, w: st.w, kind: st.kind, to: link.end === 'a' ? st.to : W.li, from: link.end === 'a' ? W.li : link.from }; W.p = np; entered = true; }
    }
    if (entered) continue;
    if (lv.z > .2 && !onSlab(lv, np)) continue;
    let hit = false;
    for (const s of solids(lv)) if (segProj(np, s.a, s.b).d < s.r + pr) { hit = true; break; }
    for (const link of stairLinks(W.li)) if (inPoly(stairRect(link.st).poly, np)) hit = true;
    if (!hit) W.p = np;
  }
  S.li = W.li;
  const tr = W.trail; if (dist(tr[tr.length - 1], W.p) > .3) { tr.push(W.p.slice()); if (tr.length > 300) tr.shift(); }
  S.view.x += (W.p[0] - S.view.x) * .2; S.view.y += (W.p[1] - S.view.y) * .2;
}
