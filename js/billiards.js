// «Район 404» — бильярд: стол в окне поверх игры, шары, кий, лузы, правила 8-ball.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- БИЛЬЯРД ----------
// Стол — обычный объект карты (ассет `furn_pool_table`, в особняке мафии их два). F рядом (`billiardsTalk` из `toggleCar`) открывает
// окно с видом сверху; пока оно открыто, игрок стоит (`storyLocked` в story.js), мир идёт дальше.
// Физика — в метрах стола, шагом `physics.step_s` (data/billiards.json): качение с постоянным замедлением, упругие столкновения равных шаров,
// отскок от бортов, захват лузой по расстоянию до центра. Прицел — мышь / палец по столу или ← → (A D), сила — зажатый Пробел или шкала справа.
// Правила — 8-ball, упрощённо: пирамида (на разбое восьмёрка в лузе — пирамида заново), стол открыт, пока кто-то не забьёт шар: его группа —
// простые (1–7) или полосатые (9–15), соперник берёт другую. Забил свой шар без фола — бьёт дальше, иначе ход переходит. Фол — биток в лузе,
// не задел ни одного шара, первым задет не тот шар (чужой или восьмёрка, пока свои не забиты), после касания ни один шар не дошёл до борта и
// ничего не забито: у соперника «биток в руках» (ставит куда угодно: мышь / стрелки, клик / Enter / отпустить палец). Восьмёрка: своя группа
// забита и нет фола — победа, иначе поражение. Лузу заранее называть не надо.
// Место 1 (`BIL.turn===0`) — игрок, место 2 — соперник-ИИ (`bilAiTick`). Он строит кандидатов-удары по геометрии (шар → лузa, путь чист,
// срез не тоньше max_cut_deg), сортирует их и пробует лучшие пробным прогоном той же физики (`bilAiEvalOne`, грубым шагом, по бюджету мс на кадр),
// оценивает итог теми же правилами (`bilJudge`: очки за забитый свой шар, право бить дальше, штрафы за фол и восьмёрку), берёт лучший и целится
// с небольшой ошибкой (aim_noise_deg, power_noise). Биток в руках ставит туда, откуда есть удобный удар (`bilAiSpot`).
// Числа и цвета — data/billiards.json, тексты — группа `bil` (locales).
const BIL={on:false,tab:null,tabs:null,tabsN:-1,balls:[],cue:null,phase:'aim',aim:0,power:0,charging:false,drag:false,k:{l:false,r:false,u:false,d:false},
  turn:0,grp:[null,null],breakShot:true,onEight:false,first:null,rail:false,sunk:[],placeOk:true,ai:{st:'idle',t:0,cands:[],i:0,best:null,tgt:null,hold:0},
  shots:0,msg:'',msgT:0,acc:0,time:0,L:{}};
const BIL_ROWS=[[1],[9,2],[3,8,10],[11,4,12,5],[6,13,7,14,15]];     // пирамида: 8 в центре, в углах основания один сплошной и один полосатый
const bilD=()=>DATA.billiards;
const bilGroupOf=n=>n===8?'8':n<8?'s':'t';                           // s — простые 1–7, t — полосатые 9–15
const bilWho=i=>t(i?(mafiaOn('bil')?'bil.p2_mafia':'bil.p2'):'bil.p1');   // в сюжетной партии соперник — человек дона (missions/mafia.js)
// стол рядом с игроком (не в машине): в системе координат стола игрок ближе range_m к его краю
function bilNear(){
  if(BIL.tabsN!==MAPOBJ.length){BIL.tabs=MAPOBJ.filter(o=>o.asset==='furn_pool_table');BIL.tabsN=MAPOBJ.length;}
  if(!BIL.tabs.length||player.car||player.z>0)return null;
  const D=bilD(),m=D.input.range_m*PXM,hw=D.table.play_w_m*PXM/2+m+D.table.rail_m*PXM,hh=D.table.play_h_m*PXM/2+m+D.table.rail_m*PXM;
  for(const o of BIL.tabs){if(o.broken)continue;const dx=player.x-o.cx,dy=player.y-o.cy,lx=dx*o.ca+dy*o.sa,ly=-dx*o.sa+dy*o.ca;
    if(Math.abs(lx)<hw&&Math.abs(ly)<hh)return o;}
  return null;}
function billiardsTalk(){if(BIL.on||state!=='play')return false;const o=bilNear();if(!o)return false;bilOpen(o);return true;}
function bilOpen(o){BIL.on=true;BIL.tab=o;
  keys.KeyW=keys.KeyA=keys.KeyS=keys.KeyD=keys.ArrowUp=keys.ArrowDown=keys.ArrowLeft=keys.ArrowRight=false;   // не уйти, пока играем
  bilReset();}
function billiardsClose(){BIL.on=false;BIL.tab=null;BIL.drag=false;BIL.charging=false;BIL.k.l=BIL.k.r=BIL.k.u=BIL.k.d=false;}
// шары: пирамида на отметке у дальнего борта, биток — на отметке у ближнего
function bilRack(){
  const D=bilD(),r=D.ball.r_m,W=D.table.play_w_m,H=D.table.play_h_m,fx=W*.75,dx=r*Math.sqrt(3)*1.002,dy=r*2.004,mk=(n,x,y)=>({n,x,y,vx:0,vy:0,in:false,sk:0});
  BIL.balls=[];BIL.cue=mk(0,W*.25,H/2);BIL.balls.push(BIL.cue);
  BIL_ROWS.forEach((row,i)=>row.forEach((n,j)=>BIL.balls.push(mk(n,fx+i*dx,H/2+(j-(row.length-1)/2)*dy))));
  BIL.breakShot=true;}
