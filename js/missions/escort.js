// «Район 404» — сопровождение: пассажиры сюжетной машины, охрана важного человека, засада на машинах и переодевание героя.
// Обычный скрипт: грузится по порядку из js/boot.js (после story.js — здесь зовётся storyStep), переменные общие (см. js/README.md).
// Всё это — шаги сюжета (data/story.json, формат — data/README.md › «Сюжет»): dress, board, alight, protect, combat, raid.
// Люди: p.ally — свой в бою (не бродит; игрок его не задевает), p.raider — из засады (идёт на игрока или на цель, не отступает).
'use strict';
const ESC={guard:[],raiders:[],pending:[],dressed:false};
const escPeds=tag=>(STORY.tags.get(tag)||[]).filter(e=>!e.spec&&!e.dead);
const escCar=tag=>(STORY.tags.get(tag)||[]).find(e=>e.spec&&!e.dead)||null;

// ---------- КОСТЮМ ----------
// надеть образ сразу; миссия сорвалась — возвращаем прежнюю одежду (насовсем костюм закрепляет story.json › outfits)
storyStep('dress',name=>{
  ESC.dressed=true;
  Object.assign(PLAYER_LOOK,storyLook(name));
  disguise();
});

// ---------- ПАССАЖИРЫ ----------
function escSeat(c,p,seat){
  if(p.actor)p.actor.to=null;p.ally=null;p.rider=true;
  const i=peds.indexOf(p);if(i>=0)peds.splice(i,1);
  return seatAt(c,p,seat);
}
// актёры идут к дверям и садятся; шаг ждёт, пока сядут все (кто не дошёл за 7 с — садится так)
storyStep('board',(a,task)=>{
  const c=escCar(a.car);if(!c)return storyBad('board: нет машины с тегом «'+a.car+'»');
  const list=a.who.flatMap(tag=>escPeds(tag).map(p=>({p}))),taken=new Set();
  for(const q of list){q.p.ally=null;if(!q.p.actor)q.p.actor={face:null,talkT:0};
    // каждому своё свободное пассажирское место — то, до чьей двери ближе
    q.plan=hasDoor(c)?boardPlan(c,q.p.x,q.p.y,Array.from({length:c.spec.seats-1},(_,i)=>i+1).filter(i=>!seatBusy(c,i)&&!taken.has(i))):null;
    if(q.plan)taken.add(q.plan.seat);
    Object.assign(q.p.actor,{to:null,walkT:7,face:null,run:!!a.run});}
  let left=7.5;
  const step=()=>{
    left-=dt;
    for(let i=list.length-1;i>=0;i--){const{p,plan}=list[i];
      if(p.dead){list.splice(i,1);continue;}
      const[gx,gy]=plan?entryPt(c,plan):[c.x,c.y];
      if(task.skip||left<=0||p.actor.walkT<=0||Math.hypot(gx-p.x,gy-p.y)<(plan?9:c.spec.h/2+8)){
        const seat=escSeat(c,p,plan?plan.seat:1);if(plan&&!task.skip)boardFx(c,p,{...plan,seat});sfxPunch('car');list.splice(i,1);continue;}
      const[x,y]=plan?doorRoute(c,plan,p):[gx,gy];p.actor.to={x,y};}
    return !list.length&&(task.skip||!boardHold(c));
  };
  if(!step())return step;
});
// пассажиры выходят: у дверей машины или в месте at; player — игрок тоже выходит из этой машины
storyStep('alight',(a,task)=>{
  const c=escCar(a.car);if(!c)return STORY.main?storyBad('alight: нет машины с тегом «'+a.car+'»'):undefined;   // сцену смотрят отдельно от миссии — высаживать некого
  if(a.player&&player.car===c){
    const seat=c.pass?c.plSeat:0;c.vx=c.vy=0;c.driver=null;
    if(task.skip||!jackExit(c,seat)){[player.x,player.y]=exitSpot(c,seat,BOARD.stand);player.car=null;}
    c.pass=false;}
  const at=a.at&&storyLoc(a.at);
  c.people.map((p,k)=>p&&p.rider?k:-1).filter(k=>k>=0).forEach((k,i)=>{
    let x,y;
    if(at){x=at.x+(i-1)*14;y=at.y;if(solidCircle(x,y,5)){x=at.x;y=at.y;}}
    else{[x,y]=exitSpot(c,k,BOARD.stand+2+i*3);if(solidCircle(x,y,5)){x=c.x;y=c.y;}}
    carOut(c,k,x,y,task.skip);});
  if(!task.skip&&(boardHold(c)||JACK))return()=>task.skip||!boardHold(c)&&!(JACK&&JACK.c===c);   // ждём, пока выберутся
});

