// Редактор зданий — панели: инструменты, палитры, вкладки уровней, свойства (формы действий строятся по каталогу data/interiors.json).
'use strict';

const TOOLS = [['select', '↖', 'Выбор', 'V'], ['wall', '▭', 'Стена', 'W'], ['open', '🚪', 'Проём', 'D'], ['room', '▦', 'Комната', 'B'], ['item', '🛋', 'Мебель', 'F'], ['stairs', '🪜', 'Лестница', 'L'], ['trig', '⚑', 'Триггер', 'G'], ['erase', '✖', 'Стереть', 'X']];
function setTool(t) {
  S.tool = t; S.draft = null; S.pick = null;
  $('#tools').replaceChildren(...TOOLS.map(([id, ic, n, k]) => el('button', { class: 'tool' + (id === t ? ' active' : ''), onclick: () => setTool(id), title: n + ' (' + k + ')' }, el('span', { class: 'ic' }, ic), n, el('span', { class: 'k' }, k))));
  const o = $('#toolOpts'); o.replaceChildren();
  const sel = (key, map, label, extra) => { const s = el('select', { onchange: () => { S.opt[key] = s.value; if (extra) extra(); } }, ...Object.entries(map).map(([id, v]) => el('option', { value: id }, v.name + (v.w_m ? ' · ' + v.w_m + ' м' : '')))); s.value = S.opt[key]; return el('div', { class: 'row' }, el('label', {}, label), s); };
  if (t === 'wall') o.append(sel('wall', Object.fromEntries(Object.entries(S.cat.walls).filter(([k]) => k !== 'outer')), 'Тип стены'), hint('Клик — точка, двойной клик / Enter — закончить. Без Shift стена выравнивается по осям.'));
  if (t === 'open') o.append(sel('open', S.cat.openings, 'Вид'), hint('Наведите на стену и щёлкните. Дверь с uid или «автоматическая» открывается в игре: триггером или сама. Человек проходит в проём от 0,8 м.'));
  if (t === 'room') o.append(sel('floor', S.cat.floors, 'Покрытие'), hint('Протяните прямоугольник. На уровнях выше земли комната — ещё и плита перекрытия: по ней ходят (снимите «плита» в свойствах, если нужен только пол).'));
  if (t === 'item') o.append(hint('Выберите предмет ниже. R — повернуть, у стены предмет встаёт спиной к ней, Alt — без привязки.'));
  if (t === 'stairs') {
    const lv = S.plan.levels, s = el('select', { onchange: () => { S.opt.stairTo = +s.value; } }, ...lv.map((L, i) => el('option', { value: i }, L.name + ' · z=' + L.z))); s.value = stairTarget();
    o.append(sel('stair', S.cat.stairs, 'Вид'), el('div', { class: 'row' }, el('label', {}, 'Ведёт на'), s), hint('Два клика: начало (на этом уровне) и конец (на уровне назначения, на его перекрытии). Лестнице нужна длина около 1,6 м на метр подъёма. Конец стоит на перекрытии верхнего уровня.'));
  }
  if (t === 'trig') o.append(hint('Выберите заготовку и протяните зону: прямоугольник — рамкой, круг — от центра. Что делает триггер — в свойствах.'));
  if (t === 'select') o.append(hint('Клик — выбрать, перетаскивание — двигать. Delete — удалить, R — повернуть, Ctrl+D — копия. PageUp / PageDown — уровень. Колесо — масштаб, средняя кнопка или Пробел+мышь — сдвиг.'));
  $('#secPal').hidden = !(t === 'item' || t === 'trig'); if (t === 'item') renderPalette(); if (t === 'trig') renderTrigPalette();
  $('#stHint').textContent = { select: 'Выбор и перемещение', wall: 'Стена: клик — точка, Enter — закончить', open: 'Клик по стене — поставить проём', room: 'Протяните комнату', item: 'Клик — поставить предмет', stairs: 'Лестница: начало и конец', trig: 'Протяните зону триггера', erase: 'Клик — удалить' }[t];
}
const hint = s => el('div', { class: 'hint' }, s);
const put = (box, ...n) => box.append(...n.filter(Boolean));   // append без null / false

