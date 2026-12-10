// «Район 404» — рисование людей, маркеров, карты и кадра: draw().
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
function drawPed(p,shirt,skin,isPlayer){
  if(p.shattered)return;                             // разбит фризом — тела нет (freeze.js)
  ctx.save();ctx.translate(p.x,p.y);ctx.scale(PED_S,PED_S);
  if(p.dead||p.lie){   // lie — выкинутый из машины водитель кувыркается и лежит (peds.js)
ctx.rotate(p.a+1.2);ctx.fillStyle=shirt;ctx.beginPath();ctx.ellipse(0,0,10,5.5,0,0,7);ctx.fill();ctx.fillStyle=skin;ctx.beginPath();ctx.arc(9,0,4,0,7);ctx.fill();ctx.restore();return;}
  ctx.rotate(p.a);
  const sw=Math.sin(p.step)*4,lk=p.officer?'officer':p.unit&&UNITS[p.unit]?UNITS[p.unit].look:p.unit;   // lk — чья форма (у бойцов джипа — армейская)
  ctx.fillStyle='#222';ctx.beginPath();ctx.ellipse(sw,-3.5,3.2,2,0,0,7);ctx.ellipse(-sw,3.5,3.2,2,0,0,7);ctx.fill();
  if(!p.inCar){const[sx,sy]=shadowOff(DATA_PXM*1.75,p.a,2),d=Math.hypot(sx,sy)/PED_S;   // тень от солнца: вытянута от ног в сторону от него (забирается в машину — без неё)
    ctx.fillStyle='rgba(0,0,0,.25)';ctx.beginPath();ctx.ellipse(sx/PED_S/2,sy/PED_S/2,6+d/2,6.5,Math.atan2(sy,sx),0,7);ctx.fill();}
  ctx.fillStyle=shirt;ctx.beginPath();ctx.ellipse(0,0,5,8,0,0,7);ctx.fill();
  const own=isPlayer?PLAYER_LOOK:p;                  // костюм и шляпа (story.json › looks)
  if(own.stripe){ctx.fillStyle=own.stripe;for(const y of[-6.6,-5,4.5,6.1])ctx.fillRect(-2.8,y,5.6,.5);}   // полоски костюма на плечах
  if(lk==='swat'){ctx.fillStyle='#111317';ctx.fillRect(-3.5,-6,7,12);ctx.fillStyle='#3a3f47';ctx.fillRect(-3,-5,1.5,10);}   // бронежилет
  if(lk==='fbi'){ctx.fillStyle='#f2c21b';ctx.fillRect(-4.6,-3.5,1.6,7);}                                     // жёлтое FBI на спине
  if(lk==='army'){ctx.fillStyle='#3a4623';ctx.beginPath();ctx.arc(-2,-4,1.8,0,7);ctx.arc(1.5,4.5,1.6,0,7);ctx.arc(-1,2,1.2,0,7);ctx.fill();   // камуфляж
    if(!p.aim&&!isPlayer&&isGun(p.gun)){ctx.save();ctx.rotate(-.55);ctx.fillStyle='#1d1d21';ctx.fillRect(-9,-1.1,17,2.2);ctx.fillStyle='#5a3e24';ctx.fillRect(-9,-1.3,5,2.6);ctx.restore();}}   // автомат за спиной на ремне
  if(!p.inCar&&(isPlayer?player.gun==='fist'&&!player.crate&&(p.punch>0||p.guard>0):!p.aim&&(p.gest>.02||p.fight>0||p.punch>0)))drawPedArms(p,shirt,skin);   // машет руками в разговоре, кулаки в драке (у игрока — те же кулаки: стойка после удара и выброс руки)
  if(p.inCar){}                                      // в дверь лезет без оружия в руках
  else if(isPlayer&&player.crate)drawCarriedCrate(shirt,skin);   // ящик в обеих руках (missions/burglar.js)
  else if(isPlayer?player.gun!=='fist':p.aim){           // ствол в вытянутой правой руке
    const gid=isPlayer?player.gun:p.gun,fx=gid==='bfg'?34:gid==='bazooka'?33:gid==='chaingun'?30:gid==='flamethrower'||gid==='freezer'?28:gid==='shotgun'||gid==='sshotgun'?28:gid==='rifle'||gid==='plasma'?27:21;   // автомат и дробовик — у плеча, обеими руками
    if(gid==='hamon'){const sw=isPlayer&&player.punch>0?Math.sin((1-player.punch/.22)*PI)*1.3:0;   // свиная нога в правой руке: замах вперёд-вниз
      ctx.save();ctx.translate(9,2.4);ctx.rotate(-.7+sw);ctx.fillStyle='#e8dcc0';ctx.fillRect(-1,-1,9,2);ctx.beginPath();ctx.arc(8,-1.6,1.7,0,7);ctx.arc(8,1.6,1.7,0,7);ctx.fill();
      ctx.fillStyle='#c9776a';ctx.beginPath();ctx.ellipse(13,0,7.5,5,0,0,7);ctx.fill();ctx.strokeStyle='#f0c9b8';ctx.lineWidth=1.3;ctx.beginPath();ctx.ellipse(13,0,7.5,5,0,.4,PI*1.6);ctx.stroke();
      ctx.fillStyle=skin;ctx.beginPath();ctx.arc(1,0,2.6,0,7);ctx.fill();ctx.restore();}
    else if(gid==='sshotgun'){ctx.fillStyle='#6b4a2a';ctx.fillRect(-1,1,9,3.4);ctx.fillStyle='#1d1d21';ctx.fillRect(7,.6,20,1.9);ctx.fillRect(7,2.7,20,1.9);ctx.fillRect(8,3.6,2.2,2.6);   // приклад, два ствола, рукоять
      ctx.fillStyle='#5a3e24';ctx.fillRect(15,.5,6,4.2);ctx.fillStyle='#8a8f98';ctx.fillRect(7,2.4,5,.5);
      ctx.fillStyle=skin;ctx.beginPath();ctx.arc(7,3.8,2.6,0,7);ctx.arc(18,1.6,2.4,0,7);ctx.fill();}
    else if(gid==='shotgun'){ctx.fillStyle='#6b4a2a';ctx.fillRect(-1,1,9,3);ctx.fillStyle='#1d1d21';ctx.fillRect(7,1.2,19,2.4);ctx.fillRect(8,3.3,2.2,2.6);   // приклад, ствол, рукоять
      ctx.fillStyle='#5a3e24';ctx.fillRect(15,1,6,3.4);                                                                                 // цевьё
      ctx.fillStyle=skin;ctx.beginPath();ctx.arc(7,3.6,2.6,0,7);ctx.arc(18,1.4,2.4,0,7);ctx.fill();}
    else if(gid==='bfg'){ctx.fillStyle='#2b3a2e';ctx.fillRect(-1,.4,8,4.4);ctx.fillStyle='#1d1d21';ctx.fillRect(6,.8,24,3.6);   // приклад-короб, ствол
      ctx.fillStyle='#39ff7a';ctx.globalAlpha=.55+.3*Math.sin(time*9);ctx.fillRect(9,1.6,14,1.6);ctx.globalAlpha=1;ctx.fillStyle='#46604a';ctx.fillRect(26,-.4,6,5.6);   // светящийся канал, раструб
      ctx.fillStyle=skin;ctx.beginPath();ctx.arc(7,4.8,2.6,0,7);ctx.arc(19,.6,2.4,0,7);ctx.fill();}
    else if(gid==='bazooka'){ctx.fillStyle='#4a5a3a';ctx.fillRect(-4,.4,34,4.4);ctx.fillStyle='#2a2e22';ctx.fillRect(-6,-.4,4,6);ctx.fillRect(27,-.2,6,5.6);   // труба на плече, казённик, раструб
      ctx.fillStyle='#ffb02e';ctx.globalAlpha=.6+.3*Math.sin(time*7);ctx.fillRect(28,1.2,4,2.4);ctx.globalAlpha=1;ctx.fillStyle='#1d1d21';ctx.fillRect(12,-1.4,3,2);   // ракета в стволе, прицел
      ctx.fillStyle=skin;ctx.beginPath();ctx.arc(8,5,2.6,0,7);ctx.arc(19,.4,2.4,0,7);ctx.fill();}
    else if(gid==='flamethrower'){ctx.fillStyle='#7a2a1c';ctx.beginPath();ctx.arc(-3,2.6,4.6,0,7);ctx.fill();ctx.fillStyle='#2a2a2e';ctx.fillRect(2,1.6,20,2.2);ctx.fillRect(21,.8,6,3.8);   // баллон за спиной, шланг-ствол, сопло
      ctx.fillStyle='#ff9a2a';ctx.globalAlpha=.5+.4*Math.sin(time*14);ctx.beginPath();ctx.arc(28.5,2.7,1.5,0,7);ctx.fill();ctx.globalAlpha=1;   // дежурный огонёк
      ctx.fillStyle=skin;ctx.beginPath();ctx.arc(7,3.6,2.6,0,7);ctx.arc(16,1.8,2.4,0,7);ctx.fill();}
    else if(gid==='freezer'){ctx.fillStyle='#2f6f9e';ctx.beginPath();ctx.arc(-3,2.6,4.6,0,7);ctx.fill();ctx.fillStyle='#c4d2dc';ctx.fillRect(2,1.6,20,2.2);ctx.fillStyle='#7fa8c4';ctx.fillRect(21,.8,6,3.8);   // баллон с хладагентом, трубка, сопло
      ctx.fillStyle='#dff6ff';ctx.globalAlpha=.5+.4*Math.sin(time*8);ctx.beginPath();ctx.arc(28.5,2.7,1.5,0,7);ctx.fill();ctx.globalAlpha=1;   // иней на сопле
      ctx.fillStyle=skin;ctx.beginPath();ctx.arc(7,3.6,2.6,0,7);ctx.arc(16,1.8,2.4,0,7);ctx.fill();}
    else if(gid==='chaingun'){ctx.fillStyle='#3b3f46';ctx.fillRect(-1,.2,10,5);ctx.fillStyle='#1d1d21';ctx.fillRect(8,.5,22,1.2);ctx.fillRect(8,2.2,22,1.2);ctx.fillRect(8,3.9,22,1.2);   // кожух, три ствола
      ctx.fillStyle='#555a63';ctx.fillRect(17,.2,2,5);ctx.fillRect(27,.2,2,5);ctx.fillStyle='#c9a33a';ctx.fillRect(0,-1.6,7,1.8);   // хомуты, лента
      ctx.fillStyle=skin;ctx.beginPath();ctx.arc(7,5.4,2.6,0,7);ctx.arc(14,.6,2.4,0,7);ctx.fill();}
    else if(gid==='plasma'){ctx.fillStyle='#2a3340';ctx.fillRect(-1,.6,9,3.8);ctx.fillStyle='#1d1d21';ctx.fillRect(6,1,16,3.2);ctx.fillStyle='#3b4b5e';ctx.fillRect(18,.2,7,4.6);   // приклад, корпус, излучатель
      ctx.fillStyle='#4fd8ff';ctx.globalAlpha=.55+.3*Math.sin(time*9);ctx.fillRect(8,1.8,9,1.4);ctx.fillRect(24,1.2,2,2.4);ctx.globalAlpha=1;   // светящийся бак и дуло
      ctx.fillStyle=skin;ctx.beginPath();ctx.arc(7,3.6,2.6,0,7);ctx.arc(16,1.4,2.4,0,7);ctx.fill();}
    else if(fx>21){ctx.fillStyle='#1d1d21';ctx.fillRect(1,1.2,23,2.6);ctx.fillRect(10,3.4,2.4,3);ctx.fillStyle='#5a3e24';ctx.fillRect(15,.9,5,3.2);
      ctx.fillStyle=skin;ctx.beginPath();ctx.arc(7,3.6,2.6,0,7);ctx.arc(16,1.4,2.4,0,7);ctx.fill();}
    else{ctx.fillStyle=skin;ctx.beginPath();ctx.arc(9,2.4,2.8,0,7);ctx.fill();ctx.fillStyle='#1d1d21';ctx.fillRect(9,.8,9,3.2);
      if(isPlayer&&akimboOn(gid)){ctx.fillStyle=skin;ctx.beginPath();ctx.arc(9,-2.4,2.8,0,7);ctx.fill();ctx.fillStyle='#1d1d21';ctx.fillRect(9,-4,9,3.2);}}   // награда грабителя: второй пистолет в левой руке
    if(p.flash>0){const fy=isPlayer&&akimboOn(gid)&&player.akHand?-2.4:2.4;   // по-македонски вспышка то справа, то слева
      ctx.fillStyle=gid==='freezer'?'#bfeaff':'#ffe27a';ctx.beginPath();ctx.arc(fx,fy,4.5,0,7);ctx.fill();ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(fx-1,fy,2,0,7);ctx.fill();}}
  if(!isPlayer&&p.chat&&!p.speak)ctx.translate(Math.max(0,Math.sin(time*4.4+p.step*3))*.9,0);   // слушатель кивает
  ctx.fillStyle=skin;ctx.beginPath();ctx.arc(1,0,4.3,0,7);ctx.fill();
  {const hr=isPlayer?PLAYER_LOOK.hair:p.hair;if(hr&&!p.uni&&lk!=='officer'&&lk!=='swat'&&lk!=='army'&&lk!=='fbi'){ctx.fillStyle=hr;ctx.beginPath();ctx.arc(-.5,0,4.4,PI*.5,PI*1.5);ctx.fill();}}   // причёска — как у сидящих в открытой машине (drawRider); под формой — свой головной убор
  if(p.uni||lk==='officer'){const off=lk==='officer';ctx.fillStyle=off?'#3f4d22':'#14204a';ctx.beginPath();ctx.arc(0,0,off?5:4.6,0,7);ctx.fill();   // фуражка с козырьком: у копа синяя, у офицера зелёная
    ctx.fillStyle=off?'#17190f':'#14204a';ctx.fillRect(2.5,-3.5,3,7);
    if(off){ctx.strokeStyle='#a3262a';ctx.lineWidth=.9;ctx.beginPath();ctx.arc(0,0,3.4,0,7);ctx.stroke();}   // красный околыш
    ctx.fillStyle='#e3c04a';ctx.fillRect(-.6,-1,1.6,2);}
  if(lk==='swat'){ctx.fillStyle='#16181c';ctx.beginPath();ctx.arc(0,0,5,0,7);ctx.fill();ctx.fillStyle='#4a5a70';ctx.fillRect(2.6,-3,1.6,6);}   // шлем с забралом
  if(lk==='fbi'){ctx.fillStyle='#2b2118';ctx.beginPath();ctx.arc(-.5,0,4.2,PI*.5,PI*1.5);ctx.fill();ctx.fillStyle='#0c0c0e';ctx.fillRect(3.3,-3,1.6,6);}   // причёска и тёмные очки
  if(lk==='army'){ctx.fillStyle='#4f5d33';ctx.beginPath();ctx.arc(0,0,5.2,0,7);ctx.fill();ctx.fillStyle='#3a4623';ctx.beginPath();ctx.arc(-.6,-.6,3,0,7);ctx.fill();}   // каска
  const hat=own.fedora||(p.gang&&p.fac==='mafia'?MAFIA_FEDORA:null);
  if(hat)drawFedora(hat);
  else if(p.gang){ctx.fillStyle=GANG.band;ctx.beginPath();ctx.arc(-.3,0,4.6,PI*.45,PI*1.55);ctx.fill();   // фиолетовая бандана, узел на затылке
    ctx.fillRect(-6.6,-1,2.6,2);}
  if(!isPlayer&&p.speak&&p.gest>.6)drawTalkBubble(p);
  ctx.restore();
}
// шляпа-федора (вид сверху): широкие поля, тулья с лентой; edge — окантовка полей. top и crease без значения — оттенки col
const MAFIA_FEDORA={col:'#5a534a',band:'#8a1c24',top:'#4a443c',crease:'#2e2a25'};
function drawFedora(h){
  ctx.fillStyle='rgba(0,0,0,.25)';ctx.beginPath();ctx.arc(1.5,1.5,5.8,0,7);ctx.fill();
  ctx.fillStyle=h.col;ctx.beginPath();ctx.arc(.5,0,5.6,0,7);ctx.fill();
  if(h.edge){ctx.strokeStyle=h.edge;ctx.lineWidth=.9;ctx.beginPath();ctx.arc(.5,0,5.2,0,7);ctx.stroke();}
  ctx.fillStyle=h.band;ctx.beginPath();ctx.arc(.5,0,3.7,0,7);ctx.fill();
  ctx.fillStyle=h.top||shade(h.col,-.07);ctx.beginPath();ctx.ellipse(.5,0,3,2.8,0,0,7);ctx.fill();
  ctx.fillStyle=h.crease||shade(h.col,-.3);ctx.fillRect(-.6,-.35,2.4,.7);   // залом на тулье
}
// руки (вид сверху, лицо к +x, правая рука — +y): в разговоре — машет обеими не в такт, у слушателя чуть шевелятся;
// в драке — кулаки перед лицом, удар (p.punch) выбрасывает правый вперёд
function drawPedArms(p,shirt,skin){
  let H;
  if(p.fight>0||p.guard>0||p.punch>0){const pu=p.punch>0?Math.sin(p.punch/.22*PI)*9:0;const L=p.hand?1:0;H=[[6.5+pu*L,-3.6+pu*L*.25],[6.5+pu*(1-L),3.6-pu*(1-L)*.25]];}   // p.hand — какой рукой удар: бьют по очереди
  else{const g=p.gest,ph=time*(6+p.brave*4)+p.step*5;
    H=[[2.5+g*(3.5+2.6*Math.sin(ph)+1.2*Math.sin(ph*2.3)),-(5.4+g*2.4*Math.sin(ph*.71+1))],
       [2.5+g*(3.5+2.6*Math.sin(ph*1.29+2)),5.4+g*2.4*Math.sin(ph*.93+.4)]];}
  ctx.strokeStyle=shirt;ctx.lineWidth=2.6;ctx.lineCap='round';ctx.beginPath();   // рукава
  for(const[x,y]of H){ctx.moveTo(-.5,Math.sign(y)*4.4);ctx.lineTo(x*.85,y);}ctx.stroke();
  ctx.fillStyle=skin;ctx.beginPath();for(const[x,y]of H){ctx.moveTo(x+2.1,y);ctx.arc(x,y,2.1,0,7);}ctx.fill();
}
function drawTalkBubble(p){                          // облачко с точками над тем, кто говорит (не крутится вместе с человеком)
  ctx.save();ctx.rotate(-p.a);ctx.translate(7,-13);ctx.globalAlpha=Math.min(1,(p.gest-.6)*4)*.85;
  ctx.fillStyle='#fff';rr(-6,-4,12,8,3);ctx.fill();ctx.beginPath();ctx.moveTo(-3,3.5);ctx.lineTo(-5.5,7);ctx.lineTo(0,3.5);ctx.fill();
  ctx.fillStyle='#333';const n=1+(time*3+p.step|0)%3;for(let i=0;i<n;i++){ctx.beginPath();ctx.arc(-3.2+i*3.2,0,1,0,7);ctx.fill();}
  ctx.restore();
}
function drawMarker(x,y,col,label){
  const pulse=1+Math.sin(time*5)*.08;
  ctx.fillStyle=col+'44';ctx.strokeStyle=col;ctx.lineWidth=3;
  ctx.beginPath();ctx.arc(x,y,48*pulse,0,7);ctx.fill();ctx.stroke();
  ctx.fillStyle='#fff';ctx.textAlign='center';
  if(label&&label.codePointAt(0)>0x1F000){ctx.font='26px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",system-ui';ctx.fillText(label,x,y+9);}   // значок миссии (эмодзи) вместо «!»
  else{ctx.font='bold 13px system-ui';ctx.fillText(label,x,y+5);}
}
// неподвижная часть карты: рисуется в тайлы один раз, а не каждый кадр
const TCOL=[['plaza','#7d7b74'],['sand','#b9a77a'],['hill','#5d6a4c'],['park','#4c8a3a'],['forest','#356b2e'],['lake','#2c5f80']];
// x0..y1 — область в мировых координатах (по умолчанию вся карта): рисуются только пути её регионов
// пешеходные мосты над дорогой — поверх машин, под людьми (тень — в тайлах, только на воде)
function drawFootBridges(L,Rr,Tp,B){
  const R=regionsIn(L,Tp,Rr,B);if(!R.some(r=>r.fbr.size))return;
  ctx.lineJoin='round';ctx.lineCap='butt';
  ctx.strokeStyle='#55595e';for(const r of R)for(const[w,p]of r.fbr){ctx.lineWidth=w+10;ctx.stroke(p);}   // перила
  ctx.strokeStyle='#bdb6a6';for(const r of R)for(const[w,p]of r.fbr){ctx.lineWidth=w;ctx.stroke(p);}       // настил
  ctx.lineJoin='miter';
}
const SHX=8*WS,SHY=10*WS;                             // смещение теней мостов на воде (запечены в тайлы, поэтому не следуют за солнцем)
function drawStatic(g,x0=0,y0=0,x1=W,y1=W){
  const R=regionsIn(x0,y0,x1,y1),full=(op,col)=>{g.save();g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation=op;g.fillStyle=col;g.fillRect(0,0,g.canvas.width,g.canvas.height);g.restore();};
  // 1) сначала одна вода на пустом холсте — тени мостов ложатся только на неё, не на сушу
  g.save();g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,g.canvas.width,g.canvas.height);g.restore();
  g.lineCap='round';g.lineJoin='round';
  g.fillStyle='#2c5f80';g.fill(WATER);for(const r of R)if(r.terr.lake)g.fill(r.terr.lake);
  g.strokeStyle='#2c5f80';for(const r of R)for(const[w,p]of r.river){g.lineWidth=w;g.stroke(p);}
  g.globalCompositeOperation='source-atop';g.save();g.translate(SHX,SHY);g.strokeStyle='rgba(0,0,0,.32)';
  g.lineWidth=2*(UM(26)+SW)+10*WS;g.stroke(BRIDGE);
  for(const r of R)for(const[hw,p]of r.rbr){g.lineWidth=2*(hw+SW)+10*WS;g.stroke(p);}
  for(const r of R)for(const M of[r.fbr,r.fbf])for(const[w,p]of M){g.lineWidth=w+10;g.stroke(p);}
  g.restore();
  // 2) суша — под воду, снизу вверх (destination-over рисует под уже нарисованным)
  g.globalCompositeOperation='destination-over';
  for(let i=TCOL.length-1;i>=0;i--){const[k,c]=TCOL[i];if(k==='lake')continue;g.fillStyle=c;for(const r of R)if(r.terr[k])g.fill(r.terr[k]);}
  g.fillStyle='#4c8a3a';g.fill(PARKP);
  g.fillStyle='#55604a';g.fill(GROUND);
  full('destination-over','#22331f');
  g.globalCompositeOperation='source-over';
  // 3) дорожки, дороги; мосты — после обычных дорог, чтобы дорога под мостом не легла поверх него
  g.strokeStyle='#a39d8c';for(const r of R)for(const[w,p]of r.foot){g.lineWidth=w;g.stroke(p);}
  g.strokeStyle='#7a766c';g.lineWidth=UM(12);g.stroke(BANKS);
  const roads=(M,dash,ave,rail)=>{
    if(rail){g.strokeStyle='#4d5054';for(const r of R)for(const[hw,p]of r[M]){g.lineWidth=2*(hw+SW)+10*WS;g.stroke(p);}}   // мосты: кант-перила
    g.strokeStyle='#a3a6a9';for(const r of R)for(const[hw,p]of r[M]){g.lineWidth=2*(hw+SW);g.stroke(p);}
    if(M==='roads'&&YARD_DRV){   // дворовые проезды: поверх тротуаров улиц (съезд пересекает тротуар), под бордюром и асфальтом улиц
      g.strokeStyle=YARD_DRV.curb;for(const r of R)for(const[hw,p]of r.drv){g.lineWidth=2*(hw+YARD_DRV.sw);g.stroke(p);}
      g.strokeStyle=YARD_DRV.asphalt;for(const r of R)for(const[hw,p]of r.drv){g.lineWidth=2*hw;g.stroke(p);}}
    g.strokeStyle='#76797d';for(const r of R)for(const[hw,p]of r[M]){g.lineWidth=2*hw+4*WS;g.stroke(p);}
    g.strokeStyle='#36393e';for(const r of R)for(const[hw,p]of r[M]){g.lineWidth=2*hw;g.stroke(p);}
    const cap=g.lineCap;g.lineCap='butt';g.strokeStyle='#d8d8c8';g.lineWidth=2.5*WS;g.setLineDash([18*WS,16*WS]);for(const r of R)g.stroke(r[dash]);g.setLineDash([]);
    g.strokeStyle='#d9c25a';g.lineWidth=2*WS;for(const r of R)g.stroke(r[ave]);g.lineCap=cap;};
  roads('roads','dash','ave',false);
  g.fillStyle='rgba(235,235,235,.55)';for(const r of R)g.fill(r.zeb);
  g.strokeStyle='#55595e';for(const r of R)for(const[w,p]of r.fbf){g.lineWidth=w+10;g.stroke(p);}   // мостики на уровне земли: тротуары вдоль мостов, через ручьи
  g.strokeStyle='#bdb6a6';for(const r of R)for(const[w,p]of r.fbf){g.lineWidth=w;g.stroke(p);}
  if(R.some(r=>r.rbr.size)){g.lineCap='butt';roads('rbr','bdash','bave',true);}   // концы моста — встык с дорогой, без скруглений поверх неё
  g.lineCap='butt';g.strokeStyle='#8c8f93';g.lineWidth=3*WS;g.stroke(RAIL);
  g.lineJoin='miter';
  clipOutside(g,x0,y0,x1,y1);
}
// тайлы TPX×TPX экранных пикселей; уровень детализации lv — степень двойки под текущий масштаб
const TPX=512,TMAX=56,tiles=new Map(),tilePool=[];let tClock=0;
let tNeed=0;                                       // сколько тайлов покрывают экран в этом кадре (drawMap)
function makeTile(lv,tx,ty){
  // холсты выгруженных тайлов переиспользуются: создавать и бросать по мегабайту на тайл дорого для видеопамяти
  const ws=TPX/lv;let c=tilePool.pop();if(!c){c=document.createElement('canvas');c.width=c.height=TPX+2;}const g=c.getContext('2d');
  g.setTransform(1,0,0,1,0,0);g.fillStyle='#22331f';g.fillRect(0,0,TPX+2,TPX+2);
  g.setTransform(lv,0,0,lv,1-tx*ws*lv,1-ty*ws*lv);drawStatic(g,tx*ws-2/lv,ty*ws-2/lv,(tx+1)*ws+2/lv,(ty+1)*ws+2/lv);
  const tv={c,used:tClock};tiles.set(lv+':'+tx+':'+ty,tv);
  const tmax=Math.max(TMAX,Math.ceil(tNeed*1.6)); // с запасом больше видимого: иначе кэш вытесняет нужное и пересобирает тайлы каждый кадр
  if(tiles.size>tmax){let ok=null,ou=1e18;for(const[k,v]of tiles)if(v.used<ou&&v!==tv){ou=v.used;ok=k;}tilePool.push(tiles.get(ok).c);tiles.delete(ok);}
  return tv;
}
function drawMap(L,Rr,Tp,B){
  tClock++;
  const lv=Math.pow(2,clamp(Math.ceil(Math.log2(cam.z*DPR)-.15),-3,3)),ws=TPX/lv;
  let budget=tClock<4?999:3;                         // новых тайлов за кадр; остальные пока из грубого уровня
  const tx0=Math.max(0,Math.floor(L/ws)),tx1=Math.min(Math.ceil(W/ws)-1,Math.floor(Rr/ws)),ty0=Math.max(0,Math.floor(Tp/ws)),ty1=Math.min(Math.ceil(W/ws)-1,Math.floor(B/ws));
  tNeed=Math.max(0,tx1-tx0+1)*Math.max(0,ty1-ty0+1);
  for(let ty=ty0;ty<=ty1;ty++)for(let tx=tx0;tx<=tx1;tx++){
    let tv=tiles.get(lv+':'+tx+':'+ty);
    if(!tv&&budget>0){budget--;tv=makeTile(lv,tx,ty);}
    if(tv){tv.used=tClock;ctx.drawImage(tv.c,tx*ws-1/lv,ty*ws-1/lv,ws+2/lv,ws+2/lv);continue;}
    // лимит исчерпан: временно берём грубый тайл (lv/2) или четыре подробных (lv*2); если нет ни того, ни другого — строим сразу, без дыр
    const l2=lv/2,w2=TPX/l2,X=Math.floor(tx*ws/w2),Y=Math.floor(ty*ws/w2),t2=tiles.get(l2+':'+X+':'+Y);
    if(t2){t2.used=tClock;ctx.drawImage(t2.c,1+(tx*ws-X*w2)*l2,1+(ty*ws-Y*w2)*l2,ws*l2,ws*l2,tx*ws,ty*ws,ws,ws);continue;}
    const l4=lv*2,w4=ws/2,kids=[];for(let j=0;j<2;j++)for(let i=0;i<2;i++)kids.push([tiles.get(l4+':'+(tx*2+i)+':'+(ty*2+j)),i,j]);
    if(kids.every(k=>k[0])){for(const[k,i,j]of kids){k.used=tClock;ctx.drawImage(k.c,(tx*2+i)*w4-1/l4,(ty*2+j)*w4-1/l4,w4+2/l4,w4+2/l4);}continue;}
    tv=makeTile(lv,tx,ty);ctx.drawImage(tv.c,tx*ws-1/lv,ty*ws-1/lv,ws+2/lv,ws+2/lv);
  }
  // в этом кадре новых тайлов не строили — заранее строим один там, куда едем (через ~0,7 с), чтобы на скорости не было рывков
  if(budget===3&&player.car){const k=42,dx=player.car.vx*k,dy=player.car.vy*k;
    if(Math.abs(dx)+Math.abs(dy)>ws*.25){const px0=Math.max(0,Math.floor((L+dx)/ws)),px1=Math.min(Math.ceil(W/ws)-1,Math.floor((Rr+dx)/ws)),py0=Math.max(0,Math.floor((Tp+dy)/ws)),py1=Math.min(Math.ceil(W/ws)-1,Math.floor((B+dy)/ws));
      find:for(let ty=py0;ty<=py1;ty++)for(let tx=px0;tx<=px1;tx++)if(!tiles.has(lv+':'+tx+':'+ty)){makeTile(lv,tx,ty).used=tClock;break find;}}}
  if(CM)return;
  // фонтан на центральной площади
  ctx.fillStyle='#9aa3a8';ctx.beginPath();ctx.arc(C.x,C.y,UM(44),0,7);ctx.fill();
  ctx.fillStyle='#3f8fc4';ctx.beginPath();ctx.arc(C.x,C.y,UM(36),0,7);ctx.fill();
  ctx.fillStyle='rgba(220,240,255,.7)';for(let i=0;i<6;i++){const a=i/6*2*PI+time*.6,r=UM(14+Math.sin(time*3+i)*4);ctx.beginPath();ctx.arc(C.x+Math.cos(a)*r,C.y+Math.sin(a)*r,UM(3),0,7);ctx.fill();}
  ctx.fillStyle='#c9ced1';ctx.beginPath();ctx.arc(C.x,C.y,UM(8),0,7);ctx.fill();
}
const VISB=[];                                     // дома вокруг экрана — один массив на все кадры
const TVBUF=[];                                    // деревья на экране (реальная карта) — один массив на все кадры
// трассеры пуль: hi — выстрелы на высоте (рисуются поверх всего), иначе с земли (до эстакады метро и домов)
function drawTracers(hi){ctx.lineCap='round';
  for(const tv of tracers){if(!!tv.hi!==hi)continue;ctx.strokeStyle=`rgba(255,236,170,${clamp(tv.life/.09,0,1)*.85})`;ctx.lineWidth=1.8;ctx.beginPath();ctx.moveTo(tv.x1,tv.y1);ctx.lineTo(tv.x2,tv.y2);ctx.stroke();}
  ctx.lineCap='butt';}
