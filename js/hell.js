// «Район 404» — ад: арена, куда попадает тот, кто пропустил конечную метро (пасхалка из metro.js › metroDie).
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- АД ----------
// Игрока выбрасывает на арену из data/hell.json › map (клетки, как в Doom: комнаты, коридоры, лава, мост через озеро, алтарь, ворота к боссу).
// Арена лежит в тех же координатах мира, что и карта (по центру карты), но пока `HELLK` не null, мир подменён: стены и лава берутся
// из арены (`hellSolid` — из maskAt и solidPt в world/collision.js), настоящие машины, люди и предметы убраны в `HELLK.save` и вернутся при выходе,
// розыск не растёт (`cyberBrawl` в cyberdemon.js), рисует `drawHell` вместо мира (из `draw()` в render/world.js).
// Путь: старт → зал с лавой и мостом (или обход через западную комнату) → оружейная: на алтаре двустволка (`sshotgun`); подобрал — ворота `D` к боссу
// открываются → арена Барона Ада; убил — на его месте сфера души (награда: деньги, +здоровье, бронежилет) и открывается портал домой `E`.
// Враги — Doom-подобные (рисует `hellDrawMob`): зомби-стрелок (мгновенный выстрел с замахом), имп (огненные шары), демон (рывок и укус),
// потерянная душа (летающий череп-таран), какодемон (летает, синие шары), барон (веер зелёных шаров, зовёт души, злится на малом здоровье).
// Пасхалка: враги — клипот, каббалистические «скорлупы» (подсказка через 7 с, босс — Самаэль, в его зале на полу перевёрнутое Древо жизни с именами сфирот
// на иврите).
// Враги стоят, пока не заметят игрока по прямой видимости, не получат урон или не услышат выстрел (по пути, а не сквозь стены); ищут
// игрока по волновому полю `hellFlow` (BFS по клеткам: наземные обходят лаву, летающие — только стены). Игрок, умерев в аду, очнётся в больнице как обычно.
// Устройство: HELLK — состояние (null вне ада): t (тип клеток: 0 пол, 1 стена, 2 лава, 3 мост, 4 ворота), mobs, balls (шары), corpses, open (ворота),
// bossDown, orb (сфера души), portal; hellFx — вспышка экрана при входе и выходе. Числа — data/hell.json (HELLC в data.js).
let hellFx=null,HELL_AUTO=false,hellClears=0,hellVisits=0,hellSnd=null,hellJoke=null,hellLimoSeen=false;   // hellClears — сколько раз прошли ад (localStorage r404hell), hellVisits — сколько раз туда попадали (r404hellVisits)
try{HELL_AUTO=new URLSearchParams(location.search).get('hell')==='1';hellClears=+localStorage.getItem('r404hell')||0;hellVisits=+localStorage.getItem('r404hellVisits')||0;}catch(_){}   // ?hell=1 — сразу в ад (отладка)
const hellHash=(x,y,s=0)=>{let v=Math.imul(x*374761393+y*668265263+s*69069+1,1274126177);v=Math.imul(v^v>>>13,1103515245);return((v^v>>>16)>>>0)/4294967296;};
const HELL_BLOOD={zombie:'#9e1414',imp:'#8a1a10',demon:'#a02030',soul:'#ffb040',caco:'#4a6aff',baron:'#39d46a'};
// ---------- клетки и столкновения ----------
function hellT(x,y){const H=HELLK,ix=Math.floor((x-H.ox)/H.cell),iy=Math.floor((y-H.oy)/H.cell);return ix<0||iy<0||ix>=H.w||iy>=H.h?1:H.t[iy*H.w+ix];}
const hellSolid=(x,y)=>{const c=hellT(x,y);return c===1||(c===4&&!HELLK.open);};          // для людей и пуль: стена и закрытые ворота (лава проходима)
const hellMobSolid=(x,y,fly)=>{const c=hellT(x,y);return c===1||(c===4&&!HELLK.open)||(!fly&&c===2);};
function hellMobBlocked(m,x,y){const r=m.r*.8,f=m.fly;return hellMobSolid(x,y,f)||hellMobSolid(x+r,y,f)||hellMobSolid(x-r,y,f)||hellMobSolid(x,y+r,f)||hellMobSolid(x,y-r,f);}
function hellMove(m,dx,dy){let mv=0;if(!hellMobBlocked(m,m.x+dx,m.y)){m.x+=dx;mv+=Math.abs(dx);}if(!hellMobBlocked(m,m.x,m.y+dy)){m.y+=dy;mv+=Math.abs(dy);}return mv;}
// ---------- вход и выход ----------
function hellEnter(ret,keep,peace){   // peace — мирный ад для победителя: враги не нападают, ворота и портал открыты, метрдотель и торговец патронами   // keep — уже спрятанный настоящий мир (повтор после смерти, hellRetry)
  if(HELLK)return;
  const C=HELLC,cell=C.cell,pw=C.w*cell,ph=C.h*cell;
  const ox=Math.round(clamp(MW/2-pw/2,0,Math.max(0,W-pw))),oy=Math.round(clamp(MH/2-ph/2,0,Math.max(0,W-ph))),tl=new Uint8Array(C.w*C.h),mk=[];
  const ch=(ix,iy)=>C.rows[iy]&&C.rows[iy][ix];
  for(let iy=0;iy<C.h;iy++)for(let ix=0;ix<C.w;ix++){const c=C.rows[iy][ix];let v=0;
    if(c==='#')v=1;else if(c==='~')v=2;else if(c==='=')v=3;else if(c==='D')v=4;
    else if(c!=='.'){mk.push({c,ix,iy});if([ch(ix-1,iy),ch(ix+1,iy),ch(ix,iy-1),ch(ix,iy+1)].filter(q=>q==='=').length>=2)v=3;}   // враг или предмет на мосту — клетка остаётся мостом
    tl[iy*C.w+ix]=v;}
  const save=keep||{cars,peds,items,cash,decals,wanted,calm,starCD,streetName,hook:Object.assign({},OBJ_HOOK)};
  cars=[];peds=[];items=[];cash=[];parts=[];decals=[];floats=[];tracers=[];
  if(player.car){player.car.driver=null;player.car=null;}
  METRO_P=null;lvReset(player);Object.assign(player,{burn:0,swim:false,up:false,punch:0,lie:false,tumble:0});
  OBJ_HOOK.solid=OBJ_HOOK.ray=OBJ_HOOK.any=null;
  wanted=0;calm=0;starCD=0;bustT=0;shake=0;
  const H=HELLK={ox,oy,cell,w:C.w,h:C.h,t:tl,mobs:[],balls:[],corpses:[],open:false,bossDown:false,boss:null,orb:null,portal:null,leaving:0,peace:!!peace,greeted:false,lt:0,ret:ret||{x:player.x,y:player.y},save,
    t0:time,fd:[null,null],fcell:-1,fT:0,noiseT:0,roarT:0,hitSndT:0,kills:0,bake:null,mm:null,start:null,pent:[],npcs:[]};
  const cx=q=>ox+(q.ix+.5)*cell,cy=q=>oy+(q.iy+.5)*cell;
  for(const q of mk){const x=cx(q),y=cy(q);
    if(q.c==='@')H.start={x,y};
    else if(q.c==='E')H.portal={x,y,r:cell*.9,on:false};
    else if(q.c==='S'){if(peace)H.npcs.push({id:'hell_skull',x,y});}   // адский метрдотель — только в мирном аду
    else if(q.c==='M'||q.c==='P'||q.c==='K')H.npcs.push({id:{M:'hell_pork',P:'hell_peasant',K:peace?'hell_doomguy_shop':'hell_doomguy'}[q.c],x,y});   // торговец, крестьянин, Думгай
    else if(q.c==='B'){const m=hellMob('baron',x,y);H.mobs.push(m);H.boss=m;H.pent.push({tree:true,x:x-cell*2,y:y+cell*.5,r:cell});}   // под боссом — перевёрнутое Древо жизни (клипот)
    else if(q.c==='G'){items.push({x,y,kind:'gun',gun:C.pick.gun,n:C.pick.gun_ammo,hellG:true});H.pent.push({x,y,r:cell*3.2});}
    else if(q.c==='m')items.push({x,y,kind:'med',n:C.pick.med});
    else if(q.c==='a')items.push({x,y,kind:'armor',n:C.pick.armor});
    else if(q.c==='s')items.push({x,y,kind:'ammo',gun:C.pick.ammo_gun,n:C.pick.ammo});
    else{const id={z:'zombie',i:'imp',p:'demon',c:'caco',l:'soul'}[q.c];if(id)H.mobs.push(hellMob(id,x,y));}}
  if(peace){H.open=true;H.lore=true;H.bossDown=true;if(H.portal)H.portal.on=true;for(const m of H.mobs)m.peace=true;}
  dialogClear();for(const q of H.npcs)dialogPlace(q.id,q.x,q.y,0);   // собеседники в стартовой комнате
  player.x=H.start.x;player.y=H.start.y;player.a=0;player.hp=player.maxHp;player.cd=0;player.rl=0;
  if(!Object.keys(player.weapons).some(isGun)){const S=C.startGun;giveWeapon(S.gun,S.ammo);}   // совсем без ствола в аду не выжить
  cam.x=player.x;cam.y=player.y;streetName=t('hell.place');
  hellBake(H);hellDrone(true);
  hellVisits++;try{localStorage.setItem('r404hellVisits',String(hellVisits));}catch(_){}
  if(peace){hellFx={t:1.2,ml:1.2,col:'255,230,160'};toast(t('hell.lobby_toast'),'#e8dcc0',3.5);return;}   // мирный ад: без рёва и тряски
  hellFx={t:1.4,ml:1.4,col:'255,30,0'};
  toast(t('hell.arrive'),'#ff5a3a',4.5);sfxCyberRoar(1);shake=8;
}
// выход: рай не обещан, но мир возвращается на место; ok — вышел через портал (иначе умер: respawn сам решит, куда)
// убили в аду: ад не отпускает — арена начинается заново, а из оружия остаётся только базовое (start_gun), остальное надо добыть снова
function hellRetry(){
  const H=HELLK;if(!H)return;
  const ret=H.ret,save=H.save,peace=H.peace;HELLK=null;
  if(!peace){player.weapons={};player.gun='fist';}
  state='play';stateT=0;hurtFlash=0;
  hellEnter(ret,save,peace);
  if(!peace)toast(t('hell.again'),'#ff5a3a',5);}
