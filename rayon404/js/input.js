// «Район 404» — клавиатура, мышь, тач, кнопки, масштаб.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ВВОД ----------
const keys={};let actPress=false,btnAct=false,joy=null;
addEventListener('keydown',e=>{keys[e.code]=true;
  if(e.code==='KeyG'&&!e.repeat){GR.open?closeGarage():openGarage();return;}
  if(GR.open){if(e.code==='Escape')closeGarage();if(e.code.startsWith('Arrow')||e.code==='Space')e.preventDefault();return;}
  if(e.code==='KeyM'&&!e.repeat){BM.open?closeBigMap():openBigMap();return;}
  if(BM.open){if(e.code==='Escape')closeBigMap();
    if(e.code==='Equal'||e.code==='NumpadAdd')bmZoomAt(VW/2,VH/2,BM.z*1.25);
    if(e.code==='Minus'||e.code==='NumpadSubtract')bmZoomAt(VW/2,VH/2,BM.z/1.25);
    if(e.code.startsWith('Arrow')||e.code==='Space')e.preventDefault();return;}
  if(e.code==='Equal'||e.code==='NumpadAdd')setZoom(zoomMul*1.15);
  if(e.code==='Minus'||e.code==='NumpadSubtract')setZoom(zoomMul/1.15);
  if(e.code==='KeyE'||e.code==='KeyF'||e.code==='Enter'){if(!e.repeat)toggleCar();e.preventDefault();}
  if(e.code==='KeyT'&&!e.repeat)toggleTaxi();
  if(e.code==='KeyV'&&!e.repeat)toggleVig();
  if(e.code==='Space'){if(!e.repeat)actPress=true;e.preventDefault();}
  if(!e.repeat){if(e.code==='KeyQ')switchWeapon();else if(/^Digit[1-9]$/.test(e.code)){const id=GUN_ORDER[+e.code[5]-1];if(id)switchWeapon(id);}else if(e.code==='KeyR')startReload();   // цифры — оружие по порядку weapons.json
    else if((e.code==='ShiftLeft'||e.code==='ShiftRight')&&state==='play')setWheelGun(!wheelGun);}
  if(e.code.startsWith('Arrow'))e.preventDefault();});
addEventListener('keyup',e=>{keys[e.code]=false;});
// масштаб: колесо, +/−, щипок двумя пальцами (запоминается). Shift переключает колесо пешком: масштаб ↔ смена оружия;
// в машине колесо — всегда масштаб. Ctrl+колесо (и щипок на тачпаде) — масштаб в любом режиме
let zoomMul=1;try{zoomMul=clamp(+localStorage.getItem('r404zoom')||1,.45,2.5);}catch(_){}
function setZoom(m){zoomMul=clamp(m,.45,2.5);try{localStorage.setItem('r404zoom',zoomMul);}catch(_){}}
let wheelAcc=0,wheelT=0,wheelGun=false;try{wheelGun=localStorage.getItem('r404wheel')==='gun';}catch(_){}
function setWheelGun(on){wheelGun=on;try{localStorage.setItem('r404wheel',on?'gun':'zoom');}catch(_){}toast(t(on?'toast.wheel_weapons':'toast.wheel_zoom'),'#e6e6e6',1.6);}
cv.addEventListener('wheel',e=>{e.preventDefault();if(GR.open){GR.scroll+=e.deltaY;grClamp();return;}if(BM.open){bmZoomAt(e.clientX,e.clientY,BM.z*Math.pow(1.0015,-e.deltaY));return;}
  const dy=e.deltaMode===1?e.deltaY*33:e.deltaMode===2?e.deltaY*VH:e.deltaY;   // строки/страницы → пиксели
  if(e.ctrlKey||e.metaKey||!wheelGun||player.car){setZoom(zoomMul*Math.pow(1.0015,-dy));return;}
  const now=performance.now();if(now-wheelT>250)wheelAcc=0;wheelT=now;   // тачпад шлёт много мелких шагов — копим до щелчка
  wheelAcc+=dy;if(Math.abs(wheelAcc)>=60){switchWeapon(null,wheelAcc>0?1:-1);wheelAcc=0;}},{passive:false});
const ptrs=new Map();let pinch=null;
const pinchDist=()=>{const[a,b]=[...ptrs.values()];return Math.hypot(a.x-b.x,a.y-b.y)||1;};
cv.addEventListener('pointerdown',e=>{if(state==='menu')return;
  if(GR.open){try{cv.setPointerCapture(e.pointerId);}catch(_){}GR.drag={id:e.pointerId,y:e.clientY,sx:e.clientX,sy:e.clientY,moved:false};e.preventDefault();return;}
  if(BM.open){try{cv.setPointerCapture(e.pointerId);}catch(_){}bmPointerDown(e);e.preventDefault();return;}
  if(e.clientX>=VW-MM-12&&e.clientX<=VW-12&&e.clientY>=12&&e.clientY<=12+MM){openBigMap();e.preventDefault();return;} // тап по миникарте
  if(e.pointerType!=='mouse'&&gunHudHit(e.clientX,e.clientY)){switchWeapon();e.preventDefault();return;}               // тап по оружию под миникартой — следующее
  if(e.pointerType==='mouse'&&(hoseCar()||tankCar())){if(e.button===0){mouse.x=e.clientX;mouse.y=e.clientY;mouse.t=performance.now();mouse.down=true;}e.preventDefault();return;}   // в пожарной машине ЛКМ — струя
  if(e.pointerType==='mouse'&&player.gun!=='fist'&&!player.car){if(e.button===0){mouse.x=e.clientX;mouse.y=e.clientY;mouse.t=performance.now();actPress=true;mouse.down=true;}e.preventDefault();return;} // со стволом ЛКМ — выстрел по курсору
  ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});try{cv.setPointerCapture(e.pointerId);}catch(_){}
  if(ptrs.size===2){joy=null;pinch={d:pinchDist(),z:zoomMul};}
  else if(!joy&&!pinch)joy={id:e.pointerId,ox:e.clientX,oy:e.clientY,x:e.clientX,y:e.clientY};
  e.preventDefault();});
