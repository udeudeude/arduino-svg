import assert from 'node:assert/strict';
import {existsSync,mkdirSync,readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {dirname,extname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import puppeteer from 'puppeteer-core';
const require=createRequire(import.meta.url);
const Handoff=require('../circuit-handoff.js');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const project=JSON.parse(readFileSync(join(root,'examples/hackerbox-0066-heltec-v2.json'),'utf8'));
const server=createServer((req,res)=>{
 const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 const file=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
 if(!file.startsWith(root+'/')||!existsSync(file)){res.writeHead(404);res.end();return;}
 res.setHeader('Content-Type',({'.html':'text/html','.js':'application/javascript','.json':'application/json','.svg':'image/svg+xml'})[extname(file)]||'text/plain');
 res.end(readFileSync(file));
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const browser=await puppeteer.launch({
 executablePath:process.env.CHROME_BIN||['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium'].find(existsSync),
 headless:true,args:['--no-sandbox','--disable-dev-shm-usage']
});
const screenshots=join(root,'browser-artifacts');mkdirSync(screenshots,{recursive:true});
const page=await browser.newPage();
const errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
 for(const [name,width,height] of [['mobile',375,812],['desktop',1366,860]]){
   await page.setViewport({width,height,isMobile:width===375,hasTouch:width===375,deviceScaleFactor:2});
   const base='http://127.0.0.1:'+server.address().port+'/';
   await page.goto(base,{waitUntil:'networkidle0'});
   await page.evaluate(()=>localStorage.clear());
   await page.goto(base+Handoff.encode(project),{waitUntil:'networkidle0'});
   await page.waitForFunction(()=>Boolean(window.CircuitAtlas)&&window.CircuitAtlas.getDocument().components[0]?.type==='heltec-lora32-v2');
   const model=await page.evaluate(()=>{
    const reg=window.CircuitAtlas.getRegistry().components['heltec-lora32-v2'];
    const grp=document.querySelector('#parts [data-part-id="heltec-v2"]');
    return {validation:window.CircuitAtlas.validate(window.CircuitAtlas.getDocument()),
      width:document.documentElement.scrollWidth,group:Boolean(grp),
      hitCount:grp?.querySelectorAll('[data-ui="hit"]').length,
      labels:[...(grp?.querySelectorAll('text')||[])].map(e=>e.textContent),
      svg:window.CircuitAtlas.exportSVG(),power:reg.powerPins,
      boardWidth:reg.size.w,boardHeight:reg.size.h,parts:window.CircuitAtlas.getDocument().components.length,
      caption:document.querySelector('#status')?.textContent};
   });
   assert.deepEqual(model.validation,[]);
   assert.equal(model.group,true);
   if(width===375){
     const phone=await page.evaluate(()=>({
       reading:document.querySelector('main').classList.contains('canvas-focused'),
       inspectorHeight:document.querySelector('.panel-right').getBoundingClientRect().height,
       inspectButton:document.querySelector('#zoom-focus').textContent.trim()
     }));
     assert.equal(phone.reading,false,'A one-board reference should open alongside its pin inspector');
     assert(phone.inspectorHeight>100,'A reference board needs a visible pin inspector instead of empty canvas');
     assert.equal(phone.inspectButton,'Read');
   }
   assert.equal(model.hitCount,36,"Every manufacturer's registered contact must be interactable");
   assert(model.labels.includes('WiFi LoRa 32'));
   assert(model.labels.includes('GND')&&model.labels.includes('Vext'),'Physically printed electrical headers must be visible');
   assert.equal(model.width,width,'A source-derived 50mm board must not introduce horizontal phone scrolling');
   assert.equal(model.boardWidth,702.8);
   assert.equal(model.boardHeight,357);
   assert.equal(model.parts,1);
   assert.equal(model.power.ground,'J3-01');
   assert.match(model.svg,/J3-01/,'Export retains individually registered contacts');
   assert.match(model.svg,/source-derived|Heltec|heltec/i);
   const outgoing=await page.evaluate(()=>window.CircuitAtlas.shareLink());
   assert.deepEqual(Handoff.decode(new URL(outgoing).hash),project);
   await page.screenshot({path:join(screenshots,'hackerbox-0066-heltec-'+name+'.png'),fullPage:true});
 }
 assert.equal(errors.length,0,'Browser errors: '+errors.join('; '));
 console.log('Heltec V2 editable agent link: 36 physical pin targets, original SVG, 375px and desktop screenshots passed');
} finally {
 await browser.close();
 await new Promise(ok=>server.close(ok));
}
