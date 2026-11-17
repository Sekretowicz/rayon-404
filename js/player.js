// «Район 404» — игрок: сесть / выйти.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ИГРОК: СЕСТЬ / ВЫЙТИ ----------
function toggleCar(){
  if(state!=='play')return;
  if(metroUse())return;                              // у станции метро, на платформе или в поезде — F для метро (metro.js)
  if(!player.car&&player.z>0)return;                // наверху (настил, переход — world/levels.js) машин нет
  if(player.car){
    if(player.car.spec.heli&&heliKey(player.car))return;   // вертолёт в воздухе: F — посадка, выход — после касания
    const c=player.car,ca=Math.cos(c.a),sa=Math.sin(c.a);
    // руль слева — выходим в левую дверь (s=1: слева по ходу), справа — только если слева стена.
    // На ходу выпрыгиваем сразу, а брошенная машина катится дальше накатом, без ручника (c.coast, update.js)
    for(const s of[1,-1]){const ex=c.x+sa*(c.spec.h/2+12)*s,ey=c.y-ca*(c.spec.h/2+12)*s;
      if(!solidCircle(ex,ey,7)){player.x=ex;player.y=ey;player.a=c.a;c.driver=null;c.coast=true;player.car=null;return;}}
    toast(t('toast.cant_exit'),'#ccc',1);return;
  }
  let best=null,bd=62;
  for(const c of cars){if(c.dead||c.sink)continue;const d=Math.hypot(c.x-player.x,c.y-player.y);if(d<bd){bd=d;best=c;}}
  if(!best){toast(t('toast.no_car'),'#ccc',1);return;}
  if(best.crew>0){if(best.gang)gangAlert(best.x,best.y,best.fac);else vigBail(best);}   // бандиты не сдают тачку — выскакивают и стреляют
  else if(best.driver==='ai'){
    const ca=Math.cos(best.a),sa=Math.sin(best.a);const p=mkPed(best.x+sa*22,best.y-ca*22);
    if(best.drv){p.shirt=best.drv.shirt;p.skin=best.drv.skin;p.hair=best.drv.hair;}
    if(best.pax)for(const[i,o]of best.pax.entries()){const s=i===1?-1:1,f=i===0?4:-10,q=mkPed(best.x+ca*f-sa*22*s,best.y+sa*f+ca*22*s);   // пассажиры — на свою сторону
      q.shirt=o.shirt;q.skin=o.skin;q.hair=o.hair;q.flee=6;q.fx=player.x;q.fy=player.y;peds.push(q);}
    if(best.pax)best.pax=[];
    if(best.police){const u=UNITS[best.type];p.shirt=u.shirt;p.unit=best.type==='police'?undefined:best.type;p.uni=best.type==='police';}
    if(best.type==='army'){best.cab=Math.max(0,best.cab-1);deployCops(best,best.troops+best.cab);}   // водитель бежит, напарник и кузов — в бой
    if(stars()<1)addWanted(best.police?1.6:.5);     // уже в розыске — за угон звёзд не добавляем
    p.flee=6;p.fx=player.x;p.fy=player.y;peds.push(p);
  }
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
