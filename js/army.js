// «Район 404» — военная часть: солдаты на территории, армейский джип.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ВОЕННАЯ ЧАСТЬ ----------
// Часть — район реальной карты с landuse=military (law.json › military_base — сколько солдат, когда выезжает джип).
// На территории кучками по 2–4 стоят солдаты с автоматами за спиной: болтают, иногда отходят и возвращаются к своим.
// Пока игрок не в розыске — им нет до него дела. В розыске и рядом (alert_radius) — вступают в бой как пешие силовики
// (p.cop, отряд army: на 1★ задерживают, с 2★ стреляют), но дальше leash от своего места не уходят — возвращаются.
// Выстрелил по солдату — поднимаются все рядом. Иногда у части выезжает джип (отряд jeep): ездит как полицейский
// патруль из трафика — не трогаешь, не трогает; в розыске — гонится, из него выходят двое с автоматами.
const BASES=[];
if(CM&&MBASE)for(const d of CM.districts||[])if(d.props&&d.props.landuse==='military'&&d.points.length>=3){
  const P=d.points.map(q=>[q.x*PXM,q.y*PXM]);
  if(!P.some(p=>inBound(p[0],p[1])))continue;                                  // целиком за границей карты (как часть OSM на юге Бутово) — туда не пройти
  BASES.push({P,x0:Math.min(...P.map(p=>p[0])),x1:Math.max(...P.map(p=>p[0])),y0:Math.min(...P.map(p=>p[1])),y1:Math.max(...P.map(p=>p[1]))});}
const inBase=(b,x,y)=>x>=b.x0&&x<=b.x1&&y>=b.y0&&y<=b.y1&&inPoly(b.P,x,y)&&inBound(x,y);
const baseDist=(b,x,y)=>Math.hypot(Math.max(b.x0-x,0,x-b.x1),Math.max(b.y0-y,0,y-b.y1));   // до прямоугольника части (0 — внутри или рядом)
// свободная точка на территории в кольце minD..maxD вокруг игрока; r — сколько места нужно вокруг
function basePoint(b,minD,maxD,r){
  for(let i=0;i<60;i++){const a=R()*2*PI,d=minD+R()*(maxD-minD),x=player.x+Math.cos(a)*d,y=player.y+Math.sin(a)*d;
    if(inBase(b,x,y)&&!solidCircle(x,y,r))return{x,y};}
  return null;
}
// кучка солдат: стоят по кругу лицом друг к другу
function spawnSoldierGroup(b,n){
  const g=basePoint(b,520,1300,26);if(!g)return;
  const U0=UNITS.army,a0=R()*2*PI,O=MBASE.officer;
  let need=O&&!peds.some(p=>p.officer&&!p.dead);     // офицер в фуражке — один на всех, первым в кучке
  for(let i=0;i<n;i++){const a=a0+i/n*2*PI+(R()-.5)*.5,r=12+R()*5,x=g.x+Math.cos(a)*r,y=g.y+Math.sin(a)*r;
    if(solidCircle(x,y,7))continue;
    const p=Object.assign(mkPed(x,y),{cop:true,soldier:true,unit:'army',car:null,hp:U0.hp,shirt:U0.shirt,gun:U0.gun,cd:COP.react+R()*.6,aim:false,flash:0,det:0,da:0,
      base:b,home:{x:g.x,y:g.y},spot:{x,y},tgt:null,idle:2+R()*9,fight:false,cool:0,walkT:0});
    if(need){Object.assign(p,{officer:true,hp:O.hp,gun:O.gun,shirt:O.shirt});need=false;}   // ведёт себя как солдат
    p.a=Math.atan2(g.y-y,g.x-x);p.step=0;peds.push(p);}
}
// подняли тревогу: в бой все солдаты рядом
function soldierAlarm(p){
  if(!MBASE)return;
  for(const q of peds)if(q.soldier&&!q.dead&&Math.hypot(q.x-p.x,q.y-p.y)<MBASE.alert*1.6){q.fight=true;q.cool=0;q.tgt=null;}
}
// false — солдат в бою (дальше его ведёт updCop), true — спокоен
function soldierCalm(p){
  p.cool=Math.max(0,p.cool-dt);
  if(state!=='play'||stars()<1||(stars()<2&&player.car&&Math.hypot(player.car.vx,player.car.vy)>2)){
    if(p.fight){p.fight=false;p.tgt=p.spot;p.walkT=0;}return true;}                                 // отбой — назад на своё место
  const tx=player.car?player.car.x:player.x,ty=player.car?player.car.y:player.y,d=Math.hypot(tx-p.x,ty-p.y);
  if(p.fight){
    if(Math.hypot(p.x-p.home.x,p.y-p.home.y)>MBASE.leash||d>MBASE.leash*1.5){p.fight=false;p.cool=5;p.tgt=p.spot;p.walkT=0;}   // не уходит от части: назад к своим
  }else if(p.cool<=0&&d<MBASE.alert&&(d<MBASE.alert*.4||rayClear(p.x,p.y,tx,ty)))soldierAlarm(p);
  return !p.fight;
}
// спокойный солдат: стоит на своём месте, иногда отходит недалеко и возвращается лицом к своим
function soldierIdle(p,k){
  p.aim=false;p.up=false;
  if(p.tgt){const d=Math.hypot(p.tgt.x-p.x,p.tgt.y-p.y);p.walkT+=dt;
    if(d<5||p.walkT>14){if(p.walkT>14&&p.tgt===p.spot)p.spot={x:p.x,y:p.y};   // не дошёл — стоит, где стоит
      const home=p.tgt===p.spot;p.tgt=null;p.step=0;p.idle=home?5+R()*12:3+R()*6;
      p.a=home?Math.atan2(p.home.y-p.y,p.home.x-p.x):R()*2*PI;}
    else copStep(p,p.tgt.x,p.tgt.y,p.cool>0?1.4:.7,k);
    return;}
  p.idle-=dt;if(p.idle>0)return;
  const atSpot=Math.hypot(p.x-p.spot.x,p.y-p.spot.y)<8;
  if(!atSpot){p.tgt=p.spot;p.walkT=0;return;}
  if(R()<.3){for(let i=0;i<12;i++){const a=R()*2*PI,r=60+R()*160,x=p.home.x+Math.cos(a)*r,y=p.home.y+Math.sin(a)*r;   // отойти покурить, размяться
      if(inBase(p.base,x,y)&&!solidCircle(x,y,8)){p.tgt={x,y};p.walkT=0;return;}}}
  p.a+=(R()-.5)*1.1;p.idle=3+R()*8;                                                                   // просто повернулся к другому
}
// раз в полсекунды из population(): держим солдат на территории рядом с игроком, иногда выпускаем джип
function baseLife(){
  if(!BASES.length)return;
  const b=BASES.find(q=>baseDist(q,player.x,player.y)<1400);
  if(b){const n=peds.filter(p=>p.soldier&&!p.dead).length,G=MBASE.group;
    if(n<MBASE.soldiers)spawnSoldierGroup(b,Math.min(MBASE.soldiers-n,G[0]+(R()*(G[1]-G[0]+1)|0)));}
  if(SPECS[MBASE.jeep]&&R()<MBASE.jeepChance&&cars.filter(c=>c.type===MBASE.jeep&&!c.dead).length<MBASE.jeepMax){
    const jb=BASES.find(q=>baseDist(q,player.x,player.y)<MBASE.jeepNear);
    if(jb){const p=basePoint(jb,700,1450,0);if(p)spawnCar(0,300,false,MBASE.jeep,{x:p.x,y:p.y,away:650});}}   // на дороге у части, за краем экрана
}
