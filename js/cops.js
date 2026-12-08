// «Район 404» — пешие копы, огонь игрока, подбор предметов, иконки.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ПЕШИЕ КОПЫ ----------
// копы выходят из машины, только если игрок пешком рядом или его машина стоит (просто врезаться в них мало):
// с одной звезды бегут задерживать, с двух — стреляют на поражение. Каждый помнит свою машину и место (дверь).
// Игрок уезжает (law.json › crew_out) — бегут к своим дверям, садятся и продолжают погоню; звёзды сбросились — уезжают.
// После посадки — пауза, прежде чем выйти снова
let copChaseT=0;                                   // сколько секунд подряд игрок едет (обновляет update())
// сколько бойцов может выйти из машины: все силовики внутри (у танка штат 0 — из него не выходят)
function crewOf(c){const u=UNITS[c.type]||UNITS.police;return u.crew===0?0:carCops(c);}
function deployCops(c,n){
  const ca=Math.cos(c.a),sa=Math.sin(c.a),u=UNITS[c.type]||UNITS.police;
  const dg=c.called&&u.driverGun&&stars()>=u.driverGun.stars?u.driverGun.gun:null;   // водитель наряда по вызову — со своим стволом; у патрульных из трафика — обычный
  const seats=c.people.map((p,i)=>p&&p.cop?i:-1).filter(i=>i>=0);
  if(c.type==='army')seats.sort((a,b)=>(a<u.cab)-(b<u.cab));   // сначала кузов, потом кабина
  let gone=0;
  while(gone<n&&seats.length){                     // каждый — в свою дверь; из кузова — через задний борт, веером
    const si=seats.shift();if(!exitPlan(c,si))continue;
    let[x,y]=exitSpot(c,si,10);
    if(bedSeat(c,si)){const side=(gone%3-1)*11,qx=x-sa*side,qy=y+ca*side;if(!solidCircle(qx,qy,7)){x=qx;y=qy;}}
    const p=carOut(c,si,x,y);
    Object.assign(p,{seatI:si,gun:si===0&&dg?dg:u.gun,cd:COP.react+R()*.6,flash:0,det:0,da:0});
    if(!p.exit)p.a=Math.atan2(player.y-y,player.x-x);gone++;}
  if(gone){c.driver=null;c.copsOut=true;c.vx*=.3;c.vy*=.3;}   // выйти некуда (зажаты стенами) — сидят и едут дальше
}
// выстрел пешего стрелка по игроку: S — характеристики (COP или VIG), by — кого пуля не задевает (true — копов, 'bandit' — бандитов)
// m — множитель урона (у автомата пуля слабее, зато их много)
function copFire(p,tx,ty,S=COP,by=true,m=1){
  const wp=WEAPONS[p.gun]||WEAPONS.pistol;
  const base=Math.atan2(ty-p.y,tx-p.x),ca=Math.cos(base),sa=Math.sin(base);
  const mv=player.car?Math.min(1,Math.hypot(player.car.vx,player.car.vy)/4):0,a=base+(R()-.5)*2*S.spread*(1+mv);   // по едущей машине — мажут чаще
  const mz=(longGun(p.gun)?22:14)*PED_S,x0=p.x+ca*mz-sa*1.6*PED_S,y0=p.y+sa*mz+ca*1.6*PED_S;
  const rays=pelletRays(wp,x0,y0,a,wp.falloff?wp.range:S.range+60,by,p.z||0);   // дробовик — веер дробин, у остальных одна пуля
  volleyFx(p,x0,y0,rays,ca,sa);
  for(const{x,y,hit,a:ra,k,obj}of rays){const q=m*k;
    if(hit==='player'){hurtPlayer(S.dmg*q,p);puff(x,y,'#9e1414',5,2.5,.35,3);shake=Math.max(shake,4);}
    else if(hit==='wall'){puff(x,y,'#cfc6b0',4,2.5,.3,2.5);if(obj)shootObject(obj,S.dmg*q,ra,false);}
    else if(hit&&hit.cyber){cyberHurt(S.dmg*q*CYBER.copMul,x,y);}   // пуля силовика в кибердемона (cyberdemon.js)
    else if(hit&&hit.spec){damageCar(hit,S.carDmg*q,false,'bullet');puff(x,y,'#ffe08a',5,3,.2,2);if(hit===player.car)shake=Math.max(shake,3);}
    else if(hit){hit.hp-=S.dmg*2*q;puff(x,y,'#9e1414',6,2.5,.35,3.5);if(hit.hp<=0)killPed(hit,false,Math.cos(ra)*2,Math.sin(ra)*2);}}
  panic(p.x,p.y,300);
}
// стрелок жмёт на спуск: пистолет — одиночный выстрел и пауза S.rate; автомат — очередь из burst патронов
// с паузой оружия, потом пауза S.rate×pause; кончился магазин — перезарядка. jit — разброс паузы
function npcShoot(p,tx,ty,S,by,jit){
  if(!p.scene&&(!levelMate(p)||metroHidden())){p.cd=.4;return;}   // игрок на другом уровне (платформа метро над головой, в поезде) — не стреляют; сцена за окном метро стреляет не в игрока
  const wp=WEAPONS[p.gun]||WEAPONS.pistol,N=wp.npc;
  if(by==='gang'||by==='bandit'||by&&by.fac)p.shotAt=time;      // бандит сам открыл огонь — копы рядом стреляют по нему (copFoe)
  if(!N||!N.burst){copFire(p,tx,ty,S,by,N?N.dmg:1);p.cd=Math.max(S.rate,wp.rate)*(.8+R()*jit);return;}   // одиночными (пистолет, дробовик)
  if(p.clip==null)p.clip=wp.clip;
  if(!(p.burst>0))p.burst=N.burst[0]+(R()*(N.burst[1]-N.burst[0]+1)|0);
  copFire(p,tx,ty,S,by,N.dmg);p.clip--;p.burst--;
  if(p.clip<=0){p.clip=wp.clip;p.burst=0;p.cd=wp.reload*(1+R()*.3);}
  else p.cd=p.burst>0?wp.rate:S.rate*N.pause*(.8+R()*jit);
}
// шаг пешего копа к точке; упёрся в стену — обходит боком. sp — скорость до общего множителя людей FOOT
function copStep(p,tx,ty,sp,k){sp*=FOOT;
  let a=Math.atan2(ty-p.y,tx-p.x);if(p.det>0){p.det-=dt;a+=p.da;}
  const ox=p.x,oy=p.y;moveCircle(p,Math.cos(a)*sp*k,Math.sin(a)*sp*k,4.5);p.step+=dt*12*FOOT;
  if(Math.abs(p.x-ox)+Math.abs(p.y-oy)<.1*k){p.stk+=dt;if(p.stk>.5){p.stk=0;p.det=.8;p.da=(R()<.5?1:-1)*PI/2;}}else p.stk=0;
  if(!p.aim)p.a=a;
}
function updCop(p,k){
  p.flash=Math.max(0,p.flash-dt);p.cd-=dt;p.punch=Math.max(0,(p.punch||0)-dt);p.up=p.z>0||onFootBridge(p.x,p.y);
  if(p.soldier&&!cyberNear(p,CVG.r*2.4)&&soldierCalm(p)){soldierIdle(p,k);return;}   // солдат военной части не в бою — стоит у своих (army.js)
  if(burgCopHold(p,k))return;                       // коп заинтересовался ящиком в руках игрока: подходит и стоит рядом (missions/burglar.js)
  const c=p.car;p.out=(p.out||0)+dt;
  const calm=stars()<1||state!=='play'||CUT.on,hasCar=c&&!c.dead&&!c.driver&&cars.includes(c);
  // стреляющие бандиты рядом: без розыска — сразу по ним; в розыске — если бандит заметно ближе игрока
  let foe=state==='play'&&HOSTILES.length?copFoe(p):null;
  if(foe&&p.post&&!foe.cyber)foe=null;              // пост блокпоста бандитов не гоняет, а кибердемона — да
  if(foe&&(foe.cyber||calm||Math.hypot(foe.x-p.x,foe.y-p.y)<Math.hypot(player.x-p.x,player.y-p.y)*.6)){copFight(p,foe,k);return;}
  if(p.beat){if(calm){p.aim=false;walkRoute(p,k);return;}p.e=-1;}   // пеший патруль: без розыска гуляет по тротуарам, в розыске — как все
  // отбой — назад в машину; игрок уехал — тоже к машине, догонять (пеший пост блокпоста и солдаты части остаются)
  if(calm||(hasCar&&!p.post&&p.out>=CREW_OUT.min&&copChaseT>=CREW_OUT.chase)){p.aim=false;
    if(!hasCar){if(calm){p.cop=false;p.e=-1;return;}}   // машины нет: без розыска — просто прохожий, в розыске — воюет дальше пешком
    else{if(p.bseat==null||seatBusy(c,p.bseat))p.bseat=p.seatI!=null&&!seatBusy(c,p.seatI)?p.seatI:carFreeSeat(c);   // своё место, занято — любое свободное
      const plan=p.bseat>=0&&hasDoor(c)?boardPlan(c,p.x,p.y,[p.bseat]):null,[dx,dy]=plan?entryPt(c,plan):[c.x,c.y];
      if(Math.hypot(c.x-p.x,c.y-p.y)<carRad(c)+12)p.nearT=(p.nearT||0)+dt;   // топчется у машины и не может подойти к двери — садится как есть
      if(Math.hypot(dx-p.x,dy-p.y)<9||p.nearT>2.5||!plan&&Math.hypot(c.x-p.x,c.y-p.y)<c.spec.h/2+8){p.boarded=true;const seat=seatAt(c,p,p.bseat);if(plan)boardFx(c,p,{...plan,seat});p.bseat=null;p.nearT=0;   // из peds уберёт update.js
        if(!peds.some(q=>q!==p&&q.cop&&!q.dead&&!q.boarded&&q.car===c)){
          if(!c.people[0]){const j=c.people.findIndex(Boolean);c.people[0]=c.people[j];c.people[j]=null;}   // водитель не вернулся — за руль садится напарник
          c.driver='ai';c.copsOut=false;c.routeOk=false;c.redeploy=CREW_OUT.again;}}   // сели все живые — едут дальше
      else{const[wx,wy]=plan?doorRoute(c,plan,p):[dx,dy];copStep(p,wx,wy,calm?1.4:2.3,k);
        if(!calm&&stars()>=2&&player.car&&p.cd<=0){const tx=player.car.x,ty=player.car.y;   // на бегу огрызаются по уезжающей машине
          if(Math.hypot(tx-p.x,ty-p.y)<COP.range&&rayClear(p.x,p.y,tx,ty)){p.a=Math.atan2(ty-p.y,tx-p.x);npcShoot(p,tx,ty,COP,true,.8);}}}
      return;}}
  if(metroCopRoute(p,k))return;                     // игрок в метро на другом уровне — через двери и эскалаторы (metro.js)
  const tx=player.car?player.car.x:player.x,ty=player.car?player.car.y:player.y,d=Math.hypot(tx-p.x,ty-p.y);
  // не стреляют, а идут задерживать: на одной звезде — всегда; на двух — если игрок пешком рядом и убрал оружие; с трёх — стреляют
  const arrest=stars()<2||(stars()===2&&!player.car&&player.gun==='fist'&&d<COP.range*.5);
  if(arrest){p.aim=false;   // бегом к игроку; пешему без оружия — вплотную задержание (полоска, updPolice), иначе на 1★ бьют кулаками (числа — peds.json › temper)
    const canBust=!player.car&&player.gun==='fist',flee=stars()<2&&state==='play'&&!METRO_P&&time-(player.mvT||-9)<.25,
      beat=stars()<2&&!player.car&&(!canBust||flee),car=player.car&&hasDoor(player.car)?player.car:null;   // в машине, с оружием или убегающего — бьют, не задерживают
    let near;
    if(car)near=runToDoor(p,car,Math.max(COP.speed,2.3),k);   // к двери водителя
    else{near=d<=(beat?TEMPER.reach*.75:16);if(!near)copStep(p,tx,ty,Math.max(COP.speed,2.3),k);else p.a=Math.atan2(ty-p.y,tx-p.x);}
    if(beat&&(near||d<TEMPER.reach)&&p.cd<=0&&levelMate(p)){p.a=Math.atan2(ty-p.y,tx-p.x);p.punch=.22;p.hand^=1;p.cd=TEMPER.rate*(.8+R()*.4);
      hurtPlayer(TEMPER.dmg,p);sfxPunch('body');if(!DEV.god&&!player.car)moveCircle(player,Math.cos(p.a)*3,Math.sin(p.a)*3,5,true);}
    return;}
  const see=d<COP.range&&levelMate(p)&&(p.z>.5||rayClear(p.x,p.y,tx,ty));   // наверху стен нет
  if(see){
    if(!p.aim){p.aim=true;p.cd=Math.max(p.cd,COP.react*.6);}         // заметил — пауза на прицеливание
    p.a=Math.atan2(ty-p.y,tx-p.x);
    const wp=WEAPONS[p.gun]||WEAPONS.pistol,rr=wp.falloff?Math.min(COP.range,wp.range):COP.range;   // с дробовиком — подбегает ближе
    const grab=player.car&&canDrag(player.car)&&(!p.post||Math.hypot(tx-p.post.x,ty-p.post.y)<RBLK.post);   // машина игрока встала — подходят вплотную вытащить водителя
    if(grab){if(hasDoor(player.car))runToDoor(p,player.car,COP.speed,k);else if(d>player.car.spec.w/2+12)copStep(p,tx,ty,COP.speed,k);}   // к двери водителя
    else if(p.post){if(Math.hypot(p.x-p.post.x,p.y-p.post.y)>6)copStep(p,p.post.x,p.post.y,1.2,k);}   // на блокпосту — стреляет из-за своей машины, не наступает
    else if(d>rr*(wp.falloff?.3:.65))copStep(p,tx,ty,wp.falloff?1.7:.9,k);  // подходит, не опуская ствол
    if(p.cd<=0&&d<rr*(wp.falloff?.55:.9))npcShoot(p,tx,ty,COP,true,.5);
  }else if(p.post){p.aim=false;const dp=Math.hypot(p.x-p.post.x,p.y-p.post.y);   // блокпост: игрока не видно — ждёт на месте
    if(dp>6)copStep(p,p.post.x,p.post.y,1.4,k);else p.a=Math.atan2(ty-p.y,tx-p.x);}
  else{p.aim=false;copStep(p,tx,ty,COP.speed,k);}
}
// ---------- КОПЫ ПРОТИВ БАНДИТОВ, СВИДЕТЕЛИ, ПАТРУЛЬ ----------
let HOSTILES=[];                                     // бандиты, стрелявшие за последние CVG.hostile секунд (обновляет updPolice)
function copFoe(p){let best=null,bd=CVG.r;
  if(cyberNear(p,CVG.r*2.4))return cyber;           // кибердемон рядом — первая цель, важнее игрока и бандитов
  for(const q of HOSTILES){if(q.cyber)continue;const d=Math.hypot(q.x-p.x,q.y-p.y);if(d<bd){bd=d;best=q;}}return best;}
