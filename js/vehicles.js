// «Район 404» — физика машин и ИИ трафика.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ДВИЖЕНИЕ МАШИН ----------
const fwdOf=c=>c.vx*Math.cos(c.a)+c.vy*Math.sin(c.a);
const CPTS=[[1,1],[1,-1],[-1,1],[-1,-1],[0,1],[0,-1],[1,0],[-1,0]];
// над водой угол машины может свисать: проверяем точку, сдвинутую к оси, — так проще въехать на узкий мост;
// настоящая вода (isLake, sink.js) машину не держит — в неё заезжают и тонут, стена только запас за краем карты
function carHits(c,x,y,a){const ca=Math.cos(a),sa=Math.sin(a),hw=c.spec.w/2,hh=c.spec.h/2;for(const p of CPTS){const lx=p[0]*hw,ly=p[1]*hh,m=maskAt(x+ca*lx-sa*ly,y+sa*lx+ca*ly);
  if(m===1)return true;if(m===2&&!isLake(x+ca*lx-sa*ly,y+sa*lx+ca*ly)){const l2=lx*.8,w2=ly*.3;if(solidAt(x+ca*l2-sa*w2,y+sa*l2+ca*w2))return true;}}return false;}
function tryMove(c,dx,dy){if(!carHits(c,c.x+dx,c.y+dy,c.a)){c.x+=dx;c.y+=dy;return true;}return false;}
// ---------- СТОЛКНОВЕНИЯ МАШИН: повёрнутые прямоугольники (SAT) ----------
const carRad=c=>Math.hypot(c.spec.w,c.spec.h)/2;
const carInertia=c=>c.spec.mass*(c.spec.w*c.spec.w+c.spec.h*c.spec.h)/12*2.2;   // ×2.2 — шины сопротивляются развороту
function carCorners(c){const ca=Math.cos(c.a),sa=Math.sin(c.a),hw=c.spec.w/2,hh=c.spec.h/2,r=[];
  for(const[sx,sy]of[[1,1],[1,-1],[-1,-1],[-1,1]])r.push([c.x+ca*hw*sx-sa*hh*sy,c.y+sa*hw*sx+ca*hh*sy]);return r;}
function inCar(c,x,y,tol){const dx=x-c.x,dy=y-c.y,ca=Math.cos(c.a),sa=Math.sin(c.a);
  return Math.abs(dx*ca+dy*sa)<=c.spec.w/2+tol&&Math.abs(-dx*sa+dy*ca)<=c.spec.h/2+tol;}