function hellLeave(ok){
  const H=HELLK;if(!H)return;
  dialogClear();
  Object.assign(OBJ_HOOK,H.save.hook);
  cars=H.save.cars;peds=H.save.peds;items=H.save.items;cash=H.save.cash;decals=H.save.decals;streetName=H.save.streetName;
  parts=[];floats=[];tracers=[];
  player.x=H.ret.x;player.y=H.ret.y;lvReset(player);cam.x=player.x;cam.y=player.y;shake=0;
  wanted=H.save.wanted;calm=H.save.calm;starCD=H.save.starCD;
  HELLK=null;hellDrone(false);
  hellFx={t:1,ml:1,col:'255,255,255'};
  if(ok){toast(t('hell.back'),'#9fe39f',4);saveAuto('hell');}
}
function hellMob(type,x,y){const T=HELLC.mobs[type];
  return{hmob:true,type,x,y,a:R()*2*PI,hp:T.hp,mhp:T.hp,r:T.r,fly:T.fly,awake:false,cd:.6+R()*1.2,mcd:0,wind:0,flash:0,stun:0,step:R()*9,ph:R()*6,los:false,losT:0,
    charge:0,chargeCd:0,chargeA:0,bounce:0,bounceA:0,hurt:false,sumDone:0,dead:false,swing:0,stuckT:0,side:0,sideT:0,tgx:0,tgy:0,wantStep:0};}
// ---------- шаг ----------
// пропустил конечную: в первый раз — ад; если ад уже пройден — тот же ад, но мирный; если заходил, но не прошёл — шутка: ничего не будет, просто арестуют (звёзды копятся одна за другой)
function hellMiss(){
  if(hellClears>0){hellEnter({x:player.x,y:player.y},null,true);return;}   // ад уже пройден — вместо шутки тот же ад, но мирный: метрдотель и торговец патронами
  if(hellVisits<=0){hellEnter({x:player.x,y:player.y});return;}
  hellJoke={t:0,n:0};toast(t('hell.joke'),'#ffd23a',7);}
// лимузин из ада ждёт у метро «Бунинская аллея» (start_station в metro.json), если ад пройден: ставится у тротуара, пока игрок рядом, и убирается вместе с дальними машинами
function hellLimo(){
  if(hellClears<=0||HELLK||!SPECS.hell_limo||typeof metroSpot!=='function'||cars.some(c=>c.type==='hell_limo'))return;
  const s=metroSpot();if(!s||s.e==null)return;
  const d=Math.hypot(s.x-player.x,s.y-player.y);if(d>1500||(hellLimoSeen&&d<450))return;   // на глазах не появляется (кроме первого раза за игру)
  hellLimoSeen=true;const n=cars.length;
  try{const c=parkAt('hell_limo',s,70);if(solidCircle(c.x,c.y,carRad(c)*.5)||cars.some(o=>o!==c&&!o.dead&&Math.hypot(o.x-c.x,o.y-c.y)<carRad(o)+carRad(c)-4))cars.length=n;}catch(_){cars.length=n;}}
function hellTick(){
  if(hellFx){hellFx.t-=dt;if(hellFx.t<=0)hellFx=null;}
  if(hellJoke&&!HELLK&&state==='play'){hellJoke.t+=dt;if(hellJoke.t>=1.2+hellJoke.n*2){hellJoke.n++;wantedAtLeast(Math.min(4,hellJoke.n));if(hellJoke.n>=4)hellJoke=null;}}
  if(HELLK)updHell();
  else if(HELL_AUTO&&state==='play'&&!METRO_P){HELL_AUTO=false;hellEnter({x:player.x,y:player.y});}
}
function hellFlow(H,fly){
  const w=H.w,h=H.h,d=new Int16Array(w*h).fill(-1),q=[],P=player,
    pi=clamp(Math.floor((P.x-H.ox)/H.cell),0,w-1)+clamp(Math.floor((P.y-H.oy)/H.cell),0,h-1)*w;
  const ok=i=>{const c=H.t[i];return c!==1&&!(c===4&&!H.open)&&(fly||c!==2);};
  d[pi]=0;q.push(pi);
  for(let qi=0;qi<q.length;qi++){const i=q[qi],x=i%w,y=(i-x)/w;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=w||ny>=h)continue;const ni=ny*w+nx;
      if(d[ni]>=0||!ok(ni))continue;if(dx&&dy&&(!ok(y*w+nx)||!ok(ny*w+x)))continue;d[ni]=d[i]+1;q.push(ni);}}
  return d;}
// центр соседней клетки, ближе всего к игроку по полю; null — дороги нет
function hellNext(H,fd,m){
  const w=H.w,ix=Math.floor((m.x-H.ox)/H.cell),iy=Math.floor((m.y-H.oy)/H.cell);if(ix<0||iy<0||ix>=w||iy>=H.h)return null;
  let best=fd[iy*w+ix],bx=-1,by=-1;if(best<0)return null;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const nx=ix+dx,ny=iy+dy;if(nx<0||ny<0||nx>=w||ny>=H.h)continue;const v=fd[ny*w+nx];
    if(v<0||v>=best)continue;if(dx&&dy&&(fd[iy*w+nx]<0||fd[ny*w+ix]<0))continue;best=v;bx=nx;by=ny;}
  return bx<0?null:{x:H.ox+(bx+.5)*H.cell,y:H.oy+(by+.5)*H.cell};}
