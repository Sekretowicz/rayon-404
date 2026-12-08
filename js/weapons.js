// «Район 404» — стрельба игрока, пули.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- СТРЕЛЬБА ----------
let tracers=[],items=[];                            // items: {x,y,kind:'gun'|'ammo'|'med'|'armor'|'star',gun,n} — ствол или коробка патронов на земле
const mouse={x:0,y:0,t:-1e9};                       // курсор (экран) и время последнего движения
const mouseAim=()=>!isCoarse()&&performance.now()-mouse.t<4000;   // мышь недавно двигалась — целимся ею, иначе автонаведение
const mouseWorld=()=>[cam.x+(mouse.x-VW/2)/cam.z,cam.y+(mouse.y-VH/2)/cam.z];
const longGun=id=>id==='rifle'||id==='plasma'||id==='shotgun'||id==='sshotgun'||id==='bfg'||id==='bazooka'||id==='flamethrower'||id==='chaingun'||id==='freezer';      // держат обеими руками, дуло дальше
const bulletWall=(x,y)=>maskAt(x,y)!==2&&solidPt(x,y);   // над водой пули летят
function rayClear(x0,y0,x1,y1){const d=Math.hypot(x1-x0,y1-y0),n=Math.ceil(d/6);for(let i=1;i<n;i++){const tv=i/n;if(bulletWall(x0+(x1-x0)*tv,y0+(y1-y0)*tv))return false;}return true;}
// ближайшая цель в конусе ±0.5 рад перед игроком, которую видно (не за стеной): угол на неё или null
function autoAim(a,range){
  let best=null,bs=1e18;
  const test=(x,y)=>{const dx=x-player.x,dy=y-player.y,d=Math.hypot(dx,dy);if(d>range||d<1)return;
    const ta=Math.atan2(dy,dx),da=Math.abs(angDiff(ta,a));if(da>.5)return;const s=d*(1+da*4)*(pri||1);
    if(s<bs&&rayClear(player.x,player.y,x,y)){bs=s;best=ta;}};
  let pri=1;
  for(const p of peds)if(!p.dead&&!p.ally&&levelMate(p)){pri=p.bandit||p.angry?.3:p.cop?.4:1;test(p.x,p.y);}   // бандиты и копы — в первую очередь
  if(!lvTop(player))for(const c of cars)if(!c.dead&&c.driver==='ai'){pri=c.bandit?.5:1;test(c.x,c.y);}
  if(HELLK){pri=.4;for(const m of HELLK.mobs)if(!m.dead)test(m.x,m.y);}   // враги ада (hell.js)
  return best;
}
// возвращает true, если такой ствол уже был (тогда это просто патроны)
// запас патронов общий у оружия с одним ammo_type (weapons.json: дробовик и двустволка — shells): `ammo` ствола — это ячейка общего запаса player.pool, магазины (clip) свои
function newGun(id){const at=WEAPONS[id].ammoType,g={clip:0};
  if(!at){g.ammo=0;return g;}
  const pool=player.pool||(player.pool={});
  if(!Object.keys(player.weapons).some(o=>o!==id&&WEAPONS[o].ammoType===at))pool[at]=0;   // других таких стволов нет — запас с нуля
  Object.defineProperty(g,'ammo',{get:()=>player.pool[at],set:v=>{player.pool[at]=v;},enumerable:true});return g;}
