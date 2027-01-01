// «Район 404» — сюжет: миссии и кат-сцены как списки шагов из data/story.json.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
//
// Как это устроено:
//   • Миссия и кат-сцена — массив шагов, каждый шаг — объект с одним ключом: { "say": {...} }, { "goto": {...} }, …
//   • Интерпретатор (taskTick) идёт по шагам; шаг, который должен подождать, возвращает функцию-условие
//     «закончилось ли ожидание» — пока она не вернёт true, дальше не идём.
//   • Новый вид шага — одна строка: storyStep('имя',(арг,задача)=>…). Остальной код менять не нужно.
//   • Состояние — STORY (миссия, кат-сцена, метки, реплика, затемнение) и CUT (полосы, камера кат-сцены).
//   • Игра дёргает: storyTick() из update(), cutCamApply() — после камеры, drawStoryHud() — из drawHUD(),
//     STORY.marks — маркеры в мире, на карте и стрелки у края (render/world.js, render/hud.js).
// Формат шагов и мест — data/README.md › «Сюжет», схема — data/schemas/story.schema.json.
'use strict';
const STORY_DATA=DATA.story,STORY_KEY='r404story';
const STORY={main:null,id:null,cut:null,cutId:null,tags:new Map(),flags:new Set(),sub:null,obj:null,limit:null,card:null,
  fade:{v:0,from:0,to:0,t:0,d:0},done:new Set(),marks:[],scan:0,startPos:new Map(),
  check:{}};   // check — контрольные точки проваленных миссий (шаг checkpoint), только до перезагрузки
const CUT={on:false,bars:0,cam:null,skippable:true,letterbox:true};   // bars — 0…1, плавно выезжают полосы
try{for(const id of JSON.parse(localStorage.getItem(STORY_KEY)||'[]'))STORY.done.add(id);}catch(_){}
const storySave=()=>{try{localStorage.setItem(STORY_KEY,JSON.stringify([...STORY.done]));}catch(_){}};
const storyLog=(...a)=>{if(typeof dbgLog==='function')dbgLog('story',...a);};   // debug.js грузится позже — зовём, когда игра уже идёт
const storyAlive=e=>!!e&&!e.dead&&(cars.includes(e)||peds.includes(e));

// ---------- МЕСТА ----------
// {place} — PLACES из start.js, {m:[x,y]} — метры реальной карты, {point} — объект story_point на карте (props.story),
// {tag} — созданный шагом spawn_*, "player" — игрок. Не нашли — null (шаг сам решает, что делать).
const storyPoints=new Map();
function storyPointObj(key){
  if(!storyPoints.has(key))storyPoints.set(key,MAPMARKS.find(o=>o.asset==='story_point'&&o.props.story===key)||null);
  return storyPoints.get(key);
}
function storyLoc(l){
  if(l==null||l==='player')return{x:player.x,y:player.y};
  let p=null;
  if(l.place){const pl=PLACES.find(q=>q.id===l.place),s=pl&&pl.get();if(s)p={x:s.x,y:s.y};}
  else if(l.m){if(CM)p={x:l.m[0]*PXM,y:l.m[1]*PXM};}
  else if(l.point){const o=storyPointObj(l.point);if(o)p={x:o.x,y:o.y};}
  else if(l.tag){const e=(STORY.tags.get(l.tag)||[]).find(storyAlive);if(e)p={x:e.x,y:e.y};}
  if(!p)return null;
  return l.dx_m||l.dy_m?{x:p.x+(l.dx_m||0)*PXM,y:p.y+(l.dy_m||0)*PXM}:p;
}
// место, которое не меняется (точка запуска): считаем один раз
function storyStartPos(id){
  if(!STORY.startPos.has(id)){const m=STORY_DATA.missions[id];STORY.startPos.set(id,m.start?storyLoc(m.start.at):null);}
  return STORY.startPos.get(id);
}
function storyBad(msg){console.warn('сюжет: '+msg);storyLog('error',msg);if(STORY.main)storyEnd(false,'story.broken');}

