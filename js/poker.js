// «Район 404» — покер (Техасский холдем): стол в окне поверх игры, игрок против бандитов-соперников.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ПОКЕР ----------
// Стол — объект карты `furn_poker_table` (в казино особняка мафии их два). F рядом (`pokerTalk` из `toggleCar`) открывает окно; пока оно открыто,
// игрок стоит (`storyLocked` в story.js), мир идёт дальше. В лобби выбирается стол по ставкам (data/poker.json › stakes): вход списывает `buyin`
// с денег игрока в фишки, «встать» (Esc / ✕) возвращает остаток фишек в деньги. Карты рисует render/cards.js (`pkDrawCard`, `pkDrawBack`).
// Правила — безлимитный холдем: две карты каждому, блайнды (кнопка дилера идёт по кругу), торги на префлопе / флопе / тёрне / ривере,
// ставка не меньше предыдущего повышения (`POK.minRaise`), ва-банк на любой сумме, побочные банки (`pokPots`), делёж при равенстве.
// Короткий ва-банк, не дотягивающий до полного повышения, торги не открывает заново: кто уже ходил (`p.acted`), может только уравнять или сбросить.
// Соперники (`pokAiAct`): оценка руки 0…1 (`pokStrength`: до флопа — по двум картам, после — по комбинации и дро), порог уравнивания растёт
// с осторожностью `tight` и размером ставки, повышение — по `aggr`, блеф — по `bluff` (числа — data/poker.json › opponents). Проигравшийся
// соперник докупается — стол не пустеет. Игрок без фишек видит «Вы проиграли» и возвращается в лобби.
// Числа и цвета — data/poker.json, тексты — группа `poker` (locales).
const POK={on:false,phase:'lobby',stake:null,players:[],board:[],deck:[],btn:-1,stage:0,turn:-1,cur:0,minRaise:0,raiseTo:0,runout:false,
  t:0,time:0,hand:0,buyin:0,res:[],winners:[],drag:false,help:false,hpage:0,hs:0,hmax:0,hdrag:null,L:{btns:[]},
  coach:true,ladder:false,eqKey:'',eq:0,outKey:'',outs:[],mk:{},mkn:0};                       // подсказки: «тренер», лесенка комбинаций, кэши оценок
try{const s=localStorage.getItem('r404_poker_ui');if(s){const o=JSON.parse(s);POK.coach=o.coach!==false;POK.ladder=!!o.ladder;}else POK.ladder=innerWidth>=1500;}catch(e){}
const pokSaveUi=()=>{try{localStorage.setItem('r404_poker_ui',JSON.stringify({coach:POK.coach,ladder:POK.ladder}));}catch(e){}};
const pokD=()=>DATA.poker;
const pokV=c=>c.rank==='A'?14:c.rank==='K'?13:c.rank==='Q'?12:c.rank==='J'?11:c.rank;
const pokPot=()=>POK.players.reduce((s,p)=>s+p.total,0);
const pokCan=p=>!p.folded&&!p.allin;                                    // может ходить (не сбросил и не в ва-банке)
const pokNeeds=p=>pokCan(p)&&(!p.acted||p.bet<POK.cur);                 // ещё должен сходить в этом круге торгов
const pokName=p=>p.me?t('poker.you'):t('poker.'+'ai_'+p.id);
// фишки, оставшиеся у игрока за столом (в сохранение — как деньги; см. save.js)
const pokerStack=()=>POK.on&&POK.players.length?POK.players[0].chips+POK.players[0].total:0;
// ---------- сила руки ----------
// 5 карт → число: категория (0 старшая карта … 8 стрит-флеш), затем кикеры по старшинству, основание 15
function pokEval5(cs){
  const v=cs.map(pokV).sort((a,b)=>b-a),fl=cs.every(c=>c.suit===cs[0].suit);let st=0;
  if(new Set(v).size===5){if(v[0]-v[4]===4)st=v[0];else if(v[0]===14&&v[1]===5)st=5;}          // 5 — «колесо» A-2-3-4-5
  const cnt={};for(const x of v)cnt[x]=(cnt[x]||0)+1;
  const g=Object.entries(cnt).map(([r,n])=>[n,+r]).sort((a,b)=>b[0]-a[0]||b[1]-a[1]);
  let cat,k;
  if(st&&fl){cat=8;k=[st];}else if(g[0][0]===4){cat=7;k=[g[0][1],g[1][1]];}
  else if(g[0][0]===3&&g[1][0]===2){cat=6;k=[g[0][1],g[1][1]];}
  else if(fl){cat=5;k=v;}else if(st){cat=4;k=[st];}
  else if(g[0][0]===3){cat=3;k=g.map(x=>x[1]);}
  else if(g[0][0]===2&&g[1][0]===2){cat=2;k=g.map(x=>x[1]);}
  else if(g[0][0]===2){cat=1;k=g.map(x=>x[1]);}
  else{cat=0;k=v;}
  let s=cat;for(let i=0;i<5;i++)s=s*15+(k[i]||0);return s;}
// лучшие 5 из 5–7 карт
function pokBest(cs){
  let best=-1;const pick=[];
  (function rec(i){
    if(pick.length===5){best=Math.max(best,pokEval5(pick));return;}
    if(cs.length-i<5-pick.length)return;
    pick.push(cs[i]);rec(i+1);pick.pop();rec(i+1);})(0);
  return best;}
const POK15=15**5;
const pokCat=s=>Math.floor(s/POK15);
const pokCatName=s=>t('poker.'+'h'+(pokCat(s)===8&&Math.floor(s/15**4)%15===14?9:pokCat(s)));
// ---------- раздача и торги ----------
function pokShuffle(){const d=pkDeck(false);for(let i=d.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[d[i],d[j]]=[d[j],d[i]];}return d;}
function pokPut(p,amt){amt=Math.max(0,Math.min(amt,p.chips));p.chips-=amt;p.bet+=amt;p.total+=amt;if(p.chips<=0)p.allin=true;return amt;}
function pokNextCan(from){const P=POK.players;for(let k=1;k<=P.length;k++){const j=(from+k)%P.length;if(pokCan(P[j]))return j;}return -1;}
function pokThink(){const[a,b]=pokD().timing.think_s;POK.t=a+Math.random()*(b-a);}
const pokMinTo=p=>Math.min(p.bet+p.chips,POK.cur+POK.minRaise);
const pokMaxTo=p=>p.bet+p.chips;
const pokCanRaise=p=>!p.acted&&p.chips>POK.cur-p.bet&&POK.players.some(q=>q!==p&&pokCan(q));
function pokStart(si){
  const D=pokD(),S=D.stakes[si];if(!S||money<S.buyin)return;
  money-=S.buyin;POK.stake=S;POK.buyin=S.buyin;POK.hand=0;POK.btn=-1;
  POK.players=[{me:true,id:'me'},...D.opponents.map(o=>({id:o.id,prof:o}))].map(p=>Object.assign(p,{chips:S.buyin,bet:0,total:0,hole:[],folded:false,allin:false,acted:false,show:false,say:'',sayT:0}));
  pokNewHand();}
