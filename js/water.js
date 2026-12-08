// «Район 404» — лафетный ствол пожарной машины: струя по курсору, тушение, напор.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ВОДА ----------
// Ствол есть у машин с water_cannon в data/vehicles.json. За рулём: ствол поворачивается к курсору
// (не дальше arc в каждую сторону), ЛКМ — лить; дальность струи = расстояние до курсора (от min до range).
// Вода бесконечная. Капли летят и упираются в первое препятствие: стену, машину, человека.
// Награда пожарного (player.nitro, jobs.json › rewards): у машины игрока вместо воды жидкий азот — тушит и замораживает (freeze.js).
const FIRE_NZ={x:-8.5,len:12};      // где стоит лафет (от центра машины вдоль корпуса) и длина ствола, px
const DROPS_PER_FRAME=4,DROP_LIFE=.5;
let drops=[];
// конец ствола в мировых координатах и куда он смотрит
function fireNozzle(c){
  const a=c.a+(c.nz||0),bx=c.x+Math.cos(c.a)*FIRE_NZ.x,by=c.y+Math.sin(c.a)*FIRE_NZ.x;
  return{x:bx+Math.cos(a)*FIRE_NZ.len,y:by+Math.sin(a)*FIRE_NZ.len,a,bx,by};}
const hoseCar=()=>{const c=drivenCar();return c&&c.spec.water&&!c.dead&&c.burnT<0?c:null;};
function carAt(x,y,skip){
  for(const c of cars){if(c===skip||c.dead)continue;   // над остовом струя перелетает — тушить огонь вокруг него
const dx=x-c.x,dy=y-c.y;if(dx*dx+dy*dy>2500)continue;
    const ca=Math.cos(c.a),sa=Math.sin(c.a),lx=dx*ca+dy*sa,ly=-dx*sa+dy*ca;
    if(Math.abs(lx)<c.spec.w/2&&Math.abs(ly)<c.spec.h/2)return c;}
  return null;}
