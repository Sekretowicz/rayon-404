'use strict';
// «Запечённый» экспорт для движка: готовая геометрия (без сплайнов/скруглений), граф дорог, эффективные параметры зданий.

function bakeForEngine(doc) {
  const P = p => [round2(p.x), round2(p.y)];
  const districts = doc.districts.map(d => ({ d, s: R.districtSamples(d) }));
  const districtOf = p => (districts.find(x => Geo.pointInPoly(p, x.s)) || {}).d;

  const roads = doc.roads.map(r => {
    const s = R.roadSamples(r);
    return {
      id: r.id, name: r.name, preset: r.preset, width: r.width, lanes: r.lanes, sidewalk: r.sidewalk,
      direction: r.direction, surface: r.surface, props: r.props,
      length: round2(Geo.length(s)),
      centerline: s.map(P),
      leftEdge: Geo.offset(s, -r.width / 2).map(P),
      rightEdge: Geo.offset(s, r.width / 2).map(P),
    };
  });

  return {
    format: 'citymap-baked', version: FORMAT_VERSION, generator: GENERATOR,
    meta: { name: doc.meta.name, width: doc.meta.width, height: doc.meta.height, crs: Object.assign({}, CRS) },
    propDefs: doc.propDefs || [],
    roads,
    roadGraph: buildRoadGraph(doc),
    // железные дороги: ось, оси путей, граф (стрелки — общие узлы), переезды через дороги
    railways: (doc.railways || []).map(w => {
      const s = R.railSamples(w);
      return {
        id: w.id, name: w.name, preset: w.preset, tracks: w.tracks, gauge: w.gauge, spacing: w.spacing, electrified: w.electrified,
        bed: round2(railBed(w)), level: R.railBridge(w) ? 'bridge' : R.railTunnel(w) ? 'tunnel' : 'ground', props: w.props,
        length: round2(Geo.length(s)),
        centerline: s.map(P),
        trackLines: railOffsets(w).map(o => Geo.offset(s, o).map(P)),
      };
    }),
    railGraph: buildRailGraph(doc),
    railCrossings: R.railCrossings(doc).map((c, i) => ({ id: 'x' + i, railway: c.railway, road: c.road, x: round2(c.x), y: round2(c.y),
      at: round2(c.at), angle: round2(c.angle * 180 / Math.PI), length: round2(2 * c.half) })),
    terrain: doc.terrain.map(t => {
      const s = R.terrainSamples(t), closed = R.terrainClosed(t);
      return {
        id: t.id, kind: t.kind, name: t.name, shape: closed ? 'polygon' : 'line', width: closed ? undefined : t.width,
        elevation: t.elevation ?? 0, props: t.props,
        [closed ? 'outline' : 'centerline']: s.map(P),
        area: closed ? round2(Geo.area(s)) : undefined,
        length: closed ? undefined : round2(Geo.length(s)),
      };
    }),
    buildingTypes: doc.buildingTypes,
    buildings: doc.buildings.map(b => {
      const e = effectiveBuilding(doc, b), dist = districtOf(b);
      return {
        id: b.id, typeId: b.typeId, typeName: e.typeName, x: b.x, y: b.y, rot: b.rot,
        width: e.width, depth: e.depth, floors: e.floors, floorHeight: e.floorHeight, height: e.height,
        roof: e.roof, color: e.color, overridden: Object.keys(b.overrides || {}),
        footprint: Geo.rect(b.x, b.y, e.width, e.depth, b.rot).map(P),
        ...(b.footprint ? { outline: Geo.outline(b.x, b.y, e.width, e.depth, b.rot, b.footprint).map(P) } : {}),
        district: dist ? dist.id : null, props: e.props,
      };
    }),
    // объекты-ассеты: как в исходнике (ассеты — библиотека движка), плюс район
    objects: (doc.objects || []).map(o => { const dist = districtOf(o); return { id: o.id, asset: o.asset, x: o.x, y: o.y, rot: o.rot, district: dist ? dist.id : null, props: o.props }; }),
    districts: districts.map(({ d, s }) => ({
      id: d.id, name: d.name, color: d.color, props: d.props,
      outline: s.map(P), area: round2(Geo.area(s)),
      buildings: doc.buildings.filter(b => Geo.pointInPoly(b, s)).map(b => b.id),
    })),
  };
}

// Граф: узлы — концы дорог и общие точки нескольких дорог (перекрёстки), рёбра — участки дорог между ними.
function buildRoadGraph(doc) {
  return buildLineGraph(doc.roads, r => ({ width: r.width, lanes: r.lanes,
    oneway: r.direction === 'two-way' ? null : r.direction })); // forward: from→to, backward: to→from
}

// Граф ж/д: узлы — концы и стрелки (общие точки нескольких ж/д); поля road/roads названы railway/railways
function buildRailGraph(doc) {
  const g = buildLineGraph(doc.railways || [], r => ({ tracks: r.tracks }));
  return {
    nodes: g.nodes.map(({ roads, ...n }) => ({ ...n, railways: roads })),
    edges: g.edges.map(({ road, ...e }) => ({ ...e, railway: road })),
  };
}

// Общий граф линий (дороги, ж/д): extra(r) — поля ребра от линии
function buildLineGraph(lines, extra) {
  const key = p => `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
  const uses = new Map();
  for (const r of lines) r.points.forEach((p, i) => {
    const k = key(p);
    const u = uses.get(k) || { p, roads: new Set(), end: false };
    u.roads.add(r.id);
    if (i === 0 || i === r.points.length - 1) u.end = true;
    uses.set(k, u);
  });
  const nodes = [], idOf = new Map();
  for (const [k, u] of uses) {
    if (u.end || u.roads.size > 1) {
      const id = 'n' + nodes.length;
      idOf.set(k, id);
      nodes.push({ id, x: round2(u.p.x), y: round2(u.p.y), roads: [...u.roads], junction: u.roads.size > 1 });
    }
  }
  const edges = [];
  for (const r of lines) {
    let start = 0;
    for (let i = 1; i < r.points.length; i++) {
      const k = key(r.points[i]);
      if (!idOf.has(k)) continue;
      const chain = r.points.slice(start, i + 1);
      const s = Geo.sample(chain, r.corner, r.radius, false);
      edges.push({
        id: 'e' + edges.length, road: r.id, from: idOf.get(key(r.points[start])), to: idOf.get(k),
        length: round2(Geo.length(s)), ...extra(r),
        points: s.map(p => [round2(p.x), round2(p.y)]),
      });
      start = i;
    }
  }
  return { nodes, edges };
}