function pokNewHand(){
  const P=POK.players,S=POK.stake,n=P.length;
  for(const p of P)if(!p.me&&p.chips<=0)p.chips=S.buyin;                                  // соперник докупился
  if(P[0].chips<=0){POK.phase='over';return;}
  POK.deck=pokShuffle();POK.board=[];POK.stage=0;POK.runout=false;POK.res=[];POK.winners=[];POK.hand++;
  for(const p of P)Object.assign(p,{hole:[POK.deck.pop(),POK.deck.pop()],bet:0,total:0,folded:false,allin:false,acted:false,show:false,say:'',sayT:0});
  POK.btn=(POK.btn+1)%n;
  const sb=n===2?POK.btn:(POK.btn+1)%n,bb=(sb+1)%n;
  pokPut(P[sb],S.small);pokPut(P[bb],S.big);POK.cur=S.big;POK.minRaise=S.big;
  POK.sb=sb;POK.bb=bb;
  POK.turn=pokNextCan(bb);                                                                 // первым ходит следующий за большим блайндом
  if(POK.turn<0||P.filter(pokCan).length<2){POK.runout=true;POK.phase='street';POK.t=pokD().timing.street_s;return;}   // блайндами все в ва-банке
  POK.phase='bet';POK.t=pokD().timing.deal_s;POK.raiseTo=pokMinTo(P[POK.turn]);}
// ход игрока / соперника: fold, call (или check), raise (до суммы `to`)
function pokAct(i,type,to){
  const p=POK.players[i],P=POK.players;
  if(type==='fold'){p.folded=true;p.say=t('poker.a_fold');}
  else if(type==='raise'){
    to=Math.max(pokMinTo(p),Math.min(pokMaxTo(p),Math.round(to)));
    const prev=POK.cur;pokPut(p,to-p.bet);
    if(p.bet>POK.cur){const rs=p.bet-POK.cur;POK.cur=p.bet;
      if(rs>=POK.minRaise){POK.minRaise=rs;for(const q of P)if(q!==p&&pokCan(q))q.acted=false;}}   // полное повышение — торги заново
    p.say=p.allin?t('poker.a_allin'):t(prev>0?'poker.a_raise':'poker.a_bet',{n:p.bet});
    p.acted=true;}
  else{const need=POK.cur-p.bet;pokPut(p,need);p.say=need>0?(p.allin?t('poker.a_allin'):t('poker.a_call')):t('poker.a_check');p.acted=true;}
  p.sayT=1.6;pokAdvance(i);}
function pokAdvance(i){
  const P=POK.players,alive=P.filter(p=>!p.folded);
  if(alive.length===1){pokWinByFold(alive[0]);return;}
  for(let k=1;k<=P.length;k++){const j=(i+k)%P.length;
    if(pokNeeds(P[j])){POK.turn=j;POK.phase='bet';pokThink();POK.raiseTo=pokMinTo(P[j]);return;}}
  pokRoundEnd();}
function pokRoundEnd(){
  for(const p of POK.players){p.bet=0;p.acted=false;}
  POK.cur=0;POK.minRaise=POK.stake.big;
  if(POK.stage===3){pokShowdown();return;}
  POK.phase='street';POK.t=pokD().timing.street_s;POK.turn=-1;}
// следующая улица: флоп (3 карты), тёрн, ривер; если ходить уже некому (все в ва-банке) — карты открываются подряд
function pokStreet(){
  const P=POK.players;
  if(POK.stage===3||POK.board.length>=5){pokShowdown();return;}
  POK.stage++;const k=POK.stage===1?3:1;for(let i=0;i<k;i++)POK.board.push(POK.deck.pop());
  if(P.filter(pokCan).length<=1){POK.runout=true;POK.phase='street';POK.t=pokD().timing.street_s;return;}
  const first=pokNextCan(POK.btn);POK.turn=first;POK.phase='bet';pokThink();POK.raiseTo=pokMinTo(P[first]);}
function pokWinByFold(w){
  const amt=pokPot();w.chips+=amt;for(const p of POK.players)p.bet=0;
  POK.winners=[POK.players.indexOf(w)];POK.res=[t('poker.wins',{who:pokName(w),n:amt})];
  pokFinish();}
// банки: основной и побочные по уровням вложений; в каждый имеют право только не сбросившие, вложившие не меньше уровня
function pokPots(){
  const P=POK.players,lv=[...new Set(P.filter(p=>p.total>0).map(p=>p.total))].sort((a,b)=>a-b),pots=[];let prev=0;
  for(const L of lv){
    let amt=0;for(const p of P)amt+=Math.max(0,Math.min(p.total,L)-prev);
    const el=[];P.forEach((p,i)=>{if(!p.folded&&p.total>=L)el.push(i);});
    if(amt>0){if(el.length)pots.push({amt,el});else if(pots.length)pots[pots.length-1].amt+=amt;}
    prev=L;}
  return pots;}
function pokShowdown(){
  const P=POK.players,n=P.length;
  for(const p of P)if(!p.folded){p.show=true;p.score=pokBest(p.hole.concat(POK.board));}
  const won=P.map(()=>0);
  for(const pot of pokPots()){
    const top=Math.max(...pot.el.map(i=>P[i].score)),ws=pot.el.filter(i=>P[i].score===top);
    ws.sort((a,b)=>((a-POK.btn+n)%n)-((b-POK.btn+n)%n));                                    // лишняя фишка — ближайшему слева от кнопки
    const share=Math.floor(pot.amt/ws.length);let rest=pot.amt-share*ws.length;
    for(const i of ws){won[i]+=share+(rest-->0?1:0);}}
  POK.winners=[];POK.res=[];
  P.forEach((p,i)=>{if(won[i]>0){p.chips+=won[i];POK.winners.push(i);POK.res.push(t('poker.wins_hand',{who:pokName(p),n:won[i],hand:pokCatName(p.score)}));}});
  for(const p of P)p.bet=0;
  pokFinish();}
