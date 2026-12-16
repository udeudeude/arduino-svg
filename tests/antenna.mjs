import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const Antenna=require('../antenna-design.js');

const q=Antenna.design({frequencyMHz:915,radials:4,droopDeg:45,allowanceMm:5});
assert(Math.abs(q.quarterWaveMm-81.9105)<0.001,'c/4f is a physical quantity, not a hand-coded cut list');
assert(Math.abs(q.initialCutMm-q.quarterWaveMm-5)<1e-9);
assert(Math.abs(q.horizontalRadiusMm-q.radialDropMm)<1e-9);
assert.deepEqual(Antenna.manifest(q).connections,[
  {from:'SMA center contact',to:'vertical radiator'},
  {from:'SMA outer shell',to:'4 sloping radial conductors'}
]);
for(const frequencyMHz of [300,433,868,915,1200,2450,3000]){
  for(const radials of [3,4,8]){
    for(const droopDeg of [0,30,45,75]){
      const d=Antenna.design({frequencyMHz,radials,droopDeg,allowanceMm:3});
      assert(Math.abs(d.quarterWaveMm-Math.hypot(d.horizontalRadiusMm,d.radialDropMm))<1e-9);
      assert.equal(d.initialCutMm,d.quarterWaveMm+3);
      const desktop=Antenna.svg(d),phone=Antenna.mobileSvg(d);
      assert.match(desktop,/viewBox="0 0 1060 665"/);
      assert.match(phone,/viewBox="0 0 380 815"/);
      assert.match(desktop,/Center pin → upright radiator/);
      assert.match(phone,/Verify no center-to-shield short/);
      assert(!desktop.includes('M273 360L')&&!phone.includes('M178 298L'),
        'No ground radial may start at the signal center contact');
      assert(!desktop.includes('M770 288L')&&!phone.includes('M188 628L'),
        'Ground radial spokes begin outside the feed-center contact');
      for(const source of [desktop,phone]){
        assert(!source.includes('NaN')&&!source.includes('Infinity'));
        assert(!/<script|onload=|onerror=/i.test(source));
        assert.equal((source.match(/<svg\b/g)||[]).length,1);
        assert.equal((source.match(/<\/svg>/g)||[]).length,1);
      }
      const m=Antenna.manifest(d);
      assert.equal(m.version,1);
      assert.equal(m.connections.length,2);
      assert(m.checks.some(t=>/shorted/.test(t)));
    }
  }
}
for(const candidate of [
  {frequencyMHz:0},{frequencyMHz:Infinity},{frequencyMHz:'1e100'},
  {radials:2},{radials:4.5},{radials:9},{droopDeg:-1},
  {droopDeg:90},{allowanceMm:-1},{allowanceMm:30}
])assert.throws(()=>Antenna.design(candidate));

// The responsive diagram is emphatically not a print-scale drawing.
// This separate A4 file has real millimeter dimensions, metrology marks and
// an exact 100 mm horizontal reference against printer auto-scaling.
for(const frequencyMHz of [300,433,868,915,1200,3000]){
  for(const allowanceMm of [0,3,5,20]){
    const d=Antenna.design({frequencyMHz,radials:4,droopDeg:45,allowanceMm});
    const art=Antenna.cutTemplateSvg(d);
    const usesA4=d.initialCutMm>250, width=usesA4?210:215.9, height=usesA4?297:279.4;
    assert(art.includes('width="'+width+'mm" height="'+height+'mm" viewBox="0 0 '+width+' '+height+'"'));
    const calY=usesA4?288:269, baseline=usesA4?279:260;
    assert(art.includes('id="calibration-100mm" x1="85" y1="'+calY+'" x2="185" y2="'+calY+'"'));
    const start=art.match(/id="cut-start" x1="43" y1="([\d.]+)" x2="76" y2="([\d.]+)"/);
    const theoretical=art.match(/id="cut-nominal" x1="43" y1="([\d.]+)" x2="76" y2="([\d.]+)"/);
    assert(start&&theoretical,'Both cut-reference marks must be measured in SVG user-space millimeters');
    assert.equal(start[1],start[2]);
    assert.equal(theoretical[1],theoretical[2]);
    assert(Math.abs((baseline-Number(start[1]))-d.initialCutMm)<0.00001,'initial mark is real material length');
    assert(Math.abs((baseline-Number(theoretical[1]))-d.quarterWaveMm)<0.00001,'nominal marker uses true scale');
    assert(Number(start[1])>=8,'initial marker must remain within practical A4 print margin');
    assert.match(art,/Print at 100 percent on the declared Letter or A4 paper size/);
    assert.match(art,/If not 100 mm, DO NOT CUT/);
    assert.match(art,/data-license="CC0-1.0"/);
    assert(!/<script|onload=|onerror=|\bNaN\b|\bInfinity\b/i.test(art));
    const metadata=art.match(/<metadata[^>]*>([^<]+)<\/metadata>/);
    assert(metadata);
    const audit=JSON.parse(metadata[1].replace(/&amp;/g,'&'));
    assert.equal(audit.format,'circuit-atlas/antenna-print-ruler');
    assert.equal(audit.page.widthMm,width);
    assert.equal(audit.page.heightMm,height);
    assert.equal(audit.page.paper,usesA4?'A4':'US Letter');
    assert.equal(audit.ruler.calibration.x2mm-audit.ruler.calibration.x1mm,100);
    assert.equal(audit.antenna.design.frequencyMHz,frequencyMHz);
    assert.equal(audit.antenna.design.allowanceMm,allowanceMm);
  }
}

console.log('Ground-plane 915 MHz design and 84 geometry combinations and 24 physical 1:1 rulers passed');
