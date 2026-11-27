// «Район 404» — машины в воде: вязнут, тонут, исчезают.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- МАШИНЫ В ВОДЕ ----------
// Вода в маске — клетка 2 (collision.js). Так же помечен и запас за краем реальной карты, но там вода «ненастоящая»:
// для машин это стена, как раньше (carHits в vehicles.js). Настоящая вода не держит машину: она заезжает,
// вязнет (CARWATER.drag, потолок CARWATER.max — по доле корпуса над водой). У берега — мелко: машина вязнет, но не тонет
// (так танк переезжает речку вброд). Тонет, только когда почти весь корпус над водой и до берега дальше CARWATER.shore:
// c.sink растёт от 0 до 1 за CARWATER.time секунд, игрока выкидывает в воду, сесть нельзя (player.js), потом машина удаляется.
const SINK_PTS=[[0,0],...CPTS.map(p=>[p[0]*.9,p[1]*.9])];   // центр + углы и середины сторон, чуть внутрь корпуса
const LAKE_CACHE=new Map();
// настоящая вода (не запас за краем карты); inBound — многоугольник, поэтому ответ запоминаем по клеткам 8×8 px
function isLake(x,y){
  if(maskAt(x,y)!==2)return false;if(!BOUND.length)return true;
  const key=((x>>3)&0xffff)*65536+((y>>3)&0xffff);let v=LAKE_CACHE.get(key);
  if(v===undefined){if(LAKE_CACHE.size>40000)LAKE_CACHE.clear();v=inBound(x,y);LAKE_CACHE.set(key,v);}
  return v;}
// доля корпуса над водой: 0…1
function carWetFrac(c){const ca=Math.cos(c.a),sa=Math.sin(c.a),hw=c.spec.w/2,hh=c.spec.h/2;let n=0;
  for(const p of SINK_PTS){const lx=p[0]*hw,ly=p[1]*hh;if(isLake(c.x+ca*lx-sa*ly,c.y+sa*lx+ca*ly))n++;}
  return n/SINK_PTS.length;}
// вызывается из carPhysics после расчёта скорости, до перемещения
function carInWater(c,k){
  const f=c.sink?1:carWetFrac(c);c.wf=f;if(!f)return;
  const W=CARWATER,keep=Math.pow(1-W.drag*f*(c.sink?2:1),k);c.vx*=keep;c.vy*=keep;c.av=(c.av||0)*keep;
  const cap=c.spec.max+(W.max-c.spec.max)*f,v=Math.hypot(c.vx,c.vy);
  if(v>cap){c.vx*=cap/v;c.vy*=cap/v;}
  if(v>.4&&!c.sink&&R()<.5*k)splash(c.x+(R()-.5)*c.spec.w*.6,c.y+(R()-.5)*c.spec.h*.6,1);   // брызги от корпуса
  if(!c.sink&&f>=W.frac&&deepWater(c))startSinking(c);
  if(c.sink){c.sink=Math.min(1,c.sink+dt/W.time);
    if(R()<.25*k)puff(c.x+(R()-.5)*c.spec.w*.7,c.y+(R()-.5)*c.spec.h*.7,'#d8f0ff',1,.6,.7,2);   // пузыри
    if(c.sink>=1){c.sunk=true;splash(c.x,c.y,8);}}
}
// до берега дальше CARWATER.shore? Лучи из центра машины во все стороны; ответ держим 0.2 с, чтобы не считать каждый кадр
const SHORE_DIRS=Array.from({length:16},(_,i)=>[Math.cos(i*PI/8),Math.sin(i*PI/8)]);
function deepWater(c){
  if(c.deepT>time)return c.deep;c.deepT=time+.2;c.deep=true;
  for(const[u,v]of SHORE_DIRS)for(let d=8;d<=CARWATER.shore;d+=8)if(maskAt(c.x+u*d,c.y+v*d)!==2){c.deep=false;return false;}   // суша, мост, стена — берег
  return true;}
function startSinking(c){
  c.sink=1e-3;c.burnT=-1;c.siren=false;c.spray=false;c.goal=null;c.hoseAt=null;   // под водой не горит и не воет
  if(c===player.car)ejectFromSinking(c);
}
// принудительный выход: сбоку от машины в воду (игрок плывёт, fire.js), если не выходит — прямо на месте машины
function ejectFromSinking(c){
  const ca=Math.cos(c.a),sa=Math.sin(c.a);let x=c.x,y=c.y;
  for(const s of[-1,1]){const ex=c.x+sa*(c.spec.h/2+10)*s,ey=c.y-ca*(c.spec.h/2+10)*s;if(!solidCircle(ex,ey,6,true)){x=ex;y=ey;break;}}
  player.x=x;player.y=y;player.a=c.a;if(c.pass){c.pass=false;if(c.goal&&c.goal.ride)c.goal=null;}else c.driver=null;player.car=null;player.swim=true;
  toast(t('toast.car_sinking'),'#9ecbff',2.4);
}
// убрать утонувшие машины (из update)
function updSinking(){if(cars.some(c=>c.sunk))cars=cars.filter(c=>!c.sunk);}
// тонущая машина: темнеет, уменьшается, сверху наползает вода; вокруг — расходящиеся круги
function drawSinkingCar(c){
  const q=c.sink,s=1-.3*q;
  ctx.save();ctx.translate(c.x,c.y);ctx.scale(s,s);ctx.translate(-c.x,-c.y);
  drawCar(c);
  // темнеет — полупрозрачной заливкой, не ctx.filter: фильтр холста гонит каждую фигуру машины через отдельный слой и роняет FPS
  ctx.translate(c.x,c.y);ctx.rotate(c.a);rr(-c.spec.w/2-1,-c.spec.h/2-1,c.spec.w+2,c.spec.h+2,4);
  ctx.fillStyle='rgba(0,0,0,'+(.65*q).toFixed(3)+')';ctx.fill();
  ctx.fillStyle='rgba(44,95,128,'+Math.min(1,q*1.15).toFixed(3)+')';ctx.fill();   // цвет воды — как WATER в render/world.js
  ctx.restore();
  ctx.strokeStyle='rgba(200,230,255,'+(.5*(1-q*.6)).toFixed(3)+')';ctx.lineWidth=1.2;
  const r0=Math.max(c.spec.w,c.spec.h)*.45;
  for(let i=0;i<3;i++){const ph=(time*.6+i/3)%1;ctx.globalAlpha=1-ph;ctx.beginPath();ctx.ellipse(c.x,c.y,r0+ph*26,(r0+ph*26)*.8,c.a,0,7);ctx.stroke();}
  ctx.globalAlpha=1;
}
