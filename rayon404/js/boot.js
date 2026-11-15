// «Район 404» — загрузчик: данные (data/*.json), языки (locales/*.xml), затем файлы игры по порядку.
// Модуль: может ждать загрузки (await) до старта игры.
'use strict';
// ---------- ДАННЫЕ ИГРЫ: rayon404/data/*.json (описание полей — data/README.md) ----------
function dataFail(msg){const d=document.createElement('pre');d.style.cssText='position:fixed;inset:0;z-index:99;margin:0;padding:24px;background:#1a0d0d;color:#ffb3b3;font:15px/1.5 monospace;white-space:pre-wrap;overflow:auto';
  d.textContent='Ошибка в файлах данных (rayon404/data):\n\n'+msg;document.body.appendChild(d);}
const DATA=await(async()=>{
  const req={vehicles:['palettes','vehicles'],weapons:['weapons'],law:['max_stars','star_cooldown','cars_by_stars','foot_cap_by_stars','dispatch','default_unit','shooter','units'],
    factions:['gangs','bandits'],peds:['health','shirts','skins'],traffic:['civilian_cars','street_gangs'],pickups:['medkit','armor','ammo_box']};
  const out={},err=[];
  await Promise.all(Object.keys(req).map(async n=>{
    try{const r=await fetch('data/'+n+'.json',{cache:'no-cache'});if(!r.ok)throw new Error('HTTP '+r.status);out[n]=await r.json();
      for(const k of req[n])if(out[n][k]==null)err.push(n+'.json: нет поля «'+k+'»');}
    catch(e){err.push(n+'.json: '+e.message);}}));
  if(err.length){dataFail(err.join('\n'));throw new Error('data: '+err.join('; '));}
  return out;})();
// ---------- ЯЗЫКИ: rayon404/locales/*.xml (формат — locales/README.md) ----------
// t('группа.id', {подстановки}) — строка на текущем языке; чего нет в нём — берётся из языка по умолчанию.
// Язык: ?lang=en в адресе, иначе выбранный в меню (localStorage), иначе язык браузера, иначе default из locales.xml.
const I18N=await(async()=>{
  const xml=async f=>{const r=await fetch('locales/'+f,{cache:'no-cache'});if(!r.ok)throw new Error(f+': HTTP '+r.status);
    const d=new DOMParser().parseFromString(await r.text(),'application/xml'),pe=d.querySelector('parsererror');
    if(pe)throw new Error(f+': ошибка XML — '+pe.textContent.replace(/\s+/g,' ').trim().slice(0,300));return d;};
  const PLURAL=new Set(['zero','one','two','few','many','other']),ser=new XMLSerializer(),norm=s=>s.replace(/\s+/g,' ').trim();
  function parse(doc,file){const root=doc.documentElement;if(root.tagName!=='locale')throw new Error(file+': корневой тег должен быть <locale>');
    const map=new Map(),id=root.getAttribute('id');
    for(const g of root.children)for(const e of g.children){const key=g.tagName+'.'+e.getAttribute('id');
      if(e.tagName==='list')map.set(key,{list:[...e.children].map(x=>norm(x.textContent))});
      else if(e.tagName==='s'){const kids=[...e.children];
        if(kids.length&&kids.every(k=>PLURAL.has(k.tagName))){const p={};for(const k of kids)p[k.tagName]=norm(k.textContent);map.set(key,{plural:p});}
        else map.set(key,{text:norm(e.textContent),html:[...e.childNodes].map(n=>ser.serializeToString(n)).join('').trim()});}}
    return{id,title:root.getAttribute('title')||id,selfTitle:root.getAttribute('selfTitle')||id,map,pr:new Intl.PluralRules(id)};}
  try{
    const man=(await xml('locales.xml')).documentElement,files=[...man.children].filter(e=>e.tagName==='locale');
    const list=await Promise.all(files.map(async e=>{const f=e.getAttribute('file');const L=parse(await xml(f),f);
      if(L.id!==e.getAttribute('id'))throw new Error(f+': id="'+L.id+'", а в locales.xml — "'+e.getAttribute('id')+'"');return L;}));
    const by=Object.fromEntries(list.map(L=>[L.id,L])),def=by[man.getAttribute('default')]||list[0];
    let lang=new URLSearchParams(location.search).get('lang');
    if(!by[lang]){try{lang=localStorage.getItem('r404lang');}catch(_){lang=null;}}
    if(!by[lang]){const nav=(navigator.language||'').slice(0,2).toLowerCase();lang=by[nav]?nav:def.id;}
    return{list,def,cur:by[lang],lang};
  }catch(e){dataFail(e.message);throw e;}})();
