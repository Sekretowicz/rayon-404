// «Район 404» — игрок: сесть / выйти.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ИГРОК: СЕСТЬ / ВЫЙТИ ----------
function toggleCar(){
  if(state!=='play'||storyLocked())return;
  if(dialogTalk())return;                            // рядом собеседник: F — заговорить (dialog.js)
  if(billiardsTalk())return;                         // рядом бильярдный стол: F — сыграть (billiards.js)
  if(pokerTalk())return;                             // рядом покерный стол: F — сыграть (poker.js)
  if(heistF())return;                                // ящик налёта на склад: F — взять или бросить (missions/heist.js)
  if(burgF())return;                                 // ящик: на F подобрать у входа магазина или бросить (missions/burglar.js)
  if(player.crate){toast(t('burglar.no_car'),'#ffb27a',1.4);return;}   // с ящиком в машину не сесть
  if(metroUse())return;                              // у станции метро, на платформе или в поезде — F для метро (metro.js)
  if(JACK||player.lie)return;                       // уже садимся или лежим, выкинутые из машины
  if(player.car&&player.car.pass){rideLeave();return;}   // пассажир выходит (missions/ride.js)
  if(!player.car&&rideBoard())return;               // вызванное такси ждёт — сесть пассажиром
  if(!player.car&&player.z>0)return;                // наверху (настил, переход — world/levels.js) машин нет
  if(player.car){
    if(player.car.spec.heli&&heliKey(player.car))return;   // вертолёт в воздухе: F — посадка, выход — после касания
    const c=player.car,ca=Math.cos(c.a),sa=Math.sin(c.a);
    // выходим в дверь со стороны руля (spec.wheelS: 1 — слева по ходу, -1 — справа), в другую — только если там стена.
    // Стоим или еле катимся — выбирается с анимацией (jackExit); на ходу и из горящей выпрыгивает сразу.
    // Брошенная на ходу машина катится дальше накатом, без ручника (c.coast, update.js)
    if(jackExit(c,0)){c.driver=null;c.coast=true;return;}
    for(const s of[c.spec.wheelS,-c.spec.wheelS]){const ex=c.x+sa*(c.spec.h/2+12)*s,ey=c.y-ca*(c.spec.h/2+12)*s;
      if(!solidCircle(ex,ey,7)){player.x=ex;player.y=ey;player.a=c.a;c.driver=null;c.coast=true;player.car=null;if(hasDoor(c)){c.door=1;c.doorS=s;c.doorR=0;}return;}}
    toast(t('toast.cant_exit'),'#ccc',1);return;
  }
  let best=null,bd=62;
  for(const c of cars){if(c.dead||c.sink||c.jetAI)continue;const d=Math.hypot(c.x-player.x,c.y-player.y);if(d<bd){bd=d;best=c;}}   // самолёт налёта (ИИ) не сесть; созданный из консоли — можно (jet.js)
  if(!best){toast(t('toast.no_car'),'#ccc',1);return;}
  // машину банды угоняют как любую другую: игрок сам выкидывает водителя, остальные выбираются и стреляют (ejectDriver).
  // Тревога — свои рядом злятся; саму угоняемую машину высадка не трогает, пока идёт посадка (patrol.js, vigBail)
  const alarm=()=>{if(best.gang&&carArmed(best))gangAlert(best.x,best.y,best.fac);};
  if(hasDoor(best)){                            // обычная машина — через дверь, с анимацией (jackTick)
    const plan=boardPlan(best,player.x,player.y,[0]);   // ближняя дверь; пассажирское занято — бежит к водительской (boarding.js)
    if(plan){if(best.driver==='ai')best.jacked=true;jackBegin(best,plan);alarm();return;}
  }
  if(best.driver==='ai')ejectDriver(best,best.spec.wheelS);
  alarm();
  boardCar(best);
}
// ---------- ПОСАДКА С АНИМАЦИЕЙ (peds.json › board) ----------
// JACK — игрок садится (дверь и место выбрал boardPlan, boarding.js): reach — подбегает, если надо — в обход кузова (дверь
// открывается на подходе), open — ждёт, пока откроется до конца, водителя (если есть) выдёргивает там же (dragStep), in — забирается
// внутрь; вошёл с пассажирской стороны — переползает за руль. Пока идёт посадка, игрок не управляется (update.js),
// машина с водителем притормаживает, но на малой скорости катится дальше (c.jacked, update.js)
let JACK=null;
// extra — для пассажира: {pax, drv, dest, kick} (missions/ride.js)
function jackBegin(c,plan,extra){
  const path=boardRoute(c,plan,player.x,player.y),len=boardLen(path),T=len/BOARD.reachSpeed;
  player.tug=0;
  JACK=Object.assign({c,s:plan.s,row:plan.row,rear:!!plan.rear,seat:plan.seat,ph:'reach',t:0,path,len,T:clamp(T,.05,path.length>2?T+.05:BOARD.reach)},extra);
}
// выбраться с места seat: дверь открывается, потом тот же путь, что при посадке, наружу. false — выходить сразу (на ходу,
// горит, тонет, без дверей, некуда). Что делать с самой машиной (водитель, пассажир) — решает вызывающий
function jackExit(c,seat){
  if(!hasDoor(c)||c.dead||c.sink||c.burnT>0||state!=='play'||Math.hypot(c.vx,c.vy)>BOARD.exitV)return false;
  const P=exitPlan(c,seat);if(!P)return false;
  JACK={c,s:P.s,row:P.row,rear:!!P.rear,seat,out:true,ph:'open',t:0,hidden:!c.open};
  const q=exitPose(c,JACK,0);player.car=null;player.x=q.x;player.y=q.y;player.a=q.a;
  return true;
}
// открывать свою дверь: боковую — c.door, кормовые — kickRear (у грузовика с кузовом дверей нет)
function jackDoor(c,J,open){
  if(J.rear){kickRear(c,.3);return;}
  c.doorS=J.s;c.doorR=J.row;c.door=Math.max(c.door||0,Math.min(1,open));
}
// держать задние двери фургона открытыми ещё t секунд (по умолчанию rear_stay_s); анимация — update.js, вид — drawRearDoors
function kickRear(c,t){if(c&&c.spec.rear&&!c.dead)c.rearT=Math.max(c.rearT||0,t??BOARD.rearStay);}
// точка у двери: s=1 — левый борт, -1 — правый (руль — со стороны spec.wheelS); out — насколько от борта; row — ряд (0 — передний)
function doorPt(c,s,out,row=0){return carToWorld(c,[rowX(c,row),-s*(c.spec.h/2+out)]);}
// игрок уже забирается в машину c (или в любую) или выбирается из неё — рисует boarding.js › drawBoarders, крыша накрывает
function jackIn(c){return !!JACK&&(JACK.ph==='in'||!!JACK.out)&&(!c||JACK.c===c);}
// сорвалось на полпути — игрок остаётся снаружи, у своей двери, а не внутри кузова
function jackStop(){if(JACK){JACK.c.jacked=false;if((JACK.ph==='in'||JACK.out)&&!player.car)[player.x,player.y]=entryPt(JACK.c,JACK);}JACK=null;}
function jackTick(){
  const J=JACK,c=J.c;
  if(c.dead||c.sink||state!=='play'||player.car||METRO_P||player.hp<=0||!cars.includes(c)){jackStop();return;}
  if(J.pax&&J.drv&&c.driver!=='ai'){jackStop();return;}                  // пассажир: водитель пропал (угнали, убили)
  J.t+=dt;const go=ph=>{J.ph=ph;J.t=0;};
  if(J.out){jackOut(c,J,go);return;}
  const[dx,dy]=entryPt(c,J);
  if(J.ph==='reach'){const u=Math.min(1,J.t/J.T),[lx,ly,la]=boardRouteAt(J.path,J.len*u);   // бежит ровно, без остановки; дверь начинает открываться на подходе
    [player.x,player.y]=carToWorld(c,[lx,ly]);player.step+=dt*12*FOOT;
    if(J.len>2)player.a=c.a+la;
    if(J.T-J.t<BOARD.open)jackDoor(c,J,1-(J.T-J.t)/BOARD.open);
    if(u>=1)go(c.driver==='ai'||J.pax?'open':'in');return;}
  jackDoor(c,J,(c.door||0)+dt/BOARD.open);
  const ready=J.rear?!c.spec.rear||c.rear>=.6:c.door>=1,face=J.rear?c.a:c.a+PI/2*J.s;
  if(J.ph==='open'){player.x=dx;player.y=dy;player.a=face;   // водителя тянем, когда дверь открыта до конца
    if(J.pax){if(ready)go('in');return;}   // пассажир: водителя не трогаем, ждём открытой двери
    if(!ready||!canDrag(c))return;
    // со стороны руля тянем водителя; с другой — только если там кто-то сидит (водительская дверь у стены)
    const front=c.people[1];
    if(J.s===c.spec.wheelS){if(dragStep(player,c,J.s)){ejectDriver(c,J.s);go('in');}}
    else if(front&&!front.rider){if(dragStep(player,c,J.s)){ejectFrontPax(c,J.s);go('in');}}
    else go('in');
    return;}
  const pose=boardPose(c,J,J.t);
  player.x=pose.x;player.y=pose.y;player.a=pose.a;J.hidden=!pose.moving;if(pose.moving)player.step+=dt*12*FOOT;
  // сел с пассажирской стороны: добрался до сиденья и лезет дальше — водитель вываливается в свою дверь
  if(!J.pax&&J.s!==c.spec.wheelS&&c.driver==='ai'&&J.t>=BOARD.enter)ejectDriver(c,c.spec.wheelS);
  if(J.t>=boardDur(c,J)){JACK=null;c.jacked=false;if(J.pax)rideSeat(c,J.dest,J.kick,J.seat);else boardCar(c);}
}
// выход (J.out): open — дверь открывается, out — выбирается наружу
function jackOut(c,J,go){
  jackDoor(c,J,(c.door||0)+dt/BOARD.open);
  const wait=J.rear&&c.spec.rear?BOARD.rearOpen*.6:BOARD.open;
  if(J.ph==='open'&&J.t>=wait)go('out');
  const q=exitPose(c,J,J.ph==='out'?J.t:0);
  player.x=q.x;player.y=q.y;player.a=q.a;J.hidden=!q.moving;if(q.moving)player.step+=dt*12*FOOT;
  if(J.ph==='out'&&J.t>=exitDur(c,J)){[player.x,player.y]=entryPt(c,J);JACK=null;}
}
// ---------- ВЫТАЩИТЬ ИЗ МАШИНЫ — одно на всех: игрок, хозяин машины, бандит, коп ----------
// Кто бы ни тянул, правила и тайминги одни (peds.json › board): машина не быстрее drag_max_speed; сначала открывается
// дверь (door_open_time), потом рывок (pull_time) — и только тогда сидящий вылетает (fling).
// Что будет дальше (драка, арест, посадка за руль) — решает тот, кто тянул
const canDrag=c=>Math.hypot(c.vx,c.vy)<=BOARD.dragV;
// o стоит у двери s машины c и тянет (o.tug — сколько уже); true — пора выкидывать
function dragStep(o,c,s){
  if(!canDrag(c)){o.tug=0;return false;}
  o.tug=(o.tug||0)+dt;o.gest=1;
  c.doorS=s;c.doorR=0;c.door=Math.max(c.door||0,Math.min(1,o.tug/BOARD.open));
  const u=(o.tug-BOARD.open)/BOARD.pull;
  if(u<0)return false;                              // дверь ещё открывается
  const k=Math.sin(Math.min(1,u)*PI);               // рывок: откинулся назад и вернулся
  [o.x,o.y]=doorPt(c,s,BOARD.stand+k*BOARD.lean);o.a=c.a+PI/2*s;
  if(u<1)return false;
  o.tug=0;return true;
}
// выкинутый (игрок или NPC) летит из двери s машины c: кувырок вбок от борта, чуть вдоль кузова, лежит, встаёт
function fling(o,c,s){
  const ca=Math.cos(c.a),sa=Math.sin(c.a),v=BOARD.throwV,bk=(R()-.3)*v*.5;
  o.tvx=sa*s*v+ca*bk;o.tvy=-ca*s*v+sa*bk;o.a=Math.atan2(o.tvy,o.tvx);o.spin=(R()<.5?-1:1)*(8+R()*5);
  o.tumble=BOARD.tumble;o.down=BOARD.lie;o.lie=true;
}
// водитель-ИИ (и пассажиры) покидают машину: водителя выкидывают из двери стороны s — он кувыркается, лежит и убегает
function ejectDriver(c,s){
  const[x,y]=doorPt(c,s,2),crook=c.gang||c.bandit;
  carSetAI(c);const p=carOut(c,0,x,y,true);
  c.hostile=false;c.bandit=false;c.gm=null;
  c.people.forEach((o,i)=>{if(!o||o.cop||o.rider)return;   // пассажиры выбираются сами, каждый в свою дверь
    const r=carOut(c,i,...exitSpot(c,i,12));if(!outArmed(r)){r.flee=6;r.fx=player.x;r.fy=player.y;}});
  if(c.police){const k=crewOf(c);if(k)deployCops(c,k);c.copsOut=false;}   // напарники и кузов — наружу, в бой; машина уже не «полицейская на выезде»
  if(!crook&&stars()<1)addWanted(c.police?1.6:.5);   // уже в розыске — за угон звёзд не добавляем; за машину банды их не дают
  outArmed(p);                                   // бандит, отлежавшись, вернётся за машиной или откроет огонь
  fling(p,c,s);
  // копы и бандиты — всегда, из гражданских часть (peds.json › temper › reclaim_chance): встаёт, выкидывает игрока из машины и лезет в драку (peds.js, updReclaim)
  if(c.police||c.gang)p.reclaim=c;   // копы и бандиты всегда возвращаются и сразу выкидывают угонщика (peds.js, updReclaim)
  else if(c.type!=='army'&&R()<(playerArmed()?TEMPER.fightArmed:TEMPER.reclaim))p.reclaim=c;
  else{p.flee=6;p.fx=player.x;p.fy=player.y;}
  c.driver=null;
}
// игрок лезет через правую дверь s: переднего пассажира (c.people[1]) выкидывает из неё — кувырок, лежит, убегает (силовик — встаёт и в бой)
function ejectFrontPax(c,s){
  const o=c.people[1];if(!o||o.rider)return false;
  const[x,y]=doorPt(c,s,2),p=carOut(c,1,x,y,true);
  fling(p,c,s);if(!p.cop&&!outArmed(p)){p.flee=6;p.fx=player.x;p.fy=player.y;}
  return true;
}
// то же для игрока — с тряской и звуком
function flingPlayer(c,s){fling(player,c,s);shake=Math.max(shake,4);sfxPunch('body');}
// у машины есть дверь водителя с анимацией (вертолёт, танк и гусеницы — без неё)
function hasDoor(c){return !c.spec.heli&&!(c.spec.cannon&&!c.spec.cannon.plasma)&&!c.spec.tracks;}
// с какой стороны вытаскивать водителя из машины c: со стороны руля, если там не стена
function driverDoor(c){const w=c.spec.wheelS,[x,y]=doorPt(c,w,BOARD.stand);return solidCircle(x,y,5)?-w:w;}
// путь к двери s машины c для p: с другого борта — вдоль своего борта за ближний бампер, оттуда за угол, а не в бок кузова
function doorRoute(c,B,p){
  const[al,ly]=carToLocal(c,p.x,p.y),w=c.spec.w,h=c.spec.h;
  if(B.rear){                                       // к корме: из-за борта — сначала за задний угол
    if(al<-w/2-2)return entryPt(c,B);
    const q=ly<0?-1:1;return carToWorld(c,Math.abs(ly)<h/2+6?[al,q*(h/2+10)]:[-w/2-9,q*(h/2+10)]);}
  const s=B.s,sd=-ly*s;
  if(sd>h/2-2)return entryPt(c,B);                  // уже на стороне двери
  const f=(al<0?-1:1)*(w/2+9),o=(Math.abs(al)<w/2+1?sd:h/2+10)*s;   // у бампера — сразу за угол
  return carToWorld(c,[f,-o]);}
