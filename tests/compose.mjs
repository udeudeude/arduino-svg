import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync, mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
const require=createRequire(import.meta.url);
const {compose,ComposeError}=require('../compose.js');
const {build,endpointKey}=require('../networks.js');
const Routing=require('../routing.js');
const Crossings=require('../crossings.js');
const registry=JSON.parse(readFileSync(new URL('../registry/components.json',import.meta.url),'utf8'));
function assertDiagram(result,ledCount,buttonCount) {
  const d=result.diagram, byID=new Map(d.components.map(c=>[c.id,c]));
  assert.equal(d.version,1);
  assert.equal(d.components.length,1+2*ledCount+buttonCount);
  assert.equal(d.connections.length,3*ledCount+2*buttonCount);
  assert.equal(new Set(d.components.map(c=>c.id)).size,d.components.length);
  for(const c of d.components){assert(registry.components[c.type]);assert(Number.isFinite(c.x)&&Number.isFinite(c.y));}
  for(const wire of d.connections){for(const end of [wire.from,wire.to]){
    const def=registry.components[byID.get(end.component)?.type];
    assert(def,'every wire points to an existing component');
    assert(def.pins.some(p=>p.id===end.pin),'pin must exist on registered component');
  }}
  const connected=build(d,registry).membership;
  const ground=registry.components[d.components[0].type].pins.find(p=>p.role==='ground'||p.signal==='GND'||p.id==='GND');
  const groundNet=connected[endpointKey('board',ground.id)];
  assert(groundNet,'board ground must have a wired connection');
  for(let i=1;i<=ledCount;i++){
    const resistor=d.connections.filter(w=>w.from.component==='r'+i||w.to.component==='r'+i);
    assert.equal(resistor.length,2,'LED requires a series resistor');
    assert.equal(connected[endpointKey('led'+i,'K')],groundNet,'each LED cathode must share board ground');
  }
  for(let i=1;i<=buttonCount;i++)
    assert.equal(connected[endpointKey('button'+i,'2')],groundNet,
      'each INPUT_PULLUP button must connect to ground');
  const routes=Routing.routeAll(d.connections,d.components,registry);
  if(routes.some(route=>!route.routed))console.error('BLOCKED COMPOSITION',JSON.stringify({
    components:d.components.map(x=>({id:x.id,type:x.type,x:x.x,y:x.y,rotation:x.rotation??0})),
    routes:routes.map((route,i)=>({i,routed:route.routed,from:d.connections[i].from,to:d.connections[i].to,points:route.points}))
  }));
  assert(routes.every(route=>route.routed),'composition must avoid obstructed routes');
  const overlaps=Crossings.decorate(routes).reduce((n,v)=>n+v.overlaps.length,0);
  assert(overlaps<=4,'avoid excessive long overlapping wire runs in composed circuits: '+overlaps);

}
const uno=compose('Make an Arduino Uno with two LEDs on D3 and D5 and a button on D2',registry);
assert.deepEqual(uno.assignments,{leds:['D3','D5'],buttons:['D2']});
assert.equal(uno.diagram.components[0].type,'uno-r3-populated',
  'Compose must render the licensed populated Uno Rev3, not the deprecated rectangular mockup');
assert.equal(uno.diagram.components[0].rotation??0,0,
  'Preserve the official landscape artwork and readable physical silkscreen');
// Three densely packed loads cannot clear all resistor/LED and ground
// corridors, so this prompt intentionally falls back to the established,
// fully routed placement rather than drawing false dashed red connections.
assert.equal(uno.diagram.components.find(c=>c.id==='r1').rotation,90);
assert.equal(uno.diagram.components.find(c=>c.id==='led1').rotation,270);
const unoPart=id=>uno.diagram.components.find(c=>c.id===id);
assert.equal(unoPart('board').y,330,'Constrained compositions retain a clear upright layout');
assert.equal(unoPart('led1').y,15);
assert.equal(unoPart('r1').y,170);
assert.equal(unoPart('button1').y,170);
const compact=compose('Uno with an LED on D3 and a button on D2',registry);
assert.equal(compact.diagram.components.find(c=>c.id==='board').y,260,
  'The standard single-LED/button example uses a shorter header-side arrangement');