function pokFinish(){
  POK.phase='result';POK.turn=-1;POK.t=pokD().timing.result_s;mafiaPokerCheck();   // сюжетная партия: дошли до цели? (missions/mafia.js)
}
// ---------- соперник ----------
// оценка руки 0…1: до флопа — две карты, после — комбинация (с учётом, участвуют ли в ней свои карты) и недобор до флеша / стрита
function pokStrength(p){
  const h=p.hole,B=POK.board;
  if(!B.length){
    const a=pokV(h[0]),b=pokV(h[1]),hi=Math.max(a,b),lo=Math.min(a,b);
    if(a===b)return .42+(hi-2)/12*.55;
    let s=((hi*.7+lo*.3)-2)/12*.5;if(h[0].suit===h[1].suit)s+=.05;
    const gap=hi-lo;s+=gap===1?.04:gap===2?.02:gap>=4?-.04:0;return s;}
  const all=h.concat(B),sc=pokBest(all),cat=pokCat(sc),has=r=>h.some(c=>pokV(c)===r),bm=Math.max(...B.map(pokV));
  let s;
  if(cat===0)s=.12;
  else if(cat===1){const pr=Math.floor(sc/15**4)%15;s=has(pr)?(pr>=bm?(pokV(h[0])===pokV(h[1])?.66:.56):.4):.2;}
  else if(cat===2){const k1=Math.floor(sc/15**4)%15,k2=Math.floor(sc/15**3)%15,u=(has(k1)?1:0)+(has(k2)?1:0);s=u===2?.74:u===1?.6:.3;}
  else if(cat===3){s=has(Math.floor(sc/15**4)%15)?.8:.35;}
  else s=[0,0,0,0,.86,.9,.95,.99,.99][cat];
  if(cat<5&&POK.stage<3){                                                                     // недобор: флеш-дро и стрит-дро
    for(const su of['S','H','D','C']){const m=all.filter(c=>c.suit===su);if(m.length===4&&h.some(c=>c.suit===su)){s+=.14;break;}}
    const vs=new Set(all.map(pokV));if(vs.has(14))vs.add(1);
    for(let lo=1;lo<=10;lo++){let c=0,mine=false;for(let r=lo;r<lo+5;r++)if(vs.has(r)){c++;if(h.some(q=>pokV(q)===r||(r===1&&pokV(q)===14)))mine=true;}if(c===4&&mine){s+=.1;break;}}}
  return Math.min(1,s);}
function pokAiAct(i){
  const D=pokD(),P=POK.players,p=P[i],o=p.prof,S=POK.stake,toCall=Math.min(POK.cur-p.bet,p.chips),pot=pokPot();
  const s=pokStrength(p)+(Math.random()-.5)*2*D.ai.noise,odds=toCall/((pot+toCall)||1);
  const enter=.2+o.tight*.22,thr=POK.stage===0?enter+.5*toCall/(p.chips+p.bet):clamp(odds+o.tight*.15-.02,.12,.85);
  const can=pokCanRaise(p),strong=s>.78-o.aggr*.28;
  let act='call',to=0;
  const size=f=>{                                                                           // размер повышения: доля банка или кратное блайнду до флопа
    let x=POK.stage===0?Math.max(POK.cur,S.big)*(POK.cur>S.big?2.2:3):POK.cur+Math.max(POK.minRaise,f*(pot+toCall));
    x=Math.round(x/S.small)*S.small;x=Math.max(pokMinTo(p),Math.min(pokMaxTo(p),x));
    return x>=p.bet+p.chips*.6?pokMaxTo(p):x;};
  if(can&&strong&&Math.random()<.55+o.aggr*.4){act='raise';to=size(s>.9?1:s>.7?.7:.5);}
  else if(can&&toCall===0&&s<thr&&Math.random()<o.bluff){act='raise';to=size(.5);}
  else if(toCall>0&&s<thr)act='fold';
  pokAct(i,act,to);}
// ---------- вход и выход ----------
function pokNear(){
  const D=pokD(),m=(1.6+D.table.range_m)*PXM;
  if(player.car||player.z>0)return null;
  for(const o of MAPOBJ)if(o.asset==='furn_poker_table'&&!o.broken&&Math.hypot(player.x-o.cx,player.y-o.cy)<m)return o;
  return null;}
function pokerTalk(){if(POK.on||state!=='play')return false;if(!pokNear())return false;pokOpen();return true;}
function pokOpen(){
  POK.on=true;POK.phase='lobby';POK.help=false;POK.hs=0;
  try{if(!localStorage.getItem('r404_poker_help')){localStorage.setItem('r404_poker_help','1');POK.help=true;POK.hpage=0;}}catch(e){}   // впервые за столом — сразу правила
 POK.players=[];POK.board=[];POK.drag=false;
  keys.KeyW=keys.KeyA=keys.KeyS=keys.KeyD=keys.ArrowUp=keys.ArrowDown=keys.ArrowLeft=keys.ArrowRight=false;}   // не уйти, пока играем
// встать из-за стола: фишки за столом возвращаются в деньги (ставка текущей раздачи пропадает)
function pokLeave(){
  if(POK.players.length){const me=POK.players[0];money+=me.chips;const d=me.chips-POK.buyin;
    if(POK.hand>0)toast(t('poker.left',{n:(d>=0?'+':'−')+'$'+Math.abs(d)}),d>=0?'#7dff9a':'#ffb27a',3);}
  POK.players=[];POK.phase='lobby';}
function pokerClose(){pokLeave();POK.on=false;POK.drag=false;}
// шаг игры (из update.js)
function pokerTick(){
  if(!POK.on)return;
  if(state!=='play'||player.hp<=0){pokerClose();return;}
  const h=Math.min(dt,.05);POK.time+=h;
  mafiaTableTick();if(!POK.on)return;
  for(const p of POK.players)if(p.sayT>0)p.sayT-=h;
  const ph=POK.phase;
  if(ph==='bet'&&POK.turn>0){POK.t-=h;if(POK.t<=0)pokAiAct(POK.turn);}
  else if(ph==='street'){POK.t-=h;if(POK.t<=0)pokStreet();}}
// ---------- ввод ----------
function pokPress(id){
  const me=POK.players[0],mine=POK.phase==='bet'&&POK.turn===0;
  if(id==='close'){pokerClose();return;}
  if(id==='help'){POK.help=!POK.help;POK.hs=0;return;}
  if(id==='tab0'||id==='tab1'){POK.hpage=+id.slice(3);POK.hs=0;return;}
  if(id==='coach'||id==='ladder'){POK[id]=!POK[id];pokSaveUi();return;}
  if(id.startsWith('stake:')){pokStart(+id.slice(6));return;}
  if(id==='lobby'){POK.phase='lobby';POK.players=[];return;}
  if(id==='next'){if(POK.phase==='result')pokNewHand();return;}
  if(!mine)return;
  if(id==='fold')pokAct(0,'fold');
  else if(id==='call')pokAct(0,'call');
  else if(id==='raise'&&pokCanRaise(me))pokAct(0,'raise',POK.raiseTo);
  else if(pokCanRaise(me)){
    const pot=pokPot()+Math.min(POK.cur-me.bet,me.chips),S=POK.stake;
    if(id==='min')POK.raiseTo=pokMinTo(me);
    else if(id==='half')POK.raiseTo=Math.round((POK.cur+pot/2)/S.small)*S.small;
    else if(id==='pot')POK.raiseTo=Math.round((POK.cur+pot)/S.small)*S.small;
    else if(id==='max')POK.raiseTo=pokMaxTo(me);
    POK.raiseTo=clamp(POK.raiseTo,pokMinTo(me),pokMaxTo(me));}}
