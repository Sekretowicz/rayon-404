// «Район 404» — сцены за окном метро: пока игрок едет в поезде, в городе вдоль линии творится криминальный трэш.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
// Поезд с игроком отошёл от станции — на этот перегон задумывается сцена (sceneDepart): заданная в
// metro.json › lines › <карта> › scenes (по паре соседних станций, в любую сторону) или случайная (scenes › random_chance,
// вид — по весам kinds). Место — точка на улице у линии: не под пролётом эстакады (min_offset_m от её края) и не дальше,
// чем видно из вагона (view_share полуэкрана при масштабе поездки, max_offset_m). Улица задана (street, ё = е) — точка на ней,
// ближайшая к линии на этом перегоне; не нашлась — любая улица у линии.
// Неподвижная сцена (кордон, разборка, поджог) ставится, когда до места по ходу поезда остаётся полдиагонали экрана
// (+ stage_extra_m): за краем кадра, и поезд подъезжает к уже идущему бою. Погоня ставится, когда поезд отъехал от станции: позади него
// за кадром (behind_m), по улице вдоль линии, и обгоняет поезд (удирающий не уходит вперёд дальше lead_m — ждёт).
// Участники — обычные люди и машины игры с меткой сцены (p.scene, c.scene): копы (p.cop) и бандиты (p.gang) воюют друг
// с другом (sceneActor вместо их обычного ИИ, в игрока не целятся), машины погони едут по режиму 'scene' в updAI (vehicles.js).
// Сцена кончается, когда её участники keep_s секунд за кадром (или прошло max_s): метки снимаются, и дальше все живут
// как обычно — копы садятся в машины и уезжают, бандиты остывают, население убирает их вдали.
// Числа — data/metro.json › scenes, вид из вагона — camera.json › auto_zoom › metro_ride, metro_look_s.
const SCN=METRO.scenes;
let SCENES=[],scenePlan=null,sceneLeg='',sceneTrN=0,sceneLeanV=0;   // sceneLeanV — сдвиг камеры вбок к сцене (metroLook), px            // идущие сцены; задуманная на этот перегон; какой перегон уже разыгран
const sceneName=s=>String(s||'').toLowerCase().replace(/ё/g,'е');
const sceneLabel=s=>/^r_/.test(s||'')?'':s||'';   // улица сцены для сводки: id дороги (r_…) — без имени
function metroScenesReset(){SCENES=[];scenePlan=null;sceneLeg='';sceneLeanV=0;}
// игрок едет в поезде (не заходит и не выходит)
const metroRiding=()=>!!METRO_P&&METRO_P.mode==='ride'&&trains.includes(METRO_P.tr);
// масштаб камеры в поезде (как в update.js; берём больший из текущего и целевого — видно не больше)
function sceneZoom(){const auto=!camManual();
  return Math.max(cam.z||1,clamp(Math.min(VW,VH)/520,.62,1.25)*zoomMul*camPreset()*(auto?CAMERA.metroRide:1));}
// насколько далеко в сторону от оси видно из вагона (px)
const sceneReach=()=>Math.min(SCN.maxOff,SCN.view*Math.min(SIMVIEW.rw,SIMVIEW.rh));
// полдиагонали экрана при масштабе поездки (px)
const sceneHalfDiag=()=>Math.hypot(SIMVIEW.rw,SIMVIEW.rh);
// полуширина эстакады в точке оси s: под ней сцены не видно
const sceneDeckHw=s=>metroHt(s)+METRO.trainW/2+METRO.edge;

// ---------- МЕСТО ----------
// «Улица» сцены — ломаная с длиной по точкам (cum), как ребро дороги EDGES (pointAt в world/roads.js): либо само ребро,
// либо пешеходная дорожка FOOTS (аллея вдоль линии — для погони и разборки годится и она; полуширина — не меньше проезда).
// f — дорожка FOOTS или проезд DROADS (у обоих pts, имя, rid; ширина — w или hw)
function footPoly(f){if(f.poly)return f.poly;const c=[0];
  for(let i=1;i<f.pts.length;i++)c.push(c[i-1]+Math.hypot(f.pts[i][0]-f.pts[i-1][0],f.pts[i][1]-f.pts[i-1][1]));
  return f.poly={pts:f.pts,cum:c,len:c[c.length-1],hw:Math.max(f.hw||f.w/2,UM(16)),ta:0,tb:0,nl:1,name:f.name||'',foot:true};}
// дорожки по ячейкам HC (строится при первой сцене)
let FOOT_IDX=null;
function footsNear(x,y,cb){
  if(!FOOT_IDX){FOOT_IDX=new Map();FOOTS.forEach((f,i)=>{for(let j=0;j+1<f.pts.length;j++){const[a0,a1]=f.pts[j],[b0,b1]=f.pts[j+1],n=Math.ceil(Math.hypot(b0-a0,b1-a1)/(HC/2))||1;
    for(let k=0;k<=n;k++){const key=Math.floor((a0+(b0-a0)*k/n)/HC)+':'+Math.floor((a1+(b1-a1)*k/n)/HC);if(!FOOT_IDX.has(key))FOOT_IDX.set(key,new Set());FOOT_IDX.get(key).add(i);}}});}
  const cx=Math.floor(x/HC),cy=Math.floor(y/HC);for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const a=FOOT_IDX.get((cx+i)+':'+(cy+j));if(a)for(const n of a)cb(footPoly(FOOTS[n]));}}
