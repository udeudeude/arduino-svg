import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
const require=createRequire(import.meta.url);
const Handoff=require('../circuit-handoff.js');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const example=JSON.parse(readFileSync(resolve(root,'examples/led-circuit.json'),'utf8'));
const diagram=structuredClone(example);
diagram.components[0].label='Unicode: π 中文 🜁';
const fragment=Handoff.encode(diagram),link=Handoff.url(diagram);
assert(fragment.startsWith('#ca='));
assert.deepEqual(Handoff.decode(fragment),diagram,'UTF-8 and electrical terminals round-trip unchanged');
assert.deepEqual(Handoff.decode(new URL(link).hash),diagram);
assert.equal(new URL(link).pathname,'/arduino-svg/');
assert.equal(Handoff.decode('#not-a-circuit'),null);
for(const payload of ['#ca=','#ca=??','#ca=Z','#ca='+'A'.repeat(16001)]){
  assert.throws(()=>Handoff.decode(payload),'Refuse malformed, truncated or oversized fragments');
}
assert.throws(()=>Handoff.encode({version:2,components:[],connections:[]}));
assert.throws(()=>Handoff.encode({...diagram,components:[{...diagram.components[0],label:'x'.repeat(15000)}]}));
assert.throws(()=>Handoff.url(diagram,'file:///tmp/index.html'));
console.log('Portable agent/browser UTF-8 link round trips, bounds and malformed-link refusal passed');
