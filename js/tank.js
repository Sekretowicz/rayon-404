// «Район 404» — танк: башня по курсору, снаряды, взрывы.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ТАНК ----------
// Пушка есть у машин с cannon в data/vehicles.json. Стреляет из неё только игрок: танки силовиков (иногда на 6★,
// law.json › dispatch) ездят, давят и таранят, а башней лишь следят за игроком. За рулём танка башня поворачивается
// к курсору, ЛКМ — выстрел туда (Пробел / кнопка ОГОНЬ — с автонаведением, без мыши). Снаряд летит к курсору
// (от min до range от оси башни) и рвётся там или о первое препятствие: стену, машину, человека.
const TANK_TUR=-5,TANK_BARREL=40;   // ось башни (от центра корпуса вдоль, px) и длина ствола от оси, px
let shells=[];
const tankCar=()=>{const c=player.car;return c&&c.spec.cannon&&!c.dead&&c.burnT<0?c:null;};
// ось башни и конец ствола в мировых координатах, куда смотрит ствол
function tankMuzzle(c){
  const C=c.spec.cannon,mt=C.mount??TANK_TUR,bl=C.barrel??TANK_BARREL,a=c.a+(c.tur||0),bx=c.x+Math.cos(c.a)*mt,by=c.y+Math.sin(c.a)*mt;
  return{x:bx+Math.cos(a)*bl,y:by+Math.sin(a)*bl,a,bx,by,bl};}
// довернуть башню к мировому углу wa; возвращает, на сколько ещё не довёрнута (рад)
function turnTurret(c,wa){
  const mx=c.spec.cannon.turn*dt,d=angDiff(angDiff(wa,c.a),c.tur||0);
  c.tur=angDiff((c.tur||0)+clamp(d,-mx,mx),0);return Math.abs(d)-Math.min(Math.abs(d),mx);}
