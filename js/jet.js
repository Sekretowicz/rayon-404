// «Район 404» — истребитель (прототип — МиГ-29): разбег и взлёт, полёт над всем, посадка с пробегом, звук двигателей, рисование.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ИСТРЕБИТЕЛЬ ----------
// Самолёт — та же воздушная машина, что вертолёт (запись в vehicles.json с блоком heli): высота c.alt 0..1, пушка и ракеты, тень,
// «в воздухе» (heliAir) без столкновений, рисуется поверх домов — всё это общее с heli.js. Своё (блок jet): он не висит.
//  • На земле разгоняется W (S — колёсные тормоза), руль работает от скорости. Дошёл до takeoff_kmh — сам задирает нос, набирает
//    высоту (heli.climb_s); пока высота ниже lift_off, он ещё «у земли»: бьётся о дома, воду и машины.
//  • В воздухе не медленнее stall_kmh: без газа и тормоза сам приходит к cruise_kmh, W — форсаж (быстрее), S — воздушный тормоз.
//  • F в воздухе — заход на посадку (замедляется до land_kmh и снижается за heli.descend_s), F ещё раз — уход на второй круг.
//    Коснулся земли — пробег, S тормозит, у остановки F — выйти. Сел на дом или воду — разбился (урон от скорости удара).
//  • Мышь: нос следует за курсором (как у вертолёта), A / D и стрелки поворачивают сами. ЛКМ / Пробел — пушка, ПКМ / X — ракеты.
// Стоянка — на территории первой военной части, на свободной полосе нужной длины (jet.strip_m); рядом с вертолётной площадкой не ставится.
const JET_GUN={x:50,y:-9};                          // пушка в наплыве левого крыла (px от центра вдоль самолёта и вбок) — оттуда вылетают снаряды и вспышка
const JET_PYL={x:-6,y:25};                          // подвески ракет под крыльями
let jetPadSpot;
const jetKmh=v=>v*60/(PXM/WS)*3.6;                 // px/кадр → км/ч по спидометру этой карты (как в hud.js)
const jetCar=()=>{const c=heliCar();return c&&c.spec.jet?c:null;};
// камера: с высотой отъезжает, на большой скорости — ещё дальше
const jetZoom=c=>1-(.4+.3*Math.min(1,Math.hypot(c.vx,c.vy)/c.spec.max))*(c.alt||0);

// ---------- ЗЕМЛЯ ПОД САМОЛЁТОМ ----------
// нельзя ничего, кроме земли и асфальта (дом, вода, стена, эстакада метро, край карты — нельзя): нос, хвост, центр и концы крыльев
function jetBad(c,x,y,a){
  const ca=Math.cos(a),sa=Math.sin(a),hw=c.spec.w/2*.92,hh=c.spec.h/2*.6;
  for(const[u,v]of[[1,0],[-.8,0],[0,0],[.2,1],[.2,-1],[-.3,.6],[-.3,-.6]]){const lx=u*hw,ly=v*hh,px=x+ca*lx-sa*ly,py=y+sa*lx+ca*ly,m=maskAt(px,py);
    if(m!==0&&m!==4||!inBound(px,py)||heliMetroGap(px,py)<0)return true;}
  return false;
}
// сколько свободно впереди от точки (x,y) вдоль курса a: шагом 20 px, по оси и под концами крыльев; до max
function jetRun(sp,x,y,a,max){
  const ca=Math.cos(a),sa=Math.sin(a);let n=0;
  for(let d=sp.w/2;d<=max;d+=20){
    for(const v of[-34,0,34]){const px=x+ca*d-sa*v,py=y+sa*d+ca*v,m=maskAt(px,py);if(m!==0&&m!==4||!inBound(px,py))return n;}
    n=d;}
  return n;
}
// заход на посадку: хватит ли впереди земли на снижение и пробег (грубо: снижение — полсекунды до касания, пробег — v²/2·тормоз)
function jetStripAhead(c){
  const J=c.spec.jet,H=c.spec.heli,v=Math.max(Math.hypot(c.vx,c.vy),J.land),ca=Math.cos(c.a),sa=Math.sin(c.a);
  const d0=Math.max(0,v*60*H.descend*.5-c.alt*0),d1=d0+J.land*J.land/(2*c.spec.brake)+c.spec.w;
  for(let d=d0;d<=d1;d+=25)if(jetBad(c,c.x+ca*d,c.y+sa*d,c.a))return false;
  return true;
}
// F за штурвалом: в воздухе — заход на посадку / уход на второй круг (true); на земле — false, выходим как из машины
function jetKey(c){
  if((c.alt||0)<=0)return false;
  c.landing=!c.landing;
  if(!c.landing)toast(t('toast.jet_goaround'),'#9ecbff',1.6);
  else toast(t(jetStripAhead(c)?'toast.jet_landing':'toast.jet_no_strip'),jetStripAhead(c)?'#9ecbff':'#ffb27a',2.4);
  return true;
}

