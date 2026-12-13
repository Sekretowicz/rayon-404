// «Район 404» — слежка и таран (миссия мафии «Хвост»): ехать за чужой машиной, не подъезжая вплотную и не теряя её, потом протаранить без оружия.
// Обычный скрипт: грузится по порядку из js/boot.js (после heist.js), переменные общие для всех файлов (см. js/README.md).
// Шаги сюжета (формат — data/README.md › «Сюжет»): tail_car (поставить машину), driver_in / driver_out (человек садится за руль / выходит),
// tail (машина едет к цели, игрок следит), ram (машина едет к цели, игрок должен разбить её тараном — выстрелы и взрывы засчитываются как провал).
// Машина едет как такси по вызову (vehicles.js › updAI, c.goal = {ride, k}): по улицам, у цели встаёт. Метки на карте у слежки нет — это нарочно.
'use strict';
const TAIL={car:null,mode:null,cfg:null,goal:null,sus:0,lost:0,t:0,done:false,hp0:1};
const tailDist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)/PXM;      // метры между двумя точками

// ---------- МАШИНА И ВОДИТЕЛЬ ----------
// tail_car {type, at, deg, tag, color?}: машина без водителя стоит на месте (водителя посадит driver_in)
storyStep('tail_car',a=>{
  if(!SPECS[a.type])return storyBad('tail_car: нет машины «'+a.type+'»');
  const p=storyLoc(a.at);if(!p)return storyBad('tail_car: места нет на карте '+JSON.stringify(a.at));
  const c=makeCar(a.type,p.x,p.y,(a.deg||0)*PI/180,null);cars.push(c);
  if(a.color!=null)Object.assign(c,paint(c.spec.colors[a.color%c.spec.colors.length]));
  c.story=true;c.people=[];storyTag(a.tag,c);
});
// driver_in {car, tag, face?}: актёр с тегом tag садится за руль машины car (сразу, без хождения к двери); face — развернуть машину носом к месту
// (в тупике машина иначе упрётся в тупик и будет долго выбираться; делается под затемнением кат-сцены)
storyStep('driver_in',a=>{
  const c=escCar(a.car),p=escPeds(a.tag)[0];
  if(!c||!p)return storyBad('driver_in: нет машины «'+a.car+'» или человека «'+a.tag+'»');
  if(p.actor)p.actor.to=null;
  p.actor=null;p.ally=null;p.rider=true;
  const i=peds.indexOf(p);if(i>=0)peds.splice(i,1);
  c.people[0]=p;c.driver=null;
  const f=a.face&&storyLoc(a.face);if(f){c.a=Math.atan2(f.y-c.y,f.x-c.x);c.vx=c.vy=0;c.routeOk=false;}
});
// driver_out {car, tag, face?}: водитель выходит из стоящей машины и становится актёром с тегом tag
storyStep('driver_out',(a,task)=>{
  const c=escCar(a.car),p=c&&c.people[0];
  if(!p)return storyBad('driver_out: в машине «'+a.car+'» никого нет');
  c.driver=null;c.goal=null;c.vx=c.vy=0;
  let[x,y]=exitSpot(c,0,BOARD.stand+2);if(solidCircle(x,y,5)){x=c.x;y=c.y;}
  const q=carOut(c,0,x,y,task.skip);
  q.story=true;q.actor={to:null,face:a.face||null,talkT:0};q.talkCd=1e9;storyTag(a.tag,q);
  if(!task.skip&&(boardHold(c)||JACK))return()=>task.skip||!boardHold(c)&&!(JACK&&JACK.c===c);
});

// ---------- ЕДЕМ К ЦЕЛИ ----------
function tailGo(c,at,k){
  const p=storyLoc(at);if(!p)return false;
  c.goal={x:p.x,y:p.y,ride:true,k};c.driver='ai';c.story=true;c.routeOk=false;c.chaseMode=null;
  TAIL.goal=p;return true;
}
// tail {car, to, label, k, near_m, far_m, fill_s, drain_s, lost_s, grace_s, see_m, fail_seen, fail_lost, fail_early}:
// car едет к to. Ближе near_m шкала подозрения растёт (fill_s — за сколько секунд заполнится вплотную), дальше — спадает (drain_s).
// Дальше far_m дольше lost_s секунд — потеряли. Шаг кончается, когда машина приехала и игрок рядом (see_m).
storyStep('tail',a=>{
  const c=escCar(a.car);if(!c||!c.people[0])return storyBad('tail: нет машины «'+a.car+'» с водителем');
  if(!tailGo(c,a.to,a.k))return storyBad('tail: места нет на карте '+JSON.stringify(a.to));
  Object.assign(TAIL,{car:c,mode:'tail',cfg:a,sus:0,lost:0,t:0,done:false});
  STORY.obj={text:a.label,loc:null};
  return()=>TAIL.done;
});
// ram {car, to, label, k, k_hurt, hp?, mark?, far_m, lost_s, arrive_m, fail_gun, fail_escape, fail_lost}: машина едет к to и должна быть разбита тараном.
// Выстрел или взрыв по ней — провал (damageCar ставит c.ramFoul); доехала — ушёл; после первого удара едет быстрее (k_hurt). Шаг кончается, когда она взорвалась.
storyStep('ram',a=>{
  const c=escCar(a.car);if(!c||!c.people[0])return storyBad('ram: нет машины «'+a.car+'» с водителем');
  if(a.hp){c.spec=Object.assign({},c.spec,{hp:a.hp});c.hp=a.hp;}
  if(!tailGo(c,a.to,a.k))return storyBad('ram: места нет на карте '+JSON.stringify(a.to));
  c.ramOnly=true;c.ramFoul=false;
  Object.assign(TAIL,{car:c,mode:'ram',cfg:a,sus:0,lost:0,t:0,done:false,hp0:c.hp});
  STORY.obj={text:a.label,loc:null};
  return()=>TAIL.done;
});

