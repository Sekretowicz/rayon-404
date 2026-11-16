// «Район 404» — работа таксистом.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ТАКСИ ----------
// сел в такси — началась смена: у дороги голосует клиент, подъезжаешь, стоишь, он садится, везёшь по адресу на время.
// плата — за расстояние, чаевые — за скорость и аккуратность, серия поездок подряд даёт надбавку.
let taxi=null,taxiStreak=0;
// всего довезённых пассажиров за все игры (localStorage r404taxiRides) и машины-награды за них (vehicles.json › unlock):
// когда счёт доходит до unlock.taxi_rides, награда встаёт у больницы — и потом появляется там в каждой новой игре (main.js)
let taxiRides=0;try{taxiRides=Math.max(0,parseInt(localStorage.getItem('r404taxiRides'))||0);}catch(_){}
let rewardCar=null;                                  // только что открытая награда: маркер и стрелка, пока игрок в неё не сел
const TAXI_REWARDS=Object.keys(SPECS).filter(id=>SPECS[id].unlock).sort((a,b)=>SPECS[a].unlock.rides-SPECS[b].unlock.rides);
const carUnlocked=id=>!SPECS[id].unlock||taxiRides>=SPECS[id].unlock.rides;
// открытые награды стоят у больницы: угнал далеко, разбил или машину убрали — новая встаёт на место, пока игрок её не видит (population.js)
// место — свободное у тротуара: сначала вдоль улицы больницы, потом на соседних улицах
function parkReward(id){
  const sp=SPECS[id],spots=[HOSP,...[0,1,2,3,4,5,6,7].map(k=>sidewalkNear(HOSP.x+Math.cos(k*PI/4)*UM(40),HOSP.y+Math.sin(k*PI/4)*UM(40)))];
  for(const spot of spots)for(const ds of[-90,-150,150,-210,210,0]){
    const e=EDGES[spot.e],sd=spot.side,o=sd*(e.hw-Math.max(11,sp.h/2+1)),lo=e.ta+sp.w/2,hi=e.len-e.tb-sp.w/2;
    if(hi<lo||spot.s+ds<lo||spot.s+ds>hi)continue;                // не влезает — не прижимаем к краю, а ищем дальше
    const p=pointAt(e,spot.s+ds),x=p[0]-p[3]*o,y=p[1]+p[2]*o;
    if(solidCircle(x,y,sp.h/2)||cars.some(c=>Math.hypot(c.x-x,c.y-y)<(c.spec.w+sp.w)/2+4))continue;
    const c=makeCar(id,x,y,Math.atan2(p[3],p[2])+(sd<0?PI:0),null);cars.push(c);return c;}
  return null;
}
function rewardParking(far){
  if(far(HOSP,1900)||!far(HOSP,900))return;
  for(const id of TAXI_REWARDS)if(carUnlocked(id)&&!cars.some(c=>c.type===id&&!c.dead))parkReward(id);
}
const isTaxiCar=c=>!!(c&&c.spec.taxiJob);
function taxiNextReward(){return TAXI_REWARDS.find(id=>!carUnlocked(id))||null;}
function taxiCountRide(){
  taxiRides++;try{localStorage.setItem('r404taxiRides',taxiRides);}catch(_){}
  for(const id of TAXI_REWARDS)if(SPECS[id].unlock.rides===taxiRides){
    rewardCar=parkReward(id);
    toast(t('taxi.unlocked',{n:taxiRides,car:SPECS[id].name}),'#ffd23a',5);shake=Math.max(shake,4);}
}
const TAXI_V=CM?150:130;                             // px/с по прямой: из этого считаем лимит времени
const TAXI_TALK=t.list('taxi.talk');
function taxiSpawnClient(){
  const p=CM?spawnRoadPos(1500,4500)||spawnRoadPos(800,9000):spawnRoadPos(600,1600)||spawnRoadPos(400,2600);
  if(!p)return null;
  const sw=sidewalkNear(p.x,p.y),q=mkPed(sw.x,sw.y);q.fare=true;q.a=Math.atan2(p.y-sw.y,p.x-sw.x);peds.push(q);return q;
}
function taxiNext(delay){taxi.stage='pickup';taxi.ped=null;taxi.walk=false;taxi.retry=delay;taxi.car.busy=false;}
function taxiEnd(msg,col){
  if(!taxi)return;
  if(taxi.ped&&!taxi.ped.dead){taxi.ped.fare=false;taxi.ped.e=-1;}
  taxi.car.busy=false;taxi=null;
  if(msg)toast(msg,col||'#ccc',2);
}
function taxiDropPed(c,flee){                        // пассажир вылезает рядом с машиной
  const ca=Math.cos(c.a),sa=Math.sin(c.a);
  for(const sd of[1,-1]){const x=c.x-sa*(c.spec.h/2+10)*sd,y=c.y+ca*(c.spec.h/2+10)*sd;if(solidCircle(x,y,7))continue;
    const p=mkPed(x,y);p.shirt=taxi.shirt;p.skin=taxi.skin;if(flee){p.flee=4;p.fx=c.x;p.fy=c.y;}peds.push(p);return;}
}
function taxiFail(msg){
  if(taxi.stage==='ride')taxiDropPed(taxi.car,true);
  taxiStreak=0;toast(msg,'#ff6b6b',2.6);taxiNext(3);
}
function taxiBoard(c){
  const p=taxi.ped,i=peds.indexOf(p);if(i>=0)peds.splice(i,1);
  taxi.shirt=p.shirt;taxi.skin=p.skin;
  let d=taxiAddress(c,CM?3000:1100,CM?9000:2800)||taxiAddress(c,CM?1500:600,CM?15000:4000),street='',bld=null;
  if(d){bld=d.b;street=d.b.addr;}
  else{const r=CM?spawnRoadPos(3000,9000)||spawnRoadPos(1500,15000):spawnRoadPos(1100,2800)||spawnRoadPos(600,4000);
    if(!r){toast(t('taxi.client_changed_mind'),'#ccc');taxiNext(2);return;}
    d=sidewalkNear(r.x,r.y);street=EDGES[nearest(d.x,d.y).e].name||'';}
  const L=Math.hypot(d.x-c.x,d.y-c.y);
  Object.assign(taxi,{stage:'ride',ped:null,walk:false,dx:d.x,dy:d.y,street,bld,dist:L,t:0,T:Math.round(L/TAXI_V+(CM?22:14)),comfort:100,hp:c.hp});
  c.busy=true;
  toast(t('taxi.quote',{text:pickOne(TAXI_TALK)}),'#ffe27a',3);
}
let ADDR=null;
function taxiAddress(c,minD,maxD){                   // случайный дом с адресом в кольце minD..maxD и тротуар перед ним
  if(!ADDR)ADDR=buildings.filter(b=>b.addr);if(!ADDR.length)return null;
  for(let i=0;i<80;i++){const b=ADDR[R()*ADDR.length|0],D=Math.hypot(b.cx-c.x,b.cy-c.y);if(D<minD||D>maxD)continue;
    const w=sidewalkNear(b.cx,b.cy);if(Math.hypot(w.x-b.cx,w.y-b.cy)>b.rad+(CM?700*WS:UM(80)))continue;   // дом в глубине двора без подъезда
    return{x:w.x,y:w.y,b};}
  return null;
}
function taxiPay(c){
  const m=taxi.dist/PXM,fare=Math.round(25+m*(CM?.15:.4)),left=clamp((taxi.T-taxi.t)/taxi.T,0,1);
  const tip=Math.round(fare*.6*clamp(taxi.comfort,0,100)/100*Math.min(1,left*1.6)),bonus=Math.round(fare*Math.min(.5,taxiStreak*.1)),sum=fare+tip+bonus;
  money+=sum;taxiStreak++;
  addFloat(c.x,c.y,'+$'+sum,'#ffe27a');
  toast(t('taxi.fare',{n:fare})+(tip?' '+t('taxi.tip',{n:tip}):'')+(bonus?' '+t('taxi.streak_bonus',{n:bonus}):''),'#ffe27a',3);
  taxiDropPed(c,false);taxiNext(1.5);taxiCountRide();
}
let taxiHinted=null;
function toggleTaxi(){                               // Tab / кнопка ТАКСИ: начать или закончить смену
  if(state!=='play')return;
  const c=player.car;
  if(taxi){
    if(taxi.stage==='ride'){toast(t('taxi.deliver_first'),'#ffb27a',1.6);return;}
    taxiEnd(t('taxi.shift_over')+(taxiStreak?' · '+t('taxi.rides_in_row',{n:taxiStreak}):''),'#ccc');taxiStreak=0;return;
  }
  if(!isTaxiCar(c)){toast(t('taxi.only_in_taxi'),'#ccc',1.4);return;}
  if(c.dead||c.burnT>0){toast(t('taxi.car_broken'),'#ccc',1.4);return;}
  taxi={car:c};taxiNext(.6);toast(t('taxi.shift_started'),'#ffe27a',2.4);
}
function updTaxi(){
  const c=player.car;
  if(rewardCar&&(player.car===rewardCar||rewardCar.dead||!cars.includes(rewardCar)))rewardCar=null;
  if(!taxi){if(isTaxiCar(c)&&!c.dead&&taxiHinted!==c){taxiHinted=c;toast(t(isCoarse()?'taxi.hint_touch':'taxi.hint_keys'),'#ffe27a',3);}
    if(!c)taxiHinted=null;return;}
  if(c!==taxi.car||c.dead||c.burnT>0){                // вышел, сгорел или сдал машину
    if(taxi.stage==='ride'){taxiDropPed(taxi.car,true);taxiEnd(t('taxi.left_unpaid'),'#ff6b6b');}
    else taxiEnd(t('taxi.shift_over')+(taxiStreak?' · '+t('taxi.rides_in_row',{n:taxiStreak}):''),'#ccc');
    taxiStreak=0;return;
  }
  const sp=Math.hypot(c.vx,c.vy);
  if(taxi.retry>0){taxi.retry-=dt;if(taxi.retry<=0){taxi.ped=taxiSpawnClient();if(!taxi.ped)taxi.retry=1;}return;}
  if(taxi.stage==='pickup'){
    const p=taxi.ped;
    if(!p||p.dead||!peds.includes(p)){taxiStreak=0;toast(t('taxi.client_gone'),'#ff6b6b',2);taxiNext(3);return;}
    const ca=Math.cos(c.a),sa=Math.sin(c.a),dx=p.x-c.x,dy=p.y-c.y,d=Math.hypot(dx,dy);
    if(d<120&&sp<.9&&stars()<2){                     // остановился рядом — клиент идёт к двери
      const sd=(-dx*sa+dy*ca)>=0?1:-1,tx=c.x-sa*(c.spec.h/2+7)*sd,ty=c.y+ca*(c.spec.h/2+7)*sd,ex=tx-p.x,ey=ty-p.y,e=Math.hypot(ex,ey);
      if(e<9){taxiBoard(c);return;}
      const k=dt*60,st=Math.min(1.5*FOOT*k,e);moveCircle(p,ex/e*st,ey/e*st,4.5);p.a=Math.atan2(ey,ex);p.step+=dt*10*FOOT;taxi.walk=true;
    }else{taxi.walk=false;if(d<120&&stars()>=2&&toastT<=0)toast(t('taxi.wont_board'),'#ffb27a',1.5);}
    return;
  }
  // везём пассажира
  taxi.t+=dt;
  if(c.hp<taxi.hp){const dh=taxi.hp-c.hp;taxi.comfort-=dh*1.5;taxi.hp=c.hp;if(dh>4)toast(pickOne(t.list('taxi.complain')),'#ffb27a',1.2);}
  if(stars()>=2&&sp<1.5){taxiFail(t('taxi.fled_cops'));return;}
  if(taxi.t>taxi.T){taxiFail(t('taxi.late'));return;}
  if(Math.hypot(c.x-taxi.dx,c.y-taxi.dy)<75&&sp<1.2)taxiPay(c);
}
