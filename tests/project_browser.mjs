import assert from 'node:assert/strict';
import {existsSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {join,resolve,dirname,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import puppeteer from 'puppeteer-core';
const require=createRequire(import.meta.url);
const Project=require('../portable-project.js');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const registry=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8'));
const types={'.html':'text/html','.js':'application/javascript','.json':'application/json','.svg':'image/svg+xml'};
const server=createServer((req,res)=>{
  const requested=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const full=resolve(root,'.'+(requested==='/'?'/index.html':requested));
  if(!full.startsWith(root+'/')||!existsSync(full)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',types[extname(full)]||'text/plain');
  res.end(readFileSync(full));
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const base='http://127.0.0.1:'+server.address().port+'/';
const browser=await puppeteer.launch({
  executablePath:process.env.CHROME_BIN||['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium'].find(existsSync),
  headless:true,args:['--no-sandbox','--disable-dev-shm-usage']
});
const output=join(root,'browser-artifacts');
mkdirSync(output,{recursive:true});
const phone=await browser.newPage(),errors=[];
phone.on('pageerror',e=>errors.push(e.message));
const wait=async test=>{
  for(let i=0;i<60;i++){if(test())return;await new Promise(r=>setTimeout(r,150));}
  throw Error('Timed out awaiting the project download');
};
try{
  await phone.setViewport({width:375,height:812,isMobile:true,hasTouch:true,deviceScaleFactor:2});
  await phone.goto(base,{waitUntil:'networkidle0'});
  await phone.waitForFunction(()=>Boolean(window.CircuitAtlas));
  const initial=await phone.evaluate(()=>CircuitAtlas.getDocument());
  const client=await phone.createCDPSession();
  await client.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:output});
  const saved=join(output,'circuit-atlas.project.json');
  if(existsSync(saved))rmSync(saved);
  await phone.click('#project-export');
  await wait(()=>existsSync(saved));
  const exportData=JSON.parse(readFileSync(saved,'utf8'));
  assert.deepEqual(Project.unpack(exportData,registry),initial);
  assert.deepEqual(await phone.evaluate(()=>window.CircuitAtlas.exportProject()),exportData);
  const phoneButton=await phone.$eval('#project-export',el=>({
    height:el.getBoundingClientRect().height,width:el.getBoundingClientRect().width,
    label:el.textContent.trim()
  }));
  assert(phoneButton.height>=40&&phoneButton.width>=55,'Mobile archive button must be a usable touch target');
  assert.equal(await phone.evaluate(()=>document.documentElement.scrollWidth),375);
  await phone.screenshot({path:join(output,'project-archive-375-before-import.png'),fullPage:true});

  // An incoming archive never silently discards a phone draft.
  const blank={version:1,components:[],connections:[]};
  await phone.evaluate(data=>CircuitAtlas.loadDocument(data),blank);
  assert.deepEqual(await phone.evaluate(()=>CircuitAtlas.getDocument()),blank);
  phone.once('dialog',dialog=>dialog.dismiss());
  await (await phone.$('#file')).uploadFile(saved);
  await phone.waitForFunction(()=>document.querySelector('#file').value==='');
  assert.deepEqual(await phone.evaluate(()=>CircuitAtlas.getDocument()),blank,'Declining archive must preserve the entire previous document');
  assert.equal(await phone.evaluate(()=>JSON.parse(localStorage.getItem('circuit-atlas-handoff-backups')||'[]').length),0);
  phone.once('dialog',dialog=>dialog.accept());
  await (await phone.$('#file')).uploadFile(saved);
  await phone.waitForFunction(()=>CircuitAtlas.getDocument().components.length>0);
  assert.deepEqual(await phone.evaluate(()=>CircuitAtlas.getDocument()),initial);
  assert.equal(await phone.evaluate(()=>JSON.parse(localStorage.getItem('circuit-atlas-handoff-backups')).length),1);
  await phone.screenshot({path:join(output,'project-archive-375-imported.png'),fullPage:true});

  // Even a structurally valid diagram must be refused when the archive lies
  // about its registered component pin geometry or electrical bus nets.
  const sabotaged=structuredClone(exportData);
  const type=Object.keys(sabotaged.componentContracts)[0];
  sabotaged.componentContracts[type].pins[0].x+=2.54;
  const invalid=join(output,'mutated-contract.project.json');
  writeFileSync(invalid,JSON.stringify(sabotaged));
  const before=await phone.evaluate(()=>CircuitAtlas.getDocument());
  await (await phone.$('#file')).uploadFile(invalid);
  await phone.waitForFunction(()=>document.querySelector('#status').textContent.includes('contract differs'));
  assert.deepEqual(await phone.evaluate(()=>CircuitAtlas.getDocument()),before);
  assert.equal(await phone.evaluate(()=>JSON.parse(localStorage.getItem('circuit-atlas-handoff-backups')).length),1);

  // The previous local draft remains a durable, reversible phone action.
  phone.once('dialog',dialog=>dialog.accept());
  await phone.evaluate(()=>document.querySelector('#handoff-restore-inline').click());
  await phone.waitForFunction(()=>CircuitAtlas.getDocument().components.length===0);
  assert.deepEqual(await phone.evaluate(()=>CircuitAtlas.getDocument()),blank);
  assert.equal(await phone.evaluate(()=>JSON.parse(localStorage.getItem('circuit-atlas-handoff-backups')).length),0);

  // An agent supplies source notes with their own epistemic status. They stay
  // in the editable document and are marked stale after an actual graph edit.
  const evidence={reviewStatus:'source-referenced',sources:[{
    url:'https://www.instructables.com/HackerBox-0066-Radio-Star/',
    claim:'This source does not validate the demonstration wiring',status:'unverified'
  }]};
  const attributed=Project.pack(initial,registry,{evidence});
  const evidencePath=join(output,'source-attributed.project.json');
  writeFileSync(evidencePath,JSON.stringify(attributed));
  phone.once('dialog',dialog=>dialog.accept());
  await (await phone.$('#file')).uploadFile(evidencePath);
  await phone.waitForFunction(()=>CircuitAtlas.getDocument().projectEvidence?.sources?.length===1);
  assert.equal(await phone.evaluate(()=>CircuitAtlas.getDocument().projectEvidence.reviewStatus),'source-referenced');
  const attempt=await phone.evaluate(()=>{
    const current=CircuitAtlas.getDocument(),reg=CircuitAtlas.getRegistry();
    for(const a of current.components){
      for(const b of current.components){
        if(a.id===b.id)continue;
        for(const ap of reg.components[a.type].pins.slice(0,15)){
          for(const bp of reg.components[b.type].pins.slice(0,3)){
            const change=CircuitAtlas.connectPins({component:a.id,pin:ap.id},{component:b.id,pin:bp.id});
            if(change.ok)return change;
          }
        }
      }
    }
    return {error:'No valid spare electrical contact was found'};
  });
  assert(attempt.ok,JSON.stringify(attempt));
  assert.equal(await phone.evaluate(()=>CircuitAtlas.getDocument().projectEvidence.reviewStatus),'needs-recheck');

  const desktop=await browser.newPage();
  desktop.on('pageerror',e=>errors.push(e.message));
  await desktop.setViewport({width:1440,height:900,deviceScaleFactor:1});
  await desktop.goto(base,{waitUntil:'networkidle0'});
  await desktop.waitForFunction(()=>Boolean(window.CircuitAtlas));
  const stage=await desktop.evaluate(()=>({
    scrollWidth:document.documentElement.scrollWidth,
    width:innerWidth,
    projectVisible:!!document.querySelector('#project-export'),
    exported:window.CircuitAtlas.exportProject().format
  }));
  assert(stage.projectVisible&&stage.exported===Project.FORMAT);
  assert(stage.scrollWidth<=stage.width);
  await desktop.screenshot({path:join(output,'project-archive-desktop.png'),fullPage:true});
  await desktop.close();
  assert.deepEqual(errors,[],'No script/runtime exceptions on the actual mobile or desktop browser');
  console.log('Portable archive exported, imported, rejected on contract tampering and restored on 375px/1440px Chromium');
}finally{
  await browser.close();await new Promise(ok=>server.close(ok));
}
