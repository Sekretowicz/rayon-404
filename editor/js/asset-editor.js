'use strict';
// Редактор ассетов объектов (data/objects.json › objects): фонари, скамейки, урны… Вид — фигуры на холсте с ручками,
// свойства — формы с подписями по-русски; сохраняет прямо в репозиторий через tools/play.py (POST /api/save,
// с проверкой validate_data.py), иначе — в выбранный файл или скачиванием. Формат ассета — data/README.md («Объекты-ассеты»).
// Остальные разделы файла (view, trees, scatter) не трогаются: при сохранении заменяется только текст изменённых ассетов.

const $ = s => document.querySelector(s);
const DATA_URL = '../data/objects.json', SAVE_PATH = 'data/objects.json', DRAFT_KEY = 'r404.assets.draft.v1';
const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const clone = o => JSON.parse(JSON.stringify(o));
const ID_RE = /^[a-z][a-z0-9_]*$/;

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

// ---------- состояние ----------
const E = {
  text: '', lib: null, assets: [], savedSig: '', origSlices: {},
  cur: null, part: 'draw', sel: null,
  undo: [], redo: [],
  usage: {}, usageMaps: [], scatterUse: {},
  serverSave: false, fileHandle: null,
  view: { z: 70, cx: 0, cy: 0 },
  opt: { hour: 13, broken: false, cam: { x: 150, y: 110 }, ground: 'sidewalk', grid: true, refs: true, collider: true, light: true, snap: true },
  drag: null, hover: null, time: 0,
};
const cur = () => E.assets.find(x => x.id === E.cur) || null;
const curA = () => (cur() || {}).a || null;
// Список фигур, которые сейчас правятся: целый вид или вид сломанного
function shapes(A = curA()) {
  if (!A) return [];
  if (E.part === 'broken') { if (!A.breakable || typeof A.breakable !== 'object') return []; return A.breakable.draw || (A.breakable.draw = []); }
  return A.draw || (A.draw = []);
}
const docSig = () => JSON.stringify(E.assets);
const dirty = () => docSig() !== E.savedSig;

// ---------- история отмены ----------
let editSession = false;
function pushUndo() {
  E.undo.push(JSON.stringify({ assets: E.assets, cur: E.cur, part: E.part, sel: E.sel }));
  if (E.undo.length > 300) E.undo.shift();
  E.redo.length = 0;
}
function restore(s) { const o = JSON.parse(s); E.assets = o.assets; E.cur = o.cur; E.part = o.part; E.sel = o.sel; renderAll(); }
function undo() { if (!E.undo.length) return toast('Нечего отменять'); E.redo.push(JSON.stringify({ assets: E.assets, cur: E.cur, part: E.part, sel: E.sel })); restore(E.undo.pop()); changed(true); }
function redo() { if (!E.redo.length) return; E.undo.push(JSON.stringify({ assets: E.assets, cur: E.cur, part: E.part, sel: E.sel })); restore(E.redo.pop()); changed(true); }
// Живая правка поля: один шаг отмены на серию правок, пока поле в фокусе
function live(fn) { return ev => { if (!editSession) { pushUndo(); editSession = true; } fn(ev); changed(); }; }
document.addEventListener('focusout', () => { editSession = false; });

let draftTimer = null;
function changed(structural) {
  draw(); updateListItem(E.cur); updateTitle(); renderIssues();
  if (structural) { renderList(); renderProps(); }
  clearTimeout(draftTimer);
  draftTimer = setTimeout(saveDraft, 500);
}
function saveDraft() {
  try {
    if (dirty()) localStorage.setItem(DRAFT_KEY, JSON.stringify({ base: hashText(E.text), assets: E.assets, cur: E.cur }));
    else localStorage.removeItem(DRAFT_KEY);
  } catch (e) { /* квота — не страшно */ }
}
function hashText(s) { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0).toString(36) + ':' + s.length; }

// ---------- загрузка ----------
async function load() {
  let text;
  try {
    const r = await fetch(DATA_URL, { cache: 'no-cache' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    text = await r.text();
  } catch (e) {
    $('#props').innerHTML = '';
    $('#props').append(h('div', { class: 'empty' }, h('b', {}, 'Не загрузился data/objects.json'), h('p', {}, e.message),
      h('p', {}, 'Откройте редактор через локальный сервер: ', h('code', {}, 'play.bat'), ' или ', h('code', {}, 'python tools/play.py --assets'), '.')));
    return;
  }
  setText(text);
  E.cur = E.assets[0] ? E.assets[0].id : null;
  // Несохранённые правки с прошлого раза
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    if (d && d.base === hashText(text) && JSON.stringify(d.assets) !== E.savedSig &&
        confirm('Есть несохранённые правки ассетов с прошлого раза. Восстановить их?')) {
      E.assets = d.assets; if (d.cur && E.assets.some(x => x.id === d.cur)) E.cur = d.cur;
    }
  } catch (e) { /* ignore */ }
  for (const [u, fn] of [['../data/daytime.json', d => AV.setDaytime(d)], ['../data/vehicles.json', d => { const s = d.vehicles && d.vehicles.sedan; if (s) E.sedan = { l: s.length_m || 4.6, w: s.width_m || 2 }; }]])
    fetch(u, { cache: 'no-cache' }).then(r => r.json()).then(fn).then(draw).catch(() => {});
  fetch('/api/ping', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => { E.serverSave = !!(j && (j.save || []).includes(SAVE_PATH)); updateTitle(); }).catch(() => {});
  loadUsage();
  renderAll(); fitView();
}
function setText(text) {
  E.text = text;
  E.lib = JSON.parse(text);
  AV.setView(E.lib.view);
  E.assets = Object.entries(E.lib.objects || {}).map(([id, a]) => ({ id, a }));
  E.savedSig = docSig();
  E.origSlices = objectSlices(text);
  E.scatterUse = {};
  const rules = (E.lib.scatter && E.lib.scatter.rules) || {};
  for (const [rid, r] of Object.entries(rules)) for (const a of [r.asset, ...(r.kit || []).map(k => k.asset), ...(r.with || []).map(k => k.asset)])
    if (a) (E.scatterUse[a] = E.scatterUse[a] || new Set()).add(rid);
}
// Сколько экземпляров каждого ассета стоит на картах (citymaps/*.citymap.json) — чтобы не сломать карту удалением или переименованием
async function loadUsage() {
  try {
    const list = await (await fetch('../maps/maps.json', { cache: 'no-cache' })).json();
    for (const m of list.maps || []) {
      if (m.procedural) continue;
      const doc = await (await fetch(`../citymaps/${m.id}.citymap.json`, { cache: 'no-cache' })).json();
      E.usageMaps.push(m.id);
      for (const o of doc.objects || []) E.usage[o.asset] = (E.usage[o.asset] || 0) + 1;
    }
    renderList(); renderProps();
  } catch (e) { /* без счётчиков */ }
}

// ---------- сохранение ----------
// Диапазоны текста ассетов в исходном файле: { id: "текст значения" } — неизменённые ассеты пишутся байт в байт
function skipWs(t, i) { while (i < t.length && /\s/.test(t[i])) i++; return i; }
function skipValue(t, i) {
  i = skipWs(t, i);
  const c = t[i];
  if (c === '"') { i++; while (i < t.length && t[i] !== '"') i += t[i] === '\\' ? 2 : 1; return i + 1; }
  if (c === '{' || c === '[') {
    let depth = 0;
    for (; i < t.length; i++) {
      const ch = t[i];
      if (ch === '"') { i++; while (i < t.length && t[i] !== '"') i += t[i] === '\\' ? 2 : 1; continue; }
      if (ch === '{' || ch === '[') depth++;
      else if (ch === '}' || ch === ']') { depth--; if (!depth) return i + 1; }
    }
    return i;
  }
  while (i < t.length && !/[,\]}\s]/.test(t[i])) i++;
  return i;
}
// члены объекта, начинающегося в t[i] === '{': [{ key, vs, ve }]
function members(t, i) {
  const out = [];
  i = skipWs(t, i) + 1;
  for (;;) {
    i = skipWs(t, i);
    if (t[i] === '}' || i >= t.length) return out;
    const ks = i, ke = skipValue(t, i), key = JSON.parse(t.slice(ks, ke));
    i = skipWs(t, ke) + 1;                                  // ':'
    const vs = skipWs(t, i), ve = skipValue(t, vs);
    out.push({ key, vs, ve });
    i = skipWs(t, ve);
    if (t[i] === ',') i++;
  }
}
function objectsRange(t) { const m = members(t, skipWs(t, 0)).find(x => x.key === 'objects'); return m ? [m.vs, m.ve] : null; }
function objectSlices(t) {
  const r = objectsRange(t), out = {};
  if (!r) return out;
  for (const m of members(t, r[0])) out[m.key] = t.slice(m.vs, m.ve);
  return out;
}
// Порядок полей — как в остальном файле
const ORDER = {
  asset: ['name', 'category', 'icon', 'colors', 'shadow', 'collider', 'breakable', 'light', 'draw'],
  shape: ['circle', 'rect', 'line', 'poly', 'pole', 'fill', 'stroke', 'lw', 'r', 'h_m', 'glow'],
  collider: ['shape', 'r_m', 'size_m', 'at_m'],
  breakable: ['hp', 'car_kmh', 'car_damage', 'car_slow', 'bullets', 'explosions', 'respawn', 'solid', 'debris', 'fall', 'draw'],
  light: ['at_m', 'radius_m', 'color', 'intensity', 'on_from', 'on_to', 'flicker'],
};
function ordered(o, order) { const r = {}; for (const k of order) if (k in o) r[k] = o[k]; for (const k in o) if (!(k in r)) r[k] = o[k]; return r; }
function canonical(a) {
  a = ordered(a, ORDER.asset);
  const sh = l => l.map(S => ordered(S, ORDER.shape));
  if (Array.isArray(a.draw)) a.draw = sh(a.draw);
  if (a.collider && typeof a.collider === 'object') a.collider = ordered(a.collider, ORDER.collider);
  if (a.breakable && typeof a.breakable === 'object') { a.breakable = ordered(a.breakable, ORDER.breakable); if (Array.isArray(a.breakable.draw)) a.breakable.draw = sh(a.breakable.draw); }
  if (a.light && typeof a.light === 'object') a.light = ordered(a.light, ORDER.light);
  return a;
}
// Форматирование как в файле: короткое — в строку ({ "a": 1 }, [1, 2]), списки фигур — по фигуре на строку
const inline = v => Array.isArray(v) ? '[' + v.map(inline).join(', ') + ']'
  : v && typeof v === 'object' ? (Object.keys(v).length ? '{ ' + Object.entries(v).map(([k, x]) => JSON.stringify(k) + ': ' + inline(x)).join(', ') + ' }' : '{}')
  : JSON.stringify(v);