function updHell(){
  const H=HELLK,P=player,k=dt,C=HELLC,play=state==='play';
  if(DLG.on&&play){wanted=0;return;}                  // идёт разговор с торговцем — ад ждёт (dialog.js)
  wanted=0;calm=0;
  // лава жжёт
  if(play&&hellT(P.x,P.y)===2){hurtPlayer(C.lava*k,null,true);if(R()<.5)puff(P.x+(R()-.5)*8,P.y+(R()-.5)*8,R()<.5?'#ff7a1c':'#ffd27a',1,2,.5,3);}
  // ворота к боссу открываются, когда двустволку подобрали
  if(!H.open&&!items.some(it=>it.hellG&&it.n>0)){H.open=true;shake=Math.max(shake,9);toast(t('hell.gate_open'),'#ff9a3a',4);sfxCyberRoar(.7);
    for(let i=0;i<H.w*H.h;i++)if(H.t[i]===4){const x=H.ox+((i%H.w)+.5)*H.cell,y=H.oy+(Math.floor(i/H.w)+.5)*H.cell;puff(x,y,'#ffb02e',10,5,.6,6);puff(x,y,'#555',6,2,1.2,8);}
    hellBake(H,true);}
  // мирный ад: адский метрдотель сам заговаривает с вошедшим
  if(H.peace&&play&&!H.greeted){H.lt+=k;if(H.lt>=C.peace.greet){H.greeted=true;const sk=DNPCS.find(n=>n.id==='hell_skull');if(sk)dialogOpen('hell_skull',sk);}}
  // пасхалка: каббала
  if(play&&!H.lore&&time-H.t0>7){H.lore=true;toast(t('hell.kabbalah'),'#d8b0ff',7);}
  // шум выстрела будит врагов по пути, а не сквозь стены
  H.noiseT=Math.max(0,H.noiseT-k);H.roarT=Math.max(0,H.roarT-k);H.hitSndT=Math.max(0,H.hitSndT-k);
  const shot=P.flash>.05&&play;
  // волновое поле: пересчитать, когда игрок сменил клетку или раз в полсекунды
  H.fT-=k;const pc=Math.floor((P.x-H.ox)/H.cell)+Math.floor((P.y-H.oy)/H.cell)*H.w;
  if(shot||(H.mobs.some(m=>m.awake&&!m.dead)&&(pc!==H.fcell||H.fT<=0))){H.fcell=pc;H.fT=.5;H.fd=[hellFlow(H,false),hellFlow(H,true)];}
  for(const m of H.mobs){if(m.dead||m.peace)continue;
    if(shot&&!m.awake&&H.fd[0]){const ix=Math.floor((m.x-H.ox)/H.cell),iy=Math.floor((m.y-H.oy)/H.cell),dd=ix>=0&&iy>=0&&ix<H.w&&iy<H.h?H.fd[1][iy*H.w+ix]:-1;
      if(dd>=0&&dd*H.cell<WEAPONS[P.gun].noise*.7)hellWake(m);}
    hellMobTick(m,H,P);}
  // не слипаются
  for(let i=0;i<H.mobs.length;i++){const a=H.mobs[i];if(a.dead||!a.awake)continue;
    for(let j=i+1;j<H.mobs.length;j++){const b=H.mobs[j];if(b.dead||!b.awake||a.fly!==b.fly)continue;
      const dx=b.x-a.x,dy=b.y-a.y,dd=Math.hypot(dx,dy)||1,min=(a.r+b.r)*.85;
      if(dd<min){const p=(min-dd)*.5;hellMove(a,-dx/dd*p,-dy/dd*p);hellMove(b,dx/dd*p,dy/dd*p);}}}
  compact(H.mobs,m=>!m.dead);
  hellBalls(H,P,k);
  // сфера души и портал
  if(H.orb){H.orb.t+=k;if(play&&Math.hypot(H.orb.x-P.x,H.orb.y-P.y)<22)hellReward(H);}
  if(H.portal&&H.portal.on&&play){if(!H.leaving&&Math.hypot(H.portal.x-P.x,H.portal.y-P.y)<H.portal.r){H.leaving=1;sfxCyberRoar(.4);}}
  if(H.leaving>0){H.leaving-=k*1.1;if(H.leaving<=0){hellLeave(true);return;}}
  if(P.hp<=0)H.leaving=0;
}
function hellWake(m){if(m.awake||m.dead)return;m.awake=true;if(m.type==='caco'||m.type==='demon'||m.type==='baron'){const H=HELLK;if(H.roarT<=0){H.roarT=1.2;sfxCyberRoar(clamp(.3+m.r/40,.3,.8)*sfxVol(m.x,m.y,900,.2));}}}
function hellLos(m,P){return rayClear(m.x,m.y,P.x,P.y);}
// путь напрямик свободен для этого врага (наземный не идёт через лаву)
function hellLine(m,P){if(m.fly)return true;const d=Math.hypot(P.x-m.x,P.y-m.y),n=Math.ceil(d/8);for(let i=1;i<n;i++){const u=i/n;if(hellMobSolid(m.x+(P.x-m.x)*u,m.y+(P.y-m.y)*u,false))return false;}return true;}
function hellMobTick(m,H,P){
  const T=HELLC.mobs[m.type],play=state==='play';
  m.flash=Math.max(0,m.flash-dt);m.stun=Math.max(0,m.stun-dt);m.cd=Math.max(0,m.cd-dt);m.mcd=Math.max(0,m.mcd-dt);m.swing=Math.max(0,m.swing-dt);
  m.bounce=Math.max(0,m.bounce-dt);m.chargeCd=Math.max(0,m.chargeCd-dt);m.sideT=Math.max(0,m.sideT-dt);if(m.sideT<=0)m.side=0;
  if(m.frozen>0)return;                             // замёрз (freeze.js): не ходит и не бьёт
  const dx=P.x-m.x,dy=P.y-m.y,d=Math.hypot(dx,dy)||1,ta=Math.atan2(dy,dx);
  m.losT-=dt;if(m.losT<=0){m.losT=.1+R()*.08;m.los=play&&hellLos(m,P);m.dir=m.los&&hellLine(m,P);}
  if(!m.awake){if(play&&(m.hurt||(d<T.sight&&m.los)))hellWake(m);
    else{m.a+=Math.sin(time*.7+m.ph)*dt*.5;return;}}
  if(!play){m.wind=0;return;}
  // босс: призыв при падении здоровья, ярость
  const E=T.enrage,rage=E&&m.hp/m.mhp<E.at,sp0=T.speed*(rage?E.speed:1)*(m.stun>0?.15:1);
  if(T.summon){const f=m.hp/m.mhp;while(m.sumDone<T.summon.at.length&&f<T.summon.at[m.sumDone]){m.sumDone++;hellSummon(H,m,T.summon);}}
  // поворот
  const turn=T.turn*dt*(m.wind>0?.35:1);m.a+=clamp(angDiff(ta,m.a),-turn,turn);m.a=angDiff(m.a,0);
  const S=T.shot,M=T.melee;let go=null,spd=sp0;                       // go — куда идти: 'p' — на игрока, иначе точка
  const near=M&&d<M.range+m.r+6;
  // замах уже идёт: стоит и выпускает
  if(m.wind>0){m.wind-=dt;spd=0;if(m.wind<=0)hellShoot(m,T,H,P,rage);}
  else if(T.ai==='ram'){                                               // летающий череп: на игрока, ударил — отскок
    if(m.bounce>0){go={x:m.x+Math.cos(m.bounceA)*60,y:m.y+Math.sin(m.bounceA)*60};spd*=.7;}
    else go='p';
    if(d<m.r+7&&m.cd<=0&&m.bounce<=0){hurtPlayer(T.ram.dmg,m);m.cd=T.ram.cd;m.bounce=T.ram.bounce;m.bounceA=ta+PI+(R()-.5);shake=Math.max(shake,3);puff(m.x,m.y,'#ffb040',6,3,.3,3);sfxPunch('body',.6);}}
  else if(T.ai==='charger'){
    if(m.charge>0){m.charge-=dt;go={x:m.x+Math.cos(m.chargeA)*80,y:m.y+Math.sin(m.chargeA)*80};spd*=T.charge.mul;
      if(R()<.5)puff(m.x-Math.cos(m.chargeA)*m.r,m.y-Math.sin(m.chargeA)*m.r,'#ff7a3a',1,1.5,.3,3);}
    else{go='p';if(m.los&&d<T.charge.range&&d>m.r*3&&m.chargeCd<=0){m.charge=T.charge.time;m.chargeCd=T.charge.cd;m.chargeA=ta;sfxCyberRoar(.2*sfxVol(m.x,m.y,700,.2));}}
    if(near&&m.mcd<=0){hellBite(m,T,P);}}
  else{                                                                // стрелок и метатель шаров (gun, caster, boss)
    const keep=S?S.keep:0;
    if(m.los&&d<S.range){
      if(d>keep)go='p';else if(T.ai!=='gun'){go={x:m.x-Math.sin(m.a)*(m.side||1)*50,y:m.y+Math.cos(m.a)*(m.side||1)*50};if(!m.side){m.side=R()<.5?1:-1;m.sideT=1.2+R();}spd*=.55;}   // метатель кружит вокруг, зомби стоит
      else spd*=0;
      if(m.cd<=0&&Math.abs(angDiff(ta,m.a))<.5){m.wind=S.wind;m.cd=S.cd*(rage?E.cd:1)*(.85+R()*.4);sfxHellWind(m);}}
    else go='p';
    if(near&&m.mcd<=0)hellBite(m,T,P);}
  // ход
  if(go&&spd>0){let tx,ty;
    if(go==='p'){if(m.dir||d<H.cell*1.5){tx=P.x;ty=P.y;}
      else{const fd=H.fd[m.fly?1:0],nx=fd&&hellNext(H,fd,m);if(nx){tx=nx.x;ty=nx.y;}else{tx=P.x;ty=P.y;}}}
    else{tx=go.x;ty=go.y;}
    const ma=Math.atan2(ty-m.y,tx-m.x)+(m.side&&go==='p'&&m.sideT>0?m.side*.9:0);   // застрял — обходит боком
    const stop=go==='p'&&d<m.r+9;                                       // вплотную к игроку не лезет
    if(!stop){const v=spd*dt,mv=hellMove(m,Math.cos(ma)*v,Math.sin(ma)*v);m.step+=mv/(m.r*.7);
      if(mv<v*.35){m.stuckT+=dt;if(m.stuckT>.4){m.side=R()<.5?1:-1;m.sideT=1;m.stuckT=0;if(m.charge>0){m.charge=0;m.stun=.7;shake=Math.max(shake,4);puff(m.x,m.y,'#9a8a7a',6,3,.4,4);}}}
      else m.stuckT=Math.max(0,m.stuckT-dt);}}
  // шаг демона слышно
  if(m.type==='demon'||m.type==='baron'||m.type==='caco'){if(Math.sin(m.step)*Math.sin(m.wantStep)<0&&m.type!=='caco'){m.wantStep=m.step;sfxCyberStep(sfxVol(m.x,m.y,500)*(m.type==='baron'?.7:.3));}m.wantStep=Math.sin(m.step)>=0?.1:-.1;}
}
function hellBite(m,T,P){const M=T.melee;m.mcd=M.cd;m.swing=.3;m.wind=0;
  if(Math.hypot(P.x-m.x,P.y-m.y)<M.range+m.r+8){hurtPlayer(M.dmg,m);moveCircle(P,Math.cos(m.a)*10,Math.sin(m.a)*10,5);shake=Math.max(shake,4);puff(P.x,P.y,'#9e1414',5,3,.3,3);sfxPunch('body',.8);}}
