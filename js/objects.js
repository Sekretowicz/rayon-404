// «Район 404» — объекты-ассеты на карте: фонари, столбики и всё, что опишут в data/objects.json.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
// Каталог (вид, столкновения, разрушаемость, свет) — data/objects.json, разбор — OBJASSETS / parseObjAsset в data.js.
// Экземпляры — CityMap objects[] ({id, asset, x, y, rot, props}); props с ключами вида light.color, breakable.hp,
// colors.pole переопределяют поля ассета у одного экземпляра, значение false у раздела (light=false) — убирает его.
// Код ничего не знает о конкретных ассетах: новый объект — только запись в objects.json.
'use strict';
// ---------- ЭКЗЕМПЛЯРЫ ----------
// o: {id, asset, def, x, y, a, ca, sa, cx, cy (центр коллайдера), hp, broken, brokenT, fallA, seed, vis (радиус рисунка, px)}
const MAPOBJ=[],OBJ_CELL=256,OBJGRID=new Map(),ogKey=(i,j)=>i*65536+j;
const OBJ_OVR=new Set(['colors','shadow','collider','breakable','light']);   // какие разделы ассета экземпляр может переопределить
let OBJ_MAXR=0;                                     // наибольший радиус коллайдера: запас для поиска по сетке
const objDefCache=new Map();
function objDef(asset,props){
  const raw0=DATA.objects.objects[asset];if(!raw0)return null;
  const keys=Object.keys(props||{}).filter(k=>OBJ_OVR.has(k.split('.')[0]));
  if(!keys.length)return OBJASSETS[asset];
  const ck=asset+'|'+JSON.stringify(keys.map(k=>[k,props[k]]));let d=objDefCache.get(ck);if(d)return d;
  const raw=JSON.parse(JSON.stringify(raw0));
  for(const k of keys){const path=k.split('.'),last=path.pop(),v=props[k];let o=raw;
    for(const p of path){if(!o[p]||typeof o[p]!=='object')o[p]={};o=o[p];}
    if(v===false&&o[last]&&typeof o[last]==='object')delete o[last];else o[last]=v;}
  d=parseObjAsset(raw,'карта › объект '+asset,(ok,msg)=>{if(!ok)console.warn(msg);return ok;});
  objDefCache.set(ck,d);return d;}
// радиус рисунка ассета (px): для отсечения за экраном
function objVisR(def){let r=0;const m=DATA_PXM;
  for(const L of[def.draw,def.brk&&def.brk.draw])if(L)for(const S of L){const v=S.v;
    if(S.kind==='circle')r=Math.max(r,Math.hypot(v[0],v[1])+v[2]);
    else if(S.kind==='rect')r=Math.max(r,Math.hypot(Math.abs(v[0])+v[2]/2,Math.abs(v[1])+v[3]/2));
    else for(let i=0;i+1<(S.kind==='pole'?2:v.length);i+=2)r=Math.max(r,Math.hypot(v[i],v[i+1]));}
  return r*m+8;}
// метки только для редактора (assets с editor_only, например story_point): не рисуются и не твёрдые, игра берёт их по props — сюжет (js/story.js), припаркованные машины (js/parked.js); a — поворот метки по часовой, рад
const MAPMARKS=[];
function addMapObject(src){
  const raw=DATA.objects.objects[src.asset];if(raw&&raw.editor_only){MAPMARKS.push({id:src.id,asset:src.asset,x:src.x*PXM,y:src.y*PXM,a:(src.rot||0)*PI/180,props:src.props||{}});return null;}
  const def=objDef(src.asset,src.props);if(!def){console.warn('Объект '+src.id+': нет ассета «'+src.asset+'» в data/objects.json');return null;}
  const a=(src.rot||0)*PI/180,o={id:src.id,asset:src.asset,def,x:src.x*PXM,y:src.y*PXM,a,ca:Math.cos(a),sa:Math.sin(a),
    hp:def.brk?def.brk.hp:0,broken:false,brokenT:0,fallA:a,seed:(MAPOBJ.length*0.6180339887)%1,vis:objVisR(def)};
  const C=def.col;o.cx=C?o.x+o.ca*C.ox-o.sa*C.oy:o.x;o.cy=C?o.y+o.sa*C.ox+o.ca*C.oy:o.y;
  if(C)OBJ_MAXR=Math.max(OBJ_MAXR,C.rad+Math.hypot(C.ox,C.oy));
  MAPOBJ.push(o);const k=ogKey(Math.floor(o.x/OBJ_CELL),Math.floor(o.y/OBJ_CELL));let q=OBJGRID.get(k);if(!q)OBJGRID.set(k,q=[]);q.push(o);
  return o;}
