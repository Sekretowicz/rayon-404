// «Район 404» — рисование машин.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ОТРИСОВКА ----------
function drawCar(c){
  const w=c.spec.w,h=c.spec.h;
  ctx.save();ctx.translate(c.x,c.y);ctx.rotate(c.a);
  if(!c.spec.heli){const[sx,sy]=shadowOff(h*.55,c.a,3);ctx.fillStyle='rgba(0,0,0,.3)';ctx.beginPath();   // тень от солнца (render/light.js); вертолёт рисует свою сам
    sweepPoly(ctx,[[-w/2+2,-h/2+1],[w/2-2,-h/2+1],[w/2-2,h/2-1],[-w/2+2,h/2-1]],sx,sy);ctx.fill('nonzero');}
  (CAR_DRAW[c.type]||drawSedanCar)(c,w,h);   // без особого вида — как седан
  if(!c.dead)drawCarDoors(c,w,h);
  if(c.rear>.01&&!c.dead)drawRearDoors(c,w,h);
  if(!c.dead&&!c.spec.heli&&(isReversing(c)||isBraking(c))){if(c.type==='tank')reverseLights(w,h,3,h/2-7.3);else if(c.type==='jefferson')reverseLights(w,h,0,h/2-1.6);else if(c.type==='quasar')quasarReverse(w,h);else reverseLights(w,h);}
  ctx.restore();
  if(c.dead)return;
  if(c.gm&&c.lean>.02)drawGunner(c);                 // стрелок высунулся из окна (gangs.js › updDriveBy)
  carNightLights(c);                                // ночью: фары, габариты, свет мигалок (render/light.js)
  if(c.type==='fire'&&c.siren){const f=(time*9|0)%2===0;ctx.fillStyle=f?'rgba(255,40,40,.14)':'rgba(255,240,240,.07)';ctx.beginPath();ctx.arc(c.x,c.y,58,0,7);ctx.fill();}
  if(c.type==='ambulance'&&c.siren){const f=(time*8|0)%2===0;ctx.fillStyle=f?'rgba(60,110,255,.14)':'rgba(240,245,255,.07)';ctx.beginPath();ctx.arc(c.x,c.y,52,0,7);ctx.fill();}
  if(c.type==='utility'&&c.driver){ctx.fillStyle=(time*6|0)%2?'rgba(255,160,30,.05)':'rgba(255,160,30,.12)';ctx.beginPath();ctx.arc(c.x,c.y,50,0,7);ctx.fill();}
  if((SIREN_HALO.has(c.type)||!CAR_DRAW[c.type])&&copLights(c)){const f=(time*8|0)%2===0;ctx.fillStyle=f?'rgba(255,40,40,.13)':'rgba(60,90,255,.13)';ctx.beginPath();ctx.arc(c.x,c.y,52,0,7);ctx.fill();}
}
// стрелок из окна: человек (вид сверху, как на тротуаре) наполовину над бортом; чем сильнее высунулся (c.lean), тем крупнее виден; рука со стволом — к игроку
// место стрелка пересчитываем при рисовании, по уже сдвинутой физикой и расталкиванием машине (иначе он отстаёт на кадр и дрожит)
function drawGunner(c){const g=c.gm;placeGunner(c);ctx.save();ctx.globalAlpha=Math.min(1,c.lean*2);drawPed(g,g.shirt,g.skin,false);ctx.restore();}
// открытая боковая дверь (посадка и выход, player.js, boarding.js): тёмный проём в борту и откинутая на петле створка цвета кузова со стеклом.
// Общая накладка поверх любого вида машины; s — борт (1 — левый, -y в осях машины), open — насколько открыта (0…1), row — ряд (1 — задняя)
// петля и длина двери в px: свои у машины (vehicles.json › door) или доли длины кузова из peds.json › board
function doorHinge(c){return c.spec.doorX??c.spec.w*BOARD.doorX;}
function doorLen(c){return c.spec.doorL??c.spec.w*BOARD.doorLen;}
// открытые боковые двери: своя (c.door) и тех, кто садится или выходит (boarding.js). Одну дверь рисуем один раз —
// по самой открытой, иначе она двоится
function drawCarDoors(c,w,h){
  const D={},add=(s,row,open)=>{const k=s+':'+row;if(open>.02&&!(D[k]&&D[k][2]>=open))D[k]=[s,row,open];};
  add(c.doorS||1,c.doorR||0,c.door||0);
  for(const A of c.boarding||[])if(!A.rear)add(A.s,A.row,A.door);
  for(const k in D)drawCarDoor(c,w,h,D[k][0],D[k][2],D[k][1]);
}
function drawCarDoor(c,w,h,s,open,row){
  const L=doorLen(c),xh=doorHinge(c)-L*row,y0=-s*(h/2-.6),q=open*BOARD.doorAng,ex=xh-L*Math.cos(q),ey=y0-s*L*Math.sin(q);
  ctx.fillStyle='rgba(18,18,22,'+(.9*Math.min(1,open*3))+')';ctx.fillRect(xh-L,s>0?-h/2+.3:h/2-2.1,L,1.8);   // проём
  ctx.lineCap='round';ctx.strokeStyle=shade(c.col||'#888',-.25);ctx.lineWidth=2.6;ctx.beginPath();ctx.moveTo(xh,y0);ctx.lineTo(ex,ey);ctx.stroke();
  ctx.strokeStyle=c.col||'#888';ctx.lineWidth=1.7;ctx.stroke();
  ctx.strokeStyle='rgba(150,190,220,.85)';ctx.lineWidth=.8;ctx.beginPath();   // стекло двери
  ctx.moveTo(xh+(ex-xh)*.3,y0+(ey-y0)*.3);ctx.lineTo(xh+(ex-xh)*.85,y0+(ey-y0)*.85);ctx.stroke();ctx.lineCap='butt';
}
// задние распашные двери фургона и скорой (c.rear 0…1, kickRear в player.js): тёмный проём в корме и две створки на угловых петлях, раскрывающиеся наружу
function drawRearDoors(c,w,h){
  const e=c.rear*c.rear*(3-2*c.rear),q=e*BOARD.rearAng,L=h/2-.4,sn=Math.sin(q),cs=Math.cos(q),col=c.col||'#888';   // сглаженный ход: плавный разгон и торможение
  ctx.fillStyle='rgba(14,14,18,'+Math.min(.92,e*2.2)+')';ctx.fillRect(-w/2,-h/2+1.2,2.6,h-2.4);                  // проём
  for(const s of[-1,1]){
    const hy=s*(h/2-.3),tx=-w/2-L*sn,ty=hy-s*L*cs;                                                               // конец створки: поворот от кормы наружу
    ctx.lineCap='round';ctx.strokeStyle='rgba(0,0,0,'+(.22*e)+')';ctx.lineWidth=3.4;ctx.beginPath();ctx.moveTo(-w/2+.4,hy+s*.8);ctx.lineTo(tx+.4,ty+s*.8);ctx.stroke();   // тень створки
    ctx.strokeStyle=shade(col,-.3);ctx.lineWidth=2.8;ctx.beginPath();ctx.moveTo(-w/2,hy);ctx.lineTo(tx,ty);ctx.stroke();
    ctx.strokeStyle=shade(col,.06);ctx.lineWidth=1.8;ctx.stroke();
    ctx.strokeStyle='rgba(20,22,26,.8)';ctx.lineWidth=.7;ctx.beginPath();ctx.moveTo(-w/2-L*sn*.3,hy-s*L*cs*.3);ctx.lineTo(-w/2-L*sn*.9,hy-s*L*cs*.9);ctx.stroke();   // окошко/внутренняя панель
    ctx.lineCap='butt';}
}
const SIREN_HALO=new Set(['police','swat','fbi']);   // у армии и танка мигалок нет — и ореола тоже
// задний ход: за рулём кто-то есть, скорость вдоль кузова отрицательная (перед — +x); оттолкнутая пустая машина не светится
function isReversing(c){return !!c.driver&&(c.vx||0)*Math.cos(c.a)+(c.vy||0)*Math.sin(c.a)<-.05;}
// стоп-сигналы: водитель жмёт тормоз или ручник на ходу (c.brakeT — carPhysics)
function isBraking(c){return !!c.driver&&c.brakeT>0;}
// стоп-сигналы и огни заднего хода поверх обычных фонарей: яркие красные с ореолом; x0 — отступ фонарей от кормы, yc — их центр от оси
function reverseLights(w,h,x0=0,yc=h/2-4){
  const x=-w/2+x0;
  ctx.fillStyle='rgba(255,45,35,.3)';for(const s of[-1,1]){ctx.beginPath();ctx.ellipse(x-2,s*yc,5,3.6,0,0,7);ctx.fill();}
  ctx.fillStyle='#ff3b30';ctx.fillRect(x,-yc-2,2.2,4);ctx.fillRect(x,yc-2,2.2,4);
  ctx.fillStyle='#ffd6cf';ctx.fillRect(x+.3,-yc-1,1,2);ctx.fillRect(x+.3,yc-1,1,2);
}
// задний ход у Quasar: вместо прямоугольников на корме загораются сами конусы (место — как в drawQuasarCar)
function quasarReverse(w,h){
  const x=-w/2,yc=h/2-4.3;
  for(const s of[-1,1]){const y=s*yc;
    ctx.fillStyle='rgba(255,45,35,.3)';ctx.beginPath();ctx.ellipse(x-4,y,5,3.6,0,0,7);ctx.fill();
    ctx.fillStyle='#ff8a75';ctx.beginPath();ctx.moveTo(x-1.2,y-1.9);ctx.lineTo(x-6,y);ctx.lineTo(x-1.2,y+1.9);ctx.closePath();ctx.fill();
    ctx.fillStyle='#ffe3dd';ctx.fillRect(x-3,y-.5,1.8,1);}
}
// ---------- ОБЫЧНЫЕ МАШИНЫ: общие детали ----------
function deadShell(w,h,r=5){ctx.fillStyle='#2a2626';rr(-w/2,-h/2,w,h,r);ctx.fill();ctx.fillStyle='#111';ctx.fillRect(-w*.3,-h/2+3,w*.6,h-6);}
function sideMirrors(x,h,col,rx=1.5){ctx.fillStyle=col;ctx.beginPath();ctx.ellipse(x,-h/2-.5,rx,1.1,0,0,7);ctx.ellipse(x,h/2+.5,rx,1.1,0,0,7);ctx.fill();}
function glassGlint(x0,x1,h){ctx.fillStyle='rgba(255,255,255,.14)';ctx.beginPath();ctx.moveTo(x1-1.2,-h/2+3.5);ctx.lineTo(x1-.3,-h/2+3.5);ctx.lineTo(x0+1.2,h/2-3.5);ctx.lineTo(x0+.3,h/2-3.5);ctx.fill();}
function rectLights(w,h,hw=3.4){   // прямоугольные фары и фонари по углам
  ctx.fillStyle='#fff6c2';ctx.fillRect(w/2-2.8,-h/2+1.6,2.6,hw);ctx.fillRect(w/2-2.8,h/2-1.6-hw,2.6,hw);
  ctx.fillStyle='#a01818';ctx.fillRect(-w/2,-h/2+2,2,4);ctx.fillRect(-w/2,h/2-6,2,4);}
function wagonLights(w,h){   // универсал: с каждой стороны по две круглые фары в ряд поперёк машины, в общем тёмном корпусе; фонари — как у седана
  const fx=w/2-1.7,r=1.2;
  for(const s of[-1,1]){ctx.fillStyle='#23262c';rr(fx-1.6,s>0?h/2-6.2:-h/2+1.2,3.2,5,1.5);ctx.fill();
    ctx.fillStyle='#fff6c2';ctx.beginPath();ctx.arc(fx,s*(h/2-2.5),r,0,7);ctx.arc(fx,s*(h/2-4.9),r,0,7);ctx.fill();}
  ctx.fillStyle='#a01818';ctx.fillRect(-w/2,-h/2+2,2,4);ctx.fillRect(-w/2,h/2-6,2,4);}
function lightBar(x,h,len=4,on=true){   // полицейская балка: половинки красная/синяя загораются по очереди; on=false — погашена
  const f=(time*8|0)%2===0,y0=-h/2+3.5,L=h-7;
  ctx.fillStyle='#1b1d22';rr(x-.8,y0-.6,len+1.6,L+1.2,1);ctx.fill();
  if(!on){ctx.fillStyle='#4a1a1c';ctx.fillRect(x,y0,len,L/2-.4);ctx.fillStyle='#1a2350';ctx.fillRect(x,.4,len,L/2-.4);return;}
  ctx.fillStyle=f?'#ff2a2a':'#5a1a1a';ctx.fillRect(x,y0,len,L/2-.4);
  ctx.fillStyle=f?'#1c2c6a':'#4466ff';ctx.fillRect(x,.4,len,L/2-.4);
  ctx.fillStyle='rgba(255,255,255,.35)';ctx.fillRect(x+.4,f?y0+.6:1,len-.8,.6);}
