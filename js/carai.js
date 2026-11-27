// «Район 404» — умный ИИ машин: восприятие, езда за передним, обгон и объезд, предсказание столкновений,
// тактика полицейской погони (роли, упреждение, перехват, «коробочка», объезд стен усами).
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
// Вызывается из updAI (vehicles.js). Числа — data/traffic.json › ai и data/law.json › pursuit (читает data.js: AIP, PURSUIT).
// Оси «машины»: lx — вперёд по курсу, ly — вправо (экран: y вниз); всё в px мира, скорости — px/кадр.
'use strict';
const AIX={rt:-9,fld:new Map()};
// характер водителя: свой темп (cm), терпение за медленным (pat, с), накопленное «застрял за медленным» (hold), пауза после обгона (cool)
const aiSt=c=>c.ai||(c.ai={cm:AIP.cruise[0]+R()*(AIP.cruise[1]-AIP.cruise[0]),pat:AIP.patience[0]+R()*(AIP.patience[1]-AIP.patience[0]),hold:0,cool:0,pass:false,onc:false,obs:null});

// ---------- ВОСПРИЯТИЕ ----------
// Всё, что есть впереди (не дальше look) и чуть позади (не дальше back), не шире lat от оси: машины, люди, твёрдые объекты карты.
// Запись: {o, k:'car'|'ped'|'obj', gap — зазор между бамперами вдоль курса, lx, ly, hw/hh — полудлина и полуширина в наших осях, v — скорость вдоль курса}
function aiScan(c,look,back,lat,fa=c.a){
  const out=[],ca=Math.cos(fa),sa=Math.sin(fa),sw=c.spec.w/2;
  const add=(o,k,hw,hh,vx,vy,ox,oy)=>{const dx=ox-c.x,dy=oy-c.y,lx=dx*ca+dy*sa,ly=-dx*sa+dy*ca,gap=lx-hw-sw;
    if(gap>look||gap<-back||Math.abs(ly)>lat+hh)return;
    out.push({o,k,gap,lx,ly,hw,hh,v:vx*ca+vy*sa});};
  for(const o of cars){if(o===c||o.sink||heliAir(o))continue;
    const d=o.a-fa,cd=Math.abs(Math.cos(d)),sd=Math.abs(Math.sin(d));
    add(o,'car',(o.spec.w*cd+o.spec.h*sd)/2,(o.spec.w*sd+o.spec.h*cd)/2,o.vx,o.vy,o.x,o.y);}
  if(state==='play'&&!player.car&&!player.up&&!(player.z>1))add(player,'ped',6,6,0,0,player.x,player.y);
  for(const p of peds){if(p.dead||p.up||p.z>1||p.lie)continue;add(p,'ped',6,6,p.vx||0,p.vy||0,p.x,p.y);}
  if(AIP.objects&&typeof objsIn==='function'){
    const fx=c.x+ca*(look+sw),fy=c.y+sa*(look+sw),px=-sa*lat,py=ca*lat,m=OBJ_MAXR+6;
    const xs=[c.x+px,c.x-px,fx+px,fx-px],ys=[c.y+py,c.y-py,fy+py,fy-py];
    objsIn(Math.min(...xs)-m,Math.min(...ys)-m,Math.max(...xs)+m,Math.max(...ys)+m,o=>{if(!objSolid(o))return;
      const C=o.def.col;let hw,hh;
      if(!C.box)hw=hh=C.r;else{const d=(o.a||0)-fa,cd=Math.abs(Math.cos(d)),sd=Math.abs(Math.sin(d));hw=C.hw*cd+C.hh*sd;hh=C.hw*sd+C.hh*cd;}
      add(o,'obj',hw,hh,0,0,o.cx,o.cy);});}
  return out;
}

// Оси полосы: курс h текущего звена маршрута (а не кузова: при перестроении он довёрнут, и далёкие машины «уезжают» вбок) и сдвиг me
// кузова от линии полосы вправо. Машина, чей ly (от кузова) в этих осях, стоит на линии полосы при |ly + me| ≈ 0
function aiFrame(c){
  const q=c.path[c.pi],pp=c.pi>0?c.path[c.pi-1]:null;let h=c.a,me=0;
  if(pp&&Math.hypot(q.x-pp.x,q.y-pp.y)>1){h=Math.atan2(q.y-pp.y,q.x-pp.x);me=(c.x-pp.x)*-Math.sin(h)+(c.y-pp.y)*Math.cos(h);}
  return{h,me:clamp(me,-120,120)};
}

