// «Район 404» — полицейский патруль (Tab).
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ПАТРУЛЬ (vigilante) ----------
// в полицейской машине или вертолёте Tab / кнопка ПАТРУЛЬ (смена зарегистрирована в конце файла — registerShift): бандиты удирают на тачке. Тарань — когда машина побита или зажата, они выскакивают
// и отстреливаются; можно и взорвать тачку вместе с ними. Уровень L — L бандитов (по 3 на машину), награда 25·L·(L+1):
// 50, 150, 300, 500, 750… — прирост за уровень растёт на 50. Провал — только если вышло время.
let vig=null,vigHinted=null;
const vigReward=levelReward;
const isPatrolCar=c=>!!(c&&(c.police||c.spec.heli&&!c.spec.jet)&&!c.dead&&c.burnT<0);   // патрулировать можно на полицейской машине и на вертолёте
const nBand=n=>t('patrol.bandits',{n});
function vigLevel(L){
  const nCars=Math.min(VIG.maxCars,Math.ceil(L/VIG.crew)),list=[];
  for(let i=0;i<nCars;i++){
    const want=Math.floor(L/nCars)+(i<L%nCars?1:0),fits=VIG.vehicles.filter(v=>SPECS[v].seats>=want),type=pickOne(fits.length?fits:VIG.vehicles);   // машина, куда все влезут
    const c=spawnCar(500,900,false,type)||spawnCar(350,1500,false,type);if(!c)continue;
    Object.assign(c,{bandit:true,vigMark:true,routeOk:false});   // vigMark остаётся и после того, как бандиты выскочили (jet.js: их машины не в счёт)
    carFill(c,Array.from({length:Math.min(want,c.spec.seats)},()=>banditPerson(L)));c.vx*=1.8;c.vy*=1.8;list.push(c);
  }
  if(!list.length){vig.retry=1;return;}
  const total=list.reduce((s,c)=>s+carArmed(c),0);
  Object.assign(vig,{cars:list,left:total,t:0,T:Math.min(300,90+20*L),retry:0});
  toast(list.length>1?t('patrol.level_start_cars',{level:L,bandits:nBand(total),cars:t('patrol.cars',{n:list.length})}):t('patrol.level_start',{level:L,bandits:nBand(total)}),'#ff8a8a',3);
}
// бандит или член банды оказался вне машины — не убегает, а лезет в бой; false — это не он
function outArmed(p){
  if(!p||!(p.gang||p.bandit))return false;
  Object.assign(p,{angry:!!p.gang,cd:(p.gang?FAC[p.fac||'skull'].st:VIG).react+R()*.9,flash:0,det:0,da:0});
  return true;
}
function vigBail(b){                                 // бандиты (патруль) или банда выскакивают из машины
  if(JACK&&JACK.c===b&&!(b.burnT>0))return;          // игрок уже лезет за руль — он сам выкидывает водителя (player.js)
  const gang=b.gang,fac=b.fac||'skull';
  const seats=b.people.map((p,i)=>p&&(p.gang||p.bandit)?i:-1).filter(i=>i>=0);
  b.bandit=false;b.gang=false;b.hostile=false;b.gm=null;b.routeOk=false;if(b.driver==='ai')b.driver=null;   // игрока за рулём не трогаем
  if(b.burnT>0)b.coast=true;else{b.vx*=.4;b.vy*=.4;}   // горящая катится дальше по инерции без ручника (update.js), остальные притормаживают
  seats.forEach(si=>{let[x,y]=exitSpot(b,si,10);if(solidCircle(x,y,6)){x=b.x;y=b.y;}   // каждый в свою дверь
    const p=carOut(b,si,x,y);outArmed(p);
    p.a=Math.atan2(player.y-y,player.x-x);});
  if(gang)toast(t('gang_bail.'+fac),FAC[fac].col,1.8);
  else if(vig)toast(t('patrol.bandits_bail'),'#ff8a3a',1.8);
}
function updBandit(p,k){                             // пеший бандит: идёт на игрока и стреляет, близко не лезет
  p.flash=Math.max(0,p.flash-dt);p.cd-=dt;p.up=p.z>0||onFootBridge(p.x,p.y);
  if(state!=='play'){p.aim=false;return;}
  const tx=player.car?player.car.x:player.x,ty=player.car?player.car.y:player.y,d=Math.hypot(tx-p.x,ty-p.y);
  if(retreatStep(p,k,VIG,'bandit',tx,ty,d))return;   // перебили своих — может отступить (gangs.js)
  if(d<VIG.range&&levelMate(p)&&rayClear(p.x,p.y,tx,ty)){
    if(!p.aim){p.aim=true;p.cd=Math.max(p.cd,VIG.react*.6);}
    p.a=Math.atan2(ty-p.y,tx-p.x);
    if(d>VIG.range*.7)copStep(p,tx,ty,.9,k);else if(d<70)copStep(p,2*p.x-tx,2*p.y-ty,1.2,k);
    if(p.cd<=0)npcShoot(p,tx,ty,VIG,'bandit',.6);
  }else{p.aim=false;copStep(p,tx,ty,VIG.speed,k);}
}

