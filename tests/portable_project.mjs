import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const Project=require('../portable-project.js');
const registry=JSON.parse(readFileSync(new URL('../registry/components.json',import.meta.url),'utf8'));
const files=[
  '../examples/led-circuit.json',
  '../examples/hackerbox-0066-heltec-v2.json',
  '../examples/hackerbox-0066-fm-functional.json'
];
for(const path of files){
  const model=JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
  const untouched=JSON.stringify(model);
  const packaged=Project.pack(model,registry,{title:'Source-dimensioned project'});
  assert(Project.isProject(packaged));
  assert.equal(packaged.title,'Source-dimensioned project');
  assert.deepEqual(Project.unpack(JSON.parse(JSON.stringify(packaged)),registry),model,
    'Editing through the archive may not change a single wire, registered contact or property');
  assert.equal(JSON.stringify(model),untouched,'Packing must not mutate its input');
  assert.equal(Object.keys(packaged.componentContracts).length,new Set(model.components.map(c=>c.type)).size);
  const output=Project.inspect(packaged,registry);
  assert.equal(output.componentCount,model.components.length);
  assert.equal(output.connectionCount,model.connections.length);
  assert(!/verified hardware assembly/i.test(packaged.notice));
  const badPin=structuredClone(packaged),type=Object.keys(badPin.componentContracts)[0];
  if(badPin.componentContracts[type].pins.length)badPin.componentContracts[type].pins[0].x+=2.54;
  else badPin.componentContracts[type].size.w+=2.54; // The FM functional reference intentionally has ZERO registered pins.
  assert.throws(()=>Project.unpack(badPin,registry),/contract differs/);
  const badNet=structuredClone(packaged);
  badNet.componentContracts[type].conductiveNets.push(['fake','joined']);
  assert.throws(()=>Project.unpack(badNet,registry),/contract differs/);
  const badLicense=structuredClone(packaged);
  badLicense.componentContracts[type].artwork={source:'new',license:'unknown'};
  assert.throws(()=>Project.unpack(badLicense,registry),/contract differs/);
  const rogue=structuredClone(packaged);
  rogue.componentContracts['not-present']={};
  assert.throws(()=>Project.unpack(rogue,registry),/contract differs/);
  const stale=structuredClone(packaged);
  stale.registrySchemaVersion++;
  assert.throws(()=>Project.unpack(stale,registry),/Unsupported/);
}
const model=JSON.parse(readFileSync(new URL('../examples/hackerbox-0066-heltec-v2.json',import.meta.url),'utf8'));
const evidence={reviewStatus:'source-referenced',sources:[
  {url:'https://hackerboxes.com/products/hackerbox-0066-radio-star',
    claim:'Kit includes a Heltec board; actual installed revision needs visual confirmation',status:'source-stated'},
  {url:'https://www.instructables.com/HackerBox-0066-Radio-Star/',
    claim:'Wiring and mechanical pad offsets remain unverified',status:'unverified'}
]};
const packed=Project.pack(model,registry,{title:'HackerBox 0066 Heltec',evidence});
assert.equal(packed.diagram.projectEvidence.sources.length,2);
assert.equal(Project.inspect(packed,registry).recordedSources,2);
assert.deepEqual(Project.unpack(packed,registry).projectEvidence,evidence);
assert.equal(model.projectEvidence,undefined,'Adding provenance to a package must not mutate the original');
assert.throws(()=>Project.pack(model,registry,{evidence:{
  reviewStatus:'source-referenced',sources:[{url:'javascript:alert(1)',claim:'Wrong',status:'source-stated'}]
}}),/public web addresses/);
assert.throws(()=>Project.pack(model,registry,{evidence:{
  reviewStatus:'source-referenced',sources:[{url:'https://example.org/',claim:'Wrong',status:'verified-by-software'}]
}}),/Malformed/);
assert.throws(()=>Project.pack(model,registry,{evidence:{
  reviewStatus:'source-referenced',sources:[{url:'https://x:y@example.org/',claim:'Wrong',status:'source-stated'}]
}}),/public web addresses/);
const mismatch=structuredClone(packed);
mismatch.diagram.components[0].type='nonexistent-type';
assert.throws(()=>Project.unpack(mismatch,registry),/Unavailable component definition/);
const empty={version:1,components:[],connections:[]};
assert.deepEqual(Project.unpack(Project.pack(empty,registry),registry),empty);
console.log('Portable project contracts, electrical identity, source notes and tamper-refusal tests passed');
