'use strict';
/*
 * SFT-RD66 is a conditional COMPARISON board, not an established identification
 * of the receiver supplied with HackerBox 0066. All assembly information below
 * is attributed to the independent ICStation SFT-RD66 manual, never the kit.
 * This module registers no physical pads, fabricated wires, or electrical nets.
 */
(function(root, factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.FMAssembly=api;
})(typeof globalThis!=='undefined'?globalThis:this, function(){
  const sources=Object.freeze({
    kit:'https://hackerboxes.com/products/hackerbox-0066-radio-star',
    candidate:'https://www.icstation.com/product_document/Download/GY20926-1_User_Manual.pdf',
    officialGuide:'https://www.instructables.com/HackerBox-0066-Radio-Star/'
  });
  const signs=Object.freeze([
    {id:'board',text:'The actual circuit board is marked SFT-RD66 (not merely TEA5767).'},
    {id:'chips',text:'Its printed component footprints identify U1, U2 LM386, and U3 TEA5767.'},
    {id:'controls',text:'Its silkscreen identifies SMG, K1, K2, KG and the 50K volume control.'},
    {id:'ports',text:'It identifies J4, DC005 and two audio connectors P2/P3.'}
  ]);
  const steps=Object.freeze([
    {id:'tea',range:'1–4',title:'Solder the TEA5767 module at U3',
      action:'Match the module crystal to the rectangular U3 silkscreen reference. Tack one pad, verify alignment, then solder the remaining pads.',
      verify:'Confirm the orientation and every joint under magnification. The manual does not supply a machine-readable pad-to-net map.'},
    {id:'resistors',range:'5–6',title:'Fit the first resistors',
      action:'Place five 10-kilohm metal-film resistors at R1–R5 and one 4.7-ohm resistor at R6.',
      verify:'Check each printed value and label. Do not confuse R1 with the LED position D1.'},
    {id:'crystal-sockets',range:'7–9',title:'Crystal and integrated-circuit sockets',
      action:'Place the 12-megahertz crystal at Y1. Fit the eight-pin amplifier socket at U2 and the 40-pin controller socket at U1, matching their notches to silkscreen.',
      verify:'The vendor parts list calls the controller STC89C52RC, but one board photograph marks U1 AT89S52. Confirm your actual part, socket and PCB before proceeding.'},
    {id:'jacks-ceramic',range:'10–11',title:'Audio jacks and first ceramic capacitors',
      action:'Install the two 3.5-millimeter audio sockets at P2/P3 and the 30-picofarad capacitors at C3/C4.',
      verify:'Verify mechanical fit and component labels; no inferred external wiring.'},
    {id:'horizontal-c5',range:'12',title:'Place C5 horizontally',
      action:'Bend the leads of the 10-microfarad electrolytic capacitor about 2 millimeters and place it horizontally at C5, as required by this candidate board.',
      verify:'Long lead is positive; inspect the PCB plus marking. Upright installation may obstruct later parts.'},
    {id:'small-caps',range:'13–14',title:'Install the remaining nonpolar capacitors',
      action:'Fit three 0.1-microfarad capacitors at C2/C8/C11 and two 0.22-microfarad capacitors at C6/C10.',
      verify:'Confirm 104 and 224 component markings respectively.'},
    {id:'resistor-array',range:'15',title:'Orient resistor network R7',
      action:'Install the 470-ohm resistor network at R7 in the orientation shown for the board.',
      verify:'This package is directional; match its identifying mark to the exact board drawing before soldering.'},
    {id:'led',range:'16',title:'Resolve the LED marking discrepancy',
      action:'The vendor component list and board image place the LED at D1, but installation step 16 calls it R1. Identify the actual D1/+ pads on your PCB before installing anything.',
      verify:'STOP if the labels do not resolve. Long LED lead is positive, and the + marking, not an assumed coordinate, determines orientation.',
      stop:true},
    {id:'display',range:'17',title:'Fit the four-digit display',
      action:'Place the red, four-digit display at SMG, matching its decimal-point orientation.',
      verify:'Check its actual pins and silkscreen before soldering.'},
    {id:'power-hardware',range:'18–19',title:'Mount input jack and switch',
      action:'Install the DC005-2.1 power jack at DC005 and the self-locking switch at KG.',
      verify:'Do not apply power. The comparison manual states 4.5–5.5 volts direct current for SFT-RD66 only, not for an unidentified HackerBox receiver.'},
    {id:'electrolytics',range:'20–22',title:'Finish the electrolytic capacitors',
      action:'Install 100 microfarads at C9, 10 microfarads at C7, and 470 microfarads at C1.',
      verify:'Check every PCB plus mark and capacitor polarity individually.'},
    {id:'controls',range:'23–24',title:'Frequency buttons and volume control',
      action:'Install the two tall switches at K1/K2 and the B50K potentiometer at RP.',
      verify:'Verify clearances and board hole alignment rather than forcing leads.'},
    {id:'controller',range:'25',title:'Insert the controller only after soldering',
      action:'Insert the matching 40-pin 8051-family controller into its U1 socket.',
      verify:'The notch must match the socket and PCB. Confirm part identity: manual listing STC89C52RC versus a photographed AT89S52 legend.'},
    {id:'speaker',range:'26',title:'Connect the four-ohm, three-watt speaker',
      action:'The comparison board names its speaker terminal J4 and specifies a 4-ohm, 3-watt loudspeaker.',
      verify:'Verify your actual board has J4 and the correct speaker cable terminals. This reference does not authorize unknown solder pads.'},
    {id:'enclosure',range:'27–35',title:'Build the acrylic enclosure',
      action:'Remove protective film, mount the speaker with four M3 screws and nuts, install three M3 standoffs, secure the PCB, and assemble the remaining acrylic panels with M2 hardware in the vendor order.',
      verify:'This enclosure sequence is conditional on the kit having the same panels, mounting holes and hardware; do not drill or force mismatched parts.'},
    {id:'pre-power',range:'Safety review',title:'Verify before any power-on',
      action:'Inspect polarity and all solder joints. With power disconnected, check for unintended supply shorts and confirm the exact model, rated input and connector polarity from the physical board and its documentation.',
      verify:'This is a human review, not a measurement, electrical certification, verified netlist or firmware test.'}
  ]);
  function canonicalIds(items){
    if(!Array.isArray(items))throw Error('Selections must be an array.');
    if(items.some(x=>typeof x!=='string'))throw Error('Selection IDs must be strings.');
    return [...new Set(items)].sort();
  }
  function validate(ids,allowed){
    const keys=new Set(allowed.map(x=>x.id));
    const result=canonicalIds(ids);
    for(const id of result)if(!keys.has(id))throw Error('Unknown selection: '+id);
    return result;
  }
  function qualifies(selected){
    return validate(selected,signs).length===signs.length;
  }
  function exportRecord(selectedSigns,reviewedSteps){
    const matched=validate(selectedSigns,signs);
    const reviewed=validate(reviewedSteps,steps);
    if(matched.length!==signs.length&&reviewed.length)
      throw Error('Cannot record board-specific steps without all board identification markers.');
    return {
      format:'circuit-atlas/fm-board-comparison-review',version:1,
      subject:'SFT-RD66 candidate board only, not a confirmed HackerBox 0066 board',
      scope:'Self-reported comparison and reading record; NOT proof of assembly, voltage safety, netlist or kit identification.',
      sourceDocuments:sources,modelName:'SFT-RD66',
      matchedBoardSigns:matched,reviewedComparisonSteps:reviewed,
      requiresIndependentVerification:true,
      contradictions:['Vendor instructions call LED placement R1, whereas parts list and PCB refer to D1.',
        'Vendor controller parts list says STC89C52RC; photographed U1 silkscreen says AT89S52.']
    };
  }
  return Object.freeze({sources,signs,steps,qualifies,exportRecord});
});
