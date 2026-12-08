// «Район 404» — диалоги и магазины: собеседники, узлы реплик, прилавки.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ДИАЛОГИ И МАГАЗИНЫ ----------
// Всё содержимое — данные (data/dialogs.json): собеседник `npcs[id]` — граф узлов; узел — реплика (`text` или `texts` по условию),
// действия при входе (`do`), прилавок (`shop`) и варианты ответа (`choices`: `text`, `if`, `do`, `to`; `to:'end'` — уйти).
// Прилавок `shops[id]`: товары с ценой и действием (`give` оружие, `heal`, `armor`, `do`); товары идут в список перед ответами узла.
// Расставить собеседника в мире — `dialogPlace(id,x,y,a)` (ад — hell.js › hellEnter), убрать всех — `dialogClear()`.
// Заговорить — F рядом (`dialogTalk` из `toggleCar` в player.js); пока окно открыто — `DLG.on`, ввод игрока заблокирован (`storyLocked` в story.js),
// выбор — цифры, ↑ ↓ / W S, Enter / Space / F, мышь и тач, выход — Esc. Рисует `drawDialog` (из `draw()` и `hellDrawHud`), собеседников — `dialogDrawNpcs`.
// Новое условие — `dialogCondDef('имя',(значение,ctx)=>bool)`, новое действие — `dialogFxDef('имя',(значение,ctx)=>…)`: ни схема диалога, ни движок не меняются.
// Флаги и счётчики разговоров («говорили N раз») живут в localStorage `r404dlg`, у каждого собеседника свои.
const DLG={on:false,npcId:null,npc:null,def:null,id:null,node:null,shop:null,say:null,items:[],sel:0,typed:0,full:'',rects:[],time:0};
const DNPCS=[];
let DLGS={flags:{},talked:{}};
try{Object.assign(DLGS,JSON.parse(localStorage.getItem('r404dlg')||'{}'));}catch(_){}
const dlgSave=()=>{try{localStorage.setItem('r404dlg',JSON.stringify(DLGS));}catch(_){}};
// ---------- условия и действия ----------
const DLG_COND={},DLG_FX={};
const dialogCondDef=(n,f)=>{DLG_COND[n]=f;},dialogFxDef=(n,f)=>{DLG_FX[n]=f;};
function dialogCond(c,cx){if(!c)return true;
  for(const k of Object.keys(c)){const f=DLG_COND[k];if(!f){console.warn('dialog: нет условия «'+k+'»');return false;}if(!f(c[k],cx))return false;}
  return true;}
function dialogRun(list,cx){if(!list)return;
  for(const e of list)for(const k of Object.keys(e)){const f=DLG_FX[k];if(f)f(e[k],cx);else console.warn('dialog: нет действия «'+k+'»');}}
dialogCondDef('money',n=>money>=n);
dialogCondDef('has',id=>!!player.weapons[id]);
dialogCondDef('flag',(f,cx)=>!!DLGS.flags[cx.npc+'.'+f]);
dialogCondDef('talked',(n,cx)=>(DLGS.talked[cx.npc]||0)>=n);
dialogCondDef('not',(c,cx)=>!dialogCond(c,cx));
dialogCondDef('all',(a,cx)=>a.every(c=>dialogCond(c,cx)));
dialogCondDef('any',(a,cx)=>a.some(c=>dialogCond(c,cx)));
dialogFxDef('money',n=>{money=Math.max(0,money+n);addFloat(player.x,player.y-14,(n<0?'−$':'+$')+Math.abs(n),n<0?'#ffb0a0':'#6dff8a',20,1.6);});
dialogFxDef('give',id=>{if(WEAPONS[id])giveWeapon(id,WEAPONS[id].start||1);});
dialogFxDef('ammo',o=>{const g=player.weapons[ammoGunOf(o.gun)];if(g&&WEAPONS[o.gun]&&!WEAPONS[o.gun].melee){g.ammo+=o.n;addFloat(player.x,player.y-14,'+'+o.n+' ●','#ffd23a',18,1.4);}});
dialogFxDef('heal',n=>{player.hp=Math.min(player.maxHp,player.hp+n);addFloat(player.x,player.y-14,'+'+n+' ♥','#ff7a8a',18,1.4);});
dialogFxDef('armor',n=>{player.armor=Math.min(player.maxArmor,player.armor+n);addFloat(player.x,player.y-14,'+'+n+' ▣','#8fc4ff',18,1.4);});
dialogFxDef('flag',(f,cx)=>{DLGS.flags[cx.npc+'.'+f]=1;dlgSave();});
dialogFxDef('unflag',(f,cx)=>{delete DLGS.flags[cx.npc+'.'+f];dlgSave();});
dialogFxDef('toast',k=>toast(t(k),'#ffd23a',3));
dialogFxDef('call',(fn,cx)=>{const f=globalThis[fn];if(typeof f==='function')f(cx);else console.warn('dialog: нет функции «'+fn+'»');});
// ---------- собеседники в мире ----------
function dialogPlace(id,x,y,a=0){const def=DATA.dialogs.npcs[id];if(!def)return null;
  const n={id,x,y,a,def,step:0,gest:0,punch:0,fight:0,aim:false,dead:false,lie:false,talk:0};DNPCS.push(n);return n;}
