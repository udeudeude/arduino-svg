import assert from 'node:assert/strict';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {join, dirname, extname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import puppeteer from 'puppeteer-core';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const types={'.html':'text/html','.js':'application/javascript','.json':'application/json','.svg':'image/svg+xml'};
const server=createServer((req,res)=>{
  const requestPath=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const path=resolve(root,'.'+(requestPath==='/'?'/index.html':requestPath));
  if(!path.startsWith(root+'/')||!existsSync(path)){res.writeHead(404);res.end('Not found');return;}
  res.setHeader('Content-Type',types[extname(path)]||'text/plain');
  res.end(readFileSync(path));
});
const listen=()=>new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
await listen();
const base='http://127.0.0.1:'+server.address().port+'/';
const locations=['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium'];
const executablePath=process.env.CHROME_BIN||locations.find(existsSync);
if(!executablePath)throw Error('Chrome not found on runner');
const browser=await puppeteer.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const output=join(root,'browser-artifacts');
mkdirSync(output,{recursive:true});
try{
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewport({width:1440,height:920});
  await page.goto(base,{waitUntil:'networkidle0'});
  await page.waitForFunction(()=>Boolean(window.CircuitAtlas),{timeout:8000}).catch(async()=>{
    const diagnostic=await page.evaluate(()=>({
      appError:document.querySelector('#app-error')?.textContent,
      status:document.querySelector('#status')?.textContent,
      scripts:[...document.scripts].map(s=>({src:s.src,loaded:s.readyState})),
      autoLayout:typeof window.CircuitAutoLayout
    }));
    throw Error('Editor initialization failed: '+JSON.stringify(diagnostic)+'; browser errors: '+errors.join('; '));
  });
  // Fresh visitors must see the manufacturer-derived, *connected* Uno on
  // arrival, not an empty canvas or the deprecated conceptual rectangle.
  const firstVisit=await page.evaluate(()=>{
    const doc=window.CircuitAtlas.getDocument();
    const board=doc.components.find(part=>part.id==='board');
    const def=window.CircuitAtlas.getRegistry().components[board?.type];
    return {board,partTypes:doc.components.map(part=>part.type),
      connections:doc.connections,issues:window.CircuitAtlas.diagnostics(),
      blocked:window.CircuitAtlas.inspectRoutes().filter(route=>!route.routed).length,
      artPaths:document.querySelectorAll('[data-part-id="board"] path').length,
      renderer:def?.render,boardSize:def?.size,
      status:document.querySelector('#status').textContent};
  });
  assert.equal(firstVisit.board?.type,'uno-r3-populated','First visit must open the official Uno');
  assert.deepEqual(firstVisit.partTypes.sort(),['button','led','resistor','uno-r3-populated']);
  assert.equal(firstVisit.connections.length,5,'The starter must contain actual connected LED and button paths');
  assert(firstVisit.connections.some(w=>w.from.component==='board'&&w.from.pin==='connector57'||
    w.to.component==='board'&&w.to.pin==='connector57'),
    'Starter ground must use the documented official Uno header');
  assert.equal(firstVisit.board.rotation??0,0,'The official Uno must be upright with USB on the left');
  assert.equal(firstVisit.renderer,'arduino-official-vector');
  assert(firstVisit.boardSize.w>1000&&firstVisit.boardSize.h>700,'Do not substitute the old 230x320 rectangle');
  assert(firstVisit.artPaths>100,'Render the populated manufacturer artwork, not a silhouette');
  assert.deepEqual(firstVisit.issues,[]);
  assert.equal(firstVisit.blocked,0,'Do not launch with red dashed broken wires');
  assert.match(firstVisit.status,/Starter: official Arduino Uno Rev3/);
  // The same saved model must offer a symbolic circuit without replacing the
  // real physical artwork. Unsupported circuits must show literal endpoints.
  const originalLinked=await page.evaluate(()=>({
    document:window.CircuitAtlas.getDocument(),export:window.CircuitAtlas.exportSVG()
  }));
  await page.click('[data-display-view="schematic"]');
  const schematicDesktop=await page.evaluate(()=>({
    view:window.CircuitAtlas.getViewMode(),
    text:document.querySelector('#alternate-view').textContent,
    symbol:!!document.querySelector('#alternate-view .electrical-schematic'),
    drawingHidden:getComputedStyle(document.querySelector('#drawing')).display==='none',
    document:window.CircuitAtlas.getDocument(),
    export:window.CircuitAtlas.exportSVG()
  }));
  assert.equal(schematicDesktop.view,'schematic');
  assert(schematicDesktop.symbol&&schematicDesktop.drawingHidden,
    'Schematic must be visible as a distinct view, not false physical geometry');
  assert.match(schematicDesktop.text,/GND bus|Registered electrical nets/);
  assert.deepEqual(schematicDesktop.document,originalLinked.document);
  assert.equal(schematicDesktop.export,originalLinked.export);
  await page.screenshot({path:join(output,'linked-view-desktop-schematic.png'),fullPage:true});
  await page.click('[data-display-view="assembly"]');
  assert.equal(await page.evaluate(()=>document.querySelectorAll('#alternate-view .view-step').length),5,
    'Assembly review must expose each exact saved electrical connection');
  const connectionButtons=await page.evaluate(()=>document.querySelectorAll('#alternate-view .view-step-pins button').length);
  assert.equal(connectionButtons,10,'Each saved wire must expose both registered terminals');
  await page.screenshot({path:join(output,'linked-view-desktop-assembly.png'),fullPage:true});
  await page.click('#alternate-view .view-step-pins button');
  await page.waitForFunction(()=>window.CircuitAtlas.getViewMode()==='physical');
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),originalLinked.document);
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.exportSVG()),originalLinked.export);
  const linkedMobile=await browser.newPage();
  await linkedMobile.setViewport({width:375,height:812,isMobile:true,hasTouch:true,deviceScaleFactor:2});
  await linkedMobile.goto(base,{waitUntil:'networkidle0'});
  await linkedMobile.waitForFunction(()=>Boolean(window.CircuitAtlas));
  const physicalMobileBefore=await linkedMobile.evaluate(()=>({
    original:window.CircuitAtlas.exportSVG(),
    hidden:getComputedStyle(document.querySelector('.view-switch')).display==='none',
    buttonVisible:document.querySelector('#view-menu').getBoundingClientRect().width>35
  }));
  assert(physicalMobileBefore.hidden&&physicalMobileBefore.buttonVisible,
    'Phone physical mode must keep the new rail out of the already-tight board canvas');
  await linkedMobile.click('#view-menu');
  const phoneSchematic=await linkedMobile.evaluate(()=>({
    width:document.documentElement.scrollWidth,
    mode:window.CircuitAtlas.getViewMode(),
    symbol:!!document.querySelector('#alternate-view .electrical-schematic'),
    buttons:[...document.querySelectorAll('.view-switch button')].map(e=>({
      h:e.getBoundingClientRect().height,w:e.getBoundingClientRect().width,
      visible:e.getBoundingClientRect().right<=innerWidth+1}))
  }));
  assert.equal(phoneSchematic.width,375,'Symbolic mode must not cause horizontal page overflow');
  assert(phoneSchematic.buttons.every(b=>b.h>=42&&b.visible),
    'All three modes must be reachable on a 375px phone');
  assert(phoneSchematic.symbol);
  assert.equal(await linkedMobile.evaluate(()=>window.CircuitAtlas.exportSVG()),physicalMobileBefore.original,
    'Mobile symbolic reading cannot alter editable physical SVG');
  await linkedMobile.screenshot({path:join(output,'linked-view-mobile-schematic-375.png'),fullPage:true});
  await linkedMobile.click('[data-display-view="assembly"]');
  const assemblyPhone=await linkedMobile.evaluate(()=>({
    width:document.documentElement.scrollWidth,
    warning:document.querySelector('#alternate-view .view-warning')?.textContent,
    buttons:[...document.querySelectorAll('#alternate-view .view-step-pins button')].map(e=>({
      width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height}))
  }));
  assert.equal(assemblyPhone.width,375);
  assert.match(assemblyPhone.warning,/NOT been verified/);
  assert(assemblyPhone.buttons.every(e=>e.height>=44&&e.width>120));
  await linkedMobile.screenshot({path:join(output,'linked-view-mobile-assembly-375.png'),fullPage:true});
  await linkedMobile.close();


  // Source-calibrated physical breadboard test: the user saw an incorrectly
  // miniature breadboard against a real Uno. Verify both at ONE world scale.
  // This independent page never modifies the user's default circuit.
  // Keep fixture-local project saves isolated from the normal starter review.
  const physicalContext=await browser.createBrowserContext();
  const physicalPhone=await physicalContext.newPage();
  await physicalPhone.setViewport({width:375,height:812,deviceScaleFactor:2,isMobile:true,hasTouch:true});
  await physicalPhone.goto(base,{waitUntil:'networkidle0'});
  await physicalPhone.waitForFunction(()=>Boolean(window.CircuitAtlas));
  const physicalDraft={version:1,components:[
    {id:'board',type:'uno-r3-populated',x:50,y:80},
    {id:'proto',type:'breadboard-254',x:1170,y:80}
  ],connections:[{from:{component:'board',pin:'connector57'},
      to:{component:'proto',pin:'N1'},color:'#486477'}]};
  await physicalPhone.evaluate(data=>window.CircuitAtlas.loadDocument(data),physicalDraft);
  const physicalResult=await physicalPhone.evaluate(()=>{
    const registry=window.CircuitAtlas.getRegistry().components;
    const mini=registry['breadboard-254'],uno=registry['uno-r3-populated'];
    const svg=document.querySelector('#drawing');
    const part=svg.querySelector('g[data-part-id="proto"]');
    return {screen:document.documentElement.scrollWidth,correctPart:!!part,
      contacts:part?.querySelectorAll('[data-pin]').length,
      ratio:mini.size.h/uno.size.h,physical:mini.physical,
      valid:window.CircuitAtlas.validate(window.CircuitAtlas.getDocument()),
      selected:window.CircuitAtlas.getDocument().components.map(p=>p.type),
      exported:window.CircuitAtlas.exportSVG(),
      contactCenters:mini.pins.filter(p=>['a1','b1','a2'].includes(p.id)).map(p=>({id:p.id,x:p.x,y:p.y}))};
  });
  assert.equal(physicalResult.screen<=375,true,'375px physical editor cannot overflow horizontally');
  assert(physicalResult.correctPart,'The actual calibrated board must render, not a library-only stub');
  assert.equal(physicalResult.contacts,120,'All 120 actual hole identities must be selectable');
  assert(physicalResult.ratio>.7&&physicalResult.ratio<.85,
    'Board physical height should be proportionate to Arduino, not a tiny conceptual accessory');
  assert.equal(physicalResult.physical.holePitchMm,2.54);
  assert.deepEqual(physicalResult.valid,[]);
  assert(physicalResult.exported.includes('breadboard-254'),'Editable export must use physical registry ID');
  await physicalPhone.screenshot({path:join(output,'physical-254mm-pitch-375px.png'),fullPage:true});
  const physicalDesktop=await physicalContext.newPage();
  await physicalDesktop.setViewport({width:1366,height:900});
  await physicalDesktop.goto(base,{waitUntil:'networkidle0'});
  await physicalDesktop.waitForFunction(()=>Boolean(window.CircuitAtlas));
  await physicalDesktop.evaluate(data=>window.CircuitAtlas.loadDocument(data),physicalDraft);
  await physicalDesktop.screenshot({path:join(output,'physical-254mm-pitch-desktop.png'),fullPage:true});
  await physicalDesktop.close();
  // An old saved sketch must remain untouched until the reader explicitly
  // requests a different physical model. Upgrade must preserve every wire ID.
  const oldDraft=JSON.parse(JSON.stringify(physicalDraft));
  oldDraft.components[1].type='breadboard';
  await physicalPhone.evaluate(data=>window.CircuitAtlas.loadDocument(data),oldDraft);
  assert.equal(await physicalPhone.evaluate(()=>window.CircuitAtlas.getDocument().components[1].type),
    'breadboard','An old project must not silently change its physical contract');
  const scaledUpgrade=await physicalPhone.evaluate(()=>window.CircuitAtlas.upgradeBreadboardScale('proto'));
  assert.equal(scaledUpgrade.type,'breadboard-254');
  const changed=await physicalPhone.evaluate(()=>({
    doc:window.CircuitAtlas.getDocument(),
    issue:window.CircuitAtlas.validate(window.CircuitAtlas.getDocument()),
    roundtrip:window.CircuitAtlas.recoverSVG(window.CircuitAtlas.exportSVG())
  }));
  assert.deepEqual(changed.issue,[]);
  assert.deepEqual(changed.doc.connections,oldDraft.connections,'No wire endpoints may be retargeted');
  assert.deepEqual(changed.doc,changed.roundtrip,'Portable SVG round-trip must retain physical-scale contract');
  await physicalPhone.screenshot({path:join(output,'physical-legacy-upgrade-375px.png'),fullPage:true});
  await physicalPhone.close();
  await physicalContext.close();

  await page.screenshot({path:join(output,'desktop-first-visit-official-uno.png'),fullPage:true});
  // The workshop walkthrough must inspect the EXACT registered wire pairs
  // without rewriting a connection or implying a physical breadboard socket.
  const reviewDocument=await page.evaluate(()=>window.CircuitAtlas.getDocument());
  const reviewSvg=await page.evaluate(()=>window.CircuitAtlas.exportSVG());
  assert.equal(await page.$eval('#wire-review-progress',el=>el.textContent),
    '0 of 5 reviewed','The new starter starts with unreviewed electrical wires');
  assert.equal(await page.evaluate(()=>document.querySelectorAll('.connection-review-end').length),2);
  const reviewFirst=await page.evaluate(()=>[...document.querySelectorAll('.connection-review-end')]
    .map(el=>({label:el.getAttribute('aria-label'),end:el.dataset.reviewEnd})));
  assert.deepEqual(reviewFirst.map(end=>end.end),['0','1']);
  assert(reviewFirst.some(end=>/connector64|connector57|D3/i.test(end.label)),
    'Workshop step 1 must expose a literal registered Uno contact');
  // The selected literal wire must be visible on the real circuit. Its
  // highlighted route is an inspection-only overlay excluded from SVG export.
  const firstTrace=await page.evaluate(()=>{
    const trace=document.querySelector('#selection [data-ui="review-wire-trace"]');
    const route=window.CircuitAtlas.inspectRoutes()[0].path;
    return {index:trace?.dataset.wireReviewIndex,
      path:trace?.querySelector('path')?.getAttribute('d'),
      ends:[...(trace?.querySelectorAll('[data-review-end]')||[])].map(el=>({
        x:Number(el.getAttribute('cx')),y:Number(el.getAttribute('cy'))
      })),route};
  });
  assert.equal(firstTrace.index,'0','Review starts with the first *actual* wire highlighted');
  assert.equal(firstTrace.path,firstTrace.route,'Never approximate the traced electrical route');
  assert.equal(firstTrace.ends.length,2,'Both registered terminal centers must be outlined');
  assert(firstTrace.ends.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)));
  assert(!reviewSvg.includes('review-wire-trace'),'A canvas highlight may never pollute portable SVG');
  await page.click('#wire-review-mark');
  assert.equal(await page.$eval('#selection [data-ui="review-wire-trace"]',
    el=>el.dataset.wireReviewIndex),'1','Review advance must update the actual traced wire');
  assert.equal(await page.$eval('#wire-review-progress',el=>el.textContent),'1 of 5 reviewed');
  assert.equal(await page.$eval('#wire-review-position',el=>el.textContent),'Wire 2 / 5',
    'Marking a step should advance to an unchecked connection');
  await page.click('#wire-review-prev');
  assert.equal(await page.$eval('#selection [data-ui="review-wire-trace"]',
    el=>el.dataset.wireReviewIndex),'0','Previous must restore the first real wire trace');
  assert.equal(await page.$eval('#wire-review-mark',el=>el.getAttribute('aria-pressed')),'true');
  await page.click('#wire-review-mark');
  assert.equal(await page.$eval('#wire-review-progress',el=>el.textContent),'0 of 5 reviewed',
    'Readers must be able to revoke an accidental review mark');
  await page.click('#wire-review-mark');
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),reviewDocument,
    'Inspection progress must never alter saved component positions or wires');
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.exportSVG()),reviewSvg,
    'Inspection progress must never enter the exported source vector');
  const revisit=await browser.newPage();
  await revisit.goto(base,{waitUntil:'networkidle0'});
  await revisit.waitForFunction(()=>Boolean(window.CircuitAtlas));
  assert.equal(await revisit.$eval('#wire-review-progress',el=>el.textContent),
    '1 of 5 reviewed','Reviewed electrical wires should persist across reopened tabs');
  await revisit.close();
  await page.screenshot({path:join(output,'desktop-wire-review.png'),fullPage:true});

  // Inspect the exported PRINT artifact on the *actual first-visit Uno*.
  // This checks real connector identities and the printable SVG itself, not
  // merely the helper that manufactured index strings.
  const starterPlate=await page.evaluate(()=>{
    const xml=new DOMParser().parseFromString(
      window.CircuitAtlas.exportPlateSVG(),'image/svg+xml');
    const printed=[...xml.querySelectorAll('#circuit-atlas-plate text')]
      .map(node=>node.textContent).join(' ');
    return {source:new XMLSerializer().serializeToString(xml),
      printed,document:window.CircuitAtlas.getDocument(),
      errors:xml.querySelectorAll('parsererror').length};
  });
  assert.equal(starterPlate.errors,0,'Starter print plate must parse as SVG XML');
  assert.match(starterPlate.printed,/CONNECTION INDEX/);
  assert.match(starterPlate.printed,/D3 PWM \[connector64\]/,
    'Printed real Uno signal and registered pin ID must agree');
  assert.match(starterPlate.printed,/GND \[connector57\]/);
  assert.match(starterPlate.printed,/not a physical jumper-placement plan/);
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),
    starterPlate.document,'Printing cannot mutate the registered diagram');
  writeFileSync(join(output,'starter-connection-index.svg'),starterPlate.source);
  const printPage=await browser.newPage();
  await printPage.setViewport({width:1100,height:900,deviceScaleFactor:1});
  await printPage.setContent('<style>body{margin:0;background:#e8eeec}svg{display:block;width:100%;height:auto}</style>'+starterPlate.source);
  const printedBounds=await printPage.evaluate(()=>{
    const svg=document.querySelector('svg');
    const view=svg.viewBox.baseVal;
    const labels=[...svg.querySelectorAll('#circuit-atlas-plate text')];
    const bottom=Math.max(...labels.map(node=>node.getBBox().y+node.getBBox().height));
    return {bottom,pageBottom:view.y+view.height,width:document.documentElement.scrollWidth};
  });
  assert(printedBounds.bottom<printedBounds.pageBottom,
    'Last vector line and credit must remain inside the print page');
  assert(printedBounds.width<=1100,
    'Connection index must not add horizontal print overflow');
  await printPage.screenshot({path:join(output,'starter-connection-index-print.png'),fullPage:true});
  await printPage.close();

  await page.setViewport({width:375,height:667});
  // The status moves between DOM parents on the same orientation change.
  // Let that grid layout settle before sending a real pointer click; otherwise
  // Puppeteer can target the pre-resize button coordinates and miss Fit.
  await page.waitForFunction(()=>document.querySelector('#status')?.parentElement
    ===document.querySelector('.panel-right'));
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  // Resizing deliberately preserves user magnification. Test Fit behavior
  // directly while the desktop->phone compositor transition settles. Real
  // pointer/touch interactions are separately exercised in a stable viewport
  // later; Puppeteer's first pointer click here can land on the old layout.
  await page.$eval('#zoom-fit',button=>button.click());
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const firstPhoneGeometry=await page.evaluate(()=>{
    const drawing=document.querySelector('#drawing').getBoundingClientRect();
    const viewport=document.querySelector('#viewport').getBoundingClientRect();
    return {drawing:drawing.toJSON(),viewport:viewport.toJSON(),
      statusParent:document.querySelector('#status').parentElement.className,
      zoom:document.querySelector('#zoom-label').textContent,
      documentWidth:document.documentElement.scrollWidth};
  });
  console.log('First phone fit after desktop resize:',JSON.stringify(firstPhoneGeometry));
  await page.screenshot({path:join(output,'mobile-first-visit-resize-fit-debug.png'),fullPage:true});
  await page.waitForFunction(()=>{
    const drawing=document.querySelector('#drawing').getBoundingClientRect();
    return drawing.width>0&&drawing.left>=-1&&drawing.right<=376;
  },{timeout:5000});
  const freshPhone=await page.evaluate(()=>{
    const frame=document.querySelector('#viewport').getBoundingClientRect();
    const drawing=document.querySelector('#drawing').getBoundingClientRect();
    return {frame:frame.toJSON(),drawing:drawing.toJSON(),
      width:document.documentElement.scrollWidth};
  });
  assert(freshPhone.width<=375,'First-visit app must not cause horizontal phone scrolling');
  assert(freshPhone.drawing.width>0&&freshPhone.drawing.left>=-1&&freshPhone.drawing.right<=376,
    'Actual official Uno starter must fit the mobile canvas');
  await page.screenshot({path:join(output,'mobile-first-visit-official-uno.png'),fullPage:true});

  // Wire editing at 375px cannot require hitting 5 mm header holes at Fit.
  // The exact-contact form uses actual manufacturer registry identities and
  // always leaves Connect visible in the phone Inspector, not under the canvas.
  const wirePhone=await browser.newPage();
  await wirePhone.setViewport({width:375,height:667});
  await wirePhone.goto(base,{waitUntil:'networkidle0'});
  await wirePhone.waitForFunction(()=>window.CircuitAtlas&&
    document.querySelector('main.canvas-focused'));
  const wireFirst=await wirePhone.evaluate(()=>JSON.stringify(window.CircuitAtlas.getDocument()));
  await wirePhone.$eval('#wire',button=>button.click());
  await wirePhone.waitForFunction(()=>document.querySelector('#wire-form')&&
    !document.querySelector('main').classList.contains('canvas-focused'));
  const wireLanding=await wirePhone.evaluate(()=>{
    const main=document.querySelector('main');
    const panel=document.querySelector('.panel-right').getBoundingClientRect();
    const action=document.querySelector('#wire-form-submit').getBoundingClientRect();
    return {panel:panel.toJSON(),action:action.toJSON(),
      split:main.style.getPropertyValue('--canvas-flex'),
      rows:getComputedStyle(main).gridTemplateRows,
      mainHeight:main.getBoundingClientRect().height,
      disabled:document.querySelector('#wire-form-submit').disabled,
      inspector:document.querySelector('.panel-right').dataset.mobileTab,
      width:document.documentElement.scrollWidth,
      canvasVisible:document.querySelector('#drawing').getBoundingClientRect().height>0};
  });
  console.log('Mobile wire Inspector split:',JSON.stringify(wireLanding));
  assert(wireLanding.disabled&&wireLanding.inspector==='inspector'&&wireLanding.canvasVisible,
    'Wire must reveal its functional Inspector from the official Uno full-canvas first visit');
  assert(wireLanding.width<=375&&wireLanding.action.width>=150&&
    wireLanding.action.top>=wireLanding.panel.top&&
    wireLanding.action.bottom<=wireLanding.panel.bottom,
    'The disabled Connect action must be visible and unclipped at 375px');
  assert.equal(await wirePhone.evaluate(()=>JSON.stringify(window.CircuitAtlas.getDocument())),
    wireFirst,'Opening Wire cannot edit or replace the official starter');
  await wirePhone.screenshot({path:join(output,'mobile-375-wire-choose-physical-contacts.png'),fullPage:true});
  // Use a bare authentic Uno and resistor to isolate exact endpoint assertions.
  await wirePhone.evaluate(()=>window.CircuitAtlas.loadDocument({
    version:1,
    components:[{id:'board',type:'uno-r3-populated',x:30,y:35},
      {id:'r1',type:'resistor',x:1500,y:220}],
    connections:[]
  }));
  await wirePhone.$eval('#wire',button=>button.click());
  await wirePhone.waitForSelector('#wire-form');
  const officialD3=await wirePhone.evaluate(()=>{
    const pins=window.CircuitAtlas.getRegistry().components['uno-r3-populated'].pins;
    return pins.find(pin=>pin.id==='connector64');
  });
  assert(officialD3&&/D3/i.test(officialD3.signal||''),
    'The form must resolve the real documented D3 header, not a conceptual D3 icon');
  await wirePhone.$eval('#wire-from-search',input=>{
    input.value='D3';input.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert(await wirePhone.$eval('#wire-from-pin',picker=>
    [...picker.options].some(option=>option.value==='connector64')),
    'Filtering D3 must reveal its original manufacturer connector ID');
  await wirePhone.select('#wire-from-pin','connector64');
  await wirePhone.select('#wire-to-component','r1');
  await wirePhone.select('#wire-to-pin','1');
  const readyWire=await wirePhone.evaluate(()=>{
    const action=document.querySelector('#wire-form-submit').getBoundingClientRect();
    const panel=document.querySelector('.panel-right').getBoundingClientRect();
    const fields=['wire-from-component','wire-from-search','wire-from-pin',
      'wire-to-component','wire-to-search','wire-to-pin'].map(id=>{
      const e=document.getElementById(id),r=e.getBoundingClientRect();
      return {id,height:r.height,width:r.width,right:r.right};
    });
    return {disabled:document.querySelector('#wire-form-submit').disabled,
      panel:panel.toJSON(),action:action.toJSON(),
      fields,preview:[...document.querySelectorAll('[data-ui="wire-form-preview"]')]
        .map(el=>el.getAttribute('data-physical-contact')),
      width:document.documentElement.scrollWidth};
  });
  assert(!readyWire.disabled&&readyWire.preview.includes('board:connector64')&&
    readyWire.preview.includes('r1:1'),
    'Selected physical source and destination must be highlighted in the real SVG');
  assert(readyWire.width<=375&&readyWire.fields.every(f=>f.height>=44&&f.right<=375),
    'Every exact-pin selector must remain full-sized without horizontal overflow');
  await wirePhone.screenshot({path:join(output,'mobile-375-wire-d3-to-resistor-ready.png'),fullPage:true});
  await wirePhone.$eval('#wire-form-submit',button=>button.click());
  const wired=await wirePhone.evaluate(()=>window.CircuitAtlas.getDocument());
  assert.equal(wired.connections.length,1);
  assert.deepEqual(wired.connections[0].from,{component:'board',pin:'connector64'});
  assert.deepEqual(wired.connections[0].to,{component:'r1',pin:'1'});
  assert.equal(wired.components[0].type,'uno-r3-populated');
  assert.equal(await wirePhone.$eval('#wire-form-submit',button=>button.disabled),true,
    'After connecting, require deliberately choosing both contacts again');
  assert((await wirePhone.evaluate(()=>window.CircuitAtlas.exportSVG())).includes('connector64'),
    'The exported SVG must preserve the physical connector identity');
  // A duplicate is rejected locally without overwriting a saved connection.
  await wirePhone.select('#wire-from-pin','connector64');
  await wirePhone.select('#wire-to-pin','1');
  await wirePhone.$eval('#wire-form-submit',button=>button.click());
  assert.match(await wirePhone.$eval('#wire-form-feedback',el=>el.textContent),/duplicate/i);
  assert.equal((await wirePhone.evaluate(()=>window.CircuitAtlas.getDocument())).connections.length,1);
  await wirePhone.$eval('#wire',button=>button.click());
  await wirePhone.$eval('#undo',button=>button.click());
  assert.equal((await wirePhone.evaluate(()=>window.CircuitAtlas.getDocument())).connections.length,0,
    'Undo must restore the unwired drawing');
  // Agent and human edits must use the same structural model. A script can
  // modify an already loaded project without Compose or brittle mouse taps.
  const agentWire=await wirePhone.evaluate(()=>window.CircuitAtlas.connectPins(
    {component:'board',pin:'connector64'},{component:'r1',pin:'1'}));
  assert.deepEqual(agentWire,{ok:true});
  assert.deepEqual((await wirePhone.evaluate(()=>window.CircuitAtlas.getDocument())).connections[0].from,
    {component:'board',pin:'connector64'});
  const invalidAgent=await wirePhone.evaluate(()=>window.CircuitAtlas.connectPins(
    {component:'board',pin:'not-a-registered-pin'},{component:'r1',pin:'1'}));
  assert.match(invalidAgent.error,/pin|contact|connector|invalid/i);
  assert.equal((await wirePhone.evaluate(()=>window.CircuitAtlas.getDocument())).connections.length,1,
    'Agent structural rejection cannot corrupt a valid saved wire');
  await wirePhone.$eval('#undo',button=>button.click());
  assert.equal((await wirePhone.evaluate(()=>window.CircuitAtlas.getDocument())).connections.length,0);
  assert.equal((await wirePhone.evaluate(()=>window.CircuitAtlas.getDocument())).components[0].type,
    'uno-r3-populated');
  await wirePhone.setViewport({width:1440,height:900});
  await wirePhone.$eval('#wire',button=>button.click());
  await wirePhone.waitForSelector('#wire-form');
  await wirePhone.screenshot({path:join(output,'desktop-exact-physical-pin-wiring.png'),fullPage:true});
  assert.equal(await wirePhone.$eval('#wire-form-submit',button=>button.disabled),true);
  // Browser pages intentionally share localStorage. Restore the empty first-visit
  // state before unrelated tests open fresh contexts, rather than contaminating
  // their default starter with this test's two-part editing fixture.
  await wirePhone.evaluate(()=>localStorage.removeItem('circuit-atlas'));
  await wirePhone.close();


  // The 24% whole-Uno mobile view hides real connected hardware. A separate
  // visual crop must reproduce the *same* registered original paths and
  // connections in the Inspector, while Fit still shows the USB and outline.
  const vectorDetail=await page.evaluate(()=>{
    const frame=document.querySelector('.circuit-detail-preview');
    const detail=frame?.querySelector('svg');
    const inspector=document.querySelector('.panel-right');
    if(!detail)return null;
    const v=detail.viewBox.baseVal;
    return {width:v.width,height:v.height,drawings:document.querySelectorAll('#drawing').length,
      duplicatedIds:detail.querySelectorAll('[id]').length,
      officialPaths:detail.querySelectorAll('[data-preview-board] path').length,
      wirePaths:detail.querySelectorAll('[data-preview-wire]').length,
      mobileVisible:getComputedStyle(frame).display!=='none'&&
        getComputedStyle(inspector).display!=='none',
      pageWidth:document.documentElement.scrollWidth};
  });
  assert(vectorDetail&&vectorDetail.mobileVisible,
    'Phone Inspector must contain a visible faithful close-up of connected hardware');
  assert(vectorDetail.width<850&&vectorDetail.height<650,
    'Detail must frame connected parts rather than shrink the full Uno again');
  assert(vectorDetail.officialPaths>100&&vectorDetail.wirePaths===firstVisit.connections.length,
    'The crop must contain the very same manufacturer paths and actual diagram wires');
  assert.equal(vectorDetail.drawings,1,'Magnification must not create another editable canvas');
  assert.equal(vectorDetail.duplicatedIds,0,'The passive vector crop cannot duplicate live SVG IDs');
  assert.equal(vectorDetail.pageWidth,375,'Hardware close-up cannot widen the iPhone page');
  await page.$eval('.panel-right',el=>{el.scrollTop=0;});
  await page.screenshot({path:join(output,'mobile-verified-connected-hardware-preview.png'),fullPage:true});
  const reviewPhone=await page.evaluate(()=>{
    const card=document.querySelector('#connection-review');
    const panel=document.querySelector('.panel-right');
    const buttons=[...card.querySelectorAll('button')].map(button=>{
      const rect=button.getBoundingClientRect();
      return {width:rect.width,height:rect.height,text:button.textContent};
    });
    return {card:card.getBoundingClientRect().toJSON(),
      panel:panel.getBoundingClientRect().toJSON(),buttons,
      scrollWidth:document.documentElement.scrollWidth};
  });
  console.log('Workshop phone geometry:',JSON.stringify(reviewPhone));
  assert.equal(reviewPhone.scrollWidth,375,'Review UI cannot make the phone page scroll horizontally');
  assert(reviewPhone.buttons.every(button=>button.height>=44),
    'Every walkthrough action needs at least 44px of touch height at 375px');
  assert(reviewPhone.card.width<=reviewPhone.panel.width,
    'The connection review must fit inside the narrow phone Inspector');
  // The walkthrough must fit *below* the sticky Inspector tabs, not just
  // somewhere within a scrollable pane where its navigation is obscured.
  await page.evaluate(()=>{
    const panel=document.querySelector('.panel-right');
    const card=document.querySelector('#connection-review');
    const tabs=document.querySelector('.mobile-panel-tabs');
    panel.scrollTop+=card.getBoundingClientRect().top-
      tabs.getBoundingClientRect().bottom-4;
  });
  await page.evaluate(()=>new Promise(resolve=>
    requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const visibleReview=await page.evaluate(()=>{
    const card=document.querySelector('#connection-review').getBoundingClientRect();
    const tabs=document.querySelector('.mobile-panel-tabs').getBoundingClientRect();
    const panel=document.querySelector('.panel-right').getBoundingClientRect();
    return {top:card.top,bottom:card.bottom,tabsBottom:tabs.bottom,panelBottom:panel.bottom};
  });
  console.log('Visible workshop card:',JSON.stringify(visibleReview));
  assert(visibleReview.top>=visibleReview.tabsBottom-1 &&
    visibleReview.bottom<=visibleReview.panelBottom+2,
    'Entire review, including Previous/Next and Mark reviewed, must fit below sticky phone tabs');
  await page.screenshot({path:join(output,'mobile-wire-review-375.png'),fullPage:true});
  await page.$eval('.panel-right',el=>{el.scrollTop=0;});

  // Test the actual first-visit phone workflow, not just a desktop page
  // resized to 375px. The starter opens with a complete USB-left board;
  // tapping Pins must reveal the WHOLE authentic connected-hardware preview
  // above the Inspector fold without forcing any scroll or losing pin wiring.
  const previewPhone=await browser.newPage();
  await previewPhone.setViewport({width:375,height:667,isMobile:true,hasTouch:true});
  await previewPhone.goto(base,{waitUntil:'networkidle0'});
  await previewPhone.waitForFunction(()=>Boolean(window.CircuitAtlas)&&
    document.querySelector('main').classList.contains('canvas-focused'));
  const prePeekDocument=await previewPhone.evaluate(()=>JSON.stringify(window.CircuitAtlas.getDocument()));
  await previewPhone.$eval('#zoom-focus',button=>button.click());
  await previewPhone.waitForFunction(()=>!document.querySelector('main').classList.contains('canvas-focused')
    && Number(document.querySelector('#mobile-resize').getAttribute('aria-valuenow'))<=52);
  // Capture the actual 375px view before asserting, including on failure.
  await previewPhone.screenshot({path:join(output,'mobile-375-registered-wire-trace.png')});
  const phoneWireTrace=await previewPhone.evaluate(()=>{
    const group=document.querySelector('#selection [data-ui="review-wire-trace"]');
    return {count:group?.querySelectorAll('[data-review-end]').length??0,
      index:group?.getAttribute('data-wire-review-index')??null,
      focused:document.querySelector('main').classList.contains('canvas-focused'),
      position:group?.getBoundingClientRect().toJSON()??null};
  });
  console.log('Phone registered wire trace:',JSON.stringify(phoneWireTrace));
  const phoneDetailWire=await previewPhone.evaluate(()=>{
    const group=document.querySelector('.circuit-detail-preview [data-preview-review-wire]');
    const index=Number(group?.getAttribute('data-preview-review-wire'));
    return {index,exists:!!group,
      path:group?.querySelector('path')?.getAttribute('d'),
      registeredEnds:group?.querySelectorAll('[data-preview-review-end]').length||0,
      pathAtIndex:window.CircuitAtlas.inspectRoutes()[index]?.path};
  });
  assert(phoneDetailWire.exists,'Readable mobile vector crop must visibly indicate the reviewed wire');
  assert.equal(phoneDetailWire.index,Number(phoneWireTrace.index),
    'The close-up must track the same review cursor as the entire physical circuit');
  assert.equal(phoneDetailWire.path,phoneDetailWire.pathAtIndex,
    'The phone crop must highlight the original routed wire, not an invented connection');
  assert.equal(phoneDetailWire.registeredEnds,2,'Both original terminals must be outlined in the readable crop');
  assert.equal(phoneWireTrace.count,2,
    'Pins must show two real, source-registered ends on the fitted mobile Uno');
  const phoneReviewPosition=await previewPhone.$eval('#wire-review-position',el=>el.textContent);
  assert.equal(Number(phoneWireTrace.index)+1,Number(phoneReviewPosition.split(' / ')[0].replace('Wire ','')),
    'Trace must follow the persisted review cursor even across independent browser tabs');
  await previewPhone.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const peekGeometry=await previewPhone.evaluate(()=>{
    const panel=document.querySelector('.panel-right');
    const frame=document.querySelector('.circuit-detail-preview');
    const button=document.querySelector('.circuit-detail-top button');
    const b=button.getBoundingClientRect(),f=frame.getBoundingClientRect(),p=panel.getBoundingClientRect();
    return {panelBottom:p.bottom,previewTop:f.top,previewBottom:f.bottom,buttonBottom:b.bottom,
      scrollTop:panel.scrollTop,split:Number(document.querySelector('#mobile-resize').getAttribute('aria-valuenow')),
      width:document.documentElement.scrollWidth,screenBottom:innerHeight,
      stored:localStorage.getItem('circuit-atlas-mobile-canvas-share'),
      canvas:document.querySelector('#viewport').getBoundingClientRect().toJSON(),
      board:document.querySelector('[data-part-id="board"]')?.getBoundingClientRect().toJSON(),
      doc:JSON.stringify(window.CircuitAtlas.getDocument())};
  });
  console.log('First-visit 375px Inspector full preview:',JSON.stringify(peekGeometry));
  assert(peekGeometry.previewBottom<=Math.min(peekGeometry.panelBottom,peekGeometry.screenBottom)-3,
    'Pins should expose the entire source-vector preview without scrolling below the iPhone fold');
  assert(peekGeometry.board.width>185&&peekGeometry.board.top>=peekGeometry.canvas.top-1&&
    peekGeometry.board.bottom<=peekGeometry.canvas.bottom+1,
    'The resized canvas must still show the complete source-backed board silhouette and USB');
  assert(peekGeometry.buttonBottom<=peekGeometry.panelBottom-3,
    'Inspect larger must be immediately tappable on a phone');
  assert.equal(peekGeometry.scrollTop,0,'The larger preview must fit without scrolling the Inspector');
  assert.equal(peekGeometry.width,375,'Showing the real crop must not create page overflow');
  assert.equal(peekGeometry.doc,prePeekDocument,'Inspector split must not move physical pins or edit wiring');
  assert.equal(peekGeometry.stored,null,'Automatic reading layout must not overwrite a deliberate saved split');
  // Capture exactly what a person can see. Full-page screenshot modes may
  // temporarily resize Chromium's viewport and mask phone split regressions.
  await previewPhone.screenshot({path:join(output,'mobile-connected-hardware-preview-above-fold.png')});
  const peekAfterScreenshot=await previewPhone.evaluate(()=>({
    split:Number(document.querySelector('#mobile-resize').getAttribute('aria-valuenow')),
    previewBottom:document.querySelector('.circuit-detail-preview').getBoundingClientRect().bottom,
    screenBottom:innerHeight
  }));
  assert(peekAfterScreenshot.split<=52&&peekAfterScreenshot.previewBottom<=peekAfterScreenshot.screenBottom-3,
    'Taking a browser screenshot must not silently collapse the visible phone preview');
  // A user-adjusted split wins over this first-visit convenience. In
  // particular, do not trap them in a large Inspector whenever Pins reopens.
  await previewPhone.evaluate(()=>localStorage.setItem('circuit-atlas-mobile-canvas-share','58'));
  await previewPhone.reload({waitUntil:'networkidle0'});
  await previewPhone.waitForFunction(()=>document.querySelector('main').classList.contains('canvas-focused'));
  await previewPhone.$eval('#zoom-focus',button=>button.click());
  await previewPhone.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await previewPhone.$eval('#mobile-resize',node=>Number(node.getAttribute('aria-valuenow'))),58,
    'Respect the saved mobile Inspector size');
  await previewPhone.screenshot({path:join(output,'mobile-user-sized-inspector-respected.png')});
  await previewPhone.close();
  const beforeInspect=await page.evaluate(()=>({
    doc:JSON.stringify(window.CircuitAtlas.getDocument()),
    svg:window.CircuitAtlas.exportSVG()
  }));
  await page.$eval('.circuit-detail-top button',button=>button.click());
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const afterInspect=await page.evaluate(()=>({
    doc:JSON.stringify(window.CircuitAtlas.getDocument()),
    svg:window.CircuitAtlas.exportSVG(),
    zoom:parseInt(document.querySelector('#zoom-label').textContent,10),
    width:document.documentElement.scrollWidth
  }));
  assert.equal(afterInspect.doc,beforeInspect.doc,
    'Inspecting the vector close-up must not mutate pin mapping or wiring');
  assert.equal(afterInspect.svg,beforeInspect.svg,
    'The preview must never leak new geometry into portable SVG exports');
  assert(afterInspect.zoom>firstPhoneGeometry.zoom?.replace?.('%','')*1||afterInspect.zoom>40,
    'Inspect larger must open an actually magnified vector');
  assert.equal(afterInspect.width,375);
  await page.screenshot({path:join(output,'mobile-connected-hardware-inspect-larger.png'),fullPage:true});
  await page.$eval('#zoom-fit',button=>button.click());

  // Regression from hostile code review: removing the old pinch helper also
  // broke the separate on-screen +/- controls. Exercise those REAL buttons
  // with the manufacturer artwork and its registered contacts still present.
  const beforeZoomButtons=await page.evaluate(()=>({
    zoom:parseInt(document.querySelector('#zoom-label').textContent,10),
    doc:JSON.stringify(window.CircuitAtlas.getDocument()),
    svg:window.CircuitAtlas.exportSVG()
  }));
  await page.click('#zoom-in');
  const largerZoom=await page.$eval('#zoom-label',el=>parseInt(el.textContent,10));
  assert(largerZoom>beforeZoomButtons.zoom,
    'Plus button must enlarge the authentic Uno, not call a deleted helper');
  await page.click('#zoom-out');
  const afterZoomButtons=await page.evaluate(()=>({
    zoom:parseInt(document.querySelector('#zoom-label').textContent,10),
    doc:JSON.stringify(window.CircuitAtlas.getDocument()),
    svg:window.CircuitAtlas.exportSVG()
  }));
  assert(Math.abs(afterZoomButtons.zoom-beforeZoomButtons.zoom)<=1);
  assert.equal(afterZoomButtons.doc,beforeZoomButtons.doc);
  assert.equal(afterZoomButtons.svg,beforeZoomButtons.svg);
  // The first anchored-pan implementation inadvertently lowered the normal
  // minimum magnification from 20% to 1% for +/- and gestures. A 1% Uno is
  // essentially invisible; only deliberate whole-circuit Fit may go that low.
  for(let i=0;i<20;i++)await page.$eval('#zoom-out',button=>button.click());
  assert.equal(await page.$eval('#zoom-label',el=>el.textContent),'20%',
    'Repeated minus taps must retain the established 20% inspection floor');
  assert.equal(JSON.stringify(await page.evaluate(()=>
    window.CircuitAtlas.getDocument())),beforeZoomButtons.doc,
    'Extreme zoom changes must leave the genuine Uno and all pins intact');
  await page.$eval('#zoom-fit',button=>button.click());
  await page.evaluate(()=>new Promise(resolve=>
    requestAnimationFrame(()=>requestAnimationFrame(resolve))));

  // Inspection-only touch navigation must follow the same real Uno connector
  // geometry as mouse/toolbar navigation; a blank-grid gesture screenshot
  // cannot establish how mobile navigation behaves over actual hardware.
  const boardGesturePhone=await browser.newPage();
  await boardGesturePhone.setViewport({width:375,height:667});
  await boardGesturePhone.goto(base,{waitUntil:'networkidle0'});
  await boardGesturePhone.waitForFunction(()=>window.CircuitAtlas&&
    document.querySelector('[data-part-id="board"] path'));
  for(let i=0;i<6;i++)await boardGesturePhone.$eval('#zoom-in',b=>b.click());
  const boardGestureStart=await boardGesturePhone.evaluate(()=>{
    const viewport=document.querySelector('#viewport');
    const frame=viewport.getBoundingClientRect();
    const drawing=document.querySelector('#drawing');
    const rect=drawing.getBoundingClientRect(),box=drawing.viewBox.baseVal;
    const x=(Math.max(rect.left,frame.left)+Math.min(rect.right,frame.right))/2;
    const y=(Math.max(rect.top,frame.top)+Math.min(rect.bottom,frame.bottom))/2;
    return {x,y,
      world:{x:box.x+(x-rect.left)*box.width/rect.width,
        y:box.y+(y-rect.top)*box.height/rect.height},
      left:viewport.scrollLeft,
      zoom:parseInt(document.querySelector('#zoom-label').textContent,10),
      svg:window.CircuitAtlas.exportSVG(),
      doc:JSON.stringify(window.CircuitAtlas.getDocument()),
      officialPaths:document.querySelectorAll('[data-part-id="board"] path').length};
  });
  assert(boardGestureStart.officialPaths>100&&boardGestureStart.zoom>50,
    'Gestures must use the actual enlarged populated Uno, not a blank canvas');
  const boardTouch=await boardGesturePhone.createCDPSession();
  await boardTouch.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await boardTouch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[
    {x:boardGestureStart.x-25,y:boardGestureStart.y,id:41},
    {x:boardGestureStart.x+25,y:boardGestureStart.y,id:42}
  ]});
  await boardTouch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[
    {x:boardGestureStart.x-59,y:boardGestureStart.y+10,id:41},
    {x:boardGestureStart.x-9,y:boardGestureStart.y+10,id:42}
  ]});
  await boardTouch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await boardGesturePhone.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
  const boardGestureEnd=await boardGesturePhone.evaluate(({x,y})=>{
    const drawing=document.querySelector('#drawing'),rect=drawing.getBoundingClientRect();
    const box=drawing.viewBox.baseVal;
    return {world:{x:box.x+(x-rect.left)*box.width/rect.width,
        y:box.y+(y-rect.top)*box.height/rect.height},
      left:document.querySelector('#viewport').scrollLeft,
      zoom:parseInt(document.querySelector('#zoom-label').textContent,10),
      svg:window.CircuitAtlas.exportSVG(),
      doc:JSON.stringify(window.CircuitAtlas.getDocument()),
      width:document.documentElement.scrollWidth};
  },{x:boardGestureStart.x-34,y:boardGestureStart.y+10});
  assert(boardGestureEnd.left>boardGestureStart.left+20,
    'Real Uno should move under a parallel two-finger drag');
  assert(Math.abs(boardGestureEnd.world.x-boardGestureStart.world.x)<5&&
    Math.abs(boardGestureEnd.world.y-boardGestureStart.world.y)<5,
    'Original registered Uno vector must remain under both fingers, not drift');
  assert(Math.abs(boardGestureEnd.zoom-boardGestureStart.zoom)<=1);
  assert.equal(boardGestureEnd.doc,boardGestureStart.doc);
  assert.equal(boardGestureEnd.svg,boardGestureStart.svg);
  assert.equal(boardGestureEnd.width,375,'Pinching the original board cannot widen the page');
  await boardGesturePhone.screenshot({path:join(output,'mobile-two-finger-real-uno.png'),fullPage:true});
  await boardTouch.send('Emulation.setTouchEmulationEnabled',{enabled:false});
  await boardGesturePhone.close();

  // An important first impression: selecting the official board itself must
  // reveal its whole physical silhouette, USB and real shield headers. The old
  // generic 160% locator showed only the middle of the PCB, despite using
  // excellent manufacturer art. This is distinct from magnifying one socket.
  const boardOverviewPhone=await browser.newPage();
  await boardOverviewPhone.setViewport({width:375,height:667});
  await boardOverviewPhone.goto(base,{waitUntil:'networkidle0'});
  await boardOverviewPhone.waitForFunction(()=>window.CircuitAtlas&&
    document.querySelector('[data-part-id="board"]')&&
    !document.querySelector('#part-locator-toggle').hidden);
  const boardSourceBefore=await boardOverviewPhone.evaluate(()=>({
    doc:JSON.stringify(window.CircuitAtlas.getDocument()),
    svg:window.CircuitAtlas.exportSVG(),
    zoom:parseInt(document.querySelector('#zoom-label').textContent,10)
  }));
  await boardOverviewPhone.click('#part-locator-toggle');
  await boardOverviewPhone.click('[data-part-ref="board"]');
  await boardOverviewPhone.waitForFunction(()=>
    /Entire original Arduino Uno R3 populated board/.test(document.querySelector('#status').textContent)&&
    document.querySelector('#zoom-fit').textContent==='Fit');
  const boardFramed=await boardOverviewPhone.evaluate(()=>{
    const frame=document.querySelector('#viewport').getBoundingClientRect();
    const board=document.querySelector('[data-part-id="board"]').getBoundingClientRect();
    const part=window.CircuitAtlas.getDocument().components.find(p=>p.id==='board');
    const def=window.CircuitAtlas.getRegistry().components[part.type];
    return {frame:frame.toJSON(),board:board.toJSON(),
      scale:parseInt(document.querySelector('#zoom-label').textContent,10),
      windowWidth:document.documentElement.scrollWidth,
      pathCount:document.querySelectorAll('[data-part-id="board"] path').length,
      render:def.render,rotation:part.rotation??0,size:def.size,
      pinD3:def.pins.find(p=>p.signal?.startsWith('D3'))?.id};
  });
  console.log('Entire official board framing:',JSON.stringify({before:boardSourceBefore.zoom,framed:boardFramed}));
  await boardOverviewPhone.screenshot({path:join(output,'mobile-entire-populated-uno-from-find.png'),fullPage:true});
  assert.equal(boardFramed.render,'arduino-official-vector');
  assert.equal(boardFramed.pinD3,'connector64');
  assert.equal(boardFramed.rotation,0,"USB remains on the source's left edge");
  assert(boardFramed.pathCount>100,'Entire source-backed populated artwork must survive');
  // A first-time phone visit already fits the complete circuit at 31%.
  // Framing only the physical board is roughly 32%, not 20% *larger*.
  // The acceptance criterion is an uncropped, substantial source vector,
  // not an artificial zoom multiplier over an already fitted overview.
  assert(boardFramed.board.width>300&&boardFramed.scale>=25&&boardFramed.scale<65,
    'The source-backed board should occupy most of a 375px phone without a cropped PCB fragment');
  assert(boardFramed.board.left>=boardFramed.frame.left-8&&
    boardFramed.board.right<=boardFramed.frame.right+8&&
    boardFramed.board.top>=boardFramed.frame.top-8&&
    boardFramed.board.bottom<=boardFramed.frame.bottom+8,
    'All edges of official Uno, including its USB side, must be on screen at 375px');
  assert.equal(boardFramed.windowWidth,375,'No horizontal iPhone overflow');

  // The alternative Inspector entry point should make the same whole-board
  // promise plainly, not keep the misleading old "Zoom to this part" label.
  await boardOverviewPhone.click('#zoom-focus');
  await boardOverviewPhone.waitForFunction(()=>
    !document.querySelector('main').classList.contains('canvas-focused')&&
    document.querySelector('#focus-part'));
  assert.equal(await boardOverviewPhone.$eval('#focus-part',b=>b.textContent),'View entire board');
  await boardOverviewPhone.click('#focus-part');
  await boardOverviewPhone.waitForFunction(()=>
    document.querySelector('main').classList.contains('canvas-focused')&&
    /Entire original Arduino Uno R3 populated board/.test(document.querySelector('#status').textContent)&&
    document.querySelector('#zoom-fit').textContent==='Fit'&&
    document.querySelector('#group-reading-context').hidden);
  // The old Inspector path presented a stale "Parts + Uno · 87%" caption
  // over a 32% whole-board view, and incorrectly sent Fit into Read again.
  const inspectorFrame=await boardOverviewPhone.evaluate(()=>{
    const viewport=document.querySelector('#viewport').getBoundingClientRect();
    const board=document.querySelector('[data-part-id="board"]').getBoundingClientRect();
    return {board:board.toJSON(),viewport:viewport.toJSON()};
  });
  assert(inspectorFrame.board.left>=inspectorFrame.viewport.left-8&&
    inspectorFrame.board.right<=inspectorFrame.viewport.right+8&&
    inspectorFrame.board.top>=inspectorFrame.viewport.top-8&&
    inspectorFrame.board.bottom<=inspectorFrame.viewport.bottom+8,
    'Inspector entire-board view must show all USB/outline/headers, with no stale group caption');
  await boardOverviewPhone.screenshot({path:join(output,'mobile-entire-populated-uno-from-inspector.png'),fullPage:true});
  assert.equal(JSON.stringify(await boardOverviewPhone.evaluate(()=>window.CircuitAtlas.getDocument())),
    boardSourceBefore.doc,'Board framing never edits the circuit or physical connector identities');
  assert.equal(await boardOverviewPhone.evaluate(()=>window.CircuitAtlas.exportSVG()),
    boardSourceBefore.svg,'The published SVG is identical before and after board inspection');
  await boardOverviewPhone.click('#zoom-fit');
  await boardOverviewPhone.waitForFunction(()=>
    document.querySelector('#zoom-fit').textContent==='Read'&&
    /Whole circuit at/.test(document.querySelector('#status').textContent)&&
    document.querySelector('#group-reading-context').hidden);
  // The board dominates this example's width, so full Fit can round to
  // the SAME 32% scale as entire-board reading. The actual difference is
  // document-wide framing, truthful labels and an available Read action.
  const fullCircuit=await boardOverviewPhone.evaluate(()=>{
    const viewport=document.querySelector('#viewport').getBoundingClientRect();
    return [...document.querySelectorAll('#parts [data-part-id]')].map(g=>{
      const r=g.getBoundingClientRect();
      return {id:g.dataset.partId,left:r.left,right:r.right,top:r.top,bottom:r.bottom,
        inside:r.left>=viewport.left-9&&r.right<=viewport.right+9&&
          r.top>=viewport.top-9&&r.bottom<=viewport.bottom+9};
    });
  });
  assert(fullCircuit.length>=4&&fullCircuit.every(p=>p.inside),
    'Fit must restore every board and connected discrete component, not merely lower a zoom number');
  await boardOverviewPhone.screenshot({path:join(output,'mobile-entire-board-return-full-circuit-fit.png'),fullPage:true});
  await boardOverviewPhone.close();

  // Returning to Pins from a magnified physical contact must not silently
  // reset the camera to a tiny Fit view. Read a real wired pad, then open the
  // inspector while keeping the source vector legible in the split workspace.
  const preservedPinsPhone=await browser.newPage();
  await preservedPinsPhone.setViewport({width:375,height:667});
  await preservedPinsPhone.goto(base,{waitUntil:'networkidle0'});
  await preservedPinsPhone.waitForFunction(()=>window.CircuitAtlas&&
    document.querySelector('main').classList.contains('canvas-focused')&&
    document.querySelector('#zoom-fit').textContent==='Read');
  const preservedDocument=JSON.stringify(await preservedPinsPhone.evaluate(()=>
    window.CircuitAtlas.getDocument()));
  const preservedSvg=await preservedPinsPhone.evaluate(()=>window.CircuitAtlas.exportSVG());
  await preservedPinsPhone.click('#zoom-fit');
  await preservedPinsPhone.waitForFunction(()=>
    parseInt(document.querySelector('#zoom-label').textContent,10)>=70&&
    !!document.querySelector('[data-ui="focused-contact"]'));
  await preservedPinsPhone.click('#zoom-focus');
  await preservedPinsPhone.waitForFunction(()=>
    !document.querySelector('main').classList.contains('canvas-focused')&&
    parseInt(document.querySelector('#zoom-label').textContent,10)>=70);
  await preservedPinsPhone.evaluate(()=>new Promise(resolve=>
    requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const preservedReading=await preservedPinsPhone.evaluate(()=>{
    const frame=document.querySelector('#viewport').getBoundingClientRect();
    const ring=document.querySelector('[data-ui="focused-contact"]');
    const ringBounds=ring?.getBoundingClientRect();
    return {
      scale:parseInt(document.querySelector('#zoom-label').textContent,10),
      fitLabel:document.querySelector('#zoom-fit').textContent,
      inspectorVisible:document.querySelector('#inspector-paths')?.hidden===false,
      contact:ring?.getAttribute('data-contact'),
      ringBounds:ringBounds?.toJSON(),viewport:frame.toJSON(),
      pageWidth:document.documentElement.scrollWidth
    };
  });
  assert(preservedReading.scale>=70,'Pins must preserve the legible connected-hardware camera');
  assert.equal(preservedReading.contact,'connector64','The source-verified D3 contact remains identified');
  assert.equal(preservedReading.fitLabel,'Fit','A split close-up must retain an explicit Fit escape');
  assert.equal(preservedReading.inspectorVisible,true,'The Inspector must actually open');
  assert(preservedReading.ringBounds.right>preservedReading.viewport.left&&
    preservedReading.ringBounds.left<preservedReading.viewport.right&&
    preservedReading.ringBounds.bottom>preservedReading.viewport.top&&
    preservedReading.ringBounds.top<preservedReading.viewport.bottom,
    'Actual D3 contact should remain in the visible split reading viewport');
  assert(preservedReading.pageWidth<=375,'Preserving reading must not create page-wide overflow');
  assert.equal(JSON.stringify(await preservedPinsPhone.evaluate(()=>
    window.CircuitAtlas.getDocument())),preservedDocument,
    'Switching mobile workspaces cannot change the electrical document');
  assert.equal(await preservedPinsPhone.evaluate(()=>window.CircuitAtlas.exportSVG()),preservedSvg,
    'Reading-workspace camera changes cannot enter exported vectors');
  await preservedPinsPhone.screenshot({
    path:join(output,'mobile-read-preserved-when-opening-pins.png'),fullPage:true
  });
  await preservedPinsPhone.click('#zoom-fit');
  await preservedPinsPhone.waitForFunction(()=>
    parseInt(document.querySelector('#zoom-label').textContent,10)<40);
  await preservedPinsPhone.close();

  // The example button is an explicit request to see an actual *circuit*.
  // Unlike first arrival (whole official board), a mobile example should
  // enter the tested group close-up, not abandon its LED at thumbnail scale.
  const examplePhone=await browser.newPage();
  await examplePhone.setViewport({width:375,height:667});
  await examplePhone.goto(base,{waitUntil:'networkidle0'});
  await examplePhone.waitForFunction(()=>Boolean(window.CircuitAtlas));
  await examplePhone.$eval('#example',button=>button.click());
  await examplePhone.waitForFunction(()=>
    document.querySelector('#zoom-fit').textContent==='Fit'&&
    document.querySelector('#group-reading-context').hidden===false&&
    document.querySelector('#group-reading-context').textContent.includes('Parts + Uno Rev3'),
    {timeout:6000});
  const exampleReading=await examplePhone.evaluate(()=>({
    zoom:parseInt(document.querySelector('#zoom-label').textContent,10),
    note:document.querySelector('#group-reading-context').textContent,
    parts:window.CircuitAtlas.getDocument().components.map(c=>c.type),
    width:document.documentElement.scrollWidth,
    document:JSON.stringify(window.CircuitAtlas.getDocument()),
    svg:window.CircuitAtlas.exportSVG()
  }));
  assert(exampleReading.zoom>=60,'Example must open at real component scale on a 375px phone');
  assert.deepEqual(exampleReading.parts.sort(),['led','resistor','uno-r3-populated']);
  assert.equal(exampleReading.width,375,'Example close-up cannot overflow the page');
  await examplePhone.screenshot({path:join(output,'mobile-example-readable-arrival.png'),fullPage:true});
  await examplePhone.click('#zoom-fit');
  await examplePhone.waitForFunction(()=>
    document.querySelector('#zoom-fit').textContent==='Read'&&
    document.querySelector('#group-reading-context').hidden);
  assert.equal(JSON.stringify(await examplePhone.evaluate(()=>window.CircuitAtlas.getDocument())),
    exampleReading.document,'Viewing an example cannot change its document');
  assert.equal(await examplePhone.evaluate(()=>window.CircuitAtlas.exportSVG()),
    exampleReading.svg,'The example camera cannot alter exported SVG');
  await examplePhone.screenshot({path:join(output,'mobile-example-full-uno-fit.png'),fullPage:true});
  await examplePhone.click('#zoom-fit');
  await examplePhone.waitForFunction(()=>
    !document.querySelector('#group-reading-context').hidden&&
    document.querySelector('#group-reading-context').textContent.includes('Parts + Uno Rev3')&&
    parseInt(document.querySelector('#zoom-label').textContent,10)>=70);
  assert.equal(JSON.stringify(await examplePhone.evaluate(()=>window.CircuitAtlas.getDocument())),
    exampleReading.document,'Returning from Example Fit to connected Read cannot edit hardware');
  await examplePhone.screenshot({path:join(output,'mobile-example-restored-connected-read.png'),fullPage:true});
  await examplePhone.close();

  // An explicitly composed *bare* Uno is not a wired detail. Previously its
  // mobile arrival cropped into an arbitrary 115% region of empty board,
  // hiding the USB and true outline. Keep the whole real board visible until
  // the user explicitly chooses Read.
  const barePhone=await browser.newPage();
  await barePhone.setViewport({width:375,height:667});
  await barePhone.goto(base,{waitUntil:'networkidle0'});
  await barePhone.waitForFunction(()=>Boolean(window.CircuitAtlas));
  await barePhone.click('#compose');
  await barePhone.$eval('#compose-prompt',prompt=>{
    prompt.value='Arduino Uno';
    prompt.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await barePhone.click('#compose-submit');
  await barePhone.waitForFunction(()=>
    !document.querySelector('#composer').open&&
    document.querySelector('main').classList.contains('canvas-focused')&&
    document.querySelector('#zoom-fit').textContent==='Read'&&
    /Unwired Uno Rev3 shown in full/.test(document.querySelector('#status').textContent),
    {timeout:6000});
  const bareArrival=await barePhone.evaluate(()=>{
    const frame=document.querySelector('#viewport').getBoundingClientRect();
    const board=document.querySelector('[data-part-id="board"]').getBoundingClientRect();
    return {zoom:parseInt(document.querySelector('#zoom-label').textContent,10),
      board:board.toJSON(),viewport:frame.toJSON(),
      noteHidden:document.querySelector('#group-reading-context').hidden,
      width:document.documentElement.scrollWidth,
      components:window.CircuitAtlas.getDocument().components,
      connections:window.CircuitAtlas.getDocument().connections,
      document:JSON.stringify(window.CircuitAtlas.getDocument()),
      svg:window.CircuitAtlas.exportSVG()};
  });
  assert.equal(bareArrival.components.length,1,'Bare board must not invent loads');
  assert.equal(bareArrival.components[0].type,'uno-r3-populated');
  assert.equal(bareArrival.connections.length,0);
  assert(bareArrival.zoom>=20&&bareArrival.zoom<60,
    'Unwired Uno must initially show the complete mechanical board rather than a random 115% crop');
  assert(bareArrival.board.left>=bareArrival.viewport.left-6&&
    bareArrival.board.right<=bareArrival.viewport.right+6&&
    bareArrival.board.top>=bareArrival.viewport.top-6&&
    bareArrival.board.bottom<=bareArrival.viewport.bottom+6,
    'The actual USB-left bare board silhouette must be completely visible');
  assert(bareArrival.noteHidden&&bareArrival.width===375);
  await barePhone.screenshot({path:join(output,'mobile-composed-unwired-official-uno-full.png'),fullPage:true});
  await barePhone.click('#zoom-fit');
  await barePhone.waitForFunction(()=>
    parseInt(document.querySelector('#zoom-label').textContent,10)>=110&&
    document.querySelector('#zoom-fit').textContent==='Fit');
  assert.equal(JSON.stringify(await barePhone.evaluate(()=>window.CircuitAtlas.getDocument())),
    bareArrival.document,'Bare board Read must remain non-destructive');
  assert.equal(await barePhone.evaluate(()=>window.CircuitAtlas.exportSVG()),
    bareArrival.svg,'Bare board reading must not change manufacturer source art');
  // All Puppeteer pages share this test browser context. Restore fresh-visit
  // storage before the established first-launch tests below.
  await barePhone.evaluate(()=>localStorage.removeItem('circuit-atlas'));
  await barePhone.close();
  // A fitted 375px Uno gives its real LED/resistor/button only a few
  // dozen screen pixels. The grouped Find close-up must make ALL three
  // existing source vectors readable together, not invent a second diagram.
  const groupPhone=await browser.newPage();
  await groupPhone.setViewport({width:375,height:667});
  await groupPhone.goto(base,{waitUntil:'networkidle0'});
  await groupPhone.waitForFunction(()=>Boolean(window.CircuitAtlas)&&
    document.querySelector('main').classList.contains('canvas-focused'));
  const beforeGroup=await groupPhone.evaluate(()=>({
    diagram:JSON.stringify(window.CircuitAtlas.getDocument()),
    svg:window.CircuitAtlas.exportSVG()
  }));
  await groupPhone.click('#part-locator-toggle');
  await groupPhone.waitForSelector('#locator-all-loads');
  const groupButton=await groupPhone.$eval('#locator-all-loads',button=>({
    height:button.getBoundingClientRect().height,label:button.textContent,
    panelHidden:document.querySelector('#part-locator-panel').hidden,
    computedDisplay:getComputedStyle(button).display,
    panelDisplay:getComputedStyle(document.querySelector('#part-locator-panel')).display
  }));
  console.log('Grouped Find action:',JSON.stringify(groupButton));
  await groupPhone.screenshot({path:join(output,'mobile-find-group-action.png'),fullPage:true});
  assert(groupButton.height>=44&&/connected parts together/.test(groupButton.label),
    'Grouped action must be visible and touch-sized: '+JSON.stringify(groupButton));
  await groupPhone.click('#locator-all-loads');
  await groupPhone.waitForFunction(()=>/Viewing 3 verified connected parts together/.test(
    document.querySelector('#status').textContent)&&
    document.querySelector('#zoom-fit').textContent==='Fit');
  const grouped=await groupPhone.evaluate(()=>{
    const vp=document.querySelector('#viewport').getBoundingClientRect();
    const rail=document.querySelector('.workspace-controls').getBoundingClientRect();
    return {
      zoom:parseInt(document.querySelector('#zoom-label').textContent,10),
      viewport:vp.toJSON(),rail:rail.toJSON(),
      parts:['r1','led1','button1'].map(id=>({
        id,rect:document.querySelector('[data-part-id="'+id+'"]').getBoundingClientRect().toJSON()
      })),
      findRight:document.querySelector('#part-locator-toggle').getBoundingClientRect().right,
      pageWidth:document.documentElement.scrollWidth,
      context:document.querySelector('#group-reading-context').getBoundingClientRect().toJSON(),
      contextText:document.querySelector('#group-reading-context').textContent,
      contextHidden:document.querySelector('#group-reading-context').hidden,
      contextPosition:getComputedStyle(document.querySelector('#group-reading-context')).position,
      captionVisible:(()=>{
        const note=document.querySelector('#group-reading-context');
        const r=note.getBoundingClientRect();
        const hit=document.elementFromPoint(r.left+Math.min(25,r.width/2),r.top+Math.min(15,r.height/2));
        return hit===note||note.contains(hit);
      })(),
      export:window.CircuitAtlas.exportSVG(),
      diagram:JSON.stringify(window.CircuitAtlas.getDocument()),
      status:document.querySelector('#status').textContent
    };
  });
  console.log('Grouped mobile layout:',JSON.stringify({zoom:grouped.zoom,viewport:grouped.viewport,rail:grouped.rail,context:grouped.context,captionVisible:grouped.captionVisible,contextPosition:grouped.contextPosition,contextHidden:grouped.contextHidden,parts:grouped.parts}));
  assert(grouped.zoom>=60,'Group view should magnify original loads beyond unreadable 31% Fit');
  assert(!grouped.contextHidden&&/Wires continue to the Uno/.test(grouped.contextText)&&
    grouped.contextPosition==='sticky'&&grouped.captionVisible&&
    grouped.context.top>=grouped.rail.bottom-2 &&
    grouped.context.bottom<=grouped.viewport.bottom &&
    grouped.context.left>=grouped.viewport.left+5 &&
    grouped.context.right<=grouped.viewport.right-5 &&
    grouped.parts.every(part=>part.rect.top>=grouped.context.bottom+4),
    'Reading context must be actually visible above the physical parts, not scrolled away');
  assert(grouped.parts.every(part=>part.rect.left>=grouped.viewport.left-2&&
    part.rect.right<=grouped.viewport.right+2&&
    part.rect.top>=grouped.rail.bottom-5&&
    part.rect.bottom<=grouped.viewport.bottom+2),
    'All three actual components must remain inside the unclipped 375px working area: '+
    JSON.stringify(grouped.parts));
  assert(grouped.findRight<=375&&grouped.pageWidth<=375,
    'Group view must not clip Find or make the document horizontally scroll');
  assert.equal(grouped.diagram,beforeGroup.diagram,'The group camera must not move electrical parts');
  assert.equal(grouped.export,beforeGroup.svg,'Group camera must not alter portable vector output');
  assert.match(grouped.status,/not a jumper-placement guide/);
  await groupPhone.screenshot({path:join(output,'mobile-connected-parts-group-closeup.png'),fullPage:true});
  await groupPhone.click('#zoom-fit');
  assert(await groupPhone.$eval('#group-reading-context',el=>el.hidden),
    'The group reading context must disappear at whole-circuit Fit');
  assert(parseInt(await groupPhone.$eval('#zoom-label',el=>el.textContent),10)<50,
    'Fit must return from grouped parts to the complete official Uno');
  await groupPhone.screenshot({path:join(output,'mobile-connected-parts-return-fit.png'),fullPage:true});
  // A new user should not have to discover a second-level Find menu to read
  // the tiny LED, resistor and button in the authentic Uno's Fit overview.
  await groupPhone.waitForFunction(()=>{
    const panel=document.querySelector('#overview-wiring');
    return panel&&!panel.hidden&&!!document.querySelector('#overview-view-parts');
  });
  const oneTap=await groupPhone.evaluate(()=>{
    const btn=document.querySelector('#overview-view-parts');
    const r=btn.getBoundingClientRect();
    const panel=document.querySelector('#overview-wiring').getBoundingClientRect();
    const board=document.querySelector('[data-part-id="board"]').getBoundingClientRect();
    const status=document.querySelector('#status').getBoundingClientRect();
    const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    return {button:r.toJSON(),panel:panel.toJSON(),board:board.toJSON(),
      status:status.toJSON(),clickable:hit===btn||btn.contains(hit),
      label:btn.textContent,pageWidth:document.documentElement.scrollWidth};
  });
  assert(oneTap.button.height>=42&&oneTap.clickable&&oneTap.button.right<=375&&
    oneTap.pageWidth<=375&&oneTap.panel.top>=oneTap.board.bottom+7&&
    oneTap.panel.bottom<=oneTap.status.top-7,
    'First-visit parts action must be touchable, fully visible and clear of the real board/status: '+
    JSON.stringify(oneTap));
  await groupPhone.screenshot({path:join(output,'mobile-overview-one-tap-parts-action.png'),fullPage:true});
  await groupPhone.click('#overview-view-parts');
  await groupPhone.waitForFunction(()=>/Viewing 3 verified connected parts together/.test(
    document.querySelector('#status').textContent)&&
    document.querySelector('#zoom-fit').textContent==='Fit');
  assert(parseInt(await groupPhone.$eval('#zoom-label',el=>el.textContent),10)>=60,
    'The direct action must reach a readable grouped view');
  assert.equal(JSON.stringify(await groupPhone.evaluate(()=>
    window.CircuitAtlas.getDocument())),beforeGroup.diagram,
    'One-tap magnification must not alter the circuit');
  assert.equal(await groupPhone.evaluate(()=>window.CircuitAtlas.exportSVG()),beforeGroup.svg,
    'One-tap magnification must not alter exported artwork');
  await groupPhone.screenshot({path:join(output,'mobile-overview-one-tap-parts-closeup.png'),fullPage:true});
  await groupPhone.close();
  // The smaller split phone canvas is an especially dangerous place for a
  // touch to become an unintended component MOVE. A finger swiping across
  // the real Uno must pan without mutating its 44 real contacts, but tapping
  // the board must still select it in the Inspector. Deliberate edits remain
  // accessible through MOVE handles and the Inspector nudge actions.
  const splitSwipe=await browser.newPage();
  await splitSwipe.setViewport({width:375,height:667});
  await splitSwipe.goto(base,{waitUntil:'networkidle0'});
  await splitSwipe.waitForFunction(()=>document.querySelector('main').classList.contains('canvas-focused'));
  await splitSwipe.click('#zoom-focus');
  await splitSwipe.waitForFunction(()=>!document.querySelector('main').classList.contains('canvas-focused')&&
    document.querySelector('#status').parentElement===document.querySelector('.panel-right'));
  await splitSwipe.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const splitBefore=await splitSwipe.evaluate(()=>({
    document:JSON.stringify(window.CircuitAtlas.getDocument()),
    svg:window.CircuitAtlas.exportSVG()
  }));
  const splitBoardPoint=await splitSwipe.evaluate(()=>{
    const view=document.querySelector('#viewport').getBoundingClientRect();
    const controls=document.querySelector('.workspace-controls').getBoundingClientRect();
    for(let y=Math.ceil(controls.bottom+24);y<view.bottom-20;y+=5)
      for(let x=Math.ceil(view.left+35);x<view.right-30;x+=5)
        if(document.elementFromPoint(x,y)?.closest?.('[data-part-id]')?.dataset.partId==='board')
          return {x,y};
    return null;
  });
  assert(splitBoardPoint,'The official Uno must be visible and touchable in split-phone Pins');
  const splitTouch=await splitSwipe.createCDPSession();
  await splitTouch.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await splitTouch.send('Input.dispatchTouchEvent',{type:'touchStart',
    touchPoints:[{...splitBoardPoint,id:81,radiusX:2,radiusY:2}]});
  await splitTouch.send('Input.dispatchTouchEvent',{type:'touchMove',
    touchPoints:[{x:splitBoardPoint.x-34,y:splitBoardPoint.y,id:81,radiusX:2,radiusY:2}]});
  await splitTouch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.deepEqual(await splitSwipe.evaluate(()=>({
    document:JSON.stringify(window.CircuitAtlas.getDocument()),
    svg:window.CircuitAtlas.exportSVG()
  })),splitBefore,'Swiping the real Uno in split-phone Pins must not move the board or change SVG');
  await splitTouch.send('Input.dispatchTouchEvent',{type:'touchStart',
    touchPoints:[{...splitBoardPoint,id:82,radiusX:2,radiusY:2}]});
  await splitTouch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.equal(await splitSwipe.$eval('#inspect-component',select=>select.value),'board',
    'Tapping the split-phone board must still select genuine hardware in the Inspector');
  assert.match(await splitSwipe.$eval('#status',el=>el.textContent),/Swipe the canvas to pan/);
  const splitSelectedRail=await splitSwipe.evaluate(()=>({
    rotateDisplay:getComputedStyle(document.querySelector('#canvas-rotate')).display,
    findRight:document.querySelector('#part-locator-toggle').getBoundingClientRect().right,
    inspectorRotate:!document.querySelector('#mobile-rotate').hidden,
    screenWidth:document.documentElement.scrollWidth
  }));
  assert(splitSelectedRail.rotateDisplay==='none'&&splitSelectedRail.findRight<=375&&
    splitSelectedRail.inspectorRotate&&splitSelectedRail.screenWidth<=375,
    'Split-phone selection must leave Find visible and use Inspector Rotate, not a third canvas Rotate');
  await splitSwipe.screenshot({path:join(output,'mobile-375-split-safe-swipe-and-tap.png'),fullPage:true});
  await splitTouch.send('Emulation.setTouchEmulationEnabled',{enabled:false});
  await splitSwipe.close();
  // Check a genuinely fresh narrow browser, not a desktop tab resized to
  // 375px. It should open the whole physical board with the readable
  // electrical companion, without requiring an initial tap on Read.
  const phoneWelcome=await browser.newPage();
  await phoneWelcome.setViewport({width:375,height:667});
  await phoneWelcome.goto(base,{waitUntil:'networkidle0'});
  await phoneWelcome.waitForFunction(()=>window.CircuitAtlas&&
    document.querySelector('main').classList.contains('canvas-focused')&&
    document.querySelector('#zoom-fit').textContent==='Read',{timeout:8000});
  const mobileWelcome=await phoneWelcome.evaluate(()=>({
    board:window.CircuitAtlas.getDocument().components[0]?.type,
    zoom:document.querySelector('#zoom-label').textContent,
    wiringVisible:!document.querySelector('#overview-wiring').hidden,
    screenWidth:document.documentElement.scrollWidth,
    stored:localStorage.getItem('circuit-atlas')
  }));
  assert.equal(mobileWelcome.board,'uno-r3-populated');
  assert.equal(mobileWelcome.stored,null,'An untouched welcome circuit must not overwrite stored work');
  assert(mobileWelcome.screenWidth<=375,'Welcome view must fit the phone width');
  assert(parseInt(mobileWelcome.zoom,10)>=25,
    'Start with the full-height board, not a tiny split-inspector thumbnail');
  assert(mobileWelcome.wiringVisible,
    'First phone view should show the verified D3/button ground paths');
  await phoneWelcome.screenshot({path:join(output,'mobile-fresh-launch-focused-uno.png'),fullPage:true});
  // Sequentially inspect the exact source vector hardware without forcing a
  // return to 31% Fit between each tiny physical part. This tour is read-only,
  // never a set of fabricated physical jumper placement steps.
  const tracePhone=await browser.newPage();
  await tracePhone.setViewport({width:375,height:667});
  await tracePhone.goto(base,{waitUntil:'networkidle0'});
  await tracePhone.waitForFunction(()=>window.CircuitAtlas&&
    document.querySelector('main').classList.contains('canvas-focused')&&
    !document.querySelector('#trace-next').hidden);
  const originalTourDocument=await tracePhone.evaluate(()=>JSON.stringify(window.CircuitAtlas.getDocument()));
  const originalTourSvg=await tracePhone.evaluate(()=>window.CircuitAtlas.exportSVG());
  const tourButtons=async()=>tracePhone.evaluate(()=>{
    const trace=document.querySelector('#trace-next').getBoundingClientRect();
    const find=document.querySelector('#part-locator-toggle').getBoundingClientRect();
    return {traceRight:trace.right,findRight:find.right,
      documentWidth:document.documentElement.scrollWidth,
      text:document.querySelector('#trace-next').textContent,
      next:document.querySelector('#trace-next').getAttribute('aria-label')};
  });
  assert((await tourButtons()).findRight<=375,'Trace must not clip the original Find action');
  await tracePhone.screenshot({path:join(output,'mobile-375-hardware-trace-overview.png'),fullPage:true});
  const expectedStops=['D3 contact','R1','LED 1','GND contact','D2 contact','Button 1','GND contact'];
  // LED K is the explicit shared GND branch: R1, board GND and button GND
  // each attach directly; do not silently simplify away the third real wire.
  const expectedTouchingWires=[1,2,3,1,1,2,1];
  assert.equal(await tracePhone.evaluate(()=>document.querySelectorAll('[data-ui="trace-wire-halo"]').length),0,
    'Whole-board Fit must not show a misleading highlighted wire before tracing');
  for(let index=0;index<expectedStops.length;index++){
    const before=await tourButtons();
    assert(before.next.includes(expectedStops[index]),'Trace follows proven electrical order');
    await tracePhone.click('#trace-next');
    await tracePhone.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const after=await tourButtons();
    assert(after.findRight<=375&&after.traceRight<=375&&after.documentWidth<=375,
      'Trace, Pins and Find must all be reachable at every 375px tour stop');
    assert.equal(await tracePhone.evaluate(()=>document.querySelector('#zoom-label').textContent),'250%',
      'Every selected component or real contact must be readable at 250%');
    const emphasizedWires=await tracePhone.evaluate(()=>
      [...document.querySelectorAll('[data-ui="trace-wire-halo"]')].map(node=>({
        index:Number(node.closest('[data-wire-index]').dataset.wireIndex),
        scaling:node.getAttribute('vector-effect'),
        events:node.getAttribute('pointer-events')
      })));
    assert.equal(emphasizedWires.length,expectedTouchingWires[index],
      'Each physical Trace stop must light only directly attached literal wires');
    assert(emphasizedWires.every(w=>w.scaling==='non-scaling-stroke'&&w.events==='none'),
      'Inspection halos must stay legible when zooming and never intercept physical pin taps');
    assert.equal(await tracePhone.evaluate(()=>JSON.stringify(window.CircuitAtlas.getDocument())),
      originalTourDocument,'Inspecting a circuit path must not move parts or change the electrical netlist');
    assert.equal(await tracePhone.evaluate(()=>window.CircuitAtlas.exportSVG()),originalTourSvg,
      'Trace markers and inspected selection must never change exported source artwork');
    if(index===0){
      assert.equal(await tracePhone.$eval('[data-ui="focused-contact"]',
        node=>node.getAttribute('data-contact')),'connector64',
        'Trace must find the authentic Uno D3 connector, not a conceptual pad');
    }
    if(index===3||index===6){
      assert.equal(await tracePhone.$eval('[data-ui="focused-contact"]',
        node=>node.getAttribute('data-contact')),'connector57',
        'Trace must highlight the actual WIRED Arduino GND contact, not an arbitrary common pad');
    }
    if(index===1||index===2||index===3)
      await tracePhone.screenshot({path:join(output,'mobile-375-hardware-trace-'+(index+1)+'.png'),fullPage:true});
  }
  assert.match((await tourButtons()).next,/D3 contact.*1 of 7/,
    'Tour loops back to the first verified header after seven signal, component and ground stops');
  await tracePhone.click('#zoom-fit');
  assert.equal((await tourButtons()).text,'Trace','Fit resets the tour to the first physical pad');
  assert.equal(await tracePhone.evaluate(()=>document.querySelectorAll('[data-ui="trace-wire-halo"]').length),0,
    'Fit must remove all Trace-only highlights without changing source wires');
  const cleanFit=await tracePhone.evaluate(()=>({
    findRight:document.querySelector('#part-locator-toggle').getBoundingClientRect().right,
    rotateHidden:document.querySelector('#canvas-rotate').hidden,
    moveBadges:document.querySelectorAll('[data-ui="compact-move-handle"]').length
  }));
  assert(cleanFit.findRight<=375&&cleanFit.rotateHidden&&cleanFit.moveBadges===0,
    'Fit must clear the inspected button handle and show Find, not leave an edit badge over the circuit');
  // A second destructive touch bug lived at *focused Fit*, not magnified
  // Read: dragging the tiny full-board view moved the whole wired Uno.
  // The full-canvas workspace should pan until the deliberate MOVE handle is
  // touched. The real small-part vector should also be directly magnifiable.
  const focusFitDocument=await tracePhone.evaluate(()=>
    JSON.stringify(window.CircuitAtlas.getDocument()));
  const focusFitSvg=await tracePhone.evaluate(()=>window.CircuitAtlas.exportSVG());
  const focusBoardPoint=await tracePhone.evaluate(()=>{
    const view=document.querySelector('#viewport').getBoundingClientRect();
    const rail=document.querySelector('.workspace-controls').getBoundingClientRect();
    for(let y=Math.ceil(rail.bottom+25);y<view.bottom-30;y+=5)
      for(let x=Math.ceil(view.left+45);x<view.right-35;x+=5){
        const el=document.elementFromPoint(x,y);
        if(el?.closest?.('[data-part-id]')?.dataset.partId==='board')
          return {x,y};
      }
    return null;
  });
  assert(focusBoardPoint,'The source-backed Uno body must be visible at focused phone Fit');
  const focusTouch=await tracePhone.createCDPSession();
  await focusTouch.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await focusTouch.send('Input.dispatchTouchEvent',{type:'touchStart',
    touchPoints:[{...focusBoardPoint,id:50,radiusX:2,radiusY:2}]});
  await focusTouch.send('Input.dispatchTouchEvent',{type:'touchMove',
    touchPoints:[{x:focusBoardPoint.x-36,y:focusBoardPoint.y,id:50,radiusX:2,radiusY:2}]});
  await focusTouch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.equal(await tracePhone.evaluate(()=>JSON.stringify(window.CircuitAtlas.getDocument())),
    focusFitDocument,'A finger swiping the real Uno at phone Fit must NOT move its pin positions');
  assert.equal(await tracePhone.evaluate(()=>window.CircuitAtlas.exportSVG()),focusFitSvg,
    'Touch navigation in focused Fit must leave exported vector circuitry unchanged');
  await tracePhone.screenshot({path:join(output,'mobile-focus-fit-safe-swipe.png'),fullPage:true});
  const tinyLedPoint=await tracePhone.evaluate(()=>{
    const bounds=document.querySelector('[data-part-id="led1"]').getBoundingClientRect();
    for(let y=Math.ceil(bounds.top);y<bounds.bottom;y+=2)
      for(let x=Math.ceil(bounds.left);x<bounds.right;x+=2)
        if(document.elementFromPoint(x,y)?.closest?.('[data-part-id]')?.dataset.partId==='led1')
          return {x,y};
    return null;
  });
  assert(tinyLedPoint,'The actual miniature LED must be a touch-accessible physical vector');
  await focusTouch.send('Input.dispatchTouchEvent',{type:'touchStart',
    touchPoints:[{...tinyLedPoint,id:51,radiusX:2,radiusY:2}]});
  await focusTouch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await tracePhone.waitForFunction(()=>document.querySelector('#zoom-label').textContent==='250%',
    {timeout:5000});
  assert.equal(await tracePhone.$eval('#inspect-component',el=>el.value),'led1',
    'Tapping a tiny component at focused Fit should inspect that exact LED');
  assert.equal(await tracePhone.evaluate(()=>JSON.stringify(window.CircuitAtlas.getDocument())),
    focusFitDocument,'Magnifying by tapping must preserve the entire electrical graph');
  assert.equal(await tracePhone.evaluate(()=>window.CircuitAtlas.exportSVG()),focusFitSvg,
    'Magnification must not change the exported vector');
  const tapControls=await tracePhone.evaluate(()=>({
    findRight:document.querySelector('#part-locator-toggle').getBoundingClientRect().right,
    rotateDisplay:getComputedStyle(document.querySelector('#canvas-rotate')).display,
    moveDisplay:getComputedStyle(document.querySelector('[data-ui="compact-move-handle"]')).display,
    documentWidth:document.documentElement.scrollWidth
  }));
  assert(tapControls.findRight<=375&&tapControls.documentWidth<=375&&
    tapControls.rotateDisplay==='none'&&tapControls.moveDisplay==='none',
    'Tap-magnification must not resurrect edit controls and push Find outside the 375px screen');
  await tracePhone.screenshot({path:join(output,'mobile-focus-tap-led-magnified.png'),fullPage:true});
  await focusTouch.send('Emulation.setTouchEmulationEnabled',{enabled:false});
  await tracePhone.setViewport({width:320,height:667});
  await tracePhone.waitForFunction(()=>document.querySelector('#trace-next').hidden);
  assert((await tourButtons()).findRight<=320,'320px fallback must retain the Find command');
  await tracePhone.close();
  // Read must reveal the actual wired devices AND registered Uno pads,
  // not revert from the legible Fit companion to a giant crop of empty PCB.
  // Touch panning must remain nondestructive on this more useful camera.
  await phoneWelcome.click('#zoom-fit');
  await phoneWelcome.waitForFunction(()=>
    Number.parseInt(document.querySelector('#zoom-label').textContent,10)>=70&&
    !document.querySelector('#group-reading-context').hidden&&
    document.querySelector('#group-reading-context').textContent.includes('Parts + Uno Rev3'),
    {timeout:5000});
  const firstRead=await phoneWelcome.evaluate(()=>({
    note:document.querySelector('#group-reading-context').textContent,
    zoom:parseInt(document.querySelector('#zoom-label').textContent,10),
    highlighted:document.querySelector('[data-ui="focused-contact"]')?.getAttribute('data-contact')
  }));
  assert(firstRead.note.includes('D3')&&firstRead.note.includes('D2')&&
    firstRead.zoom>=70&&firstRead.highlighted,
    'Read on the starter must show both connected parts and a registered digital pad');
  const beforeReadTouch=await phoneWelcome.evaluate(()=>
    JSON.stringify(window.CircuitAtlas.getDocument()));
  const boardReadPoint=async()=>phoneWelcome.evaluate(()=>{
    const viewport=document.querySelector('#viewport').getBoundingClientRect();
    const controls=document.querySelector('.workspace-controls').getBoundingClientRect();
    for(let y=Math.ceil(controls.bottom+45);y<viewport.bottom-45;y+=9)
      for(let x=Math.ceil(viewport.left+35);x<viewport.right-35;x+=9){
        const node=document.elementFromPoint(x,y);
        if(node?.closest?.('[data-part-id]')?.dataset.partId==='board')
          return {x,y,scrollLeft:document.querySelector('#viewport').scrollLeft};
      }
    return null;
  });
  const readPoint=await boardReadPoint();
  assert(readPoint,'Read should show the physical Uno surface for touch navigation');
  const readTouch=await phoneWelcome.createCDPSession();
  await readTouch.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await readTouch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[
    {x:readPoint.x,y:readPoint.y,id:43,radiusX:2,radiusY:2}
  ]});
  await readTouch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[
    {x:readPoint.x-68,y:readPoint.y,id:43,radiusX:2,radiusY:2}
  ]});
  await readTouch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const afterReadPan=await phoneWelcome.$eval('#viewport',el=>el.scrollLeft);
  assert(afterReadPan>readPoint.scrollLeft+30,
    'Dragging the *board surface* in Read should scroll the camera');
  assert.equal(await phoneWelcome.evaluate(()=>
    JSON.stringify(window.CircuitAtlas.getDocument())),beforeReadTouch,
    'Read gestures must not move the board or invalidate connected circuit data');
  await phoneWelcome.screenshot({path:join(output,'mobile-connected-board-read-pan.png'),fullPage:true});
  const readTapPoint=await boardReadPoint();
  assert(readTapPoint,'After panning, a visible real board area must remain');
  await readTouch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[
    {x:readTapPoint.x,y:readTapPoint.y,id:44,radiusX:2,radiusY:2}
  ]});
  await readTouch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.equal(await phoneWelcome.$eval('#canvas-rotate',el=>el.hidden),false,
    'A stationary tap in Read should still select a real component');
  assert.equal(await phoneWelcome.evaluate(()=>
    JSON.stringify(window.CircuitAtlas.getDocument())),beforeReadTouch,
    'Read selection is non-destructive');
  await readTouch.send('Emulation.setTouchEmulationEnabled',{enabled:false});
  await phoneWelcome.click('#zoom-fit');
  // Switching to Pins previously put the sticky status over the official
  // board's USB/header art. Keep the SAME live region after the Inspector
  // content so Rotate and Move stay tappable above the fold at 375px.
  await phoneWelcome.click('#zoom-focus');
  await phoneWelcome.waitForFunction(()=>document.querySelector('#status')?.parentElement
    ===document.querySelector('.panel-right'));
  // A previous published browser screenshot exposed a 1% SVG after returning
  // from Read to Pins. Waiting for the live region alone missed the broken
  // Fit calculation. Require the manufacturer art to be visibly usable.
  await phoneWelcome.waitForFunction(()=>{
    const zoom=parseInt(document.querySelector('#zoom-label').textContent,10);
    const r=document.querySelector('#drawing').getBoundingClientRect();
    const vp=document.querySelector('#viewport').getBoundingClientRect();
    return zoom>=15&&r.width>=220&&r.left>=vp.left-2&&r.right<=vp.right+2&&
      r.top>=vp.top-2&&r.bottom<=vp.bottom+2;
  },{timeout:5000});
  const splitDock=await phoneWelcome.evaluate(()=>{
    const status=document.querySelector('#status');
    const svg=document.querySelector('#drawing');
    const frame=document.querySelector('#viewport');
    const dock=document.querySelector('.panel-right');
    const statusRect=status.getBoundingClientRect();
    const frameRect=frame.getBoundingClientRect();
    const drawingRect=svg.getBoundingClientRect();
    return {statusParent:status.parentElement.className,
      statusAfterContent:status.previousElementSibling?.id==='checks-panel',
      statusRole:status.getAttribute('role'),statusLive:status.getAttribute('aria-live'),
      statusWithinInspector:statusRect.top>=dock.getBoundingClientRect().top,
      statusOutsideCanvas:statusRect.top>=frameRect.bottom,
      drawingLeft:drawingRect.left,drawingRight:drawingRect.right,
      pageWidth:document.documentElement.scrollWidth};
  });
  assert(splitDock.statusParent.includes('panel-right')&&splitDock.statusAfterContent,
    'Pins view must place the single status region after inspector actions');
  assert(splitDock.statusRole==='status'&&splitDock.statusLive==='polite',
    'Status docking must retain the one accessible live region');
  assert(splitDock.statusWithinInspector&&splitDock.statusOutsideCanvas,
    'Status must be visible below the split, not superimposed on the physical Uno');
  assert(splitDock.pageWidth<=375&&splitDock.drawingRight<=376,
    'Docking cannot enlarge or clip the physical board at 375 pixels');
  await phoneWelcome.screenshot({path:join(output,'mobile-fresh-launch-inspector-unobscured.png'),fullPage:true});
  // Without a selection the split Inspector should explain actual connections,
  // rather than presenting only an empty selector beneath miniature hardware.
  await phoneWelcome.$eval('#inspect-component',el=>{
    el.value='';el.dispatchEvent(new Event('change',{bubbles:true}));
  });
  const inspectorPaths=await phoneWelcome.evaluate(()=>{
    const panel=document.querySelector('#inspector-paths');
    return {shown:!panel.hidden,rows:[...panel.querySelectorAll('.inspector-path')]
      .map(el=>({kind:el.dataset.inspectorPathKind,text:el.textContent})),
      targets:[...panel.querySelectorAll('[data-inspector-target]')]
        .map(el=>({target:el.dataset.inspectorTarget,height:el.getBoundingClientRect().height})),
      width:document.documentElement.scrollWidth,
      disclaimer:panel.querySelector('.path-note')?.textContent};
  });
  assert(inspectorPaths.shown&&inspectorPaths.rows.length===2,
    'Split Inspector should show verified default circuit paths without an extra Find action');
  assert(inspectorPaths.rows.some(x=>/D3.*R1.*LED 1.*GND/.test(x.text)),
    'The readable output path must match the actual D3 resistor and LED');
  assert(inspectorPaths.rows.some(x=>/D2.*Button.*GND/.test(x.text)),
    'The readable input path must match the actual D2 button');
  assert(inspectorPaths.targets.some(x=>x.target==='r1'&&x.height>=44),
    'The resistor should have a finger-sized independent magnification action');
  const groundLinks=await phoneWelcome.$$eval('#inspector-paths [data-contact-target="connector57"]',
    links=>links.map(el=>({label:el.textContent,height:el.getBoundingClientRect().height})));
  assert.equal(groundLinks.length,2,'Both paths must link to the actual wired GND pad');
  assert(groundLinks.every(link=>link.label==='GND'&&link.height>=44),
    'The physical GND contact must have a finger-sized inspection action');
  const ledPathGeometry=await phoneWelcome.$eval('#inspector-paths [data-inspector-path-kind="LED OUTPUT · D3"]',row=>{
    const first=row.querySelector('[data-contact-target="connector64"]').getBoundingClientRect();
    const ground=row.querySelector('[data-contact-target="connector57"]').getBoundingClientRect();
    return {firstTop:first.top,groundTop:ground.top,groundRight:ground.right};
  });
  assert(Math.abs(ledPathGeometry.firstTop-ledPathGeometry.groundTop)<4&&
    ledPathGeometry.groundRight<=375,
    'At 375px D3 through actual GND must be one readable, uncropped path, not an orphaned button');
  assert(inspectorPaths.width<=375&&/not physical jumper/.test(inspectorPaths.disclaimer),
    'Inspector paths must fit and must not pretend to be a physical assembly plan');
  assert.equal(JSON.stringify(await phoneWelcome.evaluate(()=>window.CircuitAtlas.getDocument())),
    beforeReadTouch,'Opening the inspector wiring guide must not mutate the original circuit');
  await phoneWelcome.screenshot({path:join(output,'mobile-inspector-readable-paths.png'),fullPage:true});
  // The high-level D3 -> resistor -> LED -> GND map omits real terminals.
  // Expose every literal wire pair, without conflating the two resistor leads
  // or inventing physical breadboard sockets. Every target must be a registered
  // contact actually referenced by the circuit document.
  const terminalMap=await phoneWelcome.evaluate(()=>{
    const doc=window.CircuitAtlas.getDocument();
    const registry=window.CircuitAtlas.getRegistry();
    const guide=document.querySelector('#inspector-terminal-details');
    const expected=doc.connections.slice(0,12).map(wire=>
      [wire.from,wire.to].map(end=>end.component+':'+end.pin));
    const shown=[...guide.querySelectorAll('.terminal-row')].map(row=>
      [...row.querySelectorAll('button')].map(button=>button.dataset.terminalTarget));
    const allValid=shown.flat().every(key=>{
      const [id,pin]=key.split(':');
      const part=doc.components.find(item=>item.id===id);
      return !!part&&registry.components[part.type].pins.some(item=>item.id===pin);
    });
    return {count:doc.connections.length,expected,shown,allValid,
      summary:guide.querySelector('summary').textContent,
      closed:!guide.open,pageWidth:document.documentElement.scrollWidth};
  });
  assert(terminalMap.closed&&terminalMap.allValid,
    'The literal contact disclosure must start compact and use real registered pins');
  assert.equal(terminalMap.shown.length,Math.min(12,terminalMap.count));
  assert.deepEqual(terminalMap.shown,terminalMap.expected,
    'Terminal guide must exactly match the document wire endpoints, not inferred behavior');
  assert(terminalMap.summary.includes(String(terminalMap.count))&&terminalMap.pageWidth<=375,
    'The 375px Inspector must identify its connection count without page overflow');
  await phoneWelcome.click('#inspector-terminal-details > summary');
  const terminalGeometry=await phoneWelcome.evaluate(()=>{
    const guide=document.querySelector('#inspector-terminal-details');
    const frame=document.querySelector('.panel-right').getBoundingClientRect();
    const ends=[...guide.querySelectorAll('.terminal-end')];
    return {open:guide.open,heights:ends.map(el=>el.getBoundingClientRect().height),
      width:document.documentElement.scrollWidth,
      clipped:ends.some(el=>el.getBoundingClientRect().right>frame.right+1)};
  });
  assert(terminalGeometry.open&&terminalGeometry.heights.every(h=>h>=44)&&
    !terminalGeometry.clipped&&terminalGeometry.width<=375,
    'All exact-contact buttons must remain usable and unclipped at 375px');
  await phoneWelcome.screenshot({
    path:join(output,'mobile-375-exact-wire-terminals.png'),fullPage:true
  });
  const beforeTerminalTap=JSON.stringify(await phoneWelcome.evaluate(()=>
    window.CircuitAtlas.getDocument()));
  await phoneWelcome.click('#inspector-terminal-details [data-terminal-target="r1:1"]');
  await phoneWelcome.waitForFunction(()=>document.querySelector('#zoom-label').textContent==='250%'&&
    document.querySelector('[data-ui="focused-contact"]')?.getAttribute('data-contact')==='1',
    {timeout:5000});
  const terminalReading=await phoneWelcome.evaluate(()=>{
    const ring=document.querySelector('[data-ui="focused-contact"]');
    const resistor=window.CircuitAtlas.getDocument().components.find(c=>c.id==='r1');
    const pin=window.CircuitAtlas.getRegistry().components[resistor.type].pins.find(p=>p.id==='1');
    return {x:Number(ring.getAttribute('cx')),y:Number(ring.getAttribute('cy')),
      expectedX:resistor.x+pin.x,expectedY:resistor.y+pin.y,
      exportHasRing:window.CircuitAtlas.exportSVG().includes('focused-contact'),
      status:document.querySelector('#status').textContent};
  });
  assert(Math.abs(terminalReading.x-terminalReading.expectedX)<.01&&
    Math.abs(terminalReading.y-terminalReading.expectedY)<.01,
    'Tapping resistor terminal 1 must highlight its actual registered contact');
  assert.equal(terminalReading.exportHasRing,false,'Pin reading cannot pollute exported SVG');
  assert.match(terminalReading.status,/Registered.*component terminal highlighted/);
  assert.equal(JSON.stringify(await phoneWelcome.evaluate(()=>
    window.CircuitAtlas.getDocument())),beforeTerminalTap,
    'Terminal-level navigation cannot move or rewire the circuit');
  await phoneWelcome.screenshot({
    path:join(output,'mobile-375-exact-resistor-terminal.png'),fullPage:true
  });
  // After choosing one exact end, do not strand the reader in a 250%-zoomed
  // patch of board with no indication of the other end of the same wire.
  // Guide controls are read-only and refer to literal document endpoints.
  const walked=await phoneWelcome.evaluate(()=>{
    const note=document.querySelector('#group-reading-context');
    const guide=note.querySelector('.wire-reading-guide');
    const buttons=[...guide?.querySelectorAll('.wire-reading-end')||[]];
    const ring=document.querySelector('[data-ui="focused-contact"]');
    const guideRect=note.getBoundingClientRect(),canvas=document.querySelector('#viewport').getBoundingClientRect();
    return {visible:!note.hidden,heading:guide?.textContent||'',
      names:buttons.map(button=>button.textContent),
      active:buttons.map(button=>button.getAttribute('aria-pressed')),
      heights:buttons.map(button=>button.getBoundingClientRect().height),
      navHeights:[...guide.querySelectorAll('.wire-reading-nav button')]
        .map(button=>button.getBoundingClientRect().height),
      navNames:[...guide.querySelectorAll('.wire-reading-nav button')]
        .map(button=>button.getAttribute('aria-label')),
      noteHeight:guideRect.height,
      right:guideRect.right,top:guideRect.top,bottom:guideRect.bottom,
      canvasBottom:canvas.bottom,ringY:ring?.getBoundingClientRect().top,
      docWidth:document.documentElement.scrollWidth};
  });
  assert(walked.visible&&walked.heading.includes('Direct wire 2 of 5')&&
    walked.heading.includes('no jumper placement inferred'),
    'Magnified terminal must retain an accurate, explicitly non-physical connection guide');
  assert.deepEqual(walked.names,['R1 · 1','LED 1 · A']);
  assert.deepEqual(walked.active,['true','false']);
  assert(walked.heights.every(h=>h>=44)&&walked.right<=375&&walked.docWidth<=375&&
    walked.top>=0&&walked.bottom<=walked.canvasBottom,
    'Paired physical contacts must remain touchable and fully visible at 375px');
  assert(walked.noteHeight<=120&&walked.navHeights.every(h=>h>=44)&&
    walked.navNames.join(' / ')==='Previous direct wire / Next direct wire',
    'A two-row guide must free genuine board pixels and retain both 44px wire controls');
  await phoneWelcome.screenshot({path:join(output,'mobile-375-wire-guide-resistor-end.png'),fullPage:true});
  await phoneWelcome.click('#group-reading-context [data-wire-side="1"]');
  await phoneWelcome.waitForFunction(()=>
    document.querySelector('[data-ui="focused-contact"]')?.getAttribute('data-contact')==='A'&&
    document.querySelector('#group-reading-context [data-wire-side="1"]')
      ?.getAttribute('aria-pressed')==='true');
  await phoneWelcome.screenshot({path:join(output,'mobile-375-wire-guide-led-anode.png'),fullPage:true});
  await phoneWelcome.click('#group-reading-context [data-wire-step="next"]');
  const nextWire=await phoneWelcome.evaluate(()=>{
    const wire=window.CircuitAtlas.getDocument().connections[2];
    return {wire,guide:document.querySelector('.wire-reading-guide')?.textContent,
      focus:document.querySelector('[data-ui="focused-contact"]')?.getAttribute('data-contact')};
  });
  assert(nextWire.guide.includes('Direct wire 3 of 5')&&
    nextWire.focus===nextWire.wire.from.pin,
    'Next wire must visit the first *literal* terminal of the next document connection');
  assert.equal(JSON.stringify(await phoneWelcome.evaluate(()=>
    window.CircuitAtlas.getDocument())),beforeTerminalTap,
    'Stepping wire pairs cannot move components, rewire pins or change the design');
  await phoneWelcome.click('#zoom-focus');
  await phoneWelcome.waitForFunction(()=>!document.querySelector('main').classList.contains('canvas-focused'));
  assert.equal(await phoneWelcome.$eval('#inspector-terminal-details',el=>el.open),true,
    'Returning from a registered terminal must retain the expanded wire list');
  // A visible D3 button must navigate to the *specific verified header pad*,
  // not to the Uno's center or an invented connector dot.
  const beforePad=JSON.stringify(await phoneWelcome.evaluate(()=>window.CircuitAtlas.getDocument()));
  const d3Button=await phoneWelcome.$eval('#inspector-paths .contact-jump',el=>({
    label:el.textContent,pin:el.dataset.contactTarget,height:el.getBoundingClientRect().height
  }));
  assert.equal(d3Button.label,'D3');
  assert.equal(d3Button.pin,'connector64');
  assert(d3Button.height>=44,'Actual board-pad navigation needs a finger-sized action');
  await phoneWelcome.click('#inspector-paths .contact-jump');
  // Returning from an earlier 250% resistor reading leaves the zoom label
  // already at 250%. Wait for the ASYNCHRONOUS D3 camera move, not only a new
  // orange ring being created before that move completes.
  await phoneWelcome.waitForFunction(()=>{
    const ring=document.querySelector('[data-ui="focused-contact"]');
    const frame=document.querySelector('#viewport')?.getBoundingClientRect();
    if(!ring||!frame)return false;
    const bounds=ring.getBoundingClientRect();
    const centerX=bounds.left+bounds.width/2,centerY=bounds.top+bounds.height/2;
    return document.querySelector('main').classList.contains('canvas-focused')&&
      document.querySelector('#zoom-label').textContent==='250%'&&
      ring.getAttribute('data-contact')==='connector64'&&
      /^Actual D3.*board contact highlighted/.test(document.querySelector('#status')?.textContent||'')&&
      centerX>=frame.left&&centerX<=frame.right&&centerY>=frame.top&&centerY<=frame.bottom;
  },{timeout:5000});
  const d3Focus=await phoneWelcome.evaluate(()=>{
    const d=window.CircuitAtlas.getDocument(),registry=window.CircuitAtlas.getRegistry();
    const board=d.components.find(c=>c.id==='board');
    const pin=registry.components[board.type].pins.find(p=>p.id==='connector64');
    const ring=document.querySelector('[data-ui="focused-contact"]');
    const bounds=ring.getBoundingClientRect(),frame=document.querySelector('#viewport').getBoundingClientRect();
    return {x:Number(ring.getAttribute('cx')),y:Number(ring.getAttribute('cy')),
      expectedX:board.x+pin.x,expectedY:board.y+pin.y,
      ringCentered:bounds.left+bounds.width/2>=frame.left&&bounds.right-bounds.width/2<=frame.right&&
        bounds.top+bounds.height/2>=frame.top&&bounds.bottom-bounds.height/2<=frame.bottom,
      exportHasMarker:window.CircuitAtlas.exportSVG().includes('focused-contact'),
      doc:JSON.stringify(d),status:document.querySelector('#status').textContent};
  });
  assert(Math.abs(d3Focus.x-d3Focus.expectedX)<.01&&Math.abs(d3Focus.y-d3Focus.expectedY)<.01,
    'Contact highlight must use actual verified pad geometry');
  assert(d3Focus.ringCentered,'Navigating to D3 must bring its physical pad on screen');
  assert.equal(d3Focus.exportHasMarker,false,'Reading highlights cannot enter exported SVG');
  assert.equal(d3Focus.doc,beforePad,'Reading the physical contact must not change the circuit');
  assert.equal(await phoneWelcome.$eval('#zoom-fit',el=>el.textContent),'Fit',
    'A split-to-D3 close-up must provide Fit, not an ineffective second Read command');
  assert.match(d3Focus.status,/Actual D3.*contact highlighted/);
  await phoneWelcome.screenshot({path:join(output,'mobile-375-actual-d3-header-pad.png'),fullPage:true});
  await phoneWelcome.click('#zoom-focus'); // return to Inspector before checking ground
  await phoneWelcome.waitForFunction(()=>!document.querySelector('main').classList.contains('canvas-focused'));
  await phoneWelcome.click('#inspector-paths [data-contact-target="connector57"]');
  // Pins now preserves the previous 250% D3 camera. Merely observing 250%
  // no longer proves the GND navigation has completed its asynchronous Fit/
  // focus transition. Wait for both the NEW source pad and working Fit action.
  await phoneWelcome.waitForFunction(()=>document.querySelector('#zoom-label').textContent==='250%'&&
    document.querySelector('#zoom-fit').textContent==='Fit'&&
    document.querySelector('[data-ui="focused-contact"]')?.getAttribute('data-contact')==='connector57',
    {timeout:5000});
  assert.equal(await phoneWelcome.$eval('[data-ui="focused-contact"]',
    node=>node.getAttribute('data-contact')),'connector57',
    'Tapping GND must magnify the explicitly wired manufacturer pad');
  assert.equal(JSON.stringify(await phoneWelcome.evaluate(()=>window.CircuitAtlas.getDocument())),
    beforeReadTouch,'GND inspection cannot edit any wiring');
  assert.equal(await phoneWelcome.$eval('#zoom-fit',el=>el.textContent),'Fit',
    'At 250% the wired GND contact must offer Fit, not a misleading Read action');
  await phoneWelcome.screenshot({path:join(output,'mobile-375-actual-wired-gnd-header-pad.png'),fullPage:true});
  await phoneWelcome.click('#zoom-fit');
  await phoneWelcome.waitForFunction(()=>parseInt(document.querySelector('#zoom-label').textContent,10)<40);
  await phoneWelcome.click('#zoom-focus');
  await phoneWelcome.waitForFunction(()=>!document.querySelector('main').classList.contains('canvas-focused'));
  await phoneWelcome.click('#inspector-paths [data-inspector-target="r1"]');
  await phoneWelcome.waitForFunction(()=>
    document.querySelector('main').classList.contains('canvas-focused')&&
    parseInt(document.querySelector('#zoom-label').textContent,10)>=160,
    {timeout:5000});
  assert.equal(JSON.stringify(await phoneWelcome.evaluate(()=>window.CircuitAtlas.getDocument())),
    beforeReadTouch,'Magnifying from Inspector must not change electrical or physical data');
  await phoneWelcome.screenshot({path:join(output,'mobile-inspector-path-magnified-resistor.png'),fullPage:true});
  await phoneWelcome.click('#zoom-focus'); // restore split without undoing the selection
  await phoneWelcome.waitForFunction(()=>document.querySelector('#status')?.parentElement
    ===document.querySelector('.panel-right'));
  await phoneWelcome.$eval('#inspect-component',el=>{
    el.value='';el.dispatchEvent(new Event('change',{bubbles:true}));
  });
  assert.equal(await phoneWelcome.$eval('#inspector-paths',el=>el.hidden),false,
    'Returning from a connection should restore its readable Inspector map');


  // The full status remains reachable via inspector scrolling, including
  // long Compose results, without covering the board or pushing actions down.
  await phoneWelcome.$eval('#status',el=>el.scrollIntoView({block:'end',behavior:'instant'}));
  const statusScrolled=await phoneWelcome.evaluate(()=>{
    const status=document.querySelector('#status').getBoundingClientRect();
    const panel=document.querySelector('.panel-right').getBoundingClientRect();
    return status.top>=panel.top&&status.bottom<=panel.bottom+1;
  });
  assert(statusScrolled,'Long status remains readable by scrolling the inspector');
  await phoneWelcome.screenshot({path:join(output,'mobile-split-status-inspector-scroll.png'),fullPage:true});
  // The same status node must return to the canvas in full-height Read and
  // desktop modes, then dock again after phone orientation changes.
  await phoneWelcome.click('#zoom-focus');
  await phoneWelcome.waitForFunction(()=>document.querySelector('#status')?.parentElement?.id==='viewport');
  await phoneWelcome.setViewport({width:800,height:667});
  // Resizes can be coalesced by Chromium when fired in the same turn.
  // Explicitly let the desktop breakpoint transition FINISH before the
  // phone resize: status remaining in viewport alone is not proof that
  // mobileCanvasFocus was actually cleared.
  await phoneWelcome.waitForFunction(()=>document.querySelector('#zoom-focus')
    ?.getAttribute('aria-pressed')==='false');
  await phoneWelcome.evaluate(()=>new Promise(resolve=>
    requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await phoneWelcome.$eval('#status',el=>el.parentElement.id),'viewport');
  await phoneWelcome.setViewport({width:375,height:667});
  // Desktop mode deliberately cancels mobile focus. Returning to 375px
  // automatically restores the split and its docked live status. The Read/Pins
  // transitions were already verified above before this orientation change.
  await phoneWelcome.waitForFunction(()=>document.querySelector('#status')?.parentElement
    ===document.querySelector('.panel-right'));
  await phoneWelcome.waitForFunction(()=>{
    const d=document.querySelector('#drawing').getBoundingClientRect();
    const v=document.querySelector('#viewport').getBoundingClientRect();
    const zoom=parseInt(document.querySelector('#zoom-label').textContent,10);
    return zoom>=15&&d.width>200&&d.right<=v.right+2&&d.left>=v.left-2&&
      d.bottom<=v.bottom+2&&d.top>=v.top-2;
  },{timeout:5000});
  assert.equal(await phoneWelcome.$eval('#status',el=>el.parentElement.classList.contains('panel-right')),true);
  assert((await phoneWelcome.evaluate(()=>document.documentElement.scrollWidth))<=375,
    'Orientation changes must not leave a desktop-width canvas or horizontal page overflow');
  // The library drawer has a 160ms mobile breakpoint transition. A screenshot
  // during that transition misleadingly shows an unrequested partial drawer.
  // Inspect the final settled layout instead of a midpoint animation frame.
  await phoneWelcome.waitForFunction(()=>document.querySelector('.panel-left')
    .getBoundingClientRect().right<=1,{timeout:3000});
  await phoneWelcome.screenshot({path:join(output,'mobile-return-from-desktop-status-docked.png'),fullPage:true});
  await phoneWelcome.close();
  // Even a sprawling hand-placed project must Fit *in full* on a phone.
  // The historical 20% minimum silently cropped remote parts while the UI
  // claimed to show the whole circuit. Focus/Find provide readable details.
  const wideContext=await browser.createBrowserContext();
  const widePhone=await wideContext.newPage();
  await widePhone.setViewport({width:375,height:667});
  await widePhone.goto(base,{waitUntil:'networkidle0'});
  await widePhone.waitForFunction(()=>Boolean(window.CircuitAtlas)&&
    document.querySelector('main').classList.contains('canvas-focused'));
  const wideBefore=await widePhone.evaluate(()=>{
    const documentData=window.CircuitAtlas.getDocument();
    documentData.components.push({id:'remote-led',type:'led',x:3700,y:170,label:'Remote LED'});
    window.CircuitAtlas.loadDocument(documentData);
    return JSON.stringify(window.CircuitAtlas.getDocument());
  });
  await widePhone.click('#zoom-fit'); // focus Fit -> Read; use direct fit instead below
  await widePhone.click('#zoom-fit'); // Read -> whole-circuit Fit
  await widePhone.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const wideOverview=await widePhone.evaluate(()=>{
    const viewport=document.querySelector('#viewport').getBoundingClientRect();
    const drawing=document.querySelector('#drawing').getBoundingClientRect();
    return {zoom:Number.parseInt(document.querySelector('#zoom-label').textContent,10),
      viewport:viewport.toJSON(),drawing:drawing.toJSON(),
      documentWidth:document.documentElement.scrollWidth};
  });
  assert(wideOverview.zoom<20,'Wide mobile circuit needs a true sub-20% Fit');
  assert(wideOverview.drawing.left>=wideOverview.viewport.left-1&&
    wideOverview.drawing.right<=wideOverview.viewport.right+1&&
    wideOverview.drawing.top>=wideOverview.viewport.top-1&&
    wideOverview.drawing.bottom<=wideOverview.viewport.bottom+1,
    'Fit must contain entire wide SVG, not crop distant components');
  assert(wideOverview.documentWidth<=375,'Wide Fit must not create horizontal page scrolling');
  assert.equal(JSON.stringify(await widePhone.evaluate(()=>window.CircuitAtlas.getDocument())),
    wideBefore,'Fit must never alter actual artwork, component placement or connections');
  await widePhone.screenshot({path:join(output,'mobile-wide-circuit-true-fit.png'),fullPage:true});
  await widePhone.click('#part-locator-toggle');
  await widePhone.click('[data-part-ref="remote-led"]');
  // Component navigation waits for two animation frames while the phone's
  // scroll container settles. Assert after the real zoom, not on the old label.
  await widePhone.waitForFunction(()=>Number.parseInt(
    document.querySelector('#zoom-label').textContent,10)>=160,{timeout:5000});
  const remoteZoom=Number.parseInt(await widePhone.$eval('#zoom-label',el=>el.textContent),10);
  assert(remoteZoom>=160,'Find must recover legible hardware after a sub-20% overview');
  const remoteDock=await widePhone.evaluate(()=>{
    const drawing=document.querySelector('#drawing').getBoundingClientRect();
    const status=document.querySelector('#status').getBoundingClientRect();
    return {reading:document.querySelector('main').classList.contains('canvas-reading'),
      noOverlap:status.top>=drawing.bottom-1};
  });
  assert(remoteDock.reading&&remoteDock.noOverlap,
    'Find close-up must not superimpose status on hardware either');
  await widePhone.screenshot({path:join(output,'mobile-wide-circuit-remote-detail.png'),fullPage:true});
  await wideContext.close();
  // A circuit whose behavior Sketch cannot prove still needs truthful, usable
  // navigation at 375px. Describe exact physical wire endpoints instead of
  // hallucinating an LED chain or leaving the lower overview completely blank.
  // Isolation is essential: loadDocument persists drafts to localStorage, and
  // later editor tests deliberately reload their own existing saved project.
  const directContext=await browser.createBrowserContext();
  const directPhone=await directContext.newPage();
  await directPhone.setViewport({width:375,height:667});
  await directPhone.goto(base,{waitUntil:'networkidle0'});
  await directPhone.waitForFunction(()=>Boolean(window.CircuitAtlas));
  const directBefore=await directPhone.evaluate(()=>{
    const doc=window.CircuitAtlas.getDocument();
    doc.components=doc.components.filter(part=>['board','r1'].includes(part.id));
    doc.connections=doc.connections.filter(wire=>
      wire.from.component==='board'&&wire.to.component==='r1');
    if(doc.connections.length!==1)throw Error('Missing documented Uno D3 to resistor test wire');
    window.CircuitAtlas.loadDocument(doc);
    return JSON.stringify(doc);
  });
  await directPhone.waitForFunction(()=>{
    const rows=document.querySelectorAll('#overview-wiring .overview-row[data-path-kind="wire"]');
    return rows.length===1&&!document.querySelector('#overview-wiring').hidden;
  },{timeout:5000});
  const directOverview=await directPhone.evaluate(()=>{
    const map=document.querySelector('#overview-wiring');
    const row=map.querySelector('.overview-row');
    const frame=map.getBoundingClientRect();
    const status=document.querySelector('#status').getBoundingClientRect();
    const physical=document.querySelector('#drawing').getBoundingClientRect();
    return {title:map.querySelector('.overview-heading')?.textContent,
      text:row?.textContent,kind:row?.dataset.pathKind,
      targets:[...row.querySelectorAll('[data-overview-target]')].map(b=>b.dataset.overviewTarget),
      left:frame.left,right:frame.right,top:frame.top,bottom:frame.bottom,
      statusTop:status.top,physicalBottom:physical.bottom,
      documentWidth:document.documentElement.scrollWidth,
      exportContainsMap:window.CircuitAtlas.exportSVG().includes('Direct wires')};
  });
  assert.equal(directOverview.kind,'wire');
  assert.match(directOverview.title,/Direct wires.*no circuit behavior inferred/);
  assert.match(directOverview.text,/Arduino Uno Rev3.*D3.*R1.*2/,
    'Read the real Uno D3 terminal and resistor pin 2, not an invented series LED path');
  assert.deepEqual(directOverview.targets,['board','r1']);
  assert(directOverview.left>=0&&directOverview.right<=375&&directOverview.documentWidth<=375,
    'Literal wire navigation must not cause phone horizontal overflow');
  assert(directOverview.top>=directOverview.physicalBottom+2&&
    directOverview.bottom<=directOverview.statusTop-2,
    'Unrecognized circuit helper must not cover genuine Uno artwork or live status');
  assert.equal(directOverview.exportContainsMap,false,
    'Mobile wire navigation must not enter exported vector geometry');
  await directPhone.screenshot({path:join(output,'mobile-generic-direct-wires.png'),fullPage:true});
  await directPhone.click('#overview-wiring [data-overview-target="r1"]');
  await directPhone.waitForFunction(()=>parseInt(document.querySelector('#zoom-label').textContent,10)>=100);
  assert.equal(JSON.stringify(await directPhone.evaluate(()=>window.CircuitAtlas.getDocument())),
    directBefore,'Navigating an arbitrary actual wire must preserve its original pins and components');
  await directPhone.screenshot({path:join(output,'mobile-generic-wire-resistor-detail.png'),fullPage:true});
  await directContext.close();
  // A user who intentionally chose New must never get the sample put back on
  // refresh. The persisted empty draft is distinguishable from missing storage.
  await page.evaluate(()=>localStorage.setItem('circuit-atlas',JSON.stringify({
    version:1,components:[],connections:[]
  })));
  await page.reload({waitUntil:'networkidle0'});
  await page.waitForFunction(()=>Boolean(window.CircuitAtlas));
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.getDocument().components.length),0,
    'Do not silently replace an intentionally empty saved project');
  await page.setViewport({width:1440,height:920});
  const visibleRegistryCount=await page.evaluate(()=>Object.keys(window.CircuitAtlas.getRegistry().components).length);
  assert.equal(await page.evaluate(()=>document.querySelectorAll('.part-btn').length),visibleRegistryCount-3,
    'Only source-verified Uno and pitch-calibrated breadboards must be offered for new projects');
  const previews=await page.evaluate(()=>[...document.querySelectorAll('.part-btn')].map(button=>{
    const thumb=button.querySelector('.part-icon svg');
    return {id:button.dataset.add,present:!!thumb,shapes:thumb?.children.length,
      viewBox:thumb?.getAttribute('viewBox'),external:!!thumb?.querySelector('image,foreignObject,script')};
  }));
  assert.equal(previews.length,visibleRegistryCount-3);
  assert(!previews.some(preview=>preview.id==='uno'),'Never offer the misleading legacy Uno icon');
  assert(!previews.some(preview=>['breadboard','breadboard-half'].includes(preview.id)),
    'Never offer conceptual-scale breadboards to new projects');
  assert(previews.some(preview=>preview.id==='breadboard-254')&&
    previews.some(preview=>preview.id==='breadboard-half-254'),
    'Calibrated physical breadboards must appear in the new-parts catalog');
  assert(previews.some(preview=>preview.id==='uno-r3-populated'),'Source-verified Uno remains available');
  assert.equal(await page.$eval('#library .category',el=>el.textContent),'Boards',
    'Official boards must appear before the component catalog');
  assert.equal(await page.$eval('#library .part-btn',el=>el.dataset.add),'uno-r3-populated',
    'The first new board should be the documented Uno Rev3, not a simulated icon');
  for(const preview of previews){
    assert(preview.present&&preview.shapes>0,'Every part needs an actual vector thumbnail: '+preview.id);
    assert(!preview.external,'Library thumbnails must use safe, offline vector shapes');
  }
  // The manufacturer-derived drawing must be recognizable when choosing a
  // board, not a 52x46px approximation hidden behind optional footprint ads.
  const boardPickers=await page.evaluate(()=>['uno-r3-populated','nano-populated'].map(id=>{
    const button=document.querySelector('[data-add="'+id+'"]');
    const image=button.querySelector('.part-icon');
    const svg=image.querySelector('svg');
    const rect=image.getBoundingClientRect();
    return {id,official:button.classList.contains('board-card'),
      width:rect.width,height:rect.height,paths:svg.querySelectorAll('path').length,
      provenance:button.querySelector('.board-provenance')?.textContent||''};
  }));
  for(const picker of boardPickers){
    assert(picker.official&&picker.width>=155&&picker.height>=120,
      'Official populated boards need meaningful physical artwork previews: '+picker.id);
    assert(picker.paths>50,'Board picker must draw the original source vector paths: '+picker.id);
    assert.match(picker.provenance,/USB (left|top).*verified/i,
      'The card must disclose correct connector orientation and pin provenance');
  }
  assert.equal(await page.$eval('.optional-library-pack',el=>el.open),false,
    'Optional PCB footprints must not displace the official boards on first visit');
  await page.screenshot({path:join(output,'desktop-large-source-board-picker.png'),fullPage:true});
  const pickerPhone=await browser.newPage();
  await pickerPhone.setViewport({width:375,height:667});
  await pickerPhone.goto(base,{waitUntil:'networkidle0'});
  await pickerPhone.waitForFunction(()=>Boolean(window.CircuitAtlas));
  await pickerPhone.click('#toggle-library');
  await pickerPhone.waitForFunction(()=>{
    const p=document.querySelector('#library-panel').getBoundingClientRect();
    return p.left>=-1&&p.right>=200;
  });
  const phoneBoardCard=await pickerPhone.evaluate(()=>{
    const panel=document.querySelector('#library-panel').getBoundingClientRect();
    const button=document.querySelector('[data-add="uno-r3-populated"]');
    const card=button.getBoundingClientRect();
    const image=button.querySelector('.part-icon').getBoundingClientRect();
    const icon=button.querySelector('.part-icon svg');
    return {panel:panel.toJSON(),card:card.toJSON(),image:image.toJSON(),
      pathCount:icon.querySelectorAll('path').length,
      optionalOpen:document.querySelector('.optional-library-pack').open,
      scrollWidth:document.querySelector('#library-panel').scrollWidth,
      clientWidth:document.querySelector('#library-panel').clientWidth};
  });
  assert(phoneBoardCard.card.left>=phoneBoardCard.panel.left-1 &&
    phoneBoardCard.card.right<=phoneBoardCard.panel.right+1,
    'Official Uno selection card must fit a 375px iPhone drawer');
  assert(phoneBoardCard.image.width>180&&phoneBoardCard.image.height>=120,
    'Make the USB and header layout visible in a source-authentic iPhone preview');
  assert(phoneBoardCard.pathCount>100&&!phoneBoardCard.optionalOpen,
    'The first visible mobile choice must be the real Uno, not optional footprints');
  assert(phoneBoardCard.scrollWidth<=phoneBoardCard.clientWidth+1,
    'Board selection must not create horizontal overflow in the mobile drawer');
  await pickerPhone.screenshot({path:join(output,'mobile-375-source-board-picker.png'),fullPage:true});
  const beforePickerTap=await pickerPhone.evaluate(()=>
    window.CircuitAtlas.getDocument().components.length);
  await pickerPhone.click('[data-add="uno-r3-populated"]');
  const selectedFromPicker=await pickerPhone.evaluate(()=>({
    parts:window.CircuitAtlas.getDocument().components,
    open:document.querySelector('#library-panel').classList.contains('open')
  }));
  assert.equal(selectedFromPicker.parts.length,beforePickerTap+1);
  assert.equal(selectedFromPicker.parts.at(-1).type,'uno-r3-populated',
    'Tapping the recognizable artwork must add the official electrical part');
  assert.equal(selectedFromPicker.open,false,
    'Choosing the correct board must return to the circuit');
  await pickerPhone.close();
  // Real-browser regression: new parts must respect their registered sizes.
  for(const type of ['uno-r3-populated','led','resistor'])
    await page.click('[data-add="'+type+'"]');
  const placed=await page.evaluate(()=>{
    const parts=window.CircuitAtlas.getDocument().components;
    const definitions=window.CircuitAtlas.getRegistry().components;
    return parts.map(part=>({id:part.id,x:part.x,y:part.y,
      w:definitions[part.type].size.w,h:definitions[part.type].size.h}));
  });
  for(let i=0;i<placed.length;i++)for(let j=0;j<i;j++) {
    const a=placed[i],b=placed[j];
    assert(a.x>=b.x+b.w||b.x>=a.x+a.w||a.y>=b.y+b.h||b.y>=a.y+a.h,
      'Newly inserted component geometry must not overlap');
  }
  const beforeNudge=placed.at(-1);
  await page.keyboard.down('Shift');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.up('Shift');
  const afterNudge=await page.evaluate(()=>window.CircuitAtlas.getDocument().components.at(-1).x);
  assert.equal(afterNudge,beforeNudge.x+10,'Shift+Arrow must move the selected part ten units');
  await page.screenshot({path:join(output,'spaced-components.png'),fullPage:true});
  // Old saved projects must not remain stuck with a falsely shaped Uno.
  // Check the upgrade control and its hit target on an actual narrow browser.
  await page.evaluate(()=>window.CircuitAtlas.loadDocument({
    version:1,
    components:[{id:'board',type:'uno',x:80,y:100,label:'Arduino Uno'},
      {id:'lamp',type:'led',x:490,y:170}],
    connections:[{from:{component:'board',pin:'D13'},
      to:{component:'lamp',pin:'A'},color:'#c45138'}]
  }));
  await page.setViewport({width:375,height:667});
  const visibleUpgrade=await page.evaluate(()=>{
    const note=document.querySelector('#legacy-notice');
    const button=document.querySelector('#legacy-upgrade'),r=button.getBoundingClientRect();
    return {visible:!note.hidden,disabled:button.disabled,
      width:r.width,left:r.left,right:r.right,
      hit:document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2)?.closest('#legacy-upgrade')===button};
  });
  assert(visibleUpgrade.visible&&!visibleUpgrade.disabled&&visibleUpgrade.hit,
    'Saved old Uno must expose a tappable migration action at 375px');
  assert(visibleUpgrade.right<=375&&visibleUpgrade.left>=0,'Upgrade control must fit screen');
  await page.screenshot({path:join(output,'mobile-legacy-board-before.png'),fullPage:true});
  await page.click('#legacy-upgrade');
  const upgraded=await page.evaluate(()=>({
    document:window.CircuitAtlas.getDocument(),
    warningHidden:document.querySelector('#legacy-notice').hidden,
    vectorShapes:document.querySelectorAll('[data-part-id="board"] path').length,
    portable:window.CircuitAtlas.exportSVG()
  }));
  assert.equal(upgraded.document.components[0].type,'uno-r3-populated');
  assert.equal(upgraded.document.connections[0].from.pin,'connector56');
  assert.equal(upgraded.document.connections[0].to.pin,'A');
  assert(upgraded.document.components[1].x>490,'Move the neighboring part out of the large board geometry');
  assert(upgraded.warningHidden,'Old-board warning should disappear once converted');
  assert(upgraded.vectorShapes>100,'Use actual populated official vector artwork, not a new rectangle');
  assert(upgraded.portable.includes('uno-r3-populated')&&upgraded.portable.includes('connector56'),
    'Export must retain the official art and machine-readable remapped pins');
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.validate(window.CircuitAtlas.getDocument())),[]);
  await page.screenshot({path:join(output,'mobile-legacy-board-upgraded.png'),fullPage:true});
  await page.click('#undo');
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.getDocument().components[0].type),'uno',
    'Undo must restore the exact old board and its contact identities');
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.getDocument().connections[0].from.pin),'D13');
  await page.click('#redo');
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.getDocument().components[0].type),'uno-r3-populated');
  // Reopening a saved old Fritzing import cannot guess which GND header was
  // originally connected: its previous 22-pin Uno erased physical socket IDs.
  // Recover them only from the SAME recorded source, with an undoable import.
  const legacyFritzingPhone=await browser.newPage();
  await legacyFritzingPhone.setViewport({width:375,height:667});
  await legacyFritzingPhone.goto(base,{waitUntil:'networkidle0'});
  await legacyFritzingPhone.waitForFunction(()=>Boolean(window.CircuitAtlas));
  const historicalSource=readFileSync(join(root,'examples/fritzing-uno-leds.fz'),'utf8');
  const priorImport=await legacyFritzingPhone.evaluate(raw=>{
    const official=window.CircuitAtlas.importFritzing(raw,'fritzing-uno-leds.fz');
    const saved=structuredClone(official);
    const pads=window.CircuitAtlas.getRegistry().components['uno-r3-populated'].pins;
    const legacyPin=id=>{
      const p=pads.find(pin=>pin.id===id);
      if(p.role==='ground')return 'GND';
      if(p.signal==='5V')return '5V';
      const signal=/^(?:D\d+|A\d+)/.exec(p.signal||'');
      if(!signal)throw Error('No old pin equivalent for '+id);
      return signal[0];
    };
    const board=saved.components.find(part=>part.id==='fz-10');
    board.type='uno';
    for(const wire of saved.connections)
      for(const end of [wire.from,wire.to])
        if(end.component==='fz-10')end.pin=legacyPin(end.pin);
    for(const net of saved.sourceImport.nets)
      for(const end of net.pins)
        if(end.component==='fz-10')end.pin=legacyPin(end.pin);
    const entry=saved.sourceImport.parts.find(part=>part.id==='fz-10');
    entry.registryType='uno';
    delete entry.sourceConnectorToAtlasPin;
    delete entry.representation;
    window.CircuitAtlas.loadDocument(saved);
    return saved;
  },historicalSource);
  const recoveryAction=await legacyFritzingPhone.evaluate(()=>{
    const note=document.querySelector('#legacy-notice');
    const button=document.querySelector('#legacy-reimport');
    const oldButton=document.querySelector('#legacy-upgrade');
    const r=button.getBoundingClientRect();
    return {note:!note.hidden,visible:!button.hidden,oldHidden:oldButton.hidden,
      width:r.width,height:r.height,left:r.left,right:r.right,
      hit:document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2)?.closest('#legacy-reimport')===button,
      screenWidth:document.documentElement.scrollWidth,
      explanation:document.querySelector('#legacy-summary').textContent};
  });
  assert(recoveryAction.note&&recoveryAction.visible&&recoveryAction.oldHidden,
    'Old Fritzing Uno must offer source recovery, never an unsafe guessed conversion');
  assert(recoveryAction.width>=90&&recoveryAction.height>=44&&recoveryAction.hit,
    'Reimport source must be finger-sized and actually clickable');
  assert(recoveryAction.left>=0&&recoveryAction.right<=375&&recoveryAction.screenWidth<=375,
    'Legacy source recovery must fit a 375px phone');
  assert.match(recoveryAction.explanation,/lost physical header IDs/);
  // A deprecated rectangular Uno has no authenticated physical header
  // positions. The new direct-wire tour must not turn its saved logical D/GND
  // names into claims about actual Arduino socket positions.
  await legacyFritzingPhone.$eval('#zoom-focus',button=>{
    if(button.textContent==='Read')button.click();
  });
  await legacyFritzingPhone.waitForFunction(()=>
    document.querySelector('#zoom-focus').textContent==='Pins');
  assert(await legacyFritzingPhone.$eval('#trace-next',button=>button.hidden),
    'Do not trace invented physical pin positions on the legacy conceptual Uno');
  await legacyFritzingPhone.$eval('#zoom-focus',button=>button.click());
  await legacyFritzingPhone.waitForFunction(()=>
    document.querySelector('#zoom-focus').textContent==='Read');
  await legacyFritzingPhone.screenshot({
    path:join(output,'mobile-375-old-fritzing-needs-source.png'),fullPage:true});
  await legacyFritzingPhone.click('#legacy-reimport');
  const wrongPath=join(root,'examples/fritzing-buttons.fz');
  await (await legacyFritzingPhone.$('#file')).uploadFile(wrongPath);
  await legacyFritzingPhone.waitForFunction(()=>
    /Import failed:/.test(document.querySelector('#status')?.textContent||''),{timeout:5000});
  assert.deepEqual(await legacyFritzingPhone.evaluate(()=>window.CircuitAtlas.getDocument()),
    priorImport,'Wrong source must never alter the saved electrical graph');
  await legacyFritzingPhone.click('#legacy-reimport');
  legacyFritzingPhone.once('dialog',dialog=>dialog.accept());
  await (await legacyFritzingPhone.$('#file')).uploadFile(
    join(root,'examples/fritzing-uno-leds.fz'));
  await legacyFritzingPhone.waitForFunction(()=>
    window.CircuitAtlas.getDocument().components.some(part=>
      part.id==='fz-10'&&part.type==='uno-r3-populated'),{timeout:12000});
  const recovered=await legacyFritzingPhone.evaluate(()=>{
    const doc=window.CircuitAtlas.getDocument();
    const pins=doc.sourceImport.nets.flatMap(net=>net.pins)
      .filter(end=>end.component==='fz-10').map(end=>end.pin);
    return {doc,pins,
      oldNoticeHidden:document.querySelector('#legacy-notice').hidden,
      pathCount:document.querySelectorAll('[data-part-id="fz-10"] path').length,
      pageWidth:document.documentElement.scrollWidth,
      boardRect:document.querySelector('[data-part-id="fz-10"]').getBoundingClientRect().toJSON(),
      problems:window.CircuitAtlas.validate(doc),
      routesBlocked:window.CircuitAtlas.inspectRoutes().filter(route=>!route.routed).length};
  });
  assert.deepEqual(recovered.problems,[]);
  assert.equal(recovered.routesBlocked,0);
  assert.equal(recovered.oldNoticeHidden,true);
  assert(recovered.pins.includes('connector88')&&recovered.pins.includes('connector89')&&
    recovered.pins.includes('connector64')&&recovered.pins.includes('connector66'),
    'Fritzing reimport must retain exact distinct physical power/ground and D-pin identities');
  assert(recovered.pathCount>100,'Reimported board must draw original populated official paths');
  assert(recovered.pageWidth<=375,'Reimport must avoid page-wide mobile overflow');
  assert.deepEqual(recovered.doc.sourceImport.sourceWires,priorImport.sourceImport.sourceWires);
  assert.equal(recovered.doc.sourceImport.filename,priorImport.sourceImport.filename);
  await legacyFritzingPhone.screenshot({
    path:join(output,'mobile-375-legacy-fritzing-reimported.png'),fullPage:true});
  await legacyFritzingPhone.$eval('#undo',button=>button.click());
  assert.deepEqual(await legacyFritzingPhone.evaluate(()=>window.CircuitAtlas.getDocument()),
    priorImport,'Undo must restore the exact saved old-import diagram');
  await legacyFritzingPhone.close();
  await page.setViewport({width:1440,height:920});
  await page.click('#example');
  // A three-component draft already exists. Wait for the example wires.
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().connections.length===3);
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.getDocument().connections.length),3);
  const gridMatchesCamera=await page.evaluate(()=>{
    const drawing=document.querySelector('#drawing');
    const grid=drawing.querySelector('[data-ui="grid"]');
    const bounds=drawing.viewBox.baseVal;
    return ['x','y','width','height'].every((attr,i)=>
      Number(grid.getAttribute(attr))===[bounds.x,bounds.y,bounds.width,bounds.height][i]);
  });
  assert(gridMatchesCamera,'Editor grid must cover the fitted drawing');
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.diagnostics().length),0);
  const desktopLayout=await page.evaluate(()=>{
    const v=document.querySelector('#viewport'),s=document.querySelector('#drawing');
    return {viewportWidth:v.clientWidth,viewportHeight:v.clientHeight,
      drawingWidth:s.getBoundingClientRect().width,drawingHeight:s.getBoundingClientRect().height,
      zoom:document.querySelector('#zoom-label').textContent};
  });
  console.log('Desktop fit measurements:',JSON.stringify(desktopLayout));
  assert(desktopLayout.drawingWidth>500,'Desktop Fit should show a readable circuit, not a tiny thumbnail');
  // Select an electrical net and verify that all its pins, including
  // implicit breadboard connections, receive editor-only highlighting.
  const netCount=await page.evaluate(()=>window.CircuitAtlas.netlist().nets.length);
  assert(netCount>0,'Example must expose connected electrical nets');
  assert.equal(await page.evaluate(()=>document.querySelectorAll('.net-row').length),netCount);
  await page.click('.net-row');
  const selectedNet=await page.evaluate(()=>{
    const nets=window.CircuitAtlas.netlist().nets;
    const highlighted=document.querySelectorAll('[data-ui="net-highlight"]').length;
    return {highlighted,pins:nets[0].members.length,pressed:document.querySelector('.net-row').getAttribute('aria-pressed')};
  });
  assert.equal(selectedNet.highlighted,selectedNet.pins,'All endpoints in the selected net must be highlighted');
  assert.equal(selectedNet.pressed,'true');
  await page.screenshot({path:join(output,'connectivity.png'),fullPage:true});
  const afterConnectivityShot=await page.$eval('#zoom-label',el=>el.textContent);
  console.log('Zoom after connectivity screenshot:',afterConnectivityShot);
  assert(parseInt(afterConnectivityShot,10)>=20,'Capturing a screenshot must not shrink the editor');
  const highlightedSvg=await page.evaluate(()=>window.CircuitAtlas.exportSVG());
  assert(!highlightedSvg.includes('net-highlight'),'Electrical net selection must not contaminate exported artwork');
  await page.click('.net-row');
  const zoomAfterClearingNet=await page.$eval('#zoom-label',el=>el.textContent);
  console.log('Zoom after clearing selected net:',zoomAfterClearingNet);
  assert.equal(zoomAfterClearingNet,afterConnectivityShot,'Clearing a net highlight must preserve canvas scale');
  assert.equal(await page.evaluate(()=>document.querySelectorAll('[data-ui="net-highlight"]').length),0);
  const svg=await page.evaluate(()=>window.CircuitAtlas.exportSVG());
  assert(svg.startsWith('<svg'));
  assert(await page.evaluate(()=>window.CircuitAtlas.getDocument().components[0].type==='uno-r3-populated'),
    'Example must use the source-verified Uno Rev3 rather than the conceptual icon');
  assert((svg.match(/<path /g)||[]).length>50,'Official Uno example must contain actual vector artwork');
  assert(!svg.includes('data-ui'));
  assert(!svg.includes('<image'));
  assert(svg.includes('circuit-atlas-provenance'));
  assert(svg.includes('circuit-atlas-document'),'Reversible SVG must carry source diagram metadata');
  const originalDiagram=await page.evaluate(()=>window.CircuitAtlas.getDocument());
  const saved=join(output,'roundtrip.svg');
  writeFileSync(saved,svg);
  const restoredPython=JSON.parse(execFileSync('python3',
    [join(root,'tools/circuit_atlas.py'),'extract',saved],{encoding:'utf8'}));
  assert.deepEqual(restoredPython,originalDiagram,
    'Python must recover exactly the diagram exported by the browser');
  // The current example is now composed with the official board. Keep the
  // historical fixture separately for backward-compatibility tests.
  const composedSource=join(output,'current-example.json');
  writeFileSync(composedSource,JSON.stringify(originalDiagram));
  const pythonSvg=execFileSync('python3',
    [join(root,'tools/circuit_atlas.py'),'render',composedSource],
    {encoding:'utf8'});
  const restoredBrowser=await page.evaluate(text=>window.CircuitAtlas.recoverSVG(text),pythonSvg);
  assert.deepEqual(restoredBrowser,originalDiagram,
    'Browser must recover exactly the diagram exported by Python');
  const unsafeSvg=svg.replace('id="circuit-atlas-document"','id="external-svg"');
  const rejects=await page.evaluate(source=>{
    try{window.CircuitAtlas.recoverSVG(source);return false;}catch{return true;}
  },unsafeSvg);
  assert(rejects,'Arbitrary SVG must not masquerade as an editable circuit');
  const doctypeRejects=await page.evaluate(source=>{
    try{window.CircuitAtlas.recoverSVG('<!DOCTYPE svg>'+source);return false;}catch{return true;}
  },svg);
  assert(doctypeRejects,'SVG importer must refuse DTD declarations');
  const alteredGeometry=await page.evaluate(source=>{
    const xml=new DOMParser().parseFromString(source,'image/svg+xml');
    const metadata=xml.getElementById('circuit-atlas-document');
    const content=JSON.parse(metadata.textContent);
    const firstPart=Object.keys(content.connectorGeometry)[0];
    content.connectorGeometry[firstPart][0][1]+=2;
    metadata.textContent=JSON.stringify(content);
    try{window.CircuitAtlas.recoverSVG(new XMLSerializer().serializeToString(xml));return false;}catch{return true;}
  },svg);
  assert(alteredGeometry,'Connector drift must be detected before importing a circuit');
  const semanticChecks=await page.evaluate(source=>{
    const editEnvelope=mutate=>{
      const xml=new DOMParser().parseFromString(source,'image/svg+xml');
      const meta=xml.getElementById('circuit-atlas-document');
      const data=JSON.parse(meta.textContent);
      mutate(data);
      meta.textContent=JSON.stringify(data);
      try{window.CircuitAtlas.recoverSVG(new XMLSerializer().serializeToString(xml));return 'accepted';}
      catch(e){return String(e.message);}
    };
    const meta=new DOMParser().parseFromString(source,'image/svg+xml')
      .getElementById('circuit-atlas-document');
    const original=JSON.parse(meta.textContent);
    const kind=Object.keys(original.componentContracts)[0];
    return {
      version:original.envelopeVersion,
      license:editEnvelope(d=>{d.componentContracts[kind].artwork.license='FAKE-CLEARANCE';}),
      bus:editEnvelope(d=>{d.componentContracts[kind].conductiveNets.push(['EXTRA','BUS']);}),
      role:editEnvelope(d=>{d.componentContracts[kind].pinSemantics[0][1]='MOVED-SIGNAL';}),
      legacy:editEnvelope(d=>{d.envelopeVersion=1;delete d.componentContracts;})
    };
  },svg);
  assert.equal(semanticChecks.version,2,'New SVG files need version-two semantic manifests');
  for(const key of ['license','bus','role'])
    assert.match(semanticChecks[key],/Component definitions differ/,
      'Changed '+key+' must not silently alter the imported circuit');
  assert.equal(semanticChecks.legacy,'accepted',
    'Historic version-one SVG exports must remain readable');
  // Exercise the visible Open control with a real file input, not merely a helper.
  await page.evaluate(()=>window.CircuitAtlas.loadDocument({version:1,components:[],connections:[]}));
  const input=await page.$('#file');
  await input.uploadFile(saved);
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().components.length===3);
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),originalDiagram);
  assert.match(await page.$eval('#status',el=>el.textContent),/Circuit restored from SVG/);
  await page.screenshot({path:join(output,'svg-reopened.png'),fullPage:true});
  await page.screenshot({path:join(output,'desktop.png'),fullPage:true});
  await page.click('#populated-board-demo');
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().components[0]?.id==='uno-populated');
   assert.match(await page.$eval('#status',el=>el.textContent),/official Arduino vector art, with 32 KiCad-verified shield pads/);
  const populated=await page.evaluate(()=>{
    const board=window.CircuitAtlas.getRegistry().components['uno-r3-populated'];
    const drawing=window.CircuitAtlas.exportSVG();
    return {pins:board.pins.length,shapes:board.art.length,buses:board.nets.length,
      rendered:document.querySelectorAll('#parts [data-part-id="uno-populated"] path, #parts [data-part-id="uno-populated"] circle, #parts [data-part-id="uno-populated"] rect, #parts [data-part-id="uno-populated"] polygon, #parts [data-part-id="uno-populated"] text').length,
      attribution:drawing.includes('CC-BY-SA-4.0') && drawing.includes('Arduino official UNO R3 documentation vector') && !drawing.includes('permission-unresolved'),
      portable:!/<image|<foreignObject|xlink:href/i.test(drawing)};
  });
  assert.deepEqual([populated.pins,populated.shapes,populated.buses],[44,234,8]);
  assert(populated.rendered>=234 && populated.attribution && populated.portable,
    'Populated-board gallery must render all editable, attributed vector geometry offline');
  await page.screenshot({path:join(output,'populated-uno-r3.png'),fullPage:true});
  await page.click('#populated-nano-demo');
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().components[0]?.type==='nano-populated');
  const nanoPopulated=await page.evaluate(()=>{
    const component=window.CircuitAtlas.getRegistry().components['nano-populated'];
    const out=window.CircuitAtlas.exportSVG();
    return {pins:component.pins.length,shapes:component.art.length,
      painted:document.querySelectorAll('#parts [data-part-id="nano-populated"] path, #parts [data-part-id="nano-populated"] text').length,
      license:out.includes('Arduino official Nano documentation vector') && out.includes('CC-BY-SA-4.0'),
      portable:!/<image|<foreignObject|xlink:href/i.test(out),
      version:JSON.parse(new DOMParser().parseFromString(out,'image/svg+xml')
        .getElementById('circuit-atlas-document').textContent).envelopeVersion};
  });
  assert.deepEqual([nanoPopulated.pins,nanoPopulated.shapes],[30,125]);
  assert(nanoPopulated.painted>=125 && nanoPopulated.license && nanoPopulated.portable && nanoPopulated.version===2,
    'Nano gallery must use original editable official vectors with license attribution');
  await page.screenshot({path:join(output,'populated-nano.png'),fullPage:true});
  await page.click('#board-footprint-demo');
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().components.length===2 &&
    window.CircuitAtlas.getDocument().components[0].type==='uno-r3-connector');
  const boardGallery=await page.evaluate(()=>{
    const reg=window.CircuitAtlas.getRegistry(),document=window.CircuitAtlas.getDocument();
    const svg=window.CircuitAtlas.exportSVG();
    return {types:document.components.map(c=>c.type),
      counts:document.components.map(c=>reg.components[c.type].pins.length),
      metadata:svg.includes('KiCad official footprint library') && svg.includes('CC-BY-SA-4.0'),
      vectorOnly:!/<image|<foreignObject/i.test(svg),
      scale:reg.components['nano-connector'].pins[1].y-reg.components['nano-connector'].pins[0].y};
  });
  assert.deepEqual(boardGallery.types,['uno-r3-connector','nano-connector']);
  assert.deepEqual(boardGallery.counts,[32,30]);
  assert(boardGallery.metadata&&boardGallery.vectorOnly,'Board exports must embed licensed, self-contained vectors');
  assert(Math.abs(boardGallery.scale-35.56)<.001,'Nano connector must retain 2.54 mm physical pitch');
  const nanoSignal=await page.evaluate(()=>{
    const p=window.CircuitAtlas.getRegistry().components['nano-connector'].pins;
    return p.find(x=>x.id==='27').signal;
  });
  assert.equal(nanoSignal,'+5V','Nano pad 27 must map to +5V from the pinned KiCad symbol');
  const physicalDiagnostic=await page.evaluate(()=>{
    window.CircuitAtlas.loadDocument({version:1,
      components:[{id:'physical',type:'nano-connector',x:40,y:40}],
      connections:[{from:{component:'physical',pin:'27'},to:{component:'physical',pin:'4'}}]
    });
    return window.CircuitAtlas.diagnostics().map(d=>d.message);
  });
  assert(physicalDiagnostic.some(m=>m.includes('Power short')),
    'Direct short through physical Arduino numbered pads must be detected');
  await page.click('#board-footprint-demo');
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().components[0].id==='uno-outline');
  await page.click('#parts [data-part-id="nano-outline"] rect');
  assert(await page.$('#pin-search'),'Dense boards should offer pin search');
  await page.type('#pin-search','A4');
  let found=await page.$$eval('#inspect-pin option',options=>options.map(o=>o.value));
  assert.deepEqual(found,['23'],'Signal aliases should find the correct physical Nano pad');
  await page.select('#inspect-pin','23');
  await page.$eval('#pin-search',el=>{el.value='D1';el.dispatchEvent(new Event('input',{bubbles:true}));});
  found=await page.$$eval('#inspect-pin option',options=>options.map(o=>o.value));
  assert.deepEqual(found,['1'],'D1 must not select D10 or D11');
  await page.$eval('#pin-search',el=>{el.value='nonsense';el.dispatchEvent(new Event('input',{bubbles:true}));});
  assert(await page.$eval('#connect-pin',el=>el.disabled),'No-match must disable wire creation');
  await page.$eval('#pin-search',el=>{el.value='';el.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal(await page.$eval('#inspect-pin',el=>el.options.length),30);
  assert.equal(await page.$eval('#connect-pin',el=>el.disabled),false);
  await page.select('#inspect-pin','27');
  const preview=await page.evaluate(()=>({
    selected:document.querySelector('#inspect-pin')?.selectedOptions[0]?.textContent,
    highlighted:document.querySelectorAll('[data-ui="pin-preview"]').length,
    vectorShapes:document.querySelectorAll('.inspector-preview svg rect, .inspector-preview svg circle, .inspector-preview svg path, .inspector-preview svg line, .inspector-preview svg text, .inspector-preview svg ellipse, .inspector-preview svg polygon, .inspector-preview svg polyline').length,
    shownPin:document.querySelector('.inspector-preview [data-preview-pin]')?.getAttribute('cy'),
    expectedPin:window.CircuitAtlas.getRegistry().components['nano-connector'].pins.find(p=>p.id==='27').y,
    caption:document.querySelector('.inspector-preview-caption')?.textContent,
    external:!!document.querySelector('.inspector-preview image, .inspector-preview foreignObject')
  }));
  assert(preview.selected.includes('+5V') && preview.highlighted===1,
    'Selecting a physical pin must identify its signal and locate its copper pad');
  assert(preview.vectorShapes>20 && !preview.external,
    'Inspector must show substantial original registry vector artwork, not a thumbnail or remote image');
  assert.equal(Number(preview.shownPin),preview.expectedPin,
    'Inspector pin marker must align with the same precisely sourced pad as the canvas');
  assert(preview.caption.includes('+5V') && preview.caption.includes('CC-BY-SA-4.0'),
    'Preview must display the active signal and its artwork license');
  await page.screenshot({path:join(output,'arduino-mechanical-footprints.png'),fullPage:true});
  await page.click('#footprint-demo');
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().components.length===9);
  const footprintTypes=await page.evaluate(()=>window.CircuitAtlas.getDocument().components.map(c=>c.type));
  assert.deepEqual(footprintTypes,
    ['dip8','dip14','dip16','soic8','soic14','soic16','to220','r0805','c0805']);
  await page.screenshot({path:join(output,'footprint-library-expanded.png'),fullPage:true});
  await page.click('#example');
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().components.length===3);


  await page.click('[data-add="potentiometer"]');
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.getDocument().components.length),4);
  await page.click('#undo');
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.getDocument().components.length),3);
  await page.click('#redo');
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.getDocument().components.length),4);

  await page.evaluate(()=>window.CircuitAtlas.loadDocument({
    version:1,
    components:[{id:'board',type:'uno',x:80,y:80},{id:'lamp',type:'led',x:490,y:170}],
    connections:[]
  }));
  await page.click('#wire');
  await page.click('[data-part-id="board"] [data-pin="D13"][data-ui="hit"]');
  await page.click('[data-part-id="lamp"] [data-pin="A"][data-ui="hit"]');
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.getDocument().connections.length),1);

  await page.evaluate(()=>window.CircuitAtlas.loadDocument({
    version:1,
    components:[{id:'board',type:'uno',x:40,y:40},{id:'bread',type:'breadboard',x:420,y:150}],
    connections:[
      {from:{component:'board',pin:'5V'},to:{component:'bread',pin:'P1'}},
      {from:{component:'board',pin:'GND'},to:{component:'bread',pin:'P10'}}
    ]
  }));
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.diagnostics()[0].level),'error');
  assert.equal(await page.evaluate(()=>document.querySelectorAll('#diagnostics .warning.error').length),1,
    'Power-short errors need a distinct visual severity');
  // A bare LED directly across a board's 5V/GND rails must warn even
  // though the two terminals are not an electrical short.
  await page.click('#unsafe-led-demo');
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().components.some(c=>c.id==='unprotected-led'));
  assert((await page.evaluate(()=>window.CircuitAtlas.diagnostics()))
    .some(d=>d.level==='warning'&&d.message.includes('current-limiting resistor')));
  assert((await page.evaluate(()=>document.querySelector('#diagnostics').textContent))
    .includes('current-limiting resistor'));
  await page.screenshot({path:join(output,'unsafe-led-diagnostic.png'),fullPage:true});
  await page.click('#rail-conflict-demo');
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().components.some(c=>c.id==='nano'));
  assert((await page.evaluate(()=>window.CircuitAtlas.diagnostics()))
    .some(d=>d.level==='error'&&d.code==='POWER_RAIL_CONFLICT'));
  assert((await page.evaluate(()=>document.querySelector('#diagnostics').textContent))
    .includes('Voltage rail conflict'));
  await page.screenshot({path:join(output,'voltage-rail-conflict.png'),fullPage:true});
  const railIssue=await page.evaluate(()=>window.CircuitAtlas.diagnostics().find(x=>x.code==='POWER_RAIL_CONFLICT'));
  assert.equal(railIssue.endpoints.length,2);
  assert.match(await page.$eval('#diagnostics .issue-locate',n=>n.textContent),/Locate 2 pins/);
  await page.click('#diagnostics .issue-jump');
  assert.equal(await page.$eval('#diagnostics .issue-jump',n=>n.getAttribute('aria-pressed')),'true');
  assert.match(await page.$eval('#diagnostics .issue-locate',n=>n.textContent),/Clear pin highlights/);
  assert.equal(await page.evaluate(()=>document.querySelectorAll('[data-ui="diagnostic-pin"]').length),2);
  await page.screenshot({path:join(output,'focused-rail-conflict.png'),fullPage:true});
  await page.click('#diagnostics .issue-jump');
  assert.equal(await page.evaluate(()=>document.querySelectorAll('[data-ui="diagnostic-pin"]').length),0);
  await page.click('#switch-short-demo');
   await page.waitForFunction(()=>window.CircuitAtlas.getDocument().components.some(c=>c.id==='sw-a'));
   const conditional=await page.evaluate(()=>window.CircuitAtlas.diagnostics());
   assert(conditional.some(d=>d.code==='SWITCH_POWER_SHORT'&&d.message.includes('pressing sw-a and sw-b')));
   assert((await page.$eval('#diagnostics',node=>node.textContent)).includes('Switch-dependent power short'));
   assert.match(await page.$eval('#diagnostics .issue-locate',n=>n.textContent),/Locate 2 pins \+ 2 switches/);
   await page.click('#diagnostics .issue-jump');
   assert.equal(await page.evaluate(()=>document.querySelectorAll('[data-ui="diagnostic-pin"]').length),2);
   assert.equal(await page.evaluate(()=>document.querySelectorAll('[data-ui="diagnostic-switch"]').length),2);
   await page.screenshot({path:join(output,'focused-switch-short.png'),fullPage:true});
   const conditionalSvg=await page.evaluate(()=>window.CircuitAtlas.exportSVG());
   assert(conditionalSvg.includes('sw-a')&&conditionalSvg.includes('sw-b'));
   await page.screenshot({path:join(output,'switch-dependent-short.png'),fullPage:true});
   await page.click('#switch-led-demo');
   await page.waitForFunction(()=>window.CircuitAtlas.getDocument().components.some(c=>c.id==='lamp'));
   const switchedLed=await page.evaluate(()=>window.CircuitAtlas.diagnostics());
   assert(switchedLed.some(d=>d.code==='SWITCH_LED_NO_LIMITING_RESISTOR'&&
     d.message.includes('pressing sw-a and sw-b')));
   assert(!switchedLed.some(d=>d.code==='SWITCH_POWER_SHORT'),
     'The diode must not be mistaken for a conductive rail-to-rail short.');
   const ledSvg=await page.evaluate(()=>window.CircuitAtlas.exportSVG());
   assert(ledSvg.includes('sw-a')&&ledSvg.includes('lamp'));
   assert.equal((await page.evaluate(svg=>window.CircuitAtlas.recoverSVG(svg),ledSvg)).connections.length,4);
   await page.screenshot({path:join(output,'switch-dependent-led-hazard.png'),fullPage:true});
   // The browser must route wires around intervening components, and update
  // them when the obstacle moves. Verify the exported SVG uses the same path.
  await page.click('#routing-demo');
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().components.some(c=>c.id==='protoboard'));
  const routingBefore=await page.evaluate(()=>{
    const wire=window.CircuitAtlas.getDocument().connections[0];
    const route=window.CircuitAtlas.routeWire(wire);
    return {route,path:document.querySelector('#wires [data-wire-index="0"] path').getAttribute('d'),
      exported:window.CircuitAtlas.exportSVG()};
  });
  assert.equal(routingBefore.route.routed,true,'Obstacle-aware routing should find a clear route');
  assert(routingBefore.route.points.length>=5,'Obstacle requires a multi-bend route');
  assert(routingBefore.exported.includes(routingBefore.path),'Editable SVG must retain routed path');
  assert.equal(await page.evaluate(()=>document.querySelectorAll('#wires [data-route-status="blocked"]').length),0);
  await page.screenshot({path:join(output,'routing.png'),fullPage:true});
  await page.evaluate(()=>{
    const doc=window.CircuitAtlas.getDocument();
    doc.components.find(c=>c.id==='protoboard').y=540;
    window.CircuitAtlas.loadDocument(doc);
  });
  const routingAfter=await page.evaluate(()=>{
    const wire=window.CircuitAtlas.getDocument().connections[0];
    return {route:window.CircuitAtlas.routeWire(wire),
      path:document.querySelector('#wires [data-wire-index="0"] path').getAttribute('d')};
  });
  assert.equal(routingAfter.route.routed,true);
  assert.notEqual(routingAfter.path,routingBefore.path,'Wires should recompute when components move');

  // Mandatory bend points are editable on-screen and survive both SVG formats.
  await page.click('#waypoint-demo');
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().connections[0]?.waypoints?.length===1);
  const initialBend=await page.evaluate(()=>{
    const doc=window.CircuitAtlas.getDocument(),route=window.CircuitAtlas.inspectRoutes()[0];
    return {bend:doc.connections[0].waypoints[0],route};
  });
  assert(initialBend.route.routed,'The authored bend must have a clean route');
  assert(initialBend.route.points.some(p=>p.x===initialBend.bend.x&&p.y===initialBend.bend.y),
    'The wire must pass through the required bend, not merely near it');
  await page.evaluate(()=>{
    document.querySelector('#wires [data-wire-index="0"] [data-ui="wire-hit"]')
      .dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerType:'mouse',pointerId:1}));
  });
  assert.equal(await page.evaluate(()=>document.querySelectorAll('[data-ui="waypoint-handle"]').length),1);
  assert.equal(await page.$eval('#add-waypoint',b=>b.textContent),'Add bend point');
  const handleCenter=await page.$eval('[data-ui="waypoint-handle"]',node=>{
    const b=node.getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2};
  });
  await page.mouse.move(handleCenter.x,handleCenter.y);
  await page.mouse.down();
  await page.mouse.move(handleCenter.x+36,handleCenter.y-28,{steps:4});
  await page.mouse.up();
  const movedBend=await page.evaluate(()=>window.CircuitAtlas.getDocument().connections[0].waypoints[0]);
  assert.notDeepEqual(movedBend,initialBend.bend,'Dragging a gold handle changes its stored coordinates');
  assert.equal(await page.evaluate(()=>document.querySelectorAll('[data-ui="waypoint-handle"]').length),1);
  await page.click('#add-waypoint');
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.getDocument().connections[0].waypoints.length),2);
  const savedBends=await page.evaluate(()=>{
    const svg=window.CircuitAtlas.exportSVG();
    return {svg,recovered:window.CircuitAtlas.recoverSVG(svg),
      original:window.CircuitAtlas.getDocument()};
  });
  assert.deepEqual(savedBends.recovered,savedBends.original,'Portable SVG must preserve edited visual bends');
  assert(!savedBends.svg.includes('waypoint-handle'),'Selected bend controls are editor-only, not exported artwork');
  await page.screenshot({path:join(output,'editable-wire-bends.png'),fullPage:true});
  await page.click('#clear-waypoints');
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.getDocument().connections[0].waypoints),undefined);
  const invalidBend=await page.evaluate(()=>{
    const doc=window.CircuitAtlas.getDocument();
    doc.connections[0].waypoints=[{x:Infinity,y:10}];
    return window.CircuitAtlas.validate(doc);
  });
  assert(invalidBend.some(message=>message.includes('waypoints')),'Browser must refuse nonfinite bend points');

  // Parallel fan-out wires should run in separate corridors whenever possible
  // rather than obscuring one another for hundreds of SVG units.
  await page.click('#fanout-demo');
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().components.some(c=>c.id==='source'));
  const fanout=await page.evaluate(()=>{
    const {getDocument,inspectRoutes,exportSVG}=window.CircuitAtlas;
    const d=getDocument(),routes=inspectRoutes();
    const old=d.connections.map((w,i)=>window.CircuitRouting.route(w,d.components,window.CircuitAtlas.getRegistry(),i));
    return {original:window.CircuitRouting.overlapLength(old[1].points,[old[0]]),
      improved:window.CircuitRouting.overlapLength(routes[1].points,[routes[0]]),
      routed:routes.every(r=>r.routed),
      svg:exportSVG(),path:routes[1].path,
      warnings:routes.reduce((total,r)=>total+r.overlaps.length,0),
      diagnostic:document.querySelector('#diagnostics').textContent};
  });
  assert(fanout.routed,'Fan-out corridors should avoid component geometry');
  assert(fanout.improved<fanout.original-100,'Parallel wire overlap must be substantially reduced');
  assert(fanout.svg.includes(fanout.path),'SVG export must use the same separated path');
  assert.equal(fanout.warnings,0,'Unavoidable short shared-pin departure should not be warned about');
  assert(!fanout.diagnostic.includes('overlapping wire segment'));
  await page.screenshot({path:join(output,'fanout-routing.png'),fullPage:true});

  // Crossing lines without a declared endpoint must render with an insulated
  // bridge. The jump is vector geometry and survives standalone SVG export.
  await page.click('#bridges-demo');
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().components.length===4);
  const bridgeTest=await page.evaluate(()=>{
    const routes=window.CircuitAtlas.inspectRoutes();
    return {bridges:routes.reduce((n,route)=>n+route.bridges.length,0),
      overlapCount:routes.reduce((n,route)=>n+route.overlaps.length,0),
      path:routes[1].path,svg:window.CircuitAtlas.exportSVG(),
      annotations:document.querySelector('#diagnostics').textContent};
  });
  assert.equal(bridgeTest.bridges,1,'Perpendicular crossing needs an insulated wire arc');
  assert.equal(bridgeTest.overlapCount,0);
  assert.match(bridgeTest.path,/Q[0-9.-]+ [0-9.-]+ [0-9.-]+ [0-9.-]+/);
  assert.match(bridgeTest.annotations,/insulated crossing/);
  assert(bridgeTest.svg.includes(bridgeTest.path),'Editable SVG must preserve the jumper geometry');
  assert(bridgeTest.svg.includes('stroke-width="8"'),'SVG must preserve the knockout behind the jumper');
  await page.screenshot({path:join(output,'wire-bridges.png'),fullPage:true});

  // Real KiCad-derived footprints must retain their measured copper geometry.
  await page.click('#footprint-demo');
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().components.length===9 &&
    window.CircuitAtlas.getDocument().components[0].type==='dip8');
  const foot=await page.evaluate(()=>window.CircuitAtlas.exportSVG());
  assert(foot.includes('CC-BY-SA-4.0'));
  assert(foot.includes('7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd'));
  assert(!foot.includes('<image'));
  assert(!foot.includes('data-ui'));
  assert.equal(await page.evaluate(()=>document.querySelectorAll('#parts [data-part-id="dip8"] [data-ui="hit"]').length),8);
  assert.equal(await page.evaluate(()=>document.querySelectorAll('#parts [data-part-id="dip8"] [data-pin]:not([data-ui])').length),0);
  await page.screenshot({path:join(output,'footprints.png'),fullPage:true});

  // A single breadboard has 22 separate conductive strips. With two,
  // every one of 44 nets must be reachable in the inspector, not just 30.
  await page.evaluate(()=>window.CircuitAtlas.loadDocument({
    version:1,
    components:[{id:'boardA',type:'breadboard',x:20,y:20},
      {id:'boardB',type:'breadboard',x:590,y:20}],
    connections:[]
  }));
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.netlist().nets.length),44);
  assert.equal(await page.evaluate(()=>document.querySelectorAll('.net-row').length),30);
  await page.click('#net-more');
  assert.equal(await page.evaluate(()=>document.querySelectorAll('.net-row').length),44,
    'The page control must expose all connected nets, including the last ones');
  assert.equal(await page.$('#net-more'),null);
  await page.type('#net-search','boardB');
  assert.equal(await page.evaluate(()=>document.querySelectorAll('.net-row').length),22,
    'Net search must filter all nets by component ID');
  assert.match(await page.$eval('#net-list p',p=>p.textContent),/22 of 44/);
  await page.click('.net-row');
  assert(await page.evaluate(()=>document.querySelectorAll('[data-ui="net-highlight"]').length)>0,
    'Filtered nets remain interactive and highlight their connected pins');
  await page.$eval('#net-search',el=>{
    el.value='missing-part';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.equal(await page.evaluate(()=>document.querySelectorAll('.net-row').length),0);
  assert.match(await page.$eval('#net-list',el=>el.textContent),/No connected nets match/);
  await page.screenshot({path:join(output,'net-search.png'),fullPage:true});

  await page.setViewport({width:430,height:840});
  await page.reload({waitUntil:'networkidle0'});
  const compactHeader=await page.evaluate(()=>{
    const h=document.querySelector('header').getBoundingClientRect();
    const toolbar=document.querySelector('.toolbar').getBoundingClientRect();
    return {height:h.height,toolbarWidth:toolbar.width,toolbarRight:toolbar.right,
      viewportWidth:innerWidth,partsVisible:document.querySelector('#toggle-library').getBoundingClientRect().right<=innerWidth};
  });
  assert(compactHeader.height<68,'Single-line mobile header must leave more height for the drawing');
  assert(compactHeader.toolbarWidth>175 && compactHeader.toolbarRight<=compactHeader.viewportWidth+1,
    'Mobile commands need a scrollable area inside the viewport');
  assert(compactHeader.partsVisible,'The Parts button must be visible without scrolling');
  assert.equal(await page.$eval('#toolbar-more',el=>el.getAttribute('aria-label')),
    'Show more editor commands, including Export SVG');
  await page.click('#toolbar-more');
  const farCommands=await page.evaluate(()=>{
    const bar=document.querySelector('.toolbar').getBoundingClientRect();
    const save=document.querySelector('#save').getBoundingClientRect();
    const element=document.querySelector('.toolbar');
    return {scroll:element.scrollLeft,max:element.scrollWidth-element.clientWidth,
      saveVisible:save.left>=bar.left-1 && save.right<=bar.right+1};
  });
  assert(farCommands.scroll>100 && Math.abs(farCommands.scroll-farCommands.max)<3,
    'More-commands control must jump to the hidden end of the toolbar');
  assert(farCommands.saveVisible,'Export SVG must become entirely visible');
  await page.screenshot({path:join(output,'mobile-export-commands.png'),fullPage:true});
  await page.click('#toolbar-more');
  assert.equal(await page.$eval('.toolbar',el=>el.scrollLeft),0,
    'A second tap should return to Parts and New');
  // The default split is useful for detailed editing, but no permanent lower
  // panel should consume almost half the phone when the circuit is being read.
  const startingSplit=Number(await page.$eval('#mobile-resize',el=>el.getAttribute('aria-valuenow')));
  await page.click('#zoom-focus');
  const focusMetrics=await page.evaluate(()=>{
    const main=document.querySelector('main').getBoundingClientRect();
    const canvas=document.querySelector('#viewport').getBoundingClientRect();
    const bar=document.querySelector('.workspace-controls').getBoundingClientRect();
    return {mainHeight:main.height,canvasHeight:canvas.height,
      panelHidden:getComputedStyle(document.querySelector('.panel-right')).display==='none',
      splitterHidden:getComputedStyle(document.querySelector('#mobile-resize')).display==='none',
      buttonVisible:bar.right<=innerWidth,
      zoomButtons:[...document.querySelectorAll('.workspace-controls .btn')]
        .filter(button=>!button.hidden&&button.getClientRects().length>0&&getComputedStyle(button).display!=='none')
        .every(button=>button.getBoundingClientRect().height>=40)};
  });
  assert(focusMetrics.panelHidden&&focusMetrics.splitterHidden,'Focus must truly free the inspector rows');
  assert(focusMetrics.canvasHeight>=focusMetrics.mainHeight-1,'Focused drawing must occupy the available phone height');
  assert(focusMetrics.buttonVisible&&focusMetrics.zoomButtons,'Focus and zoom must remain reachable by touch');
  assert.equal(await page.$eval('#zoom-focus',el=>el.getAttribute('aria-pressed')),'true');
  await page.screenshot({path:join(output,'mobile-canvas-focus.png'),fullPage:true});
  // A short phone must also keep the focus escape control on-screen and avoid
  // scrolling the entire document horizontally.
  await page.setViewport({width:375,height:667});
  const narrow=await page.evaluate(()=>({
    docWidth:document.documentElement.scrollWidth,
    viewportWidth:innerWidth,
    buttonRight:document.querySelector('#zoom-focus').getBoundingClientRect().right,
    visibleCanvas:document.querySelector('#viewport').getBoundingClientRect().height
  }));
  assert(narrow.docWidth<=narrow.viewportWidth+1,'Focused controls must not cause page-level horizontal overflow');
  assert(narrow.buttonRight<=narrow.viewportWidth,'Details escape must remain visible on small phones');
  assert(narrow.visibleCanvas>480,'Short phones must retain a useful full-height drawing');
  await page.screenshot({path:join(output,'mobile-canvas-focus-small.png'),fullPage:true});
  // Real iPhone-sized viewport: Compose must have ONE visible action row,
  // even before scrolling or summoning the virtual keyboard. The error and
  // example route must be usable without hidden controls.
  await page.click('#compose');
  const dialogControls=await page.evaluate(()=>{
    const dlg=document.querySelector('#composer').getBoundingClientRect();
    const ok=document.querySelector('#compose-submit').getBoundingClientRect();
    const cancel=document.querySelector('#compose-cancel').getBoundingClientRect();
    return {open:document.querySelector('#composer').open,dialog:dlg.toJSON(),
      create:ok.toJSON(),cancel:cancel.toJSON(),vw:innerWidth,vh:innerHeight,
      createCount:document.querySelectorAll('#compose-submit').length,
      cancelCount:document.querySelectorAll('#compose-cancel').length};
  });
  assert(dialogControls.open&&dialogControls.createCount===1&&dialogControls.cancelCount===1,
    'Compose must have exactly one functional Create/Cancel control pair');
  assert(dialogControls.dialog.left>=0&&dialogControls.dialog.right<=dialogControls.vw+1,
    'Compose dialog must fit narrow iPhone screen');
  assert(dialogControls.create.bottom<=dialogControls.vh-2&&dialogControls.cancel.bottom<=dialogControls.vh-2,
    'Create and Cancel must both be on screen without scrolling');
  assert(await page.$eval('#compose-prompt',el=>el.getBoundingClientRect().height)<=96,
    'Narrow-screen textarea should obey its mobile height rather than the later desktop minimum');
  await page.screenshot({path:join(output,'mobile-compose-open-actions.png'),fullPage:true});

  // High-level intent presets must be tappable at 375px, with previewed
  // behavior and no silent substitution of blue LEDs for the red model.
  await page.click('#compose-blink-example');
  assert.match(await page.$eval('#compose-preview',e=>e.textContent),
    /LED alternates on\/off every 500 ms/);
  assert.match(await page.$eval('#compose-prompt',e=>e.value),/blinking red LED/);
  await page.click('#compose-example');
  assert.match(await page.$eval('#compose-preview',e=>e.textContent),
    /LED is on only while the button is pressed/);
  // A realistic description with quantity before color must not silently
  // degrade to one LED. Preview the physical digital pad assignments on phone.
  await page.$eval('#compose-prompt',el=>{
    el.value='Arduino Uno with two red LEDs on D3 and D5 and one push button on D2';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.match(await page.$eval('#compose-preview',e=>e.textContent),
    /LEDs on D3, D5.*Buttons on D2/);
  // Inspect exact polarity and series wiring, but do not sacrifice the
  // visible demo-behavior review to an always-expanded paragraph on iPhone.
  assert.equal(await page.$eval('.compose-wiring-detail',e=>e.open),false);
  const pathReview=await page.$eval('.compose-wiring-detail p',e=>e.textContent);
  assert.match(pathReview,/D3 → R1 → LED 1 \(A→K\) → GND/);
  assert.match(pathReview,/D5 → R2 → LED 2 \(A→K\) → GND/);
  assert.match(pathReview,/D2 → Button 1 → GND/);
  assert.match(pathReview,/A = anode \(\+\), K = cathode/);
  assert.match(pathReview,/not a jumper-placement plan/);
  await page.click('.compose-wiring-detail summary');
  assert.equal(await page.$eval('.compose-wiring-detail',e=>e.open),true);
  await page.screenshot({path:join(output,'mobile-compose-wiring-expanded.png'),fullPage:true});
  await page.click('.compose-wiring-detail summary');
  assert.equal(await page.$eval('.compose-wiring-detail',e=>e.open),false);
  assert.equal(await page.$eval('#compose-errors',e=>e.textContent),'');
  assert.match(await page.$eval('#compose-preview',e=>e.textContent),
    /Button 1 lights LED 1 while held.*Other LEDs blink every half-second/,
    'Unspecified firmware behavior must be disclosed before Create');
  const preflight=await page.evaluate(()=>{
    const review=document.querySelector('#compose-preview');
    const rows=[...review.querySelectorAll('.compose-review-row')];
    const bounds=review.getBoundingClientRect();
    return {label:review.getAttribute('aria-label'),
      headings:rows.map(row=>row.querySelector('strong')?.textContent),
      descriptions:rows.map(row=>row.querySelector('p')?.textContent),
      left:bounds.left,right:bounds.right,viewportWidth:innerWidth,
      createVisible:document.querySelector('#compose-submit').getBoundingClientRect().bottom<innerHeight};
  });
  assert.deepEqual(preflight.headings,['PIN ASSIGNMENTS','ELECTRICAL ESTIMATE','EXAMPLE PROGRAM'],
    'The preflight must separate connections, electrical estimates and program behavior');
  assert(preflight.descriptions.every(x=>x.length>15)&&
    preflight.left>=0&&preflight.right<=preflight.viewportWidth&&preflight.createVisible,
    'Every preview section must remain readable without phone-width overflow or hidden Create action');
  assert.equal(preflight.label,'Circuit preflight review');
  const programVisible=await page.$eval('#compose-preview .compose-review-row:last-child p',element=>{
    const bounds=element.getBoundingClientRect();
    return bounds.top>=0&&bounds.bottom<=innerHeight-5;
  });
  assert(programVisible,'Do not push example program behavior below the 375px phone viewport');
  await page.screenshot({path:join(output,'mobile-compose-two-red-leds.png'),fullPage:true});

  // A common conversational wiring phrase must resolve to the requested
  // *physical* D8 contact, never the composer's default D3.
  await page.$eval('#compose-prompt',el=>{
    el.value='Arduino Uno with an LED to D8';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.match(await page.$eval('#compose-preview',e=>e.textContent),/LEDs on D8/);
  assert.equal(await page.$eval('#compose-errors',e=>e.textContent),'');
  await page.screenshot({path:join(output,'mobile-compose-explicit-d8.png'),fullPage:true});
  await page.$eval('#compose-prompt',el=>{
    el.value='Connect D8 to an LED on Arduino Uno';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.match(await page.$eval('#compose-errors',e=>e.textContent),/D8 was not wired.*LED on D8/);
  await page.screenshot({path:join(output,'mobile-compose-unparsed-d8-guard.png'),fullPage:true});
  // At real phone width an analog or 5V endpoint must cause an inline refusal,
  // not a persuasive but electrically different default D3 diagram.
  for(const [prompt,message] of [
    ['Arduino Uno with an LED on A0',/A0 is not supported.*D2–D13/],
    ['Arduino Uno with an LED between 5V and GND',/Explicit 5V wiring is unsupported/]
  ]) {
    await page.$eval('#compose-prompt',(el,value)=>{
      el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));
    },prompt);
    assert.match(await page.$eval('#compose-errors',el=>el.textContent),message);
    assert.deepEqual(await page.evaluate(()=>
      [...document.querySelectorAll('#compose-preview .compose-review-row strong')].map(e=>e.textContent)),
      ['SUPPORTED SYNTAX']);
    assert(await page.$eval('#compose-submit',el=>el.getBoundingClientRect().bottom<=innerHeight-2),
      'Refusing a physical pin must keep Create visible at 375px');
  }
  await page.screenshot({path:join(output,'mobile-compose-analog-power-guard.png'),fullPage:true});

  // Real resistor/current specifications must never disappear behind a
  // persuasive but different 820-ohm default circuit on a narrow iPhone.
  for (const [description,message] of [
    ['Uno with LED on D3 and a 220 ohm resistor',/220 Ω is too low.*Use at least 820 Ω/],
    ['Uno with LED on D3 drawing 20mA',/Requested .* cannot be applied/],
    ['Uno with LED on D3 and a piezo',/Unsupported component: piezo/]
  ]) {
    await page.$eval('#compose-prompt',(el,value)=>{
      el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));
    },description);
    assert.match(await page.$eval('#compose-errors',el=>el.textContent),message);
    assert.deepEqual(await page.evaluate(()=>
      [...document.querySelectorAll('#compose-preview .compose-review-row strong')].map(e=>e.textContent)),
      ['SUPPORTED SYNTAX']);
    assert(await page.$eval('#compose-submit',el=>el.getBoundingClientRect().bottom<=innerHeight-2),
      'A specific rejected electrical value must not hide the Create and Cancel actions');
  }
  await page.screenshot({path:join(output,'mobile-compose-specified-current-rejected.png'),fullPage:true});
  // The opposite case matters just as much: a safe requested 1 kΩ part must
  // appear in the visible 375px preflight and in the actual created model.
  await page.$eval('#compose-prompt',el=>{
    el.value='Arduino Uno with one red LED on D3 and a 1k resistor';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.equal(await page.$eval('#compose-errors',el=>el.textContent),'');
  assert.match(await page.$eval('#compose-preview',el=>el.textContent),
    /1000 Ω requested nominal resistor per LED/);
  await page.screenshot({path:join(output,'mobile-compose-requested-1k-preview.png'),fullPage:true});
  const beforeRequestedDiagram=await page.evaluate(()=>window.CircuitAtlas.getDocument());
  await page.click('#compose-submit');
  const createdRequested=await page.evaluate(()=>({
    diagram:window.CircuitAtlas.getDocument(),svg:window.CircuitAtlas.exportSVG(),
    dialogOpen:document.querySelector('#composer').open
  }));
  assert.equal(createdRequested.dialogOpen,false);
  assert.equal(createdRequested.diagram.generatedDesign.led.seriesResistorOhms,1000);
  assert.equal(createdRequested.diagram.components.find(c=>c.id==='r1').resistanceOhms,1000);
  assert(createdRequested.svg.includes('1000 Ω'),
    'Exported vector must not revert the requested 1k resistor to default 820Ω');
  await page.screenshot({path:join(output,'mobile-requested-1k-circuit.png'),fullPage:true});
  await page.evaluate(doc=>window.CircuitAtlas.loadDocument(doc),beforeRequestedDiagram);
  await page.click('#compose');

  await page.$eval('#compose-prompt',el=>{
    el.value='Flash red LED on D3 every 2 seconds';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.match(await page.$eval('#compose-errors',e=>e.textContent),/custom blink rate or timing/);
  await page.$eval('#compose-prompt',el=>{
    el.value='Arduino Uno and a blue LED on D3';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.match(await page.$eval('#compose-errors',e=>e.textContent),
    /Only red LEDs have a checked voltage model/,'Never silently apply red LED electrical assumptions to a blue LED');
  await page.$eval('#compose-prompt',el=>{
    el.value='Arduino Uno with two blinking red LEDs on D3 and D5';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.equal(await page.$eval('#compose-errors',el=>el.textContent),'');
  assert.match(await page.$eval('#compose-preview',el=>el.textContent),
    /all 2 LEDs blink together, on\/off every 500 ms.*do not alternate/);
  await page.screenshot({path:join(output,'mobile-compose-two-leds-in-phase.png'),fullPage:true});
  await page.click('#compose-example');
  await page.$eval('#composer',e=>e.scrollTop=0);
  await page.screenshot({path:join(output,'mobile-compose-intent-and-actions.png'),fullPage:true});
  // Simulate Safari's virtual keyboard: the visible viewport shrinks and can
  // shift even though CSS layout viewport and innerHeight remain unchanged.
  // This is a browser geometry regression, not a substitute for iPhone Safari.
  await page.evaluate(()=>{
    const view=window.visualViewport;
    Object.defineProperty(view,'height',{configurable:true,value:286});
    Object.defineProperty(view,'width',{configurable:true,value:375});
    Object.defineProperty(view,'offsetTop',{configurable:true,value:53});
    view.dispatchEvent(new Event('resize'));
  });
  const keyboardCompose=await page.evaluate(()=>{
    const bounds=id=>document.querySelector(id).getBoundingClientRect();
    return {innerHeight,dialog:bounds('#composer').toJSON(),
      cancel:bounds('#compose-cancel').toJSON(),create:bounds('#compose-submit').toJSON(),
      compact:document.querySelector('#composer').classList.contains('keyboard-compact')};
  });
  assert.equal(keyboardCompose.innerHeight,667,'Keyboard simulation must preserve layout viewport');
  assert(keyboardCompose.compact,'Compose must use its compact editing layout with a short visual viewport');
  assert(keyboardCompose.dialog.top>=52&&keyboardCompose.dialog.bottom<=340,
    'Compose must fit inside a 286px visual viewport offset 53px from layout top');
  assert(keyboardCompose.cancel.top>=53&&keyboardCompose.create.bottom<=339,
    'Create and Cancel must remain reachable with virtual keyboard displayed');
  await page.screenshot({path:join(output,'mobile-compose-keyboard.png'),fullPage:true});

  // A virtual keyboard can hide the long preview below the textarea.
  // Invalid requests must still be explained *above* the text field, while
  // keeping enough of that field visible to correct the error.
  await page.$eval('#compose-prompt',el=>{
    el.value='Arduino Uno with a blue LED on D3';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  const keyboardError=await page.evaluate(()=>{
    const bounds=id=>document.querySelector(id).getBoundingClientRect();
    return {message:document.querySelector('#compose-errors').textContent,
      error:bounds('#compose-errors').toJSON(),
      field:bounds('#compose-prompt').toJSON()};
  });
  assert.match(keyboardError.message,/red LEDs have a checked voltage model/);
  assert(keyboardError.error.top>=53&&keyboardError.error.bottom<339,
    'Live validation must remain readable above the virtual keyboard');
  assert(Math.min(keyboardError.field.bottom,339)-Math.max(keyboardError.field.top,53)>=74,
    'At least 74px of the Compose prompt must remain genuinely visible above the keyboard alongside its error');
  await page.screenshot({path:join(output,'mobile-compose-keyboard-inline-error.png'),fullPage:true});
  // Physical slide switches cannot masquerade as momentary pushbuttons.
  // Check the refusal in a 375px visual viewport shrunk by the keyboard.
  const physicalBefore=await page.evaluate(()=>JSON.stringify(window.CircuitAtlas.getDocument()));
  await page.$eval('#compose-prompt',el=>{
    el.value='Arduino Uno with an LED on D3 and a slide switch on D2';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  const physicalSwitch=await page.evaluate(()=>{
    const b=id=>document.querySelector(id).getBoundingClientRect();
    return {error:document.querySelector('#compose-errors').textContent,
      review:[...document.querySelectorAll('#compose-preview .compose-review-row strong')].map(el=>el.textContent),
      create:b('#compose-submit').toJSON(),cancel:b('#compose-cancel').toJSON(),
      field:b('#compose-prompt').toJSON(),warning:b('#compose-errors').toJSON()};
  });
  assert.match(physicalSwitch.error,/Unsupported switch type: slide switch.*normally-open momentary pushbuttons/);
  assert.deepEqual(physicalSwitch.review,['SUPPORTED SYNTAX']);
  assert(physicalSwitch.create.bottom<=339&&physicalSwitch.cancel.top>=53&&
    physicalSwitch.warning.top>=53&&physicalSwitch.warning.bottom<339&&
    Math.min(physicalSwitch.field.bottom,339)-Math.max(physicalSwitch.field.top,53)>=74,
    'The switch refusal must leave the prompt and both actions visible above the iPhone keyboard');
  await page.click('#compose-submit');
  assert(await page.$eval('#composer',el=>el.open),'Refusing slide-switch hardware must leave Compose open');
  assert.equal(await page.evaluate(()=>JSON.stringify(window.CircuitAtlas.getDocument())),physicalBefore,
    'An incompatible physical switch must never replace the underlying circuit');
  await page.screenshot({path:join(output,'mobile-compose-slide-switch-rejected-keyboard.png'),fullPage:true});
  // Named board variants with different physical contacts must not
  // silently render as the official classic Uno or Nano. The refusal must
  // remain actionable in the smallest tested iPhone keyboard viewport.
  await page.$eval('#compose-prompt',el=>{
    el.value='Arduino Nano Every with a red LED on D3';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  const variantRefusal=await page.evaluate(()=>{
    const box=id=>document.querySelector(id).getBoundingClientRect();
    return {message:document.querySelector('#compose-errors').textContent,
      create:box('#compose-submit').toJSON(),cancel:box('#compose-cancel').toJSON(),
      warning:box('#compose-errors').toJSON(),field:box('#compose-prompt').toJSON()};
  });
  assert.match(variantRefusal.message,/Nano Every.*classic Uno Rev3 or Nano/);
  assert(variantRefusal.create.bottom<=339&&variantRefusal.cancel.top>=53&&
    variantRefusal.warning.top>=53&&variantRefusal.warning.bottom<339&&
    Math.min(variantRefusal.field.bottom,339)-Math.max(variantRefusal.field.top,53)>=74,
    'Board variant refusal must preserve actions, message and editable field above keyboard');
  await page.click('#compose-submit');
  assert(await page.$eval('#composer',el=>el.open),
    'Incompatible board must not close Compose');
  assert.equal(await page.evaluate(()=>JSON.stringify(window.CircuitAtlas.getDocument())),
    physicalBefore,'Incompatible board must not replace existing electrical graph');
  await page.screenshot({path:join(output,'mobile-compose-nano-every-rejected-keyboard.png'),fullPage:true});
  // An explicit alternating-flash request must not produce the familiar
  // (but electrically/behaviorally wrong) in-phase demo. Verify the refusal
  // and an editable field in the simulated 375px iPhone keyboard viewport.
  await page.$eval('#compose-prompt',el=>{
    el.value='Arduino Uno with two LEDs on D3 and D5 blinking alternately';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  const alternateKeyboard=await page.evaluate(()=>{
    const bounds=id=>document.querySelector(id).getBoundingClientRect();
    return {message:document.querySelector('#compose-errors').textContent,
      error:bounds('#compose-errors').toJSON(),create:bounds('#compose-submit').toJSON(),
      cancel:bounds('#compose-cancel').toJSON(),field:bounds('#compose-prompt').toJSON(),
      review:[...document.querySelectorAll('#compose-preview .compose-review-row strong')]
        .map(el=>el.textContent)};
  });
  assert.match(alternateKeyboard.message,/Alternating or sequenced LED behavior is unsupported/);
  assert.deepEqual(alternateKeyboard.review,['SUPPORTED SYNTAX']);
  assert(alternateKeyboard.cancel.top>=53&&alternateKeyboard.create.bottom<=339&&
    alternateKeyboard.error.top>=53&&alternateKeyboard.error.bottom<339&&
    alternateKeyboard.field.top<339,
    'Alternating-LED refusal, editable prompt and both actions must remain reachable above mobile keyboard');
  await page.screenshot({path:join(output,'mobile-compose-alternating-refusal-keyboard.png'),fullPage:true});

  // New physical-contact refusals must remain legible with an offset 286px
  // iPhone keyboard, not merely in a full-height screenshot.
  await page.$eval('#compose-prompt',el=>{
    el.value='Arduino Uno with an LED between 5V and GND';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  const guardedKeyboard=await page.evaluate(()=>{
    const bounds=id=>document.querySelector(id).getBoundingClientRect();
    return {warning:document.querySelector('#compose-errors').textContent,
      error:bounds('#compose-errors').toJSON(),actions:bounds('#compose-submit').toJSON(),
      field:bounds('#compose-prompt').toJSON()};
  });
  assert.match(guardedKeyboard.warning,/Explicit 5V wiring is unsupported/);
  assert(guardedKeyboard.actions.bottom<=339&&guardedKeyboard.error.top>=53&&
    guardedKeyboard.error.bottom<339&&guardedKeyboard.field.top<339,
    'Physical-contact rejection, editing field, and action must remain reachable with keyboard');
  await page.screenshot({path:join(output,'mobile-compose-physical-contact-keyboard.png'),fullPage:true});
  // Also test the new explicit-current rejection with the *keyboard open*.
  // A long message that pushes the description out of reach fails even if
  // the Create button technically remains visible.
  await page.$eval('#compose-prompt',el=>{
    el.value='Arduino Uno with LED on D3 at 20mA';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  const currentKeyboard=await page.evaluate(()=>{
    const bounds=id=>document.querySelector(id).getBoundingClientRect();
    return {warning:document.querySelector('#compose-errors').textContent,
      error:bounds('#compose-errors').toJSON(),actions:bounds('#compose-submit').toJSON(),
      field:bounds('#compose-prompt').toJSON()};
  });
  assert.match(currentKeyboard.warning,/Requested 20mA cannot be applied/);
  assert(currentKeyboard.actions.bottom<=339&&currentKeyboard.error.top>=53&&
    currentKeyboard.error.bottom<339&&currentKeyboard.field.top<339,
    'Current refusal and editable prompt must remain accessible with 286px virtual keyboard');
  await page.screenshot({path:join(output,'mobile-compose-specified-current-keyboard.png'),fullPage:true});
  // The unsafe-resistor explanation must also fit above the virtual keyboard.
  await page.$eval('#compose-prompt',el=>{
    el.value='Arduino Uno with one red LED on D3 and a 220 ohm resistor';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  const resistorKeyboard=await page.evaluate(()=>{
    const bounds=id=>document.querySelector(id).getBoundingClientRect();
    return {warning:document.querySelector('#compose-errors').textContent,
      error:bounds('#compose-errors').toJSON(),action:bounds('#compose-submit').toJSON(),
      field:bounds('#compose-prompt').toJSON()};
  });
  assert.match(resistorKeyboard.warning,/220 Ω is too low.*Use at least 820 Ω/);
  assert(resistorKeyboard.action.bottom<=339&&resistorKeyboard.error.top>=53&&
    resistorKeyboard.error.bottom<339&&resistorKeyboard.field.top<339,
    'Unsafe nominal resistor warning and prompt must remain accessible with the iPhone keyboard');
  await page.screenshot({path:join(output,'mobile-compose-unsafe-resistor-keyboard.png'),fullPage:true});
  await page.evaluate(()=>{
    const view=window.visualViewport;
    for(const name of ['height','width','offsetTop'])delete view[name];
    view.dispatchEvent(new Event('resize'));
  });
  // Unsupported hardware should be explained while typing, not only after
  // pressing Create and hunting for an error at the top of a scrolling modal.
  await page.$eval('#compose-prompt',el=>{
    el.value='Arduino Uno with a potentiometer';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  const liveComposerError=await page.evaluate(()=>({
    help:document.querySelector('#compose-preview').textContent,
    cause:document.querySelector('#compose-errors').textContent
  }));
  assert.match(liveComposerError.cause,/Unsupported request: potentiometer/);
  assert.match(liveComposerError.help,/Supported syntax/);
  assert.deepEqual(await page.evaluate(()=>
    [...document.querySelectorAll('#compose-preview .compose-review-row strong')].map(row=>row.textContent)),
    ['SUPPORTED SYNTAX'],
    'Invalid descriptions should show one concise example, not a misleading calculated circuit');
  assert(!liveComposerError.help.includes('Unsupported request'),
    'Do not repeat the same error twice in a cramped phone dialog');
  await page.screenshot({path:join(output,'mobile-compose-live-guidance.png'),fullPage:true});
  await page.$eval('#compose-prompt',el=>{
    el.value='Arduino Uno with a fan';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.match(await page.$eval('#compose-errors',el=>el.textContent),/Unsupported component: fan/,
    'A requested fan must not disappear from a plausible-looking bare-board preview');
  assert(!await page.$eval('#compose-errors',el=>el.textContent.includes('…')),
    'The inline error must be a complete actionable sentence, not a sliced fragment');
  await page.click('#compose-submit');
  assert.equal(await page.$eval('#composer',el=>el.open),true,
    'Invalid hardware request must not replace the current project');
  await page.screenshot({path:join(output,'mobile-compose-unrecognized-load.png'),fullPage:true});
  await page.$eval('#compose-prompt',el=>{
    el.value='';el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.match(await page.$eval('#compose-preview',el=>el.textContent),
    /Uno with 2 red LEDs on D3 and D5/,'Empty prompt needs a useful example, not opaque feedback');
  await page.click('#compose-submit');
  assert.match(await page.$eval('#compose-errors',e=>e.textContent),/Describe a circuit first/);
  await page.$eval('#compose-prompt',el=>{el.value='Arquino uno r3';el.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.click('#compose-submit');
  const bareUno=await page.evaluate(()=>window.CircuitAtlas.getDocument());
  assert.equal(bareUno.components.length,1,'User bare-board prompt should create one physical Uno');
  assert.equal(bareUno.components[0].type,'uno-r3-populated');
  await page.screenshot({path:join(output,'mobile-composed-bare-official-uno.png'),fullPage:true});
  await page.click('#compose');
  await page.click('#compose-example');
  assert.match(await page.$eval('#compose-prompt',e=>e.value),/Arduino Uno Rev3/);
  assert.match(await page.$eval('#compose-preview',e=>e.textContent),/LEDs on D3.*Buttons on D2/,
    'Show actual assigned pins before replacing the current diagram');
  await page.click('#compose-submit');
  const composedUno=await page.evaluate(()=>{
    const doc=window.CircuitAtlas.getDocument(),registry=window.CircuitAtlas.getRegistry();
    const board=doc.components.find(c=>c.id==='board'),grp=document.querySelector('#parts [data-part-id="board"]');
    return {open:document.querySelector('#composer').open,
      type:board.type,rotation:board.rotation,
      vectorCount:grp?.querySelectorAll('path,rect,polygon,circle,line').length,
      artwork:registry.components[board.type].artwork,
      connectors:doc.connections.filter(c=>c.from.component==='board').map(c=>c.from.pin)};
  });
  assert(!composedUno.open&&composedUno.type==='uno-r3-populated'&&(composedUno.rotation??0)===0,
    'Creating on phone must load the real populated Uno illustration');
  assert(composedUno.vectorCount>50,'The Uno must render many vector shapes, not an empty placeholder');
  assert.equal(composedUno.artwork.license,'CC-BY-SA-4.0');
  assert(composedUno.connectors.includes('connector64'),'Physical Uno D3 contact must be wired');
  const visibleRoutes=await page.$$eval('#wires [data-route-status]',groups=>
    groups.map(group=>group.getAttribute('data-route-status')));
  assert(visibleRoutes.length===5&&visibleRoutes.every(status=>status==='clear'),
    'The default phone composition must contain no red-dashed blocked wires');
  const inputTrace=await page.evaluate(()=>{
    const doc=window.CircuitAtlas.getDocument();
    const catalog=window.CircuitAtlas.getRegistry();
    const board=doc.components.find(part=>part.id==='board');
    const button=doc.components.find(part=>part.id==='button1');
    const d2=catalog.components[board.type].pins.find(pin=>pin.id==='connector63');
    const index=doc.connections.findIndex(wire=>wire.from.component==='board'&&
      wire.from.pin==='connector63'&&wire.to.component==='button1'&&wire.to.pin==='1');
    const route=window.CircuitAtlas.inspectRoutes()[index];
    return {rotation:button.rotation,d2X:board.x+d2.x,
      rightmost:Math.max(...route.points.map(point=>point.x)),clear:route.routed};
  });
  assert(inputTrace.rotation===270&&inputTrace.clear&&
    inputTrace.rightmost<=inputTrace.d2X+14,
    'Default Uno D2 lead should approach from the header side, not loop around the right of the switch');
  // The actual long Compose success message wraps on a 375px phone. The first
  // release of the Fit ribbon covered that message even though a short status
  // regression passed. Inspect the real positions, including the physical SVG.
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  // Core outcome, not another parser refusal: after successful mobile
  // Compose the real board opens at readable magnification. Fit must still
  // preserve an unclipped overview and its accessible connection map.
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await page.waitForFunction(()=>document.querySelector('main').classList.contains('canvas-reading')&&
    parseInt(document.querySelector('#zoom-label').textContent,10)>=55&&
    !document.querySelector('#group-reading-context').hidden,{timeout:6000});
  const createdReading=await page.evaluate(()=>{
    const note=document.querySelector('#group-reading-context');
    const drawing=document.querySelector('#drawing');
    const contact=document.querySelector('[data-ui="focused-contact"]');
    const viewport=document.querySelector('#viewport').getBoundingClientRect();
    return {note:note.textContent,rect:note.getBoundingClientRect().toJSON(),
      viewport:viewport.toJSON(),zoom:parseInt(document.querySelector('#zoom-label').textContent,10),
      closeup:document.querySelector('#zoom-fit').textContent,
      contact:contact?.getAttribute('data-contact'),partType:window.CircuitAtlas.getDocument().components[0].type,
      originalVector:!!drawing.querySelector('[data-part-id="board"] path'),
      groupVisible:['r1','led1','button1'].map(id=>{
        const item=document.querySelector('#parts [data-part-id="'+id+'"]')?.getBoundingClientRect();
        return {id,visible:!!item&&item.left>=viewport.left-10&&item.right<=viewport.right+10&&
          item.top>=viewport.top-5&&item.bottom<=viewport.bottom+5};
      })};
  });
  assert(createdReading.originalVector&&createdReading.partType==='uno-r3-populated'&&
    createdReading.contact==='connector64','Readable arrival must magnify the documented real Uno D3 contact');
  assert(createdReading.zoom>=55&&createdReading.closeup==='Fit'&&
    /Parts \+ Uno Rev3 D3 \+ D2/.test(createdReading.note)&&
    /Not a physical jumper plan/.test(createdReading.note),
    'Readable arrival must identify the real circuit detail and return to the complete diagram');
  assert(createdReading.groupVisible.every(item=>item.visible),
    'Readable arrival must show resistor, LED and button together, not a giant nearly empty PCB crop: '+JSON.stringify(createdReading.groupVisible));
  assert(createdReading.rect.left>=createdReading.viewport.left-1&&
    createdReading.rect.right<=createdReading.viewport.right+1,
    'Readable close-up guidance must fit a 375px iPhone without hiding horizontal controls');
  await page.screenshot({path:join(output,'mobile-composed-readable-arrival.png'),fullPage:true});
  await page.click('#zoom-fit');
  await page.waitForFunction(()=>document.querySelector('#zoom-fit').textContent==='Read'&&
    document.querySelector('#group-reading-context').hidden);
  const composedFitSpacing=await page.evaluate(()=>{
    const rect=selector=>document.querySelector(selector).getBoundingClientRect();
    return {mapHidden:document.querySelector('#overview-wiring').hidden,
      map:rect('#overview-wiring').toJSON(),drawing:rect('#drawing').toJSON(),
      status:rect('#status').toJSON(),rail:rect('.workspace-controls').toJSON()};
  });
  assert(!composedFitSpacing.mapHidden,
    'Standard Uno LED/button composition must keep its readable connection map');
  assert(composedFitSpacing.map.bottom<=composedFitSpacing.status.top-7,
    'Phone connection map must not obscure a wrapped Compose status message');
  assert(composedFitSpacing.map.top>=composedFitSpacing.drawing.bottom+7,
    'Connection map must not cover original Arduino board artwork');
  assert(composedFitSpacing.drawing.top>=composedFitSpacing.rail.bottom&&
    composedFitSpacing.drawing.top-composedFitSpacing.rail.bottom<35,
    'Use empty phone space below controls for the physical board, not 100px of dead air');
  await page.screenshot({path:join(output,'mobile-composed-official-uno.png'),fullPage:true});
  // Read must make the actual connected header discernible without stretching
  // a conceptual substitute for the licensed physical board. Fit is still the
  // complete, unmodified electrical overview, so the user can switch scales.
  const beforeReading=JSON.stringify(await page.evaluate(()=>window.CircuitAtlas.getDocument()));
  await page.click('#zoom-focus'); // leave the prior full-screen session
  await page.waitForFunction(()=>document.querySelector('#zoom-focus').getAttribute('aria-pressed')==='false');
  // Focus switches the mobile grid asynchronously; wait for the actual split
  // viewport's Fit rather than sampling an old full-height zoom label.
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const diagramFitZoom=Number(await page.$eval('#zoom-label',el=>parseInt(el.textContent,10)));
  await page.click('#zoom-focus');
  await page.waitForFunction(()=>parseInt(document.querySelector('#zoom-label').textContent,10)>=60);
  const boardReading=await page.evaluate(()=>{
    const diagram=window.CircuitAtlas.getDocument(),catalog=window.CircuitAtlas.getRegistry();
    const board=diagram.components.find(c=>c.id==='board');
    const svg=document.querySelector('#drawing'),rect=document.querySelector('#viewport').getBoundingClientRect();
    const padPositions=diagram.connections.flatMap(wire=>[wire.from,wire.to])
      .filter(end=>end.component===board.id)
      .map(end=>catalog.components[board.type].pins.find(pin=>pin.id===end.pin))
      .filter(Boolean).map(pin=>{
        const p=svg.createSVGPoint();p.x=board.x+pin.x;p.y=board.y+pin.y;
        return p.matrixTransform(svg.getScreenCTM());
      });
    return {zoom:parseInt(document.querySelector('#zoom-label').textContent,10),
      padCount:padPositions.length,viewport:rect.toJSON(),
      visiblePads:padPositions.filter(p=>p.x>=rect.left+10&&p.x<=rect.right-10
        &&p.y>=rect.top+10&&p.y<=rect.bottom-10).length,
      boardType:board.type,focused:document.querySelector('main').classList.contains('canvas-focused')};
  });
  // The connected Read camera deliberately centers LED, resistor and button
  // together. The D3 contact need not be dead-center, but the actual
  // registered pad MUST be visible alongside those components.
  const readStart=await page.evaluate(()=>{
    const ring=document.querySelector('[data-ui="focused-contact"]');
    const svg=document.querySelector('#drawing');
    const viewport=document.querySelector('#viewport').getBoundingClientRect();
    const point=svg.createSVGPoint();
    point.x=Number(ring?.getAttribute('cx'));point.y=Number(ring?.getAttribute('cy'));
    const screen=ring?point.matrixTransform(svg.getScreenCTM()):null;
    return {id:ring?.getAttribute('data-contact'),x:screen?.x,y:screen?.y,
      viewport:viewport.toJSON(),
      context:document.querySelector('#group-reading-context').textContent,
      status:document.querySelector('#status').textContent};
  });
  assert.equal(readStart.id,'connector64',
    'Read must highlight the actually wired Uno D3 terminal, not GND or a conceptual header');
  assert(readStart.x>readStart.viewport.left+12&&
    readStart.x<readStart.viewport.right-12&&
    readStart.y>readStart.viewport.top+115&&
    readStart.y<readStart.viewport.bottom-12,
    'The registered D3 pad must remain visibly inside the phone reading canvas');
  assert.match(readStart.context,/Parts \+ Uno Rev3 D3 \+ D2/,
    'Read should show all connected devices alongside the real D3/D2 headers');
  assert.match(readStart.status,/Readable circuit detail at \d+%/,
    'The status must describe a connected-hardware close-up, not an isolated pad');
  assert(boardReading.focused&&boardReading.boardType==='uno-r3-populated',
    'Read should retain the actual manufacturer-derived populated Uno');
  assert(boardReading.zoom>=60&&boardReading.zoom>=diagramFitZoom*1.5,
    'Read must enlarge actual Uno pads materially rather than staying at 28% Fit');
  assert(boardReading.padCount>0&&boardReading.visiblePads>0,
    'At least one real connected header pad must be visible when Read starts');
  assert.equal(JSON.stringify(await page.evaluate(()=>window.CircuitAtlas.getDocument())),
    beforeReading,'Read must not alter any vector component, pad identity or electrical wire');
  const readingDock=await page.evaluate(()=>{
    const main=document.querySelector('main');
    const drawing=document.querySelector('#drawing').getBoundingClientRect();
    const status=document.querySelector('#status').getBoundingClientRect();
    return {reading:main.classList.contains('canvas-reading'),
      drawingBottom:drawing.bottom,statusTop:status.top,
      statusPosition:getComputedStyle(document.querySelector('#status')).position};
  });
  assert(readingDock.reading&&readingDock.statusPosition==='static'&&
    readingDock.statusTop>=readingDock.drawingBottom-1,
    'Full-screen Read must not cover real board artwork with sticky status');
  await page.screenshot({path:join(output,'mobile-real-connected-pads-read.png'),fullPage:true});
  await page.click('#zoom-fit');
  const restoredFit=Number(await page.$eval('#zoom-label',el=>parseInt(el.textContent,10)));
  // A focused Fit viewport is taller than the split inspector viewport.
  // Comparing those zoom values was a flaky false failure: a correctly
  // fitted full-height overview can be larger than split-view Fit.
  assert(restoredFit<boardReading.zoom/1.5,
    'Fit must reduce the reading close-up to a complete-circuit overview');
  const fittedBounds=await page.evaluate(()=>{
    const viewport=document.querySelector('#viewport').getBoundingClientRect();
    const diagram=document.querySelector('#drawing').getBoundingClientRect();
    return {viewport:viewport.toJSON(),diagram:diagram.toJSON()};
  });
  assert(fittedBounds.diagram.width<=fittedBounds.viewport.width+2&&
    fittedBounds.diagram.height<=fittedBounds.viewport.height+2,
    'The fitted diagram must be entirely contained in the focused phone viewport');
  assert.match(await page.$eval('#status',el=>el.textContent),
    /^Whole circuit at \d+%\./,'Fit must not keep claiming the 62% reading close-up is still shown');
  assert.equal(JSON.stringify(await page.evaluate(()=>window.CircuitAtlas.getDocument())),
    beforeReading,'Switching back to Fit must preserve exact diagram data');
  await page.screenshot({path:join(output,'mobile-real-connected-pads-fit.png'),fullPage:true});
  await page.waitForFunction(()=>!document.querySelector('#overview-wiring').hidden,
    {timeout:3000}); // Previous merged-main run left it hidden after a Read-to-Fit pan.
  assert.equal(await page.$eval('#viewport',v=>v.scrollTop),0,
    'Fit must clear the stale vertical pan left by magnified Read');
  // The 28% physical Fit is not legible as an electrical drawing by itself.
  // Verify a compact, directly navigable *derived* electrical companion that
  // does not distort, replace, or enter the source-authentic vector export.
  const overview=await page.evaluate(()=>{
    const panel=document.querySelector('#overview-wiring');
    const status=document.querySelector('#status').getBoundingClientRect();
    const frame=panel.getBoundingClientRect();
    return {visible:!panel.hidden,rows:[...panel.querySelectorAll('.overview-row')]
      .map(node=>({kind:node.dataset.pathKind,text:node.textContent})),
      left:frame.left,right:frame.right,top:frame.top,bottom:frame.bottom,
      boardBottom:document.querySelector('#drawing').getBoundingClientRect().bottom,
      statusTop:status.top};
  });
  assert(overview.visible&&overview.rows.length===2,
    'Phone Fit must expose readable verified paths without opening Find');
  assert(overview.rows.some(row=>row.kind==='LED'&&
    /D3.*R1.*LED 1.*GND/.test(row.text)),
    'The Fit companion must name the actual D3 series path');
  assert(overview.rows.some(row=>row.kind==='button'&&
    /D2.*Button.*GND/.test(row.text)),
    'The Fit companion must name the actual pull-up switch path');
  assert(overview.left>=0&&overview.right<=375&&overview.bottom<=overview.statusTop+2,
    'The readable companion must fit the phone without covering the status');
  assert(overview.top>=overview.boardBottom+2,
    'The connection ribbon must not obscure any of the physical board drawing');
  assert(!(await page.evaluate(()=>window.CircuitAtlas.exportSVG())).includes('overview-wiring'),
    'Responsive wiring companion must never be embedded into a portable vector');
  // The Fit ribbon formerly ended in noninteractive GND text.
  const overviewGrounds=await page.evaluate(()=>[...document.querySelectorAll(
    '#overview-wiring [data-contact-target="connector57"]')].map(b=>({
      label:b.textContent,height:b.getBoundingClientRect().height})));
  assert.equal(overviewGrounds.length,2,'Both paths must link to the physically wired Uno ground pad');
  assert(overviewGrounds.every(b=>b.label==='GND'&&b.height>=30),
    'GND must be a usable touch target, not an unclickable summary');
  await page.screenshot({path:join(output,'mobile-fit-readable-connections.png'),fullPage:true});
  await page.click('#overview-wiring [data-contact-target="connector57"]');
  await page.waitForFunction(()=>document.querySelector('[data-ui="focused-contact"]')?.getAttribute('data-contact')==='connector57' &&
    document.querySelector('#zoom-label').textContent==='250%');
  assert.equal(await page.$eval('#zoom-label',e=>e.textContent),'250%');
  assert.equal(await page.evaluate(()=>JSON.stringify(window.CircuitAtlas.getDocument())),
    beforeReading,'Ground inspection must not alter source geometry or topology');
  await page.screenshot({path:join(output,'mobile-fit-to-wired-ground.png'),fullPage:true});
  await page.click('#zoom-fit');
  await page.waitForFunction(()=>!document.querySelector('#overview-wiring').hidden);
  await page.click('#overview-wiring [data-overview-target="r1"]');
  await page.waitForFunction(()=>parseInt(document.querySelector('#zoom-label').textContent,10)>=160);
  assert.equal(await page.$eval('#zoom-fit',el=>el.textContent),'Fit',
    'Magnifying a component from Fit must offer Fit, not an incorrect Read label');
  assert.equal(await page.$eval('#overview-wiring',el=>el.hidden),true,
    'The compact Fit companion must disappear while examining actual hardware');
  assert.equal(JSON.stringify(await page.evaluate(()=>window.CircuitAtlas.getDocument())),
    beforeReading,'Navigating a verified electrical path must not change source hardware or nets');
  await page.click('#zoom-fit');
  assert.equal(await page.$eval('#overview-wiring',el=>el.hidden),false,
    'Returning to Fit must restore the readable circuit-wide electrical map');
  assert.equal(await page.$eval('#zoom-fit',el=>el.textContent),'Read',
    'The focused Fit overview must offer a visible one-tap return to physical pins');
  await page.click('#zoom-fit');
  await page.waitForFunction(()=>parseInt(document.querySelector('#zoom-label').textContent,10)>=60&&
    !document.querySelector('#group-reading-context').hidden&&
    document.querySelector('#group-reading-context').textContent.includes('Parts + Uno Rev3'));
  assert.equal(await page.$eval('#zoom-fit',el=>el.textContent),'Fit',
    'Connected Read must offer a visible one-tap return to the overview');
  assert.equal(JSON.stringify(await page.evaluate(()=>window.CircuitAtlas.getDocument())),
    beforeReading,'Switching Read and Fit must never alter physical pads or wiring');
  await page.screenshot({path:join(output,'mobile-read-after-fit.png'),fullPage:true});
  await page.click('#zoom-fit');
  assert.equal(await page.$eval('#zoom-fit',el=>el.textContent),'Read',
    'The whole-circuit view must remain discoverable and reversibly readable');
  assert.equal(Number(await page.$eval('#zoom-label',el=>parseInt(el.textContent,10))),restoredFit,
    'Repeated Read/Fit should restore the same overview scale');

  // A user should be able to locate a 3%-screen-width LED without pixel-perfect
  // tapping or opening Details, even with the real board in the same drawing.
  const beforePartFind=await page.evaluate(()=>JSON.stringify(window.CircuitAtlas.getDocument()));
  await page.click('#part-locator-toggle');
  const findMenu=await page.evaluate(()=>{
    const panel=document.querySelector('#part-locator-panel');
    const rect=panel.getBoundingClientRect();
    return {open:!panel.hidden,choices:panel.querySelectorAll('[data-part-ref]').length,
      left:rect.left,right:rect.right,windowWidth:innerWidth};
  });
  console.log('Find menu after header contact navigation:',JSON.stringify(findMenu));
  await page.screenshot({path:join(output,'mobile-find-after-contact-debug.png'),fullPage:true});
  assert(findMenu.open&&findMenu.choices>=4,
    'Find part should enumerate editable board and devices: '+JSON.stringify(findMenu));
  assert(findMenu.left>=0&&findMenu.right<=findMenu.windowWidth,
    'Part navigator must fit a 375-pixel phone without horizontal clipping');
  // The board's physical scale leaves resistor ink ~16 pixels wide at Fit.
  // A connection-map companion must remain readable without rescaling real
  // artwork, inventing nets, or confusing its topology with jumper placement.
  const wiringMap=await page.evaluate(()=>{
    const map=document.querySelector('#locator-wire-map');
    const rows=[...map?.querySelectorAll('.locator-route')||[]];
    return {visible:!!map&&!map.hidden,rows:rows.map(r=>({
      kind:r.dataset.routeKind,text:r.textContent})),rect:map?.getBoundingClientRect().toJSON()};
  });
  assert(wiringMap.visible&&wiringMap.rows.length===2,
    'Recognized LED/button circuit must have two readable electrical paths');
  assert(wiringMap.rows.some(r=>r.kind==='LED'&&r.text.includes('D3')&&
    r.text.includes('R1')&&r.text.includes('LED 1')&&r.text.includes('GND')),
    'LED row must identify verified D3 to resistor to LED to ground series chain');
  assert(wiringMap.rows.some(r=>r.kind==='button'&&r.text.includes('D2')&&
    r.text.includes('Button')&&r.text.includes('GND')),
    'Button row must show its actual pull-up input and ground');
  assert(wiringMap.rect.left>=0&&wiringMap.rect.right<=375,
    'Readable wiring map must not overflow a 375px phone');
  const mapContacts=await page.evaluate(()=>[...document.querySelectorAll(
    '#locator-wire-map [data-contact-target]')].map(n=>({
      label:n.textContent,pin:n.dataset.contactTarget,
      height:n.getBoundingClientRect().height,right:n.getBoundingClientRect().right})));
  assert.deepEqual(mapContacts.map(n=>n.pin),
    ['connector64','connector57','connector63','connector57'],
    'Find must link the registered D3, GND, D2, GND in electrical order');
  assert(mapContacts.every(n=>n.height>=44&&n.right<=375),
    'Contact controls must be finger-sized and visible at 375px');
  const ledMapLayout=await page.evaluate(()=>[...document.querySelectorAll(
    '#locator-wire-map .locator-route[data-route-kind="LED"] button')].map(button=>({
      text:button.textContent,top:button.getBoundingClientRect().top,
      right:button.getBoundingClientRect().right})));
  assert.deepEqual(ledMapLayout.map(item=>item.text),['D3','R1','LED 1','GND'],
    'The 375px Find map should name the complete physical circuit without oversized labels');
  assert(Math.max(...ledMapLayout.map(item=>item.top))-
    Math.min(...ledMapLayout.map(item=>item.top))<3&&
    ledMapLayout.every(item=>item.right<=375),
    'The complete D3→R1→LED 1→GND path must stay on one visible row');
  const ink=await page.$eval('#wires .wire-ink',el=>({
    vectorEffect:getComputedStyle(el).vectorEffect,
    width:getComputedStyle(el).strokeWidth}));
  assert.equal(ink.vectorEffect,'non-scaling-stroke',
    'At small fitted zoom mobile connection ink must not disappear into subpixel traces');
  assert.equal(ink.width,'2px');
  assert(!(await page.evaluate(()=>window.CircuitAtlas.exportSVG())).includes('non-scaling-stroke'),
    'The editor-only readability aid must not change original wire widths in saved SVG');
  await page.screenshot({path:join(output,'mobile-readable-wiring-map.png'),fullPage:true});
  await page.click('#locator-wire-map [data-contact-target="connector63"]');
  await page.waitForFunction(()=>document.querySelector('[data-ui="focused-contact"]')?.getAttribute('data-contact')==='connector63' &&
    document.querySelector('#zoom-label').textContent==='250%');
  assert.equal(await page.$eval('#zoom-label',e=>e.textContent),'250%',
    'Find must zoom to the verified physical Uno D2 contact');
  assert.equal(await page.evaluate(()=>JSON.stringify(window.CircuitAtlas.getDocument())),
    beforePartFind,'Contact navigation must not edit circuitry');
  await page.click('#zoom-fit');
  await page.click('#part-locator-toggle');
  await page.click('#locator-wire-map [data-route-target="r1"]');
  await page.waitForFunction(()=>Number(document.querySelector('#zoom-label').textContent.replace('%',''))>=160);
  const mapReadControls=await page.evaluate(()=>({
    findRight:document.querySelector('#part-locator-toggle').getBoundingClientRect().right,
    rotateDisplay:getComputedStyle(document.querySelector('#canvas-rotate')).display
  }));
  assert(mapReadControls.findRight<=375&&mapReadControls.rotateDisplay==='none',
    'Read-only part navigation must not push Find off the phone with a redundant Rotate');
  assert.equal(await page.$eval('#inspect-component',el=>el.value),'r1',
    'Tap on a series resistor in the map should magnify that actual resistor');
  assert.equal(await page.evaluate(()=>JSON.stringify(window.CircuitAtlas.getDocument())),beforePartFind,
    'The wiring map must only navigate: it may not edit actual topology or part geometry');
  await page.click('#zoom-fit');
  await page.click('#part-locator-toggle');
  await page.click('#part-locator-list [data-part-ref="led1"]');
  await page.waitForFunction(()=>Number(document.querySelector('#zoom-label').textContent.replace('%',''))>=160);
  assert.equal(await page.$eval('#inspect-component',el=>el.value),'led1',
    'Find part must select the requested component, not merely move the camera');
  assert.equal(await page.$eval('#part-locator-panel',el=>el.hidden),true);
  assert.equal(await page.$eval('#zoom-focus',el=>el.getAttribute('aria-pressed')),'true');
  assert.equal(await page.evaluate(()=>JSON.stringify(window.CircuitAtlas.getDocument())),beforePartFind,
    'Magnifying a component must not mutate its pins, wires or source vector artwork');
  assert(!(await page.evaluate(()=>window.CircuitAtlas.exportSVG())).includes('Find a component'),
    'Editor-only navigation must never appear in editable SVG exports');
  await page.screenshot({path:join(output,'mobile-located-real-led.png'),fullPage:true});
  await page.click('#zoom-fit');
  await page.click('#compose');
  await page.click('#compose-cancel');
  assert.equal(await page.$eval('#composer',el=>el.open),false,'Cancel must close the dialog');

  // Even on a narrow phone the sketch workspace must remain inside the
  // viewport with accessible source and check/save controls.
  await page.evaluate(()=>{
    const {compose,loadDocument}=window.CircuitAtlas;
    loadDocument(compose('Arduino Uno with an LED on D3 and a button on D2').diagram);
  });
  await page.click('#sketch-open');
  const mobileSketch=await page.evaluate(()=>{
    const dialog=document.querySelector('#sketch-dialog').getBoundingClientRect();
    const editor=document.querySelector('#sketch-code').getBoundingClientRect();
    return {
      open:document.querySelector('#sketch-dialog').open,
      left:dialog.left,right:dialog.right,top:dialog.top,bottom:dialog.bottom,
      viewportWidth:innerWidth,viewportHeight:innerHeight,editorWidth:editor.width,
      checkPresent:!!document.querySelector('#sketch-check'),
      downloadPresent:!!document.querySelector('#sketch-download')
    };
  });
  assert(mobileSketch.open&&mobileSketch.left>=-1&&mobileSketch.right<=mobileSketch.viewportWidth+1,
    'The Arduino code dialog must not overflow a 375px phone');
  assert(mobileSketch.top>=-1&&mobileSketch.bottom<=mobileSketch.viewportHeight+1,
    'The Arduino code dialog must remain in the phone viewport');
  assert(mobileSketch.editorWidth>270&&mobileSketch.checkPresent&&mobileSketch.downloadPresent,
    'Arduino source and actions must remain usable on mobile');
  const sketchActions=await page.evaluate(()=>{
    const b=id=>document.querySelector(id).getBoundingClientRect();
    return {check:b('#sketch-check').toJSON(),save:b('#sketch-download').toJSON(),
      close:b('#sketch-close').toJSON(),code:b('#sketch-code').toJSON()};
  });
  assert(sketchActions.check.top>=mobileSketch.top&&
    sketchActions.close.bottom<=mobileSketch.bottom+1&&
    sketchActions.save.bottom<sketchActions.code.top,
    'Check, Save and Close must appear before the phone code editor, not below a long scroll');
  await page.screenshot({path:join(output,'mobile-arduino-sketch.png'),fullPage:true});
  // Simulate an iPhone keyboard reducing its VISUAL viewport without changing
  // layout height. Check the real controls, not just dialog existence.
  await page.evaluate(()=>{
    const view=window.visualViewport;
    Object.defineProperty(view,'height',{configurable:true,value:286});
    Object.defineProperty(view,'width',{configurable:true,value:375});
    Object.defineProperty(view,'offsetTop',{configurable:true,value:53});
    view.dispatchEvent(new Event('resize'));
  });
  const keyboardSketch=await page.evaluate(()=>{
    const b=id=>document.querySelector(id).getBoundingClientRect().toJSON();
    return {dialog:b('#sketch-dialog'),check:b('#sketch-check'),
      save:b('#sketch-download'),close:b('#sketch-close'),
      status:b('#sketch-results'),code:b('#sketch-code'),
      compact:document.querySelector('#sketch-dialog').classList.contains('keyboard-compact')};
  });
  assert(keyboardSketch.compact&&keyboardSketch.dialog.top>=52&&
    keyboardSketch.dialog.bottom<=340,
    'Sketch must follow the 286px visual viewport, not the obscured 667px layout viewport');
  assert(keyboardSketch.check.top>=53&&keyboardSketch.save.bottom<=339&&
    keyboardSketch.close.bottom<=339&&keyboardSketch.code.top<=290&&
    Math.min(keyboardSketch.code.bottom,339)-keyboardSketch.code.top>=45,
    'Check, Save, Close and at least 45px of editable source must be visible above keyboard');
  await page.screenshot({path:join(output,'mobile-sketch-keyboard-actions.png'),fullPage:true});
  await page.$eval('#sketch-code',el=>{
    el.value+='\\n// edited on phone';
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.equal(await page.$eval('#sketch-download',el=>el.disabled),true,
    'Saving modified sketch must require another wiring/code check');
  assert.match(await page.$eval('#sketch-results',el=>el.textContent),/Source changed/);
  await page.$eval('#sketch-dialog',el=>el.scrollTop=el.scrollHeight);
  const scrolledActions=await page.evaluate(()=>{
    const bounds=id=>document.querySelector(id).getBoundingClientRect();
    return {check:bounds('#sketch-check').top,close:bounds('#sketch-close').bottom};
  });
  assert(scrolledActions.check>=53&&scrolledActions.close<=339,
    'Sketch actions must remain visible while scrolling or editing long code');
  await page.screenshot({path:join(output,'mobile-sketch-keyboard-edited.png'),fullPage:true});
  await page.click('#sketch-close');
  await page.evaluate(()=>{
    const view=window.visualViewport;
    for(const key of ['height','width','offsetTop'])delete view[key];
    view.dispatchEvent(new Event('resize'));
  });
  await page.click('#zoom-focus');
  assert.equal(await page.$eval('#zoom-focus',el=>el.getAttribute('aria-pressed')),'false');
  // At 375 x 667 the minimum inspector height temporarily clamps the
  // effective split. Returning to the original phone size must restore the
  // preferred (not the short-screen clamped) ratio.
  await page.setViewport({width:430,height:840});
  assert.equal(Number(await page.$eval('#mobile-resize',el=>el.getAttribute('aria-valuenow'))),startingSplit,
    'Restoring phone size should recover the previous inspector split');
  const mobileInspectorHeight=await page.evaluate(()=>document.querySelector('.panel-right').getBoundingClientRect().height);
  assert(mobileInspectorHeight>=250,'Mobile inspector should not be clipped to a narrow 145px strip');
  await page.waitForFunction(()=>Boolean(window.CircuitAtlas));
  // A genuine touch-sized divider lets users allocate room to a crowded pin
  // inspector without hiding their canvas. Pointer, keyboard and persistence
  // must agree on the chosen split.
  const divider=await page.$('#mobile-resize');
  const grip=await divider.boundingBox();
  assert(grip && grip.height>=12,'Mobile splitter needs a usable grip');
  await page.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2);
  await page.mouse.down();
  await page.mouse.move(grip.x+grip.width/2,grip.y-72,{steps:7});
  await page.mouse.up();
  const expandedInspectorHeight=await page.evaluate(()=>document.querySelector('.panel-right').getBoundingClientRect().height);
  assert(expandedInspectorHeight>mobileInspectorHeight+35,'Moving separator must expand the inspector');
  const ratio=Number(await page.$eval('#mobile-resize',el=>el.getAttribute('aria-valuenow')));
  await divider.focus();
  await page.keyboard.press('ArrowDown');
  const keyboardRatio=Number(await page.$eval('#mobile-resize',el=>el.getAttribute('aria-valuenow')));
  assert(keyboardRatio>ratio,'Keyboard should also resize the workspace');
  await page.screenshot({path:join(output,'mobile-resized-inspector.png'),fullPage:true});
  await page.reload({waitUntil:'networkidle0'});
  await page.waitForFunction(()=>Boolean(window.CircuitAtlas));
  assert.equal(Number(await page.$eval('#mobile-resize',el=>el.getAttribute('aria-valuenow'))),keyboardRatio,
    'Mobile workspace proportions should survive a reload');
  // Test real compositor touch events, not synthetic PointerEvents: the SVG
  // disables browser-native touch scrolling, so our gesture handlers must
  // permit users to zoom and pan without accidentally moving a component.
  await page.evaluate(()=>window.CircuitAtlas.loadDocument({version:1,components:[],connections:[]}));
  const beforeTouchZoom=await page.$eval('#zoom-label',el=>parseInt(el.textContent,10));
  const center=await page.evaluate(()=>{
    const r=document.querySelector('#drawing').getBoundingClientRect();
    return {x:r.left+r.width/2,y:r.top+r.height/2};
  });
  const touch=await page.createCDPSession();
  await touch.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[
    {x:center.x-25,y:center.y,id:1},{x:center.x+25,y:center.y,id:2}
  ]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[
    {x:center.x-65,y:center.y,id:1},{x:center.x+65,y:center.y,id:2}
  ]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const afterTouchZoom=await page.$eval('#zoom-label',el=>parseInt(el.textContent,10));
  assert(afterTouchZoom>beforeTouchZoom*1.6,'Two-finger spread should zoom the SVG');
  const panStart=await page.evaluate(()=>{
    const r=document.querySelector('#drawing').getBoundingClientRect();
    const v=document.querySelector('#viewport').getBoundingClientRect();
    return {x:(Math.max(r.left,v.left)+Math.min(r.right,v.right))/2,
      y:(Math.max(r.top,v.top)+Math.min(r.bottom,v.bottom))/2,
      left:document.querySelector('#viewport').scrollLeft};
  });
  // A two-finger *translation* must pan the existing vector without a
  // surprise zoom. Previously moving both fingers together did nothing:
  // every gesture update changed scale around its *new* midpoint rather
  // than carrying the original circuit point under the moving fingers.
  const beforeTwoFinger=await page.evaluate(({x,y})=>{
    const drawing=document.querySelector('#drawing'),rect=drawing.getBoundingClientRect();
    const box=drawing.viewBox.baseVal;
    return {
      point:{x:box.x+(x-rect.left)*box.width/rect.width,
        y:box.y+(y-rect.top)*box.height/rect.height},
      left:document.querySelector('#viewport').scrollLeft,
      zoom:parseInt(document.querySelector('#zoom-label').textContent,10),
      document:JSON.stringify(window.CircuitAtlas.getDocument()),
      svg:window.CircuitAtlas.exportSVG()
    };
  },{x:panStart.x,y:panStart.y});
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[
    {x:panStart.x-25,y:panStart.y,id:91},
    {x:panStart.x+25,y:panStart.y,id:92}
  ]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[
    {x:panStart.x-60,y:panStart.y+18,id:91},
    {x:panStart.x+25-35,y:panStart.y+18,id:92}
  ]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
  const afterTwoFinger=await page.evaluate(({x,y})=>{
    const drawing=document.querySelector('#drawing'),rect=drawing.getBoundingClientRect();
    const box=drawing.viewBox.baseVal;
    return {
      point:{x:box.x+(x-rect.left)*box.width/rect.width,
        y:box.y+(y-rect.top)*box.height/rect.height},
      left:document.querySelector('#viewport').scrollLeft,
      zoom:parseInt(document.querySelector('#zoom-label').textContent,10),
      document:JSON.stringify(window.CircuitAtlas.getDocument()),
      svg:window.CircuitAtlas.exportSVG()
    };
  },{x:panStart.x-35,y:panStart.y+18});
  assert(Math.abs(afterTwoFinger.zoom-beforeTwoFinger.zoom)<=1,
    'Moving parallel fingers at the same separation must not zoom');
  assert(afterTwoFinger.left>beforeTwoFinger.left+20,
    'Two-finger drag must actually move the zoomed canvas, not leave it stranded');
  assert(Math.abs(afterTwoFinger.point.x-beforeTwoFinger.point.x)<5&&
    Math.abs(afterTwoFinger.point.y-beforeTwoFinger.point.y)<5,
    'A physical circuit point must remain underneath the two-finger midpoint');
  assert.equal(afterTwoFinger.document,beforeTwoFinger.document,
    'Two-finger inspection cannot move a component or change its pins');
  assert.equal(afterTwoFinger.svg,beforeTwoFinger.svg,
    'Two-finger inspection cannot change exported SVG');
  await page.screenshot({path:join(output,'mobile-two-finger-anchored-pan.png'),fullPage:true});
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[
    {x:panStart.x,y:panStart.y,id:3}
  ]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[
    {x:panStart.x-65,y:panStart.y,id:3}
  ]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const panEnd=await page.$eval('#viewport',el=>el.scrollLeft);
  assert(panEnd>panStart.left+25,'One-finger drag over empty canvas should pan a zoomed drawing');
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.getDocument().components.length),0,
    'Viewport navigation must never add or move circuit components');
  await page.screenshot({path:join(output,'mobile-touch-navigation.png'),fullPage:true});
  await touch.send('Emulation.setTouchEmulationEnabled',{enabled:false});
  // The previous test deliberately expanded the inspector. Allocate more
  // space to the canvas again before asserting the sample's fitted width.
  await page.focus('#mobile-resize');
  await page.keyboard.press('End');
  assert.equal(await page.evaluate(()=>document.querySelector('#library-panel').classList.contains('open')),false);
  await page.click('#toggle-library');
  assert.equal(await page.evaluate(()=>document.querySelector('#library-panel').classList.contains('open')),true);
  assert.equal(await page.evaluate(()=>document.querySelector('#library-scrim').classList.contains('open')),true);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>document.querySelector('#library-panel').classList.contains('open')),false,
    'Escape should dismiss the mobile drawer');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'toggle-library',
    'Focus should return to the Parts button');
  await page.click('#toggle-library');
  // Allow the 160 ms drawer transition to settle before targeting a part
  // that is below the fold in its independently scrollable library.
  await page.waitForFunction(()=>{
    const rect=document.querySelector('#library-panel').getBoundingClientRect();
    return rect.left>=-1 && rect.right>100;
  });
  await page.$eval('[data-add="dip8"]',button=>button.scrollIntoView({block:'center',behavior:'instant'}));
  await page.screenshot({path:join(output,'mobile-library.png'),fullPage:true});
  await page.click('[data-add="dip8"]');
  assert.equal(await page.evaluate(()=>document.querySelector('#library-panel').classList.contains('open')),false);
  await page.waitForFunction(()=>document.querySelector('#library-panel').getBoundingClientRect().right<=1,
    {timeout:5000}); // Wait for the mobile drawer's closing animation.
  await page.click('#example');
  // Example is now a deliberate visual reading workflow, not a silent Fit
  // reset. Pins must still restore the full inspector/checks interface.
  await page.waitForFunction(()=>document.querySelector('main').classList.contains('canvas-focused')&&
    document.querySelector('#zoom-focus').textContent==='Pins');
  const canvasWidth=await page.evaluate(()=>document.querySelector('#drawing').getBoundingClientRect().width);
  assert(canvasWidth>280,'Mobile circuit workspace should not be a tiny thumbnail');
  await page.click('#zoom-focus');
  await page.waitForFunction(()=>!document.querySelector('main').classList.contains('canvas-focused'));
  assert.equal(await page.$eval('#inspector-panel',el=>getComputedStyle(el).display==='none'),false,
    'Pins must restore the mobile inspector after reading an example');
  // The subsequent inspector regressions intentionally exercise a fitted
  // whole circuit, not the preserved close-up from the preceding Example.
  await page.click('#zoom-fit');
  await page.click('#show-checks');
  assert.equal(await page.$eval('#checks-panel',el=>getComputedStyle(el).display==='none'),false);
  assert.equal(await page.$eval('#inspector-panel',el=>getComputedStyle(el).display==='none'),true,
    'Electrical checks should receive the whole phone width, not half of it');
  await page.screenshot({path:join(output,'mobile-electrical-checks.png'),fullPage:true});
  await page.click('#show-inspector');
  assert.equal(await page.$eval('#checks-panel',el=>getComputedStyle(el).display==='none'),true);
  assert.equal(await page.$eval('#show-inspector',el=>el.getAttribute('aria-pressed')),'true');
  const crop=await page.evaluate(()=>window.CircuitAtlas.exportSVG());
  assert(!crop.includes('viewBox="0 0 1000 700"'),'SVG should trim unused canvas');
  await page.screenshot({path:join(output,'mobile.png'),fullPage:true});
  // At fit-to-screen zoom the connector targets are tiny. The inspector pin
  // picker must provide an alternative requiring no pinpoint pad tapping.
  await page.evaluate(()=>window.CircuitAtlas.loadDocument({
    version:1,
    components:[{id:'board',type:'uno',x:85,y:90},{id:'lamp',type:'led',x:490,y:175}],
    connections:[]
  }));
  await page.setViewport({width:375,height:667});
  await page.click('#zoom-fit');
  // A full Uno at Fit makes LEDs and resistors much too small to tap.
  // Select from the Inspector instead, rotate without scrolling the toolbar,
  // and move the small part by touch-sized directional buttons.
  const pickerLabels=await page.$$eval('#inspect-component option',opts=>opts.map(o=>o.textContent));
  assert(pickerLabels.some(label=>label.includes('Arduino Uno')) && pickerLabels.some(label=>label.includes('LED')),
    'Inspector must list every component, even when unselected at miniature zoom');
  await page.select('#inspect-component','lamp');
  assert.equal(await page.$eval('#inspect-component',el=>el.value),'lamp');
  assert.equal(await page.$eval('#inspect-rotate',el=>el.textContent),'Rotate 90° ↻');
  const tabRotate=await page.evaluate(()=>{
    const button=document.querySelector('#mobile-rotate'),r=button.getBoundingClientRect();
    const hit=document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2);
    return {hidden:button.hidden,right:r.right,bottom:r.bottom,reachable:hit===button};
  });
  assert(!tabRotate.hidden&&tabRotate.reachable&&tabRotate.right<=375&&tabRotate.bottom<=667,
    'Selected Arduino and small parts need a visible Rotate button in the phone tab rail');
  const visiblePartTools=await page.evaluate(()=>{
    const button=document.querySelector('#inspect-rotate').getBoundingClientRect();
    const right=document.querySelector('[data-nudge="right"]').getBoundingClientRect();
    const panel=document.querySelector('.panel-right').getBoundingClientRect();
    const hit=rect=>{const target=document.elementFromPoint((rect.left+rect.right)/2,(rect.top+rect.bottom)/2);return target?.closest('#inspect-rotate,[data-nudge]');};
    return {buttonBottom:button.bottom,rightEdge:right.right,windowWidth:innerWidth,windowHeight:innerHeight,
      panelTop:panel.top,panelBottom:panel.bottom,rotateHit:hit(button)?.id==='inspect-rotate',rightHit:hit(right)?.dataset.nudge==='right'};
  });
  console.log('375px part controls:',JSON.stringify(visiblePartTools));
  await page.screenshot({path:join(output,'mobile-375-part-controls-before-scroll.png'),fullPage:true});
  assert(visiblePartTools.rotateHit&&visiblePartTools.rightHit&&
    visiblePartTools.rightEdge<visiblePartTools.windowWidth,
    'At 375 pixels, Rotate and Move must be actually tappable in the visible Inspector, not merely offscreen DOM elements');
  const ledBefore=await page.evaluate(()=>window.CircuitAtlas.getDocument().components.find(p=>p.id==='lamp'));
  await page.click('#mobile-rotate');
  const ledRotated=await page.evaluate(()=>window.CircuitAtlas.getDocument().components.find(p=>p.id==='lamp'));
  assert.equal(ledRotated.rotation,90,'Inspector Rotate must affect the selected LED, not the board');
  await page.click('[data-nudge="right"]');
  const ledNudged=await page.evaluate(()=>window.CircuitAtlas.getDocument().components.find(p=>p.id==='lamp'));
  assert.equal(ledNudged.x,ledRotated.x+10,'Inspector movement must work without precision dragging');
  assert.equal(ledNudged.y,ledRotated.y);
  await page.screenshot({path:join(output,'mobile-rotate-nudge-inspector.png'),fullPage:true});
  // When a part is only a handful of pixels wide, the canvas itself needs
  // a visible, reliable finger-sized grab handle, not only Inspector arrows.
  const moveHandle=await page.evaluate(()=>{
    const handle=document.querySelector('[data-ui="compact-move-handle"]');
    const rect=handle?.getBoundingClientRect();
    const viewport=document.querySelector('#viewport').getBoundingClientRect();
    const centerX=(rect.left+rect.right)/2,centerY=(rect.top+rect.bottom)/2;
    return {width:rect.width,height:rect.height,centerX,centerY,
      hit:document.elementFromPoint(centerX,centerY)?.closest('[data-drag-part]')?.dataset.dragPart,
      inViewport:centerX>=viewport.left&&centerX<=viewport.right&&centerY>=viewport.top&&centerY<=viewport.bottom};
  });
  assert(moveHandle.hit==='lamp'&&moveHandle.inViewport&&
    Math.abs(moveHandle.width-44)<2&&Math.abs(moveHandle.height-44)<2,
    'Selected miniature part must have a tappable 44-pixel MOVE handle at 375px');
  assert(!(await page.evaluate(()=>window.CircuitAtlas.exportSVG())).includes('compact-move-handle'),
    'The editor-only drag handle must never contaminate an editable exported SVG');
  const lampBeforeGrab=await page.evaluate(()=>window.CircuitAtlas.getDocument().components.find(p=>p.id==='lamp').x);
  const grabSession=await page.createCDPSession();
  await grabSession.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await grabSession.send('Input.dispatchTouchEvent',{type:'touchStart',
    touchPoints:[{x:moveHandle.centerX,y:moveHandle.centerY,radiusX:2,radiusY:2}]});
  await grabSession.send('Input.dispatchTouchEvent',{type:'touchMove',
    touchPoints:[{x:moveHandle.centerX+30,y:moveHandle.centerY,radiusX:2,radiusY:2}]});
  await grabSession.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await grabSession.send('Emulation.setTouchEmulationEnabled',{enabled:false});
  const lampAfterGrab=await page.evaluate(()=>window.CircuitAtlas.getDocument().components.find(p=>p.id==='lamp').x);
  assert(lampAfterGrab>lampBeforeGrab+10,
    'Dragging the on-canvas MOVE handle must move the small part, not pan the board');
  await page.screenshot({path:join(output,'mobile-part-move-handle.png'),fullPage:true});
  // Reset the LED for the independent near-outline touch regression. The
  // 30px grab-handle movement can push it beyond the fitted SVG viewport.
  await page.evaluate(()=>document.querySelector('#undo').click());
  assert.equal(await page.evaluate(()=>
    window.CircuitAtlas.getDocument().components.find(p=>p.id==='lamp').x),
    lampBeforeGrab,'MOVE-handle dragging must be Undo-able');
  // A swipe near, rather than directly on, miniature vector strokes used
  // to drag the entire component in the split Pins canvas. It must now pan
  // without changing circuitry; the 44px explicit MOVE handle still edits.
  const lampTouch=await page.evaluate(()=>{
    const part=window.CircuitAtlas.getDocument().components.find(p=>p.id==='lamp');
    const g=document.querySelector('[data-part-id="lamp"]');
    const rect=g.getBoundingClientRect();
    const svg=document.querySelector('#drawing').getBoundingClientRect();
    const x=rect.right+7,y=(rect.top+rect.bottom)/2;
    return {x,y,inside:x>svg.left&&x<svg.right&&y>svg.top&&y<svg.bottom,
      size:Math.max(rect.width,rect.height)};
  });
  assert(lampTouch.inside&&lampTouch.size<160,'Test LED must be tiny and touchable near its outline');
  const ledXBeforeTouch=await page.evaluate(()=>
    window.CircuitAtlas.getDocument().components.find(p=>p.id==='lamp').x);
  const ledTouchSession=await page.createCDPSession();
  await ledTouchSession.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await ledTouchSession.send('Input.dispatchTouchEvent',{type:'touchStart',
    touchPoints:[{x:lampTouch.x,y:lampTouch.y,radiusX:2,radiusY:2}]});
  await ledTouchSession.send('Input.dispatchTouchEvent',{type:'touchMove',
    touchPoints:[{x:lampTouch.x+28,y:lampTouch.y,radiusX:2,radiusY:2}]});
  await ledTouchSession.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await ledTouchSession.send('Emulation.setTouchEmulationEnabled',{enabled:false});
  const ledXAfterTouch=await page.evaluate(()=>window.CircuitAtlas.getDocument().components.find(p=>p.id==='lamp').x);
  assert.equal(ledXAfterTouch,ledXBeforeTouch,
    'Swiping near a miniature part in split phone view must not silently relocate it');
  await page.select('#inspect-component','board');
  await page.click('[data-part-id="board"] rect');
  const inspectorArtwork=await page.evaluate(()=>{
    const box=document.querySelector('.inspector-preview')?.getBoundingClientRect();
    const panel=document.querySelector('.panel-right')?.getBoundingClientRect();
    return {width:box?.width||0,panelWidth:panel?.width||0,vectorChildren:document.querySelector('.inspector-preview svg')?.querySelectorAll('rect,circle,path,line,text,ellipse,polygon,polyline').length||0};
  });
  assert(inspectorArtwork.width>240 && inspectorArtwork.width<=inspectorArtwork.panelWidth,
    'Mobile inspector artwork must fill the available panel without horizontal clipping');
  assert(inspectorArtwork.vectorChildren>10);
  await page.screenshot({path:join(output,'mobile-inspector.png'),fullPage:true});
  const priorPartZoom=Number(await page.$eval('#zoom-label',el=>parseInt(el.textContent,10)));
  await page.click('#focus-part');
  await page.waitForFunction(()=>document.querySelector('main').classList.contains('canvas-focused') &&
    parseInt(document.querySelector('#zoom-label').textContent,10)>=150);
  const focusedPart=await page.evaluate(()=>{
    const box=document.querySelector('[data-part-id="board"]').getBoundingClientRect();
    const panel=document.querySelector('#viewport').getBoundingClientRect();
    return {zoom:parseInt(document.querySelector('#zoom-label').textContent,10),
      partCenterX:(box.left+box.right)/2,viewCenterX:(panel.left+panel.right)/2,
      partCenterY:(box.top+box.bottom)/2,viewCenterY:(panel.top+panel.bottom)/2};
  });
  assert(focusedPart.zoom>priorPartZoom*1.5,'Zoom to part must make hardware materially more legible');
  assert(Math.abs(focusedPart.partCenterX-focusedPart.viewCenterX)<85 &&
    Math.abs(focusedPart.partCenterY-focusedPart.viewCenterY)<85,
    'Zoomed component should be centered in the phone drawing, not stranded off-screen');
  await page.screenshot({path:join(output,'mobile-focused-part.png'),fullPage:true});
  const mobileRail=await page.evaluate(()=>{
    const rail=document.querySelector('.workspace-controls');
    const buttons=[...rail.children].filter(node=>node.tagName==='BUTTON'&&
      !node.hidden&&getComputedStyle(node).display!=='none');
    const boxes=buttons.map(b=>b.getBoundingClientRect());
    return {height:rail.getBoundingClientRect().height,
      tops:boxes.map(r=>r.top),rightmost:Math.max(...boxes.map(r=>r.right)),
      includesRotate:buttons.some(b=>b.id==='canvas-rotate'),
      includesFind:buttons.some(b=>b.id==='part-locator-toggle')};
  });
  assert(mobileRail.includesRotate&&mobileRail.includesFind,
    'Rotate and Find must both be present for the selected magnified part');
  assert(mobileRail.height<=58&&Math.max(...mobileRail.tops)-Math.min(...mobileRail.tops)<2,
    'Magnified iPhone canvas controls must occupy one row, not obscure another 50px of artwork');
  assert(mobileRail.rightmost<=375,
    'All mobile canvas controls must fit on-screen without hiding Find behind an overflow');
  await page.screenshot({path:join(output,'mobile-focused-single-row-controls.png'),fullPage:true});
  assert.match(await page.$eval('#status',el=>el.textContent),/Tap Pins to return/,
    'Focused-part guidance must name the visible Pins control, not an obsolete Details button');
  const canvasRotate=await page.evaluate(()=>{
    const b=document.querySelector('#canvas-rotate'),r=b.getBoundingClientRect();
    return {visible:!b.hidden,right:r.right,bottom:r.bottom,label:b.getAttribute('aria-label'),
      reachable:document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2)===b,
      focused:document.querySelector('main').classList.contains('canvas-focused')};
  });
  assert(canvasRotate.visible&&canvasRotate.reachable&&canvasRotate.focused&&
    canvasRotate.label.includes('Rotate')&&canvasRotate.right<=375&&canvasRotate.bottom<=667,
    'Rotate must remain visible and touchable above the canvas while phone Details is hidden');
  const zoomBeforeRotation=await page.$eval('#zoom-label',el=>parseInt(el.textContent,10));
  await page.click('#canvas-rotate');
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.getDocument().components.find(p=>p.id==='board').rotation),90,
    'Canvas Rotate must rotate the selected Arduino even in full-screen Focus');
  const afterRotating=await page.evaluate(()=>{
    const rect=document.querySelector('[data-part-id="board"]').getBoundingClientRect();
    const view=document.querySelector('#viewport').getBoundingClientRect();
    return {zoom:parseInt(document.querySelector('#zoom-label').textContent,10),
      centerX:(rect.left+rect.right)/2,centerY:(rect.top+rect.bottom)/2,
      viewX:(view.left+view.right)/2,viewY:(view.top+view.bottom)/2};
  });
  assert(Math.abs(afterRotating.zoom-zoomBeforeRotation)<=1,
    'Rotating a magnified board must retain zoom instead of collapsing to Fit');
  assert(Math.abs(afterRotating.centerX-afterRotating.viewX)<95 &&
    Math.abs(afterRotating.centerY-afterRotating.viewY)<95,
    'Rotated board must stay centered and visible at the retained magnification');
  await page.screenshot({path:join(output,'mobile-focus-rotated-board.png'),fullPage:true});
  await page.click('#zoom-focus');
  await page.waitForFunction(()=>!document.querySelector('main').classList.contains('canvas-focused'));
  // This legacy inspector-pin test is independent of the new Wire-form workflow
  // (exercised earlier above). Explicitly leave Wire mode before asking for
  // the old per-part pin picker, because Wire now replaces that Inspector panel
  // with the accessible two-contact editor rather than hiding controls.
  if(await page.$eval('#wire',el=>el.getAttribute('aria-pressed'))==='true')
    await page.click('#wire');
  assert.equal(await page.$eval('#inspect-pin',el=>el.disabled),false,
    'Returning to normal Details preserves the selected part and its usable pin picker');
  await page.select('#inspect-pin','D13');
  await page.click('#connect-pin');
  // Keep the historic inspector's "Use selected pin" affordance functional:
  // its first exact endpoint transfers into the accessible Wire form, whose
  // second endpoint can be chosen without tapping any tiny physical stroke.
  await page.waitForSelector('#wire-form');
  assert.equal(await page.$eval('#wire-from-pin',el=>el.value),'D13',
    'Original per-part picker must carry its selected contact into Wire');
  await page.select('#wire-to-component','lamp');
  await page.select('#wire-to-pin','A');
  await page.click('#wire-form-submit');
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.getDocument().connections.length),1,
    'Original pin picker and new Wire form must jointly create a valid wire without tapping a tiny pad');
  await page.screenshot({path:join(output,'mobile-pin-picker.png'),fullPage:true});
  // Exercise rotation after the established desktop and mobile regressions.
  // This leaves baseline netlist and scrolling checks independent of the gallery.
  await page.setViewport({width:1440,height:920});
  await page.click('#rotation-demo');
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().components.length===4);
  const rotatedRoutes=await page.evaluate(()=>window.CircuitAtlas.inspectRoutes());
  assert(rotatedRoutes.every(route=>route.routed),'Rotated gallery must have clear wire paths');
  await page.screenshot({path:join(output,'rotated-circuit-gallery.png'),fullPage:true});
  await page.click('[data-part-id="resistor1"] rect');
  await page.click('#rotate');
  const turned=await page.evaluate(()=>({part:window.CircuitAtlas.getDocument().components.find(c=>c.id==='resistor1'),
    preview:document.querySelector('.inspector-preview svg > g')?.getAttribute('transform'),
    svg:window.CircuitAtlas.exportSVG()}));
  assert.equal(turned.part.rotation,180,'Toolbar rotates selected part');
  assert(turned.preview.includes('rotate(180)'),'Inspector preview must rotate');
  assert(turned.svg.includes('rotate(180)'),'Standalone SVG must contain rotated vector artwork');
  assert.equal(await page.evaluate(source=>window.CircuitAtlas.recoverSVG(source).components.find(c=>c.id==='resistor1').rotation,turned.svg),180);
  await page.keyboard.press('r');
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.getDocument().components.find(c=>c.id==='resistor1').rotation),270,'R rotates the selected component');
  await page.screenshot({path:join(output,'rotated-component.png'),fullPage:true});
  // Real-browser natural-language composition is a user-facing workflow,
  // not merely a callable helper. Verify the modal, loaded document and SVG.
  await page.click('#compose');
  await page.type('#compose-prompt','Arduino Nano with 2 LEDs on D3 and D5 and a button on D2');
  await page.$eval('#compose-current',el=>{el.value='4';el.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.match(await page.$eval('#compose-preview',el=>el.textContent),/Ω E12 resistor per LED/);
  await page.click('#compose-submit');
  const created=await page.evaluate(()=>({
    diagram:window.CircuitAtlas.getDocument(),
    open:document.querySelector('#composer').open,
    svg:window.CircuitAtlas.exportSVG(),
    diagnostics:window.CircuitAtlas.diagnostics()
  }));
  const uprightLabels=await page.evaluate(()=>{
    const types=Object.fromEntries(window.CircuitAtlas.getDocument().components.map(p=>[p.id,p.type]));
    return [...document.querySelectorAll('#parts g[data-part-id]')]
      .filter(group=>types[group.dataset.partId]==='led')
      .map(group=>[...group.querySelectorAll('text')].map(t=>t.getAttribute('transform')));
  });
  assert.equal(uprightLabels.length,2,'Composition should create two LED symbols');
  assert(uprightLabels.every(labels=>labels.length>=2&&labels.every(t=>t?.startsWith('rotate(-180 '))),
    'Anode and cathode lettering must remain upright on reversed LEDs');
  assert.equal(created.open,false,'Composer closes on successful creation');
  assert.equal(created.diagram.components.length,6,'Composer creates board, LEDs, resistors and button');
  assert.equal(created.diagram.generatedDesign.led.seriesResistorOhms,1000);
  assert.equal(created.diagram.components.find(c=>c.id==='r1').resistanceOhms,1000,
    'Selected resistor nominal value must remain attached after layout edits');
  assert.equal(created.diagram.components.find(c=>c.id==='r1').resistorTolerancePercent,5);
  assert.deepEqual(await page.evaluate(()=>{
    const d=window.CircuitAtlas.getDocument();
    delete d.generatedDesign;
    return CircuitResistorBands.forPart(d.components.find(c=>c.id==='r1'),d);
  }),['#67432f','#161d21','#ba352c','#c6a046'],
  'Modeled resistor color survives invalidation of global circuit calculations');
  // The physical resistor illustration must agree with the modeled E12 value,
  // not display a generic (and potentially incorrect) fixed stripe pattern.
  const bandInk=await page.$$eval('[data-part-id="r1"] [data-resistor-band]',
    nodes=>nodes.map(node=>node.getAttribute('fill')));
  assert.deepEqual(bandInk,['#67432f','#161d21','#ba352c','#c6a046'],
    '1 kΩ ±5% four-band axial illustration must be brown/black/red/gold');
  const exportedBandInk=await page.evaluate(()=>{
    const parsed=new DOMParser().parseFromString(window.CircuitAtlas.exportSVG(),'image/svg+xml');
    return [...parsed.querySelectorAll('[data-part-id="r1"] [data-resistor-band]')]
      .map(node=>node.getAttribute('fill'));
  });
  assert.deepEqual(exportedBandInk,bandInk,'Portable SVG must retain modeled resistor colors');
  await page.select('#inspect-component','r1');
  assert.deepEqual(await page.$$eval('.inspector-preview [data-resistor-band]',
    nodes=>nodes.map(node=>node.getAttribute('fill'))),bandInk,
    'Inspector must show the same electrical value as the circuit and export');
  assert.match(await page.$eval('.inspector-preview-caption',node=>node.textContent),
    /4 bands, ±5% assumed; verify actual part/,
    'Inspected bands must disclose their modeled tolerance and physical verification requirement');
  await page.screenshot({path:join(output,'desktop-modeled-resistor-bands.png'),fullPage:true});
  const visibleBudget=await page.$eval('.design-card',el=>el.textContent);
  assert.match(visibleBudget,/1000 Ω E12/,'Electrical inspector must display designed resistor');
  assert.match(visibleBudget,/±5% resistor tolerance/,'Electrical inspector must disclose uncertainty');
  assert(created.diagram.generatedDesign.led.estimatedPerPinMilliAmps.maximum<=4);
  assert.equal(created.diagram.connections.length,8,'Composer wires each LED through a resistor and the button to ground');
  assert(created.svg.includes('circuit-atlas-document'),'Composed result remains portable, editable SVG');
  assert.equal(created.diagnostics.filter(item=>item.level==='error').length,0,'Composed circuit has no detected electrical errors');
  await page.screenshot({path:join(output,'composed-nano-led-buttons.png'),fullPage:true});
  // Inspect generated source from actual board connectors and verify the
  // sketch/check/save dialog; edits must revoke the checked state.
  await page.click('#sketch-open');
  const sketchInitial=await page.evaluate(()=>({
    open:document.querySelector('#sketch-dialog').open,
    code:document.querySelector('#sketch-code').value,
    summary:document.querySelector('#sketch-summary').textContent,
    canSave:!document.querySelector('#sketch-download').disabled,
    analysis:window.CircuitAtlas.generateSketch()
  }));
  assert(sketchInitial.open && sketchInitial.canSave,'A valid composed circuit must offer checked editable Arduino source');
  assert.equal(sketchInitial.analysis.outputs.length,2);
  assert.equal(sketchInitial.analysis.inputs[0].pin,2);
  assert.match(sketchInitial.code,/LED_PIN_1 = 3;/,'Nano source must use D3, not physical pad 6');
  assert.match(sketchInitial.code,/INPUT_PULLUP/,'Ground-connected button must use INPUT_PULLUP');
  await page.click('#sketch-check');
  assert.match(await page.$eval('#sketch-results',el=>el.textContent),/No mismatches found/);
  await page.$eval('#sketch-code',el=>{
    el.value=el.value.replace('BUTTON_PIN_1 = 2','BUTTON_PIN_1 = 8');
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert(await page.$eval('#sketch-download',el=>el.disabled),'Code edits must invalidate previously checked output');
  await page.click('#sketch-check');
  assert.match(await page.$eval('#sketch-results',el=>el.textContent),/Missing pinMode for wired D2/);
  assert(await page.$eval('#sketch-download',el=>el.disabled),'Mismatch must forbid checked-download status');
  await page.screenshot({path:join(output,'arduino-sketch-pin-mismatch.png'),fullPage:true});
  await page.$eval('#sketch-code',el=>{
    el.value=el.value.replace('BUTTON_PIN_1 = 8','BUTTON_PIN_1 = 2');
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await page.click('#sketch-check');
  assert.equal(await page.$eval('#sketch-download',el=>el.disabled),false);
  await page.screenshot({path:join(output,'arduino-sketch-verified.png'),fullPage:true});
  await page.click('#sketch-close');
  // One-click graph-aware arrangement must alter only geometry, be undoable,
  // retain modeled electrical assumptions, and improve a genuinely scattered draft.
  const scattered=await page.evaluate(()=>{
    const old=window.CircuitAtlas.getDocument();
    const moved=structuredClone(old);
    moved.components.slice(1).forEach((p,i)=>{p.x+=850+270*i;p.y+=620+110*i;});
    window.CircuitAtlas.loadDocument(moved);
    return moved;
  });
  const initialLayout=await page.evaluate(()=>{
    const d=window.CircuitAtlas.getDocument();
    return {quality:window.CircuitAutoLayout.assess(d.components,d.connections,window.CircuitAtlas.getRegistry()),
      blocked:window.CircuitAtlas.inspectRoutes().filter(r=>!r.routed).length};
  });
  await page.click('#auto-layout');
  const arranged=await page.evaluate(()=>{
    const d=window.CircuitAtlas.getDocument(),reg=window.CircuitAtlas.getRegistry();
    return {document:d,score:window.CircuitAutoLayout.assess(d.components,d.connections,reg),
      status:document.querySelector('#status').textContent,
      blocked:window.CircuitAtlas.inspectRoutes().filter(r=>!r.routed).length};
  });
  assert(arranged.score.score<initialLayout.quality.score,'Auto-arrange improves scattered diagram');
  assert.equal(arranged.score.collisions,0,'Arranged artwork and captions must not overlap');
  assert.deepEqual(arranged.document.connections,scattered.connections,'Wiring and pin identities are unchanged');
  assert.deepEqual(arranged.document.generatedDesign,scattered.generatedDesign,
    'A geometry-only edit preserves calculated electrical assumptions');
  assert.equal(arranged.document.components[0].x,scattered.components[0].x,
    'The main board remains anchored');
  assert(arranged.blocked<=initialLayout.blocked,'Auto-arrange must not introduce additional blocked wire routes');
  assert.match(arranged.status,/Arranged 6 components/);
  await page.screenshot({path:join(output,'auto-arranged-nano.png'),fullPage:true});
  await page.click('#undo');
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),scattered,
    'Undo restores the exact pre-arrangement diagram');
  await page.click('#redo');
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),arranged.document,
    'Redo restores the arranged diagram');

  // A pin-geometry edit must invalidate the old calculation, rather than
  // leaving reassuring milliamps on an electrically changed document.
  await page.click('#parts [data-part-id="led1"]');
  await page.keyboard.press('ArrowRight');
  const edited=await page.evaluate(()=>window.CircuitAtlas.getDocument());
  assert(!('generatedDesign' in edited),'User edits invalidate generated electrical assumptions');
  assert.equal(await page.$$('.design-card').then(items=>items.length),0,
    'Electrical estimates must disappear after a diagram edit');

  // Exercise the opt-in licensed source library after the baseline checks.
  // This feature must not inflate the initial load or silently change saved diagrams.
  assert.equal(await page.evaluate(()=>Object.keys(window.CircuitAtlas.getRegistry().components).length),visibleRegistryCount);
  await page.$eval('.optional-library-pack',el=>{el.open=true;});
  await page.click('#load-optional-footprints');
  await page.waitForFunction(count=>Object.keys(window.CircuitAtlas.getRegistry().components).length===count+20,{timeout:20000},visibleRegistryCount);
  assert.equal(await page.evaluate(()=>document.querySelectorAll('.part-btn').length),visibleRegistryCount+17);
  await page.click('[data-add="lqfp32"]');
  const optionalSvg=await page.evaluate(()=>window.CircuitAtlas.exportSVG());
  assert(optionalSvg.includes('KiCad official footprint library'));
  assert(optionalSvg.includes('sourceBlobSha'),'Portable SVG must cite the exact audited source blob');
  assert(!optionalSvg.includes('<image'),'Optional footprints stay self-contained vectors');
  writeFileSync(join(output,'optional-footprint.svg'),optionalSvg);
  const recoveredOptional=JSON.parse(execFileSync('python3',
    [join(root,'tools/circuit_atlas.py'),'extract',join(output,'optional-footprint.svg')],{encoding:'utf8'}));
  assert(recoveredOptional.components.some(p=>p.type==='lqfp32'),'Python must recover loaded optional parts');
  const existing=await page.evaluate(()=>window.CircuitAtlas.getDocument());
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.loadOptionalFootprints()),20);
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),existing,'Reloading the pack does not modify diagram state');
  // Publication-grade vector plate must remain a genuine editable diagram.
  // Verify printed credit hierarchy, source metadata and geometry round-trip.
  const plate=await page.evaluate(()=>{
    const source=window.CircuitAtlas.exportPlateSVG();
    const xml=new DOMParser().parseFromString(source,'image/svg+xml');
    const root=xml.documentElement;
    const original=new DOMParser().parseFromString(window.CircuitAtlas.exportSVG(),'image/svg+xml').documentElement;
    return {
      source,
      diagram:window.CircuitAtlas.recoverSVG(source),
      errors:xml.getElementsByTagName('parsererror').length,
      matte:xml.querySelector('#circuit-atlas-plate')?.querySelectorAll('rect,line,text').length||0,
      printCredits:xml.getElementById('circuit-atlas-plate')?.textContent||'',
      width:Number(root.getAttribute('width')),
      originalWidth:Number(original.getAttribute('width')),
      imageCount:xml.querySelectorAll('image,foreignObject,script').length,
      metadata:xml.getElementById('circuit-atlas-document')?.textContent||''
    };
  });
  assert.equal(plate.errors,0,'The publication plate must be valid SVG XML');
  assert(plate.width>plate.originalWidth,'The plate needs a separate print margin');
  assert(plate.matte>=10,'Publication typography and rules should be editable vector elements');
  assert.match(plate.printCredits,/CIRCUIT STUDY/);
  assert.match(plate.printCredits,/ARTWORK & RIGHTS/);
   assert.match(plate.printCredits,/CONNECTION INDEX/,'Exported plate must index real wires');
   assert.match(plate.printCredits,/not a physical jumper-placement plan/);

  assert.match(plate.printCredits,/KiCad Library Contributors/);
  assert.equal(plate.imageCount,0,'Plate must never be rasterized or include external assets');
  assert(plate.metadata.includes('connectorGeometry'));
  assert.deepEqual(plate.diagram,existing,'Publication wrapper cannot alter circuit semantics');
  const plateFile=join(output,'publication-plate.svg');
  writeFileSync(plateFile,plate.source);
  assert.deepEqual(JSON.parse(execFileSync('python3',
    [join(root,'tools/circuit_atlas.py'),'extract',plateFile],{encoding:'utf8'})),existing,
    'Python must recover plate diagrams and unchanged physical pin identities');
  // Import a real KiCad board text file through the same Open control used by
  // the phone editor. Exercise the file picker, source provenance and SVG export.
  const boardPath=join(root,'examples/kicad-pcb-import-demo.kicad_pcb');
  const boardRaw=readFileSync(boardPath,'utf8');
  const expectedImport=await page.evaluate(raw=>
    window.CircuitAtlas.importKiCad(raw,'kicad-pcb-import-demo.kicad_pcb'),boardRaw);
  await (await page.$('#file')).uploadFile(boardPath);
  await page.waitForFunction(()=>
    window.CircuitAtlas.getDocument().sourceImport?.format==='KiCad .kicad_pcb',
    {timeout:15000});
  const imported=await page.evaluate(()=>window.CircuitAtlas.getDocument());
  assert.deepEqual(imported,expectedImport,'File Open must use exactly the public converter');
  assert.deepEqual(imported.components.map(c=>c.type),['dip8','r0805','c0805']);
  assert.equal(imported.components[1].rotation,270);
  assert.equal(imported.connections.length,3);
  const displayNets=await page.evaluate(()=>[...document.querySelectorAll('.net-row strong')].map(el=>el.textContent));
  for(const netName of ['SIGNAL','LOAD','RETURN'])
    assert(displayNets.some(s=>s.includes(netName)),'Original KiCad net must be visible: '+netName);
  await page.$eval('#net-search',el=>{
    el.value='SIGNAL';el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.equal(await page.evaluate(()=>document.querySelectorAll('.net-row').length),1,
    'Connectivity search should find imported native net names');
  await page.$eval('#net-search',el=>{
    el.value='';el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  const status=await page.$eval('#status',el=>el.textContent);
  assert.match(status,/copper traces are NOT reproduced/);
  const importedSvg=await page.evaluate(()=>window.CircuitAtlas.exportSVG());
  assert.deepEqual(await page.evaluate(s=>window.CircuitAtlas.recoverSVG(s),importedSvg),
    imported,'Browser SVG export must preserve the complete source netlist.');
  assert(!/<image\b|<foreignObject\b|<script\b/i.test(importedSvg),
    'Foreign KiCad board art must not be embedded as unsafe or raster content.');
  await page.click('#parts g[data-part-id="pcb-R1"]');
  const sourceDetail=await page.$eval('#details',el=>el.textContent);
  assert.match(sourceDetail,/KiCad R1 · value: 10k/);
  assert.match(sourceDetail,/Resistor_SMD:R_0805_2012Metric/);
  await page.screenshot({path:join(output,'imported-kicad-board.png'),fullPage:true});
  await page.click('[data-add="led"]');
  assert.equal(await page.evaluate(()=>window.CircuitAtlas.getDocument().sourceImport),undefined,
    'Editing an imported circuit must invalidate stale PCB placement provenance.');
  await page.click('#undo');
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),imported,
    'Undo must restore original imported board metadata and all nets.');
  // Imported Fritzing sketches deliberately use Atlas-owned artwork, but the
  // native modelIndex connector graph must survive both import and SVG export.
  const fritzingPath=join(root,'examples/fritzing-import-demo.fz');
  const fritzingRaw=readFileSync(fritzingPath,'utf8');
  const expectedFritzing=await page.evaluate(raw=>
    window.CircuitAtlas.importFritzing(raw,'fritzing-import-demo.fz'),fritzingRaw);
  await (await page.$('#file')).uploadFile(fritzingPath);
  await page.waitForFunction(()=>
    window.CircuitAtlas.getDocument().sourceImport?.format==='Fritzing .fz',
    {timeout:15000});
  const importedFritzing=await page.evaluate(()=>window.CircuitAtlas.getDocument());
  assert.deepEqual(importedFritzing,expectedFritzing,
    'Browser Open and the Fritzing agent converter must agree exactly.');
  assert.deepEqual(importedFritzing.components.map(c=>c.type),['led','resistor','led']);
  assert.equal(importedFritzing.connections.length,3);
  assert.equal(importedFritzing.sourceImport.wireSegments,1);
  assert.deepEqual(importedFritzing.sourceImport.sourceWires[0].ends.map(e=>e.linkedTo[0].instance),
    ['fz-200','fz-300'],'Browser import must preserve original source wire endpoint references.');
  assert.equal(importedFritzing.sourceImport.sourceWires[0].sourceGeometry.x2,180);
  const fritzingSvg=await page.evaluate(()=>window.CircuitAtlas.exportSVG());
  assert.deepEqual(await page.evaluate(s=>window.CircuitAtlas.recoverSVG(s),fritzingSvg),
    importedFritzing,'Fritzing source netlist must survive browser SVG recovery.');
  assert(!/<image\b|<foreignObject\b|<script\b/i.test(fritzingSvg),
    'Do not embed any Fritzing art, external images, or executable foreign markup.');
  await page.click('#parts g[data-part-id="fz-200"]');
  const fritzingDetail=await page.$eval('#details',el=>el.textContent);
  assert.match(fritzingDetail,/Fritzing R1 · module: ResistorModuleID/);
  assert.match(fritzingDetail,/resistance: 470Ω/);
  assert.match(fritzingDetail,/Original Fritzing wire references: fz-400/,
    'Inspector must explain the exact source wire without claiming physical jumper fidelity.');
  assert.match(fritzingDetail,/displayed routes do not reproduce jumper bends or physical placement/);
  await page.screenshot({path:join(output,'imported-fritzing-sketch.png'),fullPage:true});
  // Import a real five-part Uno circuit from Fritzing connector identities.
  // Confirm the visibly selected original board is Atlas licensed artwork,
  // and the two source GND header holes become one electrical fanout.
  const fritzingUnoPath=join(root,'examples/fritzing-uno-leds.fz');
  const fritzingUnoRaw=readFileSync(fritzingUnoPath,'utf8');
  const expectedUno=await page.evaluate(raw=>
    window.CircuitAtlas.importFritzing(raw,'fritzing-uno-leds.fz'),fritzingUnoRaw);
  await (await page.$('#file')).uploadFile(fritzingUnoPath);
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().sourceImport?.parts?.[0]?.
    sourceModule==='arduino_Uno_Rev3(fix)',{timeout:15000});
  const openedUno=await page.evaluate(()=>window.CircuitAtlas.getDocument());
  assert.deepEqual(openedUno,expectedUno,'Uno source mapping must agree in browser.');
  assert.equal(openedUno.components[0].type,'uno-r3-populated',
    'Fritzing Open must not resurrect the inaccurate rectangular Uno.');
  assert.equal(openedUno.sourceImport.parts[0].sourceConnectorToAtlasPin.connector64,'connector64');
  assert.equal(openedUno.sourceImport.placement.mode,'diagrammatic-uno-side-gutter');
  assert.equal(openedUno.connections.length,6);
  const artwork=await page.evaluate(()=>{
    const board=document.querySelector('#parts g[data-part-id="fz-10"]');
    return {parts:board?.querySelectorAll('path,polygon,line,rect,circle')?.length||0};
  });
  assert(artwork.parts>40,'Imported Uno must expose original populated vectors, not an icon.');
  const ground=openedUno.sourceImport.nets.find(n=>n.pins.some(p=>
    p.component==='fz-10'&&p.pin==='connector88'));
  assert.equal(ground.pins.length,4,
    'Two physical GND header holes and both LED cathodes share one internal conductor.');
  const svgUno=await page.evaluate(()=>window.CircuitAtlas.exportSVG());
  assert.deepEqual(await page.evaluate(s=>window.CircuitAtlas.recoverSVG(s),svgUno),openedUno);
  assert(!/<image\\b|<foreignObject\\b|<script\\b/i.test(svgUno),
    'Source Uno drawings must never be embedded or fetched.');
  await page.click('#parts g[data-part-id="fz-10"]');
  assert.match(await page.$eval('#details',el=>el.textContent),
    /Fritzing Uno R3 · module: arduino_Uno_Rev3/);
  await page.screenshot({path:join(output,'imported-fritzing-uno.png'),fullPage:true});
  // A clean phone visit is more representative than taking a screenshot
  // during the desktop-to-mobile sidebar transform (which can leave the
  // temporarily moving parts library covering the source board).
  const importedPhone=await browser.newPage();
  await importedPhone.setViewport({width:375,height:667});
  await importedPhone.goto(base,{waitUntil:'networkidle0'});
  await importedPhone.waitForFunction(()=>Boolean(window.CircuitAtlas));
  await (await importedPhone.$('#file')).uploadFile(fritzingUnoPath);
  await importedPhone.waitForFunction(()=>
    window.CircuitAtlas.getDocument().sourceImport?.parts?.[0]?.sourceModule==='arduino_Uno_Rev3(fix)');
  await importedPhone.$eval('#zoom-fit',button=>button.click());
  await importedPhone.evaluate(()=>new Promise(resolve=>
    requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const mobileImported=await importedPhone.evaluate(()=>{
    const board=document.querySelector('#parts g[data-part-id="fz-10"]');
    const library=document.querySelector('#library-panel').getBoundingClientRect();
    const viewport=document.querySelector('#viewport').getBoundingClientRect();
    return {width:document.documentElement.scrollWidth,screen:innerWidth,
      board:!!board,source:window.CircuitAtlas.getDocument().components[0].type,
      usb:window.CircuitAtlas.getDocument().sourceImport.parts[0].representation,
      libraryRight:library.right,viewportWidth:viewport.width};
  });
  assert(mobileImported.board&&mobileImported.source==='uno-r3-populated');
  assert.equal(mobileImported.width,375,'Official imported artwork must not cause horizontal page overflow.');
  assert(mobileImported.libraryRight<=1,'A fresh mobile import must not hide the populated Uno under the Parts drawer.');
  assert(mobileImported.viewportWidth>=350,'The phone needs its own usable circuit canvas.');
  assert.match(mobileImported.usb,/USB left/);
  await importedPhone.screenshot({path:join(output,'imported-fritzing-uno-phone.png'),fullPage:true});
  await importedPhone.close();
  // An edited/imported diagram may have a real Uno and genuine wire endpoints,
  // but fail the narrow Sketch topology check. That must not strand its small
  // parts in an unreadable 22% whole-circuit phone thumbnail.
  const atypicalPhone=await browser.newPage();
  await atypicalPhone.setViewport({width:375,height:667});
  await atypicalPhone.goto(base,{waitUntil:'networkidle0'});
  await atypicalPhone.waitForFunction(()=>Boolean(window.CircuitAtlas));
  const breadSource=readFileSync(join(root,'examples/fritzing-half-breadboard.fz'),'utf8');
  const atypical=await atypicalPhone.evaluate(src=>{
    const draft=window.CircuitAtlas.importFritzing(src,'fritzing-half-breadboard.fz');
    // A legitimately incomplete wiring edit is not a verified LED circuit.
    draft.connections=draft.connections.filter(wire=>![wire.from,wire.to].some(
      end=>end.component==='fz-10'&&end.pin==='connector64'));
    delete draft.sourceImport; // do not falsely retain original import provenance
    window.CircuitAtlas.loadDocument(draft);
    return draft;
  },breadSource);
  assert.equal(atypical.components[0].type,'uno-r3-populated');
  assert.equal(atypical.components.filter(part=>part.type==='led'||part.type==='resistor').length,2);
  // New browser pages may inherit a saved draft and start in split mode.
  // Enter the reading workspace explicitly, then request a full-circuit Fit.
  // Do not assume localStorage is empty because this page is new.
  await atypicalPhone.$eval('#zoom-focus',button=>{
    if(button.textContent==='Read')button.click();
  });
  await atypicalPhone.waitForFunction(()=>document.querySelector('#zoom-focus').textContent==='Pins');
  await atypicalPhone.waitForFunction(()=>document.querySelector('#zoom-fit').textContent==='Fit');
  await atypicalPhone.$eval('#zoom-fit',button=>button.click());
  await atypicalPhone.waitForFunction(()=>Boolean(document.querySelector('#overview-view-parts')));
  await atypicalPhone.evaluate(()=>new Promise(resolve=>
    requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const beforeAtypical=await atypicalPhone.evaluate(()=>({
    document:window.CircuitAtlas.getDocument(),svg:window.CircuitAtlas.exportSVG(),
    zoom:parseInt(document.querySelector('#zoom-label').textContent,10),
    heading:document.querySelector('#overview-wiring .overview-heading-text').textContent,
    visible:!document.querySelector('#overview-wiring').hidden
  }));
  assert.match(beforeAtypical.heading,/Direct wires/);
  assert(beforeAtypical.visible,'Unsupported circuit still needs a readable Fit wiring ribbon');
  await atypicalPhone.screenshot({path:join(output,'mobile-unsupported-wired-parts-before.png'),fullPage:true});
  // Sketch cannot verify this imported/incomplete circuit. Trace should
  // STILL visit the exact two registered contacts of each existing wire,
  // not fabricate a complete LED path or strand the user at 19% Fit.
  const literalStops=atypical.connections.flatMap(wire=>[wire.from,wire.to]);
  assert(literalStops.length>=2);
  const originalLiteralSvg=beforeAtypical.svg;
  const originalLiteralDocument=beforeAtypical.document;
  const initialTrace=await atypicalPhone.evaluate(()=>{
    const button=document.querySelector('#trace-next');
    return {hidden:button.hidden,text:button.textContent,title:button.title};
  });
  assert(!initialTrace.hidden&&initialTrace.text==='Trace');
  assert.match(initialTrace.title,/Direct documented wire, not verified circuit behavior/);
  for(let i=0;i<2;i++){
    await atypicalPhone.click('#trace-next');
    await atypicalPhone.waitForFunction(({pin,wireNumber})=>{
      const contact=document.querySelector('[data-ui="focused-contact"]');
      const guide=document.querySelector('#group-reading-context .wire-reading-guide');
      return contact?.getAttribute('data-contact')===pin &&
        guide?.textContent.includes('Direct wire '+wireNumber+' of ');
    },{}, {pin:literalStops[i].pin,wireNumber:1});
    await atypicalPhone.evaluate(()=>new Promise(resolve=>
      requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const directStep=await atypicalPhone.evaluate(()=>({
      actualContact:document.querySelector('[data-ui="focused-contact"]')?.getAttribute('data-contact'),
      selected:document.querySelector('.wire-reading-end[aria-pressed="true"]')?.dataset.wireSide,
      firstHeight:document.querySelector('.wire-reading-end')?.getBoundingClientRect().height,
      guideHeight:document.querySelector('#group-reading-context')?.getBoundingClientRect().height,
      navHeights:[...document.querySelectorAll('.wire-reading-nav button')]
        .map(button=>button.getBoundingClientRect().height),
      status:document.querySelector('#status').textContent,
      zoom:document.querySelector('#zoom-label').textContent,
      screenWidth:document.documentElement.scrollWidth,
      document:window.CircuitAtlas.getDocument(),
      svg:window.CircuitAtlas.exportSVG()
    }));
    assert.equal(directStep.actualContact,literalStops[i].pin);
    assert.equal(directStep.selected,String(i));
    assert(directStep.firstHeight>=44,'Direct wire pair must have reachable 44px touch actions');
    assert(directStep.guideHeight<=120&&directStep.navHeights.every(h=>h>=44),
      'Incomplete-board Trace guide must be compact without sacrificing fingertip actions');
    assert.equal(directStep.zoom,'250%','Unknown topologies still magnify original registered pads');
    assert.match(directStep.status,/Direct wire 1 of /);
    assert.equal(directStep.screenWidth,375,'Trace cannot push Find off the iPhone');
    assert.deepEqual(directStep.document,originalLiteralDocument);
    assert.equal(directStep.svg,originalLiteralSvg,'Trace must never alter imported vector artwork');
    await atypicalPhone.screenshot({path:join(output,'mobile-375-incomplete-direct-wire-'+(i+1)+'.png'),fullPage:true});
  }
  await atypicalPhone.click('#zoom-fit');
  await atypicalPhone.waitForFunction(()=>document.querySelector('#zoom-label').textContent!=='250%');
  assert.equal(await atypicalPhone.evaluate(()=>window.CircuitAtlas.exportSVG()),originalLiteralSvg);
  // Return to the tiny overview to verify the independent View parts path.

  await atypicalPhone.click('#overview-view-parts');
  await atypicalPhone.waitForFunction(()=>!document.querySelector('#group-reading-context').hidden);
  const afterAtypical=await atypicalPhone.evaluate(()=>({
    document:window.CircuitAtlas.getDocument(),svg:window.CircuitAtlas.exportSVG(),
    zoom:parseInt(document.querySelector('#zoom-label').textContent,10),
    note:document.querySelector('#group-reading-context').textContent,
    screenWidth:document.documentElement.scrollWidth
  }));
  assert(afterAtypical.zoom>beforeAtypical.zoom*1.3,
    'View parts must actually improve scale over an unreadable full Uno+half-board Fit');
  assert.match(afterAtypical.note,/Wired parts/);
  assert.equal(afterAtypical.screenWidth,375);
  assert.deepEqual(afterAtypical.document,beforeAtypical.document);
  assert.equal(afterAtypical.svg,beforeAtypical.svg);
  await atypicalPhone.screenshot({path:join(output,'mobile-unsupported-wired-parts-closeup.png'),fullPage:true});
  await atypicalPhone.click('#zoom-fit');
  await atypicalPhone.waitForFunction(()=>document.querySelector('#group-reading-context').hidden);
  await atypicalPhone.close();
  // Browser Open must preserve the source-proven four-leg switch contact
  // buses while representing both source switches as two-terminal Atlas parts.
  const buttonPath=join(root,'examples/fritzing-buttons.fz');
  await (await page.$('#file')).uploadFile(buttonPath);
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().sourceImport?.parts?.
    some(p=>p.sourceModule==='20A9BBEE34_ST'),{timeout:15000});
  const browserButtons=await page.evaluate(()=>window.CircuitAtlas.getDocument());
  assert.deepEqual(browserButtons.components.map(c=>c.type),['uno-r3-populated','button','button']);
  assert.equal(browserButtons.connections.length,4);
  assert.deepEqual(browserButtons.sourceImport.parts[1].sourceConnectorToAtlasPin,
    {connector0:'1',connector1:'1',connector2:'2',connector3:'2'});
  await page.click('#parts g[data-part-id="fz-20"]');
  assert.match(await page.$eval('#details',el=>el.textContent),
    /four physical legs and artwork are not reproduced/,
    'Physical-versus-logical switch fidelity warning must be visible to the user.');
  const svgButtons=await page.evaluate(()=>window.CircuitAtlas.exportSVG());
  assert.deepEqual(await page.evaluate(s=>window.CircuitAtlas.recoverSVG(s),svgButtons),
    browserButtons,'Button connector buses must survive portable editable SVG export.');
  assert(!/<image\b|<foreignObject\b|<script\b/i.test(svgButtons),
    'Imported button art must be native licensed vectors, not Fritzing graphics.');
  // Nano imports must use original populated vector pads, with both physical
  // ground header positions electrically common but no fictional jumper.
  const nanoFritzingPath=join(root,'examples/fritzing-nano-leds.fz');
  await (await page.$('#file')).uploadFile(nanoFritzingPath);
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().sourceImport?.parts?.
    some(p=>p.sourceModule==='Arduino Nano3(fix)'),{timeout:15000});
  const browserNano=await page.evaluate(()=>window.CircuitAtlas.getDocument());
  assert.equal(browserNano.components[0].type,'nano-populated');
  assert.equal(browserNano.connections.length,6);
  const nanoGroundNet=browserNano.sourceImport.nets.find(n=>n.pins.some(p=>
    p.component==='fz-10'&&p.pin==='4'));
  assert.equal(nanoGroundNet.pins.length,4);
  const nanoVector=await page.evaluate(()=>window.CircuitAtlas.exportSVG());
  assert.deepEqual(await page.evaluate(s=>window.CircuitAtlas.recoverSVG(s),nanoVector),browserNano);
  assert(!/<image\\b|<foreignObject\\b|<script\\b/i.test(nanoVector));
  await page.click('#parts g[data-part-id="fz-10"]');
  assert.match(await page.$eval('#details',el=>el.textContent),
    /Source-verified 30-pin Nano Rev3/);
  const nanoVisual=await page.evaluate(()=>{
    const drawing=document.querySelector('#drawing');
    const nano=drawing.querySelector('g[data-part-id="fz-10"]');
    return {visible:!!nano,paths:nano?.querySelectorAll('path,line,rect,circle,polygon').length||0,
      labels:nano?.querySelectorAll('text').length||0};
  });
  assert(nanoVisual.visible&&nanoVisual.paths>20,
    'Imported Nano must use real editable populated-board vector paths.');
  // No screenshot generated: the assertion inspects live vector artwork.

  // Import actual Fritzing half-board electrical buses through browser Open.
  const halfPath=join(root,'examples/fritzing-half-breadboard.fz');
  await (await page.$('#file')).uploadFile(halfPath);
  await page.waitForFunction(()=>window.CircuitAtlas.getDocument().sourceImport?.parts?.
    some(p=>p.sourceModule==='HalfBreadboardModuleID'),{timeout:15000});
  const browserHalf=await page.evaluate(()=>window.CircuitAtlas.getDocument());
  assert.deepEqual(browserHalf.components.map(c=>c.type),
    ['uno-r3-populated','breadboard-half','resistor','led']);
  assert.equal(browserHalf.connections.length,5);
  assert.equal(browserHalf.sourceImport.placement?.mode,'diagrammatic-external-gutters',
    'The browser and command-line importer must agree on diagrammatic placement.');
  const laidOut=await page.evaluate(()=>{
    const routes=window.CircuitAtlas.inspectRoutes();
    const doc=window.CircuitAtlas.getDocument(),board=doc.components.find(p=>p.id==='fz-20');
    return {unroutable:routes.filter(r=>!r.routed).length,
      rotations:doc.components.filter(p=>p.rotation).map(p=>[p.id,p.rotation]),
      boardX:board.x};
  });
  assert.equal(laidOut.unroutable,0,'Placed diagram wires must route clear of component artwork.');
  assert.equal(browserHalf.sourceImport.placement.routing.finalBlocked,0,
    'Imported diagram must include measured router clearance evidence.');
  assert(browserHalf.sourceImport.placement.routing.finalWireLength<3000,
    'Browser result must avoid unnecessarily long perimeter wire detours.');
  assert(laidOut.boardX>1000,'Breadboard must reserve a dedicated gutter outside the full-sized Uno.');
  assert.deepEqual(laidOut.rotations,[['fz-30',180]],
    'The physical hole remains fixed while the logical resistor symbol faces it.');
  const halfArt=await page.evaluate(()=>{
    const board=document.querySelector('#parts g[data-part-id="fz-20"]');
    return {present:!!board,circles:board?.querySelectorAll('circle').length||0};
  });
  assert(halfArt.present&&halfArt.circles>=420,
    'Half board must contain 420 independently authored socket vectors.');
  const halfPins=await page.evaluate(()=>{
    const group=document.querySelector('#parts g[data-part-id="fz-20"]');
    const hits=[...group.querySelectorAll('[data-ui="hit"]')];
    return {hits:hits.length,radius:hits[0]?.getAttribute('r'),
      ordinaryDots:group.querySelectorAll('circle[data-pin]:not([data-ui="hit"])').length};
  });
  assert.deepEqual(halfPins,{hits:420,radius:'6.6',ordinaryDots:0},
    'Render source artwork without duplicated gold socket dots or overlapping hit regions.');
  await page.click('#parts g[data-part-id="fz-20"]');
  assert.match(await page.$eval('#details',el=>el.textContent),/420 historical/);
  assert.match(await page.$eval('#details',el=>el.textContent),/Diagram layout only: parts are NOT inserted/);
  await page.click('#parts g[data-part-id="fz-30"]');
  assert.match(await page.$eval('#details',el=>el.textContent),/Original Fritzing view position: 480, 80/);
  await page.click('#parts g[data-part-id="fz-20"]');
  const halfSvg=await page.evaluate(()=>window.CircuitAtlas.exportSVG());
  assert.deepEqual(await page.evaluate(s=>window.CircuitAtlas.recoverSVG(s),halfSvg),browserHalf);
  assert(!/<image\\b|<foreignObject\\b|<script\\b/i.test(halfSvg));
  // Examine actual source pin identities, not color or approximate proximity.
  // The editor renders contact highlights as transient native SVG only.
  assert.equal(await page.evaluate(()=>
    window.CircuitAtlas.inspectBus('fz-20','W1').internalPins.length),25);
  await page.select('#inspect-pin','W1');
  await page.click('#inspect-bus');
  assert.equal(await page.$$eval('[data-ui="bus-internal"]',n=>n.length),25);
  assert.equal(await page.$$eval('[data-ui="bus-external"]',n=>n.length),6,
    'One wired GND socket exposes all five physical Uno ground holes on the same electrical net.');
  assert.match(await page.$eval('#bus-report',el=>el.textContent),
    /25 internally connected contacts.*Rails are not inherently powered/);
  const busBefore=await page.evaluate(()=>window.CircuitAtlas.getDocument());
  await page.select('#inspect-pin','A1');
  await page.click('#inspect-bus');
  assert.equal(await page.$$eval('[data-ui="bus-internal"]',n=>n.length),5);
  assert.equal(await page.$$eval('[data-ui="bus-external"]',n=>n.length),2);
  await page.select('#inspect-pin','X1');
  await page.click('#inspect-bus');
  assert.equal(await page.$$eval('[data-ui="bus-internal"]',n=>n.length),25);
  assert.equal(await page.$$eval('[data-ui="bus-external"]',n=>n.length),0,
    'A rail without a wire must not appear connected to ground or power.');
  assert.deepEqual(await page.evaluate(()=>window.CircuitAtlas.getDocument()),busBefore,
    'Contact probing must never change editable circuit data.');
  // No generated raster artifact is needed to check the vector overlays.


  // FZZ is an ordinary ZIP containing a sketch. Exercise actual browser raw
  // DEFLATE and checksum validation, not only the Node command-line decoder.
  const fzzPath=join(output,'fritzing-browser-test.fzz');
  execFileSync('python3',['-c',
    'import sys,zipfile; z=zipfile.ZipFile(sys.argv[2],"w",zipfile.ZIP_DEFLATED); z.write(sys.argv[1],"sketch.fz"); z.close()',
    fritzingPath,fzzPath]);
  await page.evaluate(()=>window.CircuitAtlas.loadDocument({version:1,components:[],connections:[]}));
  await (await page.$('#file')).uploadFile(fzzPath);
  await page.waitForFunction(()=>
    window.CircuitAtlas.getDocument().sourceImport?.filename==='fritzing-browser-test.fzz',
    {timeout:15000});
  const fromFzz=await page.evaluate(()=>window.CircuitAtlas.getDocument());
  assert.deepEqual(fromFzz.components,importedFritzing.components);
  assert.deepEqual(fromFzz.connections,importedFritzing.connections);
  assert(!/Import failed/.test(await page.$eval('#status',el=>el.textContent)));
  assert.deepEqual(errors,[]);

  console.log('Browser smoke test passed: registry, SVG and JSON bidirectional recovery, geometry tamper rejection, sample, undo/redo, wiring, short detection, KiCad and Fritzing importing, obstacle-aware routing, fan-outs, insulated bridges and mobile layouts.');
} finally {
  await browser.close();
  server.close();
}