function splash(x,y,n=2,ice=false){puff(x,y,ice?'#ffffff':'#bfe2ff',n,2.2,.35,3);}
function putOutCar(c,src){
  c.burnT=-1;c.wet=0;c.hp=Math.max(c.hp,c.spec.hp*.08);puff(c.x,c.y,'#e6edf2',14,3,1.1,10);
  if(src===player.car)toast(t('toast.fire_out'),'#9ecbff',1.6);
}
// капля попала в машину: толкает её, горящую понемногу тушит; азот копит озноб, замёрзшая гаснет сразу
function wetCar(c,d,W,src){
  const v=Math.hypot(d.vx,d.vy)||1,f=W.carPush/DROPS_PER_FRAME/c.spec.mass;
  c.vx+=d.vx/v*f;c.vy+=d.vy/v*f;
  if(c.burnT>0&&!c.dead){c.wet=(c.wet||0)+1/(DROPS_PER_FRAME*60);
    if(c.wet>=W.ext)putOutCar(c,src);}
  if(d.nitro&&!c.dead&&!heliAir(c)){freezeHit(c,d.x,d.y,W.nitro);if(c.frozen>0&&c.burnT>0)putOutCar(c,src);}
}
// капля попала в человека: сносит; копы и бандиты сбиваются с прицела, прохожие убегают
function wetPed(p,d,W,src){
  if(d.nitro){freezeHit(p,d.x,d.y,W.nitro);return;}   // азот не сносит: гасит и замораживает
  const v=Math.hypot(d.vx,d.vy)||1;moveCircle(p,d.vx/v*W.pedPush,d.vy/v*W.pedPush,4.5);douse(p);
  const fresh=!(p.wetT>time);p.wetT=time+1.5;
  if(p.cop||p.bandit||(p.gang&&p.angry)){p.cd=Math.max(p.cd||0,.6);p.aim=false;}
  if(fresh){if(p.cop&&src===player.car)addWanted(.4);
    else if(p.gang&&src===player.car)gangAlert(p.x,p.y,p.fac);
    else if(!p.cop&&!p.bandit&&!p.gang){p.flee=3+R()*2;p.fx=src.x;p.fy=src.y;}}
}
// повернуть ствол к точке (wx,wy) и, если on, лить туда: дальность = расстояние до точки (от min до range)
function aimHose(c,wx,wy,on){
  const W=c.spec.water,n=fireNozzle(c),ta=wx===null?0:clamp(angDiff(Math.atan2(wy-n.by,wx-n.bx),c.a),-W.arc,W.arc);
  if(wx!==null)c.hoseR=clamp(Math.hypot(wx-n.bx,wy-n.by)-FIRE_NZ.len,W.min,W.range);
  const mx=W.turn*dt;c.nz=(c.nz||0)+clamp(ta-(c.nz||0),-mx,mx);
  c.spray=!!on&&wx!==null&&Math.abs(ta-c.nz)<.6;            // пока ствол не довернулся — не льём мимо
  if(c.spray){const m=fireNozzle(c),nitro=c===player.car&&player.nitro&&!!W.nitro;
    if(nitro)sfxFreeze();
    for(let i=0;i<DROPS_PER_FRAME;i++){const a=m.a+(R()-.5)*.08,L=DROP_LIFE*(.9+R()*.2),v=c.hoseR*(.98+R()*.08)/(L*60);   // долетает до hoseR (чуть дальше-ближе)
      drops.push({x:m.x,y:m.y,vx:Math.cos(a)*v+c.vx,vy:Math.sin(a)*v+c.vy,t:0,life:L,src:c,nitro});}}
}
function updWater(){
  for(const c of cars){if(!c.spec.water)continue;c.siren=(!!c.goal||(c===player.car&&!!c.sirenUser))&&!c.dead;   // едет на вызов — мигалки сами; у игрока — как включил (Shift, horn.js)
    if(c===player.car)continue;
    if(c.hoseAt&&c.hoseAt.life>0&&!c.dead)aimHose(c,c.hoseAt.x,c.hoseAt.y,true);     // пожарные тушат очаг
    else{c.hoseAt=null;aimHose(c,null,null,false);}}
  const c=state==='play'?hoseCar():null;
  if(c){if(CMD.fire||CMD.aim)aimHose(c,CMD.wx,CMD.wy,CMD.fire);else aimHose(c,null,null,false);}
  else if(player.car&&player.car.spec.water)player.car.spray=false;
  let hiss=0;                                        // шипение — одно на все стволы, по самому громкому; у азота свой звук (sfxFreeze)
  for(const h of cars)if(h.spray&&h.spec.water&&!(h===player.car&&player.nitro))hiss=Math.max(hiss,h===player.car?1:sfxVol(h.x,h.y,700,0));
  if(hiss>.02)sfxWater(hiss);
  const k=dt*60;
  for(const d of drops){d.t+=dt;d.x+=d.vx*k;d.y+=d.vy*k;const W=d.src.spec.water;
    if(bulletWall(d.x,d.y)){splash(d.x-d.vx*k,d.y-d.vy*k,2,d.nitro);d.t=d.life;continue;}
    const hc=carAt(d.x,d.y,d.src);if(hc){wetCar(hc,d,W,d.src);if(R()<.3)splash(d.x,d.y,1,d.nitro);d.t=d.life;continue;}
    const land=d.t>=d.life,r2=land?196:81;          // в полёте задевает рядом с каплей, при падении — брызги шире
    if(!player.car&&!player.up&&state==='play'&&(player.x-d.x)**2+(player.y-d.y)**2<r2){douse(player);const v=Math.hypot(d.vx,d.vy)||1;moveCircle(player,d.vx/v*W.pedPush*.5,d.vy/v*W.pedPush*.5,5,true);d.t=d.life;continue;}
    let hit=false;for(const p of peds)if(!p.dead&&!p.up&&(p.x-d.x)**2+(p.y-d.y)**2<r2){wetPed(p,d,W,d.src);hit=true;break;}
    if(hit){if(R()<.3)splash(d.x,d.y,1,d.nitro);d.t=d.life;continue;}
    if(land){if(waterOnFlame(d.x,d.y))splash(d.x,d.y,1,d.nitro);else if(R()<.15)splash(d.x,d.y,1,d.nitro);}}
  drops=drops.filter(d=>d.t<d.life);
}
function drawWater(){
  for(const d of drops){const q=d.t/d.life;
    ctx.fillStyle=(d.nitro?'rgba(225,246,255,':'rgba(150,205,255,')+(.75*(1-q))+')';ctx.beginPath();ctx.arc(d.x,d.y,1+q*(d.nitro?5:3.5),0,7);ctx.fill();   // азот — белый и клубится шире
    if(q<.25){ctx.fillStyle='rgba(235,248,255,.8)';ctx.fillRect(d.x-.6,d.y-.6,1.2,1.2);}}
}
// ---------- ЗВУК ----------
// «пшшш» струи: зацикленный шум без файлов, держится, пока идут вызовы, и сам затихает
let waterLoop=null,waterKill=0;
function sfxWater(vol=1){
  try{audio();const now=AC.currentTime;
    if(!waterLoop){const buf=AC.createBuffer(1,AC.sampleRate*2|0,AC.sampleRate),d=buf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=FR()*2-1;
      const src=AC.createBufferSource(),hp=AC.createBiquadFilter(),lp=AC.createBiquadFilter(),master=AC.createGain();
      src.buffer=buf;src.loop=true;hp.type='highpass';hp.frequency.value=900;lp.type='lowpass';lp.frequency.value=6000;master.gain.value=0;
      src.connect(hp);hp.connect(lp);lp.connect(master);master.connect(AC.destination);src.start();
      waterLoop={src,master};}
    const g=waterLoop.master.gain;g.cancelScheduledValues(now);g.setTargetAtTime(.2*vol,now,.05);g.setTargetAtTime(0,now+.14,.08);
    clearTimeout(waterKill);waterKill=setTimeout(()=>{if(!waterLoop)return;try{waterLoop.src.stop();waterLoop.master.disconnect();}catch(_){}waterLoop=null;},900);
  }catch(_){}
}
