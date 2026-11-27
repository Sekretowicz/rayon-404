// «Район 404» — окно сохранений: автосохранение и слоты (логика — save.js). Открывается из главного меню («Загрузить игру»)
// и из меню паузы («Сохранить игру» / «Загрузить игру»). В меню — только загрузка; в паузе у слота обе кнопки, у автосохранения — только загрузка.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
const SAVES={open:false,mode:'load'};              // mode: 'load' — только загрузка, 'save' — со слотами для записи
const savesEl=document.getElementById('saves'),savesList=document.getElementById('savesList');
const savesHas=()=>Object.keys(slotsRead()).length>0;
function savesOpen(mode){SAVES.open=true;SAVES.mode=mode;savesBuild();savesEl.style.display='flex';}
function savesClose(){SAVES.open=false;savesEl.style.display='none';}
// причина автосохранения (saveAuto(why) в разных файлах) → строка перевода
const SAVE_WHY={story:'saves.why_story',taxi:'saves.why_taxi',shop:'saves.why_shop',hell:'saves.why_hell',job:'saves.why_job'};
// строка сводки: дата · деньги · здоровье · причина
function savesInfo(s){
  const d=new Date(s.ts||0),when=d.toLocaleString(I18N.cur.id,{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
  return when+' · $'+s.money+' · ♥'+Math.round(s.hp)+(SAVE_WHY[s.why]?' · '+t(SAVE_WHY[s.why]):'');
}
// кнопка с подтверждением вторым нажатием (на 4 с): текст меняется на «Точно?»
function savesSure(b,text,fn){let to=0,base=b.textContent;b.onclick=()=>{
  if(to){clearTimeout(to);to=0;fn();return;}
  b.textContent=text;b.classList.add('warn');to=setTimeout(()=>{to=0;b.textContent=base;b.classList.remove('warn');},4000);};}
function savesBuild(){
  savesList.textContent='';document.getElementById('savesTitle').textContent=t('saves.title');
  const o=slotsRead(),inGame=state==='play',ids=['auto',...Array.from({length:SAVE_SLOTS},(_,i)=>String(i+1))];
  for(const id of ids){
    const s=o[id],row=document.createElement('div');row.className='row';
    const name=document.createElement('div');name.className='name';name.textContent=id==='auto'?t('saves.auto'):t('saves.slot',{n:id});
    const info=document.createElement('div');info.className='info';info.textContent=s?savesInfo(s):t('saves.empty');
    const box=document.createElement('div');box.className='box';box.append(name,info);row.appendChild(box);
    const btns=document.createElement('div');btns.className='btns';
    if(SAVES.mode==='save'&&id!=='auto'){
      const b=document.createElement('button');b.textContent=t('saves.do_save');
      const done=()=>{if(saveToSlot(id)){savesBuild();}else{b.textContent=t('saves.cant');}};
      if(s)savesSure(b,t('saves.overwrite'),done);else b.onclick=done;
      btns.appendChild(b);}
    if(s){const b=document.createElement('button');b.textContent=t('saves.do_load');
      if(inGame)savesSure(b,t('saves.sure'),()=>saveLoadSlot(id));else b.onclick=()=>saveLoadSlot(id);   // в игре несохранённое пропадёт — спросим
      btns.appendChild(b);}
    row.appendChild(btns);savesList.appendChild(row);}
}
document.getElementById('savesBack').onclick=savesClose;
// главное меню: «Загрузить игру» — только если что-то сохранено
{const b=document.getElementById('loadBtn');b.textContent=t('pause.load');b.style.display=savesHas()?'':'none';b.onclick=()=>savesOpen('load');}
