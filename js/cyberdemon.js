// «Район 404» — кибердемон: выходит из огненного портала на краю карты, идёт к игроку и бьёт ракетами.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- КИБЕРДЕМОН ----------
// Один на карте. Приходит за тем, кто слишком долго бродит по краю мира: пока игрок за границей карты (edge.js), копится заряд
// (CYBER.charge с на полной силе края; слабее край — медленнее, вернулся — заряд стекает за CYBER.decay с), и чем он полнее,
// тем сильнее проступает череп края (`edgeShown` в edge.js) — это индикатор. Заряд полон — череп гаснет, а в кольце minD…maxD от игрока
// на свободной точке внутри карты из портала выходит демон (CYBER.portal с — ещё не стреляет и неуязвим). Идёт на игрока напрямую,
// обходит стены боком; ближе CYBER.stand останавливается и стреляет залпом из пусковой на правой руке. Рука наводится на цель
// (с упреждением) независимо от корпуса. Топчет людей и машины под ногами. Из убитого выпадает BFG (bfg.js).
// Пули игрока и взрывы (blast в tank.js) ранят его; числа — data/cyberdemon.json (CYBER в data.js).
// Устройство: cyber — сам демон (или null), cyberRk — его ракеты, cyberCh — заряд (с), cyberVis — доля заряда, плавно, для черепа.
let cyber=null,cyberRk=[],cyberCh=0,cyberVis=0,cyberDone=false;   // cyberDone — демона уже убили: больше не придёт, череп края не показывается
try{if(new URLSearchParams(location.search).get('cyber')==='1')cyberCh=CYBER.charge;}catch(_){}      // ?cyber=1 — сразу, для отладки
let cyberQuiet=0;                                   // после гибели демона ещё пару секунд звёзды не начисляются (его последний взрыв, добитые рядом машины)
const cyberLive=()=>!!cyber&&!cyber.dying&&cyber.portalT<=0;   // демон в бою: вышел из портала и не умирает
const cyberBrawl=()=>!!cyber||cyberQuiet>0||!!HELLK;         // идёт схватка: розыск не растёт (addWanted и wantedAtLeast в state.js)
const cyberNear=(p,d)=>cyberLive()&&Math.hypot(cyber.x-p.x,cyber.y-p.y)-cyber.r<d;   // демон ближе d от точки p (cops.js: силовики бьют его первым делом)
const cyberInside=(x,y)=>BOUND.length?inBound(x,y):x>0&&y>0&&x<MW&&y<MH;
// свободная точка внутри карты в кольце minD…maxD от игрока (кольцо понемногу расширяется); null — не нашлась
function cyberNearSpot(){
  const C=CYBER;
  // пробуем точки в кольце, оно понемногу расширяется (игрок стоит за краем — внутри карты кольцо найдёт точки только на 70+ м);
  // из подошедших берём ближайшую к игроку, чтобы демона было видно
  let best=null,bd=1e18,first=-1;
  for(let i=0;i<300;i++){
    if(first>=0&&i>=first+30)break;                                      // первую подходящую нашли — ещё 30 проб ищем ближе
    const a=R()*2*PI,d=(C.minD+R()*(C.maxD-C.minD))*(1+i/40),x=player.x+Math.cos(a)*d,y=player.y+Math.sin(a)*d;
    if(!cyberInside(x,y)||solidCircle(x,y,C.rad*1.3))continue;
    if(first<0)first=i;
    const dd=Math.hypot(x-player.x,y-player.y);if(dd<bd){bd=dd;best={x,y};}}
  if(best&&bd>C.minD){                                                   // подтягиваем к игроку, пока точка остаётся внутри карты и свободна
    let lo=0,hi=1;for(let i=0;i<8;i++){const u=(lo+hi)/2,x=best.x+(player.x-best.x)*u,y=best.y+(player.y-best.y)*u;
      if(cyberInside(x,y)&&!solidCircle(x,y,C.rad*1.3)&&Math.hypot(x-player.x,y-player.y)>=C.minD)lo=u;else hi=u;}
    best={x:best.x+(player.x-best.x)*lo,y:best.y+(player.y-best.y)*lo};}
  return best;}
// заряд края: растёт, пока игрок за границей карты (на полной силе — 1 с за секунду), иначе стекает; на каждом кадре сглаживает долю для черепа
function cyberCharge(can){
  const C=CYBER;
  if(!can||cyberDone)cyberCh=0;                      // демон уже есть или убит: заряд не копится
  else if(state==='play'&&!METRO_P){
    if(cyberCh>=C.charge&&spawnCyber())cyberCh=0;   // заряд полон (набрался на краю или ?cyber=1) — череп гаснет, демон вышел
    else if(EDGE_S.k>.02)cyberCh=Math.min(C.charge,cyberCh+dt*EDGE_S.k);
    else cyberCh=Math.max(0,cyberCh-dt*C.charge/C.decay);}
  cyberVis+=(cyberCh/C.charge-cyberVis)*Math.min(1,dt*(cyberCh>0?2:3));}
