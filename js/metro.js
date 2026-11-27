// «Район 404» — лёгкое метро на эстакаде (декорация): виадук на опорах, станции с навесами, поезда по расписанию.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ЛИНИЯ ----------
// Ось, станции и всё про поезда — data/metro.json (линия по id карты; на карте без линии метро нет).
// Ось сглаживается и нарезается равномерно с шагом MDS — положение на пути (s, px от начала) переводится в точку за O(1).
// Движение правостороннее: поезд «вперёд» (dir +1, от начала оси к конечной) идёт по пути справа от оси, обратно — по другому.
// Платформы островные: у станции пути расходятся (HT — полурасстояние между путями по длине оси), между ними одна платформа,
// с неё садятся в обе стороны; двери у поезда открываются слева по ходу.
// Оборот за конечной: поезд высаживает всех на её платформе, уходит в тупик, стоит reverse_s и по съезду переходит
// на встречный путь, сажает людей на другой платформе той же станции и едет обратно. В начале оси (за краем карты) поезда исчезают,
// новые выходят оттуда раз в headway_s.
// Рисование «как у домов»: высоко поднятое смещается от камеры (псевдо-3D), только целиком — масштабом вокруг камеры.
const MDS=6;
const MLINE=(()=>{
  if(!CM)return null;
  const id=window.MAP_ID,ln=id&&METRO.lines[id];if(!ln)return null;
  // ось: метры карты → px, сглаживание углов (Чайкин, концы на месте), равномерная нарезка
  let P=ln.path.map(p=>[p[0]*PXM,p[1]*PXM]);
  for(let k=0;k<4;k++){const Q=[P[0]];for(let i=0;i+1<P.length;i++){const a=P[i],b=P[i+1];
    Q.push([a[0]*.75+b[0]*.25,a[1]*.75+b[1]*.25],[a[0]*.25+b[0]*.75,a[1]*.25+b[1]*.75]);}Q.push(P[P.length-1]);P=Q;}
  const X=[P[0][0]],Y=[P[0][1]];let need=MDS;
  for(let i=0;i+1<P.length;i++){const a=P[i],b=P[i+1],l=Math.hypot(b[0]-a[0],b[1]-a[1]);let u=0;
    while(l-u>=need){u+=need;need=MDS;X.push(a[0]+(b[0]-a[0])*u/l);Y.push(a[1]+(b[1]-a[1])*u/l);}need-=l-u;}
  const N=X.length,TX=new Float32Array(N),TY=new Float32Array(N);
  for(let i=0;i<N;i++){const a=Math.max(0,i-2),b=Math.min(N-1,i+2),dx=X[b]-X[a],dy=Y[b]-Y[a],l=Math.hypot(dx,dy)||1;TX[i]=dx/l;TY[i]=dy/l;}
  const len=(N-1)*MDS,M=METRO;
  // станции: ближайшая точка оси к «at», по порядку пути
  const st=ln.stations.map(q=>{const x=q.at[0]*PXM,y=q.at[1]*PXM;let bi=0,bd=1e18;
    for(let i=0;i<N;i++){const d=(X[i]-x)**2+(Y[i]-y)**2;if(d<bd){bd=d;bi=i;}}return{id:q.id,s:bi*MDS};}).sort((a,b)=>a.s-b.s);
  const gap=.6*DATA_PXM,trainL=M.secs*M.secL+(M.secs-1)*gap,term=st[st.length-1];
  // разводка путей у станций (HT) и съезд за конечной — ниже (metroBuildTrack), когда известны вестибюли и галереи
  const ht0=M.track/2,htSt=M.platW/2+M.trainW/2+.3*DATA_PXM;
  return{id,name:ln.name,color:ln.color,start:ln.start_station,X,Y,TX,TY,N,len,st,trainL,gap,ht0,htSt,HT:new Float32Array(N).fill(ht0),x0:len,x1:len,tail:len};})();
// полурасстояние между путями в точке s
function metroHt(s){const L=MLINE;return L.HT[clamp(Math.round(s/MDS),0,L.N-1)];}

// точка пути: s — px от начала оси (за концами — продолжение по касательной), off — вбок (+ — вправо по ходу «вперёд»)
function metroAt(s,off){const L=MLINE;let i,x,y,tx,ty;
  if(s<=0){tx=L.TX[0];ty=L.TY[0];x=L.X[0]+tx*s;y=L.Y[0]+ty*s;}
  else if(s>=L.len){i=L.N-1;tx=L.TX[i];ty=L.TY[i];x=L.X[i]+tx*(s-L.len);y=L.Y[i]+ty*(s-L.len);}
  else{i=Math.floor(s/MDS);const f=s/MDS-i,j=Math.min(i+1,L.N-1);x=L.X[i]+(L.X[j]-L.X[i])*f;y=L.Y[i]+(L.Y[j]-L.Y[i])*f;
    tx=L.TX[i]+(L.TX[j]-L.TX[i])*f;ty=L.TY[i]+(L.TY[j]-L.TY[i])*f;const l=Math.hypot(tx,ty)||1;tx/=l;ty/=l;}
  return[x-ty*off,y+tx*off,tx,ty];}
// на каком пути поезд «обратно» в точке s: за съездом ещё на пути «вперёд» (+1), до съезда — на своём (−1)
function metroSide(dir,s){const L=MLINE;if(dir>0)return 1;if(s>=L.x1)return 1;if(s<=L.x0)return-1;
  const u=(s-L.x0)/(L.x1-L.x0);return-1+2*u*u*(3-2*u);}

// ---------- ВЕСТИБЮЛИ ----------
// Вестибюль — дом OSM building=transportation / train_station, сквозь который проходит ось у станции. У большинства станций он
// один; у Скобелевской — два, по обе стороны улицы, а платформа — между ними. Все пять — почти одна форма: ~57×20 м
// (Бунинская аллея — 67 м), один торец ровный, другой скошенный («закруглённый»). Внутри ничего не рисуется и не ходит:
// вход — двери в скошенном торце на оси линии; кто шагнул в них, тот уже едет на эскалаторе вверх. Эскалаторы (вверх и вниз)
// выходят из крыши вестибюля в застеклённой галерее и поднимаются вдоль оси к ровному торцу, где на высоте эстакады сразу
// начинается платформа (станция в data/metro.json стоит так, что край платформы — у ровного торца). Кто доехал вниз до крыши —
// выходит из тех же дверей на улицу. У Скобелевской между ровными торцами длиннее платформы — остаток с обеих сторон крытая
// галерея между путями (ext). Конец (end) — вход одного вестибюля: sg — с какой стороны от середины станции, ur — скошенный
// торец (двери), d — к платформе, ub — где эскалатор касался бы земли, ut — верх (ровный торец), uE / zE — где он выходит из
// крыши и на какой высоте, top — где сходят наверху.
// Нет вестибюля — будка на платформе и отдельный павильон, вход по F (hu, arr). Оси станции: u — вдоль оси, v — вбок, h — высота.
// высота крыши дома в метрах (обратное к liftK: крыша дома рисуется со сдвигом .075·hgt)
const bldRoofZ=b=>Math.max(0,(b.hgt-.3)*2.8/.11);
const METRO_VEST=(()=>{if(!MLINE)return null;const M=METRO,V=M.vest,P=DATA_PXM,[hL]=M.hut;
  const cand=buildings.filter(b=>b.kind==='transportation'||b.kind==='train_station');
  return MLINE.st.map(S=>{const[sx,sy,tx,ty]=metroAt(S.s,0),vs=[];
    for(const b of cand){if(Math.hypot(b.cx-sx,b.cy-sy)>2600)continue;let s0=null,s1=null;   // участок оси внутри дома
      for(let u=-2600;u<=2600;u+=MDS*2){const[x,y]=metroAt(S.s+u,0);if(Math.abs(x-b.cx)<b.rad&&Math.abs(y-b.cy)<b.rad&&inPoly(b.pts,x,y)){if(s0===null)s0=u;s1=u;}}
      if(s0===null||s1-s0<=15*P)continue;
      // скошенный торец — у какого конца больше стен, идущих к оси наискось (а не вдоль или поперёк)
      const loc=q=>[(q[0]-sx)*tx+(q[1]-sy)*ty,-(q[0]-sx)*ty+(q[1]-sy)*tx],diag=[0,0];
      for(let k=0;k<b.pts.length;k++){const A=loc(b.pts[k]),B=loc(b.pts[(k+1)%b.pts.length]),a=Math.abs(Math.atan2(B[1]-A[1],B[0]-A[0])),g=Math.min(a,PI-a);
        if(g>.3&&g<1.27)diag[(A[0]+B[0])/2>(s0+s1)/2?1:0]+=Math.hypot(B[0]-A[0],B[1]-A[1]);}
      const r=diag[1]>=diag[0]?1:-1;let ur=r>0?s1:s0,uf=r>0?s0:s1;
      while(Math.abs(ur)<2600){const[x,y]=metroAt(S.s+ur+r*MDS,0);if(!inPoly(b.pts,x,y))break;ur+=r*MDS;}   // точная стена торца на оси
      while(Math.abs(uf)<2600){const[x,y]=metroAt(S.s+uf-r*MDS,0);if(!inPoly(b.pts,x,y))break;uf-=r*MDS;}   // и прямого края
      vs.push({b,s0,s1,r,ur,uf});}
    let ends;
    // эскалатор кончается у прямого края здания (ut = uf, там уже высота платформы); виден от крыши (uE, zE) до верха
    if(vs.length)ends=vs.map(v=>{const d=-v.r,ut=v.uf,ub=ut-d*V.run,zE=clamp(bldRoofZ(v.b)+.6,2.4,M.h-2.5),uE=ub+(ut-ub)*zE/M.h;
      return{sg:Math.sign(v.uf)||v.r,v,ur:v.ur,d,ub,ut,uE,zE,top:ut+d*2.4*P,ext:Math.max(0,Math.abs(v.uf)-M.platL/2)};});
    else ends=[-1,1].map(sg=>{const hu=sg*(M.platL/2-hL/2-.5*P);return{sg,v:null,hu,arr:hu-sg*(hL/2+1.6*P),ext:0};});
    return{vs,ends};});})();
// насколько платформа (с галереей) длиннее с той или другой стороны станции si
const metroExt=(si,sg)=>Math.max(0,...METRO_VEST[si].ends.filter(e=>e.sg===sg).map(e=>e.ext));
// разводка путей: на перегонах пути сходятся (track_spacing_m), у станций расходятся вокруг островной платформы (и галерей
// к вынесенным вестибюлям) плавной S-кривой длиной split_m; съезд за конечной
if(MLINE){const L=MLINE,M=METRO,trans=M.split,ext=metroExt;
  for(let i=0;i<L.N;i++){let w=0;L.st.forEach((S,si)=>{const ds=i*MDS-S.s,d=Math.abs(ds)-M.platL/2-ext(si,ds>=0?1:-1),u=d<=0?1:d>=trans?0:1-d/trans;w=Math.max(w,u*u*(3-2*u));});
    L.HT[i]=L.ht0+(L.htSt-L.ht0)*w;}
  const ti=L.st.length-1;L.x0=L.st[ti].s+M.platL/2+ext(ti,1)+trans+10*DATA_PXM;L.x1=L.x0+M.xover;L.tail=Math.min(L.len-4*DATA_PXM,L.x1+L.trainL+8*DATA_PXM);}

