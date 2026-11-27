// «Район 404» — отладочный интерфейс: объект dbg для консоли браузера, автоматических проверок и Claude.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
//
// Из консоли (или javascript_tool в браузере Claude): dbg.help() — список, dbg.state() — снимок состояния одной строкой JSON.
// Адрес запускает игру сразу в нужной точке — без кликов по меню (нужен ?dev=1):
//   /?dev=1&play=1&at=2859,1675&clock=12&stars=2&car=sport&mission=example&cutscene=example_pan&pause=1
//   at — метры карты, place — id места (hospital, police, metro…), clock — часы, stars — розыск, car — тип машины,
//   mission / cutscene — сразу запустить, pause=1 — остановить симуляцию (шаг — dbg.step(n)), seed=N — один и тот же случай каждый раз
//   (seed читает boot.js: подменяет Math.random до загрузки игры).
'use strict';
const dbg={paused:false,stepN:0,events:[],errors:[],fps:0,max:400};
const dbgM=v=>Math.round(v/PXM*10)/10;                 // px мира → метры карты
function dbgLog(kind,...a){
  dbg.events.push({t:+time.toFixed(2),k:kind,m:a.map(x=>typeof x==='string'?x:JSON.stringify(x)).join(' ')});
  if(dbg.events.length>dbg.max)dbg.events.shift();}
addEventListener('error',e=>dbg.errors.push((e.filename||'').split('/').pop()+':'+e.lineno+' '+e.message));
addEventListener('unhandledrejection',e=>dbg.errors.push('promise: '+(e.reason&&e.reason.message||e.reason)));
{const warn=console.warn;console.warn=function(...a){dbgLog('warn',a.join(' '));return warn.apply(console,a);};   // предупреждения игры — тоже в журнал
  const toast0=window.toast;window.toast=function(m,...r){dbgLog('toast',m);return toast0.call(this,m,...r);};}
{let n=0,t0=performance.now();(function f(now){n++;if(now-t0>=1000){dbg.fps=Math.round(n*1000/(now-t0));n=0;t0=now;}requestAnimationFrame(f);})(t0);}

