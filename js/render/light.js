// «Район 404» — время суток и освещение: игровые часы, тёмный фильтр на мир, источники света (фары, габариты, мигалки, огонь).
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
// Числа и цвета — data/daytime.json (таблица DAYTIME в data.js).
'use strict';
// ---------- ЧАСЫ ----------
// CLOCK.h — игровой час 0…24 (дробный: 19.5 — 19:30); speed — ускорение хода (режим разработчика), 0 — часы стоят.
const CLOCK={h:DAYTIME.start,speed:1};
function tickClock(dt){CLOCK.h=((CLOCK.h+dt*CLOCK.speed*24/(DAYTIME.dayMin*60))%24+24)%24;}   // из update()
function setClock(h){CLOCK.h=((h%24)+24)%24;}
function clockText(){const m=Math.floor(CLOCK.h*60)%1440;return String(m/60|0).padStart(2,'0')+':'+String(m%60).padStart(2,'0');}
// цвет освещения в час h: линейно между точками DAYTIME.amb, после последней — к первой следующих суток
function ambientAt(h){const A=DAYTIME.amb,n=A.length;
  let i=n-1;while(i>0&&A[i][0]>h)i--;
  const a=A[h<A[0][0]?n-1:i],b=A[h<A[0][0]?0:(i+1)%n],span=((b[0]-a[0])%24+24)%24||24,q=(((h-a[0])%24+24)%24)/span;
  return[0,1,2].map(k=>Math.round(a[1][k]+(b[1][k]-a[1][k])*q));}
const lumOf=c=>(c[0]*.299+c[1]*.587+c[2]*.114)/255;
const LUM_MIN=Math.min(...DAYTIME.amb.map(p=>lumOf(p[1])));
// AMB — цвет освещения на этот кадр; NIGHT — 0 днём … 1 в самую тёмную ночь: насколько горят фары и прочие огни
let AMB=[255,255,255],NIGHT=0;
function updateAmbient(){AMB=ambientAt(CLOCK.h);NIGHT=clamp((DAYTIME.on-lumOf(AMB))/Math.max(.01,DAYTIME.on-LUM_MIN),0,1);}

// ---------- СОЛНЦЕ И ТЕНИ ----------
// Солнце идёт по небу вместе с часами (data/daytime.json › sun): восходит на северо-востоке, в полдень на юге, садится на северо-западе.
// SUN.dx, SUN.dy — единичное направление тени в мире (на север — вверх, y < 0); SUN.len — длина тени в высотах предмета;
// SUN.x, SUN.y — сдвиг тени на 1 px высоты (= направление × длина); SUN.el — высота солнца, рад; SUN.k — сила теней 0…1 (ночью 0).
// Ночью направление и длина остаются последними дневными — по ним лежат короткие «контактные» тени машин и людей.
const SUN={dx:-.5,dy:.87,len:.6,x:0,y:0,el:.6,k:0};
function updateSun(){const S=DAYTIME.sun,q=(CLOCK.h-S.rise)/(S.set-S.rise);
  if(q>0&&q<1){const el=S.elev*Math.sin(PI*q),az=S.az0+(2*PI-2*S.az0)*q;   // азимут от севера по часовой: az0 → юг (π) → 2π−az0
    SUN.dx=-Math.sin(az);SUN.dy=Math.cos(az);SUN.el=el;SUN.len=Math.min(S.maxLen,1/Math.tan(Math.max(el,.01)));SUN.k=clamp(el/S.fade,0,1);}
  else SUN.k=0;
  SUN.x=SUN.dx*SUN.len;SUN.y=SUN.dy*SUN.len;}
// сдвиг тени предмета высотой hpx (px мира) в его осях, повёрнутых на угол a: днём — от солнца, ночью — base px в ту же сторону
function shadowOff(hpx,a=0,base=2){const k=SUN.k,x=SUN.x*hpx*k+SUN.dx*base,y=SUN.y*hpx*k+SUN.dy*base,ca=Math.cos(a),sa=Math.sin(a);
  return[x*ca+y*sa,-x*sa+y*ca];}
