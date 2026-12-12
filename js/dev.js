// «Район 404» — режим разработчика: бессмертие, розыск, оружие, машины, телепорт.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- РЕЖИМ РАЗРАБОТЧИКА ----------
// Включается в главном меню (или ?dev=1 в адресе). Панель — клавиша ` (Ё) или кнопка DEV вверху экрана.
// Флаги лежат в DEV (state.js), их проверяют hurtPlayer (peds.js), addWanted/wantedAtLeast (state.js), damageCar (vehicles.js).
const devPanel=document.getElementById('dev'),devBtn=document.getElementById('devBtn');

function devToggle(key){
  DEV[key]=!DEV[key];
  if(key==='noWanted'&&DEV.noWanted){wanted=0;calm=0;bustT=0;}
  toast(t('dev.'+key)+': '+t(DEV[key]?'dev.on':'dev.off'),'#c9a6ff',1.4);devBuild();
}
// вызывается в начале update()
function devTick(){
  if(!DEV.on)return;
  if(DEV.noWanted){wanted=0;bustT=0;}
  if(DEV.hold&&stars()>0)calm=0;                       // звёзды не гаснут, даже если копы потеряли
  if(DEV.god&&player.burn>0)player.burn=0;
}
function devStars(n){
  const was=DEV.noWanted;DEV.noWanted=false;
  if(n<=0){wanted=0;calm=0;bustT=0;}else{wanted=n+.05;calm=0;starCD=STAR_GAP[n]||0;}
  if(was&&n>0)toast(t('dev.noWanted')+': '+t('dev.off'),'#c9a6ff',1.4);
  devBuild();
}
function devClearCops(){
  wanted=0;calm=0;bustT=0;
  cars=cars.filter(c=>c===player.car||!(c.police&&(c.driver==='ai'||c.rb||c.called)));
  peds=peds.filter(p=>!p.cop||p.soldier);resetRoadblocks();tracers=[];
  toast(t('dev.cops_cleared'),'#9fe39f',1.4);
}
function devHeal(){player.hp=player.maxHp;player.armor=player.maxArmor;player.burn=0;toast(t('dev.healed'),'#6dff8a',1.2);}
function devWeapons(){
  for(const id of GUN_ORDER)if(id!=='fist'){giveWeapon(id,WEAPONS[id].clip*10);}
  toast(t('dev.armed'),'#ffd23a',1.4);
}
function devRepair(){
  const c=player.car;if(!c){toast(t('toast.no_car'),'#ccc',1);return;}
  c.hp=c.spec.hp;c.burnT=-1;c.flat=false;toast(t('dev.repaired'),'#7fb4ff',1.2);
}
// машина перед игроком (пешком) или рядом на дороге; DEV.drive — сразу за руль
function devSpawn(type){
  const sp=SPECS[type];if(!sp)return;
  if(sp.jet){devJet();return;}                       // истребитель — не машина игрока: звено на вертолёт (jet.js)
  let c=null;
  if(!player.car){const d=sp.w/2+20,x=player.x+Math.cos(player.a)*d,y=player.y+Math.sin(player.a)*d,r=Math.max(sp.w,sp.h)/2;
    if(!solidCircle(x,y,sp.h/2)&&!cars.some(o=>!o.dead&&Math.hypot(o.x-x,o.y-y)<r+carRad(o))){c=makeCar(type,x,y,player.a,null);cars.push(c);}}
  if(!c){const s=sidewalkNear(player.x,player.y);for(const ds of[60,-60,140,-140,240]){
    const p=parkAt(type,s,ds);if(!cars.some(o=>o!==p&&!o.dead&&Math.hypot(o.x-p.x,o.y-p.y)<carRad(o)+carRad(p)-4)){c=p;break;}cars.pop();}}
  if(!c){toast(t('dev.no_place'),'#ff6b6b',1.4);return;}
  if(DEV.drive&&state==='play'){
    if(player.car){const o=player.car;o.driver=null;player.car=null;}
    c.driver='player';player.car=c;player.x=c.x;player.y=c.y;c.looted=true;carName=sp.name;carNameT=2.2;}
  else toast(sp.name,'#c9a6ff',1.2);
}
function devTeleport(spot,label){
  if(!spot){toast(t('dev.no_place'),'#ff6b6b',1.4);return;}
  if(state!=='play'){toast(t('dev.not_now'),'#ccc',1.2);return;}
  teleportTo(spot.x,spot.y);toast('→ '+label,'#c9a6ff',1.4);
}

