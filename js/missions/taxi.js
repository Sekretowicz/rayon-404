// «Район 404» — работа таксистом.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ТАКСИ ----------
// сел в такси — началась смена: у дороги голосует клиент, подъезжаешь, стоишь, он садится, везёшь по адресу на время.
// плата — за расстояние, чаевые — за скорость и аккуратность, серия поездок подряд даёт надбавку.
let taxi=null,taxiStreak=0;
const isTaxiCar=c=>!!(c&&c.spec.taxiJob);
// всего довезённых пассажиров за все игры (localStorage r404taxiRides). Машины, которые открывает такси (jobs.json › rewards, unlock_car),
// появляются в трафике только когда счёт дошёл до порога (так открывается «Такси Люкс»); SPECS[id].unlock.rides ставит js/data.js
let taxiRides=0;try{taxiRides=Math.max(0,parseInt(localStorage.getItem('r404taxiRides'))||0);}catch(_){}
const TAXI_UNLOCKS=Object.keys(SPECS).filter(id=>SPECS[id].unlock).sort((a,b)=>SPECS[a].unlock.rides-SPECS[b].unlock.rides);
const carUnlocked=id=>!SPECS[id].unlock||taxiRides>=SPECS[id].unlock.rides;
function taxiNextUnlock(){return TAXI_UNLOCKS.find(id=>!carUnlocked(id))||null;}
let civWeights=null;                                 // веса трафика без закрытых машин (spawn.js); сбрасываются, когда что-то открылось
function trafficWeights(){
  if(!civWeights){civWeights={};for(const[id,w]of Object.entries(TRAFFIC.civilian_cars))if(carUnlocked(id))civWeights[id]=w;}
  return civWeights;
}
function taxiCountRide(){
  taxiRides++;try{localStorage.setItem('r404taxiRides',taxiRides);}catch(_){}saveAuto('taxi');
  shiftLevelDone('taxi',taxiRides);                  // «уровень» такси — число довезённых пассажиров; награда (открыть машину) — data/jobs.json › rewards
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
  if(taxi.stage==='ride')taxiDropPed(taxi.car,false);   // смену прервали с пассажиром — он выходит
  if(taxi.ped&&!taxi.ped.dead){taxi.ped.fare=false;taxi.ped.e=-1;}
  taxi.car.busy=false;taxi=null;
  if(msg)toast(msg,col||'#ccc',2);
}
function taxiDropPed(c,flee){                        // пассажир вылезает рядом с машиной; его там уже нет (вышел, сгорел) — ничего
  const k=c.people.indexOf(taxi.rider);if(k<0)return;
  let[x,y]=exitSpot(c,k,10);if(solidCircle(x,y,6)){x=c.x;y=c.y;}
  const p=carOut(c,k,x,y);if(flee){p.flee=4;p.fx=c.x;p.fy=c.y;}
}
function taxiFail(msg){
  if(taxi.stage==='ride')taxiDropPed(taxi.car,true);
  taxiStreak=0;toast(msg,'#ff6b6b',2.6);taxiNext(3);
}
function taxiBoard(c,plan){
  const p=taxi.ped;
  let d=taxiAddress(c,CM?3000:1100,CM?9000:2800)||taxiAddress(c,CM?1500:600,CM?15000:4000),street='',bld=null;
  if(d){bld=d.b;street=d.b.addr;}
  else{const r=CM?spawnRoadPos(3000,9000)||spawnRoadPos(1500,15000):spawnRoadPos(1100,2800)||spawnRoadPos(600,4000);
    if(!r){toast(t('taxi.client_changed_mind'),'#ccc');p.fare=false;p.e=-1;taxiNext(2);return;}
    d=sidewalkNear(r.x,r.y);street=EDGES[nearest(d.x,d.y).e].name||'';}
  const L=Math.hypot(d.x-c.x,d.y-c.y);
  Object.assign(taxi,{stage:'ride',ped:null,walk:false,dx:d.x,dy:d.y,street,bld,dist:L,t:0,T:Math.round(L/TAXI_V+(CM?22:14)),comfort:100,hp:c.hp});
  p.fare=false;p.rider=true;taxi.rider=p;const i=peds.indexOf(p);if(i>=0)peds.splice(i,1);
  const seat=seatAt(c,p,plan?plan.seat:c.spec.seats>2?2:1);if(plan)boardFx(c,p,{...plan,seat});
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
  const c=drivenCar();
  if(taxi){
    if(taxi.stage==='ride'){toast(t('taxi.deliver_first'),'#ffb27a',1.6);return;}
    taxiEnd(t('taxi.shift_over')+(taxiStreak?' · '+t('taxi.rides_in_row',{n:taxiStreak}):''),'#ccc');taxiStreak=0;return;
  }
  if(!isTaxiCar(c)){toast(t('taxi.only_in_taxi'),'#ccc',1.4);return;}
  if(c.dead||c.burnT>0){toast(t('taxi.car_broken'),'#ccc',1.4);return;}
  taxi={car:c};taxiNext(.6);toast(t('taxi.shift_started'),'#ffe27a',2.4);
}
function updTaxi(){
  const c=drivenCar();
  if(!taxi){if(isTaxiCar(c)&&!c.dead&&!c.pass&&taxiHinted!==c){taxiHinted=c;toast(t(isCoarse()?'taxi.hint_touch':'taxi.hint_keys'),'#ffe27a',3);}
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
    const d=Math.hypot(p.x-c.x,p.y-c.y);
    if(d<120&&sp<.9&&stars()<2){                     // остановился рядом — клиент идёт к двери
      // садится назад, к той двери, до которой ближе; заднего дивана нет или занят — на любое пассажирское
      if(!taxi.plan||!taxi.walk||seatBusy(c,taxi.plan.seat)){const free=Array.from({length:c.spec.seats-1},(_,i)=>i+1).filter(i=>!seatBusy(c,i)),back=free.filter(i=>i>1);
        taxi.plan=boardPlan(c,p.x,p.y,back.length?back:free);}
      const P=taxi.plan;if(!P)return;
      const[gx,gy]=entryPt(c,P);
      if(Math.hypot(gx-p.x,gy-p.y)<9){taxiBoard(c,P);return;}
      const[tx,ty]=doorRoute(c,P,p),ex=tx-p.x,ey=ty-p.y,e=Math.hypot(ex,ey)||1;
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

// ---------- смена в реестре (js/missions/registry.js): HUD, подсказка, цели ----------
function taxiHud(){
  let s=t('taxi.hud'),col='#ffd23a';
  if(taxi.retry>0)s+=' · '+t('taxi.searching');
  else if(taxi.stage==='pickup')s+=' · '+(taxi.walk?t('taxi.boarding'):t('taxi.client_at',{n:Math.round(Math.hypot(taxi.ped.x-player.x,taxi.ped.y-player.y)/PXM)}));
  else{const l=Math.max(0,taxi.T-taxi.t);s+=' · '+(l/60|0)+':'+String(l%60|0).padStart(2,'0')+' · ☺ '+Math.max(0,Math.round(taxi.comfort))+'%';if(l<10&&(time*4|0)%2)col='#ff6b6b';}
  if(taxiStreak)s+=' · '+t('taxi.streak',{n:taxiStreak});
  {const nu=taxiNextUnlock();if(nu)s+=' · '+t('taxi.progress',{n:taxiRides,m:SPECS[nu].unlock.rides});}   // сколько до следующей машины в трафике
  return[s,col];
}
function taxiOverlay(){                              // адрес: строка под HUD и крупная надпись в начале поездки
  if(taxi.stage==='ride'&&taxi.street){ctx.font='bold 13px system-ui';outlined('→ '+taxi.street,14,170,'#ffe9a8',3);}
  if(taxi.stage==='ride'&&taxi.street&&taxi.t<3.5){ctx.textAlign='center';ctx.font='900 17px system-ui';outlined(t('taxi.address',{street:taxi.street}),VW/2,VH*.28+26,'#ffe9a8',4);ctx.textAlign='left';}
}
function taxiHint(){
  if(taxi)return taxi.retry>0?'':taxi.stage==='ride'?'taxi_ride':'taxi_pickup';
  return isTaxiCar(drivenCar())?(isCoarse()?'taxi_touch':'taxi_keys'):'';
}
function taxiTarget(){                               // куда ехать: клиент или адрес назначения
  if(!taxi||taxi.retry>0)return null;
  if(taxi.stage==='ride')return{x:taxi.dx,y:taxi.dy,label:t('taxi.drop_marker'),pin:taxi.street||t('taxi.drop_pin')};
  if(taxi.ped)return{x:taxi.ped.x,y:taxi.ped.y,label:t('taxi.client_marker'),pin:t('taxi.client_pin')};
  return null;
}
function taxiDrawWorld(){                            // дом назначения — жёлтый контур крыши
  if(!(taxi&&taxi.stage==='ride'&&taxi.bld))return;
  const b=taxi.bld,kk=.075*b.hgt,ox=(b.cx-cam.x)*kk,oy=(b.cy-cam.y)*kk;
  ctx.strokeStyle=`rgba(255,210,58,${.6+Math.sin(time*5)*.3})`;ctx.lineWidth=5;ctx.lineJoin='round';ctx.beginPath();
  b.pts.forEach((q,i)=>i?ctx.lineTo(q[0]+ox,q[1]+oy):ctx.moveTo(q[0]+ox,q[1]+oy));ctx.closePath();ctx.stroke();
}
registerShift({id:'taxi',car:c=>isTaxiCar(c)&&!c.dead,color:'rgba(200,160,20,.65)',
  active:()=>!!taxi,toggle:toggleTaxi,stop:msg=>{taxiEnd(msg);taxiStreak=0;},tick:updTaxi,hud:taxiHud,overlay:taxiOverlay,
  label:()=>taxi?t('buttons.shift'):t('buttons.taxi'),hint:taxiHint,drawWorld:taxiDrawWorld,
  targets:()=>{const g=taxiTarget();return g?[Object.assign(g,{col:'#ffd23a',marker:true})]:[];},
  mapPins:()=>{const g=taxiTarget();return g?[{x:g.x,y:g.y,kind:'taxi'}]:[];}});
