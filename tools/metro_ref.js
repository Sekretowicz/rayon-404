// Выгрузка геометрии станций метро из игры для редактора зданий: maps/<карта>.metro-ref.json.
//
//   node tools/metro_ref.js                # Бутово
//   node tools/metro_ref.js --map butovo
//
// Станции строит игра сама (js/metro.js, оси и станции — data/metro.json), в редакторе их не посчитать: там вестибюли — дома карты.
// Поэтому игра отдаёт готовое (intMetroRef в js/interiors.js): положение и поворот станции, платформу, пути, эскалаторы, двери вестибюлей —
// в метрах карты в осях станции (u вдоль пути, v вбок). Редактор рисует это подложкой и привязывает к ней план станции (площадка с anchor.metro).
// Запускать после правки data/metro.json (оси, станции, размеры) или карты. Нужен Playwright с Chromium; сервер поднимается сам.
'use strict';
const {spawn}=require('child_process');
const path=require('path');
const fs=require('fs');
const net=require('net');
const {chromium}=require('playwright');
const args=process.argv.slice(2),i=args.indexOf('--map'),MAP=i>=0?args[i+1]:'butovo';
const ROOT=path.resolve(__dirname,'..');
const freePort=()=>new Promise(ok=>{const s=net.createServer();s.listen(0,()=>{const p=s.address().port;s.close(()=>ok(p));});});
(async()=>{
  const port=await freePort();
  const srv=spawn(process.platform==='win32'?'python':'python3',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:ROOT,stdio:'ignore'});
  let browser,code=0;
  try{
    for(let k=0;k<50;k++){const ok=await new Promise(r=>{const c=net.connect(port,'127.0.0.1',()=>{c.end();r(true);});c.on('error',()=>r(false));});if(ok)break;await new Promise(r=>setTimeout(r,100));}
    browser=await chromium.launch();
    const page=await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/?map=${MAP}`);
    await page.waitForFunction(()=>typeof intMetroRef==='function'&&typeof frame==='function',null,{timeout:60000});
    await page.click('#play');
    const ref=await page.evaluate(()=>intMetroRef());
    if(!ref){console.log('У карты «'+MAP+'» нет метро (data/metro.json › lines).');code=1;}
    else{const f=path.join(ROOT,'maps',MAP+'.metro-ref.json');fs.writeFileSync(f,JSON.stringify(ref,null,1)+'\n');console.log('Станций: '+ref.stations.length+' → '+path.relative(ROOT,f));
      for(const s of ref.stations)console.log('  '+s.id+': платформа '+s.plat.u0+' … '+s.plat.u1+' м, эскалаторов '+s.escalators.length+', дверей '+s.doors.length);}
  }catch(e){console.log('Ошибка: '+e.message);code=1;}
  finally{if(browser)await browser.close();srv.kill();}
  process.exit(code);
})();
