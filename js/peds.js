// «Район 404» — пешеходы.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ЛЮДИ ----------
// how='car' — сбит машиной: звезда, только если видел силовик или игрок давит часто (roadKill в cops.js)
function killPed(p,byPlayer,vx,vy,how){
  if(p.dead)return;p.dead=true;p.vx=vx;p.vy=vy;p.dt=0;leaveChat(p);p.fight=0;p.gest=0;
  if(p.frozen>0)shatterPed(p);else decals.push({k:0,x:p.x+vx*3,y:p.y+vy*3,r:9+R()*6});   // замороженный разлетается льдом, без крови (freeze.js)
  if(R()<.75)cash.push({x:p.x,y:p.y,v:5+(R()*36|0),t:0});
  if(byPlayer&&!p.bandit&&!(p.gang&&p.angry)){if(how==='car'&&!p.cop)roadKill(p);else addWanted(p.cop?1.6:1,p.cop);}   // за бандитов (и за напавших «Черепов») звёзд не дают
  const gun=isGun(p.gun)?p.gun:'pistol';                                   // у силовика — drop_ammo, у бандита — drop_ammo_criminal (weapons.json)
  if(p.bandit||p.gang){p.aim=false;items.push({x:p.x+vx*2,y:p.y+vy*2,z:p.z||0,kind:'gun',gun,n:WEAPONS[gun].dropCrim});}
  if(p.gang&&byPlayer)gangAlert(p.x,p.y,p.fac);
  if(byPlayer&&(p.gang||p.bandit))moraleLoss(p);                        // свои видят, как их кладут, — могут отступить (gangs.js)
  if(p.soldier&&byPlayer)soldierAlarm(p);                                  // убили солдата — поднимается вся часть рядом
  if(p.cop){p.cop=false;p.aim=false;items.push({x:p.x+vx*2,y:p.y+vy*2,z:p.z||0,kind:'gun',gun,n:WEAPONS[gun].drop});}   // у копа выпадает ствол
  if(byPlayer&&taxi&&taxi.stage==='ride'&&player.car===taxi.car){taxi.comfort-=40;toast(t('taxi.passenger_angry'),'#ffb27a',2);}
  if(p.patient||p.ffVictim)shiftVictimDied(p);
  panic(p.x,p.y,240);
}
// keepFight — не трогать тех, кто дерётся с игроком на кулаках (паника от удара кулаком; выстрел драку прекращает)
function panic(x,y,r,keepFight){
  if((player.z||0)>.5)for(const o of metroNpcNear(x,y,r,player.z)){const p=metroNpcPed(o);if(p){p.flee=4+R()*3;p.fx=x;p.fy=y;}}   // стрельба на платформе — пассажиры разбегаются
  for(const q of peds)if(!q.dead&&!q.cop&&!q.gang&&!(keepFight&&q.fight>0)&&Math.hypot(q.x-x,q.y-y)<r){q.flee=4+R()*3;q.fx=x;q.fy=y;q.fight=0;}}
