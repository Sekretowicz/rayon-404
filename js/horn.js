// «Район 404» — гудок и сирена: управление клавишами Shift и H в машине, синтез WebAudio без файлов.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
//
//  - H работает точно так же, как Shift (любая из клавиш: `HORN_KEYS`).
//  - Обычная машина: Shift зажат — гудок (две ноты вместе; у грузовых ниже — `vehicles.json › horn` = truck, ноты — `engine_sound › horn`).
//  - Служебная машина (`vehicles.json › emergency`: полиция, скорая, пожарная): короткое нажатие Shift (короче `hold_s`) включает / выключает
//    сирену с мигалками (`c.siren` — по нему рисуются мигалки в render/vehicles.js и света в render/light.js), Shift зажатый дольше — гудок.
//  - `c.sirenUser` — сирену включил игрок: выйдя из машины, он её гасит (задания парамедика и пожарного ставят `c.siren` сами — missions/paramedic.js, water.js).
//  - Сирену слышно у каждой машины с `c.siren` (и у едущей на вызов пожарной): голосов немного (`engine_sound › siren › voices`), ближайшие. У замёрзшей машины сирена молчит.
// Звук идёт через общую шину моторов (`engBus()` из engine.js): на паузе и в меню всё глохнет само.
'use strict';
const HORN_KEYS=['ShiftLeft','ShiftRight','KeyH'];   // клавиши гудка / сирены — действуют одинаково
const HORN={key:null,down:false,at:0,lastCar:null,v:null};   // key — какая клавиша зажата, down — клавиша зажата (и можно гудеть), at — когда нажали (с), lastCar — машина игрока в прошлом кадре, v — голос гудка
const SIREN_V=[];                                    // голоса сирен: {car, osc, lp, amp, pan}

// гудеть и включать сирену можно только за рулём, на ходу игры
function hornCar(){
  const c=drivenCar();
  return state==='play'&&c&&!c.dead&&!c.sink&&!c.spec.heli&&!GR.open&&!BM.open&&!SC.open&&!storyLocked()?c:null;
}
function toggleSiren(c){
  c.sirenUser=!c.sirenUser;c.siren=c.sirenUser;
  if(c.siren&&c.sph==null)c.sph=FR();     // у каждой сирены своя фаза напева
}
addEventListener('keydown',e=>{
  if(!HORN_KEYS.includes(e.code)||e.repeat||HORN.down)return;
  if(hornCar()){HORN.down=true;HORN.key=e.code;HORN.at=performance.now()/1000;}
});
addEventListener('keyup',e=>{
  if(e.code!==HORN.key)return;
  const c=hornCar();
  // служебная машина: короткое нажатие — сирена
  if(HORN.down&&c&&c.spec.emergency&&performance.now()/1000-HORN.at<ENGSND.horn.hold)cmdDo('siren');
  HORN.down=false;
});
addEventListener('blur',()=>{HORN.down=false;});

// ---------- ГУДОК ----------
// две пилообразные ноты через фильтр: гудок «жужжит», как настоящий; грузовой — ниже и гуще
function hornVoice(){
  const v={},now=AC.currentTime;
  v.g=AC.createGain();v.g.gain.value=0;v.lp=AC.createBiquadFilter();v.lp.type='lowpass';v.lp.Q.value=.7;
  v.o=[0,1].map(()=>{const o=AC.createOscillator();o.type='sawtooth';o.frequency.value=400;o.connect(v.lp);o.start(now);return o;});
  v.lp.connect(v.g);v.g.connect(engBus());
  return v;
}
function hornPlay(on,c){
  if(!AC)return;
  if(!HORN.v){if(!on)return;HORN.v=hornVoice();}
  const v=HORN.v,now=AC.currentTime,H=ENGSND.horn;
  if(on){
    const hz=c.spec.horn==='truck'?H.truck:H.car;
    if(!v.on){v.o.forEach((o,i)=>o.frequency.setValueAtTime(hz[i],now));v.lp.frequency.setValueAtTime(hz[1]*4.5,now);}
    v.g.gain.setTargetAtTime(H.vol*.5,now,.012);       // быстрое нарастание
  }else v.g.gain.setTargetAtTime(0,now,.025);         // и короткий спад
  v.on=on;
}