// ---------- ГЕОМЕТРИЯ ДЛЯ РИСОВАНИЯ ----------
// путь режется на куски по ~1200 px: у каждого — рамка и готовые Path2D (пролёт — его ширина следует за разводкой путей, бортики,
// оси путей, рельсы, контактный рельс), опоры
const METRO_GEO=(()=>{const L=MLINE;if(!L)return null;const M=METRO,P=DATA_PXM,rail=.76*P;
  const half=i=>L.HT[i]+M.trainW/2+M.edge;                                     // полуширина пролёта в точке нарезки i
  const off=(i,o)=>[L.X[i]-L.TY[i]*o,L.Y[i]+L.TX[i]*o];
  const strip=(i0,i1,f)=>{const p=new Path2D();for(let i=i0;i<=i1;i++){const[x,y]=off(i,f(i));i>i0?p.lineTo(x,y):p.moveTo(x,y);}return p;};   // линия со сдвигом f(i) вбок
  const band=(i0,i1,f0,f1)=>{const p=new Path2D();for(let i=i0;i<=i1;i++){const[x,y]=off(i,f0(i));i>i0?p.lineTo(x,y):p.moveTo(x,y);}
    for(let i=i1;i>=i0;i--){const[x,y]=off(i,f1(i));p.lineTo(x,y);}p.closePath();return p;};
  const chunks=[],CH=200,pad=L.htSt+M.trainW+M.edge*2+M.platW;
  for(let i0=0;i0<L.N-1;i0+=CH){const i1=Math.min(L.N-1,i0+CH);let a=1e18,b=1e18,c=-1e18,d=-1e18;
    for(let i=i0;i<=i1;i++){a=Math.min(a,L.X[i]);b=Math.min(b,L.Y[i]);c=Math.max(c,L.X[i]);d=Math.max(d,L.Y[i]);}
    const ch={x0:a-pad,y0:b-pad,x1:c+pad,y1:d+pad,mid:strip(i0,i1,()=>0),deck:band(i0,i1,i=>-half(i),half),
      edge:new Path2D(),tray:new Path2D(),tr:[],rails:new Path2D(),third:new Path2D(),pil:[]};
    for(const sg of[-1,1]){const tr=i=>sg*L.HT[i];ch.tr.push(strip(i0,i1,tr));
      ch.rails.addPath(strip(i0,i1,i=>tr(i)-rail));ch.rails.addPath(strip(i0,i1,i=>tr(i)+rail));
      ch.third.addPath(strip(i0,i1,i=>sg*(L.HT[i]+1.45*P)));                   // контактный рельс — снаружи, с противоположной от платформы стороны
      ch.edge.addPath(strip(i0,i1,i=>sg*(half(i)-.22*P)));                     // бортик пролёта
      ch.tray.addPath(strip(i0,i1,i=>sg*(half(i)-.75*P)));}                    // кабельный лоток вдоль бортика
    chunks.push(ch);}
  // опоры: с шагом pillar_step_m (метры карты), но не посреди проезжей части — там пролёт длиннее. Одна колонна под сведёнными
  // путями, две — под широким пролётом у станций; [x, y, угол, сдвиги колонн вбок]
  const step=M.pillarStep*PXM;
  for(let s=step/2;s<L.len;s+=step){const[x,y,tx,ty]=metroAt(s,0),ht=metroHt(s),cols=(ht>L.ht0+1.5*P?[-ht*.75,ht*.75]:[0]).filter(o=>roadClear(x-ty*o,y+tx*o,-SW));
    if(cols.length)chunks[Math.min(chunks.length-1,Math.floor(s/MDS/CH))].pil.push([x,y,Math.atan2(ty,tx),cols]);}
  // съезд в тупике: S-образная кривая с пути на путь (её рельсы и шпалы)
  const xo=new Path2D(),xr=new Path2D();
  {const curve=(o)=>{const p=new Path2D();for(let s=L.x0;s<=L.x1+.1;s+=MDS){const q=metroAt(s,metroSide(-1,s)*metroHt(s)+o);s>L.x0?p.lineTo(q[0],q[1]):p.moveTo(q[0],q[1]);}return p;};
    xo.addPath(curve(0));xr.addPath(curve(-rail));xr.addPath(curve(rail));}
  // станции: островная платформа между путями, навес над ней
  const quad=(s0,s1,o0,o1)=>{const p=new Path2D();for(let s=s0;s<=s1+.1;s+=MDS){const q=metroAt(s,o0);s>s0?p.lineTo(q[0],q[1]):p.moveTo(q[0],q[1]);}
    for(let s=s1;s>=s0-.1;s-=MDS){const q=metroAt(s,o1);p.lineTo(q[0],q[1]);}p.closePath();return p;};
  const line=(s0,s1,o)=>{const p=new Path2D();for(let s=s0;s<=s1+.1;s+=MDS){const q=metroAt(s,o);s>s0?p.lineTo(q[0],q[1]):p.moveTo(q[0],q[1]);}return p;};
  const pw=M.platW/2,pout=L.htSt+M.trainW/2,cw=pw+.5*P;   // pw — полуширина платформы, pout — до внешнего борта поезда, cw — полуширина навеса
  const stations=L.st.map((S,idx)=>{const VS=METRO_VEST[idx],a=S.s-M.platL/2,b=S.s+M.platL/2,a2=a-metroExt(idx,-1),b2=b+metroExt(idx,1),[cx,cy,tx,ty]=metroAt(S.s,0);
    const o={...S,idx,x:cx,y:cy,ang:Math.atan2(ty,tx),deck:quad(a2-2*P,b2+2*P,-pout-M.edge,pout+M.edge),
      plat:quad(a2,b2,-pw,pw),edge:new Path2D(),tact:new Path2D(),tiles:new Path2D(),canopy:quad(a+3*P,b-3*P,-cw,cw),ribs:new Path2D(),
      stripe:new Path2D(),shade:new Path2D(),spine:line(a+3*P,b-3*P,0),lamps:[],benches:[],
      ents:VS.ends,vs:VS.vs,doors:[],gal:[],lo:a2-S.s,hi:b2-S.s};
    for(const sg of[-1,1]){o.edge.addPath(line(a2,b2,sg*(pw-.12*P)));o.tact.addPath(line(a2,b2,sg*(pw-.62*P)));
      o.stripe.addPath(line(a+3*P,b-3*P,sg*(cw-.3*P)));o.shade.addPath(line(a+3*P,b-3*P,sg*cw*.66));
      for(let s=a2+M.plat.step/2;s<b2;s+=M.plat.step)o.lamps.push(metroAt(s,sg*pw/2));}
    for(let s=a2+1.5*P;s<b2;s+=1.5*P){const p=metroAt(s,-pw+.95*P),q=metroAt(s,pw-.95*P);o.tiles.moveTo(p[0],p[1]);o.tiles.lineTo(q[0],q[1]);}   // гранитные плиты
    for(const v of[-pw*.42,pw*.42])o.tiles.addPath(line(a2,b2,v));
    for(let s=a+7*P;s<=b-7*P;s+=10*P)if(Math.abs(s-S.s)>8*P)o.benches.push(metroAt(s,0));                                                     // скамейки по оси, под навесом
    for(const e of VS.ends)if(e.ext>0){const s0=S.s+e.sg*M.platL/2,s1=S.s+e.ut;o.gal.push(quad(Math.min(s0,s1),Math.max(s0,s1),-pw*.85,pw*.85));}   // крыша галереи
    // вход вестибюля — двери в скошенном торце на оси; n — наружу
    for(const e of VS.ends)if(e.v){const[x,y,ttx,tty]=metroAt(S.s+e.ur,0),nx=ttx*e.sg,ny=tty*e.sg;
      o.doors.push(e.door={v:e.v,e,si:idx,x,y,nx,ny,ang:Math.atan2(tty,ttx),dx:x+nx*1.8*P,dy:y+ny*1.8*P});}
    for(let s=a+5*P;s<=b-5*P;s+=4*P){const p=metroAt(s,-cw),q=metroAt(s,cw);o.ribs.moveTo(p[0],p[1]);o.ribs.lineTo(q[0],q[1]);}
    // конец без вестибюля: отдельный павильон сбоку от эстакады на ближайшем свободном месте, вход — по F
    for(const en of VS.ends){if(en.v)continue;const sg=en.sg,[eL,eW]=M.ent,need=Math.max(eL,eW)*.6;
      let e=null;
      for(let ds=0;ds<=30*P&&!e;ds+=4*P)
        for(let lat=pout+1.4*P+eW/2;lat<pout+26*P&&!e;lat+=P)
          for(const side of[1,-1]){const ss=S.s+sg*(M.platL/2-eL/2+ds),[x,y,tx,ty]=metroAt(ss,side*lat);
            if(!solidCircle(x,y,need)&&roadClear(x,y,eW/2-SW)){e={x,y,tx,ty,side};break;}}
      if(!e){const[x,y,tx,ty]=metroAt(S.s+sg*(M.platL/2-eL/2),pout+1.4*P+eW/2);e={x,y,tx,ty,side:1};}
      const nx=-e.ty*e.side,ny=e.tx*e.side,dd=eW/2+.9*P;   // дверь — на стороне от эстакады
      en.pav={x:e.x,y:e.y,ang:Math.atan2(e.ty,e.tx),nx,ny,dx:e.x+nx*dd,dy:e.y+ny*dd};}
    // технические помещения: платформа упирается в них торцом везде, где нет вестибюля (вдоль оси — tech_room_m[0], вбок — вся платформа)
    o.tech=[];for(const sg of[-1,1])if(!VS.ends.some(e=>e.v&&e.sg===sg))o.tech.push(sg<0?{u0:o.lo-M.techL,u1:o.lo}:{u0:o.hi,u1:o.hi+M.techL});
    return o;});
  // вестибюль для машин — сплошной дом, для людей — стены по контуру с проёмом дверей (collision.js › hollowSolid): шагнул
  // в проём — оказался внутри контура, а это вход в метро (metroDoorsTick)
  const vests=[];
  for(const S of stations)for(const v of S.vs){const b=v.b,segs=[],gaps=[];
    for(let i=0;i<b.pts.length;i++){const p=b.pts[i],q=b.pts[(i+1)%b.pts.length];segs.push({x1:p[0],y1:p[1],x2:q[0],y2:q[1],m:.3*P});}
    const ds=S.doors.filter(d=>d.v===v);for(const d of ds)gaps.push({x:d.x,y:d.y,r:M.door[0]/2});
    b.hollow={segs,gaps,car:true};b.metroVest=true;vests.push({b,S,ds});}
  // небольшие постройки прямо перед входом (в OSM — навес над ним, carport и т. п.) убираем: вход — сразу в здание
  for(const S of stations)for(const d of S.doors)for(let k=0;k<=12;k++)for(const w of[-.4,0,.4]){const x=d.x+d.nx*k*P-d.ny*w*M.door[0],y=d.y+d.ny*k*P+d.nx*w*M.door[0];
    for(const b of buildings)if(!b.metroVest&&b.rad<20*PXM&&Math.abs(x-b.cx)<b.rad&&Math.abs(y-b.cy)<b.rad&&inPoly(b.pts,x,y)){b.hollow={segs:[],gaps:[]};b.gone=true;}}
  CHUNKS.clear();   // маска столкновений у вестибюлей могла быть уже построена — перестроится
  return{chunks,xo,xr,stations,vests,pw,pout,cw};})();

// ---------- ПОЕЗДА ----------
const trains=[];
let metroSpawnT=0,metroFade=1;
function metroStops(dir){const L=MLINE,h=L.trainL/2;
  return dir>0?[...L.st.map((S,i)=>({s:S.s+h,dwell:true,st:i})),{s:L.tail,rev:true}]
              :L.st.map((S,i)=>({s:S.s-h,dwell:true,st:i})).reverse();}
function metroSpawn(){trains.push({dir:1,s:0,v:METRO.vmax,stops:metroStops(1),k:0,wait:0,doors:0});}
function metroTrain(tr,dt){const M=METRO,L=MLINE;
  if(tr.wait>0){tr.wait-=dt;const st=tr.stops[tr.k-1];
    tr.doors=st&&st.dwell?clamp(Math.min(tr.doors+dt*1.5,tr.wait*1.5),0,1):0;   // двери открываются и закрываются ~0.7 с
    if(tr.wait<=0&&tr.rev){tr.rev=false;tr.dir=-1;tr.s-=L.trainL;tr.stops=metroStops(-1);tr.k=0;}   // голова теперь с другого конца
    return;}
  const nx=tr.stops[tr.k],dist=nx?(nx.s-tr.s)*tr.dir:1e18;
  const vT=Math.min(M.vmax,Math.sqrt(2*M.dec*Math.max(0,dist))+.4*DATA_PXM);
  tr.v=tr.v<vT?Math.min(vT,tr.v+M.acc*dt):Math.max(vT,tr.v-M.dec*2*dt);
  const step=tr.v*dt;
  if(nx&&step>=dist){tr.s=nx.s;tr.v=0;tr.k++;tr.wait=nx.rev?M.rev:M.dwell;tr.rev=!!nx.rev;return;}
  tr.s+=step*tr.dir;
}
function updateMetro(dt){if(!MLINE)return;
  metroSpawnT-=dt;if(metroSpawnT<=0){metroSpawnT+=METRO.headway;metroSpawn();}
  for(const tr of trains)metroTrain(tr,dt);
  for(let i=trains.length-1;i>=0;i--)if(trains[i].dir<0&&trains[i].s+MLINE.trainL<-30*DATA_PXM)trains.splice(i,1);   // ушёл за край карты
  // игрок (или его машина) под эстакадой — она просвечивает целиком (слоем, drawMetro), чтобы было видно себя и машину
  const p=player.car||player,q=!METRO_P&&!(player.z>0)&&!(player.car&&heliAloft(player.car))?metroLocal(p.x,p.y):null,
    under=!!q&&Math.abs(q.v)<metroHt(q.s)+METRO.trainW/2+METRO.edge+(player.car?carRad(player.car)*.6:.8*DATA_PXM);
  metroFade+=((under?METRO.fade:1)-metroFade)*Math.min(1,dt*6);
  if(METRO_P)metroPassenger();
  if(!HELLK)metroDoorsTick(dt);
  metroNpcUpd(dt);
  metroPolice(dt);
}
// расстояние от точки до оси (грубо, по точкам нарезки через ячейки)
const METRO_HASH=(()=>{const L=MLINE;if(!L)return null;const C=800,H=new Map();
  for(let i=0;i<L.N;i+=3){const k=Math.floor(L.X[i]/C)+':'+Math.floor(L.Y[i]/C);if(!H.has(k))H.set(k,[]);H.get(k).push(i);}return{C,H};})();
function metroNear(x,y){if(!METRO_HASH)return 1e18;const{C,H}=METRO_HASH,cx=Math.floor(x/C),cy=Math.floor(y/C);let bd=1e18;
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const a=H.get((cx+i)+':'+(cy+j));if(a)for(const n of a)bd=Math.min(bd,Math.hypot(MLINE.X[n]-x,MLINE.Y[n]-y));}
  return bd;}
// здания, сквозь которые проходит ось (вестибюли станций): рисуются до эстакады (b.underMetro, render/world.js),
// иначе их крыши закрыли бы путь и поезда
if(MLINE)for(const b of buildings){const{C,H}=METRO_HASH,cx=Math.floor(b.cx/C),cy=Math.floor(b.cy/C);
  for(let j=-1;j<=1&&!b.underMetro;j++)for(let i=-1;i<=1&&!b.underMetro;i++){const a=H.get((cx+i)+':'+(cy+j));
    if(a)for(const n of a){const x=MLINE.X[n],y=MLINE.Y[n];if(Math.abs(x-b.cx)<b.rad&&Math.abs(y-b.cy)<b.rad&&inPoly(b.pts,x,y)){b.underMetro=true;break;}}}}
// ---------- ПАССАЖИР ----------
// Метро стоит на уровнях (world/levels.js): платформа станции — настил на высоте эстакады, эскалаторы — переходы от крыши
// вестибюля (zE) до платформы (вверх — правая половина, +v; вниз — левая). Игрок шагает с улицы в двери вестибюля — экран мигает,
// и он уже на эскалаторе вверх (плата за проезд — тут же; нет денег — «зайцем», за это немного розыска); эскалатор сам везёт на
// платформу. Обратно — эскалатор вниз: доехал до крыши вестибюля — вышел из дверей на улицу.
// На платформе у открытых дверей поезда F — посадка: игрок сам идёт к ближайшей двери ближайшего вагона и заходит
// (METRO_P={mode:'board'}, машинист ждёт), дальше поездка (mode 'ride'), камера едет с поездом. На любой станции, пока
// двери открыты, F — выход: из двери своего вагона на платформу (mode 'alight'). На последней
// станции по ходу (дальше тупик или край карты) просят выйти; кто остался — пасхалка: поезд увозит его во тьму
// (ride.ghost_ride_s), свет мигает и гаснет, потом скример с черепом (ride.scream_s) и смерть. На первой станции оси
// (Скобелевская) в поезд, уходящий в депо за край карты, и на последней (Бунинская аллея) в поезд, уходящий в тупик-депо, можно и сесть — с язвительным «конечная!» и той же пасхалкой.
// В поезде игрока не ранить и не задержать (player.x/y — у его двери в его вагоне, по ним следит камера).
// Станция без вестибюля (павильон сбоку, будка на платформе): у двери павильона F — сразу на платформу, с неё без поезда F — назад.
let METRO_P=null;
// уровни метро: платформа (с галереями) — настил, у вестибюля кончается у верха эскалатора, у будки — у её стены
if(METRO_GEO){const M=METRO,V=M.vest,h=M.h,pw=METRO_GEO.pw,lane=V.escW/4,[hL]=M.hut,P2=q=>[q[0],q[1]];
  for(const S of METRO_GEO.stations){let lo=S.lo,hi=S.hi;
    for(const e of S.ents){if(e.v){if(e.d>0)lo=Math.max(lo,e.ut);else hi=Math.min(hi,e.ut);}
      else if(e.sg<0)lo=Math.max(lo,e.hu+hL/2);else hi=Math.min(hi,e.hu-hL/2);}
    const poly=[];for(let u=lo;u<hi;u+=MDS*2)poly.push(P2(metroAt(S.s+u,-pw)));poly.push(P2(metroAt(S.s+hi,-pw)));
    for(let u=hi;u>lo;u-=MDS*2)poly.push(P2(metroAt(S.s+u,pw)));poly.push(P2(metroAt(S.s+lo,pw)));
    S.deckLv=addDeck({poly,z:h,kind:'platform',edge:'rail',st:S.idx,lo,hi});
    for(const e of S.ents)if(e.v)for(const dir of[1,-1])   // эскалатор: от крыши вестибюля (uE, высота zE) до верха (ut, край платформы)
      e[dir>0?'up':'down']=addRamp({a:P2(metroAt(S.s+e.uE,dir*lane)),b:P2(metroAt(S.s+e.ut,dir*lane)),w:V.escW/2,z0:e.zE,z1:h,
        kind:'escalator',speed:V.speed,dir,st:S.idx,e,metroEsc:true});}}
// платформа метро, на которой стоит игрок (настил), или null
const metroDeck=()=>{const d=player.lv;return d&&d.deck&&d.kind==='platform'&&d.st!=null?d:null;};
// станция, на уровне которой (платформа или эскалатор) стоит o, или −1
const metroStOf=o=>{const lv=o.lv;return lv&&(lv.metroEsc||lv.kind==='platform')&&lv.st!=null?lv.st:-1;};
// павильон входа, у двери которого стоит точка (x, y) на земле: {st, e} или null
function metroEntranceNear(x,y){if(!MLINE)return null;
  for(const S of METRO_GEO.stations)for(const e of S.ents)if(e.pav&&Math.hypot(x-e.pav.dx,y-e.pav.dy)<METRO.ride.enter+METRO.ent[1]/2)return{st:S.idx,e,p:e.pav};
  return null;}
