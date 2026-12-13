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
// kind — вид урона (vehicles.json › damage_kinds): collision (по умолчанию), bullet, explosion, melee, fire; танк берёт только fire (damage_taken)
// две отметки: прочность 0 — загорается (взрыв через burnT), ниже −OVERKILL×макс. — взрыв сразу (добили горящую)
// виноват игрок (c.byPlayer), только если сам бил машину не раньше BLAME_S с до возгорания или взрыва (data/law.json)
// доля урона вида kind, которую берёт эта машина (vehicles.json › damage_taken; «*» — для остальных видов; по умолчанию 1)
function carDmgMul(spec,kind){return spec.dmgMul[kind]??spec.dmgMul['*']??1;}
// урон, дошедший до машины: из d вычитается mass_soak вида × масса (тяжёлую лёгкий удар не берёт вовсе), остаток — на долю damage_taken
function carDamageTaken(spec,d,kind){return Math.max(0,d-DMG_KINDS[kind].soak*spec.mass)*carDmgMul(spec,kind);}
function damageCar(c,d,byPlayer=false,kind='collision'){if(DEV.god&&c===player.car)return;if(c.dead)return;if(c.ramOnly&&(kind==='bullet'||kind==='explosion'))c.ramFoul=true;   // таран без оружия (missions/tail.js)
  d=carDamageTaken(c.spec,d,kind);if(d<=0)return;if(byPlayer)c.plHitT=time;c.hp-=d;
  const blame=()=>{if(c.plHitT!==undefined&&time-c.plHitT<=BLAME_S)c.byPlayer=true;};
  if(c.hp<=-c.spec.hp*OVERKILL){blame();explode(c);return;}
  if(c.hp<=0&&c.burnT<0){blame();c.burnT=2.6;if(c===player.car)toast(t('toast.car_burning'),'#ff8a3a',2.2);}}
