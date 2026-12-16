'use strict';
/* Transactional, evidence-aware agent edits for the Circuit Atlas graph.
 * This module changes only the declared electrical model. Coordinates are
 * SVG user units, never measured lead positions or verified jumper routes.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.CircuitAgentRevision=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  const copy=value=>JSON.parse(JSON.stringify(value));
  const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
  const own=(o,key)=>Object.prototype.hasOwnProperty.call(o,key);
  const finite=value=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=1000000;
  const pinKey=e=>e.component+'\u0000'+e.pin;
  const edgeKey=(a,b)=>[pinKey(a),pinKey(b)].sort().join('\u0001');
  function fields(value,allowed,name){
    if(!record(value)||Object.keys(value).some(k=>!allowed.includes(k)))
      throw Error(name+' has unexpected or missing fields');
  }
  function componentMap(doc,registry){
    if(!record(doc)||doc.version!==1||!Array.isArray(doc.components)||!Array.isArray(doc.connections))
      throw Error('Circuit Atlas version 1 diagram required');
    if(!record(registry)||!record(registry.components))throw Error('Component registry required');
    const parts=new Map();
    for(const c of doc.components){
      if(!record(c)||typeof c.id!=='string'||!c.id||parts.has(c.id))throw Error('Duplicate or invalid component ID');
      if(typeof c.type!=='string'||!registry.components[c.type])throw Error('Unregistered component type: '+c.type);
      if(!finite(c.x)||!finite(c.y))throw Error('Component coordinates must be finite SVG units');
      if(c.rotation!==undefined&&![0,90,180,270].includes(c.rotation))throw Error('Invalid rotation');
      if(c.label!==undefined&&typeof c.label!=='string')throw Error('Invalid component label');
      if(c.resistanceOhms!==undefined||c.resistorTolerancePercent!==undefined){
        if(c.type!=='resistor'||!Number.isFinite(c.resistanceOhms)||c.resistanceOhms<=0||c.resistanceOhms>1e12||
           !Number.isFinite(c.resistorTolerancePercent)||c.resistorTolerancePercent<=0||c.resistorTolerancePercent>20)
          throw Error('Invalid resistor specification');
      }
      parts.set(c.id,c);
    }
    const edges=new Set();
    for(const wire of doc.connections){
      if(!record(wire))throw Error('Malformed wire');
      checkEndpoint(wire.from,parts,registry);
      checkEndpoint(wire.to,parts,registry);
      const key=edgeKey(wire.from,wire.to);
      if(pinKey(wire.from)===pinKey(wire.to)||edges.has(key))throw Error('Duplicate or self-connected wire');
      if(wire.color!==undefined&&!/^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?$/.test(wire.color))throw Error('Invalid wire color');
      if(wire.waypoints!==undefined&&(!Array.isArray(wire.waypoints)||wire.waypoints.length>12||
         wire.waypoints.some(p=>!record(p)||!finite(p.x)||!finite(p.y))))
        throw Error('Invalid wire route points');
      edges.add(key);
    }
    return parts;
  }
  function checkEndpoint(endpoint,parts,registry){
    if(!record(endpoint)||Object.keys(endpoint).sort().join(',')!=='component,pin'||
       typeof endpoint.component!=='string'||typeof endpoint.pin!=='string')
      throw Error('An endpoint must specify an exact component ID and pin ID');
    const part=parts.get(endpoint.component);
    if(!part)throw Error('Unknown endpoint component: '+endpoint.component);
    if(!registry.components[part.type].pins.some(p=>p.id===endpoint.pin))
      throw Error('Unknown registered pin '+endpoint.component+'.'+endpoint.pin);
  }
  function checkBasis(op){
    if(!['user-instructed','source-stated','unverified'].includes(op.basis))
      throw Error('Connection needs explicit basis: user-instructed, source-stated or unverified');
    if(op.basis==='source-stated'){
      if(typeof op.source!=='string'||typeof op.claim!=='string'||!op.claim.trim()||op.claim.length>400)
        throw Error('Source-stated connection requires URL and bounded claim');
      let url;
      try{url=new URL(op.source);}catch{throw Error('Connection source must be an HTTP(S) URL');}
      if(!['https:','http:'].includes(url.protocol)||url.username||url.password||op.source.length>1024)
        throw Error('Connection source must be an ordinary public HTTP(S) URL');
    }else if(op.source!==undefined||op.claim!==undefined)
      throw Error('Source claims are allowed only with source-stated basis');
  }
  function actionsOf(plan){
    const actions=Array.isArray(plan)?plan:record(plan)?plan.operations:null;
    if(!Array.isArray(actions)||!actions.length||actions.length>60)
      throw Error('Revision requires 1 to 60 explicit operations');
    return actions;
  }
  function apply(input,plan,registry){
    const result=copy(input);
    let parts=componentMap(result,registry);
    const actions=actionsOf(plan);
    const log=[];
    for(const [i,op] of actions.entries()){
      const where='Operation '+(i+1);
      if(!record(op)||typeof op.op!=='string')throw Error(where+' has no action');
      try{
        let change={op:op.op};
        if(op.op==='add'){
          fields(op,['op','component'],'add');
          const c=op.component;
          fields(c,['id','type','x','y','label','rotation','resistanceOhms','resistorTolerancePercent'],'new component');
          if(typeof c.id!=='string'||!c.id||parts.has(c.id))throw Error('New ID is empty or already used');
          if(!registry.components[c.type])throw Error('Unknown new component type');
          if(!finite(c.x)||!finite(c.y))throw Error('New part requires finite vector coordinates');
          if(c.rotation!==undefined&&![0,90,180,270].includes(c.rotation))throw Error('Rotation must be 0, 90, 180 or 270');
          if(c.label!==undefined&&(typeof c.label!=='string'||c.label.length>160))throw Error('Invalid label');
          if(c.resistanceOhms!==undefined||c.resistorTolerancePercent!==undefined){
            if(c.type!=='resistor'||!Number.isFinite(c.resistanceOhms)||c.resistanceOhms<=0||c.resistanceOhms>1e12||
               !Number.isFinite(c.resistorTolerancePercent)||c.resistorTolerancePercent<=0||c.resistorTolerancePercent>20)
              throw Error('Resistor requires valid resistance and tolerance together');
          }
          result.components.push(copy(c));
          parts.set(c.id,result.components[result.components.length-1]);
          change={op:op.op,id:c.id,type:c.type};
        }else if(op.op==='move'||op.op==='rotate'||op.op==='label'||op.op==='resistance'){
          const allowed={
            move:['op','id','x','y'],
            rotate:['op','id','rotation'],
            label:['op','id','label'],
            resistance:['op','id','ohms','tolerancePercent']
          }[op.op];
          fields(op,allowed,op.op);
          const part=parts.get(op.id);
          if(!part)throw Error('Unknown component to edit: '+op.id);
          if(op.op==='move'){
            if(!finite(op.x)||!finite(op.y))throw Error('Move coordinates must be finite vector units');
            part.x=op.x;part.y=op.y;
          }else if(op.op==='rotate'){
            if(![0,90,180,270].includes(op.rotation))throw Error('Rotation must be 0, 90, 180 or 270');
            part.rotation=op.rotation;
          }else if(op.op==='label'){
            if(typeof op.label!=='string'||op.label.length>160)throw Error('Label must be at most 160 characters');
            part.label=op.label;
          }else{
            if(part.type!=='resistor'||!Number.isFinite(op.ohms)||op.ohms<=0||op.ohms>1e12||
               !Number.isFinite(op.tolerancePercent)||op.tolerancePercent<=0||op.tolerancePercent>20)
              throw Error('Resistance must name a resistor and valid ohms and tolerance');
            part.resistanceOhms=op.ohms;part.resistorTolerancePercent=op.tolerancePercent;
          }
          change={op:op.op,id:op.id};
        }else if(op.op==='connect'){
          fields(op,['op','from','to','color','waypoints','basis','source','claim'],'connect');
          checkBasis(op);
          checkEndpoint(op.from,parts,registry);checkEndpoint(op.to,parts,registry);
          if(pinKey(op.from)===pinKey(op.to))throw Error('Cannot wire a contact to itself');
          const key=edgeKey(op.from,op.to);
          if(result.connections.some(w=>edgeKey(w.from,w.to)===key))throw Error('Duplicate electrical connection');
          const wire={from:copy(op.from),to:copy(op.to)};
          if(op.color!==undefined)wire.color=op.color;
          if(op.waypoints!==undefined)wire.waypoints=copy(op.waypoints);
          result.connections.push(wire);
          change={op:op.op,from:copy(op.from),to:copy(op.to),basis:op.basis};
          if(op.basis==='source-stated'){change.source=op.source;change.claim=op.claim;}
          if(op.basis==='unverified')change.warning='Not a verified physical connection or safe wiring instruction';
        }else if(op.op==='disconnect'){
          fields(op,['op','from','to'],'disconnect');
          checkEndpoint(op.from,parts,registry);checkEndpoint(op.to,parts,registry);
          const key=edgeKey(op.from,op.to),idx=result.connections.findIndex(w=>edgeKey(w.from,w.to)===key);
          if(idx<0)throw Error('No such electrical connection to disconnect');
          result.connections.splice(idx,1);
          change={op:op.op,from:copy(op.from),to:copy(op.to)};
        }else if(op.op==='remove'){
          fields(op,['op','id','disconnect'],'remove');
          const part=parts.get(op.id);
          if(!part)throw Error('Unknown component to remove');
          const attached=result.connections.filter(w=>w.from.component===op.id||w.to.component===op.id);
          if(attached.length&&op.disconnect!=='explicit')
            throw Error('Removal would destroy '+attached.length+' connections; require disconnect:"explicit"');
          if(!attached.length&&op.disconnect!==undefined&&op.disconnect!=='explicit')
            throw Error('Unknown disconnect confirmation');
          result.connections=result.connections.filter(w=>w.from.component!==op.id&&w.to.component!==op.id);
          result.components=result.components.filter(c=>c.id!==op.id);
          parts.delete(op.id);
          change={op:op.op,id:op.id,removedConnections:attached.length};
        }else throw Error('Unsupported revision action '+op.op);
        componentMap(result,registry);
        log.push(change);
      }catch(error){throw Error(where+' ('+op.op+'): '+error.message);}
    }
    // A resistor can have correct numeric data but an old, contradictory
    // visible label. Refuse that misleading output rather than claiming it
    // is a coherent physical/schematic project. Require an explicit relabel.
    for(const original of input.components){
      if(original.type!=='resistor'||!Number.isFinite(original.resistanceOhms))continue;
      const current=parts.get(original.id);
      if(!current||current.resistanceOhms===original.resistanceOhms)continue;
      const text=String(current.label||'');
      const value=text.match(/(?:^|[^0-9])(\\d+(?:\\.\\d+)?)\\s*([kKmM]?)\\s*(?:Ω|ohms?)(?=$|[^a-z])/i);
      if(value){
        const shown=Number(value[1])*(value[2].toLowerCase()==='k'?1000:value[2]==='M'?1000000:1);
        if(Math.abs(shown-current.resistanceOhms)>Math.max(0.000001,current.resistanceOhms*0.000001))
          throw Error('Stale resistor label on '+original.id+': displayed '+text+
            ' contradicts '+current.resistanceOhms+' ohms; revise its label explicitly');
      }
    }
    if(JSON.stringify({...input,projectEvidence:undefined,agentRevisions:undefined})===
       JSON.stringify({...result,projectEvidence:undefined,agentRevisions:undefined}))
      throw Error('Revision has no effective change');
    if(result.projectEvidence)result.projectEvidence.reviewStatus='needs-recheck';
    return {diagram:result,changes:log};
  }
  return Object.freeze({apply,actionsOf,componentMap,checkBasis});
});
