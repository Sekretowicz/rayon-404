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
// (Бунинская аллея — 67 м), один торец ровный, другой скошенный («закруглённый»). Здание — только вестибюль и эскалаторы:
// вход — широкий проём в скошенном торце на оси линии, за ним турникеты, дальше пара эскалаторов (вверх и вниз) поднимается
// вдоль оси к ровному торцу, и там, на высоте эстакады, сразу начинается платформа (станция в data/metro.json стоит так,
// что край платформы — у ровного торца). У Скобелевской между ровными торцами длиннее платформы — остаток с обеих сторон
// крытая галерея между путями (ext). Конец (end) — вход одного вестибюля: sg — с какой стороны от середины станции,
// ur — скошенный торец, uf — ровный, d — к платформе, ts — турникеты, land — площадка у низа эскалатора, ub / ut — низ и
// верх эскалатора (ut = uf), top — где сходят наверху.
// Нет вестибюля — будка на платформе и отдельный павильон, вход по E (hu, arr). Оси станции: u — вдоль оси, v — вбок, h — высота.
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
    // эскалатор кончается у прямого края здания (ut = uf, там уже высота платформы), низ — внутри, турникеты — между ним и входом
    if(vs.length)ends=vs.map(v=>{const d=-v.r,ut=v.uf,ub=ut-d*V.run,land=ub-d*1.8*P,ts=land-d*V.ts;
      return{sg:Math.sign(v.uf)||v.r,v,ur:v.ur,d,ts,land,ub,ut,top:ut+d*2.4*P,ext:Math.max(0,Math.abs(v.uf)-M.platL/2)};});
    else ends=[-1,1].map(sg=>{const hu=sg*(M.platL/2-hL/2-.5*P);return{sg,v:null,hu,arr:hu-sg*(hL/2+1.6*P),ext:0};});
    return{vs,ends};});})();
// насколько платформа (с галереей) длиннее с той или другой стороны станции si
const metroExt=(si,sg)=>Math.max(0,...METRO_VEST[si].ends.filter(e=>e.sg===sg).map(e=>e.ext));
// разводка путей (островная платформа и галереи к вынесенным вестибюлям) и съезд за конечной
if(MLINE){const L=MLINE,M=METRO,trans=25*DATA_PXM,ext=metroExt;
  for(let i=0;i<L.N;i++){let w=0;L.st.forEach((S,si)=>{const ds=i*MDS-S.s,d=Math.abs(ds)-M.platL/2-ext(si,ds>=0?1:-1),u=d<=0?1:d>=trans?0:1-d/trans;w=Math.max(w,u*u*(3-2*u));});
    L.HT[i]=L.ht0+(L.htSt-L.ht0)*w;}
  const ti=L.st.length-1;L.x0=L.st[ti].s+M.platL/2+ext(ti,1)+trans+10*DATA_PXM;L.x1=L.x0+M.xover;L.tail=Math.min(L.len-4*DATA_PXM,L.x1+L.trainL+8*DATA_PXM);}

