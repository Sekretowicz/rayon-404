// «Район 404» — посадка и выход, общие для игрока и NPC. Какое место, через какую дверь, обход кузова, движение внутрь и наружу.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
// Места — c.people (occupants.js). Оси машины: x — вперёд, y — вправо; борт s=1 — левый (-y), -1 — правый.
// Двери (vehicles.json): side_doors 4 — у задних мест свои боковые; 2 — назад пролезают через передние; rear_doors (фургоны) —
// задние пассажиры только через корму; у армейского грузовика — через задний борт в открытый кузов.
// Посадка: к двери → на ближнее сиденье → (место не здесь) переползти на своё. Выход — то же в обратную сторону.
// B — «каким путём»: {seat, s, row (боковая дверь: 0 — передняя, 1 — задняя), rear (через корму)}
'use strict';
const seatSide=(c,i)=>i===0?c.spec.wheelS:i===1?-c.spec.wheelS:i%2?-1:1;
const seatRow=i=>i<2?0:1;
const bedSeat=(c,i)=>c.type==='army'&&i>=UNITS.army.cab;   // место в открытом кузове: сидящего видно, крыши над ним нет
const seatBusy=(c,i)=>!!c.people[i]||!!(c.pass&&c.plSeat===i);
// усадить p именно на место i, а занято — на любое свободное (occupants.js › carSeat). Из peds убирает вызывающий
function seatAt(c,p,i){if(i>=0&&!seatBusy(c,i)){c.people[i]=p;return i;}return carSeat(c,p);}
// двери места: own — свои, иначе запасные (свою подпирает стена)
function seatDoors(c,i,own){
  const s=seatSide(c,i);
  if(i>1&&(c.spec.rear||bedSeat(c,i)))return own?[{s,row:0,rear:true}]:[{s,row:0},{s:-s,row:0}];
  return[{s:own?s:-s,row:i>1&&c.spec.sideDoors>2?1:0}];
}

// ---------- ТОЧКИ В ОСЯХ МАШИНЫ ----------
const carToLocal=(c,x,y)=>{const ca=Math.cos(c.a),sa=Math.sin(c.a),rx=x-c.x,ry=y-c.y;return[rx*ca+ry*sa,ry*ca-rx*sa];};
const carToWorld=(c,[x,y])=>{const ca=Math.cos(c.a),sa=Math.sin(c.a);return[c.x+ca*x-sa*y,c.y+sa*x+ca*y];};
const rowX=(c,row)=>doorHinge(c)-doorLen(c)*(.8+row);
// где стоит человек у двери (в осях машины), out — насколько от борта или кормы
const entryLocal=(c,B,out=BOARD.stand)=>B.rear?[-c.spec.w/2-1-out,0]:[rowX(c,B.row),-B.s*(c.spec.h/2+out)];
const entryPt=(c,B,out)=>carToWorld(c,entryLocal(c,B,out));
// сиденье впереди точки у двери (ближе к рулю): на долю BOARD.seatBack длины двери позади петли.
// У открытой машины салон виден — берём те же кресла, где рисуются сидящие (c.seatX из openRiders, render/vehicles.js)
const seatLocal=(c,s,row)=>[c.open&&c.seatX?c.seatX[row]:doorHinge(c)-doorLen(c)*(BOARD.seatBack+row),-s*c.spec.h*.24];
const seatPos=(c,i)=>bedSeat(c,i)?armyBedSeat(c,i):seatLocal(c,seatSide(c,i),seatRow(i));
// путь из (x,y) к двери: в обход кузова, а не сквозь него. Точки в осях машины, первая — старт
function boardRoute(c,B,x,y){
  const[lx,ly]=carToLocal(c,x,y),w=c.spec.w,h=c.spec.h,path=[[lx,ly]],D=entryLocal(c,B);
  if(B.rear){
    if(lx>-w/2-4){const q=ly<0?-1:1,o=q*Math.max(Math.abs(ly),h/2+9);path.push([lx,o],[-w/2-9,o]);}
  }else if(ly*-B.s<=h/2-2){
    const o=-B.s*(h/2+9);
    if(Math.abs(lx)<w/2+1){
      const cost=e=>Math.abs(lx-e)+Math.abs(D[0]-e)+(solidCircle(...carToWorld(c,[e,o]),5)?1e4:0),a=w/2+9,e=cost(a)<=cost(-a)?a:-a;
      path.push([e,ly],[e,o]);}
    else path.push([lx,o]);
  }
  path.push(D);
  return path;
}
const boardLen=P=>P.reduce((n,q,i)=>i?n+Math.hypot(q[0]-P[i-1][0],q[1]-P[i-1][1]):0,0);
// точка на пути, пройдя d пикселей: [x, y, направление] в осях машины
function boardRouteAt(P,d){
  for(let i=1;i<P.length;i++){const[ax,ay]=P[i-1],[bx,by]=P[i],L=Math.hypot(bx-ax,by-ay);
    if(d<=L||i===P.length-1){const u=L?Math.min(1,d/L):1;return[ax+(bx-ax)*u,ay+(by-ay)*u,Math.atan2(by-ay,bx-ax)];}
    d-=L;}
  return[P[0][0],P[0][1],0];
}