// с какой стороны p тянет водителя: со стороны руля, а если долго не может к ней пробиться (машины стоят вплотную) — через ближнюю
function grabSide(p,c){const s=driverDoor(c);if(p.grabC!==c){p.grabC=c;p.grabS=s;p.grabT=0;}
  if(p.grabS===s&&p.grabT>BOARD.giveSide){const o=-s,[x,y]=doorPt(c,o,BOARD.stand);if(!solidCircle(x,y,5))p.grabS=o;}
  return p.grabS;}
// p (коп, хозяин машины) бежит к двери машины c; true — уже у неё. У двери не замирает, а идёт за ней вплотную:
// иначе еле катящаяся машина тут же уезжает из-под рук, и вытащить водителя не получается
function runToDoor(p,c,sp,k){
  const s=grabSide(p,c),[dx,dy]=doorPt(c,s,BOARD.stand),dd=Math.hypot(dx-p.x,dy-p.y);
  if(dd<BOARD.grab){
    if(dd>.3){const m=Math.min(dd,sp*FOOT*k);moveCircle(p,(dx-p.x)/dd*m,(dy-p.y)/dd*m,4.5);p.step+=dt*12*FOOT*m/(sp*FOOT*k||1);}
    p.a=Math.atan2(c.y-p.y,c.x-p.x);return true;}
  const[wx,wy]=doorRoute(c,{s,row:0},p),dw=Math.hypot(wx-p.x,wy-p.y);
  // не приближается (упёрся в соседнюю машину, его отталкивают) — шаг в сторону, как в copStep
  if(dw>(p.rtdD??1e9)-.05*k){p.rtdT=(p.rtdT||0)+dt;p.grabT+=dt;if(p.rtdT>.4&&!(p.det>0)){p.det=.7;p.da=(R()<.5?1:-1)*PI/2;p.rtdT=0;}}else p.rtdT=0;
  p.rtdD=dw;copStep(p,wx,wy,Math.min(sp,dw/(FOOT*k||1)),k);return false;}
