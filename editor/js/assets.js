'use strict';
// Библиотека ассетов объектов (фонари, столбики…) — файл каталога «r404-objects» (в репозитории игры — data/objects.json).
// Редактор только показывает ассеты и ставит их экземпляры (doc.objects: asset, x, y, rot, props); поведение — дело движка.
// Формат каталога: data/README.md («Объекты-ассеты») и data/schemas/objects.schema.json.

const ObjLib = {
  url: '../data/objects.json', source: '', assets: {}, view: {}, loaded: false, error: '',
  LS: 'citymap.objlib.v1',
  // Загрузка: сначала каталог рядом (сервер из корня репозитория), иначе последняя копия, загруженная вручную
  async load() {
    try {
      const r = await fetch(this.url, { cache: 'no-cache' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      this.set(await r.json(), this.url);
      return true;
    } catch (e) {
      try { const s = localStorage.getItem(this.LS); if (s) { const j = JSON.parse(s); this.set(j.lib, j.source + ' (сохранённая копия)'); return true; } } catch (_) { /* ignore */ }
      this.error = `не загрузилась ${this.url}: ${e.message}`;
      return false;
    }
  },
  set(lib, source) {
    if (!lib || lib.format !== 'r404-objects' || typeof lib.objects !== 'object') throw new Error('это не каталог ассетов (нужен format "r404-objects")');
    this.assets = lib.objects; this.view = lib.view || {}; this.source = source; this.loaded = true; this.error = '';
  },
  fromFile(text, name) {
    const lib = JSON.parse(text);
    this.set(lib, name);
    try { localStorage.setItem(this.LS, JSON.stringify({ lib, source: name })); } catch (_) { /* квота */ }
  },
  ids() { return Object.keys(this.assets); },
  get(id) { return this.assets[id] || null; },
  name(id) { const a = this.get(id); return a ? a.name || id : id + ' (нет в библиотеке)'; },
};

// Итоговый ассет экземпляра: props вида light.color / breakable.hp / colors.pole переопределяют поля ассета,
// false у раздела (light = false) убирает его. Те же правила — в игре (js/objects.js › objDef).
const OBJ_OVERRIDABLE = ['colors', 'shadow', 'collider', 'breakable', 'light'];
function effectiveAsset(o) {
  const base = ObjLib.get(o.asset);
  if (!base) return null;
  const keys = Object.keys(o.props || {}).filter(k => OBJ_OVERRIDABLE.includes(k.split('.')[0]));
  if (!keys.length) return base;
  const a = JSON.parse(JSON.stringify(base));
  for (const k of keys) {
    const path = k.split('.'), last = path.pop(), v = o.props[k];
    let t = a;
    for (const p of path) { if (!t[p] || typeof t[p] !== 'object') t[p] = {}; t = t[p]; }
    if (v === false && t[last] && typeof t[last] === 'object') delete t[last]; else t[last] = v;
  }
  return a;
}

// Скалярные поля ассета плоским списком «путь → значение» — то, что экземпляр может переопределить в props
function assetScalars(a) {
  const out = {};
  const walk = (o, pre) => {
    for (const [k, v] of Object.entries(o)) {
      const p = pre ? pre + '.' + k : k;
      if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, p);
      else if (['string', 'number', 'boolean'].includes(typeof v)) out[p] = v;
    }
  };
  for (const k of OBJ_OVERRIDABLE) if (a && a[k] !== undefined) {
    if (typeof a[k] === 'object') walk(a[k], k); else out[k] = a[k];
  }
  return out;
}

// Радиус рисунка ассета, м (для выбора и отсечения)
function assetRadius(a) {
  let r = 0.3;
  for (const S of (a && a.draw) || []) {
    const v = S.circle || S.rect || S.line || S.poly || S.pole || [];
    if (S.circle) r = Math.max(r, Math.hypot(v[0], v[1]) + v[2]);
    else if (S.rect) r = Math.max(r, Math.hypot(Math.abs(v[0]) + v[2] / 2, Math.abs(v[1]) + v[3] / 2));
    else for (let i = 0; i + 1 < (S.pole ? 2 : v.length); i += 2) r = Math.max(r, Math.hypot(v[i], v[i + 1]));
  }
  return r;
}

// SVG фигур ассета в его локальных метрах (вид сверху, без псевдо-3D: стойка — кружок у основания)
function assetSvg(a, f) {
  const cols = a.colors || {};
  const paint = v => (v && v[0] === '$' ? cols[v.slice(1)] || '#ff00ff' : v);
  let s = '';
  for (const S of a.draw || []) {
    const fill = paint(S.fill), stroke = paint(S.stroke), lw = f(S.lw ?? 0.1);
    if (S.circle) { const [x, y, r] = S.circle; s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill || 'none'}"${stroke ? ` stroke="${stroke}" stroke-width="${lw}"` : ''}/>`; }
    else if (S.rect) { const [x, y, w, hh] = S.rect; s += `<rect x="${f(x - w / 2)}" y="${f(y - hh / 2)}" width="${f(w)}" height="${f(hh)}" rx="${f(S.r || 0)}" fill="${fill || 'none'}"${stroke ? ` stroke="${stroke}" stroke-width="${lw}"` : ''}/>`; }
    else if (S.pole) s += `<circle cx="${f(S.pole[0])}" cy="${f(S.pole[1])}" r="${f(Math.max((S.lw ?? 0.1) / 2, 0.06))}" fill="${stroke || fill || '#555'}"/>`;
    else {
      const v = S.line || S.poly, pts = [];
      for (let i = 0; i + 1 < v.length; i += 2) pts.push(f(v[i]) + ' ' + f(v[i + 1]));
      const d = 'M' + pts.join('L') + (S.poly ? 'Z' : '');
      s += S.poly ? `<path d="${d}" fill="${fill || 'none'}"${stroke ? ` stroke="${stroke}" stroke-width="${lw}"` : ''}/>`
        : `<path d="${d}" fill="none" stroke="${stroke || fill || '#555'}" stroke-width="${lw}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
  }
  return s;
}

// Значок ассета для палитры: SVG, вписанный в квадрат
function assetIcon(id, px = 28) {
  const a = ObjLib.get(id);
  if (!a) return '';
  const r = assetRadius(a) * 1.08, f = n => Math.round(n * 1000) / 1000;
  return `<svg width="${px}" height="${px}" viewBox="${f(-r)} ${f(-r)} ${f(2 * r)} ${f(2 * r)}">${assetSvg(a, f)}</svg>`;
}

// Расстановка вдоль дорог: шаг step м, отступ off м от края проезжей части внутрь тротуара,
// sides — 'both' (с двух сторон, вразбежку), 'right' / 'left' (по ходу точек). Лицом (−y ассета) к дороге.
// Пропускает точки на проезжей части других дорог (у перекрёстков) и внутри зданий. Тот же алгоритм — tools/objects.py.
function objectsAlongRoad(doc, road, asset, { step = 30, off = 0.6, sides = 'both' } = {}) {
  const s = R.roadSamples(road), L = Geo.length(s), out = [];
  if (L < step / 2) return out;
  const half = road.width / 2;
  // только то, что рядом с дорогой: рамка дороги с запасом
  const box = pts => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of pts) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); } return { x0, y0, x1, y1 }; };
  const B = box(s), pad = half + off + 40, hit = (b, m) => b.x0 - m < B.x1 + pad && b.x1 + m > B.x0 - pad && b.y0 - m < B.y1 + pad && b.y1 + m > B.y0 - pad;
  const others = doc.roads.filter(r => r !== road && r.preset !== 'path').map(r => ({ r, s: R.roadSamples(r) })).filter(o => o.s.length > 1 && hit(box(o.s), o.r.width));
  const blds = doc.buildings.map(b => ({ b, e: effectiveBuilding(doc, b) })).filter(o => hit(box([o.b]), Math.hypot(o.e.width, o.e.depth)));
  const sideList = sides === 'both' ? [1, -1] : sides === 'left' ? [-1] : [1];
  for (const side of sideList) {
    const start = side === 1 || sides !== 'both' ? step / 2 : step * 1.5;          // с двух сторон — вразбежку
    for (let d = start; d < L - step / 4; d += sides === 'both' ? step * 2 : step) {
      const p = Geo.pointAt(s, d), n = { x: -Math.sin(p.ang), y: Math.cos(p.ang) };
      const dist = half + off, q = { x: p.x + n.x * side * dist, y: p.y + n.y * side * dist };
      if (others.some(o => Geo.nearestOnPolyline(o.s, q).d < o.r.width / 2 + Math.max(off, 1.5))) continue;
      if (blds.some(({ b, e }) => Geo.dist(b, q) < Math.hypot(e.width, e.depth) / 2 && Geo.pointInPoly(q, Geo.rect(b.x, b.y, e.width, e.depth, b.rot)))) continue;
      out.push(makeObject(asset, q.x, q.y, p.ang * 180 / Math.PI + (side < 0 ? 180 : 0)));
    }
  }
  return out;
}

// ---------- заборы цепочкой ----------
// Ассеты с полем `chain` (data/objects.json): секция длиной chain.step_m вдоль +x. Инструмент «Забор» кладёт их вдоль ломаной,
// каждая секция — обычный экземпляр (ломается отдельно); у секций одной цепочки общий props.chain, чтобы выделить её целиком.
// Участки между двумя точками, прилипшими к одной стороне одной дороги, идут вдоль дороги по её изгибам.
const chainAssets = () => ObjLib.ids().filter(id => ObjLib.get(id).chain);
const chainStep = asset => ((ObjLib.get(asset) || {}).chain || {}).step_m || 2;
const FENCE_MAX = 4000;   // секций за один раз: страховка от случайного забора на всю карту

// Привязка точки к дороге: линия забора — параллельно проезжей части, на половину ширины + тротуар + off от оси.
// Возвращает {x, y, type:'fence', roadId, d (длина вдоль дороги), side (±1 справа/слева по ходу точек), dist} или null.
function fenceRoadSnap(w, off) {
  let best = null;
  for (const r of App.doc.roads) {
    if (r.preset === 'path') continue;
    const dist = r.width / 2 + (+r.sidewalk || 0) + off, reach = dist + 8;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of r.points) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
    if (w.x < x0 - reach - 20 || w.x > x1 + reach + 20 || w.y < y0 - reach - 20 || w.y > y1 + reach + 20) continue;
    const s = R.roadSamples(r);
    if (s.length < 2) continue;
    const h = Geo.nearestOnPolyline(s, w);
    if (h.d > reach) continue;
    const score = Math.abs(h.d - dist);
    if (best && score >= best.score) continue;
    let d = 0;
    for (let i = 0; i < h.i; i++) d += Geo.dist(s[i], s[i + 1]);
    d += Geo.dist(s[h.i], h.q);
    const tan = Geo.norm(Geo.sub(s[h.i + 1], s[h.i])), n = { x: -tan.y, y: tan.x };
    const side = Math.sign(Geo.dot(Geo.sub(w, h.q), n)) || 1;
    best = { score, x: h.q.x + n.x * side * dist, y: h.q.y + n.y * side * dist, type: 'fence', roadId: r.id, d, side, dist };
  }
  return best;
}

// Кусок ломаной s между длинами d0 ≤ d1 (концы — точно на этих длинах)
function polylineBetween(s, d0, d1) {
  const a = Geo.pointAt(s, d0), out = [{ x: a.x, y: a.y }];
  let acc = 0;
  for (let i = 1; i < s.length; i++) {
    acc += Geo.dist(s[i - 1], s[i]);
    if (acc > d0 + 1e-6 && acc < d1 - 1e-6) out.push({ x: s[i].x, y: s[i].y });
  }
  const b = Geo.pointAt(s, d1);
  out.push({ x: b.x, y: b.y });
  return out;
}

// Ломаная по точкам и их привязкам → «звенья» [{pts, flip}]: прямые или вдоль дороги. closed — замкнуть последнюю точку с первой.
// flip — повернуть секции на 180°, чтобы лицо (−y) смотрело на дорогу (у свободных звеньев — влево по ходу, если не задано иначе).
function fenceRuns(points, snaps, closed) {
  const runs = [], n = points.length, m = closed && n > 2 ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = points[i], b = points[(i + 1) % n], sa = snaps[i], sb = snaps[(i + 1) % n];
    const road = sa && sb && sa.type === 'fence' && sb.type === 'fence' && sa.roadId === sb.roadId && sa.side === sb.side && Math.abs(sa.dist - sb.dist) < 1e-6
      ? App.doc.roads.find(r => r.id === sa.roadId) : null;
    if (road && Math.abs(sa.d - sb.d) > 0.5) {
      const fwd = sa.d <= sb.d, sub = polylineBetween(R.roadSamples(road), Math.min(sa.d, sb.d), Math.max(sa.d, sb.d));
      let off = Geo.offset(sub, sa.side * sa.dist);
      if (!fwd) off = off.reverse();
      runs.push({ pts: [{ x: a.x, y: a.y }, ...off.slice(1, -1), { x: b.x, y: b.y }], flip: (sa.side < 0) !== !fwd, roadId: road.id });
    } else runs.push({ pts: [{ x: a.x, y: a.y }, { x: b.x, y: b.y }], flip: false });
  }
  return runs;
}

// Секции вдоль звеньев: на каждом звене — целое число секций, чуть сжатых (≤ step), чтобы без щелей дойти до угла.
// Возвращает [{x, y, rot}]; flipAll — общий разворот лицом.
function fenceSections(runs, asset, flipAll) {
  const step = chainStep(asset), out = [];
  for (const run of runs) {
    const L = Geo.length(run.pts);
    if (L < 0.2) continue;
    // у забора вдоль дороги — разрывы на проезжей части других дорог (боковые улицы, въезды)
    let others = [];
    if (run.roadId) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const q of run.pts) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
      others = App.doc.roads.filter(r => {
        if (r.id === run.roadId || r.preset === 'path') return false;
        let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;
        for (const q of r.points) { a0 = Math.min(a0, q.x); b0 = Math.min(b0, q.y); a1 = Math.max(a1, q.x); b1 = Math.max(b1, q.y); }
        const m = r.width / 2 + 20;
        return a1 + m > x0 && a0 - m < x1 && b1 + m > y0 && b0 - m < y1;
      }).map(r => ({ r, s: R.roadSamples(r) })).filter(o => o.s.length > 1);
    }
    const n = Math.max(1, Math.ceil(L / step - 0.02)), sp = L / n, flip = run.flip !== !!flipAll;
    for (let k = 0; k < n && out.length < FENCE_MAX; k++) {
      const p0 = Geo.pointAt(run.pts, k * sp), p1 = Geo.pointAt(run.pts, (k + 1) * sp);
      const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180 / Math.PI, c = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
      if (others.some(o => Geo.nearestOnPolyline(o.s, c).d < o.r.width / 2 + (+o.r.sidewalk || 0) + 0.6)) continue;
      out.push({ x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2, rot: ang + (flip ? 180 : 0) });
    }
  }
  return out;
}
