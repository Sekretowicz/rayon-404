// «Район 404» — подработка «грабитель» (по Burglary из GTA San Andreas).
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ГРАБИТЕЛЬ ----------
// Склады (два на Бутове: Чечёрский проезд, 25 и Академика Семёнова, 19) — гаражи с заездом, DEPOTS в world/buildings.js (props.service=burglar). Фургон — любой из jobs.json › burglar › vehicles, на складе он не стоит.
// Ночью (data/jobs.json › burglar › night_hours) в фургоне нажал Tab (или кнопку ГРАБИТЕЛЬ) — смена началась; склад нужен, чтобы продать товар. Конкретного магазина
// на карте нет: во время смены все продуктовые магазины (props.shop у дома карты) подсвечены, выбираешь любой. Фургон надо оставить подальше от входа (van_min_distance_m),
// чтобы не привлекать внимания. Подошёл пешком к двери — мини-игра «взлом сигнализации» (кликер: жми в зелёной зоне шкалы). Провал — розыск, пока не снят, взлом не начать.
// Взломал — в магазине от 2 до 5 ящиков (crates_per_store): они лежат внутри зала на свободном полу (магазины — только с интерьером, stores.js), меток над ящиками нет: берёшь по одному на F (скорость ниже, без стрельбы, ударов и посадки в машину), несёшь
// к задним дверям фургона, F ещё раз — бросить ящик. В фургон влезает van_capacity ящиков: полный — едь на склад, остаток заберёшь после продажи.
// Силовик увидел тебя с ящиком — сперва подходит и интересуется (cop_warn_s секунд бросить ящик), не бросил — розыск; бросил — стоит рядом cop_linger_s секунд и уходит.
// Наступило утро (morning_hour) — на склад осталось sell_time_s секунд: заехал и встал — товар продан (цена за ящик + надбавка за магазин),
// не успел — конфискован. Заехать на склад с товаром можно и ночью: продашь и поедешь дальше. Числа — data/jobs.json › burglar.
let burg=null,burgCrates=[];                          // burgCrates — ящики на земле (в зале и брошенные): {x, y, a, s — магазин}
const isBurgVan=c=>!!(c&&BURG.vehicles.includes(c.type)&&!c.dead&&c.burnT<0);   // обычный фургон (jobs.json › burglar › vehicles)
const burgBusy=()=>!!(burg&&burg.mg);                 // идёт взлом: игрок стоит и жмёт
const burgMorning=()=>(CLOCK.h-BURG.morning+24)%24<12;   // с morning_hour и ещё 12 часов — «утро/день»
const burgShops=()=>buildings.filter(b=>b.sint);   // цели — только магазины с интерьером (js/stores.js, props.service=store)
// вход — у двери магазина, снаружи (ящики лежат внутри зала)
function burgEntrance(b){
  if(b.ent)return b.ent;
  const S=b.sint,o=BURG.off+4;
  return b.ent={x:S.door[0]+S.nx*o,y:S.door[1]+S.ny*o,a:Math.atan2(S.ny,S.nx),px:-S.ny,py:S.nx};
}
const burgOpenOf=b=>burg.open.find(o=>o.b===b);        // вскрытый магазин: {b, e (вход), left (ящиков не в фургоне)}
const burgVanClose=()=>!!(burg&&burg.open.some(o=>Math.hypot(burg.car.x-o.e.x,burg.car.y-o.e.y)<BURG.vanMin));   // фургон у входа вскрытого магазина: ни грузить, ни брать нельзя
const burgFull=()=>!!burg&&burg.loaded>=BURG.cap;      // фургон полон — на склад
const burgShopsLeft=()=>burgShops().filter(b=>!burg.done.has(b.id||b));   // не обчищенные (в том числе уже вскрытые)
// магазин, у двери которого стоит игрок (вход — в пределах alarm_radius_m), ещё не обчищенный
function burgShopAt(x,y){
  for(const b of burgShopsLeft()){if(burgOpenOf(b))continue;if(Math.hypot(b.cx-x,b.cy-y)>b.rad*1.6+BURG.alarmR+60)continue;
    const e=burgEntrance(b);if(Math.hypot(x-e.x,y-e.y)<BURG.alarmR)return b;}
  return null;}
