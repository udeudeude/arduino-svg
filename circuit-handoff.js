'use strict';
/* Agent/browser portable diagram handoff. URL fragments never reach the host. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.CircuitHandoff=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  const MAX_FRAGMENT=16000;
  const PREFIX='#ca=';
  function encode(diagram){
    if(!diagram||diagram.version!==1||!Array.isArray(diagram.components)||!Array.isArray(diagram.connections))
      throw Error('Only Circuit Atlas diagram version 1 can be shared');
    const json=JSON.stringify(diagram);
    const bytes=new TextEncoder().encode(json);
    if(bytes.length>12000)throw Error('Diagram is too large for a reliable link. Export SVG or JSON instead.');
    const base64=btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
    if(base64.length>MAX_FRAGMENT)throw Error('Diagram is too large for a link. Export SVG or JSON instead.');
    return PREFIX+base64;
  }
  function decode(fragment){
    if(typeof fragment!=='string'||!fragment.startsWith(PREFIX))return null;
    const raw=fragment.slice(PREFIX.length);
    if(!raw||raw.length>MAX_FRAGMENT||!/^[A-Za-z0-9_-]+$/.test(raw))
      throw Error('Malformed or oversized Circuit Atlas link');
    let bytes;
    try{
      const base64=raw.replace(/-/g,'+').replace(/_/g,'/');
      const binary=atob(base64+'='.repeat((4-base64.length%4)%4));
      bytes=Uint8Array.from(binary,ch=>ch.charCodeAt(0));
    }catch{throw Error('Invalid Circuit Atlas link encoding');}
    if(bytes.length>12000)throw Error('Circuit Atlas link exceeds the size limit');
    let candidate;
    try{candidate=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
    catch{throw Error('Circuit Atlas link does not contain valid UTF-8 diagram JSON');}
    if(!candidate||candidate.version!==1||!Array.isArray(candidate.components)||!Array.isArray(candidate.connections))
      throw Error('Circuit Atlas link contains an unsupported diagram');
    return candidate;
  }
  function url(diagram,base){
    const address=new URL(base||'https://udeudeude.github.io/arduino-svg/');
    if(!['https:','http:'].includes(address.protocol))throw Error('A web URL is required');
    address.hash=encode(diagram).slice(1);
    return address.toString();
  }
  return Object.freeze({encode,decode,url});
});
