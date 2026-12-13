'use strict';
/* Explicit, reversible conversion of the obsolete illustrative Uno to Arduino's
   licensed, source-registered populated Uno Rev3 artwork. No pin is inferred. */
(function(root) {
  const PIN_MAP=Object.freeze({
    D0:'connector61',D1:'connector62',D2:'connector63',D3:'connector64',
    D4:'connector65',D5:'connector66',D6:'connector67',D7:'connector68',
    D8:'connector51',D9:'connector52',D10:'connector53',D11:'connector54',
    D12:'connector55',D13:'connector56',A0:'connector0',A1:'connector1',
    A2:'connector2',A3:'connector3',A4:'connector4',A5:'connector5',
    '5V':'connector87',GND:'connector88'
  });
  class LegacyUpgradeError extends Error {
    constructor(message){super(message);this.name='LegacyUpgradeError';}
  }
  function rotatedSize(part,def){
    const turn=part.rotation||0;
    if(![0,90,180,270].includes(turn))throw new LegacyUpgradeError('Unsupported board rotation.');
    return turn%180?{w:def.size.h,h:def.size.w}:{...def.size};
  }
  function verify(registry){
    const legacy=registry?.components?.uno;
    const actual=registry?.components?.['uno-r3-populated'];
    // This migration is intentionally bound to the audited source revision.
    // Do not repurpose contact geometry when a different drawing is installed.
    if(!legacy||!actual||
        actual.artwork?.revision!=='dab66ecbd6ad52cd742da6c19c5b6330a7f2caae'||
        actual.artwork?.license!=='CC-BY-SA-4.0'||
        actual.artwork?.sourceUrl!==
          'https://github.com/arduino/docs-content/blob/dab66ecbd6ad52cd742da6c19c5b6330a7f2caae/content/hardware/uno/boards/uno-rev3/image.svg'||
        Math.abs(actual.size.w-1048.8817)>0.001||
        Math.abs(actual.size.h-746.76)>0.001)
      throw new LegacyUpgradeError('The pinned, licensed and source-aligned Uno Rev3 artwork is unavailable.');
    // Independent PCB mating-pad reference anchors (Atlas vector units).
    // A changed artwork or transformed contact frame must not silently
    // preserve plausible-looking wires at physically incorrect locations.
    const anchors={
      connector56:[494.1457,35.56], // D13
      connector64:[871.0817,35.56], // D3
      connector87:[622.1617,711.2],// Power header 5V
      connector88:[657.7217,711.2] // Power header ground
    };
    for(const [id,[x,y]] of Object.entries(anchors)){
      const pad=actual.pins.find(p=>p.id===id);
      if(!pad||Math.abs(pad.x-x)>0.001||Math.abs(pad.y-y)>0.001)
        throw new LegacyUpgradeError('Source pad geometry changed at '+id+'.');
    }
    if(legacy.pins.length!==Object.keys(PIN_MAP).length)
      throw new LegacyUpgradeError('Legacy pin registry has changed; conversion has been disabled.');
    for(const pin of legacy.pins){
      const id=PIN_MAP[pin.id];
      const destination=actual.pins.find(p=>p.id===id);
      if(!destination||!String(destination.signal).startsWith(pin.id)||
          (pin.role==='ground'&&destination.role!=='ground')||
          (pin.role==='power'&&destination.role!=='power')||
          (pin.role==='digital'&&destination.role!=='digital')||
          (pin.role==='analog'&&destination.role!=='analog'))
        throw new LegacyUpgradeError('Source-verified contact mapping unavailable for '+pin.id+'.');
      // Prefix-only matching would make A4 appear to be A40. The official
      // signal must be exactly the pin name or have a separator after it.
      const suffix=String(destination.signal).slice(pin.id.length);
      if(suffix && !/^[\/ ]/.test(suffix))
        throw new LegacyUpgradeError('Ambiguous contact mapping for '+pin.id+'.');
    }
    return PIN_MAP;
  }
  function migrate(input,registry,componentId){
    const map=verify(registry);
    if(!input||input.version!==1||!Array.isArray(input.components)||
       !Array.isArray(input.connections))
      throw new LegacyUpgradeError('A valid editable Circuit Atlas diagram is required.');
    const candidate=input.components.find(part=>part.type==='uno'&&
      (!componentId||part.id===componentId));
    if(!candidate)throw new LegacyUpgradeError('No obsolete illustrative Uno found to upgrade.');
    if(input.sourceImport)throw new LegacyUpgradeError(
      'Imported source provenance cannot safely be rewritten. Export a copy and recreate or remap the imported board explicitly.');
    if(input.connections.some(w=>w.waypoints?.length))
      throw new LegacyUpgradeError('Custom wire bends must be cleared before this geometry-changing upgrade.');
    const oldDef=registry.components.uno,newDef=registry.components['uno-r3-populated'];
    const oldSize=rotatedSize(candidate,oldDef),newSize=rotatedSize(candidate,newDef);
    const extraX=newSize.w-oldSize.w,extraY=newSize.h-oldSize.h;
    const upgraded=JSON.parse(JSON.stringify(input));
    const board=upgraded.components.find(p=>p.id===candidate.id);
    board.type='uno-r3-populated';
    if(!board.label||/^arduino uno$/i.test(board.label.trim()))board.label='Arduino Uno Rev3';
    let shifted=0;
    for(const part of upgraded.components){
      if(part.id===board.id)continue;
      const def=registry.components[part.type];
      if(!def)throw new LegacyUpgradeError('Unknown component '+part.type+'.');
      const box=rotatedSize(part,def);
      const overlaps=part.x<board.x+oldSize.w&&part.x+box.w>board.x&&
        part.y<board.y+oldSize.h&&part.y+box.h>board.y;
      if(overlaps)throw new LegacyUpgradeError(
        'A component overlaps the old Uno drawing. Move it away before upgrading to avoid guessing its placement.');
      const right=part.x>=board.x+oldSize.w;
      const below=part.y>=board.y+oldSize.h;
      if(right){part.x=Math.round((part.x+extraX)*10000)/10000;shifted++;}
      if(below){part.y=Math.round((part.y+extraY)*10000)/10000;if(!right)shifted++;}
    }
    let remapped=0;
    for(const wire of upgraded.connections){
      for(const end of [wire.from,wire.to]){
        if(end.component!==board.id)continue;
        if(!Object.prototype.hasOwnProperty.call(map,end.pin))
          throw new LegacyUpgradeError('Cannot map unknown legacy contact '+end.pin+'.');
        end.pin=map[end.pin];remapped++;
      }
    }
    delete upgraded.generatedDesign;
    (upgraded.migrations??=[]).push({
      kind:'illustrative-uno-to-official-uno-rev3',
      component:board.id,
      oldType:'uno',newType:board.type,
      originalPosition:{x:candidate.x,y:candidate.y,rotation:candidate.rotation||0},
      remappedContacts:remapped,
      electricalTopology:'preserved; verified explicit legacy-to-official connector mapping',
      artworkSource:newDef.artwork.sourceUrl,
      artworkLicense:newDef.artwork.license
    });
    return {diagram:upgraded,componentId:board.id,remappedContacts:remapped,shiftedComponents:shifted};
  }
  const api={migrate,verify,PIN_MAP,LegacyUpgradeError};
  root.CircuitLegacyUpgrade=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
