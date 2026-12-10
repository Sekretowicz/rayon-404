// «Район 404» — реестр смен в машинах (Tab в машине: скорая, пожарный, патруль, такси, грабитель).
// Обычный скрипт: грузится по порядку из js/boot.js (раньше файлов смен), переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- РЕЕСТР СМЕН ----------
// Смена — подработка, которую запускает Tab (или единая кнопка справа) в «своей» машине. Каждый файл missions/*.js описывает свою смену
// и регистрирует её registerShift({...}); всё остальное (тик, Tab и кнопка, строка HUD, стрелки, метки, подсказка, запрет других миссий,
// награды) берёт общий код отсюда и о конкретных сменах не знает. Порядок регистрации = порядок тиков (порядок файлов в boot.js).
//
// Описание смены (необязательное помечено ?):
//   id           'paramedic' | 'firefighter' | 'patrol' | 'taxi' | 'burglar' — имя для data/jobs.json › rewards
//   car(c)       подходит ли машина c           — какая запускает смену
//   active()     идёт ли смена сейчас
//   toggle()     Tab / кнопка: начать или закончить (сама пишет, почему нельзя)
//   stop(msg)    оборвать смену (msg — текст или null без текста): смена карты, сброс мира
//   tick()       шаг, раз в кадр: и когда смена идёт, и когда нет (подсказка «жми Tab» при посадке)
//   hud()        → [строка, цвет] для строки состояния слева сверху
//   label()      → подпись кнопки (без «СТОП»)
//   color        фон кнопки
//   hint?()      → ключ подсказки внизу экрана (hints.*) или ''
//   targets?()   → цели [{x,y,col,label,pin,car,marker}]: стрелки у края экрана; marker — ещё и круг-метка в мире
//   mapPins?()   → метки большой карты [{x,y,kind}]
//   returnCar?() → машина, к которой надо вернуться, чтобы смена продолжалась (или null): на ней метка и надпись
//   pointers?()  рисует указатели над целями в мире
//   drawWorld?() рисует в мире по земле (контур дома назначения)
//   overlay?()   дорисовывает HUD (адрес такси)
//   spawnCars?(force)   ставит служебные машины смены (скорая у больниц)
//   victimDied?(p)      человек p погиб — смена может сорваться
// Награды за пройденный уровень — не в коде смены, а в data/jobs.json › rewards; смена только сообщает shiftLevelDone(id, L).
//
// Единый замок «занято»: activityBusy() — идёт ли уже что-то, из-за чего нельзя брать другую миссию (сюжетная миссия или кат-сцена,
// гонка, смена в машине, метро, взлом, игрок лёжа). Сюжет (storyCanStart) и гонка (raceFree) спрашивают только его, плюс свои частности;
// новый вид миссии добавляет своё условие сюда, а не в каждую проверку. RACE, STORY, METRO_P, JACK — глобальные из других файлов (читаются при вызове).
const activityBusy=()=>!!(STORY.main||STORY.cut||RACE||shiftCurrent()||METRO_P||JACK||player.lie);
const SHIFTS=[];
// Машина задания, из которой игрок вышел: сюжетный шаг с машиной, гонка или смена. null — возвращаться не нужно.
// По ней storyMarksUpdate (story.js) ставит метку, а drawStoryHud пишет «вернитесь в машину»
function missionCar(){
  if(state!=='play'||CUT.on||HELLK)return null;
  const cur=shiftCurrent();
  const c=STORY.obj&&STORY.obj.need?STORY.obj.need():RACE?(raceCarOk(player.car)?null:RACE.car):cur&&cur.returnCar?cur.returnCar():null;
  return c&&c!==player.car&&!c.dead&&cars.includes(c)?c:null;
}
function registerShift(d){
  for(const k of['id','car','active','toggle','stop','tick','hud','label','color'])if(!d||d[k]==null)throw new Error('registerShift: у смены '+(d&&d.id)+' нет «'+k+'»');
  if(SHIFTS.some(s=>s.id===d.id))throw new Error('registerShift: смена «'+d.id+'» уже есть');
  SHIFTS.push(d);return d;
}
const shiftCurrent=()=>SHIFTS.find(d=>d.active())||null;          // идущая смена или null
const shiftForCar=c=>c?SHIFTS.find(d=>d.car(c))||null:null;       // смена, которую запускает эта машина
const shiftTick=()=>{for(const d of SHIFTS)d.tick();};
const shiftStopAll=()=>{for(const d of SHIFTS)if(d.active())d.stop(null);};
const shiftEach=(key,...a)=>{for(const d of SHIFTS)if(d[key])d[key](...a);};
const shiftTargets=()=>SHIFTS.flatMap(d=>d.targets?d.targets():[]);
const shiftMapPins=()=>SHIFTS.flatMap(d=>d.mapPins?d.mapPins():[]);
const shiftPointers=()=>shiftEach('pointers');
const shiftDrawWorld=()=>shiftEach('drawWorld');
const shiftSpawnCars=force=>shiftEach('spawnCars',force);
const shiftVictimDied=p=>shiftEach('victimDied',p);
function shiftHint(){if(STORY.main)return '';for(const d of SHIFTS){const h=d.hint?d.hint():'';if(h)return h;}return '';}
// Tab / кнопка: идущая смена — закончить, иначе начать ту, что подходит машине игрока; false — машина ничего не запускает
function shiftToggle(){if(STORY.main&&!shiftCurrent())return false;   // идёт сюжетная миссия — смену в машине не начать
  const d=shiftCurrent()||shiftForCar(drivenCar());if(d)d.toggle();return !!d;}
