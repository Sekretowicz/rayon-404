// «Район 404» — бойцовский клуб «Нокдаун»: договорные бои по вечерам, ставки на кассе, бойцы на ринге.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ДОГОВОРНЫЕ БОИ ----------
// Каждый вечер (игровые часы, `data/fights.json › schedule`: с 19:00) в клубе идёт карточка из нескольких поединков (`fightsStart`, ход — `fightsTick` из update.js).
// Поединок — цепочка фаз `FGT.phase`: `bet` — окно ставок (на кассе видна пара, рекорды и коэффициенты; бойцов на ринге ещё нет) → `live` — касса закрыта,
// бойцы выходят на ринг и бьются (`fgBoutStep`) → `result` — итог, расчёт билетов → `gap` — пауза → следующий бой (или `idle` — вечер окончен).
// Время фаз — реальные секунды (`timing`): игровой час идёт минуту. Выигрышные билеты забирают на кассе в любой момент, хоть на следующий вечер.
// Ринг — объект карты `fc_ring` (твёрдый: игрок на помост не взойдёт), красный и синий угол — в его осях. Бойцы — не люди из `peds`, а свои актёры:
// у каждого скрытые параметры (сила, скорость, стойкость, выносливость, мастерство, напор — `fighters[].stats`), по ним идёт бой (`combat`).
// Игрок видит только рекорд (по нему касса считает коэффициент — `fgOdds`) и сам бой; как кто бьёт, подскажет распорядитель (`fgHints`, диалог `fc_host`).
// Боевая модель отделена от мира: `fgBoutNew` / `fgBoutStep` ничего не рисуют и не знают про ринг на карте, поэтому `fgSimulate` гоняет те же бои
// без экрана (совет распорядителя «на кого ставить» — это пара десятков таких боёв). События боя (`bt.ev`) разбирает `fgEvents`: гонг, удар, нокдаун.
// Кассир и распорядитель — собеседники диалогов (`data/dialogs.json › fc_cashier`, `fc_host`), живые данные в реплики кладёт `dialogVars`,
// условия и действия — `dialogCondDef('fc', …)`, `fc_bet`, `fc_claim`, `fc_tip`. Билеты и рекорды бойцов — localStorage `r404fights` (идёт в сохранение, `save.js`).
// Метка клуба на картах — `fightPin()` (значок 🥊). Показать вечер прямо сейчас — `fightsNow()` в консоли.
const FGT={phase:'idle',t:0,no:0,eve:false,done:false,bout:0,fa:null,fb:null,oa:1,ob:1,bt:null,res:null,msg:'',tip:'',banner:'',bannerT:0,ring:null,ringN:-1,pin:undefined,club:undefined};
let FGS={rec:{},tk:[],seq:0};                       // рекорды [победы, поражения, нокаутом], билеты, счётчик боёв
try{Object.assign(FGS,JSON.parse(localStorage.getItem('r404fights')||'{}'));}catch(_){}
for(const q of FGS.tk)if(q.res==null){q.res='void';q.pay=q.amt;}   // игру закрыли посреди боя — ставка возвращается (забрать на кассе)
const fgSave=()=>{try{localStorage.setItem('r404fights',JSON.stringify(FGS));}catch(_){}};
const fgD=()=>DATA.fights,fgC=()=>DATA.fights.combat;
const fgDef=id=>fgD().fighters.find(f=>f.id===id);
const fgName=id=>t(fgDef(id).name);
const fgRec=id=>FGS.rec[id]||fgDef(id).record.slice();
const fgRecStr=id=>{const r=fgRec(id);return r[0]+'–'+r[1];};
// ---------- коэффициенты ----------
// форма по рекорду (с поправкой Лапласа, чтобы новичок не был «0 из 0»), вероятность — из форм в степени, коэффициент — с долей букмекера
const fgForm=id=>{const r=fgRec(id);return (r[0]+1)/(r[0]+r[1]+2);};
function fgOdds(ia,ib){
  const B=fgD().bets,fa=Math.pow(fgForm(ia),B.form_power),fb=Math.pow(fgForm(ib),B.form_power),pa=fa/(fa+fb);
  const q=p=>clamp(Math.round((1/p)*(1-B.margin)/B.odds_step)*B.odds_step,B.min_odds,B.max_odds);
  return[q(pa),q(1-pa)];}
