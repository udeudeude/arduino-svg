'use strict';
/* Immutable, size-bounded public project handoff. The id is the SHA-256 of the
 * complete published archive bytes, not a mutable document id or a remote URL.
 * Only a same-origin deliveries/<digest>.project.json can be fetched. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.CircuitHostedDelivery=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  const MAX_BYTES=2_000_000;
  const ID=/^[a-f0-9]{64}$/;
  function assertId(value){
    if(typeof value!=='string'||!ID.test(value))
      throw Error('Delivery identifier must be a lowercase 64-character SHA-256 digest');
    return value;
  }
  function idFromURL(href){
    const url=new URL(href);
    const all=url.searchParams.getAll('delivery');
    if(!all.length)return null;
    if(all.length!==1)throw Error('A project URL must contain exactly one delivery identifier');
    return assertId(all[0]);
  }
  function filePath(id){return './deliveries/'+assertId(id)+'.project.json';}
  function url(id,base='https://udeudeude.github.io/arduino-svg/'){
    const target=new URL(base);
    if(!['https:','http:'].includes(target.protocol)||target.username||target.password)
      throw Error('A normal web editor address is required');
    target.hash='';
    target.searchParams.delete('delivery');
    target.searchParams.set('delivery',assertId(id));
    return target.toString();
  }
  async function decodeResponse(id,response,subtle){
    assertId(id);
    if(!response?.ok)throw Error('Published project unavailable (HTTP '+(response?.status||'unknown')+')');
    if(!subtle?.digest)throw Error('SHA-256 verification unavailable in this browser');
    const length=Number(response.headers?.get?.('content-length')||0);
    if(length>MAX_BYTES)throw Error('Published project exceeds 2 MB import limit');
    if(!response.body?.getReader)throw Error('Streaming project verification unavailable');
    const reader=response.body.getReader(),parts=[];let total=0;
    try{
      while(true){
        const {done,value}=await reader.read();
        if(done)break;
        if(!(value instanceof Uint8Array))throw Error('Invalid project response body');
        total+=value.byteLength;
        if(total>MAX_BYTES)throw Error('Published project exceeds 2 MB import limit');
        parts.push(value);
      }
    }catch(error){await reader.cancel().catch(()=>{});throw error;}
    const bytes=new Uint8Array(total);let offset=0;
    for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
    const digest=new Uint8Array(await subtle.digest('SHA-256',bytes));
    const observed=Array.from(digest,v=>v.toString(16).padStart(2,'0')).join('');
    if(observed!==id)throw Error('Published project integrity check failed: content differs from its SHA-256 identifier');
    let parsed;
    try{parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
    catch{throw Error('Published project is not valid UTF-8 JSON');}
    return parsed;
  }
  async function fetchArchive(id,options={}){
    const pathname=filePath(id);
    // No user-supplied host, arbitrary URL, redirects, cookies, or API token.
    const request=options.fetch||globalThis.fetch;
    const digest=options.subtle||globalThis.crypto?.subtle;
    if(typeof request!=='function')throw Error('Project download unavailable');
    const response=await request(pathname,{
      mode:'same-origin',credentials:'omit',redirect:'error',cache:'no-store'
    });
    return decodeResponse(id,response,digest);
  }
  return Object.freeze({MAX_BYTES,idFromURL,filePath,url,fetchArchive,decodeResponse});
});