// игрока выкидывают из его машины через дверь s (коп при задержании, хозяин угнанной машины): кувырок, лежит, встаёт
function throwOut(s){
  const c=player.car;if(!c)return;
  if(rideThrown(s))return;                          // пассажира выкидывает — водитель остаётся за рулём
  let[x,y]=doorPt(c,s,2);if(solidCircle(x,y,5)){s=-s;[x,y]=doorPt(c,s,2);}
  c.driver=null;c.coast=true;c.door=1;c.doorS=s;player.car=null;player.x=x;player.y=y;
  flingPlayer(c,s);
}
// выкинутый из машины (игрок или прохожий): кувыркается по инерции, лежит, встаёт
function tumbleTick(o,k,r){
  if(o.tumble>0){o.tumble-=dt;moveCircle(o,o.tvx*k,o.tvy*k,r,o===player);o.tvx*=Math.pow(.9,k);o.tvy*=Math.pow(.9,k);
    o.a+=o.spin*dt*Math.max(0,o.tumble/BOARD.tumble);}
  else if((o.down-=dt)<=0)o.lie=false;
}
function boardCar(best){
  carEvict(best);                                   // за руль садимся без попутчиков (пассажиры задания остаются)
  best.driver='player';best.coast=false;player.car=best;best.routeOk=false;best.st=0;best.station=null;best.hospCar=null;carName=best.spec.name;carNameT=2.2;
  rewardOnBoard(best);                              // бонус за посадку: скорая лечит, полицейские машины дают ствол и броню (jobs.json › board_rewards)
  if(best.burnT>0)toast(t('toast.car_on_fire'),'#ff8a3a',1.5);
  else if(best.frozen>0)toast(t('toast.car_frozen'),'#bfeaff',2.5);
  else if(best.spec.cannon)toast(t('toast.tank_controls'),'#ffd23a',3.5);
}
