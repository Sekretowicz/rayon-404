// «Район 404» — клавиатура, мышь, тач, кнопки, масштаб.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ВВОД ----------
const keys={};let actPress=false,btnAct=false,joy=null;
addEventListener('keydown',e=>{keys[e.code]=true;
  if(SAVES.open){if(e.code==='Escape'&&!e.repeat)savesClose();e.preventDefault();return;}   // окно сохранений (ui/saves.js) — над меню паузы и главным меню
  if(PAUSE.open&&!GR.open){if(e.code==='Escape'&&!e.repeat)pauseClose();e.preventDefault();return;}   // меню паузы (pause.js): игра стоит, Esc закрывает
  if(e.code==='Escape'&&!e.repeat&&!GR.open&&!BM.open&&pauseCan()){pauseOpen();e.preventDefault();return;}
  if(e.code==='KeyG'&&!e.repeat){if(GR.open)closeGarage();else if(rideKeyG())e.preventDefault();return;}   // G: сесть пассажиром / вызвать такси к метке (справочник машин — в главном меню)
  if(GR.open){if(e.code==='Escape')closeGarage();if(e.code.startsWith('Arrow')||e.code==='Space')e.preventDefault();return;}
  if(e.code==='KeyM'&&!e.repeat){BM.open?closeBigMap():openBigMap();return;}
  if(BM.open){if(e.code==='Escape')closeBigMap();
    if(e.code==='Equal'||e.code==='NumpadAdd')bmZoomAt(VW/2,VH/2,BM.z*1.25);
    if(e.code==='Minus'||e.code==='NumpadSubtract')bmZoomAt(VW/2,VH/2,BM.z/1.25);
    if(e.code.startsWith('Arrow')||e.code==='Space')e.preventDefault();return;}
  if(e.code==='Equal'||e.code==='NumpadAdd')setZoom(zoomMul*1.15);
  if(e.code==='Minus'||e.code==='NumpadSubtract')setZoom(zoomMul/1.15);
  if(e.code==='KeyV'&&!e.repeat&&state==='play')setCamMode((camMode+1)%CAM_MODES.length);
  const inHeli=!!heliCar();                       // в вертолёте Q / E — крен (heli.js), а не оружие
  const manIn=state==='play'&&player.car&&manualBox&&!inHeli;   // механика (vehicles.js): E — передача вверх, Q — вниз (вместо смены оружия)
  if(manIn&&(e.code==='KeyQ'||e.code==='KeyE')){if(!e.repeat)shiftGear(e.code==='KeyE'?1:-1);e.preventDefault();return;}
  if(state==='play'&&player.car&&!inHeli&&e.code==='KeyB'&&!e.repeat)toggleGearbox();   // коробка: автомат ⇄ механика
  if(e.code==='KeyF'){if(!e.repeat)toggleCar();e.preventDefault();}   // сесть / выйти (машина, метро) — только F
  if(e.code==='Tab'){if(!e.repeat)toggleMission();e.preventDefault();}
  if(e.code==='Space'){if(!e.repeat)actPress=true;e.preventDefault();}
  if(!e.repeat){if(e.code==='KeyQ'){if(!inHeli)switchWeapon();}else if(/^Digit[1-9]$/.test(e.code)){switchSlot(+e.code[5]);}else if(e.code==='KeyR')startReload();}   // цифры — оружие по порядку weapons.json
  if(e.code.startsWith('Arrow'))e.preventDefault();});
