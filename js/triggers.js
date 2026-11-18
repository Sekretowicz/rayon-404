// «Район 404» — триггеры площадок: зоны, события, действия.
// Обычный скрипт: грузится по порядку из js/boot.js (до interiors.js, который их создаёт), переменные общие (см. js/README.md).
// Триггер плана (editor/spec/INTERIORS.md): {uid?, name?, shape:'rect'|'circle', rect:[x0,y0,x1,y1] | circle:[x,y,r], on, who, event?, once?, cooldown_s?, actions:[{do, …параметры}]}.
//  · on: enter (вошёл) · leave (вышел) · stay (находится, каждые cooldown_s, 0 — каждый кадр) · use (F внутри зоны, пешком) · event (пришёл сигнал event);
//  · who: player (пешком) · car (машина игрока) · ped (прохожие) · any;
//  · действие — {do: 'id', …параметры из data/interiors.json › actions}: выполняет INT_ACTIONS[id](ctx, действие), ctx = {T, I, subj, dt}.
// Как добавить действие: запись в data/interiors.json › actions (имя и параметры — редактор сам нарисует форму) и
//   INT_ACTIONS.моё=(ctx,a)=>{…} в любом файле игры (миссии, мастерские). Как послать сигнал из кода: intEmit('имя'); слушать: intOn('имя', fn).
// Как поставить своё место для миссии: триггер on:'use' с действием {do:'emit', event:'work'}, а в миссии intOn('work', …).
'use strict';
const INT_ACTIONS={};
const INT_BUS=new Map();
const intOn=(name,fn)=>{let a=INT_BUS.get(name);if(!a)INT_BUS.set(name,a=[]);a.push(fn);};
let intWarned=new Set();
function intEmit(name,data){
  for(const f of INT_BUS.get(name)||[])try{f(data);}catch(e){console.warn('сигнал '+name+': '+e.message);}
  for(const I of INT_SITES)for(const T of I.trigs)if(T.on==='event'&&T.event===name)intFire(T,{T,I,subj:player,dt:0});}
// сработать: пройти по действиям
function intFire(T,ctx){
  if(T.done||T.cool>0)return;
  T.cool=T.cd;if(T.once)T.done=true;
  for(const a of T.actions){const f=INT_ACTIONS[a.do];
    if(!f){if(!intWarned.has(a.do)){intWarned.add(a.do);console.warn('триггер '+(T.name||T.uid||'?')+': нет действия «'+a.do+'»');}continue;}
    try{f(ctx,a);}catch(e){console.warn('действие '+a.do+': '+e.message);}}}
function intTrigger(I,V,tr){
  const F=I.F,circle=tr.shape==='circle',P=INTCAT.trigger_presets[tr.preset]||{};
  let c,hw=0,hh=0,r=0;
  if(circle){c=F.w(tr.circle[0],tr.circle[1]);r=tr.circle[2]*PXM;}
  else{const[x0,y0,x1,y1]=tr.rect;c=F.w((x0+x1)/2,(y0+y1)/2);hw=(x1-x0)/2*PXM;hh=(y1-y0)/2*PXM;}
  return{I,V,z:V.z,uid:tr.uid||null,name:tr.name||'',on:tr.on||'enter',who:tr.who||'player',event:tr.event||'',once:!!tr.once,cd:tr.cooldown_s??0,actions:tr.actions||[],
    circle,cx:c[0],cy:c[1],r,hw,hh,col:P.color||'#6fb3ff',inside:new Set(),cool:0,done:false,stay:0};}
function intIn(T,o){if(Math.abs((o.z||0)-T.z)>1.5)return false;const dx=o.x-T.cx,dy=o.y-T.cy;
  if(T.circle)return dx*dx+dy*dy<T.r*T.r;const ca=T.I.F.ca,sa=T.I.F.sa,lx=dx*ca+dy*sa,ly=-dx*sa+dy*ca;return Math.abs(lx)<T.hw&&Math.abs(ly)<T.hh;}
