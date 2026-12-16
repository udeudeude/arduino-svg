import assert from 'node:assert/strict';
import {existsSync,mkdirSync,readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {dirname,extname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import puppeteer from 'puppeteer-core';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const server=createServer((req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const file=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
  if(!file.startsWith(root+'/')||!existsSync(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',({'.html':'text/html','.js':'application/javascript','.svg':'image/svg+xml'})[extname(file)]||'text/plain');
  res.end(readFileSync(file));
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const browser=await puppeteer.launch({
  executablePath:process.env.CHROME_BIN||['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium'].find(existsSync),
  headless:true,args:['--no-sandbox','--disable-dev-shm-usage']
});
const out=join(root,'browser-artifacts');mkdirSync(out,{recursive:true});
const page=await browser.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));
try{
  const base='http://127.0.0.1:'+server.address().port+'/antenna.html';
  for(const [kind,width,height] of [['mobile',375,812],['desktop',1366,860]]){
    await page.setViewport({width,height,isMobile:width===375,hasTouch:width===375,deviceScaleFactor:2});
    await page.goto(base+'?f=915&r=4&a=45&extra=5',{waitUntil:'networkidle0'});
    const state=await page.evaluate(()=>{
      const d=window.CircuitAntenna.design({frequencyMHz:915,radials:4,droopDeg:45,allowanceMm:5});
      return {scrollWidth:document.documentElement.scrollWidth,viewport:innerWidth,
        nominal:document.querySelector('#nominal').textContent,
        wires:document.querySelector('#total').textContent,
        mobileVisible:getComputedStyle(document.querySelector('#mobile-art')).display!=='none',
        svg:document.querySelector('.drawing svg')?.outerHTML,
        dimension:window.CircuitAntenna.manifest(d).design.quarterWaveMm,
        buttons:[...document.querySelectorAll('button')].map(b=>b.getBoundingClientRect().height)};
    });
    assert.equal(state.viewport,width);
    assert.equal(state.scrollWidth,width,'A dimensioned drawing must never cause horizontal document scrolling');
    assert.equal(state.mobileVisible,width===375);
    assert.equal(state.nominal,'81.91 mm');
    assert.equal(state.wires,'5');
    assert(Math.abs(state.dimension-81.9105)<0.001);
    assert(state.buttons.every(h=>h>=44),'Touch controls must be at least 44 CSS pixels high');
    assert.match(state.svg,/ground-plane antenna/i);

    assert((await page.$('#cut-template')),'The phone and desktop must offer the physical ruler directly');
    const exported=await page.evaluate(async()=>{
      const oldCreate=URL.createObjectURL,oldClick=HTMLAnchorElement.prototype.click;
      let payload=null,filename='';
      try{
        URL.createObjectURL=blob=>{payload=blob;return 'blob:circuit-atlas-test';};
        HTMLAnchorElement.prototype.click=function(){filename=this.download;};
        document.querySelector('#cut-template').click();
        return {filename,svg:payload?await payload.text():null,
          notice:document.querySelector('#notice').textContent};
      }finally{
        URL.createObjectURL=oldCreate;
        HTMLAnchorElement.prototype.click=oldClick;
      }
    });
    assert.match(exported.filename,/1to1-915MHz\.svg$/);
    assert.match(exported.svg,/width="215.9mm" height="279.4mm" viewBox="0 0 215.9 279.4"/);
    assert.match(exported.svg,/id="calibration-100mm" x1="85" y1="269" x2="185" y2="269"/);
    assert.match(exported.notice,/verify the 100 mm bar/);

    if(width===375){
      await page.$eval('#frequency',el=>{el.value='868';el.dispatchEvent(new Event('input',{bubbles:true}));});
      assert.equal(await page.$eval('#nominal',el=>el.textContent),'86.35 mm');
      assert.match(page.url(),/\?f=868/);
      await page.$eval('#reset',b=>b.click());
      assert.equal(await page.$eval('#nominal',el=>el.textContent),'81.91 mm');
    }
    await page.screenshot({path:join(out,'hackerbox-0066-antenna-'+kind+'.png'),fullPage:true});
  }

  // Render the actual exported ruler at CSS physical-unit size. This captures
  // the printable SVG itself, not a mock graphic or the responsive concept art.
  const ruler=await page.evaluate(()=>window.CircuitAntenna.cutTemplateSvg({
    frequencyMHz:915,radials:4,droopDeg:45,allowanceMm:5
  }));
  await page.setViewport({width:1100,height:1200,deviceScaleFactor:1});
  await page.setContent('<!doctype html><html><body style="margin:12px;background:#dde1e0">'+ruler+'</body></html>');
  const printed=await page.$eval('svg',e=>{
    const box=e.getBoundingClientRect();
    return {width:box.width,height:box.height,content:e.outerHTML,
      cal:e.querySelector('#calibration-100mm')?.getAttribute('x2')-
        e.querySelector('#calibration-100mm')?.getAttribute('x1'),
      labelsOverlap:(()=>{
        const a=e.querySelector('#feed-zero-label').getBBox();
        const b=e.querySelector('#calibration-heading').getBBox();
        return a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;
      })()};
  });
  assert(Math.abs(printed.width-215.9*96/25.4)<1,'CSS must respect millimeter page width');
  assert(Math.abs(printed.height-279.4*96/25.4)<1,'CSS must respect millimeter page height');
  assert.equal(printed.cal,100,'Printed bar has exactly 100 SVG millimeter units');
  assert.equal(printed.labelsOverlap,false,'Electrical feed-zero and printer calibration labels must never overlap');
  await page.screenshot({path:join(out,'hackerbox-0066-antenna-actual-size-ruler.png'),fullPage:true});

  assert.deepEqual(errors,[],'JavaScript runtime failures: '+errors.join('; '));
  console.log('375px and desktop antenna workbench, editable URL, actual-size SVG download, live calculations and screenshots: passed');
}finally{
  await browser.close();
  await new Promise(ok=>server.close(ok));
}
