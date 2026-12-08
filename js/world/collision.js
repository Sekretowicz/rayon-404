// «Район 404» — маска твёрдых клеток по кускам, столкновения, деревья.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// --- маска твёрдых клеток 4px: 1 — дом/фонтан, 2 — вода (мосты вырезаются), 3 — край дома (точная проверка), 4 — асфальт/дорожка ---
// Маска строится кусками CSC×CSC клеток по мере надобности и выгружается по давности: на большой карте вся сетка не влезла бы в память.
const RES=4,CSC=256,CSP=CSC*RES,NCH=Math.ceil(W/CSP),CHMAX=320;
const ckey=(i,j)=>i*4096+j;
// что попадает в каждый кусок: раскладываем один раз при загрузке
const CHI=new Map();
function bucket(x0,y0,x1,y1,kind,item){
  for(let i=Math.max(0,Math.floor(x0/CSP));i<=Math.min(NCH-1,Math.floor(x1/CSP));i++)for(let j=Math.max(0,Math.floor(y0/CSP));j<=Math.min(NCH-1,Math.floor(y1/CSP));j++){
    const k=ckey(i,j);let o=CHI.get(k);if(!o)CHI.set(k,o={});(o[kind]||(o[kind]=[])).push(item);}}
function bucketPoly(P,kind){let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const p of P){x0=Math.min(x0,p[0]);y0=Math.min(y0,p[1]);x1=Math.max(x1,p[0]);y1=Math.max(y1,p[1]);}bucket(x0,y0,x1,y1,kind,P);}
function bucketLine(P,m,kind){for(let k=0;k+1<P.length;k++){const s={x1:P[k][0],y1:P[k][1],x2:P[k+1][0],y2:P[k+1][1],m};bucket(Math.min(s.x1,s.x2)-m,Math.min(s.y1,s.y2)-m,Math.max(s.x1,s.x2)+m,Math.max(s.y1,s.y2)+m,kind,s);}}
for(const P of TERR.lake||[])bucketPoly(P,'lake');
for(const P of TERR.forest||[])bucketPoly(P,'forest');
for(const P of TERR.park||[])bucketPoly(P,'park');
for(const r of RIVERS)bucketLine(r.pts,r.w/2,'river');
for(const s of SEG){const m=s.hw+SW;bucket(Math.min(s.x1,s.x2)-m,Math.min(s.y1,s.y2)-m,Math.max(s.x1,s.x2)+m,Math.max(s.y1,s.y2)+m,'cut',Object.assign({},s,{m}));}
for(const b of buildings){b.ca=Math.cos(b.a);b.sa=Math.sin(b.a);bucket(b.cx-b.rad-4,b.cy-b.rad-4,b.cx+b.rad+4,b.cy+b.rad+4,'bld',b);}
for(const r of DROADS)bucketLine(r.pts,r.hw,'pave');
// подъезды к воротам мастерских: асфальт от ворот до дороги (там не растут деревья)
for(const S of SHOPS.concat(DEPOTS))if(Math.hypot(S.apron[0]-S.road[0],S.apron[1]-S.road[1])<UM(400))bucketLine([S.w(S.U+S.half+2,0),S.road],S.half,'pave');
// въезд на автомобильный мост — воронкой: вода у концов моста срезается шире дороги
for(const r of DROADS)if(r.br)for(const p of[r.pts[0],r.pts[r.pts.length-1]]){const m=(r.hw+SW)*1.6;bucket(p[0]-m,p[1]-m,p[0]+m,p[1]+m,'cut',{x1:p[0],y1:p[1],x2:p[0],y2:p[1],m});}
// дорожки шире, чем рисуются, — чтобы человек (r≈6) проходил; арки под домами прорезают дом, мосты — воду
for(const f of FOOTS){bucketLine(f.pts,Math.max(f.w/2,UM(9)),f.arch?'arch':'foot');if(f.over)bucketLine(f.pts,Math.max(f.w,UM(12))/2+UM(4),'fbr');}
for(const P of BOUND)bucketLine([...P,P[0]],BBUF,'bnd');
// пересечение горизонтали y с «капсулой» (точки ближе m к отрезку s): [x0, x1] или null. Капсула выпукла — это один отрезок.
function capsuleRow(s,m,y){
  let lo=1e18,hi=-1e18;
  for(const[px,py]of[[s.x1,s.y1],[s.x2,s.y2]]){const h=m*m-(y-py)**2;if(h>0){const r=Math.sqrt(h);lo=Math.min(lo,px-r);hi=Math.max(hi,px+r);}}   // круги на концах
  const dx=s.x2-s.x1,dy=s.y2-s.y1,L=Math.hypot(dx,dy),ry=y-s.y1;
  if(L>1e-9){                                       // полоса вдоль отрезка: |векторное| < m·L и 0 ≤ скалярное ≤ L²
    let a=-1e18,b=1e18;
    if(Math.abs(dy)>1e-9){const u=(ry*dx-m*L)/dy,v=(ry*dx+m*L)/dy;a=Math.max(a,s.x1+Math.min(u,v));b=Math.min(b,s.x1+Math.max(u,v));}
    else if(Math.abs(ry*dx)>=m*L)a=1e18;
    if(Math.abs(dx)>1e-9){const u=(-ry*dy)/dx,v=(L*L-ry*dy)/dx;a=Math.max(a,s.x1+Math.min(u,v));b=Math.min(b,s.x1+Math.max(u,v));}
    else if(ry*dy<0||ry*dy>L*L)a=1e18;
    if(a<b){lo=Math.min(lo,a);hi=Math.max(hi,b);}
  }
  return lo<hi?[lo,hi]:null;
}
// клетка маски внутри полого бокса (мастерская, ниша-гараж): 1 — стена, 4 — чистый пол, 5 — пол у самой стены (для людей решает точная проверка
// solidPt: центр клетки в полу, но угол клетки в стене — иначе люди проходили бы сквозь края стен; для машин 5 — как пол)
function shopCell(S,box,lx,ly){
  if(shopWallL(S,lx,ly))return 1;
  const h=RES/2,c=S.ca,s=S.sa;
  for(const[ox,oy]of[[-h,-h],[h,-h],[-h,h],[h,h]]){const px=lx+ox*c+oy*s,py=ly-ox*s+oy*c;if(shopWallL(S,px,py)||Math.abs(px)>=box.hw||Math.abs(py)>=box.hh)return 5;}
  return 4;}
