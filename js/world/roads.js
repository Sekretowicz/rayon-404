// «Район 404» — город: улицы, граф перекрёстков, полосы, пешеходный граф.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// =====================================================================
// ГОРОД: улицы задаются полилиниями, из них строится граф перекрёстков
// =====================================================================
let seed=404;function srnd(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;}
const K=1.5,U=v=>v*K;                              // игровые дистанции (оружие, ИИ, data/*.json) умножаются на K
const WS=1,KM=K*WS,UM=v=>v*KM;                     // масштаб карты: дороги, дома, деревья ещё ×WS (1 — карта и машины в одном масштабе; 1.5 — вокруг просторнее при тех же машинах)
const CM=window.CITYMAP&&window.CITYMAP.format==='citymap'?window.CITYMAP:null; // реальная карта (CityMap v2) или процедурный город
const PXM=(CM?10:12)*WS;                            // пикселей на метр карты (машина 40 px — её размер от WS не зависит)
if(CM)document.getElementById('credit').style.display='block';   // данные OSM: подпись обязательна
const W=CM?Math.ceil(Math.max(CM.meta.width,CM.meta.height)*PXM/64)*64:4800*KM,WORLD=W,M=UM(170),SW=UM(14),RHW=UM(85),EMB=UM(52);   // мир, отступ кольцевой, ширина тротуара, полуширина реки, отступ набережной
const C={x:W*.3,y:W*.45},RING=[125,470,880].map(U);        // старый центр: площадь с фонтаном и два кольца
function riverX(y){return W*.6+Math.sin(y/W*PI*1.7+.6)*W*.09-(y-W/2)*.12;}
const inWater=(x,y)=>Math.abs(x-riverX(y))<RHW;
const inBox=(x,y,m)=>x>m&&y>m&&x<W-m&&y<W-m;
const dC=(x,y)=>Math.hypot(x-C.x,y-C.y);
function warp(x,y,A){const u=x/KM,v=y/KM;A*=KM;return[x+A*Math.sin(v*.0012+1.3)+A*.5*Math.sin((u+v)*.0021),y+A*Math.sin(u*.0014+.7)+A*.5*Math.cos((u-v)*.0019)];}

