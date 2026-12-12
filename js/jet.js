// «Район 404» — истребители (прототип — МиГ-29): налёт при розыске, охота за вертолётом игрока, ракеты, звук, рисование.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ИСТРЕБИТЕЛИ ----------
// В обычной игре игрок самолёт не получает: ИИ-самолёты налёта (c.jetAI) в кабину не сесть (player.js). Управлять можно только тем, что создан
// из консоли разработчика (devSpawn → devPlane, ниже «САМОЛЁТ ИГРОКА»). ИИ-самолёт нужен для одного: игрок на вертолёте в воздухе довёл розыск до
// law.json › air_strike › min_stars (6★) и набрал разрушений (air_strike › havoc: убитые и уничтоженные машины от пушки и ракет вертолёта, кроме преступников патруля и их машин) — в небе над ним появляется звено (squad) и пытается сбить вертолёт.
//  • Самолёт всегда на полной высоте (c.alt=1): heliAir — он ни с чем не сталкивается, снаряды и взрывы его не берут, и он
//    всегда пролетает НАД вертолётом. Рисуется поверх домов вместе с вертолётами (drawHelisAloft в heli.js).
//  • ИИ (jetStep): заходит на вертолёт на форсаже; пролетев над ним (цель позади), не разворачивается тут же, а уходит по прямой
//    и делает широкий вираж (радиус — скорость / handling.turn) на новый заход. С учётом дальности и конуса пускает ракеты.
//  • Ракеты самонаводящиеся, но поворачивают плавно: хороший манёвр вертолёта их уводит. Попала (ближе hit_radius_m к вертолёту) —
//    вертолёт получает урон (damage). На землю и по прочим машинам они не действуют: цель одна — вертолёт игрока.
//  • Игрок сел или розыск снят — через leave_after_s звено уходит по прямой и исчезает за despawn_distance_m. Пока в воздухе нет
//    игрока на вертолёте, новых налётов нет; пауза между налётами — cooldown_s.
// Числа — data/vehicles.json › jet (машина), data/law.json › air_strike (когда и сколько). В режиме разработчика — кнопка «Истребители».
const JET_GUN={x:50,y:-9};                          // пушка в наплыве левого крыла: оттуда вылетают снаряды (только у самолёта игрока)
const JET_PYL={x:-6,y:25};                          // подвески ракет под крыльями (px от центра вдоль самолёта и вбок)
let jetMsl=[],jetHv=0,jetHvWarn=false,jetCool=0,jetWarnT=0;
const jetLocal=(c,px,py)=>{const sc=1+c.spec.jet.grow,ca=Math.cos(c.a),sa=Math.sin(c.a);return{x:c.x+ca*px*sc-sa*py*sc,y:c.y+sa*px*sc+ca*py*sc};};
// цель — вертолёт игрока, пока он в воздухе
const jetKmh=v=>v*60/(PXM/WS)*3.6;                 // px/кадр → км/ч по спидометру этой карты (как в hud.js)
const jetCar=()=>{const c=heliCar();return c&&c.spec.jet?c:null;};
const jetZoom=c=>1-(.4+.3*Math.min(1,Math.hypot(c.vx,c.vy)/c.spec.max))*(c.alt||0);   // камера у самолёта игрока: с высотой и скоростью дальше
const jetTarget=()=>{const c=heliCar();return c&&heliAir(c)?c:null;};
const jetHunting=c=>{const tg=jetTarget();return tg&&(stars()>=AIRS.stars||c.dev)?tg:null;};

// ---------- ИИ ----------
function jetInit(c){
  c.jetAI=true;c.alt=1;c.rpm=1;c.driver=null;c.spd=c.spec.jet.cruise;c.ammo=c.spec.jet.msl.ammo;c.mT=0;c.rl=0;c.pass=false;c.noT=0;c.ab=0;c.bank=0;c.st=0;
  c.vx=Math.cos(c.a)*c.spd;c.vy=Math.sin(c.a)*c.spd;
}
function jetStep(c,k,thr,st){
  if(!c.jetAI){jetPhysics(c,thr||0,st||0,k);return;}   // самолёт игрока (создан из консоли) — своя физика ниже
  const J=c.spec.jet,M=J.msl;
  if(c.dead){c.alt=Math.max(0,c.alt-dt*.8);c.x+=c.vx*k;c.y+=c.vy*k;return;}
  c.alt=1;c.rpm=1;c.flash=0;
  const tg=jetHunting(c);
  if(tg){c.noT=0;c.leaving=false;}else{c.noT+=dt;if(c.noT>=AIRS.leave)c.leaving=true;}
  let steer=0,fast=false;
  const dxp=tg?tg.x-c.x:0,dyp=tg?tg.y-c.y:0,d=Math.hypot(dxp,dyp);
  if(c.leaving){steer=clamp(angDiff(Math.atan2(c.y-player.y,c.x-player.x),c.a)*3,-1,1);   // прочь от игрока
    if(Math.hypot(c.x-player.x,c.y-player.y)>AIRS.gone)c.gone=true;}
  else if(tg){
    const e=angDiff(Math.atan2(dyp,dxp),c.a);
    if(c.pass){if(d>1000||Math.abs(e)<.5)c.pass=false;}                          // пролетел над целью — идёт по прямой, пока не отойдёт
    else if(d<520&&Math.abs(e)>1.3)c.pass=true;
    steer=c.pass?0:clamp(e*3,-1,1);
    fast=!c.pass&&Math.abs(e)<.7&&d>350;                                          // на заходе — форсаж
    // пуск: цель впереди в конусе, в пределах дальности
    c.mT-=dt;if(c.ammo<=0){c.rl-=dt;if(c.rl<=0)c.ammo=M.ammo;}
    if(c.ammo>0&&c.mT<=0&&d<=M.range&&d>=M.minRange&&Math.abs(e)<M.cone)jetLaunch(c,tg);
  }
  // край карты: возвращаемся к середине
  if(c.x<400||c.y<400||c.x>W-400||c.y>W-400)steer=clamp(angDiff(Math.atan2(W/2-c.y,W/2-c.x),c.a)*3,-1,1);
  c.st+=(steer-c.st)*Math.min(1,c.spec.steer*k);
  c.a+=c.st*c.spec.turn*k;
  c.bank+=(c.st-c.bank)*Math.min(1,dt*4);                                         // корпус кренится на вираже
  c.spd+=((fast?J.burst:J.cruise)-c.spd)*Math.min(1,dt/J.ramp);
  c.ab+=((fast?1:.15)-c.ab)*Math.min(1,dt*3);                                     // форсаж для рисунка и звука
  c.vx=Math.cos(c.a)*c.spd;c.vy=Math.sin(c.a)*c.spd;
  c.x+=c.vx*k;c.y+=c.vy*k;
  // белый след крыльев
  if(R()<.5*k){const sc=1+J.grow,ca=Math.cos(c.a),sa=Math.sin(c.a);for(const sd of[-1,1])puff(c.x+ca*-16*sc-sa*sd*52*sc,c.y+sa*-16*sc+ca*sd*52*sc,'#eef3f6',1,.2,1.5,3.5);}
}

