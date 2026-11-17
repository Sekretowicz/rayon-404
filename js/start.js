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
const PLACES=[
  {id:'hospital',name:()=>t('map.hospital'),get:()=>HOSP},
  {id:'police',name:()=>t('map.police'),get:()=>COPS},
  {id:'repaint',name:()=>t('map.repaint'),get:()=>GARAGE},   // первая мастерская (SHOPS[0])
  {id:'base',name:()=>t('map.base'),get:baseSpot},
  {id:'random',name:()=>t('map.random'),get:randomSpot},
].filter(p=>p.id!=='base'||BASES.length);           // военная часть есть только на реальной карте с landuse=military

// ---------- ТЕЛЕПОРТ ----------
// Пешком — на тротуар рядом с точкой, в машине — вместе с машиной на ближайшую дорогу.
// Вокруг новой точки сразу появляются машины и люди, а всё, что осталось далеко позади, убирает population().
function teleportTo(x,y){
  const c=player.car;
  if(c){const q=nearest(x,y);c.x=q.x;c.y=q.y;c.vx=c.vy=0;c.a=Math.atan2(q.ty,q.tx);player.x=c.x;player.y=c.y;}
  else{if(solidCircle(x,y,7)){const s=sidewalkNear(x,y);x=s.x;y=s.y;}player.x=x;player.y=y;player.swim=false;lvReset(player);}
  bustT=0;joy=null;cam.x=player.x;cam.y=player.y;
  for(let i=0;i<14;i++)spawnCar(150,1300,false);
  for(let i=0;i<30;i++)spawnPed(60,1100);
  population();
  if(Math.hypot(COPS.x-player.x,COPS.y-player.y)<900)stationCars(true);
}
// машина у тротуара в точке spot (как машины у больницы в main.js); ds — сдвиг вдоль улицы
function parkAt(type,spot,ds=0){
  const e=EDGES[spot.e],sd=spot.side,sp=SPECS[type],o=sd*(e.hw-Math.max(11,sp.h/2+1));
  const p=pointAt(e,clamp(spot.s+ds,e.ta+sp.w/2,Math.max(e.ta+sp.w/2,e.len-e.tb-sp.w/2)));
  const c=makeCar(type,p[0]-p[3]*o,p[1]+p[2]*o,Math.atan2(p[3],p[2])+(sd<0?PI:0),null);cars.push(c);return c;
}

// ---------- ВЫБОР СТАРТА В МЕНЮ ----------
// Запоминается (localStorage r404start). Не у больницы — рядом ставим спорткар, чтобы было на чём уехать.
let startPlace='hospital';
try{const v=localStorage.getItem('r404start');if(PLACES.some(p=>p.id===v))startPlace=v;}catch(_){}
{const box=document.getElementById('starts');
  pickRow('starts',t('menu.start'),PLACES.map(p=>({name:p.name(),on:p.id===startPlace,go:e=>{
    startPlace=p.id;try{localStorage.setItem('r404start',p.id);}catch(_){}
    for(const b of box.querySelectorAll('button'))b.classList.toggle('on',b===e.currentTarget);}})));}
document.getElementById('play').addEventListener('click',()=>{   // после обработчика в input.js (state уже 'play')
  if(startPlace==='hospital')return;
  const P=PLACES.find(p=>p.id===startPlace),s=P&&P.get();if(!s)return;
  teleportTo(s.x,s.y);
  if(SPECS.sport&&s.e!=null){try{parkAt('sport',s,40);}catch(_){}}
});
