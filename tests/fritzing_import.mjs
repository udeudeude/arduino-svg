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
const Sketch=require('../arduino-code.js');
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
assert.deepEqual(doc.sourceImport.sourceWires,[{
  id:'fz-400',
  sourceGeometry:{x:100,y:110,x1:0,y1:0,x2:180,y2:-50,wireFlags:'4'},
  ends:[
    {connector:'connector0',linkedTo:[{instance:'fz-200',connector:'connector0'}]},
    {connector:'connector1',linkedTo:[{instance:'fz-300',connector:'connector1'}]}
  ],
  properties:[]
}],'Preserve exact source wire references and view geometry separately from Atlas routing.');
assert.match(doc.sourceImport.sourceWireFidelity,/No original jumper path/);
// Fritzing edges can be recorded only on the component side. Preserving
// provenance must not depend on symmetric duplicated XML references.
const reverseOnly=source.replace(
  '<connect modelIndex="200" connectorId="connector0" layer="breadboard"/>','');
assert.notEqual(reverseOnly,source);
const reversed=fromFritzingSketch(reverseOnly,registry);
assert.deepEqual(reversed.sourceImport.sourceWires,doc.sourceImport.sourceWires,
  'A reverse-only source link must still appear under the correct wire endpoint.');
assert.deepEqual(reversed.sourceImport.nets,doc.sourceImport.nets,
  'Source wire provenance must not change the electrical topology.');
assert.throws(()=>fromFritzingSketch(source.replace('x2="180"','x2="NaN"'),registry),
  /Invalid source wire geometry/, 'Do not preserve non-finite source coordinates as facts.');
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
// Uno Rev3 is a real multi-pin import, not a guessed two-terminal symbol.
// The 2013 source part has duplicate header connectors for the same GND/5V
// rails, which must collapse to one Atlas endpoint without losing fanout.
const unoInput=join(root,'examples/fritzing-uno-leds.fz');
const unoSource=readFileSync(unoInput,'utf8');
const unoDoc=fromFritzingSketch(unoSource,registry,{filename:'fritzing-uno-leds.fz'});
assert.deepEqual(unoDoc.components.map(c=>c.type),
  ['uno','resistor','resistor','led','led']);
assert.equal(unoDoc.connections.length,6);
assert.deepEqual(unoDoc.sourceImport.parts[0].sourceModule,'arduino_Uno_Rev3(fix)');
const unoPairs=unoDoc.connections.map(c=>[c.from,c.to].map(e=>e.component+'.'+e.pin).sort().join(' <-> '));
for(const [a,b] of [['fz-10.D3','fz-20.1'],['fz-10.D5','fz-30.1'],
  ['fz-20.2','fz-40.A'],['fz-30.2','fz-50.A']])
  assert(unoPairs.includes([a,b].sort().join(' <-> ')),'Source ID miswired: '+a+' and '+b);
const gnd=unoDoc.sourceImport.nets.find(n=>
  n.pins.some(p=>p.component==='fz-10'&&p.pin==='GND'));
assert.deepEqual(gnd.pins.map(p=>p.component+'.'+p.pin).sort(),
  ['fz-10.GND','fz-40.K','fz-50.K']);
const groundEdges=unoDoc.connections.filter(c=>[c.from,c.to].some(e=>
  e.component==='fz-10'&&e.pin==='GND'||e.pin==='K'));
assert(groundEdges.some(c=>[c.from,c.to].map(e=>e.component+'.'+e.pin)
  .sort().join(' <-> ')==='fz-40.K <-> fz-50.K'),
  'Shared ground should reach neighboring LEDs locally, not return twice across the board.');
assert.equal(gnd.pins.filter(p=>p.component==='fz-10').length,1,
  'Multiple source board GND holes represent one exported Atlas GND pin.');
const powered=unoSource.replaceAll('connector64','connector40')
  .replaceAll('connector66','connector87');
const vccDoc=fromFritzingSketch(powered,registry);
const vcc=vccDoc.sourceImport.nets.find(n=>
  n.pins.some(p=>p.component==='fz-10'&&p.pin==='5V'));