// ---------- ФИЗИКА ----------
function jetPhysics(c,thr,steer,k){
  const H=c.spec.heli,J=c.spec.jet,s=c.spec,pilot=c===drivenCar()&&state==='play'&&!c.dead;
  c.alt=c.alt||0;c.rpm=c.rpm||0;c.ab=c.ab||0;
  if(pilot&&!c.flown&&!(c.frozen>0)){c.flown=true;c.landing=false;toast(t('toast.jet_controls'),'#ffd23a',4.5);if(c.rpm<.05)sfxJetStart();}
  if(!pilot)c.flown=false;
  // двигатели: запускаются, пока игрок внутри; после выхода — глохнут
  const run=pilot&&!(c.frozen>0);
  c.rpm=run?Math.min(1,c.rpm+dt/H.spoolUp):Math.max(0,c.rpm-dt/H.spoolDown);
  const ready=c.rpm>=.9&&run;
  const ca=Math.cos(c.a),sa=Math.sin(c.a);
  let fw=Math.max(0,c.vx*ca+c.vy*sa);                    // скорость вдоль курса: боковой снос на колёсах и в воздухе гасится сразу
  const grounded=c.alt<=0,airborne=c.alt>0;
  // тяга и тормоза
  if(c.dead){fw*=Math.pow(grounded?.96:.995,k);}
  else if(ready){
    if(thr>0)fw+=s.acc*thr*(airborne?J.burn:1)*k;
    else if(thr<0)fw-=(airborne?s.acc*1.6:s.brake)*(-thr)*k;
    else if(airborne&&!c.landing)fw+=(J.cruise-fw)*.012*k;       // без газа — к крейсерской
    else if(grounded)fw-=s.brake*.3*k;                            // на земле без газа — лёгкое торможение (щитки, парашют): пробег не бесконечный
    if(c.landing)fw-=Math.max(0,fw-J.land)*.025*k;                // заход: гасим до посадочной
  }else if(grounded)fw*=Math.pow(.9,k);                           // двигатели не запущены (или брошен) — катится и встаёт
  if(grounded)fw*=Math.pow(s.coast,k);                            // сопротивление качения
  fw=clamp(fw,0,s.max);
  if(airborne&&!c.dead)fw=Math.max(fw,c.landing?J.land*.9:J.stall);   // ниже не замедлиться: в воздухе не висит
  // высота
  if(c.dead){c.alt=Math.max(0,c.alt-dt*.8);}
  else if(c.landing){
    c.alt=Math.max(0,c.alt-dt/H.descend);
    if(c.alt<=0){c.landing=false;sfxJetTouch(fw);}                // коснулся: дальше обычный пробег
  }else if(grounded){
    if(ready&&thr>0&&fw>=J.takeoff){c.alt=dt/H.climb;sfxJetLift();}        // скорость отрыва — нос вверх
  }else c.alt=Math.min(1,c.alt+dt/H.climb);
  // руль: на земле — от скорости (носовое колесо), в воздухе — на большой скорости вираж шире
  const ms=pilot&&CMD.mouse;
  if(pilot&&ms&&!steer){
    const{wx,wy}=CMD,d=angDiff(Math.atan2(wy-c.y,wx-c.x),c.a);
    if(Math.hypot(wx-c.x,wy-c.y)>60)steer=clamp(d*2.5,-1,1);}
  if(!pilot||c.dead)steer=0;
  c.st=(c.st||0)+(steer-(c.st||0))*Math.min(1,s.steer*k);
  const eff=airborne?.55+.45*(1-fw/s.max):Math.min(1,fw/(J.takeoff*.35))*.8;
  c.a+=c.st*s.turn*eff*k;
  c.bank=(c.bank||0)+((airborne?c.st*eff/.8:0)-(c.bank||0))*Math.min(1,dt*4);   // корпус кренится на вираже
  c.ab+=(((ready&&thr>0)?1:0)-c.ab)*Math.min(1,dt*3);                            // форсаж для рисунка и звука
  const ca2=Math.cos(c.a),sa2=Math.sin(c.a);
  c.vx=ca2*fw;c.vy=sa2*fw;
  // движение: у земли бьётся обо всё, выше lift_off летит над домами и водой
  const nx=c.x+c.vx*k,ny=c.y+c.vy*k;
  if(!heliAir(c)&&fw>.05&&jetBad(c,nx,ny,c.a)){
    const hit=fw;c.vx=c.vy=0;
    if(!c.dead){damageCar(c,hit*J.crash,c===player.car,'collision');
      puff(nx,ny,'#ffd27a',6,4,.4,3);puff(nx,ny,'#555',4,2,.9,6);shake=Math.min(14,hit*1.4);carCrashSfx(c,nx,ny,hit);}
  }else{c.x=clamp(nx,20,W-20);c.y=clamp(ny,20,W-20);}
  // белый след крыльев на скорости и высоте
  if(heliAir(c)&&c.alt>.6&&fw>J.cruise*1.05&&R()<.55*k&&!c.dead){
    const L=heliScale(c);for(const sd of[-1,1]){const px=c.x+ca2*-16*L-sa2*sd*52*L,py=c.y+sa2*-16*L+ca2*sd*52*L;puff(px,py,'#eef3f6',1,.2,1.5,3.5);}}
  c.flash=Math.max(0,(c.flash||0)-dt);
}