const hasObjList = v => Array.isArray(v) ? v.some(x => (x && typeof x === 'object' && !Array.isArray(x)) || hasObjList(x)) : v && typeof v === 'object' ? Object.values(v).some(hasObjList) : false;
function pretty(v, ind, force) {
  if (!v || typeof v !== 'object') return JSON.stringify(v);
  const one = inline(v);
  if (!force && !hasObjList(v) && ind.length + one.length <= 130) return one;
  const ni = ind + '  ';
  if (Array.isArray(v)) return '[\n' + v.map(x => ni + pretty(x, ni)).join(',\n') + '\n' + ind + ']';
  return '{\n' + Object.entries(v).map(([k, x]) => ni + JSON.stringify(k) + ': ' + pretty(x, ni)).join(',\n') + '\n' + ind + '}';
}
function buildText() {
  const t = E.text, r = objectsRange(t);
  if (!r) throw new Error('в objects.json нет раздела objects');
  const eol = t.includes('\r\n') ? '\r\n' : '\n';
  // отступ ассетов — как у первого в файле
  const firstKey = t.indexOf('"', r[0]), lineStart = t.lastIndexOf('\n', firstKey) + 1;
  const ind = /^[ \t]*/.exec(t.slice(lineStart, firstKey))[0] || '    ', outer = ind.slice(0, Math.max(0, ind.length - 2));
  const orig = E.lib.objects || {};
  const body = E.assets.map(({ id, a }) => {
    const same = orig[id] && JSON.stringify(orig[id]) === JSON.stringify(a) && E.origSlices[id];
    return ind + JSON.stringify(id) + ': ' + (same ? E.origSlices[id] : pretty(canonical(clone(a)), ind, true).replace(/\n/g, eol));
  });
  const block = body.length ? '{' + eol + body.join(',' + eol) + eol + outer + '}' : '{}';
  return t.slice(0, r[0]) + block + t.slice(r[1]);
}
async function save() {
  const errs = issues().filter(i => i.level === 'error');
  if (errs.length && !confirm(`Есть ошибки (${errs.length}) — игра такой файл не примет:\n\n${errs.slice(0, 8).map(i => '• ' + i.where + ': ' + i.msg).join('\n')}\n\nВсё равно сохранить?`)) return;
  let text;
  try { text = buildText(); JSON.parse(text); } catch (e) { return alert('Не удалось собрать файл: ' + e.message); }
  if (E.serverSave) {
    try {
      const r = await fetch('/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Rayon-Save': '1' }, body: JSON.stringify({ path: SAVE_PATH, text }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) return showReport('Не сохранено', (j.error || 'HTTP ' + r.status) + (j.output ? '\n\n' + j.output : ''), true);
      saved(text);
      toast('Сохранено в data/objects.json и проверено — перезапустите игру (F5), чтобы увидеть');
      return;
    } catch (e) { E.serverSave = false; toast('Сервер не ответил — сохраню в файл'); }
  }
  if (window.showSaveFilePicker) {
    try {
      if (!E.fileHandle) E.fileHandle = await window.showSaveFilePicker({ suggestedName: 'objects.json', types: [{ description: 'JSON', accept: { 'application/json': ['.json'] } }] });
      const w = await E.fileHandle.createWritable(); await w.write(text); await w.close();
      saved(text); toast('Сохранено в ' + E.fileHandle.name + '. Проверка данных: python tools/validate_data.py');
      return;
    } catch (e) { if (e.name === 'AbortError') return; E.fileHandle = null; }
  }
  download('objects.json', text);
  saved(text);
  toast('Скачан objects.json — положите его в data/ вместо старого');
}
function saved(text) { setText(text); saveDraft(); updateTitle(); renderList(); }
function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function showReport(title, text, bad) {
  const d = $('#report');
  d.querySelector('h3').textContent = title;
  d.querySelector('pre').textContent = text;
  d.classList.toggle('bad', !!bad);
  d.showModal();
}

// ---------- проверка ----------
function issues(only) {
  const out = [];
  for (const { id, a } of E.assets) {
    if (only && id !== only) continue;
    const add = (level, where, msg) => out.push({ id, level, where: id + (where ? ' › ' + where : ''), msg });
    if (!ID_RE.test(id)) add('error', '', 'id — латиница в нижнем регистре, цифры и _, с буквы');
    if (!a.name || !String(a.name).trim()) add('error', 'name', 'нужно название');
    const cols = a.colors || {};
    for (const [k, v] of Object.entries(cols)) {
      if (!ID_RE.test(k)) add('error', 'colors', `имя цвета «${k}»: латиница, цифры, _`);
      if (!AV.HEX.test(v)) add('error', 'colors › ' + k, 'нужен цвет #rrggbb');
    }
    const used = new Set();
    const checkShapes = (list, where) => (list || []).forEach((S, i) => {
      const w = `${where}[${i + 1}]`, kinds = AV.KINDS.filter(k => k in S);
      if (kinds.length !== 1) return add('error', w, 'у фигуры должна быть ровно одна форма');
      const k = kinds[0], v = S[k], need = { circle: 3, rect: 4, pole: 4 }[k];
      if (!Array.isArray(v) || v.some(n => typeof n !== 'number' || !isFinite(n))) return add('error', w, 'координаты — числа');
      if (need && v.length !== need) add('error', w, `нужно ${need} числа`);
      if (k === 'line' && (v.length < 4 || v.length % 2)) add('error', w, 'у линии нужно хотя бы 2 точки');
      if (k === 'poly' && (v.length < 6 || v.length % 2)) add('error', w, 'у многоугольника нужно хотя бы 3 точки');
      if (k === 'circle' && !(v[2] > 0)) add('error', w, 'радиус больше 0');
      if (k === 'rect' && !(v[2] > 0 && v[3] > 0)) add('error', w, 'ширина и длина больше 0');
      for (const p of ['fill', 'stroke']) {
        const c = S[p];
        if (c == null) continue;
        if (typeof c === 'string' && c[0] === '$') { used.add(c.slice(1)); if (!(c.slice(1) in cols)) add('error', w, `нет цвета «${c.slice(1)}» в палитре`); }
        else if (!AV.HEX.test(c)) add('error', w, 'цвет — #rrggbb');
      }
      if (S.lw != null && !(S.lw > 0)) add('error', w, 'толщина линии больше 0');
      if (S.h_m != null && !(S.h_m >= 0)) add('error', w, 'высота не меньше 0');
      if (k !== 'line' && k !== 'pole' && S.fill == null && S.stroke == null) add('warn', w, 'нет ни заливки, ни обводки — фигуру не видно');
    });
    if (!Array.isArray(a.draw) || !a.draw.length) add('error', 'draw', 'нужна хотя бы одна фигура');
    checkShapes(a.draw, 'вид');
    const C = a.collider;
    if (C) {
      if (C.shape === 'box') { if (!(C.size_m && C.size_m[0] > 0 && C.size_m[1] > 0)) add('error', 'твёрдость', 'размеры прямоугольника больше 0'); }
      else if (!(C.r_m > 0)) add('error', 'твёрдость', 'радиус больше 0');
    }
    const B = a.breakable;
    if (B) {
      if (!(B.hp > 0)) add('error', 'разрушаемость', 'прочность больше 0');
      if (B.car_slow != null && !(B.car_slow >= 0 && B.car_slow <= 1)) add('error', 'разрушаемость', 'торможение машины — от 0 до 1');
      for (const c of B.debris || []) if (!AV.HEX.test(c)) add('error', 'разрушаемость › обломки', 'цвет — #rrggbb');
      checkShapes(B.draw, 'сломанный');
    }
    const L = a.light;
    if (L) {
      if (!AV.HEX.test(L.color || '')) add('error', 'свет', 'нужен цвет #rrggbb');
      if (!(L.radius_m > 0)) add('error', 'свет', 'радиус больше 0');
      if ((L.on_from == null) !== (L.on_to == null)) add('error', 'свет', 'часы «с» и «до» задаются вместе');
      if (L.flicker != null && !(L.flicker >= 0 && L.flicker <= 1)) add('error', 'свет', 'мигание — от 0 до 1');
    }
    for (const k of Object.keys(cols)) if (!used.has(k)) add('warn', 'colors', `цвет «${k}» нигде не используется`);
  }
  return out;
}

