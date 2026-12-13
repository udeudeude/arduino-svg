import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
const require=createRequire(import.meta.url);
const {migrate,verify,PIN_MAP,LegacyUpgradeError}=require('../legacy-upgrade.js');
const registry=JSON.parse(readFileSync(new URL('../registry/components.json',import.meta.url),'utf8'));
const original={
  version:1,
  components:[
    {id:'board',type:'uno',x:80,y:100,label:'Arduino Uno'},
    {id:'r1',type:'resistor',x:460,y:120},
    {id:'lamp',type:'led',x:650,y:120}
  ],
  connections:[
    {from:{component:'board',pin:'D13'},to:{component:'r1',pin:'1'},color:'#c45138'},
    {from:{component:'r1',pin:'2'},to:{component:'lamp',pin:'A'},color:'#c45138'},
    {from:{component:'lamp',pin:'K'},to:{component:'board',pin:'GND'},color:'#333333'}
  ]
};
assert.equal(Object.keys(verify(registry)).length,22);
for(const [legacy,destination] of Object.entries(PIN_MAP)){
  const src=registry.components.uno.pins.find(p=>p.id===legacy);
  const dst=registry.components['uno-r3-populated'].pins.find(p=>p.id===destination);
  assert(src&&dst,'both registered pad definitions must exist');
  assert(dst.signal.startsWith(legacy),'signal match is mandatory: '+legacy);
}
const result=migrate(original,registry);
assert.equal(original.components[0].type,'uno','never mutate original document');
assert.equal(result.diagram.components[0].type,'uno-r3-populated');
assert.equal(result.diagram.components[0].label,'Arduino Uno Rev3');
assert.equal(result.remappedContacts,2);
assert.equal(result.shiftedComponents,2);
assert.equal(result.diagram.connections[0].from.pin,'connector56');
assert.equal(result.diagram.connections[2].to.pin,'connector88');
assert.equal(result.diagram.connections[1].from.pin,'2');
assert.equal(result.diagram.connections[1].to.pin,'A');
assert.equal(result.diagram.connections[0].color,original.connections[0].color);
assert.equal(result.diagram.components[1].x,Math.round((460+
  registry.components['uno-r3-populated'].size.w-registry.components.uno.size.w)*10000)/10000);
assert.equal(result.diagram.migrations[0].artworkLicense,'CC-BY-SA-4.0');
assert.deepEqual(migrate(original,registry).diagram,result.diagram,'conversion must be deterministic');
const rotated=structuredClone(original);
rotated.components[0].rotation=90;
const rotatedResult=migrate(rotated,registry);
assert.equal(rotatedResult.diagram.components[0].rotation,90);
assert(rotatedResult.diagram.components[1].x>original.components[1].x);
const allPads={
  version:1,components:[{id:'board',type:'uno',x:0,y:0},
    ...Object.keys(PIN_MAP).map((pin,i)=>({id:'p'+i,type:'resistor',x:600,y:i*140}))],
  connections:Object.keys(PIN_MAP).map((pin,i)=>({
    from:{component:'board',pin},to:{component:'p'+i,pin:'1'}}))
};
const all=migrate(allPads,registry);
assert.equal(all.remappedContacts,22,'every legacy contact has an explicit verified mapping');
assert.deepEqual(all.diagram.connections.map(x=>x.from.pin),
  Object.values(PIN_MAP));
const fail=(diagram,description)=>{
  assert.throws(()=>migrate(diagram,registry),LegacyUpgradeError,description);
};
const sourced=structuredClone(original);sourced.sourceImport={format:'Fritzing'};
fail(sourced,'never silently mutate imported source provenance');
const bent=structuredClone(original);bent.connections[0].waypoints=[{x:350,y:80}];
fail(bent,'never silently discard or distort custom wire bend geometry');
const collided=structuredClone(original);collided.components[1].x=120;
fail(collided,'preexisting board overlaps must not be guessed away');
const invalid=structuredClone(original);invalid.connections[0].from.pin='UNKNOWN';
fail(invalid,'do not infer unregistered contacts');
const tampered=structuredClone(registry);
tampered.components['uno-r3-populated'].pins.find(p=>p.id==='connector56').signal='D12/MISO';
assert.throws(()=>migrate(original,tampered),LegacyUpgradeError,'fail closed on registry changes');
// The CLI must emit an importable, connected diagram and never overwrite input.
const directory=mkdtempSync(join(tmpdir(),'circuit-atlas-uno-'));
try {
  const inFile=join(directory,'old.json'),outFile=join(directory,'official.json');
  writeFileSync(inFile,JSON.stringify(original));
  execFileSync('node',[new URL('../tools/upgrade-legacy-uno.mjs',import.meta.url).pathname,
    inFile,'--output',outFile]);
  const exported=JSON.parse(readFileSync(outFile,'utf8'));
  assert.deepEqual(exported,result.diagram);
  assert.equal(JSON.parse(readFileSync(inFile,'utf8')).components[0].type,'uno');
} finally {rmSync(directory,{recursive:true,force:true});}
console.log('Legacy Uno conversion passed: 22 verified contacts, geometry, undo-safe purity and refusal paths.');