// улицы-кандидаты: с именем nm — все его куски (дороги и дорожки); без имени — всё у оси линии в [s0, s1]
function scenePolys(nm,s0,s1){const out=new Set();
  if(nm){for(const e of EDGES)if(sceneName(e.name)===nm||e.raw&&e.raw.rid===nm)out.add(e);   // nm — имя улицы или id дороги карты (r_…)
    for(const f of FOOTS)if(f.name&&sceneName(f.name)===nm||f.rid===nm)out.add(footPoly(f));
    if(!out.size)for(const r of DROADS)if(r.rid===nm)out.add(footPoly(r));}   // проезд без трафика (двор, служебный) — только по id: по нему ездят лишь сцены
  else for(let s=Math.max(0,s0);s<=Math.min(MLINE.len,s1);s+=HC*.8){const[x,y]=metroAt(s,0);forSegsNear(x,y,g=>out.add(EDGES[g.e]));footsNear(x,y,f=>out.add(f));}
  return out;}
// обойти точки улицы e через каждые step px: cb(x, y, s по улице, ось линии q = {s, v})
function scenePolyWalk(e,step,cb){const P=e.pts;
  for(let i=0;i+1<P.length;i++){const[a0,a1]=P[i],[b0,b1]=P[i+1],l=e.cum[i+1]-e.cum[i],n=Math.max(1,Math.ceil(l/step));
    for(let k=(i?1:0);k<=n;k++){const x=a0+(b0-a0)*k/n,y=a1+(b1-a1)*k/n,q=metroLocal(x,y);if(q)cb(x,y,e.cum[i]+l*k/n,q);}}}
// видно ли из вагона точку в q.v от оси (и не под пролётом); hw — полуширина улицы
const sceneSees=(q,hw,far=1)=>{const av=Math.abs(q.v);return av>=sceneDeckHw(q.s)+SCN.minOff+hw*.5&&av<=sceneReach()*far;};   // far — во сколько раз дальше можно (погоня: камера смотрит в её сторону)
// точка на улице у линии с осью s в [s0, s1]: {e (улица), s (по ней), x, y, tx, ty (вдоль неё), ls (по оси линии), v (вбок от оси)}.
// street — только эта улица; need — сколько улицы нужно по обе стороны от точки (px); ends — сцена из двух групп в ends
// по обе стороны вдоль улицы: из вагона должно быть видно обе (середина может быть и под эстакадой — поезд проедет над боем),
// иначе — саму точку. Дороги лучше дорожек, ближе к линии лучше
// cross — улица пересекает линию: концы ends — по разные стороны от неё; rank — только дороги с трафиком не мельче этого ранга
// (e.pr: 0 — переулок, 1 — улица, 3 — проспект, 5 — магистраль), чем крупнее, тем лучше
function sceneSpot(s0,s1,street,need,ends,cross,rank){
  const reach=sceneReach();let best=null,bs=1e18;
  for(const e of scenePolys(street?sceneName(street):null,s0,s1)){if(e.len-e.ta-e.tb<need*2||rank!=null&&(e.foot||!(e.pr>=rank)))continue;
    scenePolyWalk(e,14,(x,y,es,q)=>{if(q.s<s0||q.s>s1||es<e.ta+need||es>e.len-e.tb-need)return;
      let far=Math.abs(q.v);
      if(ends){far=0;let sg=0;const en=cross?Math.max(ends,sceneDeckHw(q.s)+SCN.minOff+e.hw*.5+30):ends;   // поперёк линии: концы — за пролётом с учётом ширины улицы
        for(const k of[-1,1]){const p=pointAt(e,es+k*en),g=metroLocal(p[0],p[1]);if(!g||!sceneSees(g,e.hw))return;far=Math.max(far,Math.abs(g.v));sg+=Math.sign(g.v);}
        if(cross&&sg!==0)return;}
      else if(!sceneSees(q,e.hw))return;
      const sc=far+(e.foot?reach*.5:0)-(rank!=null?e.pr*reach*.3:0)+R()*reach*.3;
      if(sc<bs){const p=pointAt(e,es);bs=sc;best={e,s:es,x:p[0],y:p[1],tx:p[2],ty:p[3],ls:q.s,v:q.v};}});}
  return best;}