// подпись кнопки: идёт смена — «СТОП + название», сидишь в подходящей машине — название, иначе null
function shiftButton(c){
  const cur=shiftCurrent();if(cur)return t('buttons.stop')+'\n'+cur.label();
  const d=shiftForCar(c);return d?d.label():null;
}

// ---------- НАГРАДЫ ----------
// data/jobs.json › rewards: { mission, at, effect:{op,…}, toast }. Смена сообщает shiftLevelDone(id, L, prev) — «уровень» у каждой свой:
// скорая, пожарный, патруль — номер пройденного уровня; такси — число довезённых пассажиров; грабитель — число сданных ящиков.
// Награда выдаётся, когда счёт перешагнул at (prev < at ≤ L): ящики приходят пачкой, и порог можно перескочить.
// Новый вид награды — одна запись в REWARD_OPS: функция (effect, reward) возвращает подстановки для текста или null, если выдавать нечего.
const REWARDS=DATA.jobs.rewards||[];
const REWARD_OPS={
  max_hp:e=>{if(player.maxHp>=e.value)return null;player.maxHp=e.value;player.hp=player.maxHp;return{n:e.value};},               // максимум здоровья, и сразу полное
  max_armor:e=>{if(player.maxArmor>=e.value)return null;player.maxArmor=e.value;player.armor=player.maxArmor;return{n:e.value};},   // максимум брони, и сразу полная
  fireproof:()=>{if(player.fireproof)return null;player.fireproof=true;player.burn=0;return{};},                                    // огонь не страшен
  nitrogen:()=>{if(player.nitro)return null;player.nitro=true;return{};},                                                           // пожарная машина игрока льёт жидкий азот (water.js)
  unlock_car:(e,r)=>{civWeights=null;shake=Math.max(shake,4);return{n:r.at,car:SPECS[e.car].name};},                                // машина появляется в трафике (taxi.js › carUnlocked)
  heal:()=>{if(player.hp>=player.maxHp)return null;player.hp=player.maxHp;return{};},                                                // здоровье до максимума (посадка в скорую)
  armor:e=>{if(player.armor>=e.value)return null;player.armor=e.value;return{};},                                                    // броня поднимается до value (машина спецназа)
  give_weapon:e=>{giveWeapon(e.weapon,e.ammo);return{weapon:WEAPONS[e.weapon].label,n:e.ammo};},                                    // ствол с патронами; новый сразу в руках
  akimbo:()=>{shake=Math.max(shake,6);const g=player.weapons[BURG.ak.gun];                                                          // «по-македонски»: темп и разброс — weapons.js › akimboOn
    if(g)g.ammo+=Math.round(WEAPONS[BURG.ak.gun].clip*(BURG.ak.ammo-1));return{};},                                                 // имеющийся пистолет сразу получает вторую обойму
};
function rewardShow(r,args,wait){
  const show=()=>{if(state==='play')toast(t(r.toast,args),r.toast_color||'#6dff8a',r.toast_s||4);};
  if(wait>0)setTimeout(show,wait*1000);else show();
}
// true — награду выдали (смене стоит дать больше времени, чтобы игрок успел прочитать надпись)
function shiftLevelDone(id,L,prev=L-1){
  let given=false;
  for(const r of REWARDS){
    if(r.mission!==id||!(prev<r.at&&r.at<=L))continue;
    const args=REWARD_OPS[r.effect.op](r.effect,r);if(!args)continue;
    given=true;
    rewardShow(r,args,r.delay_s==null?3.2:r.delay_s);   // по умолчанию — отдельной надписью после итогов уровня
  }
  return given;
}
// ---------- БОНУСЫ ЗА ПОСАДКУ ----------
// data/jobs.json › board_rewards: { vehicle, effect, repeat?, toast }. Вызывается, когда игрок садится за руль (player.js › boardCar).
// По умолчанию бонус — один раз у каждой машины (c.looted), repeat — при каждой посадке.
const BOARD_REWARDS=DATA.jobs.board_rewards||[];
function rewardOnBoard(c){
  for(const r of BOARD_REWARDS){
    if(r.vehicle!==c.type||(!r.repeat&&c.looted))continue;
    if(!r.repeat)c.looted=true;
    const args=REWARD_OPS[r.effect.op](r.effect,r);if(args)rewardShow(r,args,0);
  }
}