const fgOddsStr=o=>o.toFixed(2);
// как кто бьёт: до двух самых ярких черт из параметров (крайние значения), строкой
function fgHints(id){
  const C=fgC(),s=fgDef(id).stats,L=[];
  for(const k in s){if(s[k]>=C.hint_hi)L.push({k:`hint_${k}_hi`,w:s[k]-C.hint_hi+1});else if(s[k]<=C.hint_lo)L.push({k:`hint_${k}_lo`,w:C.hint_lo-s[k]+1});}
  L.sort((x,y)=>y.w-x.w);
  return L.length?L.slice(0,2).map(x=>t('fight.'+x.k)).join(', '):t('fight.hint_none');}
// ---------- боевая модель ----------
// боец: stats из data, hp = hp_base + hp_per_chin·стойкость, st — запас сил 0…1, cd — пауза до следующего удара, kd — нокдаунов, dmg — нанесено урона
function fgFighter(def,side){
  const C=fgC(),s=def.stats,hp=C.hp_base+C.hp_per_chin*s.chin;
  return{id:def.id,def,s,side,lx:0,ly:0,la:0,hp,max:hp,st:1,cd:.3+R()*.6,punch:0,hand:0,stun:0,guard:0,kd:0,dmg:0,hits:0,lie:false,ph:R()*6.28,
    // поля для drawPed (render/world.js)
    x:0,y:0,a:0,step:0,fight:1,gest:0,brave:0,dead:false,aim:false,flash:0};}
// bt — состояние боя; ph: walk (выход на ринг) → round → [count (счёт над упавшим)] → rest → round … → end; win — победитель, how — dec / ko / tko
function fgBoutNew(ia,ib,quick){
  const D=fgD(),Rg=D.ring,px=PXM,bt={A:fgFighter(fgDef(ia),0),B:fgFighter(fgDef(ib),1),ph:quick?'round':'walk',pt:0,round:1,rt:0,clock:0,win:null,how:null,down:null,ev:[]};
  const half=Rg.half_m*px;bt.half=half;
  bt.A.lx=-Rg.enter_m*px;bt.B.lx=Rg.enter_m*px;
  bt.cA=[Rg.red[0]*px,Rg.red[1]*px];bt.cB=[Rg.blue[0]*px,Rg.blue[1]*px];
  if(quick){bt.A.lx=bt.cA[0];bt.A.ly=bt.cA[1];bt.B.lx=bt.cB[0];bt.B.ly=bt.cB[1];}
  bt.A.la=0;bt.B.la=PI;return bt;}
function fgWalk(f,c,dt,sp){const dx=c[0]-f.lx,dy=c[1]-f.ly,d=Math.hypot(dx,dy);
  if(d>1){const m=Math.min(d,sp*dt);f.lx+=dx/d*m;f.ly+=dy/d*m;f.la=Math.atan2(dy,dx);f.step+=dt*8;}}
function fgThrow(bt,f,o){
  const C=fgC(),s=f.s,so=o.s,fac=C.stam_floor+(1-C.stam_floor)*f.st;
  f.cd=C.punch_gap_s/(.6+s.speed*C.punch_gain)*(1+(1-fac)*.8)*(1.15-s.aggr*.03)*(1-C.gap_jitter/2+R()*C.gap_jitter);
  f.punch=C.punch_s;f.hand^=1;f.st=Math.max(0,f.st-C.stam_cost);
  const hit=clamp(C.hit_base+(s.skill-so.skill)*C.hit_per_skill+(o.stun>0?.25:0)-(o.guard>0?.1:0),C.hit_min,C.hit_max);
  if(R()>=hit){o.guard=.3;bt.ev.push({t:'miss',f,o});return;}
  const block=o.stun<=0&&R()<C.block_base+so.skill*C.block_per_skill;
  let dmg=C.dmg_base*(.5+s.power*C.dmg_per_power)*(.55+.45*fac)*(1-C.dmg_jitter+2*C.dmg_jitter*R());
  const crit=R()<s.power*C.crit_per_power;if(crit)dmg*=C.crit_mult;if(block)dmg*=C.block_mult;
  o.hp-=dmg;f.dmg+=dmg;f.hits++;o.lx+=Math.cos(f.la)*C.knock_back_px;o.ly+=Math.sin(f.la)*C.knock_back_px;
  if(!block&&dmg>C.stun_frac*o.max)o.stun=C.stun_s;
  bt.ev.push({t:'hit',f,o,dmg,block,crit});
  if(o.hp<=0&&bt.ph==='round')fgKnockdown(bt,o);}