// ---------- ЕЗДА ЗА ПЕРЕДНИМ ----------
// Предельная скорость за ближайшим препятствием в нашем коридоре: его скорость + то, что успеваем погасить до минимального зазора
// (корень из 2·торможение·путь) и не больше «секунды дистанции». Стоящее препятствие — плавная остановка у зазора.
function aiFollow(c,scan,chase){
  const sp=c.spec,A=aiSt(c);let L=null;
  for(const o of scan){if(o.gap<-4||Math.abs(o.ly)>=sp.h/2+2+o.hh)continue;
    if(c.dodgeT&&o.o===A.obs)continue;                         // обгоняемого уже обходим
    if(chase===true&&o.o===player.car)continue;                // цель погони — не «передний»
    if(!L||o.gap<L.gap)L=o;}
  if(!L)return{cap:Infinity,L:null};
  const gmin=(chase?AIP.chaseGap:AIP.gap)+(L.k==='ped'?14:0),T=(chase?AIP.chaseTime:AIP.time)*60,g=Math.max(0,L.gap-gmin),v0=Math.max(0,L.v);
  return{cap:v0+Math.min(Math.sqrt(2*AIP.brake*g),g/T),L};
}

// ---------- ОБГОН И ОБЪЕЗД ----------
// Свободна ли полоса со сдвигом sh (px вправо от своей): нужен просвет need впереди; vp — скорость на обгоне, tp — сколько кадров он займёт.
// Встречным на встречной полосе нужно успеть разъехаться (время до встречи > tp + запас); догоняющим сзади — не прижать их.
function aiLaneClear(c,scan,sh,need,vp,tp,fr){
  const sp=c.spec,ca=Math.cos(fr.h),sa=Math.sin(fr.h),v=Math.max(0,fwdOf(c));
  for(const o of cars){if(o===c||o.sink||heliAir(o))continue;
    const dx=o.x-c.x,dy=o.y-c.y;if(dx*dx+dy*dy>(need+DODGE.ahead*4+400)**2)continue;
    const lx=dx*ca+dy*sa,ly=-dx*sa+dy*ca+fr.me,d=o.a-fr.h,cd=Math.abs(Math.cos(d)),sd=Math.abs(Math.sin(d)),hw=(o.spec.w*cd+o.spec.h*sd)/2,hh=(o.spec.w*sd+o.spec.h*cd)/2;
    if(Math.abs(ly-sh)>=sp.h/2+hh+3)continue;                  // стоит не в той полосе
    const ov=o.vx*ca+o.vy*sa,gp=lx-hw-sp.w/2;
    if(lx>=0){
      if(ov<-.3){if(gp/Math.max(.2,vp-ov)<tp+AIP.oncMargin*60)return false;}   // встречный: не успеем разъехаться
      else if(gp<need&&ov<vp)return false;                                    // свой впереди в той полосе — тесно
    }else{
      const gb=-lx-hw-sp.w/2,cl=ov-v;
      if(gb<DODGE.behind)return false;                                        // рядом по борту
      if(cl>.2&&gb/cl<60)return false;                                        // сзади нагоняют быстрее нас
    }}
  for(const o of scan)if(o.k!=='car'&&o.gap>-sp.w&&o.gap<need&&Math.abs(o.ly+fr.me-sh)<sp.h/2+o.hh+3)return false;   // человек или объект в той полосе
  return true;
}
// Объезд и обгон (traffic.json › dodge, ai › overtake). c.dodge — текущий сдвиг вправо от своей полосы (px), c.dodgeT — куда идём.
// Стоящее препятствие в полосе (машина, человек, ящик) объезжаем сразу; медленную машину — когда застряли за ней дольше своего
// терпения и обгон успеваем (по свободной полосе или по встречной с запасом до встречных). Идущий обгон прекращаем, если появился
// встречный и мы не успеваем. Возвращает true, пока сдвиг идёт.
function dodgeStep(c,scan,cruise,chase,fr){
  const A=aiSt(c),sp=c.spec,e=EDGES[c.e],cur=c.dodge||0,v=Math.max(0,fwdOf(c)),tgt=c.dodgeT||0,me=fr.me;
  const lim=o=>Math.max(17,o.hh+sp.h/2+2);
  A.cool=Math.max(0,A.cool-dt);
  if(!tgt){
    if(c.routeOk&&c.pi<=c.tIdx&&!c.ign&&A.cool<=0){
      const look=DODGE.look+v*DODGE.lookS;let L=null;
      for(const o of scan)if(o.gap>0&&o.gap<look&&Math.abs(o.ly+me)<lim(o)&&(!L||o.gap<L.gap))L=o;
      if(!L)A.hold=Math.max(0,A.hold-dt*2);
      else{
        const stopped=Math.abs(L.v)<DODGE.still,slow=!stopped&&L.k==='car'&&AIP.ovt&&L.v<cruise*(chase==='goal'?AIP.goalSlow:AIP.slow);
        if(slow&&v<L.v+.5&&L.gap<AIP.gap*3+v*60*AIP.time*1.6)A.hold+=dt;else if(!slow)A.hold=0;
        const turnD=c.turnAng>.5?Math.hypot(c.path[c.tIdx].x-c.x,c.path[c.tIdx].y-c.y):1e9;
        if(stopped||slow&&A.hold>=(chase?0:A.pat)){
          const lw=e.lw,ln=c.ln,vp=Math.min(sp.max*.92,Math.max(cruise*AIP.boost,L.v+1)),need=L.gap+2*L.hw+sp.w*1.8,tp=need/Math.max(.5,vp-Math.max(0,L.v));
          if(turnD>(stopped?DODGE.look*.6:need+AIP.turnClear)){
            const opts=[];if(ln>0)opts.push(-lw);if(ln<e.nl-1)opts.push(lw);if(ln===0&&DODGE.oncoming&&!e.ow)opts.push(-lw);
            for(const sh of opts){if(aiLaneClear(c,scan,sh,need,vp,tp,fr)){c.dodgeT=sh;A.pass=!stopped;A.onc=ln===0&&sh<0;A.obs=L.o;A.hold=0;break;}}}}}}
  }else{
    let hold=false,ahead=null;   // держим сдвиг, пока обгоняемый не остался позади всем кузовом плюс rejoin
    for(const o of scan)if(o.lx>-(o.hw+sp.w/2+AIP.rejoin)&&Math.abs(o.ly+me)<lim(o)){hold=true;if(o.gap>0&&(!ahead||o.gap<ahead.gap))ahead=o;}
    if(A.onc&&ahead){                                          // идём по встречной, а обгоняемый ещё впереди: не появился ли встречный?
      const ca=Math.cos(fr.h),sa=Math.sin(fr.h);
      for(const o of cars){if(o===c||o.sink)continue;const dx=o.x-c.x,dy=o.y-c.y,lx=dx*ca+dy*sa,ly=-dx*sa+dy*ca,ov=o.vx*ca+o.vy*sa;
        if(lx<=0||ov>-.3||Math.abs(ly)>sp.h/2+o.spec.h/2+4)continue;
        const tm=(lx-o.spec.w/2-sp.w/2)/Math.max(.2,v-ov),tpass=(ahead.gap+2*ahead.hw+sp.w)/Math.max(.5,v-Math.max(0,ahead.v));
        if(tm<tpass+20){c.dodgeT=0;A.cool=AIP.cool*.5;A.hold=0;A.obs=null;break;}}}
    if(c.dodgeT&&(!c.routeOk||c.pi>c.tIdx||!hold)){c.dodgeT=0;A.cool=AIP.cool;A.obs=null;}
  }
  const want=c.dodgeT||0;
  if(c.dodge||want){const st=DODGE.rate*dt;c.dodge=cur+clamp(want-cur,-st,st);if(!want&&Math.abs(c.dodge)<.3)c.dodge=0;}
  return !!want;
}

