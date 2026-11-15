// «Район 404» — рисование машин.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ОТРИСОВКА ----------
function drawCar(c){
  const w=c.spec.w,h=c.spec.h;
  ctx.save();ctx.translate(c.x,c.y);ctx.rotate(c.a);
  ctx.fillStyle='rgba(0,0,0,.35)';rr(-w/2+3,-h/2+4,w,h,5);ctx.fill();
  if(CAR_DRAW[c.type]){CAR_DRAW[c.type](c,w,h);ctx.restore();
    if(c.type==='fbi'&&!c.dead&&c.driver==='ai'&&stars()>0){const f=(time*8|0)%2===0;ctx.fillStyle=f?'rgba(255,40,40,.13)':'rgba(60,90,255,.13)';ctx.beginPath();ctx.arc(c.x,c.y,52,0,7);ctx.fill();}
    return;}
  const body=c.dead?'#2a2626':c.col;
  ctx.fillStyle=body;rr(-w/2,-h/2,w,h,5);ctx.fill();
  if(!c.dead){
    ctx.fillStyle=shade(c.col,-.25);ctx.fillRect(-w/2+2,-h/2,w-4,2);ctx.fillRect(-w/2+2,h/2-2,w-4,2);
    if(c.police){ctx.fillStyle='#1b2333';ctx.fillRect(w/2-9,-h/2,7,h);ctx.fillRect(-w/2+2,-h/2,6,h);}
    ctx.fillStyle='#1c2833';
    if(c.type==='van'||c.type==='swat'){ctx.fillRect(w*.22,-h/2+3,w*.12,h-6);ctx.fillStyle=shade(c.col,.18);ctx.fillRect(-w/2+3,-h/2+3,w*.68,h-6);}
    else{ctx.fillRect(w*.08,-h/2+3,w*.17,h-6);ctx.fillRect(-w*.34,-h/2+3,w*.12,h-6);ctx.fillStyle=shade(c.col,.15);ctx.fillRect(-w*.22,-h/2+3,w*.3,h-6);}
    if(c.type==='sport'){ctx.fillStyle='rgba(255,255,255,.75)';ctx.fillRect(-w/2,-2,w,4);}
    if(c.type==='taxi'){for(let i=0;i<6;i++){ctx.fillStyle=i%2?'#111':'#fff';ctx.fillRect(-w*.3+i*4,-h/2,4,2);ctx.fillRect(-w*.3+i*4,h/2-2,4,2);ctx.fillStyle=i%2?'#fff':'#111';ctx.fillRect(-w*.3+i*4,-h/2+2,4,1.5);ctx.fillRect(-w*.3+i*4,h/2-3.5,4,1.5);}
      ctx.fillStyle='#222';ctx.fillRect(-6,-5,9,10);ctx.fillStyle=c.busy?'#6b5d20':'#fff3a0';ctx.fillRect(-5,-4,7,8);}
    ctx.fillStyle='#fff6c2';ctx.fillRect(w/2-3,-h/2+2,3,4);ctx.fillRect(w/2-3,h/2-6,3,4);
    ctx.fillStyle='#a01818';ctx.fillRect(-w/2,-h/2+2,2,4);ctx.fillRect(-w/2,h/2-6,2,4);
    if(c.police){const f=(time*8|0)%2===0;ctx.fillStyle=f?'#ff2a2a':'#4466ff';ctx.fillRect(-4,-h/2+3,6,(h-6)/2);ctx.fillStyle=f?'#4466ff':'#ff2a2a';ctx.fillRect(-4,0,6,(h-6)/2);}
  }else{ctx.fillStyle='#111';ctx.fillRect(-w*.3,-h/2+3,w*.6,h-6);}
  ctx.restore();
  if(c.police&&!c.dead&&c.driver==='ai'&&stars()>0){const f=(time*8|0)%2===0;ctx.fillStyle=f?'rgba(255,40,40,.13)':'rgba(60,90,255,.13)';ctx.beginPath();ctx.arc(c.x,c.y,52,0,7);ctx.fill();}
}
// ---------- ОСОБЫЕ МАШИНЫ (перед — +x; контекст уже повёрнут, тень нарисована) ----------
function wheelsOut(xs,h,ww=8){ctx.fillStyle='#0d0d0f';for(const x of xs){ctx.fillRect(x-ww/2,-h/2-1.5,ww,3);ctx.fillRect(x-ww/2,h/2-1.5,ww,3);}}
function carLights(w,h){ctx.fillStyle='#fff6c2';ctx.fillRect(w/2-3,-h/2+2,3,4);ctx.fillRect(w/2-3,h/2-6,3,4);
  ctx.fillStyle='#a01818';ctx.fillRect(-w/2,-h/2+2,2,4);ctx.fillRect(-w/2,h/2-6,2,4);}