// ---------- список ассетов ----------
function renderList() {
  const box = $('#list'), q = $('#search').value.trim().toLowerCase();
  box.innerHTML = '';
  const bad = new Set(issues().filter(i => i.level === 'error').map(i => i.id));
  const groups = new Map();
  for (const it of E.assets) {
    const a = it.a;
    if (q && !(it.id.includes(q) || String(a.name || '').toLowerCase().includes(q) || String(a.category || '').toLowerCase().includes(q))) continue;
    const g = a.category || 'Без группы';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(it);
  }
  for (const [g, items] of groups) {
    box.append(h('div', { class: 'grp' }, g));
    for (const it of items) {
      const cv = h('canvas', { class: 'thumb' });
      const n = E.usage[it.id] || 0, orig = E.lib.objects && E.lib.objects[it.id];
      const changedMark = !orig ? 'новый' : JSON.stringify(orig) !== JSON.stringify(it.a) ? 'изменён' : '';
      const row = h('div', { class: 'asset-item' + (it.id === E.cur ? ' active' : ''), 'data-id': it.id, onclick: () => selectAsset(it.id) },
        cv,
        h('div', { class: 'ai-text' },
          h('div', { class: 'ai-name' }, (it.a.icon ? it.a.icon + ' ' : '') + (it.a.name || it.id), bad.has(it.id) ? h('span', { class: 'dot-bad', title: 'есть ошибки' }) : ''),
          h('div', { class: 'ai-meta' }, h('code', {}, it.id), n ? ` · на карте ${n}` : '', changedMark ? h('span', { class: 'chg' }, ' · ' + changedMark) : '')));
      box.append(row);
      try { AV.thumb(cv, it.a, 40); } catch (e) { /* битый ассет — без значка */ }
    }
  }
  if (!box.children.length) box.append(h('div', { class: 'hint' }, 'Ничего не найдено'));
}
function updateListItem(id) {
  const row = document.querySelector(`.asset-item[data-id="${CSS.escape(id || '')}"]`);
  const it = E.assets.find(x => x.id === id);
  if (!row || !it) return;
  try { AV.thumb(row.querySelector('canvas'), it.a, 40); } catch (e) { /* ignore */ }
  row.querySelector('.ai-name').firstChild.textContent = (it.a.icon ? it.a.icon + ' ' : '') + (it.a.name || it.id);
}
function selectAsset(id) {
  E.cur = id; E.sel = null; E.part = 'draw'; E.opt.broken = false;
  renderAll(); fitView();
}
function newAsset() {
  const base = 'new_object';
  let id = base, i = 2;
  while (E.assets.some(x => x.id === id)) id = base + '_' + i++;
  pushUndo();
  E.assets.push({ id, a: { name: 'Новый объект', category: (curA() && curA().category) || 'Улица', icon: '📦', colors: { main: '#8a8f98', dark: '#4a4f57' },
    shadow: true, collider: { shape: 'circle', r_m: 0.3 }, draw: [{ circle: [0, 0, 0.32], fill: '$dark' }, { circle: [0, 0, 0.26], fill: '$main', h_m: 1 }] } });
  E.cur = id; E.sel = null; E.part = 'draw';
  changed(true); fitView();
  setTimeout(() => { const el = document.querySelector('#f-name'); if (el) { el.focus(); el.select(); } }, 0);
}
function duplicateAsset() {
  const it = cur(); if (!it) return;
  let id = it.id + '_copy', i = 2;
  while (E.assets.some(x => x.id === id)) id = it.id + '_copy' + i++;
  pushUndo();
  E.assets.splice(E.assets.indexOf(it) + 1, 0, { id, a: Object.assign(clone(it.a), { name: (it.a.name || it.id) + ' (копия)' }) });
  E.cur = id; E.sel = null;
  changed(true);
}
function deleteAsset() {
  const it = cur(); if (!it) return;
  const why = lockReason(it.id);
  if (why) return alert(`Ассет «${it.a.name || it.id}» нельзя удалить: ${why}.`);
  if (!confirm(`Удалить ассет «${it.a.name || it.id}»?`)) return;
  pushUndo();
  const i = E.assets.indexOf(it);
  E.assets.splice(i, 1);
  E.cur = (E.assets[i] || E.assets[i - 1] || {}).id || null; E.sel = null;
  changed(true); fitView();
}
// Почему нельзя удалить или переименовать: стоит на карте или в правилах расстановки
function lockReason(id) {
  const n = E.usage[id] || 0, sc = E.scatterUse[id];
  const r = [];
  if (n) r.push(`стоит на карте (${n} шт.)`);
  if (sc && sc.size) r.push(`используется в правилах расстановки (${[...sc].join(', ')})`);
  return r.join(' и ');
}

// ---------- холст ----------
const cv = $('#cv');
let dpr = 1;
function resize() {
  const r = cv.parentElement.getBoundingClientRect();
  dpr = window.devicePixelRatio || 1;
  const w = Math.max(50, Math.floor(r.width)), hh = Math.max(50, Math.floor(r.height));
  if (cv.width !== w * dpr || cv.height !== hh * dpr) { cv.width = w * dpr; cv.height = hh * dpr; cv.style.width = w + 'px'; cv.style.height = hh + 'px'; }
}
function fitView() {
  resize();
  const A = curA(), w = cv.width / dpr, hh = cv.height / dpr;
  let r = 2;
  if (A) {
    const cols = A.colors || {};
    const list = [...(A.draw || []), ...((A.breakable && A.breakable.draw) || [])].map(S => AV.parse(S, cols)).filter(Boolean);
    r = Math.max(1.2, AV.radius(list));
  }
  E.view.z = Math.max(8, Math.min(400, Math.min(w, hh) / (2 * r * 1.35)));
  E.view.cx = w / 2; E.view.cy = hh / 2;
  draw();
}
let rafDraw = 0;
function draw() { if (!rafDraw) rafDraw = requestAnimationFrame(drawNow); }
function drawNow() {
  rafDraw = 0;
  resize();
  const ctx = cv.getContext('2d'), A = curA();
  if (!A) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#20232a'; ctx.fillRect(0, 0, cv.width, cv.height); return; }
  const o = E.opt, sd = E.sedan || { l: 4.6, w: 2 };
  const refs = o.refs ? { person: { x: 1.4, y: 1.3 }, car: { x: 0, y: -0.6 - 1.4 - sd.w / 2, l: sd.l, w: sd.w } } : null;
  const showBroken = E.part === 'broken' || o.broken;
  const ro = { view: E.view, hour: o.hour, broken: showBroken, cam: o.cam, ground: o.ground, grid: o.grid, refs,
    collider: o.collider, light: o.light, time: E.time, dpr, scratch: E.scratch };
  const info = AV.render(cv, A, ro);
  E.scratch = ro.scratch;                // холст ночного затемнения — один на всё время
  drawHandles(ctx, A);
  drawFace(ctx);
  $('#dayInfo').textContent = `${fmtHour(o.hour)} · ${info.night > 0.5 ? 'ночь' : info.night > 0 ? 'сумерки' : 'день'}${A.light ? (info.lit ? ' · свет горит' : ' · свет не горит') : ''}`;
  // мигающий фонарь ночью — анимация
  const L = A.light;
  if (L && L.flicker > 0 && info.night > 0) setTimeout(() => { E.time += 0.12; draw(); }, 110);
}
const fmtHour = x => { const hh = Math.floor(x), mm = Math.round((x - hh) * 60); return `${String(hh % 24).padStart(2, '0')}:${String(mm % 60).padStart(2, '0')}`; };
// стрелка «лицо» у начала координат
function drawFace(ctx) {
  const V = E.view;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.strokeStyle = 'rgba(63,134,255,.9)'; ctx.fillStyle = 'rgba(63,134,255,.9)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(V.cx, V.cy, 3, 0, Math.PI * 2); ctx.fill();
  if (!E.opt.grid) return;
  ctx.font = '11px system-ui'; ctx.textAlign = 'left';
  ctx.fillText('↑ лицо (к дороге)', V.cx + 6, 16);
}