// коп ведёт бой с бандитом q: подходит на дистанцию оружия и стреляет (пули копов копов не задевают)
function copFight(p,q,k){
  if(p.beat)p.e=-1;
  const d=Math.hypot(q.x-p.x,q.y-p.y)-(q.cyber?q.r*.6:0),wp=WEAPONS[p.gun]||WEAPONS.pistol,rr=wp.falloff?Math.min(COP.range,wp.range):COP.range;   // у кибердемона — до края туловища
  if(d<rr&&rayClear(p.x,p.y,q.x,q.y)){
    if(!p.aim){p.aim=true;p.cd=Math.max(p.cd,COP.react*.6);}
    p.a=Math.atan2(q.y-p.y,q.x-p.x);
    if(d>rr*(wp.falloff?.3:.65))copStep(p,q.x,q.y,wp.falloff?1.7:.9,k);
    if(p.cd<=0&&d<rr*(wp.falloff?.55:.9))npcShoot(p,q.x,q.y,COP,true,.5);
  }else{p.aim=false;copStep(p,q.x,q.y,COP.speed,k);}
}
// видит ли силовик точку (law.json › witness): пеший боец или патрульная машина рядом, без стен между
function copWitnessWho(x,y,d=WIT.d){                  // кто именно видит (не дальше d): силовик-пешеход или патрульная машина (null — никто)
  return peds.find(p=>p.cop&&!p.dead&&!(p.frozen>0)&&Math.hypot(p.x-x,p.y-y)<d&&rayClear(p.x,p.y,x,y))||
    cars.find(c=>c.police&&!c.dead&&!(c.frozen>0)&&(c.driver==='ai'||c.copsOut)&&Math.hypot(c.x-x,c.y-y)<d&&rayClear(c.x,c.y,x,y))||null;}
