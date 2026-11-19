// «Район 404» — автомастерские: перекраска и ремонт.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
// Мастерские SHOPS выбираются в world/buildings.js (там же стены и ворота для столкновений), числа — vehicles.json › repaint_shop.
// Все типовые: код ниже работает с любой мастерской S из списка, новая добавляется только меткой на карте (props.service=repaint).
// Заехал внутрь и встал — ворота закрываются, балка с распылителями ходит над машиной, цвет меняется на случайную окраску этой модели, машина чинится, розыск снят.
// Красят всегда, даже без розыска; целая машина — бесплатно.
// Пока игрок внутри, крыша тает (roof_alpha) — видно мастерскую.
'use strict';
const SHOPCFG=DATA.vehicles.repaint_shop||null;
if(SHOPCFG)nums(SHOPCFG,['cost','work_s','door_m','wall_m','roof_alpha','roof_fade_s'],'vehicles.json › repaint_shop');
// служебные машины не обслуживают: силовики (отряды law.json) всегда, остальные — vehicles.json › repaint_shop › refuse_vehicles
const SHOP_REFUSE=new Set(SHOPCFG?SHOPCFG.refuse_vehicles||[]:[]);
for(const id of SHOP_REFUSE)dcheck(SPECS[id],'vehicles.json › repaint_shop › refuse_vehicles: нет машины «'+id+'»');
const shopRefuses=type=>isLaw(type)||!!UNITS[type]||SHOP_REFUSE.has(type);
const hexRGB=h=>{const n=parseInt(String(h).slice(1),16)||0;return[n>>16&255,n>>8&255,n&255];};
function mixHex(a,b,k){const p=hexRGB(a),q=hexRGB(b);return'#'+p.map((v,i)=>Math.round(v+(q[i]-v)*k).toString(16).padStart(2,'0')).join('');}
// у мастерской S: оси «от ворот» u (наружу через ворота) и v (вдоль стены с воротами), полуразмеры S.U, S.V,
// S.w(u, v) — точка в мире, S.rot — поворот этих осей (см. makeShop в world/buildings.js)

