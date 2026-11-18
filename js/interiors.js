// «Район 404» — интерьеры и площадки: уровни, стены, двери, лестницы, мебель, триггеры (разбор, коллизии, рисование).
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
// План рисует редактор editor/building.html и хранит в maps/<карта>.interiors.json (формат — editor/spec/INTERIORS.md),
// каталог стен, проёмов, полов, мебели, лестниц, действий и заготовок триггеров — data/interiors.json.
// Что есть в файле планов:
//  · buildings{id здания} — план внутри здания карты; sites{id} — площадка вне зданий: на земле, на эстакаде метро (anchor.metro)
//    или в произвольной точке (anchor.at). Всё это — «площадка» I (INT_SITES) с системой координат F: метры карты, (0, 0) — якорь,
//    +x вдоль ширины / оси, +y вглубь (как у footprint в CityMap).
//  · у площадки несколько уровней (levels[], z — высота в метрах). Земля (z = 0) — как раньше: дом полый (b.hollow из
//    world/collision.js), для людей твёрдые стены и мебель, для машин дом сплошной. Выше — настилы (addDeck из world/levels.js) по
//    плитам перекрытия (комнатам), на них стены и мебель (deck.segs); лестницы, пандусы и эскалаторы — переходы (addRamp).
//  · двери с uid или auto — управляемые: открыты / закрыты (твёрдые), открывает триггер (действие door) или сам подходящий человек.
//  · триггеры и действия — js/triggers.js.
// Что не умеют площадки: машины не заезжают на уровни выше земли; стены площадок без здания на земле не держат машины.
'use strict';
const INTCAT=DATA.interiors;
nums(INTCAT.view,['roof_alpha','roof_fade_s','wall_lift','floor_alpha'],'interiors.json › view');
nums(INTCAT.doors,['auto_m','open_s','close_delay_s'],'interiors.json › doors');
nums(INTCAT.levels,['height_m'],'interiors.json › levels');
const INT_SITES=[];                                 // все площадки с планом
const INT_DOORS=new Map(),INT_ITEMS=new Map();      // uid → управляемая дверь / предмет с uid (свет, механизм)
let intDebug=false;                                 // в консоли intDebug=true — показать зоны триггеров, двери и якоря
const hex3=h=>{const n=parseInt(String(h).slice(1,7),16)||0;return[n>>16&255,n>>8&255,n&255];};
const INT_EPS=.5;                                   // открытая наполовину дверь уже проходима

// система координат площадки: метры карты → мир (px) и обратно
function intFrame(cx,cy,a){const ca=Math.cos(a),sa=Math.sin(a);
  return{cx,cy,a,ca,sa,w:(x,y)=>[cx+(ca*x-sa*y)*PXM,cy+(sa*x+ca*y)*PXM],loc:(px,py)=>{const dx=(px-cx)/PXM,dy=(py-cy)/PXM;return[dx*ca+dy*sa,-dx*sa+dy*ca];}};}
// уровни плана; старый формат (floors без z) — этажи по высоте level.height_m
const intLevels=pl=>(pl.levels||pl.floors||[]).map((L,i)=>Object.assign({z:i*INTCAT.levels.height_m},L));

