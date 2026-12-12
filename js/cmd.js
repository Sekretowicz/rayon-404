// «Район 404» — команды: всё, что мир узнаёт об игроке за один шаг. Клавиши, мышь, палец и камеру мир напрямую не читает.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
//
// Кадр: cmdSample() собирает команду из устройств → cmdApply() отдаёт её миру → simStep() считает шаг.
// Команда — простые числа, флаги и список действий: её можно записать, повторить (dbg.record / dbg.replay) или послать по сети.
//   Удерживаемое (поля CMD) читает мир во время шага; разовое (действия) — cmdDo('имя', …) из обработчика ввода,
//   выполняется в начале следующего шага по таблице ACTS. Новое действие игрока, меняющее мир, — только через неё.
'use strict';
const CMD={up:false,dn:false,lf:false,rt:false,a:false,d:false,al:false,ar:false,q:false,e:false,r:false,x:false,
  space:false,fire:false,aimBtn:false,alt:false,jx:0,jy:0,jm:0,
  mouse:false,aim:false,mx:0,my:0,wx:0,wy:0,dead:0,view:null,bil:null,acts:[]};
//   up…rt — WASD или стрелки; a, d / al, ar — они же порознь (вертолёт); space — Пробел или кнопка удара; fire / aimBtn — ЛКМ / ПКМ;
//   alt — кнопка ракет; jx, jy, jm — палец; mouse — управление мышью есть; aim — мышь недавно двигалась; mx, my — курсор на экране (px; сдвинулся — значит, ведут мышью); wx, wy — курсор в мире;
//   dead — радиус вокруг игрока, где курсор не меняет взгляд; view — что видно на экране (SIMVIEW); bil — клавиши бильярда
const CMDQ=[];                                        // действия, накопленные с прошлого шага
let CMDREC=null;                                      // запись команд (dbg.record)
const BILK={l:false,r:false,u:false,d:false};         // зажатые клавиши бильярда (billiards.js)
function cmdDo(name,...args){CMDQ.push([name,...args]);}
const ACTS={
  car:()=>toggleCar(),mission:()=>toggleMission(),job:()=>{if(!missionLock())shiftToggle();},
  press:()=>{actPress=true;},punchAt:a=>{player.a=a;actPress=true;},
  weapon:()=>switchWeapon(),slot:n=>switchSlot(n),reload:()=>startReload(),
  gear:d=>shiftGear(d),gearbox:()=>toggleGearbox(),siren:()=>{const c=hornCar();if(c)toggleSiren(c);},
  hail:()=>rideHail(),order:()=>rideOrder(),mark:p=>{waypoint=p;},
  burg:()=>burgClick(),skip:()=>cutSkip(),
  dlg:i=>{if(DLG.on&&DLG.items[i]){DLG.sel=i;dialogChoose(i);}},dlgClose:()=>{if(DLG.on)dialogClose();},dlgType:()=>{if(DLG.on)DLG.typed=DLG.full.length;},
  bilClose:()=>{if(BIL.on)billiardsClose();BILK.l=BILK.r=BILK.u=BILK.d=false;},bilReset:()=>{if(BIL.on)bilReset();},
  bilAim:a=>{BIL.aim=a;},bilPower:p=>{BIL.power=p;},bilPlace:(x,y)=>{if(BIL.on)bilPlaceTo(x,y);},bilConfirm:()=>{if(BIL.on)bilPlaceConfirm();},
  bilCharge:()=>{if(BIL.on){BIL.charging=true;BIL.power=0;}},bilRelease:()=>{if(BIL.on&&BIL.charging)bilShoot();},bilShoot:()=>{if(BIL.on)bilShoot();},
  pok:id=>{if(POK.on)pokPress(id);},pokClose:()=>{if(POK.on)pokerClose();},pokStep:d=>{if(POK.on)pokStep(d);},pokRaise:v=>{if(POK.on)POK.raiseTo=v;},
};
// команда этого экрана: клавиатура, мышь, палец, камера
function cmdSample(){
  const k=keys,[jx,jy,jm]=joyVec(),z=cam.z||1,rz=sceneZoom()||1,coarse=isCoarse(),[wx,wy]=mouseWorld();
  return{up:!!(k.KeyW||k.ArrowUp),dn:!!(k.KeyS||k.ArrowDown),lf:!!(k.KeyA||k.ArrowLeft),rt:!!(k.KeyD||k.ArrowRight),
    a:!!k.KeyA,d:!!k.KeyD,al:!!k.ArrowLeft,ar:!!k.ArrowRight,q:!!k.KeyQ,e:!!k.KeyE,r:!!k.KeyR,x:!!k.KeyX,
    space:!!(k.Space||btnAct),fire:!!mouse.down,aimBtn:!!mouse.alt&&!coarse,alt:!!btnAlt,jx,jy,jm,
    mouse:!coarse&&mouse.t>-1e8,aim:mouseAim(),mx:mouse.x,my:mouse.y,wx,wy,dead:CAMERA.dead/z,
    view:[cam.x,cam.y,VW/2/z,VH/2/z,VW/2/rz,VH/2/rz],bil:{...BILK},acts:CMDQ.splice(0)};
}
// отдать команду миру; step=false — мир стоит (открыта большая карта), выполняются только действия
function cmdApply(c,step=true){
  if(CMDREC)CMDREC.push([step?1:0,c]);
  Object.assign(CMD,c);
  if(c.view&&!SIMVIEW.lock){const[x,y,hw,hh,rw,rh]=c.view;Object.assign(SIMVIEW,{x,y,hw,hh,rw,rh});}
  if(c.bil&&BIL.on)BIL.k={...c.bil};
  for(const[name,...args]of c.acts){const f=ACTS[name];if(f)f(...args);else console.warn('нет действия «'+name+'»');}
}
