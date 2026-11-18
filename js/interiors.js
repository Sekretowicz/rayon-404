// «Район 404» — интерьеры зданий: стены, двери, окна, полы, мебель.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
// План дома рисует редактор editor/building.html и хранит в maps/<карта>.interiors.json (формат — editor/spec/INTERIORS.md),
// каталог стен, проёмов, полов и мебели — data/interiors.json. Дом получает план по id здания карты (b.id).
// Играется первый этаж (floors[0]). Что делает план с домом:
//  · дом становится «полым» (b.hollow из world/collision.js): для людей твёрдые стены и мебель, проёмы дверей свободны, для машин дом сплошной;
//  · дом рисуется заново (drawInterior): пол, стены с параллаксом, окна, двери, мебель — а крыша тает, когда игрок внутри;
//  · светильники под потолком светят ночью.
// Координаты плана — метры в осях дома: (0, 0) — центр, +x вдоль ширины, +y вдоль глубины (как у footprint в CityMap).
'use strict';
const INTCAT=DATA.interiors;
nums(INTCAT.view,['roof_alpha','roof_fade_s','wall_lift','floor_alpha'],'interiors.json › view');
const INTB=[];                                      // дома с планом
const hex3=h=>{const n=parseInt(String(h).slice(1,7),16)||0;return[n>>16&255,n>>8&255,n&255];};

// собрать для дома b план pl: твёрдые отрезки, нарезка стен по проёмам, предметы
function interiorBuild(b,pl){
  const fl=pl.floors&&pl.floors[0];if(!fl)return;
  const ca=Math.cos(b.a),sa=Math.sin(b.a),w=(x,y)=>[b.cx+(ca*x-sa*y)*PXM,b.cy+(sa*x+ca*y)*PXM];
  const I={b,walls:[],glass:[],doors:[],rooms:[],items:[],lamps:[],roofA:1},segs=[];
  const solid=(p,q,m)=>segs.push({x1:p[0],y1:p[1],x2:q[0],y2:q[1],m:Math.max(m,.6)});
  for(const wl of fl.walls||[]){
    const S=INTCAT.walls[wl.style]||INTCAT.walls.inner,L=Math.hypot(wl.b[0]-wl.a[0],wl.b[1]-wl.a[1]);if(L<.05)continue;
    const ux=(wl.b[0]-wl.a[0])/L,uy=(wl.b[1]-wl.a[1])/L,at=s=>w(wl.a[0]+ux*s,wl.a[1]+uy*s),th=S.thick_m*PXM,outer=wl.style==='outer';
    // проёмы по порядку вдоль стены; кусок между ними — стена, сам проём — окно (твёрдое, стекло) или дверь / пустота
    const ops=(wl.open||[]).map(o=>{const O=INTCAT.openings[o.kind]||INTCAT.openings.door,ww=o.w??O.w_m,c=o.t*L;return{O,s0:Math.max(0,c-ww/2),s1:Math.min(L,c+ww/2)};}).sort((p,q)=>p.s0-q.s0);
    let s=0;const piece=(s0,s1,list)=>{if(s1-s0<.03)return;const p=at(s0),q=at(s1);list.push({p,q,th,S,outer});};
    for(const o of ops){piece(s,o.s0,I.walls);
      if(o.O.draw==='window'){piece(o.s0,o.s1,I.glass);}
      else if(o.O.draw==='door')I.doors.push({p:at(o.s0),q:at(o.s1),th,col:o.O.color});
      s=Math.max(s,o.s1);}
    piece(s,L,I.walls);
    // твёрдое: стена и окна целиком, двери и проёмы — нет
    let u0=0;for(const o of ops){if(o.O.solid)continue;if(o.s0>u0)solid(at(u0),at(o.s0),th/2);u0=Math.max(u0,o.s1);}if(u0<L)solid(at(u0),at(L),th/2);
  }
  for(const r of fl.rooms||[]){const F=INTCAT.floors[r.floor]||INTCAT.floors[INTCAT.default_floor];I.rooms.push({rect:r.rect,F});}
  for(const it of fl.items||[]){const D=INTCAT.items[it.id];if(!D)continue;
    const rot=(it.rot||0)*PI/180,p=w(it.x,it.y);I.items.push({D,x:p[0],y:p[1],a:b.a+rot,ceil:!!D.ceiling});
    if(D.light)I.lamps.push({x:p[0],y:p[1],r:D.light.radius_m*PXM,col:hex3(D.light.color),k:D.light.intensity});
    if(D.solid){                                       // твёрдая мебель — капсула по длинной оси
      const[W2,H2]=D.size_m,lg=Math.max(W2,H2),sh=Math.min(W2,H2),half=(lg-sh)/2,ax=W2>=H2?[1,0]:[0,1],c2=Math.cos(rot),s2=Math.sin(rot);
      const loc=k=>w(it.x+(ax[0]*k*c2-ax[1]*k*s2),it.y+(ax[0]*k*s2+ax[1]*k*c2));solid(loc(-half),loc(half),sh/2*PXM-.4);}}
  const P=new Path2D();b.pts.forEach((q,i)=>i?P.lineTo(q[0]-b.cx,q[1]-b.cy):P.moveTo(q[0]-b.cx,q[1]-b.cy));P.closePath();I.path=P;
  I.floorF=INTCAT.floors[pl.floor||INTCAT.default_floor]||INTCAT.floors[INTCAT.default_floor];
  b.hollow={segs,gaps:[],car:true};b.interior=I;INTB.push(I);
}
if(window.INTERIORS_DOC&&window.INTERIORS_DOC.format==='r404-interiors'){
  const doc=window.INTERIORS_DOC;let n=0;
  for(const b of buildings){const pl=b.id&&doc.buildings&&doc.buildings[b.id];if(!pl)continue;
    try{interiorBuild(b,pl);n++;}catch(e){console.warn('Интерьер '+b.id+': '+e.message);}}
  if(n){CHUNKS.clear();chLast=null;}                  // маска твёрдых клеток строилась без планов
}

