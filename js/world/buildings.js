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
function obbOv(A,B,m){const dx=B.cx-A.cx,dy=B.cy-A.cy;for(const tv of[A.a,A.a+PI/2,B.a,B.a+PI/2]){const ra=A.hw*Math.abs(Math.cos(A.a-tv))+A.hh*Math.abs(Math.sin(A.a-tv)),rb=B.hw*Math.abs(Math.cos(B.a-tv))+B.hh*Math.abs(Math.sin(B.a-tv));if(Math.abs(dx*Math.cos(tv)+dy*Math.sin(tv))>ra+rb+m)return false;}return true;}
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
if(CM)for(const tv of CM.terrain||[]){const P=tv.points.map(q=>[q.x*PXM,q.y*PXM]);
  if(tv.kind==='river'){if(P.length>=2)RIVERS.push({pts:P,w:Math.max(UM(12),(tv.width||3)*PXM)});continue;}
  if(P.length<3)continue;(TERR[tv.kind]||(TERR[tv.kind]=[])).push(P);}
// граница карты (район с props.map_boundary, см. --clip-relation в osm2citymap): дальше buffer_m от неё данных нет —
// там не рисуем и туда не пускаем
const BOUND=[],BPATH=new Path2D();let BBUF=0;
if(CM)for(const d of CM.districts||[])if(d.props&&d.props.map_boundary&&d.points.length>=3){
  const P=d.points.map(q=>[q.x*PXM,q.y*PXM]);BOUND.push(P);BBUF=Math.max(BBUF,(d.props.buffer_m??50)*PXM);
  P.forEach((p,i)=>i?BPATH.lineTo(p[0],p[1]):BPATH.moveTo(p[0],p[1]));BPATH.closePath();}