assert.equal(compact.diagram.components.find(c=>c.id==='led1').rotation,180,
  'The compact LED cathode points toward its return wire');
const compactButton=compact.diagram.components.find(c=>c.id==='button1');
assert.equal(compactButton.rotation,270,
  'The compact button must face its signal terminal toward the physical D header');
const Rotation=require('../rotation.js');
const buttonPins=registry.components.button.pins;
const signalContact=Rotation.point(compactButton,buttonPins.find(p=>p.id==='1'),registry.components.button);
const groundContact=Rotation.point(compactButton,buttonPins.find(p=>p.id==='2'),registry.components.button);
assert(signalContact.y>groundContact.y+60,
  'The actual ground pad must face the upper return while the D2 contact faces the board');
assert.equal(compactButton.y,110,
  'Keep the signal-facing switch clear of the physical header and resistor gutters');
const totalRoutedUnits=Routing.routeAll(compact.diagram.connections,compact.diagram.components,registry)
  .reduce((sum,route)=>sum+route.points.slice(1).reduce((length,point,index)=>
    length+Math.abs(point.x-route.points[index].x)+Math.abs(point.y-route.points[index].y),0),0);
assert(totalRoutedUnits<1350,
  'Compact Uno wiring must avoid the previous 1482-unit right-side input detour: '+totalRoutedUnits);
assertDiagram(compact,1,1);
assert(uno.diagram.connections.some(w=>w.from.component==='board'&&w.from.pin==='connector64'),
  'Uno digital D3 must resolve to its source-verified physical shield connector');
assert(uno.diagram.connections.some(w=>w.to.component==='board'&&w.to.pin==='connector57'),
  'Use a documented Uno ground connector adjacent to the digital header');
assert(!uno.diagram.components.some(c=>c.type==='uno'),'Do not generate legacy artwork');

assert.equal(uno.design.led.seriesResistorOhms,820);
assert.equal(uno.diagram.generatedDesign.led.seriesResistorOhms,820);
assert(uno.design.led.estimatedPerPinMilliAmps.maximum<=5);
assertDiagram(uno,2,1);
// The most visible phone example previously had TWO red-dashed blocked wires.
// Every digital-pin pair should produce actual clear paths, not plausible-looking
// broken circuit geometry. Test both arbitrary pin assignment and label spacing.
const digitalPins=['D2','D3','D4','D5','D6','D7','D8','D9','D10','D11','D12','D13'];
for(const ledPin of digitalPins)for(const buttonPin of digitalPins){
  if(ledPin===buttonPin)continue;
  const prompt='Uno with one LED on '+ledPin+' and a button on '+buttonPin;
  const result=compose(prompt,registry);
  assert.deepEqual(result.assignments,{leds:[ledPin],buttons:[buttonPin]});
  const routed=Routing.routeAll(result.diagram.connections,result.diagram.components,registry);
  assert(routed.every(path=>path.routed),'Blocked wire in '+prompt);
}
const counted=compose('Uno with 2 LEDs on D3 and D5 and 2 buttons on D2 and D4',registry);
assert.deepEqual(counted.assignments,{leds:['D3','D5'],buttons:['D2','D4']},
  'The next device count must never be mistaken for a numbered pin');
