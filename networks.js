'use strict';
/*
 * Circuit Atlas electrical connectivity, independent of visual wire crossings.
 * The registry's conductive "nets" (for instance breadboard strips) are
 * electrically joined. Component internals such as LEDs and resistors are
 * deliberately NOT shorted together. This models topology, not simulation.
 */
(function(root) {
  const compare=(a,b)=>a<b?-1:a>b?1:0;
  const endpointKey=(component,pin)=>JSON.stringify([component,pin]);

  function build(document, registry) {
    const parent=new Map();
    const references=new Map();
    function find(k) {
      if(!parent.has(k))parent.set(k,k);
      if(parent.get(k)!==k)parent.set(k,find(parent.get(k)));
      return parent.get(k);
    }
    function union(a,b) {parent.set(find(a),find(b));}
    for(const part of document.components) {
      const def=registry.components[part.type];
      if(!def)throw Error('Unknown component type: '+part.type);
      for(const pin of def.pins) {
        const k=endpointKey(part.id,pin.id);
        references.set(k,{component:part.id,pin:pin.id});
        find(k);
      }
      for(const strip of def.nets||[])
        for(const pin of strip.slice(1))
          union(endpointKey(part.id,strip[0]),endpointKey(part.id,pin));
    }
    for(const wire of document.connections) {
      const a=endpointKey(wire.from.component,wire.from.pin);
      const b=endpointKey(wire.to.component,wire.to.pin);
      if(!references.has(a)||!references.has(b))
        throw Error('Wire references missing pin');
      union(a,b);
    }
    const groups=new Map();
    for(const [key,ref] of references) {
      const representative=find(key);
      if(!groups.has(representative))groups.set(representative,[]);
      groups.get(representative).push(ref);
    }
    const order=(a,b)=>compare(a.component,b.component)||compare(a.pin,b.pin);
    const nets=[...groups.values()].filter(group=>group.length>1)
      .map(group=>group.sort(order))
      .sort((a,b)=>order(a[0],b[0]))
      .map((members,i)=>({id:'N'+(i+1),members}));
    const membership={};
    for(const net of nets)
      for(const member of net.members)
        membership[endpointKey(member.component,member.pin)]=net.id;
    const isolatedPins=[...groups.values()].filter(group=>group.length===1).length;
    return {nets,isolatedPins,membership};
  }
  const api={build,endpointKey};
  root.CircuitNetworks=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