function pokStep(d){const me=POK.players[0];if(POK.phase==='bet'&&POK.turn===0&&pokCanRaise(me))POK.raiseTo=clamp(POK.raiseTo+d*POK.stake.big,pokMinTo(me),pokMaxTo(me));}
addEventListener('keydown',e=>{if(!POK.on)return;const c=e.code,k=POK.phase;
  if(POK.help){                                                                              // окно правил: Esc / H / ? — закрыть, стрелки и Tab — листать
    if(c==='Escape'||c==='KeyH'||c==='Slash')POK.help=false;
    else if(c==='ArrowDown'||c==='KeyS')POK.hs+=40;else if(c==='ArrowUp'||c==='KeyW')POK.hs-=40;
    else if(c==='Tab'||c==='ArrowLeft'||c==='ArrowRight'){POK.hpage=1-POK.hpage;POK.hs=0;}
    e.preventDefault();e.stopImmediatePropagation();return;}
  if(c==='Escape')pokerClose();
  else if(c==='KeyH'||c==='Slash')POK.help=true;
  else if(c==='KeyL'&&!e.repeat)pokPress('ladder');
  else if(c==='KeyI'&&!e.repeat)pokPress('coach');
  else if(e.repeat&&c!=='ArrowUp'&&c!=='ArrowDown'){}
  else if(c==='KeyF')pokPress('fold');
  else if(c==='KeyC'||c==='Space'){if(k==='result')pokPress('next');else pokPress('call');}
  else if(c==='Enter'||c==='NumpadEnter'){if(k==='result')pokPress('next');}
  else if(c==='KeyR')pokPress('raise');
  else if(c==='ArrowUp'||c==='KeyW'||c==='ArrowRight'||c==='KeyD')pokStep(1);
  else if(c==='ArrowDown'||c==='KeyS'||c==='ArrowLeft'||c==='KeyA')pokStep(-1);
  e.preventDefault();e.stopImmediatePropagation();},true);
addEventListener('keyup',e=>{if(!POK.on)return;e.preventDefault();e.stopImmediatePropagation();},true);
const pokPt=e=>{const r=cv.getBoundingClientRect();return[(e.clientX-r.left)*VW/r.width,(e.clientY-r.top)*VH/r.height];};
const pokHit=(q,x,y)=>q&&x>=q.x&&x<=q.x+q.w&&y>=q.y&&y<=q.y+q.h;
function pokSlide(x){const q=POK.L.slider,me=POK.players[0];if(!q||!me)return;
  const lo=pokMinTo(me),hi=pokMaxTo(me),f=clamp((x-q.x)/q.w,0,1),S=POK.stake.small;
  POK.raiseTo=f>=.995?hi:clamp(Math.round((lo+(hi-lo)*f)/S)*S,lo,hi);}
addEventListener('pointerdown',e=>{if(!POK.on)return;e.preventDefault();e.stopImmediatePropagation();
  const[x,y]=pokPt(e);
  for(const b of POK.L.btns)if(b.en!==false&&pokHit(b,x,y)){pokPress(b.id);return;}
  if(POK.help){POK.hdrag=[y,POK.hs];return;}
  if(POK.phase==='bet'&&POK.turn===0&&pokHit(POK.L.slider&&{x:POK.L.slider.x-10,y:POK.L.slider.y-12,w:POK.L.slider.w+20,h:POK.L.slider.h+24},x,y)){POK.drag=true;pokSlide(x);}},true);
addEventListener('pointermove',e=>{if(!POK.on)return;if(POK.help&&POK.hdrag){POK.hs=POK.hdrag[1]-(pokPt(e)[1]-POK.hdrag[0]);return;}if(POK.drag)pokSlide(pokPt(e)[0]);},true);
addEventListener('wheel',e=>{if(!POK.on||!POK.help)return;POK.hs+=e.deltaY;e.preventDefault();e.stopImmediatePropagation();},{capture:true,passive:false});
addEventListener('pointerup',e=>{if(!POK.on)return;POK.drag=false;POK.hdrag=null;},true);
// ---------- рисование ----------
function drawPokerHint(){
  if(POK.on||state!=='play')return;const o=pokNear();if(!o)return;
  ctx.save();ctx.textAlign='center';ctx.font='bold 13px system-ui';outlined(t('poker.hint'),o.cx,o.cy-2.4*PXM-6+Math.sin(time*4)*1.5,'#ffe27a',3);ctx.restore();}
function pokBtn(id,label,x,y,w,h,o){
  o=o||{};const en=o.en!==false,C=pokD().colors;
  ctx.globalAlpha=en?1:.35;
  ctx.fillStyle=o.fill||'rgba(255,255,255,.12)';ctx.beginPath();ctx.roundRect(x,y,w,h,10);ctx.fill();
  ctx.strokeStyle=o.stroke||'rgba(255,255,255,.35)';ctx.lineWidth=o.key?2:1;ctx.stroke();
  ctx.fillStyle=o.color||C.text;ctx.font=(o.font||'bold 16px system-ui');ctx.textAlign='center';ctx.textBaseline='middle';
  if(o.sub){ctx.fillText(label,x+w/2,y+h/2-8,w-10);ctx.font='12px system-ui';ctx.fillStyle=o.subColor||'rgba(243,240,232,.75)';ctx.fillText(o.sub,x+w/2,y+h/2+11,w-10);}
  else ctx.fillText(label,x+w/2,y+h/2+1,w-10);
  ctx.textBaseline='alphabetic';ctx.globalAlpha=1;
  POK.L.btns.push({id,x,y,w,h,en});}
// стопка фишек с суммой: центр (x,y)
function pokChips(x,y,amt){
  if(amt<=0)return;const C=pokD().colors,col=C.chips,n=Math.min(5,1+Math.floor(Math.log10(amt+1)*1.4));
  for(let i=0;i<n;i++){ctx.fillStyle=col[i%col.length];ctx.beginPath();ctx.ellipse(x-18,y-i*3,9,5,0,0,7);ctx.fill();
    ctx.strokeStyle='rgba(255,255,255,.7)';ctx.lineWidth=1;ctx.stroke();}
  ctx.font='bold 13px system-ui';ctx.textAlign='left';outlined('$'+amt,x-5,y+4,C.gold,3);}