// ---------- ХОД, КОНЕЦ, ИНТЕРФЕЙС ----------
// из storyTick, каждый кадр
function tailTick(){
  const c=TAIL.car,a=TAIL.cfg;if(!c||!STORY.main||TAIL.done)return;
  TAIL.t+=dt;
  const d=tailDist(player,c),dg=TAIL.goal?tailDist(c,TAIL.goal):0,arrived=dg<(a.arrive_m||10);
  if(TAIL.mode==='tail'){
    if(c.dead||c.sink||c.burnT>=0||c.hp<c.spec.hp*.5){storyEnd(false,a.fail_early);return;}   // машину сильно помяли — он понял и скрылся
    if(TAIL.t>a.grace_s){
      if(d<a.near_m)TAIL.sus+=dt/a.fill_s*(1+(a.near_m-d)/a.near_m*2);
      else TAIL.sus=Math.max(0,TAIL.sus-dt/a.drain_s);}
    if(TAIL.sus>=1){storyEnd(false,a.fail_seen);return;}
    if(d>a.far_m)TAIL.lost+=dt;else TAIL.lost=Math.max(0,TAIL.lost-dt*2);
    if(TAIL.lost>a.lost_s){storyEnd(false,a.fail_lost);return;}
    if(arrived&&d<a.see_m&&Math.hypot(c.vx,c.vy)<.3){TAIL.done=true;c.goal=null;c.driver=null;c.vx=c.vy=0;TAIL.sus=0;TAIL.lost=0;}
  }else{
    if(c.ramFoul){storyEnd(false,a.fail_gun);return;}
    if(c.dead){TAIL.done=true;return;}
    if(c.goal&&c.hp<TAIL.hp0&&c.goal.k<a.k_hurt)c.goal.k=a.k_hurt;                // подбили — давит на газ
    if(arrived){storyEnd(false,a.fail_escape);return;}
    if(d>a.far_m)TAIL.lost+=dt;else TAIL.lost=Math.max(0,TAIL.lost-dt*2);
    if(TAIL.lost>a.lost_s){storyEnd(false,a.fail_lost);return;}
  }
}
// из storyEnd: машина отпускается, метки и счётчики сбрасываются
function tailEnd(){
  const c=TAIL.car;
  if(c){c.goal=null;c.ramOnly=false;c.ramFoul=false;c.routeOk=false;}
  Object.assign(TAIL,{car:null,mode:null,cfg:null,goal:null,sus:0,lost:0,t:0,done:false});
}
// метка: только при таране (за слежкой её нет — иначе слишком просто)
function tailMarks(){
  const c=TAIL.car;
  if(CUT.on||!c||TAIL.mode!=='ram'||!TAIL.cfg.mark||c.dead)return[];
  return[{x:c.x,y:c.y,col:'#ff5a5a',label:'◆',goal:true}];
}
// полосы вверху экрана: подозрение и «потерял из виду» при слежке, прочность машины при таране
function drawTailHud(){
  const c=TAIL.car,a=TAIL.cfg;if(CUT.on||!c||!a||TAIL.done)return;
  const w=Math.min(260,VW*.6),x=VW/2-w/2;
  const bar=(y,f,col,label)=>{
    ctx.fillStyle='rgba(0,0,0,.55)';ctx.fillRect(x-3,y-3,w+6,18);ctx.fillStyle='#2a1a1c';ctx.fillRect(x,y,w,12);
    ctx.fillStyle=col;ctx.fillRect(x,y,w*clamp(f,0,1),12);ctx.textAlign='center';ctx.font='900 12px system-ui';outlined(t(label),VW/2,y+10,'#fff',3);};
  if(TAIL.mode==='tail'){
    bar(40,TAIL.sus,TAIL.sus>.66?'#ff5a5a':TAIL.sus>.33?'#ffd23a':'#6dff8a','tail.suspicion');
    if(TAIL.lost>.4){bar(64,TAIL.lost/a.lost_s,'#4cc9f0','tail.lost_bar');
      ctx.font='900 16px system-ui';outlined(t('tail.too_far'),VW/2,100,(time*4|0)%2?'#ff6b6b':'#fff',3);}
    else if(TAIL.sus>.5){ctx.font='900 16px system-ui';outlined(t('tail.too_close'),VW/2,64,(time*4|0)%2?'#ff6b6b':'#fff',3);}
  }else{
    bar(40,c.hp/TAIL.hp0,c.hp/TAIL.hp0>.5?'#ff9f1c':'#ff5a5a','tail.ram_bar');
    ctx.textAlign='center';ctx.font='900 14px system-ui';outlined(t('tail.no_guns'),VW/2,64,'#ffd23a',3);
    if(TAIL.lost>.4){ctx.font='900 16px system-ui';outlined(t('tail.too_far'),VW/2,90,(time*4|0)%2?'#ff6b6b':'#fff',3);}}
}
