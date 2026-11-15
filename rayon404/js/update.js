// «Район 404» — игровой шаг: update().
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ОБНОВЛЕНИЕ ----------
function update(){
  chTick++;
  const k=dt*60;time+=dt;
  if(state==='dead'||state==='busted'){stateT-=dt;if(stateT<=0){if(state==='dead'){money=Math.max(0,money-100);respawn(HOSP);toast(t('toast.hospital'),'#ff6b6b');}else{const armed=Object.keys(player.weapons).length>0;player.weapons={};player.gun='fist';player.rl=0;   // при задержании ствол изымают
    money=Math.floor(money*.7);respawn(COPS);toast(t(armed?'toast.released_armed':'toast.released'),'#7fb4ff');}}}
  let pc=null;
  if(state==='play')pc=controlPlayer(k);
  player.up=!player.car&&onFootBridge(player.x,player.y);
  actPress=false;player.punch=Math.max(0,player.punch-dt);
  updWeapons();

  for(const c of cars){
    let thr=0,st=0,hb=false;
    if(c.dead){c.deadT+=dt;}
    else if(c===player.car&&pc)[thr,st,hb]=pc;
    else if(c.driver==='ai')[thr,st,hb]=updAI(c);
    else hb=true;
    carPhysics(c,thr,st,hb,k);
    if(!c.dead){
      if(c.burnT>0){c.burnT-=dt;if(R()<.6)puff(c.x,c.y,R()<.5?'#ff7a1a':'#ffcf3a',1,1.5,.5,8);if(c.burnT<=0)explode(c);}
      else if(c.hp<c.spec.hp*.35&&R()<.25)puff(c.x+Math.cos(c.a)*c.spec.w/3,c.y+Math.sin(c.a)*c.spec.w/3,'#777',1,1,.9,7);
    }else if(c.deadT<8&&R()<.15)puff(c.x,c.y,'#444',1,1,1.2,9);
    if(c===player.car){player.x=c.x;player.y=c.y;}
  }
  // столкновения машин
  for(let i=0;i<cars.length;i++)for(let j=i+1;j<cars.length;j++){
    const a=cars[i],b=cars[j],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
    if(d>=36||d===0)continue;
    const ma=a.spec.mass,mb=b.spec.mass,mt=ma+mb;    // лёгкую машину толкают, тяжёлую — почти нет
    const nx=dx/d,ny=dy/d,ov=36-d;tryMove(a,-nx*ov*mb/mt,-ny*ov*mb/mt);tryMove(b,nx*ov*ma/mt,ny*ov*ma/mt);
    const rv=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;
    if(rv<0){const J=-1.3*rv/(1/ma+1/mb);a.vx-=J/ma*nx;a.vy-=J/ma*ny;b.vx+=J/mb*nx;b.vy+=J/mb*ny;
      if(-rv>1.6){damageCar(a,(-rv-1.6)*20*mb/mt);damageCar(b,(-rv-1.6)*20*ma/mt);puff(a.x+nx*18,a.y+ny*18,'#ffd27a',4,4,.3,3);
        if(a===player.car||b===player.car){shake=Math.min(12,-rv*1.5);const o=a===player.car?b:a;if(o.police&&-rv>2.8&&stars()<2)addWanted(.5);}}}
  }
  // люди
  for(const p of peds)updPed(p,k);
  peds=peds.filter(p=>!p.boarded);                   // копы, севшие обратно в машину
  for(const c of cars){
    const sp=Math.hypot(c.vx,c.vy),ca=Math.cos(c.a),sa=Math.sin(c.a),hw=c.spec.w/2+6,hh=c.spec.h/2+6;
    const hit=(o)=>{const dx=o.x-c.x,dy=o.y-c.y,lx=dx*ca+dy*sa,ly=-dx*sa+dy*ca;if(Math.abs(lx)>=hw||Math.abs(ly)>=hh)return null;return[lx,ly];};
    const push=(o,lx,ly,r)=>{const px=hw-Math.abs(lx),py=hh-Math.abs(ly);let ox=0,oy=0;if(px<py)ox=Math.sign(lx||1)*px;else oy=Math.sign(ly||1)*py;moveCircle(o,ca*ox-sa*oy,sa*ox+ca*oy,r);};
    for(const p of peds){if(p.dead||p.up)continue;const h=hit(p);if(!h)continue;
      if(sp>(c===player.car?2.2:5))killPed(p,c===player.car,c.vx*.7,c.vy*.7);  // трафик пешеходов не давит, только толкает
      else{push(p,h[0],h[1],6);if(sp>1&&p.flee<=0){p.flee=1.5;p.fx=c.x;p.fy=c.y;}}}
    if(!player.car&&!player.up&&state==='play'){const h=hit(player);if(h){
      if(sp>3.2&&c.driver){hurtPlayer(sp*5);moveCircle(player,c.vx*3,c.vy*3,7);c.vx*=.6;c.vy*=.6;}else push(player,h[0],h[1],7);}}
  }
  // деньги
  for(const m of cash){m.t+=dt;if(state==='play'&&Math.hypot(m.x-player.x,m.y-player.y)<(player.car?30:22)){money+=m.v;addFloat(m.x,m.y,'+$'+m.v,'#6dff8a');m.v=0;}}
  cash=cash.filter(m=>m.v>0);
  // полиция
  if(state==='play'){
    copT-=dt;
    const cops=cars.filter(c=>c.police&&!c.dead&&c.driver==='ai');
    const foot=peds.filter(p=>p.cop&&!p.dead),footCars=new Set(foot.map(p=>p.car));   // машина, чьи копы ушли пешком, — тоже в деле
    const need=LAW.cars_by_stars[stars()];
    if(copT<=0&&cops.length+cars.filter(c=>!c.dead&&c.driver!=='ai'&&footCars.has(c)).length<need){spawnCar(650,1150,true);copT=1.2;}
    if(stars()>=2){let n=foot.length;const cap=LAW.foot_cap_by_stars[stars()];   // с двух звёзд — выходят из машин
      for(const c of cops){if(n>=cap)break;const d=Math.hypot(c.x-player.x,c.y-player.y),k=crewOf(c);
        if(k>0&&d<200&&(!player.car||Math.abs(fwdOf(c))<2.2)&&rayClear(c.x,c.y,player.x,player.y)){deployCops(c,k);n+=k;}}}
    if(stars()>0){
      const seen=cops.some(c=>Math.hypot(c.x-player.x,c.y-player.y)<430)||foot.some(p=>Math.hypot(p.x-player.x,p.y-player.y)<430);
      if(seen)calm=0;else{calm+=dt;if(calm>9){wanted=Math.max(0,Math.floor(wanted)-1);calm=0;toast(t(wanted<1?'wanted.lost':'wanted.losing'),'#9fe39f',2);}}
      let near=false;const pspd=player.car?Math.hypot(player.car.vx,player.car.vy):0;
      for(const c of cops){const d=Math.hypot(c.x-player.x,c.y-player.y);if(d<(player.car?50:62)&&Math.abs(fwdOf(c))<2.6){near=true;break;}}
      if(!player.car&&foot.some(p=>Math.hypot(p.x-player.x,p.y-player.y)<26))near=true;   // пеший коп вплотную — тоже задержание
      if(near&&(!player.car||pspd<1.2))bustT+=dt;else bustT=Math.max(0,bustT-dt*2);
      if(bustT>(player.car?2.6:1.4)){state='busted';stateT=3;bustT=0;if(player.car){player.car.driver=null;}}
    }else{calm=0;bustT=0;}
  }
  if(state==='play'){updTaxi();updVig();}
  updGangCars();
  // миссия и перекраска
  if(state==='play'&&player.car&&!player.car.dead){
    const c=player.car,sp=Math.hypot(c.vx,c.vy);
    if(mission&&!(taxi&&taxi.stage==='ride')&&!vig&&Math.hypot(c.x-mission.x,c.y-mission.y)<60&&sp<4){
      const rew=DELIVERY.base+Math.round(Math.max(0,c.hp)/c.spec.hp*DELIVERY.per_condition)+c.spec.bonus;
      money+=rew;addFloat(c.x,c.y,'+$'+rew,'#6dff8a');toast(t('toast.delivered',{n:rew}),'#6dff8a');
      player.car=null;cars.splice(cars.indexOf(c),1);newMission();
    }else if(Math.hypot(c.x-GARAGE.x,c.y-GARAGE.y)<70&&sp<4&&!c.sprayed){
      c.sprayed=true;
      if(wanted<1&&c.hp>=c.spec.hp)toast(t('toast.repaint_not_needed'),'#7fb4ff',1.6);
      else if(money<100)toast(t('toast.repaint_cost'),'#ff6b6b',1.6);
      else{money-=100;wanted=0;c.hp=c.spec.hp;c.burnT=-1;c.col=pickOne(REPAINT);toast(t('toast.repainted'),'#7fb4ff');puff(c.x,c.y,'#9ecbff',20,5,.8,8);}
    }
    if(Math.hypot(c.x-GARAGE.x,c.y-GARAGE.y)>120)c.sprayed=false;
  }
  // частицы
  for(const p of parts){p.x+=p.vx*k;p.y+=p.vy*k;p.vx*=Math.pow(.93,k);p.vy*=Math.pow(.93,k);p.life-=dt;}
  parts=parts.filter(p=>p.life>0);
  for(const f of floats){f.y-=.7*k;f.life-=dt;}floats=floats.filter(f=>f.life>0);
  popT-=dt;if(popT<=0){population();popT=.5;
    const q=nearest(player.x,player.y),e=EDGES[q.e];streetName=q.d<e.hw+SW+U(30)?e.name:streetName&&q.d<e.hw+SW+U(120)?streetName:'';}
  toastT-=dt;carNameT-=dt;starCD=Math.max(0,starCD-dt);hurtFlash=Math.max(0,hurtFlash-dt);shake*=Math.pow(.85,k);
  // камера
  const sp=player.car?Math.hypot(player.car.vx,player.car.vy):0;
  const look=player.car?18:0;
  const tx=player.x+(player.car?player.car.vx*look:0),ty=player.y+(player.car?player.car.vy*look:0);
  cam.x+=(tx-cam.x)*Math.min(1,.12*k);cam.y+=(ty-cam.y)*Math.min(1,.12*k);
  const base=clamp(Math.min(VW,VH)/520,.62,1.25),tz=base*zoomMul*(1-Math.min(.3,sp/22));
  cam.z+=(tz-cam.z)*Math.min(1,.08*k);
  // кнопки
  const lc=t(player.car?'buttons.exit':'buttons.enter'),la=t(player.car?'buttons.handbrake':player.gun==='fist'?'buttons.punch':'buttons.fire');
  if(bCar.textContent!==lc)bCar.textContent=lc;if(bAct.textContent!==la)bAct.textContent=la;
  {const own=Object.keys(player.weapons).length>0,d=own&&!player.car?'block':'none',lg=t(player.gun==='fist'?'buttons.gun':'buttons.fist');
    if(bGun.style.display!==d)bGun.style.display=d;if(bGun.textContent!==lg)bGun.textContent=lg;}
  {const cur=player.gun!=='fist'&&!player.car&&state==='play'?'crosshair':'';if(cv.style.cursor!==cur)cv.style.cursor=cur;}
  {const show=!!(taxi||(player.car&&player.car.type==='taxi'&&!player.car.dead)),lt=taxi?t('buttons.stop')+String.fromCharCode(10)+t('buttons.shift'):t('buttons.taxi'),d=show?'block':'none';
    if(bTaxi.style.display!==d)bTaxi.style.display=d;if(bTaxi.textContent!==lt){bTaxi.textContent=lt;bTaxi.style.whiteSpace='pre-line';}}
  {const show=!!(vig||isPolice(player.car)),lt=vig?t('buttons.stop')+String.fromCharCode(10)+t('buttons.patrol'):t('buttons.patrol'),d=show?'block':'none';
    if(bVig.style.display!==d)bVig.style.display=d;if(bVig.textContent!==lt){bVig.textContent=lt;bVig.style.whiteSpace='pre-line';}}
}