function initPedRoute(p){const q=pedNearest(p.x,p.y);if(!q)return;const e=PEDGES[q.e];p.e=q.e;p.s=clamp(q.s,e.ta,e.len-e.tb);p.side=((p.x-q.x)*-q.ty+(p.y-q.y)*q.tx)>=0?1:-1;p.dir=R()<.5?1:-1;}
function pedNext(p){
  const e=PEDGES[p.e],nid=p.dir>0?e.b:e.a,n=PNODES[nid],lat=p.side*p.dir;   // lat: +1 — тротуар справа по ходу
  const opts=n.edges.filter(id=>id!==p.e),id=opts.length&&R()>.06?opts[R()*opts.length|0]:p.e;
  const f=PEDGES[id],d=id===p.e?-p.dir:(f.a===nid?1:-1);
  let nl=id===p.e?-lat:lat;if(n.edges.length>=3&&R()<.2)nl=-nl;           // иногда переходит улицу
  p.e=id;p.dir=d;p.side=nl*d;p.s=d>0?f.ta:f.len-f.tb;
}
function updPed(p,k){
  if(p.dead){p.x+=p.vx*k;p.y+=p.vy*k;p.vx*=Math.pow(.88,k);p.vy*=Math.pow(.88,k);p.dt+=dt;return;}
  if(p.frozen>0&&frozenPed(p))return;              // ледяная статуя (freeze.js): стоит, пока не оттает; задели — разбился
  if(p.chill>0)k*=1-.8*p.chill;                     // озяб, но ещё не замёрз — еле шевелится
  if(p.raider){updRaider(p,k);return;}            // стрелок сюжетной засады (missions/escort.js)
  if(p.ally){updAlly(p,k);return;}                  // свой в бою (там же)
  if(p.actor){storyActor(p,k);return;}            // актёр кат-сцены: стоит, смотрит, жестикулирует, ходит по шагу act (story.js)
  if(p.aitest){p.x+=p.vx*k;p.y+=p.vy*k;return;}     // пешеход полигона ИИ идёт по прямой, куда ведёт сценарий (aitest.js)
  if(p.lie){tumbleTick(p,k,4.5);return;}           // выкинули из машины (player.js, ejectDriver): кувырок по асфальту, лежит, потом встаёт
  if(p.scene&&sceneActor(p,k))return;               // участник сцены за окном метро: воюет с другой стороной (metroscenes.js)
  if(p.reclaim){updReclaim(p,k);return;}            // хозяин с характером возвращается за машиной
  if(p.fare){p.up=false;return;}
  if(p.patient){updPatient(p,k);return;}
  if(p.cop){updCop(p,k);return;}
  if(p.bandit){updBandit(p,k);return;}
  if(p.chat&&(p.flee>0||p.fight>0||p.angry||p.cop||p.bandit||p.burn>0))leaveChat(p);
  if(p.gang&&p.angry){updGang(p,k);return;}
  if(p.fight>0){updBrawler(p,k);return;}
  if(p.flee>0){
    p.flee-=dt;let ax=p.x-p.fx,ay=p.y-p.fy;const l=Math.hypot(ax,ay)||1;ax/=l;ay/=l;
    p.a=Math.atan2(ay,ax);const ox=p.x,oy=p.y;moveCircle(p,ax*2.1*FOOT*k,ay*2.1*FOOT*k,4.5);
    if(Math.abs(p.x-ox)+Math.abs(p.y-oy)<.5){p.fx=p.x+(R()-.5)*200;p.fy=p.y+(R()-.5)*200;}
    p.step+=dt*14*FOOT;p.up=p.z>0||onFootBridge(p.x,p.y);if(p.flee<=0)p.e=-1;return;
  }
  if(p.metroGo&&!p.chat&&metroPedGo(p,k))return;   // идёт в метро (metro.js)
  if(p.metroCop||p.metroIdle&&p.lv){p.gest=0;return;}   // metroIdle — бывший пассажир метро успокоился на платформе: стоит                    // коп метро после отбоя — стоит, пока не исчезнет из виду (metro.js)
  if(p.chat){updChatter(p,k);return;}
  p.gest=0;tryChat(p);
  walkRoute(p,k);
}
// прогулка по пешеходному графу (прохожие и пешие патрульные копы)
function walkRoute(p,k){
  if(p.e<0){initPedRoute(p);if(p.e<0)return;}
  const e=PEDGES[p.e],q=pointAt(e,p.s),o=p.side*pedOff(e),tx=q[0]-q[3]*o,ty=q[1]+q[2]*o;
  const dx=tx-p.x,dy=ty-p.y,d=Math.hypot(dx,dy);
  if(d<8){p.s+=p.dir*10;if(p.dir>0?p.s>=e.len-e.tb:p.s<=e.ta)pedNext(p);}
  if(d>.5){const sp=Math.min(.7*FOOT*k,d),ox=p.x,oy=p.y;moveCircle(p,dx/d*sp,dy/d*sp,4.5);p.a=Math.atan2(dy,dx);
    if(Math.abs(p.x-ox)+Math.abs(p.y-oy)<.05*k){p.stk+=dt;if(p.stk>1.5){p.stk=0;p.flee=.6;p.fx=p.x+(R()-.5)*50;p.fy=p.y+(R()-.5)*50;}}else p.stk=0;}
  p.step+=dt*7*FOOT;p.up=p.z>0||onFootBridge(p.x,p.y);
}
// столкновения людей между собой (peds.json › body): прохожие, копы, бандиты и игрок пешком расталкиваются,
// а не проходят насквозь. Поиск соседей — сетка по клеткам в два радиуса; сдвиг — moveCircle, чтобы не загнать в стену.
// Лежачих (мёртвые, пострадавшие для скорой) и сидящих в такси не трогаем; разные высоты (настил, мостик) не сталкиваются
function bumpPeds(){
  const D=BODY.r*2,G=new Map(),key=(gx,gy)=>(gx+32768)*65536+gy+32768;
  const L=[];for(const p of peds)if(!p.dead&&!p.fare&&!p.patient&&!p.boarded)L.push(p);
  if(!player.car&&!METRO_P&&!JACK&&state==='play')L.push(player);   // садится в машину — его ведёт анимация (player.js)
  L.forEach((o,i)=>{const k=key(Math.floor(o.x/D),Math.floor(o.y/D));let c=G.get(k);if(!c)G.set(k,c=[]);c.push(i);});
  L.forEach((a,i)=>{const gx=Math.floor(a.x/D),gy=Math.floor(a.y/D);
    for(let ix=-1;ix<=1;ix++)for(let iy=-1;iy<=1;iy++)for(const j of G.get(key(gx+ix,gy+iy))||[]){
      if(j<=i)continue;const b=L[j];                // каждую пару — один раз; игрок последний, он всегда b
      if(!!a.up!==!!b.up||Math.abs((a.z||0)-(b.z||0))>.8)continue;
      let dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);if(d>=D)continue;
      if(d<1e-3){const q=R()*2*PI;dx=Math.cos(q);dy=Math.sin(q);d=1;}
      const o=D-d,ux=dx/d,uy=dy/d,sb=b===player?BODY.player:.5,sa=1-sb;   // игрок тяжелее: его сдвигает меньше
      moveCircle(a,-ux*o*sa,-uy*o*sa,4.5);moveCircle(b,ux*o*sb,uy*o*sb,b===player?5:4.5,b===player&&player.swim);}});
  if(L[L.length-1]===player&&(player.z||0)>.5)for(const o of metroNpcNear(player.x,player.y,D,player.z)){   // пассажиры метро идут своим путём — игрок в них упирается
    let dx=player.x-o.x,dy=player.y-o.y,d=Math.hypot(dx,dy)||1;moveCircle(player,dx/d*(D-d),dy/d*(D-d),5);}
}
// src — кто попал (стрелок): камера в режиме мыши ненадолго отдаляется, чтобы его показать;
// quiet — урон «изнутри» (край мира, edge.js): мимо бронежилета и без красной вспышки
function hurtPlayer(d,src,quiet){
  if(state!=='play'||METRO_P)return;               // в поезде метро не достать
  if(src){player.hitBy=src;player.hitT=time;}
  if(DEV.god)return;if(!quiet)hurtFlash=.35;
  if(player.armor>0&&d<999&&!quiet){const a=Math.min(player.armor,d*.8);player.armor-=a;d-=a;}   // бронежилет принимает 80% урона, пока не порвётся (взрыв в машине — не спасает)
  player.hp-=d;
  if(player.hp<=0){player.hp=0;state='dead';stateT=3.2;shake=10;}
}
// удар кулаком: человек, иначе машина (вмятина, урон fist.car_damage), иначе объект карты (fist.object_damage, как пуля); мимо — «вжух»
// подгонка удара: ближайший противник в радиусе fist.assist_radius — в любую сторону (отбиться от копа за спиной),
// прочие люди — только в конусе ±assist_cone_deg перед игроком; угол на цель или null
const punchFoe=p=>p.cop||p.bandit||p.gang&&p.angry||p.fight>0;                   // у солдата в бою fight=true
function punchAim(){
  const F=WEAPONS[player.gun]&&WEAPONS[player.gun].melee?WEAPONS[player.gun]:WEAPONS.fist;let best=null,bs=1e18;
  if(HELLK)for(const m of HELLK.mobs){if(m.dead)continue;const dx=m.x-player.x,dy=m.y-player.y,d=Math.hypot(dx,dy)-m.r;if(d>F.assistR||d<-m.r)continue;const a=Math.atan2(dy,dx),s=d*(1+Math.abs(angDiff(a,player.a)))*.5;if(s<bs){bs=s;best=a;}}   // враги ада (hell.js)
  for(const p of peds){if(p.dead||p.fare||!levelMate(p))continue;
    const dx=p.x-player.x,dy=p.y-player.y,d=Math.hypot(dx,dy);if(d>F.assistR||d<1)continue;
    const a=Math.atan2(dy,dx),da=Math.abs(angDiff(a,player.a)),foe=punchFoe(p);
    if(!foe&&da>F.assistCone)continue;
    const s=d*(1+da)*(foe?.5:1);if(s<bs){bs=s;best=a;}}
  return best;
}
function punch(){
  const MW2=WEAPONS[player.gun],mel=!!MW2&&MW2.melee&&player.gun!=='fist';   // mel — свиная нога: удар с паузой
  if(mel){if(player.cd>0)return;player.cd=.55;}
  player.punch=.22;player.hand^=1;player.guard=1.5;   // guard — стойка с кулаками у лица после удара (рисуется как у дерущихся педов)
  for(const o of metroNpcNear(player.x,player.y,40,player.z||0))metroNpcPed(o);   // пассажиры метро рядом — обычные люди (metro.js): по ним можно попасть
  {const a=punchAim();if(a!=null)player.a=a;}
  const F=mel?MW2:WEAPONS.fist,ca=Math.cos(player.a),sa=Math.sin(player.a),fx=player.x+ca*12,fy=player.y+sa*12;
  if(HELLK){for(const m of HELLK.mobs)if(!m.dead&&Math.hypot(m.x-fx,m.y-fy)<m.r+14){hellHurt(m,F.dmg*(m===HELLK.boss?F.bossMul||1:1),m.x,m.y,player.a);sfxPunch('body');shake=Math.max(shake,mel?5:1);return;}}   // враг ада (hell.js)
  for(const p of peds)if(!p.dead&&levelMate(p)&&Math.hypot(p.x-fx,p.y-fy)<20){
    p.hp-=F.dmg;const vx=ca*3,vy=sa*3;
    moveCircle(p,vx*4,vy*4,4.5);addWanted(.25);if(p.cop&&!p.soldier)wantedAtLeast(1);sfxPunch('body');
    if(p.cop)bustT=0;                                  // отбился от копа — задержание начинается заново
    if(p.hp<=0)killPed(p,true,vx,vy);else if(p.gang)gangAlert(p.x,p.y,p.fac);else if(p.soldier){wantedAtLeast(1);soldierAlarm(p);}else if(!p.cop&&!p.bandit)civHit(p);
    return;
  }
  for(const c of cars){if(heliAir(c)||c.sink||lvTop(player))continue;   // машины — только на земле: с платформы или моста их не ударить
    const cc=Math.cos(c.a),cs=Math.sin(c.a),lx=(fx-c.x)*cc+(fy-c.y)*cs,ly=-(fx-c.x)*cs+(fy-c.y)*cc;
    if(Math.abs(lx)>=c.spec.w/2+6||Math.abs(ly)>=c.spec.h/2+6)continue;
    damageCar(c,F.carDmg,true,'melee');sfxPunch('car');puff(fx,fy,'#cfd6dc',3,1.5,.2,2);
    if(c.police&&(c.driver==='ai'||c.copsOut))wantedAtLeast(1);if(c.gang)gangAlert(c.x,c.y,c.fac);
    return;
  }
  {let hit=null;const m=OBJ_MAXR+8;                // объекты карты и стволы деревьев (objects.js › objsIn)
    objsIn(fx-m,fy-m,fx+m,fy+m,o=>{if(objSolid(o)&&objHitPt(o,fx,fy,6)){hit=o;return false;}});
    if(hit){sfxPunch('obj');puff(fx,fy,hit.def.tree?TREEDEF.debris[TREEDEF.debris.length-1]:'#bdb6a8',3,1.5,.2,2);if(!hit.broken)shootObject(hit,F.objDmg,player.a,true);return;}}
  sfxSwing();
}