// новая партия
function bilReset(){
  bilRack();
  Object.assign(BIL,{phase:'aim',aim:0,power:0,charging:false,drag:false,turn:0,grp:[null,null],onEight:false,first:null,rail:false,sunk:[],placeOk:true,shots:0,msg:'',msgT:0,acc:0,ai:{st:'idle',t:0,cands:[],i:0,best:null,tgt:null,hold:0}});}
// ---------- физика ----------
function bilFree(x,y){const r=bilD().ball.r_m;for(const b of BIL.balls)if(!b.in&&b!==BIL.cue&&Math.hypot(b.x-x,b.y-y)<r*2.05)return false;return true;}
function bilPockets(){const T=bilD().table,W=T.play_w_m,H=T.play_h_m;
  return[[0,0,T.corner_pocket_m],[W,0,T.corner_pocket_m],[0,H,T.corner_pocket_m],[W,H,T.corner_pocket_m],[W/2,0,T.side_pocket_m],[W/2,H,T.side_pocket_m]];}
// ---------- звуки (синтез из помощников weapons.js: noiseHit / toneHit) ----------
// k — сила удара 0…1 (скорость сближения / максимальный удар кия)
function bilSfxOut(vol){audio();const o=AC.createGain();o.gain.value=vol;o.connect(AC.destination);return o;}
const bilK=v=>Math.min(1,v/bilD().physics.max_shot_mps);
function sfxBilCue(k){try{const t0=AC.currentTime+.003,o=bilSfxOut(.35+k*.5);   // кий по битку: сухой «тык» и короткий стук
  noiseHit(t0,.03,'highpass',3000,3000,.8,.7,o);
  toneHit(t0,.05,'triangle',900+R()*100,380,.5,o);
  toneHit(t0,.04,'sine',180,90,.35,o);}catch(_){}}
function sfxBilBall(k){try{audio();const t0=AC.currentTime+.003,o=bilSfxOut(.12+k*.7),f=2400+R()*500;   // шар о шар: звонкий «клак»
  noiseHit(t0,.012,'highpass',4500,4500,.8,.8,o);
  toneHit(t0,.07,'sine',f,f*.82,.45,o);
  toneHit(t0,.035,'triangle',f*1.9,f*1.5,.14,o);}catch(_){}}
function sfxBilRail(k){try{audio();const t0=AC.currentTime+.003,o=bilSfxOut(.1+k*.6);   // шар о борт: глухой войлочный «туп»
  toneHit(t0,.09,'sine',150+R()*30,70,.8,o);
  noiseHit(t0,.06,'lowpass',900,300,.7,.35,o);}catch(_){}}
function sfxBilPocket(k){try{audio();const t0=AC.currentTime+.003,o=bilSfxOut(.3+k*.4);   // шар в лузу: стук о кожу и дробный перекат по желобу
  toneHit(t0,.1,'sine',200,90,.7,o);
  noiseHit(t0,.05,'lowpass',1400,400,.8,.4,o);
  for(let i=0;i<4;i++)toneHit(t0+.12+i*(.07+i*.02),.04,'triangle',1500-i*120+R()*80,900,.12*(1-i*.2),o);}catch(_){}}
function bilStep(h){
  const D=bilD(),P=D.physics,r=D.ball.r_m,W=D.table.play_w_m,H=D.table.play_h_m,B=BIL.balls,pk=bilPockets();
  for(const b of B){if(b.in)continue;
    b.x+=b.vx*h;b.y+=b.vy*h;
    const sp=Math.hypot(b.vx,b.vy);
    if(sp>0){const ns=sp-P.roll_decel_mps2*h;if(ns<=P.stop_speed_mps)b.vx=b.vy=0;else{const k=ns/sp;b.vx*=k;b.vy*=k;}}
    for(const q of pk)if(Math.hypot(b.x-q[0],b.y-q[1])<q[2]){b.in=true;b.vx=b.vy=0;b.x=q[0];b.y=q[1];b.sk=0;BIL.sunk.push(b.n);sfxBilPocket(bilK(sp));break;}   // захват лузой раньше отскока от борта
    if(b.in)continue;
    let w=false;
    if(b.x<r){b.x=r;if(b.vx<0){b.vx*=-P.cushion_bounce;w=true;}}else if(b.x>W-r){b.x=W-r;if(b.vx>0){b.vx*=-P.cushion_bounce;w=true;}}
    if(b.y<r){b.y=r;if(b.vy<0){b.vy*=-P.cushion_bounce;w=true;}}else if(b.y>H-r){b.y=H-r;if(b.vy>0){b.vy*=-P.cushion_bounce;w=true;}}
    if(w&&sp>.15)sfxBilRail(bilK(sp));
    if(w&&BIL.first!==null)BIL.rail=true;}                            // после первого касания шар дошёл до борта — удар не «мёртвый»
  for(let i=0;i<B.length;i++){const a=B[i];if(a.in)continue;
    for(let j=i+1;j<B.length;j++){const c=B[j];if(c.in)continue;
      const dx=c.x-a.x,dy=c.y-a.y,d2=dx*dx+dy*dy;if(d2>=4*r*r||d2===0)continue;
      if(BIL.first===null&&(a===BIL.cue||c===BIL.cue))BIL.first=(a===BIL.cue?c:a).n;   // первый шар, которого коснулся биток
      const d=Math.sqrt(d2),nx=dx/d,ny=dy/d,ov=(2*r-d)/2;
      a.x-=nx*ov;a.y-=ny*ov;c.x+=nx*ov;c.y+=ny*ov;                      // растащить, чтобы не слипались
      const rel=(a.vx-c.vx)*nx+(a.vy-c.vy)*ny;                          // скорость сближения вдоль линии центров
      if(rel>.05)sfxBilBall(bilK(rel));
      if(rel>0){const j2=(1+P.ball_bounce)/2*rel;a.vx-=j2*nx;a.vy-=j2*ny;c.vx+=j2*nx;c.vy+=j2*ny;}}}}
