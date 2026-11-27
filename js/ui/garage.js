// «Район 404» — справочник машин (кнопка «МАШИНЫ» в главном меню).
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- СПРАВОЧНИК МАШИН (кнопка «МАШИНЫ» в главном меню) ----------
// рисуется той же drawCar по SPECS — новая машина в data/vehicles.json появится здесь сама. Пока открыт — игра на паузе.
// все машины в одном масштабе (видно, кто крупнее); клик/тап по карточке — другой цвет; колесо/тяни — прокрутка
const GR={open:false,cars:null,scroll:0,t:0,drag:null};
// разгон — время 0→60 км/ч той же физикой, что в игре (ptAccelTime), считается один раз; у вертолёта мотора и разгона в этом смысле нет
const grT60=s=>s.heli?null:s.t60!==undefined?s.t60:(s.t60=ptAccelTime(s,60*(PXM/WS)/DATA_PXM));   // 60 км/ч по спидометру этой карты
const GR_STATS=[[t('garage.speed'),s=>s.max,s=>t('garage.speed_value',{n:Math.round(s.max*60/(PXM/WS)*3.6)})],
  [t('garage.accel'),s=>grT60(s)?1/grT60(s):0,s=>grT60(s)?t('garage.accel_value',{n:grT60(s).toFixed(1)}):'—'],
  [t('garage.engine'),s=>s.heli?0:s.engine.hp,s=>s.heli?'—':t('garage.engine_value',{hp:s.engine.hp,g:s.engine.gears})],
  [t('garage.turn'),s=>s.turn*s.steer**.25,s=>s.steer<.75?t('garage.heavy_steering'):''],
  [t('garage.health'),s=>s.hp,s=>s.hp+''],[t('garage.mass'),s=>s.mass,s=>'×'+s.mass.toFixed(1)],[t('garage.seats'),s=>s.seats,s=>s.seats+'']];
const grMax=GR_STATS.map(([,f])=>Math.max(...Object.values(SPECS).map(f)));
// шуточное описание (locales › car_blurbs) — по словам в строки шириной w; кэш на ширину карточки
const GR_BLURB_FONT='italic 12px system-ui',GR_BLURB_LH=15;
let grBlurbW=-1,grBlurbs={},grBlurbN=0;
function grWrapBlurbs(w){
  if(w===grBlurbW)return;grBlurbW=w;grBlurbs={};grBlurbN=0;
  ctx.save();ctx.font=GR_BLURB_FONT;
  for(const[id,s]of Object.entries(SPECS)){const lines=[];let cur='';
    for(const word of(s.blurb||'').split(/\s+/).filter(Boolean)){const tryS=cur?cur+' '+word:word;
      if(cur&&ctx.measureText(tryS).width>w){lines.push(cur);cur=word;}else cur=tryS;}
    if(cur)lines.push(cur);grBlurbs[id]=lines;grBlurbN=Math.max(grBlurbN,lines.length);}
  ctx.restore();
}
function grLayout(){
  const pad=12,cols=clamp(Math.floor((VW-pad)/(250+pad)),1,4),cw=(VW-pad*(cols+1))/cols;
  const maxW=Math.max(...Object.values(SPECS).map(s=>s.w)),maxH=Math.max(...Object.values(SPECS).map(s=>s.h));
  grWrapBlurbs(cw-24);const head=52+grBlurbN*GR_BLURB_LH;     // заголовок, роль и описание — одной высоты у всех карточек
  const s=Math.min(2.6,(cw-36)/maxW),carH=maxH*s+18,ch=head+carH+GR_STATS.length*17+10;
  const rows=Math.ceil(Object.keys(SPECS).length/cols),top=64;
  return{pad,cols,cw,ch,s,carH,head,top,total:rows*(ch+pad)+pad};
}
function grClamp(){const L=grLayout();GR.scroll=clamp(GR.scroll,0,Math.max(0,L.top+L.total-VH));}
function openGarage(){
  if(GR.open)return;if(BM.open)closeBigMap();
  if(state==='menu')document.getElementById('menu').style.display='none';   // из главного меню: меню прячем, на закрытии вернём
  GR.cars=Object.keys(SPECS).map(tv=>makeCar(tv,0,0,0,null));GR.open=true;GR.scroll=0;GR.drag=null;
  joy=null;ptrs.clear();pinch=null;btnAct=false;document.getElementById('btns').style.visibility='hidden';
}
function closeGarage(){if(!GR.open)return;GR.open=false;GR.cars=null;if(state==='menu')document.getElementById('menu').style.display='';
  if(PAUSE.open)pauseShow(true);else document.getElementById('btns').style.visibility='';   // открыли из меню паузы — вернуться в него
  last=performance.now();}
