// «Район 404» — банды «Черепа» и мафия.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// банды: fac — 'skull' («Черепа») или 'mafia'; механика общая, параметры и внешность свои
function mkGang(x,y,angry,fac='skull'){
  const G=FAC[fac].st,sh=FAC[fac].outfits;
  return Object.assign(mkPed(x,y),{gang:true,fac,gun:FAC[fac].gun,angry,hp:G.hp,shirt:sh[R()*sh.length|0],cd:G.react+R()*.9,aim:false,flash:0,det:0,da:0});}
function gangAlert(x,y,fac='skull'){                 // задели банду — злятся все СВОИ рядом, из их тачек выскакивают (чужая банда не вмешивается)
  const G=FAC[fac].st;
  for(const p of peds)if(p.gang&&(p.fac||'skull')===fac&&!p.dead&&Math.hypot(p.x-x,p.y-y)<G.alert){if(!p.angry)p.cd=G.react+R()*.6;p.angry=true;}
  for(const c of cars)if(c.gang&&(c.fac||'skull')===fac&&c.crew>0&&!c.dead&&Math.hypot(c.x-x,c.y-y)<G.alert)gangCarReact(c);
}
// на машину банды напали: едущая с двумя и больше внутри — гонится и стреляет из окна (updDriveBy), остальные высаживаются;
// побитая, горящая или уже зажатая — высаживаются все
function gangCarReact(c){
  const weak=c.burnT>0||c.hp<c.spec.hp*FAC[c.fac||'skull'].bailAt;
  if(!weak&&DRIVE_BY.on&&c.crew>=2&&c.driver==='ai'&&(c.hostile||Math.hypot(c.vx,c.vy)>=DRIVE_BY.minSp)){if(!c.hostile){c.hostile=true;c.routeOk=false;}}
  else vigBail(c);
}
function updGang(p,k){                               // злой бандит: как в патруле — подходит и стреляет; убежал далеко — остывает
  const G=FAC[p.fac||'skull'].st;
  p.flash=Math.max(0,p.flash-dt);p.cd-=dt;p.up=p.z>0||onFootBridge(p.x,p.y);
  const tx=player.car?player.car.x:player.x,ty=player.car?player.car.y:player.y,d=Math.hypot(tx-p.x,ty-p.y);
  if(state!=='play'||d>G.calm){p.angry=false;p.aim=false;p.e=-1;return;}
  if(retreatStep(p,k,G,'gang',tx,ty,d))return;
  if(d<G.range&&levelMate(p)&&rayClear(p.x,p.y,tx,ty)){   // игрок на другом уровне (платформа метро) — не стреляют, подходят
    if(!p.aim){p.aim=true;p.cd=Math.max(p.cd,G.react*.6);}
    p.a=Math.atan2(ty-p.y,tx-p.x);
    if(d>G.range*.7)copStep(p,tx,ty,.9,k);else if(d<70)copStep(p,2*p.x-tx,2*p.y-ty,1.2,k);
    if(p.cd<=0)npcShoot(p,tx,ty,G,'gang',.6);
  }else{p.aim=false;copStep(p,tx,ty,G.speed,k);}
}
// ---------- БОЕВОЙ ДУХ (factions.json › morale) ----------
// игрок кладёт своих рядом — после losses потерь каждая следующая даёт шанс retreat_chance отступить; тяжело ранен — одна такая проверка.
// «Черепа» и бандиты патруля ломаются быстрее, мафия держится дольше
const moraleOf=p=>p.bandit?VIG.morale:p.gang?FAC[p.fac||'skull'].morale:null;
function moraleLoss(dead){const M=moraleOf(dead);if(!M)return;
  for(const q of peds){if(q===dead||q.dead||!(dead.bandit?q.bandit:q.gang&&(q.fac||'skull')===(dead.fac||'skull')))continue;
    if(Math.hypot(q.x-dead.x,q.y-dead.y)>M.radius)continue;
    q.losses=(q.losses||0)+1;if(q.losses>=M.losses&&!(q.retreat>0)&&R()<M.chance)startRetreat(q,M);}
}
function startRetreat(p,M){p.retreat=M.time*(.8+R()*.4);p.aim=false;p.backT=0;p.det=0;}
// отступает: бежит от игрока, изредка оборачивается и стреляет через плечо. Отбежал — банда остывает, бандит патруля снова в бой.
// false — не отступает (обычный бой)
function retreatStep(p,k,S,by,tx,ty,d){
  const M=moraleOf(p);if(!M)return false;
  if(!(p.retreat>0)){if(!p.lowChk&&p.hp<S.hp*M.below){p.lowChk=true;if(R()<M.chance)startRetreat(p,M);}if(!(p.retreat>0))return false;}
  p.retreat-=dt;
  if(p.retreat<=0){p.aim=false;if(p.gang&&d>S.range*.8){p.angry=false;p.e=-1;return true;}return false;}
  if(p.backT>0){p.backT-=dt;p.a=Math.atan2(ty-p.y,tx-p.x);if(p.backT<=0)p.aim=false;return true;}   // обернулся и стоит, пока стреляет
  if(p.cd<=0&&d<S.range*.75&&levelMate(p)&&rayClear(p.x,p.y,tx,ty)){p.aim=true;p.a=Math.atan2(ty-p.y,tx-p.x);npcShoot(p,tx,ty,S,by,.8);p.cd=Math.max(p.cd,S.rate*2.5);p.backT=.35;return true;}
  p.aim=false;copStep(p,2*p.x-tx,2*p.y-ty,M.run,k);
  return true;
}
// банда на тротуаре — кучкой, сразу болтает (traffic.json › street_gangs, factions.json › street_group); e,s,side — место на пешеходном графе
function spawnStreetGang(x,y,fac,e,s,side){
  const G=FAC[fac].group,n=G.min+(R()*(G.max-G.min+1)|0),a0=R()*7,list=[];
  for(let i=0;i<n;i++){const a=a0+i*2*PI/n,qx=x+Math.cos(a)*9,qy=y+Math.sin(a)*9,ok=!solidCircle(qx,qy,5);
    const p=mkGang(ok?qx:x+(R()-.5)*4,ok?qy:y+(R()-.5)*4,false,fac);Object.assign(p,{e,s,side,dir:R()<.5?1:-1});p.a=a+PI;peds.push(p);list.push(p);}
  if(n>1)startChat(list,Infinity);
}
function updGangCars(){                              // побили тачку — выскакивают
  for(const c of cars)if(c.gang&&c.crew>0&&!c.dead&&(c.burnT>0||c.hp<c.spec.hp*FAC[c.fac||'skull'].bailAt))
    if(Math.hypot(c.x-player.x,c.y-player.y)<FAC[c.fac||'skull'].st.calm)gangAlert(c.x,c.y,c.fac);else{c.gang=false;c.crew=0;}
}
function spawnGangCar(fac='skull'){
  const c=spawnCar(800,1400,false,FAC[fac].car);if(!c)return;
  c.gang=true;c.fac=fac;c.pax=[];c.crew=Math.min(c.spec.seats,FAC[fac].crew.min+(R()<FAC[fac].crew.extra_chance));   // сколько в машине — factions.json › crew (мафия — по одному-двое)
}
function vigTargets(){
  if(!vig||vig.retry>0)return[];
  const T=[];for(const c of vig.cars)if(c.crew>0&&!c.dead&&cars.includes(c))T.push({x:c.x,y:c.y,car:true});
  for(const p of peds)if(p.bandit&&!p.dead)T.push({x:p.x,y:p.y,car:false});
  return T;
}
function vigEnd(msg,col){
  if(!vig)return;
  for(const c of vig.cars)if(c.crew>0){c.crew=0;c.bandit=false;}       // недобитые уезжают как обычный трафик
  for(const p of peds)if(p.bandit&&!p.dead){p.bandit=false;p.aim=false;p.e=-1;p.flee=6;p.fx=player.x;p.fy=player.y;}
  vig=null;if(msg){toast(msg,col||'#ccc',2.6);saveAuto('job');}
}
const vigDone=()=>vig&&vig.L>1?' · '+t('patrol.levels_done',{n:vig.L-1}):'';
function toggleVig(){                                // Tab / кнопка ПАТРУЛЬ
  if(state!=='play')return;
  if(vig){vigEnd(t('patrol.over')+vigDone(),'#ccc');return;}
  if(!isPatrolCar(player.car)){toast(t('patrol.only_police'),'#ccc',1.4);return;}
  vigHinted=player.car;                              // подсказку «Жми Tab» этой машине больше не показываем
  vig={L:1,retry:.8,cars:[],left:0,back:VIG.back};toast(t('patrol.started'),'#7fb4ff',2.2);
}
function updVig(){
  const c=player.car,inCop=isPatrolCar(c);
  if(!vig){if(inCop&&vigHinted!==c){vigHinted=c;if(!c.spec.heli)toast(t(isCoarse()?'patrol.hint_touch':'patrol.hint_keys'),'#7fb4ff',3);}
    if(!c)vigHinted=null;return;}
  if(vig.retry>0){                                   // между уровнями нужно сидеть в полицейской машине (или вертолёте)
    if(!inCop){vig.back-=dt;if(vig.back<=0)vigEnd(t('patrol.abandoned')+vigDone(),'#ff6b6b');return;}
    vig.back=VIG.back;vig.retry-=dt;if(vig.retry<=0)vigLevel(vig.L);return;}
  vig.t+=dt;
  for(const b of vig.cars){if(b.crew<=0||b.dead||!cars.includes(b))continue;
    const d=Math.hypot(b.x-player.x,b.y-player.y),sp=Math.hypot(b.vx,b.vy);
    b.slowT=d<260&&sp<.9?(b.slowT||0)+dt:0;          // зажали
    if(b.burnT>0||b.hp<b.spec.hp*.4||b.slowT>1.2||(!player.car&&d<170&&sp<2.5))vigBail(b);}
  let left=0;                                        // бандиты не пропадают, как бы далеко ни уехали — провал только по времени
  for(const b of vig.cars)if(b.crew>0&&!b.dead&&cars.includes(b))left+=b.crew;
  for(const p of peds)if(p.bandit&&!p.dead)left++;
  if(left<vig.left&&left>0)toast(t('patrol.bandit_down',{n:left}),'#9fe39f',1.8);
  vig.left=left;
  if(left===0){const rew=vigReward(vig.L);money+=rew;addFloat(player.x,player.y-20,'+$'+rew,'#6dff8a');
    toast(t('patrol.level_done',{level:vig.L,n:rew}),'#6dff8a',3.2);vig.retry=4;
    if(vig.L===VIG.perkL&&player.maxArmor<VIG.perkArmor){player.maxArmor=VIG.perkArmor;player.armor=player.maxArmor;vig.retry=8;   // награда — отдельной надписью после итогов уровня
      setTimeout(()=>{if(state==='play')toast(t('patrol.perk',{n:VIG.perkArmor}),'#6dff8a',4);},3200);}
    vig.L++;vig.cars=[];vig.back=VIG.back;return;}
  if(vig.t>vig.T)vigEnd(t('patrol.timeout')+vigDone(),'#ff6b6b');
}
// ---------- СТРЕЛЬБА ИЗ ОКНА (factions.json › drive_by) ----------
// В едущей машине банды (после нападения, c.hostile) и у бандитов патруля (c.bandit) пассажир — второй человек в машине — высовывается
// из своего (правого) окна и стреляет по игроку с любой стороны, в том числе поверх крыши.
// Стрелок c.gm — обычный бандит-«кукла» (в список людей не попадает): стреляет через npcShoot, рисуется поверх кузова (drawGunner)
const driveByCan=c=>DRIVE_BY.on&&!c.dead&&c.driver==='ai'&&c.crew>=2&&c.burnT<0&&state==='play'&&(c.gang?c.hostile:c.bandit&&DRIVE_BY.bandits);
function gunnerOf(c){
  if(c.gm)return c.gm;
  const g=c.gang?mkGang(c.x,c.y,true,c.fac||'skull'):Object.assign(mkPed(c.x,c.y),{bandit:true,gun:banditGun(vig?vig.L:1),shirt:SHIRT[R()*SHIRT.length|0],cd:VIG.react,aim:false,flash:0});
  g.cd=(c.gang?FAC[c.fac||'skull'].st:VIG).react;return c.gm=g;}