const bilMoving=()=>BIL.balls.some(b=>!b.in&&(b.vx||b.vy));
// ---------- правила ----------
// у игрока p забиты все шары своей группы (пора на восьмёрку)
const bilCleared=p=>{const g=BIL.grp[p];return !!g&&!BIL.balls.some(b=>!b.in&&b.n>0&&bilGroupOf(b.n)===g);};
// биток можно поставить сюда: в границах, не в лузе, не на шар
function bilPlaceOk(x,y){const D=bilD(),r=D.ball.r_m,W=D.table.play_w_m,H=D.table.play_h_m;
  if(x<r||x>W-r||y<r||y>H-r)return false;
  for(const q of bilPockets())if(Math.hypot(x-q[0],y-q[1])<q[2]+r)return false;
  return bilFree(x,y);}
function bilPlaceTo(x,y){const D=bilD(),r=D.ball.r_m,c=BIL.cue;
  c.x=Math.max(r,Math.min(D.table.play_w_m-r,x));c.y=Math.max(r,Math.min(D.table.play_h_m-r,y));BIL.placeOk=bilPlaceOk(c.x,c.y);}
const bilPlaceConfirm=()=>{if(BIL.phase==='place'&&BIL.placeOk){BIL.phase='aim';return true;}return false;};
// всё остановилось: фолы, группы, победа, чей ход
// итог удара игрока me по правилам (ничего не меняет): o = {sunk, first, rail, scratch, on8, brk}
function bilJudge(me,o){
  const mine=BIL.grp[me],eightIn=o.sunk.includes(8),obj=o.sunk.filter(n=>n>0&&n!==8);
  if(o.brk&&eightIn)return{rerack:true,foul:'',eightIn,obj,keep:false,win:-1,assign:null};                // восьмёрка на разбое — пирамида заново
  let foul='';
  if(o.scratch)foul='bil.f_scratch';
  else if(o.first===null)foul='bil.f_nohit';
  else if(mine?(o.on8?o.first!==8:bilGroupOf(o.first)!==mine):o.first===8)foul='bil.f_wrong';
  else if(!o.rail&&!o.sunk.length)foul='bil.f_norail';
  if(eightIn)return{rerack:false,foul,eightIn,obj,keep:false,win:!foul&&o.on8?me:1-me,assign:null};         // конец партии
  const assign=!foul&&!mine&&obj.length?bilGroupOf(obj[0]):null,g=mine||assign;                            // стол открыт — первый забитый шар даёт группу
  return{rerack:false,foul,eightIn,obj,keep:!foul&&obj.some(n=>bilGroupOf(n)===g),win:-1,assign};}
// всё остановилось: фолы, группы, победа, чей ход
function bilSettle(){
  const D=bilD(),c=BIL.cue,me=BIL.turn,scratch=c.in,
    J=bilJudge(me,{sunk:BIL.sunk,first:BIL.first,rail:BIL.rail,scratch,on8:BIL.onEight,brk:BIL.breakShot});
  BIL.breakShot=false;BIL.sunk=[];
  if(scratch){c.in=false;c.sk=0;c.x=D.table.play_w_m*.25;c.y=D.table.play_h_m/2;c.vx=c.vy=0;}      // биток из лузы — на отметку (сам станет «в руках»)
  if(J.rerack){bilRack();BIL.msg=t('bil.rerack');BIL.msgT=3.5;
    if(scratch){BIL.turn=1-me;BIL.phase='place';BIL.placeOk=true;}else BIL.phase='aim';return;}
  if(J.eightIn){BIL.phase='done';mafiaBilResult(J.win===0);
    BIL.msg=(J.win===me?'':t(J.foul?'bil.lose_foul':'bil.lose_early')+' — ')+t('bil.win',{who:bilWho(J.win)});BIL.msgT=1e9;return;}
  if(J.assign){BIL.grp[me]=J.assign;BIL.grp[1-me]=J.assign==='s'?'t':'s';}
  if(J.keep){BIL.phase='aim';return;}                                                                   // забил свой — бьёт дальше
  BIL.turn=1-me;
  if(J.foul){BIL.phase='place';BIL.placeOk=bilPlaceOk(c.x,c.y);BIL.msg=t(J.foul)+' · '+t('bil.hand',{who:bilWho(BIL.turn)});BIL.msgT=4;}
  else BIL.phase='aim';}