// ---------- ВЫБОР МЕСТА И ДВЕРИ ----------
const doorClear=(c,B)=>!solidCircle(...entryPt(c,B),5);
// посадка: goals — подходящие места; берём то, до чьей двери ближе идти (занятые отсеивает вызывающий). За руль можно и через
// пассажирскую дверь, если сиденье рядом свободно. Возвращает B с len или null — подойти некуда
function boardPlan(c,x,y,goals){
  let best=null;
  for(const own of[true,false]){
    for(const seat of goals){
      const doors=seatDoors(c,seat,own);
      if(own&&seat===0&&!seatBusy(c,1))doors.push({s:-seatSide(c,0),row:0});
      for(const D of doors){
        if(!doorClear(c,D))continue;
        const len=boardLen(boardRoute(c,D,x,y));
        if(!best||len<best.len)best={seat,...D,len};}}
    if(best)return best;}
  return null;
}
// выход с места seat: своя дверь, а если она в стене — запасная; null — выйти некуда
function exitPlan(c,seat){
  for(const own of[true,false])for(const D of seatDoors(c,seat,own))if(doorClear(c,D))return{seat,...D};
  return null;
}
// куда ставить вышедшего: перед его дверью на out px от кузова; выйти некуда — сама машина
function exitSpot(c,seat,out=10){
  const B=exitPlan(c,seat);if(!B)return[c.x,c.y];
  const q=entryPt(c,B,out);return solidCircle(...q,6)?entryPt(c,B):q;
}

// ---------- ДВИЖЕНИЕ ----------
// отрезки: дверь → сиденье у двери (E) → своё сиденье (G) → сел
function boardLegs(c,B){
  const bed=B.rear&&bedSeat(c,B.seat),D=entryLocal(c,B),
    E=B.rear?[bed?-c.spec.w/2+6:-c.spec.w*.18,0]:seatLocal(c,B.s,B.row),
    G=B.rear&&!bed?E:seatPos(c,B.seat),crawl=Math.hypot(G[0]-E[0],G[1]-E[1])>1;
  return{D,E,G,t1:BOARD.enter,t2:crawl?BOARD.crawl:0,t3:BOARD.settle};
}
const boardDur=(c,B)=>{const L=boardLegs(c,B);return L.t1+L.t2+L.t3;};
const exitDur=(c,B)=>{const L=boardLegs(c,B);return L.t1+L.t2;};
// где человек через tm секунд после того, как шагнул в дверь: {x, y, a, moving}
function boardPose(c,B,tm){
  const L=boardLegs(c,B),mix=(A,Z,u)=>[A[0]+(Z[0]-A[0])*u,A[1]+(Z[1]-A[1])*u],
    head=(A,Z)=>Math.atan2(Z[1]-A[1],Z[0]-A[0]),turn=(a,b,u)=>a+(((b-a)%(PI*2)+PI*3)%(PI*2)-PI)*Math.min(1,u);
  const in_=head(L.D,L.E),across=L.t2?head(L.E,L.G):in_;
  let P,a,moving=true;
  if(tm<L.t1){const u=Math.max(0,tm/L.t1);P=mix(L.D,L.E,u*u*(3-2*u));a=in_;}
  else if(tm<L.t1+L.t2){const u=(tm-L.t1)/L.t2;P=mix(L.E,L.G,u*u*(3-2*u));a=turn(in_,across,u*4);}
  else{P=L.G;moving=false;a=c.open?turn(across,0,(tm-L.t1-L.t2)/L.t3*1.5):across;}   // в открытой машине видно, как разворачивается по ходу; под крышей — не крутим, чтобы плечи не торчали
  const[x,y]=carToWorld(c,P);
  return{x,y,a:c.a+a,moving};
}
// выход: тот же путь задом наперёд, через tm секунд после того, как открылась дверь; лицом по ходу движения
function exitPose(c,B,tm){
  if(tm<=0){const q=boardPose(c,B,exitDur(c,B));return{x:q.x,y:q.y,a:c.a,moving:false};}
  const q=boardPose(c,B,exitDur(c,B)-tm);return{x:q.x,y:q.y,a:q.a+PI,moving:true};
}