// ---------- ГЕОМЕТРИЯ ДЛЯ РИСОВАНИЯ ----------
// путь режется на куски по ~1200 px: у каждого — рамка и готовые Path2D (ось, оси путей, рельсы), опоры
const METRO_GEO=(()=>{const L=MLINE;if(!L)return null;const M=METRO,ht=L.ht0,rail=.8*DATA_PXM;
  // полоса вдоль оси: sg — какой путь (±1, 0 — сама ось), extra — ещё вбок (рельс)
  const strip=(i0,i1,sg,extra=0)=>{const p=new Path2D();for(let i=i0;i<=i1;i++){const off=sg*L.HT[i]+extra,x=L.X[i]-L.TY[i]*off,y=L.Y[i]+L.TX[i]*off;i>i0?p.lineTo(x,y):p.moveTo(x,y);}return p;};
  const chunks=[],CH=200,pad=M.deckW+M.platW*2+M.trainW;
  for(let i0=0;i0<L.N-1;i0+=CH){const i1=Math.min(L.N-1,i0+CH);let a=1e18,b=1e18,c=-1e18,d=-1e18;
    for(let i=i0;i<=i1;i++){a=Math.min(a,L.X[i]);b=Math.min(b,L.Y[i]);c=Math.max(c,L.X[i]);d=Math.max(d,L.Y[i]);}
    const ch={x0:a-pad,y0:b-pad,x1:c+pad,y1:d+pad,mid:strip(i0,i1,0),tr:[],rails:new Path2D(),pil:[]};
    for(const sg of[-1,1]){ch.tr.push(strip(i0,i1,sg));ch.rails.addPath(strip(i0,i1,sg,-rail));ch.rails.addPath(strip(i0,i1,sg,rail));}
    chunks.push(ch);}
  // опоры: с шагом pillar_step_m (метры карты), но не посреди проезжей части — там пролёт длиннее
  const step=M.pillarStep*PXM;
  for(let s=step/2;s<L.len;s+=step){const[x,y,tx,ty]=metroAt(s,0);if(!roadClear(x,y,-SW))continue;chunks[Math.min(chunks.length-1,Math.floor(s/MDS/CH))].pil.push([x,y,Math.atan2(ty,tx)]);}
  // съезд в тупике: S-образная кривая с пути на путь (её рельсы и шпалы)
  const xo=new Path2D(),xr=new Path2D();
  {const curve=(off)=>{const p=new Path2D();for(let s=L.x0;s<=L.x1+.1;s+=MDS){const q=metroAt(s,metroSide(-1,s)*metroHt(s)+off);s>L.x0?p.lineTo(q[0],q[1]):p.moveTo(q[0],q[1]);}return p;};
    xo.addPath(curve(0));xr.addPath(curve(-rail));xr.addPath(curve(rail));}
  // станции: настил шире пути, островная платформа между путями, навес над ней
  const quad=(s0,s1,o0,o1)=>{const p=new Path2D();for(let s=s0;s<=s1+.1;s+=MDS){const q=metroAt(s,o0);s>s0?p.lineTo(q[0],q[1]):p.moveTo(q[0],q[1]);}
    for(let s=s1;s>=s0-.1;s-=MDS){const q=metroAt(s,o1);p.lineTo(q[0],q[1]);}p.closePath();return p;};
  const line=(s0,s1,off)=>{const p=new Path2D();for(let s=s0;s<=s1+.1;s+=MDS){const q=metroAt(s,off);s>s0?p.lineTo(q[0],q[1]):p.moveTo(q[0],q[1]);}return p;};
  const pw=M.platW/2,pout=L.htSt+M.trainW/2,cw=pw+.5*DATA_PXM;   // pw — полуширина платформы, pout — до внешнего борта поезда
  const P=DATA_PXM,[hL]=M.hut,V=M.vest;
  // поперёк вестибюля в точке u: где стены [−слева, +справа] (от оси)
  const across=(S,b,u)=>{const r=[0,0];for(const k of[0,1]){const sg=k?1:-1;let lat=0;while(lat<80*P){const[x,y]=metroAt(S.s+u,sg*lat);if(!inPoly(b.pts,x,y))break;lat+=.5*P;}r[k]=lat;}return r;};
  const stations=L.st.map((S,idx)=>{const VS=METRO_VEST[idx],a=S.s-M.platL/2,b=S.s+M.platL/2,a2=a-metroExt(idx,-1),b2=b+metroExt(idx,1),[cx,cy,tx,ty]=metroAt(S.s,0);
    const o={...S,idx,x:cx,y:cy,ang:Math.atan2(ty,tx),deck:quad(a2-2*P,b2+2*P,-pout-.8*P,pout+.8*P),
      plat:quad(a2,b2,-pw,pw),edge:new Path2D(),canopy:quad(a+3*P,b-3*P,-cw,cw),ribs:new Path2D(),stripe:new Path2D(),lamps:[],
      ents:VS.ends,vs:VS.vs,doors:[],gal:[],lo:a2-S.s,hi:b2-S.s};
    for(const sg of[-1,1]){o.edge.addPath(line(a2,b2,sg*(pw-.35*P)));o.stripe.addPath(line(a+3*P,b-3*P,sg*(cw-.3*P)));
      for(let s=a2+M.plat.step/2;s<b2;s+=M.plat.step)o.lamps.push(metroAt(s,sg*pw/2));}
    for(const e of VS.ends)if(e.ext>0){const s0=S.s+e.sg*M.platL/2,s1=S.s+e.ut;o.gal.push(quad(Math.min(s0,s1),Math.max(s0,s1),-pw*.85,pw*.85));}   // крыша галереи
    // вход вестибюля — проём в скошенном торце на оси
    for(const e of VS.ends)if(e.v){const[x,y,ttx,tty]=metroAt(S.s+e.ur,0),nx=ttx*e.sg,ny=tty*e.sg;
      o.doors.push({v:e.v,x,y,nx,ny,ang:Math.atan2(tty,ttx),dx:x+nx*1.8*P,dy:y+ny*1.8*P,ou:e.ur+e.sg*1.8*P,ov:0,iu:e.ur-e.sg*1.8*P,iv:0});}
    for(const e of VS.ends)if(e.v){const[l,r]=across(S,e.v.b,e.ts);e.tsL=-l;e.tsR=r;}   // где ставить турникеты
    for(let s=a+5*DATA_PXM;s<=b-5*DATA_PXM;s+=4*DATA_PXM){const p=metroAt(s,-cw),q=metroAt(s,cw);o.ribs.moveTo(p[0],p[1]);o.ribs.lineTo(q[0],q[1]);}
    // конец без вестибюля: отдельный павильон сбоку от эстакады на ближайшем свободном месте, вход — по E
    for(const en of VS.ends){if(en.v)continue;const sg=en.sg,[eL,eW]=M.ent,need=Math.max(eL,eW)*.6;
      let e=null;
      for(let ds=0;ds<=30*DATA_PXM&&!e;ds+=4*DATA_PXM)
        for(let lat=pout+1.4*DATA_PXM+eW/2;lat<pout+26*DATA_PXM&&!e;lat+=DATA_PXM)
          for(const side of[1,-1]){const ss=S.s+sg*(M.platL/2-eL/2+ds),[x,y,tx,ty]=metroAt(ss,side*lat);
            if(!solidCircle(x,y,need)&&roadClear(x,y,eW/2-SW)){e={x,y,tx,ty,side};break;}}
      if(!e){const[x,y,tx,ty]=metroAt(S.s+sg*(M.platL/2-eL/2),pout+1.4*DATA_PXM+eW/2);e={x,y,tx,ty,side:1};}
      const nx=-e.ty*e.side,ny=e.tx*e.side,dd=eW/2+.9*DATA_PXM;   // дверь — на стороне от эстакады
      en.pav={x:e.x,y:e.y,ang:Math.atan2(e.ty,e.tx),nx,ny,dx:e.x+nx*dd,dy:e.y+ny*dd};}
    return o;});
  // вестибюли полые (collision.js › hollowSolid): стены по контуру, проёмы дверей, перила эскалаторов от низа до дальней стены
  for(const S of stations)for(const v of S.vs){const b=v.b,segs=[],gaps=[];
    for(let i=0;i<b.pts.length;i++){const p=b.pts[i],q=b.pts[(i+1)%b.pts.length];segs.push({x1:p[0],y1:p[1],x2:q[0],y2:q[1],m:V.wall/2});}
    for(const d of S.doors)if(d.v===v)gaps.push({x:d.x,y:d.y,r:M.door[0]/2});
    for(const e of S.ents)if(e.v===v){const far=e.ut;   // перила эскалатора — от низа до прямого края здания
      for(const sv of[-1,1])for(let u=e.ub;(far-u)*Math.sign(far-e.ub)>0;u+=Math.sign(far-e.ub)*40){const u2=Math.abs(far-u)<40?far:u+Math.sign(far-e.ub)*40,
        p=metroAt(S.s+u,sv*V.escW/2),q=metroAt(S.s+u2,sv*V.escW/2);segs.push({x1:p[0],y1:p[1],x2:q[0],y2:q[1],m:1.5});}}
    // отрезки стен для каркаса (drawVestShell): рёбра контура, а у ребра со входом — два куска по бокам проёма
    const walls=[];
    for(let i=0;i<b.pts.length;i++){const p=b.pts[i],q=b.pts[(i+1)%b.pts.length],L=Math.hypot(q[0]-p[0],q[1]-p[1])||1;let cuts=[];
      for(const d of S.doors)if(d.v===v){const tt=((d.x-p[0])*(q[0]-p[0])+(d.y-p[1])*(q[1]-p[1]))/L;if(tt>-M.door[0]/2&&tt<L+M.door[0]/2&&segD(d.x,d.y,{x1:p[0],y1:p[1],x2:q[0],y2:q[1]})<6)cuts.push([tt-M.door[0]/2,tt+M.door[0]/2]);}
      let t0=0;cuts.sort((a,b)=>a[0]-b[0]);for(const[c0,c1]of cuts){if(c0>t0)walls.push([p[0]+(q[0]-p[0])*t0/L,p[1]+(q[1]-p[1])*t0/L,p[0]+(q[0]-p[0])*c0/L,p[1]+(q[1]-p[1])*c0/L]);t0=Math.max(t0,c1);}
      if(t0<L)walls.push([p[0]+(q[0]-p[0])*t0/L,p[1]+(q[1]-p[1])*t0/L,q[0],q[1]]);}
    b.hollow={segs,gaps};b.vest={st:S.idx,v,roofA:1,walls};}
  // небольшие постройки прямо перед входом (в OSM — навес над ним, carport и т. п.) убираем: вход — сразу в здание
  for(const S of stations)for(const d of S.doors)for(let k=0;k<=12;k++)for(const w of[-.4,0,.4]){const x=d.x+d.nx*k*P-d.ny*w*M.door[0],y=d.y+d.ny*k*P+d.nx*w*M.door[0];
    for(const b of buildings)if(!b.vest&&b.rad<20*PXM&&Math.abs(x-b.cx)<b.rad&&Math.abs(y-b.cy)<b.rad&&inPoly(b.pts,x,y)){b.hollow={segs:[],gaps:[]};b.gone=true;}}
  CHUNKS.clear();   // маска столкновений у вестибюлей могла быть уже построена — перестроится с полыми домами
  return{chunks,xo,xr,stations,ht,pw,pout};})();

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
  // игрок под эстакадой — она просвечивает, чтобы было видно себя и машину
  const p=player.car||player,under=!METRO_P&&!(player.z>0)&&metroNear(p.x,p.y)<METRO_GEO.pout+METRO.deckW*.3&&!(player.car&&heliAloft(player.car));
  // крыша вестибюля тает, пока игрок внутри (пешком или на эскалаторе ниже платформы); тогда и эстакада почти прозрачна
  let inHall=false;
  for(const S of METRO_GEO.stations)for(const v of S.vs){const b=v.b,lv=player.lv,
      inside=lv?!!lv.ramp&&lv.vest===v&&player.z<METRO.h-.01:!player.car&&!METRO_P&&Math.abs(player.x-b.cx)<b.rad&&Math.abs(player.y-b.cy)<b.rad&&inPoly(b.pts,player.x,player.y);
    if(inside)inHall=true;b.vest.roofA+=((inside?0:1)-b.vest.roofA)*Math.min(1,dt*5);}
  metroFade+=((inHall?.15:under?METRO.fade:1)-metroFade)*Math.min(1,dt*6);
  if(METRO_P)metroPassenger();
  const er=player.lv&&player.lv.ramp?player.lv:null;if(er&&er!==metroRamp&&er.fare&&player.z<1)metroPay();metroRamp=er;   // ступил на эскалатор вверх — плата
  metroNpcUpd(dt);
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
// Метро стоит на уровнях (world/levels.js): платформа станции — настил на высоте эстакады, эскалаторы вестибюля — переходы
// (вверх — правая половина, +v; вниз — левая). Игрок ходит обычной ходьбой: с улицы в дверь вестибюля, через турникеты на
// эскалатор — тот сам везёт на платформу (на эскалаторе вверх — плата за проезд; нет денег — «зайцем», за это немного розыска).
// На платформе у открытых дверей поезда F — посадка: игрок сам идёт к ближайшей двери ближайшего вагона и заходит
// (METRO_P={mode:'board'}, машинист ждёт), дальше поездка (mode 'ride'), камера едет с поездом. На любой станции, пока
// двери открыты, F — выход: из двери своего вагона на платформу (mode 'alight'); в город — эскалатором вниз. На последней
// станции по ходу (дальше тупик или край карты) просят выйти; кто остался — пасхалка: поезд увозит его во тьму
// (ride.ghost_ride_s), свет мигает и гаснет, потом скример с черепом (ride.scream_s) и смерть. На первой станции оси
// (Скобелевская) в поезд, уходящий в депо за край карты, можно и сесть — с язвительным «конечная!» и той же пасхалкой.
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
    for(const e of S.ents)if(e.v)for(const dir of[1,-1])   // эскалатор: от низа (ub, на полу) до верха (ut, край платформы)
      e[dir>0?'up':'down']=addRamp({a:P2(metroAt(S.s+e.ub,dir*lane)),b:P2(metroAt(S.s+e.ut,dir*lane)),w:V.escW/2,z0:0,z1:h,
        kind:'escalator',speed:V.speed,dir,st:S.idx,vest:e.v,fare:dir>0});}}
