// «Район 404» — холст, размеры экрана, общие мелкие функции.
// Обычный скрипт: грузится по порядку из js/boot.js, переменные общие для всех файлов (см. js/README.md).
'use strict';
const cv=document.getElementById('c');let ctx=cv.getContext('2d',{alpha:false});   // непрозрачный холст дешевле выводится на экран; let: витрина машин (dev.js) на время подставляет свой холст
let VW=0,VH=0,DPR=1;
function resize(){DPR=Math.min(2,window.devicePixelRatio||1);VW=innerWidth;VH=innerHeight;cv.width=Math.round(VW*DPR);cv.height=Math.round(VH*DPR);}
addEventListener('resize',resize);resize();

const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const R=Math.random;
const PI=Math.PI;
// люди рисуются в этом масштабе от исходных размеров (плечи 16 px → ~9 px ≈ 0,9 м при 1 м = 10 px):
// так двое влезают на переднее сиденье машины шириной 1,9 м. Хитбоксы пуль и наезда не уменьшены — ради играбельности
const PED_S=.55;
function angDiff(a,b){let d=a-b;while(d>PI)d-=2*PI;while(d<-PI)d+=2*PI;return d;}
function shade(hex,p){const n=parseInt(hex.slice(1),16);const f=v=>clamp(Math.round(p<0?v*(1+p):v+(255-v)*p),0,255);return `rgb(${f(n>>16)},${f(n>>8&255)},${f(n&255)})`;}
function rr(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
const hkey=(cx,cy)=>(cx+8)*8192+(cy+8);
const isCoarse=()=>matchMedia('(pointer:coarse)').matches;   // телефон/планшет: подсказки про кнопки, а не клавиши
