/* Original calculation implementation from Semtech SX1276/77/78/79 datasheet
   Rev 7, May 2020, sections 4.1.1.2 and 4.1.1.7, pp 27 and 31.
   https://cdn.sparkfun.com/assets/7/7/3/2/2/SX1276_Datasheet.pdf
   Code: CC0-1.0. This is a packet timing model, NOT a radio emulator. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.CircuitLoRa=api;
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const BANDWIDTHS=[125,250,500]; // kHz; intentionally restricted, documented common modes
  const SOURCE='https://cdn.sparkfun.com/assets/7/7/3/2/2/SX1276_Datasheet.pdf';
  const DEFAULTS=Object.freeze({sf:7,bandwidthKhz:125,bytes:16,codeRate:1,preamble:8,header:'explicit',crc:true,intervalSeconds:10});
  function integer(value,min,max,name){
    if(!Number.isInteger(value)||value<min||value>max)throw Error(name+' must be an integer from '+min+' to '+max);
    return value;
  }
  function calculate(settings={}){
    if(!settings||typeof settings!=='object'||Array.isArray(settings))throw Error('Settings must be an object');
    const s={...DEFAULTS,...settings};
    integer(s.sf,6,12,'Spreading factor');
    if(!BANDWIDTHS.includes(s.bandwidthKhz))throw Error('Unsupported bandwidth; choose 125, 250, or 500 kHz');
    integer(s.bytes,1,255,'Payload bytes');
    integer(s.codeRate,1,4,'Coding-rate index');
    integer(s.preamble,6,65535,'Preamble symbols');
    if(!['explicit','implicit'].includes(s.header))throw Error('Header mode must be explicit or implicit');
    if(typeof s.crc!=='boolean')throw Error('CRC setting must be a boolean');
    if(!Number.isFinite(s.intervalSeconds)||s.intervalSeconds<0.1||s.intervalSeconds>86400)throw Error('Interval must be 0.1–86400 seconds');
    if(s.sf===6&&s.header!=='implicit')throw Error('SX1276 spreading factor 6 requires implicit header mode and special detection registers');
    const symbolMs=(2**s.sf)/s.bandwidthKhz;
    const lowDataRateOptimize=symbolMs>16;
    const numerator=8*s.bytes-4*s.sf+28+16*Number(s.crc)-20*Number(s.header==='implicit');
    const denominator=4*(s.sf-2*Number(lowDataRateOptimize));
    const codedBlocks=Math.max(Math.ceil(numerator/denominator),0);
    const payloadSymbols=8+codedBlocks*(s.codeRate+4);
    const preambleSymbols=s.preamble+4.25;
    const preambleMs=preambleSymbols*symbolMs;
    const payloadMs=payloadSymbols*symbolMs;
    const totalMs=preambleMs+payloadMs;
    const occupancyPercent=totalMs/(s.intervalSeconds*1000)*100;
    return Object.freeze({
      ...s,symbolMs,lowDataRateOptimize,codedBlocks,payloadSymbols,preambleSymbols,
      preambleMs,payloadMs,totalMs,occupancyPercent,
      intervalTooShort:totalMs>s.intervalSeconds*1000,
      source:{name:'Semtech SX1276/77/78/79 Rev 7 (May 2020), sections 4.1.1.2 and 4.1.1.7',url:SOURCE},
      caveat:'Analytical LoRa PHY airtime only. No radio transmission, range, link budget, power, protocol overhead, or regulatory compliance is established.'
    });
  }
  function comparison(settings={}){
    const base={...DEFAULTS,...settings};
    return [7,8,9,10,11,12].map(sf=>calculate({...base,sf}));
  }
  function manifest(settings={}){
    const result=calculate(settings);
    return {format:'circuit-atlas-lora-timing',version:1,measurement:'calculated-not-measured',settings:{
      sf:result.sf,bandwidthKhz:result.bandwidthKhz,bytes:result.bytes,
      codeRate:result.codeRate,preamble:result.preamble,header:result.header,
      crc:result.crc,intervalSeconds:result.intervalSeconds
    },result:{symbolMs:result.symbolMs,preambleMs:result.preambleMs,payloadMs:result.payloadMs,totalMs:result.totalMs,payloadSymbols:result.payloadSymbols,occupancyPercent:result.occupancyPercent,lowDataRateOptimize:result.lowDataRateOptimize,intervalTooShort:result.intervalTooShort},source:result.source,caveat:result.caveat};
  }
  return Object.freeze({BANDWIDTHS,DEFAULTS,calculate,comparison,manifest});
});