// ---------- соперник (ИИ) ----------
const bilGauss=()=>Math.sqrt(-2*Math.log(1-Math.random()))*Math.cos(6.2831853*Math.random());
// удары-кандидаты текущего игрока, лучшие по геометрии первыми: для каждого своего шара и каждой лузы — прицел в «призрак» битка за шаром
// (если биток доходит туда без помех, шар доходит до лузы без помех, срез не тоньше max_cut_deg) с тремя силами; плюс прямые удары по каждому шару
function bilAiCands(){
  const D=bilD(),A=D.ai,r=D.ball.r_m,W=D.table.play_w_m,H=D.table.play_h_m,c=BIL.cue,me=BIL.turn,g=BIL.grp[me],on8=bilCleared(me),dec=D.physics.roll_decel_mps2,vmax=D.physics.max_shot_mps,
    cosCut=Math.cos(A.max_cut_deg*Math.PI/180),out=[];
  let legal=BIL.balls.filter(b=>!b.in&&b!==c&&(g?(on8?b.n===8:bilGroupOf(b.n)===g):b.n!==8));
  if(!legal.length)legal=BIL.balls.filter(b=>!b.in&&b!==c);
  const clear=(ax,ay,bx,by,skip)=>{                                                                      // нет ли шаров на отрезке (ближе двух радиусов)
    const dx=bx-ax,dy=by-ay,L2=dx*dx+dy*dy||1;
    for(const q of BIL.balls){if(q.in||q===c||q===skip)continue;const k=Math.max(0,Math.min(1,((q.x-ax)*dx+(q.y-ay)*dy)/L2));
      if(Math.hypot(ax+dx*k-q.x,ay+dy*k-q.y)<r*2.04)return false;}
    return true;};
  for(const T of legal){
    for(const q of bilPockets()){
      const ex=q[0]-T.x,ey=q[1]-T.y,dl=Math.hypot(ex,ey),ux=ex/dl,uy=ey/dl,gx=T.x-ux*2*r,gy=T.y-uy*2*r;
      if(gx<r||gx>W-r||gy<r||gy>H-r)continue;
      const vx=gx-c.x,vy=gy-c.y,d1=Math.hypot(vx,vy);if(d1<1e-6)continue;
      const dot=(vx*ux+vy*uy)/d1;if(dot<cosCut)continue;
      if(!clear(c.x,c.y,gx,gy,T)||!clear(T.x,T.y,q[0],q[1],T))continue;
      const vo=Math.sqrt(2*dec*dl)+.2,vc=Math.sqrt(Math.pow(vo/Math.max(dot,.3),2)+2*dec*d1),aim=Math.atan2(vy,vx),rank=d1+dl+Math.acos(Math.min(1,dot))*1.5;
      const seen=new Set();
      for(const m of A.powers){const p=Math.max(.12,Math.min(1,vc*m/vmax)),key=Math.round(p*100);if(seen.has(key))continue;seen.add(key);out.push({aim,power:p,rank,n:T.n});}}
    const ta=Math.atan2(T.y-c.y,T.x-c.x),td=Math.hypot(T.x-c.x,T.y-c.y);                                  // прямой удар по шару — запасной вариант
    out.push({aim:ta,power:.35,rank:20+td,n:T.n},{aim:ta,power:.7,rank:20.5+td,n:T.n});
    if(BIL.breakShot&&T.n===1)out.push({aim:ta,power:1,rank:0,n:1},{aim:ta,power:.85,rank:.1,n:1});          // разбой: сильно в голову пирамиды
  }
  out.sort((a,b)=>a.rank-b.rank);return out;}
// оценка итога для игрока me (больше — лучше)
function bilAiScore(me,J,scratch){const S=bilD().ai.score;
  if(J.rerack)return 0;
  if(J.eightIn)return J.win===me?S.win:S.lose;
  const g=BIL.grp[me]||J.assign;let s=J.foul?S.foul+(scratch?S.scratch:0):0;
  for(const n of J.obj)s+=g&&bilGroupOf(n)===g?S.pocket:S.gift;
  return s+(J.keep?S.keep:0);}
// начать думать: список кандидатов и лучший пока пуст
function bilAiStart(){const ai=BIL.ai;BIL.power=0;BIL.charging=false;ai.cands=bilAiCands().slice(0,bilD().ai.max_cands);ai.i=0;ai.best=null;ai.st='think';ai.t=0;}
// пробный прогон одного кандидата на копии шаров (после него всё возвращается как было)
function bilAiEvalOne(){
  const D=bilD(),A=D.ai,ai=BIL.ai,cd=ai.cands[ai.i++],me=BIL.turn,cue=BIL.cue;
  const snap=BIL.balls.map(b=>({...b})),f0=BIL.first,r0=BIL.rail,s0=BIL.sunk,e0=BIL.onEight;
  BIL.first=null;BIL.rail=false;BIL.sunk=[];BIL.onEight=bilCleared(me);
  const v=cd.power*D.physics.max_shot_mps;cue.vx=Math.cos(cd.aim)*v;cue.vy=Math.sin(cd.aim)*v;
  let n=0;while(bilMoving()&&n++<A.sim_max_steps)bilStep(A.sim_step_s);
  const J=bilJudge(me,{sunk:BIL.sunk,first:BIL.first,rail:BIL.rail,scratch:cue.in,on8:BIL.onEight,brk:BIL.breakShot}),sc=bilAiScore(me,J,cue.in)-cd.power*2;   // при равенстве — мягче
  snap.forEach((s,i)=>Object.assign(BIL.balls[i],s));BIL.first=f0;BIL.rail=r0;BIL.sunk=s0;BIL.onEight=e0;
  if(!ai.best||sc>ai.best.sc)ai.best={...cd,sc};}
// выбранный удар с человеческой ошибкой: прицел и сила чуть «плывут», сильнее на мощных ударах
function bilAiFinish(){
  const A=bilD().ai,ai=BIL.ai,b=ai.best||{aim:Math.random()*6.2832,power:.5};
  ai.tgt={aim:b.aim+bilGauss()*A.aim_noise_deg*Math.PI/180*(1+b.power),power:Math.max(.1,Math.min(1,b.power*(1+bilGauss()*A.power_noise)))};
  ai.st='turn';ai.hold=0;}
