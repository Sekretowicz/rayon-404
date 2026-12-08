// «Район 404» — холст, размеры экрана, общие мелкие функции.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
const cv=document.getElementById('c');let ctx=cv.getContext('2d',{alpha:false});   // непрозрачный холст дешевле выводится на экран; let: витрина машин (dev.js) на время подставляет свой холст
let VW=0,VH=0,DPR=1;
// Чёткость холста (data/camera.json › resolution): DPR = плотность экрана × RES_K. На медленном устройстве resTick снижает RES_K
// ступенями — меньше пикселей на заливку (а на телефоне упираемся именно в неё), — и пробует вернуть, когда кадры снова быстрые.
const RESCFG=Object.assign({max_dpr:2,min_dpr:1,slow_ms:22,fast_ms:18,step:.25,window_s:2,retry_s:10},DATA.camera.resolution);
let RES_K=1;
const RES_ST={sum:0,n:0,good:0,retry:RESCFG.retry_s,upAt:-1};
function screenDpr(){return Math.min(RESCFG.max_dpr,window.devicePixelRatio||1);}
function resize(){const s=screenDpr();DPR=Math.max(Math.min(s,RESCFG.min_dpr),s*RES_K);VW=innerWidth;VH=innerHeight;cv.width=Math.round(VW*DPR);cv.height=Math.round(VH*DPR);}
addEventListener('resize',resize);resize();
// раз в кадр из main.js: real — сколько длился кадр, с; live — идёт игра (в меню и на паузе не мерим)
function resTick(real,live){
  if(!live||document.hidden){RES_ST.sum=RES_ST.n=0;return;}
  RES_ST.sum+=real;RES_ST.n++;if(RES_ST.sum<RESCFG.window_s)return;
  const ms=RES_ST.sum/RES_ST.n*1000,s=screenDpr(),minK=Math.min(1,RESCFG.min_dpr/s),win=RES_ST.sum;RES_ST.sum=RES_ST.n=0;
  if(ms>RESCFG.slow_ms&&RES_K>minK+1e-6){
    if(RES_ST.upAt>=0){RES_ST.retry*=2;RES_ST.upAt=-1;}     // только что подняли — не вышло: следующая попытка позже
    RES_K=Math.max(minK,RES_K-RESCFG.step);RES_ST.good=0;resize();}
  else if(ms<RESCFG.fast_ms){RES_ST.upAt=-1;RES_ST.good+=win;
    if(RES_K<1&&RES_ST.good>=RES_ST.retry){RES_K=Math.min(1,RES_K+RESCFG.step);RES_ST.good=0;RES_ST.upAt=0;resize();}}
  else{RES_ST.good=0;RES_ST.upAt=-1;}
}

const clamp=(v,a,b)=>v<a?a:v>b?b:v;
// Два независимых генератора случайных чисел, чтобы вывод не влиял на мир:
//   R()  — мир (симуляция): зависит только от зерна RNG.seed и порядка шагов; ?seed=N в адресе задаёт зерно;
//   FR() — вывод: звук, рисование, частицы, тряска камеры. В коде мира FR() не звать, в выводе не звать R().
const RNG={seed:0,s:0};
{const sd=new URLSearchParams(location.search).get('seed');RNG.seed=RNG.s=(sd!==null?parseInt(sd)||0:Math.random()*4294967296)>>>0;}
function R(){RNG.s=(RNG.s+0x6D2B79F5)>>>0;let z=RNG.s;z=Math.imul(z^z>>>15,z|1);z^=z+Math.imul(z^z>>>7,z|61);return((z^z>>>14)>>>0)/4294967296;}
const FR=Math.random;
const PI=Math.PI;
// люди рисуются в этом масштабе от исходных размеров (плечи 16 px → ~9 px ≈ 0,9 м при 1 м = 10 px):
// так двое влезают на переднее сиденье машины шириной 1,9 м. Хитбоксы пуль и наезда не уменьшены — ради играбельности
const PED_S=.55;
function angDiff(a,b){let d=a-b;while(d>PI)d-=2*PI;while(d<-PI)d+=2*PI;return d;}
function shade(hex,p){const n=parseInt(hex.slice(1),16);const f=v=>clamp(Math.round(p<0?v*(1+p):v+(255-v)*p),0,255);return `rgb(${f(n>>16)},${f(n>>8&255)},${f(n&255)})`;}
function rr(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
// оставить в массиве только то, для чего keep(x) истинно, — на месте, без нового массива (меньше работы сборщику мусора в каждом кадре)
function compact(a,keep){let j=0;for(let i=0;i<a.length;i++){const x=a[i];if(keep(x))a[j++]=x;}a.length=j;return a;}
const hkey=(cx,cy)=>(cx+8)*8192+(cy+8);
const isCoarse=()=>matchMedia('(pointer:coarse)').matches;   // телефон/планшет: подсказки про кнопки, а не клавиши
