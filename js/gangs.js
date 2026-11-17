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
  for(const c of cars)if(c.gang&&(c.fac||'skull')===fac&&c.crew>0&&!c.dead&&Math.hypot(c.x-x,c.y-y)<G.alert)vigBail(c);
}
function updGang(p,k){                               // злой бандит: как в патруле — подходит и стреляет; убежал далеко — остывает
  const G=FAC[p.fac||'skull'].st;
  p.flash=Math.max(0,p.flash-dt);p.cd-=dt;p.up=p.z>0||onFootBridge(p.x,p.y);
  const tx=player.car?player.car.x:player.x,ty=player.car?player.car.y:player.y,d=Math.hypot(tx-p.x,ty-p.y);
  if(state!=='play'||d>G.calm){p.angry=false;p.aim=false;p.e=-1;return;}
  if(d<G.range&&rayClear(p.x,p.y,tx,ty)){
    if(!p.aim){p.aim=true;p.cd=Math.max(p.cd,G.react*.6);}
    p.a=Math.atan2(ty-p.y,tx-p.x);
    if(d>G.range*.7)copStep(p,tx,ty,.9,k);else if(d<70)copStep(p,2*p.x-tx,2*p.y-ty,1.2,k);
    if(p.cd<=0)npcShoot(p,tx,ty,G,'gang',.6);
  }else{p.aim=false;copStep(p,tx,ty,G.speed,k);}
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
  vig=null;if(msg)toast(msg,col||'#ccc',2.6);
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