assert.deepEqual(vcc.pins.map(p=>p.component+'.'+p.pin).sort(),
  ['fz-10.5V','fz-20.1','fz-30.1']);
assert.equal(vccDoc.connections.length,6);
const unoFromCli=JSON.parse(execFileSync(process.execPath,
  [join(root,'tools/import_fritzing.mjs'),unoInput],{encoding:'utf8'}));
assert.deepEqual(unoFromCli,unoDoc);
const unoJson=join(temp,'uno.json'),unoSvg=join(temp,'uno.svg');
writeFileSync(unoJson,JSON.stringify(unoDoc));
execFileSync('python3',[join(root,'tools/circuit_atlas.py'),'validate',unoJson]);
execFileSync('python3',[join(root,'tools/circuit_atlas.py'),'render',unoJson,'-o',unoSvg]);
assert.deepEqual(JSON.parse(execFileSync('python3',
  [join(root,'tools/circuit_atlas.py'),'extract',unoSvg],{encoding:'utf8'})),unoDoc);
assert.throws(()=>fromFritzingSketch(unoSource.replace(
  'connectorId="connector64"','connectorId="connector90"'),registry),
  /Unknown Fritzing connector/,'VIN has no matching Atlas connector.');
// The source defines D13 as connector56. Regression-test the part table,
// particularly the visually adjacent but differently numbered D8-D13 header.
for(const [sourceId,digital] of [[51,8],[52,9],[53,10],[54,11],[55,12],[56,13],
  [61,0],[62,1],[63,2],[64,3],[65,4],[66,5],[67,6],[68,7]]){
  const input=unoSource.replaceAll('connector64','connector'+sourceId);
  const checked=fromFritzingSketch(input,registry);
  assert(checked.connections.some(c=>[c.from,c.to].some(e=>
    e.component==='fz-10'&&e.pin==='D'+digital)),
    'Incorrect Uno connector'+sourceId+' mapping to D'+digital);
}
// Two source-verified buttons, one with a *four physical leg* internal bus.
// A two-terminal Atlas switch is an honest logical substitute, not a claim to
// reproduce Fritzing's switch body/physical placement.
const buttonsInput=join(root,'examples/fritzing-buttons.fz');
const buttonsSource=readFileSync(buttonsInput,'utf8');
const buttonsDoc=fromFritzingSketch(buttonsSource,registry,{filename:'fritzing-buttons.fz'});
assert.deepEqual(buttonsDoc.components.map(c=>c.type),['uno','button','button']);
assert.equal(buttonsDoc.connections.length,4);
assert.deepEqual(buttonsDoc.sourceImport.parts[1].sourceConnectorToAtlasPin,
  {connector0:'1',connector1:'1',connector2:'2',connector3:'2'});
assert.deepEqual(buttonsDoc.sourceImport.parts[2].sourceConnectorToAtlasPin,
  {connector0:'1',connector1:'2'});
assert.match(buttonsDoc.sourceImport.parts[1].representation,/four physical legs/);
const buttonNets=buttonsDoc.sourceImport.nets.filter(n=>n.pins.length>1)
  .map(n=>n.pins.map(p=>p.component+'.'+p.pin).sort().join(' '));
for(const expected of ['fz-10.D2 fz-20.1','fz-10.D4 fz-30.1',
  'fz-10.GND fz-20.2 fz-30.2'])
  assert(buttonNets.includes(expected),'Misinterpreted switch internal contact buses: '+expected);
const firmware=Sketch.generate(buttonsDoc,registry);
assert.deepEqual(firmware.errors,[],firmware.errors.join('; '));
assert.deepEqual(firmware.inputs.map(x=>x.pin),[2,4]);
assert(firmware.code.includes('INPUT_PULLUP'));
assert.equal(Sketch.check(firmware.code,buttonsDoc,registry).ok,true);
const alternateLegs=buttonsSource.replaceAll('modelIndex="20" connectorId="connector1"',
  'modelIndex="20" connectorId="connector0"')
  .replaceAll('modelIndex="20" connectorId="connector3"',
    'modelIndex="20" connectorId="connector2"')
  .replace('connectorId="connector1"><connects><connect modelIndex="10" connectorId="connector63"',
    'connectorId="connector0"><connects><connect modelIndex="10" connectorId="connector63"')
  .replace('connectorId="connector3"><connects><connect modelIndex="10" connectorId="connector88"',
    'connectorId="connector2"><connects><connect modelIndex="10" connectorId="connector88"');