function spawnCyber(){
  if(cyber)return cyber;const C=CYBER,sp=cyberNearSpot();if(!sp)return null;
  cyber={cyber:true,x:sp.x,y:sp.y,a:Math.atan2(player.y-sp.y,player.x-sp.x),ga:0,hp:C.hp,mhp:C.hp,r:C.rad,step:0,flash:0,portalT:C.portal,pt0:C.portal,
    burst:0,gapT:0,reloadT:1.2,swing:0,swingHit:false,meleeCd:0,recoil:0,mflash:0,stuckT:0,side:0,sideT:0,dying:0,pvx:0,pvy:0,lx:player.x,ly:player.y,ramT:0,stepSfx:0,seen:false};
  cyber.ga=cyber.a;
  toast(t('cyber.arrives'),'#ff5a3a',4);
  sfxCyberRoar(clamp(1-Math.hypot(sp.x-player.x,sp.y-player.y)/2400,.25,1));shake=Math.max(shake,5);
  return cyber;}
// больница или участок (resetWorld): демон и его ракеты исчезают, заряд края с нуля; убитый остаётся убитым
function cyberReset(){cyber=null;cyberRk=[];cyberCh=0;cyberVis=0;cyberQuiet=0;}
// отладка из консоли: devCyber() — выпустить сейчас
function devCyber(){return spawnCyber();}
// плечо ракетной руки в мире (точка, из которой вытянута пусковая) и дуло по текущему углу руки ga
function cyberShoulder(c){const ca=Math.cos(c.a),sa=Math.sin(c.a),lx=c.r*.1,ly=c.r*.85;return{x:c.x+ca*lx-sa*ly,y:c.y+sa*lx+ca*ly};}
function cyberMuzzle(c){const s=cyberShoulder(c),L=c.r*1.95-c.recoil*c.r*.25;return{x:s.x+Math.cos(c.ga)*L,y:s.y+Math.sin(c.ga)*L};}
// цель демона: машина игрока или он сам; null — прячется (метро, на высоте, не в игре)
function cyberTarget(){
  if(state!=='play'||METRO_P||player.z>1)return null;
  const o=player.car||player;return{x:o.x,y:o.y};}
// выстрел одной ракетой в сторону руки (разброс — CYBER.spread)
function cyberFire(c){
  const C=CYBER,m=cyberMuzzle(c),a=c.ga+(R()*2-1)*C.spread,ca=Math.cos(a),sa=Math.sin(a);
  cyberRk.push({x:m.x,y:m.y,vx:ca*C.rk.speed*.35,vy:sa*C.rk.speed*.35,a,left:C.rk.range,age:0});
  c.recoil=1;c.mflash=.12;shake=Math.max(shake,2.5);
  puff(m.x,m.y,'#ffcf6a',5,3,.12,5);puff(m.x-ca*6,m.y-sa*6,'#d8d2c4',7,2.2,.6,7);
  sfxRocket();panic(c.x,c.y,520);}
// пуля (или осколок) в точке x,y попала в корпус? тогда урон dmg; возвращает true — снаряд израсходован
// враг демона среди силовиков: ближайший пеший коп/солдат или патрульная машина в зоне огня (null — нет)
function cyberFoe(c){let best=null,bd=CYBER.range;
  for(const p of peds)if(p.cop&&!p.dead&&!(p.z>1)){const d=Math.hypot(p.x-c.x,p.y-c.y);if(d<bd){bd=d;best=p;}}
  for(const v of cars)if(v.police&&!v.dead&&!heliAir(v)){const d=Math.hypot(v.x-c.x,v.y-c.y);if(d<bd){bd=d;best=v;}}
  return best;}
// удар когтями: всё в секторе перед демоном — людей насмерть, машины мнёт и отбрасывает, игроку пешком — урон и отброс
function cyberMelee(c){
  const M=CYBER.melee,ca=Math.cos(c.a),sa=Math.sin(c.a);
  const inArc=(x,y,pad)=>{const dx=x-c.x,dy=y-c.y,dd=Math.hypot(dx,dy);return dd<M.range+pad&&(dd<c.r*.5||Math.abs(angDiff(Math.atan2(dy,dx),c.a))<M.arc);};
  for(const p of peds)if(!p.dead&&!(p.z>1)&&inArc(p.x,p.y,0))killPed(p,false,ca*3,sa*3);
  for(const v of cars){if(v.dead||heliAir(v)||!inArc(v.x,v.y,carRad(v)*.5))continue;
    damageCar(v,M.carDmg,false,'melee');v.vx+=ca*M.push/v.spec.mass;v.vy+=sa*M.push/v.spec.mass;
    if(v===player.car)shake=Math.max(shake,7);}
  if(!player.car&&state==='play'&&!METRO_P&&!(player.z>1)&&inArc(player.x,player.y,0)){
    hurtPlayer(M.dmg,c);moveCircle(player,ca*14,sa*14,6);shake=Math.max(shake,6);}
  const fx=c.x+ca*c.r*1.5,fy=c.y+sa*c.r*1.5;puff(fx,fy,'#ffd7a0',6,3.5,.2,3);puff(fx,fy,'#7a1208',4,2.5,.35,3);sfxPunch('body');}
function cyberHitAt(x,y,dmg){
  const c=cyber;if(!c||c.dying||c.portalT>0)return false;
  if((c.x-x)**2+(c.y-y)**2>c.r*c.r*.72)return false;
  cyberHurt(dmg,x,y);return true;}