function copWitness(x,y){return !!copWitnessWho(x,y);}
// игрок сбил прохожего насмерть (law.json › roadkill): звезда — при копе рядом или если давит часто
function roadKill(p){roadKills++;
  if(copWitness(p.x,p.y))addWanted(RK.witness);
  else if(roadKills>=RK.repeat_count)addWanted(RK.repeat);}
// пеший патрульный коп на тротуаре (law.json › beat)
function spawnBeatCop(minD,maxD){const sp=sidewalkSpot(minD,maxD);if(!sp)return;const u=UNITS.police;
  peds.push(Object.assign(mkPed(sp.x,sp.y),{e:sp.e,s:sp.s,side:sp.side,dir:R()<.5?1:-1,cop:true,beat:true,unit:'police',uni:true,car:null,
    hp:u.hp,shirt:u.shirt,gun:BEAT.weapon,cd:COP.react+R()*.6,aim:false,flash:0,det:0,da:0}));}
function fire(held){                                // held — кнопка зажата (автоматический огонь)
  const wp=WEAPONS[player.gun],g=player.weapons[player.gun];
  if(!g||player.cd>0||player.rl>0)return;
  if(g.clip<=0){if(g.ammo>0)startReload();else if(!held){toast(t('toast.out_of_ammo'),'#ccc',1);player.cd=.4;}return;}
  if(CMD.aim)player.a=Math.atan2(CMD.wy-player.y,CMD.wx-player.x);
  else{const tv=autoAim(player.a,wp.range);if(tv!==null)player.a=tv;}
  const cost=Math.min(wp.shells,g.clip);g.clip-=cost;   // двустволка: сразу две гильзы (если одна — веер вдвое меньше)
  const sw=cost<wp.shells?{...wp,pellets:Math.max(1,Math.round(wp.pellets*cost/wp.shells))}:wp;
  const ak=akimboOn(player.gun);player.akHand=ak?(player.akHand?0:1):0;   // по-македонски: стреляют по очереди левая и правая рука
  player.cd=wp.spin?spinStep(wp)+Math.max(player.cd,-.02):wp.rate/(ak?BURG.ak.rate:1);player.flash=.07;shake=Math.max(shake,wp.bfg?9:wp.rocket?7:wp.auto?1.6:wp.pellets>1?4.5:2.5);
  const a=player.a+(R()-.5)*2*wp.spread*(ak?BURG.ak.spread:1);
  const ca=Math.cos(player.a),sa=Math.sin(player.a),mz=(longGun(player.gun)?24:18)*PED_S,sd=(ak&&player.akHand?-1:1)*1.6*PED_S,x0=player.x+ca*mz-sa*sd,y0=player.y+sa*mz+ca*sd;   // дуло: в правой руке (по-македонски — по очереди то в правой, то в левой)
  if(wp.bfg){bfgLaunch(x0,y0,a,ca,sa);if(stars()===0)addWanted(.5);panic(player.x,player.y,wp.noise);if(g.clip===0&&g.ammo>0)startReload();return;}   // BFG: шар вместо пули (bfg.js)
  const rays=wp.plasma||wp.rocket||wp.flame||wp.freeze?[]:pelletRays(sw,x0,y0,a,wp.range,false,player.z||0),once=new Set();   // once — за одну цель звёзды и тревога один раз, сколько бы дробин ни попало
  if(wp.plasma)plasmaLaunch(x0,y0,a);else if(wp.rocket)rocketLaunch(x0,y0,a);else if(wp.flame)flameLaunch(x0,y0,a);else if(wp.freeze)freezeLaunch(x0,y0,a);else volleyFx(player,x0,y0,rays,ca,sa);   // плазмомёт: сгусток вместо пули (plasma.js), тревога и розыск — ниже, как у любого выстрела
  let bandit=false;
  for(const{x,y,hit,a:ra,k,obj}of rays){const dx=Math.cos(ra),dy=Math.sin(ra),first=hit&&hit!=='wall'&&!once.has(hit);if(first)once.add(hit);
    if(hit==='wall'){puff(x,y,'#cfc6b0',4,2.5,.3,2.5);if(obj)shootObject(obj,wp.dmg*k,ra,true);}
    else if(hit&&hit.cyber){cyberHurt(wp.dmg*k,x,y);}   // кибердемон (cyberdemon.js)
    else if(hit&&hit.hmob){hellHurt(hit,wp.dmg*k,x,y,ra);}   // враг ада (hell.js)
    else if(hit&&hit.spec){damageCar(hit,wp.carDmg*k,true,'bullet');puff(x,y,'#ffe08a',5,3,.2,2);if(first){if(hit.police&&(hit.driver==='ai'||hit.copsOut)){addWanted(.4);wantedAtLeast(2);}if(hit.gang)gangAlert(hit.x,hit.y,hit.fac);}}
    else if(hit){if(hit.bandit)bandit=true;hit.hp-=wp.dmg*k;puff(x,y,'#9e1414',6,2.5,.35,3.5);
      if(first){if(!hit.bandit&&!(hit.gang&&hit.angry)){addWanted(hit.cop?.6:.25);if(hit.cop)wantedAtLeast(2);}if(hit.gang)gangAlert(hit.x,hit.y,hit.fac);if(hit.soldier)soldierAlarm(hit);}
      if(hit.hp<=0)killPed(hit,true,dx*2.5,dy*2.5);else if(!hit.cop&&!hit.bandit&&!hit.gang){hit.flee=6;hit.fx=player.x;hit.fy=player.y;}}}
  // стрельба без розыска: при копе рядом — сразу звезда; иначе прохожие звонят в полицию (медленно). Отстреливается от бандитов или в патруле — не в счёт
  if(!bandit&&stars()===0&&!vig&&!peds.some(q=>!q.dead&&(q.bandit||q.gang&&q.angry)&&Math.hypot(q.x-player.x,q.y-player.y)<wp.range*1.2)){
    if(copWitness(player.x,player.y))wantedAtLeast(1);
    else if(peds.some(p=>!p.dead&&Math.hypot(p.x-player.x,p.y-player.y)<wp.noise))addWanted(WIT.shots);}
  panic(player.x,player.y,wp.noise);
  if(g.clip===0&&g.ammo>0)startReload();
}
function updWeapons(){
  player.cd=Math.max(WEAPONS[player.gun].spin?-.02:0,player.cd-dt);player.flash=Math.max(0,player.flash-dt);
  if(player.rl>0){player.rl-=dt;if(player.rl<=0){player.rl=0;const g=player.weapons[player.gun],wp=WEAPONS[player.gun];
    if(g){const n=Math.min(clipMax(player.gun)-g.clip,g.ammo);g.clip+=n;g.ammo-=n;}}}
  for(const tv of tracers)tv.life-=dt;compact(tracers,tv=>tv.life>0);
  if(state!=='play')return;
  const pc=player.car,air=!!(pc&&(pc.alt||0)>0);   // из взлетевшего вертолёта ничего не подобрать, кроме чинилки и звезды (берутся с воздуха)
  for(const it of items){if(Math.hypot(it.x-player.x,it.y-player.y)>(pc?Math.max(22,pc.spec.w*.5):22))continue;
    if(!pc&&!itemMate(it))continue;                     // с платформы метро или моста землю под ногами не подобрать (и наоборот)
    if(air&&it.kind!=='repair'&&it.kind!=='star')continue;
    if(pc&&it.kind!=='star'&&it.kind!=='repair')continue;   // на машине подбираются только звёзды и чинилки
    if(!pc&&it.kind==='repair')continue;                // чинилку берёт только машина
    if(it.kind==='gun'){const had=giveWeapon(it.gun,it.n);
      if(had)addFloat(it.x,it.y,t('toast.ammo_float',{n:it.n}),'#ffd23a');
      else toast(t(isCoarse()?'toast.picked_up_touch':'toast.picked_up_keys',{weapon:WEAPONS[it.gun].label}),'#ffd23a',3.5);
      it.n=0;}
    else if(it.kind==='med'){if(player.hp>=player.maxHp)continue;const v=Math.min(player.maxHp-player.hp,MEDHP);player.hp+=v;addFloat(it.x,it.y,'+'+Math.round(v)+' ❤','#ff5a6a');puff(it.x,it.y,'#ff8a96',10,3,.5,4);it.n=0;}
    else if(it.kind==='armor'){if(player.armor>=player.maxArmor)continue;const v=Math.min(player.maxArmor-player.armor,ARMORPT);player.armor+=v;addFloat(it.x,it.y,t('toast.armor_float',{n:Math.round(v)}),'#8fc4ff');puff(it.x,it.y,'#bcd8ff',10,3,.5,4);it.n=0;}
    else if(it.kind==='repair'){if(pc.hp>=pc.spec.hp&&!pc.flat&&pc.burnT<0)continue;pc.hp=pc.spec.hp;pc.burnT=-1;pc.flat=false;toast(t('toast.repair_pickup'),'#7fb4ff',2);puff(it.x,it.y,'#bcd8ff',14,4,.6,5);it.n=0;}   // чинилка: машина как новая
    else if(it.kind==='star'){if(wanted<=0)continue;wanted=Math.max(0,Math.floor(wanted)-1);calm=0;starCD=LAW.star_pickup_cooldown;bustT=0;toast(wanted<1?t('wanted.lost'):'★'.repeat(stars())+'  '+t('wanted.star_pickup'),'#9fe39f',2.5);puff(it.x,it.y,'#fff3a0',16,4,.6,4);it.n=0;}   // звезда снимает одну звезду розыска
    else{if(HELLK&&!ammoGunOf(it.gun))hellAmmoFix(it);   // в аду коробка под чужой ствол даёт патроны к тому, что в руках
      const ag=ammoGunOf(it.gun);if(ag){player.weapons[ag].ammo+=it.n;addFloat(it.x,it.y,t('toast.ammo_float',{n:it.n}),'#ffd23a');it.n=0;}}}
  items=items.filter(it=>it.n>0);
}
const MEDHP=PICK.medkit.heal,ARMORPT=PICK.armor.armor;                         // сколько даёт аптечка / бронежилет
// сердечко-аптечка: две дуги + острый низ, с бликом и белым крестиком; центр в начале координат, ~22×20 при s=1
function heartPath(g){g.beginPath();g.moveTo(0,9.5);g.bezierCurveTo(-4,6,-11,1.5,-11,-4);g.bezierCurveTo(-11,-8.5,-7.5,-10.5,-5,-10.5);g.bezierCurveTo(-2.5,-10.5,-.8,-9,0,-7);
  g.bezierCurveTo(.8,-9,2.5,-10.5,5,-10.5);g.bezierCurveTo(7.5,-10.5,11,-8.5,11,-4);g.bezierCurveTo(11,1.5,4,6,0,9.5);g.closePath();}