function dialogClear(){DNPCS.length=0;if(DLG.on)dialogClose();}
const dlgRange=n=>(n.def.range_m||DATA.dialogs.ui.range_m)*DATA_PXM;   // у собеседника может быть свой радиус разговора (`range_m` в data/dialogs.json)
function dialogNear(){let best=null,bd=1e9;
  for(const n of DNPCS){const d=Math.hypot(n.x-player.x,n.y-player.y);if(d<dlgRange(n)&&d<bd){bd=d;best=n;}}
  return best;}
// F рядом с собеседником (toggleCar): true — разговор начат
function dialogTalk(){if(DLG.on||player.car||state!=='play')return false;const n=dialogNear();if(!n)return false;return dialogOpen(n.id,n);}
// ---------- ход разговора ----------
function dialogOpen(id,npc){if(DLG.on)return false;const def=DATA.dialogs.npcs[id];if(!def)return false;
  Object.assign(DLG,{on:true,npcId:id,npc:npc||null,def,sel:0,say:null,time:0});
  keys.KeyW=keys.KeyA=keys.KeyS=keys.KeyD=keys.ArrowUp=keys.ArrowDown=keys.ArrowLeft=keys.ArrowRight=false;   // не уйти, пока говорим
  dialogGo(def.start);return true;}
function dialogClose(){if(!DLG.on)return;
  DLGS.talked[DLG.npcId]=(DLGS.talked[DLG.npcId]||0)+1;dlgSave();
  DLG.on=false;DLG.npc=null;DLG.def=null;DLG.node=null;DLG.shop=null;DLG.items=[];}
function dialogGo(id){const node=DLG.def.nodes[id];if(!node){dialogClose();return;}
  DLG.id=id;DLG.node=node;DLG.say=null;DLG.sel=0;
  dialogRun(node.do,{npc:DLG.npcId});
  DLG.shop=node.shop?DATA.dialogs.shops[node.shop]:null;
  dialogRebuild(true);}
// реплика и список строк (товары, потом ответы); retype — печатать заново
function dialogRebuild(retype){const cx={npc:DLG.npcId},node=DLG.node,vars=Object.assign({money},typeof dialogVars==='function'?dialogVars(DLG.npcId):null),items=[];   // dialogVars — живые данные в реплики (fights.js)
  if(DLG.shop)for(const it of DLG.shop.items){if(!dialogCond(it.if,cx))continue;
    const owned=!!(it.give&&WEAPONS[it.give]&&WEAPONS[it.give].melee&&player.weapons[it.give]);
    items.push({buy:it,owned,poor:!owned&&money<it.price,label:t(it.name),desc:it.desc?t(it.desc):'',price:it.price});}
  for(const ch of node.choices||[])if(dialogCond(ch.if,cx))items.push({go:ch,label:t(ch.text,vars)});
  DLG.items=items;DLG.sel=clamp(DLG.sel,0,Math.max(0,items.length-1));
  let key=DLG.say;
  if(!key){if(node.texts){for(const v of node.texts)if(dialogCond(v.if,cx)){key=v.text;break;}}else key=node.text;}
  DLG.full=key?t(key,vars):'';if(retype)DLG.typed=0;}
