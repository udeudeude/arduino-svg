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
const registry=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8'));
const diagram=require('../compose.js').compose('Arduino Uno Rev3 with one red LED on D3 and a button on D2',registry).diagram;
const types={'.html':'text/html','.js':'application/javascript','.json':'application/json','.svg':'image/svg+xml'};
const server=createServer((req,res)=>{
  const path=resolve(root,'.'+(decodeURIComponent(new URL(req.url,'http://localhost').pathname)==='/'?'/index.html':decodeURIComponent(new URL(req.url,'http://localhost').pathname)));
  if(!path.startsWith(root+'/')||!existsSync(path)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',types[extname(path)]||'text/plain');
  res.end(readFileSync(path));
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const base='http://127.0.0.1:'+server.address().port+'/';
const browser=await puppeteer.launch({
  executablePath:process.env.CHROME_BIN||['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium'].find(existsSync),
  headless:true,args:['--no-sandbox','--disable-dev-shm-usage']
});
const output=join(root,'browser-artifacts');mkdirSync(output,{recursive:true});
const page=await browser.newPage();
const errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
  await page.setViewport({width:375,height:812,isMobile:true,hasTouch:true,deviceScaleFactor:2});
  const hash=Handoff.encode(diagram);
  await page.goto(base+hash,{waitUntil:'networkidle0'});
  await page.waitForFunction(()=>Boolean(window.CircuitAtlas)&&location.hash==='');
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),diagram,
    'A fresh visitor receives an editable agent-authored diagram');
  assert.equal(await page.evaluate(()=>document.querySelector('#handoff-prompt').hidden),true);
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.validate(window.CircuitAtlas.getDocument()).length),0);
  const outgoing=await page.evaluate(()=>window.CircuitAtlas.shareLink());
  assert.deepEqual(Handoff.decode(new URL(outgoing).hash),diagram);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);

  // A pre-existing deliberately empty user draft is NOT replaced until a tap.
  const prior={version:1,components:[],connections:[]};
  await page.evaluate(previous=>localStorage.setItem('circuit-atlas',JSON.stringify(previous)),prior);
  await page.goto(base+'?step=existing'+hash,{waitUntil:'networkidle0'});
  await page.waitForFunction(()=>Boolean(window.CircuitAtlas)&&!document.querySelector('#handoff-prompt').hidden);
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),prior);
  const decision=await page.evaluate(()=>{
    const prompt=document.querySelector('#handoff-prompt');
    const buttons=[...prompt.querySelectorAll('button')].map(button=>button.getBoundingClientRect().height);
    return {width:document.documentElement.scrollWidth,heights:buttons,top:prompt.getBoundingClientRect().top};
  });
  assert.equal(decision.width,375,'Incoming link banner must not cause horizontal scrolling');
  assert(decision.heights.every(h=>h>=44),'Link decisions need finger-sized targets');
  await page.screenshot({path:join(output,'agent-link-mobile-decision.png'),fullPage:true});
  await page.click('#handoff-dismiss');
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),prior);
  assert.equal(await page.evaluate(()=>location.hash),'');
  await page.goto(base+'?step=accepted'+hash,{waitUntil:'networkidle0'});
  await page.waitForFunction(()=>Boolean(window.CircuitAtlas)&&!document.querySelector('#handoff-prompt').hidden);
  await page.click('#handoff-accept');
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),diagram);
  assert.equal(await page.evaluate(()=>location.hash),'');
  assert.equal(await page.evaluate(()=>document.querySelector('#handoff-restore').hidden),false);
  assert.equal(await page.evaluate(()=>document.querySelector('#handoff-backup-banner').hidden),false,
    'The durable backup action must be visible without scrolling the overflow toolbar');
  const backupLayout=await page.evaluate(()=>{
    const banner=document.querySelector('#handoff-backup-banner');
    const buttons=[...banner.querySelectorAll('button')].map(button=>button.getBoundingClientRect());
    return {height:banner.getBoundingClientRect().height,buttonTops:buttons.map(rect=>rect.top)};
  });
  assert(backupLayout.height<=70&&Math.abs(backupLayout.buttonTops[0]-backupLayout.buttonTops[1])<=3,
    'Draft restore and dismiss must fit on one compact phone row');
  assert.equal(await page.evaluate(()=>document.querySelector('#legacy-notice').hidden),true,
    'A verified, current Uno link should not show historic incorrect-board warnings');
  const firstBackups=JSON.parse(await page.evaluate(()=>localStorage.getItem('circuit-atlas-handoff-backups')));
  assert.equal(firstBackups.length,1);
  assert.deepEqual(JSON.parse(firstBackups[0]),prior);
  await page.screenshot({path:join(output,'agent-link-mobile-open.png'),fullPage:true});
  // Consecutive agent links must not silently discard the earlier draft.
  const revision=structuredClone(diagram);
  revision.components[0].label='Second share revision';
  await page.evaluate(fragment=>{location.hash=fragment;},Handoff.encode(revision));
  await page.waitForFunction(()=>!document.querySelector('#handoff-prompt').hidden);
  await page.click('#handoff-accept');
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),revision);
  const secondBackups=JSON.parse(await page.evaluate(()=>localStorage.getItem('circuit-atlas-handoff-backups')));
  assert.equal(secondBackups.length,2,'Backups retain older and immediately previous drafts');
  assert.deepEqual(JSON.parse(secondBackups[1]),diagram);
  await page.reload({waitUntil:'networkidle0'});
  await page.waitForFunction(()=>Boolean(window.CircuitAtlas)&&
    !document.querySelector('#handoff-backup-banner').hidden);
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),revision,
    'Latest linked project persists across reload with prior drafts still restorable');
  page.once('dialog',async dialog=>dialog.accept());
  await page.evaluate(()=>document.querySelector('#handoff-restore-inline').click());
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().components[0]?.label!=='Second share revision');
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),diagram);
  assert.equal(JSON.parse(await page.evaluate(()=>localStorage.getItem('circuit-atlas-handoff-backups'))).length,1);
  page.once('dialog',async dialog=>dialog.accept());
  await page.evaluate(()=>document.querySelector('#handoff-restore-inline').click());
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().components.length===0);
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),prior);
  assert.equal(await page.evaluate(()=>document.querySelector('#handoff-restore').hidden),true);
  assert.equal(await page.evaluate(()=>document.querySelector('#handoff-backup-banner').hidden),true);
  // Same-tab URL fragments are handled without reloading the editor.
  await page.evaluate(fragment=>{location.hash=fragment;},hash);
  await page.waitForFunction(()=>!document.querySelector('#handoff-prompt').hidden);
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),prior);
  await page.click('#handoff-dismiss');
  await page.goto(base+'?step=invalid#ca=??',{waitUntil:'networkidle0'});
  await page.waitForFunction(()=>Boolean(window.CircuitAtlas));
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),prior,
    'A malformed link must preserve existing saved state');
  assert.match(await page.evaluate(()=>document.querySelector('#status').textContent),/Shared link rejected/);
  assert.equal(errors.length,0,'Browser must not have JavaScript exceptions: '+errors.join('; '));
  console.log('375px actual Chromium: fresh import, preserve/dismiss/restore user draft, malformed refusal, share round trip passed');
}finally{await browser.close();await new Promise(ok=>server.close(ok));}