// конец замаха: мгновенный выстрел или шары веером
function hellShoot(m,T,H,P,rage){const S=T.shot;if(!S)return;
  const mz=m.r*1.1,x0=m.x+Math.cos(m.a)*mz,y0=m.y+Math.sin(m.a)*mz;
  if(S.kind==='scan'){const a=Math.atan2(P.y-y0,P.x-x0)+(R()-.5)*2*S.spread,ca=Math.cos(a),sa=Math.sin(a);
    let x=x0,y=y0,hit=false;
    for(let s=0;s<S.range;s+=4){x=x0+ca*s;y=y0+sa*s;if(hellSolid(x,y))break;if((P.x-x)**2+(P.y-y)**2<64){hit=true;break;}}
    tracers.push({x1:x0,y1:y0,x2:x,y2:y,life:.09,hi:false});puff(x0,y0,'#ffd27a',2,1.5,.12,3);m.flash=.05;
    if(hit)hurtPlayer(S.dmg,m);else puff(x,y,'#cfc6b0',3,2,.25,2);
    sfxShot(.5*sfxVol(m.x,m.y,800,.1));return;}
  const n=S.count,sd=S.speed*(rage?1.15:1);
  for(let i=0;i<n;i++){const a=m.a+(n>1?(i/(n-1)-.5)*S.fan:0);
    H.balls.push({x:x0,y:y0,vx:Math.cos(a)*sd,vy:Math.sin(a)*sd,dmg:S.dmg,rad:S.rad,col:S.col,life:S.range/sd+.3,src:m});}
  sfxHellBall(sfxVol(m.x,m.y,800,.15));
}
function hellSummon(H,m,S){
  for(let i=0;i<S.n;i++){const a=R()*2*PI,d=m.r*1.8+R()*20,x=m.x+Math.cos(a)*d,y=m.y+Math.sin(a)*d;
    if(hellT(x,y)===1||(hellT(x,y)===4&&!H.open))continue;const s=hellMob(S.mob,x,y);s.awake=true;H.mobs.push(s);
    puff(x,y,'#ffd27a',8,4,.5,4);puff(x,y,'#ff4a1c',6,3,.5,5);}
  sfxCyberRoar(.5);shake=Math.max(shake,5);addFloat(m.x,m.y-m.r*1.4,'☠','#ffd23a',24,1.2);}
function hellBalls(H,P,k){
  for(const b of H.balls){b.life-=k;
    const sp=Math.hypot(b.vx,b.vy)*k,n=Math.max(1,Math.ceil(sp/4)),sx=b.vx*k/n,sy=b.vy*k/n;
    if(R()<.7)puff(b.x,b.y,b.col==='green'?'#39ff7a':b.col==='blue'?'#6aa0ff':'#ff9a2a',1,.8,.3,b.rad*.5);
    for(let i=0;i<n&&!b.done;i++){b.x+=sx;b.y+=sy;
      if(hellSolid(b.x,b.y)){b.done=true;}
      else if(state==='play'&&(P.x-b.x)**2+(P.y-b.y)**2<(b.rad+6)**2){hurtPlayer(b.dmg,b.src);moveCircle(P,b.vx*.03,b.vy*.03,5);b.done=true;shake=Math.max(shake,4);}}
    if(b.life<=0)b.done=true;
    if(b.done){const c=b.col==='green'?'#39ff7a':b.col==='blue'?'#6aa0ff':'#ff9a2a';puff(b.x,b.y,c,8,4,.4,b.rad*.7);puff(b.x,b.y,'#fff4d0',3,2,.2,b.rad*.4);sfxHellBoom(sfxVol(b.x,b.y,700,.1));}}
  compact(H.balls,b=>!b.done);}
// ---------- урон врагам ----------
// пуля игрока попала в точку (x, y) врага m: урон d; ang — куда летела (для отброса)
function hellHurt(m,d,x,y,ang){
  if(m.dead||m.peace)return;const H=HELLK,T=HELLC.mobs[m.type];   // в мирном аду монстры неуязвимы
  m.hp-=d;m.flash=.1;m.hurt=true;if(!m.awake)hellWake(m);
  puff(x,y,HELL_BLOOD[m.type],4,3.2,.35,3);
  if(d>=m.mhp*.18&&m.type!=='baron'&&T.ai!=='ram'){m.stun=.25;if(ang!=null)hellMove(m,Math.cos(ang)*3,Math.sin(ang)*3);}   // крупный урон — на миг оглушён и отброшен
  if(m.wind>0&&d>=m.mhp*.3){m.wind=0;m.cd=Math.max(m.cd,.5);}                                                          // и сбит замах
  if(H.hitSndT<=0){H.hitSndT=.07;sfxPedHit(.45,.3);}
  if(m.hp<=0)hellKill(m);}
// взрыв рядом (blast в tank.js, BFG): урон по убывающей
function hellBlast(x,y,r,dmg){const H=HELLK;if(!H)return;
  for(const m of H.mobs){if(m.dead)continue;const dd=Math.hypot(m.x-x,m.y-y),d=Math.max(0,dd-m.r);if(d>=r)continue;hellHurt(m,dmg*(1-d/r*.6),m.x,m.y,Math.atan2(m.y-y,m.x-x));}}
const hellMobAt=(x,y)=>{const H=HELLK;if(!H)return null;for(const m of H.mobs)if(!m.dead&&(m.x-x)**2+(m.y-y)**2<m.r*m.r)return m;return null;};
function hellKill(m){
  const H=HELLK,T=HELLC.mobs[m.type];m.dead=true;H.kills++;
  const c=HELL_BLOOD[m.type],big=m.r>12;
  puff(m.x,m.y,c,big?26:12,big?7:5,.8,big?7:4);puff(m.x,m.y,'#3a0a08',big?10:5,2.5,1,big?8:5);
  decals.push({k:0,x:m.x,y:m.y,r:m.r*.8});if(big)for(let i=0;i<5;i++)decals.push({k:0,x:m.x+(R()-.5)*m.r*2,y:m.y+(R()-.5)*m.r*2,r:m.r*.35});
  H.corpses.push({x:m.x,y:m.y,a:m.a,type:m.type,r:m.r});if(H.corpses.length>80)H.corpses.shift();
  if(m.type==='soul')for(let i=0;i<6;i++)puff(m.x,m.y,'#ffb040',3,5,.5,3);
  sfxPedHit(.9,.9);if(big)sfxCyberBoom(sfxVol(m.x,m.y,900,.2));else sfxCyberStep(sfxVol(m.x,m.y,600)*.5);
  shake=Math.max(shake,big?8:2);
  if(R()<T.drop){const owned=Object.keys(player.weapons).filter(g=>isGun(g)&&g!=='bfg');
    if(owned.length){const g=owned.includes(player.gun)?player.gun:owned[owned.length-1];items.push({x:m.x,y:m.y,kind:'ammo',gun:g,n:Math.max(1,Math.round(WEAPONS[g].start*HELLC.drops.ammo_mult))});}}
  if(R()<HELLC.drops.med_chance&&m.type!=='soul')items.push({x:m.x+4,y:m.y+4,kind:'med',n:1});
  if(m===H.boss)hellBossDown(H,m);}
// Коробка патронов в аду лежит под ствол, которого у игрока может не быть (дробовик арены) — тогда подменяем на ствол в руках
function hellAmmoFix(it){
  const owned=Object.keys(player.weapons).filter(g=>isGun(g)&&g!=='bfg');if(!owned.length)return;
  const g=owned.includes(player.gun)?player.gun:owned[owned.length-1];
  it.gun=g;it.n=Math.max(1,Math.round(WEAPONS[g].start*HELLC.drops.ammo_mult));}
function hellBossDown(H,m){
  H.bossDown=true;H.orb={x:m.x,y:m.y,t:0};if(H.portal)H.portal.on=true;
  for(const q of H.mobs)if(!q.dead&&q!==m){q.dead=true;puff(q.x,q.y,'#ffd27a',8,4,.5,4);}   // призванные души гаснут вместе с хозяином
  H.balls=[];
  for(let i=0;i<8;i++)puff(m.x+(R()-.5)*m.r*2,m.y+(R()-.5)*m.r*2,'#39ff7a',14,7,.9,9);
  shake=14;sfxCyberBoom(1);sfxCyberRoar(.9);toast(t('hell.boss_dead'),'#39ff7a',5);}
