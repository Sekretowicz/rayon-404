// «Район 404» — загрузчик: данные (data/*.json), языки (locales/*.xml), затем файлы игры по порядку.
// Модуль: может ждать загрузки (await) до старта игры.
'use strict';
// ?seed=N — зерно случая мира, читает core.js (RNG, R()).
// ?simtest=1 — проверка симуляции (dbg.sim): чистый старт, сохранения игрока не читаются и не перезаписываются
if(/[?&]simtest=1/.test(location.search)){Storage.prototype.getItem=()=>null;Storage.prototype.setItem=Storage.prototype.removeItem=()=>{};}
// ---------- ЗАГРУЗКА ФАЙЛОВ ----------
// Все файлы берутся через fetch с cache:'no-cache': браузер держит копию, но каждый раз спрашивает сервер, не изменился ли файл
// (ответ «304 — не изменился» почти бесплатный). Так после правки сразу видна новая версия, а без правки ничего не качается заново.
const fetchText=f=>fetch(f,{cache:'no-cache'}).then(r=>{if(!r.ok)throw new Error(f+': HTTP '+r.status);return r.text();});
// выполнить текст как обычный скрипт (общая глобальная область); sourceURL — чтобы в консоли и отладчике было имя файла
function runScript(src,file){const s=document.createElement('script');s.textContent=src+'\n//# sourceURL='+new URL(file,location.href).href;document.body.appendChild(s);}
// карта (?map=имя, MAP_ID — index.html) и файлы игры (GAME_FILES ниже) качаются сразу и параллельно, а выполняются потом строго по порядку
const MAP_SRC=window.MAP_ID&&window.MAP_ID!=='random'?fetchText('maps/'+window.MAP_ID+'.js').catch(e=>{console.warn('карта: '+e.message);return null;}):Promise.resolve(null);
// ---------- ЗАГРУЗКА ИГРЫ ----------
// Остальной код — обычные скрипты, которые делят глобальные переменные. Они грузятся строго по порядку:
// каждый следующий файл может пользоваться тем, что объявили предыдущие. Новый файл — добавь сюда.
const GAME_FILES=[
  'core.js',
  'world/roads.js',
  'world/buildings.js',
  'world/collision.js',
  'world/levels.js',
  'world/paths.js',
  'data.js',
  'state.js',
  'occupants.js',
  'vehicles.js',
  'carai.js',
  'peds.js',
  'weapons.js',
  'engine.js',
  'horn.js',
  'water.js',
  'sink.js',
  'tank.js',
  'heli.js',
  'jet.js',
  'fire.js',
  'cops.js',
  'player.js',
  'boarding.js',
  'spawn.js',
  'roadblocks.js',
  'army.js',
  'metro.js',
  'edge.js',
  'cyberdemon.js',
  'dialog.js',
  'billiards.js',
  'poker.js',
  'fights.js',
  'hell.js',
  'bfg.js',
  'plasma.js',
  'heavy.js',
  'freeze.js',
  'missions/registry.js',
  'missions/taxi.js',
  'missions/ride.js',
  'missions/patrol.js',
  'missions/paramedic.js',
  'missions/firefighter.js',
  'missions/burglar.js',
  'missions/race.js',
  'missions/mafia.js',
  'gangs.js',
  'metroscenes.js',
  'story.js',
  'missions/escort.js',
  'missions/heist.js',
  'missions/tail.js',
  'missions/club.js',
  'population.js',
  'input.js',
  'cmd.js',
  'update.js',
  'render/vehicles.js',
  'render/world.js',
  'render/light.js',
  'objects.js',
  'parked.js',
  'trees.js',
  'repaint.js',
  'stores.js',
  'mansion.js',
  'render/hud.js',
  'render/cards.js',
  'ui/bigmap.js',
  'ui/garage.js',
  'save.js',
  'pause.js',
  'ui/saves.js',
  'start.js',
  'dev.js',
  'debug.js',
  'aitest.js',
  'output.js',
  'main.js'
];
const GAME_SRC=new Map(GAME_FILES.map(f=>[f,fetchText('js/'+f)]));
for(const p of GAME_SRC.values())p.catch(()=>{});      // ошибку покажет цикл ниже, по порядку
// ---------- ДАННЫЕ ИГРЫ: data/*.json (описание полей — data/README.md) ----------
function dataFail(msg){const d=document.createElement('pre');d.style.cssText='position:fixed;inset:0;z-index:99;margin:0;padding:24px;background:#1a0d0d;color:#ffb3b3;font:15px/1.5 monospace;white-space:pre-wrap;overflow:auto';
  d.textContent='Ошибка в файлах данных (data):\n\n'+msg;document.body.appendChild(d);}
