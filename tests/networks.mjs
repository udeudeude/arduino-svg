import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dirname,resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import Networks from '../networks.js';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const registry=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8'));
for(const name of ['led-circuit','unsafe-led','routing-obstacles','wire-bridges','kicad-footprints']){
  const relative='examples/'+name+'.json';
  const data=JSON.parse(readFileSync(join(root,relative),'utf8'));
  const js=Networks.build(data,registry);
  const python=JSON.parse(execFileSync('python3',['tools/circuit_atlas.py','netlist',relative],{cwd:root,encoding:'utf8'}));
  assert.deepEqual({nets:js.nets,isolatedPins:js.isolatedPins},python,'Browser and agent netlists differ: '+relative);
  for(const wire of data.connections){
    const a=js.membership[Networks.endpointKey(wire.from.component,wire.from.pin)];
    const b=js.membership[Networks.endpointKey(wire.to.component,wire.to.pin)];
    assert(a&&a===b,'Wired pins belong to the same electrical net');
  }
}
const custom={version:1,components:[
  {id:'one',type:'breadboard',x:0,y:0},
  {id:'two',type:'breadboard',x:370,y:0},
],connections:[]};
const untouched=Networks.build(custom,registry);
assert(untouched.nets.length>0,'Breadboard internal buses should be present without any wires');
assert(untouched.isolatedPins>=0);
const busses=registry.components.breadboard.nets;
assert(busses.length>1);
const p=busses[0][0],q=busses[0][1],distinct=busses[1][0];
assert.equal(untouched.membership[Networks.endpointKey('one',p)],untouched.membership[Networks.endpointKey('one',q)]);
assert.notEqual(untouched.membership[Networks.endpointKey('one',p)],untouched.membership[Networks.endpointKey('one',distinct)]);
assert.notEqual(untouched.membership[Networks.endpointKey('one',p)],untouched.membership[Networks.endpointKey('two',p)]);
custom.connections.push({from:{component:'one',pin:p},to:{component:'two',pin:p}});
const joined=Networks.build(custom,registry);
assert.equal(joined.membership[Networks.endpointKey('one',q)],joined.membership[Networks.endpointKey('two',q)]);
assert(joined.nets.length<untouched.nets.length,'Joining two isolated strips merges their nets');
assert.throws(()=>Networks.build({version:1,components:[{id:'bad',type:'no-such-component'}],connections:[]},registry),/Unknown component/);
console.log('Connectivity parity passed: five examples, internal buses, isolation, and merged nets');
