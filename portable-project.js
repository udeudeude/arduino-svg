'use strict';
/* Portable, agent-readable project archives. A .project.json keeps the exact
 * editable graph plus the registry's physical connector and net contracts.
 * It is not a signed authenticity certificate, a cloud backup, or a build plan.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.CircuitProject=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  const FORMAT='circuit-atlas/project+json';
  const VERSION=1;
  const copy=value=>JSON.parse(JSON.stringify(value));
  const isRecord=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
  function typesOf(diagram){
    if(!isRecord(diagram)||diagram.version!==1||
       !Array.isArray(diagram.components)||!Array.isArray(diagram.connections))
      throw Error('Project requires a Circuit Atlas version 1 diagram');
    const types=[];
    for(const part of diagram.components){
      if(!isRecord(part)||typeof part.type!=='string'||!part.type)
        throw Error('Project includes a component without a registered type');
      types.push(part.type);
    }
    return [...new Set(types)].sort();
  }
  function contract(registry,type){
    const item=registry?.components?.[type];
    if(!item||!Array.isArray(item.pins)||!isRecord(item.size))
      throw Error('Unavailable component definition: '+type);
    return {
      size:copy(item.size),
      pins:copy(item.pins),
      conductiveNets:copy(item.nets||[]),
      powerPins:copy(item.powerPins||[]),
      render:item.render||null,
      artwork:copy(item.artwork||null)
    };
  }
  function contractsFor(diagram,registry){
    const contracts=Object.create(null);
    for(const type of typesOf(diagram))contracts[type]=contract(registry,type);
    return contracts;
  }
  function equal(a,b){
    if(a===b)return true;
    if(Array.isArray(a)||Array.isArray(b))
      return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&
        a.every((value,i)=>equal(value,b[i]));
    if(!isRecord(a)||!isRecord(b))return false;
    const ak=Object.keys(a),bk=Object.keys(b);
    return ak.length===bk.length&&ak.every(k=>
      Object.prototype.hasOwnProperty.call(b,k)&&equal(a[k],b[k]));
  }
  function validateEvidence(evidence){
    if(evidence===undefined)return;
    if(!isRecord(evidence)||!Array.isArray(evidence.sources)||evidence.sources.length>40||
       !['source-referenced','needs-recheck'].includes(evidence.reviewStatus))
      throw Error('Project source notes must specify a review status and at most 40 sources');
    for(const source of evidence.sources){
      if(!isRecord(source)||typeof source.url!=='string'||source.url.length>1024||
         typeof source.claim!=='string'||!source.claim||source.claim.length>600||
         !['source-stated','unverified'].includes(source.status))
        throw Error('Malformed project source note');
      let url;
      try{url=new URL(source.url);}catch{throw Error('Source note is not a URL');}
      if(!['http:','https:'].includes(url.protocol)||url.username||url.password)
        throw Error('Project source URLs must be ordinary public web addresses');
    }
  }
  function pack(diagram,registry,options={}){
    if(!registry||!Number.isInteger(registry.schemaVersion))
      throw Error('Component registry not available');
    const doc=copy(diagram);
    if(Object.prototype.hasOwnProperty.call(options,'evidence')){
      if(doc.projectEvidence!==undefined)
        throw Error('The diagram already has source notes; edit those rather than silently replacing them');
      doc.projectEvidence=copy(options.evidence);
    }
    validateEvidence(doc.projectEvidence);
    const contracts=contractsFor(doc,registry);
    return {
      format:FORMAT,
      projectVersion:VERSION,
      registrySchemaVersion:registry.schemaVersion,
      title:typeof options.title==='string'&&options.title.trim()?
        options.title.trim().slice(0,120):'Circuit Atlas editable project',
      diagram:doc,
      componentContracts:contracts,
      notice:'Registry contracts protect known pin geometry and electrical nets from silent reinterpretation; artwork graphics, author-provided sources and electrical safety are not independently certified.'
    };
  }
  function isProject(value){return isRecord(value)&&value.format===FORMAT;}
  function unpack(archive,registry){
    if(!isProject(archive)||archive.projectVersion!==VERSION||
       archive.registrySchemaVersion!==registry?.schemaVersion)
      throw Error('Unsupported Circuit Atlas project archive or registry version');
    const diagram=archive.diagram;
    validateEvidence(diagram?.projectEvidence);
    const current=contractsFor(diagram,registry);
    if(!isRecord(archive.componentContracts)||!equal(current,archive.componentContracts))
      throw Error('Project component pin, physical geometry, electrical net, or artwork-source contract differs from this registry. Nothing was imported.');
    return copy(diagram);
  }
  function inspect(archive,registry){
    const diagram=unpack(archive,registry);
    return {
      title:archive.title,
      componentCount:diagram.components.length,
      connectionCount:diagram.connections.length,
      componentTypes:typesOf(diagram),
      recordedSources:diagram.projectEvidence?.sources?.length||0,
      reviewStatus:diagram.projectEvidence?.reviewStatus||'not provided',
      notice:archive.notice
    };
  }
  return Object.freeze({FORMAT,VERSION,isProject,pack,unpack,inspect,validateEvidence});
});
