// «Район 404» — замер плавности: игрока везут по карте с заданной скоростью и считают время каждого кадра (мс).
// В консоли игры (?dev=1&play=1):  await import('./tools/perfdrive.js'); await perfDrive({sec:10})
//   sec — сколько секунд, speed — м карты в секунду (30 ≈ 110 км/ч), zoom — масштаб камеры (null — как есть),
//   from — [x,y] в метрах карты (по умолчанию где стоит игрок), profile:true — собственное время функций (замедляет сам замер).
window.perfDrive=async function({sec=10,speed=30,zoom=null,from=null,profile=false}={}){
  const g=eval,M=g('PXM'),W=g('W');
  const self={},max={},stack=[],orig=[];
  if(profile){
    const skip=new Set(['clamp','R','rr','shade','hkey','perfDrive','frame','inPoly','solidAt','maskAt','solidPt']);
    for(const k of Object.getOwnPropertyNames(window)){
      const d=Object.getOwnPropertyDescriptor(window,k),f=d&&d.value;
      if(typeof f!=='function'||!d.writable||skip.has(k)||/^[A-Z_]/.test(k)||/\{\s*\[native code\]/.test(Function.prototype.toString.call(f)))continue;
      orig.push([k,f]);
      window[k]=function(){const e={child:0},t0=performance.now();stack.push(e);
        try{return f.apply(this,arguments);}finally{stack.pop();const all=performance.now()-t0,own=all-e.child;
          self[k]=(self[k]||0)+own;if(own>(max[k]||0))max[k]=own;if(stack.length)stack[stack.length-1].child+=all;}};
    }
  }
  const player=g('player');
  if(from){player.x=from[0]*M;player.y=from[1]*M;}
  // синхронно, без requestAnimationFrame: в фоновой вкладке он идёт раз в секунду. flush() ждёт растеризацию холста.
  let x=player.x,y=player.y,dir=1;const dts=[],upd=[],drw=[],ras=[],ctx=g('ctx'),update=()=>g('update')(),draw=()=>g('draw')();
  const frames=Math.round(sec*60);g('dt=1/60');
  for(let i=0;i<frames;i++){
    x+=dir*speed*M*.8/60;y+=dir*speed*M*.6/60;
    if(x>W*.9||x<W*.05||y>W*.9||y<W*.05)dir=-dir;
    player.x=x;player.y=y;player.hp=100;
    const t0=performance.now();update();if(zoom)g('cam').z=zoom;
    const t1=performance.now();draw();
    const t2=performance.now();ctx.getImageData(0,0,1,1);
    const t3=performance.now();upd.push(t1-t0);drw.push(t2-t1);ras.push(t3-t2);dts.push(t3-t0);
  }
  for(const[k,f]of orig)window[k]=f;
  const stat=l=>{const s=[...l].sort((a,b)=>a-b),q=p=>+s[Math.floor(p*(s.length-1))].toFixed(1);
    return{avg:+(l.reduce((a,b)=>a+b,0)/l.length).toFixed(1),p95:q(.95),p99:q(.99),max:q(1)};};
  const res={frames:dts.length,frame:stat(dts),update:stat(upd),draw:stat(drw),raster:stat(ras),slow16:dts.filter(v=>v>16.7).length,slow33:dts.filter(v=>v>33).length};
  if(profile){
    res.selfPerFrame=Object.entries(self).sort((a,b)=>b[1]-a[1]).slice(0,14).map(([k,v])=>k+' '+(v/dts.length).toFixed(2));
    res.worstCall=Object.entries(max).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([k,v])=>k+' '+v.toFixed(0));
  }
  return res;
};
