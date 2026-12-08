// «Район 404» — фриз (слот 5): струя холода на основе огнемёта.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ФРИЗ ----------
// Пока зажата кнопка, из дула летят сгустки холода. Каждое попадание добавляет цели «озноб» (chill), на единице она замерзает (frozen — секунд до оттаивания).
// Озябший человек двигается медленнее. Замороженный стоит статуей и разбивается от любого урона; машина встаёт, враг ада не ходит и не бьёт (боссы не мёрзнут).
// Холод гасит горящих людей и очаги на земле, огонь — растапливает лёд. Числа — data/weapons.json › freezer › freeze (WEAPONS.freezer.freeze, data.js).
let frostBits=[];                                    // сгустки холода в полёте
const FROST_COL='#bfeaff';
function freezeLaunch(x0,y0,a){
  const F=WEAPONS.freezer.freeze,sp=F.speed*(.85+R()*.3);
  frostBits.push({x:x0,y:y0,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,left:F.range*(.8+R()*.2),t:0,z:player.z||0,hit:new Set()});
  sfxFreeze();
}
// озноб цели; на единице — замёрзла. Уже замёрзшей холод продлевает лёд
function chillAdd(o,add,dur){
  if(o.frozen>0){o.frozen=dur;return false;}
  o.chill=(o.chill||0)+add;if(o.chill<1)return false;
  o.chill=0;o.frozen=dur;puff(o.x,o.y,'#ffffff',8,2,.5,4);return true;
}
function thaw(o){if(o.frozen>0){puff(o.x,o.y,'#e6edf2',6,2,.8,5);o.frozen=0;}o.chill=0;}
// одно попадание сгустка; розыск и тревога — не чаще раза в секунду на цель.
// N — своя сила озноба {ped,car} для капли азота пожарной машины (water.js); сроки заморозки — те же, что у фриза.
// За копов и их машины азот из пожарной звёзд не даёт (ручной фриз — даёт)
function freezeHit(h,x,y,N){
  const F=WEAPONS.freezer.freeze,P=N||F,first=!(h._frT>time-1);if(first)h._frT=time;
  if(!N)puff(x,y,FROST_COL,2,1.5,.3,2.5);                  // капель много — свои брызги рисует water.js
  if(h.hmob){if(h!==HELLK.boss&&h.type!=='baron'){hellWake(h);chillAdd(h,F.mob,F.mobS);}return;}   // боссы ада не мёрзнут
  if(h.spec){chillAdd(h,P.car,F.carS);
    if(first){if(!N&&h.police&&(h.driver==='ai'||h.copsOut)){addWanted(.4);wantedAtLeast(2);}if(h.gang)gangAlert(h.x,h.y,h.fac);}return;}
  douse(h);if(h.actor||h.patient||h.ffVictim||h.noFreeze)return;       // актёры, пациенты и пострадавшие из заданий не мёрзнут (пожарного — только потушить)
  const was=h.frozen>0;
  if(first&&!was){if(!(N&&h.cop))pedShotAlarm(h);        // розыск и тревога — как у любого выстрела (plasma.js)
    else if(h.soldier)soldierAlarm(h);}                    // азот по копам звёзд не даёт; солдаты на базе всё равно поднимаются
  if(!h.cop&&!h.bandit&&!h.gang){h.flee=6;h.fx=player.x;h.fy=player.y;}   // не домёрз или оттаял — убегает
  if(chillAdd(h,P.ped,F.pedS)){leaveChat(h);h.iceHp=h.hp;h.gest=0;h.punch=0;h.flash=0;}
}
// замороженный человек (из updPed): стоит; потерял здоровье — разбился
function frozenPed(p){if(p.hp<p.iceHp)killPed(p,true,0,0);return true;}
// убит замороженным (из killPed): осколки льда вместо тела и крови
function shatterPed(p){
  p.frozen=0;p.burn=0;p.shattered=true;
  puff(p.x,p.y,FROST_COL,18,4,.7,3.5);puff(p.x,p.y,'#ffffff',10,3,.5,2.5);
  sfxShatter(sfxVol(p.x,p.y,700,.1));
}
function updFreeze(){
  const k=dt*60,F=WEAPONS.freezer&&WEAPONS.freezer.freeze;if(!F)return;
  // оттаивание и сход озноба
  const melt=o=>{if(o.frozen>0){o.frozen-=dt;if(o.frozen<=0){o.frozen=0;puff(o.x,o.y,'#9ecbff',6,1.5,.6,3);}}else if(o.chill>0)o.chill=Math.max(0,o.chill-F.decay*dt);};
  for(const p of peds)if(!p.dead)melt(p);
  for(const c of cars){if(c.dead){c.frozen=0;c.chill=0;continue;}
    melt(c);if(c.frozen>0){c.vx*=Math.pow(.85,k);c.vy*=Math.pow(.85,k);}}
  if(HELLK)for(const m of HELLK.mobs)if(!m.dead)melt(m);
  // полёт сгустков
  for(const b of frostBits){b.t+=dt;
    const n=Math.max(1,Math.ceil(Math.hypot(b.vx,b.vy)*k/5)),sx=b.vx*k/n,sy=b.vy*k/n,rr=F.rad,lvl=p=>Math.abs((p.z||0)-b.z)<1;
    for(let i=0;i<n&&!b.done;i++){
      if(bulletWall(b.x+sx,b.y+sy)){b.done=true;puff(b.x,b.y,FROST_COL,3,2,.4,3);break;}
      b.x+=sx;b.y+=sy;b.left-=Math.hypot(sx,sy);
      for(const p of peds)if(!p.dead&&!b.hit.has(p)&&lvl(p)&&(p.x-b.x)**2+(p.y-b.y)**2<rr*rr){b.hit.add(p);freezeHit(p,b.x,b.y);}
      if(!(b.z>.5)){
        for(const c of cars)if(!c.dead&&c!==player.car&&!heliAir(c)&&!b.hit.has(c)&&(c.x-b.x)**2+(c.y-b.y)**2<(rr+carRad(c)*.6)**2){b.hit.add(c);freezeHit(c,b.x,b.y);}
        for(const f of flames)if(f.life>0&&!b.hit.has(f)&&(f.x-b.x)**2+(f.y-b.y)**2<(rr+f.r)**2){b.hit.add(f);f.hp-=.1;if(f.hp<=0){f.life=0;puff(f.x,f.y,'#e6edf2',8,2.5,1.2,9);}}}
      if(HELLK)for(const m of HELLK.mobs)if(!m.dead&&!b.hit.has(m)&&(m.x-b.x)**2+(m.y-b.y)**2<(rr+m.r)**2){b.hit.add(m);freezeHit(m,b.x,b.y);}
      if(b.left<=0){b.done=true;break;}}
    if(!b.done&&R()<.2*k)puff(b.x,b.y,'#ffffff',1,.8,.35,1.8);}
  frostBits=frostBits.filter(b=>!b.done);
}
// ледяная глыба вокруг цели: гранёный многоугольник rx×ry под углом a; перед оттаиванием бледнеет
function iceBlock(x,y,rx,ry,a,left){
  ctx.save();ctx.translate(x,y);ctx.rotate(a);ctx.globalAlpha=clamp(left,.35,1);
  ctx.fillStyle='rgba(150,215,255,.45)';ctx.strokeStyle='rgba(235,250,255,.9)';ctx.lineWidth=1.2;
  ctx.beginPath();for(let i=0;i<8;i++){const q=(i+.5)*PI/4,j=i%2?1:1.14;ctx.lineTo(Math.cos(q)*rx*j,Math.sin(q)*ry*j);}ctx.closePath();ctx.fill();ctx.stroke();
  ctx.strokeStyle='rgba(255,255,255,.65)';ctx.beginPath();ctx.moveTo(-rx*.6,-ry*.15);ctx.lineTo(-rx*.1,-ry*.6);ctx.moveTo(rx*.15,ry*.55);ctx.lineTo(rx*.55,ry*.1);ctx.stroke();   // блики
  ctx.restore();
}
function drawFreeze(){
  for(const c of cars)if(c.frozen>0&&!c.dead&&!c.sink)iceBlock(c.x,c.y,c.spec.w*.54,c.spec.h*.62,c.a,c.frozen);
  for(const p of peds)if(p.frozen>0&&!p.dead)iceBlock(p.x,p.y,8,8,p.a,p.frozen);
  if(HELLK)for(const m of HELLK.mobs)if(m.frozen>0&&!m.dead)iceBlock(m.x,m.y,m.r*1.1,m.r*1.1,m.a,m.frozen);
  if(!frostBits.length)return;
  ctx.save();                                       // обычное наложение: от «lighter» струя выгорала в белое пятно
  for(const b of frostBits){const f=clamp(b.t/.7,0,1),r=WEAPONS.freezer.freeze.rad*(.5+f*1.6),g=ctx.createRadialGradient(b.x,b.y,0,b.x,b.y,r*2);
    g.addColorStop(0,`rgba(235,250,255,${.8-f*.45})`);g.addColorStop(.5,`rgba(110,190,255,${.4-f*.25})`);g.addColorStop(1,'rgba(40,110,220,0)');
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(b.x,b.y,r*2,0,7);ctx.fill();}
  ctx.restore();
}
// значок стволом вправо (drawGunIcon в cops.js)
function drawFreezerIcon(g,s,col){g.save();g.scale(s,s);
  g.fillStyle=col||'#2f6f9e';g.beginPath();g.arc(-9,0,5.2,0,7);g.fill();                    // баллон с хладагентом
  g.fillStyle=col||'#c4d2dc';g.fillRect(-5,-1.4,18,2.8);g.fillRect(-3,1.4,3,5);             // трубка, рукоять
  g.fillStyle=col||'#7fa8c4';g.fillRect(11,-2.6,5,5.2);                                     // сопло
  g.strokeStyle=col?'rgba(255,255,255,.35)':FROST_COL;g.lineWidth=1;g.beginPath();          // снежинка у сопла
  for(let i=0;i<3;i++){const a=i*PI/3,dx=Math.cos(a)*3,dy=Math.sin(a)*3;g.moveTo(19.5-dx,-dy);g.lineTo(19.5+dx,dy);}g.stroke();
  g.fillStyle='rgba(255,255,255,.25)';g.fillRect(-11,-3.5,6,1.2);g.restore();}