function itemIcon(id) {
  const c = el('canvas', { width: 96, height: 72 }), De = S.cat.items[id], [w, h] = De.size_m, k = Math.min(80 / w, 56 / h);
  const g = c.getContext('2d'); g.translate(48, 36); g.scale(k, k);
  const C = De.colors, col = v => v && (v[0] === '$' ? C[v.slice(1)] : v);
  for (const d of De.draw) { const f = col(d.fill), sk = col(d.stroke);
    if (d.rect) { const [x0, y0, w0, h0] = d.rect; g.fillStyle = f || '#888'; g.beginPath(); if (d.r && g.roundRect) g.roundRect(x0 - w0 / 2, y0 - h0 / 2, w0, h0, d.r); else g.rect(x0 - w0 / 2, y0 - h0 / 2, w0, h0); g.fill(); }
    else if (d.circle) { g.fillStyle = f || '#888'; g.beginPath(); g.arc(d.circle[0], d.circle[1], d.circle[2], 0, 7); g.fill(); }
    else if (d.line) { g.strokeStyle = sk || f || '#000'; g.lineWidth = d.lw || .1; g.lineCap = 'round'; g.beginPath(); g.moveTo(d.line[0], d.line[1]); g.lineTo(d.line[2], d.line[3]); g.stroke(); } }
  return c;
}
function renderPalette() {
  const box = $('#palette'); box.replaceChildren(); $('#palTitle').textContent = 'Мебель';
  const cats = {}; for (const [id, it] of Object.entries(S.cat.items)) (cats[it.category] || (cats[it.category] = [])).push(id);
  for (const [cn, ids] of Object.entries(cats)) {
    box.append(el('div', { class: 'pal-cat' }, cn), el('div', { class: 'pal' }, ...ids.map(id => el('button', { class: id === S.opt.item ? 'on' : '', title: S.cat.items[id].name + ' · ' + S.cat.items[id].size_m.join('×') + ' м', onclick: () => { S.opt.item = id; S.sel = null; renderPalette(); } }, itemIcon(id), S.cat.items[id].name))));
  }
}
function renderTrigPalette() {
  const box = $('#palette'); box.replaceChildren(); $('#palTitle').textContent = 'Заготовки триггеров';
  box.append(el('div', { class: 'pal tp' }, ...Object.entries(S.cat.trigger_presets).map(([id, P]) => el('button', { class: id === S.opt.trig ? 'on' : '', style: 'border-left:3px solid ' + P.color, title: S.cat.events[P.on] + ' · ' + S.cat.who[P.who], onclick: () => { S.opt.trig = id; renderTrigPalette(); } }, el('span', { class: 'ic' }, P.icon), P.name))));
}
function renderTabs() {
  const box = $('#floorTabs'); if (!S.plan) return; box.replaceChildren();
  S.plan.levels.forEach((L, i) => box.append(el('button', { class: i === S.li ? 'on' : '', title: 'z = ' + L.z + ' м (PageUp / PageDown)', onclick: () => { S.li = i; S.sel = null; S.issues = null; renderTabs(); renderProps(); } }, L.name + ' · ' + L.z + ' м')));
  box.append(el('button', { title: 'Добавить уровень выше', onclick: addLevel }, '＋'));
}
function addLevel() {
  const top = S.plan.levels.reduce((m, L) => Math.max(m, L.z), 0), z = fmt(top + S.cat.levels.height_m);
  S.plan.levels.push(newLevel(String(S.plan.levels.length + 1), z, S.site.kind === 'building' ? S.site.poly : null));
  const lv = S.plan.levels[S.plan.levels.length - 1];
  if (S.site.kind === 'building') lv.walls = S.plan.levels[0].walls.filter(w => w.style === 'outer').map(w => ({ a: w.a.slice(), b: w.b.slice(), style: 'outer', open: [] }));
  S.li = S.plan.levels.length - 1; commit(); renderTabs(); toast('Уровень добавлен (z = ' + z + ' м). Нарисуйте комнату — это перекрытие, и лестницу к нему.');
}

