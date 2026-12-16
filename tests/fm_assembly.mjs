import assert from 'node:assert/strict';
import FM from '../fm-assembly.js';

assert.equal(FM.signs.length,4);
assert.equal(FM.steps.length,16);
assert.equal(new Set(FM.steps.map(x=>x.id)).size,FM.steps.length);
assert.equal(FM.qualifies([]),false);
assert.equal(FM.qualifies(['board','chips','controls']),false);
assert.equal(FM.qualifies(['ports','board','controls','chips','chips']),true);
assert.throws(()=>FM.qualifies(['board','bogus']),/Unknown selection/);
assert.throws(()=>FM.qualifies('board'),/array/);
assert.throws(()=>FM.qualifies([null]),/strings/);
assert.throws(()=>FM.exportRecord([],['tea']),/without all board/);
const signIds=FM.signs.map(x=>x.id);
const record=FM.exportRecord(signIds,['led','tea','led']);
assert.deepEqual(record.matchedBoardSigns,[...signIds].sort());
assert.deepEqual(record.reviewedComparisonSteps,['led','tea']);
assert.equal(record.requiresIndependentVerification,true);
assert.match(record.scope,/NOT proof/);
assert.match(record.subject,/not a confirmed HackerBox/);
assert.equal(record.sourceDocuments.candidate.includes('GY20926-1_User_Manual.pdf'),true);
assert(record.contradictions.some(x=>x.includes('R1')&&x.includes('D1')));
assert(record.contradictions.some(x=>x.includes('STC89C52RC')&&x.includes('AT89S52')));
assert.equal(FM.steps[0].range,'1–4');
assert.equal(FM.steps.at(-2).range,'27–35');
assert.equal(FM.steps.at(-1).range,'Safety review');
assert(FM.steps.find(x=>x.id==='led').stop===true);
assert(FM.steps.find(x=>x.id==='horizontal-c5').verify.includes('positive'));
assert(FM.steps.find(x=>x.id==='power-hardware').verify.includes('4.5–5.5'));
assert(!JSON.stringify(FM).includes('externalWireRoute'),
  'No physical wires or electrical nets may be fabricated from the comparison manual');
for(const x of FM.steps){
  assert(x.title&&x.action&&x.verify&&x.range);
  assert(!x.action.includes('<svg')&&!x.action.includes('<img'),'Instructions must remain text, not unlicensed raster content.');
}
console.log('FM comparison: 4 independent board-identity gates, 16 source-audited phases, contradiction notices, strict attestations PASS');