function drawFbiCar(c,w,h){   // чёрный джип: тонировка, рейлинги, надпись FBI, скрытые стробы
  const col=c.dead?'#2a2626':c.col;
  wheelsOut([w/2-9,-w/2+9],h,8);
  ctx.fillStyle=col;rr(-w/2,-h/2,w,h,4);ctx.fill();
  if(c.dead){ctx.fillStyle='#111';ctx.fillRect(-w*.3,-h/2+3,w*.6,h-6);return;}
  ctx.fillStyle='rgba(255,255,255,.08)';ctx.fillRect(-w/2+3,-h/2+1,w-6,1.5);
  ctx.fillStyle=shade(col,.1);ctx.fillRect(w/2-9,-h/2+3,7,h-6);ctx.fillStyle=shade(col,-.3);ctx.fillRect(w/2-9,-.4,7,.8);
  ctx.fillStyle='#0a0d12';ctx.fillRect(w/2-14,-h/2+2.5,5,h-5);ctx.fillRect(-w/2+2,-h/2+3,3,h-6);
  ctx.fillStyle=shade(col,.14);ctx.fillRect(-w/2+5,-h/2+3,w-19,h-6);
  ctx.fillStyle='#55595f';ctx.fillRect(-w/2+6,-h/2+3.5,w-21,1);ctx.fillRect(-w/2+6,h/2-4.5,w-21,1);
  ctx.fillStyle='#f2c21b';ctx.font='bold 8px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('FBI',-3,0.5);
  ctx.fillStyle='#0a0a0c';ctx.fillRect(w/2-14,-h/2-1.5,2.5,1.5);ctx.fillRect(w/2-14,h/2,2.5,1.5);
  carLights(w,h);
  const f=(time*10|0)%2===0;
  ctx.fillStyle=f?'#ff2a2a':'#222';ctx.fillRect(w/2-1.5,-3.5,1.5,3);ctx.fillStyle=f?'#222':'#4466ff';ctx.fillRect(w/2-1.5,.5,1.5,3);
  ctx.fillStyle=f?'#4466ff':'#ff2a2a';ctx.beginPath();ctx.arc(w/2-13,-h/2+6,1.6,0,7);ctx.fill();
}
function drawSoldierTop(x,y,face){   // сидящий солдат в пропорциях пешехода (drawPed), чуть ужат, чтобы влезли 4 в ряд
  ctx.save();ctx.translate(x,y);ctx.rotate(face*PI/2);ctx.scale(.85,.85);    // face: +1 — лицом к +y
  ctx.fillStyle='rgba(0,0,0,.25)';ctx.beginPath();ctx.ellipse(1.5,1.5,6,8,0,0,7);ctx.fill();
  ctx.fillStyle='#4b5a2e';ctx.beginPath();ctx.ellipse(0,0,5,8,0,0,7);ctx.fill();
  ctx.fillStyle='#3a4623';ctx.beginPath();ctx.arc(-2,-4,1.8,0,7);ctx.arc(1.5,4.5,1.6,0,7);ctx.arc(-1,2,1.2,0,7);ctx.fill();
  ctx.fillStyle='#4f5d33';ctx.beginPath();ctx.arc(0,0,5.2,0,7);ctx.fill();
  ctx.fillStyle='#3a4623';ctx.beginPath();ctx.arc(-.6,-.6,3,0,7);ctx.fill();
  ctx.restore();}