// кто может запустить триггер: список объектов с x, y, z
function intSubjects(T){
  const w=T.who,out=[],foot=!player.car&&state==='play';
  if((w==='player'||w==='any')&&foot)out.push(player);
  if((w==='car'||w==='any')&&player.car&&state==='play')out.push(player.car);
  if(w==='ped'||w==='any')for(const p of peds)if(!p.dead&&Math.abs(p.x-T.cx)<T.r+T.hw+T.hh+60&&Math.abs(p.y-T.cy)<T.r+T.hw+T.hh+60)out.push(p);
  return out;}
function intTriggersTick(dt){
  for(const I of INT_SITES){if(!I.near||!I.trigs.length)continue;
    for(const T of I.trigs){
      T.cool=Math.max(0,T.cool-dt);
      if(T.on==='event')continue;
      const now=new Set();for(const o of intSubjects(T))if(intIn(T,o))now.add(o);
      for(const o of now){const ctx={T,I,subj:o,dt};
        if(!T.inside.has(o)){if(T.on==='enter')intFire(T,ctx);else if(T.on==='use'&&o===player)toast(t('toast.int_use'),'#ffd34d',1.2);}
        if(T.on==='stay'){if(T.cd<=0){T.cool=0;intFire(T,ctx);}else intFire(T,ctx);}}
      if(T.on==='leave')for(const o of T.inside)if(!now.has(o))intFire(T,{T,I,subj:o,dt});
      T.inside=now;}}}
// F пешком внутри зоны on:'use' — сработать вместо посадки в машину (зовёт toggleCar из player.js)
function intUse(){
  if(player.car||state!=='play')return false;let used=false;
  for(const I of INT_SITES){if(!I.near)continue;for(const T of I.trigs)if(T.on==='use'&&intIn(T,player)){if(T.cool<=0&&!T.done)intFire(T,{T,I,subj:player,dt:0});used=true;}}
  return used;}

// ---------- действия ----------
const intText=s=>/^[a-z_]+\.[a-z_0-9.]+$/.test(s)?t(s):s;
INT_ACTIONS.toast=(c,a)=>{if(c.subj===player)toast(intText(a.text||''),a.color||'#fff',2);};
INT_ACTIONS.door=(c,a)=>{if(!intDoor(a.target,a.op||'toggle'))console.warn('действие door: нет двери «'+a.target+'»');};
INT_ACTIONS.item=(c,a)=>{if(!intItem(a.target,a.op||'toggle'))console.warn('действие item: нет предмета «'+a.target+'»');};
INT_ACTIONS.emit=(c,a)=>intEmit(a.event||'signal',c);
INT_ACTIONS.teleport=(c,a)=>{const o=c.subj,I=c.I,V=I.levels[a.level|0]||I.levels[0],p=I.F.w(a.to[0],a.to[1]);
  if(o.car||o.spec)return;o.x=p[0];o.y=p[1];
  if(V.z>.2){const d=deckAt(p[0],p[1],V.z);if(d){o.lv=d;o.z=d.z;}}else lvReset(o);};
INT_ACTIONS.hurt=(c,a)=>{const d=(a.dps||0)*(c.dt||1/60),o=c.subj;if(o===player)hurtPlayer(d,null,true);else if(o.car)o.car.hp-=d;else if(o.hp!=null)o.hp-=d;};
INT_ACTIONS.heal=(c,a)=>{if(c.subj===player)player.hp=Math.min(player.maxHp,player.hp+(a.amount||0));};
INT_ACTIONS.money=(c,a)=>{if(c.subj===player){money=Math.max(0,money+(a.amount||0));toast((a.amount>=0?'+$':'-$')+Math.abs(a.amount||0),a.amount>=0?'#6dff8a':'#ff6b6b',1.2);}};
INT_ACTIONS.wanted=(c,a)=>{if(c.subj===player)wanted=clamp(wanted+(a.stars||0),0,5);};