cv.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'){mouse.x=e.clientX;mouse.y=e.clientY;mouse.t=performance.now();}
  if(GR.open){const d=GR.drag;if(d&&e.pointerId===d.id){GR.scroll-=e.clientY-d.y;d.y=e.clientY;if(Math.hypot(e.clientX-d.sx,e.clientY-d.sy)>6)d.moved=true;grClamp();}return;}
  if(BM.open){bmPointerMove(e);return;}const p=ptrs.get(e.pointerId);if(p){p.x=e.clientX;p.y=e.clientY;}
  if(pinch&&ptrs.size>=2)setZoom(pinch.z*pinchDist()/pinch.d);
  else if(joy&&e.pointerId===joy.id){joy.x=e.clientX;joy.y=e.clientY;}});
const endJ=e=>{if(GR.open){const d=GR.drag;if(d&&e.pointerId===d.id){GR.drag=null;if(!d.moved&&e.type==='pointerup')grTap(e.clientX,e.clientY);}return;}if(BM.open){bmPointerUp(e);return;}ptrs.delete(e.pointerId);if(ptrs.size<2)pinch=null;if(joy&&e.pointerId===joy.id)joy=null;};
addEventListener('pointerup',e=>{if(e.pointerType==='mouse'&&e.button===0)mouse.down=false;});addEventListener('blur',()=>{mouse.down=false;});   // ЛКМ отпущена — автомат замолкает
cv.addEventListener('pointerup',endJ);cv.addEventListener('pointercancel',endJ);
function joyVec(){if(!joy)return[0,0,0];let dx=joy.x-joy.ox,dy=joy.y-joy.oy;const m=Math.hypot(dx,dy),R0=60;
  if(m>R0){joy.ox=joy.x-dx/m*R0;joy.oy=joy.y-dy/m*R0;dx=dx/m*R0;dy=dy/m*R0;}return[dx/R0,dy/R0,Math.min(1,m/R0)];}
const bCar=document.getElementById('bCar'),bAct=document.getElementById('bAct');
bCar.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();toggleCar();});
const bTaxi=document.getElementById('bTaxi');
bTaxi.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();toggleTaxi();});
const bVig=document.getElementById('bVig');
bVig.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();toggleVig();});
bAct.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();btnAct=true;actPress=true;bAct.classList.add('on');});
const bGun=document.getElementById('bGun');
bGun.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();switchWeapon();});
cv.addEventListener('contextmenu',e=>e.preventDefault());
const upAct=e=>{btnAct=false;bAct.classList.remove('on');};
bAct.addEventListener('pointerup',upAct);bAct.addEventListener('pointercancel',upAct);bAct.addEventListener('pointerleave',upAct);
document.getElementById('play').addEventListener('click',()=>{document.getElementById('menu').style.display='none';state='play';toast(t('toast.intro'),'#fff',4);});
if(!matchMedia('(pointer:coarse)').matches)document.getElementById('btns').style.display='none';

function controlPlayer(k){
  const up=keys.KeyW||keys.ArrowUp,dn=keys.KeyS||keys.ArrowDown,lf=keys.KeyA||keys.ArrowLeft,rt=keys.KeyD||keys.ArrowRight;
  const hold=!!(keys.Space||btnAct),[jx,jy,jm]=joyVec(),kb=up||dn||lf||rt;
  if(player.car){
    const c=player.car;let thr=0,st=0;
    if(kb){thr=(up?1:0)-(dn?1:0);st=(rt?1:0)-(lf?1:0);}
    else if(jm>.25){const ta=Math.atan2(jy,jx),df=angDiff(ta,c.a),fw=fwdOf(c);
      if(Math.abs(df)<2.0||(fw>2.5&&Math.abs(df)<2.7)){thr=jm;st=clamp(df*2.5,-1,1);}
      else{thr=-jm;st=-clamp(angDiff(ta,c.a+PI)*2.5,-1,1);}}
    player.x=c.x;player.y=c.y;
    return[thr,st,hold&&!c.spec.cannon];   // в танке Пробел — выстрел, а не ручник
  }
  let mx=0,my=0;
  if(kb){mx=(rt?1:0)-(lf?1:0);my=(dn?1:0)-(up?1:0);const m=Math.hypot(mx,my)||1;mx/=m;my/=m;}
  else if(jm>.15){mx=jx;my=jy;}
  const aim=player.gun!=='fist'&&mouseAim();       // со стволом и мышью смотрим на курсор, а идём куда угодно
  if(aim){const[wx,wy]=mouseWorld();player.a=Math.atan2(wy-player.y,wx-player.x);}
  const sp=2.4*(player.swim?FIRE.swim:1);                 // в воде — медленнее (data/fire.json › swimming)
  if(mx||my){if(!aim)player.a=Math.atan2(my,mx);player.step+=dt*(player.swim?6:12);moveCircle(player,mx*sp*k,my*sp*k,7,true);}
  if(actPress){if(player.gun==='fist')punch();else fire();}
  else if((hold||mouse.down)&&WEAPONS[player.gun].auto)fire(true);   // автомат: стреляет, пока держишь кнопку
  return null;
}
