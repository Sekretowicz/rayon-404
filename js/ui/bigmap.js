// «Район 404» — большая карта (M).
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- БОЛЬШАЯ КАРТА (M / тап по миникарте) ----------
// пока открыта — игра на паузе. Колесо/щипок — масштаб, тяни — двигать, клик/тап — метка маршрута (повторный клик по ней — убрать)
const BM={open:false,x:0,y:0,z:0,ov:null,ovS:0,ovQ:null,ovT:null,labels:null,ptrs:new Map(),pinch:null,drag:null};
const BMX=CM?MW:W,BMY=CM?MH:W;                     // область, которую показывает карта
let waypoint=null;
function bmFit(){return Math.max(1e-4,Math.min((VW-24)/BMX,(VH-96)/BMY));}
function bmMaxZ(){return Math.max(bmFit()*4,.6);}  // карта векторная (тайлы перерисовываются под масштаб) — можно приближать до улиц
function bmClamp(){BM.z=clamp(BM.z,bmFit()*.9,bmMaxZ());BM.x=clamp(BM.x,0,BMX);BM.y=clamp(BM.y,0,BMY);}
// Подложка всего города собирается порциями (OV×OV кусков, по несколько за кадр от игрока наружу): целиком за раз
// на большой карте это больше секунды заморозки. Пока кусок не готов, на его месте фон; детальные тайлы ложатся поверх.
const OV=8,OV_MS=8;
function buildOverview(){                          // при первом открытии: холст и очередь кусков (рисует overviewStep)
  const S=isCoarse()?2048:4096,c=document.createElement('canvas');c.width=c.height=S;
  const g=c.getContext('2d');g.fillStyle='#22331f';g.fillRect(0,0,S,S);
  BM.ov=c;BM.ovS=S/W;
  const ws=W/OV,q=[];for(let j=0;j<OV;j++)for(let i=0;i<OV;i++)if(i*ws<BMX&&j*ws<BMY)q.push([i,j]);
  const d=([i,j])=>Math.hypot((i+.5)*ws-player.x,(j+.5)*ws-player.y);
  BM.ovQ=q.sort((a,b)=>d(b)-d(a));                   // берём с конца: сначала ближние
  // подписи улиц: каждый участок делится на куски не длиннее BM_LABEL_SPAN, в середине каждого — подпись.
  // Сначала идут средние подписи участков (rank 0), потом остальные — чтобы длинные улицы не вытесняли короткие.
  const L=[];
  for(const e of EDGES){if(!e.name||e.len<=UM(120))continue;
    const n=Math.ceil(e.len/UM(BM_LABEL_SPAN)),mid=(n-1)/2;
    for(let i=0;i<n;i++){const p=pointAt(e,(i+.5)*e.len/n);let a=Math.atan2(p[3],p[2]);if(a>PI/2)a-=PI;if(a<-PI/2)a+=PI;
      L.push({name:e.name,x:p[0],y:p[1],a,len:e.len,rank:Math.abs(i-mid)<1?0:1});}}
  BM.labels=L.sort((a,b)=>a.rank-b.rank||b.len-a.len);
}
function overviewStep(){                           // дорисовать куски подложки, не дольше OV_MS за кадр
  if(!BM.ovQ||!BM.ovQ.length)return;
  const t0=performance.now(),px=BM.ov.width/OV,s=BM.ovS,tc=BM.ovT||(BM.ovT=document.createElement('canvas'));
  if(tc.width!==px+2)tc.width=tc.height=px+2;const g=tc.getContext('2d');
  do{const[i,j]=BM.ovQ.pop(),ws=W/OV,x0=i*ws-1/s,y0=j*ws-1/s,x1=(i+1)*ws+1/s,y1=(j+1)*ws+1/s;
    g.setTransform(1,0,0,1,0,0);g.fillStyle='#22331f';g.fillRect(0,0,tc.width,tc.height);
    g.setTransform(s,0,0,s,1-i*px,1-j*px);drawStatic(g,x0,y0,x1,y1);g.lineWidth=1/s;
    for(const b of bldIn(x0,y0,x1,y1)){if(b.gone)continue;g.beginPath();b.pts.forEach((p,n)=>n?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));g.closePath();g.fillStyle=b.roof;g.fill();g.strokeStyle=b.edge;g.stroke();}
    BM.ov.getContext('2d').drawImage(tc,1,1,px,px,i*px,j*px,px,px);
  }while(BM.ovQ.length&&performance.now()-t0<OV_MS);
}
const BM_LABEL_SPAN=400,BM_LABEL_GAP=280;          // подпись — на каждые 400 м улицы; одинаковые названия — не ближе 280 px на экране
// тайл большой карты: дороги, рельеф и плоские крыши домов в масштабе lv
const BMT=new Map(),bmPool=[];let bmClock=0;
function bmTile(lv,tx,ty){
  const ws=TPX/lv;let c=bmPool.pop();if(!c){c=document.createElement('canvas');c.width=c.height=TPX+2;}const g=c.getContext('2d');
  g.setTransform(1,0,0,1,0,0);g.fillStyle='#22331f';g.fillRect(0,0,TPX+2,TPX+2);
  const x0=tx*ws-2/lv,y0=ty*ws-2/lv,x1=(tx+1)*ws+2/lv,y1=(ty+1)*ws+2/lv;
  g.setTransform(lv,0,0,lv,1-tx*ws*lv,1-ty*ws*lv);drawStatic(g,x0,y0,x1,y1);
  g.lineWidth=1.2/lv;g.lineJoin='round';
  for(const b of bldIn(x0,y0,x1,y1)){if(b.gone)continue;
    g.beginPath();b.pts.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));g.closePath();g.fillStyle=b.roof;g.fill();g.strokeStyle=b.edge;g.stroke();}
  const tv={c,used:bmClock};BMT.set(lv+':'+tx+':'+ty,tv);
  const tmax=Math.max(48,2*Math.ceil(cv.width/TPX+2)*Math.ceil(cv.height/TPX+2));
  if(BMT.size>tmax){let ok=null,ou=1e18;for(const[k,v]of BMT)if(v.used<ou&&v!==tv){ou=v.used;ok=k;}bmPool.push(BMT.get(ok).c);BMT.delete(ok);}
  return tv;
}
function openBigMap(){
  if(state==='menu'||BM.open)return;
  if(!BM.ov)buildOverview();
  BM.open=true;BM.x=player.x;BM.y=player.y;BM.z=bmFit()*2.2;bmClamp();
  BM.ptrs.clear();BM.pinch=BM.drag=null;joy=null;ptrs.clear();pinch=null;btnAct=false;
  document.getElementById('btns').style.visibility='hidden';
}
function closeBigMap(){if(!BM.open)return;BM.open=false;BM.ptrs.clear();BM.pinch=BM.drag=null;document.getElementById('btns').style.visibility='';last=performance.now();}
function bmToWorld(sx,sy){return[BM.x+(sx-VW/2)/BM.z,BM.y+(sy-VH/2)/BM.z];}
function bmZoomAt(sx,sy,nz){const[wx,wy]=bmToWorld(sx,sy);BM.z=nz;bmClamp();BM.x=wx-(sx-VW/2)/BM.z;BM.y=wy-(sy-VH/2)/BM.z;bmClamp();}
const bmCloseRect=()=>({x:VW-56,y:12,w:44,h:44});
const bmTaxiRect=()=>({x:VW-56-8-168,y:12,w:168,h:44});   // кнопка «ВЫЗВАТЬ ТАКСИ» левее кнопки закрытия (missions/ride.js)
function bmTap(sx,sy){
  const r=bmCloseRect();if(sx>=r.x&&sx<=r.x+r.w&&sy>=r.y&&sy<=r.y+r.h){closeBigMap();return;}
  const o=bmTaxiRect();if(sx>=o.x&&sx<=o.x+o.w&&sy>=o.y&&sy<=o.y+o.h){cmdDo('order');return;}
  const[wx,wy]=bmToWorld(sx,sy);if(wx<0||wy<0||wx>BMX||wy>BMY)return;
  if(DEV.on&&DEV.tpClick&&state==='play'){const q=nearest(wx,wy);closeBigMap();teleportTo(q.x,q.y);return;}   // режим разработчика: телепорт по клику
  if(waypoint&&Math.hypot((waypoint.x-wx)*BM.z,(waypoint.y-wy)*BM.z)<22){cmdDo('mark',null);return;}
  const q=nearest(wx,wy);cmdDo('mark',{x:q.x,y:q.y});                 // метка прилипает к ближайшей дороге
}
function bmPointerDown(e){BM.ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(BM.ptrs.size===2){const[a,b]=[...BM.ptrs.values()];BM.drag=null;BM.pinch={d:Math.hypot(a.x-b.x,a.y-b.y)||1,z:BM.z,mx:(a.x+b.x)/2,my:(a.y+b.y)/2};}
  else if(BM.ptrs.size===1)BM.drag={id:e.pointerId,x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,moved:false};}
