// Смоук-тест «Района 404» в браузере без окна: загрузить игру, нажать «Играть», прожить несколько секунд днём и ночью,
// проверить, что в консоли нет ошибок и временные списки (надписи, частицы, следы) не растут без конца; напечатать время кадра;
// пройти все сюжетные миссии и кат-сцены (data/story.json) автоматически.
//
//   node tools/smoke.js                 # Бутово (карта по умолчанию)
//   node tools/smoke.js --map random    # процедурный город
//   node tools/smoke.js --phone         # экран телефона, процессор медленнее в 4 раза
//
// Нужен Playwright с Chromium (npm i playwright; в облачной среде Claude уже установлен). Сервер поднимается сам.
// Код возврата 0 — всё в порядке, 1 — ошибки (они напечатаны).
'use strict';
const {spawn}=require('child_process');
const path=require('path');
const net=require('net');
const {chromium}=require('playwright');

const args=process.argv.slice(2);
const opt=k=>{const i=args.indexOf(k);return i>=0?args[i+1]:null;};
const MAP=opt('--map'),PHONE=args.includes('--phone');
const ROOT=path.resolve(__dirname,'..');

const freePort=()=>new Promise(ok=>{const s=net.createServer();s.listen(0,()=>{const p=s.address().port;s.close(()=>ok(p));});});

(async()=>{
  const port=await freePort();
  const srv=spawn(process.platform==='win32'?'python':'python3',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:ROOT,stdio:'ignore'});
  const bad=[];
  let browser;
  try{
    for(let i=0;i<50;i++){const ok=await new Promise(r=>{const c=net.connect(port,'127.0.0.1',()=>{c.end();r(true);});c.on('error',()=>r(false));});if(ok)break;await new Promise(r=>setTimeout(r,100));}
    browser=await chromium.launch();
    const ctx=await browser.newContext(PHONE?{viewport:{width:412,height:915},deviceScaleFactor:2.6,isMobile:true,hasTouch:true}:{viewport:{width:1280,height:800}});
    const page=await ctx.newPage();
    page.on('console',m=>{if(m.type()==='error')bad.push('console: '+m.text());});
    page.on('pageerror',e=>bad.push('исключение: '+e.message));
    const t0=Date.now();
    await page.goto(`http://127.0.0.1:${port}/`+(MAP?'?map='+MAP:''));
    await page.waitForFunction(()=>typeof frame==='function'&&typeof draw==='function',null,{timeout:60000});
    console.log(`загрузка: ${Date.now()-t0} мс`+(PHONE?' (телефон)':''));
    if(PHONE){const cdp=await ctx.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});}
    await page.click('#play');
    {   // сюжет: все миссии автопрохождением, все кат-сцены до конца (dbg.selfcheck, js/debug.js); итог игры при этом меняется — это нормально
      const sc=JSON.parse(await page.evaluate(()=>dbg.selfcheck()));
      console.log('сюжет: '+(sc.all.map(r=>r.id+(r.ok?' ✔':' ✖')).join(', ')||'миссий нет'));
      for(const b of sc.bad)bad.push(`сюжет «${b.id}»: ${b.why}`);
    }
    for(const[name,h]of[['день',13],['ночь',23],['сумерки',19.6]]){
      const r=await page.evaluate(async h=>{
        setClock(h);CLOCK.speed=0;
        for(let i=0;i<3;i++)addFloat(player.x,player.y,'+$1','#6dff8a');   // должны исчезнуть сами
        const T={u:[],d:[]},ou=window.update,od=window.draw;
        window.update=function(){const a=performance.now();ou();T.u.push(performance.now()-a);};
        window.draw=function(){const a=performance.now();od();T.d.push(performance.now()-a);};
        const st=performance.now();let n=0;
        await new Promise(ok=>{(function f(){n++;if(performance.now()-st<5000)requestAnimationFrame(f);else ok();})();});
        window.update=ou;window.draw=od;CLOCK.speed=1;
        const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0,p95=a=>{const s=[...a].sort((x,y)=>x-y);return s[Math.floor(s.length*.95)]||0;};
        return{fps:n/5,upd:avg(T.u),draw:avg(T.d),draw95:p95(T.d),floats:floats.length,deadFloats:floats.filter(f=>f.life<=0).length,
          parts:parts.length,decals:decals.length,cars:cars.length,peds:peds.length,res:typeof RES_K!=='undefined'?RES_K:1};},h);
      console.log(`${name}: ${r.fps.toFixed(1)} к/с, update ${r.upd.toFixed(2)} мс, draw ${r.draw.toFixed(2)} мс (95% — ${r.draw95.toFixed(2)}), `+
        `машин ${r.cars}, людей ${r.peds}, надписей ${r.floats}, частиц ${r.parts}, следов ${r.decals}, разрешение ×${(+r.res).toFixed(2)}`);
      if(r.deadFloats)bad.push(`${name}: ${r.deadFloats} отживших надписей не удалены`);
      if(r.parts>3000)bad.push(`${name}: частиц ${r.parts}`);
      if(r.decals>2000)bad.push(`${name}: следов ${r.decals}`);
    }
    for(const e of await page.evaluate(()=>dbg.errors))bad.push('ошибка страницы: '+e);
  }catch(e){bad.push('сбой теста: '+e.message);}
  finally{if(browser)await browser.close();srv.kill();}
  if(bad.length){console.log('\nОШИБКИ:\n'+[...new Set(bad)].join('\n'));process.exit(1);}
  console.log('\nOK');
})();
