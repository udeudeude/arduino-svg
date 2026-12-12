import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
const require=createRequire(import.meta.url);
const {compose}=require('../compose.js');
const Sketch=require('../arduino-code.js');
const registry=JSON.parse(readFileSync(new URL('../registry/components.json',import.meta.url),'utf8'));
const make=(prompt)=>compose(prompt,registry).diagram;
for(const prompt of [
  'Uno with 2 LEDs on D3 and D5 and a button on D2',
  'Arduino Nano with three LEDs on pins D3, D5 and D6',
  'Uno with two buttons on D2 D4',
  'Uno with three LEDs on D3 D5 D6'
]){
  const d=make(prompt),result=Sketch.generate(d,registry);
  assert.deepEqual(result.errors,[],prompt+': '+result.errors.join('; '));
  assert(result.code?.includes('#include <Arduino.h>'));
  assert(result.code.includes('void setup()')&&result.code.includes('void loop()'));
  assert.equal(result.outputs.length,d.components.filter(c=>c.type==='led').length);
  assert.equal(result.inputs.length,d.components.filter(c=>c.type==='button').length);
  const checked=Sketch.check(result.code,d,registry);
  assert.equal(checked.ok,true,prompt+': '+JSON.stringify(checked));
  for(const input of result.inputs)assert(result.code.includes('INPUT_PULLUP'));
}
const nano=make('Nano with 1 LED on D3 and a button on D2');
const nanoResult=Sketch.generate(nano,registry);
assert.deepEqual(nanoResult.outputs.map(x=>x.pin),[3]);
assert.deepEqual(nanoResult.inputs.map(x=>x.pin),[2],'Nano physical pad IDs must map to firmware digital numbers');
let modified=structuredClone(nano);
modified.connections=modified.connections.filter(w=>w.from.component!=='board'||w.from.pin!=='6');
assert(Sketch.generate(modified,registry).errors.length,'Disconnected LED must not yield confident firmware');
modified=structuredClone(nano);
modified.connections=modified.connections.filter(w=>w.to.component!=='board'&&w.from.component!=='board');
assert(Sketch.generate(modified,registry).errors.length);
modified=structuredClone(nano);
modified.components.push({id:'speaker',type:'buzzer',x:10,y:10});
assert.match(Sketch.generate(modified,registry).errors.join('; '),/Unsupported component/);
// C++ strings and comments must not masquerade as a valid configured output.
const deceptivelyNamed=make('Uno with an LED on D3');
const deception='void setup(){ Serial.println("pinMode(3, OUTPUT)"); }\n// pinMode(3, OUTPUT)\nvoid loop() {}';
const bogus=Sketch.check(deception,deceptivelyNamed,registry);
assert(bogus.errors.some(e=>e.includes('Missing pinMode for wired D3')),
  'Static checker must not accept pinMode text hidden in comments or strings');
const plain=JSON.parse(readFileSync(new URL('../examples/led-circuit.json',import.meta.url),'utf8'));
const example=Sketch.generate(plain,registry);
assert.equal(example.outputs[0].pin,13);
assert.equal(Sketch.check(example.code,plain,registry).ok,true);
let wrong=example.code.replace('LED_PIN_1 = 13','LED_PIN_1 = 12');
let issues=Sketch.check(wrong,plain,registry);
assert(issues.errors.some(e=>e.includes('Missing pinMode for wired D13')));
assert(issues.warnings.some(e=>e.includes('D12')));
wrong=example.code.replace('pinMode(LED_PIN_1, OUTPUT)','pinMode(LED_PIN_1, INPUT_PULLUP)');
issues=Sketch.check(wrong,plain,registry);
assert(issues.errors.some(e=>e.includes('wired for OUTPUT')));
wrong=nanoResult.code.replace('pinMode(BUTTON_PIN_1, INPUT_PULLUP)','pinMode(BUTTON_PIN_1, INPUT)');
issues=Sketch.check(wrong,nano,registry);
assert(issues.errors.some(e=>e.includes('wired for INPUT_PULLUP')));
wrong=nanoResult.code.replace('digitalRead(BUTTON_PIN_1)','digitalWrite(BUTTON_PIN_1, HIGH)');
issues=Sketch.check(wrong,nano,registry);
assert(issues.errors.some(e=>e.includes('wired as an input')));
const dir=mkdtempSync(join(tmpdir(),'atlas-sketch-')),file=join(dir,'circuit.json'),ino=join(dir,'sketch.ino');
writeFileSync(file,JSON.stringify(nano));
const generated=JSON.parse(execFileSync(process.execPath,['tools/sketch.mjs',file,'--output',ino],{encoding:'utf8'}));
assert.equal(generated.outputs[0].pin,3);
assert.match(readFileSync(ino,'utf8'),/INPUT_PULLUP/);
const checked=JSON.parse(execFileSync(process.execPath,['tools/sketch.mjs',file,'--check',ino],{encoding:'utf8'}));
assert.equal(checked.ok,true);
writeFileSync(ino,'void setup() { pinMode(99, OUTPUT); }\nvoid loop() {}');
assert.equal(spawnSync(process.execPath,['tools/sketch.mjs',file,'--check',ino]).status,1);
console.log('Arduino sketch: physical pad mapping, net-derived roles, sample behavior, mismatched source, unsupported topologies and CLI passed.');