// ---------- логика (из update) ----------
function updShop(){
  let busy=null;
  for(const S of SHOPS){const cfg=S.cfg,fade=dt/cfg.roof_fade_s,inside=inShop(S,player.x,player.y,-S.wt);
    S.roofA=clamp(S.roofA+(inside?-fade:fade),cfg.roof_alpha,1);
    S.gate=clamp(S.gate+(S.job?2:-2)*dt,0,1);
    if(S.job)busy=S;}
  if(busy){shopWork(busy);return;}                   // машина игрока одна — пока идёт покраска, другие мастерские не нужны
  const c=player.car;
  if(!c||c.dead||state!=='play')return;
  const S=SHOPS.find(q=>inShop(q,c.x,c.y,-q.wt-UM(40)));   // мастерская, у которой машина (внутри или у ворот)
  if(!S){c.sprayed=false;c.shopHint=false;return;}
  shopArrive(S,c);
}
// идёт покраска: машина стоит, цвет плавно меняется, в конце — ремонт и снятие розыска; вышел из машины — отмена с возвратом денег
function shopWork(S){
  const cfg=S.cfg,j=S.job;
  {const c=j.c;
    if(player.car!==c||c.dead||state!=='play'){money+=j.cost;Object.assign(c,j.from);S.job=null;toast(t('toast.repaint_cancelled'),'#ff6b6b',1.8);return;}
    j.t+=dt;c.vx=c.vy=0;c.x=j.x;c.y=j.y;c.a=j.a;
    const k=clamp(j.t/(cfg.work_s*.85),0,1),e=k*k*(3-2*k);
    c.col=mixHex(j.from.col,j.to.col,e);c.col2=mixHex(j.from.col2,j.to.col2,e);
    for(const v of[-.6,0,.6]){const p=S.w(shopGantryU(S),v*Math.min(S.V-S.wt,c.spec.h*1.4));if(R()<.35)puff(p[0],p[1],j.mist,1,1.8,.5,4);}
    if(j.t>=cfg.work_s){S.job=null;wanted=0;c.hp=c.spec.hp;c.burnT=-1;c.flat=false;Object.assign(c,j.to);
      toast(t('toast.repainted'),'#7fb4ff');puff(c.x,c.y,'#ffffff',16,4,.8,8);}
  }
}
// машина у мастерской S: подсказка у ворот; встала внутри — отказ или начало работы
function shopArrive(S,c){
  const cfg=S.cfg;
  const inBay=carCorners(c).every(p=>inShop(S,p[0],p[1],1));
  if(!inBay){if(!c.shopHint&&!c.sprayed&&Math.hypot(c.x-S.apron[0],c.y-S.apron[1])<60){c.shopHint=true;toast(t('toast.repaint_drive_in'),'#7fb4ff',1.8);}return;}
  if(Math.hypot(c.vx,c.vy)>.5||c.sprayed)return;
  c.sprayed=true;
  if(shopRefuses(c.type)){toast(t('toast.repaint_refused'),'#ff6b6b',2);return;}
  // красим всегда, даже без розыска; машина целая (ни царапины, шины на месте) — бесплатно
  const cost=c.hp>=c.spec.hp&&!c.flat?0:cfg.cost;
  if(money<cost){toast(t('toast.repaint_cost',{n:cost}),'#ff6b6b',1.8);return;}
  if(cost){money-=cost;addFloat(c.x,c.y-20,'-$'+cost,'#ff6b6b');}
  const to=shopNewPaint(c);
  S.job={c,t:0,x:c.x,y:c.y,a:c.a,from:{col:c.col,col2:c.col2},to,cost,mist:'rgba('+hexRGB(to.col).join(',')+',.35)'};   // mist — облачка краски, полупрозрачные
  toast(t(cost?'toast.repaint_working':'toast.repaint_free'),'#7fb4ff',cfg.work_s);
}
// новая окраска: случайная из окрасок этой модели (vehicles.json › colors); может выпасть и та же, что сейчас
const shopNewPaint=c=>paint(pickOne(c.spec.colors));
// где балка с распылителями (u): без работы — у задней стены, в работе — ходит над машиной
function shopGantryU(S){const back=-S.U+S.wt+6;
  if(!S.job)return back;const c=S.job.c;return S.bayU+Math.sin(S.job.t*3.2)*c.spec.w*.55;}

// ---------- рисование ----------
// пол, подъезд и оборудование на полу — до машин
function drawShopFloor(L,Rr,Tp,B){
  for(const S of SHOPS.concat(DEPOTS,IDLEBAYS)){const b=S.b;if(b.cx+b.rad>L-300&&b.cx-b.rad<Rr+300&&b.cy+b.rad>Tp-300&&b.cy-b.rad<B+300)drawOneShopFloor(S);}}
