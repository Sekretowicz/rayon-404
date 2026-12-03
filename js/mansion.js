// «Район 404» — особняк мафии: интерьер большого дома с нестандартным контуром (здание карты с props.service=mansion).
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
// Дом полый для людей (наружные стены — рёбра контура, внутренние — отрезки между комнатами, всё уже с проёмами дверей:
// b.hollow.segs, collision.js › hollowSolid) и сплошной для машин. Планировку считает tools/mansion.py → data/mansion.json
// (комнаты-прямоугольники, режущиеся по контуру; стены, двери, виды пола; числа вида — style). Мебель — обычные объекты карты
// (ассеты `furn_*` категории «Интерьер», objects.js). Здесь: пол по комнатам, внутренние стены невысоким «картонным» выносом,
// двери (внутренние — приоткрытые створки, наружные — створки распахиваются, когда подходят), крыша тает, пока игрок внутри,
// портик над парадным входом, окна на верху наружных стен, потолочный свет ночью.
'use strict';
const MSCFG=DATA.mansion||null;
const MANSIONS=[];
if(MSCFG&&CM){
  const ST=MSCFG.style,P=PXM;
  nums(ST,['wall_out_m','wall_in_m','door_leaf_m','roof_alpha','roof_fade_s','in_k'],'mansion.json › style');
  // дома с интерьером на этой карте: особняк (maps › карта, здание с props.service=mansion) и «заведения» (venues: ресторан и т. п., здание — по id карты)
  const LAYS=[];
  if(MSCFG.maps[window.MAP_ID]){const b0=buildings.find(q=>q.service==='mansion');if(b0)LAYS.push({ML:MSCFG.maps[window.MAP_ID],b:b0});else console.warn('mansion.json: на карте нет здания с props.service=mansion');}
  for(const v of MSCFG.venues||[])if(v.map===window.MAP_ID){const b0=buildings.find(q=>q.cid===v.layout.building);if(b0)LAYS.push({ML:v.layout,b:b0});else console.warn('mansion.json › venues: нет здания '+v.layout.building);}
  for(const{ML,b}of LAYS){
    // дом может стоять повёрнутым (как здание карты): стены, двери и мебель уже в метрах карты, комнаты (прямоугольники в осях дома) — вокруг origin на угол rot
    const RA=(ML.rot||0)*Math.PI/180,RC=Math.cos(RA),RS=Math.sin(RA),OX=ML.origin[0]*P,OY=ML.origin[1]*P,
      rw=(x,y)=>[OX+(x-OX)*RC-(y-OY)*RS,OY+(x-OX)*RS+(y-OY)*RC];            // точка из осей дома — в мир
    const wo=ST.wall_out_m*P/2,wi=ST.wall_in_m*P/2,segs=[];
    for(const s of ML.outer)segs.push({x1:s[0]*P,y1:s[1]*P,x2:s[2]*P,y2:s[3]*P,m:wo});
    for(const s of ML.inner)segs.push({x1:s[0]*P,y1:s[1]*P,x2:s[2]*P,y2:s[3]*P,m:wi});
    b.hollow={segs,gaps:[],car:true};
    // контур в мировых координатах (пол и крыша)
    const fp=new Path2D();
    b.pts.forEach((p,i)=>{i?fp.lineTo(p[0],p[1]):fp.moveTo(p[0],p[1]);});fp.closePath();
    // потолочные светильники сеткой по комнатам
    const lamps=[],g=ST.light.grid_m*P;
    for(const r of ML.rooms){const[x0,y0,x1,y1]=r.rect.map(v=>v*P);
      for(let x=x0+g/2;x<x1;x+=g)for(let y=y0+g/2;y<y1;y+=g){const q=rw(x,y);if(inPoly(b.pts,q[0],q[1]))lamps.push(q);}}
    // двери: внутренние — створка приоткрыта в сторону +нормали от стены, наружные — двойные (или одинарная) створки на петлях
    const doors=ML.doors.map(d=>{const w=d.w*P,x=d.x*P,y=d.y*P,h=d.o==='h',
        tx=h?RC:-RS,ty=h?RS:RC,nx=h?-RS:RC,ny=h?RC:RS;                     // вдоль стены и в сторону приоткрытой створки (в осях дома: h — (1,0)/(0,1), v — (0,1)/(1,0))
      return{x,y,w,h,nx,ny,vault:d.kind==='vault',hx:x-tx*w/2,hy:y-ty*w/2,ax:x+tx*w/2,ay:y+ty*w/2};});
    const ext=ML.ext_doors.map(e=>({x:e.x*P,y:e.y*P,w:e.w*P,kind:e.kind,tx:e.tx,ty:e.ty,nx:e.nx,ny:e.ny,open:0}));
    const front=ext.find(e=>e.kind==='front')||ext[0];
    // покрытия пола: узор плиткой по виду
    const mkPat=f=>{const c=document.createElement('canvas'),g2=c.getContext('2d');
      if(f.kind==='planks'){const pw=Math.round(f.plank_m*P*.5),n=3,W=pw*n*2,Hh=pw*2;c.width=W;c.height=Hh;
        for(let row=0;row<2;row++)for(let i=0;i<4;i++){const x=((i*1.5+(row?.75:0))*pw*2)%W;g2.fillStyle=(i+row)%2?f.a:f.b;g2.fillRect(x,row*pw,pw*3,pw);g2.fillRect(x-W,row*pw,pw*3,pw);}
        g2.strokeStyle=f.line;g2.lineWidth=1;g2.beginPath();for(let row=0;row<2;row++){g2.moveTo(0,row*pw+.5);g2.lineTo(W,row*pw+.5);for(let i=0;i<4;i++){const x=((i*1.5+(row?.75:0))*pw*2)%W;g2.moveTo(x+.5,row*pw);g2.lineTo(x+.5,row*pw+pw);}}g2.stroke();}
      else if(f.kind==='checker'){const T=Math.round(f.tile_m*P);c.width=c.height=T*2;g2.fillStyle=f.a;g2.fillRect(0,0,T*2,T*2);g2.fillStyle=f.b;g2.fillRect(0,0,T,T);g2.fillRect(T,T,T,T);
        g2.strokeStyle=f.line;g2.lineWidth=1;g2.beginPath();g2.moveTo(.5,0);g2.lineTo(.5,T*2);g2.moveTo(T+.5,0);g2.lineTo(T+.5,T*2);g2.moveTo(0,.5);g2.lineTo(T*2,.5);g2.moveTo(0,T+.5);g2.lineTo(T*2,T+.5);g2.stroke();}
      else{const T=Math.round(P*.9);c.width=c.height=T;g2.fillStyle=f.a;g2.fillRect(0,0,T,T);g2.fillStyle=f.b;for(let i=0;i<5;i++){g2.fillRect((i*37)%T,(i*53)%T,2,2);}
        if(f.kind==='carpet'){g2.fillStyle=f.b;g2.fillRect(0,0,T,2);g2.fillRect(0,T/2,T,1);}}
      return ctx.createPattern(c,'repeat');};
    const pats={};for(const k in ST.floors)pats[k]=mkPat(ST.floors[k]);
    // черепица
    const roofPat=(()=>{const c=document.createElement('canvas'),g2=c.getContext('2d'),T=14;c.width=c.height=T;g2.fillStyle=ST.roof;g2.fillRect(0,0,T,T);g2.fillStyle='rgba(0,0,0,.22)';g2.fillRect(0,T-2,T,2);g2.fillStyle='rgba(255,255,255,.07)';g2.fillRect(0,0,T,2);return ctx.createPattern(c,'repeat');})();
    // окна: вдоль каждого наружного отрезка с отступом от концов (там углы и двери)
    const wins=[],W=ST.window,wl=W.len_m*P,wm=W.margin_m*P,ws=W.step_m*P;
    for(const s of ML.outer){const x1=s[0]*P,y1=s[1]*P,x2=s[2]*P,y2=s[3]*P,L=Math.hypot(x2-x1,y2-y1),tx=(x2-x1)/(L||1),ty=(y2-y1)/(L||1);
      const room=L-2*wm;if(room<wl)continue;const n=Math.max(1,Math.floor(room/ws+.5)),step=room/n;
      for(let i=0;i<n;i++){const c=wm+step*(i+.5);wins.push({x:x1+tx*c,y:y1+ty*c,a:Math.atan2(ty,tx)});}}
    const M={b,ML,fp,doors,ext,front,lamps,wins,pats,roofPat,roofA:1,wo,wi,RA,OX,OY};
    b.mint=M;MANSIONS.push(M);
    CHUNKS.clear();chLast=null;                                  // маска столкновений могла быть уже построена — перестроится
  }
}