assertDiagram(counted,2,2);
// Ordinary prose places the count before its color or behavior adjective.
const colored=compose('Arduino Uno with two red LEDs on D3 and D5 and one push button on D2',registry);
assert.deepEqual(colored.assignments,{leds:['D3','D5'],buttons:['D2']});
assertDiagram(colored,2,1);
const describedBlink=compose('Make one flashing red LED on D3 with an Arduino Uno',registry);
assert.equal(describedBlink.requestedBehavior,'blink-led');
assertDiagram(describedBlink,1,0);
const buttonAndColor=compose('A button controls one red LED on an Arduino Uno',registry);
assert.equal(buttonAndColor.requestedBehavior,'button-held-led');
assertDiagram(buttonAndColor,1,1);
for(const prompt of [
  'Make a red LED blink every 2 seconds on Arduino Uno',
  'Flash a red LED on D3 at 2 Hz',
  'Make a steady LED on Arduino Uno',
  'Arduino Uno with one LED that should never blink'
])assert.throws(()=>compose(prompt,registry),ComposeError,'Must not ignore behavior requirement: '+prompt);
const bare=compose('Arquino uno r3',registry);
assert.equal(bare.diagram.components.length,1,'Bare board description should create a standalone board');
assert.equal(bare.diagram.components[0].type,'uno-r3-populated');
assert.equal(bare.diagram.connections.length,0);
assert.match(bare.summary,/unwired board/);
const bareNano=compose('Arduino Nano',registry);
assert.equal(bareNano.diagram.components[0].type,'nano-populated');
assert.equal(bareNano.diagram.connections.length,0);
const nano=compose('Arduino Nano with three LEDs on pins D3, D5 and D6',registry);
assert.equal(nano.diagram.components[0].type,'nano-populated');
assert.deepEqual(nano.assignments.leds,['D3','D5','D6']);
assertDiagram(nano,3,0);
assert.equal(nano.diagram.connections[0].from.pin,'6','Nano D3 must resolve to physical pad 6');
const buttons=compose('An Arduino Uno with 2 pushbuttons on D2 and D4',registry);
assert.deepEqual(buttons.assignments.buttons,['D2','D4']);
assertDiagram(buttons,0,2);
assert(buttons.assumptions.join(' ').includes('INPUT_PULLUP'));
assert.equal(buttons.design.led,null);
const economical=compose('Uno with 2 LEDs on D3 and D5',registry,{maxLedMilliAmps:2});
assert.equal(economical.design.led.seriesResistorOhms,2200);
assert(economical.diagram.components.some(c=>c.label?.includes('2200 Ω')));
assert.throws(()=>compose('Uno with LED',registry,{maxLedMilliAmps:50}),RangeError);
const auto=compose('One LED and a button',registry);
assert.deepEqual(auto.assignments.leds,['D3']);
assert.deepEqual(auto.assignments.buttons,['D2']);
assert(auto.assumptions.some(x=>x.includes('Assumed Arduino Uno')));
for(const prompt of [
  'six servos driven by Arduino Nano',
  'An Arduino Uno with an LED without a resistor',
  'Arduino Uno with two LEDs on D3 and D3',
  'Arduino Uno with three LEDs on D3, D5',
  'Arduino Uno with an LED on D3 and an LED on D5',
  'Arduino Uno with a 220 ohm resistor and an LED',
  'Arduino Pico with an LED',
  'Arduino Uno with an LED on D0',
  'Arduino Uno with 2 LEDs on D3 and D5, and a button on D3',
  'Arduino Uno and Nano with an LED',
  'Arduino Uno controlling 10 LEDs',
  'Arduino with a buzzer',
  ''
])assert.throws(()=>compose(prompt,registry),ComposeError,prompt);
const path=join(mkdtempSync(join(tmpdir(),'circuit-compose-')),'diagram.json');
execFileSync(process.execPath,[resolve('tools/compose.mjs'),'Nano with two LEDs on D5 and D6','--output',path]);
const plain=JSON.parse(readFileSync(path,'utf8'));
assert.equal(plain.components[0].type,'nano-populated');
assertDiagram({diagram:plain},2,0);
console.log('Prompt composer passed: pin resolution, registry contract, safe resistor topology, pull-up semantics, CLI, and unsupported-request rejection.');


{
  const blink=compose('Make an Arduino Uno blink',registry);
  assert.equal(blink.assignments.leds.length,1);
  assert.equal(blink.assignments.buttons.length,0);
  assert(blink.assumptions.some(x=>x.includes('fixed 500 ms example firmware')));
  const button=compose('Make a button-controlled LED with an Arduino Uno',registry);
  assert.equal(button.assignments.leds.length,1);
  assert.equal(button.assignments.buttons.length,1);
  assert(button.assumptions.some(x=>x.includes('Firmware must explicitly')));
  assert.throws(()=>compose('Make a dimming LED',registry),ComposeError);
}


