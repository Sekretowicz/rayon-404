// «Район 404» — состояние игры, игрок, точки на карте, розыск.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
let cars=[],peds=[],parts=[],decals=[],cash=[],floats=[];
let money=0,wanted=0,calm=0,bustT=0,shake=0,dt=0,time=0,hurtFlash=0;
let carName='',carNameT=0;
let state='menu',stateT=0,toastMsg='',toastT=0,toastCol='#fff',streetName='';
function sidewalkNear(x,y){const q=nearest(x,y),e=EDGES[q.e],s=clamp(q.s,e.ta+10,e.len-e.tb-10),side=((x-q.x)*-q.ty+(y-q.y)*q.tx)>=0?1:-1,p=pointAt(e,s),o=side*(e.hw+SW*.5);return{x:p[0]-p[3]*o,y:p[1]+p[2]*o,e:e.id,s,side};}
const MW=CM?CM.meta.width*PXM:W,MH=CM?CM.meta.height*PXM:W;
// реальная карта большая: участок и перекраска — в паре километров от центра (главной больницы), а не по углам карты
const HUB=CM?sidewalkNear(MW*.5,MH*.5):sidewalkNear(C.x+RING[1]+UM(10),C.y+UM(60));
// больницы: на реальной карте — здания с building=hospital (b.hosp, world/buildings.js), вход — тротуар у здания;
// на процедурной — главная у центра и ещё две в дальних районах. Нет ни одной — одна в центре (HUB).
// HOSP — главная (ближе всех к центру): старт игры. Умер — очнёшься в ближайшей (nearestHospital)
const HOSPITALS=(()=>{const out=[],hb=(x,y,r)=>{let best=null,bd=r;for(const b of buildings){const d=Math.hypot(b.cx-x,b.cy-y)-b.rad;if(d<bd){bd=d;best=b;}}return best;};
  if(CM){for(const b of buildings)if(b.hosp!==undefined&&inBound(b.cx,b.cy)){const A=buildingAnchor(b);out.push(Object.assign(sidewalkNear(A.x,A.y),{b,name:b.hosp,ax:A.x,ay:A.y}));};}
  else{const add=p=>{const b=hb(p.x,p.y,UM(40));if(b)b.hosp='';out.push(Object.assign(p,{b,name:''}));};add(HUB);
    const cand=buildings.filter(b=>b.addr&&b.hw>UM(20));   // ещё две — самые далёкие от уже выбранных (без случайности: карта та же — и больницы те же)
    for(let k=0;k<2&&cand.length;k++){let best=null,bd=0;for(const b of cand){const d=Math.min(...out.map(h=>Math.hypot(h.x-b.cx,h.y-b.cy)));if(d>bd){bd=d;best=b;}}
      if(!best)break;best.hosp='';out.push(Object.assign(sidewalkNear(best.cx,best.cy),{b:best,name:''}));}}
  if(!out.length)out.push(Object.assign(HUB,{b:null,name:''}));
  out.sort((a,b)=>Math.hypot(a.x-HUB.x,a.y-HUB.y)-Math.hypot(b.x-HUB.x,b.y-HUB.y));return out;})();
const HOSP=HOSPITALS[0];
function nearestHospital(x,y){let best=HOSP,bd=1e18;for(const h of HOSPITALS){const d=Math.hypot(h.x-x,h.y-y);if(d<bd){bd=d;best=h;}}return best;}
const COPS=CM?sidewalkNear(clamp(HUB.x-9000*WS,0,MW),clamp(HUB.y+6000*WS,0,MH)):sidewalkNear(MW*.15,MH*.82);
// перекраска — у ворот автомастерской (SHOPS, buildings.js); x, y — перед воротами, e, s, side — ближайший тротуар (для parkAt)
const shopSpot=S=>({...sidewalkNear(S.apron[0],S.apron[1]),x:S.apron[0],y:S.apron[1]});
const GARAGE=SHOPS.length?shopSpot(SHOPS[0]):CM?sidewalkNear(clamp(HUB.x+8000*WS,0,MW),clamp(HUB.y-6000*WS,0,MH)):sidewalkNear(MW*.82,MH*.28);
// ворота ближайшей мастерской к точке (стрелка в розыске, миникарта)
const garageNear=(x,y)=>{const S=nearestShop(x,y);return S?{x:S.apron[0],y:S.apron[1]}:GARAGE;};
const player={x:HOSP.x,y:HOSP.y,z:0,lv:null,a:0,hp:100,maxHp:100,fireproof:false,armor:0,maxArmor:100,car:null,punch:0,step:0,
  gun:'fist',weapons:{},cd:0,rl:0,flash:0};          // maxHp — растёт наградой парамедика, maxArmor — патруля, fireproof — пожарного; weapons: id -> {clip, ammo}; cd — пауза до выстрела, rl — перезарядка
// стартовый пистолет лежит на тротуаре у больницы (появляется снова, если ствола у игрока нет)
const GUNSPOT=(()=>{const e=EDGES[HOSP.e],s=clamp(HOSP.s+UM(50),e.ta+10,e.len-e.tb-10),p=pointAt(e,s),o=HOSP.side*(e.hw+SW*.5);return{x:p[0]-p[3]*o,y:p[1]+p[2]*o};})();
const cam={x:player.x,y:player.y,z:1};
// режим разработчика (панель — dev.js): god — бессмертие, noWanted — розыск не растёт, hold — звёзды не гаснут,
// drive — созданная машина сразу с игроком за рулём, tpClick — клик по большой карте телепортирует
const DEV={on:false,open:false,god:false,noWanted:false,hold:false,drive:true,tpClick:false};
try{DEV.on=localStorage.getItem('r404dev')==='1';}catch(_){}
if(new URLSearchParams(location.search).get('dev')==='1')DEV.on=true;
const stars=()=>Math.floor(wanted);

