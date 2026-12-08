// «Район 404» — миссии парамедика (Tab в скорой).
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ПАРАМЕДИК ----------
// Как в GTA: уровень L — L пострадавших лежат на тротуарах вокруг. Подъезжаешь, встаёшь — пострадавший поднимается и идёт
// к задним дверям. В скорую влезает PARA.cap человек; везёшь в ЛЮБУЮ больницу (ближайшая — на стрелке), встаёшь у входа — сдал.
// Время общее на уровень: в начале — дорога до ближайшего, за каждого подобранного — дорога от него до ближайшей больницы и бонус.
// Аварии с людьми внутри отнимают время. Время вышло, пострадавший погиб, скорая сгорела или брошена — смена окончена.
// Награда после уровня — data/jobs.json › rewards (выдаёт js/missions/registry.js). Числа — data/jobs.json › paramedic.
// Смена зарегистрирована в конце файла (registerShift): Tab, кнопка, HUD, стрелки и подсказка — общие, из registry.js.
let para=null,paraHinted=null;
const isAmbulance=c=>!!(c&&c.type===PARA.vehicle&&!c.dead&&c.burnT<0);
const paraDone=()=>para&&para.L>1?' · '+t('paramedic.levels_done',{n:para.L-1}):'';
const fmtTime=s=>(s/60|0)+':'+String(Math.max(0,s)%60|0).padStart(2,'0');
function paraSpawnPatient(){
  for(let i=0;i<6;i++){
    const r=spawnRoadPos(PARA.spawn[0],PARA.spawn[1])||spawnRoadPos(PARA.spawn[0]*.5,PARA.spawn[1]*1.6);if(!r)continue;
    const s=sidewalkNear(r.x,r.y);if(solidCircle(s.x,s.y,7)||peds.some(q=>q.patient&&Math.hypot(q.x-s.x,q.y-s.y)<PARA.spawn[0]))continue;
    const p=mkPed(s.x,s.y);Object.assign(p,{patient:true,walk:false,a:R()*7});peds.push(p);return p;}
  return null;
}
function paraLevel(){
  const L=para.L,list=[];
  for(let i=0;i<L;i++){const p=paraSpawnPatient();if(p)list.push(p);}
  if(!list.length){para.retry=1;return;}
  const c=player.car||para.car,d=Math.min(...list.map(p=>Math.hypot(p.x-c.x,p.y-c.y)));
  Object.assign(para,{wait:list,aboard:[],need:list.length,saved:0,T:PARA.start+d*PARA.perM,retry:0,hp:para.car.hp});
  toast(t('paramedic.level_start',{level:L,patients:t('paramedic.patients',{n:list.length})}),'#ff8a9a',3);
}
// пострадавший выходит у задней двери (сдали в больницу или смена сорвалась)
function paraUnload(c,p,i,flee){
  const k=c.people.indexOf(p);if(k<0)return;          // сгорел вместе со скорой
  const ca=Math.cos(c.a),sa=Math.sin(c.a),bx=c.x-ca*(c.spec.w/2+8),by=c.y-sa*(c.spec.w/2+8),x=bx-sa*(i-1)*9,y=by+ca*(i-1)*9,wall=solidCircle(x,y,7);
  carOut(c,k,wall?bx:x,wall?by:y,true);exitFx(c,p,k,{s:1,row:0,rear:true});if(flee){p.flee=3;p.fx=c.x;p.fy=c.y;}
}
function paraEnd(msg,col){
  if(!para)return;
  for(const p of para.wait||[])if(!p.dead){p.patient=false;p.walk=false;p.e=-1;}     // кто ждал — встаёт и уходит сам
  (para.aboard||[]).forEach((p,i)=>paraUnload(para.car,p,i,true));
  para.car.siren=para.car.sirenUser=false;para=null;
  if(msg){toast(msg,col||'#ccc',2.6);saveAuto('job');}   // смена окончена — автосохранение (save.js)
}
function paraFail(msg){paraEnd(msg+paraDone(),'#ff6b6b');}
function togglePara(){                               // Tab / кнопка ПАРАМЕДИК
  if(state!=='play')return;
  if(para){paraEnd(t('paramedic.over')+paraDone(),'#ccc');return;}
  if(!isAmbulance(drivenCar())){toast(t('paramedic.only_ambulance'),'#ccc',1.4);return;}
  paraHinted=player.car;
  para={L:1,car:player.car,retry:.8,back:PARA.back,wait:[],aboard:[],need:0,saved:0,paid:0,T:0};
  toast(t('paramedic.started'),'#ff8a9a',2.2);
}
// пострадавший идёт к задним дверям; пока скорая не рядом — лежит (ходьбу двигает updPara)
function updPatient(p,k){p.up=false;}
function updPara(){
  const c=drivenCar();
  if(!para){if(isAmbulance(c)&&paraHinted!==c){paraHinted=c;toast(t(isCoarse()?'paramedic.hint_touch':'paramedic.hint_keys'),'#ff8a9a',3);}
    if(!c)paraHinted=null;return;}
  const A=para.car;
  if(A.dead||A.burnT>0||A.sink||!cars.includes(A)){paraFail(t('paramedic.car_lost'));return;}
  if(c!==A){A.siren=A.sirenUser=false;para.sirenInit=false;para.back-=dt;if(para.back<=0)paraFail(t('paramedic.abandoned'));return;}
  para.back=PARA.back;if(!para.sirenInit){para.sirenInit=true;A.siren=A.sirenUser=true;}   // на задании мигалки включаются сами (игрок может выключить по Shift)
  if(para.retry>0){para.retry-=dt;if(para.retry<=0)paraLevel();return;}
  // аварии трясут пострадавших — минус время
  if(A.hp<para.hp){const dh=para.hp-A.hp;if(para.aboard.length){para.T-=dh*PARA.crash;if(dh>4)toast(t('paramedic.crash',{n:Math.round(dh*PARA.crash)}),'#ffb27a',1.3);}}
  para.hp=A.hp;
  para.T-=dt;
  if(para.T<=0){paraFail(t('paramedic.timeout'));return;}
  const sp=Math.hypot(A.vx,A.vy),ca=Math.cos(A.a),sa=Math.sin(A.a),full=para.aboard.length>=PARA.cap;
  // подбираем: стоим рядом — пострадавший идёт к задним дверям
  const bx=A.x-ca*(A.spec.w/2+6),by=A.y-sa*(A.spec.w/2+6);
  for(const p of para.wait){
    const d=Math.hypot(p.x-A.x,p.y-A.y);
    if(d<PARA.board&&sp<.9&&!full&&stars()<2){
      const ex=bx-p.x,ey=by-p.y,e=Math.hypot(ex,ey);
      if(e<8){paraBoard(p);return;}
      if(e<30)kickRear(A,.5);                                              // подходит — двери распахиваются
      if(!p.walk){p.walk=true;p.step=0;}
      const st=Math.min(.9*FOOT*dt*60,e);moveCircle(p,ex/e*st,ey/e*st,4.5);p.a=Math.atan2(ey,ex);p.step+=dt*8*FOOT;
    }else{if(p.walk&&d>PARA.board*1.4)p.walk=false;                       // уехали — снова ложится
      if(d<PARA.board&&toastT<=0){if(full)toast(t('paramedic.full'),'#ffb27a',1.4);else if(stars()>=2)toast(t('paramedic.wont_board'),'#ffb27a',1.4);}}
  }
  // сдаём в любую больницу: стоим у входа
  if(para.aboard.length&&sp<1.2){const h=nearestHospital(A.x,A.y);if(Math.hypot(h.x-A.x,h.y-A.y)<PARA.hosp)paraDeliver(A);}
}
function paraBoard(p){
  p.patient=false;p.walk=false;p.rider=true;const seat=pedBoard(para.car,p,1);boardFx(para.car,p,{seat,rear:true});   // забирается через задние двери
  kickRear(para.car);para.wait=para.wait.filter(q=>q!==p);para.aboard.push(p);
  const h=nearestHospital(p.x,p.y),add=PARA.bonus+Math.hypot(h.x-p.x,h.y-p.y)*PARA.perM;para.T+=add;
  toast(t('paramedic.boarded',{n:para.aboard.length,cap:PARA.cap,s:Math.round(add)}),'#ff8a9a',2);
}
function paraDeliver(A){
  const n=para.aboard.length,done=para.saved+n>=para.need,
    pay=done?levelReward(para.L)-para.paid:Math.round(levelReward(para.L)*n/para.need);   // награда уровня делится по доставленным; остаток — с последним
  para.paid+=pay;
  kickRear(A,BOARD.rearStay*1.5);para.aboard.forEach((p,i)=>paraUnload(A,p,i,false));para.aboard=[];
  para.saved+=n;money+=pay;addFloat(A.x,A.y-20,'+$'+pay,'#6dff8a');
  if(para.saved<para.need){toast(t('paramedic.delivered',{n:pay,left:para.need-para.saved}),'#9fe39f',2.4);return;}
  toast(t('paramedic.level_done',{level:para.L,n:levelReward(para.L)}),'#6dff8a',3.2);
  para.retry=shiftLevelDone('paramedic',para.L)?8:3.5;   // выдали награду — больше времени прочитать надпись
  para.L++;para.paid=0;
}
// цели для стрелок, миникарты и большой карты: лежащие пострадавшие; есть кто внутри — ещё ближайшая больница
function paraTargets(){
  if(!para||para.retry>0)return[];
  const T=para.wait.filter(p=>!p.dead).map(p=>({x:p.x,y:p.y,col:'#ff5a7a',label:t('paramedic.patient_marker'),pin:t('paramedic.patient_pin'),patient:true}));
  if(para.aboard.length){const A=player.car||para.car,h=nearestHospital(A.x,A.y);T.unshift({x:h.x,y:h.y,col:'#4dc3ff',label:t('paramedic.hospital_marker'),pin:t('map.hospital'),hosp:true,marker:true});}
  return T;
}
function paraHud(){
  let s=t('paramedic.hud',{n:para.L}),col='#ff8a9a';
  if(para.retry>0)s+=' · '+(player.car===para.car?t('paramedic.waiting'):t('paramedic.return',{n:Math.ceil(para.back)}));
  else{s+=' · '+t('paramedic.status',{aboard:para.aboard.length,cap:PARA.cap,left:para.need-para.saved})+' · '+fmtTime(para.T);if(para.T<15&&(time*4|0)%2)col='#ff6b6b';}
  if(player.car!==para.car&&(time*4|0)%2)col='#ff6b6b';
  return[s,col];
}
function paraHint(){
  if(para)return player.car!==para.car?'para_return':para.retry>0?'para_wait':para.aboard.length>=PARA.cap||para.aboard.length&&!para.wait.length?'para_hospital':para.aboard.length?'para_more':'para_pickup';
  return isAmbulance(drivenCar())?(isCoarse()?'para_touch':'para_keys'):'';
}
// пострадавший лежит на тротуаре (не путать с трупом: без крови, рядом аптечный крест)
function drawPatient(p){
  drawPed({x:p.x,y:p.y,a:p.a,dead:true},p.shirt,p.skin);
  const b=.5+Math.sin(time*5)*.5;ctx.fillStyle=`rgba(255,70,90,${.25+b*.25})`;ctx.beginPath();ctx.arc(p.x,p.y,14,0,7);ctx.fill();
}
// над пострадавшими — красный крест (после света: виден и ночью)
function drawParaPointers(){
  if(!para||para.retry>0)return;
  for(const p of para.wait){if(p.dead)continue;const y=p.y-24+Math.sin(time*6)*3;
    ctx.fillStyle='#fff';ctx.strokeStyle='#000';ctx.lineWidth=1.5;rr(p.x-7,y-7,14,14,3);ctx.fill();ctx.stroke();
    ctx.fillStyle='#e8233a';ctx.fillRect(p.x-5,y-1.6,10,3.2);ctx.fillRect(p.x-1.6,y-5,3.2,10);}
}
// у каждой больницы у тротуара стоит пустая скорая — можно сесть и начать смену. Угнали или разбили —
// новая появляется, когда игрок далеко (как машины у участка, population.js › stationCars)
let HOSP_PARK=null;
function hospitalCars(force){
  if(!HOSP_PARK)HOSP_PARK=HOSPITALS.map(h=>{const e=EDGES[h.e],sp=SPECS[PARA.vehicle];let first=null;   // у входа, но не на месте уже стоящих машин (у главной — стартовые)
    for(const sd of[h.side,-h.side])for(const ds of[-UM(36),UM(36),-UM(80),UM(80),0,-UM(130),UM(130)]){
      const o=sd*(e.hw+sp.h/2+1),p=pointAt(e,clamp(h.s+ds,e.ta+sp.w/2,e.len-e.tb-sp.w/2)),q={x:p[0]-p[3]*o,y:p[1]+p[2]*o,a:Math.atan2(p[3],p[2])+(sd<0?PI:0)};
      if(!first)first=q;if(!cars.some(c=>Math.hypot(c.x-q.x,c.y-q.y)<(c.spec.w+sp.w)/2+4))return q;}
    return first;});
  HOSP_PARK.forEach((st,i)=>{
    if(cars.some(c=>c.hospCar===i&&!c.dead))return;
    if(!force&&Math.hypot(st.x-player.x,st.y-player.y)<900)return;
    if(Math.hypot(st.x-player.x,st.y-player.y)>1700)return;          // далеко — не держим (population всё равно уберёт)
    if(cars.some(c=>Math.hypot(c.x-st.x,c.y-st.y)<SPECS[PARA.vehicle].w*.8))return;
    const c=makeCar(PARA.vehicle,st.x,st.y,st.a,null);c.hospCar=i;cars.push(c);});
}
registerShift({id:'paramedic',car:isAmbulance,color:'rgba(200,40,50,.65)',
  active:()=>!!para,toggle:togglePara,stop:paraEnd,tick:updPara,hud:paraHud,label:()=>t('buttons.paramedic'),
  hint:paraHint,targets:paraTargets,pointers:drawParaPointers,spawnCars:hospitalCars,
  mapPins:()=>paraTargets().filter(g=>!g.hosp).map(g=>({x:g.x,y:g.y,kind:'patient'})),returnCar:()=>para.car,
  victimDied:p=>{if(p.patient&&para&&para.wait.includes(p))paraFail(t('paramedic.patient_died'));}});