// двери вестибюля рядом с точкой (x, y) на земле (ближе r к проёму снаружи) или null
function metroDoorNear(x,y,r){if(!MLINE)return null;
  for(const S of METRO_GEO.stations)for(const d of S.doors)if(Math.hypot(x-d.dx,y-d.dy)<r)return d;return null;}
// точка на земле → оси линии: s (px от начала) и v (вбок, + вправо); null — далеко от линии
function metroLocal(x,y){const{C,H}=METRO_HASH,L=MLINE,cx=Math.floor(x/C),cy=Math.floor(y/C);let bi=-1,bd=1e18;
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const a=H.get((cx+i)+':'+(cy+j));if(a)for(const n of a){const d=(L.X[n]-x)**2+(L.Y[n]-y)**2;if(d<bd){bd=d;bi=n;}}}
  if(bi<0)return null;for(let n=Math.max(0,bi-3);n<=Math.min(L.N-1,bi+3);n++){const d=(L.X[n]-x)**2+(L.Y[n]-y)**2;if(d<bd){bd=d;bi=n;}}
  const dx=x-L.X[bi],dy=y-L.Y[bi];return{s:bi*MDS+dx*L.TX[bi]+dy*L.TY[bi],v:-dx*L.TY[bi]+dy*L.TX[bi]};}
// движение по пути [[u,v,h],…] в осях станции S (u — от её середины): где меняется высота — со скоростью эскалатора,
// иначе пешком (walk, px/с). Пишет o.u/v/h, мировые o.x/y, высоту o.z (по уровням), направление o.a, o.walking. true — дошёл до конца
function metroMove(o,dt,walk,S){const p=o.path;let a,b;
  while(o.i<p.length-1){a=p[o.i];b=p[o.i+1];const L=Math.hypot(b[0]-a[0],b[1]-a[1])||1,sp=a[2]!==b[2]?METRO.vest.speed:walk;
    o.f+=sp*dt/L;if(o.f<1)break;dt=(o.f-1)*L/sp;o.f=0;o.i++;}
  const done=o.i>=p.length-1;if(done){a=b=p[p.length-1];o.f=0;}
  o.u=a[0]+(b[0]-a[0])*o.f;o.v=a[1]+(b[1]-a[1])*o.f;o.h=a[2]+(b[2]-a[2])*o.f;o.walking=!done&&a[2]===b[2];
  if(!done&&(b[0]!==a[0]||b[1]!==a[1]))o.a=S.ang+Math.atan2(b[1]-a[1],b[0]-a[0]);
  const q=metroAt(S.s+o.u,o.v);o.x=q[0];o.y=q[1];
  const lv=o.h>0?levelAt(o.x,o.y,o.h):null;o.z=lv?lv.z:o.h;return done;}
const metroLane=()=>METRO.vest.escW/4;   // эскалатор вверх — правая половина (+v), вниз — левая
// плата за проезд — при входе в двери (нет денег — «зайцем»)
function metroPay(){const R0=METRO.ride;if(money>=R0.fare){money-=R0.fare;if(R0.fare>0)toast(t('toast.metro_fare',{n:R0.fare}),'#bcd3ff',1.5);}
  else{addWanted(R0.dodge);toast(t('toast.metro_dodge'),'#ffb36b',2);}}
let metroFlash=0;     // затемнение экрана при «телепорте» с улицы на эскалатор и обратно (1 → 0)
let metroDoorCD=0;    // после выхода на улицу — пауза, прежде чем двери снова впустят игрока
// поставить человека o на эскалатор вверх конца e (вошёл с улицы в двери): чуть выше крыши вестибюля, лицом к платформе
function metroEnter(o,e){const r=e.up,f=.1;o.x=r.a[0]+(r.b[0]-r.a[0])*f;o.y=r.a[1]+(r.b[1]-r.a[1])*f;o.lv=r;o.z=r.z0+(r.z1-r.z0)*f;o.a=Math.atan2(r.uy,r.ux);
  o.e=-1;o.stk=0;o.metroDoor=false;o.metroGo=null;}
// вывести человека o из дверей конца e на улицу (доехал вниз до крыши вестибюля): у дверей, лицом от здания
function metroLeave(o,e){const d=e.door,P=DATA_PXM;lvReset(o);o.x=d.x+d.nx*2.4*P+d.ny*(R()-.5)*2*P;o.y=d.y+d.ny*2.4*P-d.nx*(R()-.5)*2*P;o.a=Math.atan2(d.ny,d.nx);
  if(solidCircle(o.x,o.y,5)){const s=sidewalkNear(o.x,o.y);o.x=s.x;o.y=s.y;}o.e=-1;o.stk=0;}
// кто внутри контура вестибюля (прошёл в проём дверей): {b, S, ds} или null
function metroVestAt(x,y){for(const V of METRO_GEO.vests){const b=V.b;if(Math.abs(x-b.cx)<b.rad&&Math.abs(y-b.cy)<b.rad&&inPoly(b.pts,x,y))return V;}return null;}
// ближайшие к точке двери вестибюля V
const metroVestDoor=(V,x,y)=>V.ds.reduce((a,d)=>!a||Math.hypot(d.x-x,d.y-y)<Math.hypot(a.x-x,a.y-y)?d:a,null);
// каждый кадр: вход с улицы в двери вестибюля и выход с эскалатора на улицу — для игрока и всех людей
function metroDoorsTick(dt){if(!METRO_GEO.vests.length)return;metroDoorCD=Math.max(0,metroDoorCD-dt);
  const down=o=>{const lv=o.lv;return!!lv&&!!lv.metroEsc&&rampLocal(lv,o.x,o.y).f<.06;};   // доехал (или дошёл) по эскалатору до крыши вестибюля
  const walked=!METRO_P&&!player.car&&!JACK&&!player.lie&&state==='play';
  if(walked&&down(player)){metroLeave(player,player.lv.e);metroFlash=1;metroDoorCD=1;}
  else if(walked&&!player.lv&&!(player.z>0)){const V=metroVestAt(player.x,player.y);
    if(V){const d=metroVestDoor(V,player.x,player.y);if(metroDoorCD>0||!d)metroLeave(player,V.ds[0].e);else{metroPay();metroEnter(player,d.e);metroFlash=1;}}}   // шагнул в двери — уже на эскалаторе
  for(const p of peds){if(p.dead||p.lie||p.metroIn)continue;
    if(p.lv){if(down(p))metroLeave(p,p.lv.e);continue;}
    if(p.z>0||p.fare)continue;const V=metroVestAt(p.x,p.y);if(!V)continue;const d=metroVestDoor(V,p.x,p.y);
    if(!d)metroLeave(p,V.ds[0].e);
    else if(p.cop||p.bandit||p.gang||p.soldier||p.fight>0)metroEnter(p,d.e);   // силовики и драчуны поднимаются по эскалатору сами
    else metroPedIn(p,d);}}                                                    // прохожий — дальше пассажир метро (METRO_NPC)
// последняя остановка по ходу: дальше тупик (вперёд) или край карты (обратно) — сюда не садятся, отсюда всех высаживают
function metroLast(tr){return tr.dir>0?!!(tr.stops[tr.k]&&tr.stops[tr.k].rev):tr.k>=tr.stops.length;}
// поезд дальше уходит в депо: стоит на последней станции своего хода — «обратно» (за ней край карты, депо Скобелевской)
// или «вперёд» (за ней тупик-депо Бунинской аллеи)
const metroDepot=tr=>metroLast(tr);
// поезд, стоящий у станции i с открытыми дверями, в который можно сесть (и в депо — пасхалка): если их два — тот, к чьему краю платформы ближе игрок
function metroBoardable(i){const ok=trains.filter(tr=>{const st=tr.stops[tr.k-1];return tr.wait>1&&tr.doors>.5&&st&&st.dwell&&st.st===i&&(!metroLast(tr)||metroDepot(tr));});
  if(ok.length<2)return ok[0]||null;const q=metroLocal(player.x,player.y),v=q?q.v:0;
  return ok.find(tr=>(tr.dir>0?1:-1)*v>0)||ok[0];}
// куда идёт поезд: конечная по ходу (ключ metro.*); из последней станции «обратно» — в депо
const metroDest=tr=>metroDepot(tr)?'depot':MLINE.st[tr.dir>0?MLINE.st.length-1:0].id;
// F (toggleCar): true — нажатие ушло метро
function metroUse(){
  if(!MLINE||state!=='play')return false;const P=METRO_P;
  if(P){if(P.mode!=='ride')return true;const tr=P.tr,st=tr.stops[tr.k-1];   // в поезде (пока заходит или выходит — ждём)
    if(tr.wait>0&&tr.doors>.3&&st&&st.dwell)metroAlight(tr);else toast(t('toast.metro_doors'),'#ccc',1.2);
    return true;}
  if(player.car)return false;
  const d=metroDeck();
  if(d){const tr=metroBoardable(d.st);
    if(tr){metroBoard(tr,d);return true;}
    const S=METRO_GEO.stations[d.st];
    if(!S.vs.length){const q=metroLocal(player.x,player.y),e=S.ents[q&&q.s<S.s?0:1].pav;let x=e.dx,y=e.dy;   // станция без вестибюля — к двери павильона
      if(solidCircle(x,y,7)){const s=sidewalkNear(x,y);x=s.x;y=s.y;}
      player.x=x;player.y=y;lvReset(player);player.a=Math.atan2(e.ny,e.nx);metroFlash=1;}
    return true;}                                             // с вестибюлем — в город эскалатором вниз; машин наверху нет
  if(player.lv||player.z>0)return false;
  const dn=metroDoorNear(player.x,player.y,METRO.ride.enter);   // у дверей вестибюля F — тоже вход
  if(dn){metroPay();metroEnter(player,dn.e);metroFlash=1;return true;}
  const n=metroEntranceNear(player.x,player.y);if(!n)return false;metroPay();
  const S=METRO_GEO.stations[n.st],q=metroAt(S.s+n.e.arr,0);
  player.x=q[0];player.y=q[1];player.lv=S.deckLv;player.z=METRO.h;player.a=n.p.ang+(n.e.sg>0?PI:0);metroFlash=1;return true;}   // выходит из будки лицом к середине платформы
// двери поезда (как рисует drawTrain: три на секцию, со стороны платформы): [x, y, nx, ny, секция] — n наружу, к платформе
function metroTrainDoors(tr){const w=METRO.trainW,out=[];
  trainSecs(tr).forEach(([x,y,a,l],i)=>{const ca=Math.cos(a),sa=Math.sin(a);
    for(let k=0;k<3;k++){const lx=-l/2+l*(k+.5)/3;out.push([x+ca*lx+sa*w/2,y+sa*lx-ca*w/2,sa,-ca,i]);}});
  return out;}
// путь через дверь: снаружи (на платформе) — в проёме — внутри вагона
function metroDoorPath(D){const P=DATA_PXM,[x,y,nx,ny]=D;return{out:[x+nx*1.1*P,y+ny*1.1*P],door:[x,y],in:[x-nx*1.2*P,y-ny*1.2*P]};}
// F на платформе: игрок идёт к ближайшей двери ближайшего вагона и заходит в неё
// (P.door — номер этой двери: в её вагоне игрок едет и через неё же выходит)
function metroBoard(tr,d){let best=0,bd=1e18;const D=metroTrainDoors(tr);
  D.forEach((q,i)=>{const r=Math.hypot(q[0]-player.x,q[1]-player.y);if(r<bd){bd=r;best=i;}});
  const g=metroDoorPath(D[best]);
  METRO_P={mode:'board',tr,deck:d,door:best,path:[[player.x,player.y],g.out,g.door,g.in],i:0};}
// выйти из поезда на платформу той станции, где он стоит: через ту же дверь своего вагона
function metroAlight(tr){const st=tr.stops[tr.k-1],S=METRO_GEO.stations[st.st],d=S.deckLv,D=metroTrainDoors(tr),
    Dm=D[METRO_P.door]||D[1],g=metroDoorPath(Dm),nx=Dm[2],ny=Dm[3],P=DATA_PXM;
  METRO_P={...METRO_P,mode:'alight',deck:d,path:[g.in,g.door,g.out,[g.out[0]+nx*1.4*P,g.out[1]+ny*1.4*P]],i:0};
  player.x=g.in[0];player.y=g.in[1];player.lv=d;player.z=d.z;}
// шаг по пути P.path (мировые точки) скоростью ходьбы игрока; true — дошёл
function metroStep(P,dt){let left=2.4*FOOT*60*dt;
  while(P.i<P.path.length-1){const[ax,ay]=[player.x,player.y],[bx,by]=P.path[P.i+1],l=Math.hypot(bx-ax,by-ay);
    if(l>.01)player.a=Math.atan2(by-ay,bx-ax);
    if(l>left){player.x+=(bx-ax)*left/l;player.y+=(by-ay)*left/l;player.step+=dt*12*FOOT;return false;}
    player.x=bx;player.y=by;left-=l;P.i++;}
  return true;}
// посадка / высадка идёт: машинист ждёт, двери не закрываются
function metroDoorsWalk(P,dt){const tr=P.tr;if(trains.includes(tr)&&tr.wait>0)tr.wait=Math.max(tr.wait,1.2);
  player.lv=P.deck;player.z=P.deck.z;if(!metroStep(P,dt))return;
  if(P.mode==='alight'){METRO_P=null;return;}
  P.mode='ride';player.lv=null;player.z=METRO.h;delete P.path;
  if(metroDepot(tr)){const st=tr.stops[tr.k-1];P.warned=true;P.term=st.st;toast(t('toast.metro_depot'),'#ffb36b',3.5);}   // сел в депо — сам напросился
  else toast(t('toast.metro_board',{st:t('metro.'+metroDest(tr))}),'#bcd3ff',2.5);}
// камера в поезде смотрит вперёд по ходу на camera.json › metro_look_s секунд пути: смещение от игрока, px
function metroLook(){const P=METRO_P;if(!P||P.mode!=='ride'||!trains.includes(P.tr))return[0,0];
  const tr=P.tr,q=metroAt(tr.s,0),v=tr.v*CAMERA.metroLook*tr.dir,w=typeof sceneLeanV==='number'?sceneLeanV:0;   // w — вбок, к сцене за окном (metroscenes.js)
  return[q[2]*v-q[3]*w,q[3]*v+q[2]*w];}
// виден ли игрок (в поезде — нет; пока заходит и выходит — да)
const metroHidden=()=>!!METRO_P&&METRO_P.mode==='ride';
// каждый кадр, пока игрок в поезде
function metroPassenger(){const P=METRO_P;
  if(P.mode!=='ride')return metroDoorsWalk(P,dt);
  const tr=P.tr,gone=!trains.includes(tr),st=tr.stops[tr.k-1],atLast=!gone&&tr.wait>0&&st&&st.dwell&&metroLast(tr);
  if(atLast&&!P.warned&&tr.doors>.8){P.warned=true;P.term=st.st;toast(t('toast.metro_last'),'#bcd3ff',3);}   // конечная: просят выйти
  if(P.warned&&!atLast){if(!P.doom)toast(t('toast.metro_doom'),'#ffb36b',3);P.doom=(P.doom||0)+dt;            // не вышел — поезд увозит дальше
    if(P.doom>=METRO.ride.ghost&&!P.scream){P.scream=1e-6;P.welcome=hellClears>0;if(P.welcome)sfxWelcomeChord();else sfxScream();}}   // ад уже пройден — вместо скримера скелет в смокинге с приветствием
  if(P.scream){P.scream+=dt;if(P.scream>=(P.welcome?METRO.ride.welcome:METRO.ride.scream)){metroDie(P);return;}}
  if(!gone){const D=metroTrainDoors(tr)[P.door]||metroTrainDoors(tr)[1],q=metroDoorPath(D).in;   // едет в своём вагоне, у своей двери
    player.x=q[0];player.y=q[1];player.a=Math.atan2(D[2],-D[3]);}}