// ---------- ПРЕДСКАЗАНИЕ СТОЛКНОВЕНИЙ ----------
// Прикидываем (по скоростям) положение своё и чужих кузовов на AIP.hor кадров вперёд. Столкновение с тем, кто едет поперёк:
// уступаем, если он справа, если мы поворачиваем налево через встречного, если он стоит на пути или если до удара меньше AIP.emerg.
// Люди уступают дорогу не станут — тормозим всегда. Возвращает предельную скорость (Infinity — всё чисто).
function aiThreat(c,cruise){
  if(!AIP.thr||c.ign>0)return Infinity;
  const sp=c.spec,ca=Math.cos(c.a),sa=Math.sin(c.a),vi=Math.max(Math.max(0,fwdOf(c)),1.2),mx=ca*vi,my=sa*vi,m=AIP.margin;
  const me={x:0,y:0,a:c.a,spec:{w:sp.w+m*2,h:sp.h+m*2}},ot={x:0,y:0,a:0,spec:{w:0,h:0}};
  let cap=Infinity;const lim=tc=>Math.max(0,(tc-14)/80)*cruise;
  for(const o of cars){if(o===c||o.sink||heliAir(o))continue;
    const rx=o.x-c.x,ry=o.y-c.y,rr=AIP.range+carRad(o);if(rx*rx+ry*ry>rr*rr)continue;
    const lx=rx*ca+ry*sa,ly=-rx*sa+ry*ca;if(lx<-(o.spec.w+sp.w)/2)continue;       // позади — не наша забота
    const dA=Math.abs(angDiff(o.a,c.a));if(dA<.45)continue;                        // едет туда же — это езда за передним
    const vo=Math.hypot(o.vx,o.vy),mg=dA>2.3?0:m;                                  // встречные в своих полосах не пугают
    me.spec.w=sp.w+mg*2;me.spec.h=sp.h+mg*2;ot.a=o.a;ot.spec.w=o.spec.w+mg*2;ot.spec.h=o.spec.h+mg*2;
    let tc=-1;for(let tk=6;tk<=AIP.hor;tk+=6){me.x=c.x+mx*tk;me.y=c.y+my*tk;ot.x=o.x+o.vx*tk;ot.y=o.y+o.vy*tk;if(carSep(me,ot)){tc=tk;break;}}
    if(tc<0)continue;
    const yieldMe=vo<.3||ly>0||(c.turnAng>.5&&!c.turnR&&dA>2.2)||(tc<AIP.emerg&&vo>.3);
    if(yieldMe)cap=Math.min(cap,lim(tc));}
  for(const p of peds){if(p.dead||p.up||p.z>1||p.lie)continue;
    const rx=p.x-c.x,ry=p.y-c.y;if(rx*rx+ry*ry>(AIP.range*.7)**2||rx*ca+ry*sa<0)continue;
    me.spec.w=sp.w+8;me.spec.h=sp.h+8;
    for(let tk=6;tk<=AIP.hor;tk+=6){me.x=c.x+mx*tk;me.y=c.y+my*tk;if(inCar(me,p.x+(p.vx||0)*tk,p.y+(p.vy||0)*tk,2)){cap=Math.min(cap,lim(tk));break;}}}
  return cap;
}

