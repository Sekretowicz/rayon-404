// «Район 404» — железные дороги реальной карты (CityMap railways[], рисуются в редакторе инструментом «Ж/д»):
// ось и пути, насыпь, шпалы, рельсы, контактная сеть, переезды через дороги, мосты.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
// Рисование — railDraw / railCrossDraw из drawStatic (render/world.js), регионы тайлов — world/paths.js.
'use strict';
// Размеры деталей в метрах: шпала длиннее колеи на RAIL_M.tie, шаг шпал — tie_w + tie_gap, опоры сети — через pole_step
const RAIL_M={tie:1.05,tie_w:.26,tie_gap:.34,rail:.12,edge:.3,parapet:.8,pole:.45,pole_step:60};
const RAILS=[],RAIL_X=[];   // RAILS — ж/д (ось c, пути tr, Path2D в P); RAIL_X — настилы переездов
// Ось по контрольным точкам — тот же алгоритм, что в редакторе (editor/js/geometry.js, FORMAT.md §5)
function railSampleM(pts,mode,defR){
  const n=pts.length;if(n<3||mode==='sharp'||!mode)return pts.map(p=>[p.x,p.y]);
  const out=[];
  if(mode==='spline'){
    const P=i=>pts[Math.max(0,Math.min(n-1,i))];
    for(let i=0;i<n-1;i++){const p0=P(i-1),p1=P(i),p2=P(i+1),p3=P(i+2),m=Math.max(4,Math.min(40,Math.ceil(Math.hypot(p2.x-p1.x,p2.y-p1.y)/4)));
      for(let k=0;k<m;k++){const u=k/m,u2=u*u,u3=u2*u,f=(a,b,c,d)=>.5*(2*b+(-a+c)*u+(2*a-5*b+4*c-d)*u2+(-a+3*b-3*c+d)*u3);out.push([f(p0.x,p1.x,p2.x,p3.x),f(p0.y,p1.y,p2.y,p3.y)]);}}
    out.push([pts[n-1].x,pts[n-1].y]);return out;
  }
  out.push([pts[0].x,pts[0].y]);
  for(let i=1;i<n-1;i++){const a=pts[i-1],v=pts[i],b=pts[i+1],r=v.r??defR??0,la=Math.hypot(a.x-v.x,a.y-v.y),lb=Math.hypot(b.x-v.x,b.y-v.y);
    if(r<=0||la<1e-6||lb<1e-6){out.push([v.x,v.y]);continue;}
    const u1=[(a.x-v.x)/la,(a.y-v.y)/la],u2=[(b.x-v.x)/lb,(b.y-v.y)/lb],th=Math.acos(clamp(u1[0]*u2[0]+u1[1]*u2[1],-1,1));
    if(th>PI-.005||th<.01){out.push([v.x,v.y]);continue;}
    const tn=Math.tan(th/2),mt=Math.min(i-1===0?la:la/2,i+1===n-1?lb:lb/2);let tt=r/tn,rr=r;if(tt>mt){tt=mt;rr=tt*tn;}
    const T1=[v.x+u1[0]*tt,v.y+u1[1]*tt],T2=[v.x+u2[0]*tt,v.y+u2[1]*tt],bx=u1[0]+u2[0],by=u1[1]+u2[1],bl=Math.hypot(bx,by)||1,cd=rr/Math.sin(th/2);
    const C=[v.x+bx/bl*cd,v.y+by/bl*cd],a1=Math.atan2(T1[1]-C[1],T1[0]-C[0]);let d=Math.atan2(T2[1]-C[1],T2[0]-C[0])-a1;
    while(d>PI)d-=2*PI;while(d<-PI)d+=2*PI;const st=Math.max(2,Math.ceil(Math.abs(d)/(PI/24)));
    for(let k=0;k<=st;k++){const an=a1+d*k/st;out.push([C[0]+Math.cos(an)*rr,C[1]+Math.sin(an)*rr]);}}
  out.push([pts[n-1].x,pts[n-1].y]);return out;
}
// сдвиг ломаной вбок (вправо по ходу точек при оси y вниз), как Geo.offset в редакторе
function railShift(P,off){const n=P.length,N=[];for(let i=0;i<n-1;i++){const dx=P[i+1][0]-P[i][0],dy=P[i+1][1]-P[i][1],l=Math.hypot(dx,dy)||1;N.push([-dy/l,dx/l]);}
  return P.map((p,i)=>{const a=N[Math.max(0,i-1)],b=N[Math.min(n-2,i)],mx=a[0]+b[0],my=a[1]+b[1],ml=Math.hypot(mx,my)||1,nx=mx/ml,ny=my/ml,c=Math.max(.35,nx*b[0]+ny*b[1]);return[p[0]+nx*off/c,p[1]+ny*off/c];});}