function fgKnockdown(bt,o){
  o.kd++;o.hp=0;o.lie=true;o.punch=0;bt.down=o;bt.ph='count';bt.pt=0;bt.ev.push({t:'kd',f:o});
  if(o.kd>fgC().max_kd)fgEnd(bt,o===bt.A?bt.B:bt.A,'tko');}
function fgEnd(bt,w,how){bt.win=w;bt.how=how;bt.ph='end';bt.pt=0;bt.ev.push({t:'end',f:w,how});}
// шаг одного бойца: повернуться к сопернику, сблизиться или отойти (по напору и усталости), ударить, если достаёт
function fgFighterStep(bt,f,o,dt){
  const C=fgC(),s=f.s;
  f.cd-=dt;f.punch=Math.max(0,f.punch-dt);f.stun=Math.max(0,f.stun-dt);f.guard=Math.max(0,f.guard-dt);
  if(f.punch<=0)f.st=Math.min(1,f.st+dt*(C.stam_regen_s+s.stamina*C.stam_regen_per_stamina));
  const dx=o.lx-f.lx,dy=o.ly-f.ly,d=Math.hypot(dx,dy)||1,ta=Math.atan2(dy,dx);
  f.la+=clamp(angDiff(ta,f.la),-dt*C.turn_rate,dt*C.turn_rate);
  if(f.stun>0)return;
  const fac=C.stam_floor+(1-C.stam_floor)*f.st,sp=C.speed_px_s*(1+(s.speed-5)*C.speed_gain)*(.6+.4*fac),tired=f.st<C.tired_below,want=C.reach_px*.85;
  let mv=0;
  if(tired&&s.aggr<8)mv=d<C.reach_px*1.8?-.7:0;                       // выдохся — пятится и переводит дух
  else if(d>want)mv=1;
  else if(d<C.body_px)mv=-.6;
  else if(s.aggr<5&&f.cd>.45)mv=-.4;                                  // осторожный: между ударами не стоит вплотную
  const side=Math.sin(bt.clock*1.3+f.ph)*(.9-s.aggr*.05)*(.3+s.skill/12);   // кружит вокруг соперника
  f.lx+=(Math.cos(f.la)*mv+Math.cos(f.la+PI/2)*side*.6)*sp*dt;f.ly+=(Math.sin(f.la)*mv+Math.sin(f.la+PI/2)*side*.6)*sp*dt;
  if(Math.abs(mv)>.1||Math.abs(side)>.2)f.step+=dt*8;
  if(d<=C.reach_px&&f.cd<=0&&f.st>.04&&!f.lie)fgThrow(bt,f,o);}
function fgClampRing(bt){
  const h=bt.half-6,C=fgC();
  for(const f of[bt.A,bt.B]){f.lx=clamp(f.lx,-h,h);f.ly=clamp(f.ly,-h,h);}
  const dx=bt.B.lx-bt.A.lx,dy=bt.B.ly-bt.A.ly,d=Math.hypot(dx,dy)||1;
  if(d<C.body_px){const k=(C.body_px-d)/2/d;bt.A.lx-=dx*k;bt.A.ly-=dy*k;bt.B.lx+=dx*k;bt.B.ly+=dy*k;}}
function fgDecide(bt){
  const C=fgC(),sc=f=>f.dmg+C.kd_points*(f===bt.A?bt.B:bt.A).kd;
  let w=sc(bt.A)>sc(bt.B)?bt.A:sc(bt.B)>sc(bt.A)?bt.B:bt.A.hits!==bt.B.hits?(bt.A.hits>bt.B.hits?bt.A:bt.B):(R()<.5?bt.A:bt.B);
  fgEnd(bt,w,'dec');}
