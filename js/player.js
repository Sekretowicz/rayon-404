// «Район 404» — игрок: сесть / выйти.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ИГРОК: СЕСТЬ / ВЫЙТИ ----------
function toggleCar(){
  if(state!=='play')return;
  if(metroUse())return;                              // у станции метро, на платформе или в поезде — F для метро (metro.js)
  if(JACK)return;                                   // уже садимся
  if(!player.car&&player.z>0)return;                // наверху (настил, переход — world/levels.js) машин нет
  if(player.car){
    if(player.car.spec.heli&&heliKey(player.car))return;   // вертолёт в воздухе: F — посадка, выход — после касания
    const c=player.car,ca=Math.cos(c.a),sa=Math.sin(c.a);
    // руль слева — выходим в левую дверь (s=1: слева по ходу), справа — только если слева стена.
    // На ходу выпрыгиваем сразу, а брошенная машина катится дальше накатом, без ручника (c.coast, update.js)
    for(const s of[1,-1]){const ex=c.x+sa*(c.spec.h/2+12)*s,ey=c.y-ca*(c.spec.h/2+12)*s;
      if(!solidCircle(ex,ey,7)){player.x=ex;player.y=ey;player.a=c.a;c.driver=null;c.coast=true;player.car=null;if(!c.spec.heli&&!c.spec.cannon&&!c.spec.tracks){c.door=1;c.doorS=s;}return;}}
    toast(t('toast.cant_exit'),'#ccc',1);return;
  }
  let best=null,bd=62;
  for(const c of cars){if(c.dead||c.sink)continue;const d=Math.hypot(c.x-player.x,c.y-player.y);if(d<bd){bd=d;best=c;}}
  if(!best){toast(t('toast.no_car'),'#ccc',1);return;}
  if(best.crew>0){if(best.gang)gangAlert(best.x,best.y,best.fac);else vigBail(best);}   // бандиты не сдают тачку — выскакивают и стреляют
  else if(!best.spec.heli&&!best.spec.cannon&&!best.spec.tracks){   // обычная машина — через дверь, с анимацией (jackTick)
    const side=[1,-1].find(s=>{const[x,y]=doorPt(best,s,BOARD.stand);return !solidCircle(x,y,5);});
    if(side){if(best.driver==='ai')best.jacked=true;const[dx,dy]=doorPt(best,side,BOARD.stand);
      JACK={c:best,s:side,ph:'reach',t:0,x0:player.x,y0:player.y,T:clamp(Math.hypot(dx-player.x,dy-player.y)/BOARD.reachSpeed,.05,BOARD.reach)};return;}
  }
  if(best.driver==='ai')ejectDriver(best,1);
  boardCar(best);
}
// ---------- ПОСАДКА С АНИМАЦИЕЙ (peds.json › board) ----------
// JACK — игрок садится: reach — подбегает к двери, open — открывает её, pull — выдёргивает водителя (если есть),
// in — садится: в полный рост уходит через проём под кузов. Пока идёт посадка, игрок не управляется (update.js), машину с водителем держим на месте (c.jacked)
let JACK=null;
// точка у двери водителя: s=1 — левый борт (руль слева), -1 — правый; out — насколько от борта
function doorPt(c,s,out){const ca=Math.cos(c.a),sa=Math.sin(c.a),f=c.spec.w*(BOARD.doorX-BOARD.doorLen*.8),o=(c.spec.h/2+out)*s;
  return[c.x+ca*f+sa*o,c.y+sa*f-ca*o];}
// игрок уже садится в машину c (или в любую) — его рисуют до машины, и кузов его закрывает
function jackIn(c){return !!JACK&&JACK.ph==='in'&&(!c||JACK.c===c);}
function jackStop(){if(JACK)JACK.c.jacked=false;JACK=null;}
function jackTick(){
  const J=JACK,c=J.c;
  if(c.dead||c.sink||state!=='play'||player.car||METRO_P||player.hp<=0||!cars.includes(c)){jackStop();return;}
  J.t+=dt;const go=ph=>{J.ph=ph;J.t=0;},face=c.a+PI/2*J.s;
  const[dx,dy]=doorPt(c,J.s,BOARD.stand);
  if(J.ph==='reach'){const u=Math.min(1,J.t/J.T),e=u*u*(3-2*u);
    player.x=J.x0+(dx-J.x0)*e;player.y=J.y0+(dy-J.y0)*e;player.step+=dt*12*FOOT;
    if(Math.hypot(dx-J.x0,dy-J.y0)>2)player.a=Math.atan2(dy-J.y0,dx-J.x0);
    if(u>=1){go('open');c.doorS=J.s;}return;}
  player.a=face;
  if(J.ph==='open'){player.x=dx;player.y=dy;c.door=Math.min(1,J.t/BOARD.open);
    if(J.t>=BOARD.open){if(c.driver==='ai'){ejectDriver(c,J.s);go('pull');}else go('in');}return;}
  if(J.ph==='pull'){const u=Math.min(1,J.t/BOARD.pull),b=Math.sin(u*PI)*BOARD.lean;   // откидывается назад, вытаскивая водителя
    const[lx,ly]=doorPt(c,J.s,BOARD.stand+b);player.x=lx;player.y=ly;if(u>=1)go('in');return;}
  if(J.ph==='in'){const u=Math.min(1,J.t/BOARD.enter),[sx,sy]=doorPt(c,J.s,-c.spec.h/4);
    player.x=dx+(sx-dx)*u;player.y=dy+(sy-dy)*u;player.step+=dt*8*FOOT;   // рисуется под кузовом — уходит под крышу (render/world.js)
    if(u>=1){JACK=null;c.jacked=false;boardCar(c);}}
}
// водитель-ИИ (и пассажиры) покидают машину: водителя выкидывают из двери стороны s — он кувыркается, лежит и убегает
function ejectDriver(c,s){
  const ca=Math.cos(c.a),sa=Math.sin(c.a),[x,y]=doorPt(c,s,2),p=mkPed(x,y);
  if(c.drv){p.shirt=c.drv.shirt;p.skin=c.drv.skin;p.hair=c.drv.hair;}
  if(c.pax)for(const[i,o]of c.pax.entries()){const q=i===1?-s:s,f=i===0?4:-10,r=mkPed(c.x+ca*f-sa*22*q,c.y+sa*f+ca*22*q);   // пассажиры выскакивают сами: передний — с другой стороны
    r.shirt=o.shirt;r.skin=o.skin;r.hair=o.hair;r.flee=6;r.fx=player.x;r.fy=player.y;peds.push(r);}
  if(c.pax)c.pax=[];
  if(c.police){const u=UNITS[c.type];p.shirt=u.shirt;p.unit=c.type==='police'?undefined:c.type;p.uni=c.type==='police';}
  if(c.type==='army'){c.cab=Math.max(0,c.cab-1);deployCops(c,c.troops+c.cab);}   // водитель бежит, напарник и кузов — в бой
  if(stars()<1)addWanted(c.police?1.6:.5);     // уже в розыске — за угон звёзд не добавляем
  const v=BOARD.throwV,bk=(R()-.3)*v*.5;      // вылетает вбок от борта, чуть вдоль кузова
  p.vx=sa*s*v+ca*bk;p.vy=-ca*s*v+sa*bk;p.a=Math.atan2(p.vy,p.vx);p.spin=(R()<.5?-1:1)*(8+R()*5);
  p.tumble=BOARD.tumble;p.down=BOARD.lie;p.lie=true;
  p.flee=6;p.fx=player.x;p.fy=player.y;peds.push(p);c.driver=null;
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
