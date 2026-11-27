// «Район 404» — миссии пожарного (Tab в пожарной машине).
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ПОЖАРНЫЙ ----------
// Как в GTA: вызов — горят машины (на уровне L — FFJ.cars[L−1] штук рядом друг с другом). С уровня FFJ.victimsL из горящих машин
// выскакивают горящие люди и мечутся рядом — их тоже окатить струёй; с FFJ.movingL горящая машина может ехать — догнать и потушить.
// Тушишь струёй лафетного ствола (water.js): машину — пока не погаснет, человека — одной струёй. Время общее на уровень:
// не успел — машины взрываются, смена окончена. Взорвалась машина или погиб пострадавший — тоже провал.
// После уровня FFJ.perkL — награда: игрок не горит в огне (player.fireproof). Числа — data/jobs.json › firefighter.
let ffj=null,ffHinted=null;
const isFireTruck=c=>!!(c&&c.type===FFJ.vehicle&&!c.dead&&c.burnT<0);
const ffDone=()=>ffj&&ffj.L>1?' · '+t('firefighter.levels_done',{n:ffj.L-1}):'';
const ffCars=()=>ffj.cars.filter(c=>c.ffBurn);
const ffVictims=()=>ffj.peds.filter(p=>p.ffVictim);
function ffLevel(){
  const L=ffj.L,n=FFJ.cars[Math.min(L-1,FFJ.cars.length-1)];
  const at=spawnRoadPos(FFJ.spawn[0],FFJ.spawn[1])||spawnRoadPos(FFJ.spawn[0]*.5,FFJ.spawn[1]*1.6);
  if(!at){ffj.retry=1;return;}
  const list=[],peds_=[];
  for(let i=0;i<n;i++){
    const type=pickOne(FFJ.types),c=i===0?spawnCar(0,40,false,type,{x:at.x,y:at.y,away:0}):spawnCar(FFJ.spread*.3,FFJ.spread,false,type,{x:at.x,y:at.y,away:FFJ.spawn[0]*.4});
    if(!c)continue;
    const moving=L>=FFJ.movingL&&R()<FFJ.moving;
    c.ffBurn=true;c.routeOk=true;
    if(!moving){c.vx=c.vy=0;c.driver=null;c.pax=[];          // встала посреди дороги; кто был внутри — выскочил горящим
      if(L>=FFJ.victimsL){const k=Math.round(FFJ.victims[0]+R()*(FFJ.victims[1]-FFJ.victims[0]));
        for(let j=0;j<k;j++){const a=R()*2*PI,x=c.x+Math.cos(a)*(c.spec.w/2+10),y=c.y+Math.sin(a)*(c.spec.w/2+10);if(solidCircle(x,y,7))continue;
          const p=mkPed(x,y);Object.assign(p,{ffVictim:true,ax:c.x,ay:c.y,flee:1,fx:c.x,fy:c.y});peds.push(p);peds_.push(p);}}}
    list.push(c);
  }
  if(!list.length){ffj.retry=1;return;}
  const d=Math.hypot(at.x-player.x,at.y-player.y),T=FFJ.start+d*FFJ.perM+(list.length+peds_.length)*FFJ.perT;
  for(const c of list)c.burnT=T+.6;                   // не успел — взрываются
  for(const p of peds_){p.burn=T+1;p.burnBy=false;}
  Object.assign(ffj,{cars:list,peds:peds_,x:at.x,y:at.y,T,retry:0,total:list.length+peds_.length,left:list.length+peds_.length});
  toast(t('firefighter.level_start',{level:L,cars:t('firefighter.cars',{n:list.length})})+(peds_.length?' '+t('firefighter.with_victims',{n:peds_.length}):''),'#ffae5a',3.2);
}
function ffEnd(msg,col){
  if(!ffj)return;
  for(const c of ffj.cars)c.ffBurn=false;
  for(const p of ffj.peds)if(p.ffVictim){p.ffVictim=false;}   // недотушенные догорают сами
  ffj=null;if(msg){toast(msg,col||'#ccc',2.6);saveAuto('job');}
}
function ffFail(msg){ffEnd(msg+ffDone(),'#ff6b6b');}
function toggleFF(){                                 // Tab / кнопка ПОЖАРНЫЙ
  if(state!=='play')return;
  if(ffj){ffEnd(t('firefighter.over')+ffDone(),'#ccc');return;}
  if(!isFireTruck(player.car)){toast(t('firefighter.only_truck'),'#ccc',1.4);return;}
  ffHinted=player.car;
  ffj={L:1,car:player.car,retry:.8,back:FFJ.back,cars:[],peds:[],T:0,left:0,total:0};
  toast(t('firefighter.started'),'#ffae5a',2.2);
}
// пострадавший погиб (сбит, застрелен, сгорел): пациент парамедика или горящий из вызова пожарного — провал
function jobVictimDied(p){
  if(p.patient&&para&&para.wait.includes(p))paraFail(t('paramedic.patient_died'));
  if(p.ffVictim&&ffj&&ffj.peds.includes(p))ffFail(t('firefighter.victim_died'));
}
function updFF(){
  const c=player.car;
  if(!ffj){if(isFireTruck(c)&&ffHinted!==c){ffHinted=c;toast(t(isCoarse()?'firefighter.hint_touch':'firefighter.hint_keys'),'#ffae5a',3);}
    if(!c)ffHinted=null;return;}
  const F=ffj.car;
  if(F.dead||F.burnT>0||F.sink||!cars.includes(F)){ffFail(t('firefighter.car_lost'));return;}
  if(c!==F){ffj.back-=dt;if(ffj.back<=0)ffFail(t('firefighter.abandoned'));}else ffj.back=FFJ.back;
  if(ffj.retry>0){if(c===F){ffj.retry-=dt;if(ffj.retry<=0)ffLevel();}return;}
  ffj.T-=dt;
  for(const b of ffj.cars){if(!b.ffBurn)continue;
    if(b.dead||!cars.includes(b)){ffFail(t('firefighter.car_exploded'));return;}
    if(b.burnT<0){b.ffBurn=false;b.vx*=.3;b.vy*=.3;}}                 // потушили; ехавшая — тормозит
  for(const p of ffj.peds){if(!p.ffVictim)continue;
    if(!(p.burn>0)){p.ffVictim=false;p.flee=2;p.fx=F.x;p.fy=F.y;continue;}   // окатили — спасён, отбегает от машины
    if(Math.hypot(p.x-p.ax,p.y-p.ay)>70){p.flee=1;p.fx=2*p.x-p.ax;p.fy=2*p.y-p.ay;}}   // мечется у своей машины, далеко не убегает
  const left=ffCars().length+ffVictims().length;
  if(left<ffj.left&&left>0)toast(t('firefighter.put_out',{n:left}),'#9ecbff',1.6);
  ffj.left=left;
  if(left===0){const rew=levelReward(ffj.L);money+=rew;addFloat(F.x,F.y-20,'+$'+rew,'#6dff8a');
    toast(t('firefighter.level_done',{level:ffj.L,n:rew}),'#6dff8a',3.2);
    ffj.retry=3.5;
    if(ffj.L===FFJ.perkL&&!player.fireproof){player.fireproof=true;player.burn=0;ffj.retry=8;   // награда — отдельной надписью после итогов уровня
      setTimeout(()=>{if(state==='play')toast(t('firefighter.perk'),'#6dff8a',4);},3200);}
    ffj.L++;ffj.cars=[];ffj.peds=[];return;}
  if(ffj.T<=0)ffFail(t('firefighter.timeout'));
}
function ffTargets(){
  if(!ffj||ffj.retry>0)return[];
  const T=[];
  for(const c of ffCars())if(!c.dead)T.push({x:c.x,y:c.y,col:'#ff8a1a',car:true,label:t('firefighter.fire_marker'),pin:t('firefighter.fire_pin')});
  for(const p of ffVictims())T.push({x:p.x,y:p.y,col:'#ffd23a',car:false,label:'',pin:t('firefighter.victim_pin')});
  return T;
}
function ffHud(){
  let s=t('firefighter.hud',{n:ffj.L}),col='#ffae5a';
  if(ffj.retry>0)s+=' · '+(player.car===ffj.car?t('firefighter.waiting'):t('firefighter.return',{n:Math.ceil(ffj.back)}));
  else{s+=' · '+t('firefighter.status',{n:ffj.left})+' · '+fmtTime(ffj.T);if(ffj.T<15&&(time*4|0)%2)col='#ff6b6b';
    if(player.car!==ffj.car)s+=' · '+t('firefighter.return',{n:Math.ceil(ffj.back)});}
  if(player.car!==ffj.car&&(time*4|0)%2)col='#ff6b6b';
  return[s,col];
}
function ffHint(){
  if(ffj)return player.car!==ffj.car?'ff_return':ffj.retry>0?'ff_wait':ffVictims().length&&!ffCars().length?'ff_victims':'ff_spray';
  return isFireTruck(player.car)&&!taxi&&!vig?(isCoarse()?'ff_touch':'ff_keys'):'';
}
// над горящими — оранжевый указатель (после света: виден и ночью)
function drawFFPointers(){
  for(const g of ffTargets()){const y=g.y-(g.car?32:22)+Math.sin(time*6)*3;
    ctx.fillStyle=g.col;ctx.strokeStyle='#000';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(g.x,y+9);ctx.lineTo(g.x-7,y-3);ctx.lineTo(g.x+7,y-3);ctx.closePath();ctx.fill();ctx.stroke();}
}
// общее для подработок: Tab / кнопка, текст кнопки, есть ли сейчас смена
const jobActive=()=>!!(para||ffj||burg);
function toggleJob(){if(burg||isBurgVan(player.car)&&!para&&!ffj)return toggleBurg();if(para||isAmbulance(player.car)&&!ffj)return togglePara();return toggleFF();}
function jobButton(){                                  // что написать на кнопке: null — кнопку не показывать
  if(burg)return t('buttons.stop')+'\n'+t('buttons.burglar');
  if(para)return t('buttons.stop')+'\n'+t('buttons.paramedic');
  if(ffj)return t('buttons.stop')+'\n'+t('buttons.firefighter');
  if(isBurgVan(player.car))return t('buttons.burglar');
  if(isAmbulance(player.car))return t('buttons.paramedic');
  if(isFireTruck(player.car))return t('buttons.firefighter');
  return null;
}
