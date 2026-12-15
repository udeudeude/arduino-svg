'use strict';
/* Deterministic prompt-to-diagram compiler. No network, model, or invented parts.
 * The limited grammar is intentional: ambiguous hardware requests must fail
 * rather than silently creating a plausible-looking unsafe circuit.
 */
(function(root) {
  const COUNT_WORDS={a:1,an:1,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8};
  const PIN_ORDER=['D3','D5','D6','D9','D10','D11','D12','D13','D4','D7','D8','D2'];
  const colors={output:'#d97732',return:'#394c59',input:'#247b9b'};
  const Design=(typeof module!=='undefined'&&module.exports)?require('./design.js'):root.CircuitDesign;
  const Routing=(typeof module!=='undefined'&&module.exports)?require('./routing.js'):root.CircuitRouting;
  class ComposeError extends Error {
    constructor(message){super(message);this.name='ComposeError';}
  }
  function group(prompt,pattern,name) {
    const match=pattern.exec(prompt);
    if(!match)return {count:0,pins:[]};
    if([...prompt.matchAll(new RegExp(pattern.source,'gi'))].length>1)
      throw new ComposeError('Describe '+name+' in one group, not several separate clauses, to avoid dropping requested devices.');
    const raw=(match[1]||'').toLowerCase();
    // Numeric zero is an explicit request for no device, not a missing count.
    // Falling back from 0 to the singular default would add unwanted wiring.
    const count=raw ? (Object.hasOwn(COUNT_WORDS,raw)?COUNT_WORDS[raw]:Number(raw)) : null;
    const plural=/s\b/i.test(match[2]);
    const suffix=prompt.slice(match.index+match[0].length);
    // A numbered *next device* is not another pin. In "2 LEDs on D3 and
    // D5 and 2 buttons on D2", the final 2 is the button count, not D2.
    const nextDevice=/\b(?:\d+|a|an|one|two|three|four|five|six|seven|eight)\s+(?:LEDs?|(?:push\s*)?buttons?|switch(?:es)?)\b|\b(?:LEDs?|(?:push\s*)?buttons?|switch(?:es)?)\b/i.exec(suffix);
    const scopedSuffix=nextDevice?suffix.slice(0,nextDevice.index):suffix;
    // A pin list can be separated by commas, spaces, &, or 'and'. Stop
    // as soon as the next phrase cannot possibly be part of a pin number.
    const detail=/^\s*(?:on|at|using|to|wired\s+to|attached\s+to|connected\s+to)\s+(?:digital\s+)?(?:pins?\s+)?((?:D?\d{1,2}\s*(?:(?:,|&|\band\b)\s*)?)+)/i.exec(scopedSuffix);
    const pins=detail ? [...detail[1].matchAll(/D?(\d{1,2})\b/gi)].map(m=>'D'+Number(m[1])) : [];
    const n=count===null?(pins.length||(!plural?1:null)):count;
    if(n===null)throw new ComposeError('Specify how many '+name+' you want, or list their digital pins.');
    if(n<1||n>8)throw new ComposeError('This composer supports 1 to 8 '+name+' per diagram.');
    if(pins.length&&pins.length!==n)
      throw new ComposeError('You requested '+n+' '+name+' but supplied '+pins.length+' pins.');
    if(new Set(pins).size!==pins.length)throw new ComposeError('Do not repeat digital pin assignments.');
    return {count:n,pins};
  }
  function locatePin(def,signal) {
    const token=signal.toUpperCase();
    const candidates=def.pins.filter(pin=>pin.id.toUpperCase()===token||
      String(pin.signal||'').toUpperCase().split(/[^A-Z0-9]+/).includes(token));
    if(!candidates.length)throw new ComposeError('The registered board has no verified connector for '+signal+'.');
    return candidates[0].id;
  }
  function compose(input,registry,options={}) {
    if(typeof input!=='string'||!input.trim())throw new ComposeError('Describe a circuit first.');
    if(input.length>1500)throw new ComposeError('Keep the circuit description under 1500 characters.');
    if(!registry||!registry.components)throw new ComposeError('Component registry is unavailable.');
    // Uno and Nano are families, not interchangeable physical footprints.
    // "Nano Every" and "Uno WiFi Rev2" have different headers/electronics,
    // while "Uno Rev3 SMD" has a different populated board illustration.
    // Never accept a named variant and silently draw the classic footprint.
    const incompatibleBoard=/\b(?:arduino\s+)?(?:leonardo|due|zero|yun|mega(?:\s*\d+)?|micro|(?:pro\s*)?mini|pro\s*micro|mkr(?:\s+\w+)?|giga|portenta|esplora|nicla|lilypad|nano\s*(?:every|33\b|esp32|rp2040|ble\b|iot\b|matter\b|sense\b|connect\b|r4\b)|uno\s*(?:r\s*4\b|rev(?:ision)?\s*4\b|rev(?:ision)?\s*2\b|r\s*2\b|wi[- ]?fi\b|q\b|mini\b|smd\b|(?:r\s*3|rev(?:ision)?\s*3)\s+smd\b))\b/i.exec(input);
    if(incompatibleBoard)throw new ComposeError('Unsupported board model: '+incompatibleBoard[0]+'. Only classic Arduino Uno Rev3 and classic Arduino Nano are modeled; no diagram was created.');
    const forbidden=/\b(esp32|esp8266|raspberry\s*pi|pico|teensy|arduino\s+mega|arduino\s+r4|servos?|stepper|motors?|relays?|transistors?|mosfets?|sensors?|displays?|screens?|neopixels?|speakers?|microphones?|batter(?:y|ies)|mains|solenoids?|strips?|wifi|bluetooth|capacitors?|potentiometers?|buzzers?|rotary\s+encoders?|encoders?|joysticks?|photoresistors?|photocells?|thermistors?|lcds?|oleds?|seven[- ]segment|optocouplers?)\b/i.exec(input);
    if(forbidden)throw new ComposeError('Unsupported request: '+forbidden[0]+'. No circuit was created. Use the editor or a verified component specification.');
    // A maintained, multi-contact, or normally-closed switch cannot be
    // substituted for the normally-open momentary pushbutton in this template.
    const otherSwitch=/\b(?:slide|rocker|rotary|reed|dip|toggle|latching|maintained|limit|wall|light|on\s*[\/-]\s*off)\s+(?:micro[\s-]?)?switch(?:es)?\b|\b(?:normally[\s-]+closed|spdt|dpdt|spst|changeover|latching|maintained)\s+(?:(?:push\s*)?buttons?|switch(?:es)?)\b|\bmicroswitch(?:es)?\b/i.exec(input);
    if(otherSwitch)throw new ComposeError('Unsupported switch type: '+otherSwitch[0]+'. Only normally-open momentary pushbuttons are modeled; no circuit was created.');
    if(/\b(?:without|no|remove|skip|omit|exclude)\s+(?:a\s+|the\s+|any\s+)?(?:series\s+|current[- ]limiting\s+)?resistors?\b/i.test(input)||
       /\b(?:do\s+not|don't|dont|never)\s+(?:add|include|use|fit|place|put)\s+(?:a\s+|the\s+|any\s+)?(?:series\s+|current[- ]limiting\s+)?resistors?\b/i.test(input))
      throw new ComposeError('Refusing to wire LEDs without current-limiting resistors.');
    // The resistor calculator assumes a *red* 1.8–2.2 V LED and a 5 V
    // Arduino output. Silently substituting these for a requested color or
    // supply is an electrical-design error, not graceful language handling.
    const otherColor=/\b(?:blue|green|white|yellow|amber|orange|purple|violet|pink|uv|ultraviolet|infrared|rgb)\b/i.exec(input);
    if(otherColor)throw new ComposeError('A '+otherColor[0]+' LED or part is not covered by the verified red-LED voltage model. No circuit was created; use a measured forward voltage in a reviewed design.');
    const supply=/\b(\d+(?:\.\d+)?)\s*v(?:olts?)?\b/i.exec(input);
    if((supply&&Number(supply[1])!==5)||/\b3v3\b/i.test(input))
      throw new ComposeError('The current templates model a 5 V Arduino output only. Explicit other supply voltages require a new electrical calculation; no circuit was created.');
    // The natural-language preview must not quietly replace a specified
    // resistor or current with its different default calculated values.
    // Electronics descriptions commonly say "330R", "1k resistor", or
    // "resistor 4.7k" without ever spelling out "ohms".
    const resistorPattern=/\b(?:\d+(?:\.\d+)?\s*(?:[kKmM]\s*)?(?:ohms?\b|Ω)|\d+(?:\.\d+)?\s*[rR]\b|\d+(?:\.\d+)?\s*[kKmM]\s*(?=resistors?\b)|resistors?\s*(?:of|at|rated\s+at|value\s+of)?\s*\d+(?:\.\d+)?\s*[kKmM]\b)/gi;
    const resistorValues=[...input.matchAll(resistorPattern)];
    if(resistorValues.length>1)
      throw new ComposeError('Only one shared nominal resistor value is supported. Specify one value for all red LEDs.');
    let requestedOhms=null;
    if(resistorValues.length){
      const value=/\d+(?:\.\d+)?\s*[kKmMrR]?/.exec(resistorValues[0][0]);
      const number=/\d+(?:\.\d+)?/.exec(value?.[0]||'');
      const unit=/[kKmMrR]/.exec((value?.[0]||'').slice((number?.[0]||'').length));
      requestedOhms=Number(number?.[0])*(unit?.[0].toLowerCase()==='k'?1000:unit?.[0].toLowerCase()==='m'?1000000:1);
      if(!Number.isFinite(requestedOhms)||requestedOhms<10||requestedOhms>100000)
        throw new ComposeError('Specify a nominal resistor value between 10 Ω and 100 kΩ. No diagram was created.');
    }
    const specifiedCurrent=/\b\d+(?:\.\d+)?\s*(?:m\s*a|milliamps?|milliamperes?|microamps?|microamperes?|[µμ]a)\b/i.exec(input);
    if(specifiedCurrent)throw new ComposeError('Requested '+specifiedCurrent[0].trim()+' cannot be applied. Set the 1–10 mA ceiling using the LED current control; no circuit was created.');
    const powerRating=/\b(?:\d+\s*\/\s*\d+|\d+(?:\.\d+)?)\s*(?:w|watts?)\b/i.exec(input);
    if(powerRating)throw new ComposeError('A power rating was specified ('+powerRating[0].trim()+') but physical resistor ratings are not selected or verified here. No circuit was created.');
    const boardName=/\bnano\b/i.test(input)?'nano-populated':/\buno\b/i.test(input)?'uno-r3-populated':null;
    if(/\bnano\b/i.test(input)&&/\buno\b/i.test(input))
      throw new ComposeError('Choose exactly one board: Arduino Uno or Nano.');
    const board=boardName||'uno-r3-populated';
    // Household loads and assembly platforms are not interchangeable with
    // two-terminal INPUT_PULLUP buttons or modeled 5 V red LEDs.
    const unmodeledHardware=/\b(?:fans?|lamps?|light\s*bulbs?|bulbs?|breadboards?|inductors?|diodes?|piezo(?:s|elements?|discs?)?|shields?|modules?|pumps?|solenoids?|transformers?|jumper\s*wires?|crystals?|oscillators?|op[- ]?amps?)\b/i.exec(input);
    if(unmodeledHardware)throw new ComposeError('Unsupported component: '+unmodeledHardware[0]+'. Compose can currently place only an Arduino Uno/Nano, red LEDs with calculated series resistors, and pushbuttons. No partial circuit was created.');
    // Check inverse-button intent before parsing repeated button references in a clause.
    if(/\b(?:when|while|if|unless)\s+(?:the\s+)?(?:button|switch)\s+(?:is\s+)?(?:not\s+pressed|unpressed|released|open)\b|\b(?:not\s+pressed|unpressed)\s+(?:button|switch)\b/i.test(input))
      throw new ComposeError('Button-release or inverse behavior is unsupported. The sketch lights the LED only while held.');
    const leds=group(input,/\b(?:(\d+|a|an|one|two|three|four|five|six|seven|eight)\s+)?(?:(?:blinking|flashing|red)\s+){0,3}(LEDs?)\b/i,'LEDs');
    const buttons=group(input,/\b(?:(\d+|a|an|one|two|three|four|five|six|seven|eight)\s+)?((?:push\s*)?buttons?|switch(?:es)?)\b/i,'buttons');
    // Fail closed on *mentioned* digital pins we couldn't attach to a device.
    // Otherwise "LED to D8" or "connect D8 to an LED" can silently produce
    // a perfectly plausible-looking but wrong D3 connection.
    const recognizedPins=new Set([...leds.pins,...buttons.pins]);
    const mentionedPins=[...input.matchAll(/\bD\s*(\d{1,2})\b|\b(?:digital\s+)?pins?\s*(?:D\s*)?(\d{1,2})\b|\bdigital\s+(\d{1,2})\b/gi)]
      .map(match=>'D'+Number(match[1]||match[2]||match[3]));
    // The analog and power headers are not aliases for the digital connector.
    // "LED on A0" previously became the visually plausible default D3 circuit.
    // A space after lowercase "a" is an article, not an analog-pin prefix.
    // Formerly "a 2.2kΩ resistor" was misread as analog contact A2.
    const analogContact=/\bA(\d{1,2})\b|\banalog\s+(?:pin\s+)?(\d{1,2})\b/i.exec(input);
    if(analogContact)throw new ComposeError('Analog contact A'+Number(analogContact[1]||analogContact[2])+' is not supported by this D2–D13 digital template. No circuit was created.');
    // Explicit 5V/GND/VIN pad wiring cannot be substituted with a digital
    // output. A bare "with 5V power" assumption is still allowed.
    const powerEndpoint=/\b(?:on|at|to|between|from|via)\s+(?:the\s+)?\+?\s*(5\s*V|3\.?3\s*V|VIN|VCC|GND|GROUND|AREF|IOREF|RESET)\b/i.exec(input);
    if(powerEndpoint)throw new ComposeError('Explicit wiring to '+powerEndpoint[1]+' cannot be represented by this digital LED/button template. Describe an LED on D3 or a button on D2; no circuit was created.');
    // "Uno without LEDs" must never create the very LED that was excluded.
    // A bare-board request is supported, but negation is not a device count.
    const negated=/\b(?:without|no|skip|omit|exclude|remove)\s+(?:(?:any|a|an|the|one|red|blinking|flashing|push)\s+){0,3}(?:LEDs?|(?:push\s*)?buttons?|switch(?:es)?)\b/i.exec(input);
    if(negated)throw new ComposeError('A component was explicitly excluded. To create an unwired board, enter “Arduino Uno” or “Arduino Nano”; no circuit was created.');

    // Support a narrowly defined functional request without pretending to
    // understand arbitrary prose. A button-controlled LED needs one of each.
    // An explicit count or pin assignment always takes precedence.
    const wantsBlink=/\b(?:blink(?:s|ing)?|flash(?:es|ing)?)\b/i.test(input);
    const wantsButtonLed=/\b(?:button|pushbutton|switch)[- ]controlled\s+led\b|\b(?:led|light)\s+(?:controlled|operated)\s+by\s+(?:a\s+)?(?:button|switch)\b|\b(?:button|switch)\s+(?:controls?|operates?|turns?\s+on)\s+(?:(?:an?|one|two|three|four|five|six|seven|eight|\d+)\s+)?(?:red\s+)?(?:leds?|lights?)\b/i.test(input);
    if(wantsBlink&&!leds.count)leds.count=1;
    if(wantsButtonLed){if(!leds.count)leds.count=1;if(!buttons.count)buttons.count=1;}
    // Explicit behavioral distinctions are part of the requested circuit.
    // The demonstration sketch drives every unpaired LED *in phase* at
    // 500 ms and makes paired LEDs light only while a button is held. A
    // visually plausible wiring diagram is not a license to silently replace
    // alternating sequences, rates, or inverse button behavior with that demo.
    if(/\b(?:alternat(?:e|es|ing|ely)|out[- ]of[- ]phase|sequential(?:ly)?|in\s+sequence|in\s+turns?|one\s+at\s+a\s+time|chasing?|stagger(?:ed|ing)?|random(?:ly)?|morse|sos)\b/i.test(input))
      throw new ComposeError('Alternating or sequenced LED behavior is unsupported. The current sketch blinks all unpaired LEDs together.');
    if(wantsBlink&&/\b(?:slowly|quickly|rapidly|faster|slower|fast|slow)\b/i.test(input))
      throw new ComposeError('A fast or slow blink was requested. Only a fixed 500 ms interval is implemented; no circuit was created.');

    // Timing and steady-state requests cannot silently turn into the fixed
    // 500-ms demonstration sketch. Their behavior needs an explicit design.
    if(/\b(?:every|each|once\s+(?:a|per)|twice\s+(?:a|per))\s+(?:\d+(?:\.\d+)?\s*)?(?:milliseconds?|ms|seconds?|secs?|minutes?|hours?)\b|\b\d+(?:\.\d+)?\s*(?:hz|hertz|milliseconds?|ms|seconds?|secs?|minutes?|hours?)\b/i.test(input))
      throw new ComposeError('A custom blink rate or timing requirement was requested. The current sketch only alternates every 500 ms; no circuit was created.');
    if(/\b(?:steady|steadily|constantly|continuously|always[- ]on|always[- ]off|never[- ]blink|without\s+blink(?:ing)?|don.t\s+blink)\b/i.test(input))
      throw new ComposeError('Constant-on/off or no-blink behavior is not implemented in this template. No circuit was created.');
    if(wantsBlink&&buttons.count)
      throw new ComposeError('Blinking with a button needs an explicit behavior design. The current demo would make the first LED follow the button, not blink. No circuit was created.');
    if(wantsButtonLed&&(leds.count!==1||buttons.count!==1))
      throw new ComposeError('Button-controlled templates currently support exactly one LED and one button. A larger circuit would receive unrequested blinking behavior; no circuit was created.');
    if(/\b(?:toggl(?:e|es|ing|ed)|latch(?:ing)?|until|normally[- ]on|when\s+released|on\s+release)\b|\b(?:off|dark)\s+(?:while|when)\b/i.test(input))
      throw new ComposeError('The requested switching behavior is not implemented by the firmware templates. No circuit was created.');

    if(/\b(?:fade|dimm(?:ing|able)?|pulse|pwm|servo|temperature|humidity|distance|motion|alarm|timer|clock|wireless)\b/i.test(input))
      throw new ComposeError('This behavior is not supported by the verified circuit templates. No circuit was created.');

    // An explicitly impossible behavior must be reported before the stricter
    // pin grammar, so "LED blink slowly on D3" explains the unsupported rate
    // rather than misleadingly implying only D3 is the problem.
    for(const signal of mentionedPins)if(!recognizedPins.has(signal))
      throw new ComposeError('You mentioned '+signal+' but it was not attached to a component. Write “an LED on '+signal+'” or “a button on '+signal+'”; no circuit was created.');

    if(!leds.count&&!buttons.count&&boardName&&
       (/\b(?:with|and|plus|including|connected\s+to)\b/i.test(input)||
        /\bresistors?\b/i.test(input)))
      throw new ComposeError('A bare board was recognized, but additional parts or connections were requested. Write “Arduino Uno” for an unwired board, or describe supported red LEDs and buttons with their pins. No partial circuit was created.');
    if(!leds.count&&!buttons.count&&!boardName)throw new ComposeError('Name an Arduino Uno or Nano board, or describe LEDs and buttons to add. Other hardware is not inferred.');
    const parts=registry.components;
    for(const type of [board,...(leds.count?['led','resistor']:[]),...(buttons.count?['button']:[])])
      if(!parts[type])throw new ComposeError('Registry is missing required part: '+type);
    const used=new Set();
    function allocate(groupInfo,name,preferred) {
      const pins=groupInfo.pins.slice();
      for(const signal of pins){
        const n=Number(signal.slice(1));
        if(n<2||n>13)throw new ComposeError('Pin '+signal+' is unsupported for this digital-input/output template (use D2 through D13).');
        if(used.has(signal))throw new ComposeError('Digital pin '+signal+' is assigned to more than one device.');
        locatePin(parts[board],signal);
        used.add(signal);
      }
      while(pins.length<groupInfo.count){
        const free=preferred.find(p=>!used.has(p));
        if(!free)throw new ComposeError('Not enough supported digital pins for '+name+'.');
        locatePin(parts[board],free);
        pins.push(free);used.add(free);
      }
      return pins;
    }
    const ledPins=allocate(leds,'LEDs',PIN_ORDER);
    const buttonPins=allocate(buttons,'buttons',['D2','D4','D7','D8',...PIN_ORDER]);
    if(requestedOhms!==null&&!ledPins.length)
      throw new ComposeError('A resistor value was supplied without an LED. Specify a red LED on a digital pin; no diagram was created.');
    let design;
    try {
      design=Design.plan(board,ledPins.length,options.maxLedMilliAmps===undefined?5:options.maxLedMilliAmps,requestedOhms);
    } catch(error){
      if(requestedOhms!==null&&error instanceof RangeError)throw new ComposeError(error.message);
      throw error;
    }
    // Prefer the physical GND contact adjacent to the Uno digital header, rather than the
    // ICSP ground near the middle of the PCB. Every chosen contact is a verified pad.
    const ground=(board==='uno-r3-populated'&&parts[board].pins.find(pin=>pin.id==='connector57')) ||
      parts[board].pins.find(pin=>pin.role==='ground'||pin.signal==='GND'||pin.id==='GND');
    if(!ground)throw new ComposeError('The selected board has no documented ground connector.');
    // The official Uno illustration must remain in its manufacturer's
    // upright landscape orientation. Place circuits ABOVE the real digital
    // header, not alongside an enormous sideways board with sideways text.
    const nano=board==='nano-populated';
    const realUno=board==='uno-r3-populated';
    const items=[
      ...ledPins.map((signal,index)=>({kind:'led',index,signal})),
      ...buttonPins.map((signal,index)=>({kind:'button',index,signal}))
    ].sort((a,b)=>{
      const pa=parts[board].pins.find(p=>p.id===locatePin(parts[board],a.signal));
      const pb=parts[board].pins.find(p=>p.id===locatePin(parts[board],b.signal));
      return (realUno?pa.x:pa.y)-(realUno?pb.x:pb.y)||a.signal.localeCompare(b.signal);
    });
    const columns=Math.ceil(items.length/4);
    const boardX=realUno?80:nano?650+450*(columns-1):70;
    // One to three loads fit above the real Uno without stacking components
    // into the towering roof-shaped ground loop. Keep the horizontal signal
    // sequence D pin -> resistor -> LED -> ground (or button -> ground).
    // Larger projects retain the proven multi-column upright arrangement.
    const compactUno=realUno&&items.length>0&&items.length<=3&&options.compactUno!==false;
    const boardY=realUno?(compactUno?260:330):100;
    const compactSlots=[];
    if(compactUno){
      const width=item=>item.kind==='led'?235:125;
      const total=items.reduce((sum,item)=>sum+width(item),0)+20*(items.length-1);
      let cursor=boardX+Math.min(580,parts[board].size.w-75-total);
      for(const item of items){
        compactSlots.push(cursor);
        cursor+=width(item)+20;
      }
    }
    const components=[{id:'board',type:board,x:boardX,y:boardY,
      label:nano?'Arduino Nano':'Arduino Uno Rev3'}];
    // Fan the real top-header contacts into a horizontal column of circuits.
    // Preserve order by their physical X coordinate, and give every
    // label and upright device enough space on the printable SVG.
    let topCenters=[];
    if(realUno&&items.length){
      const pinXs=items.map(item=>boardX+parts[board].pins.find(
        p=>p.id===locatePin(parts[board],item.signal)).x);
      const gap=items.length>6?126:150;
      const span=(items.length-1)*gap;
      const center=pinXs.reduce((a,b)=>a+b,0)/pinXs.length;
      const minimum=boardX+75;
      const maximum=boardX+parts[board].size.w-75-span;
      const start=Math.max(minimum,Math.min(center-span/2,Math.max(minimum,maximum)));
      topCenters=items.map((_,i)=>start+i*gap);
    }
    const connections=[];
    const grounds=[];
    const ep=(id,pin)=>({component:id,pin});
    const connect=(a,ap,b,bp,color)=>connections.push({from:ep(a,ap),to:ep(b,bp),color});
    const slot=index=>compactUno
      ? {x:compactSlots[index],y:140}
      : realUno
        ? {x:topCenters[index],y:190}
        : {x:(nano?100:405)+450*Math.floor(index/4),y:135+155*(index%4)};
    items.forEach((item,index)=>{
      const {kind,signal}=item,p=slot(index);
      if(kind==='led'){
        const rid='r'+(item.index+1),lid='led'+(item.index+1);
        const rx=compactUno?p.x+115:realUno?p.x-28:nano?p.x+220:p.x;
        const lx=compactUno?p.x:realUno?p.x-40:nano?p.x:p.x+220;
        // Keep the real board geometry untouched, but group miniature parts
        // near its top header. The former 230–290 unit LED/resistor separation
        // forced long exposed ground loops and made Fit waste phone pixels.
        // A rotated LED ends at y=107; the resistor begins at y=170,
        // leaving 63 vector units for labels, independently routed wires
        // and the router's bounded 24-unit clearance.
        components.push({id:rid,type:'resistor',x:rx,y:compactUno?153:realUno?170:p.y+12,
          resistanceOhms:design.led.seriesResistorOhms,
          resistorTolerancePercent:design.led.resistorTolerancePercent,
          ...(realUno&&!compactUno?{rotation:90}:{}),
          label:'R'+(item.index+1)+' · '+design.led.seriesResistorOhms+' Ω'});
        components.push({id:lid,type:'led',x:lx,y:compactUno?140:realUno?15:p.y,
          ...(compactUno?{rotation:180}:realUno?{rotation:270}:nano?{rotation:180}:{}),
          label:'LED '+(item.index+1)+' · '+signal});
        // On the real Uno, current goes upward from its top D header to the
        // bottom of the upright resistor and then to the LED anode.
        connect('board',locatePin(parts[board],signal),rid,compactUno?'2':realUno||nano?'2':'1',colors.output);
        connect(rid,compactUno?'1':realUno||nano?'1':'2',lid,'A',colors.output);
        grounds.push(ep(lid,'K'));
      } else {
        const id='button'+(item.index+1),bx=compactUno?p.x:realUno?p.x-40:nano?p.x:p.x+220;
        // Put the signal-side button terminal on the edge facing the Uno D
        // header, with its ground-side terminal above the switch. The
        // previous 180-degree rotation forced a long U-shaped signal run
        // around the right side of the physical board on a narrow phone.
        components.push({id,type:'button',x:bx,y:compactUno?110:realUno?170:p.y,
          ...(compactUno?{rotation:270}:realUno?{rotation:270}:nano?{rotation:180}:{}),
          label:'Button '+(item.index+1)+' · '+signal});
        connect('board',locatePin(parts[board],signal),id,'1',colors.input);
        grounds.push(ep(id,'2'));
      }
    });
    // One explicit common ground instead of N superimposed long return lines.
    // The shared ground is electrical topology, not an inferred SVG junction.
    grounds.forEach((endpoint,index)=>{
      const destination=index?grounds[index-1]:ep('board',ground.id);
      connect(endpoint.component,endpoint.pin,
        destination.component,destination.pin,colors.return);
    });
    // Close-spaced vector footprints can leave a visually tempting but
    // electrically *unroutable* corridor. Never publish dashed red false
    // connections as an automatic composition merely for a smaller canvas.
    // Fall back to the established upright placement for that exact prompt.
    if(compactUno&&Routing.routeAll(connections,components,registry).some(r=>!r.routed))
      return compose(input,registry,{...options,compactUno:false});
    const assumptions=[];
    if(!boardName)assumptions.push('Assumed Arduino Uno because no board was named.');
    if(ledPins.length)assumptions.push('Assumed red LED forward voltage 1.8–2.2 V and modeled supply 4.75–5.25 V. '+(requestedOhms===null?'Selected '+design.led.seriesResistorOhms+' Ω E12 resistors':'Used your requested '+design.led.seriesResistorOhms+' Ω nominal resistance for every LED, assuming ±5% tolerance')+'; modeled worst-case current is '+design.led.estimatedPerPinMilliAmps.maximum+' mA, at or below the '+design.led.targetCeilingMilliAmps+' mA ceiling. Actual part tolerances, ratings and LED forward voltages must be checked.');
    if(buttonPins.length)assumptions.push('Pushbuttons connect digital inputs to ground: firmware must use INPUT_PULLUP, with pressed = LOW.');
    if(wantsBlink)assumptions.push(ledPins.length===1
      ? 'Interpreted “blink” as one LED output circuit; fixed 500 ms example firmware must be checked separately.'
      : 'All '+ledPins.length+' requested LEDs blink together every 500 ms in the example firmware, not alternately. The program is uncompiled and must be checked separately.');
    if(wantsButtonLed)assumptions.push('Interpreted “button-controlled LED” as an LED output and a separate INPUT_PULLUP button input. Firmware must explicitly implement their relationship.');
    assumptions.push('Board power, other loads, resistor tolerances, firmware and physical assembly require independent validation. Generated design data is an advisory snapshot, invalidated by subsequent editing.');
    return {format:'circuit-atlas/composition-result',version:1,
      prompt:input,summary:(!ledPins.length&&!buttonPins.length)
        ? (nano?'Arduino Nano':'Arduino Uno Rev3')+' — unwired board'
        : (nano?'Arduino Nano':'Arduino Uno Rev3')+' with '+ledPins.length+' LED'+(ledPins.length===1?'':'s')+
          ' and '+buttonPins.length+' button'+(buttonPins.length===1?'':'s'),
      assignments:{leds:ledPins,buttons:buttonPins},requestedBehavior:wantsButtonLed?'button-held-led':wantsBlink?'blink-led':null,assumptions,design,
      diagram:{version:1,components,connections,generatedDesign:design}};
  }
  const api={compose,ComposeError};
  root.CircuitCompose=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
