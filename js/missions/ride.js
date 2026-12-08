// «Район 404» — пассажир и заказ такси в точку.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ПАССАЖИР И ЗАКАЗ ТАКСИ (числа — data/jobs.json › ride) ----------
// Пассажирское место: игрок в машине не за рулём (player.car = c, c.pass = true); водитель-ИИ, если он есть, остаётся:
// управление игрока отключено (input.js › controlPlayer), машину ведёт updAI, выйти — F (toggleCar в player.js).
// Заказ такси: метка на большой карте (M) → кнопка / G — выезжает такси (`taxi`), едет к игроку (c.goal = {ride, pick}), ждёт, игрок садится
// (F или G рядом), такси везёт к метке (c.goal = {ride}), на месте — расчёт.
// В любую другую машину тоже можно подсесть: G рядом. С водителем она едет куда ехала (такси с меткой — к метке), пустая стоит.
// RIDE — {car, st:'come'|'wait'|'drive', dest, t}; null, пока такси не вызвано и поездки нет
let RIDE=null;
const rideOn=()=>!!player.car&&!!player.car.pass;                       // игрок сейчас пассажир
// пассажиром можно в любую машину — с водителем или пустую; нельзя только в разбитую, горящую, тонущую, летящую и ту, куда уже кто-то лезет
const rideFree=c=>c&&!c.dead&&!c.sink&&!(c.burnT>0)&&!c.pass&&!c.jacked&&!heliAir(c);
// вызвать такси к себе и везти к метке
function rideOrder(){
  if(state!=='play'||storyLocked())return;
  if(missionLock())return;                        // идёт гонка (missions/race.js)
  if(RIDE){if(RIDE.st==='come'||RIDE.st==='wait'){rideCancel(true);}else toast(t('ride.busy'),'#ccc',1.4);return;}
  if(player.car||METRO_P||JACK||player.lie){toast(t('ride.on_foot'),'#ccc',1.6);return;}
  if(!waypoint){toast(t('ride.no_mark'),'#ffb27a',2.2);return;}
  if(stars()>RIDEC.maxStars){toast(t('ride.refuse'),'#ffb27a',1.8);return;}
  const q=nearest(player.x,player.y),g={x:q.x,y:q.y,ride:true,pick:true},D=goalDist(g);
  // такси выезжает с улицы, откуда до игрока недалеко по дорогам (а не только по прямой — мимо реки и путей)
  const near=p=>{const e=EDGES[p.e];return Math.min(D.d[e.a],D.d[e.b])<RIDEC.spawn[1]*2.2;};
  const c=spawnCar(RIDEC.spawn[0],RIDEC.spawn[1],false,'taxi',null,near)||spawnCar(RIDEC.spawn[0]*.5,RIDEC.spawn[1]*1.6,false,'taxi',null,near);
  if(!c){toast(t('ride.no_cab'),'#ccc',1.8);return;}
  c.goal=g;c.routeOk=false;c.ordered=true;carFill(c,[c.people[0]]);   // по вызову приезжает без попутчиков
  RIDE={car:c,st:'come',dest:{x:waypoint.x,y:waypoint.y},t:0};
  if(BM.open)closeBigMap();
  toast(t('ride.called'),'#ffe27a',2.6);
}
function rideCancel(msg){
  if(!RIDE)return;const c=RIDE.car;
  if(c&&!c.pass){c.goal=null;c.routeOk=false;c.ordered=false;}
  RIDE=null;if(msg)toast(t('ride.cancelled'),'#ccc',1.6);
}
// сесть пассажиром в c (на свободное место, переднее — первым); dest — куда везти (метка) или null — едем как едем
// из свободных мест берём то, до чьей двери ближе; та же анимация, что при посадке за руль (player.js › jackTick, JACK.pax)
function rideSit(c,dest){
  const drv=c.driver==='ai';                                    // пустой машине отказывать и выкидывать некому
  if(drv&&stars()>RIDEC.maxStars){toast(t('ride.refuse'),'#ffb27a',1.8);return false;}
  if(carFreeSeat(c,1)<0){toast(t('ride.full'),'#ffb27a',1.6);return false;}
  if(RIDE&&RIDE.car!==c)rideCancel(false);
  const kick=drv&&!c.ordered&&Math.hypot(c.vx,c.vy)>RIDEC.kickV;       // сел на ходу к постороннему — водитель выкинет
  if(!hasDoor(c)){rideSeat(c,dest,kick);return true;}
  const plan=boardPlan(c,player.x,player.y,Array.from({length:c.spec.seats-1},(_,i)=>i+1).filter(i=>!seatBusy(c,i)));
  if(!plan){toast(t('toast.cant_exit'),'#ccc',1);return false;}
  jackBegin(c,plan,{pax:true,drv,dest,kick});
  return true;
}
function rideSeat(c,dest,kick,seat){
  c.plSeat=seat>0&&!seatBusy(c,seat)?seat:carFreeSeat(c,1);player.car=c;c.pass=true;c.routeOk=false;carName=c.spec.name;carNameT=2.2;c.kickT=kick?RIDEC.kickT:0;
  player.x=c.x;player.y=c.y;
  if(dest){c.goal={x:dest.x,y:dest.y,ride:true};RIDE={car:c,st:'drive',dest:{x:dest.x,y:dest.y},t:0,x0:c.x,y0:c.y};toast(t('ride.seated_dest'),'#ffe27a',2.6);}
  else{RIDE=null;toast(t(kick?'ride.seated_stranger':'ride.seated'),'#ccc',2.4);}
  if(c.frozen>0)toast(t('toast.car_frozen'),'#bfeaff',2.5);
}
// F на пешем игроке: подсесть в вызванное такси, которое уже ждёт
function rideBoard(){
  if(!RIDE||RIDE.st!=='wait'||!RIDE.car||RIDE.car.dead)return false;
  const c=RIDE.car;if(Math.hypot(c.x-player.x,c.y-player.y)>RIDEC.sit+c.spec.w/2+30)return false;
  return rideSit(c,RIDE.dest),true;
}
// G пешком: подсесть пассажиром в ближайшую машину; true — клавиша занята (иначе G открывает справочник машин)
function rideHail(){
  if(state!=='play'||storyLocked()||player.car||METRO_P||JACK||player.lie||player.z>0)return false;
  if(burgBusy&&burgBusy()||RACE)return false;
  if(RIDE&&RIDE.st==='wait')return rideBoard();
  let best=null,bd=RIDEC.sit+30;
  for(const c of cars){if(!rideFree(c))continue;const d=Math.hypot(c.x-player.x,c.y-player.y)-c.spec.w/2;if(d<bd){bd=d;best=c;}}
  if(!best)return false;
  return rideSit(best,best.driver==='ai'&&isTaxiCar(best)&&waypoint?waypoint:null)||true;
}
// выйти из пассажирского места (F; или выкинули — fling): сбоку от машины, пассажирская дверь (напротив руля) первой
function rideLeave(fling){
  const c=player.car;if(!c||!c.pass)return false;
  const sp=Math.hypot(c.vx,c.vy);
  if(!fling&&sp>RIDEC.exitV){toast(t('ride.no_exit'),'#ccc',1.2);return true;}
  const anim=!fling&&jackExit(c,c.plSeat);          // стоим — выбирается через свою дверь (player.js); иначе сразу сбоку
  const ca=Math.cos(c.a),sa=Math.sin(c.a);let x=c.x,y=c.y,side=-c.spec.wheelS,ok=anim;
  if(!anim)for(const s of[-c.spec.wheelS,c.spec.wheelS]){const ex=c.x+sa*(c.spec.h/2+12)*s,ey=c.y-ca*(c.spec.h/2+12)*s;if(!solidCircle(ex,ey,7)){x=ex;y=ey;side=s;ok=true;break;}}
  if(!ok){toast(t('toast.cant_exit'),'#ccc',1);return true;}
  c.pass=false;if(!anim){player.car=null;player.x=x;player.y=y;player.a=c.a;c.door=1;c.doorS=side;c.doorR=0;}
  if(c.goal&&c.goal.ride){c.goal=null;c.routeOk=false;}c.ordered=false;
  if(RIDE&&RIDE.car===c)RIDE=null;
  if(fling)flingPlayer(c,side);
  return true;
}
// игрока выкинули из машины, в которой он пассажир (коп, перестрелка) — player.js › throwOut
function rideThrown(s){if(!rideOn())return false;rideLeave(true);return true;}
// сброс при возрождении / смерти
function rideReset(){if(player.car&&player.car.pass){const c=player.car;c.pass=false;if(c.goal&&c.goal.ride)c.goal=null;}RIDE=null;}
// такси довезло: плата за расстояние по прямой от места посадки, не больше, чем есть денег
function ridePay(c){
  const m=Math.hypot(c.x-RIDE.x0,c.y-RIDE.y0)/PXM,fare=Math.round(RIDEC.base+m*RIDEC.perM),sum=Math.min(fare,Math.floor(money));
  money-=sum;addFloat(c.x,c.y,'-$'+sum,'#ff9a8a');
  toast(t(sum<fare?'ride.paid_short':'ride.paid',{n:sum}),'#ffe27a',3);
}
function updRide(){
  {const pc=player.car;if(pc&&pc.pass&&pc.kickT>0&&(pc.kickT-=dt)<=0){   // чужой водитель выкидывает незваного пассажира
    pc.kickT=0;toast(pickOne([t('ride.kick1'),t('ride.kick2'),t('ride.kick3')]),'#ff9a8a',2);rideLeave(true);pc.ign=0;shake=Math.max(shake,3);}}
  if(!RIDE)return;
  const c=RIDE.car;
  if(!c||c.dead||c.sink||c.burnT>0||!cars.includes(c)||state!=='play'){if(rideOn())rideLeave(true);RIDE=null;if(c){c.goal=null;}return;}
  const sp=Math.hypot(c.vx,c.vy);
  if(RIDE.st==='come'){
    if(c.driver!=='ai'){RIDE=null;return;}                                      // такси угнали по дороге
    const g=c.goal;                                                             // игрок может стоять во дворе: такси ждёт у ближайшей к нему дороги
    if(g&&Math.hypot(c.x-g.x,c.y-g.y)<RIDEC.stop*1.6&&sp<1){RIDE.st='wait';RIDE.t=0;toast(t('ride.arrived'),'#ffe27a',3);}
    return;}
  if(RIDE.st==='wait'){
    RIDE.t+=dt;const d=Math.hypot(c.x-player.x,c.y-player.y);
    if(c.driver!=='ai'||player.car){RIDE=null;c.goal=null;return;}
    if(RIDE.t>RIDEC.waitT||d>RIDEC.leave){toast(t('ride.left'),'#ffb27a',2.2);c.goal=null;c.routeOk=false;c.ordered=false;RIDE=null;}
    return;}
  // едем: пассажир в машине
  if(!rideOn()){RIDE=null;return;}
  if(Math.hypot(c.x-RIDE.dest.x,c.y-RIDE.dest.y)<RIDEC.arrive&&sp<1.2){ridePay(c);rideLeave(false);}   // приехали — плата и выход
}
// стрелка к вызванному такси и метка на карте
function rideTarget(){return RIDE&&RIDE.car&&RIDE.st!=='drive'&&!RIDE.car.dead?{x:RIDE.car.x,y:RIDE.car.y}:null;}