// ---------- НРАВ: сдача кулаком (peds.json › temper) ----------
// у каждого прохожего своя смелость p.brave (0…1, не меняется): смелее доли fight_back_chance — даёт сдачи, остальные разбегаются.
// со стволом в руках у игрока смелых меньше (fight_back_armed); достал ствол посреди драки — несмелый драчун убегает
const playerArmed=()=>player.gun!=='fist';
const boldVs=p=>p.brave<(playerArmed()?TEMPER.fightArmed:TEMPER.fight);
function startBrawl(p){if(!(p.fight>0))p.cd=.3+R()*.35;p.fight=TEMPER.time;p.flee=0;}
function scare(p){p.fight=0;p.punch=0;p.flee=5+R()*2;p.fx=player.x;p.fy=player.y;}
function civHit(p){                                  // игрок ударил прохожего кулаком
  const ch=p.chat;leaveChat(p);panic(p.x,p.y,140,true);
  if(boldVs(p)&&!player.car&&p.hp>PEDS.health*TEMPER.fleeHp)startBrawl(p);else scare(p);
  if(ch)for(const q of ch.m)if(q!==p&&!q.dead&&!q.gang&&!(q.fight>0)&&(playerArmed()?boldVs(q):R()<TEMPER.join))startBrawl(q);   // собеседник вступается
}
// хозяин угнанной машины (player.js, ejectDriver) бежит к двери водителя и, пока машина стоит, тянет игрока наружу;
// вытащил — драка. Игрок вышел сам — сразу драка; уехал далеко — плюнул и идёт по своим делам
function updReclaim(p,k){
  const c=p.reclaim;p.up=p.z>0||onFootBridge(p.x,p.y);
  if(state!=='play'||c.dead||!cars.includes(c)){p.reclaim=null;p.e=-1;return;}
  if(player.car!==c){p.reclaim=null;p.tug=0;if(!player.car&&Math.hypot(player.x-p.x,player.y-p.y)<TEMPER.giveUp)startBrawl(p);else p.e=-1;return;}
  if(Math.hypot(c.x-p.x,c.y-p.y)>TEMPER.giveUp){p.reclaim=null;p.e=-1;return;}
  if(!runToDoor(p,c,TEMPER.speed,k)||Math.hypot(c.vx,c.vy)>1.2){p.tug=0;return;}
  const s=grabSide(p,c);p.tug=(p.tug||0)+dt;c.doorS=s;c.door=Math.max(c.door||0,Math.min(1,p.tug/BOARD.open));p.gest=1;
  if(p.tug>=(c.police||c.gang?BOARD.open:TEMPER.reclaimPull)){   // коп и бандит выкидывают сразу, гражданский тянет дольше
    throwOut(s);p.reclaim=null;p.tug=0;
    if(c.police){state='busted';stateT=3;bustT=0;toast(t('toast.cop_threw_out'),'#6fa8ff',2.5);return;}   // коп выкинул — сразу арест
    startBrawl(p);toast(t(c.gang?'toast.gang_threw_out':'toast.owner_back'),'#ff8a3a',2);}
}
function updBrawler(p,k){                            // дерётся с игроком: подходит вплотную и бьёт кулаком
  const T=TEMPER;p.fight-=dt;p.cd-=dt;p.punch=Math.max(0,p.punch-dt);p.up=p.z>0||onFootBridge(p.x,p.y);
  const d=Math.hypot(player.x-p.x,player.y-p.y),scared=p.hp<PEDS.health*T.fleeHp||!boldVs(p)&&playerArmed();
  if(scared&&state==='play'){scare(p);return;}
  if(state!=='play'||player.car||METRO_P||d>T.giveUp||p.fight<=0){p.fight=0;p.punch=0;p.e=-1;return;}   // отстал или остыл — идёт дальше по своим делам
  if(d>T.reach*.75){p.aim=false;copStep(p,player.x,player.y,T.speed,k);}
  p.a=Math.atan2(player.y-p.y,player.x-p.x);
  if(d<T.reach&&p.cd<=0&&levelMate(p)){p.punch=.22;p.hand^=1;p.cd=T.rate*(.8+R()*.4);hurtPlayer(T.dmg,p);sfxPunch('body');
    if(!DEV.god)moveCircle(player,Math.cos(p.a)*3,Math.sin(p.a)*3,5,true);}
}
// ---------- РАЗГОВОРЫ (peds.json › talk) ----------
// ch — общий на всех собеседников: m — люди, sp — кто сейчас говорит, turn — до смены говорящего, end — до конца (Infinity у кучки банды),
// cx,cy — центр, near — игрок пешком рядом, seen — сколько секунд он там стоит, warn — банда уже огрызнулась. Тикает один раз за кадр (last)
const canChat=p=>!p.dead&&!p.chat&&!p.cop&&!p.bandit&&!p.fare&&!p.patient&&!p.ffVictim&&!(p.flee>0)&&!(p.fight>0)&&!p.angry&&!(p.burn>0)&&!(p.z>0);
function startChat(list,end){
  let cx=0,cy=0;for(const q of list){cx+=q.x;cy+=q.y;}cx/=list.length;cy/=list.length;
  const n=list.length,r=n>2?9.5:7,ang=q=>Math.atan2(q.y-cy,q.x-cx)||R()*7;
  const ch={m:list.slice().sort((a,b)=>ang(a)-ang(b)),sp:R()*n|0,turn:TALK.turn0+R()*(TALK.turn1-TALK.turn0),end,cx,cy,near:false,seen:0,warn:0,last:-1,
    fac:list[0].gang?list[0].fac||'skull':null};
  const a0=ang(ch.m[0]);
  ch.m.forEach((q,i)=>{const a=a0+i*2*PI/n,x=cx+Math.cos(a)*r,y=cy+Math.sin(a)*r;   // встают в кружок, каждый на свою сторону
    q.chat=ch;q.spot=solidCircle(x,y,5)?null:{x,y};q.spotT=2;});
  return ch;
}
function leaveChat(p){const ch=p.chat;if(!ch)return;
  p.chat=null;p.spot=null;p.speak=false;p.talkCd=TALK.cd*(.6+R()*.8);
  ch.m=ch.m.filter(q=>q!==p);if(ch.m.length<2)for(const q of ch.m.slice())leaveChat(q);}
