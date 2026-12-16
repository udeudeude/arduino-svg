'use strict';
/* Source-bounded, portable HackerBox 0066 project dossier.
 * This is deliberately NOT a combined electrical netlist: the FM receiver
 * has no verified pads; the 915 MHz antenna is a radio-frequency construction
 * study, not an editor wire. No board connections are fabricated.
 */
(function(root,factory){
  const FM=typeof module==='object'&&module.exports?require('./radio-star-fm.js'):root.RadioStarFM;
  const Antenna=typeof module==='object'&&module.exports?require('./antenna-design.js'):root.CircuitAntenna;
  const Handoff=typeof module==='object'&&module.exports?require('./circuit-handoff.js'):root.CircuitHandoff;
  const api=factory(FM,Antenna,Handoff);
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.HackerBox0066=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(FM,Antenna,Handoff){
  const SOURCES=Object.freeze({
    kit:'https://hackerboxes.com/products/hackerbox-0066-radio-star',
    officialGuide:'https://www.instructables.com/HackerBox-0066-Radio-Star/',
    heltecPinout:'https://s.heltec.cn/download/Manual%20Old/WiFi%20Lora32Manual.pdf',
    heltecDimensions:'https://www.rigpix.com/rfboards/heltec_v2_manual.pdf'
  });
  const heltec=()=>({version:1,components:[{
    id:'heltec-v2',type:'heltec-lora32-v2',x:60,y:55,
    label:'HackerBox 0066 · Heltec LoRa 32 V2 (revision to verify)'
  }],connections:[]});
  function verifiedModels(registry){
    if(!registry||!registry.components)throw Error('Registry is required for dossier validation');
    const board=registry.components['heltec-lora32-v2'];
    const receiver=registry.components['hackerbox-0066-fm-functional'];
    if(!board||board.pins?.length!==36||board.physical?.holePitchMm!==2.54)
      throw Error('Registered 36-contact Heltec V2 reference is unavailable');
    if(!receiver||!Array.isArray(receiver.pins)||receiver.pins.length!==0)
      throw Error('FM reference has changed: its electrical pads remain unverified');
    const projects={fm:FM.project(),heltec:heltec()};
    for(const part of [projects.fm.components[0],projects.heltec.components[0]]){
      if(!registry.components[part.type])throw Error('Project references an unregistered part');
    }
    if(projects.fm.connections.length||projects.heltec.connections.length)
      throw Error('Kit views must never invent cross-device wires');
    return projects;
  }
  function normalize(options){
    const o=options||{};
    return Antenna.design({
      frequencyMHz:o.frequencyMHz??915,
      radials:o.radials??4,
      droopDeg:o.droopDeg??45,
      allowanceMm:o.allowanceMm??5
    });
  }
  function links(options,base,registry){
    const params=normalize(options),projects=verifiedModels(registry);
    const location=new URL(base||'https://udeudeude.github.io/arduino-svg/hackerbox-0066.html');
    if(!['http:','https:'].includes(location.protocol))throw Error('Only web links are supported');
    const editor=new URL('index.html',location);
    const antenna=new URL('antenna.html',location);
    const dossier=new URL('hackerbox-0066.html',location);
    const names=[['f',params.frequencyMHz],['r',params.radials],
      ['a',params.droopDeg],['extra',params.allowanceMm]];
    for(const [key,val] of names){
      antenna.searchParams.set(key,String(val));
      dossier.searchParams.set(key,String(val));
    }
    return {
      dossier:dossier.href,
      fmEditor:Handoff.url(projects.fm,editor.href),
      heltecEditor:Handoff.url(projects.heltec,editor.href),
      antennaWorkbench:antenna.href
    };
  }
  function bundle(options,registry,base){
    const p=normalize(options),projects=verifiedModels(registry);
    return {
      format:'circuit-atlas/hackerbox-0066-dossier',version:1,
      warning:'Separate source-backed references, NOT one verified electrical or physical assembly. No cross-project wiring is asserted.',
      provenance:SOURCES,
      scope:{
        fm:'Functional block diagram only; receiver PCB dimensions, amplifier, power and pads unverified.',
        heltec:'Manufacturer V2-family connector/pinout reference; physical header edge offsets are assumptions; exact supplied board revision is not confirmed.',
        antenna:'Calculated free-space starting geometry; confirm supplied SMA connector, continuity and resonant tuning.'
      },
      projects,
      antenna:Antenna.manifest(p),
      links:links(p,base,registry),
      acceptance:{
        electricalConnectionsAsserted:0,
        fmRegisteredPads:0,
        heltecRegisteredContacts:36,
        nativeIPhoneSafariVerified:false,
        kitPhysicalAssemblyVerified:false
      }
    };
  }
  return Object.freeze({SOURCES,heltec,verifiedModels,normalize,links,bundle});
});