// ---------- МОТОР И АВТОМАТ ----------
// Скорость здесь — в м/с, тяга — в м/с² (px/кадр: × MPS_PX и A_PX). Цифры машины — vehicles.json › engine, общие — › powertrain (PT).
// Мотор крутит колёса через передачу: обороты = скорость × передаточное число (e.ratios — об/мин на 1 м/с, ptGearbox в data.js),
// тяга = момент × передаточное число × КПД, но не больше, чем держат шины (привод → PT.traction). На короткой первой тяга
// большая, но кончается быстро; на длинной высшей — слабее, зато едет быстро. Автомат переключает по оборотам и газу:
// полный газ — до max_rpm, слабый — раньше; без газа и при кикдауне — вниз. Пока идёт переключение (shift_s), тяги нет.
const MPS_PX=DATA_PXM/60,A_PX=DATA_PXM/3600,RPM_W=2*PI/60;   // м/с → px/кадр, м/с² → px/кадр², об/мин → рад/с
// момент мотора на оборотах rpm, Н·м: на холостых — доля, к полке растёт, дальше упирается в мощность; за отсечкой — ноль
function ptTorque(e,rpm){
  const tq=e.nm*(PT.tqIdle+(1-PT.tqIdle)*clamp((rpm-e.idle)/((e.max-e.idle)*PT.tqPeak),0,1));
  return rpm>e.max*1.03?0:Math.min(tq,e.kw*1000/(Math.max(rpm,1)*RPM_W));
}
// тяга мотора, м/с² вдоль кузова (+ вперёд); thr −1…1 — газ (минус — задний ход, тормоз решает carPhysics);
// v — скорость вдоль кузова, м/с; run — мотор заведён (есть водитель); man — механика игрока: передачу выбирает он
// (shiftGear), газ только 0…1, направление — по передаче. Пишет в машину передачу c.gear (−1 — задняя, 0 — нейтраль,
// только в механике; null — мотор заглушен), обороты c.erpm и нагрузку c.eload (0…1) — их слышно в js/engine.js и видно в HUD
function ptDrive(c,thr,v,run,dts,man){
  const e=c.spec.engine,span=e.max-e.idle,a=Math.abs(thr);
  if(!run){c.gear=null;c.erpm=0;c.eload=0;c.shiftT=0;return 0;}
  if(c.gear==null){let g=1;while(g<e.gears&&v*e.ratios[g]>e.idle+span*PT.upLight)g++;c.gear=g;c.shiftT=0;c.since=9;}   // завели на ходу — сразу нужная
  if(!man&&c.gear===0)c.gear=1;                     // из механики в автомат на нейтрали
  if(!man){if(thr<0&&c.gear>0&&v<1.2)c.gear=-1;else if(thr>0&&c.gear<0&&v>-1.2)c.gear=1;}   // автомат: R ⇄ D только почти стоя
  c.shiftT=Math.max(0,(c.shiftT||0)-dts);c.since=(c.since||0)+dts;
  if(c.gear===0){                                    // нейтраль: колёса свободны, газ просто раскручивает мотор
    const rpm=e.idle+span*.95*a;c.erpm=c.erpm?c.erpm+(rpm-c.erpm)*Math.min(1,dts*(rpm>c.erpm?6:3)):rpm;c.eload=a;return 0;}
  const rev=c.gear<0,vs=rev?-v:v,sym=rev&&e.drive==='tracks';   // гусеницы: задний ход — те же передачи, что вперёд (c.rg)
  if(!rev)c.rg=1;else if(!c.rg)c.rg=1;
  if((!man||sym)&&(!rev||sym)&&c.shiftT<=0&&c.since>PT.hold){
    const gi=sym?c.rg:c.gear,wr=Math.max(0,vs*e.ratios[gi-1]),up=e.idle+span*(PT.upLight+(1-PT.upLight)*a*a),dn=e.idle+span*(PT.down0+(PT.down1-PT.down0)*a);
    let ng=gi;
    if(gi<e.gears&&wr>=up)ng=gi+1;
    else if(gi>1&&wr<dn&&vs*e.ratios[gi-2]<e.max*.9)ng=gi-1;   // вниз — если не перекрутит
    if(ng!==gi){if(sym)c.rg=ng;else c.gear=ng;c.shiftT=ng>gi?e.shift:e.shift*.5;c.since=0;}
  }
  const r=rev?(sym?e.ratios[c.rg-1]:e.ratios[0]*PT.rev):e.ratios[c.gear-1],wr=Math.max(0,vs*r);
  const rpm=Math.max(wr,e.idle+span*PT.launch*a);   // ниже — проскальзывает гидротрансформатор: мотор держит обороты трогания
  c.erpm=c.erpm?c.erpm+(rpm-c.erpm)*Math.min(1,dts*(c.shiftT>0?10:18)):rpm;
  let f=0;c.eload=0;
  if(c.shiftT>0){}                                   // переключение: тяги нет
  else if(a>0){f=ptTorque(e,rpm)*a*r*RPM_W*PT.eff/e.kg;c.eload=a;}
  else if(wr>e.idle*1.15)f=-e.nm*PT.ebrake*(wr/e.max)*r*RPM_W/e.kg;   // без газа — торможение мотором
  if(f>0){const vl=rev&&!sym?e.max*.8/r:e.vmax;f=Math.min(f,e.grip)*clamp((vl-vs)/(PT.gov*vl),0,1);}   // шины не держат больше; ограничитель скорости (назад — не до отсечки)
  return rev?-f:f;
}
// сопротивление качению и воздуха, м/с² (модуль; всегда против движения)
const ptDrag=(e,v)=>(Math.abs(v)>.05?e.rollA:0)+e.cd*v*v/e.kg;
// за сколько секунд машина s разгоняется с места до kmh км/ч при полном газе (справочник G); null — не может
function ptAccelTime(s,kmh){
  const c={spec:s},dts=1/60;let v=0;
  for(let i=0;i<60*40;i++){v+=ptDrive(c,1,v,true,dts)*dts;v=Math.max(0,v-ptDrag(s.engine,v)*dts);if(v*3.6>=kmh)return(i+1)*dts;}
  return null;
}
// ---------- МЕХАНИКА (эксперимент) ----------
// B — коробка машины игрока: автомат ⇄ механика (запоминается в браузере). В механике E — передача вверх, Q — вниз (выйти — F / Enter):
// R ← N ← 1 → 2 → …; W — газ, S — только тормоз (назад — включи R). Сцепление автоматическое: с места трогается на любой,
// но на высокой — вяло. Вниз с перекрутом и в R на ходу коробка не пускает. ИИ всегда на автомате
let manualBox=false;try{manualBox=localStorage.getItem('r404box')==='manual';}catch(_){}
function toggleGearbox(){
  manualBox=!manualBox;try{localStorage.setItem('r404box',manualBox?'manual':'auto');}catch(_){}
  toast(t(manualBox?'toast.box_manual':'toast.box_auto'),'#ffd23a',3);
}
const isManual=c=>manualBox&&c===drivenCar()&&!c.spec.heli&&!c.dead;
function shiftGear(d){
  const c=player.car;if(!c||!isManual(c)||c.gear==null)return;
  const e=c.spec.engine,v=fwdOf(c)/MPS_PX,g=c.gear,ng=clamp(g+d,-1,e.gears);if(ng===g)return;
  const deny=()=>{c.gearDeny=time;};                 // коробка не пускает — передача мигает красным в HUD
  if(ng===-1&&v>1.2||g===-1&&v<-1.2)return deny();   // R на ходу вперёд, из R на ходу назад
  if(ng>0&&v*e.ratios[ng-1]>e.max*1.03)return deny();   // перекрут
  c.gear=ng;c.since=0;c.shiftT=ng===0?0:e.shift*(d>0?1:.5);
}
// выравнивание по улице (R в машине, data/vehicles.json › lane_assist): руль, который ведёт машину вдоль ближайшей
// улицы под ней, или null — не на улице, слишком медленно или угол слишком большой (тогда это поворот, а не «миллиметраж»).
// Цель — точка той же улицы на lookahead впереди по ходу, сдвинутая вбок так же, как машина сейчас: на прямой это
// просто «параллельно улице», на плавной дуге руль заранее доворачивает вслед за ней и машина держит свою полосу
// Поворот — передними колёсами (велосипедная модель): угловая скорость = v·tg(угол колёс)/база, а не «вертимся на месте».
// Угол колёс при полном руле падает с ростом скорости (1/(1+(v/fade)²)), поэтому на скорости дуга шире, а на месте не повернуть.
// s.turn калиброван на 3 px/кадр (65 км/ч), как раньше. Гусеницы поворачивают бортами — у них своё.
function steerTf(s,fw,thr){
  if(s.tracks)return(fw<-.2||(fw<.2&&thr<0)?-1:1)*Math.max(Math.abs(clamp(fw/3,-1,1)),.7);
  const f=fw/STEER.fade;return fw/3/(1+f*f);}
