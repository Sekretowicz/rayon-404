// «Район 404» — припаркованные машины: метки parked_car на карте (CityMap objects[], ассет из data/objects.json).
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
// props метки: car — конкретная машина (id из vehicles.json); group — группа или несколько через запятую (vehicles.json › groups);
// без car и group — группа traffic; chance — вероятность, что место занято (0…1, по умолчанию 1, на каждое «оживление»);
// keep — выставочное место (карта collection): занято всегда (мимо chance, fill и ещё не открытых машин) и «взводится» снова,
// как только ушло с экрана, а не когда игрок отошёл далеко; «лицо» метки (−y, при rot 0 — на север) — куда смотрит капот.
// Как в GTA: машина появляется, когда игрок подошёл ближе PARK.spawn и место вне экрана; исчезает, когда он ушёл дальше PARK.despawn.
// Если её угнали, взорвали, она уехала — на месте новая (случайная из группы, если задана группа) появится, только когда игрок
// отойдёт дальше PARK.despawn и вернётся. Числа — traffic.json › parked.
'use strict';
const PARKED=[],PARK_CELL=512,PARK_GRID=new Map(),PARK_OFF=new Set();   // PARK_OFF — места, где машина уже была (или не выпала по chance): ждут, пока игрок уйдёт
function parkedWeights(p,w){
  if(p.car!=null){if(!SPECS[p.car]){console.warn(w+': нет машины «'+p.car+'»');return null;}return{[p.car]:1};}
  const out={};
  for(const g of String(p.group||'traffic').split(/[,\s]+/).filter(Boolean)){
    if(!CAR_GROUPS[g]){console.warn(w+': нет группы машин «'+g+'»');continue;}
    for(const[id,wt]of Object.entries(CAR_GROUPS[g]))out[id]=Math.max(out[id]||0,wt);}   // машина в двух группах — не удваивается
  return Object.keys(out).length?out:null;}
for(const m of MAPMARKS){if(m.asset!=='parked_car')continue;
  const w='карта › '+m.id+' › parked_car',weights=parkedWeights(m.props,w);if(!weights)continue;
  const ch=m.props.chance==null?1:+m.props.chance;
  const s={x:m.x,y:m.y,a:m.a-PI/2,weights,chance:Number.isFinite(ch)?clamp(ch,0,1):1,keep:!!m.props.keep,c:null,off:false};   // a — курс машины: «лицо» метки смотрит вперёд
  PARKED.push(s);const k=Math.floor(s.x/PARK_CELL)*65536+Math.floor(s.y/PARK_CELL);let q=PARK_GRID.get(k);if(!q)PARK_GRID.set(k,q=[]);q.push(s);}
// случайная машина из групп (одно имя или список через запятую) с учётом открытых игроку; null — нечего выбирать
function carFromGroups(groups){
  const w={};for(const g of String(groups).split(/[,\s]+/).filter(Boolean))for(const[id,wt]of Object.entries(CAR_GROUPS[g]||{}))if(carUnlocked(id))w[id]=Math.max(w[id]||0,wt);
  return Object.keys(w).length?pickWeighted(w):null;}
// эффективные расстояния: при отдалённой камере экран больше PARK.spawn — тогда машины рождаются сразу за его краем
function parkSpawnR(){return Math.max(PARK.spawn,Math.hypot(SIMVIEW.hw,SIMVIEW.hh)+240);}
function parkDespawnR(){return Math.max(PARK.despawn,parkSpawnR()+400);}
const parkOnScreen=s=>Math.abs(s.x-SIMVIEW.x)<SIMVIEW.hw+80&&Math.abs(s.y-SIMVIEW.y)<SIMVIEW.hh+80;
function parkSpawn(s){
  const w={};for(const[id,wt]of Object.entries(s.weights))if(s.keep||carUnlocked(id))w[id]=wt;
  const type=Object.keys(w).length?pickWeighted(w):null;if(!type)return;
  if(cars.some(c=>Math.hypot(c.x-s.x,c.y-s.y)<SPECS[type].w*.8))return;       // место занято (машиной игрока, брошенной, чужой) — попробуем в следующий раз
  if(!s.keep&&R()>s.chance*PARK.fill){s.off=true;PARK_OFF.add(s);return;}                        // на этот раз место пустует
  const c=makeCar(type,s.x,s.y,s.a,null);c.park=s;s.c=c;s.off=true;PARK_OFF.add(s);cars.push(c);}
// из population() раз в полсекунды; force — без проверки «вне экрана» (старт игры, возрождение)
function parkedCars(force){
  if(!PARKED.length)return;
  const dr=parkDespawnR();
  for(const s of PARK_OFF){                                                   // места, ждущие возвращения игрока
    if(s.c){const c=s.c;if(c.driver||c===player.car||!cars.includes(c)){if(c.park===s)c.park=null;s.c=null;}}   // угнали, сели или машина пропала (дальше despawn, разбита и убрана)
    if(!s.c&&(s.keep?!parkOnScreen(s):Math.hypot(s.x-player.x,s.y-player.y)>dr)){s.off=false;PARK_OFF.delete(s);}}   // игрок ушёл — место снова «взведено»
  const r=parkSpawnR(),i0=Math.floor((player.x-r)/PARK_CELL),i1=Math.floor((player.x+r)/PARK_CELL),j0=Math.floor((player.y-r)/PARK_CELL),j1=Math.floor((player.y+r)/PARK_CELL);
  for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){const q=PARK_GRID.get(i*65536+j);if(!q)continue;
    for(const s of q){if(s.off||Math.hypot(s.x-player.x,s.y-player.y)>r)continue;
      if(!force&&parkOnScreen(s))continue;
      parkSpawn(s);}}
}
// мир с чистого листа (возрождение): все места снова взведены
function parkedReset(){for(const s of PARKED){s.c=null;s.off=false;}PARK_OFF.clear();parkedCars(true);}
