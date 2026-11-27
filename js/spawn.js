// «Район 404» — появление машин и пешеходов, задания на угон.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- СПАВН ----------
// случайная улица в кольце minD..maxD вокруг игрока: берём точку в кольце и ближайшую к ней улицу
// (выбор улицы по всей карте на большой карте почти никогда не попадает в кольцо)
function edgeNear(minD,maxD,cx=player.x,cy=player.y){
  const a=R()*2*PI,d=minD+R()*(maxD-minD),x=cx+Math.cos(a)*d,y=cy+Math.sin(a)*d;
  let best=null,bd=UM(140);forSegsNear(x,y,s=>{const q=segD(x,y,s);if(q<bd){bd=q;best=s;}});
  return best?{e:EDGES[best.e],x,y}:null;
}
// cx,cy — центр кольца (по умолчанию игрок); away — не ближе этого к игроку (чтобы машина не возникла на глазах)
// точка внутри игровой карты (с запасом от края и внутри границы BOUND) — вне её ничего не появляется
function spawnInside(x,y,m=UM(120)){return x>m&&y>m&&x<MW-m&&y<MH-m&&inBound(x,y);}
function spawnRoadPos(minD,maxD,cx=player.x,cy=player.y,away=0,ok=null){   // ok(p) — дополнительное условие на точку
  for(let k=0;k<40;k++){
    const near=edgeNear(minD,maxD,cx,cy);if(!near)continue;
    const e=near.e,dir=e.ow||(R()<.5?1:-1);if(e.deadDir===dir)continue;   // не ставим машину лицом в тупик
    const L=e.lane[dir>0?0:1];if(L.length<3)continue;
    let i=1,bi=1e18;for(let tv=1;tv<L.length-1;tv++){const v=(L[tv].x-near.x)**2+(L[tv].y-near.y)**2;if(v<bi){bi=v;i=tv;}}
    const ln=(R()*e.nl)|0,p=lanePt(e,dir,L[i].s,laneOff(e,dir,ln)),q=L[i+1],dd=Math.hypot(p.x-cx,p.y-cy);   // полоса — любая из своего направления
    if(dd<minD||dd>maxD||Math.hypot(p.x-player.x,p.y-player.y)<away||!spawnInside(p.x,p.y))continue;
    if(cars.some(c=>Math.abs(c.x-p.x)+Math.abs(c.y-p.y)<80))continue;
    const r={x:p.x,y:p.y,a:Math.atan2(q.y-L[i].y,q.x-L[i].x),e:e.id,dir,i,ln};
    if(ok&&!ok(r))continue;
    return r;
  }
  return null;
}
function spawnCar(minD,maxD,police,force,at,ok){
  const p=at?spawnRoadPos(minD,maxD,at.x,at.y,at.away,ok):spawnRoadPos(minD,maxD,player.x,player.y,0,ok);if(!p)return null;
  const type=force?force:police?lawType():pickWeighted(trafficWeights());
  const c=makeCar(type,p.x,p.y,p.a,'ai');c.e=p.e;c.dir=p.dir;c.ln=p.ln;buildCarPath(c,EDGES[p.e].lane[p.dir>0?0:1][p.i].s+36,false);c.routeOk=true;
  const sp=police?3.4:2.1;c.vx=Math.cos(c.a)*sp;c.vy=Math.sin(c.a)*sp;
  cars.push(c);return c;
}
// случайная точка тротуара на расстоянии minD…maxD от игрока: {x,y,e,s,side} (e — id ребра пешеходного графа) или null
function sidewalkSpot(minD,maxD){
  for(let i=0;i<30;i++){const a=R()*2*PI,dd=minD+R()*(maxD-minD),nx=player.x+Math.cos(a)*dd,ny=player.y+Math.sin(a)*dd;
    let best=null,bd=UM(140);const cx=Math.floor(nx/HC),cy=Math.floor(ny/HC);
    for(let j=-1;j<=1;j++)for(let ii=-1;ii<=1;ii++){const arr=PSH.get(hkey(cx+ii,cy+j));if(arr)for(const si of arr){const sg=PSEG[si],v=segD(nx,ny,sg);if(v<bd){bd=v;best=sg;}}}
    if(!best)continue;const e=PEDGES[best.e],span=e.len-e.ta-e.tb;if(span<10)continue;
    const s=clamp(best.s0+R()*best.len,e.ta,e.len-e.tb),side=R()<.5?1:-1,q=pointAt(e,s),o=side*pedOff(e),x=q[0]-q[3]*o,y=q[1]+q[2]*o,d=Math.hypot(x-player.x,y-player.y);
    if(d<minD||d>maxD||!spawnInside(x,y)||solidCircle(x,y,7))continue;
    return{x,y,e:e.id,s,side};}
  return null;
}
function spawnPed(minD,maxD){
  const sp=sidewalkSpot(minD,maxD);if(!sp)return;const{x,y,s,side}=sp,e=PEDGES[sp.e];
  if(R()<TRAFFIC.street_gangs.chance){spawnStreetGang(x,y,pickWeighted(TRAFFIC.street_gangs.factions),e.id,s,side);return;}   // изредка на тротуаре — кучка банды, болтают
  const p=mkPed(x,y);p.e=e.id;p.s=s;p.side=side;p.dir=R()<.5?1:-1;peds.push(p);
  if(R()<TALK.pair){const a=R()*7,qx=x+Math.cos(a)*14,qy=y+Math.sin(a)*14;   // иногда — сразу двое, уже болтают
    if(!solidCircle(qx,qy,6)){const q=mkPed(qx,qy);Object.assign(q,{e:e.id,s,side,dir:-p.dir});peds.push(q);startChat([p,q],TALK.dur0+R()*(TALK.dur1-TALK.dur0));}}
}
function newMission(){
  const p=CM?spawnRoadPos(3000,9000)||spawnRoadPos(1500,15000):spawnRoadPos(1100,2800)||spawnRoadPos(600,4000);   // реальная карта: 300–900 м
  mission=p?{x:p.x,y:p.y}:null;
}
