import assert from 'node:assert/strict';
import {existsSync,mkdirSync,readFileSync,rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {dirname,extname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import puppeteer from 'puppeteer-core';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const Project=require('../portable-project.js');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const mime={'.html':'text/html','.js':'text/javascript','.json':'application/json'};
const server=createServer((req,res)=>{
  let pathname;
  try{pathname=decodeURIComponent(new URL(req.url,'http://local').pathname);}catch{res.writeHead(400).end();return;}
  const path=resolve(root,'.'+pathname);
  if(!path.startsWith(root+'/')||!existsSync(path)){res.writeHead(404).end();return;}
  res.setHeader('Content-Type',mime[extname(path)]||'text/plain');res.end(readFileSync(path));
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const base='http://127.0.0.1:'+server.address().port+'/';
const browser=await puppeteer.launch({
  executablePath:process.env.CHROME_BIN||['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium'].find(existsSync),
  headless:true,args:['--no-sandbox','--disable-dev-shm-usage']
});
mkdirSync(join(root,'browser-artifacts'),{recursive:true});
const page=await browser.newPage(),errors=[];
const registry=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8'));
const client=await page.createCDPSession();
await client.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:join(root,'browser-artifacts')});
page.on('pageerror',error=>errors.push(error.message));
try{
  for(const [width,height,label] of [[375,812,'mobile'],[1366,768,'desktop']]){
    await page.setViewport({width,height,isMobile:width===375,hasTouch:width===375,deviceScaleFactor:1});
    await page.goto(base+'hackerbox-0066.html',{waitUntil:'networkidle0'});
    await page.waitForFunction(()=>document.querySelectorAll('#pin-table .pin').length===36);
    const result=await page.evaluate(()=>({
      width:innerWidth,scroll:document.documentElement.scrollWidth,
      pins:document.querySelectorAll('#pin-table .pin').length,
      output:document.querySelector('#quarter').textContent,
      linkHeights:[...document.querySelectorAll('.action,button')].map(x=>x.getBoundingClientRect().height),
      fmPreview:document.querySelector('#fm-preview svg')!==null,
      antennaPreview:document.querySelector('#antenna-preview svg')!==null,
      enabled:!document.querySelector('#download').disabled
    }));
    assert(result.scroll<=result.width,'375px and desktop must not horizontally overflow');
    assert.equal(result.pins,36);
    assert.equal(result.output,'81.91 mm');
    assert(result.linkHeights.every(h=>h>=44),'All primary actions are touch-sized');
    assert(result.fmPreview&&result.antennaPreview&&result.enabled);
    if(width===375){
      for(const [button,name,type,contacts] of [
        ['#fm-project','HackerBox-0066-FM.project.json','hackerbox-0066-fm-functional',0],
        ['#heltec-project','HackerBox-0066-Heltec.project.json','heltec-lora32-v2',36]
      ]){
        const path=join(root,'browser-artifacts',name);
        if(existsSync(path))rmSync(path);
        assert.equal(await page.$eval(button,e=>e.disabled),false);
        await page.click(button);
        let saved=false;
        for(let retry=0;retry<40;retry++){
          if(existsSync(path)){saved=true;break;}
          await new Promise(ok=>setTimeout(ok,125));
        }
        assert(saved,'The 0066 dossier must download '+name+' to the phone');
        const archive=JSON.parse(readFileSync(path,'utf8'));
        const editable=Project.unpack(archive,registry);
        assert.equal(editable.components[0].type,type);
        assert.equal(editable.connections.length,0);
        assert.equal(registry.components[type].pins.length,contacts);
        assert(archive.diagram.projectEvidence.sources.length>=2);
      }
    }
    await page.screenshot({path:join(root,'browser-artifacts','hackerbox-0066-'+label+'.png'),fullPage:true});
    await page.evaluate(()=>document.querySelectorAll('details').forEach(d=>d.open=true));
    const expanded=await page.evaluate(()=>({
      scroll:document.documentElement.scrollWidth,viewport:innerWidth,
      drawings:[...document.querySelectorAll('.diagram svg')].map(e=>e.getBoundingClientRect().width),
      contacts:document.querySelectorAll('#pin-table .pin').length
    }));
    assert(expanded.scroll<=expanded.viewport,'Expanded source vectors and all contacts fit at '+width+'px');
    assert(expanded.drawings.every(w=>w>(width<500?235:250)),'Original SVG detail drawings must remain legible');
    assert.equal(expanded.contacts,36);
    await page.screenshot({path:join(root,'browser-artifacts','hackerbox-0066-'+label+'-expanded.png'),fullPage:true});
    await page.evaluate(()=>document.querySelectorAll('details').forEach(d=>d.open=false));
    await page.$eval('#radials',el=>{el.value='6';el.dispatchEvent(new Event('change',{bubbles:true}));});
    assert.equal(new URL(await page.$eval('#antenna-link',e=>e.href)).searchParams.get('r'),'6');
    const fm=await page.$eval('#fm-link',e=>e.href);
    const heltec=await page.$eval('#heltec-link',e=>e.href);
    for(const [link,type,count] of [[fm,'hackerbox-0066-fm-functional',0],[heltec,'heltec-lora32-v2',36]]){
      await page.goto(link,{waitUntil:'networkidle0'});
      await page.waitForFunction(()=>window.CircuitAtlas&&window.CircuitAtlas.getDocument());
      // The first link may be accepted automatically, but subsequent links
      // MUST preserve the current user's project until explicit confirmation.
      const pending=await page.evaluate(()=>!document.querySelector('#handoff-prompt').hidden);
      if(pending){
        const before=await page.evaluate(()=>window.CircuitAtlas.getDocument());
        assert.notEqual(before.components[0]?.type,type,'A new linked project cannot silently replace an existing draft');
        await page.click('#handoff-accept');
      }
      await page.waitForFunction(expected=>window.CircuitAtlas.getDocument().components[0]?.type===expected,{},type);
      const actual=await page.evaluate(()=>({
        diagram:window.CircuitAtlas.getDocument(),
        errors:window.CircuitAtlas.validate(window.CircuitAtlas.getDocument())
      }));
      assert.equal(actual.diagram.components[0].type,type);
      assert.equal(actual.diagram.connections.length,0);
      assert.equal(actual.errors.length,0);
      assert.equal(actual.diagram.components.length,1);
      assert(count===0||actual.diagram.components[0].id==='heltec-v2');
    }
    await page.goto(base+'hackerbox-0066.html',{waitUntil:'networkidle0'});
  }
  assert.deepEqual(errors,[],'No browser exceptions: '+errors.join('; '));
  console.log('Real 375px/desktop Chromium: dossier source views, 36 pins, responsive actions, antenna controls and BOTH fully editable one-tap imports PASS');
}finally{await browser.close();await new Promise(done=>server.close(done));}