function drawOneShopFloor(S){
  const F=S,b=S.b,{U,V}=S,wt=S.wt,iu=U-wt,iv=V-wt,h=S.half;
  // асфальт от ворот до дороги
  const d0=F.w(U,0);if(Math.hypot(S.road[0]-d0[0],S.road[1]-d0[1])<UM(400)){
    ctx.strokeStyle='#55555b';ctx.lineWidth=h*2;ctx.lineCap='butt';ctx.beginPath();ctx.moveTo(d0[0],d0[1]);ctx.lineTo(S.road[0],S.road[1]);ctx.stroke();}
  ctx.save();ctx.translate(b.cx,b.cy);ctx.rotate(F.rot);
  // площадка перед воротами: жёлто-чёрная кайма и стрелки внутрь
  ctx.fillStyle='#4d4d53';ctx.fillRect(U,-h-8,34,2*h+16);
  ctx.save();ctx.beginPath();ctx.rect(U+28,-h-8,6,2*h+16);ctx.clip();
  for(let v=-h-14;v<h+14;v+=10){ctx.fillStyle='#e8b923';ctx.beginPath();ctx.moveTo(U+28,v);ctx.lineTo(U+34,v+6);ctx.lineTo(U+34,v+11);ctx.lineTo(U+28,v+5);ctx.fill();}
  ctx.restore();
  {const p=.5+.5*Math.sin(time*4);ctx.fillStyle=`rgba(80,150,255,${S.job?.25:.45+p*.35})`;
    for(const o of[0,11])for(const v of[-h*.45,h*.45]){ctx.beginPath();ctx.moveTo(U+8+o,v-6);ctx.lineTo(U+2+o,v);ctx.lineTo(U+8+o,v+6);ctx.lineTo(U+12+o,v+6);ctx.lineTo(U+6+o,v);ctx.lineTo(U+12+o,v-6);ctx.fill();}}
  // пол: бетон плиткой, масляные пятна
  ctx.fillStyle='#8e9094';ctx.fillRect(-U,-V,2*U,2*V);
  ctx.strokeStyle='rgba(0,0,0,.09)';ctx.lineWidth=1;ctx.beginPath();
  for(let u=-iu+18;u<iu;u+=18){ctx.moveTo(u,-iv);ctx.lineTo(u,iv);}for(let v=-iv+18;v<iv;v+=18){ctx.moveTo(-iu,v);ctx.lineTo(iu,v);}ctx.stroke();
  ctx.fillStyle='rgba(30,25,20,.22)';for(const[pu,pv,r]of[[-.5,-.55,7],[.35,.6,9],[-.1,.7,5],[.55,-.4,6]]){ctx.beginPath();ctx.ellipse(pu*iu,pv*iv,r,r*.7,pu*3,0,7);ctx.fill();}
  if(S.idle){ctx.restore();return;}                   // пустой гараж: только пол
  if(S.depot){drawDepotProps(S);ctx.restore();return;}   // склад грабителей: свои ящики и разметка (missions/burglar.js)
  // окрасочный пост: решётка в полу и разметка; без работы — мигает синим «вставай сюда»
  const bu=F.bayU,bl=Math.min(iu*.75,40),bw=Math.min(iv*.8,24);
  ctx.fillStyle='#55585c';ctx.fillRect(bu-bl,-bw,2*bl,2*bw);
  ctx.strokeStyle='#3c3f43';ctx.lineWidth=1.5;ctx.beginPath();for(let v=-bw+3;v<bw;v+=4){ctx.moveTo(bu-bl,v);ctx.lineTo(bu+bl,v);}ctx.stroke();
  ctx.setLineDash([6,4]);ctx.lineWidth=2.5;ctx.strokeStyle='#e8b923';ctx.strokeRect(bu-bl-4,-bw-4,2*bl+8,2*bw+8);ctx.setLineDash([]);
  if(!S.job){ctx.strokeStyle=`rgba(90,160,255,${.35+.3*Math.sin(time*5)})`;ctx.lineWidth=3;ctx.strokeRect(bu-bl-8,-bw-8,2*bl+16,2*bw+16);}
  // у задней стены: верстак с инструментом, ящик, шины; вдоль стен — краска и компрессор
  const back=-iu;
  ctx.fillStyle='#7a5a3a';ctx.fillRect(back,-iv*.55,9,iv*1.1);ctx.fillStyle='#5e4329';ctx.fillRect(back,-iv*.55,9,2);
  ctx.fillStyle='#b8bcc2';for(let v=-iv*.45;v<iv*.45;v+=9){ctx.fillRect(back+2,v,5,1.6);ctx.beginPath();ctx.arc(back+7,v+.8,1.5,0,7);ctx.fill();}
  ctx.fillStyle='#c0392b';ctx.fillRect(back,-iv+3,11,15);ctx.fillStyle='#8e2a1f';for(let i=0;i<3;i++)ctx.fillRect(back+1,-iv+5+i*4.5,9,1.2);
  for(const[du,dv]of[[7,iv-7],[7,iv-19],[19,iv-7]]){ctx.fillStyle='#1d1d1f';ctx.beginPath();ctx.arc(back+du,dv,6,0,7);ctx.fill();ctx.fillStyle='#6d7075';ctx.beginPath();ctx.arc(back+du,dv,2.6,0,7);ctx.fill();}
  if(iu>40){const pc=['#d23c3c','#2f6fd6','#e8b923','#2fa35a','#e6e6e6','#8e44ad','#e67e22'];
    ctx.fillStyle='#6b6f75';ctx.fillRect(-iu+24,-iv,Math.min(2*iu-60,70),6);
    for(let i=0;i*9<Math.min(2*iu-62,68);i++){ctx.fillStyle=pc[i%pc.length];ctx.beginPath();ctx.arc(-iu+28+i*9,-iv+3,3,0,7);ctx.fill();}
    ctx.fillStyle='#2f7d4a';ctx.fillRect(iu-26,iv-12,16,10);ctx.fillStyle='#1f5a34';ctx.beginPath();ctx.arc(iu-12,iv-7,4,0,7);ctx.fill();
    ctx.strokeStyle='#1d1d1f';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(iu-26,iv-7);ctx.quadraticCurveTo(bu,iv-4,bu-bl*.5,bw+10);ctx.stroke();}   // шланг компрессора к посту
  ctx.restore();
}
// стены, балка, лампы, крыша, ворота, вывеска — вместо обычного дома, поверх машин
function drawShopShell(b){
  const S=b.shop,F=S,{U,V}=S,wt=S.wt,h=S.half,kk=.075*b.hgt,P=b.par||b,ox=(P.cx-cam.x)*kk,oy=(P.cy-cam.y)*kk,ra=S.roofA;   // карман двигается вместе с крышей своего дома (P)
  // наружные стены и внутренние грани — полосы от низа до верха
  const strip=(P,col)=>{ctx.fillStyle=col;ctx.beginPath();
    for(let i=0;i+1<P.length;i++){let a=F.w(...P[i]),c2=F.w(...P[i+1]);if((c2[0]-a[0])*oy-(c2[1]-a[1])*ox<0){const q=a;a=c2;c2=q;}
      ctx.moveTo(a[0],a[1]);ctx.lineTo(c2[0],c2[1]);ctx.lineTo(c2[0]+ox,c2[1]+oy);ctx.lineTo(a[0]+ox,a[1]+oy);ctx.closePath();}
    ctx.fill('nonzero');};
  if(!b.pocket)strip([[U,h],[U,V],[-U,V],[-U,-V],[U,-V],[U,-h]],b.side);   // у кармана наружные стены рисует дом
  if(ra<1){ctx.globalAlpha=b.pocket?clamp((1-ra)/(1-S.cfg.roof_alpha),0,1):1-ra;strip([[U-wt,h],[U-wt,V-wt],[-U+wt,V-wt],[-U+wt,-V+wt],[U-wt,-V+wt],[U-wt,-h]],b.pocket?b.roof:shade(b.c,-.25));ctx.globalAlpha=1;}   // у ниши в цельном доме внутренние стенки — цвета крыши и непрозрачные: сливаются с домом, без светлых «стрелок»
  // ворота: рулонная штора опускается, пока идёт покраска
  if(S.gate>0){ctx.globalAlpha=S.gate;strip([[U,-h],[U,h]],'#8a9097');ctx.globalAlpha=1;}
  ctx.save();ctx.translate(b.cx+ox,b.cy+oy);ctx.rotate(F.rot);
  if(S.gate>0){ctx.globalAlpha=S.gate;ctx.fillStyle='#9aa1a8';ctx.fillRect(U-wt,-h,wt,2*h);ctx.strokeStyle='#6c7279';ctx.lineWidth=1;ctx.beginPath();for(let u=U-wt+2;u<U;u+=3){ctx.moveTo(u,-h);ctx.lineTo(u,h);}ctx.stroke();ctx.globalAlpha=1;}
  // под крышей: балка с распылителями и лампы (видны, когда крыша прозрачна)
  if(ra<1&&!S.depot){ctx.globalAlpha=1-ra;const gu=shopGantryU(S),iv=V-wt;
    ctx.fillStyle='#5b6068';ctx.fillRect(-U+wt,-iv,2*(U-wt),3);ctx.fillRect(-U+wt,iv-3,2*(U-wt),3);   // рельсы
    ctx.fillStyle='#e8b923';ctx.fillRect(gu-3,-iv,6,2*iv);ctx.fillStyle='#2a2d31';ctx.fillRect(gu-3,-iv,6,3);ctx.fillRect(gu-3,iv-3,6,3);
    const job=S.job;for(const v of[-.6,0,.6]){const vv=v*Math.min(iv,(job?job.c.spec.h:20)*1.4);ctx.fillStyle='#2a2d31';ctx.beginPath();ctx.arc(gu,vv,3.2,0,7);ctx.fill();
      if(job){ctx.fillStyle=job.to.col;ctx.globalAlpha=(1-ra)*(.5+.4*Math.sin(time*30+v*5));ctx.beginPath();ctx.arc(gu,vv,7,0,7);ctx.fill();ctx.globalAlpha=1-ra;}}
    for(const lu of[-.55,.45])for(const lv of[-.5,.5]){ctx.fillStyle='#fff6d6';ctx.fillRect(lu*U-7,lv*iv-2,14,4);ctx.fillStyle='rgba(255,246,214,.15)';ctx.fillRect(lu*U-14,lv*iv-7,28,14);}
    ctx.globalAlpha=1;}
  // крыша (тает, когда игрок внутри): профнастил, световой фонарь, надпись
  if(ra>0&&b.pocket){ctx.globalAlpha=ra;ctx.fillStyle=b.roof;ctx.fillRect(-U-.7,-V-.7,2*U+1.4,2*V+1.4);ctx.globalAlpha=1;}   // окно в крыше дома: тот же цвет, тает, пока игрок внутри
  else if(ra>0){ctx.globalAlpha=ra;ctx.fillStyle=b.roof;ctx.fillRect(-U,-V,2*U,2*V);
    ctx.strokeStyle='rgba(0,0,0,.12)';ctx.lineWidth=1.5;ctx.beginPath();for(let u=-U+5;u<U;u+=6){ctx.moveTo(u,-V);ctx.lineTo(u,V);}ctx.stroke();
    ctx.fillStyle='rgba(170,200,220,.55)';ctx.fillRect(-U*.5,-V*.18,U*.6,V*.36);
    {ctx.globalAlpha=clamp((ra-.5)/.5,0,1);textAlong(S.rot,(S.depot?t('burglar.depot_sign'):S.idle?'':t('hud.shop_sign')),0,V*.55,Math.min(14,V*.22),'#ffffff','rgba(0,0,0,.5)');}   // надпись гаснет раньше крыши (в кармане-гараже её нет — тесно)
    ctx.globalAlpha=1;}
  // верх стен — всегда; ворота — проём
  if(!b.pocket){ctx.fillStyle=b.edge;ctx.fillRect(-U,-V,wt,2*V);ctx.fillRect(-U,-V,2*U,wt);ctx.fillRect(-U,V-wt,2*U,wt);ctx.fillRect(U-wt,-V,wt,V-h);ctx.fillRect(U-wt,h,wt,V-h);}   // верх стен (у кармана — крыша дома)
  // вывеска над воротами (снаружи, чтобы не закрывать штору)
  ctx.fillStyle='#1d4fa8';ctx.fillRect(U+1,-h-6,12,2*h+12);ctx.fillStyle='#e8b923';ctx.fillRect(U+11,-h-6,2,2*h+12);   // на фасаде, над въездом
  ctx.translate(U+6,0);textAlong(S.rot,(S.depot?t('burglar.depot_sign'):S.idle?'':t('hud.shop_sign')),0,0,8,'#ffffff',null,2*h);
  ctx.restore();
}
// надпись вдоль оси v (в осях «от ворот», rot — их поворот), всегда читается не вверх ногами
function textAlong(rot,str,u,v,size,col,stroke,maxW){
  ctx.save();ctx.translate(u,v);const wa=rot+PI/2;ctx.rotate(PI/2+(Math.cos(wa)<0?PI:0));
  ctx.font='bold '+size+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
  if(maxW){const w=ctx.measureText(str).width;if(w>maxW)ctx.scale(maxW/w,1);}
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=3;ctx.strokeText(str,0,0);}ctx.fillStyle=col;ctx.fillText(str,0,0);ctx.restore();}
// ночью: лампа над воротами и свет внутри
LIGHT_SOURCES.push(()=>{const L=DAYTIME.garage;if(!L)return;
  for(const S of SHOPS.concat(DEPOTS,IDLEBAYS)){const p=S.w(S.U+6,0);addLight(p[0],p[1],L.r,L.col,.9);
    if(S.roofA<.98)for(const lu of[-.55,.45]){const q=S.w(lu*S.U,0);addLight(q[0],q[1],L.r*1.2,L.col,1-S.roofA);}}});