const polys=[];   // {pts,hw,pr}  hw — полуширина проезжей части, pr — приоритет при конфликтах
function addRuns(pts,hw,pr,keep,name){let run=[];const flush=()=>{if(run.length>1)polys.push({pts:run,hw,pr,name});run=[];};for(const p of pts){if(p&&keep(p[0],p[1]))run.push(p);else flush();}flush();}
function circlePts(cx,cy,r){const n=Math.max(16,Math.round(2*PI*r/UM(30))),P=[];for(let i=0;i<=n;i++){const a=i/n*2*PI;P.push([cx+Math.cos(a)*r,cy+Math.sin(a)*r]);}return P;}
function roundRect(m,r){
  const x0=m,y0=m,x1=W-m,y1=W-m,P=[],st=UM(30);
  const line=(ax,ay,bx,by)=>{const n=Math.max(1,Math.round(Math.hypot(bx-ax,by-ay)/st));for(let i=0;i<n;i++)P.push([ax+(bx-ax)*i/n,ay+(by-ay)*i/n]);};
  const arc=(cx,cy,a0)=>{const n=Math.max(2,Math.round(r*PI/2/st));for(let i=0;i<n;i++){const a=a0+PI/2*i/n;P.push([cx+Math.cos(a)*r,cy+Math.sin(a)*r]);}};
  line(x0+r,y0,x1-r,y0);arc(x1-r,y0+r,-PI/2);line(x1,y0+r,x1,y1-r);arc(x1-r,y1-r,0);
  line(x1-r,y1,x0+r,y1);arc(x0+r,y1-r,PI/2);line(x0,y1-r,x0,y0+r);arc(x0+r,y0+r,PI);P.push(P[0].slice());return P;
}
function gridLines(th,S,o1,o2,A,hw,keep,names){let ni=0;
  const d=[Math.cos(th),Math.sin(th)],n=[-d[1],d[0]];
  for(const[u,v,o]of[[d,n,o1],[n,d,o2]])for(let k=-14;k<=14;k++){
    const off=k*S+o,pts=[];
    for(let tv=-W;tv<=W;tv+=UM(30))pts.push(warp(W/2+u[0]*tv+v[0]*off,W/2+u[1]*tv+v[1]*off,A));
    const kept=[];pts.forEach((p,i)=>{if(keep(p[0],p[1]))kept.push(i);});
    if(kept.length<3)continue;
    if(srnd()<.32){const i0=kept[(srnd()*kept.length)|0],len=Math.round(S*(.6+srnd()*.6)/UM(30));for(let i=i0;i<Math.min(pts.length,i0+len);i++)pts[i]=null;}
    addRuns(pts,hw,0,keep,names[ni++%names.length]);
  }
}
// --- раскладка улиц ---
let PERIM;
const DROADS=[],FOOTS=[];                           // реальная карта: все проезды для отрисовки (и тупики) и пешеходные дорожки
// дворовые проезды (data/traffic.json › yard_drives): узкий асфальт с бордюром вместо тротуаров, без разметки; трафик — по traffic
const YARD_DRV=(()=>{const y=DATA.traffic.yard_drives;return y?{presets:new Set(y.presets),traffic:!!y.traffic,sw:(y.curb_m??.4)*PXM,asphalt:y.asphalt||'#46494d',curb:y.curb||'#6c6f72'}:null;})();
if(CM){
  const mw=CM.meta.width*PXM,mh=CM.meta.height*PXM;PERIM=[[0,0],[mw,0],[mw,mh],[0,mh],[0,0]];
  const PR={highway:5,avenue:3,street:1,lane:0},NOCAR={parking_aisle:1,driveway:1,'drive-through':1};
  for(const r of CM.roads){
    const p=r.props||{},pts=r.points.map(q=>[q.x*PXM,q.y*PXM]);
    // тоннели пропускаем, кроме арок под домами (building_passage): по ним ходят и ездят
    const arch=p.tunnel==='building_passage',br=!!p.bridge&&p.bridge!=='no';
    if(p.tunnel&&p.tunnel!=='no'&&!arch)continue;
    if(r.preset==='path'||r.preset==='alley'){FOOTS.push({pts,w:clamp(r.width*PXM*.6,10,UM(14)),br,arch,name:r.name||'',rid:r.id});continue;}
    const pr=PR[r.preset];if(pr===undefined)continue;
    const hw=Math.round(clamp(r.width*PXM/2,UM(16),UM(60)));
    const yard=!!YARD_DRV&&YARD_DRV.presets.has(r.preset);
    DROADS.push({pts,hw,br,yard,sw:yard?YARD_DRV.sw:SW,name:r.name||'',rid:r.id});   // name, rid — для сцен метро (проезды без трафика)
    if(NOCAR[p.service]||yard&&!YARD_DRV.traffic)continue;   // парковки, заезды, дворы рисуем, но трафик по ним не ездит
    polys.push({pts,hw,pr,br,name:r.name||'',rid:r.id,ow:r.direction==='forward'?1:r.direction==='backward'?-1:0,ln:r.lanes||0});
  }
  // пешеходный мост над проезжей частью (пересекает дорогу без общей точки) рисуется поверх машин;
  // остальные — тротуары вдоль автомобильных мостов, мостики через ручьи — лежат на земле, под машинами
  const bb=P=>{let x0=1e18,y0=1e18,x1=-1e18,y1=-1e18;for(const p of P){x0=Math.min(x0,p[0]);y0=Math.min(y0,p[1]);x1=Math.max(x1,p[0]);y1=Math.max(y1,p[1]);}return[x0,y0,x1,y1];};
  const cross=(p1,p2,q1,q2)=>{const rx=p2[0]-p1[0],ry=p2[1]-p1[1],sx=q2[0]-q1[0],sy=q2[1]-q1[1],den=rx*sy-ry*sx;if(Math.abs(den)<1e-9)return false;
    const qx=q1[0]-p1[0],qy=q1[1]-p1[1],tv=(qx*sy-qy*sx)/den,u=(qx*ry-qy*rx)/den;return tv>.01&&tv<.99&&u>.01&&u<.99;};
  const RB=DROADS.map(r=>bb(r.pts));
  for(const f of FOOTS){if(!f.br)continue;const[a0,b0,a1,b1]=bb(f.pts);
    f.over=DROADS.some((r,i)=>{const q=RB[i];if(q[0]>a1||q[2]<a0||q[1]>b1||q[3]<b0)return false;
      for(let k=0;k+1<f.pts.length;k++)for(let m=0;m+1<r.pts.length;m++)if(cross(f.pts[k],f.pts[k+1],r.pts[m],r.pts[m+1]))return true;return false;});}
}else{
PERIM=roundRect(M,UM(300));
polys.push({pts:PERIM,hw:UM(28),pr:5,name:t('streets.ring_road')});                                             // объездная по краю
RING.forEach((r,i)=>polys.push({pts:circlePts(C.x,C.y,r),hw:UM([24,24,30][i]),pr:4,name:t.list('streets.rings')[i]})); // кольца центра
for(let k=0;k<7;k++){                                                           // радиальные проспекты
  const th=k*2*PI/7+.3,long=k===0||k===2||k===4||k===5,P=[];
  for(let r=RING[0]-UM(24);r<=(long?UM(3800):RING[2]+UM(28));r+=UM(30)){const a=th+Math.sin(r/KM*.0016)*.13;P.push([C.x+Math.cos(a)*r,C.y+Math.sin(a)*r]);}
  addRuns(P,UM(long?30:26),3,(x,y)=>inBox(x,y,M-UM(28)),t.list('streets.avenues')[k]);
  const th2=th+PI/7,Q=[];
  for(let r=RING[1]-UM(24);r<=RING[2]+UM(28);r+=UM(30)){const a=th2+Math.sin(r/KM*.0016)*.13;Q.push([C.x+Math.cos(a)*r,C.y+Math.sin(a)*r]);}
  polys.push({pts:Q,hw:UM(22),pr:1,name:t.list('streets.lanes')[k]});
}
for(const sg of[-1,1]){const P=[];for(let y=-UM(60);y<=W+UM(60);y+=UM(30))P.push([riverX(y)+sg*(RHW+EMB),y]);addRuns(P,UM(24),2,(x,y)=>inBox(x,y,M-UM(28)),t(sg<0?'streets.embankment_west':'streets.embankment_east'));} // набережные
for(const fy of[.15,.38,.85]){const y=W*fy,rx=riverX(y),P=[];for(let x=rx-RHW-EMB-UM(34);x<=rx+RHW+EMB+UM(34);x+=UM(20))P.push([x,y]);polys.push({pts:P,hw:UM(26),pr:3,name:t.list('streets.bridges')[fy<.2?0:fy<.5?1:2]});} // мосты
gridLines(-.14,UM(470),UM(120),UM(60),45,UM(24),(x,y)=>inBox(x,y,M-UM(28))&&x<riverX(y)-RHW-EMB+UM(28)&&dC(x,y)>RING[2]-UM(28),t.list('streets.west')); // западный район
gridLines(.42,UM(440),UM(30),UM(200),55,UM(24),(x,y)=>inBox(x,y,M-UM(28))&&x>riverX(y)+RHW+EMB-UM(28),t.list('streets.east'));                     // восточный район
}