// какой из имеющихся стволов принимает патроны «как к id» (сам id или родня по ammo_type); null — нет такого
const ammoGunOf=id=>player.weapons[id]?id:(WEAPONS[id].ammoType&&Object.keys(player.weapons).find(o=>WEAPONS[o].ammoType===WEAPONS[id].ammoType))||null;
// награда грабителя (jobs.json › burglar › akimbo): когда на склад доставлено ak.crates ящиков, пистолет стреляет из двух рук
let burgCratesTotal=0;try{burgCratesTotal=Math.max(0,parseInt(localStorage.getItem('r404burgCrates'))||0);}catch(_){}
const akimboOn=id=>id===BURG.ak.gun&&burgCratesTotal>=BURG.ak.crates;
const clipMax=id=>Math.round(WEAPONS[id].clip*(akimboOn(id)?BURG.ak.ammo:1));   // размер магазина (с наградой — больше)
function giveWeapon(id,n){
  if(WEAPONS[id].melee){const h=!!player.weapons[id];player.weapons[id]={clip:0,ammo:0};if(!h&&!gunLocked()){player.gun=id;player.rl=0;}return h;}   // ближнее (свиная нога): без патронов, второй такой же — ничего
  const had=!!player.weapons[id],g=player.weapons[id]||(player.weapons[id]=newGun(id));if(akimboOn(id))n=Math.round(n*BURG.ak.ammo);g.ammo+=n;   // две руки — вдвое больше патронов в каждой пачке
  if(!had){const k=Math.min(clipMax(id),g.ammo);g.clip=k;g.ammo-=k;if(!gunLocked()){player.gun=id;player.rl=0;}}
  return had;
}
const GUN_ORDER=Object.keys(WEAPONS).sort((a,b)=>WEAPONS[a].slot-WEAPONS[b].slot);   // по слотам (weapons.json › slot): рукопашное, пистолеты, дробовики, автоматы; внутри слота — как в файле
const ownedGuns=()=>GUN_ORDER.filter(id=>id==='fist'||player.weapons[id]);
// to — конкретное оружие; иначе следующее (dir=1) или предыдущее (dir=-1) из имеющихся
function switchWeapon(to,dir=1){
  if(state!=='play'||gunLocked())return;
  const ids=ownedGuns();
  const next=to&&ids.includes(to)?to:ids[((ids.indexOf(player.gun)+dir)%ids.length+ids.length)%ids.length];
  if(next!==player.gun){player.gun=next;player.rl=0;player.cd=Math.max(player.cd,.15);}
}
// цифра = слот (1 рукопашное, 2 пистолеты, 3 дробовики, 4 автоматы): та же цифра ещё раз — следующее оружие слота; в слот возвращается то, что брали в нём последним
const SLOT_LAST={};
function switchSlot(n){
  if(state!=='play')return;
  const ids=ownedGuns().filter(id=>WEAPONS[id].slot===n);if(!ids.length)return;
  const cur=ids.indexOf(player.gun),to=cur>=0?ids[(cur+1)%ids.length]:ids.includes(SLOT_LAST[n])?SLOT_LAST[n]:ids[0];
  SLOT_LAST[n]=to;switchWeapon(to);}
