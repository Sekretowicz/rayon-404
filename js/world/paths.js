// «Район 404» — готовые пути для отрисовки, миникарта.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// --- готовые пути для отрисовки ---
// Всё, что рисуется в тайлы, разложено по регионам RGS×RGS: тайл обводит только пути своих регионов, а не всей карты.
const GROUND=new Path2D(),PARKP=new Path2D(),WATER=new Path2D(),BANKS=new Path2D(),BRIDGE=new Path2D(),RAIL=new Path2D(),ALLR=new Path2D();
PERIM.forEach((p,i)=>i?GROUND.lineTo(p[0],p[1]):GROUND.moveTo(p[0],p[1]));GROUND.closePath();
for(const p of parks){PARKP.moveTo(p.x+p.r,p.y);PARKP.arc(p.x,p.y,p.r,0,2*PI);}
const polyPath=(T2,P)=>{P.forEach((p,i)=>i?T2.lineTo(p[0],p[1]):T2.moveTo(p[0],p[1]));};
const RGS=4096,REG=new Map();
function regs(x0,y0,x1,y1,fn){for(let i=Math.floor(x0/RGS);i<=Math.floor(x1/RGS);i++)for(let j=Math.floor(y0/RGS);j<=Math.floor(y1/RGS);j++){
  const k=hkey(i,j);let r=REG.get(k);if(!r)REG.set(k,r={terr:{},foot:new Map(),fbr:new Map(),river:new Map(),fbf:new Map(),roads:new Map(),drv:new Map(),rbr:new Map(),dash:new Path2D(),ave:new Path2D(),bdash:new Path2D(),bave:new Path2D(),zeb:new Path2D(),rails:new Set(),rx:new Set()});fn(r);}}
function regionsIn(x0,y0,x1,y1){const R=[];for(let i=Math.floor(x0/RGS);i<=Math.floor(x1/RGS);i++)for(let j=Math.floor(y0/RGS);j<=Math.floor(y1/RGS);j++){const r=REG.get(hkey(i,j));if(r)R.push(r);}return R;}
const bbOf=(P,m)=>{let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const p of P){x0=Math.min(x0,p[0]);y0=Math.min(y0,p[1]);x1=Math.max(x1,p[0]);y1=Math.max(y1,p[1]);}return[x0-m,y0-m,x1+m,y1+m];};
const pathIn=(M,k)=>{let p=M.get(k);if(!p)M.set(k,p=new Path2D());return p;};
for(const k in TERR)for(const P of TERR[k]){const[a,b,c,d]=bbOf(P,0);regs(a,b,c,d,r=>{const T2=r.terr[k]||(r.terr[k]=new Path2D());polyPath(T2,P);T2.closePath();});}
for(const b of buildings){const[a,c,d,e]=bbOf(b.pts,0);regs(a,c,d,e,r=>{polyPath(r.bld||(r.bld=new Path2D()),b.pts);r.bld.closePath();});}   // дома одним путём на регион — для радара
for(const f of FOOTS){const w=Math.round(f.br?Math.max(f.w,UM(12)):f.w),[a,b,c,d]=bbOf(f.pts,w);regs(a,b,c,d,r=>polyPath(pathIn(f.over?r.fbr:f.br?r.fbf:r.foot,w),f.pts));}
for(const v of RIVERS){const w=Math.round(v.w),[a,b,c,d]=bbOf(v.pts,w);regs(a,b,c,d,r=>polyPath(pathIn(r.river,w),v.pts));}
for(const q of CM?DROADS:EDGES){const[a,b,c,d]=bbOf(q.pts,q.hw+SW);regs(a,b,c,d,r=>polyPath(pathIn(q.yard?r.drv:q.br?r.rbr:r.roads,q.hw),q.pts));if(!CM)polyPath(ALLR,q.pts);}
// ж/д (world/rails.js): в регионы по отрезкам оси — длинная диагональная линия не попадает в чужие регионы своего охвата
for(const L of RAILS){const m=L.bed;for(let i=0;i+1<L.c.length;i++){const a=L.c[i],b=L.c[i+1];regs(Math.min(a[0],b[0])-m,Math.min(a[1],b[1])-m,Math.max(a[0],b[0])+m,Math.max(a[1],b[1])+m,r=>r.rails.add(L));}}
for(const X of RAIL_X){const m=X.half+X.span;regs(X.x-m,X.y-m,X.x+m,X.y+m,r=>r.rx.add(X));}
if(!CM){const Lb=[],Rb=[];for(let y=-UM(300);y<=W+UM(300);y+=UM(40)){Lb.push([riverX(y)-RHW,y]);Rb.push([riverX(y)+RHW,y]);}
  Lb.forEach((p,i)=>i?WATER.lineTo(p[0],p[1]):WATER.moveTo(p[0],p[1]));for(let i=Rb.length-1;i>=0;i--)WATER.lineTo(Rb[i][0],Rb[i][1]);WATER.closePath();
  for(const B of[Lb,Rb])B.forEach((p,i)=>i?BANKS.lineTo(p[0],p[1]):BANKS.moveTo(p[0],p[1]));}