{
  // A natural-language intention must survive into the diagram and the code.
  const {generate}=require('../arduino-code.js');
  const controlled=compose('Arduino Uno Rev3: Button controls an LED on D3',registry);
  assert.equal(controlled.requestedBehavior,'button-held-led');
  assert.deepEqual(controlled.assignments,{leds:['D3'],buttons:['D2']});
  assertDiagram(controlled,1,1);
  const controlledSketch=generate(controlled.diagram,registry);
  assert.deepEqual(controlledSketch.errors,[]);
  assert.match(controlledSketch.behavior,/Button 1 lights LED 1 while held/);
  const flashing=compose('Make a blinking red LED on D3 with Arduino Uno Rev3',registry);
  assert.equal(flashing.requestedBehavior,'blink-led');
  assert.deepEqual(flashing.assignments,{leds:['D3'],buttons:[]});
  assertDiagram(flashing,1,0);
  assert.match(generate(flashing.diagram,registry).behavior,/blink every half-second/);
  // Never quietly substitute a red 5 V model for an explicit different part.
  assert.throws(()=>compose('Arduino Uno and one blue LED on D3',registry),/red-LED voltage model/);
  assert.throws(()=>compose('Arduino Uno with one green LED on D3',registry),/red-LED voltage model/);
  assert.throws(()=>compose('Arduino Uno, LED on D3 using 3.3 V',registry),/5 V Arduino output only/);
  assert.throws(()=>compose('Arduino Uno with an LED powered at 12V',registry),/5 V Arduino output only/);
  assert.throws(()=>compose('Blink LED and a button',registry),/explicit behavior design/);
  assert.throws(()=>compose('Button controls two LEDs',registry),/exactly one LED and one button/);
  assert.throws(()=>compose('A button toggles an LED',registry),/switching behavior/);
  // A user specifying a different temporal or button behavior must not
  // receive the fixed in-phase blink / held-button demo without consent.
  for (const [description,reason] of [
    ['Make two LEDs on D3 and D5 blink alternately on an Arduino Uno',/Alternating or sequenced/],
    ['Arduino Uno with three red LEDs on D3 D5 D6 chasing in sequence',/Alternating or sequenced/],
    ['Arduino Uno with two red LEDs on D3 and D5 flashing out-of-phase',/Alternating or sequenced/],
    ['Make a red LED blink slowly on D3 with Arduino Uno',/fast or slow blink/],
    ['Arduino Uno: blink a red LED on D3 faster',/fast or slow blink/],
    ['Arduino Uno with a button that controls an LED when button is not pressed',/Button-release or inverse/]
  ])assert.throws(()=>compose(description,registry),reason,
    'Do not silently substitute demo firmware for user-intended behavior: '+description);
  for(const description of [
    "Arduino Uno with LED on D3, don't include a resistor",
    'Arduino Uno with LED on D3, omit the series resistor'
  ])assert.throws(()=>compose(description,registry),/Refusing to wire LEDs without current-limiting resistors/,
    'Explicitly omitted resistors must never be added without telling the user');
  const ordinaryMultiple=compose('Arduino Uno with two blinking red LEDs on D3 and D5',registry);
  assert.deepEqual(ordinaryMultiple.assignments.leds,['D3','D5']);
  assert.match(require('../arduino-code.js').generate(ordinaryMultiple.diagram,registry).behavior,
    /All connected LEDs blink every half-second/);
  assert(ordinaryMultiple.assumptions.some(s=>s.includes('All 2 requested LEDs blink together')),
    'Do not tell a multi-LED user that the sketch only blinks one LED');
  assert.equal(compose('Arduino Uno, one red LED on D3 with 5V power',registry).assignments.leds[0],'D3');
}

{
  const composed=compose('Arduino Uno with one red LED on D3',registry);
  const resistor=composed.diagram.components.find(part=>part.type==='resistor');
  assert(resistor,'Composition must provide a modeled physical resistor');
  assert.equal(resistor.resistanceOhms,composed.design.led.seriesResistorOhms);
  assert.equal(resistor.resistorTolerancePercent,5);
  assert.equal(resistor.label.includes(String(resistor.resistanceOhms)+' Ω'),true);
}