// ---------- шаг: крыша тает, пока игрок внутри ----------
let intLit=false;
function updInteriors(){
  if(!INTB.length)return;
  if(!intLit){intLit=true;LIGHT_SOURCES.push(()=>{for(const I of INTB){const b=I.b;if(Math.abs(b.cx-cam.x)>W/2||Math.abs(b.cy-cam.y)>W/2)continue;
    for(const l of I.lamps)addLight(l.x,l.y,l.r,l.col,l.k);}});}
  const V=INTCAT.view,fade=dt/V.roof_fade_s;
  for(const I of INTB){const b=I.b,near=Math.abs(player.x-b.cx)<b.rad+40&&Math.abs(player.y-b.cy)<b.rad+40,
    inside=near&&state==='play'&&inPoly(b.pts,player.x,player.y);
    I.roofA=clamp(I.roofA+(inside?-fade:fade),V.roof_alpha,1);}
}

// ---------- рисование ----------
// выпуклая оболочка (цепочка Эндрю): тянем стену от основания к верху одним многоугольником
function hull8(P){P=P.slice().sort((a,c)=>a[0]-c[0]||a[1]-c[1]);const cr=(o,a,c)=>(a[0]-o[0])*(c[1]-o[1])-(a[1]-o[1])*(c[0]-o[0]),H=[];
  for(const k of[0,1]){const st=[];for(const q of k?P.slice().reverse():P){while(st.length>=2&&cr(st[st.length-2],st[st.length-1],q)<=0)st.pop();st.push(q);}st.pop();H.push(...st);}return H;}
function wallQuad(p,q,th,ox,oy){const dx=q[0]-p[0],dy=q[1]-p[1],L=Math.hypot(dx,dy)||1,nx=-dy/L*th/2,ny=dx/L*th/2,B=[[p[0]+nx,p[1]+ny],[q[0]+nx,q[1]+ny],[q[0]-nx,q[1]-ny],[p[0]-nx,p[1]-ny]];
  return{B,T:B.map(c=>[c[0]+ox,c[1]+oy])};}
function drawItem(it){
  ctx.save();ctx.translate(it.x,it.y);ctx.rotate(it.a);ctx.scale(PXM,PXM);const C=it.D.colors;
  for(const d of it.D.draw){const f=d.fill&&(d.fill[0]==='$'?C[d.fill.slice(1)]:d.fill),sk=d.stroke&&(d.stroke[0]==='$'?C[d.stroke.slice(1)]:d.stroke);
    if(d.rect){const[x,y,w,h]=d.rect;if(f){ctx.fillStyle=f;ctx.beginPath();if(d.r&&ctx.roundRect)ctx.roundRect(x-w/2,y-h/2,w,h,d.r);else ctx.rect(x-w/2,y-h/2,w,h);ctx.fill();}}
    else if(d.circle){const[x,y,r]=d.circle;if(f){ctx.fillStyle=f;ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fill();}}
    else if(d.line){ctx.strokeStyle=sk||f||'#000';ctx.lineWidth=d.lw||.1;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(d.line[0],d.line[1]);ctx.lineTo(d.line[2],d.line[3]);ctx.stroke();}}
  ctx.restore();}
