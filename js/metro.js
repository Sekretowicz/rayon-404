// «Район 404» — лёгкое метро на эстакаде (декорация): виадук на опорах, станции с навесами, поезда по расписанию.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ЛИНИЯ ----------
// Ось, станции и всё про поезда — data/metro.json (линия по id карты; на карте без линии метро нет).
// Ось сглаживается и нарезается равномерно с шагом MDS — положение на пути (s, px от начала) переводится в точку за O(1).
// Движение правостороннее: поезд «вперёд» (dir +1, от начала оси к конечной) идёт по пути справа от оси, обратно — по другому.
// Оборот за конечной: поезд высаживает всех на её платформе, уходит в тупик, стоит reverse_s и по съезду переходит
// на встречный путь, сажает людей на другой платформе той же станции и едет обратно. В начале оси (за краем карты) поезда исчезают,
// новые выходят оттуда раз в headway_s.
// Рисование «как у домов»: высоко поднятое смещается от камеры (псевдо-3D), только целиком — масштабом вокруг камеры.
const MDS=6;
const metroK=h=>h>0?.075*(.3+h*.11/2.8):0;           // параллакс высоты h метров — та же шкала, что у домов (этаж 2.8 м)
const MLINE=(()=>{
  if(!CM)return null;
  const id=new URLSearchParams(location.search).get('map'),ln=id&&METRO.lines[id];if(!ln)return null;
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
  const x0=term.s+M.platL/2+15*DATA_PXM,x1=x0+M.xover,tail=Math.min(len-4*DATA_PXM,x1+trainL+8*DATA_PXM);   // съезд и где встаёт поезд в тупике
  return{id,name:ln.name,color:ln.color,X,Y,TX,TY,N,len,st,trainL,gap,x0,x1,tail};})();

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

