// «Район 404» — стрельба игрока, пули.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- СТРЕЛЬБА ----------
let tracers=[],items=[];                            // items: {x,y,kind:'gun'|'ammo',gun,n} — ствол или коробка патронов на земле
const mouse={x:0,y:0,t:-1e9};                       // курсор (экран) и время последнего движения
const mouseAim=()=>!isCoarse()&&performance.now()-mouse.t<4000;   // мышь недавно двигалась — целимся ею, иначе автонаведение
const mouseWorld=()=>[cam.x+(mouse.x-VW/2)/cam.z,cam.y+(mouse.y-VH/2)/cam.z];
const longGun=id=>id==='rifle'||id==='shotgun';      // держат обеими руками, дуло дальше
const bulletWall=(x,y)=>maskAt(x,y)!==2&&solidPt(x,y);   // над водой пули летят
function rayClear(x0,y0,x1,y1){const d=Math.hypot(x1-x0,y1-y0),n=Math.ceil(d/6);for(let i=1;i<n;i++){const t=i/n;if(bulletWall(x0+(x1-x0)*t,y0+(y1-y0)*t))return false;}return true;}
// ближайшая цель в конусе ±0.5 рад перед игроком, которую видно (не за стеной): угол на неё или null
function autoAim(a,range){
  let best=null,bs=1e18;
  const test=(x,y)=>{const dx=x-player.x,dy=y-player.y,d=Math.hypot(dx,dy);if(d>range||d<1)return;
    const ta=Math.atan2(dy,dx),da=Math.abs(angDiff(ta,a));if(da>.5)return;const s=d*(1+da*4)*(pri||1);
    if(s<bs&&rayClear(player.x,player.y,x,y)){bs=s;best=ta;}};
  let pri=1;
  for(const p of peds)if(!p.dead&&!p.up){pri=p.bandit||p.angry?.3:p.cop?.4:1;test(p.x,p.y);}   // бандиты и копы — в первую очередь
  for(const c of cars)if(!c.dead&&c.driver==='ai'){pri=c.bandit?.5:1;test(c.x,c.y);}
  return best;
}
// возвращает true, если такой ствол уже был (тогда это просто патроны)
function giveWeapon(id,n){
  const had=!!player.weapons[id],g=player.weapons[id]||(player.weapons[id]={clip:0,ammo:0});g.ammo+=n;
  if(!had){const k=Math.min(WEAPONS[id].clip,g.ammo);g.clip=k;g.ammo-=k;player.gun=id;player.rl=0;}
  return had;
}
const GUN_ORDER=Object.keys(WEAPONS);               // порядок, как в weapons.json: кулак, пистолет, автомат…
const ownedGuns=()=>GUN_ORDER.filter(id=>id==='fist'||player.weapons[id]);
// to — конкретное оружие; иначе следующее (dir=1) или предыдущее (dir=-1) из имеющихся
function switchWeapon(to,dir=1){
  if(state!=='play')return;
  const ids=ownedGuns();
  const next=to&&ids.includes(to)?to:ids[((ids.indexOf(player.gun)+dir)%ids.length+ids.length)%ids.length];
  if(next!==player.gun){player.gun=next;player.rl=0;player.cd=Math.max(player.cd,.15);}
}
function startReload(){
  const g=player.weapons[player.gun],wp=WEAPONS[player.gun];
  if(!g||player.rl>0||g.clip>=wp.clip||g.ammo<=0)return;
  if(wp.reload<=0){const n=Math.min(wp.clip-g.clip,g.ammo);g.clip+=n;g.ammo-=n;return;}   // без магазина (дробовик): патрон досылается сразу
  player.rl=wp.reload;
}
let AC=null,SHOTBUF=null,NOISE=null,CRUNCH=null;
function audio(){AC=AC||new(window.AudioContext||window.webkitAudioContext)();if(AC.state==='suspended')AC.resume();return AC;}
function sfxShot(vol=1){                            // звук выстрела: короткий шум с затуханием, без файлов
  try{audio();
    if(!SHOTBUF){const n=AC.sampleRate*.2|0;SHOTBUF=AC.createBuffer(1,n,AC.sampleRate);const d=SHOTBUF.getChannelData(0);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/n,5);}
    const s=AC.createBufferSource(),f=AC.createBiquadFilter(),g=AC.createGain();
    f.type='lowpass';f.frequency.value=1800+R()*600;g.gain.value=.45*vol;s.buffer=SHOTBUF;s.playbackRate.value=.9+R()*.2;
    s.connect(f);f.connect(g);g.connect(AC.destination);s.start();}catch(_){}
}
// кусок белого шума через фильтр (частота f0 → f1 за dur) с огибающей «мгновенная атака — экспоненциальный спад»
function noiseHit(t0,dur,type,f0,f1,q,peak,dest){
  if(!NOISE){const n=AC.sampleRate|0;NOISE=AC.createBuffer(1,n,AC.sampleRate);const d=NOISE.getChannelData(0);for(let i=0;i<n;i++)d[i]=Math.random()*2-1;}
  const s=AC.createBufferSource(),f=AC.createBiquadFilter(),g=AC.createGain();s.buffer=NOISE;
  f.type=type;f.Q.value=q;f.frequency.setValueAtTime(f0,t0);if(f1!==f0)f.frequency.exponentialRampToValueAtTime(f1,t0+dur);
  g.gain.setValueAtTime(.0001,t0);g.gain.exponentialRampToValueAtTime(peak,t0+.002);g.gain.exponentialRampToValueAtTime(.0001,t0+dur);
  s.connect(f);f.connect(g);g.connect(dest);s.start(t0,R()*.4);s.stop(t0+dur+.02);
}
// тон с падающей частотой (удар, стук металла)
function toneHit(t0,dur,type,f0,f1,peak,dest){
  const o=AC.createOscillator(),g=AC.createGain();o.type=type;o.frequency.setValueAtTime(f0,t0);o.frequency.exponentialRampToValueAtTime(f1,t0+dur);
  g.gain.setValueAtTime(.0001,t0);g.gain.exponentialRampToValueAtTime(peak,t0+.003);g.gain.exponentialRampToValueAtTime(.0001,t0+dur);
  o.connect(g);g.connect(dest);o.start(t0);o.stop(t0+dur+.02);
}
// выход с лёгким перегрузом: громкий выстрел «рвёт» динамик, как в записи
function crunchOut(vol){
  if(!CRUNCH){CRUNCH=new Float32Array(1024);for(let i=0;i<1024;i++){const x=i/511.5-1;CRUNCH[i]=Math.tanh(x*2.5)/Math.tanh(2.5);}}
  const g=AC.createGain(),w=AC.createWaveShaper(),m=AC.createGain();g.gain.value=vol;w.curve=CRUNCH;m.gain.value=.55;
  g.connect(w);w.connect(m);m.connect(AC.destination);return g;
}
// дробовик: резкий хлопок, раскат, который глохнет (фильтр закрывается), удар в грудь и хвост-эхо
function sfxShotgun(vol=1){
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(vol);
    noiseHit(t0,.05,'highpass',2200,2200,.7,.9,out);              // хлопок
    noiseHit(t0,.45,'lowpass',5000,260,.9,1.4,out);               // раскат
    toneHit(t0,.28,'sine',140,38,1.3,out);                        // низ: удар
    toneHit(t0,.12,'triangle',320,90,.35,out);
    noiseHit(t0+.03,1.1,'lowpass',1100,140,.4,.22,out);           // хвост: эхо по улице
  }catch(_){}
}
// помпа: «чик» — затвор назад (гильза вылетает), «чик» — вперёд, щелчок встал на место; delay — через сколько секунд после выстрела
function sfxPump(vol=1,delay=.3){
  try{audio();const out=AC.createGain();out.gain.value=vol;out.connect(AC.destination);
    const click=(t,pitch,slide)=>{
      noiseHit(t,slide,'bandpass',pitch*.6,pitch,1.2,.18,out);   // скольжение цевья
      noiseHit(t+slide,.03,'highpass',3500,3500,.8,.55,out);     // щелчок
      noiseHit(t+slide,.09,'bandpass',pitch,pitch*.97,14,.5,out);// металл звенит
      toneHit(t+slide,.05,'square',pitch*.12,pitch*.08,.08,out);};// тупой стук
    const t=AC.currentTime+delay;
    click(t,1700+R()*150,.06);                                   // назад
    click(t+.17+R()*.03,2300+R()*150,.05);                       // вперёд
  }catch(_){}
}
// полёт пули: первое, во что она упёрлась — 'wall', человек, машина или 'player' (только для выстрелов копов)
function bulletRay(x0,y0,dx,dy,range,byCop){
  const R2=(range+60)**2,np=peds.filter(p=>!p.dead&&!p.up&&!(byCop&&(byCop==='bandit'?p.bandit:byCop==='gang'?p.gang:p.cop))&&(p.x-x0)**2+(p.y-y0)**2<R2),nc=cars.filter(c=>(c.x-x0)**2+(c.y-y0)**2<R2);
  const pl=byCop&&!player.car&&!player.up&&state==='play';
  let x=x0,y=y0;
  for(let s=0;s<range;s+=4){x=x0+dx*s;y=y0+dy*s;
    if(bulletWall(x,y))return{x,y,hit:'wall'};
    if(pl&&(player.x-x)**2+(player.y-y)**2<64)return{x,y,hit:'player'};
    for(const p of np)if((p.x-x)**2+(p.y-y)**2<64)return{x,y,hit:p};
    for(const c of nc){const cc=Math.cos(c.a),cs=Math.sin(c.a),lx=(x-c.x)*cc+(y-c.y)*cs,ly=-(x-c.x)*cs+(y-c.y)*cc;if(Math.abs(lx)<c.spec.w/2&&Math.abs(ly)<c.spec.h/2)return{x,y,hit:c};}}
  return{x,y,hit:null};
}
// трассер, вспышка у дула, гильза вправо, звук (тише издалека)
function shotFx(o,x0,y0,x,y,ca,sa){
  tracers.push({x1:x0,y1:y0,x2:x,y2:y,life:.09});o.flash=.07;
  puff(x0,y0,'#ffd27a',2,1.5,.12,3);
  const sg=!!(WEAPONS[o.gun]&&WEAPONS[o.gun].pellets>1),vol=clamp(1-Math.hypot(o.x-player.x,o.y-player.y)/1000,.12,1);
  parts.push({x:o.x,y:o.y,vx:-sa*1.6+(R()-.5),vy:ca*1.6+(R()-.5),life:.45,ml:.45,col:sg?'#b8322a':'#d9b44a',r:sg?2.2:1.6});   // у дробовика — красная гильза
  if(sg){sfxShotgun(vol);sfxPump(vol*.9,.32);}else sfxShot(vol);
}
// веер дробин: n лучей через step рад вокруг a; для каждого — {x,y,hit,a,k}, k — доля урона (с falloff падает до нуля к range)
function pelletRays(wp,x0,y0,a,range,by){
  const out=[],n=wp.pellets;
  for(let i=0;i<n;i++){const ai=a+(i-(n-1)/2)*wp.step+(n>1?(R()-.5)*wp.spread:0),r=bulletRay(x0,y0,Math.cos(ai),Math.sin(ai),range,by);
    r.a=ai;r.k=wp.falloff?Math.max(0,1-Math.hypot(r.x-x0,r.y-y0)/wp.range):1;if(r.k<=0&&r.hit!=='wall')r.hit=null;out.push(r);}
  return out;
}
// выстрел: вспышка, гильза и звук — один раз, трассер — на каждую дробину
function volleyFx(o,x0,y0,rays,ca,sa){
  shotFx(o,x0,y0,rays[0].x,rays[0].y,ca,sa);
  for(let i=1;i<rays.length;i++)tracers.push({x1:x0,y1:y0,x2:rays[i].x,y2:rays[i].y,life:.09});
}
// значок дробовика стволом вправо: приклад, коробка, длинный ствол, трубчатый магазин и цевьё; ~31×10 при s=1
function drawShotgunIcon(g,s,col){g.save();g.scale(s,s);
  g.fillStyle=col||'#6b4a2a';g.beginPath();g.moveTo(-15,-2.5);g.lineTo(-6,-2);g.lineTo(-6,1.5);g.lineTo(-9,2);g.lineTo(-15,4.2);g.closePath();g.fill();   // приклад
  g.fillStyle=col||'#26262b';g.fillRect(-6,-2.6,8,4.2);g.fillRect(2,-2.4,14,2);g.fillRect(2,-.2,10,1.6);   // коробка, ствол, магазин
  g.beginPath();g.moveTo(-4,1.5);g.lineTo(-1.5,1.5);g.lineTo(-2.4,5.2);g.lineTo(-4.8,5.2);g.closePath();g.fill();   // рукоять
  g.fillStyle=col?'rgba(0,0,0,.3)':'#5a3e24';g.fillRect(5,-.9,6,3.4);                                          // цевьё
  g.fillStyle='rgba(255,255,255,.25)';g.fillRect(-5,-2.6,20,.9);g.restore();}
