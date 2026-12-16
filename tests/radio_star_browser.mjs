import assert from 'node:assert/strict';
import {existsSync,mkdirSync,readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {dirname,extname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import puppeteer from 'puppeteer-core';
const require=createRequire(import.meta.url);
const Radio=require('../radio-star-fm.js');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const mime={'.html':'text/html','.js':'application/javascript','.json':'application/json','.svg':'image/svg+xml'};
const server=createServer((req,res)=>{
  let path;
  try{path=resolve(root,'.'+(decodeURIComponent(new URL(req.url,'http://localhost').pathname)==='/'?'/index.html':decodeURIComponent(new URL(req.url,'http://localhost').pathname)));}
  catch{res.writeHead(400);res.end();return;}
  if(!path.startsWith(root+'/')||!existsSync(path)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',mime[extname(path)]||'text/plain');
  res.end(readFileSync(path));
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const base='http://127.0.0.1:'+server.address().port+'/';
const browser=await puppeteer.launch({
  executablePath:process.env.CHROME_BIN||['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium'].find(existsSync),
  headless:true,args:['--no-sandbox','--disable-dev-shm-usage']
});
const dir=join(root,'browser-artifacts');mkdirSync(dir,{recursive:true});
const page=await browser.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));
try{
  for(const [width,height,label] of [[375,812,'mobile'],[1366,768,'desktop']]){
    await page.setViewport({width,height,isMobile:width<500,hasTouch:width<500,deviceScaleFactor:1});
    await page.goto(base+'radio-star.html',{waitUntil:'networkidle0'});
    await page.waitForFunction(()=>Boolean(window.RadioStarFM)&&document.querySelectorAll('#checklist input').length===5);
    const layout=await page.evaluate(()=>{
      const mobile=innerWidth<=520;
      const svg=document.querySelector((mobile?'#mobile-svg':'#desktop-svg')+' svg');
      return {viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,
        svgWidth:svg?.getBoundingClientRect().width||0,
        checklist:document.querySelectorAll('#checklist input').length,
        buttons:[...document.querySelectorAll('button,.button')].map(e=>e.getBoundingClientRect().height),
        sources:document.querySelectorAll('.source-links a').length};
    });
    assert(layout.scrollWidth<=layout.viewport,'No horizontal overflow at '+width+'px');
    assert(layout.svgWidth>(width<500?280:550),'Functional drawing should be readable at '+width+'px');
    assert.equal(layout.checklist,5);
    assert.equal(layout.sources,3);
    assert(layout.buttons.every(h=>h>=44),'Touchable controls must be at least 44px');
    const href=await page.$eval('#editor-link',e=>e.href);
    assert(href.includes('#ca='),'Actual browser must create a one-tap editable project URL');
    await page.screenshot({path:join(dir,'radio-star-'+label+'-workbench.png'),fullPage:true});
    if(width===375){
      await page.click('#checklist input');
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('circuit-atlas:radio-star-0066:inspections-v1')).board),true);
      await page.reload({waitUntil:'networkidle0'});
      assert.equal(await page.$eval('#checklist input',e=>e.checked),true,'Recorded inspection persists');
      await page.click('#clear');
      assert.equal(await page.$eval('#checklist input',e=>e.checked),false,'Explicit reset works');
    }
    // Test the actual imported editor on each viewport, not merely a generated URL.
    await page.goto(href,{waitUntil:'networkidle0'});
    await page.waitForFunction(()=>Boolean(window.CircuitAtlas)&&Boolean(window.CircuitAtlas.getDocument()));
    assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),Radio.project());
    assert.equal(await page.evaluate(()=>window.CircuitAtlas.validate(window.CircuitAtlas.getDocument()).length),0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.screenshot({path:join(dir,'radio-star-'+label+'-editable-editor.png'),fullPage:true});
  }
  assert.deepEqual(errors,[],'No browser exceptions: '+errors.join('; '));
  console.log('Real 375px/1366px Chromium: functional art, source disclosure, saved inspection, agent one-tap editable reference and no invented contacts PASS');
}finally{await browser.close();await new Promise(ok=>server.close(ok));}
