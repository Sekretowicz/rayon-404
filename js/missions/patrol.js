// «Район 404» — полицейский патруль (Tab).
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ПАТРУЛЬ (vigilante) ----------
// в полицейской машине или вертолёте Tab / кнопка ПАТРУЛЬ: бандиты удирают на тачке. Тарань — когда машина побита или зажата, они выскакивают
// и отстреливаются; можно и взорвать тачку вместе с ними. Уровень L — L бандитов (по 3 на машину), награда 25·L·(L+1):
// 50, 150, 300, 500, 750… — прирост за уровень растёт на 50. Провал — только если вышло время.
let vig=null,vigHinted=null;
const vigReward=levelReward;
const isPatrolCar=c=>!!(c&&(c.police||c.spec.heli)&&!c.dead&&c.burnT<0);   // патрулировать можно на полицейской машине и на вертолёте
const nBand=n=>t('patrol.bandits',{n});
function vigLevel(L){
  const nCars=Math.min(VIG.maxCars,Math.ceil(L/VIG.crew)),list=[];
  for(let i=0;i<nCars;i++){
    const want=Math.floor(L/nCars)+(i<L%nCars?1:0),fits=VIG.vehicles.filter(v=>SPECS[v].seats>=want),type=pickOne(fits.length?fits:VIG.vehicles);   // машина, куда все влезут
    const c=spawnCar(500,900,false,type)||spawnCar(350,1500,false,type);if(!c)continue;
    Object.assign(c,{bandit:true,pax:[],crew:Math.min(want,c.spec.seats),routeOk:false});c.vx*=1.8;c.vy*=1.8;list.push(c);
  }
  if(!list.length){vig.retry=1;return;}
  const total=list.reduce((s,c)=>s+c.crew,0);
  Object.assign(vig,{cars:list,left:total,t:0,T:Math.min(300,90+20*L),retry:0});
  toast(list.length>1?t('patrol.level_start_cars',{level:L,bandits:nBand(total),cars:t('patrol.cars',{n:list.length})}):t('patrol.level_start',{level:L,bandits:nBand(total)}),'#ff8a8a',3);
}
function vigBail(b){                                 // бандиты (патруль) или банда выскакивают из машины
  const ca=Math.cos(b.a),sa=Math.sin(b.a),n=b.crew,spots=[[-sa,ca,b.spec.h/2],[sa,-ca,b.spec.h/2],[-ca,-sa,b.spec.w/2],[ca,sa,b.spec.w/2]],gang=b.gang,fac=b.fac||'skull';
  b.crew=0;b.bandit=false;b.gang=false;b.hostile=false;b.gm=null;b.driver=null;b.vx*=.4;b.vy*=.4;b.routeOk=false;
  for(let i=0;i<n;i++){let x=b.x,y=b.y;
    for(let j=0;j<4;j++){const s=spots[(i+j)%4],r=s[2]+10+(i>>2)*12,qx=b.x+s[0]*r,qy=b.y+s[1]*r;if(!solidCircle(qx,qy,7)){x=qx;y=qy;break;}}
    const p=gang?mkGang(x,y,true,fac):Object.assign(mkPed(x,y),{bandit:true,gun:banditGun(vig?vig.L:1),hp:VIG.hp,cd:VIG.react+R()*.9,aim:false,flash:0,det:0,da:0});
    p.a=Math.atan2(player.y-y,player.x-x);peds.push(p);}
  if(gang)toast(t('gang_bail.'+fac),FAC[fac].col,1.8);
  else if(vig)toast(t('patrol.bandits_bail'),'#ff8a3a',1.8);
}
function updBandit(p,k){                             // пеший бандит: идёт на игрока и стреляет, близко не лезет
  p.flash=Math.max(0,p.flash-dt);p.cd-=dt;p.up=p.z>0||onFootBridge(p.x,p.y);
  if(state!=='play'){p.aim=false;return;}
  const tx=player.car?player.car.x:player.x,ty=player.car?player.car.y:player.y,d=Math.hypot(tx-p.x,ty-p.y);
  if(retreatStep(p,k,VIG,'bandit',tx,ty,d))return;   // перебили своих — может отступить (gangs.js)
  if(d<VIG.range&&levelMate(p)&&rayClear(p.x,p.y,tx,ty)){
    if(!p.aim){p.aim=true;p.cd=Math.max(p.cd,VIG.react*.6);}
    p.a=Math.atan2(ty-p.y,tx-p.x);
    if(d>VIG.range*.7)copStep(p,tx,ty,.9,k);else if(d<70)copStep(p,2*p.x-tx,2*p.y-ty,1.2,k);
    if(p.cd<=0)npcShoot(p,tx,ty,VIG,'bandit',.6);
  }else{p.aim=false;copStep(p,tx,ty,VIG.speed,k);}
}