const alternate=fromFritzingSketch(alternateLegs,registry);
assert.deepEqual(alternate.connections,buttonsDoc.connections,
  'Either leg in an internally common switch bus must yield the same logical circuit.');
assert.deepEqual(JSON.parse(execFileSync(process.execPath,
  [join(root,'tools/import_fritzing.mjs'),buttonsInput],{encoding:'utf8'})),buttonsDoc);
const buttonFile=join(temp,'buttons.json'),buttonSvg=join(temp,'buttons.svg');
writeFileSync(buttonFile,JSON.stringify(buttonsDoc));
execFileSync('python3',[join(root,'tools/circuit_atlas.py'),'validate',buttonFile]);
execFileSync('python3',[join(root,'tools/circuit_atlas.py'),'render',buttonFile,'-o',buttonSvg]);
assert.deepEqual(JSON.parse(execFileSync('python3',
  [join(root,'tools/circuit_atlas.py'),'extract',buttonSvg],{encoding:'utf8'})),buttonsDoc);
assert.throws(()=>fromFritzingSketch(buttonsSource.replace(
  'modelIndex="20" connectorId="connector1"',
  'modelIndex="20" connectorId="connector4"'),registry),/unknown Fritzing connector/i);
assert.throws(()=>fromFritzingSketch(buttonsSource.replace(
  'moduleIdRef="20A9BBEE34_ST"','moduleIdRef="UnverifiedSwitchVariant"'),registry),
  /Unsupported Fritzing module/);
assert.throws(()=>fromFritzingSketch(buttonsSource.replace(
  '<title>SW1 four-leg</title>',
  '<title>SW1 four-leg</title><property name="default state" value="Normally Closed"/>'),registry),
  /Unsupported Fritzing switch default state/);
assert.throws(()=>fromFritzingSketch(buttonsSource.replace(
  '<title>SW1 four-leg</title>',
  '<title>SW1 four-leg</title><property name="switch status" value="Pressed"/>'),registry),
  /Fritzing switch is not released/);
// Nano Rev3 has 30 distinct external header contacts. Historical Fritzing
// connector numbers 16-45 are NOT Arduino digital pin numbers or Atlas pads.
const nanoInput=join(root,'examples/fritzing-nano-leds.fz');
const nanoSource=readFileSync(nanoInput,'utf8');
const nanoDoc=fromFritzingSketch(nanoSource,registry,{filename:'fritzing-nano-leds.fz'});
assert.deepEqual(nanoDoc.components.map(c=>c.type),
  ['nano-populated','resistor','resistor','led','led']);
assert.equal(nanoDoc.connections.length,6);
const nanoPairs=nanoDoc.connections.map(c=>[c.from,c.to]
  .map(e=>e.component+'.'+e.pin).sort().join(' <-> '));
for(const pair of [['fz-10.6','fz-20.1'],['fz-10.8','fz-30.1'],
  ['fz-20.2','fz-40.A'],['fz-30.2','fz-50.A']])
  assert(nanoPairs.includes(pair.sort().join(' <-> ')),'Nano source pin miswired: '+pair);
const nanoGround=nanoDoc.sourceImport.nets.find(n=>n.pins.some(p=>
  p.component==='fz-10'&&p.pin==='4'));
assert.deepEqual(nanoGround.pins.map(p=>p.component+'.'+p.pin).sort(),
  ['fz-10.29','fz-10.4','fz-40.K','fz-50.K'],
  'Both ground header contacts must be on the SAME source electric net.');
assert(!nanoDoc.connections.some(c=>c.from.component==='fz-10'&&c.to.component==='fz-10'),
  'A board-internal ground copper bus must never become a fake external jumper.');