function drawPoker(){if(!POK.on)return;pokDrawMain();if(POK.help)pokDrawHelp();}
function pokDrawMain(){
  const D=pokD(),C=D.colors,coarse=isCoarse();
  ctx.setTransform(DPR,0,0,DPR,0,0);POK.L.btns=[];POK.L.slider=null;
  ctx.fillStyle=C.bg;ctx.fillRect(0,0,VW,VH);
  ctx.textAlign='left';ctx.font='900 18px system-ui';ctx.fillStyle='#e6d9a8';if(VW>=640||POK.phase==='lobby')ctx.fillText('♠ '+t('poker.title'),16,30);
  pokBtn('close','✕',VW-46,8,36,36,{font:'bold 20px system-ui'});pokBtn('help','?',VW-90,8,36,36,{font:'bold 20px system-ui',stroke:'#ffe27a'});
  let hx=VW-98;
  if(POK.phase!=='lobby'){                                                                  // переключатели подсказок: тренер и лесенка комбинаций
    const nar=VW<640;
    for(const[id,ic,lb]of[['ladder','📋',t('poker.btn_combos')],['coach','💡',t('poker.btn_coach')]]){
      const w=nar?40:Math.max(84,(lb.length*8)+30);hx-=w+6;
      pokBtn(id,nar?ic:ic+' '+lb,hx,8,w,36,{font:(nar?'18px':'bold 13px')+' system-ui',stroke:POK[id]?C.gold:null,fill:POK[id]?'rgba(255,226,122,.2)':null});}}
  ctx.textAlign='right';ctx.font='bold 15px system-ui';ctx.fillStyle='#5fe37a';ctx.fillText('$'+money,hx-8,32);
  if(POK.phase==='lobby'){pokLobby();return;}
  const P=POK.players,n=P.length,me=P[0],cx=VW/2,cy=VH*.44,rx=Math.min(VW*.36,420),ry=Math.min(VH*.3,210),
    cw=clamp(Math.min(VW*.07,VH*.1),38,72),ch=cw*PK.H/PK.W,cwA=cw*1.2,chA=cwA*PK.H/PK.W,pw=Math.max(118,cw*2),ph=42;
  // стол: борт, сукно, линия
  ctx.fillStyle=C.rail;ctx.beginPath();ctx.ellipse(cx,cy,rx+30,ry+30,0,0,7);ctx.fill();
  ctx.strokeStyle=C.rail_edge;ctx.lineWidth=4;ctx.stroke();
  ctx.fillStyle=C.felt;ctx.beginPath();ctx.ellipse(cx,cy,rx,ry,0,0,7);ctx.fill();
  ctx.strokeStyle=C.felt_line;ctx.lineWidth=3;ctx.beginPath();ctx.ellipse(cx,cy,rx*.62,ry*.6,0,0,7);ctx.stroke();
  // общие карты и банк
  const bw=cw*.95,bh=bw*PK.H/PK.W,gap=bw*.12,x0=cx-(5*bw+4*gap)/2,
    subj=pokMadeKeys(POK.phase==='result'&&POK.winners.length&&P[POK.winners[0]].show?P[POK.winners[0]]:me);   // чья комбинация подсвечена на общих картах
  for(let i=0;i<5;i++){const x=x0+i*(bw+gap),y=cy-bh/2+4;
    if(POK.board[i]){pkDrawCard(ctx,POK.board[i],x,y,bw);pokMark(x,y,bw,subj,POK.board[i]);}
    else{ctx.strokeStyle='rgba(255,255,255,.14)';ctx.lineWidth=1.5;ctx.beginPath();ctx.roundRect(x,y,bw,bh,7);ctx.stroke();}}
  const pot=pokPot();ctx.textAlign='center';ctx.font='bold 15px system-ui';
  if(POK.res.length){const L=POK.res;ctx.font='bold 16px system-ui';                        // итог раздачи — на месте банка
    L.forEach((str,k)=>{const y=cy-bh/2-8-(L.length-1-k)*26,w=ctx.measureText(str).width+28;ctx.fillStyle='rgba(0,0,0,.78)';ctx.beginPath();ctx.roundRect(cx-w/2,y-18,w,26,9);ctx.fill();
      ctx.fillStyle=POK.winners.includes(0)?'#7dff9a':C.gold;ctx.fillText(str,cx,y);});}
  else outlined(t('poker.pot',{n:pot}),cx,cy-bh/2-8,C.gold,3);
  // места
  const pos=P.map((p,i)=>{const a=Math.PI/2+i*Math.PI*2/n;return{x:cx+Math.cos(a)*rx*.97,y:cy+Math.sin(a)*(ry+8),dx:-Math.cos(a),dy:-Math.sin(a)};});
  P.forEach((p,i)=>{
    const q=pos[i],act=POK.turn===i&&POK.phase==='bet',win=POK.winners.includes(i)&&POK.phase==='result',cwh=p.me?cwA:cw*.85,chh=cwh*PK.H/PK.W;
    ctx.globalAlpha=p.folded?.45:1;
    // карты
    const side=Math.abs(q.dy)<=.7,ox=side?q.x:q.x+q.dx*(pw/2+cwh+4)*Math.abs(q.dx),oy=side?q.y-ph/2+6-chh/2:q.y+q.dy*(ph/2+chh/2+8)*Math.abs(q.dy);
    const faceUp=p.me||p.show;
    for(let k=0;k<2;k++){const x=ox-cwh+k*cwh*.62+(cwh*.2),y=oy-chh/2;
      if(!p.hole[k])continue;
      if(faceUp){pkDrawCard(ctx,p.hole[k],x,y,cwh);pokMark(x,y,cwh,pokMadeKeys(p),p.hole[k]);}else pkDrawBack(ctx,x,y,cwh);}
    // табличка
    const px=q.x-pw/2,py=q.y-ph/2;
    ctx.fillStyle=win?'rgba(95,227,122,.25)':act?'rgba(255,226,122,.2)':'rgba(0,0,0,.55)';ctx.beginPath();ctx.roundRect(px,py,pw,ph,9);ctx.fill();
    ctx.strokeStyle=win?'#5fe37a':act?C.gold:'rgba(255,255,255,.25)';ctx.lineWidth=act||win?2.5:1;ctx.stroke();
    ctx.textAlign='center';ctx.font='bold 13px system-ui';ctx.fillStyle=act?C.gold:C.text;ctx.fillText(pokName(p),q.x,py+17,pw-12);
    ctx.font='bold 13px system-ui';ctx.fillStyle='#5fe37a';ctx.fillText('$'+p.chips,q.x,py+34);
    // кнопка дилера, блайнды, ва-банк
    ctx.font='bold 11px system-ui';
    if(i===POK.btn){ctx.fillStyle='#f3f0e8';ctx.beginPath();ctx.arc(px+pw-6,py+2,9,0,7);ctx.fill();ctx.fillStyle='#111';ctx.fillText('D',px+pw-6,py+6);}
    {const tag=i===POK.sb?'SB':i===POK.bb?'BB':'';if(tag){ctx.textAlign='left';ctx.fillStyle='#e6d9a8';ctx.fillText(tag,px+6,py+ph-5);ctx.textAlign='center';}}
    ctx.globalAlpha=1;
    // ставка перед местом
    if(p.bet>0){const vert=Math.abs(q.dy)>.7,bx=vert?q.x+pw/2+46:q.x-12,by=vert?q.y+q.dy*10:py+ph+14;pokChips(bx,by,p.bet);}
    // реплика над табличкой
    if(p.sayT>0){ctx.globalAlpha=Math.min(1,p.sayT*2);ctx.font='bold 14px system-ui';const tw=ctx.measureText(p.say).width+20,sx=q.x,sy=side?py-chh-2:py-(q.dy<0?-ph-12:10);
      ctx.fillStyle='rgba(0,0,0,.75)';ctx.beginPath();ctx.roundRect(sx-tw/2,sy-18,tw,24,8);ctx.fill();ctx.fillStyle=C.gold;ctx.textAlign='center';ctx.fillText(p.say,sx,sy-1);ctx.globalAlpha=1;}
    if(p.me&&POK.board.length&&!p.folded&&!POK.coach){ctx.font='bold 13px system-ui';ctx.fillStyle='#cfe9d8';ctx.textAlign='right';ctx.fillText(pokCatName(pokBest(p.hole.concat(POK.board))),px-10,q.y+5);}
  });
  if(POK.ladder)pokLadder();
  // нижняя панель: кнопки
  const bh2=coarse?54:46,by2=VH-bh2-14,mine=POK.phase==='bet'&&POK.turn===0;
  if(POK.phase==='over'){
    ctx.textAlign='center';ctx.font='900 24px system-ui';outlined(t('poker.over'),cx,by2-20,'#ff9a8a',5);
    pokBtn('lobby',t('poker.to_lobby'),cx-90,by2,180,bh2,{key:true,stroke:C.gold});return;}
  if(POK.phase==='result'){pokBtn('next',t('poker.next'),cx-90,by2,180,bh2,{key:true,stroke:C.gold,fill:'rgba(255,226,122,.18)'});
    pokHelp(by2);return;}
  const toCall=Math.min(POK.cur-me.bet,me.chips),can=mine&&pokCanRaise(me),bw2=Math.min(170,(VW-60)/3);
  const totalW=bw2*3+24,bx0=cx-totalW/2;
  if(can){                                                                                  // ползунок суммы и быстрые кнопки
    const sw=Math.min(380,VW-40),sx=cx-sw/2-60,sy=by2-34,lo=pokMinTo(me),hi=pokMaxTo(me),f=hi>lo?(POK.raiseTo-lo)/(hi-lo):1;
    POK.L.slider={x:sx,y:sy,w:sw,h:8};
    ctx.fillStyle='rgba(255,255,255,.18)';ctx.beginPath();ctx.roundRect(sx,sy,sw,8,4);ctx.fill();
    ctx.fillStyle=C.gold;ctx.beginPath();ctx.roundRect(sx,sy,sw*f,8,4);ctx.fill();
    ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(sx+sw*f,sy+4,coarse?13:9,0,7);ctx.fill();
    const qw=coarse?56:48,qh=30;let qx=sx+sw+16;
    for(const[id,lb]of[['min',t('poker.min')],['half','½'],['pot',t('poker.potb')],['max',t('poker.max')]]){pokBtn(id,lb,qx,sy-11,qw,qh,{font:'bold 12px system-ui'});qx+=qw+6;}}
  pokBtn('fold',t('poker.fold'),bx0,by2,bw2,bh2,{en:mine,sub:'F',fill:'rgba(217,74,58,.25)',stroke:'#d94a3a'});
  pokBtn('call',toCall>0?t('poker.call',{n:toCall}):t('poker.check'),bx0+bw2+12,by2,bw2,bh2,{en:mine,sub:'C / '+t('poker.space'),fill:'rgba(95,227,122,.2)',stroke:'#5fe37a'});
  pokBtn('raise',can?(POK.raiseTo>=pokMaxTo(me)?t('poker.allin'):t('poker.raise',{n:POK.raiseTo})):t('poker.raise_na'),bx0+(bw2+12)*2,by2,bw2,bh2,{en:can,sub:'R · ↑ ↓',fill:'rgba(255,226,122,.18)',stroke:C.gold});
  if(!me.folded&&(POK.phase==='bet'||POK.phase==='street'))pokCoach(toCall,mine);
  if(!mine&&POK.phase!=='street'&&POK.turn>0){ctx.textAlign='center';ctx.font='13px system-ui';ctx.fillStyle='rgba(243,240,232,.75)';ctx.fillText(t('poker.thinks',{who:pokName(P[POK.turn])}),cx,by2-10);}
  pokHelp(by2);}