// ---------- САМОЛЁТ ИГРОКА (только из консоли разработчика) ----------
// В обычной игре игрок самолёт не получает; созданный из консоли (devSpawn → devPlane) он управляется так: разбег по земле
// (W — тяга, S — тормоз), на takeoff_kmh нос поднимается сам, в воздухе не медленнее stall_kmh, W — форсаж, F — заход на посадку
// и обратно (второй круг), пробег, у остановки F — выйти. Пушка и ракеты — общий с вертолётом код (heli.js, блок spec.heli).
// земля под самолётом
// нельзя ничего, кроме земли и асфальта (дом, вода, стена, эстакада метро, край карты — нельзя): нос, хвост, центр и концы крыльев
function jetBad(c,x,y,a){
  const ca=Math.cos(a),sa=Math.sin(a),hw=c.spec.w/2*.92,hh=c.spec.h/2*.6;
  for(const[u,v]of[[1,0],[-.8,0],[0,0],[.2,1],[.2,-1],[-.3,.6],[-.3,-.6]]){const lx=u*hw,ly=v*hh,px=x+ca*lx-sa*ly,py=y+sa*lx+ca*ly,m=maskAt(px,py);
    if(m!==0&&m!==4||!inBound(px,py)||heliMetroGap(px,py)<0)return true;}
  return false;
}
// сколько свободно впереди от точки (x,y) вдоль курса a: шагом 20 px, по оси и под концами крыльев; до max
function jetRun(sp,x,y,a,max){
  const ca=Math.cos(a),sa=Math.sin(a);let n=0;
  for(let d=sp.w/2;d<=max;d+=20){
    for(const v of[-34,0,34]){const px=x+ca*d-sa*v,py=y+sa*d+ca*v,m=maskAt(px,py);if(m!==0&&m!==4||!inBound(px,py)||heliMetroGap(px,py)<0)return n;}
    n=d;}
  return n;
}
// заход на посадку: хватит ли впереди земли на снижение и пробег (грубо: снижение — полсекунды до касания, пробег — v²/2·тормоз)
function jetStripAhead(c){
  const J=c.spec.jet,H=c.spec.heli,v=Math.max(Math.hypot(c.vx,c.vy),J.land),ca=Math.cos(c.a),sa=Math.sin(c.a);
  const d0=Math.max(0,v*60*H.descend*.5-c.alt*0),d1=d0+J.land*J.land/(2*c.spec.brake)+c.spec.w;
  for(let d=d0;d<=d1;d+=25)if(jetBad(c,c.x+ca*d,c.y+sa*d,c.a))return false;
  return true;
}
// F за штурвалом: в воздухе — заход на посадку / уход на второй круг (true); на земле — false, выходим как из машины
function jetKey(c){
  if((c.alt||0)<=0)return false;
  c.landing=!c.landing;
  if(!c.landing)toast(t('toast.jet_goaround'),'#9ecbff',1.6);
  else toast(t(jetStripAhead(c)?'toast.jet_landing':'toast.jet_no_strip'),jetStripAhead(c)?'#9ecbff':'#ffb27a',2.4);
  return true;
}