function fireCannon(c,dist){
  const C=c.spec.cannon,m=tankMuzzle(c),ca=Math.cos(m.a),sa=Math.sin(m.a);
  c.reload=C.reload;c.recoil=1;shake=Math.max(shake,7);
  shells.push({x:m.x,y:m.y,vx:ca*C.speed,vy:sa*C.speed,left:C.plasma?C.range:Math.max(8,clamp(dist,C.min,C.range)-m.bl),src:c});   // плазма летит на всю дальность, а не до курсора
  if(C.plasma){puff(m.x,m.y,'#bfe8ff',7,4,.16,6);puff(m.x+ca*5,m.y+sa*5,'#3a9cff',5,3,.14,5);shake=Math.min(shake,3);}   // плазма: холодная вспышка, без дыма
  else{puff(m.x,m.y,'#ffd27a',8,4,.18,6);puff(m.x+ca*6,m.y+sa*6,'#ff9a2a',5,3,.15,5);puff(m.x,m.y,'#8a8a85',10,2.2,1.1,9);}   // вспышка и дым у дула
  c.vx-=ca*(C.plasma?.12:.5)/c.spec.mass;c.vy-=sa*(C.plasma?.12:.5)/c.spec.mass;                                 // отдача
  (C.plasma?sfxPlasma:sfxCannon)(clamp(1-Math.hypot(c.x-player.x,c.y-player.y)/1400,.12,1));
  if(stars()===0)addWanted(.3);                                                     // выстрел из пушки слышит весь район
  panic(c.x,c.y,600);
}
// взрыв снаряда (и ракеты вертолёта): люди в радиусе гибнут, машинам — урон (к краю 40%) и отброс (вертолёт в воздухе не задевает), игроку пешком — урон.
// Взрыв на земле не достаёт тех, кто наверху (z > 1 м — платформа метро, world/levels.js)
function blast(x,y,C,byPl,sfx=sfxBoom){   // sfx — звук разрыва (у ракет вертолёта свой, sfxRocketBoom)
  const r=C.radius;shake=Math.max(shake,12*clamp(1-Math.hypot(x-player.x,y-player.y)/900,.2,1));
  if(C.plasma){puff(x,y,'#d8f2ff',9,5,.35,7);puff(x,y,'#3a9cff',12,5,.5,9);puff(x,y,'#1a4fd0',8,2.5,.9,10);decals.push({k:2,x,y,r:r*.6});}   // плазма: сине-белая вспышка и подпалина поменьше
  else{puff(x,y,'#ffb02e',20,8,.6,12);puff(x,y,'#ff4a1c',14,6,.5,9);puff(x,y,'#555',12,3.5,1.4,13);
    decals.push({k:2,x,y,r:r*.8});}
  sfx(clamp(1-Math.hypot(x-player.x,y-player.y)/1600,.12,1));
  for(const c of cars){if(c.dead||heliAir(c))continue;const dd=Math.hypot(c.x-x,c.y-y)||1,d=Math.max(0,dd-carRad(c)*.5);if(d>=r)continue;
    const f=1-d/r*.6;damageCar(c,C.carDmg*f,byPl,'explosion');c.vx+=(c.x-x)/dd*C.push*f/c.spec.mass;c.vy+=(c.y-y)/dd*C.push*f/c.spec.mass;
    if(byPl&&c!==player.car){if(c.police&&(c.driver==='ai'||c.copsOut)){addWanted(.4);wantedAtLeast(2);}if(c.gang)gangAlert(c.x,c.y,c.fac);}}
  for(const p of peds)if(!p.dead&&!(p.z>1)&&Math.hypot(p.x-x,p.y-y)<r*1.15)killPed(p,byPl,(p.x-x)*.15,(p.y-y)*.15);
  if(!player.car&&!(player.z>1)&&state==='play'){const d=Math.hypot(player.x-x,player.y-y);if(d<r*1.3)hurtPlayer(C.plDmg*(1-d/(r*1.3))+10);}
  if(HELLK)hellBlast(x,y,r,C.mobDmg);             // враги ада (hell.js)
  if(!C.demon)cyberBlast(x,y,r,C.carDmg);            // кибердемон под взрывом (cyberdemon.js; его собственные ракеты его не ранят)
  objectsBlast(x,y,r*1.1,byPl);                      // фонари и прочее разрушаемое (objects.js)
  panic(x,y,500);
}
// шаг плазменного шара пушки (лимузин ада): летит, пока не врежется в стену, объект, машину, человека или моба ада; без радиуса взрыва.
// Возвращает true, если шар кончился (попал или выдохся)
function plasmaShellStep(s,C,sx,sy){
  const a=Math.atan2(s.vy,s.vx),spark=(x,y)=>{puff(x,y,'#d8f2ff',4,3,.2,4);puff(x,y,'#3a9cff',5,2.5,.3,5);};
  if(bulletWall(s.x,s.y)){const x=s.x-sx,y=s.y-sy;spark(x,y);objectsBlast(x,y,10,true);sfxPlasmaHit(sfxVol(x,y,700,.1));return true;}
  let hit=carAt(s.x,s.y,s.src);
  if(!hit)hit=peds.find(p=>!p.dead&&!p.up&&!(p.z>1)&&(p.x-s.x)**2+(p.y-s.y)**2<64);
  if(!hit&&HELLK)hit=HELLK.mobs.find(m=>!m.dead&&(m.x-s.x)**2+(m.y-s.y)**2<m.r*m.r);
  if(!hit&&cyber&&!cyber.dying&&cyber.portalT<=0&&(cyber.x-s.x)**2+(cyber.y-s.y)**2<cyber.r*cyber.r*.72)hit=cyber;
  if(hit){plasmaHurt(hit,C.mobDmg,C.carDmg,s.x,s.y,a,true);spark(s.x,s.y);sfxPlasmaHit(sfxVol(s.x,s.y,700,.1));return true;}
  if(s.left<=0){spark(s.x,s.y);return true;}
  return false;
}
function updTanks(){
  const k=dt*60;
  for(const c of cars){if(!c.spec.cannon)continue;
    c.recoil=Math.max(0,(c.recoil||0)-dt*3);c.reload=Math.max(0,(c.reload||0)-dt);
    // гусеницы: верхняя ветвь каждой бежит со скоростью своего борта (при развороте на месте — в разные стороны)
    const da=angDiff(c.a,c.pa??c.a),v=fwdOf(c)*k,hh=c.spec.h/2;c.pa=c.a;
    c.tl=((c.tl||0)+v+da*hh)%1e4;c.tr=((c.tr||0)+v-da*hh)%1e4;
    if(c.dead||c===player.car)continue;
    turnTurret(c,c.driver==='ai'&&c.police&&stars()>0&&state==='play'?Math.atan2(player.y-c.y,player.x-c.x):c.a);}   // следит за игроком, но не стреляет
  const c=state==='play'?tankCar():null;
  if(c){const C=c.spec.cannon,useMouse=!isCoarse()&&mouse.t>-1e8,key=!!(keys.Space||btnAct);
    let wa,dist=C.range;
    if(useMouse){const[wx,wy]=mouseWorld(),m=tankMuzzle(c);wa=Math.atan2(wy-m.by,wx-m.bx);dist=Math.hypot(wx-m.bx,wy-m.by);}
    else{const ta=autoAim(c.a,C.range);wa=ta===null?c.a:ta;}                          // без мыши — на ближайшую цель перед танком
    const left=turnTurret(c,wa);
    if((mouse.down||key)&&c.reload<=0&&left<(useMouse?.06:.25))fireCannon(c,dist);}
  // снаряды: летят шагами по 4 px, чтобы не проскочить сквозь человека или угол машины
  for(const s of shells){const step=Math.hypot(s.vx,s.vy)*k,n=Math.max(1,Math.ceil(step/4)),sx=s.vx*k/n,sy=s.vy*k/n,C=s.src.spec.cannon;
    if(C.plasma){if(R()<.8*k)puff(s.x,s.y,'#5ab4ff',1,.5,.3,3);}else if(R()<.5*k)puff(s.x,s.y,'#9a9a95',1,.6,.5,3);
    for(let i=0;i<n;i++){
      s.x+=sx;s.y+=sy;s.left-=step/n;
      if(C.plasma){if(plasmaShellStep(s,C,sx,sy)){s.done=true;break;}continue;}   // плазма — обычный снаряд: без взрыва, бьёт только то, во что врезалась
      if(bulletWall(s.x,s.y)){blast(s.x-sx,s.y-sy,C,true);s.done=true;break;}
      const hc=carAt(s.x,s.y,s.src);
      if(hc||peds.some(p=>!p.dead&&!p.up&&(p.x-s.x)**2+(p.y-s.y)**2<64)||s.left<=0){
        if(hc&&carDmgMul(hc.spec,'explosion')>0&&!C.plasma){hc.byPlayer=true;explode(hc);}   // прямое попадание — машина взрывается сразу (кроме неуязвимых к взрывам: танк)
        blast(s.x,s.y,C,true);s.done=true;break;}}}
  shells=shells.filter(s=>!s.done);
}
function drawShells(){
  for(const s of shells){const a=Math.atan2(s.vy,s.vx);
    if(s.src.spec.cannon.plasma){   // плазменный шар: синий светящийся клубок с белой сердцевиной и хвостом
      const q=.5+Math.sin(time*40+s.x)*.15;ctx.save();ctx.translate(s.x,s.y);ctx.rotate(a);
      ctx.fillStyle='rgba(60,150,255,.28)';ctx.fillRect(-22,-2,22,4);
      const g=ctx.createRadialGradient(0,0,0,0,0,9);g.addColorStop(0,'rgba(255,255,255,.95)');g.addColorStop(.35,'rgba(110,200,255,'+(.7+q*.3)+')');g.addColorStop(1,'rgba(30,100,255,0)');
      ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,9,0,7);ctx.fill();ctx.restore();continue;}
    ctx.save();ctx.translate(s.x,s.y);ctx.rotate(a);
    ctx.fillStyle='rgba(255,210,120,.35)';ctx.fillRect(-14,-1.2,14,2.4);                // светящийся след
    ctx.fillStyle='#ffe9a8';ctx.fillRect(-3,-1.5,6,3);ctx.restore();}
}
// ---------- ЗВУК ----------
function sfxCannon(vol=1){   // выстрел: хлёсткий хлопок, глухой раскат, удар в грудь, долгое эхо между домами
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(vol);
    noiseHit(t0,.08,'highpass',1500,1500,.7,1,out);
    noiseHit(t0,.9,'lowpass',3200,110,.8,1.6,out,true);
    toneHit(t0,.55,'sine',95,26,1.6,out);
    noiseHit(t0+.05,1.8,'lowpass',700,80,.5,.35,out,true);}catch(_){}   // loop: иначе хвост обрывается на ~0.6 с
}
function sfxPlasma(vol=1){   // выстрел плазмой: звонкий «пью» с падающим тоном и шипящий хвост
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(vol);
    toneHit(t0,.28,'sawtooth',1500,220,.5,out);
    toneHit(t0,.18,'sine',2600,500,.4,out);
    noiseHit(t0,.2,'highpass',3000,3000,.4,.5,out);}catch(_){}
}
function sfxBoom(vol=1){     // разрыв снаряда: низкий раскат с рокотом
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(vol);
    noiseHit(t0,1.3,'lowpass',2400,70,.7,1.5,out,true);
    toneHit(t0,.8,'sine',70,20,1.5,out);
    noiseHit(t0+.08,2,'lowpass',500,60,.5,.3,out,true);}catch(_){}
}