// собрать площадку: F — система координат, b — здание карты или null, pl — план, id — ключ в файле
function intBuild(id,pl,F,b){
  const levels=intLevels(pl);if(!levels.length)return null;
  const I={id,pl,F,b,levels:[],roofA:1,rad:0,trigs:[],bb:[1e18,1e18,-1e18,-1e18],name:pl.name||id,gsegs:[],ramps:[],decks:[]};
  const upd=p=>{I.bb=[Math.min(I.bb[0],p[0]),Math.min(I.bb[1],p[1]),Math.max(I.bb[2],p[0]),Math.max(I.bb[3],p[1])];};
  levels.forEach((L,li)=>{
    const V={i:li,z:L.z,name:L.name,walls:[],glass:[],doors:[],ctl:[],rooms:[],items:[],lamps:[],stairs:[],segs:[],slabs:[],bind:L.bind||null,src:L};
    const solid=(p,q,m,dr)=>{const g={x1:p[0],y1:p[1],x2:q[0],y2:q[1],m:Math.max(m,.6)};if(dr)g.dr=dr;V.segs.push(g);return g;};
    for(const wl of L.walls||[]){
      const S=INTCAT.walls[wl.style]||INTCAT.walls.inner,len=Math.hypot(wl.b[0]-wl.a[0],wl.b[1]-wl.a[1]);if(len<.05)continue;
      const ux=(wl.b[0]-wl.a[0])/len,uy=(wl.b[1]-wl.a[1])/len,at=s=>F.w(wl.a[0]+ux*s,wl.a[1]+uy*s),th=S.thick_m*PXM,outer=wl.style==='outer';
      upd(at(0));upd(at(len));
      const ops=(wl.open||[]).map(o=>{const O=INTCAT.openings[o.kind]||INTCAT.openings.door,ww=o.w??O.w_m,c=o.t*len;return{o,O,s0:Math.max(0,c-ww/2),s1:Math.min(len,c+ww/2)};}).sort((p,q)=>p.s0-q.s0);
      let s=0;const piece=(s0,s1,list)=>{if(s1-s0<.03)return;list.push({p:at(s0),q:at(s1),th,S,outer});};
      for(const o of ops){piece(s,o.s0,V.walls);
        if(o.O.draw==='window')piece(o.s0,o.s1,V.glass);
        else if(o.O.draw==='door'||o.o.uid||o.o.auto){
          const ctl=o.o.uid||o.o.auto,D={uid:o.o.uid||null,p:at(o.s0),q:at(o.s1),th,col:o.O.color,open:1,want:o.o.start==='open'?1:0,
            locked:!!o.o.locked,auto:!!o.o.auto,ctl:!!ctl,I,V,z:V.z,hold:0,kind:o.O.draw};
          D.c=[(D.p[0]+D.q[0])/2,(D.p[1]+D.q[1])/2];
          if(ctl){D.open=D.want;D.seg=solid(D.p,D.q,th/2,D);V.ctl.push(D);if(D.uid)INT_DOORS.set(D.uid,D);}
          V.doors.push(D);}
        s=Math.max(s,o.s1);}
      piece(s,len,V.walls);
      // твёрдое: стена, окна; двери и проёмы — нет (управляемая дверь — отдельным отрезком выше)
      let u0=0;for(const o of ops){if(o.O.solid){continue;}if(o.s0>u0)solid(at(u0),at(o.s0),th/2);u0=Math.max(u0,o.s1);}if(u0<len)solid(at(u0),at(len),th/2);
    }
    for(const r of L.rooms||[]){const F0=INTCAT.floors[r.floor]||INTCAT.floors[INTCAT.default_floor];V.rooms.push({rect:r.rect,F:F0});
      if(V.z>.2&&r.slab!==false)V.slabs.push(r.rect);}
    if(V.z>.2&&!V.slabs.length&&b&&!V.bind)V.slabs.push(null);           // этаж без комнат — плита по всему контуру здания
    for(const it of L.items||[]){const D=INTCAT.items[it.id];if(!D)continue;
      const rot=(it.rot||0)*PI/180,p=F.w(it.x,it.y),o={D,x:p[0],y:p[1],a:F.a+rot,ceil:!!D.ceiling,on:it.off?false:true,uid:it.uid||null,V};upd(p);V.items.push(o);
      if(o.uid)INT_ITEMS.set(o.uid,o);
      if(D.light)V.lamps.push({o,x:p[0],y:p[1],r:D.light.radius_m*PXM,col:hex3(D.light.color),k:D.light.intensity});
      if(D.solid){const[w2,h2]=D.size_m,lg=Math.max(w2,h2),sh=Math.min(w2,h2),half=(lg-sh)/2,ax=w2>=h2?[1,0]:[0,1],c2=Math.cos(rot),s2=Math.sin(rot);
        const loc=k=>F.w(it.x+(ax[0]*k*c2-ax[1]*k*s2),it.y+(ax[0]*k*s2+ax[1]*k*c2));solid(loc(-half),loc(half),sh/2*PXM-.4);}}
    for(const st of L.stairs||[])V.stairs.push(st);
    I.levels.push(V);
    for(const tr of L.triggers||[])I.trigs.push(intTrigger(I,V,tr));
  });
  I.floorF=INTCAT.floors[pl.floor||INTCAT.default_floor]||INTCAT.floors[INTCAT.default_floor];
  I.rad=Math.max(80,Math.hypot(I.bb[2]-I.bb[0],I.bb[3]-I.bb[1])/2);I.cx=(I.bb[0]+I.bb[2])/2;I.cy=(I.bb[1]+I.bb[3])/2;
  if(b){const P=new Path2D();b.pts.forEach((q,i)=>i?P.lineTo(q[0]-b.cx,q[1]-b.cy):P.moveTo(q[0]-b.cx,q[1]-b.cy));P.closePath();I.path=P;I.rad=b.rad;I.cx=b.cx;I.cy=b.cy;I.bb=[b.cx-b.rad,b.cy-b.rad,b.cx+b.rad,b.cy+b.rad];}
  // настилы и переходы выше земли
  for(const V of I.levels){
    if(V.z>.2&&!V.bind)for(const rc of V.slabs){
      const poly=rc?[[rc[0],rc[1]],[rc[2],rc[1]],[rc[2],rc[3]],[rc[0],rc[3]]].map(q=>F.w(q[0],q[1])):b.pts.map(q=>q.slice());
      V.slabPolys=(V.slabPolys||[]);V.slabPolys.push(poly);
      I.decks.push(addDeck({poly,z:V.z,kind:'floor',edge:'rail',segs:V.segs,int:I,lvl:V.i}));}
    for(const st of V.stairs){const to=I.levels[st.to];if(!to)continue;const ST=INTCAT.stairs[st.kind]||INTCAT.stairs.stairs;
      const r=addRamp({a:F.w(st.a[0],st.a[1]),b:F.w(st.b[0],st.b[1]),w:(st.w??ST.w_m)*PXM,z0:V.z,z1:to.z,kind:st.kind==='escalator'?'escalator':st.kind==='ramp'?'ramp':'stairs',
        speed:st.kind==='escalator'?(ST.speed_mps||.75)*PXM:0,dir:st.kind==='escalator'?(st.dir<0?-1:1):0,int:I});
      st.ramp=r;I.ramps.push(r);upd(r.a);upd(r.b);}}
  // земля: дом — полый (для людей твёрдые стены, для машин сплошной), площадка без дома — точечная проверка INT_SOLID
  const G=I.levels.find(V=>V.z<=.2&&!V.bind);
  if(G){if(b)b.hollow={segs:G.segs,gaps:[],car:true};else I.gsegs=G.segs;}
  if(b){b.interior=I;}
  INT_SITES.push(I);return I;
}

