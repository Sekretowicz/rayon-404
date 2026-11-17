// «Район 404» — старт: первые машины и пешеходы, главный цикл.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- СТАРТ ----------
{const e=EDGES[HOSP.e],sd=HOSP.side;
  const mk=(type,s)=>{const sp=SPECS[type],o=sd*(e.hw-Math.max(11,sp.h/2+1)),p=pointAt(e,clamp(s,e.ta+sp.w/2,e.len-e.tb-sp.w/2));   // широкая машина — ближе к оси дороги, чтобы не залезть на тротуар
    cars.push(makeCar(type,p[0]-p[3]*o,p[1]+p[2]*o,Math.atan2(p[3],p[2])+(sd<0?PI:0),null));};
  mk('sport',HOSP.s+30);mk('taxi',HOSP.s-30);
  if(SPECS.tank)mk('tank',HOSP.s+100);}                // танк у больницы — сразу попробовать пушку
hospitalCars(true);                                  // скорая у больницы — сразу попробовать парамедика
for(let i=0;i<20;i++)spawnCar(150,1300,false);
for(let i=0;i<38;i++)spawnPed(60,1100);
newMission();
let last=performance.now();
function frame(now){dt=Math.min(.05,(now-last)/1000);last=now;if(!BM.open&&!GR.open&&!SC.open)update();updEngines(!BM.open&&!GR.open&&!SC.open);updBeepers(!BM.open&&!GR.open&&!SC.open);updMetroSound(!BM.open&&!GR.open&&!SC.open);updEdgeSound(!BM.open&&!GR.open&&!SC.open);draw();if(BM.open)drawBigMap();if(GR.open)drawGarage();requestAnimationFrame(frame);}
requestAnimationFrame(frame);
