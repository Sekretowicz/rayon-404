// «Район 404» — игрок: сесть / выйти.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ИГРОК: СЕСТЬ / ВЫЙТИ ----------
function toggleCar(){
  if(state!=='play'||storyLocked())return;
  if(dialogTalk())return;                            // рядом собеседник: F — заговорить (dialog.js)
  if(billiardsTalk())return;                         // рядом бильярдный стол: F — сыграть (billiards.js)
  if(pokerTalk())return;                             // рядом покерный стол: F — сыграть (poker.js)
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
    // руль слева — выходим в левую дверь (s=1: слева по ходу), справа — только если слева стена.
    // На ходу выпрыгиваем сразу, а брошенная машина катится дальше накатом, без ручника (c.coast, update.js)
    for(const s of[1,-1]){const ex=c.x+sa*(c.spec.h/2+12)*s,ey=c.y-ca*(c.spec.h/2+12)*s;
      if(!solidCircle(ex,ey,7)){player.x=ex;player.y=ey;player.a=c.a;c.driver=null;c.coast=true;player.car=null;if(hasDoor(c)){c.door=1;c.doorS=s;}return;}}
    toast(t('toast.cant_exit'),'#ccc',1);return;
  }
  let best=null,bd=62;
  for(const c of cars){if(c.dead||c.sink)continue;const d=Math.hypot(c.x-player.x,c.y-player.y);if(d<bd){bd=d;best=c;}}
  if(!best){toast(t('toast.no_car'),'#ccc',1);return;}
  if(best.crew>0){if(best.gang)gangAlert(best.x,best.y,best.fac);else vigBail(best);}   // бандиты не сдают тачку — выскакивают и стреляют
  if(hasDoor(best)){                            // обычная машина — через дверь, с анимацией (jackTick)
    const free=[1,-1].filter(s=>{const[x,y]=doorPt(best,s,BOARD.stand);return !solidCircle(x,y,5);}),   // к ближней свободной двери
      dd=s=>{const[x,y]=doorPt(best,s,BOARD.stand);return Math.hypot(x-player.x,y-player.y);},side=free.sort((a,b)=>dd(a)-dd(b))[0];
    if(side){if(best.driver==='ai')best.jacked=true;best.doorS=side;
      JACK={c:best,s:side,ph:'reach',t:0,x0:player.x,y0:player.y,T:clamp(dd(side)/BOARD.reachSpeed,.05,BOARD.reach)};return;}
  }
  if(best.driver==='ai')ejectDriver(best,1);
  boardCar(best);
}
// ---------- ПОСАДКА С АНИМАЦИЕЙ (peds.json › board) ----------
// JACK — игрок садится через ближнюю свободную дверь: reach — подбегает (дверь открывается на подходе), open — ждёт, пока
// откроется до конца, pull — выдёргивает водителя (если есть), in — без остановки уходит через проём под кузов на место водителя.
// Пока идёт посадка, игрок не управляется (update.js), машину с водителем держим на месте (c.jacked)
let JACK=null;
// точка у двери водителя: s=1 — левый борт (руль слева), -1 — правый; out — насколько от борта
// держать задние двери фургона открытыми ещё t секунд (по умолчанию rear_stay_s); анимация — update.js, вид — drawRearDoors
function kickRear(c,t){if(c&&c.spec.rear&&!c.dead)c.rearT=Math.max(c.rearT||0,t??BOARD.rearStay);}
function doorPt(c,s,out){const ca=Math.cos(c.a),sa=Math.sin(c.a),f=doorHinge(c)-doorLen(c)*.8,o=(c.spec.h/2+out)*s;
  return[c.x+ca*f+sa*o,c.y+sa*f-ca*o];}