// Ручки выбранной фигуры: координаты на экране (с учётом сдвига псевдо-3D для поднятых)
function shapeOffset(S) {
  const P = AV.parse(S, {});
  if (!P || P.kind === 'pole' || !AV.up(P)) return { x: 0, y: 0 };
  return AV.lift(P, E.opt.cam);
}
const toScreen = (x, y, off = { x: 0, y: 0 }) => ({ x: E.view.cx + (x + off.x) * E.view.z, y: E.view.cy + (y + off.y) * E.view.z });
const toLocal = (sx, sy, off = { x: 0, y: 0 }) => ({ x: (sx - E.view.cx) / E.view.z - off.x, y: (sy - E.view.cy) / E.view.z - off.y });
function handlesOf(S) {
  const k = AV.KINDS.find(q => Array.isArray(S[q])), v = S[k], off = shapeOffset(S), out = [];
  if (!k) return out;
  if (k === 'circle') { out.push({ t: 'move', x: v[0], y: v[1], off }); out.push({ t: 'radius', x: v[0] + v[2], y: v[1], off }); }
  else if (k === 'rect') { out.push({ t: 'move', x: v[0], y: v[1], off }); out.push({ t: 'size', x: v[0] + v[2] / 2, y: v[1] + v[3] / 2, off }); }
  else if (k === 'pole') {
    out.push({ t: 'move', x: v[0], y: v[1], off });
    const P = AV.parse(S, {}), ends = AV.poleEnds(P, E.opt.cam, null);
    out.push({ t: 'poletop', x: ends[1].x, y: ends[1].y, off: { x: 0, y: 0 }, fixed: true });
  } else for (let i = 0; i + 1 < v.length; i += 2) out.push({ t: 'pt', i, x: v[i], y: v[i + 1], off });
  return out;
}
function extraHandles(A) {
  const out = [];
  if (E.part === 'draw' && E.opt.light && A.light) AV.lightPoints(A.light).forEach((p, i) => out.push({ t: 'light', i, x: p.x, y: p.y, off: { x: 0, y: 0 } }));
  if (E.opt.collider && A.collider) { const at = A.collider.at_m || [0, 0]; out.push({ t: 'col', x: at[0], y: at[1], off: { x: 0, y: 0 } }); }
  return out;
}
function drawHandles(ctx, A) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const list = shapes(A);
  // контур выбранной фигуры
  if (E.sel != null && list[E.sel]) {
    const S = list[E.sel], P = AV.parse(S, A.colors || {});
    if (P) {
      const off = shapeOffset(S), V = E.view;
      ctx.save(); ctx.setTransform(V.z * dpr, 0, 0, V.z * dpr, V.cx * dpr, V.cy * dpr);
      ctx.lineWidth = 2 / V.z; ctx.strokeStyle = '#3f86ff'; ctx.setLineDash([5 / V.z, 3 / V.z]);
      if (P.kind === 'pole') { const [a, b] = AV.poleEnds(P, E.opt.cam, null); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      else { ctx.translate(off.x, off.y); ctx.stroke(AV.path(P)); }
      ctx.restore();
      for (const hd of handlesOf(S)) drawHandle(ctx, hd, hd.t === 'move' ? '#3f86ff' : '#fff');
    }
  }
  for (const hd of extraHandles(A)) drawHandle(ctx, hd, hd.t === 'light' ? '#ffd65a' : '#ff4d4d', true);
}
function drawHandle(ctx, hd, col, diamond) {
  const p = toScreen(hd.x, hd.y, hd.off), hot = E.hover && E.hover.t === hd.t && E.hover.i === hd.i;
  ctx.beginPath();
  const r = hot ? 6.5 : 5;
  if (diamond) { ctx.moveTo(p.x, p.y - r); ctx.lineTo(p.x + r, p.y); ctx.lineTo(p.x, p.y + r); ctx.lineTo(p.x - r, p.y); ctx.closePath(); }
  else ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#13151a'; ctx.stroke();
}
// Что под курсором: ручка, иначе верхняя фигура
function pick(sx, sy) {
  const A = curA(); if (!A) return null;
  const list = shapes(A);
  const near = hd => { const p = toScreen(hd.x, hd.y, hd.off); return Math.hypot(p.x - sx, p.y - sy) <= 8; };
  if (E.sel != null && list[E.sel]) for (const hd of handlesOf(list[E.sel]).reverse()) if (near(hd)) return { handle: hd };
  for (const hd of extraHandles(A)) if (near(hd)) return { handle: hd };
  const ctx = cv.getContext('2d'), V = E.view;
  for (let i = list.length - 1; i >= 0; i--) {
    const P = AV.parse(list[i], A.colors || {});
    if (!P) continue;
    ctx.save();
    ctx.setTransform(V.z * dpr, 0, 0, V.z * dpr, V.cx * dpr, V.cy * dpr);
    ctx.lineWidth = Math.max(P.lw, 8 / V.z);
    let hit;
    if (P.kind === 'pole') {
      const [a, b] = AV.poleEnds(P, E.opt.cam, null), p = new Path2D(); p.moveTo(a.x, a.y); p.lineTo(b.x, b.y);
      hit = ctx.isPointInStroke(p, sx * dpr, sy * dpr);
    } else {
      const off = shapeOffset(list[i]); ctx.translate(off.x, off.y);
      const p = AV.path(P);
      hit = (P.kind !== 'line' && ctx.isPointInPath(p, sx * dpr, sy * dpr)) || ((P.kind === 'line' || P.stroke) && ctx.isPointInStroke(p, sx * dpr, sy * dpr));
    }
    ctx.restore();
    if (hit) return { shape: i };
  }
  return null;
}
const snap = (v, e) => (E.opt.snap && !e.shiftKey ? Math.round(v / 0.05) * 0.05 : v);
const evPos = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

cv.addEventListener('wheel', e => {
  e.preventDefault();
  const p = evPos(e), V = E.view, k = Math.exp(-e.deltaY * 0.0015), nz = Math.max(4, Math.min(800, V.z * k));
  V.cx = p.x - (p.x - V.cx) * nz / V.z; V.cy = p.y - (p.y - V.cy) * nz / V.z; V.z = nz;
  draw();
}, { passive: false });
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => {
  const p = evPos(e), A = curA();
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  cv.setPointerCapture(e.pointerId);
  if (!A || e.button === 1 || e.button === 2 || E.space) { E.drag = { t: 'pan', sx: p.x, sy: p.y, cx: E.view.cx, cy: E.view.cy }; cv.classList.add('panning'); return; }
  const hit = pick(p.x, p.y);
  if (hit && hit.handle) {
    const hd = hit.handle;
    if (hd.t === 'pt' && e.altKey) { removePoint(hd.i); return; }
    E.drag = { t: 'handle', hd, start: p, snapshot: null };
    return;
  }
  if (hit && hit.shape != null) {
    if (E.sel !== hit.shape) { E.sel = hit.shape; renderProps(); }
    const S = shapes()[E.sel];
    E.drag = { t: 'shape', start: p, orig: clone(S), off: shapeOffset(S) };
    draw(); return;
  }
  if (E.sel != null) { E.sel = null; renderProps(); draw(); }
  E.drag = { t: 'pan', sx: p.x, sy: p.y, cx: E.view.cx, cy: E.view.cy };
  cv.classList.add('panning');
});
cv.addEventListener('pointermove', e => {
  const p = evPos(e), d = E.drag;
  const loc = toLocal(p.x, p.y);
  $('#coords').textContent = `x ${loc.x.toFixed(2)}  y ${loc.y.toFixed(2)} м`;
  if (!d) {
    const hit = pick(p.x, p.y), hv = hit && hit.handle ? hit.handle : null;
    if ((hv && hv.t) !== (E.hover && E.hover.t) || (hv && hv.i) !== (E.hover && E.hover.i)) { E.hover = hv; draw(); }
    cv.style.cursor = hv ? 'grab' : hit ? 'move' : 'default';
    return;
  }
  if (d.t === 'pan') { E.view.cx = d.cx + p.x - d.sx; E.view.cy = d.cy + p.y - d.sy; draw(); return; }
  if (!d.started) { if (Math.hypot(p.x - d.start.x, p.y - d.start.y) < 3) return; pushUndo(); d.started = true; }
  const A = curA(), list = shapes(A);
  if (d.t === 'shape') {
    const S = list[E.sel], k = AV.KINDS.find(q => Array.isArray(S[q])), o = d.orig[k];
    const dx = snap((p.x - d.start.x) / E.view.z, e), dy = snap((p.y - d.start.y) / E.view.z, e);
    if (k === 'pole' || k === 'circle' || k === 'rect') { S[k][0] = round(o[0] + dx); S[k][1] = round(o[1] + dy); }
    else S[k] = o.map((v, i) => round(v + (i % 2 ? dy : dx)));
  } else if (d.t === 'handle') {
    const hd = d.hd, q = toLocal(p.x, p.y, hd.off), x = round(snap(q.x, e)), y = round(snap(q.y, e));
    if (hd.t === 'light') {
      const L = A.light, multi = Array.isArray(L.at_m) && Array.isArray(L.at_m[0]);
      if (multi) L.at_m[hd.i] = [x, y]; else L.at_m = [x, y];
    } else if (hd.t === 'col') A.collider.at_m = [x, y];
    else {
      const S = list[E.sel], k = AV.KINDS.find(q2 => Array.isArray(S[q2])), v = S[k];
      if (hd.t === 'move') { v[0] = x; v[1] = y; }
      else if (hd.t === 'radius') v[2] = Math.max(0.01, round(Math.hypot(q.x - v[0], q.y - v[1])));
      else if (hd.t === 'size') { v[2] = Math.max(0.01, round(snap(Math.abs(q.x - v[0]) * 2, e))); v[3] = Math.max(0.01, round(snap(Math.abs(q.y - v[1]) * 2, e))); }
      else if (hd.t === 'pt') { v[hd.i] = x; v[hd.i + 1] = y; }
      else if (hd.t === 'poletop') {
        // верх стойки тянут вдоль её экранного направления: высота = доля длины проекции
        const P = AV.parse(S, {}), ends = AV.poleEnds({ ...P, v: [v[0], v[1], v[2], 1] }, E.opt.cam, null);
        const ux = ends[1].x - v[0], uy = ends[1].y - v[1], L2 = ux * ux + uy * uy;
        if (L2 > 1e-9) v[3] = Math.max(v[2] + 0.05, round(((q.x - v[0]) * ux + (q.y - v[1]) * uy) / L2, 2));
      }
    }
  }
  changed(); refreshPropValues();
});
cv.addEventListener('pointerup', () => {
  const d = E.drag; E.drag = null; cv.classList.remove('panning');
  if (d && d.started) renderProps();
});
cv.addEventListener('dblclick', e => {
  // двойной клик по линии или многоугольнику — новая точка
  const S = shapes()[E.sel]; if (!S) return;
  const k = S.line ? 'line' : S.poly ? 'poly' : null; if (!k) return;
  const p = evPos(e), q = toLocal(p.x, p.y, shapeOffset(S)), v = S[k];
  let best = -1, bd = Infinity;
  const n = v.length / 2, segs = k === 'poly' ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const ax = v[2 * i], ay = v[2 * i + 1], bx = v[(2 * i + 2) % v.length], by = v[(2 * i + 3) % v.length];
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((q.x - ax) * dx + (q.y - ay) * dy) / L2));
    const dd = Math.hypot(ax + dx * t - q.x, ay + dy * t - q.y);
    if (dd < bd) { bd = dd; best = i; }
  }
  if (best < 0) return;
  pushUndo();
  v.splice(2 * best + 2, 0, round(snap(q.x, e)), round(snap(q.y, e)));
  changed(); renderProps(); toast('Точка добавлена (Alt+клик по точке — удалить)');
});
function removePoint(i) {
  const S = shapes()[E.sel]; const k = S.line ? 'line' : 'poly', v = S[k];
  if (v.length <= (k === 'line' ? 4 : 6)) return toast('Меньше точек нельзя');
  pushUndo(); v.splice(i, 2); changed(); renderProps();
}

