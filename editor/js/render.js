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
  const railSamples = w => Geo.sample(w.points, w.corner, w.radius, false);
  const isOn = v => v !== undefined && v !== false && v !== 'no' && v !== '';
  const railBridge = w => isOn((w.props || {}).bridge);
  const railTunnel = w => isOn((w.props || {}).tunnel);
  // Переезды: пересечения осей ж/д и дорог без общего узла. Ж/д на мосту или в тоннеле переездов не даёт,
  // дорога на мосту или в тоннеле — тоже. half — полудлина настила вдоль ж/д, м.
  function railCrossings(doc) {
    const bb = s => { let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18; for (const p of s) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); } return [x0, y0, x1, y1]; };
    const roads = doc.roads.filter(r => !isOn((r.props || {}).bridge) && !isOn((r.props || {}).tunnel)).map(r => { const s = roadSamples(r); return { r, s, b: bb(s) }; });
    const out = [];
    for (const w of doc.railways || []) {
      if (railBridge(w) || railTunnel(w)) continue;
      const s = railSamples(w), b = bb(s);
      for (const q of roads) {
        if (q.b[0] > b[2] || q.b[2] < b[0] || q.b[1] > b[3] || q.b[3] < b[1]) continue;
        const tot = (+q.r.width || 4) + 2 * (+q.r.sidewalk || 0);
        for (const c of Geo.crossings(s, q.s))
          out.push({ railway: w.id, road: q.r.id, x: c.x, y: c.y, at: c.da, angle: c.ang, half: Math.min(tot * 2, tot / 2 / Math.sin(Math.max(0.25, c.ang)) + 0.6) });
      }
    }
    return out;
  }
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

  function layerG(name, st, inner) {
    return `<g class="layer layer-${name}${st.locked ? ' locked' : ''}">${inner}</g>`;
  }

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

  function terrainSvg(doc) {
    const items = doc.terrain.slice().sort((a, b) => (TERRAIN_KINDS[a.kind]?.order ?? 0) - (TERRAIN_KINDS[b.kind]?.order ?? 0));
    let s = '';
    for (const t of items) {
      const k = TERRAIN_KINDS[t.kind] || TERRAIN_KINDS.park;
      const pts = terrainSamples(t);
      if (pts.length < 2) continue;
      if (k.shape === 'line') {
        const d = pathD(pts), w = +t.width || 10;
        s += `<path d="${d}" fill="none" stroke="${k.stroke}" stroke-width="${f(w + 3)}" stroke-linecap="round" stroke-linejoin="round" data-id="${t.id}"/>`;
        s += `<path d="${d}" fill="none" stroke="${k.fill}" stroke-width="${f(w)}" stroke-linecap="round" stroke-linejoin="round" data-id="${t.id}"/>`;
      } else {
        const d = pathD(pts, true);
        s += `<path d="${d}" fill="${k.fill}" stroke="${k.stroke}" stroke-width="1.2" data-id="${t.id}"/>`;
        if (k.pattern) s += `<path d="${d}" fill="url(#pat-${k.pattern})" class="nohit"/>`;
      }
    }
    return s;
  }

  const arrowShape = 'M-2.3 -0.8L0.5 -0.8L0.5 -1.7L2.5 0L0.5 1.7L0.5 0.8L-2.3 0.8Z';

  function roadsSvg(doc) {
    const curb = [], walk = [], asph = [], mark = [], arrows = [];
    for (const r of doc.roads) {
      const s = roadSamples(r);
      if (s.length < 2) continue;
      const d = pathD(s), w = +r.width || 4, sw = +r.sidewalk || 0, tot = w + 2 * sw;
      const surf = (ROAD_SURFACES[r.surface] || ROAD_SURFACES.asphalt).color;
      if (sw > 0) {
        curb.push(`<path d="${d}" stroke="#aaa394" stroke-width="${f(tot + 0.9)}" data-id="${r.id}"/>`);
        walk.push(`<path d="${d}" stroke="#d8d3c8" stroke-width="${f(tot)}" data-id="${r.id}"/>`);
      } else {
        curb.push(`<path d="${d}" stroke="${shade(surf, -0.2)}" stroke-width="${f(w + 0.8)}" data-id="${r.id}"/>`);
      }
      asph.push(`<path d="${d}" stroke="${surf}" stroke-width="${f(w)}" data-id="${r.id}"/>`);

      const lanes = r.lanes | 0;
      if (lanes >= 2 && r.surface === 'asphalt') {
        const lw = w / lanes;
        for (let k = 1; k < lanes; k++) {
          const off = -w / 2 + k * lw;
          const center = r.direction === 'two-way' && k * 2 === lanes;
          if (center && lanes >= 4) {
            for (const o of [-0.25, 0.25]) mark.push(`<path d="${pathD(Geo.offset(s, off + o))}"/>`);
          } else if (center) {
            mark.push(`<path d="${pathD(Geo.offset(s, off))}"/>`);
          } else {
            mark.push(`<path d="${pathD(Geo.offset(s, off))}" stroke-dasharray="3 6"/>`);
          }
        }
      }
      if (r.direction !== 'two-way' && lanes >= 1) {
        const lw = w / lanes, k = Math.min(1.2, lw / 3.5);
        for (let i = 0; i < lanes; i++) {
          const ls = Geo.offset(s, -w / 2 + (i + 0.5) * lw);
          const L = Geo.length(ls);
          for (let dd = Math.min(20, L / 2); dd < L - 3; dd += 45) {
            const p = Geo.pointAt(ls, dd);
            const ang = p.ang * 180 / Math.PI + (r.direction === 'backward' ? 180 : 0);
            arrows.push(`<path d="${arrowShape}" transform="translate(${f(p.x)} ${f(p.y)}) rotate(${f(ang)}) scale(${f(k)})"/>`);
          }
        }
      }
    }
    return `<g fill="none" stroke-linejoin="round">${curb.join('')}${walk.join('')}${asph.join('')}</g>` +
      `<g class="nohit" fill="none" stroke="#f4f4f0" stroke-width="0.3" stroke-opacity=".85">${mark.join('')}</g>` +
      `<g class="nohit" fill="#f4f4f0" fill-opacity=".85">${arrows.join('')}</g>`;
  }

  // Ж/д: насыпь, шпалы, рельсы, опоры контактной сети. При отдалении шпалы и пары рельсов пропадают — остаётся по линии на путь.
  function railSvg(w, z, s) {
    const d = pathD(s), bed = railBed(w), offs = railOffsets(w), g = +w.gauge || 1.52, id = w.id;
    if (railTunnel(w))
      return `<path d="${d}" fill="none" stroke="#6f6a62" stroke-opacity=".45" stroke-width="${f(bed)}" stroke-dasharray="${f(bed)} ${f(bed * 0.6)}" data-id="${id}"/>` +
        offs.map(o => `<path d="${pathD(Geo.offset(s, o))}" fill="none" stroke="#4a4d52" stroke-opacity=".5" stroke-width="${f(Math.max(0.3, 1 / z))}" class="nohit"/>`).join('');
    let o = '';
    if (railBridge(w)) o += `<path d="${d}" fill="none" stroke="#5e6167" stroke-width="${f(bed + 1.6)}" data-id="${id}"/>`;
    o += `<path d="${d}" fill="none" stroke="#9a9487" stroke-width="${f(bed + 0.6)}" data-id="${id}"/>` +
      `<path d="${d}" fill="none" stroke="${railBridge(w) ? '#a9a59c' : '#b9b2a4'}" stroke-width="${f(bed)}" data-id="${id}"/>`;
    o += railTracksSvg(w, z, s, offs, g);
    if (w.electrified && z > 0.8) {
      const L = Geo.length(s), side = bed / 2 + 0.5, r = Math.max(0.25, 1.2 / z);
      for (let a = 10; a < L; a += 60) {
        const p = Geo.pointAt(s, a), nx = -Math.sin(p.ang), ny = Math.cos(p.ang);
        o += `<circle cx="${f(p.x - nx * side)}" cy="${f(p.y - ny * side)}" r="${f(r)}" fill="#4a4d52" class="nohit"/>`;
      }
    }
    return o;
  }
  function railTracksSvg(w, z, s, offs, g) {
    let o = '';
    for (const off of offs) {
      const t = Geo.offset(s, off);
      if (g * z < 2.5) { o += `<path d="${pathD(t)}" fill="none" stroke="#4f5358" stroke-width="${f(Math.max(g, 1.1 / z))}" class="nohit"/>`; continue; }
      if (z > 2.5) o += `<path d="${pathD(t)}" fill="none" stroke="#7b6450" stroke-width="${f(g + 1)}" stroke-dasharray="0.26 0.34" class="nohit"/>`;
      else o += `<path d="${pathD(t)}" fill="none" stroke="#8c7a68" stroke-opacity=".55" stroke-width="${f(g + 1)}" class="nohit"/>`;
      const rw = f(Math.max(0.14, 0.9 / z));
      for (const k of [-g / 2, g / 2]) o += `<path d="${pathD(Geo.offset(s, off + k))}" fill="none" stroke="#4a4d52" stroke-width="${rw}" class="nohit"/>`;
      if (w.electrified && z > 3) o += `<path d="${pathD(t)}" fill="none" stroke="#222" stroke-opacity=".45" stroke-width="${f(0.6 / z)}" class="nohit"/>`;
    }
    return o;
  }
  // Ж/д на земле — под дорогами; мосты и настилы переездов — поверх дорог
  function railwaysSvg(doc, z, over) {
    let o = '';
    for (const w of doc.railways || []) {
      if (railBridge(w) !== over) continue;
      const s = railSamples(w);
      if (s.length >= 2) o += railSvg(w, z, s);
    }
    if (over) for (const c of railCrossings(doc)) {
      const w = (doc.railways || []).find(x => x.id === c.railway), s = railSamples(w), part = Geo.slice(s, c.at - c.half, c.at + c.half);
      if (part.length < 2) continue;
      const offs = railOffsets(w), g = +w.gauge || 1.52, span = (offs[offs.length - 1] - offs[0]) + g + 1.2;
      o += `<path d="${pathD(part)}" fill="none" stroke="#8d8981" stroke-width="${f(span)}" class="nohit"/>` + railTracksSvg(w, Math.min(z, 2.5), part, offs, g);
    }
    return `<g stroke-linejoin="round">${o}</g>`;
  }

  function buildingsSvg(doc, z) {
    const sh = [], bd = [];
    for (const b of doc.buildings) {
      const e = effectiveBuilding(doc, b);
      const o = { x: e.height * 0.22, y: e.height * 0.32 };
      const w = e.width, d = e.depth;
      if (b.footprint) {
        // Сложный контур: тень = контур, сдвинутый контур и полосы по рёбрам (одинаковая ориентация — без дыр при nonzero)
        const c = Geo.outline(b.x, b.y, w, d, b.rot, b.footprint);
        const ccw = q => (Geo.signedArea(q) < 0 ? q.slice().reverse() : q);
        const parts = [ccw(c.map(p => ({ x: p.x + o.x, y: p.y + o.y })))];
        c.forEach((p, i) => { const q = c[(i + 1) % c.length]; parts.push(ccw([p, q, { x: q.x + o.x, y: q.y + o.y }, { x: p.x + o.x, y: p.y + o.y }])); });
        sh.push(`<path d="${parts.map(q => pathD(q, true)).join('')}"/>`);
        const local = b.footprint.map(p => ({ x: p.x * w, y: p.y * d }));
        const label = z > 1.3 ? `<text class="nohit blabel" x="0" y="0" transform="rotate(${f(-b.rot)})" font-size="${f(Math.max(2, Math.min(6, Math.min(w, d) * 0.3)))}" fill="${shade(e.color, -0.6)}">${e.floors}</text>` : '';
        bd.push(`<g transform="translate(${f(b.x)} ${f(b.y)}) rotate(${f(b.rot)})" data-id="${b.id}">` +
          `<path d="${pathD(local, true)}" fill="${e.color}" stroke="${shade(e.color, -0.35)}" stroke-width="0.5" stroke-linejoin="round"/>` + label + `</g>`);
        continue;
      }
      const c = Geo.rect(b.x, b.y, w, d, b.rot);
      sh.push(`<path d="${pathD(Geo.hull(c.concat(c.map(p => ({ x: p.x + o.x, y: p.y + o.y })))), true)}"/>`);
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
      bd.push(`<g transform="translate(${f(b.x)} ${f(b.y)}) rotate(${f(b.rot)})" data-id="${b.id}">` +
        `<rect x="${f(-w / 2)}" y="${f(-d / 2)}" width="${f(w)}" height="${f(d)}" fill="${e.color}" stroke="${stroke}" stroke-width="0.5"/>` +
        (roof ? `<path d="${roof}" fill="none" stroke="${stroke}" stroke-width="0.4" class="nohit"/>` : '') +
        `<path d="M${f(-w / 2)} ${f(-d / 2)}H${f(w / 2)}" stroke="${shade(e.color, -0.55)}" stroke-width="0.9" class="nohit"/>` +
        label + `</g>`);
    }
    return `<g class="nohit" fill="rgba(45,38,30,.16)">${sh.join('')}</g><g>${bd.join('')}</g>`;
  }

  // Объекты-ассеты: рисунок ассета 1:1 в метрах; мелкие при отдалении — точкой-маркером, чтобы их было видно и можно было выбрать
  function objectsSvg(doc, z) {
    let s = '';
    for (const o of doc.objects || []) {
      const a = effectiveAsset(o), r = a ? assetRadius(a) : 0.6;
      const tr = `translate(${f(o.x)} ${f(o.y)}) rotate(${f(o.rot)})`;
      if (!a) { s += `<g transform="${tr}" data-id="${o.id}"><circle r="${f(Math.max(0.8, 4 / z))}" fill="#e0402a"/><path d="M0 ${f(-Math.max(0.8, 4 / z))}V${f(-Math.max(2.4, 12 / z))}" stroke="#e0402a" stroke-width="${f(1.2 / z)}"/></g>`; continue; }
      const small = r * z < 3.5;
      s += `<g transform="${tr}" data-id="${o.id}">` + (small
        ? `<circle r="${f(3.5 / z)}" fill="#f0b429" stroke="#7a5200" stroke-width="${f(1 / z)}"/>`
        : assetSvg(a, f) + `<circle r="${f(Math.max(r, 4 / z))}" fill="transparent"/>`) + `</g>`;
    }
    return s;
  }

  function districtsSvg(doc, z, labels) {
    let fill = '', lines = '', text = '';
    for (const d of doc.districts) {
      const s = districtSamples(d);
      if (s.length < 3) continue;
      const p = pathD(s, true);
      fill += `<path d="${p}" fill="${d.color}" fill-opacity=".10" class="nohit"/>`;
      lines += `<path d="${p}" fill="none" stroke="${d.color}" stroke-width="${f(2 / z)}" stroke-dasharray="${f(10 / z)} ${f(5 / z)}" class="nohit"/>` +
        `<path d="${p}" fill="none" stroke="transparent" stroke-width="${f(12 / z)}" pointer-events="stroke" data-id="${d.id}"/>`;
      if (labels) {
        const c = Geo.centroid(s);
        text += `<text x="${f(c.x)}" y="${f(c.y)}" font-size="${f(17 / z)}" fill="${shade(d.color, -0.25)}" class="dlabel" data-id="${d.id}">${esc(d.name)}</text>`;
      }
    }
    return fill + lines + text;
  }

  function labelsSvg(doc, z, L) {
    let s = '', defsL = '';
    if (L.roads.visible) for (const r of doc.roads) {
      if (!r.name || r.width * z < 7) continue;
      let pts = roadSamples(r);
      if (pts.length < 2) continue;
      if (pts[pts.length - 1].x < pts[0].x) pts = pts.slice().reverse();
      const id = 'lp-' + r.id;
      defsL += `<path id="${id}" d="${pathD(pts)}"/>`;
      s += `<text class="rlabel" font-size="${f(Math.max(2.2, r.width * 0.42))}" dy="${f(Math.max(2.2, r.width * 0.42) * 0.35)}"><textPath href="#${id}" startOffset="50%" text-anchor="middle">${esc(r.name)}</textPath></text>`;
    }
    if (L.railways.visible) for (const w of doc.railways || []) {
      const bed = railBed(w);
      if (!w.name || bed * z < 7) continue;
      let pts = railSamples(w);
      if (pts.length < 2) continue;
      if (pts[pts.length - 1].x < pts[0].x) pts = pts.slice().reverse();
      const id = 'lp-' + w.id, fs = Math.max(1.8, bed * 0.3);
      defsL += `<path id="${id}" d="${pathD(pts)}"/>`;
      s += `<text class="wlabel" font-size="${f(fs)}" dy="${f(-bed / 2 - fs * 0.5)}"><textPath href="#${id}" startOffset="50%" text-anchor="middle">${esc(w.name)}</textPath></text>`;
    }
    if (L.terrain.visible) for (const t of doc.terrain) {
      if (!t.name) continue;
      const pts = terrainSamples(t);
      if (pts.length < 2) continue;
      const k = TERRAIN_KINDS[t.kind] || {};
      const c = k.shape === 'line' ? Geo.pointAt(pts, Geo.length(pts) / 2) : Geo.centroid(pts);
      const water = t.kind === 'lake' || t.kind === 'river';
      s += `<text class="tlabel" x="${f(c.x)}" y="${f(c.y)}" font-size="${f(12 / z)}" fill="${water ? '#2b6a99' : '#4d6b38'}">${esc(t.name)}</text>`;
    }
    return `<defs>${defsL}</defs><g class="nohit">${s}</g>`;
  }

  // Вся сцена (без сетки и оверлея)
  function scene(doc, ui, z) {
    const L = ui.layers;
    let s = '';
    if (L.terrain.visible) s += layerG('terrain', L.terrain, terrainSvg(doc));
    if (L.railways.visible) s += layerG('railways', L.railways, railwaysSvg(doc, z, false));
    if (L.roads.visible) s += layerG('roads', L.roads, roadsSvg(doc));
    if (L.railways.visible) s += layerG('railways', L.railways, railwaysSvg(doc, z, true));
    if (L.buildings.visible) s += layerG('buildings', L.buildings, buildingsSvg(doc, z));
    if (L.objects.visible) s += layerG('objects', L.objects, objectsSvg(doc, z));
    if (L.labels.visible) s += layerG('labels', { locked: true }, labelsSvg(doc, z, L));
    if (L.districts.visible) s += layerG('districts', L.districts, districtsSvg(doc, z, L.labels.visible));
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
      } else if (it.kind === 'railway') {
        const s = railSamples(ob);
        o.push(`<path d="${pathD(s)}" fill="none" stroke="${blue}" stroke-opacity=".3" stroke-width="${f(railBed(ob) + 6 / z)}" stroke-linejoin="round" class="nohit"/>`);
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
      } else if (dr.tool === 'rail') {
        const p = RAIL_PRESETS[ui.railPreset] || RAIL_PRESETS.main;
        const s = Geo.sample(pts, p.corner, p.radius, false);
        o.push(`<path d="${pathD(s)}" fill="none" stroke="#8a8378" stroke-opacity=".5" stroke-width="${f(railBed(p))}" stroke-linejoin="round" class="nohit"/>`);
        for (const off of railOffsets(p)) o.push(`<path d="${pathD(Geo.offset(s, off))}" fill="none" stroke="#3d4045" stroke-opacity=".7" stroke-width="${f(Math.max(p.gauge, 1 / z))}" class="nohit"/>`);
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

  return { defs, ground, grid, scene, overlay, roadSamples, railSamples, railCrossings, railBridge, railTunnel, terrainSamples, districtSamples, terrainClosed, shade, esc, pathD };
})();