if(CM)for(const src of CM.objects||[])addMapObject(src);
// объекты карты в прямоугольнике; fn вернула false — перебор прерван (и сама функция вернёт false)
function mapObjsIn(x0,y0,x1,y1,fn){if(!MAPOBJ.length)return;
  for(let i=Math.floor(x0/OBJ_CELL);i<=Math.floor(x1/OBJ_CELL);i++)for(let j=Math.floor(y0/OBJ_CELL);j<=Math.floor(y1/OBJ_CELL);j++){
    const q=OBJGRID.get(ogKey(i,j));if(q)for(const o of q)if(fn(o)===false)return false;}}
// всё твёрдое и разрушаемое в прямоугольнике: объекты карты и деревья (у дерева тот же вид записи, js/trees.js › treeInit;
// рисунка и света у него нет — дерево рисует render/world.js). Запас на радиус коллайдера — OBJ_MAXR, его поднимает и trees.js
function objsIn(x0,y0,x1,y1,fn){if(mapObjsIn(x0,y0,x1,y1,fn)===false)return;if(typeof treesIn==='function')treesIn(x0,y0,x1,y1,fn);}

// ---------- СТОЛКНОВЕНИЯ ----------
const objSolid=o=>!!o.def.col&&(!o.broken||!!o.def.brk&&o.def.brk.solid);
function objHitPt(o,x,y,m=0){const C=o.def.col,dx=x-o.cx,dy=y-o.cy;
  if(!C.box)return dx*dx+dy*dy<(C.r+m)**2;
  return Math.abs(dx*o.ca+dy*o.sa)<C.hw+m&&Math.abs(-dx*o.sa+dy*o.ca)<C.hh+m;}
// твёрдый объект в точке — для людей (solidPt в collision.js)
function objSolidAt(x,y){let hit=null;const m=OBJ_MAXR;
  objsIn(x-m,y-m,x+m,y+m,o=>{if(objSolid(o)&&objHitPt(o,x,y)){hit=o;return false;}});return hit;}
OBJ_HOOK.solid=objSolidAt;
// пуля по лучу (x0,y0)+(dx,dy)·s, s до range: ближайший твёрдый объект {o, s} или null — для bulletRay (weapons.js)
function objRay(x0,y0,dx,dy,range){
  const x1=x0+dx*range,y1=y0+dy*range,m=OBJ_MAXR;let best=null;
  objsIn(Math.min(x0,x1)-m,Math.min(y0,y1)-m,Math.max(x0,x1)+m,Math.max(y0,y1)+m,o=>{if(!objSolid(o))return;
    const C=o.def.col,px=x0-o.cx,py=y0-o.cy;let s=null;
    if(!C.box){const b=px*dx+py*dy,c=px*px+py*py-C.r*C.r,D=b*b-c;if(D>=0){const r=-b-Math.sqrt(D);s=r>=0?r:(c<0?0:null);}}
    else{const lx=px*o.ca+py*o.sa,ly=-px*o.sa+py*o.ca,ux=dx*o.ca+dy*o.sa,uy=-dx*o.sa+dy*o.ca;let lo=0,hi=range;   // лучи против прямоугольника (slab)
      for(const[p,u,h]of[[lx,ux,C.hw],[ly,uy,C.hh]]){if(Math.abs(u)<1e-9){if(Math.abs(p)>h){lo=1;hi=0;}continue;}
        let a=(-h-p)/u,b=(h-p)/u;if(a>b)[a,b]=[b,a];lo=Math.max(lo,a);hi=Math.min(hi,b);}
      if(lo<=hi)s=lo;}
    if(s!=null&&s<=range&&(!best||s<best.s))best={o,s};});
  return best;}
