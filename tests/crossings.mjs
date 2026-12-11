import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {dirname,resolve,join} from 'node:path';
const require=createRequire(import.meta.url);
const crossing=require(join(resolve(dirname(fileURLToPath(import.meta.url)),'..'),'crossings.js'));
const vertical={points:[{x:100,y:0},{x:100,y:100}],routed:true};
const horizontal={points:[{x:0,y:50},{x:200,y:50}],routed:true};
const view=crossing.decorate([vertical,horizontal]);
assert.equal(view[0].bridges.length,0);
assert.equal(view[1].bridges.length,1);
assert.deepEqual([view[1].bridges[0].x,view[1].bridges[0].y],[100,50]);
assert.equal(view[1].d,'M0 50 L92 50 Q100 34 108 50 L200 50');
assert.deepEqual(view[1].arches,['M92 50 Q100 34 108 50']);
assert.equal(view[1].overlaps.length,0);
const reverse=crossing.decorate([vertical,{points:[{x:200,y:50},{x:0,y:50}]}]);
assert.equal(reverse[1].d,'M200 50 L108 50 Q100 34 92 50 L0 50');
const collinear=crossing.decorate([vertical,{points:[{x:100,y:50},{x:100,y:150}]}]);
assert.equal(collinear[1].overlaps.length,1);
assert.equal(collinear[1].overlaps[0].length,50);
assert.equal(collinear[1].arches.length,0);
const nearEndpoint=crossing.decorate([
 {points:[{x:100,y:0},{x:100,y:100}]},
 {points:[{x:95,y:50},{x:150,y:50}]}
]);
assert.equal(nearEndpoint[1].arches.length,0,'No cramped bridge at a segment end');
const twin=crossing.decorate([
 {points:[{x:100,y:0},{x:100,y:100}]},
 {points:[{x:150,y:0},{x:150,y:100}]},
 {points:[{x:0,y:50},{x:200,y:50}]}
]);
assert.equal(twin[2].arches.length,2);
assert.match(twin[2].d,/Q100 34 108 50/);
assert.match(twin[2].d,/Q150 34 158 50/);
// The unavoidable initial stub at a shared physical pin is not an error,
// but an extended coincident run remains a meaningful warning.
const sharedShort=crossing.decorate([
  {points:[{x:0,y:0},{x:200,y:0}]},
  {points:[{x:0,y:0},{x:28,y:0},{x:28,y:80}]}
]);
assert.equal(sharedShort[1].overlaps.length,0);
const sharedLong=crossing.decorate([
  {points:[{x:0,y:0},{x:200,y:0}]},
  {points:[{x:0,y:0},{x:130,y:0},{x:130,y:80}]}
]);
assert.equal(sharedLong[1].overlaps.length,1);
assert.equal(sharedLong[1].overlaps[0].length,94);
console.log('Insulated crossing tests passed: bridges, reverse direction, overlap diagnostics, cramped junction protection, shared pin stubs and multiple crossings.');
