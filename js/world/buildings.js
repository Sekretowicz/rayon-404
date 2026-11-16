// «Район 404» — парки и дома вдоль улиц.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// --- парки ---
const parks=CM?[]:[{x:C.x,y:C.y,r:RING[0]-UM(24)-SW-UM(2),fountain:true}];
for(let i=0;i<60&&parks.length<7&&!CM;i++){const x=M+UM(250)+srnd()*(W-2*M-UM(500)),y=M+UM(250)+srnd()*(W-2*M-UM(500)),r=UM(150+srnd()*110);
  if(Math.abs(x-riverX(y))<RHW+r+UM(20)||dC(x,y)<RING[1]+r)continue;if(parks.some(p=>Math.hypot(p.x-x,p.y-y)<p.r+r+UM(400)))continue;parks.push({x,y,r});}

// --- дома вдоль улиц ---
const BPAL=['#b5654a','#8a6f5a','#6b7a8f','#9a8c6e','#7d5c7a','#5f7f6a','#a67c52','#6f6f78','#8c5050','#4f6d8a','#9b9b8a','#5e5e6e'];
const DPAL=[['#b5654a','#a67c52','#8c5050','#9a8c6e','#c49a6c','#b07a5a','#7d5c7a'],BPAL,['#6b7a8f','#6f6f78','#4f6d8a','#5e5e6e','#9b9b8a','#7d8a96','#5f7f6a']];
const DSZ=[[36,40,36,34,.45,.55,2,5],[50,60,46,54,.6,1,4,9],[70,80,60,70,1,1.3,6,10]].map(z=>z.map((v,i)=>i===4||i===5?v:UM(v))); // ширина, глубина, высота, отступ: мин и разброс
const district=(x,y)=>dC(x,y)<RING[2]+UM(40)?0:x<riverX(y)?1:2;
const buildings=[],BH=new Map(),BHC=UM(200);
function obbOv(A,B,m){const dx=B.cx-A.cx,dy=B.cy-A.cy;for(const t of[A.a,A.a+PI/2,B.a,B.a+PI/2]){const ra=A.hw*Math.abs(Math.cos(A.a-t))+A.hh*Math.abs(Math.sin(A.a-t)),rb=B.hw*Math.abs(Math.cos(B.a-t))+B.hh*Math.abs(Math.sin(B.a-t));if(Math.abs(dx*Math.cos(t)+dy*Math.sin(t))>ra+rb+m)return false;}return true;}
function bCells(b,cb){const r=Math.hypot(b.hw,b.hh);for(let cx=Math.floor((b.cx-r)/BHC);cx<=Math.floor((b.cx+r)/BHC);cx++)for(let cy=Math.floor((b.cy-r)/BHC);cy<=Math.floor((b.cy+r)/BHC);cy++)cb(hkey(cx,cy));}
// между домами либо вплотную (соседний по улице, prev), либо проход не уже 22px
function okBuilding(b,prev){
  const ca=Math.cos(b.a),sa=Math.sin(b.a),nx=Math.ceil(b.hw*2/UM(32)),ny=Math.ceil(b.hh*2/UM(32));
  for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){const lx=-b.hw+2*b.hw*i/nx,ly=-b.hh+2*b.hh*j/ny,x=b.cx+ca*lx-sa*ly,y=b.cy+sa*lx+ca*ly;
    if(!inBox(x,y,M+UM(20))||Math.abs(x-riverX(y))<RHW+UM(10))return false;
    for(const p of parks)if(Math.hypot(x-p.x,y-p.y)<p.r)return false;
    if(!roadClear(x,y,UM(3))||!nodeClear(x,y))return false;}
  let ok=true;bCells(b,k=>{if(!ok)return;const a=BH.get(k);if(a)for(const o of a)if(obbOv(b,o,o===prev?UM(-1):UM(22))){ok=false;return;}});
  return ok;
}
// рельеф реальной карты: полигоны в пикселях по видам
const TERR={};
const RIVERS=[];                                    // реки и ручьи: ломаная + ширина в px
if(CM)for(const t of CM.terrain||[]){const P=t.points.map(q=>[q.x*PXM,q.y*PXM]);
  if(t.kind==='river'){if(P.length>=2)RIVERS.push({pts:P,w:Math.max(UM(12),(t.width||3)*PXM)});continue;}
  if(P.length<3)continue;(TERR[t.kind]||(TERR[t.kind]=[])).push(P);}
// граница карты (район с props.map_boundary, см. --clip-relation в osm2citymap): дальше buffer_m от неё данных нет —
// там не рисуем и туда не пускаем
const BOUND=[],BPATH=new Path2D();let BBUF=0;
if(CM)for(const d of CM.districts||[])if(d.props&&d.props.map_boundary&&d.points.length>=3){
  const P=d.points.map(q=>[q.x*PXM,q.y*PXM]);BOUND.push(P);BBUF=Math.max(BBUF,(d.props.buffer_m??50)*PXM);
  P.forEach((p,i)=>i?BPATH.lineTo(p[0],p[1]):BPATH.moveTo(p[0],p[1]));BPATH.closePath();}