// трек погони: точки улиц с именем nm (или одной улицы e) по ходу поезда dir с осью s от sA до sB, по одну сторону линии
// и в поле зрения из вагона, через ~30 px; первый по ходу сплошной кусок — [[x, y, s оси, v], …] или null;
// за концом улицы трек продолжается вдоль эстакады (по пустырям и дворам) до конца перегона или первого дома
function sceneTrack(nm,e0,sA,sB,dir){const pts=[];
  const far=sceneReach()*(1+SCN.lean),near=q=>Math.abs(q.v)<sceneDeckHw(q.s)+SCN.minOff;   // near — у самой эстакады или под ней: годится с любой стороны
  for(const e of nm?scenePolys(nm):[e0])scenePolyWalk(e,20,(x,y,es,q)=>{if((q.s-sA)*dir<0||(q.s-sB)*dir>0||Math.abs(q.v)>far)return;pts.push([x,y,q.s,q.v,near(q)]);});
  if(pts.length<6)return null;
  pts.sort((a,b)=>(a[2]-b[2])*dir);const st=pts.find(p=>!p[4]),side=st?Math.sign(st[3]):1,P=pts.filter(p=>p[4]||Math.sign(p[3])===side);   // сторона — та, где улица начинается
  const out=[];for(const p of P){const l=out[out.length-1];if(!l||Math.hypot(p[0]-l[0],p[1]-l[1])>=30&&(p[2]-l[2])*dir>=12)out.push(p);}
  const runs=[[]];for(const p of out){const l=runs[runs.length-1].slice(-1)[0];if(l&&Math.hypot(p[0]-l[0],p[1]-l[1])>400)runs.push([]);runs[runs.length-1].push(p);}
  const run=runs.find(r=>r.length>=12);if(!run)return null;
  // улица кончилась раньше перегона — дальше напрямик вдоль эстакады на том же отступе, пока не упрётся в дом
  const l=run[run.length-1];for(let s=l[2]+dir*40;(sB-s)*dir>0;s+=dir*40){const[x,y]=metroAt(s,l[3]);if(solidCircle(x,y,14))break;run.push([x,y,s,l[3]]);}
  return run;}   // первый по ходу сплошной кусок (разрывы до 400 px — перекрёстки — склеены)
// перегон поезда: ось s от станции, от которой он отошёл, до следующей (без платформ)
function sceneLegRange(tr){const a=tr.stops[tr.k-1],b=tr.stops[tr.k];if(!a||!b||!a.dwell||!b.dwell)return null;
  const A=MLINE.st[a.st],B=MLINE.st[b.st],m=METRO.platL/2+METRO.split;
  return{a:A,b:B,s0:Math.min(A.s,B.s)+m,s1:Math.max(A.s,B.s)-m};}
// бросок: какая сцена на этом перегоне (заданная по паре станций или случайная по весам) — {kind, K, street} или null
function scenePick(a,b,any){   // any — сразу случайная (повторный бросок: заданной или выпавшей негде встать)
  const ln=METRO.lines[MLINE.id]||{};
  if(!any)for(const q of ln.scenes||[])if(q.between.includes(a.id)&&q.between.includes(b.id)&&R()<(q.chance??1))return{kind:q.kind,K:SCN.kinds[q.kind],street:q.street};
  if(!any&&R()>=SCN.chance)return null;
  const ids=Object.keys(SCN.kinds).filter(k=>SCN.kinds[k].w>0);if(!ids.length)return null;
  let r=R()*ids.reduce((v,k)=>v+SCN.kinds[k].w,0);for(const k of ids){r-=SCN.kinds[k].w;if(r<=0)return{kind:k,K:SCN.kinds[k]};}
  return{kind:ids[0],K:SCN.kinds[ids[0]]};}

// ---------- УЧАСТНИКИ ----------
function sceneNew(kind,sp){const sc={kind,ls:sp.ls,x:sp.x,y:sp.y,street:sp.e.name||'',t:0,away:0,seen:false,done:false,ppl:[],cars:[],news:{},hold:0,dmg:SCN.kinds[kind].damage??SCN.dmg};   // dmg — урон выстрелов: у вида свой или общий
  SCENES.push(sc);return sc;}
// машину сцены — в мир; место занято стеной — нет
function sceneCar(sc,type,x,y,a,driver){const c=makeCar(type,x,y,a,driver);if(carHits(c,x,y,a))return null;
  c.scene=sc;sc.cars.push(c);cars.push(c);return c;}
// убрать трафик с места сцены (она за кадром)
function sceneClear(x,y,r){cars=cars.filter(o=>o===player.car||o.scene||o.goal||o.rb||Math.hypot(o.x-x,o.y-y)>r);}
// стрелок сцены: sd — сторона ('law' или банда), by — чьих пули не задевают (weapons.js, bulletRay); урон — × scenes › damage
function sceneTag(sc,p,sd,post){const S=p.cop?COP:FAC[p.fac||'skull'].st;
  Object.assign(p,{scene:sc,sd,post:post||null,sS:{...S,dmg:S.dmg*sc.dmg,carDmg:S.carDmg*sc.dmg},by:p.cop?true:{fac:p.fac||'skull'}});
  sc.ppl.push(p);return p;}
function sceneCop(sc,type,x,y,car,post){const u=UNITS[type]||UNITS.police,p=mkPed(x,y);
  Object.assign(p,{cop:true,unit:type,uni:type==='police',car,hp:u.hp,shirt:u.shirt,gun:u.gun,cd:COP.react+R()*.8,aim:false,flash:0,det:0,da:0});
  peds.push(p);return sceneTag(sc,p,'law',post);}