// ---------- ГЕОМЕТРИЯ ДЛЯ РИСОВАНИЯ ----------
// путь режется на куски по ~1200 px: у каждого — рамка и готовые Path2D (ось, оси путей, рельсы), опоры
const METRO_GEO=(()=>{const L=MLINE;if(!L)return null;const M=METRO,ht=M.track/2,rail=.8*DATA_PXM;
  const strip=(i0,i1,off)=>{const p=new Path2D();for(let i=i0;i<=i1;i++){const x=L.X[i]-L.TY[i]*off,y=L.Y[i]+L.TX[i]*off;i>i0?p.lineTo(x,y):p.moveTo(x,y);}return p;};
  const chunks=[],CH=200,pad=M.deckW+M.platW*2+M.trainW;
  for(let i0=0;i0<L.N-1;i0+=CH){const i1=Math.min(L.N-1,i0+CH);let a=1e18,b=1e18,c=-1e18,d=-1e18;
    for(let i=i0;i<=i1;i++){a=Math.min(a,L.X[i]);b=Math.min(b,L.Y[i]);c=Math.max(c,L.X[i]);d=Math.max(d,L.Y[i]);}
    const ch={x0:a-pad,y0:b-pad,x1:c+pad,y1:d+pad,mid:strip(i0,i1,0),tr:[],rails:new Path2D(),pil:[]};
    for(const sg of[-1,1]){ch.tr.push(strip(i0,i1,sg*ht));ch.rails.addPath(strip(i0,i1,sg*ht-rail));ch.rails.addPath(strip(i0,i1,sg*ht+rail));}
    chunks.push(ch);}
  // опоры: с шагом pillar_step_m (метры карты), но не посреди проезжей части — там пролёт длиннее
  const step=M.pillarStep*PXM;
  for(let s=step/2;s<L.len;s+=step){const[x,y,tx,ty]=metroAt(s,0);if(!roadClear(x,y,-SW))continue;chunks[Math.min(chunks.length-1,Math.floor(s/MDS/CH))].pil.push([x,y,Math.atan2(ty,tx)]);}
  // съезд в тупике: S-образная кривая с пути на путь (её рельсы и шпалы)
  const xo=new Path2D(),xr=new Path2D();
  {const curve=(off)=>{const p=new Path2D();for(let s=L.x0;s<=L.x1+.1;s+=MDS){const q=metroAt(s,metroSide(-1,s)*ht+off);s>L.x0?p.lineTo(q[0],q[1]):p.moveTo(q[0],q[1]);}return p;};
    xo.addPath(curve(0));xr.addPath(curve(-rail));xr.addPath(curve(rail));}
  // станции: настил шире пути, по платформе с каждой стороны, навесы
  const quad=(s0,s1,o0,o1)=>{const p=new Path2D();for(let s=s0;s<=s1+.1;s+=MDS){const q=metroAt(s,o0);s>s0?p.lineTo(q[0],q[1]):p.moveTo(q[0],q[1]);}
    for(let s=s1;s>=s0-.1;s-=MDS){const q=metroAt(s,o1);p.lineTo(q[0],q[1]);}p.closePath();return p;};
  const line=(s0,s1,off)=>{const p=new Path2D();for(let s=s0;s<=s1+.1;s+=MDS){const q=metroAt(s,off);s>s0?p.lineTo(q[0],q[1]):p.moveTo(q[0],q[1]);}return p;};
  const pin=ht+M.trainW/2+.25*DATA_PXM,pout=pin+M.platW;
  const stations=L.st.map(S=>{const a=S.s-M.platL/2,b=S.s+M.platL/2,[cx,cy,tx,ty]=metroAt(S.s,0);
    const o={...S,x:cx,y:cy,ang:Math.atan2(ty,tx),deck:quad(a-2*DATA_PXM,b+2*DATA_PXM,-pout-.6*DATA_PXM,pout+.6*DATA_PXM),plat:[],edge:new Path2D(),canopy:[],ribs:new Path2D(),stripe:new Path2D(),lamps:[]};
    for(const sg of[-1,1]){o.plat.push(quad(a,b,sg*pin,sg*pout));o.edge.addPath(line(a,b,sg*(pin+.3*DATA_PXM)));
      o.canopy.push(quad(a+3*DATA_PXM,b-3*DATA_PXM,sg*(pin-.2*DATA_PXM),sg*(pout+.5*DATA_PXM)));
      o.stripe.addPath(line(a+3*DATA_PXM,b-3*DATA_PXM,sg*(pout+.2*DATA_PXM)));
      for(let s=a+5*DATA_PXM;s<=b-5*DATA_PXM;s+=4*DATA_PXM){const p=metroAt(s,sg*(pin-.2*DATA_PXM)),q=metroAt(s,sg*(pout+.5*DATA_PXM));o.ribs.moveTo(p[0],p[1]);o.ribs.lineTo(q[0],q[1]);}
      for(let s=a+M.plat.step/2;s<b;s+=M.plat.step)o.lamps.push(metroAt(s,sg*(pin+pout)/2));}
    return o;});
  return{chunks,xo,xr,stations,ht,pin,pout};})();

// ---------- ПОЕЗДА ----------
const trains=[];
let metroSpawnT=0,metroFade=1;
function metroStops(dir){const L=MLINE,h=L.trainL/2;
  return dir>0?[...L.st.map(S=>({s:S.s+h,dwell:true})),{s:L.tail,rev:true}]
              :L.st.slice().reverse().map(S=>({s:S.s-h,dwell:true}));}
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
  const p=player.car||player,under=metroNear(p.x,p.y)<METRO_GEO.pout+METRO.deckW*.3&&!(player.car&&heliAloft(player.car));
  metroFade+=((under?METRO.fade:1)-metroFade)*Math.min(1,dt*6);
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
// поезда уже ходят, когда игрок впервые видит линию: прогоняем расписание вперёд
if(MLINE){for(let i=0;i<1500*4;i++)updateMetro(.25);metroFade=1;}