// ---------- ИНТЕРПРЕТАТОР ----------
const STORY_STEPS={};
const storyStep=(name,fn)=>{STORY_STEPS[name]=fn;};
const taskNew=steps=>({steps,i:0,wait:null,skip:false});
// выполнить шаги, пока не встретится ожидание; true — шаги кончились
function taskTick(task){
  for(let guard=0;guard<500;guard++){
    if(task.wait){if(task.skip||task.wait())task.wait=null;else return false;}
    if(task.i>=task.steps.length)return true;
    const st=task.steps[task.i++],key=Object.keys(st)[0],fn=STORY_STEPS[key];
    if(!fn){storyBad('неизвестный шаг «'+key+'»');continue;}
    const w=fn(st[key],task);
    if(typeof w==='function')task.wait=w;
  }
  return false;
}

// ---------- МИССИИ ----------
const storyReady=id=>{const a=STORY_DATA.missions[id].after;return !a||STORY.done.has(a);};   // after — миссия открывается, когда пройдена другая
const storyAvailable=id=>{const m=STORY_DATA.missions[id];return !!m&&(!m.map||[].concat(m.map).includes(window.MAP_ID||'random'));};
const storyCanStart=()=>state==='play'&&!activityBusy();   // замок «занято» — missions/registry.js
function storyStart(id,force){
  const m=STORY_DATA.missions[id];if(!m){console.warn('сюжет: нет миссии «'+id+'»');return false;}
  if(force){if(STORY.cut)cutEnd();if(STORY.main)storyEnd(false,'story.aborted');}
  else if(!storyAvailable(id)||!storyReady(id)||!storyCanStart())return false;
  Object.assign(STORY,{main:taskNew(m.steps),id,obj:null,limit:null,sub:null,card:{text:m.title,t:3}});
  STORY.tags.clear();STORY.flags.clear();
  if(!force&&STORY.check[id])STORY.main.i=STORY.check[id];   // прошлый раз дошли до контрольной точки — с неё
  storyLog('start',id);return true;
}
// ---------- ОБРАЗЫ ----------
const storyLook=l=>(typeof l==='string'?(STORY_DATA.looks||{})[l]:l)||{};   // имя из story.json › looks или объект
// одеть игрока по пройденным миссиям (story.json › outfits); PLAYER_LOOK — из render/vehicles.js, он грузится позже,
// поэтому первый вызов — из main.js. В ателье можно вернуться к своей одежде (stores.js › atelierPlain)
const storyWorn=()=>(STORY_DATA.outfits||[]).filter(o=>STORY.done.has(o.after));
function storyDress(){
  if(!STORY.baseLook)STORY.baseLook=Object.assign({},PLAYER_LOOK);   // своя одежда — запоминаем до первого переодевания
  if(!atelierIsPlain())for(const o of storyWorn())Object.assign(PLAYER_LOOK,storyLook(o.look));}
function storyUndress(){if(!STORY.baseLook)return;for(const k of Object.keys(PLAYER_LOOK))delete PLAYER_LOOK[k];Object.assign(PLAYER_LOOK,STORY.baseLook);}
function storyEnd(ok,textKey,reward){
  if(!STORY.main)return;
  const id=STORY.id;STORY.main=null;STORY.obj=null;STORY.limit=null;escortEnd(ok);heistEnd();tailEnd();clubEnd();storyClearActors();STORY.tags.clear();
  if(reward){money+=reward;addFloat(player.x,player.y-20,'+$'+reward,'#6dff8a');}
  if(ok){delete STORY.check[id];const had=storyWorn();STORY.done.add(id);storySave();saveAuto('story');
    const got=storyWorn().find(o=>!had.includes(o));if(got){storyDress();if(got.text)STORY.card={text:got.text,t:4};}}
  toast(t(textKey||(ok?'story.done':'story.failed'),{n:reward||0}),ok?'#6dff8a':'#ff6b6b',3.2);
  storyLog(ok?'win':'fail',id,textKey||'');
}
// игрок умер или арестован: миссия и кат-сцена прерываются (вызывает respawn в population.js)
function storyAbort(){if(STORY.cut)cutEnd();if(STORY.main)storyEnd(false,'story.aborted');}
const storyFlag=name=>{STORY.flags.add(name);storyLog('flag',name);};
const storyLocked=()=>CUT.on||DLG.on||BIL.on||POK.on;                         // ввод игрока заблокирован (кат-сцена)

