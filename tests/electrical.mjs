import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {dirname,resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import Electrical from '../electrical.js';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const registry=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8'));
const part=(id,type)=>({id,type,x:0,y:0});
const wire=(a,p,b,q)=>({from:{component:a,pin:p},to:{component:b,pin:q}});
const cases=[
 ['safe LED',JSON.parse(readFileSync(join(root,'examples/led-circuit.json'))),[]],
 ['bare LED',JSON.parse(readFileSync(join(root,'examples/unsafe-led.json'))),['LED_NO_LIMITING_RESISTOR']],
 ['3V3 to 5V via breadboard',JSON.parse(readFileSync(join(root,'examples/voltage-rail-conflict.json'))),['POWER_RAIL_CONFLICT']],
 ['cross-board short',{version:1,components:[part('uno','uno'),part('nano','nano-connector')],connections:[wire('uno','5V','nano','4')]},['POWER_SHORT']],
 ['3V3 to ground',{version:1,components:[part('nano','nano-connector')],connections:[wire('nano','17','nano','29')]},['POWER_SHORT']],
 ['cross-board 3V3 to 5V',{version:1,components:[part('uno','uno-r3-connector'),part('nano','nano-connector')],connections:[wire('uno','4','nano','27')]},['POWER_RAIL_CONFLICT']],
 ['same-voltage rails shared',{version:1,components:[part('uno','uno-r3-connector'),part('nano','nano-connector')],connections:[wire('uno','5','nano','27'),wire('uno','6','nano','4')]},[]],
 ['unpowered breadboard',{version:1,components:[part('bread','breadboard')],connections:[wire('bread','P1','bread','N1')]},[]],
 ['3V3 bare LED',{version:1,components:[part('nano','nano-connector'),part('lamp','led')],connections:[wire('nano','17','lamp','A'),wire('nano','4','lamp','K')]},['LED_NO_LIMITING_RESISTOR']],
 ['3V3 reversed LED',{version:1,components:[part('nano','nano-connector'),part('lamp','led')],connections:[wire('nano','17','lamp','K'),wire('nano','4','lamp','A')]},['LED_REVERSED']],
 ['3V3 LED with resistor',{version:1,components:[part('nano','nano-connector'),part('lamp','led'),part('res','resistor')],connections:[wire('nano','17','res','1'),wire('res','2','lamp','A'),wire('nano','4','lamp','K')]},[]],
 ['short supersedes LED',{version:1,components:[part('nano','nano-connector'),part('lamp','led')],connections:[wire('nano','27','nano','4'),wire('nano','27','lamp','A'),wire('nano','4','lamp','K')]},['POWER_SHORT']],
 ['duplicate ground pads',{version:1,components:[part('uno','uno-r3-connector')],connections:[wire('uno','5','uno','29')]},['POWER_SHORT']],

 ['switch 5V ground',{version:1,components:[part('uno','uno'),part('sw','button')],connections:[
   wire('uno','5V','sw','1'),wire('sw','2','uno','GND')]},['SWITCH_POWER_SHORT']],
 ['two buttons',{version:1,components:[part('uno','uno'),part('b','button'),part('a','button')],connections:[
   wire('uno','5V','a','1'),wire('a','2','b','1'),wire('b','2','uno','GND')]},['SWITCH_POWER_SHORT']],
 ['3V3 5V switch',{version:1,components:[part('nano','nano-connector'),part('sw','button')],connections:[
   wire('nano','17','sw','1'),wire('sw','2','nano','27')]},['SWITCH_RAIL_CONFLICT']],
 ['switch breadboard',{version:1,components:[part('uno','uno'),part('bread','breadboard'),part('sw','button')],connections:[
   wire('uno','5V','bread','P1'),wire('bread','P2','sw','1'),wire('sw','2','uno','GND')]},['SWITCH_POWER_SHORT']],
 ['resistor interrupts press short',{version:1,components:[part('uno','uno'),part('sw','button'),part('r','resistor')],connections:[
   wire('uno','5V','sw','1'),wire('sw','2','r','1'),wire('r','2','uno','GND')]},[]],
 ['direct short supersedes conditional',{version:1,components:[part('uno','uno'),part('sw','button')],connections:[
   wire('uno','5V','uno','GND'),wire('uno','5V','sw','1'),wire('sw','2','uno','GND')]},['POWER_SHORT']],
 ['switch-activated bare LED',JSON.parse(readFileSync(join(root,'examples/switch-led-hazard.json'))),['SWITCH_LED_NO_LIMITING_RESISTOR']],
 ['switch-activated reversed LED',{version:1,components:[part('uno','uno'),part('a','button'),part('b','button'),part('lamp','led')],connections:[
   wire('uno','5V','a','1'),wire('a','2','lamp','K'),wire('lamp','A','b','1'),wire('b','2','uno','GND')]},['SWITCH_LED_REVERSED']],
 ['single switch LED hazard',{version:1,components:[part('uno','uno'),part('a','button'),part('lamp','led')],connections:[
   wire('uno','5V','a','1'),wire('a','2','lamp','A'),wire('lamp','K','uno','GND')]},['SWITCH_LED_NO_LIMITING_RESISTOR']],
 ['3V3 switch LED hazard',{version:1,components:[part('nano','nano-connector'),part('a','button'),part('lamp','led')],connections:[
   wire('nano','17','a','1'),wire('a','2','lamp','A'),wire('lamp','K','nano','4')]},['SWITCH_LED_NO_LIMITING_RESISTOR']],
 ['series resistor protects switched LED',{version:1,components:[part('uno','uno'),part('a','button'),part('b','button'),part('lamp','led'),part('r','resistor')],connections:[
   wire('uno','5V','a','1'),wire('a','2','r','1'),wire('r','2','lamp','A'),wire('lamp','K','b','1'),wire('b','2','uno','GND')]},[]],
 ['open switch does not energize LED',{version:1,components:[part('uno','uno'),part('a','button'),part('lamp','led')],connections:[
   wire('uno','5V','a','1'),wire('lamp','A','a','2')]},[]],
 ['open button is safe',{version:1,components:[part('uno','uno'),part('sw','button')],connections:[
   wire('uno','5V','sw','1')]},[]]
];
const dir=mkdtempSync(join(tmpdir(),'circuit-electrical-'));
try {
 for(const [name,data,codes] of cases){
   const js=Electrical.analyze(data,registry);
   assert.deepEqual(js.map(d=>d.code),codes,name+' diagnostic codes');
   for(const issue of js){
     assert(issue.endpoints?.length>=2,name+' must expose relevant pins');
     for(const end of issue.endpoints){
       const part=data.components.find(c=>c.id===end.component);
       assert(part&&registry.components[part.type].pins.some(pin=>pin.id===end.pin),name+' must refer to real pins');
     }
     if(issue.code.startsWith('SWITCH_')){
       assert(issue.switches?.length>0,name+' must identify the required button presses');
       assert(issue.switches.every(id=>data.components.some(c=>c.id===id&&c.type==='button')));
     }
   }
   const file=join(dir,'diagram.json');writeFileSync(file,JSON.stringify(data));
   const py=spawnSync('python3',['tools/circuit_atlas.py','analyze',file],{cwd:root,encoding:'utf8'});
   assert([0,1].includes(py.status),name+' Python failure: '+py.stderr);
   assert.deepEqual(js,JSON.parse(py.stdout),name+' browser/Python parity');
   assert.equal(py.status,js.some(d=>d.severity==='error')?1:0,name+' exit status');
 }
}finally{rmSync(dir,{recursive:true,force:true});}
console.log('Electrical-rule parity passed: '+cases.length+' mixed-voltage, cross-board and LED cases');