// ---------- фигуры: добавить, удалить, порядок ----------
const SHAPE_INFO = {
  circle: { icon: '●', name: 'Круг' }, rect: { icon: '▬', name: 'Прямоугольник' }, line: { icon: '╱', name: 'Линия' },
  poly: { icon: '⬟', name: 'Многоугольник' }, pole: { icon: '┃', name: 'Стойка (столб)' },
};
const firstColor = A => { const k = Object.keys(A.colors || {})[0]; return k ? '$' + k : '#8a8f98'; };
function addShape(kind) {
  const A = curA(); if (!A) return;
  if (E.part === 'broken' && !A.breakable) return;
  const c = firstColor(A);
  const S = { circle: { circle: [0, 0, 0.3], fill: c }, rect: { rect: [0, 0, 1, 0.5], fill: c }, line: { line: [-0.5, 0, 0.5, 0], stroke: c, lw: 0.1 },
    poly: { poly: [0, -0.4, 0.4, 0.3, -0.4, 0.3], fill: c }, pole: { pole: [0, 0, 0, 2], stroke: c, lw: 0.12 } }[kind];
  pushUndo();
  shapes(A).push(S); E.sel = shapes(A).length - 1;
  changed(true);
}
function shapeOp(op, i = E.sel) {
  const list = shapes(); if (i == null || !list[i]) return;
  pushUndo();
  if (op === 'del') { list.splice(i, 1); E.sel = list.length ? Math.min(i, list.length - 1) : null; }
  else if (op === 'dup') { const c = clone(list[i]); const k = AV.KINDS.find(q => Array.isArray(c[q])); if (k === 'line' || k === 'poly') c[k] = c[k].map(v => round(v + 0.2)); else { c[k][0] = round(c[k][0] + 0.2); c[k][1] = round(c[k][1] + 0.2); } list.splice(i + 1, 0, c); E.sel = i + 1; }
  else if (op === 'up' && i < list.length - 1) { [list[i], list[i + 1]] = [list[i + 1], list[i]]; E.sel = i + 1; }
  else if (op === 'down' && i > 0) { [list[i], list[i - 1]] = [list[i - 1], list[i]]; E.sel = i - 1; }
  changed(true);
}
function nudge(dx, dy) {
  const S = shapes()[E.sel]; if (!S) return;
  pushUndo();
  const k = AV.KINDS.find(q => Array.isArray(S[q]));
  if (k === 'line' || k === 'poly') S[k] = S[k].map((v, i) => round(v + (i % 2 ? dy : dx))); else { S[k][0] = round(S[k][0] + dx); S[k][1] = round(S[k][1] + dy); }
  changed(); refreshPropValues();
}

// ---------- панель свойств ----------
// Поля обновляются без перерисовки панели (фокус не теряется); refreshPropValues — после перетаскивания на холсте
const live_ = [];
function refreshPropValues() { for (const f of live_) f(); }
const row = (label, ...ctl) => h('label', { class: 'row' }, h('span', { class: 'lbl' }, label), h('span', { class: 'ctl' }, ...ctl));
const hint = t => h('p', { class: 'hint' }, t);
function numIn(get, set, o = {}) {
  const inp = h('input', { type: 'number', step: o.step ?? 0.05, min: o.min, max: o.max, placeholder: o.placeholder || '' });
  const sync = () => { if (document.activeElement !== inp) { const v = get(); inp.value = v == null ? '' : String(round(v, 3)); } };
  sync(); live_.push(sync);
  inp.addEventListener('input', live(() => { const v = parseFloat(inp.value); if (inp.value === '' && o.empty) set(undefined); else if (!isNaN(v)) set(v); }));
  inp.addEventListener('change', () => { editSession = false; if (o.after) o.after(); });
  return inp;
}
const num = (label, get, set, o) => row(label, numIn(get, set, o), o && o.unit ? h('span', { class: 'unit' }, o.unit) : '');
function textIn(get, set, o = {}) {
  const inp = h('input', { type: 'text', value: get() ?? '', placeholder: o.placeholder || '', id: o.id, list: o.list, spellcheck: false });
  inp.addEventListener('input', live(() => set(inp.value)));
  inp.addEventListener('change', () => { editSession = false; if (o.after) o.after(); });
  return inp;
}
function check(label, get, set, o = {}) {
  const c = h('input', { type: 'checkbox' }); c.checked = !!get();
  c.addEventListener('change', () => { pushUndo(); set(c.checked); changed(!!o.structural); if (o.after) o.after(); });
  return h('label', { class: 'check', title: o.title || '' }, c, ' ', label);
}
function colorIn(get, set) {
  const c = h('input', { type: 'color', value: get() || '#888888' });
  live_.push(() => { if (document.activeElement !== c) c.value = get() || '#888888'; });
  c.addEventListener('input', live(() => set(c.value)));
  c.addEventListener('change', () => { editSession = false; renderList(); });
  return c;
}
// Цвет фигуры: из палитры ассета ($имя — общий, правится сразу у всех фигур) или свой
function paintIn(A, S, key, label, allowNone = true) {
  const cols = A.colors || {}, v = S[key];
  const sel = h('select', {},
    allowNone ? h('option', { value: '' }, '— нет —') : null,
    Object.keys(cols).map(k => h('option', { value: '$' + k }, '◉ ' + k)),
    h('option', { value: '#' }, 'свой цвет'));
  sel.value = v == null ? '' : v[0] === '$' ? v : '#';
  if (v && v[0] === '$' && !(v.slice(1) in cols)) { sel.append(h('option', { value: v }, '⚠ ' + v.slice(1) + ' (нет в палитре)')); sel.value = v; }
  const cur2 = () => { const x = S[key]; return x == null ? null : x[0] === '$' ? cols[x.slice(1)] : x; };
  const pick2 = h('input', { type: 'color', value: cur2() || '#888888', disabled: v == null, title: v && v[0] === '$' ? 'Цвет палитры — меняется у всех фигур с ним' : 'Свой цвет фигуры' });
  sel.addEventListener('change', () => {
    pushUndo();
    if (sel.value === '') delete S[key];
    else if (sel.value === '#') S[key] = cur2() || '#888888';
    else S[key] = sel.value;
    changed(); renderProps();
  });
  pick2.addEventListener('input', live(() => { const x = S[key]; if (x && x[0] === '$') { A.colors[x.slice(1)] = pick2.value; } else S[key] = pick2.value; }));
  pick2.addEventListener('change', () => { editSession = false; renderProps(); renderList(); });
  return row(label, h('span', { class: 'paint' }, sel, pick2));
}
function section(title, ...kids) { return h('section', {}, h('h3', {}, title), ...kids); }

function renderProps() {
  live_.length = 0;
  const box = $('#props');
  box.innerHTML = '';
  const it = cur();
  if (!it) { box.append(h('div', { class: 'empty' }, 'Выберите ассет слева или создайте новый.')); return; }
  const A = it.a;
  box.append(sectionMain(it), sectionColors(A), sectionShapes(A), sectionShape(A), sectionCollider(A), sectionBreakable(A), sectionLight(A), sectionIssues(it), sectionJson(it));
}

function sectionMain(it) {
  const A = it.a, lock = lockReason(it.id);
  const idIn = h('input', { type: 'text', value: it.id, spellcheck: false, disabled: !!lock, title: lock ? 'Нельзя переименовать: ' + lock : 'Машинное имя: латиница, цифры, _' });
  idIn.addEventListener('change', () => {
    const v = idIn.value.trim();
    if (v === it.id) return;
    if (!ID_RE.test(v)) { idIn.value = it.id; return toast('id — латиница в нижнем регистре, цифры и _, с буквы'); }
    if (E.assets.some(x => x.id === v)) { idIn.value = it.id; return toast('Такой id уже есть'); }
    pushUndo(); it.id = v; E.cur = v; changed(true);
  });
  const cats = [...new Set(E.assets.map(x => x.a.category).filter(Boolean))];
  const sc = E.scatterUse[it.id];
  return section('Основное',
    row('Название', textIn(() => A.name, v => { A.name = v; }, { id: 'f-name', after: renderList })),
    row('Id', idIn),
    row('Группа', textIn(() => A.category, v => { if (v) A.category = v; else delete A.category; }, { list: 'cats', after: renderList }),
      h('datalist', { id: 'cats' }, cats.map(c => h('option', { value: c })))),
    row('Значок', textIn(() => A.icon, v => { if (v) A.icon = v; else delete A.icon; }, { placeholder: 'эмодзи', after: renderList })),
    h('div', { class: 'checks' }, check('Отбрасывает тень', () => A.shadow, v => { if (v) A.shadow = true; else delete A.shadow; }, { title: 'Поднятые фигуры (высота > 0) дают тень от солнца' })),
    hint((E.usage[it.id] ? `На карте: ${E.usage[it.id]} шт. ` : 'На картах не стоит. ') + (sc && sc.size ? `Расставляется правилами: ${[...sc].join(', ')}.` : '') +
      ' Название, группа и значок видны только в редакторе карт.'));
}