// ---------- КАТ-СЦЕНЫ ----------
function cutscenePlay(id){
  const def=STORY_DATA.cutscenes[id];if(!def){console.warn('сюжет: нет кат-сцены «'+id+'»');return false;}
  if(STORY.cut)return false;
  Object.assign(CUT,{on:true,cam:null,skippable:def.skippable!==false,letterbox:def.letterbox!==false});
  STORY.cut=taskNew(def.steps);STORY.cutId=id;storyLog('cutscene',id);return true;
}
function cutEnd(){
  CUT.on=false;CUT.cam=null;STORY.cut=null;STORY.cutId=null;STORY.sub=null;if(STORY.card&&STORY.card.low)STORY.card=null;if(!STORY.main){escortEnd(true);clubEnd();storyClearActors();}   // кат-сцена без миссии (отладка): актёры уходят вместе с ней
  const f=STORY.fade;Object.assign(f,{from:f.v,to:0,t:0,d:.4});          // не оставляем игрока с чёрным экраном
}
const cutSkip=()=>{if(CUT.on&&CUT.skippable&&STORY.cut)STORY.cut.skip=true;};
addEventListener('keydown',e=>{if(CUT.on&&(e.code==='Escape'||e.code==='Enter')&&!e.repeat){cmdDo('skip');e.preventDefault();}});
addEventListener('pointerdown',e=>{if(CUT.on&&e.pointerType==='touch')cmdDo('skip');});
// шаг мира (update.js): время пролёта камеры — по нему шаг сюжета `cam` ждёт конца
function cutCamStep(){const c=CUT.cam;if(CUT.on&&c&&storyLoc(c.at))c.t=Math.min(c.d,c.t+dt);}
// камера кат-сцены: после обычной камеры (update.js) перекрывает её; from — где была камера на момент шага, to — цель (может двигаться)
function cutCamApply(){
  const c=CUT.cam;if(!CUT.on||!c)return;
  const to=storyLoc(c.at);if(!to)return;
  const k=c.d>0?c.t/c.d:1,e=k*k*(3-2*k);
  const tz=c.zoom!=null?clamp(Math.min(VW,VH)/520,.62,1.25)*c.zoom:c.from.z;
  cam.x=c.from.x+(to.x-c.from.x)*e;cam.y=c.from.y+(to.y-c.from.y)*e;cam.z=c.from.z+(tz-c.from.z)*e;
}