// ---------- СТОЯНКА У ВОЕННОЙ ЧАСТИ ----------
// место на территории первой части и курс, при котором впереди свободная полоса на strip_m: из подходящих — с самой длинной
// полосой (до 1.5 длины), при равных — поближе к середине части; ищется один раз
function jetPad(){
  if(jetPadSpot!==undefined)return jetPadSpot;
  jetPadSpot=null;const id=Object.keys(SPECS).find(k=>SPECS[k].jet);
  if(!id||!BASES.length)return null;
  const sp=SPECS[id],need=sp.jet.strip,b=BASES[0],hp=heliPad(),g={spec:sp},cx=(b.x0+b.x1)/2,cy=(b.y0+b.y1)/2;
  let best=null;
  for(let k=0;k<8;k++){const a=k*PI/4;
    for(let x=b.x0+60;x<=b.x1-60;x+=60)for(let y=b.y0+60;y<=b.y1-60;y+=60){
      if(!inBase(b,x,y)||hp&&Math.hypot(x-hp.x,y-hp.y)<300)continue;
      const r=jetRun(sp,x,y,a,need*1.5);if(r<need)continue;
      const key=Math.min(r,need*1.5)*10-Math.hypot(x-cx,y-cy)*.05;
      if(best&&key<=best.key)continue;
      if(heliSpotOk(g,x,y,a,false))best={x,y,a,key,type:id};}}
  jetPadSpot=best;return best;
}
// игрок недалеко от части, а самолёта на стоянке нет (угнали, разбили) — новый, пока его не видно
function jetPadLife(){
  const P=jetPad();if(!P)return;
  const d=Math.hypot(P.x-player.x,P.y-player.y);
  if(d>2200||cars.some(c=>c.spec.jet&&!c.dead&&Math.hypot(c.x-P.x,c.y-P.y)<300))return;
  if(d<700&&P.spawned)return;
  const g={spec:SPECS[P.type]};if(!heliSpotOk(g,P.x,P.y,P.a,false))return;
  cars.push(makeCar(P.type,P.x,P.y,P.a,null));P.spawned=true;
}
// dev: на стоянку у части, игрок — в кабину (если нет части — рядом с игроком на свободном месте)
function devJet(){
  const id=Object.keys(SPECS).find(k=>SPECS[k].jet);if(!id)return;
  const P=jetPad();let c=P&&cars.find(o=>o.spec.jet&&!o.dead&&Math.hypot(o.x-P.x,o.y-P.y)<300);
  if(!c){const at=P||{x:player.x,y:player.y,a:player.a};c=makeCar(id,at.x,at.y,at.a,null);cars.push(c);}
  if(DEV.drive&&state==='play'){if(player.car){player.car.driver=null;player.car=null;}
    c.driver='player';player.car=c;player.x=c.x;player.y=c.y;carName=c.spec.name;carNameT=2.2;}
  else toast(c.spec.name,'#c9a6ff',1.2);
}

