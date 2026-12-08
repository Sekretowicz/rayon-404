// «Район 404» — тяжёлое оружие пятого слота: базука (ракета со взрывом) и огнемёт (струя огня). Чейнган — обычный автомат (weapons.json), здесь только его значок.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- БАЗУКА ----------
// Ракета летит прямо (rocket.speed_mps), рвётся о стену, человека, машину, кибердемона, врага ада и на конце дальности; взрыв — общий blast() (tank.js).
// ---------- ОГНЕМЁТ ----------
// Пока зажата кнопка, из дула летят огненные сгустки (flame.*): жгут всех на пути, людей поджигают (ignite, fire.js), на стене гаснут и редко оставляют очаг.
// Числа — data/weapons.json › bazooka › rocket и flamethrower › flame, разобраны в WEAPONS.*.rocket / .flame (data.js).
let rockets=[],flameBits=[];                         // ракеты и огненные сгустки в полёте
const ROCKET_COL='#ffb02e',FLAME_COL='#ff7a1c';
function rocketLaunch(x0,y0,a){
  const ca=Math.cos(a),sa=Math.sin(a);
  rockets.push({x:x0,y:y0,dx:ca,dy:sa,left:WEAPONS.bazooka.rocket.range,t:0,z:player.z||0});
  puff(x0,y0,'#d8d8d0',8,3,.5,6);puff(x0-ca*6,y0-sa*6,ROCKET_COL,5,3,.2,5);shake=Math.max(shake,6);sfxRocketShot(1);
}
function rocketBoom(r,x,y){
  const B=WEAPONS.bazooka.rocket;
  blast(x,y,{radius:B.blastR,carDmg:B.blastCar,plDmg:B.blastPl,push:B.push,mobDmg:B.blastMob},true);
}
function flameLaunch(x0,y0,a){
  const wp=WEAPONS.flamethrower,ca=Math.cos(a),sa=Math.sin(a),sp=wp.flame.speed*(.85+R()*.3);
  flameBits.push({x:x0,y:y0,vx:ca*sp,vy:sa*sp,left:wp.flame.range*(.8+R()*.2),t:0,z:player.z||0,a,hit:new Set()});
  sfxFlame(1);
}
// одно попадание сгустка по цели: урон, шанс поджечь; розыск и тревога — не чаще раза в секунду на цель
function flameHit(b,h,x,y){
  const wp=WEAPONS.flamethrower,F=wp.flame,first=!(h._flT>time-1);if(first)h._flT=time;
  plasmaHurt(h,wp.dmg,wp.carDmg,x,y,b.a,first);        // урон и розыск — как у любого выстрела (plasma.js)
  puff(x,y,FLAME_COL,3,2,.3,3);
  if(!h.spec&&!h.cyber&&!h.hmob&&!h.dead&&R()<F.chance)ignite(h,true);
}
function updHeavy(){
  updSpin();
  const k=dt*60,R0=WEAPONS.bazooka&&WEAPONS.bazooka.rocket,F=WEAPONS.flamethrower&&WEAPONS.flamethrower.flame;
  if(R0)for(const r of rockets){r.t+=dt;
    const step=R0.speed*k,res=bulletRay(r.x,r.y,r.dx,r.dy,step+2,false,r.z);
    if(res.hit){rocketBoom(r,res.x,res.y);r.done=true;continue;}
    r.x+=r.dx*step;r.y+=r.dy*step;r.left-=step;
    if(R()<.9*k)puff(r.x-r.dx*5,r.y-r.dy*5,'#a8a8a0',1,.8,.7,3);
    if(R()<.5*k)puff(r.x-r.dx*3,r.y-r.dy*3,ROCKET_COL,1,.6,.2,2.5);
    if(r.left<=0){rocketBoom(r,r.x,r.y);r.done=true;}}
  rockets=rockets.filter(r=>!r.done);
  if(F)for(const b of flameBits){b.t+=dt;
    const n=Math.max(1,Math.ceil(Math.hypot(b.vx,b.vy)*k/5)),sx=b.vx*k/n,sy=b.vy*k/n,rr=F.rad,lvl=p=>Math.abs((p.z||0)-b.z)<1;
    for(let i=0;i<n&&!b.done;i++){
      if(bulletWall(b.x+sx,b.y+sy)){b.done=true;puff(b.x,b.y,FLAME_COL,3,2,.4,4);
        if(R()<F.floor&&fireSites.length<8&&!solidAt(b.x,b.y))fireFromExplosion({x:b.x,y:b.y},true);break;}
      b.x+=sx;b.y+=sy;b.left-=Math.hypot(sx,sy);
      for(const p of peds)if(!p.dead&&!b.hit.has(p)&&lvl(p)&&(p.x-b.x)**2+(p.y-b.y)**2<rr*rr){b.hit.add(p);flameHit(b,p,b.x,b.y);}
      if(!(b.z>.5))for(const c of cars)if(!c.dead&&c!==player.car&&!b.hit.has(c)&&(c.x-b.x)**2+(c.y-b.y)**2<(rr+carRad(c)*.6)**2){b.hit.add(c);flameHit(b,c,b.x,b.y);}
      if(HELLK)for(const m of HELLK.mobs)if(!m.dead&&!b.hit.has(m)&&(m.x-b.x)**2+(m.y-b.y)**2<(rr+m.r)**2){b.hit.add(m);flameHit(b,m,b.x,b.y);}
      if(b.left<=0){b.done=true;break;}}
    if(!b.done&&R()<.3*k)puff(b.x,b.y,FLAME_COL,1,.8,.35,3);}
  flameBits=flameBits.filter(b=>!b.done);
}
function drawHeavy(){
  if(!rockets.length&&!flameBits.length)return;
  ctx.save();ctx.globalCompositeOperation='lighter';
  for(const r of rockets){const g=ctx.createRadialGradient(r.x,r.y,0,r.x,r.y,16);
    g.addColorStop(0,'rgba(255,240,200,.95)');g.addColorStop(.4,'rgba(255,150,40,.6)');g.addColorStop(1,'rgba(255,60,0,0)');
    ctx.strokeStyle='rgba(255,170,60,.5)';ctx.lineWidth=5;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(r.x-r.dx*18,r.y-r.dy*18);ctx.lineTo(r.x,r.y);ctx.stroke();
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(r.x,r.y,16,0,7);ctx.fill();addLight(r.x,r.y,150,[255,160,60],.85);}
  for(const b of flameBits){const f=clamp(b.t/.7,0,1),r=WEAPONS.flamethrower.flame.rad*(.5+f*1.6),g=ctx.createRadialGradient(b.x,b.y,0,b.x,b.y,r*2);
    g.addColorStop(0,`rgba(255,${240-f*120|0},${160-f*140|0},${.9-f*.5})`);g.addColorStop(.5,`rgba(255,${130-f*60|0},20,${.55-f*.35})`);g.addColorStop(1,'rgba(220,40,0,0)');
    ctx.fillStyle=g;ctx.beginPath();ctx.arc(b.x,b.y,r*2,0,7);ctx.fill();
    if(FR()<.15)addLight(b.x,b.y,r*7,[255,140,40],.6);}
  ctx.restore();
}
// ---------- РАСКРУТКА ЧЕЙНГАНА ----------
// Стрельба идёт очередями-фазами (weapons.json › chaingun › spin): фаза 1 — 5 выстрелов по 5 в/с, фаза 2 — 5 выстрелов по 10 в/с, дальше без счёта 20 в/с.
// Зажата гашетка — фазы идут вверх. Отпустили — начатая очередь доделывается до конца, потом фаза ниже (из 2-й — в 1-ю, полные 5 выстрелов), потом стволы
// плавно останавливаются (из полной раскрутки — сначала фаза 2, потом 1). Состояние: player.gsPh (0 — стоят, 1…n — фаза, n+1 — полная), gsN (выстрелов в фазе),
// gsDir (+1 разгон, −1 сбавляют). player.gunSpin — «уровень» раскрутки для звука и блокировки смены оружия (player.spin занят кувырком, player.js).
const spinFull=wp=>wp.spin.stages.length+1;                                         // номер фазы полной раскрутки
const spinRateOf=(wp,ph)=>ph<=wp.spin.stages.length?wp.spin.stages[ph-1].rate:wp.spin.full;
const spinSize=(wp,ph)=>ph<=wp.spin.stages.length?wp.spin.stages[ph-1].n:Infinity;
function spinLevels(wp){if(wp._lv)return wp._lv;let t=0;const lv=[0];            // уровень фазы — середина её очереди во времени; полная раскрутка — всё время разгона
  for(const st of wp.spin.stages){const d=st.n/st.rate;lv.push(t+d/2);t+=d;}lv.push(t);return wp._lv=lv;}
