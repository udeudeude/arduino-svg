import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {existsSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {resolve,join,dirname,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import puppeteer from 'puppeteer-core';
const require=createRequire(import.meta.url);
const Project=require('../portable-project.js');
const Delivery=require('../hosted-delivery.js');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const registry=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8'));
const heltec=JSON.parse(readFileSync(join(root,'examples/hackerbox-0066-heltec-v2.json'),'utf8'));
// Exercise the large-project channel with real registered Heltec contacts
// and preserved agent audit notes. These synthetic, explicitly non-verified
// test annotations are not a wiring or assembly plan.
heltec.agentReviewNotes=Array.from({length:52},(_,i)=>({
  review:i+1,component:'heltec-v2',verified:false,
  note:'Source-aware review pending: confirm actual kit board revision, header edge offsets, external radio cable, supply polarity and individual contact positions before any assembly.'
}));
const notes=JSON.parse(readFileSync(join(root,'examples/hackerbox-0066-source-notes.json'),'utf8'));
const bytes=Buffer.from(JSON.stringify(Project.pack(heltec,registry,{title:'HackerBox 0066 Heltec V2 family',evidence:notes}),null,2)+'\n');
assert(bytes.length>12000,'A large project must be tested, not another tiny inline link');
const digest=createHash('sha256').update(bytes).digest('hex');
const deliveryDirectory=join(root,'deliveries'),deliveryFile=join(deliveryDirectory,digest+'.project.json');
mkdirSync(deliveryDirectory,{recursive:true});
const created=!existsSync(deliveryFile);
if(created)writeFileSync(deliveryFile,bytes,{flag:'wx'});
else assert(readFileSync(deliveryFile).equals(bytes),'A published content-addressed file must match its identifier');
const types={'.html':'text/html','.js':'application/javascript','.json':'application/json','.svg':'image/svg+xml'};
const server=createServer((req,res)=>{
  let requested;try{requested=decodeURIComponent(new URL(req.url,'http://localhost').pathname);}
  catch{res.writeHead(400);res.end();return;}
  const path=resolve(root,'.'+(requested==='/'?'/index.html':requested));
  if(!path.startsWith(root+'/')||!existsSync(path)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',types[extname(path)]||'text/plain');
  res.end(readFileSync(path));
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const base='http://127.0.0.1:'+server.address().port+'/';
const target=Delivery.url(digest,base);
const browser=await puppeteer.launch({
  executablePath:process.env.CHROME_BIN||['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium'].find(existsSync),
  headless:true,args:['--no-sandbox','--disable-dev-shm-usage']
});
const output=join(root,'browser-artifacts');mkdirSync(output,{recursive:true});
const errors=[];
try{
  const phone=await browser.newPage();
  phone.on('pageerror',e=>errors.push(e.message));
  await phone.setViewport({width:375,height:812,isMobile:true,hasTouch:true,deviceScaleFactor:2});
  await phone.goto(base,{waitUntil:'networkidle0'});
  await phone.waitForFunction(()=>Boolean(window.CircuitAtlas));
  const blank={version:1,components:[],connections:[]};
  await phone.evaluate(model=>CircuitAtlas.loadDocument(model),blank);
  await phone.goto(target,{waitUntil:'networkidle0'});
  await phone.waitForFunction(()=>!document.querySelector('#handoff-prompt').hidden);
  const confirmTarget=await phone.$eval('#handoff-accept',el=>el.getBoundingClientRect().height);
  assert(confirmTarget>=44,'An agent-delivery decision must be finger-sized');
  assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth),375);
  await phone.screenshot({path:join(output,'hosted-project-375-confirm.png'),fullPage:true});
  await phone.click('#handoff-dismiss');
  assert.deepEqual(await phone.evaluate(()=>CircuitAtlas.getDocument()),blank);
  assert.equal(await phone.evaluate(()=>location.search),'');
  assert.equal(await phone.evaluate(()=>JSON.parse(localStorage.getItem('circuit-atlas-handoff-backups')||'[]').length),0);
  await phone.goto(target,{waitUntil:'networkidle0'});
  await phone.waitForFunction(()=>!document.querySelector('#handoff-prompt').hidden);
  await phone.click('#handoff-accept');
  await phone.waitForFunction(()=>CircuitAtlas.getDocument().components[0]?.type==='heltec-lora32-v2');
  const received=await phone.evaluate(()=>CircuitAtlas.getDocument());
  assert.deepEqual(received,Project.unpack(JSON.parse(bytes.toString('utf8')),registry));
  assert.equal(await phone.evaluate(()=>location.search),'');
  assert.equal(await phone.evaluate(()=>JSON.parse(localStorage.getItem('circuit-atlas-handoff-backups')).length),1);
  assert.equal(await phone.evaluate(()=>CircuitAtlas.getRegistry().components['heltec-lora32-v2'].pins.length),36);
  assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth),375);
  await phone.screenshot({path:join(output,'hosted-project-375-imported.png'),fullPage:true});
  // A subsequent small inline circuit in the SAME session must use its own
  // accurate consent wording instead of inheriting the archive's description.
  await phone.evaluate(()=>{location.hash=CircuitHandoff.encode({version:1,components:[],connections:[]});});
  await phone.waitForFunction(()=>!document.querySelector('#handoff-prompt').hidden);
  assert.equal(await phone.$eval('#handoff-accept',el=>el.textContent),'Open circuit');
  assert.equal(await phone.$eval('#handoff-prompt strong',el=>el.textContent),'Open shared circuit?');
  await phone.click('#handoff-dismiss');
  assert.deepEqual(await phone.evaluate(()=>CircuitAtlas.getDocument()),received);
  // Replacing the published bytes beneath the same link must never import an
  // untrusted model or lose an existing project.
  writeFileSync(deliveryFile,Buffer.from(bytes.toString('utf8').replace('HackerBox 0066 Heltec V2 family','Altered malicious title')));
  await phone.goto(target,{waitUntil:'networkidle0'});
  await phone.waitForFunction(()=>document.querySelector('#status').textContent.includes('integrity check failed'));
  assert.deepEqual(await phone.evaluate(()=>CircuitAtlas.getDocument()),received);
  assert.equal(await phone.evaluate(()=>JSON.parse(localStorage.getItem('circuit-atlas-handoff-backups')).length),1);
  writeFileSync(deliveryFile,bytes);
  // The saved prior draft must remain accessible after a verified import.
  phone.once('dialog',dialog=>dialog.accept());
  await phone.click('#handoff-restore-inline');
  await phone.waitForFunction(()=>CircuitAtlas.getDocument().components.length===0);
  assert.deepEqual(await phone.evaluate(()=>CircuitAtlas.getDocument()),blank);
  await phone.close();
  const desktop=await browser.newPage();
  desktop.on('pageerror',e=>errors.push(e.message));
  await desktop.setViewport({width:1440,height:900,deviceScaleFactor:1});
  // Puppeteer pages share origin storage by default. A genuine first-visit
  // desktop cannot inherit the phone's deliberately restored blank draft.
  await desktop.goto(base,{waitUntil:'networkidle0'});
  await desktop.evaluate(()=>localStorage.clear());
  await desktop.goto(target,{waitUntil:'networkidle0'});
  await desktop.waitForFunction(()=>CircuitAtlas.getDocument().components[0]?.type==='heltec-lora32-v2');
  const state=await desktop.evaluate(()=>({
    width:innerWidth,scrollWidth:document.documentElement.scrollWidth,
    sourceCount:CircuitAtlas.getDocument().projectEvidence?.sources?.length,
    pins:CircuitAtlas.getRegistry().components['heltec-lora32-v2'].pins.length,
    archive:CircuitAtlas.exportProject().format
  }));
  assert(state.scrollWidth<=state.width);
  assert(state.sourceCount>=2&&state.pins===36&&state.archive===Project.FORMAT);
  await desktop.screenshot({path:join(output,'hosted-project-desktop-imported.png'),fullPage:true});
  await desktop.close();
  assert.deepEqual(errors,[]);
  console.log('Agent-published 36-contact Heltec archive: content-addressed phone URL, explicit decline/accept, 8-draft preservation, tamper rejection, restore and desktop import passed');
}finally{
  await browser.close();await new Promise(done=>server.close(done));
  if(created && existsSync(deliveryFile))rmSync(deliveryFile);
}