// ---------- ЛЮДИ В МЕТРО ----------
// У станций рядом с игроком (и у той, где он сам) ходят пассажиры METRO_NPC — по заданным путям, без столкновений: появляются
// на эскалаторе вверх (прохожий с улицы зашёл в двери — metroPedIn; или просто так, раз в npc_spawn_s), ждут на платформе;
// подошёл поезд — идут к его дверям и садятся. Из каждого поезда на станции выходят несколько человек: к эскалатору вниз,
// доехали до крыши вестибюля — выходят из дверей на улицу обычными прохожими (metroNpcOut). Прохожие у станции иногда сами
// идут в метро (street_in_s, street_in_radius_m): p.metroGo — к дверям, в проёме — становятся пассажирами.
// Числа — metro.json › vestibule (npc_*, street_*).
const METRO_NPC=[];
function metroNpcWalk(){return METRO.ride.walk*FOOT*60*(.75+R()*.35);}
function metroNpcNew(S,path,look){const p=look||mkPed(0,0);const o={st:S.idx,path,i:0,f:0,step:R()*9,a:0,shirt:p.shirt,skin:p.skin,hair:p.hair,walk:metroNpcWalk()};
  metroMove(o,0,o.walk,S);METRO_NPC.push(o);return o;}
// где на платформе можно стоять (не за краем проёма эскалатора)
function metroSpotU(S,u){for(const e of S.ents)if(e.v){const t0=e.ut+e.d*2.4*DATA_PXM;if((u-t0)*-e.d>0)u=t0;}return u;}
// новый пассажир на эскалаторе вверх конца e (look — прохожий, который зашёл с улицы: тот же вид)
function metroNpcEnter(S,e,look){if(!e||!e.v)return;const h=METRO.h,P=DATA_PXM,L=metroLane();
  const o=metroNpcNew(S,[[e.uE,L,e.zE],[e.ut,L,h],[e.top,L,h],
    [metroSpotU(S,-METRO.platL/2+3*P+R()*(METRO.platL-6*P)),(R()*2-1)*(METRO_GEO.pw-1.2*P),h]],look);o.toWait=true;o.e=e;}
function metroNpcAlight(S,tr){const h=METRO.h,P=DATA_PXM,side=tr.dir>0?1:-1,u0=(R()*2-1)*(MLINE.trainL/2-P);
  const es=S.ents.filter(e=>e.v&&e.door);if(!es.length)return;const e=es.sort((a,b)=>Math.abs(u0-a.ut)-Math.abs(u0-b.ut))[0],L=-metroLane();
  metroNpcNew(S,[[metroSpotU(S,u0),side*(METRO_GEO.pw-.4*P),h],[e.top,L,h],[e.ut,L,h],[e.uE,L,e.zE]]).e=e;}
// прохожий p шагнул в двери d: вместо него — пассажир на эскалаторе (если станция рядом и места хватает), сам он исчезает
function metroPedIn(p,d){p.metroIn=true;const S=METRO_GEO.stations[d.si];
  if(S&&METRO_NPC.filter(o=>o.st===S.idx).length<METRO.vest.npcMax)metroNpcEnter(S,d.e,p);}
// пассажир доехал вниз до крыши вестибюля: выходит из дверей на улицу обычным прохожим (если рядом с игроком и людей не слишком много)
function metroNpcOut(o){const e=o.e;if(!e||!e.door||Math.hypot(e.door.x-player.x,e.door.y-player.y)>1400||peds.length>=POP.peds+6)return;
  const p=mkPed(0,0);Object.assign(p,{shirt:o.shirt,skin:o.skin,hair:o.hair});metroLeave(p,e);peds.push(p);}
// прохожий идёт в метро (p.metroGo): к дверям и в проём; true — шаг сделан (peds.js › updPed). Не дошёл за 30 с — передумал
function metroPedGo(p,k){const g=p.metroGo,d=g.d;g.t+=dt;
  if(g.t>30||p.z>0||p.lv){p.metroGo=null;return false;}
  const P=DATA_PXM,far=Math.hypot(d.dx-p.x,d.dy-p.y)>1.5*P&&!g.near,tx=far?d.dx:d.x-d.nx*1.2*P,ty=far?d.dy:d.y-d.ny*1.2*P;   // сперва к площадке перед дверями, потом внутрь
  if(!far)g.near=true;copStep(p,tx,ty,.75,k);return true;}
function metroNpcUpd(dt){const V=METRO.vest,G=METRO_GEO,P=DATA_PXM;
  if(peds.some(p=>p.metroIn))peds=peds.filter(p=>!p.metroIn);   // зашли в метро — их место заняли пассажиры
  for(const S of G.stations){const si=S.idx,act=Math.hypot(S.x-player.x,S.y-player.y)<3600;
    if(!act||!S.doors.length){for(let i=METRO_NPC.length-1;i>=0;i--)if(METRO_NPC[i].st===si)METRO_NPC.splice(i,1);S.npcT=0;continue;}
    let n=METRO_NPC.filter(o=>o.st===si).length;
    S.npcT=(S.npcT||0)-dt;if(S.npcT<=0){S.npcT=V.npcSpawn[0]+R()*(V.npcSpawn[1]-V.npcSpawn[0]);if(n<V.npcMax){metroNpcEnter(S,S.doors[R()*S.doors.length|0].e);n++;}}
    // прохожий у дверей решает спуститься в метро
    S.inT=(S.inT||V.streetIn[0])-dt;
    if(S.inT<=0){S.inT=V.streetIn[0]+R()*(V.streetIn[1]-V.streetIn[0]);let best=null,bd=V.streetR;
      for(const p of peds){if(!metroCanGo(p))continue;for(const d of S.doors){const r=Math.hypot(p.x-d.dx,p.y-d.dy);if(r<bd){bd=r;best=[p,d];}}}
      if(best&&n<V.npcMax)best[0].metroGo={d:best[1],t:0};}
    for(const tr of trains){const st=tr.stops[tr.k-1],key=tr.dir+':'+tr.k;   // поезд открыл двери — выходят люди
      if(tr.wait>0&&tr.doors>.9&&st&&st.dwell&&st.st===si&&tr.npcAt!==key){tr.npcAt=key;
        const c=V.npcAlight[0]+Math.floor(R()*(V.npcAlight[1]-V.npcAlight[0]+1));for(let q=0;q<c&&n<V.npcMax;q++,n++)metroNpcAlight(S,tr);}}}
  for(let i=METRO_NPC.length-1;i>=0;i--){const o=METRO_NPC[i],S=G.stations[o.st];
    if(o.wait){const tr=trains.find(tr=>{const st=tr.stops[tr.k-1];return tr.wait>1.5&&tr.doors>.5&&st&&st.dwell&&st.st===o.st&&!metroLast(tr);});
      if(!tr)continue;const side=tr.dir>0?1:-1,hl=MLINE.trainL/2-P;   // ждал — идёт к дверям подошедшего поезда
      o.wait=false;o.path=[[o.u,o.v,METRO.h],[clamp(o.u,-hl,hl),side*(METRO_GEO.pw-.3*P),METRO.h]];o.i=0;o.f=0;}
    if(metroMove(o,dt,o.walk,S)){if(o.toWait){o.toWait=false;o.wait=true;}else{if(o.h<METRO.h-.5)metroNpcOut(o);METRO_NPC.splice(i,1);}}
    else if(o.walking)o.step+=dt*10;}}
// пассажира задели (кулак, пуля, стрельба рядом на платформе) — дальше он обычный прохожий на платформе:
// убегает или даёт сдачи (peds.js), успокоился — стоит на месте (p.metroIdle). Возвращает его (или null)
function metroNpcPed(o){const i=METRO_NPC.indexOf(o);if(i<0)return null;
  const q=o.h>0?levelAt(o.x,o.y,o.h):null,lv=q&&q.deck;if(o.h>0&&!lv)return null;   // на эскалаторе — не трогаем (его везёт лента)
  METRO_NPC.splice(i,1);const p=mkPed(o.x,o.y);
  Object.assign(p,{shirt:o.shirt,skin:o.skin,hair:o.hair,a:o.a,z:lv?q.z:0,lv:lv||null,up:!!lv,metroIdle:true});peds.push(p);return p;}
// пассажиры ближе r к точке на высоте z
const metroNpcNear=(x,y,r,z)=>METRO_NPC.filter(o=>Math.abs((o.z||0)-z)<1&&Math.hypot(o.x-x,o.y-y)<r);
// обычный прохожий, которого можно отправить в метро
const metroCanGo=p=>!p.dead&&!p.metroGo&&!p.cop&&!p.bandit&&!p.gang&&!p.soldier&&!p.fare&&!p.patient&&!p.ffVictim&&!p.chat&&!(p.flee>0)&&!(p.fight>0)&&!(p.burn>0)&&!p.lie&&!p.reclaim&&!(p.z>0)&&!p.lv;
// ---------- КОПЫ В МЕТРО ----------
// В розыске копы приходят и в метро (metro.json › police): игрок едет в поезде — на подходе к станции (с вероятностью chance)
// на её платформе уже ждёт наряд, cops_by_stars по звёздам; стоит на платформе или едет на эскалаторе — раз в walk_in_s
// по эскалатору поднимается ещё один (не больше max копов в метро). Копы с улицы, если игрок наверху, идут к дверям вестибюля
// и поднимаются на эскалаторе, копы с платформы за игроком внизу — спускаются (metroCopRoute из cops.js › updCop).
let metroPolT=0;
// коп метро (без машины) на уровне lv, высота z
function metroCop(x,y,lv,z){const type=stars()>=4&&UNITS.swat?'swat':'police',u=UNITS[type],p=mkPed(x,y);
  Object.assign(p,{cop:true,unit:type,uni:type==='police',car:null,hp:u.hp,shirt:u.shirt,gun:u.gun,cd:COP.react+R()*.8,aim:false,flash:0,det:0,da:0,metroCop:true,lv,z});
  p.a=Math.atan2(player.y-y,player.x-x);peds.push(p);return p;}
function metroPolice(dt){const PO=METRO.police,P=DATA_PXM;if(state!=='play'||stars()<1){metroPolT=PO.walkIn[0];return;}
  const have=peds.filter(p=>p.metroCop&&p.cop&&!p.dead).length;
  if(METRO_P&&METRO_P.mode==='ride'){const tr=METRO_P.tr,nx=tr.stops[tr.k];   // в поезде: наряд ждёт на следующей станции
    if(nx&&nx.dwell&&!(tr.wait>0)&&Math.abs(nx.s-tr.s)<140*P&&tr.copKey!==tr.dir+':'+tr.k){tr.copKey=tr.dir+':'+tr.k;
      const S=METRO_GEO.stations[nx.st],side=tr.dir>0?1:-1,n=Math.min(PO.max-have,PO.byStars[Math.min(stars(),PO.byStars.length-1)]);
      if(n>0&&R()<PO.chance)for(let i=0;i<n;i++){const u=metroSpotU(S,(R()*2-1)*(MLINE.trainL/2-2*P)),[x,y]=metroAt(S.s+u,side*(METRO_GEO.pw-(1+R()*2.5)*P));
        if(deckAt(x,y,METRO.h))metroCop(x,y,S.deckLv,METRO.h);}}
    return;}
  const si=metroStOf(player);if(si<0){metroPolT=Math.max(metroPolT,PO.walkIn[0]*.5);return;}
  metroPolT-=dt;if(metroPolT>0||have>=PO.max)return;metroPolT=PO.walkIn[0]+R()*(PO.walkIn[1]-PO.walkIn[0]);
  const es=METRO_GEO.stations[si].ents.filter(e=>e.up);if(!es.length)return;const e=es[R()*es.length|0],c=metroCop(0,0,null,0);metroEnter(c,e);}   // поднимается по эскалатору с улицы
// пеший коп p, игрок на другом уровне метро: путь через двери и эскалаторы; true — шаг сделан (cops.js › updCop)
function metroCopRoute(p,k){if(!METRO_GEO)return false;const P=DATA_PXM;
  if(METRO_P&&METRO_P.mode==='ride'){if(!(p.z>0))return false;p.aim=false;p.a=Math.atan2(player.y-p.y,player.x-p.x);return true;}   // игрок в поезде: наряд на платформе ждёт
  if(player.car||sameLevel(p,player))return false;
  const ps=metroStOf(player),cs=metroStOf(p);
  if(cs>=0){const S=METRO_GEO.stations[cs],lv=p.lv;   // коп в метро, игрок не на его уровне
    if(ps===cs&&lv.metroEsc&&lv.dir>0&&player.z>p.z)return copStep(p,lv.b[0],lv.b[1],1.6,k),true;   // наверх — по эскалатору вверх
    if(ps===cs&&!(player.z<p.z))return false;
    if(lv.metroEsc)return copStep(p,lv.a[0],lv.a[1],1.6,k),true;                                     // вниз — к крыше вестибюля, там на улицу
    const q=metroLocal(p.x,p.y),u=q?q.s-S.s:0,es=S.ents.filter(e=>e.down);if(!es.length)return false;
    const e=es.reduce((a,b)=>Math.abs(b.ut-u)<Math.abs(a.ut-u)?b:a),r=e.down;   // к верху ближнего эскалатора вниз
    copStep(p,r.b[0]-r.ux*1.2*P,r.b[1]-r.uy*1.2*P,1.6,k);return true;}
  if(ps<0||p.z>0)return false;   // игрок наверху, коп на улице — к дверям вестибюля той станции
  const S=METRO_GEO.stations[ps];if(!S.doors.length)return false;
  const d=S.doors.reduce((a,b)=>Math.hypot(b.dx-p.x,b.dy-p.y)<Math.hypot(a.dx-p.x,a.dy-p.y)?b:a);
  if(Math.hypot(d.dx-p.x,d.dy-p.y)>1.5*P&&!p.metroDoor)copStep(p,d.dx,d.dy,COP.speed,k);
  else{p.metroDoor=true;copStep(p,d.x-d.nx*1.2*P,d.y-d.ny*1.2*P,COP.speed,k);}   // в проём — metroDoorsTick поставит на эскалатор
  return true;}
// конец пасхалки: игрок — у входа конечной станции, и его утаскивает в ад (hell.js): оттуда выход — портал после босса (возврат сюда же) или смерть (больница)
function metroDie(P){const S=METRO_GEO.stations[P.term],e=S.doors[0]||S.ents.find(q=>q.pav).pav;METRO_P=null;player.x=e.dx;player.y=e.dy;lvReset(player);
  if(solidCircle(player.x,player.y,7)){const q=sidewalkNear(player.x,player.y);player.x=q.x;player.y=q.y;}
  hellMiss();}   // пропустил конечную — не смерть, а ад (hell.js), а во второй раз — шутка и звёзды; умрёшь в аду — очнёшься в больнице как обычно