function bmPointerMove(e){const p=BM.ptrs.get(e.pointerId);if(!p)return;p.x=e.clientX;p.y=e.clientY;
  if(BM.pinch&&BM.ptrs.size>=2){const[a,b]=[...BM.ptrs.values()],mx=(a.x+b.x)/2,my=(a.y+b.y)/2;
    BM.x-=(mx-BM.pinch.mx)/BM.z;BM.y-=(my-BM.pinch.my)/BM.z;BM.pinch.mx=mx;BM.pinch.my=my;
    bmZoomAt(mx,my,BM.pinch.z*(Math.hypot(a.x-b.x,a.y-b.y)||1)/BM.pinch.d);}
  else if(BM.drag&&e.pointerId===BM.drag.id){const d=BM.drag;BM.x-=(e.clientX-d.x)/BM.z;BM.y-=(e.clientY-d.y)/BM.z;d.x=e.clientX;d.y=e.clientY;
    if(Math.hypot(e.clientX-d.sx,e.clientY-d.sy)>6)d.moved=true;bmClamp();}}
function bmPointerUp(e){const d=BM.drag;BM.ptrs.delete(e.pointerId);
  if(d&&e.pointerId===d.id&&!d.moved&&!BM.pinch&&e.type==='pointerup')bmTap(e.clientX,e.clientY);
  if(BM.ptrs.size<2)BM.pinch=null;if(d&&e.pointerId===d.id)BM.drag=null;}