// --- пересечения полилиний -> узлы и рёбра ---
function planarize(polys){
  const NP=[],cuts=polys.map(()=>[]),segs=[],cell=new Map(),CS=UM(200);
  polys.forEach((p,pi)=>{for(let i=0;i<p.pts.length-1;i++){const a=p.pts[i],b=p.pts[i+1],k=segs.length;segs.push([pi,i]);
    for(let cx=Math.floor(Math.min(a[0],b[0])/CS);cx<=Math.floor(Math.max(a[0],b[0])/CS);cx++)
      for(let cy=Math.floor(Math.min(a[1],b[1])/CS);cy<=Math.floor(Math.max(a[1],b[1])/CS);cy++){const key=hkey(cx,cy);let arr=cell.get(key);if(!arr)cell.set(key,arr=[]);arr.push(k);}}});
  const done=new Set();
  for(const arr of cell.values())for(let i=0;i<arr.length;i++)for(let j=i+1;j<arr.length;j++){
    let A=arr[i],B=arr[j];if(A>B){const tv=A;A=B;B=tv;}const key=A*65536+B;if(done.has(key))continue;done.add(key);
    const[pa,ia]=segs[A],[pb,ib]=segs[B];if(pa===pb&&Math.abs(ia-ib)<=1)continue;
    const P=polys[pa].pts,Q=polys[pb].pts,p1=P[ia],p2=P[ia+1],q1=Q[ib],q2=Q[ib+1];
    const rx=p2[0]-p1[0],ry=p2[1]-p1[1],sx=q2[0]-q1[0],sy=q2[1]-q1[1],den=rx*sy-ry*sx;if(Math.abs(den)<1e-9)continue;
    const qx=q1[0]-p1[0],qy=q1[1]-p1[1],tv=(qx*sy-qy*sx)/den,u=(qx*ry-qy*rx)/den;
    if(tv<0||tv>1||u<0||u>1)continue;
    const n=NP.length;NP.push({x:p1[0]+rx*tv,y:p1[1]+ry*tv});cuts[pa].push({k:ia+tv,n});cuts[pb].push({k:ib+u,n});
  }
  polys.forEach((p,pi)=>{const P=p.pts;let n=NP.length;NP.push({x:P[0][0],y:P[0][1]});cuts[pi].push({k:0,n});
    n=NP.length;NP.push({x:P[P.length-1][0],y:P[P.length-1][1]});cuts[pi].push({k:P.length-1,n});});
  // слить близкие узлы
  const par=NP.map((_,i)=>i),fnd=i=>{while(par[i]!==i){par[i]=par[par[i]];i=par[i];}return i;};
  const MR=UM(34),mc=new Map();
  NP.forEach((p,i)=>{const k=hkey(Math.floor(p.x/MR),Math.floor(p.y/MR));let a=mc.get(k);if(!a)mc.set(k,a=[]);a.push(i);});
  NP.forEach((p,i)=>{const cx=Math.floor(p.x/MR),cy=Math.floor(p.y/MR);for(let j=-1;j<=1;j++)for(let q=-1;q<=1;q++){const a=mc.get(hkey(cx+q,cy+j));if(a)for(const o of a)if(o>i&&Math.hypot(NP[o].x-p.x,NP[o].y-p.y)<MR){const ra=fnd(i),rb=fnd(o);if(ra!==rb)par[rb]=ra;}}});
  const acc=new Map();NP.forEach((p,i)=>{const r=fnd(i);let a=acc.get(r);if(!a)acc.set(r,a={x:0,y:0,n:0,id:0});a.x+=p.x;a.y+=p.y;a.n++;});
  const out=[];for(const a of acc.values()){a.id=out.length;out.push({x:a.x/a.n,y:a.y/a.n});}
  const nodeOf=i=>acc.get(fnd(i)).id,raw=[];
  polys.forEach((p,pi)=>{const P=p.pts,cs=cuts[pi].sort((a,b)=>a.k-b.k);
    for(let i=0;i<cs.length-1;i++){const A=nodeOf(cs[i].n),B=nodeOf(cs[i+1].n);if(A===B)continue;
      const pts=[[out[A].x,out[A].y]];for(let v=Math.floor(cs[i].k)+1;v<cs[i+1].k;v++)pts.push(P[v]);pts.push([out[B].x,out[B].y]);
      raw.push({a:A,b:B,pts,hw:p.hw,pr:p.pr,ow:p.ow||0,ln:p.ln||0,name:p.name||'',rid:p.rid});}});
  return contractShort(out,raw,UM(85));
}
const polyLen=P=>{let L=0;for(let k=1;k<P.length;k++)L+=Math.hypot(P[k][0]-P[k-1][0],P[k][1]-P[k-1][1]);return L;};
// стянуть короткие рёбра: несколько перекрёстков вплотную -> один
function contractShort(out,raw,minL){
  const p2=out.map((_,i)=>i),f2=i=>{while(p2[i]!==i){p2[i]=p2[p2[i]];i=p2[i];}return i;};
  for(const e of raw)if(polyLen(e.pts)<minL){const ra=f2(e.a),rb=f2(e.b);if(ra!==rb)p2[rb]=ra;}
  const acc2=new Map();out.forEach((p,i)=>{const r=f2(i);let a=acc2.get(r);if(!a)acc2.set(r,a={x:0,y:0,n:0,id:0});a.x+=p.x;a.y+=p.y;a.n++;});
  const out2=[];for(const a of acc2.values()){a.id=out2.length;out2.push({x:a.x/a.n,y:a.y/a.n});}
  const raw2=[];for(const e of raw){const a=acc2.get(f2(e.a)).id,b=acc2.get(f2(e.b)).id;if(a!==b)raw2.push(Object.assign({},e,{a,b}));}
  return{NP:out2,raw:raw2};
}
// реальная карта: граф по общим точкам OSM. Перекрёсток — точка, общая для нескольких дорог; пересечение без общей
// точки — мост или тоннель, там съезда нет. Каждая линия режется в своих общих точках.
function topoGraph(lines,minL){
  const key=p=>Math.round(p[0]*2)+','+Math.round(p[1]*2);
  const cnt=new Map();
  for(const l of lines){const P=l.pts;for(let i=0;i<P.length;i++){const k=key(P[i]);cnt.set(k,(cnt.get(k)||0)+(i===0||i===P.length-1?2:1));}}
  const nid=new Map(),NP=[],raw=[];
  const node=p=>{const k=key(p);let id=nid.get(k);if(id===undefined){id=NP.length;nid.set(k,id);NP.push({x:p[0],y:p[1]});}return id;};
  const push=(l,pts)=>{const a=node(pts[0]),b=node(pts[pts.length-1]);
    if(a===b){if(pts.length<3)return;const m=pts.length>>1;push(l,pts.slice(0,m+1));push(l,pts.slice(m));return;}   // кольцо — пополам
    raw.push(Object.assign({},l,{a,b,pts}));};
  for(const l of lines){const P=l.pts;let s=0;for(let i=1;i<P.length;i++)if(i===P.length-1||cnt.get(key(P[i]))>=2){push(l,P.slice(s,i+1));s=i;}}
  return minL?contractShort(NP,raw,minL):{NP,raw};
}

