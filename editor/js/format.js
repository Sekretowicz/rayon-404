'use strict';
// Миграции и валидация формата CityMap. Структурные правила повторяют spec/citymap.schema.json,
// плюс то, что схема выразить не может: уникальность id, ссылки typeId, соответствие props объявлениям propDefs.

const ID_RE = /^[A-Za-z0-9_.-]{1,64}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const ENUMS = {
  direction: ['two-way', 'forward', 'backward'],
  surface: ['asphalt', 'paving', 'dirt'],
  corner: ['sharp', 'fillet', 'spline'],
  terrainKind: ['plaza', 'sand', 'hill', 'park', 'forest', 'lake', 'river'],
  roof: ['flat', 'pitched', 'hip'],
  baySide: ['front', 'back', 'left', 'right'],
  propEntity: ['road', 'terrain', 'buildingType', 'building', 'district', 'object'],
  propType: ['string', 'int', 'number', 'bool', 'enum'],
};
const LINE_KINDS = ['river'];
const KEYS = {
  root: ['format', 'version', 'meta', 'propDefs', 'buildingTypes', 'roads', 'terrain', 'buildings', 'districts', 'objects'],
  meta: ['name', 'width', 'height', 'gridSize', 'crs', 'underlays'],
  underlay: ['id', 'name', 'src', 'widthPx', 'heightPx', 'x', 'y', 'metersPerPixel', 'rotation', 'opacity', 'visible', 'locked'],
  propDef: ['entity', 'key', 'type', 'values', 'default', 'description'],
  buildingType: ['id', 'name', 'width', 'depth', 'floors', 'floorHeight', 'color', 'roof', 'asset', 'props'],
  asset: ['model', 'material', 'icon'],
  building: ['id', 'typeId', 'x', 'y', 'rot', 'overrides', 'footprint', 'bays', 'props'],
  overrides: ['width', 'depth', 'floors', 'floorHeight', 'color', 'roof'],
  road: ['id', 'name', 'preset', 'width', 'lanes', 'sidewalk', 'direction', 'surface', 'corner', 'radius', 'points', 'props'],
  terrain: ['id', 'kind', 'name', 'smooth', 'width', 'elevation', 'points', 'props'],
  district: ['id', 'name', 'color', 'smooth', 'points', 'props'],
  object: ['id', 'asset', 'x', 'y', 'rot', 'props'],
  point: ['x', 'y', 'r'],
  bay: ['side', 'offset', 'width', 'depth', 'props'],
};

// ---------- миграции ----------
const MIGRATIONS = {
  // v1 → v2: явная система координат, подложки, объявления props
  1: d => {
    d.meta = d.meta || {};
    d.meta.crs = Object.assign({}, CRS);
    d.meta.underlays = d.meta.underlays || [];
    d.propDefs = d.propDefs || [];
    return 'v1 → v2: добавлены meta.crs, meta.underlays, propDefs';
  },
};

function migrateDoc(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Файл не содержит объект JSON');
  if (raw.format === 'citymap-baked') throw new Error('Это экспорт для движка — откройте исходный .citymap.json');
  if (raw.format !== undefined && raw.format !== 'citymap') throw new Error(`Неизвестный формат «${raw.format}»`);
  const d = JSON.parse(JSON.stringify(raw));
  let v = Number.isInteger(d.version) ? d.version : 1;
  if (v > FORMAT_VERSION) throw new Error(`Карта создана более новой версией формата (v${v}); редактор понимает до v${FORMAT_VERSION}`);
  const notes = [];
  while (v < FORMAT_VERSION) { notes.push(MIGRATIONS[v](d)); v++; }
  d.format = 'citymap'; d.version = FORMAT_VERSION;

  // Мягкое приведение: недостающие контейнеры и поля по умолчанию
  const base = newDoc();
  d.meta = Object.assign({}, base.meta, d.meta);
  if (!Array.isArray(d.meta.underlays)) d.meta.underlays = [];
  if (!Array.isArray(d.propDefs)) d.propDefs = [];
  for (const k of ['buildingTypes', 'roads', 'terrain', 'buildings', 'districts', 'objects']) if (!Array.isArray(d[k])) d[k] = [];
  for (const c of [d.roads, d.terrain, d.districts, d.buildingTypes, d.buildings, d.objects]) for (const o of c) if (!o.props || typeof o.props !== 'object') o.props = {};
  for (const b of d.buildings) {
    if (!b.overrides || typeof b.overrides !== 'object') b.overrides = {};
    if (typeof b.rot === 'number') b.rot = normRot(b.rot);
    if (typeof b.overrides.floors === 'number') b.overrides.floors = Math.max(1, Math.round(b.overrides.floors));
  }
  for (const o of d.objects) if (typeof o.rot === 'number') o.rot = normRot(o.rot);
  for (const t of d.buildingTypes) if (typeof t.floors === 'number') t.floors = Math.max(1, Math.round(t.floors));
  for (const t of d.terrain) if (!LINE_KINDS.includes(t.kind)) delete t.width;
  return { doc: d, notes };
}