// игрок уже садится в машину c (или в любую) — его рисуют до машины, и кузов его закрывает
function jackIn(c){return !!JACK&&JACK.ph==='in'&&(!c||JACK.c===c);}
function jackStop(){if(JACK)JACK.c.jacked=false;JACK=null;}
function jackTick(){
  const J=JACK,c=J.c;
  if(c.dead||c.sink||state!=='play'||player.car||METRO_P||player.hp<=0||!cars.includes(c)){jackStop();return;}
  if(J.pax&&c.driver!=='ai'){jackStop();return;}                  // пассажир: водитель пропал (угнали, убили)
  J.t+=dt;const go=ph=>{J.ph=ph;J.t=0;};
  const[dx,dy]=doorPt(c,J.s,BOARD.stand);
  if(J.ph==='reach'){const u=Math.min(1,J.t/J.T);   // бежит ровно, без остановки; дверь начинает открываться на подходе
    player.x=J.x0+(dx-J.x0)*u;player.y=J.y0+(dy-J.y0)*u;player.step+=dt*12*FOOT;
    if(Math.hypot(dx-J.x0,dy-J.y0)>2)player.a=Math.atan2(dy-J.y0,dx-J.x0);
    c.door=Math.max(c.door||0,1-(J.T-J.t)/BOARD.open);
    if(u>=1){J.x0=dx;J.y0=dy;go(c.driver==='ai'||J.pax?'open':'in');}return;}
  c.door=Math.min(1,(c.door||0)+dt/BOARD.open);
  if(J.ph==='open'){player.x=dx;player.y=dy;player.a=c.a+PI/2*J.s;   // водителя тянем, когда дверь открыта до конца
    if(J.pax){if(c.door>=1){J.x0=player.x;J.y0=player.y;go('in');}return;}   // пассажир: водителя не трогаем, ждём открытой двери
    if(c.door>=1){   // с левой стороны тянем водителя; с правой — только переднего пассажира (если есть), водитель вылетит сам, когда игрок нырнёт внутрь
      if(J.s===1){ejectDriver(c,J.s);go('pull');}
      else if(ejectFrontPax(c,J.s))go('pull');
      else{jackStartIn(c,J);go('in');}}
    return;}
  if(J.ph==='pull'){const u=Math.min(1,J.t/BOARD.pull),b=Math.sin(u*PI)*BOARD.lean;   // откидывается назад, вытаскивая водителя (или пассажира)
    const[lx,ly]=doorPt(c,J.s,BOARD.stand+b);player.x=lx;player.y=ly;player.a=c.a+PI/2*J.s;if(u>=1){jackStartIn(c,J);J.fromPull=true;go('in');}return;}
  if(J.ph==='in'){const[sx,sy]=doorPt(c,J.pax?-1:1,-c.spec.h/4),T=Math.max(BOARD.enter,Math.hypot(sx-J.x0,sy-J.y0)/BOARD.reachSpeed),u=Math.min(1,J.t/T);   // на место водителя (слева), через салон — и с правой двери
    const e=J.fromPull?u*u*(3-2*u):u*(1.5-.5*u);   // после рывка с водителем — плавный старт; на бегу скорость не теряем, а к месту водителя замедляемся
    player.x=J.x0+(sx-J.x0)*e;player.y=J.y0+(sy-J.y0)*e;player.step+=dt*12*FOOT;   // рисуется под кузовом (render/world.js), без уменьшения
    const ta=Math.atan2(sy-J.y0,sx-J.x0),da=((ta-player.a+PI*3)%(PI*2))-PI;player.a+=da*Math.min(1,dt*16);   // корпус плавно разворачивается в салон — «ныряет» головой вперёд
    if(u>=1){JACK=null;c.jacked=false;if(J.pax)rideSeat(c,J.dest,J.kick);else boardCar(c);}}
}
// водитель-ИИ (и пассажиры) покидают машину: водителя выкидывают из двери стороны s — он кувыркается, лежит и убегает
function ejectDriver(c,s){
  const ca=Math.cos(c.a),sa=Math.sin(c.a),[x,y]=doorPt(c,s,2),p=mkPed(x,y);
  if(c.drv){p.shirt=c.drv.shirt;p.skin=c.drv.skin;p.hair=c.drv.hair;}
  if(c.pax)for(const[i,o]of c.pax.entries()){if(!o)continue;const q=i===1?-s:s,f=i===0?4:-10,r=mkPed(c.x+ca*f-sa*22*q,c.y+sa*f+ca*22*q);   // пассажиры выскакивают сами: передний — с другой стороны
    r.shirt=o.shirt;r.skin=o.skin;r.hair=o.hair;r.flee=6;r.fx=player.x;r.fy=player.y;peds.push(r);}
  if(c.pax)c.pax=[];
  if(c.police){const u=UNITS[c.type];p.shirt=u.shirt;p.unit=c.type==='police'?undefined:c.type;p.uni=c.type==='police';}
  if(c.type==='army'){c.cab=Math.max(0,c.cab-1);deployCops(c,c.troops+c.cab);}   // водитель бежит, напарник и кузов — в бой
  if(stars()<1)addWanted(c.police?1.6:.5);     // уже в розыске — за угон звёзд не добавляем
  const v=BOARD.throwV,bk=(R()-.3)*v*.5;      // вылетает вбок от борта, чуть вдоль кузова
  p.tvx=sa*s*v+ca*bk;p.tvy=-ca*s*v+sa*bk;p.a=Math.atan2(p.tvy,p.tvx);p.spin=(R()<.5?-1:1)*(8+R()*5);
  p.tumble=BOARD.tumble;p.down=BOARD.lie;p.lie=true;
  // копы и бандиты — всегда, из гражданских часть (peds.json › temper › reclaim_chance): встаёт, выкидывает игрока из машины и лезет в драку (peds.js, updReclaim)
  if(c.police||c.gang)p.reclaim=c;   // копы и бандиты всегда возвращаются и сразу выкидывают угонщика (peds.js, updReclaim)
  else if(c.type!=='army'&&R()<(playerArmed()?TEMPER.fightArmed:TEMPER.reclaim))p.reclaim=c;
  else{p.flee=6;p.fx=player.x;p.fy=player.y;}
  peds.push(p);c.driver=null;
}
// игрок лезет через правую дверь s: переднего пассажира (c.pax[0]) выкидывает из неё — кувырок, лежит, убегает; на его месте остаётся пустота (null)
function ejectFrontPax(c,s){
  const o=c.pax&&c.pax[0];if(!o)return false;
  const ca=Math.cos(c.a),sa=Math.sin(c.a),[x,y]=doorPt(c,s,2),p=mkPed(x,y),v=BOARD.throwV,bk=(R()-.3)*v*.5;
  p.shirt=o.shirt;p.skin=o.skin;p.hair=o.hair;
  p.tvx=sa*s*v+ca*bk;p.tvy=-ca*s*v+sa*bk;p.a=Math.atan2(p.tvy,p.tvx);p.spin=(R()<.5?-1:1)*(8+R()*5);
  p.tumble=BOARD.tumble;p.down=BOARD.lie;p.lie=true;p.flee=6;p.fx=player.x;p.fy=player.y;
  peds.push(p);c.pax[0]=null;return true;
}
// игрок уже внутри и ныряет к рулю: если сел справа, водитель сам вываливается налево (его дверь, s=1)
function jackStartIn(c,J){J.x0=player.x;J.y0=player.y;if(J.s<0&&c.driver==='ai')ejectDriver(c,1);}
// игрок летит из двери s машины c: кувырок, лежит, встаёт
function flingPlayer(c,s){
  const ca=Math.cos(c.a),sa=Math.sin(c.a),v=BOARD.throwV;
  player.tvx=sa*s*v;player.tvy=-ca*s*v;player.a=Math.atan2(player.tvy,player.tvx);player.spin=(R()<.5?-1:1)*(8+R()*5);
  player.tumble=BOARD.tumble;player.down=BOARD.lie;player.lie=true;shake=Math.max(shake,4);sfxPunch('body');
}
// у машины есть дверь водителя с анимацией (вертолёт, танк и гусеницы — без неё)
function hasDoor(c){return !c.spec.heli&&!(c.spec.cannon&&!c.spec.cannon.plasma)&&!c.spec.tracks;}
// с какой стороны вытаскивать водителя из машины c: со стороны руля (слева), если там не стена
function driverDoor(c){const[x,y]=doorPt(c,1,BOARD.stand);return solidCircle(x,y,5)?-1:1;}
// путь к двери s машины c для p: с другого борта — вдоль своего борта за ближний бампер, оттуда за угол, а не в бок кузова
function doorRoute(c,s,p){
  const ca=Math.cos(c.a),sa=Math.sin(c.a),rx=p.x-c.x,ry=p.y-c.y,al=rx*ca+ry*sa,sd=(rx*sa-ry*ca)*s,[dx,dy]=doorPt(c,s,BOARD.stand);
  if(sd>c.spec.h/2-2)return[dx,dy];                 // уже на стороне двери
  const f=(al<0?-1:1)*(c.spec.w/2+9),o=(Math.abs(al)<c.spec.w/2+1?sd:c.spec.h/2+10)*s;   // у бампера — сразу за угол
  return[c.x+ca*f+sa*o,c.y+sa*f-ca*o];}