let NODES=[],EDGES=[],SEG=[],SH=new Map(),ECUM=[],ETOT=0;
const HC=UM(160);
function pointAt(e,s){const c=e.cum,P=e.pts;let i=0;while(i<c.length-2&&c[i+1]<s)i++;const L=(c[i+1]-c[i])||1,tv=clamp((s-c[i])/L,0,1),a=P[i],b=P[i+1];return[a[0]+(b[0]-a[0])*tv,a[1]+(b[1]-a[1])*tv,(b[0]-a[0])/L,(b[1]-a[1])/L];}
function segD(x,y,s){const dx=s.x2-s.x1,dy=s.y2-s.y1,l2=dx*dx+dy*dy||1,tv=clamp(((x-s.x1)*dx+(y-s.y1)*dy)/l2,0,1);return Math.hypot(x-s.x1-dx*tv,y-s.y1-dy*tv);}
function forSegsNear(x,y,cb){const cx=Math.floor(x/HC),cy=Math.floor(y/HC);for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const a=SH.get(hkey(cx+i,cy+j));if(a)for(const si of a)cb(SEG[si]);}}
function roadClear(x,y,extra){const cx=Math.floor(x/HC),cy=Math.floor(y/HC);for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const a=SH.get(hkey(cx+i,cy+j));if(a)for(const si of a){const s=SEG[si];if(segD(x,y,s)<s.hw+SW+extra)return false;}}return true;}
function nearest(x,y){
  let best=null,bd=1e18;const f=s=>{const d=segD(x,y,s);if(d<bd){bd=d;best=s;}};
  forSegsNear(x,y,f);if(!best)for(const s of SEG)f(s);
  const dx=best.x2-best.x1,dy=best.y2-best.y1,L=best.len||1,tv=clamp(((x-best.x1)*dx+(y-best.y1)*dy)/(L*L),0,1);
  return{e:best.e,s:best.s0+tv*best.len,x:best.x1+dx*tv,y:best.y1+dy*tv,tx:dx/L,ty:dy/L,d:bd};
}
// opt.deadEnds — оставить тупики (машины там разворачиваются); opt.minComp — оставить все связные куски
// не короче minComp px, а не только самый большой
function makeGraph(NP,raw,opt={}){
  const deg=new Array(NP.length).fill(0),alive=raw.map(()=>true);
  raw.forEach(e=>{deg[e.a]++;deg[e.b]++;});
  let ch=!opt.deadEnds;while(ch){ch=false;raw.forEach((e,i)=>{if(alive[i]&&(deg[e.a]<2||deg[e.b]<2)){alive[i]=false;deg[e.a]--;deg[e.b]--;ch=true;}});} // тупики
  const adj=NP.map(()=>[]);raw.forEach((e,i)=>{if(alive[i]){adj[e.a].push(i);adj[e.b].push(i);}});
  const comp=new Array(NP.length).fill(-1),clen=new Map();let best=-1,bs=0;
  for(let s=0;s<NP.length;s++){if(comp[s]>=0||!adj[s].length)continue;const st=[s];comp[s]=s;let sz=0,L=0;
    while(st.length){const n=st.pop();sz++;for(const ei of adj[n]){const e=raw[ei],o=e.a===n?e.b:e.a;if(e.a===n)L+=polyLen(e.pts);if(comp[o]<0){comp[o]=s;st.push(o);}}}
    clen.set(s,L);if(sz>bs){bs=sz;best=s;}}
  const keep=c=>opt.minComp?clen.get(c)>=opt.minComp:c===best;
  const nid=new Map(),nodes=[],edges=[];
  raw.forEach((e,i)=>{if(!alive[i]||!keep(comp[e.a]))return;
    for(const k of[e.a,e.b])if(!nid.has(k)){nid.set(k,nodes.length);nodes.push({x:NP[k].x,y:NP[k].y,edges:[],r:0,id:nodes.length});}
    edges.push({a:nid.get(e.a),b:nid.get(e.b),pts:e.pts,hw:e.hw,pr:e.pr,ow:e.ow||0,ln:e.ln||0,name:e.name||'',raw:e});});
  edges.forEach((e,i)=>{e.id=i;nodes[e.a].edges.push(i);nodes[e.b].edges.push(i);
    const P=[[nodes[e.a].x,nodes[e.a].y]];
    for(let k=1;k<e.pts.length-1;k++){const q=e.pts[k],l=P[P.length-1];if(Math.hypot(q[0]-l[0],q[1]-l[1])>UM(2))P.push(q);}
    const Bp=[nodes[e.b].x,nodes[e.b].y];if(P.length>1&&Math.hypot(Bp[0]-P[P.length-1][0],Bp[1]-P[P.length-1][1])<UM(2))P.pop();P.push(Bp);
    e.pts=P;e.cum=[0];for(let k=1;k<P.length;k++)e.cum.push(e.cum[k-1]+Math.hypot(P[k][0]-P[k-1][0],P[k][1]-P[k-1][1]));e.len=e.cum[e.cum.length-1];});
  // радиус перекрёстка: чем острее угол между улицами, тем дальше от центра заканчиваются полосы
  nodes.forEach(n=>{if(n.edges.length<3){n.r=0;return;}let mw=0;const an=[];
    for(const id of n.edges){const e=edges[id];mw=Math.max(mw,e.hw);const s=Math.min(UM(30),e.len*.5),p=pointAt(e,e.a===n.id?s:e.len-s);an.push(Math.atan2(p[1]-n.y,p[0]-n.x));}
    an.sort((a,b)=>a-b);let mg=9;for(let i=0;i<an.length;i++){const g=i<an.length-1?an[i+1]-an[i]:an[0]+2*PI-an[i];mg=Math.min(mg,g);}
    n.r=clamp((mw+SW)/Math.tan(Math.max(.25,mg)/2),mw+SW,UM(150));});
  edges.forEach(e=>{e.ta=Math.min(nodes[e.a].r,e.len*.42);e.tb=Math.min(nodes[e.b].r,e.len*.42);});
  NODES=nodes;EDGES=edges;SEG=[];SH=new Map();
  edges.forEach(e=>{for(let k=0;k<e.pts.length-1;k++){const a=e.pts[k],b=e.pts[k+1],si=SEG.length,m=e.hw+SW+6;
    SEG.push({e:e.id,x1:a[0],y1:a[1],x2:b[0],y2:b[1],s0:e.cum[k],len:e.cum[k+1]-e.cum[k],hw:e.hw});
    for(let cx=Math.floor((Math.min(a[0],b[0])-m)/HC);cx<=Math.floor((Math.max(a[0],b[0])+m)/HC);cx++)
      for(let cy=Math.floor((Math.min(a[1],b[1])-m)/HC);cy<=Math.floor((Math.max(a[1],b[1])+m)/HC);cy++){const key=hkey(cx,cy);let arr=SH.get(key);if(!arr)SH.set(key,arr=[]);arr.push(si);}}});
  // тупики: «обдираем» граф с висячих узлов; у снятого ребра deadDir — направление, в котором оно ведёт в тупик
  // (обычный трафик туда не заезжает: развернуться на двусторонней улице без места нечем — chooseNext, spawnRoadPos)
  const dg=nodes.map(n=>n.edges.filter(id=>edges[id].a!==edges[id].b).length),st=[];
  nodes.forEach((n,i)=>{if(dg[i]===1)st.push(i);});
  while(st.length){const n=st.pop();if(dg[n]!==1)continue;
    const e=nodes[n].edges.map(id=>edges[id]).find(f=>f.a!==f.b&&f.deadDir===undefined);if(!e)continue;
    e.deadDir=e.b===n?1:-1;dg[n]=0;const o=e.a===n?e.b:e.a;if(--dg[o]===1)st.push(o);}
}
// улицы, которые идут почти параллельно и наезжают друг на друга, убираем (сначала второстепенные)
function findConflicts(){
  const order=EDGES.slice().sort((a,b)=>a.pr-b.pr||a.hw-b.hw||a.len-b.len),dead=new Set();
  for(const e of order){let bad=false;
    for(let s=e.ta+UM(12);s<e.len-e.tb-UM(12)&&!bad;s+=UM(15)){const p=pointAt(e,s);
      forSegsNear(p[0],p[1],sg=>{if(bad||sg.e===e.id||dead.has(sg.e))return;const f=EDGES[sg.e];
        const L=sg.len||1,dx=sg.x2-sg.x1,dy=sg.y2-sg.y1,tv=clamp(((p[0]-sg.x1)*dx+(p[1]-sg.y1)*dy)/(L*L),0,1),px=sg.x1+dx*tv,py=sg.y1+dy*tv;
        for(const nn of[f.a,f.b])if(nn===e.a||nn===e.b){const n=NODES[nn];if(Math.hypot(px-n.x,py-n.y)<n.r+UM(20))return;} // ближе всего — сам общий перекрёсток
        const cs=Math.abs(p[2]*dx/L+p[3]*dy/L);
        if(Math.hypot(p[0]-px,p[1]-py)-e.hw*cs<f.hw+SW*.6)bad=true;});}
    if(bad)dead.add(e.id);}
  return dead;
}
if(CM){const PL=topoGraph(polys,UM(60));makeGraph(PL.NP,PL.raw,{deadEnds:true,minComp:UM(2000)});}   // реальная карта: куски сети от 200 м
else{const PL=planarize(polys);makeGraph(PL.NP,PL.raw);
  const dead=findConflicts();if(dead.size)makeGraph(PL.NP,EDGES.filter(e=>!dead.has(e.id)).map(e=>e.raw));}