function fgBoutStep(bt,dt){
  const D=fgD(),T=D.timing,C=fgC();bt.clock+=dt;bt.pt+=dt;
  const[A,B]=[bt.A,bt.B];
  if(bt.ph==='walk'){
    fgWalk(A,bt.cA,dt,C.speed_px_s*.7);fgWalk(B,bt.cB,dt,C.speed_px_s*.7);
    if(bt.pt>=T.walk_s){bt.ph='round';bt.rt=0;bt.ev.push({t:'bell',n:1});}}
  else if(bt.ph==='round'){
    bt.rt+=dt;
    fgFighterStep(bt,A,B,dt);if(bt.ph==='round')fgFighterStep(bt,B,A,dt);
    fgClampRing(bt);
    if(bt.ph==='round'&&bt.rt>=T.round_s){
      if(bt.round>=T.rounds){bt.ev.push({t:'bell',n:3});fgDecide(bt);}
      else{bt.ph='rest';bt.pt=0;bt.ev.push({t:'bell',n:2});}}}
  else if(bt.ph==='count'){
    const o=bt.down,w=o===A?B:A;
    fgWalk(w,w===A?bt.cA:bt.cB,dt,C.speed_px_s*.8);
    if(bt.pt>=T.count_s){
      const ch=clamp(C.rise_base+(o.s.chin-5)*C.rise_per_chin-(o.kd-1)*C.rise_kd_pen+o.st*.1,.1,.97);
      if(R()<ch){o.lie=false;o.hp=o.max*C.revive;o.stun=.7;bt.ph='round';bt.down=null;bt.ev.push({t:'rise',f:o});}
      else fgEnd(bt,w,'ko');}}
  else if(bt.ph==='rest'){
    fgWalk(A,bt.cA,dt,C.speed_px_s);fgWalk(B,bt.cB,dt,C.speed_px_s);
    if(bt.pt>=T.rest_s){
      for(const f of[A,B]){f.hp=Math.min(f.max,f.hp+f.max*C.rest_heal);f.st=Math.min(1,f.st+C.rest_stam);f.stun=0;f.cd=.4+R()*.5;}
      bt.round++;bt.rt=0;bt.ph='round';bt.ev.push({t:'bell',n:1});}}}
// бой без экрана: победитель-боец; для совета распорядителя
function fgSimulate(ia,ib){const bt=fgBoutNew(ia,ib,true);let g=0;while(bt.ph!=='end'&&g++<40000)fgBoutStep(bt,.1);return bt;}
// ---------- билеты и расчёт ----------
const fgTicket=()=>FGS.tk.find(q=>q.res==null&&q.b===FGT.bout)||null;
const fgOwed=()=>FGS.tk.filter(q=>q.res==='won'||q.res==='void').reduce((n,q)=>n+q.pay,0);
function fgBet(side,chip){
  const B=fgD().bets,amt=B.chips[chip];
  if(FGT.phase!=='bet'){FGT.msg='late';return;}
  if(fgTicket()){FGT.msg='dup';return;}
  if(!amt||money<amt){FGT.msg='poor';return;}
  money-=amt;addFloat(player.x,player.y-14,'−$'+amt,'#ffb0a0',20,1.6);
  FGS.tk.push({b:FGT.bout,side,who:side==='a'?FGT.fa:FGT.fb,amt,odds:side==='a'?FGT.oa:FGT.ob,res:null,pay:0});
  FGS.tk=FGS.tk.slice(-B.keep_tickets);fgSave();FGT.msg='ok';saveAuto('bet');}
function fgClaim(){
  const n=fgOwed();if(!n){FGT.msg='none';return;}
  money+=n;FGS.tk=FGS.tk.filter(q=>q.res==null);fgSave();FGT.msg='paid';FGT.paid=n;
  addFloat(player.x,player.y-14,'+$'+n,'#6dff8a',20,1.6);toast(t('fight.claimed',{n}),'#6dff8a',2.6);saveAuto('bet');}