// ---------- ФИЗИКА ----------
function jetPhysics(c,thr,steer,k){
  const H=c.spec.heli,J=c.spec.jet,s=c.spec,pilot=c===drivenCar()&&state==='play'&&!c.dead;
  c.alt=c.alt||0;c.rpm=c.rpm||0;c.ab=c.ab||0;
  if(pilot&&!c.flown&&!(c.frozen>0)){c.flown=true;c.landing=false;toast(t('toast.jet_controls'),'#ffd23a',4.5);if(c.rpm<.05)sfxJetStart();}
  if(!pilot)c.flown=false;
  // двигатели: запускаются, пока игрок внутри; после выхода — глохнут
  const run=pilot&&!(c.frozen>0);
  c.rpm=run?Math.min(1,c.rpm+dt/H.spoolUp):Math.max(0,c.rpm-dt/H.spoolDown);
  const ready=c.rpm>=.9&&run;
  const ca=Math.cos(c.a),sa=Math.sin(c.a);
  let fw=Math.max(0,c.vx*ca+c.vy*sa);                    // скорость вдоль курса: боковой снос на колёсах и в воздухе гасится сразу
  const grounded=c.alt<=0,airborne=c.alt>0;
  // тяга и тормоза
  if(c.dead){fw*=Math.pow(grounded?.96:.995,k);}
  else if(ready){
    if(thr>0)fw+=s.acc*thr*(airborne?J.burn:1)*k;
    else if(thr<0)fw-=(airborne?s.acc*1.6:s.brake)*(-thr)*k;
    else if(airborne&&!c.landing)fw+=(J.cruise-fw)*.012*k;       // без газа — к крейсерской
    else if(grounded)fw-=s.brake*.3*k;                            // на земле без газа — лёгкое торможение (щитки, парашют): пробег не бесконечный
    if(c.landing)fw-=Math.max(0,fw-J.land)*.025*k;                // заход: гасим до посадочной
  }else if(grounded)fw*=Math.pow(.9,k);                           // двигатели не запущены (или брошен) — катится и встаёт
  if(grounded)fw*=Math.pow(s.coast,k);                            // сопротивление качения
  fw=clamp(fw,0,s.max);
  if(airborne&&!c.dead)fw=Math.max(fw,c.landing?J.land*.9:J.stall);   // ниже не замедлиться: в воздухе не висит
  // высота
  if(c.dead){c.alt=Math.max(0,c.alt-dt*.8);}
  else if(c.landing){
    c.alt=Math.max(0,c.alt-dt/H.descend);
    if(c.alt<=0){c.landing=false;sfxJetTouch(fw);}                // коснулся: дальше обычный пробег
  }else if(grounded){
    if(ready&&thr>0&&fw>=J.takeoff){c.alt=dt/H.climb;sfxJetLift();}        // скорость отрыва — нос вверх
  }else c.alt=Math.min(1,c.alt+dt/H.climb);
  // руль: на земле — от скорости (носовое колесо), в воздухе — на большой скорости вираж шире
  // нос за курсором — только пока ведёшь мышь: двинул мышью — включилось, нажал A/D или стрелку — выключилось (иначе после отпускания
  // клавиши самолёт сам доворачивал бы к курсору, и поворот «залипал»)
  if(c.mpx!==undefined&&(c.mpx!==CMD.mx||c.mpy!==CMD.my))c.mouseSteer=true;   // курсор сдвинулся
  c.mpx=CMD.mx;c.mpy=CMD.my;if(steer)c.mouseSteer=false;
  if(pilot&&CMD.mouse&&c.mouseSteer&&!steer){
    const{wx,wy}=CMD,d=angDiff(Math.atan2(wy-c.y,wx-c.x),c.a);
    if(Math.hypot(wx-c.x,wy-c.y)>60)steer=clamp(d*2.5,-1,1);}
  if(!pilot||c.dead)steer=0;
  c.st=(c.st||0)+(steer-(c.st||0))*Math.min(1,s.steer*k);
  const eff=airborne?.55+.45*(1-fw/s.max):Math.min(1,fw/(J.takeoff*.35))*.8;
  c.a+=c.st*s.turn*eff*k;
  c.bank=(c.bank||0)+((airborne?c.st*eff/.8:0)-(c.bank||0))*Math.min(1,dt*4);   // корпус кренится на вираже
  c.ab+=(((ready&&thr>0)?1:0)-c.ab)*Math.min(1,dt*3);                            // форсаж для рисунка и звука
  const ca2=Math.cos(c.a),sa2=Math.sin(c.a);
  c.vx=ca2*fw;c.vy=sa2*fw;
  // движение: у земли бьётся обо всё, выше lift_off летит над домами и водой
  const nx=c.x+c.vx*k,ny=c.y+c.vy*k;
  if(!heliAir(c)&&fw>.05&&jetBad(c,nx,ny,c.a)){
    const hit=fw;c.vx=c.vy=0;
    if(!c.dead){damageCar(c,hit*J.crash,c===player.car,'collision');
      puff(nx,ny,'#ffd27a',6,4,.4,3);puff(nx,ny,'#555',4,2,.9,6);shake=Math.min(14,hit*1.4);carCrashSfx(c,nx,ny,hit);}
  }else{c.x=clamp(nx,20,W-20);c.y=clamp(ny,20,W-20);}
  // белый след крыльев на скорости и высоте
  if(heliAir(c)&&c.alt>.6&&fw>J.cruise*1.05&&R()<.55*k&&!c.dead){
    const L=heliScale(c);for(const sd of[-1,1]){const px=c.x+ca2*-16*L-sa2*sd*52*L,py=c.y+sa2*-16*L+ca2*sd*52*L;puff(px,py,'#eef3f6',1,.2,1.5,3.5);}}
  c.flash=Math.max(0,(c.flash||0)-dt);
}

