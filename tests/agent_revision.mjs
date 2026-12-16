import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
const require=createRequire(import.meta.url);
const Agent=require('../agent-revision.js');
const Project=require('../portable-project.js');
const registry=JSON.parse(readFileSync(new URL('../registry/components.json',import.meta.url),'utf8'));
const baseline=JSON.parse(readFileSync(new URL('../examples/led-circuit.json',import.meta.url),'utf8'));
const copy=x=>structuredClone(x);
const endpoint=(component,pin)=>({component,pin});
const D13=endpoint('board','D13'),res1=endpoint('resistor1','1');
const original=JSON.stringify(baseline);
const plan={operations:[
  {op:'move',id:'lamp',x:750,y:230},
  {op:'label',id:'lamp',label:'Remote LED output'},
  {op:'rotate',id:'resistor1',rotation:90},
  {op:'resistance',id:'resistor1',ohms:330,tolerancePercent:5},
  {op:'disconnect',from:D13,to:res1},
  {op:'connect',from:res1,to:D13,basis:'user-instructed'},
  {op:'add',component:{id:'spare',type:'resistor',x:465,y:260}},
  {op:'remove',id:'spare'}
]};
const updated=Agent.apply(baseline,plan,registry);
assert.equal(updated.changes.length,8);
assert.equal(updated.diagram.components.find(x=>x.id==='lamp').x,750);
assert.equal(updated.diagram.components.find(x=>x.id==='resistor1').resistanceOhms,330);
assert.equal(updated.diagram.connections.length,3);
assert.equal(JSON.stringify(baseline),original,'Transactional editing cannot mutate source document');
assert.deepEqual(Project.unpack(Project.pack(updated.diagram,registry),registry),updated.diagram);
const failing=[
  [{op:'connect',from:D13,to:res1,basis:'user-instructed'},/Duplicate/],
  [{op:'connect',from:D13,to:endpoint('lamp','NOT-A-PIN'),basis:'user-instructed'},/Unknown registered pin/],
  [{op:'connect',from:D13,to:res1},/explicit basis/],
  [{op:'remove',id:'board'},/require disconnect:"explicit"/],
  [{op:'rotate',id:'board',rotation:45},/Rotation/],
  [{op:'move',id:'board',x:NaN,y:0},/finite/],
  [{op:'add',component:{id:'board',type:'led',x:1,y:1}},/already used/],
  [{op:'connect',from:D13,to:res1,basis:'source-stated',source:'file:///private',claim:'wrong'},/HTTP/],
  [{op:'disconnect',from:endpoint('lamp','A'),to:res1},/No such/]
];
for(const [action,expect] of failing)assert.throws(()=>Agent.apply(baseline,[action],registry),expect);
assert.throws(()=>Agent.apply(baseline,[{op:'label',id:'board',label:'x'},{op:'connect',from:D13,to:res1,basis:'unverified'}],registry),/Duplicate/,
  'A late failure must reject the whole transaction');
const labeled=copy(baseline);
const labeledResistor=labeled.components.find(x=>x.id==='resistor1');
labeledResistor.resistanceOhms=820;
labeledResistor.resistorTolerancePercent=5;
labeledResistor.label='R1 · 820 Ω';
assert.throws(()=>Agent.apply(labeled,[{op:'resistance',id:'resistor1',ohms:330,tolerancePercent:5}],registry),
  /Stale resistor label/,
  'Agent cannot make numeric resistance disagree with the on-screen electrical label');
