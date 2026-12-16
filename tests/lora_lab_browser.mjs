import assert from 'node:assert/strict';
import {existsSync,mkdirSync,readFileSync,rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {dirname,extname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import puppeteer from 'puppeteer-core';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const server=createServer((req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,'http://local').pathname);
  const file=resolve(root,'.'+pathname);
  if(!file.startsWith(root+'/')||!existsSync(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript'})[extname(file)]||'text/plain');
  res.end(readFileSync(file));
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const browser=await puppeteer.launch({
  executablePath:process.env.CHROME_BIN||['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium'].find(existsSync),
  headless:true,args:['--no-sandbox','--disable-dev-shm-usage']
});
const out=join(root,'browser-artifacts');mkdirSync(out,{recursive:true});
const page=await browser.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));
const base='http://127.0.0.1:'+server.address().port+'/lora-lab.html';
try{
  const client=await page.createCDPSession();
  await client.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:out});
  for(const [label,width,height] of [['mobile',375,812],['desktop',1366,860]]){
    await page.setViewport({width,height,isMobile:width===375,hasTouch:width===375,deviceScaleFactor:1});
    await page.goto(base,{waitUntil:'networkidle0'});
    const state=await page.evaluate(()=>({
      viewport:innerWidth,scroll:document.documentElement.scrollWidth,
      time:document.getElementById('time').textContent,
      rows:document.querySelectorAll('.compare-row').length,
      touch:[...document.querySelectorAll('button')].map(b=>b.getBoundingClientRect().height),
      source:document.querySelector('a[href*="SX1276_Datasheet.pdf"]')!==null
    }));
    assert(state.scroll<=width,'LoRa lab cannot horizontally overflow at '+width+' px');
    assert.equal(state.time,'51.46 ms');
    assert.equal(state.rows,6);
    const compact=await page.$eval('.mobile-meter',e=>({visible:getComputedStyle(e).display!=='none',value:e.querySelector('strong').textContent}));
    assert.equal(compact.visible,width===375);
    assert.equal(compact.value,'51.46 ms');
    assert(state.touch.every(h=>h>=44),'Button touch targets >=44 CSS px');
    assert(state.source);
    await page.screenshot({path:join(out,'hackerbox-0066-lora-'+label+'.png'),fullPage:true});
    await page.click('#sf12');
    assert.equal(await page.$eval('#time',e=>e.textContent),'1.319 s');
    assert.equal(await page.$eval('#compact-time',e=>e.textContent),'1.319 s');
    assert.match(await page.$eval('#warning',e=>e.textContent),/optimization REQUIRED/);
    assert.match(page.url(),/sf=12/);
    assert((await page.evaluate(()=>document.documentElement.scrollWidth))<=width);
    await page.select('#sf','6');
    assert.equal(await page.$eval('#export',e=>e.disabled),true,'SF6 explicit must be refused');
    assert.match(await page.$eval('#notice',e=>e.textContent),/implicit header/);
    assert.equal(await page.$eval('#time',e=>e.textContent),'—','Invalid settings must not show a stale duration');
    assert.equal(await page.evaluate(()=>document.querySelectorAll('.compare-row').length),0);
    await page.select('#header','implicit');
    assert.equal(await page.$eval('#export',e=>e.disabled),false);
    await page.click('#reset');
    assert.equal(await page.$eval('#time',e=>e.textContent),'51.46 ms');
    if(width===375){await page.goto(base+'?sf=broken',{waitUntil:'networkidle0'});assert.match(await page.$eval('#notice',e=>e.textContent),/Invalid link settings/);assert.equal(await page.$eval('#time',e=>e.textContent),'51.46 ms');}
  }
  const destination=join(out,'HackerBox-0066-LoRa-timing.json');
  if(existsSync(destination))rmSync(destination);
  await page.click('#export');
  let appeared=false;
  for(let i=0;i<60;i++){
    if(existsSync(destination)){appeared=true;break;}
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert(appeared,'Export must produce an actual downloadable calculation record');
  const report=JSON.parse(readFileSync(destination,'utf8'));
  assert.equal(report.format,'circuit-atlas-lora-timing');
  assert.equal(report.result.totalMs,51.456);
  assert.match(report.caveat,/No radio transmission/);
  assert.deepEqual(errors,[],'Runtime exceptions: '+errors.join('; '));
  console.log('LoRa lab 375px and desktop real-browser interactions, negative radio settings, source and JSON export passed');
}finally{
  await browser.close();
  await new Promise(done=>server.close(done));
}