const missingKeys=new Set();
function tEntry(key){let L=I18N.cur,v=L.map.get(key);if(v===undefined){L=I18N.def;v=L.map.get(key);}
  if(v===undefined&&!missingKeys.has(key)){missingKeys.add(key);console.warn('Нет строки «'+key+'» ни в '+I18N.cur.id+', ни в '+I18N.def.id);}return[v,L];}
function t(key,vars){const[v,L]=tEntry(key);if(!v)return key;let s=v.text;
  if(v.plural){const p=v.plural;s=p[L.pr.select(vars&&vars.n)]??p.other??p.many??Object.values(p)[0];}else if(v.list)s=v.list.join(' ');
  return vars?s.replace(/\{(\w+)\}/g,(m,k)=>k in vars?vars[k]:m):s;}
t.list=key=>{const[v]=tEntry(key);return v&&v.list?v.list:[];};
t.html=key=>{const[v]=tEntry(key);return v&&v.html!=null?v.html:key;};
document.documentElement.lang=I18N.cur.id;
for(const el of document.querySelectorAll('[data-i18n]'))el.textContent=t(el.dataset.i18n);
for(const el of document.querySelectorAll('[data-i18n-html]'))el.innerHTML=t.html(el.dataset.i18nHtml);
{const box=document.getElementById('langs');
  if(I18N.list.length>1){const lb=document.createElement('span');lb.textContent=t('menu.language')+':';box.appendChild(lb);
    for(const L of I18N.list){const b=document.createElement('button');b.textContent=L.selfTitle;b.title=L.title;if(L===I18N.cur)b.className='on';
      b.onclick=()=>{try{localStorage.setItem('r404lang',L.id);}catch(_){}const u=new URL(location.href);u.searchParams.set('lang',L.id);location.href=u.href;};box.appendChild(b);}}}

// ---------- ЗАГРУЗКА ИГРЫ ----------
// Остальной код — обычные скрипты, которые делят глобальные переменные. Они грузятся строго по порядку:
// каждый следующий файл может пользоваться тем, что объявили предыдущие. Новый файл — добавь сюда.
const GAME_FILES=[
  'core.js',
  'world/roads.js',
  'world/buildings.js',
  'world/collision.js',
  'world/paths.js',
  'data.js',
  'state.js',
  'vehicles.js',
  'peds.js',
  'weapons.js',
  'cops.js',
  'player.js',
  'spawn.js',
  'missions/taxi.js',
  'missions/patrol.js',
  'gangs.js',
  'population.js',
  'input.js',
  'update.js',
  'render/vehicles.js',
  'render/world.js',
  'render/hud.js',
  'ui/bigmap.js',
  'ui/garage.js',
  'main.js'
];
Object.assign(window,{DATA,I18N,t,dataFail});
const ver=Date.now();                                 // чтобы после правки файла браузер не взял старую копию
for(const f of GAME_FILES)
  await new Promise((ok,fail)=>{const s=document.createElement('script');s.src='js/'+f+'?v='+ver;s.onload=ok;
    s.onerror=()=>{dataFail('Не загрузился js/'+f);fail(new Error('js/'+f));};document.body.appendChild(s);});