function sceneGang(sc,fac,x,y,post){const p=mkGang(x,y,true,fac);p.cd=FAC[fac].st.react+R()*.8;peds.push(p);return sceneTag(sc,p,fac,post);}
// ближайший живой противник из той же сцены
function sceneFoe(p){let best=null,bd=1e18;
  for(const q of p.scene.ppl){if(q.dead||!q.scene||q.sd===p.sd)continue;const d=(q.x-p.x)**2+(q.y-p.y)**2;if(d<bd){bd=d;best=q;}}
  return best;}
// шаг участника сцены (из updPed вместо обычного ИИ); false — сцена кончилась, дальше обычный ИИ
function sceneActor(p,k){const sc=p.scene;if(!sc||sc.done||!p.sd){sceneFree(p);return false;}
  p.flash=Math.max(0,p.flash-dt);p.cd-=dt;p.up=p.z>0||onFootBridge(p.x,p.y);
  const S=p.sS,foe=sceneFoe(p),post=p.post;
  if(p.gang&&foe){const mine=sc.ppl.filter(q=>q.sd===p.sd),alive=mine.filter(q=>!q.dead).length;   // своих почти не осталось — бандит бежит
    if(alive*3<=mine.length){sceneFree(p);p.angry=false;p.flee=8;p.fx=foe.x;p.fy=foe.y;return false;}}
  if(foe&&sc.t<sc.hold){p.aim=false;p.a=Math.atan2(foe.y-p.y,foe.x-p.x);return true;}   // стрелка до начала боя (scenePlanTick)
  if(!foe){p.aim=false;if(post&&Math.hypot(p.x-post.x,p.y-post.y)>6)copStep(p,post.x,post.y,1.2,k);return true;}
  const d=Math.hypot(foe.x-p.x,foe.y-p.y),wp=WEAPONS[p.gun]||WEAPONS.pistol,rr=wp.falloff?Math.min(S.range,wp.range):S.range;
  const see=d<rr*1.15&&rayClear(p.x,p.y,foe.x,foe.y);
  if(post){if(Math.hypot(p.x-post.x,p.y-post.y)>6)copStep(p,post.x,post.y,1.4,k);}   // за машиной — держит место
  else if(!see||d>rr*(wp.falloff?.3:.65))copStep(p,foe.x,foe.y,see?.9:S.speed,k);
  if(see){if(!p.aim){p.aim=true;p.cd=Math.max(p.cd,S.react*.6);}
    p.a=Math.atan2(foe.y-p.y,foe.x-p.x);if(p.cd<=0)npcShoot(p,foe.x,foe.y,S,p.by,.6);}
  else p.aim=false;
  return true;}
// снять метку сцены: дальше — обычный коп или бандит
function sceneFree(p){if(!p.sd&&!p.scene)return;p.scene=null;p.sd=null;p.post=null;p.aim=false;if(p.gang)p.angry=false;}

// ---------- ВИДЫ СЦЕН ----------
// группа поперёк улицы в точке s ребра e: n машин «ёлочкой», за ними (со стороны от противника, fx/fy) — бойцы; mk(x,y,car,post)
function sceneLine(sc,e,s,type,n,crew,fx,fy,mk,driverless){
  const[x,y,tx,ty]=pointAt(e,s),nx=-ty,ny=tx,spec=SPECS[type],hw=e.hw,sg=((fx-x)*tx+(fy-y)*ty)>0?1:-1;   // sg — к противнику вдоль улицы
  const out=[];n=Math.max(1,Math.min(n,Math.round(2*hw/(spec.w*.85))));
  for(let i=0;i<n;i++){const o=n>1?(i/(n-1)*2-1)*(hw-spec.w*.3):0,alt=i%2?1:-1,cx=x+nx*o+tx*alt*spec.h*.4,cy=y+ny*o+ty*alt*spec.h*.4;
    const c=sceneCar(sc,type,cx,cy,Math.atan2(ny,nx)+alt*.3,null);if(c){c.vx=c.vy=0;if(driverless)driverless(c);out.push(c);}}
  for(let j=0;j<crew;j++){const c=out[j%Math.max(1,out.length)]||{x,y},lat=crew>1?(j/(crew-1)*2-1)*hw*1.2:0,   // вразброс поперёк: кто за машиной, кто из-за угла
     
      bx=x-tx*sg*(spec.h*.5+16)+nx*lat+(R()-.5)*6,by=y-ty*sg*(spec.h*.5+16)+ny*lat+(R()-.5)*6;
    if(solidCircle(bx,by,7))continue;const p=mk(bx,by,c.spec?c:null,{x:bx,y:by});p.a=Math.atan2(fy-by,fx-bx);}
  return out;}
// кордон: силовики поперёк улицы, напротив — машины банды; перестрелка из-за машин
function stageCordon(sp,K){const sc=sceneNew('cordon',sp),e=sp.e,f=R()<.5?1:-1,sL=sp.s-f*K.gap/2,sG=sp.s+f*K.gap/2,[lx,ly]=pointAt(e,sL),[gx,gy]=pointAt(e,sG);
  sceneClear(sp.x,sp.y,K.gap+e.hw*2);
  sceneLine(sc,e,sL,K.law,K.law_cars,K.law_crew,gx,gy,(x,y,c,post)=>sceneCop(sc,K.law,x,y,c,post),c=>{c.copsOut=true;c.sceneLights=true;});
  sceneLine(sc,e,sG,FAC[K.gang].car,K.gang_cars,K.gang_crew,lx,ly,(x,y,c,post)=>sceneGang(sc,K.gang,x,y,post));
  return sc;}