function bmKeys(){                                 // WASD/стрелки двигают карту
  const v=600*dt/BM.z,dx=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0),dy=(keys.KeyS||keys.ArrowDown?1:0)-(keys.KeyW||keys.ArrowUp?1:0);
  if(dx||dy){BM.x+=dx*v;BM.y+=dy*v;bmClamp();}}
// Единый вид меток: круглый значок с эмодзи, цвет и значок — по виду метки; подписей на карте нет, расшифровка — в легенде.
const BM_KINDS={                                   // вид: [цвет, значок, ключ перевода для легенды]
  hospital:['#ff5a5a','🏥','map.hospital'],police:['#7fb4ff','🚓','map.police'],repaint:['#3d8bff','🛠️','map.repaint'],
  depot:['#b36bff','📦','burglar.depot_pin'],store:['#ffb43a','🏪','burglar.store_pin'],van:['#6dff8a','🚐','burglar.van_pin'],
  taxi:['#ffd23a','🚕','map.taxi_cab'],patient:['#ff5a7a','🩹','map.k_patient'],fire:['#ff8a1a','🔥','map.k_fire'],
  enemy:['#ff3a3a','☠️','map.bandits'],mission:['#ff9f1c','❗','map.k_mission'],race:['#e8e8e8','🏁','map.k_race'],
  waypoint:['#c45cff','📍','map.waypoint'],mafia:['#ff9f1c','🎲','map.k_mafia'],fight:['#ff5a4a','🥊','map.fightclub'],
  atelier:['#c78bff','👔','map.atelier'],
  target:['#4cc9f0','🎯','map.k_target'],car:['#6dff8a','🚘','map.k_car']};
