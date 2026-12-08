// «Район 404» — уровни (псевдо-вертикальность): настилы на высоте, переходы между уровнями, высота людей. План — js/LEVELS.md.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// У человека (игрок, прохожие, копы…) высота o.z в метрах (0 — земля) и o.lv — на чём стоит: настил, переход или null (земля).
// Настил (DECKS) — площадка на высоте: {poly:[[x,y],…] px, z м, kind:'platform'|'bridge'|'roof'|…, edge:'rail'|'open'}.
//   edge 'rail' — по краю перила: с настила не упасть, край — стена для людей этого уровня.
// Переход (RAMPS) — полоса от a (высота z0) до b (z1) шириной w px: {a:[x,y], b:[x,y], w, z0, z1, kind:'stairs'|'escalator'|'ramp', speed?, dir?}.
//   z на нём меняется линейно по проекции на ось a→b; вход — только с торцов, боковые края — перила.
//   escalator сам везёт со скоростью speed (px/с) в сторону dir (+1 — от a к b, −1 — от b к a).
// Кто строит настилы и переходы — сам (метро — metro.js, позже мосты и ассеты), через addDeck / addRamp.
// Числа (порог стыка уровней, длина торца перехода) — data/levels.json, разбор — LVL в data.js.
// Человек на земле (z = 0) сталкивается с домами и объектами, как раньше (под настилами проходит); выше — только с краями
// своего уровня: moveCircle (world/collision.js) спрашивает levelSolid, после шага levelSettle решает, на чём он теперь стоит.
const DECKS=[],RAMPS=[];
// сетка поиска: ячейка LVC px → {d:[настилы], r:[переходы]}, как BH у домов
const LVC=512,LVH=new Map();
const lvKey=(i,j)=>(i+4096)*16384+(j+4096);
function lvBucket(o,kind){
  for(let i=Math.floor(o.x0/LVC);i<=Math.floor(o.x1/LVC);i++)for(let j=Math.floor(o.y0/LVC);j<=Math.floor(o.y1/LVC);j++){
    const k=lvKey(i,j);let c=LVH.get(k);if(!c)LVH.set(k,c={d:[],r:[]});c[kind].push(o);}}