Object.assign(dbg,{
  help(){return['dbg.state()            — снимок: игрок, розыск, часы, число машин и людей, сюжет, ошибки',
    'dbg.near(r=60)          — что в радиусе r метров: улица, дом, объекты карты, машины, люди, точки сюжета',
    'dbg.tp(x,y) / dbg.place(id) — телепорт (метры карты / место из PLACES)',
    'dbg.car(type)           — машина рядом и сесть;  dbg.stars(n);  dbg.clock(h);  dbg.god(true|false)',
    'dbg.pause() / dbg.resume() / dbg.step(n) — остановить симуляцию и идти по шагам (1 шаг = 1/60 с)',
    'dbg.mission(id) / dbg.cut(id) / dbg.skip() / dbg.story() — сюжет: запустить, пропустить, состояние',
    'dbg.log(n=30)           — последние события: реплики, шаги сюжета, надписи, предупреждения',
    'dbg.perf(n=120)         — n шагов update()+draw() подряд, среднее время в мс (игра при этом продвигается)',
    'dbg.hellWon(true|false) — флаг «ад пройден» (приёмная вместо скримера на конечной метро);  в адресе &hellwon=1',
    'dbg.errors              — ошибки страницы (пусто — хорошо)'].join('\n');},
  hellWon(v){return devHellWon(v);},
  state(){
    const c=player.car,o={map:window.MAP_ID||'random',state,time:+time.toFixed(1),clock:clockText(),fps:dbg.fps,paused:dbg.paused,
      player:{m:[dbgM(player.x),dbgM(player.y)],hp:Math.round(player.hp),armor:Math.round(player.armor),gun:player.gun,z:player.z||0,
        car:c?{type:c.type,kmh:Math.round(Math.hypot(c.vx,c.vy)*60/(PXM/WS)*3.6),hp:Math.round(c.hp)}:null},
      stars:stars(),money,cars:cars.length,peds:peds.length,cam:{m:[dbgM(cam.x),dbgM(cam.y)],z:+cam.z.toFixed(2)},
      story:dbg.story(),dev:{god:DEV.god,noWanted:DEV.noWanted},errors:dbg.errors.length};
    return JSON.stringify(o);},
  near(r=60){
    const R2=r*PXM,x=player.x,y=player.y,d=o=>Math.round(Math.hypot(o.x-x,o.y-y)/PXM),q=nearest(x,y),e=EDGES[q.e];
    let bld=null,bd=1e18;for(const b of buildings){const v=Math.hypot(b.cx-x,b.cy-y)-b.rad;if(v<bd){bd=v;bld=b;}}
    const pt=[];for(const o of MAPMARKS)if(Math.hypot(o.x-x,o.y-y)<R2)pt.push({asset:o.asset,key:o.props.story,id:o.id,m:[dbgM(o.x),dbgM(o.y)],d:d(o)});
    const objs={};for(const o of MAPOBJ)if(Math.hypot(o.x-x,o.y-y)<R2)objs[o.asset]=(objs[o.asset]||0)+1;
    return JSON.stringify({street:{name:e.name||'',d_m:Math.round(q.d/PXM)},building:bld?{addr:bld.addr||'',d_m:Math.round(bd/PXM)}:null,
      points:pt,objects:objs,
      cars:cars.filter(c=>Math.hypot(c.x-x,c.y-y)<R2).map(c=>({type:c.type,d:d(c),dead:c.dead,ai:c.driver==='ai',police:!!c.police,story:!!c.story})).slice(0,40),
      peds:peds.filter(p=>Math.hypot(p.x-x,p.y-y)<R2).map(p=>({d:d(p),dead:p.dead,cop:!!p.cop,gang:p.fac||(p.gang?'gang':''),story:!!p.story})).slice(0,40)});},
  tp(mx,my){teleportTo(mx*PXM,my*PXM);return dbg.state();},
  place(id){const p=PLACES.find(q=>q.id===id);if(!p||!p.get())return'нет места «'+id+'» на этой карте: '+PLACES.map(q=>q.id).join(', ');const s=p.get();teleportTo(s.x,s.y);return dbg.state();},
  car(type){devSpawn(type);return dbg.state();},
  stars(n){devStars(n);return stars();},
  clock(h){setClock(h);return clockText();},
  god(on=true){DEV.on=true;DEV.god=!!on;devBuild();return DEV.god;},
  pause(){dbg.paused=true;return'pause';},
  resume(){dbg.paused=false;dbg.stepN=0;last=performance.now();return'resume';},
  step(n=1){dbg.paused=true;dbg.stepN=n;return'step '+n;},
  mission(id){return storyStart(id,true);},
  cut(id){return cutscenePlay(id);},
  skip(){cutSkip();return CUT.on;},
  story(){return{mission:STORY.id&&STORY.main?STORY.id:null,step:STORY.main?STORY.main.i:null,cutscene:STORY.cutId,objective:STORY.obj&&STORY.obj.text,
    flags:[...STORY.flags],done:[...STORY.done],tags:Object.fromEntries([...STORY.tags].map(([k,v])=>[k,v.filter(storyAlive).length+'/'+v.length]))};},
  log(n=30){return dbg.events.slice(-n).map(e=>e.t+' '+e.k+' '+e.m).join('\n');},
  // автопрохождение миссии без игрока: цель — телепорт к ней, ждёт врагов — они «погибают», ждёт флаг — флаг поднимается.
  // Так проверяется, что сценарий доходит до конца, не вися и не падая. Прогресс (STORY.done) возвращается как был
  autoplay(id,maxS=180){
    const had=new Set(STORY.done),e0=dbg.errors.length,keep=dt;let sim=0,ok=false,why='';dt=1/60;
    try{
      if(!storyStart(id,true))return{id,ok:false,why:'не запустилась (нет миссии?)'};
      while(STORY.main&&sim<maxS){
        const task=STORY.main,st=task.wait&&task.steps[task.i-1],key=st&&Object.keys(st)[0];
        if(key==='goto'||(STORY.obj&&STORY.obj.loc&&!CUT.on)){const p=storyLoc(STORY.obj.loc);if(p&&Math.hypot(p.x-player.x,p.y-player.y)>8*PXM){const c=player.car;if(c){c.x=p.x;c.y=p.y;c.vx=c.vy=0;}player.x=p.x;player.y=p.y;}}
        if(key==='wait_flag')storyFlag(st[key]);
        if(key==='wait_stars'){wanted=0;calm=0;}
        if(key==='wait_dead')for(const e of STORY.tags.get(st[key].tag)||[]){e.dead=true;e.hp=0;}
        update();sim+=dt;}
      ok=!STORY.main&&dbg.events.some(e=>e.k==='story'&&e.m.startsWith('win '+id));
      why=STORY.main?'не закончилась за '+maxS+' с на шаге '+STORY.main.i:ok?'':'закончилась провалом: '+dbg.log(3).split('\n').join(' | ');
      if(STORY.main)storyEnd(false);
    }finally{dt=keep;STORY.done.clear();for(const d of had)STORY.done.add(d);storySave();}
    const errs=dbg.errors.slice(e0);if(errs.length){ok=false;why+=' ошибки: '+errs.join('; ');}
    return{id,ok,sim_s:+sim.toFixed(1),why};},
  // проверка всего сюжета на этой карте: все миссии автопрохождением, все кат-сцены до конца
  selfcheck(){
    const res=[],keep=dt;
    for(const id of Object.keys(STORY_DATA.missions))if(storyAvailable(id))res.push(dbg.autoplay(id));
    for(const id of Object.keys(STORY_DATA.cutscenes)){
      const e0=dbg.errors.length;dt=1/60;let sim=0;cutscenePlay(id);
      while(STORY.cut&&sim<120){update();sim+=dt;}
      dt=keep;const errs=dbg.errors.slice(e0);
      res.push({id:'cutscene '+id,ok:!STORY.cut&&!errs.length,sim_s:+sim.toFixed(1),why:STORY.cut?'не закончилась':errs.join('; ')});if(STORY.cut)cutEnd();}
    return JSON.stringify({ok:res.every(r=>r.ok),bad:res.filter(r=>!r.ok),all:res});},
  perf(n=120){
    const keep=dt;dt=1/60;let u=0,d=0;
    for(let i=0;i<n;i++){let a=performance.now();update();u+=performance.now()-a;a=performance.now();draw();d+=performance.now()-a;}
    dt=keep;return JSON.stringify({steps:n,update_ms:+(u/n).toFixed(2),draw_ms:+(d/n).toFixed(2),cars:cars.length,peds:peds.length,parts:parts.length});},
});
window.dbg=dbg;