// ---------------------------------------------------------------- свойства
const row = (label, node) => el('div', { class: 'row' }, el('label', {}, label), node);
const kv = (k, v) => el('div', { class: 'kv' }, el('span', {}, k), el('b', {}, v));
function num(v, on, step = .5) { const i = el('input', { type: 'number', step, value: fmt(v) }); i.onchange = () => { const x = parseFloat(i.value); if (Number.isFinite(x)) on(x); }; return i; }
function txt(v, on, ph = '') { const i = el('input', { value: v || '', placeholder: ph, spellcheck: 'false' }); i.onchange = () => on(i.value.trim()); return i; }
function chk(v, on) { const i = el('input', { type: 'checkbox' }); i.checked = !!v; i.onchange = () => on(i.checked); return i; }
function selOf(map, cur, on) { const s = el('select', {}, ...Object.entries(map).map(([id, v]) => el('option', { value: id }, typeof v === 'string' ? v : v.name))); s.value = cur; s.onchange = () => on(s.value); return s; }
function pair(p, ch, set, step = .5) { const a = num(p[0], v => { set ? set([v, p[1]]) : (p[0] = v); ch(); }, step), b = num(p[1], v => { set ? set([p[0], v]) : (p[1] = v); ch(); }, step); return el('div', { class: 'row two', style: 'margin:0;flex:1' }, a, b); }
function rectPair(r, i, j, ch) { return el('div', { class: 'row two', style: 'margin:0;flex:1' }, num(r[i], v => { r[i] = Math.min(v, r[j] - .25); ch(); }), num(r[j], v => { r[j] = Math.max(v, r[i] + .25); ch(); })); }
let softTimer = 0;
function renderPropsSoft() { clearTimeout(softTimer); softTimer = setTimeout(renderProps, 60); }