assert.deepEqual(nanoDoc.sourceImport.parts[0].sourceConnectorToAtlasPin.connector45,'16');
assert.match(nanoDoc.sourceImport.parts[0].representation,/independently licensed Arduino artwork/);
const nanoSketch=Sketch.generate(nanoDoc,registry);
assert.deepEqual(nanoSketch.errors,[],nanoSketch.errors.join('; '));
assert.deepEqual(nanoSketch.outputs.map(o=>o.pin),[3,5],
  'Source connector21/23 must generate Arduino digital 3/5, not pad 6/8 or source 21/23.');
assert.equal(Sketch.check(nanoSketch.code,nanoDoc,registry).ok,true);
const nanoFromCli=JSON.parse(execFileSync(process.execPath,
  [join(root,'tools/import_fritzing.mjs'),nanoInput],{encoding:'utf8'}));
assert.deepEqual(nanoFromCli,nanoDoc);
const nanoJson=join(temp,'nano.json'),nanoSvg=join(temp,'nano.svg');
writeFileSync(nanoJson,JSON.stringify(nanoDoc));
execFileSync('python3',[join(root,'tools/circuit_atlas.py'),'validate',nanoJson]);
execFileSync('python3',[join(root,'tools/circuit_atlas.py'),'render',nanoJson,'-o',nanoSvg]);
assert.deepEqual(JSON.parse(execFileSync('python3',
  [join(root,'tools/circuit_atlas.py'),'extract',nanoSvg],{encoding:'utf8'})),nanoDoc);
// Verify both Nano header columns, including analog, reset and supply pads.
// Connected hidden ICSP contacts 55-60 must fail instead of masquerading as headers.
for(const [sourcePin,atlasPin] of [[16,'1'],[17,'2'],[18,'3'],[20,'5'],
  [25,'10'],[30,'15'],[31,'30'],[33,'28'],[34,'27'],[35,'26'],
  [37,'24'],[40,'21'],[42,'19'],[44,'17'],[45,'16']]){
  const mapped=fromFritzingSketch(nanoSource.replaceAll('connector21','connector'+sourcePin),registry);
  assert(mapped.sourceImport.nets.some(n=>n.pins.some(p=>
    p.component==='fz-10'&&p.pin===atlasPin)),
    'Incorrect Nano connector'+sourcePin+' -> physical pad '+atlasPin);
}
assert.throws(()=>fromFritzingSketch(nanoSource.replaceAll('connector21','connector55'),registry),
  /Unknown Fritzing connector/,'ICSP connector is not an external header.');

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

// Fritzing's historical half board has 420 source-defined sockets, NOT the
// Atlas 10-column "breadboard" and not four interchangeable power rails.
const halfInput=join(root,'examples/fritzing-half-breadboard.fz');
const halfSource=readFileSync(halfInput,'utf8');
const halfDef=registry.components['breadboard-half'];
assert.equal(halfDef.pins.length,420);
assert.equal(halfDef.nets.length,68);
assert.equal(new Set(halfDef.nets.flat()).size,420);
const halfBus=id=>halfDef.nets.find(n=>n.includes(id));
assert.deepEqual(halfBus('A1'),['A1','B1','C1','D1','E1']);
assert(!halfBus('A1').includes('F1'));
assert(halfBus('W1').includes('W25'));
for(const rail of ['X1','Y1','Z1'])assert(!halfBus('W1').includes(rail));
for(const id of ['A98','J99','A1','E30','F1','J30','W1','W25','X1','Y29','Z29'])
  assert(halfDef.pins.some(p=>p.id===id),'Missing historical source contact '+id);
assert(!halfDef.pins.some(p=>p.id==='W6'),'Rail gap is not a pin.');
const halfDoc=fromFritzingSketch(halfSource,registry,{filename:'fritzing-half-breadboard.fz'});
const {inspect:inspectBus}=require('../bus-inspector.js');
const terminalStrip=inspectBus(halfDoc,registry,'fz-20','A1');
assert.deepEqual(terminalStrip.internalPins,['A1','B1','C1','D1','E1']);
assert.equal(terminalStrip.externalPins.length,2);
assert.deepEqual(terminalStrip.externalPins.map(p=>p.component+'.'+p.pin).sort(),
  ['fz-10.D3','fz-30.1']);
