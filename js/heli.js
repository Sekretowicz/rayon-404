// «Район 404» — ударный вертолёт: взлёт и посадка, полёт над всем, пушка по курсу, звук винта, рисование.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ВЕРТОЛЁТ ----------
// Вертолёт — обычная запись в cars (машина с heli в data/vehicles.json), но со своей физикой (heliPhysics вместо carPhysics):
// c.rpm — обороты винта 0..1, c.alt — высота 0..1, c.rot — угол винта, c.landing — идёт посадка, c.pad — точка посадки.
// Сел игрок — винт раскручивается (spool_up_s), потом вертолёт набирает высоту (climb_s). Пока высота меньше lift_off,
// он на земле: стоит и сталкивается с машинами. Выше — в воздухе: летит над домами, водой и машинами без столкновений,
// рисуется поверх домов, чуть крупнее, а тень уезжает от солнца, как тени домов и деревьев (SUN в render/light.js).
// F в воздухе — посадка: если под вертолётом нельзя сесть (дом, вода, машина), он сам перелетает на ближайшее
// свободное место (до land_search_m) и садится; после касания игрок выходит, винт останавливается (spool_down_s).
// Пушка под носом не поворачивается: ЛКМ / Пробел / кнопка ОГОНЬ — очередь прямо по курсу.
// Q / E — крен: полёт боком влево / вправо, курс не меняется, корпус на рисунке наклоняется (c.bank −1..1).
// Ракеты — альтернативный огонь (ПКМ / X / кнопка РАКЕТЫ): по очереди с левого и правого крыла, по курсу, рвутся о цель
// или в конце пути (взрыв как у снаряда танка — blast). На подвесках heli.rockets.ammo (c.rk), пока не стреляешь — заряжаются.
// Вертолёт годится и для патруля (Tab): isPatrolCar в missions/patrol.js.
// Один вертолёт стоит на территории военной части (heliPad), в режиме разработчика — кнопка «Вертолёт» (devHeli).
const HELI_OX=26;                                  // центр корпуса (коллизии) впереди втулки винта, px: рисунок сдвинут на это
const HELI_R=72;                                   // радиус несущего винта, px
const HELI_GUN={x:42,len:18};                      // пушка: где стоит (от втулки вдоль корпуса) и длина ствола, px
let heliShots=[],heliRockets=[],heliPadSpot,heliT=0;
const heliAir=c=>!!c.spec.heli&&(c.alt||0)>=c.spec.heli.liftOff;       // в воздухе: без столкновений
const heliAloft=c=>!!c.spec.heli&&(c.alt||0)>0;                         // оторвался от земли: рисуется поверх домов
const heliCar=()=>{const c=drivenCar();return c&&c.spec.heli&&!c.dead?c:null;};   // вертолёт или самолёт игрока (самолёт — только из консоли, jet.js)
const heliScale=c=>1+(c.alt||0)*(c.spec.heli?c.spec.heli.grow:0);
const heliOx=c=>c.spec.jet?0:HELI_OX;                                    // сдвиг рисунка от центра корпуса (у самолёта рисунок по центру)
const heliZoom=()=>{const c=heliCar();return c?c.spec.jet?jetZoom(c):1-.28*c.alt:1;};       // камера отъезжает с высотой (у самолёта ещё и со скоростью)

// запас до эстакады метро (путей, платформ, поездов), px: <0 — точка на ней или ближе, чем занимает корпус; в воздухе её можно пролетать, на земле — нельзя
function heliMetroGap(x,y){
  if(!MLINE)return 1e9;
  return metroNear(x,y)-(MLINE.htSt+METRO.trainW/2+METRO.edge+HELI_OX);
}

// ---------- ГДЕ МОЖНО СЕСТЬ ----------
// под всем корпусом (с крыльями) — земля или асфальт (не дом, не вода), за картой — нельзя, машин рядом нет;
// offRoad — только земля с запасом вокруг (площадка у части: не на дороге, где ездит трафик)
function heliSpotOk(c,x,y,a,offRoad){
  const ca=Math.cos(a),sa=Math.sin(a),pad=offRoad?40:4,hw=c.spec.w/2+pad,hh=c.spec.h/2+pad;
  for(const u of[-1,-.5,0,.5,1])for(const v of[-1,-.5,0,.5,1]){const lx=u*hw,ly=v*hh,px=x+ca*lx-sa*ly,py=y+sa*lx+ca*ly,m=maskAt(px,py);
    if(m!==0&&(offRoad||m!==4)||!inBound(px,py)||heliMetroGap(px,py)<0)return false;}
  const g={x,y,a,spec:c.spec};
  for(const o of cars)if(o!==c&&!heliAir(o)&&Math.abs(o.x-x)<200&&Math.abs(o.y-y)<200&&carSep(g,o))return false;
  return true;
}
// ближайшее к (x,y) место посадки: кольцами наружу до land_search_m; null — негде
function heliFindSpot(c,x,y){
  if(heliSpotOk(c,x,y,c.a))return{x,y};
  const max=c.spec.heli.search;
  for(let r=24;r<=max;r+=24){const n=Math.max(8,Math.round(r/14));
    for(let i=0;i<n;i++){const a=i/n*2*PI+r*.013,px=x+Math.cos(a)*r,py=y+Math.sin(a)*r;if(heliSpotOk(c,px,py,c.a))return{x:px,y:py};}}
  return null;
}
// F за штурвалом: в воздухе (или уже оторвался) — начать посадку и вернуть true; на земле — false, выходим как из машины
function heliKey(c){
  if(c.spec.jet)return jetKey(c);                            // самолёт: F — заход на посадку (jet.js)
  if((c.alt||0)<=0)return false;
  if(c.landing)return true;
  const sp=heliFindSpot(c,c.x+c.vx*30,c.y+c.vy*30)||heliFindSpot(c,c.x,c.y);   // с учётом скорости — чтобы не тормозить назад
  if(!sp){toast(t('toast.heli_no_place'),'#ffb27a',2);return true;}
  c.landing=true;c.pad=sp;toast(t(Math.hypot(sp.x-c.x,sp.y-c.y)>30?'toast.heli_moving':'toast.heli_landing'),'#9ecbff',1.8);
  return true;
}