// платформа метро, на которой стоит игрок (настил), или null
const metroDeck=()=>{const d=player.lv;return d&&d.deck&&d.kind==='platform'&&d.st!=null?d:null;};
// павильон входа, у двери которого стоит точка (x, y) на земле: {st, e} или null
function metroEntranceNear(x,y){if(!MLINE)return null;
  for(const S of METRO_GEO.stations)for(const e of S.ents)if(e.pav&&Math.hypot(x-e.pav.dx,y-e.pav.dy)<METRO.ride.enter+METRO.ent[1]/2)return{st:S.idx,e,p:e.pav};
  return null;}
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
// плата за проезд — когда игрок ступает на эскалатор вверх (нет денег — «зайцем»)
function metroPay(){const R0=METRO.ride;if(money>=R0.fare){money-=R0.fare;if(R0.fare>0)toast(t('toast.metro_fare',{n:R0.fare}),'#bcd3ff',1.5);}
  else{addWanted(R0.dodge);toast(t('toast.metro_dodge'),'#ffb36b',2);}}
let metroRamp=null;   // эскалатор, на котором игрок стоял в прошлом кадре (плата — один раз за подъём)
let metroFlash=0;     // затемнение экрана при «телепорте» с улицы на платформу и обратно (1 → 0)
// последняя остановка по ходу: дальше тупик (вперёд) или край карты (обратно) — сюда не садятся, отсюда всех высаживают
function metroLast(tr){return tr.dir>0?!!(tr.stops[tr.k]&&tr.stops[tr.k].rev):tr.k>=tr.stops.length;}
// поезд дальше уходит в депо: стоит на последней станции хода «обратно» (за ней — край карты)
const metroDepot=tr=>tr.dir<0&&metroLast(tr);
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
// виден ли игрок (в поезде — нет; пока заходит и выходит — да)
const metroHidden=()=>!!METRO_P&&METRO_P.mode==='ride';
// каждый кадр, пока игрок в поезде
function metroPassenger(){const P=METRO_P;
  if(P.mode!=='ride')return metroDoorsWalk(P,dt);
  const tr=P.tr,gone=!trains.includes(tr),st=tr.stops[tr.k-1],atLast=!gone&&tr.wait>0&&st&&st.dwell&&metroLast(tr);
  if(atLast&&!P.warned&&tr.doors>.8){P.warned=true;P.term=st.st;toast(t('toast.metro_last'),'#bcd3ff',3);}   // конечная: просят выйти
  if(P.warned&&!atLast){if(!P.doom)toast(t('toast.metro_doom'),'#ffb36b',3);P.doom=(P.doom||0)+dt;            // не вышел — поезд увозит дальше
    if(P.doom>=METRO.ride.ghost&&!P.scream){P.scream=1e-6;sfxScream();}}
  if(P.scream){P.scream+=dt;if(P.scream>=METRO.ride.scream){metroDie(P);return;}}
  if(!gone){const D=metroTrainDoors(tr)[P.door]||metroTrainDoors(tr)[1],q=metroDoorPath(D).in;   // едет в своём вагоне, у своей двери
    player.x=q[0];player.y=q[1];player.a=Math.atan2(D[2],-D[3]);}}
// ---------- ЛЮДИ В МЕТРО ----------
// У станций рядом с игроком (и у той, где он сам) ходят пассажиры: заходят с улицы в дверь вестибюля, проходят турникеты, едут
// на эскалаторе наверх и ждут на платформе; подошёл поезд — идут к его дверям и садятся. Из каждого поезда на станции выходят
// несколько человек: к будке, вниз на эскалаторе, через турникеты — на улицу. Числа — metro.json › vestibule (npc_*).
const METRO_NPC=[];
function metroNpcWalk(){return METRO.ride.walk*FOOT*60*(.75+R()*.35);}
function metroNpcNew(S,path){const p=mkPed(0,0);const o={st:S.idx,path,i:0,f:0,step:R()*9,a:0,shirt:p.shirt,skin:p.skin,hair:p.hair,walk:metroNpcWalk()};
  metroMove(o,0,o.walk,S);METRO_NPC.push(o);return o;}