function updDriveBy(c){
  const D=DRIVE_BY;
  if(!driveByCan(c)){
    if(c.hostile&&c.gang&&!(state==='play'&&c.crew>=2&&!c.dead))c.hostile=false;
    if(c.gm){c.lean=Math.max(0,c.lean-dt/D.lean);if(c.lean<=0)c.gm=null;else placeGunner(c);}return;}
  const S=c.gang?FAC[c.fac||'skull'].st:VIG,T=player.car||player,tx=T.x,ty=T.y,d=Math.hypot(tx-c.x,ty-c.y),sp=Math.hypot(c.vx,c.vy);
  if(c.gang&&d>S.calm){c.hostile=false;c.routeOk=false;return;}   // игрок оторвался — банда остыла, едет как обычный трафик
  if(c.gang){c.slowT=d<D.hold*1.6&&sp<D.minSp*.5?(c.slowT||0)+dt:0;   // зажали (или сами встали у игрока) — выскакивают и стреляют пешком
    if(c.slowT>D.stuck){vigBail(c);return;}}
  const g=gunnerOf(c);g.flash=Math.max(0,g.flash-dt);g.cd-=dt;
  const ca=Math.cos(c.a),sa=Math.sin(c.a),dx=tx-c.x,dy=ty-c.y,ly=-dx*sa+dy*ca,
    ok=d<Math.min(D.range,S.range)&&d>30&&ly/d>Math.cos(D.arc)&&levelMate(g)&&rayClear(c.x,c.y,tx,ty);   // игрок в секторе от борта пассажира (на 180° — со всех сторон, и через крышу)
  if(c.lean===undefined){c.lean=0;c.gs=1;}                    // пассажир сидит справа и всегда высовывается в своё окно
  const want=ok?1:0;
  c.lean=clamp(c.lean+(want?1:-1)*dt/D.lean,0,1);
  placeGunner(c);                                              // угол — плавно к цели (резкий поворот и сдвиг ствола дёргали руку)
  const ta=Math.atan2(ty-g.y,tx-g.x),da=((ta-(g.a||0)+PI*3)%(PI*2))-PI;g.a=(g.a||0)+(c.lean<.1?da:da*Math.min(1,dt*14));g.aim=c.lean>.6;
  if(c.lean>=1&&want&&g.cd<=0){bulletSkip=c;npcShoot(g,tx,ty,S,c.gang?'gang':'bandit',.6);bulletSkip=null;g.cd*=D.slow;}   // свою машину пуля не задевает: стреляет и через крышу
}
function placeGunner(c){                                      // где стрелок: у окна своего борта, наполовину снаружи
  const g=c.gm,D=DRIVE_BY,ca=Math.cos(c.a),sa=Math.sin(c.a),w=c.spec.w,h=c.spec.h,
    lx=w*D.seat,ly=h/2-4+c.lean*5.5;   // справа, чуть впереди оси
  g.x=c.x+ca*lx-sa*ly;g.y=c.y+sa*lx+ca*ly;
}
