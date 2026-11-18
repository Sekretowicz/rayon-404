// «Район 404» — подработка «грабитель» (по Burglary из GTA San Andreas).
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ГРАБИТЕЛЬ ----------
// Склад — дом карты с props.service=burglar (гараж с заездом, DEPOTS в world/buildings.js; на Бутове — Чечёрский проезд, 25).
// Ночью (data/jobs.json › burglar › night_hours) заехал на фургоне внутрь и встал — смена началась. Цель — продуктовый магазин
// (props.shop у дома карты): подошёл пешком к двери — мини-игра «взлом сигнализации» (кликер: жми в зелёной зоне шкалы). Провал —
// розыск, пока не снят, взлом не начать. Взломал — у входа ящики: берёшь по одному (скорость ниже, без стрельбы, ударов и посадки в
// машину) и несёшь к задним дверям фургона. Силовик увидел тебя с ящиком — розыск. Вынес всё — следующий магазин.
// Наступило утро (morning_hour) — на склад осталось sell_time_s секунд: заехал и встал — товар продан (цена за ящик + надбавка за магазин),
// не успел — конфискован. Заехать на склад с товаром можно и ночью: продашь и поедешь дальше. Числа — data/jobs.json › burglar.
let burg=null,burgCrates=[];                          // burgCrates — ящики на земле у входа: {x, y, a}
const isBurgVan=c=>!!(c&&c.type===BURG.vehicle&&!c.dead&&c.burnT<0);
const burgBusy=()=>!!(burg&&burg.mg);                 // идёт взлом: игрок стоит и жмёт
const burgMorning=()=>(CLOCK.h-BURG.morning+24)%24<12;   // с morning_hour и ещё 12 часов — «утро/день»
const burgShops=()=>buildings.filter(b=>b.store&&BURG.tags.includes(b.store));
// вход: от центра дома к ближайшей дороге до границы дома, чуть наружу; ящики — рядком вдоль стены
function burgEntrance(b){
  if(b.ent)return b.ent;
  const q=nearest(b.cx,b.cy);let dx=q.x-b.cx,dy=q.y-b.cy;const m=Math.hypot(dx,dy)||1;dx/=m;dy/=m;
  const ca=Math.cos(b.a),sa=Math.sin(b.a),inside=(x,y)=>{const ax=x-b.cx,ay=y-b.cy;
    return Math.abs(ax*ca+ay*sa)<b.hw&&Math.abs(-ax*sa+ay*ca)<b.hh&&(!b.poly||inPoly(b.pts,x,y));};
  let r=0;while(r<b.rad*1.5&&inside(b.cx+dx*r,b.cy+dy*r))r+=2;
  let o=BURG.off+4,x=b.cx+dx*(r+o),y=b.cy+dy*(r+o);
  for(let i=0;i<5&&solidCircle(x,y,7);i++){o+=10;x=b.cx+dx*(r+o);y=b.cy+dy*(r+o);}
  return b.ent={x,y,a:Math.atan2(dy,dx),px:-dy,py:dx};
}
// следующий магазин: случайный из target_pool ближайших необчищенных (в пределах target_distance_m, иначе — просто ближайших)
function burgNext(){
  const from=player.car||player,all=burgShops().filter(b=>!burg.done.has(b.id||b)),
    D=b=>Math.hypot(b.cx-from.x,b.cy-from.y);
  let list=all.filter(b=>D(b)>=BURG.dist[0]&&D(b)<=BURG.dist[1]);if(!list.length)list=all;
  list.sort((a,b)=>D(a)-D(b));list=list.slice(0,BURG.pool);
  if(!list.length)return false;
  const b=pickOne(list);burg.store=b;burg.ent=burgEntrance(b);burg.stage='go';burg.failed=false;
  return true;
}
function burgStart(c){
  burg={car:c,stage:'go',store:null,ent:null,loaded:0,stores:0,unsold:0,done:new Set(),back:BURG.back,mg:null,morning:false,noMore:false,sellT:0,failed:false};
  if(!burgNext()){burg=null;toast(t('burglar.no_shops'),'#ccc',2.4);return;}
  c.burgVan=c.burgSeen=true;                         // фургон смены не пропадает вдали (population.js)
  toast(t('burglar.started'),'#c9a0ff',3);
}
function burgEnd(msg,col){
  if(!burg)return;
  burg.car.burgVan=false;player.crate=false;burgCrates.length=0;burg=null;
  if(msg)toast(msg,col||'#ccc',3);
}
const burgFail=msg=>burgEnd(msg,'#ff6b6b');
function toggleBurg(){                               // Tab / кнопка ГРАБИТЕЛЬ
  if(state!=='play')return;
  if(burg){burgEnd(t('burglar.over'),'#ccc');return;}
  if(!isBurgVan(player.car)){toast(t('burglar.need_van'),'#ccc',2);return;}
  toast(burgNight()?t('burglar.how_to_start'):t('burglar.only_night',{a:BURG.night[0],b:BURG.night[1]}),'#c9a0ff',2.6);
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
function burgAlarmOff(){
  burg.mg=null;burg.stage='carry';
  const e=burg.ent,n=BURG.crates[0]+(R()*(BURG.crates[1]-BURG.crates[0]+1)|0);
  burgCrates.length=0;
  for(let i=0;i<n;i++){const s=(i-(n-1)/2)*11;burgCrates.push({x:e.x+e.px*s,y:e.y+e.py*s,a:e.a+(R()-.5)*.3});}
  toast(t('burglar.alarm_ok',{n}),'#6dff8a',3);
}
function burgAlarmFail(){
  burg.mg=null;burg.failed=true;shake=Math.max(shake,8);panic(player.x,player.y,250);
  wantedAtLeast(BURG.failStars);toast(t('burglar.alarm_fail'),'#ff6b6b',3.2);
}
// ---------- склад: свет, крыша, старт смены, продажа ----------
function burgSell(S){
  const n=burg.loaded,pay=n*BURG.price+burg.unsold*BURG.bonus;
  money+=pay;addFloat(burg.car.x,burg.car.y-20,'+$'+pay,'#6dff8a');
  burg.loaded=0;burg.unsold=0;
  if(burg.morning||burg.noMore){burgEnd(t('burglar.sold_end',{c:n,n:pay}),'#6dff8a');return;}
  toast(t('burglar.sold',{c:n,n:pay}),'#6dff8a',3);
}
function updDepots(){
  for(const S of DEPOTS){const cfg=S.cfg,fade=dt/cfg.roof_fade_s,inside=inShop(S,player.x,player.y,-S.wt);
    S.roofA=clamp(S.roofA+(inside?-fade:fade),cfg.roof_alpha,1);}
  const c=player.car;
  if(!c||c.dead||state!=='play')return;
  const S=DEPOTS.find(q=>inShop(q,c.x,c.y,-q.wt-UM(40)));
  if(!S){c.burgHint=false;return;}
  if(!carCorners(c).every(p=>inShop(S,p[0],p[1],1))||Math.hypot(c.vx,c.vy)>.5)return;
  if(burg&&burg.car===c&&burg.loaded>0){burgSell(S);return;}
  if(c.burgHint)return;c.burgHint=true;              // остальное — один раз за заезд
  if(burg)return;
  if(!isBurgVan(c)){toast(t('burglar.need_van'),'#ccc',2.4);return;}
  if(!burgNight()){toast(t('burglar.only_night',{a:BURG.night[0],b:BURG.night[1]}),'#c9a0ff',3);return;}
  burgStart(c);
}
// у каждого склада в боксе стоит фургон: угнали или разбили — новый появляется, когда игрок далеко (как скорые у больниц)
function depotCars(force){
  DEPOTS.forEach((S,i)=>{
    if(cars.some(c=>c.depotCar===i&&!c.dead))return;
    const p=S.w(S.bayU,0),d=Math.hypot(p[0]-player.x,p[1]-player.y);
    if(!force&&d<900||d>1700)return;
    if(cars.some(c=>Math.hypot(c.x-p[0],c.y-p[1])<SPECS[BURG.vehicle].w*.8))return;
    const c=makeCar(BURG.vehicle,p[0],p[1],S.rot,null);c.depotCar=i;cars.push(c);});
}
// ---------- ход смены ----------
function updBurg(){
  updDepots();
  const c=player.car;
  if(!burg){if(isBurgVan(c)&&!c.burgSeen&&!c.burgHint){c.burgSeen=true;toast(t(isCoarse()?'burglar.hint_touch':'burglar.hint_keys'),'#c9a0ff',3.2);}return;}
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
  // взлом: подошёл к двери пешком, без розыска
  if(burg.stage==='go'&&!burg.morning&&!burg.noMore){
    if(burg.mg){const g=burg.mg;g.t+=dt;g.flash=Math.max(0,g.flash-dt);g.pos+=g.dir*BURG.speed*dt;
      if(g.pos>1){g.pos=1;g.dir=-1;}else if(g.pos<0){g.pos=0;g.dir=1;}
      if(g.t>=BURG.alarmT)burgAlarmFail();}
    else if(foot&&!player.crate&&Math.hypot(player.x-burg.ent.x,player.y-burg.ent.y)<BURG.alarmR&&stars()===0)burgStartMg();
  }
  if(!foot)return;
  // ящики: берём у входа, несём к задним дверям фургона
  if(!player.crate)for(let i=0;i<burgCrates.length;i++){const q=burgCrates[i];
    if(Math.hypot(player.x-q.x,player.y-q.y)<BURG.pickR){burgCrates.splice(i,1);player.crate=true;toast(t('burglar.crate_taken'),'#ffd23a',1.8);break;}}
  if(player.crate){
    const ca=Math.cos(A.a),sa=Math.sin(A.a),rx=A.x-ca*(A.spec.w/2+5),ry=A.y-sa*(A.spec.w/2+5);
    if(Math.hypot(player.x-rx,player.y-ry)<BURG.loadR+A.spec.h*.3){
      player.crate=false;burg.loaded++;addFloat(rx,ry-14,'+1','#ffd23a');puff(rx,ry,'#b98a4e',5,2,.4,3);
      if(burgCrates.length)toast(t('burglar.loaded',{n:burg.loaded,left:burgCrates.length}),'#ffd23a',1.6);}
    else if(stars()<BURG.seenStars&&copWitness(player.x,player.y)){wantedAtLeast(BURG.seenStars);toast(t('burglar.seen'),'#ff6b6b',2.6);}
  }
  // магазин вынесен подчистую
  if(burg.stage==='carry'&&!burgCrates.length&&!player.crate){
    burg.done.add(burg.store.id||burg.store);burg.stores++;burg.unsold++;burg.store=null;burg.ent=null;burg.stage='go';
    if(!burg.morning&&burgNext())toast(t('burglar.store_done',{c:burg.loaded}),'#6dff8a',3);
    else{burg.noMore=!burg.morning;toast(t(burg.morning?'burglar.store_done_morning':'burglar.no_more'),'#6dff8a',3.2);}
  }
}
// ---------- подсказки, HUD, цели ----------
function burgHud(){
  let s=t('burglar.hud')+' · '+t('burglar.status',{c:burg.loaded+(player.crate?1:0),s:burg.stores}),col='#c9a0ff';
  if(burg.morning){s+=' · '+t('burglar.sell_in',{n:fmtTime(burg.sellT)});if(burg.sellT<20&&(time*4|0)%2)col='#ff6b6b';}
  if(stars()>0&&burg.stage==='go'&&!burg.morning)s+=' · '+t('burglar.clear_wanted');
  if(burg.back<BURG.back){s+=' · '+t('burglar.return',{n:Math.ceil(burg.back)});if((time*4|0)%2)col='#ff6b6b';}
  return[s,col];
}
function burgHint(){
  if(burg){
    if(burg.mg)return isCoarse()?'burg_mg_touch':'burg_mg_keys';
    if(burg.morning||burg.noMore)return player.crate?'burg_load':'burg_sell';
    if(player.crate)return'burg_load';
    if(burg.stage==='carry')return'burg_carry';
    return stars()>0?'burg_wanted':'burg_go';
  }
  return isBurgVan(player.car)&&!taxi&&!vig?(isCoarse()?'burg_touch':'burg_keys'):'';
}
// метки: магазин (пока не взломан), ящики на земле, фургон (несём ящик), склад (утро или есть товар)
function burgTargets(){
  const T=[];
  if(!burg)return T;
  if(burg.stage==='go'&&burg.ent&&!burg.morning&&!burg.noMore)T.push({x:burg.ent.x,y:burg.ent.y,col:'#ffb43a',car:true,label:t('burglar.store_marker'),pin:t('burglar.store_pin'),store:true});
  for(const q of burgCrates)T.push({x:q.x,y:q.y,col:'#ffd23a',car:false,label:'',pin:t('burglar.crate_pin')});
  if(player.crate)T.push({x:burg.car.x,y:burg.car.y,col:'#6dff8a',car:true,label:'',pin:t('burglar.van_pin')});
  if(burg.morning||burg.noMore||(burg.loaded>0&&!player.crate&&!burgCrates.length)){const S=burgDepotNear(player.x,player.y);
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
// после света: указатели (видны и ночью)
function drawBurgPointers(){
  if(!burg)return;
  for(const g of burgTargets()){
    if(g.store){const e=burg.ent;                    // у двери магазина: круг и красная лампа сигнализации
      ctx.strokeStyle=g.col;ctx.fillStyle=g.col+'33';ctx.lineWidth=3;ctx.beginPath();ctx.arc(e.x,e.y,BURG.alarmR*(1+Math.sin(time*5)*.06),0,7);ctx.fill();ctx.stroke();
      if(burg.stage==='go'){ctx.fillStyle=(time*5|0)%2?'#ff3a3a':'#7a1a1a';ctx.beginPath();ctx.arc(e.x-Math.cos(e.a)*6,e.y-Math.sin(e.a)*6,2.6,0,7);ctx.fill();}}
    else if(g.depot){drawMarker(g.x,g.y,g.col,g.label);}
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
  // стеллажи по бокам и у задней стены
  ctx.fillStyle='#4f5560';
  for(const sg of[-1,1])ctx.fillRect(-iu+10,sg*(iv-9)-4,Math.max(0,2*iu-60),8);
  ctx.fillRect(-iu,-iv+10,9,Math.max(0,2*iv-20));
  // ящики на стеллажах и штабелями
  let n=0;
  for(let u=-iu+14;u<iu-40;u+=11)for(const sg of[-1,1]){if((n++*7)%5===3)continue;drawCrate(u,sg*(iv-9),0,.85);}
  for(let v=-iv+16;v<iv-14;v+=12){if((n++*5)%4===1)continue;drawCrate(-iu+4.5,v,0,.8);drawCrate(-iu+14,v,0,.7);}
  // бокс разгрузки: жёлтая пунктирная рамка; зелёная, когда можно продавать
  ctx.setLineDash([6,4]);ctx.lineWidth=2.5;ctx.strokeStyle='#e8b923';ctx.strokeRect(bu-bl-4,-bw-4,2*bl+8,2*bw+8);ctx.setLineDash([]);
  const sell=burg&&burg.loaded>0;
  ctx.strokeStyle=sell?`rgba(90,255,140,${.45+.35*Math.sin(time*5)})`:`rgba(180,110,255,${.3+.25*Math.sin(time*4)})`;ctx.lineWidth=3;ctx.strokeRect(bu-bl-8,-bw-8,2*bl+16,2*bw+16);
}