// ---------- ОХРАНА ----------
// protect: человек или машина с тегом должны дожить: погиб (машина загорелась, утонула) — миссия провалена.
// bar — подпись полосы здоровья вверху экрана; off — снять охрану
storyStep('protect',a=>{
  ESC.guard=ESC.guard.filter(g=>g.tag!==a.tag);if(a.off)return;
  const e=(STORY.tags.get(a.tag)||[])[0];if(!e)return storyBad('protect: нет никого с тегом «'+a.tag+'»');
  if(a.hp){if(e.spec)e.spec=Object.assign({},e.spec,{hp:a.hp});e.hp=a.hp;}
  ESC.guard.push({tag:a.tag,e,max:e.hp,bar:a.bar||null,fail:a.fail});
});
// combat: свои вступают в бой — vip прячется за машиной cover, остальные стреляют по тем, кто из засады
storyStep('combat',a=>{
  for(const tag of a.allies||[])for(const p of escPeds(tag)){p.ally={vip:false,cover:a.cover};p.gun='pistol';p.cd=.6+R()*.6;if(a.hp)p.hp=a.hp;}
  if(a.vip)for(const p of escPeds(a.vip))p.ally={vip:true,cover:a.cover};
});

// ---------- ЗАСАДА ----------
// raid: машины банды влетают по прямым from → to и из каждой выскакивает crew стрелков (все — под тегом tag).
// Половина идёт на игрока, половина — на prey. Шаг ждёт, пока все высадятся; высадку ведёт escortTick,
// поэтому пропуск кат-сцены засаду не отменяет
storyStep('raid',(a,task)=>{
  if(!SPECS[a.type])return storyBad('raid: нет машины «'+a.type+'»');
  if(!FAC[a.gang])return storyBad('raid: нет банды «'+a.gang+'»');
  for(const[i,w]of a.cars.entries()){
    const p=storyLoc(w.from),q=storyLoc(w.to);if(!p||!q)return storyBad('raid: места нет на карте '+JSON.stringify(w));
    const dx=q.x-p.x,dy=q.y-p.y,len=Math.hypot(dx,dy)||1,ux=dx/len,uy=dy/len;
    cars=cars.filter(c=>{if(c===player.car||c.story)return true;      // расчищаем проезд от чужих машин
      const s=clamp((c.x-p.x)*ux+(c.y-p.y)*uy,0,len);return Math.hypot(c.x-p.x-ux*s,c.y-p.y-uy*s)>5*PXM;});
    const c=makeCar(a.type,task.skip?q.x:p.x,task.skip?q.y:p.y,Math.atan2(uy,ux),null,null,false);
    if(a.color)Object.assign(c,paint(a.color));
    c.raid=Array.from({length:a.crew},()=>Object.assign(mkGang(c.x,c.y,true,a.gang),{story:true}));carFill(c,c.raid);   // стрелки уже в машине
    c.driver='ai';c.story=true;c.script={x:q.x,y:q.y,v:a.kmh/3.6*PXM/60*(1-i*.08)};cars.push(c);storyTag(a.tag+'_cars',c);
    if(task.skip)escBail(c,a);else ESC.pending.push({c,a,left:9});   // пропустили сцену — стрелки на месте сразу, иначе wait_dead не из кого ждать
  }
  return()=>!ESC.pending.length;
});
function escRaidTick(){
  for(let i=ESC.pending.length-1;i>=0;i--){const{c,a}=ESC.pending[i];
    if(!c.dead&&(ESC.pending[i].left-=dt)>0&&Math.hypot(c.script.x-c.x,c.script.y-c.y)>3)continue;
    escBail(c,a);ESC.pending.splice(i,1);}
}
function escBail(c,a){
  c.script=null;c.driver=null;c.vx=c.vy=0;
  c.raid.forEach((p,i)=>{
    const k=c.people.indexOf(p);
    if(k>=0){let[x,y]=exitSpot(c,k,BOARD.stand+6);if(solidCircle(x,y,6)){x=c.x;y=c.y;}carOut(c,k,x,y);}   // кого нет внутри — выскочил раньше или сгорел
    const n=ESC.raiders.length;p.raider={prey:n%2?a.prey:null};p.cd=.8+R();
    ESC.raiders.push(p);storyTag(a.tag,p);});
}
// из peds.js: стрелок засады — идёт на свою цель (цель погибла или это игрок — на игрока) и стреляет
function updRaider(p,k){
  const G=FAC[p.fac||'skull'].st;
  p.flash=Math.max(0,p.flash-dt);p.cd-=dt;p.up=p.z>0||onFootBridge(p.x,p.y);
  if(state!=='play'||CUT.on){p.aim=false;return;}
  const prey=p.raider.prey&&escPeds(p.raider.prey).find(e=>peds.includes(e)),T=prey||player.car||player,
    tx=T.x,ty=T.y,d=Math.hypot(tx-p.x,ty-p.y);
  if(d<G.range&&rayClear(p.x,p.y,tx,ty)){
    if(!p.aim){p.aim=true;p.cd=Math.max(p.cd,G.react*.6);}
    p.a=Math.atan2(ty-p.y,tx-p.x);
    if(d>(prey?55:G.range*.7))copStep(p,tx,ty,.9,k);else if(d<45)copStep(p,2*p.x-tx,2*p.y-ty,1.1,k);   // за целью идут вплотную — обходят её укрытие
    if(p.cd<=0)npcShoot(p,tx,ty,G,{fac:p.fac},.8);   // {fac}: пуля щадит только свою банду — мафию (дона) задевает
  }else{p.aim=false;copStep(p,tx,ty,G.speed,k);}
}
// из peds.js: свой в бою
const ESC_FRIEND={fac:'mafia',friend:true};          // пуля своих не задевает ни своих, ни игрока (weapons.js › bulletRay)
function updAlly(p,k){
  const G=FAC[p.fac||'mafia'].st,A=p.ally;
  p.flash=Math.max(0,p.flash-dt);p.cd=(p.cd||0)-dt;p.speak=false;p.gest=0;
  if(state!=='play'||CUT.on){p.aim=false;return;}
  let foe=null,fd=G.range*1.2;
  for(const q of ESC.raiders){if(q.dead)continue;const d=Math.hypot(q.x-p.x,q.y-p.y);if(d<fd&&rayClear(p.x,p.y,q.x,q.y)){fd=d;foe=q;}}
  if(A.vip){                                          // дон не стреляет: держится за машиной, с дальней от врагов стороны
    p.aim=false;
    const c=A.cover&&escCar(A.cover),near=ESC.raiders.filter(q=>!q.dead);
    if(!c||!near.length)return;
    const ex=near.reduce((s,q)=>s+q.x,0)/near.length,ey=near.reduce((s,q)=>s+q.y,0)/near.length,
      l=Math.hypot(c.x-ex,c.y-ey)||1,o=c.spec.h/2+16,hx=c.x+(c.x-ex)/l*o,hy=c.y+(c.y-ey)/l*o;
    if(Math.hypot(hx-p.x,hy-p.y)>6&&!solidCircle(hx,hy,5))copStep(p,hx,hy,1.3,k);
    else p.a=Math.atan2(ey-p.y,ex-p.x);
    return;
  }
  if(!foe){p.aim=false;return;}
  if(!p.aim){p.aim=true;p.cd=Math.max(p.cd,G.react);}
  p.a=Math.atan2(foe.y-p.y,foe.x-p.x);
  if(p.cd<=0){npcShoot(p,foe.x,foe.y,Object.assign({},G,{dmg:G.dmg*.3}),ESC_FRIEND,.8);p.cd*=2.5;}   // подмога, а не замена игроку: реже и слабее
}

