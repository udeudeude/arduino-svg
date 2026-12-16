'use strict';
/* Arduino sketch generation from ELECTRICAL NETS, not component names or a stale
 * composer snapshot. Conservative by design: unsupported wiring is refused. */
(function(root){
  const Nets=typeof module!=='undefined'&&module.exports?require('./networks.js'):root.CircuitNetworks;
  const BOARD_TYPES=new Set(['uno','uno-r3-populated','nano-populated']);
  // Breadboards are internal conductive strips, not active components.
  // All generations (including source-pitch-calibrated models) use the same
  // verified net graph. Never infer physical lead placement from this list.
  const PASSIVE_TYPES=new Set(['breadboard','breadboard-half','breadboard-254','breadboard-half-254']);
  function signal(pin){
    const value=String(pin.signal||pin.id||'').toUpperCase();
    const match=/^D([0-9]{1,2})(?:\D|$)/.exec(value);
    return match?Number(match[1]):null;
  }
  function ground(pin){return pin.role==='ground'||/^(?:GND|GROUND)(?:\W|$)/i.test(pin.signal||pin.id);}
  function power(pin){return pin.role==='power'||/^(?:\+?5V|3V3|VIN)(?:\W|$)/i.test(pin.signal||pin.id);}
  function inspect(diagram,registry){
    const errors=[],warnings=[],outputs=[],inputs=[];
    const fail=message=>{if(!errors.includes(message))errors.push(message);};
    if(!diagram||!Array.isArray(diagram.components)||!Array.isArray(diagram.connections)||!registry?.components)
      return {errors:['A versioned circuit with components, connections and registry is required.'],warnings,outputs,inputs,board:null};
    const components=new Map(diagram.components.map(c=>[c.id,c]));
    if(components.size!==diagram.components.length)fail('Duplicate component IDs.');
    const boards=diagram.components.filter(c=>BOARD_TYPES.has(c.type));
    if(boards.length!==1)fail('Sketch generation requires exactly one supported Uno or classic Nano board.');
    const board=boards[0]||null;
    for(const c of diagram.components){
      if(!registry.components[c.type])fail('Unknown component type: '+c.type);
      else if(!BOARD_TYPES.has(c.type)&&!['led','resistor','button',...PASSIVE_TYPES].includes(c.type))
        fail('Unsupported component '+c.id+' ('+c.type+'); firmware behavior cannot be inferred.');
    }
    if(errors.length)return {board,outputs,inputs,errors,warnings};
    let nets;
    try{nets=Nets.build(diagram,registry);}catch(e){
      return {board,outputs,inputs,errors:['Invalid connectivity: '+e.message],warnings};
    }
    const key=Nets.endpointKey;
    const netById=new Map(nets.nets.map(net=>[net.id,net.members]));
    const netId=(id,pin)=>nets.membership[key(id,pin)]||null;
    const members=(id,pin)=>netById.get(netId(id,pin))||[{component:id,pin}];
    const def=id=>registry.components[components.get(id).type];
    const pinOf=ep=>def(ep.component).pins.find(pin=>pin.id===ep.pin);
    const boardPins=registry.components[board.type].pins;
    const boardGround=new Set(boardPins.filter(ground).map(pin=>netId(board.id,pin.id)).filter(Boolean));
    const grounded=(id,pin)=>boardGround.has(netId(id,pin));
    const digital=ep=>{
      if(ep.component!==board.id)return null;
      const number=signal(pinOf(ep));
      return number!==null?number:null;
    };
    const digitalPins=group=>group.map(digital).filter(n=>n!==null);
    const used=new Map();
    function reserve(number,kind,id){
      if(number<2||number>13)fail(id+': only Arduino D2–D13 are supported for generated sketches (D0/D1 are serial pins).');
      if(used.has(number))fail('D'+number+' has conflicting roles: '+used.get(number)+' and '+kind+' '+id+'.');
      else used.set(number,kind+' '+id);
    }
    const resistorUsage=new Set();
    for(const led of diagram.components.filter(c=>c.type==='led')){
      const a=members(led.id,'A'),k=members(led.id,'K');
      if(!grounded(led.id,'K'))fail(led.id+': LED cathode must reach board GND.');
      if(grounded(led.id,'A'))fail(led.id+': LED anode is on the ground net.');
      if(digitalPins(a).length)fail(led.id+': LED anode reaches a digital pin without an isolated series resistor.');
      const resistorEnds=a.filter(ep=>components.get(ep.component)?.type==='resistor');
      if(resistorEnds.length!==1) {fail(led.id+': LED anode requires exactly one series resistor connection.');continue;}
      const r=resistorEnds[0];
      if(!['1','2'].includes(r.pin)){fail(r.component+': unsupported resistor terminal.');continue;}
      const other=r.pin==='1'?'2':'1',source=members(r.component,other);
      const pins=[...new Set(digitalPins(source))];
      if(pins.length!==1){fail(led.id+': opposite resistor terminal must reach exactly one Arduino digital pin.');continue;}
      if(netId(r.component,r.pin)===netId(r.component,other))fail(r.component+': resistor is electrically bypassed.');
      if(source.some(ep=>components.get(ep.component)?.type==='led'))
        fail(led.id+': series resistor output shares a net with another LED.');
      reserve(pins[0],'LED',led.id);
      if(resistorUsage.has(r.component))fail(r.component+': resistor shared by multiple LED branches.');
      resistorUsage.add(r.component);
      outputs.push({component:led.id,resistor:r.component,pin:pins[0]});
    }
    for(const button of diagram.components.filter(c=>c.type==='button')){
      const one=members(button.id,'1'),two=members(button.id,'2');
      const ground1=grounded(button.id,'1'),ground2=grounded(button.id,'2');
      if(ground1===ground2){fail(button.id+': exactly one switch side must connect to board GND.');continue;}
      const inputNet=ground1?two:one;
      const pins=[...new Set(digitalPins(inputNet))];
      if(pins.length!==1){fail(button.id+': switch input side must connect to exactly one Arduino digital pin.');continue;}
      if(inputNet.some(ep=>components.get(ep.component)?.type==='resistor'||
         components.get(ep.component)?.type==='led'))
        fail(button.id+': switch input net contains another active circuit element.');
      reserve(pins[0],'button',button.id);
      inputs.push({component:button.id,pin:pins[0],activeLow:true});
    }
    // Registered boards include physically common pads (for example
    // Uno D11/D12/D13 and their ICSP counterparts). Their internal nets
    // exist even without a jumper. Do not misdiagnose these unused internal
    // copper groups as externally wired Arduino outputs.
    const externallyWiredNets=new Set(diagram.connections.flatMap(wire=>
      [netId(wire.from.component,wire.from.pin),netId(wire.to.component,wire.to.pin)]).filter(Boolean));
    for(const pin of boardPins){
      const n=signal(pin);
      if(n===null||!externallyWiredNets.has(netId(board.id,pin.id)))continue;
      if(!used.has(n))fail('Wired D'+n+' has no supported LED/button topology.');
    }
    for(const resistor of diagram.components.filter(c=>c.type==='resistor')){
      if(!resistorUsage.has(resistor.id)&&['1','2'].some(pin=>netId(resistor.id,pin)))
        fail(resistor.id+': connected resistor is not part of a recognized LED branch.');
    }
    for(const pin of boardPins.filter(power))
      if(grounded(board.id,pin.id))fail('Board power and ground are shorted together.');
    for(const wire of diagram.connections){
      for(const end of [wire.from,wire.to]){
        if(!components.has(end.component)||!registry.components[components.get(end.component).type]?.pins.some(p=>p.id===end.pin))
          fail('Connection references an unknown component or pin.');
      }
    }
    outputs.sort((a,b)=>a.pin-b.pin||a.component.localeCompare(b.component));
    inputs.sort((a,b)=>a.pin-b.pin||a.component.localeCompare(b.component));
    if(!outputs.length&&!inputs.length)fail('Connect at least one supported LED or button to generate a sketch.');
    return {board:{id:board.id,type:board.type},outputs,inputs,errors,warnings};
  }
  function generate(diagram,registry){
    const result=inspect(diagram,registry);
    if(result.errors.length)return {...result,code:null,behavior:null};
    const {outputs,inputs}=result;
    const lines=[
      '// Circuit Atlas | Arduino demonstration sketch',
      '// Generated from verified pin connectivity, not from part labels.',
      '// DEMO behavior only: buttons control paired LEDs; other LEDs blink.',
      '// Pressed INPUT_PULLUP buttons read LOW. Verify actual hardware.',
      '#include <Arduino.h>',''
    ];
    outputs.forEach((item,i)=>lines.push('constexpr uint8_t LED_PIN_'+(i+1)+' = '+item.pin+'; // '+item.component+' via '+item.resistor));
    inputs.forEach((item,i)=>lines.push('constexpr uint8_t BUTTON_PIN_'+(i+1)+' = '+item.pin+'; // '+item.component+', active LOW'));
    lines.push('','void setup() {');
    outputs.forEach((_,i)=>lines.push('  pinMode(LED_PIN_'+(i+1)+', OUTPUT);'));
    inputs.forEach((_,i)=>lines.push('  pinMode(BUTTON_PIN_'+(i+1)+', INPUT_PULLUP);'));
    if(inputs.length>outputs.length)lines.push('  Serial.begin(9600); // Report unpaired button presses');
    lines.push('}','', 'void loop() {');
    if(outputs.length>inputs.length)
      lines.push('  const bool blinkOn = (millis() / 500UL) % 2UL == 0;');
    outputs.forEach((_,i)=>{
      if(i<inputs.length){
        lines.push('  const bool buttonPressed_'+(i+1)+' = digitalRead(BUTTON_PIN_'+(i+1)+') == LOW;');
        lines.push('  digitalWrite(LED_PIN_'+(i+1)+', buttonPressed_'+(i+1)+' ? HIGH : LOW);');
      }
      else lines.push('  digitalWrite(LED_PIN_'+(i+1)+', blinkOn ? HIGH : LOW);');
    });
    inputs.forEach((_,i)=>{
      if(i<outputs.length)return;
      lines.push('  static bool previous_'+(i+1)+' = false;');
      lines.push('  const bool pressed_'+(i+1)+' = digitalRead(BUTTON_PIN_'+(i+1)+') == LOW;');
      lines.push('  if (pressed_'+(i+1)+' && !previous_'+(i+1)+') Serial.println("Button '+(i+1)+' pressed");');
      lines.push('  previous_'+(i+1)+' = pressed_'+(i+1)+';');
    });
    lines.push('}','');
    const paired=Math.min(outputs.length,inputs.length);
    const behavior=paired
      ?(paired===1?'Button 1 lights LED 1 while held.':'Buttons 1–'+paired+' light LEDs 1–'+paired+' while held.')+
        (outputs.length>paired?' Other LEDs blink every half-second.':'')+
        (inputs.length>paired?' Other button presses appear in the serial monitor.':'')
      :outputs.length?'All connected LEDs blink every half-second.':'Button presses appear in the serial monitor at 9600 baud.';
    return {...result,code:lines.join('\n'),behavior};
  }
  function check(code,diagram,registry){
    const topology=inspect(diagram,registry);
    const errors=[...topology.errors],warnings=[...topology.warnings],modes=new Map();
    if(typeof code!=='string'||!code.trim())errors.push('Provide Arduino sketch source to check.');
    if(errors.length)return {ok:false,errors,warnings,checkedPinModes:0,topology};
    // Intentional subset of Arduino syntax. Unsupported computed pin
    // expressions produce explicit warnings, never false assurances.
    // Keep comments and quoted strings from masquerading as executable
    // pinMode calls. This is still a bounded static check, not a C++ parser.
    const clean=code.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
      match=>match.replace(/[^\n]/g,' '));
    const constants=new Map();
    const declarations=/\b(?:constexpr\s+|const\s+)?(?:uint8_t|int|byte)\s+([A-Za-z_]\w*)\s*=\s*(\d{1,2})\s*;/g;
    for(const m of clean.matchAll(declarations))constants.set(m[1],Number(m[2]));
    for(const m of clean.matchAll(/^\s*#define\s+([A-Za-z_]\w*)\s+(\d{1,2})\s*$/gm))
      constants.set(m[1],Number(m[2]));
    const resolve=expr=>/^\d+$/.test(expr)?Number(expr):constants.get(expr);
    const expected=new Map([...topology.outputs.map(x=>[x.pin,'OUTPUT']),...topology.inputs.map(x=>[x.pin,'INPUT_PULLUP'])]);
    let count=0;
    for(const m of clean.matchAll(/\bpinMode\s*\(\s*([^,()]+)\s*,\s*([^,()]+)\s*\)/g)){
      count++;
      const expr=m[1].trim(),mode=m[2].trim(),pin=resolve(expr);
      if(pin===undefined){warnings.push('Cannot resolve pinMode pin expression "'+expr+'".');continue;}
      if(!['INPUT','INPUT_PULLUP','OUTPUT'].includes(mode)){
        warnings.push('Cannot statically interpret pinMode mode "'+mode+'" for D'+pin+'.');continue;
      }
      if(modes.has(pin)&&modes.get(pin)!==mode)errors.push('D'+pin+' is configured with conflicting pin modes.');
      modes.set(pin,mode);
      if(expected.has(pin)&&expected.get(pin)!==mode)
        errors.push('D'+pin+' is wired for '+expected.get(pin)+' but sketch sets '+mode+'.');
      if(!expected.has(pin))warnings.push('Sketch configures D'+pin+', which has no recognized device in this circuit.');
    }
    for(const [pin,mode] of expected)
      if(!modes.has(pin))errors.push('Missing pinMode for wired D'+pin+' ('+mode+').');
    for(const m of clean.matchAll(/\b(digitalWrite|digitalRead)\s*\(\s*([^,()]+)\s*[,)]/g)){
      const operation=m[1],expr=m[2].trim(),pin=resolve(expr);
      if(pin===undefined){warnings.push('Cannot resolve '+operation+' pin "'+expr+'".');continue;}
      const mode=expected.get(pin);
      if(!mode)warnings.push(operation+' refers to D'+pin+', which has no recognized wired device.');
      else if(operation==='digitalWrite'&&mode!=='OUTPUT')
        errors.push('digitalWrite targets D'+pin+' wired as an input.');
      else if(operation==='digitalRead'&&mode==='OUTPUT')
        warnings.push('digitalRead samples D'+pin+' wired as an LED output.');
    }
    return {ok:!errors.length&&!warnings.length,errors:[...new Set(errors)],
      warnings:[...new Set(warnings)],checkedPinModes:count,topology};
  }
  const api={inspect,generate,check};
  root.CircuitSketch=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