// мигалки силовиков горят: включил игрок (Shift, js/horn.js) или сирена от задания (c.siren), или едет в погоне / блокпост / сцена за окном метро
function copLights(c){return !!c.siren||(!!c.police&&((c.driver==='ai'||!!c.rb)&&stars()>0||!!c.sceneLights));}
// седан «три объёма»: капот со швом и решёткой, остекление одним блоком, крыша со стойками, багажник, зеркала;
// вторичный цвет — тонкий молдинг. o.deco(fx,hoodE,wsE,roofE,rwE) рисует поверх кузова до фар (полиция, такси).
// Пропорции — доли длины, так что седан, полиция и такси разной длины выглядят одинаково.
// o.coupe — купе: длинный капот с «куполом», заваленное лобовое, короткая крыша вторичным цветом, покатое заднее стекло, без средней стойки;
//   o.open — оно же без крыши (кабриолет): вместо крыши и стёкол — салон вторичным цветом с людьми, за задним диваном — сложенный тент
// o.wagon — универсал: крыша почти до кормы с рейлингами, третьи боковые окна за задней стойкой, вертикальное стекло пятой двери вместо багажника
function drawSedanCar(c,w,h,o={}){
  if(c.dead){deadShell(w,h);return;}
  const col=c.col,lite=lum(col)>.55,fx=w/2,cp=!!o.coupe,wg=!!o.wagon,op=cp&&!!o.open;
  const hoodE=fx-w*(cp?.33:.25),wsE=hoodE-(cp?5:4),roofE=cp?wsE-w*.2:wg?-w/2+5.5:-w/2+w*.29,rwE=roofE-(cp?w*.14:wg?2.6:3);
  ctx.fillStyle=col;rr(-w/2,-h/2,w,h,5);ctx.fill();
  ctx.fillStyle=shade(col,-.25);ctx.fillRect(-w/2+3,-h/2,w-6,1.6);ctx.fillRect(-w/2+3,h/2-1.6,w-6,1.6);              // пороги
  ctx.fillStyle=shade(col,.08);ctx.fillRect(hoodE+1,-h/2+3,fx-hoodE-3,h-6);                                          // капот
  ctx.fillStyle=shade(col,lite?-.18:-.22);ctx.fillRect(hoodE+1.5,-.3,fx-hoodE-5,.6);                                 // шов капота
  ctx.fillStyle='#22262c';ctx.fillRect(fx-1.8,-h/2+5.4,1.4,h-10.8);                                                  // решётка
  ctx.fillStyle=shade(col,-.3);ctx.fillRect(fx-.6,-h/2+2,.6,h-4);                                                    // бампер
  ctx.fillStyle=shade(col,.04);ctx.fillRect(-w/2+2,-h/2+3,rwE+w/2-2.5,h-6);                                          // багажник
  if(op){openCabin(c,w,h,hoodE,wsE,rwE);ctx.fillStyle=shade(col,lite?-.3:-.4);ctx.fillRect(roofE-1,-h/2+1.6,.6,.9);ctx.fillRect(roofE-1,h/2-2.5,.6,.9);}
  else{ctx.fillStyle='#1c2833';rr(rwE,-h/2+2.4,hoodE-rwE,h-4.8,2.5);ctx.fill();                                      // стёкла
  glassGlint(wsE,hoodE,h);}
  if(op){ctx.strokeStyle=shade(col,lite?-.2:.2);ctx.lineWidth=.6;ctx.beginPath();                                       // «купол» на капоте, как у крытого
    ctx.moveTo(hoodE+1.5,-3.2);ctx.lineTo(fx-4,-2);ctx.moveTo(hoodE+1.5,3.2);ctx.lineTo(fx-4,2);ctx.stroke();}
  else if(cp){const rc=c.col2,rl=lum(rc)>.55;
    ctx.fillStyle=rc;rr(roofE,-h/2+3.4,wsE-roofE,h-6.8,2.6);ctx.fill();                                              // крыша вторичным цветом
    ctx.fillStyle=shade(rc,rl?-.12:.18);ctx.fillRect(roofE+2,-h/2+4.4,(wsE-roofE)*.6,.8);                             // блик
    ctx.strokeStyle=shade(col,lite?-.2:.2);ctx.lineWidth=.6;ctx.beginPath();                                           // «купол» на капоте
    ctx.moveTo(hoodE+1.5,-3.2);ctx.lineTo(fx-4,-2);ctx.moveTo(hoodE+1.5,3.2);ctx.lineTo(fx-4,2);ctx.stroke();
    ctx.fillStyle=shade(col,lite?-.3:-.4);ctx.fillRect(roofE-1,-h/2+1.6,.6,.9);ctx.fillRect(roofE-1,h/2-2.5,.6,.9);   // задний край длинной двери
  }else{
    ctx.fillStyle=shade(col,.15);rr(roofE,-h/2+3,wsE-roofE,h-6,2);ctx.fill();                                        // крыша
    const px=roofE+(wsE-roofE)*(wg?.6:.45);ctx.fillStyle=shade(col,lite?-.2:-.1);ctx.fillRect(px,-h/2+2.4,.7,.7);ctx.fillRect(px,h/2-3.1,.7,.7);   // средняя стойка
    if(wg){const cx=roofE+(wsE-roofE)*.24;ctx.fillRect(cx,-h/2+2.4,1.1,.7);ctx.fillRect(cx,h/2-3.1,1.1,.7);                // задняя стойка: за ней третьи окна
      ctx.fillStyle=shade(col,lite?-.32:-.38);ctx.fillRect(roofE+1.2,-h/2+3.6,wsE-roofE-3,.7);ctx.fillRect(roofE+1.2,h/2-4.3,wsE-roofE-3,.7);   // рейлинги
      ctx.fillRect(-w/2+1.6,-2.2,.6,4.4);}}                                                                             // ручка пятой двери
  sideMirrors(hoodE-1.6,h,col);
  if(c.col2!==col&&!o.deco&&!cp){ctx.fillStyle=c.col2;ctx.fillRect(-w/2+3,-h/2+1.6,w-6,.7);ctx.fillRect(-w/2+3,h/2-2.3,w-6,.7);}   // молдинг
  if(o.deco)o.deco(fx,hoodE,wsE,roofE,rwE);
  else if(c.police)lightBar(roofE+(wsE-roofE)*.45,h,4,copLights(c));   // новая машина силовиков без своего вида — хотя бы с мигалкой
  if(cp)coupeLights(w,h);else if(wg)wagonLights(w,h);else rectLights(w,h);
  if(op)openRiders(c,wsE-4.2,rwE+4);
}
// полиция: тот же седан; капот, багажник и полоса по дверям — вторичным цветом, балка мигалок на крыше
function drawPoliceCar(c,w,h){
  drawSedanCar(c,w,h,{deco:(fx,hoodE,wsE,roofE,rwE)=>{
    ctx.fillStyle=c.col2;ctx.fillRect(hoodE+1,-h/2+3,fx-hoodE-3,h-6);ctx.fillRect(-w/2+2,-h/2+3,rwE+w/2-2.5,h-6);
    ctx.fillStyle=shade(c.col2,.25);ctx.fillRect(hoodE+1.5,-.3,fx-hoodE-5,.6);
    ctx.fillStyle=c.col2;ctx.fillRect(rwE-1,-h/2+.3,hoodE-rwE+2,1.3);ctx.fillRect(rwE-1,h/2-1.6,hoodE-rwE+2,1.3);       // полоса по дверям
    lightBar(roofE+(wsE-roofE)*.45,h,4,copLights(c));}});
}
// такси: шашечки по дверям в два ряда и световой короб на крыше (тусклый, когда занято)
function drawTaxiCar(c,w,h){
  drawSedanCar(c,w,h,{deco:(fx,hoodE,wsE,roofE,rwE)=>{
    const n=Math.floor((hoodE-rwE)/3),x0=rwE+(hoodE-rwE-n*3)/2;
    for(let i=0;i<n;i++)for(const[y,k]of[[-h/2+.2,0],[-h/2+1.6,1],[h/2-1.6,0],[h/2-3,1]]){ctx.fillStyle=(i+k)%2?c.col2:'#fff';ctx.fillRect(x0+i*3,y,3,1.4);}
    const sx=roofE+(wsE-roofE)*.4;
    ctx.fillStyle='#222';rr(sx-3,-5,6,10,1);ctx.fill();ctx.fillStyle=c.busy?'#6b5d20':'#fff3a0';ctx.fillRect(sx-2.2,-4.2,4.4,8.4);
    ctx.fillStyle=c.busy?'#4d4318':'#e8c94a';ctx.fillRect(sx-.3,-4.2,.6,8.4);}});
}
// спорткар: низкий клин с длинным капотом и короткой кабиной, сотовая решётка во всю ширину, сдвоенные круглые фары,
// жабры на капоте, жалюзи моторного отсека, антикрыло и круглые фонари; вторичный цвет — две гоночные полосы.
// o.stripes=false — без полос (бандитская машина рисует свои)
function drawSportCar(c,w,h,o={}){
  if(c.dead){deadShell(w,h,6);return;}
  const col=c.col,fx=w/2,hoodE=fx-15,wsE=hoodE-3.5,roofE=wsE-9,rwE=roofE-3.5,dk='#101116';
  ctx.fillStyle=col;rr(-w/2,-h/2,w,h,6);ctx.fill();
  ctx.fillStyle=shade(col,-.32);ctx.fillRect(-w/2+10,-h/2,w-24,1.3);ctx.fillRect(-w/2+10,h/2-1.3,w-24,1.3);       // «талия» между арками
  ctx.fillStyle=shade(col,.14);for(const y of[-h/2+1.3,h/2-3.1]){ctx.fillRect(fx-12,y,9,1.8);ctx.fillRect(-w/2+3,y,7,1.8);}   // блики на крыльях
  ctx.fillStyle=dk;for(const s of[-1,1])ctx.fillRect(rwE-3,s>0?h/2-2.3:-h/2+1.3,4,1);                             // воздухозаборники перед задней аркой
  // капот: жабры по бокам, решётка, сплиттер
  for(const s of[-1,1])for(let i=0;i<3;i++)ctx.fillRect(hoodE+2.5+i*1.6,s*4.8-.8,.9,1.6);
  rr(fx-2.8,-h/2+4.4,2.4,h-8.8,.8);ctx.fill();
  ctx.fillStyle='#3a3d45';for(let y=-h/2+5,k=0;y<h/2-5;y+=1.2,k++)ctx.fillRect(fx-2.4+(k%2)*.9,y,.7,.6);           // соты
  ctx.fillStyle='#0a0a0d';ctx.fillRect(fx-.5,-h/2+3,.7,h-6);                                                       // сплиттер
  // фары: по две круглые с каждой стороны в общем тёмном корпусе
  for(const s of[-1,1]){ctx.fillStyle=dk;rr(fx-7.6,s>0?h/2-4.4:-h/2+1.6,6.6,2.8,1.4);ctx.fill();
    ctx.fillStyle='#fff6c2';ctx.beginPath();ctx.arc(fx-2.5,s*(h/2-3),1.2,0,7);ctx.arc(fx-5.5,s*(h/2-3),1.05,0,7);ctx.fill();
    ctx.fillStyle='#8fd0ff';ctx.fillRect(fx-7,s*(h/2-3)-.25,.8,.5);}
  // кабина: остекление «пузырём», крыша, зеркала
  ctx.fillStyle='#14181f';rr(rwE,-h/2+2.6,hoodE-rwE,h-5.2,3.2);ctx.fill();
  glassGlint(wsE,hoodE,h);
  ctx.fillStyle=shade(col,.1);rr(roofE,-h/2+3.4,wsE-roofE,h-6.8,2.4);ctx.fill();
  sideMirrors(hoodE-1.4,h,col,1.3);
  // моторный отсек: жалюзи
  ctx.fillStyle=shade(col,-.08);ctx.fillRect(-w/2+4.5,-h/2+3.2,rwE+w/2-5,h-6.4);
  ctx.fillStyle=dk;for(let x=-w/2+6;x<rwE-1;x+=1.6)ctx.fillRect(x,-h/2+4,.7,h-8);
  if(o.stripes!==false){ctx.fillStyle=c.col2;for(const y of[-2.6,1]){ctx.fillRect(hoodE,y,fx-hoodE-2.8,1.6);ctx.fillRect(roofE,y,wsE-roofE,1.6);ctx.fillRect(-w/2+2,y,rwE+w/2-2,1.6);}}
  // антикрыло с боковыми пластинами и круглые фонари
  ctx.fillStyle='#0a0a0c';ctx.fillRect(-w/2+2.6,-h/2+1.6,2,h-3.2);ctx.fillRect(-w/2+1.6,-h/2+1.6,4,1);ctx.fillRect(-w/2+1.6,h/2-2.6,4,1);
  ctx.fillStyle='#c4161c';for(const s of[-1,1]){ctx.beginPath();ctx.arc(-w/2+1.3,s*(h/2-3.4),1.1,0,7);ctx.arc(-w/2+1.3,s*(h/2-6),1,0,7);ctx.fill();}
}
// фургон: короткий капот, высокий цельнометаллический кузов с рёбрами на крыше, окна кабины по бортам, распашные задние двери;
// вторичный цвет — полоса по бортам. o.post — почтовый: полоса с оранжевой каймой и конверт на крыше
function drawVanCar(c,w,h,o={}){
  if(c.dead){deadShell(w,h,4);return;}
  const col=c.col,fx=w/2,hoodE=fx-6,wsE=hoodE-3.5,cabE=wsE-7,rx=-w/2+2;
  ctx.fillStyle=col;rr(-w/2,-h/2,w,h,4);ctx.fill();
  ctx.fillStyle=shade(col,-.25);ctx.fillRect(-w/2+2,-h/2,w-4,1.3);ctx.fillRect(-w/2+2,h/2-1.3,w-4,1.3);           // пороги
  if(c.col2!==col){ctx.fillStyle=c.col2;ctx.fillRect(rx,-h/2+1.3,cabE-rx,1.2);ctx.fillRect(rx,h/2-2.5,cabE-rx,1.2);}   // полоса по бортам
  if(o.post){ctx.fillStyle='#f08a24';ctx.fillRect(rx,-h/2+2.5,cabE-rx,.5);ctx.fillRect(rx,h/2-3,cabE-rx,.5);}
  // капот, решётка с ламелями, бампер
  ctx.fillStyle=shade(col,.06);rr(hoodE,-h/2+2.4,fx-hoodE-1,h-4.8,2);ctx.fill();
  ctx.fillStyle='#22262c';ctx.fillRect(fx-1.8,-h/2+5.6,1.4,h-11.2);
  ctx.fillStyle='#4a4f57';for(let y=-h/2+6.4;y<h/2-6;y+=1.6)ctx.fillRect(fx-1.8,y,1.4,.5);
  ctx.fillStyle='#2a2c30';ctx.fillRect(fx-.7,-h/2+1.6,.7,h-3.2);
  // лобовое, окна кабины, крыша кабины и грузового отсека с рёбрами
  ctx.fillStyle='#1c2833';rr(wsE,-h/2+2,hoodE-wsE+.6,h-4,1.5);ctx.fill();
  ctx.fillRect(cabE+.6,-h/2+1.3,wsE-cabE-.6,1);ctx.fillRect(cabE+.6,h/2-2.3,wsE-cabE-.6,1);
  glassGlint(wsE,hoodE,h);
  ctx.fillStyle=shade(col,.12);rr(cabE,-h/2+2.5,wsE-cabE,h-5,1.5);ctx.fill();
  ctx.fillStyle=shade(col,.18);rr(rx,-h/2+3,cabE-rx-.8,h-6,1.5);ctx.fill();
  ctx.fillStyle=shade(col,.03);for(let x=rx+4;x<cabE-2;x+=4.6)ctx.fillRect(x,-h/2+3.6,.8,h-7.2);
  if(o.post){const ex=(rx+cabE)/2-1,ew=10,eh=14;   // конверт: вторичным цветом, клапан белыми линиями, оранжевая печать
    ctx.fillStyle=c.col2;rr(ex-ew/2,-eh/2,ew,eh,1);ctx.fill();
    ctx.strokeStyle='#f4f4f0';ctx.lineWidth=.8;ctx.strokeRect(ex-ew/2+.8,-eh/2+.8,ew-1.6,eh-1.6);
    ctx.beginPath();ctx.moveTo(ex+ew/2-.8,-eh/2+.8);ctx.lineTo(ex-.5,0);ctx.lineTo(ex+ew/2-.8,eh/2-.8);ctx.stroke();
    ctx.fillStyle='#f08a24';ctx.beginPath();ctx.arc(ex-.5,0,1.2,0,7);ctx.fill();}
  ctx.fillStyle=shade(col,-.32);ctx.fillRect(-w/2,-.3,1.6,.6);ctx.fillRect(-w/2+.4,-3,.6,1.6);ctx.fillRect(-w/2+.4,1.4,.6,1.6);   // шов и ручки задних дверей
  sideMirrors(wsE+.4,h,'#18191c',1.8);
  rectLights(w,h,3.6);
}
// скорая помощь: фургон; вторичный цвет — широкая полоса по бортам и красный крест на крыше, «03» у задних дверей,
// балка синих маячков (мигает, когда c.siren — едет на вызов), белый строб на корме
function drawAmbulanceCar(c,w,h){
  if(c.dead){deadShell(w,h,4);return;}
  drawVanCar({...c,col2:c.col},w,h);                 // кузов фургона без его тонкой полосы
  const fx=w/2,hoodE=fx-6,wsE=hoodE-3.5,cabE=wsE-7,rx=-w/2+2,red=c.col2,on=!!c.siren,f=(time*8|0)%2===0;
  ctx.fillStyle=red;ctx.fillRect(rx,-h/2+.9,cabE-rx,1.6);ctx.fillRect(rx,h/2-2.5,cabE-rx,1.6);   // полоса по бортам
  ctx.fillRect(hoodE+.5,-h/2+.9,fx-hoodE-2,1);ctx.fillRect(hoodE+.5,h/2-1.9,fx-hoodE-2,1);
  // крест на крыше в белом круге
  const kx=(rx+cabE)/2-1;
  ctx.fillStyle='#fbfbf8';ctx.beginPath();ctx.arc(kx,0,6.4,0,7);ctx.fill();
  ctx.fillStyle=red;ctx.fillRect(kx-4.6,-1.5,9.2,3);ctx.fillRect(kx-1.5,-4.6,3,9.2);
  // «03» на крыше у задних дверей, верхом к борту
  ctx.fillStyle=red;ctx.font='bold 4.4px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.save();ctx.translate(rx+3.4,0);ctx.rotate(PI/2);ctx.fillText('03',0,0);ctx.restore();
  // балка маячков над лобовым: две синие половинки по очереди
  const y0=-h/2+3.2,L=h-6.4;
  ctx.fillStyle='#1b1d22';rr(wsE-3.4,y0-.6,3.4,L+1.2,1);ctx.fill();
  ctx.fillStyle=on&&f?'#4f86ff':'#1d2c5a';ctx.fillRect(wsE-2.8,y0,2.2,L/2-.4);
  ctx.fillStyle=on&&!f?'#4f86ff':'#1d2c5a';ctx.fillRect(wsE-2.8,.4,2.2,L/2-.4);
  if(on){ctx.fillStyle='rgba(255,255,255,.4)';ctx.fillRect(wsE-2.5,f?y0+.6:1,1.6,.6);}
  ctx.fillStyle=on&&(time*6|0)%2?'#f4f8ff':'#6d7684';ctx.fillRect(-w/2+.2,-1.2,1.2,2.4);         // строб на корме
}
// броневик: рубленый корпус с заклёпками, капот бронелистами, таранный бампер, бронестёкла-щели, бойницы по бортам, люк на крыше;
// вторичный цвет — полоса по бортам. o.cash — инкассаторский: без мигалок, жёлтый маячок, на крыше — знак доллара
function drawSwatCar(c,w,h,o={}){
  if(c.dead){deadShell(w,h,3);return;}
  const col=c.col,fx=w/2,hoodE=fx-9,wsE=hoodE-3,cabE=wsE-8,rx=-w/2+2;
  ctx.fillStyle='#15171a';ctx.fillRect(fx-1.6,-h/2+1.5,2.2,h-3);for(const y of[-h/2+3,-1.2,h/2-5.4])ctx.fillRect(fx-2,y,2.8,2.4);   // таранный бампер
  ctx.fillStyle=col;rr(-w/2,-h/2,w-1.6,h,3);ctx.fill();
  ctx.fillStyle=shade(col,-.3);ctx.fillRect(-w/2+2,-h/2,w-5,1.4);ctx.fillRect(-w/2+2,h/2-1.4,w-5,1.4);
  ctx.fillStyle=c.col2;ctx.fillRect(rx,-h/2+1.4,cabE-rx,1.2);ctx.fillRect(rx,h/2-2.6,cabE-rx,1.2);                // полоса по бортам
  // капот: скос к решётке, жалюзи, фары в решётчатых кожухах
  ctx.fillStyle=shade(col,-.06);ctx.fillRect(hoodE,-h/2+2.6,fx-hoodE-2.6,h-5.2);
  ctx.fillStyle=shade(col,.1);ctx.fillRect(hoodE+1,-h/2+5,fx-hoodE-5,h-10);
  ctx.fillStyle='#1d2026';for(let y=-h/2+6;y<h/2-6;y+=1.5)ctx.fillRect(fx-3.6,y,1.6,.7);
  for(const s of[-1,1]){const y=s>0?h/2-4.6:-h/2+1.6;ctx.fillStyle='#fff6c2';ctx.fillRect(fx-4.2,y,2.6,3);ctx.fillStyle='#1d2026';ctx.fillRect(fx-3.1,y,.5,3);ctx.fillRect(fx-4.2,y+1.3,2.6,.4);}
  // бронестёкла: две узкие створки с перемычкой
  ctx.fillStyle='#151c24';ctx.fillRect(wsE,-h/2+3,hoodE-wsE,h/2-3.6);ctx.fillRect(wsE,.6,hoodE-wsE,h/2-3.6);
  ctx.fillStyle='rgba(255,255,255,.12)';ctx.fillRect(wsE+.6,-h/2+4,.6,h/2-5);
  // крыша кабины и кузова, рёбра, заклёпки, бойницы
  ctx.fillStyle=shade(col,.1);ctx.fillRect(cabE,-h/2+2.6,wsE-cabE,h-5.2);
  ctx.fillStyle=shade(col,.17);rr(rx,-h/2+2.6,cabE-rx-1,h-5.2,1.5);ctx.fill();
  ctx.fillStyle=shade(col,-.12);ctx.fillRect(cabE-1,-h/2+2.6,1,h-5.2);for(let x=rx+5;x<cabE-4;x+=7)ctx.fillRect(x,-h/2+2.6,.6,h-5.2);
  ctx.fillStyle=shade(col,-.35);for(let x=rx+2;x<cabE-1;x+=3.5){ctx.fillRect(x,-h/2+3.2,.6,.6);ctx.fillRect(x,h/2-3.8,.6,.6);}
  ctx.fillStyle='#14161a';for(const x of[rx+8,rx+19]){ctx.fillRect(x,-h/2-.4,3,.9);ctx.fillRect(x,h/2-.5,3,.9);}
  if(o.cash){ctx.save();ctx.translate((rx+cabE)/2,0);ctx.fillStyle=shade(col,-.1);ctx.beginPath();ctx.arc(0,0,7.4,0,7);ctx.fill();
    ctx.rotate(PI/2);ctx.drawImage(DOLLAR,-7,-7,14,14);ctx.restore();}                                              // знак доллара — верхом вперёд
  else{ctx.fillStyle=shade(col,-.2);ctx.beginPath();ctx.arc(rx+9,0,3.6,0,7);ctx.fill();ctx.fillStyle=shade(col,.06);ctx.beginPath();ctx.arc(rx+9,0,2.6,0,7);ctx.fill();}   // люк
  sideMirrors(wsE+.6,h,'#15171a',1.8);
  ctx.fillStyle='#a01818';ctx.fillRect(-w/2,-h/2+2,2,4);ctx.fillRect(-w/2,h/2-6,2,4);
  if(c.police)lightBar(cabE+1.4,h,3.4,copLights(c));
  else if(o.cash){const on=c.driver&&(time*3|0)%2===0;ctx.fillStyle=on?'#ffb21a':'#6a4a14';ctx.beginPath();ctx.arc(cabE+3,0,1.5,0,7);ctx.fill();}
}
// коммунальный грузовик: кабина-«бескапотник» с балкой оранжевых мигалок (горят, пока за рулём кто-то есть); кузов — по вариации
// (vehicles.json › utility › variants, c.variant), вторичным цветом — см. UTILITY_BODY
function drawUtilityCar(c,w,h){
  const col=c.dead?'#2a2626':c.col,pc=c.dead?'#242222':c.col2,cabL=16,cx=w/2-cabL,bx=-w/2,bw=cx-1.5-bx,vr=c.variant||'flatbed';
  wheelsOut([w/2-8,-w/2+10,-w/2+19],h,9);
  ctx.fillStyle='#1d1d20';ctx.fillRect(cx-2.5,-h/2+4,3.5,h-8);                                     // рама между кабиной и кузовом
  ctx.fillStyle=pc;rr(bx,-h/2,bw,h,vr==='garbage'?5:2);ctx.fill();
  ctx.fillStyle=col;rr(cx,-h/2,cabL,h,3.5);ctx.fill();
  if(c.dead){ctx.fillStyle='#111';ctx.fillRect(cx+2,-h/2+3,cabL-6,h-6);ctx.fillRect(bx+4,-h/2+4,bw-8,h-8);return;}
  (UTILITY_BODY[vr]||UTILITY_BODY.flatbed)(c,w,h,pc,bx,bw);
  // кабина: крыша, лобовое с бликом, бампер, зеркала
  ctx.fillStyle=shade(col,.12);rr(cx+2,-h/2+2.5,cabL-8,h-5,2);ctx.fill();
  ctx.fillStyle='#1c2833';ctx.fillRect(w/2-6,-h/2+2.5,3.2,h-5);
  ctx.fillStyle='rgba(255,255,255,.14)';ctx.fillRect(w/2-5.5,-h/2+4,.8,h/2-5);
  ctx.fillStyle='#2a2c30';ctx.fillRect(w/2-1.4,-h/2+1.5,1.4,h-3);
  ctx.fillStyle='#0f1012';ctx.fillRect(w/2-7,-h/2-1.8,2.5,1.8);ctx.fillRect(w/2-7,h/2,2.5,1.8);
  carLights(w,h);
  // балка мигалок: два «маяка» по краям и секции между ними, мигают вразнобой
  const on=!!c.driver,f=(time*6|0)%2===0,mx=cx+4.5;
  ctx.fillStyle='#202226';rr(mx-2,-h/2+2.6,4,h-5.2,1.5);ctx.fill();
  for(let i=0;i<4;i++){const y=-h/2+4+i*(h-8)/4;ctx.fillStyle=!on?'#6a3c10':(i%2===0)===f?'#ffb21a':'#8a4e12';ctx.fillRect(mx-1.3,y,2.6,(h-8)/4-.5);}
  for(const s of[-1,1]){ctx.fillStyle=on&&(s>0)===f?'#ffd36a':'#7a4a14';ctx.beginPath();ctx.arc(mx,s*(h/2-3.6),1.5,0,7);ctx.fill();}
}
function utilZebra(x,h,wd=1.8){for(let i=0;i<8;i++){ctx.fillStyle=i%2?'#1a1a1d':'#f08a1c';ctx.fillRect(x,-h/2+i*h/8,wd,h/8);}}   // «зебра» поперёк кормы
// кузова коммунального грузовика по вариации: (c,w,h, цвет кузова pc, корма bx, длина bw); кабина и мигалки рисуются после.
//   flatbed — бортовая платформа: конусы, катушка кабеля, ящик с инструментом;
//   dump    — самосвал: кузов с рёбрами и козырьком над кабиной, куча песка;
//   garbage — мусоровоз: закрытый кузов с рёбрами и знаком переработки, задний загрузчик с проёмом;
//   lift    — автовышка: жёлтые опоры-аутригеры, поворотная колонна у кабины, сложенная стрела с люлькой над кормой
const UTILITY_BODY={
  flatbed(c,w,h,pc,bx,bw){
    ctx.fillStyle=shade(pc,.08);ctx.fillRect(bx+1.8,-h/2+1.8,bw-3.6,h-3.6);
    ctx.fillStyle=shade(pc,-.12);for(let x=bx+6;x<bx+bw-3;x+=5)ctx.fillRect(x,-h/2+1.8,.6,h-3.6);                   // доски пола
    ctx.fillStyle=shade(pc,-.3);ctx.fillRect(bx,-h/2,bw,1.8);ctx.fillRect(bx,h/2-1.8,bw,1.8);ctx.fillRect(bx+bw-1.8,-h/2,1.8,h);   // борта
    utilZebra(bx,h);
    const kx=bx+bw-9;ctx.fillStyle='#7a5a36';ctx.beginPath();ctx.arc(kx,0,6.4,0,7);ctx.fill();                       // катушка кабеля
    ctx.strokeStyle='#2b2b2b';ctx.lineWidth=2.2;ctx.beginPath();ctx.arc(kx,0,4.2,0,7);ctx.stroke();
    ctx.fillStyle='#5a4128';ctx.beginPath();ctx.arc(kx,0,1.6,0,7);ctx.fill();
    ctx.fillStyle='#3d5a80';ctx.fillRect(bx+bw-23,-h/2+2.4,8,5);ctx.fillStyle='#2a3f5c';ctx.fillRect(bx+bw-23,-h/2+4.6,8,.6);ctx.fillStyle='#c9ced6';ctx.fillRect(bx+bw-19.6,-h/2+4.4,1.2,1);   // ящик
    for(const[x,y]of[[bx+7,-5.5],[bx+7,0],[bx+7,5.5],[bx+12.5,-2.8],[bx+12.5,2.8]]){                                 // конусы сверху
      ctx.fillStyle='#ff7a12';ctx.beginPath();ctx.arc(x,y,2.4,0,7);ctx.fill();
      ctx.strokeStyle='#f4f4f0';ctx.lineWidth=.7;ctx.beginPath();ctx.arc(x,y,1.4,0,7);ctx.stroke();
      ctx.fillStyle='#c4560a';ctx.beginPath();ctx.arc(x,y,.5,0,7);ctx.fill();}
  },
  dump(c,w,h,pc,bx,bw){
    ctx.fillStyle=shade(pc,-.3);ctx.fillRect(bx,-h/2,bw,2);ctx.fillRect(bx,h/2-2,bw,2);                              // борта
    ctx.fillStyle=shade(pc,-.45);for(let x=bx+6;x<bx+bw-6;x+=7){ctx.fillRect(x,-h/2,1.1,2);ctx.fillRect(x,h/2-2,1.1,2);}   // рёбра бортов
    ctx.fillStyle=shade(pc,-.1);ctx.fillRect(bx+2,-h/2+2,bw-4,h-4);                                                  // дно
    ctx.fillStyle=shade(pc,.12);rr(bx+bw-4,-h/2+.5,6,h-1,1.5);ctx.fill();                                            // козырёк над кабиной
    ctx.fillStyle=shade(pc,-.2);for(let y=-h/2+3;y<h/2-2;y+=3)ctx.fillRect(bx+bw-3.5,y,5,.6);
    // куча песка: тёмные края, светлая вершина, крупинки
    ctx.fillStyle='#a8915f';ctx.beginPath();ctx.ellipse(bx+bw/2-2,0,bw/2-5,h/2-3.4,0,0,7);ctx.fill();
    ctx.fillStyle='#c9b48a';ctx.beginPath();ctx.ellipse(bx+bw/2-1,-.6,bw/2-10,h/2-6,0,0,7);ctx.fill();
    ctx.fillStyle='#ddcca4';ctx.beginPath();ctx.ellipse(bx+bw/2,-1.2,bw/4-2,h/2-8.5,0,0,7);ctx.fill();
    ctx.fillStyle='#8c7748';for(let i=0;i<22;i++)ctx.fillRect(bx+8+(i*13.7%(bw-18)),-h/2+5+(i*7.3%(h-10)),.7,.7);
    ctx.fillStyle=shade(pc,-.35);ctx.fillRect(bx,-h/2,2.2,h);utilZebra(bx,h,1.2);                                    // задний борт
  },
  garbage(c,w,h,pc,bx,bw){
    const lx=bx+9,mx=bx+bw/2+2;   // lx — граница заднего загрузчика, mx — центр знака
    ctx.fillStyle=shade(pc,.1);rr(lx,-h/2+1.6,bx+bw-lx-1,h-3.2,4);ctx.fill();                                        // кузов-бочка
    ctx.fillStyle=shade(pc,.2);ctx.fillRect(lx+2,-h/2+5,bx+bw-lx-6,2.2);                                              // блик
    ctx.fillStyle=shade(pc,-.18);for(let x=lx+6;x<bx+bw-3;x+=6.5)ctx.fillRect(x,-h/2+1.6,1,h-3.2);                     // рёбра
    ctx.fillStyle=shade(pc,-.3);ctx.fillRect(lx,-h/2,1.4,h);                                                         // стык с загрузчиком
    ctx.fillStyle=shade(pc,-.15);rr(bx,-h/2+1,lx-bx,h-2,2.5);ctx.fill();                                             // задний загрузчик
    ctx.fillStyle='#16171a';rr(bx+2.4,-h/2+4.5,lx-bx-5.5,h-9,1.5);ctx.fill();                                        // проём
    ctx.fillStyle='#3a3d42';ctx.fillRect(bx+2.4,-h/2+4.5,1,h-9);
    utilZebra(bx,h,1.4);
    ctx.fillStyle='#2fa35a';ctx.beginPath();ctx.arc(mx,0,3.8,0,7);ctx.fill();                                        // знак переработки: стрелка по кругу
    ctx.strokeStyle='#f4f4f0';ctx.lineWidth=.8;ctx.beginPath();ctx.arc(mx,0,2.1,.4,5.6);ctx.stroke();
    ctx.fillStyle='#f4f4f0';ctx.beginPath();ctx.moveTo(mx+1.2,-2.6);ctx.lineTo(mx+2.9,-1.9);ctx.lineTo(mx+1.4,-.6);ctx.fill();
  },
  lift(c,w,h,pc,bx,bw){
    ctx.fillStyle=shade(pc,.06);ctx.fillRect(bx+1.6,-h/2+1.6,bw-3.2,h-3.2);
    ctx.fillStyle=shade(pc,-.3);ctx.fillRect(bx,-h/2,bw,1.6);ctx.fillRect(bx,h/2-1.6,bw,1.6);
    for(const x of[bx+3,bx+bw-7])for(const s of[-1,1]){                                                              // аутригеры с пятками
      ctx.fillStyle='#e8b923';ctx.fillRect(x,s>0?h/2-1:-h/2-1.6,4,2.6);ctx.fillStyle='#1a1a1d';ctx.fillRect(x+.6,s>0?h/2+.6:-h/2-1.6,2.8,1);}
    utilZebra(bx,h,1.4);
    const tx=bx+bw-10;   // поворотная колонна у кабины; стрела лежит назад, люлька свисает над кормой
    ctx.fillStyle='#3a3d42';ctx.beginPath();ctx.arc(tx,0,5,0,7);ctx.fill();
    ctx.fillStyle='#55595f';ctx.beginPath();ctx.arc(tx,0,3.4,0,7);ctx.fill();
    ctx.fillStyle='rgba(0,0,0,.25)';ctx.fillRect(bx-2,-1.2,tx-bx+2,4.4);                                              // тень стрелы
    ctx.fillStyle='#e9e9e4';ctx.fillRect(bx+2,-2.6,tx-bx-2,5.2);                                                      // стрела: два колена
    ctx.fillStyle='#c9ccc6';ctx.fillRect(bx+2,-1.4,tx-bx-12,2.8);
    ctx.fillStyle='#8a8d88';ctx.fillRect(tx-14,-2.6,.8,5.2);
    ctx.fillStyle='#ee7d1c';rr(bx-4,-5,7,10,1);ctx.fill();                                                           // люлька
    ctx.fillStyle='#f4f4f0';ctx.fillRect(bx-3,-4,5,8);ctx.fillStyle='#ee7d1c';ctx.fillRect(bx-3,-.4,5,.8);
  }
};
// ---------- ОСОБЫЕ МАШИНЫ (перед — +x; контекст уже повёрнут, тень нарисована) ----------
function wheelsOut(xs,h,ww=8){ctx.fillStyle='#0d0d0f';for(const x of xs){ctx.fillRect(x-ww/2,-h/2-1.5,ww,3);ctx.fillRect(x-ww/2,h/2-1.5,ww,3);}}
function carLights(w,h){ctx.fillStyle='#fff6c2';ctx.fillRect(w/2-3,-h/2+2,3,4);ctx.fillRect(w/2-3,h/2-6,3,4);
  ctx.fillStyle='#a01818';ctx.fillRect(-w/2,-h/2+2,2,4);ctx.fillRect(-w/2,h/2-6,2,4);}