const metroGapV=e=>e.tsL+1.5*DATA_PXM+R()*Math.max(0,e.tsR-e.tsL-3*DATA_PXM);   // где пройти линию турникетов
// где на платформе можно стоять (не за краем проёма эскалатора)
function metroSpotU(S,u){for(const e of S.ents)if(e.v){const t0=e.ut+e.d*2.4*DATA_PXM;if((u-t0)*-e.d>0)u=t0;}return u;}
function metroNpcEnter(S){const d=S.doors[R()*S.doors.length|0];if(!d)return;const e=S.ents.find(e=>e.v===d.v);if(!e)return;const h=METRO.h,P=DATA_PXM,L=metroLane();
  const o=metroNpcNew(S,[[d.ou,d.ov,0],[d.iu,d.iv,0],[e.ts,metroGapV(e),0],[e.land,L,0],[e.ub,L,0],[e.ut,L,h],[e.top,L,h],
    [metroSpotU(S,-METRO.platL/2+3*P+R()*(METRO.platL-6*P)),(R()*2-1)*(METRO_GEO.pw-1.2*P),h]]);o.toWait=true;}
function metroNpcAlight(S,tr){const h=METRO.h,P=DATA_PXM,side=tr.dir>0?1:-1,u0=(R()*2-1)*(MLINE.trainL/2-P);
  const es=S.ents.filter(e=>e.v);if(!es.length)return;const e=es.sort((a,b)=>Math.abs(u0-a.ut)-Math.abs(u0-b.ut))[0],d=S.doors.find(d=>d.v===e.v);if(!d)return;
  const L=-metroLane();
  metroNpcNew(S,[[metroSpotU(S,u0),side*(METRO_GEO.pw-.4*P),h],[e.top,L,h],[e.ut,L,h],[e.ub,L,0],[e.land,L,0],[e.ts,metroGapV(e),0],[d.iu,d.iv,0],[d.ou,d.ov,0]]);}
function metroNpcUpd(dt){const V=METRO.vest,G=METRO_GEO,P=DATA_PXM;
  for(const S of G.stations){const si=S.idx,act=Math.hypot(S.x-player.x,S.y-player.y)<3600;
    if(!act||!S.doors.length){for(let i=METRO_NPC.length-1;i>=0;i--)if(METRO_NPC[i].st===si)METRO_NPC.splice(i,1);S.npcT=0;continue;}
    let n=METRO_NPC.filter(o=>o.st===si).length;
    S.npcT=(S.npcT||0)-dt;if(S.npcT<=0){S.npcT=V.npcSpawn[0]+R()*(V.npcSpawn[1]-V.npcSpawn[0]);if(n<V.npcMax){metroNpcEnter(S);n++;}}
    for(const tr of trains){const st=tr.stops[tr.k-1],key=tr.dir+':'+tr.k;   // поезд открыл двери — выходят люди
      if(tr.wait>0&&tr.doors>.9&&st&&st.dwell&&st.st===si&&tr.npcAt!==key){tr.npcAt=key;
        const c=V.npcAlight[0]+Math.floor(R()*(V.npcAlight[1]-V.npcAlight[0]+1));for(let q=0;q<c&&n<V.npcMax;q++,n++)metroNpcAlight(S,tr);}}}
  for(let i=METRO_NPC.length-1;i>=0;i--){const o=METRO_NPC[i],S=G.stations[o.st];
    if(o.wait){const tr=trains.find(tr=>{const st=tr.stops[tr.k-1];return tr.wait>1.5&&tr.doors>.5&&st&&st.dwell&&st.st===o.st&&!metroLast(tr);});
      if(!tr)continue;const side=tr.dir>0?1:-1,hl=MLINE.trainL/2-P;   // ждал — идёт к дверям подошедшего поезда
      o.wait=false;o.path=[[o.u,o.v,METRO.h],[clamp(o.u,-hl,hl),side*(METRO_GEO.pw-.3*P),METRO.h]];o.i=0;o.f=0;}
    if(metroMove(o,dt,o.walk,S)){if(o.toWait){o.toWait=false;o.wait=true;}else METRO_NPC.splice(i,1);}
    else if(o.walking)o.step+=dt*10;}}
// конец пасхалки: игрок — у входа конечной станции, мёртв (как после любой смерти — в больницу). В режиме бессмертия — просто там стоит
function metroDie(P){const S=METRO_GEO.stations[P.term],e=S.doors[0]||S.ents.find(q=>q.pav).pav;METRO_P=null;player.x=e.dx;player.y=e.dy;lvReset(player);
  if(solidCircle(player.x,player.y,7)){const q=sidewalkNear(player.x,player.y);player.x=q.x;player.y=q.y;}
  if(DEV.god)return;player.hp=0;state='dead';stateT=3.2;shake=10;}
// крик скримера: рваный хор пил вниз по тону с вибрато, шипение, перегруз — синтез, без файлов
function sfxScream(){try{audio();engBus();const now=AC.currentTime,dur=METRO.ride.scream,out=AC.createGain(),ws=AC.createWaveShaper(),n=1024,c=new Float32Array(n);
  for(let i=0;i<n;i++){const x=i/(n-1)*2-1;c[i]=Math.tanh(x*6);}ws.curve=c;ws.connect(out);out.connect(AC.destination);
  out.gain.setValueAtTime(.0001,now);out.gain.exponentialRampToValueAtTime(.55,now+.015);out.gain.setValueAtTime(.55,now+dur*.7);out.gain.exponentialRampToValueAtTime(.0001,now+dur);
  for(const f of[392,466,554,830]){const o=AC.createOscillator(),l=AC.createOscillator(),lg=AC.createGain(),g=AC.createGain();o.type='sawtooth';
    o.frequency.setValueAtTime(f*1.5,now);o.frequency.exponentialRampToValueAtTime(f*.6,now+dur);l.frequency.value=17+f/100;lg.gain.value=f*.06;g.gain.value=.22;
    l.connect(lg);lg.connect(o.frequency);o.connect(g);g.connect(ws);o.start(now);l.start(now);o.stop(now+dur+.05);l.stop(now+dur+.05);}
  noiseHit(now,dur,'bandpass',2600,700,.7,.5,ws,true);}catch(_){}}
