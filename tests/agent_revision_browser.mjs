import assert from 'node:assert/strict';
import {existsSync,mkdirSync,readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {spawnSync} from 'node:child_process';
import {join,resolve,dirname,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
import puppeteer from 'puppeteer-core';
const require=createRequire(import.meta.url);
const Project=require('../portable-project.js');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const registry=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8'));
// Use the source-registered populated board, not the legacy inaccurate Uno
// silhouette. All three connections name actual registered contacts.
const model={
  version:1,
  components:[
    {id:'board',type:'uno-r3-populated',x:80,y:80,label:'Source-registered Uno Rev3'},
    {id:'resistor1',type:'resistor',x:1170,y:215,resistanceOhms:820,resistorTolerancePercent:5,label:'820 Ω series'},
    {id:'lamp',type:'led',x:1350,y:205,label:'Source-bounded LED'}
  ],
  connections:[
    {from:{component:'board',pin:'connector64'},to:{component:'resistor1',pin:'1'},color:'#d97732'},
    {from:{component:'resistor1',pin:'2'},to:{component:'lamp',pin:'A'},color:'#d97732'},
    {from:{component:'lamp',pin:'K'},to:{component:'board',pin:'connector57'},color:'#394c59'}
  ]
};
model.projectEvidence={reviewStatus:'source-referenced',sources:[{url:'https://docs.arduino.cc/hardware/uno-rev3/',
  status:'source-stated',claim:'Arduino source is an illustrative reference, not verified physical jumper positioning'}]};
const dir=mkdtempSync(join(tmpdir(),'atlas-phone-revision-'));
const archivePath=join(dir,'source.project.json'),planPath=join(dir,'plan.json'),revisedPath=join(dir,'revised.project.json');
writeFileSync(archivePath,JSON.stringify(Project.pack(model,registry,{title:'Agent circuit to iPhone'})));
writeFileSync(planPath,JSON.stringify({operations:[
  {op:'move',id:'lamp',x:1310,y:180},
  {op:'label',id:'lamp',label:'Agent-edited on registered contacts'},
  {op:'resistance',id:'resistor1',ohms:330,tolerancePercent:5},
  {op:'label',id:'resistor1',label:'R1 · 330 Ω series'}
]}));
const command=spawnSync(process.execPath,[join(root,'tools/agent-revise.mjs'),'revise',
  archivePath,planPath,'--output',revisedPath],{encoding:'utf8'});
assert.equal(command.status,0,command.stderr);
const changed=Project.unpack(JSON.parse(readFileSync(revisedPath,'utf8')),registry);
assert.equal(changed.connections.length,3);
assert.equal(changed.components.find(p=>p.id==='resistor1').resistanceOhms,330);
assert.equal(changed.components.find(p=>p.id==='resistor1').label,'R1 · 330 Ω series');
assert.equal(changed.projectEvidence.reviewStatus,'needs-recheck');
const type={'.html':'text/html','.js':'application/javascript','.json':'application/json','.svg':'image/svg+xml'};
const server=createServer((req,res)=>{
  const request=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const full=resolve(root,'.'+(request==='/'?'/index.html':request));
  if(!full.startsWith(root+'/')||!existsSync(full)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',type[extname(full)]||'text/plain');res.end(readFileSync(full));
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const base='http://127.0.0.1:'+server.address().port+'/';
const browser=await puppeteer.launch({
  executablePath:process.env.CHROME_BIN||['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium'].find(existsSync),
  headless:true,args:['--no-sandbox','--disable-dev-shm-usage']
});
const artifacts=join(root,'browser-artifacts');mkdirSync(artifacts,{recursive:true});
const errors=[];
try{
  for(const [width,height,label] of [[375,812,'375'],[1440,900,'desktop']]){
    const page=await browser.newPage();page.on('pageerror',error=>errors.push(error.message));
    await page.setViewport({width,height,isMobile:width===375,hasTouch:width===375,deviceScaleFactor:1});
    await page.goto(base,{waitUntil:'networkidle0'});
    await page.waitForFunction(()=>Boolean(window.CircuitAtlas));
    // Start with an intentional phone draft. The default onboarding example is
    // not always treated as user-authored work by the backup policy.
    await page.evaluate(()=>CircuitAtlas.loadDocument({version:1,components:[],connections:[]}));
    const old=await page.evaluate(()=>CircuitAtlas.getDocument());
    page.once('dialog',dialog=>dialog.accept());
    await (await page.$('#file')).uploadFile(revisedPath);
    await page.waitForFunction(()=>window.CircuitAtlas.getDocument().components.some(c=>c.label==='Agent-edited on registered contacts'));
    assert.deepEqual(await page.evaluate(()=>CircuitAtlas.getDocument()),changed,'Phone must import exact revised registered graph');
    assert.equal(changed.components[0].type,'uno-r3-populated');
    assert.equal(await page.evaluate(()=>document.body.innerText.includes('Saved Uno artwork has the wrong outline')),false,
      'An agent-built acceptance drawing must not silently render deprecated inaccurate board art');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('circuit-atlas-handoff-backups')).length),1);
    assert.equal(await page.evaluate(()=>CircuitAtlas.exportProject().diagram.agentRevisions.length),1);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'No horizontal phone overflow');
    await page.screenshot({path:join(artifacts,'agent-revised-project-'+label+'.png'),fullPage:true});
    page.once('dialog',dialog=>dialog.accept());
    await page.evaluate(()=>document.querySelector('#handoff-restore-inline').click());
    await page.waitForFunction(()=>CircuitAtlas.getDocument().components.every(c=>c.label!=='Agent-edited on registered contacts'));
    assert.deepEqual(await page.evaluate(()=>CircuitAtlas.getDocument()),old,'Original draft must remain recoverable');
    await page.close();
  }
  assert.deepEqual(errors,[]);
  console.log('CLI-authored, audited project imported on 375px and desktop real Chromium with preserved exact pins, source downgrade and restorable phone draft');
}finally{
  await browser.close();await new Promise(ok=>server.close(ok));rmSync(dir,{recursive:true,force:true});
}
