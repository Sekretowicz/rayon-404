// «Район 404» — население вокруг игрока, возрождение.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
let popT=0,copT=0;
function population(){
  const far=(o,d)=>Math.hypot(o.x-player.x,o.y-player.y)>d;
  cars=cars.filter(c=>c===player.car||(c.crew>0&&c.bandit)||(!c.gone&&!far(c,c.dead?1300:1900)));
  peds=peds.filter(p=>p.fare||(p.bandit&&!p.dead)||(!far(p,1500)&&!(p.dead&&p.dt>40)));
  cash=cash.filter(m=>!far(m,1600));
  items=items.filter(it=>it.home||!far(it,1800));
  if(!player.weapons.pistol&&!items.some(it=>it.home))items.push({x:GUNSPOT.x,y:GUNSPOT.y,kind:'gun',gun:'pistol',n:WEAPONS.pistol.start,home:true});
  const AB=PICK.ammo_box;if(player.weapons[AB.weapon]&&items.filter(it=>it.kind==='ammo').length<AB.max_on_map&&R()<AB.spawn_chance){   // коробки патронов на тротуарах вокруг
    const r=spawnRoadPos(500,1300);if(r){const s=sidewalkNear(r.x,r.y);items.push({x:s.x,y:s.y,kind:'ammo',gun:AB.weapon,n:AB.ammo});}}
  for(const[kind,max,ch]of[['med',PICK.medkit.max_on_map,PICK.medkit.spawn_chance],['armor',PICK.armor.max_on_map,PICK.armor.spawn_chance]])   // аптечки и бронежилеты — случайно на тротуарах вокруг
    if(items.filter(it=>it.kind===kind).length<max&&R()<ch){const r=spawnRoadPos(450,1500);if(r){const s=sidewalkNear(r.x,r.y);items.push({x:s.x,y:s.y,kind,n:1});}}
  const civ=cars.filter(c=>c.driver==='ai'&&!c.police&&!c.bandit&&!c.gang).length;
  for(const f of Object.keys(FAC))if(cars.filter(c=>c.gang&&c.crew>0&&(c.fac||'skull')===f).length<(CM?2:1)&&R()<FAC[f].spawnChance)spawnGangCar(f);   // банды иногда выезжают в город
  for(let i=civ;i<20;i++)spawnCar(720,1400,false);
  const alive=peds.filter(p=>!p.dead).length;
  for(let i=alive;i<38;i++)spawnPed(560,1200);
}
function respawn(pos){
  if(taxi){taxiEnd(null);taxiStreak=0;}
  if(vig)vigEnd(null);
  if(player.car){player.car.driver=null;player.car=null;}
  player.x=pos.x;player.y=pos.y;player.hp=100;player.armor=0;wanted=0;starCD=0;calm=0;bustT=0;
  cars=cars.filter(c=>!(c.police&&c.driver==='ai'&&Math.hypot(c.x-pos.x,c.y-pos.y)<1500));
  peds=peds.filter(p=>!p.cop);tracers=[];
  state='play';cam.x=pos.x;cam.y=pos.y;
}