const BM_ICON_KIND={'🎲':'mafia'};                 // значок start.icon миссии → вид метки (и строка легенды)
const BM_EMOJI='"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",system-ui';
const bmUsed=new Set();                            // какие виды меток есть на карте в этом кадре — только они попадают в легенду
function bmPin(wx,wy,kind){
  const K=BM_KINDS[kind];if(!K)return;bmUsed.add(kind);
  const x=VW/2+(wx-BM.x)*BM.z,y=VH/2+(wy-BM.y)*BM.z;
  if(x<-30||y<-30||x>VW+30||y>VH+60)return;
  ctx.fillStyle='rgba(20,20,20,.85)';ctx.strokeStyle=K[0];ctx.lineWidth=2.5;ctx.beginPath();ctx.arc(x,y-14,14,0,7);ctx.fill();ctx.stroke();
  ctx.font='17px '+BM_EMOJI;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff';ctx.fillText(K[1],x,y-13);ctx.textBaseline='alphabetic';
}
function bmLegend(){                               // легенда: значок + название, по виду меток, что сейчас на карте
  const kinds=Object.keys(BM_KINDS).filter(k=>bmUsed.has(k));if(!kinds.length)return;
  const rh=24,x0=16,y0=50,maxN=Math.max(1,Math.floor((VH-y0-80)/rh)),n=Math.min(kinds.length,maxN);
  ctx.font='600 13px system-ui';let w=0;for(let i=0;i<n;i++)w=Math.max(w,ctx.measureText(t(BM_KINDS[kinds[i]][2])).width);
  const pw=w+54,ph=n*rh+30;
  ctx.fillStyle='rgba(12,14,16,.78)';ctx.strokeStyle='rgba(255,255,255,.25)';ctx.lineWidth=1;rr(x0,y0,pw,ph,10);ctx.fill();ctx.stroke();
  ctx.textAlign='left';ctx.fillStyle='#aaa';ctx.font='700 11px system-ui';ctx.fillText(t('map.legend').toUpperCase(),x0+12,y0+17);
  for(let i=0;i<n;i++){const K=BM_KINDS[kinds[i]],cy=y0+30+i*rh+rh/2;
    ctx.fillStyle='rgba(20,20,20,.9)';ctx.strokeStyle=K[0];ctx.lineWidth=2;ctx.beginPath();ctx.arc(x0+22,cy,9,0,7);ctx.fill();ctx.stroke();
    ctx.font='11px '+BM_EMOJI;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff';ctx.fillText(K[1],x0+22,cy+1);
    ctx.font='600 13px system-ui';ctx.textAlign='left';ctx.fillStyle='#f0f0e6';ctx.fillText(t(K[2]),x0+38,cy+1);ctx.textBaseline='alphabetic';}
}
function drawBigMap(){
  bmKeys();bmClamp();
  ctx.setTransform(DPR,0,0,DPR,0,0);ctx.fillStyle='rgba(8,10,12,.92)';ctx.fillRect(0,0,VW,VH);
  const z=BM.z,ox=VW/2-BM.x*z,oy=VH/2-BM.y*z;
  ctx.save();ctx.beginPath();ctx.rect(ox,oy,BMX*z,BMY*z);ctx.clip();
  overviewStep();
  ctx.imageSmoothingEnabled=true;ctx.drawImage(BM.ov,0,0,BM.ov.width,BM.ov.height,ox,oy,W*z,W*z);   // мгновенная подложка, пока тайлы не готовы
  // векторные тайлы под текущий масштаб: каждый уровень рисуется из исходных путей, поэтому чётко при любом увеличении
  const lv=Math.pow(2,clamp(Math.ceil(Math.log2(z*DPR)-.15),-9,3)),ws=TPX/lv;bmClock++;let budget=2;
  for(let ty=Math.max(0,Math.floor(-oy/z/ws));ty<=Math.min(Math.ceil(BMY/ws)-1,Math.floor((VH-oy)/z/ws));ty++)
    for(let tx=Math.max(0,Math.floor(-ox/z/ws));tx<=Math.min(Math.ceil(BMX/ws)-1,Math.floor((VW-ox)/z/ws));tx++){
      let tv=BMT.get(lv+':'+tx+':'+ty);if(!tv&&budget>0){budget--;tv=bmTile(lv,tx,ty);}
      if(tv){tv.used=bmClock;ctx.drawImage(tv.c,ox+(tx*ws-1/lv)*z,oy+(ty*ws-1/lv)*z,(ws+2/lv)*z,(ws+2/lv)*z);}}
  // номера домов: при сильном приближении, только если номер помещается в контур дома
  {ctx.font='700 10px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineWidth=2.5;ctx.strokeStyle='rgba(0,0,0,.7)';ctx.fillStyle='#fff6d8';
    const x0=BM.x-VW/2/z-UM(60),x1=BM.x+VW/2/z+UM(60),y0=BM.y-VH/2/z-UM(60),y1=BM.y+VH/2/z+UM(60);
    for(const b of bldIn(x0,y0,x1,y1)){if(!b.num||b.cx<x0||b.cx>x1||b.cy<y0||b.cy>y1)continue;
      if(2*Math.min(b.hw,b.hh)*z<13)continue;const tw=ctx.measureText(b.num).width+4;if(2*Math.max(b.hw,b.hh)*z<tw)continue;
      const sx=ox+b.cx*z,sy=oy+b.cy*z;ctx.strokeText(b.num,sx,sy);ctx.fillText(b.num,sx,sy);}}
  // подписи улиц: только те, что помещаются и не налезают друг на друга
  ctx.font='600 11px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
  const placed=[];
  for(const l of BM.labels){const sx=ox+l.x*z,sy=oy+l.y*z;if(sx<-100||sy<-20||sx>VW+100||sy>VH+20)continue;
    const tw=ctx.measureText(l.name).width;if(tw>l.len*z*.9)continue;
    const hw=Math.abs(Math.cos(l.a))*tw/2+8,hh=Math.abs(Math.sin(l.a))*tw/2+8;
    if(placed.some(r=>Math.abs(r.x-sx)<r.hw+hw&&Math.abs(r.y-sy)<r.hh+hh||r.name===l.name&&Math.hypot(r.x-sx,r.y-sy)<BM_LABEL_GAP))continue;
    placed.push({x:sx,y:sy,hw,hh,name:l.name});
    ctx.save();ctx.translate(sx,sy);ctx.rotate(l.a);ctx.lineWidth=3;ctx.strokeStyle='rgba(0,0,0,.75)';ctx.strokeText(l.name,0,0);ctx.fillStyle='#f0f0e6';ctx.fillText(l.name,0,0);ctx.restore();
    if(placed.length>120)break;}
  ctx.textBaseline='alphabetic';ctx.restore();
  ctx.strokeStyle='rgba(255,255,255,.25)';ctx.lineWidth=1;ctx.strokeRect(ox,oy,BMX*z,BMY*z);
  drawMetroBig(ox,oy,z);                            // линия метро и станции
  // значки
  bmUsed.clear();
  for(const h of HOSPITALS)bmPin(h.ax??h.x,h.ay??h.y,'hospital');   // значки служб — на самих зданиях (buildingAnchor), а не на дороге
  {const p=pinOnBuilding(COPS.x,COPS.y);bmPin(p.x,p.y,'police');}
  if(SHOPS.length)for(const S of SHOPS){const p=pinOnBuilding(S.apron[0],S.apron[1]);bmPin(p.x,p.y,'repaint');}else{const p=pinOnBuilding(GARAGE.x,GARAGE.y);bmPin(p.x,p.y,'repaint');}
  {const rt=rideTarget();if(rt)bmPin(rt.x,rt.y,'taxi');}
  for(const S of DEPOTS){const p=pinOnBuilding(S.apron[0],S.apron[1]);bmPin(p.x,p.y,'depot');}
  {const p=atelierPin();if(p)bmPin(p.x,p.y,'atelier');}   // гардероб в ателье (stores.js)
  {const p=fightPin();if(p)bmPin(p.x,p.y,'fight');}   // бойцовский клуб (fights.js)
  for(const p of shiftMapPins())bmPin(p.x,p.y,p.kind);   // метки смен в машинах (missions/registry.js)
  for(const m of STORY.marks)if(m.icon)bmPin(m.x,m.y,BM_ICON_KIND[m.icon]||'mission');   // точки запуска миссий: значок start.icon → вид метки (BM_ICON_KIND), иначе общий «Задание»
  for(const g of raceMarks())bmPin(g.x,g.y,'race');   // гонки (missions/race.js)
  // куда ехать по заданию — поверх значков мест: цель шага сюжета, цели смен без своей метки (больница, склад), засада и своя машина
  {const own=shiftMapPins();for(const g of shiftTargets())if(!own.some(p=>Math.hypot(p.x-g.x,p.y-g.y)<1))bmPin(g.x,g.y,'target');}
  for(const m of STORY.marks)if(m.goal)bmPin(m.x,m.y,'target');else if(m.noRing)bmPin(m.x,m.y,'enemy');else if(m.back)bmPin(m.x,m.y,'car');
  if(waypoint)bmPin(waypoint.x,waypoint.y,'waypoint');
  for(const rb of roadblocks)if(!rb.done){ctx.fillStyle=(time*4|0)%2?'#ff3a3a':'#ffd23a';ctx.fillRect(ox+rb.x*z-5,oy+rb.y*z-5,10,10);}
  {const px=ox+player.x*z,py=oy+player.y*z,a=player.car?player.car.a:player.a;   // игрок — стрелка по направлению
    ctx.save();ctx.translate(px,py);ctx.rotate(a);ctx.fillStyle='#fff';ctx.strokeStyle='#000';ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(11,0);ctx.lineTo(-7,-7);ctx.lineTo(-3,0);ctx.lineTo(-7,7);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();}
  // шапка, легенда, масштабная линейка, подсказка, кнопка закрытия
  ctx.textAlign='left';ctx.font='900 20px system-ui';outlined(CM?CM.meta.name:t('map.city'),16,34,'#ffd23a',4);
  bmLegend();
  {const want=VW*.18/z/PXM,m=[10,20,50,100,200,500,1000,2000,5000].reduce((a,b)=>b<=want?b:a,10),len=m*PXM*z,x0=16,y0=VH-(CM?30:22);   // над подписью OSM
    ctx.strokeStyle='#000';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(x0,y0-6);ctx.lineTo(x0,y0);ctx.lineTo(x0+len,y0);ctx.lineTo(x0+len,y0-6);ctx.stroke();
    ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();ctx.font='bold 12px system-ui';outlined(m>=1000?t('hud.km',{n:m/1000}):t('hud.meters',{n:m}),x0+len+8,y0+1,'#fff',3);}
  ctx.textAlign='center';ctx.font='bold 13px system-ui';
  outlined(t(isCoarse()?'map.hint_touch':'map.hint_keys'),VW/2,VH-(isCoarse()?40:18),'#ddd',3);
  {const o=bmTaxiRect(),on=state==='play'&&!!waypoint;ctx.fillStyle=on?'rgba(150,115,10,.85)':'rgba(20,20,20,.75)';ctx.strokeStyle='rgba(255,255,255,.6)';ctx.lineWidth=2;rr(o.x,o.y,o.w,o.h,10);ctx.fill();ctx.stroke();
    ctx.textAlign='center';ctx.font='800 13px system-ui';ctx.fillStyle=on?'#fff':'#999';ctx.fillText(t(RIDE?'map.taxi_cancel':isCoarse()?'map.taxi_touch':'map.taxi_keys'),o.x+o.w/2,o.y+27);}
  const r=bmCloseRect();ctx.fillStyle='rgba(20,20,20,.75)';ctx.strokeStyle='rgba(255,255,255,.6)';ctx.lineWidth=2;rr(r.x,r.y,r.w,r.h,10);ctx.fill();ctx.stroke();
  ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(r.x+14,r.y+14);ctx.lineTo(r.x+r.w-14,r.y+r.h-14);ctx.moveTo(r.x+r.w-14,r.y+14);ctx.lineTo(r.x+14,r.y+r.h-14);ctx.stroke();
}
