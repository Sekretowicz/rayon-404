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
      addLight(bx,by,T.r*(isReversing(c)?1.5:1),T.col,isReversing(c)?1:.75);}}
  const S=DAYTIME.siren.r;
  if(c.type==='fire'&&c.siren){const f=(time*9|0)%2===0;addLight(c.x,c.y,S,f?SIREN_RED:SIREN_WHITE,f?1:.7);}
  else if(c.type==='ambulance'&&c.siren){const f=(time*8|0)%2===0,[x1,y1]=at(0,-h/3),[x2,y2]=at(0,h/3);addLight(x1,y1,S*.85,SIREN_BLUE,f?1:.3);addLight(x2,y2,S*.85,SIREN_BLUE,f?.3:1);}
  else if(c.type==='utility'&&c.driver){const f=(time*6|0)%2;addLight(c.x,c.y,S*.8,SIREN_AMBER,f?.45:.9);}
  else if(c.police&&(SIREN_HALO.has(c.type)||!CAR_DRAW[c.type])&&(c.driver==='ai'||c.rb)&&stars()>0){const f=(time*8|0)%2===0;
    const[x1,y1]=at(0,-h/3),[x2,y2]=at(0,h/3);addLight(x1,y1,S,SIREN_RED,f?1:.25);addLight(x2,y2,S,SIREN_BLUE,f?.25:1);}
}

// ---------- СПРАЙТЫ СВЕТА ----------
// Белые (для выреза из тёмного слоя) и цветные (для свечения) пятна, нарисованные один раз попиксельно.
// Пятно — круг SPR×SPR; конус — вершина в точке (0, SPR), длина SPR, по ширине 2·SPR.
const SPR=128,sprCache=new Map();
function lightSprite(col,cone){const key=(cone?'c':'p')+(col?col.join(','):'w');let cv=sprCache.get(key);if(cv)return cv;
  cv=document.createElement('canvas');cv.width=cone?SPR:SPR;cv.height=cone?SPR*2:SPR;
  const g=cv.getContext('2d'),im=g.createImageData(cv.width,cv.height),d=im.data,[r,gg,b]=col||[255,255,255],sp=DAYTIME.head.spread;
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
  updateAmbient();
  if(lumOf(AMB)>.995){lights.length=0;return;}          // день: фильтра нет
  if(NIGHT>0)for(const fn of LIGHT_SOURCES)fn();
  const m=ctx.getTransform(),W=cv.width,Hh=cv.height,lw=Math.ceil(W*LS),lh=Math.ceil(Hh*LS);
  if(lcv.width!==lw||lcv.height!==lh){lcv.width=lw;lcv.height=lh;}
  // видимые источники
  const vis=lights.filter(L=>{const sx=m.a*L.x+m.e,sy=m.d*L.y+m.f,rs=L.r*m.a;return sx>-rs&&sx<W+rs&&sy>-rs&&sy<Hh+rs;});
  const g=lctx;g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='source-over';g.globalAlpha=1;
  g.fillStyle=`rgb(${AMB[0]},${AMB[1]},${AMB[2]})`;g.fillRect(0,0,lw,lh);
  g.globalCompositeOperation='destination-out';
  for(const L of vis){g.globalAlpha=clamp(L.a*NIGHT,0,1);stampLight(g,L,m,LS,lightSprite(null,L.dir!=null));}
  g.globalAlpha=1;g.globalCompositeOperation='source-over';
  ctx.save();ctx.setTransform(1,0,0,1,0,0);
  ctx.globalCompositeOperation='multiply';ctx.drawImage(lcv,0,0,W,Hh);
  ctx.globalCompositeOperation='lighter';
  for(const L of vis){ctx.globalAlpha=clamp(L.a*NIGHT*(L.dir!=null?.22:.4),0,1);stampLight(ctx,L,m,1,lightSprite(L.col,L.dir!=null));}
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