function startReload(){
  const g=player.weapons[player.gun],wp=WEAPONS[player.gun];
  if(!g||player.rl>0||g.clip>=clipMax(player.gun)||g.ammo<=0)return;
  if(wp.reload<=0){const n=Math.min(clipMax(player.gun)-g.clip,g.ammo);g.clip+=n;g.ammo-=n;return;}   // без магазина (дробовик): патрон досылается сразу
  player.rl=wp.reload;
}
let AC=null,SHOTBUF=null,NOISE=null,CRUNCH=null;
function audio(){AC=AC||new(window.AudioContext||window.webkitAudioContext)();if(AC.state==='suspended')AC.resume();return AC;}
function sfxShot(vol=1){                            // звук выстрела: короткий шум с затуханием, без файлов
  try{audio();
    if(!SHOTBUF){const n=AC.sampleRate*.2|0;SHOTBUF=AC.createBuffer(1,n,AC.sampleRate);const d=SHOTBUF.getChannelData(0);for(let i=0;i<n;i++)d[i]=(FR()*2-1)*Math.pow(1-i/n,5);}
    const s=AC.createBufferSource(),f=AC.createBiquadFilter(),g=AC.createGain();
    f.type='lowpass';f.frequency.value=1800+FR()*600;g.gain.value=.45*vol;s.buffer=SHOTBUF;s.playbackRate.value=.9+FR()*.2;
    s.connect(f);f.connect(g);g.connect(AC.destination);s.start();}catch(_){}
}
// кусок белого шума через фильтр (частота f0 → f1 за dur) с огибающей «мгновенная атака — экспоненциальный спад»
// loop — зациклить шум: буфер длиной 1 с, без этого звук длиннее ~0.6 с обрывается
function noiseHit(t0,dur,type,f0,f1,q,peak,dest,loop=false){
  if(!NOISE){const n=AC.sampleRate|0;NOISE=AC.createBuffer(1,n,AC.sampleRate);const d=NOISE.getChannelData(0);for(let i=0;i<n;i++)d[i]=FR()*2-1;}
  const s=AC.createBufferSource(),f=AC.createBiquadFilter(),g=AC.createGain();s.buffer=NOISE;s.loop=loop;
  f.type=type;f.Q.value=q;f.frequency.setValueAtTime(f0,t0);if(f1!==f0)f.frequency.exponentialRampToValueAtTime(f1,t0+dur);
  g.gain.setValueAtTime(.0001,t0);g.gain.exponentialRampToValueAtTime(peak,t0+.002);g.gain.exponentialRampToValueAtTime(.0001,t0+dur);
  s.connect(f);f.connect(g);g.connect(dest);s.start(t0,FR()*.4);s.stop(t0+dur+.02);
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
function sfxShotgun(vol=1,heavy=false){
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(vol*(heavy?1.25:1));
    if(heavy){   // двустволка: ниже и мощнее — «бумц»
      noiseHit(t0,.04,'highpass',1500,1500,.8,1,out);
      noiseHit(t0,.6,'lowpass',2800,140,1,1.6,out);
      toneHit(t0,.4,'sine',90,24,1.8,out);
      toneHit(t0,.16,'triangle',200,50,.5,out);
      noiseHit(t0+.04,1.5,'lowpass',700,90,.5,.3,out);
      return;}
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
    const click=(tv,pitch,slide)=>{
      noiseHit(tv,slide,'bandpass',pitch*.6,pitch,1.2,.18,out);   // скольжение цевья
      noiseHit(tv+slide,.03,'highpass',3500,3500,.8,.55,out);     // щелчок
      noiseHit(tv+slide,.09,'bandpass',pitch,pitch*.97,14,.5,out);// металл звенит
      toneHit(tv+slide,.05,'square',pitch*.12,pitch*.08,.08,out);};// тупой стук
    const tv=AC.currentTime+delay;
    click(tv,1700+FR()*150,.06);                                   // назад
    click(tv+.17+FR()*.03,2300+FR()*150,.05);                       // вперёд
  }catch(_){}
}
// ---------- ограничитель звуков ----------
// канал звучит у одного «владельца»: пока его очередь не стихла (hold с последнего звука), чужие звуки канала молчат.
// Перебить может только заметно более громкий (ближний) источник. Так очереди нескольких автоматчиков не накладываются.
const SFX_CH={};
function sfxChannel(key,owner,vol,hold){
  const now=performance.now()/1000,ch=SFX_CH[key];
  if(ch&&now<ch.until&&ch.owner!==owner&&vol<ch.vol*1.6)return false;
  SFX_CH[key]={owner,vol,until:now+hold};return true;
}
// громкость по расстоянию до игрока: 1 рядом, к range — до minV
const sfxVol=(x,y,range,minV=.12)=>clamp(1-Math.hypot(x-player.x,y-player.y)/range,minV,1);
// удар машины: глухой «бум» кузова, хруст железа, на сильном ударе — звон стекла. k — сила 0…1
function sfxCrash(vol=1,k=.5){
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(vol*(.45+k*.55));
    toneHit(t0,.18+k*.15,'sine',110+FR()*30,40,1.1,out);                   // удар в кузов
    noiseHit(t0,.12+k*.2,'lowpass',2600,300,.8,1,out);                     // хруст
    noiseHit(t0,.06+k*.1,'bandpass',900+FR()*500,600,3,.7,out);             // мнётся жесть
    toneHit(t0+.01,.09,'square',260+FR()*80,140,.06,out);                   // металлический стук
    if(k>.55)for(let i=0;i<4+k*6;i++)                                       // стекло сыплется
      noiseHit(t0+.03+FR()*.25,.05+FR()*.06,'bandpass',4500+FR()*3500,4000,9,.12+FR()*.15,out);
  }catch(_){}
}
// ---------- рукопашная и сбитые люди ----------
// взмах кулаком мимо: короткий «вжух» воздуха
function sfxSwing(vol=1){
  try{audio();const t0=AC.currentTime+.005,out=AC.createGain();out.gain.value=vol;out.connect(AC.destination);
    noiseHit(t0,.13,'bandpass',600+FR()*200,2400+FR()*600,1.4,.22,out);
  }catch(_){}
}
// удар кулаком: what — 'body' (по человеку: шлепок и глухой удар), 'car' (по кузову: гулкая жесть), 'obj' (по столбу: звонкий металл/бетон)
function sfxPunch(what='body',vol=1){
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(vol);
    noiseHit(t0,.1,'bandpass',700,1600,1,.25,out);                         // взмах перед ударом
    const t1=t0+.035;
    if(what==='body'){
      noiseHit(t1,.035,'highpass',2600+FR()*800,2600,.8,.75,out);          // шлепок по коже
      toneHit(t1,.14,'sine',150+FR()*30,48,1.1,out);                        // глухой удар в тело
      noiseHit(t1,.09,'lowpass',900,180,.9,.9,out);                        // мясистый «тук»
    }else if(what==='car'){
      toneHit(t1,.22,'sine',95+FR()*20,55,1,out);                           // вмятина: гулкий кузов
      noiseHit(t1,.14,'bandpass',700+FR()*300,420,4,.6,out);                // жесть дрожит
      toneHit(t1,.12,'triangle',330+FR()*60,210,.18,out);
      noiseHit(t1,.03,'highpass',3000,3000,.8,.3,out);                     // костяшки по краске
    }else{
      toneHit(t1,.3,'triangle',520+FR()*120,470,.3,out);                    // столб звенит
      noiseHit(t1,.18,'bandpass',1500+FR()*500,1200,10,.35,out);
      toneHit(t1,.08,'sine',130,60,.7,out);                                // удар
      noiseHit(t1,.04,'highpass',2800,2800,.8,.35,out);
    }
  }catch(_){}
}
// машина сбила человека: глухой удар тела о капот, хруст, тело катится по асфальту; k — сила 0…1
function sfxPedHit(vol=1,k=.5){
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(vol*(.55+k*.45));
    toneHit(t0,.2+k*.12,'sine',120+FR()*25,38,1.3,out);                    // тело в капот
    noiseHit(t0,.1,'lowpass',1400,200,.9,1.1,out);                          // мягкий удар
    noiseHit(t0,.06,'bandpass',800+FR()*300,500,3,.5,out);                  // капот прогнулся
    if(k>.3)for(let i=0;i<3;i++)noiseHit(t0+.01+FR()*.04,.025,'highpass',2200+FR()*1500,2200,1.5,.25+k*.2,out);   // хруст
    const t2=t0+.18+FR()*.08;                                                // упал и катится
    noiseHit(t2,.12,'lowpass',700,150,.8,.55,out);
    toneHit(t2,.1,'sine',90,40,.5,out);
    noiseHit(t2+.12,.25+k*.2,'bandpass',500,250,1.2,.18,out);
  }catch(_){}
}
// сбитый машиной c человек в (x,y): громкость по расстоянию, не чаще раза в 0.12 с на машину
function pedHitSfx(c,x,y){
  const now=performance.now()/1000;if(now<(c.pedHitT||0))return;c.pedHitT=now+.12;
  const sp=Math.hypot(c.vx,c.vy),k=clamp((sp-1.5)/8,0,1),vol=sfxVol(x,y,900,.05)*(c===player.car?1:.8);
  if(sfxChannel('pedHit',c,vol,.08))sfxPedHit(vol,k);
}
// удар машины c в точке (x,y) с силой imp (порог урона 1.6): машина, трущаяся о стену, не трещит каждый кадр
function carCrashSfx(c,x,y,imp){
  const now=performance.now()/1000;if(now<(c.crashT||0))return;c.crashT=now+.35;
  const k=clamp((imp-1.6)/4,0,1),vol=sfxVol(x,y,1100,.05)*(c===player.car?1:.8);
  if(sfxChannel('crash',c,vol,.1))sfxCrash(vol,k);
}
// взрыв машины: хлопок, огненный раскат, удар в грудь, разлёт обломков и долгий рокот
function sfxExplosion(vol=1){
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(vol);
    noiseHit(t0,.12,'bandpass',500,300,.8,1.2,out);                        // хлопок (глухой)
    noiseHit(t0,2.6,'lowpass',1600,55,.7,1.9,out,true);                    // раскат пламени
    toneHit(t0,1.6,'sine',48,13,1.9,out);                                  // удар в грудь
    toneHit(t0,.5,'triangle',110,32,.5,out);
    noiseHit(t0+.35,2.2,'lowpass',700,45,.6,.9,out,true);                  // второй вал: догорает и вспыхивает топливо
    toneHit(t0+.35,1.2,'sine',38,12,.8,out);
    for(let i=0;i<10;i++){const tv=t0+.12+FR()*1.8;                           // обломки падают на асфальт
      noiseHit(tv,.06+FR()*.08,'bandpass',350+FR()*900,250,4,.12+FR()*.18,out);
      if(FR()<.5)toneHit(tv,.07,'square',160+FR()*200,80,.04,out);}
    noiseHit(t0+.2,5,'lowpass',320,30,.5,.55,out,true);                    // рокот, долгое эхо между домами
  }catch(_){}
}
// полёт пули: первое, во что она упёрлась — 'wall', человек, машина или 'player' (только для выстрелов копов).
// z — высота стрелка (world/levels.js): пуля летит на его уровне. С земли — по земле (кто на мосту или наверху — не задет),
// сверху (платформа метро) — только по людям на той же высоте: дома, машины и объекты внизу она не задевает
let bulletSkip=null;   // машина, которую пуля не задевает (стрелок высунулся из её окна — gangs.js › updDriveBy)
function bulletRay(x0,y0,dx,dy,range,byCop,z=0){
  const hi=z>.5,on=p=>hi?Math.abs((p.z||0)-z)<1:!p.up&&!((p.z||0)>.5);
  const R2=(range+60)**2,np=peds.filter(p=>!p.dead&&on(p)&&!(p.ally&&!byCop)&&!(byCop&&(byCop==='bandit'?p.bandit:byCop==='gang'?p.gang:byCop.fac?p.gang&&(p.fac||'skull')===byCop.fac:p.cop))&&(p.x-x0)**2+(p.y-y0)**2<R2),nc=hi?[]:cars.filter(c=>c!==bulletSkip&&(c.x-x0)**2+(c.y-y0)**2<R2);
  const pl=byCop&&!byCop.friend&&!player.car&&on(player)&&!metroHidden()&&state==='play',mn=hi?metroNpcNear(x0,y0,range+60,z):[];   // mn — пассажиры метро на этой высоте
  const hm=HELLK&&!hi?HELLK.mobs.filter(m=>!m.dead&&(m.x-x0)**2+(m.y-y0)**2<(range+m.r+60)**2):null;   // враги ада (hell.js): попадание — по кругу тела
  const ob=!hi&&OBJ_HOOK.ray&&OBJ_HOOK.ray(x0,y0,dx,dy,range);   // объект-ассет на пути (фонарь): пуля в него — как в стену, плюс урон (obj)
  const cy=(!byCop||byCop===true)&&!hi&&cyber&&!cyber.dying&&cyber.portalT<=0;   // кибердемон (cyberdemon.js): от выстрелов игрока и силовиков (by===true), не бандитов
  let x=x0,y=y0;
  for(let s=0;s<range;s+=4){x=x0+dx*s;y=y0+dy*s;
    if(ob&&s>=ob.s)return{x:x0+dx*ob.s,y:y0+dy*ob.s,hit:'wall',obj:ob.o};
    if(!hi&&bulletWall(x,y))return{x,y,hit:'wall'};
    if(pl&&(player.x-x)**2+(player.y-y)**2<64)return{x,y,hit:'player'};
    if(hm)for(const m of hm)if((m.x-x)**2+(m.y-y)**2<m.r*m.r)return{x,y,hit:m};
    if(cy&&(cyber.x-x)**2+(cyber.y-y)**2<cyber.r*cyber.r*.72)return{x,y,hit:cyber};
    for(const p of np)if((p.x-x)**2+(p.y-y)**2<64)return{x,y,hit:p};
    for(const o of mn)if((o.x-x)**2+(o.y-y)**2<64){const p=metroNpcPed(o);if(p)return{x,y,hit:p};}   // попали в пассажира — теперь он обычный человек
    for(const c of nc){const cc=Math.cos(c.a),cs=Math.sin(c.a),lx=(x-c.x)*cc+(y-c.y)*cs,ly=-(x-c.x)*cs+(y-c.y)*cc;if(Math.abs(lx)<c.spec.w/2&&Math.abs(ly)<c.spec.h/2)return{x,y,hit:c};}}
  if(ob)return{x:x0+dx*ob.s,y:y0+dy*ob.s,hit:'wall',obj:ob.o};
  return{x,y,hit:null};
}
// трассер, вспышка у дула, гильза вправо, звук (тише издалека)
function shotFx(o,x0,y0,x,y,ca,sa){
  tracers.push({x1:x0,y1:y0,x2:x,y2:y,life:.09,hi:(o.z||0)>.5});o.flash=.07;   // hi — стреляли на высоте (платформа метро): рисуется над эстакадой
  puff(x0,y0,'#ffd27a',2,1.5,.12,3);
  const sg=!!(WEAPONS[o.gun]&&WEAPONS[o.gun].pellets>1),vol=clamp(1-Math.hypot(o.x-player.x,o.y-player.y)/1000,.12,1);
  parts.push({x:o.x,y:o.y,vx:-sa*1.6+(R()-.5),vy:ca*1.6+(R()-.5),life:.45,ml:.45,col:sg?'#b8322a':'#d9b44a',r:sg?2.2:1.6});   // у дробовика — красная гильза
  // свои выстрелы игрок слышит всегда; чужие — по одной очереди за раз (отдельные каналы для автоматов/пистолетов и дробовиков)
  const wp=WEAPONS[o.gun],own=o===player;
  if(!own&&!sfxChannel(sg?'npcShotgun':'npcShot',o,vol,sg?.7:((wp&&wp.rate)||.3)+.12))return;
  // двустволка — тот же затвор, но бас ниже и мощнее
  if(sg){sfxShotgun(vol,o.gun==='sshotgun');sfxPump(vol*.9,.32);}
  else if(o.gun==='chaingun')sfxChaingun(vol);
  else sfxShot(vol);
}
// веер дробин (z — высота стрелка): n лучей через step рад вокруг a; для каждого — {x,y,hit,a,k}, k — доля урона (с falloff падает до нуля к range)
function pelletRays(wp,x0,y0,a,range,by,z){
  const out=[],n=wp.pellets;
  for(let i=0;i<n;i++){const ai=a+(i-(n-1)/2)*wp.step+(n>1?(R()-.5)*wp.spread:0),r=bulletRay(x0,y0,Math.cos(ai),Math.sin(ai),range,by,z);
    r.a=ai;r.k=wp.falloff?Math.max(0,1-Math.hypot(r.x-x0,r.y-y0)/wp.range):1;if(r.k<=0&&r.hit!=='wall')r.hit=null;out.push(r);}
  return out;
}
// выстрел: вспышка, гильза и звук — один раз, трассер — на каждую дробину
function volleyFx(o,x0,y0,rays,ca,sa){
  shotFx(o,x0,y0,rays[0].x,rays[0].y,ca,sa);
  for(let i=1;i<rays.length;i++)tracers.push({x1:x0,y1:y0,x2:rays[i].x,y2:rays[i].y,life:.09,hi:(o.z||0)>.5});
}
// значок свиной ноги (окорок), костью вправо-вниз: мясо, жирок по краю, торчащая кость с шишкой; ~28×12 при s=1
function drawPigIcon(g,s,col){g.save();g.scale(s,s);
  g.fillStyle=col||'#e8dcc0';g.fillRect(-1,-1.2,14,2.4);g.beginPath();g.arc(13,-2,2.2,0,7);g.arc(13,2,2.2,0,7);g.fill();   // кость и шишка
  g.fillStyle=col||'#c9776a';g.beginPath();g.ellipse(-7,0,9,6,0,0,7);g.fill();
  if(!col){g.strokeStyle='#f0c9b8';g.lineWidth=1.6;g.beginPath();g.ellipse(-7,0,9,6,0,.4,PI*1.6);g.stroke();g.fillStyle='rgba(120,40,30,.5)';g.beginPath();g.ellipse(-9,-1,3.5,2,.3,0,7);g.fill();}
  g.restore();}
