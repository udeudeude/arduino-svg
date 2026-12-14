'use strict';
/* Bounded LED/resistor planner. These are explicit design assumptions, not
 * measured supply voltage or unknown LED manufacturer specifications. */
(function(root) {
  const profiles={
    'uno-r3-populated':{name:'Arduino Uno Rev3',source:'https://store.arduino.cc/products/arduino-uno-rev3/'},
    uno:{name:'Arduino Uno Rev3',source:'https://store.arduino.cc/products/arduino-uno-rev3/'},
    'nano-populated':{name:'Arduino Nano (classic)',source:'https://store.arduino.cc/products/arduino-nano'}
  };
  // E12 nominal values. An actual resistor must still be identified and
  // checked for tolerance and power rating before physical assembly.
  const e12=[10,12,15,18,22,27,33,39,47,56,68,82];
  const round=value=>Math.round(value*100)/100;
  const upper=value=>Math.ceil(value*100-1e-10)/100;
  const lower=value=>Math.floor(value*100+1e-10)/100;
  function selectE12(minimumOhms) {
    if(!Number.isFinite(minimumOhms)||minimumOhms<=0)throw RangeError('Invalid minimum resistance.');
    for(let decade=0;decade<=6;decade++)for(const value of e12) {
      const candidate=value*10**decade;
      if(candidate+1e-8>=minimumOhms)return candidate;
    }
    throw RangeError('No supported E12 resistor within planning range.');
  }
  function plan(board,ledCount=0,maxLedMilliAmps=5,specifiedResistorOhms=null) {
    const profile=profiles[board];
    if(!profile)throw RangeError('Current planning supports only classic Uno Rev3 and Nano boards.');
    if(!Number.isInteger(ledCount)||ledCount<0||ledCount>8)
      throw RangeError('Current planning supports zero to eight red LEDs.');
    if(typeof maxLedMilliAmps!=='number'||!Number.isFinite(maxLedMilliAmps)||
       maxLedMilliAmps<1||maxLedMilliAmps>10)
      throw RangeError('Choose a red LED current ceiling from 1 through 10 mA.');
    // A deliberate modeling envelope, not guaranteed USB or pin levels.
    const rail={minimumVolts:4.75,nominalVolts:5,maximumVolts:5.25};
    const forward={minimumVolts:1.8,nominalVolts:2,maximumVolts:2.2};
    const base={model:'circuit-atlas/red-led-budget-v1',board:profile.name,
      operatingVoltageVolts:5,modelSupplyVolts:rail,
      recommendedBoardPinLimitMilliAmps:20,boardSpecificationUrl:profile.source,
      limitations:[
        'Supply span 4.75–5.25 V is a planning assumption, not a guaranteed supply specification.',
        'Red LED forward-voltage span 1.8–2.2 V is assumed, not measured or sourced from the chosen LED.',
        'Ideal voltage-source model gives an upper bound for sourcing current, not a guaranteed brightness or output voltage.',
        'A ±5% resistor tolerance is included in calculated bounds; actual resistor rating, LED rating, total port current, power-source capacity, wiring, firmware and assembly remain unverified.'
      ]};
    if(!ledCount)return {...base,led:null,buttonInputs:'INPUT_PULLUP with switch to GND'};
    // A commonplace ±5% resistor must still respect the requested modeled
    // ceiling at its LOW tolerance endpoint, not only at nominal resistance.
    const tolerance=0.05;
    const requiredOhms=(rail.maximumVolts-forward.minimumVolts)/((maxLedMilliAmps/1000)*(1-tolerance));
    // A user-requested nominal resistance may be used only when it respects
    // the same worst-case modeled current ceiling as the automatically
    // selected E12 part. This is not a claim about a measured physical resistor.
    if(specifiedResistorOhms!==null&&
       (!Number.isFinite(specifiedResistorOhms)||specifiedResistorOhms<10||specifiedResistorOhms>100000))
      throw RangeError('Specify a nominal resistance between 10 Ω and 100 kΩ.');
    const resistorOhms=specifiedResistorOhms===null?selectE12(requiredOhms):specifiedResistorOhms;
    const maxPerPinMilliAmps=upper(1000*(rail.maximumVolts-forward.minimumVolts)/(resistorOhms*(1-tolerance)));
    if(maxPerPinMilliAmps>maxLedMilliAmps)
      throw RangeError('Requested '+resistorOhms+' Ω exceeds the '+maxLedMilliAmps+
        ' mA design ceiling (modeled upper '+maxPerPinMilliAmps+
        ' mA). Use at least '+selectE12(requiredOhms)+' Ω, or revise the current ceiling with care.');
    const nominalPerPinMilliAmps=round(1000*(rail.nominalVolts-forward.nominalVolts)/resistorOhms);
    const minPerPinMilliAmps=lower(Math.max(0,1000*(rail.minimumVolts-forward.maximumVolts)/(resistorOhms*(1+tolerance))));
    const resistorPeakMilliwatts=upper(1000*(rail.maximumVolts-forward.minimumVolts)**2/(resistorOhms*(1-tolerance)));
    if(maxPerPinMilliAmps>20||maxPerPinMilliAmps*ledCount>100)
      throw RangeError('Calculated current exceeds conservative digital-output planning limits.');
    return {...base,buttonInputs:'INPUT_PULLUP with switch to GND',
      led:{count:ledCount,forwardVoltageVolts:forward,targetCeilingMilliAmps:maxLedMilliAmps,
        minRequiredOhms:round(requiredOhms),seriesResistorOhms:resistorOhms,
        resistorTolerancePercent:5,
        selectedSeries:specifiedResistorOhms===null?'E12':'user-specified',minimumResistorRatedWatts:0.125,
        estimatedPerPinMilliAmps:{minimum:minPerPinMilliAmps,
          nominal:nominalPerPinMilliAmps,maximum:maxPerPinMilliAmps},
        maximumAllOnMilliAmps:round(maxPerPinMilliAmps*ledCount),
        peakResistorMilliwatts:resistorPeakMilliwatts}};
  }
  const api={plan,selectE12};
  root.CircuitDesign=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