// ---------- СИРЕНА ----------
function sirenVoice(){
  const v={car:null},now=AC.currentTime;
  v.osc=AC.createOscillator();v.osc.type='sawtooth';v.osc.frequency.value=800;
  v.lp=AC.createBiquadFilter();v.lp.type='lowpass';v.lp.frequency.value=2600;v.lp.Q.value=.8;   // срезаем визг верхних гармоник
  v.amp=AC.createGain();v.amp.gain.value=0;
  v.pan=AC.createStereoPanner?AC.createStereoPanner():AC.createGain();
  v.osc.connect(v.lp);v.lp.connect(v.amp);v.amp.connect(v.pan);v.pan.connect(engBus());v.osc.start(now);
  return v;
}
// частота напева в момент t: wail — плавный подъём и спад (по экспоненте — на слух ровно), two_tone — две ноты по очереди
function sirenHz(S,t){
  const p=(t/S.per)%1;
  if(S.kind==='two_tone')return p<.5?S.hi:S.lo;
  const tri=p<.5?p*2:2-p*2,s=tri*tri*(3-2*tri);   // сглаженный треугольник
  return S.lo*Math.pow(S.hi/S.lo,s);
}
function updSirens(on){
  const SS=ENGSND.siren,now=AC.currentTime,R2=SS.range*SS.range,cand=[];
  if(on)for(const c of cars){if(c.dead||c.frozen>0||!c.spec.emergency||!(c.siren||(c.police&&copLights(c))))continue;   // полиция воет там же, где горят мигалки (погоня, блокпост, сцена); замёрзшая молчит, пока не оттает (freeze.js)
    const d2=(c.x-player.x)**2+(c.y-player.y)**2;if(c===player.car||d2<R2)cand.push([c===player.car?-1:d2,c]);}
  cand.sort((a,b)=>a[0]-b[0]);
  const want=new Set(cand.slice(0,SS.voices).map(x=>x[1]));
  for(const v of SIREN_V)if(v.car&&!want.has(v.car)){v.car=null;v.amp.gain.setTargetAtTime(0,now,.05);}
  for(const c of want)if(!SIREN_V.some(v=>v.car===c)){
    let v=SIREN_V.find(v=>!v.car);if(!v){if(SIREN_V.length>=SS.voices)continue;v=sirenVoice();SIREN_V.push(v);}
    v.car=c;}
  for(const v of SIREN_V){if(!v.car)continue;const c=v.car,mine=c===player.car,S=SS[c.spec.emergency];
    if(c.sph==null)c.sph=FR();
    const hz=sirenHz(S,time+c.sph*S.per),jump=S.kind==='two_tone';
    v.osc.frequency.setTargetAtTime(hz,now,jump?.006:.03);
    const dist=mine?1:clamp(1-Math.hypot(c.x-player.x,c.y-player.y)/SS.range,0,1)**1.5;
    v.amp.gain.setTargetAtTime(SS.vol*.22*dist*(mine?.8:1),now,.05);   // изнутри своей машины чуть тише
    if(v.pan.pan)v.pan.pan.setTargetAtTime(mine?0:clamp((c.x-player.x)/(SS.range*.6),-.8,.8),now,.05);}
}

// шаг мира (update.js): вышел из машины — мигалки гаснут
let sirenCar=null;
function sirenStep(){
  const c=state==='play'?player.car:null,o=sirenCar;
  if(o&&o!==c&&o.sirenUser){o.sirenUser=false;o.siren=false;}
  sirenCar=c;
}
// каждый кадр, после моторов (updEngines): on — как там
function updHorn(on){
  const c=state==='play'?player.car:null;
  if(!AC)return;
  on=on&&state!=='menu'&&!document.hidden;
  const h=hornCar(),H=ENGSND.horn;
  const honk=on&&!!h&&HORN.down&&(!h.spec.emergency||performance.now()/1000-HORN.at>=H.hold);   // служебная: сперва ждём, не тап ли это
  if(!h)HORN.down=false;
  hornPlay(honk,h||c);
  updSirens(on);
}