// ---------- ВИТРИНА МАШИН (для правки их вида) ----------
// Все машины из SPECS крупно, на своём холсте поверх игры (игра на паузе). Мигалки живые; переключатели: задний ход,
// водитель (мигалки, маячки, люди в кабриолете), разбитые, ракурс (вверх / вправо / наискось / вращение), масштаб.
// Клик по машине — она одна во весь экран, ещё клик — снова все. Esc — закрыть.
// «↻ Код машин» — перечитать js/render/vehicles.js без перезагрузки страницы (см. devReload): правишь файл → жмёшь → видишь.
// Из консоли: carShowcase() или carShowcase('post'). Рисует обычной drawCar, на время подменяя глобальный ctx (core.js) своим.
const SC={open:false,el:null,bar:null,wrap:null,cv:null,g:null,cars:[],solo:null,rev:false,drv:true,dead:false,view:0,scale:3,t:0,prev:0,raf:0};
const SC_VIEWS=[-PI/2,0,-PI/4,null],SC_VIEW_ICONS=['↑','→','↗','⟳'];   // перед машины: вверх, вправо, наискось, вращение
function carShowcase(solo){
  if(!SC.el)scBuild();
  SC.open=true;SC.solo=SPECS[solo]?solo:null;SC.el.style.display='flex';SC.prev=performance.now();
  scMake();scBar();cancelAnimationFrame(SC.raf);SC.raf=requestAnimationFrame(scFrame);
}
function scClose(){if(!SC.open)return;SC.open=false;SC.el.style.display='none';cancelAnimationFrame(SC.raf);last=performance.now();}
// машины создаются с водителем-ИИ, чтобы в открытых были люди; дальше водитель включается переключателем.
// У машины с вариациями (vehicles.json › variants) — по клетке на каждую
// у машины с шансом открытого верха (convertible) — ещё одна клетка без крыши
function scMake(){const mk=(id,v,op)=>{const c=makeCar(id,0,0,0,'ai',v,op);c.siren=true;return c;};
  SC.cars=Object.keys(SPECS).flatMap(id=>{const vs=Object.keys(SPECS[id].variants||{'':0}),l=vs.map(v=>mk(id,v,SPECS[id].convertible?false:null));if(SPECS[id].convertible)l.push(mk(id,vs[0],true));return l;});}