const CHUNKS=new Map();let chTick=0,chLast=null;
function buildChunk(i,j){
  const M8=new Uint8Array(CSC*CSC),cx0=i*CSC,cy0=j*CSC,it=CHI.get(ckey(i,j))||{};
  // заливка полигона: f(индекс в куске)
  const poly=(P,f)=>{let y0=1e9,y1=-1e9;for(const p of P){y0=Math.min(y0,p[1]);y1=Math.max(y1,p[1]);}
    for(let cy=Math.max(cy0,Math.floor(y0/RES));cy<=Math.min(cy0+CSC-1,Math.ceil(y1/RES));cy++){const y=cy*RES+2,xs=[];
      for(let a=0,b=P.length-1;a<P.length;b=a++){const p=P[a],q=P[b];if((p[1]>y)!==(q[1]>y))xs.push(p[0]+(y-p[1])*(q[0]-p[0])/(q[1]-p[1]));}
      xs.sort((a,b)=>a-b);const row=(cy-cy0)*CSC;
      for(let k=0;k+1<xs.length;k+=2)for(let cx=Math.max(cx0,Math.ceil(xs[k]/RES-.5));cx<=Math.min(cx0+CSC-1,Math.floor(xs[k+1]/RES-.5));cx++)f(row+cx-cx0);}};
  // клетки ближе m к отрезку s: по строкам, сразу отрезок строки внутри «капсулы» (а не перебор всего прямоугольника —
  // для длинной диагонали это в сотни раз дороже)
  const line=(s,m,f)=>{const y0=Math.max(cy0,Math.floor((Math.min(s.y1,s.y2)-m)/RES)),y1=Math.min(cy0+CSC-1,Math.ceil((Math.max(s.y1,s.y2)+m)/RES));
    for(let cy=y0;cy<=y1;cy++){const sp=capsuleRow(s,m,cy*RES+2);if(!sp)continue;const row=(cy-cy0)*CSC;
      for(let cx=Math.max(cx0,Math.ceil(sp[0]/RES-.5));cx<=Math.min(cx0+CSC-1,Math.floor(sp[1]/RES-.5));cx++)f(row+cx-cx0);}};
  if(!CM)for(let cy=cy0;cy<cy0+CSC;cy++){const y=cy*RES+2,rx=riverX(y);for(let cx=Math.max(cx0,Math.floor((rx-RHW)/RES));cx<=Math.min(cx0+CSC-1,Math.ceil((rx+RHW)/RES));cx++)if(Math.abs(cx*RES+2-rx)<RHW)M8[(cy-cy0)*CSC+cx-cx0]=2;}
  for(const P of it.lake||[])poly(P,k=>{M8[k]=2;});
  for(const s of it.river||[])line(s,s.m,k=>{M8[k]=2;});
  for(const s of it.cut||[])line(s,s.m,k=>{if(M8[k]===2)M8[k]=0;});                 // мосты: дорога поверх воды
  const rectBld=b=>{
  const x0=Math.max(cx0,Math.floor((b.cx-b.rad)/RES)),x1=Math.min(cx0+CSC-1,Math.ceil((b.cx+b.rad)/RES)),y0=Math.max(cy0,Math.floor((b.cy-b.rad)/RES)),y1=Math.min(cy0+CSC-1,Math.ceil((b.cy+b.rad)/RES));
  for(let cy=y0;cy<=y1;cy++)for(let cx=x0;cx<=x1;cx++){const dx=cx*RES+2-b.cx,dy=cy*RES+2-b.cy,lx=Math.abs(dx*b.ca+dy*b.sa),ly=Math.abs(-dx*b.sa+dy*b.ca),k=(cy-cy0)*CSC+cx-cx0;
    if(lx<b.hw&&ly<b.hh)M8[k]=1;else if(lx<b.hw+3&&ly<b.hh+3&&(M8[k]===0||M8[k]===4))M8[k]=M8[k]?5:3;}   // кромка: 3/5 — решает точная проверка (дорожка у стены не «съедает» край дома)
  if(b.bays)for(const q of b.bays){const S=q.shop;   // ниши-гаражи в сплошном доме: стены и пол (repaint.js)
    const bx0=Math.max(cx0,Math.floor((q.cx-q.rad)/RES)),bx1=Math.min(cx0+CSC-1,Math.ceil((q.cx+q.rad)/RES)),by0=Math.max(cy0,Math.floor((q.cy-q.rad)/RES)),by1=Math.min(cy0+CSC-1,Math.ceil((q.cy+q.rad)/RES));
    for(let cy=by0;cy<=by1;cy++)for(let cx=bx0;cx<=bx1;cx++){const[lx,ly]=shopLocal(S,cx*RES+2,cy*RES+2);if(Math.abs(lx)<q.hw&&Math.abs(ly)<q.hh)M8[(cy-cy0)*CSC+cx-cx0]=shopCell(S,q,lx,ly);}}};
  for(const b of it.bld||[]){
    if(b.shop){const S=b.shop,x0=Math.max(cx0,Math.floor((b.cx-b.rad)/RES)),x1=Math.min(cx0+CSC-1,Math.ceil((b.cx+b.rad)/RES)),y0=Math.max(cy0,Math.floor((b.cy-b.rad)/RES)),y1=Math.min(cy0+CSC-1,Math.ceil((b.cy+b.rad)/RES));
      for(let cy=y0;cy<=y1;cy++)for(let cx=x0;cx<=x1;cx++){const[lx,ly]=shopLocal(S,cx*RES+2,cy*RES+2);if(Math.abs(lx)<b.hw&&Math.abs(ly)<b.hh)M8[(cy-cy0)*CSC+cx-cx0]=shopCell(S,b,lx,ly);}   // мастерская полая: стены и пол
      continue;}
    if(b.hollow&&b.hollow.car){poly(b.pts,k=>{M8[k]=1;});continue;}            // для машин сплошной, для людей — стены с проёмами (solidPt › hollowSolid; вестибюль метро)
    if(b.hollow){const H=b.hollow;poly(b.pts,k=>{M8[k]=4;});                     // полый дом: пол, стены по отрезкам, проёмы дверей
      for(const q of H.segs)line(q,q.m,k=>{M8[k]=1;});for(const g of H.gaps)line({x1:g.x,y1:g.y,x2:g.x,y2:g.y},g.r,k=>{M8[k]=4;});continue;}
    if(b.poly){poly(b.pts,k=>{M8[k]=1;});for(let a=0;a<b.pts.length;a++){const p=b.pts[a],q=b.pts[(a+1)%b.pts.length];line({x1:p[0],y1:p[1],x2:q[0],y2:q[1]},3,k=>{if(M8[k]===0)M8[k]=3;});}continue;}
    rectBld(b);}
  if(!CM)for(let cy=Math.max(cy0,Math.floor((C.y-UM(44))/RES));cy<=Math.min(cy0+CSC-1,Math.ceil((C.y+UM(44))/RES));cy++)for(let cx=Math.max(cx0,Math.floor((C.x-UM(44))/RES));cx<=Math.min(cx0+CSC-1,Math.ceil((C.x+UM(44))/RES));cx++)if(Math.hypot(cx*RES+2-C.x,cy*RES+2-C.y)<UM(42))M8[(cy-cy0)*CSC+cx-cx0]=1;
  // реальная карта: проезжая часть сквозь дом — арка (дом не твёрдый); асфальт и дорожки — 4, там не растут деревья
  for(const s of it.pave||[])line(s,s.m,k=>{if(M8[k]!==2)M8[k]=4;});
  for(const s of it.foot||[])line(s,s.m,k=>{if(M8[k]===0||M8[k]===2)M8[k]=4;});   // по воде — только по мосту/через трубу
  for(const s of it.arch||[])line(s,s.m,k=>{M8[k]=4;});
  // дом с нишами-гаражами — сплошной, даже если по нему проложена дорога или тропа (иначе сквозь него можно пройти): поверх проездов и дорожек
  for(const b of it.bld||[])if(b.bays&&!b.poly&&!b.shop&&!b.hollow)rectBld(b);
  // за границей карты дальше запаса — непроходимо, как вода (последним: никакие дорожки это не отменяют)
  if(BOUND.length){
    if(!it.bnd){if(!inBound((cx0+CSC/2)*RES,(cy0+CSC/2)*RES))M8.fill(2);}   // кусок целиком по одну сторону
    else for(let cy=cy0;cy<cy0+CSC;cy++){const y=cy*RES+2,sp=[];
      for(const P of BOUND){const xs=[];for(let a=0,b=P.length-1;a<P.length;b=a++){const p=P[a],q=P[b];if((p[1]>y)!==(q[1]>y))xs.push(p[0]+(y-p[1])*(q[0]-p[0])/(q[1]-p[1]));}
        xs.sort((a,b)=>a-b);for(let k=0;k+1<xs.length;k+=2)sp.push([xs[k],xs[k+1]]);}
      for(const s of it.bnd){const r=capsuleRow(s,s.m,y);if(r)sp.push(r);}
      const row=(cy-cy0)*CSC;
      for(let cx=cx0;cx<cx0+CSC;cx++){const x=cx*RES+2;let ins=false;for(const r of sp)if(x>=r[0]&&x<=r[1]){ins=true;break;}if(!ins)M8[row+cx-cx0]=2;}}
  }
  const c={i,j,cx0,cy0,m:M8,used:chTick,trees:null};CHUNKS.set(ckey(i,j),c);
  if(CHUNKS.size>CHMAX){let ok=null,ou=1e18;for(const[k,v]of CHUNKS)if(v.used<ou&&v!==c){ou=v.used;ok=k;}if(chLast&&ckey(chLast.i,chLast.j)===ok)chLast=null;CHUNKS.delete(ok);}
  return c;
}
// стоит ли точка на пешеходном мосту (тогда машины внизу её не задевают)
function onFootBridge(x,y){if(!CM||HELLK||x<0||y<0||x>=W||y>=W)return false;const it=CHI.get(ckey((x/CSP)|0,(y/CSP)|0));
  if(it&&it.fbr)for(const s of it.fbr)if(segD(x,y,s)<s.m)return true;return false;}