function subPath(P2,e,s0,s1,off){const a=pointAt(e,s0);P2.moveTo(a[0]-a[3]*off,a[1]+a[2]*off);for(let k=1;k<e.pts.length-1;k++)if(e.cum[k]>s0&&e.cum[k]<s1){const q=pointAt(e,e.cum[k]);P2.lineTo(q[0]-q[3]*off,q[1]+q[2]*off);}const b=pointAt(e,s1);P2.lineTo(b[0]-b[3]*off,b[1]+b[2]*off);}
for(const e of EDGES){
  const d0=e.ta+22*WS,d1=e.len-e.tb-22*WS,[a,b,c,d]=bbOf(e.pts,e.hw);
  const br=e.raw&&e.raw.br;                         // разметка моста рисуется вместе с ним, поверх дорог внизу
  // разметка: прерывистые между полосами одного направления (laneSetup в world/roads.js); у двусторонней — осевая:
  // двойная сплошная на широкой, прерывистая на узкой; у односторонней в одну полосу — ничего
  if(d1-d0>30)regs(a,b,c,d,r=>{const ds=br?r.bdash:r.dash,av=br?r.bave:r.ave;
    if(e.ow){for(let j=1;j<e.nl;j++)subPath(ds,e,d0,d1,-e.hw+j*e.lw);}
    else{if(e.nl>1||e.hw>=30*WS){subPath(av,e,d0,d1,-2*WS);subPath(av,e,d0,d1,2*WS);}else subPath(ds,e,d0,d1,0);
      for(let j=1;j<e.nl;j++){subPath(ds,e,d0,d1,j*e.lw);subPath(ds,e,d0,d1,-j*e.lw);}}});
  if(CM)continue;
  // мосты: тень и перила там, где улица над водой
  let run=null;const n=Math.ceil(e.len/10);
  for(let i=0;i<=n;i++){const p=pointAt(e,e.len*i/n),w=Math.abs(p[0]-riverX(p[1]))<RHW+UM(18);
    if(w)(run||(run=[])).push(p);
    if((!w||i===n)&&run){if(run.length>1){run.forEach((q,j)=>j?BRIDGE.lineTo(q[0],q[1]):BRIDGE.moveTo(q[0],q[1]));
      for(const sg of[-1,1]){const o=(e.hw+SW-1)*sg;run.forEach((q,j)=>j?RAIL.lineTo(q[0]-q[3]*o,q[1]+q[2]*o):RAIL.moveTo(q[0]-q[3]*o,q[1]+q[2]*o));}}run=null;}}
}
function zebra(Z,n){for(const id of n.edges){const e=EDGES[id];if(e.len-e.ta-e.tb<40*WS)continue;const s=e.a===n.id?e.ta+8*WS:e.len-e.tb-8*WS,p=pointAt(e,s),tx=p[2],ty=p[3],nx=-ty,ny=tx;
  const L=7*WS,H=2.5*WS;for(let o=-e.hw+5*WS;o<=e.hw-5*WS;o+=9*WS){const cx=p[0]+nx*o,cy=p[1]+ny*o;Z.moveTo(cx+tx*L+nx*H,cy+ty*L+ny*H);Z.lineTo(cx-tx*L+nx*H,cy-ty*L+ny*H);Z.lineTo(cx-tx*L-nx*H,cy-ty*L-ny*H);Z.lineTo(cx+tx*L-nx*H,cy+ty*L-ny*H);Z.closePath();}}}
for(const n of NODES)if(n.edges.length>=3){const m=n.r+UM(80);regs(n.x-m,n.y-m,n.x+m,n.y+m,r=>zebra(r.zeb,n));}