const DATA=await(async()=>{
  const req={vehicles:['palettes','vehicles'],weapons:['weapons'],law:['max_stars','star_cooldown','lose_star_after_s','seen_distance','gain_div_by_stars','witness','roadkill','cops_vs_gangs','beat','cars_by_stars','foot_cap_by_stars','dispatch','default_unit','shooter','units'],
    factions:['gangs','bandits'],peds:['health','speed_scale','shirts','skins','temper','talk'],traffic:['civilian_cars','street_gangs'],pickups:['medkit','armor','ammo_box','star'],
    fire:['fires','burning','swimming','dispatch'],daytime:['day_minutes','start_hour','ambient','lights_on_below','lights'],camera:['presets','zoom_limits','mouse_move','auto_zoom'],jobs:['paramedic','firefighter','burglar'],metro:['lines','viaduct','train','ride','sound','lights'],objects:['format','version','objects'],levels:['join_m','ramp_entry_m','edge_sight_m','ramp_speed_mps'],edge:['fade_m','max_alpha','text_at','volume','ease_s'],story:['missions','cutscenes'],cyberdemon:['hp','radius_m','speed_mps','turn_rad_s','reward','stomp','spawn','fire','rocket'],hell:['cell_m','mobs','map','reward'],dialogs:['ui','npcs','shops'],mansion:['style','maps'],billiards:['table','ball','physics','input','ai','cue','colors'],poker:['table','stakes','timing','opponents','ai','colors'],races:['rules','races'],fights:['schedule','timing','bets','ring','combat','fighters']};
  const out={},err=[];
  await Promise.all(Object.keys(req).map(async n=>{
    try{const r=await fetch('data/'+n+'.json',{cache:'no-cache'});if(!r.ok)throw new Error('HTTP '+r.status);out[n]=await r.json();
      for(const k of req[n])if(out[n][k]==null)err.push(n+'.json: нет поля «'+k+'»');}
    catch(e){err.push(n+'.json: '+e.message);}}));
  if(err.length){dataFail(err.join('\n'));throw new Error('data: '+err.join('; '));}
  return out;})();