// ---------- ПОГОНЯ ----------
// Прямая видимость для машины: по линии от c к (x,y) нет стен (проверка кузовом: ось и оба борта). Не чаще раза в 0,15 с
function aiLine(c,x,y,kind=0){
  const cache=c.los||(c.los={}),r0=cache[kind];if(r0&&time-r0.t<.15)return r0.ok;
  const dx=x-c.x,dy=y-c.y,d=Math.hypot(dx,dy),n=Math.ceil(d/14),hw=c.spec.h/2,ux=dx/(d||1),uy=dy/(d||1);let ok=true;
  for(let i=1;i<n&&ok;i++){const px=c.x+dx*i/n,py=c.y+dy*i/n;
    if(aiWall(px,py)||aiWall(px-uy*hw,py+ux*hw)||aiWall(px+uy*hw,py-ux*hw))ok=false;}
  cache[kind]={t:time,ok};return ok;
}
const aiWall=(x,y)=>solidAt(x,y)&&!isLake(x,y);
// расстояния по улицам от каждого перекрёстка до точки P (Дейкстра из fire.js, кэш на секунду) — для выбора поворота в погоне
function chaseField(P){
  const k=(P.x/90|0)+','+(P.y/90|0),f=AIX.fld.get(k);if(f&&time-f.t<1.2)return f.D;
  if(AIX.fld.size>10)AIX.fld.clear();
  const D=goalDist({x:P.x,y:P.y});AIX.fld.set(k,{t:time,D});return D;
}
const chaseAim=c=>c.role==='intercept'&&c.icpt?c.icpt:player;
// Роли полицейских машин, раз в 0,4 с (и не чаще чем раз в PURSUIT.hold с на машину): ближайшая — таран, дальше по очереди —
// подрезание (доля cut_share), перехват (с intercept_min_stars: едет в точку впереди игрока и встаёт поперёк), остальные — таран.
// Игрок стоит или пешком — все ближние встают «коробочкой» вокруг.
function copRoles(){
  if(time-AIX.rt<.4)return;AIX.rt=time;
  const pc=player.car,pv=pc?Math.hypot(pc.vx,pc.vy):0,slow=!pc||pv<PURSUIT.surroundV,L=[];
  for(const c of cars)if(c.police&&!c.dead&&c.driver==='ai'&&!c.goal&&!c.rb&&!c.scene)L.push(c);
  const dd=c=>Math.hypot(c.x-player.x,c.y-player.y);L.sort((a,b)=>dd(a)-dd(b));
  const near=L.filter(c=>dd(c)<PURSUIT.surroundReach);let slot=0;
  L.forEach((c,i)=>{
    const d=dd(c);let role;
    if(slow&&d<PURSUIT.surroundReach){role='surround';c.slot=slot++;c.slotN=near.length;}
    else if(i===0)role='ram';
    else if(i%3===1)role=(c.cutter??(c.cutter=R()<PURSUIT.share))?'flank':'ram';
    else if(i%3===2&&stars()>=PURSUIT.interceptStars&&d>PURSUIT.interceptMin&&pc&&pv>PURSUIT.minSp)role='intercept';
    else role='ram';
    const passed=c.role==='intercept'&&d<c.spec.w*3.5;                              // игрок проскочил мимо перехватчика — теперь тот на хвост
    if(passed)role='ram';
    else if(c.role&&role!==c.role&&c.role!=='surround'&&role!=='surround'&&time-(c.roleT||0)<PURSUIT.hold)role=c.role;   // роль меняем не чаще, чем раз в hold секунд
    if(role==='intercept'&&!(pc&&pv>.05))role='ram';
    if(role!==c.role){c.role=role;c.roleT=time;}
    if(role==='intercept'){                                                         // точка впереди игрока по его ходу, у ближайшей улицы
      const h=pv>.05?Math.atan2(pc.vy,pc.vx):pc.a,D=clamp(pv*60*PURSUIT.intercept,200,900)*(1+.35*(i>>1)),q=nearest(player.x+Math.cos(h)*D,player.y+Math.sin(h)*D);
      c.icpt={x:q.x,y:q.y};}
    else c.icpt=null;});
}
// Разворот: цель за спиной (угол > 2,2 рад), улица двусторонняя — едем дугой на встречную полосу позади и перестраиваем маршрут,
// когда нос смотрит по ней (иначе погоня ушла бы вперёд до ближайшего перекрёстка). Не чаще раза в 8 с, не дольше 7 с.
// Возвращает [x, y, скорость] пока разворачиваемся, иначе null
function copUturn(c,aim,dA){
  if(!c.uturn){
    if(!c.routeOk||dA>1500||fwdOf(c)>3.8||time-(c.utT||-99)<8)return null;
    if(EDGES[c.e].ow||Math.abs(angDiff(Math.atan2(aim.y-c.y,aim.x-c.x),c.a))<2.2)return null;
    const q=nearest(c.x,c.y),e=EDGES[q.e];if(e.ow)return null;
    const dir=Math.cos(c.a-Math.atan2(q.ty,q.tx))>=0?1:-1,od=-dir,st=clamp(q.s+od*80,0,e.len),p=lanePt(e,od,od>0?st:e.len-st,laneOff(e,od,e.nl-1));
    c.uturn=time;c.utT=time;c.utP={x:p.x,y:p.y};c.utH=Math.atan2(q.ty*od,q.tx*od);}   // точка на встречной полосе позади и курс по ней — запоминаем на старте
  if(time-c.uturn>7||Math.abs(angDiff(c.a,c.utH))<.7){c.uturn=0;c.routeOk=false;return null;}
  return[c.utP.x,c.utP.y,1.7];
}
// Едем на цель напрямую (есть прямая видимость). P — точка цели (игрок или точка перехвата), dA — расстояние до неё. Возвращает [x, y, скорость]
function pursueDirect(c,P,dA){
  const sp=c.spec,pc=player.car&&player.car!==c?player.car:null,pv=pc?Math.hypot(pc.vx,pc.vy):0,role=c.role||'ram';
  const ph=pc?pc.a:(player.a||0),hx=pv>.05?pc.vx/pv:Math.cos(ph),hy=pv>.05?pc.vy/pv:Math.sin(ph),nx=-hy,ny=hx;
  let tx=P.x,ty=P.y,tsp=sp.max;
  if(role==='intercept'&&P===c.icpt){                                               // встаём поперёк дороги впереди игрока
    tsp=Math.min(sp.max,dA*.05);if(dA<sp.w*.6)tsp=0;return[tx,ty,tsp];}
  if(role==='surround'){                                                            // «коробочка»: своё место вокруг стоящего игрока
    const n=c.slotN||1,ang=(c.slot||0)*2*PI/n+Math.atan2(hy,hx)+PI,Rs=PURSUIT.surround+(pc?pc.spec.w/2:0);
    tx=P.x+Math.cos(ang)*Rs;ty=P.y+Math.sin(ang)*Rs;const ds=Math.hypot(tx-c.x,ty-c.y);tsp=Math.min(sp.max,ds*.06);
    if(ds<12){tsp=0;tx=P.x;ty=P.y;}return[tx,ty,tsp];}
  if(pc&&pv>.3){                                                                    // упреждение: целимся туда, где игрок будет, пока доедем
    const lead=clamp(dA/Math.max(1.5,Math.hypot(c.vx,c.vy)+1.5),0,PURSUIT.predict*60),qx=P.x+pc.vx*lead,qy=P.y+pc.vy*lead;
    if(aiLine(c,qx,qy,1)){tx=qx;ty=qy;}}
  const da=Math.abs(angDiff(Math.atan2(ty-c.y,tx-c.x),c.a));tsp=sp.max*(da>1.1?.45:1);
  if(!pc&&dA<80)tsp=.6;                                                             // игрок пешком — не давим
  else if(pc&&pv<.5&&dA<140)tsp=Math.min(tsp,1.2+dA*.012);                          // игрок стоит — подъезжаем, а не таранем на полном ходу
  if(pc&&pv>PURSUIT.minSp&&dA<pc.spec.w*3.5&&role==='ram'){                         // вплотную: бьём в заднюю четверть (PIT)
    const rs=c.sideP||(c.sideP=R()<.5?-1:1);tx+=-hx*pc.spec.w*.2+nx*rs*pc.spec.h*.32;ty+=-hy*pc.spec.w*.2+ny*rs*pc.spec.h*.32;}
  if(role==='flank'&&pc&&pv>PURSUIT.minSp&&dA<PURSUIT.reach){                       // подрезание: обгон сбоку, потом поворот перед носом и торможение
    const rx=c.x-pc.x,ry=c.y-pc.y,along=rx*hx+ry*hy,lat=rx*nx+ry*ny,L=pc.spec.w,D=pv*60*PURSUIT.lead+L;
    if(along<D*1.6){const sd=lat<0?-1:1,k=clamp((along-L*.3)/(L*1.2),0,1);
      tx=pc.x+hx*D+nx*sd*PURSUIT.side*(1-k);ty=pc.y+hy*D+ny*sd*PURSUIT.side*(1-k);
      tsp=Math.min(sp.max,k<1?pv*PURSUIT.over+.4:pv*PURSUIT.brake);}}
  return[tx,ty,tsp];
}
// Усы: проверяем курс на цель на три шага вперёд (ось и оба борта кузова: стены, машины, кроме цели). Занято — берём ближайший
// свободный угол (сначала в ту сторону, куда сворачивали в прошлый раз, чтобы не метаться). Возвращает [x, y, множитель скорости]
function aiAvoid(c,tx,ty,tgtCar){
  const sp=c.spec,fw=Math.max(0,fwdOf(c)),Lp=PURSUIT.feeler+fw*14,hw=sp.h/2,want=Math.atan2(ty-c.y,tx-c.x);
  const clear=ang=>{const dx=Math.cos(ang),dy=Math.sin(ang);
    for(let k=1;k<=3;k++){const d=Lp*k/3,x=c.x+dx*d,y=c.y+dy*d;
      if(aiWall(x,y)||aiWall(x-dy*hw,y+dx*hw)||aiWall(x+dy*hw,y-dx*hw))return(k-1)/3;
      for(const o of cars)if(o!==c&&o!==tgtCar&&!o.sink&&!heliAir(o)&&(o.x-x)**2+(o.y-y)**2<(Math.max(o.spec.w,o.spec.h)*.5+hw)**2)return(k-1)/3;}
    return 1;};
  const s0=clear(want);if(s0>=1){c.avs=0;return[tx,ty,1];}
  const sg=c.avs||1;let ba=want,bs=s0,bsg=0;
  out:for(const off of[.35,.7,1.1,1.6])for(const s of[sg,-sg]){const a=want+off*s,sc=clear(a);if(sc>bs){bs=sc;ba=a;bsg=s;if(sc>=1)break out;}}
  if(bsg)c.avs=bsg;
  return[c.x+Math.cos(ba)*Lp*1.4,c.y+Math.sin(ba)*Lp*1.4,clamp(.3+bs*.7,.3,1)];
}