// ---------- ЗВУК ----------
// Двигатели синтезируются на ходу (Web Audio, без файлов): вой компрессора (тон растёт с оборотами), рёв реактивной струи
// (шум через полосу, шире и громче с тягой), низкий гул форсажа и потрескивание. Звучит самый громкий самолёт рядом.
let JSND=null;
function jetSndInit(){
  audio();const ac=AC,now=ac.currentTime,n=ac.sampleRate*2|0,buf=ac.createBuffer(1,n,ac.sampleRate),d=buf.getChannelData(0);
  for(let i=0;i<n;i++)d[i]=FR()*2-1;
  const noise=()=>{const s=ac.createBufferSource();s.buffer=buf;s.loop=true;s.start(now,FR()*1.5);return s;};
  const filt=(type,f,q)=>{const x=ac.createBiquadFilter();x.type=type;x.frequency.value=f;x.Q.value=q;return x;};
  const gain=v=>{const g=ac.createGain();g.gain.value=v;return g;};
  const out=gain(0);out.connect(ac.destination);
  const w1=ac.createOscillator(),w2=ac.createOscillator(),wg=gain(0),wF=filt('bandpass',2400,.8);w1.type='sawtooth';w2.type='triangle';   // вой компрессоров
  w1.connect(wF);w2.connect(wF);wF.connect(wg);wg.connect(out);w1.start(now);w2.start(now);
  const jF=filt('bandpass',900,.6),jg=gain(0);noise().connect(jF);jF.connect(jg);jg.connect(out);                          // рёв струи
  const rF=filt('lowpass',130,.7),rg=gain(0);noise().connect(rF);rF.connect(rg);rg.connect(out);                          // гул форсажа
  const cF=filt('highpass',3500,.5),cg=gain(0);noise().connect(cF);cF.connect(cg);cg.connect(out);                         // свист
  JSND={out,w1,w2,wg,jF,jg,rg,cg};
}
function jetSound(){
  let h=null,hv=0;
  for(const c of cars)if(c.spec.jet&&(c.rpm||0)>.01){const v=(c===player.car?1:sfxVol(c.x,c.y,2600,0))*Math.min(1,c.rpm*4);if(v>hv){hv=v;h=c;}}
  if(!h&&!JSND)return;
  try{if(!JSND)jetSndInit();
    const S=JSND,T=AC.currentTime,set=(p,v,tc=.08)=>p.setTargetAtTime(v,T,tc);
    if(!h||state==='menu'){set(S.out.gain,0,.2);return;}
    const r=h.rpm,ab=h.ab||0,spd=Math.min(1,Math.hypot(h.vx,h.vy)/h.spec.max),pw=clamp(.25+spd*.3+ab*.45,0,1);   // тяга: скорость и форсаж
    set(S.w1.frequency,260+2300*r*(.7+.3*pw));set(S.w2.frequency,(260+2300*r*(.7+.3*pw))*1.5+5);
    set(S.wg.gain,.05*Math.min(1,r*2.5)*(1-.4*ab));
    set(S.jF.frequency,420+1500*pw*r);set(S.jg.gain,.8*r*r*(.25+pw*.9));
    set(S.rg.gain,.6*r*(.3+ab*.8));set(S.cg.gain,.18*r*r*pw);
    set(S.out.gain,hv*.42,.15);
  }catch(_){}
}
function sfxJetStart(){   // запуск: щелчки, стартёр и нарастающий свист
  try{audio();const t0=AC.currentTime+.01,out=crunchOut(.5);
    for(let i=0;i<3;i++)noiseHit(t0+i*.2,.05,'highpass',3000,3000,.8,.35,out);
    const o=AC.createOscillator(),f=AC.createBiquadFilter(),g=AC.createGain();o.type='sawtooth';f.type='lowpass';f.frequency.value=1400;
    o.frequency.setValueAtTime(90,t0);o.frequency.exponentialRampToValueAtTime(900,t0+2.3);
    g.gain.setValueAtTime(.0001,t0);g.gain.exponentialRampToValueAtTime(.2,t0+.6);g.gain.exponentialRampToValueAtTime(.0001,t0+2.7);
    o.connect(f);f.connect(g);g.connect(out);o.start(t0);o.stop(t0+2.8);}catch(_){}
}
function sfxJetLift(){    // отрыв: короткий хлопок форсажа
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(.55);toneHit(t0,.4,'sine',90,40,.7,out);noiseHit(t0,.6,'lowpass',1800,200,.8,.6,out);}catch(_){}
}
function sfxJetTouch(v=0){ // касание полосы: удар шасси и взвизг покрышек
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(.6),q=clamp(v/6,.3,1);toneHit(t0,.35,'sine',85,38,.9*q,out);noiseHit(t0,.25,'lowpass',700,90,.7,.5*q,out);
    noiseHit(t0+.03,.5,'bandpass',2600,1500,1.6,.22*q,out);}catch(_){}
}

