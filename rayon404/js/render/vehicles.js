// «Район 404» — рисование машин.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ОТРИСОВКА ----------
function drawCar(c){
  const w=c.spec.w,h=c.spec.h;
  ctx.save();ctx.translate(c.x,c.y);ctx.rotate(c.a);
  ctx.fillStyle='rgba(0,0,0,.35)';rr(-w/2+3,-h/2+4,w,h,5);ctx.fill();
  if(CAR_DRAW[c.type]){CAR_DRAW[c.type](c,w,h);ctx.restore();
    if(c.type==='fire'&&c.siren&&!c.dead){const f=(time*9|0)%2===0;ctx.fillStyle=f?'rgba(255,40,40,.14)':'rgba(255,240,240,.07)';ctx.beginPath();ctx.arc(c.x,c.y,58,0,7);ctx.fill();}
    if(c.type==='fbi'&&!c.dead&&(c.driver==='ai'||c.rb)&&stars()>0){const f=(time*8|0)%2===0;ctx.fillStyle=f?'rgba(255,40,40,.13)':'rgba(60,90,255,.13)';ctx.beginPath();ctx.arc(c.x,c.y,52,0,7);ctx.fill();}
    return;}
  const body=c.dead?'#2a2626':c.col;
  ctx.fillStyle=body;rr(-w/2,-h/2,w,h,5);ctx.fill();
  if(!c.dead){
    ctx.fillStyle=shade(c.col,-.25);ctx.fillRect(-w/2+2,-h/2,w-4,2);ctx.fillRect(-w/2+2,h/2-2,w-4,2);
    if(c.police){ctx.fillStyle=c.col2;ctx.fillRect(w/2-9,-h/2,7,h);ctx.fillRect(-w/2+2,-h/2,6,h);}   // вторичный цвет — поперечные полосы на капоте и багажнике
    else if(c.type==='sport'){ctx.fillStyle=c.col2;ctx.fillRect(-w/2,-2.5,w,5);}                       // продольная полоса через всю машину
    else if(c.col2!==c.col){ctx.fillStyle=c.col2;if(c.type==='van'){ctx.fillRect(-w/2+2,-h/2+.6,w-5,2.4);ctx.fillRect(-w/2+2,h/2-3,w-5,2.4);}   // фургон: полоса по бортам
      else{ctx.fillRect(-w/2+3,-h/2+2.2,w-6,.9);ctx.fillRect(-w/2+3,h/2-3.1,w-6,.9);}}                 // седан: тонкий молдинг
    ctx.fillStyle='#1c2833';
    if(c.type==='van'||c.type==='swat'){ctx.fillRect(w*.22,-h/2+3,w*.12,h-6);ctx.fillStyle=shade(c.col,.18);ctx.fillRect(-w/2+3,-h/2+3,w*.68,h-6);}
    else{ctx.fillRect(w*.08,-h/2+3,w*.17,h-6);ctx.fillRect(-w*.34,-h/2+3,w*.12,h-6);ctx.fillStyle=shade(c.col,.15);ctx.fillRect(-w*.22,-h/2+3,w*.3,h-6);}
    if(c.type==='sport'){ctx.fillStyle=c.col2;ctx.fillRect(-w*.22,-2.5,w*.3,5);}                     // полоса и по крыше (стёкла — без неё)
    if(c.type==='taxi'){for(let i=0;i<6;i++){ctx.fillStyle=i%2?c.col2:'#fff';ctx.fillRect(-w*.3+i*4,-h/2,4,2);ctx.fillRect(-w*.3+i*4,h/2-2,4,2);ctx.fillStyle=i%2?'#fff':c.col2;ctx.fillRect(-w*.3+i*4,-h/2+2,4,1.5);ctx.fillRect(-w*.3+i*4,h/2-3.5,4,1.5);}
      ctx.fillStyle='#222';ctx.fillRect(-6,-5,9,10);ctx.fillStyle=c.busy?'#6b5d20':'#fff3a0';ctx.fillRect(-5,-4,7,8);}
    ctx.fillStyle='#fff6c2';ctx.fillRect(w/2-3,-h/2+2,3,4);ctx.fillRect(w/2-3,h/2-6,3,4);
    ctx.fillStyle='#a01818';ctx.fillRect(-w/2,-h/2+2,2,4);ctx.fillRect(-w/2,h/2-6,2,4);
    if(c.police){const f=(time*8|0)%2===0;ctx.fillStyle=f?'#ff2a2a':'#4466ff';ctx.fillRect(-4,-h/2+3,6,(h-6)/2);ctx.fillStyle=f?'#4466ff':'#ff2a2a';ctx.fillRect(-4,0,6,(h-6)/2);}
  }else{ctx.fillStyle='#111';ctx.fillRect(-w*.3,-h/2+3,w*.6,h-6);}
  ctx.restore();
  if(c.police&&!c.dead&&(c.driver==='ai'||c.rb)&&stars()>0){const f=(time*8|0)%2===0;ctx.fillStyle=f?'rgba(255,40,40,.13)':'rgba(60,90,255,.13)';ctx.beginPath();ctx.arc(c.x,c.y,52,0,7);ctx.fill();}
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
  ctx.fillStyle=c.col2;ctx.font='bold 8px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('FBI',-3,0.5);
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
  ctx.fillStyle=c.col2;ctx.fillRect(bx+2,-h/2+2,bw-4,h-4);                                  // кузов — вторичный цвет
  ctx.fillStyle=shade(c.col2,-.2);for(let x=bx+5;x<bx+bw-2;x+=4)ctx.fillRect(x,-h/2+2,.8,h-4);
  ctx.fillStyle=shade(col,-.2);ctx.fillRect(bx,-h/2,bw,2);ctx.fillRect(bx,h/2-2,bw,2);ctx.fillRect(bx,-h/2,2,h);ctx.fillRect(bx+bw-2,-h/2,2,h);
  ctx.fillStyle='#6b5d40';for(let x=bx+8;x<bx+bw-3;x+=12)ctx.fillRect(x,-h/2+1,1.2,h-2);
  const n=Math.min(6,c.troops|0);   // рисуем ровно столько, сколько сидит в кузове (3 на лавку)
  for(let i=0;i<n;i++){const row=i%2?1:-1,k=i>>1;drawSoldierTop(bx+bw-10-k*(bw-20)/2,row*(h/2-7),-row);}
  ctx.fillStyle='#a01818';ctx.fillRect(-w/2,-h/2+2,2,4);ctx.fillRect(-w/2,h/2-6,2,4);         // стопы
}
// армейский джип: угловатый кузов, капот с рёбрами и решёткой, брезентовый тент (вторичный цвет) на дугах,
// запаска на задней двери, канистра, антенна; на капоте — номер части
function drawJeepCar(c,w,h){
  const col=c.dead?'#2a2626':c.col,fx=w/2,ws=fx-14,tb=-w/2+5;   // перед → лобовое стекло → тент до кормы
  wheelsOut([fx-8,-w/2+9],h,8);
  ctx.fillStyle=col;rr(-w/2,-h/2,w,h,2.5);ctx.fill();
  if(c.dead){ctx.fillStyle='#111';ctx.fillRect(tb,-h/2+2.5,ws-tb,h-5);ctx.fillStyle='#1c1b1a';ctx.beginPath();ctx.arc(-w/2,0,4,0,7);ctx.fill();return;}
  ctx.fillStyle=shade(col,-.3);ctx.fillRect(-w/2+2,-h/2,w-4,1.4);ctx.fillRect(-w/2+2,h/2-1.4,w-4,1.4);         // пороги
  // капот: плоский, с выштамповкой посередине и рёбрами; крылья по бокам темнее
  ctx.fillStyle=shade(col,-.12);ctx.fillRect(ws+1,-h/2+1.4,fx-ws-2,3);ctx.fillRect(ws+1,h/2-4.4,fx-ws-2,3);
  ctx.fillStyle=shade(col,.08);ctx.fillRect(ws+1,-h/2+4.4,fx-ws-3,h-8.8);
  ctx.fillStyle=shade(col,-.22);for(const y of[-2.2,0,2.2])ctx.fillRect(ws+3,y-.35,fx-ws-7,.7);
  ctx.fillStyle='#e9e4d0';ctx.font='bold 3.6px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.save();ctx.translate(ws+6,-h/2+2.9);ctx.fillText('404',0,0);ctx.restore();
  ctx.fillStyle='#1d2016';ctx.fillRect(fx-2.4,-h/2+4,1.6,h-8);                                                  // решётка
  ctx.fillStyle=shade(col,-.35);for(let y=-h/2+4.8;y<h/2-4;y+=1.6)ctx.fillRect(fx-2.4,y,1.6,.6);
  ctx.fillStyle='#16180f';ctx.fillRect(fx-.6,-h/2+.6,1.8,h-1.2);                                                // бампер-труба
  ctx.fillStyle='#fff6c2';ctx.beginPath();ctx.arc(fx-2.6,-h/2+2.8,1.7,0,7);ctx.arc(fx-2.6,h/2-2.8,1.7,0,7);ctx.fill();   // круглые фары
  // лобовое стекло в рамке и зеркала
  ctx.fillStyle='#1c2833';ctx.fillRect(ws-2.6,-h/2+2,2.6,h-4);
  ctx.fillStyle='rgba(255,255,255,.14)';ctx.fillRect(ws-2,-h/2+3,.7,h/2-4);
  ctx.fillStyle=shade(col,-.2);ctx.fillRect(ws,-h/2+1.6,1,h-3.2);
  ctx.fillStyle='#0f1210';ctx.fillRect(ws-1.5,-h/2-1.6,2,1.6);ctx.fillRect(ws-1.5,h/2,2,1.6);
  // брезентовый тент на дугах
  const tc=c.col2;ctx.fillStyle=shade(tc,-.25);rr(tb-.5,-h/2+1.2,ws-tb-2,h-2.4,2);ctx.fill();
  ctx.fillStyle=tc;rr(tb,-h/2+2,ws-tb-3.2,h-4,2);ctx.fill();
  ctx.fillStyle=shade(tc,.12);ctx.fillRect(tb+1,-h/2+3,ws-tb-5,1.2);                                             // складка по верху
  ctx.fillStyle=shade(tc,-.18);for(let x=tb+5;x<ws-5;x+=5.5)ctx.fillRect(x,-h/2+2,.8,h-4);                        // дуги под брезентом
  // корма: запаска на двери, канистра, стопы, антенна
  ctx.fillStyle='#0d0d0f';ctx.beginPath();ctx.arc(-w/2+.5,0,4,0,7);ctx.fill();
  ctx.fillStyle='#3a3b38';ctx.beginPath();ctx.arc(-w/2+.5,0,2,0,7);ctx.fill();
  ctx.fillStyle='#4a5530';ctx.fillRect(-w/2-.8,h/2-6.5,2.6,4);ctx.fillStyle='#2f361e';ctx.fillRect(-w/2-.8,h/2-5,2.6,.6);
  ctx.fillStyle='#a01818';ctx.fillRect(-w/2,-h/2+1.6,1.6,2.6);ctx.fillRect(-w/2,h/2-4.2,1.6,2.6);
  ctx.strokeStyle='#15160f';ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(-w/2+3,-h/2+1.5);ctx.lineTo(-w/2-6,-h/2-2.5);ctx.stroke();
  ctx.fillStyle='#15160f';ctx.beginPath();ctx.arc(-w/2+3,-h/2+1.5,.9,0,7);ctx.fill();
}
// череп-эмодзи один раз рисуем в маленький холст, потом только копируем (текст с эмодзи каждый кадр — дорого)
const SKULL=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');
  g.font='52px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('\u{1F480}',32,36);return c;})();