assert(!terminalStrip.internalPins.includes('F1'),'Center trench is not conducting.');
assert.deepEqual(inspectBus(halfDoc,registry,'fz-20','F1').internalPins,
  ['F1','G1','H1','I1','J1']);
const poweredRail=inspectBus(halfDoc,registry,'fz-20','W1');
assert.equal(poweredRail.internalPins.length,25);
assert(poweredRail.internalPins.includes('W25'));
assert.deepEqual(poweredRail.externalPins.map(p=>p.component+'.'+p.pin).sort(),
  ['fz-10.GND','fz-40.K']);
assert.deepEqual(inspectBus(halfDoc,registry,'fz-20','X1').externalPins,[],
  'An unconnected colored rail must not be assumed powered.');
assert.deepEqual(inspectBus(halfDoc,registry,'fz-20','W25').internalPins,
  poweredRail.internalPins);
assert.throws(()=>inspectBus(halfDoc,registry,'fz-20','W6'),/Unknown connector/);
assert.throws(()=>inspectBus(halfDoc,registry,'fz-99','W1'),/Unknown component/);

assert.deepEqual(halfDoc.components.map(c=>c.type),['uno','breadboard-half','resistor','led']);
assert.equal(halfDoc.connections.length,5);
assert.equal(halfDoc.sourceImport.parts[1].sourceModule,'HalfBreadboardModuleID');
assert.deepEqual(halfDoc.sourceImport.parts[1].sourceBreadboardPosition,{x:170,y:40},
  'Unscaled source coordinates must remain recoverable after diagram recomposition.');
assert.deepEqual(halfDoc.sourceImport.parts[2].sourceBreadboardPosition,{x:480,y:80});
assert.match(halfDoc.sourceImport.parts[1].representation,/420 historical/);
const centralNet=halfDoc.sourceImport.nets.find(n=>n.pins.some(p=>p.pin==='A1'));
assert.deepEqual(centralNet.pins.map(p=>p.component+'.'+p.pin).sort(),
  ['fz-10.D3','fz-20.A1','fz-20.E1','fz-30.1']);
const railNet=halfDoc.sourceImport.nets.find(n=>n.pins.some(p=>p.pin==='W1'));
assert.deepEqual(railNet.pins.map(p=>p.component+'.'+p.pin).sort(),
  ['fz-10.GND','fz-20.W1','fz-20.W25','fz-40.K']);

assert.equal(halfDoc.sourceImport.placement?.mode,'diagrammatic-external-gutters');
const halfRouting=require('../routing.js').routeAll(halfDoc.connections,halfDoc.components,registry);
assert(halfRouting.every(r=>r.routed),
  'Optimized imported breadboard wires must clear all component and label bounds.');
const routeLength=halfRouting.reduce((sum,r)=>sum+r.points.slice(1).reduce((s,p,i)=>
  s+Math.abs(p.x-r.points[i].x)+Math.abs(p.y-r.points[i].y),0),0);
assert(routeLength<3000,'Avoid pathological breadboard perimeter detours: '+routeLength);
assert(halfDoc.sourceImport.placement.routing.initialBlocked>0,
  'Fixture must reproduce the blocked stub from the unrefined layout.');
assert.equal(halfDoc.sourceImport.placement.routing.finalBlocked,0);
assert(halfDoc.sourceImport.placement.routing.finalWireLength<
  halfDoc.sourceImport.placement.routing.initialWireLength*0.7,
  'The actual editor route lengths must improve materially, not just move symbols.');

const halfMetric=halfDoc.sourceImport.placement.routing;
assert.equal(halfMetric.finalWireLength,Math.round(routeLength),
  'Optimizer must report the actual editor route length.');
assert.equal(halfMetric.finalLongestWire,Math.round(Math.max(...halfRouting.map(r=>
  r.points.slice(1).reduce((sum,p,i)=>sum+
    Math.abs(p.x-r.points[i].x)+Math.abs(p.y-r.points[i].y),0)))),
  'Longest return wire must be measured from displayed route points.');
