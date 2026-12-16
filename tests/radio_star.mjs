import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
const require=createRequire(import.meta.url);
const Radio=require('../radio-star-fm.js');
const Handoff=require('../circuit-handoff.js');
const registry=JSON.parse(readFileSync(new URL('../registry/components.json',import.meta.url),'utf8'));
const example=JSON.parse(readFileSync(new URL('../examples/hackerbox-0066-fm-functional.json',import.meta.url),'utf8'));
const def=registry.components['hackerbox-0066-fm-functional'];
assert(def,'Source-bounded original FM reference is registered in editor and CLI');
assert.equal(def.render,'original-vector');
assert.equal(def.artwork.license,'CC0-1.0');
assert.equal(def.pins.length,0,'Never invent electrical pads or soldering points');
assert(!def.powerPins&&!def.nets&&!def.physical,'Do not claim electrical nets or millimeter scale');
assert(def.artwork.accuracy.includes('unverified'));
assert(def.art.every(x=>['rect','circle','path','line','ellipse','polygon','polyline','text'].includes(x.tag)));
assert(!def.art.some(x=>x.tag==='image'));
assert.deepEqual(Radio.project(),example);
assert.equal(example.connections.length,0);
assert.deepEqual(Handoff.decode(Handoff.encode(example)),example);
const confirmed=Radio.claims.filter(c=>c.certainty==='confirmed');
assert.equal(confirmed.length,3);
assert(confirmed.every(c=>c.source==='kit'));
assert.deepEqual(confirmed.map(c=>c.id),['receiver','controller','speaker']);
assert(Radio.claims.find(c=>c.id==='power').certainty==='unverified');
assert(!JSON.stringify(Radio.audit({})).match(/STC89C52|LM386|5V.*power supply/),'Unverified vendor details must not sneak into kit claims');
assert.equal(Radio.checks.length,5);
assert.deepEqual(Radio.cleanRecord({board:true,supply:false}),{board:true});
for(const bad of [{board:'yes'},{unknown:true},[],{__proto__:null,continuity:1}]){
  assert.throws(()=>Radio.cleanRecord(bad));
}
assert.equal(Radio.audit({board:true}).userAttestations.board,true);
assert.deepEqual(Radio.audit({}).userAttestations,{});
for(const compact of [true,false]){
  const svg=Radio.svg(compact);
  assert(svg.startsWith('<svg'));
  assert(svg.includes('TEA5767'));
  assert(svg.includes('8051'));
  assert(svg.includes('4 Ω / 3 W'));
  assert(svg.includes('not an electrical schematic'));
  assert(!svg.includes('<image'));
}
for(const format of ['url','svg','json']){
  const p=spawnSync(process.execPath,[new URL('../tools/radio-star.mjs',import.meta.url).pathname,'--format',format],{encoding:'utf8'});
  assert.equal(p.status,0,p.stderr);
  if(format==='url')assert.deepEqual(Handoff.decode(new URL(p.stdout.trim()).hash),example);
  if(format==='svg')assert(p.stdout.includes('TEA5767'));
  if(format==='json')assert.equal(JSON.parse(p.stdout).userAttestations.board,undefined);
}
console.log('Radio Star FM: kit-grounded model, zero invented contacts, audited user attestations, responsive vectors and agent CLI PASS');