// ---------- загрузка файла планов ----------
function intLoad(){
  const doc=window.INTERIORS_DOC;if(!doc||doc.format!=='r404-interiors')return;
  let n=0;
  for(const b of buildings){const pl=b.id&&doc.buildings&&doc.buildings[b.id];if(!pl)continue;
    try{if(intBuild(b.id,pl,intFrame(b.cx,b.cy,b.a),b))n++;}catch(e){console.warn('Интерьер '+b.id+': '+e.message);}}
  for(const id in doc.sites||{}){const pl=doc.sites[id],an=pl.anchor||{};
    try{
      if(an.metro){intPending.push({id,pl});continue;}                      // метро строится позже (metro.js): площадка ждёт станцию
      if(!an.at)throw new Error('нет anchor.at / anchor.metro');
      if(intBuild(id,pl,intFrame(an.at[0]*PXM,an.at[1]*PXM,(an.rot||0)*PI/180),null))n++;
    }catch(e){console.warn('Площадка '+id+': '+e.message);}}
  if(n){CHUNKS.clear();chLast=null;}                                       // маска твёрдых клеток строилась без планов
}
const intPending=[];                                // площадки метро, ждущие метро-геометрию
intLoad();

// площадка у станции метро: система координат — ось станции (u вдоль пути, v вбок), уровень с bind='metro' садится на настил платформы
function intLate(){
  if(!intPending.length||typeof METRO_GEO==='undefined'||!METRO_GEO)return;
  for(const q of intPending.splice(0)){
    try{const an=q.pl.anchor,S=METRO_GEO.stations.find(s=>s.id===an.station);if(!S)throw new Error('нет станции «'+an.station+'»');
      const I=intBuild(q.id,q.pl,intFrame(S.x,S.y,S.ang),null);if(!I)continue;I.metro=S;
      for(const V of I.levels)if(V.bind==='metro'&&S.deckLv){S.deckLv.segs=(S.deckLv.segs||[]).concat(V.segs);V.deck=S.deckLv;}
    }catch(e){console.warn('Площадка '+q.id+': '+e.message);}}
}
// все площадки, где точка (x, y) на земле попадает в твёрдое (стены без здания) — для solidPt
INT_SOLID=(x,y)=>{
  for(const I of INT_SITES){if(!I.gsegs.length||x<I.bb[0]-20||x>I.bb[2]+20||y<I.bb[1]-20||y>I.bb[3]+20)continue;
    for(const q of I.gsegs)if((!q.dr||q.dr.open<=INT_EPS)&&segD(x,y,q)<q.m)return true;}
  return false;};

