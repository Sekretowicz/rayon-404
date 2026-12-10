// «Район 404» — налёт на армейский склад (миссия «Ревизия»): ящики в фургон, срок по часам суток, погоня армейского джипа.
// Обычный скрипт: грузится по порядку из js/boot.js (после escort.js), переменные общие для всех файлов (см. js/README.md).
// Шаги сюжета (формат — data/README.md › «Сюжет»): crates (носить ящики со склада в фургон), deadline (успеть до часа суток),
// gunner (человек дона высовывается из фургона и отстреливается), chase (джип с прапорщиком гонится и стреляет из окна).
// Ящики — те же, что у грабителя (player.crate, drawCrate, F — взять / бросить, числа — jobs.json › burglar); стрельба из окна — gangs.js › updDriveBy.
'use strict';
const HEIST={car:null,crates:[],n:0,loaded:0,dl:null,gun:null,chase:null};
const heistCrateNear=()=>{let bi=-1,bd=BURG.pickR*1.4;
  for(let i=0;i<HEIST.crates.length;i++){const d=Math.hypot(player.x-HEIST.crates[i].x,player.y-HEIST.crates[i].y);if(d<bd){bd=d;bi=i;}}return bi;};
const heistRear=c=>({x:c.x-Math.cos(c.a)*(c.spec.w/2+5),y:c.y-Math.sin(c.a)*(c.spec.w/2+5)});   // у задних дверей фургона

// ---------- ЯЩИКИ ----------
// crates {at, n, car, label}: n ящиков кучкой у места at; брать на F, нести к задним дверям фургона car (тег); шаг ждёт, пока погружены все
storyStep('crates',(a,task)=>{
  const c=escCar(a.car);if(!c)return storyBad('crates: нет машины с тегом «'+a.car+'»');
  const p=storyLoc(a.at);if(!p)return storyBad('crates: места нет на карте '+JSON.stringify(a.at));
  Object.assign(HEIST,{car:c,n:a.n,loaded:0,crates:[]});
  for(let i=0;i<a.n;i++){
    let x=p.x+((i%3)-1)*20,y=p.y+((i/3|0)-.5)*18;
    for(let k=0;k<8&&solidCircle(x,y,6);k++){x=p.x+(R()-.5)*60;y=p.y+(R()-.5)*60;}   // на пути стена или объект — ставим рядом
    HEIST.crates.push({x,y,a:(R()-.5)*.8});}
  STORY.obj={text:a.label,loc:null};
  return()=>HEIST.loaded>=HEIST.n;
});
// F: взять ящик с земли (или бросить, если уже в руках); true — клавиша обработана (player.js › toggleCar)
function heistF(){
  if(!HEIST.car||HEIST.loaded>=HEIST.n)return false;
  if(player.crate){
    let x=player.x+Math.cos(player.a)*11,y=player.y+Math.sin(player.a)*11;if(solidCircle(x,y,5)){x=player.x;y=player.y;}
    HEIST.crates.push({x,y,a:player.a+(R()-.5)*.5});player.crate=false;toast(t('burglar.crate_dropped'),'#ffd23a',1.4);return true;}
  if(player.car||JACK||player.lie||player.up)return false;
  const i=heistCrateNear();if(i<0)return false;
  HEIST.crates.splice(i,1);player.crate=true;toast(t('burglar.crate_taken'),'#ffd23a',1.8);return true;
}
// несём ящик к корме фургона — двери открываются сами, ящик ложится в кузов
function heistLoad(){
  const A=HEIST.car;if(!A||A.dead||!player.crate||player.car||HEIST.loaded>=HEIST.n)return;
  const r=heistRear(A),d=Math.hypot(player.x-r.x,player.y-r.y),R0=BURG.loadR+A.spec.h*.3;
  if(d<R0*2.2)kickRear(A,.6);
  if(d<R0){kickRear(A);player.crate=false;HEIST.loaded++;addFloat(r.x,r.y-14,'+1','#ffd23a');puff(r.x,r.y,'#b98a4e',5,2,.4,3);
    toast(t('heist.loaded',{n:HEIST.loaded,m:HEIST.n}),'#ffd23a',1.8);}
}
function drawHeistCrates(){for(const q of HEIST.crates)drawCrate(q.x,q.y,q.a);}

// ---------- СРОК ----------
// deadline {h, fail}: до часа суток h (6 — шесть утра) надо успеть; пробили этот час — миссия провалена (fail — ключ перевода)
storyStep('deadline',a=>{
  if(a.off){HEIST.dl=null;return;}
  HEIST.dl={h:a.h,fail:a.fail,left:((a.h-CLOCK.h)%24+24)%24};HEIST.dl.prev=HEIST.dl.left;
});
function heistDeadline(){
  const D=HEIST.dl;D.left=((D.h-CLOCK.h)%24+24)%24;
  if(D.left>D.prev+1){HEIST.dl=null;storyEnd(false,D.fail);return;}   // стрелка часов перескочила нужный час — время вышло
  D.prev=D.left;
}