// поверх всего: череп на весь экран, мигает чёрное/красное, трясётся, рябит (зовётся в конце draw)
function drawMetroScream(){const P=METRO_P;if(!P||!P.scream)return;const u=P.scream,rnd=Math.random;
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
  if(player.lv)return'';if(metroEntranceNear(player.x,player.y))return'metro_enter'+c;
  for(const S of METRO_GEO.stations)for(const v of S.vs)if(v.b.vest.roofA<.5)return'metro_hall'+c;   // в вестибюле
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
// вестибюли изнутри (пол, стены, кассы, турникеты, эскалаторы) и люди внизу / на эскалаторах — на земле, до машин и людей улицы;
// крыша (сам дом) рисуется позже с прозрачностью b.vest.roofA — пока игрок снаружи, она всё это закрывает
function drawMetroFloors(L,Rr,Tp,B){if(!MLINE)return;const SS=metroStVis(L,Rr,Tp,B);if(!SS.length)return;const h=METRO.h;
  for(const S of SS){for(const v of S.vs)if(v.b.vest.roofA<.99)drawMetroHall(S,v);else v.b.vest.hall=null;   // крыша закрыта — холст зала не держим
    for(const o of METRO_NPC)if(o.st===S.idx&&o.z<=0)drawPed(o,o.shirt,o.skin);}}
// каркас вестибюля — как у мастерской (repaint.js › drawShopShell): стены — полосы от низа до верха (псевдо-3D, как у домов),
// с проёмом входа; крыша с «М» тает, пока игрок внутри (b.vest.roofA), тогда видны и внутренние грани стен; верх стен — всегда
function drawVestShell(b){const V=b.vest,ra=V.roofA,kk=.075*b.hgt,ox=(b.cx-cam.x)*kk,oy=(b.cy-cam.y)*kk;
  const strip=col=>{ctx.fillStyle=col;ctx.beginPath();for(const[ax,ay,cx,cy]of V.walls){let a=[ax,ay],c=[cx,cy];if((c[0]-a[0])*oy-(c[1]-a[1])*ox<0){const q=a;a=c;c=q;}
    ctx.moveTo(a[0],a[1]);ctx.lineTo(c[0],c[1]);ctx.lineTo(c[0]+ox,c[1]+oy);ctx.lineTo(a[0]+ox,a[1]+oy);ctx.closePath();}ctx.fill('nonzero');};
  strip(b.side);
  if(ra<1){ctx.globalAlpha=1-ra;strip(shade(b.c,-.25));ctx.globalAlpha=1;}                              // внутренние грани
  if(ra>0){ctx.globalAlpha=ra;ctx.save();ctx.translate(b.cx+ox,b.cy+oy);ctx.fillStyle=b.roof;ctx.fill(b.path);ctx.clip(b.path);   // крыша
    const S=METRO_GEO.stations[V.st];ctx.rotate(S.ang);const R0=b.rad,P=DATA_PXM;
    ctx.strokeStyle='rgba(0,0,0,.1)';ctx.lineWidth=1.5;ctx.beginPath();for(let q=-R0;q<R0;q+=6){ctx.moveTo(q,-R0);ctx.lineTo(q,R0);}ctx.stroke();   // профнастил
    ctx.fillStyle='rgba(170,200,220,.5)';ctx.fillRect(-R0*.6,-1.2*P,R0*1.2,2.4*P);                         // световой фонарь вдоль оси
    ctx.restore();metroBadge(b.cx+ox,b.cy+oy,1.6*DATA_PXM);ctx.globalAlpha=1;}
  ctx.strokeStyle=b.edge;ctx.lineWidth=METRO.vest.wall*1.6;ctx.lineCap='round';ctx.beginPath();                // верх стен (проём — разрыв)
  for(const[ax,ay,cx,cy]of V.walls){ctx.moveTo(ax+ox,ay+oy);ctx.lineTo(cx+ox,cy+oy);}ctx.stroke();ctx.lineCap='butt';}
// зал вестибюля не меняется: рисуется один раз в свой холст (чёткость — по масштабу камеры, ступенями ×2, как тайлы карты),
// дальше — одной картинкой. Сетка плитки под клипом прямо в кадр стоила в вестибюле до половины частоты кадров
function drawMetroHall(S,v){const b=v.b,V=b.vest,lv=Math.pow(2,clamp(Math.ceil(Math.log2(cam.z*DPR)-.15),-2,2));
  if(!V.hallBox){const m=4*DATA_PXM;let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;   // рамка: контур дома и запас на двери и автоматы снаружи
    for(const[x,y]of b.pts){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}V.hallBox=[x0-m,y0-m,x1-x0+2*m,y1-y0+2*m];}
  const[x0,y0,w,h]=V.hallBox,k=Math.min(lv,2048/Math.max(w,h));
  if(!V.hall||V.hallK!==k){const c=V.hall||document.createElement('canvas');c.width=Math.ceil(w*k);c.height=Math.ceil(h*k);
    const keep=ctx;ctx=c.getContext('2d');ctx.setTransform(k,0,0,k,-x0*k,-y0*k);
    try{paintMetroHall(S,v);}finally{ctx=keep;}V.hall=c;V.hallK=k;}
  ctx.drawImage(V.hall,x0,y0,w,h);}
// зал вестибюля: гранитный пол плиткой, стены, проёмы дверей, автоматы у дверей, турникеты
function paintMetroHall(S,v){const b=v.b,P=DATA_PXM,R0=b.rad,ca=Math.cos(S.ang),sa=Math.sin(S.ang);
  ctx.save();ctx.translate(b.cx,b.cy);ctx.fillStyle='#c4beb1';ctx.fill(b.path);ctx.clip(b.path);ctx.rotate(S.ang);
  ctx.strokeStyle='rgba(110,100,85,.28)';ctx.lineWidth=1;ctx.beginPath();for(let q=-R0;q<=R0;q+=2*P){ctx.moveTo(q,-R0);ctx.lineTo(q,R0);ctx.moveTo(-R0,q);ctx.lineTo(R0,q);}ctx.stroke();
  ctx.fillStyle='rgba(0,0,0,.08)';ctx.fillRect(-R0,-METRO.vest.escW,2*R0,2*METRO.vest.escW);ctx.restore();   // тёмная дорожка вдоль эскалаторов
  ctx.strokeStyle='#4f5b66';ctx.lineWidth=METRO.vest.wall;ctx.lineJoin='round';ctx.beginPath();b.pts.forEach((q,i)=>i?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]));ctx.closePath();ctx.stroke();
  const box=(x,y,a,l,w,col)=>{ctx.save();ctx.translate(x,y);ctx.rotate(a);ctx.fillStyle=col;ctx.fillRect(-l/2,-w/2,l,w);ctx.restore();};
  for(const d of S.doors)if(d.v===v){const ta=Math.atan2(d.nx,-d.ny);   // вдоль стены
    box(d.x,d.y,ta,METRO.door[0],METRO.vest.wall*1.8,'#c4beb1');box(d.x+d.nx*.1,d.y+d.ny*.1,ta,METRO.door[0],.25*P,'rgba(140,195,230,.8)');
    for(const k of[-1,1]){const o=METRO.door[0]/2+1.6*P,x=d.x-d.nx*1.6*P-d.ny*k*o,y=d.y-d.ny*1.6*P+d.nx*k*o;box(x,y,ta,1*P,.65*P,'#2e5f9e');box(x-d.nx*.15*P,y-d.ny*.15*P,ta,.6*P,.2*P,'#a8e1ff');}}   // автоматы
  for(const e of S.ents)if(e.v===v){const d=Math.sign(e.ts-e.land);   // турникеты: стойки вдоль хода, проходы между ними
    for(let vv=e.tsL+.6*P;vv<=e.tsR-.6*P;vv+=1.15*P){const[x,y]=metroAt(S.s+e.ts,vv);box(x,y,S.ang,1.3*P,.3*P,'#3b434a');
      const[gx,gy]=metroAt(S.s+e.ts-d*.55*P,vv);ctx.fillStyle='#47e07a';ctx.beginPath();ctx.arc(gx,gy,.12*P,0,7);ctx.fill();}}}