function hellReward(H){
  const R2=HELLC.reward,first=hellClears===0,m=first?R2.money:R2.money_repeat;H.orb=null;
  money+=m;addFloat(player.x,player.y-14,'+$'+m,'#6dff8a',24,2.2);
  if(first)player.maxHp+=R2.max_hp;player.hp=player.maxHp;player.armor=Math.min(player.maxArmor,player.armor+R2.armor);
  hellClears++;try{localStorage.setItem('r404hell',String(hellClears));}catch(_){}
  puff(player.x,player.y,'#8fc4ff',24,6,.9,6);puff(player.x,player.y,'#fff',10,4,.6,4);
  toast(t(first?'hell.reward_first':'hell.reward',{n:m,hp:R2.max_hp}),'#8fc4ff',6);sfxCyberRoar(.3);}
// отладка: «ад пройден» — как после победы над Бароном (приёмная вместо скримера на конечной метро, лимузин у станции); true/false, без аргумента — переключить
function devHellWon(v){hellClears=v==null?(hellClears>0?0:1):v?Math.max(1,hellClears):0;try{localStorage.setItem('r404hell',String(hellClears));}catch(_){}return hellClears>0;}
function devHell(){hellEnter({x:player.x,y:player.y});return !!HELLK;}   // отладка из консоли
// ---------- ЗВУК ----------
function hellDrone(on){
  try{if(on){audio();if(hellSnd)return;const o1=AC.createOscillator(),o2=AC.createOscillator(),f=AC.createBiquadFilter(),g=AC.createGain();
      o1.type=o2.type='sawtooth';o1.frequency.value=41;o2.frequency.value=43.5;f.type='lowpass';f.frequency.value=170;g.gain.value=0;
      o1.connect(f);o2.connect(f);f.connect(g);g.connect(AC.destination);o1.start();o2.start();g.gain.setTargetAtTime(.06,AC.currentTime,.8);hellSnd={o1,o2,g};}
    else if(hellSnd){const s=hellSnd;hellSnd=null;s.g.gain.setTargetAtTime(0,AC.currentTime,.25);setTimeout(()=>{try{s.o1.stop();s.o2.stop();}catch(_){}},1500);}}catch(_){}}
function sfxHellBall(vol=1){try{audio();const t0=AC.currentTime+.003,out=crunchOut(vol*.8);
  noiseHit(t0,.35,'bandpass',1800,400,2,.7,out);toneHit(t0,.3,'sawtooth',320,90,.35,out);toneHit(t0,.25,'sine',140,50,.5,out);}catch(_){}}
function sfxHellBoom(vol=1){try{audio();const t0=AC.currentTime+.003,out=crunchOut(vol*.7);
  noiseHit(t0,.25,'lowpass',2400,200,.8,.9,out);toneHit(t0,.2,'sine',110,40,.9,out);}catch(_){}}
function sfxHellWind(m){try{if(HELLK&&HELLK.roarT>0&&m.type!=='imp')return;audio();const t0=AC.currentTime+.003,out=crunchOut(.35*sfxVol(m.x,m.y,700,.1));
  toneHit(t0,.45,'sawtooth',m.type==='caco'||m.type==='baron'?110:240,m.type==='zombie'?200:70,.4,out);noiseHit(t0,.3,'bandpass',700,300,2,.4,out);}catch(_){}}
