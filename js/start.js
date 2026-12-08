// «Район 404» — стартовая точка (выбор в меню) и телепорт.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- МЕСТА НА КАРТЕ ----------
// Точки, куда можно встать в начале игры и телепортироваться из режима разработчика (dev.js).
// get() — точка на тротуаре {x,y,e,s,side} (как HOSP), null — такого места на этой карте нет.
function baseSpot(){
  if(!BASES.length)return null;
  const b=BASES[0];let cx=0,cy=0;for(const p of b.P){cx+=p[0];cy+=p[1];}
  return sidewalkNear(cx/b.P.length,cy/b.P.length);
}
function randomSpot(){
  for(let i=0;i<300;i++){const e=EDGES[R()*EDGES.length|0];if(!e||e.len<UM(40))continue;
    const p=pointAt(e,e.len*(.2+R()*.6));if(!inBound(p[0],p[1]))continue;
    const s=sidewalkNear(p[0],p[1]);if(!solidCircle(s.x,s.y,7))return s;}
  return HOSP;
}
// стартовая станция метро (data/metro.json › lines › <карта> › start_station): у входа в вестибюль или павильон
const START_STATION=CM&&METRO.lines[window.MAP_ID]?METRO.lines[window.MAP_ID].start_station:null;
function metroSpot(){
  if(!METRO_GEO)return null;
  const S=METRO_GEO.stations.find(q=>q.id===START_STATION);if(!S)return null;
  const d=S.doors[0]||(S.ents.find(q=>q.pav)||{}).pav;if(!d)return sidewalkNear(S.x,S.y);
  return{...sidewalkNear(d.dx,d.dy),x:d.dx,y:d.dy};          // x, y — у двери; e, s, side — ближайший тротуар (для parkAt)
}
const PLACES=[
  {id:'last',name:()=>t('map.last'),get:()=>{const p=savedSpot();return p&&sidewalkNear(p.x,p.y);}},   // где закончили в прошлый раз (save.js)
  {id:'metro',name:()=>t('metro.'+START_STATION),get:metroSpot},
  {id:'hospital',name:()=>t('map.hospital'),get:()=>HOSP},
  {id:'police',name:()=>t('map.police'),get:()=>COPS},
  {id:'repaint',name:()=>t('map.repaint'),get:()=>GARAGE},   // первая мастерская (SHOPS[0])
  {id:'base',name:()=>t('map.base'),get:baseSpot},
  {id:'random',name:()=>t('map.random'),get:randomSpot},
  {id:'hell',name:()=>t('hell.place'),get:()=>metroSpot()||HOSP},   // отладка: начать игру сразу в аду (только в режиме разработчика)
].filter(p=>(p.id!=='last'||savedSpot())&&(p.id!=='base'||BASES.length)&&(p.id!=='metro'||START_STATION)&&(p.id!=='hell'||DEV.on));   // военная часть — только на реальной карте с landuse=military, метро — где задана start_station

// ---------- ТЕЛЕПОРТ ----------
// Пешком — на тротуар рядом с точкой, в машине — вместе с машиной на ближайшую дорогу.
// Вокруг новой точки сразу появляются машины и люди, а всё, что осталось далеко позади, убирает population().
function teleportTo(x,y){
  jackStop();player.lie=false;player.tumble=0;
  const c=player.car;
  if(c){const q=nearest(x,y);c.x=q.x;c.y=q.y;c.vx=c.vy=0;c.a=Math.atan2(q.ty,q.tx);player.x=c.x;player.y=c.y;}
  else{if(solidCircle(x,y,7)){const s=sidewalkNear(x,y);x=s.x;y=s.y;}player.x=x;player.y=y;player.swim=false;lvReset(player);}
  bustT=0;joy=null;cam.x=SIMVIEW.x=player.x;cam.y=SIMVIEW.y=player.y;
  for(let i=0;i<14;i++)spawnCar(150,1300,false);
  for(let i=0;i<30;i++)spawnPed(60,1100);
  population();
  if(Math.hypot(COPS.x-player.x,COPS.y-player.y)<900)stationCars(true);
  parkedCars(true);
}
// машина у тротуара в точке spot (как машины у больницы в main.js); ds — сдвиг вдоль улицы
function parkAt(type,spot,ds=0){
  const e=EDGES[spot.e],sd=spot.side,sp=SPECS[type],o=sd*(e.hw+sp.h/2+1);   // на тротуаре, у бордюра
  const p=pointAt(e,clamp(spot.s+ds,e.ta+sp.w/2,Math.max(e.ta+sp.w/2,e.len-e.tb-sp.w/2)));
  const c=makeCar(type,p[0]-p[3]*o,p[1]+p[2]*o,Math.atan2(p[3],p[2])+(sd<0?PI:0),null);cars.push(c);return c;
}

// ---------- ВЫБОР СТАРТА В МЕНЮ ----------
// Запоминается (localStorage r404start). По умолчанию — станция метро, если она есть на карте, иначе больница.
let startPlace=PLACES[0].id;
try{const v=localStorage.getItem('r404start');if(PLACES.some(p=>p.id===v))startPlace=v;else if(PLACES[0].id==='last')startPlace='last';}catch(_){}   // выбора нет, а сохранение есть — «Продолжить»
const startRow=()=>{const box=document.getElementById('starts');
  pickRow('starts',t('menu.start'),PLACES.map(p=>({name:p.name(),on:p.id===startPlace,go:e=>{
    startPlace=p.id;try{localStorage.setItem('r404start',p.id);}catch(_){}
    for(const b of box.querySelectorAll('button'))b.classList.toggle('on',b===e.currentTarget);}})));};
startRow();I18N.hooks.push(startRow);   // язык сменили — названия мест старта заново
document.getElementById('play').addEventListener('click',()=>{   // после обработчика в input.js (state уже 'play')
  if(startPlace==='hell'){const s=metroSpot()||HOSP;teleportTo(s.x,s.y);hellEnter({x:player.x,y:player.y});return;}   // сразу в ад (hell.js)
  if(startPlace==='hospital')return;
  const P=PLACES.find(p=>p.id===startPlace),s=P&&P.get();if(!s)return;
  teleportTo(s.x,s.y);
});