function boundCovers(x0,y0,x1,y1){
  const cx=(x0+x1)/2,cy=(y0+y1)/2,h=Math.hypot(x1-x0,y1-y0)/2;let d2=Infinity;   // h — радиус круга вокруг прямоугольника
  for(const P of BOUND)for(let i=0,j=P.length-1;i<P.length;j=i++){const a=P[j],b=P[i],vx=b[0]-a[0],vy=b[1]-a[1],L=vx*vx+vy*vy;
    const u=L?clamp(((cx-a[0])*vx+(cy-a[1])*vy)/L,0,1):0,dx=a[0]+vx*u-cx,dy=a[1]+vy*u-cy;d2=Math.min(d2,dx*dx+dy*dy);}
  const d=Math.sqrt(d2);
  return d+h<=BBUF||d>=h&&inBound(cx,cy);          // весь круг в полосе запаса или весь внутри границы
}
// всё дальше запаса от границы карты закрашиваем фоном (маска: граница залитая + обведённая на 2×запас)
// x0…x1, y0…y1 — что рисуем (в координатах мира); если этот прямоугольник целиком внутри границы или целиком в полосе запаса,
// обрезать нечего, и маску не строим: широкая обводка всей границы на каждом новом тайле давала рывки при езде
function clipOutside(g,x0,y0,x1,y1){
  if(!BOUND.length||x0!==undefined&&boundCovers(x0,y0,x1,y1))return;const c=g.canvas,T=g.getTransform(),MS=clipOutside.masks||(clipOutside.masks=new Map()),mk=c.width+'x'+c.height;   // холсты-маски создаются при первом вызове (радар рисуется ещё при загрузке)
  let bmask=MS.get(mk);if(!bmask){bmask=document.createElement('canvas');bmask.width=c.width;bmask.height=c.height;MS.set(mk,bmask);}   // своя на каждый размер: тайлы и радар не пересоздают одну и ту же
  const m=bmask.getContext('2d');m.setTransform(1,0,0,1,0,0);m.clearRect(0,0,c.width,c.height);m.setTransform(T);
  m.fillStyle='#000';m.fill(BPATH);m.strokeStyle='#000';m.lineWidth=2*BBUF;m.lineJoin='round';m.stroke(BPATH);
  g.save();g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='destination-in';g.drawImage(bmask,0,0);
  g.globalCompositeOperation='destination-over';g.fillStyle='#22331f';g.fillRect(0,0,c.width,c.height);g.restore();
}
// миникарта: процедурный город целиком; реальная карта — радар RCW×RCW вокруг игрока, перерисовывается при отъезде
const MM=140,RCS=CM?600:MM,RCW=CM?18000*WS:W,VIEWW=CM?5000*WS:W,mm=document.createElement('canvas');mm.width=mm.height=RCS;
const mmOrg={x:0,y:0},mmSc=RCS/RCW;
function renderRadar(x0,y0){
  mmOrg.x=x0;mmOrg.y=y0;const m=mm.getContext('2d'),s=mmSc;
  m.setTransform(1,0,0,1,0,0);m.fillStyle='#22331f';m.fillRect(0,0,RCS,RCS);m.setTransform(s,0,0,s,-x0*s,-y0*s);
  m.fillStyle='#4a5444';m.fill(GROUND);m.fillStyle='#3d6e30';m.fill(PARKP);m.fillStyle='#2c5f80';m.fill(WATER);
  const R=regionsIn(x0,y0,x0+RCW,y0+RCW);
  for(const[k,col]of[['park','#3d6e30'],['forest','#2c5527'],['lake','#2c5f80']]){m.fillStyle=col;for(const r of R)if(r.terr[k])m.fill(r.terr[k]);}
  m.lineCap='round';m.lineJoin='round';m.strokeStyle='#2c5f80';for(const r of R)for(const[w,p]of r.river){m.lineWidth=Math.max(w,1.2/s);m.stroke(p);}
  m.fillStyle='#1f1f24';for(const r of R)if(r.bld)m.fill(r.bld);
  m.lineCap='butt';m.lineJoin='bevel';             // в пару пикселей скругления не видны, а считать их дорого
  m.strokeStyle='#868a8e';for(const r of R)for(const[hw,p]of r.drv){m.lineWidth=Math.max(2*hw,1.2/s);m.stroke(p);}   // дворовые проезды — бледнее
  m.strokeStyle='#9a9da2';for(const r of R)for(const[hw,p]of r.roads){m.lineWidth=CM?Math.max(2*hw,1.6/s):UM(58);m.stroke(p);}
  const RL=new Set();for(const r of R)for(const L of r.rails)RL.add(L);   // ж/д — тёмная линия поверх дорог
  m.strokeStyle='#5c564c';for(const L of RL){m.lineWidth=Math.max(L.bed,1.4/s);m.stroke(L.P.c);}
  if(typeof drawMetroRadar==='function')drawMetroRadar(m,s);   // линия метро (metro.js грузится позже — при первом рисовании её ещё нет)
  clipOutside(m,x0,y0,x0+RCW,y0+RCW);
}
renderRadar(0,0);
