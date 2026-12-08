// «Район 404» — старт: первые машины и пешеходы, главный цикл.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- СТАРТ ----------
shiftSpawnCars(true);                                  // скорая у больницы — сразу попробовать парамедика
for(let i=0;i<POP.cars;i++)spawnCar(150,1300,false);
for(let i=0;i<POP.peds;i++)spawnPed(60,1100);
let last=performance.now();
// Шаг симуляции всегда ровно STEP (1/60 с): сколько прошло времени — столько целых шагов, остаток копится в acc. Мир одинаков
// на быстром и медленном устройстве. На экранах 120/144 Гц кадр между шагами сглаживается (lerpDraw). Больше MAX_STEPS шагов
// за кадр не догоняем — игра замедляется, а не дёргается.
const STEP=1/60,MAX_STEPS=3;
const MENU_FRAME_MS=30;                               // за меню мир живёт и рисуется не чаще ~30 раз в секунду — бережём батарею телефона
let acc=0,alpha=1;                                    // накопленное время; доля пути от прошлого шага к текущему для кадра
// сглаживание: положения до последнего шага; на кадре между шагами всё рисуется посередине и возвращается на место
const LERP=new Map();
function lerpSave(){LERP.clear();
  for(const list of[[player],cars,peds])for(const o of list)LERP.set(o,{x:o.x,y:o.y,a:o.a});
  LERP.set(cam,{x:cam.x,y:cam.y,z:cam.z});for(const tr of trains)LERP.set(tr,{s:tr.s});}
function lerpDraw(k){
  if(k>=1)return draw();
  const back=[];
  for(const[o,p]of LERP){
    if(p.x!==undefined&&Math.abs(o.x-p.x)+Math.abs(o.y-p.y)>120)continue;   // телепорт — не растягиваем
    if(p.s!==undefined&&Math.abs(o.s-p.s)>200)continue;
    const cur={};for(const f in p){cur[f]=o[f];o[f]=f==='a'?p.a+angDiff(o.a,p.a)*k:p[f]+(o[f]-p[f])*k;}
    back.push([o,cur]);}
  try{draw();}finally{for(const[o,cur]of back)Object.assign(o,cur);}
}
function frame(now){
  if(state==='menu'&&now-last<MENU_FRAME_MS){requestAnimationFrame(frame);return;}
  const real=clamp((now-last)/1000,0,MAX_STEPS*STEP);last=now;   // не меньше 0: после паузы last бывает позже начала кадра
  const run=!BM.open&&!GR.open&&!SC.open&&!PAUSE.open&&(!dbg.paused||dbg.stepN>0);   // dbg.pause() / dbg.step(n) — debug.js
  if(run){let n;
    if(dbg.paused){n=dbg.stepN;dbg.stepN=0;acc=0;alpha=1;}
    else if(Math.abs(real-STEP)<STEP*.2&&acc<STEP*.5){n=1;acc=0;alpha=1;}   // экран 60 Гц: дрожание таймера не даёт то 0, то 2 шага
    else{acc=Math.min(acc+real,MAX_STEPS*STEP);n=Math.floor(acc/STEP+1e-6);acc-=n*STEP;alpha=Math.max(0,acc/STEP);}
    dt=STEP;
    for(let i=0;i<n;i++){if(i===n-1)lerpSave();const t0=performance.now();update();
      if(performance.now()-t0>25&&i<n-1){acc=0;alpha=1;break;}}}   // шаг был тяжёлым (разовая загрузка) — остальные не догоняем: иначе рывок растянется на кадр
  else{alpha=1;if(CMDQ.length&&!dbg.paused)cmdApply(cmdSample(),false);}   // мир стоит (большая карта): метка и заказ такси всё равно срабатывают
  dt=real;
  resTick(real,state!=='menu'&&run);                 // чёткость холста по скорости кадров (core.js)
  updPauseBtn();updButtons();                                  // подписи кнопок на экране (render/hud.js)
  const snd=run&&!BIL.on&&!POK.on;                   // за бильярдным/карточным столом мир молчит: ни моторов, ни сирен, ни метро
  updEngines(snd);updBeepers(snd);updSkids(snd);updHorn(snd);updMetroSound(snd);updEdge(snd);
  lerpDraw(alpha);if(BM.open)drawBigMap();if(GR.open)drawGarage();requestAnimationFrame(frame);}
storyDress();                                        // костюм по пройденным миссиям (story.js)
if(!/[?&]simtest=1/.test(location.search))requestAnimationFrame(frame);   // ?simtest=1 — шаги вручную, dbg.sim (debug.js)
if(saveGoPending())document.getElementById('play').click();   // страница перезагружена ради загрузки слота (save.js) — сразу в игру