function chunk(i,j){const c=CHUNKS.get(ckey(i,j))||buildChunk(i,j);c.used=chTick;return c;}
// Прогрев: у куска три ленивых этапа — маска (buildChunk, 5–16 мс), список деревьев и их сетка (treeCells). Если первый запрос придёт
// посреди кадра, он дёргается; при отдалении камеры в кадр попадает сразу много новых кусков (drawTreesDown → treesIn).
// Раз в несколько шагов достраиваем один кусок целиком: сначала видимые в кадре (с запасом), потом вокруг игрока и впереди по ходу (~1,5 с).
function chunkWarm(px,py,vx,vy){
  if(!CM||chTick%4)return;
  const hx=SIMVIEW.hw+500,hy=SIMVIEW.hh+500;
  for(const[x0,y0,x1,y1]of[[SIMVIEW.x-hx,SIMVIEW.y-hy,SIMVIEW.x+hx,SIMVIEW.y+hy],[px-CSP,py-CSP,px+CSP,py+CSP],[px+vx*90-CSP,py+vy*90-CSP,px+vx*90+CSP,py+vy*90+CSP]])
    for(let i=Math.max(0,(x0/CSP)|0);i<=Math.min(NCH-1,(x1/CSP)|0);i++)for(let j=Math.max(0,(y0/CSP)|0);j<=Math.min(NCH-1,(y1/CSP)|0);j++){
      const c=CHUNKS.get(ckey(i,j));if(c&&c.tg)continue;
      treeCells(c||chunk(i,j));return;}}