// тень многоугольника P ([[x,y]…]), поднятого на (ox, oy): полосы вдоль рёбер + сдвинутый контур — в текущий путь g.
// Все части одной ориентации, так что заливка nonzero даёт объединение без дыр (и для вогнутых контуров). Основание не входит — его закрывает сам предмет.
function sweepPoly(g,P,ox,oy){const n=P.length;let s=0;
  for(let i=0;i<n;i++){let a=P[i],b=P[(i+1)%n];s+=a[0]*b[1]-b[0]*a[1];if((b[0]-a[0])*oy-(b[1]-a[1])*ox<0){const q=a;a=b;b=q;}
    g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.lineTo(b[0]+ox,b[1]+oy);g.lineTo(a[0]+ox,a[1]+oy);g.closePath();}
  for(let i=0;i<n;i++){const p=P[s>=0?i:n-1-i];i?g.lineTo(p[0]+ox,p[1]+oy):g.moveTo(p[0]+ox,p[1]+oy);}g.closePath();}
// высота дома в px мира: из этажности (hgt в buildings.js — .3 + 0,11 на этаж), ~3,2 м на этаж
const bldHeight=b=>b.hpx??=Math.max(1,(b.hgt-.3)/.11)*3.2*PXM;
// Слой теней: дома, деревья, эстакада метро и её опоры рисуются одним цветом в отдельный холст (края выходят мягкими),
// а затем мир умножается на него — тени не темнеют там, где перекрываются. Вызывается из draw() после машин и людей
// (они тоже оказываются в тени домов), но до деревьев, эстакады и крыш (они выше теней).
// Тени лежат на земле и от камеры не зависят, поэтому слой — в мировых координатах и с запасом вокруг экрана; перерисовывается,
// только когда экран вышел за запас, сменилась ступень масштаба, солнце заметно сдвинулось или сломалось дерево (SHADOW_REV).
// Сила теней SUN.k слой не меняет: он умножается с прозрачностью k (это то же, что цвет 255 − (255 − c)·k).
const scv=document.createElement('canvas'),sctx=scv.getContext('2d');
let SHADOW_REV=0;                                   // +1 — что-то, отбрасывающее тень, изменилось (сломано / восстановлено дерево)
const SHC={q:0,x0:0,y0:0,x1:-1,y1:-1,sx:NaN,sy:NaN,rev:-1,hmax:0};
function drawSunShadows(L,Rr,Tp,B){
  updateSun();if(SUN.k<=0)return;
  const C=SHC,m=ctx.getTransform(),q=Math.pow(2,Math.round(Math.log2(m.a*LS)*2)/2);   // px слоя на px мира: ступени по полоктавы
  if(!C.hmax)for(const b of buildings)if(b.pts)C.hmax=Math.max(C.hmax,bldHeight(b));
  const moved=Math.hypot(SUN.x-C.sx,SUN.y-C.sy)*Math.max(C.hmax,METRO.h*PXM)*q;          // на сколько px слоя ушёл конец самой длинной тени
  if(q!==C.q||L<C.x0||Rr>C.x1||Tp<C.y0||B>C.y1||C.rev!==SHADOW_REV||!(moved<1.5)){
    const mx=(Rr-L)*.35,my=(B-Tp)*.35;
    Object.assign(C,{q,x0:L-mx,y0:Tp-my,x1:Rr+mx,y1:B+my,sx:SUN.x,sy:SUN.y,rev:SHADOW_REV});
    renderShadows(C);}
  ctx.save();ctx.globalCompositeOperation='multiply';ctx.globalAlpha=SUN.k;
  ctx.drawImage(scv,C.x0,C.y0,C.x1-C.x0,C.y1-C.y0);ctx.restore();
}
function renderShadows(C){
  const{q,x0:L,y0:Tp,x1:Rr,y1:B}=C,lw=Math.ceil((Rr-L)*q),lh=Math.ceil((B-Tp)*q),g=sctx;
  if(scv.width!==lw||scv.height!==lh){scv.width=lw;scv.height=lh;}
  g.setTransform(1,0,0,1,0,0);g.fillStyle='#fff';g.fillRect(0,0,lw,lh);
  g.setTransform(q,0,0,q,-L*q,-Tp*q);
  const col=`rgb(${DAYTIME.sun.col.join(',')})`;g.fillStyle=col;g.strokeStyle=col;
  // дома: прямоугольник слоя, расширенный против солнца на самую длинную тень
  g.beginPath();
  const far=(C.hmax||0)*Math.hypot(SUN.x,SUN.y);   // самая длинная тень: из чанков берём и дома за краем слоя
  for(const b of bldIn(L-far,Tp-far,Rr+far,B+far)){if(!b.pts||b.gone)continue;const H=bldHeight(b),ox=SUN.x*H,oy=SUN.y*H,r=b.rad;
    if(Math.max(b.cx,b.cx+ox)+r<L||Math.min(b.cx,b.cx+ox)-r>Rr||Math.max(b.cy,b.cy+oy)+r<Tp||Math.min(b.cy,b.cy+oy)-r>B)continue;
    sweepPoly(g,b.pts,ox,oy);}
  g.fill('nonzero');
  // деревья: эллипс от подножия вдоль солнца — крона плюс ствол под ней, не отрываясь от дерева
  const ang=Math.atan2(SUN.dy,SUN.dx),ca=Math.cos(ang),sa=Math.sin(ang),pad=UM(60)*Math.max(1,SUN.len);
  g.beginPath();
  treesIn(L-pad,Tp-pad,Rr+pad,B+pad,tr=>{if(tr.broken)return;const d=tr.r*1.3*SUN.len,cx=tr.x+ca*d*.55,cy=tr.y+sa*d*.55,rx=d*.45+tr.r*.95;
    if(cx+rx<L||cx-rx>Rr||cy+rx<Tp||cy-rx>B)return;
    g.moveTo(cx+ca*rx,cy+sa*rx);g.ellipse(cx,cy,rx,tr.r*.9,ang,0,2*PI);});
  g.fill();
  metroSunShadow(g,L,Rr,Tp,B);
}