// ---------- ФИЗИКА ----------
function heliPhysics(c,thr,steer,k){
  const H=c.spec.heli,s=c.spec,pilot=c===drivenCar()&&state==='play'&&!c.dead;
  c.alt=c.alt||0;c.rpm=c.rpm||0;c.rot=c.rot||0;
  if(pilot&&!c.flown&&!(c.frozen>0)){c.flown=true;c.landing=false;toast(t('toast.heli_controls'),'#ffd23a',4);if(c.rpm<.05)sfxHeliStart();}
  if(!pilot)c.flown=false;
  // винт: раскручивается, пока игрок внутри; после посадки (и у брошенного) — выбег
  const spin=pilot&&!(c.frozen>0)&&!(c.landing&&c.alt<=0);
  c.rpm=spin?Math.min(1,c.rpm+dt/H.spoolUp):Math.max(0,c.rpm-dt/H.spoolDown);
  c.rot+=dt*PI*2*4.2*c.rpm;
  // высота
  if(c.dead)c.alt=Math.max(0,c.alt-dt*.9);                                         // сбит — падает
  else if(c.landing||!pilot){
    if(c.landing&&c.pad&&!heliSpotOk(c,c.pad.x,c.pad.y,c.a)&&c.alt>H.liftOff*.5){  // на место въехала машина — ищем другое
      const sp=heliFindSpot(c,c.pad.x,c.pad.y);if(sp)c.pad=sp;else{c.landing=false;c.pad=null;toast(t('toast.heli_no_place'),'#ffb27a',2);}}
    const near=!c.pad||Math.hypot(c.pad.x-c.x,c.pad.y-c.y)<8;
    if(near||c.alt>H.liftOff)c.alt=Math.max(near?0:H.liftOff,c.alt-dt/H.descend);   // над чужим местом не опускаемся ниже lift_off
    if(c.alt<=0&&c.landing){c.landing=false;c.pad=null;c.vx=c.vy=0;sfxHeliTouch();if(pilot)toggleCar();}   // коснулся — игрок выходит
  }else if(c.rpm>=.97)c.alt=Math.min(1,c.alt+dt/H.climb);
  const air=heliAir(c),ca=Math.cos(c.a),sa=Math.sin(c.a);
  const ms=pilot&&CMD.mouse;                                     // управление мышью: нос — за курсором, A/D — боком
  const roll=pilot&&air&&!c.landing?clamp((CMD.e?1:0)-(CMD.q?1:0)+(ms?(CMD.d?1:0)-(CMD.a?1:0):0),-1,1):0;   // Q/A — влево, E/D — вправо
  c.bank=(c.bank||0)+(roll-(c.bank||0))*Math.min(1,dt*5);                          // наклон корпуса догоняет крен
  if(air&&!c.dead){
    if(c.landing&&c.pad){                                                          // сам перелетает на место посадки
      const dx=c.pad.x-c.x,dy=c.pad.y-c.y,d=Math.hypot(dx,dy)||1,v=Math.min(s.max*.6,d*.05);
      c.vx+=(dx/d*v-c.vx)*Math.min(1,.06*k);c.vy+=(dy/d*v-c.vy)*Math.min(1,.06*k);
      if(d<8){c.vx*=.5;c.vy*=.5;}}
    else if(pilot){
      if(ms)steer=(CMD.ar?1:0)-(CMD.al?1:0);                      // A/D — не поворот, а боковой ход; стрелки — ручной поворот
      if(ms&&!steer){                                                              // нос следует за курсором
        const{wx,wy}=CMD,d=angDiff(Math.atan2(wy-c.y,wx-c.x),c.a);
        if(Math.hypot(wx-c.x,wy-c.y)>40)steer=clamp(d*2.5,-1,1);}
      c.st=(c.st||0)+(steer-(c.st||0))*Math.min(1,s.steer*k);                    // рысканье с инерцией
      c.a+=c.st*s.turn*k;
      let fw=c.vx*ca+c.vy*sa,lt=-c.vx*sa+c.vy*ca;
      if(thr>0)fw+=s.acc*thr*k;else if(thr<0)fw-=s.brake*(-thr)*k;
      fw=clamp(fw,-s.max*.4,s.max);
      if(roll){const lm=s.max*H.roll.max;lt=clamp(lt+s.acc*H.roll.accel*roll*k,-lm,lm);}   // крен: разгон вбок
      else lt*=Math.pow(s.grip,k);
      c.vx=ca*fw-sa*lt;c.vy=sa*fw+ca*lt;}
    const drag=Math.pow(s.coast,k);c.vx*=drag;c.vy*=drag;
    c.x=clamp(c.x+c.vx*k,20,W-20);c.y=clamp(c.y+c.vy*k,20,W-20);   // сверху метро пролетать можно
  }else{                                                                           // на земле: стоит; толкать его могут только машины
    c.vx*=Math.pow(.8,k);c.vy*=Math.pow(.8,k);
    if(c.dead&&c.alt>0){c.x+=c.vx*k;c.y+=c.vy*k;}
    else{const nx=c.x+c.vx*k,ny=c.y+c.vy*k;if(!carHits(c,nx,c.y,c.a)&&heliMetroGap(nx,c.y)>=0)c.x=nx;if(!carHits(c,c.x,ny,c.a)&&heliMetroGap(c.x,ny)>=0)c.y=ny;}   // на земле — не в эстакаду
  }
  c.flash=Math.max(0,(c.flash||0)-dt);
}

