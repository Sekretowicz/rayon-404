// «Район 404» — BFG 9000: плазменный шар, взрыв, зелёные лучи по всем, кого игрок видит рядом со взрывом.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- BFG ----------
// Как в Doom: выстрел — медленный шар. Он рвётся о стену, машину, человека или на конце дальности (взрыв — `blast()` из tank.js).
// Ещё через ray_delay_s из дула бьют лучи по всем, кто ближе ray_radius_m к месту взрыва, не дальше ray_range_m от игрока
// и кого не закрывает стена. Числа — data/weapons.json › bfg › bfg, разобраны в WEAPONS.bfg.bfg (data.js).
let bfgBalls=[],bfgStrikes=[],bfgZaps=[];           // шары в полёте; отложенные удары лучами; сами молнии (рисуются, пока не погаснут)
const BFG_GREEN='#39ff7a';
const bfgMuzzle=()=>{const m=(longGun('bfg')?24:18)*PED_S,ca=Math.cos(player.a),sa=Math.sin(player.a);return{x:player.x+ca*m-sa*1.6*PED_S,y:player.y+sa*m+ca*1.6*PED_S};};
function bfgLaunch(x0,y0,a,ca,sa){
  const B=WEAPONS.bfg.bfg;
  bfgBalls.push({x:x0,y:y0,vx:ca*B.speed,vy:sa*B.speed,left:B.range,t:0,z:player.z||0});
  puff(x0,y0,BFG_GREEN,10,4,.3,5);puff(x0+ca*8,y0+sa*8,'#d8ffe4',5,2.5,.2,3);
  sfxBfgShot(1);
}
// шар рвётся: взрыв, зелёная вспышка и заряд лучей
function bfgDetonate(x,y){
  const B=WEAPONS.bfg.bfg;
  blast(x,y,{radius:B.blastR,carDmg:B.blastCar,plDmg:B.blastPl,push:B.push},true,sfxBfgBoom);
  puff(x,y,BFG_GREEN,26,9,.7,12);puff(x,y,'#d8ffe4',10,5,.4,8);puff(x,y,'#0d7a3a',12,3,1.2,11);
  bfgStrikes.push({x,y,t:B.delay,z:player.z||0});
}
// лучи: молния из дула в каждую цель; считает урон и тревогу, как обычный выстрел игрока
function bfgStrike(s){
  const B=WEAPONS.bfg.bfg,m=bfgMuzzle(),ox=m.x,oy=m.y;
  const seen=(x,y)=>Math.hypot(x-s.x,y-s.y)<B.rayR&&Math.hypot(x-player.x,y-player.y)<B.rayRange&&rayClear(player.x,player.y,x,y);
  const zap=(x,y)=>{const d=Math.hypot(x-ox,y-oy),n=Math.max(3,Math.ceil(d/14)),pts=[[ox,oy]];
    for(let i=1;i<n;i++){const f=i/n;pts.push([ox+(x-ox)*f+(R()-.5)*14,oy+(y-oy)*f+(R()-.5)*14]);}
    pts.push([x,y]);bfgZaps.push({pts,life:.4,ml:.4,z:s.z});puff(x,y,BFG_GREEN,8,4,.4,4);puff(x,y,'#d8ffe4',3,2,.25,3);};
  let wanted=0,cop=false,hits=0;
  for(const p of peds){if(p.dead||Math.abs((p.z||0)-s.z)>=1||!seen(p.x,p.y))continue;
    zap(p.x,p.y);hits++;p.hp-=B.rayDmg;
    if(!p.bandit&&!(p.gang&&p.angry)){wanted+=p.cop?.6:.25;if(p.cop)cop=true;}
    if(p.gang)gangAlert(p.x,p.y,p.fac);if(p.soldier)soldierAlarm(p);
    if(p.hp<=0)killPed(p,true,(p.x-s.x)*.05,(p.y-s.y)*.05);else if(!p.cop&&!p.bandit&&!p.gang){p.flee=6;p.fx=player.x;p.fy=player.y;}}
  for(const c of cars){if(c.dead||c===player.car||heliAir(c)||!seen(c.x,c.y))continue;
    zap(c.x,c.y);hits++;damageCar(c,B.rayCar,true,'explosion');
    if(c.police&&(c.driver==='ai'||c.copsOut)){wanted+=.4;cop=true;}if(c.gang)gangAlert(c.x,c.y,c.fac);}
  if(cyber&&!cyber.dying&&cyber.portalT<=0&&Math.hypot(cyber.x-s.x,cyber.y-s.y)<B.rayR+cyber.r&&rayClear(player.x,player.y,cyber.x,cyber.y)){
    zap(cyber.x,cyber.y);hits++;cyberHurt(B.rayCyber,cyber.x,cyber.y);}
  if(HELLK)for(const m of HELLK.mobs)if(!m.dead&&Math.hypot(m.x-s.x,m.y-s.y)<B.rayR+m.r&&seen(m.x,m.y)){zap(m.x,m.y);hits++;hellHurt(m,B.rayDmg,m.x,m.y,null);}   // враги ада (hell.js)
  if(wanted>0)addWanted(Math.min(wanted,1.5));if(cop)wantedAtLeast(2);   // один раз за залп, сколько бы целей ни зацепило
  if(hits){shake=Math.max(shake,8);sfxBfgZap(1);}
}
function updBfg(){
  const k=dt*60,B=WEAPONS.bfg&&WEAPONS.bfg.bfg;if(!B)return;
  for(const s of bfgBalls){s.t+=dt;
    if(R()<.9*k)puff(s.x,s.y,BFG_GREEN,2,1.6,.5,3);
    const step=Math.hypot(s.vx,s.vy)*k,n=Math.max(1,Math.ceil(step/4)),sx=s.vx*k/n,sy=s.vy*k/n;   // шагами по 4 px, чтобы не пролететь сквозь человека
    for(let i=0;i<n;i++){
      s.x+=sx;s.y+=sy;s.left-=step/n;
      if(bulletWall(s.x,s.y)){bfgDetonate(s.x-sx,s.y-sy);s.done=true;break;}
      const hc=carAt(s.x,s.y,player.car),cy=cyber&&!cyber.dying&&cyber.portalT<=0&&(cyber.x-s.x)**2+(cyber.y-s.y)**2<cyber.r*cyber.r*.72;
      if(hc||cy||(HELLK&&hellMobAt(s.x,s.y))||peds.some(p=>!p.dead&&!p.up&&(p.x-s.x)**2+(p.y-s.y)**2<100)||s.left<=0){bfgDetonate(s.x,s.y);s.done=true;break;}}}
  bfgBalls=bfgBalls.filter(s=>!s.done);
  for(const s of bfgStrikes){s.t-=dt;if(s.t<=0){bfgStrike(s);s.done=true;}}
  bfgStrikes=bfgStrikes.filter(s=>!s.done);
  for(const z of bfgZaps)z.life-=dt;bfgZaps=bfgZaps.filter(z=>z.life>0);
}
function drawBfg(){
  if(!bfgBalls.length&&!bfgStrikes.length&&!bfgZaps.length)return;
  const B=WEAPONS.bfg.bfg;
  ctx.save();ctx.globalCompositeOperation='lighter';
  for(const s of bfgBalls){const r=B.rad*(1+.12*Math.sin(s.t*40)),g=ctx.createRadialGradient(s.x,s.y,0,s.x,s.y,r*2.6);
    g.addColorStop(0,'rgba(235,255,240,.95)');g.addColorStop(.3,'rgba(80,255,140,.7)');g.addColorStop(1,'rgba(20,200,90,0)');
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(s.x,s.y,r*2.6,0,7);ctx.fill();
    ctx.strokeStyle='rgba(160,255,190,.8)';ctx.lineWidth=1.2;                         // трескучие дужки вокруг шара
    for(let i=0;i<3;i++){const a=FR()*7,a2=a+.5+FR()*.8;ctx.beginPath();ctx.arc(s.x,s.y,r*(1.1+FR()*.9),a,a2);ctx.stroke();}
    addLight(s.x,s.y,B.rad*14,[80,255,140],.9);}
  for(const s of bfgStrikes){const f=1-s.t/B.delay,r=B.blastR*(1.1-f*.6);                  // заряд: сжимающееся кольцо на месте взрыва
    ctx.strokeStyle=`rgba(90,255,150,${.25+f*.5})`;ctx.lineWidth=2+f*3;ctx.beginPath();ctx.arc(s.x,s.y,r,0,7);ctx.stroke();
    const g=ctx.createRadialGradient(s.x,s.y,0,s.x,s.y,r);g.addColorStop(0,`rgba(120,255,170,${.25+f*.35})`);g.addColorStop(1,'rgba(20,200,90,0)');
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(s.x,s.y,r,0,7);ctx.fill();
    addLight(s.x,s.y,B.blastR*2,[80,255,140],.5+f*.5);}
  ctx.lineJoin='round';
  for(const z of bfgZaps){const a=clamp(z.life/z.ml,0,1);
    for(const[w,col]of[[6,`rgba(40,230,110,${a*.35})`],[2.2,`rgba(200,255,220,${a})`]]){
      ctx.strokeStyle=col;ctx.lineWidth=w;ctx.beginPath();z.pts.forEach((q,i)=>i?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1]));ctx.stroke();}
    addLight(z.pts[z.pts.length-1][0],z.pts[z.pts.length-1][1],60,[80,255,140],a*.8);}
  ctx.restore();
}
// значок BFG стволом вправо: массивный короб с раструбом и светящимся каналом; ~34×14 при s=1
function drawBfgIcon(g,s,col){g.save();g.scale(s,s);
  g.fillStyle=col||'#2b3a2e';g.beginPath();g.moveTo(-15,-3);g.lineTo(-6,-4.5);g.lineTo(-6,3.5);g.lineTo(-15,5);g.closePath();g.fill();   // приклад
  g.fillStyle=col||'#1d1d21';g.fillRect(-6,-4.5,22,8);g.fillRect(-4,3,3,5);                                                          // корпус, рукоять
  g.fillStyle=col||'#46604a';g.beginPath();g.moveTo(16,-6);g.lineTo(21,-7);g.lineTo(21,6);g.lineTo(16,5);g.closePath();g.fill();       // раструб
  g.fillStyle=col?'rgba(255,255,255,.35)':BFG_GREEN;g.fillRect(-2,-2.2,16,2.4);                                                       // светящийся канал
  g.fillStyle='rgba(255,255,255,.2)';g.fillRect(-5,-4.5,20,1);g.restore();}