// пока стволы чейнгана крутятся (идёт очередь), оружие не сменить (switchWeapon, подбор ствола в giveWeapon)
const gunLocked=()=>player.gun==='chaingun'&&((player.gsPh||0)>0||(player.gunSpin||0)>0);
// вызывается из fire() на каждый выстрел: пауза до следующего и переход между фазами
function spinStep(wp){
  if(!player.gsPh){player.gsPh=1;player.gsN=0;player.gsDir=1;}
  const iv=1/spinRateOf(wp,player.gsPh);
  if(++player.gsN>=spinSize(wp,player.gsPh)){player.gsN=0;
    if(player.gsDir>0&&player.spinHeld)player.gsPh=Math.min(player.gsPh+1,spinFull(wp));   // держат — следующая фаза вверх
    else{player.gsPh--;player.gsDir=-1;}}                                                  // отпустили — очередь доделана, ступень вниз (из фазы 1 — стоп)
  return iv;
}
function updSpin(){
  const wp=WEAPONS.chaingun;if(!wp||!wp.spin)return;
  const live=state==='play'&&!player.dead,gc=player.weapons.chaingun,held=!!player.spinHeld,m=spinLevels(wp)[spinFull(wp)];
  if(!live||player.crate||player.car||!gc||gc.clip<=0||player.rl>0){player.gsPh=0;player.gsN=0;}   // магазин пуст, перезарядка, машина, смерть — принудительная остановка: уровень спадает за то же время, что и разгон (spin_down_mult)
  if(player.gsPh){
    if(held&&player.gsDir<0)player.gsDir=1;                                                // нажали снова, пока сбавляли — снова вверх
    if(!held&&player.gsPh===spinFull(wp)){player.gsPh--;player.gsN=0;player.gsDir=-1;}     // отпустили на полной раскрутке — сначала фаза 2 в обратном порядке
    if(!held)fire(true);                                                                   // доделываем очередь (cd держит темп)
  }
  const tg=player.gsPh?spinLevels(wp)[player.gsPh]:0,cur=player.gunSpin||0;
  player.gunSpin=player.gsPh?cur+clamp(tg-cur,-dt*3,dt*3):Math.max(0,cur-dt*wp.spin.down);   // за фазой — к её уровню, после остановки — плавное торможение
  sfxSpin(live?player.gunSpin/m:0);
}
// ---------- ЗНАЧКИ (стволом вправо, как у остальных: drawGunIcon в cops.js) ----------
function drawBazookaIcon(g,s,col){g.save();g.scale(s,s);
  g.fillStyle=col||'#4a5a3a';g.fillRect(-12,-3,28,5);                                    // труба
  g.fillStyle=col||'#2a2e22';g.fillRect(-14,-4,4,7);g.fillRect(15,-4.4,4,7.8);           // казённик и раструб
  g.fillRect(-3,2,3,5);g.fillRect(5,-6,2.4,3);                                           // рукоять, прицел
  g.fillStyle=col?'rgba(255,255,255,.3)':ROCKET_COL;g.fillRect(17.5,-2.4,1.6,4.2);       // ракета в стволе
  g.fillStyle='rgba(255,255,255,.2)';g.fillRect(-11,-3,26,1);g.restore();}