// ---------- ПУШКА ----------
// точка рисунка (px от втулки: x — вперёд, y — вправо) в мировых координатах — со сдвигом рисунка и увеличением на высоте
function heliLocal(c,px,py){const sc=heliScale(c),lx=(px+heliOx(c))*sc,ly=py*sc,ca=Math.cos(c.a),sa=Math.sin(c.a);return{x:c.x+ca*lx-sa*ly,y:c.y+sa*lx+ca*ly};}
const heliMuzzle=c=>c.spec.jet?heliLocal(c,JET_GUN.x,JET_GUN.y):heliLocal(c,HELI_GUN.x+HELI_GUN.len,0);                      // дуло пушки
function heliFire(c){
  const G=c.spec.heli.gun,m=heliMuzzle(c),a=c.a+(R()*2-1)*G.spread;
  heliShots.push({x:m.x,y:m.y,vx:Math.cos(a)*G.speed+c.vx,vy:Math.sin(a)*G.speed+c.vy,left:G.range,G});
  c.flash=.05;shake=Math.max(shake,1.6);
  puff(m.x,m.y,'#ffd27a',2,2.5,.08,3);
  sfxHeliGun(c===player.car?1:sfxVol(c.x,c.y,1500));
  if((c.panicT||0)<time){c.panicT=time+.5;panic(c.x,c.y,520);}
}
// ---------- РАКЕТЫ ----------
// пуск: с крыла, которое по очереди (c.rside), — сначала то, где ракет больше
function heliRocket(c){
  const K=c.spec.heli.rockets;if(c.rk<=0)return;
  const sd=c.rside=-(c.rside||1),pl=c.spec.jet?JET_PYL:{x:18,y:16},m=heliLocal(c,pl.x,sd*pl.y),ca=Math.cos(c.a),sa=Math.sin(c.a);
  c.rk--;c.rkT=0;
  heliRockets.push({x:m.x,y:m.y,vx:ca*K.speed*.45+c.vx,vy:sa*K.speed*.45+c.vy,a:c.a,v:K.speed,left:K.range,K,age:0});
  puff(m.x-ca*14,m.y-sa*14,'#d8d2c4',6,2.2,.6,6);puff(m.x,m.y,'#ffb24a',3,2,.1,3);shake=Math.max(shake,2.5);
  sfxRocket();if((c.panicT||0)<time){c.panicT=time+.5;panic(c.x,c.y,520);}
}
function updHeliRockets(){
  const k=dt*60;
  for(const r of heliRockets){const K=r.K,ca=Math.cos(r.a),sa=Math.sin(r.a);
    r.age+=dt;const sp=Math.min(r.v,Math.hypot(r.vx,r.vy)+K.speed*.06*k);         // разгоняется после схода с подвески
    r.vx+=(ca*sp-r.vx)*Math.min(1,.2*k);r.vy+=(sa*sp-r.vy)*Math.min(1,.2*k);
    if(R()<.9*k)puff(r.x-ca*6,r.y-sa*6,'#bdb8ad',1,.5,.7,4);                         // дымный след
    const step=Math.hypot(r.vx,r.vy)*k,n=Math.max(1,Math.ceil(step/5)),sx=r.vx*k/n,sy=r.vy*k/n;
    for(let i=0;i<n&&!r.done;i++){
      r.x+=sx;r.y+=sy;r.left-=step/n;
      const hc=carAt(r.x,r.y,player.car),wall=r.left<K.range*.3&&bulletWall(r.x,r.y);   // как у пушки: стены — только у земли
      if(hc&&heliAir(hc))continue;
      const cy=cyber&&!cyber.dying&&cyber.portalT<=0&&(cyber.x-r.x)**2+(cyber.y-r.y)**2<cyber.r*cyber.r*.72;   // ракета рвётся о кибердемона
      if(hc||wall||cy||r.left<=0||peds.some(p=>!p.dead&&!p.up&&(p.x-r.x)**2+(p.y-r.y)**2<64)){
        jetBlastHavoc(r.x,r.y,K.radius,()=>blast(wall?r.x-sx:r.x,wall?r.y-sy:r.y,K,true,sfxRocketBoom));r.done=true;}}}
  heliRockets=heliRockets.filter(r=>!r.done);
}
// снаряд упал / попал: пыль, искры
function heliHit(x,y,col){puff(x,y,col,4,3,.3,3);puff(x,y,'#8a8578',3,1.5,.7,5);if(R()<.4)decals.push({k:1,x,y});}
function updHeliShots(){
  const k=dt*60;
  for(const s of heliShots){const step=Math.hypot(s.vx,s.vy)*k,n=Math.max(1,Math.ceil(step/5)),sx=s.vx*k/n,sy=s.vy*k/n,G=s.G;
    for(let i=0;i<n&&!s.done;i++){
      s.x+=sx;s.y+=sy;s.left-=step/n;
      // с высоты снаряды идут сверху: стены «ловят» их только в конце пути, у земли
      if(s.left<G.range*.3&&bulletWall(s.x,s.y)){heliHit(s.x-sx,s.y-sy,'#ffcf7a');s.done=true;break;}
      const hc=carAt(s.x,s.y,player.car);
      if(hc&&!heliAir(hc)){damageCar(hc,G.carDmg,true,'bullet');const v=Math.hypot(s.vx,s.vy)||1;hc.vx+=s.vx/v*G.push/hc.spec.mass;hc.vy+=s.vy/v*G.push/hc.spec.mass;
        jetHavocCar(hc);if(hc.police&&(hc.driver==='ai'||hc.copsOut)){addWanted(.15);wantedAtLeast(2);}if(hc.gang)gangAlert(hc.x,hc.y,hc.fac);
        heliHit(s.x,s.y,'#ffe08a');s.done=true;break;}
      const p=peds.find(q=>!q.dead&&!q.up&&(q.x-s.x)**2+(q.y-s.y)**2<49);
      if(p){killPed(p,true,s.vx*.04,s.vy*.04);if(p.dead)jetHavoc('ped',p);heliHit(s.x,s.y,'#c22');s.done=true;break;}
      if(cyberHitAt(s.x,s.y,G.carDmg*.4)){heliHit(s.x,s.y,"#ffb040");s.done=true;break;}
      if(s.left<=0){heliHit(s.x,s.y,'#d8c9a0');s.done=true;}}}
  heliShots=heliShots.filter(s=>!s.done);
}