// ---------- смена в реестре (js/missions/registry.js): Tab, цели, ход смены, награды ----------
function vigTargets(){
  if(!vig||vig.retry>0)return[];
  const T=[];for(const c of vig.cars)if(carArmed(c)&&!c.dead&&cars.includes(c))T.push({x:c.x,y:c.y,car:true,col:'#ff3a3a'});
  for(const p of peds)if(p.bandit&&!p.dead)T.push({x:p.x,y:p.y,car:false,col:'#ff3a3a'});
  return T;
}
function vigEnd(msg,col){
  if(!vig)return;
  for(const c of vig.cars)if(c.bandit){c.bandit=false;for(const p of carPeople(c))p.bandit=false;}       // недобитые уезжают как обычный трафик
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
  const c=drivenCar(),inCop=isPatrolCar(c);
  if(vig&&inCop)vig.car=c;
  if(!vig){if(inCop&&vigHinted!==c){vigHinted=c;if(!c.spec.heli)toast(t(isCoarse()?'patrol.hint_touch':'patrol.hint_keys'),'#7fb4ff',3);}
    if(!c)vigHinted=null;return;}
  if(vig.retry>0){                                   // между уровнями нужно сидеть в полицейской машине (или вертолёте)
    if(!inCop){vig.back-=dt;if(vig.back<=0)vigEnd(t('patrol.abandoned')+vigDone(),'#ff6b6b');return;}
    vig.back=VIG.back;vig.retry-=dt;if(vig.retry<=0)vigLevel(vig.L);return;}
  vig.t+=dt;
  for(const b of vig.cars){if(!carArmed(b)||b.dead||!cars.includes(b))continue;
    const d=Math.hypot(b.x-player.x,b.y-player.y),sp=Math.hypot(b.vx,b.vy);
    b.slowT=d<260&&sp<.9?(b.slowT||0)+dt:0;          // зажали
    if(b.burnT>0||b.hp<b.spec.hp*.4||b.slowT>1.2||(!player.car&&d<170&&sp<2.5))vigBail(b);}
  let left=0;                                        // бандиты не пропадают, как бы далеко ни уехали — провал только по времени
  for(const b of vig.cars)if(!b.dead&&cars.includes(b))left+=carArmed(b);
  for(const p of peds)if(p.bandit&&!p.dead)left++;
  if(left<vig.left&&left>0)toast(t('patrol.bandit_down',{n:left}),'#9fe39f',1.8);
  vig.left=left;
  if(left===0){const rew=vigReward(vig.L);money+=rew;addFloat(player.x,player.y-20,'+$'+rew,'#6dff8a');
    toast(t('patrol.level_done',{level:vig.L,n:rew}),'#6dff8a',3.2);
    vig.retry=shiftLevelDone('patrol',vig.L)?8:4;   // награда уровня — data/jobs.json › rewards (js/missions/registry.js)
    vig.L++;vig.cars=[];vig.back=VIG.back;return;}
  if(vig.t>vig.T)vigEnd(t('patrol.timeout')+vigDone(),'#ff6b6b');
}

// строка состояния (HUD слева сверху)
function vigHud(){
  let s=t('patrol.hud',{n:vig.L}),col='#7fb4ff';
  if(vig.retry>0)s+=' · '+(isPatrolCar(player.car)?t('patrol.waiting'):t('patrol.return',{n:Math.ceil(vig.back)}));
  else{const l=Math.max(0,vig.T-vig.t);s+=' · '+nBand(vig.left)+' · '+(l/60|0)+':'+String(l%60|0).padStart(2,'0');if(l<15&&(time*4|0)%2)col='#ff6b6b';}
  if(vig.retry>0&&!isPatrolCar(player.car)&&(time*4|0)%2)col='#ff6b6b';
  return[s,col];
}
function vigHint(){
  if(vig)return vig.retry>0?(isPatrolCar(player.car)?'patrol_wait':'patrol_return'):heliCar()?'patrol_heli':'patrol_ram';
  return isPatrolCar(player.car)?(isCoarse()?'patrol_touch':'patrol_keys'):'';
}
// красный указатель над бандитами (после света: виден и ночью)
function drawVigPointers(){
  for(const tv of vigTargets()){const y=tv.y-(tv.car?30:22)+Math.sin(time*6)*3;
    ctx.fillStyle=tv.col;ctx.strokeStyle='#000';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(tv.x,y+9);ctx.lineTo(tv.x-7,y-3);ctx.lineTo(tv.x+7,y-3);ctx.closePath();ctx.fill();ctx.stroke();}
}
registerShift({id:'patrol',car:isPatrolCar,color:'rgba(40,80,190,.65)',
  active:()=>!!vig,toggle:toggleVig,stop:vigEnd,tick:updVig,hud:vigHud,label:()=>t('buttons.patrol'),
  hint:vigHint,targets:vigTargets,pointers:drawVigPointers,
  mapPins:()=>vigTargets().map(v=>({x:v.x,y:v.y,kind:'enemy'})),
  returnCar:()=>vig.retry>0&&!isPatrolCar(player.car)?vig.car:null});   // во время уровня пешком воевать можно
