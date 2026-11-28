// «Район 404» — интерфейс поверх игры.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
function outlined(txt,x,y,col,lw=4){ctx.lineWidth=lw;ctx.strokeStyle='#000';ctx.strokeText(txt,x,y);ctx.fillStyle=col;ctx.fillText(txt,x,y);}
// зона под миникартой, где показано оружие (для тапа)
const gunHudHit=(x,y)=>Object.keys(player.weapons).length>0&&!player.car&&x>=VW-MM-12&&x<=VW-4&&y>12+MM&&y<12+MM+50;
function drawHUD(){
  ctx.setTransform(DPR,0,0,DPR,0,0);
  if(state==='menu')return;
  if(CUT.on){drawStoryHud();return;}                // кат-сцена: только полосы, реплики и затемнение (story.js)
  if(waypoint&&Math.hypot(waypoint.x-player.x,waypoint.y-player.y)<UM(60)){waypoint=null;toast(t('toast.waypoint_reached'),'#d9a3ff',1.6);}
  if(waypoint)edgeArrow(waypoint.x,waypoint.y,'#c45cff');
  {const rt=rideTarget();if(rt)edgeArrow(rt.x,rt.y,'#ffd23a');}   // вызванное такси (missions/ride.js)
  const gn=garageNear(player.x,player.y);if(stars()>0)edgeArrow(gn.x,gn.y,'#3d8bff');   // к ближайшей мастерской
  const tt=taxiTarget();if(tt)edgeArrow(tt.x,tt.y,'#ffd23a');
  const jt=paraTargets().concat(ffTargets(),burgTargets());for(const g of jt.slice(0,5))edgeArrow(g.x,g.y,g.col);
  const vt=vigTargets();for(const tv of vt.slice(0,4))edgeArrow(tv.x,tv.y,'#ff3a3a');
  for(const m of STORY.marks)edgeArrow(m.x,m.y,m.col);   // цель сюжетного шага и точки запуска миссий (story.js)
  ctx.textAlign='left';ctx.font='900 26px system-ui';
  outlined('$'+String(money).padStart(7,'0'),14,38,'#5fe37a');
  ctx.font='900 24px system-ui';
  const blink=calm>LAW.lose_star_after_s[stars()]-5&&(time*4|0)%2===0;
  for(let i=0;i<MAXSTARS;i++){const on=i<stars();outlined('★',14+i*26,68,on?(blink?'#7a6a2a':'#ffd23a'):'rgba(120,120,120,.6)',3);}
  ctx.fillStyle='rgba(0,0,0,.6)';ctx.fillRect(14,80,130,10);ctx.fillStyle='#e8433a';ctx.fillRect(16,82,126*player.hp/player.maxHp,6);
  ctx.save();ctx.translate(156,85);drawHeartIcon(ctx,.5);ctx.restore();
  let hy=94;
  if(player.armor>0){ctx.fillStyle='rgba(0,0,0,.6)';ctx.fillRect(14,hy,130,8);ctx.fillStyle='#b9c9db';ctx.fillRect(16,hy+2,126*Math.min(1,player.armor/player.maxArmor),4);ctx.save();ctx.translate(156,hy+4);drawVestIcon(ctx,.42);ctx.restore();hy+=12;}
  if(player.car){const c=player.car;ctx.fillStyle='rgba(0,0,0,.6)';ctx.fillRect(14,hy,130,8);ctx.fillStyle=c.burnT>0?'#ff8a1a':'#4ea3ff';ctx.fillRect(16,hy+2,126*clamp(c.hp/c.spec.hp,0,1),4);
    if(c.spec.cannon&&!c.dead){const q=1-clamp((c.reload||0)/c.spec.cannon.reload,0,1);   // перезарядка пушки: полная полоска — можно стрелять
      ctx.fillStyle='rgba(0,0,0,.6)';ctx.fillRect(14,hy+10,130,6);ctx.fillStyle=q>=1?'#ffd23a':'#8a7a3a';ctx.fillRect(16,hy+11.5,126*q,3);}
    if(c.gear!=null&&!c.spec.heli){const e=c.spec.engine,hot=c.erpm>e.max*.97||time-(c.gearDeny??-9)<.35;   // передача и скорость; у отсечки и «не пускает» — красным
      const gs=c.gear<0?t('hud.gear_reverse'):c.gear===0?t('hud.gear_neutral'):c.gear;
      ctx.textAlign='left';ctx.font='bold 12px system-ui';
      outlined(t('hud.car_speed',{g:manualBox?t('hud.gear_manual',{g:gs}):gs,n:Math.round(Math.hypot(c.vx,c.vy)*60/(PXM/WS)*3.6)}),150,hy+8,hot?'#ff6b6b':'#e6e6e6',3);}}
  if(streetName){ctx.font='bold 14px system-ui';outlined(streetName,14,126,'#e6e6e6',3);}
  if(taxi){ctx.font='900 15px system-ui';let s=t('taxi.hud'),col='#ffd23a';
    if(taxi.retry>0)s+=' · '+t('taxi.searching');
    else if(taxi.stage==='pickup')s+=' · '+(taxi.walk?t('taxi.boarding'):t('taxi.client_at',{n:Math.round(Math.hypot(taxi.ped.x-player.x,taxi.ped.y-player.y)/PXM)}));
    else{const l=Math.max(0,taxi.T-taxi.t);s+=' · '+(l/60|0)+':'+String(l%60|0).padStart(2,'0')+' · ☺ '+Math.max(0,Math.round(taxi.comfort))+'%';if(l<10&&(time*4|0)%2)col='#ff6b6b';}
    if(taxiStreak)s+=' · '+t('taxi.streak',{n:taxiStreak});
    {const nu=taxiNextUnlock();if(nu)s+=' · '+t('taxi.progress',{n:taxiRides,m:SPECS[nu].unlock.rides});}   // сколько до следующей машины в трафике
    outlined(s,14,150,col,3);
    if(taxi.stage==='ride'&&taxi.street){ctx.font='bold 13px system-ui';outlined('→ '+taxi.street,14,170,'#ffe9a8',3);}
    if(taxi.stage==='ride'&&taxi.street&&taxi.t<3.5){ctx.textAlign='center';ctx.font='900 17px system-ui';outlined(t('taxi.address',{street:taxi.street}),VW/2,VH*.28+26,'#ffe9a8',4);ctx.textAlign='left';}}
  if(vig){ctx.font='900 15px system-ui';let s=t('patrol.hud',{n:vig.L}),col='#7fb4ff';
    if(vig.retry>0)s+=' · '+(isPatrolCar(player.car)?t('patrol.waiting'):t('patrol.return',{n:Math.ceil(vig.back)}));
    else{const l=Math.max(0,vig.T-vig.t);s+=' · '+nBand(vig.left)+' · '+(l/60|0)+':'+String(l%60|0).padStart(2,'0');if(l<15&&(time*4|0)%2)col='#ff6b6b';}
    if(vig.retry>0&&!isPatrolCar(player.car)&&(time*4|0)%2)col='#ff6b6b';
    outlined(s,14,taxi?172:150,col,3);}
  if(jobActive()){ctx.font='900 15px system-ui';const[s,col]=para?paraHud():burg?burgHud():ffHud();outlined(s,14,150,col,3);}
  drawRaceHud();                                    // гонка: место, таблица, отсчёт (missions/race.js)
  drawClock();                                      // часы (render/light.js)
  // миникарта
  // радар: перерисовать, если игрок отъехал от центра готовой картинки
  if(CM&&!HELLK&&(Math.abs(player.x-mmOrg.x-RCW/2)>RCW/2-VIEWW||Math.abs(player.y-mmOrg.y-RCW/2)>RCW/2-VIEWW))renderRadar(player.x-RCW/2,player.y-RCW/2);
  const mx=VW-MM-12,my=12,vw=VIEWW*mmSc,sx0=clamp((player.x-mmOrg.x)*mmSc-vw/2,0,RCS-vw),sy0=clamp((player.y-mmOrg.y)*mmSc-vw/2,0,RCS-vw),k=MM/vw;
  ctx.globalAlpha=.9;ctx.drawImage(mm,sx0,sy0,vw,vw,mx,my,MM,MM);ctx.globalAlpha=1;ctx.strokeStyle='#000';ctx.lineWidth=2;ctx.strokeRect(mx,my,MM,MM);
  // pin — прижать к краю миникарты, если цель за её пределами
  const dot=(x,y,c,r,pin)=>{let px=((x-mmOrg.x)*mmSc-sx0)*k,py=((y-mmOrg.y)*mmSc-sy0)*k;if(px<0||py<0||px>MM||py>MM){if(!pin)return;px=clamp(px,3,MM-3);py=clamp(py,3,MM-3);}ctx.fillStyle=c;ctx.beginPath();ctx.arc(mx+px,my+py,r,0,7);ctx.fill();};
  for(const m of STORY.marks)if(!m.icon)dot(m.x,m.y,m.col,4,true);
  for(const m of STORY.marks)if(m.icon){const px=((m.x-mmOrg.x)*mmSc-sx0)*k,py=((m.y-mmOrg.y)*mmSc-sy0)*k;   // значок миссии (start.icon): эмодзи на тёмной подложке, у края — прижат
    const X=mx+clamp(px,10,MM-10),Y=my+clamp(py,10,MM-10);ctx.fillStyle='rgba(20,20,20,.85)';ctx.strokeStyle=m.col;ctx.lineWidth=2;ctx.beginPath();ctx.arc(X,Y,9,0,7);ctx.fill();ctx.stroke();
    ctx.font='12px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff';ctx.fillText(m.icon,X,Y+1);ctx.textBaseline='alphabetic';}
  if(tt)dot(tt.x,tt.y,'#ffd23a',4,true);
  for(const h of HOSPITALS)dot(h.x,h.y,'#ff5a5a',2.5);   // больницы — красные точки
  for(const g of jt)dot(g.x,g.y,g.col,g.car===false?3:4,true);
  if(waypoint)dot(waypoint.x,waypoint.y,'#c45cff',4,true);
  for(const S of DEPOTS)dot(S.apron[0],S.apron[1],'#b36bff',4,false);   // склады грабителей
  for(const it of items)if(it.kind==='star')dot(it.x,it.y,'#fff3a0',3);else if(it.kind==='repair')dot(it.x,it.y,'#7fb4ff',3);   // звёзды, снимающие розыск
  for(const rb of roadblocks)if(!rb.done)dot(rb.x,rb.y,(time*4|0)%2?'#ff3a3a':'#ffd23a',4,true);   // блокпост — мигает красно-жёлтым
  for(const tv of vt)dot(tv.x,tv.y,'#ff2020',tv.car?4:3,true);
  dot(player.x,player.y,'#fff',3.5);
  // оружие: под миникартой — значок, патроны в магазине / в запасе, полоска перезарядки; на телефоне тап сюда — следующее оружие
  if(WEAPONS[player.gun].melee&&Object.keys(player.weapons).length&&!player.car){ctx.textAlign='right';ctx.font='900 16px system-ui';outlined(WEAPONS[player.gun].label.toLocaleUpperCase(),VW-12,my+MM+22,'#e6e6e6',3);}
  if(!WEAPONS[player.gun].melee&&player.weapons[player.gun]){const g=player.weapons[player.gun],wp=WEAPONS[player.gun],y=my+MM+24;
    ctx.save();ctx.translate(mx+(longGun(player.gun)?24:14),y-6);drawGunIcon(ctx,player.gun,1.5,'#e6e6e6');ctx.restore();
    const mag=wp.clip>wp.shells;   // есть настоящий магазин («в магазине / запас»); у дробовика и двустволки — просто общий счёт
    ctx.textAlign='right';ctx.font='900 20px system-ui';outlined(mag?g.clip+' / '+g.ammo:String(g.clip+g.ammo),VW-12,y,g.clip+(mag?0:g.ammo)===0?'#ff6b6b':'#fff',3);
    if(player.rl>0){ctx.fillStyle='rgba(0,0,0,.6)';ctx.fillRect(mx,y+8,MM,6);ctx.fillStyle='#ffd23a';ctx.fillRect(mx+1,y+9,(MM-2)*(1-player.rl/wp.reload),4);}}
  ctx.textAlign='center';ctx.font='bold 14px system-ui';
  const mh=metroHint(),jh=mh||paraHint()||ffHint()||burgHint(),hk=jh?jh:vig?(vig.retry>0?(isPatrolCar(player.car)?'patrol_wait':'patrol_return'):heliCar()?'patrol_heli':'patrol_ram'):isPatrolCar(player.car)&&!taxi?(isCoarse()?'patrol_touch':'patrol_keys'):!taxi&&isTaxiCar(player.car)?(isCoarse()?'taxi_touch':'taxi_keys'):taxi&&!(taxi.retry>0)?(taxi.stage==='ride'?'taxi_ride':'taxi_pickup'):!player.car?'find_car':'',hint=hk?t('hints.'+hk):'';
  drawMetroHud();                                   // табло метро: следующая станция / куда поезд (metro.js)
  if(state==='play'&&!HELLK&&(stars()===0||mh))outlined(hint,VW/2,VH-(matchMedia('(pointer:coarse)').matches?200:26),'#e6e6e6',3);
  drawBurgHud();                                    // взлом сигнализации (missions/burglar.js)
  if(bustT>0&&!player.car){ctx.font='900 18px system-ui';outlined(t('hud.busting'),VW/2,120,'#7fb4ff');ctx.fillStyle='rgba(0,0,0,.6)';ctx.fillRect(VW/2-60,128,120,8);ctx.fillStyle='#7fb4ff';ctx.fillRect(VW/2-58,130,116*Math.min(1,bustT/(player.car?2.6:1.4)),4);}
  if(carNameT>0&&player.car){ctx.globalAlpha=clamp(carNameT*2,0,1);ctx.font='italic 900 26px system-ui';outlined(carName,VW/2,VH*.7,'#f4f4f4',4);ctx.globalAlpha=1;}
  if(toastT>0){ctx.globalAlpha=clamp(toastT*2,0,1);ctx.font='900 18px system-ui';outlined(toastMsg,VW/2,VH*.28,toastCol);ctx.globalAlpha=1;}
  if(hurtFlash>0){ctx.fillStyle=`rgba(255,0,0,${hurtFlash*.5})`;ctx.fillRect(0,0,VW,VH);}
  if(state==='dead'||state==='busted'){
    ctx.fillStyle='rgba(0,0,0,.45)';ctx.fillRect(0,0,VW,VH);
    ctx.font=`900 ${Math.min(72,VW/7)|0}px system-ui`;
    outlined(t(state==='dead'?'hud.wasted':'hud.busted'),VW/2,VH/2,state==='dead'?'#d92b2b':'#4c8dff',6);
  }
  if(joy){const[jx,jy]=joyVec();ctx.strokeStyle='rgba(255,255,255,.4)';ctx.lineWidth=3;ctx.beginPath();ctx.arc(joy.ox,joy.oy,60,0,7);ctx.stroke();
    ctx.fillStyle='rgba(255,255,255,.35)';ctx.beginPath();ctx.arc(joy.ox+jx*60,joy.oy+jy*60,24,0,7);ctx.fill();}
  drawStoryHud();                                   // цель, таймер, реплика, плашка миссии, затемнение (story.js)
}