function laneAssist(c,k){
  const s=c.spec,fw=fwdOf(c);if(Math.abs(fw)<LANE_AS.minV)return null;
  const ma=fw>0?c.a:c.a+PI;                        // куда машина едет (задним ходом — назад)
  let seg=null,bd=0;
  // улица, которую вели в прошлом кадре, «залипает» (c.laE сбрасывается в input.js, когда R отпущена): на перекрёстке и развилке
  // выбор не перескакивает на боковую улицу или соседнюю дорогу. Прочие — по близости курса, с поправкой на удаление от оси
  forSegsNear(c.x,c.y,g=>{const sd=segD(c.x,c.y,g);if(sd>g.hw+LANE_AS.margin)return;
    const ga=Math.atan2(g.y2-g.y1,g.x2-g.x1),d1=angDiff(ga,ma),d2=angDiff(ga+PI,ma),a=Math.min(Math.abs(d1),Math.abs(d2));   // улица — в обе стороны
    if(a>LANE_AS.max)return;
    const d=a+sd/Math.max(1,g.hw)*.12-(g.e===c.laE?LANE_AS.max:0);
    if(seg==null||d<bd){seg=g;bd=d;}});
  if(!seg){c.laE=null;return null;}
  c.laE=seg.e;
  const e=EDGES[seg.e],L=seg.len||1,ux=(seg.x2-seg.x1)/L,uy=(seg.y2-seg.y1)/L,rx=c.x-seg.x1,ry=c.y-seg.y1;
  const sc=seg.s0+clamp(rx*ux+ry*uy,0,L),off=-rx*uy+ry*ux;   // где машина вдоль улицы и насколько сбоку от оси
  const dir=Math.cos(ma)*ux+Math.sin(ma)*uy>0?1:-1;          // едем по ходу улицы или против
  const p=pointAt(e,clamp(sc+dir*(LANE_AS.look+Math.abs(fw)*60*LANE_AS.lookS),0,e.len));
  // целимся в центр ближайшей полосы СВОЕГО направления (не просто «как сейчас»): с встречки или с линии между полосами
  // машину возвращает на свою сторону, на соседнюю полосу по пути не уходит
  let lo=off,bd2=1e18;for(let k=0;k<e.nl;k++){const o=laneOff(e,e.ow||dir,k),d=Math.abs(o-off);if(d<bd2){bd2=d;lo=o;}}
  const tx=p[0]-p[3]*lo,ty=p[1]+p[2]*lo;
  if(Math.hypot(tx-c.x,ty-c.y)<1)return null;
  const want=Math.atan2(ty-c.y,tx-c.x)+(fw>0?0:PI),d=angDiff(want,c.a);
  // руль, который убрал бы ease-долю угла за кадр (как в carPhysics), не больше полного; задним ходом знак меняется сам (tf<0)
  const tf=steerTf(s,fw,0),rate=s.turn*tf*k/(1+(s.mass-1)*.12*Math.abs(fw)/s.max);
  return Math.abs(rate)<1e-6?null:clamp(d*LANE_AS.ease/rate,-1,1);
}
function carPhysics(c,thr,steer,hb,k){
  const s=c.spec,e=s.engine,ca=Math.cos(c.a),sa=Math.sin(c.a);
  let fw=c.vx*ca+c.vy*sa,lt=-c.vx*sa+c.vy*ca;
  if(c.dead){thr=0;steer=0;hb=true;}
  if(c.sink){thr=0;steer=0;}                       // тонет — не едет (sink.js)
  if(c===player.car){c.st=(c.st||0)+(steer-(c.st||0))*Math.min(1,s.steer*k);steer=c.st;}   // тяжёлый руль доворачивается не сразу
  let pthr=thr;                                    // газ, дошедший до мотора: пока жмём против хода — это тормоз
  const man=isManual(c);
  const pedal=man?thr<0:thr>0&&fw<-.2||thr<0&&fw>.2,v0=Math.abs(fw);   // нажат тормоз (у механики — и на месте)
  const bf=s.brake*(c===player.car?BRAKING.power:1);   // у игрока тормозной путь длиннее; ИИ рассчитывает дистанции на полные тормоза
  if(man){pthr=Math.max(0,thr);if(thr<0)fw-=Math.sign(fw)*Math.min(Math.abs(fw),bf*(-thr)*k);}   // механика: S — только тормоз
  else if(thr>0&&fw<-.2){fw+=bf*thr*k;pthr=0;}
  else if(thr<0&&fw>.2){fw-=bf*(-thr)*k;pthr=0;}
  const run=!c.dead&&!c.sink&&!!c.driver;
  // стоп-сигналы (isBraking, render/vehicles.js) и визг шин (updSkids, engine.js): тормоз или ручник на ходу
  const brk=run&&!(c.frozen>0)&&(pedal||hb&&v0>.2);
  c.brakeT=brk?BRAKING.hold:Math.max(0,(c.brakeT||0)-k/60);
  c.screech=brk&&!s.tracks&&v0>BRAKING.min?clamp((v0-BRAKING.min)/(BRAKING.full-BRAKING.min),.35,1):0;
  fw+=ptDrive(c,pthr,fw/MPS_PX,run,k/60,man)*A_PX*k;
  fw=Math.sign(fw)*Math.max(0,Math.abs(fw)-ptDrag(e,fw/MPS_PX)*A_PX*k);   // воздух и качение: до нуля, не назад
  fw=clamp(fw,s.tracks?-s.max:-s.max*.45,c.flat&&!s.tracks?s.max*RBLK.flat:s.max);   // пробитые шипами шины (гусеницам шипы не страшны)
  // Занос: пока боковая скорость lt мала, шины держат (s.grip гасит её за кадр). Когда lt выше порога (резкий руль на скорости,
  // газ в пол на заднем приводе, ручник) — шины срываются в скольжение: сцепление падает (DRIFT.slideGrip), машину ведёт боком,
  // а руль доворачивает её сильнее — это и есть дрифт. Назад к сцеплению — когда lt упала ниже DRIFT.regain порога.
  // Ручник запирает задние колёса: срыв сразу, чуть тормозит, но не гасит скорость в ноль (с газом дрифт можно держать).
  const DR=DRIFT,L=DR.limit*s.max;let slide=0;
  if(!s.tracks&&!c.dead){
    const al=Math.abs(lt);let want=c.slide>.5?(al>L*DR.regain?1:0):(al>L?1:0);
    if(hb&&Math.abs(fw)>DR.hbMinV)want=1;
    else if(!want&&e.drive!=='fwd'&&c.eload>.85&&fw>0&&Math.abs(steer)>.5&&al>L*DR.power)want=1;   // газ в пол + руль на заднем/полном приводе: задок идёт в занос
    slide=c.slide=(c.slide||0)+(want-(c.slide||0))*Math.min(1,DR.ease*k);
  }else c.slide=0;
  const gs=hb?DR.hbGrip:DR.slideGrip,heavy=clamp((s.mass-1)*DR.massGrip,0,.7);   // тяжёлые машины скользят неохотно
  const grip=s.grip+(gs+(s.grip-gs)*heavy-s.grip)*slide;
  if(slide>.05)fw*=Math.pow(1-DR.scrub*Math.min(3,Math.abs(lt)/L)*slide,k);   // боковое скольжение съедает скорость
  if(hb)fw*=Math.pow(s.mass>2?.985:DR.hbBrake,k);  // ручник тяжёлую машину почти не тормозит
  // гусеницы: разворот на месте (назад — руль наоборот, как у машины)
  const tf=steerTf(s,fw,thr);
  let base=steer*s.turn*tf*k/(1+(s.mass-1)*.12*Math.abs(fw)/s.max);   // на скорости тяжёлые поворачивают шире
  if(!s.tracks&&Math.abs(fw)>.01){const lim=STEER.latA*k/Math.abs(fw);base=clamp(base,-lim,lim);}   // предел бокового ускорения: на скорости машина «сносится» наружу дуги (недостаточная поворачиваемость)
  const dyaw=base*(1+DR.yaw*slide+(hb&&!s.tracks?DR.hbYaw:hb?.4:0));   // в заносе руль доворачивает сильнее
  // тело вращается вокруг задней оси, а не вокруг центра: центр масс уходит вбок на yaw·lr от неё (шины тянут боковую скорость к этой величине, а не к нулю)
  const lat=s.tracks?0:dyaw/k*s.w*STEER.cgRear*(1-slide);
  lt=lat+(lt-lat)*Math.pow(grip,k);
  c.vx=ca*fw-sa*lt;c.vy=sa*fw+ca*lt;
  carInWater(c,k);                                 // в воде вязнет и тонет (sink.js)
  const na=c.a+dyaw
    +(c.av||0)*k;                                   // закрутка от удара
  c.av=(c.av||0)*Math.pow(.86,k);
  if(!carHits(c,c.x,c.y,na))c.a=na;else c.av=0;
  let imp=0;
  const bn=s.mass>2?-.12:-.3;                      // тяжёлые от стены почти не отскакивают
  const nx=c.x+c.vx*k;if(!carHits(c,nx,c.y,c.a))c.x=nx;else{imp+=Math.abs(c.vx);c.vx*=bn;}
  const ny=c.y+c.vy*k;if(!carHits(c,c.x,ny,c.a))c.y=ny;else{imp+=Math.abs(c.vy);c.vy*=bn;}
  if(imp>1.6){damageCar(c,(imp-1.6)*12);carCrashSfx(c,c.x,c.y,imp);if(c===player.car)shake=Math.min(12,imp*1.6*Math.sqrt(s.mass));puff(c.x+Math.cos(c.a)*c.spec.w/2,c.y+Math.sin(c.a)*c.spec.w/2,'#ccc',3,2,.4,4);}
  if(c===player.car&&(Math.abs(lt)>2.3||slide>.5&&Math.abs(lt)>L*DR.smoke)){   // следы и дым из-под задних колёс
    const hw=s.w/2-6,hh=s.h/2-3;for(const sgn of[-1,1]){const wx=c.x-ca*hw-sa*hh*sgn,wy=c.y-sa*hw+ca*hh*sgn;decals.push({k:1,x:wx,y:wy});if(R()<.35)puff(wx,wy,'rgba(225,225,225,.55)',1,.6,.7,6);}}
}
// выбор следующей улицы на перекрёстке
function chooseNext(c,chase){
  const e=EDGES[c.e],nid=c.dir>0?e.b:e.a,n=NODES[nid],h0=headAt(e,c.dir,true);
  let opts=n.edges.filter(id=>id!==c.e);if(!opts.length)opts=[c.e];
  let cand=opts.map(id=>{const f=EDGES[id],d=id===c.e?-c.dir:(f.a===nid?1:-1),ad=angDiff(headAt(f,d,false),h0);return{id,d,f,turn:Math.abs(ad),right:ad>0};});
  const legal=cand.filter(o=>!o.f.ow||o.d===o.f.ow);if(legal.length&&chase!=='goal')cand=legal;   // спецмашина на вызове может и против одностороннего   // против одностороннего — только если иначе тупик
  if(!chase||chase==='flee'){const open=cand.filter(o=>o.f.deadDir!==o.d);if(open.length&&c.e!==undefined&&EDGES[c.e].deadDir!==c.dir)cand=open;}   // в тупик без разворота не едем (если мы сами не в тупике)
  let pick=cand[0];
  if(chase==='flee'){let bd=-1;for(const o of cand){const fn=NODES[o.d>0?o.f.b:o.f.a],dd=((fn.x-player.x)**2+(fn.y-player.y)**2)*(.55+R()*.9)*(o.turn<.5?1.2:1);if(dd>bd){bd=dd;pick=o;}}}   // бандиты: подальше от игрока, но не всегда предсказуемо
  else if(chase==='scene'){const T=c.hunt;let bd=1e18;for(const o of cand){const fn=NODES[o.d>0?o.f.b:o.f.a];   // сцена за окном метро: погоня — к цели, удирающий — вдоль линии (metroscenes.js)
    const dd=T?(fn.x-T.x)**2+(fn.y-T.y)**2:-((fn.x-c.x)*c.runX+(fn.y-c.y)*c.runY)*(.8+R()*.4)+o.turn*60;if(dd<bd){bd=dd;pick=o;}}}
  else if(chase==='goal'&&c.goal){const D=goalDist(c.goal);let bd=1e18;for(const o of cand){const fn=o.d>0?o.f.b:o.f.a,dd=(o.id===D.e?0:D.d[fn])+o.turn*5;if(dd<bd){bd=dd;pick=o;}}}   // по кратчайшему пути
  else if(chase){const D=chaseField(chaseAim(c));let bd=1e18;for(const o of cand){const fn=o.d>0?o.f.b:o.f.a,dd=(o.id===D.e?0:D.d[fn])+o.turn*5;if(dd<bd){bd=dd;pick=o;}}}   // по улицам до цели (carai.js › chaseField); перехватчик — до точки впереди игрока
  else{let tw=0;for(const o of cand){o.w=o.turn<.5?2.4:1;tw+=o.w;}let r=R()*tw;for(const o of cand){r-=o.w;if(r<=0){pick=o;break;}}}
  if(c.fixTurn)pick=cand.reduce((u,v)=>v.turn<u.turn?v:u);   // полигон ИИ: на перекрёстке едем прямо (aitest.js)
  c.ne=pick.id;c.ndir=pick.d;c.turnAng=pick.turn;c.turnR=pick.right;
}
// точка на расстоянии st от начала ребра по ходу движения, сдвинутая от оси на o (laneOff в world/roads.js)
function lanePt(e,dir,st,o){const s=dir>0?st:e.len-st,p=pointAt(e,s);return{x:p[0]-p[3]*o,y:p[1]+p[2]*o};}
// ближайшая полоса к точке x,y на ребре e при движении в сторону dir
function laneAt(e,dir,x,y){const q=nearest(x,y),o=q.e===e.id?(x-q.x)*-q.ty+(y-q.y)*q.tx:0;let bk=e.nl-1,bd=1e18;
  for(let k=0;k<e.nl;k++){const d=Math.abs(laneOff(e,dir,k)-o);if(d<bd){bd=d;bk=k;}}return bk;}