// с какой стороны p тянет водителя: со стороны руля, а если долго не может к ней пробиться (машины стоят вплотную) — через ближнюю
function grabSide(p,c){const s=driverDoor(c);if(p.grabC!==c){p.grabC=c;p.grabS=s;p.grabT=0;}
  if(p.grabS===s&&p.grabT>BOARD.giveSide){const o=-s,[x,y]=doorPt(c,o,BOARD.stand);if(!solidCircle(x,y,5))p.grabS=o;}
  return p.grabS;}
// p (коп, хозяин машины) бежит к двери машины c; true — уже стоит у неё
function runToDoor(p,c,sp,k){
  const s=grabSide(p,c),[dx,dy]=doorPt(c,s,BOARD.stand);
  if(Math.hypot(dx-p.x,dy-p.y)<BOARD.grab){p.a=Math.atan2(c.y-p.y,c.x-p.x);return true;}
  const[wx,wy]=doorRoute(c,s,p),dw=Math.hypot(wx-p.x,wy-p.y);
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
  best.driver='player';best.coast=false;player.car=best;best.routeOk=false;best.st=0;best.station=null;best.hospCar=null;carName=best.spec.name;carNameT=2.2;
  boardLoot(best);
  if(best.burnT>0)toast(t('toast.car_on_fire'),'#ff8a3a',1.5);
  else if(best.spec.cannon)toast(t('toast.tank_controls'),'#ffd23a',3.5);
}
// в машине силовиков лежит снаряжение (law.json › units › on_board): ствол с патронами, бронежилет; у каждой машины — один раз
function boardLoot(c){
  const L=c.police&&!c.looted&&UNITS[c.type]&&UNITS[c.type].board;if(!L)return;c.looted=true;
  if(L.weapon){giveWeapon(L.weapon,L.ammo);     // новый ствол сразу в руках — выйдешь из машины уже с ним
    toast(t('toast.board_weapon',{weapon:WEAPONS[L.weapon].label,n:L.ammo}),'#ffd23a',3);}
  if(L.armor&&player.armor<L.armor){player.armor=L.armor;toast(t('toast.board_armor'),'#8fc4ff',3);}
}