// значок двустволки стволом вправо: приклад, коробка, два длинных ствола рядом, цевьё; ~31×11 при s=1
function drawSshotgunIcon(g,s,col){g.save();g.scale(s,s);
  g.fillStyle=col||'#6b4a2a';g.beginPath();g.moveTo(-15,-2.8);g.lineTo(-6,-2.2);g.lineTo(-6,2);g.lineTo(-9,2.4);g.lineTo(-15,4.4);g.closePath();g.fill();   // приклад
  g.fillStyle=col||'#26262b';g.fillRect(-6,-3,8,5);g.fillRect(2,-3,14,2.2);g.fillRect(2,-.5,14,2.2);   // коробка, два ствола
  g.beginPath();g.moveTo(-4,2);g.lineTo(-1.5,2);g.lineTo(-2.4,5.6);g.lineTo(-4.8,5.6);g.closePath();g.fill();   // рукоять
  g.fillStyle=col?'rgba(0,0,0,.3)':'#5a3e24';g.fillRect(5,-.7,6,3.4);                                          // цевьё
  g.fillStyle='rgba(255,255,255,.25)';g.fillRect(-5,-3,20,.9);g.restore();}
// значок дробовика стволом вправо: приклад, коробка, длинный ствол, трубчатый магазин и цевьё; ~31×10 при s=1
function drawShotgunIcon(g,s,col){g.save();g.scale(s,s);
  g.fillStyle=col||'#6b4a2a';g.beginPath();g.moveTo(-15,-2.5);g.lineTo(-6,-2);g.lineTo(-6,1.5);g.lineTo(-9,2);g.lineTo(-15,4.2);g.closePath();g.fill();   // приклад
  g.fillStyle=col||'#26262b';g.fillRect(-6,-2.6,8,4.2);g.fillRect(2,-2.4,14,2);g.fillRect(2,-.2,10,1.6);   // коробка, ствол, магазин
  g.beginPath();g.moveTo(-4,1.5);g.lineTo(-1.5,1.5);g.lineTo(-2.4,5.2);g.lineTo(-4.8,5.2);g.closePath();g.fill();   // рукоять
  g.fillStyle=col?'rgba(0,0,0,.3)':'#5a3e24';g.fillRect(5,-.9,6,3.4);                                          // цевьё
  g.fillStyle='rgba(255,255,255,.25)';g.fillRect(-5,-2.6,20,.9);g.restore();}