// разборка: две банды кучками посреди улицы, сходятся и стреляют
function stageGangwar(sp,K){const sc=sceneNew('gangwar',sp),e=sp.e,[A,B]=R()<.5?K.gangs:[K.gangs[1],K.gangs[0]];
  sceneClear(sp.x,sp.y,K.gap+e.hw*2);
  for(const[fac,sg]of[[A,-1],[B,1]]){const[x,y]=pointAt(e,sp.s+sg*K.gap/2),n=K.size[0]+(R()*(K.size[1]-K.size[0]+1)|0);
    for(let i=0;i<n;i++){const a=R()*7,r=6+R()*e.hw*.6,qx=x+Math.cos(a)*r,qy=y+Math.sin(a)*r;if(solidCircle(qx,qy,6))continue;
      const p=sceneGang(sc,fac,qx,qy,null);p.a=Math.atan2(sp.y-qy,sp.x-qx);}}
  sc.news={a:FAC[A].name,b:FAC[B].name};return sc;}
// поджог: машины у бордюра горят и взрываются, рядом кучка банды любуется
function stageArson(sp,K){const sc=sceneNew('arson',sp),e=sp.e,side=R()<.5?1:-1,list=[];
  sceneClear(sp.x,sp.y,e.hw*2+80);
  for(let i=0;i<K.cars;i++){const s=sp.s+(i-(K.cars-1)/2)*52,type=pickWeighted(trafficWeights()),spec=SPECS[type],[x,y,tx,ty]=pointAt(e,s),o=side*(e.hw-spec.h/2-2);
    const c=sceneCar(sc,type,x-ty*o,y+tx*o,Math.atan2(ty,tx)+(R()<.5?0:PI),null);if(!c)continue;
    c.burnT=K.burn_s[0]+R()*(K.burn_s[1]-K.burn_s[0]);c.hp=0;}
  const sw=sidewalkNear(sp.x-sp.ty*side*(e.hw+SW),sp.y+sp.tx*side*(e.hw+SW)),n=K.size[0]+(R()*(K.size[1]-K.size[0]+1)|0);
  for(let i=0;i<n;i++){const a=i*2*PI/n,qx=sw.x+Math.cos(a)*9,qy=sw.y+Math.sin(a)*9;if(solidCircle(qx,qy,5))continue;
    const p=mkGang(qx,qy,false,K.gang);Object.assign(p,{e:sw.e,s:sw.s,side:sw.side,dir:1});p.a=Math.atan2(sp.y-qy,sp.x-qx);peds.push(p);list.push(p);}
  if(list.length>1)startChat(list,Infinity);
  sc.news={a:FAC[K.gang].name};return sc;}
// погоня: удирающий (с бандитами) и колонна полиции за ним — по треку вдоль линии (sceneTrack), позади поезда за кадром;
// hx, hy — куда едет поезд (удирающий, сойдя с трека, держится этого направления); false — некуда поставить
function stageChase(trk,K,hx,hy,name){
  const step=i=>Math.hypot(trk[i+1][0]-trk[i][0],trk[i+1][1]-trk[i][1]),ix=[];
  let i=0,d=0;const span=K.chasers*(K.gap+SPECS[K.law].w)+SPECS[K.runner].w/2;   // удирающий — там, где позади хватает места колонне
  while(i+1<trk.length&&d<span){d+=step(i);i++;}ix.push(i);
  for(let n=0;n<K.chasers;n++){let dd=0;while(i>0&&dd<K.gap+SPECS[K.law].w){i--;dd+=step(i);}ix.push(i);}
  if(ix.some(j=>!offScreen(trk[j][0],trk[j][1],60))||ix[0]>=trk.length-4)return false;
  const sc=sceneNew('chase',{e:{name},ls:trk[ix[0]][2],x:trk[ix[0]][0],y:trk[ix[0]][1]});sceneClear(sc.x,sc.y,span+150);
  const put=(type,j)=>{const a0=trk[Math.max(0,j-1)],b0=trk[Math.min(trk.length-1,j+1)],a=Math.atan2(b0[1]-a0[1],b0[0]-a0[0]);
    const c=sceneCar(sc,type,trk[j][0],trk[j][1],a,'ai');if(!c)return null;
    Object.assign(c,{sceneCar:true,track:trk,ti:Math.min(j+1,trk.length-1),runX:hx,runY:hy});const v=Math.min(c.spec.max*.7,4.5);c.vx=Math.cos(a)*v;c.vy=Math.sin(a)*v;return c;};
  const run=put(K.runner,ix[0]);if(!run){sc.done=true;return false;}
  Object.assign(run,{runner:true,sceneFac:K.gang});carFill(run,Array.from({length:K.crew},()=>mkGang(run.x,run.y,true,K.gang)));
  for(const j of ix.slice(1)){const c=put(K.law,j);if(c){c.hunt=run;c.sceneLights=true;carFill(c,Array.from({length:Math.min(c.spec.seats,2)},()=>lawPerson(K.law)));}}
  sc.news={a:SPECS[K.runner].name};return true;}