const crossings=require('../crossings.js').decorate(halfRouting);
assert.equal(halfMetric.finalBridges,crossings.reduce((n,v)=>n+v.bridges.length,0));
assert.equal(halfMetric.finalOverlapUnits,Math.round(crossings.reduce((n,v)=>
  n+v.overlaps.reduce((sum,o)=>sum+o.length,0),0)));
assert([0,-90,90,180].includes(halfMetric.verticalShift),
  'Only vetted bounded vertical translations may be used.');
assert.equal(halfDoc.components.find(c=>c.id==='fz-10').x,90,
  'Two-axis gutter refinement must keep the controller anchored.');
assert.equal(halfDoc.components.find(c=>c.id==='fz-10').y,90,
  'Two-axis gutter refinement must keep the controller anchored vertically.');
// The same netlist with a controller below the imported board should be
// eligible for a vertical cluster translation, without changing any
// physical source pad or a single source connectivity fact.
const movedUnoSource=halfSource.replace('geometry x="0" y="40" z="1"',
  'geometry x="0" y="290" z="1"');
assert.notEqual(movedUnoSource,halfSource);
const movedUnoDoc=fromFritzingSketch(movedUnoSource,registry);
const movedMetric=movedUnoDoc.sourceImport.placement?.routing;
assert(movedMetric,'Offset-controller fixture must still use bounded gutter composition.');
assert.equal(movedMetric.finalBlocked,0,'Shifting a group must not create blocked traces.');
assert(movedMetric.verticalShift!==0,
  'Offset controller should exercise the new vertical return-wire alignment.');
assert.deepEqual(movedUnoDoc.sourceImport.nets,halfDoc.sourceImport.nets,
  'Layout variation must not rewrite the source electrical netlist.');
assert.deepEqual(movedUnoDoc.sourceImport.parts[1].sourceBreadboardPosition,
  halfDoc.sourceImport.parts[1].sourceBreadboardPosition,
  'Source board geometry is immutable when optimizing rendered layout.');


assert.deepEqual(halfDoc.sourceImport.placement.repositioned.map(p=>p.component),['fz-40','fz-30']);
assert.deepEqual(halfDoc.sourceImport.placement.repositioned.find(p=>p.component==='fz-30').sourceContactHints,['E1']);
assert.deepEqual(halfDoc.sourceImport.placement.repositioned.find(p=>p.component==='fz-40').sourceContactHints,['W1']);
assert.equal(halfDoc.components.find(p=>p.id==='fz-30').rotation,180,
  'Resistor terminal 1 must face the contacted breadboard, with pad identity unchanged.');
assert.equal(halfDoc.components.find(p=>p.id==='fz-40').rotation??0,0,
  'LED cathode already faces its rail, so do not flip its polarity artwork.');
assert.equal(halfDoc.sourceImport.placement.repositioned.find(p=>p.component==='fz-30').diagramRotation,180);
assert(halfDoc.sourceImport.placement.caveat.includes('OUTSIDE'));
const bb=halfDoc.components.find(c=>c.id==='fz-20');
const boardSize=halfDef.size;
for(const p of halfDoc.components.filter(c=>['led','resistor'].includes(c.type))){
  const sz=registry.components[p.type].size;
  assert(p.x+sz.w<bb.x||p.x>bb.x+boardSize.w,
    'Diagrammatic symbol must not appear inserted into actual breadboard holes.');
}
const occupied=p=>{
  const def=registry.components[p.type],label=p.label||'';
  return {l:p.x-14,r:p.x+Math.max(def.size.w,label.length*7)+14,
    t:p.y-(label?34:14),b:p.y+def.size.h+14};
};
for(let i=0;i<halfDoc.components.length;i++)for(let j=0;j<i;j++){
  const a=occupied(halfDoc.components[i]),b=occupied(halfDoc.components[j]);
  assert(!(a.l<b.r&&a.r>b.l&&a.t<b.b&&a.b>b.t),
    'Imported breadboard diagram should not have overlapping component art or captions.');
}
const overallWidth=parts=>{
  const left=Math.min(...parts.map(p=>p.x)),right=Math.max(...parts.map(p=>
    p.x+registry.components[p.type].size.w));
  return right-left;
};
const sourceScaled=[{id:'fz-10',type:'uno',x:90,y:90},
  {id:'fz-20',type:'breadboard-half',x:396,y:90},
  {id:'fz-30',type:'resistor',x:954,y:162},
  {id:'fz-40',type:'led',x:1170,y:234}];
