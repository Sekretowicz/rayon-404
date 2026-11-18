// Редактор зданий — что редактируем: здания карты, площадки (свободные и у станций метро), загрузка карты и списка.
'use strict';

async function boot() {
  try { S.cat = await jget('../data/interiors.json'); } catch (e) { toast('Нет каталога data/interiors.json (' + e.message + '). Откройте через сервер: python tools/play.py --buildings', 6000); return; }
  let maps = [];
  try { maps = (await jget('../maps/maps.json')).maps.filter(m => !m.procedural).map(m => m.id); } catch (e) { /* нет списка — только файл с диска */ }
  const sel = $('#mapSel');
  for (const id of maps) sel.append(el('option', { value: id }, id));
  sel.onchange = () => loadMap(sel.value);
  bindUI();
  resize(); window.addEventListener('resize', resize);
  const q = new URLSearchParams(location.search), want = q.get('map') || maps[0];
  if (want) { sel.value = want; await loadMap(want, q.get('b'), q.get('s')); }
  frame();
}

async function loadMap(id, openB, openS) {
  toast('Загрузка карты «' + id + '»…');
  try { S.map = await jget('../citymaps/' + id + '.citymap.json'); } catch (e) { toast('Не удалось загрузить карту: ' + e.message, 5000); return; }
  S.mapId = id;
  let doc = null;
  try { doc = await jget('../maps/' + id + '.interiors.json'); } catch (e) { /* файла ещё нет */ }
  try { S.ref = await jget('../maps/' + id + '.metro-ref.json'); } catch (e) { S.ref = null; }
  const draft = readDraft(id);
  if (draft && (!doc || JSON.stringify(draft) !== JSON.stringify(doc)) && confirm('Найден несохранённый черновик планов карты «' + id + '». Восстановить?')) { doc = draft; S.dirty = true; }
  S.doc = doc && doc.format === 'r404-interiors' ? doc : { format: 'r404-interiors', version: 2, map: id, buildings: {}, sites: {} };
  S.doc.buildings = S.doc.buildings || {}; S.doc.sites = S.doc.sites || {};
  indexBuildings(); renderPicker(); closeSite();
  toast('Карта «' + id + '»: зданий ' + S.bList.length + ', планов зданий ' + Object.keys(S.doc.buildings).length + ', площадок ' + Object.keys(S.doc.sites).length);
  if (openB) openBuilding(openB); else if (openS) openSiteById(openS);
}

function indexBuildings() {
  const T = {}; for (const t of S.map.buildingTypes || []) T[t.id] = t;
  S.bList = (S.map.buildings || []).map(cb => {
    const t = T[cb.typeId] || {}, o = cb.overrides || {}, p = cb.props || {};
    const w = o.width ?? t.width ?? 10, d = o.depth ?? t.depth ?? 10;
    const label = p.name || (p.addr_street ? p.addr_street + (p.addr_housenumber ? ', ' + p.addr_housenumber : '') : '') || cb.id;
    return { id: cb.id, label, kind: p.osm_building || p.building || '—', w, d, floors: o.floors ?? t.floors ?? 1, rot: cb.rot || 0, cx: cb.x, cy: cb.y,
      fp: cb.footprint && cb.footprint.length >= 3 ? cb.footprint : null, props: p };
  });
}

// ---------------------------------------------------------------- список
function renderPicker() {
  if (!S.doc) return;
  const kinds = [...new Set(S.bList.map(b => b.kind))].sort(), ks = $('#bKind'), cur = ks.value;
  ks.replaceChildren(el('option', { value: '' }, 'любой тип'), ...kinds.map(k => el('option', { value: k }, k)));
  ks.value = kinds.includes(cur) ? cur : '';
  const q = $('#bSearch').value.trim().toLowerCase(), kind = ks.value, only = $('#bOnly').checked, box = $('#bList');
  const rows = [];
  // площадки: свои и станции метро
  const sites = Object.entries(S.doc.sites);
  const refSt = S.ref ? S.ref.stations : [];
  if (!kind && !only || sites.length) {
    rows.push(el('div', { class: 'pal-cat' }, 'Площадки и станции'));
    for (const [id, pl] of sites) rows.push(el('div', { class: 'bitem', onclick: () => openSiteById(id) }, el('b', {}, '● ' + (pl.name || id)), el('small', {}, pl.anchor && pl.anchor.metro ? 'метро' : 'площадка')));
    for (const st of refSt) { const id = 'metro_' + st.id; if (S.doc.sites[id]) continue; rows.push(el('div', { class: 'bitem', onclick: () => newMetroSite(st), title: 'Создать план станции' }, el('b', {}, '＋ Станция ' + st.id), el('small', {}, 'метро'))); }
    rows.push(el('button', { class: 'mini wide', onclick: newFreeSite }, '＋ Площадка в точке карты…'));
    rows.push(el('div', { class: 'pal-cat' }, 'Здания'));
  }
  const list = S.bList.filter(b => (!kind || b.kind === kind) && (!only || S.doc.buildings[b.id]) &&
    (!q || (b.label + ' ' + b.id + ' ' + b.kind).toLowerCase().includes(q)));
  for (const b of list.slice(0, 150)) rows.push(el('div', { class: 'bitem', onclick: () => openBuilding(b.id), title: b.id + ' · ' + b.kind },
    el('b', {}, (S.doc.buildings[b.id] ? '● ' : '') + b.label), el('small', {}, fmt(b.w) + '×' + fmt(b.d) + ' м · ' + b.floors + ' эт.')));
  if (list.length > 150) rows.push(el('div', { class: 'hint' }, 'Показаны первые 150 из ' + list.length + ' — уточните поиск.'));
  if (!list.length) rows.push(el('div', { class: 'hint' }, 'Зданий не найдено.'));
  box.replaceChildren(...rows);
}

