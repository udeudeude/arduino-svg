import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const Bands=require('../resistor-bands.js');
const art={art:[38,50,62,75,24].map(x=>({tag:'rect',attrs:{x,fill:'neutral'}}))};
const model={generatedDesign:{led:{seriesResistorOhms:820,resistorTolerancePercent:5}}};
const resistor={type:'resistor',label:'R1 · 820 Ω'};
assert.deepEqual(Bands.encodeFourBands(820),['#747c83','#ba352c','#67432f','#c6a046']);
assert.deepEqual(Bands.encodeFourBands(1000),['#67432f','#161d21','#ba352c','#c6a046']);
assert.deepEqual(Bands.encodeFourBands(560),['#367b48','#385e9a','#67432f','#c6a046']);
assert.equal(Bands.nominalOhms('R1 · 1 kΩ'),1000);
assert.equal(Bands.nominalOhms('R1 · 820 ohms'),820);
assert.equal(Bands.nominalOhms('R1'),null);
assert.equal(Bands.encodeFourBands(820.3),null);
const colored=Bands.artFor(resistor,model,art).filter(s=>s.attrs['data-resistor-band']);
assert.deepEqual(colored.map(s=>s.attrs.fill),Bands.encodeFourBands(820));
assert.equal(Bands.artFor({type:'resistor',label:'R1'},model,art),art.art);
assert.equal(Bands.artFor({type:'resistor',label:'R1 · 1 kΩ'},model,art),art.art);
assert.equal(Bands.artFor(resistor,{generatedDesign:{led:{seriesResistorOhms:820,resistorTolerancePercent:1}}},art),art.art);
assert.equal(Bands.artFor(resistor,{},art),art.art);
const persisted={...resistor,resistanceOhms:820,resistorTolerancePercent:5};
assert.deepEqual(Bands.forPart(persisted,{}),Bands.encodeFourBands(820),
  'Moving a component removes the design estimate, not its nominal resistance');
assert.equal(Bands.forPart({...persisted,label:'R1 · 560 Ω'},{}),null,
  'Do not paint resistor bands when a changed label disagrees with saved specification');
assert.equal(Bands.forPart({...persisted,resistorTolerancePercent:1},{}),null,
  'A 5%-tolerance gold stripe must not be painted on a 1% resistor');
assert.equal(Bands.artFor({type:'led',label:'820 Ω'},model,art),art.art);
console.log('PASS: resistor art only codes explicitly modeled resistance and tolerance');