// крик скримера: рваный хор пил вниз по тону с вибрато, шипение, перегруз — синтез, без файлов
// вместо вопля — вежливый аккорд Cmaj7, ноты по очереди: C–E–G–B (до, ми, соль, си пятой октавы), каждая звенит и тянется до конца приветствия
function sfxWelcomeChord(){try{audio();const now=AC.currentTime,end=METRO.ride.welcome,step=.5,out=AC.createGain();
  out.gain.value=.3;out.connect(AC.destination);
  [523.25,659.25,783.99,987.77].forEach((f,i)=>{const t0=now+.2+i*step,tail=Math.max(1,end-.2-i*step);
    for(const[type,mul,vol]of[['sine',1,.5],['triangle',2,.12]]){const o=AC.createOscillator(),g=AC.createGain();o.type=type;o.frequency.value=f*mul;
      g.gain.setValueAtTime(.0001,t0);g.gain.exponentialRampToValueAtTime(vol,t0+.02);g.gain.exponentialRampToValueAtTime(.0001,t0+tail);
      o.connect(g);g.connect(out);o.start(t0);o.stop(t0+tail+.05);}});}catch(_){}}
function sfxScream(){try{audio();engBus();const now=AC.currentTime,dur=METRO.ride.scream,out=AC.createGain(),ws=AC.createWaveShaper(),n=1024,c=new Float32Array(n);
  for(let i=0;i<n;i++){const x=i/(n-1)*2-1;c[i]=Math.tanh(x*6);}ws.curve=c;ws.connect(out);out.connect(AC.destination);
  out.gain.setValueAtTime(.0001,now);out.gain.exponentialRampToValueAtTime(.55,now+.015);out.gain.setValueAtTime(.55,now+dur*.7);out.gain.exponentialRampToValueAtTime(.0001,now+dur);
  for(const f of[392,466,554,830]){const o=AC.createOscillator(),l=AC.createOscillator(),lg=AC.createGain(),g=AC.createGain();o.type='sawtooth';
    o.frequency.setValueAtTime(f*1.5,now);o.frequency.exponentialRampToValueAtTime(f*.6,now+dur);l.frequency.value=17+f/100;lg.gain.value=f*.06;g.gain.value=.22;
    l.connect(lg);lg.connect(o.frequency);o.connect(g);g.connect(ws);o.start(now);l.start(now);o.stop(now+dur+.05);l.stop(now+dur+.05);}
  noiseHit(now,dur,'bandpass',2600,700,.7,.5,ws,true);}catch(_){}}
// поверх всего: череп на весь экран, мигает чёрное/красное, трясётся, рябит (зовётся в конце draw)
// вместо скримера для победителя ада: тёмный зал, скелет в смокинге с бабочкой кланяется, под ним «Добро пожаловать»
function drawMetroWelcome(u){ctx.setTransform(DPR,0,0,DPR,0,0);
  const a=Math.min(1,u/.6),g=ctx.createRadialGradient(VW/2,VH*.5,0,VW/2,VH*.5,Math.max(VW,VH)*.7);g.addColorStop(0,'#3a1208');g.addColorStop(1,'#050101');
  ctx.fillStyle=g;ctx.fillRect(0,0,VW,VH);
  const s=VH*.55/40;ctx.save();ctx.globalAlpha=a;ctx.translate(VW/2,VH*.56);ctx.scale(s,s);ctx.translate(0,Math.sin(u*2)*1);
  dialogDrawSkull({x:0,y:0,gest:u>.8&&u<2.2?1:0});ctx.restore();
  ctx.globalAlpha=Math.min(1,Math.max(0,(u-.7)/.6));ctx.textAlign='center';ctx.font='900 '+Math.round(Math.min(VW*.07,VH*.09))+'px system-ui';
  outlined(t('hell.welcome'),VW/2,VH*.9,'#f2e6c4',5);ctx.globalAlpha=1;}
function drawMetroScream(){const P=METRO_P;if(!P||!P.scream)return;const u=P.scream,rnd=Math.random;
  if(P.welcome){drawMetroWelcome(u);return;}
  ctx.setTransform(DPR,0,0,DPR,0,0);ctx.fillStyle=(u*14|0)%2?'#000':'#2a0000';ctx.fillRect(0,0,VW,VH);
  const R=Math.min(VW,VH)*.46*(.55+.6*Math.min(1,u/.18)),x=VW/2+(rnd()-.5)*R*.16,y=VH/2+(rnd()-.5)*R*.16;
  drawSkull(x,y,R,u);
  const v=ctx.createRadialGradient(VW/2,VH/2,Math.min(VW,VH)*.3,VW/2,VH/2,Math.max(VW,VH)*.75);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(90,0,0,.85)');
  ctx.fillStyle=v;ctx.fillRect(0,0,VW,VH);                                                          // красная виньетка
  ctx.fillStyle='rgba(255,255,255,.07)';for(let i=0;i<14;i++)ctx.fillRect(0,rnd()*VH,VW,1+rnd()*3);}   // рябь
// череп скримера (и края мира, edge.js) с центром x, y и «радиусом» R; u — сколько секунд он на экране: мигание глаз, кровь из глазниц
function drawSkull(x,y,R,u){const rnd=Math.random;
  ctx.save();ctx.translate(x,y);ctx.rotate((rnd()-.5)*.08);ctx.scale(1+(rnd()-.5)*.06,1+(rnd()-.5)*.06);
  const bone=ctx.createRadialGradient(0,-R*.45,R*.05,0,0,R*1.15);bone.addColorStop(0,'#f6efdc');bone.addColorStop(.6,'#c9bb98');bone.addColorStop(1,'#6d5f45');
  ctx.fillStyle=bone;ctx.beginPath();                                                              // свод, скулы, узкая вытянутая челюсть
  ctx.moveTo(-R*.62,R*.05);ctx.bezierCurveTo(-R*.95,-R*.55,-R*.5,-R*1.02,0,-R*1.02);ctx.bezierCurveTo(R*.5,-R*1.02,R*.95,-R*.55,R*.62,R*.05);
  ctx.lineTo(R*.5,R*.32);ctx.lineTo(R*.4,R*.9);ctx.quadraticCurveTo(0,R*1.08,-R*.4,R*.9);ctx.lineTo(-R*.5,R*.32);ctx.closePath();ctx.fill();
  ctx.fillStyle='rgba(40,25,10,.55)';for(const sx of[-1,1]){ctx.beginPath();ctx.ellipse(sx*R*.55,R*.3,R*.13,R*.22,sx*.4,0,7);ctx.fill();}   // впалые скулы
  ctx.fillStyle='#000';for(const sx of[-1,1]){ctx.beginPath();                                     // злые угловатые глазницы
    ctx.moveTo(sx*R*.08,-R*.2);ctx.lineTo(sx*R*.55,-R*.32);ctx.quadraticCurveTo(sx*R*.62,R*.05,sx*R*.38,R*.16);ctx.quadraticCurveTo(sx*R*.1,R*.14,sx*R*.08,-R*.2);ctx.fill();}
  const glow=.75+.25*Math.sin(u*40);ctx.shadowColor='#ff0000';ctx.shadowBlur=R*.35;ctx.fillStyle=`rgba(255,${30+rnd()*40|0},20,${glow})`;
  for(const sx of[-1,1]){ctx.beginPath();ctx.arc(sx*R*.33,-R*.02,R*.06,0,7);ctx.fill();}ctx.shadowBlur=0;
  ctx.fillStyle='#7a0000';for(const sx of[-1,1])for(let d=0;d<2;d++){const dx=sx*R*(.22+d*.16),len=R*(.25+.35*Math.min(1,u/.8))*(1-d*.4);   // кровь из глазниц
    ctx.beginPath();ctx.moveTo(dx-R*.025,R*.12);ctx.lineTo(dx-R*.012,R*.12+len);ctx.arc(dx,R*.12+len,R*.022,PI,0,true);ctx.lineTo(dx+R*.025,R*.12);ctx.fill();}
  ctx.fillStyle='#000';ctx.beginPath();ctx.moveTo(0,R*.18);ctx.lineTo(-R*.09,R*.42);ctx.lineTo(0,R*.38);ctx.lineTo(R*.09,R*.42);ctx.closePath();ctx.fill();   // нос
  ctx.fillStyle='#0d0603';ctx.beginPath();ctx.moveTo(-R*.4,R*.52);ctx.quadraticCurveTo(0,R*.45,R*.4,R*.52);ctx.lineTo(R*.32,R*.86);ctx.quadraticCurveTo(0,R*.98,-R*.32,R*.86);ctx.closePath();ctx.fill();   // распахнутая пасть
  ctx.fillStyle='#e9dfc4';const T=[.9,.7,1,.0,.8,1,.6,.95];                                         // кривые зубы, одного нет
  for(let i=0;i<8;i++){const w=R*.8/8,tx=-R*.4+i*w;if(T[i])ctx.fillRect(tx+w*.12,R*.5,w*.76,R*.13*T[i]);if(T[7-i])ctx.fillRect(tx+w*.12,R*.84-R*.11*T[7-i],w*.76,R*.11*T[7-i]);}
  ctx.strokeStyle='rgba(30,18,8,.8)';ctx.lineWidth=R*.018;ctx.beginPath();ctx.moveTo(-R*.12,-R*1.0);ctx.lineTo(-R*.02,-R*.7);ctx.lineTo(-R*.2,-R*.5);ctx.lineTo(-R*.1,-R*.3);
  ctx.moveTo(R*.4,-R*.9);ctx.lineTo(R*.28,-R*.6);ctx.lineTo(R*.36,-R*.45);ctx.stroke();ctx.restore();}
// подсказка внизу экрана (ключ hints.*) или ''
function metroHint(){if(!MLINE||state!=='play')return'';const c=isCoarse()?'_touch':'_keys';
  if(METRO_P)return METRO_P.mode==='ride'?'metro_ride'+c:'';
  if(player.car)return'';const d=metroDeck(),tb=d&&metroBoardable(d.st);
  if(d)return(tb?metroDepot(tb)?'metro_depot':'metro_board':METRO_GEO.stations[d.st].vs.length?'metro_platform':'metro_wait')+c;   // на платформе
  if(player.lv)return'';if(metroEntranceNear(player.x,player.y)||metroDoorNear(player.x,player.y,METRO.ride.enter*1.6))return'metro_enter'+c;
  return'';}
// табло вверху экрана: в поезде — следующая станция; на платформе — куда идёт стоящий поезд
function drawMetroHud(){
  if(metroFlash>0){ctx.fillStyle=`rgba(0,0,0,${Math.min(1,metroFlash*1.4)})`;ctx.fillRect(0,0,VW,VH);metroFlash=Math.max(0,metroFlash-dt*2.2);}
  if(state!=='play')return;const P=METRO_P,d=metroDeck();let txt='';if(!P&&!d)return;
  if(P&&P.doom){const a=Math.min(.94,P.doom/METRO.ride.ghost*.94)*(P.doom>METRO.ride.ghost*.35&&Math.random()<.25?.55:1);   // свет мигает и гаснет
    ctx.fillStyle=`rgba(0,0,0,${a})`;ctx.fillRect(0,0,VW,VH);return;}
  if(P){const tr=P.tr,cur=tr.stops[tr.k-1],nx=tr.stops.slice(tr.k).find(o=>o.dwell);
    txt=tr.wait>0&&cur&&cur.dwell?t('metro.at',{st:t('metro.'+MLINE.st[cur.st].id)}):nx?t('metro.next',{st:t('metro.'+MLINE.st[nx.st].id)}):'';}
  else{const tr=metroBoardable(d.st);txt=tr?t('metro.train_to',{st:t('metro.'+metroDest(tr))}):t('metro.'+MLINE.st[d.st].id);}
  if(!txt)return;
  ctx.font='900 18px system-ui';const w=ctx.measureText(txt).width+56,x=VW/2-w/2,y=64;
  ctx.fillStyle='rgba(16,22,30,.82)';rr(x,y,w,34,9);ctx.fill();ctx.fillStyle=MLINE.color;ctx.fillRect(x+8,y+30,w-16,3);
  ctx.fillStyle='#d9232e';ctx.beginPath();ctx.arc(x+20,y+17,10,0,7);ctx.fill();
  ctx.fillStyle='#fff';ctx.font='900 12px system-ui';ctx.textAlign='center';ctx.fillText('M',x+20,y+21.5);
  ctx.font='900 18px system-ui';ctx.textAlign='left';ctx.fillText(txt,x+38,y+24);ctx.textAlign='center';}

// поезда уже ходят, когда игрок впервые видит линию: прогоняем расписание вперёд
if(MLINE){for(let i=0;i<1500*4;i++)updateMetro(.25);metroFade=1;}

// ---------- РИСОВАНИЕ ----------
// Вид — как у лёгкого метро в Бутове: бетонный пролёт на одиночных колоннах (у станций — на парных), бортики и кабельные лотки,
// два пути на щебне с контактным рельсом снаружи; у станции пути расходятся вокруг островной платформы из гранитных плит
// с жёлтой тактильной полосой у края, скамейками и светлым сводчатым навесом. Эскалаторы — в застеклённой галерее,
// которая выходит из крыши вестибюля. Поезд — сочленённый, светлый, с тёмной лентой окон и полосой цвета линии.
// Прозрачность (игрок под эстакадой): всё, что выше земли, рисуется в отдельный слой и кладётся на кадр одной альфой —
// иначе полупрозрачные слои (пролёт, щебень, шпалы, рельсы) складывались бы почти в непрозрачный.
let METRO_LAYER=null;
function metroLayer(a,fn){if(a>.985){fn();return;}
  const W=Math.ceil(cv.width/2),H=Math.ceil(cv.height/2);   // вполовину разрешения: слой всё равно полупрозрачный, а рисовать вчетверо дешевле
  let C=METRO_LAYER;if(!C||C.width!==W||C.height!==H){C=METRO_LAYER=document.createElement('canvas');C.width=W;C.height=H;C.g=C.getContext('2d');}
  const g=C.g,main=ctx,m=main.getTransform();g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,W,H);g.setTransform(m.a/2,m.b/2,m.c/2,m.d/2,m.e/2,m.f/2);
  g.globalAlpha=1;g.setLineDash([]);g.lineCap='butt';g.lineJoin='round';
  ctx=g;try{fn();}finally{ctx=main;}
  ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=a;ctx.imageSmoothingEnabled=true;ctx.drawImage(C,0,0,cv.width,cv.height);ctx.restore();}
function metroVis(L,Rr,Tp,B){const m=900;return METRO_GEO.chunks.filter(c=>c.x1>L-m&&c.x0<Rr+m&&c.y1>Tp-m&&c.y0<B+m);}
function metroStVis(L,Rr,Tp,B){const m=2400;return METRO_GEO.stations.filter(S=>S.x>L-m&&S.x<Rr+m&&S.y>Tp-m&&S.y<B+m);}
// колонны опоры: [x, y] на земле
const metroCols=([x,y,a,cols])=>{const ca=Math.cos(a),sa=Math.sin(a);return cols.map(o=>[x-sa*o,y+ca*o]);};
// тень эстакады на земле под машинами и людьми — ночью и в сумерки (днём её рисует солнце: metroSunShadow в общем слое теней)
function drawMetroShadow(L,Rr,Tp,B){if(!MLINE||SUN.k>=1)return;const C=metroVis(L,Rr,Tp,B);if(!C.length)return;
  const off=METRO.h*PXM*.45;
  ctx.save();ctx.translate(SUN.dx*off,SUN.dy*off);ctx.globalAlpha=.22*(1-SUN.k);ctx.fillStyle='#000';
  for(const c of C)ctx.fill(c.deck);ctx.restore();}