// шаг по треку (updAI, режим 'scene'): [x, y, скорость] — точка впереди; трек кончился — дальше по улицам (c.track = null)
function sceneTrackStep(c){const T=c.track,D=j=>Math.hypot(T[j][0]-c.x,T[j][1]-c.y);
  while(c.ti<T.length-1&&(D(c.ti)<40||D(c.ti+1)<=D(c.ti))){c.ti++;c.revN=0;}   // доехал или точка уже позади
  const p=T[c.ti],q=T[Math.min(T.length-1,c.ti+2)];
  if(c.ti>=T.length-1&&D(c.ti)<40){c.track=null;c.routeOk=false;}
  const turn=Math.abs(angDiff(Math.atan2(q[1]-p[1],q[0]-p[0]),Math.atan2(p[1]-c.y,p[0]-c.x)));
  return[p[0],p[1],sceneSpeed(c)*(1-.5*Math.min(1,turn/1.2))];}
// скорость машины погони по маршруту (updAI): удирающий не уходит от вагона игрока вперёд дальше lead_m, погоня — в пол
function sceneSpeed(c){if(c.convoyV)return sceneConvoySpeed(c);
  const top=Math.min(c.spec.max*.92,6.2);if(!c.runner||!metroRiding())return top;
  const K=SCN.kinds.chase,ahead=(c.x-player.x)*c.runX+(c.y-player.y)*c.runY,lim=K?K.lead:0;   // от игрока: камера и так смотрит вперёд по ходу
  return ahead>lim?Math.max(1.6,METRO_P.tr.v/60*.9):top;}
// удирающего зажали (стоит рядом с полицией), он горит или разбит — бандиты выскакивают, полиция выходит; бой пешком
function sceneChaseTick(sc){
  const run=sc.cars.find(c=>c.runner);if(!run)return;
  const sp=Math.hypot(run.vx,run.vy),near=sc.cars.some(c=>c.hunt===run&&!c.dead&&Math.hypot(c.x-run.x,c.y-run.y)<140);
  run.slowT=sp<.8&&near?(run.slowT||0)+dt:0;
  if(!run.caught&&(run.dead||run.burnT>0||run.slowT>1.2)){run.caught=true;run.sceneCar=false;
    if(!run.dead){const ca=Math.cos(run.a),sa=Math.sin(run.a);run.driver=null;run.vx*=.4;run.vy*=.4;
      for(let i=0;i<run.people.length;i++){const sd=i%2?1:-1,x=run.x-sa*(run.spec.h/2+10)*sd-ca*i*8,y=run.y+ca*(run.spec.h/2+10)*sd-sa*i*8;
        if(solidCircle(x,y,6))continue;const p=carOut(run,i,x,y);if(p){p.angry=true;p.cd=FAC[run.sceneFac].st.react+R()*.8;sceneTag(sc,p,run.sceneFac,null);}}}}
  if(run.caught)for(const c of sc.cars){if(c.hunt!==run||c.dead||c.copsOut)continue;
    if(Math.hypot(c.x-run.x,c.y-run.y)<170&&Math.hypot(c.vx,c.vy)<1.2){const n0=peds.length;c.sceneCar=false;c.hunt=null;
      deployCops(c,crewOf(c));for(const p of peds.slice(n0))sceneTag(sc,p,'law',null);}}}

// военная колонна: машины vehicles (джипы, грузовики, танк) по улице, пересекающей линию, — с одной стороны за кадром на другую;
// скорость подобрана так, чтобы середина колонны была на перекрёстке, когда над ним проходит поезд
// трек колонны: точки улицы sp (и её продолжений с тем же именем) вдоль неё в пределах half от точки, через ~30 px; dir — куда едет
function sceneStreetTrack(sp,half,dir){const pts=[],nx=-sp.ty,ny=sp.tx;
  for(const e of sp.e.name?[...scenePolys(sceneName(sp.e.name))].filter(q=>!q.foot):[sp.e])scenePolyWalk(e,20,(x,y)=>{const u=(x-sp.x)*sp.tx+(y-sp.y)*sp.ty,w=(x-sp.x)*nx+(y-sp.y)*ny;
    if(Math.abs(u)<half&&Math.abs(w)<Math.max(80,Math.abs(u)*.35))pts.push([x,y,u*dir]);});
  pts.sort((a,b)=>a[2]-b[2]);const out=[];for(const p of pts){const l=out[out.length-1];if(!l||p[2]-l[2]>=30)out.push(p);}
  if(out.length<8)return null;
  const o=sp.e.foot?0:sp.e.hw*.4;   // по своей (правой) половине дороги, а не по осевой
  return out.map((p,i)=>{const a=out[Math.max(0,i-1)],b=out[Math.min(out.length-1,i+1)],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1;
    return[p[0]-(b[1]-a[1])/l*o,p[1]+(b[0]-a[0])/l*o,p[2]];});}