const inBound=(x,y)=>!BOUND.length||BOUND.some(P=>inPoly(P,x,y));
function inPoly(P,x,y){let c=false;for(let i=0,j=P.length-1;i<P.length;j=i++){const a=P[i],b=P[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;}
if(CM){
  const BT={};for(const t of CM.buildingTypes||[])BT[t.id]=t;
  for(const cb of CM.buildings){
    const t=BT[cb.typeId]||{},o=cb.overrides||{},fl=o.floors??t.floors??2;
    const w=(o.width??t.width??10)*PXM,d=(o.depth??t.depth??10)*PXM;if(w<UM(4)||d<UM(4))continue;
    const a=(cb.rot||0)*PI/180,ca=Math.cos(a),sa=Math.sin(a),base=o.color||t.color||'#cbbba3',j=(srnd()-.5)*.16;
    const b={cx:cb.x*PXM,cy:cb.y*PXM,a,hw:w/2,hh:d/2,c:base,side:shade(base,-.5+j),roof:shade(base,-.12+j),edge:shade(base,-.3+j),
      hgt:clamp(.3+fl*.11,.4,2.4),ac:srnd(),rad:Math.hypot(w,d)/2};
    {const pr=cb.props||{};if(pr.addr_housenumber)b.num=String(pr.addr_housenumber);if(pr.addr_street&&b.num)b.addr=pr.addr_street+', '+b.num;
      if(pr.osm_building==='hospital'||pr.amenity==='hospital'||pr.healthcare==='hospital')b.hosp=pr.name||'';}   // больница (их может быть несколько — state.js › HOSPITALS)
    // footprint — настоящий контур (Г, П, дуга) в долях ширины/глубины; без него прямоугольник
    const fp=cb.footprint&&cb.footprint.length>=3?cb.footprint.map(q=>[q.x*2,q.y*2]):[[-1,-1],[1,-1],[1,1],[-1,1]];
    b.pts=fp.map(([u,v])=>[b.cx+ca*u*b.hw-sa*v*b.hh,b.cy+sa*u*b.hw+ca*v*b.hh]);
    if(cb.footprint){b.poly=true;b.path=new Path2D();b.pts.forEach((p,i)=>i?b.path.lineTo(p[0]-b.cx,p[1]-b.cy):b.path.moveTo(p[0]-b.cx,p[1]-b.cy));b.path.closePath();}
    buildings.push(b);bCells(b,k=>{let q=BH.get(k);if(!q)BH.set(k,q=[]);q.push(b);});
  }
}
const HNUM=new Map();
if(!CM)for(const e of EDGES)for(const sd of[-1,1]){
  let s=e.ta+UM(8),guard=0,prev=null;const end=e.len-e.tb-UM(8);
  while(s<end-UM(30)&&guard++<300){
    const m=pointAt(e,Math.min(s+UM(30),end)),dist=district(m[0],m[1]),Z=DSZ[dist];
    const w=Z[0]+srnd()*Z[1],d=Z[2]+srnd()*Z[3],sb=Z[6]+srnd()*Z[7];
    if(s+w>end){s+=UM(12);prev=null;continue;}
    const p=pointAt(e,s+w/2),off=e.hw+SW+sb+d/2;
    const b={cx:p[0]-p[3]*sd*off,cy:p[1]+p[2]*sd*off,a:Math.atan2(p[3],p[2]),hw:w/2,hh:d/2};
    if(okBuilding(b,prev)){
      const c=DPAL[dist][(srnd()*DPAL[dist].length)|0],ca=Math.cos(b.a),sa=Math.sin(b.a);
      Object.assign(b,{c,side:shade(c,-.45),roof:shade(c,.08),edge:shade(c,-.2),hgt:Z[4]+srnd()*Z[5],ac:srnd(),rad:Math.hypot(b.hw,b.hh),
        pts:[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[b.cx+ca*u*b.hw-sa*v*b.hh,b.cy+sa*u*b.hw+ca*v*b.hh])});
      if(e.name){const k=e.name+(sd>0?1:2),n=(HNUM.get(k)||0)+1;HNUM.set(k,n);b.num=String(2*n-(sd>0?1:0));b.addr=e.name+', '+b.num;}   // сквозная нумерация по улице: нечётные по одной стороне, чётные по другой
      buildings.push(b);bCells(b,k=>{let a=BH.get(k);if(!a)BH.set(k,a=[]);a.push(b);});
      if(srnd()<.5){s+=w+UM(.5);prev=b;}else{s+=w+UM(24+srnd()*22);prev=null;}       // вплотную или с проходом
    }else{s+=UM(12);prev=null;}
  }
}
