// «Район 404» — население вокруг игрока, возрождение.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
let popT=0,copT=0;
// у полицейского участка вдоль тротуара стоят машины отрядов (law.json › parked_at_station): пустые, без водителя.
// Угнали или разбили — новая появляется на месте, когда игрок далеко и не видит, как она возникает
const STATION=(()=>{const e=EDGES[COPS.e],sd=COPS.side,out=[],gap=10;
  let s=COPS.s-(STATION_TYPES.reduce((v,id)=>v+SPECS[id].w+gap,0)-gap)/2;   // ряд машин — по центру напротив участка
  for(const type of STATION_TYPES){const sp=SPECS[type];s+=sp.w/2;
    const p=pointAt(e,clamp(s,e.ta+sp.w/2,e.len-e.tb-sp.w/2)),o=sd*(e.hw+sp.h/2+1);   // на тротуаре, у самого бордюра
    out.push({type,x:p[0]-p[3]*o,y:p[1]+p[2]*o,a:Math.atan2(p[3],p[2])+(sd<0?PI:0)});s+=sp.w/2+gap;}
  return out;})();
function stationCars(force){
  STATION.forEach((st,i)=>{
    if(cars.some(c=>c.station===i&&!c.dead))return;
    if(!force&&Math.hypot(st.x-player.x,st.y-player.y)<900)return;
    if(cars.some(c=>Math.hypot(c.x-st.x,c.y-st.y)<SPECS[st.type].w*.8))return;   // место занято
    const c=makeCar(st.type,st.x,st.y,st.a,null);c.station=i;cars.push(c);});
}
function population(){
  const far=(o,d)=>Math.hypot(o.x-player.x,o.y-player.y)>d;
  cars=cars.filter(c=>c===player.car||(c.jetAI&&!c.gone)||(c.ffBurn&&!c.dead)||c.burgVan||(c.race&&!c.dead)||(c.ordered&&!c.dead)||((c.bandit||c.hostile)&&carArmed(c))||c.rb||c.scene||(c.story&&!c.dead)||(c.goal&&!far(c,FIRE.maxD+1900))||(!c.gone&&!far(c,c.dead?1300:1900))&&!(c.park&&!c.driver&&far(c,parkDespawnR())));   // пожарная на вызове не исчезает по дороге
  peds=peds.filter(p=>p.fare||(p.patient&&!p.dead)||(p.ffVictim&&!p.dead)||(p.rb&&!p.dead)||(p.scene&&!p.dead)||(p.story&&!p.dead)||(p.bandit&&!p.dead)||(!far(p,1500)&&!(p.dead&&p.dt>40)));
  cash=cash.filter(m=>!far(m,1600));
  items=items.filter(it=>it.home||!far(it,1800));
  if(!player.weapons.pistol&&!items.some(it=>it.home))items.push({x:GUNSPOT.x,y:GUNSPOT.y,kind:'gun',gun:'pistol',n:WEAPONS.pistol.start,home:true});
  const AB=PICK.ammo_box;if(player.weapons[AB.weapon]&&items.filter(it=>it.kind==='ammo').length<AB.max_on_map&&R()<AB.spawn_chance){   // коробки патронов на тротуарах вокруг
    const r=spawnRoadPos(500,1300);if(r){const s=sidewalkNear(r.x,r.y);items.push({x:s.x,y:s.y,kind:'ammo',gun:AB.weapon,n:AB.ammo});}}
  for(const[kind,max,ch]of[['med',PICK.medkit.max_on_map,PICK.medkit.spawn_chance],['armor',PICK.armor.max_on_map,PICK.armor.spawn_chance]])   // аптечки и бронежилеты — случайно на тротуарах вокруг
    if(items.filter(it=>it.kind===kind).length<max&&R()<ch){const r=spawnRoadPos(450,1500);if(r){const s=sidewalkNear(r.x,r.y);items.push({x:s.x,y:s.y,kind,n:1});}}
  const ST=PICK.star;if(items.filter(it=>it.kind==='star').length<ST.max_on_map&&R()<ST.spawn_chance){   // звёзды, снимающие розыск, — редко и подальше
    const r=spawnRoadPos(700,1700);if(r){const s=sidewalkNear(r.x,r.y);items.push({x:s.x,y:s.y,kind:'star',n:1});}}
  const RP=PICK.repair;if(vig&&items.filter(it=>it.kind==='repair').length<RP.max_on_map&&R()<RP.spawn_chance){   // во время патруля на дороге иногда лежит чинилка: служебную машину в мастерской не обслужат
    const r=spawnRoadPos(350,1100);if(r)items.push({x:r.x,y:r.y,kind:'repair',n:1});}
  const civ=cars.filter(c=>c.driver==='ai'&&!c.police&&!c.bandit&&!c.gang).length;
  for(const f of Object.keys(FAC))if(cars.filter(c=>c.gang&&(c.fac||'skull')===f&&carArmed(c)).length<(CM?2:1)&&R()<FAC[f].spawnChance)spawnGangCar(f);   // банды иногда выезжают в город
  stationCars(false);
  parkedCars(false);                                 // припаркованные машины карты (parked.js)
  hellLimo();                                        // адский лимузин у метро, если ад пройден (hell.js)
  shiftSpawnCars(false);                               // скорые у больниц (missions/paramedic.js)
  baseLife();                                        // солдаты и джипы у военной части (army.js)
  if(!(RACE&&RACE.noTraffic))for(let i=civ;i<POP.cars;i++)spawnCar(720,1400,false);   // на гонке трафика нет (missions/race.js)
  const alive=peds.filter(p=>!p.dead).length;
  for(let i=alive;i<POP.peds;i++)spawnPed(560,1200);
  if(peds.filter(p=>p.beat&&p.cop&&!p.dead).length<BEAT.count&&R()<BEAT.spawn_chance)spawnBeatCop(560,1200);   // пеший патруль (law.json › beat)
}
function respawn(pos){
  if(HELLK)hellLeave(false);                        // вышли из игры из ада — мир на место (hell.js)
  jackStop();player.lie=false;player.tumble=0;      // не досел в машину, лежал выкинутый (player.js)
  storyAbort();                                     // миссия и кат-сцена прерываются (story.js)
  shiftStopAll();player.crate=false;                 // смены в машинах кончаются (missions/registry.js)
  if(RACE)raceEnd(null);
  rideReset();
  if(player.car){player.car.driver=null;player.car=null;}
  player.x=pos.x;player.y=pos.y;player.hp=player.maxHp;player.armor=0;wanted=0;starCD=0;calm=0;bustT=0;
  Object.assign(player,{burn:0,swim:false,up:false,punch:0});lvReset(player);METRO_P=null;
  resetWorld();
  state='play';cam.x=SIMVIEW.x=pos.x;cam.y=SIMVIEW.y=pos.y;
}
// больница или участок — мир с чистого листа: ни горящих машин, ни огня, ни снарядов, ни злых банд и солдат
// из прошлой жизни (иначе машина, подбитая до смерти, взрывается после возрождения и даёт звёзды)
function resetWorld(){
  cars=[];peds=[];parts=[];decals=[];cash=[];floats=[];tracers=[];
  items=items.filter(it=>it.home);
  flames=[];fireSites=[];shells=[];heliShots=[];heliRockets=[];drops=[];
  resetRoadblocks();metroScenesReset();cyberReset();copChaseT=0;shake=0;hurtFlash=0;
  for(let i=0;i<POP.cars;i++)spawnCar(150,1300,false);
  for(let i=0;i<POP.peds;i++)spawnPed(60,1100);
  for(let i=0;i<BEAT.count;i++)spawnBeatCop(150,1100);
  parkedReset();stationCars(true);shiftSpawnCars(true);   // машины у участка и скорые у больниц на месте, парковки заново
  population();
}
