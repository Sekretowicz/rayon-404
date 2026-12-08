// «Район 404» — плазмомёт (слот 4, рядом с автоматом): быстрые сгустки плазмы вместо пуль.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ПЛАЗМОМЁТ ----------
// Автоматический: пока зажата кнопка, летят сгустки (скорость bolt_speed_mps). Сгусток рвётся о стену, человека, машину, кибердемона или врага ада
// и на конце дальности; в точке попадания — разлёт плазмы радиуса splash_radius_m. Числа — data/weapons.json › plasma › plasma, разобраны в WEAPONS.plasma.plasma (data.js).
let plasmaBolts=[],plasmaSplats=[];                  // сгустки в полёте; вспышки разлёта (рисуются, пока не погаснут)
const PLASMA_COL='#4fd8ff';
function plasmaLaunch(x0,y0,a){
  const wp=WEAPONS.plasma,B=wp.plasma,ca=Math.cos(a),sa=Math.sin(a);
  plasmaBolts.push({x:x0,y:y0,dx:ca,dy:sa,left:wp.range,t:0,z:player.z||0});
  puff(x0,y0,PLASMA_COL,3,2,.15,3);sfxPlasma(1);
}
// по человеку попали: звёзды, тревога банды и военной части (плазма, огнемёт, фриз)
function pedShotAlarm(hit){
  if(!hit.bandit&&!(hit.gang&&hit.angry)){addWanted(hit.cop?.6:.25);if(hit.cop)wantedAtLeast(2);}if(hit.gang)gangAlert(hit.x,hit.y,hit.fac);if(hit.soldier)soldierAlarm(hit);
}
// урон одной цели: человек, машина, кибердемон или враг ада; a — направление сгустка; first — прямое попадание (даёт звёзды и тревогу)
function plasmaHurt(hit,dmg,carDmg,x,y,a,first){
  if(hit.cyber){cyberHurt(dmg,x,y);return;}                                   // кибердемон (cyberdemon.js)
  if(hit.hmob){hellHurt(hit,dmg,x,y,a);return;}                               // враг ада (hell.js)
  if(hit.spec){damageCar(hit,carDmg,true,'bullet');puff(x,y,PLASMA_COL,4,3,.2,2);
    if(first){if(hit.police&&(hit.driver==='ai'||hit.copsOut)){addWanted(.4);wantedAtLeast(2);}if(hit.gang)gangAlert(hit.x,hit.y,hit.fac);}return;}
  hit.hp-=dmg;puff(x,y,'#9e1414',5,2.5,.3,3);                                  // человек
  if(first)pedShotAlarm(hit);
  if(hit.hp<=0)killPed(hit,true,Math.cos(a)*2.5,Math.sin(a)*2.5);
  else if(!hit.cop&&!hit.bandit&&!hit.gang){hit.flee=6;hit.fx=player.x;hit.fy=player.y;}
}
// сгусток попал: r — результат bulletRay; прямой урон и разлёт вокруг
function plasmaImpact(b,r){
  const wp=WEAPONS.plasma,B=wp.plasma,a=Math.atan2(b.dy,b.dx),x=r.x,y=r.y;
  if(r.hit==='wall'){if(r.obj)shootObject(r.obj,wp.dmg,a,true);}
  else plasmaHurt(r.hit,wp.dmg,wp.carDmg,x,y,a,true);
  plasmaSplats.push({x,y,life:.22,ml:.22});puff(x,y,PLASMA_COL,6,3,.3,3);puff(x,y,'#e6fbff',2,1.5,.15,2);
  const R2=B.splashR*B.splashR,lvl=p=>Math.abs((p.z||0)-b.z)<1;
  if(B.splashR>0){
    for(const p of peds)if(!p.dead&&p!==r.hit&&lvl(p)&&(p.x-x)**2+(p.y-y)**2<R2)plasmaHurt(p,wp.dmg*B.splashDmg,0,p.x,p.y,a,false);
    if(!(b.z>.5))for(const c of cars)if(!c.dead&&c!==r.hit&&c!==player.car&&(c.x-x)**2+(c.y-y)**2<R2)plasmaHurt(c,0,wp.carDmg*B.splashCar,c.x,c.y,a,false);
    if(HELLK)for(const m of HELLK.mobs)if(!m.dead&&m!==r.hit&&(m.x-x)**2+(m.y-y)**2<(B.splashR+m.r)**2)plasmaHurt(m,wp.dmg*B.splashDmg,0,m.x,m.y,a,false);}
  sfxPlasmaHit(sfxVol(x,y,700,.1));
}
function updPlasma(){
  const k=dt*60,B=WEAPONS.plasma&&WEAPONS.plasma.plasma;if(!B)return;
  for(const b of plasmaBolts){b.t+=dt;
    const step=B.speed*k,r=bulletRay(b.x,b.y,b.dx,b.dy,step+2,false,b.z);   // луч на длину шага этого кадра: не пролетит сквозь цель
    if(r.hit){plasmaImpact(b,r);b.done=true;continue;}
    b.x+=b.dx*step;b.y+=b.dy*step;b.left-=step;
    if(R()<.12*k)puff(b.x,b.y,PLASMA_COL,1,1,.15,2);
    if(b.left<=0){puff(b.x,b.y,PLASMA_COL,4,2,.2,2);b.done=true;}}
  plasmaBolts=plasmaBolts.filter(b=>!b.done);
  for(const s of plasmaSplats)s.life-=dt;plasmaSplats=plasmaSplats.filter(s=>s.life>0);
}
function drawPlasma(){
  if(!plasmaBolts.length&&!plasmaSplats.length)return;
  const B=WEAPONS.plasma.plasma;
  ctx.save();ctx.globalCompositeOperation='lighter';
  for(const b of plasmaBolts){const r=B.rad*(1+.15*Math.sin(b.t*50)),tl=B.speed*1.2;   // tl — длина светящегося хвоста
    ctx.strokeStyle='rgba(60,190,255,.4)';ctx.lineWidth=r*1.2;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(b.x-b.dx*tl,b.y-b.dy*tl);ctx.lineTo(b.x,b.y);ctx.stroke();
    const g=ctx.createRadialGradient(b.x,b.y,0,b.x,b.y,r*3);
    g.addColorStop(0,'rgba(240,252,255,.95)');g.addColorStop(.35,'rgba(90,215,255,.75)');g.addColorStop(1,'rgba(30,120,255,0)');
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(b.x,b.y,r*3,0,7);ctx.fill();
    addLight(b.x,b.y,B.rad*16,[80,200,255],.8);}
  for(const s of plasmaSplats){const f=s.life/s.ml,r=B.splashR*(1.2-f*.5),g=ctx.createRadialGradient(s.x,s.y,0,s.x,s.y,r);
    g.addColorStop(0,`rgba(220,248,255,${f*.8})`);g.addColorStop(.5,`rgba(70,200,255,${f*.5})`);g.addColorStop(1,'rgba(30,120,255,0)');
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(s.x,s.y,r,0,7);ctx.fill();addLight(s.x,s.y,r*2.5,[80,200,255],f*.7);}
  ctx.restore();
}
// значок плазмомёта стволом вправо: угловатый корпус, светящийся бак и излучатель; ~30×12 при s=1
function drawPlasmaIcon(g,s,col){g.save();g.scale(s,s);
  g.fillStyle=col||'#2a3340';g.beginPath();g.moveTo(-14,-3);g.lineTo(-7,-3.5);g.lineTo(-7,2);g.lineTo(-14,3.5);g.closePath();g.fill();   // приклад
  g.fillRect(-7,-3.5,16,6);g.fillRect(-4,2,3,5);                                                                               // корпус, рукоять
  g.fillStyle=col||'#3b4b5e';g.fillRect(9,-2.6,7,4.2);                                                                         // излучатель
  g.fillStyle=col?'rgba(255,255,255,.35)':PLASMA_COL;g.fillRect(-3,-2.2,10,2);g.fillRect(16,-1.8,2.2,3.2);                      // светящийся бак и дуло
  g.fillStyle='rgba(255,255,255,.2)';g.fillRect(-6,-3.5,14,1);g.restore();}
// ---------- ЗВУК ----------
function sfxPlasma(vol=1){   // выстрел: короткий «пью» падающего тона и электрический шорох
  try{audio();const t0=AC.currentTime+.003,out=AC.createGain();out.gain.value=.5*vol;out.connect(AC.destination);
    toneHit(t0,.14,'sawtooth',1500+FR()*200,280,.35,out);toneHit(t0,.1,'square',700,180,.08,out);
    noiseHit(t0,.08,'bandpass',3500,2000,3,.25,out);
  }catch(_){}
}
function sfxPlasmaHit(vol=1){   // попадание: сочный «шлёп» плазмы
  try{audio();const t0=AC.currentTime+.003,out=AC.createGain();out.gain.value=.55*vol;out.connect(AC.destination);
    toneHit(t0,.16,'sine',320,60,.6,out);noiseHit(t0,.14,'bandpass',2400,700,1.5,.45,out);
  }catch(_){}
}