// ---------- валидация ----------
function validateDoc(d) {
  const out = [];
  const err = (path, msg) => out.push({ level: 'error', path, msg });
  const warn = (path, msg) => out.push({ level: 'warn', path, msg });
  const isNum = v => typeof v === 'number' && Number.isFinite(v);
  const num = (o, k, path, { min, gt, int, optional } = {}) => {
    const v = o[k];
    if (v === undefined) { if (!optional) err(`${path}.${k}`, 'обязательное поле'); return; }
    if (!isNum(v)) return err(`${path}.${k}`, 'должно быть числом');
    if (int && !Number.isInteger(v)) err(`${path}.${k}`, 'должно быть целым');
    if (min !== undefined && v < min) err(`${path}.${k}`, `должно быть ≥ ${min}`);
    if (gt !== undefined && v <= gt) err(`${path}.${k}`, `должно быть > ${gt}`);
  };
  const str = (o, k, path, optional) => { if (o[k] === undefined ? !optional : typeof o[k] !== 'string') err(`${path}.${k}`, 'должно быть строкой'); };
  const bool = (o, k, path, optional) => { if (o[k] === undefined ? !optional : typeof o[k] !== 'boolean') err(`${path}.${k}`, 'должно быть true/false'); };
  const oneOf = (o, k, list, path) => { if (!list.includes(o[k])) err(`${path}.${k}`, `допустимо: ${list.join(', ')}`); };
  const color = (o, k, path) => { if (!COLOR_RE.test(o[k] || '')) err(`${path}.${k}`, 'цвет в виде #rrggbb'); };
  const keys = (o, allowed, path) => { for (const k of Object.keys(o)) if (!allowed.includes(k)) err(`${path}.${k}`, 'неизвестное поле (свои данные кладите в props)'); };
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

  if (!isObj(d)) { err('$', 'документ должен быть объектом'); return out; }
  if (d.format !== 'citymap') err('$.format', 'должно быть "citymap"');
  if (d.version !== FORMAT_VERSION) err('$.version', `должно быть ${FORMAT_VERSION}`);
  keys(d, KEYS.root, '$');

  const ids = new Map();
  const idCheck = (o, path) => {
    if (typeof o.id !== 'string' || !ID_RE.test(o.id)) return err(`${path}.id`, 'id: 1–64 символа A–Z a–z 0–9 _ . -');
    if (ids.has(o.id)) err(`${path}.id`, `id «${o.id}» уже занят (${ids.get(o.id)})`);
    else ids.set(o.id, path);
  };
  const points = (o, path, min) => {
    if (!Array.isArray(o.points)) return err(`${path}.points`, 'должен быть массив точек');
    if (o.points.length < min) err(`${path}.points`, `нужно минимум ${min} точки`);
    o.points.forEach((p, i) => {
      const pp = `${path}.points[${i}]`;
      if (!isObj(p)) return err(pp, 'точка должна быть объектом {x, y}');
      keys(p, KEYS.point, pp);
      num(p, 'x', pp); num(p, 'y', pp); num(p, 'r', pp, { min: 0, optional: true });
    });
  };
  const propDefs = Array.isArray(d.propDefs) ? d.propDefs : [];
  const props = (o, path, entity) => {
    if (!isObj(o.props)) return err(`${path}.props`, 'должен быть объект');
    for (const [k, v] of Object.entries(o.props)) {
      if (!k.length || k.length > 64) err(`${path}.props`, `ключ «${k}»: длина 1–64`);
      if (!['string', 'number', 'boolean'].includes(typeof v)) { err(`${path}.props.${k}`, 'значение должно быть строкой, числом или true/false'); continue; }
      const def = propDefs.find(p => p.key === k && (p.entity === entity || (entity === 'building' && p.entity === 'buildingType')));
      if (!def) continue;
      const bad = { string: typeof v !== 'string', int: !Number.isInteger(v), number: typeof v !== 'number', bool: typeof v !== 'boolean',
        enum: !(def.values || []).includes(v) }[def.type];
      if (bad) warn(`${path}.props.${k}`, `по propDefs ожидается ${def.type}${def.type === 'enum' ? ' (' + (def.values || []).join(', ') + ')' : ''}`);
    }
  };

  const m = d.meta;
  if (!isObj(m)) err('$.meta', 'обязательный объект');
  else {
    keys(m, KEYS.meta, '$.meta');
    str(m, 'name', '$.meta');
    num(m, 'width', '$.meta', { gt: 0 }); num(m, 'height', '$.meta', { gt: 0 }); num(m, 'gridSize', '$.meta', { gt: 0 });
    if (!isObj(m.crs) || Object.keys(CRS).some(k => m.crs[k] !== CRS[k]) || Object.keys(m.crs).length !== 4)
      err('$.meta.crs', `должно быть ${JSON.stringify(CRS)}`);
    if (m.underlays !== undefined) {
      if (!Array.isArray(m.underlays)) err('$.meta.underlays', 'должен быть массив');
      else m.underlays.forEach((u, i) => {
        const p = `$.meta.underlays[${i}]`;
        if (!isObj(u)) return err(p, 'должен быть объект');
        keys(u, KEYS.underlay, p); idCheck(u, p);
        str(u, 'src', p); str(u, 'name', p, true);
        num(u, 'widthPx', p, { min: 1, int: true }); num(u, 'heightPx', p, { min: 1, int: true });
        num(u, 'x', p); num(u, 'y', p); num(u, 'metersPerPixel', p, { gt: 0 });
        num(u, 'rotation', p, { optional: true });
        num(u, 'opacity', p, { min: 0, optional: true }); if (u.opacity > 1) err(`${p}.opacity`, 'должно быть ≤ 1');
        bool(u, 'visible', p, true); bool(u, 'locked', p, true);
      });
    }
  }

  propDefs.forEach((pd, i) => {
    const p = `$.propDefs[${i}]`;
    if (!isObj(pd)) return err(p, 'должен быть объект');
    keys(pd, KEYS.propDef, p);
    oneOf(pd, 'entity', ENUMS.propEntity, p); oneOf(pd, 'type', ENUMS.propType, p);
    if (typeof pd.key !== 'string' || !pd.key) err(`${p}.key`, 'обязательная строка');
    if (pd.type === 'enum' && !(Array.isArray(pd.values) && pd.values.length)) err(`${p}.values`, 'для enum нужен непустой список');
  });

  const typeIds = new Set();
  (d.buildingTypes || []).forEach((t, i) => {
    const p = `$.buildingTypes[${i}]`;
    if (!isObj(t)) return err(p, 'должен быть объект');
    keys(t, KEYS.buildingType, p); idCheck(t, p); typeIds.add(t.id);
    str(t, 'name', p);
    num(t, 'width', p, { gt: 0 }); num(t, 'depth', p, { gt: 0 }); num(t, 'floors', p, { min: 1, int: true }); num(t, 'floorHeight', p, { gt: 0 });
    color(t, 'color', p); oneOf(t, 'roof', ENUMS.roof, p);
    if (t.asset !== undefined) {
      if (!isObj(t.asset)) err(`${p}.asset`, 'должен быть объект');
      else { keys(t.asset, KEYS.asset, `${p}.asset`); for (const k of KEYS.asset) str(t.asset, k, `${p}.asset`, true); }
    }
    props(t, p, 'buildingType');
  });

  (d.roads || []).forEach((r, i) => {
    const p = `$.roads[${i}]`;
    if (!isObj(r)) return err(p, 'должен быть объект');
    keys(r, KEYS.road, p); idCheck(r, p);
    str(r, 'name', p); str(r, 'preset', p);
    num(r, 'width', p, { gt: 0 }); num(r, 'lanes', p, { min: 0, int: true }); num(r, 'sidewalk', p, { min: 0 }); num(r, 'radius', p, { min: 0 });
    oneOf(r, 'direction', ENUMS.direction, p); oneOf(r, 'surface', ENUMS.surface, p); oneOf(r, 'corner', ENUMS.corner, p);
    points(r, p, 2);
    props(r, p, 'road');
  });

  (d.terrain || []).forEach((t, i) => {
    const p = `$.terrain[${i}]`;
    if (!isObj(t)) return err(p, 'должен быть объект');
    keys(t, KEYS.terrain, p); idCheck(t, p);
    oneOf(t, 'kind', ENUMS.terrainKind, p);
    str(t, 'name', p); bool(t, 'smooth', p); num(t, 'elevation', p);
    const line = LINE_KINDS.includes(t.kind);
    if (line) num(t, 'width', p, { gt: 0 });
    else if (t.width !== undefined) err(`${p}.width`, 'ширина бывает только у линейных видов (river)');
    points(t, p, line ? 2 : 3);
    props(t, p, 'terrain');
  });

  (d.buildings || []).forEach((b, i) => {
    const p = `$.buildings[${i}]`;
    if (!isObj(b)) return err(p, 'должен быть объект');
    keys(b, KEYS.building, p); idCheck(b, p);
    if (!typeIds.has(b.typeId)) err(`${p}.typeId`, `нет типа здания «${b.typeId}»`);
    num(b, 'x', p); num(b, 'y', p); num(b, 'rot', p, { min: 0 });
    if (b.rot >= 360) err(`${p}.rot`, 'должно быть < 360');
    if (!isObj(b.overrides)) err(`${p}.overrides`, 'должен быть объект');
    else {
      const o = b.overrides, po = `${p}.overrides`;
      keys(o, KEYS.overrides, po);
      num(o, 'width', po, { gt: 0, optional: true }); num(o, 'depth', po, { gt: 0, optional: true });
      num(o, 'floors', po, { min: 1, int: true, optional: true }); num(o, 'floorHeight', po, { gt: 0, optional: true });
      if (o.color !== undefined) color(o, 'color', po);
      if (o.roof !== undefined) oneOf(o, 'roof', ENUMS.roof, po);
    }
    if (b.footprint !== undefined) {
      const pf = `${p}.footprint`;
      if (!Array.isArray(b.footprint) || b.footprint.length < 3) err(pf, 'нужен массив минимум из 3 точек');
      else b.footprint.forEach((q, k) => {
        if (!isObj(q)) return err(`${pf}[${k}]`, 'должна быть точка {x, y}');
        keys(q, ['x', 'y'], `${pf}[${k}]`);
        for (const c of ['x', 'y']) {
          if (typeof q[c] !== 'number' || !isFinite(q[c])) err(`${pf}[${k}].${c}`, 'должно быть число');
          else if (Math.abs(q[c]) > 0.501) err(`${pf}[${k}].${c}`, 'доля ширины/глубины: от −0.5 до 0.5');
        }
      });
    }
    if (b.bays !== undefined) {
      const pb = `${p}.bays`;
      if (!Array.isArray(b.bays)) err(pb, 'должен быть массив');
      else {
        const e = effectiveBuilding(d, b);
        b.bays.forEach((y, k) => {
          const py = `${pb}[${k}]`;
          if (!isObj(y)) return err(py, 'въезд должен быть объектом');
          keys(y, KEYS.bay, py);
          oneOf(y, 'side', ENUMS.baySide, py);
          num(y, 'offset', py); num(y, 'width', py, { gt: 0 }); num(y, 'depth', py, { gt: 0 });
          props(y, py, 'bay');
          if (isNum(y.width) && isNum(y.depth) && isNum(y.offset) && ENUMS.baySide.includes(y.side)) {
            const side = y.side === 'left' || y.side === 'right', L = side ? e.depth : e.width, Dn = side ? e.width : e.depth;
            if (Math.abs(y.offset) + y.width / 2 > L / 2 + 0.01) warn(py, 'ниша выходит за пределы стены');
            if (y.depth >= Dn) warn(py, 'глубина ниши не меньше размера здания');
          }
        });
      }
    }
    props(b, p, 'building');
  });

  (d.districts || []).forEach((t, i) => {
    const p = `$.districts[${i}]`;
    if (!isObj(t)) return err(p, 'должен быть объект');
    keys(t, KEYS.district, p); idCheck(t, p);
    str(t, 'name', p); color(t, 'color', p); bool(t, 'smooth', p);
    points(t, p, 3);
    props(t, p, 'district');
  });

  // Объекты-ассеты: ассет ищется в загруженной библиотеке (js/assets.js); без библиотеки ссылки не проверяются
  const unknown = new Map();
  (d.objects || []).forEach((o, i) => {
    const p = `$.objects[${i}]`;
    if (!isObj(o)) return err(p, 'должен быть объект');
    keys(o, KEYS.object, p); idCheck(o, p);
    if (typeof o.asset !== 'string' || !/^[a-z][a-z0-9_]*$/.test(o.asset)) err(`${p}.asset`, 'id ассета: латиница в нижнем регистре, цифры, _');
    else if (typeof ObjLib !== 'undefined' && ObjLib.loaded && !ObjLib.get(o.asset)) unknown.set(o.asset, (unknown.get(o.asset) || 0) + 1);
    num(o, 'x', p); num(o, 'y', p); num(o, 'rot', p, { min: 0 });
    if (o.rot >= 360) err(`${p}.rot`, 'должно быть < 360');
    props(o, p, 'object');
  });
  for (const [a, n] of unknown) warn('$.objects', `ассета «${a}» нет в библиотеке ${ObjLib.source} (объектов: ${n})`);

  return out;
}

function formatIssues(list, max = 12) {
  const lines = list.slice(0, max).map(e => `${e.level === 'error' ? '✖' : '⚠'} ${e.path}: ${e.msg}`);
  if (list.length > max) lines.push(`… и ещё ${list.length - max}`);
  return lines.join('\n');
}
