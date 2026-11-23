// «Район 404» — полигон ИИ машин: сценарии на карте ai_test (tools/aitestmap.py) с автоматическими проверками.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
//
// Как пользоваться (нужна карта ai_test):  /?map=ai_test&dev=1&play=1  и в консоли
//   AITEST.list()          — сценарии и что в них проверяется
//   AITEST.run('id')       — прогнать один сценарий мгновенно (без рисования), вернуть вердикт и метрики
//   AITEST.runAll()        — все сценарии; таблица в консоли, возвращается JSON
//   AITEST.watch('id')     — поставить сценарий и дать посмотреть в реальном времени (потом AITEST.report() — вердикт; AITEST.stop())
// Пока сценарий идёт, население и розыск карты выключены (update.js: AITEST.on): ездят только машины сценария.
// Метки: «касание» — кузова ближе чем на 4 px (вплотную или удар); «потеря» — сколько прочности ушло у участников.
'use strict';
const AITEST={on:false,ctl:null,cur:null,cases:{},last:[]};
const AT_M=v=>v*PXM;                                       // метры карты → px
// ---------- ПОМОЩНИКИ СЦЕНАРИЕВ ----------
// машина на полосе у точки (mx,my), едет по курсу heading (градусы по экрану: 0 — на восток, 90 — на юг); ln — номер полосы (0 — левая)
function atCar(T,type,mx,my,heading,o={}){
  const x=AT_M(mx),y=AT_M(my),q=nearest(x,y),e=EDGES[q.e],tan=Math.atan2(q.ty,q.tx),dir=e.ow||(Math.cos(heading*PI/180-tan)>=0?1:-1);
  const ln=clamp(o.ln??e.nl-1,0,e.nl-1),st=dir>0?q.s:e.len-q.s,p=lanePt(e,dir,st,laneOff(e,dir,ln));
  const c=makeCar(type,p.x,p.y,headS(e,dir,st),o.park?null:'ai');
  c.e=e.id;c.dir=dir;c.ln=ln;c.atTag=o.tag||type;
  if(!o.park){if(o.straight)c.fixTurn=true;buildCarPath(c,st+36,false);c.routeOk=true;if(o.cm!==undefined)aiSt(c).cm=o.cm;else aiSt(c);
    const sp=o.speed??Math.min(2.1*aiSt(c).cm,c.spec.max*.9);c.vx=Math.cos(c.a)*sp;c.vy=Math.sin(c.a)*sp;}
  if(o.noThink)c.driver='ai';
  cars.push(c);(o.subj===false?T.extra:T.subj).push(c);return c;
}
// человек, идущий по прямой из (x0,y0) со скоростью v px/кадр в сторону (x1,y1) (метры карты)
function atPed(T,x0,y0,x1,y1,v){
  const p=mkPed(AT_M(x0),AT_M(y0)),d=Math.hypot(x1-x0,y1-y0)||1;p.aitest=true;p.vx=(x1-x0)/d*v;p.vy=(y1-y0)/d*v;p.a=Math.atan2(p.vy,p.vx);p.hp=PEDS.health;
  peds.push(p);T.peds.push(p);return p;
}
// твёрдый объект карты в точке — ставим так же, как их ставит карта (addMapObject из objects.js)
function atObj(T,asset,mx,my,rot=0){
  const o=addMapObject({id:'o_at_'+T.objs.length,asset,x:mx,y:my,rot,props:{}});T.objs.push(o);return o;
}
// ведущий «игрока»: ведёт машину игрока по ломаной (метры карты), по кругу; скорость в px/кадр. Это стандартный убегающий в сценариях погони
function atRunner(T,type,mx,my,heading,wps,speed){
  const x=AT_M(mx),y=AT_M(my),q=nearest(x,y),c=makeCar(type,q.x,q.y,heading*PI/180,'player');
  c.vx=Math.cos(c.a)*speed*.8;c.vy=Math.sin(c.a)*speed*.8;c.atTag='runner';cars.push(c);
  player.car=c;player.x=c.x;player.y=c.y;T.runner=c;T.wps=wps.map(p=>[AT_M(p[0]),AT_M(p[1])]);T.wi=0;T.rsp=speed;
  AITEST.ctl=()=>{
    if(!T.wps.length)return[0,0,true];                                   // стоит
    const w=T.wps[T.wi],fw=fwdOf(c);let d=Math.hypot(w[0]-c.x,w[1]-c.y);
    if(d<60+fw*14){T.wi=(T.wi+1)%T.wps.length;}
    const wt=T.wps[T.wi],da=angDiff(Math.atan2(wt[1]-c.y,wt[0]-c.x),c.a),sp=Math.abs(da)>.6?Math.min(T.rsp,1.6):T.rsp;
    return[fw<sp?1:fw>sp+.4?-1:0,clamp(da*2.5,-1,1),false];};
  return c;
}
// копы: n машин полиции из точек (метры), розыск stars
function atCops(T,type,pts,stars_){
  const out=[];for(const[mx,my]of pts){const x=AT_M(mx),y=AT_M(my),q=nearest(x,y),e=EDGES[q.e],dir=e.ow||1,st=dir>0?q.s:e.len-q.s;
    const p=lanePt(e,dir,st,laneOff(e,dir,e.nl-1)),c=makeCar(type,p.x,p.y,headS(e,dir,st),'ai');c.e=e.id;c.dir=dir;c.ln=e.nl-1;c.atTag='cop';
    buildCarPath(c,st+36,true);c.routeOk=true;cars.push(c);T.cops.push(c);T.subj.push(c);out.push(c);}
  wanted=stars_+.05;calm=0;return out;
}
const atDist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)/PXM;      // расстояние, м
// ---------- СЦЕНАРИИ ----------
// at — где стоит наблюдатель (игрок пешком, камера; по умолчанию вдали от дорог), limit — предел времени, с.
// setup(T) ставит участников, tick(T) — каждый шаг, ok(T) — вернуть true, когда всё получилось (раньше предела), judge(T) — вердикт в конце: строка-причина провала или ''.
// Общие проверки (T.hits — касания участников между собой, T.hp — потеря прочности) каждый сценарий добавляет сам через need().
const need=(T,...errs)=>errs.filter(Boolean).join('; ');
AITEST.cases={
  stopped_1lane:{name:'Стоящая машина на улице 1+1: объезд по встречной',at:[200,60],limit:30,
    setup(T){T.park=atCar(T,'sedan',200,42,0,{park:true});T.f=atCar(T,'sport',100,42,0,{cm:1.1});},
    ok:T=>T.f.x>AT_M(260),judge:T=>need(T,T.f.x<=AT_M(260)&&'не проехал мимо',T.hits.size&&'касание: '+[...T.hits],T.hp>0&&'потеря прочности '+T.hp.toFixed(0))},
  stopped_oncoming_busy:{name:'Стоящая машина, по встречной идёт колонна: ждёт просвета и не врезается',at:[300,60],limit:50,
    setup(T){T.park=atCar(T,'sedan',250,42,0,{park:true});T.f=atCar(T,'sport',150,42,0,{cm:1.1});
      for(let i=0;i<3;i++)atCar(T,'wagon',420+i*55,38,180,{cm:1});},
    ok:T=>T.f.x>AT_M(330)&&T.t>6,judge:T=>need(T,T.f.x<=AT_M(330)&&'так и не проехал',T.hits.size&&'касание: '+[...T.hits],T.hp>0&&'потеря прочности '+T.hp.toFixed(0))},
  stopped_2lane:{name:'Стоящая машина на проспекте 2+2: уходит на соседнюю полосу',at:[200,130],limit:25,
    setup(T){T.park=atCar(T,'sedan',200,112.4,0,{park:true,ln:1});T.f=atCar(T,'sport',100,112.4,0,{ln:1,cm:1.1});},
    ok:T=>T.f.x>AT_M(260),judge:T=>need(T,T.f.x<=AT_M(260)&&'не проехал',T.hits.size&&'касание: '+[...T.hits],T.hp>0&&'потеря '+T.hp.toFixed(0))},
  slow_overtake_2lane:{name:'Медленный впереди, соседняя полоса свободна: обгон',at:[250,130],limit:40,
    setup(T){T.slow=atCar(T,'wagon',150,112.4,0,{ln:1,cm:.42});T.f=atCar(T,'sport',60,112.4,0,{ln:1,cm:1.3});},
    tick(T){T.maxSh=Math.max(T.maxSh||0,Math.abs(T.f.dodge||0));},
    ok:T=>T.f.x>T.slow.x+AT_M(8),judge:T=>need(T,!(T.f.x>T.slow.x+AT_M(8))&&'не обогнал',!T.maxSh&&'не перестраивался',T.hits.size&&'касание: '+[...T.hits],T.hp>0&&'потеря '+T.hp.toFixed(0))},
  slow_overtake_oncoming:{name:'Медленный на улице 1+1, встречка пуста: обгон по встречной',at:[250,60],limit:45,
    setup(T){T.slow=atCar(T,'wagon',150,42,0,{cm:.42});T.f=atCar(T,'sport',60,42,0,{cm:1.3});},
    tick(T){T.maxSh=Math.max(T.maxSh||0,Math.abs(T.f.dodge||0));},
    ok:T=>T.f.x>T.slow.x+AT_M(8),judge:T=>need(T,!(T.f.x>T.slow.x+AT_M(8))&&'не обогнал',!T.maxSh&&'не выезжал на встречную',T.hits.size&&'касание: '+[...T.hits],T.hp>0&&'потеря '+T.hp.toFixed(0))},
  overtake_oncoming_abort:{name:'Обгон не успеть — навстречу идут машины: не лезет под них',at:[300,60],limit:45,
    setup(T){T.slow=atCar(T,'wagon',180,42,0,{cm:.4});T.f=atCar(T,'sport',100,42,0,{cm:1.3});
      for(let i=0;i<4;i++)atCar(T,'sedan',330+i*42,38,180,{cm:1});},
    ok:T=>T.t>40,judge:T=>need(T,T.hits.size&&'касание: '+[...T.hits],T.hp>0&&'потеря '+T.hp.toFixed(0))},
  oneway_overtake:{name:'Односторонняя на две полосы: обгон без встречки',at:[400,190],limit:40,
    setup(T){T.slow=atCar(T,'wagon',560,170,180,{ln:1,cm:.42});T.f=atCar(T,'sport',640,170,180,{ln:1,cm:1.3});},
    tick(T){T.maxSh=Math.max(T.maxSh||0,Math.abs(T.f.dodge||0));},
    ok:T=>T.f.x<T.slow.x-AT_M(8),judge:T=>need(T,!(T.f.x<T.slow.x-AT_M(8))&&'не обогнал',T.hits.size&&'касание: '+[...T.hits],T.hp>0&&'потеря '+T.hp.toFixed(0))},
  ped_cross:{name:'Пешеход идёт через полосу: тормозит, не сбивает',at:[250,55],limit:30,
    setup(T){T.f=atCar(T,'sport',100,42,0,{cm:1.2});T.ped=atPed(T,230,33,230,52,.55);},
    ok:T=>T.f.x>AT_M(300),judge:T=>need(T,T.ped.dead||T.ped.hp<PEDS.health?'сбил человека':'',T.f.x<=AT_M(300)&&'не проехал',T.hp>0&&'потеря '+T.hp.toFixed(0))},
  object_in_lane:{name:'Контейнер в полосе на проспекте 2+2: объезжает, не бьёт',at:[250,130],limit:25,
    setup(T){T.obj=atObj(T,'garbage_container',230,112.4,0);T.f=atCar(T,'sport',100,112.4,0,{ln:1,cm:1.1});T.objs.push(T.obj);},
    ok:T=>T.f.x>AT_M(300),judge:T=>need(T,T.f.x<=AT_M(300)&&'не проехал',T.objHit&&'задел контейнер',T.hp>0&&'потеря '+T.hp.toFixed(0))},
  object_in_lane_1x1:{name:'Контейнер в полосе на улице 1+1: объезд по встречной',at:[250,60],limit:30,
    setup(T){T.obj=atObj(T,'garbage_container',230,42,0);T.f=atCar(T,'sport',100,42,0,{cm:1.1});},
    ok:T=>T.f.x>AT_M(300),judge:T=>need(T,T.f.x<=AT_M(300)&&'не проехал',T.objHit&&'задел контейнер',T.hp>0&&'потеря '+T.hp.toFixed(0))},
  crossing:{name:'Перекрёсток: две машины пересекают путь друг другу — разъезжаются без касания',at:[160,230],limit:35,
    setup(T){T.a=atCar(T,'sedan',90,262.2,0,{straight:true,cm:1.1});T.b=atCar(T,'wagon',157.8,190,90,{straight:true,cm:1.1});},
    ok:T=>T.a.x>AT_M(200)&&T.b.y>AT_M(300),judge:T=>need(T,!(T.a.x>AT_M(200))&&'первая не проехала',!(T.b.y>AT_M(300))&&'вторая не проехала',T.hits.size&&'касание: '+[...T.hits],T.hp>0&&'потеря '+T.hp.toFixed(0))},
  traffic_soak:{name:'Общий трафик 16 машин на всей карте, 60 с: касаний мало, заторов нет',at:[30,450],limit:60,
    setup(T){let n=0;for(let i=0;i<400&&n<16;i++){const e=randEdge(),dir=e.ow||(R()<.5?1:-1),st=e.ta+R()*(e.len-e.ta-e.tb),p=pointAt(e,st),q=lanePt(e,dir,dir>0?st:e.len-st,laneOff(e,dir,(R()*e.nl)|0));
        if(cars.some(c=>Math.hypot(c.x-q.x,c.y-q.y)<120)||nodeNear(q.x,q.y))continue;
        const c=atCar(T,pickWeighted(trafficWeights()),q.x/PXM,q.y/PXM,Math.atan2(p[3]*dir,p[2]*dir)*180/PI,{cm:undefined});n++;}},
    tick(T){for(const c of T.subj){const sp=Math.hypot(c.vx,c.vy);c.jam=sp<.1?(c.jam||0)+dt:0;T.jam=Math.max(T.jam||0,c.jam);}},
    judge:T=>need(T,T.hits.size>8&&'слишком много касаний: '+T.hits.size,T.jam>20&&'затор: машина стоит '+T.jam.toFixed(0)+' с',T.hp>150&&'потеря '+T.hp.toFixed(0))},
  // ----- погони -----
  chase_straight:{name:'Погоня по прямой: копы догоняют убегающего, не толкаются между собой',at:[300,60],limit:40,
    setup(T){atRunner(T,'sport',200,41.6,0,[[40,41.6],[650,41.6]],2.9);
      atCops(T,'police',[[120,41.6],[90,41.6],[60,41.6]],3);T.ignore=(a,b)=>a===T.runner||b===T.runner;},
    tick(T){T.near=Math.min(T.near??1e9,...T.cops.map(c=>atDist(c,T.runner)));},
    ok:T=>T.t>25,judge:T=>need(T,T.near>9&&'никто не приблизился (ближайший '+T.near.toFixed(0)+' м)',T.hits.size>1&&'копы бьют друг друга: '+[...T.hits],T.stuck&&'коп застрял '+T.stuck.toFixed(0)+' с')},
  chase_roles:{name:'Роли: не все копы едут колонной — есть подрезающий или перехватчик',at:[300,130],limit:40,
    setup(T){atRunner(T,'sport',150,112.4,0,[[40,112.4],[650,112.4]],2.9);atCops(T,'police',[[110,112.4],[80,112.4],[50,112.4],[30,112.4]],3);T.ignore=(a,b)=>a===T.runner||b===T.runner;},
    tick(T){for(const c of T.cops)if(c.role)T.roles=(T.roles||new Set()).add(c.role);},
    ok:T=>T.t>30,judge:T=>need(T,(!T.roles||T.roles.size<2)&&'роли не разошлись: '+[...(T.roles||[])],T.stuck&&'коп застрял '+T.stuck.toFixed(0)+' с',T.hits.size>2&&'много касаний между копами: '+T.hits.size)},
  chase_around_blocks:{name:'Арена: убегающий кружит вокруг домов — копы обходят их улицами, не стоят у стен',at:[440,190],limit:70,
    setup(T){atRunner(T,'sport',560,222,0,[[680,222],[680,328],[520,328],[520,222]],2.6);atCops(T,'police',[[600,442],[380,442],[372,300]],3);T.ignore=(a,b)=>a===T.runner||b===T.runner;},
    tick(T){T.near=Math.min(T.near??1e9,...T.cops.map(c=>atDist(c,T.runner)));},
    ok:T=>T.t>60,judge:T=>need(T,T.near>14&&'не догнали (ближайший '+T.near.toFixed(0)+' м)',T.stuck&&'коп застрял у стены '+T.stuck.toFixed(0)+' с')},
  chase_plaza:{name:'Площадь с бетоном и столбиками: убегающий кружит, копы режут напрямик и не застревают',at:[600,455],limit:50,
    setup(T){atRunner(T,'sport',600,330,0,[[640,370],[640,400],[560,400],[560,370]],2.2);atCops(T,'police',[[540,440],[660,440],[520,332]],3);T.ignore=(a,b)=>a===T.runner||b===T.runner;},
    tick(T){T.near=Math.min(T.near??1e9,...T.cops.map(c=>atDist(c,T.runner)));},
    ok:T=>T.t>40,judge:T=>need(T,T.near>8&&'не догнали (ближайший '+T.near.toFixed(0)+' м)',T.stuck&&'коп застрял '+T.stuck.toFixed(0)+' с')},
  chase_boxin:{name:'Игрок стоит: копы берут в коробочку — не кучей на одной точке',at:[300,130],limit:30,
    setup(T){atRunner(T,'sport',300,112.4,0,[],0);atCops(T,'police',[[180,112.4],[160,112.4],[420,112.4],[440,112.4]],3);T.ignore=(a,b)=>a===T.runner||b===T.runner;},
    ok:T=>T.t>24,judge:T=>{const near=T.cops.filter(c=>atDist(c,T.runner)<16).length,close=[];
      for(let i=0;i<T.cops.length;i++)for(let j=i+1;j<T.cops.length;j++)if(atDist(T.cops[i],T.cops[j])<2.5)close.push(i+'-'+j);
      return need(T,near<3&&'у цели только '+near+' из '+T.cops.length,close.length&&'кучей: '+close,T.stuck&&'коп застрял '+T.stuck.toFixed(0)+' с');}},
};
const nodeNear=(x,y)=>NODES.some(n=>n.edges.length>=3&&Math.hypot(n.x-x,n.y-y)<n.r+UM(20));
// ---------- ХОД СЦЕНАРИЯ ----------
AITEST.step=function(){
  const T=AITEST.cur;if(!T||T.done)return;
  T.t+=dt;if(T.case.tick)T.case.tick(T);
  const box=(c,m)=>({x:c.x,y:c.y,a:c.a,spec:{w:c.spec.w+m,h:c.spec.h+m}});
  const live=T.subj.filter(c=>!c.dead);
  for(let i=0;i<live.length;i++)for(let j=i+1;j<live.length;j++){const a=live[i],b=live[j];
    if(T.ignore&&T.ignore(a,b))continue;const d=Math.hypot(a.x-b.x,a.y-b.y);if(d>carRad(a)+carRad(b)+8)continue;
    if(carSep(box(a,4),box(b,4)))T.hits.add(a.atTag+'↔'+b.atTag);}
  for(const o of T.objs)for(const c of live){if(Math.hypot(c.x-o.cx,c.y-o.cy)>carRad(c)+60)continue;const C=o.def.col;
    if(C&&(C.box?carSep(box(c,4),{x:o.cx,y:o.cy,a:o.a,spec:{w:C.hw*2+4,h:C.hh*2+4}}):Math.hypot(c.x-o.cx,c.y-o.cy)<carRad(c)+C.r+3&&inCar(c,o.cx,o.cy,C.r+3)))T.objHit=true;}
  T.hp=T.subj.reduce((s,c)=>s+Math.max(0,(c.hp0??c.spec.hp)-c.hp),0);
  if(T.cops.length&&T.runner){for(const c of T.cops){const sp=Math.hypot(c.vx,c.vy);c.still=sp<.25?(c.still||0)+dt:0;
    if(c.still>3&&atDist(c,T.runner)>(T.case.name.includes('стоит')?20:12)&&!c.rev)T.stuck=Math.max(T.stuck||0,c.still);}
    wanted=Math.max(wanted,3.05);calm=0;}                                     // розыск держится
  if(T.case.ok&&T.case.ok(T)||T.t>=T.case.limit)AITEST.finish(T);
};
AITEST.setup=function(id){
  const C=AITEST.cases[id];if(!C)throw new Error('нет сценария «'+id+'»: '+Object.keys(AITEST.cases).join(', '));
  if(window.MAP_ID!=='ai_test')throw new Error('сценарии идут на карте ai_test: /?map=ai_test&dev=1&play=1');
  AITEST.stop();
  AITEST.on=true;cars=[];peds=[];parts=[];decals=[];cash=[];floats=[];items=[];
  DEV.on=true;DEV.god=true;state='play';player.car=null;player.hp=player.maxHp;wanted=0;calm=0;
  const T=AITEST.cur={id,case:C,t:0,subj:[],extra:[],peds:[],objs:[],cops:[],hits:new Set(),hp:0,done:false,stuck:0,runner:null};
  player.x=AT_M(C.at[0]);player.y=AT_M(C.at[1]);player.z=0;cam.x=player.x;cam.y=player.y;
  C.setup(T);for(const c of cars)c.hp0=c.hp;
  if(T.runner){player.x=T.runner.x;player.y=T.runner.y;}
  return T;
};
AITEST.finish=function(T){
  if(T.done)return;T.done=true;
  const why=T.case.judge?T.case.judge(T):'';
  T.res={id:T.id,ok:!why,t:+T.t.toFixed(1),why:why||'',name:T.case.name};
  AITEST.ctl=null;AITEST.on=T.watching?AITEST.on:false;
};
AITEST.run=function(id){
  const keep=dt,e0=dbg.errors.length;dt=1/60;let T;
  try{T=AITEST.setup(id);T.watching=false;let n=0;while(!T.done&&n++<T.case.limit*60+30)update();if(!T.done)AITEST.finish(T);}
  finally{dt=keep;AITEST.ctl=null;}
  const errs=dbg.errors.slice(e0);if(errs.length){T.res.ok=false;T.res.why+=' ошибки: '+errs.join(' | ');}
  AITEST.clean();AITEST.on=false;player.car=null;wanted=0;return T.res;
};
AITEST.runAll=function(){
  const res=Object.keys(AITEST.cases).map(id=>{try{return AITEST.run(id);}catch(e){return{id,ok:false,t:0,why:String(e.message||e)};}});
  AITEST.last=res;console.table(res.map(r=>({сценарий:r.id,итог:r.ok?'OK':'ПРОВАЛ',сек:r.t,причина:r.why})));
  return JSON.stringify({ok:res.every(r=>r.ok),failed:res.filter(r=>!r.ok).map(r=>r.id+': '+r.why),all:res.map(r=>(r.ok?'OK   ':'FAIL ')+r.id+' ('+r.t+' с)'+(r.why?' — '+r.why:''))},null,1);
};
AITEST.watch=function(id){const T=AITEST.setup(id);T.watching=true;dbg.resume();return'идёт «'+T.case.name+'»; вердикт — AITEST.report()';};
AITEST.report=function(){const T=AITEST.cur;return T?(T.res?JSON.stringify(T.res):'идёт, '+T.t.toFixed(1)+' с'):'нет сценария';};
AITEST.stop=function(){AITEST.on=false;AITEST.ctl=null;AITEST.clean();AITEST.cur=null;};
// убрать объекты, поставленные сценарием (MAPOBJ и сетку поиска в objects.js)
AITEST.clean=function(){const T=AITEST.cur;if(!T)return;for(const o of T.objs){const i=MAPOBJ.indexOf(o);if(i>=0)MAPOBJ.splice(i,1);for(const q of OBJGRID.values()){const j=q.indexOf(o);if(j>=0)q.splice(j,1);}}T.objs=[];};
AITEST.list=function(){return Object.entries(AITEST.cases).map(([id,c])=>id+' — '+c.name).join('\n');};
window.AITEST=AITEST;