{
  // Natural language that merely *mentions* a pin must not silently wire a
  // different default pin. That is a wrong physical build, not a minor typo.
  assert.deepEqual(compose('Uno with an LED to D8',registry).assignments.leds,['D8']);
  assert.deepEqual(compose('Arduino Uno with a red LED wired to D8 and a button to D2',registry).assignments,
    {leds:['D8'],buttons:['D2']});
  assert.deepEqual(compose('Arduino Nano with one red LED connected to pin 9',registry).assignments.leds,['D9']);
  for(const prompt of [
    'Connect D8 to an LED on an Arduino Uno',
    'Arduino Uno LED D8',
    'Arduino Uno with one LED on D3 and pin D5',
    'Arduino Uno without an LED',
    'Arduino Uno with no buttons'
  ])assert.throws(()=>compose(prompt,registry),ComposeError,
    'Never silently create an electrically different circuit: '+prompt);
  assert.throws(()=>compose('Uno with one LED on D3 plus pin D8',registry),
    /D8.*not attached/);
  assert.equal(compose('Arduino Uno',registry).diagram.components.length,1,
    'Users can still ask for an unwired source-verified board');
}

{
  // A source-verified Uno is not a valid answer to a request for a *different*
  // physical load. Omission would look deceptively like a successful design.
  for(const prompt of [
    'Arduino Uno with a fan',
    'Arduino Uno with a breadboard',
    'Arduino Uno with one LED on D3 and a lamp',
    'Arduino Nano and a light bulb'
  ])assert.throws(()=>compose(prompt,registry),/Unsupported component:/,
    'An unsupported accessory must never disappear silently: '+prompt);
  for(const prompt of [
    'Arduino Uno with a resistor',
    'Arduino Uno and two jumpers',
    'Arduino Uno with a 5V power source'
  ])assert.throws(()=>compose(prompt,registry),/additional parts or connections/,
    'Only an explicitly bare board request may create an unwired board: '+prompt);
  assert.throws(()=>compose('Arduino Uno with 0 LED',registry),
    /supports 1 to 8 LEDs/,'Zero must never be reinterpreted as one LED');
  assert.throws(()=>compose('Arduino Uno with 0 button',registry),
    /supports 1 to 8 buttons/,'Zero must never be reinterpreted as one button');
  assert.equal(compose('Arduino Uno Rev3',registry).diagram.components.length,1);
  assert.equal(compose('Arduino Uno with a red LED on D3',registry).assignments.leds[0],'D3');
}

// A different Arduino board variant must not be depicted as the official
// Uno Rev3 or classic Nano: the physical USB, headers and pin identities differ.
{
  for(const prompt of [
    'Arduino Nano Every with a red LED on D3',
    'Arduino Nano 33 BLE with an LED on D3',
    'Arduino Nano RP2040 Connect with an LED on D3',
    'Arduino Uno WiFi Rev2 with a button on D2',
    'Arduino Uno R4 WiFi with a red LED on D3',
    'Arduino Uno Rev3 SMD with a red LED on D3',
    'Arduino Leonardo with an LED on D3',
    'Arduino Micro with an LED on D3',
    'Arduino Pro Mini with an LED on D3'
  ])assert.throws(()=>compose(prompt,registry),
    /Unsupported board model:.*Only classic Arduino Uno Rev3 and classic Arduino Nano/,
    'Do not substitute a different physical board and its sockets: '+prompt);
  for(const prompt of ['Arduino Uno Rev3 with a red LED on D3',
    'Arduino Nano with a red LED on D3']) {
    const result=compose(prompt,registry);
    assert.equal(result.diagram.components[0].type,
      prompt.includes('Uno')?'uno-r3-populated':'nano-populated');
    assertDiagram(result,1,0);
  }
}

// A switch specification must survive Compose; no latching or multiple-contact
// device can quietly turn into a two-terminal normally-open pushbutton.
{
  for(const prompt of [
    'Arduino Uno with a red LED on D3 and a slide switch on D2',
    'Arduino Uno with an LED on D3 and a rocker switch on D2',
    'Arduino Uno with LED on D3 and a DIP switch on D2',
    'Arduino Uno with LED on D3 and a normally closed button on D2',
    'Arduino Uno with LED on D3 and a SPDT switch on D2'
  ])assert.throws(()=>compose(prompt,registry),/Unsupported switch type:.*normally-open momentary pushbuttons/,
    'Never reinterpret a physical switch as a pushbutton: '+prompt);
  for(const prompt of [
    'Arduino Uno with a red LED on D3 and a rotary encoder',
    'Arduino Uno with an LED on D3 and a joystick',
    'Arduino Uno with one LED on D3 and a photocell',
    'Arduino Uno with an LED and an LCD',
    'Arduino Uno with an LED and a photoresistor'
  ])assert.throws(()=>compose(prompt,registry),/Unsupported request:/,
    'Never omit a requested unsupported part: '+prompt);
  const valid=compose('Uno with an LED on D3 and a momentary pushbutton on D2',registry);
  assert.deepEqual(valid.assignments,{leds:['D3'],buttons:['D2']});
  assertDiagram(valid,1,1);
}