// ---------- шаг ----------
let intLit=false;
function updInteriors(){
  intLate();
  if(!INT_SITES.length)return;
  if(!intLit){intLit=true;LIGHT_SOURCES.push(()=>{for(const I of INT_SITES){if(Math.abs(I.cx-cam.x)>I.rad+W/2||Math.abs(I.cy-cam.y)>I.rad+W/2)continue;
    for(const V of I.levels)for(const l of V.lamps){if(!l.o.on)continue;const p=V.z>0?liftPt(l.x,l.y,V.z):[l.x,l.y];addLight(p[0],p[1],l.r,l.col,l.k);}}});}
  const Vw=INTCAT.view,fade=dt/Vw.roof_fade_s,z=player.z||0;
  for(const I of INT_SITES){
    I.near=Math.hypot(player.x-I.cx,player.y-I.cy)<I.rad+400;
    if(I.b){const b=I.b,inside=I.near&&state==='play'&&inPoly(b.pts,player.x,player.y);I.inside=inside;
      I.roofA=clamp(I.roofA+(inside?-fade:fade),Vw.roof_alpha,1);}
    else I.inside=I.near&&state==='play';
    I.zTop=I.inside?z:0;
  }
  intDoorsTick(dt);
  if(typeof intTriggersTick==='function')intTriggersTick(dt);
}
// двери: двигаются к want; автоматические — открываются, пока рядом человек того же уровня
function intDoorsTick(dt){const C=INTCAT.doors,sp=dt/C.open_s;
  for(const I of INT_SITES){if(!I.near)continue;
    for(const V of I.levels)for(const D of V.ctl){
      if(D.auto&&!D.locked){let near=false;const r=C.auto_m*PXM;
        if(Math.abs((player.z||0)-D.z)<1.5&&Math.hypot(player.x-D.c[0],player.y-D.c[1])<r)near=true;
        if(!near)for(const p of peds)if(Math.abs((p.z||0)-D.z)<1.5&&Math.abs(p.x-D.c[0])<r&&Math.abs(p.y-D.c[1])<r&&Math.hypot(p.x-D.c[0],p.y-D.c[1])<r){near=true;break;}
        if(near){D.want=1;D.hold=C.close_delay_s;}else if(D.hold>0){D.hold-=dt;}else D.want=0;}
      if(D.locked)D.want=0;
      D.open=D.open<D.want?Math.min(D.want,D.open+sp):Math.max(D.want,D.open-sp);}}}
// управлять дверью из кода и триггеров: op — open | close | toggle | lock | unlock
function intDoor(uid,op){const D=INT_DOORS.get(uid);if(!D)return false;
  if(op==='lock')D.locked=true;else if(op==='unlock')D.locked=false;
  else if(op==='open')D.want=D.locked?0:1;else if(op==='close')D.want=0;else D.want=D.locked?0:(D.want?0:1);
  if(!D.auto)D.hold=0;return true;}