// совет распорядителя: прогнать бой несколько раз и назвать победителя; с вероятностью tip_accuracy он говорит то, что вышло
function fgTip(){
  const B=fgD().bets;if(!FGT.fa||money<B.tip_price)return;
  money-=B.tip_price;addFloat(player.x,player.y-14,'−$'+B.tip_price,'#ffb0a0',20,1.6);
  let wa=0;const N=15;for(let i=0;i<N;i++)if(fgSimulate(FGT.fa,FGT.fb).win.id===FGT.fa)wa++;
  const truth=wa*2>=N?FGT.fa:FGT.fb;
  FGT.tip=R()<B.tip_accuracy?truth:(truth===FGT.fa?FGT.fb:FGT.fa);saveAuto('bet');}
// после боя: рекорды, билеты (выиграл / проиграл), сообщение игроку
function fgSettle(bt){
  const w=bt.win,l=w===bt.A?bt.B:bt.A;
  const rw=fgRec(w.id),rl=fgRec(l.id);rw[0]++;if(bt.how!=='dec')rw[2]++;rl[1]++;FGS.rec[w.id]=rw;FGS.rec[l.id]=rl;
  const side=w===bt.A?'a':'b';let won=0,lost=0;
  for(const q of FGS.tk)if(q.res==null&&q.b===FGT.bout){if(q.side===side){q.res='won';q.pay=Math.floor(q.amt*q.odds);won+=q.pay;}else{q.res='lost';lost+=q.amt;}}
  FGS.tk=FGS.tk.filter(q=>q.res!=='lost');fgSave();
  if(won)toast(t('fight.won_toast',{n:won}),'#6dff8a',4);else if(lost)toast(t('fight.lost_toast',{n:lost}),'#ffb27a',3.2);}
// ---------- расписание и ход вечера ----------
function fgPickPair(){
  const P=fgD().fighters,last=FGT.lastPair||[];let a,b,g=0;
  do{a=P[R()*P.length|0].id;b=P[R()*P.length|0].id;}while((a===b||(last.includes(a)&&last.includes(b)))&&g++<50);
  FGT.lastPair=[a,b];return[a,b];}
function fgNext(first){
  const T=fgD().timing;
  FGT.no++;FGS.seq++;FGT.bout=FGS.seq;[FGT.fa,FGT.fb]=fgPickPair();[FGT.oa,FGT.ob]=fgOdds(FGT.fa,FGT.fb);
  FGT.bt=null;FGT.res=null;FGT.tip='';FGT.msg='';FGT.phase='bet';FGT.t=first?T.first_bet_s:T.bet_s;fgSave();}
function fightsStart(){
  if(FGT.eve||!fgRing())return;
  FGT.eve=true;FGT.no=0;FGT.lastPair=null;fgNext(true);
  toast(t('fight.evening'),'#ff9f7a',5);}
function fightsNow(){FGT.done=false;FGT.eve=false;FGT.phase='idle';fightsStart();}   // для отладки: вечер боёв прямо сейчас
function fgRing(){
  if(typeof MAPOBJ==='undefined'||!MAPOBJ.length)return null;
  if(FGT.ringN!==MAPOBJ.length){FGT.ring=MAPOBJ.find(o=>o.asset==='fc_ring')||null;FGT.ringN=MAPOBJ.length;}
  return FGT.ring;}
