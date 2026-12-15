import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const components=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8')).components;
const unit=14,pitch=2.54*unit;
const mini=components['breadboard-254'],half=components['breadboard-half-254'];
const originalMini=components.breadboard,originalHalf=components['breadboard-half'];
const equal=(a,b)=>Math.abs(a-b)<.00011;
for(const [old,newPart] of [[originalMini,mini],[originalHalf,half]]) {
  assert(newPart,'The physical breadboard must exist in the downloadable registry');
  assert.equal(newPart.physical.unitsPerMm,unit);
  assert.equal(newPart.physical.holePitchMm,2.54);
  assert.equal(newPart.physical.housing,'illustrative','Do not claim unverified real-world housing dimensions');
  assert.deepEqual(newPart.pins.map(p=>p.id).sort(),old.pins.map(p=>p.id).sort(),
    'Upgrading must preserve every electrical pin identity');
  assert.deepEqual(newPart.nets,old.nets,'Upgrading cannot invent or lose conductive strips');
  assert.equal(new Set(newPart.pins.map(p=>p.id)).size,newPart.pins.length);
  assert(newPart.artwork.accuracy.includes('illustrative'),
    'User-visible provenance must disclose the unverified shell');
}
const pin=(part,id)=>part.pins.find(p=>p.id===id);
assert(equal(pin(mini,'a2').x-pin(mini,'a1').x,pitch));
assert(equal(pin(mini,'b2').x-pin(mini,'b1').x,pitch));
assert(equal(pin(mini,'b1').y-pin(mini,'a1').y,pitch));
assert(equal(pin(mini,'j1').y-pin(mini,'i1').y,pitch));
assert(equal(pin(mini,'g1').y-pin(mini,'f1').y,pitch));
assert(equal(pin(mini,'f1').y-pin(mini,'e1').y,pitch*3),
  'The 7.62 mm breadboard centre channel must match the source-scaled half breadboard');
assert(equal(pin(mini,'P2').x-pin(mini,'P1').x,pitch));
assert(equal(pin(mini,'f1').y-pin(mini,'e1').y,
  pin(half,'F1').y-pin(half,'E1').y),
  'Mini and 420-hole boards must share the same 7.62 mm E/F trench');
assert.equal(mini.art.filter(s=>s.tag==='circle').length,mini.pins.length*2,
  'Original vector must depict the real registered holes, not painted pseudo-holes');
assert.equal(mini.pinDisplay,'none','Do not overlay fake markers atop holes');
for(const id of ['A1','A2','B1','C1','E1','F1','G1'])assert(pin(half,id));
assert(equal(pin(half,'A2').x-pin(half,'A1').x,pitch),
  'The 420-hole Fritzing source has 2.54 mm column pitch');
assert(equal(pin(half,'B1').y-pin(half,'A1').y,pitch),
  'The 420-hole source has 2.54 mm row pitch');
assert(half.art.every(s=>typeof s.attrs.transform==='string'&&s.attrs.transform.startsWith('scale(')),
  'The entire original half-board silhouette must scale with the physical holes');
const official=components['uno-r3-populated'];
const digital=pin(official,'connector51'),digital2=pin(official,'connector52');
assert(Math.abs(Math.abs(digital.x-digital2.x)-pitch)<=.07,
  'Arduino header reference must be on the same 14-unit/mm physical scale');
assert(official.size.w>1000 && half.size.w>official.size.w,
  'A 32-column 2.54 mm breadboard must not be drawn half the width of an Uno');
assert.equal(originalMini.size.w,310);
assert.equal(originalHalf.size.w,510);
assert.equal(originalMini.warning.includes('Conceptual'),true,
  'Old saved documents keep their original geometry explicitly marked illustrative');
console.log('Pass: 120-hole and 420-hole physical boards, all buses, 2.54 mm metric scale, intact legacy connectors.');