// полосы движения (правостороннее) и выборка рёбер по длине
// e.nl — полос в одну сторону (у односторонней — все полосы), e.lw — ширина полосы. Число полос — из карты (roads[].lanes),
// но не уже LANES.minW; процедурный город — по одной в сторону. Полоса k: 0 — левая (у осевой), nl−1 — правая (у тротуара).
const LANES=(()=>{const l=DATA.traffic.lanes||{};return{minW:(l.min_width_m??2.6)*PXM,change:(l.change_m??22)*PXM,spread:l.spread??.3};})();
// объезд препятствий (traffic.json › dodge): ждёт wait, потом уходит на соседнюю свободную полосу (или на встречную, если нужно и там пусто)
const DODGE=(()=>{const d=DATA.traffic.dodge||{};return{look:(d.look_m??30)*PXM,lookS:d.look_per_speed??40,speed:d.speed??1.8,still:d.still_speed??.5,rate:(d.shift_mps??5)*PXM,ahead:(d.ahead_m??16)*PXM,behind:(d.behind_m??9)*PXM,oncoming:d.oncoming!==false,onWait:d.oncoming_wait_s??2.5};})();
function laneSetup(e){const tot=CM?e.ln:0;
  if(e.ow){e.nl=clamp(tot||1,1,Math.max(1,Math.floor(2*e.hw/LANES.minW)));e.lw=2*e.hw/e.nl;}
  else{e.nl=clamp(Math.floor(tot/2),1,Math.max(1,Math.floor(e.hw/LANES.minW)));e.lw=e.hw/e.nl;}}
