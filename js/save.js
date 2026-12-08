// «Район 404» — сохранение прогресса игрока в localStorage.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
//
// Три вида записей:
//  • r404save  — «текущее»: пишется само раз в SAVE_EVERY с, при сворачивании и закрытии; из него работает пункт «Продолжить» в выборе старта;
//  • r404slots — слоты: `auto` — автосохранение после важных действий (saveAuto: конец миссии, смена подработки, поездка такси, покупка, возвращение из ада),
//                `1`…`SAVE_SLOTS` — игрок сохраняет намеренно (saveToSlot, меню паузы);
//  • загрузка слота (saveLoadSlot) копирует его в r404save, возвращает прогресс в ключи сюжета / диалогов / ада / такси и перезагружает страницу.
// В записи: деньги, здоровье / броня и их пределы, оружие с патронами, время суток, место (только на реальной карте) и прогресс (SAVE_PROGRESS).
// Сбросить всё — `saveClear(true)` в консоли.
'use strict';
const SAVE_KEY='r404save',SLOTS_KEY='r404slots',SAVE_EVERY=5,SAVE_SLOTS=3,AUTO_GAP=15;   // AUTO_GAP — не чаще раза в столько секунд (поездки такси идут подряд)
const SAVE_PROGRESS=['r404story','r404dlg','r404hell','r404hellVisits','r404taxiRides','r404burgCrates','r404fights'];   // ключи прогресса, живущие у своих систем (story.js, dialog.js, hell.js, missions/taxi.js)
let saveOff=false;                                  // «Новая игра» (pause.js): после сброса страница перезагружается и ничего не должна дописать
let saveAutoAt=-1e9;
const ls=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);}catch(_){}return null;};
function saveRead(){try{const s=JSON.parse(ls(SAVE_KEY)||'null');return s&&s.v===1?s:null;}catch(_){return null;}}
function saveClear(all){ls(SAVE_KEY,null);if(all)ls(SLOTS_KEY,null);}   // all — и слоты тоже (в игре «Новая игра» слоты оставляет)
// снимок состояния; null — сейчас нельзя (меню, ад: мир подменён, смерть)
function saveSnap(){
  if(saveOff||state!=='play'||HELLK||player.hp<=0)return null;
  const w={};for(const id in player.weapons){const g=player.weapons[id];w[id]=[g.clip|0,WEAPONS[id].ammoType?0:g.ammo|0];}   // [магазин, свой запас]; общий запас (ammoType) — в pool
  const s={v:1,ts:Date.now(),money:Math.round(money+pokerStack()),hp:player.hp,maxHp:player.maxHp,armor:player.armor,maxArmor:player.maxArmor,fireproof:!!player.fireproof,nitro:!!player.nitro,
    weapons:w,pool:{...(player.pool||{})},gun:player.gun,clock:CLOCK.h,map:window.MAP_ID,prog:{}};
  for(const k of SAVE_PROGRESS){const v=ls(k);if(v!=null)s.prog[k]=v;}
  if(window.MAP_ID!=='random')s.pos={x:Math.round(player.x),y:Math.round(player.y)};   // на случайной карте место не сохраняется: город каждый раз другой
  return s;
}
function saveNow(){const s=saveSnap();if(s)ls(SAVE_KEY,JSON.stringify(s));}
// ---------- слоты ----------
function slotsRead(){try{const o=JSON.parse(ls(SLOTS_KEY)||'{}');return o&&typeof o==='object'?o:{};}catch(_){return{};}}
function slotWrite(id,s){const o=slotsRead();o[id]=s;ls(SLOTS_KEY,JSON.stringify(o));}
function saveToSlot(n){const s=saveSnap();if(!s)return false;slotWrite(String(n),s);ls(SAVE_KEY,JSON.stringify(s));return true;}
// автосохранение после важного действия; не чаще AUTO_GAP секунд
function saveAuto(why){
  const now=performance.now()/1000;if(now-saveAutoAt<AUTO_GAP)return;
  const s=saveSnap();if(!s)return;s.why=why;saveAutoAt=now;slotWrite('auto',s);ls(SAVE_KEY,JSON.stringify(s));
}
// загрузить слот: запись становится «текущей», прогресс возвращается в свои ключи, страница перезагружается (с нужной картой) и сразу начинает игру
function saveLoadSlot(id){
  const s=slotsRead()[id];if(!s||s.v!==1)return false;
  saveOff=true;                                     // pagehide не должен затереть загруженное
  for(const k of SAVE_PROGRESS)ls(k,s.prog&&s.prog[k]!=null?s.prog[k]:null);
  ls(SAVE_KEY,JSON.stringify(s));ls('r404start','last');
  try{sessionStorage.setItem('r404go','1');}catch(_){}
  const u=new URL(location.href);if(s.map)u.searchParams.set('map',s.map);location.href=u.href;
  return true;
}
// после загрузки слота страница стартует игру сама (зовёт main.js, когда все обработчики кнопки «Играть» уже навешаны)
function saveGoPending(){try{const v=sessionStorage.getItem('r404go');sessionStorage.removeItem('r404go');return v==='new'||(v==='1'&&!!saveRead());}catch(_){return false;}}
// «Новая игра» в главном меню: живое нажатие при существующем сохранении стирает текущий прогресс (слоты остаются) и перезагружает страницу — она сама начнёт игру с нуля
document.getElementById('play').addEventListener('click',e=>{
  if(!e.isTrusted||!saveRead())return;
  e.stopImmediatePropagation();saveOff=true;saveClear();
  try{for(const k of SAVE_PROGRESS.concat(['r404start']))localStorage.removeItem(k);sessionStorage.setItem('r404go','new');}catch(_){}
  location.reload();
},true);
// место последней игры на этой карте — для пункта «Продолжить» в выборе старта (start.js)
function savedSpot(){const s=saveRead();return s&&s.pos&&s.map===window.MAP_ID?s.pos:null;}
// возврат состояния игрока (один раз при загрузке страницы, ещё в меню)
(function saveLoad(){
  const s=saveRead();if(!s)return;
  money=s.money|0;
  player.maxHp=s.maxHp||player.maxHp;player.hp=Math.min(s.hp||player.maxHp,player.maxHp);
  player.maxArmor=s.maxArmor||player.maxArmor;player.armor=Math.min(s.armor||0,player.maxArmor);player.fireproof=!!s.fireproof;player.nitro=!!(s.nitro??s.fireproof);
  for(const id in s.weapons)if(WEAPONS[id]&&id!=='fist')player.weapons[id]=newGun(id);
  Object.assign(player.pool||(player.pool={}),s.pool||{});   // общий запас патронов — после создания стволов (newGun обнуляет ячейку)
  for(const id in s.weapons){const g=player.weapons[id],[clip,ammo]=[].concat(s.weapons[id]);if(!g)continue;g.clip=clip|0;if(!WEAPONS[id].ammoType)g.ammo=ammo|0;}
  player.gun=player.weapons[s.gun]||s.gun==='fist'?s.gun:'fist';
  if(typeof s.clock==='number')CLOCK.h=s.clock;
})();
setInterval(saveNow,SAVE_EVERY*1000);
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveNow();});
addEventListener('pagehide',saveNow);
