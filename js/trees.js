// «Район 404» — деревья осязаемы и разрушаемы: твёрдый ствол, снос машиной, пули, кулаки, взрывы, падение и восстановление.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
// Где растут деревья — world/collision.js (`trees` процедурного города, `chunkTrees` реальной карты); числа — objects.json › trees (TREEDEF).
// Дерево получает ту же запись, что объект карты (def.col, def.brk, hp, broken…), и objects.js › objsIn перебирает их вместе:
// столкновения людей (solidPt), пули (objRay), машины (updObjectContacts), кулак, взрывы и восстановление за краем экрана —
// общий код objects.js. Здесь — сетка поиска, падение и рисунок поваленного дерева.
'use strict';
const TCELL=64,tcKey=(i,j)=>i*65536+j;
// дерево {x, y, r — радиус кроны} → объект: ствол-круг, прочность и скорость сноса пропорциональны кроне
function treeInit(tv){
  const D=TREEDEF,s=clamp(tv.r/PXM/D.ref,.6,1.6),tr=Math.max(2.5,tv.r*D.trunk);
  tv.def={tree:true,draw:null,light:null,shadow:false,col:{box:false,r:tr,rad:tr,hw:0,hh:0,ox:0,oy:0},
    brk:{hp:D.hp*s,carV:D.carV*s,carDmg:D.carDmg,slow:D.slow,bullets:true,boom:true,debris:D.debris,respawn:true,solid:false,impact:true,draw:null}};
  tv.cx=tv.x;tv.cy=tv.y;tv.a=0;tv.ca=1;tv.sa=0;tv.hp=tv.def.brk.hp;tv.broken=false;tv.brokenT=0;tv.fallA=0;tv.vis=tv.r*3.4;}
function treeGrid(list){const g=new Map();
  for(const tv of list){treeInit(tv);const k=tcKey(Math.floor(tv.x/TCELL),Math.floor(tv.y/TCELL));let q=g.get(k);if(!q)g.set(k,q=[]);q.push(tv);}
  return g;}
const TREEG=CM?null:treeGrid(trees);                // процедурный город: все деревья сразу; реальная карта — сетка у каждого куска
const treeCells=c=>c.tg||(c.tg=treeGrid(chunkTrees(c)));   // кусок выгрузили — с ним уходят и сломанные деревья (вырастут целыми)
OBJ_MAXR=Math.max(OBJ_MAXR,UM(30)*TREEDEF.trunk+1);
function treeCellsIn(g,i0,i1,j0,j1,fn){
  for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){const q=g.get(tcKey(i,j));if(q)for(const tv of q)if(fn(tv)===false)return false;}}
// деревья (по центру) в прямоугольнике; fn вернула false — перебор прерван. На реальной карте строит куски маски, если их нет
function treesIn(x0,y0,x1,y1,fn){
  x0=Math.max(0,x0);y0=Math.max(0,y0);x1=Math.min(W-1,x1);y1=Math.min(W-1,y1);if(x0>x1||y0>y1)return;
  const i0=Math.floor(x0/TCELL),i1=Math.floor(x1/TCELL),j0=Math.floor(y0/TCELL),j1=Math.floor(y1/TCELL);
  if(!CM)return treeCellsIn(TREEG,i0,i1,j0,j1,fn);
  const per=CSP/TCELL;
  for(let ci=Math.floor(x0/CSP);ci<=Math.floor(x1/CSP);ci++)for(let cj=Math.floor(y0/CSP);cj<=Math.floor(y1/CSP);cj++)
    if(treeCellsIn(treeCells(chunk(ci,cj)),Math.max(i0,ci*per),Math.min(i1,ci*per+per-1),Math.max(j0,cj*per),Math.min(j1,cj*per+per-1),fn)===false)return false;}

// ---------- ЗВУК ----------
// треск древесины (дерево сломали) и глухой удар кроны о землю
function sfxTreeCrack(vol=1){
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(vol*.8);
    for(let i=0;i<7;i++)noiseHit(t0+i*.035+FR()*.03,.05+FR()*.05,'bandpass',900+FR()*1600,500,4,.35+FR()*.3,out);   // щепки
    toneHit(t0,.25,'triangle',150+FR()*30,70,.5,out);                                                        // ствол
    noiseHit(t0+.08,.5,'lowpass',1800,400,.7,.35,out);                                                      // шелест кроны
  }catch(_){}}