function burgStart(c){
  if(!burgShops().length){toast(t('burglar.no_shops'),'#ccc',2.4);return;}
  burg={car:c,open:[],carry:null,store:null,loaded:0,stores:0,unsold:0,done:new Set(),back:BURG.back,mg:null,morning:false,noMore:false,sellT:0,failed:false,sus:null,vanWarn:0,fullWarn:0};
  c.burgVan=c.burgSeen=true;                         // фургон смены не пропадает вдали (population.js)
  toast(t('burglar.started'),'#c9a0ff',3);
}
function burgEnd(msg,col){
  if(!burg)return;
  burg.car.burgVan=false;player.crate=false;burgCrates.length=0;burg=null;
  if(msg){toast(msg,col||'#ccc',3);saveAuto('job');}
}
const burgFail=msg=>burgEnd(msg,'#ff6b6b');
function toggleBurg(){                               // Tab / кнопка ГРАБИТЕЛЬ
  if(state!=='play')return;
  if(burg){burgEnd(t('burglar.over'),'#ccc');return;}
  if(!isBurgVan(drivenCar())){toast(t('burglar.need_van'),'#ccc',2);return;}
  if(!burgNight()){toast(t('burglar.only_night',{a:BURG.night[0],b:BURG.night[1]}),'#c9a0ff',3);return;}
  burgStart(player.car);
}
// ---------- взлом сигнализации ----------
function burgStartMg(){
  burg.mg={t:0,pos:0,dir:1,hits:0,miss:0,zone:.5,flash:0,ok:true};
  burgZone(burg.mg);player.step=0;
}
function burgZone(g){                                // новая зелёная зона — не на бегунке
  const h=BURG.zone/2;for(let i=0;i<8;i++){g.zone=h+R()*(1-BURG.zone);if(Math.abs(g.zone-g.pos)>.3)break;}
}
function burgClick(){                                // пробел / клик / тап
  const g=burg&&burg.mg;if(!g)return;
  if(Math.abs(g.pos-g.zone)<=BURG.zone/2){
    g.hits++;g.flash=.25;g.ok=true;burgZone(g);if(g.hits>=BURG.hits)burgAlarmOff();
  }else{
    g.miss++;g.flash=.25;g.ok=false;shake=Math.max(shake,2.5);if(g.miss>=BURG.maxMiss)burgAlarmFail();
  }
}
// ящики внутри магазина: на свободном полу, не у стен, не у двери, вразброс; не хватило места — послабляем требования
function burgStoreCrates(b,n){
  const S=b.sint,segs=b.hollow.segs,wm=segs[0].m,out=[];
  const ok=(x,y,inset,doorMin,gap)=>{
    if(!inPoly(b.pts,x,y)||solidCircle(x,y,8))return false;
    if(Math.hypot(x-S.door[0],y-S.door[1])<doorMin)return false;
    for(const g of segs)if(segD(x,y,g)<wm+inset)return false;
    for(const q of out)if(Math.hypot(x-q.x,y-q.y)<gap)return false;
    return true;};
  for(const k of[1,.6,.3,0])for(let i=0;i<400&&out.length<n;i++){
    const x=b.cx+(R()*2-1)*b.rad,y=b.cy+(R()*2-1)*b.rad;
    if(ok(x,y,BURG.inset*k+2,BURG.doorMin*k,BURG.gap*Math.max(k,.5)))out.push({x,y,a:R()*PI*2});}
  return out;
}
function burgAlarmOff(){
  const b=burg.store;burg.mg=null;
  const n=BURG.crates[0]+(R()*(BURG.crates[1]-BURG.crates[0]+1)|0);   // сколько ящиков в этом магазине — случайно
  const cr=burgStoreCrates(b,n);for(const q of cr)q.s=b;burgCrates.push(...cr);
  burg.open.push({b,e:burgEntrance(b),left:cr.length});burg.store=null;
  toast(t('burglar.alarm_ok'),'#6dff8a',3);
}
function burgAlarmFail(){
  burg.mg=null;burg.failed=true;shake=Math.max(shake,8);panic(player.x,player.y,250);
  wantedAtLeast(BURG.failStars);toast(t('burglar.alarm_fail'),'#ff6b6b',3.2);
}
// ---------- склад: свет, крыша, старт смены, продажа ----------
// доставленные на склад ящики копятся между сменами и играми (r404burgCrates); набрал порог из jobs.json › rewards — награда «по-македонски»
function burgCountCrates(n){
  const was=burgCratesTotal;burgCratesTotal+=n;try{localStorage.setItem('r404burgCrates',burgCratesTotal);}catch(_){}
  if(shiftLevelDone('burglar',burgCratesTotal,was))saveAuto('burglar');   // «уровень» грабителя — число сданных ящиков; награда — data/jobs.json › rewards
}
function burgSell(S){
  const n=burg.loaded,pay=n*BURG.price+burg.unsold*BURG.bonus;
  money+=pay;addFloat(burg.car.x,burg.car.y-20,'+$'+pay,'#6dff8a');
  burg.loaded=0;burg.unsold=0;if(n>0)burgCountCrates(n);
  if(burg.morning||burg.noMore){burgEnd(t('burglar.sold_end',{c:n,n:pay}),'#6dff8a');return;}
  toast(t('burglar.sold',{c:n,n:pay}),'#6dff8a',3);
}
function updDepots(){
  for(const S of DEPOTS.concat(IDLEBAYS)){const cfg=S.cfg,fade=dt/cfg.roof_fade_s,inside=inShop(S,player.x,player.y,-S.wt);
    S.roofA=clamp(S.roofA+(inside?-fade:fade),cfg.roof_alpha,1);}
  const c=drivenCar();
  if(!c||c.dead||state!=='play')return;
  const S=DEPOTS.find(q=>inShop(q,c.x,c.y,-q.wt-UM(40)));
  if(!S)return;
  if(!carCorners(c).every(p=>inShop(S,p[0],p[1],1))||Math.hypot(c.vx,c.vy)>.5)return;
  if(burg&&burg.car===c&&burg.loaded>0){burgSell(S);return;}
}
// ---------- ход смены ----------
function updBurg(){
  updDepots();
  const c=drivenCar();
  if(!burg){if(isBurgVan(c)&&!c.burgSeen){c.burgSeen=true;toast(t(isCoarse()?'burglar.hint_touch':'burglar.hint_keys'),'#c9a0ff',3.2);}return;}
  const A=burg.car;
  if(A.dead||A.burnT>0||A.sink||!cars.includes(A)){burgFail(t('burglar.van_lost'));return;}
  // утро: новых магазинов нет — на склад
  if(!burg.morning&&burgMorning()){
    if(!burg.loaded&&!player.crate){burgEnd(t('burglar.morning_empty'),'#ccc');return;}
    Object.assign(burg,{morning:true,sellT:BURG.sellT,mg:null});toast(t('burglar.morning',{n:BURG.sellT}),'#ffd23a',4);}
  if(burg.morning){burg.sellT-=dt;if(burg.sellT<=0){burgFail(t('burglar.timeout'));return;}}
  // слишком долго вдали от фургона (без ящика в руках)
  const away=c?c!==A:Math.hypot(player.x-A.x,player.y-A.y)>BURG.away;
  if(away&&!player.crate){burg.back-=dt;if(burg.back<=0){burgFail(t('burglar.abandoned'));return;}}else burg.back=BURG.back;
  if(burg.failed&&stars()===0){burg.failed=false;toast(t('burglar.alarm_retry'),'#9fe39f',3);}
  const foot=!c&&!JACK&&!player.lie&&!player.up;
  // взлом: подошёл пешком к двери любого подсвеченного магазина, без розыска, фургон не у входа и не полон
  if(!burg.morning&&!burg.noMore){   // можно ломать следующий магазин, пока не вынесены ящики из прежних
    if(burg.mg){const g=burg.mg;g.t+=dt;g.flash=Math.max(0,g.flash-dt);g.pos+=g.dir*BURG.speed*dt;
      if(g.pos>1){g.pos=1;g.dir=-1;}else if(g.pos<0){g.pos=0;g.dir=1;}
      if(g.t>=BURG.alarmT)burgAlarmFail();}
    else if(foot&&!player.crate&&stars()===0){const b=burgShopAt(player.x,player.y);
      if(b){const e=burgEntrance(b);burg.vanWarn-=dt;burg.fullWarn-=dt;
        if(burgFull()){if(burg.fullWarn<=0){burg.fullWarn=4;toast(t('burglar.van_full'),'#ffb27a',2.6);}}
        else if(Math.hypot(A.x-e.x,A.y-e.y)<BURG.vanMin){if(burg.vanWarn<=0){burg.vanWarn=4;toast(t('burglar.van_close'),'#ffb27a',2.8);}}
        else{burg.store=b;burgStartMg();}}}
  }
  burgCopWatch();
  if(!foot)return;
  // ящики: берутся на F (burgF), несём к задним дверям фургона; влезает van_capacity штук
  if(player.crate){
    const ca=Math.cos(A.a),sa=Math.sin(A.a),rx=A.x-ca*(A.spec.w/2+5),ry=A.y-sa*(A.spec.w/2+5);
    if(Math.hypot(player.x-rx,player.y-ry)<(BURG.loadR+A.spec.h*.3)*2.2)kickRear(A,.6);   // несём ящик — двери открываются заранее
    if(Math.hypot(player.x-rx,player.y-ry)<BURG.loadR+A.spec.h*.3){
      if(burgVanClose()){burg.vanWarn-=dt;if(burg.vanWarn<=0){burg.vanWarn=4;toast(t('burglar.van_close'),'#ffb27a',2.8);}}
      else if(burgFull()){burg.fullWarn-=dt;if(burg.fullWarn<=0){burg.fullWarn=4;toast(t('burglar.van_full'),'#ffb27a',2.6);}}
      else{kickRear(A);player.crate=false;burg.loaded++;addFloat(rx,ry-14,'+1','#ffd23a');puff(rx,ry,'#b98a4e',5,2,.4,3);
        const o=burgOpenOf(burg.carry);if(o)o.left--;burg.carry=null;
        toast(t('burglar.loaded',{n:burg.loaded}),'#ffd23a',1.6);}}
  }
  // магазин вынесен подчистую (все его ящики уже в фургоне)
  for(const o of burg.open.filter(o=>o.left<=0)){
    burg.open.splice(burg.open.indexOf(o),1);burg.done.add(o.b.id||o.b);burg.stores++;burg.unsold++;
    if(!burg.morning&&burgShopsLeft().length)toast(t(burgFull()?'burglar.store_done_full':'burglar.store_done',{c:burg.loaded}),'#6dff8a',3);
    else{burg.noMore=!burg.morning;toast(t(burg.morning?'burglar.store_done_morning':'burglar.no_more'),'#6dff8a',3.2);}
  }
}
// ---------- ящик на F: поднять / бросить ----------
const burgCrateNear=()=>{let bi=-1,bd=BURG.pickR*1.4;
  for(let i=0;i<burgCrates.length;i++){const d=Math.hypot(player.x-burgCrates[i].x,player.y-burgCrates[i].y);if(d<bd){bd=d;bi=i;}}return bi;};