addEventListener('keyup',e=>{keys[e.code]=false;});
// Tab — задание машины, в которой сидишь: такси — смена, полиция — патруль, скорая — парамедик, пожарная — пожарный. Идущее задание Tab заканчивает
function toggleMission(){
  if(state!=='play'||storyLocked())return;
  if(RACE)return raceCancel();                    // идёт гонка: Tab отменяет её, другие миссии недоступны (missions/race.js)
  if(taxi)return toggleTaxi();
  if(vig)return toggleVig();
  if(jobActive())return toggleJob();
  const c=player.car;
  if(c&&c.pass){toast(t('ride.passenger'),'#ccc',1.4);return;}   // пассажир — не за рулём
  if(isTaxiCar(c))return toggleTaxi();
  if(isPatrolCar(c))return toggleVig();
  if(isAmbulance(c)||isFireTruck(c)||isBurgVan(c))return toggleJob();
  toast(t('toast.no_mission'),'#ccc',1.6);
}
// масштаб: +/−, Ctrl+колесо (и щипок на тачпаде), на тач-экране — щипок двумя пальцами (запоминается);
// просто колесо — только в ручном режиме камеры
let zoomMul=1;try{zoomMul=clamp(+localStorage.getItem('r404zoom')||1,CAMERA.zoomMin,CAMERA.zoomMax);}catch(_){}   // пределы — data/camera.json › zoom_limits
function setZoom(m){zoomMul=clamp(m,CAMERA.zoomMin,CAMERA.zoomMax);try{localStorage.setItem('r404zoom',zoomMul);}catch(_){}}
// режимы камеры (V, по кругу, запоминается): близко / средне / далеко — масштаб из data/camera.json › presets, поверх него
// автоприближение (update.js); ручной — масштаб колесом, без автоприближения
const CAM_MODES=['near','mid','far','manual'];
let camMode=1;try{const v=localStorage.getItem('r404cam');if(v!=null&&+v>=0&&+v<CAM_MODES.length)camMode=+v|0;}catch(_){}
const camManual=()=>CAM_MODES[camMode]==='manual';
function setCamMode(m){camMode=m;setZoom(1);   // ручная поправка колесом сбрасывается — режим даёт ровно свой масштаб
  try{localStorage.setItem('r404cam',m);}catch(_){}toast(t(['toast.cam_near','toast.cam_mid','toast.cam_far','toast.cam_manual'][m]),'#e6e6e6',2.6);}
const camPreset=()=>CAMERA.presets[CAM_MODES[camMode]]??CAMERA.presets.mid;
// Пешком WASD — по экрану. С зажатой ПКМ — прицеливание: взгляд за курсором, W — к курсору, S — от него, A/D — вбок поперёк
// прицела; отпустил — снова по экрану. Смена ПКМ на ходу не дёргает: зажатые клавиши ведут по-старому до нового нажатия
// (walkLatch в controlPlayer).
// Угол от игрока к курсору (взгляд и прицел); курсор почти на игроке — прежний угол.
// fromCam — от центра экрана: для направления ходьбы. Камера догоняет игрока с запаздыванием, и угол от самого игрока
// на неподвижный курсор поворачивался бы на ходу — шаг вбок уходил бы в дугу
function mouseFacing(fromCam){const dx=mouse.x-(fromCam?VW/2:VW/2+(player.x-cam.x)*cam.z),dy=mouse.y-(fromCam?VH/2:VH/2+(player.y-cam.y)*cam.z);
  return Math.hypot(dx,dy)<CAMERA.dead?player.a:Math.atan2(dy,dx);}
cv.addEventListener('wheel',e=>{e.preventDefault();if(GR.open){GR.scroll+=e.deltaY;grClamp();return;}if(BM.open){bmZoomAt(e.clientX,e.clientY,BM.z*Math.pow(1.0015,-e.deltaY));return;}
  const dy=e.deltaMode===1?e.deltaY*33:e.deltaMode===2?e.deltaY*VH:e.deltaY;   // строки/страницы → пиксели
  if(e.ctrlKey||e.metaKey||camManual())setZoom(zoomMul*Math.pow(1.0015,-dy));},{passive:false});
