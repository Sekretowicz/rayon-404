// «Район 404» — пешеходы.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ЛЮДИ ----------
function killPed(p,byPlayer,vx,vy){
  if(p.dead)return;p.dead=true;p.vx=vx;p.vy=vy;p.dt=0;
  decals.push({k:0,x:p.x+vx*3,y:p.y+vy*3,r:9+R()*6});
  if(R()<.75)cash.push({x:p.x,y:p.y,v:5+(R()*36|0),t:0});
  if(byPlayer&&!p.bandit&&!(p.gang&&p.angry))addWanted(p.cop?1.6:1,p.cop);      // за бандитов (и за напавших «Черепов») звёзд не дают
  const gun=isGun(p.gun)?p.gun:'pistol';                                   // у силовика — drop_ammo, у бандита — drop_ammo_criminal (weapons.json)
  if(p.bandit||p.gang){p.aim=false;items.push({x:p.x+vx*2,y:p.y+vy*2,kind:'gun',gun,n:WEAPONS[gun].dropCrim});}
  if(p.gang&&byPlayer)gangAlert(p.x,p.y,p.fac);
  if(p.soldier&&byPlayer)soldierAlarm(p);                                  // убили солдата — поднимается вся часть рядом
  if(p.cop){p.cop=false;p.aim=false;items.push({x:p.x+vx*2,y:p.y+vy*2,kind:'gun',gun,n:WEAPONS[gun].drop});}   // у копа выпадает ствол
  if(byPlayer&&taxi&&taxi.stage==='ride'&&player.car===taxi.car){taxi.comfort-=40;toast(t('taxi.passenger_angry'),'#ffb27a',2);}
  if(p.patient||p.ffVictim)jobVictimDied(p);
  panic(p.x,p.y,240);
}
function panic(x,y,r){for(const q of peds)if(!q.dead&&!q.cop&&!q.gang&&Math.hypot(q.x-x,q.y-y)<r){q.flee=4+R()*3;q.fx=x;q.fy=y;}}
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
  if(p.fare){p.up=false;return;}
  if(p.patient){updPatient(p,k);return;}
  if(p.cop){updCop(p,k);return;}
  if(p.bandit){updBandit(p,k);return;}
  if(p.gang&&p.angry){updGang(p,k);return;}
  if(p.flee>0){
    p.flee-=dt;let ax=p.x-p.fx,ay=p.y-p.fy;const l=Math.hypot(ax,ay)||1;ax/=l;ay/=l;
    p.a=Math.atan2(ay,ax);const ox=p.x,oy=p.y;moveCircle(p,ax*2.1*FOOT*k,ay*2.1*FOOT*k,4.5);
    if(Math.abs(p.x-ox)+Math.abs(p.y-oy)<.5){p.fx=p.x+(R()-.5)*200;p.fy=p.y+(R()-.5)*200;}
    p.step+=dt*14*FOOT;p.up=p.z>0||onFootBridge(p.x,p.y);if(p.flee<=0)p.e=-1;return;
  }
  if(p.e<0){initPedRoute(p);if(p.e<0)return;}
  const e=PEDGES[p.e],q=pointAt(e,p.s),o=p.side*pedOff(e),tx=q[0]-q[3]*o,ty=q[1]+q[2]*o;
  const dx=tx-p.x,dy=ty-p.y,d=Math.hypot(dx,dy);
  if(d<8){p.s+=p.dir*10;if(p.dir>0?p.s>=e.len-e.tb:p.s<=e.ta)pedNext(p);}
  if(d>.5){const sp=Math.min(.7*FOOT*k,d),ox=p.x,oy=p.y;moveCircle(p,dx/d*sp,dy/d*sp,4.5);p.a=Math.atan2(dy,dx);
    if(Math.abs(p.x-ox)+Math.abs(p.y-oy)<.05*k){p.stk+=dt;if(p.stk>1.5){p.stk=0;p.flee=.6;p.fx=p.x+(R()-.5)*50;p.fy=p.y+(R()-.5)*50;}}else p.stk=0;}
  p.step+=dt*7*FOOT;p.up=p.z>0||onFootBridge(p.x,p.y);
}
// src — кто попал (стрелок): камера в режиме мыши ненадолго отдаляется, чтобы его показать
function hurtPlayer(d,src){
  if(state!=='play'||METRO_P)return;               // в поезде метро не достатьif(src){player.hitBy=src;player.hitT=time;}
  if(DEV.god)return;hurtFlash=.35;
  if(player.armor>0&&d<999){const a=Math.min(player.armor,d*.8);player.armor-=a;d-=a;}   // бронежилет принимает 80% урона, пока не порвётся (взрыв в машине — не спасает)
  player.hp-=d;
  if(player.hp<=0){player.hp=0;state='dead';stateT=3.2;shake=10;}
}
// удар кулаком: человек, иначе машина (вмятина, урон fist.car_damage), иначе объект карты (fist.object_damage, как пуля); мимо — «вжух»
function punch(){
  player.punch=.22;
  const F=WEAPONS.fist,ca=Math.cos(player.a),sa=Math.sin(player.a),fx=player.x+ca*12,fy=player.y+sa*12;
  for(const p of peds)if(!p.dead&&Math.hypot(p.x-fx,p.y-fy)<20){
    p.hp-=F.dmg;const vx=ca*3,vy=sa*3;
    moveCircle(p,vx*4,vy*4,4.5);addWanted(.25);sfxPunch('body');
    if(p.hp<=0)killPed(p,true,vx,vy);else if(p.gang)gangAlert(p.x,p.y,p.fac);else if(p.soldier){wantedAtLeast(1);soldierAlarm(p);}else{p.flee=6;p.fx=player.x;p.fy=player.y;panic(p.x,p.y,140);}
    return;
  }
  for(const c of cars){if(heliAir(c)||c.sink)continue;
    const cc=Math.cos(c.a),cs=Math.sin(c.a),lx=(fx-c.x)*cc+(fy-c.y)*cs,ly=-(fx-c.x)*cs+(fy-c.y)*cc;
    if(Math.abs(lx)>=c.spec.w/2+6||Math.abs(ly)>=c.spec.h/2+6)continue;
    damageCar(c,F.carDmg,true);sfxPunch('car');puff(fx,fy,'#cfd6dc',3,1.5,.2,2);
    const m=.6/Math.sqrt(c.spec.mass||1);c.vx+=ca*m;c.vy+=sa*m;                        // лёгкий толчок кузова
    if(c.police&&(c.driver==='ai'||c.copsOut))wantedAtLeast(1);if(c.gang)gangAlert(c.x,c.y,c.fac);
    return;
  }
  if(MAPOBJ.length){let hit=null;const m=OBJ_MAXR+8;
    objsIn(fx-m,fy-m,fx+m,fy+m,o=>{if(objSolid(o)&&objHitPt(o,fx,fy,6)){hit=o;return false;}});
    if(hit){sfxPunch('obj');puff(fx,fy,'#bdb6a8',3,1.5,.2,2);if(!hit.broken)shootObject(hit,F.objDmg,player.a,true);return;}}
  sfxSwing();
}