function burgF(){                                    // true — F обработана (toggleCar в player.js)
  if(!burg)return false;
  if(player.crate){                                  // бросить ящик под ноги
    let x=player.x+Math.cos(player.a)*11,y=player.y+Math.sin(player.a)*11;if(solidCircle(x,y,5)){x=player.x;y=player.y;}
    burgCrates.push({x,y,a:player.a+(R()-.5)*.5,s:burg.carry});player.crate=false;burg.carry=null;toast(t('burglar.crate_dropped'),'#ffd23a',1.4);return true;}
  if(player.car||JACK||player.lie||player.up)return false;
  const i=burgCrateNear();if(i<0)return false;
  if(burgVanClose()){toast(t('burglar.van_close'),'#ffb27a',2.8);return true;}   // фургон придётся отогнать
  burg.carry=burgCrates[i].s;burgCrates.splice(i,1);player.crate=true;toast(t('burglar.crate_taken'),'#ffd23a',1.8);return true;}
// ---------- внимание копа: заметил ящик — сначала подходит и спрашивает, потом звёзды ----------
// burg.sus = {src (силовик или патрульная машина), k:'warn'|'linger', t, lost}
function burgCopWatch(){
  let s=burg.sus;
  if(stars()>0){burg.sus=null;return;}               // уже розыск — дальше обычная логика силовиков
  const who=player.crate?copWitnessWho(player.x,player.y,s?BURG.noticeR*1.5:BURG.noticeR):null;   // заметить — только вблизи, уже заметивший не теряет из вида чуть дальше
  if(who){
    if(!s){s=burg.sus={src:who,k:'warn',t:BURG.warnT,lost:0};toast(t('burglar.cop_notice'),'#ffd23a',2.6);addFloat(who.x,who.y-16,'?','#ffd23a',20);}
    else if(s.k==='linger'){s.k='warn';s.t=BURG.rewarnT;toast(t('burglar.cop_again'),'#ff9a3a',2.2);}
    s.src=who;s.lost=0;
    if(s.k==='warn'){s.t-=dt;if(s.t<=0){burg.sus=null;wantedAtLeast(BURG.seenStars);toast(t('burglar.seen'),'#ff6b6b',2.6);}}
    return;}
  if(!s)return;
  if(s.k==='warn'){                                  // ящик ещё в руках, но коп потерялся из вида — недолго ждём, потом забываем
    if(player.crate){s.lost+=dt;if(s.lost>2)burg.sus=null;return;}
    s.k='linger';s.t=BURG.lingerT;toast(t('burglar.cop_ok'),'#9fe39f',2.2);return;}
  s.t-=dt;if(s.t<=0)burg.sus=null;}