function drawHeartIcon(g,s,beat=0){g.save();g.scale(s*(1+beat),s*(1+beat));
  heartPath(g);const gr=g.createLinearGradient(-8,-10,6,9);gr.addColorStop(0,'#ff6b78');gr.addColorStop(.55,'#e0202f');gr.addColorStop(1,'#8e0d18');
  g.fillStyle=gr;g.fill();g.lineWidth=1.6;g.strokeStyle='#4a050b';g.stroke();
  g.fillStyle='rgba(255,255,255,.55)';g.beginPath();g.ellipse(-5.5,-5.5,2.6,1.6,-.7,0,7);g.fill();   // блик
  g.fillStyle='#fff';g.fillRect(-1.3,-4.5,2.6,8);g.fillRect(-4,-1.8,8,2.6);                        // крестик
  g.restore();}
// бронежилет (вид спереди): плечевые лямки, вырез горловины, проймы, две плиты и подсумки
function drawVestIcon(g,s){g.save();g.scale(s,s);
  g.beginPath();g.moveTo(-7,-11);g.lineTo(-3.5,-11);g.quadraticCurveTo(0,-5,3.5,-11);g.lineTo(7,-11);   // лямки и горловина
  g.quadraticCurveTo(7.5,-5,11,-3);g.lineTo(11,9);g.quadraticCurveTo(11,11,9,11);g.lineTo(-9,11);g.quadraticCurveTo(-11,11,-11,9);g.lineTo(-11,-3);g.quadraticCurveTo(-7.5,-5,-7,-11);g.closePath();   // проймы и корпус
  const gr=g.createLinearGradient(-11,-11,11,11);gr.addColorStop(0,'#5d7088');gr.addColorStop(1,'#26323f');
  g.fillStyle=gr;g.fill();g.lineWidth=1.5;g.strokeStyle='#10161d';g.stroke();
  g.fillStyle='#3a4a5c';rr0(g,-8,-2,7.2,7.5,1.5);rr0(g,.8,-2,7.2,7.5,1.5);                          // плиты
  g.strokeStyle='rgba(255,255,255,.18)';g.lineWidth=1;g.beginPath();g.moveTo(0,-4.5);g.lineTo(0,11);g.stroke();   // застёжка по центру
  g.fillStyle='#1b232c';for(const x of[-8.5,-4,.5,5])g.fillRect(x,6.5,3.5,3.5);                      // подсумки снизу
  g.fillStyle='#c9d3de';g.fillRect(-6,-6.2,3,1.2);g.fillRect(3,-6.2,3,1.2);                            // светоотражающие нашивки
  g.fillStyle='rgba(255,255,255,.22)';g.beginPath();g.moveTo(-10,-2);g.lineTo(-7,-9.5);g.lineTo(-6,-9.5);g.lineTo(-9,-1);g.closePath();g.fill();   // блик
  g.restore();}
