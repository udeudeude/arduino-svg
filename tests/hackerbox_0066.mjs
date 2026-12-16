import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const Atlas=require('../hackerbox-0066.js');
const Handoff=require('../circuit-handoff.js');
const registry=JSON.parse(readFileSync(new URL('../registry/components.json',import.meta.url),'utf8'));
const file=n=>JSON.parse(readFileSync(new URL('../examples/'+n,import.meta.url),'utf8'));
const b=Atlas.bundle({},registry);
assert.equal(b.version,1);
assert.equal(b.format,'circuit-atlas/hackerbox-0066-dossier');
assert.deepEqual(b.projects.fm,file('hackerbox-0066-fm-functional.json'));
assert.deepEqual(b.projects.heltec,file('hackerbox-0066-heltec-v2.json'));
assert.equal(b.projects.fm.connections.length,0);
assert.equal(b.projects.heltec.connections.length,0);
assert.equal(registry.components[b.projects.fm.components[0].type].pins.length,0);
assert.equal(registry.components[b.projects.heltec.components[0].type].pins.length,36);
assert.deepEqual(Handoff.decode(new URL(b.links.fmEditor).hash),b.projects.fm);
assert.deepEqual(Handoff.decode(new URL(b.links.heltecEditor).hash),b.projects.heltec);
assert.equal(b.acceptance.kitPhysicalAssemblyVerified,false);
assert.equal(b.acceptance.nativeIPhoneSafariVerified,false);
assert(Math.abs(b.antenna.design.quarterWaveMm-81.9105)<.001);
assert.equal(b.antenna.connections.length,2);
assert.match(b.links.antennaWorkbench,/f=915&r=4&a=45&extra=5/);
assert.match(b.links.dossier,/hackerbox-0066\.html/);
const d=Atlas.bundle({frequencyMHz:868,radials:6,droopDeg:30,allowanceMm:8},registry);
assert.equal(d.antenna.design.radials,6);
assert.equal(new URL(d.links.antennaWorkbench).searchParams.get('f'),'868');
assert.equal(d.projects.heltec.components[0].id,'heltec-v2');
for(const invalid of [{frequencyMHz:0},{frequencyMHz:3001},{radials:2},{radials:3.5},{droopDeg:99},{allowanceMm:-1}]){
  assert.throws(()=>Atlas.bundle(invalid,registry),'Reject antenna geometry outside the workbench limits');
}
const tampered=structuredClone(registry);
tampered.components['hackerbox-0066-fm-functional'].pins=[{id:'guess'}];
assert.throws(()=>Atlas.bundle({},tampered),'Refuse an invented FM pad');
const incomplete=structuredClone(registry);
incomplete.components['heltec-lora32-v2'].pins.pop();
assert.throws(()=>Atlas.bundle({},incomplete),'Refuse missing registered contact');
const cli=new URL('../tools/hackerbox-0066.mjs',import.meta.url).pathname;
for(const args of [[],['--format','json','--frequency','868','--radials','6']]){
  const p=spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});
  assert.equal(p.status,0,p.stderr);
  if(args.length)assert.equal(JSON.parse(p.stdout).antenna.design.frequencyMHz,868);
  else assert.match(p.stdout,/hackerbox-0066\.html\?f=915/);
}
const bad=spawnSync(process.execPath,[cli,'--frequency','-1'],{encoding:'utf8'});
assert.notEqual(bad.status,0);
console.log('Three-part 0066 dossier: source-bounded references, registry parity, mathematical antenna geometry, CLI and independent editable links PASS');
