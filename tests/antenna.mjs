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
console.log('Ground-plane 915 MHz design and 84 geometry combinations passed');