// ---------- ШАГ ЗА ШАГОМ ----------
storyStep('wait',(n,task)=>{if(task.skip)return;let r=n;return()=>(r-=dt)<=0;});
storyStep('say',(a,task)=>{
  if(task.skip)return;
  const mine={who:a.who,text:a.text,t:a.s||Math.max(2,t(a.text).length/15)};
  STORY.sub=mine;storyLog('say',a.text);
  if(a.by)for(const e of STORY.tags.get(a.by)||[])if(e.actor)e.actor.talkT=mine.t;      // говорящий актёр жестикулирует, пока идёт реплика
  if(a.wait!==false)return()=>STORY.sub!==mine;
});
storyStep('objective',key=>{STORY.obj={text:key,loc:null};});
storyStep('goto',a=>{
  const first=storyLoc(a.at);if(!first)return storyBad('goto: места нет на этой карте '+JSON.stringify(a.at));
  const mine=STORY.obj={text:a.label,loc:a.at},r=(a.r_m||12)*PXM;
  // шаг требует машину: need() — к какой вернуться, если игрок не в ней (a.car — по тегу, in:"car" — последняя, где сидел)
  if(a.car||a.in==='car'){let last=player.car;
    mine.need=()=>a.car?(STORY.tags.get(a.car)||[]).find(e=>e.spec&&!e.dead):(last=drivenCar()||last);
    mine.boarding=!!(a.car&&a.at&&a.at.tag===a.car);}   // сама цель — сесть в эту машину: «вернитесь» не пишем, хватает подписи шага
  return()=>{const p=storyLoc(a.at);if(!p)return false;
    if(Math.hypot(p.x-player.x,p.y-player.y)>r)return false;
    if(a.in==='car'&&!drivenCar()||a.in==='foot'&&player.car)return false;
    if(a.car&&!(drivenCar()&&(STORY.tags.get(a.car)||[]).includes(player.car)))return false;   // только за рулём этой машины
    if(STORY.obj===mine)STORY.obj=null;return true;};
});
storyStep('cutscene',id=>{if(cutscenePlay(id))return()=>!STORY.cut;});
storyStep('cam',(a,task)=>{
  if(!CUT.on)return storyBad('cam: камера доступна только в кат-сцене');
  const c=CUT.cam={from:{x:cam.x,y:cam.y,z:cam.z},at:a.at,zoom:a.zoom,t:0,d:task.skip?0:a.s||0};
  if(a.wait!==false&&c.d>0)return()=>c.t>=c.d||!storyLoc(c.at);   // цели нет — камера никуда не едет, не ждать вечно
});
storyStep('fade',(a,task)=>{
  const f=STORY.fade;Object.assign(f,{from:f.v,to:a.to,t:0,d:task.skip?0:a.s||0});
  if(!f.d)f.v=a.to;else if(a.wait!==false)return()=>f.t>=f.d;
});
const storyTag=(tag,e)=>{if(!tag)return;let l=STORY.tags.get(tag);if(!l)STORY.tags.set(tag,l=[]);l.push(e);};
storyStep('spawn_car',a=>{
  if(!SPECS[a.type])return storyBad('spawn_car: нет машины «'+a.type+'»');
  const p=storyLoc(a.at);if(!p)return storyBad('spawn_car: места нет на карте '+JSON.stringify(a.at));
  const c=a.park===false?(cars.push(makeCar(a.type,p.x,p.y,(a.deg||0)*PI/180,null)),cars[cars.length-1]):parkAt(a.type,sidewalkNear(p.x,p.y),a.ds||0);
  if(a.color!=null)Object.assign(c,paint(c.spec.colors[a.color%c.spec.colors.length]));
  c.story=true;if(a.driver==='ai')carSetAI(c);storyTag(a.tag,c);
});
storyStep('spawn_ped',a=>{
  if(a.gang&&!FAC[a.gang])return storyBad('spawn_ped: нет банды «'+a.gang+'»');
  const p=storyLoc(a.at);if(!p)return storyBad('spawn_ped: места нет на карте '+JSON.stringify(a.at));
  for(let i=0,n=a.n||1;i<n;i++){
    let x=p.x+(i?(R()-.5)*30:0),y=p.y+(i?(R()-.5)*30:0);if(solidCircle(x,y,5)){x=p.x;y=p.y;}
    const q=a.gang?mkGang(x,y,!!a.angry,a.gang):mkPed(x,y);q.story=true;peds.push(q);storyTag(a.tag,q);}
});
// актёры кат-сцен: настоящие люди (обычные прохожие или банда) без собственной жизни — стоят, где поставили, смотрят, куда сказано,
// жестикулируют, пока говорят (say.by), ходят по шагу act. Живут до despawn или конца миссии (storyClearActors)
storyStep('actor',a=>{
  if(a.gang&&!FAC[a.gang])return storyBad('actor: нет банды «'+a.gang+'»');
  const p0=storyLoc(a.at);if(!p0)return storyBad('actor: места нет на карте '+JSON.stringify(a.at));
  const q=a.gang?mkGang(p0.x,p0.y,false,a.gang):mkPed(p0.x,p0.y);
  Object.assign(q,storyLook(a.look));q.story=true;q.actor={to:null,face:a.face||null,talkT:0};q.talkCd=1e9;
  const f=a.face&&storyLoc(a.face);if(f)q.a=Math.atan2(f.y-q.y,f.x-q.x);
  peds.push(q);storyTag(a.tag,q);
});
storyStep('act',(a,task)=>{
  const list=(STORY.tags.get(a.tag)||[]).filter(e=>e.actor&&!e.dead);
  for(const e of list){if(a.face)e.actor.face=a.face;if(a.walk){const w=storyLoc(a.walk);if(w){if(task.skip){e.x=w.x;e.y=w.y;}else{e.actor.to=w;e.actor.walkT=8;}}}}   // дольше 8 с не идём: не дошёл — встал где есть
  if(a.walk&&a.wait!==false&&!task.skip)return()=>list.every(e=>e.dead||!e.actor||!e.actor.to);
});
// показная машина кат-сцены: едет с постоянной скоростью по прямой from → to, без физики и ИИ (ходом ведёт storyDrive из update.js)
storyStep('drive',(a,task)=>{
  if(task.skip)return;
  if(!SPECS[a.type])return storyBad('drive: нет машины «'+a.type+'»');
  const p=storyLoc(a.from),q=storyLoc(a.to);if(!p||!q)return storyBad('drive: места нет на карте '+JSON.stringify([a.from,a.to]));
  const dx=q.x-p.x,dy=q.y-p.y,len=Math.hypot(dx,dy)||1,ux=dx/len,uy=dy/len;
  cars=cars.filter(c=>{if(c===player.car||c.story)return true;      // расчищаем дорогу от чужих машин
    const s=clamp((c.x-p.x)*ux+(c.y-p.y)*uy,0,len);return Math.hypot(c.x-p.x-ux*s,c.y-p.y-uy*s)>8*PXM;});
  let c=(STORY.tags.get(a.tag)||[]).find(e=>e.spec&&!e.dead);      // машина с этим тегом уже стоит — трогается она сама
  if(c){c.a=Math.atan2(uy,ux);c.door=0;}
  else{c=makeCar(a.type,p.x,p.y,Math.atan2(uy,ux),null,null,a.open);
    if(a.color!=null)Object.assign(c,paint(c.spec.colors[a.color%c.spec.colors.length]));
    cars.push(c);storyTag(a.tag,c);}
  carSetAI(c);c.story=true;c.script={x:q.x,y:q.y,v:a.kmh/3.6*PXM/60};
});
function storyDrive(c,k){
  const S=c.script,e=c.spec.engine,dx=S.x-c.x,dy=S.y-c.y,d=Math.hypot(dx,dy),v=Math.min(S.v,d/k);
  c.vx=d?dx/d*v:0;c.vy=d?dy/d*v:0;c.x+=c.vx*k;c.y+=c.vy*k;
  c.thr=v?.5:0;c.eload=v?.5:0;c.erpm=v?e.idle+(e.max-e.idle)*.4:e.idle;   // чтобы мотор было слышно (engine.js)
}
storyStep('card',(a,task)=>{if(!task.skip)STORY.card={text:a.text,t:a.s,d:a.s,low:true};});
storyStep('despawn',a=>{storyDespawn(a.tag);});
function storyDespawn(tag){
  for(const e of STORY.tags.get(tag)||[]){const list=e.spec?cars:peds,i=list.indexOf(e);if(i>=0&&e!==player.car)list.splice(i,1);
    if(!e.spec)for(const c of cars){const k=c.people.indexOf(e);if(k>=0)c.people[k]=null;}}   // сидел в машине — убираем и оттуда
  STORY.tags.delete(tag);
}
const storyClearActors=()=>{for(const tag of[...STORY.tags.keys()])if((STORY.tags.get(tag)||[]).some(e=>e.actor||e.script))storyDespawn(tag);};
function storyActor(p,k){
  const A=p.actor;
  if(A.to){const dx=A.to.x-p.x,dy=A.to.y-p.y,d=Math.hypot(dx,dy);
    if(d>6&&(A.walkT-=dt)>0){const sp=Math.min((A.run?1.9:.7)*FOOT*k,d),ox=p.x,oy=p.y;moveCircle(p,dx/d*sp,dy/d*sp,4.5);p.a=angTo(p.a,Math.atan2(dy,dx),Math.min(1,dt*10));
      p.step+=dt*7*FOOT;p.gest=0;p.speak=false;if(Math.abs(p.x-ox)+Math.abs(p.y-oy)<.05*k)A.stuck=(A.stuck||0)+dt;else A.stuck=0;if(A.stuck<1.5)return;}
    A.to=null;A.stuck=0;}                                                        // дошёл (или упёрся — не висим на шаге вечно)
  const f=A.face&&storyLoc(A.face);if(f)p.a=angTo(p.a,Math.atan2(f.y-p.y,f.x-p.x),Math.min(1,dt*6));
  if(A.talkT>0){A.talkT-=dt;p.gest=Math.min(1,p.gest+dt*4);p.speak=true;}else{p.gest=Math.max(0,p.gest-dt*4);p.speak=false;}
}
storyStep('wait_dead',a=>()=>(STORY.tags.get(a.tag)||[]).every(e=>!storyAlive(e)));
storyStep('give',a=>{
  if(a.money){money+=a.money;addFloat(player.x,player.y-20,(a.money>0?'+$':'-$')+Math.abs(a.money),a.money>0?'#6dff8a':'#ff6b6b');}
  if(a.weapon){if(!WEAPONS[a.weapon])return storyBad('give: нет оружия «'+a.weapon+'»');giveWeapon(a.weapon,a.ammo||WEAPONS[a.weapon].clip*3);}
  if(a.heal)devHeal();
});
storyStep('set',a=>{
  if(a.clock!=null)setClock(a.clock);
  if(a.stars!=null){if(a.stars>0)wantedAtLeast(a.stars);else{wanted=0;calm=0;bustT=0;}}
  if(a.flag)storyFlag(a.flag);
});
storyStep('wait_flag',name=>()=>STORY.flags.has(name));
storyStep('wait_stars',a=>{if(a.label)STORY.obj={text:a.label,loc:null};return()=>stars()<=a.max;});
storyStep('teleport',l=>{const p=storyLoc(l);if(!p)return storyBad('teleport: места нет на карте '+JSON.stringify(l));teleportTo(p.x,p.y);});
storyStep('toast',key=>{toast(t(key),'#9fe8ff',2.6);});
storyStep('time_limit',a=>{STORY.limit={t:a.s,fail:a.fail};});
storyStep('call',name=>{const f=window[name];if(typeof f!=='function')return storyBad('call: нет функции «'+name+'»');return f();});
storyStep('checkpoint',(_,task)=>{if(task===STORY.main)STORY.check[STORY.id]=task.i;});   // провал после этого шага — миссия начнётся отсюда
storyStep('win',(a,task)=>{task.i=task.steps.length;storyEnd(true,a.text,a.reward);});
storyStep('fail',(key,task)=>{task.i=task.steps.length;storyEnd(false,key);});

