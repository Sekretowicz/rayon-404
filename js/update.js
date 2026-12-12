// «Район 404» — игровой шаг: update().
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ОБНОВЛЕНИЕ ----------
// автоприближение в режимах «близко / средне / далеко» (data/camera.json, множитель к масштабу режима): стоим — ближе, идём — дальше, в машине — чем быстрее, тем дальше
const AZ={z:1,still:0,px:0,py:0};
const DECALS_MAX=700;                              // сколько следов на земле помнить (рисуются только видимые)
function autoZoomMul(sp){
  const C=CAMERA;let tgt;
  if(METRO_P&&METRO_P.mode==='ride')tgt=C.metroRide;   // в поезде метро — вид «из окна» (camera.json › metro_ride)
  else if(player.car)tgt=heliCar()?1:C.carSlow+(C.carFast-C.carSlow)*Math.min(1,sp/C.carFastV);   // у вертолёта свой масштаб (heliZoom)
  else{const mv=Math.hypot(player.x-AZ.px,player.y-AZ.py)>.3*dt*60;AZ.still=mv?0:AZ.still+dt;
    tgt=AZ.still>C.standDelay?C.stand:C.walk;}
  AZ.px=player.x;AZ.py=player.y;
  AZ.z+=(tgt-AZ.z)*(1-Math.exp(-dt/C.ease));
  return AZ.z;
}
// по игроку недавно попали издалека — масштаб, при котором стрелок виден на экране
function attackerZoom(tz){
  const h=player.hitBy,C=CAMERA;if(!h||time-player.hitT>C.hitHold)return tz;
  const dx=Math.abs(h.x-cam.x),dy=Math.abs(h.y-cam.y),fit=Math.min(VW/2*C.hitMargin/(dx||1),VH/2*C.hitMargin/(dy||1));
  return Math.min(tz,Math.max(C.hitMinZ,fit));
}
// За столом (бильярд, покер) мир стоит: машины, люди, полиция, время суток не считаются — только сюжет, диалоги, сам стол и таймеры подсказок.
function tableFreeze(){
  if(!BIL.on&&!POK.on)return false;
  time+=dt;dialogTick();billiardsTick();pokerTick();
  toastT-=dt;carNameT-=dt;
  for(const f of floats)f.life-=dt;compact(floats,f=>f.life>0);
  return true;
}
// кадр игры: команда с этого экрана (cmd.js), шаг мира, камера. Повтор записи и сервер зовут только cmdApply() и simStep()
function update(){cmdApply(cmdSample());if(simStep())updCamera();}
// шаг мира: не читает ни камеру, ни окно — только SIMVIEW (state.js). false — мир стоит (за игровым столом)
function simStep(){
  chTick++;devTick();storyTick();                   // сюжет: миссии и кат-сцены (story.js)
  if(tableFreeze())return false;
  const k=dt*60;time+=dt;tickClock(dt);if(AITEST.on)AITEST.step();
  if(state==='dead'||state==='busted'){stateT-=dt;if(stateT<=0){if(state==='dead'&&HELLK)hellRetry();   // убили в аду — снова в ад, но с базовым оружием (hell.js)
    else if(state==='dead'){money=Math.max(0,money-100);respawn(nearestHospital(player.x,player.y));toast(t('toast.hospital'),'#ff6b6b');}else{const armed=Object.keys(player.weapons).length>0;player.weapons={};player.gun='fist';player.rl=0;   // при задержании ствол изымают
    money=Math.floor(money*.7);respawn(COPS);toast(t(armed?'toast.released_armed':'toast.released'),'#7fb4ff');}}}
  let pc=null;
  if(player.lie)tumbleTick(player,k,5);             // выкинули из машины — кувыркается и лежит (player.js, throwOut)
  else if(JACK)jackTick();                          // садится в машину — без управления (player.js)
  else if(state==='play')pc=controlPlayer(k);
  if(!player.car&&!HELLK)levelTick(player,dt);              // эскалатор везёт (world/levels.js)
  for(const p of peds)if(p.lv&&!p.dead)levelTick(p,dt);
  player.up=!player.car&&(player.z>0||onFootBridge(player.x,player.y));
  actPress=false;player.punch=Math.max(0,player.punch-dt);player.guard=Math.max(0,(player.guard||0)-dt);
  updWeapons();updWater();updTanks();updBfg();updPlasma();updHeavy();updFreeze();updHelis();updCyber();updFire();updSinking();updateMetro(dt);metroScenes(dt);   // metroScenes — сцены за окном метро (metroscenes.js)
  dialogTick();                                     // диалоги: печать реплик, собеседники (dialog.js)
  billiardsTick();                                  // бильярд: шары на столе (billiards.js)
  pokerTick();                                      // покер: ходы соперников, паузы (poker.js)
  fightsTick();                                     // бойцовский клуб: расписание боёв, ставки, поединок (fights.js)
  hellTick();                                       // ад: враги, шары, ворота, награда (hell.js)

  for(const c of cars){
    let thr=0,st=0,hb=false;
    if(c.script&&!c.dead&&c!==player.car){storyDrive(c,k);continue;}   // показная машина кат-сцены (story.js)
    if(c.dead){c.deadT+=dt;}
    else if(c.frozen>0){hb=true;c.coast=false;}      // вмёрзла: не рулит ни водитель, ни игрок (freeze.js)
    else if(c===player.car&&AITEST.ctl)[thr,st,hb]=AITEST.ctl(c);   // полигон ИИ: машину игрока ведёт сценарий (aitest.js)
    else if(c===player.car&&pc)[thr,st,hb]=pc;
    else if(c.jacked)hb=!canDrag(c);   // угоняют (player.js): быстрая притормаживает, медленная катится дальше сама
    else if(c.driver==='ai'&&boardHold(c))hb=true;   // кто-то садится (boarding.js)
    else if(c.driver==='ai')[thr,st,hb]=updAI(c);
    else if(c.coast&&Math.hypot(c.vx,c.vy)>.05)hb=false;   // брошенная на ходу катится сама (player.js), остановилась — на ручник
    else{hb=true;c.coast=false;}
    c.thr=thr;   // для звука мотора (engine.js)
    if(!(c.frozen>0)&&(c.gm||c.hostile||c.bandit||c.heistVan))updDriveBy(c);   // стрелок из окна (gangs.js)
    if(c.spec.rear){const sp=Math.hypot(c.vx||0,c.vy||0);if(sp>1.6||c.dead)c.rearT=0;   // задние двери: открыты, пока грузят (kickRear), едущая машина их захлопывает
      c.rearT=Math.max(0,(c.rearT||0)-dt);c.rear=c.rearT>0?Math.min(1,(c.rear||0)+dt/BOARD.rearOpen):Math.max(0,(c.rear||0)-dt/BOARD.rearClose);}
    if(c.door>0&&!(JACK&&JACK.c===c)){c.door=Math.max(0,c.door-dt/BOARD.close);if(!c.door)c.doorR=0;}   // дверь закрывается сама
    boardTick(c);                                   // NPC забираются внутрь (boarding.js)
    if(c.spec.jet)jetStep(c,k,thr,st);else if(c.spec.heli)heliPhysics(c,thr,st,k);else carPhysics(c,thr,st,hb,k);   // вертолёт и истребитель — своя физика (heli.js, jet.js)
    if(!c.dead){
      if(c.burnT>0){c.burnT-=dt;
        if(!c.spec.heli&&carArmed(c)&&Math.hypot(c.x-player.x,c.y-player.y)<700)vigBail(c);   // загорелась — экипаж выпрыгивает на ходу, не дожидаясь остановки
        if(R()<.6)puff(c.x,c.y,R()<.5?'#ff7a1a':'#ffcf3a',1,1.5,.5,8);if(c.burnT<=0)explode(c);}
      else if(c.hp<c.spec.hp*.35&&R()<.25)puff(c.x+Math.cos(c.a)*c.spec.w/3,c.y+Math.sin(c.a)*c.spec.w/3,'#777',1,1,.9,7);
    }else if(c.deadT<8&&R()<.15)puff(c.x,c.y,'#444',1,1,1.2,9);
    if(c===player.car){player.x=c.x;player.y=c.y;}
  }
  // столкновения машин
  // кандидаты — пары, чьи описанные круги (с запасом на расталкивание) пересекаются
  const cpairs=[];
  for(let i=0;i<cars.length;i++)for(let j=i+1;j<cars.length;j++){
    const a=cars[i],b=cars[j],r=carRad(a)+carRad(b)+8;if(heliAir(a)||heliAir(b))continue;   // вертолёт в воздухе ни с чем не сталкивается
    if(Math.abs(b.x-a.x)<r&&Math.abs(b.y-a.y)<r&&Math.hypot(b.x-a.x,b.y-a.y)<r)cpairs.push([a,b]);
  }
  for(const[a,b]of cpairs){
    const s=carSep(a,b);if(!s)continue;
    const va=a.vx*s.nx+a.vy*s.ny,vb=-(b.vx*s.nx+b.vy*s.ny);   // кто с какой скоростью шёл навстречу (до удара)
    const plHit=(a===drivenCar()&&va>=vb)||(b===drivenCar()&&vb>=va);   // игрок виноват, только если въехал сам, а не в него
    const ma=a.spec.mass,mb=b.spec.mass,mt=ma+mb,hit=carImpulse(a,b,s);   // лёгкую машину толкают, тяжёлую — почти нет
    if(hit>1.6){damageCar(a,(hit-1.6)*20*mb/mt,plHit&&b===player.car);damageCar(b,(hit-1.6)*20*ma/mt,plHit&&a===player.car);puff(s.cx,s.cy,'#ffd27a',4,4,.3,3);carCrashSfx(a,s.cx,s.cy,hit);
      if(a===player.car||b===player.car){shake=Math.min(12,hit*1.5);const o=a===player.car?b:a;if(o.police&&plHit&&hit>2.8&&stars()<2)addWanted(.5);}}
  }
  // несколько проходов: растолкнутая машина может въехать в третью
  for(let it=0;it<4;it++){let any=false;for(const[a,b]of cpairs){const s=carSep(a,b);if(s){carPush(a,b,s);any=true;}}if(!any)break;}
  updObjectContacts();                              // фонари и прочие объекты карты: снести на скорости или упереться (objects.js)
  if(player.car){player.x=player.car.x;player.y=player.car.y;}
  // люди
  for(const p of peds)updPed(p,k);
  compact(peds,p=>!p.boarded);                   // копы, севшие обратно в машину
  bumpPeds();                                       // люди не проходят друг сквозь друга (peds.js)
  for(const c of cars){if(heliAir(c))continue;
    const sp=Math.hypot(c.vx,c.vy),ca=Math.cos(c.a),sa=Math.sin(c.a),hw=c.spec.w/2+4,hh=c.spec.h/2+4;
    const hit=(o)=>{const dx=o.x-c.x,dy=o.y-c.y,lx=dx*ca+dy*sa,ly=-dx*sa+dy*ca;if(Math.abs(lx)>=hw||Math.abs(ly)>=hh)return null;return[lx,ly];};
    const push=(o,lx,ly,r)=>{const px=hw-Math.abs(lx),py=hh-Math.abs(ly);let ox=0,oy=0;if(px<py)ox=Math.sign(lx||1)*px;else oy=Math.sign(ly||1)*py;moveCircle(o,ca*ox-sa*oy,sa*ox+ca*oy,r);};
    for(const p of peds){if(p.dead||p.up||p.exit&&p.exit.c===c)continue;const h=hit(p);if(!h)continue;
      if(sp>(c.spec.tracks?1.2:c===drivenCar()?2.2:5)){killPed(p,c===drivenCar(),c.vx*.7,c.vy*.7,'car');pedHitSfx(c,p.x,p.y);}  // трафик пешеходов не давит, только толкает; гусеницы давят и медленно
      else{push(p,h[0],h[1],4.5);if(sp>1&&p.flee<=0){p.flee=1.5;p.fx=c.x;p.fy=c.y;}}}
    if(!player.car&&!player.up&&state==='play'&&!(JACK&&JACK.c===c)){const h=hit(player);if(h){
      if(sp>(c.spec.tracks?1.2:3.2)&&c.driver){hurtPlayer(sp*(c.spec.tracks?20:5));pedHitSfx(c,player.x,player.y);moveCircle(player,c.vx*3,c.vy*3,5);c.vx*=.6;c.vy*=.6;}else push(player,h[0],h[1],5);}}
  }
  // деньги
  for(const m of cash){m.t+=dt;if(state==='play'&&Math.hypot(m.x-player.x,m.y-player.y)<(player.car?30:22)){money+=m.v;addFloat(m.x,m.y,'+$'+m.v,'#6dff8a');m.v=0;}}
  cash=cash.filter(m=>m.v>0);
  if(!AITEST.on&&!HELLK)updPolice();                                     // розыск: наряды, пешие копы, потеря звёзд, задержание (cops.js)
  if(state==='play'){updRide();shiftTick();updRace();}
  updGangCars();
  updShop();                                        // автомастерская: перекраска, ремонт, прозрачная крыша (repaint.js)
  updMansions();                                    // особняк: крыша тает, двери открываются (mansion.js)
  updStores();                                      // магазины с интерьером: крыша тает, двери раздвигаются (stores.js)
  // частицы
  for(const p of parts){p.x+=p.vx*k;p.y+=p.vy*k;p.vx*=Math.pow(.93,k);p.vy*=Math.pow(.93,k);p.life-=dt;}
  compact(parts,p=>p.life>0);
  if(decals.length>DECALS_MAX)decals.splice(0,decals.length-DECALS_MAX);   // следы шин, кровь, гарь: старые стираются
  for(const f of floats){f.y-=.7*k*(f.sz||16)/16;f.life-=dt;}   // мелкие реплики всплывают медленнее
  compact(floats,f=>f.life>0);
  {const pc2=player.car;chunkWarm(player.x,player.y,pc2?pc2.vx:0,pc2?pc2.vy:0);}   // достроить куски маски впереди (world/collision.js)
  updObjects();                                     // сломанные объекты за краем экрана снова целые (objects.js)
  popT-=dt;if(popT<=0){if(!AITEST.on&&!HELLK)population();popT=.5;
    if(!HELLK){const q=nearest(player.x,player.y),e=EDGES[q.e];streetName=q.d<e.hw+SW+UM(30)?e.name:streetName&&q.d<e.hw+SW+UM(120)?streetName:'';}}
  toastT-=dt;carNameT-=dt;starCD=Math.max(0,starCD-dt);hurtFlash=Math.max(0,hurtFlash-dt);shake*=Math.pow(.85,k);
  sirenStep();edgeStep();cutCamStep();
  return true;
}
function updCamera(){
  const k=dt*60;
  const sp=player.car?Math.hypot(player.car.vx,player.car.vy):0;
  const look=player.car?(jetCar()?9:18):0;   // у самолёта игрока на скорости камера не уходит так далеко вперёд
  const[mx,my]=metroLook();                         // в поезде — вперёд по ходу (metro.js)
  const tx=player.x+(player.car?player.car.vx*look:mx),ty=player.y+(player.car?player.car.vy*look:my);
  cam.x+=(tx-cam.x)*Math.min(1,.12*k);cam.y+=(ty-cam.y)*Math.min(1,.12*k);
  const base=clamp(Math.min(VW,VH)/520,.62,1.25),auto=!camManual();   // ручной режим (колесо) — без автоприближения
  let tz=base*zoomMul*heliZoom()*camPreset()*(auto?autoZoomMul(sp):1-Math.min(.3,sp/22));
  if(auto)tz=attackerZoom(tz);
  cam.z+=(tz-cam.z)*Math.min(1,(auto&&tz>cam.z?.03:.08)*k);   // с автоприближением приближается мягче, чем отдаляется
  cutCamApply();                                    // кат-сцена ведёт камеру сама (story.js)
}
