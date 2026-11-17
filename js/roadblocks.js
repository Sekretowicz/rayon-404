// «Район 404» — блокпосты силовиков на широких проспектах (law.json › roadblocks).
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// С RBLK.minStars звёзд впереди по ходу машины игрока, за краем экрана, поперёк проспекта встают машины,
// перед ними — бойцы лицом к игроку (держат позицию; к вставшей машине игрока ближе RBLK.post — бегут вытаскивать водителя). С RBLK.spikes звёзд перед машинами — шипы.
// Блокпост снимается, когда игрок его проехал или ушёл далеко (только за кадром); розыск упал — бойцы садятся
// в машины и уезжают как обычные наряды. В переулках блокпостов нет: от них уходят дворами.
let roadblocks=[],rbT=0,rbEdges=null,rbEdgesOf=null;
function rbCandidates(){                              // проспекты и широкие улицы (кэш на текущий граф дорог)
  if(rbEdgesOf===EDGES)return rbEdges;rbEdgesOf=EDGES;
  rbEdges=EDGES.filter(e=>(e.pr>=RBLK.rank&&2*e.hw/PXM>=RBLK.minW||e.pr>=1&&2*e.hw/PXM>=RBLK.wideW)&&e.len-e.ta-e.tb>e.hw*2+UM(60)).map(e=>{
    let x0=1e18,y0=1e18,x1=-1e18,y1=-1e18;for(const p of e.pts){x0=Math.min(x0,p[0]);y0=Math.min(y0,p[1]);x1=Math.max(x1,p[0]);y1=Math.max(y1,p[1]);}
    return{e,x0,y0,x1,y1};});
  return rbEdges;
}
// точка за краем экрана (m — запас в px мира)
function offScreen(x,y,m=60){const z=cam.z||1;return Math.abs(x-cam.x)>VW/2/z+m||Math.abs(y-cam.y)>VH/2/z+m;}
// где поставить: точка на проспекте впереди по курсу, ближе всего к линии движения
function rbPlace(){
  const c=player.car,sp=Math.hypot(c.vx,c.vy),hx=c.vx/sp,hy=c.vy/sp,[d0,d1]=RBLK.dist,mid=(d0+d1)/2;
  let best=null,bs=1e9;
  for(const q of rbCandidates()){
    if(q.x1<player.x-d1||q.x0>player.x+d1||q.y1<player.y-d1||q.y0>player.y+d1)continue;
    const e=q.e,a=e.ta+e.hw+UM(30),b=e.len-e.tb-e.hw-UM(30);
    for(let s=a;s<=b;s+=UM(20)){
      const p=pointAt(e,s),dx=p[0]-player.x,dy=p[1]-player.y,d=Math.hypot(dx,dy);if(d<d0||d>d1)continue;
      const ang=Math.acos(clamp((dx*hx+dy*hy)/d,-1,1));if(ang>RBLK.ang)continue;
      if(!offScreen(p[0],p[1],UM(30)))continue;
      if(roadblocks.some(r=>Math.hypot(r.x-p[0],r.y-p[1])<d1*.6))continue;
      const sc=ang+Math.abs(d-mid)/mid*.4;if(sc<bs){bs=sc;best={e,s,p};}}
  }
  return best;
}
function spawnRoadblock(){
  const pl=rbPlace();if(!pl)return false;
  const{e,p}=pl,x=p[0],y=p[1],tx=p[2],ty=p[3],nx=-ty,ny=tx,hw=e.hw;
  const side=(player.x-x)*tx+(player.y-y)*ty>0?1:-1;   // с какой стороны едет игрок (вдоль дороги)
  const near=o=>Math.abs((o.x-x)*tx+(o.y-y)*ty)<UM(40)&&Math.abs((o.x-x)*nx+(o.y-y)*ny)<hw+UM(10);
  if(cars.some(o=>near(o)&&(o===player.car||o.police||o.bandit||o.goal)))return false;
  cars=cars.filter(o=>!near(o));                        // трафик с этого места убираем (оно за кадром)
  const type=lawType(true),spec=SPECS[type],n=clamp(Math.round(2*hw/(spec.w*.85)),RBLK.cars[0],RBLK.cars[1]);
  const rb={x,y,tx,ty,hw,side,e:e.id,minD:Math.hypot(player.x-x,player.y-y),done:false,spikes:null,type};
  const base=Math.atan2(ny,nx);
  for(let i=0;i<n;i++){
    const o=n>1?(i/(n-1)*2-1)*(hw-spec.w*.3):0,alt=i%2?1:-1;   // поперёк дороги, «ёлочкой»: соседние сдвинуты вдоль и повёрнуты
    const cx=x+nx*o+tx*alt*(spec.h*.55),cy=y+ny*o+ty*alt*(spec.h*.55),a=base+alt*.3;
    const c=makeCar(type,cx,cy,a,null);if(carHits(c,cx,cy,a))continue;
    c.rb=rb;c.copsOut=true;cars.push(c);
    const u=UNITS[type]||UNITS.police,M=Math.min(RBLK.crewMax,n*RBLK.crew),k=Math.min(RBLK.crew,crewOf(c),Math.floor((i+1)*M/n)-Math.floor(i*M/n));   // бойцы — поровну по машинам, всего не больше crewMax
    for(let j=0;j<k;j++){                                // бойцы — перед машиной, лицом к игроку: открывают огонь сразу
      const bx=cx+tx*side*(spec.w*.5+12)+nx*(j-(k-1)/2)*16,by=cy+ty*side*(spec.w*.5+12)+ny*(j-(k-1)/2)*16;
      if(solidCircle(bx,by,7))continue;
      const pd=mkPed(bx,by);Object.assign(pd,{cop:true,unit:type,uni:type==='police',car:c,hp:u.hp,shirt:u.shirt,gun:u.gun,cd:COP.react+R()*.6,aim:false,flash:0,det:0,da:0,
        rb,post:{x:bx,y:by}});
      pd.a=Math.atan2(player.y-by,player.x-bx);peds.push(pd);}
    c.troops=c.cab=0;                                  // машины блокпоста пустые: весь экипаж снаружи (у армии — и кузов)
  }
  if(!cars.some(c=>c.rb===rb))return false;
  if(stars()>=RBLK.spikes){const s=side*(spec.w*.5+UM(36));rb.spikes={x:x+tx*s,y:y+ty*s,len:hw};}   // шипы — перед машинами, со стороны игрока
  roadblocks.push(rb);return true;
}
// блокпост отпущен: машины и бойцы дальше живут по обычным правилам (сядут и уедут, исчезнут вдали)
function rbRelease(rb){rb.done=true;for(const c of cars)if(c.rb===rb){c.rb=null;c.copsOut=peds.some(p=>p.car===c&&p.cop&&!p.dead);}for(const p of peds)if(p.rb===rb){p.rb=null;p.post=null;}}
function resetRoadblocks(){cars=cars.filter(c=>!c.rb||c===player.car);peds=peds.filter(p=>!p.rb);roadblocks=[];rbT=0;}
function updRoadblocks(){
  if(!RBLK)return;
  const s=stars();
  // шипы: пробивают шины всем, кто по ним проехал (кроме гусениц и непробиваемых шин)
  for(const rb of roadblocks){const sp=rb.spikes;if(!sp)continue;
    for(const c of cars){if(c.flat||c.spec.tracks||c.dead||Math.hypot(c.vx,c.vy)<.6)continue;
      const dx=c.x-sp.x,dy=c.y-sp.y,al=dx*rb.tx+dy*rb.ty,ac=dx*-rb.ty+dy*rb.tx,da=c.a-Math.atan2(rb.ty,rb.tx);
      const ext=c.spec.w/2*Math.abs(Math.cos(da))+c.spec.h/2*Math.abs(Math.sin(da));
      if(Math.abs(al)<ext+3&&Math.abs(ac)<sp.len){
        if(c.spec.bpTires){if(c.spiked!==rb){c.spiked=rb;puff(c.x,c.y,'#ffd27a',6,3,.35,2);   // непробиваемые шины (vehicles.json › bulletproof_tires): только искры
          if(c===player.car)toast(t('toast.tires_held'),'#ffe27a',1.6);}continue;}
        c.flat=true;puff(c.x,c.y,'#cfcfcf',8,3,.5,4);
        if(c===player.car){toast(t('toast.tires_popped'),'#ff8a3a',2);shake=Math.max(shake,6);}}}}
  for(const rb of roadblocks){
    if(rb.done)continue;
    if(s<RBLK.minStars||state!=='play'){rbRelease(rb);continue;}
    const d=Math.hypot(player.x-rb.x,player.y-rb.y);rb.minD=Math.min(rb.minD,d);
    if(d>rb.minD+RBLK.dist[1]*.6||d>RBLK.dist[1]*1.6)rb.leaving=true;   // проехал или ушёл
    if(rb.leaving){const all=[...cars.filter(c=>c.rb===rb),...peds.filter(p=>p.rb===rb)];
      if(all.every(o=>offScreen(o.x,o.y)||o.dead)){cars=cars.filter(c=>c.rb!==rb||c.dead||c===player.car);peds=peds.filter(p=>p.rb!==rb||p.dead);rbRelease(rb);}}
  }
  roadblocks=roadblocks.filter(rb=>!rb.done||(rb.spikes&&!offScreen(rb.spikes.x,rb.spikes.y,rb.hw)));   // шипы на виду не пропадают
  if(s<RBLK.minStars||state!=='play'){rbT=0;return;}
  rbT-=dt;
  const c=player.car;
  if(rbT<=0&&c&&!c.dead&&Math.hypot(c.vx,c.vy)>1.5&&roadblocks.filter(r=>!r.done).length<RBLK.max){
    rbT=spawnRoadblock()?RBLK.every[s]:1.5;}           // не нашлось места — попробуем чуть позже
}
// препятствие для трафика: перед блокпостом машины встают в очередь (и не пытаются протиснуться)
function rbAhead(chk){for(const rb of roadblocks)if(!rb.done&&(chk(rb.x,rb.y,rb.hw+10)||rb.spikes&&chk(rb.spikes.x,rb.spikes.y,rb.hw+10)))return true;return false;}   // и до шипов
function drawSpikes(L,Rr,Tp,B){
  for(const rb of roadblocks){const sp=rb.spikes;if(!sp||sp.x<L-sp.len||sp.x>Rr+sp.len||sp.y<Tp-sp.len||sp.y>B+sp.len)continue;
    ctx.save();ctx.translate(sp.x,sp.y);ctx.rotate(Math.atan2(rb.ty,rb.tx)+PI/2);   // ось x — поперёк дороги
    ctx.fillStyle='rgba(0,0,0,.35)';ctx.fillRect(-sp.len+2,-2,sp.len*2,7);
    ctx.fillStyle='#2b2b30';ctx.fillRect(-sp.len,-3,sp.len*2,6);
    ctx.fillStyle='#c8ccd2';for(let x=-sp.len+4;x<sp.len-2;x+=8){ctx.beginPath();ctx.moveTo(x-2.5,-3);ctx.lineTo(x,-7);ctx.lineTo(x+2.5,-3);ctx.moveTo(x-2.5,3);ctx.lineTo(x,7);ctx.lineTo(x+2.5,3);ctx.fill();}
    ctx.fillStyle='#ffd23a';ctx.fillRect(-sp.len-3,-4,4,8);ctx.fillRect(sp.len-1,-4,4,8);
    ctx.restore();}
}