// куда поставить биток «в руках»: сетка точек, берём ту, откуда лучший по геометрии удар (и больше вариантов)
function bilAiSpot(){
  const D=bilD(),W=D.table.play_w_m,H=D.table.play_h_m,c=BIL.cue,x0=c.x,y0=c.y;let best=null;
  for(let x=.25;x<W-.2;x+=.2)for(let y=.2;y<H-.1;y+=.2){if(!bilPlaceOk(x,y))continue;
    c.x=x;c.y=y;const cs=bilAiCands(),sc=cs.length?cs[0].rank-.1*Math.min(cs.length,6):99;if(!best||sc<best.sc)best={x,y,sc};}
  c.x=x0;c.y=y0;return best||{x:W*.25,y:H/2};}
// ход соперника по кадрам: думает → ставит биток → поворачивает кий → замах → удар
function bilAiTick(h){
  const D=bilD(),A=D.ai,ai=BIL.ai;ai.t+=h;
  if(BIL.phase==='place'){
    if(ai.t>=A.place_delay_s){const s=bilAiSpot();bilPlaceTo(s.x,s.y);bilPlaceConfirm();ai.st='idle';ai.t=0;}
    return;}
  if(ai.st==='idle')bilAiStart();
  if(ai.st==='think'){
    const t0=performance.now();while(ai.i<ai.cands.length&&performance.now()-t0<A.eval_budget_ms)bilAiEvalOne();
    if(ai.i>=ai.cands.length&&ai.t>=A.think_s)bilAiFinish();}
  else if(ai.st==='turn'){
    const d=((ai.tgt.aim-BIL.aim+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI,st=A.aim_rate_rad_s*h;
    if(Math.abs(d)<=st){BIL.aim=ai.tgt.aim;ai.st='charge';}else BIL.aim+=Math.sign(d)*st;}
  else if(ai.st==='charge'){
    BIL.power=Math.min(ai.tgt.power,BIL.power+h/D.input.charge_s);
    if(BIL.power>=ai.tgt.power){ai.hold+=h;if(ai.hold>=A.charge_hold_s){bilShoot();ai.st='idle';ai.t=0;}}}}
function bilShoot(){
  const D=bilD(),I=D.input;if(BIL.phase!=='aim')return;
  if(BIL.power<I.min_power){BIL.power=0;BIL.charging=false;return;}
  const v=BIL.power*D.physics.max_shot_mps;BIL.cue.vx=Math.cos(BIL.aim)*v;BIL.cue.vy=Math.sin(BIL.aim)*v;
  BIL.onEight=bilCleared(BIL.turn);BIL.first=null;BIL.rail=false;BIL.sunk=[];                           // что надо знать к концу удара
  audio();sfxBilCue(BIL.power);
  BIL.phase='roll';BIL.shots++;BIL.power=0;BIL.charging=false;BIL.drag=false;BIL.acc=0;BIL.msgT=0;}
// шаг игры (из update.js)
function billiardsTick(){
  if(!BIL.on)return;
  if(state!=='play'||player.hp<=0){billiardsClose();return;}
  const D=bilD(),P=D.physics,I=D.input,h=Math.min(dt,P.max_frame_s),K=BIL.k;
  BIL.time+=h;if(BIL.msgT>0&&BIL.phase!=='done')BIL.msgT-=h;
  mafiaTableTick();if(!BIL.on)return;
  for(const b of BIL.balls)if(b.in&&b.sk<D.ball.sink_s)b.sk+=h;
  const ai=BIL.turn===1&&(BIL.phase==='aim'||BIL.phase==='place');                    // ходит соперник
  if(!ai&&BIL.ai.st!=='idle'){BIL.ai.st='idle';BIL.ai.t=0;}
  if(ai)bilAiTick(h);
  else if(BIL.phase==='aim'){
    BIL.aim+=((K.r?1:0)-(K.l?1:0))*I.aim_turn_rad_s*h;
    if(BIL.charging)BIL.power=Math.min(1,BIL.power+h/I.charge_s);}
  else if(BIL.phase==='place'){
    const mx=(K.r?1:0)-(K.l?1:0),my=(K.d?1:0)-(K.u?1:0);
    if(mx||my)bilPlaceTo(BIL.cue.x+mx*I.place_speed_mps*h,BIL.cue.y+my*I.place_speed_mps*h);}
  else if(BIL.phase==='roll'){
    BIL.acc+=h;let n=0;
    while(BIL.acc>=P.step_s&&n++<60){bilStep(P.step_s);BIL.acc-=P.step_s;}
    if(!bilMoving())bilSettle();}}
// ---------- ввод: пока окно открыто, всё остальное молчит ----------
addEventListener('keydown',e=>{if(!BIL.on)return;const c=e.code;
  if(c==='Escape')billiardsClose();
  else if(c==='KeyR'&&!e.repeat)bilReset();
  else if(c==='ArrowLeft'||c==='KeyA')BIL.k.l=true;
  else if(c==='ArrowRight'||c==='KeyD')BIL.k.r=true;
  else if(c==='ArrowUp'||c==='KeyW')BIL.k.u=true;
  else if(c==='ArrowDown'||c==='KeyS')BIL.k.d=true;
  else if((c==='Enter'||c==='NumpadEnter'||c==='Space')&&!e.repeat&&BIL.phase==='place'&&BIL.turn===0)bilPlaceConfirm();
  else if(c==='Space'&&!e.repeat&&BIL.phase==='aim'&&BIL.turn===0){BIL.charging=true;BIL.power=0;}
  e.preventDefault();e.stopImmediatePropagation();},true);
addEventListener('keyup',e=>{if(!BIL.on)return;const c=e.code;
  if(c==='ArrowLeft'||c==='KeyA')BIL.k.l=false;
  else if(c==='ArrowRight'||c==='KeyD')BIL.k.r=false;
  else if(c==='ArrowUp'||c==='KeyW')BIL.k.u=false;
  else if(c==='ArrowDown'||c==='KeyS')BIL.k.d=false;
  else if(c==='Space'&&BIL.charging)bilShoot();
  e.preventDefault();e.stopImmediatePropagation();},true);
const bilPt=e=>{const r=cv.getBoundingClientRect();return[(e.clientX-r.left)*VW/r.width,(e.clientY-r.top)*VH/r.height];};
const bilIn=(q,x,y,p=0)=>q&&x>=q.x-p&&x<=q.x+q.w+p&&y>=q.y-p&&y<=q.y+q.h+p;
function bilAimTo(x,y){const L=BIL.L,c=BIL.cue;if(!L.s||BIL.phase!=='aim'||BIL.turn!==0||c.in)return;
  const dx=x-(L.ox+c.x*L.s),dy=y-(L.oy+c.y*L.s);if(Math.hypot(dx,dy)>4)BIL.aim=Math.atan2(dy,dx);}
function bilPowerTo(y){const q=BIL.L.bar;if(q)BIL.power=Math.max(0,Math.min(1,1-(y-q.y)/q.h));}
const bilScreenTo=(x,y)=>{const L=BIL.L;if(L.s&&BIL.turn===0)bilPlaceTo((x-L.ox)/L.s,(y-L.oy)/L.s);};
addEventListener('pointerdown',e=>{if(!BIL.on)return;e.preventDefault();e.stopImmediatePropagation();
  const[x,y]=bilPt(e),L=BIL.L;
  if(bilIn(L.close,x,y)){billiardsClose();return;}
  if(bilIn(L.reset,x,y)){bilReset();return;}
  if(BIL.turn!==0)return;                                                            // ходит соперник — стол не трогаем
  if(BIL.phase==='place'){bilScreenTo(x,y);BIL.drag='place';return;}                // палец / мышь: поставить, отпустить — подтвердить
  if(BIL.phase!=='aim')return;
  if(bilIn(L.bar,x,y,14)){BIL.drag='power';bilPowerTo(y);return;}
  bilAimTo(x,y);},true);
addEventListener('pointermove',e=>{if(!BIL.on)return;const[x,y]=bilPt(e);
  if(BIL.drag==='power')bilPowerTo(y);
  else if(BIL.phase==='place'){if(BIL.drag==='place'||e.pointerType==='mouse')bilScreenTo(x,y);}
  else if(BIL.phase==='aim'&&(e.pointerType==='mouse'||e.buttons))bilAimTo(x,y);},true);
addEventListener('pointerup',e=>{if(!BIL.on||!BIL.drag)return;const d=BIL.drag;BIL.drag=false;
  if(d==='power')bilShoot();else if(d==='place')bilPlaceConfirm();},true);
// ---------- рисование ----------
// подсказка над столом, пока игрок рядом (в мировых координатах; из draw() в render/world.js)
function drawBilliardsHint(){
  if(BIL.on||state!=='play')return;const o=bilNear();if(!o)return;
  ctx.save();ctx.textAlign='center';ctx.font='bold 13px system-ui';outlined(t('bil.hint'),o.cx,o.cy-bilD().table.play_h_m*PXM/2-18+Math.sin(time*4)*1.5,'#ffe27a',3);ctx.restore();}
// куда полетит биток: первый шар на пути или борт (метры стола)
function bilGuide(){
  const D=bilD(),r=D.ball.r_m,W=D.table.play_w_m,H=D.table.play_h_m,c=BIL.cue,dx=Math.cos(BIL.aim),dy=Math.sin(BIL.aim);
  let t0=1e9,hit=null;
  if(dx>1e-9)t0=Math.min(t0,(W-r-c.x)/dx);else if(dx<-1e-9)t0=Math.min(t0,(r-c.x)/dx);
  if(dy>1e-9)t0=Math.min(t0,(H-r-c.y)/dy);else if(dy<-1e-9)t0=Math.min(t0,(r-c.y)/dy);
  for(const b of BIL.balls){if(b===c||b.in)continue;const px=b.x-c.x,py=b.y-c.y,pr=px*dx+py*dy;if(pr<=0)continue;
    const perp2=px*px+py*py-pr*pr;if(perp2>=4*r*r)continue;const tt=pr-Math.sqrt(4*r*r-perp2);if(tt>=0&&tt<t0){t0=tt;hit=b;}}
  return{t:Math.max(0,t0),hit,gx:c.x+dx*t0,gy:c.y+dy*t0};}
function bilBall(b,s,ox,oy){
  const D=bilD(),r=D.ball.r_m*s,k=b.in?Math.max(0,1-b.sk/D.ball.sink_s):1;if(k<=0)return;
  const x=ox+b.x*s,y=oy+b.y*s,C=D.colors;
  ctx.save();ctx.translate(x,y);ctx.scale(k,k);
  ctx.fillStyle='rgba(0,0,0,.28)';ctx.beginPath();ctx.arc(r*.18,r*.22,r,0,7);ctx.fill();
  const col=b.n===0?C.cue_ball:C.balls[b.n===8?8:((b.n-1)%7)+1];
  ctx.beginPath();ctx.arc(0,0,r,0,7);ctx.fillStyle=b.n>8?C.cue_ball:col;ctx.fill();
  if(b.n>8){ctx.save();ctx.clip();ctx.fillStyle=col;ctx.fillRect(-r,-r*.52,r*2,r*1.04);ctx.restore();}        // полоса на полосатом
  if(b.n>0){ctx.fillStyle='#f3f0e8';ctx.beginPath();ctx.arc(0,0,r*.5,0,7);ctx.fill();
    if(r>=9){ctx.fillStyle='#111';ctx.font='bold '+Math.round(r*.78)+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(b.n,0,r*.04);ctx.textBaseline='alphabetic';}}
  ctx.fillStyle='rgba(255,255,255,.55)';ctx.beginPath();ctx.arc(-r*.35,-r*.38,r*.2,0,7);ctx.fill();            // блик
  ctx.restore();}
// табличка игрока: имя, группа и оставшиеся на столе шары его группы (потом восьмёрка)
function bilPanel(i,x,y,w,h){
  const g=BIL.grp[i],act=BIL.turn===i&&BIL.phase!=='done';
  ctx.fillStyle=act?'rgba(255,226,122,.16)':'rgba(255,255,255,.07)';ctx.beginPath();ctx.roundRect(x,y,w,h,8);ctx.fill();
  ctx.strokeStyle=act?'#ffe27a':'rgba(255,255,255,.2)';ctx.lineWidth=act?2:1;ctx.stroke();
  ctx.textAlign='left';ctx.font='bold 13px system-ui';ctx.fillStyle=act?'#ffe27a':'#f3f0e8';
  ctx.fillText(bilWho(i)+' — '+t(g==='s'?'bil.solid':g==='t'?'bil.stripe':'bil.open'),x+8,y+16);
  if(!g)return;
  const left=BIL.balls.filter(b=>!b.in&&b.n>0&&bilGroupOf(b.n)===g).map(b=>b.n).sort((a,b)=>a-b);if(!left.length)left.push(8);
  const rr=7,k=rr/bilD().ball.r_m;left.forEach((n,j)=>bilBall({n,x:0,y:0,in:false,sk:0},k,x+14+j*(rr*2+3),y+h-12));}
function drawBilliards(){
  if(!BIL.on)return;
  const D=bilD(),T=D.table,C=D.colors,W=T.play_w_m,H=T.play_h_m,rail=T.rail_m,coarse=isCoarse(),r=D.ball.r_m;
  ctx.setTransform(DPR,0,0,DPR,0,0);
  const barW=coarse?64:56,aw=VW-barW-30,base=coarse?44:58,ah=VH-base-70,s=Math.max(20,Math.min(aw/(W+rail*2),ah/(H+rail*2)));
  const ox=12+(aw-W*s)/2,oy=base+(ah-H*s)/2,L=BIL.L;
  L.s=s;L.ox=ox;L.oy=oy;
  ctx.fillStyle='rgba(8,10,8,.82)';ctx.fillRect(0,0,VW,VH);
  // борт, сукно, лузы, отметки
  ctx.fillStyle=C.rail;ctx.beginPath();ctx.roundRect(ox-rail*s,oy-rail*s,(W+rail*2)*s,(H+rail*2)*s,rail*s*.7);ctx.fill();
  ctx.strokeStyle=C.rail_edge;ctx.lineWidth=3;ctx.stroke();
  ctx.fillStyle=C.felt;ctx.fillRect(ox,oy,W*s,H*s);
  ctx.strokeStyle=C.felt_edge;ctx.lineWidth=Math.max(3,r*s*.7);ctx.strokeRect(ox,oy,W*s,H*s);
  for(const q of bilPockets()){ctx.fillStyle=C.pocket;ctx.beginPath();ctx.arc(ox+q[0]*s,oy+q[1]*s,q[2]*s*1.15,0,7);ctx.fill();}
  ctx.strokeStyle=C.spot;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(ox+W*.25*s,oy+r*s);ctx.lineTo(ox+W*.25*s,oy+(H-r)*s);ctx.stroke();
  ctx.fillStyle=C.spot;for(const fx of[.25,.75]){ctx.beginPath();ctx.arc(ox+W*fx*s,oy+H/2*s,2.5,0,7);ctx.fill();}
  // прицел и кий
  const c=BIL.cue,aimOn=BIL.phase==='aim'&&!c.in,mineTurn=BIL.turn===0;
  if(aimOn){
    const g=bilGuide(),cx=ox+c.x*s,cy=oy+c.y*s,ca=Math.cos(BIL.aim),sa=Math.sin(BIL.aim);
    if(mineTurn){                                                                           // подсказка линии удара — только игроку
    ctx.setLineDash([6,6]);ctx.strokeStyle='rgba(255,255,255,.65)';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(cx+ca*r*s,cy+sa*r*s);ctx.lineTo(ox+g.gx*s,oy+g.gy*s);ctx.stroke();ctx.setLineDash([]);
    ctx.strokeStyle='rgba(255,255,255,.8)';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(ox+g.gx*s,oy+g.gy*s,r*s,0,7);ctx.stroke();      // «призрак» битка в точке касания
    if(g.hit){const hx=g.hit.x-g.gx,hy=g.hit.y-g.gy,hl=Math.hypot(hx,hy)||1;                                                         // куда покатится сбитый шар
      ctx.strokeStyle='rgba(255,226,122,.85)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(ox+g.hit.x*s,oy+g.hit.y*s);ctx.lineTo(ox+(g.hit.x+hx/hl*.35)*s,oy+(g.hit.y+hy/hl*.35)*s);ctx.stroke();}}
    const K=D.cue,off=(K.gap_m+r+BIL.power*K.pull_m)*s,len=K.len_m*s,ex=cx-ca*off,ey=cy-sa*off;
    ctx.lineCap='round';
    ctx.strokeStyle='rgba(0,0,0,.3)';ctx.lineWidth=Math.max(4,.022*s);ctx.beginPath();ctx.moveTo(ex+3,ey+4);ctx.lineTo(ex-ca*len+3,ey-sa*len+4);ctx.stroke();
    ctx.strokeStyle=K.butt;ctx.lineWidth=Math.max(4,.022*s);ctx.beginPath();ctx.moveTo(ex-ca*len*.45,ey-sa*len*.45);ctx.lineTo(ex-ca*len,ey-sa*len);ctx.stroke();
    ctx.strokeStyle=K.wood;ctx.lineWidth=Math.max(3,.017*s);ctx.beginPath();ctx.moveTo(ex,ey);ctx.lineTo(ex-ca*len*.45,ey-sa*len*.45);ctx.stroke();
    ctx.strokeStyle=K.tip;ctx.lineWidth=Math.max(3,.017*s);ctx.beginPath();ctx.moveTo(ex,ey);ctx.lineTo(ex-ca*.02*s,ey-sa*.02*s);ctx.stroke();
    ctx.lineCap='butt';}
  for(const b of BIL.balls)bilBall(b,s,ox,oy);
  if(BIL.phase==='place'){                                                  // «биток в руках»: кольцо вокруг битка, красное — сюда нельзя
    ctx.strokeStyle=BIL.placeOk?'rgba(120,255,140,.95)':'rgba(255,90,80,.95)';ctx.lineWidth=2.5;
    ctx.beginPath();ctx.arc(ox+c.x*s,oy+c.y*s,r*s*1.7,0,7);ctx.stroke();}
  // шапка: название, чей ход, кнопки
  ctx.textAlign='left';ctx.font='900 18px system-ui';ctx.fillStyle='#e6d9a8';ctx.fillText('🎱 '+t('bil.title'),16,30);
  if(BIL.phase!=='done'){ctx.textAlign='center';ctx.font='bold 15px system-ui';ctx.fillStyle='#f3f0e8';ctx.fillText(t('bil.turn',{who:bilWho(BIL.turn)}),(VW-barW)/2,30);}
  L.close={x:VW-46,y:8,w:36,h:36};L.reset={x:VW-90,y:8,w:36,h:36};
  for(const[q,ic]of[[L.close,'✕'],[L.reset,'↻']]){ctx.fillStyle='rgba(255,255,255,.12)';ctx.beginPath();ctx.roundRect(q.x,q.y,q.w,q.h,8);ctx.fill();
    ctx.fillStyle='#f3f0e8';ctx.font='bold 20px system-ui';ctx.textAlign='center';ctx.fillText(ic,q.x+q.w/2,q.y+25);}
  // таблички игроков под столом
  const pw=(aw-16)/2,py=base+ah+8;bilPanel(0,12,py,pw,38);bilPanel(1,12+pw+16,py,pw,38);
  // шкала силы
  const bx=VW-barW-8,by=coarse?60:80,bh=VH-by-(coarse?70:60);L.bar={x:bx,y:by,w:barW-8,h:bh};
  ctx.globalAlpha=BIL.phase==='aim'&&mineTurn?1:.35;
  ctx.fillStyle='rgba(255,255,255,.1)';ctx.beginPath();ctx.roundRect(bx,by,barW-8,bh,8);ctx.fill();
  if(BIL.power>0){const hh=bh*BIL.power,gr=ctx.createLinearGradient(0,by+bh,0,by);gr.addColorStop(0,'#5fd35f');gr.addColorStop(.6,'#f0c040');gr.addColorStop(1,'#e0443a');
    ctx.fillStyle=gr;ctx.beginPath();ctx.roundRect(bx,by+bh-hh,barW-8,hh,8);ctx.fill();}
  ctx.strokeStyle='rgba(255,255,255,.5)';ctx.lineWidth=2;ctx.beginPath();ctx.roundRect(bx,by,barW-8,bh,8);ctx.stroke();
  ctx.fillStyle='#f3f0e8';ctx.font='bold 13px system-ui';ctx.textAlign='center';ctx.fillText(t('bil.power'),bx+(barW-8)/2,by-8);
  ctx.globalAlpha=1;
  // подсказка и сообщение
  ctx.font='13px system-ui';ctx.fillStyle='rgba(243,240,232,.75)';ctx.textAlign='center';
  ctx.fillText(t(BIL.phase==='done'||mineTurn?(BIL.phase==='place'?(coarse?'bil.place_touch':'bil.place'):coarse?'bil.help_touch':'bil.help'):'bil.wait'),(VW-barW)/2,VH-8);
  if(BIL.msg&&BIL.msgT>0){ctx.globalAlpha=Math.min(1,BIL.msgT);ctx.font='900 22px system-ui';const mx=(VW-barW)/2,my=oy+H*s/2;
    ctx.fillStyle='rgba(0,0,0,.55)';const mw=Math.min(aw,ctx.measureText(BIL.msg).width+36);ctx.beginPath();ctx.roundRect(mx-mw/2,my-24,mw,40,10);ctx.fill();
    ctx.fillStyle='#ffe27a';ctx.fillText(BIL.msg,mx,my+5,aw-20);ctx.globalAlpha=1;}
  ctx.textAlign='left';}