function drawArmyCar(c,w,h){  // армейский грузовик: массивный капот, кабина на двоих, открытый кузов на 6 (сидят c.troops)
  const col=c.dead?'#2a2626':c.col,hood=13,cabL=13,cab=hood+cabL,bx=-w/2,bw=w-cab-3,hx=w/2-hood,cx=hx-cabL;
  wheelsOut([w/2-7,-w/2+9,-w/2+19],h,9);
  ctx.fillStyle='#1d1f1a';ctx.fillRect(cx-4,-h/2+5,5,h-10);                                   // рама
  ctx.fillStyle=col;rr(cx,-h/2+1,cabL+2,h-2,3);ctx.fill();                                     // кабина
  ctx.fillStyle=shade(col,-.12);rr(hx,-h/2,hood,h,3);ctx.fill();                               // капот во всю ширину, с крыльями
  ctx.fillStyle=shade(col,-.08);rr(bx,-h/2,bw,h,2);ctx.fill();                                 // кузов
  if(c.dead){ctx.fillStyle='#111';ctx.fillRect(bx+3,-h/2+3,bw-6,h-6);ctx.fillRect(cx+2,-h/2+4,cab-6,h-8);return;}
  // капот: крылья по бокам, выпуклая середина с рёбрами, бампер и решётка
  ctx.fillStyle=shade(col,-.28);ctx.fillRect(hx+1,-h/2+4.5,hood-3,1);ctx.fillRect(hx+1,h/2-5.5,hood-3,1);
  ctx.fillStyle=shade(col,.08);rr(hx+1,-h/2+5.5,hood-3,h-11,2);ctx.fill();
  ctx.fillStyle=shade(col,-.2);for(let y=-4;y<=4;y+=4)ctx.fillRect(hx+3,y-.4,hood-7,.8);
  ctx.fillStyle='#22261a';ctx.fillRect(w/2-2.5,-h/2+4,2,h-8);                                  // решётка
  ctx.fillStyle='#16180f';ctx.fillRect(w/2-.8,-h/2+1,1.6,h-2);                                 // бампер
  ctx.fillStyle='#fff6c2';ctx.beginPath();ctx.arc(w/2-3,-h/2+2.8,2,0,7);ctx.arc(w/2-3,h/2-2.8,2,0,7);ctx.fill();   // круглые фары на крыльях
  // кабина: лобовое, крыша, зеркала
  ctx.fillStyle='#1c2833';ctx.fillRect(hx-3,-h/2+3,3,h-6);
  ctx.fillStyle=shade(col,.18);ctx.fillRect(cx+2,-h/2+3,cabL-6,h-6);
  ctx.fillStyle='#0f1210';ctx.fillRect(hx-3,-h/2-1.5,2.5,1.5);ctx.fillRect(hx-3,h/2,2.5,1.5);
  // кузов
  ctx.fillStyle='#3a3226';ctx.fillRect(bx+2,-h/2+2,bw-4,h-4);
  ctx.fillStyle='#2e281e';for(let x=bx+5;x<bx+bw-2;x+=4)ctx.fillRect(x,-h/2+2,.8,h-4);
  ctx.fillStyle=shade(col,-.2);ctx.fillRect(bx,-h/2,bw,2);ctx.fillRect(bx,h/2-2,bw,2);ctx.fillRect(bx,-h/2,2,h);ctx.fillRect(bx+bw-2,-h/2,2,h);
  ctx.fillStyle='#6b5d40';for(let x=bx+8;x<bx+bw-3;x+=12)ctx.fillRect(x,-h/2+1,1.2,h-2);
  const n=Math.min(6,c.troops|0);   // рисуем ровно столько, сколько сидит в кузове (3 на лавку)
  for(let i=0;i<n;i++){const row=i%2?1:-1,k=i>>1;drawSoldierTop(bx+bw-10-k*(bw-20)/2,row*(h/2-7),-row);}
  ctx.fillStyle='#a01818';ctx.fillRect(-w/2,-h/2+2,2,4);ctx.fillRect(-w/2,h/2-6,2,4);         // стопы
}
// череп-эмодзи один раз рисуем в маленький холст, потом только копируем (текст с эмодзи каждый кадр — дорого)
const SKULL=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');
  g.font='52px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('\u{1F480}',32,36);return c;})();