function renderProps() {
  const box = $('#props'), title = $('#propTitle'); box.replaceChildren();
  if (!S.site) { title.textContent = 'Свойства'; put(box, hint('Выберите здание или площадку слева. Планы лежат в maps/<карта>.interiors.json и подхватываются игрой при запуске.')); return; }
  const s = S.sel, lv = LV(), ch = () => commit();
  if (s && s.kind === 'wall') {
    title.textContent = 'Стена'; const w = s.w;
    put(box, row('Тип', w.style === 'outer' ? el('span', {}, 'наружная') : selOf(Object.fromEntries(Object.entries(S.cat.walls).filter(([k]) => k !== 'outer')), w.style, v => { w.style = v; ch(); })),
      kv('Длина', fmt(wallLen(w)) + ' м'), kv('Толщина', wallDef(w).thick_m + ' м'));
    if (w.style !== 'outer') put(box, row('Начало', pair(w.a, ch)), row('Конец', pair(w.b, ch)));
    put(box, hint('Проёмы: ' + ((w.open || []).length || 'нет')), el('button', { class: 'mini danger', onclick: delSel }, 'Удалить стену'));
  } else if (s && s.kind === 'open') {
    title.textContent = 'Проём'; const o = s.o, L = wallLen(s.w);
    put(box, row('Вид', selOf(S.cat.openings, o.kind, v => { o.kind = v; delete o.w; ch(); })),
      row('Ширина, м', num(opW(o), v => { o.w = clamp(v, .5, L); ch(); }, .1)),
      row('Положение', num(o.t * L, v => { o.t = clamp(v / L, opW(o) / 2 / L, 1 - opW(o) / 2 / L); ch(); }, .25)), kv('Стена', fmt(L) + ' м'));
    if (!opDef(o).solid) {
      put(box, el('h3', { style: 'margin-top:10px' }, 'Управление'),
        row('uid (для триггеров)', txt(o.uid, v => { if (v) o.uid = v; else delete o.uid; ch(); }, 'staff_door')),
        row('Автоматическая', chk(o.auto, v => { if (v) o.auto = true; else delete o.auto; ch(); })),
        row('Заперта', chk(o.locked, v => { if (v) o.locked = true; else delete o.locked; ch(); })),
        isCtl(o) ? row('Сначала', selOf({ closed: 'закрыта', open: 'открыта' }, o.start === 'open' ? 'open' : 'closed', v => { if (v === 'open') o.start = 'open'; else delete o.start; ch(); })) : null,
        hint(isCtl(o) ? 'Управляемая дверь: твёрдая, пока закрыта. Автоматическая открывается, когда рядом человек; остальные — действием «Дверь» триггера по uid.' : 'Без uid и «автоматической» — просто проём.'));
    }
    put(box, el('button', { class: 'mini danger', onclick: delSel }, 'Удалить проём'));
  } else if (s && s.kind === 'room') {
    title.textContent = 'Комната'; const r = s.r;
    put(box, row('Название', txt(r.name, v => { r.name = v; ch(); }, 'Кухня')), row('Покрытие', selOf(S.cat.floors, r.floor, v => { r.floor = v; ch(); })),
      row('x от / до', rectPair(r.rect, 0, 2, ch)), row('y от / до', rectPair(r.rect, 1, 3, ch)),
      lv.z > .2 ? row('Плита (ходить)', chk(r.slab !== false, v => { if (v) delete r.slab; else r.slab = false; ch(); })) : null,
      kv('Площадь', fmt((r.rect[2] - r.rect[0]) * (r.rect[3] - r.rect[1])) + ' м²'), el('button', { class: 'mini danger', onclick: delSel }, 'Удалить комнату'));
  } else if (s && s.kind === 'item') {
    const it = s.it, De = itemDef(it); title.textContent = De ? De.name : 'Предмет';
    put(box, row('Поворот', (() => { const sl = el('select', {}, ...[0, 90, 180, 270].map(v => el('option', { value: v }, v + '°'))); if (![0, 90, 180, 270].includes(it.rot || 0)) sl.append(el('option', { value: it.rot }, it.rot + '°')); sl.value = it.rot || 0; sl.onchange = () => { it.rot = +sl.value; ch(); }; return sl; })()),
      row('x, y', pair([it.x, it.y], ch, v => { it.x = v[0]; it.y = v[1]; }, .25)),
      row('uid', txt(it.uid, v => { if (v) it.uid = v; else delete it.uid; ch(); }, 'lamp_entry')),
      De && De.light ? row('Выключен', chk(it.off, v => { if (v) it.off = true; else delete it.off; ch(); })) : null,
      De ? kv('Размер', De.size_m.join(' × ') + ' м') : null, De ? kv('Твёрдый', De.solid ? 'да' : 'нет') : null,
      el('div', { class: 'row two' }, el('button', { class: 'mini', onclick: () => { const c = { ...it, x: it.x + .5, y: it.y + .5 }; delete c.uid; lv.items.push(c); S.sel = { kind: 'item', it: c }; commit(); } }, 'Копия'), el('button', { class: 'mini danger', onclick: delSel }, 'Удалить')));
  } else if (s && s.kind === 'stairs') {
    const st = s.st, R = stairRect(st), to = S.plan.levels[st.to], ST = stairDef(st); title.textContent = ST.name;
    put(box, row('Вид', selOf(S.cat.stairs, st.kind, v => { st.kind = v; ch(); })),
      row('Ширина, м', num(st.w ?? ST.w_m, v => { st.w = clamp(v, .8, 6); ch(); }, .1)),
      row('Ведёт на', selOf(Object.fromEntries(S.plan.levels.map((L, i) => [i, L.name + ' · z=' + L.z]).filter(([i]) => +i !== S.li)), String(st.to), v => { st.to = +v; ch(); })),
      row('Начало', pair(st.a, ch)), row('Конец', pair(st.b, ch)),
      st.kind === 'escalator' ? row('Едет', selOf({ 1: 'от начала к концу', '-1': 'от конца к началу' }, st.dir < 0 ? '-1' : '1', v => { if (+v < 0) st.dir = -1; else delete st.dir; ch(); })) : null,
      kv('Длина', fmt(R.L) + ' м'), to ? kv('Подъём', fmt(Math.abs(to.z - lv.z)) + ' м') : null,
      el('div', { class: 'row two' }, el('button', { class: 'mini', onclick: () => { const x = st.a; st.a = st.b; st.b = x; ch(); } }, 'Поменять концы'), el('button', { class: 'mini danger', onclick: delSel }, 'Удалить')));
  } else if (s && s.kind === 'trigger') triggerProps(box, title, s.t);
  else levelProps(box, title);
}