// дом с нишами-гаражами (CityMap › building.bays): снаружи — цельный прямоугольный дом; в стене у ворот ниши проём, в крыше «окно» над нишей,
// которое закрывает крыша самого бокса (тот же цвет, тает, когда игрок внутри). Боксы рисуются здесь же: внутренние стены, окно, ворота
const BAY_SIDES={front:{n:[0,-1],along:'u'},back:{n:[0,1],along:'u'},right:{n:[1,0],along:'v'},left:{n:[-1,0],along:'v'}};
function drawBayBuilding(b){
  const kk=.075*b.hgt,ox=(b.cx-cam.x)*kk,oy=(b.cy-cam.y)*kk,ca=Math.cos(b.a),sa=Math.sin(b.a),hw=b.hw,hh=b.hh;
  const wp=(u,v)=>[b.cx+ca*u-sa*v,b.cy+sa*u+ca*v];
  // стены: четыре ребра, у ворот каждой ниши — проём (S.half в обе стороны от середины ниши)
  const wall={front:[[-hw,-hh],[hw,-hh]],back:[[-hw,hh],[hw,hh]],right:[[hw,-hh],[hw,hh]],left:[[-hw,-hh],[-hw,hh]]},segs=[];
  for(const side of Object.keys(wall)){
    const u=BAY_SIDES[side].along==='u',[A,C]=wall[side],gaps=b.bays.filter(q=>q.side===side).map(q=>[q.off-q.shop.half,q.off+q.shop.half]).sort((x,y)=>x[0]-y[0]);
    const pt=(c)=>u?[c,A[1]]:[A[0],c];let c0=u?A[0]:A[1];const c1=u?C[0]:C[1];
    for(const g of gaps){segs.push([pt(c0),pt(g[0])]);c0=g[1];}
    segs.push([pt(c0),pt(c1)]);}
  ctx.fillStyle=b.side;ctx.beginPath();
  for(const[P,Q]of segs){let a=wp(...P),c2=wp(...Q);if((c2[0]-a[0])*oy-(c2[1]-a[1])*ox<0){const q=a;a=c2;c2=q;}
    ctx.moveTo(a[0],a[1]);ctx.lineTo(c2[0],c2[1]);ctx.lineTo(c2[0]+ox,c2[1]+oy);ctx.lineTo(a[0]+ox,a[1]+oy);ctx.closePath();}
  ctx.fill('nonzero');
  // крыша: кант и плита с окнами над нишами (even-odd), обычная отделка поверх
  ctx.save();ctx.translate(b.cx+ox,b.cy+oy);ctx.rotate(b.a);
  const rim=(x,y,w,h)=>{ctx.beginPath();ctx.rect(x,y,w,h);for(const q of b.bays)ctx.rect(q.lu-q.hw,q.lv-q.hh,2*q.hw,2*q.hh);ctx.fill('evenodd');};
  ctx.fillStyle=b.edge;rim(-hw,-hh,hw*2,hh*2);
  ctx.fillStyle=b.roof;rim(-hw+5,-hh+5,hw*2-10,hh*2-10);
  if(hw>22&&hh>18){const ax=-hw+8+b.ac*(hw*2-38);ctx.fillStyle='rgba(0,0,0,.18)';ctx.fillRect(ax,-hh+9,22,16);ctx.fillStyle='rgba(255,255,255,.12)';ctx.fillRect(ax+2,-hh+11,18,4);}
  ctx.restore();
  for(const q of b.bays)drawShopShell(q);
}