// ---------- ХОД ----------
// из update() каждый шаг симуляции
function storyTick(){
  if(state==='menu')return;
  const f=STORY.fade;if(f.t<f.d){f.t=Math.min(f.d,f.t+dt);f.v=f.from+(f.to-f.from)*f.t/f.d;}else f.v=f.to;
  CUT.bars+=((CUT.on&&CUT.letterbox?1:0)-CUT.bars)*Math.min(1,dt*6);
  if(STORY.sub&&(STORY.sub.t-=dt)<=0)STORY.sub=null;
  if(STORY.card&&(STORY.card.t-=dt)<=0)STORY.card=null;
  atelierTick();                                   // портной у двери ателье (stores.js)
  escRaidTick();                                   // засада подъезжает и в кат-сцене (missions/escort.js)
  heistTick();                                     // ящики в фургон и срок по часам (missions/heist.js)
  tailTick();                                      // слежка и таран (missions/tail.js)
  clubTick();                                      // постановочный бой на ринге (missions/club.js)
  if(STORY.cut&&taskTick(STORY.cut))cutEnd();
  if(STORY.main){
    escortTick();if(!STORY.main){storyMarksUpdate();return;}      // охраняемый погиб (missions/escort.js)
    if(STORY.limit&&(STORY.limit.t-=dt)<=0)storyEnd(false,STORY.limit.fail);
    else if(taskTick(STORY.main))storyEnd(true);               // шаги кончились без win / fail — считаем пройденной
  }else if(!STORY.cut&&(STORY.scan-=dt)<=0){                       // не чаще 4 раз в секунду: не вошёл ли игрок в круг запуска
    STORY.scan=.25;
    for(const[id,m]of Object.entries(STORY_DATA.missions)){
      if(!m.start||!storyAvailable(id)||!storyReady(id)||(STORY.done.has(id)&&!m.repeat))continue;
      const p=storyStartPos(id);
      if(p&&Math.hypot(p.x-player.x,p.y-player.y)<(m.start.r_m||6)*PXM&&storyStart(id))break;}
  }
  storyMarksUpdate();
}
// маркеры: цель текущего шага или (когда миссии нет) точки запуска доступных миссий
function storyMarksUpdate(){
  const out=STORY.marks;out.length=0;
  const back=missionCar();                          // вышел из машины, нужной по заданию (missions/registry.js)
  if(back)out.push({x:back.x,y:back.y,col:'#6dff8a',label:t('story.car_marker'),back:true});
  if(STORY.obj&&STORY.obj.loc){const p=!(back&&STORY.obj.need)&&storyLoc(STORY.obj.loc);if(p)out.push({x:p.x,y:p.y,col:'#4cc9f0',label:'◆',goal:true});}   // без машины до цели сюжета не доехать — ведём к машине
  else if(!STORY.main&&state==='play'&&!CUT.on)
    for(const[id,m]of Object.entries(STORY_DATA.missions)){
      if(!m.start||!storyAvailable(id)||!storyReady(id)||(STORY.done.has(id)&&!m.repeat))continue;
      const p=storyStartPos(id);if(p)out.push({x:p.x,y:p.y,col:'#ff9f1c',label:m.start.icon||'!',icon:m.start.icon,place:true});}
  out.push(...escortMarks());                       // стрелки засады (missions/escort.js)
  out.push(...tailMarks());                         // машина под тараном (missions/tail.js)
  out.push(...heistMarks());                        // ящики налёта на склад (missions/heist.js)
  out.push(...raceMarks());                          // гонки: метка у склада, старт, финиш (missions/race.js)
}