// updCop (cops.js): заинтересовавшийся силовик идёт к игроку, останавливается и смотрит на него, пока не уйдёт
function burgCopHold(p,k){
  const s=burg&&burg.sus;if(!s||s.src!==p||stars()>0||state!=='play'||p.dead)return false;
  p.aim=false;if(p.beat)p.e=-1;p.a=Math.atan2(player.y-p.y,player.x-p.x);
  if(Math.hypot(player.x-p.x,player.y-p.y)>BURG.copStop)copStep(p,player.x,player.y,1.3,k);
  return true;}
// ---------- подсказки, HUD, цели ----------
function burgHud(){
  let s=t('burglar.hud')+' · '+t('burglar.status',{c:burg.loaded,m:BURG.cap,s:burg.stores})+(akimboOn(BURG.ak.gun)?'':' · '+t('burglar.stolen',{c:burgCratesTotal,m:BURG.ak.crates}))+(player.crate?' · '+t('burglar.in_hands'):''),col='#c9a0ff';
  if(burg.morning){s+=' · '+t('burglar.sell_in',{n:fmtTime(burg.sellT)});if(burg.sellT<20&&(time*4|0)%2)col='#ff6b6b';}
  if(stars()>0&&!burg.open.length&&!burg.morning)s+=' · '+t('burglar.clear_wanted');
  if(burg.back<BURG.back){s+=' · '+t('burglar.return',{n:Math.ceil(burg.back)});if((time*4|0)%2)col='#ff6b6b';}
  return[s,col];
}
function burgHint(){
  if(burg){
    if(burg.mg)return isCoarse()?'burg_mg_touch':'burg_mg_keys';
    if(burg.morning||burg.noMore)return player.crate?'burg_load':'burg_sell';
    if(player.crate)return burgFull()?'burg_drop':'burg_load';
    if(burgFull())return'burg_full';
    if(burgCrates.length&&burgCrateNear()>=0)return'burg_take';
    if(burg.open.length)return'burg_carry';
    return stars()>0?'burg_wanted':'burg_go';
  }
  return isBurgVan(drivenCar())?(isCoarse()?'burg_touch':'burg_keys'):'';
}
// метки: фургон (несём ящик), склад (утро, фургон полон или есть товар). Магазины — не метки, а подсветка зданий (burgShopsLeft, drawBurgPointers)
function burgTargets(){
  const T=[];
  if(!burg)return T;
  if(player.crate)T.push({x:burg.car.x,y:burg.car.y,col:'#6dff8a',car:true,label:'',pin:t('burglar.van_pin')});
  if(burg.morning||burg.noMore||burgFull()||(burg.loaded>0&&!player.crate&&!burgCrates.length)){const S=burgDepotNear(player.x,player.y);
    if(S)T.push({x:S.apron[0],y:S.apron[1],col:'#b36bff',car:true,label:t('burglar.depot_marker'),pin:t('burglar.depot_pin'),depot:true});}
  return T;
}
const burgDepotNear=(x,y)=>{let best=null,bd=1e18;for(const S of DEPOTS){const d=Math.hypot(S.apron[0]-x,S.apron[1]-y);if(d<bd){bd=d;best=S;}}return best;};
// ---------- рисование ----------
function drawCrate(x,y,a,s=1){
  ctx.save();ctx.translate(x,y);ctx.rotate(a);ctx.scale(s,s);
  ctx.fillStyle='rgba(0,0,0,.25)';ctx.fillRect(-4.2,-3.6,9.6,9.6);
  ctx.fillStyle='#b98a4e';ctx.fillRect(-5.5,-5.5,11,11);ctx.strokeStyle='#6b4a26';ctx.lineWidth=1;ctx.strokeRect(-5.5,-5.5,11,11);
  ctx.beginPath();ctx.moveTo(-5.5,-1.8);ctx.lineTo(5.5,-1.8);ctx.moveTo(-5.5,1.8);ctx.lineTo(5.5,1.8);ctx.stroke();
  ctx.fillStyle='#d9b374';ctx.fillRect(-4.6,-4.6,9.2,2);ctx.restore();
}
function drawBurgCrates(){for(const q of burgCrates)drawCrate(q.x,q.y,q.a);}
// ящик в руках игрока (рисуется внутри drawPed, ось +x — вперёд, масштаб PED_S уже применён)
function drawCarriedCrate(shirt,skin){
  ctx.strokeStyle=shirt;ctx.lineWidth=2.6;ctx.lineCap='round';ctx.beginPath();
  for(const y of[-4.4,4.4]){ctx.moveTo(-.5,y);ctx.lineTo(8,y*.95);}ctx.stroke();
  ctx.fillStyle='#b98a4e';ctx.fillRect(5,-5.6,11,11.2);ctx.strokeStyle='#6b4a26';ctx.lineWidth=.9;ctx.strokeRect(5,-5.6,11,11.2);
  ctx.beginPath();ctx.moveTo(5,-1.9);ctx.lineTo(16,-1.9);ctx.moveTo(5,1.9);ctx.lineTo(16,1.9);ctx.stroke();
  ctx.fillStyle='#d9b374';ctx.fillRect(5.8,-4.8,9.4,2);
  ctx.fillStyle=skin;ctx.beginPath();ctx.arc(8,-5.4,2.1,0,7);ctx.arc(8,5.4,2.1,0,7);ctx.fill();
}
// подсветка магазинов (пока смена идёт, магазины видны на фоне других зданий): контур крыши, лампа сигнализации у входа, у ближнего — круг «фургон не ставить»
function drawBurgShops(){
  const z=cam.z,hw=VW/2/z+200,hh=VH/2/z+200,pulse=.55+Math.sin(time*4)*.25;
  ctx.save();ctx.lineJoin='round';
  const lit=!(burg.morning||burg.noMore||burgFull());
  for(const b of lit?burgShopsLeft():[]){if(Math.abs(b.cx-cam.x)>hw||Math.abs(b.cy-cam.y)>hh)continue;
    const kk=.075*b.hgt,ox=(b.cx-cam.x)*kk,oy=(b.cy-cam.y)*kk;
    ctx.beginPath();b.pts.forEach((q,i)=>i?ctx.lineTo(q[0]+ox,q[1]+oy):ctx.moveTo(q[0]+ox,q[1]+oy));ctx.closePath();
    ctx.fillStyle=`rgba(255,180,58,${pulse*.22})`;ctx.fill();ctx.strokeStyle=`rgba(255,180,58,${pulse})`;ctx.lineWidth=4;ctx.stroke();
    const e=burgEntrance(b);
    if(!burgOpenOf(b)){ctx.fillStyle=(time*5|0)%2?'#ff3a3a':'#7a1a1a';ctx.beginPath();ctx.arc(e.x,e.y,2.6,0,7);ctx.fill();
      if(Math.hypot(player.x-e.x,player.y-e.y)<BURG.vanMin*1.6){   // рядом с дверью: где фургон ставить нельзя
        ctx.setLineDash([8,6]);ctx.lineWidth=2;ctx.strokeStyle=Math.hypot(burg.car.x-e.x,burg.car.y-e.y)<BURG.vanMin?'rgba(255,90,90,.9)':'rgba(120,255,150,.7)';
        ctx.beginPath();ctx.arc(e.x,e.y,BURG.vanMin,0,7);ctx.stroke();ctx.setLineDash([]);}}}
  for(const o of burg.open){const e=o.e;   // магазин вскрыт: круг не отпускает, пока ящики не вынесены
    ctx.setLineDash([8,6]);ctx.lineWidth=2;ctx.strokeStyle=Math.hypot(burg.car.x-e.x,burg.car.y-e.y)<BURG.vanMin?'rgba(255,90,90,.9)':'rgba(120,255,150,.7)';
    ctx.beginPath();ctx.arc(e.x,e.y,BURG.vanMin,0,7);ctx.stroke();ctx.setLineDash([]);}
  ctx.restore();
}
// после света: указатели (видны и ночью)
function drawBurgPointers(){
  if(!burg)return;
  drawBurgShops();
  for(const g of burgTargets()){
    if(g.depot){drawMarker(g.x,g.y,g.col,g.label);}
    else{const y=g.y-(g.car?32:20)+Math.sin(time*6)*3;
      ctx.fillStyle=g.col;ctx.strokeStyle='#000';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(g.x,y+9);ctx.lineTo(g.x-7,y-3);ctx.lineTo(g.x+7,y-3);ctx.closePath();ctx.fill();ctx.stroke();}}
}
// мини-игра: шкала с бегунком, зелёная зона, попадания и промахи, время (экранные координаты)
function drawBurgHud(){
  const g=burg&&burg.mg;if(!g)return;
  const W=Math.min(380,VW-40),x=VW/2-W/2,y=VH*.58,H=30;
  ctx.save();ctx.textAlign='center';
  ctx.fillStyle='rgba(8,8,14,.78)';rr(x-14,y-56,W+28,H+106,10);ctx.fill();
  ctx.font='900 17px system-ui';outlined(t('burglar.alarm_title'),VW/2,y-32,'#ff7a7a',3);
  ctx.fillStyle='#262630';ctx.fillRect(x,y,W,H);
  ctx.fillStyle='rgba(80,230,120,.9)';ctx.fillRect(x+(g.zone-BURG.zone/2)*W,y,BURG.zone*W,H);
  ctx.strokeStyle='#000';ctx.lineWidth=2;ctx.strokeRect(x,y,W,H);
  const px=x+g.pos*W;ctx.fillStyle=g.flash>0?(g.ok?'#9dffb4':'#ff6b6b'):'#fff';ctx.fillRect(px-3,y-6,6,H+12);
  for(let i=0;i<BURG.hits;i++){ctx.fillStyle=i<g.hits?'#6dff8a':'rgba(255,255,255,.2)';ctx.beginPath();ctx.arc(VW/2+(i-(BURG.hits-1)/2)*20,y+H+16,6,0,7);ctx.fill();}
  for(let i=0;i<BURG.maxMiss;i++){ctx.fillStyle=i<g.miss?'#ff4a4a':'rgba(255,255,255,.2)';ctx.font='900 13px system-ui';ctx.fillText('✖',VW/2+(i-(BURG.maxMiss-1)/2)*20,y+H+38);}
  const k=clamp(1-g.t/BURG.alarmT,0,1);ctx.fillStyle='rgba(255,255,255,.18)';ctx.fillRect(x,y+H+46,W,5);ctx.fillStyle=k<.3?'#ff6b6b':'#ffd23a';ctx.fillRect(x,y+H+46,W*k,5);
  ctx.font='bold 13px system-ui';outlined(t(isCoarse()?'burglar.mg_touch':'burglar.mg_keys'),VW/2,y-12,'#e6e6e6',3);
  ctx.restore();
}
// склад изнутри (оси «от ворот», см. repaint.js › drawOneShopFloor): штабеля ящиков у стен и бокс для продажи
function drawDepotProps(S){
  const{U,V,wt}=S,iu=U-wt,iv=V-wt,bu=S.bayU,bl=Math.min(iu*.75,40),bw=Math.min(iv*.8,24);
  // в маленьком кармане — только штабеля ящиков в задних углах и у боковых стен
  for(const sg of[-1,1]){drawCrate(-iu+5,sg*(iv-5),0,.8);drawCrate(-iu+5,sg*(iv-14),.1,.7);drawCrate(-iu+15,sg*(iv-5),-.1,.7);}
  // бокс разгрузки: жёлтая пунктирная рамка; зелёная, когда можно продавать
  ctx.setLineDash([6,4]);ctx.lineWidth=2.5;ctx.strokeStyle='#e8b923';ctx.strokeRect(bu-bl-4,-bw-4,2*bl+8,2*bw+8);ctx.setLineDash([]);
  const sell=burg&&burg.loaded>0;
  ctx.strokeStyle=sell?`rgba(90,255,140,${.45+.35*Math.sin(time*5)})`:`rgba(180,110,255,${.3+.25*Math.sin(time*4)})`;ctx.lineWidth=3;ctx.strokeRect(bu-bl-8,-bw-8,2*bl+16,2*bw+16);
}

// ---------- смена в реестре (js/missions/registry.js) ----------
function burgMapPins(){                              // фургон и склад — по целям; пока смена идёт, подсвечены все магазины
  if(!burg)return[];
  const P=burgTargets().filter(g=>!g.depot).map(g=>({x:g.x,y:g.y,kind:'van'}));
  if(!burg.morning&&!burg.noMore&&!burgFull())for(const b of burgShopsLeft())P.push({x:b.cx,y:b.cy,kind:'store'});
  return P;
}
registerShift({id:'burglar',car:isBurgVan,color:'rgba(120,60,180,.7)',
  active:()=>!!burg,toggle:toggleBurg,stop:burgEnd,tick:updBurg,hud:burgHud,label:()=>t('buttons.burglar'),
  hint:burgHint,targets:burgTargets,pointers:drawBurgPointers,mapPins:burgMapPins});