function sectionColors(A) {
  const cols = A.colors || {};
  const usedBy = k => [...(A.draw || []), ...((A.breakable && A.breakable.draw) || [])].filter(S => S.fill === '$' + k || S.stroke === '$' + k).length;
  const rows = Object.keys(cols).map(k => {
    const name = h('input', { type: 'text', value: k, spellcheck: false, class: 'cname' });
    name.addEventListener('change', () => {
      const v = name.value.trim();
      if (v === k) return;
      if (!ID_RE.test(v) || v in cols) { name.value = k; return toast(v in cols ? 'Такое имя уже есть' : 'Имя цвета: латиница, цифры, _'); }
      pushUndo();
      A.colors = Object.fromEntries(Object.entries(cols).map(([kk, vv]) => [kk === k ? v : kk, vv]));
      const ren = S => { for (const p of ['fill', 'stroke']) if (S[p] === '$' + k) S[p] = '$' + v; };
      (A.draw || []).forEach(ren); ((A.breakable && A.breakable.draw) || []).forEach(ren);
      changed(true);
    });
    const n = usedBy(k);
    return h('div', { class: 'color-row' }, colorIn(() => A.colors[k], v => { A.colors[k] = v; }), name,
      h('span', { class: 'cnt', title: 'фигур с этим цветом' }, n || '—'),
      h('button', { class: 'mini', title: n ? 'Цвет используется — сначала смените его у фигур' : 'Удалить цвет', disabled: !!n,
        onclick: () => { pushUndo(); delete A.colors[k]; if (!Object.keys(A.colors).length) delete A.colors; changed(true); } }, '×'));
  });
  return section('Палитра',
    hint('Общие цвета ассета. Фигура с цветом из палитры перекрашивается вместе с ним; на карте экземпляр может перекрасить его (colors.имя).'),
    ...rows,
    h('button', { class: 'mini wide', onclick: () => {
      pushUndo(); A.colors = A.colors || {}; let k = 'color', i = 2; while (k in A.colors) k = 'color' + i++;
      A.colors[k] = '#888888'; changed(true);
    } }, '＋ цвет'));
}

function shapeDesc(S) {
  const k = AV.KINDS.find(q => Array.isArray(S[q])), v = S[k] || [];
  if (k === 'circle') return `r ${round(v[2])} м`;
  if (k === 'rect') return `${round(v[2])}×${round(v[3])} м`;
  if (k === 'pole') return `${round(v[2])}…${round(v[3])} м`;
  return `${v.length / 2} точ.`;
}
function sectionShapes(A) {
  const hasBrk = A.breakable && typeof A.breakable === 'object';
  const tabs = h('div', { class: 'tabs' },
    h('button', { class: E.part === 'draw' ? 'on' : '', onclick: () => { E.part = 'draw'; E.sel = null; E.opt.broken = false; renderAll(); } }, 'Целый'),
    h('button', { class: E.part === 'broken' ? 'on' : '', disabled: !hasBrk, title: hasBrk ? 'Как выглядит сломанный' : 'Сначала включите «Можно сломать»',
      onclick: () => { E.part = 'broken'; E.sel = null; renderAll(); } }, 'Сломанный'));
  const list = shapes(A), cols = A.colors || {};
  const items = list.map((S, i) => {
    const k = AV.KINDS.find(q => Array.isArray(S[q])) || 'circle', P = AV.parse(S, cols);
    const sw = (P && (P.fill || P.stroke)) || '#000';
    return h('div', { class: 'shape-item' + (i === E.sel ? ' active' : ''), onclick: () => { E.sel = i; renderProps(); draw(); } },
      h('span', { class: 'sic' }, SHAPE_INFO[k].icon),
      h('span', { class: 'swatch', style: `background:${sw}` }),
      h('span', { class: 'sname' }, SHAPE_INFO[k].name, h('small', {}, ' ' + shapeDesc(S))),
      S.h_m > 0 ? h('span', { class: 'badge', title: 'высота над землёй' }, '↑' + round(S.h_m, 2)) : '',
      S.glow ? h('span', { class: 'badge glow', title: 'светится ночью' }, '✦') : '',
      h('span', { class: 'sbtns' },
        h('button', { class: 'mini', title: 'Выше (рисуется позже)', onclick: e => { e.stopPropagation(); shapeOp('up', i); } }, '▲'),
        h('button', { class: 'mini', title: 'Ниже', onclick: e => { e.stopPropagation(); shapeOp('down', i); } }, '▼')));
  });
  let body;
  if (E.part === 'broken' && !list.length) {
    body = h('div', {}, hint('Вида сломанного нет — сломанный объект исчезает (остаются обломки).'),
      h('button', { class: 'mini wide', onclick: () => makeBroken(A) }, 'Нарисовать: целый, упавший на землю'));
  } else body = h('div', { class: 'shape-list' }, items.reverse());
  return section(E.part === 'broken' ? 'Фигуры сломанного' : 'Фигуры',
    tabs,
    E.part === 'broken' ? hint('Сломанный лежит на земле и повёрнут по удару: +x (вправо) — куда толкнули.') :
      hint('Сверху списка — то, что рисуется поверх. Клик по фигуре на холсте — выбрать, тянуть — двигать.'),
    body,
    h('div', { class: 'add-shapes' }, Object.entries(SHAPE_INFO).map(([k, v]) => h('button', { class: 'mini', title: 'Добавить: ' + v.name, onclick: () => addShape(k) }, '＋ ' + v.icon + ' ' + v.name.split(' ')[0]))));
}
// Вид сломанного из вида целого: всё ложится на землю «по удару» (+x), стойки — линиями
function makeBroken(A) {
  pushUndo();
  A.breakable.draw = (A.draw || []).filter(S => !S.glow).map(S => {
    const c = clone(S), hh = c.h_m || 0; delete c.h_m;
    if (c.pole) { const v = c.pole; delete c.pole; return Object.assign({ line: [v[0] + v[2], v[1], v[0] + v[3], v[1]] }, c); }
    const k = AV.KINDS.find(q => Array.isArray(c[q]));
    if (hh > 0) { if (k === 'line' || k === 'poly') c[k] = c[k].map((v, i) => round(i % 2 ? v : v + hh)); else c[k][0] = round(c[k][0] + hh); }
    return c;
  });
  changed(true);
}

function sectionShape(A) {
  const S = shapes(A)[E.sel];
  if (!S) return section('Фигура', hint('Выберите фигуру в списке или на холсте.'));
  const k = AV.KINDS.find(q => Array.isArray(S[q]));
  const v = S[k], f = [];
  const set = i => x => { v[i] = round(x, 3); };
  if (k === 'circle') f.push(num('Центр X', () => v[0], set(0), { unit: 'м' }), num('Центр Y', () => v[1], set(1), { unit: 'м' }), num('Радиус', () => v[2], set(2), { unit: 'м', min: 0.01, step: 0.01 }));
  else if (k === 'rect') f.push(num('Центр X', () => v[0], set(0), { unit: 'м' }), num('Центр Y', () => v[1], set(1), { unit: 'м' }),
    num('Ширина (по X)', () => v[2], set(2), { unit: 'м', min: 0.01 }), num('Длина (по Y)', () => v[3], set(3), { unit: 'м', min: 0.01 }),
    num('Скругление углов', () => S.r, x => { if (x > 0) S.r = round(x, 3); else delete S.r; }, { unit: 'м', min: 0, step: 0.01, empty: true }));
  else if (k === 'pole') f.push(num('Основание X', () => v[0], set(0), { unit: 'м' }), num('Основание Y', () => v[1], set(1), { unit: 'м' }),
    num('Высота низа', () => v[2], set(2), { unit: 'м', min: 0, step: 0.1 }), num('Высота верха', () => v[3], set(3), { unit: 'м', min: 0, step: 0.1 }),
    hint('Стойка — вертикальная палка: рисуется отрезком от низа до верха с наклоном псевдо-3D. Высоту верха можно тянуть ручкой на холсте.'));
  else {
    const pts = [];
    for (let i = 0; i + 1 < v.length; i += 2) {
      pts.push(h('div', { class: 'pt-row' }, h('span', { class: 'pn' }, i / 2 + 1), numIn(() => v[i], set(i)), numIn(() => v[i + 1], set(i + 1)),
        h('button', { class: 'mini', title: 'Удалить точку', onclick: () => removePoint(i) }, '×')));
    }
    f.push(h('div', { class: 'pts' }, h('div', { class: 'pt-row head' }, h('span', { class: 'pn' }, '№'), h('span', {}, 'X, м'), h('span', {}, 'Y, м'), h('span', {})), pts),
      h('button', { class: 'mini wide', onclick: () => { pushUndo(); v.push(round(v[v.length - 2] + 0.3), round(v[v.length - 1])); changed(); renderProps(); } }, '＋ точка'),
      hint('Двойной клик по линии на холсте — точка в этом месте, Alt+клик по точке — удалить.'));
  }
  const paints = [];
  if (k !== 'line' && k !== 'pole') paints.push(paintIn(A, S, 'fill', 'Заливка'), paintIn(A, S, 'stroke', 'Обводка'));
  else paints.push(paintIn(A, S, 'stroke', 'Цвет линии', false));
  const needLw = k === 'line' || k === 'pole' || S.stroke != null;
  return section(`Фигура: ${SHAPE_INFO[k].name.toLowerCase()}`,
    ...f, ...paints,
    needLw ? num('Толщина линии', () => S.lw ?? 0.1, x => { S.lw = Math.max(0.005, round(x, 3)); }, { unit: 'м', min: 0.005, step: 0.01 }) : '',
    k !== 'pole' ? num('Высота над землёй', () => S.h_m || 0, x => { if (x > 0) S.h_m = round(x, 3); else delete S.h_m; }, { unit: 'м', min: 0, step: 0.1 }) : '',
    k !== 'pole' ? hint('0 — лежит на земле, под машинами и людьми. Выше — над ними, со сдвигом от камеры (псевдо-3D) и тенью.') : '',
    h('div', { class: 'checks' }, check('Светится ночью (стекло плафона)', () => S.glow, x => { if (x) S.glow = true; else delete S.glow; },
      { title: 'Видна, только пока горит свет ассета, и не темнеет ночью' })),
    h('div', { class: 'btns' },
      h('button', { class: 'mini', onclick: () => shapeOp('dup') }, '⧉ Копия'),
      h('button', { class: 'mini danger', onclick: () => shapeOp('del') }, '× Удалить фигуру')));
}