// на полосе нет твёрдых объектов карты (стойки, ограды: деревья и фонари самолёт сносит, но стойка остановит) — вдоль оси и под крыльями
function jetRunObjFree(x,y,a,len){
  if(!OBJ_HOOK.solid)return true;const ca=Math.cos(a),sa=Math.sin(a);
  for(let d=60;d<=len;d+=30)for(const v of[-40,0,40])if(OBJ_HOOK.solid(x+ca*d-sa*v,y+sa*d+ca*v))return false;
  return true;
}
// dev: ближайшая полоса земли и асфальта нужной длины (разбег + набор высоты) вокруг (x,y): кольцами наружу, 8 курсов
function jetFindStrip(sp,x,y){
  const need=sp.jet.strip,g={spec:sp};
  for(let r=0;r<=2400;r+=120){const n=r?Math.max(6,Math.round(r/100)):1;
    for(let i=0;i<n;i++){const an=i/n*2*PI,px=x+Math.cos(an)*r,py=y+Math.sin(an)*r;
      for(let q=0;q<8;q++){const a=q*PI/4;if(jetRun(sp,px,py,a,need)>=need&&heliSpotOk(g,px,py,a,false)&&jetRunObjFree(px,py,a,need))return{x:px,y:py,a};}}}
  return null;
}
// стоянка на территории первой военной части: место и курс, при которых впереди свободная полоса на strip_m (из подходящих — с самой
// длинной, при равных — поближе к середине части); ищется один раз. В городе длинной свободной полосы обычно нет — консоль ставит самолёт сюда
let jetPadSpot;
function jetPad(){
  if(jetPadSpot!==undefined)return jetPadSpot;
  jetPadSpot=null;const id=Object.keys(SPECS).find(k=>SPECS[k].jet);
  if(!id||!BASES.length)return null;
  const sp=SPECS[id],need=sp.jet.strip,b=BASES[0],hp=heliPad(),g={spec:sp},cx=(b.x0+b.x1)/2,cy=(b.y0+b.y1)/2;
  let best=null;
  for(let k=0;k<8;k++){const a=k*PI/4;
    for(let x=b.x0+60;x<=b.x1-60;x+=60)for(let y=b.y0+60;y<=b.y1-60;y+=60){
      if(!inBase(b,x,y)||hp&&Math.hypot(x-hp.x,y-hp.y)<300)continue;
      const r=jetRun(sp,x,y,a,need*1.5);if(r<need)continue;
      const key=Math.min(r,need*1.5)*10-Math.hypot(x-cx,y-cy)*.05;
      if(best&&key<=best.key)continue;
      if(heliSpotOk(g,x,y,a,false)&&jetRunObjFree(x,y,a,need))best={x,y,a,key,type:id};}}
  jetPadSpot=best;return best;
}
// dev (devSpawn): самолёт игрока на ближайшей длинной полосе, иначе на полосе у военной части, иначе на ближайшем свободном месте;
// DEV.drive — игрок сразу в кабине (и переезжает к самолёту)
function devPlane(type){
  const sp=SPECS[type],c=makeCar(type,player.x,player.y,player.a,null),at=jetFindStrip(sp,player.x,player.y)||jetPad()||heliFindSpot(c,player.x+Math.cos(player.a)*120,player.y+Math.sin(player.a)*120);
  if(!at){toast(t('dev.no_place'),'#ff6b6b',1.4);return;}
  c.x=at.x;c.y=at.y;if(at.a!==undefined)c.a=at.a;cars.push(c);
  if(DEV.drive&&state==='play'){if(player.car){player.car.driver=null;player.car=null;}
    c.driver='player';player.car=c;player.x=c.x;player.y=c.y;cam.x=c.x;cam.y=c.y;c.looted=true;carName=c.spec.name;carNameT=2.2;}
  else toast(c.spec.name+' · '+Math.round(Math.hypot(c.x-player.x,c.y-player.y)/PXM)+' m','#c9a6ff',2);
}
// ---------- РАКЕТЫ ----------
function jetLaunch(c,tg){
  const M=c.spec.jet.msl,sd=c.rside=-(c.rside||1),m=jetLocal(c,JET_PYL.x+10,sd*JET_PYL.y),ca=Math.cos(c.a),sa=Math.sin(c.a);
  c.ammo--;c.mT=M.rate;if(c.ammo<=0)c.rl=M.reload;
  jetMsl.push({x:m.x,y:m.y,vx:c.vx,vy:c.vy,a:c.a,v:M.speed,life:M.life,t:tg,M,age:0});
  puff(m.x-ca*14,m.y-sa*14,'#d8d2c4',6,2.2,.6,6);puff(m.x,m.y,'#ffb24a',3,2,.1,3);
  sfxRocket();
  if(time>jetWarnT){jetWarnT=time+3;toast(t('toast.jet_missile'),'#ff6b4a',2);}
}
function updJetMissiles(){
  const k=dt*60;
  for(const r of jetMsl){const M=r.M,tg=r.t&&!r.t.dead&&heliAir(r.t)?r.t:null;
    r.age+=dt;r.life-=dt;
    if(tg){const da=angDiff(Math.atan2(tg.y-r.y,tg.x-r.x),r.a);r.a+=clamp(da,-M.turn*k,M.turn*k);}   // самонаведение с ограниченным поворотом
    const ca=Math.cos(r.a),sa=Math.sin(r.a),sp=Math.min(r.v,Math.hypot(r.vx,r.vy)+M.speed*.07*k);       // разгон после схода с подвески
    r.vx+=(ca*sp-r.vx)*Math.min(1,.25*k);r.vy+=(sa*sp-r.vy)*Math.min(1,.25*k);
    if(R()<.9*k)puff(r.x-ca*6,r.y-sa*6,'#cfcbc0',1,.5,.9,4);                                           // дымный след
    const step=Math.hypot(r.vx,r.vy)*k,n=Math.max(1,Math.ceil(step/18)),sx=r.vx*k/n,sy=r.vy*k/n;
    for(let i=0;i<n&&!r.done;i++){r.x+=sx;r.y+=sy;
      if(tg&&Math.hypot(tg.x-r.x,tg.y-r.y)<M.hit){                                                      // столкнулась с вертолётом
        damageCar(tg,M.dmg,false,'explosion');
        puff(r.x,r.y,'#ffb02e',16,7,.6,11);puff(r.x,r.y,'#ff4a1c',10,5,.5,8);puff(r.x,r.y,'#555',10,3,1.3,12);
        shake=Math.max(shake,tg===player.car?14:6);sfxRocketBoom(tg===player.car?1:sfxVol(r.x,r.y,1800,.2));r.done=true;}}
    if(!r.done&&r.life<=0){puff(r.x,r.y,'#ffcf7a',6,4,.4,6);puff(r.x,r.y,'#8a8578',6,2,1,8);r.done=true;}   // вышло время — самоликвидация
  }
  jetMsl=jetMsl.filter(r=>!r.done);
}
function drawJetMissiles(){
  for(const r of jetMsl){ctx.save();ctx.translate(r.x,r.y);ctx.rotate(r.a);
    ctx.fillStyle='rgba(255,170,70,'+(.65+FR()*.35)+')';ctx.beginPath();ctx.moveTo(-9,-1.8);ctx.lineTo(-20-FR()*8,0);ctx.lineTo(-9,1.8);ctx.fill();
    ctx.fillStyle='#d9dcd4';ctx.fillRect(-9,-1.3,15,2.6);ctx.fillStyle='#b83a2c';ctx.fillRect(4,-1.3,2.5,2.6);ctx.fillStyle='#8f948a';ctx.fillRect(-9,-2.4,2.6,4.8);
    addLight(r.x,r.y,46,[255,170,80],.75);ctx.restore();}
}