// ---------- ВЕРТОЛЁТ У ВОЕННОЙ ЧАСТИ ----------
// место на территории первой части, где он помещается, — поближе к её середине; ищется один раз
function heliPad(){
  if(heliPadSpot!==undefined)return heliPadSpot;
  heliPadSpot=null;const id=Object.keys(SPECS).find(k=>SPECS[k].heli&&!SPECS[k].jet);
  if(!id||!BASES.length)return null;
  const b=BASES[0],g={spec:SPECS[id],a:0},cx=(b.x0+b.x1)/2,cy=(b.y0+b.y1)/2,pts=[];
  for(let x=b.x0+90;x<=b.x1-90;x+=40)for(let y=b.y0+50;y<=b.y1-50;y+=40)pts.push([x,y,(x-cx)**2+(y-cy)**2]);
  pts.sort((p,q)=>p[2]-q[2]);                                                     // от середины наружу, первое подходящее
  for(const[x,y]of pts){if(maskAt(x,y)!==0||!inBase(b,x-90,y)||!inBase(b,x+90,y)||!inBase(b,x,y-40)||!inBase(b,x,y+40))continue;
    if(heliSpotOk(g,x,y,0,true)){heliPadSpot={type:id,x,y,a:0};break;}}
  return heliPadSpot;
}
// игрок недалеко от части, а вертолёта на площадке нет (угнали, разбили, убрал population) — новый, пока его не видно
function heliPadLife(){
  const P=heliPad();if(!P)return;
  const d=Math.hypot(P.x-player.x,P.y-player.y);
  if(d>2200||cars.some(c=>c.spec.heli&&!c.spec.jet&&!c.dead&&Math.hypot(c.x-P.x,c.y-P.y)<260))return;
  if(d<700&&P.spawned)return;                                                     // на глазах не появляется (кроме самого первого раза)
  const g={spec:SPECS[P.type],a:P.a};if(!heliSpotOk(g,P.x,P.y,P.a))return;
  cars.push(makeCar(P.type,P.x,P.y,P.a,null));P.spawned=true;
}
// dev: вертолёт рядом с игроком на свободном месте
function devHeli(){
  const id=Object.keys(SPECS).find(k=>SPECS[k].heli&&!SPECS[k].jet);if(!id)return;
  const c=makeCar(id,player.x,player.y,player.a,null),sp=heliFindSpot(c,player.x+Math.cos(player.a)*120,player.y+Math.sin(player.a)*120);
  if(!sp){toast(t('dev.no_place'),'#ff6b6b',1.4);return;}
  c.x=sp.x;c.y=sp.y;cars.push(c);
  if(DEV.drive&&state==='play'){if(player.car){player.car.driver=null;player.car=null;}
    c.driver='player';player.car=c;player.x=c.x;player.y=c.y;carName=c.spec.name;carNameT=2.2;}
  else toast(c.spec.name,'#c9a6ff',1.2);
}

// вызывается из update(): пушка, снаряды, звук, вертолёт у части
function updHelis(){
  const c=state==='play'?heliCar():null;
  if(c&&heliAir(c)&&!c.landing){const G=c.spec.heli.gun;c.gcd=(c.gcd||0)-dt;
    if(CMD.fire||CMD.space){while(c.gcd<=0){c.gcd+=G.rate;heliFire(c);}}else c.gcd=Math.max(0,c.gcd);}
  for(const h of cars)if(h.spec.heli&&h.spec.heli.rockets){const K=h.spec.heli.rockets;           // подвески заряжаются по ракете
    if(h.rk===undefined)h.rk=K.ammo;h.rcd=Math.max(0,(h.rcd||0)-dt);
    if(h.rk<K.ammo){h.rkT=(h.rkT||0)+dt;if(h.rkT>=K.reload/K.ammo){h.rkT=0;h.rk++;}}}
  if(c&&heliAir(c)&&!c.landing&&(CMD.aimBtn||CMD.x||CMD.alt)&&c.rcd<=0){
    if(c.rk>0){c.rcd=c.spec.heli.rockets.rate;heliRocket(c);}
    else if((c.rkEmptyT||0)<time){c.rkEmptyT=time+2;toast(t('toast.heli_rockets_empty'),'#ffb27a',1.6);}}
  updHeliShots();updHeliRockets();updJetMissiles();heliSound();jetSound();
  heliT-=dt;if(heliT<=0){heliT=.5;heliPadLife();jetDirector();}
}