function drawGangCar(c,w,h){  // бандитский спорткар: чёрный, фиолетовые полосы и неон, череп на капоте
  wheelsOut([w/2-9,-w/2+9],h,7);
  if(c.dead){ctx.fillStyle='#2a2626';rr(-w/2,-h/2,w,h,6);ctx.fill();ctx.fillStyle='#111';ctx.fillRect(-w*.3,-h/2+3,w*.6,h-6);return;}
  ctx.globalAlpha=.22+Math.sin(time*4)*.06;ctx.fillStyle=c.col2;rr(-w/2-3,-h/2-3,w+6,h+6,8);ctx.fill();ctx.globalAlpha=1;   // неоновая подсветка — вторичным цветом
  ctx.fillStyle=c.col;rr(-w/2,-h/2,w,h,6);ctx.fill();
  ctx.fillStyle=c.col2;ctx.fillRect(-w/2+2,-h/2+1,w-4,1.6);ctx.fillRect(-w/2+2,h/2-2.6,w-4,1.6);   // полосы по бокам
  ctx.fillStyle='#0b0d12';ctx.fillRect(-w*.12,-h/2+3,w*.16,h-6);ctx.fillRect(-w*.4,-h/2+3,w*.1,h-6);    // стёкла: лобовое и заднее
  ctx.fillStyle='#1f1f26';ctx.fillRect(-w*.3,-h/2+3,w*.18,h-6);                                           // крыша
  ctx.fillStyle='#0a0a0c';ctx.fillRect(-w/2,-h/2+3,3,h-6);                                                // спойлер
  ctx.save();ctx.translate(w*.25,0);ctx.rotate(PI/2);ctx.drawImage(SKULL,-8,-8,16,16);ctx.restore();       // череп макушкой вперёд
  carLights(w,h);
}
function drawLuxCar(c,w,h,o={}){   // лимузин: длинный капот с рёбрами, хромовая решётка и бленда, панорамная крыша, тонкие фары, сплошная полоса фонарей
  const col=c.dead?'#2a2626':c.col,lite=lum(c.col)>.55,chrome=o.chrome||'#d5d9de',badge=o.badge||chrome,glass='#0b0f15';
  const roof=o.roof||c.col2,rl=lum(roof)>.55;                       // крыша — вторичным цветом (двухцветный кузов)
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
  ctx.fillStyle=shade(roof,rl?-.05:.1);rr(roofE,-h/2+3,wsE-roofE,h-6,2.5);ctx.fill();
  ctx.fillStyle=o.blackout?'#050608':rl?'rgba(20,26,34,.62)':'rgba(4,6,10,.55)';rr(roofE+2,-h/2+5,wsE-roofE-4,h-10,1.5);ctx.fill();
  if(!o.blackout){ctx.fillStyle='rgba(170,200,235,.16)';ctx.fillRect(roofE+3,-h/2+5.6,(wsE-roofE-6)*.55,.9);}
  ctx.fillStyle=shade(roof,rl?-.05:.1);ctx.fillRect(roofE+(wsE-roofE)*.55,-h/2+5,.7,h-10);   // перемычка панорамы
  ctx.fillStyle=shade(roof,rl?-.2:-.25);ctx.fillRect(roofE+(wsE-roofE)*.42,-h/2+2.2,.6,.8);ctx.fillRect(roofE+(wsE-roofE)*.42,h/2-3,.6,.8);   // средняя стойка (длинная задняя дверь)
  // багажник с хромовой планкой
  ctx.fillStyle=shade(col,lite?-.06:.06);ctx.fillRect(-w/2+2,-h/2+4,rwE+w/2-3,h-8);
  ctx.fillStyle=chrome;ctx.fillRect(-w/2+1.4,-h/2+4,.7,h-8);
  // фонари — сплошная красная полоса во всю корму, по краям ярче
  ctx.fillStyle='#6d0f12';ctx.fillRect(-w/2,-h/2+2.2,1.6,h-4.4);
  ctx.fillStyle='#e0262b';ctx.fillRect(-w/2,-h/2+2,1.8,4);ctx.fillRect(-w/2,h/2-6,1.8,4);
}
function lum(hex){const n=parseInt(hex.slice(1),16);return((n>>16)*.299+(n>>8&255)*.587+(n&255)*.114)/255;}
function drawMafiaCar(c,w,h){   // машина мафии: тот же лимузин, но «в чёрном» — воронёный хром, глухая тонировка, золотые молдинг и значок
  drawLuxCar(c,w,h,{chrome:'#5d6168',badge:c.col2,blackout:true,roof:c.col});
  if(c.dead)return;
  ctx.fillStyle=c.col2;ctx.fillRect(-w/2+5,-h/2+.4,w-13,.6);ctx.fillRect(-w/2+5,h/2-1,w-13,.6);      // тонкая полоса по бортам — вторичным цветом (золото)
  ctx.fillStyle=shade(c.col2,.15);ctx.fillRect(-w/2+2.6,-1.4,1.4,2.8);                                         // золотой значок на крышке багажника
  if(c.gang&&c.crew>0){ctx.fillStyle='rgba(255,170,60,.55)';ctx.beginPath();ctx.arc(-w/2+20,h/2-5,.9,0,7);ctx.fill();}   // огонёк сигары за тонировкой — внутри сидят
}
// пожарная автоцистерна с лафетным стволом: кабина-«бескапотник» (крыша — вторичный цвет) с «01» и балкой мигалок,
// цистерна с люком и мостиком, катушки рукавов на корме; ствол смотрит на c.nz (угол от «вперёд»), см. water.js
function drawFireCar(c,w,h){
  const col=c.dead?'#2a2626':c.col,cabL=18,cx=w/2-cabL,bodyE=cx-1,bx=-w/2,bw=bodyE-bx;
  wheelsOut([w/2-8,-w/2+11,-w/2+20],h,9);
  ctx.fillStyle='#1d1d20';ctx.fillRect(bodyE-1,-h/2+3,3,h-6);                                    // стык кабины и кузова
  ctx.fillStyle=shade(col,-.06);rr(bx,-h/2,bw,h,3);ctx.fill();                                    // кузов
  ctx.fillStyle=col;rr(cx,-h/2,cabL,h,4);ctx.fill();                                              // кабина
  if(c.dead){ctx.fillStyle='#111';ctx.fillRect(bx+3,-h/2+3,bw-6,h-6);ctx.fillRect(cx+2,-h/2+3,cabL-6,h-6);
    ctx.fillStyle='#3b3936';ctx.beginPath();ctx.arc(FIRE_NZ.x,0,3,0,7);ctx.fill();ctx.fillRect(FIRE_NZ.x,-1,9,2);   // обгоревший лафет
    return;}
  // борта: отсеки с рулонными шторками и жёлтая светоотражающая полоса
  ctx.fillStyle=shade(col,-.28);ctx.fillRect(bx+2,-h/2,bw-3,2.4);ctx.fillRect(bx+2,h/2-2.4,bw-3,2.4);
  ctx.fillStyle=shade(col,-.45);for(let x=bx+12;x<bodyE-3;x+=10){ctx.fillRect(x,-h/2,.8,2.4);ctx.fillRect(x,h/2-2.4,.8,2.4);}
  ctx.fillStyle='#f2c21b';ctx.fillRect(bx+2,-h/2+2.4,bw-3,.7);ctx.fillRect(bx+2,h/2-3.1,bw-3,.7);
  ctx.fillStyle=shade(col,-.15);ctx.fillRect(bx+2,-h/2+3.1,bw-4,h-6.2);                            // крыша кузова
  // цистерна: скруглённая «бочка» с бликом, обручами, люком и мостиком
  const tx0=bx+3,tx1=bodyE-4,th=h-9;
  ctx.fillStyle=shade(col,.06);rr(tx0,-th/2,tx1-tx0,th,th/2.2);ctx.fill();
  ctx.fillStyle=shade(col,.32);ctx.fillRect(tx0+3,-th/2+1.6,tx1-tx0-6,1.4);                       // блик по верху
  ctx.fillStyle=shade(col,-.2);for(const k of[.3,.62])ctx.fillRect(tx0+(tx1-tx0)*k,-th/2+.5,.9,th-1);   // обручи
  ctx.fillStyle='#5b5f66';for(let x=tx0+4;x<tx0+(tx1-tx0)*.55;x+=2)ctx.fillRect(x,th/2-3.6,1.1,2.4);    // мостик-решётка
  ctx.fillStyle='#c9ced6';ctx.beginPath();ctx.arc(tx0+(tx1-tx0)*.46,-1.5,2.6,0,7);ctx.fill();          // люк горловины
  ctx.fillStyle='#8a9098';ctx.beginPath();ctx.arc(tx0+(tx1-tx0)*.46,-1.5,1.5,0,7);ctx.fill();
  // катушки рукавов на корме
  for(const s of[-1,1]){ctx.fillStyle='#3a3a3e';ctx.beginPath();ctx.arc(bx+4,s*(h/2-5.5),2.4,0,7);ctx.fill();
    ctx.strokeStyle='#d9c9a0';ctx.lineWidth=1.1;ctx.beginPath();ctx.arc(bx+4,s*(h/2-5.5),1.4,0,7);ctx.stroke();}
  // лафетный ствол: площадка, поворотное основание, ствол с насадкой (поворачивается на c.nz)
  const nx=FIRE_NZ.x;
  ctx.fillStyle='#2e3136';rr(nx-5,-5.5,10,11,2);ctx.fill();
  ctx.fillStyle='#4a4e55';ctx.beginPath();ctx.arc(nx,0,4,0,7);ctx.fill();
  ctx.save();ctx.translate(nx,0);ctx.rotate(c.nz||0);
  ctx.fillStyle='rgba(0,0,0,.3)';ctx.fillRect(1.5,-.5,FIRE_NZ.len,3);                              // тень ствола
  ctx.fillStyle='#d5d9de';ctx.fillRect(0,-1.4,FIRE_NZ.len-3,2.8);
  ctx.fillStyle='#e8b923';ctx.fillRect(FIRE_NZ.len-3.5,-1.9,3.5,3.8);                              // латунная насадка
  ctx.fillStyle='#9aa1aa';ctx.fillRect(2,-1.4,.8,2.8);ctx.fillRect(5,-1.4,.8,2.8);
  ctx.restore();
  ctx.fillStyle='#c8161d';ctx.beginPath();ctx.arc(nx,0,1.8,0,7);ctx.fill();                         // маховик
  // кабина: белая крыша с «01», балка мигалок, лобовое, бампер, зеркала
  ctx.fillStyle=c.col2;rr(cx+2,-h/2+2.5,cabL-8,h-5,2);ctx.fill();
  ctx.fillStyle=c.col;ctx.font='bold 6px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.save();ctx.translate(cx+8.6,-h/2+6.5);ctx.rotate(PI/2);ctx.fillText('01',0,0);ctx.restore();
  ctx.save();ctx.translate(cx+8.6,h/2-6.5);ctx.rotate(-PI/2);ctx.fillText('01',0,0);ctx.restore();
  ctx.fillStyle='#1c2833';ctx.fillRect(w/2-6,-h/2+2.5,3.2,h-5);                                    // лобовое
  ctx.fillStyle='rgba(255,255,255,.14)';ctx.fillRect(w/2-5.5,-h/2+4,.8,h/2-5);
  ctx.fillStyle='#c9ced6';ctx.fillRect(w/2-1.4,-h/2+1.5,1.4,h-3);                                  // хромированный бампер
  ctx.fillStyle='#0f1012';ctx.fillRect(w/2-7,-h/2-1.8,2.5,1.8);ctx.fillRect(w/2-7,h/2,2.5,1.8);    // зеркала
  carLights(w,h);
  const on=!!c.siren,f=(time*9|0)%2===0;
  for(let i=0;i<4;i++){const y=-h/2+3+i*(h-6)/4;ctx.fillStyle=!on?'#5a1a1a':(i%2===0)===f?'#ff2a2a':'#fff2f2';ctx.fillRect(cx+2.5,y,3,(h-6)/4-.5);}   // балка мигалок
  ctx.fillStyle=on&&!f?'#ff2a2a':'#5a1a1a';ctx.fillRect(-w/2,-h/2+7,1.6,2.5);ctx.fillStyle=on&&f?'#ff2a2a':'#5a1a1a';ctx.fillRect(-w/2,h/2-9.5,1.6,2.5);   // задние стробы
}
// танк: гусеницы по бортам (траки бегут со скоростью своего борта, c.tl/c.tr), корпус с наклонным лобовым листом
// и решёткой моторного отсека, камуфляжные пятна; башня поворачивается на c.tur (от «вперёд»), ствол откатывается при выстреле (c.recoil)
const TANK_CAMO=[[-22,-6,7,4,.4],[-4,5,8,3.5,-.3],[14,-4,6,3,.2],[-30,6,5,3,.1]];
function drawTankCar(c,w,h){
  const col=c.dead?'#2a2626':c.col,col2=c.dead?'#242222':c.col2,tw=8,L=w-2;
  for(const s of[-1,1]){const y0=s<0?-h/2:h/2-tw,off=(s<0?c.tl:c.tr)||0;   // гусеницы
    ctx.fillStyle='#17181a';rr(-w/2,y0,w,tw,3.5);ctx.fill();
    if(!c.dead){ctx.fillStyle='#3d3e3a';for(let i=0;i<L/4;i++){const x=-w/2+1+(((i*4+off)%L)+L)%L;if(x<w/2-2.5)ctx.fillRect(x,y0+.9,1.7,tw-1.8);}}}
  ctx.fillStyle=shade(col,-.22);rr(-w/2+3,-h/2+tw-3,w-6,h-2*tw+6,2.5);ctx.fill();   // надгусеничные полки
  ctx.fillStyle=col;rr(-w/2+5,-h/2+tw-1,w-10,h-2*tw+2,2.5);ctx.fill();                // корпус
  if(c.dead){ctx.fillStyle='#111';ctx.fillRect(-w/2+8,-h/2+tw+1,w-16,h-2*tw-2);
    ctx.save();ctx.translate(TANK_TUR,0);ctx.rotate(c.tur||0);ctx.fillStyle='#1c1b1a';rr(-12,-9,22,18,4);ctx.fill();ctx.fillRect(9,-1.6,TANK_BARREL-10,3.2);ctx.restore();return;}
  ctx.fillStyle=shade(col,-.12);for(const[x,y,rx,ry,a]of TANK_CAMO){ctx.beginPath();ctx.ellipse(x,y,rx,ry,a,0,7);ctx.fill();}   // камуфляж
  ctx.fillStyle=shade(col,.14);ctx.beginPath();ctx.moveTo(w/2-5,-h/2+tw);ctx.lineTo(w/2-14,-h/2+tw+2);ctx.lineTo(w/2-14,h/2-tw-2);ctx.lineTo(w/2-5,h/2-tw);ctx.closePath();ctx.fill();   // лобовой лист
  ctx.fillStyle=shade(col,-.3);ctx.fillRect(w/2-4.5,-h/2+tw-1,1.2,h-2*tw+2);                                   // кромка носа
  ctx.fillStyle='#fff6c2';ctx.fillRect(w/2-4,-h/2+tw-2.5,2.4,2.4);ctx.fillRect(w/2-4,h/2-tw+.1,2.4,2.4);       // фары на полках
  ctx.fillStyle=shade(col,-.28);for(let x=-w/2+8;x<-w/2+22;x+=2.6)ctx.fillRect(x,-h/2+tw+2,1.2,h-2*tw-4);      // решётка моторного отсека
  ctx.fillStyle='#2b2d2a';ctx.fillRect(-w/2+5,-h/2+tw+1,1.6,4);ctx.fillRect(-w/2+5,h/2-tw-5,1.6,4);             // выхлопные патрубки
  ctx.fillStyle='#8a6a3a';ctx.fillRect(-w/2+24,-h/2+tw-1.5,6,2.2);ctx.fillRect(-w/2+24,h/2-tw-.7,6,2.2);       // ящики ЗИП на полках
  ctx.fillStyle='#a01818';ctx.fillRect(-w/2+3,-h/2+tw-2,1.6,2.6);ctx.fillRect(-w/2+3,h/2-tw-.6,1.6,2.6);       // стопы
  // башня: тень, литой корпус, ствол с маской и дульным тормозом, люки, номер
  ctx.save();ctx.translate(TANK_TUR,0);ctx.rotate(c.tur||0);
  const rc=(c.recoil||0)**2*6;
  ctx.fillStyle='rgba(0,0,0,.28)';ctx.fillRect(10-rc+2,-.4,TANK_BARREL-10,3.6);ctx.beginPath();ctx.ellipse(1.5,2,13,10.5,0,0,7);ctx.fill();
  ctx.fillStyle='#2b2e27';ctx.fillRect(10-rc,-1.7,TANK_BARREL-10,3.4);                  // ствол
  ctx.fillStyle='rgba(255,255,255,.12)';ctx.fillRect(10-rc,-1.7,TANK_BARREL-10,1);
  ctx.fillStyle='#1d1f1b';ctx.fillRect(TANK_BARREL-4.5-rc,-2.6,4.5,5.2);                 // дульный тормоз
  ctx.fillStyle=shade(col2,-.1);rr(7,-4.2,6,8.4,1.5);ctx.fill();                         // маска пушки
  ctx.fillStyle=col2;ctx.beginPath();ctx.moveTo(9,-6);ctx.lineTo(4,-9.5);ctx.lineTo(-9,-9.5);ctx.lineTo(-13,-5.5);ctx.lineTo(-13,5.5);ctx.lineTo(-9,9.5);ctx.lineTo(4,9.5);ctx.lineTo(9,6);ctx.closePath();ctx.fill();
  ctx.fillStyle=shade(col2,.16);ctx.beginPath();ctx.moveTo(8,-5);ctx.lineTo(3.5,-8);ctx.lineTo(-8,-8);ctx.lineTo(-8,-5);ctx.closePath();ctx.fill();   // блик на скате
  ctx.fillStyle=shade(col2,-.25);ctx.fillRect(-15,-4.5,2.2,9);                           // кормовая ниша
  ctx.fillStyle=shade(col2,-.2);ctx.beginPath();ctx.arc(-4.5,-3.4,3.3,0,7);ctx.arc(-3.5,4,2.4,0,7);ctx.fill();   // люки
  ctx.fillStyle=shade(col2,.1);ctx.beginPath();ctx.arc(-4.5,-3.4,2.2,0,7);ctx.fill();
  ctx.fillStyle='#1c2833';ctx.fillRect(1.5,-7.8,2.2,1.6);                                 // прицел
  ctx.fillStyle='#e9e4d0';ctx.font='bold 4.5px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('404',-8.5,6.8);
  if((c.recoil||0)>.8){ctx.fillStyle='#ffe9a8';ctx.beginPath();ctx.arc(TANK_BARREL+3-rc,0,4,0,7);ctx.fill();ctx.fillStyle='rgba(255,150,40,.7)';ctx.beginPath();ctx.arc(TANK_BARREL+7-rc,0,5,0,7);ctx.fill();}   // вспышка
  ctx.restore();
}
const CAR_DRAW={fbi:drawFbiCar,army:drawArmyCar,jeep:drawJeepCar,gang:drawGangCar,lux:drawLuxCar,mafia:drawMafiaCar,fire:drawFireCar,tank:drawTankCar};