OBJ_HOOK.ray=objRay;
// любой объект ближе r к точке — для деревьев (chunkTrees в collision.js): под кроной объект не видно
OBJ_HOOK.any=(x,y,r)=>{let f=false;mapObjsIn(x-r,y-r,x+r,y+r,o=>{if((o.x-x)**2+(o.y-y)**2<(r+o.vis*.3)**2){f=true;return false;}});return f;};
// машины: снос разрушаемого объекта (и дерева) на скорости или упор и отскок, как от стены; вызывается из update() после столкновений машин
function updObjectContacts(){
  for(const c of cars){if(heliAir(c)||c.sink)continue;
    const rc=carRad(c)+OBJ_MAXR,hw=c.spec.w/2,hh=c.spec.h/2,cca=Math.cos(c.a),csa=Math.sin(c.a);
    objsIn(c.x-rc,c.y-rc,c.x+rc,c.y+rc,o=>{if(!objSolid(o))return;
      const C=o.def.col;let nx,ny,ov;                    // n — от машины к объекту, ov — глубина
      if(!C.box){const dx=o.cx-c.x,dy=o.cy-c.y;if(dx*dx+dy*dy>(carRad(c)+C.r)**2)return;
        const lx=dx*cca+dy*csa,ly=-dx*csa+dy*cca,qx=clamp(lx,-hw,hw),qy=clamp(ly,-hh,hh);
        let ex=lx-qx,ey=ly-qy,d=Math.hypot(ex,ey);
        if(d>=C.r)return;
        if(d<1e-6){const px=hw-Math.abs(lx),py=hh-Math.abs(ly);if(px<py){ex=Math.sign(lx)||1;ey=0;ov=px+C.r;}else{ex=0;ey=Math.sign(ly)||1;ov=py+C.r;}}   // центр внутри кузова
        else{ex/=d;ey/=d;ov=C.r-d;}
        nx=ex*cca-ey*csa;ny=ex*csa+ey*cca;}
      else{const s=carSep(c,{x:o.cx,y:o.cy,a:o.a,spec:{w:C.hw*2,h:C.hh*2}});if(!s)return;nx=s.nx;ny=s.ny;ov=s.ov;}
      const sp=Math.hypot(c.vx,c.vy),vn=c.vx*nx+c.vy*ny,B=o.def.brk;
      if(B&&B.carV!=null&&!o.broken&&sp>=B.carV/Math.sqrt(c.spec.mass)&&vn>0){   // снесли
        breakObject(o,Math.atan2(c.vy,c.vx),c===player.car);
        if(!c.spec.jet){c.vx*=B.slow;c.vy*=B.slow;if(B.carDmg)damageCar(c,B.carDmg,false);}   // истребитель на разбеге сносит деревья и фонари, не замедляясь (jet.js)
        if(c===player.car)shake=Math.max(shake,3);return;}
      tryMove(c,-nx*(ov+.3),-ny*(ov+.3));               // упёрлись: выталкиваем и гасим скорость «в объект»
      if(vn>0){c.vx-=nx*vn*1.3;c.vy-=ny*vn*1.3;
        if(vn>1.6){damageCar(c,(vn-1.6)*12);carCrashSfx(c,o.cx,o.cy,vn);if(c===player.car)shake=Math.min(12,vn*1.6);}}});}
}