function sfxTreeThud(vol=1){
  try{audio();const t0=AC.currentTime+.005,out=crunchOut(vol);
    toneHit(t0,.35,'sine',75,35,1,out);noiseHit(t0,.45,'lowpass',900,200,.8,.7,out);   // удар о землю, листья
  }catch(_){}}

// ---------- РИСОВАНИЕ ----------
// поваленные и падающие деревья — на земле, под машинами и людьми; из draw() после drawObjectsGround.
// Падение: крона уходит от пня по направлению удара (fallA) с ускорением; коснулась земли — пыль листьев и удар
function drawTreesDown(L,Rr,Tp,B){
  const D=TREEDEF,C=D.col,pad=UM(30)*3.4;
  treesIn(L-pad,Tp-pad,Rr+pad,B+pad,tv=>{if(!tv.broken)return;
    const p=clamp((time-tv.brokenT)/D.fall,0,1),e=1-Math.cos(p*PI/2),len=tv.r*2.2,d=len*e,ca=Math.cos(tv.fallA),sa=Math.sin(tv.fallA),
      tr=tv.def.col.r,hx=tv.x+ca*d,hy=tv.y+sa*d,up=1-e;                   // up — доля «стоячести»: крона ещё над землёй, ближе к камере
    if(p>=1&&tv.landT!==tv.brokenT){tv.landT=tv.brokenT;
      for(const col of D.debris)puff(hx,hy,col,6,4,.8,4);
      const vol=sfxVol(hx,hy,900,.05);if(sfxChannel('treeThud',tv,vol,.2))sfxTreeThud(vol);
      if(Math.hypot(hx-player.x,hy-player.y)<tv.r*3)shake=Math.max(shake,4);}
    ctx.fillStyle='rgba(0,0,0,.22)';ctx.beginPath();ctx.ellipse(hx+3,hy+4,tv.r*1.05,tv.r*.8,tv.fallA,0,7);ctx.fill();   // тень кроны
    ctx.strokeStyle=C.trunk;ctx.lineCap='round';ctx.lineWidth=tr*1.8;   // ствол от пня к кроне
    ctx.beginPath();ctx.moveTo(tv.x+ca*tr,tv.y+sa*tr);ctx.lineTo(tv.x+ca*(d*.8+tr),tv.y+sa*(d*.8+tr));ctx.stroke();ctx.lineCap='butt';
    ctx.fillStyle=C.stump;ctx.beginPath();ctx.arc(tv.x,tv.y,tr*1.15,0,7);ctx.fill();   // пень со срезом
    ctx.strokeStyle=C.trunk;ctx.lineWidth=1.2;ctx.beginPath();ctx.arc(tv.x,tv.y,tr*.6,0,7);ctx.stroke();
    const ox=(hx-cam.x)*.05*up,oy=(hy-cam.y)*.05*up,cr=tv.r*(1+.08*up);   // крона: пока падает — с псевдо-3D, как стоячая
    ctx.save();ctx.translate(hx+ox,hy+oy);ctx.rotate(tv.fallA);
    ctx.fillStyle=C.crown;ctx.beginPath();ctx.ellipse(0,0,cr,cr*(.8+.2*up),0,0,7);ctx.fill();
    ctx.beginPath();ctx.arc(cr*.55,cr*.25,cr*.45,0,7);ctx.moveTo(cr*.6,-cr*.5);ctx.arc(cr*.2,-cr*.5,cr*.4,0,7);ctx.fill();   // неровный край
    ctx.fillStyle=C.light;ctx.beginPath();ctx.arc(-cr*.15,-cr*.2,cr*.5,0,7);ctx.moveTo(cr*.75,cr*.15);ctx.arc(cr*.45,cr*.15,cr*.3,0,7);ctx.fill();
    ctx.restore();});
}