function footprintPoly(b) {
  return (b.fp ? b.fp.map(p => [p.x * b.w, p.y * b.d]) : [[-b.w / 2, -b.d / 2], [b.w / 2, -b.d / 2], [b.w / 2, b.d / 2], [-b.w / 2, b.d / 2]]).map(p => [fmt(p[0]), fmt(p[1])]);
}

// ---------------------------------------------------------------- открыть
function startEditing(site, plan) {
  S.site = site; S.plan = migratePlan(plan);
  S.li = 0; S.sel = null; S.draft = null; S.walk = null; S.issues = null; S.reach = null; S.hist = []; S.histI = -1;
  pushHist(true);
  $('#secPick').hidden = true; $('#secTools').hidden = false;
  $('#bTitle').textContent = site.label + ' · ' + site.id;
  setTool('select'); fitView(); renderTabs(); renderProps();
}
function openBuilding(id) {
  const b = S.bList.find(x => x.id === id); if (!b) return toast('Нет здания ' + id);
  const poly = footprintPoly(b), site = { id, kind: 'building', label: b.label, poly, w: b.w, d: b.d, info: b };
  const pl = S.doc.buildings[id] ? clone(S.doc.buildings[id]) : { levels: [newLevel('Первый', 0, poly)] };
  startEditing(site, pl);
  history.replaceState(null, '', '?map=' + S.mapId + '&b=' + id);
}
function openSiteById(id) {
  const pl = S.doc.sites[id]; if (!pl) return toast('Нет площадки ' + id);
  const an = pl.anchor || {}; let poly, refSt = null;
  if (an.metro) { refSt = S.ref && S.ref.stations.find(s => s.id === an.station); if (!refSt) toast('Нет геометрии станции «' + an.station + '» (maps/' + S.mapId + '.metro-ref.json) — подложки не будет'); poly = metroPoly(refSt); }
  else poly = rectPoly(an.size || [20, 20]);
  const site = { id, kind: 'site', label: pl.name || id, poly, w: Math.max(...poly.map(p => p[0])) - Math.min(...poly.map(p => p[0])), d: Math.max(...poly.map(p => p[1])) - Math.min(...poly.map(p => p[1])), anchor: an, refSt };
  startEditing(site, clone(pl));
  history.replaceState(null, '', '?map=' + S.mapId + '&s=' + id);
}
const rectPoly = ([w, d]) => [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
function metroPoly(st) { if (!st) return rectPoly([60, 14]); const v = st.deck_v; return [[st.plat.u0, -v], [st.plat.u1, -v], [st.plat.u1, v], [st.plat.u0, v]]; }
function newMetroSite(st) {
  const id = 'metro_' + st.id, pl = { name: 'Станция ' + st.id, anchor: { metro: S.mapId, station: st.id }, levels: [newLevel('Улица', 0, null), Object.assign(newLevel('Платформа', st.z, null), { bind: 'metro' })] };
  S.doc.sites[id] = pl; S.dirty = true; updDirty(); openSiteById(id);
}
function newFreeSite() {
  const name = prompt('Название площадки (мастерская, склад, двор…):', 'Новая площадка'); if (!name) return;
  const at = (prompt('Центр в метрах карты: x, y (см. «x y» в строке состояния в редакторе карт):', '5000, 1500') || '').split(/[ ,;]+/).map(Number);
  const size = (prompt('Размер, м: ширина, глубина:', '30, 20') || '').split(/[ ,;]+/).map(Number);
  const rot = Number(prompt('Поворот, градусы по часовой:', '0') || 0);
  if (at.length < 2 || at.some(isNaN) || size.length < 2 || size.some(isNaN)) return toast('Нужны числа');
  const id = 'site_' + (name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || Date.now().toString(36));
  S.doc.sites[id] = { name, anchor: { at: at.slice(0, 2), rot, size: size.slice(0, 2) }, levels: [newLevel('Земля', 0, null)] };
  S.dirty = true; updDirty(); openSiteById(id);
}
function closeSite() {
  S.site = null; S.plan = null; S.sel = null; S.walk = null;
  $('#secPick').hidden = false; $('#secTools').hidden = true; $('#secPal').hidden = true;
  $('#bTitle').textContent = 'ничего не выбрано'; $('#floorTabs').replaceChildren(); renderProps();
}
function fitView() {
  const P = S.site.poly.slice(), ref = S.site.refSt; void ref;
  const xs = P.map(p => p[0]), ys = P.map(p => p[1]);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  S.view.k = Math.min(cv.width / (w + 8), cv.height / (h + 8), 60);
  S.view.x = (Math.max(...xs) + Math.min(...xs)) / 2; S.view.y = (Math.max(...ys) + Math.min(...ys)) / 2;
}