// ---------- РИСОВАНИЕ ----------
// МиГ-29 сверху: серый корпус, двойное оперение (на виде сверху — две узкие полоски по бокам хвоста), воздухозаборники под наплывами
// крыльев, пузырь фонаря, два сопла с форсажем, красные звёзды на крыльях. Перед — +x; контекст уже в центре и повёрнут (drawCar).
// Размах 114 px (11,4 м), длина 173 px (17,3 м): рисунок целиком влезает в w × h.
function jetWing(sd){          // правое (sd=1) или левое (sd=-1) крыло с наплывом
  ctx.moveTo(52,sd*7);ctx.lineTo(34,sd*12.5);ctx.lineTo(-14,sd*56.5);ctx.lineTo(-30,sd*56.5);ctx.lineTo(-47,sd*17);ctx.lineTo(-47,sd*8);ctx.closePath();
}
function jetStab(sd){          // стабилизатор
  ctx.moveTo(-56,sd*12);ctx.lineTo(-74,sd*31);ctx.lineTo(-88,sd*31);ctx.lineTo(-86,sd*12);ctx.closePath();
}
function jetBody(){            // фюзеляж: радиопрозрачный нос, кабина, широкая средняя часть над двигателями, сопла
  ctx.moveTo(88,0);ctx.lineTo(76,-3);ctx.lineTo(58,-6.5);ctx.lineTo(38,-9.5);ctx.lineTo(12,-13);ctx.lineTo(-20,-15);ctx.lineTo(-62,-15);
  ctx.lineTo(-84,-12);ctx.lineTo(-86,-11);ctx.lineTo(-86,11);ctx.lineTo(-84,12);ctx.lineTo(-62,15);ctx.lineTo(-20,15);ctx.lineTo(12,13);
  ctx.lineTo(38,9.5);ctx.lineTo(58,6.5);ctx.lineTo(76,3);ctx.closePath();
}
function jetShape(){           // силуэт для тени
  ctx.beginPath();jetBody();jetWing(1);jetWing(-1);jetStab(1);jetStab(-1);
  ctx.rect(-84,-20,28,5.5);ctx.rect(-84,14.5,28,5.5);
}
function jetStar(x,y,r){       // красная звезда в белой окантовке, вершина — вперёд
  const pt=(rr,i)=>[x+Math.cos(i*PI/5)*rr,y+Math.sin(i*PI/5)*rr];
  ctx.beginPath();for(let i=0;i<10;i++){const p=pt(i%2?r*.42:r,i);ctx.lineTo(p[0],p[1]);}ctx.closePath();
  ctx.fillStyle='#c4231c';ctx.fill();ctx.strokeStyle='rgba(245,242,230,.95)';ctx.lineWidth=1.3;ctx.stroke();
}
function drawJetCar(c,w,h){
  const alt=c.alt||0,sc=heliScale(c),dead=c.dead,rpm=c.rpm||0,ab=c.ab||0;
  const body=dead?'#2a2927':c.col,dk=dead?'#1c1b1a':c.col2,lt=dead?'#33302e':shade(c.col,.16),dd=dead?'#151413':shade(c.col2,-.22);
  // тень: на земле — рядом, с высотой уезжает от солнца (мировой вектор → в оси самолёта)
  {const off=4+(c.spec.heli?alt*c.spec.heli.shadow:0),wx=SUN.dx*off,wy=SUN.dy*off,ca=Math.cos(c.a),sa=Math.sin(c.a);
    ctx.save();ctx.translate(wx*ca+wy*sa,-wx*sa+wy*ca);ctx.scale(sc,sc);ctx.fillStyle='rgba(0,0,0,'+(.38-alt*.16)+')';jetShape();ctx.fill();ctx.restore();}
  // крен на вираже: корпус сжимается поперёк
  const bk=(c.bank||0)*(c.spec.heli?c.spec.heli.roll.bank:0);
  ctx.save();ctx.translate(0,Math.sin(bk)*8);ctx.scale(sc,sc*Math.cos(bk));
  // шасси (убирается, едва оторвался): колёса основных стоек и носовой
  if(alt<.2){ctx.fillStyle='#121212';ctx.fillRect(-14,-17,10,4);ctx.fillRect(-14,13,10,4);ctx.fillRect(40,-1.6,6,3.2);}
  // ракеты под крыльями: по 3 на сторону (число — c.rk из heli.js); торчат носом и хвостом из-под крыла
  if(!dead){const ammo=c.spec.heli.rockets.ammo,rk=c.rk??ammo,per=ammo/2;
    for(const sd of[-1,1]){const n=Math.round((sd<0?Math.ceil(rk/2):Math.floor(rk/2))*3/per);
      for(let i=0;i<n;i++){const y=sd*(JET_PYL.y-3+i*4.4);
        ctx.fillStyle='#d6d9d2';rr(-24,y-1.1,30,2.2,1);ctx.fill();ctx.fillStyle='#8f948a';ctx.fillRect(-24,y-1.8,3,3.6);ctx.fillStyle='#b83a2c';ctx.fillRect(4.5,y-1.1,2.3,2.2);}}}
  // стабилизаторы и оперение
  ctx.fillStyle=dk;ctx.beginPath();jetStab(1);jetStab(-1);ctx.fill();
  ctx.fillStyle=dd;ctx.fillRect(-84,-20,28,3.2);ctx.fillRect(-84,16.8,28,3.2);ctx.fillStyle=lt;ctx.fillRect(-84,-17,28,1.2);ctx.fillRect(-84,15.8,28,1.2);   // двойной киль: полоски по бокам хвоста
  if(!dead&&rpm>.05){ctx.fillStyle='#c4231c';ctx.fillRect(-60,-19.2,3.2,1.8);ctx.fillRect(-60,17.4,3.2,1.8);}
  // сопла и форсаж: до крыльев — чтобы корпус закрыл основание пламени
  for(const sd of[-1,1]){const y=sd*8;
    if(!dead&&ab>.04){const L=10+34*ab+FR()*6*ab;
      ctx.fillStyle='rgba(255,128,40,'+(.5+.35*ab)+')';ctx.beginPath();ctx.moveTo(-86,y-5);ctx.lineTo(-86-L,y);ctx.lineTo(-86,y+5);ctx.fill();
      ctx.fillStyle='rgba(255,226,150,.92)';ctx.beginPath();ctx.moveTo(-86,y-3);ctx.lineTo(-86-L*.62,y);ctx.lineTo(-86,y+3);ctx.fill();
      ctx.fillStyle='rgba(150,190,255,.85)';ctx.beginPath();ctx.moveTo(-86,y-1.5);ctx.lineTo(-86-L*.3,y);ctx.lineTo(-86,y+1.5);ctx.fill();}
    else if(!dead&&rpm>.3){ctx.fillStyle='rgba(255,160,90,'+(.12+.12*rpm)+')';ctx.fillRect(-90,y-2.5,4,5);}}   // на малом газу сопла чуть светятся
  // крылья
  ctx.fillStyle=body;ctx.beginPath();jetWing(1);jetWing(-1);ctx.fill();
  if(!dead){ctx.save();ctx.beginPath();jetWing(1);jetWing(-1);ctx.clip();   // темнее — задняя кромка с закрылками и пятна окраски у передней
    ctx.fillStyle=dk;for(const sd of[-1,1]){ctx.beginPath();ctx.moveTo(-31,sd*57);ctx.lineTo(-47,sd*17);ctx.lineTo(-40,sd*15);ctx.lineTo(-26,sd*57);ctx.fill();
      ctx.beginPath();ctx.moveTo(-6,sd*50);ctx.lineTo(8,sd*38);ctx.lineTo(0,sd*30);ctx.lineTo(-14,sd*42);ctx.fill();
      ctx.beginPath();ctx.moveTo(30,sd*14);ctx.lineTo(14,sd*22);ctx.lineTo(24,sd*26);ctx.lineTo(38,sd*15);ctx.fill();
      }
    ctx.strokeStyle='rgba(30,34,38,.35)';ctx.lineWidth=.7;ctx.beginPath();   // швы закрылков и элеронов
    for(const sd of[-1,1]){ctx.moveTo(-40,sd*21);ctx.lineTo(-30,sd*36);ctx.moveTo(-35,sd*40);ctx.lineTo(-28,sd*52);}
    ctx.stroke();ctx.restore();
    // звёзды на крыльях
    jetStar(-9,38,8.5);jetStar(-9,-38,8.5);
    // огни на концах крыльев
    ctx.fillStyle='#ff3030';ctx.fillRect(-30,-57.4,2.4,1.6);ctx.fillStyle='#30ff6a';ctx.fillRect(-30,55.8,2.4,1.6);}
  // фюзеляж
  ctx.fillStyle=body;ctx.beginPath();jetBody();ctx.fill();
  if(dead){   // остов: обугленный, сломанное крыло и обломки
    ctx.fillStyle='#0f0f0f';ctx.fillRect(-60,-6,70,12);ctx.fillRect(10,-3,30,6);ctx.restore();return;}
  ctx.save();ctx.beginPath();jetBody();ctx.clip();
  ctx.fillStyle=dk;   // пятна окраски по спине и бортам
  ctx.beginPath();ctx.moveTo(-86,-12);ctx.lineTo(-30,-15);ctx.lineTo(-8,-6);ctx.lineTo(-40,-4);ctx.lineTo(-70,-8);ctx.fill();
  ctx.beginPath();ctx.moveTo(-86,12);ctx.lineTo(-30,15);ctx.lineTo(-8,6);ctx.lineTo(-40,4);ctx.lineTo(-70,8);ctx.fill();
  ctx.beginPath();ctx.moveTo(30,-12);ctx.lineTo(12,-13);ctx.lineTo(8,-8);ctx.lineTo(28,-9);ctx.fill();
  ctx.beginPath();ctx.moveTo(30,12);ctx.lineTo(12,13);ctx.lineTo(8,8);ctx.lineTo(28,9);ctx.fill();
  ctx.fillStyle='#4b5259';ctx.beginPath();ctx.moveTo(88,0);ctx.lineTo(60,-6.3);ctx.lineTo(60,6.3);ctx.fill();   // радиопрозрачный нос потемнее
  ctx.fillStyle=lt;ctx.fillRect(-60,-.6,50,1.2);                                                                // осевая линия панелей
  // воздухозаборники под наплывами: тёмные губы по бокам, видны сверху
  ctx.fillStyle='#1e2226';ctx.fillRect(14,-15.2,22,2.6);ctx.fillRect(14,12.6,22,2.6);
  ctx.strokeStyle='rgba(25,28,32,.4)';ctx.lineWidth=.7;ctx.beginPath();ctx.moveTo(-20,-15);ctx.lineTo(-20,15);ctx.moveTo(-50,-15);ctx.lineTo(-50,15);ctx.stroke();
  ctx.restore();
  // фонарь: пузырь с блеском, переплёт и подголовник
  ctx.fillStyle='#16222d';ctx.beginPath();ctx.moveTo(47,0);ctx.lineTo(40,-4.6);ctx.lineTo(24,-6.2);ctx.lineTo(14,-5.4);ctx.lineTo(14,5.4);ctx.lineTo(24,6.2);ctx.lineTo(40,4.6);ctx.closePath();ctx.fill();
  ctx.strokeStyle=dk;ctx.lineWidth=.9;ctx.stroke();
  ctx.beginPath();ctx.moveTo(33,-5);ctx.lineTo(33,5);ctx.moveTo(14,0);ctx.lineTo(47,0);ctx.stroke();
  ctx.fillStyle='rgba(190,225,255,.28)';ctx.beginPath();ctx.moveTo(44,-1.2);ctx.lineTo(38,-3.8);ctx.lineTo(24,-5);ctx.lineTo(22,-3.6);ctx.lineTo(36,-2.4);ctx.fill();
  ctx.fillStyle=dd;ctx.fillRect(14,-4.6,5,9.2);
  // номер «404» на бортах и приёмник воздушного давления на носу
  ctx.save();ctx.translate(-40,0);ctx.rotate(PI/2);ctx.fillStyle='rgba(235,235,225,.85)';ctx.font='bold 6px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('404',0,0);ctx.restore();
  ctx.strokeStyle='#2c3034';ctx.lineWidth=1.1;ctx.beginPath();ctx.moveTo(88,0);ctx.lineTo(94,0);ctx.stroke();
  // пушка: вспышка у наплыва левого крыла
  if(c.flash>0){ctx.fillStyle='rgba(255,220,120,.95)';ctx.beginPath();ctx.moveTo(JET_GUN.x,JET_GUN.y-2);ctx.lineTo(JET_GUN.x+9+FR()*5,JET_GUN.y);ctx.lineTo(JET_GUN.x,JET_GUN.y+2);ctx.fill();
    ctx.fillStyle='rgba(255,250,225,.9)';ctx.beginPath();ctx.arc(JET_GUN.x+1,JET_GUN.y,2,0,7);ctx.fill();}
  // антиколлизионный строб на спине
  ctx.fillStyle=rpm>.1&&(time*1.3%1)<.12?'#fff':'#4a4d50';ctx.beginPath();ctx.arc(-30,0,1.2,0,7);ctx.fill();
  ctx.restore();
  // ночью форсаж освещает землю позади
  if(ab>.2){const L=heliScale(c);addLight(c.x-Math.cos(c.a)*95*L,c.y-Math.sin(c.a)*95*L,70+60*ab,[255,150,70],.55*ab);}
}