// эскалатор: наклонная лента от низа (на полу) до будки на высоте эстакады; ступени бегут — вверх справа, вниз слева
function drawMetroEscalator(S,e){const M=METRO,P=DATA_PXM,w=M.vest.escW/2,h=M.h,N=14,pt=(u,v,z)=>{const[x,y]=metroAt(S.s+u,v);return liftPt(x,y,z);};
  const quadZ=(u0,u1,v0,v1,z0,z1,col)=>{const A=pt(u0,v0,z0),B=pt(u1,v0,z1),C=pt(u1,v1,z1),D=pt(u0,v1,z0);ctx.fillStyle=col;ctx.beginPath();ctx.moveTo(A[0],A[1]);ctx.lineTo(B[0],B[1]);ctx.lineTo(C[0],C[1]);ctx.lineTo(D[0],D[1]);ctx.closePath();ctx.fill();};
  const U=k=>e.ub+(e.ut-e.ub)*k;
  for(let i=0;i<N;i++){const k0=i/N,k1=(i+1)/N+.002;quadZ(U(k0),U(k1),-w-.3*P,w+.3*P,k0*h,k1*h,'#4c555d');quadZ(U(k0),U(k1),-w+.15*P,w-.15*P,k0*h,k1*h,'#8a939a');}
  const run=Math.abs(e.ut-e.ub),sp=.45*P,off=(time*M.vest.speed)%sp;ctx.strokeStyle='rgba(40,46,52,.75)';ctx.lineWidth=1.2;ctx.beginPath();
  for(const lane of[1,-1])for(let q=0;q<run;q+=sp){const k=lane>0?(q+off)/run:(q+sp-off)/run;if(k>1)continue;const u=U(k),A=pt(u,lane>0?.15*P:-w+.15*P,k*h),B=pt(u,lane>0?w-.15*P:-.15*P,k*h);ctx.moveTo(A[0],A[1]);ctx.lineTo(B[0],B[1]);}
  ctx.stroke();
  for(const[vv,col,lw]of[[-w,'#151515',2.2],[w,'#151515',2.2],[0,'#b8c0c6',1.6]]){ctx.strokeStyle=col;ctx.lineWidth=lw;ctx.beginPath();   // поручни и разделитель
    for(let i=0;i<=N;i++){const q=pt(U(i/N),vv,i/N*h+.9);i?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]);}ctx.stroke();}
  const[x,y]=metroAt(S.s+e.land,0);ctx.fillStyle='#b0b6bb';ctx.save();ctx.translate(x,y);ctx.rotate(S.ang);ctx.fillRect(-1.6*P,-w-.3*P,3.2*P,2*w+.6*P);ctx.restore();}   // площадка внизу
function metroVis(L,Rr,Tp,B){const m=900;return METRO_GEO.chunks.filter(c=>c.x1>L-m&&c.x0<Rr+m&&c.y1>Tp-m&&c.y0<B+m);}
function metroStVis(L,Rr,Tp,B){const m=2400;return METRO_GEO.stations.filter(S=>S.x>L-m&&S.x<Rr+m&&S.y>Tp-m&&S.y<B+m);}
// тень эстакады на земле под машинами и людьми — ночью и в сумерки (днём её рисует солнце: metroSunShadow в общем слое теней)
function drawMetroShadow(L,Rr,Tp,B){if(!MLINE||SUN.k>=1)return;const C=metroVis(L,Rr,Tp,B),SS=metroStVis(L,Rr,Tp,B);if(!C.length&&!SS.length)return;
  const off=METRO.h*PXM*.45;
  ctx.save();ctx.translate(SUN.dx*off,SUN.dy*off);ctx.globalAlpha=.22*(1-SUN.k);ctx.strokeStyle='#000';ctx.fillStyle='#000';ctx.lineWidth=METRO.deckW;ctx.lineJoin='round';
  for(const c of C)ctx.stroke(c.mid);for(const S of SS)ctx.fill(S.deck);ctx.restore();}
// солнечная тень эстакады и опор — в слой теней g (render/light.js › drawSunShadows), цвет уже задан
function metroSunShadow(g,L,Rr,Tp,B){if(!MLINE)return;const C=metroVis(L,Rr,Tp,B),SS=metroStVis(L,Rr,Tp,B);if(!C.length&&!SS.length)return;
  const H=METRO.h*PXM,ox=SUN.x*H,oy=SUN.y*H;
  g.lineCap='butt';g.lineWidth=METRO.pillarW*1.4;g.beginPath();
  for(const c of C)for(const[x,y,a]of c.pil){const w=METRO.deckW*.32,ca=Math.cos(a),sa=Math.sin(a);
    for(const s of[-1,1]){const px=x-sa*w*s,py=y+ca*w*s;g.moveTo(px,py);g.lineTo(px+ox,py+oy);}}
  g.stroke();
  g.save();g.translate(ox,oy);g.lineJoin='round';g.lineWidth=METRO.deckW;for(const c of C)g.stroke(c.mid);for(const S of SS)g.fill(S.deck);g.restore();}