function pokHelp(by){const g=mafiaPokerGoal();if(g){ctx.textAlign='center';ctx.font='bold 13px system-ui';ctx.fillStyle=pokD().colors.gold;ctx.fillText(t('poker.mission_goal',{n:g}),VW/2,VH-20);}
  ctx.textAlign='center';ctx.font='12px system-ui';ctx.fillStyle='rgba(243,240,232,.5)';ctx.fillText(t('poker.help',{s:POK.stake.small,b:POK.stake.big}),VW/2,VH-3);}
function pokLobby(){
  const D=pokD(),C=D.colors,cx=VW/2,w=Math.min(560,VW-30),rowH=isCoarse()?78:70,top=Math.max(70,VH/2-(D.stakes.length*(rowH+10)+90)/2);
  ctx.textAlign='center';ctx.font='900 26px system-ui';ctx.fillStyle='#e6d9a8';ctx.fillText(t('poker.lobby'),cx,top+8);
  ctx.font='14px system-ui';ctx.fillStyle='rgba(243,240,232,.7)';ctx.fillText(t('poker.lobby_help'),cx,top+34,w);
  D.stakes.forEach((S,i)=>{
    const y=top+56+i*(rowH+10),ok=money>=S.buyin;
    pokBtn('stake:'+i,t('poker.'+'stake_'+S.id),cx-w/2,y,w,rowH,{en:ok,fill:'rgba(29,90,58,.55)',stroke:ok?C.gold:'rgba(255,255,255,.3)',font:'bold 19px system-ui',
      sub:t('poker.blinds',{s:S.small,b:S.big})+' · '+(ok?t('poker.buyin',{n:S.buyin}):t('poker.need',{n:S.buyin}))});});
  const hy=top+56+D.stakes.length*(rowH+10);pokBtn('help','? '+t('poker.help_btn'),cx-90,hy,180,44,{stroke:C.gold});
  ctx.textAlign='left';}

// ---------- подсказки по ходу партии ----------
// «Тренер» (слева сверху): ваша комбинация, что её усилит, шанс выиграть и совет по ставке (сравнение шанса с ценой уравнивания).
// «Лесенка» (справа): все комбинации от сильной к слабой, ваша подсвечена. На столе подсвечены карты, из которых собрана комбинация.
const pokKey=c=>c.rank+c.suit;
// лучшая комбинация из 5–7 карт и карты, которые её составляют (кикеры не в счёт)
function pokMade(cs){
  let best=-1,bp=null;const pick=[];
  (function rec(i){
    if(pick.length===5){const s=pokEval5(pick);if(s>best){best=s;bp=pick.slice();}return;}
    if(cs.length-i<5-pick.length)return;
    pick.push(cs[i]);rec(i+1);pick.pop();rec(i+1);})(0);
  const cat=pokCat(best),cnt={};for(const c of bp)cnt[pokV(c)]=(cnt[pokV(c)]||0)+1;
  const keep=cat===0?[bp.reduce((a,c)=>pokV(c)>pokV(a)?c:a)]:[1,2,3,7].includes(cat)?bp.filter(c=>cnt[pokV(c)]>1):bp;
  return{cat,keys:new Set(keep.map(pokKey))};}
