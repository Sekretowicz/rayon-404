// «Район 404» — стрельба игрока, пули.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- СТРЕЛЬБА ----------
let tracers=[],items=[];                            // items: {x,y,kind:'gun'|'ammo',gun,n} — ствол или коробка патронов на земле
const mouse={x:0,y:0,t:-1e9};                       // курсор (экран) и время последнего движения
const mouseAim=()=>!isCoarse()&&performance.now()-mouse.t<4000;   // мышь недавно двигалась — целимся ею, иначе автонаведение
const mouseWorld=()=>[cam.x+(mouse.x-VW/2)/cam.z,cam.y+(mouse.y-VH/2)/cam.z];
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
function switchWeapon(to){
  if(state!=='play')return;
  const ids=['fist',...Object.keys(player.weapons)];
  const next=to&&ids.includes(to)?to:ids[(ids.indexOf(player.gun)+1)%ids.length];
  if(next!==player.gun){player.gun=next;player.rl=0;player.cd=Math.max(player.cd,.15);}
}
function startReload(){
  const g=player.weapons[player.gun],wp=WEAPONS[player.gun];
  if(!g||player.rl>0||g.clip>=wp.clip||g.ammo<=0)return;player.rl=wp.reload;
}
let AC=null,SHOTBUF=null;
function sfxShot(vol=1){                            // звук выстрела: короткий шум с затуханием, без файлов
  try{AC=AC||new(window.AudioContext||window.webkitAudioContext)();if(AC.state==='suspended')AC.resume();
    if(!SHOTBUF){const n=AC.sampleRate*.2|0;SHOTBUF=AC.createBuffer(1,n,AC.sampleRate);const d=SHOTBUF.getChannelData(0);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/n,5);}
    const s=AC.createBufferSource(),f=AC.createBiquadFilter(),g=AC.createGain();
    f.type='lowpass';f.frequency.value=1800+R()*600;g.gain.value=.45*vol;s.buffer=SHOTBUF;s.playbackRate.value=.9+R()*.2;
    s.connect(f);f.connect(g);g.connect(AC.destination);s.start();}catch(_){}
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
  parts.push({x:o.x,y:o.y,vx:-sa*1.6+(R()-.5),vy:ca*1.6+(R()-.5),life:.45,ml:.45,col:'#d9b44a',r:1.6});
  sfxShot(clamp(1-Math.hypot(o.x-player.x,o.y-player.y)/1000,.12,1));
}
