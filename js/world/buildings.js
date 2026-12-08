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
// точка внутри дома для значков карты: центр, если он в контуре, иначе самая «глубокая» точка контура (Г, П, дуга — центр может быть снаружи)
function buildingAnchor(b){
  if(b.anc)return b.anc;
  const P=b.pts,ed=(x,y)=>{let m=1e18;for(let i=0,j=P.length-1;i<P.length;j=i++){const ax=P[j][0],ay=P[j][1],bx=P[i][0],by=P[i][1],dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy||1,u=clamp(((x-ax)*dx+(y-ay)*dy)/l,0,1);m=Math.min(m,Math.hypot(x-ax-u*dx,y-ay-u*dy));}return m;};
  let best={x:b.cx,y:b.cy},bd=inPoly(P,b.cx,b.cy)?ed(b.cx,b.cy):-1;
  if(!(bd>Math.min(b.hw,b.hh)*.5)){const xs=P.map(p=>p[0]),ys=P.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),N=32;
    for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){const x=x0+(x1-x0)*i/N,y=y0+(y1-y0)*j/N;if(!inPoly(P,x,y))continue;const d=ed(x,y);if(d>bd){bd=d;best={x,y};}}}
  b.ancR=Math.max(bd,0);return b.anc=best;
}
// где ставить значок объекта у (x,y) на карте: внутри ближайшего дома (если он рядом), а не на дороге или тротуаре
// ЧАНКИ ДОМОВ: дома разложены по клеткам BCH×BCH, чтобы кадр, тени, значки и тайлы большой карты перебирали только соседние,
// а не все дома карты (в Самаре их 8 тысяч). Строится при первом запросе — когда все дома уже созданы.
// bldIn возвращает дома, чей круг (cx±rad, cy±rad) может задевать прямоугольник, в порядке массива buildings (порядок рисования).
// Массив общий и переиспользуется: out передаётся свой, если результат нужен дольше следующего вызова.
const BCH=1024,BCG=new Map(),BLDBUF=[];let bcgN=-1,bcgMark=0;
function bcgBuild(){
  BCG.clear();bcgN=buildings.length;
  buildings.forEach((b,i)=>{b.bi=i;
    for(let x=Math.floor((b.cx-b.rad)/BCH);x<=Math.floor((b.cx+b.rad)/BCH);x++)for(let y=Math.floor((b.cy-b.rad)/BCH);y<=Math.floor((b.cy+b.rad)/BCH);y++){
      const k=x*65536+y;let q=BCG.get(k);if(!q)BCG.set(k,q=[]);q.push(b);}});
}
function bldIn(x0,y0,x1,y1,out=BLDBUF){
  if(bcgN!==buildings.length)bcgBuild();
  out.length=0;bcgMark++;
  for(let x=Math.floor(x0/BCH),xe=Math.floor(x1/BCH);x<=xe;x++)for(let y=Math.floor(y0/BCH),ye=Math.floor(y1/BCH);y<=ye;y++){
    const q=BCG.get(x*65536+y);if(!q)continue;
    for(const b of q)if(b.bm!==bcgMark){b.bm=bcgMark;if(b.cx+b.rad>=x0&&b.cx-b.rad<=x1&&b.cy+b.rad>=y0&&b.cy-b.rad<=y1)out.push(b);}}
  return out.sort((a,b)=>a.bi-b.bi);
}
function pinOnBuilding(x,y,r=UM(30)){
  let best=null,bd=r;for(const b of bldIn(x-r,y-r,x+r,y+r,[])){const d=Math.hypot(b.cx-x,b.cy-y)-b.rad;if(d<bd){bd=d;best=b;}}
  return best?buildingAnchor(best):{x,y};
}
const BAYBOXES=[];                                // боксы-ниши всех домов с bays (у каждого дома — также b.bays); из них набираются мастерские и склады ниже
if(CM){
  const BT={};for(const tv of CM.buildingTypes||[])BT[tv.id]=tv;
  for(const cb of CM.buildings){
    const tv=BT[cb.typeId]||{},o=cb.overrides||{},fl=o.floors??tv.floors??2;
    const w=(o.width??tv.width??10)*PXM,d=(o.depth??tv.depth??10)*PXM;if(w<UM(4)||d<UM(4))continue;
    const a=(cb.rot||0)*PI/180,ca=Math.cos(a),sa=Math.sin(a),base=o.color||tv.color||'#cbbba3',j=(srnd()-.5)*.16;
    const b={cx:cb.x*PXM,cy:cb.y*PXM,a,hw:w/2,hh:d/2,c:base,side:shade(base,-.5+j),roof:shade(base,-.12+j),edge:shade(base,-.3+j),
      hgt:clamp(.3+fl*.11,.4,2.4),ac:srnd(),rad:Math.hypot(w,d)/2};
    {const pr=cb.props||{};b.cid=cb.id;if(pr.addr_housenumber)b.num=String(pr.addr_housenumber);if(pr.addr_street&&b.num)b.addr=pr.addr_street+', '+b.num;if(pr.service)b.service=pr.service;if(pr.service==='store'&&pr.store_door_x!=null)b.sdoor=[pr.store_door_x*PXM,pr.store_door_y*PXM];if(pr.service==='atelier'&&pr.door_x!=null)b.adoor=[pr.door_x*PXM,pr.door_y*PXM];if(pr.shop||pr.osm_building==='supermarket')b.store=pr.shop||pr.osm_building;if(pr.osm_building)b.kind=pr.osm_building;   // sdoor — дверь магазина с интерьером (stores.js)
      if(pr.osm_building==='hospital'||pr.amenity==='hospital'||pr.healthcare==='hospital')b.hosp=pr.name||'';}   // больница (их может быть несколько — state.js › HOSPITALS)
    // footprint — настоящий контур (Г, П, дуга) в долях ширины/глубины; без него прямоугольник
    const fp=cb.footprint&&cb.footprint.length>=3?cb.footprint.map(q=>[q.x*2,q.y*2]):[[-1,-1],[1,-1],[1,1],[-1,1]];
    b.pts=fp.map(([u,v])=>[b.cx+ca*u*b.hw-sa*v*b.hh,b.cy+sa*u*b.hw+ca*v*b.hh]);
    if(cb.footprint){b.poly=true;b.path=new Path2D();b.pts.forEach((p,i)=>i?b.path.lineTo(p[0]-b.cx,p[1]-b.cy):b.path.moveTo(p[0]-b.cx,p[1]-b.cy));b.path.closePath();}
    // bays[] — въезды-гаражи внутри одного цельного дома (CityMap › building.bays, editor/spec/FORMAT.md §4.4): ниша глубиной depth и шириной width
    // у стены side (front/back/left/right в осях дома), смещение offset вдоль стены от её середины; props.service — repaint (автомастерская) или burglar (склад).
    // Дом остаётся прямоугольником (снаружи — обычный дом); каждая ниша — отдельный полый «бокс» (makeShop) со своими стенами, воротами и окном в крыше.
    buildings.push(b);bCells(b,k=>{let q=BH.get(k);if(!q)BH.set(k,q=[]);q.push(b);});
    if(cb.bays&&cb.bays.length)makeBays(b,cb.bays,ca,sa);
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

// ниши-гаражи в цельном доме: b.bays — боксы (виртуальные дома со своими размерами, ворота — на стене side); см. комментарий в цикле карты выше
function makeBays(b,list,ca,sa){
  b.bays=[];
  const SIDE={front:[0,-1],back:[0,1],right:[1,0],left:[-1,0]};
  for(const y of list){
    const n=SIDE[y.side];if(!n){console.warn('Здание '+(b.addr||'без адреса')+': въезд с неизвестной стороной «'+y.side+'»');continue;}
    const nx=n[0],ny=n[1],L=nx?2*b.hh:2*b.hw,Dn=nx?2*b.hw:2*b.hh,pd=y.depth*PXM,pw=y.width*PXM,off=(y.offset||0)*PXM;
    if(!(pd>0&&pw>0)||pd>=Dn||Math.abs(off)+pw/2>L/2+.5){console.warn('Здание '+(b.addr||'без адреса')+': въезд не помещается в стену «'+y.side+'», пропущен');continue;}
    const lu=nx*(Dn/2-pd/2)+(nx?0:off),lv=ny*(Dn/2-pd/2)+(nx?off:0),hw=nx?pd/2:pw/2,hh=nx?pw/2:pd/2,cx=b.cx+ca*lu-sa*lv,cy=b.cy+sa*lu+ca*lv;
    const box=Object.assign({},b,{cx,cy,hw,hh,rad:Math.hypot(hw,hh),pocket:true,par:b,doorSide:[nx,ny],side:y.side,lu,lv,off,service:(y.props&&y.props.service)||'',bays:null,ent:null,
      pts:[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[cx+ca*u*hw-sa*v*hh,cy+sa*u*hw+ca*v*hh])});
    if(DATA.vehicles.repaint_shop)makeShop(box,DATA.vehicles.repaint_shop);   // у каждой ниши — стены, ворота, подъезд (нужен и пустому гаражу)
    b.bays.push(box);BAYBOXES.push(box);}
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
  // ниша в цельном доме — просто выемка: стен толщиной нет (её бока — тело дома, pocket_wall_m — лишь запас у края), ворота во всю ширину ниши
  const wt=(b.pocket?(cfg.pocket_wall_m??.2):cfg.wall_m)*10,half=b.pocket?(nx?b.hh:b.hw)-wt:Math.min(cfg.door_m*10,(nx?b.hh:b.hw)*2-2*wt-8)/2,dep=nx?b.hw:b.hh;   // dep — от центра до стены с воротами
  const toW=(lx,ly)=>[b.cx+ca*lx-sa*ly,b.cy+sa*lx+ca*ly];
  // оси «от ворот»: u — наружу через ворота, v — вдоль стены с воротами; U, V — полуразмеры по ним; w(u, v) — в мир
  const S={b,cfg,ca,sa,nx,ny,wt,half,dep,toW,U:dep,V:nx?b.hh:b.hw,rot:b.a+Math.atan2(ny,nx),w:(u,v)=>toW(u*nx-v*ny,u*ny+v*nx),bayU:-dep*.12,
    roofA:1,gate:0,job:null,door:toW(nx*dep,ny*dep),apron:toW(nx*(dep+30),ny*(dep+30)),road:[q.x,q.y]};
  if(b.doorSide){const r=nearest(S.apron[0],S.apron[1]);S.road=[r.x,r.y];}   // подъезд — от ворот до ближайшей к ним дороге
  b.shop=S;return S;}
const SHOPS=(()=>{const cfg=DATA.vehicles.repaint_shop;if(!cfg)return[];
  const mn=Math.min(...cfg.min_size_m)*10,mx=Math.max(...cfg.min_size_m)*10,fits=q=>q.pocket||!q.poly&&Math.min(q.hw,q.hh)*2>=mn&&Math.max(q.hw,q.hh)*2>=mx;
  const L=buildings.concat(BAYBOXES).filter(q=>q.service==='repaint'&&fits(q));
  if(CM)for(const q of buildings)if(q.service==='repaint'&&!fits(q))console.warn('Мастерская '+(q.addr||'без адреса')+': дом не годится (нужен прямоугольный, не меньше min_size_m)');
  if(!L.length){const MWx=CM?CM.meta.width*PXM:W,MHx=CM?CM.meta.height*PXM:W,tx=CM?clamp(MWx*.5+8000*WS,0,MWx):MWx*.82,ty=CM?clamp(MHx*.5-6000*WS,0,MHx):MHx*.28;
    let bd=1e18,b=null;for(const q of buildings)if(fits(q)){const d=Math.hypot(q.cx-tx,q.cy-ty);if(d<bd){bd=d;b=q;}}if(b)L.push(b);}
  return L.map(b=>makeShop(b,cfg));})();
// склад грабителей (missions/burglar.js): тот же гараж с заездом, дом карты с props.service=burglar (python tools/mapedit.py butovo set <id> props.service=burglar);
// геометрия и числа стен/ворот — те же (vehicles.json › repaint_shop). От мастерских отдельный список: перекраска и стрелки розыска его не знают
const DEPOTS=(()=>{const cfg=DATA.vehicles.repaint_shop;if(!cfg)return[];
  const mn=Math.min(...cfg.min_size_m)*10,mx=Math.max(...cfg.min_size_m)*10,fits=q=>q.pocket||!q.poly&&Math.min(q.hw,q.hh)*2>=mn&&Math.max(q.hw,q.hh)*2>=mx;
  return buildings.concat(BAYBOXES).filter(q=>q.service==='burglar'&&fits(q)).map(b=>{const S=makeShop(b,cfg);S.depot=true;return S;});})();
// ниши без назначения (bay.props.service пусто или чужое): просто пустой гараж — стены, пол, окно в крыше
const IDLEBAYS=BAYBOXES.filter(q=>q.shop&&q.service!=='repaint'&&q.service!=='burglar').map(q=>{q.shop.idle=true;return q.shop;});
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