// кнопки на экране (input.js): подписи и какие видны — раз в кадр из main.js, а не в каждом шаге update()
function updButtons(){
  const lc=t(player.car?'buttons.exit':'buttons.enter'),la=t(tankCar()||heliCar()?'buttons.fire':player.car?'buttons.handbrake':player.gun==='fist'?'buttons.punch':'buttons.fire');
  if(bCar.textContent!==lc)bCar.textContent=lc;if(bAct.textContent!==la)bAct.textContent=la;
  {const own=Object.keys(player.weapons).length>0,hc=!!heliCar(),d=own&&!player.car||hc?'block':'none',ids=ownedGuns(),lg=hc?t('buttons.rockets'):WEAPONS[ids[(ids.indexOf(player.gun)+1)%ids.length]].label.toLocaleUpperCase();   // на кнопке — какое оружие возьмём; в вертолёте — ракеты
    if(bGun.style.display!==d)bGun.style.display=d;if(bGun.textContent!==lg)bGun.textContent=lg;}
  {const cur=state==='play'&&((player.gun!=='fist'||mouse.alt)&&!player.car||hoseCar()||tankCar())?'crosshair':'';if(cv.style.cursor!==cur)cv.style.cursor=cur;}
  {const show=!!(player.car&&(taxi||(isTaxiCar(player.car)&&!player.car.dead))),lt=taxi?t('buttons.stop')+String.fromCharCode(10)+t('buttons.shift'):t('buttons.taxi'),d=show?'block':'none';
    if(bTaxi.style.display!==d)bTaxi.style.display=d;if(bTaxi.textContent!==lt){bTaxi.textContent=lt;bTaxi.style.whiteSpace='pre-line';}}
  {const lt=player.car?jobButton():null,d=lt?'block':'none';   // пешком кнопки подработок нет — только мешаетif(bJob.style.display!==d)bJob.style.display=d;
    if(lt&&bJob.textContent!==lt){bJob.textContent=lt;bJob.style.whiteSpace='pre-line';bJob.style.background=burg||isBurgVan(player.car)&&!para&&!ffj?'rgba(120,60,180,.7)':para||isAmbulance(player.car)&&!ffj?'rgba(200,40,50,.65)':'rgba(220,100,20,.7)';}}
  {const show=!!(player.car&&(vig||isPatrolCar(player.car))),lt=vig?t('buttons.stop')+String.fromCharCode(10)+t('buttons.patrol'):t('buttons.patrol'),d=show?'block':'none';
    if(bVig.style.display!==d)bVig.style.display=d;if(bVig.textContent!==lt){bVig.textContent=lt;bVig.style.whiteSpace='pre-line';}}
}