// ---------- ЗВУК ----------
// струя — непрерывное высокое шипение (как у огнемёта, но без гула), держится, пока идут выстрелы
let frostLoop=null,frostKill=0;
function sfxFreeze(){
  try{audio();const now=AC.currentTime;
    if(!frostLoop){const buf=AC.createBuffer(1,AC.sampleRate*2|0,AC.sampleRate),d=buf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=FR()*2-1;
      const src=AC.createBufferSource(),hp=AC.createBiquadFilter(),bp=AC.createBiquadFilter(),bg=AC.createGain(),master=AC.createGain();
      src.buffer=buf;src.loop=true;hp.type='highpass';hp.frequency.value=3800;bp.type='bandpass';bp.frequency.value=2200;bp.Q.value=4;bg.gain.value=.7;master.gain.value=0;
      src.connect(hp);hp.connect(master);src.connect(bp);bp.connect(bg);bg.connect(master);master.connect(AC.destination);src.start();
      frostLoop={src,master};}
    const g=frostLoop.master.gain;g.cancelScheduledValues(now);g.setTargetAtTime(.22,now,.04);g.setTargetAtTime(0,now+.14,.06);
    clearTimeout(frostKill);frostKill=setTimeout(()=>{if(!frostLoop)return;try{frostLoop.src.stop();frostLoop.master.disconnect();}catch(_){}frostLoop=null;},750);
  }catch(_){}
}
function sfxShatter(vol=1){   // лёд разлетелся: хруст и звон осколков
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(vol);
    noiseHit(t0,.09,'highpass',2500,2500,.8,1,out);toneHit(t0,.12,'sine',180,60,.7,out);
    for(let i=0;i<8;i++)noiseHit(t0+FR()*.28,.04+FR()*.07,'bandpass',4000+FR()*4000,4000,11,.15+FR()*.2,out);
  }catch(_){}
}