const sceneSpan=K=>K.vehicles.reduce((v,id)=>v+SPECS[id].w+K.gap,0);
// поезд подъезжает: колонна должна успеть доехать до перекрёстка из-за края кадра
function sceneConvoyStage(P){const q=metroLocal(player.x,player.y),K=P.K;if(!q)return;
  const ahead=(P.sp.ls-q.s)*P.tr.dir,v=Math.max(P.tr.v,METRO.vmax*.5);if(ahead<0){scenePlan=null;return;}
  if(ahead/v>(sceneHalfDiag()+sceneSpan(K)/2)/(K.v*60))return;
  scenePlan=null;stageConvoy(P.sp,K,ahead/v);}
function stageConvoy(sp,K,T){const dir=R()<.5?1:-1,hd=sceneHalfDiag(),span=sceneSpan(K),trk=sceneStreetTrack(sp,hd+span+300,dir);if(!trk)return null;
  let i0=0;for(let i=0;i<trk.length;i++)if(trk[i][2]<0&&offScreen(trk[i][0],trk[i][1],60))i0=i;   // голова — ближайшая к перекрёстку точка за кадром
  if(trk[i0][2]>=0||!offScreen(trk[i0][0],trk[i0][1],60))return null;
  const sc=sceneNew('convoy',sp),D=-trk[i0][2],cv=clamp((D+span/2)/Math.max(T,1)/60,K.v*.6,K.v*1.4);   // px за кадр
  for(const p of trk)if(Math.abs(p[2])<hd+span)sceneClear(p[0],p[1],60);
  const step=i=>Math.hypot(trk[i+1][0]-trk[i][0],trk[i+1][1]-trk[i][1]);let j=i0,prev=null,back=0;
  for(const id of K.vehicles){if(prev){let dd=0;const need=(SPECS[prev.type].w+SPECS[id].w)/2+K.gap;while(j>0&&dd<need){j--;dd+=step(j);}if(dd<need)break;}
    const a0=trk[Math.max(0,j-1)],b0=trk[Math.min(trk.length-1,j+1)],a=Math.atan2(b0[1]-a0[1],b0[0]-a0[0]);
    const c=sceneCar(sc,id,trk[j][0],trk[j][1],a,'ai');if(!c)continue;
    Object.assign(c,{sceneCar:true,track:trk,ti:Math.min(j+1,trk.length-1),runX:Math.cos(a),runY:Math.sin(a),convoyV:cv,convoyLead:prev});
    c.vx=Math.cos(a)*cv;c.vy=Math.sin(a)*cv;prev=c;}
  if(!sc.cars.length)sc.done=true;
  sc.news={};return sc;}
// скорость машины колонны: своя, а ближе положенного к идущей впереди — сбавляет (не таранить колонну)
function sceneConvoySpeed(c){const L=c.convoyLead;let v=c.convoyV;
  if(L&&!L.dead&&cars.includes(L)){const d=Math.hypot(L.x-c.x,L.y-c.y),need=(L.spec.w+c.spec.w)/2+SCN.kinds.convoy.gap;
    if(d<need)v*=clamp((d-need*.6)/(need*.4),0,1);else if(d>need*1.6)v*=1.25;}   // отстал — догоняет
  return v;}

// ---------- ХОД СЦЕН ----------
// поезд отошёл от станции — задумать сцену на перегон; погоня — когда поезд разгонится (sceneChaseStage)
function sceneDepart(tr){const R0=sceneLegRange(tr);if(!R0||R0.s1-R0.s0<200)return;
  for(let n=0;n<4;n++){const pick=n?scenePick(R0.a,R0.b,true):scenePick(R0.a,R0.b);if(!pick)return;const K=pick.K;   // места для сцены нет — другая случайная
    if(pick.kind==='chase'){scenePlan={kind:'chase',K,tr,street:pick.street,a:R0.a.s,b:R0.b.s};return;}   // погоня — когда поезд отъедет от станции
    const two=pick.kind==='cordon'||pick.kind==='gangwar',cv=pick.kind==='convoy',need=two?K.gap/2+40:60,ends=two?K.gap/2:cv?K.cross:0,rank=cv?K.min_rank:undefined;
    const sp=(pick.street&&sceneSpot(R0.s0,R0.s1,pick.street,need,ends,cv,rank))||sceneSpot(R0.s0,R0.s1,null,need,ends,cv,rank);
    if(sp){scenePlan={kind:pick.kind,K,sp,tr};return;}}}