function draw(){
  if(HELLK){drawHell();return;}                     // ад подменяет весь кадр (hell.js)
  if(BIL.on||POK.on){                               // за столом мира нет: тёмный фон, только сюжетные реплики, диалог и сам стол
    ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#0b0d0c';ctx.fillRect(0,0,cv.width,cv.height);
    drawStoryHud();drawDialog();drawBilliards();drawPoker();return;}
  lvFrame++;                                        // люди на высоте рисуются по одному разу за кадр (world/levels.js)
  ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#22331f';ctx.fillRect(0,0,cv.width,cv.height);
  const z=cam.z,shx=(FR()-.5)*shake,shy=(FR()-.5)*shake;
  ctx.setTransform(DPR*z,0,0,DPR*z,DPR*(VW/2-cam.x*z+shx),DPR*(VH/2-cam.y*z+shy));
  const L=cam.x-VW/2/z-80,Rr=cam.x+VW/2/z+80,Tp=cam.y-VH/2/z-80,B=cam.y+VH/2/z+80;
  drawMap(L,Rr,Tp,B);
  // следы
  for(const d of decals){if(d.x<L||d.x>Rr||d.y<Tp||d.y>B)continue;
    if(d.k===1){ctx.fillStyle='rgba(15,15,15,.32)';ctx.fillRect(d.x-2,d.y-2,4,4);}
    else if(d.k===0){ctx.fillStyle='rgba(120,10,10,.75)';ctx.beginPath();ctx.arc(d.x,d.y,d.r,0,7);ctx.arc(d.x+d.r*.7,d.y-d.r*.4,d.r*.5,0,7);ctx.fill();}
    else{ctx.fillStyle='rgba(10,10,10,.5)';ctx.beginPath();ctx.arc(d.x,d.y,d.r,0,7);ctx.fill();}}
  drawSpikes(L,Rr,Tp,B);
  drawShopFloor(L,Rr,Tp,B);                         // пол и подъезд автомастерской (repaint.js)
  drawStoreFloors(L,Rr,Tp,B);                       // пол магазинов с интерьером (stores.js)
  drawMansionFloors(L,Rr,Tp,B);                     // пол комнат особняка (mansion.js)
  drawMetroShadow(L,Rr,Tp,B);                       // тень эстакады метро — на земле, под машинами
  // маркеры
  if(waypoint)drawMarker(waypoint.x,waypoint.y,'#c45cff',t('hud.marker_waypoint'));
  if(!SHOPS.length)drawMarker(GARAGE.x,GARAGE.y,'#3d8bff',t('hud.marker_repaint'));   // у мастерской — свои стрелки и вывеска
  for(const g of shiftTargets())if(g.marker)drawMarker(g.x,g.y,g.col,g.label);   // круги-метки целей смен: клиент и адрес такси, больница
  for(const m of STORY.marks)if(!m.noRing)drawMarker(m.x,m.y,m.col,m.label);   // сюжет: цель шага и точки запуска миссий (story.js); noRing — только стрелка и миникарта
  for(const h of HOSPITALS)if(h.x>L&&h.x<Rr&&h.y>Tp&&h.y<B){   // у входа каждой больницы — табличка с крестом на тротуаре
    ctx.fillStyle='#1d5fa8';rr(h.x-9,h.y-9,18,18,3);ctx.fill();ctx.fillStyle='#fff';rr(h.x-7,h.y-7,14,14,2);ctx.fill();
    ctx.fillStyle='#d8262f';ctx.fillRect(h.x-5,h.y-1.7,10,3.4);ctx.fillRect(h.x-1.7,h.y-5,3.4,10);}
  for(const m of cash){if(m.x<L||m.x>Rr||m.y<Tp||m.y>B)continue;ctx.save();ctx.translate(m.x,m.y);ctx.rotate(Math.sin(m.t*3)*.3);ctx.fillStyle='#2f9e4a';ctx.fillRect(-7,-4,14,8);ctx.fillStyle='#bff5c9';ctx.font='bold 8px system-ui';ctx.textAlign='center';ctx.fillText('$',0,3);ctx.restore();}
  for(const it of items){if(it.x<L||it.x>Rr||it.y<Tp||it.y>B)continue;
    ctx.save();ctx.translate(it.x,it.y);
    const glow=it.kind==='med'?'255,70,90':it.kind==='armor'?'110,170,255':it.kind==='star'?'255,240,140':it.kind==='repair'?'120,190,255':'255,210,58';
    ctx.fillStyle=`rgba(${glow},${.18+Math.sin(time*4)*.08})`;ctx.beginPath();ctx.arc(0,0,it.kind==='ammo'?13:17,0,7);ctx.fill();   // подсветка
    if(it.kind==='med'){const b=Math.max(0,Math.sin(time*6))**8*.12;drawHeartIcon(ctx,.95,b);ctx.restore();continue;}   // сердце «бьётся»
    if(it.kind==='star'){ctx.rotate(time*1.5);drawStarIcon(ctx,1+Math.sin(time*5)*.08);ctx.restore();continue;}   // звезда крутится
    if(it.kind==='repair'){drawWrenchIcon(ctx,1.1+Math.sin(time*5)*.06);ctx.restore();continue;}   // чинилка пульсирует
    ctx.rotate(Math.sin(time*2+it.x)*.25);
    if(it.kind==='armor')drawVestIcon(ctx,.95);
    else if(it.kind==='gun')drawGunIcon(ctx,it.gun,longGun(it.gun)?1:1.2);
    else{ctx.fillStyle='#5b4a1f';ctx.fillRect(-7,-5,14,10);ctx.fillStyle='#d9b44a';for(let i=0;i<4;i++)ctx.fillRect(-5.5+i*3.2,-3,2,6);}
    ctx.restore();}
  drawObjectsGround(L,Rr,Tp,B);                     // объекты карты: тени и всё, что лежит на земле (objects.js)
  drawTreesDown(L,Rr,Tp,B);                         // поваленные и падающие деревья (trees.js)
  drawBurgCrates();drawHeistCrates();                                 // ящики у входа магазина (missions/burglar.js)
  for(const p of peds)if(p.dead&&!(p.z>0))drawPed(p,p.shirt,p.skin);
  drawHeliPad(L,Rr,Tp,B);
  for(const c of cars)if(c.x>L-40&&c.x<Rr+40&&c.y>Tp-40&&c.y<B+40&&!heliAloft(c)){(c.sink?drawSinkingCar(c):drawCar(c));if(c.boarding||jackIn(c))drawBoarders(c);}   // садящиеся — поверх кузова (boarding.js); взлетевший вертолёт — позже, поверх домов
  drawFootBridges(L,Rr,Tp,B);                       // пешеходные мосты — над машинами, под людьми
  for(const p of peds)if(!p.dead&&!p.exit&&!(p.z>0)&&p.x>L&&p.x<Rr&&p.y>Tp&&p.y<B){   // кто выше земли — позже, на своём уровне
    if(p.patient&&!p.walk){drawPatient(p);continue;}drawPed(p,p.shirt,p.skin);
    if(p.fare&&!(taxi&&taxi.walk)){const a=p.a-PI/2,w=Math.sin(time*9)*3;ctx.fillStyle=p.skin;ctx.beginPath();ctx.arc(p.x+Math.cos(p.a)*4+Math.cos(a)*(9+w),p.y+Math.sin(p.a)*4+Math.sin(a)*(9+w),3,0,7);ctx.fill();}}  // клиент машет рукой
  if(!player.car&&!jackIn()&&!metroHidden()&&!(player.z>0)&&state!=='menu'&&!(state==='dead'))drawPed(player,PLAYER_LOOK.shirt,PLAYER_LOOK.skin,true);
  if(state==='dead'&&!player.car)drawPed({x:player.x,y:player.y,a:player.a,dead:true},PLAYER_LOOK.shirt,PLAYER_LOOK.skin);
  drawFightClub(L,Rr,Tp,B);                         // собеседники и бойцы бойцовского клуба — под перилами ринга (fights.js)
  drawCyber(L,Rr,Tp,B);                             // кибердемон (cyberdemon.js) — над людьми и машинами
  drawObjectsUp(L,Rr,Tp,B);                         // объекты карты: стойки и головы фонарей — над людьми и машинами
  // деревья (их список нужен и теням)
  let TV=trees;
  if(CM){TV=TVBUF;TV.length=0;for(let i=Math.max(0,Math.floor((L-40)/CSP));i<=Math.min(NCH-1,Math.floor((Rr+40)/CSP));i++)for(let j=Math.max(0,Math.floor((Tp-40)/CSP));j<=Math.min(NCH-1,Math.floor((B+40)/CSP));j++)for(const tv of chunkTrees(chunk(i,j)))TV.push(tv);}
  drawSunShadows(L,Rr,Tp,B);                        // тени от солнца (render/light.js): дома, деревья, эстакада — на землю, машины и людей
  for(const tv of TV){if(tv.broken||tv.x<L-40||tv.x>Rr+40||tv.y<Tp-40||tv.y>B+40)continue;   // сломанное — drawTreesDown (trees.js)
    const ox=(tv.x-cam.x)*.05,oy=(tv.y-cam.y)*.05;
    if(SUN.k<1){ctx.fillStyle=`rgba(0,0,0,${.25*(1-SUN.k)})`;ctx.beginPath();ctx.arc(tv.x+SUN.dx*6,tv.y+SUN.dy*6,tv.r,0,7);ctx.fill();}   // ночью и в сумерки — тень под кроной, днём — солнечная
    ctx.fillStyle='#2d6b27';ctx.beginPath();ctx.arc(tv.x+ox,tv.y+oy,tv.r,0,7);ctx.fill();
    ctx.fillStyle='#3f8a35';ctx.beginPath();ctx.arc(tv.x+ox-tv.r*.25,tv.y+oy-tv.r*.25,tv.r*.55,0,7);ctx.fill();}
  // здания с псевдо-3D (повёрнутые прямоугольники); сквозь которые проходит эстакада метро (вестибюли, b.underMetro) —
  // до неё, чтобы путь и поезда были поверх крыши, остальные — после: эстакада под крышами домов
  const drawBld=b=>{
    if(b.cx+b.rad<L-200||b.cx-b.rad>Rr+200||b.cy+b.rad<Tp-200||b.cy-b.rad>B+200)return;
    if(b.bays&&b.bays.length){drawBayBuilding(b);return;}   // цельный дом с нишами-гаражами: окна в крыше над нишами (repaint.js)
    if(b.shop){drawShopShell(b);return;}            // автомастерская: полая, крыша тает (repaint.js)
    if(b.mint){drawMansionBuilding(b);return;}      // особняк с интерьером: внутренние стены, двери, крыша тает (mansion.js)
    if(b.sint){drawStoreBuilding(b);return;}        // магазин с интерьером: дверь, крыша тает (stores.js)
    const kk=.075*b.hgt,ox=(b.cx-cam.x)*kk,oy=(b.cy-cam.y)*kk,P=b.pts;
    ctx.fillStyle=b.side;
    // стены: полоса вдоль каждого ребра (одним цветом, так что порядок не важен и вогнутые контуры тоже верны)
    ctx.beginPath();for(let i=0,n=P.length;i<n;i++){let a=P[i],c2=P[(i+1)%n];if((c2[0]-a[0])*oy-(c2[1]-a[1])*ox<0){const tv=a;a=c2;c2=tv;} // все полосы одной ориентации — иначе nonzero даст дыры
      ctx.moveTo(a[0],a[1]);ctx.lineTo(c2[0],c2[1]);ctx.lineTo(c2[0]+ox,c2[1]+oy);ctx.lineTo(a[0]+ox,a[1]+oy);ctx.closePath();}
    ctx.fill('nonzero');
    if(b.atelier)drawAtelierEntrance(b);            // вход в ателье: под крышей, на стене (stores.js)
    if(b.poly){                                       // крыша по настоящему контуру: заливка + кант внутрь
      ctx.save();ctx.translate(b.cx+ox,b.cy+oy);ctx.fillStyle=b.roof;ctx.fill(b.path);ctx.clip(b.path);
      ctx.strokeStyle=b.edge;ctx.lineWidth=10;ctx.lineJoin='round';ctx.stroke(b.path);ctx.restore();if(b.hosp!==undefined)hospRoof(b,ox,oy);return;}
    ctx.save();ctx.translate(b.cx+ox,b.cy+oy);ctx.rotate(b.a);
    ctx.fillStyle=b.edge;ctx.fillRect(-b.hw,-b.hh,b.hw*2,b.hh*2);
    ctx.fillStyle=b.roof;ctx.fillRect(-b.hw+5,-b.hh+5,b.hw*2-10,b.hh*2-10);
    if(b.hw>22&&b.hh>18){const ax=-b.hw+8+b.ac*(b.hw*2-38);ctx.fillStyle='rgba(0,0,0,.18)';ctx.fillRect(ax,-b.hh+9,22,16);ctx.fillStyle='rgba(255,255,255,.12)';ctx.fillRect(ax+2,-b.hh+11,18,4);}
    ctx.restore();if(b.hosp!==undefined)hospRoof(b,ox,oy);
  };
  const BV=bldIn(L-200,Tp-200,Rr+200,B+200,VISB);   // только дома из чанков вокруг экрана (world/buildings.js)
  for(const b of BV)if(b.underMetro&&!b.gone)drawBld(b);
  drawTracers(false);                               // трассеры выстрелов с земли — под эстакадой и домами
  drawMetro(L,Rr,Tp,B);                             // эстакада метро с поездами (metro.js) — над людьми и деревьями
  drawLevelPeds(0,1e9);                             // люди на высоте, которых ещё не нарисовал хозяин их настила (world/levels.js)
  for(const b of BV)if((b.sint||b.mint)&&!b.underMetro&&!b.gone)drawBld(b);   // магазины с интерьером — низкие, раньше домов: стена соседнего высокого дома ложится поверх их крыши
  for(const b of BV)if(!b.sint&&!b.mint&&!b.underMetro&&!b.gone)drawBld(b);   // gone — убранные постройки (навес перед входом в метро)
  shiftDrawWorld();                                  // дом назначения такси и т. п. (missions/registry.js)
  for(const p of parts){if(p.x<L||p.x>Rr||p.y<Tp||p.y>B)continue;const a=clamp(p.life/p.ml,0,1);ctx.globalAlpha=a;ctx.fillStyle=p.col;ctx.beginPath();ctx.arc(p.x,p.y,p.r*(1.6-a*.6),0,7);ctx.fill();}
  ctx.globalAlpha=1;
  drawFires();drawWater();drawShells();drawBfg();drawPlasma();drawHeavy();drawFreeze();drawCyberRockets();drawHelisAloft(L,Rr,Tp,B);
  drawLighting();                                   // время суток: всё выше (и вертолёт в воздухе) затемняется одним слоем, ниже (указатели, трассеры, цифры, HUD) — нет
  drawObjectsGlow(L,Rr,Tp,B);                       // горящие плафоны фонарей — поверх затемнения
  shiftPointers();drawFFPointers();drawBurgPointers();drawBilliardsHint();drawPokerHint();   // подсказка «F — сыграть» у стола (billiards.js)
  drawTracers(true);                                // трассеры выстрелов на высоте (платформа метро) — поверх всего
  ctx.textAlign='center';ctx.font='bold 16px system-ui';
  for(const f of floats){ctx.globalAlpha=clamp(f.life,0,1);ctx.font='bold '+f.sz+'px system-ui';ctx.strokeStyle='#000';ctx.lineWidth=f.sz/5;ctx.strokeText(f.txt,f.x,f.y);ctx.fillStyle=f.col;ctx.fillText(f.txt,f.x,f.y);}
  ctx.globalAlpha=1;
  drawCyberBar();                                    // полоса здоровья кибердемона (cyberdemon.js)
  drawEdge();                                        // край мира: череп и «404» за пределами карты (edge.js)
  drawHUD();
  drawFightHud();                                    // табло боя и ставки у ринга (fights.js)
  drawDialog();                                      // окно диалога и магазина (dialog.js)
  drawBilliards();                                   // окно бильярда (billiards.js)
  drawPoker();                                       // окно покера (poker.js)
  drawMetroScream();                                 // пасхалка метро: скример поверх всего (metro.js)
  if(hellFx)hellDrawFx();                            // белая вспышка при выходе из ада (hell.js)
}
// больница (state.js › HOSPITALS): на крыше — белый круг с красным крестом, как вертолётная площадка
function hospRoof(b,ox,oy){
  const A=buildingAnchor(b),r=clamp(Math.min(b.hw*.55,b.hh*.55,b.ancR*.9),8,46);   // на самой крыше, даже если дом сложной формы
  ctx.save();ctx.translate(A.x+ox,A.y+oy);ctx.rotate(b.a);
  ctx.fillStyle='#f4f4ef';ctx.beginPath();ctx.arc(0,0,r,0,7);ctx.fill();
  ctx.strokeStyle='#d8262f';ctx.lineWidth=r*.1;ctx.beginPath();ctx.arc(0,0,r*.86,0,7);ctx.stroke();
  ctx.fillStyle='#d8262f';const a=r*.6,w=r*.22;ctx.fillRect(-a,-w,a*2,w*2);ctx.fillRect(-w,-a,w*2,a*2);
  ctx.restore();
}
function edgeArrow(wx,wy,col){
  const z=cam.z,sx=VW/2+(wx-cam.x)*z,sy=VH/2+(wy-cam.y)*z;
  if(sx>30&&sx<VW-30&&sy>30&&sy<VH-30)return;
  const dx=sx-VW/2,dy=sy-VH/2,sc=Math.min((VW/2-34)/Math.abs(dx||1e-6),(VH/2-90)/Math.abs(dy||1e-6));
  const x=VW/2+dx*sc,y=VH/2+dy*sc,a=Math.atan2(dy,dx);
  ctx.save();ctx.translate(x,y);ctx.rotate(a);ctx.fillStyle=col;ctx.strokeStyle='#000';ctx.lineWidth=2;
  ctx.beginPath();ctx.moveTo(16,0);ctx.lineTo(-10,-11);ctx.lineTo(-5,0);ctx.lineTo(-10,11);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
  ctx.fillStyle='#fff';ctx.font='bold 11px system-ui';ctx.textAlign='center';
  ctx.fillText(t('hud.meters',{n:Math.round(Math.hypot(wx-player.x,wy-player.y)/PXM)}),x-Math.cos(a)*24,y-Math.sin(a)*24+4);
}
