// «Район 404» — гонки (миссия): заезд против соперников по трассе вдоль настоящей дороги.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ГОНКИ ----------
// Гонка — миссия: пока она идёт (RACE), нельзя брать ни сюжетные миссии (story.js › storyCanStart), ни подработки и заказ такси
// (input.js › toggleMission и кнопки, missions/ride.js); Tab — отменить гонку. Гражданский трафик на время гонки убран (races.json › rules › no_traffic).
// Ход: метка у склада грабителей (круг в `entry`, остановись в нём на машине) → «к стартовой линии» (метка на трассе) → заехал в круг старта: затемнение,
// игрока ставят на решётку, соперников — рядом, отсчёт 3-2-1 → гонка → финиш: награда по месту (`payout`) и лучшее время.
// Соперники — обычные машины ИИ с целью `c.goal = {race}`: едут по улицам к ближайшей впереди контрольной точке трассы (vehicles.js › updAI),
// темп — доля от предельной скорости машины (`c.race.k`), «резинка» подтягивает отстающих и придерживает ушедших вперёд. Числа и трассы — data/races.json (`RACEC` в data.js).
// RACE = {d, rt, ph:'goto'|'blink'|'count'|'go', rs:[{c, isP, name, s, i, fin, dnf}], …}; null, пока гонки нет. RACEB — крупная надпись {text, col, t}
let RACE=null,RACEB=null,raceHintT=0;
const RACE_KEY='r404raceBest';
let raceBest={};try{raceBest=JSON.parse(localStorage.getItem(RACE_KEY)||'{}')||{};}catch(_){}
const raceAvail=()=>Object.values(RACEC.races).filter(d=>d.map===(window.MAP_ID||'random'));
const raceCarOk=c=>!!c&&!c.dead&&!c.pass&&!c.sink&&!(c.burnT>0)&&!c.spec.heli&&!c.spec.cannon&&!c.spec.tracks;
// гонку можно взять: нет другой миссии и подработки
const raceFree=()=>state==='play'&&!activityBusy()&&!storyLocked()&&!HELLK&&!RIDE&&!rideOn();   // общий замок — missions/registry.js; здесь только частности гонки
// запрет другой миссии, пока идёт гонка: true — запрещено (для кнопок и клавиш подработок)
function missionLock(){if(!RACE)return false;toast(t('race.busy'),'#ffb27a',2);return true;}
const raceTime=s=>(s/60|0)+':'+String(s%60|0).padStart(2,'0')+'.'+String((s*10)%10|0);
// ---------- трасса ----------
const RACE_RT=new Map();
function raceRoute(d){
  let rt=RACE_RT.get(d.id);if(rt)return rt;
  const P=d.route,cum=[0];for(let i=1;i<P.length;i++)cum.push(cum[i-1]+Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]));
  rt={P,cum,L:cum[cum.length-1]};RACE_RT.set(d.id,rt);return rt;
}
function routeAt(rt,s){                              // точка трассы в s px от начала и направление
  s=clamp(s,0,rt.L);let i=1;while(i<rt.P.length-1&&rt.cum[i]<s)i++;
  const a=rt.P[i-1],b=rt.P[i],l=rt.cum[i]-rt.cum[i-1]||1,u=(s-rt.cum[i-1])/l;
  return{x:a[0]+(b[0]-a[0])*u,y:a[1]+(b[1]-a[1])*u,a:Math.atan2(b[1]-a[1],b[0]-a[0])};
}
// где точка на трассе: {i — отрезок, s — px от начала, d — расстояние до трассы}; hint — прежний отрезок (ищем рядом, дёшево)
function routeProj(rt,x,y,hint){
  const n=rt.P.length-1;let lo=0,hi=n-1;if(hint!=null){lo=Math.max(0,hint-3);hi=Math.min(n-1,hint+12);}
  let best=null,bd=1e18;
  for(let i=lo;i<=hi;i++){
    const a=rt.P[i],b=rt.P[i+1],dx=b[0]-a[0],dy=b[1]-a[1],l2=dx*dx+dy*dy||1,u=clamp(((x-a[0])*dx+(y-a[1])*dy)/l2,0,1),d=Math.hypot(x-a[0]-dx*u,y-a[1]-dy*u);
    if(d<bd){bd=d;best={i,s:rt.cum[i]+Math.sqrt(l2)*u,d};}}
  return hint!=null&&bd>RACEC.offR*1.5?routeProj(rt,x,y,null):best;
}
// вход: площадка ближайшего к точке склада грабителей (там же продают товар), нет склада — сама точка
function raceEntryPt(d){
  if(d.ent)return d.ent;
  let S=null,bd=1e18;for(const q of DEPOTS){const v=Math.hypot(q.apron[0]-d.near[0],q.apron[1]-d.near[1]);if(v<bd){bd=v;S=q;}}
  return d.ent=S&&bd<RACEC.entryR*60?{x:S.apron[0],y:S.apron[1]}:{x:d.near[0],y:d.near[1]};
}
// место на решётке: по две машины в ряд, ряды назад от линии; в полосе своего направления, носом по ходу
function raceSlot(rt,d,i){
  const p=routeAt(rt,d.startAt-RACEC.gap*((i>>1)+.5)),n=nearest(p.x,p.y),e=EDGES[n.e];
  const dir=(Math.cos(p.a)*n.tx+Math.sin(p.a)*n.ty)>=0?1:-1,st=dir>0?n.s:e.len-n.s,ln=Math.min(i&1,e.nl-1),q=lanePt(e,dir,st,laneOff(e,dir,ln));
  return{x:q.x,y:q.y,a:headS(e,dir,st),e:n.e,dir,ln};
}
// гражданский трафик: водитель-ИИ без службы, банды, цели и сюжета (его убираем на время гонки)
const raceCivil=c=>c!==player.car&&c.driver==='ai'&&!c.police&&!c.bandit&&!c.hostile&&!c.gang&&!c.goal&&!c.story&&!c.scene&&!c.rb&&!c.ordered&&!c.burgVan&&!c.race&&!c.station&&!c.pass&&!carArmed(c);
// ---------- ход гонки ----------
function raceStart(d){
  RACE={d,rt:raceRoute(d),ph:'goto',t:0,rs:[],foot:0,off:0,time:0,cd:0,firstFin:null,cps:null,noTraffic:false,pe:null};
  toast(t('race.accepted'),'#ffd23a',3.6);
}
function raceEnd(msg,col){
  if(!RACE)return;
  for(const e of RACE.rs)if(!e.isP&&e.c&&e.c.race){e.c.race=null;e.c.goal=null;e.c.routeOk=false;}   // соперники дальше едут как обычный трафик
  const f=STORY.fade;if(f.to>0)Object.assign(f,{from:f.v,to:0,t:0,d:.4});
  RACE=null;if(msg)toast(msg,col||'#ccc',3.4);
}
function raceCancel(){if(RACE)raceEnd(t('race.cancelled'),'#ccc');}
// контрольные точки вдоль трассы: цели соперников (общие объекты — маршрут до каждой считается один раз, goalDist)
function raceCps(){
  const{d,rt}=RACE,out=[];
  for(let s=d.startAt+RACEC.cpEvery;s<rt.L-RACEC.cpEvery*.4;s+=RACEC.cpEvery){const p=routeAt(rt,s);out.push({x:p.x,y:p.y,race:true,s});}
  const p=routeAt(rt,rt.L);out.push({x:p.x,y:p.y,race:true,s:rt.L});return out;
}
const raceGoalFor=e=>RACE.cps.find(g=>g.s>e.s+RACEC.cpEvery*.5)||RACE.cps[RACE.cps.length-1];
function raceGrid(){                                 // на затемнении: решётка, соперники, трафик долой
  const{d,rt}=RACE,names=d.racers.length+1;
  const spots=[];for(let i=0;i<names;i++)spots.push(raceSlot(rt,d,i));
  if(RACEC.noTraffic){RACE.noTraffic=true;cars=cars.filter(c=>!raceCivil(c));}
  cars=cars.filter(c=>c===player.car||!spots.some(p=>Math.hypot(c.x-p.x,c.y-p.y)<PXM*7));   // место должно быть свободно
  RACE.cps=raceCps();RACE.rs=[];
  let ri=0;
  for(let i=0;i<names;i++){
    const sp=spots[i],e={c:null,isP:false,name:'',s:0,i:0,fin:null,dnf:false};
    if(i===Math.min(d.slot,names-1)){
      const pc=player.car;pc.x=sp.x;pc.y=sp.y;pc.a=sp.a;pc.vx=pc.vy=0;player.x=sp.x;player.y=sp.y;player.a=sp.a;
      Object.assign(e,{c:pc,isP:true,name:t('race.you')});RACE.pe=e;
    }else{
      const type=d.racers[ri++],c=makeCar(type,sp.x,sp.y,sp.a,'ai'),k=d.skill[0]+R()*(d.skill[1]-d.skill[0]);
      c.e=sp.e;c.dir=sp.dir;c.ln=sp.ln;c.vx=c.vy=0;c.race={hold:true,k,base:k,e};c.routeOk=false;cars.push(c);
      Object.assign(e,{c,name:SPECS[type].name});}
    const pr=routeProj(rt,sp.x,sp.y,null);e.s=pr.s;e.i=pr.i;
    if(!e.isP)e.c.goal=raceGoalFor(e);
    RACE.rs.push(e);
  }
  const f=STORY.fade;Object.assign(f,{from:f.v,to:0,t:0,d:.7});
  RACE.ph='count';RACE.cd=RACEC.cd+.6;
}
const raceOrder=()=>RACE.rs.slice().sort((a,b)=>(a.fin!=null?0:a.dnf?2:1)-(b.fin!=null?0:b.dnf?2:1)||(a.fin!=null&&b.fin!=null?a.fin-b.fin:b.s-a.s));
function raceFinishP(){
  const{pe,d}=RACE,place=RACE.rs.filter(e=>e.fin!=null&&e!==pe).length+1,pay=d.pay[place-1]||0,tm=pe.fin;
  const best=raceBest[d.id];let rec=false;if(!best||tm<best){raceBest[d.id]=tm;rec=true;try{localStorage.setItem(RACE_KEY,JSON.stringify(raceBest));}catch(_){}}
  if(pay){money+=pay;addFloat(player.x,player.y-20,'+$'+pay,'#6dff8a');}
  RACEB={text:t(place===1?'race.win':'race.finish_p',{p:place}),col:place===1?'#ffd23a':'#e6e6e6',t:3.2};
  const msg=t('race.result',{p:place,n:RACE.rs.length,time:raceTime(tm),pay})+(rec?' · '+t('race.record'):'');
  raceEnd(msg,place<=3?'#6dff8a':'#ccc');saveAuto('race');
}
function updRace(){
  if(RACEB&&(RACEB.t-=dt)<=0)RACEB=null;
  if(raceHintT>0)raceHintT-=dt;
  if(state!=='play')return;
  if(!RACE){raceIdle();return;}
  if(HELLK||player.hp<=0){raceEnd(null);return;}
  const{d,rt}=RACE,pc=player.car;
  if(raceCarOk(pc))RACE.car=pc;                      // к ней вернуться, если вышел (missions/registry.js › missionCar)
  if(RACE.ph==='goto'){
    if(!raceCarOk(pc)){RACE.foot+=dt;if(RACE.foot>RACEC.footT){raceEnd(t('race.abandoned'),'#ff6b6b');return;}}else RACE.foot=0;
    const sp=routeAt(rt,d.startAt);
    if(raceCarOk(pc)&&Math.hypot(sp.x-player.x,sp.y-player.y)<RACEC.startR){
      RACE.ph='blink';const f=STORY.fade;Object.assign(f,{from:f.v,to:1,t:0,d:.45});}
    return;
  }
  if(!raceCarOk(pc)&&RACE.ph!=='go'){raceEnd(t('race.cancelled'),'#ccc');return;}
  if(RACE.ph==='blink'){pc.vx*=.85;pc.vy*=.85;if(STORY.fade.t>=STORY.fade.d)raceGrid();return;}
  if(RACE.ph==='count'){
    pc.vx=pc.vy=0;RACE.cd-=dt;
    if(RACE.cd<=0){RACE.ph='go';RACE.time=0;for(const e of RACE.rs)if(e.c.race)e.c.race.hold=false;RACEB={text:t('race.go'),col:'#6dff8a',t:1.2};}
    return;
  }
  // ---- гонка идёт ----
  RACE.time+=dt;const pe=RACE.pe;
  const pp=routeProj(rt,player.x,player.y,pe.i);pe.i=pp.i;pe.s=pp.s;
  if(!raceCarOk(pc)){RACE.foot+=dt;if(RACE.foot>RACEC.footT){raceEnd(t('race.abandoned'),'#ff6b6b');return;}
    if((time*4|0)%8===0&&RACE.foot<dt*2)toast(t('race.get_back',{n:RACEC.footT|0}),'#ffb27a',2);}else RACE.foot=0;
  if(pp.d>RACEC.offR){RACE.off+=dt;if(RACE.off>RACEC.offT){raceEnd(t('race.lost_route'),'#ff6b6b');return;}}else RACE.off=0;
  for(const e of RACE.rs){
    if(e.isP||e.fin!=null||e.dnf)continue;
    const c=e.c;
    if(!c||c.dead||c.sink||c.burnT>0||!cars.includes(c)||c.driver!=='ai'){e.dnf=true;if(c&&c.race){c.race=null;c.goal=null;}continue;}   // разбит, утонул, угнан — выбыл
    const pr=routeProj(rt,c.x,c.y,e.i);e.i=pr.i;e.s=pr.s;
    if(e.s>=rt.L-RACEC.finR){e.fin=RACE.time;if(RACE.firstFin==null)RACE.firstFin=RACE.time;c.race=null;c.goal=null;c.routeOk=false;continue;}
    const g=c.goal;if(!g||g.s<e.s+RACEC.cpEvery*.25)c.goal=raceGoalFor(e);
    const gap=e.s-pe.s,rb=RACEC.rub;                  // «резинка»
    c.race.k=c.race.base*(pe.fin!=null?1:gap>rb.lead?rb.leadK:gap<-rb.behind?rb.behindK:1);
  }
  if(pe.s>=rt.L-RACEC.finR){pe.fin=RACE.time;raceFinishP();return;}
  if(RACE.firstFin!=null&&RACE.time-RACE.firstFin>RACEC.afterT){raceEnd(t('race.late'),'#ff6b6b');return;}
  if(RACE.rs.every(e=>e.isP||e.dnf)&&RACE.rs.length>1&&!RACE.warned){RACE.warned=1;toast(t('race.all_out'),'#6dff8a',2.4);}
}
// пока гонки нет: метка у склада — остановился в круге на машине, и гонка принята
function raceIdle(){
  if(!raceFree()||stars()>0)return;
  const c=player.car;if(!raceCarOk(c))return;
  for(const d of raceAvail()){
    const e=raceEntryPt(d);if(Math.hypot(c.x-e.x,c.y-e.y)>RACEC.entryR)continue;
    if(Math.hypot(c.vx,c.vy)>RACEC.entryV){if(raceHintT<=0){raceHintT=6;toast(t('race.entry_hint'),'#ffd23a',2.4);}continue;}
    raceStart(d);return;}
}
// ---------- метки, HUD ----------
// STORY.marks (story.js): круг в мире, стрелка у края экрана и точка на миникарте; на большой карте — raceMarks() в ui/bigmap.js
function raceMarks(){
  const out=[];
  if(!RACE){if(raceFree()&&stars()===0)for(const d of raceAvail()){const e=raceEntryPt(d);out.push({x:e.x,y:e.y,col:'#ffd23a',label:t('race.entry_label'),place:true});}return out;}
  const{d,rt}=RACE;
  if(RACE.ph==='goto'){const p=routeAt(rt,d.startAt);out.push({x:p.x,y:p.y,col:'#4cc9f0',label:t('race.start')});}
  else if(RACE.ph==='go'){const p=routeAt(rt,rt.L-RACEC.finR);out.push({x:p.x,y:p.y,col:'#ff4d4d',label:t('race.finish')});}
  return out;
}
function drawRaceHud(){
  if(!RACE&&!RACEB)return;
  ctx.save();ctx.textAlign='left';
  if(RACE){
    const{d,rt}=RACE;let s='🏁 '+t(d.title),col='#ffd23a';
    if(RACE.ph==='goto'){const sp=routeAt(rt,d.startAt);s+=' · '+t('race.to_start',{n:Math.round(Math.hypot(sp.x-player.x,sp.y-player.y)/PXM)});}
    else if(RACE.ph==='go'){const pe=RACE.pe;s+=' · '+t('race.left',{n:Math.max(0,Math.round((rt.L-RACEC.finR-pe.s)/PXM))})+' · '+raceTime(RACE.time);
      if(RACE.off>0){s+=' · '+t('race.off_route',{n:Math.ceil(RACEC.offT-RACE.off)});col='#ff6b6b';}
      else if(RACE.foot>0){s+=' · '+t('race.get_back',{n:Math.ceil(RACEC.footT-RACE.foot)});col='#ff6b6b';}}
    ctx.font='900 15px system-ui';outlined(s,14,150,col,3);
    if(RACE.ph==='count'||RACE.ph==='go'){                              // таблица: места по ходу гонки
      ctx.font='bold 13px system-ui';let y=170;
      raceOrder().forEach((e,i)=>{outlined((i+1)+'. '+e.name+(e.fin!=null?' · '+raceTime(e.fin):e.dnf?' · '+t('race.out'):''),14,y,e.isP?'#ffd23a':'#e6e6e6',3);y+=17;});}
    if(RACE.ph==='count'){const n=Math.ceil(RACE.cd-.6);if(n>0){ctx.textAlign='center';ctx.font=`900 ${Math.min(120,VW/6)|0}px system-ui`;outlined(String(n),VW/2,VH*.36,'#fff',8);}}
  }
  if(RACEB){const k=Math.min(1,RACEB.t);ctx.globalAlpha=k;ctx.textAlign='center';ctx.font=`900 ${Math.min(72,VW/9)|0}px system-ui`;outlined(RACEB.text,VW/2,VH*.34,RACEB.col,7);}
  ctx.restore();
}