function lvCell(x,y){return LVH.get(lvKey(Math.floor(x/LVC),Math.floor(y/LVC)));}
// новый настил; d — {poly, z, kind, edge, …любые свои поля владельца}. Возвращает его же
function addDeck(d){let x0=1e18,y0=1e18,x1=-1e18,y1=-1e18;for(const[x,y]of d.poly){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
  Object.assign(d,{x0,y0,x1,y1,deck:true,edge:d.edge||'rail',kind:d.kind||'deck'});d.id=d.id||'deck'+DECKS.length;DECKS.push(d);lvBucket(d,'d');return d;}
// новый переход; r — {a, b, w, z0, z1, kind, speed?, dir?, …свои поля}. Возвращает его же
function addRamp(r){const dx=r.b[0]-r.a[0],dy=r.b[1]-r.a[1],len=Math.hypot(dx,dy)||1,m=r.w/2;
  Object.assign(r,{len,ux:dx/len,uy:dy/len,ramp:true,kind:r.kind||'stairs',speed:r.speed||0,dir:r.dir||0,
    x0:Math.min(r.a[0],r.b[0])-m,y0:Math.min(r.a[1],r.b[1])-m,x1:Math.max(r.a[0],r.b[0])+m,y1:Math.max(r.a[1],r.b[1])+m});
  r.id=r.id||'ramp'+RAMPS.length;RAMPS.push(r);lvBucket(r,'r');return r;}
// точка в осях перехода: s — px от a вдоль оси, f — доля пути (0 — у a, 1 — у b, за торцами — меньше 0 / больше 1),
// lat — px вбок (+ вправо от a→b), z — высота полосы напротив точки (за торцами — высота торца)
function rampLocal(r,x,y){const dx=x-r.a[0],dy=y-r.a[1],s=dx*r.ux+dy*r.uy,f=s/r.len;
  return{s,f,lat:-dx*r.uy+dy*r.ux,z:r.z0+(r.z1-r.z0)*clamp(f,0,1)};}
// настил в точке на высоте z (± порог стыка) или null
function deckAt(x,y,z){const c=lvCell(x,y);if(!c)return null;
  for(const d of c.d)if(Math.abs(d.z-z)<=LVL.join&&x>=d.x0&&x<=d.x1&&y>=d.y0&&y<=d.y1&&inPoly(d.poly,x,y))return d;return null;}
// переход в точке на высоте z (± порог стыка): {r, s, f, lat, z} или null
function rampAt(x,y,z){const c=lvCell(x,y);if(!c)return null;
  for(const r of c.r){if(x<r.x0||x>r.x1||y<r.y0||y>r.y1)continue;const q=rampLocal(r,x,y);
    if(q.f>=0&&q.f<=1&&Math.abs(q.lat)<=r.w/2&&Math.abs(q.z-z)<=LVL.join){q.r=r;return q;}}
  return null;}
// на чём стоять в точке на высоте z: {z, ramp?, deck?} — переход, настил или земля ({z:0}); null — пусто (край, перила)
function levelAt(x,y,z){const q=rampAt(x,y,z);if(q)return{z:q.z,ramp:q.r};
  const d=deckAt(x,y,z);if(d)return{z:d.z,deck:d};
  return z<=LVL.join?{z:0}:null;}
// на земле ли человек (не на настиле и не на переходе)
const onGround=o=>!o.lv&&!(o.z>0);
// на одном ли уровне двое (разница высот меньше метра)
const sameLevel=(a,b)=>Math.abs((a.z||0)-(b.z||0))<1;
// достаёт ли игрок человека p (и p — игрока): одна высота, а на земле — ещё и не пешеходный мост над головой (p.up)
// (симметрично: игрок на пешеходном мосту не достаёт людей на земле под ним — как и они его)
const levelMate=p=>sameLevel(p,player)&&((player.z||0)>.5||!!p.up===!!player.up);
// выше земли ли человек: на настиле (z > 0.5 м) или на пешеходном мосту (up)
const lvTop=o=>(o.z||0)>.5||!!o.up;
// достаёт ли игрок лежащую вещь (items): вещи лежат на высоте it.z (по умолчанию — на земле); с платформы или моста землю не подобрать
const itemMate=it=>sameLevel({z:it.z||0},player)&&((it.z||0)>.5||!player.up);
// сбросить на землю (телепорт, возрождение, выход из поезда в город)
function lvReset(o){o.z=0;o.lv=null;}
// может ли человек o (на своём уровне) встать центром в (x, y): для moveCircle. r — радиус человека, swim — как у solidCircle
function levelSolid(o,x,y,r,swim){const lv=o.lv;
  if(!lv)return solidCircle(x,y,r,swim);                         // земля — как всегда
  if(lv.ramp){const q=rampLocal(lv,x,y);
    if(q.f>=0&&q.f<=1)return Math.abs(q.lat)>lv.w/2;              // по полосе — только между перил
    const ze=q.f<0?lv.z0:lv.z1;                                   // сходит с торца — что там на высоте торца
    if(ze<=LVL.join)return solidPt(x,y,swim);
    return !deckAt(x,y,ze)&&!rampAt(x,y,ze);}
  // настил: центр и точки вокруг (на 0.6 радиуса) должны быть на настиле или на переходе той же высоты
  const z=lv.z,rr=r*.6,ok=(px,py)=>deckAt(px,py,z)||rampAt(px,py,z);
  if(!ok(x,y))return true;for(const[u,v]of CIRC)if(!ok(x+u*rr,y+v*rr))return true;return false;}
// после шага: на чём человек теперь стоит, его высота. Земля → переход — только у его торца на той же высоте
function levelSettle(o){const lv=o.lv;
  if(lv&&lv.ramp){const q=rampLocal(lv,o.x,o.y);
    if(q.f>=0&&q.f<=1){o.z=q.z;return;}
    const ze=q.f<0?lv.z0:lv.z1;o.lv=null;o.z=0;                  // сошёл с торца
    if(ze>LVL.join){const r=rampAt(o.x,o.y,ze);if(r){o.lv=r.r;o.z=r.z;return;}const d=deckAt(o.x,o.y,ze);if(d){o.lv=d;o.z=d.z;}}
    return;}
  if(lv){if(o.x>=lv.x0&&o.x<=lv.x1&&o.y>=lv.y0&&o.y<=lv.y1&&inPoly(lv.poly,o.x,o.y)){o.z=lv.z;return;}   // всё ещё на своём настиле
    const r=rampAt(o.x,o.y,lv.z);if(r){o.lv=r.r;o.z=r.z;return;}
    const d=deckAt(o.x,o.y,lv.z);if(d){o.lv=d;o.z=d.z;return;}
    return;}                                                      // край — стена, сюда не попасть; остаётся где был
  const r=rampAt(o.x,o.y,o.z||0);if(r&&(r.s<=LVL.entry||r.r.len-r.s<=LVL.entry)){o.lv=r.r;o.z=r.z;}}
// рядом ли переход или настил (на земле — нужно ли вообще спрашивать уровни)
function levelNear(x,y){return LVH.size>0&&!!lvCell(x,y);}
// каждый кадр для стоящего на эскалаторе: лента везёт вдоль оси и мягко ставит к середине полосы
function levelTick(o,dt){const lv=o.lv;if(!lv||!lv.ramp||!lv.speed||!lv.dir)return;
  const q=rampLocal(lv,o.x,o.y),v=lv.speed*lv.dir*dt,c=-q.lat*Math.min(1,dt*3);
  moveCircle(o,lv.ux*v-lv.uy*c,lv.uy*v+lv.ux*c,4.5);}

// ---------- РИСОВАНИЕ НА ВЫСОТЕ ----------
// Высоко поднятое сдвигается от камеры, как крыши домов: коэффициент liftK(z) при высоте z метров (этаж — 2.8 м)
const liftK=z=>z>0?.075*(.3+z*.11/2.8):0;
// всё, что нарисовано в fn, — как предмет на высоте z метров (масштаб вокруг камеры)
function liftCtx(z,fn){const k=liftK(z);ctx.save();ctx.translate(cam.x,cam.y);ctx.scale(1+k,1+k);ctx.translate(-cam.x,-cam.y);fn();ctx.restore();}
// точка (x, y) на высоте z — где она видна на экране (в мировых координатах)
const liftPt=(x,y,z)=>{const k=liftK(z);return[x+(x-cam.x)*k,y+(y-cam.y)*k];};
// люди на высоте (z > 0) в слое [z0, z1): каждый — на своей высоте, один раз за кадр. Зовут те, кто рисует настилы
// (метро — между настилом и навесом), а render/world.js › draw — в конце для всех оставшихся
let lvFrame=0;
function drawLevelPeds(z0,z1){
  const one=(o,f)=>{if(o.lvDrawn===lvFrame||!(o.z>0)||o.z<z0||o.z>=z1)return;o.lvDrawn=lvFrame;liftCtx(o.z+.3,f);};
  for(const p of peds)one(p,()=>drawPed(p,p.shirt,p.skin));
  if(!player.car&&!metroHidden()&&state!=='menu'&&state!=='dead')one(player,()=>drawPed(player,PLAYER_LOOK.shirt,PLAYER_LOOK.skin,true));}