const inBound=(x,y)=>!BOUND.length||BOUND.some(P=>inPoly(P,x,y));
function inPoly(P,x,y){let c=false;for(let i=0,j=P.length-1;i<P.length;j=i++){const a=P[i],b=P[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;}
if(CM){
  const BT={};for(const tv of CM.buildingTypes||[])BT[tv.id]=tv;
  for(const cb of CM.buildings){
    const tv=BT[cb.typeId]||{},o=cb.overrides||{},fl=o.floors??tv.floors??2;
    const w=(o.width??tv.width??10)*PXM,d=(o.depth??tv.depth??10)*PXM;if(w<UM(4)||d<UM(4))continue;
    const a=(cb.rot||0)*PI/180,ca=Math.cos(a),sa=Math.sin(a),base=o.color||tv.color||'#cbbba3',j=(srnd()-.5)*.16;
    const b={id:cb.id,cx:cb.x*PXM,cy:cb.y*PXM,a,hw:w/2,hh:d/2,c:base,side:shade(base,-.5+j),roof:shade(base,-.12+j),edge:shade(base,-.3+j),
      hgt:clamp(.3+fl*.11,.4,2.4),ac:srnd(),rad:Math.hypot(w,d)/2};
    {const pr=cb.props||{};if(pr.addr_housenumber)b.num=String(pr.addr_housenumber);if(pr.addr_street&&b.num)b.addr=pr.addr_street+', '+b.num;if(pr.service)b.service=pr.service;if(pr.shop||pr.osm_building==='supermarket')b.store=pr.shop||pr.osm_building;if(pr.osm_building)b.kind=pr.osm_building;
      if(pr.osm_building==='hospital'||pr.amenity==='hospital'||pr.healthcare==='hospital')b.hosp=pr.name||'';}   // больница (их может быть несколько — state.js › HOSPITALS)
    // footprint — настоящий контур (Г, П, дуга) в долях ширины/глубины; без него прямоугольник
    const fp=cb.footprint&&cb.footprint.length>=3?cb.footprint.map(q=>[q.x*2,q.y*2]):[[-1,-1],[1,-1],[1,1],[-1,1]];
    b.pts=fp.map(([u,v])=>[b.cx+ca*u*b.hw-sa*v*b.hh,b.cy+sa*u*b.hw+ca*v*b.hh]);
    if(cb.footprint){b.poly=true;b.path=new Path2D();b.pts.forEach((p,i)=>i?b.path.lineTo(p[0]-b.cx,p[1]-b.cy):b.path.moveTo(p[0]-b.cx,p[1]-b.cy));b.path.closePath();}
    // props.garages="repaint,burglar" — в доме вырезаны гаражи-«карманы» по одному на услугу (по порядку вдоль стены), только чтобы влез грузовик:
    // размер — vehicles.json › repaint_shop › pocket_m. props.garage_door=east|west|north|south — на какой стороне въезды (по умолчанию — к ближайшей дороге).
    // Дом становится контуром с выемками (poly), а каждый карман — отдельный полый «дом» (makeShop) точно в выемке.
    const gl=cb.props&&cb.props.garages?String(cb.props.garages).split(',').map(x=>x.trim()):null,PK=DATA.vehicles.repaint_shop&&DATA.vehicles.repaint_shop.pocket_m;
    const parts=[b];
    if(gl&&PK){
      const gd={east:[1,0],west:[-1,0],north:[0,-1],south:[0,1]}[cb.props.garage_door],q0=nearest(b.cx,b.cy),rx=gd?gd[0]:q0.x-b.cx,ry=gd?gd[1]:q0.y-b.cy;
      let nx=1,ny=0,bd=-2;for(const[ux,uy]of[[1,0],[-1,0],[0,1],[0,-1]]){const dd=((ca*ux-sa*uy)*rx+(sa*ux+ca*uy)*ry)/(Math.hypot(rx,ry)||1);if(dd>bd){bd=dd;nx=ux;ny=uy;}}   // сторона дома (в осях дома) с воротами
      const tx=-ny,ty=nx,L=nx?2*b.hh:2*b.hw,Dn=nx?2*b.hw:2*b.hh,pd=PK[0]*10,pw=PK[1]*10,n=gl.length;
      const toW=(s,d)=>{const u=s*tx+d*nx,v=s*ty+d*ny;return[b.cx+ca*u-sa*v,b.cy+sa*u+ca*v];};   // (s вдоль стены, d от центра к воротам) → мир
      const cs=gl.map((sv,i)=>-L/2+L*(i+.5)/n),out=[[-L/2,-Dn/2],[L/2,-Dn/2],[L/2,Dn/2]];
      for(let i=n-1;i>=0;i--)out.push([cs[i]+pw/2,Dn/2],[cs[i]+pw/2,Dn/2-pd],[cs[i]-pw/2,Dn/2-pd],[cs[i]-pw/2,Dn/2]);
      out.push([-L/2,Dn/2]);
      b.pk={nx,ny,tx,ty,L,Dn,fhw:b.hw,fhh:b.hh,list:[]};   // для рисования цельной крыши с окнами над карманами (repaint.js › drawPocketBuilding)
      b.pts=out.map(([s_,d])=>toW(s_,d));b.poly=true;b.path=new Path2D();
      b.pts.forEach((pt,i)=>i?b.path.lineTo(pt[0]-b.cx,pt[1]-b.cy):b.path.moveTo(pt[0]-b.cx,pt[1]-b.cy));b.path.closePath();
      gl.forEach((sv,i)=>{const c=toW(cs[i],Dn/2-pd/2),hw=nx?pd/2:pw/2,hh=nx?pw/2:pd/2;
        parts.push(Object.assign({},b,{cx:c[0],cy:c[1],hw,hh,rad:Math.hypot(hw,hh),service:sv,pocket:true,par:b,s:cs[i],doorSide:[nx,ny],poly:false,path:null,pk:null,
          pts:[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[c[0]+ca*u*hw-sa*v*hh,c[1]+sa*u*hw+ca*v*hh])}));b.pk.list.push(parts[parts.length-1]);});
    }
    for(const q of parts){buildings.push(q);bCells(q,k=>{let a=BH.get(k);if(!a)BH.set(k,a=[]);a.push(q);});}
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

// --- автомастерские (перекраска и ремонт, js/repaint.js) ---
// Все одинаковые: мастерская — любой прямоугольный дом реальной карты с props.service=repaint, куда влезает машина
// (новая: python tools/mapedit.py butovo set <id> props.service=repaint). Без меток (и на процедурной карте) — одна,
// в ближайшем подходящем доме у прежней точки перекраски. Дом полый: стены толщиной wall_m, ворота door_m на стороне,
// обращённой к ближайшей дороге. Выбираются здесь, до data.js: маска столкновений (collision.js) строится по ним.
// Числа — vehicles.json › repaint_shop.
function makeShop(b,cfg){
  const ca=Math.cos(b.a),sa=Math.sin(b.a),q=nearest(b.cx,b.cy),rx=q.x-b.cx,ry=q.y-b.cy;
  // ворота — на стороне, чья наружная нормаль смотрит на ближайшую дорогу: (nx, ny) — нормаль в осях дома
  let nx=1,ny=0,bestDot=-2;for(const[ux,uy]of[[1,0],[-1,0],[0,1],[0,-1]]){const wx=ca*ux-sa*uy,wy=sa*ux+ca*uy,dd=(wx*rx+wy*ry)/(Math.hypot(rx,ry)||1);if(dd>bestDot){bestDot=dd;nx=ux;ny=uy;}}
  if(b.doorSide){nx=b.doorSide[0];ny=b.doorSide[1];}   // карман-гараж: ворота на заданной стороне (props.garage_door)
  const wt=cfg.wall_m*10,half=Math.min(cfg.door_m*10,(nx?b.hh:b.hw)*2-2*wt-8)/2,dep=nx?b.hw:b.hh;   // dep — от центра до стены с воротами
  const toW=(lx,ly)=>[b.cx+ca*lx-sa*ly,b.cy+sa*lx+ca*ly];
  // оси «от ворот»: u — наружу через ворота, v — вдоль стены с воротами; U, V — полуразмеры по ним; w(u, v) — в мир
  const S={b,cfg,ca,sa,nx,ny,wt,half,dep,toW,U:dep,V:nx?b.hh:b.hw,rot:b.a+Math.atan2(ny,nx),w:(u,v)=>toW(u*nx-v*ny,u*ny+v*nx),bayU:-dep*.12,
    roofA:1,gate:0,job:null,door:toW(nx*dep,ny*dep),apron:toW(nx*(dep+30),ny*(dep+30)),road:[q.x,q.y]};
  if(b.doorSide){const r=nearest(S.apron[0],S.apron[1]);S.road=[r.x,r.y];}   // подъезд — от ворот до ближайшей к ним дороге
  b.shop=S;return S;}
const SHOPS=(()=>{const cfg=DATA.vehicles.repaint_shop;if(!cfg)return[];
  const mn=Math.min(...cfg.min_size_m)*10,mx=Math.max(...cfg.min_size_m)*10,fits=q=>q.pocket||!q.poly&&Math.min(q.hw,q.hh)*2>=mn&&Math.max(q.hw,q.hh)*2>=mx;
  const L=buildings.filter(q=>q.service==='repaint'&&fits(q));
  if(CM)for(const q of buildings)if(q.service==='repaint'&&!fits(q))console.warn('Мастерская '+(q.addr||'без адреса')+': дом не годится (нужен прямоугольный, не меньше min_size_m)');
  if(!L.length){const MWx=CM?CM.meta.width*PXM:W,MHx=CM?CM.meta.height*PXM:W,tx=CM?clamp(MWx*.5+8000*WS,0,MWx):MWx*.82,ty=CM?clamp(MHx*.5-6000*WS,0,MHx):MHx*.28;
    let bd=1e18,b=null;for(const q of buildings)if(fits(q)){const d=Math.hypot(q.cx-tx,q.cy-ty);if(d<bd){bd=d;b=q;}}if(b)L.push(b);}
  return L.map(b=>makeShop(b,cfg));})();
// склад грабителей (missions/burglar.js): тот же гараж с заездом, дом карты с props.service=burglar (python tools/mapedit.py butovo set <id> props.service=burglar);
// геометрия и числа стен/ворот — те же (vehicles.json › repaint_shop). От мастерских отдельный список: перекраска и стрелки розыска его не знают
const DEPOTS=(()=>{const cfg=DATA.vehicles.repaint_shop;if(!cfg)return[];
  const mn=Math.min(...cfg.min_size_m)*10,mx=Math.max(...cfg.min_size_m)*10,fits=q=>q.pocket||!q.poly&&Math.min(q.hw,q.hh)*2>=mn&&Math.max(q.hw,q.hh)*2>=mx;
  return buildings.filter(q=>q.service==='burglar'&&fits(q)).map(b=>{const S=makeShop(b,cfg);S.depot=true;return S;});})();
const nearestShop=(x,y)=>{let best=null,bd=1e18;for(const S of SHOPS){const d=Math.hypot(S.apron[0]-x,S.apron[1]-y);if(d<bd){bd=d;best=S;}}return best;};
// оси дома: lx вдоль ширины (hw), ly вдоль глубины (hh)
function shopLocal(S,x,y){const dx=x-S.b.cx,dy=y-S.b.cy;return[dx*S.ca+dy*S.sa,-dx*S.sa+dy*S.ca];}
// точка (в осях дома) — в стене? Проём ворот — не стена
function shopWallL(S,lx,ly){const b=S.b,ax=Math.abs(lx),ay=Math.abs(ly);if(ax>=b.hw||ay>=b.hh)return false;
  if(b.hw-ax>=S.wt&&b.hh-ay>=S.wt)return false;
  const along=S.nx?ly:lx,out=S.nx?lx*S.nx:ly*S.ny;
  return !(out>S.dep-S.wt-1&&Math.abs(along)<S.half);}
// внутри мастерской (за стенами), m — запас от стен
function inShop(S,x,y,m=0){const[lx,ly]=shopLocal(S,x,y);return Math.abs(lx)<S.b.hw-S.wt-m&&Math.abs(ly)<S.b.hh-S.wt-m;}