// ---------- ЧЕЛОВЕК ДОНА В ФУРГОНЕ ----------
// gunner {car, tag}: человек с тегом tag (сидит пассажиром в машине car) высовывается из окна и стреляет по джипу, который гонится
storyStep('gunner',a=>{
  const c=escCar(a.car);if(!c)return storyBad('gunner: нет машины с тегом «'+a.car+'»');
  c.heistVan=true;HEIST.gun={car:c,tag:a.tag};
});
// из updDriveBy (gangs.js), каждый шаг, пока у машины стоит c.heistVan: свой стрелок целится в ближайшего преследователя
function heistVanGun(c){
  const D=DRIVE_BY,G=FAC.mafia.st,H=HEIST.gun;
  const g=H&&H.car===c?(STORY.tags.get(H.tag)||[]).find(p=>p&&!p.dead&&c.people.includes(p)):null;
  let foe=null,fd=D.range;
  if(g&&state==='play'&&c.burnT<0&&!c.dead)for(const q of cars){if(!q.chaser||q.dead)continue;const d=Math.hypot(q.x-c.x,q.y-c.y);if(d<fd&&d>30&&rayClear(c.x,c.y,q.x,q.y)){fd=d;foe=q;}}
  if(c.lean===undefined)c.lean=0;
  c.lean=clamp(c.lean+(foe?1:-1)*dt/D.lean,0,1);
  if(!g||c.lean<=0){c.gm=null;return;}
  if(!c.gm){Object.assign(g,{aim:false,flash:g.flash||0,cd:g.cd||G.react,gun:g.gun||'pistol'});c.gm=g;}
  g.flash=Math.max(0,g.flash-dt);g.cd-=dt;
  placeGunner(c);
  const T=foe||HEIST.lastFoe;if(foe)HEIST.lastFoe=foe;
  if(T){const ta=Math.atan2(T.y-g.y,T.x-g.x),da=((ta-(g.a||0)+PI*3)%(PI*2))-PI;g.a=(g.a||0)+(c.lean<.1?da:da*Math.min(1,dt*14));}
  g.aim=c.lean>.6;
  if(foe&&c.lean>=1&&g.cd<=0){bulletSkip=c;npcShoot(g,foe.x,foe.y,Object.assign({},G,{carDmg:G.carDmg*1.6}),ESC_FRIEND,.6);bulletSkip=null;g.cd*=D.slow;}   // пуля не задевает мафию и игрока, свой фургон — тоже
}

// ---------- ПОГОНЯ ----------
// chase {car, driver, gunner, hp?}: джип с тегом car трогается и гонится за игроком; driver (тег) — за рулём, gunner (тег) стреляет из окна пистолетом.
// Джип едет, как машины банды после нападения (hostile, vehicles.js › updAI), стреляет — gangs.js › updDriveBy (c.chaser)
storyStep('chase',a=>{
  const c=escCar(a.car);if(!c)return storyBad('chase: нет машины с тегом «'+a.car+'»');
  const dr=(STORY.tags.get(a.driver)||[]).find(p=>!p.dead),gn=(STORY.tags.get(a.gunner)||[]).find(p=>!p.dead);
  if(!dr||!gn)return storyBad('chase: нет водителя «'+a.driver+'» или стрелка «'+a.gunner+'»');
  c.people=Array(Math.max(c.spec.seats,2)).fill(null);c.people[0]=dr;c.people[1]=gn;       // водитель — на своё место, стрелок — рядом
  for(const p of[dr,gn]){p.rider=true;p.actor=null;p.ally=null;p.chaser=true;}
  gn.gun='pistol';gn.cd=1.2;gn.flash=0;gn.aim=false;
  if(a.hp){c.spec=Object.assign({},c.spec,{hp:a.hp});c.hp=a.hp;}
  Object.assign(c,{driver:'ai',hostile:true,chaser:true,story:true,routeOk:false,gm:null,lean:0});
  HEIST.chase=c;
});

// ---------- ХОД, КОНЕЦ, ИНТЕРФЕЙС ----------
// из storyTick, каждый кадр
function heistTick(){
  if(HEIST.dl&&STORY.main)heistDeadline();
  if(STORY.main&&HEIST.car)heistLoad();
}
// из storyEnd: ящики и срок снимаются, джип больше не гонится
function heistEnd(){
  const c=HEIST.chase;
  if(c){c.hostile=false;c.chaser=false;c.heistVan=false;c.driver=null;c.gm=null;}
  if(HEIST.gun&&HEIST.gun.car){HEIST.gun.car.heistVan=false;HEIST.gun.car.gm=null;}
  if(HEIST.car)player.crate=false;
  Object.assign(HEIST,{car:null,crates:[],n:0,loaded:0,dl:null,gun:null,chase:null,lastFoe:null});
}
// метки: где ближайший ящик (в руках — где корма фургона)
function heistMarks(){
  if(CUT.on||!HEIST.car||HEIST.loaded>=HEIST.n)return[];
  if(player.crate){const r=heistRear(HEIST.car);return[{x:r.x,y:r.y,col:'#4cc9f0',label:'◆',goal:true}];}
  const list=HEIST.crates;if(!list.length)return[];
  let b=list[0];for(const q of list)if(Math.hypot(q.x-player.x,q.y-player.y)<Math.hypot(b.x-player.x,b.y-player.y))b=q;
  return[{x:b.x,y:b.y,col:'#4cc9f0',label:'◆',goal:true}];
}
// строки вверху экрана: сколько ящиков погружено и сколько осталось до срока
function drawHeistHud(){
  if(CUT.on)return;
  ctx.textAlign='center';
  if(HEIST.dl){const m=Math.max(0,Math.ceil(HEIST.dl.left*60)),h=String(HEIST.dl.h|0).padStart(2,'0')+':'+String(Math.round(HEIST.dl.h%1*60)).padStart(2,'0');
    ctx.font='900 16px system-ui';outlined(t('heist.deadline',{t:h,h:m/60|0,m:String(m%60).padStart(2,'0'),now:clockText()}),VW/2,50,m<45&&(time*4|0)%2?'#ff6b6b':'#fff',3);}
  if(HEIST.car&&HEIST.n){ctx.font='900 16px system-ui';outlined(t('heist.count',{n:HEIST.loaded,m:HEIST.n}),VW/2,72,'#ffd23a',3);}
}
