'use strict';
/* Source-backed, explicitly modeled four-band axial resistor illustration.
 * A generic resistor must never depict a fixed value. Only compositions with
 * the checked ±5% E12 resistor model receive color-coded nominal bands.
 * Color mapping: Panasonic and Vishay four-band color code reference tables.
 */
(function(root){
  const DIGITS=['#161d21','#67432f','#ba352c','#cc6b27','#d7b52e',
    '#367b48','#385e9a','#78518f','#747c83','#f0eee7'];
  const GOLD='#c6a046';
  const BAND_X=[38,50,62,75];
  function nominalOhms(label){
    if(typeof label!=='string')return null;
    // Require an explicit unit. In particular, never mistake R1 or LED 1
    // for an electrical resistance, or infer a value from an unmarked body.
    const m=/(?:^|[^\w.])(\d+(?:\.\d+)?)\s*(k|M)?\s*(?:Ω|ohms?\b)/.exec(label);
    if(!m)return null;
    const value=Number(m[1])*(m[2]==='k'?1000:m[2]==='M'?1000000:1);
    return Number.isFinite(value)&&value>0?value:null;
  }
  function encodeFourBands(ohms){
    if(!Number.isFinite(ohms)||ohms<=0)return null;
    // First two significant figures and one power-of-ten multiplier.
    // This illustration deliberately omits 5-band precision codes.
    for(let power=-2;power<=9;power++){
      const significant=ohms/(10**power);
      const two=Math.round(significant);
      if(two<10||two>99||Math.abs(significant-two)>1e-8)continue;
      const multiplier=power<0?(power===-1?'#c6a046':'#b6bcc2'):DIGITS[power];
      return [DIGITS[Math.floor(two/10)],DIGITS[two%10],multiplier,GOLD];
    }
    return null;
  }
  function forPart(part,diagram){
    if(part?.type!=='resistor')return null;
    const value=nominalOhms(part.label);
    if(value===null)return null;
    // New compositions attach the nominal component specification to the
    // resistor itself. Moving a part invalidates global circuit estimates,
    // not the actual nominal resistance represented by that same part.
    // Refuse to color when an edited label disagrees with its specification.
    if(part.resistanceOhms!==undefined||part.resistorTolerancePercent!==undefined){
      if(part.resistorTolerancePercent!==5||
         Math.abs(value-part.resistanceOhms)>1e-8)return null;
      return encodeFourBands(value);
    }
    // Older saved Compose documents only stored the global design snapshot.
    const modeled=diagram?.generatedDesign?.led;
    if(!modeled||modeled.resistorTolerancePercent!==5||
       Math.abs(value-modeled.seriesResistorOhms)>1e-8)return null;
    return encodeFourBands(value);
  }
  function artFor(part,diagram,definition){
    const bands=forPart(part,diagram);
    if(!bands)return definition.art;
    return definition.art.map(shape=>{
      const x=shape.tag==='rect'?Number(shape.attrs.x):NaN;
      const index=BAND_X.indexOf(x);
      if(index<0)return shape;
      return {...shape,attrs:{...shape.attrs,fill:bands[index],
        'data-resistor-band':String(index+1)}};
    });
  }
  const api={nominalOhms,encodeFourBands,forPart,artFor};
  root.CircuitResistorBands=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