// наименьший вектор расталкивания: нормаль n (от a к b), глубина ov и точка контакта (cx,cy); null — не пересекаются
function carSep(a,b){
  const dx=b.x-a.x,dy=b.y-a.y;let ov=1e9,nx=0,ny=0,faceA=true;
  for(const[ang,fa]of[[a.a,true],[a.a+PI/2,true],[b.a,false],[b.a+PI/2,false]]){
    const tx=Math.cos(ang),ty=Math.sin(ang),
      ra=a.spec.w/2*Math.abs(Math.cos(a.a-ang))+a.spec.h/2*Math.abs(Math.sin(a.a-ang)),
      rb=b.spec.w/2*Math.abs(Math.cos(b.a-ang))+b.spec.h/2*Math.abs(Math.sin(b.a-ang)),
      p=dx*tx+dy*ty,o=ra+rb-Math.abs(p);
    if(o<=0)return null;
    if(o<ov-.01){ov=o;const s=p<0?-1:1;nx=tx*s;ny=ty*s;faceA=fa;}
  }
  // контакт: середина углов, вошедших внутрь другой машины; если таких нет («крест») — самый глубокий угол
  let cx=0,cy=0,n=0;
  for(const[p,q]of[[a,b],[b,a]])for(const v of carCorners(p))if(inCar(q,v[0],v[1],.5)){cx+=v[0];cy+=v[1];n++;}
  if(!n){const vs=carCorners(faceA?b:a),sg=faceA?1:-1;let m=1e9;
    for(const v of vs){const d=(v[0]*nx+v[1]*ny)*sg;if(d<m){m=d;cx=v[0];cy=v[1];}}n=1;}
  return{nx,ny,ov,cx:cx/n,cy:cy/n};
}
// удар: импульс в точке контакта, удар не по центру закручивает машину; возвращает скорость сближения (0 — расходятся)
function carImpulse(a,b,s){
  const ma=a.spec.mass,mb=b.spec.mass,{nx,ny,cx,cy}=s,Ia=carInertia(a),Ib=carInertia(b),wa=a.av||0,wb=b.av||0;
  const rax=cx-a.x,ray=cy-a.y,rbx=cx-b.x,rby=cy-b.y;
  const rv=(b.vx-wb*rby-a.vx+wa*ray)*nx+(b.vy+wb*rbx-a.vy-wa*rax)*ny;
  if(rv>=0)return 0;
  const qa=rax*ny-ray*nx,qb=rbx*ny-rby*nx,J=-1.3*rv/(1/ma+1/mb+qa*qa/Ia+qb*qb/Ib);
  a.vx-=J/ma*nx;a.vy-=J/ma*ny;b.vx+=J/mb*nx;b.vy+=J/mb*ny;
  a.av=clamp(wa-qa*J/Ia,-.12,.12);b.av=clamp(wb+qb*J/Ib,-.12,.12);
  return -rv;
}
// расталкивание на всю глубину: лёгкую двигаем больше; если одну держит стена — всё достаётся другой
function carPush(a,b,s){
  const ma=a.spec.mass,mb=b.spec.mass,mt=ma+mb,ov=s.ov+.05,da=ov*mb/mt,db=ov*ma/mt;
  const okA=tryMove(a,-s.nx*da,-s.ny*da),okB=tryMove(b,s.nx*(okA?db:ov),s.ny*(okA?db:ov));
  if(okA&&!okB)tryMove(a,-s.nx*db,-s.ny*db);
}
// fire — урон от огня; машину с fire_only_damage (танк) берёт только он
// две отметки: прочность 0 — загорается (взрыв через burnT), ниже −OVERKILL×макс. — взрыв сразу (добили горящую)
// виноват игрок (c.byPlayer), только если сам бил машину не раньше BLAME_S с до возгорания или взрыва (data/law.json)
function damageCar(c,d,byPlayer=false,fire=false){if(DEV.god&&c===player.car)return;if(c.dead||c.spec.fireOnly&&!fire)return;if(byPlayer)c.plHitT=time;c.hp-=d;
  const blame=()=>{if(c.plHitT!==undefined&&time-c.plHitT<=BLAME_S)c.byPlayer=true;};
  if(c.hp<=-c.spec.hp*OVERKILL){blame();explode(c);return;}
  if(c.hp<=0&&c.burnT<0){blame();c.burnT=2.6;if(c===player.car)toast(t('toast.car_burning'),'#ff8a3a',2.2);}}