function rr0(g,x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath();g.fill();}
// пятиконечная звезда (снимает розыск); центр в начале координат, радиус ~11 при s=1
function drawStarIcon(g,s){g.save();g.scale(s,s);g.beginPath();
  for(let i=0;i<10;i++){const r=i%2?4.6:11,a=-Math.PI/2+i*Math.PI/5;g.lineTo(Math.cos(a)*r,Math.sin(a)*r);}g.closePath();
  const gr=g.createLinearGradient(-8,-11,7,10);gr.addColorStop(0,'#fff6a8');gr.addColorStop(.5,'#ffd23a');gr.addColorStop(1,'#c98a00');
  g.fillStyle=gr;g.fill();g.lineWidth=1.5;g.strokeStyle='#5a3c00';g.stroke();
  g.fillStyle='rgba(255,255,255,.6)';g.beginPath();g.ellipse(-2.5,-4,2.2,1.2,-.6,0,7);g.fill();   // блик
  g.restore();}
// гаечный ключ (чинилка) по диагонали; центр в начале координат
function drawWrenchIcon(g,s){g.save();g.scale(s,s);g.rotate(-.7);
  g.fillStyle='#c9d3de';g.strokeStyle='#27323d';g.lineWidth=1.5;
  g.beginPath();g.rect(-2.2,-4,4.4,15);g.fill();g.stroke();
  g.beginPath();g.arc(0,-8,6,0,7);g.fill();g.stroke();
  g.fillStyle='#8e9094';g.fillRect(-2.2,-15,4.4,8);g.strokeRect(-2.2,-15,4.4,8);   // зев ключа
  g.fillStyle='rgba(255,255,255,.55)';g.fillRect(-1.2,-2,1.2,11);
  g.restore();}