// ---------- ЗАПУСК ИЗ АДРЕСА ----------
// только в режиме разработчика (?dev=1); setTimeout — чтобы main.js успел создать стартовые машины и людей
setTimeout(()=>{
  const q=new URLSearchParams(location.search);if(!DEV.on)return;
  if(q.get('hellwon')==='1')devHellWon(true);
  const wants=['play','hellwon','mission','cutscene','at','place','clock','stars','car','pause'].some(k=>q.has(k));
  if(!wants)return;
  document.getElementById('play').click();                  // «Играть»: меню закрывается, срабатывает выбор стартовой точки (start.js)
  if(q.has('place'))dbg.place(q.get('place'));
  if(q.has('at')){const[x,y]=q.get('at').split(',').map(Number);if(isFinite(x)&&isFinite(y))teleportTo(x*PXM,y*PXM);}
  if(q.has('clock'))setClock(+q.get('clock'));
  if(q.has('stars'))devStars(+q.get('stars'));
  if(q.has('car'))devSpawn(q.get('car'));
  if(q.has('mission'))storyStart(q.get('mission'),true);
  if(q.has('cutscene'))cutscenePlay(q.get('cutscene'));
  if(q.get('pause')==='1')dbg.step(2);                     // два шага — кадр успеет нарисоваться, дальше стоим
},0);
