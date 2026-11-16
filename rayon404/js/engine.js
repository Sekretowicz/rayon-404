// «Район 404» — звук моторов: синтез WebAudio без файлов, у каждой машины свой (vehicles.json › engine).
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
//
// Как звучит мотор:
//  - обороты считаются по скорости: скорость делится на передачи (engine.gears), в каждой передаче обороты растут
//    от ~45% до max_rpm (на высшей — до 85%), при переключении падают — слышно «вжж… вжж…»; под газом обороты чуть выше, на месте газ — перегазовка;
//  - основной тон — частота вспышек в цилиндрах: обороты/60 × цилиндры/2 (4 цилиндра на холостых ~25 Гц, спорткар на отсечке ~400 Гц);
//    волна — «гребёнка» гармоник, фильтр открывается под нагрузкой (tone — насколько ярко);
//  - неровность (rough) — модуляция громкости частотой коленвала: бурление V8, тарахтение дизеля; плюс шум выхлопа/впуска;
//  - у гусениц (танк) — ещё лязг траков, растущий со скоростью.
// Голосов немного (engine_sound.voices): машина игрока и ближайшие машины с водителем. Голос закреплён за машиной,
// пока она среди ближайших, — иначе звук бы прыгал.
'use strict';
const ENG_V=[];                // голоса: {car, osc, sub, lfo, …}
let ENG_BUS=null,ENG_WAVE=null;
// общий выход моторов: через него всё глушится на паузе, в меню и в свёрнутой вкладке
function engBus(){
  if(ENG_BUS)return ENG_BUS;
  ENG_BUS=AC.createGain();ENG_BUS.gain.value=0;ENG_BUS.connect(AC.destination);
  // волна вспышек: нечётные гармоники сильнее (рычание), чётные слабее, высокие быстро спадают
  const n=24,re=new Float32Array(n),im=new Float32Array(n);
  for(let i=1;i<n;i++)im[i]=(i%2?1:.55)/Math.pow(i,1.15);
  ENG_WAVE=AC.createPeriodicWave(re,im);
  if(!NOISE){const m=AC.sampleRate|0;NOISE=AC.createBuffer(1,m,AC.sampleRate);const d=NOISE.getChannelData(0);for(let i=0;i<m;i++)d[i]=Math.random()*2-1;}
  return ENG_BUS;
}
function engVoice(){
  const v={car:null,rpm:0},now=AC.currentTime;
  v.amp=AC.createGain();v.amp.gain.value=0;           // громкость голоса (сюда же модуляция неровности)
  v.pan=AC.createStereoPanner?AC.createStereoPanner():AC.createGain();
  v.lp=AC.createBiquadFilter();v.lp.type='lowpass';v.lp.Q.value=1.2;
  v.osc=AC.createOscillator();v.osc.setPeriodicWave(ENG_WAVE);
  v.sub=AC.createOscillator();v.sub.type='sine';v.subG=AC.createGain();v.subG.gain.value=.5;   // гул коленвала на октаву ниже
  v.noise=AC.createBufferSource();v.noise.buffer=NOISE;v.noise.loop=true;
  v.bp=AC.createBiquadFilter();v.bp.type='bandpass';v.bp.Q.value=1.4;v.nG=AC.createGain();v.nG.gain.value=0;
  v.lfo=AC.createOscillator();v.lfo.type='triangle';v.lfoG=AC.createGain();v.lfoG.gain.value=0;
  v.osc.connect(v.lp);v.sub.connect(v.subG);v.subG.connect(v.lp);v.lp.connect(v.amp);
  v.noise.connect(v.bp);v.bp.connect(v.nG);v.nG.connect(v.amp);
  v.lfo.connect(v.lfoG);v.lfoG.connect(v.amp.gain);
  v.amp.connect(v.pan);v.pan.connect(engBus());
  for(const o of[v.osc,v.sub,v.lfo])o.start(now);v.noise.start(now,R()*.9);
  return v;
}
// обороты машины c (об/мин) и нагрузка 0…1 — по скорости, передаче и газу
function engState(c){
  const e=c.spec.engine,ca=Math.cos(c.a),sa=Math.sin(c.a),fw=c.vx*ca+c.vy*sa,thr=c.thr||0;
  const s=clamp(Math.abs(fw)/c.spec.max,0,1),pos=s*e.gears,g=Math.min(e.gears-1,Math.floor(pos)),loc=pos-g;
  let fr=(g===0?loc:.45+.55*loc)*(g===e.gears-1?.85:1);   // доля от холостых до max_rpm внутри передачи; на высшей — не до отсечки
  const load=thr!==0&&(Math.abs(fw)<.3||Math.sign(thr)===Math.sign(fw))?Math.abs(thr):0;   // тормоз — не нагрузка
  if(s<.06&&load>0)fr=Math.max(fr,.3*load);            // газ на месте: перегазовка
  return{rpm:e.idle+(e.max-e.idle)*clamp(fr*(.88+.12*load),0,1),load,s};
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
  for(const c of cars){if(c.dead||c.spec.heli||(!c.driver&&c!==player.car))continue;   // у вертолёта свой звук винта (heli.js)
    const d2=(c.x-player.x)**2+(c.y-player.y)**2;if(c===player.car||d2<R2)cand.push([c===player.car?-1:d2,c]);}
  cand.sort((a,b)=>a[0]-b[0]);
  const want=new Set(cand.slice(0,ENGSND.voices).map(x=>x[1]));
  for(const v of ENG_V)if(v.car&&!want.has(v.car))v.car=null;
  for(const c of want)if(!ENG_V.some(v=>v.car===c)){
    let v=ENG_V.find(v=>!v.car);if(!v){if(ENG_V.length>=ENGSND.voices)continue;v=engVoice();ENG_V.push(v);}
    v.car=c;v.rpm=engState(c).rpm;v.amp.gain.cancelScheduledValues(now);v.amp.gain.setValueAtTime(0,now);}
  for(const v of ENG_V){
    if(!v.car){v.amp.gain.setTargetAtTime(0,now,.05);v.lfoG.gain.setTargetAtTime(0,now,.05);continue;}
    const c=v.car,e=c.spec.engine,st=engState(c),mine=c===player.car;
    v.rpm+=(st.rpm-v.rpm)*Math.min(1,dt*(st.rpm>v.rpm?7:5));   // обороты не скачут мгновенно, переключение — быстрый спад
    const f=v.rpm/60*e.cyl/2,crank=v.rpm/60;
    const dist=mine?1:clamp(1-Math.hypot(c.x-player.x,c.y-player.y)/ENGSND.range,0,1)**1.5*ENGSND.traffic;
    const base=e.vol*dist*(.5+.5*st.load)*(.75+.25*(v.rpm-e.idle)/(e.max-e.idle));
    v.osc.frequency.setTargetAtTime(f,now,.02);v.sub.frequency.setTargetAtTime(f/2,now,.02);v.lfo.frequency.setTargetAtTime(crank,now,.02);
    v.lp.frequency.setTargetAtTime(Math.min(9000,e.tone*(f*3.5+220+1600*st.load)),now,.03);
    v.amp.gain.setTargetAtTime(base,now,.04);
    v.lfoG.gain.setTargetAtTime(base*e.rough*.8,now,.04);           // неровность: громкость «качается» с каждым оборотом
    const tracks=c.spec.tracks;                                    // гусеницы лязгают тем громче, чем быстрее
    v.bp.frequency.setTargetAtTime(tracks?700+500*st.s:Math.min(6000,f*4*e.tone+300),now,.05);
    v.nG.gain.setTargetAtTime((.08+.3*st.load)*(.25+e.rough)*e.tone+(tracks?1.4*st.s:0),now,.05);
    if(v.pan.pan)v.pan.pan.setTargetAtTime(mine?0:clamp((c.x-player.x)/(ENGSND.range*.6),-.8,.8),now,.05);
  }
}
// браузер разрешает звук только после действия игрока: на первом нажатии создаём AudioContext (audio() в weapons.js)
for(const ev of['keydown','pointerdown'])addEventListener(ev,()=>{try{audio();}catch(_){}},{once:true,capture:true});