function drawFlameIcon(g,s,col){g.save();g.scale(s,s);
  g.fillStyle=col||'#7a2a1c';g.beginPath();g.arc(-9,0,5.2,0,7);g.fill();                  // баллон
  g.fillStyle=col||'#2a2a2e';g.fillRect(-5,-1.4,18,2.8);g.fillRect(-3,1.4,3,5);           // шланг-ствол, рукоять
  g.fillRect(11,-2.6,5,5.2);                                                              // сопло
  g.fillStyle=col?'rgba(255,255,255,.35)':FLAME_COL;g.beginPath();g.moveTo(16,0);g.lineTo(21,-2);g.lineTo(19,0);g.lineTo(21,2);g.closePath();g.fill();   // язычок пламени
  g.fillStyle='rgba(255,255,255,.22)';g.fillRect(-11,-3.5,6,1.2);g.restore();}
function drawChaingunIcon(g,s,col){g.save();g.scale(s,s);
  g.fillStyle=col||'#3b3f46';g.fillRect(-10,-3.5,12,7);g.fillRect(-4,3.5,3,4);            // кожух, рукоять
  g.fillStyle=col||'#1d1d21';for(let i=-2;i<=2;i+=2)g.fillRect(2,i-.5,16,1.5);            // пучок стволов
  g.fillStyle=col||'#555a63';g.fillRect(8,-3.4,2.4,6.8);g.fillRect(16,-3.4,2,6.8);        // хомуты
  g.fillStyle=col?'rgba(255,255,255,.3)':'#c9a33a';g.fillRect(-9,-5.4,8,2);               // лента патронов
  g.fillStyle='rgba(255,255,255,.2)';g.fillRect(-9,-3.5,10,1);g.restore();}
