// «Район 404» — пешие копы, огонь игрока, подбор предметов, иконки.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ПЕШИЕ КОПЫ ----------
// с двух звёзд копы выходят из машин и стреляют на поражение; звёзды сбросились — идут обратно и уезжают
// сколько бойцов выходит из машины этого типа при текущих звёздах
function crewOf(c){const u=UNITS[c.type]||UNITS.police;return c.type==='army'?c.troops+c.cab:Array.isArray(u.crew)?u.crew[stars()]:u.crew;}
function deployCops(c,n){
  const ca=Math.cos(c.a),sa=Math.sin(c.a),type=UNITS[c.type]?c.type:'police',u=UNITS[type];
  c.driver=null;c.copsOut=true;c.vx*=.3;c.vy*=.3;
  for(let i=0,lim=n*2;i<lim&&n>0;i++){   // по очереди с обоих бортов, вдоль машины от кабины к корме
    const sd=i%2?1:-1,along=c.spec.w/2-10-(i>>1)*12,x=c.x+ca*along-sa*(c.spec.h/2+10)*sd,y=c.y+sa*along+ca*(c.spec.h/2+10)*sd;
    if(solidCircle(x,y,7))continue;
    const p=mkPed(x,y);Object.assign(p,{cop:true,unit:type,uni:type==='police',car:c,hp:u.hp,shirt:u.shirt,cd:COP.react+R()*.6,aim:false,flash:0,det:0,da:0});
    if(type==='army'){if(c.troops>0)c.troops--;else c.cab--;}   // сначала кузов, потом кабина
    p.a=Math.atan2(player.y-y,player.x-x);peds.push(p);n--;}
}
// выстрел пешего стрелка по игроку: S — характеристики (COP или VIG), by — кого пуля не задевает (true — копов, 'bandit' — бандитов)
function copFire(p,tx,ty,S=COP,by=true){
  const base=Math.atan2(ty-p.y,tx-p.x),ca=Math.cos(base),sa=Math.sin(base);
  const mv=player.car?Math.min(1,Math.hypot(player.car.vx,player.car.vy)/4):0,a=base+(R()-.5)*2*S.spread*(1+mv);   // по едущей машине — мажут чаще
  const x0=p.x+ca*14-sa*1.6,y0=p.y+sa*14+ca*1.6,{x,y,hit}=bulletRay(x0,y0,Math.cos(a),Math.sin(a),S.range+60,by);
  shotFx(p,x0,y0,x,y,ca,sa);
  if(hit==='player'){hurtPlayer(S.dmg);puff(x,y,'#9e1414',5,2.5,.35,3);shake=Math.max(shake,4);}
  else if(hit==='wall')puff(x,y,'#cfc6b0',4,2.5,.3,2.5);
  else if(hit&&hit.spec){damageCar(hit,S.carDmg);puff(x,y,'#ffe08a',5,3,.2,2);if(hit===player.car)shake=Math.max(shake,3);}
  else if(hit){hit.hp-=S.dmg*2;puff(x,y,'#9e1414',6,2.5,.35,3.5);if(hit.hp<=0)killPed(hit,false,Math.cos(a)*2,Math.sin(a)*2);}
  panic(p.x,p.y,300);
}
// шаг пешего копа к точке; упёрся в стену — обходит боком
function copStep(p,tx,ty,sp,k){
  let a=Math.atan2(ty-p.y,tx-p.x);if(p.det>0){p.det-=dt;a+=p.da;}
  const ox=p.x,oy=p.y;moveCircle(p,Math.cos(a)*sp*k,Math.sin(a)*sp*k,6);p.step+=dt*12;
  if(Math.abs(p.x-ox)+Math.abs(p.y-oy)<.1*k){p.stk+=dt;if(p.stk>.5){p.stk=0;p.det=.8;p.da=(R()<.5?1:-1)*PI/2;}}else p.stk=0;
  if(!p.aim)p.a=a;
}
function updCop(p,k){
  p.flash=Math.max(0,p.flash-dt);p.cd-=dt;p.up=onFootBridge(p.x,p.y);
  const c=p.car;
  if(stars()<2||state!=='play'){p.aim=false;                       // отбой: назад в свою машину
    if(!c||c.dead||c.driver||!cars.includes(c)){p.cop=false;p.e=-1;return;}   // машины нет — дальше просто прохожий
    const d=Math.hypot(c.x-p.x,c.y-p.y);
    if(d<c.spec.h/2+16){p.boarded=true;if(c.type==='army'){if(c.cab<UNITS.army.cab)c.cab++;else c.troops++;}if(!peds.some(q=>q!==p&&q.cop&&!q.dead&&!q.boarded&&q.car===c)){c.driver='ai';c.copsOut=false;c.routeOk=false;}}
    else copStep(p,c.x,c.y,1.4,k);
    return;}
  const tx=player.car?player.car.x:player.x,ty=player.car?player.car.y:player.y,d=Math.hypot(tx-p.x,ty-p.y);
  const see=d<COP.range&&rayClear(p.x,p.y,tx,ty);
  if(see){
    if(!p.aim){p.aim=true;p.cd=Math.max(p.cd,COP.react*.6);}         // заметил — пауза на прицеливание
    p.a=Math.atan2(ty-p.y,tx-p.x);
    if(d>COP.range*.65)copStep(p,tx,ty,.9,k);                         // подходит, не опуская ствол
    if(p.cd<=0){copFire(p,tx,ty);p.cd=COP.rate*(.8+R()*.5);}
  }else{p.aim=false;copStep(p,tx,ty,COP.speed,k);}
}
function fire(){
  const wp=WEAPONS[player.gun],g=player.weapons[player.gun];
  if(!g||player.cd>0||player.rl>0)return;
  if(g.clip<=0){if(g.ammo>0)startReload();else{toast(t('toast.out_of_ammo'),'#ccc',1);player.cd=.4;}return;}
  if(mouseAim()){const[wx,wy]=mouseWorld();player.a=Math.atan2(wy-player.y,wx-player.x);}
  else{const t=autoAim(player.a,wp.range);if(t!==null)player.a=t;}
  g.clip--;player.cd=wp.rate;player.flash=.07;shake=Math.max(shake,2.5);
  const a=player.a+(R()-.5)*2*wp.spread,dx=Math.cos(a),dy=Math.sin(a);
  const ca=Math.cos(player.a),sa=Math.sin(player.a),x0=player.x+ca*18-sa*1.6,y0=player.y+sa*18+ca*1.6;   // дуло: в правой руке
  const{x,y,hit}=bulletRay(x0,y0,dx,dy,wp.range,false);
  shotFx(player,x0,y0,x,y,ca,sa);
  if(hit==='wall')puff(x,y,'#cfc6b0',4,2.5,.3,2.5);
  else if(hit&&hit.spec){damageCar(hit,wp.carDmg);puff(x,y,'#ffe08a',5,3,.2,2);if(hit.police&&(hit.driver==='ai'||hit.copsOut))addWanted(.4);if(hit.gang)gangAlert(hit.x,hit.y,hit.fac);}
  else if(hit){hit.hp-=wp.dmg;puff(x,y,'#9e1414',6,2.5,.35,3.5);if(!hit.bandit&&!(hit.gang&&hit.angry))addWanted(hit.cop?.6:.25);if(hit.gang)gangAlert(hit.x,hit.y,hit.fac);
    if(hit.hp<=0)killPed(hit,true,dx*2.5,dy*2.5);else if(!hit.cop&&!hit.bandit&&!hit.gang){hit.flee=6;hit.fx=player.x;hit.fy=player.y;}}
  if(!(hit&&hit.bandit)&&stars()===0&&peds.some(p=>!p.dead&&Math.hypot(p.x-player.x,p.y-player.y)<wp.noise))addWanted(.15);   // свидетели звонят в полицию
  panic(player.x,player.y,wp.noise);
  if(g.clip===0&&g.ammo>0)startReload();
}
function updWeapons(){
  player.cd=Math.max(0,player.cd-dt);player.flash=Math.max(0,player.flash-dt);
  if(player.rl>0){player.rl-=dt;if(player.rl<=0){player.rl=0;const g=player.weapons[player.gun],wp=WEAPONS[player.gun];
    if(g){const n=Math.min(wp.clip-g.clip,g.ammo);g.clip+=n;g.ammo-=n;}}}
  for(const t of tracers)t.life-=dt;tracers=tracers.filter(t=>t.life>0);
  if(state!=='play'||player.car)return;
  for(const it of items){if(Math.hypot(it.x-player.x,it.y-player.y)>22)continue;
    if(it.kind==='gun'){const had=giveWeapon(it.gun,it.n);
      if(had)addFloat(it.x,it.y,t('toast.ammo_float',{n:it.n}),'#ffd23a');
      else toast(t(isCoarse()?'toast.picked_up_touch':'toast.picked_up_keys',{weapon:WEAPONS[it.gun].label}),'#ffd23a',3.5);
      it.n=0;}
    else if(it.kind==='med'){if(player.hp>=100)continue;const v=Math.min(100-player.hp,MEDHP);player.hp+=v;addFloat(it.x,it.y,'+'+Math.round(v)+' ❤','#ff5a6a');puff(it.x,it.y,'#ff8a96',10,3,.5,4);it.n=0;}
    else if(it.kind==='armor'){if(player.armor>=100)continue;const v=Math.min(100-player.armor,ARMORPT);player.armor+=v;addFloat(it.x,it.y,t('toast.armor_float',{n:Math.round(v)}),'#8fc4ff');puff(it.x,it.y,'#bcd8ff',10,3,.5,4);it.n=0;}
    else if(player.weapons[it.gun]){player.weapons[it.gun].ammo+=it.n;addFloat(it.x,it.y,t('toast.ammo_float',{n:it.n}),'#ffd23a');it.n=0;}}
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
// значок пистолета стволом вправо, в начале координат
function drawPistolIcon(g,s,col){g.save();g.scale(s,s);g.fillStyle=col||'#26262b';g.fillRect(-7,-3,15,4.5);g.fillRect(-7,0,5,7);g.fillStyle='rgba(255,255,255,.25)';g.fillRect(-6,-3,13,1.2);g.restore();}