// ---------- ИСТОЧНИКИ СВЕТА ----------
// Свет копится в списке lights за кадр и сжигается в drawLighting(). Два способа добавить свет:
//  1) прямо во время рисования: addLight(x, y, радиус, [r,g,b], яркость, направление, полуугол) — как фары в carNightLights;
//  2) постоянный источник: LIGHT_SOURCES.push(() => { for (const l of lamps) addLight(l.x, l.y, …); }) — функция
//     вызывается каждый кадр, когда темно (так светят фонари и прочие объекты карты — objects.js). Координаты — мировые, радиус — в px мира.
// Без направления — круглое пятно, с направлением (рад) и полууглом — конус, как у фар.
let lights=[];
const LIGHT_SOURCES=[];
function addLight(x,y,r,col,a=1,dir=null,spread=0){if(NIGHT>0&&a>0)lights.push({x,y,r,col,a,dir,spread});}
// встроенные источники: огонь, горящие машины и люди, слабый свет вокруг игрока
LIGHT_SOURCES.push(()=>{const F=DAYTIME.fire,fl=.85+Math.sin(time*13)*.08+Math.sin(time*31)*.05;   // огонь мерцает
  for(const f of flames)addLight(f.x,f.y,F.r*(.6+f.r/30),F.col,fl*Math.min(1,f.life/3));
  for(const c of cars)if(c.burnT>0&&!c.dead)addLight(c.x,c.y,F.r*.8,F.col,fl*.8);
  for(const p of peds)if(p.burn>0&&!p.dead)addLight(p.x,p.y,F.r*.5,F.col,fl*.7);
  if(player.burn>0)addLight(player.x,player.y,F.r*.5,F.col,fl*.7);
  const P=DAYTIME.player;if(P.r>0&&!player.car&&state!=='menu')addLight(player.x,player.y,P.r,P.col,.45);});