// ---------- ЗВУК ----------
let SPIN_V=null;   // голос вращения стволов: пила через фильтр, вторая — на октаву выше, и «трещотка» — громкость пульсирует с частотой прохода стволов
function sfxSpin(f){   // f — 0…1, насколько раскручены; 0 — тишина
  if(!SPIN_V){if(f<=0)return;try{audio();
    const o1=AC.createOscillator(),o2=AC.createOscillator(),lp=AC.createBiquadFilter(),g=AC.createGain(),lfo=AC.createOscillator(),lg=AC.createGain(),mix=AC.createGain();
    o1.type='sawtooth';o2.type='square';lp.type='lowpass';lp.Q.value=2;g.gain.value=0;mix.gain.value=1;lfo.type='sine';lg.gain.value=0;
    o1.connect(lp);const o2g=AC.createGain();o2g.gain.value=.35;o2.connect(o2g);o2g.connect(lp);lp.connect(mix);
    lfo.connect(lg);lg.connect(g.gain);mix.connect(g);g.connect(AC.destination);o1.start();o2.start();lfo.start();   // лфо качает громкость вокруг базового уровня
    SPIN_V={o1,o2,lp,g,lfo,lg};}catch(_){return;}}
  const V=SPIN_V,now=AC.currentTime,fr=45+f*f*210,vol=f<=.001?0:.1+.12*f;
  V.o1.frequency.setTargetAtTime(fr,now,.05);V.o2.frequency.setTargetAtTime(fr*2,now,.05);
  V.lp.frequency.setTargetAtTime(250+f*1500,now,.05);
  V.lfo.frequency.setTargetAtTime(6+f*50,now,.05);                                    // частота прохода стволов растёт с раскруткой
  V.g.gain.setTargetAtTime(vol,now,.06);V.lg.gain.setTargetAtTime(vol*.35,now,.06);
}
function sfxRocketShot(vol=1){   // пуск: удар вышибного заряда, низкий гул, нарастающий рёв двигателя, длинный хвост-эхо
  try{audio();const t0=AC.currentTime+.004,out=crunchOut(vol*1.3);
    noiseHit(t0,.05,'highpass',1200,1200,.7,1.2,out);                         // хлопок заряда
    toneHit(t0,.55,'sine',95,22,2.2,out);toneHit(t0,.25,'triangle',240,45,.7,out);   // бас: удар в грудь
    noiseHit(t0+.02,1.3,'lowpass',2600,120,.7,1.5,out);                       // обратная струя: раскат
    noiseHit(t0+.08,1.1,'bandpass',500,2600,1.6,.55,out);                     // двигатель: рёв нарастает вслед ракете
    toneHit(t0+.05,.9,'sawtooth',70,190,.28,out);                             // гудение ракетного заряда
    noiseHit(t0+.1,2.0,'lowpass',800,70,.4,.28,out);                          // хвост: эхо по дворам
  }catch(_){}
}
// струя огнемёта — один непрерывный звук, а не щелчок на выстрел: шипение + гул пламени + гудение горелки, чуть «дышит».
// Пока выстрелы идут (flameLaunch зовёт sfxFlame), громкость держится; через FLAME_HOLD с после последнего — плавно стихает, потом узлы снимаются
const FLAME_HOLD=.14;
let flameLoop=null,flameKill=0;
function flameLoopStart(){
  const buf=AC.createBuffer(1,AC.sampleRate*2|0,AC.sampleRate),d=buf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=FR()*2-1;
  const src=AC.createBufferSource();src.buffer=buf;src.loop=true;
  const master=AC.createGain();master.gain.value=0;master.connect(AC.destination);
  const band=(type,f,q,g)=>{const fl=AC.createBiquadFilter(),gn=AC.createGain();fl.type=type;fl.frequency.value=f;fl.Q.value=q;gn.gain.value=g;src.connect(fl);fl.connect(gn);gn.connect(master);return gn;};
  band('highpass',2600,.5,.16);band('bandpass',1400,.6,.26);                  // шипение и «ш-ш» струи
  const rumble=band('lowpass',300,.7,.6);                                    // гул пламени
  const lfo=AC.createOscillator(),lg=AC.createGain();lfo.frequency.value=7;lg.gain.value=.18;lfo.connect(lg);lg.connect(rumble.gain);   // «дыхание» гула
  const hum=AC.createOscillator(),hg=AC.createGain();hum.type='sine';hum.frequency.value=60;hg.gain.value=.2;hum.connect(hg);hg.connect(master);
  const hum2=AC.createOscillator(),hg2=AC.createGain();hum2.type='triangle';hum2.frequency.value=121;hg2.gain.value=.05;hum2.connect(hg2);hg2.connect(master);
  const nodes=[src,lfo,hum,hum2];nodes.forEach(n=>n.start());
  return{master,nodes};
}
function sfxFlame(vol=1){
  try{audio();const now=AC.currentTime;
    if(!flameLoop)flameLoop=flameLoopStart();
    const g=flameLoop.master.gain;g.cancelScheduledValues(now);g.setTargetAtTime(.5*vol,now,.04);g.setTargetAtTime(0,now+FLAME_HOLD,.06);   // подхватить и снова стихать, если выстрелов больше не будет
    clearTimeout(flameKill);flameKill=setTimeout(()=>{if(!flameLoop)return;for(const n of flameLoop.nodes){try{n.stop();}catch(_){}}try{flameLoop.master.disconnect();}catch(_){}flameLoop=null;},(FLAME_HOLD+.6)*1000);
  }catch(_){}
}
function sfxChaingun(vol=1){   // очередь: тугой «бух-бух» с металлическим лязгом затвора; тяжелее автомата
  try{audio();const t0=AC.currentTime+.003,out=crunchOut(vol*.9);
    noiseHit(t0,.03,'highpass',2000,2000,.8,1.0,out);                         // удар бойка
    noiseHit(t0,.11,'lowpass',4200,260,.9,1.3,out);                           // выстрел
    toneHit(t0,.09,'sine',150,38,1.2,out);                                    // бас на каждый выстрел
    toneHit(t0+.012,.04,'square',1800,900,.12,out);                           // лязг
  }catch(_){}
}
