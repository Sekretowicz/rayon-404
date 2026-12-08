// «Район 404» — звук моторов: синтез WebAudio без файлов, у каждой машины свой (vehicles.json › engine).
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
//
// Как звучит мотор:
//  - обороты и нагрузку считает физика (ptDrive в js/vehicles.js: мотор, автомат, передачи) — c.erpm и c.eload:
//    под газом обороты растут до точки переключения, автомат включает следующую — обороты падают, слышно «вжж… вжж…»;
//    пока идёт переключение и при сброшенном газе нагрузки нет — звук тише и глуше; трогание — обороты гидротрансформатора;
//  - основной тон — частота вспышек в цилиндрах: обороты/60 × цилиндры/2 (4 цилиндра на холостых ~25 Гц, спорткар на отсечке ~400 Гц);
//  - звучит петля вспышек (engRattle), записанная на 60 Гц и проигрываемая быстрее/медленнее по оборотам: у каждого цилиндра
//    своя сила, у каждой вспышки — случайный разброс силы и момента, щелчок клапанов/впрыска и редкие пропуски.
//    Чем больше rough, тем сильнее разброс — отсюда тарахтение дизеля и бурление V8; у гладкого V12 петля почти ровная;
//  - growl (vehicles.json › engine) — рычание: больше разброс вспышек и щелчок, плюс гул коленвала пропущен через перегруз (v.sh);
//  - фильтр открывается под нагрузкой (tone — насколько ярко); гул коленвала на октаву ниже; шум выхлопа/впуска;
//  - пока игрок в своей машине, чужие моторы молчат — звук не накладывается;
//  - у гусениц (танк) — ещё лязг траков, растущий со скоростью;
//  - большие машины и танк (vehicles.json › reverse_beep) задним ходом пищат «пик-пик» (updBeepers, ниже).
// Голосов немного (engine_sound.voices): машина игрока и ближайшие машины с водителем. Голос закреплён за машиной,
// пока она среди ближайших, — иначе звук бы прыгал.
'use strict';
const ENG_V=[];                // голоса: {car, src (петля вспышек), sub, lfo, …}
let ENG_BUS=null;
const ENG_RATTLE={};           // петли вспышек по типу машины
// общий выход моторов: через него всё глушится на паузе, в меню и в свёрнутой вкладке
function engBus(){
  if(ENG_BUS)return ENG_BUS;
  ENG_BUS=AC.createGain();ENG_BUS.gain.value=0;ENG_BUS.connect(AC.destination);
  if(!NOISE){const m=AC.sampleRate|0;NOISE=AC.createBuffer(1,m,AC.sampleRate);const d=NOISE.getChannelData(0);for(let i=0;i<m;i++)d[i]=FR()*2-1;}
  return ENG_BUS;
}
// петля вспышек для двигателя e: ENG_REF вспышек в секунду, 16 оборотов коленвала (целое число — петля без шва)
const ENG_REF=60;
function engRattle(id,e){
  if(ENG_RATTLE[id])return ENG_RATTLE[id];
  const sr=AC.sampleRate,P=Math.max(16,e.cyl*8),per=sr/ENG_REF,n=Math.round(P*per),buf=AC.createBuffer(1,n,sr),d=buf.getChannelData(0);
  const g=e.growl||0,dz=e.diesel||0,r=Math.min(.8,e.rough+g*.9+dz*.2),cyl=[];for(let i=0;i<e.cyl;i++)cyl.push(1-r*.55*FR());   // цилиндры немного разные: «хромающий» ритм
  const clack=.15+r*.9+g*.25+dz*1.6;                                                        // щелчок: у дизеля громкий
  let prev=0;
  for(let p=0;p<P;p++){
    let amp=cyl[p%e.cyl]*(1-r*.4*FR());
    if(FR()<r*.05)amp*=.25;                                                  // пропуск зажигания
    if(dz&&FR()<dz*.12)amp*=1.5;                                             // дизель: время от времени «жирная» вспышка
    const t0=Math.round((p+(FR()-.5)*(r*.25+dz*.3))*per),len=Math.round(per*1.6);
    const ring=2.1+FR()*.3,ck=clack*(.6+.8*FR());
    for(let i=0;i<len;i++){const x=i/per,j=(t0+i+n)%n,nz=FR()*2-1;
      d[j]+=amp*(Math.exp(-x*(3.2+dz*2.5))*Math.sin(2*Math.PI*ring*x)                 // толчок газов (у дизеля короче и резче)
        +ck*Math.exp(-x*(22+dz*18))*(dz?nz-prev:nz));prev=nz;}}                       // щелчок (у дизеля — сухой, «звонкий»: разность шума)
  let m=0;for(let i=0;i<n;i++)m=Math.max(m,Math.abs(d[i]));for(let i=0;i<n;i++)d[i]/=m;
  return ENG_RATTLE[id]=buf;
}
let ENG_CURVE=null;
function engGrowlCurve(){
  if(ENG_CURVE)return ENG_CURVE;
  const n=1024,c=new Float32Array(n);for(let i=0;i<n;i++){const x=i/(n-1)*2-1;c[i]=Math.tanh(x*4.5)*.8+x*.2;}
  return ENG_CURVE=c;
}
function engVoice(){
  const v={car:null,rpm:0},now=AC.currentTime;
  v.amp=AC.createGain();v.amp.gain.value=0;           // громкость голоса (сюда же модуляция неровности)
  v.pan=AC.createStereoPanner?AC.createStereoPanner():AC.createGain();
  v.lp=AC.createBiquadFilter();v.lp.type='lowpass';v.lp.Q.value=1.2;
  v.oscG=AC.createGain();v.oscG.gain.value=.7;v.oscG.connect(v.lp);v.src=null;   // петля вспышек (engSetCar)
  v.sub=AC.createOscillator();v.sub.type='sine';v.subG=AC.createGain();v.subG.gain.value=.5;   // гул коленвала на октаву ниже
  v.noise=AC.createBufferSource();v.noise.buffer=NOISE;v.noise.loop=true;
  v.bp=AC.createBiquadFilter();v.bp.type='bandpass';v.bp.Q.value=1.4;v.nG=AC.createGain();v.nG.gain.value=0;
  v.lfo=AC.createOscillator();v.lfo.type='triangle';v.lfoG=AC.createGain();v.lfoG.gain.value=0;
  v.sh=AC.createWaveShaper();v.sh.curve=engGrowlCurve();v.sh.oversample='2x';v.shG=AC.createGain();v.shG.gain.value=0;   // рык: гул коленвала, пропущенный через «перегруз»
  v.sub.connect(v.subG);v.subG.connect(v.lp);v.sub.connect(v.sh);v.sh.connect(v.shG);v.shG.connect(v.lp);v.lp.connect(v.amp);
  v.noise.connect(v.bp);v.bp.connect(v.nG);v.nG.connect(v.amp);
  v.lfo.connect(v.lfoG);v.lfoG.connect(v.amp.gain);
  v.amp.connect(v.pan);v.pan.connect(engBus());
  for(const o of[v.sub,v.lfo])o.start(now);v.noise.start(now,FR()*.9);
  return v;
}
// закрепить голос за машиной: своя петля вспышек по типу машины
function engSetCar(v,c){
  v.car=c;const id=Object.keys(SPECS).find(k=>SPECS[k]===c.spec)||'?',buf=engRattle(id,c.spec.engine);
  if(!v.src||v.src.buffer!==buf){if(v.src){try{v.src.stop();}catch(_){}v.src.disconnect();}
    v.src=AC.createBufferSource();v.src.buffer=buf;v.src.loop=true;v.src.connect(v.oscG);v.src.start(AC.currentTime,FR()*buf.duration);}
}
// обороты машины c (об/мин) и нагрузка 0…1 — из физики (ptDrive); s — доля максимальной скорости (лязг гусениц)
function engState(c){
  return{rpm:c.erpm||c.spec.engine.idle,load:c.eload||0,s:clamp(Math.abs(fwdOf(c))/c.spec.max,0,1)};
}
// каждый кадр: on — идёт игра (не меню, не пауза, не большая карта)
function updEngines(on){
  if(!AC)return;                                      // звук ещё не включён: браузер разрешает его только после клика/клавиши
  const bus=engBus(),now=AC.currentTime;
  on=on&&state!=='menu'&&!document.hidden;
  bus.gain.setTargetAtTime(on?ENGSND.vol:0,now,on?.15:.04);
  if(!on)return;
  // кто звучит: своя машина и ближайшие машины с водителем (припаркованные молчат)
  const R2=ENGSND.range*ENGSND.range,cand=[];
  for(const c of cars){if(c.dead||c.spec.heli||!c.driver)continue;   // у вертолёта свой звук винта (heli.js)
    if(player.car&&c!==player.car&&!c.script)continue;                                             // в своей машине слышен только свой мотор
    const d2=c.script?0:(c.x-player.x)**2+(c.y-player.y)**2;if(c===player.car||d2<R2)cand.push([c===player.car?-1:d2,c]);}
  cand.sort((a,b)=>a[0]-b[0]);
  const want=new Set(cand.slice(0,ENGSND.voices).map(x=>x[1]));
  for(const v of ENG_V)if(v.car&&!want.has(v.car))v.car=null;
  for(const c of want)if(!ENG_V.some(v=>v.car===c)){
    let v=ENG_V.find(v=>!v.car);if(!v){if(ENG_V.length>=ENGSND.voices)continue;v=engVoice();ENG_V.push(v);}
    engSetCar(v,c);v.rpm=engState(c).rpm;v.amp.gain.cancelScheduledValues(now);v.amp.gain.setValueAtTime(0,now);}
  for(const v of ENG_V){
    if(!v.car){v.amp.gain.setTargetAtTime(0,now,.05);v.lfoG.gain.setTargetAtTime(0,now,.05);continue;}
    const c=v.car,e=c.spec.engine,st=engState(c),mine=c===player.car||!!c.script;   // показную машину кат-сцены слышно как свою
    v.rpm+=(st.rpm-v.rpm)*Math.min(1,dt*(st.rpm>v.rpm?12:9));   // сглаживание поверх физики: переключение — быстрый, но не мгновенный спад
    const f=v.rpm/60*e.cyl/2,crank=v.rpm/60;
    const dist=mine?1:clamp(1-Math.hypot(c.x-player.x,c.y-player.y)/ENGSND.range,0,1)**1.5*ENGSND.traffic;
    const base=e.vol*dist*(.5+.5*st.load)*(.75+.25*(v.rpm-e.idle)/(e.max-e.idle));
    v.src.playbackRate.setTargetAtTime(f/ENG_REF,now,.02);v.sub.frequency.setTargetAtTime(f/2,now,.02);v.lfo.frequency.setTargetAtTime(crank,now,.02);
    const dz=e.diesel||0;                                          // дизель: фильтр не гасит стук вспышек даже на низких оборотах
    v.lp.frequency.setTargetAtTime(Math.min(9000,e.tone*(f*3.5+220+1600*st.load)+dz*(1500+1500*st.load)),now,.03);
    const gr=e.growl||0;
    v.shG.gain.setTargetAtTime(gr*(.5+.5*st.load)*2.2,now,.05);       // рык сильнее под газом, на сбросе — тарахтение
    v.amp.gain.setTargetAtTime(base,now,.04);
    v.lfoG.gain.setTargetAtTime(base*Math.min(.9,e.rough+gr*.9+dz*.4)*.35,now,.04);          // поверх петли громкость слегка «качается» с каждым оборотом
    const tracks=c.spec.tracks;                                    // гусеницы лязгают тем громче, чем быстрее
    v.bp.frequency.setTargetAtTime(tracks?700+500*st.s:Math.min(6000,f*4*e.tone+300),now,.05);
    v.nG.gain.setTargetAtTime((.08+.3*st.load)*(.25+e.rough)*e.tone+(tracks?1.4*st.s:0),now,.05);
    if(v.pan.pan)v.pan.pan.setTargetAtTime(mine?0:clamp((c.x-player.x)/(ENGSND.range*.6),-.8,.8),now,.05);
  }
}
// «Пик-пик» задним ходом: пищит машина с spec.beep, пока включена задняя (c.gear −1, ptDrive) и с водителем;
// начинает, когда покатилась назад, и не замолкает, пока задняя включена (стоит на задней — тоже пищит, как в жизни).
// Писки расписаны в AudioContext заранее (ровный ритм, не зависит от кадров); громкость — по расстоянию, слышно и из своей машины.
const BEEP_V=[];               // голоса: {car, osc, g (писк вкл/выкл), amp (расстояние), pan, next — когда следующий писк}
function beepVoice(){
  const v={car:null,next:0},b=ENGSND.beep,now=AC.currentTime;
  v.osc=AC.createOscillator();v.osc.type='square';v.osc.frequency.value=b.hz;
  v.lp=AC.createBiquadFilter();v.lp.type='lowpass';v.lp.frequency.value=b.hz*2.5;   // мягче голого квадрата — как пищалка за решёткой
  v.g=AC.createGain();v.g.gain.value=0;v.amp=AC.createGain();v.amp.gain.value=0;
  v.pan=AC.createStereoPanner?AC.createStereoPanner():AC.createGain();
  v.osc.connect(v.lp);v.lp.connect(v.g);v.g.connect(v.amp);v.amp.connect(v.pan);v.pan.connect(engBus());v.osc.start(now);
  return v;
}
function beepStop(v,now){v.car=null;v.g.gain.cancelScheduledValues(now);v.g.gain.setTargetAtTime(0,now,.01);}
// каждый кадр, после моторов (updEngines): on — как там
function updBeepers(on){
  if(!AC||!on||state==='menu'||document.hidden){if(AC)for(const v of BEEP_V)if(v.car)beepStop(v,AC.currentTime);return;}
  const b=ENGSND.beep,now=AC.currentTime,R2=b.range*b.range,back=.3*DATA_PXM/60,cand=[];   // назад быстрее 0.3 м/с — «покатилась»
  for(const c of cars){if(!c.spec.beep)continue;
    const run=!c.dead&&c.driver&&c.gear<0;
    c.beeping=run&&(c.beeping||fwdOf(c)<-back);if(!c.beeping)continue;
    const d2=(c.x-player.x)**2+(c.y-player.y)**2;if(c===player.car||d2<R2)cand.push([c===player.car?-1:d2,c]);}
  cand.sort((a,b)=>a[0]-b[0]);
  const want=new Set(cand.slice(0,b.voices).map(x=>x[1]));
  for(const v of BEEP_V)if(v.car&&!want.has(v.car))beepStop(v,now);
  for(const c of want)if(!BEEP_V.some(v=>v.car===c)){
    let v=BEEP_V.find(v=>!v.car);if(!v){if(BEEP_V.length>=b.voices)continue;v=beepVoice();BEEP_V.push(v);}
    v.car=c;v.g.gain.cancelScheduledValues(now);v.g.gain.setValueAtTime(0,now);v.next=now+.02;}
  for(const v of BEEP_V){if(!v.car)continue;const c=v.car,mine=c===player.car;
    while(v.next<now+.25){v.g.gain.setTargetAtTime(1,v.next,.003);v.g.gain.setTargetAtTime(0,v.next+b.on,.004);v.next+=b.on+b.off;}
    const dist=mine?1:clamp(1-Math.hypot(c.x-player.x,c.y-player.y)/b.range,0,1)**1.5;
    v.amp.gain.setTargetAtTime(b.vol*dist,now,.03);
    if(v.pan.pan)v.pan.pan.setTargetAtTime(mine?0:clamp((c.x-player.x)/(b.range*.6),-.8,.8),now,.05);}
}
// Визг шин при торможении (vehicles.json › braking › squeal): силу c.screech считает carPhysics. Звук — два дрожащих
// «пилящих» тона резины и немного узкополосного шума; чем быстрее едем, тем громче и выше.
const SKID_V=[];               // голоса: {car, noise, osc, osc2, lfo, bp, tone, amp, pan}
function skidVoice(){
  const v={car:null},now=AC.currentTime,hz=BRAKING.hz;
  v.noise=AC.createBufferSource();v.noise.buffer=NOISE;v.noise.loop=true;
  v.bp=AC.createBiquadFilter();v.bp.type='bandpass';v.bp.Q.value=14;v.bp.frequency.value=hz;
  v.nG=AC.createGain();v.nG.gain.value=2.5;           // узкий фильтр съедает почти весь шум — возвращаем громкость
  v.osc=AC.createOscillator();v.osc.type='sawtooth';v.osc.frequency.value=hz;v.osc2=AC.createOscillator();v.osc2.type='sawtooth';v.osc2.frequency.value=hz*1.48;
  v.tone=AC.createBiquadFilter();v.tone.type='bandpass';v.tone.Q.value=1.1;v.tone.frequency.value=hz*2;v.oG=AC.createGain();v.oG.gain.value=.7;
  v.lfo=AC.createOscillator();v.lfo.frequency.value=23+FR()*9;v.lfoG=AC.createGain();v.lfoG.gain.value=hz*.025;
  v.amp=AC.createGain();v.amp.gain.value=0;v.pan=AC.createStereoPanner?AC.createStereoPanner():AC.createGain();
  v.noise.connect(v.bp);v.bp.connect(v.nG);v.nG.connect(v.amp);v.osc.connect(v.tone);v.osc2.connect(v.tone);v.tone.connect(v.oG);v.oG.connect(v.amp);
  v.lfo.connect(v.lfoG);v.lfoG.connect(v.osc.frequency);v.lfoG.connect(v.osc2.frequency);v.lfoG.connect(v.bp.frequency);
  v.amp.connect(v.pan);v.pan.connect(engBus());
  v.osc.start(now);v.osc2.start(now);v.lfo.start(now);v.noise.start(now,FR()*.9);
  return v;
}
// каждый кадр, после моторов (updEngines): on — как там
function updSkids(on){
  if(!AC)return;
  const now=AC.currentTime,B=BRAKING,cand=[];
  if(on&&state!=='menu'&&!document.hidden)for(const c of cars){if(!(c.screech>0)||c.dead)continue;
    const d=c===player.car?0:Math.hypot(c.x-player.x,c.y-player.y);if(d<B.range)cand.push([c===player.car?-1:d,c]);}
  cand.sort((a,b)=>a[0]-b[0]);
  const want=new Set(cand.slice(0,B.voices).map(x=>x[1]));
  for(const v of SKID_V)if(v.car&&!want.has(v.car))v.car=null;
  for(const c of want)if(!SKID_V.some(v=>v.car===c)){
    let v=SKID_V.find(v=>!v.car);if(!v){if(SKID_V.length>=B.voices)continue;engBus();v=skidVoice();SKID_V.push(v);}
    v.car=c;}
  for(const v of SKID_V){
    const c=v.car;if(!c){v.amp.gain.setTargetAtTime(0,now,.05);continue;}
    const mine=c===player.car,dist=mine?1:clamp(1-Math.hypot(c.x-player.x,c.y-player.y)/B.range,0,1)**1.5;
    const f=B.hz*(.85+.25*c.screech);
    v.osc.frequency.setTargetAtTime(f,now,.05);v.osc2.frequency.setTargetAtTime(f*1.48,now,.05);v.tone.frequency.setTargetAtTime(f*2,now,.05);v.bp.frequency.setTargetAtTime(f,now,.05);
    v.amp.gain.setTargetAtTime(B.vol*c.screech*dist,now,.015);
    if(v.pan.pan)v.pan.pan.setTargetAtTime(mine?0:clamp((c.x-player.x)/(B.range*.6),-.8,.8),now,.05);
  }
}
// браузер разрешает звук только после действия игрока: на первом нажатии создаём AudioContext (audio() в weapons.js)
for(const ev of['keydown','pointerdown'])addEventListener(ev,()=>{try{audio();}catch(_){}},{once:true,capture:true});
