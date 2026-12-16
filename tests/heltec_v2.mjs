import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const Handoff=require('../circuit-handoff.js');
const registry=JSON.parse(readFileSync(new URL('../registry/components.json',import.meta.url),'utf8'));
const board=registry.components['heltec-lora32-v2'];
assert(board,'The V2 reference must be in the actual browser/agent registry');
assert.equal(board.physical.unitsPerMm,14);
assert.equal(board.physical.holePitchMm,2.54);
assert(Math.abs(board.size.w-50.2*14)<1e-9);
assert(Math.abs(board.size.h-25.5*14)<1e-9);
assert.equal(board.pins.length,36);
assert.equal(new Set(board.pins.map(p=>p.id)).size,36);
const pin=id=>{const p=board.pins.find(x=>x.id===id);assert(p,id);return p;};
const top=['GND','3V3','3V3','36','37','38','39','34','35','32','33','25','26','27','14','12','13','21'];
const bottom=['GND','5V','Vext','Vext','RX','TX','RST','0','22','19','23','18','5','15','2','4','17','16'];
for(const [row,labels] of [['J3',top],['J2',bottom]]){
  labels.forEach((signal,i)=>{
    const p=pin(row+'-'+String(i+1).padStart(2,'0'));
    assert.equal(p.signal,signal);
    assert(Math.abs(p.x-(i*2.54+(50.2-17*2.54)/2)*14)<1e-9);
    assert(Math.abs(p.y-(row==='J3'?1.27*14:(25.5-1.27)*14))<1e-9);
    if(i)assert.equal(Math.round((p.x-pin(row+'-'+String(i).padStart(2,'0')).x)*100)/100,35.56);
  });
}
assert(pin('J3-08').role.includes('LoRa DIO2'));
assert(pin('J2-14').role.includes('OLED SCL'));
assert(pin('J3-18').role.includes('Vext'));
assert.equal(board.powerPins.supply,'J3-02');
assert.equal(board.powerPins.ground,'J3-01');
assert.deepEqual(board.nets,[['J2-01','J3-01'],['J3-02','J3-03'],['J2-03','J2-04']]);
assert(board.artwork.accuracy.includes('illustrative'));
assert(board.artwork.accuracy.includes('centered'));
assert.equal(board.artwork.license,'CC0-1.0');
assert(board.art.every(s=>['rect','line','path','text','circle','polygon','polyline','ellipse'].includes(s.tag)));
assert.equal(board.art.filter(s=>s.tag==='circle').length,36*2+2,
  'Exactly 36 copper rings plus two RF connector circles, no unregistered fake holes');
const project=JSON.parse(readFileSync(new URL('../examples/hackerbox-0066-heltec-v2.json',import.meta.url),'utf8'));
assert.deepEqual(Handoff.decode(Handoff.encode(project)),project);
assert.equal(project.connections.length,0,'Do not invent any external wiring or claim kit revision');
console.log('Heltec V2 original vector: 50.2 x 25.5 mm, ordered 36 pinouts, 2.54 mm pitch, provenance and editable link passed');
