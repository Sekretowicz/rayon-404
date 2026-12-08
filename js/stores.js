// «Район 404» — магазины с интерьером: здание карты с props.service=store (tools/stores.py).
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
// Дом полый для людей (стены по контуру, проём двери — как вестибюль метро, collision.js › hollowSolid) и сплошной для машин.
// Внутри — обычные объекты карты (props.store_of: стеллажи, кассы, холодильники — ассеты категории «Магазин»), их рисует objects.js.
// Здесь: стены с раздвижной стеклянной дверью, пол плиткой, крыша, которая тает, когда игрок внутри, козырёк с вывеской, свет ночью.
// Тьма и фонарик: пока грабитель обворовывает магазин (burg.open), интерьер затемняется (S.dk), у игрока внутри горит фонарик (drawStoreDark, зовётся из drawLighting).
// Числа — data/objects.json › stores; расстановку интерьера пишет python tools/stores.py fill.
'use strict';
const STCFG=DATA.objects.stores||null;
const STORES=[];
if(STCFG){
  nums(STCFG,['wall_m','door_m','roof_alpha','roof_fade_s'],'objects.json › stores');
  if(STCFG.dark)nums(STCFG.dark,['fade_s','ambient_m','ambient_a'],'objects.json › stores › dark');
  if(STCFG.flashlight)nums(STCFG.flashlight,['range_m','spread_deg','glow_a','near_m'],'objects.json › stores › flashlight');
  const wallM=STCFG.wall_m*DATA_PXM/2,doorR=STCFG.door_m*DATA_PXM/2;
  for(const b of buildings){
    if(b.service!=='store'||!b.sdoor)continue;
    const P=b.pts,n=P.length,segs=[];
    for(let i=0;i<n;i++){const p=P[i],q=P[(i+1)%n];segs.push({x1:p[0],y1:p[1],x2:q[0],y2:q[1],m:wallM});}
    const d=b.sdoor;
    let di=0,bd=1e18;                                // ребро, на котором дверь
    for(let i=0;i<n;i++){const s=segs[i],dd=segD(d[0],d[1],s);if(dd<bd){bd=dd;di=i;}}
    const e=segs[di],el=Math.hypot(e.x2-e.x1,e.y2-e.y1)||1,tx=(e.x2-e.x1)/el,ty=(e.y2-e.y1)/el;
    let nx=ty,ny=-tx;if(inPoly(P,d[0]+nx*4,d[1]+ny*4)){nx=-nx;ny=-ny;}   // нормаль наружу
    b.hollow={segs,gaps:[{x:d[0],y:d[1],r:doorR}],car:true};
    const fp=new Path2D(),rp=new Path2D();
    P.forEach((p,i)=>{i?fp.lineTo(p[0],p[1]):fp.moveTo(p[0],p[1]);i?rp.lineTo(p[0]-b.cx,p[1]-b.cy):rp.moveTo(p[0]-b.cx,p[1]-b.cy);});fp.closePath();rp.closePath();
    // потолочные светильники сеткой по контуру
    const lamps=[],g=STCFG.light.grid_m*DATA_PXM,ca=Math.cos(b.a),sa=Math.sin(b.a);
    for(let u=-b.hw+g/2;u<b.hw;u+=g)for(let v=-b.hh+g/2;v<b.hh;v+=g){const x=b.cx+ca*u-sa*v,y=b.cy+sa*u+ca*v;if(inPoly(P,x,y))lamps.push([x,y]);}
    const S={b,door:d,di,tx,ty,nx,ny,fp,rp,lamps,roofA:1,open:0,dk:0};
    b.sint=S;STORES.push(S);
  }
  if(STORES.length){CHUNKS.clear();chLast=null;}                 // маска столкновений могла быть уже построена — перестроится
}
// плитка в шахматку: узор 2×2 плитки
const STPAT=(()=>{if(!STCFG)return null;const F=STCFG.floor,T=Math.round(F.tile_m*DATA_PXM),c=document.createElement('canvas');c.width=c.height=T*2;const g=c.getContext('2d');
  g.fillStyle=F.tile;g.fillRect(0,0,T*2,T*2);g.fillStyle=F.tile2;g.fillRect(0,0,T,T);g.fillRect(T,T,T,T);
  g.strokeStyle=F.grout;g.lineWidth=1;g.beginPath();g.moveTo(.5,0);g.lineTo(.5,T*2);g.moveTo(T+.5,0);g.lineTo(T+.5,T*2);g.moveTo(0,.5);g.lineTo(T*2,.5);g.moveTo(0,T+.5);g.lineTo(T*2,T+.5);g.stroke();
  return ctx.createPattern(c,'repeat');})();