function scBuild(){
  SC.el=devEl('div',{id:'devsc'});SC.bar=devEl('div',{className:'bar'});SC.wrap=devEl('div',{className:'wrap'});
  SC.cv=devEl('canvas');SC.g=SC.cv.getContext('2d');SC.wrap.appendChild(SC.cv);SC.el.append(SC.bar,SC.wrap);document.body.appendChild(SC.el);
  SC.cv.addEventListener('click',e=>{
    if(SC.solo){SC.solo=null;scBar();return;}
    const r=SC.cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
    const c=SC.cars.find(c=>c._cell&&x>=c._cell[0]&&x<c._cell[0]+c._cell[2]&&y>=c._cell[1]&&y<c._cell[1]+c._cell[3]);
    if(c){SC.solo=c.type;scBar();}});
  addEventListener('keydown',e=>{if(SC.open&&e.code==='Escape'){scClose();e.preventDefault();}});
}
function scBar(){
  const tg=(k,label)=>devB(label,()=>{SC[k]=!SC[k];scBar();},SC[k]);
  SC.bar.textContent='';
  SC.bar.append(devEl('b',{textContent:t('dev.showcase')}),tg('rev',t('dev.sc_reverse')),tg('drv',t('dev.sc_driver')),tg('dead',t('dev.sc_dead')),
    devB(t('dev.sc_view')+' '+SC_VIEW_ICONS[SC.view],()=>{SC.view=(SC.view+1)%SC_VIEWS.length;scBar();}),
    devB('−',()=>{SC.scale=Math.max(1,SC.scale-.5);scBar();}),devEl('span',{className:'sc',textContent:'×'+SC.scale}),devB('+',()=>{SC.scale=Math.min(10,SC.scale+.5);scBar();}),
    devB(t('dev.sc_reload'),devReload),devB('✕',scClose),devEl('span',{className:'hint',textContent:SC.msg||t('dev.sc_hint'),style:'color:'+(SC.err?'#ff6b6b':SC.msg?'#9fe39f':'')}));
}
function scFrame(now){
  if(!SC.open)return;SC.raf=requestAnimationFrame(scFrame);
  SC.t+=Math.min(.05,(now-SC.prev)/1000);SC.prev=now;
  const list=SC.solo?SC.cars.filter(c=>c.type===SC.solo):SC.cars,ang=SC_VIEWS[SC.view]??SC.t*.8;
  let L=0,W=0;for(const c of list){L=Math.max(L,c.spec.w);W=Math.max(W,c.spec.h);}
  // клетка в единицах машины: при виде «вверх» машина стоит, «вправо» — лежит, иначе — квадрат по длине
  const cw0=SC.view===0?W+24:SC.view===1?L+16:L+12,ch0=SC.view===0?L+14:SC.view===1?W+24:L+12;
  const vw=SC.wrap.clientWidth,vh=SC.wrap.clientHeight,lab=18;
  const S=SC.solo?Math.max(1,Math.min((vw-20)/cw0,(vh-lab-20)/ch0)):SC.scale,cw=cw0*S,ch=ch0*S+lab;
  const cols=Math.max(1,Math.floor(vw/cw)),rows=Math.ceil(list.length/cols),ox=(vw-cols*cw)/2;
  const dpr=Math.min(2,devicePixelRatio||1),pw=vw,ph=Math.max(vh,rows*ch+8);
  if(SC.cv.width!==Math.round(pw*dpr)||SC.cv.height!==Math.round(ph*dpr)){SC.cv.width=Math.round(pw*dpr);SC.cv.height=Math.round(ph*dpr);SC.cv.style.width=pw+'px';SC.cv.style.height=ph+'px';}
  const g=SC.g;g.setTransform(dpr,0,0,dpr,0,0);g.fillStyle='#4b4e53';g.fillRect(0,0,pw,ph);
  const keep=ctx,t0=time;ctx=g;time=SC.t;   // drawCar рисует в глобальный ctx — подставляем свой холст; мигалки — по своим часам
  try{
    list.forEach((c,i)=>{
      const x=ox+(i%cols+.5)*cw,y=Math.floor(i/cols)*ch+4+ch0*S/2;
      c.a=ang;c.x=0;c.y=0;c.dead=SC.dead;c.driver=SC.drv?'ai':null;
      const v=SC.rev?-1:0;c.vx=Math.cos(ang)*v;c.vy=Math.sin(ang)*v;
      g.save();g.translate(x,y);g.scale(S,S);drawCar(c);g.restore();
      g.fillStyle='#e6e0f5';g.font='12px system-ui';g.textAlign='center';g.textBaseline='top';g.fillText(c.spec.name+' · '+c.type+(c.variant?' · '+c.variant:'')+(c.open&&c.spec.convertible?' · cabrio':''),x,y+ch0*S/2);
      c._cell=[x-cw/2,y-ch0*S/2,cw,ch];});
  }finally{ctx=keep;time=t0;}
}
// перечитать файл с рисованием без перезагрузки страницы: код выполняется заново, и все его функции верхнего уровня
// заменяют глобальные (их ищут по строкам «function имя» в начале строки). Константы файла (CAR_DRAW и т.п.) живут в новой копии
// и видны её функциям, а глобальные остаются старыми — поэтому годится для файлов, которые другим отдают только функции (render/vehicles.js).
async function devReload(path='js/render/vehicles.js'){
  try{
    const src=await (await fetch(path+'?t='+Date.now(),{cache:'no-store'})).text();
    const names=[...src.matchAll(/^function\s+(\w+)/gm)].map(m=>m[1]);
    const mod=new Function(src+'\n;return{'+names.join(',')+'};')();
    for(const k of names)window[k]=mod[k];
    SC.msg=t('dev.sc_reloaded')+' ('+names.length+')';SC.err=false;if(SC.open){scMake();scBar();}
    toast(t('dev.sc_reloaded')+' ('+names.length+')','#9fe39f',1.4);
  }catch(e){console.error(e);SC.msg=t('dev.sc_reload_err')+': '+e.message;SC.err=true;if(SC.open)scBar();toast(t('dev.sc_reload_err')+': '+e.message,'#ff6b6b',5);}
}