function sectionCollider(A) {
  const C = A.collider, mode = C ? (C.shape === 'box' ? 'box' : 'circle') : 'none';
  const sel = h('select', {}, h('option', { value: 'none' }, 'Нет — проходимый (декор)'), h('option', { value: 'circle' }, 'Круг'), h('option', { value: 'box' }, 'Прямоугольник'));
  sel.value = mode;
  sel.addEventListener('change', () => {
    pushUndo();
    if (sel.value === 'none') delete A.collider;
    else if (sel.value === 'circle') A.collider = { shape: 'circle', r_m: (C && C.size_m) ? round(Math.max(...C.size_m) / 2) : 0.3, ...(C && C.at_m ? { at_m: C.at_m } : {}) };
    else A.collider = { shape: 'box', size_m: C && C.r_m ? [C.r_m * 2, C.r_m * 2].map(x => round(x)) : [1, 0.5], ...(C && C.at_m ? { at_m: C.at_m } : {}) };
    changed(true);
  });
  const f = [row('Форма', sel)];
  if (C) {
    if (C.shape === 'box') f.push(num('Ширина (по X)', () => C.size_m[0], x => { C.size_m[0] = round(x, 3); }, { unit: 'м', min: 0.01 }), num('Длина (по Y)', () => C.size_m[1], x => { C.size_m[1] = round(x, 3); }, { unit: 'м', min: 0.01 }));
    else f.push(num('Радиус', () => C.r_m, x => { C.r_m = round(x, 3); }, { unit: 'м', min: 0.01, step: 0.01 }));
    const at = () => C.at_m || [0, 0];
    f.push(num('Центр X', () => at()[0], x => { C.at_m = [round(x, 3), at()[1]]; if (!C.at_m[0] && !C.at_m[1]) delete C.at_m; }, { unit: 'м' }),
      num('Центр Y', () => at()[1], x => { C.at_m = [at()[0], round(x, 3)]; if (!C.at_m[0] && !C.at_m[1]) delete C.at_m; }, { unit: 'м' }));
  }
  return section('Твёрдость', ...f,
    hint('Твёрдое тело не пускает людей (обходят), машины упираются, пули останавливаются. На холсте — красный пунктир, центр тянется ручкой.'));
}

function sectionBreakable(A) {
  const B = A.breakable && typeof A.breakable === 'object' ? A.breakable : null;
  const on = check('Можно сломать', () => !!B, v => {
    if (v) A.breakable = E.brkStash && E.brkStash[E.cur] ? E.brkStash[E.cur] : { hp: 60, car_kmh: 20, car_damage: 2, car_slow: 0.8, debris: Object.values(A.colors || {}).slice(0, 3), fall: 'impact' };
    else { (E.brkStash = E.brkStash || {})[E.cur] = A.breakable; delete A.breakable; if (E.part === 'broken') { E.part = 'draw'; E.sel = null; } }
  }, { structural: true });
  if (!B) return section('Разрушаемость', h('div', { class: 'checks' }, on), hint('Выключено — объект нельзя сломать ни пулями, ни машиной, ни взрывом.'));
  const flag = (label, key, def, title) => check(label, () => (B[key] ?? def), v => { if (v === def) delete B[key]; else B[key] = v; }, { title });
  const debris = h('div', { class: 'debris' }, (B.debris || []).map((c, i) => h('span', { class: 'chip' },
    colorIn(() => B.debris[i], v => { B.debris[i] = v; }),
    h('button', { class: 'mini', onclick: () => { pushUndo(); B.debris.splice(i, 1); if (!B.debris.length) delete B.debris; changed(true); } }, '×'))),
  h('button', { class: 'mini', onclick: () => { pushUndo(); (B.debris = B.debris || []).push('#888888'); changed(true); } }, '＋'));
  return section('Разрушаемость', h('div', { class: 'checks' }, on),
    num('Прочность', () => B.hp, x => { B.hp = x; }, { min: 1, step: 5, unit: 'hp' }),
    hint('Пуля отнимает урон оружия (пистолет ≈ 20–30), удар кулаком — weapons.json › fist.object_damage.'),
    num('Машина сносит с', () => B.car_kmh, x => { if (x == null) delete B.car_kmh; else B.car_kmh = x; }, { min: 0, step: 1, unit: 'км/ч', empty: true, placeholder: 'не сносит' }),
    hint('Для седана; тяжёлая машина сносит раньше. Медленнее — упирается, как в стену. Пусто — машина не сносит никогда.'),
    num('Урон машине', () => B.car_damage, x => { if (x == null || x === 0) delete B.car_damage; else B.car_damage = x; }, { min: 0, step: 1, empty: true, placeholder: '0' }),
    num('Скорость после удара ×', () => B.car_slow, x => { if (x == null) delete B.car_slow; else B.car_slow = Math.max(0, Math.min(1, x)); }, { min: 0, max: 1, step: 0.05, empty: true, placeholder: '0.8' }),
    h('div', { class: 'checks' },
      flag('Ломается от пуль и кулаков', 'bullets', true),
      flag('Ломается от взрывов', 'explosions', true),
      flag('Восстанавливается за краем экрана', 'respawn', true, 'Как в GTA: стоит отвернуться — объект снова целый'),
      flag('Сломанный остаётся твёрдым', 'solid', false),
      check('Падает по направлению удара', () => B.fall === 'impact', v => { if (v) B.fall = 'impact'; else delete B.fall; }, { title: 'Столб падает туда, куда толкнула машина' })),
    row('Цвета обломков', debris));
}

function sectionLight(A) {
  const L = A.light && typeof A.light === 'object' ? A.light : null;
  const on = check('Светит ночью', () => !!L, v => {
    if (v) A.light = E.lightStash && E.lightStash[E.cur] ? E.lightStash[E.cur] : { at_m: [0, 0], radius_m: 8, color: '#ffd9a0', intensity: 0.9 };
    else { (E.lightStash = E.lightStash || {})[E.cur] = A.light; delete A.light; }
  }, { structural: true });
  if (!L) return section('Свет', h('div', { class: 'checks' }, on), hint('Фонари, вывески: пятно света на земле ночью.'));
  const multi = Array.isArray(L.at_m) && Array.isArray(L.at_m[0]);
  const pts = multi ? L.at_m : [L.at_m || [0, 0]];
  const setPts = list => { L.at_m = list.length === 1 ? list[0] : list; };
  const ptRows = pts.map((p, i) => h('div', { class: 'pt-row' }, h('span', { class: 'pn' }, i + 1),
    numIn(() => (multi ? L.at_m[i] : L.at_m || [0, 0])[0], x => { const q = (Array.isArray(L.at_m[0]) ? L.at_m : [L.at_m]).map(a => a.slice()); q[i][0] = round(x, 3); setPts(q); }),
    numIn(() => (multi ? L.at_m[i] : L.at_m || [0, 0])[1], x => { const q = (Array.isArray(L.at_m[0]) ? L.at_m : [L.at_m]).map(a => a.slice()); q[i][1] = round(x, 3); setPts(q); }),
    h('button', { class: 'mini', disabled: pts.length < 2, onclick: () => { pushUndo(); const q = pts.slice(); q.splice(i, 1); setPts(q); changed(true); } }, '×')));
  const byClock = L.on_from != null;
  const mode = h('select', {}, h('option', { value: 'dark' }, 'когда темно'), h('option', { value: 'clock' }, 'по часам'));
  mode.value = byClock ? 'clock' : 'dark';
  mode.addEventListener('change', () => { pushUndo(); if (mode.value === 'clock') { L.on_from = 19; L.on_to = 6.5; } else { delete L.on_from; delete L.on_to; } changed(true); });
  return section('Свет', h('div', { class: 'checks' }, on),
    h('div', { class: 'pts' }, h('div', { class: 'pt-row head' }, h('span', { class: 'pn' }, '№'), h('span', {}, 'X, м'), h('span', {}, 'Y, м'), h('span', {})), ptRows),
    h('button', { class: 'mini wide', onclick: () => { pushUndo(); setPts([...pts.map(p => p.slice()), [round(pts[pts.length - 1][0] + 1), pts[pts.length - 1][1]]]); changed(true); } }, '＋ ещё пятно света'),
    hint('Где светлое пятно на земле (жёлтые ромбы на холсте — тянутся мышью). Обычно под плафоном.'),
    num('Радиус', () => L.radius_m, x => { L.radius_m = x; }, { unit: 'м', min: 0.5, step: 0.5 }),
    row('Цвет', colorIn(() => L.color, v => { L.color = v; })),
    num('Яркость', () => L.intensity ?? 1, x => { L.intensity = Math.max(0, round(x, 2)); }, { min: 0, max: 1.5, step: 0.05 }),
    row('Горит', mode),
    byClock ? num('С (час)', () => L.on_from, x => { L.on_from = Math.max(0, Math.min(23.99, x)); }, { min: 0, max: 23.99, step: 0.5 }) : '',
    byClock ? num('До (час)', () => L.on_to, x => { L.on_to = Math.max(0, Math.min(23.99, x)); }, { min: 0, max: 23.99, step: 0.5 }) : '',
    byClock ? hint('Через полночь — например, с 19 до 6.5 (6:30).') : '',
    num('Мигает', () => L.flicker || 0, x => { if (x > 0) L.flicker = Math.min(1, round(x, 2)); else delete L.flicker; }, { min: 0, max: 1, step: 0.05 }),
    hint('Доля времени, когда старый фонарь гаснет: 0 — не мигает, 0.3 — заметно. Экземпляр на карте может задать своё (light.flicker).'));
}