// ---------- ЗВУК ----------
function sfxBfgShot(vol=1){   // заряд: нарастающий гул с «вау», потом низкий удар выстрела
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(vol);
    toneHit(t0,.5,'sawtooth',60,320,.35,out);toneHit(t0,.5,'square',90,480,.12,out);             // гул, который тянется вверх
    noiseHit(t0+.2,.5,'bandpass',900,3200,2,.5,out);
    toneHit(t0+.28,.7,'sine',120,28,1.7,out);noiseHit(t0+.28,.9,'lowpass',2600,120,.8,1.2,out,true);   // сам выстрел
  }catch(_){}
}
function sfxBfgBoom(vol=1){   // взрыв шара: гулкий удар, зелёный «шорох» плазмы и длинный хвост
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(vol);
    toneHit(t0,1.2,'sine',70,16,2,out);toneHit(t0,.5,'sawtooth',320,40,.5,out);
    noiseHit(t0,2,'lowpass',2800,70,.7,1.6,out,true);
    noiseHit(t0+.05,1.2,'bandpass',2400,500,1.4,.5,out,true);
    noiseHit(t0+.4,3,'lowpass',500,40,.5,.5,out,true);
  }catch(_){}
}
function sfxBfgZap(vol=1){    // лучи: резкий электрический треск и низкий гул
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(vol);
    noiseHit(t0,.45,'highpass',2500,6000,.9,1,out);
    for(let i=0;i<7;i++)noiseHit(t0+FR()*.35,.04+FR()*.05,'bandpass',3000+FR()*4000,2000,8,.5,out);
    toneHit(t0,.6,'sawtooth',180,50,.5,out);
  }catch(_){}
}