function fightsTick(){
  const D=fgD();if(!D||state==='menu')return;
  if(!fgRing()||HELLK)return;
  fgNpcs();
  if(CLUB.hold)return;                              // ринг занят сюжетом (missions/club.js): вечер ждёт
  if(FGT.bannerT>0)FGT.bannerT-=dt;
  const S=D.schedule,T=D.timing;
  if(!FGT.eve){
    if(CLOCK.h<S.open_h-2)FGT.done=false;
    if(!FGT.done&&CLOCK.h>=S.open_h&&CLOCK.h<S.open_h+S.start_window_h&&state==='play')fightsStart();
    return;}
  if(FGT.phase==='bet'){FGT.t-=dt;
    if(FGT.t<=0){FGT.bt=fgBoutNew(FGT.fa,FGT.fb,false);FGT.phase='live';fgBanner(t('fight.closed'));fgBell(1);}}
  else if(FGT.phase==='live'){
    const bt=FGT.bt;fgBoutStep(bt,dt);fgEvents(bt);
    if(bt.ph==='end'&&bt.pt>=1.2){FGT.phase='result';FGT.t=T.result_s;fgSettle(bt);fgBanner(t({dec:'fight.res_dec',ko:'fight.res_ko',tko:'fight.res_tko'}[bt.how],{who:fgName(bt.win.id)}),T.result_s);
      bt.win.gest=1;bt.win.fight=0;if(bt.how==='dec'){bt.win.lie=false;}}}
  else if(FGT.phase==='result'){FGT.t-=dt;
    if(FGT.t<=0){if(FGT.no>=S.bouts){FGT.eve=false;FGT.done=true;FGT.phase='idle';FGT.bt=null;FGT.fa=FGT.fb=null;toast(t('fight.evening_end'),'#ff9f7a',3.4);}
      else{FGT.phase='gap';FGT.t=T.gap_s;FGT.bt=null;}}}
  else if(FGT.phase==='gap'){FGT.t-=dt;if(FGT.t<=0)fgNext(false);}}
// ---------- события боя: звук, надписи ----------
function fgBanner(txt,sec=3){FGT.banner=txt;FGT.bannerT=sec;}
function fgVol(){const R0=fgRing();if(!R0)return 0;return clamp(1-Math.hypot(player.x-R0.x,player.y-R0.y)/(fgD().schedule.hud_range_m*PXM*1.6),0,1);}
function fgBell(n){const v=fgVol();if(v<.04)return;
  try{audio();const t0=AC.currentTime+.01,o=AC.createGain();o.gain.value=.55*v;o.connect(AC.destination);
    for(let i=0;i<n;i++){toneHit(t0+i*.3,.9,'sine',1180,1140,.5,o);toneHit(t0+i*.3,.6,'triangle',2380,2300,.16,o);}}catch(_){}}
function fgEvents(bt){
  for(const e of bt.ev){
    if(e.t==='hit'){const v=fgVol();if(v>.05)sfxPunch('body',(e.block?.45:.9)*v);}
    else if(e.t==='bell'){fgBell(e.n);if(e.n===1)fgBanner(t('fight.round',{r:bt.round,n:fgD().timing.rounds}),2.2);else if(e.n===2)fgBanner(t('fight.rest'),2);}
    else if(e.t==='kd'){fgBanner(t('fight.kd',{who:fgName(e.f.id)}),2.6);{const w=fgWorld(e.f);addFloat(w.x,w.y-16,t('fight.kd_float'),'#ffd23a',20,1.8);}}
    else if(e.t==='rise')fgBanner(t('fight.rise',{who:fgName(e.f.id)}),1.8);}
  bt.ev.length=0;}
// ---------- мир: бойцы на ринге ----------
function fgWorld(f){const o=fgRing();return{x:o.x+f.lx*o.ca-f.ly*o.sa,y:o.y+f.lx*o.sa+f.ly*o.ca,a:f.la+o.a};}
function fgView(f){const w=fgWorld(f);f.x=w.x;f.y=w.y;f.a=w.a;return f;}
function fgGlove(f,col){   // перчатки поверх рук (drawPedArms рисует руки цветом кожи)
  const C=fgC(),pu=f.punch>0?Math.sin(f.punch/C.punch_s*PI)*9:0,L=f.hand?1:0;
  const H=[[6.5+pu*L,-3.6+pu*L*.25],[6.5+pu*(1-L),3.6-pu*(1-L)*.25]];
  ctx.save();ctx.translate(f.x,f.y);ctx.scale(PED_S,PED_S);ctx.rotate(f.a);
  for(const[x,y]of H){ctx.fillStyle=col;ctx.beginPath();ctx.arc(x+1,y,3.1,0,7);ctx.fill();ctx.fillStyle='rgba(255,255,255,.35)';ctx.beginPath();ctx.arc(x+.2,y-.9,1,0,7);ctx.fill();}
  ctx.restore();}