// значение клетки в мировых координатах (за пределами карты — 1)
let HELLK=null;   // ад (hell.js): пока не null, мир подменён ареной — стены и лава берутся из неё, а не из карты
function maskAt(x,y){
  if(x<0||y<0||x>=W||y>=W)return 1;
  if(HELLK)return hellSolid(x,y)?1:0;
  const cx=(x/RES)|0,cy=(y/RES)|0,i=(cx/CSC)|0,j=(cy/CSC)|0;
  let c=chLast;if(!c||c.i!==i||c.j!==j)c=chLast=chunk(i,j);else c.used=chTick;
  return c.m[(cy-c.cy0)*CSC+cx-c.cx0];
}
// полый дом с любым контуром (b.hollow — его задаёт metro.js для вестибюлей): {segs:[{x1,y1,x2,y2,m}] — стены и перила
// полутолщиной m, gaps:[{x,y,r}] — проёмы, car — для машин дом сплошной}. Точка твёрдая, если ближе m к отрезку и не в проёме
function hollowSolid(H,x,y){for(const g of H.gaps)if(Math.hypot(x-g.x,y-g.y)<g.r)return false;for(const q of H.segs)if(segD(x,y,q)<q.m)return true;return false;}
// для машин: быстрая сетка
function solidAt(x,y){const m=maskAt(x,y);return m===1||m===2;}
// объекты-ассеты карты (js/objects.js грузится позже и вешает сюда свои проверки): solid(x,y) — твёрдый объект в точке,
// ray(x0,y0,dx,dy,range) — первый объект на луче пули {o, s}
// any(x,y,r) — есть ли объект (любой, и проходимый) ближе r: деревья не растут на скамейках и клумбах
const OBJ_HOOK={solid:null,ray:null,any:null};
// для людей: у стен — точная проверка по контуру дома; swim — вода проходима (игрок плывёт); объекты-ассеты тоже твёрдые
function solidPt(x,y,swim){
  if(x<0||y<0||x>=W||y>=W)return true;if(HELLK)return hellSolid(x,y);const m=maskAt(x,y);
  if(OBJ_HOOK.solid&&OBJ_HOOK.solid(x,y))return true;
  if(m===0||m===4)return false;if(m===2)return !swim;
  if(!CM&&Math.hypot(x-C.x,y-C.y)<UM(42))return true;
  const a=BH.get(hkey(Math.floor(x/BHC),Math.floor(y/BHC)));
  if(a)for(const b of a){if(b.hollow){if(hollowSolid(b.hollow,x,y))return true;continue;}if(b.shop){const[lx,ly]=shopLocal(b.shop,x,y);if(shopWallL(b.shop,lx,ly))return true;continue;}const dx=x-b.cx,dy=y-b.cy;
    if(Math.abs(dx*b.ca+dy*b.sa)<b.hw&&Math.abs(-dx*b.sa+dy*b.ca)<b.hh&&(!b.poly||inPoly(b.pts,x,y))){
      if(b.bays)for(const q of b.bays){const[lx,ly]=shopLocal(q.shop,x,y);if(Math.abs(lx)<q.hw&&Math.abs(ly)<q.hh){if(shopWallL(q.shop,lx,ly))return true;continue;}}   // внутри ниши — только её стены
      if(!b.bays||!b.bays.some(q=>{const[lx,ly]=shopLocal(q.shop,x,y);return Math.abs(lx)<q.hw&&Math.abs(ly)<q.hh;}))return true;}}
  return false;
}
// деревья реальной карты — тоже по кускам, из своего зерна: после выгрузки куска вырастают те же самые
function chunkTrees(c){
  if(c.trees)return c.trees;
  const T=c.trees=[],it=CHI.get(ckey(c.i,c.j))||{},x0=c.i*CSP,y0=c.j*CSP;
  let s=Math.imul(ckey(c.i,c.j)+1,2654435761)>>>0;const rnd=()=>{s=(s+0x6D2B79F5)>>>0;let tv=Math.imul(s^s>>>15,1|s);tv^=tv+Math.imul(tv^tv>>>7,61|tv);return((tv^tv>>>14)>>>0)/4294967296;};
  const free=(x,y)=>x>=x0&&y>=y0&&x<x0+CSP&&y<y0+CSP&&c.m[(((y/RES)|0)-c.cy0)*CSC+((x/RES)|0)-c.cx0]===0;
  const ok=(x,y,r)=>free(x,y)&&free(x+r*.7,y)&&free(x-r*.7,y)&&free(x,y+r*.7)&&free(x,y-r*.7)&&!(OBJ_HOOK.any&&OBJ_HOOK.any(x,y,r*.8));
  const sow=(list,per)=>{if(!list)return;const n=Math.round(CSP*CSP/(per*PXM*PXM));
    for(let k=0;k<n;k++){const x=x0+rnd()*CSP,y=y0+rnd()*CSP,r=UM(15+rnd()*11);if(ok(x,y,r)&&list.some(P=>inPoly(P,x,y)))T.push({x,y,r});}};
  sow(it.forest,70);sow(it.park,450);
  for(let k=0;k<10;k++){const x=x0+rnd()*CSP,y=y0+rnd()*CSP,r=UM(13+rnd()*10);if(ok(x,y,r/.7)&&roadClear(x,y,UM(6)))T.push({x,y,r});}   // дворы
  return T;
}
// круглый коллайдер: 8 точек по окружности + центр
const CIRC=[...Array(8)].map((_,i)=>[Math.cos(i*PI/4),Math.sin(i*PI/4)]);
function solidCircle(x,y,r,swim){if(solidPt(x,y,swim))return true;for(const[u,v]of CIRC)if(solidPt(x+u*r,y+v*r,swim))return true;return false;}
// движение со скольжением вдоль стен под любым углом. У человека на уровне (o.lv — настил или переход, world/levels.js)
// стены — края его уровня, а не дома; рядом с переходом на земле после шага проверяется, не ступил ли он на него
function moveCircle(o,dx,dy,r,swim){
  if(!dx&&!dy)return;
  const lv=HELLK?null:o.lv||levelNear(o.x+dx,o.y+dy),
    hit=lv?(x,y)=>levelSolid(o,x,y,r,swim):(x,y)=>solidCircle(x,y,r,swim),
    pt=o.lv?(x,y)=>levelSolid(o,x,y,0,swim):(x,y)=>solidPt(x,y,swim);
  mvSlide(o,dx,dy,r,hit,pt);
  if(lv)levelSettle(o);
}
function mvSlide(o,dx,dy,r,hit,pt){
  if(!hit(o.x+dx,o.y+dy)){o.x+=dx;o.y+=dy;return;}
  // нормаль стены по точкам окружности: убираем составляющую «в стену» и чуть отталкиваемся
  let nx=0,ny=0;for(const[u,v]of CIRC)if(pt(o.x+u*(r+3),o.y+v*(r+3))){nx-=u;ny-=v;}
  const nl=Math.hypot(nx,ny);
  if(nl>0){nx/=nl;ny/=nl;const into=dx*nx+dy*ny;if(into<0){const tx=dx-nx*into+nx*.5,ty=dy-ny*into+ny*.5;if(!hit(o.x+tx,o.y+ty)){o.x+=tx;o.y+=ty;return;}}}
  const L=Math.hypot(dx,dy),a=Math.atan2(dy,dx);
  for(const q of[.45,-.45,.9,-.9,1.3,-1.3]){const m=L*Math.cos(q),ax=Math.cos(a+q)*m,ay=Math.sin(a+q)*m;if(!hit(o.x+ax,o.y+ay)){o.x+=ax;o.y+=ay;return;}}
  if(!hit(o.x+dx,o.y))o.x+=dx;else if(!hit(o.x,o.y+dy))o.y+=dy;
}

