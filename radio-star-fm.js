'use strict';
/* HackerBox 0066 FM receiver: evidence-limited FUNCTIONAL model, not a PCB or netlist. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.RadioStarFM=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  const sources=Object.freeze({
    kit:'https://hackerboxes.com/products/hackerbox-0066-radio-star',
    officialGuide:'https://www.instructables.com/HackerBox-0066-Radio-Star/',
    comparison:'https://www.icstation.com/product_document/Download/GY20926-1_User_Manual.pdf'
  });
  const claims=Object.freeze([
    {id:'receiver',text:'TEA5767 integrated FM broadcast receiver',certainty:'confirmed',source:'kit'},
    {id:'controller',text:'8051-family controller provides digital tuning',certainty:'confirmed',source:'kit'},
    {id:'speaker',text:'Included loudspeaker rated 4 ohms, 3 watts',certainty:'confirmed',source:'kit'},
    {id:'audio',text:'An audio output stage must drive the loudspeaker; its device and exact connections are not established from the kit listing',certainty:'functional-inference',source:'kit'},
    {id:'power',text:'Required supply voltage, polarity and input connector for the exact supplied board are unverified',certainty:'unverified',source:'officialGuide'},
    {id:'pads',text:'PCB outlines, component placement, terminal labels, antenna feed, sockets and wire routes are unverified',certainty:'unverified',source:'officialGuide'}
  ]);
  const checks=Object.freeze([
    {id:'board',label:'Match the actual receiver board and printed legends to the supplied kit.'},
    {id:'supply',label:'Identify documented input voltage, polarity and connector before applying power.'},
    {id:'orientation',label:'Match polarized parts and chip orientation to the actual board markings.'},
    {id:'speaker',label:'Locate and verify speaker output terminals and suitability for a 4-ohm load.'},
    {id:'continuity',label:'Inspect solder joints and measure for unintended shorts with power disconnected.'}
  ]);
  const project=()=>({version:1,components:[{
    id:'hackerbox-0066-fm',type:'hackerbox-0066-fm-functional',x:48,y:45,
    label:'HackerBox 0066 FM · functional reference, no verified pads'
  }],connections:[]});
  const cleanRecord=record=>{
    const allowed=new Set(checks.map(c=>c.id));
    const result={};
    if(record==null)return result;
    if(typeof record!=='object'||Array.isArray(record))throw Error('Checklist must be an object');
    for(const [key,value] of Object.entries(record)){
      if(!allowed.has(key)||typeof value!=='boolean')throw Error('Unknown or malformed checklist answer');
      if(value)result[key]=true;
    }
    return result;
  };
  const audit=record=>({
    format:'circuit-atlas/hackerbox-0066-fm-audit',version:1,
    scope:'Functional study and human verification checklist; NOT an electrical schematic, PCB assembly map, or build certification.',
    sources,claims,checklist:checks,
    userAttestations:cleanRecord(record),
    limitations:['No verified pin/pad positions or PCB mechanical scale','No validated supply voltage or polarity','No verified amplifier identity or netlist','No verified solder placement or complete physical assembly'],
    editorProject:project()
  });
  const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const rect=(x,y,w,h,title,subtitle,fill='#e7f2ef')=>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${fill}" stroke="#719b9c" stroke-width="2"/>`+
    `<text x="${x+16}" y="${y+31}" class="nodeTitle">${escape(title)}</text>`+
    `<text x="${x+16}" y="${y+54}" class="nodeSub">${escape(subtitle)}</text>`;
  function svg(compact=false){
    const W=compact?340:1000,H=compact?595:455;
    const out=[`<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Functional FM radio overview, not an electrical schematic" viewBox="0 0 ${W} ${H}">`,
      `<style>.nodeTitle{font:700 17px system-ui,Arial,sans-serif;fill:#173c47}.nodeSub{font:13px system-ui,Arial,sans-serif;fill:#486470}.heading{font:700 17px system-ui,Arial,sans-serif;fill:#173c47}.note{font:13px system-ui,Arial,sans-serif;fill:#4a6872}</style>`,
      `<rect width="${W}" height="${H}" rx="16" fill="#f7faf9"/>`];
    if(compact){
      out.push('<text x="17" y="30" class="heading">RADIO SIGNAL FLOW</text>');
      out.push('<text x="17" y="51" class="note">Functional dependencies only</text>');
      out.push(rect(16,70,308,72,'Broadcast signal','Antenna / input not verified'));
      out.push(rect(16,178,308,72,'TEA5767','Confirmed receiver integrated circuit'));
      out.push(rect(16,286,308,72,'Audio output stage','Amplifier details not verified','#fff1d8'));
      out.push(rect(16,394,308,72,'4 Ω / 3 W loudspeaker','Confirmed speaker rating'));
      out.push('<path d="M170 142V178 M170 250V286 M170 358V394" stroke="#197c83" stroke-width="3" fill="none"/>');
      out.push('<rect x="16" y="487" width="308" height="65" rx="10" fill="#e5ebf5" stroke="#96a9c0"/>');
      out.push('<text x="31" y="512" class="nodeTitle">8051 controller</text>');
      out.push('<text x="31" y="534" class="nodeSub">Digital tuner control (confirmed)</text>');
      out.push('<path d="M324 516H332V214H324" stroke="#647fa8" stroke-dasharray="6 5" stroke-width="2" fill="none"/>');
      out.push('<text x="17" y="578" class="note">Not a pin map, PCB or power circuit.</text>');
    }else{
      out.push('<text x="28" y="35" class="heading">HACKERBOX 0066  /  FM RADIO SIGNAL FLOW</text>');
      out.push('<text x="28" y="58" class="note">System-level functions, not solder or jumper connections</text>');
      out.push(rect(27,109,213,100,'FM broadcast','Input/antenna unknown'));
      out.push(rect(278,109,213,100,'TEA5767','Receiver, confirmed'));
      out.push(rect(530,109,213,100,'Audio stage','Device unverified','#fff1d8'));
      out.push(rect(780,109,195,100,'4 Ω / 3 W','Speaker, confirmed'));
      out.push('<path d="M240 159H278 M491 159H530 M743 159H780" stroke="#197c83" stroke-width="3.5" fill="none"/>');
      out.push('<path d="M269 152l9 7-9 7 M521 152l9 7-9 7 M771 152l9 7-9 7" stroke="#197c83" stroke-width="2.5" fill="none"/>');
      out.push(rect(315,267,337,90,'8051-family microcontroller','Digital tuning, confirmed','#e5ebf5'));
      out.push('<path d="M485 267V210" stroke="#647fa8" stroke-dasharray="7 6" stroke-width="3" fill="none"/>');
      out.push('<text x="500" y="242" class="note">control</text>');
      out.push('<text x="28" y="411" class="note">Dashed control path is conceptual. The kit-specific electrical netlist and printed-circuit-board layout remain unverified.</text>');
    }
    out.push('</svg>');return out.join('');
  }
  return Object.freeze({sources,claims,checks,project,audit,cleanRecord,svg});
});