// ---------- РАЗРУШЕНИЯ С ВЕРТОЛЁТА ----------
// счётчик: убитые люди и уничтоженные машины от пушки и ракет вертолёта игрока (heli.js зовёт jetHavoc); набрал hv.limit — налёт
// преступники миссии «виджиланте» (patrol.js: p.bandit) и их машины (c.vigMark) в счёт не идут
const jetExempt=o=>!!(o&&(o.bandit||o.vigMark));
const jetHavoc=(kind,o)=>{if(AIRS&&!jetExempt(o))jetHv+=AIRS.hv[kind]||0;};
// машина стала горящей или разбитой от нашего выстрела: засчитать один раз
function jetHavocCar(c){if(!c.havoc&&(c.dead||c.burnT>0)){c.havoc=true;jetHavoc('car',c);}}
// взрыв ракеты вертолёта: сколько людей и машин рядом были целы до него и пострадали после
function jetBlastHavoc(x,y,r,fn){
  const pe=peds.filter(p=>!p.dead&&Math.hypot(p.x-x,p.y-y)<r*1.3),ca=cars.filter(c=>!c.dead&&!c.havoc&&!heliAir(c)&&Math.hypot(c.x-x,c.y-y)<r+80);
  fn();for(const p of pe)if(p.dead)jetHavoc('ped',p);for(const c of ca)jetHavocCar(c);
}
// ---------- НАЛЁТ ----------
// раз в полсекунды (heli.js › updHelis): условия налёта, счёт секунд, вызов звена
function jetDirector(){
  if(!AIRS)return;
  const tg=jetTarget(),active=cars.filter(c=>c.spec.jet&&c.jetAI&&!c.dead&&!c.leaving&&!c.gone).length,ok=tg&&stars()>=AIRS.stars;
  jetHv=Math.max(0,jetHv-AIRS.hv.decay*.5);jetCool=Math.max(0,jetCool-.5);
  if(jetHv<AIRS.hv.limit*.5)jetHvWarn=false;
  else if(ok&&!jetHvWarn){jetHvWarn=true;toast(t('toast.jets_warn'),'#ffb27a',2.6);}                  // половина счётчика — предупреждение
  if(ok&&jetHv>=AIRS.hv.limit&&jetCool<=0&&active<AIRS.max)jetScramble(Math.min(AIRS.squad,AIRS.max-active));
}
// звено появляется издалека в случайной стороне, летит на игрока; false — не нашлось места внутри карты
function jetScramble(n,dev){
  for(let tries=0;tries<12;tries++){
    const an=R()*2*PI,dd=AIRS.spawn[0]+R()*(AIRS.spawn[1]-AIRS.spawn[0]),x=player.x+Math.cos(an)*dd,y=player.y+Math.sin(an)*dd;
    if(x<500||y<500||x>W-500||y>W-500)continue;
    const a=an+PI,ca=Math.cos(a),sa=Math.sin(a);
    for(let i=0;i<n;i++){const off=(i-(n-1)/2)*150,back=i*90,c=makeCar(AIRS.unit,x-ca*back-sa*off,y-sa*back+ca*off,a,null);
      jetInit(c);c.dev=!!dev;cars.push(c);}
    jetCool=AIRS.cool;jetHv=0;jetHvWarn=false;toast(t('toast.jets_scrambled'),'#ff8a5a',3);return true;}
  return false;
}
// dev: звено на игрока, который уже в вертолёте в воздухе (без розыска и ожидания)
function devJet(){
  if(!jetTarget()){toast(t('dev.jet_need_heli'),'#ff6b6b',2);return;}
  if(!jetScramble(AIRS.squad,true))toast(t('dev.no_place'),'#ff6b6b',1.4);
}

// ---------- ЗВУК ----------
function sfxJetStart(){   // запуск: щелчки, стартёр и нарастающий свист
  try{audio();const t0=AC.currentTime+.01,out=crunchOut(.5);
    for(let i=0;i<3;i++)noiseHit(t0+i*.2,.05,'highpass',3000,3000,.8,.35,out);
    const o=AC.createOscillator(),f=AC.createBiquadFilter(),g=AC.createGain();o.type='sawtooth';f.type='lowpass';f.frequency.value=1400;
    o.frequency.setValueAtTime(90,t0);o.frequency.exponentialRampToValueAtTime(900,t0+2.3);
    g.gain.setValueAtTime(.0001,t0);g.gain.exponentialRampToValueAtTime(.2,t0+.6);g.gain.exponentialRampToValueAtTime(.0001,t0+2.7);
    o.connect(f);f.connect(g);g.connect(out);o.start(t0);o.stop(t0+2.8);}catch(_){}
}
function sfxJetLift(){    // отрыв: короткий хлопок форсажа
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(.55);toneHit(t0,.4,'sine',90,40,.7,out);noiseHit(t0,.6,'lowpass',1800,200,.8,.6,out);}catch(_){}
}
function sfxJetTouch(v=0){ // касание полосы: удар шасси и взвизг покрышек
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(.6),q=clamp(v/6,.3,1);toneHit(t0,.35,'sine',85,38,.9*q,out);noiseHit(t0,.25,'lowpass',700,90,.7,.5*q,out);
    noiseHit(t0+.03,.5,'bandpass',2600,1500,1.6,.22*q,out);}catch(_){}
}

// Двигатели синтезируются на ходу (Web Audio, без файлов): вой компрессора, рёв струи, гул форсажа и свист. Звучит самый громкий
// самолёт рядом: пролёт над головой слышно издалека.
let JSND=null;
function jetSndInit(){
  audio();const ac=AC,now=ac.currentTime,n=ac.sampleRate*2|0,buf=ac.createBuffer(1,n,ac.sampleRate),d=buf.getChannelData(0);
  for(let i=0;i<n;i++)d[i]=FR()*2-1;
  const noise=()=>{const s=ac.createBufferSource();s.buffer=buf;s.loop=true;s.start(now,FR()*1.5);return s;};
  const filt=(type,f,q)=>{const x=ac.createBiquadFilter();x.type=type;x.frequency.value=f;x.Q.value=q;return x;};
  const gain=v=>{const g=ac.createGain();g.gain.value=v;return g;};
  const out=gain(0);out.connect(ac.destination);
  const w1=ac.createOscillator(),w2=ac.createOscillator(),wg=gain(0),wF=filt('bandpass',2400,.8);w1.type='sawtooth';w2.type='triangle';   // вой компрессоров
  w1.connect(wF);w2.connect(wF);wF.connect(wg);wg.connect(out);w1.start(now);w2.start(now);
  const jF=filt('bandpass',900,.6),jg=gain(0);noise().connect(jF);jF.connect(jg);jg.connect(out);                          // рёв струи
  const rF=filt('lowpass',130,.7),rg=gain(0);noise().connect(rF);rF.connect(rg);rg.connect(out);                          // гул форсажа
  const cF=filt('highpass',3500,.5),cg=gain(0);noise().connect(cF);cF.connect(cg);cg.connect(out);                         // свист
  JSND={out,w1,w2,wg,jF,jg,rg,cg};
}
function jetSound(){
  let h=null,hv=0;
  for(const c of cars)if(c.spec.jet&&!c.dead&&(c.jetAI||(c.rpm||0)>.01)){const v=(c===player.car?1:sfxVol(c.x,c.y,3200,0))*Math.min(1,(c.rpm||0)*4);if(v>hv){hv=v;h=c;}}
  if(!h&&!JSND)return;
  try{if(!JSND)jetSndInit();
    const S=JSND,T=AC.currentTime,set=(p,v,tc=.08)=>p.setTargetAtTime(v,T,tc);
    if(!h||state==='menu'){set(S.out.gain,0,.2);return;}
    const ab=h.ab||0,r=h.rpm||0,pw=clamp((.25+Math.hypot(h.vx,h.vy)/h.spec.max*.3+ab*.45)*r,0,1);
    set(S.w1.frequency,260+1700*r*(.6+.4*pw));set(S.w2.frequency,(260+1700*r*(.6+.4*pw))*1.5+5);set(S.wg.gain,.05*Math.min(1,r*2.5)*(1-.4*ab));
    set(S.jF.frequency,420+1500*pw);set(S.jg.gain,.8*r*r*(.25+pw*.9));
    set(S.rg.gain,.6*r*(.3+ab*.8));set(S.cg.gain,.18*pw);
    set(S.out.gain,hv*.42,.15);
  }catch(_){}
}