// солнечная тень эстакады и опор — в слой теней g (render/light.js › drawSunShadows), цвет уже задан
function metroSunShadow(g,L,Rr,Tp,B){if(!MLINE)return;const C=metroVis(L,Rr,Tp,B);if(!C.length)return;
  const H=METRO.h*PXM,ox=SUN.x*H,oy=SUN.y*H;
  g.lineCap='round';g.lineWidth=METRO.pillarW;g.beginPath();
  for(const c of C)for(const pl of c.pil)for(const[px,py]of metroCols(pl)){g.moveTo(px,py);g.lineTo(px+ox,py+oy);}
  g.stroke();g.lineCap='butt';
  g.save();g.translate(ox,oy);for(const c of C)g.fill(c.deck);g.restore();}
function drawMetro(L,Rr,Tp,B){if(!MLINE)return;const C=metroVis(L,Rr,Tp,B),SS=metroStVis(L,Rr,Tp,B);
  const TV=trains.filter(tr=>{const p=metroAt(tr.s-tr.dir*MLINE.trainL/2,0);return p[0]>L-1500&&p[0]<Rr+1500&&p[1]>Tp-1500&&p[1]<B+1500;});
  if(!C.length&&!SS.length&&!TV.length)return;
  const M=METRO,G=METRO_GEO,h=M.h,P=DATA_PXM;
  for(const S of SS){for(const d of S.doors)drawMetroDoor(d);for(const e of S.ents)if(e.pav)drawMetroEntrance(e.pav);   // входы с улицы — под эстакадой
    for(const v of S.vs){const b=v.b,k=.075*b.hgt;metroBadge(b.cx+(b.cx-cam.x)*k,b.cy+(b.cy-cam.y)*k,2*P);}}             // «М» на крыше вестибюля
  // опоры: колонна от земли до ригеля под пролётом — тёмный край и светлая середина, как у круглого бетонного столба
  ctx.lineCap='round';
  for(const c of C)for(const pl of c.pil){const cols=metroCols(pl);
    ctx.fillStyle='#5d6166';for(const[x,y]of cols){ctx.beginPath();ctx.arc(x,y,M.pillarW*.85,0,7);ctx.fill();}   // фундамент
    for(const[col,wk]of[['#6e7378',1],['#9a9fa4',.55]]){ctx.strokeStyle=col;ctx.lineWidth=M.pillarW*wk;ctx.beginPath();
      for(const[x,y]of cols){const[ux,uy]=liftPt(x,y,h-1.4);ctx.moveTo(x,y);ctx.lineTo(ux,uy);}ctx.stroke();}
    if(cols.length>1){const[a,b]=cols.map(([x,y])=>liftPt(x,y,h-1.4));ctx.strokeStyle='#73787d';ctx.lineWidth=M.pillarW*.9;ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke();}}   // ригель
  ctx.lineCap='butt';
  // всё, что выше земли, — одним слоем (прозрачным, когда игрок под эстакадой)
  const ES=[];for(const S of SS)for(const e of S.ents)if(e.up)ES.push([S,e]);
  metroLayer(metroFade,()=>{ctx.lineJoin='round';
    liftCtx(h-1.3,()=>{ctx.fillStyle='#53575c';for(const c of C)ctx.fill(c.deck);});   // бок пролёта
    liftCtx(h,()=>{
      ctx.fillStyle='#989ca0';for(const c of C)ctx.fill(c.deck);                                                            // плита пролёта
      ctx.strokeStyle='#787c81';ctx.lineWidth=.5*P;for(const c of C)ctx.stroke(c.tray);                                    // кабельные лотки
      ctx.strokeStyle='#c8cbce';ctx.lineWidth=.42*P;for(const c of C)ctx.stroke(c.edge);                                  // бортики
      ctx.strokeStyle='rgba(40,44,48,.55)';ctx.lineWidth=.08*P;for(const c of C)ctx.stroke(c.edge);
      for(const S of SS)drawMetroPlatform(S);
      ctx.strokeStyle='#6d675f';ctx.lineWidth=2.9*P;for(const c of C)for(const p of c.tr)ctx.stroke(p);ctx.stroke(G.xo);   // щебень
      ctx.strokeStyle='rgba(255,255,255,.07)';ctx.lineWidth=2.1*P;ctx.setLineDash([.18*P,.33*P]);for(const c of C)for(const p of c.tr)ctx.stroke(p);   // крупный камень
      ctx.setLineDash([.3*P,.4*P]);ctx.strokeStyle='#8a837a';ctx.lineWidth=2.5*P;                                        // бетонные шпалы
      for(const c of C)for(const p of c.tr)ctx.stroke(p);ctx.stroke(G.xo);ctx.setLineDash([]);
      ctx.strokeStyle='#4a4e53';ctx.lineWidth=.3*P;for(const c of C)ctx.stroke(c.rails);ctx.stroke(G.xr);                // рельсы: подошва…
      ctx.strokeStyle='#dfe4e8';ctx.lineWidth=.12*P;for(const c of C)ctx.stroke(c.rails);ctx.stroke(G.xr);                // …и блестящая головка
      ctx.strokeStyle='#3c4044';ctx.lineWidth=.38*P;for(const c of C)ctx.stroke(c.third);                                 // контактный рельс под коробом
      ctx.strokeStyle='#c9a845';ctx.lineWidth=.22*P;for(const c of C)ctx.stroke(c.third);
      {const[ex,ey,tx,ty]=metroAt(MLINE.len,0);                                                                            // упоры в конце тупиков
        for(const sg of[-1,1]){const he=MLINE.HT[MLINE.N-1],x=ex-ty*sg*he,y=ey+tx*sg*he;ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(ty,tx));
          ctx.fillStyle='#3a3f44';ctx.fillRect(-.7*P,-1.5*P,1.4*P,3*P);ctx.fillStyle='#d23a2e';ctx.fillRect(-.5*P,-1.4*P,1*P,2.8*P);
          ctx.fillStyle='#f2f2f2';for(let k=-1;k<=1;k+=2)ctx.fillRect(-.5*P,k*.7*P-.2*P,1*P,.4*P);ctx.restore();}}
      for(const tr of TV)drawTrainShadow(tr);
    });
    liftCtx(h+3.4,()=>{for(const tr of TV)drawTrain(tr);});
    // эскалаторы: лента в галерее от крыши вестибюля до платформы, на ней люди, сверху — стеклянный свод галереи
    for(const[S,e]of ES)drawMetroEscalator(S,e);
    for(const o of METRO_NPC)if(o.z>0&&o.z<h-.01&&SS.some(S=>S.idx===o.st))liftCtx(o.z+.3,()=>drawPed(o,o.shirt,o.skin));   // едущие на эскалаторах
    drawLevelPeds(.01,h-.01);                                                                                                // игрок и все, кто на эскалаторах (world/levels.js)
    for(const[S,e]of ES)drawMetroGallery(S,e);
    liftCtx(h+.5,()=>{for(const o of METRO_NPC)if(o.z>=h-.01&&SS.some(S=>S.idx===o.st))drawPed(o,o.shirt,o.skin);});   // люди на платформах
    drawLevelPeds(h-.01,h+3);                                                                                                // игрок и все, кто на платформе — под навесом
    for(const S of SS)drawMetroTech(S);                                                                                       // технические помещения в торцах платформ
    liftCtx(h+.2,()=>{for(const S of SS)for(const e of S.ents)if(e.pav)drawMetroHut(S,e,true);});   // будки (только у станций без вестибюля): стены…
    liftCtx(h+2.8,()=>{for(const S of SS)for(const e of S.ents)if(e.pav)drawMetroHut(S,e,false);}); // …и крыша
    liftCtx(h+M.canopyH,()=>{const pd=metroDeck();for(const S of SS)drawMetroCanopy(S,!!pd&&pd.st===S.idx);});});   // навесы
  ctx.globalAlpha=1;ctx.lineJoin='miter';
  metroNightLights(TV,SS);
}
// островная платформа: гранитные плиты, белая кромка и жёлтая тактильная полоса у краёв, скамейки по оси
function drawMetroPlatform(S){const P=DATA_PXM;
  ctx.fillStyle='#bdb9b1';ctx.fill(S.plat);
  ctx.strokeStyle='rgba(70,64,56,.16)';ctx.lineWidth=.07*P;ctx.stroke(S.tiles);
  ctx.strokeStyle='#d6ad2c';ctx.lineWidth=.5*P;ctx.stroke(S.tact);
  ctx.strokeStyle='rgba(120,90,10,.55)';ctx.setLineDash([.12*P,.14*P]);ctx.lineWidth=.42*P;ctx.stroke(S.tact);ctx.setLineDash([]);   // рифление
  ctx.strokeStyle='#f1f1ee';ctx.lineWidth=.2*P;ctx.stroke(S.edge);
  for(const[x,y,tx,ty]of S.benches){ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(ty,tx));
    ctx.fillStyle='rgba(0,0,0,.18)';ctx.fillRect(-1.05*P,-.36*P,2.3*P,.82*P);
    ctx.fillStyle='#59636c';ctx.fillRect(-1.1*P,-.42*P,2.2*P,.84*P);ctx.fillStyle='#b07a43';for(const sy of[-1,1])ctx.fillRect(-1*P,sy>0?.06*P:-.36*P,2*P,.3*P);   // доски сиденья
    ctx.fillStyle='#3d454c';ctx.fillRect(-1.1*P,-.05*P,2.2*P,.1*P);ctx.restore();}}
// техническое помещение в торце платформы: бетонная коробка на высоте настила, ширина — вся платформа, дверь и жалюзи — к платформе,
// на крыше вентиляция и полоса цвета линии
function drawMetroTech(S){if(!S.tech.length)return;const M=METRO,P=DATA_PXM,h=M.h,H=M.techH,w=METRO_GEO.pw,pt=(u,v,z)=>metroEscPt(S,u,v,z);
  for(const T of S.tech){const sg=T.u0<0?-1:1,ui=sg<0?T.u1:T.u0,uo=sg<0?T.u0:T.u1;   // ui — торец у платформы, uo — дальний
    const lo=[[T.u0,-w],[T.u1,-w],[T.u1,w],[T.u0,w]].map(([u,v])=>pt(u,v,h)),hi=[[T.u0,-w],[T.u1,-w],[T.u1,w],[T.u0,w]].map(([u,v])=>pt(u,v,h+H));
    ctx.fillStyle='#6d7479';ctx.beginPath();
    for(let i=0;i<4;i++){const j=(i+1)%4;ctx.moveTo(lo[i][0],lo[i][1]);ctx.lineTo(lo[j][0],lo[j][1]);ctx.lineTo(hi[j][0],hi[j][1]);ctx.lineTo(hi[i][0],hi[i][1]);ctx.closePath();}ctx.fill('nonzero');
    // торец к платформе: стальная дверь и жалюзи вентиляции
    const q=(u,v0,v1,z0,z1)=>{const A=pt(u,v0,z0),B=pt(u,v1,z0),C=pt(u,v1,z1),D=pt(u,v0,z1);ctx.beginPath();ctx.moveTo(A[0],A[1]);ctx.lineTo(B[0],B[1]);ctx.lineTo(C[0],C[1]);ctx.lineTo(D[0],D[1]);ctx.closePath();ctx.fill();};
    ctx.fillStyle='#8c949a';q(ui,-w,w,h,h+H);
    ctx.fillStyle='#3f4a53';q(ui,-.7*P,.7*P,h,h+2.2);ctx.fillStyle='#d9232e';q(ui,-.7*P,.7*P,h+2.3,h+2.45);
    ctx.fillStyle='#4a525a';for(const sv of[-1,1])for(let k=0;k<4;k++)q(ui,sv*(w*.45)-.9*P,sv*(w*.45)+.9*P,h+1.3+k*.28,h+1.45+k*.28);
    ctx.fillStyle=MLINE.color;q(ui,-w,w,h+H-.35,h+H-.1);
    // крыша
    ctx.fillStyle='#aeb4b9';ctx.beginPath();hi.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();ctx.fill();
    ctx.strokeStyle='#6d7479';ctx.lineWidth=.2*P;ctx.stroke();
    const um=(T.u0+T.u1)/2;ctx.fillStyle='#7c858c';for(const v of[-w*.5,w*.5]){const a=pt(um-1.1*P,v-.9*P,h+H),b=pt(um+1.1*P,v-.9*P,h+H),c=pt(um+1.1*P,v+.9*P,h+H),d=pt(um-1.1*P,v+.9*P,h+H);
      ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.lineTo(c[0],c[1]);ctx.lineTo(d[0],d[1]);ctx.closePath();ctx.fill();}   // вентиляторы
  }}
// навес: светлый свод из поликарбоната на стальных рёбрах, по краям — водостоки цвета линии; here — игрок на этой платформе
// (навес почти прозрачный, чтобы его было видно)
function drawMetroCanopy(S,here){const P=DATA_PXM,a0=ctx.globalAlpha;ctx.globalAlpha=a0*(here?.22:1);
  ctx.fillStyle='rgba(212,226,236,.86)';ctx.fill(S.canopy);for(const g of S.gal)ctx.fill(g);                          // свод и крыши галерей
  ctx.strokeStyle='rgba(84,98,112,.6)';ctx.lineWidth=.25*P;for(const g of S.gal)ctx.stroke(g);
  ctx.strokeStyle='rgba(120,140,160,.22)';ctx.lineWidth=METRO_GEO.cw*.55;ctx.stroke(S.shade);                          // к краям свод темнее
  ctx.strokeStyle='rgba(255,255,255,.55)';ctx.lineWidth=1.1*P;ctx.stroke(S.spine);                                    // блик по коньку
  ctx.strokeStyle='rgba(84,98,112,.85)';ctx.lineWidth=.22*P;ctx.stroke(S.ribs);ctx.lineWidth=.3*P;ctx.stroke(S.canopy);ctx.lineWidth=.35*P;ctx.stroke(S.spine);
  ctx.strokeStyle=MLINE.color;ctx.lineWidth=.6*P;ctx.stroke(S.stripe);
  drawMetroSign(S);ctx.globalAlpha=a0;}
// эскалатор: наклонная лента от крыши вестибюля (zE) до платформы; ступени бегут — вверх справа, вниз слева
function metroEscPt(S,u,v,z){const[x,y]=metroAt(S.s+u,v);return liftPt(x,y,z);}
function metroQuadZ(S,u0,u1,v0,v1,z0,z1){const A=metroEscPt(S,u0,v0,z0),B=metroEscPt(S,u1,v0,z1),C=metroEscPt(S,u1,v1,z1),D=metroEscPt(S,u0,v1,z0);
  ctx.beginPath();ctx.moveTo(A[0],A[1]);ctx.lineTo(B[0],B[1]);ctx.lineTo(C[0],C[1]);ctx.lineTo(D[0],D[1]);ctx.closePath();}