// ---------- РАЗРУШЕНИЕ ----------
function breakObject(o,ang,byPl){
  if(o.broken||!o.def.brk)return;const B=o.def.brk;
  o.broken=true;SHADOW_REV++;o.hp=0;o.brokenT=time;o.fallA=B.impact&&ang!=null?ang:o.a;if(B.respawn)OBJ_BROKEN.push(o);
  for(const col of B.debris)puff(o.cx,o.cy,col,5,3.2,.7,3);
  const vol=sfxVol(o.x,o.y,900,.05);if(sfxChannel('objBreak',o,vol,.15)){if(o.def.tree)sfxTreeCrack(vol);else sfxCrash(vol*.7,.35);}
}
// урон пулей (из обработчиков выстрелов: cops.js); ang — направление полёта пули
function shootObject(o,d,ang,byPl){
  const B=o.def.brk;if(!B||!B.bullets||o.broken)return;
  o.hp-=d;if(o.hp<=0)breakObject(o,ang,byPl);
}
// взрыв (tank.js › blast, vehicles.js › explode): ломает всё разрушаемое в радиусе r
function objectsBlast(x,y,r,byPl){
  objsIn(x-r,y-r,x+r,y+r,o=>{const B=o.def.brk;if(!B||!B.boom||o.broken)return;
    if(Math.hypot(o.cx-x,o.cy-y)<r)breakObject(o,Math.atan2(o.cy-y,o.cx-x),byPl);});
}
// восстановление, как в GTA: сломанный объект (breakable.respawn, по умолчанию да) становится целым,
// как только его рисунок целиком ушёл за край экрана; из update() каждый кадр — перебираются только сломанные
const OBJ_BROKEN=[];
function updObjects(){
  if(!OBJ_BROKEN.length)return;
  const hw=SIMVIEW.hw+40,hh=SIMVIEW.hh+40;            // половина экрана в мире + запас на тряску камеры
  for(let i=OBJ_BROKEN.length-1;i>=0;i--){const o=OBJ_BROKEN[i];
    if(!o.broken){OBJ_BROKEN.splice(i,1);continue;}
    if(Math.abs(o.x-SIMVIEW.x)>hw+o.vis||Math.abs(o.y-SIMVIEW.y)>hh+o.vis){o.broken=false;SHADOW_REV++;o.hp=o.def.brk.hp;OBJ_BROKEN.splice(i,1);}}
}

// ---------- СВЕТ ----------
// горит ли: целый, по часам (on_from…on_to, можно через полночь) или когда темно; мигание — доля flicker времени выключен
function objLit(o){const L=o.def.light;if(!L||o.broken)return false;
  if(L.from!=null){const h=CLOCK.h;if(L.from<=L.to?!(h>=L.from&&h<L.to):!(h>=L.from||h<L.to))return false;}
  else if(NIGHT<=0)return false;
  if(L.flicker>0){const n=Math.sin((Math.floor(time*9)+o.seed*977)*12.9898)*43758.5453;if(n-Math.floor(n)<L.flicker)return false;}
  return true;}
LIGHT_SOURCES.push(()=>{if(!MAPOBJ.length)return;
  const m=ctx.getTransform(),pad=400,x0=(-m.e)/m.a-pad,y0=(-m.f)/m.d-pad,x1=(cv.width-m.e)/m.a+pad,y1=(cv.height-m.f)/m.d+pad;
  mapObjsIn(x0,y0,x1,y1,o=>{if(!objLit(o))return;const L=o.def.light;
    for(const p of L.at)addLight(o.x+o.ca*p[0]-o.sa*p[1],o.y+o.sa*p[0]+o.ca*p[1],L.r,L.col,L.a);});});

// ---------- РИСОВАНИЕ ----------
// Фигуры — в метрах ассета: перенос в точку объекта, поворот, масштаб DATA_PXM. Поднятые (h_m > 0) сдвигаются от камеры
// на h × parallax_per_m (как крыши домов) и рисуются над людьми и машинами; на земле — под ними, вместе с тенями.
function shapePath(S){if(S.path)return S.path;const v=S.v,p=S.path=new Path2D();
  if(S.kind==='circle')p.arc(v[0],v[1],v[2],0,PI*2);
  else if(S.kind==='rect'){if(S.r>0&&p.roundRect)p.roundRect(v[0]-v[2]/2,v[1]-v[3]/2,v[2],v[3],S.r);else p.rect(v[0]-v[2]/2,v[1]-v[3]/2,v[2],v[3]);}
  else{p.moveTo(v[0],v[1]);for(let i=2;i+1<v.length;i+=2)p.lineTo(v[i],v[i+1]);if(S.kind==='poly')p.closePath();}
  return p;}
