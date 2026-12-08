// «Район 404» — огонь после взрывов, горящие люди, плавание, вызов пожарной машины.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// ---------- ОГОНЬ ----------
// Взрыв машины оставляет несколько очагов (flames). Очаги одного места — «пожар» (fireSites): на него едет
// пожарная машина (vehicles.js › updAI, c.goal) и тушит струёй (water.js). Кто вошёл в огонь — загорается (p.burn, player.burn):
// теряет здоровье, пока не догорит, не окатят водой или не прыгнет в водоём. Числа — data/fire.json.
let flames=[],fireSites=[];
const rnd2=a=>a[0]+R()*(a[1]-a[0]);
const flameBlame=f=>f.byPl&&time-f.born<=BLAME_S;   // давний очаг от взрыва игрока — уже не его вина (law.json › blame_window_s)
function fireFromExplosion(c,byPl){
  let site=fireSites.find(s=>!s.done&&Math.hypot(s.x-c.x,s.y-c.y)<FIRE.merge+FIRE.scatter*2);
  if(!site){site={x:c.x,y:c.y,truck:null,t:0,done:false};fireSites.push(site);}
  const n=Math.round(rnd2(FIRE.n));
  for(let i=0;i<n;i++){const a=R()*2*PI,d=i?R()*FIRE.scatter:0,x=c.x+Math.cos(a)*d,y=c.y+Math.sin(a)*d;
    if(solidAt(x,y))continue;                        // в стене и в воде не горит
    flames.push({x,y,r:rnd2(FIRE.r),life:rnd2(FIRE.life),hp:FIRE.water,t:R()*9,site,byPl,born:time});}
}
// человек загорелся: by — игрок ли виноват (тогда за смерть — розыск)
function ignite(o,byPl){
  if(o===player){if(player.swim||player.car||player.fireproof||player.up)return;   // наверху (мост, платформа) огонь внизу не достаёт
if(!(player.burn>0))toast(t('toast.on_fire'),'#ff8a3a',2.4);player.burn=FIRE.burn;return;}
  if(o.dead||o.up)return;if(o.frozen>0){thaw(o);return;}   // огонь только растапливает лёд (freeze.js)
  o.burn=FIRE.burn;o.burnBy=o.burnBy||byPl;
}
function douse(o){if(o.burn>0){o.burn=0;puff(o.x,o.y,'#e6edf2',6,2,.8,6);}}
// капля воды упала на землю: гасит очаг под собой (вода «летит дугой», поэтому — только где падает)
function waterOnFlame(x,y){
  for(const f of flames)if((f.x-x)**2+(f.y-y)**2<(f.r+6)**2){f.hp-=1/(DROPS_PER_FRAME*60);if(f.hp<=0){f.life=0;puff(f.x,f.y,'#e6edf2',8,2.5,1.2,9);}return true;}
  return false;
}
function updFire(){
  const k=dt*60;
  // очаги: догорают, дымят, поджигают людей и машины в себе
  for(const f of flames){f.life-=dt;f.t+=dt;
    if(R()<.08*k)puff(f.x+(R()-.5)*f.r,f.y+(R()-.5)*f.r,R()<.6?'#555':'#ff7a1a',1,1.2,1.4,f.r*.7);
    for(const p of peds)if(!p.dead&&!p.up&&!(p.burn>0)&&(p.x-f.x)**2+(p.y-f.y)**2<(f.r+4)**2)ignite(p,flameBlame(f));
    if(!player.car&&!player.up&&state==='play'&&!(player.burn>0)&&(player.x-f.x)**2+(player.y-f.y)**2<(f.r+4)**2)ignite(player);
    for(const c of cars){if(c.dead||(c.spec.heli&&heliAloft(c)))continue;const dx=f.x-c.x,dy=f.y-c.y,ca=Math.cos(c.a),sa=Math.sin(c.a);
      if(Math.abs(dx*ca+dy*sa)<c.spec.w/2+f.r*.5&&Math.abs(-dx*sa+dy*ca)<c.spec.h/2+f.r*.5)damageCar(c,FIRE.carDps*dt,flameBlame(f),'fire');}}
  flames=flames.filter(f=>f.life>0);
  // горящие люди: урон, мечутся; горящий труп ещё немного дымит
  for(const p of peds){if(!(p.burn>0))continue;p.burn-=dt;
    if(R()<.3*k)puff(p.x,p.y,R()<.5?'#ff7a1a':'#ffcf3a',1,1.4,.4,4);
    if(p.dead){p.burn=Math.min(p.burn,2);continue;}
    if(!p.ffVictim)p.hp-=FIRE.pedDps*dt;            // пострадавший из миссии пожарного горит, пока не потушат или не выйдет время
    if(p.hp<=0){killPed(p,!!p.burnBy,0,0);p.skin='#3a2a20';continue;}
    if(!p.cop&&!p.bandit&&!(p.gang&&p.angry)&&(p.flee<=.2||R()<.02*k)){p.flee=1+R();p.fx=p.x+(R()-.5)*120;p.fy=p.y+(R()-.5)*120;}}   // бегает куда глаза глядят
  // игрок
  player.swim=!player.car&&!player.up&&maskAt(player.x,player.y)===2;
  if(player.burn>0){
    if(player.swim){douse(player);toast(t('toast.fire_out_water'),'#9ecbff',1.4);}
    else{player.burn-=dt;if(R()<.3*k)puff(player.x,player.y,R()<.5?'#ff7a1a':'#ffcf3a',1,1.4,.4,4);if(state==='play')hurtPlayer(FIRE.playerDps*dt);}}
  // пожары: погас последний очаг — всё; рядом с игроком — вызываем пожарную машину
  for(const s of fireSites){if(s.done)continue;
    if(!flames.some(f=>f.site===s)){s.done=true;continue;}
    const tr=s.truck,busy=tr&&cars.includes(tr)&&!tr.dead&&tr.driver==='ai'&&tr.goal===s;
    if(busy||state!=='play'||Math.hypot(s.x-player.x,s.y-player.y)>FIRE.maxD){s.t=0;continue;}
    s.t+=dt;if(s.t<FIRE.delay)continue;s.t=0;
    const c=spawnCar(FIRE.spawn[0],FIRE.spawn[1],false,'fire',{x:s.x,y:s.y,away:FIRE.spawn[0]*.7})   // недалеко от пожара, но не на глазах у игрока
      ||spawnCar(FIRE.spawn[0],FIRE.spawn[1],false,'fire');
    if(c){c.goal=s;c.routeOk=false;s.truck=c;}}
  fireSites=fireSites.filter(s=>!s.done||cars.some(c=>c.goal===s));
  for(const c of cars)if(c.goal&&(c.goal.done||c.dead||c.driver!=='ai')){c.goal=null;c.hoseAt=null;c.routeOk=false;}   // потушили, угнали, разбили — дальше обычный трафик
}
// расстояния по улицам от каждого перекрёстка до места (Дейкстра; считается один раз на пожар) — для chooseNext
function goalDist(g){
  if(g.dist)return g.dist;
  const q=nearest(g.x,g.y),e=EDGES[q.e],D=new Float64Array(NODES.length).fill(1e18),H=[];
  const push=(n,d)=>{if(d>=D[n])return;D[n]=d;H.push([d,n]);let i=H.length-1;while(i>0){const j=(i-1)>>1;if(H[j][0]<=H[i][0])break;[H[i],H[j]]=[H[j],H[i]];i=j;}};
  const pop=()=>{const top=H[0],last=H.pop();if(H.length){H[0]=last;let i=0;for(;;){const l=2*i+1,r=l+1;let m=i;if(l<H.length&&H[l][0]<H[m][0])m=l;if(r<H.length&&H[r][0]<H[m][0])m=r;if(m===i)break;[H[i],H[m]]=[H[m],H[i]];i=m;}}return top;};
  push(e.a,q.s);push(e.b,e.len-q.s);
  while(H.length){const[d,n]=pop();if(d>D[n])continue;for(const id of NODES[n].edges){const f=EDGES[id];push(f.a===n?f.b:f.a,d+f.len);}}
  return g.dist={e:q.e,d:D};
}
// очаг, который пожарная машина может достать струёй отсюда (ближайший), или null
function flameInReach(c,site){
  const W=c.spec.water,bx=c.x+Math.cos(c.a)*FIRE_NZ.x,by=c.y+Math.sin(c.a)*FIRE_NZ.x;let best=null,bd=(W.range*.92)**2;
  for(const f of flames){if(f.site!==site)continue;const d=(f.x-bx)**2+(f.y-by)**2;if(d<bd&&Math.abs(angDiff(Math.atan2(f.y-by,f.x-bx),c.a))<W.arc){bd=d;best=f;}}
  return best;
}
// ---------- РИСОВАНИЕ ОГНЯ ----------
function flameAt(x,y,s,seed){                   // язычки пламени: три слоя капель, мерцают
  ctx.fillStyle='rgba(255,120,30,.16)';ctx.beginPath();ctx.arc(x,y,s*1.9,0,7);ctx.fill();
  for(const[col,k]of[['#e8361a',1],['#ff9a2a',.68],['#ffe06a',.36]]){ctx.fillStyle=col;ctx.beginPath();
    for(let i=0;i<5;i++){const a=i*1.26+seed,w=Math.sin(time*11+i*2.1+seed)*.22+.85,r=s*k*w,ox=Math.cos(a)*s*.35*k,oy=Math.sin(a)*s*.35*k;
      ctx.moveTo(x+ox+r,y+oy);ctx.arc(x+ox,y+oy,r,0,7);}
    ctx.fill();}
}
function drawFires(){
  for(const f of flames){const fade=Math.min(1,f.life/3);flameAt(f.x,f.y,f.r*(.55+.45*fade),f.t);}
  for(const c of cars)if(c.burnT>0&&!c.dead&&!c.sink){const k=c.spec.w/4;flameAt(c.x+Math.cos(c.a)*k,c.y+Math.sin(c.a)*k,Math.min(12,c.spec.h*.45),c.x*.01);   // горящая машина: пламя из-под капота
    if(c.ffBurn)flameAt(c.x-Math.cos(c.a)*k,c.y-Math.sin(c.a)*k,Math.min(9,c.spec.h*.35),c.y*.01);}   // на вызове пожарного — горит вся
  for(const p of peds)if(p.burn>0&&!p.dead)flameAt(p.x,p.y,6,p.step);
  if(player.burn>0&&!player.car)flameAt(player.x,player.y,6,player.step);
  if(player.swim&&state!=='menu'){ctx.strokeStyle='rgba(200,230,255,.55)';ctx.lineWidth=1.2;   // круги на воде вокруг плывущего
    for(let i=0;i<2;i++){const q=(time*.9+i*.5)%1;ctx.globalAlpha=1-q;ctx.beginPath();ctx.arc(player.x,player.y,9+q*12,0,7);ctx.stroke();}ctx.globalAlpha=1;}
}