// ---------- РИСОВАНИЕ ----------
// статичная часть арены — одной картинкой (пол, стены, мост, пентаграммы); ворота и лава рисуются поверх каждый кадр
function hellBake(H,regate){
  if(!regate||!H.bake){const cv2=document.createElement('canvas');cv2.width=H.w*H.cell;cv2.height=H.h*H.cell;H.bake=cv2;regate=false;}
  const g=H.bake.getContext('2d'),c=H.cell,T=(ix,iy)=>ix<0||iy<0||ix>=H.w||iy>=H.h?1:H.t[iy*H.w+ix];
  for(let iy=0;iy<H.h;iy++)for(let ix=0;ix<H.w;ix++){const v=T(ix,iy),x=ix*c,y=iy*c,h=hellHash(ix,iy);
    if(regate&&v!==4)continue;
    if(v===1){g.fillStyle='#1a0b0c';g.fillRect(x,y,c,c);g.fillStyle=`rgb(${30+h*10|0},${14+h*6|0},${14+h*6|0})`;g.fillRect(x+1,y+1,c-2,c-2);
      g.fillStyle='rgba(255,90,40,.05)';g.fillRect(x+2,y+2,c-4,5);
      if(T(ix,iy+1)!==1){g.fillStyle='#4a1d15';g.fillRect(x,y+c-7,c,7);g.fillStyle='rgba(255,70,20,.18)';g.fillRect(x,y+c-2,c,2);}
      continue;}
    if(v===2){g.fillStyle='#6a1400';g.fillRect(x,y,c,c);continue;}
    if(v===3){g.fillStyle='#6a1400';g.fillRect(x,y,c,c);g.fillStyle='#3a2414';g.fillRect(x+1,y+1,c-2,c-2);g.fillStyle='rgba(0,0,0,.35)';for(let p=5;p<c;p+=6)g.fillRect(x+1,y+p,c-2,1);
      g.fillStyle='#24140a';if(T(ix,iy-1)===2)g.fillRect(x,y,c,3);if(T(ix,iy+1)===2)g.fillRect(x,y+c-3,c,3);continue;}
    if(v===4&&!H.open){g.fillStyle='#2a1a12';g.fillRect(x,y,c,c);g.fillStyle='#6b6258';for(let p=2;p<c;p+=6)g.fillRect(x+p,y+1,3,c-2);g.fillStyle='#b8322a';g.fillRect(x+c/2-2,y+c/2-2,4,4);continue;}
    // пол: плиты в копоти, трещины, пятна, кости
    g.fillStyle=`rgb(${40+h*14|0},${23+h*8|0},${21+h*8|0})`;g.fillRect(x,y,c,c);
    g.strokeStyle='rgba(0,0,0,.4)';g.lineWidth=1;g.strokeRect(x+.5,y+.5,c-1,c-1);
    g.fillStyle='rgba(255,255,255,.03)';g.fillRect(x+1,y+1,c-2,3);
    const h2=hellHash(ix,iy,1);
    if(h2>.82){g.strokeStyle='rgba(255,100,30,.35)';g.lineWidth=1.2;g.beginPath();g.moveTo(x+3,y+4+h*c*.5);g.lineTo(x+c*.5,y+c*.5+h2*4);g.lineTo(x+c-3,y+c-4-h*6);g.stroke();}
    else if(h2<.07){g.fillStyle='rgba(110,10,10,.5)';g.beginPath();g.ellipse(x+c/2,y+c/2,c*.35,c*.25,h*3,0,7);g.fill();}
    else if(h2<.1){g.strokeStyle='rgba(220,210,190,.45)';g.lineWidth=2;g.beginPath();g.moveTo(x+5,y+6);g.lineTo(x+c-6,y+c-8);g.moveTo(x+6,y+c-7);g.lineTo(x+c-5,y+7);g.stroke();}
    if(v===0&&(T(ix-1,iy)===2||T(ix+1,iy)===2||T(ix,iy-1)===2||T(ix,iy+1)===2)){g.fillStyle='rgba(255,90,20,.14)';g.fillRect(x,y,c,c);}}   // у лавы пол раскалён
  if(regate)return;
  // пентаграммы: у алтаря и в зале босса
  const pent=(cx,cy,r)=>{g.save();g.translate(cx,cy);g.strokeStyle='rgba(170,15,15,.6)';g.lineWidth=3;g.beginPath();g.arc(0,0,r,0,7);g.stroke();g.lineWidth=2;g.beginPath();
    for(let i=0;i<=5;i++){const a=-PI/2+i*4*PI/5;g[i?'lineTo':'moveTo'](Math.cos(a)*r*.96,Math.sin(a)*r*.96);}g.stroke();g.restore();};
  // Древо жизни вверх ногами (клипот — «скорлупы», тёмная сторона каббалы): десять сфирот, 22 пути, имена на иврите
  const tree=(cx,cy)=>{const N=[[0,0,'כתר'],[1,1,'חכמה'],[-1,1,'בינה'],[1,2.6,'חסד'],[-1,2.6,'גבורה'],[0,3.4,'תפארת'],[1,4.6,'נצח'],[-1,4.6,'הוד'],[0,5.8,'יסוד'],[0,7.2,'מלכות']],
      L=[[0,1],[0,2],[0,5],[1,2],[1,3],[1,5],[2,4],[2,5],[3,4],[3,5],[3,6],[4,5],[4,7],[5,6],[5,7],[5,8],[6,7],[6,8],[7,8],[6,9],[7,9],[8,9]],u=26,P2=n=>[cx+N[n][0]*u*1.5,cy-N[n][1]*u+u*3.6];   // минус — дерево перевёрнуто
    g.save();g.strokeStyle='rgba(170,15,15,.5)';g.lineWidth=2;for(const[a,b]of L){const A=P2(a),Bq=P2(b);g.beginPath();g.moveTo(A[0],A[1]);g.lineTo(Bq[0],Bq[1]);g.stroke();}
    g.textAlign='center';g.font='bold 9px serif';
    N.forEach((n,i)=>{const q=P2(i);g.fillStyle='rgba(30,4,4,.85)';g.beginPath();g.arc(q[0],q[1],9,0,7);g.fill();g.strokeStyle='rgba(190,25,25,.7)';g.lineWidth=2;g.stroke();g.fillStyle='rgba(235,190,160,.6)';g.fillText(n[2],q[0],q[1]+3);});
    g.strokeStyle='rgba(170,15,15,.4)';g.setLineDash([3,4]);g.beginPath();g.arc(cx,cy,u*5,0,7);g.stroke();g.restore();};   // даат — пропасть: пунктирный круг вокруг
  for(const q of H.pent||[]){if(q.tree)tree(q.x-H.ox,q.y-H.oy);else pent(q.x-H.ox,q.y-H.oy,q.r);}
  // миникарта: по пикселю на клетку
  const m2=document.createElement('canvas');m2.width=H.w;m2.height=H.h;const mg=m2.getContext('2d');
  for(let iy=0;iy<H.h;iy++)for(let ix=0;ix<H.w;ix++){const v=H.t[iy*H.w+ix];mg.fillStyle=v===1?'#000':v===2?'#c8400a':v===3?'#7a5a30':v===4?'#7a1a1a':'#5a3a34';mg.fillRect(ix,iy,1,1);}
  H.mm=m2;
}
function hellDrawMob(m){
  const g=ctx,r=m.r,T=HELLC.mobs[m.type],fly=T.fly,bob=fly?Math.sin(time*3+m.ph)*2.5:0,wd=m.wind>0&&T.shot?1-m.wind/T.shot.wind:0,s=Math.sin(m.step);
  const E=(x,y,rx,ry,col)=>{g.fillStyle=col;g.beginPath();g.ellipse(x,y,rx,ry,0,0,7);g.fill();};
  g.save();g.globalAlpha=.32;g.fillStyle='#000';g.beginPath();g.ellipse(m.x+(fly?9:3),m.y+(fly?14:4),r*(fly?.8:1),r*(fly?.6:.8),0,0,7);g.fill();g.restore();
  g.save();g.translate(m.x,m.y+bob);g.rotate(m.a);
  const glow=(x,y,rad,col)=>{g.globalCompositeOperation='lighter';const gr=g.createRadialGradient(x,y,0,x,y,rad);gr.addColorStop(0,col);gr.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=gr;g.beginPath();g.arc(x,y,rad,0,7);g.fill();g.globalCompositeOperation='source-over';};
  switch(m.type){
  case'zombie':
    E(-r*.1+s*r*.4,-r*.35,r*.4,r*.22,'#262d1c');E(-r*.1-s*r*.4,r*.35,r*.4,r*.22,'#262d1c');
    E(0,0,r*.8,r*1.0,'#55663a');E(r*.1,0,r*.5,r*.85,'#6a7c48');E(r*.2,0,r*.52,r*.52,'#98a386');E(r*.05,0,r*.55,r*.58,'#3a4a2a');g.fillStyle='#98a386';g.beginPath();g.arc(r*.25,0,r*.45,0,7);g.fill();
    g.fillStyle='#1d1d21';g.fillRect(r*.3,r*.3,r*1.5,r*.28);g.fillStyle='#5a3e24';g.fillRect(r*.1,r*.25,r*.6,r*.4);
    g.fillStyle='#98a386';g.beginPath();g.arc(r*.35,r*.4,r*.28,0,7);g.arc(r*1.2,r*.2,r*.26,0,7);g.fill();
    g.fillStyle='#ff3a2a';g.fillRect(r*.55,-r*.2,r*.12,r*.1);g.fillRect(r*.55,r*.1,r*.12,r*.1);
    if(wd>0)glow(r*1.9,r*.45,r*1.2,`rgba(255,200,100,${wd*.9})`);break;
  case'imp':
    E(-r*.1+s*r*.45,-r*.4,r*.45,r*.24,'#3a2012');E(-r*.1-s*r*.45,r*.4,r*.45,r*.24,'#3a2012');
    g.fillStyle='#d9c9a6';for(let i=0;i<5;i++){const x=-r*.8+i*r*.3;g.beginPath();g.moveTo(x,-r*.35);g.lineTo(x-r*.2,0);g.lineTo(x,r*.35);g.fill();}
    E(0,0,r*.8,r*.95,'#7a4326');E(r*.05,0,r*.5,r*.7,'#935330');
    for(const sd of[-1,1]){const sw=sd===1&&m.swing>0?r*.9:0;g.strokeStyle='#6a3a20';g.lineWidth=r*.34;g.lineCap='round';g.beginPath();g.moveTo(r*.1,sd*r*.7);g.lineTo(r*.9+sw+s*sd*r*.15,sd*r*1.0);g.stroke();
      g.fillStyle='#e8dcc0';for(const o of[-.25,0,.25]){g.beginPath();g.moveTo(r*.9+sw,sd*r*1.0+o*r);g.lineTo(r*1.35+sw,sd*r*1.0+o*r*1.5);g.lineTo(r*.9+sw,sd*r*1.0+o*r+r*.1);g.fill();}}
    E(r*.35,0,r*.5,r*.45,'#8a4d2e');g.fillStyle='#ffe23a';g.fillRect(r*.6,-r*.26,r*.14,r*.12);g.fillRect(r*.6,r*.14,r*.14,r*.12);
    if(wd>0){glow(r*1.2,r*1.0,r*(.8+wd*1.4),`rgba(255,150,40,${.4+wd*.6})`);g.fillStyle='#ffd27a';g.beginPath();g.arc(r*1.2,r*1.0,r*.3*wd+1,0,7);g.fill();}break;
  case'demon':
    for(const[i,sd]of[[0,-1],[1,1]]){E(r*.5+s*(i?-1:1)*r*.45,sd*r*.65,r*.4,r*.22,'#5a1f2a');E(-r*.6-s*(i?-1:1)*r*.45,sd*r*.65,r*.4,r*.22,'#5a1f2a');}
    g.strokeStyle='#8a3a4a';g.lineWidth=r*.12;g.beginPath();g.moveTo(-r*1.1,0);g.quadraticCurveTo(-r*1.7,r*.5*s,-r*2,0);g.stroke();
    E(-r*.1,0,r*1.15,r*.85,'#b45266');E(-r*.2,0,r*.8,r*.55,'#c4647a');
    E(r*.9,0,r*.62,r*.55,'#c4647a');E(r*1.35,0,r*.3,r*.34,'#d97a90');
    g.strokeStyle='#efe5c8';g.lineWidth=r*.2;g.lineCap='round';for(const sd of[-1,1]){g.beginPath();g.moveTo(r*.85,sd*r*.35);g.quadraticCurveTo(r*.7,sd*r*.95,r*1.35,sd*r*.9);g.stroke();}
    g.fillStyle='#ffe23a';g.fillRect(r*1.0,-r*.3,r*.12,r*.1);g.fillRect(r*1.0,r*.2,r*.12,r*.1);
    if(m.swing>0){g.fillStyle='#120807';g.beginPath();g.ellipse(r*1.55,0,r*.2,r*.28,0,0,7);g.fill();g.fillStyle='#fff';for(const o of[-.2,-.07,.07,.2]){g.fillRect(r*1.5,o*r,r*.18,r*.06);}}
    if(m.charge>0)glow(-r*.5,0,r*2,'rgba(255,90,40,.5)');break;
  case'soul':{
    for(let i=1;i<=4;i++){g.globalAlpha=.55/i;E(-r*i*.8,(Math.sin(time*14+i)*r*.25),r*(1.1-i*.15),r*(.9-i*.12),i<3?'#ffb040':'#ff5a1a');}g.globalAlpha=1;
    glow(0,0,r*2.4,'rgba(255,120,30,.55)');
    E(0,0,r,r*.95,'#ece6d2');E(r*.1,0,r*.75,r*.7,'#f8f4e6');
    E(r*.35,-r*.38,r*.26,r*.3,'#1a0a05');E(r*.35,r*.38,r*.26,r*.3,'#1a0a05');g.fillStyle='#ff8a1a';g.beginPath();g.arc(r*.4,-r*.38,r*.1,0,7);g.arc(r*.4,r*.38,r*.1,0,7);g.fill();
    g.fillStyle='#1a0a05';g.fillRect(r*.75,-r*.3,r*.2,r*.6);g.fillStyle='#ece6d2';for(const o of[-.22,-.07,.08,.23])g.fillRect(r*.7,o*r,r*.3,r*.06);break;}
  case'caco':{
    for(let i=0;i<8;i++){const a=i/8*2*PI+.2;g.fillStyle='#7aa0ff';g.beginPath();g.moveTo(Math.cos(a-.15)*r*.9,Math.sin(a-.15)*r*.9);g.lineTo(Math.cos(a)*r*1.3,Math.sin(a)*r*1.3);g.lineTo(Math.cos(a+.15)*r*.9,Math.sin(a+.15)*r*.9);g.fill();}
    const gr=g.createRadialGradient(-r*.2,-r*.2,r*.1,0,0,r);gr.addColorStop(0,'#f0503a');gr.addColorStop(.6,'#b5231a');gr.addColorStop(1,'#5a0a08');g.fillStyle=gr;g.beginPath();g.arc(0,0,r,0,7);g.fill();
    E(r*.35,0,r*.55,r*.62,'#f4ecd8');E(r*.45,0,r*.3,r*.3,'#3fb04a');E(r*.5,0,r*.14,r*.14,'#050505');
    g.fillStyle='#120504';g.beginPath();g.ellipse(r*.8,0,r*.2,r*.55,0,0,7);g.fill();g.fillStyle='#fff';for(let i=-3;i<=3;i++)g.fillRect(r*.75,i*r*.14,r*.22,r*.06);
    if(wd>0)glow(r*.9,0,r*(.8+wd*1.2),`rgba(110,160,255,${.4+wd*.6})`);break;}
  case'baron':
    for(const sd of[-1,1]){E(r*.2+s*sd*r*.4,sd*r*.55,r*.45,r*.28,'#4a2018');E(-r*.5-s*sd*r*.4,sd*r*.55,r*.45,r*.28,'#4a2018');}
    E(0,0,r*.9,r*1.05,'#8d4a3a');E(-r*.1,0,r*.6,r*.8,'#a45a46');
    g.fillStyle='#e8dcc0';for(const sd of[-1,1])for(let i=0;i<3;i++){g.beginPath();g.moveTo(-r*.1+i*r*.35,sd*r*.95);g.lineTo(-r*.25+i*r*.35,sd*r*1.4);g.lineTo(r*.1+i*r*.35,sd*r*1.0);g.fill();}
    for(const sd of[-1,1]){const sw=sd===1&&m.swing>0?r*.8:0;g.strokeStyle='#8d4a3a';g.lineWidth=r*.4;g.lineCap='round';g.beginPath();g.moveTo(r*.1,sd*r*.85);g.lineTo(r*1.05+sw,sd*r*.9);g.stroke();
      glow(r*1.15+sw,sd*r*.9,r*(.45+wd*.9),`rgba(60,255,120,${.35+wd*.6})`);E(r*1.1+sw,sd*r*.9,r*.28,r*.28,'#39ff7a');}
    E(r*.55,0,r*.52,r*.46,'#a45a46');g.strokeStyle='#efe5c8';g.lineWidth=r*.22;g.lineCap='round';
    for(const sd of[-1,1]){g.beginPath();g.moveTo(r*.45,sd*r*.35);g.quadraticCurveTo(r*.1,sd*r*1.2,r*1.0,sd*r*1.25);g.stroke();}
    g.fillStyle='#39ff7a';g.fillRect(r*.85,-r*.26,r*.14,r*.12);g.fillRect(r*.85,r*.14,r*.14,r*.12);glow(r*.9,0,r*.8,'rgba(60,255,120,.4)');break;}
  if(m.flash>0){g.globalAlpha=m.flash/.1*.5;g.fillStyle='#fff';g.beginPath();g.ellipse(0,0,r*1.05,r*1.05,0,0,7);g.fill();g.globalAlpha=1;}
  g.restore();
}
function hellDrawCorpse(c){const g=ctx;g.save();g.translate(c.x,c.y);g.rotate(c.a);g.globalAlpha=.75;
  g.fillStyle='rgba(90,8,8,.7)';g.beginPath();g.ellipse(0,0,c.r*1.2,c.r*.95,0,0,7);g.fill();
  g.fillStyle=({zombie:'#3b4728',imp:'#5a3220',demon:'#8a3a4a',soul:'#d8d2c0',caco:'#7a1a14',baron:'#6a3a2e'})[c.type]||'#444';g.beginPath();g.ellipse(-c.r*.1,0,c.r*.85,c.r*.55,0,0,7);g.fill();
  g.restore();}