const railPath=(T2,P)=>{P.forEach((p,i)=>i?T2.lineTo(p[0],p[1]):T2.moveTo(p[0],p[1]));};   // polyPath из world/paths.js ещё не загружен
// кусок ломаной между расстояниями s0 и s1 от начала
function railSlice(P,s0,s1){const out=[];let acc=0;
  for(let i=1;i<P.length;i++){const l=Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]),a=acc,b=acc+l;acc=b;if(b<s0||a>s1||l<1e-9)continue;
    const at=d=>{const u=(d-a)/l;return[P[i-1][0]+(P[i][0]-P[i-1][0])*u,P[i-1][1]+(P[i][1]-P[i-1][1])*u];};
    if(!out.length)out.push(at(Math.max(a,s0)));out.push(at(Math.min(b,s1)));if(b>=s1)break;}
  return out;}
if(CM&&Array.isArray(CM.railways)){
  const on=v=>v!==undefined&&v!==false&&v!=='no'&&v!=='',M=RAIL_M;
  for(const w of CM.railways){
    const p=w.props||{};if(on(p.tunnel)||!w.points||w.points.length<2)continue;   // тоннели не видны
    const c=railSampleM(w.points,w.corner,w.radius).map(q=>[q[0]*PXM,q[1]*PXM]);
    const nt=Math.max(1,w.tracks|0),sp=(+w.spacing||0)*PXM,g=(+w.gauge||1.52)*PXM,offs=[];for(let i=0;i<nt;i++)offs.push((i-(nt-1)/2)*sp);
    const bed=(nt-1)*sp+g+2.6*PXM,tr=offs.map(o=>railShift(c,o));
    const P={c:new Path2D(),tr:new Path2D(),rails:new Path2D(),poles:new Path2D()};
    railPath(P.c,c);for(const t of tr)railPath(P.tr,t);
    for(const o of offs)for(const k of[-g/2,g/2])railPath(P.rails,railShift(c,o+k));
    if(w.electrified){const side=bed/2+.5*PXM,s=M.pole*PXM;let acc=0,next=10*PXM;
      for(let i=1;i<c.length;i++){const ax=c[i-1][0],ay=c[i-1][1],dx=c[i][0]-ax,dy=c[i][1]-ay,l=Math.hypot(dx,dy);
        while(l>0&&next<=acc+l){const u=(next-acc)/l,x=ax+dx*u-(-dy/l)*side,y=ay+dy*u-(dx/l)*side;P.poles.rect(x-s/2,y-s/2,s,s);next+=M.pole_step*PXM;}acc+=l;}}
    RAILS.push({id:w.id,name:w.name||'',c,tr,offs,g,bed,br:on(p.bridge),el:!!w.electrified,P});
  }
  // переезды: где ось ж/д (не мост) пересекает проезжую часть (не мост) — настил вдоль ж/д на ширину дороги с тротуарами
  for(const L of RAILS){if(L.br)continue;let sa=0;
    for(let i=0;i+1<L.c.length;i++){const p1=L.c[i],p2=L.c[i+1],rx=p2[0]-p1[0],ry=p2[1]-p1[1],la=Math.hypot(rx,ry);
      for(const q of DROADS){if(q.br)continue;
        for(let j=0;j+1<q.pts.length;j++){const q1=q.pts[j],q2=q.pts[j+1],sx=q2[0]-q1[0],sy=q2[1]-q1[1],den=rx*sy-ry*sx;if(Math.abs(den)<1e-9)continue;
          const qx=q1[0]-p1[0],qy=q1[1]-p1[1],u=(qx*sy-qy*sx)/den,v=(qx*ry-qy*rx)/den;if(u<0||u>=1||v<0||v>=1)continue;
          const sn=Math.abs(den)/(la*Math.hypot(sx,sy)||1),hw=q.hw+q.sw,half=Math.min(4*hw,hw/Math.max(.25,sn)+.6*PXM),at=sa+la*u;
          const part=railSlice(L.c,at-half,at+half);if(part.length<2)continue;
          const X={L,x:p1[0]+rx*u,y:p1[1]+ry*u,half,panel:new Path2D(),rails:new Path2D()};railPath(X.panel,part);
          for(const o of L.offs)for(const e of[-L.g/2,L.g/2])railPath(X.rails,railShift(part,o+e));
          X.span=L.offs[L.offs.length-1]-L.offs[0]+L.g+1.2*PXM;RAIL_X.push(X);}}
      sa+=la;}}
}
// ж/д на земле (br=false) — в тайлы, до дорог; мосты (br=true) — каждый кадр поверх машин и людей. R — регионы (world/paths.js)
function railDraw(g,R,br){
  const set=new Set();for(const r of R)for(const L of r.rails)if(L.br===br)set.add(L);if(!set.size)return;
  const M=RAIL_M,cap=g.lineCap,join=g.lineJoin;g.lineCap='butt';g.lineJoin='round';
  if(br){g.strokeStyle='#4d5054';for(const L of set){g.lineWidth=L.bed+2*M.parapet*PXM;g.stroke(L.P.c);}}   // мост: кант-перила
  g.strokeStyle='#5f5a50';for(const L of set){g.lineWidth=L.bed+2*M.edge*PXM;g.stroke(L.P.c);}             // откос насыпи
  g.strokeStyle=br?'#85817a':'#7f796d';for(const L of set){g.lineWidth=L.bed;g.stroke(L.P.c);}               // щебень
  g.strokeStyle='#4a3b2f';g.setLineDash([M.tie_w*PXM,M.tie_gap*PXM]);for(const L of set){g.lineWidth=L.g+M.tie*PXM;g.stroke(L.P.tr);}g.setLineDash([]);   // шпалы
  g.strokeStyle='#b9bdc1';g.lineWidth=Math.max(1.2,M.rail*PXM);for(const L of set)g.stroke(L.P.rails);       // рельсы
  g.fillStyle='#34373b';g.strokeStyle='rgba(20,22,25,.5)';g.lineWidth=1;
  for(const L of set)if(L.el){g.stroke(L.P.tr);g.fill(L.P.poles);}                                         // контактный провод над каждым путём, опоры
  g.lineCap=cap;g.lineJoin=join;
}
// настилы переездов — поверх проезжей части: бетонные плиты и рельсы в них
function railCrossDraw(g,R){
  const set=new Set();for(const r of R)for(const X of r.rx)set.add(X);if(!set.size)return;
  const cap=g.lineCap;g.lineCap='butt';
  g.strokeStyle='#5d5f62';for(const X of set){g.lineWidth=X.span;g.stroke(X.panel);}
  g.strokeStyle='#b9bdc1';g.lineWidth=Math.max(1.2,RAIL_M.rail*PXM);for(const X of set)g.stroke(X.rails);
  g.lineCap=cap;
}