// ---------- логика (из update) ----------
// тьма: в магазине, который сейчас грабят (грабитель взломал сигнализацию — свет выключен), игрок видит только в луче фонарика
let storeFlash=null;                                  // магазин, где у игрока горит фонарик (иначе null)
const storeDarkWant=b=>!!(typeof burg!=='undefined'&&burg&&burg.open.some(o=>o.b===b));
function updStores(){
  storeFlash=null;
  if(!STORES.length)return;
  const fade=dt/STCFG.roof_fade_s,od=STCFG.doors.open_dist_m*DATA_PXM;
  for(const S of STORES){const b=S.b;
    const dw=STCFG.dark?storeDarkWant(b):false;S.dk=clamp(S.dk+(dw?1:-1)*dt/(STCFG.dark?STCFG.dark.fade_s:1),0,1);
    if(S.dk>0&&STCFG.flashlight&&!player.car&&state==='play'&&inPoly(b.pts,player.x,player.y))storeFlash=S;
    const nearP=Math.abs(player.x-b.cx)<b.rad+400&&Math.abs(player.y-b.cy)<b.rad+400;
    if(!nearP){S.roofA=Math.min(1,S.roofA+fade);S.open=Math.max(0,S.open-dt*3);continue;}
    const inside=!player.car&&state==='play'&&inPoly(b.pts,player.x,player.y);
    S.roofA=clamp(S.roofA+(inside?-fade:fade),STCFG.roof_alpha,1);
    let want=Math.hypot(player.x-S.door[0],player.y-S.door[1])<od&&!player.car;
    if(!want)for(const p of peds)if(!p.dead&&Math.abs(p.x-S.door[0])<od&&Math.abs(p.y-S.door[1])<od&&Math.hypot(p.x-S.door[0],p.y-S.door[1])<od){want=true;break;}
    S.open=clamp(S.open+(want?1:-1)*dt*3,0,1);}
}