function hellDrawItems(L,Rr,Tp,B){
  for(const it of items){if(it.x<L||it.x>Rr||it.y<Tp||it.y>B)continue;ctx.save();ctx.translate(it.x,it.y);
    const glow=it.kind==='med'?'255,70,90':it.kind==='armor'?'110,170,255':'255,210,58';
    ctx.fillStyle=`rgba(${glow},${.2+Math.sin(time*4)*.08})`;ctx.beginPath();ctx.arc(0,0,it.hellG?30:it.kind==='ammo'?13:17,0,7);ctx.fill();
    if(it.kind==='med'){const b=Math.max(0,Math.sin(time*6))**8*.12;drawHeartIcon(ctx,.95,b);}
    else if(it.kind==='armor')drawVestIcon(ctx,.95);
    else if(it.kind==='gun'){ctx.rotate(Math.sin(time*2)*.2);drawGunIcon(ctx,it.gun,it.hellG?2.2:1.2);}
    else{ctx.rotate(Math.sin(time*2+it.x)*.25);ctx.fillStyle='#5b4a1f';ctx.fillRect(-7,-5,14,10);ctx.fillStyle='#d9b44a';for(let i=0;i<4;i++)ctx.fillRect(-5.5+i*3.2,-3,2,6);}
    ctx.restore();}}
function hellGlow(x,y,r,col,a){ctx.globalCompositeOperation='lighter';const gr=ctx.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,`rgba(${col},${a})`);gr.addColorStop(1,`rgba(${col},0)`);
  ctx.fillStyle=gr;ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fill();ctx.globalCompositeOperation='source-over';}
