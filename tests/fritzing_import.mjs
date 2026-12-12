import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {deflateRawSync,inflateRawSync} from 'node:zlib';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {fromFritzingSketch,FritzingImportError}=require('../fritzing-import.js');
const {readFzz,crc32}=require('../fritzing-zip.js');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const input=join(root,'examples/fritzing-import-demo.fz');
const source=readFileSync(input,'utf8');
const registry=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8'));
const options={filename:'examples/fritzing-import-demo.fz'};
const doc=fromFritzingSketch(source,registry,options);
assert.equal(doc.version,1);
assert.deepEqual(doc.components.map(p=>p.type),['led','resistor','led']);
assert.deepEqual(doc.components.map(p=>p.id),['fz-100','fz-200','fz-300']);
assert.deepEqual(doc.sourceImport.parts.map(p=>p.sourceModule),
  ['5mmColorLEDModuleID','ResistorModuleID','5mmColorLEDModuleID']);
assert.equal(doc.sourceImport.parts[1].properties[0].value,'470Ω');
assert.equal(doc.sourceImport.wireSegments,1);
assert.equal(doc.connections.length,3);
assert.equal(doc.sourceImport.nets.filter(n=>n.pins.length>1).length,3);
const pairs=doc.connections.map(c=>[c.from,c.to].map(e=>e.component+'.'+e.pin).sort().join(' <-> '));
assert(pairs.includes('fz-100.A <-> fz-200.2'),'resistor/LED direct edge');
assert(pairs.includes('fz-200.1 <-> fz-300.A'),'wire-segment connectivity edge');
assert(pairs.includes('fz-100.K <-> fz-300.K'),'shared cathodes');
assert.deepEqual(fromFritzingSketch(source,registry,options),doc,'Must be deterministic.');
assert.deepEqual(fromFritzingSketch(source,registry),{
  ...doc,sourceImport:{...doc.sourceImport,filename:'unnamed.fz'}
});
function zipSketch(text,name='sketch.fz'){
  const raw=Buffer.from(text,'utf8'),deflated=deflateRawSync(raw),file=Buffer.from(name);
  const checksum=crc32(raw),local=Buffer.alloc(30),central=Buffer.alloc(46),end=Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(8,8);
  local.writeUInt32LE(checksum,14);local.writeUInt32LE(deflated.length,18);
  local.writeUInt32LE(raw.length,22);local.writeUInt16LE(file.length,26);
  central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(20,4);
  central.writeUInt16LE(20,6);central.writeUInt16LE(8,10);
  central.writeUInt32LE(checksum,16);central.writeUInt32LE(deflated.length,20);
  central.writeUInt32LE(raw.length,24);central.writeUInt16LE(file.length,28);
  end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(1,8);
  end.writeUInt16LE(1,10);end.writeUInt32LE(central.length+file.length,12);
  end.writeUInt32LE(local.length+file.length+deflated.length,16);
  return Buffer.concat([local,file,deflated,central,file,end]);
}
const inflate=chunk=>inflateRawSync(chunk,{maxOutputLength:2_000_001});
const archive=zipSketch(source);
const unpacked=await readFzz(archive,inflate);
assert.equal(unpacked.source,source);
assert.equal(unpacked.filename,'sketch.fz');
assert.deepEqual(fromFritzingSketch(unpacked.source,registry,options),doc);
const temp=mkdtempSync(join(tmpdir(),'atlas-fritzing-'));
const fzz=join(temp,'sketch.fzz'),output=join(temp,'out.json'),svg=join(temp,'out.svg');
writeFileSync(fzz,archive);
for(const filename of [input,fzz]){
  const fromCli=JSON.parse(execFileSync(process.execPath,
    [join(root,'tools/import_fritzing.mjs'),filename],{encoding:'utf8'}));
  assert.deepEqual(fromCli.components,doc.components);
  assert.deepEqual(fromCli.connections,doc.connections);
}
execFileSync(process.execPath,[join(root,'tools/import_fritzing.mjs'),input,'--output',output]);
assert.deepEqual(JSON.parse(readFileSync(output,'utf8')),doc);
execFileSync('python3',[join(root,'tools/circuit_atlas.py'),'validate',output]);
execFileSync('python3',[join(root,'tools/circuit_atlas.py'),'render',output,'-o',svg]);
const recovered=JSON.parse(execFileSync('python3',
  [join(root,'tools/circuit_atlas.py'),'extract',svg],{encoding:'utf8'}));
assert.deepEqual(recovered,doc,'SVG must preserve source part mappings and all connections.');
const faults=[
  [source.replace('ResistorModuleID','UnverifiedCustomPart'),/Unsupported Fritzing module/],
  [source.replace('connectorId="connector1" layer="breadboardWire"','connectorId="connector9" layer="breadboardWire"'),/unknown Fritzing connector/i],
  [source.replace('modelIndex="400" connectorId="connector0"','modelIndex="900" connectorId="connector0"'),/unknown Fritzing instance/],
  [source.replace('<instance moduleIdRef="5mmColorLEDModuleID" modelIndex="300">','<instance moduleIdRef="5mmColorLEDModuleID" modelIndex="100">'),/unique numeric modelIndex/],
  [source.replace('x="120" y="40"','x="nan" y="40"'),/Invalid Fritzing position/],
  [source.replace('<geometry x="120" y="40" z="2.5"/>',
    '<geometry x="120" y="40" z="2.5"><transform m11="0" m22="0"/></geometry>'),/Transformed Fritzing parts/],
  [source.replace('fritzingVersion="0.9.10"',''),/version is missing/],
  [source.replace('Red (633nm)','Blue (470nm)'),/LED color/],
  [source.replace('470Ω','&arbitrary;'),/XML entity/],
  ['<!DOCTYPE module [<!ENTITY x "bomb">]>'+source,/DTD and XML entities/],
  [source.slice(0,-12),/complete Fritzing module|Unmatched XML|Malformed XML/]
];
for(const [bad,expected] of faults)
  assert.throws(()=>fromFritzingSketch(bad,registry),e=>
    e instanceof FritzingImportError&&expected.test(e.message),String(expected));
await assert.rejects(()=>readFzz(zipSketch(source,'../sketch.fz'),inflate),/unsafe sketch filename/);
const damaged=Buffer.from(archive);
damaged.writeUInt32LE(0,archive.length-22-46-Buffer.byteLength('sketch.fz')+16);
await assert.rejects(()=>readFzz(damaged,inflate),/checksum mismatch/);
await assert.rejects(()=>readFzz(Buffer.from('not a ZIP'),inflate),/ZIP|archive/);
console.log('Fritzing import: exact LED polarity, resistor terminal mapping, direct and wire-segmented graph, ZIP checksums, CLI/JSON/SVG parity, and rejection tests passed.');