// ---------- ЗВУК ----------
// Винт синтезируется на ходу (Web Audio, без файлов): шум через полосовой фильтр, громкость которого бьётся
// импульсами с частотой прохода лопастей («хлоп-хлоп»), низкий удар по тем же импульсам, вой турбин (растёт
// с оборотами — слышно раскрутку и выбег), жужжание рулевого винта и рокот. Звучит самый громкий вертолёт рядом.
let HSND=null;
function heliSndInit(){
  audio();const ac=AC,now=ac.currentTime,n=ac.sampleRate*2|0,buf=ac.createBuffer(1,n,ac.sampleRate),d=buf.getChannelData(0);
  for(let i=0;i<n;i++)d[i]=FR()*2-1;
  const noise=()=>{const s=ac.createBufferSource();s.buffer=buf;s.loop=true;s.start(now,FR()*1.5);return s;};
  const filt=(type,f,q)=>{const x=ac.createBiquadFilter();x.type=type;x.frequency.value=f;x.Q.value=q;return x;};
  const gain=v=>{const g=ac.createGain();g.gain.value=v;return g;};
  const out=gain(0);out.connect(ac.destination);
  // импульсы лопастей: сумма косинусов — узкий пик раз в период
  const N=14,re=new Float32Array(N+1),im=new Float32Array(N+1);for(let i=1;i<=N;i++)re[i]=1-i/(N+2);
  const lfo=ac.createOscillator();lfo.setPeriodicWave(ac.createPeriodicWave(re,im));lfo.frequency.value=1;lfo.start(now);
  // хлопанье: шум → полоса ~420 Гц → громкость по импульсам
  const slapF=filt('bandpass',420,1.1),slap=gain(0),slapD=gain(0);noise().connect(slapF);slapF.connect(slap);slap.connect(out);lfo.connect(slapD);slapD.connect(slap.gain);
  // удар: шум → низы → тоже по импульсам
  const thF=filt('lowpass',150,.8),th=gain(0),thD=gain(0);noise().connect(thF);thF.connect(th);th.connect(out);lfo.connect(thD);thD.connect(th.gain);
  // турбины: два тона с биениями
  const w1=ac.createOscillator(),w2=ac.createOscillator(),wg=gain(0),wF=filt('bandpass',1200,.7);w1.type='sine';w2.type='triangle';
  w1.connect(wg);w2.connect(wg);wg.connect(wF);wF.connect(out);w1.start(now);w2.start(now);
  // рулевой винт: пила через фильтр
  const tr=ac.createOscillator(),trF=filt('lowpass',700,2),trg=gain(0);tr.type='sawtooth';tr.connect(trF);trF.connect(trg);trg.connect(out);tr.start(now);
  // рокот
  const rbF=filt('lowpass',95,.7),rb=gain(0);noise().connect(rbF);rbF.connect(rb);rb.connect(out);
  HSND={out,lfo,slapF,slapD,thD,w1,w2,wg,tr,trg,rb,last:0};
}
function heliSound(){
  let h=null,hv=0;
  for(const c of cars)if(c.spec.heli&&!c.spec.jet&&(c.rpm||0)>.01){const v=(c===player.car?1:sfxVol(c.x,c.y,1800,0))*Math.min(1,c.rpm*4);if(v>hv){hv=v;h=c;}}
  if(!h&&!HSND)return;
  try{if(!HSND)heliSndInit();
    const S=HSND,T=AC.currentTime,set=(p,v,tc=.08)=>p.setTargetAtTime(v,T,tc);
    if(!h||state==='menu'){set(S.out.gain,0,.2);return;}
    const r=h.rpm,alt=h.alt||0,spd=Math.hypot(h.vx,h.vy)/h.spec.max,climb=h.alt<1&&r>.97&&!h.landing?1:0;
    const load=clamp(.35+spd*.5+climb*.4+(h.landing?.25:0),0,1);                  // нагрузка: скорость, набор высоты, посадка
    const blade=Math.max(.6,19*r);                                                 // проход лопастей, Гц
    set(S.lfo.frequency,blade,.05);
    set(S.slapD.gain,.55*r*r*(.45+load*.75));set(S.slapF.frequency,330+260*load+120*alt);
    set(S.thD.gain,.9*r*(.6+load*.5));
    set(S.w1.frequency,180+1650*r);set(S.w2.frequency,(180+1650*r)*1.502+3);
    set(S.wg.gain,.05*Math.min(1,r*3)*(1-.35*r)+.15*Math.abs(r-(S.last||0))/Math.max(dt,.001));   // вой громче, пока обороты меняются
    set(S.tr.frequency,40+95*r);set(S.trg.gain,.05*r);
    set(S.rb.gain,.5*r);
    set(S.out.gain,hv*.42,.15);S.last=r;
  }catch(_){}
}
function sfxHeliStart(){   // запуск: щелчки зажигания и стартёр, воющий вверх
  try{audio();const t0=AC.currentTime+.01,out=crunchOut(.5);
    for(let i=0;i<4;i++)noiseHit(t0+i*.16,.05,'highpass',3000,3000,.8,.35,out);
    const o=AC.createOscillator(),f=AC.createBiquadFilter(),g=AC.createGain();o.type='sawtooth';f.type='lowpass';f.frequency.value=900;
    o.frequency.setValueAtTime(70,t0);o.frequency.exponentialRampToValueAtTime(620,t0+2.4);
    g.gain.setValueAtTime(.0001,t0);g.gain.exponentialRampToValueAtTime(.18,t0+.5);g.gain.exponentialRampToValueAtTime(.0001,t0+2.8);
    o.connect(f);f.connect(g);g.connect(out);o.start(t0);o.stop(t0+2.9);}catch(_){}
}
function sfxRocket(){      // пуск ракеты: хлёсткий удар воспламенения, удар в грудь, рёв двигателя, уходящий вдаль, и рычащий гул
  try{audio();const t0=AC.currentTime+.003,out=crunchOut(1.15);
    noiseHit(t0,.06,'highpass',2200,2200,.7,1.1,out);                              // щелчок воспламенения
    toneHit(t0,.45,'sine',120,32,1.4,out);                                          // удар в грудь
    noiseHit(t0,.35,'lowpass',2600,180,.8,1.2,out);                                 // хлопок схода с направляющей
    // рёв двигателя: держится ~0.9 с, тон фильтра падает — ракета уходит; рёв шершавый за счёт перегруза crunchOut
    const src=AC.createBufferSource(),f=AC.createBiquadFilter(),f2=AC.createBiquadFilter(),g=AC.createGain();
    const n=AC.sampleRate*2|0,buf=AC.createBuffer(1,n,AC.sampleRate),d=buf.getChannelData(0);
    let b=0;for(let i=0;i<n;i++){b=b*.6+(FR()*2-1)*.4;d[i]=b*(1+.6*Math.sin(i/AC.sampleRate*2*PI*38));}   // шум с дрожанием 38 Гц — «рвёт»
    src.buffer=buf;f.type='bandpass';f.Q.value=.7;f.frequency.setValueAtTime(1500,t0);f.frequency.exponentialRampToValueAtTime(420,t0+1.4);
    f2.type='lowpass';f2.frequency.setValueAtTime(5000,t0);f2.frequency.exponentialRampToValueAtTime(900,t0+1.4);
    g.gain.setValueAtTime(.0001,t0);g.gain.exponentialRampToValueAtTime(1.6,t0+.05);g.gain.setValueAtTime(1.6,t0+.35);g.gain.exponentialRampToValueAtTime(.0001,t0+1.5);
    src.connect(f);f.connect(f2);f2.connect(g);g.connect(out);src.start(t0);src.stop(t0+1.55);
    // рычащий низкий гул под рёвом
    const o=AC.createOscillator(),of=AC.createBiquadFilter(),og=AC.createGain();o.type='sawtooth';
    o.frequency.setValueAtTime(52,t0);o.frequency.exponentialRampToValueAtTime(95,t0+.25);o.frequency.exponentialRampToValueAtTime(40,t0+1.3);
    of.type='lowpass';of.frequency.value=260;og.gain.setValueAtTime(.0001,t0);og.gain.exponentialRampToValueAtTime(.5,t0+.04);og.gain.exponentialRampToValueAtTime(.0001,t0+1.3);
    o.connect(of);of.connect(og);og.connect(out);o.start(t0);o.stop(t0+1.35);
    noiseHit(t0+.08,1.6,'lowpass',600,70,.5,.4,out,true);}catch(_){}               // эхо между домами
}
function sfxRocketBoom(vol=1){   // разрыв ракеты: раскат выстрела танковой пушки поверх разрыва снаряда — слышно издалека
  const v=Math.max(.45,vol);sfxCannon(v);sfxBoom(v);
}
function sfxHeliTouch(){   // касание земли: глухой удар шасси
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(.6);
    toneHit(t0,.35,'sine',85,38,.9,out);noiseHit(t0,.25,'lowpass',600,90,.7,.5,out);}catch(_){}
}
function sfxHeliGun(vol=1){   // пушка: сухой «лай» — квадратный тон с падением, щелчок и короткий низкий хвост
  try{audio();const t0=AC.currentTime+.003,out=crunchOut(vol*.8);
    noiseHit(t0,.045,'bandpass',3200,1400,1.4,.8,out);
    toneHit(t0,.08,'square',210,70,.28,out);
    noiseHit(t0+.01,.22,'lowpass',900,110,.6,.45,out);}catch(_){}
}

