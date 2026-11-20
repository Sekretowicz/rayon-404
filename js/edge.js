// Край мира: игрок уходит за пределы карты — проступает череп из пасхалки метро (drawSkull в metro.js), нарастает её вой
// и загорается надпись «404». Чем дальше за краем, тем непрозрачнее череп и громче звук; числа — data/edge.json (EDGE в data.js).
// Край — прямоугольник данных карты (у процедурного города — весь мир W) и, если есть, граница BOUND (world/buildings.js).
// На карте с границей полная сила — у стены запаса BBUF (дальше всё равно не пройти).
const EDGE_RX=CM?CM.meta.width*PXM:W,EDGE_RY=CM?CM.meta.height*PXM:W;
const EDGE_S={k:0,snd:null};                              // k — сглаженная сила 0…1; snd — узлы звука (создаются при первом выходе за край)
// на сколько px точка за краем карты (0 — внутри)
function edgeOut(x,y){
  const dx=Math.max(-x,0,x-EDGE_RX),dy=Math.max(-y,0,y-EDGE_RY);let d=Math.hypot(dx,dy);
  if(BOUND.length&&!inBound(x,y)){let m=Infinity;           // до ближайшей стороны границы
    for(const P of BOUND)for(let i=0,j=P.length-1;i<P.length;j=i++){const a=P[j],b=P[i],vx=b[0]-a[0],vy=b[1]-a[1],L=vx*vx+vy*vy;
      const u=L?clamp(((x-a[0])*vx+(y-a[1])*vy)/L,0,1):0;m=Math.min(m,Math.hypot(a[0]+vx*u-x,a[1]+vy*u-y));}
    d=Math.max(d,m);}
  return d;}
const edgeFade=()=>BOUND.length&&BBUF>0?Math.min(EDGE.fade,BBUF):EDGE.fade;
// сила эффекта: считается каждый кадр в updEdge (зовётся из main.js и тогда, когда игра на паузе — тогда гаснет)
function edgeTarget(){
  if(state!=='play'||METRO_P)return 0;                     // в метро своя пасхалка (поезд в депо как раз уезжает за край)
  return clamp(edgeOut(player.x,player.y)/edgeFade(),0,1);}
// вой: тот же хор пил с вибрато через перегруз и шипение, что в крике скримера (sfxScream), только длится,
// а тон ползёт вверх с силой (у крика — падает вниз за полторы секунды)
const EDGE_F=[392,466,554,830];
function edgeVoice(){engBus();const out=AC.createGain(),ws=AC.createWaveShaper(),n=1024,c=new Float32Array(n);
  for(let i=0;i<n;i++){const x=i/(n-1)*2-1;c[i]=Math.tanh(x*6);}ws.curve=c;ws.connect(out);out.gain.value=0;out.connect(AC.destination);
  const osc=EDGE_F.map(f=>{const o=AC.createOscillator(),l=AC.createOscillator(),lg=AC.createGain(),g=AC.createGain();o.type='sawtooth';
    o.frequency.value=f*.6;l.frequency.value=17+f/100;lg.gain.value=f*.06;g.gain.value=.22;
    l.connect(lg);lg.connect(o.frequency);o.connect(g);g.connect(ws);o.start();l.start();return o;});
  const s=AC.createBufferSource(),bp=AC.createBiquadFilter(),ng=AC.createGain();s.buffer=NOISE;s.loop=true;
  bp.type='bandpass';bp.frequency.value=900;bp.Q.value=.7;ng.gain.value=.5;s.connect(bp);bp.connect(ng);ng.connect(ws);s.start();
  return{out,osc,bp};}
// каждый кадр из main.js (on — игра не на паузе): сила, медленный урон (как сила × damage_hp_s, мимо бронежилета), звук
function updEdge(on){
  const tg=on?edgeTarget():0;EDGE_S.k+=(tg-EDGE_S.k)*Math.min(1,dt/EDGE.ease);if(EDGE_S.k<1e-3&&!tg)EDGE_S.k=0;
  if(tg>0&&EDGE_S.k>0&&!cyber&&!cyberDone)hurtPlayer(EDGE.dps*EDGE_S.k*dt,null,true);
  if(!AC)return;const k=edgeShown(),now=AC.currentTime;
  if(!EDGE_S.snd){if(!k)return;EDGE_S.snd=edgeVoice();}
  const S=EDGE_S.snd,live=!document.hidden;
  S.out.gain.setTargetAtTime(live?EDGE.vol*k**1.5:0,now,.08);
  EDGE_S.snd.osc.forEach((o,i)=>o.frequency.setTargetAtTime(EDGE_F[i]*(.6+.9*k),now,.1));
  S.bp.frequency.setTargetAtTime(700+1900*k,now,.1);}
// сила черепа на экране: расстояние за краем × заряд кибердемона (cyberdemon.js): пустой заряд — доля CYBER.floor, полный — всё
const edgeShown=()=>cyber||cyberDone?0:Math.min(1,EDGE_S.k*3)*(CYBER.floor+(1-CYBER.floor)*clamp(cyberVis,0,1));   // k×3: уже на небольшом заходе за край череп набирает полную силу вместе с зарядом
// поверх кадра (перед HUD): пелена, череп, красная виньетка, рябь и надпись — всё по силе k
function drawEdge(){const k=edgeShown();if(k<=0||state==='menu')return;const a=EDGE.alpha*k,rnd=Math.random;
  ctx.save();ctx.setTransform(DPR,0,0,DPR,0,0);
  ctx.fillStyle=`rgba(12,0,0,${a*.55})`;ctx.fillRect(0,0,VW,VH);
  const R=Math.min(VW,VH)*.36*(.85+.15*k),j=R*.05*k*k,fl=k>.6&&rnd()<(k-.6)*.4?.6:1;   // ближе к полной силе — трясётся и мерцает
  ctx.globalAlpha=a*fl;drawSkull(VW/2+(rnd()-.5)*j,VH/2+(rnd()-.5)*j,R,time);
  ctx.globalAlpha=1;const v=ctx.createRadialGradient(VW/2,VH/2,Math.min(VW,VH)*.3,VW/2,VH/2,Math.max(VW,VH)*.75);
  v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,`rgba(90,0,0,${.85*a})`);ctx.fillStyle=v;ctx.fillRect(0,0,VW,VH);
  ctx.fillStyle=`rgba(255,255,255,${.07*k})`;for(let i=0;i<(14*k|0);i++)ctx.fillRect(0,rnd()*VH,VW,1+rnd()*3);   // рябь
  const ta=clamp(k/EDGE.textAt,0,1),fs=Math.round(clamp(VW/16,22,46)),y=VH*.16;   // надпись проступает раньше черепа
  ctx.globalAlpha=ta;ctx.textAlign='center';ctx.lineJoin='round';
  const tx=VW/2+(rnd()-.5)*j*.3;ctx.font=`900 ${fs}px system-ui`;ctx.lineWidth=fs/6;ctx.strokeStyle='#000';ctx.strokeText(t('edge.title'),tx,y);
  ctx.fillStyle='#ff3030';ctx.fillText(t('edge.title'),tx,y);
  ctx.font=`700 ${Math.round(fs*.45)}px system-ui`;ctx.lineWidth=fs/9;ctx.strokeText(t('edge.hint'),VW/2,y+fs*.85);
  ctx.fillStyle='#f2e6d0';ctx.fillText(t('edge.hint'),VW/2,y+fs*.85);
  ctx.restore();}