function drawMetroEscalator(S,e){const M=METRO,P=DATA_PXM,w=M.vest.escW/2,h=M.h,N=10,U=k=>e.uE+(e.ut-e.uE)*k,Z=k=>e.zE+(h-e.zE)*k;
  for(let i=0;i<N;i++){const k0=i/N,k1=(i+1)/N+.002;
    ctx.fillStyle='#3e464d';metroQuadZ(S,U(k0),U(k1),-w-.5*P,w+.5*P,Z(k0),Z(k1));ctx.fill();                          // короб
    ctx.fillStyle='#868f96';metroQuadZ(S,U(k0),U(k1),-w+.15*P,w-.15*P,Z(k0),Z(k1));ctx.fill();}                       // ступени
  const run=Math.abs(e.ut-e.uE),sp=.45*P,off=(time*M.vest.speed)%sp;ctx.strokeStyle='rgba(36,42,48,.8)';ctx.lineWidth=.1*P;ctx.beginPath();
  for(const lane of[1,-1])for(let q=0;q<run;q+=sp){const k=lane>0?(q+off)/run:(q+sp-off)/run;if(k>1)continue;
    const A=metroEscPt(S,U(k),lane>0?.15*P:-w+.15*P,Z(k)),B=metroEscPt(S,U(k),lane>0?w-.15*P:-.15*P,Z(k));ctx.moveTo(A[0],A[1]);ctx.lineTo(B[0],B[1]);}
  ctx.stroke();
  for(const[vv,col,lw]of[[-w,'#141414',.22],[w,'#141414',.22],[0,'#c3cbd1',.3]]){ctx.strokeStyle=col;ctx.lineWidth=lw*P;ctx.beginPath();   // поручни и разделитель
    for(let i=0;i<=N;i++){const q=metroEscPt(S,U(i/N),vv,Z(i/N)+.9);i?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]);}ctx.stroke();}}
// галерея эскалатора поверх людей: будка выхода на крыше вестибюля и стеклянный свод на рамах до платформы
function drawMetroGallery(S,e){const M=METRO,P=DATA_PXM,w=M.vest.escW/2+.6*P,h=M.h,N=8,U=k=>e.uE+(e.ut-e.uE)*k,Z=k=>e.zE+(h-e.zE)*k+2.6;
  for(let i=0;i<N;i++){metroQuadZ(S,U(i/N),U((i+1)/N)+e.d*.01,-w,w,Z(i/N),Z((i+1)/N));ctx.fillStyle='rgba(176,208,232,.26)';ctx.fill();}   // стекло
  ctx.strokeStyle='rgba(58,74,90,.85)';ctx.lineWidth=.22*P;ctx.beginPath();
  for(const vv of[-w,w,0]){for(let i=0;i<=N;i++){const q=metroEscPt(S,U(i/N),vv,Z(i/N));i?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]);}}   // продольные рамы
  for(let i=0;i<=N;i+=2){const A=metroEscPt(S,U(i/N),-w,Z(i/N)),B=metroEscPt(S,U(i/N),w,Z(i/N));ctx.moveTo(A[0],A[1]);ctx.lineTo(B[0],B[1]);}ctx.stroke();   // поперечные
  ctx.strokeStyle='rgba(255,255,255,.35)';ctx.lineWidth=.3*P;ctx.beginPath();for(let i=0;i<=N;i++){const q=metroEscPt(S,U(i/N),-w*.45,Z(i/N));i?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]);}ctx.stroke();   // блик
  // будка на крыше вестибюля, откуда выходит лента: стены (полосы от крыши дома) и крыша
  const zr=bldRoofZ(e.v.b),zt=e.zE+2.8,u0=e.uE-e.d*2.2*P,u1=e.uE+e.d*.5*P,hw=w+.2*P;
  const cr=[[u0,-hw],[u1,-hw],[u1,hw],[u0,hw]],lo=cr.map(([u,v])=>metroEscPt(S,u,v,zr)),hi=cr.map(([u,v])=>metroEscPt(S,u,v,zt));
  ctx.fillStyle='#5f6b76';ctx.beginPath();for(let i=0;i<4;i++){const j=(i+1)%4;ctx.moveTo(lo[i][0],lo[i][1]);ctx.lineTo(lo[j][0],lo[j][1]);ctx.lineTo(hi[j][0],hi[j][1]);ctx.lineTo(hi[i][0],hi[i][1]);ctx.closePath();}ctx.fill('nonzero');
  ctx.fillStyle='#b9c2ca';ctx.beginPath();hi.forEach((q,i)=>i?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]));ctx.closePath();ctx.fill();
  ctx.strokeStyle=MLINE.color;ctx.lineWidth=.3*P;ctx.stroke();
  const m=metroEscPt(S,(u0+u1)/2,0,zt);metroBadge(m[0],m[1],.8*P);}
// значок метро: красный круг с белой «М», r — радиус
function metroBadge(x,y,r){ctx.fillStyle='#d9232e';ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fill();ctx.fillStyle='#fff';ctx.font='900 '+Math.round(r*1.3)+'px system-ui';
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('M',x,y+r*.08);ctx.textBaseline='alphabetic';}
// наземный павильон входа: стены и крыша с псевдо-3D, как у домов; дверь — тёмный проём со стороны от эстакады, над ней «М»
function drawMetroEntrance(e){const[eL,eW]=METRO.ent,k=liftK(METRO.entH),ox=(e.x-cam.x)*k,oy=(e.y-cam.y)*k,ca=Math.cos(e.ang),sa=Math.sin(e.ang);
  const C=[[-eL/2,-eW/2],[eL/2,-eW/2],[eL/2,eW/2],[-eL/2,eW/2]].map(([u,v])=>[e.x+ca*u-sa*v,e.y+sa*u+ca*v]);
  ctx.fillStyle='rgba(0,0,0,.25)';ctx.beginPath();C.forEach((q,i)=>i?ctx.lineTo(q[0]+5,q[1]+6):ctx.moveTo(q[0]+5,q[1]+6));ctx.fill();   // тень
  ctx.fillStyle='#3e4b57';ctx.beginPath();
  for(let i=0;i<4;i++){const a=C[i],b=C[(i+1)%4];ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.lineTo(b[0]+ox,b[1]+oy);ctx.lineTo(a[0]+ox,a[1]+oy);ctx.closePath();}ctx.fill('nonzero');   // стены (стекло в раме)
  ctx.save();ctx.translate(e.x+ox,e.y+oy);ctx.rotate(e.ang);const P=DATA_PXM,dv=Math.sign(e.nx*-sa+e.ny*ca)||1;   // dv — с какой стороны (по локальной y) дверь
  ctx.fillStyle='#dfe5ea';rr(-eL/2,-eW/2,eL,eW,.4*P);ctx.fill();ctx.strokeStyle='#7d8a96';ctx.lineWidth=.25*P;ctx.stroke();               // крыша
  ctx.fillStyle=MLINE.color;ctx.fillRect(-eL/2,-eW/2,eL,.35*P);ctx.fillRect(-eL/2,eW/2-.35*P,eL,.35*P);
  ctx.fillStyle='#1d252d';ctx.fillRect(-1*P,dv>0?eW/2-.1*P:-eW/2-.5*P,2*P,.6*P);                                                             // дверной проём
  ctx.fillStyle='rgba(255,255,255,.25)';ctx.fillRect(-eL/2+.5*P,-.15*P,eL-1*P,.3*P);                                                          // световой фонарь на крыше
  ctx.restore();metroBadge(e.x+ox,e.y+oy,1*P);}   // значок — без поворота, буквой вверх
// вход в стене вестибюля: гранитная площадка, тёмный проём со стеклянными дверями, пилоны цвета линии, «М» у входа
function drawMetroDoor(e){const P=DATA_PXM,[dW]=METRO.door,tx=-e.ny,ty=e.nx;   // t — вдоль стены
  const quad=(a0,a1,b0,b1)=>{ctx.beginPath();for(const[u,v]of[[a0,b0],[a1,b0],[a1,b1],[a0,b1]])ctx.lineTo(e.x+tx*u+e.nx*v,e.y+ty*u+e.ny*v);ctx.closePath();ctx.fill();};
  ctx.fillStyle='#9aa1a6';quad(-dW/2-.8*P,dW/2+.8*P,0,2.4*P);                                    // гранитная площадка перед входом
  ctx.fillStyle='rgba(0,0,0,.12)';for(let k=1;k<4;k++)quad(-dW/2-.8*P,dW/2+.8*P,k*.6*P-.04*P,k*.6*P+.04*P);   // швы плит
  ctx.fillStyle='#1c242c';quad(-dW/2,dW/2,-.9*P,0);                                              // тёмный проём
  ctx.fillStyle='rgba(150,200,235,.75)';for(let k=0;k<4;k++)quad(-dW/2+k*dW/4+.15*P,-dW/2+(k+1)*dW/4-.15*P,-.22*P,0);   // стеклянные двери
  ctx.fillStyle=MLINE.color;quad(-dW/2-.8*P,-dW/2-.2*P,-.6*P,.4*P);quad(dW/2+.2*P,dW/2+.8*P,-.6*P,.4*P);   // пилоны цвета линии
  metroBadge(e.x+tx*(dW/2+1.7*P)+e.nx*1*P,e.y+ty*(dW/2+1.7*P)+e.ny*1*P,.85*P);}   // «М» у входа
// будка лестницы на конце платформы; low — стены (рисуется ниже), иначе крыша. Открытая сторона — к середине платформы
function drawMetroHut(S,e,low){const[hL,hW]=METRO.hut,P=DATA_PXM,[x,y,tx,ty]=metroAt(S.s+e.hu,0);
  ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(ty,tx));
  if(low){ctx.fillStyle='#4a5866';ctx.fillRect(-hL/2,-hW/2,hL,hW);ctx.restore();return;}
  ctx.fillStyle='#e9eef2';rr(-hL/2,-hW/2,hL,hW,.3*P);ctx.fill();ctx.strokeStyle='#6c7a87';ctx.lineWidth=.2*P;ctx.stroke();
  const open=-e.sg*hL/2;ctx.fillStyle='#26303a';ctx.fillRect(open-(e.sg>0?0:.5*P),-hW/2+.4*P,.5*P,hW-.8*P);                                  // проём к платформе
  ctx.strokeStyle='rgba(60,70,80,.55)';ctx.lineWidth=.15*P;for(let i=1;i<5;i++){const u=open+e.sg*i*.7*P;ctx.beginPath();ctx.moveTo(u,-hW/2+.5*P);ctx.lineTo(u,hW/2-.5*P);ctx.stroke();}   // ступени вниз
  ctx.fillStyle=MLINE.color;ctx.fillRect(-hL/2,-hW/2,hL,.25*P);ctx.restore();
  const[bx,by]=metroAt(S.s+e.hu+e.sg*hL/4,0);metroBadge(bx,by,.7*P);}
// табличка над станцией: красная «М» и название — вдоль пути, буквами вверх
function drawMetroSign(S){const flip=Math.cos(S.ang)<0,a=S.ang+(flip?PI:0),name=t('metro.'+S.id),P=DATA_PXM;
  const[x,y]=metroAt(S.s,0);ctx.save();ctx.translate(x,y);ctx.rotate(a);
  ctx.font='800 '+Math.round(1.5*P)+'px system-ui';const tw=ctx.measureText(name).width,bw=tw+4.2*P,bh=2.4*P;
  ctx.fillStyle='rgba(0,0,0,.2)';rr(-bw/2+.3*P,-bh/2+.4*P,bw,bh,.5*P);ctx.fill();
  ctx.fillStyle='#f6f7f8';ctx.strokeStyle='#26313c';ctx.lineWidth=.25*P;rr(-bw/2,-bh/2,bw,bh,.5*P);ctx.fill();ctx.stroke();
  ctx.fillStyle=MLINE.color;ctx.fillRect(-bw/2+.5*P,bh/2-.55*P,bw-1*P,.25*P);
  const mx=-bw/2+1.5*P;ctx.fillStyle='#d9232e';ctx.beginPath();ctx.arc(mx,-.1*P,.95*P,0,7);ctx.fill();
  ctx.fillStyle='#fff';ctx.font='900 '+Math.round(1.25*P)+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('M',mx,-.02*P);
  ctx.fillStyle='#1d2630';ctx.font='800 '+Math.round(1.5*P)+'px system-ui';ctx.textAlign='left';ctx.fillText(name,mx+1.4*P,-.05*P);
  ctx.textBaseline='alphabetic';ctx.restore();}
// секции поезда: [центр x, y, угол, длина] от головы к хвосту
function trainSecs(tr){const M=METRO,L=MLINE,out=[];
  for(let i=0;i<M.secs;i++){const sf=tr.s-tr.dir*i*(M.secL+L.gap),sb=sf-tr.dir*M.secL,
      f=metroAt(sf,metroSide(tr.dir,sf)*metroHt(sf)),b=metroAt(sb,metroSide(tr.dir,sb)*metroHt(sb));
    out.push([(f[0]+b[0])/2,(f[1]+b[1])/2,Math.atan2(f[1]-b[1],f[0]-b[0]),M.secL]);}
  return out;}
function drawTrainShadow(tr){const w=METRO.trainW,d=(1+Math.min(SUN.len,1.5)*SUN.k)*1.3*DATA_PXM;ctx.fillStyle='rgba(0,0,0,.25)';   // тень поезда на пути — по солнцу
  for(const[x,y,a,l]of trainSecs(tr)){ctx.save();ctx.translate(x+SUN.dx*d,y+SUN.dy*d);ctx.rotate(a);ctx.fillRect(-l/2,-w/2,l,w);ctx.restore();}}