function intItem(uid,op){const o=INT_ITEMS.get(uid);if(!o)return false;o.on=op==='on'?true:op==='off'?false:!o.on;return true;}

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
// лестница: плита с ступенями; эскалатор — лента со стрелками
function drawStairs(I,V){for(const st of V.stairs){const r=st.ramp;if(!r)continue;const ST=INTCAT.stairs[st.kind]||INTCAT.stairs.stairs,hw=r.w/2,nx=-r.uy*hw,ny=r.ux*hw;
  ctx.fillStyle=ST.edge;ctx.beginPath();ctx.moveTo(r.a[0]+nx,r.a[1]+ny);ctx.lineTo(r.b[0]+nx,r.b[1]+ny);ctx.lineTo(r.b[0]-nx,r.b[1]-ny);ctx.lineTo(r.a[0]-nx,r.a[1]-ny);ctx.closePath();ctx.fill();
  ctx.strokeStyle=ST.color;ctx.lineWidth=Math.max(1.5,PXM*.12);ctx.beginPath();const n=Math.max(3,Math.round(r.len/(PXM*.3)));
  for(let k=1;k<n;k++){const f=k/n,x=r.a[0]+(r.b[0]-r.a[0])*f,y=r.a[1]+(r.b[1]-r.a[1])*f;ctx.moveTo(x+nx*.85,y+ny*.85);ctx.lineTo(x-nx*.85,y-ny*.85);}ctx.stroke();
  if(r.kind==='escalator'){const e=r.dir>=0?1:0,m=[(r.a[0]+r.b[0])/2,(r.a[1]+r.b[1])/2],d=r.dir>=0?1:-1;ctx.fillStyle='#ffd34d';ctx.beginPath();
    ctx.moveTo(m[0]+r.ux*d*PXM*.7,m[1]+r.uy*d*PXM*.7);ctx.lineTo(m[0]-r.ux*d*PXM*.3+nx*.4,m[1]-r.uy*d*PXM*.3+ny*.4);ctx.lineTo(m[0]-r.ux*d*PXM*.3-nx*.4,m[1]-r.uy*d*PXM*.3-ny*.4);ctx.fill();void e;}}}
