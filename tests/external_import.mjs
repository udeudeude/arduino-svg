import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {fromKiCadBoard,BoardImportError}=require('../external-import.js');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const input=join(root,'examples/kicad-pcb-import-demo.kicad_pcb');
const src=readFileSync(input,'utf8');
const registry=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8'));
const doc=fromKiCadBoard(src,registry,{filename:'subdir/kicad-pcb-import-demo.kicad_pcb'});
assert.equal(doc.version,1);
assert.deepEqual(doc.components.map(p=>p.type),['dip8','r0805','c0805']);
assert.deepEqual(doc.components.map(p=>p.id),['pcb-U1','pcb-R1','pcb-C1']);
assert.equal(doc.components[1].rotation,270);
assert.equal(doc.sourceImport.parts[1].id,'pcb-R1');
const punctuated=fromKiCadBoard(src.replace('"Reference" "R1"','"Reference" "R.1"'),registry);
assert.equal(punctuated.sourceImport.parts[1].id,'pcb-R_1');
assert.equal(punctuated.sourceImport.parts[1].reference,'R.1');
assert.equal(doc.connections.length,3);
assert.equal(doc.sourceImport.filename,'kicad-pcb-import-demo.kicad_pcb');
assert.equal(fromKiCadBoard(src,registry,{filename:'subdir/demo.kicad_pcb'}).sourceImport.filename,'demo.kicad_pcb');
assert.deepEqual(doc.sourceImport.nets.map(n=>[n.id,n.name,n.pins.length]),
  [['1','SIGNAL',2],['2','LOAD',2],['3','RETURN',2]]);
const edges=doc.connections.map(c=>
  [c.from.component+'.'+c.from.pin,c.to.component+'.'+c.to.pin].sort().join(' ↔ '));
assert(edges.includes('pcb-R1.1 ↔ pcb-U1.1'));
assert(edges.includes('pcb-C1.1 ↔ pcb-R1.2'));
assert(edges.includes('pcb-C1.2 ↔ pcb-U1.4'));
assert.deepEqual(doc,fromKiCadBoard(src,registry,{filename:'subdir/kicad-pcb-import-demo.kicad_pcb'}),
  'Board import must be deterministic.');
for(const component of doc.components){
  const d=registry.components[component.type];
  assert(component.x>=0&&component.y>=0);
  assert(d.pins.length>0);
}
const temp=mkdtempSync(join(tmpdir(),'atlas-board-import-'));
const imported=join(temp,'out.json'),svg=join(temp,'out.svg');
const cli=JSON.parse(execFileSync(process.execPath,
  [join(root,'tools/import_board.mjs'),input],{encoding:'utf8'}));
assert.deepEqual(cli,doc,'Node command-line importer must match browser importer.');
execFileSync(process.execPath,[join(root,'tools/import_board.mjs'),input,'--output',imported]);
assert.deepEqual(JSON.parse(readFileSync(imported,'utf8')),doc);
execFileSync('python3',[join(root,'tools/circuit_atlas.py'),'validate',imported]);
execFileSync('python3',[join(root,'tools/circuit_atlas.py'),'render',imported,'-o',svg]);
const restored=JSON.parse(execFileSync('python3',
  [join(root,'tools/circuit_atlas.py'),'extract',svg],{encoding:'utf8'}));
assert.deepEqual(restored,doc,'SVG export/import must preserve imported source, connectivity, and references.');
const faults=[
  [src.replace('Package_DIP:DIP-8_W7.62mm','Unavailable:DIP-8_W100mm'),/No registered, licensed artwork/],
  [src.replace('(layer "F.Cu") (at 90 80)','(layer "B.Cu") (at 90 80)'),/Back-side/],
  [src.replace('(at 116 86 90)','(at 116 86 45)'),/Only 0°/],
  [src.replace('(at 0.9125 0)','(at 1.9125 0)'),/physical pad placement differs/],
  [src.replace('(net 2 "LOAD"))','(net 29 "LOAD"))'),/not declared/],
  [src.replace('(net 1 "SIGNAL"))','(net 1 "WRONG"))'),/disagrees/],
  [src.replace('(property "Reference" "R1"','(property "Reference" "U1"'),/duplicated/],
  [src.replace('(pad "2" smd roundrect','(pad "1" smd roundrect'),/unknown or repeated/],
  [src.slice(0,-8),/complete KiCad|outside KiCad|unexpected KiCad/i],
  ['<svg><script>danger()</script></svg>',/complete KiCad|outside KiCad/i]
];
for(const [bad,expected] of faults)
  assert.throws(()=>fromKiCadBoard(bad,registry),error=>
    error instanceof BoardImportError&&expected.test(error.message),String(expected));
assert.throws(()=>fromKiCadBoard(src.repeat(2000),registry),/at most 2 MB/);
console.log('KiCad import: licensed part matching, rotated pad registration, exact net topology, CLI parity, SVG round trip, and 11 rejection paths passed.');