function drawFightClub(L,Rr,Tp,B){   // из draw(): собеседники клуба и бойцы (до перил ринга: они рисуются поверх людей)
  dialogDrawNpcs(L,Rr,Tp,B);
  const bt=CLUB.hold?CLUB.bt:FGT.bt;if(!bt||!fgRing())return;
  for(const f of[bt.A,bt.B]){fgView(f);if(f.x<L||f.x>Rr||f.y<Tp||f.y>B)continue;
    f.gest=f.gest>0?1:0;
    drawPed(f,f.def.look.trunks,f.def.look.skin,false);
    if(!f.lie){fgGlove(f,f.side?'#2a56b8':'#c4262c');
      const w=26,hp=clamp(f.hp/f.max,0,1);ctx.fillStyle='rgba(0,0,0,.55)';ctx.fillRect(f.x-w/2,f.y-17,w,3.6);
      ctx.fillStyle=hp>.5?'#6dff8a':hp>.25?'#ffd23a':'#ff5a4a';ctx.fillRect(f.x-w/2+.6,f.y-16.4,(w-1.2)*hp,2.4);}}}
// ---------- табло боя на экране ----------
function fgNear(){const o=fgRing();return!!o&&Math.hypot(player.x-o.x,player.y-o.y)<fgD().schedule.hud_range_m*PXM;}
function drawFightHud(){
  ctx.setTransform(DPR,0,0,DPR,0,0);
  if(state!=='play'||!FGT.eve||CLUB.hold||!fgNear()||BIL.on||POK.on||CUT.on)return;
  const D=fgD(),T=D.timing,bt=FGT.bt,cx=VW/2,w=Math.min(VW-24,430),x0=cx-w/2,y0=VW<720?(typeof MM==='number'?MM:150)+24:56;   // ниже цели миссии и таймера; на узком экране — под миникартой
  const rrect=ctx.roundRect?(x,y,ww,hh,r)=>{ctx.beginPath();ctx.roundRect(x,y,ww,hh,r);}:(x,y,ww,hh)=>{ctx.beginPath();ctx.rect(x,y,ww,hh);};
  const tk=fgTicket(),ph=FGT.phase;
  const head=ph==='bet'?t('fight.hud_bet',{no:FGT.no,n:D.schedule.bouts,sec:Math.max(0,Math.ceil(FGT.t))}):ph==='live'?t('fight.hud_live',{no:FGT.no,n:D.schedule.bouts,r:bt?bt.round:1,rn:T.rounds}):ph==='result'?t('fight.hud_result',{no:FGT.no,n:D.schedule.bouts}):t('fight.hud_gap');
  const h=ph==='bet'?(tk?74:56):50;
  ctx.save();rrect(x0,y0,w,h,10);ctx.fillStyle='rgba(12,14,18,.82)';ctx.fill();ctx.strokeStyle='rgba(255,255,255,.22)';ctx.lineWidth=1;ctx.stroke();
  ctx.textAlign='center';ctx.font='700 11px system-ui';ctx.fillStyle='#ffb27a';ctx.fillText(head.toUpperCase(),cx,y0+15);
  const nm=(id,col,align,x)=>{ctx.textAlign=align;ctx.font='800 15px system-ui';ctx.fillStyle=col;ctx.fillText(fgName(id),x,y0+34);};
  if(FGT.fa){
    nm(FGT.fa,'#ff7a74','left',x0+14);nm(FGT.fb,'#7aa8ff','right',x0+w-14);
    ctx.textAlign='center';ctx.font='700 12px system-ui';ctx.fillStyle='#aaa';ctx.fillText('VS',cx,y0+34);
    if(ph==='bet'){ctx.font='600 12px system-ui';ctx.textAlign='left';ctx.fillStyle='#e8e8e0';ctx.fillText(fgRecStr(FGT.fa)+'  ×'+fgOddsStr(FGT.oa),x0+14,y0+51);
      ctx.textAlign='right';ctx.fillText('×'+fgOddsStr(FGT.ob)+'  '+fgRecStr(FGT.fb),x0+w-14,y0+51);
      if(tk){ctx.textAlign='center';ctx.fillStyle='#ffd23a';ctx.font='700 12px system-ui';ctx.fillText(t('fight.hud_ticket',{amt:tk.amt,who:fgName(tk.who),odds:fgOddsStr(tk.odds)}),cx,y0+69);}}
    else if(bt&&(ph==='live'||ph==='result')){
      const bar=(f,x,al)=>{const bw=w/2-52,hp=clamp(f.hp/f.max,0,1),bx=al?x:x-bw;ctx.fillStyle='rgba(255,255,255,.14)';ctx.fillRect(bx,y0+39,bw,6);
        ctx.fillStyle=hp>.5?'#6dff8a':hp>.25?'#ffd23a':'#ff5a4a';ctx.fillRect(bx,y0+39,bw*hp,6);};
      bar(bt.A,x0+14,true);bar(bt.B,x0+w-14,false);}}
  ctx.restore();
  if(FGT.bannerT>0&&FGT.banner){ctx.save();ctx.globalAlpha=clamp(FGT.bannerT*2,0,1);ctx.textAlign='center';ctx.font='900 28px system-ui';outlined(FGT.banner,cx,y0+h+38,'#ffd23a',5);ctx.restore();}}