function carPhysics(c,thr,steer,hb,k){
  const s=c.spec,ca=Math.cos(c.a),sa=Math.sin(c.a);
  let fw=c.vx*ca+c.vy*sa,lt=-c.vx*sa+c.vy*ca;
  if(c.dead){thr=0;steer=0;hb=true;}
  if(c.sink){thr=0;steer=0;}                       // тонет — не едет (sink.js)
  if(c===player.car){c.st=(c.st||0)+(steer-(c.st||0))*Math.min(1,s.steer*k);steer=c.st;}   // тяжёлый руль доворачивается не сразу
  if(thr>0)fw+=(fw<-.2?s.brake:s.acc)*thr*k;
  else if(thr<0)fw-=(fw>.2?s.brake:s.acc*.6)*(-thr)*k;
  fw=clamp(fw,-s.max*.45,c.flat&&!s.tracks?s.max*RBLK.flat:s.max);   // пробитые шипами шины (гусеницам шипы не страшны)
  fw*=Math.pow(thr===0?s.coast:.996,k);
  if(hb)fw*=Math.pow(s.mass>2?.985:.965,k);       // ручник тяжёлую машину почти не тормозит
  lt*=Math.pow(hb?.975:s.grip,k);
  c.vx=ca*fw-sa*lt;c.vy=sa*fw+ca*lt;
  carInWater(c,k);                                 // в воде вязнет и тонет (sink.js)
  // гусеницы: разворот на месте (назад — руль наоборот, как у машины)
  const tf=s.tracks?(fw<-.2||(fw<.2&&thr<0)?-1:1)*Math.max(Math.abs(clamp(fw/3,-1,1)),.7):clamp(fw/3,-1,1);
  const na=c.a+steer*s.turn*tf*k*(hb?1.4:1)/(1+(s.mass-1)*.12*Math.abs(fw)/s.max)   // на скорости тяжёлые поворачивают шире
    +(c.av||0)*k;                                   // закрутка от удара
  c.av=(c.av||0)*Math.pow(.86,k);
  if(!carHits(c,c.x,c.y,na))c.a=na;else c.av=0;
  let imp=0;
  const bn=s.mass>2?-.12:-.3;                      // тяжёлые от стены почти не отскакивают
  const nx=c.x+c.vx*k;if(!carHits(c,nx,c.y,c.a))c.x=nx;else{imp+=Math.abs(c.vx);c.vx*=bn;}
  const ny=c.y+c.vy*k;if(!carHits(c,c.x,ny,c.a))c.y=ny;else{imp+=Math.abs(c.vy);c.vy*=bn;}
  if(imp>1.6){damageCar(c,(imp-1.6)*12);carCrashSfx(c,c.x,c.y,imp);if(c===player.car)shake=Math.min(12,imp*1.6*Math.sqrt(s.mass));puff(c.x+Math.cos(c.a)*c.spec.w/2,c.y+Math.sin(c.a)*c.spec.w/2,'#ccc',3,2,.4,4);}
  if(c===player.car&&Math.abs(lt)>2.3){const hw=s.w/2-6,hh=s.h/2-3;for(const sgn of[-1,1]){decals.push({k:1,x:c.x-ca*hw-sa*hh*sgn,y:c.y-sa*hw+ca*hh*sgn});}if(decals.length>700)decals.splice(0,decals.length-700);}
}
// выбор следующей улицы на перекрёстке
function chooseNext(c,chase){
  const e=EDGES[c.e],nid=c.dir>0?e.b:e.a,n=NODES[nid],h0=headAt(e,c.dir,true);
  let opts=n.edges.filter(id=>id!==c.e);if(!opts.length)opts=[c.e];
  let cand=opts.map(id=>{const f=EDGES[id],d=id===c.e?-c.dir:(f.a===nid?1:-1);return{id,d,f,turn:Math.abs(angDiff(headAt(f,d,false),h0))};});
  const legal=cand.filter(o=>!o.f.ow||o.d===o.f.ow);if(legal.length&&chase!=='goal')cand=legal;   // спецмашина на вызове может и против одностороннего   // против одностороннего — только если иначе тупик
  let pick=cand[0];
  if(chase==='flee'){let bd=-1;for(const o of cand){const fn=NODES[o.d>0?o.f.b:o.f.a],dd=((fn.x-player.x)**2+(fn.y-player.y)**2)*(.55+R()*.9)*(o.turn<.5?1.2:1);if(dd>bd){bd=dd;pick=o;}}}   // бандиты: подальше от игрока, но не всегда предсказуемо
  else if(chase==='goal'&&c.goal){const D=goalDist(c.goal);let bd=1e18;for(const o of cand){const fn=o.d>0?o.f.b:o.f.a,dd=(o.id===D.e?0:D.d[fn])+o.turn*5;if(dd<bd){bd=dd;pick=o;}}}   // по кратчайшему пути
  else if(chase){const T=player;let bd=1e18;for(const o of cand){const fn=NODES[o.d>0?o.f.b:o.f.a],dd=(fn.x-T.x)**2+(fn.y-T.y)**2;if(dd<bd){bd=dd;pick=o;}}}
  else{let tw=0;for(const o of cand){o.w=o.turn<.5?2.4:1;tw+=o.w;}let r=R()*tw;for(const o of cand){r-=o.w;if(r<=0){pick=o;break;}}}
  c.ne=pick.id;c.ndir=pick.d;c.turnAng=pick.turn;
}
// точка полосы на расстоянии st от начала ребра по ходу движения
function lanePt(e,dir,st){const s=dir>0?st:e.len-st,p=pointAt(e,s),o=e.ow?0:dir*e.hw*.5;return{x:p[0]-p[3]*o,y:p[1]+p[2]*o};}
function headS(e,dir,st){const p=pointAt(e,dir>0?st:e.len-st);return Math.atan2(p[3]*dir,p[2]*dir);}
// на поворотах съезжаем с полосы заранее, чтобы радиус дуги был по силам машине
function turnD(n,turn,len,c){return Math.min(len*.45,turn>.5?Math.max(n.r,3/c.spec.turn+27):n.r);} // 3/turn — мин. радиус разворота
// путь по текущему ребру от s0 до точки поворота + дуга Безье на полосу следующей улицы
function buildCarPath(c,s0,chase){
  const e=EDGES[c.e];chooseNext(c,chase);
  const n=NODES[c.dir>0?e.b:e.a],f=EDGES[c.ne],s1=e.len-turnD(n,c.turnAng,e.len,c),P=[];
  const L=Math.max(0,s1-s0),k=Math.max(1,Math.ceil(L/36));                  // короткое ребро: не возвращаемся назад
  for(let i=0;i<=k;i++)P.push(lanePt(e,c.dir,s0+L*i/k));
  c.tIdx=P.length-1;
  const d2=turnD(n,c.turnAng,f.len,c),q=lanePt(f,c.ndir,d2),p0=P[P.length-1];
  if(c.turnAng>.15){
    const h0=headS(e,c.dir,s1),h1=headS(f,c.ndir,d2),u0x=Math.cos(h0),u0y=Math.sin(h0),u1x=Math.cos(h1),u1y=Math.sin(h1);
    const den=u0x*u1y-u0y*u1x,wx=q.x-p0.x,wy=q.y-p0.y,dist=Math.hypot(wx,wy);
    let cx=(p0.x+q.x)/2,cy=(p0.y+q.y)/2;
    if(Math.abs(den)>.1){const t=(wx*u1y-wy*u1x)/den;if(t>0&&t<dist*1.5){cx=p0.x+u0x*t;cy=p0.y+u0y*t;}}
    for(const t of[.25,.5,.75]){const m=1-t;P.push({x:m*m*p0.x+2*t*m*cx+t*t*q.x,y:m*m*p0.y+2*t*m*cy+t*t*q.y});}
  }
  c.path=P;c.pi=0;c.ns=d2;
}
function initRoute(c,chase){
  const q=nearest(c.x,c.y),e=EDGES[q.e],dir=e.ow||((Math.cos(c.a)*q.tx+Math.sin(c.a)*q.ty)>=0?1:-1);
  c.e=q.e;c.dir=dir;buildCarPath(c,(dir>0?q.s:e.len-q.s)+30,chase);c.routeOk=true;
}
function followRoute(c,chase){
  for(let g=0;g<4;g++){
    const p=c.path[c.pi],dx=p.x-c.x,dy=p.y-c.y,d=Math.hypot(dx,dy);
    const behind=d<60&&Math.abs(angDiff(Math.atan2(dy,dx),c.a))>1.2;          // точка сбоку/сзади — не кружим вокруг неё
    if(d>=(c.pi>c.tIdx?20:30)&&!behind)break;
    c.pi++;c.revN=0;
    if(c.pi>=c.path.length){c.e=c.ne;c.dir=c.ndir;buildCarPath(c,c.ns,chase);}
  }
  const p=c.path[c.pi];c.wx=p.x;c.wy=p.y;
}
function blocked(c){
  const ca=Math.cos(c.a),sa=Math.sin(c.a),look=42+Math.max(0,fwdOf(c))*9;
  const chk=(x,y,wid)=>{const dx=x-c.x,dy=y-c.y,lx=dx*ca+dy*sa,ly=-dx*sa+dy*ca;return lx>12&&lx<look&&Math.abs(ly)<wid;};
  if(rbAhead(chk))return 2;                          // блокпост: стоим в очереди
  for(const o of cars)if(o!==c&&chk(o.x,o.y,17))return true;
  if(!player.car&&!player.up&&state==='play'&&chk(player.x,player.y,14))return true;
  for(const p of peds)if(!p.dead&&!p.up&&chk(p.x,p.y,19))return true;   // на мосту над дорогой — не помеха
  return false;
}
function updAI(c){
  const chase=c.goal?'goal':c.bandit&&state==='play'?'flee':c.police&&stars()>0&&state==='play';
  const dpl=Math.hypot(player.x-c.x,player.y-c.y);
  let tx,ty,tsp;
  if(chase==='goal'){                                  // пожарная машина едет на пожар: по улицам, вблизи — напрямую; достаёт струёй — встаёт и тушит
    const g=c.goal,dg=Math.hypot(g.x-c.x,g.y-c.y);c.hoseAt=dg<c.spec.water.range*1.6?flameInReach(c,g):null;
    if(c.hoseAt){const fw=fwdOf(c);return[fw>.15?-1:fw<-.15?1:0,0,true];}
    if(dg<220){tx=g.x;ty=g.y;c.routeOk=false;c.chaseMode=null;tsp=Math.max(.8,Math.min(2,dg/40));}
  }
  if(tx!==undefined){/* пожар рядом — едем прямо на него (выше) */}
  else if(chase===true&&dpl<270){
    tx=player.x;ty=player.y;c.routeOk=false;
    const da=Math.abs(angDiff(Math.atan2(ty-c.y,tx-c.x),c.a));
    tsp=c.spec.max*(da>1.1?.45:1);
    if(!player.car&&dpl<80)tsp=.6;
  }else{
    if(!c.routeOk||c.chaseMode!==chase){c.chaseMode=chase;initRoute(c,chase);}
    followRoute(c,chase);tx=c.wx;ty=c.wy;
    tsp=chase==='flee'?Math.min(c.spec.max*.92,4.7)*(dpl<1100?1:.75):chase?c.spec.max*.9:(c.police?2.4:2.1);
    const tp=c.path[c.tIdx],dl=Math.hypot(tp.x-c.x,tp.y-c.y);
    if(c.turnAng>.5&&(c.pi>c.tIdx||dl<150))tsp=Math.min(tsp,chase&&chase!=='goal'?3.2:(c.turnAng>1.2?1.7:2));   // пожарная — тяжёлая, в поворот как обычный трафик
    if(c.ign>0){c.ign-=dt;tsp=Math.min(tsp,1.6);}                              // проползаем, взаимная блокировка
    else{const bl=!chase&&blocked(c);if(bl===2){tsp=0;c.wait=0;}else if(bl){tsp=0;c.wait+=dt;if(c.wait>3){c.wait=0;c.ign=1.4;}}else c.wait=0;}
  }
  const da=angDiff(Math.atan2(ty-c.y,tx-c.x),c.a);
  const steer=clamp(da*3,-1,1),fw=fwdOf(c);
  if(c.rev>0){c.rev-=dt;return[-1,-steer,false];}
  let thr=fw<tsp-.2?1:(fw>tsp+.4?-1:0);
  if(tsp===0)thr=fw>.15?-1:0;
  if(thr>0&&Math.abs(fw)<.4){c.stuck+=dt;if(c.stuck>(chase?.6:1.4)){c.stuck=0;c.rev=.75;
    if(++c.revN>=3){c.revN=0;if(dpl>700&&!c.bandit&&!c.goal)c.gone=true;else c.routeOk=false;}}}   // застрял намертво: за кадром убираем, на виду — новый маршрут
  else c.stuck=Math.max(0,c.stuck-dt);
  return[thr,steer,false];
}
function explode(c){
  c.dead=true;c.burnT=-1;shake=16;
  if(sfxChannel('boom',c,sfxVol(c.x,c.y,1800),.12))sfxExplosion(sfxVol(c.x,c.y,1800));   // цепочка взрывов — не все разом
  puff(c.x,c.y,'#ffb02e',26,9,.7,14);puff(c.x,c.y,'#ff4a1c',18,7,.6,11);puff(c.x,c.y,'#555',16,4,1.6,16);
  decals.push({k:2,x:c.x,y:c.y,r:38});
  const byPl=!!c.byPlayer&&c!==player.car;        // подбил игрок (выстрелом, тараном или взрывом рядом)
  if(byPl&&c.police)addWanted(1.2,true);         // уничтоженная спецтехника — тяжкое
  if(c.police){const gun=(UNITS[c.type]||UNITS.police).gun;items.push({x:c.x+(R()-.5)*30,y:c.y+(R()-.5)*30,kind:'ammo',gun,n:WEAPONS[gun].drop});}   // из полицейской машины выпадают патроны
  if(c.crew>0){for(let i=0;i<c.crew;i++){const x=c.x+(R()-.5)*40,y=c.y+(R()-.5)*40,p=c.gang?mkGang(x,y,false,c.fac):mkPed(x,y);Object.assign(p,{dead:true,skin:'#3a2a20',a:R()*7});peds.push(p);}   // пассажиры сгорели вместе с тачкой
    if(c.gang)gangAlert(c.x,c.y,c.fac);c.crew=0;c.bandit=false;c.gang=false;}
  if(c.troops+c.cab>0){for(let i=0;i<c.troops+c.cab;i++){const p=mkPed(c.x+(R()-.5)*50,c.y+(R()-.5)*40);Object.assign(p,{unit:'army',dead:true,shirt:UNITS.army.shirt,a:R()*7});peds.push(p);}c.troops=c.cab=0;}   // кабина и солдаты в кузове
  for(const o of cars)if(o!==c&&!o.dead){const d=Math.hypot(o.x-c.x,o.y-c.y)||1;if(d<95){damageCar(o,70,byPl);o.vx+=(o.x-c.x)/d*5;o.vy+=(o.y-c.y)/d*5;}}
  for(const p of peds)if(!p.dead&&Math.hypot(p.x-c.x,p.y-c.y)<95)killPed(p,byPl,(p.x-c.x)*.1,(p.y-c.y)*.1);
  objectsBlast(c.x,c.y,95,byPl);                  // фонари и прочее разрушаемое рядом (objects.js)
  fireFromExplosion(c,byPl);                      // остаются очаги огня — на пожар приедут пожарные
  if(player.car===c)hurtPlayer(999);
  else if(!player.car){const d=Math.hypot(player.x-c.x,player.y-c.y);if(d<95)hurtPlayer(80*(1-d/95)+20);}
}