// ---------- логика (из update) ----------
function updMansions(){
  if(!MANSIONS.length)return;
  const fade=dt/MSCFG.style.roof_fade_s,od=MSCFG.style.door.open_dist_m*PXM;
  for(const M of MANSIONS){const b=M.b;
    const nearP=Math.abs(player.x-b.cx)<b.rad+400&&Math.abs(player.y-b.cy)<b.rad+400;
    if(!nearP){M.roofA=Math.min(1,M.roofA+fade);for(const e of M.ext)e.open=Math.max(0,e.open-dt*3);continue;}
    const inside=!player.car&&state==='play'&&inPoly(b.pts,player.x,player.y);
    M.roofA=clamp(M.roofA+(inside?-fade:fade),MSCFG.style.roof_alpha,1);
    for(const e of M.ext){let want=!player.car&&Math.hypot(player.x-e.x,player.y-e.y)<od;
      if(!want)for(const p of peds)if(!p.dead&&Math.abs(p.x-e.x)<od&&Math.abs(p.y-e.y)<od&&Math.hypot(p.x-e.x,p.y-e.y)<od){want=true;break;}
      e.open=clamp(e.open+(want?1:-1)*dt*3,0,1);}}
}
// комната, в которой стоит точка (для отладки и подсказок): id из data/mansion.json
function mansionRoomAt(p0,q0){const M=MANSIONS.find(q=>inPoly(q.b.pts,p0,q0));if(!M)return null;const ML=M.ML;
  const c=Math.cos(M.RA),s=Math.sin(M.RA),dx=p0-M.OX,dy=q0-M.OY,x=M.OX+dx*c+dy*s,y=M.OY-dx*s+dy*c;     // в оси дома
  if(!inPoly(M.b.pts,p0,q0))return null;
  for(const r of ML.rooms){const q=r.rect;if(x>=q[0]*PXM&&x<q[2]*PXM&&y>=q[1]*PXM&&y<q[3]*PXM)return r.id;}
  return null;}