function levelProps(box, title) {
  const b = S.site, lv = LV(), ch = () => commit();
  title.textContent = b.label;
  put(box, kv('Что', b.kind === 'building' ? 'здание · ' + b.id : (b.anchor && b.anchor.metro ? 'станция метро' : 'площадка') + ' · ' + b.id));
  if (b.kind === 'building') put(box, kv('Размер', fmt(b.w) + ' × ' + fmt(b.d) + ' м'), kv('Этажей на карте', b.info.floors), kv('Тип OSM', b.info.kind));
  else if (b.anchor && b.anchor.at) put(box, row('Центр, м', pair(b.anchor.at, () => { S.dirty = true; updDirty(); saveDraft(); }, null, 1)), row('Поворот', num(b.anchor.rot || 0, v => { b.anchor.rot = v; S.dirty = true; updDirty(); saveDraft(); }, 1)));
  put(box, row('Пол по умолчанию', selOf(S.cat.floors, S.plan.floor || S.cat.default_floor, v => { S.plan.floor = v; ch(); })));
  if (b.kind === 'site' && b.anchor && b.anchor.metro) stationProps(box);
  put(box, el('h3', { style: 'margin-top:10px' }, 'Уровень'),
    row('Название', txt(lv.name, v => { lv.name = v || lv.name; renderTabs(); ch(); })),
    row('Высота z, м', num(lv.z, v => { lv.z = fmt(v); renderTabs(); ch(); }, .1)),
    b.kind === 'site' && b.anchor && b.anchor.metro ? row('Привязка', selOf({ '': 'нет (свой настил)', metro: 'настил платформы метро' }, lv.bind || '', v => { if (v) lv.bind = v; else delete lv.bind; ch(); })) : null,
    kv('Стен / комнат / предметов', lv.walls.length + ' / ' + lv.rooms.length + ' / ' + lv.items.length), kv('Лестниц / триггеров', lv.stairs.length + ' / ' + lv.triggers.length));
  const btns = [];
  if (b.kind === 'building') btns.push(el('button', { class: 'mini', onclick: () => { if (confirm('Пересоздать наружные стены уровня по контуру? Двери и окна в них пропадут.')) { lv.walls = lv.walls.filter(w => w.style !== 'outer').concat(outerWalls(S.site.poly)); S.sel = null; commit(); } } }, 'Пересоздать наружные стены'));
  btns.push(el('button', { class: 'mini danger', onclick: () => { if (confirm('Очистить уровень?')) { lv.walls = b.kind === 'building' ? outerWalls(b.poly) : []; lv.rooms = []; lv.items = []; lv.stairs = []; lv.triggers = []; S.sel = null; commit(); } } }, 'Очистить уровень'));
  put(box, el('div', { class: 'row two' }, ...btns));
  put(box, el('div', { class: 'row two' },
    el('button', { class: 'mini', onclick: () => { if (S.plan.levels.length <= 1) return toast('Единственный уровень не удалить'); if (!confirm('Удалить уровень «' + lv.name + '»? Лестницы к нему тоже пропадут.')) return; const i = S.li; S.plan.levels.splice(i, 1); S.plan.levels.forEach(L => { L.stairs = L.stairs.filter(st => st.to !== i).map(st => { if (st.to > i) st.to--; return st; }); }); S.li = Math.max(0, i - 1); renderTabs(); commit(); } }, 'Удалить уровень'),
    el('button', { class: 'mini', onclick: () => { const c = clone(lv); c.name += ' (копия)'; c.z = fmt(S.plan.levels.reduce((m, L) => Math.max(m, L.z), 0) + S.cat.levels.height_m); c.stairs = []; S.plan.levels.push(c); S.li = S.plan.levels.length - 1; renderTabs(); commit(); } }, 'Копия уровня выше')));
  put(box, el('h3', { style: 'margin-top:10px' }, 'Показывать'),
    el('div', { class: 'row wrap' }, ...Object.entries({ floors: 'полы', other: 'стены и мебель', trig: 'триггеры', ref: 'подложка' }).map(([k, n]) => el('label', { class: 'toggle' }, chk(S.opt.layers[k], v => { S.opt.layers[k] = v; }), n))));
  put(box, el('div', { class: 'row two' }, el('button', { class: 'mini', onclick: () => { if (S.site.kind === 'building') { if (confirm('Убрать план этого здания из карты? Дом снова станет обычным.')) { delete S.doc.buildings[S.site.id]; S.dirty = true; saveDraft(); updDirty(); closeSite(); renderPicker(); } } else if (confirm('Удалить площадку «' + S.site.label + '»?')) { delete S.doc.sites[S.site.id]; S.dirty = true; saveDraft(); updDirty(); closeSite(); renderPicker(); } } }, 'Убрать план'),
    el('button', { class: 'mini', onclick: () => { closeSite(); renderPicker(); history.replaceState(null, '', '?map=' + S.mapId); } }, '← К списку')));
  if (S.issues) {
    put(box, el('h3', { style: 'margin-top:12px' }, 'Проверка'));
    if (!S.issues.length) put(box, el('div', { class: 'issue ok' }, 'Замечаний нет: вход есть, двери проходимы, лестницы и комнаты достижимы, ссылки целы.'));
    for (const is of S.issues) put(box, el('div', { class: 'issue ' + is.level, onclick: () => { if (is.fi !== S.li) { S.li = is.fi; renderTabs(); } if (is.at) { S.view.x = is.at[0]; S.view.y = is.at[1]; } } }, is.text));
  }
}