// купить: {ok:true} или {ok:false,why:'poor'|'owned'|'none'}; продавец отвечает репликой
function shopBuy(shopId,itemId){const sh=DATA.dialogs.shops[shopId],it=sh&&sh.items.find(i=>i.id===itemId);if(!it)return{ok:false,why:'none'};
  if(it.give&&WEAPONS[it.give]&&WEAPONS[it.give].melee&&player.weapons[it.give])return{ok:false,why:'owned',say:it.say_owned||'dlg.owned'};
  if(money<it.price)return{ok:false,why:'poor',say:sh.poor||'dlg.poor'};
  const cx={npc:DLG.npcId||shopId};
  dialogRun([{money:-it.price}],cx);
  if(it.give)dialogRun([{give:it.give}],cx);
  if(it.heal)dialogRun([{heal:it.heal}],cx);
  if(it.armor)dialogRun([{armor:it.armor}],cx);
  dialogRun(it.do,cx);saveAuto('shop');
  return{ok:true,say:it.say};}
function dialogChoose(i){if(!DLG.on)return;
  if(DLG.typed<DLG.full.length){DLG.typed=DLG.full.length;return;}   // первая отмашка — допечатать реплику
  const e=DLG.items[i];if(!e)return;DLG.sel=i;
  if(e.buy){const r=shopBuy(DLG.node.shop,e.buy.id);DLG.say=r.say||null;dialogRebuild(true);return;}
  const ch=e.go;dialogRun(ch.do,{npc:DLG.npcId});
  if(ch.to==='end')dialogClose();else if(ch.to)dialogGo(ch.to);else dialogRebuild(false);}
// шаг: печать, собеседник поворачивается к игроку (из update.js)
function dialogTick(){
  for(const n of DNPCS){const d=Math.hypot(player.x-n.x,player.y-n.y);
    if(DLG.on&&DLG.npc===n||d<dlgRange(n)*1.6){const ta=Math.atan2(player.y-n.y,player.x-n.x),df=angDiff(ta,n.a);n.a+=clamp(df,-dt*4,dt*4);}
    n.gest=DLG.on&&DLG.npc===n&&DLG.typed<DLG.full.length?.6:Math.max(0,n.gest-dt*2);}
  if(!DLG.on)return;DLG.time+=dt;
  if(DLG.typed<DLG.full.length)DLG.typed=Math.min(DLG.full.length,DLG.typed+dt*DATA.dialogs.ui.type_cps);
  if(state!=='play'||player.hp<=0||(DLG.npc&&Math.hypot(DLG.npc.x-player.x,DLG.npc.y-player.y)>dlgRange(DLG.npc)*2.2))dialogClose();}
// ---------- ввод: пока окно открыто, всё остальное молчит ----------
addEventListener('keydown',e=>{if(!DLG.on)return;
  const c=e.code,n=DLG.items.length;
  if(c==='Escape')cmdDo('dlgClose');
  else if(c==='ArrowUp'||c==='KeyW'){if(n)DLG.sel=(DLG.sel+n-1)%n;}
  else if(c==='ArrowDown'||c==='KeyS'){if(n)DLG.sel=(DLG.sel+1)%n;}
  else if(c==='Enter'||c==='NumpadEnter'||c==='Space'||c==='KeyF'){if(!e.repeat)cmdDo('dlg',DLG.sel);}
  else if(/^(Digit|Numpad)[1-9]$/.test(c)){if(!e.repeat){const i=+c.slice(-1)-1;if(DLG.items[i])cmdDo('dlg',i);}}
  e.preventDefault();e.stopImmediatePropagation();},true);   // всё прочее молчит, пока говорим
const dlgHit=e=>{const r=cv.getBoundingClientRect(),x=(e.clientX-r.left)*VW/r.width,y=(e.clientY-r.top)*VH/r.height;
  for(let i=0;i<DLG.rects.length;i++){const q=DLG.rects[i];if(x>=q.x&&x<=q.x+q.w&&y>=q.y&&y<=q.y+q.h)return i;}return -1;};