// ---------- NPC ----------
// c.boarding — кто сейчас лезет внутрь или наружу; пока это идёт (boardHold), машина с водителем-ИИ стоит.
// Садящийся логически уже сидит (c.people) — здесь только то, что видно. Выходящий уже в peds (p.exit): ИИ его не ведёт,
// пока он не выберется и не дойдёт туда, куда его поставили
const boardWait=(c,B)=>B.rear&&c.spec.rear?BOARD.rearOpen*.6:BOARD.open;   // сколько ждать, пока приоткроется
function boardFx(c,p,B){
  if(!hasDoor(c)||c.dead)return;
  const[x,y]=carToLocal(c,p.x,p.y),A={p,seat:B.seat,s:B.s||1,row:B.row||0,rear:!!B.rear,t:0,door:0,x0:x,y0:y},D=boardLegs(c,A).D;
  A.pre=Math.max(boardWait(c,A),Math.hypot(D[0]-x,D[1]-y)/BOARD.reachSpeed);A.end=A.pre+boardDur(c,A);
  (c.boarding||(c.boarding=[])).push(A);
}
// p уже стоит там, куда его высадили (carOut) — показываем, как он туда выбрался. B — особый путь (пострадавший — через корму)
function exitFx(c,p,seat,B){
  p.exit=null;
  if(!hasDoor(c)||c.dead||c.sink||c.burnT>0||Math.hypot(c.vx,c.vy)>BOARD.exitV*2)return;   // на ходу и из горящей — выпрыгивают сразу
  if(Math.hypot(p.x-c.x,p.y-c.y)>c.spec.w/2+45)return;                              // высаживают в другом месте
  const P=B||exitPlan(c,seat);if(!P)return;
  const list=c.boarding||(c.boarding=[]),
    queue=list.filter(q=>q.out&&q.rear===!!P.rear&&(P.rear||q.s===P.s&&q.row===P.row)).length;   // из одной двери — по очереди
  const A={p,c,seat,s:P.s,row:P.row,rear:!!P.rear,out:true,t:-queue*BOARD.queue,door:0},[lx,ly]=carToLocal(c,p.x,p.y);
  const[tx,ty]=Math.abs(lx)<c.spec.w/2+4&&Math.abs(ly)<c.spec.h/2+4?entryPt(c,A):[p.x,p.y];
  A.path=boardRoute(c,A,tx,ty).reverse();A.len=boardLen(A.path);
  A.open=boardWait(c,A);A.leg=exitDur(c,A);A.end=A.open+A.leg+A.len/BOARD.reachSpeed;
  p.exit=A;list.push(A);exitPlace(c,A);
}
function exitPlace(c,A){
  const p=A.p,tm=A.t-A.open;
  let q;
  if(tm<A.leg)q=exitPose(c,A,tm);
  else{const[lx,ly,la]=boardRouteAt(A.path,(tm-A.leg)*BOARD.reachSpeed),[x,y]=carToWorld(c,[lx,ly]);q={x,y,a:c.a+la,moving:true};}
  p.x=q.x;p.y=q.y;p.a=q.a;A.moving=q.moving;if(q.moving)p.step+=dt*12*FOOT;
}
// из peds.js: человек ещё выбирается — ИИ ждёт. Машину убрали из мира — отпускаем
function boardExiting(p){
  const A=p.exit;if(A.c.boarding&&A.c.boarding.includes(A)&&cars.includes(A.c))return true;
  p.exit=null;return false;
}
const boardHold=c=>!!c.boarding&&c.boarding.some(A=>A.t<A.end);
const boardShown=(c,p)=>!!c.boarding&&c.boarding.some(A=>!A.out&&A.p===p&&A.t<A.end);   // ещё лезет — на сиденье не рисуем
function boardTick(c){
  if(!c.boarding)return;
  c.boarding=c.boarding.filter(A=>{
    // садящийся вышел обратно или убран сценой; выходящий погиб или уже сел снова; машина взорвалась
    if(c.dead||(A.out?A.p.dead||A.t<A.end&&A.p.exit!==A:!c.people.includes(A.p))){if(A.p.exit===A)A.p.exit=null;return false;}
    A.t+=dt;
    const opening=A.out?A.t>0&&A.t<A.open+A.leg:A.t<A.end-BOARD.settle;
    if(A.rear){if(opening)kickRear(c,.3);}
    else A.door=opening?Math.min(1,A.door+dt/BOARD.open):Math.max(0,A.door-dt/BOARD.close);
    if(A.out&&A.p.exit===A){exitPlace(c,A);if(A.t>=A.end)A.p.exit=null;}
    return A.t<A.end||A.door>0;});
  if(!c.boarding.length)c.boarding=null;
}