// ---- триггер: форма строится по каталогу (events, who, actions › params)
function triggerProps(box, title, t) {
  const ch = () => commit(), C = S.cat; title.textContent = 'Триггер';
  put(box, row('Название', txt(t.name, v => { t.name = v; ch(); })), row('uid', txt(t.uid, v => { if (v) t.uid = v; else delete t.uid; ch(); }, 'trig_1')),
    row('Когда', selOf(C.events, t.on, v => { t.on = v; ch(); })),
    t.on === 'event' ? row('Сигнал', txt(t.event, v => { t.event = v; ch(); }, 'work')) : null,
    row('Кто', selOf(C.who, t.who, v => { t.who = v; ch(); })),
    row('Не чаще, с', num(t.cooldown_s || 0, v => { if (v > 0) t.cooldown_s = v; else delete t.cooldown_s; ch(); }, .5)),
    row('Один раз', chk(t.once, v => { if (v) t.once = true; else delete t.once; ch(); })));
  if (t.shape === 'circle') put(box, row('Центр', pair(t.circle, ch, v => { t.circle[0] = v[0]; t.circle[1] = v[1]; }, .25)), row('Радиус, м', num(t.circle[2], v => { t.circle[2] = Math.max(.25, v); ch(); }, .25)));
  else put(box, row('x от / до', rectPair(t.rect, 0, 2, ch)), row('y от / до', rectPair(t.rect, 1, 3, ch)));
  put(box, el('h3', { style: 'margin-top:10px' }, 'Действия'));
  (t.actions || (t.actions = [])).forEach((a, i) => {
    const A = C.actions[a.do], blk = el('div', { class: 'act' });
    blk.append(el('div', { class: 'row two' }, selOf(Object.fromEntries(Object.entries(C.actions).map(([k, v]) => [k, v.name])), a.do, v => { t.actions[i] = defaultAction(v); ch(); }), el('button', { class: 'mini danger', onclick: () => { t.actions.splice(i, 1); ch(); } }, '✖')));
    if (A) for (const [k, P] of Object.entries(A.params)) blk.append(paramField(t, a, k, P, ch));
    else blk.append(hint('Неизвестное действие «' + a.do + '»'));
    put(box, blk);
  });
  put(box, el('button', { class: 'mini wide', onclick: () => { t.actions.push(defaultAction(Object.keys(C.actions)[0])); ch(); } }, '＋ действие'),
    hint('Новое действие — запись в data/interiors.json › actions и функция INT_ACTIONS.имя в js/triggers.js (или в любом файле игры).'),
    el('button', { class: 'mini danger', style: 'margin-top:8px', onclick: delSel }, 'Удалить триггер'));
}
function defaultAction(id) { const a = { do: id }, A = S.cat.actions[id]; for (const [k, P] of Object.entries(A.params)) if (P.default !== undefined) a[k] = clone(P.default); return a; }
function paramField(t, a, k, P, ch) {
  const set = v => { a[k] = v; ch(); };
  if (P.type === 'string') return row(P.label, txt(a[k], set));
  if (P.type === 'number') return row(P.label, num(a[k] ?? 0, set, 1));
  if (P.type === 'color') { const i = el('input', { type: 'color', value: a[k] || P.default || '#ffffff' }); i.onchange = () => set(i.value); return row(P.label, i); }
  if (P.type === 'enum') return row(P.label, selOf(Object.fromEntries(P.values.map(v => [v, v])), a[k] || P.default, set));
  if (P.type === 'level') return row(P.label, selOf(Object.fromEntries(S.plan.levels.map((L, i) => [i, L.name + ' · z=' + L.z])), String(a[k] ?? 0), v => set(+v)));
  if (P.type === 'ref') { const list = allUids().filter(u => u.kind === P.ref), opts = { '': '— не выбрано —' }; for (const u of list) opts[u.uid] = u.uid + ' (' + S.plan.levels[u.li].name + ')'; return row(P.label, selOf(opts, a[k] || '', set)); }
  if (P.type === 'point') {
    const pt = a[k] || [0, 0];
    return el('div', { class: 'row' }, el('label', {}, P.label), pair(pt, ch, v => { a[k] = v; }, .25), el('button', { class: 'mini', title: 'Указать точку на плане', onclick: () => { S.pick = { cb: p => { a[k] = p; ch(); } }; toast('Щёлкните точку на плане'); } }, '✛'));
  }
  return null;
}

