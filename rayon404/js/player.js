// «Район 404» — игрок: сесть / выйти.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ИГРОК: СЕСТЬ / ВЫЙТИ ----------
function toggleCar(){
  if(state!=='play')return;
  if(player.car){
    const c=player.car,ca=Math.cos(c.a),sa=Math.sin(c.a);
    for(const s of[-1,1]){const ex=c.x+sa*(c.spec.h/2+12)*s,ey=c.y-ca*(c.spec.h/2+12)*s;
      if(!solidCircle(ex,ey,7)){player.x=ex;player.y=ey;player.a=c.a;c.driver=null;player.car=null;return;}}
    toast(t('toast.cant_exit'),'#ccc',1);return;
  }
  let best=null,bd=62;
  for(const c of cars){if(c.dead)continue;const d=Math.hypot(c.x-player.x,c.y-player.y);if(d<bd){bd=d;best=c;}}
  if(!best){toast(t('toast.no_car'),'#ccc',1);return;}
  if(best.crew>0){if(best.gang)gangAlert(best.x,best.y,best.fac);else vigBail(best);}   // бандиты не сдают тачку — выскакивают и стреляют
  else if(best.driver==='ai'){
    const ca=Math.cos(best.a),sa=Math.sin(best.a);const p=mkPed(best.x+sa*22,best.y-ca*22);
    if(best.police){const u=UNITS[best.type];p.shirt=u.shirt;p.unit=best.type==='police'?undefined:best.type;p.uni=best.type==='police';}
    if(best.type==='army'){best.cab=Math.max(0,best.cab-1);deployCops(best,best.troops+best.cab);}   // водитель бежит, напарник и кузов — в бой
    if(stars()<1)addWanted(best.police?1.6:.5);     // уже в розыске — за угон звёзд не добавляем
    p.flee=6;p.fx=player.x;p.fy=player.y;peds.push(p);
  }
  best.driver='player';player.car=best;best.routeOk=false;best.st=0;carName=best.spec.name;carNameT=2.2;
  if(best.burnT>0)toast(t('toast.car_on_fire'),'#ff8a3a',1.5);
}