// ---------- рисование ----------
// пол — на земле, до мебели и людей: каждая комната — свой узор, обрезанный по контуру дома
function drawMansionFloors(L,Rr,Tp,B){
  for(const M of MANSIONS){const b=M.b;if(b.cx+b.rad<L||b.cx-b.rad>Rr||b.cy+b.rad<Tp||b.cy-b.rad>B)continue;
    const ML=M.ML;
    ctx.save();ctx.clip(M.fp);
    for(const r of ML.rooms){const[x0,y0,x1,y1]=r.rect.map(v=>v*PXM);const F=MSCFG.style.floors[r.floor];
      ctx.save();ctx.translate(M.OX,M.OY);ctx.rotate(M.RA);ctx.translate(-M.OX,-M.OY);                       // оси дома
      ctx.beginPath();ctx.rect(x0,y0,x1-x0,y1-y0);ctx.clip();ctx.fillStyle=M.pats[r.floor];ctx.fillRect(x0,y0,x1-x0,y1-y0);
      if(F.kind==='carpet'){ctx.strokeStyle=F.line;ctx.lineWidth=2;ctx.globalAlpha=.8;ctx.strokeRect(x0+PXM*.6,y0+PXM*.6,x1-x0-PXM*1.2,y1-y0-PXM*1.2);ctx.globalAlpha=1;}
      ctx.restore();}
    // тень у стен: тёмная кайма по контуру внутрь
    ctx.strokeStyle='rgba(0,0,0,.18)';ctx.lineWidth=PXM*1.3;ctx.lineJoin='round';ctx.stroke(M.fp);
    ctx.restore();}
}
// высота над землёй как у всех домов — сдвиг от камеры, но по каждой точке (дом огромный: сдвиг «от центра дома», как у обычных зданий,
// увёл бы верх стен от их основания и мебели): верх точки (x, y) на высоте k — (x, y) + ((x, y) − камера) · k
const mpp=(x,y,k)=>[x+(x-cam.x)*k,y+(y-cam.y)*k];
// отрезок-стена выносом: боковые грани (полосы одной ориентации — nonzero без дыр) и верх
function mansionWallPath(sideP,topP,s,t,k){
  const dx=s.x2-s.x1,dy=s.y2-s.y1,L=Math.hypot(dx,dy)||1,nx=-dy/L*t,ny=dx/L*t;
  const q=[[s.x1+nx,s.y1+ny],[s.x2+nx,s.y2+ny],[s.x2-nx,s.y2-ny],[s.x1-nx,s.y1-ny]],T=q.map(v=>mpp(v[0],v[1],k));
  for(let i=0;i<4;i++){let a=q[i],c=q[(i+1)%4],ta=T[i],tc=T[(i+1)%4];
    if((c[0]-a[0])*(ta[1]-a[1])-(c[1]-a[1])*(ta[0]-a[0])<0){let tv=a;a=c;c=tv;tv=ta;ta=tc;tc=tv;}
    sideP.moveTo(a[0],a[1]);sideP.lineTo(c[0],c[1]);sideP.lineTo(tc[0],tc[1]);sideP.lineTo(ta[0],ta[1]);sideP.closePath();}
  topP.moveTo(T[0][0],T[0][1]);for(let i=1;i<4;i++)topP.lineTo(T[i][0],T[i][1]);topP.closePath();
}
function drawMansionBuilding(b){
  const M=b.mint,ST=MSCFG.style,ML=M.ML,kk=.075*b.hgt,ki=kk*ST.in_k,P=PXM,leafW=ST.door_leaf_m*P;
  // внутренние стены: боковые грани, потом верх с кантом
  {const sideP=new Path2D(),topP=new Path2D();
    for(const s of ML.inner)mansionWallPath(sideP,topP,{x1:s[0]*P,y1:s[1]*P,x2:s[2]*P,y2:s[3]*P},M.wi,ki);
    ctx.fillStyle=ST.wall_side;ctx.fill(sideP,'nonzero');ctx.fillStyle=ST.wall_top;ctx.fill(topP);ctx.strokeStyle=ST.wall_trim;ctx.lineWidth=1.2;ctx.stroke(topP);}
  // двери: косяки и створки (створка приоткрыта в сторону +нормали)
  for(const d of M.doors){const nx=d.nx,ny=d.ny,k=ki*.8,lx=d.hx+nx*d.w*.92,ly=d.hy+ny*d.w*.92;
    ctx.fillStyle=ST.door.frame;for(const[px2,py2]of[[d.hx,d.hy],[d.ax,d.ay]]){const q=mpp(px2,py2,k);ctx.fillRect(q[0]-M.wi*1.2,q[1]-M.wi*1.2,M.wi*2.4,M.wi*2.4);}
    const h0=mpp(d.hx,d.hy,k),h1=mpp(lx,ly,k);
    ctx.lineCap='round';ctx.strokeStyle=d.vault?ST.door.vault_edge:ST.door.leaf;ctx.lineWidth=(d.vault?leafW*2.6:leafW)+1.6;
    ctx.beginPath();ctx.moveTo(h0[0],h0[1]);ctx.lineTo(h1[0],h1[1]);ctx.stroke();
    ctx.strokeStyle=d.vault?ST.door.vault:shade(ST.door.leaf,.15);ctx.lineWidth=d.vault?leafW*2.2:leafW;
    ctx.beginPath();ctx.moveTo(h0[0],h0[1]);ctx.lineTo(h1[0],h1[1]);ctx.stroke();
    if(d.vault){const c=mpp((d.hx+lx)/2,(d.hy+ly)/2,k);ctx.fillStyle=ST.door.vault_edge;ctx.beginPath();ctx.arc(c[0],c[1],leafW*1.4,0,7);ctx.fill();}}
  // наружные стены: сплошной боковой вынос и верхняя кромка, окна
  {const sideP=new Path2D(),topP=new Path2D();
    for(const s of ML.outer)mansionWallPath(sideP,topP,{x1:s[0]*P,y1:s[1]*P,x2:s[2]*P,y2:s[3]*P},M.wo,kk);
    ctx.fillStyle=ST.out_side;ctx.fill(sideP,'nonzero');ctx.fillStyle=ST.out_top;ctx.fill(topP);}
  {const W=ST.window,wl=W.len_m*P,wt=M.wo*1.5;
    for(const w of M.wins){const q=mpp(w.x,w.y,kk);ctx.save();ctx.translate(q[0],q[1]);ctx.rotate(w.a);ctx.fillStyle=W.frame;ctx.fillRect(-wl/2-1,-wt/2-1,wl+2,wt+2);ctx.fillStyle=W.glass;ctx.fillRect(-wl/2,-wt/2,wl,wt);
      ctx.fillStyle='rgba(255,255,255,.35)';ctx.fillRect(-wl/2,-wt/2,wl,wt*.35);ctx.restore();}}
  // наружные двери: створки на петлях, распахиваются от человека
  for(const e of M.ext){const half=e.w/2,single=e.kind==='service',A=e.open*1.35,ca=Math.cos(A),sa=Math.sin(A),k=kk*.5;
    ctx.lineCap='round';ctx.lineWidth=leafW*1.5;ctx.strokeStyle=e.kind==='patio'?ST.door.glass:ST.door.leaf;
    const leaf=(hx,hy,dir,len)=>{const ax=hx+e.tx*dir*len*ca+e.nx*len*sa,ay=hy+e.ty*dir*len*ca+e.ny*len*sa,h0=mpp(hx,hy,k),h1=mpp(ax,ay,k);
      ctx.beginPath();ctx.moveTo(h0[0],h0[1]);ctx.lineTo(h1[0],h1[1]);ctx.stroke();};
    if(single)leaf(e.x-e.tx*half,e.y-e.ty*half,1,e.w);
    else{leaf(e.x-e.tx*half,e.y-e.ty*half,1,half);leaf(e.x+e.tx*half,e.y+e.ty*half,-1,half);}
    ctx.fillStyle=ST.door.frame;for(const sg of[-1,1]){const q=mpp(e.x+e.tx*sg*half,e.y+e.ty*sg*half,k);ctx.fillRect(q[0]-M.wo*.7,q[1]-M.wo*.7,M.wo*1.4,M.wo*1.4);}}
  // крыша: черепица по контуру, тает, пока игрок внутри; перспектива — масштаб всего контура от камеры
  ctx.save();ctx.translate(cam.x,cam.y);ctx.scale(1+kk,1+kk);ctx.translate(-cam.x,-cam.y);
  ctx.globalAlpha=M.roofA;ctx.fillStyle=M.roofPat;ctx.fill(M.fp);ctx.globalAlpha=1;
  ctx.save();ctx.clip(M.fp);ctx.strokeStyle=ST.roof_edge;ctx.lineWidth=10/(1+kk);ctx.lineJoin='round';ctx.globalAlpha=Math.max(.45,M.roofA);ctx.stroke(M.fp);ctx.restore();
  if(M.roofA>.5){ctx.globalAlpha=clamp((M.roofA-.5)/.5,0,1)*.55;ctx.strokeStyle='rgba(0,0,0,.35)';ctx.lineWidth=1.5;   // коньки: лучи от центра к вершинам контура (грубая «вальма»)
    ctx.beginPath();for(let i=0;i<b.pts.length;i+=3){ctx.moveTo(b.cx,b.cy);ctx.lineTo(b.pts[i][0],b.pts[i][1]);}ctx.stroke();ctx.globalAlpha=1;}
  ctx.restore();
  // портик над парадным входом: плита крыльца-козырька на двух колоннах, чуть ниже крыши
  if(M.ML.portico!==false){const f=M.front,Pt=ST.portico,w=Pt.width_m*P,dp=Pt.depth_m*P,k2=kk*.55,cx=f.x+f.nx*dp/2,cy=f.y+f.ny*dp/2,r=Pt.column_r_m*P;
    ctx.save();ctx.fillStyle='rgba(0,0,0,.18)';ctx.translate(cx,cy);ctx.rotate(Math.atan2(f.ty,f.tx));ctx.fillRect(-w/2,-dp/2,w,dp);ctx.restore();
    ctx.fillStyle=Pt.column;for(const sg of[-1,1]){const px2=f.x+f.tx*sg*(w/2-r)+f.nx*(dp-r),py2=f.y+f.ty*sg*(w/2-r)+f.ny*(dp-r),q=mpp(px2,py2,k2*.5);
      ctx.beginPath();ctx.arc(q[0],q[1],r,0,7);ctx.fill();}
    ctx.save();ctx.translate(cx+(cx-cam.x)*k2,cy+(cy-cam.y)*k2);ctx.rotate(Math.atan2(f.ty,f.tx));
    ctx.globalAlpha=.9;ctx.fillStyle=Pt.roof;ctx.fillRect(-w/2,-dp/2,w,dp);ctx.globalAlpha=1;ctx.strokeStyle=Pt.roof_edge;ctx.lineWidth=2;ctx.strokeRect(-w/2,-dp/2,w,dp);
    ctx.beginPath();ctx.moveTo(-w/2,0);ctx.lineTo(w/2,0);ctx.stroke();ctx.restore();}
}
// ночью: потолочные светильники в комнатах (пока крыша прозрачна) и лампы у парадного и служебного входов
LIGHT_SOURCES.push(()=>{if(!MANSIONS.length)return;const L=MSCFG.style.light,col=hexRGB(L.color);
  for(const M of MANSIONS){
    for(const e of M.ext)if(e.kind!=='patio')addLight(e.x+e.nx*PXM*2.2,e.y+e.ny*PXM*2.2,L.door_radius_m*PXM,col,.9);
    if(M.roofA<.98){const a=(1-M.roofA)*L.intensity;for(const q of M.lamps)addLight(q[0],q[1],L.radius_m*PXM,col,a);}}});