const paint=p=>({col:p[0],col2:p[1]});              // окраска: основной и вторичный цвет
// армия: экипаж (troops, cab) — только у машины с водителем-ИИ, пустая стоит пустой
// вариация (vehicles.json › variants): случайная по весам, vr — задать явно (витрина); open — открытый верх (видно, кто сидит)
function makeCar(type,x,y,a,driver,vr,op){const s=SPECS[type],v=s.variants?(s.variants[vr]?vr:pickWeighted(s.weights)):null;   // op — открытый верх: true/false задаёт сам (витрина), без него — по variants › open_top или convertible (50 на 50)
  return seatCrew({type,spec:s,variant:v,open:op!=null?!!op:!!(v&&s.variants[v].open)||(s.convertible&&Math.random()<.5),x,y,a,vx:0,vy:0,...paint(pickOne(s.colors)),hp:s.hp,driver,police:isLaw(type),troops:type==='army'&&driver&&driver!=='player'?Math.min(UNITS.army.crew,s.seats-UNITS.army.cab):0,cab:type==='army'&&driver&&driver!=='player'?UNITS.army.cab:0,e:-1,dir:1,path:null,pi:0,tIdx:0,ns:0,ne:-1,ndir:1,turnAng:0,wx:x,wy:y,routeOk:false,chaseMode:false,stuck:0,rev:0,revN:0,gone:false,wait:0,ign:0,burnT:-1,dead:false,deadT:0});}
// кто сидит в машине: drv — как выглядит водитель-ИИ, pax — пассажиры (переднее правое, заднее левое, заднее правое…).
// У гражданской машины с водителем-ИИ — случайное число пассажиров (traffic.json › passengers), не больше мест (seats − 1).
// Видно их только в машине с открытым верхом; при угоне все выходят
const HAIR=['#1a1a1a','#3b2a20','#5a3a22','#8a5a2b','#c9a24e','#e3d3a0','#7a7a7a','#a8402a'];
const crewLook=()=>({shirt:SHIRT[R()*SHIRT.length|0],skin:SKIN[R()*SKIN.length|0],hair:HAIR[R()*HAIR.length|0]});
function seatCrew(c){c.drv=crewLook();
  const n=c.driver==='ai'&&!c.police?Math.min(+pickWeighted(PAX_W),c.spec.seats-1):0;c.pax=Array.from({length:n},crewLook);return c;}
function mkPed(x,y){return{x,y,a:0,e:-1,s:0,side:1,dir:1,stk:0,hp:PEDS.health,dead:false,flee:0,fx:0,fy:0,vx:0,vy:0,step:R()*9,shirt:SHIRT[R()*SHIRT.length|0],skin:SKIN[R()*SKIN.length|0],hair:HAIR[R()*HAIR.length|0],dt:0,z:0,lv:null,brave:R(),talkCd:2+R()*8,gest:0,punch:0};}   // z, lv — высота и опора (world/levels.js); brave — смелость (peds.json › temper), talkCd — через сколько заговорит, gest — машет руками (0…1)
function toast(m,c='#fff',tv=2.4){toastMsg=m;toastCol=c;toastT=tv;}
function addFloat(x,y,txt,col,sz=16,life=1.3){floats.push({x,y,txt,col,life,sz});}   // sz — размер шрифта в px мира (реплики людей — мельче)
function puff(x,y,col,n,spd,life,r){for(let i=0;i<n;i++)parts.push({x,y,vx:(R()-.5)*spd,vy:(R()-.5)*spd,life:life*(.6+R()*.6),ml:life,col,r:r*(.6+R()*.8)});}
// звёзды по одной: чем выше розыск, тем больше надо натворить, и после новой звезды — пауза (6×звёзд с),
// пока прогресс не начисляется вовсе
let starCD=0,roadKills=0;                          // roadKills — недавно сбитые без свидетелей-копов (law.json › roadkill), гаснут со временем
const STAR_GAP=LAW.star_cooldown;
// розыск не ниже n звёзд (стрельба по копам — сразу две)
function wantedAtLeast(n){if(DEV.noWanted||stars()>=n||cyberBrawl())return;wanted=n+.05;calm=0;starCD=STAR_GAP[n];toast('★'.repeat(n)+'  '+(t.list('wanted.by_stars')[n]||''),'#ffd23a',2);}
// serious — тяжкое: убийство силовика или уничтоженная спецтехника. Остальное (сбитые прохожие, угоны, стрельба)
// поднимает розыск только до LAW.minor_max_stars звёзд, дальше лишь не даёт полиции успокоиться
function addWanted(v,serious=false){if(DEV.noWanted||cyberBrawl())return;const before=stars();calm=0;
  if(starCD>0)return;                            // пауза после новой звезды / подобранной звезды снятия: прогресс не идёт
  if(!serious&&before>=MINOR_MAX)return;         // с MINOR_MAX звёзд — только убийство силовика и уничтоженная спецтехника
  v/=LAW.gain_div_by_stars[before];
  let cap=before+1.5;                            // за одно событие — максимум одна звезда
  if(!serious)cap=Math.min(cap,MINOR_MAX+.95);
  wanted=Math.min(MAXSTARS+.99,cap,wanted+v);if(wanted<before)wanted=before;
  if(stars()>before)starCD=STAR_GAP[stars()];
  if(stars()>before)toast('★'.repeat(stars())+'  '+(t.list('wanted.by_stars')[stars()]||''),'#ffd23a',2);}