// сдвиг оси полосы k от оси дороги (по нормали ребра, как o в pointAt-формулах: x−ty·o, y+tx·o) для движения в сторону dir
function laneOff(e,dir,k){const r=e.ow?-e.hw+(k+.5)*e.lw:(k+.5)*e.lw;return dir*r;}
function buildLane(e,dir){const lo=laneOff(e,dir,e.nl-1);let s0=e.ta,s1=e.len-e.tb;if(s1<s0)s0=s1=(s0+s1)/2;const L=s1-s0,n=Math.max(1,Math.ceil(L/36)),out=[];
  for(let i=0;i<=n;i++){const s=s0+L*i/n,p=pointAt(e,s);out.push({x:p[0]-p[3]*lo,y:p[1]+p[2]*lo,s:dir>0?s:e.len-s});}
  if(dir<0)out.reverse();return out;}
for(const e of EDGES){laneSetup(e);e.lane=[buildLane(e,1),buildLane(e,-1)];ETOT+=e.len;ECUM.push(ETOT);}
function randEdge(){const r=R()*ETOT;let lo=0,hi=ECUM.length-1;while(lo<hi){const m=(lo+hi)>>1;if(ECUM[m]<r)lo=m+1;else hi=m;}return EDGES[lo];}
function headAt(e,dir,end){const s=(dir>0)===end?e.len-e.tb:e.ta;const p=pointAt(e,s);return Math.atan2(p[3]*dir,p[2]*dir);}
const NH=new Map();for(const n of NODES)if(n.edges.length>=3){const k=hkey(Math.floor(n.x/UM(200)),Math.floor(n.y/UM(200)));let a=NH.get(k);if(!a)NH.set(k,a=[]);a.push(n);}
function nodeClear(x,y){const cx=Math.floor(x/UM(200)),cy=Math.floor(y/UM(200));for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const a=NH.get(hkey(cx+i,cy+j));if(a)for(const n of a)if(Math.hypot(x-n.x,y-n.y)<n.r+UM(24))return false;}return true;}