// пол комнаты: заливка и рисунок (паркет — доски, плитка — клетка)
function drawFloorRect(F,x0,y0,x1,y1){
  ctx.fillStyle=F.color;ctx.fillRect(x0,y0,x1-x0,y1-y0);if(F.pattern==='none')return;
  ctx.save();ctx.beginPath();ctx.rect(x0,y0,x1-x0,y1-y0);ctx.clip();ctx.strokeStyle=F.line;ctx.lineWidth=.7;ctx.beginPath();
  const st=F.pattern==='tiles'?10:7;for(let x=Math.ceil(x0/st)*st;x<x1;x+=st){ctx.moveTo(x,y0);ctx.lineTo(x,y1);}
  if(F.pattern==='tiles')for(let y=Math.ceil(y0/st)*st;y<y1;y+=st){ctx.moveTo(x0,y);ctx.lineTo(x1,y);}
  ctx.stroke();ctx.restore();}
function drawInterior(b){
  const I=b.interior,V=INTCAT.view,kk=.075*b.hgt,ox=(b.cx-cam.x)*kk,oy=(b.cy-cam.y)*kk,ra=I.roofA,ca=Math.cos(b.a),sa=Math.sin(b.a);
  // пол: общий по контуру, поверх — комнаты (в осях дома)
  ctx.save();ctx.translate(b.cx,b.cy);ctx.clip(I.path);ctx.globalAlpha=V.floor_alpha;
  ctx.fillStyle=I.floorF.color;ctx.fillRect(-b.rad,-b.rad,2*b.rad,2*b.rad);ctx.rotate(b.a);
  for(const r of I.rooms){const[x0,y0,x1,y1]=r.rect;drawFloorRect(r.F,x0*PXM,y0*PXM,x1*PXM,y1*PXM);}
  ctx.restore();
  // двери (порог) и мебель на полу
  for(const d of I.doors){ctx.strokeStyle=d.col;ctx.lineWidth=d.th*.9;ctx.globalAlpha=.9;ctx.beginPath();ctx.moveTo(d.p[0],d.p[1]);ctx.lineTo(d.q[0],d.q[1]);ctx.stroke();ctx.globalAlpha=1;}
  for(const it of I.items)if(!it.ceil)drawItem(it);
  // стены: сначала боковины (одним цветом по стилю), потом верхушки; наружные поднимаются до крыши, внутренние — на wall_lift от неё
  const buckets=new Map(),tops=[];
  for(const q of I.walls){const k=q.outer?1:V.wall_lift,g=wallQuad(q.p,q.q,q.th,ox*k,oy*k),h=hull8(g.B.concat(g.T));
    const key=q.S.color;let a=buckets.get(key);if(!a)buckets.set(key,a=[]);a.push(h);tops.push({T:g.T,col:q.S.top});}
  for(const[col,list]of buckets){ctx.fillStyle=col;ctx.beginPath();for(const h of list){h.forEach((c,i)=>i?ctx.lineTo(c[0],c[1]):ctx.moveTo(c[0],c[1]));ctx.closePath();}ctx.fill('nonzero');}
  for(const q of I.glass){const k=q.outer?1:V.wall_lift,g=wallQuad(q.p,q.q,q.th,ox*k,oy*k),h=hull8(g.B.concat(g.T));
    ctx.fillStyle='rgba(159,212,232,.55)';ctx.beginPath();h.forEach((c,i)=>i?ctx.lineTo(c[0],c[1]):ctx.moveTo(c[0],c[1]));ctx.closePath();ctx.fill();
    ctx.strokeStyle='#e8f6fb';ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(g.T[0][0],g.T[0][1]);ctx.lineTo(g.T[1][0],g.T[1][1]);ctx.stroke();}
  for(const tp of tops){ctx.fillStyle=tp.col;ctx.beginPath();tp.T.forEach((c,i)=>i?ctx.lineTo(c[0],c[1]):ctx.moveTo(c[0],c[1]));ctx.closePath();ctx.fill();}
  for(const it of I.items)if(it.ceil)drawItem(it);
  // крыша (тает, когда игрок внутри)
  if(ra>.01){ctx.save();ctx.globalAlpha=ra;ctx.translate(b.cx+ox,b.cy+oy);ctx.fillStyle=b.roof;ctx.fill(I.path);ctx.clip(I.path);
    ctx.strokeStyle=b.edge;ctx.lineWidth=10;ctx.lineJoin='round';ctx.stroke(I.path);ctx.restore();if(b.hosp!==undefined)hospRoof(b,ox,oy);}
}