assert(overallWidth(halfDoc.components)<overallWidth(sourceScaled)*0.9,
  'Board-relative gutter arrangement should materially reduce needless width.');
// A Fritzing WireModuleID can interrupt the direct component-to-hole edge.
// Only net proximity, not an invented original contact, may then guide layout.
const routedHalf=halfSource
  .replace('<connect modelIndex="30" connectorId="connector0"/>',
    '<connect modelIndex="50" connectorId="connector0"/>')
  .replace('<connect modelIndex="20" connectorId="E1"/>',
    '<connect modelIndex="50" connectorId="connector1"/>')
  .replace('</instances></module>',
    '<instance moduleIdRef="WireModuleID" modelIndex="50"><views><breadboardView>'+
    '<geometry x="270" y="70"/><connectors>'+
    '<connector connectorId="connector0"><connects><connect modelIndex="20" connectorId="E1"/></connects></connector>'+
    '<connector connectorId="connector1"><connects><connect modelIndex="30" connectorId="connector0"/></connects></connector>'+
    '</connectors></breadboardView></views></instance></instances></module>');
const routedDoc=fromFritzingSketch(routedHalf,registry);
assert.equal(routedDoc.sourceImport.placement?.mode,'diagrammatic-external-gutters');
assert.equal(routedDoc.sourceImport.placement.repositioned.find(p=>p.component==='fz-30').basis,
  'electrical net proximity');
assert.equal(routedDoc.sourceImport.wireSegments,1);
assert.deepEqual(routedDoc.sourceImport.nets.map(n=>n.pins),halfDoc.sourceImport.nets.map(n=>n.pins),
  'Drawing location must not alter reconstructed electrical topology.');
const disconnected=halfSource.replace('</instances></module>',
  '<instance moduleIdRef="ResistorModuleID" modelIndex="77"><title>Unconnected</title>'+
  '<views><breadboardView><geometry x="800" y="50"/></breadboardView></views>'+
  '</instance></instances></module>');
const conservative=fromFritzingSketch(disconnected,registry);
assert(!conservative.sourceImport.placement,
  'A detached part must not be silently folded into a misleading partial arrangement.');

assert(!halfDoc.connections.some(c=>c.from.component==='fz-20'&&c.to.component==='fz-20'),
  'Internal copper must not become an external jumper.');
assert.deepEqual(JSON.parse(execFileSync(process.execPath,
  [join(root,'tools/import_fritzing.mjs'),halfInput],{encoding:'utf8'})),halfDoc);
const halfJson=join(temp,'half.json'),halfSvg=join(temp,'half.svg');
writeFileSync(halfJson,JSON.stringify(halfDoc));
assert.deepEqual(JSON.parse(execFileSync(process.execPath,
  [join(root,'tools/inspect_bus.mjs'),halfJson,'fz-20','W1'],{encoding:'utf8'})),
  poweredRail,'Agent CLI must report the same net as the interactive inspector.');

execFileSync('python3',[join(root,'tools/circuit_atlas.py'),'validate',halfJson]);
execFileSync('python3',[join(root,'tools/circuit_atlas.py'),'render',halfJson,'-o',halfSvg]);
assert.deepEqual(JSON.parse(execFileSync('python3',
  [join(root,'tools/circuit_atlas.py'),'extract',halfSvg],{encoding:'utf8'})),halfDoc);
assert.throws(()=>fromFritzingSketch(halfSource.replaceAll('connectorId="W25"',
  'connectorId="W6"'),registry),/unknown Fritzing connector/i);
assert.throws(()=>fromFritzingSketch(halfSource.replace(
  '<property name="size" value="half"/>','<property name="size" value="full"/>'),registry),
  /Unsupported Fritzing half breadboard size/);
assert.throws(()=>fromFritzingSketch(halfSource.replace(
  'moduleIdRef="HalfBreadboardModuleID"','moduleIdRef="UnknownBreadboardID"'),registry),
  /Unsupported Fritzing module/);