// --- граф пешеходов ---
// Реальная карта: дорожки, тропинки, лестницы, мосты и тротуары всех проездов, связанные по общим точкам OSM
// (переходы footway=crossing делят точку с осью дороги). Процедурный город: тротуары графа машин.
// У ребра-дорожки foot=true, человек идёт по оси; у дороги — по тротуару сбоку (pedOff).
let PEDGES=EDGES,PNODES=NODES,PSEG=SEG,PSH=SH;
const pedOff=e=>e.foot?0:e.hw+(e.sw??SW)*.5;          // у дворового проезда — по краю, у бордюра
if(CM){
  const lines=FOOTS.map(f=>({pts:f.pts,hw:0,foot:true,br:f.br})).concat(DROADS.map(r=>({pts:r.pts,hw:r.hw,sw:r.sw,foot:false,br:r.br})));
  const G=topoGraph(lines,0);
  PNODES=G.NP.map((p,i)=>({x:p.x,y:p.y,edges:[],id:i}));
  PEDGES=G.raw.map((e,i)=>{const P=e.pts,cum=[0];for(let k=1;k<P.length;k++)cum.push(cum[k-1]+Math.hypot(P[k][0]-P[k-1][0],P[k][1]-P[k-1][1]));
    return{id:i,a:e.a,b:e.b,pts:P,cum,len:cum[cum.length-1],hw:e.hw,sw:e.sw,foot:e.foot,br:e.br,ta:0,tb:0};});
  for(const e of PEDGES){PNODES[e.a].edges.push(e.id);PNODES[e.b].edges.push(e.id);}
  PSEG=[];PSH=new Map();
  for(const e of PEDGES)for(let k=0;k<e.pts.length-1;k++){const a=e.pts[k],b=e.pts[k+1],si=PSEG.length,m=pedOff(e)+6;
    PSEG.push({e:e.id,x1:a[0],y1:a[1],x2:b[0],y2:b[1],s0:e.cum[k],len:e.cum[k+1]-e.cum[k],hw:e.hw});
    for(let cx=Math.floor((Math.min(a[0],b[0])-m)/HC);cx<=Math.floor((Math.max(a[0],b[0])+m)/HC);cx++)
      for(let cy=Math.floor((Math.min(a[1],b[1])-m)/HC);cy<=Math.floor((Math.max(a[1],b[1])+m)/HC);cy++){const key=hkey(cx,cy);let arr=PSH.get(key);if(!arr)PSH.set(key,arr=[]);arr.push(si);}}
}
// ближайшее ребро пешеходного графа: ищем кольцами клеток, пока не найдём
function pedNearest(x,y){
  const cx=Math.floor(x/HC),cy=Math.floor(y/HC);let best=null,bd=1e18;
  for(let r=1;r<=12&&!best;r++)for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){if(r>1&&Math.abs(i)<r&&Math.abs(j)<r)continue;
    const a=PSH.get(hkey(cx+i,cy+j));if(a)for(const si of a){const s=PSEG[si],d=segD(x,y,s);if(d<bd){bd=d;best=s;}}}
  if(!best)return null;
  const dx=best.x2-best.x1,dy=best.y2-best.y1,L=best.len||1,tv=clamp(((x-best.x1)*dx+(y-best.y1)*dy)/(L*L),0,1);
  return{e:best.e,s:best.s0+tv*best.len,x:best.x1+dx*tv,y:best.y1+dy*tv,tx:dx/L,ty:dy/L,d:bd};
}