// погоня: поезд отъехал от станции на полдиагонали экрана + behind_m + колонну — ставится позади него, за кадром, по улице вдоль линии
function sceneChaseStage(P){const q=metroLocal(player.x,player.y),K=P.K,d=P.tr.dir;if(!q)return;
  const hd=sceneHalfDiag(),back=hd+K.behind+K.chasers*(K.gap+SPECS[K.law].w)+120;
  if((q.s-P.a)*d<back)return;scenePlan=null;
  const[,,tx,ty]=metroAt(q.s,0),sA=q.s-d*back;
  let trk=P.street&&sceneTrack(sceneName(P.street),null,sA,P.b,d),nm=sceneLabel(P.street);
  if(!trk){const sp=sceneSpot(Math.min(sA,q.s-d*hd),Math.max(sA,q.s-d*hd),null,0,0);   // своей улицы нет — любая у линии позади поезда
    if(sp){trk=sceneTrack(sp.e.name?sceneName(sp.e.name):null,sp.e,sA,P.b,d);nm=sp.e.name||'';}}
  if(trk)stageChase(trk,K,tx*d,ty*d,nm);}
// замысел ставится, когда место вот-вот покажется (за краем экрана); поезд уже проехал или место на виду — не судьба
function scenePlanTick(){const P=scenePlan;if(!P)return;
  if(!metroRiding()||METRO_P.tr!==P.tr){scenePlan=null;return;}
  if(P.kind==='chase')return sceneChaseStage(P);
  if(P.kind==='convoy')return sceneConvoyStage(P);
  const q=metroLocal(SIMVIEW.x,SIMVIEW.y),m=(P.kind==='cordon'||P.kind==='gangwar'?P.K.gap/2:0)+100;if(!q)return;   // от центра кадра: камера смотрит вперёд по ходу
  const ahead=(P.sp.ls-q.s)*P.tr.dir;
  if(ahead<0){scenePlan=null;return;}
  if(ahead>sceneHalfDiag()+m+SCN.extra)return;
  scenePlan=null;const g=P.kind==='cordon'||P.kind==='gangwar'?P.K.gap/2:0;
  for(const k of[-1,0,1]){const p=pointAt(P.sp.e,P.sp.s+k*g);if(!offScreen(p[0],p[1],60))return;}
  const sc=({cordon:stageCordon,gangwar:stageGangwar,arson:stageArson})[P.kind](P.sp,P.K);
  sc.hold=clamp((ahead-sceneHalfDiag()*.8)/Math.max(P.tr.v,1),0,8);}   // стрелка: стоят друг против друга, огонь — как только сцена въедет в кадр
// сводка по радио, когда сцена показалась в кадре
const SCENE_NEWS={cordon:'scenes.cordon',gangwar:'scenes.gangwar',chase:'scenes.chase',arson:'scenes.arson',convoy:'scenes.convoy'};
function sceneNews(sc){toast(t(SCENE_NEWS[sc.kind],{...sc.news,street:sc.street||t('scenes.somewhere')}),'#ffcf7a',3.2);}
// раз в шаг из updateMetro (metro.js)
function metroScenes(dt){if(!SCN||!MLINE)return;
  if(state!=='play'){if(SCENES.length)for(const sc of SCENES)sceneEnd(sc);SCENES=[];scenePlan=null;return;}
  if(metroRiding()){const tr=METRO_P.tr,leg=(tr.sid??=++sceneTrN)+':'+tr.dir+':'+tr.k;   // отошёл от станции — новый перегон
    if(tr.wait<=0&&leg!==sceneLeg){sceneLeg=leg;if(SCENES.length<2)sceneDepart(tr);}}
  scenePlanTick();
  for(const sc of SCENES){sc.t+=dt;
    if(sc.kind==='chase')sceneChaseTick(sc);
    const live=[...sc.ppl.filter(p=>!p.dead&&peds.includes(p)),...sc.cars.filter(c=>!c.dead&&cars.includes(c))];
    const vis=live.some(o=>!offScreen(o.x,o.y,20));
    if(vis&&!sc.seen){sc.seen=true;if(metroRiding())sceneNews(sc);}
    sc.away=vis?0:sc.away+dt;
    if(sc.t>SCN.maxT||!live.length||(sc.seen||sc.t>20)&&sc.away>SCN.keep)sceneEnd(sc);}
  SCENES=SCENES.filter(sc=>!sc.done);
  sceneLean(dt);}
// камера в поезде смотрит в окно на ближайшую сцену: вбок на camera_lean её отступа от оси (среднее по живым участникам рядом)
function sceneLean(dt){let tgt=0;
  if(metroRiding()){const q=metroLocal(SIMVIEW.x,SIMVIEW.y),hd=sceneHalfDiag();let n=0,sv=0;
    if(q)for(const sc of SCENES)for(const o of[...sc.ppl,...sc.cars]){if(o.dead||!(peds.includes(o)||cars.includes(o)))continue;
      const g=metroLocal(o.x,o.y);if(g&&Math.abs(g.s-q.s)<hd){sv+=g.v;n++;}}
    if(n){const lim=Math.min(SIMVIEW.rw,SIMVIEW.rh)*.45;tgt=clamp(sv/n*SCN.lean,-lim,lim);}}
  sceneLeanV+=(tgt-sceneLeanV)*Math.min(1,dt*1.2);}
// конец сцены: участники и машины — обычные
function sceneEnd(sc){sc.done=true;for(const p of sc.ppl)sceneFree(p);
  for(const c of sc.cars){c.scene=null;c.sceneLights=false;if(c.sceneCar){c.sceneCar=false;c.routeOk=false;}c.hunt=null;c.runner=false;}}