// ---------- рисование ----------
// пол — на земле, до объектов интерьера и людей
function drawStoreFloors(L,Rr,Tp,B){
  for(const S of STORES){const b=S.b;if(b.cx+b.rad<L||b.cx-b.rad>Rr||b.cy+b.rad<Tp||b.cy-b.rad>B)continue;
    ctx.save();ctx.clip(S.fp);ctx.translate(b.cx,b.cy);ctx.rotate(b.a);ctx.fillStyle=STPAT;ctx.fillRect(-b.hw,-b.hh,b.hw*2,b.hh*2);
    // порог у двери: светлая полоса
    ctx.restore();
    ctx.save();ctx.translate(S.door[0],S.door[1]);ctx.rotate(Math.atan2(S.ty,S.tx));ctx.fillStyle='rgba(255,255,255,.35)';ctx.fillRect(-STCFG.door_m*DATA_PXM/2,-3,STCFG.door_m*DATA_PXM,6);ctx.restore();}
}
// здание вместо обычного: стены (с проёмом двери и стеклянными створками), крыша тает, козырёк с вывеской
function drawStoreBuilding(b){
  const S=b.sint,kk=.075*b.hgt,ox=(b.cx-cam.x)*kk,oy=(b.cy-cam.y)*kk,P=b.pts,n=P.length,half=STCFG.door_m*DATA_PXM/2,D=S.door;
  // рёбра стен; ребро с дверью разбито проёмом
  const edges=[];
  for(let i=0;i<n;i++){const p=P[i],q=P[(i+1)%n];
    if(i===S.di){edges.push([p,[D[0]-S.tx*half,D[1]-S.ty*half]]);edges.push([[D[0]+S.tx*half,D[1]+S.ty*half],q]);}else edges.push([p,q]);}
  ctx.fillStyle=b.side;ctx.beginPath();
  for(const[p,q]of edges){let a=p,c=q;if((c[0]-a[0])*oy-(c[1]-a[1])*ox<0){const tv=a;a=c;c=tv;}
    ctx.moveTo(a[0],a[1]);ctx.lineTo(c[0],c[1]);ctx.lineTo(c[0]+ox,c[1]+oy);ctx.lineTo(a[0]+ox,a[1]+oy);ctx.closePath();}
  ctx.fill('nonzero');
  // раздвижные створки: стекло от пола до верха стены, расходятся от середины
  {const o=S.open*half*.92,gl=STCFG.doors.glass;ctx.fillStyle=gl;ctx.strokeStyle=STCFG.doors.frame;ctx.lineWidth=1.5;ctx.globalAlpha=.55;
    for(const sg of[-1,1]){const a0=[D[0]+S.tx*sg*o,D[1]+S.ty*sg*o],a1=[D[0]+S.tx*sg*half,D[1]+S.ty*sg*half];
      if(Math.hypot(a1[0]-a0[0],a1[1]-a0[1])<1)continue;
      ctx.beginPath();ctx.moveTo(a0[0],a0[1]);ctx.lineTo(a1[0],a1[1]);ctx.lineTo(a1[0]+ox,a1[1]+oy);ctx.lineTo(a0[0]+ox,a0[1]+oy);ctx.closePath();ctx.fill();ctx.stroke();}
    ctx.globalAlpha=1;}
  // крыша: плита по контуру, тает; кант и стены сверху — всегда
  ctx.save();ctx.translate(b.cx+ox,b.cy+oy);
  ctx.globalAlpha=S.roofA;ctx.fillStyle=b.roof;ctx.fill(S.rp);ctx.globalAlpha=1;
  ctx.save();ctx.clip(S.rp);ctx.strokeStyle=b.edge;ctx.lineWidth=8;ctx.lineJoin='round';ctx.stroke(S.rp);ctx.restore();
  if(S.roofA>.5){ctx.globalAlpha=clamp((S.roofA-.5)/.5,0,1)*.9;   // вентиляция на крыше
    ctx.rotate(b.a);ctx.fillStyle='rgba(0,0,0,.16)';ctx.fillRect(-b.hw*.3,-b.hh*.2,Math.min(b.hw*.4,40),Math.min(b.hh*.3,22));ctx.fillStyle='rgba(255,255,255,.12)';ctx.fillRect(-b.hw*.3+2,-b.hh*.2+2,Math.min(b.hw*.4,40)-4,4);ctx.globalAlpha=1;}
  ctx.restore();
  drawCanopy(STCFG.canopy,D,S.tx,S.ty,S.nx,S.ny,kk*.55,t('hud.store_sign'));
}
// козырёк над входом: полосатый, с вывеской; D — дверь, (tx,ty) — вдоль стены, (nx,ny) — наружу, k — высота (сдвиг от камеры)
function drawCanopy(C,D,tx,ty,nx,ny,k,sign){
  const w=C.width_m*DATA_PXM,dp=C.depth_m*DATA_PXM,cx=D[0]+nx*dp/2,cy=D[1]+ny*dp/2;
  ctx.save();ctx.translate(cx+(cx-cam.x)*k,cy+(cy-cam.y)*k);ctx.rotate(Math.atan2(ty,tx));
  ctx.fillStyle=C.color;ctx.fillRect(-w/2,-dp/2,w,dp);ctx.fillStyle=C.stripe;
  for(let i=0;i<8;i+=2)ctx.fillRect(-w/2+i*w/8,-dp/2,w/8,dp);
  ctx.strokeStyle='rgba(0,0,0,.35)';ctx.lineWidth=1.5;ctx.strokeRect(-w/2,-dp/2,w,dp);
  ctx.font='bold '+Math.min(dp*.7,9)+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
  if(tx<0||(Math.abs(tx)<.01&&ty<0))ctx.rotate(PI);     // надпись не вверх ногами
  ctx.fillStyle='rgba(0,0,0,.55)';const tw=ctx.measureText(sign).width+8;ctx.fillRect(-tw/2,-dp*.3,tw,dp*.6);ctx.fillStyle='#fff';ctx.fillText(sign,0,1);
  ctx.restore();
}