// огни машины ночью; вызывается из drawCar (только для видимых, не сгоревших машин).
// Фары и габариты — у машины с водителем; мигалки — по тем же правилам, что и ореол мигалок в drawCar.
const SIREN_RED=[255,40,40],SIREN_BLUE=[60,100,255],SIREN_WHITE=[255,245,240],SIREN_AMBER=[255,160,30];
function carNightLights(c){
  if(NIGHT<=0||ctx.canvas!==cv)return;              // витрина машин (dev.js) рисует на свой холст — без света
  const w=c.spec.w,h=c.spec.h,ca=Math.cos(c.a),sa=Math.sin(c.a),at=(x,y)=>[c.x+ca*x-sa*y,c.y+sa*x+ca*y];
  if(c.spec.neon)addLight(c.x,c.y,DAYTIME.neon.r*(.92+Math.sin(time*3.2)*.08),c.spec.neonRGB,.8);   // неон под днищем — горит и у пустой машины
  if(c.driver&&!c.spec.heli){   // у вертолёта нет автомобильных фар
   const H=DAYTIME.head,T=DAYTIME.tail,yl=Math.max(2,h/2-3);
    for(const s of[-1,1]){const[fx,fy]=at(w/2-1,s*yl),[bx,by]=at(-w/2,s*yl);
      addLight(fx,fy,H.r,H.col,.85,c.a,H.spread);
      const lit=isReversing(c)||isBraking(c);addLight(bx,by,T.r*(lit?1.5:1),T.col,lit?1:.75);}}
  const S=DAYTIME.siren.r;
  if(c.type==='fire'&&c.siren){const f=(time*9|0)%2===0;addLight(c.x,c.y,S,f?SIREN_RED:SIREN_WHITE,f?1:.7);}
  else if(c.type==='ambulance'&&c.siren){const f=(time*8|0)%2===0,[x1,y1]=at(0,-h/3),[x2,y2]=at(0,h/3);addLight(x1,y1,S*.85,SIREN_BLUE,f?1:.3);addLight(x2,y2,S*.85,SIREN_BLUE,f?.3:1);}
  else if(c.type==='utility'&&c.driver){const f=(time*6|0)%2;addLight(c.x,c.y,S*.8,SIREN_AMBER,f?.45:.9);}
  else if((SIREN_HALO.has(c.type)||!CAR_DRAW[c.type])&&copLights(c)){
    const f=(time*8|0)%2===0;   // sceneLights — сцена за окном метро
    const[x1,y1]=at(0,-h/3),[x2,y2]=at(0,h/3);addLight(x1,y1,S,SIREN_RED,f?1:.25);addLight(x2,y2,S,SIREN_BLUE,f?.25:1);}
}

// ---------- СПРАЙТЫ СВЕТА ----------
// Белые (для выреза из тёмного слоя) и цветные (для свечения) пятна, нарисованные один раз попиксельно.
// Пятно — круг SPR×SPR; конус — вершина в точке (0, SPR), длина SPR, по ширине 2·SPR.
const SPR=128,sprCache=new Map();
function lightSprite(col,cone,sp0){const sp=sp0||DAYTIME.head.spread,key=(cone?'c'+sp.toFixed(3):'p')+(col?col.join(','):'w');let cv=sprCache.get(key);if(cv)return cv;   // sp0 — полуугол конуса (по умолчанию как у фар)
  cv=document.createElement('canvas');cv.width=cone?SPR:SPR;cv.height=cone?SPR*2:SPR;
  const g=cv.getContext('2d'),im=g.createImageData(cv.width,cv.height),d=im.data,[r,gg,b]=col||[255,255,255];
  for(let y=0;y<cv.height;y++)for(let x=0;x<cv.width;x++){let a;
    if(cone){const dx=x+.5,dy=y+.5-SPR,dist=Math.hypot(dx,dy)/SPR,ang=Math.abs(Math.atan2(dy,dx));
      const edge=clamp((sp-ang)/(sp*.45),0,1);a=dist>=1?0:edge*edge*(1-dist)**1.4*clamp(dist*6+.35,0,1);}
    else{const dist=Math.hypot(x+.5-SPR/2,y+.5-SPR/2)/(SPR/2);a=dist>=1?0:(1-dist)**2;}
    const i=(y*cv.width+x)*4;d[i]=r;d[i+1]=gg;d[i+2]=b;d[i+3]=a*255;}
  g.putImageData(im,0,0);sprCache.set(key,cv);return cv;}
function stampLight(g,L,m,k,spr){   // m — преобразование мир→пиксели холста, k — масштаб холста к основному
  const sx=(m.a*L.x+m.e)*k,sy=(m.d*L.y+m.f)*k,rs=L.r*m.a*k;
  if(L.dir==null){g.drawImage(spr,sx-rs,sy-rs,rs*2,rs*2);return;}
  g.setTransform(Math.cos(L.dir),Math.sin(L.dir),-Math.sin(L.dir),Math.cos(L.dir),sx,sy);g.drawImage(spr,0,-rs,rs,rs*2);g.setTransform(1,0,0,1,0,0);}

