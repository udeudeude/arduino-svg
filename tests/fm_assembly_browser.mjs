import assert from 'node:assert/strict';
import {existsSync,mkdirSync,readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {dirname,extname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import puppeteer from 'puppeteer-core';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const mime={'.html':'text/html','.js':'application/javascript'};
const server=createServer((req,res)=>{
  let pathname;
  try{pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);}
  catch{res.writeHead(400);res.end();return;}
  const path=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
  if(!path.startsWith(root+'/')||!existsSync(path)){res.writeHead(404);res.end('Not found');return;}
  res.setHeader('Content-Type',mime[extname(path)]||'text/plain');
  res.end(readFileSync(path));
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const base='http://127.0.0.1:'+server.address().port+'/';
const browser=await puppeteer.launch({
  executablePath:process.env.CHROME_BIN||['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium'].find(existsSync),
  headless:true,args:['--no-sandbox','--disable-dev-shm-usage']
});
const directory=join(root,'browser-artifacts');mkdirSync(directory,{recursive:true});
const page=await browser.newPage(),errors=[];
page.on('pageerror',err=>errors.push(err.message));
try{
  for(const [width,height,name] of [[375,812,'mobile'],[1366,900,'desktop']]){
    await page.setViewport({width,height,isMobile:width===375,hasTouch:width===375,deviceScaleFactor:1});
    await page.goto(base+'fm-assembly.html',{waitUntil:'networkidle0'});
    await page.waitForFunction(()=>Boolean(window.FMAssembly));
    assert.equal(await page.$eval('#guide',e=>e.hidden),true,'Guide must begin unavailable.');
    assert.equal(await page.$eval('#unlock',e=>e.disabled),true,'A related kit is not proof of board identity.');
    assert.equal(await page.$$eval('#signs input',a=>a.length),4);
    assert.equal(await page.$$eval('#steps article',a=>a.length),16);
    await page.click('#match-board');
    await page.click('#match-chips');
    await page.click('#match-controls');
    assert.equal(await page.$eval('#unlock',e=>e.disabled),true,'Partial identification must not unlock.');
    await page.click('#match-ports');
    assert.equal(await page.$eval('#unlock',e=>e.disabled),false);
    await page.click('#unlock');
    assert.equal(await page.$eval('#guide',e=>e.hidden),false);
    const state=await page.evaluate(()=>{
      const rect=e=>{const r=e.getBoundingClientRect();return {x:r.left,w:r.width,height:r.height,right:r.right}};
      return {
        scrollWidth:document.documentElement.scrollWidth, viewport:innerWidth,
        matched:window.FMAssembly.qualifies([...document.querySelectorAll('#signs input:checked')].map(e=>e.id.slice(6))),
        stageCount:document.querySelectorAll('.step').length,
        first:rect(document.querySelector('.step')),
        second:rect(document.querySelectorAll('.step')[1]),
        labels:[...document.querySelectorAll('.step h3')].map(x=>x.textContent),
        controls:[...document.querySelectorAll('button')].map(e=>rect(e).height),
        sourceLink:document.querySelector('#guide a[href$=".pdf"]')?.href,
        contradiction:document.querySelector('#guide .caution')?.textContent
      };
    });
    assert.equal(state.scrollWidth,state.viewport,'No horizontal overflow at '+width+'px');
    assert.equal(state.matched,true);
    assert.equal(state.stageCount,16);
    assert(state.controls.every(n=>n>=44),'Every action must be finger-sized');
    assert(state.sourceLink.includes('GY20926-1_User_Manual.pdf'));
    assert(state.contradiction.includes('D1')&&state.contradiction.includes('AT89S52'));
    assert(state.first.w>(width===375?width*.67:350)&&state.first.w<width,'Steps must use readable widths');
    if(width===375)assert(state.second.x===state.first.x,'Narrow screen must stack steps, not squeeze columns.');
    else assert(state.second.x>state.first.x+state.first.w-3,'Desktop should show two reading columns.');
    await page.screenshot({path:join(directory,'fm-candidate-'+name+'-assembly.png'),fullPage:true});
    await page.click('#review-tea');
    const receipt=await page.evaluate(()=>window.FMAssembly.exportRecord(
      [...document.querySelectorAll('#signs input:checked')].map(e=>e.id.slice(6)),['tea']));
    assert.deepEqual(receipt.reviewedComparisonSteps,['tea']);
    assert.equal(receipt.requiresIndependentVerification,true);
    assert.match(await page.$eval('#progress',x=>x.textContent),/1 \/ 16/);
    await page.click('#match-board');
    assert.equal(await page.$eval('#guide',e=>e.hidden),true,'A revoked identity marker must revoke instructions.');
    assert.equal(await page.$eval('#unlock',e=>e.disabled),true);
  }
  assert.deepEqual(errors,[],errors.join('; '));
  console.log('Real 375px and 1366px Chromium: source-gated comparison, 16 readable steps, review export and reversible identity gate PASS');
}finally{
  await browser.close();
  await new Promise(ok=>server.close(ok));
}