// ---------- РИСОВАНИЕ ----------
// поднятый слой: всё, что нарисовано внутри, сдвинуто от камеры как предмет на высоте h метров
function metroLift(h,fn){const k=metroK(h);ctx.save();ctx.translate(cam.x,cam.y);ctx.scale(1+k,1+k);ctx.translate(-cam.x,-cam.y);fn();ctx.restore();}
const metroUp=(x,y,h)=>{const k=metroK(h);return[x+(x-cam.x)*k,y+(y-cam.y)*k];};
function metroVis(L,Rr,Tp,B){const m=900;return METRO_GEO.chunks.filter(c=>c.x1>L-m&&c.x0<Rr+m&&c.y1>Tp-m&&c.y0<B+m);}
function metroStVis(L,Rr,Tp,B){const m=1200;return METRO_GEO.stations.filter(S=>S.x>L-m&&S.x<Rr+m&&S.y>Tp-m&&S.y<B+m);}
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
  // опоры: от земли до низа пролёта
  ctx.lineCap='butt';
  for(const c of C)for(const[x,y,a]of c.pil){const[ux,uy]=metroUp(x,y,h-1.2),ca=Math.cos(a),sa=Math.sin(a),w=M.deckW*.32;
    ctx.strokeStyle='#73777c';ctx.lineWidth=M.pillarW;
    ctx.beginPath();ctx.moveTo(x-sa*w,y+ca*w);ctx.lineTo(ux-sa*w,uy+ca*w);ctx.moveTo(x+sa*w,y-ca*w);ctx.lineTo(ux+sa*w,uy-ca*w);ctx.stroke();   // две стойки
    ctx.fillStyle='#5f6368';ctx.fillRect(x-sa*w-M.pillarW*.6,y+ca*w-M.pillarW*.6,M.pillarW*1.2,M.pillarW*1.2);ctx.fillRect(x+sa*w-M.pillarW*.6,y-ca*w-M.pillarW*.6,M.pillarW*1.2,M.pillarW*1.2);}
  ctx.globalAlpha=metroFade;ctx.lineJoin='round';
  // пролётное строение: бок (ниже) и верх
  metroLift(h-1.3,()=>{ctx.strokeStyle='#5b5f64';ctx.lineWidth=M.deckW;for(const c of C)ctx.stroke(c.mid);ctx.fillStyle='#5b5f64';for(const S of SS)ctx.fill(S.deck);});
  metroLift(h,()=>{
    ctx.strokeStyle='#8e9296';ctx.lineWidth=M.deckW;for(const c of C)ctx.stroke(c.mid);
    ctx.fillStyle='#8e9296';for(const S of SS)ctx.fill(S.deck);
    ctx.strokeStyle='#a9acaf';ctx.lineWidth=M.deckW-1.2*DATA_PXM;for(const c of C)ctx.stroke(c.mid);     // парапет — кант по краям
    for(const S of SS){ctx.fillStyle='#cfccc4';for(const p of S.plat)ctx.fill(p);                         // платформы, жёлтая полоса у края
      ctx.strokeStyle='#e8bf2e';ctx.lineWidth=.4*DATA_PXM;ctx.stroke(S.edge);}
    ctx.strokeStyle='#6a625a';ctx.lineWidth=2.9*DATA_PXM;for(const c of C)for(const p of c.tr)ctx.stroke(p);ctx.stroke(G.xo);   // щебень
    ctx.setLineDash([.32*DATA_PXM,.38*DATA_PXM]);ctx.strokeStyle='#4b4038';ctx.lineWidth=2.5*DATA_PXM;                         // шпалы
    for(const c of C)for(const p of c.tr)ctx.stroke(p);ctx.stroke(G.xo);ctx.setLineDash([]);
    ctx.strokeStyle='#c4c9ce';ctx.lineWidth=.28*DATA_PXM;for(const c of C)ctx.stroke(c.rails);ctx.stroke(G.xr);                // рельсы
    {const[ex,ey,tx,ty]=metroAt(MLINE.len,0);ctx.fillStyle='#c8332b';                                                         // упоры в конце тупиков
      for(const sg of[-1,1]){const x=ex-ty*sg*G.ht,y=ey+tx*sg*G.ht;ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(ty,tx));ctx.fillRect(-.6*DATA_PXM,-1.4*DATA_PXM,1.2*DATA_PXM,2.8*DATA_PXM);ctx.restore();}}
    for(const tr of TV)drawTrainShadow(tr);
  });
  metroLift(h+3.4,()=>{for(const tr of TV)drawTrain(tr);});
  // навесы платформ с полосой цвета линии, знак «М» и название станции
  metroLift(h+M.canopyH,()=>{
    for(const S of SS){ctx.fillStyle='rgba(206,222,236,.78)';for(const p of S.canopy)ctx.fill(p);
      ctx.strokeStyle='rgba(90,104,118,.85)';ctx.lineWidth=.3*DATA_PXM;ctx.stroke(S.ribs);for(const p of S.canopy)ctx.stroke(p);
      ctx.strokeStyle=MLINE.color;ctx.lineWidth=.7*DATA_PXM;ctx.stroke(S.stripe);
      drawMetroSign(S);}
  });
  ctx.globalAlpha=1;ctx.lineJoin='miter';
  metroNightLights(TV,SS);
}
// табличка над станцией: красная «М» и название — вдоль пути, буквами вверх
function drawMetroSign(S){const G=METRO_GEO,flip=Math.cos(S.ang)<0,a=S.ang+(flip?PI:0),name=t('metro.'+S.id);
  for(const sg of[-1,1]){const[x,y]=metroAt(S.s,sg*(G.pin+G.pout)/2);ctx.save();ctx.translate(x,y);ctx.rotate(a);
    ctx.font='800 '+Math.round(1.5*DATA_PXM)+'px system-ui';const tw=ctx.measureText(name).width,bw=tw+4.2*DATA_PXM,bh=2.4*DATA_PXM;
    ctx.fillStyle='#f6f7f8';ctx.strokeStyle='#26313c';ctx.lineWidth=.25*DATA_PXM;rr(-bw/2,-bh/2,bw,bh,.5*DATA_PXM);ctx.fill();ctx.stroke();
    const mx=-bw/2+1.5*DATA_PXM;ctx.fillStyle='#d9232e';ctx.beginPath();ctx.arc(mx,0,.95*DATA_PXM,0,7);ctx.fill();
    ctx.fillStyle='#fff';ctx.font='900 '+Math.round(1.25*DATA_PXM)+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('M',mx,.08*DATA_PXM);
    ctx.fillStyle='#1d2630';ctx.font='800 '+Math.round(1.5*DATA_PXM)+'px system-ui';ctx.textAlign='left';ctx.fillText(name,mx+1.4*DATA_PXM,.1*DATA_PXM);
    ctx.textBaseline='alphabetic';ctx.restore();}}