// ---------- собеседники клуба и метка на картах ----------
const FG_NPCS=[['fc_cashier','fc.cashier_staff'],['fc_host','fc.guard']];
function fgNpcs(){
  if(HELLK||typeof MAPMARKS==='undefined')return;
  for(const[id,key]of FG_NPCS){
    if(DNPCS.some(n=>n.id===id))continue;
    const m=MAPMARKS.find(q=>q.props&&q.props.story===key);if(m)dialogPlace(id,m.x,m.y,m.a);}}
function fightPin(){   // здание клуба на карте: центр крыши (значок 🥊 на большой карте и миникарте)
  if(FGT.pin!==undefined)return FGT.pin;
  const b=typeof buildings!=='undefined'&&buildings.find(q=>q.service==='fightclub');
  return FGT.pin=b?buildingAnchor(b):null;}
// ---------- диалоги: живые данные и условия ----------
function fgStatus(){
  const S=fgD().schedule;
  if(FGT.eve)return t('fight.status_night',{no:FGT.no,n:S.bouts});
  return t(FGT.done?'fight.status_done':'fight.status_idle',{open_h:S.open_h});}
function dialogVars(npc){
  if(!npc||!npc.startsWith('fc_')||!fgD())return null;
  const D=fgD(),B=D.bets,tk=fgTicket(),o=fgOwed();
  const top=D.fighters.slice().sort((p,q)=>fgForm(q.id)-fgForm(p.id)).slice(0,4).map(f=>fgName(f.id)+' ('+fgRecStr(f.id)+')').join(', ');
  const v={open_h:D.schedule.open_h,n:D.schedule.bouts,no:FGT.no,status:fgStatus(),top,price:B.tip_price,win:o,paid:FGT.paid||0,clock:clockText(),pick:FGT.tip?fgName(FGT.tip):''};
  B.chips.forEach((c,i)=>{v['chip'+(i+1)]=c;});
  if(FGT.fa){Object.assign(v,{a:fgName(FGT.fa),b:fgName(FGT.fb),ra:fgRecStr(FGT.fa),rb:fgRecStr(FGT.fb),oa:fgOddsStr(FGT.oa),ob:fgOddsStr(FGT.ob),ha:fgHints(FGT.fa),hb:fgHints(FGT.fb)});}
  if(tk)Object.assign(v,{amt:tk.amt,who:fgName(tk.who),odds:fgOddsStr(tk.odds),pay:Math.floor(tk.amt*tk.odds)});
  return v;}
dialogCondDef('fc',k=>{
  const ph=FGT.phase;
  switch(k){
    case'open':return ph==='bet';
    case'card':return!!FGT.fa&&ph!=='gap';
    case'live':return ph==='live'||ph==='result';
    case'wait':return FGT.eve&&ph==='gap';
    case'night':return FGT.eve;
    case'done':return FGT.done&&!FGT.eve;
    case'ticket':return!!fgTicket();
    case'claim':return fgOwed()>0;
    case'tip':return!!FGT.tip;
    default:return FGT.msg===k.replace(/^msg_/,'')&&k.startsWith('msg_');}});
dialogFxDef('fc_bet',o=>fgBet(o.side,o.chip));
dialogFxDef('fc_claim',()=>fgClaim());
dialogFxDef('fc_tip',()=>fgTip());