// An explicit alternate physical pad must never turn into a default D3 output.
{
  for(const prompt of [
    'Arduino Uno with an LED on A0',
    'Arduino Uno with a button on analog pin 2',
    'Arduino Uno with a red LED to 5V',
    'Arduino Uno with an LED between 5V and GND',
    'Arduino Uno with one button connected to GND',
    'Arduino Nano with an LED on VIN'
  ])assert.throws(()=>compose(prompt,registry),/Analog contact|Explicit wiring/,
    'Never substitute a different physical header: '+prompt);
  assert.deepEqual(compose('Arduino Uno with one red LED on D3 with 5V power',registry).assignments.leds,
    ['D3'],'A supply assumption is not a requested power-pad connection');
}

// Explicit resistor or current targets must not silently become the standard
// 820-ohm, <=5 mA design, even with common workshop shorthand.
{
  const requested=[
    ['Uno with an LED on D3 and a 1k resistor',1000],
    ['Arduino Uno with a resistor 4.7k and an LED',4700],
    ['Arduino Uno with an LED on D3 and a 2.2kΩ resistor',2200], // lowercase article before a number must not look like analog A2
    ['Arduino Uno with an LED on D3 and a 1000 ohm resistor',1000],
    ['Arduino Uno with 2 red LEDs on D3 and D5 and a 1k resistor',1000]
  ];
  for(const [description,ohms] of requested){
    const result=compose(description,registry);
    assert.equal(result.design.led.seriesResistorOhms,ohms,description);
    assert.equal(result.design.led.selectedSeries,'user-specified',description);
    assert(result.design.led.estimatedPerPinMilliAmps.maximum<=5,description);
    assert(result.assumptions.some(s=>s.includes('requested '+ohms+' Ω')),description);
    assert(result.diagram.components.filter(c=>c.type==='resistor')
      .every(c=>c.resistanceOhms===ohms&&c.label.includes(ohms+' Ω')),description);
    assertDiagram(result,result.assignments.leds.length,0);
  }
  for(const description of [
    'Arduino Uno with an LED on D3 and a 330R resistor',
    'Arduino Uno with a 220 ohm resistor and an LED'
  ])assert.throws(()=>compose(description,registry),/exceeds the 5 mA design ceiling/,
    'Unsafe requested resistor must fail closed: '+description);
  assert.throws(()=>compose('Arduino Uno with an LED and a 1k resistor and a 2k resistor',registry),
    /Only one shared nominal resistor value/);
  assert.throws(()=>compose('Arduino Uno with a 1k resistor',registry),
    /without an LED|additional parts or connections/);

  for (const description of [
    'Arduino Uno with LED on D3 at 20mA',
    'Arduino Uno with a red LED drawing 5 milliamps',
    'Arduino Uno with an LED using 500µA'
  ]) assert.throws(()=>compose(description,registry),/Requested .* cannot be applied/,
    'Never silently replace explicit current: '+description);
  assert.throws(()=>compose('Uno with a 1/4W resistor and an LED',registry),
    /power rating was specified/);
  for (const description of [
    'Arduino Uno with a diode and a red LED on D3',
    'Arduino Uno with a piezo and a button',
    'Arduino Uno with a red LED on D3 and an inductor'
  ]) assert.throws(()=>compose(description,registry),/Unsupported component:/);
  assert.equal(compose('Uno with one LED on D3',registry).design.led.seriesResistorOhms,820);
  assert.equal(compose('Uno with LED on D3',registry,{maxLedMilliAmps:4}).design.led.targetCeilingMilliAmps,4);
}