// ---------- ЯЗЫКИ: locales/*.xml (формат — locales/README.md) ----------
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
    return{id,title:root.getAttribute('title')||id,selfTitle:root.getAttribute('selfTitle')||id,flag:root.getAttribute('flag')||'',map,pr:new Intl.PluralRules(id)};}
  try{
    const man=(await xml('locales.xml')).documentElement,files=[...man.children].filter(e=>e.tagName==='locale');
    const list=await Promise.all(files.map(async e=>{const f=e.getAttribute('file');const L=parse(await xml(f),f);
      if(L.id!==e.getAttribute('id'))throw new Error(f+': id="'+L.id+'", а в locales.xml — "'+e.getAttribute('id')+'"');return L;}));
    const by=Object.fromEntries(list.map(L=>[L.id,L])),def=by[man.getAttribute('default')]||list[0];
    let lang=new URLSearchParams(location.search).get('lang');
    if(!by[lang]){try{lang=localStorage.getItem('r404lang');}catch(_){lang=null;}}
    if(lang==='kz')lang='kk';                        // старый код казахского (до перехода на ISO 639: kk)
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

// ---------- КАРТА ----------
// реальная карта (maps/имя.js выкладывает window.CITYMAP) нужна до меню и до файлов игры; нет файла — процедурный город
{const src=await MAP_SRC;if(src)runScript(src,'maps/'+window.MAP_ID+'.js');}

// ---------- МЕНЮ: ВЫБОР КАРТЫ И ЯЗЫКА ----------
// Карты — maps/maps.json (названия — locales, группа <maps>), языки — locales/locales.xml.
// Выбор меняет параметры адреса (?map=…&lang=…) и перезагружает страницу: карта грузится до старта игры.
function pickRow(boxId,label,items){const box=document.getElementById(boxId);box.textContent='';if(items.length<2)return;
  const lb=document.createElement('span');lb.textContent=label;box.appendChild(lb);
  for(const it of items){const b=document.createElement('button');if(it.on)b.className='on';if(it.tip)b.title=it.tip;
    if(it.icon){const i=document.createElement('span');i.className='ico';i.textContent=it.icon;b.appendChild(i);}
    const n=document.createElement('span');n.textContent=it.name;b.appendChild(n);
    if(it.note){const s=document.createElement('small');s.textContent=it.note;b.appendChild(s);}
    b.onclick=it.go;box.appendChild(b);}}
const goWith=(k,v)=>{const u=new URL(location.href);if(v==null)u.searchParams.delete(k);else u.searchParams.set(k,v);location.href=u.href;};
const MAPS=await fetch('maps/maps.json',{cache:'no-cache'}).then(r=>r.ok?r.json():Promise.reject(new Error('HTTP '+r.status)))
  .then(j=>j.maps||[]).catch(e=>{console.warn('maps/maps.json: '+e.message);return[];});
const mapsRow=()=>{const cur=window.CITYMAP?window.MAP_ID:(MAPS.find(m=>m.procedural)||{}).id;   // MAP_ID — index.html (без ?map — карта по умолчанию)
  pickRow('maps',t('menu.map'),MAPS.map(m=>({icon:m.icon,name:t('maps.'+m.id),note:I18N.cur.map.has('maps.'+m.id+'_note')||I18N.def.map.has('maps.'+m.id+'_note')?t('maps.'+m.id+'_note'):'',
    on:m.id===cur,go:()=>goWith('map',m.id)})));};
// Язык меняется на лету (без перезагрузки): setLang(id) подменяет I18N.cur, перекрашивает подписи страницы и зовёт I18N.hooks
// (файлы игры кладут туда свои обновления: названия машин/оружия/банд, меню паузы…). Хуки читают новый язык через t().
const langsRow=(boxId='langs')=>pickRow(boxId,t('menu.language'),I18N.list.map(L=>({icon:L.flag,name:L.selfTitle,tip:L.title,on:L===I18N.cur,go:()=>setLang(L.id)})));
I18N.hooks=[];
function i18nPage(){document.documentElement.lang=I18N.cur.id;
  for(const el of document.querySelectorAll('[data-i18n]'))el.textContent=t(el.dataset.i18n);
  for(const el of document.querySelectorAll('[data-i18n-html]'))el.innerHTML=t.html(el.dataset.i18nHtml);}
function setLang(id){const L=I18N.list.find(x=>x.id===id);if(!L||L===I18N.cur)return;
  I18N.cur=L;I18N.lang=id;try{localStorage.setItem('r404lang',id);}catch(_){}
  const u=new URL(location.href);if(u.searchParams.has('lang')){u.searchParams.set('lang',id);history.replaceState(null,'',u.href);}   // ?lang= в адресе перебивает выбор — держим его в ногу
  i18nPage();mapsRow();langsRow();
  for(const h of I18N.hooks){try{h();}catch(e){console.warn('смена языка:',e);}}}
mapsRow();langsRow();
// флаги-эмодзи: в Windows их нет в системном шрифте (видно буквы «RU»), поэтому подгружаем Noto Color Emoji
// только с нужными символами (параметр text=). Без интернета останутся буквы — играть это не мешает.
{const flags=I18N.list.map(L=>L.flag).join('');
  if(flags){const l=document.createElement('link');l.rel='stylesheet';l.href='https://fonts.googleapis.com/css2?family=Noto+Color+Emoji&text='+encodeURIComponent(flags);document.head.appendChild(l);}}

// ---------- ЗАПУСК ИГРЫ: файлы GAME_FILES (скачаны в начале) — по порядку ----------
Object.assign(window,{DATA,I18N,t,dataFail,pickRow,setLang,langsRow});   // pickRow — строки выбора в меню (start.js, dev.js)
for(const[f,src]of GAME_FILES.map(f=>[f,GAME_SRC.get(f)])){
  let code;try{code=await src;}catch(e){dataFail('Не загрузился js/'+f+' ('+e.message+')');throw e;}
  runScript(code,'js/'+f);}