addEventListener('pointerdown',e=>{if(!DLG.on)return;e.preventDefault();e.stopImmediatePropagation();
  const i=dlgHit(e);if(i>=0){DLG.sel=i;cmdDo('dlg',i);}else if(DLG.typed<DLG.full.length)cmdDo('dlgType');},true);
addEventListener('pointermove',e=>{if(!DLG.on)return;const i=dlgHit(e);if(i>=0)DLG.sel=i;},true);
// ---------- рисование ----------
// собеседники в мире: человек + головной убор и плащ по look; подсказка «F — поговорить» над ближайшим
// череп-метрдотель: чёрный смокинг, белая манишка, красная бабочка; голова слегка покачивается, в глазницах тлеют огоньки
function dialogDrawSkull(n){const g=ctx,bob=Math.sin(time*2+n.x)*1.4,talk=n.gest>0?Math.abs(Math.sin(time*14))*1.6:0;
  g.save();g.translate(n.x,n.y);g.scale(1.25,1.25);
  g.fillStyle='rgba(0,0,0,.3)';g.beginPath();g.ellipse(0,9,10,3.6,0,0,7);g.fill();
  g.fillStyle='#14110f';g.beginPath();g.moveTo(-9,9);g.lineTo(-6.5,-1);g.lineTo(6.5,-1);g.lineTo(9,9);g.closePath();g.fill();   // пиджак
  g.fillStyle='#f2efe6';g.beginPath();g.moveTo(-2.8,-1);g.lineTo(2.8,-1);g.lineTo(0,9);g.closePath();g.fill();                    // манишка
  g.strokeStyle='#3a332d';g.lineWidth=1;g.beginPath();g.moveTo(-2.8,-1);g.lineTo(-1,5);g.lineTo(-3.5,9);g.moveTo(2.8,-1);g.lineTo(1,5);g.lineTo(3.5,9);g.stroke();   // лацканы
  g.fillStyle='#14110f';for(let i=0;i<3;i++){g.beginPath();g.arc(0,1.8+i*2.6,.55,0,7);g.fill();}                                // пуговицы
  g.translate(0,bob);
  g.fillStyle='#ece6d4';g.beginPath();g.ellipse(0,-9.5,6.2,6.4,0,0,7);g.fill();                                               // череп
  g.fillRect(-3.6,-6,7.2,4.2+talk);g.fillStyle='#cfc8b2';g.fillRect(-3.6,-3.2+talk*0,7.2,.7);                                    // челюсть
  g.fillStyle='#16110c';for(const s of[-1,1]){g.beginPath();g.ellipse(s*2.7,-9.8,1.9,2.3,0,0,7);g.fill();}
  g.beginPath();g.moveTo(0,-8);g.lineTo(-.9,-6.4);g.lineTo(.9,-6.4);g.closePath();g.fill();                                    // нос
  g.fillStyle='rgba(255,'+(90+Math.sin(time*5)*30|0)+',40,.95)';for(const s of[-1,1]){g.beginPath();g.arc(s*2.7,-9.8,.8,0,7);g.fill();}
  g.strokeStyle='#16110c';g.lineWidth=.6;g.beginPath();for(let i=-2;i<=2;i++){g.moveTo(i*1.4,-3.4);g.lineTo(i*1.4,-2.4+talk);}g.stroke();   // зубы
  g.translate(0,-bob);
  g.fillStyle='#c4161c';g.beginPath();g.moveTo(0,-.2);g.lineTo(-4.6,-2.6);g.lineTo(-4.6,2.2);g.closePath();g.fill();               // бабочка
  g.beginPath();g.moveTo(0,-.2);g.lineTo(4.6,-2.6);g.lineTo(4.6,2.2);g.closePath();g.fill();
  g.fillStyle='#8a0d12';g.beginPath();g.arc(0,-.2,1.3,0,7);g.fill();
  g.restore();}
