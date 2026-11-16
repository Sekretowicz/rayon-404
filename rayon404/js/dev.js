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
function devHeal(){player.hp=100;player.armor=100;player.burn=0;toast(t('dev.healed'),'#6dff8a',1.2);}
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
  devPanel.appendChild(devH(t('dev.spawn')));
  const sel=devEl('select',{onchange:()=>{devCarType=sel.value;try{localStorage.setItem('r404devcar',sel.value);}catch(_){}}});
  for(const id of Object.keys(SPECS))sel.appendChild(devEl('option',{value:id,textContent:SPECS[id].name,selected:id===devCarType}));
  sel.addEventListener('keydown',e=>e.stopPropagation());
  devPanel.appendChild(devRow([sel,devB(t('dev.spawn_btn'),()=>devSpawn(devCarType))]));
  devPanel.appendChild(devH(t('dev.teleport')));
  const tp=PLACES.map(p=>devB(p.name(),()=>devTeleport(p.get(),p.name())));
  tp.push(devB(t('map.waypoint'),()=>waypoint?devTeleport(waypoint,t('map.waypoint')):toast(t('dev.no_waypoint'),'#ccc',2)));
  if(mission)tp.push(devB(t('map.deliver'),()=>devTeleport(mission,t('map.deliver'))));
  devPanel.appendChild(devRow(tp));
}
function devOpen(v){if(!DEV.on)return;DEV.open=v==null?!DEV.open:v;devBuild();}
devBtn.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();devOpen();});
addEventListener('keydown',e=>{if(e.code==='Backquote'&&!e.repeat&&DEV.on){devOpen();e.preventDefault();}});
setInterval(()=>{if(DEV.on&&DEV.open&&!devPanel.matches(':hover')&&document.activeElement.tagName!=='SELECT')devBuild();},700);   // обновить подсветку звёзд и список мест

// ---------- ПЕРЕКЛЮЧАТЕЛЬ В МЕНЮ ----------
{const box=document.getElementById('devrow');
  pickRow('devrow',t('menu.dev'),[false,true].map(v=>({name:t(v?'dev.on':'dev.off'),on:DEV.on===v,go:e=>{
    DEV.on=v;try{localStorage.setItem('r404dev',v?'1':'0');}catch(_){}if(!v)Object.assign(DEV,{god:false,noWanted:false,hold:false,tpClick:false,open:false});
    for(const b of box.querySelectorAll('button'))b.classList.toggle('on',b===e.currentTarget);devBuild();}})));}
devBuild();