function drawFbiCar(c,w,h,civ=false){   // чёрный джип: тонировка, рейлинги, надпись FBI, скрытые стробы; civ — гражданский SUV: без надписи и стробов, зато хромированная решётка и кенгурятник
  const col=c.dead?'#2a2626':c.col;
  wheelsOut([w/2-9,-w/2+9],h,8);
  ctx.fillStyle=col;rr(-w/2,-h/2,w,h,4);ctx.fill();
  if(c.dead){ctx.fillStyle='#111';ctx.fillRect(-w*.3,-h/2+3,w*.6,h-6);return;}
  ctx.fillStyle='rgba(255,255,255,.08)';ctx.fillRect(-w/2+3,-h/2+1,w-6,1.5);
  ctx.fillStyle=shade(col,.1);ctx.fillRect(w/2-9,-h/2+3,7,h-6);ctx.fillStyle=shade(col,-.3);ctx.fillRect(w/2-9,-.4,7,.8);
  ctx.fillStyle='#0a0d12';ctx.fillRect(w/2-14,-h/2+2.5,5,h-5);ctx.fillRect(-w/2+2,-h/2+3,3,h-6);
  ctx.fillStyle=shade(col,.14);ctx.fillRect(-w/2+5,-h/2+3,w-19,h-6);
  ctx.fillStyle='#55595f';ctx.fillRect(-w/2+6,-h/2+3.5,w-21,1);ctx.fillRect(-w/2+6,h/2-4.5,w-21,1);
  if(!civ){ctx.fillStyle=c.col2;ctx.font='bold 8px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('FBI',-3,0.5);}
  else{ctx.fillStyle=c.col2;ctx.fillRect(-w/2+7,-2.2,w-23,.9);ctx.fillRect(-w/2+7,1.3,w-23,.9);   // два продольных рейлинга на крыше
    ctx.fillStyle='#8d9299';ctx.fillRect(w/2-2.6,-h/2+4,1.2,h-8);ctx.fillStyle='#1a1c20';for(let y=-h/2+5;y<h/2-5;y+=1.6)ctx.fillRect(w/2-2.4,y,.8,.7);   // хромированная решётка
    ctx.fillStyle='#b8bcc2';ctx.fillRect(w/2-.2,-h/2+3,1.4,h-6);}   // кенгурятник
  ctx.fillStyle='#0a0a0c';ctx.fillRect(w/2-14,-h/2-1.5,2.5,1.5);ctx.fillRect(w/2-14,h/2,2.5,1.5);
  carLights(w,h);
  if(civ)return;
  const on=copLights(c),f=(time*10|0)%2===0;   // стробы горят только когда включены (Shift / H) или в погоне
  ctx.fillStyle=on&&f?'#ff2a2a':'#3a1a1c';ctx.fillRect(w/2-1.5,-3.5,1.5,3);ctx.fillStyle=on&&!f?'#4466ff':'#1a2038';ctx.fillRect(w/2-1.5,.5,1.5,3);
  ctx.fillStyle=!on?'#222':f?'#4466ff':'#ff2a2a';ctx.beginPath();ctx.arc(w/2-13,-h/2+6,1.6,0,7);ctx.fill();
}
// масл-кар: длинный капот с воздухозаборником нагнетателя (хромированный блок с шкивом торчит из-под капота), фастбэк,
// круглые фары, широкие стопы и маленький спойлер
function drawMuscleCar(c,w,h){
  if(c.dead){deadShell(w,h,5);return;}
  const col=c.col,fx=w/2,hoodE=fx-18,wsE=hoodE-3.5,roofE=wsE-8,rwE=roofE-4.5,dk='#101116';
  wheelsOut([fx-8,-w/2+9],h,8);
  ctx.fillStyle=col;rr(-w/2,-h/2,w,h,5);ctx.fill();
  ctx.fillStyle=shade(col,-.3);ctx.fillRect(-w/2+9,-h/2,w-22,1.2);ctx.fillRect(-w/2+9,h/2-1.2,w-22,1.2);                 // пороги
  ctx.fillStyle=shade(col,.14);for(const y of[-h/2+1.3,h/2-3])ctx.fillRect(fx-14,y,10,1.7);                              // блики на крыльях
  // капот: вмятина под блок, решётка, бампер
  ctx.fillStyle=shade(col,-.2);rr(hoodE+3,-5.4,fx-hoodE-6,10.8,2);ctx.fill();
  ctx.fillStyle=dk;ctx.fillRect(fx-2.8,-h/2+3.4,1.8,h-6.8);ctx.fillStyle='#9fa4ab';ctx.fillRect(fx-2.8,-h/2+3.4,.7,h-6.8);   // решётка с хромом
  ctx.fillStyle='#2a2c30';ctx.fillRect(fx-.8,-h/2+2.2,.8,h-4.4);
  // нагнетатель: хромированный корпус, чёрный раструб, ремённый шкив спереди, патрубки по бокам
  ctx.fillStyle='rgba(0,0,0,.35)';rr(fx-15,-4.6,12.2,10,1.6);ctx.fill();                                                 // тень от блока на капоте
  ctx.fillStyle='#b9bec6';rr(fx-15.5,-4.8,12,9.6,1.6);ctx.fill();
  ctx.fillStyle='#e9ecf0';ctx.fillRect(fx-14.7,-4.2,10.4,1.2);ctx.fillStyle='#7d838c';ctx.fillRect(fx-14.7,3,10.4,1.2);   // блик и тень на корпусе
  ctx.fillStyle='#7d838c';for(const s of[-1,1])ctx.fillRect(fx-14,s*3.3-.3,2.4,.6);                                      // болты крышки
  ctx.fillStyle='#0b0c0f';rr(fx-12.4,-2.6,6.6,5.2,1.2);ctx.fill();                                                       // воздухозаборник
  ctx.fillStyle='#3a3d45';for(let x=fx-11.6;x<fx-6.4;x+=1.1)ctx.fillRect(x,-2,.45,4);                                    // сетка раструба
  ctx.fillStyle='#8d9299';ctx.beginPath();ctx.arc(fx-2.4,0,1.9,0,7);ctx.fill();ctx.fillStyle='#d8dce1';ctx.beginPath();ctx.arc(fx-2.4,0,.9,0,7);ctx.fill();   // шкив
  // фары: круглые по краям решётки
  for(const s of[-1,1]){ctx.fillStyle=dk;ctx.beginPath();ctx.arc(fx-2.2,s*(h/2-3.2),2.2,0,7);ctx.fill();ctx.fillStyle='#fff6c2';ctx.beginPath();ctx.arc(fx-2.2,s*(h/2-3.2),1.5,0,7);ctx.fill();}
  // кабина: узкое остекление, крыша, зеркала
  if(c.open)openCabin(c,w,h,hoodE,wsE,rwE);   // кабриолет: салон вторичным цветом, люди, сложенный тент
  else{ctx.fillStyle='#14181f';rr(rwE,-h/2+2.8,hoodE-rwE,h-5.6,3);ctx.fill();
  glassGlint(wsE,hoodE,h);
  ctx.fillStyle=shade(col,.1);rr(roofE,-h/2+3.8,wsE-roofE,h-7.6,2.2);ctx.fill();}
  sideMirrors(hoodE-1.5,h,col,1.2);
  // багажник, спойлер-«утиный хвост», широкие стопы
  ctx.fillStyle=shade(col,-.06);ctx.fillRect(-w/2+3.5,-h/2+3,rwE+w/2-5,h-6);
  ctx.fillStyle='#0a0a0c';ctx.fillRect(-w/2+1.6,-h/2+2,2,h-4);
  ctx.fillStyle='#b01620';ctx.fillRect(-w/2,-h/2+1.8,1.6,5);ctx.fillRect(-w/2,h/2-6.8,1.6,5);ctx.fillStyle='#e04048';ctx.fillRect(-w/2,-h/2+1.8,.6,5);ctx.fillRect(-w/2,h/2-6.8,.6,5);
  if(c.open)openRiders(c,wsE-4.2,rwE+4);
}
function drawSoldierTop(x,y,face){   // солдат на лавке в масштабе пешехода (PED_S): лицом к середине кузова, колени вперёд, автомат стволом вверх между колен
  ctx.save();ctx.translate(x,y);ctx.rotate(face*PI/2);ctx.scale(PED_S,PED_S);    // face: +1 — лицом к +y
  ctx.fillStyle='rgba(0,0,0,.28)';ctx.beginPath();ctx.ellipse(2.5,1.5,7,7.6,0,0,7);ctx.fill();
  ctx.fillStyle='#3d4a26';ctx.beginPath();ctx.ellipse(6,-2.6,4,2.2,0,0,7);ctx.ellipse(6,2.6,4,2.2,0,0,7);ctx.fill();   // колени
  ctx.fillStyle='#1d1d21';ctx.fillRect(4,-1,7,2);ctx.fillStyle='#5a3e24';ctx.fillRect(4,-1.2,2.6,2.4);                // автомат: ствол к лицу
  ctx.fillStyle='#4b5a2e';ctx.beginPath();ctx.ellipse(0,0,4.2,7.4,0,0,7);ctx.fill();
  ctx.fillStyle='#3a4623';ctx.beginPath();ctx.arc(-2,-4,1.8,0,7);ctx.arc(1.5,4.5,1.6,0,7);ctx.arc(-1,2,1.2,0,7);ctx.fill();   // камуфляж
  ctx.fillStyle='#c68642';ctx.beginPath();ctx.arc(7.6,-1.8,1.6,0,7);ctx.arc(7.6,1.8,1.6,0,7);ctx.fill();                  // руки на автомате
  ctx.fillStyle='#4f5d33';ctx.beginPath();ctx.arc(.5,0,5.2,0,7);ctx.fill();
  ctx.fillStyle='#3a4623';ctx.beginPath();ctx.arc(-.1,-.6,3,0,7);ctx.fill();                                               // каска
  ctx.restore();}
// место si в открытом кузове армейского грузовика (в осях машины): по трое на лавку, от кабины к корме
function armyBedSeat(c,si){
  const w=c.spec.w,h=c.spec.h,i=si-UNITS.army.cab,bx=-w/2,bw=w-29;
  return[bx+bw-9-(i>>1)*(bw-18)/2,(i%2?1:-1)*(h/2-4.2)];
}
function drawArmyCar(c,w,h){  // армейский грузовик: массивный капот, кабина на двоих, открытый кузов на 6 (сидят те, кто в c.people за кабиной)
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
  ctx.fillStyle='#4a3c26';ctx.fillRect(bx+3,-h/2+2.4,bw-6,3.2);ctx.fillRect(bx+3,h/2-5.6,bw-6,3.2);   // лавки вдоль бортов
  ctx.fillStyle='#5e4d32';ctx.fillRect(bx+3,-h/2+2.4,bw-6,.8);ctx.fillRect(bx+3,h/2-3.2,bw-6,.8);
  for(let i=0;i<6;i++){   // в кузове — те, кто там сидит, каждый на своём месте (3 на лавку, от кабины к корме)
    const si=i+UNITS.army.cab,p=c.pass&&c.plSeat===si?PLAYER_LOOK:(c.people||[])[si];if(!p||boardShown(c,p))continue;
    const row=i%2?1:-1,[x,y]=armyBedSeat(c,si);
    if(p.unit&&UNITS[p.unit].look==='army')drawSoldierTop(x,y,-row);
    else{ctx.save();ctx.translate(x,y);ctx.rotate(-row*PI/2);drawRider(0,0,p,false);ctx.restore();}}   // не солдат — в своей одежде
  ctx.fillStyle='#a01818';ctx.fillRect(-w/2,-h/2+2,2,4);ctx.fillRect(-w/2,h/2-6,2,4);         // стопы
}
// армейский джип: угловатый кузов, капот с рёбрами и решёткой, брезентовый тент (вторичный цвет) на дугах,
// запаска на задней двери, канистра, антенна; на капоте — номер части
function drawJeepCar(c,w,h,civ=false){   // civ — гражданский вариант (jeep): без номера части, канистры и антенны, жёсткая крыша вторичным цветом
  const col=c.dead?'#2a2626':c.col,fx=w/2,ws=fx-14,tb=-w/2+5;   // перед → лобовое стекло → тент до кормы
  wheelsOut([fx-8,-w/2+9],h,8);
  ctx.fillStyle=col;rr(-w/2,-h/2,w,h,2.5);ctx.fill();
  if(c.dead){ctx.fillStyle='#111';ctx.fillRect(tb,-h/2+2.5,ws-tb,h-5);ctx.fillStyle='#1c1b1a';ctx.beginPath();ctx.arc(-w/2,0,4,0,7);ctx.fill();return;}
  ctx.fillStyle=shade(col,-.3);ctx.fillRect(-w/2+2,-h/2,w-4,1.4);ctx.fillRect(-w/2+2,h/2-1.4,w-4,1.4);         // пороги
  // капот: плоский, с выштамповкой посередине и рёбрами; крылья по бокам темнее
  ctx.fillStyle=shade(col,-.12);ctx.fillRect(ws+1,-h/2+1.4,fx-ws-2,3);ctx.fillRect(ws+1,h/2-4.4,fx-ws-2,3);
  ctx.fillStyle=shade(col,.08);ctx.fillRect(ws+1,-h/2+4.4,fx-ws-3,h-8.8);
  ctx.fillStyle=shade(col,-.22);for(const y of[-2.2,0,2.2])ctx.fillRect(ws+3,y-.35,fx-ws-7,.7);
  if(!civ){ctx.fillStyle='#e9e4d0';ctx.font='bold 3.6px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.save();ctx.translate(ws+6,-h/2+2.9);ctx.fillText('404',0,0);ctx.restore();}
  ctx.fillStyle='#1d2016';ctx.fillRect(fx-2.4,-h/2+4,1.6,h-8);                                                  // решётка
  ctx.fillStyle=shade(col,-.35);for(let y=-h/2+4.8;y<h/2-4;y+=1.6)ctx.fillRect(fx-2.4,y,1.6,.6);
  ctx.fillStyle='#16180f';ctx.fillRect(fx-.6,-h/2+.6,1.8,h-1.2);                                                // бампер-труба
  ctx.fillStyle='#fff6c2';ctx.beginPath();ctx.arc(fx-2.6,-h/2+2.8,1.7,0,7);ctx.arc(fx-2.6,h/2-2.8,1.7,0,7);ctx.fill();   // круглые фары
  // лобовое стекло в рамке и зеркала
  ctx.fillStyle='#1c2833';ctx.fillRect(ws-2.6,-h/2+2,2.6,h-4);
  ctx.fillStyle='rgba(255,255,255,.14)';ctx.fillRect(ws-2,-h/2+3,.7,h/2-4);
  ctx.fillStyle=shade(col,-.2);ctx.fillRect(ws,-h/2+1.6,1,h-3.2);
  ctx.fillStyle='#0f1210';ctx.fillRect(ws-1.5,-h/2-1.6,2,1.6);ctx.fillRect(ws-1.5,h/2,2,1.6);
  const tc=c.col2;
  if(civ){   // жёсткая крыша: вдоль бортов — полоски боковых окон, сама крыша вторичным цветом с бликом
    ctx.fillStyle='#1c2833';rr(tb-.5,-h/2+1.2,ws-tb-2,h-2.4,2);ctx.fill();
    ctx.fillStyle=tc;rr(tb+.5,-h/2+2.6,ws-tb-4.2,h-5.2,2);ctx.fill();
    ctx.fillStyle=shade(tc,.18);ctx.fillRect(tb+2,-h/2+3.6,ws-tb-8,1.1);                                         // блик
    ctx.fillStyle=shade(tc,-.15);ctx.fillRect(tb+(ws-tb)*.45,-h/2+2.6,.7,h-5.2);}                                  // шов крыши над средней стойкой
  else{      // брезентовый тент на дугах
    ctx.fillStyle=shade(tc,-.25);rr(tb-.5,-h/2+1.2,ws-tb-2,h-2.4,2);ctx.fill();
    ctx.fillStyle=tc;rr(tb,-h/2+2,ws-tb-3.2,h-4,2);ctx.fill();
    ctx.fillStyle=shade(tc,.12);ctx.fillRect(tb+1,-h/2+3,ws-tb-5,1.2);                                           // складка по верху
    ctx.fillStyle=shade(tc,-.18);for(let x=tb+5;x<ws-5;x+=5.5)ctx.fillRect(x,-h/2+2,.8,h-4);}                     // дуги под брезентом
  // корма: запаска на двери, канистра, стопы, антенна
  ctx.fillStyle='#0d0d0f';ctx.beginPath();ctx.arc(-w/2+.5,0,4,0,7);ctx.fill();
  ctx.fillStyle='#3a3b38';ctx.beginPath();ctx.arc(-w/2+.5,0,2,0,7);ctx.fill();
  ctx.fillStyle='#a01818';ctx.fillRect(-w/2,-h/2+1.6,1.6,2.6);ctx.fillRect(-w/2,h/2-4.2,1.6,2.6);
  if(civ)return;
  ctx.fillStyle='#4a5530';ctx.fillRect(-w/2-.8,h/2-6.5,2.6,4);ctx.fillStyle='#2f361e';ctx.fillRect(-w/2-.8,h/2-5,2.6,.6);
  ctx.strokeStyle='#15160f';ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(-w/2+3,-h/2+1.5);ctx.lineTo(-w/2-6,-h/2-2.5);ctx.stroke();
  ctx.fillStyle='#15160f';ctx.beginPath();ctx.arc(-w/2+3,-h/2+1.5,.9,0,7);ctx.fill();
}
// эмодзи (череп, доллар) один раз рисуем в маленький холст, потом только копируем (текст с эмодзи каждый кадр — дорого)
function emojiSprite(ch){const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');
  g.font='52px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(ch,32,36);return c;}
const SKULL=emojiSprite('\u{1F480}'),DOLLAR=emojiSprite('\u{1F4B2}');
function drawGangCar(c,w,h){  // бандитский спорткар: кузов спорткара в чёрном, фиолетовые полосы по бортам и неон, череп на капоте
  wheelsOut([w/2-9,-w/2+9],h,7);
  if(c.dead){deadShell(w,h,6);return;}
  ctx.globalAlpha=.22+Math.sin(time*4)*.06;ctx.fillStyle=c.col2;rr(-w/2-3,-h/2-3,w+6,h+6,8);ctx.fill();ctx.globalAlpha=1;   // неоновая подсветка — вторичным цветом
  drawSportCar(c,w,h,{stripes:false});
  ctx.fillStyle=c.col2;ctx.fillRect(-w/2+4,-h/2+1.3,w-10,.9);ctx.fillRect(-w/2+4,h/2-2.2,w-10,.9);   // полосы по бортам
  ctx.save();ctx.translate(w/2-9,0);ctx.rotate(PI/2);ctx.drawImage(SKULL,-6,-6,12,12);ctx.restore();   // череп макушкой вперёд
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
  if(c.gang&&carArmed(c)){ctx.fillStyle='rgba(255,170,60,.55)';ctx.beginPath();ctx.arc(-w/2+20,h/2-5,.9,0,7);ctx.fill();}   // огонёк сигары за тонировкой — внутри сидят
}
// неон под днищем (vehicles.json › neon): два мягких слоя за кузовом, пульсирует; ночью ещё и светит на асфальт (carNightLights)
function neonGlow(c,w,h){
  if(c.dead||!c.spec.neon)return;
  const p=.5+Math.sin(time*3.2)*.5;
  ctx.fillStyle=c.spec.neon;
  ctx.globalAlpha=.1+p*.07;rr(-w/2-6,-h/2-6,w+12,h+12,10);ctx.fill();
  ctx.globalAlpha=.26+p*.14;rr(-w/2-2.5,-h/2-2.5,w+5,h+5,7);ctx.fill();
  ctx.globalAlpha=1;
}
// адский лимузин — награда за кибердемона: чёрно-багровый лимузин с копытным неоном, рогами на капоте, живым пламенем по бортам
// и плазменной башней на крыше (vehicles.json › cannon.kind=plasma; ось и длина ствола — cannon.mount_m / barrel_m, башню поворачивает tank.js)
function drawHellLimoCar(c,w,h){
  neonGlow(c,w,h);
  drawLuxCar(c,w,h,{chrome:'#7a1d16',badge:'#ff5a1c',blackout:true,roof:c.col});
  if(c.dead)return;
  const fx=w/2,hoodE=fx-16,roofE=-w/2+13,tm=time;
  // раскалённые щели в капоте и решётка-пасть
  ctx.fillStyle='#ff5a1c';for(const s of[-1,1])ctx.fillRect(hoodE+2,s*2.2-.3,fx-hoodE-7,.6);
  ctx.fillStyle=c.col2;ctx.fillRect(fx-2.6,-4,2.6,8);ctx.fillStyle='#ffb02e';for(let y=-3.2;y<3.2;y+=1.6)ctx.fillRect(fx-2.2,y,1.8,.7);
  // рога: два загнутых шипа по краям капота
  ctx.fillStyle='#1b0d0b';for(const s of[-1,1]){ctx.beginPath();ctx.moveTo(hoodE+1,s*6.4);ctx.quadraticCurveTo(hoodE+7,s*8.8,fx-4,s*(h/2-1.2));ctx.lineTo(fx-6,s*(h/2-3.2));ctx.quadraticCurveTo(hoodE+7,s*6.4,hoodE+1,s*5.2);ctx.fill();}
  // пламя вдоль бортов: языки бегут к корме
  for(const s of[-1,1])for(let i=0;i<9;i++){
    const x=fx-14-i*4.4,ph=tm*9+i*1.7+(s>0?2:0),l=2.4+Math.sin(ph)*1.1+(i%2)*.8;
    ctx.fillStyle='rgba(255,90,28,.9)';ctx.beginPath();ctx.moveTo(x,s*(h/2-.2));ctx.lineTo(x-1.6,s*(h/2-l*.5));ctx.lineTo(x-3.6,s*(h/2+.4-l));ctx.lineTo(x-3,s*(h/2-.2));ctx.fill();
    ctx.fillStyle='rgba(255,210,90,.95)';ctx.beginPath();ctx.moveTo(x-.4,s*(h/2-.2));ctx.lineTo(x-1.8,s*(h/2-l*.28));ctx.lineTo(x-2.6,s*(h/2-.2));ctx.fill();}
  // череп на багажнике и красные фонари-«глаза»
  ctx.fillStyle='#e9dcc4';ctx.beginPath();ctx.arc(-w/2+4.2,0,2,0,7);ctx.fill();ctx.fillRect(-w/2+3.2,1.2,2,1.6);
  ctx.fillStyle='#ff2a14';ctx.fillRect(-w/2+3.4,-1.2,.9,.9);ctx.fillRect(-w/2+3.4,.4,.9,.9);
  hellTurret(c);
}
// плазменная башня на крыше: кольцо погона, вращающийся кожух с синими катушками, ствол-эмиттер; перед выстрелом разгорается, после — отдача и вспышка
function hellTurret(c){
  const K=.7,C=c.spec.cannon,mx=C.mount,bl=C.barrel/K,rc=(c.recoil||0)**2*3,ch=C?1-Math.min(1,(c.reload||0)/C.reload):0,p=.5+Math.sin(time*6)*.5;
  ctx.save();ctx.translate(mx,0);ctx.scale(K,K);   // башня уменьшена: K — общий масштаб, дульный срез остаётся на barrel_m
  ctx.fillStyle='rgba(0,0,0,.3)';ctx.beginPath();ctx.arc(1.5,1.5,7.6,0,7);ctx.fill();
  ctx.fillStyle='#17090a';ctx.beginPath();ctx.arc(0,0,7,0,7);ctx.fill();ctx.strokeStyle='#7a1d16';ctx.lineWidth=1;ctx.stroke();   // погон
  ctx.rotate(c.tur||0);
  ctx.fillStyle='#241012';ctx.fillRect(4-rc,-1.9,bl-4,3.8);                                                                   // ствол
  for(let x=8;x<bl-3;x+=4){ctx.fillStyle='rgba(60,170,255,'+(.45+.4*p*ch)+')';ctx.fillRect(x-rc,-2.4,1.5,4.8);}                  // катушки
  ctx.fillStyle='#3a1618';ctx.fillRect(bl-4-rc,-2.6,4,5.2);                                                                    // дульный срез
  ctx.fillStyle='rgba(120,210,255,'+(.35+.55*ch)+')';ctx.beginPath();ctx.arc(bl+.5-rc,0,2.1+ch*.9,0,7);ctx.fill();            // эмиттер заряжается
  ctx.fillStyle='#2a1214';ctx.beginPath();ctx.moveTo(5,-4.6);ctx.lineTo(1,-6.4);ctx.lineTo(-5,-5.4);ctx.lineTo(-6.6,0);ctx.lineTo(-5,5.4);ctx.lineTo(1,6.4);ctx.lineTo(5,4.6);ctx.closePath();ctx.fill();   // кожух
  ctx.fillStyle='#4a1d1d';ctx.beginPath();ctx.moveTo(4,-3.4);ctx.lineTo(.5,-5);ctx.lineTo(-4,-4.2);ctx.lineTo(-4,-1.5);ctx.closePath();ctx.fill();   // блик
  ctx.fillStyle='rgba(90,190,255,'+(.5+.4*p)+')';ctx.beginPath();ctx.arc(-1.5,0,2.2,0,7);ctx.fill();ctx.fillStyle='#d8f2ff';ctx.beginPath();ctx.arc(-1.5,0,.9,0,7);ctx.fill();   // ядро
  if((c.recoil||0)>.8){const g=ctx.createRadialGradient(bl+3,0,0,bl+3,0,9);g.addColorStop(0,'rgba(220,245,255,.95)');g.addColorStop(1,'rgba(40,140,255,0)');ctx.fillStyle=g;ctx.beginPath();ctx.arc(bl+3,0,9,0,7);ctx.fill();}   // вспышка
  ctx.restore();
}
// такси люкс — награда за пассажиров: жёлтый лимузин (крыша тоже кузовным цветом) с золотым хромом, шашечки по бортам
// в два ряда, как у обычного такси, золотые молдинги, световой короб с короной на крыше (тусклый, когда занято), неон под днищем
function drawTaxiLuxCar(c,w,h){
  neonGlow(c,w,h);
  const gold='#e3c56f';
  drawLuxCar(c,w,h,{chrome:gold,badge:'#ffe7a0',roof:c.col});
  if(c.dead)return;
  const fx=w/2,hoodE=fx-16,wsE=hoodE-5,roofE=-w/2+13,rwE=roofE-4;
  const n=Math.floor((hoodE-rwE-2)/2.6),x0=rwE+1+(hoodE-rwE-2-n*2.6)/2;
  for(let i=0;i<n;i++)for(const[y,k]of[[-h/2+.1,0],[-h/2+1.3,1],[h/2-1.3,0],[h/2-2.5,1]]){ctx.fillStyle=(i+k)%2?c.col2:'#fff';ctx.fillRect(x0+i*2.6,y,2.6,1.2);}   // шашечки
  ctx.fillStyle=gold;ctx.fillRect(x0,-h/2+2.5,n*2.6,.5);ctx.fillRect(x0,h/2-3,n*2.6,.5);                      // золотая кромка над шашечками
  ctx.fillRect(-w/2+3,-h/2+.4,x0+w/2-4,.6);ctx.fillRect(-w/2+3,h/2-1,x0+w/2-4,.6);                           // золотые молдинги на корме
  ctx.fillRect(x0+n*2.6+1,-h/2+.4,fx-x0-n*2.6-4,.6);ctx.fillRect(x0+n*2.6+1,h/2-1,fx-x0-n*2.6-4,.6);         // и на передних крыльях
  ctx.strokeStyle=gold;ctx.lineWidth=.5;ctx.beginPath();ctx.moveTo(hoodE,-4.5);ctx.lineTo(fx-3,-2.6);ctx.moveTo(hoodE,4.5);ctx.lineTo(fx-3,2.6);ctx.stroke();   // золотые грани капота
  // световой короб в золотой рамке, на нём корона
  const sx=roofE+(wsE-roofE)*.76,lit=!c.busy;
  ctx.fillStyle=gold;rr(sx-3.6,-6.4,7.2,12.8,1.4);ctx.fill();
  ctx.fillStyle='#1a1a1d';rr(sx-3,-5.8,6,11.6,1.1);ctx.fill();
  ctx.fillStyle=lit?'#fff3a0':'#6b5d20';ctx.fillRect(sx-2.4,-5.2,4.8,10.4);
  // корона зубцами вперёд по ходу
  ctx.fillStyle=lit?'#d4a017':'#3d3414';ctx.beginPath();
  ctx.moveTo(sx-1.8,-3.4);ctx.lineTo(sx+2,-3.6);ctx.lineTo(sx+.6,-1.7);ctx.lineTo(sx+2.2,0);ctx.lineTo(sx+.6,1.7);ctx.lineTo(sx+2,3.6);ctx.lineTo(sx-1.8,3.4);ctx.fill();
  ctx.fillStyle=lit?'#fff8d0':'#5a4e22';ctx.fillRect(sx-1.6,-3.2,.7,6.4);                                     // обод короны
  ctx.fillStyle=lit?'#e8322b':'#4a1a14';for(const y of[-3.6,0,3.6]){ctx.beginPath();ctx.arc(sx+(y?2:2.2),y,.45,0,7);ctx.fill();}   // камни на зубцах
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
// ---------- ОТКРЫТЫЙ ВЕРХ: люди видны в салоне ----------
const PLAYER_LOOK={shirt:'#f4f4f4',skin:'#c68642',hair:'#1a1a1a'};   // как у drawPed(...,true)
// сидящий человек в масштабе пешехода (PED_S): плечи, руки вперёд (у водителя — на руле), голова с причёской
function drawRider(x,y,o,wheel){
  ctx.save();ctx.translate(x,y);ctx.scale(PED_S,PED_S);
  ctx.fillStyle='rgba(0,0,0,.28)';ctx.beginPath();ctx.ellipse(1.2,1.2,4.6,7.6,0,0,7);ctx.fill();
  ctx.fillStyle=shade(o.shirt,-.12);ctx.beginPath();ctx.ellipse(3.6,-4.4,3.2,1.9,0,0,7);ctx.ellipse(3.6,4.4,3.2,1.9,0,0,7);ctx.fill();   // предплечья
  ctx.fillStyle=o.shirt;ctx.beginPath();ctx.ellipse(0,0,4.2,7.4,0,0,7);ctx.fill();
  ctx.fillStyle=o.skin;ctx.beginPath();ctx.arc(wheel?7.4:6.4,-3.8,1.7,0,7);ctx.arc(wheel?7.4:6.4,3.8,1.7,0,7);ctx.fill();               // кисти
  ctx.beginPath();ctx.arc(1,0,4.3,0,7);ctx.fill();
  ctx.fillStyle=o.hair;ctx.beginPath();ctx.arc(-.5,0,4.4,PI*.5,PI*1.5);ctx.fill();
  if(o.fedora)drawFedora(o.fedora);
  ctx.restore();
}
// купе — всегда крытое и одноцветное, как седан и универсал (drawSedanCar с o.coupe): длинный капот с «куполом» и полукруглые фары — сразу видно, что не седан.
// Кабриолеты — рестомод и масл-кар (vehicles.json › convertible, c.open); салон рисует openCabin
function drawCoupeCar(c,w,h){drawSedanCar(c,w,h,{coupe:true});}
// полукруглые фары в тёмном ободке: плоской стороной к бамперу, дугой назад; фонари — узкие полоски
function coupeLights(w,h){
  const fx=w/2-.6,r=2.3;
  for(const s of[-1,1]){const y=s*(h/2-3.5);
    ctx.fillStyle='#23262c';ctx.beginPath();ctx.arc(fx,y,r+.7,PI/2,PI*1.5);ctx.fill();
    ctx.fillStyle='#fff6c2';ctx.beginPath();ctx.arc(fx,y,r,PI/2,PI*1.5);ctx.fill();
    ctx.fillStyle='#ffffff';ctx.beginPath();ctx.arc(fx-1.1,y,.7,0,7);ctx.fill();
    ctx.fillStyle='#a01818';ctx.fillRect(-w/2,s>0?h/2-7:-h/2+2,1.6,5);ctx.fillStyle='#d8282e';ctx.fillRect(-w/2,s>0?h/2-3.4:-h/2+2,1.6,1.4);}
}
// открытый салон в проёме от заднего стекла (rwE) до лобового (wsE): пол и обивка вторичным цветом, передние кресла, задний диван,
// торпедо с рулём слева, лобовое стекло в рамке, сложенный тент сразу за диваном. У двухместной вместо дивана — крышка за спинками. Силуэт тот же, что у стёкол крытой машины
function openCabin(c,w,h,hoodE,wsE,rwE){
  const ic=c.col2,sy=h*.24,fs=wsE-4.2,rs=rwE+4;   // fs, rs — середины передних кресел и заднего дивана (по ним же садятся люди)
  const two=c.spec.seats<=2,back=two?fs-4:rwE;     // back — задний край салона
  if(two){ctx.fillStyle=c.col;rr(rwE-.5,-h/2+2.4,back-rwE+1,h-4.8,2);ctx.fill();}   // крышка там, где у четырёхместной диван
  ctx.fillStyle=shade(ic,-.55);rr(back,-h/2+2.4,wsE-back+.6,h-4.8,two?1.5:2.5);ctx.fill();                                       // пол и обивка дверей
  ctx.fillStyle=shade(ic,-.3);ctx.fillRect(two?back+1:rs+2,-.9,wsE-(two?back+2:rs+3),1.8);                                                    // тоннель
  ctx.fillStyle=shade(ic,-.08);for(const y of[-sy,sy])rr(fs-2.4,y-3.2,5.2,6.4,1.6),ctx.fill();                       // передние подушки
  ctx.fillStyle=ic;for(const y of[-sy,sy])rr(fs-3.6,y-3.4,2,6.8,1),ctx.fill();                                        // передние спинки
  if(!two){ctx.fillStyle=shade(ic,-.08);rr(rs-1.6,-h/2+3,4.6,h-6,1.6);ctx.fill();                                     // задний диван
    ctx.fillStyle=ic;rr(rwE+.5,-h/2+3,2,h-6,1);ctx.fill();}
  ctx.fillStyle='#1d1f24';ctx.fillRect(wsE-1.6,-h/2+2.4,1.8,h-4.8);                                                   // торпедо
  ctx.strokeStyle='#121316';ctx.lineWidth=.9;ctx.beginPath();ctx.ellipse(wsE-2.3,-sy*c.spec.wheelS,.8,2.2,0,0,7);ctx.stroke();   // руль на стороне водителя
  ctx.fillStyle='#1c2833';rr(wsE,-h/2+2.4,hoodE-wsE,h-4.8,1.5);ctx.fill();glassGlint(wsE,hoodE,h);                     // лобовое
  ctx.fillStyle='#2a2e34';ctx.fillRect(wsE,-h/2+2.4,.6,h-4.8);                                                        // верхняя кромка рамки
  ctx.fillStyle='#24262b';rr(back-4,-h/2+2.6,3.8,h-5.2,1.8);ctx.fill();                                               // сложенный тент
  ctx.fillStyle='#34373e';for(let x=back-3.3;x<back-.6;x+=1.3)ctx.fillRect(x,-h/2+3,.5,h-6);
}
// люди в открытой машине: водитель спереди со стороны руля, на месте 1 — рядом, 2 и 3 — сзади (c.people, occupants.js);
// высунувшегося из окна стрелка (c.gm) рисует drawGunner, а не сиденье
function openRiders(c,fs,rs){
  c.seatX=[fs,rs];                                   // где кресла по длине — туда же забираются садящиеся (boarding.js)
  const sy=c.spec.h*.24,ws=c.spec.wheelS,L=c.people||[],back=[[rs,-sy],[rs,sy]],
    at=i=>c.pass&&c.plSeat===i?PLAYER_LOOK:c.gm&&c.lean>0&&L[i]===c.gm||boardShown(c,L[i])?null:L[i];
  const d=c.driver==='player'?PLAYER_LOOK:c.driver==='ai'&&!boardShown(c,L[0])?L[0]:null;
  for(let i=2;i<4;i++)if(at(i))drawRider(...back[i-2],at(i),false);
  if(at(1))drawRider(fs,sy*ws,at(1),false);
  if(d)drawRider(fs,-sy*ws,d,true);
}
// наклейка: эмодзи с белой вырубкой по контуру (как вырезанный стикер); печётся один раз, потом только drawImage
function stickerSprite(ch){const e=emojiSprite(ch),c=document.createElement('canvas');c.width=c.height=72;const g=c.getContext('2d');
  for(let i=0;i<16;i++)g.drawImage(e,4+Math.cos(i*PI/8)*3.6,4+Math.sin(i*PI/8)*3.6);
  g.globalCompositeOperation='source-in';g.fillStyle='#fbfaf3';g.fillRect(0,0,72,72);
  g.globalCompositeOperation='source-over';g.drawImage(e,4,4);return c;}
// наклейки рестомода: id вариации (vehicles.json › restomod › variants) → эмодзи
const RESTOMOD_STICKERS=Object.fromEntries(Object.entries({heart:'\u{1F498}',rose:'\u{1F339}',alien:'\u{1F47D}',duck:'\u{1F986}',frog:'\u{1F438}',flame:'\u{1F525}',
  clover:'\u{1F340}',cat:'\u{1F431}',melon:'\u{1F349}',bolt:'⚡',unicorn:'\u{1F984}',poop:'\u{1F4A9}'}).map(([k,ch])=>[k,stickerSprite(ch)]));
// рестомод: классика 60-х на современной технике. Ретро — длинный капот, хромовые бамперы-трубки с клыками, круглые фары в хромовых ободках,
// решётка в хромовой рамке, крыша вторичным цветом (двухцветный кузов), хромовые зеркала-«грибки» и окантовка окон.
// Современное — широкие колёса из-под арок, тонировка, светодиодные кольца в фарах, сплошная светодиодная полоса фонарей.
// На капоте — наклейка-эмодзи по c.variant, чуть набекрень (угол свой у каждой машины: c.stTilt)
function drawRestomodCar(c,w,h){
  wheelsOut([w/2-9.5,-w/2+9],h,7.5);
  if(c.dead){deadShell(w,h,6);return;}
  const col=c.col,lite=lum(col)>.55,rc=c.col2,rl=lum(rc)>.55,chrome='#d5d9de',fx=w/2,bx=-w/2;
  const hoodE=fx-w*.38,wsE=hoodE-4,roofE=wsE-w*.23,rwE=roofE-3.5;   // перед → лобовое → крыша → заднее стекло → короткий багажник
  ctx.fillStyle=col;rr(bx+.8,-h/2,w-1.6,h,6);ctx.fill();
  ctx.fillStyle=shade(col,lite?-.2:-.3);ctx.fillRect(bx+5,-h/2,w-10,1.3);ctx.fillRect(bx+5,h/2-1.3,w-10,1.3);             // пороги
  ctx.fillStyle=shade(col,.13);for(const y of[-h/2+1.3,h/2-2.6]){ctx.fillRect(fx-14,y,8.5,1.3);ctx.fillRect(bx+4.5,y,8.5,1.3);}   // выпуклые крылья
  ctx.fillStyle=shade(col,.07);ctx.fillRect(hoodE+1,-h/2+2.8,fx-hoodE-4,h-5.6);                                       // капот
  ctx.strokeStyle=shade(col,lite?-.2:.22);ctx.lineWidth=.6;ctx.beginPath();                                            // рёбра по краям капота
  for(const s of[-1,1]){ctx.moveTo(hoodE+1.5,s*(h/2-4.2));ctx.lineTo(fx-4,s*(h/2-5.4));}ctx.stroke();
  // решётка в хромовой рамке между фарами, с вертикальными ламелями
  ctx.fillStyle=chrome;rr(fx-3.4,-h/2+5.2,2.6,h-10.4,.8);ctx.fill();
  ctx.fillStyle='#202329';ctx.fillRect(fx-3,-h/2+5.8,1.8,h-11.6);ctx.fillStyle='#8d939b';for(let y=-h/2+6.4;y<h/2-6;y+=1.3)ctx.fillRect(fx-3,y,1.8,.45);
  // круглые фары: хромовый ободок, стекло, светодиодное кольцо
  for(const s of[-1,1]){const y=s*(h/2-3.2),x=fx-2.6;
    ctx.fillStyle=chrome;ctx.beginPath();ctx.arc(x,y,2.5,0,7);ctx.fill();
    ctx.fillStyle='#fff6c2';ctx.beginPath();ctx.arc(x,y,1.9,0,7);ctx.fill();
    ctx.strokeStyle='#a9dcff';ctx.lineWidth=.45;ctx.beginPath();ctx.arc(x,y,1.25,0,7);ctx.stroke();}
  // хромовые бамперы-трубки с клыками
  ctx.fillStyle=chrome;rr(fx-1,-h/2+1.4,1.6,h-2.8,.8);ctx.fill();rr(bx-.6,-h/2+1.4,1.6,h-2.8,.8);ctx.fill();
  for(const s of[-1,1]){ctx.fillRect(fx-2,s*4.2-.5,1.4,1);ctx.fillRect(bx+.6,s*4.2-.5,1.4,1);}
  ctx.fillStyle='rgba(255,255,255,.55)';ctx.fillRect(fx-.6,-h/2+2.4,.5,h-4.8);ctx.fillRect(bx-.2,-h/2+2.4,.5,h-4.8);
  // багажник; тонированное остекление одним блоком в хромовой окантовке
  ctx.fillStyle=shade(col,.04);ctx.fillRect(bx+2.5,-h/2+3,rwE-bx-3,h-6);
  if(c.open)openCabin(c,w,h,hoodE,wsE,rwE);   // кабриолет: салон вторичным цветом, люди, сложенный тент
  else{ctx.fillStyle='#10151c';rr(rwE,-h/2+2.3,hoodE-rwE,h-4.6,2.8);ctx.fill();glassGlint(wsE,hoodE,h);
  ctx.fillStyle=chrome;ctx.fillRect(rwE+1.5,-h/2+1.8,hoodE-rwE-3,.45);ctx.fillRect(rwE+1.5,h/2-2.25,hoodE-rwE-3,.45);
  // крыша вторичным цветом с бликом; задний край длинной двери
  ctx.fillStyle=rc;rr(roofE,-h/2+3.2,wsE-roofE,h-6.4,2.4);ctx.fill();
  ctx.fillStyle=shade(rc,rl?-.1:.18);ctx.fillRect(roofE+1.8,-h/2+4.2,(wsE-roofE)*.6,.8);}
  ctx.fillStyle=shade(col,lite?-.3:-.4);ctx.fillRect(roofE-1.2,-h/2+1.4,.6,.9);ctx.fillRect(roofE-1.2,h/2-2.3,.6,.9);
  sideMirrors(hoodE-1.6,h,chrome,1.2);
  // фонари — сплошная светодиодная полоса над задним бампером, по краям ярче
  ctx.fillStyle='#6d0f12';ctx.fillRect(bx+1.1,-h/2+2.6,1,h-5.2);
  ctx.fillStyle='#ff3b3b';ctx.fillRect(bx+1.1,-h/2+2.4,1.1,3.4);ctx.fillRect(bx+1.1,h/2-5.8,1.1,3.4);
  // наклейка на капоте: макушкой вперёд, набекрень
  const st=RESTOMOD_STICKERS[c.variant];
  if(st){if(c.stTilt===undefined)c.stTilt=(FR()-.5)*.7;
    ctx.save();ctx.translate((hoodE+fx-3.4)/2+.2,0);ctx.rotate(PI/2+c.stTilt);ctx.drawImage(st,-5.8,-5.8,11.6,11.6);ctx.restore();}
  if(c.open)openRiders(c,wsE-4.2,rwE+4);
}
// ---------- КОЛЛЕКЦИОННЫЕ МАШИНЫ (в трафике не появляются) ----------
const CHROME='#d5d9de',CHROME_DK='#8d939b';

// кузов своей формы: pts — левый борт от кормы к носу [x, полуширина, радиус скругления], правый борт зеркальный
function shellPath(pts){
  const all=[...pts.map(([x,y,r])=>[x,-y,r]),...pts.slice().reverse().map(([x,y,r])=>[x,y,r])],n=all.length;
  ctx.beginPath();ctx.moveTo((all[n-1][0]+all[0][0])/2,(all[n-1][1]+all[0][1])/2);
  for(let i=0;i<n;i++){const p=all[i],q=all[(i+1)%n];ctx.arcTo(p[0],p[1],q[0],q[1],p[2]||0);}
  ctx.closePath();
}
// остекление «трапецией»: x0 — задний край, x1 — передний, a0 / a1 — полуширины на этих краях
function trap(x0,x1,a0,a1,r=1.5){shellPath([[x0,a0,r],[x1,a1,r]]);}
// круглая фара в хромовом ободке
function roundLamp(x,y,r){
  ctx.fillStyle=CHROME;ctx.beginPath();ctx.arc(x,y,r+.6,0,7);ctx.fill();
  ctx.fillStyle='#fff6c2';ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fill();
  ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(x+r*.25,y-r*.25,r*.35,0,7);ctx.fill();
}

// ---------- BISON: масл-кар 60-х (фастбэк / кабриолет) ----------
// «акулий» нос с утопленной решёткой, круглые фары, широкие бёдра над задней осью, воздухозаборник на капоте,
// воздухозаборник вторичным цветом, жалюзи фастбэка, фонари из трёх вертикальных долек с каждой стороны
function drawBisonCar(c,w,h){
  const fx=w/2,bx=-w/2,H=h/2;
  wheelsOut([fx-9,bx+9.5],h,8);
  if(c.dead){deadShell(w,h,4);return;}
  const col=c.col,lite=lum(col)>.55,ac=c.col2,al=lum(ac)>.55;
  const hoodE=fx-19,wsE=hoodE-4,roofE=wsE-7.5,rwE=c.open?roofE-3:bx+8.5;
  ctx.fillStyle=col;shellPath([[bx,H-1.2,2],[bx+5,H,3],[bx+14,H,4],[bx+20,H-1.3,5],[fx-13,H-1.1,5],[fx-8,H-.2,4],[fx,H-1,2.5]]);ctx.fill();
  ctx.fillStyle=shade(col,.15);for(const y of[-H+1.2,H-2.6]){ctx.fillRect(fx-13,y,9,1.4);ctx.fillRect(bx+4,y,10,1.4);}          // выпуклые крылья
  // «пасть»: тёмная решётка, утопленная между фарами, хромовая окантовка и значок
  ctx.fillStyle=CHROME;rr(fx-3,-H+5,3,h-10,1);ctx.fill();
  ctx.fillStyle='#14161a';ctx.fillRect(fx-2.5,-H+5.6,2,h-11.2);
  ctx.fillStyle=CHROME_DK;ctx.fillRect(fx-1.8,-H+6,.4,h-12);ctx.fillStyle=CHROME;ctx.fillRect(fx-2.5,-.5,2,1);
  for(const s of[-1,1])roundLamp(fx-2,s*(H-3),1.7);
  ctx.fillStyle=CHROME;ctx.fillRect(fx-.3,-H+2,1,h-4);                                                                          // бампер
  // рёбра капота и крышки багажника
  ctx.fillStyle=shade(col,lite?-.2:.2);for(const y of[-5.2,4.7]){ctx.fillRect(hoodE+1,y,fx-hoodE-5,.5);ctx.fillRect(bx+2.5,y,rwE-bx-3,.5);}
  // воздухозаборник на капоте
  ctx.fillStyle='rgba(0,0,0,.3)';rr(hoodE+3,-2.6,7.5,6,1.2);ctx.fill();
  ctx.fillStyle=ac;rr(hoodE+2.5,-3,7.5,6,1.2);ctx.fill();
  ctx.fillStyle='#101116';ctx.fillRect(hoodE+8.6,-2.2,1.2,4.4);
  ctx.fillStyle=shade(ac,al?-.2:.25);ctx.fillRect(hoodE+3.5,-3,4,.5);ctx.fillRect(hoodE+3.5,2.5,4,.5);
  if(c.open){openCabin(c,w,h,hoodE,wsE,rwE);}
  else{
    ctx.fillStyle='#14181f';trap(rwE,hoodE,H-4.4,H-2.4,2.5);ctx.fill();glassGlint(wsE,hoodE,h);
    ctx.fillStyle=shade(col,.08);rr(roofE,-H+3.6,wsE-roofE,h-7.2,2);ctx.fill();
    ctx.fillStyle=shade(col,lite?-.1:.2);ctx.fillRect(roofE+1.5,-H+4.8,(wsE-roofE)*.6,.8);
    // фастбэк: покатая спинка с поперечными жалюзи
    ctx.fillStyle=shade(col,lite?-.12:-.18);trap(rwE,roofE,H-4.6,H-3.8,1);ctx.fill();
    ctx.fillStyle='#14181f';for(let x=rwE+1.2;x<roofE-1;x+=2)ctx.fillRect(x,-H+5.4,1,h-10.8);
    ctx.fillStyle=shade(col,lite?-.2:.18);for(let x=rwE+2.2;x<roofE-.5;x+=2)ctx.fillRect(x,-H+5.4,.45,h-10.8);
  }
  sideMirrors(hoodE-1.6,h-2.2,CHROME,1.1);
  ctx.fillStyle=CHROME;ctx.beginPath();ctx.arc(bx+11,-H+2,.9,0,7);ctx.fill();                                                   // крышка бака
  // корма: чёрная панель и по три дольки фонарей — фирменный след
  ctx.fillStyle='#141416';ctx.fillRect(bx,-H+2,2,h-4);
  ctx.fillStyle='#e0262b';for(const s of[-1,1])for(let i=0;i<3;i++){const y=s*(H-3-i*2.1);ctx.fillRect(bx,y-.75,1.8,1.5);}
  ctx.fillStyle=CHROME;ctx.fillRect(bx-1,-H+2.4,1,h-4.8);
  if(c.open)openRiders(c,wsE-4.2,rwE+4);
}

// ---------- JEFFERSON: «сухопутная яхта» 70-х ----------
// зигзагом и нос, и корма: боковые понтоны выступают дальше всего, между ними утоплены прямоугольные фары, а середина —
// острый киль капота с V-образной решёткой; виниловая крыша вторичным цветом, «горб» запаски, белобокие шины
// ломаная по правой половине кузова и её зеркало: pts — [x, y] от борта к середине (y=0)
function mirrorLine(pts){ctx.beginPath();[...pts,...pts.slice(0,-1).reverse().map(([x,y])=>[x,-y])].forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));}
function drawJeffersonCar(c,w,h){
  const fx=w/2,bx=-w/2,H=h/2,P=H-2.8;                                   // P — внутренний край понтона
  wheelsOut([fx-11,bx+13],h,8);
  ctx.fillStyle='#e8e4da';for(const x of[fx-11,bx+13]){ctx.fillRect(x-2.5,-H-1,5,.7);ctx.fillRect(x-2.5,H+.3,5,.7);}           // белые боковины шин
  if(c.dead){deadShell(w,h,3);return;}
  const col=c.col,lite=lum(col)>.55,vin=c.col2,vl=lum(vin)>.55;
  const hi=shade(col,lite?-.06:.2),mid=shade(col,lite?-.12:.08),lo=shade(col,lite?-.24:-.28);
  const hoodE=fx-21,wsE=hoodE-4,roofE=wsE-12,rwE=roofE-3;
  const nose=[[fx,H],[fx,P],[fx-3.6,P-.4],[fx-3.2,4.2],[fx+.8,0]],tail=[[bx,H],[bx,P],[bx+3.4,P-.4],[bx+3,5],[bx+.8,0]];
  // бамперы повторяют зигзаг кузова, чуть выступая за него
  ctx.strokeStyle=CHROME;ctx.lineWidth=1.5;ctx.lineJoin='miter';
  mirrorLine(nose.map(([x,y])=>[x+.7,y]));ctx.stroke();mirrorLine(tail.map(([x,y])=>[x-.7,y]));ctx.stroke();
  ctx.fillStyle=col;ctx.beginPath();
  [...tail.slice().reverse(),...nose,...nose.slice(0,-1).reverse().map(([x,y])=>[x,-y]),...tail.slice(0,-1).map(([x,y])=>[x,-y])].forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
  ctx.closePath();ctx.fill();
  // понтоны во всю длину: светлый гребень и тёмная ложбина вдоль него
  for(const s of[-1,1]){
    ctx.fillStyle=hi;ctx.fillRect(bx,s>0?P+.3:-H+.3,w,2.2);
    ctx.fillStyle=lo;ctx.fillRect(bx+3.4,s*(P-.5)-.5,rwE-bx-3.4,1);ctx.fillRect(hoodE,s*(P-.5)-.5,fx-hoodE-3.6,1);}
  // капот: острый треугольный киль — две грани, светлая и теневая, сходятся в клюв
  for(const s of[-1,1]){ctx.fillStyle=s<0?hi:mid;ctx.beginPath();ctx.moveTo(hoodE,0);ctx.lineTo(hoodE,s*6);ctx.lineTo(fx-3.4,s*3.4);ctx.lineTo(fx+.4,0);ctx.fill();}
  ctx.strokeStyle=lo;ctx.lineWidth=.5;mirrorLine([[hoodE,6],[fx-3.4,3.4],[fx+.4,0]]);ctx.stroke();
  // решётка клином под клювом
  ctx.fillStyle='#23262c';ctx.beginPath();ctx.moveTo(fx-3,-3.9);ctx.lineTo(fx+.6,0);ctx.lineTo(fx-3,3.9);ctx.lineTo(fx-2,0);ctx.fill();
  ctx.strokeStyle=CHROME;ctx.lineWidth=.55;mirrorLine([[fx-3,3.9],[fx+.7,0]]);ctx.stroke();
  ctx.strokeStyle=CHROME_DK;ctx.lineWidth=.35;ctx.beginPath();for(const y of[-2.6,-1.3,0,1.3,2.6]){const x=fx+.6-Math.abs(y)*.92;ctx.moveTo(x-1.4,y);ctx.lineTo(x,y);}ctx.stroke();
  // эмблема на клюве
  ctx.fillStyle=CHROME;ctx.beginPath();ctx.moveTo(fx-2.2,0);ctx.lineTo(fx-3.6,-.9);ctx.lineTo(fx-5,0);ctx.lineTo(fx-3.6,.9);ctx.fill();
  // по две прямоугольные фары в нише, на концах понтонов — габариты в хроме
  for(const s of[-1,1]){
    for(let i=0;i<2;i++){const y=s*(5.1+i*1.9);ctx.fillStyle=CHROME;ctx.fillRect(fx-3.9,y-.95,2.7,1.9);ctx.fillStyle='#fff6c2';ctx.fillRect(fx-3.1,y-.65,1.7,1.3);}
    const y=s>0?P+.3:-H+.3;ctx.fillStyle=CHROME;ctx.fillRect(fx-2.4,y,2.4,2.2);ctx.fillStyle='#ffe9b0';ctx.fillRect(fx-1.5,y+.4,1.3,1.4);}
  // хром по всей длине борта
  ctx.fillStyle=CHROME;ctx.fillRect(bx+1,-H+1.1,w-3,.55);ctx.fillRect(bx+1,H-1.65,w-3,.55);
  if(c.open){openCabin(c,w,h,hoodE,wsE,rwE);}
  else{
    ctx.fillStyle='#10151c';rr(rwE,-H+2.3,hoodE-rwE,h-4.6,2);ctx.fill();glassGlint(wsE,hoodE,h);
    ctx.fillStyle=vin;rr(rwE+1.5,-H+3,wsE-rwE-1.5,h-6,1.5);ctx.fill();                                                          // виниловая крыша до самого заднего стекла
    ctx.fillStyle=shade(vin,vl?-.1:.14);for(let x=rwE+3;x<wsE-1;x+=1.8)for(let y=-H+4,k=0;y<H-4;y+=1.6,k++)ctx.fillRect(x+(k%2)*.9,y,.4,.4);   // зерно винила
    ctx.fillStyle=CHROME;ctx.fillRect(roofE+4,-H+3,.8,h-6);                                                                      // хромовый обруч
    ctx.fillStyle='#10151c';rr(rwE+1.6,-4,2.4,8,1);ctx.fill();                                                                   // маленькое «оперное» заднее стекло
  }
  sideMirrors(hoodE-1.6,h-.6,col,1.4);
  // «континентальная» запаска на крышке багажника
  const sx=bx+(rwE-bx)*.52;
  ctx.fillStyle='rgba(0,0,0,.28)';ctx.beginPath();ctx.arc(sx+.5,.7,4.6,0,7);ctx.fill();
  ctx.fillStyle=mid;ctx.beginPath();ctx.arc(sx,0,4.6,0,7);ctx.fill();
  ctx.strokeStyle=CHROME;ctx.lineWidth=.7;ctx.beginPath();ctx.arc(sx,0,3.4,0,7);ctx.stroke();ctx.fillStyle=CHROME;ctx.beginPath();ctx.arc(sx,0,.9,0,7);ctx.fill();
  // вертикальные фонари на концах понтонов и ребро по середине кормы
  for(const s of[-1,1]){const y=s>0?P+.2:-H+.2;ctx.fillStyle=CHROME;ctx.fillRect(bx,y,3,2.4);ctx.fillStyle='#e0262b';ctx.fillRect(bx,y+.4,2.2,1.6);}
  ctx.fillStyle=hi;ctx.fillRect(bx+1.2,-.35,sx-4.6-bx-1.2,.7);
  if(c.open)openRiders(c,wsE-4.2,rwE+4);
}

// ---------- YAMAMOTO: японское купе 80–90-х ----------
// клин из прямых линий, выдвижные фары (поднимаются, когда есть водитель), низ, зеркала и крыло вторичным цветом («панда»),
// люк, хэтчбек с чёрным стеклом и «дворником», антикрыло на стойках, широкий глушитель — лёгкий тюнинг
function drawYamamotoCar(c,w,h){
  const fx=w/2,bx=-w/2,H=h/2;
  wheelsOut([fx-8.5,bx+8],h,7.5);
  if(c.dead){deadShell(w,h,2);return;}
  const col=c.col,lite=lum(col)>.55,two=c.col2,up=!!c.driver;
  const hoodE=fx-15,wsE=hoodE-5,roofE=wsE-9,rwE=roofE-7;
  ctx.fillStyle=col;shellPath([[bx,H-.8,1],[bx+3,H,1],[fx-11,H,1],[fx,H-3.6,1.5]]);ctx.fill();
  // «юбки» вторичным цветом вдоль бортов и расширенные арки
  ctx.fillStyle=two;ctx.fillRect(bx+2,-H,w-13,1.8);ctx.fillRect(bx+2,H-1.8,w-13,1.8);
  ctx.fillStyle=shade(col,lite?-.2:.2);for(const x of[fx-12.5,bx+4])for(const y of[-H+1.8,H-2.6])ctx.fillRect(x,y,8.5,.8);
  // плоский клиновидный капот с воздухозаборником
  ctx.fillStyle=shade(col,lite?-.07:.09);trap(hoodE+.5,fx-2,H-2.6,H-4.8,.4);ctx.fill();
  ctx.fillStyle='#14161a';ctx.fillRect(hoodE+2.4,-2.2,1.4,4.4);ctx.fillStyle=shade(col,lite?-.25:.25);ctx.fillRect(hoodE+3.8,-2.2,2.4,4.4);
  ctx.fillStyle=shade(col,lite?-.28:.28);ctx.fillRect(hoodE+1,-H+3,fx-hoodE-5,.45);ctx.fillRect(hoodE+1,H-3.45,fx-hoodE-5,.45);
  // нос: узкая щель решётки, оранжевые поворотники, губа спойлера
  ctx.fillStyle='#14161a';ctx.fillRect(fx-1.6,-4,1.2,8);
  ctx.fillStyle='#ff9c1a';for(const s of[-1,1])ctx.fillRect(fx-1.7,s*(H-4.2)-1.3,1.4,2.6);
  ctx.fillStyle='#0a0a0c';ctx.fillRect(fx-.3,-H+2.6,1,h-5.2);
  // выдвижные фары
  for(const s of[-1,1]){const y=s*(H-5);
    if(up){ctx.fillStyle='rgba(0,0,0,.4)';ctx.fillRect(fx-6,y-1.4,3.6,3.8);
      ctx.fillStyle=col;ctx.fillRect(fx-6.6,y-1.9,3.2,3.8);
      ctx.strokeStyle='#14161a';ctx.lineWidth=.45;ctx.strokeRect(fx-6.6,y-1.9,3.2,3.8);
      ctx.fillStyle='#fff6c2';ctx.fillRect(fx-3.4,y-1.6,1.3,3.2);}
    else{ctx.strokeStyle='rgba(0,0,0,.55)';ctx.lineWidth=.5;ctx.strokeRect(fx-6.6,y-1.9,3.8,3.8);}}
  // кабина: гранёное остекление, крыша с люком
  ctx.fillStyle='#14181f';trap(rwE,hoodE,H-4.2,H-2.3,.8);ctx.fill();glassGlint(wsE,hoodE,h);
  ctx.fillStyle=col;ctx.fillRect(roofE,-H+3,wsE-roofE,h-6);
  ctx.fillStyle='#0b0f15';rr(roofE+2.2,-3.6,5,7.2,.8);ctx.fill();
  ctx.fillStyle='#0a0a0c';ctx.fillRect(roofE-.4,-H+2.6,1.4,h-5.2);                                                              // чёрная стойка
  ctx.fillStyle='rgba(0,0,0,.6)';ctx.save();ctx.translate(rwE+3.4,0);ctx.rotate(.5);ctx.fillRect(-.25,-3.6,.5,7.2);ctx.restore();   // задний «дворник»
  ctx.fillStyle='rgba(255,255,255,.13)';ctx.fillRect(rwE+1,-H+5,4.5,.9);
  sideMirrors(hoodE-2,h,two,1.5);
  // корма: антикрыло на стойках, сплошная красная панель, труба
  ctx.fillStyle='rgba(0,0,0,.3)';ctx.fillRect(bx+2.6,-H+1.8,3.4,h-2.4);
  ctx.fillStyle='#0a0a0c';ctx.fillRect(bx+2,-4.6,4,1);ctx.fillRect(bx+2,3.6,4,1);
  ctx.fillStyle=two;ctx.fillRect(bx+2.2,-H+1.6,2.4,h-3.2);ctx.fillRect(bx+1.4,-H+1.6,4,.9);ctx.fillRect(bx+1.4,H-2.5,4,.9);
  ctx.fillStyle='rgba(255,255,255,.22)';ctx.fillRect(bx+2.2,-H+2.5,.6,h-5);
  ctx.fillStyle='#7a1014';ctx.fillRect(bx,-H+1.4,1.6,h-2.8);ctx.fillStyle='#ff3b30';for(const s of[-1,1])ctx.fillRect(bx,s*(H-3.8)-2.2,1.6,4.4);
  ctx.fillStyle=CHROME;ctx.beginPath();ctx.ellipse(bx-.8,H-5,1.5,1.3,0,0,7);ctx.fill();ctx.fillStyle='#101116';ctx.beginPath();ctx.arc(bx-1.3,H-5,.7,0,7);ctx.fill();
}

// ---------- MONARCH: британский аристократический седан ----------
// высокая хромовая решётка-«портик» с фигуркой, отдельные пухлые крылья с подножками, круглые фары, двухцветный кузов
// (капот и крыша вторичным цветом), маленькое заднее окно
function drawMonarchCar(c,w,h){
  const fx=w/2,bx=-w/2,H=h/2;
  wheelsOut([fx-10,bx+11],h,8);
  if(c.dead){deadShell(w,h,6);return;}
  const col=c.col,lite=lum(col)>.55,two=c.col2,tl=lum(two)>.55;
  const hoodE=fx-20,wsE=hoodE-3,roofE=wsE-17,rwE=roofE-3;
  ctx.fillStyle=col;shellPath([[bx,H-3.4,5],[bx+6,H,6],[bx+16,H,5],[bx+21,H-1.8,3],[fx-18,H-1.8,3],[fx-13,H,6],[fx-4,H,6],[fx-1,H-3,3]]);ctx.fill();
  ctx.fillStyle='#26272b';ctx.fillRect(bx+17,-H+.2,w-32,1.5);ctx.fillRect(bx+17,H-1.7,w-32,1.5);                                // подножки
  ctx.fillStyle=shade(col,.2);for(const y of[-H+1.4,H-3.2]){ctx.beginPath();ctx.ellipse(fx-8,y+.9,6,1.2,0,0,7);ctx.ellipse(bx+10,y+.9,6,1.2,0,0,7);ctx.fill();}
  // капот «гробиком» вторичным цветом с хромовым хребтом
  ctx.fillStyle=two;trap(hoodE,fx-3,H-4.6,3.8,.6);ctx.fill();
  ctx.fillStyle=shade(two,tl?-.12:.16);ctx.beginPath();ctx.moveTo(hoodE,-H+4.6);ctx.lineTo(fx-3,-3.8);ctx.lineTo(fx-3,0);ctx.lineTo(hoodE,0);ctx.fill();
  ctx.fillStyle=CHROME;ctx.fillRect(hoodE,-.3,fx-hoodE-3,.6);
  // решётка-«портик»
  ctx.fillStyle=CHROME;ctx.fillRect(fx-3.2,-4.4,3.6,8.8);ctx.fillStyle='#e9ecf0';ctx.fillRect(fx-3.2,-4.4,.9,8.8);
  ctx.fillStyle='#3a3d45';for(let y=-3.6;y<3.8;y+=1.1)ctx.fillRect(fx-2,y,2.2,.4);
  ctx.fillStyle='#fff';ctx.beginPath();ctx.moveTo(fx-1,0);ctx.lineTo(fx-3.6,-2);ctx.lineTo(fx-2.6,0);ctx.lineTo(fx-3.6,2);ctx.fill();
  for(const s of[-1,1]){roundLamp(fx-2.6,s*(H-3.4),1.9);roundLamp(fx-3.4,s*(H-6.8),.9);}
  ctx.fillStyle=CHROME;ctx.fillRect(fx+.2,-H+2.4,1,h-4.8);ctx.fillRect(bx-.8,-H+3.4,1.2,h-6.8);
  // остекление и крыша вторичным цветом
  ctx.fillStyle='#10151c';rr(rwE,-H+2.4,hoodE-rwE,h-4.8,2.4);ctx.fill();glassGlint(wsE,hoodE,h);
  ctx.fillStyle=two;rr(rwE+1,-H+3.2,wsE-rwE-1,h-6.4,3);ctx.fill();
  ctx.fillStyle=shade(two,tl?-.1:.18);ctx.fillRect(roofE+2,-H+4.4,(wsE-roofE)*.6,.8);
  ctx.fillStyle='#10151c';rr(rwE+1.6,-3,1.8,6,.8);ctx.fill();
  ctx.fillStyle=CHROME;ctx.fillRect(rwE+2,-H+1.9,hoodE-rwE-4,.45);ctx.fillRect(rwE+2,H-2.35,hoodE-rwE-4,.45);
  sideMirrors(hoodE-1.4,h,CHROME,1.2);
  // багажник «ступенькой»
  ctx.fillStyle=shade(col,lite?-.08:.08);rr(bx+3,-H+4.4,rwE-bx-4,h-8.8,2.5);ctx.fill();
  ctx.fillStyle=CHROME;ctx.fillRect(bx+4,-.4,3,.8);
  ctx.fillStyle='#c4161c';for(const s of[-1,1])ctx.fillRect(bx+.4,s*(H-5)-1.2,1.6,2.4);
}

// ---------- QUASAR: «реактивный» крейсер 50-х ----------
// высокие острые плавники за кормой, конические фонари-«сопла», бампер с двумя хромовыми «пулями», фары попарно,
// боковая стрела вторичным цветом, панорамное лобовое стекло, тонкая крыша-хардтоп, белобокие шины
function drawQuasarCar(c,w,h){
  const fx=w/2,bx=-w/2,H=h/2;
  wheelsOut([fx-11,bx+13],h,8);
  ctx.fillStyle='#e8e4da';for(const x of[fx-11,bx+13]){ctx.fillRect(x-2.5,-H-1,5,.7);ctx.fillRect(x-2.5,H+.3,5,.7);}           // белые боковины шин
  if(c.dead){deadShell(w,h,5);return;}
  const col=c.col,lite=lum(col)>.55,two=c.col2,tl=lum(two)>.55;
  const hoodE=fx-20,wsE=hoodE-4,roofE=wsE-10,rwE=c.open?roofE-2:roofE-4.5;
  ctx.fillStyle=col;shellPath([[bx+1,H,1],[bx+15,H,5],[bx+22,H-1,6],[fx-9,H-.6,6],[fx-1,H-1.4,4]]);ctx.fill();
  // боковые стрелы: широкие у кормы, сходят на нет у переднего крыла, в хромовой окантовке
  for(const s of[-1,1]){
    ctx.beginPath();ctx.moveTo(bx+2,s*(H-.7));ctx.lineTo(fx-11,s*(H-1.4));ctx.lineTo(bx+2,s*(H-3.8));ctx.closePath();
    ctx.fillStyle=two;ctx.fill();ctx.strokeStyle=CHROME;ctx.lineWidth=.55;ctx.stroke();}
  // капот: широкий гребень и две хромовые «ракеты»
  ctx.fillStyle=shade(col,lite?-.07:.09);trap(hoodE,fx-3,5,3,1);ctx.fill();
  ctx.fillStyle=CHROME;for(const s of[-1,1]){const y=s*(H-4.6);
    ctx.beginPath();ctx.moveTo(fx-3,y);ctx.lineTo(fx-6,y-.9);ctx.lineTo(fx-11,y);ctx.lineTo(fx-6,y+.9);ctx.closePath();ctx.fill();}
  // нос: решётка в ряд хромовых зубьев, фары попарно, бампер с «пулями»
  ctx.fillStyle='#23262c';ctx.fillRect(fx-2.6,-4.6,2.4,9.2);
  ctx.fillStyle=CHROME;for(let y=-4;y<4.4;y+=1.6)ctx.fillRect(fx-2.4,y-.3,2.2,.6);
  for(const s of[-1,1]){roundLamp(fx-2.2,s*(H-2.9),1.35);roundLamp(fx-2.2,s*(H-5.9),1.15);}
  ctx.fillStyle=CHROME;rr(fx-.4,-H+1.2,1.8,h-2.4,.9);ctx.fill();
  for(const s of[-1,1]){const y=s*4.4;
    ctx.beginPath();ctx.moveTo(fx+.8,y-1.7);ctx.quadraticCurveTo(fx+7.6,y,fx+.8,y+1.7);ctx.fill();
    ctx.fillStyle='#2a2c31';ctx.beginPath();ctx.arc(fx+3.5,y,.55,0,7);ctx.fill();ctx.fillStyle=CHROME;}
  if(c.open){openCabin(c,w,h,hoodE,wsE,rwE);}
  else{
    ctx.fillStyle='#14202c';rr(rwE,-H+2.4,hoodE-rwE+.5,h-4.8,5);ctx.fill();glassGlint(wsE,hoodE,h);
    ctx.fillStyle=two;rr(roofE,-H+3,wsE-roofE,h-6,3.5);ctx.fill();
    ctx.fillStyle=shade(two,tl?-.1:.22);ctx.fillRect(roofE+2,-H+4.4,(wsE-roofE)*.6,.9);
    ctx.fillStyle=CHROME;ctx.fillRect(roofE+1,-H+3,.6,h-6);
  }
  ctx.strokeStyle=CHROME;ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(hoodE-2.5,-H+2.2);ctx.quadraticCurveTo(hoodE+2,0,hoodE-2.5,H-2.2);ctx.stroke();   // рамка панорамного стекла
  sideMirrors(hoodE-2,h-.8,CHROME,1.3);
  // крышка багажника с хромовой «стрелкой»
  ctx.fillStyle=shade(col,lite?-.08:.08);trap(bx+2.5,rwE-1,4.6,5.6,1.5);ctx.fill();
  ctx.fillStyle=CHROME;ctx.beginPath();ctx.moveTo(bx+10,0);ctx.lineTo(bx+4,-1.4);ctx.lineTo(bx+5.5,0);ctx.lineTo(bx+4,1.4);ctx.closePath();ctx.fill();
  ctx.fillRect(bx-.2,-H+4,1.4,h-8);                                                                                             // задний бампер
  // плавники: лезвие растёт от задней двери и уходит остриём за корму; снаружи свет, внутри тень — так читается высота
  for(const s of[-1,1]){
    const blade=(pts,fill)=>{ctx.fillStyle=fill;ctx.beginPath();pts.forEach(([x,y],i)=>ctx[i?'lineTo':'moveTo'](x,s*y));ctx.closePath();ctx.fill();};
    blade([[bx+21,H-.8],[bx-4.5,H+.5],[bx+1,H-3.2]],'rgba(0,0,0,.32)');
    blade([[bx+21,H-.8],[bx-4.5,H+.5],[bx+1,H-1.3]],shade(col,lite?-.2:-.25));
    blade([[bx+21,H-.8],[bx-4.5,H+.5],[bx+1,H+.4]],shade(col,.2));
    ctx.strokeStyle=CHROME;ctx.lineWidth=.55;ctx.beginPath();ctx.moveTo(bx+21,s*(H-.8));ctx.lineTo(bx-4.5,s*(H+.5));ctx.stroke();
  }
  // конические фонари: хромовое «сопло» и красный конус остриём назад, верх светлее низа
  for(const s of[-1,1]){const y=s*(H-4.3);
    ctx.fillStyle=CHROME_DK;ctx.beginPath();ctx.ellipse(bx+.6,y,1.4,2.5,0,0,7);ctx.fill();
    ctx.fillStyle=CHROME;rr(bx-1.2,y-2.3,2,4.6,.6);ctx.fill();
    ctx.fillStyle='#b3121a';ctx.beginPath();ctx.moveTo(bx-1.2,y-1.9);ctx.lineTo(bx-6,y);ctx.lineTo(bx-1.2,y+1.9);ctx.closePath();ctx.fill();
    ctx.fillStyle=c.driver?'#ff6a55':'#ee3a36';ctx.beginPath();ctx.moveTo(bx-1.2,y-1.9);ctx.lineTo(bx-6,y);ctx.lineTo(bx-1.2,y);ctx.closePath();ctx.fill();
    ctx.fillStyle='#ffd9d2';ctx.fillRect(bx-2.8,y-.9,1.2,.5);}
  if(c.open)openRiders(c,wsE-4.2,rwE+4);
}
const CAR_DRAW={sedan:drawSedanCar,restomod:drawRestomodCar,ambulance:drawAmbulanceCar,wagon:(c,w,h)=>drawSedanCar(c,w,h,{wagon:true}),coupe:drawCoupeCar,police:drawPoliceCar,taxi:drawTaxiCar,sport:drawSportCar,van:drawVanCar,swat:drawSwatCar,utility:drawUtilityCar,post:(c,w,h)=>drawVanCar(c,w,h,{post:true}),cash:(c,w,h)=>drawSwatCar(c,w,h,{cash:true}),fbi:drawFbiCar,suv:(c,w,h)=>drawFbiCar(c,w,h,true),muscle:drawMuscleCar,army:drawArmyCar,jeep_army:drawJeepCar,jeep:(c,w,h)=>drawJeepCar(c,w,h,true),gang:drawGangCar,lux:drawLuxCar,mafia:drawMafiaCar,taxi_lux:drawTaxiLuxCar,hell_limo:drawHellLimoCar,fire:drawFireCar,tank:drawTankCar,heli:drawHeliCar,jet:drawJetCar,bison:drawBisonCar,jefferson:drawJeffersonCar,yamamoto:drawYamamotoCar,monarch:drawMonarchCar,quasar:drawQuasarCar};
CAR_DRAW.hell_limo=CAR_DRAW.hell_limo;   // tools/new.py: выглядит как hell_limo