const ptrs=new Map();let pinch=null;
const pinchDist=()=>{const[a,b]=[...ptrs.values()];return Math.hypot(a.x-b.x,a.y-b.y)||1;};
function cvDown(e){if(state==='menu'&&!GR.open)return;   // в меню клики по холсту молчат, кроме справочника машин (там крестик и перекраска)
  if(burgBusy()){burgClick();e.preventDefault();return;}   // взлом сигнализации: тап и клик — нажатие (missions/burglar.js)
  if(GR.open){try{cv.setPointerCapture(e.pointerId);}catch(_){}GR.drag={id:e.pointerId,y:e.clientY,sx:e.clientX,sy:e.clientY,moved:false};e.preventDefault();return;}
  if(BM.open){try{cv.setPointerCapture(e.pointerId);}catch(_){}bmPointerDown(e);e.preventDefault();return;}
  if(e.clientX>=VW-MM-12&&e.clientX<=VW-12&&e.clientY>=12&&e.clientY<=12+MM){openBigMap();e.preventDefault();return;} // тап по миникарте
  if(e.pointerType!=='mouse'&&gunHudHit(e.clientX,e.clientY)){switchWeapon();e.preventDefault();return;}               // тап по оружию под миникартой — следующее
  if(e.pointerType==='mouse'&&(hoseCar()||tankCar()||heliCar())){if(e.button===0||e.button===2){mouse.x=e.clientX;mouse.y=e.clientY;mouse.t=performance.now();if(e.button===0)mouse.down=true;else mouse.alt=true;}e.preventDefault();return;}   // в пожарной машине ЛКМ — струя, в вертолёте ЛКМ — пушка, ПКМ — ракеты
  if(e.pointerType==='mouse'&&player.gun==='fist'&&!player.car&&e.button===0){mouse.x=e.clientX;mouse.y=e.clientY;mouse.t=performance.now();   // с кулаками ЛКМ — удар в сторону курсора
    const[wx,wy]=mouseWorld();player.a=Math.atan2(wy-player.y,wx-player.x);actPress=true;e.preventDefault();return;}
  if(e.pointerType==='mouse'&&!player.car&&e.button===2){mouse.x=e.clientX;mouse.y=e.clientY;mouse.t=performance.now();mouse.alt=true;e.preventDefault();return;}   // пешком ПКМ — прицеливание
  if(e.pointerType==='mouse'&&player.gun!=='fist'&&!player.car){if(e.button===0){mouse.x=e.clientX;mouse.y=e.clientY;mouse.t=performance.now();actPress=true;mouse.down=true;}e.preventDefault();return;} // со стволом ЛКМ — выстрел по курсору
  ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});try{cv.setPointerCapture(e.pointerId);}catch(_){}
  if(ptrs.size===2){joy=null;pinch={d:pinchDist(),z:zoomMul};}
  else if(!joy&&!pinch)joy={id:e.pointerId,ox:e.clientX,oy:e.clientY,x:e.clientX,y:e.clientY};
  e.preventDefault();}
cv.addEventListener('pointerdown',cvDown);
// вторая кнопка мыши, нажатая при уже зажатой первой (ЛКМ во время прицеливания ПКМ), приходит не pointerdown, а pointermove
// с e.button ≠ −1 — разбираем как нажатие / отпускание
function mouseUp(e){if(e.pointerType!=='mouse')return;if(e.button===0)mouse.down=false;if(e.button===2)mouse.alt=false;}
cv.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'){mouse.x=e.clientX;mouse.y=e.clientY;mouse.t=performance.now();
    if((e.button===0||e.button===2)&&!GR.open&&!BM.open){if(e.buttons&(e.button===0?1:2))return cvDown(e);mouseUp(e);}}
  if(GR.open){const d=GR.drag;if(d&&e.pointerId===d.id){GR.scroll-=e.clientY-d.y;d.y=e.clientY;if(Math.hypot(e.clientX-d.sx,e.clientY-d.sy)>6)d.moved=true;grClamp();}return;}
  if(BM.open){bmPointerMove(e);return;}const p=ptrs.get(e.pointerId);if(p){p.x=e.clientX;p.y=e.clientY;}
  if(pinch&&ptrs.size>=2)setZoom(pinch.z*pinchDist()/pinch.d);
  else if(joy&&e.pointerId===joy.id){joy.x=e.clientX;joy.y=e.clientY;}});
