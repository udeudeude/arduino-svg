import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const Views=require('../circuit-views.js');
const Compose=require('../compose.js');
const registry=JSON.parse(readFileSync(new URL('../registry/components.json',import.meta.url),'utf8'));
const example=Compose.compose('Arduino Uno Rev3 with one red LED on D3 and a button on D2',registry).diagram;
const original=JSON.stringify(example);
const schematic=Views.schematic(example,registry);
assert.equal(schematic.recognized,true,JSON.stringify(schematic.errors));
assert.match(schematic.svg,/ARDUINO UNO/);
assert.match(schematic.svg,/D3/);
assert.match(schematic.svg,/D2/);
assert.match(schematic.svg,/INPUT_PULLUP/);
assert.match(schematic.svg,/GND bus/);
assert.match(schematic.mobileSvg,/viewBox="0 0 340/);
assert.match(schematic.mobileSvg,/INPUT_PULLUP/);
assert.match(schematic.mobileSvg,/D3/);
assert.match(schematic.mobileSvg,/GND/);
assert(!/<path d="M21 [\\d.]+L319 [\\d.]+"/.test(schematic.mobileSvg),
  'An uninterrupted wire through an open switch, resistor, or LED would visually short it');
assert.match(schematic.mobileSvg,/M21 132L136 132/,
  'Button lead stops at the registered open switch terminal');
assert.match(schematic.mobileSvg,/M21 282L93 282/,
  'Resistor lead stops at its symbol rather than bypassing its value');
assert.match(schematic.svg,/A → K/);
assert(!schematic.svg.includes('[object Object]'));
assert.equal(schematic.rows.length,2);
const plan=Views.assembly(example,registry);
assert.equal(plan.steps.length,example.connections.length);
assert(plan.steps.some(s=>s.from.pin==='connector64'||s.to.pin==='connector64'));
assert(plan.steps.some(s=>s.from.pin==='connector57'||s.to.pin==='connector57'));
for(const step of plan.steps)for(const end of [step.from,step.to]){
  assert(end.pin&&end.component&&end.signal&&end.partLabel);
  assert(registry.components[example.components.find(p=>p.id===end.component).type].pins.some(p=>p.id===end.pin));
}
assert.match(plan.notice,/NOT been verified/);
assert.equal(JSON.stringify(example),original,'Views must not edit source geometry, nets or connections');
const throughBreadboard=structuredClone(example);
throughBreadboard.components.push({id:'physical-proto',type:'breadboard-254',x:1350,y:70});
const led=throughBreadboard.components.find(p=>p.type==='led');
const groundingIndex=throughBreadboard.connections.findIndex(w=>
  (w.from.component===led.id&&w.from.pin==='K')||
  (w.to.component===led.id&&w.to.pin==='K'));
assert(groundingIndex>=0);
const removed=throughBreadboard.connections.splice(groundingIndex,1)[0];
const groundEnd=removed.from.component===led.id?removed.to:removed.from;
throughBreadboard.connections.push(
  {from:{component:led.id,pin:'K'},to:{component:'physical-proto',pin:'a1'}},
  {from:{component:'physical-proto',pin:'e1'},to:groundEnd}
);
const stripSchematic=Views.schematic(throughBreadboard,registry);
assert.equal(stripSchematic.recognized,true,JSON.stringify(stripSchematic.errors));
assert.equal(stripSchematic.rows.length,schematic.rows.length,
  'A proven conductive breadboard strip must preserve the electrical diagram');

const broken=structuredClone(example);
const ledId=broken.components.find(p=>p.type==='led').id;
broken.connections=broken.connections.filter(w=>w.from.component!==ledId&&w.to.component!==ledId);
const refusal=Views.schematic(broken,registry);
assert(!refusal.recognized,'Never draw plausible schematic for unsupported wiring');
assert.equal(refusal.connections.length,broken.connections.length);
const unknown=structuredClone(example);
unknown.components.find(p=>p.type==='led').label='<script>alert("X")</script>';
const escaped=Views.schematic(unknown,registry);
assert(escaped.recognized);
assert(!escaped.svg.includes('<script>'));
assert(escaped.svg.includes('&lt;script&gt;'));
assert(escaped.mobileSvg.includes('&lt;script&gt;'));
console.log('Electrical/assembly linked representation tests passed');