// комбинация игрока на столе (после флопа); у сбросившего и до флопа — нет
function pokMadeKeys(p){
  if(!p||p.folded||p.hole.length<2||POK.board.length<3)return null;
  const all=p.hole.concat(POK.board),k=all.map(pokKey).join();
  if(!POK.mk[k]){if(POK.mkn>300){POK.mk={};POK.mkn=0;}POK.mk[k]=pokMade(all);POK.mkn++;}
  return POK.mk[k];}
// карта в комбинации — золотая рамка, не в комбинации — затемнение
function pokMark(x,y,w,mk,card){
  if(!mk)return;ctx.beginPath();ctx.roundRect(x,y,w,w*PK.H/PK.W,w*.08);
  if(mk.keys.has(pokKey(card))){ctx.strokeStyle='#ffe27a';ctx.lineWidth=3;ctx.stroke();}else{ctx.fillStyle='rgba(0,0,0,.42)';ctx.fill();}}
// шанс выиграть: розыгрыш недостающих карт (соперники — случайные руки), результат запоминается на улицу
function pokEquity(me){
  const opp=POK.players.filter(p=>p!==me&&!p.folded).length;if(!opp)return 1;
  const B=POK.board,key=me.hole.concat(B).map(pokKey).join()+'|'+opp;
  if(POK.eqKey===key)return POK.eq;
  const used=new Set(me.hole.concat(B).map(pokKey)),rest=pkDeck(false).filter(c=>!used.has(pokKey(c))),need=2*opp+5-B.length,N=160;let win=0;
  for(let s=0;s<N;s++){
    for(let i=0;i<need;i++){const j=i+Math.floor(Math.random()*(rest.length-i)),x=rest[i];rest[i]=rest[j];rest[j]=x;}
    const bd=B.concat(rest.slice(2*opp,need)),mine=pokBest(me.hole.concat(bd));let top=-1;
    for(let o=0;o<opp;o++)top=Math.max(top,pokBest([rest[2*o],rest[2*o+1]].concat(bd)));
    win+=mine>top?1:mine===top?.5:0;}
  POK.eqKey=key;POK.eq=win/N;return POK.eq;}
// какие комбинации даст следующая карта: [[категория, сколько карт в колоде], …], сильные первыми (на флопе и тёрне)
function pokOuts(me){
  const B=POK.board;if(me.folded||B.length<3||B.length>4)return[];
  const all=me.hole.concat(B),key=all.map(pokKey).join();
  if(POK.outKey===key)return POK.outs;
  const cat=pokCat(pokBest(all)),used=new Set(all.map(pokKey)),by={};
  for(const c of pkDeck(false)){if(used.has(pokKey(c)))continue;const nc=pokCat(pokBest(all.concat([c])));if(nc>cat)by[nc]=(by[nc]||0)+1;}
  POK.outKey=key;POK.outs=Object.entries(by).map(([c,n])=>[+c,n]).sort((a,b)=>b[0]-a[0]);return POK.outs;}
function pokCoach(toCall,mine){
  const me=POK.players[0];if(!POK.coach||me.hole.length<2)return;
  const B=POK.board,rows=[],pot=pokPot(),eq=pokEquity(me),pc=Math.round(eq*100);
  if(B.length<3){const s=pokStrength(me),q=s>=.5?'strong':s>=.3?'ok':'weak';
    rows.push([t('poker.coach_pre',{q:t('poker.'+'pre_'+q)}),q==='strong'?'#7dff9a':q==='ok'?'#ffe27a':'#ff9a8a']);}
  else rows.push([t('poker.coach_hand',{n:pokCatName(pokBest(me.hole.concat(B)))}),'#cfe9d8']);
  const outs=pokOuts(me).slice(0,2);
  if(outs.length)rows.push([t('poker.coach_outs',{l:outs.map(([c,n])=>t('poker.'+'h'+c)+' ×'+n).join(', ')}),'#cfe9d8']);
  rows.push([t('poker.coach_eq',{n:pc}),'#fff','bar']);
  if(mine){
    const po=toCall/(pot+toCall),k=toCall<=0?(eq>=.62?['bet','#7dff9a']:['free','#ffe27a']):eq>=.72?['raise','#7dff9a']:eq>=po+.03?['call_good','#7dff9a']:['call_bad','#ff9a8a'];
    rows.push([t('poker.'+'adv_'+k[0],{c:toCall,p:pot,po:Math.round(po*100),eq:pc}),k[1]]);}
  if(VH>=460){if(B.length>=3)rows.push([t('poker.coach_made'),'rgba(243,240,232,.6)','small']);rows.push([t('poker.coach_note'),'rgba(243,240,232,.45)','small']);}
  const w=Math.min(290,VW*.36),X=12,Y=52;ctx.textAlign='left';
  const lay=rows.map(r=>{const sm=r[2]==='small';ctx.font=(sm?'11px':'bold 13px')+' system-ui';return{r,sm,ls:pokWrap(r[0],w-22),lh:sm?14:17};});
  const h=lay.reduce((s,o)=>s+o.ls.length*o.lh+(o.r[2]==='bar'?10:0)+3,12);
  ctx.fillStyle='rgba(0,0,0,.66)';ctx.beginPath();ctx.roundRect(X,Y,w,h,9);ctx.fill();ctx.strokeStyle='rgba(255,226,122,.5)';ctx.lineWidth=1;ctx.stroke();
  let y=Y+6;
  for(const o of lay){ctx.font=(o.sm?'11px':'bold 13px')+' system-ui';ctx.fillStyle=o.r[1];
    for(const l of o.ls){ctx.fillText(l,X+11,y+o.lh-4);y+=o.lh;}
    if(o.r[2]==='bar'){ctx.fillStyle='rgba(255,255,255,.15)';ctx.beginPath();ctx.roundRect(X+11,y,w-22,6,3);ctx.fill();
      ctx.fillStyle=eq<.3?'#d94a3a':eq<.5?'#ffe27a':'#5fe37a';ctx.beginPath();ctx.roundRect(X+11,y,(w-22)*eq,6,3);ctx.fill();y+=10;}
    y+=3;}}