const endJ=e=>{if(GR.open){const d=GR.drag;if(d&&e.pointerId===d.id){GR.drag=null;if(!d.moved&&e.type==='pointerup')grTap(e.clientX,e.clientY);}return;}if(BM.open){bmPointerUp(e);return;}ptrs.delete(e.pointerId);if(ptrs.size<2)pinch=null;if(joy&&e.pointerId===joy.id)joy=null;};
addEventListener('pointerup',mouseUp);addEventListener('blur',()=>{mouse.down=mouse.alt=false;});   // ЛКМ отпущена — автомат замолкает
cv.addEventListener('pointerup',endJ);cv.addEventListener('pointercancel',endJ);
function joyVec(){if(!joy)return[0,0,0];let dx=joy.x-joy.ox,dy=joy.y-joy.oy;const m=Math.hypot(dx,dy),R0=60;
  if(m>R0){joy.ox=joy.x-dx/m*R0;joy.oy=joy.y-dy/m*R0;dx=dx/m*R0;dy=dy/m*R0;}return[dx/R0,dy/R0,Math.min(1,m/R0)];}
const bCar=document.getElementById('bCar'),bAct=document.getElementById('bAct');
bCar.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();toggleCar();});
const bTaxi=document.getElementById('bTaxi');
bTaxi.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();if(!missionLock())toggleTaxi();});
const bJob=document.getElementById('bJob');
bJob.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();if(!missionLock())toggleJob();});
const bVig=document.getElementById('bVig');
bVig.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();if(!missionLock())toggleVig();});
bAct.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();btnAct=true;actPress=true;bAct.classList.add('on');});
const bGun=document.getElementById('bGun');
let btnAlt=false;                                  // кнопка ОРУЖИЕ в вертолёте — РАКЕТЫ (держишь — пускает)
bGun.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();if(heliCar())btnAlt=true;else switchWeapon();});
for(const ev of['pointerup','pointercancel','pointerleave'])bGun.addEventListener(ev,()=>{btnAlt=false;});
cv.addEventListener('contextmenu',e=>e.preventDefault());
const upAct=e=>{btnAct=false;bAct.classList.remove('on');};
bAct.addEventListener('pointerup',upAct);bAct.addEventListener('pointercancel',upAct);bAct.addEventListener('pointerleave',upAct);
document.getElementById('carsBtn').addEventListener('click',()=>openGarage());   // справочник машин из главного меню (ui/garage.js)
document.getElementById('play').addEventListener('click',()=>{document.getElementById('menu').style.display='none';state='play';toast(t('toast.intro'),'#fff',4);
  if(isCoarse()){const el=document.documentElement,fs=el.requestFullscreen||el.webkitRequestFullscreen;   // телефон: во весь экран (на iPhone не бывает — тогда «На экран Домой»)
    if(fs&&!document.fullscreenElement)try{const p=fs.call(el,{navigationUI:'hide'});if(p&&p.catch)p.catch(()=>{});}catch(_){}}
  keepAwake();});
// пока идёт игра, экран телефона не гаснет (Screen Wake Lock); браузер снимает блокировку, когда вкладка скрыта, — берём заново при возврате
let wakeLock=null;
function keepAwake(){if(!navigator.wakeLock||wakeLock||document.hidden||state==='menu')return;
  navigator.wakeLock.request('screen').then(l=>{wakeLock=l;l.addEventListener('release',()=>{wakeLock=null;});}).catch(()=>{});}
document.addEventListener('visibilitychange',keepAwake);
if(!matchMedia('(pointer:coarse)').matches)document.getElementById('btns').style.display='none';