function cyberHurt(d,x,y){
  const c=cyber;if(!c||c.dying||c.portalT>0)return;
  c.hp-=d;c.flash=.12;
  puff(x,y,'#ffb040',4,3.2,.25,2.2);puff(x,y,'#7a1208',3,2,.4,3);
  if(c.hp<=0){c.hp=0;c.dying=2.2;c.burst=0;sfxCyberRoar(1.1);addFloat(c.x,c.y-c.r,'☠','#ffd23a',28,1.6);}}
// взрыв рядом: из blast() в tank.js (кроме собственных ракет демона — у них C.demon)
function cyberBlast(x,y,r,dmg){
  const c=cyber;if(!c||c.dying||c.portalT>0)return;
  const dd=Math.hypot(c.x-x,c.y-y)||1,d=Math.max(0,dd-c.r*.7);if(d>=r)return;
  cyberHurt(dmg*(1-d/r*.6)*1.4,c.x-(c.x-x)/dd*c.r*.5,c.y-(c.y-y)/dd*c.r*.5);}
function updCyber(){
  if(HELLK)return;                                   // в аду (hell.js) кибердемон замирает вместе с миром
  const k=dt*60,C=CYBER;cyberQuiet=Math.max(0,cyberQuiet-dt);
  // ракеты — шагами по 5 px, чтобы не проскочить человека или угол машины
  for(const r of cyberRk){const ca=Math.cos(r.a),sa=Math.sin(r.a);
    r.age+=dt;const sp=Math.min(C.rk.speed,Math.hypot(r.vx,r.vy)+C.rk.speed*.05*k);
    r.vx+=(ca*sp-r.vx)*Math.min(1,.25*k);r.vy+=(sa*sp-r.vy)*Math.min(1,.25*k);
    if(R()<.9*k)puff(r.x-ca*6,r.y-sa*6,'#bdb8ad',1,.5,.7,4);
    if(R()<.6*k)puff(r.x-ca*4,r.y-sa*4,'#ff9a2a',1,.8,.15,2.4);
    const step=Math.hypot(r.vx,r.vy)*k,n=Math.max(1,Math.ceil(step/5)),sx=r.vx*k/n,sy=r.vy*k/n;
    for(let i=0;i<n&&!r.done;i++){
      r.x+=sx;r.y+=sy;r.left-=step/n;
      const hc=carAt(r.x,r.y,null),wall=bulletWall(r.x,r.y);
      if(hc&&heliAir(hc))continue;                                   // над взлетевшим вертолётом ракета проходит
      const pl=!player.car&&state==='play'&&!METRO_P&&!(player.z>1)&&(player.x-r.x)**2+(player.y-r.y)**2<100;
      if(hc||wall||pl||r.left<=0||peds.some(p=>!p.dead&&!p.up&&(p.x-r.x)**2+(p.y-r.y)**2<64)){
        if(hc&&carDmgMul(hc.spec,'explosion')>0)hc.byPlayer=false;
        blast(wall?r.x-sx:r.x,wall?r.y-sy:r.y,C.rk,false,sfxRocketBoom);r.done=true;}}}
  cyberRk=cyberRk.filter(r=>!r.done);
  // появление
  cyberCharge(!cyber);if(!cyber)return;
  const c=cyber;c.flash=Math.max(0,c.flash-dt);c.recoil=Math.max(0,c.recoil-dt*2.5);c.mflash=Math.max(0,c.mflash-dt);c.ramT=Math.max(0,c.ramT-dt);
  // скорость цели (сглаженная) — для упреждения
  // цель: игрок или ближайший к демону силовик — кто ближе (копы и армия, которых привёл игрок, достаются ему первыми)
  const pt=cyberTarget(),fo=cyberFoe(c),pc=player.car||player;
  const tg=fo&&(!pt||Math.hypot(fo.x-c.x,fo.y-c.y)<Math.hypot(pt.x-c.x,pt.y-c.y))?fo:pt,onFoe=!!tg&&tg===fo;
  if(dt>0){c.pvx+=((pc.x-c.lx)/dt-c.pvx)*Math.min(1,dt*6);c.pvy+=((pc.y-c.ly)/dt-c.pvy)*Math.min(1,dt*6);}c.lx=pc.x;c.ly=pc.y;
  if(c.portalT>0){c.portalT-=dt;                                      // выходит из огня: стоит, вокруг искры
    if(R()<.7*k)puff(c.x+(R()-.5)*c.r*2,c.y+(R()-.5)*c.r*2,R()<.5?'#ff7a1c':'#ffd27a',1,2.5,.7,4);
    if(R()<.3*k)puff(c.x+(R()-.5)*c.r*2.4,c.y+(R()-.5)*c.r*2.4,'#2a0a06',1,1.2,1,8);
    return;}
  if(c.dying>0){                                                      // гибель: трясётся, рвётся изнутри, потом большой взрыв
    c.dying-=dt;shake=Math.max(shake,3);
    if(R()<.35*k){const a=R()*2*PI,d=R()*c.r*.9,x=c.x+Math.cos(a)*d,y=c.y+Math.sin(a)*d;
      puff(x,y,'#ffb02e',10,5,.5,9);puff(x,y,'#ff4a1c',6,4,.45,7);puff(x,y,'#444',6,2,1.1,10);
      decals.push({k:2,x,y,r:c.r*.35});sfxCyberBoom(sfxVol(x,y,1500));}
    if(c.dying<=0){
      blast(c.x,c.y,{radius:c.r*3.2,carDmg:380,plDmg:45,push:7,demon:true},true,sfxExplosion);
      for(let i=0;i<6;i++)puff(c.x,c.y,'#ffb02e',22,9,.9,16);puff(c.x,c.y,'#222',24,5,2,22);
      decals.push({k:2,x:c.x,y:c.y,r:c.r*2});
      money+=C.reward;addFloat(c.x,c.y,'+$'+C.reward,'#6dff8a',24,2.2);toast(t('cyber.killed',{n:C.reward}),'#6dff8a',4);
      items.push({x:c.x,y:c.y,kind:'gun',gun:'bfg',n:WEAPONS.bfg.start});   // из кибердемона выпадает BFG, как у Doom
      if(C.rewardCar&&SPECS[C.rewardCar]){const rc=makeCar(C.rewardCar,c.x+Math.cos(c.a+1.2)*c.r*2.6,c.y+Math.sin(c.a+1.2)*c.r*2.6,c.a+PI/2,null);   // награда: лимузин встаёт рядом с трупом, пустой
        if(solidCircle(rc.x,rc.y,carRad(rc)*.6)){rc.x=c.x;rc.y=c.y;}cars.push(rc);toast(t('cyber.reward_car'),'#ff8a3a',5);}
      cyber=null;cyberDone=true;cyberQuiet=4;}   // убит — больше не придёт; пока гаснет последний взрыв, звёзды не растут
    return;}
  // прицел и ход
  let d=1e9,hasLos=false,ta=c.a;
  if(tg){d=Math.hypot(tg.x-c.x,tg.y-c.y);ta=Math.atan2(tg.y-c.y,tg.x-c.x);hasLos=rayClear(c.x,c.y,tg.x,tg.y);}
  const M=C.melee,tr=tg?(onFoe?(tg.spec?carRad(tg)*.5:0):(player.car?carRad(player.car)*.5:0)):0;   // tr — «толщина» цели
  const close=tg&&hasLos&&d<M.chase;                                  // цель рядом — идёт вплотную бить когтями, а не стоит и стреляет
  const want=tg&&(!(hasLos&&d<C.stand)||(close&&d>M.range*.7+tr));    // подошёл на дистанцию выстрела и видит — встал
  c.sideT=Math.max(0,c.sideT-dt);if(c.sideT<=0)c.side=0;
  const turn=C.turn*dt;if(tg)c.a+=clamp(angDiff(ta+c.side,c.a),-turn,turn);
  c.a=angDiff(c.a,0);
  if(want){
    const sp=C.speed*k,dx=Math.cos(c.a)*sp,dy=Math.sin(c.a)*sp,x0=c.x,y0=c.y;
    moveCircle(c,dx,dy,c.r*.62);
    const moved=Math.hypot(c.x-x0,c.y-y0);c.step+=moved/(c.r*.55);
    if(moved<sp*.4){c.stuckT+=dt;if(c.stuckT>.5){c.side=(R()<.5?1:-1)*1.2;c.sideT=1.8;c.stuckT=0;}}else c.stuckT=Math.max(0,c.stuckT-dt);
  }
  // шаги: тяжёлый топот в такт ногам
  if(Math.sin(c.step)*Math.sin(c.stepSfx)<0&&want){c.stepSfx=c.step;shake=Math.max(shake,clamp(5-Math.hypot(c.x-player.x,c.y-player.y)/160,0,3.5));
    sfxCyberStep(sfxVol(c.x,c.y,1100));}
  c.stepSfx=Math.sin(c.step)>=0?.1:-.1;
  // рука с ракетницей: наводится на упреждённую точку независимо от корпуса
  const sh=cyberShoulder(c);let aimOk=false;
  if(tg){const sp=C.rk.speed*60,tf=Math.min(2.2,Math.hypot(tg.x-sh.x,tg.y-sh.y)/sp),vx=onFoe?0:c.pvx,vy=onFoe?0:c.pvy,ax=tg.x+vx*tf*C.lead,ay=tg.y+vy*tf*C.lead,
      aa=Math.atan2(ay-sh.y,ax-sh.x),da=angDiff(aa,c.ga),mx=C.turn*2.4*dt;
    c.ga=angDiff(c.ga+clamp(da,-mx,mx),0);aimOk=Math.abs(angDiff(aa,c.ga))<C.aim&&hasLos&&d<C.range&&d>M.range*1.5+tr;}   // в упор ракеты не пускает — бьёт когтями
  else c.ga=angDiff(c.ga+clamp(angDiff(c.a,c.ga),-C.turn*dt,C.turn*dt),0);
  // залп: burst ракет с паузой между ними, потом перезарядка
  c.reloadT=Math.max(0,c.reloadT-dt);c.gapT=Math.max(0,c.gapT-dt);
  if(c.burst>0&&!(tg&&hasLos&&d<C.range*1.1))c.burst=0;              // потерял цель — залп сорван
  if(c.burst===0&&c.reloadT<=0&&aimOk)c.burst=C.burst;
  if(c.burst>0&&c.gapT<=0&&aimOk){cyberFire(c);c.burst--;c.gapT=C.gap;if(c.burst===0)c.reloadT=C.reload;}
  // ближний бой: цель в досягаемости и перед ним — замах; удар приходится на середину замаха (cyberMelee)
  c.meleeCd=Math.max(0,c.meleeCd-dt);
  if(c.swing>0){c.swing-=dt;if(!c.swingHit&&c.swing<=M.swing*.5){c.swingHit=true;cyberMelee(c);}}
  else if(tg&&hasLos&&c.meleeCd<=0&&d<M.range+tr&&Math.abs(angDiff(ta,c.a))<M.arc){c.swing=M.swing;c.swingHit=false;c.meleeCd=M.cooldown;sfxCyberRoar(.35);}
  // топчет: людей насмерть, машины расталкивает и мнёт; игрока на ногах бьёт
  for(const p of peds)if(!p.dead&&!(p.z>1)&&(p.x-c.x)**2+(p.y-c.y)**2<(c.r*.85)**2)killPed(p,false,(p.x-c.x)*.12,(p.y-c.y)*.12);
  for(const v of cars){if(v.dead||heliAir(v))continue;const dx=v.x-c.x,dy=v.y-c.y,dd=Math.hypot(dx,dy)||1;if(dd>=c.r*.95+carRad(v)*.5)continue;
    const nx=dx/dd,ny=dy/dd;v.vx+=nx*C.stompPush*.2*k/v.spec.mass;v.vy+=ny*C.stompPush*.2*k/v.spec.mass;
    if(v===player.car){                                              // таран: быстрая машина ранит демона, сама тоже страдает
      const rv=-(v.vx*nx+v.vy*ny),sp=Math.hypot(v.vx,v.vy);
      if(rv>1&&c.ramT<=0){c.ramT=.35;cyberHurt(Math.min(500,rv*rv*v.spec.mass*14),c.x+nx*c.r*.8*-1,c.y+ny*c.r*.8*-1);
        damageCar(v,Math.min(300,rv*rv*18),false);v.vx*=.35;v.vy*=.35;shake=Math.max(shake,6);}
      else if(sp<=1)damageCar(v,C.stompDmg*dt*.4,false,'melee');}
    else damageCar(v,C.stompDmg*dt,false,'melee');}
  if(!player.car&&state==='play'&&!METRO_P&&!(player.z>1)){const dx=player.x-c.x,dy=player.y-c.y,dd=Math.hypot(dx,dy)||1;
    if(dd<c.r*.9)moveCircle(player,dx/dd*3*k,dy/dd*3*k,6);}   // влез в тушу — выталкивает (урон — только когтями)
}
// ---------- РИСОВАНИЕ ----------
// тело демона: вид сверху, смотрит вдоль +x. u — масштаб (радиус / 22 px), s — фаза шага, c.ga — угол руки с ракетницей в мире
function cyberBody(c,u){
  const s=Math.sin(c.step),r=22*u,g=ctx;
  const fur=['#8a2619','#5c1710','#3b0e09'];                              // шкура: свет, середина, тень
  // ноги — козьи, копыта выступают спереди и сзади торса попеременно
  for(const sd of[-1,1]){const ph=sd*s,hx=-r*.12+ph*r*.64,hy=sd*r*.5,lift=Math.max(0,ph)*.18;
    g.strokeStyle=fur[2];g.lineCap='round';g.lineWidth=r*.36;g.beginPath();g.moveTo(r*.05,sd*r*.42);g.lineTo(hx,hy);g.stroke();
    g.strokeStyle=fur[1];g.lineWidth=r*.24;g.beginPath();g.moveTo(r*.05,sd*r*.42);g.lineTo(hx,hy);g.stroke();
    g.fillStyle='#17110f';const hs=1+lift;                                  // копыто — два сегмента
    for(const o of[-.1,.1]){g.beginPath();g.ellipse(hx+r*.16*hs,hy+o*r,r*.2*hs,r*.1*hs,0,0,7);g.fill();}
    g.fillStyle='rgba(255,255,255,.12)';g.beginPath();g.ellipse(hx+r*.1,hy-r*.02,r*.1,r*.04,0,0,7);g.fill();}
  // левая (живая) рука: болтается в такт шагу, кулак с когтями; в ударе — замах назад и взмах поперёк перед собой (c.swing: swing_s → 0)
  {const sw=-s*r*.28;let fx=r*.2+sw,fy=-r*1.18;
    if(c.swing>0){const q=clamp(1-c.swing/CYBER.melee.swing,0,1),L=(a,b,u)=>a+(b-a)*u,wx=-r*.1,wy=-r*1.65,sx=r*1.9,sy=r*.15;
      if(q<.4){const u=q/.4;fx=L(fx,wx,u);fy=L(fy,wy,u);}else if(q<.6){const u=(q-.4)/.2;fx=L(wx,sx,u);fy=L(wy,sy,u);}else{const u=(q-.6)/.4;fx=L(sx,r*.2+sw,u);fy=L(sy,-r*1.18,u);}}
    g.strokeStyle=fur[2];g.lineWidth=r*.56;g.beginPath();g.moveTo(r*.05,-r*.78);g.lineTo(fx,fy);g.stroke();
    g.strokeStyle=fur[0];g.lineWidth=r*.4;g.beginPath();g.moveTo(r*.05,-r*.78);g.lineTo(fx,fy);g.stroke();
    g.fillStyle=fur[1];g.beginPath();g.arc(fx,fy,r*.3,0,7);g.fill();
    g.fillStyle='#e8dcc0';for(const o of[-.55,-.2,.15,.5]){g.beginPath();g.moveTo(fx+r*.22,fy+o*r*.5-r*.07);g.lineTo(fx+r*.52,fy+o*r*.5*1.3);g.lineTo(fx+r*.22,fy+o*r*.5+r*.07);g.fill();}}
  // торс: широкая спина, мышцы
  const tg=g.createRadialGradient(-r*.15,-r*.2,r*.1,0,0,r*1.05);tg.addColorStop(0,fur[0]);tg.addColorStop(.65,fur[1]);tg.addColorStop(1,fur[2]);
  g.fillStyle=tg;g.beginPath();g.ellipse(0,0,r*.85,r*1.02,0,0,7);g.fill();
  g.strokeStyle='rgba(20,3,2,.55)';g.lineWidth=r*.05;g.beginPath();g.moveTo(-r*.7,0);g.quadraticCurveTo(0,r*.06,r*.55,0);g.stroke();     // позвоночник
  for(const sd of[-1,1]){g.beginPath();g.moveTo(r*.45,sd*r*.2);g.quadraticCurveTo(-r*.05,sd*r*.55,-r*.5,sd*r*.35);g.stroke();            // лопатки
    g.beginPath();g.moveTo(r*.1,sd*r*.8);g.quadraticCurveTo(-r*.3,sd*r*.7,-r*.62,sd*r*.55);g.stroke();}
  // киберспина: стальная пластина с венами-трубками и горящими прорезями
  const mg=g.createLinearGradient(0,-r*.55,0,r*.55);mg.addColorStop(0,'#7d828c');mg.addColorStop(.5,'#4a4e57');mg.addColorStop(1,'#2e3138');
  g.fillStyle=mg;g.beginPath();g.moveTo(-r*.62,-r*.42);g.lineTo(r*.12,-r*.5);g.lineTo(r*.3,-r*.18);g.lineTo(r*.3,r*.18);g.lineTo(r*.12,r*.5);g.lineTo(-r*.62,r*.42);g.closePath();g.fill();
  g.strokeStyle='#15171b';g.lineWidth=r*.05;g.stroke();
  g.fillStyle='rgba(255,255,255,.2)';g.fillRect(-r*.55,-r*.4,r*.62,r*.05);
  const pulse=.65+.35*Math.sin(time*5);
  for(let i=0;i<3;i++){const x=-r*.48+i*r*.22;g.fillStyle=`rgba(255,${120+i*30},30,${pulse})`;g.fillRect(x,-r*.1,r*.1,r*.2);}
  g.fillStyle='#16181c';for(const[x,y]of[[-.56,-.34],[-.56,.34],[.06,-.4],[.06,.4]]){g.beginPath();g.arc(x*r,y*r,r*.04,0,7);g.fill();}
  g.strokeStyle='#23252b';g.lineWidth=r*.1;g.beginPath();g.moveTo(r*.28,-r*.12);g.quadraticCurveTo(r*.5,-r*.35,r*.35,-r*.7);g.stroke();   // трубка к левому плечу
  g.strokeStyle='#9a2a1a';g.lineWidth=r*.04;g.beginPath();g.moveTo(r*.28,-r*.12);g.quadraticCurveTo(r*.5,-r*.35,r*.35,-r*.7);g.stroke();
  // левое плечо — костяной шип
  g.fillStyle=fur[2];g.beginPath();g.ellipse(r*.05,-r*.82,r*.34,r*.28,0,0,7);g.fill();
  g.fillStyle='#e8dcc0';g.beginPath();g.moveTo(r*.05,-r*1.0);g.lineTo(-r*.2,-r*1.38);g.lineTo(r*.22,-r*1.06);g.closePath();g.fill();
  // правая рука — ракетная установка: поворачивается по c.ga от плеча
  {const hx=r*.1,hy=r*.85,a=c.ga-c.a-0,rc=c.recoil*r*.25;
    g.save();g.translate(hx,hy);g.rotate(a);
    g.fillStyle='#31343b';g.beginPath();g.roundRect?g.roundRect(-r*.5,-r*.36,r*1.15,r*.72,r*.1):g.rect(-r*.5,-r*.36,r*1.15,r*.72);g.fill();   // кожух
    g.strokeStyle='#14161a';g.lineWidth=r*.05;g.stroke();
    g.fillStyle='rgba(255,255,255,.14)';g.fillRect(-r*.42,-r*.3,r*1.0,r*.07);
    for(const o of[-.22,0,.22]){                                           // три ствола
      const bx=r*.5-rc;g.fillStyle=o===0?'#555a64':'#454952';g.fillRect(bx,o*r-r*.1,r*1.35,r*.2);
      g.fillStyle='#1b1d22';g.fillRect(bx+r*1.25,o*r-r*.11,r*.12,r*.22);g.fillStyle='#08090b';g.beginPath();g.ellipse(bx+r*1.37,o*r,r*.03,r*.08,0,0,7);g.fill();
      if(c.burst>0||c.reloadT<=0){g.fillStyle='#c4321d';g.beginPath();g.moveTo(bx+r*1.1,o*r-r*.07);g.lineTo(bx+r*1.38,o*r);g.lineTo(bx+r*1.1,o*r+r*.07);g.fill();}}   // видны головки ракет
    g.fillStyle='#b8322a';g.fillRect(-r*.3,-r*.1,r*.5,r*.2);                  // красная метка на кожухе
    g.fillStyle='#d8d2c4';g.fillRect(-r*.28,-r*.04,r*.46,r*.08);
    if(c.mflash>0){const m=r*1.9-rc;g.fillStyle='rgba(255,214,120,.9)';g.beginPath();g.arc(m,0,r*.5,0,7);g.fill();g.fillStyle='rgba(255,255,255,.95)';g.beginPath();g.arc(m,0,r*.26,0,7);g.fill();}
    g.restore();
    // стальной наплечник
    g.fillStyle=mg;g.beginPath();g.ellipse(hx-r*.05,hy+r*.02,r*.4,r*.34,0,0,7);g.fill();g.strokeStyle='#14161a';g.lineWidth=r*.05;g.stroke();
    g.fillStyle='#c9ced6';for(const[x,y]of[[-.15,-.1],[.1,.12]]){g.beginPath();g.moveTo(hx+x*r,hy+y*r);g.lineTo(hx+x*r+r*.05,hy+y*r+r*.5);g.lineTo(hx+x*r+r*.14,hy+y*r+r*.04);g.fill();}}
  // голова с рогами, чуть вынесена вперёд
  {const hx=r*.62;
    g.strokeStyle='#b3a784';g.lineCap='round';
    for(const sd of[-1,1]){                                                // рога: в стороны и вперёд
      g.strokeStyle='#cfc3a1';g.lineWidth=r*.2;g.beginPath();g.moveTo(hx-r*.04,sd*r*.22);g.quadraticCurveTo(hx-r*.35,sd*r*.9,hx+r*.45,sd*r*.82);g.stroke();
      g.strokeStyle='#efe5c8';g.lineWidth=r*.1;g.beginPath();g.moveTo(hx-r*.04,sd*r*.2);g.quadraticCurveTo(hx-r*.35,sd*r*.82,hx+r*.4,sd*r*.75);g.stroke();
      g.fillStyle='#efe5c8';g.beginPath();g.moveTo(hx+r*.4,sd*r*.9);g.lineTo(hx+r*.8,sd*r*.8);g.lineTo(hx+r*.42,sd*r*.68);g.fill();}
    const hg=g.createRadialGradient(hx,0,r*.05,hx+r*.05,0,r*.4);hg.addColorStop(0,'#a63523');hg.addColorStop(1,'#561610');
    g.fillStyle=hg;g.beginPath();g.ellipse(hx+r*.1,0,r*.42,r*.33,0,0,7);g.fill();
    g.fillStyle=mg;g.beginPath();g.moveTo(hx-r*.1,0);g.lineTo(hx+r*.2,-r*.02);g.lineTo(hx+r*.2,r*.3);g.quadraticCurveTo(hx,r*.34,hx-r*.1,r*.2);g.closePath();g.fill();   // половина головы — металл
    g.strokeStyle='#14161a';g.lineWidth=r*.04;g.stroke();
    g.fillStyle='#120807';g.beginPath();g.ellipse(hx+r*.48,0,r*.1,r*.2,0,0,7);g.fill();                    // пасть
    g.fillStyle='#e8dcc0';for(const o of[-.14,-.05,.05,.14]){g.beginPath();g.moveTo(hx+r*.42,o*r);g.lineTo(hx+r*.56,o*r+r*.02);g.lineTo(hx+r*.42,o*r+r*.04);g.fill();}   // клыки
    const gl=.8+.2*Math.sin(time*7);
    g.fillStyle=`rgba(255,235,80,${gl})`;for(const sd of[-1]){g.beginPath();g.ellipse(hx+r*.3,sd*r*.15,r*.1,r*.06,sd*.3,0,7);g.fill();}      // живой глаз
    g.fillStyle=`rgba(255,40,30,${gl})`;g.beginPath();g.arc(hx+r*.3,r*.14,r*.07,0,7);g.fill();                                              // красный объектив
    g.fillStyle=`rgba(255,60,40,${.25*gl})`;g.beginPath();g.arc(hx+r*.3,r*.14,r*.22,0,7);g.fill();
    g.fillStyle=`rgba(255,235,120,${.2*gl})`;g.beginPath();g.arc(hx+r*.3,-r*.15,r*.2,0,7);g.fill();}
}
function drawCyber(L,Rr,Tp,B){
  const c=cyber;if(!c||c.x<L-90||c.x>Rr+90||c.y<Tp-90||c.y>B+90)return;
  const u=c.r/22,pt=c.portalT>0?clamp(1-c.portalT/c.pt0,0,1):1;
  if(c.portalT>0){                                                         // портал: огненное кольцо на земле
    const pr=c.r*(1.6+Math.sin(time*9)*.12),gg=ctx.createRadialGradient(c.x,c.y,pr*.15,c.x,c.y,pr);
    gg.addColorStop(0,`rgba(20,0,0,${.9*(1-pt*.5)})`);gg.addColorStop(.55,`rgba(255,90,20,${.75*(1-pt*.6)})`);gg.addColorStop(1,'rgba(255,40,0,0)');
    ctx.fillStyle=gg;ctx.beginPath();ctx.arc(c.x,c.y,pr,0,7);ctx.fill();addLight(c.x,c.y,c.r*6,[255,100,30],.9*(1-pt*.5));}
  const[ox,oy]=shadowOff(c.r*1.5,0,3);
  ctx.save();ctx.globalAlpha=.3*pt;ctx.fillStyle='#000';ctx.beginPath();ctx.ellipse(c.x+ox,c.y+oy,c.r*1.2,c.r*1.05,c.a,0,7);ctx.fill();ctx.restore();
  ctx.save();ctx.translate(c.x,c.y);ctx.rotate(c.a);
  if(c.dying>0){ctx.translate((R()-.5)*3,(R()-.5)*3);}
  ctx.globalAlpha=pt;cyberBody(c,u);
  if(c.flash>0||c.dying>0){ctx.globalAlpha=c.dying>0?.25+.2*Math.sin(time*30):c.flash/.12*.4;ctx.fillStyle=c.dying>0?'#ff6a1c':'#fff';
    ctx.beginPath();ctx.ellipse(0,0,c.r*.9,c.r*1.05,0,0,7);ctx.fill();}
  ctx.restore();
  if(c.mflash>0){const m=cyberMuzzle(c);addLight(m.x,m.y,c.r*5,[255,170,70],c.mflash/.12);}
  addLight(c.x+Math.cos(c.a)*c.r*.9,c.y+Math.sin(c.a)*c.r*.9,c.r*2.2,[255,70,40],.5);        // светятся глаза
}
function drawCyberRockets(){
  for(const r of cyberRk){ctx.save();ctx.translate(r.x,r.y);ctx.rotate(r.a);
    ctx.fillStyle='rgba(255,170,70,.4)';ctx.fillRect(-18,-1.8,18,3.6);
    ctx.fillStyle='#d8d2c4';ctx.fillRect(-6,-2,11,4);ctx.fillStyle='#c4321d';ctx.beginPath();ctx.moveTo(5,-2);ctx.lineTo(10,0);ctx.lineTo(5,2);ctx.fill();
    ctx.fillStyle='#3a3d44';ctx.fillRect(-7,-3,3,6);
    ctx.fillStyle='rgba(255,230,140,.95)';ctx.beginPath();ctx.arc(-8,0,3+Math.random()*1.5,0,7);ctx.fill();ctx.restore();
    addLight(r.x,r.y,70,[255,150,60],.7);}
}
// полоса здоровья босса вверху экрана: имя, расстояние до него и сколько осталось
function drawCyberBar(){
  const c=cyber;if(!c||state==="menu")return;
  const w=Math.min(VW*.5,460),x=(VW-w)/2,y=VH>520?58:44,f=clamp(c.hp/c.mhp,0,1),d=Math.round(Math.hypot(c.x-player.x,c.y-player.y)/PXM);
  ctx.save();ctx.setTransform(DPR,0,0,DPR,0,0);ctx.textAlign='center';ctx.font='900 14px system-ui';ctx.lineJoin='round';
  const label=t('cyber.name')+'  ·  '+d+' '+t('cyber.m');ctx.lineWidth=4;ctx.strokeStyle='#000';ctx.strokeText(label,VW/2,y-5);ctx.fillStyle='#ffd0c0';ctx.fillText(label,VW/2,y-5);
  ctx.fillStyle='rgba(0,0,0,.6)';ctx.fillRect(x-2,y-2,w+4,14);ctx.fillStyle='#3b0e09';ctx.fillRect(x,y,w,10);
  const g=ctx.createLinearGradient(x,0,x+w,0);g.addColorStop(0,'#ff3a1c');g.addColorStop(1,'#ff9a2a');ctx.fillStyle=g;ctx.fillRect(x,y,w*f,10);
  ctx.fillStyle='rgba(255,255,255,.2)';ctx.fillRect(x,y,w*f,3);ctx.restore();}
// ---------- ЗВУК ----------
function sfxCyberRoar(vol=1){   // рёв: низкие пилы с перегрузом, хриплый шум, долгий хвост
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(vol);
    toneHit(t0,2,'sawtooth',72,36,1.1,out);toneHit(t0,1.8,'sawtooth',98,50,.8,out);toneHit(t0+.08,1.5,'square',150,64,.35,out);
    noiseHit(t0,2,'bandpass',420,160,1.1,.8,out,true);noiseHit(t0+.2,2.5,'lowpass',600,70,.5,.4,out,true);}catch(_){}}
function sfxCyberStep(vol=1){   // шаг: глухой удар в землю
  try{audio();const t0=AC.currentTime+.003,out=crunchOut(vol);
    toneHit(t0,.22,'sine',64,26,1.4,out);noiseHit(t0,.14,'lowpass',520,90,.8,.6,out);}catch(_){}}
function sfxCyberBoom(vol=1){   // взрыв внутри при гибели
  try{audio();const t0=AC.currentTime+.003,out=crunchOut(vol);
    noiseHit(t0,.7,'lowpass',2200,80,.7,1.1,out,true);toneHit(t0,.5,'sine',80,24,1.2,out);}catch(_){}}