// весь кадр ада вместо мира (вызывается из draw() в render/world.js)
function drawHell(){
  const H=HELLK;lvFrame++;
  ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#0a0303';ctx.fillRect(0,0,cv.width,cv.height);
  const z=cam.z,shx=(FR()-.5)*shake,shy=(FR()-.5)*shake;
  ctx.setTransform(DPR*z,0,0,DPR*z,DPR*(VW/2-cam.x*z+shx),DPR*(VH/2-cam.y*z+shy));
  const L=cam.x-VW/2/z-60,Rr=cam.x+VW/2/z+60,Tp=cam.y-VH/2/z-60,B=cam.y+VH/2/z+60,c=H.cell;
  ctx.imageSmoothingEnabled=false;ctx.drawImage(H.bake,H.ox,H.oy);ctx.imageSmoothingEnabled=true;
  const ix0=Math.max(0,Math.floor((L-H.ox)/c)),ix1=Math.min(H.w-1,Math.floor((Rr-H.ox)/c)),iy0=Math.max(0,Math.floor((Tp-H.oy)/c)),iy1=Math.min(H.h-1,Math.floor((B-H.oy)/c));
  // лава: перелив клеток и пузыри
  for(let iy=iy0;iy<=iy1;iy++)for(let ix=ix0;ix<=ix1;ix++){const v=H.t[iy*H.w+ix];if(v!==2)continue;
    const q=.5+.5*Math.sin(time*1.4+ix*.9+iy*1.3)*Math.sin(time*.8-ix*.5+iy*.7),x=H.ox+ix*c,y=H.oy+iy*c;
    ctx.fillStyle=`rgb(${190+q*65|0},${50+q*70|0},${8+q*10|0})`;ctx.fillRect(x,y,c,c);
    ctx.fillStyle=`rgba(255,${200+q*50|0},90,${.25+q*.3})`;ctx.fillRect(x+4+q*8,y+6+((ix*7+iy*3)%9),c*.35,3);
    if(hellHash(ix,iy,Math.floor(time*1.5))<.04){ctx.fillStyle='#ffd27a';ctx.beginPath();ctx.arc(x+c/2+Math.sin(ix)*4,y+c/2,3+q*2,0,7);ctx.fill();}}
  // ворота
  if(!H.open)for(let iy=iy0;iy<=iy1;iy++)for(let ix=ix0;ix<=ix1;ix++)if(H.t[iy*H.w+ix]===4){const x=H.ox+ix*c,y=H.oy+iy*c;
    ctx.fillStyle='rgba(255,60,20,'+(.25+.15*Math.sin(time*4))+')';ctx.fillRect(x,y,c,c);}
  // следы, предметы
  for(const d of decals){if(d.x<L||d.x>Rr||d.y<Tp||d.y>B)continue;
    if(d.k===0){ctx.fillStyle='rgba(120,10,10,.75)';ctx.beginPath();ctx.arc(d.x,d.y,d.r,0,7);ctx.arc(d.x+d.r*.7,d.y-d.r*.4,d.r*.5,0,7);ctx.fill();}
    else{ctx.fillStyle='rgba(10,10,10,.5)';ctx.beginPath();ctx.arc(d.x,d.y,d.r,0,7);ctx.fill();}}
  for(const q of H.corpses)if(q.x>L&&q.x<Rr&&q.y>Tp&&q.y<B)hellDrawCorpse(q);
  hellDrawItems(L,Rr,Tp,B);
  dialogDrawNpcs(L,Rr,Tp,B);                                  // торговец свининой (dialog.js)
  // портал домой
  const po=H.portal;if(po){ctx.save();ctx.translate(po.x,po.y);const on=po.on,a=on?1:.25;
    ctx.globalAlpha=a;ctx.strokeStyle=on?'#8fd0ff':'#552020';ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,po.r*.9,0,7);ctx.stroke();
    if(on){for(let i=0;i<3;i++){ctx.rotate(time*(.6+i*.3));ctx.strokeStyle=`rgba(${120+i*40},200,255,.6)`;ctx.lineWidth=2;ctx.beginPath();ctx.arc(po.r*.3*(i+1)*.5,0,po.r*(.4+i*.15),0,PI*1.4);ctx.stroke();}}
    ctx.restore();if(on){hellGlow(po.x,po.y,po.r*3,'120,200,255',.6+.2*Math.sin(time*4));}}
  // сфера души
  if(H.orb){const o=H.orb,by=Math.sin(o.t*3)*3;hellGlow(o.x,o.y+by,40,'120,180,255',.8);ctx.fillStyle='#d8ecff';ctx.beginPath();ctx.arc(o.x,o.y+by,8,0,7);ctx.fill();ctx.strokeStyle='#4a8aff';ctx.lineWidth=2;ctx.stroke();}
  // враги: наземные, игрок, летающие
  for(const m of H.mobs)if(!m.fly&&m.x>L&&m.x<Rr&&m.y>Tp&&m.y<B)hellDrawMob(m);
  if(state!=='menu'&&state!=='dead')drawPed(player,PLAYER_LOOK.shirt,PLAYER_LOOK.skin,true);
  else if(state==='dead')drawPed({x:player.x,y:player.y,a:player.a,dead:true},PLAYER_LOOK.shirt,PLAYER_LOOK.skin);
  for(const m of H.mobs)if(m.fly&&m.x>L&&m.x<Rr&&m.y>Tp&&m.y<B)hellDrawMob(m);
  drawTracers(false);
  // шары
  for(const b of H.balls){const col=b.col==='green'?'57,255,122':b.col==='blue'?'106,160,255':'255,150,40';hellGlow(b.x,b.y,b.rad*3.4,col,.7);
    ctx.fillStyle=`rgb(${col})`;ctx.beginPath();ctx.arc(b.x,b.y,b.rad,0,7);ctx.fill();ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(b.x,b.y,b.rad*.45,0,7);ctx.fill();}
  // частицы
  for(const p of parts){if(p.x<L||p.x>Rr||p.y<Tp||p.y>B)continue;const a=clamp(p.life/p.ml,0,1);ctx.globalAlpha=a;ctx.fillStyle=p.col;ctx.beginPath();ctx.arc(p.x,p.y,p.r*(1.6-a*.6),0,7);ctx.fill();}
  ctx.globalAlpha=1;
  // свет: лава, огни, вспышки выстрелов
  for(let iy=iy0;iy<=iy1;iy+=2)for(let ix=ix0;ix<=ix1;ix+=2)if(H.t[iy*H.w+ix]===2&&hellHash(ix,iy,7)<.55)hellGlow(H.ox+(ix+1)*c,H.oy+(iy+1)*c,c*3.2,'255,80,20',.28);
  if(player.flash>0)hellGlow(player.x,player.y,110,'255,200,120',player.flash/.07*.7);
  for(const m of H.mobs){if(m.wind>0&&HELLC.mobs[m.type].shot)hellGlow(m.x,m.y,m.r*3,HELLC.mobs[m.type].shot.col==='green'?'60,255,120':HELLC.mobs[m.type].shot.col==='blue'?'110,160,255':'255,170,60',.5);}
  ctx.textAlign='center';
  for(const f of floats){ctx.globalAlpha=clamp(f.life,0,1);ctx.font='bold '+f.sz+'px system-ui';ctx.strokeStyle='#000';ctx.lineWidth=f.sz/5;ctx.strokeText(f.txt,f.x,f.y);ctx.fillStyle=f.col;ctx.fillText(f.txt,f.x,f.y);}
  ctx.globalAlpha=1;
  // тьма по краям и красный оттенок
  ctx.setTransform(DPR,0,0,DPR,0,0);
  const v=ctx.createRadialGradient(VW/2,VH/2,Math.min(VW,VH)*.25,VW/2,VH/2,Math.max(VW,VH)*.72);v.addColorStop(0,'rgba(60,0,0,0)');v.addColorStop(1,'rgba(10,0,0,.82)');ctx.fillStyle=v;ctx.fillRect(0,0,VW,VH);
  ctx.fillStyle='rgba(120,10,0,.08)';ctx.fillRect(0,0,VW,VH);
  hellDrawHud(H);
}
// интерфейс ада: обычный HUD (без стрелок карты) + своя миникарта, счётчик врагов и полоса босса
function hellDrawHud(H){
  const sv=[waypoint,STORY.marks];waypoint=null;STORY.marks=[];
  try{drawHUD();}finally{waypoint=sv[0];STORY.marks=sv[1];}
  ctx.setTransform(DPR,0,0,DPR,0,0);
  // миникарта
  const mx=VW-MM-12,my=12,sc=MM/H.w,hh=H.h*sc;
  ctx.fillStyle='rgba(0,0,0,.85)';ctx.fillRect(mx-2,my-2,MM+4,MM+4);ctx.imageSmoothingEnabled=false;ctx.globalAlpha=.9;ctx.drawImage(H.mm,mx,my+(MM-hh)/2,MM,hh);ctx.globalAlpha=1;ctx.imageSmoothingEnabled=true;
  ctx.strokeStyle='#000';ctx.lineWidth=2;ctx.strokeRect(mx,my,MM,MM);
  const dot=(x,y,col,r)=>{ctx.fillStyle=col;ctx.beginPath();ctx.arc(mx+(x-H.ox)/H.cell*sc,my+(MM-hh)/2+(y-H.oy)/H.cell*sc,r,0,7);ctx.fill();};
  for(const it of items)if(it.hellG)dot(it.x,it.y,'#ffd23a',3);
  if(H.portal&&H.portal.on)dot(H.portal.x,H.portal.y,'#8fd0ff',3.5);
  for(const m of H.mobs)if(m.awake)dot(m.x,m.y,m===H.boss?'#39ff7a':'#ff3a3a',m===H.boss?3.5:2);
  dot(player.x,player.y,'#fff',3);
  // сколько демонов осталось и подсказка
  const left=H.mobs.filter(m=>!m.dead&&m!==H.boss&&m.type!=='soul').length;
  const gy=VH*.1+(H.boss&&!H.boss.dead&&H.boss.awake?34:0);   // ниже полосы босса
  ctx.textAlign='center';ctx.font='900 15px system-ui';
  if(H.peace)outlined(t('hell.goal_lobby'),VW/2,gy,'#e8dcc0',3);
  else if(!H.bossDown)outlined(t(H.open?'hell.goal_boss':'hell.goal_gun'),VW/2,gy,'#ffb36b',3);
  else outlined(t('hell.goal_exit'),VW/2,gy,'#8fd0ff',3);
  ctx.font='bold 13px system-ui';if(!H.peace)outlined(t('hell.left',{n:left}),VW/2,gy+18,'#e6c0b0',3);
  // босс
  const b=H.boss;if(b&&!b.dead&&b.awake){const w=Math.min(VW*.5,460),x=(VW-w)/2,y=VH>520?58:44,f=clamp(b.hp/b.mhp,0,1);
    ctx.font='900 14px system-ui';outlined(t('hell.boss'),VW/2,y-5,'#d8ffe0',4);
    ctx.fillStyle='rgba(0,0,0,.6)';ctx.fillRect(x-2,y-2,w+4,14);ctx.fillStyle='#0c2a14';ctx.fillRect(x,y,w,10);
    const gg=ctx.createLinearGradient(x,0,x+w,0);gg.addColorStop(0,'#1fa84a');gg.addColorStop(1,'#7dff9a');ctx.fillStyle=gg;ctx.fillRect(x,y,w*f,10);ctx.fillStyle='rgba(255,255,255,.2)';ctx.fillRect(x,y,w*f,3);}
  drawDialog();                                    // окно диалога торговца (dialog.js)
  hellDrawFx();
}
// вспышка при входе (красная) и выходе (белая), затемнение у портала
function hellDrawFx(){
  const H=HELLK;ctx.setTransform(DPR,0,0,DPR,0,0);
  if(hellFx){ctx.fillStyle=`rgba(${hellFx.col},${clamp(hellFx.t/hellFx.ml,0,1)})`;ctx.fillRect(0,0,VW,VH);}
  if(H&&H.leaving>0){ctx.fillStyle=`rgba(255,255,255,${clamp(1-H.leaving,0,1)})`;ctx.fillRect(0,0,VW,VH);}}