// ---------- ТЁМНЫЙ ФИЛЬТР ----------
// Весь мир (что уже нарисовано на ctx к этому моменту) одним слоем умножается на цвет освещения. Слой рисуется в отдельный холст
// в половинном разрешении; в нём источники света вырезают дыры (destination-out) — там мир остаётся своего цвета.
// Затем поверх — цветное свечение источников (lighter). Вызывается из draw() до интерфейса: HUD не затемняется.
const LS=.5,lcv=document.createElement('canvas'),lctx=lcv.getContext('2d');
function drawLighting(){
  drawStoreDark();                                       // тьма в обворовываемом магазине и фонарик (stores.js) — и днём
  updateAmbient();
  if(lumOf(AMB)>.995){lights.length=0;return;}          // день: фильтра нет
  if(NIGHT>0)for(const fn of LIGHT_SOURCES)fn();
  const m=ctx.getTransform(),W=cv.width,Hh=cv.height,lw=Math.ceil(W*LS),lh=Math.ceil(Hh*LS);
  if(lcv.width!==lw||lcv.height!==lh){lcv.width=lw;lcv.height=lh;}
  // видимые источники
  const vis=compact(lights,L=>{const sx=m.a*L.x+m.e,sy=m.d*L.y+m.f,rs=L.r*m.a;return sx>-rs&&sx<W+rs&&sy>-rs&&sy<Hh+rs;});   // видимые — в том же списке
  const g=lctx;g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='source-over';g.globalAlpha=1;
  g.fillStyle=`rgb(${AMB[0]},${AMB[1]},${AMB[2]})`;g.fillRect(0,0,lw,lh);
  g.globalCompositeOperation='destination-out';
  for(const L of vis){g.globalAlpha=clamp(L.a*NIGHT,0,1);stampLight(g,L,m,LS,lightSprite(null,L.dir!=null,L.spread));}
  g.globalAlpha=1;g.globalCompositeOperation='source-over';
  ctx.save();ctx.setTransform(1,0,0,1,0,0);
  ctx.globalCompositeOperation='multiply';ctx.drawImage(lcv,0,0,W,Hh);
  ctx.globalCompositeOperation='lighter';
  for(const L of vis){ctx.globalAlpha=clamp(L.a*NIGHT*(L.dir!=null?.22:.4),0,1);stampLight(ctx,L,m,1,lightSprite(L.col,L.dir!=null,L.spread));}
  ctx.restore();
  lights.length=0;
}

// ---------- ЧАСЫ В ИНТЕРФЕЙСЕ ----------
// вверху слева от миникарты: солнце или луна и время; вызывается из drawHUD
function drawClock(){
  const y=30,day=NIGHT<.5;
  ctx.save();ctx.font='900 20px system-ui';ctx.textAlign='left';const s=clockText(),tw=ctx.measureText(s).width,ix=VW-MM-24-(tw+22);
  ctx.translate(ix+8,y-7);
  if(day){ctx.fillStyle='#ffd23a';ctx.strokeStyle='#000';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,6,0,7);ctx.stroke();ctx.fill();
    ctx.strokeStyle='#ffd23a';ctx.lineWidth=1.6;for(let i=0;i<8;i++){const a=i*PI/4;ctx.beginPath();ctx.moveTo(Math.cos(a)*8,Math.sin(a)*8);ctx.lineTo(Math.cos(a)*10.5,Math.sin(a)*10.5);ctx.stroke();}}
  else{ctx.fillStyle='#dfe6ff';ctx.strokeStyle='#000';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,7,PI*.35,PI*1.65);ctx.arc(3.5,0,5.5,PI*1.45,PI*.55,true);ctx.closePath();ctx.stroke();ctx.fill();}
  ctx.translate(-(ix+8),-(y-7));
  outlined(s,ix+20,y,day?'#fff':'#c8d4ff',4);
  if(DEV.on&&CLOCK.speed!==1){ctx.font='bold 12px system-ui';ctx.textAlign='right';outlined(CLOCK.speed?'×'+CLOCK.speed:'⏸',ix+20+tw,y+16,'#c9a6ff',3);}
  ctx.restore();
}