function drawMetro(L,Rr,Tp,B){if(!MLINE)return;const C=metroVis(L,Rr,Tp,B),SS=metroStVis(L,Rr,Tp,B);
  const TV=trains.filter(tr=>{const p=metroAt(tr.s-tr.dir*MLINE.trainL/2,0);return p[0]>L-1500&&p[0]<Rr+1500&&p[1]>Tp-1500&&p[1]<B+1500;});
  if(!C.length&&!SS.length&&!TV.length)return;
  const M=METRO,G=METRO_GEO,h=M.h;
  for(const S of SS){for(const d of S.doors)drawMetroDoor(d);for(const e of S.ents)if(e.pav)drawMetroEntrance(e.pav);}   // входы с улицы — под эстакадой
  // опоры: от земли до низа пролёта
  ctx.lineCap='butt';
  for(const c of C)for(const[x,y,a]of c.pil){const[ux,uy]=liftPt(x,y,h-1.2),ca=Math.cos(a),sa=Math.sin(a),w=M.deckW*.32;
    ctx.strokeStyle='#73777c';ctx.lineWidth=M.pillarW;
    ctx.beginPath();ctx.moveTo(x-sa*w,y+ca*w);ctx.lineTo(ux-sa*w,uy+ca*w);ctx.moveTo(x+sa*w,y-ca*w);ctx.lineTo(ux+sa*w,uy-ca*w);ctx.stroke();   // две стойки
    ctx.fillStyle='#5f6368';ctx.fillRect(x-sa*w-M.pillarW*.6,y+ca*w-M.pillarW*.6,M.pillarW*1.2,M.pillarW*1.2);ctx.fillRect(x+sa*w-M.pillarW*.6,y-ca*w-M.pillarW*.6,M.pillarW*1.2,M.pillarW*1.2);}
  ctx.globalAlpha=metroFade;ctx.lineJoin='round';
  // пролётное строение: бок (ниже) и верх
  liftCtx(h-1.3,()=>{ctx.strokeStyle='#5b5f64';ctx.lineWidth=M.deckW;for(const c of C)ctx.stroke(c.mid);ctx.fillStyle='#5b5f64';for(const S of SS)ctx.fill(S.deck);});
  liftCtx(h,()=>{
    ctx.strokeStyle='#8e9296';ctx.lineWidth=M.deckW;for(const c of C)ctx.stroke(c.mid);
    ctx.fillStyle='#8e9296';for(const S of SS)ctx.fill(S.deck);
    ctx.strokeStyle='#a9acaf';ctx.lineWidth=M.deckW-1.2*DATA_PXM;for(const c of C)ctx.stroke(c.mid);     // парапет — кант по краям
    for(const S of SS){ctx.fillStyle='#cfccc4';ctx.fill(S.plat);                                           // островная платформа, жёлтые полосы у краёв
      ctx.strokeStyle='#e8bf2e';ctx.lineWidth=.4*DATA_PXM;ctx.stroke(S.edge);}
    ctx.strokeStyle='#6a625a';ctx.lineWidth=2.9*DATA_PXM;for(const c of C)for(const p of c.tr)ctx.stroke(p);ctx.stroke(G.xo);   // щебень
    ctx.setLineDash([.32*DATA_PXM,.38*DATA_PXM]);ctx.strokeStyle='#4b4038';ctx.lineWidth=2.5*DATA_PXM;                         // шпалы
    for(const c of C)for(const p of c.tr)ctx.stroke(p);ctx.stroke(G.xo);ctx.setLineDash([]);
    ctx.strokeStyle='#c4c9ce';ctx.lineWidth=.28*DATA_PXM;for(const c of C)ctx.stroke(c.rails);ctx.stroke(G.xr);                // рельсы
    {const[ex,ey,tx,ty]=metroAt(MLINE.len,0);ctx.fillStyle='#c8332b';                                                         // упоры в конце тупиков
      for(const sg of[-1,1]){const he=MLINE.HT[MLINE.N-1],x=ex-ty*sg*he,y=ey+tx*sg*he;ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(ty,tx));ctx.fillRect(-.6*DATA_PXM,-1.4*DATA_PXM,1.2*DATA_PXM,2.8*DATA_PXM);ctx.restore();}}
    for(const tr of TV)drawTrainShadow(tr);
  });
  liftCtx(h+3.4,()=>{for(const tr of TV)drawTrain(tr);});
  ctx.globalAlpha=1;
  for(const S of SS)for(const e of S.ents)if(e.v)drawMetroEscalator(S,e);   // эскалаторы: открытый проём в платформе, лента до вестибюля
  for(const o of METRO_NPC)if(o.z>0&&o.z<h-.01&&SS.some(S=>S.idx===o.st))liftCtx(o.z,()=>drawPed(o,o.shirt,o.skin));   // едущие на эскалаторах
  drawLevelPeds(.01,h-.01);                                                                                              // игрок и все, кто на эскалаторах (world/levels.js)
  liftCtx(h+.5,()=>{for(const o of METRO_NPC)if(o.z>=h-.01&&SS.some(S=>S.idx===o.st))drawPed(o,o.shirt,o.skin);});   // люди на платформах
  drawLevelPeds(h-.01,h+3);ctx.globalAlpha=metroFade;                                                                  // игрок и все, кто на платформе — под навесом
  liftCtx(h+.2,()=>{for(const S of SS)for(const e of S.ents)if(e.pav)drawMetroHut(S,e,true);});   // будки (только у станций без вестибюля): стены…
  liftCtx(h+2.8,()=>{for(const S of SS)for(const e of S.ents)if(e.pav)drawMetroHut(S,e,false);}); // …и крыша
  // навесы платформ с полосой цвета линии, знак «М» и название станции
  liftCtx(h+M.canopyH,()=>{
    const pd=metroDeck();for(const S of SS){const here=pd&&pd.st===S.idx;   // игрок на этой платформе — навес почти прозрачный
      ctx.globalAlpha=metroFade*(here?.35:1);ctx.fillStyle='rgba(206,222,236,.78)';ctx.fill(S.canopy);for(const g of S.gal)ctx.fill(g);   // навес и крыши галерей
      ctx.strokeStyle='rgba(90,104,118,.85)';ctx.lineWidth=.3*DATA_PXM;ctx.stroke(S.ribs);ctx.stroke(S.canopy);
      ctx.strokeStyle=MLINE.color;ctx.lineWidth=.7*DATA_PXM;ctx.stroke(S.stripe);
      drawMetroSign(S);}
    ctx.globalAlpha=metroFade;
  });
  ctx.globalAlpha=1;ctx.lineJoin='miter';
  metroNightLights(TV,SS);
}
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
// вход в стене здания станции: коврик и тёмный проём со стеклянными дверями на земле, над ним — козырёк с «М» на высоте ~3 м
function drawMetroDoor(e){const P=DATA_PXM,[dW]=METRO.door,tx=-e.ny,ty=e.nx;   // t — вдоль стены
  const quad=(a0,a1,b0,b1)=>{ctx.beginPath();for(const[u,v]of[[a0,b0],[a1,b0],[a1,b1],[a0,b1]])ctx.lineTo(e.x+tx*u+e.nx*v,e.y+ty*u+e.ny*v);ctx.closePath();ctx.fill();};
  ctx.fillStyle='#9aa1a6';quad(-dW/2-.8*P,dW/2+.8*P,0,2.2*P);                                    // гранитная площадка перед входом
  ctx.fillStyle='rgba(150,200,235,.7)';for(let k=0;k<4;k++)quad(-dW/2+k*dW/4+.15*P,-dW/2+(k+1)*dW/4-.15*P,-.25*P,0);   // раздвижные стеклянные двери (открыты)
  ctx.fillStyle=MLINE.color;quad(-dW/2-.8*P,-dW/2-.3*P,-.6*P,.3*P);quad(dW/2+.3*P,dW/2+.8*P,-.6*P,.3*P);   // пилоны цвета линии
  metroBadge(e.x+tx*(dW/2+1.6*P)+e.nx*.8*P,e.y+ty*(dW/2+1.6*P)+e.ny*.8*P,.8*P);}   // «М» у входа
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
function drawMetroSign(S){const flip=Math.cos(S.ang)<0,a=S.ang+(flip?PI:0),name=t('metro.'+S.id);
  {const[x,y]=metroAt(S.s,0);ctx.save();ctx.translate(x,y);ctx.rotate(a);
    ctx.font='800 '+Math.round(1.5*DATA_PXM)+'px system-ui';const tw=ctx.measureText(name).width,bw=tw+4.2*DATA_PXM,bh=2.4*DATA_PXM;
    ctx.fillStyle='#f6f7f8';ctx.strokeStyle='#26313c';ctx.lineWidth=.25*DATA_PXM;rr(-bw/2,-bh/2,bw,bh,.5*DATA_PXM);ctx.fill();ctx.stroke();
    const mx=-bw/2+1.5*DATA_PXM;ctx.fillStyle='#d9232e';ctx.beginPath();ctx.arc(mx,0,.95*DATA_PXM,0,7);ctx.fill();
    ctx.fillStyle='#fff';ctx.font='900 '+Math.round(1.25*DATA_PXM)+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('M',mx,.08*DATA_PXM);
    ctx.fillStyle='#1d2630';ctx.font='800 '+Math.round(1.5*DATA_PXM)+'px system-ui';ctx.textAlign='left';ctx.fillText(name,mx+1.4*DATA_PXM,.1*DATA_PXM);
    ctx.textBaseline='alphabetic';ctx.restore();}}
