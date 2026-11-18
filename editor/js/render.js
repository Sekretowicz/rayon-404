'use strict';
// Отрисовка документа в SVG-строки. Состояние приходит параметрами — без глобальных зависимостей от редактора.
const R = (() => {
  const f = n => Math.round(n * 100) / 100;
  const pathD = (s, closed) => s.length ? 'M' + s.map(p => f(p.x) + ' ' + f(p.y)).join('L') + (closed ? 'Z' : '') : '';
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function shade(hex, k) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return '#777777';
    const n = parseInt(hex.slice(1), 16);
    const t = k < 0 ? 0 : 255, p = Math.abs(k);
    const c = v => Math.round((t - v) * p + v);
    const r = c(n >> 16), g = c((n >> 8) & 255), b = c(n & 255);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  const roadSamples = r => Geo.sample(r.points, r.corner, r.radius, false);
  const terrainClosed = t => (TERRAIN_KINDS[t.kind] || TERRAIN_KINDS.park).shape === 'polygon';
  const terrainSamples = t => Geo.sample(t.points, t.smooth ? 'spline' : 'sharp', 0, terrainClosed(t));
  const districtSamples = d => Geo.sample(d.points, d.smooth ? 'spline' : 'sharp', 0, true);

  const defs = `
    <pattern id="pat-forest" patternUnits="userSpaceOnUse" width="14" height="14">
      <circle cx="4" cy="4" r="3.2" fill="#6fa95b" opacity=".75"/><circle cx="11" cy="10" r="2.6" fill="#5f9a4d" opacity=".7"/>
    </pattern>
    <pattern id="pat-hill" patternUnits="userSpaceOnUse" width="10" height="10" patternTransform="rotate(35)">
      <line x1="0" y1="0" x2="0" y2="10" stroke="#bfae7a" stroke-width="1.2" opacity=".6"/>
    </pattern>`;

  function grid(meta, view) {
    const { zoom: z, tx, ty, vw, vh } = view;
    let step = meta.gridSize || 5;
    while (step * z < 8) step *= 2;
    const major = step * 5;
    const x0 = Math.max(0, Math.floor((-tx / z) / step) * step), x1 = Math.min(meta.width, (vw - tx) / z);
    const y0 = Math.max(0, Math.floor((-ty / z) / step) * step), y1 = Math.min(meta.height, (vh - ty) / z);
    let minor = '', maj = '';
    for (let x = x0; x <= x1; x += step) (Math.abs(x % major) < 1e-6 ? (maj += `M${f(x)} ${f(y0)}V${f(y1)}`) : (minor += `M${f(x)} ${f(y0)}V${f(y1)}`));
    for (let y = y0; y <= y1; y += step) (Math.abs(y % major) < 1e-6 ? (maj += `M${f(x0)} ${f(y)}H${f(x1)}`) : (minor += `M${f(x0)} ${f(y)}H${f(x1)}`));
    return `<path d="${minor}" stroke="#000" stroke-opacity=".05" stroke-width="${f(1 / z)}" fill="none"/>` +
           `<path d="${maj}" stroke="#000" stroke-opacity=".10" stroke-width="${f(1 / z)}" fill="none"/>`;
  }

  function ground(doc, ui, view) {
    const M = doc.meta;
    let s = `<rect x="0" y="0" width="${M.width}" height="${M.height}" fill="#eeeae1"/>`;
    if (ui.layers.grid.visible && view) s += grid(M, view);
    return s;
  }

  const arrowShape = 'M-2.3 -0.8L0.5 -0.8L0.5 -1.7L2.5 0L0.5 1.7L0.5 0.8L-2.3 0.8Z';

  // ---------- сцена по объектам ----------
  // Каждый объект карты рисуется независимо: item*() возвращают { box: [x0, y0, x1, y1], parts: { слот: svg } }.
  // Слот — группа <g> внутри слоя (порядок слотов = порядок рисования). Каждый элемент верхнего уровня в части
  // помечен data-id (можно выбрать мышью) или data-o (только рисунок) — по ним js/scene.js точечно меняет DOM
  // при правке одного объекта, не перерисовывая весь город.
  const TERRAIN_ORDERS = [...new Set(Object.values(TERRAIN_KINDS).map(k => k.order))].sort((a, b) => a - b);
  const SLOTS = [
    ...TERRAIN_ORDERS.map(o => ({ slot: 't' + o, layer: 'terrain' })),
    { slot: 'curb', layer: 'roads', attrs: 'fill="none" stroke-linejoin="round"' },
    { slot: 'walk', layer: 'roads', attrs: 'fill="none" stroke-linejoin="round"' },
    { slot: 'asph', layer: 'roads', attrs: 'fill="none" stroke-linejoin="round"' },
    { slot: 'mark', layer: 'roads', attrs: 'class="nohit" fill="none" stroke="#f4f4f0" stroke-width="0.3" stroke-opacity=".85"' },
    { slot: 'arrow', layer: 'roads', attrs: 'class="nohit" fill="#f4f4f0" fill-opacity=".85"' },
    { slot: 'bsh', layer: 'buildings', attrs: 'class="nohit" fill="rgba(45,38,30,.16)"' },
    { slot: 'bd', layer: 'buildings' },
    { slot: 'obj', layer: 'objects' },
    { slot: 'ldef', layer: 'labels', tag: 'defs' },
    { slot: 'ltxt', layer: 'labels', attrs: 'class="nohit"' },
    { slot: 'dfill', layer: 'districts' },
    { slot: 'dline', layer: 'districts' },
    { slot: 'dtext', layer: 'districts' },
  ];
  const LAYER_ORDER = ['terrain', 'roads', 'buildings', 'objects', 'labels', 'districts'];
  // Какие коллекции документа рисуются и в каком слое лежит сам объект
  const KINDS = [['terrain', 'terrain', 'terrain'], ['road', 'roads', 'roads'], ['building', 'buildings', 'buildings'],
    ['object', 'objects', 'objects'], ['district', 'districts', 'districts']];

  // Ступень масштаба: размеры, зависящие от зума (подписи, маркеры), считаются по ней, а не по точному зуму —
  // тогда при плавном зуме сцену не нужно пересобирать на каждом шаге колеса
  const OBJ_MIN_ZOOM = 0.35;        // дальше объекты-ассеты не рисуются (см. подсказку у слоя «Объекты»)
  const zoomStep = z => Math.pow(2, Math.round(Math.log2(Math.max(z, 1e-3)) * 2) / 2);

  const boxOf = (pts, pad = 0) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
    return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
  };

  // ctx: { doc, z, L (слои ui), labels (подписи видны) }
  function itemTerrain(t, ctx) {
    const k = TERRAIN_KINDS[t.kind] || TERRAIN_KINDS.park;
    const pts = terrainSamples(t);
    if (pts.length < 2) return null;
    let s = '', lab = '';
    if (k.shape === 'line') {
      const d = pathD(pts), w = +t.width || 10;
      s += `<path d="${d}" fill="none" stroke="${k.stroke}" stroke-width="${f(w + 3)}" stroke-linecap="round" stroke-linejoin="round" data-id="${t.id}"/>`;
      s += `<path d="${d}" fill="none" stroke="${k.fill}" stroke-width="${f(w)}" stroke-linecap="round" stroke-linejoin="round" data-id="${t.id}"/>`;
    } else {
      const d = pathD(pts, true);
      s += `<path d="${d}" fill="${k.fill}" stroke="${k.stroke}" stroke-width="1.2" data-id="${t.id}"/>`;
      if (k.pattern) s += `<path d="${d}" fill="url(#pat-${k.pattern})" class="nohit" data-o="${t.id}"/>`;
    }
    if (ctx.labels && t.name) {
      const c = k.shape === 'line' ? Geo.pointAt(pts, Geo.length(pts) / 2) : Geo.centroid(pts);
      const water = t.kind === 'lake' || t.kind === 'river';
      lab = `<text class="tlabel" x="${f(c.x)}" y="${f(c.y)}" font-size="${f(12 / ctx.z)}" fill="${water ? '#2b6a99' : '#4d6b38'}" data-o="${t.id}">${esc(t.name)}</text>`;
    }
    return { box: boxOf(pts, (k.shape === 'line' ? (+t.width || 10) / 2 + 2 : 1) + (lab ? 60 / ctx.z : 0)), parts: { ['t' + k.order]: s, ltxt: lab } };
  }

  function itemRoad(r, ctx) {
    const s = roadSamples(r);
    if (s.length < 2) return null;
    const id = r.id, d = pathD(s), w = +r.width || 4, sw = +r.sidewalk || 0, tot = w + 2 * sw;
    const surf = (ROAD_SURFACES[r.surface] || ROAD_SURFACES.asphalt).color;
    const P = { curb: '', walk: '', asph: '', mark: '', arrow: '', ldef: '', ltxt: '' };
    if (sw > 0) {
      P.curb = `<path d="${d}" stroke="#aaa394" stroke-width="${f(tot + 0.9)}" data-id="${id}"/>`;
      P.walk = `<path d="${d}" stroke="#d8d3c8" stroke-width="${f(tot)}" data-id="${id}"/>`;
    } else P.curb = `<path d="${d}" stroke="${shade(surf, -0.2)}" stroke-width="${f(w + 0.8)}" data-id="${id}"/>`;
    P.asph = `<path d="${d}" stroke="${surf}" stroke-width="${f(w)}" data-id="${id}"/>`;
    // Разметка и стрелки тоньше пикселя при сильном отдалении — не рисуем
    const lanes = r.lanes | 0, detail = ctx.z >= 0.5;
    if (detail && lanes >= 2 && r.surface === 'asphalt') {
      const lw = w / lanes;
      for (let k = 1; k < lanes; k++) {
        const off = -w / 2 + k * lw;
        const center = r.direction === 'two-way' && k * 2 === lanes;
        if (center && lanes >= 4) {
          for (const o of [-0.25, 0.25]) P.mark += `<path d="${pathD(Geo.offset(s, off + o))}" data-o="${id}"/>`;
        } else if (center) P.mark += `<path d="${pathD(Geo.offset(s, off))}" data-o="${id}"/>`;
        else P.mark += `<path d="${pathD(Geo.offset(s, off))}" stroke-dasharray="3 6" data-o="${id}"/>`;
      }
    }
    if (detail && r.direction !== 'two-way' && lanes >= 1) {
      const lw = w / lanes, k = Math.min(1.2, lw / 3.5);
      for (let i = 0; i < lanes; i++) {
        const ls = Geo.offset(s, -w / 2 + (i + 0.5) * lw);
        const L = Geo.length(ls);
        for (let dd = Math.min(20, L / 2); dd < L - 3; dd += 45) {
          const p = Geo.pointAt(ls, dd);
          const ang = p.ang * 180 / Math.PI + (r.direction === 'backward' ? 180 : 0);
          P.arrow += `<path d="${arrowShape}" transform="translate(${f(p.x)} ${f(p.y)}) rotate(${f(ang)}) scale(${f(k)})" data-o="${id}"/>`;
        }
      }
    }
    if (ctx.labels && r.name && r.width * ctx.z >= 7) {
      const pts = s[s.length - 1].x < s[0].x ? s.slice().reverse() : s, fs = Math.max(2.2, r.width * 0.42);
      P.ldef = `<path id="lp-${id}" d="${pathD(pts)}" data-o="${id}"/>`;
      P.ltxt = `<text class="rlabel" font-size="${f(fs)}" dy="${f(fs * 0.35)}" data-o="${id}"><textPath href="#lp-${id}" startOffset="50%" text-anchor="middle">${esc(r.name)}</textPath></text>`;
    }
    return { box: boxOf(s, tot / 2 + 1), parts: P };
  }

  function itemBuilding(b, ctx) {
    const e = effectiveBuilding(ctx.doc, b), z = ctx.z;
    const o = { x: e.height * 0.22, y: e.height * 0.32 };
    const w = e.width, d = e.depth;
    let sh, bd, c;
    if (b.footprint) {
      // Сложный контур: тень = контур, сдвинутый контур и полосы по рёбрам (одинаковая ориентация — без дыр при nonzero)
      c = Geo.outline(b.x, b.y, w, d, b.rot, b.footprint);
      const ccw = q => (Geo.signedArea(q) < 0 ? q.slice().reverse() : q);
      const parts = [ccw(c.map(p => ({ x: p.x + o.x, y: p.y + o.y })))];
      c.forEach((p, i) => { const q = c[(i + 1) % c.length]; parts.push(ccw([p, q, { x: q.x + o.x, y: q.y + o.y }, { x: p.x + o.x, y: p.y + o.y }])); });
      sh = `<path d="${parts.map(q => pathD(q, true)).join('')}" data-o="${b.id}"/>`;
      const local = b.footprint.map(p => ({ x: p.x * w, y: p.y * d }));
      const label = z > 1.3 ? `<text class="nohit blabel" x="0" y="0" transform="rotate(${f(-b.rot)})" font-size="${f(Math.max(2, Math.min(6, Math.min(w, d) * 0.3)))}" fill="${shade(e.color, -0.6)}">${e.floors}</text>` : '';
      bd = `<g transform="translate(${f(b.x)} ${f(b.y)}) rotate(${f(b.rot)})" data-id="${b.id}">` +
        `<path d="${pathD(local, true)}" fill="${e.color}" stroke="${shade(e.color, -0.35)}" stroke-width="0.5" stroke-linejoin="round"/>` + label + `</g>`;
    } else {
      c = Geo.rect(b.x, b.y, w, d, b.rot);
      sh = `<path d="${pathD(Geo.hull(c.concat(c.map(p => ({ x: p.x + o.x, y: p.y + o.y })))), true)}" data-o="${b.id}"/>`;
      let roof = '';
      const long = w >= d, half = (long ? d : w) / 2;
      if (e.roof === 'pitched') {
        roof = long ? `M${f(-w / 2)} 0H${f(w / 2)}` : `M0 ${f(-d / 2)}V${f(d / 2)}`;
      } else if (e.roof === 'hip') {
        roof = long
          ? `M${f(-w / 2 + half)} 0H${f(w / 2 - half)}M${f(-w / 2)} ${f(-d / 2)}L${f(-w / 2 + half)} 0L${f(-w / 2)} ${f(d / 2)}M${f(w / 2)} ${f(-d / 2)}L${f(w / 2 - half)} 0L${f(w / 2)} ${f(d / 2)}`
          : `M0 ${f(-d / 2 + half)}V${f(d / 2 - half)}M${f(-w / 2)} ${f(-d / 2)}L0 ${f(-d / 2 + half)}L${f(w / 2)} ${f(-d / 2)}M${f(-w / 2)} ${f(d / 2)}L0 ${f(d / 2 - half)}L${f(w / 2)} ${f(d / 2)}`;
      }
      const stroke = shade(e.color, -0.35);
      const label = z > 1.3 ? `<text class="nohit blabel" x="0" y="0" transform="rotate(${f(-b.rot)})" font-size="${f(Math.max(2, Math.min(6, Math.min(w, d) * 0.45)))}" fill="${shade(e.color, -0.6)}">${e.floors}</text>` : '';
      bd = `<g transform="translate(${f(b.x)} ${f(b.y)}) rotate(${f(b.rot)})" data-id="${b.id}">` +
        `<rect x="${f(-w / 2)}" y="${f(-d / 2)}" width="${f(w)}" height="${f(d)}" fill="${e.color}" stroke="${stroke}" stroke-width="0.5"/>` +
        (z >= 0.5 && roof ? `<path d="${roof}" fill="none" stroke="${stroke}" stroke-width="0.4" class="nohit"/>` : '') +
        (z >= 0.5 ? `<path d="M${f(-w / 2)} ${f(-d / 2)}H${f(w / 2)}" stroke="${shade(e.color, -0.55)}" stroke-width="0.9" class="nohit"/>` : '') +
        label + `</g>`;
    }
    const bx = boxOf(c, 1);
    bx[2] += Math.max(0, o.x); bx[3] += Math.max(0, o.y);
    return { box: bx, parts: { bsh: sh, bd } };
  }

  // Объекты-ассеты: рисунок ассета 1:1 в метрах; мелкие при отдалении — точкой-маркером, чтобы их было видно и можно было выбрать
  function itemObject(o, ctx) {
    const z = ctx.z, a = effectiveAsset(o), r = a ? assetRadius(a) : 0.6;
    const tr = `translate(${f(o.x)} ${f(o.y)}) rotate(${f(o.rot)})`;
    const R0 = Math.max(r, 12 / z) + 1, box = [o.x - R0, o.y - R0, o.x + R0, o.y + R0];
    if (z < OBJ_MIN_ZOOM) return { box, parts: { obj: '' } };     // вся карта: тысячи точек — только каша, не рисуем
    let s;
    if (!a) s = `<g transform="${tr}" data-id="${o.id}"><circle r="${f(Math.max(0.8, 4 / z))}" fill="#e0402a"/><path d="M0 ${f(-Math.max(0.8, 4 / z))}V${f(-Math.max(2.4, 12 / z))}" stroke="#e0402a" stroke-width="${f(1.2 / z)}"/></g>`;
    else s = `<g transform="${tr}" data-id="${o.id}">` + (r * z < 3.5
      ? `<circle r="${f(3.5 / z)}" fill="#f0b429" stroke="#7a5200" stroke-width="${f(1 / z)}"/>`
      : assetSvg(a, f) + `<circle r="${f(Math.max(r, 4 / z))}" fill="transparent"/>`) + `</g>`;
    return { box, parts: { obj: s } };
  }

  function itemDistrict(d, ctx) {
    const s = districtSamples(d), z = ctx.z;
    if (s.length < 3) return null;
    const p = pathD(s, true);
    let text = '';
    if (ctx.labels) {
      const c = Geo.centroid(s);
      text = `<text x="${f(c.x)}" y="${f(c.y)}" font-size="${f(17 / z)}" fill="${shade(d.color, -0.25)}" class="dlabel" data-id="${d.id}">${esc(d.name)}</text>`;
    }
    return {
      box: boxOf(s, 6 / z + (text ? 150 / z : 0)),
      parts: {
        dfill: `<path d="${p}" fill="${d.color}" fill-opacity=".10" class="nohit" data-o="${d.id}"/>`,
        dline: `<path d="${p}" fill="none" stroke="${d.color}" stroke-width="${f(2 / z)}" stroke-dasharray="${f(10 / z)} ${f(5 / z)}" class="nohit" data-o="${d.id}"/>` +
          `<path d="${p}" fill="none" stroke="transparent" stroke-width="${f(12 / z)}" pointer-events="stroke" data-id="${d.id}"/>`,
        dtext: text,
      },
    };
  }

  const ITEM = { terrain: itemTerrain, road: itemRoad, building: itemBuilding, object: itemObject, district: itemDistrict };
  // Рисуется ли коллекция kind и видны ли подписи при данных слоях
  const kindVisible = (L, kind) => { const k = KINDS.find(q => q[0] === kind); return !!(k && L[k[2]].visible); };
  const labelsOn = (L, kind) => L.labels.visible && (kind === 'road' || kind === 'terrain' || kind === 'district');
  function item(kind, obj, doc, L, z) {
    return ITEM[kind](obj, { doc, z, labels: labelsOn(L, kind) });
  }
  const slotOpen = S => `<${S.tag || 'g'} data-slot="${S.slot}"${S.attrs ? ' ' + S.attrs : ''}>`;
  const slotClose = S => `</${S.tag || 'g'}>`;

  // Вся сцена одной строкой (экспорт в SVG): те же части, без отсечения
  function scene(doc, ui, z) {
    const L = ui.layers, acc = {};
    for (const S of SLOTS) acc[S.slot] = [];
    for (const [kind, key] of KINDS) {
      if (!kindVisible(L, kind)) continue;
      for (const o of doc[key] || []) {
        const it = item(kind, o, doc, L, z);
        if (it) for (const k in it.parts) if (it.parts[k]) acc[k].push(it.parts[k]);
      }
    }
    let s = '';
    for (const lay of LAYER_ORDER) {
      if (!L[lay].visible) continue;
      s += `<g class="layer layer-${lay}${L[lay].locked || lay === 'labels' ? ' locked' : ''}">`;
      for (const S of SLOTS) if (S.layer === lay) s += slotOpen(S) + acc[S.slot].join('') + slotClose(S);
      s += '</g>';
    }
    const M = doc.meta;
    s += `<rect x="0" y="0" width="${M.width}" height="${M.height}" fill="none" stroke="#7b8190" stroke-width="${f(1.5 / z)}" class="nohit"/>`;
    return s;
  }

  // Оверлей: выделение, ручки, предпросмотр рисования
  function overlay(A) {
    const { doc, ui } = A, z = ui.zoom, o = [];
    const hr = f(5 / z), sw = f(1.5 / z), blue = '#2f7cf6';
    for (const id of A.sel) {
      const it = A.find(id);
      if (!it) continue;
      const ob = it.obj;
      if (it.kind === 'road') {
        const s = roadSamples(ob);
        o.push(`<path d="${pathD(s)}" fill="none" stroke="${blue}" stroke-opacity=".3" stroke-width="${f(+ob.width + 2 * (+ob.sidewalk || 0) + 6 / z)}" stroke-linejoin="round" class="nohit"/>`);
        o.push(`<path d="${pathD(s)}" fill="none" stroke="${blue}" stroke-width="${sw}" class="nohit"/>`);
      } else if (it.kind === 'terrain' || it.kind === 'district') {
        const closed = it.kind === 'district' || terrainClosed(ob);
        const s = it.kind === 'district' ? districtSamples(ob) : terrainSamples(ob);
        o.push(`<path d="${pathD(s, closed)}" fill="${blue}" fill-opacity=".06" stroke="${blue}" stroke-width="${f(2 / z)}" class="nohit"/>`);
      } else if (it.kind === 'underlay') {
        const c = underlayCorners(ob);
        o.push(`<path d="${pathD(c, true)}" fill="${blue}" fill-opacity=".05" stroke="${blue}" stroke-width="${f(2.5 / z)}" class="nohit"/>`);
        c.forEach(p => o.push(`<rect x="${f(p.x - 3 / z)}" y="${f(p.y - 3 / z)}" width="${f(6 / z)}" height="${f(6 / z)}" fill="${blue}" class="nohit"/>`));
      } else if (it.kind === 'building') {
        const e = effectiveBuilding(doc, ob);
        o.push(`<path d="${pathD(Geo.rect(ob.x, ob.y, e.width + 2 / z, e.depth + 2 / z, ob.rot), true)}" fill="none" stroke="${blue}" stroke-width="${f(2 / z)}" class="nohit"/>`);
      } else if (it.kind === 'object') {
        const r = Math.max(assetRadius(effectiveAsset(ob)), 4 / z) + 3 / z;
        o.push(`<circle cx="${f(ob.x)}" cy="${f(ob.y)}" r="${f(r)}" fill="none" stroke="${blue}" stroke-width="${f(2 / z)}" class="nohit"/>`);
      }
    }
    if (A.sel.length === 1) {
      const it = A.find(A.sel[0]);
      if (it && it.obj.points) {
        const closed = it.kind === 'district' || (it.kind === 'terrain' && terrainClosed(it.obj));
        o.push(`<path d="${pathD(it.obj.points, closed)}" fill="none" stroke="${blue}" stroke-width="${f(1 / z)}" stroke-dasharray="${f(4 / z)} ${f(3 / z)}" class="nohit"/>`);
        if (it.kind === 'road' && it.obj.direction !== 'two-way') {
          const s = roadSamples(it.obj), p = Geo.pointAt(s, Geo.length(s) / 2);
          const ang = p.ang * 180 / Math.PI + (it.obj.direction === 'backward' ? 180 : 0);
          o.push(`<path d="${arrowShape}" fill="${blue}" class="nohit" transform="translate(${f(p.x)} ${f(p.y)}) rotate(${f(ang)}) scale(${f(3 / z)})"/>`);
        }
        it.obj.points.forEach((p, i) => {
          const act = A.activeNode === i;
          const first = i === 0;
          o.push(`<circle class="handle" data-handle="${i}" cx="${f(p.x)}" cy="${f(p.y)}" r="${act ? f(6.5 / z) : hr}" fill="${act ? '#ff5a4f' : (first ? '#cfe0ff' : '#fff')}" stroke="${blue}" stroke-width="${sw}"/>`);
        });
      } else if (it && (it.kind === 'building' || it.kind === 'object')) {
        const b = it.obj, a = (b.rot - 90) * Math.PI / 180;
        const dd = (it.kind === 'building' ? effectiveBuilding(doc, b).depth / 2 : Math.max(assetRadius(effectiveAsset(b)), 4 / z)) + 14 / z;
        const hx = b.x + Math.cos(a) * dd, hy = b.y + Math.sin(a) * dd;
        o.push(`<line x1="${f(b.x)}" y1="${f(b.y)}" x2="${f(hx)}" y2="${f(hy)}" stroke="${blue}" stroke-width="${f(1 / z)}" class="nohit"/>`);
        o.push(`<circle class="handle rot" data-handle="rot" cx="${f(hx)}" cy="${f(hy)}" r="${hr}" fill="#fff" stroke="${blue}" stroke-width="${sw}"/>`);
      }
    }
    // Рисование
    const dr = A.drawing;
    if (dr) {
      const pts = dr.points.concat(A.preview ? [A.preview] : []);
      if (dr.tool === 'road') {
        const p = ROAD_PRESETS[ui.roadPreset] || ROAD_PRESETS.street;
        const s = Geo.sample(pts, p.corner, p.radius, false);
        o.push(`<path d="${pathD(s)}" fill="none" stroke="#5b5f66" stroke-opacity=".45" stroke-width="${p.width + 2 * p.sidewalk}" stroke-linejoin="round" class="nohit"/>`);
      } else if (dr.isLine) {
        o.push(`<path d="${pathD(Geo.sample(pts, 'spline', 0, false))}" fill="none" stroke="#5f9fca" stroke-opacity=".5" stroke-width="30" stroke-linecap="round" class="nohit"/>`);
      } else {
        const col = dr.tool === 'district' ? ui.districtColor : (TERRAIN_KINDS[ui.terrainKind] || {}).fill;
        o.push(`<path d="${pathD(pts, true)}" fill="${col}" fill-opacity=".35" stroke="none" class="nohit"/>`);
      }
      o.push(`<path d="${pathD(pts)}" fill="none" stroke="${blue}" stroke-width="${sw}" class="nohit"/>`);
      dr.points.forEach((p, i) => o.push(`<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f((i === 0 && !dr.isLine ? 6 : 4) / z)}" fill="#fff" stroke="${blue}" stroke-width="${sw}" class="nohit"/>`));
    }
    if (A.ghost && A.ghost.asset) {
      const g = A.ghost, a = ObjLib.get(g.asset), r = a ? assetRadius(a) : 1;
      o.push(`<g transform="translate(${f(g.x)} ${f(g.y)}) rotate(${f(g.rot)})" class="nohit" opacity=".7">` + (a ? assetSvg(a, f) : '') +
        `<circle r="${f(Math.max(r, 4 / z))}" fill="none" stroke="${blue}" stroke-width="${sw}"/>` +
        `<path d="M0 0V${f(-Math.max(r, 4 / z) - 8 / z)}" stroke="${blue}" stroke-width="${f(1.5 / z)}"/></g>`);
    } else if (A.ghost) {
      const g = A.ghost, e = g.type;
      o.push(`<g transform="translate(${f(g.x)} ${f(g.y)}) rotate(${f(g.rot)})" class="nohit" opacity=".6">` +
        `<rect x="${f(-e.width / 2)}" y="${f(-e.depth / 2)}" width="${e.width}" height="${e.depth}" fill="${e.color}" stroke="${blue}" stroke-width="${sw}"/>` +
        `<path d="M${f(-e.width / 2)} ${f(-e.depth / 2)}H${f(e.width / 2)}" stroke="${blue}" stroke-width="${f(3 / z)}"/></g>`);
    }
    // Калибровка масштаба подложки: отрезок между двумя точками
    if (A.calib) {
      const pts = A.calib.pts.concat(A.calib.cursor ? [A.calib.cursor] : []);
      const orange = '#ff7a1a';
      if (pts.length === 2) {
        const [a, b] = pts, m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        o.push(`<line x1="${f(a.x)}" y1="${f(a.y)}" x2="${f(b.x)}" y2="${f(b.y)}" stroke="${orange}" stroke-width="${f(2.5 / z)}" class="nohit"/>`);
        o.push(`<text x="${f(m.x)}" y="${f(m.y - 12 / z)}" font-size="${f(13 / z)}" fill="${orange}" class="nohit calib">${Geo.dist(a, b).toFixed(1)} м</text>`);
      }
      pts.forEach(p => o.push(`<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(5 / z)}" fill="#fff" stroke="${orange}" stroke-width="${f(2.5 / z)}" class="nohit"/>`));
    }
    if (A.snapHint) {
      const h = A.snapHint;
      o.push(`<circle cx="${f(h.x)}" cy="${f(h.y)}" r="${f(9 / z)}" fill="none" stroke="#ff9a1f" stroke-width="${f(2.5 / z)}" class="nohit"/>`);
    }
    if (A.marquee) {
      const { a, b } = A.marquee;
      o.push(`<rect x="${f(Math.min(a.x, b.x))}" y="${f(Math.min(a.y, b.y))}" width="${f(Math.abs(a.x - b.x))}" height="${f(Math.abs(a.y - b.y))}" fill="${blue}" fill-opacity=".08" stroke="${blue}" stroke-width="${f(1 / z)}" class="nohit"/>`);
    }
    return o.join('');
  }

  return { defs, ground, grid, scene, overlay, OBJ_MIN_ZOOM, SLOTS, LAYER_ORDER, KINDS, item, kindVisible, zoomStep, slotOpen, slotClose, roadSamples, terrainSamples, districtSamples, terrainClosed, shade, esc, pathD };
})();