// «Защёлка»: нажал или отпустил ПКМ на ходу — зажатые клавиши ведут по-прежнему, пока не нажмёшь новую или не отпустишь все.
// walkA — «вперёд» прошлого кадра (−π/2 — вверх по экрану), walkLatch — {a, кнопки, зажатые в момент смены}
let walkA=-PI/2,walkAim=false,walkLatch=null;
function controlPlayer(k){
  if(player.car&&player.car.pass){player.x=player.car.x;player.y=player.car.y;return null;}   // пассажир: машину ведёт водитель (missions/ride.js)
  if(METRO_P||storyLocked())return null;            // в поезде метро (metro.js) и в кат-сцене (story.js): ни ходьбы, ни стрельбы
  const up=keys.KeyW||keys.ArrowUp,dn=keys.KeyS||keys.ArrowDown,lf=keys.KeyA||keys.ArrowLeft,rt=keys.KeyD||keys.ArrowRight;
  const hold=!!(keys.Space||btnAct),[jx,jy,jm]=joyVec(),kb=up||dn||lf||rt;
  if(player.car){
    const c=player.car;let thr=0,st=0;
    if(kb){thr=(up?1:0)-(dn?1:0);st=(rt?1:0)-(lf?1:0);}
    if(keys.KeyR&&!lf&&!rt&&!c.spec.heli){const la=laneAssist(c,k);if(la!=null)st=la;}   // R — выровняться по улице (A/D перебивают)
    else if(jm>.25){const ta=Math.atan2(jy,jx),df=angDiff(ta,c.a),fw=fwdOf(c);
      if(Math.abs(df)<2.0||(fw>2.5&&Math.abs(df)<2.7)){thr=jm;st=clamp(df*2.5,-1,1);}
      else{thr=-jm;st=-clamp(angDiff(ta,c.a+PI)*2.5,-1,1);}}
    player.x=c.x;player.y=c.y;
    return[thr,st,hold&&!c.spec.cannon];   // в танке Пробел — выстрел, а не ручник
  }
  if(burgBusy()){if(actPress)burgClick();return null;}   // взлом сигнализации: стоим и жмём (missions/burglar.js)
  let mx=0,my=0;const mm=mouse.alt&&!isCoarse();   // зажата ПКМ — прицеливание
  if(mm!==walkAim){walkAim=mm;walkLatch=kb?{a:walkA,up,dn,lf,rt}:null;}
  if(walkLatch&&(!kb||up&&!walkLatch.up||dn&&!walkLatch.dn||lf&&!walkLatch.lf||rt&&!walkLatch.rt))walkLatch=null;
  walkA=walkLatch?walkLatch.a:mm?mouseFacing(true):-PI/2;
  if(kb){const fa=walkA,f=(up?1:0)-(dn?1:0),s=(rt?1:0)-(lf?1:0);   // вперёд — по fa (к курсору при прицеле, вверх по экрану без него), вбок — поперёк
    mx=Math.cos(fa)*f-Math.sin(fa)*s;my=Math.sin(fa)*f+Math.cos(fa)*s;const m=Math.hypot(mx,my)||1;mx/=m;my/=m;}
  else if(jm>.15){mx=jx;my=jy;}
  const aim=mm||player.gun!=='fist'&&mouseAim();   // с ПКМ, а со стволом и мышью и без неё смотрим на курсор, а идём куда угодно
  if(mm)player.a=mouseFacing();else if(aim){const[wx,wy]=mouseWorld();player.a=Math.atan2(wy-player.y,wx-player.x);}
  const sp=2.4*FOOT*(player.swim?FIRE.swim:1)*(player.crate?BURG.carry:1);   // с ящиком в руках — медленнее (jobs.json › burglar › carry_speed)                // в воде — медленнее (data/fire.json › swimming)
  if(mx||my){player.mvT=time;if(!aim)player.a=Math.atan2(my,mx);player.step+=dt*(player.swim?6:12)*FOOT;moveCircle(player,mx*sp*k,my*sp*k,5,true);}
  if(player.crate){}                                // с ящиком в руках не бьют и не стреляют
  else if(actPress){if(player.gun==='fist'||WEAPONS[player.gun].melee)punch();else fire();}
  else if((hold||mouse.down)&&WEAPONS[player.gun].auto)fire(true);   // автомат: стреляет, пока держишь кнопку
  return null;
}
