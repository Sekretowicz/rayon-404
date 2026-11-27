// «Район 404» — меню паузы на Esc: продолжить, сохранить, справочник машин, управление, язык, новая игра, выход в главное меню.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
// Пока меню открыто (PAUSE.open), игровой шаг не идёт (main.js), ввод игрока молчит (input.js). На телефоне Esc нет — кнопка ⏸ (#pauseBtn).
'use strict';
const PAUSE={open:false,newT:0};
const pauseEl=document.getElementById('pause'),pauseBtn=document.getElementById('pauseBtn');
// можно ли сейчас поставить паузу: идёт игра, не открыты окна поверх неё (кат-сцена, диалог, карта, справочник, экран разработчика)
const pauseCan=()=>state==='play'&&!PAUSE.open&&!GR.open&&!BM.open&&!SC.open&&!storyLocked();
function pauseShow(on){pauseEl.style.display=on?'flex':'none';}
function pauseOpen(){
  PAUSE.open=true;PAUSE.newT=0;pauseRefresh();
  for(const k in keys)keys[k]=false;joy=null;ptrs.clear();pinch=null;btnAct=actPress=false;mouse.down=mouse.alt=false;
  document.getElementById('btns').style.visibility='hidden';
  saveNow();pauseShow(true);
}
function pauseClose(){
  if(!PAUSE.open)return;PAUSE.open=false;pauseShow(false);savesClose();
  for(const k in keys)keys[k]=false;document.getElementById('btns').style.visibility='';last=performance.now();   // время не должно «прыгнуть» на всю паузу
}
// кнопка ⏸ — только на сенсорных экранах и только в игре (на ПК — Esc)
function updPauseBtn(){const d=isCoarse()&&pauseCan()?'block':'none';if(pauseBtn.style.display!==d)pauseBtn.style.display=d;}
pauseBtn.addEventListener('click',()=>{if(pauseCan())pauseOpen();});
pauseBtn.addEventListener('pointerdown',e=>e.stopPropagation());

// ---------- пункты ----------
const pauseText=(id,key)=>{const b=document.getElementById(id);b.textContent=t(key);return b;};
function pauseRefresh(){
  pauseText('pResume','pause.resume');pauseText('pSave','pause.save');pauseText('pLoad','pause.load');pauseText('pCars','pause.cars');pauseText('pHelp','pause.controls');
  pauseText('pNew','pause.new_game');pauseText('pMenu','pause.to_menu');
  document.getElementById('pTitle').textContent=t('pause.title');
  document.getElementById('pHelpBox').style.display='none';
}
const pauseGo=(k,v)=>{const u=new URL(location.href);u.searchParams.set(k,v);location.href=u.href;};
document.getElementById('pResume').onclick=pauseClose;
document.getElementById('pSave').onclick=()=>savesOpen('save');   // окно слотов (ui/saves.js)
document.getElementById('pLoad').onclick=()=>savesOpen('load');
document.getElementById('pCars').onclick=()=>{pauseShow(false);openGarage();};   // закроют справочник — closeGarage вернёт меню паузы
document.getElementById('pHelp').onclick=()=>{const b=document.getElementById('pHelpBox');b.style.display=b.style.display==='none'?'block':'none';};
document.getElementById('pHelpBox').innerHTML=t.html('menu.help');
document.getElementById('pMenu').onclick=()=>{saveNow();location.reload();};   // страница заново — главное меню; сохранение подхватится («Продолжить»)
// новая игра: сброс прогресса — с подтверждением вторым нажатием (кнопка краснеет на 4 с)
document.getElementById('pNew').onclick=e=>{const b=e.currentTarget,now=performance.now();
  if(now-PAUSE.newT>4000){PAUSE.newT=now;b.textContent=t('pause.new_confirm');b.classList.add('warn');setTimeout(()=>{b.classList.remove('warn');if(PAUSE.open)b.textContent=t('pause.new_game');},4000);return;}
  saveOff=true;saveClear();
  try{for(const k of['r404story','r404dlg','r404hell','r404hellVisits','r404taxiRides','r404start'])localStorage.removeItem(k);}catch(_){}
  location.reload();};
pickRow('pLangs',t('menu.language'),I18N.list.map(L=>({icon:L.flag,name:L.selfTitle,tip:L.title,on:L===I18N.cur,
  go:()=>{saveNow();try{localStorage.setItem('r404lang',L.id);}catch(_){}pauseGo('lang',L.id);}})));