// значок пистолета стволом вправо, в начале координат
function drawPistolIcon(g,s,col){g.save();g.scale(s,s);g.fillStyle=col||'#26262b';g.fillRect(-7,-3,15,4.5);g.fillRect(-7,0,5,7);g.fillStyle='rgba(255,255,255,.25)';g.fillRect(-6,-3,13,1.2);g.restore();}
// значок автомата стволом вправо: приклад, коробка, рожок, рукоять, ствол; ~28×12 при s=1
function drawRifleIcon(g,s,col){g.save();g.scale(s,s);g.fillStyle=col||'#26262b';
  g.beginPath();g.moveTo(-14,-3);g.lineTo(-7,-2.5);g.lineTo(-7,1.5);g.lineTo(-14,3.5);g.closePath();g.fill();
  g.fillRect(-7,-3,15,4.5);g.fillRect(8,-2,6,2.2);g.fillRect(12,-3.5,1.5,1.5);g.fillRect(-5,1,2.6,4.5);
  g.beginPath();g.moveTo(0,1.5);g.lineTo(3.5,1.5);g.quadraticCurveTo(4,5,6,7.5);g.lineTo(3,8.5);g.quadraticCurveTo(.8,5.5,0,1.5);g.closePath();g.fill();
  g.fillStyle=col?'rgba(0,0,0,.25)':'#6b4a2a';g.fillRect(5,-2.6,5,3.6);
  g.fillStyle='rgba(255,255,255,.25)';g.fillRect(-6,-3,13,1.2);g.restore();}
