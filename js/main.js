// «Район 404» — старт: первые машины и пешеходы, главный цикл.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- СТАРТ ----------
{const e=EDGES[HOSP.e],sd=HOSP.side;
  const mk=(type,s)=>{const sp=SPECS[type],o=sd*(e.hw+sp.h/2+1),p=pointAt(e,clamp(s,e.ta+sp.w/2,e.len-e.tb-sp.w/2));   // на тротуаре, у бордюра — не мешает трафику
    cars.push(makeCar(type,p[0]-p[3]*o,p[1]+p[2]*o,Math.atan2(p[3],p[2])+(sd<0?PI:0),null));};
  mk('sport',HOSP.s+30);mk('taxi',HOSP.s-30);
  if(SPECS.tank)mk('tank',HOSP.s+100);}                // танк у больницы — сразу попробовать пушку
hospitalCars(true);                                  // скорая у больницы — сразу попробовать парамедика
for(let i=0;i<POP.cars;i++)spawnCar(150,1300,false);
for(let i=0;i<POP.peds;i++)spawnPed(60,1100);
newMission();
let last=performance.now();
// Шаг симуляции не длиннее STEP (1/60 с): при низкой частоте кадров update() вызывается несколько раз за кадр короткими шагами —
// машины и пули не перепрыгивают препятствия, а управление и столкновения одинаковы на быстром и медленном устройстве.
// На экранах 120/144 Гц шаг просто короче (один update на кадр). Больше MAX_STEPS шагов — игра замедляется, а не дёргается.
const STEP=1/60,MAX_STEPS=3;
const MENU_FRAME_MS=30;                               // за меню мир живёт и рисуется не чаще ~30 раз в секунду — бережём батарею телефона
function frame(now){
  if(state==='menu'&&now-last<MENU_FRAME_MS){requestAnimationFrame(frame);return;}
  const real=Math.min(MAX_STEPS*STEP,(now-last)/1000);last=now;
  const run=!BM.open&&!GR.open&&!SC.open&&(!dbg.paused||dbg.stepN>0);   // dbg.pause() / dbg.step(n) — debug.js
  if(run){let n=Math.max(1,Math.ceil(real/STEP-1e-6));if(dbg.paused){n=dbg.stepN;dbg.stepN=0;dt=STEP;}else dt=real/n;for(let i=0;i<n;i++){const t0=performance.now();update();if(performance.now()-t0>25)break;}}   // шаг был тяжёлым (разовая загрузка) — остальные не догоняем: иначе рывок растянется на кадр
  dt=real;
  resTick(real,state!=='menu'&&run);                 // чёткость холста по скорости кадров (core.js)
  updButtons();                                     // подписи кнопок на экране (render/hud.js)
  updEngines(run);updBeepers(run);updHorn(run);updMetroSound(run);updEdge(run);
  draw();if(BM.open)drawBigMap();if(GR.open)drawGarage();requestAnimationFrame(frame);}
requestAnimationFrame(frame);