// ---- конструкция станции метро (plan.station → metro.js › metroPlan): концы станции, вестибюли, будки, декор
function stationProps(box) {
  const st = S.site.refSt, SP = S.plan.station, ch = () => commit();
  put(box, el('h3', { style: 'margin-top:10px' }, 'Конструкция станции'));
  if (!SP) {
    put(box, hint('Сейчас станцию выводит игра сама: вестибюли — дома карты, через которые идёт ось, иначе будки на платформе. Чтобы править это здесь, возьмите текущую конструкцию в план.'),
      el('button', { class: 'mini wide', disabled: !st, onclick: () => { S.plan.station = { ends: clone(st.spec.ends) }; S.dirty = true; ch(); } }, st ? 'Взять конструкцию из игры' : 'Нет подложки: node tools/metro_ref.js'));
    return;
  }
  const ends = SP.ends || (SP.ends = []), cands = st ? st.candidates.map(c => c.id) : [];
  ends.forEach((E, i) => {
    const blk = el('div', { class: 'act' });
    blk.append(el('div', { class: 'row two' }, el('b', {}, 'Конец ' + (E.sg < 0 ? '−' : '+') + ' · ' + (E.vestibule ? 'вестибюль' : 'будка')), el('button', { class: 'mini danger', onclick: () => { ends.splice(i, 1); ch(); } }, '✖')));
    blk.append(row('Сторона', selOf({ '-1': '− (назад по оси)', '1': '+ (вперёд)' }, String(E.sg), v => { E.sg = +v; ch(); })));
    if (E.vestibule) {
      const opts = {}; for (const id of cands) opts[id] = id; if (!(E.vestibule in opts)) opts[E.vestibule] = E.vestibule + ' (нет рядом)';
      blk.append(el('div', { class: 'row' }, el('label', {}, 'Дом'), selOf(opts, E.vestibule, v => { E.vestibule = v; ch(); }),
        el('button', { class: 'mini', title: 'Указать дом щелчком на плане', onclick: () => { S.pick = { cb: p => { const c = st.candidates.find(q => inPoly(q.pts, p)); if (c) { E.vestibule = c.id; ch(); } else toast('Здесь нет дома-кандидата (transportation / train_station)'); } }; toast('Щёлкните дом-вестибюль'); } }, '✛')),
        row('Двери (скошенный торец), u', num(E.door_u, v => { E.door_u = v; ch(); }, .5)), row('Верх эскалатора (ровный торец), u', num(E.edge_u, v => { E.edge_u = v; ch(); }, .5)),
        row('Длина эскалатора, м', num(E.run_m ?? 10.67, v => { E.run_m = Math.max(3, v); ch(); }, .5)), row('Высота выхода из крыши, м', num(E.z_exit ?? 5.5, v => { E.z_exit = v; ch(); }, .1)),
        hint('Эскалатор идёт от ровного торца к дверям; ось u — вдоль пути от середины станции. Двери должны быть внутри дома.'));
    } else {
      blk.append(row('Будка на платформе, u', num(E.hut_u ?? E.sg * 18, v => { E.hut_u = v; ch(); }, .5)),
        row('Павильон сбоку', chk(!!E.pavilion, v => { if (v) E.pavilion = { u: E.hut_u ?? E.sg * 18, v: 8 }; else delete E.pavilion; ch(); })));
      if (E.pavilion) blk.append(row('Павильон u, v', pair([E.pavilion.u, E.pavilion.v], ch, p => { E.pavilion.u = p[0]; E.pavilion.v = p[1]; }, .5)));
    }
    put(box, blk);
  });
  put(box, el('div', { class: 'row two' },
    el('button', { class: 'mini', onclick: () => { ends.push({ sg: ends.some(e => e.sg < 0) ? 1 : -1, vestibule: cands[0] || '', door_u: 80, edge_u: 24, run_m: 10.67, z_exit: 5.5 }); ch(); } }, '＋ вестибюль'),
    el('button', { class: 'mini', onclick: () => { ends.push({ sg: ends.some(e => e.sg < 0) ? 1 : -1, hut_u: 18 }); ch(); } }, '＋ будка')));
  const dc = SP.decor || {};
  put(box, el('div', { class: 'row wrap' }, el('label', { class: 'toggle' }, chk(dc.benches !== false, v => { SP.decor = { ...SP.decor }; if (v) delete SP.decor.benches; else SP.decor.benches = false; if (!Object.keys(SP.decor).length) delete SP.decor; ch(); }), 'скамейки игры'),
      el('label', { class: 'toggle' }, chk(dc.lamps !== false, v => { SP.decor = { ...SP.decor }; if (v) delete SP.decor.lamps; else SP.decor.lamps = false; if (!Object.keys(SP.decor).length) delete SP.decor; ch(); }), 'фонари игры')),
    hint('Скамейки и фонари можно выключить и расставить свои предметами плана. Игра применяет конструкцию сразу при запуске; подложка (платформа, путь) — после node tools/metro_ref.js.'),
    el('button', { class: 'mini danger', onclick: () => { if (confirm('Вернуть вывод конструкции из карты? Заданные концы пропадут.')) { delete S.plan.station; ch(); } } }, 'Снова выводить из карты'));
}