// ---------- ПАНЕЛЬ ----------
let devCarType=null;try{devCarType=localStorage.getItem('r404devcar');}catch(_){}
if(!SPECS[devCarType])devCarType=Object.keys(SPECS)[0];
function devEl(tag,props,kids){const e=document.createElement(tag);Object.assign(e,props||{});for(const k of kids||[])e.appendChild(k);return e;}
const devB=(label,fn,on)=>devEl('button',{textContent:label,className:on?'on':'',onclick:e=>{e.stopPropagation();fn();}});
const devH=txt=>devEl('div',{className:'h',textContent:txt});
const devRow=kids=>devEl('div',{className:'row'},kids);
function devBuild(){
  devBtn.style.display=DEV.on?'block':'none';
  devBtn.textContent=t('dev.button')+(DEV.god?' ♥':'')+(DEV.noWanted?' ☆':'');
  devBtn.classList.toggle('on',DEV.open);
  devPanel.style.display=DEV.on&&DEV.open?'block':'none';
  if(!DEV.on||!DEV.open)return;
  devPanel.textContent='';
  devPanel.appendChild(devEl('div',{className:'top'},[devEl('b',{textContent:t('dev.title')}),devB('✕',()=>{DEV.open=false;devBuild();})]));
  devPanel.appendChild(devEl('div',{className:'hint',textContent:t(isCoarse()?'dev.hint_touch':'dev.hint_keys')}));
  devPanel.appendChild(devRow(['god','noWanted','hold','drive','tpClick'].map(k=>devB(t('dev.'+k),()=>devToggle(k),DEV[k]))));
  devPanel.appendChild(devH(t('dev.stars')));
  const st=[];for(let n=0;n<=MAXSTARS;n++)st.push(devB(n?n+'★':'0',()=>devStars(n),stars()===n&&!(n===0&&DEV.noWanted)));
  st.push(devB(t('dev.clear_cops'),devClearCops));
  devPanel.appendChild(devRow(st));
  devPanel.appendChild(devH(t('dev.player')));
  devPanel.appendChild(devRow([devB(t('dev.heal'),devHeal),devB(t('dev.weapons'),devWeapons),
    devB('+$1000',()=>{money+=1000;addFloat(player.x,player.y,'+$1000','#6dff8a');}),devB(t('dev.repair'),devRepair)]));
  devPanel.appendChild(devRow([devB(t('dev.hell_won'),()=>{devHellWon();devBuild();},hellClears>0),devB(t('dev.hell_go'),()=>{devHell();devBuild();})]));
  devShiftRows();                                   // флаги наград смен в машинах (data/jobs.json › rewards)
  devPanel.appendChild(devH(t('dev.time')+' · '+clockText()));
  devPanel.appendChild(devRow([0,5.5,8,12,19,20.5,22].map(h=>devB(String(h|0).padStart(2,'0')+':'+(h%1?'30':'00'),()=>{setClock(h);devBuild();}))));
  devPanel.appendChild(devRow([0,1,10,60,300].map(v=>devB(v?'×'+v:'⏸',()=>{CLOCK.speed=v;devBuild();},CLOCK.speed===v))));
  devPanel.appendChild(devH(t('dev.spawn')));
  const sel=devEl('select',{onchange:()=>{devCarType=sel.value;try{localStorage.setItem('r404devcar',sel.value);}catch(_){}}});
  for(const id of Object.keys(SPECS))sel.appendChild(devEl('option',{value:id,textContent:SPECS[id].name,selected:id===devCarType}));
  sel.addEventListener('keydown',e=>e.stopPropagation());
  devPanel.appendChild(devRow([sel,devB(t('dev.spawn_btn'),()=>devSpawn(devCarType)),devB(t('dev.heli'),devHeli),devB(t('dev.jet'),devJet)]));
  devPanel.appendChild(devRow([devB(t('dev.showcase'),()=>carShowcase()),devB(t('dev.sc_reload'),()=>devReload())]));
  devStoryRows();                                   // миссии и кат-сцены из data/story.json (story.js)
  devPanel.appendChild(devH(t('dev.teleport')));
  const tp=PLACES.map(p=>devB(p.name(),()=>devTeleport(p.get(),p.name())));
  tp.push(devB(t('map.waypoint'),()=>waypoint?devTeleport(waypoint,t('map.waypoint')):toast(t('dev.no_waypoint'),'#ccc',2)));
  devPanel.appendChild(devRow(tp));
}
// флаги смен в машинах: по кнопке на награду из jobs.json › rewards; подсвечена — награда получена. Клик ставит или снимает флаг.
// Скорая, пожарный, патруль хранят награду в игроке (maxHp / fireproof, nitro / maxArmor), такси и грабитель — счётчик в localStorage.
function devShiftDone(r){
  const e=r.effect;
  if(e.op==='max_hp')return player.maxHp>=e.value;
  if(e.op==='max_armor')return player.maxArmor>=e.value;
  if(e.op==='fireproof')return !!player.fireproof;
  if(e.op==='nitrogen')return !!player.nitro;
  if(e.op==='unlock_car')return taxiRides>=r.at;
  if(e.op==='akimbo')return burgCratesTotal>=r.at;
  return false;
}
const devShiftName=id=>({paramedic:t('dev.shift_paramedic'),firefighter:t('dev.shift_firefighter'),patrol:t('dev.shift_patrol'),taxi:t('dev.shift_taxi'),burglar:t('dev.shift_burglar')})[id]||id;
function devShiftSet(r,on){
  const e=r.effect;
  if(e.op==='max_hp'){player.maxHp=on?e.value:100;player.hp=Math.min(player.hp,player.maxHp);if(on)player.hp=player.maxHp;}
  else if(e.op==='max_armor'){player.maxArmor=on?e.value:100;player.armor=Math.min(player.armor,player.maxArmor);if(on)player.armor=player.maxArmor;}
  else if(e.op==='fireproof'){player.fireproof=on;if(on)player.burn=0;}
  else if(e.op==='nitrogen')player.nitro=on;
  else if(e.op==='unlock_car'){taxiRides=on?Math.max(taxiRides,r.at):0;try{localStorage.setItem('r404taxiRides',taxiRides);}catch(_){}civWeights=null;}
  else if(e.op==='akimbo'){burgCratesTotal=on?Math.max(burgCratesTotal,r.at):0;try{localStorage.setItem('r404burgCrates',burgCratesTotal);}catch(_){}}
  toast(devShiftName(r.mission)+': '+(on?'✓':'✗'),on?'#6dff8a':'#ccc',1.5);
}
function devShiftRows(){
  const rs=REWARDS.filter(r=>r.mission&&['max_hp','max_armor','fireproof','nitrogen','unlock_car','akimbo'].includes(r.effect.op));if(!rs.length)return;
  devPanel.appendChild(devH(t('dev.shifts')));
  devPanel.appendChild(devRow(rs.map(r=>{const on=devShiftDone(r);return devB((on?'✓ ':'')+devShiftName(r.mission)+(r.effect.op==='nitrogen'?' N₂':''),()=>{devShiftSet(r,!on);devBuild();},on);})));
}
// сюжет: кнопка на каждую миссию (подсвечена идущая; ✓ — пройдена) и кат-сцену; запуск сразу, поверх идущей
function devStoryRows(){
  const ms=Object.keys(STORY_DATA.missions).filter(storyAvailable),cs=Object.keys(STORY_DATA.cutscenes);if(!ms.length&&!cs.length)return;
  devPanel.appendChild(devH(t('dev.story')+(STORY.id&&STORY.main?' · '+STORY.id:'')));
  // переключение: игрока переносит к точке запуска миссии (если она есть), текущая миссия прерывается; подпись — название, id в подсказке
  const go=id=>{const p=storyStartPos(id);if(p&&state==='play')teleportTo(p.x,p.y);storyStart(id,true);devBuild();};
  const cur=ms.indexOf(STORY.main?STORY.id:null),step=d=>go(ms[(cur+d+ms.length*2)%ms.length]);
  const sel=devEl('select',{onchange:()=>{if(sel.value)go(sel.value);}});
  sel.appendChild(devEl('option',{value:'',textContent:'—',selected:cur<0}));
  for(const id of ms){const m=STORY_DATA.missions[id];sel.appendChild(devEl('option',{value:id,textContent:(STORY.done.has(id)?'✓ ':'')+(m.title?t(m.title):id)+' ('+id+')',selected:STORY.main&&STORY.id===id}));}
  sel.addEventListener('keydown',e=>e.stopPropagation());
  devPanel.appendChild(devRow([sel,devB('◀',()=>step(-1)),devB('▶',()=>step(1)),devB(t('dev.story_stop'),()=>{storyAbort();devBuild();})]));
  if(cs.length)devPanel.appendChild(devRow([...cs.map(id=>devB('🎬 '+id,()=>{cutscenePlay(id);devBuild();},STORY.cutId===id)),devB(t('dev.story_skip'),cutSkip)]));
}
function devOpen(v){if(!DEV.on)return;DEV.open=v==null?!DEV.open:v;devBuild();}
devBtn.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();devOpen();});
addEventListener('keydown',e=>{if(e.code==='Backquote'&&!e.repeat&&DEV.on){devOpen();e.preventDefault();}});
setInterval(()=>{if(DEV.on&&DEV.open&&!devPanel.matches(':hover')&&document.activeElement.tagName!=='SELECT')devBuild();},700);   // обновить подсветку звёзд и список мест

// ---------- ПЕРЕКЛЮЧАТЕЛЬ В МЕНЮ ----------
const devMenuRow=()=>{const box=document.getElementById('devrow');
  pickRow('devrow',t('menu.dev'),[false,true].map(v=>({name:t(v?'dev.on':'dev.off'),on:DEV.on===v,go:e=>{
    DEV.on=v;try{localStorage.setItem('r404dev',v?'1':'0');}catch(_){}if(!v)Object.assign(DEV,{god:false,noWanted:false,hold:false,tpClick:false,open:false});
    for(const b of box.querySelectorAll('button'))b.classList.toggle('on',b===e.currentTarget);devBuild();}})));};
devBuild();devMenuRow();I18N.hooks.push(()=>{devMenuRow();devBuild();});
