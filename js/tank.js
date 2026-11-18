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
  const a=c.a+(c.tur||0),bx=c.x+Math.cos(c.a)*TANK_TUR,by=c.y+Math.sin(c.a)*TANK_TUR;
  return{x:bx+Math.cos(a)*TANK_BARREL,y:by+Math.sin(a)*TANK_BARREL,a,bx,by};}
// довернуть башню к мировому углу wa; возвращает, на сколько ещё не довёрнута (рад)
function turnTurret(c,wa){
  const mx=c.spec.cannon.turn*dt,d=angDiff(angDiff(wa,c.a),c.tur||0);
  c.tur=angDiff((c.tur||0)+clamp(d,-mx,mx),0);return Math.abs(d)-Math.min(Math.abs(d),mx);}
function fireCannon(c,dist){
  const C=c.spec.cannon,m=tankMuzzle(c),ca=Math.cos(m.a),sa=Math.sin(m.a);
  c.reload=C.reload;c.recoil=1;shake=Math.max(shake,7);
  shells.push({x:m.x,y:m.y,vx:ca*C.speed,vy:sa*C.speed,left:Math.max(8,clamp(dist,C.min,C.range)-TANK_BARREL),src:c});
  puff(m.x,m.y,'#ffd27a',8,4,.18,6);puff(m.x+ca*6,m.y+sa*6,'#ff9a2a',5,3,.15,5);puff(m.x,m.y,'#8a8a85',10,2.2,1.1,9);   // вспышка и дым у дула
  c.vx-=ca*.5/c.spec.mass;c.vy-=sa*.5/c.spec.mass;                                 // отдача
  sfxCannon(clamp(1-Math.hypot(c.x-player.x,c.y-player.y)/1400,.12,1));
  if(stars()===0)addWanted(.3);                                                     // выстрел из пушки слышит весь район
  panic(c.x,c.y,600);
}
// взрыв снаряда (и ракеты вертолёта): люди в радиусе гибнут, машинам — урон (к краю 40%) и отброс (вертолёт в воздухе не задевает), игроку пешком — урон.
// Взрыв на земле не достаёт тех, кто наверху (z > 1 м — платформа метро, world/levels.js)
function blast(x,y,C,byPl,sfx=sfxBoom){   // sfx — звук разрыва (у ракет вертолёта свой, sfxRocketBoom)
  const r=C.radius;shake=Math.max(shake,12*clamp(1-Math.hypot(x-player.x,y-player.y)/900,.2,1));
  puff(x,y,'#ffb02e',20,8,.6,12);puff(x,y,'#ff4a1c',14,6,.5,9);puff(x,y,'#555',12,3.5,1.4,13);
  decals.push({k:2,x,y,r:r*.8});
  sfx(clamp(1-Math.hypot(x-player.x,y-player.y)/1600,.12,1));
  for(const c of cars){if(c.dead||heliAir(c))continue;const dd=Math.hypot(c.x-x,c.y-y)||1,d=Math.max(0,dd-carRad(c)*.5);if(d>=r)continue;
    const f=1-d/r*.6;damageCar(c,C.carDmg*f,byPl);c.vx+=(c.x-x)/dd*C.push*f/c.spec.mass;c.vy+=(c.y-y)/dd*C.push*f/c.spec.mass;
    if(byPl&&c!==player.car){if(c.police&&(c.driver==='ai'||c.copsOut)){addWanted(.4);wantedAtLeast(2);}if(c.gang)gangAlert(c.x,c.y,c.fac);}}
  for(const p of peds)if(!p.dead&&!(p.z>1)&&Math.hypot(p.x-x,p.y-y)<r*1.15)killPed(p,byPl,(p.x-x)*.15,(p.y-y)*.15);
  if(!player.car&&!(player.z>1)&&state==='play'){const d=Math.hypot(player.x-x,player.y-y);if(d<r*1.3)hurtPlayer(C.plDmg*(1-d/(r*1.3))+10);}
  if(!C.demon)cyberBlast(x,y,r,C.carDmg);            // кибердемон под взрывом (cyberdemon.js; его собственные ракеты его не ранят)
  objectsBlast(x,y,r*1.1,byPl);                      // фонари и прочее разрушаемое (objects.js)
  panic(x,y,500);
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
    if(R()<.5*k)puff(s.x,s.y,'#9a9a95',1,.6,.5,3);
    for(let i=0;i<n;i++){
      s.x+=sx;s.y+=sy;s.left-=step/n;
      if(bulletWall(s.x,s.y)){blast(s.x-sx,s.y-sy,C,true);s.done=true;break;}
      const hc=carAt(s.x,s.y,s.src);
      if(hc||peds.some(p=>!p.dead&&!p.up&&(p.x-s.x)**2+(p.y-s.y)**2<64)||s.left<=0){
        if(hc&&!hc.spec.fireOnly){hc.byPlayer=true;explode(hc);}   // прямое попадание — машина взрывается сразу (танк берёт только огонь)
        blast(s.x,s.y,C,true);s.done=true;break;}}}
  shells=shells.filter(s=>!s.done);
}
function drawShells(){
  for(const s of shells){const a=Math.atan2(s.vy,s.vx);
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
function sfxBoom(vol=1){     // разрыв снаряда: низкий раскат с рокотом
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(vol);
    noiseHit(t0,1.3,'lowpass',2400,70,.7,1.5,out,true);
    toneHit(t0,.8,'sine',70,20,1.5,out);
    noiseHit(t0+.08,2,'lowpass',500,60,.5,.3,out,true);}catch(_){}
}
