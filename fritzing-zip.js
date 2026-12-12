'use strict';
/* In-memory, bounded .fzz ZIP reader: extracts only the .fz sketch, never
 * bundled Fritzing part artwork. No files are written by the reader.
 */
(function(root){
  const fail=message=>{throw new Error('Fritzing bundle: '+message);};
  const decoder=new TextDecoder('utf-8',{fatal:true});
  function crc32(bytes){
    let crc=0xffffffff;
    for(const v of bytes){
      crc^=v;
      for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    return (crc^0xffffffff)>>>0;
  }
  async function readFzz(data,inflateRaw){
    const bytes=data instanceof Uint8Array?data:new Uint8Array(data);
    if(bytes.length<22||bytes.length>8_000_000)fail('archive must be 22 bytes to 8 MB.');
    const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const u16=offset=>d.getUint16(offset,true);
    const u32=offset=>d.getUint32(offset,true);
    let eocd=-1;
    for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){
      if(u32(i)===0x06054b50&&i+22+u16(i+20)===bytes.length){eocd=i;break;}
    }
    if(eocd<0||u16(eocd+4)!==0||u16(eocd+6)!==0||
      u16(eocd+8)!==u16(eocd+10))fail('unsupported or malformed ZIP directory.');
    const count=u16(eocd+10),start=u32(eocd+16),size=u32(eocd+12);
    if(count>1000||count===0||start+size>eocd)fail('unsafe ZIP directory size.');
    let offset=start,found=null;
    for(let i=0;i<count;i++){
      if(offset+46>start+size||u32(offset)!==0x02014b50)fail('broken central directory.');
      const flags=u16(offset+8),method=u16(offset+10),expectedCrc=u32(offset+16);
      const compressed=u32(offset+20),uncompressed=u32(offset+24);
      const nameLength=u16(offset+28),extra=u16(offset+30),comment=u16(offset+32);
      const local=u32(offset+42),end=offset+46+nameLength+extra+comment;
      if(end>start+size)fail('truncated central directory entry.');
      const name=decoder.decode(bytes.subarray(offset+46,offset+46+nameLength));
      offset=end;
      if(!/\.fz$/i.test(name))continue;
      if(found)fail('archive contains multiple .fz sketches.');
      if(name.includes('..')||name.startsWith('/')||name.includes('\\')||name.length>180)
        fail('unsafe sketch filename.');
      if(flags&1||![0,8].includes(method)||uncompressed>2_000_000||compressed>6_000_000||
        local+30>start||u32(local)!==0x04034b50)
        fail('unsupported or oversized sketch ZIP entry.');
      if(u16(local+8)!==method||u16(local+6)&1)fail('ZIP header mismatch.');
      const dataStart=local+30+u16(local+26)+u16(local+28);
      if(dataStart+compressed>start)fail('ZIP sketch data overlaps directory.');
      const localName=decoder.decode(bytes.subarray(local+30,local+30+u16(local+26)));
      if(localName!==name)fail('ZIP sketch name mismatch.');
      found={name,method,compressed:bytes.subarray(dataStart,dataStart+compressed),
        size:uncompressed,crc:expectedCrc};
    }
    if(offset!==start+size||!found)fail('exactly one .fz sketch is required.');
    let sourceBytes;
    if(found.method===0)sourceBytes=found.compressed;
    else{
      if(typeof inflateRaw!=='function')fail('DEFLATE decompression is unavailable.');
      sourceBytes=await inflateRaw(found.compressed);
      if(!(sourceBytes instanceof Uint8Array))sourceBytes=new Uint8Array(sourceBytes);
    }
    if(sourceBytes.length!==found.size||crc32(sourceBytes)!==found.crc)
      fail('decompressed sketch size or checksum mismatch.');
    return {filename:found.name.split('/').pop(),source:decoder.decode(sourceBytes)};
  }
  const api={readFzz,crc32};
  root.CircuitFritzingZip=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