// ---------- РИСОВАНИЕ ----------
// после drawCar (render/world.js): NPC из c.boarding и игрок (JACK, player.js). Человек — поверх порога и двери, а всё, что
// внутри кромки кузова (ROOF_IN px от борта), рисуется заново поверх него: крыша накрывает. В кузове грузовика крыши нет —
// такие идут последним слоем, поверх всего
const ROOF_IN=2.4;
function drawBoarders(c){
  const under=[],over=[],add=(bed,moving,f)=>{if(bed)over.push(f);else if(moving||c.open)under.push(f);};   // уселся под крышей — ничего не торчит
  const man=(p,pose,shirt,skin,isPlayer)=>()=>
    drawPed(Object.assign({},p,{x:pose.x,y:pose.y,a:pose.a,inCar:true,lie:false,dead:false,aim:false,gest:0,punch:0,chat:null,speak:false,flash:0}),shirt,skin,isPlayer);
  for(const A of c.boarding||[]){
    if(A.t>=A.end)continue;
    let pose;
    if(A.out)pose={x:A.p.x,y:A.p.y,a:A.p.a,moving:A.moving};
    else if(A.t<A.pre){const D=boardLegs(c,A).D,u=A.t/A.pre,[x,y]=carToWorld(c,[A.x0+(D[0]-A.x0)*u,A.y0+(D[1]-A.y0)*u]);
      pose={x,y,a:c.a+Math.atan2(D[1]-A.y0,D[0]-A.x0),moving:true};}
    else pose=boardPose(c,A,A.t-A.pre);
    add(bedSeat(c,A.seat),pose.moving,man(A.p,pose,A.p.shirt,A.p.skin,false));}
  if(jackIn(c))add(bedSeat(c,JACK.seat),!JACK.hidden,man(player,player,PLAYER_LOOK.shirt,PLAYER_LOOK.skin,true));
  for(const f of under)f();
  if(under.length&&!c.open){
    const w=c.spec.w,h=c.spec.h;
    ctx.save();ctx.translate(c.x,c.y);ctx.rotate(c.a);ctx.beginPath();ctx.rect(-w/2+ROOF_IN,-h/2+ROOF_IN,w-ROOF_IN*2,h-ROOF_IN*2);ctx.clip();
    (CAR_DRAW[c.type]||drawSedanCar)(c,w,h);
    ctx.restore();}
  for(const f of over)f();
}