// один уровень площадки: пол, двери, мебель, лестницы, стены. ox, oy — сдвиг крыши от камеры (для подъёма стен)
function intDrawLevel(I,V,ox,oy){
  const Vw=INTCAT.view,b=I.b,F=I.F;
  const body=()=>{
    ctx.globalAlpha=Vw.floor_alpha;
    // пол: земля — по контуру здания (если есть), выше — по плитам перекрытия
    if(V.z<=.2&&b){ctx.save();ctx.translate(b.cx,b.cy);ctx.clip(I.path);ctx.fillStyle=I.floorF.color;ctx.fillRect(-b.rad,-b.rad,2*b.rad,2*b.rad);ctx.restore();}
    for(const poly of V.slabPolys||[]){ctx.beginPath();poly.forEach((q,i)=>i?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]));ctx.closePath();ctx.fillStyle=I.floorF.color;ctx.fill();
      ctx.strokeStyle='rgba(0,0,0,.35)';ctx.lineWidth=2;ctx.stroke();}
    ctx.save();ctx.translate(F.cx,F.cy);ctx.rotate(F.a);
    for(const r of V.rooms){const[x0,y0,x1,y1]=r.rect;drawFloorRect(r.F,x0*PXM,y0*PXM,x1*PXM,y1*PXM);}
    ctx.restore();ctx.globalAlpha=1;
    // пороги дверей без управления; управляемые — створка
    for(const d of V.doors){
      if(!d.ctl){ctx.strokeStyle=d.col;ctx.lineWidth=d.th*.9;ctx.globalAlpha=.9;ctx.beginPath();ctx.moveTo(d.p[0],d.p[1]);ctx.lineTo(d.q[0],d.q[1]);ctx.stroke();ctx.globalAlpha=1;continue;}
      const f=1-d.open;if(f<.04)continue;const k=d.locked?INTCAT.doors.locked:INTCAT.doors.leaf;
      ctx.strokeStyle=k;ctx.lineWidth=d.th*1.15;ctx.lineCap='butt';ctx.beginPath();ctx.moveTo(d.p[0],d.p[1]);ctx.lineTo(d.p[0]+(d.q[0]-d.p[0])*f,d.p[1]+(d.q[1]-d.p[1])*f);ctx.stroke();}
    for(const it of V.items)if(!it.ceil)drawItem(it);
    drawStairs(I,V);
    // стены: сначала боковины одним цветом по стилю, потом верхушки; наружные поднимаются до крыши, внутренние — на wall_lift от неё
    const buckets=new Map(),tops=[];
    for(const q of V.walls){const k=q.outer?1:Vw.wall_lift,g=wallQuad(q.p,q.q,q.th,ox*k,oy*k),h=hull8(g.B.concat(g.T));
      const key=q.S.color;let a=buckets.get(key);if(!a)buckets.set(key,a=[]);a.push(h);tops.push({T:g.T,col:q.S.top});}
    for(const[col,list]of buckets){ctx.fillStyle=col;ctx.beginPath();for(const h of list){h.forEach((c,i)=>i?ctx.lineTo(c[0],c[1]):ctx.moveTo(c[0],c[1]));ctx.closePath();}ctx.fill('nonzero');}
    for(const q of V.glass){const k=q.outer?1:Vw.wall_lift,g=wallQuad(q.p,q.q,q.th,ox*k,oy*k),h=hull8(g.B.concat(g.T));
      ctx.fillStyle='rgba(159,212,232,.55)';ctx.beginPath();h.forEach((c,i)=>i?ctx.lineTo(c[0],c[1]):ctx.moveTo(c[0],c[1]));ctx.closePath();ctx.fill();
      ctx.strokeStyle='#e8f6fb';ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(g.T[0][0],g.T[0][1]);ctx.lineTo(g.T[1][0],g.T[1][1]);ctx.stroke();}
    for(const tp of tops){ctx.fillStyle=tp.col;ctx.beginPath();tp.T.forEach((c,i)=>i?ctx.lineTo(c[0],c[1]):ctx.moveTo(c[0],c[1]));ctx.closePath();ctx.fill();}
    for(const it of V.items)if(it.ceil)drawItem(it);
  };
  if(V.z>.2)liftCtx(V.z,body);else body();
  if(V.z>.2)drawLevelPeds(V.z-.2,V.z+INTCAT.levels.height_m);
}
// какие уровни показывать: у дома — до уровня игрока, когда он внутри; у площадки без дома — все
function intShown(I){return I.levels.filter(V=>V.z<=.2||(I.b?I.inside&&V.z<=(player.z||0)+.5:true));}
// вся площадка: уровни снизу вверх, у дома потом тающая крыша
function drawInterior(b){
  const I=b.interior,kk=.075*b.hgt,ox=(b.cx-cam.x)*kk,oy=(b.cy-cam.y)*kk,ra=I.roofA;
  for(const V of intShown(I))intDrawLevel(I,V,ox,oy);
  if(ra>.01){ctx.save();ctx.globalAlpha=ra;ctx.translate(b.cx+ox,b.cy+oy);ctx.fillStyle=b.roof;ctx.fill(I.path);ctx.clip(I.path);
    ctx.strokeStyle=b.edge;ctx.lineWidth=10;ctx.lineJoin='round';ctx.stroke(I.path);ctx.restore();if(b.hosp!==undefined)hospRoof(b,ox,oy);}
  if(intDebug)intDrawDebug(I);
}
// площадки без здания (на земле, на эстакаде метро): после метро, до людей на высоте — вызывает draw() в render/world.js
function drawInteriorSites(L,Rr,Tp,B){
  for(const I of INT_SITES){if(I.b||I.cx+I.rad<L||I.cx-I.rad>Rr||I.cy+I.rad<Tp||I.cy-I.rad>B)continue;
    for(const V of intShown(I))intDrawLevel(I,V,0,0);
    if(intDebug)intDrawDebug(I);}
}
function intDrawDebug(I){
  ctx.save();ctx.lineWidth=2;ctx.font='11px system-ui';
  for(const T of I.trigs){const p=T.z>0?liftPt(T.cx,T.cy,T.z):[T.cx,T.cy];ctx.strokeStyle=T.col;ctx.fillStyle=T.col+'33';
    if(T.circle){ctx.beginPath();ctx.arc(p[0],p[1],T.r,0,7);ctx.fill();ctx.stroke();}
    else{ctx.save();ctx.translate(p[0],p[1]);ctx.rotate(I.F.a);ctx.fillRect(-T.hw,-T.hh,2*T.hw,2*T.hh);ctx.strokeRect(-T.hw,-T.hh,2*T.hw,2*T.hh);ctx.restore();}
    ctx.fillStyle='#fff';ctx.fillText((T.name||T.uid||'')+' ['+T.on+']',p[0]-20,p[1]);}
  for(const V of I.levels)for(const D of V.ctl){ctx.fillStyle=D.open>.5?'#6fd08c':'#ff6b6b';ctx.fillRect(D.c[0]-3,D.c[1]-3,6,6);ctx.fillStyle='#fff';ctx.fillText(D.uid||'auto',D.c[0]+5,D.c[1]);}
  ctx.restore();}