// ---------- РИСОВАНИЕ ----------
// Ударный вертолёт (по превью attack-heli-preview.html): узкий фюзеляж с тандемной кабиной, гондолы двигателей,
// короткие крылья с блоками НУРС и ракетами, неподвижная пушка под носом, балка со стабилизатором, рулевой винт слева.
// Перед — +x. Контекст уже в центре корпуса и повёрнут (drawCar); втулка винта — на HELI_OX позади центра.
function heliHull(){
  ctx.moveTo(55,0);ctx.lineTo(51,-3.6);ctx.lineTo(38,-5.6);ctx.lineTo(8,-7);ctx.lineTo(-28,-6);ctx.lineTo(-40,-3);
  ctx.lineTo(-96,-2);ctx.lineTo(-104,-2.4);ctx.lineTo(-104,2.4);ctx.lineTo(-96,2);ctx.lineTo(-40,3);ctx.lineTo(-28,6);
  ctx.lineTo(8,7);ctx.lineTo(38,5.6);ctx.lineTo(51,3.6);ctx.closePath();
}
function heliShape(){                       // силуэт для тени
  ctx.beginPath();heliHull();
  ctx.roundRect(-26,-14.5,32,8.5,4);ctx.roundRect(-26,6,32,8.5,4);
  ctx.rect(-3,-30,12,60);ctx.rect(-6,-30,22,8);ctx.rect(-6,22,22,8);ctx.rect(-101,-11,7,22);
}
function heliBlades(c,R0,w,n){              // n лопастей со шлейфом и размытым диском
  const rpm=c.rpm||0,rot=c.rot||0;
  if(rpm>.25){ctx.fillStyle='rgba(18,18,20,'+(.13*rpm)+')';ctx.beginPath();ctx.arc(0,0,R0,0,7);ctx.fill();
    ctx.strokeStyle='rgba(230,230,230,'+(.1*rpm)+')';ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(0,0,R0-2,0,7);ctx.stroke();}
  const trails=rpm>.25?4:1;
  for(let k=trails-1;k>=0;k--){const al=k===0?(1-rpm*.55):(.18*rpm*(1-k/trails));
    for(let b=0;b<n;b++){ctx.save();ctx.rotate(rot-k*.07+b*PI*2/n);
      ctx.fillStyle='rgba(30,32,28,'+al+')';ctx.fillRect(4,-w/2,R0-4,w);
      ctx.fillStyle='rgba(225,225,215,'+al*.8+')';ctx.fillRect(R0-3,-w/2,3,w);ctx.restore();}}
}
function drawHeliCar(c,w,h){
  const alt=c.alt||0,sc=heliScale(c),dead=c.dead,body=dead?'#272523':c.col,dk=dead?'#1a1918':c.col2,lt=dead?'#2f2c2a':shade(c.col,.2),rpm=c.rpm||0;
  // тень: на земле — чуть сбоку, с высотой уезжает от солнца (render/light.js › SUN; мировой вектор → в оси вертолёта)
  {const off=5+(c.spec.heli?alt*c.spec.heli.shadow:0),wx=SUN.dx*off,wy=SUN.dy*off,ca=Math.cos(c.a),sa=Math.sin(c.a);
    ctx.save();ctx.translate(wx*ca+wy*sa,-wx*sa+wy*ca);ctx.translate(HELI_OX,0);
    ctx.fillStyle='rgba(0,0,0,'+(.38-alt*.14)+')';heliShape();ctx.fill();
    if(rpm>.2){ctx.fillStyle='rgba(0,0,0,'+(.09*rpm)+')';ctx.beginPath();ctx.arc(0,0,HELI_R,0,7);ctx.fill();}
    ctx.restore();}
  // крен: корпус сжимается поперёк и чуть уходит в сторону наклона
  const bk=(c.bank||0)*(c.spec.heli?c.spec.heli.roll.bank:0);
  ctx.save();ctx.translate(0,Math.sin(bk)*6);ctx.scale(sc,sc*Math.cos(bk));ctx.translate(HELI_OX,0);
  // колёса шасси
  ctx.fillStyle='#151614';ctx.fillRect(12,-12.5,7,3);ctx.fillRect(12,9.5,7,3);ctx.fillRect(-93,-1,4,2);
  // крылья и подвески: блоки НУРС и по 4 ракеты
  ctx.fillStyle=dk;rr(-3,-30,12,60,2);ctx.fill();
  ctx.fillStyle=shade(body,-.05);ctx.fillRect(-1,-29,8,58);
  for(const sd of[-1,1]){const py=sd*26,my=sd*16;
    ctx.fillStyle=shade(dk,-.25);ctx.fillRect(1,py-1,6,2);ctx.fillRect(1,my-1,6,2);   // пилоны и блоки НУРС — в цвет вертолёта
    ctx.fillStyle=dead?'#1d1c1b':shade(dk,.05);rr(-6,py-4,22,8,4);ctx.fill();
    ctx.fillStyle=dead?'#262423':lt;ctx.fillRect(-4,py-3.2,18,1.4);
    if(!dead){ctx.fillStyle='#14150f';for(const[dx,dy]of[[0,0],[-1.6,-2],[-1.6,2],[-3,-.8],[-3,.8]])ctx.fillRect(14+dx,py+dy-.6,1.2,1.2);
      const ammo=c.spec.heli?c.spec.heli.rockets.ammo:8,rk=c.rk??ammo,per=ammo/2,left=Math.round((sd<0?Math.floor(rk/2):Math.ceil(rk/2))*4/per);   // сколько ракет на этом крыле (из 4 нарисованных); левое стреляет первым
      for(let i=4-left;i<4;i++){const y=my+(i%2?2.3:-2.3),x=i<2?-3:-1;
        ctx.fillStyle='#c4c6b6';rr(x,y-1,19,2,1);ctx.fill();ctx.fillStyle='#8c8f80';ctx.fillRect(x,y-1.6,2,3.2);ctx.fillStyle='#2b2d27';ctx.fillRect(x+16.5,y-1,2.5,2);}}}
  // гондолы двигателей
  for(const sd of[-1,1]){const y=sd>0?6:-14.5;
    ctx.fillStyle=dk;rr(-26,y,32,8.5,4);ctx.fill();
    ctx.fillStyle=lt;ctx.fillRect(-22,y+(sd>0?5.5:1.5),22,1.3);
    ctx.fillStyle='#14150f';ctx.beginPath();ctx.arc(5,sd*10.2,2.6,0,7);ctx.fill();
    ctx.fillStyle='#1b1c18';ctx.fillRect(-30,sd*10.2-2.4,6,4.8);
    if(!dead&&rpm>.5){ctx.fillStyle='rgba(255,170,90,'+(.1+.1*rpm)+')';ctx.fillRect(-33,sd*10.2-1.8,3,3.6);}}
  // фюзеляж и балка
  ctx.fillStyle=body;ctx.beginPath();heliHull();ctx.fill();
  if(dead){ctx.fillStyle='#111';ctx.fillRect(-20,-4.5,58,9);ctx.rotate(.5);ctx.fillStyle='#1a1a1c';   // остов и обломки лопастей
    ctx.fillRect(3,-2,46,4);ctx.rotate(1.9);ctx.fillRect(3,-2,24,4);ctx.rotate(2.2);ctx.fillRect(3,-2,38,4);ctx.rotate(1.4);ctx.fillRect(3,-2,14,4);
    ctx.fillStyle='#3a3d42';ctx.beginPath();ctx.arc(0,0,4,0,7);ctx.fill();ctx.restore();return;}
  ctx.fillStyle=lt;ctx.fillRect(-90,-.5,120,1);
  ctx.fillStyle=dk;ctx.fillRect(-20,-6.2,.9,12.4);ctx.fillRect(-60,-2.6,.9,5.2);
  // хвост: киль, стабилизатор, рулевой винт слева
  ctx.fillStyle=dk;rr(-101,-11,7,22,2);ctx.fill();
  ctx.fillStyle=shade(body,-.15);rr(-107,-1.6,13,3.2,1.6);ctx.fill();
  ctx.fillStyle='#3a3d42';ctx.fillRect(-101.5,-3.8,1.6,2.2);
  if(rpm>.2){ctx.fillStyle='rgba(25,25,28,'+(.25+.15*rpm)+')';rr(-109,-6,16,1.8,.9);ctx.fill();}
  {const tl=8*Math.cos((c.rot||0)*5.3);ctx.fillStyle='#1b1c1f';ctx.fillRect(-100.7-Math.abs(tl),-5.8,Math.abs(tl)*2,1.4);}
  ctx.fillStyle=shade(dk,-.3);ctx.font='bold 5px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('404',-72,.2);
  // красные звёзды на балке
  for(const x of[-50,-84]){ctx.fillStyle='#b3261e';ctx.beginPath();for(let i=0;i<10;i++){const r=i%2?1.1:2.6,a=-PI/2+i*PI/5;ctx.lineTo(x+Math.cos(a)*r,Math.sin(a)*r);}ctx.fill();}
  // тандемная кабина: пилот сзади и выше, стрелок спереди; гранёное остекление
  const glass=(x0,x1,w0,w1)=>{ctx.fillStyle='#17222c';ctx.beginPath();ctx.moveTo(x0,-w0);ctx.lineTo(x1,-w1);ctx.lineTo(x1,w1);ctx.lineTo(x0,w0);ctx.fill();
    ctx.strokeStyle=dk;ctx.lineWidth=.9;ctx.beginPath();ctx.moveTo(x0,0);ctx.lineTo(x1,0);ctx.moveTo((x0+x1)/2,-(w0+w1)/2);ctx.lineTo((x0+x1)/2,(w0+w1)/2);ctx.stroke();
    ctx.fillStyle='rgba(255,255,255,.16)';ctx.fillRect(x0+2,-w0+1,(x1-x0)*.45,1.2);};
  glass(9,23,5.6,5.2);glass(25,38,5,4.2);
  ctx.fillStyle=dk;ctx.fillRect(23,-5.4,2,10.8);
  // пушка под носом — неподвижная, смотрит по курсу
  const G=HELI_GUN;
  ctx.fillStyle='#2a2d24';ctx.beginPath();ctx.arc(G.x,0,3.4,0,7);ctx.fill();
  ctx.fillStyle='rgba(0,0,0,.3)';ctx.fillRect(G.x+1.5,-.4,G.len,2.6);
  ctx.fillStyle='#1d1f1a';ctx.fillRect(G.x,-1.4,G.len-2,2.8);ctx.fillStyle='#3d4036';ctx.fillRect(G.x+G.len-6,-1.8,6,3.6);
  if(c.flash>0){const e=G.x+G.len;ctx.fillStyle='rgba(255,220,120,.95)';ctx.beginPath();ctx.moveTo(e,-2.5);ctx.lineTo(e+8+FR()*4,0);ctx.lineTo(e,2.5);ctx.fill();
    ctx.fillStyle='rgba(255,250,220,.9)';ctx.beginPath();ctx.arc(e+1,0,2,0,7);ctx.fill();}
  // шар прицельной системы на носу
  ctx.fillStyle='#2a2d2f';ctx.beginPath();ctx.arc(51,0,4.4,0,7);ctx.fill();
  ctx.fillStyle='#4c6a85';ctx.fillRect(53.2,-2.6,1.6,2);ctx.fillRect(53.2,.6,1.6,2);
  // огни: красный — левое крыло, зелёный — правое, белый строб на хвосте (мигает, когда винт крутится)
  ctx.fillStyle='#ff3030';ctx.fillRect(2,-31,3,1.6);ctx.fillStyle='#30ff6a';ctx.fillRect(2,29.4,3,1.6);
  ctx.fillStyle=rpm>.1&&(time*1.2%1)<.1?'#fff':'#555';ctx.beginPath();ctx.arc(-107,0,1.1,0,7);ctx.fill();
  // несущий винт и РЛС над втулкой
  heliBlades(c,HELI_R,4.2,5);
  ctx.fillStyle='#3a3d42';ctx.beginPath();ctx.arc(0,0,4,0,7);ctx.fill();
  ctx.fillStyle=lt;ctx.beginPath();ctx.arc(0,0,6.5,0,7);ctx.fill();
  ctx.fillStyle=shade(lt,.15);ctx.beginPath();ctx.arc(-1.4,-1.4,3,0,7);ctx.fill();
  ctx.restore();
}
// площадка с «H» у военной части — под всем остальным (до машин)
function drawHeliPad(L,Rr,Tp,B){
  const P=heliPadSpot;if(!P||P.x<L-120||P.x>Rr+120||P.y<Tp-120||P.y>B+120)return;
  ctx.save();ctx.translate(P.x,P.y);
  ctx.fillStyle='rgba(70,72,66,.85)';ctx.beginPath();ctx.arc(0,0,64,0,7);ctx.fill();
  ctx.strokeStyle='rgba(235,235,220,.75)';ctx.lineWidth=3;ctx.beginPath();ctx.arc(0,0,56,0,7);ctx.stroke();
  ctx.fillStyle='rgba(235,235,220,.8)';ctx.fillRect(-16,-20,6,40);ctx.fillRect(10,-20,6,40);ctx.fillRect(-10,-3,20,6);
  ctx.restore();
}
// вертолёты в воздухе и снаряды пушки — после домов, поверх всего наземного
function drawHelisAloft(L,Rr,Tp,B){
  for(const s of heliShots){const v=Math.hypot(s.vx,s.vy)||1;ctx.strokeStyle='rgba(255,220,120,.95)';ctx.lineWidth=1.6;
    ctx.beginPath();ctx.moveTo(s.x,s.y);ctx.lineTo(s.x-s.vx/v*16,s.y-s.vy/v*16);ctx.stroke();}
  for(const r of heliRockets){ctx.save();ctx.translate(r.x,r.y);ctx.rotate(r.a);
    ctx.fillStyle='rgba(255,170,70,'+(.6+FR()*.4)+')';ctx.beginPath();ctx.moveTo(-9,-1.6);ctx.lineTo(-16-FR()*6,0);ctx.lineTo(-9,1.6);ctx.fill();   // факел
    ctx.fillStyle='#c4c6b6';ctx.fillRect(-9,-1.2,13,2.4);ctx.fillStyle='#2b2d27';ctx.fillRect(3,-1.2,2.5,2.4);ctx.fillStyle='#8c8f80';ctx.fillRect(-9,-2,2.4,4);
    addLight(r.x,r.y,40,[255,170,80],.7);ctx.restore();}
  drawJetMissiles();
  for(const c of cars)if(heliAloft(c)&&c.x>L-150&&c.x<Rr+150&&c.y>Tp-150&&c.y<B+150)drawCar(c);
}