// ---------- ателье: вход в обычном доме (props.service=atelier), без интерьера ----------
// дверь — на ближайшей к props.door_x/door_y стене; рисуется между стенами и крышей дома (render/world.js › drawBld)
const ATCFG=DATA.objects.atelier||null;
const ATELIERS=[];
if(ATCFG){
  nums(ATCFG,['door_m','door_height'],'objects.json › atelier');
  for(const b of buildings){
    if(b.service!=='atelier'||!b.adoor)continue;
    const P=b.pts,n=P.length,d=b.adoor;
    let e=null,bd=1e18;
    for(let i=0;i<n;i++){const s={x1:P[i][0],y1:P[i][1],x2:P[(i+1)%n][0],y2:P[(i+1)%n][1],m:0},dd=segD(d[0],d[1],s);if(dd<bd){bd=dd;e=s;}}
    const el=Math.hypot(e.x2-e.x1,e.y2-e.y1)||1,tx=(e.x2-e.x1)/el,ty=(e.y2-e.y1)/el,u=clamp((d[0]-e.x1)*tx+(d[1]-e.y1)*ty,0,el),D=[e.x1+tx*u,e.y1+ty*u];
    let nx=ty,ny=-tx;if(inPoly(P,D[0]+nx*4,D[1]+ny*4)){nx=-nx;ny=-ny;}
    b.atelier={b,door:D,tx,ty,nx,ny};ATELIERS.push(b.atelier);
  }
}
function drawAtelierEntrance(b){
  const A=b.atelier,D=A.door,half=ATCFG.door_m*DATA_PXM/2,k=.075*ATCFG.door_height;
  // стеклянная дверь на стене: две створки от земли до козырька (видна, когда стена повёрнута к камере)
  if((D[0]-cam.x)*A.nx+(D[1]-cam.y)*A.ny<0){
    ctx.fillStyle=ATCFG.glass;ctx.strokeStyle=ATCFG.frame;ctx.lineWidth=1.5;
    for(const sg of[-1,1]){const p=[D[0]+A.tx*sg*half,D[1]+A.ty*sg*half];
      ctx.beginPath();ctx.moveTo(D[0],D[1]);ctx.lineTo(p[0],p[1]);ctx.lineTo(p[0]+(p[0]-cam.x)*k,p[1]+(p[1]-cam.y)*k);ctx.lineTo(D[0]+(D[0]-cam.x)*k,D[1]+(D[1]-cam.y)*k);ctx.closePath();ctx.fill();ctx.stroke();}
  }
  drawCanopy(ATCFG.canopy,D,A.tx,A.ty,A.nx,A.ny,k,t('hud.atelier_sign'));
}
LIGHT_SOURCES.push(()=>{if(!ATCFG)return;const L=ATCFG.light;
  for(const A of ATELIERS)addLight(A.door[0]+A.nx*DATA_PXM*2.2,A.door[1]+A.ny*DATA_PXM*2.2,L.radius_m*DATA_PXM,hexRGB(L.color),.9);});

// ночью: светильники под прозрачной крышей и лампа у входа
LIGHT_SOURCES.push(()=>{if(!STCFG)return;const L=STCFG.light;
  for(const S of STORES){const D=S.door;addLight(D[0]+S.nx*DATA_PXM*2.2,D[1]+S.ny*DATA_PXM*2.2,L.door_radius_m*DATA_PXM,hexRGB(L.color),.9);
    if(S.roofA<.98&&S.dk<.99){const a=(1-S.roofA)*L.intensity*(1-S.dk);for(const q of S.lamps)addLight(q[0],q[1],L.radius_m*DATA_PXM,hexRGB(L.color),a);}}});
