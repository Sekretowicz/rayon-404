// «Район 404» — игровой шаг: update().
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ОБНОВЛЕНИЕ ----------
// автоприближение в режимах «близко / средне / далеко» (data/camera.json, множитель к масштабу режима): стоим — ближе, идём — дальше, в машине — чем быстрее, тем дальше
const AZ={z:1,still:0,px:0,py:0};
const DECALS_MAX=700;                              // сколько следов на земле помнить (рисуются только видимые)
function autoZoomMul(sp){
  const C=CAMERA;let tgt;
  if(player.car)tgt=heliCar()?1:C.carSlow+(C.carFast-C.carSlow)*Math.min(1,sp/C.carFastV);   // у вертолёта свой масштаб (heliZoom)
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
function update(){
  chTick++;devTick();
  const k=dt*60;time+=dt;tickClock(dt);
  if(state==='dead'||state==='busted'){stateT-=dt;if(stateT<=0){if(state==='dead'){money=Math.max(0,money-100);respawn(nearestHospital(player.x,player.y));toast(t('toast.hospital'),'#ff6b6b');}else{const armed=Object.keys(player.weapons).length>0;player.weapons={};player.gun='fist';player.rl=0;   // при задержании ствол изымают
    money=Math.floor(money*.7);respawn(COPS);toast(t(armed?'toast.released_armed':'toast.released'),'#7fb4ff');}}}
  let pc=null;
  if(player.lie)tumbleTick(player,k,5);             // выкинули из машины — кувыркается и лежит (player.js, throwOut)
  else if(JACK)jackTick();                          // садится в машину — без управления (player.js)
  else if(state==='play')pc=controlPlayer(k);
  if(!player.car)levelTick(player,dt);              // эскалатор везёт (world/levels.js)
  for(const p of peds)if(p.lv&&!p.dead)levelTick(p,dt);
  player.up=!player.car&&(player.z>0||onFootBridge(player.x,player.y));
  actPress=false;player.punch=Math.max(0,player.punch-dt);
  updWeapons();updWater();updTanks();updHelis();updFire();updSinking();updateMetro(dt);

  for(const c of cars){
    let thr=0,st=0,hb=false;
    if(c.dead){c.deadT+=dt;}
    else if(c===player.car&&pc)[thr,st,hb]=pc;
    else if(c.jacked)hb=true;                        // игрок открывает дверь и выдёргивает водителя (player.js)
    else if(c.driver==='ai')[thr,st,hb]=updAI(c);
    else if(c.coast&&Math.hypot(c.vx,c.vy)>.05)hb=false;   // брошенная на ходу катится сама (player.js), остановилась — на ручник
    else{hb=true;c.coast=false;}
    c.thr=thr;   // для звука мотора (engine.js)
    if(c.door>0&&!(JACK&&JACK.c===c))c.door=Math.max(0,c.door-dt/BOARD.close);   // дверь закрывается сама
    if(c.spec.heli)heliPhysics(c,thr,st,k);else carPhysics(c,thr,st,hb,k);   // вертолёт — своя физика (heli.js)
    if(!c.dead){
      if(c.burnT>0){c.burnT-=dt;if(R()<.6)puff(c.x,c.y,R()<.5?'#ff7a1a':'#ffcf3a',1,1.5,.5,8);if(c.burnT<=0)explode(c);}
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
    const plHit=(a===player.car&&va>=vb)||(b===player.car&&vb>=va);   // игрок виноват, только если въехал сам, а не в него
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
  peds=peds.filter(p=>!p.boarded);                   // копы, севшие обратно в машину
  bumpPeds();                                       // люди не проходят друг сквозь друга (peds.js)
  for(const c of cars){if(heliAir(c))continue;
    const sp=Math.hypot(c.vx,c.vy),ca=Math.cos(c.a),sa=Math.sin(c.a),hw=c.spec.w/2+4,hh=c.spec.h/2+4;
    const hit=(o)=>{const dx=o.x-c.x,dy=o.y-c.y,lx=dx*ca+dy*sa,ly=-dx*sa+dy*ca;if(Math.abs(lx)>=hw||Math.abs(ly)>=hh)return null;return[lx,ly];};
    const push=(o,lx,ly,r)=>{const px=hw-Math.abs(lx),py=hh-Math.abs(ly);let ox=0,oy=0;if(px<py)ox=Math.sign(lx||1)*px;else oy=Math.sign(ly||1)*py;moveCircle(o,ca*ox-sa*oy,sa*ox+ca*oy,r);};
    for(const p of peds){if(p.dead||p.up)continue;const h=hit(p);if(!h)continue;
      if(sp>(c.spec.tracks?1.2:c===player.car?2.2:5)){killPed(p,c===player.car,c.vx*.7,c.vy*.7);pedHitSfx(c,p.x,p.y);}  // трафик пешеходов не давит, только толкает; гусеницы давят и медленно
      else{push(p,h[0],h[1],4.5);if(sp>1&&p.flee<=0){p.flee=1.5;p.fx=c.x;p.fy=c.y;}}}
    if(!player.car&&!player.up&&state==='play'){const h=hit(player);if(h){
      if(sp>(c.spec.tracks?1.2:3.2)&&c.driver){hurtPlayer(sp*(c.spec.tracks?20:5));pedHitSfx(c,player.x,player.y);moveCircle(player,c.vx*3,c.vy*3,5);c.vx*=.6;c.vy*=.6;}else push(player,h[0],h[1],5);}}
  }
  // деньги
  for(const m of cash){m.t+=dt;if(state==='play'&&Math.hypot(m.x-player.x,m.y-player.y)<(player.car?30:22)){money+=m.v;addFloat(m.x,m.y,'+$'+m.v,'#6dff8a');m.v=0;}}
  cash=cash.filter(m=>m.v>0);
  // полиция
  if(state==='play'){
    copT-=dt;
    const cops=cars.filter(c=>c.police&&!c.dead&&c.driver==='ai');
    const foot=peds.filter(p=>p.cop&&!p.dead),footCars=new Set(foot.map(p=>p.car));   // машина, чьи копы ушли пешком, — тоже в деле
    const need=LAW.cars_by_stars[stars()];
    if(copT<=0&&cops.length+cars.filter(c=>!c.dead&&c.driver!=='ai'&&!c.rb&&footCars.has(c)).length<need){const c=spawnCar(650,1150,true);if(c){c.called=true;if(c.spec.cannon)toast(t('toast.tank_coming'),'#ff6b6b',2.4);}copT=1.2;}   // called — наряд по вызову, не патруль из трафика
    updRoadblocks();
    const pv=player.car?Math.hypot(player.car.vx,player.car.vy):0;copChaseT=pv>=1.2?copChaseT+dt:0;   // игрок едет — копы снаружи бегут к машинам (cops.js)
    for(const c of cops)if(c.redeploy>0)c.redeploy-=dt;
    if(stars()>=1){let n=foot.filter(p=>!p.rb&&!p.soldier).length;const cap=LAW.foot_cap_by_stars[stars()];   // выходят, если игрок пешком в досягаемости или его машина стоит рядом; столкновения мало
      for(const c of cops){if(n>=cap)break;if(c.redeploy>0)continue;const d=Math.hypot(c.x-player.x,c.y-player.y),k=crewOf(c);
        const reach=player.car?pv<1.2&&!heliAir(player.car)&&d<200&&Math.abs(fwdOf(c))<2.2:d<COP.range&&Math.abs(fwdOf(c))<3.5;
        if(k>0&&reach&&rayClear(c.x,c.y,player.x,player.y)){deployCops(c,k);n+=k;}}}
    if(stars()>0){
      const seen=cops.some(c=>Math.hypot(c.x-player.x,c.y-player.y)<SEEN_D)||foot.some(p=>Math.hypot(p.x-player.x,p.y-player.y)<SEEN_D);
      if(seen)calm=0;else{calm+=dt;if(calm>LAW.lose_star_after_s[stars()]){wanted=Math.max(0,Math.floor(wanted)-1);calm=0;toast(t(wanted<1?'wanted.lost':'wanted.losing'),'#9fe39f',2);}}
      let near=false;const pspd=player.car?Math.hypot(player.car.vx,player.car.vy):0;
      // задержание только двумя способами: 1) игрок пешком, без оружия, 1–2 звезды, коп рядом (пеший или в машине);
      // 2) игрок в машине почти стоит, а у машины — пеший коп. Иначе полоски нет
      const dP=o=>sameLevel(o,player)?Math.hypot(o.x-player.x,o.y-player.y):1e9;   // задерживают только на том же уровне (world/levels.js)
      const pcD=player.car&&hasDoor(player.car)?player.car:null;let ds=1;
      if(pcD){const g=foot.find(p=>{if(p.grabC!==pcD||!sameLevel(p,player))return false;const d=doorPt(pcD,p.grabS,BOARD.stand);return Math.hypot(p.x-d[0],p.y-d[1])<BOARD.grab*1.5;});   // коп у двери тянет игрока наружу
        near=pspd<1.2&&!!g;if(g)ds=g.grabS;}
      else if(player.car)near=!heliAir(player.car)&&pspd<1.2&&foot.some(p=>dP(p)<player.car.spec.w/2+22);
      else near=stars()<=2&&player.gun==='fist'&&(foot.some(p=>dP(p)<26)||cops.some(c=>dP(c)<62&&Math.abs(fwdOf(c))<2.6));
      if(near&&!METRO_P)bustT+=dt;else bustT=0;     // в метро не задержать
      if(near&&pcD){pcD.doorS=ds;pcD.door=Math.max(pcD.door||0,Math.min(1,bustT/BOARD.open));}   // дверь открыта, пока тянут
      if(bustT>(player.car?2.6:1.4)){if(pcD)throwOut(ds);state='busted';stateT=3;bustT=0;if(player.car){player.car.driver=null;}}   // вытащили — кувырок и задержание
    }else{calm=0;bustT=0;}
  }
  if(state==='play'){updTaxi();updVig();updPara();updFF();}
  updGangCars();
  updShop();                                        // автомастерская: перекраска, ремонт, прозрачная крыша (repaint.js)
  // доставка угнанной машины
  if(state==='play'&&player.car&&!player.car.dead){
    const c=player.car,sp=Math.hypot(c.vx,c.vy);
    if(mission&&!(taxi&&taxi.stage==='ride')&&!vig&&!para&&!ffj&&Math.hypot(c.x-mission.x,c.y-mission.y)<60&&sp<4){
      const rew=DELIVERY.base+Math.round(Math.max(0,c.hp)/c.spec.hp*DELIVERY.per_condition)+c.spec.bonus;
      money+=rew;addFloat(c.x,c.y,'+$'+rew,'#6dff8a');toast(t('toast.delivered',{n:rew}),'#6dff8a');
      player.car=null;cars.splice(cars.indexOf(c),1);newMission();
    }
  }
  // частицы
  for(const p of parts){p.x+=p.vx*k;p.y+=p.vy*k;p.vx*=Math.pow(.93,k);p.vy*=Math.pow(.93,k);p.life-=dt;}
  parts=parts.filter(p=>p.life>0);
  if(decals.length>DECALS_MAX)decals.splice(0,decals.length-DECALS_MAX);   // следы шин, кровь, гарь: старые стираются
  for(const f of floats){f.y-=.7*k*(f.sz||16)/16;f.life-=dt;}   // мелкие реплики всплывают медленнее
  floats=floats.filter(f=>f.life>0);
  updObjects();                                     // сломанные объекты за краем экрана снова целые (objects.js)
  popT-=dt;if(popT<=0){population();popT=.5;
    const q=nearest(player.x,player.y),e=EDGES[q.e];streetName=q.d<e.hw+SW+UM(30)?e.name:streetName&&q.d<e.hw+SW+UM(120)?streetName:'';}
  toastT-=dt;carNameT-=dt;starCD=Math.max(0,starCD-dt);hurtFlash=Math.max(0,hurtFlash-dt);shake*=Math.pow(.85,k);
  // камера
  const sp=player.car?Math.hypot(player.car.vx,player.car.vy):0;
  const look=player.car?18:0;
  const tx=player.x+(player.car?player.car.vx*look:0),ty=player.y+(player.car?player.car.vy*look:0);
  cam.x+=(tx-cam.x)*Math.min(1,.12*k);cam.y+=(ty-cam.y)*Math.min(1,.12*k);
  const base=clamp(Math.min(VW,VH)/520,.62,1.25),auto=!camManual();   // ручной режим (колесо) — без автоприближения
  let tz=base*zoomMul*heliZoom()*camPreset()*(auto?autoZoomMul(sp):1-Math.min(.3,sp/22));
  if(auto)tz=attackerZoom(tz);
  cam.z+=(tz-cam.z)*Math.min(1,(auto&&tz>cam.z?.03:.08)*k);   // с автоприближением приближается мягче, чем отдаляется
  // кнопки
  const lc=t(player.car?'buttons.exit':'buttons.enter'),la=t(tankCar()||heliCar()?'buttons.fire':player.car?'buttons.handbrake':player.gun==='fist'?'buttons.punch':'buttons.fire');
  if(bCar.textContent!==lc)bCar.textContent=lc;if(bAct.textContent!==la)bAct.textContent=la;
  {const own=Object.keys(player.weapons).length>0,hc=!!heliCar(),d=own&&!player.car||hc?'block':'none',ids=ownedGuns(),lg=hc?t('buttons.rockets'):WEAPONS[ids[(ids.indexOf(player.gun)+1)%ids.length]].label.toLocaleUpperCase();   // на кнопке — какое оружие возьмём; в вертолёте — ракеты
    if(bGun.style.display!==d)bGun.style.display=d;if(bGun.textContent!==lg)bGun.textContent=lg;}
  {const cur=state==='play'&&((player.gun!=='fist'||mouse.alt)&&!player.car||hoseCar()||tankCar())?'crosshair':'';if(cv.style.cursor!==cur)cv.style.cursor=cur;}
  {const show=!!(taxi||(isTaxiCar(player.car)&&!player.car.dead)),lt=taxi?t('buttons.stop')+String.fromCharCode(10)+t('buttons.shift'):t('buttons.taxi'),d=show?'block':'none';
    if(bTaxi.style.display!==d)bTaxi.style.display=d;if(bTaxi.textContent!==lt){bTaxi.textContent=lt;bTaxi.style.whiteSpace='pre-line';}}
  {const lt=jobButton(),d=lt?'block':'none';if(bJob.style.display!==d)bJob.style.display=d;
    if(lt&&bJob.textContent!==lt){bJob.textContent=lt;bJob.style.whiteSpace='pre-line';bJob.style.background=para||isAmbulance(player.car)&&!ffj?'rgba(200,40,50,.65)':'rgba(220,100,20,.7)';}}
  {const show=!!(vig||isPatrolCar(player.car)),lt=vig?t('buttons.stop')+String.fromCharCode(10)+t('buttons.patrol'):t('buttons.patrol'),d=show?'block':'none';
    if(bVig.style.display!==d)bVig.style.display=d;if(bVig.textContent!==lt){bVig.textContent=lt;bVig.style.whiteSpace='pre-line';}}
}