function drawGangCar(c,w,h){  // бандитский спорткар: чёрный, фиолетовые полосы и неон, череп на капоте
  wheelsOut([w/2-9,-w/2+9],h,7);
  if(c.dead){ctx.fillStyle='#2a2626';rr(-w/2,-h/2,w,h,6);ctx.fill();ctx.fillStyle='#111';ctx.fillRect(-w*.3,-h/2+3,w*.6,h-6);return;}
  ctx.fillStyle='rgba(160,60,255,'+(.22+Math.sin(time*4)*.06)+')';rr(-w/2-3,-h/2-3,w+6,h+6,8);ctx.fill();   // неоновая подсветка
  ctx.fillStyle='#141418';rr(-w/2,-h/2,w,h,6);ctx.fill();
  ctx.fillStyle='#8e3fd6';ctx.fillRect(-w/2+2,-h/2+1,w-4,1.6);ctx.fillRect(-w/2+2,h/2-2.6,w-4,1.6);   // полосы по бокам
  ctx.fillStyle='#0b0d12';ctx.fillRect(-w*.12,-h/2+3,w*.16,h-6);ctx.fillRect(-w*.4,-h/2+3,w*.1,h-6);    // стёкла: лобовое и заднее
  ctx.fillStyle='#1f1f26';ctx.fillRect(-w*.3,-h/2+3,w*.18,h-6);                                           // крыша
  ctx.fillStyle='#0a0a0c';ctx.fillRect(-w/2,-h/2+3,3,h-6);                                                // спойлер
  ctx.save();ctx.translate(w*.25,0);ctx.rotate(PI/2);ctx.drawImage(SKULL,-8,-8,16,16);ctx.restore();       // череп макушкой вперёд
  carLights(w,h);
}
function drawLuxCar(c,w,h,o={}){   // представительский седан: длинный капот с рёбрами, хромовая решётка и бленда, панорамная крыша, тонкие фары, сплошная полоса фонарей
  const col=c.dead?'#2a2626':c.col,lite=lum(c.col)>.55,chrome=o.chrome||'#d5d9de',badge=o.badge||chrome,glass='#0b0f15';
  const fx=w/2,hoodE=fx-16,wsE=hoodE-5,roofE=-w/2+13,rwE=roofE-4;   // перед капота → лобовое → крыша → заднее стекло → багажник
  ctx.fillStyle=col;rr(-w/2,-h/2,w,h,6);ctx.fill();
  if(c.dead){ctx.fillStyle='#111';ctx.fillRect(-w*.32,-h/2+3,w*.62,h-6);return;}
  ctx.fillStyle=shade(col,lite?-.18:-.35);ctx.fillRect(-w/2+3,-h/2,w-6,1.6);ctx.fillRect(-w/2+3,h/2-1.6,w-6,1.6);   // боковины
  // капот: две сходящиеся к решётке грани и «силовой купол» посередине
  ctx.fillStyle=shade(col,lite?.12:.1);ctx.beginPath();ctx.moveTo(hoodE,-4.5);ctx.lineTo(fx-3,-2.6);ctx.lineTo(fx-3,2.6);ctx.lineTo(hoodE,4.5);ctx.fill();
  ctx.strokeStyle=shade(col,lite?-.25:.28);ctx.lineWidth=.7;ctx.beginPath();ctx.moveTo(hoodE,-4.5);ctx.lineTo(fx-3,-2.6);ctx.moveTo(hoodE,4.5);ctx.lineTo(fx-3,2.6);ctx.stroke();
  // решётка: хромовая рамка с вертикальными ламелями, на ней — круглый стоячий значок
  ctx.fillStyle=chrome;ctx.fillRect(fx-2.6,-4,2.6,8);ctx.fillStyle='#2a2e34';for(let y=-3.2;y<3.2;y+=1.6)ctx.fillRect(fx-2.2,y,1.8,.7);
  ctx.strokeStyle=badge;ctx.lineWidth=.8;ctx.beginPath();ctx.arc(fx-4.6,0,1.5,0,7);ctx.stroke();ctx.fillStyle=badge;ctx.fillRect(fx-4.9,-.3,.6,.6);
  // фары: узкие стреловидные, с ДХО-«бровью»
  for(const s of[-1,1]){ctx.fillStyle='#e9f3ff';ctx.beginPath();ctx.moveTo(fx-.4,s*4.4);ctx.lineTo(fx-.4,s*(h/2-1.2));ctx.lineTo(fx-6,s*(h/2-1));ctx.lineTo(fx-4,s*(h/2-2.6));ctx.fill();
    ctx.fillStyle='#8fd0ff';ctx.fillRect(fx-5.4,s*(h/2-1.6)-.35,4.6,.7);}
  // остекление одним обтекаемым «колпаком» в хромовой окантовке: видно лобовое, узкие боковые окна и заднее
  ctx.fillStyle=glass;rr(rwE,-h/2+2.2,hoodE-rwE,h-4.4,3.5);ctx.fill();
  ctx.fillStyle=chrome;ctx.fillRect(rwE+2,-h/2+1.7,hoodE-rwE-4,.5);ctx.fillRect(rwE+2,h/2-2.2,hoodE-rwE-4,.5);   // хром по линии окон
  ctx.fillStyle='rgba(255,255,255,.14)';ctx.beginPath();ctx.moveTo(hoodE-1.5,-h/2+4);ctx.lineTo(hoodE-.5,-h/2+4);ctx.lineTo(wsE+1.5,h/2-4);ctx.lineTo(wsE+.5,h/2-4);ctx.fill();   // блик на лобовом
  // зеркала — маленькие капли у основания лобового
  ctx.fillStyle=col;ctx.beginPath();ctx.ellipse(hoodE-1.8,-h/2-.6,1.6,1.1,0,0,7);ctx.ellipse(hoodE-1.8,h/2+.6,1.6,1.1,0,0,7);ctx.fill();
  // длинная крыша почти во всю ширину стёкол (по бокам остаются узкие окна) и тонированная панорама
  ctx.fillStyle=shade(col,lite?-.05:.1);rr(roofE,-h/2+3,wsE-roofE,h-6,2.5);ctx.fill();
  ctx.fillStyle=o.blackout?'#050608':lite?'rgba(20,26,34,.62)':'rgba(4,6,10,.55)';rr(roofE+2,-h/2+5,wsE-roofE-4,h-10,1.5);ctx.fill();
  if(!o.blackout){ctx.fillStyle='rgba(170,200,235,.16)';ctx.fillRect(roofE+3,-h/2+5.6,(wsE-roofE-6)*.55,.9);}
  ctx.fillStyle=shade(col,lite?-.05:.1);ctx.fillRect(roofE+(wsE-roofE)*.55,-h/2+5,.7,h-10);   // перемычка панорамы
  ctx.fillStyle=shade(col,lite?-.2:-.25);ctx.fillRect(roofE+(wsE-roofE)*.42,-h/2+2.2,.6,.8);ctx.fillRect(roofE+(wsE-roofE)*.42,h/2-3,.6,.8);   // средняя стойка (длинная задняя дверь)
  // багажник с хромовой планкой
  ctx.fillStyle=shade(col,lite?-.06:.06);ctx.fillRect(-w/2+2,-h/2+4,rwE+w/2-3,h-8);
  ctx.fillStyle=chrome;ctx.fillRect(-w/2+1.4,-h/2+4,.7,h-8);
  // фонари — сплошная красная полоса во всю корму, по краям ярче
  ctx.fillStyle='#6d0f12';ctx.fillRect(-w/2,-h/2+2.2,1.6,h-4.4);
  ctx.fillStyle='#e0262b';ctx.fillRect(-w/2,-h/2+2,1.8,4);ctx.fillRect(-w/2,h/2-6,1.8,4);
}
function lum(hex){const n=parseInt(hex.slice(1),16);return((n>>16)*.299+(n>>8&255)*.587+(n&255)*.114)/255;}
function drawMafiaCar(c,w,h){   // машина мафии: тот же лимузин, но «в чёрном» — воронёный хром, глухая тонировка, золотые молдинг и значок
  drawLuxCar(c,w,h,{chrome:'#5d6168',badge:'#d8b45a',blackout:true});
  if(c.dead)return;
  ctx.fillStyle='#c9a24e';ctx.fillRect(-w/2+5,-h/2+.4,w-13,.6);ctx.fillRect(-w/2+5,h/2-1,w-13,.6);      // тонкая золотая полоса по бортам
  ctx.fillStyle='#d8b45a';ctx.fillRect(-w/2+2.6,-1.4,1.4,2.8);                                         // золотой значок на крышке багажника
  if(c.gang&&c.crew>0){ctx.fillStyle='rgba(255,170,60,.55)';ctx.beginPath();ctx.arc(-w/2+20,h/2-5,.9,0,7);ctx.fill();}   // огонёк сигары за тонировкой — внутри сидят
}
const CAR_DRAW={fbi:drawFbiCar,army:drawArmyCar,gang:drawGangCar,lux:drawLuxCar,mafia:drawMafiaCar};