function headS(e,dir,st){const p=pointAt(e,dir>0?st:e.len-st);return Math.atan2(p[3]*dir,p[2]*dir);}
// на поворотах съезжаем с полосы заранее, чтобы радиус дуги был по силам машине
function turnD(n,turn,len,c){return Math.min(len*.45,turn>.5?Math.max(n.r,3/c.spec.turn+27):n.r);} // 3/turn — мин. радиус разворота
// путь по текущему ребру от s0 до точки поворота + дуга Безье на полосу следующей улицы.
// Перед поворотом перестраиваемся: направо — в правую полосу, налево и на разворот — в левую; прямо — своя полоса,
// (иногда перестраиваемся в случайную, LANES.spread), на следующей улице — та же по счёту от тротуара
function buildCarPath(c,s0,chase){
  const e=EDGES[c.e];chooseNext(c,chase);
  const n=NODES[c.dir>0?e.b:e.a],f=EDGES[c.ne],s1=e.len-turnD(n,c.turnAng,e.len,c),P=[];
  const ln=c.ln=clamp(c.ln??e.nl-1,0,e.nl-1),turn=c.turnAng>.5,xl=turn?(c.turnR?e.nl-1:0):e.nl>1&&R()<LANES.spread?(R()*e.nl)|0:ln;
  c.nln=turn?(c.turnR?f.nl-1:0):clamp(f.nl-1-(e.nl-1-xl),0,f.nl-1);
  const o0=laneOff(e,c.dir,ln),o1=laneOff(e,c.dir,xl),ch0=Math.max(s0,s1-LANES.change);
  const L=Math.max(0,s1-s0),k=Math.max(1,Math.ceil(L/36));                  // короткое ребро: не возвращаемся назад
  for(let i=0;i<=k;i++){const s=s0+L*i/k,u=clamp((s-ch0)/Math.max(1,s1-ch0),0,1);P.push(lanePt(e,c.dir,s,o0+(o1-o0)*u*u*(3-2*u)));}
  c.tIdx=P.length-1;
  const d2=turnD(n,c.turnAng,f.len,c),q=lanePt(f,c.ndir,d2,laneOff(f,c.ndir,c.nln)),p0=P[P.length-1];
  if(c.turnAng>.15){
    const h0=headS(e,c.dir,s1),h1=headS(f,c.ndir,d2),u0x=Math.cos(h0),u0y=Math.sin(h0),u1x=Math.cos(h1),u1y=Math.sin(h1);
    const den=u0x*u1y-u0y*u1x,wx=q.x-p0.x,wy=q.y-p0.y,dist=Math.hypot(wx,wy);
    let cx=(p0.x+q.x)/2,cy=(p0.y+q.y)/2;
    if(Math.abs(den)>.1){const tv=(wx*u1y-wy*u1x)/den;if(tv>0&&tv<dist*1.5){cx=p0.x+u0x*tv;cy=p0.y+u0y*tv;}}
    for(const tv of[.25,.5,.75]){const m=1-tv;P.push({x:m*m*p0.x+2*tv*m*cx+tv*tv*q.x,y:m*m*p0.y+2*tv*m*cy+tv*tv*q.y});}
  }
  c.path=P;c.pi=0;c.ns=d2;
}
function initRoute(c,chase){
  const q=nearest(c.x,c.y),e=EDGES[q.e],dir=e.ow||((Math.cos(c.a)*q.tx+Math.sin(c.a)*q.ty)>=0?1:-1);
  c.e=q.e;c.dir=dir;c.ln=laneAt(e,dir,c.x,c.y);buildCarPath(c,(dir>0?q.s:e.len-q.s)+30,chase);c.routeOk=true;
}
function followRoute(c,chase){
  for(let g=0;g<4;g++){
    const p=c.path[c.pi],dx=p.x-c.x,dy=p.y-c.y,d=Math.hypot(dx,dy);
    const behind=d<60&&Math.abs(angDiff(Math.atan2(dy,dx),c.a))>1.2;          // точка сбоку/сзади — не кружим вокруг неё
    if(d>=(c.pi>c.tIdx?20:30)&&!behind)break;
    c.pi++;c.revN=0;
    if(c.pi>=c.path.length){c.e=c.ne;c.dir=c.ndir;c.ln=c.nln;buildCarPath(c,c.ns,chase);}
  }
  const p=c.path[c.pi];c.wx=p.x;c.wy=p.y;
}
// Объезд, обгон, езда за передним, предсказание столкновений и тактика погони — js/carai.js (dodgeStep, aiFollow, aiThreat, pursueDirect…)
function blocked(c){
  const ca=Math.cos(c.a),sa=Math.sin(c.a),look=42+Math.max(0,fwdOf(c))*9;
  const chk=(x,y,wid)=>{const dx=x-c.x,dy=y-c.y,lx=dx*ca+dy*sa,ly=-dx*sa+dy*ca;return lx>12&&lx<look&&Math.abs(ly)<wid;};
  if(rbAhead(chk))return 2;                          // блокпост: стоим в очереди
  const cur=c.dodge||0,dg=!!c.dodgeT;
  for(const o of cars)if(o!==c&&chk(o.x,o.y,17)){
    if(dg){const dx=o.x-c.x,dy=o.y-c.y;if(Math.abs(-dx*sa+dy*ca+cur)<Math.max(17,(o.spec.h+c.spec.h)/2+2))continue;}   // при объезде препятствие в исходной полосе не в счёт
    return true;}
  if(!player.car&&!player.up&&state==='play'&&chk(player.x,player.y,14))return true;
  for(const p of peds)if(!p.dead&&!p.up&&chk(p.x,p.y,19))return true;   // на мосту над дорогой — не помеха
  return false;
}
function updAI(c){
  if(c.race&&c.race.hold)return[0,0,true];            // гонка: на решётке ждут отсчёта (missions/race.js)
  const chase=c.goal?'goal':c.sceneCar?'scene':c.bandit&&state==='play'?'flee':c.hostile&&state==='play'?true:c.police&&stars()>0&&state==='play';
  const dpl=Math.hypot(player.x-c.x,player.y-c.y),T=chase==='scene'?c.hunt:player,dT=T?Math.hypot(T.x-c.x,T.y-c.y):1e9;   // T — кого догоняют (сцена метро — свою цель)
  const A=aiSt(c),cop=chase===true&&c.police;                                      // cop — полиция в погоне за игроком (тактика — carai.js)
  let tx,ty,tsp,ut=null;
  if(cop){copRoles();c.aimPt=chaseAim(c);}
  const aim=cop?c.aimPt:player,dA=cop?Math.hypot(aim.x-c.x,aim.y-c.y):dpl;
  if(chase==='goal'&&!c.goal.race){                    // пожарная машина едет на пожар: по улицам, вблизи — напрямую; достаёт струёй — встаёт и тушит
    const g=c.goal,dg=Math.hypot(g.x-c.x,g.y-c.y);
    if(g.ride){                                        // такси с пассажиром / на вызове (missions/ride.js): у цели встаёт, последние метры — напрямую
      const stop=g.pick?RIDEC.stop:RIDEC.arrive*.6;
      if(dg<stop){const fw=fwdOf(c);return[fw>.15?-1:fw<-.15?1:0,0,true];}
      if(dg<RIDEC.approach){tx=g.x;ty=g.y;c.routeOk=false;c.chaseMode=null;tsp=Math.max(.8,Math.min(2,dg/40));}
    }else{
    c.hoseAt=dg<c.spec.water.range*1.6?flameInReach(c,g):null;
    if(c.hoseAt){const fw=fwdOf(c);return[fw>.15?-1:fw<-.15?1:0,0,true];}
    if(dg<220){tx=g.x;ty=g.y;c.routeOk=false;c.chaseMode=null;tsp=Math.max(.8,Math.min(2,dg/40));}}
  }
  if(tx!==undefined){/* пожар рядом — едем прямо на него (выше) */}
  else if(cop&&dA<PURSUIT.direct&&(dA<70||aiLine(c,aim.x,aim.y))){   // полиция: цель рядом и по прямой нет стен — едем напрямую (роль: таран, подрезание, перехват, коробочка)
    c.routeOk=false;c.chaseMode=null;
    [tx,ty,tsp]=pursueDirect(c,aim,dA);
    const av=aiAvoid(c,tx,ty,player.car);tx=av[0];ty=av[1];tsp*=av[2];
  }
  else if(cop&&(ut=copUturn(c,aim,dA))){                 // цель за спиной — разворачиваемся (carai.js)
    [tx,ty,tsp]=ut;c.chaseMode=null;
    const av=aiAvoid(c,tx,ty,player.car);tx=av[0];ty=av[1];tsp*=av[2];
  }
  else if(!cop&&chase===true&&dpl<270||chase==='scene'&&dT<230){
    tx=T.x;ty=T.y;c.routeOk=false;
    const da=Math.abs(angDiff(Math.atan2(ty-c.y,tx-c.x),c.a));
    tsp=c.spec.max*(da>1.1?.45:1);
    if(chase===true&&!player.car&&dpl<80)tsp=.6;
    if(c.hostile&&dpl<DRIVE_BY.hold)tsp=Math.min(tsp,Math.max(1.2,player.car?Math.hypot(player.car.vx,player.car.vy):0));   // банда у игрока: не таранит, держится рядом и стреляет из окна (gangs.js)
    const pc=chase===true&&player.car&&player.car!==c?player.car:null,pv=pc?Math.hypot(pc.vx,pc.vy):0;
    if(pc&&pv>PURSUIT.minSp&&dpl<PURSUIT.reach){                 // подрезание: обгон сбоку, потом поворот перед носом и торможение
      if(c.cutter===undefined)c.cutter=R()<PURSUIT.share;
      const hx=pc.vx/pv,hy=pc.vy/pv,nx=-hy,ny=hx,rx=c.x-pc.x,ry=c.y-pc.y,along=rx*hx+ry*hy,lat=rx*nx+ry*ny;
      const L=pc.spec.w,D=pv*60*PURSUIT.lead+L;
      if(c.cutter&&along<D*1.6){
        const sd=lat<0?-1:1,k=clamp((along-L*.3)/(L*1.2),0,1);  // k: 0 — идёт рядом, 1 — уже впереди и заходит поперёк
        tx=pc.x+hx*D+nx*sd*PURSUIT.side*(1-k);ty=pc.y+hy*D+ny*sd*PURSUIT.side*(1-k);
        tsp=Math.min(c.spec.max,k<1?pv*PURSUIT.over+.4:pv*PURSUIT.brake);
      }
    }
    if(chase==='scene')tsp=T.caught?(dT<110?0:Math.min(tsp,2.5)):dT<90?Math.min(tsp,fwdOf(T)+.7):tsp;   // вплотную — прижимается, а не таранит насмерть; зажали — встаёт рядом
    if(chase===true){const av=aiAvoid(c,tx,ty,player.car);tx=av[0];ty=av[1];tsp*=av[2];}   // стены и чужие машины на пути — объезд усами
  }else if(chase==='scene'&&c.track){[tx,ty,tsp]=sceneTrackStep(c);c.routeOk=false;}   // погоня сцены метро — по треку вдоль линии (metroscenes.js)
  else{
    if(!c.routeOk||c.chaseMode!==chase||cop&&c.roleX!==c.role){c.chaseMode=chase;c.roleX=c.role;initRoute(c,chase);}
    followRoute(c,chase);tx=c.wx;ty=c.wy;
    const e=EDGES[c.e],v0=Math.max(0,fwdOf(c)),fr=aiFrame(c),scan=aiScan(c,DODGE.look+v0*DODGE.lookS+80,AIP.rejoin+150,e.lw*2.4,fr.h);   // что впереди и рядом, в осях полосы (carai.js)
    const base=chase==='flee'?Math.min(c.spec.max*.92,4.7)*(dpl<1100?1:.75):chase==='scene'?sceneSpeed(c):c.race?c.spec.max*c.race.k:chase?c.spec.max*.9*(c.goal&&c.goal.k||1):Math.min((c.police?2.4:2.1)*A.cm,c.spec.max*.9);   // у водителя свой темп (traffic.json › ai › cruise_spread)
    const dodging=chase!=='scene'&&dodgeStep(c,scan,base,chase,fr);
    if(c.dodge){const pp=c.pi>0?c.path[c.pi-1]:null,q=c.path[c.pi],h=pp&&Math.hypot(q.x-pp.x,q.y-pp.y)>1?Math.atan2(q.y-pp.y,q.x-pp.x):c.a;tx-=Math.sin(h)*c.dodge;ty+=Math.cos(h)*c.dodge;}   // объезд: цель смещена вбок от полосы
    tsp=base;
    const tp=c.path[c.tIdx],dl=Math.hypot(tp.x-c.x,tp.y-c.y);
    if(c.turnAng>.5&&(c.pi>c.tIdx||dl<150))tsp=Math.min(tsp,chase&&chase!=='goal'?3.2:(c.turnAng>1.2?1.7:2)*(chase==='goal'?AIP.goalTurn:1));   // пожарная — тяжёлая, в поворот как обычный трафик
    if(c.ign>0){c.ign-=dt;tsp=Math.min(tsp,1.6);}                              // проползаем, взаимная блокировка
    else{
      const fl=aiFollow(c,scan,chase),th=chase==='scene'?Infinity:aiThreat(c,base),lim=Math.min(fl.cap,th);   // езда за передним и уступание тем, кто пересекает путь
      tsp=Math.min(tsp,lim);
      const bl=!chase&&blocked(c),held=bl===true||lim<.15&&Math.abs(fwdOf(c))<.4;
      if(bl===2){tsp=0;c.wait=0;}else if(bl){tsp=0;c.wait+=dt;if(c.wait>3){c.wait=0;c.ign=1.4;}}
      else if(held){c.wait+=dt;if(c.wait>(chase?1.6:3)){c.wait=0;c.ign=1.4;}}else c.wait=0;}
    if(dodging&&tsp>0)tsp=A.pass?Math.min(c.spec.max*.92,Math.max(tsp,base*AIP.boost)):Math.min(tsp,DODGE.speed);   // стоящего объезжаем осторожно, медленного — обгоняем бодро
  }
  const da=angDiff(Math.atan2(ty-c.y,tx-c.x),c.a);
  const steer=clamp(da*3,-1,1),fw=fwdOf(c);
  if(c.rev>0){c.rev-=dt;return[-1,-steer,false];}
  let thr=fw<tsp-.2?Math.min(1,.35+(tsp-fw)*.45):(fw>tsp+.4?-1:0);   // газ по отставанию: трафик спокойно, погоня — в пол (автомат переключает раньше или позже)
  if(tsp===0)thr=fw>.15?-1:0;
  if(thr>0&&Math.abs(fw)<.4){c.stuck+=dt;if(c.stuck>(chase?1.2:2)){c.stuck=0;c.rev=.75;
    if(++c.revN>=3){c.revN=0;if(dpl>700&&!c.bandit&&!c.goal&&!c.scene)c.gone=true;else c.routeOk=false;}}}   // застрял намертво: за кадром убираем, на виду — новый маршрут
  else c.stuck=Math.max(0,c.stuck-dt);
  return[thr,steer,false];
}
function explode(c){
  c.dead=true;c.burnT=-1;shake=16;
  if(sfxChannel('boom',c,sfxVol(c.x,c.y,1800),.12))sfxExplosion(sfxVol(c.x,c.y,1800));   // цепочка взрывов — не все разом
  puff(c.x,c.y,'#ffb02e',26,9,.7,14);puff(c.x,c.y,'#ff4a1c',18,7,.6,11);puff(c.x,c.y,'#555',16,4,1.6,16);
  decals.push({k:2,x:c.x,y:c.y,r:38});
  const byPl=!!c.byPlayer&&c!==player.car;        // прямо подбил игрок (выстрелом или тараном); последствия взрыва (цепочка, жертвы, огонь) на него не вешаются
  if(byPl&&c.police)addWanted(1.2,true);         // уничтоженная спецтехника — тяжкое
  if(c.police){const gun=(UNITS[c.type]||UNITS.police).gun;items.push({x:c.x+(R()-.5)*30,y:c.y+(R()-.5)*30,kind:'ammo',gun,n:WEAPONS[gun].drop});}   // из полицейской машины выпадают патроны
  const armed=carArmed(c);carBurn(c);              // кто был внутри — остаётся лежать рядом (occupants.js)
  if(armed){if(c.gang)gangAlert(c.x,c.y,c.fac);c.bandit=false;c.gang=false;c.hostile=false;}
  for(const o of cars)if(o!==c&&!o.dead&&!heliAir(o)){const d=Math.hypot(o.x-c.x,o.y-c.y)||1;if(d<95){damageCar(o,70,false,'explosion');o.vx+=(o.x-c.x)/d*5;o.vy+=(o.y-c.y)/d*5;}}
  for(const p of peds)if(!p.dead&&!(p.z>1)&&Math.hypot(p.x-c.x,p.y-c.y)<95)killPed(p,false,(p.x-c.x)*.1,(p.y-c.y)*.1);
  objectsBlast(c.x,c.y,95,false);                  // фонари и прочее разрушаемое рядом (objects.js)
  fireFromExplosion(c,false);                      // остаются очаги огня — на пожар приедут пожарные
  if(player.car===c)hurtPlayer(999);
  else if(!player.car&&!(player.z>1)){const d=Math.hypot(player.x-c.x,player.y-c.y);if(d<95)hurtPlayer(80*(1-d/95)+20);}
}