// одна фигура: ox, oy — сдвиг в px мира, a — поворот, col — цвет вместо своих (тень)
function drawShape(o,S,a,ox,oy,col){
  const m=DATA_PXM;
  if(S.kind==='pole'){const v=S.v,lx=o.x+Math.cos(a)*v[0]*m-Math.sin(a)*v[1]*m,ly=o.y+Math.sin(a)*v[0]*m+Math.cos(a)*v[1]*m,
      p=OBJVIEW.par,k0=v[2]*p,k1=v[3]*p,sx=col?SUN.x*m:0,sy=col?SUN.y*m:0;
    ctx.strokeStyle=col||S.stroke||'#555';ctx.lineWidth=S.lw*m;ctx.lineCap='round';ctx.beginPath();
    if(col){ctx.moveTo(lx+v[2]*sx,ly+v[2]*sy);ctx.lineTo(lx+v[3]*sx,ly+v[3]*sy);}
    else{ctx.moveTo(lx+(lx-cam.x)*k0,ly+(ly-cam.y)*k0);ctx.lineTo(lx+(lx-cam.x)*k1,ly+(ly-cam.y)*k1);}
    ctx.stroke();ctx.lineCap='butt';return;}
  ctx.save();ctx.translate(o.x+ox,o.y+oy);ctx.rotate(a);ctx.scale(m,m);
  const P=shapePath(S),line=S.kind==='line';
  if(!line&&(S.fill||col)){ctx.fillStyle=col||S.fill;ctx.fill(P);}
  if(line||S.stroke){ctx.strokeStyle=col||S.stroke||S.fill||'#555';ctx.lineWidth=S.lw;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke(P);}
  ctx.restore();}
const objShapes=o=>o.broken?o.def.brk.draw:o.def.draw;
const objFrame=o=>o.broken?o.fallA:o.a;
const shapeUp=S=>S.kind==='pole'?S.v[3]>0:S.h>0;
function eachVisibleObj(L,Rr,Tp,B,fn){if(!MAPOBJ.length)return;const pad=120;
  mapObjsIn(L-pad,Tp-pad,Rr+pad,B+pad,o=>{if(o.x+o.vis<L||o.x-o.vis>Rr||o.y+o.vis<Tp||o.y-o.vis>B)return;const S=objShapes(o);if(S)fn(o,S);});}
// земля: тени поднятых фигур и всё, что лежит на земле; из draw() до машин
function drawObjectsGround(L,Rr,Tp,B){
  eachVisibleObj(L,Rr,Tp,B,(o,list)=>{const a=objFrame(o);
    if(o.def.shadow&&SUN.k>0){ctx.globalAlpha=OBJVIEW.sa*SUN.k;for(const S of list)if(shapeUp(S)&&!S.glow)drawShape(o,S,a,S.h*SUN.x*DATA_PXM,S.h*SUN.y*DATA_PXM,'#000');ctx.globalAlpha=1;}   // тень от солнца (render/light.js › SUN)
    for(const S of list)if(!shapeUp(S)&&!S.glow)drawShape(o,S,a,0,0);});
}
// поднятое: стойки, головы фонарей; из draw() после людей, до деревьев и крыш
function drawObjectsUp(L,Rr,Tp,B){
  eachVisibleObj(L,Rr,Tp,B,(o,list)=>{const a=objFrame(o);
    for(const S of list)if(shapeUp(S)&&!S.glow){const k=S.h*OBJVIEW.par;drawShape(o,S,a,(o.x-cam.x)*k,(o.y-cam.y)*k);}});
}
// светящиеся плафоны — после ночного затемнения (drawLighting), чтобы горели ярко
function drawObjectsGlow(L,Rr,Tp,B){
  eachVisibleObj(L,Rr,Tp,B,(o,list)=>{if(!objLit(o))return;const a=objFrame(o);
    for(const S of list)if(S.glow){const k=S.h*OBJVIEW.par;drawShape(o,S,a,(o.x-cam.x)*k,(o.y-cam.y)*k);}});
}