function grTap(sx,sy){
  const r=bmCloseRect();if(sx>=r.x&&sx<=r.x+r.w&&sy>=r.y&&sy<=r.y+r.h){closeGarage();return;}
  const L=grLayout(),y=sy+GR.scroll-L.top-L.pad;if(y<0)return;
  const col=Math.floor((sx-L.pad)/(L.cw+L.pad)),row=Math.floor(y/(L.ch+L.pad));
  if(col<0||col>=L.cols||(sx-L.pad)%(L.cw+L.pad)>L.cw||y%(L.ch+L.pad)>L.ch)return;
  const i=row*L.cols+col;if(GR.cars[i])GR.cars[i]=makeCar(GR.cars[i].type,0,0,0,null);   // перекрасить
}
function drawGarage(){
  GR.t+=dt;
  {const v=700*dt,d=(keys.KeyS||keys.ArrowDown?1:0)-(keys.KeyW||keys.ArrowUp?1:0);if(d)GR.scroll+=d*v;}grClamp();
  const L=grLayout();
  ctx.setTransform(DPR,0,0,DPR,0,0);ctx.fillStyle='#0b0d10';ctx.fillRect(0,0,VW,VH);
  ctx.save();ctx.beginPath();ctx.rect(0,L.top-4,VW,VH-L.top+4);ctx.clip();
  const t0=time;time=GR.t;                            // мигалки крутятся и на паузе
  GR.cars.forEach((c,i)=>{
    const s=c.spec,x=L.pad+(i%L.cols)*(L.cw+L.pad),y=L.top+L.pad+Math.floor(i/L.cols)*(L.ch+L.pad)-GR.scroll;
    if(y>VH||y+L.ch<0)return;
    ctx.fillStyle='rgba(255,255,255,.06)';ctx.strokeStyle='rgba(255,255,255,.14)';ctx.lineWidth=1;rr(x,y,L.cw,L.ch,10);ctx.fill();ctx.stroke();
    ctx.textAlign='left';ctx.fillStyle='#ffd23a';ctx.font='800 15px system-ui';ctx.fillText(s.name,x+12,y+22);
    ctx.fillStyle='#9aa0a8';ctx.font='12px system-ui';ctx.fillText(c.spec.role||c.type,x+12,y+40);
    ctx.textAlign='right';ctx.fillStyle='#5d636b';ctx.fillText(c.type,x+L.cw-12,y+22);
    ctx.textAlign='left';ctx.fillStyle='#d8c48e';ctx.font=GR_BLURB_FONT;
    (grBlurbs[c.type]||[]).forEach((ln,k)=>ctx.fillText(ln,x+12,y+58+k*GR_BLURB_LH));
    // асфальт с разметкой и сама машина в масштабе L.s
    const ay=y+L.head-2;ctx.fillStyle='#2b2d31';rr(x+8,ay,L.cw-16,L.carH,6);ctx.fill();
    ctx.fillStyle='rgba(255,255,255,.18)';for(let k=x+16;k<x+L.cw-24;k+=26)ctx.fillRect(k,ay+L.carH-5,14,2);
    ctx.save();ctx.translate(x+L.cw/2,ay+L.carH/2-3);ctx.scale(L.s,L.s);drawCar(c);ctx.restore();
    // характеристики
    GR_STATS.forEach(([lab,f,txt],j)=>{const ry=ay+L.carH+16+j*17,bx=x+82,bw=L.cw-82-92;
      ctx.textAlign='left';ctx.fillStyle='#c8ccd2';ctx.font='12px system-ui';ctx.fillText(lab,x+12,ry);
      ctx.fillStyle='rgba(255,255,255,.1)';ctx.fillRect(bx,ry-8,bw,7);
      ctx.fillStyle=j===4?'#6dd58a':j===5?'#7fb4ff':'#ffd23a';ctx.fillRect(bx,ry-8,bw*f(s)/grMax[j],7);
      ctx.textAlign='right';ctx.fillStyle='#8a9098';ctx.font='11px system-ui';ctx.fillText(txt(s),x+L.cw-10,ry);});
  });
  time=t0;ctx.restore();
  ctx.textAlign='left';ctx.font='900 20px system-ui';outlined(t('garage.title'),16,34,'#ffd23a',4);
  ctx.font='12px system-ui';ctx.fillStyle='#9aa0a8';
  ctx.fillText(t(isCoarse()?'garage.hint_touch':'garage.hint_keys'),16,52);
  const r=bmCloseRect();ctx.fillStyle='rgba(20,20,20,.75)';ctx.strokeStyle='rgba(255,255,255,.6)';ctx.lineWidth=2;rr(r.x,r.y,r.w,r.h,10);ctx.fill();ctx.stroke();
  ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(r.x+14,r.y+14);ctx.lineTo(r.x+r.w-14,r.y+r.h-14);ctx.moveTo(r.x+r.w-14,r.y+14);ctx.lineTo(r.x+14,r.y+r.h-14);ctx.stroke();
}