// ---------- ИНТЕРФЕЙС ----------
// вызывается из drawHUD(); в кат-сцене — вместо остального интерфейса
function drawStoryHud(){
  ctx.setTransform(DPR,0,0,DPR,0,0);
  if(CUT.bars>.01){const h=VH*.11*CUT.bars;ctx.fillStyle='#000';ctx.fillRect(0,0,VW,h);ctx.fillRect(0,VH-h,VW,h);}
  ctx.textAlign='center';
  if(!CUT.on&&STORY.marks.some(m=>m.back)&&!(STORY.obj&&STORY.obj.boarding)){
    ctx.font='900 17px system-ui';outlined(t('story.get_in_car'),VW/2,VH*.2,'#6dff8a',4);}
  if(!CUT.on&&STORY.obj){
    ctx.font='bold 14px system-ui';
    const p=STORY.obj.loc&&storyLoc(STORY.obj.loc);
    outlined('◆ '+t(STORY.obj.text)+(p?' · '+t('hud.meters',{n:Math.round(Math.hypot(p.x-player.x,p.y-player.y)/PXM)}):''),VW/2,26,'#9fe8ff',3);}
  if(!CUT.on&&STORY.main){drawEscortHud();drawHeistHud();drawTailHud();}   // здоровье охраняемых; ящики и срок налёта (missions/heist.js)
  if(!CUT.on&&STORY.limit){const l=Math.max(0,STORY.limit.t);ctx.font='900 18px system-ui';
    outlined((l/60|0)+':'+String(l%60|0).padStart(2,'0'),VW/2,50,l<10&&(time*4|0)%2?'#ff6b6b':'#fff',3);}
  if(STORY.card){const C=STORY.card;                // low — подпись внизу (шаг card), чтобы не закрывать то, что показывают
    ctx.globalAlpha=clamp(C.low?Math.min(C.t,C.d-C.t)*2.5:C.t,0,1);ctx.font=`900 ${Math.min(44,VW/12)|0}px system-ui`;
    const wide=ctx.measureText(t(C.text)).width;if(wide>VW-32)ctx.font=`900 ${Math.min(44,VW/12)*(VW-32)/wide|0}px system-ui`;   // длинная подпись — мельче
    outlined(t(C.text),VW/2,VH*(C.low?.77:.4),'#fff',6);ctx.globalAlpha=1;}
  if(STORY.sub){
    const s=STORY.sub,maxW=Math.min(VW-40,720),lines=[];let cur='';ctx.font='bold 17px system-ui';
    for(const w of t(s.text).split(' ')){if(cur&&ctx.measureText(cur+' '+w).width>maxW){lines.push(cur);cur=w;}else cur=cur?cur+' '+w:w;}
    if(cur)lines.push(cur);
    let y=VH-(CUT.on?VH*.11+26:90)-(lines.length-1)*22;
    ctx.font='900 14px system-ui';outlined(t(s.who),VW/2,y-24,'#ffd23a',3);
    ctx.font='bold 17px system-ui';for(const ln of lines){outlined(ln,VW/2,y,'#fff',4);y+=22;}}
  if(CUT.on&&CUT.skippable){ctx.textAlign='right';ctx.font='bold 12px system-ui';ctx.globalAlpha=.7;
    outlined(t(isCoarse()?'story.skip_touch':'story.skip_keys'),VW-14,VH-14-VH*.11*CUT.bars,'#ddd',3);ctx.globalAlpha=1;}
  if(STORY.fade.v>.002){ctx.fillStyle=`rgba(0,0,0,${STORY.fade.v})`;ctx.fillRect(0,0,VW,VH);}
}