// секции поезда: [центр x, y, угол, длина] от головы к хвосту
function trainSecs(tr){const M=METRO,L=MLINE,out=[];
  for(let i=0;i<M.secs;i++){const sf=tr.s-tr.dir*i*(M.secL+L.gap),sb=sf-tr.dir*M.secL,
      f=metroAt(sf,metroSide(tr.dir,sf)*metroHt(sf)),b=metroAt(sb,metroSide(tr.dir,sb)*metroHt(sb));
    out.push([(f[0]+b[0])/2,(f[1]+b[1])/2,Math.atan2(f[1]-b[1],f[0]-b[0]),M.secL]);}
  return out;}
function drawTrainShadow(tr){const w=METRO.trainW,d=(1+Math.min(SUN.len,1.5)*SUN.k)*1.3*DATA_PXM;ctx.fillStyle='rgba(0,0,0,.25)';   // тень поезда на пути — по солнцу
  for(const[x,y,a,l]of trainSecs(tr)){ctx.save();ctx.translate(x+SUN.dx*d,y+SUN.dy*d);ctx.rotate(a);ctx.fillRect(-l/2,-w/2,l,w);ctx.restore();}}
function drawTrain(tr){const M=METRO,C=M.col,w=M.trainW,P=DATA_PXM,S=trainSecs(tr),n=S.length,night=NIGHT>.15;
  // гармошки между секциями
  ctx.strokeStyle='#2b2f33';ctx.lineWidth=w*.8;ctx.lineCap='butt';ctx.beginPath();
  for(let i=0;i+1<n;i++){const a=S[i],b=S[i+1],ca=Math.cos(a[2]),sa=Math.sin(a[2]),cb=Math.cos(b[2]),sb=Math.sin(b[2]);
    ctx.moveTo(a[0]-ca*a[3]/2,a[1]-sa*a[3]/2);ctx.lineTo(b[0]+cb*b[3]/2,b[1]+sb*b[3]/2);}ctx.stroke();
  for(let i=0;i<n;i++){const[x,y,a,l]=S[i],head=i===0,tail=i===n-1;
    ctx.save();ctx.translate(x,y);ctx.rotate(a);
    ctx.fillStyle=C.body;rr(-l/2,-w/2,l,w,.9*P);ctx.fill();                                                      // кузов
    ctx.fillStyle=C.stripe;ctx.fillRect(-l/2+.6*P,-w/2,l-1.2*P,.32*P);ctx.fillRect(-l/2+.6*P,w/2-.32*P,l-1.2*P,.32*P);   // полоса по бортам
    ctx.fillStyle=night?'#ffe6a8':'#2d3946';                                                                      // окна (ночью горят)
    for(let k=0;k<5;k++){const wx=-l/2+1.6*P+k*(l-3.2*P)/5;ctx.fillRect(wx,-w/2+.34*P,(l-3.2*P)/5-.7*P,.34*P);ctx.fillRect(wx,w/2-.68*P,(l-3.2*P)/5-.7*P,.34*P);}
    if(tr.doors>0){ctx.fillStyle=`rgba(255,226,120,${.85*tr.doors})`;                                              // открытые двери — светлые проёмы
      for(let k=0;k<3;k++)ctx.fillRect(-l/2+l*(k+.5)/3-.7*P,-w/2-.15*P,1.4*P,.4*P);}   // правостороннее движение, платформа между путями — двери слева по ходу
    ctx.fillStyle=C.roof;rr(-l/2+.8*P,-w/2+.75*P,l-1.6*P,w-1.5*P,.5*P);ctx.fill();                                     // крыша
    ctx.fillStyle='rgba(0,0,0,.12)';for(let k=1;k<6;k++)ctx.fillRect(-l/2+l*k/6-.08*P,-w/2+.8*P,.16*P,w-1.6*P);    // рёбра
    ctx.fillStyle='#8a939b';ctx.fillRect(-1.6*P,-.8*P,3.2*P,1.6*P);ctx.fillStyle='#6f777e';ctx.fillRect(-1.2*P,-.5*P,2.4*P,1*P);   // кондиционер
    if(head||tail){const e=head?l/2:-l/2,d=head?1:-1;                                                              // кабина: маска, стекло, фары/габариты
      ctx.fillStyle=C.front;ctx.beginPath();ctx.moveTo(e-d*1.6*P,-w/2+.2*P);ctx.lineTo(e-d*.15*P,-w/2+.7*P);ctx.lineTo(e-d*.15*P,w/2-.7*P);ctx.lineTo(e-d*1.6*P,w/2-.2*P);ctx.closePath();ctx.fill();
      ctx.fillStyle=C.stripe;ctx.fillRect(e-d*.35*P-.15*P,-w/2+.9*P,.3*P,w-1.8*P);
      const lc=(head&&tr.dir!==0)?'#fff7d6':'#ff3b2a';ctx.fillStyle=lc;for(const sy of[-1,1]){ctx.beginPath();ctx.arc(e-d*.25*P,sy*(w/2-.55*P),.22*P,0,7);ctx.fill();}}
    ctx.restore();}
}
// ночью: фары поездов, свет из окон, фонари под навесами
function metroNightLights(TV,SS){if(NIGHT<=0)return;const M=METRO,hh=M.h+2;
  for(const tr of TV){const S=trainSecs(tr),[x,y,a,l]=S[0],[fx,fy]=liftPt(x+Math.cos(a)*l/2,y+Math.sin(a)*l/2,hh);
    addLight(fx,fy,M.head.r,M.head.col,.9,a,M.head.spread);
    for(const[sx,sy]of S){const[ux,uy]=liftPt(sx,sy,hh);addLight(ux,uy,M.win.r,M.win.col,.55);}}
  for(const S of SS)for(const q of S.lamps){const[ux,uy]=liftPt(q[0],q[1],M.h+M.canopyH);addLight(ux,uy,M.plat.r,M.plat.col,.7);}
  for(const S of SS){for(const d of S.doors)addLight(d.dx,d.dy,M.plat.r*.8,M.plat.col,.8);   // свет у входов, в вестибюле и из будок
    for(const v of S.vs)if(v.b.vest.roofA<.9)addLight(v.b.cx,v.b.cy,v.b.rad*.9,M.plat.col,.7*(1-v.b.vest.roofA));
    for(const e of S.ents){if(e.pav)addLight(e.pav.dx,e.pav.dy,M.plat.r*.8,M.plat.col,.8);const[x,y]=metroAt(S.s+(e.v?e.ut:e.hu),0),[ux,uy]=liftPt(x,y,M.h+2.8);addLight(ux,uy,M.plat.r*.6,M.plat.col,.6);}}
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
function drawMetroRadar(g,s){if(!MLINE)return;g.strokeStyle=MLINE.color;g.lineWidth=Math.max(METRO.deckW,2.2/s);g.lineJoin='round';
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