// конус фонарика: от груди игрока вперёд; общий для ночного слоя (addLight) и слоя тьмы магазина
function storeFlashLight(){const F=STCFG.flashlight,ca=Math.cos(player.a),sa=Math.sin(player.a),o=6;
  return{x:player.x+ca*o,y:player.y+sa*o,r:F.range_m*DATA_PXM,dir:player.a,spread:F.spread_deg*PI/180};}
LIGHT_SOURCES.push(()=>{if(!storeFlash)return;const F=STCFG.flashlight,L=storeFlashLight();   // ночью фонарик вырезает дыру и в общем тёмном слое
  addLight(L.x,L.y,L.r,hexRGB(F.color),1,L.dir,L.spread);addLight(player.x,player.y,F.near_m*DATA_PXM,hexRGB(F.color),.6);});
// слой тьмы: полигон магазина затемняется (в отдельном холсте в половинном разрешении, как ночной слой), фонарик и «рука» вокруг игрока вырезают дыры
const stCv=document.createElement('canvas'),stG=stCv.getContext('2d');
function drawStoreDark(){
  if(!STORES.length||!STCFG.dark)return;
  const m=ctx.getTransform(),W=cv.width,Hh=cv.height;let any=null;
  for(const S of STORES){if(S.dk<=.001)continue;const b=S.b,sx=m.a*b.cx+m.e,sy=m.d*b.cy+m.f,rs=b.rad*m.a;
    if(sx<-rs||sx>W+rs||sy<-rs||sy>Hh+rs)continue;(any=any||[]).push(S);}
  if(!any)return;
  const lw=Math.ceil(W*LS),lh=Math.ceil(Hh*LS);if(stCv.width!==lw||stCv.height!==lh){stCv.width=lw;stCv.height=lh;}
  const D=STCFG.dark,F=STCFG.flashlight,g=stG;
  g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='source-over';g.globalAlpha=1;g.clearRect(0,0,lw,lh);
  g.fillStyle=D.color;
  for(const S of any){g.globalAlpha=S.dk;g.setTransform(m.a*LS,0,0,m.d*LS,m.e*LS,m.f*LS);g.fill(S.fp);}
  g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='destination-out';
  const fl=storeFlash&&any.includes(storeFlash)?storeFlashLight():null;
  if(fl){g.globalAlpha=1;stampLight(g,fl,m,LS,lightSprite(null,true,fl.spread));
    g.globalAlpha=D.ambient_a;stampLight(g,{x:player.x,y:player.y,r:D.ambient_m*DATA_PXM,dir:null},m,LS,lightSprite(null,false));}
  g.globalAlpha=1;g.globalCompositeOperation='source-over';
  ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalCompositeOperation='multiply';ctx.drawImage(stCv,0,0,W,Hh);
  if(fl){ctx.globalCompositeOperation='lighter';ctx.globalAlpha=F.glow_a;stampLight(ctx,fl,m,1,lightSprite(hexRGB(F.color),true,fl.spread));}   // тёплое свечение луча
  ctx.restore();
}

// ---------- ателье как гардероб ----------
// Открывается, когда выдан костюм (story.json › outfits): у двери (метка atelier.door) стоит портной — F, переодеться
// в костюм семьи или обратно (диалог data/dialogs.json › atelier_tailor). Значок 👔 — на миникарте и большой карте.
const atelierOpen=()=>storyWorn().length>0;
const atelierIsPlain=()=>!!DLGS.flags['atelier_tailor.plain'];
function atelierSuit(){delete DLGS.flags['atelier_tailor.plain'];dlgSave();storyDress();disguise();}
function atelierPlain(){DLGS.flags['atelier_tailor.plain']=1;dlgSave();storyUndress();disguise();}
dialogCondDef('suit',v=>!atelierIsPlain()===!!v);
function atelierTick(){
  const i=DNPCS.findIndex(n=>n.id==='atelier_tailor'),want=!HELLK&&!CUT.on&&atelierOpen();
  if(!want){if(i>=0&&!DLG.on)DNPCS.splice(i,1);return;}
  if(i>=0)return;
  const m=storyPointObj('atelier.door');if(m)dialogPlace('atelier_tailor',m.x,m.y,-PI/2);
}
function atelierPin(){const A=ATELIERS[0];return A&&atelierOpen()?buildingAnchor(A.b):null;}
