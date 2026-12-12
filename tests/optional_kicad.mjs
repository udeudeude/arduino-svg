import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {runInThisContext} from 'node:vm';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
runInThisContext(readFileSync(root+'/optional-kicad.js','utf8'));
const manifest=JSON.parse(readFileSync(root+'/registry/optional-kicad.json','utf8'));
const baseline=JSON.parse(readFileSync(root+'/registry/components.json','utf8'));
const python=JSON.parse(execFileSync('python3',[root+'/tools/optional_kicad.py','--geometry'],{encoding:'utf8'}));
const ids=new Set(), names=new Set();
assert.equal(manifest.parts.length,20);
for(const entry of manifest.parts){
  assert(!ids.has(entry.id)&&!baseline.components[entry.id],entry.id+' collides with registry');
  assert(!names.has(entry.stem),entry.stem+' is duplicated');
  ids.add(entry.id);names.add(entry.stem);
  const source=readFileSync(root+'/'+entry.localPath,'utf8');
  const hash=createHash('sha1').update('blob '+Buffer.byteLength(source)+'\0'+source).digest('hex');
  assert.equal(hash,entry.sha,'Source must be pinned with its actual Git blob digest');
  const part=CircuitKiCadPack.convert(source,entry,manifest);
  assert.equal(part.artwork.sourceUrl,entry.sourceUrl);
  assert.equal(part.artwork.license,'CC-BY-SA-4.0');
  assert.equal(part.pins.length,python[entry.id].pins.length,entry.id+' pad count diverged');
  for(const axis of ['w','h'])
    assert(Math.abs(part.size[axis]-python[entry.id].size[axis])<=0.001,
      entry.id+' '+axis+' did not match Python KiCad scaling');
  const physical=new Map(python[entry.id].pins.map(pin=>[pin.id,pin]));
  for(const pin of part.pins){
    const expected=physical.get(pin.id);
    assert(expected,entry.id+' missing pad '+pin.id);
    assert(Math.abs(pin.x-expected.x)<=0.001&&Math.abs(pin.y-expected.y)<=0.001,
      entry.id+' connector '+pin.id+' is inconsistent across languages');
    assert(pin.x>=0&&pin.y>=0&&pin.x<=part.size.w&&pin.y<=part.size.h,
      entry.id+' pad outside component bounding box');
  }
  assert(part.art.length>part.pins.length,'Artwork must contain genuine source geometry');
  assert(part.art.every(shape=>['rect','circle','line','path'].includes(shape.tag)));
  assert(part.art.every(shape=>!['script','image','foreignObject'].includes(shape.tag)));
}
assert.equal(ids.size,20);
console.log('Verified 20 source-backed footprint entries and cross-language physical connector geometry.');