// лесенка комбинаций: сильные сверху; ваша подсвечена, справа — сколько карт в колоде её дадут
function pokLadder(){
  const me=POK.players[0],C=pokD().colors,mk=pokMadeKeys(me),SUIT={S:'♠',H:'♥',D:'♦',C:'♣'};
  const cur=me.folded?-1:mk?mk.cat:me.hole.length===2&&pokV(me.hole[0])===pokV(me.hole[1])?1:0;
  const ou={};for(const[c,n]of pokOuts(me))ou[c]=n;
  const w=Math.min(300,VW*.44),x=VW-w-12,y0=52,hh=26,rh=clamp(Math.floor((VH-y0-66-hh)/9),20,36),ex=rh>=30,h=hh+9*rh+8;
  ctx.fillStyle='rgba(8,16,12,.93)';ctx.beginPath();ctx.roundRect(x,y0,w,h,10);ctx.fill();ctx.strokeStyle='rgba(255,226,122,.5)';ctx.lineWidth=1;ctx.stroke();
  ctx.textAlign='left';ctx.font='bold 12px system-ui';ctx.fillStyle='#e6d9a8';ctx.fillText(t('poker.ladder_title'),x+10,y0+17,w-20);
  for(let i=0;i<9;i++){
    const cat=8-i,ry=y0+hh+i*rh,on=cat===cur;
    if(on){ctx.fillStyle='rgba(255,226,122,.22)';ctx.beginPath();ctx.roundRect(x+4,ry,w-8,rh-2,6);ctx.fill();ctx.strokeStyle=C.gold;ctx.lineWidth=1.5;ctx.stroke();}
    ctx.textAlign='left';ctx.font=(on?'900 ':'bold ')+'13px system-ui';ctx.fillStyle=on?'#ffe27a':'#e9efe9';ctx.fillText(t('poker.'+'h'+cat),x+12,ry+(ex?15:rh-7));
    ctx.textAlign='right';ctx.font='bold 12px system-ui';
    if(on){ctx.fillStyle='#ffe27a';ctx.fillText('◄ '+t('poker.ladder_you'),x+w-12,ry+(ex?15:rh-7));}
    else if(ou[cat]){ctx.fillStyle='#7dff9a';ctx.fillText('+'+ou[cat],x+w-12,ry+(ex?15:rh-7));}
    if(ex){ctx.textAlign='left';ctx.font='11px system-ui';let ox=x+12;
      for(const[r,s]of POK_EX[i]){const str=r+SUIT[s];ctx.fillStyle=s==='H'||s==='D'?'#ff8a7a':'#cfd6cf';ctx.fillText(str,ox,ry+28);ox+=ctx.measureText(str).width+8;}}}
  ctx.textAlign='left';}
// перенос строк по ширине (шрифт уже задан)
function pokWrap(str,w){
  const out=[];for(const para of String(str).split('\n')){let line='';
    for(const word of para.split(' ')){const test=line?line+' '+word:word;if(line&&ctx.measureText(test).width>w){out.push(line);line=word;}else line=test;}
    out.push(line);}
  return out;}
// пример каждой комбинации: от стрит-флеша к старшей карте
const POK_EX=[
  [[9,'H'],[8,'H'],[7,'H'],[6,'H'],[5,'H']],[[9,'S'],[9,'H'],[9,'D'],[9,'C'],['K','S']],[['K','S'],['K','H'],['K','D'],[4,'C'],[4,'S']],
  [['A','D'],['J','D'],[8,'D'],[6,'D'],[3,'D']],[[5,'S'],[6,'H'],[7,'D'],[8,'C'],[9,'S']],[['Q','S'],['Q','H'],['Q','D'],[7,'C'],[3,'S']],
  [['J','S'],['J','H'],[4,'D'],[4,'C'],['A','S']],[[10,'S'],[10,'H'],['A','D'],[8,'C'],[3,'S']],[['A','S'],['J','H'],[8,'D'],[5,'C'],[2,'S']]];
// окно правил поверх стола: две вкладки — «Правила» и «Комбинации», прокрутка колесом, стрелками и пальцем
function pokDrawHelp(){
  const C=pokD().colors,coarse=isCoarse();POK.L.btns=[];
  ctx.fillStyle='rgba(0,0,0,.9)';ctx.fillRect(0,0,VW,VH);
  const w=Math.min(VW-20,780),x=(VW-w)/2,top=14,h=VH-top-12;
  ctx.fillStyle='rgba(18,38,28,.99)';ctx.beginPath();ctx.roundRect(x,top,w,h,14);ctx.fill();ctx.strokeStyle=C.gold;ctx.lineWidth=1.5;ctx.stroke();
  ctx.textAlign='left';ctx.font='900 17px system-ui';ctx.fillStyle='#e6d9a8';ctx.fillText(t('poker.help_title'),x+16,top+30,w-300);
  const tw=Math.min(112,(w-240)/2),ty=top+10;
  pokBtn('tab0',t('poker.help_tab0'),x+w-46-6-tw*2-8,ty,tw,34,{font:'bold 14px system-ui',stroke:POK.hpage===0?C.gold:null,fill:POK.hpage===0?'rgba(255,226,122,.2)':null});
  pokBtn('tab1',t('poker.help_tab1'),x+w-46-6-tw,ty,tw,34,{font:'bold 14px system-ui',stroke:POK.hpage===1?C.gold:null,fill:POK.hpage===1?'rgba(255,226,122,.2)':null});
  pokBtn('help','✕',x+w-46,ty-1,36,36,{font:'bold 20px system-ui'});
  const vy=top+56,vh=h-56-10,iw=w-40;
  ctx.save();ctx.beginPath();ctx.rect(x,vy,w,vh);ctx.clip();ctx.textAlign='left';
  POK.hs=clamp(POK.hs,0,Math.max(0,POK.hmax-vh));
  let y=vy+8-POK.hs;const X=x+20,head=s=>{ctx.font='bold 15px system-ui';ctx.fillStyle=C.gold;ctx.fillText(s,X,y+14);y+=26;},
    para=s=>{ctx.font='14px system-ui';ctx.fillStyle=C.text;for(const l of pokWrap(s,iw)){ctx.fillText(l,X,y+14);y+=19;}y+=5;};
  if(POK.hpage===0){
    head(t('poker.help_goal_h'));para(t('poker.help_goal'));
    head(t('poker.help_flow_h'));for(let i=1;i<=6;i++)para(t('poker.'+'help_s'+i));
    head(t('poker.help_act_h'));for(const a of['fold','check','call','raise','allin'])para(t('poker.'+'help_a_'+a));
    head(t('poker.help_tip_h'));para(t('poker.help_tip'));}
  else{
    ctx.font='14px system-ui';ctx.fillStyle='rgba(243,240,232,.8)';for(const l of pokWrap(t('poker.combo_head'),iw)){ctx.fillText(l,X,y+14);y+=19;}y+=8;
    const cw=coarse?32:36,ch=cw*PK.H/PK.W,gap=5,cardsW=5*cw+4*gap;
    for(let k=8;k>=0;k--){
      POK_EX[8-k].forEach((c,i)=>pkDrawCard(ctx,{rank:c[0],suit:c[1]},X+i*(cw+gap),y,cw));
      const tx=X+cardsW+18,tw2=iw-cardsW-18;ctx.textAlign='left';ctx.font='bold 15px system-ui';ctx.fillStyle=C.gold;ctx.fillText((9-k)+'. '+t('poker.'+'h'+k),tx,y+20,tw2);
      ctx.font='13px system-ui';ctx.fillStyle=C.text;pokWrap(t('poker.'+'c'+k),tw2).forEach((l,i)=>ctx.fillText(l,tx,y+40+i*16));
      y+=ch+12;}}
  POK.hmax=y+POK.hs-vy+8;ctx.restore();
  if(POK.hmax>vh){ctx.fillStyle='rgba(255,255,255,.25)';const bh=Math.max(30,vh*vh/POK.hmax);ctx.beginPath();ctx.roundRect(x+w-7,vy+(vh-bh)*POK.hs/(POK.hmax-vh),4,bh,2);ctx.fill();}
  ctx.textAlign='left';}