function drawGunIcon(g,id,s,col){if(id==='bfg')drawBfgIcon(g,s,col);else if(id==='bazooka')drawBazookaIcon(g,s,col);else if(id==='flamethrower')drawFlameIcon(g,s,col);else if(id==='chaingun')drawChaingunIcon(g,s,col);else if(id==='freezer')drawFreezerIcon(g,s,col);else if(id==='plasma')drawPlasmaIcon(g,s,col);else if(id==='rifle')drawRifleIcon(g,s,col);else if(id==='shotgun')drawShotgunIcon(g,s,col);else if(id==='sshotgun')drawSshotgunIcon(g,s,col);else if(id==='hamon')drawPigIcon(g,s,col);else drawPistolIcon(g,s,col);}

// ---------- РОЗЫСК ----------
// каждый шаг update(): вызов нарядов по числу звёзд, блокпосты, пешие копы выходят из машин, звёзды гаснут, когда игрока не видно,
// задержание (пешком у копа или в машине, которую тянут за дверь)
function updPolice(){
  if(CUT.on){bustT=0;return;}   // кат-сцена: розыск «замирает» — ни задержания, ни вытаскивания из машины, ни новых нарядов
  if(state==='play'){
    copT-=dt;roadKills=Math.max(0,roadKills-dt/RK.forget_s);
    HOSTILES=peds.filter(q=>!q.dead&&(q.gang||q.bandit)&&time-(q.shotAt??-1e9)<CVG.hostile);
    if(cyberLive())HOSTILES.push(cyber);              // кибердемон — враг силовиков номер один (cyberdemon.js)
    const cops=cars.filter(c=>c.police&&!c.dead&&c.driver==='ai');
    const foot=peds.filter(p=>p.cop&&!p.dead),footCars=new Set(foot.map(p=>p.car));   // машина, чьи копы ушли пешком, — тоже в деле
    const need=LAW.cars_by_stars[stars()];
    if(copT<=0&&cops.length+cars.filter(c=>!c.dead&&c.driver!=='ai'&&!c.rb&&footCars.has(c)).length<need){const c=spawnCar(650,1150,true);if(c){c.called=true;if(c.spec.cannon)toast(t('toast.tank_coming'),'#ff6b6b',2.4);}copT=1.2;}   // called — наряд по вызову, не патруль из трафика
    updRoadblocks();
    const pv=player.car?Math.hypot(player.car.vx,player.car.vy):0;copChaseT=pv>BOARD.dragV?copChaseT+dt:0;   // игрок едет — копы снаружи бегут к машинам (cops.js)
    for(const c of cops)if(c.redeploy>0)c.redeploy-=dt;
    if(HOSTILES.length)for(const c of cops){if(c.redeploy>0||c.frozen>0)continue;const k=crewOf(c);   // бандиты стреляют рядом — экипаж выходит разобраться
      if(k>0&&Math.abs(fwdOf(c))<3.5&&HOSTILES.some(q=>Math.hypot(q.x-c.x,q.y-c.y)-(q.r||0)<CVG.car*(q.cyber?3:1)&&rayClear(c.x,c.y,q.x,q.y)))deployCops(c,k);}
    if(stars()>=1){let n=foot.filter(p=>!p.rb&&!p.soldier&&!p.beat).length;const cap=LAW.foot_cap_by_stars[stars()];   // выходят, если игрок пешком в досягаемости или его машина стоит рядом; столкновения мало
      for(const c of cops){if(n>=cap)break;if(c.redeploy>0||c.copsOut||c.frozen>0)continue;const d=Math.hypot(c.x-player.x,c.y-player.y),k=crewOf(c);
        const reach=player.car?pv<=BOARD.dragV&&!heliAir(player.car)&&d<200&&Math.abs(fwdOf(c))<2.2:d<COP.range&&Math.abs(fwdOf(c))<3.5;
        if(k>0&&reach&&rayClear(c.x,c.y,player.x,player.y)){deployCops(c,k);n+=k;}}}
    if(stars()>0){
      const seen=cops.some(c=>Math.hypot(c.x-player.x,c.y-player.y)<SEEN_D)||foot.some(p=>Math.hypot(p.x-player.x,p.y-player.y)<SEEN_D);
      if(seen)calm=0;else{calm+=dt;if(calm>LAW.lose_star_after_s[stars()]){wanted=Math.max(0,Math.floor(wanted)-1);calm=0;toast(t(wanted<1?'wanted.lost':'wanted.losing'),'#9fe39f',2);}}
      // задержание (и полоска) — только когда игрок пешком, без оружия (кулаки), 1–2 звезды и коп рядом (пеший или в машине).
      // В машине полоски нет: копы выкидывают из неё (dragStep ниже), и дальше арест — пешим
      const dP=o=>sameLevel(o,player)?Math.hypot(o.x-player.x,o.y-player.y):1e9;   // задерживают только на том же уровне (world/levels.js)
      const near=!player.car&&stars()<=2&&player.gun==='fist'&&(foot.some(p=>!(p.frozen>0)&&dP(p)<26)||cops.some(c=>!(c.frozen>0)&&dP(c)<62&&Math.abs(fwdOf(c))<2.6));
      if(near&&!METRO_P)bustT+=dt;else bustT=0;     // в метро не задержать
      if(bustT>1.4){state='busted';stateT=3;bustT=0;}
      // игрок в еле едущей машине: коп у двери выкидывает его, как любой другой (player.js, dragStep) — дальше он пешком, и его берут как обычно
      const pcD=player.car&&hasDoor(player.car)&&!heliAir(player.car)?player.car:null;
      const g=pcD&&!METRO_P&&canDrag(pcD)&&foot.find(p=>{if(p.frozen>0||p.grabC!==pcD||!sameLevel(p,player))return false;const d=doorPt(pcD,p.grabS,BOARD.stand);return Math.hypot(p.x-d[0],p.y-d[1])<BOARD.grab*1.5;});
      for(const p of foot)if(p!==g)p.tug=0;
      if(g&&dragStep(g,pcD,g.grabS))throwOut(g.grabS);
    }else{calm=0;bustT=0;}
  }
}