const relabeled=Agent.apply(labeled,[
  {op:'resistance',id:'resistor1',ohms:330,tolerancePercent:5},
  {op:'label',id:'resistor1',label:'R1 · 330 Ω'}
],registry).diagram;
assert.equal(relabeled.components.find(x=>x.id==='resistor1').label,'R1 · 330 Ω');
assert.equal(labeledResistor.label,'R1 · 820 Ω','Failure and revision must preserve source');
const sourced=copy(baseline);
sourced.projectEvidence={reviewStatus:'source-referenced',sources:[{url:'https://example.org/board',claim:'Author-supplied claim',status:'source-stated'}]};
const revised=Agent.apply(sourced,[{op:'label',id:'board',label:'Bench'}],registry).diagram;
assert.equal(revised.projectEvidence.reviewStatus,'needs-recheck');
assert.equal(sourced.projectEvidence.reviewStatus,'source-referenced');
const kit=JSON.parse(readFileSync(new URL('../examples/hackerbox-0066-heltec-v2.json',import.meta.url),'utf8'));
const placed=Agent.apply(kit,[{op:'move',id:'heltec-v2',x:75,y:100}],registry).diagram;
assert.equal(placed.components[0].type,'heltec-lora32-v2');
assert.equal(placed.connections.length,0,'No guessed kit wiring');
assert.equal(Project.unpack(Project.pack(placed,registry),registry).components[0].y,100);
const tmp=mkdtempSync(join(tmpdir(),'atlas-agent-test-'));
try{
  const cli=resolve('tools/agent-revise.mjs');
  const shell=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});
  const archive=join(tmp,'original.project.json'),ops=join(tmp,'operations.json');
  const output=join(tmp,'revised.project.json'),audit=join(tmp,'revision.audit.json');
  writeFileSync(archive,JSON.stringify(Project.pack(sourced,registry,{title:'Shared project'})));
  writeFileSync(ops,JSON.stringify({operations:[{op:'label',id:'lamp',label:'Agent-labelled LED'}]}));
  const inspect=shell('inspect',archive,'--all-pins');
  assert.equal(inspect.status,0,inspect.stderr);
  const inspection=JSON.parse(inspect.stdout);
  assert.equal(inspection.sha256.length,64);
  assert.equal(inspection.components[0].id,'board');
  assert(inspection.components[0].pins.some(p=>p.id==='D13'));
  assert.equal(inspection.sourceReview,'source-referenced');
  assert.equal(inspection.archive,true);
  const done=shell('revise',archive,ops,'--output',output,'--audit',audit);
  assert.equal(done.status,0,done.stderr);
  const repeated=shell('revise',archive,ops,'--output',output,'--audit',audit);
  assert.notEqual(repeated.status,0,'Existing phone files must never be silently overwritten');
  assert.match(repeated.stderr,/Refusing to overwrite/);
  const packaged=JSON.parse(readFileSync(output,'utf8'));
  const unpacked=Project.unpack(packaged,registry);
  assert.equal(packaged.title,'Shared project');
  assert.equal(unpacked.components.find(c=>c.id==='lamp').label,'Agent-labelled LED');
  assert.equal(unpacked.projectEvidence.reviewStatus,'needs-recheck');
  assert.equal(unpacked.agentRevisions.length,1);
  assert.equal(unpacked.agentRevisions[0].actionCount,1);
  const log=JSON.parse(readFileSync(audit,'utf8'));
  assert.equal(log.actions.length,1);
  assert.equal(log.afterSha256.length,64);
  assert.equal(log.newElectricalErrors.length,0);
  assert.equal(log.archive,true);
  assert(!/certified/i.test(log.safety)||log.safety.includes('No wiring safety'));
  writeFileSync(ops,JSON.stringify({expectedSha256:'0'.repeat(64),operations:[{op:'label',id:'lamp',label:'Bad'}]}));
  const stale=shell('revise',archive,ops,'--output',join(tmp,'stale.project.json'));
  assert.notEqual(stale.status,0);
  assert.match(stale.stderr,/Stale revision/);
  assert(!existsSync(join(tmp,'stale.project.json')),'A failed edit must not write a plausible archive');
  writeFileSync(ops,JSON.stringify({operations:[{op:'connect',from:D13,to:res1,basis:'unverified'}]}));
  const bad=shell('revise',archive,ops,'--output',join(tmp,'duplicate.project.json'));
  assert.notEqual(bad.status,0);
  assert(!existsSync(join(tmp,'duplicate.project.json')));
  // A source-unverified kit project remains pin-accurate and contact-free.
  const kitFile=join(tmp,'kit.json'),kitArchive=join(tmp,'kit.project.json');
  writeFileSync(kitFile,JSON.stringify(kit));
  writeFileSync(ops,JSON.stringify({operations:[{op:'label',id:'heltec-v2',label:'Inspect actual board revision'}]}));
  const packedKit=shell('revise',kitFile,ops,'--archive','--output',kitArchive);
  assert.equal(packedKit.status,0,packedKit.stderr);
  const kitEdited=Project.unpack(JSON.parse(readFileSync(kitArchive,'utf8')),registry);
  assert.equal(kitEdited.connections.length,0);
  assert.equal(kitEdited.components[0].type,'heltec-lora32-v2');
}finally{rmSync(tmp,{recursive:true,force:true});}
console.log('Transactional, source-aware agent revisions, archival round-trips, rollback/refusal, kit pin integrity and CLI passed');