// ---------- РИСОВАНИЕ ----------
// МиГ-29 сверху: стреловидное крыло (передняя кромка ~42°, короткая законцовка, зализ-наплыв у кабины), отдельные закрылки и
// элероны, сдвоенные двигатели с тоннелем между гондолами, два наклонённых киля, подфюзеляжные стабилизаторы, пузырь фонаря,
// красные звёзды на крыльях. Объём — заливкой градиентом поперёк гондол и вдоль крыла, контурами и тенью фюзеляжа на крыле.
// Перед — +x; контекст уже в центре и повёрнут (drawCar). Размах 114 px, длина 173 px: рисунок влезает в w × h.
const jetXte=y=>-36+(y-16)*.425;               // задняя кромка крыла на расстоянии y от оси
const jetXle=y=>30-(y-15)*.92;                 // передняя кромка
function jetWing(sd){          // крыло с наплывом; sd — сторона
  ctx.moveTo(64,sd*4.5);ctx.quadraticCurveTo(46,sd*8.5,30,sd*15);ctx.lineTo(jetXle(53),sd*53);ctx.lineTo(-19,sd*56);ctx.lineTo(jetXte(56),sd*56);
  ctx.lineTo(-36,sd*16);ctx.lineTo(-46,sd*10);ctx.lineTo(-30,sd*6);ctx.closePath();
}
function jetStab(sd){          // стабилизатор: скошенные законцовки
  ctx.moveTo(-52,sd*13);ctx.lineTo(-71,sd*35);ctx.lineTo(-80,sd*35);ctx.lineTo(-88,sd*29);ctx.lineTo(-87,sd*12);ctx.closePath();
}
function jetBody(){            // силуэт фюзеляжа с гондолами
  ctx.moveTo(88,0);ctx.lineTo(76,-3);ctx.lineTo(58,-6.5);ctx.lineTo(40,-9);ctx.lineTo(18,-12.5);ctx.lineTo(-8,-15);ctx.lineTo(-30,-15.5);ctx.lineTo(-60,-15.5);
  ctx.lineTo(-82,-13);ctx.lineTo(-86,-11);ctx.lineTo(-86,11);ctx.lineTo(-82,13);ctx.lineTo(-60,15.5);ctx.lineTo(-30,15.5);ctx.lineTo(-8,15);ctx.lineTo(18,12.5);
  ctx.lineTo(40,9);ctx.lineTo(58,6.5);ctx.lineTo(76,3);ctx.closePath();
}
function jetShape(){           // силуэт для тени
  ctx.beginPath();jetBody();jetWing(1);jetWing(-1);jetStab(1);jetStab(-1);ctx.rect(-86,-18,42,5);ctx.rect(-86,13,42,5);
}
function jetStar(x,y,r){       // красная звезда в белой окантовке, вершина — вперёд
  ctx.beginPath();for(let i=0;i<10;i++){const q=i%2?r*.42:r;ctx.lineTo(x+Math.cos(i*PI/5)*q,y+Math.sin(i*PI/5)*q);}ctx.closePath();
  ctx.fillStyle='#c4231c';ctx.fill();ctx.strokeStyle='rgba(245,242,230,.95)';ctx.lineWidth=1.3;ctx.stroke();
}
function drawJetCar(c,w,h){
  const alt=c.alt??1,J=c.spec.jet,sc=1+(J?J.grow:.2)*alt,dead=c.dead,ab=c.ab||0,own=!c.jetAI&&c.spec.heli&&c.spec.heli.rockets,msl=own||(J&&J.msl),ammo=own?(c.rk??own.ammo):(c.ammo??(msl?msl.ammo:0));
  const body=dead?'#2a2927':c.col,dk=dead?'#1c1b1a':c.col2,lt=dead?'#33302e':shade(c.col,.2),hi=dead?'#3a3735':shade(c.col,.34),dd=dead?'#151413':shade(c.col2,-.25);
  const edge='rgba(22,26,30,.5)',lin=(x0,y0,x1,y1,st)=>{const g=ctx.createLinearGradient(x0,y0,x1,y1);for(const[o,col]of st)g.addColorStop(o,col);return g;};
  // тень: с высотой уезжает от солнца (мировой вектор → в оси самолёта)
  {const off=4+(J?alt*J.shadow:0),wx=SUN.dx*off,wy=SUN.dy*off,ca=Math.cos(c.a),sa=Math.sin(c.a);
    ctx.save();ctx.translate(wx*ca+wy*sa,-wx*sa+wy*ca);ctx.scale(sc,sc);ctx.fillStyle='rgba(0,0,0,'+(.36-alt*.12)+')';jetShape();ctx.fill();ctx.restore();}
  const bk=(c.bank||0)*.66;                                                       // крен на вираже: корпус сжимается поперёк
  ctx.save();ctx.translate(0,Math.sin(bk)*8);ctx.scale(sc,sc*Math.cos(bk));
  ctx.lineJoin='round';
  // шасси (убирается, едва оторвался): основные стойки и носовая
  if(!c.jetAI&&alt<.2){ctx.fillStyle='#121212';ctx.fillRect(-14,-17,10,4);ctx.fillRect(-14,13,10,4);ctx.fillRect(40,-1.6,6,3.2);}
  // ракеты под крыльями: по 2 на сторону, торчат носом и хвостом из-под крыла
  if(!dead&&msl){const per=msl.ammo/2;
    for(const sd of[-1,1]){const n=sd<0?Math.ceil(ammo/2):Math.floor(ammo/2);
      for(let i=0;i<Math.min(n,per);i++){const y=sd*(JET_PYL.y+(i-(per-1)/2)*(per>1?5.4:0));
        ctx.fillStyle='rgba(0,0,0,.25)';ctx.fillRect(-23,y-.4,30,2.6);
        ctx.fillStyle='#d9dcd4';rr(-24,y-1.2,30,2.4,1.1);ctx.fill();ctx.fillStyle='#8f948a';ctx.fillRect(-24,y-2,3,4);ctx.fillRect(-6,y-2,2.4,4);ctx.fillStyle='#b83a2c';ctx.fillRect(4.5,y-1.2,2.4,2.4);}}}
  // стабилизаторы: ниже всего — градиент к задней кромке, рули высоты отдельно
  for(const sd of[-1,1]){ctx.save();ctx.scale(1,sd);
    ctx.beginPath();jetStab(1);ctx.fillStyle=lin(-52,0,-88,0,[[0,dk],[1,dd]]);ctx.fill();ctx.strokeStyle=edge;ctx.lineWidth=.8;ctx.stroke();
    ctx.strokeStyle='rgba(235,240,245,.3)';ctx.lineWidth=.9;ctx.beginPath();ctx.moveTo(-53,13.5);ctx.lineTo(-71,34.5);ctx.stroke();       // блик по передней кромке
    ctx.strokeStyle='rgba(15,18,22,.5)';ctx.lineWidth=.8;ctx.beginPath();ctx.moveTo(-76,13);ctx.lineTo(-79,34);ctx.stroke();                 // шов руля высоты
    ctx.restore();}
  // форсаж: до крыльев — чтобы корпус закрыл основание пламени
  for(const sd of[-1,1]){const y=sd*8.5;
    if(!dead&&ab>.04){const L=10+36*ab+FR()*6*ab;
      ctx.fillStyle='rgba(255,128,40,'+(.5+.35*ab)+')';ctx.beginPath();ctx.moveTo(-86,y-5);ctx.lineTo(-86-L,y);ctx.lineTo(-86,y+5);ctx.fill();
      ctx.fillStyle='rgba(255,226,150,.92)';ctx.beginPath();ctx.moveTo(-86,y-3);ctx.lineTo(-86-L*.62,y);ctx.lineTo(-86,y+3);ctx.fill();
      ctx.fillStyle='rgba(150,190,255,.85)';ctx.beginPath();ctx.moveTo(-86,y-1.5);ctx.lineTo(-86-L*.3,y);ctx.lineTo(-86,y+1.5);ctx.fill();}}
  // крылья: заливка вдоль хорды (передняя кромка светлее), тень фюзеляжа у корня, отдельные закрылки и элероны
  for(const sd of[-1,1]){ctx.save();ctx.scale(1,sd);
    ctx.beginPath();jetWing(1);ctx.fillStyle=lin(34,0,-34,0,[[0,hi],[.35,lt],[1,body]]);ctx.fill();
    if(!dead){ctx.save();ctx.beginPath();jetWing(1);ctx.clip();
      ctx.fillStyle=lin(0,13,0,24,[[0,'rgba(10,14,18,.34)'],[1,'rgba(10,14,18,0)']]);ctx.fillRect(-50,12,110,14);               // тень фюзеляжа на крыле
      ctx.fillStyle=dk;                                                                                                          // пятна окраски
      ctx.beginPath();ctx.moveTo(jetXle(53),53);ctx.lineTo(jetXle(40),40);ctx.lineTo(-6,40);ctx.lineTo(-14,52);ctx.fill();
      ctx.beginPath();ctx.moveTo(26,17);ctx.lineTo(14,28);ctx.lineTo(24,31);ctx.lineTo(36,18);ctx.fill();
      for(const[y1,y2]of[[17,35],[37,55]]){                                                                                      // закрылок и элерон — темнее, со швом и бликом
        const a1=jetXte(y1),a2=jetXte(y2);
        ctx.fillStyle=dd;ctx.beginPath();ctx.moveTo(a1,y1);ctx.lineTo(a2,y2);ctx.lineTo(a2+11,y2);ctx.lineTo(a1+11,y1);ctx.closePath();ctx.fill();
        ctx.strokeStyle='rgba(235,240,245,.22)';ctx.lineWidth=.8;ctx.beginPath();ctx.moveTo(a1+11,y1+.4);ctx.lineTo(a2+11,y2+.4);ctx.stroke();
        ctx.strokeStyle='rgba(8,10,14,.55)';ctx.beginPath();ctx.moveTo(a1+.5,y1);ctx.lineTo(a1+11,y1);ctx.stroke();}
      ctx.strokeStyle='rgba(30,34,38,.32)';ctx.lineWidth=.7;ctx.beginPath();                                                      // нервюры и стык наплыва
      ctx.moveTo(30,15);ctx.lineTo(-4,15.5);ctx.moveTo(10,30);ctx.lineTo(-14,28);ctx.moveTo(-4,46);ctx.lineTo(-24,44);ctx.stroke();
      ctx.restore();}
    ctx.beginPath();jetWing(1);ctx.strokeStyle=edge;ctx.lineWidth=.9;ctx.stroke();
    ctx.strokeStyle='rgba(240,244,248,.42)';ctx.lineWidth=1.1;ctx.beginPath();ctx.moveTo(30,15.4);ctx.lineTo(jetXle(53)+.5,52.6);ctx.stroke();   // блик на передней кромке
    if(!dead){jetStar(-6,36,8.5);ctx.fillStyle=sd>0?'#30ff6a':'#ff3030';ctx.fillRect(-21,55.2,3.2,1.8);}                         // звезда и бортовой огонь
    ctx.restore();}
  // гондолы двигателей: цилиндрическая заливка поперёк (блик по оси), сопла кольцом
  for(const sd of[-1,1]){ctx.save();ctx.scale(1,sd);
    ctx.beginPath();ctx.moveTo(-26,4);ctx.lineTo(-30,12.5);ctx.lineTo(-60,15.5);ctx.lineTo(-82,13);ctx.lineTo(-86,10);ctx.lineTo(-86,4);ctx.closePath();
    ctx.fillStyle=lin(0,3.5,0,15.5,[[0,dk],[.45,hi],[1,dk]]);ctx.fill();ctx.strokeStyle=edge;ctx.lineWidth=.8;ctx.stroke();
    ctx.fillStyle='#2b2e32';ctx.beginPath();ctx.ellipse(-86,8.7,2.2,6,0,0,7);ctx.fill();ctx.fillStyle=dead?'#111':'#5a5f64';ctx.beginPath();ctx.ellipse(-86.6,8.7,1.4,4,0,0,7);ctx.fill();   // сопло
    ctx.restore();}
  // фюзеляж: градиент поперёк (светлый гребень, тёмные борта), тоннель между гондолами, спинной гарграт
  ctx.beginPath();jetBody();ctx.fillStyle=lin(0,-15,0,15,[[0,dk],[.28,body],[.5,hi],[.72,body],[1,dk]]);ctx.fill();
  if(dead){ctx.fillStyle='#0f0f0f';ctx.fillRect(-60,-6,70,12);ctx.fillRect(10,-3,30,6);ctx.restore();return;}
  ctx.save();ctx.beginPath();jetBody();ctx.clip();
  ctx.fillStyle=dd;ctx.fillRect(-88,-3.6,52,7.2);                                                                              // тоннель между двигателями
  ctx.fillStyle='rgba(235,240,245,.2)';ctx.fillRect(-88,-3.6,52,.9);
  ctx.fillStyle=lin(0,-5,0,5,[[0,body],[.5,hi],[1,body]]);rr(-36,-5,64,10,4);ctx.fill();                                      // спинной гарграт за кабиной
  ctx.strokeStyle='rgba(15,18,22,.4)';ctx.lineWidth=.8;ctx.stroke();
  ctx.fillStyle=dk;                                                                                                            // пятна окраски по бортам
  ctx.beginPath();ctx.moveTo(-86,-12);ctx.lineTo(-40,-15.5);ctx.lineTo(-22,-8);ctx.lineTo(-50,-6);ctx.lineTo(-72,-9);ctx.fill();
  ctx.beginPath();ctx.moveTo(-86,12);ctx.lineTo(-40,15.5);ctx.lineTo(-22,8);ctx.lineTo(-50,6);ctx.lineTo(-72,9);ctx.fill();
  ctx.fillStyle='#454c53';ctx.beginPath();ctx.moveTo(88,0);ctx.lineTo(60,-6.4);ctx.lineTo(60,6.4);ctx.fill();                    // радиопрозрачный нос
  ctx.fillStyle='rgba(255,255,255,.18)';ctx.beginPath();ctx.moveTo(86,-.4);ctx.lineTo(62,-4.6);ctx.lineTo(62,-3.4);ctx.lineTo(84,-.2);ctx.fill();
  ctx.strokeStyle='rgba(20,24,28,.4)';ctx.lineWidth=.7;ctx.beginPath();ctx.moveTo(-20,-15.5);ctx.lineTo(-20,15.5);ctx.moveTo(-52,-15.5);ctx.lineTo(-52,15.5);ctx.moveTo(60,-6.4);ctx.lineTo(60,6.4);ctx.stroke();
  // воздухозаборники под наплывами: тёмные губы с блеском кромки
  for(const sd of[-1,1]){ctx.fillStyle='#14181c';ctx.fillRect(14,sd>0?11.6:-15.4,24,3.8);ctx.fillStyle='rgba(235,240,245,.3)';ctx.fillRect(14,sd>0?11.4:-12.1,24,.8);}
  ctx.restore();
  ctx.beginPath();jetBody();ctx.strokeStyle=edge;ctx.lineWidth=.9;ctx.stroke();
  // кили: сдвоенные, наклонены наружу — сверху видна светлая внешняя грань и тёмная внутренняя
  for(const sd of[-1,1]){ctx.save();ctx.scale(1,sd);
    ctx.beginPath();ctx.moveTo(-46,11.5);ctx.lineTo(-86,11.5);ctx.lineTo(-86,16);ctx.lineTo(-76,16);ctx.lineTo(-58,15.4);ctx.closePath();
    ctx.fillStyle=lin(0,11.5,0,16,[[0,dd],[1,lt]]);ctx.fill();ctx.strokeStyle=edge;ctx.lineWidth=.8;ctx.stroke();
    ctx.strokeStyle='rgba(240,244,248,.5)';ctx.lineWidth=.9;ctx.beginPath();ctx.moveTo(-58,15.5);ctx.lineTo(-86,16);ctx.stroke();
    ctx.fillStyle='#c4231c';ctx.fillRect(-84,12.4,4,2);                                                                        // красный цвет на руле направления
    ctx.restore();}
  // фонарь: пузырь с блеском, переплёт и подголовник
  ctx.fillStyle='#16222d';ctx.beginPath();ctx.moveTo(47,0);ctx.lineTo(40,-4.6);ctx.lineTo(24,-6.2);ctx.lineTo(14,-5.4);ctx.lineTo(14,5.4);ctx.lineTo(24,6.2);ctx.lineTo(40,4.6);ctx.closePath();ctx.fill();
  ctx.strokeStyle=dk;ctx.lineWidth=1;ctx.stroke();
  ctx.beginPath();ctx.moveTo(33,-5);ctx.lineTo(33,5);ctx.moveTo(14,0);ctx.lineTo(47,0);ctx.stroke();
  ctx.fillStyle='rgba(190,225,255,.3)';ctx.beginPath();ctx.moveTo(44,-1.2);ctx.lineTo(38,-3.8);ctx.lineTo(24,-5);ctx.lineTo(22,-3.6);ctx.lineTo(36,-2.4);ctx.fill();
  ctx.fillStyle=dd;ctx.fillRect(14,-4.6,5,9.2);
  // пушка: вспышка у наплыва левого крыла (самолёт игрока)
  if(c.flash>0){ctx.fillStyle='rgba(255,220,120,.95)';ctx.beginPath();ctx.moveTo(JET_GUN.x,JET_GUN.y-2);ctx.lineTo(JET_GUN.x+9+FR()*5,JET_GUN.y);ctx.lineTo(JET_GUN.x,JET_GUN.y+2);ctx.fill();
    ctx.fillStyle='rgba(255,250,225,.9)';ctx.beginPath();ctx.arc(JET_GUN.x+1,JET_GUN.y,2,0,7);ctx.fill();}
  // номер «404» и приёмник воздушного давления
  ctx.save();ctx.translate(-42,0);ctx.rotate(PI/2);ctx.fillStyle='rgba(30,34,38,.7)';ctx.font='bold 6px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('404',0,0);ctx.restore();
  ctx.strokeStyle='#2c3034';ctx.lineWidth=1.1;ctx.beginPath();ctx.moveTo(88,0);ctx.lineTo(95,0);ctx.stroke();
  ctx.fillStyle=(time*1.3%1)<.12?'#fff':'#4a4d50';ctx.beginPath();ctx.arc(-32,0,1.2,0,7);ctx.fill();                              // строб
  ctx.restore();
  if(ab>.2){const L=1+(J?J.grow:.2);addLight(c.x-Math.cos(c.a)*95*L,c.y-Math.sin(c.a)*95*L,70+60*ab,[255,150,70],.55*ab);}   // ночью форсаж освещает землю
}