function dialogDrawNpcs(L,Rr,Tp,B){
  const near=DLG.on?DLG.npc:dialogNear();
  for(const n of DNPCS){if(n.x<L||n.x>Rr||n.y<Tp||n.y>B)continue;const lk=n.def.look||{};
    ctx.save();ctx.translate(n.x,n.y);ctx.rotate(n.a);
    if(lk.cloak){ctx.fillStyle=lk.cloak;ctx.beginPath();ctx.ellipse(-2.5,0,5.5,9.5,0,0,7);ctx.fill();}
    ctx.restore();
    drawPed(n,lk.shirt||'#7a1f1f',lk.skin||'#d2a47c',false);
    ctx.save();ctx.translate(n.x,n.y);ctx.rotate(n.a);ctx.scale(PED_S,PED_S);
    if(lk.hat==='morion'){ctx.fillStyle='#8d949e';ctx.beginPath();ctx.ellipse(0,0,5.6,4.6,0,0,7);ctx.fill();   // шлем-морион: гребень вдоль головы и поля
      ctx.fillStyle='#5b616b';ctx.fillRect(-5.2,-.9,10.4,1.8);ctx.fillStyle='#c7ccd4';ctx.fillRect(-4,-.35,8,.7);
      ctx.strokeStyle='#3a3e46';ctx.lineWidth=.8;ctx.beginPath();ctx.ellipse(0,0,5.6,4.6,0,0,7);ctx.stroke();}
    else if(lk.hat==='bast'){ctx.fillStyle='#8a6a3c';ctx.beginPath();ctx.ellipse(0,0,5,4.4,0,0,7);ctx.fill();   // лыковая шапка: плетёная, с мятым верхом
      ctx.strokeStyle='#5e4527';ctx.lineWidth=.7;for(let i=-3;i<=3;i+=2){ctx.beginPath();ctx.moveTo(i,-3.6);ctx.lineTo(i+.8,3.6);ctx.stroke();}
      ctx.fillStyle='#a98652';ctx.beginPath();ctx.ellipse(-.6,-.6,2.6,2.2,0,0,7);ctx.fill();}
    else if(lk.hat==='doom'){ctx.fillStyle='#3f7a3a';ctx.beginPath();ctx.ellipse(0,0,5.3,4.8,0,0,7);ctx.fill();   // зелёный шлем с тёмным забралом спереди
      ctx.fillStyle='#16241a';ctx.fillRect(1.5,-3.4,3.2,6.8);ctx.fillStyle='#d8ffd0';ctx.fillRect(2,-3,.8,6);
      ctx.strokeStyle='#244a20';ctx.lineWidth=.8;ctx.beginPath();ctx.ellipse(0,0,5.3,4.8,0,0,7);ctx.stroke();}
    ctx.restore();
    if(lk.goose){const gx=n.x+Math.cos(time*.5+n.x)*14-9,gy=n.y+14+Math.sin(time*.7)*2,ga=Math.sin(time*.9+n.y)*.6;   // гусь ходит рядом: белое тело, шея, оранжевый клюв
      ctx.save();ctx.translate(gx,gy);ctx.rotate(ga);ctx.fillStyle='rgba(0,0,0,.25)';ctx.beginPath();ctx.ellipse(1.5,2,4.6,3,0,0,7);ctx.fill();
      ctx.fillStyle='#f4f4ee';ctx.beginPath();ctx.ellipse(0,0,4.6,3,0,0,7);ctx.fill();ctx.strokeStyle='#f4f4ee';ctx.lineWidth=1.6;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(3,0);ctx.lineTo(5.6,Math.sin(time*5)*.6);ctx.stroke();ctx.fillStyle='#e08a1c';ctx.fillRect(6,-.6+Math.sin(time*5)*.6,2.6,1.2);ctx.restore();}
    if(n===near&&!DLG.on){ctx.save();ctx.textAlign='center';ctx.font='bold 13px system-ui';outlined(t('dlg.talk'),n.x,n.y-26+Math.sin(time*4)*1.5,'#ffe27a',3);ctx.restore();}}}
function dlgWrap(txt,w){const out=[];for(const para of String(txt).split('\n')){let line='';
    for(const word of para.split(' ')){const s=line?line+' '+word:word;if(ctx.measureText(s).width>w&&line){out.push(line);line=word;}else line=s;}
    out.push(line);}
  return out;}