// --- деревья: парки, дворы, лесополоса за объездной ---
const trees=[];
for(const p of parks){if(p.fountain){for(let i=0;i<8;i++){const a=i/8*2*PI;trees.push({x:p.x+Math.cos(a)*UM(66),y:p.y+Math.sin(a)*UM(66),r:UM(11+srnd()*4)});}continue;}
  const n=Math.round(p.r*p.r/UM(UM(2600)));for(let i=0;i<n*3&&n>0;i++){const a=srnd()*2*PI,d=Math.sqrt(srnd())*p.r,x=p.x+Math.cos(a)*d,y=p.y+Math.sin(a)*d;if(roadClear(x,y,UM(6))&&!inWater(x,y)&&!solidAt(x,y))trees.push({x,y,r:UM(13+srnd()*12)});}}
for(let i=0,c=0;i<5000&&c<320&&!CM;i++){const x=M+UM(40)+srnd()*(W-2*M-UM(80)),y=M+UM(40)+srnd()*(W-2*M-UM(80)),r=UM(11+srnd()*10);
  if(solidAt(x,y)||solidAt(x+r,y)||solidAt(x-r,y)||solidAt(x,y+r)||solidAt(x,y-r)||!roadClear(x,y,UM(8))||inWater(x,y))continue;trees.push({x,y,r});c++;}
for(let i=0,c=0;i<3000&&c<420&&!CM;i++){const x=srnd()*W,y=srnd()*W;if(inBox(x,y,M-UM(50))||!inBox(x,y,UM(12))||Math.abs(x-riverX(y))<RHW+UM(20)||!roadClear(x,y,UM(8)))continue;trees.push({x,y,r:UM(15+srnd()*13)});c++;}