function tryChat(p){                                 // раз в секунду: рядом свободный прохожий (или свой из той же банды) — с шансом заговорят
  p.talkCd-=dt;if(p.talkCd>0)return;p.talkCd=1;
  if(!canChat(p)||R()>=TALK.chance)return;
  for(const q of peds)if(q!==p&&canChat(q)&&!!q.gang===!!p.gang&&q.fac===p.fac&&q.talkCd<=1&&Math.hypot(q.x-p.x,q.y-p.y)<TALK.r){
    startChat([p,q],TALK.dur0+R()*(TALK.dur1-TALK.dur0));return;}
}
function tickChat(ch){
  ch.last=time;ch.m=ch.m.filter(q=>q.chat===ch&&!q.dead&&peds.includes(q));
  if(ch.m.length<2){for(const q of ch.m.slice())leaveChat(q);return;}
  const n=ch.m.length;ch.sp%=n;
  const G=ch.fac?FAC[ch.fac].group:null,nr=G?G.hassle:TALK.notice;
  ch.near=state==='play'&&!player.car&&!METRO_P&&Math.hypot(player.x-ch.cx,player.y-ch.cy)<nr;
  ch.seen=ch.near?ch.seen+dt:Math.max(0,ch.seen-dt*.5);
  if(G){                                             // банда: подошёл и стоишь — сначала огрызаются, потом нападают
    if(ch.seen>G.hassleT&&!ch.warn){ch.warn=1;addFloat(ch.cx,ch.cy-16,pickOne(t.list('peds.hassle')),FAC[ch.fac].col,7,2.4);}
    if(ch.seen>G.hassleT*2){addFloat(ch.cx,ch.cy-16,pickOne(t.list('peds.attack')),'#ff6b6b',7,2.4);gangAlert(ch.cx,ch.cy,ch.fac);return;}
    if(!ch.near&&ch.seen<=0)ch.warn=0;
  }else if(ch.seen>TALK.noticeT){                    // прохожие: косятся на игрока и расходятся
    if(R()<.5)addFloat(ch.cx,ch.cy-16,pickOne(t.list('peds.stare')),'#e8e8e8',7,2.4);
    for(const q of ch.m.slice())leaveChat(q);return;}
  ch.end-=dt;if(ch.end<=0){for(const q of ch.m.slice())leaveChat(q);return;}
  ch.turn-=dt;if(ch.turn<=0){ch.sp=(ch.sp+1+(R()*(n-1)|0))%n;ch.turn=TALK.turn0+R()*(TALK.turn1-TALK.turn0);}
}
const angTo=(a,b,f)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*f;
function updChatter(p,k){
  const ch=p.chat;if(ch.last!==time)tickChat(ch);if(p.chat!==ch)return;
  p.up=p.z>0||onFootBridge(p.x,p.y);
  if(p.spot){const dx=p.spot.x-p.x,dy=p.spot.y-p.y,d=Math.hypot(dx,dy);p.spotT-=dt;   // подходит на своё место в кружке
    if(d>1&&p.spotT>0){const sp=Math.min(.7*FOOT*k,d);moveCircle(p,dx/d*sp,dy/d*sp,4.5);p.a=Math.atan2(dy,dx);p.step+=dt*7*FOOT;p.gest=Math.max(0,p.gest-dt*4);return;}
    p.spot=null;}
  const spk=ch.m[ch.sp],look=ch.near||ch.seen>0;
  p.speak=!look&&spk===p;
  const ta=look?Math.atan2(player.y-p.y,player.x-p.x):p.speak?Math.atan2(ch.cy-p.y,ch.cx-p.x):Math.atan2(spk.y-p.y,spk.x-p.x);
  p.a=angTo(p.a,ta,Math.min(1,dt*6));
  p.gest+=((p.speak?1:look?0:.12)-p.gest)*Math.min(1,dt*5);
}