function drawDialog(){if(!DLG.on)return;
  const U=DATA.dialogs.ui,lk=DLG.def.look||{},ac=lk.accent||'#e0b252',coarse=isCoarse();
  ctx.setTransform(DPR,0,0,DPR,0,0);
  const w=Math.min(VW-20,U.max_w),x=(VW-w)/2,fs=coarse?15:16,lh=fs+5,pad=14;
  ctx.font=fs+'px system-ui';
  const shown=DLG.full.slice(0,Math.floor(DLG.typed)),lines=dlgWrap(DLG.full,w-pad*2),vis=dlgWrap(shown,w-pad*2);
  const rowH=Math.max(coarse?34:26,lh+6),head=44,txtH=lines.length*lh+8,listH=DLG.items.length*rowH+8,hint=coarse?0:22;
  const h=head+txtH+listH+hint,y=Math.max(8,VH-h-(coarse?150:18));
  // затемнение мира и окно
  ctx.fillStyle='rgba(0,0,0,.35)';ctx.fillRect(0,0,VW,VH);
  ctx.fillStyle='rgba(22,8,8,.94)';ctx.beginPath();ctx.roundRect(x,y,w,h,12);ctx.fill();
  ctx.strokeStyle=ac;ctx.lineWidth=2;ctx.stroke();
  // имя и подпись
  ctx.textAlign='left';ctx.font='900 17px system-ui';ctx.fillStyle=ac;ctx.fillText(t(DLG.def.name),x+pad,y+22);
  if(DLG.def.title){ctx.font='12px system-ui';ctx.fillStyle='#b9a58a';ctx.fillText(t(DLG.def.title),x+pad,y+38);}
  ctx.textAlign='right';ctx.font='bold 13px system-ui';ctx.fillStyle='#8fe39f';ctx.fillText('$'+money,x+w-pad,y+22);
  // реплика
  ctx.textAlign='left';ctx.font=fs+'px system-ui';ctx.fillStyle='#f3e6d0';
  for(let i=0;i<vis.length;i++)ctx.fillText(vis[i],x+pad,y+head+fs+i*lh);
  // ответы и товары
  DLG.rects=[];let ry=y+head+txtH;const ready=DLG.typed>=DLG.full.length;
  for(let i=0;i<DLG.items.length;i++){const e=DLG.items[i],sel=i===DLG.sel&&ready,ty=ry+i*rowH;
    DLG.rects.push({x:x+6,y:ty,w:w-12,h:rowH-2});
    ctx.fillStyle=sel?'rgba(224,178,82,.28)':'rgba(255,255,255,.05)';ctx.beginPath();ctx.roundRect(x+6,ty,w-12,rowH-2,7);ctx.fill();
    if(sel){ctx.strokeStyle=ac;ctx.lineWidth=1.2;ctx.stroke();}
    ctx.globalAlpha=ready?1:.45;ctx.textAlign='left';ctx.font='bold '+fs+'px system-ui';ctx.fillStyle=e.buy&&(e.poor||e.owned)?'#8a7a6a':ac;ctx.fillText((i+1)+'.',x+pad,ty+rowH/2+fs*.36);
    ctx.font=fs+'px system-ui';ctx.fillStyle=e.buy&&(e.poor||e.owned)?'#9a8a7a':'#fff0d8';
    ctx.fillText(e.label,x+pad+24,ty+rowH/2+fs*.36-(e.buy&&e.desc&&!coarse?6:0));
    if(e.buy&&e.desc&&!coarse){ctx.font='11px system-ui';ctx.fillStyle='#a8957a';ctx.fillText(e.desc,x+pad+24,ty+rowH/2+11);}
    if(e.buy){ctx.textAlign='right';ctx.font='bold '+fs+'px system-ui';ctx.fillStyle=e.owned?'#8a8a8a':e.poor?'#ff8a7a':'#8fe39f';ctx.fillText(e.owned?t('dlg.have'):'$'+e.price,x+w-pad,ty+rowH/2+fs*.36);}
    ctx.globalAlpha=1;}
  if(!coarse){ctx.textAlign='center';ctx.font='12px system-ui';ctx.fillStyle='#8a7a6a';ctx.fillText(t('dlg.hint'),VW/2,y+h-8);}
}