// поезд сверху: кузов светлый со скруглёнными бортами (тень к краям), по бортам — лента окон и полоса цвета линии, двери
// (со стороны платформы — слева по ходу — открываются светлыми проёмами), крыша с коньком, кондиционерами и ящиками
// оборудования; у головы и хвоста — кабина: обтекаемая маска, лобовое стекло с бликом, фары или красные огни
function drawTrain(tr){const M=METRO,C=M.col,w=M.trainW,P=DATA_PXM,S=trainSecs(tr),n=S.length,night=NIGHT>.15;
  ctx.lineCap='butt';ctx.strokeStyle='#2b2f33';ctx.lineWidth=w*.82;ctx.beginPath();   // гармошки между секциями
  for(let i=0;i+1<n;i++){const a=S[i],b=S[i+1],ca=Math.cos(a[2]),sa=Math.sin(a[2]),cb=Math.cos(b[2]),sb=Math.sin(b[2]);
    ctx.moveTo(a[0]-ca*a[3]/2,a[1]-sa*a[3]/2);ctx.lineTo(b[0]+cb*b[3]/2,b[1]+sb*b[3]/2);}ctx.stroke();
  ctx.strokeStyle='rgba(255,255,255,.12)';ctx.lineWidth=w*.6;ctx.setLineDash([.12*P,.18*P]);ctx.stroke();ctx.setLineDash([]);
  const side=ctx.createLinearGradient(0,-w/2,0,w/2);side.addColorStop(0,shade(C.body,-.3));side.addColorStop(.16,C.body);side.addColorStop(.84,C.body);side.addColorStop(1,shade(C.body,-.3));
  const roofG=ctx.createLinearGradient(0,-w/2,0,w/2);roofG.addColorStop(0,shade(C.roof,-.12));roofG.addColorStop(.5,shade(C.roof,.18));roofG.addColorStop(1,shade(C.roof,-.12));
  for(let i=0;i<n;i++){const[x,y,a,l]=S[i],head=i===0,tail=i===n-1;
    ctx.save();ctx.translate(x,y);ctx.rotate(a);
    const fr=head?1.6*P:.5*P,bk=tail?1.6*P:.5*P;                                                                   // концы кабин скруглены сильнее
    ctx.fillStyle=side;ctx.beginPath();ctx.roundRect(-l/2,-w/2,l,w,[bk,fr,fr,bk]);ctx.fill();                        // кузов
    for(const sy of[-1,1]){const y0=sy<0?-w/2:w/2-.2*P;
      ctx.fillStyle=C.stripe;ctx.fillRect(-l/2+(tail?1.6*P:.4*P),y0,l-(head?1.6*P:.4*P)-(tail?1.6*P:.4*P),.2*P);   // полоса цвета линии по низу борта
      const wy=sy<0?-w/2+.24*P:w/2-.62*P,x0=-l/2+(tail?2.4*P:.9*P),x1=l/2-(head?2.4*P:.9*P);
      ctx.fillStyle=night?'#ffe3a0':C.win;ctx.fillRect(x0,wy,x1-x0,.38*P);                                              // лента окон
      if(!night){ctx.fillStyle='rgba(255,255,255,.22)';ctx.fillRect(x0,wy+(sy<0?0:.26*P),x1-x0,.1*P);}
      ctx.fillStyle=C.body;for(let k=1;k<6;k++)ctx.fillRect(x0+(x1-x0)*k/6-.1*P,wy,.2*P,.38*P);}                       // простенки
    for(let k=0;k<3;k++){const dx=-l/2+l*(k+.5)/3;                                                                   // двери: обе стороны — рамки, у платформы — открываются
      ctx.strokeStyle='rgba(40,48,56,.65)';ctx.lineWidth=.08*P;for(const sy of[-1,1])ctx.strokeRect(dx-.7*P,sy<0?-w/2:w/2-.66*P,1.4*P,.66*P);
      if(tr.doors>0){const g=.7*P*tr.doors;ctx.fillStyle=`rgba(255,228,140,${.9*tr.doors})`;ctx.fillRect(dx-g,-w/2-.12*P,g*2,.5*P);}}
    ctx.fillStyle=roofG;ctx.beginPath();ctx.roundRect(-l/2+(tail?2*P:.8*P),-w/2+.72*P,l-(head?2*P:.8*P)-(tail?2*P:.8*P),w-1.44*P,.5*P);ctx.fill();   // крыша
    ctx.strokeStyle='rgba(0,0,0,.14)';ctx.lineWidth=.07*P;ctx.beginPath();ctx.moveTo(-l/2+2.2*P,0);ctx.lineTo(l/2-2.2*P,0);ctx.stroke();   // конёк
    ctx.fillStyle='rgba(0,0,0,.16)';ctx.fillRect(-1.75*P,-.95*P,3.6*P,1.95*P);ctx.fillStyle='#9ba4ac';ctx.fillRect(-1.85*P,-.9*P,3.6*P,1.8*P);   // кондиционер
    ctx.fillStyle='#6d757d';for(let k=0;k<5;k++)ctx.fillRect(-1.6*P+k*.7*P,-.65*P,.42*P,1.3*P);
    ctx.fillStyle='#7f878f';for(const bx of[-l/2+3.3*P,l/2-3.3*P])if(!(bx>0&&head)&&!(bx<0&&tail))ctx.fillRect(bx-.9*P,-.55*P,1.8*P,1.1*P);   // ящики оборудования
    if(head||tail){const e=head?l/2:-l/2,d=head?1:-1;                                                                 // кабина
      ctx.fillStyle=C.front;ctx.beginPath();ctx.moveTo(e-d*2.3*P,-w/2+.35*P);ctx.quadraticCurveTo(e-d*.6*P,-w/2+.35*P,e-d*.2*P,-w/2+.95*P);
      ctx.lineTo(e-d*.2*P,w/2-.95*P);ctx.quadraticCurveTo(e-d*.6*P,w/2-.35*P,e-d*2.3*P,w/2-.35*P);ctx.closePath();ctx.fill();   // маска с лобовым стеклом
      ctx.fillStyle='rgba(160,200,235,.35)';ctx.beginPath();ctx.moveTo(e-d*2.1*P,-w/2+.55*P);ctx.lineTo(e-d*1.2*P,-w/2+.6*P);ctx.lineTo(e-d*1.6*P,w/2-.9*P);ctx.lineTo(e-d*2.1*P,w/2-.6*P);ctx.closePath();ctx.fill();   // блик
      ctx.fillStyle=C.stripe;ctx.fillRect(e-d*.42*P-.12*P,-w/2+1*P,.24*P,w-2*P);
      const lc=head?'#fff7d6':'#ff3b2a';ctx.fillStyle=lc;for(const sy of[-1,1]){ctx.beginPath();ctx.ellipse(e-d*.28*P,sy*(w/2-.62*P),.14*P,.26*P,0,0,7);ctx.fill();}}
    ctx.restore();}
}
// ночью: фары поездов, свет из окон, фонари под навесами
function metroNightLights(TV,SS){if(NIGHT<=0)return;const M=METRO,hh=M.h+2;
  for(const tr of TV){const S=trainSecs(tr),[x,y,a,l]=S[0],[fx,fy]=liftPt(x+Math.cos(a)*l/2,y+Math.sin(a)*l/2,hh);
    addLight(fx,fy,M.head.r,M.head.col,.9,a,M.head.spread);
    for(const[sx,sy]of S){const[ux,uy]=liftPt(sx,sy,hh);addLight(ux,uy,M.win.r,M.win.col,.55);}}
  for(const S of SS)for(const q of S.lamps){const[ux,uy]=liftPt(q[0],q[1],M.h+M.canopyH);addLight(ux,uy,M.plat.r,M.plat.col,.7);}
  for(const S of SS){for(const d of S.doors)addLight(d.dx,d.dy,M.plat.r*.8,M.plat.col,.8);   // свет у входов, в галереях эскалаторов и из будок
    for(const e of S.ents){if(e.pav)addLight(e.pav.dx,e.pav.dy,M.plat.r*.8,M.plat.col,.8);
      if(e.up){const[x,y]=metroAt(S.s+(e.uE+e.ut)/2,0),[ux,uy]=liftPt(x,y,(e.zE+M.h)/2+2);addLight(ux,uy,M.plat.r*.7,M.plat.col,.6);}
      else{const[x,y]=metroAt(S.s+e.hu,0),[ux,uy]=liftPt(x,y,M.h+2.8);addLight(ux,uy,M.plat.r*.6,M.plat.col,.6);}}}
}

// ---------- КАРТЫ ----------
// большая карта (M): линия поверх тайлов, станции кружками, названия — при приближении
function drawMetroBig(ox,oy,z){if(!MLINE)return;const L=MLINE,stp=Math.max(1,Math.round(6/(z*MDS)));
  ctx.beginPath();for(let i=0;i<L.N;i+=stp)i?ctx.lineTo(ox+L.X[i]*z,oy+L.Y[i]*z):ctx.moveTo(ox+L.X[i]*z,oy+L.Y[i]*z);ctx.lineTo(ox+L.X[L.N-1]*z,oy+L.Y[L.N-1]*z);
  ctx.lineJoin='round';ctx.lineCap='round';ctx.strokeStyle='rgba(0,0,0,.7)';ctx.lineWidth=6;ctx.stroke();ctx.strokeStyle=L.color;ctx.lineWidth=3.5;ctx.stroke();ctx.lineCap='butt';ctx.lineJoin='miter';
  const named=z*VW>VW*.012;ctx.font='700 12px system-ui';ctx.textAlign='left';
  for(const S of METRO_GEO.stations){const x=ox+S.x*z,y=oy+S.y*z;ctx.fillStyle='#fff';ctx.strokeStyle='#000';ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(x,y,5,0,7);ctx.fill();ctx.stroke();ctx.fillStyle=L.color;ctx.beginPath();ctx.arc(x,y,2.4,0,7);ctx.fill();
    if(named){ctx.fillStyle='#d9232e';ctx.beginPath();ctx.arc(x+14,y-12,7,0,7);ctx.fill();ctx.fillStyle='#fff';ctx.font='900 9px system-ui';ctx.textAlign='center';ctx.fillText('M',x+14,y-8.8);
      ctx.font='700 12px system-ui';ctx.textAlign='left';outlined(t('metro.'+S.id),x+24,y-8,'#e8f0ff',3);}}
  {const y=VH-(CM?62:54);ctx.strokeStyle='rgba(0,0,0,.7)';ctx.lineWidth=6;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(18,y);ctx.lineTo(44,y);ctx.stroke();   // легенда над масштабной линейкой
    ctx.strokeStyle=L.color;ctx.lineWidth=3.5;ctx.stroke();ctx.lineCap='butt';ctx.fillStyle='#d9232e';ctx.beginPath();ctx.arc(58,y,7,0,7);ctx.fill();
    ctx.fillStyle='#fff';ctx.font='900 9px system-ui';ctx.textAlign='center';ctx.fillText('M',58,y+3.2);
    ctx.font='bold 12px system-ui';ctx.textAlign='left';outlined(t('metro.'+'line_'+L.name),70,y+4,'#fff',3);}}
// миникарта: линия цветом линии (зовётся из renderRadar, g уже в мировых координатах, s — масштаб)
function drawMetroRadar(g,s){if(!MLINE)return;g.strokeStyle=MLINE.color;g.lineWidth=Math.max(MLINE.ht0*2+METRO.trainW+METRO.edge*2,2.2/s);g.lineJoin='round';
  for(const c of METRO_GEO.chunks)g.stroke(c.mid);g.fillStyle='#fff';for(const S of METRO_GEO.stations){g.beginPath();g.arc(S.x,S.y,3/s,0,7);g.fill();}}
if(MLINE)renderRadar(mmOrg.x,mmOrg.y);

// ---------- ЗВУК ----------
// Гул ближайших поездов (metro.json › sound), синтез WebAudio без файлов, как моторы машин (engine.js):
//  - грохот колёс — шум через фильтр низких частот: чем быстрее поезд, тем громче и выше;
//  - перестук на стыках: голова поезда проходит стык (каждые rail_joint_m) — по нему по очереди стучат все колёсные пары
//    (у каждой секции две тележки по две оси), отсюда знакомое «та-тах … та-тах»;
//  - вой тяговых двигателей — тон растёт со скоростью, громче при разгоне и торможении, на выбеге почти не слышен;
//  - стоящий поезд тихо гудит (вентиляция); громкость падает с расстоянием до ближайшей секции (с учётом высоты эстакады),
//    звук смещается влево/вправо. Голосов voices; голос держится за поездом, пока тот среди ближайших.
let METRO_BUS=null;const METRO_V=[];
function metroVoice(){const v={tr:null,ld:0};
  v.out=AC.createGain();v.out.gain.value=0;v.pan=AC.createStereoPanner?AC.createStereoPanner():AC.createGain();v.out.connect(v.pan);v.pan.connect(METRO_BUS);
  v.rum=AC.createBufferSource();v.rum.buffer=NOISE;v.rum.loop=true;v.lp=AC.createBiquadFilter();v.lp.type='lowpass';v.lp.Q.value=.7;
  v.rumG=AC.createGain();v.rumG.gain.value=0;v.rum.connect(v.lp);v.lp.connect(v.rumG);v.rumG.connect(v.out);v.rum.start(0,Math.random());
  v.osc=AC.createOscillator();v.osc.type='sawtooth';v.bp=AC.createBiquadFilter();v.bp.type='bandpass';v.bp.Q.value=6;
  v.oscG=AC.createGain();v.oscG.gain.value=0;v.osc.connect(v.bp);v.bp.connect(v.oscG);v.oscG.connect(v.out);v.osc.start();
  return v;}
// оси колёсных пар: расстояние от головы поезда (px), по порядку
const metroAxles=()=>{const M=METRO,P=DATA_PXM,a=[];for(let i=0;i<M.secs;i++){const f=i*(M.secL+MLINE.gap);for(const b of[2.2*P,M.secL-2.2*P])a.push(f+b-1.1*P,f+b+1.1*P);}return a;};
// расстояние от игрока до ближайшей секции поезда; высота эстакады — третьей координатой
function metroHear(tr){const h=METRO.h*DATA_PXM;let bd=1e18,bx=0;
  for(const[x,y]of trainSecs(tr)){const d=Math.hypot(x-player.x,y-player.y,h);if(d<bd){bd=d;bx=x-player.x;}}return[bd,bx];}
// каждый кадр: on — идёт игра (не меню, не пауза, не большая карта)
function updMetroSound(on){
  if(!AC||!MLINE)return;
  const S=METRO.snd,now=AC.currentTime;
  if(!METRO_BUS){METRO_BUS=AC.createGain();METRO_BUS.gain.value=0;METRO_BUS.connect(AC.destination);engBus();}   // engBus — заодно буфер шума NOISE
  on=on&&state!=='menu'&&!document.hidden;
  METRO_BUS.gain.setTargetAtTime(on?S.vol:0,now,on?.2:.04);
  if(!on)return;
  // кто слышен: ближайшие поезда в пределах range
  const cand=[];for(const tr of trains){const[d]=metroHear(tr);if(d<S.range)cand.push([d,tr]);}
  cand.sort((a,b)=>a[0]-b[0]);const want=new Set(cand.slice(0,S.voices).map(c=>c[1]));
  for(const v of METRO_V)if(v.tr&&!want.has(v.tr))v.tr=null;
  for(const tr of want)if(!METRO_V.some(v=>v.tr===tr)){let v=METRO_V.find(v=>!v.tr);if(!v){if(METRO_V.length>=S.voices)continue;v=metroVoice();METRO_V.push(v);}
    v.tr=tr;v.pv=tr.v;v.ld=0;tr.joint=Math.floor(tr.s/S.joint);}
  const M=METRO,ax=metroAxles();
  for(const v of METRO_V){
    if(!v.tr){v.out.gain.setTargetAtTime(0,now,.15);continue;}
    const tr=v.tr,[d,dx]=metroHear(tr),sp=clamp(tr.v/M.vmax,0,1);
    const acc=(tr.v-v.pv)/Math.max(dt,1e-3);v.pv=tr.v;v.ld+=(clamp(Math.abs(acc)/M.acc,0,1)-v.ld)*Math.min(1,dt*4);   // нагрузка: разгон или торможение
    v.out.gain.setTargetAtTime(clamp(1-d/S.range,0,1)**1.6,now,.08);
    if(v.pan.pan)v.pan.pan.setTargetAtTime(clamp(dx/(S.range*.5),-.85,.85),now,.08);
    v.lp.frequency.setTargetAtTime(110+520*sp,now,.1);
    v.rumG.gain.setTargetAtTime(.08+1.1*sp,now,.1);                                            // стоит — только тихий гул вентиляции
    v.osc.frequency.setTargetAtTime(55+780*sp,now,.05);v.bp.frequency.setTargetAtTime(110+1560*sp,now,.05);   // вой двигателей
    v.oscG.gain.setTargetAtTime(S.whine*(sp>.02?.15+.85*v.ld:0)*(.4+.6*sp),now,.08);
    // стыки рельсов: голова прошла стык — каждая ось стучит по нему, когда до него доедет
    const j=Math.floor(tr.s/S.joint);
    if(j!==tr.joint){tr.joint=j;if(tr.v>1.5*DATA_PXM){const js=(tr.dir>0?j:j+1)*S.joint,lag=Math.abs(tr.s-js),pk=.25+.75*sp;
      for(const a of ax){const t0=now+Math.max(0,(a-lag)/tr.v);if(t0-now>2.5)break;   // ось a px за головой доедет до стыка через (a−lag)/v
        noiseHit(t0,.07+.05*(1-sp),'lowpass',1400+900*sp,260,1.2,pk,v.out);}}}
  }
}