function sectionIssues(it) {
  const list = issues(it.id);
  const box = h('section', { id: 'issues' }, h('h3', {}, 'Проверка'));
  if (!list.length) box.append(h('p', { class: 'ok' }, '✔ Ошибок нет'));
  for (const i of list) box.append(h('p', { class: 'issue ' + i.level }, (i.level === 'error' ? '✖ ' : '⚠ ') + i.where.replace(it.id + ' › ', '').replace(it.id, '') + (i.where === it.id ? '' : ': ') + i.msg));
  return box;
}
function renderIssues() {
  const it = cur(), old = $('#issues');
  if (it && old) old.replaceWith(sectionIssues(it));
}

function sectionJson(it) {
  const ta = h('textarea', { spellcheck: false, rows: 12 });
  const det = h('details', {}, h('summary', {}, 'JSON (для опытных)'), ta,
    h('div', { class: 'btns' }, h('button', { class: 'mini', onclick: () => {
      let a;
      try { a = JSON.parse(ta.value); } catch (e) { return alert('Ошибка в JSON: ' + e.message); }
      if (!a || typeof a !== 'object' || Array.isArray(a)) return alert('Нужен объект { … }');
      pushUndo(); it.a = a; E.sel = null; changed(true); toast('JSON применён');
    } }, 'Применить'), h('button', { class: 'mini', onclick: () => { ta.value = pretty(canonical(clone(it.a)), '', true); } }, 'Обновить')));
  det.addEventListener('toggle', () => { if (det.open) ta.value = pretty(canonical(clone(it.a)), '', true); });
  return h('section', {}, det);
}

// ---------- верхняя панель, вид ----------
function updateTitle() {
  const d = dirty();
  $('#state').textContent = d ? '● есть несохранённые правки' : 'сохранено';
  $('#state').classList.toggle('dirty', d);
  const b = $('#saveBtn');
  b.textContent = E.serverSave ? 'Сохранить в игру' : 'Сохранить…';
  b.title = E.serverSave ? 'Записать data/objects.json и проверить (Ctrl+S)' : 'Редактор открыт без play.py: сохраню в выбранный файл или скачаю (Ctrl+S)';
  document.title = (d ? '● ' : '') + 'Ассеты — Район 404';
}
function renderViewBar() {
  const o = E.opt;
  const tg = (key, label, title) => { const c = h('input', { type: 'checkbox' }); c.checked = !!o[key];
    c.addEventListener('change', () => { o[key] = c.checked; saveOpts(); draw(); }); return h('label', { class: 'toggle', title }, c, ' ', label); };
  const hour = h('input', { type: 'range', min: 0, max: 24, step: 0.25, value: o.hour, class: 'hour' });
  hour.addEventListener('input', () => { o.hour = +hour.value % 24; saveOpts(); draw(); });
  const ground = h('select', {}, h('option', { value: 'sidewalk' }, 'тротуар'), h('option', { value: 'asphalt' }, 'у дороги'), h('option', { value: 'grass' }, 'газон'), h('option', { value: 'none' }, 'тёмный'));
  ground.value = o.ground;
  ground.addEventListener('change', () => { o.ground = ground.value; saveOpts(); draw(); });
  const bar = $('#viewbar');
  bar.innerHTML = '';
  bar.append(
    h('span', { class: 'vb-l' }, '☀'), hour, h('span', { id: 'dayInfo', class: 'vb-info' }),
    h('button', { class: 'mini', title: 'Полдень', onclick: () => { o.hour = 13; hour.value = 13; saveOpts(); draw(); } }, 'день'),
    h('button', { class: 'mini', title: 'Полночь', onclick: () => { o.hour = 0; hour.value = 0; saveOpts(); draw(); } }, 'ночь'),
    h('span', { class: 'sep' }),
    tg('broken', 'сломанный', 'Показать вид сломанного'), tg('collider', 'твёрдость'), tg('light', 'свет'), tg('refs', 'человек и машина', 'Для масштаба'), tg('grid', 'сетка'), tg('snap', 'шаг 5 см', 'Привязка к 5 см (Shift — без привязки)'),
    h('span', { class: 'sep' }), h('span', { class: 'vb-l' }, 'фон'), ground,
    h('span', { class: 'sep' }),
    h('button', { class: 'mini', title: 'Вписать (F)', onclick: fitView }, '⤢'));
}
// Камера для псевдо-3D: откуда смотрим на объект (точка на «пульте»); в игре это положение объекта на экране
function renderCamPad() {
  const pad = $('#campad'), dot = pad.querySelector('.dot'), R = 300;
  const place = () => { dot.style.left = (50 - E.opt.cam.x / R * 50) + '%'; dot.style.top = (50 - E.opt.cam.y / R * 50) + '%'; };
  place();
  const move = e => {
    const r = pad.getBoundingClientRect();
    const x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - .5) * 2)), y = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - .5) * 2));
    E.opt.cam = { x: Math.round(-x * R), y: Math.round(-y * R) }; place(); saveOpts(); draw();
  };
  pad.onpointerdown = e => { pad.setPointerCapture(e.pointerId); move(e); pad.onpointermove = move; };
  pad.onpointerup = () => { pad.onpointermove = null; };
  pad.ondblclick = () => { E.opt.cam = { x: 0, y: 0 }; place(); saveOpts(); draw(); };
}
function saveOpts() { try { localStorage.setItem('r404.assets.view.v1', JSON.stringify(E.opt)); } catch (e) { /* ignore */ } }
function loadOpts() { try { const o = JSON.parse(localStorage.getItem('r404.assets.view.v1') || 'null'); if (o) Object.assign(E.opt, o, { broken: false }); } catch (e) { /* ignore */ } }

let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2800); }

function renderAll() { renderList(); renderProps(); updateTitle(); draw(); }

// ---------- клавиатура ----------
window.addEventListener('keydown', e => {
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && e.code === 'KeyS') { e.preventDefault(); save(); return; }
  if (e.target.matches('input, textarea, select')) { if (e.key === 'Escape') e.target.blur(); return; }
  if (ctrl && e.code === 'KeyZ') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (ctrl && e.code === 'KeyY') { e.preventDefault(); redo(); return; }
  if (ctrl && e.code === 'KeyD') { e.preventDefault(); shapeOp('dup'); return; }
  if (e.code === 'Space') { E.space = true; e.preventDefault(); return; }
  const st = e.shiftKey ? 0.5 : 0.05;
  switch (e.code) {
    case 'Delete': case 'Backspace': e.preventDefault(); shapeOp('del'); break;
    case 'ArrowLeft': e.preventDefault(); nudge(-st, 0); break;
    case 'ArrowRight': e.preventDefault(); nudge(st, 0); break;
    case 'ArrowUp': e.preventDefault(); nudge(0, -st); break;
    case 'ArrowDown': e.preventDefault(); nudge(0, st); break;
    case 'BracketRight': shapeOp('up'); break;
    case 'BracketLeft': shapeOp('down'); break;
    case 'KeyF': fitView(); break;
    case 'Escape': E.sel = null; renderProps(); draw(); break;
  }
});
window.addEventListener('keyup', e => { if (e.code === 'Space') E.space = false; });
window.addEventListener('resize', draw);
window.addEventListener('beforeunload', e => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });

document.addEventListener('click', e => {
  const b = e.target.closest('[data-cmd]');
  if (!b) return;
  ({ new: newAsset, dup: duplicateAsset, del: deleteAsset, undo, redo, save,
    download: () => { try { download('objects.json', buildText()); } catch (err) { alert(err.message); } },
    revert: () => { if (dirty() && confirm('Отменить все несохранённые правки и перечитать data/objects.json?')) { localStorage.removeItem(DRAFT_KEY); location.reload(); } },
  })[b.dataset.cmd]?.();
});
$('#search').addEventListener('input', renderList);

loadOpts();
renderViewBar();
renderCamPad();
load();
