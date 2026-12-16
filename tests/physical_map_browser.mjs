import assert from 'node:assert/strict';
import {existsSync,mkdirSync,readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {resolve,dirname,join,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import puppeteer from 'puppeteer-core';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const types={'.html':'text/html','.js':'application/javascript','.json':'application/json','.svg':'image/svg+xml'};
const server=createServer((req,res)=>{
  const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const file=resolve(root,'.'+(name==='/'?'/index.html':name));
  if(!file.startsWith(root+'/')||!existsSync(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',types[extname(file)]||'text/plain');
  res.end(readFileSync(file));
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const url='http://127.0.0.1:'+server.address().port+'/';
const path=process.env.CHROME_BIN||['/usr/bin/chromium','/usr/bin/google-chrome','/usr/bin/google-chrome-stable'].find(existsSync);
const browser=await puppeteer.launch({executablePath:path,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
mkdirSync(join(root,'browser-artifacts'),{recursive:true});
try{
  for(const width of [375,1440]){
    const page=await browser.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.setViewport({width,height:width===375?667:900,deviceScaleFactor:1});
    await page.goto(url,{waitUntil:'networkidle0'});
    await page.waitForFunction(()=>!!window.CircuitAtlas);
    const before=await page.evaluate(()=>({data:JSON.stringify(window.CircuitAtlas.getDocument()),svg:window.CircuitAtlas.exportSVG()}));
    const fitHidden=await page.$eval('#physical-map',node=>node.hidden);
    assert.equal(fitHidden,true,'Fit must not clutter full-circuit view');
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    // Real separate button clicks. A single synchronous 11-click loop can race
    // the pending ResizeObserver Fit and misdiagnose an actual desktop redraw.
    for(let i=0;i<7;i++)await page.click('#zoom-in');
    await page.waitForFunction(()=>!document.querySelector('#physical-map').hidden,{timeout:5000});
    const state=await page.evaluate(()=>{
      const host=document.querySelector('#physical-map');
      const vp=document.querySelector('#viewport').getBoundingClientRect();
      const r=host.getBoundingClientRect(),svg=document.querySelector('#physical-map-svg');
      const view=svg.querySelector('[data-map-visible]');
      return {viewport:{left:vp.left,right:vp.right,top:vp.top,bottom:vp.bottom},
        rect:{left:r.left,right:r.right,top:r.top,bottom:r.bottom},
        parts:svg.querySelectorAll('[data-map-part]').length,
        box:[Number(view.getAttribute('width')),Number(view.getAttribute('height'))],
        world:svg.viewBox.baseVal.width,scroll:document.querySelector('#viewport').scrollLeft,
        overflow:document.documentElement.scrollWidth-innerWidth};
    });
    assert.equal(state.parts,4,'Mini-map must show exact live registered starter components');
    assert(state.box.every(n=>Number.isFinite(n)&&n>0),'Viewport frame must have valid area');
    assert(state.box[0]<state.world*.975,'Zoomed camera frame must be narrower than whole circuit');
    assert(state.rect.left>=state.viewport.left-1&&state.rect.right<=state.viewport.right+1,
      'Mini-map must fit inside visible editor width');
    assert(state.rect.top>=state.viewport.top-1&&state.rect.bottom<=state.viewport.bottom+1,
      'Mini-map must fit inside visible editor height');
    assert(state.overflow<=1,'No document-wide horizontal overflow');
    await page.screenshot({path:join(root,'browser-artifacts','physical-map-'+width+'.png'),fullPage:true});
    await page.mouse.click(state.rect.left+(state.rect.right-state.rect.left)*.8,
      state.rect.top+(state.rect.bottom-state.rect.top)*.64);
    await page.waitForFunction(initial=>document.querySelector('#viewport').scrollLeft!==initial,
      {timeout:3000},state.scroll);
    const after=await page.evaluate(()=>({data:JSON.stringify(window.CircuitAtlas.getDocument()),svg:window.CircuitAtlas.exportSVG()}));
    assert.deepEqual(after,before,'Map navigation must not alter electrical data or SVG export');
    await page.click('[data-map-hide]');
    assert.equal(await page.$eval('#physical-map',n=>n.hidden),true);
    await page.click('#zoom-fit');
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    // Real separate button clicks. A single synchronous 11-click loop can race
    // the pending ResizeObserver Fit and misdiagnose an actual desktop redraw.
    for(let i=0;i<7;i++)await page.click('#zoom-in');
    await page.waitForFunction(()=>!document.querySelector('#physical-map').hidden,{timeout:5000}).catch(async error=>{
      const diagnosis=await page.evaluate(()=>{
        const host=document.querySelector('#physical-map'),vp=document.querySelector('#viewport'),
          original=document.querySelector('#drawing');
        return {hidden:host.hidden,hostCSS:getComputedStyle(host).display,
          mode:vp.dataset.view,focus:document.querySelector('main').className,
          zoom:document.querySelector('#zoom-label').textContent,
          rect:vp.getBoundingClientRect().toJSON(),
          drawing:original.getBoundingClientRect().toJSON(),
          fitButton:document.querySelector('#zoom-fit').textContent,
          status:document.querySelector('#status').textContent.slice(0,170)};
      });
      throw Error('Map failed to return after Fit and magnification: '+JSON.stringify(diagnosis)+'; '+error.message);
    });
    // The phone deliberately hides the mode rail in Physical. Its header Views
    // control is the real reachable route; desktop has the visible mode rail.
    if(width===375)await page.click('#view-menu');
    else await page.click('[data-display-view="schematic"]');
    const schematicHidden=await page.$eval('#physical-map',n=>getComputedStyle(n).display==='none');
    assert(schematicHidden,'No physical map in symbolic schematic');
    assert.deepEqual(errors,[],'No browser errors');
    await page.close();
  }
  console.log('375px and desktop physical mini-map interaction, geometry, preservation and screenshots passed.');
}finally{await browser.close();await new Promise(ok=>server.close(ok));}
