import assert from 'node:assert/strict';
import rotation from '../rotation.js';
import routing from '../routing.js';
import placement from '../placement.js';
const def={size:{w:100,h:60},pins:[{id:'A',x:10,y:15},{id:'B',x:90,y:45}]};
const registry={components:{package:def}};
for(const [degrees,expected] of [[0,[[10,15],[90,45]]],[90,[[45,10],[15,90]]],
 [180,[[90,45],[10,15]]],[270,[[15,90],[45,10]]]]){
  const part={id:'a',type:'package',x:120,y:230,rotation:degrees};
  const dimensions=rotation.size(part,def);
  assert.deepEqual(def.pins.map(p=>Object.values(rotation.localPoint(part,p,def))),expected);
  assert.equal(dimensions.w,degrees%180?60:100);
  const bounds=placement.rectangle(part,registry);
  assert.equal(bounds.right,120+dimensions.w);
  assert.equal(bounds.bottom,230+dimensions.h);
  const route=routing.route({from:{component:'a',pin:'A'},to:{component:'b',pin:'B'}},
    [part,{id:'b',type:'package',x:410,y:280}],registry);
  assert.deepEqual(route.points[0],rotation.point(part,def.pins[0],def));
  assert.equal(route.routed,true,'Rotated pin must route outside footprint');
}
for(const invalid of [-90,45,360,'90',null,true,NaN])assert.equal(rotation.valid(invalid),false);
assert.deepEqual(rotation.point({x:20,y:40},def.pins[0],def),{x:30,y:55});
console.log('All right-angle transforms, routing endpoints and collision bounds passed.');