// ---------- ХОД, КОНЕЦ, ИНТЕРФЕЙС ----------
// из storyTick, пока идёт миссия
function escortTick(){
  for(const g of ESC.guard){const e=g.e;
    if(e.dead||e.spec&&(e.sink||e.burnT>0)){storyEnd(false,g.fail);return;}}
}
// из storyEnd (до очистки тегов): отпускаем машины, засада остывает, неудача возвращает одежду
function escortEnd(ok){
  for(const list of STORY.tags.values())for(const e of list){
    if(e.spec){e.story=false;e.script=null;e.people.forEach((p,k)=>{if(p&&p.rider)e.people[k]=null;});}
    else{e.ally=null;if(e.raider){e.raider=null;e.angry=false;e.aim=false;e.story=false;e.e=-1;}}}
  if(!ok&&ESC.dressed){storyUndress();storyDress();}
  ESC.guard=[];ESC.raiders=[];ESC.pending=[];ESC.dressed=false;
}
// метки на тех, кто из засады, — чтобы не искать последнего
const escortMarks=()=>CUT.on?[]:ESC.raiders.filter(p=>!p.dead).map(p=>({x:p.x,y:p.y,col:'#ff5a5a',noRing:true}));
// полосы здоровья охраняемых (из drawStoryHud, не в кат-сцене)
function drawEscortHud(){
  let y=40;
  for(const g of ESC.guard){if(!g.bar)continue;
    const w=Math.min(260,VW*.6),x=VW/2-w/2,f=clamp(g.e.hp/g.max,0,1);
    ctx.fillStyle='rgba(0,0,0,.55)';ctx.fillRect(x-3,y-3,w+6,18);
    ctx.fillStyle='#3a1418';ctx.fillRect(x,y,w,12);
    ctx.fillStyle=f>.5?'#6dff8a':f>.25?'#ffd23a':'#ff6b6b';ctx.fillRect(x,y,w*f,12);
    ctx.font='900 12px system-ui';outlined(t(g.bar),VW/2,y+10,'#fff',3);
    y+=24;}
}
