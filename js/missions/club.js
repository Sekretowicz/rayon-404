// «Район 404» — миссии клуба «Нокдаун» («Глаза и уши», «Ва-банк»): постановочный бой на ринге и кулачные «быки» на парковке.
// Обычный скрипт: грузится по порядку из js/boot.js (после tail.js), переменные общие для всех файлов (см. js/README.md).
// Шаги сюжета (формат — data/README.md › «Сюжет»): bout (бой с заранее известным победителем), bout_end (дождаться конца),
// brawl (люди банды, которые лезут в драку без оружия). Обычный вечер боёв (fights.js), пока ринг занят сюжетом, стоит на паузе.
'use strict';
const CLUB={bt:null,win:null,left:0,hold:false};      // bt — постановочный бой (та же модель, что у fights.js), left — секунд до развязки;
                                                      // hold — идёт миссия клуба: обычный вечер боёв ждёт до её конца

// развязка: проигравший падает и не встаёт, как бы ни шёл бой
function clubFinish(){
  const bt=CLUB.bt;if(!bt||bt.ph==='end')return;
  const w=CLUB.win,l=w===bt.A?bt.B:bt.A;
  bt.ph='round';l.st=0;fgKnockdown(bt,l);if(bt.ph!=='end')fgEnd(bt,w,'ko');
  w.gest=1;w.fight=0;
}
// bout {a, b, win, s} — выставить пару на ринг и вести бой s секунд (шаг не ждёт: поверх идут реплики); bout {off:true} — убрать
storyStep('bout',a=>{
  if(a.off){CLUB.bt=CLUB.win=null;return;}
  if(!fgDef(a.a)||!fgDef(a.b)||(a.win!==a.a&&a.win!==a.b))return storyBad('bout: нет пары бойцов '+JSON.stringify(a));
  const bt=fgBoutNew(a.a,a.b,true);
  Object.assign(CLUB,{bt,win:a.win===a.a?bt.A:bt.B,left:a.s,hold:true});fgBell(1);
});
storyStep('bout_end',(_,task)=>{
  if(task.skip){clubFinish();return;}
  let hold=1.5;                                        // дать увидеть упавшего
  return()=>!CLUB.bt||CLUB.bt.ph==='end'&&(hold-=dt)<=0;
});

// brawl {tag, n, at, hp, dmg}: n человек банды «Черепов» с кулаками — идут на игрока и не отступают
storyStep('brawl',a=>{
  const p=storyLoc(a.at);if(!p)return storyBad('brawl: места нет на карте '+JSON.stringify(a.at));
  CLUB.hold=true;
  for(let i=0;i<a.n;i++){
    let x=p.x+((i%2)*2-1)*18,y=p.y+((i>>1)-(a.n-1)/4)*22;if(solidCircle(x,y,5)){x=p.x;y=p.y;}
    const q=mkGang(x,y,true,'skull');Object.assign(q,{story:true,thug:{dmg:a.dmg},hp:a.hp,cd:.6+R()*.8,punch:0,hand:0});
    peds.push(q);storyTag(a.tag,q);}
});
// из peds.js: «бык» подходит вплотную и бьёт кулаком; в машину не лезет — ждёт рядом
function updThug(p,k){
  p.cd-=dt;p.punch=Math.max(0,p.punch-dt);p.aim=false;p.up=p.z>0||onFootBridge(p.x,p.y);
  if(state!=='play'||CUT.on||METRO_P){p.fight=0;return;}
  p.fight=1;                                           // стойка с кулаками (render/world.js)
  const T=TEMPER,d=Math.hypot(player.x-p.x,player.y-p.y),reach=player.car?T.reach*3:T.reach;
  if(d>reach*.75)copStep(p,player.x,player.y,T.speed,k);
  p.a=Math.atan2(player.y-p.y,player.x-p.x);
  if(!player.car&&d<T.reach&&p.cd<=0&&levelMate(p)){p.punch=.22;p.hand^=1;p.cd=T.rate*(1+R()*.5);hurtPlayer(p.thug.dmg,p);sfxPunch('body');
    if(!DEV.god)moveCircle(player,Math.cos(p.a)*3,Math.sin(p.a)*3,5,true);}
}

// ---------- ХОД И КОНЕЦ ----------
// из storyTick, каждый кадр
function clubTick(){
  const bt=CLUB.bt;if(!bt)return;
  if(bt.ph==='end'){bt.ev.length=0;return;}
  for(const f of[bt.A,bt.B])f.hp=Math.max(f.hp,f.max*.35);     // никто не падает раньше развязки
  fgBoutStep(bt,dt);fgEvents(bt);
  if((CLUB.left-=dt)<=0)clubFinish();
}
// из storyEnd и cutEnd без миссии: ринг освобождаем, уцелевшие «быки» остывают
function clubEnd(){
  CLUB.bt=CLUB.win=null;CLUB.hold=false;
  for(const p of peds)if(p.thug){p.thug=null;p.story=false;p.angry=false;p.fight=0;p.punch=0;p.e=-1;}
}