// секции поезда: [центр x, y, угол, длина] от головы к хвосту
function trainSecs(tr){const M=METRO,L=MLINE,out=[],ht=METRO_GEO.ht;
  for(let i=0;i<M.secs;i++){const sf=tr.s-tr.dir*i*(M.secL+L.gap),sb=sf-tr.dir*M.secL,
      f=metroAt(sf,metroSide(tr.dir,sf)*ht),b=metroAt(sb,metroSide(tr.dir,sb)*ht);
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
      for(let k=0;k<3;k++)ctx.fillRect(-l/2+l*(k+.5)/3-.7*P,w/2-.25*P,1.4*P,.4*P);}   // правостороннее движение, платформы снаружи — всегда справа по ходу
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
  for(const tr of TV){const S=trainSecs(tr),[x,y,a,l]=S[0],[fx,fy]=metroUp(x+Math.cos(a)*l/2,y+Math.sin(a)*l/2,hh);
    addLight(fx,fy,M.head.r,M.head.col,.9,a,M.head.spread);
    for(const[sx,sy]of S){const[ux,uy]=metroUp(sx,sy,hh);addLight(ux,uy,M.win.r,M.win.col,.55);}}
  for(const S of SS)for(const q of S.lamps){const[ux,uy]=metroUp(q[0],q[1],M.h+M.canopyH);addLight(ux,uy,M.plat.r,M.plat.col,.7);}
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