// ---------- выгрузка геометрии станций метро для редактора (node tools/metro_ref.js) ----------
// Координаты — метры карты в осях станции: u вдоль пути (вперёд), v вбок (вправо), как у плана площадки с anchor.metro.
function intMetroRef(){
  if(typeof METRO_GEO==='undefined'||!METRO_GEO)return null;const M=METRO,G=METRO_GEO,L=MLINE,K=1/PXM,out={format:'r404-metro-ref',version:1,map:window.MAP_ID,stations:[]};
  const r2=v=>Math.round(v*100)/100;
  for(const S of G.stations){const F=intFrame(S.x,S.y,S.ang),loc=(x,y)=>F.loc(x,y).map(r2);
    const ID=L.st[S.idx].id;
    out.stations.push({id:ID,x:r2(S.x*K),y:r2(S.y*K),ang_deg:r2(S.ang*180/PI),z:M.h,
      plat:{u0:r2(S.lo*K),u1:r2(S.hi*K),v:r2(G.pw*K)},deck_v:r2((G.pout+M.edge)*K),track_v:r2(L.HT[Math.round(S.s/MDS)]*K),train_w:r2(M.trainW*K),canopy_v:r2(G.cw*K),
      plat_len:r2(M.platL*K),
      escalators:S.ents.filter(e=>e.v).flatMap(e=>[e.up,e.down]).filter(Boolean).map(r=>({a:loc(...r.a),b:loc(...r.b),w:r2(r.w*K),z0:r2(r.z0),z1:r2(r.z1),dir:r.dir})),
      doors:S.doors.map(d=>({p:loc(d.x,d.y),out:loc(d.dx,d.dy)})),
      vestibules:S.vs.map(v=>v.b.pts.map(q=>loc(q[0],q[1]))),
      pavilions:S.ents.filter(e=>e.pav).map(e=>({p:loc(e.pav.x,e.pav.y),door:loc(e.pav.dx,e.pav.dy)})),
      // конструкция станции в виде, который читает metro.js (metroPlan): её берут в план кнопкой редактора
      spec:{ends:S.ents.map(e=>{if(e.v)return{sg:e.sg,vestibule:e.v.b.id,door_u:r2(e.ur*K),edge_u:r2(e.ut*K),run_m:r2(Math.abs(e.ub-e.ut)*K),z_exit:r2(e.zE)};
        const p=e.pav?loc(e.pav.x,e.pav.y):null;return{sg:e.sg,hut_u:r2(e.hu*K),...(p?{pavilion:{u:p[0],v:p[1]}}:{})};})},
      // дома карты, которые могут быть вестибюлем (OSM transportation / train_station рядом)
      candidates:buildings.filter(b=>(b.kind==='transportation'||b.kind==='train_station')&&Math.hypot(b.cx-S.x,b.cy-S.y)<2600).map(b=>({id:b.id,pts:b.pts.map(q=>loc(q[0],q[1]))}))});}
  return out;}
