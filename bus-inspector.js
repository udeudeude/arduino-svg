'use strict';
/*
 * Probe a physical contact's internal metal bus and the externally wired net.
 * Every answer comes from the licensed component registry and the diagram's
 * connectivity graph. Neither rail coloration nor position implies voltage.
 */
(function(root){
  const Networks=typeof module!=='undefined'&&module.exports
    ?require('./networks.js'):root.CircuitNetworks;
  function inspect(document,registry,component,pin){
    if(typeof component!=='string'||typeof pin!=='string')
      throw Error('A component ID and a pin ID are required.');
    const part=document?.components?.find(p=>p.id===component);
    if(!part)throw Error('Unknown component '+component+'.');
    const definition=registry?.components?.[part.type];
    if(!definition||!definition.pins.some(p=>p.id===pin))
      throw Error('Unknown connector '+component+'/'+pin+'.');
    // A strip is *internal* copper within this one component. A separate
    // board strip reached by a jumper is an external net member, not itself
    // part of the selected strip.
    const internalPins=definition.nets?.find(bus=>bus.includes(pin))||[pin];
    const graph=Networks.build(document,registry);
    const netId=graph.membership[Networks.endpointKey(component,pin)]||null;
    const all=graph.nets.find(net=>net.id===netId)?.members||[];
    const externalPins=all.filter(ref=>ref.component!==component)
      .map(ref=>({...ref}));
    const otherLocalPins=all.filter(ref=>ref.component===component&&!internalPins.includes(ref.pin))
      .map(ref=>ref.pin);
    const connectedWires=document.connections.filter(w=>
      [w.from,w.to].some(p=>p.component===component&&internalPins.includes(p.pin))).length;
    return {component,pin,componentType:part.type,internalPins:[...internalPins],
      netId,externalPins,otherLocalPins,connectedWires};
  }
  const api={inspect};
  root.CircuitBusInspector=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
