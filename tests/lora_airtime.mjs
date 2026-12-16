import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const LoRa=require('../lora-airtime.js');
const eq=(a,b)=>assert(Math.abs(a-b)<0.00000001,`${a} should equal ${b}`);
const seven=LoRa.calculate();
eq(seven.symbolMs,1.024);eq(seven.preambleMs,12.544);eq(seven.payloadMs,38.912);eq(seven.totalMs,51.456);
assert.equal(seven.payloadSymbols,38);
assert.equal(seven.lowDataRateOptimize,false);
const twelve=LoRa.calculate({sf:12});
eq(twelve.symbolMs,32.768);eq(twelve.totalMs,1318.912);
assert.equal(twelve.lowDataRateOptimize,true);
assert.equal(twelve.payloadSymbols,28);
assert(twelve.totalMs>seven.totalMs*25);
const six=LoRa.calculate({sf:6,header:'implicit'});
assert.equal(six.sf,6);
assert.throws(()=>LoRa.calculate({sf:6}),/requires implicit/);
const crowded=LoRa.calculate({sf:12,bytes:255,intervalSeconds:1});
assert(crowded.intervalTooShort);
assert(crowded.occupancyPercent>100);
for(const bandwidthKhz of LoRa.BANDWIDTHS){
 for(let sf=7;sf<=12;sf++){
  for(const bytes of [1,16,255]){
   for(const header of ['implicit','explicit']){
    const r=LoRa.calculate({bandwidthKhz,sf,bytes,header});
    assert(Number.isFinite(r.totalMs)&&r.totalMs>0);
    eq(r.totalMs,r.preambleMs+r.payloadMs);
    assert.equal(r.lowDataRateOptimize,r.symbolMs>16);
    assert(r.payloadSymbols>=8);
    assert.equal(LoRa.manifest({bandwidthKhz,sf,bytes,header}).result.totalMs,r.totalMs);
   }
  }
 }
}
const rows=LoRa.comparison();assert.equal(rows.length,6);
for(let i=1;i<rows.length;i++)assert(rows[i].totalMs>rows[i-1].totalMs);
for(const s of [
 {sf:5},{sf:13},{sf:7.5},{bytes:0},{bytes:256},{codeRate:5},
 {preamble:5},{preamble:65536},{bandwidthKhz:200},{intervalSeconds:0},
 {intervalSeconds:Infinity},{crc:1},{header:'bad'},null,[]
])assert.throws(()=>LoRa.calculate(s));
assert.equal(LoRa.manifest().format,'circuit-atlas-lora-timing');
assert.equal(LoRa.manifest().source.url,seven.source.url);
console.log('LoRa Semtech packet-duration vectors, constraints, manifest and 108 timing combinations passed');
