import assert from 'node:assert/strict';
import placement from '../placement.js';
const registry={components:{
  tiny:{size:{w:100,h:60}},
  medium:{size:{w:230,h:320}},
  board:{size:{w:1084.66,h:782.4}}
}};
const components=[];
for(let i=0;i<35;i++) {
  const type=i%5===0?'medium':'tiny';
  const at=placement.choose(type,components,registry);
  const part={id:'part'+i,type,...at};
  const rect=placement.rectangle(part,registry);
  for(const previous of components)
    assert(!placement.overlaps(rect,placement.rectangle(previous,registry)),
      'New part must not overlap existing parts: '+i);
  components.push(part);
}
const once=placement.choose('medium',components,registry);
assert.deepEqual(once,placement.choose('medium',components,registry),'Placement must be stable');
assert.deepEqual(placement.choose('board',[],registry),{x:60,y:70},'Wide board must fit intact');
const big={id:'large',type:'board',x:60,y:70};
const next=placement.choose('tiny',[big],registry);
assert(!placement.overlaps(placement.rectangle({id:'next',type:'tiny',...next},registry),
  placement.rectangle(big,registry)),'Parts must not be placed inside large board footprints');
const rotated={id:'rotated',type:'medium',x:100,y:200,rotation:90};
assert.deepEqual(placement.rectangle(rotated,registry),{left:100,top:200,right:420,bottom:430});
const anchor={id:'anchor',type:'medium',x:100,y:200};
const floating={id:'moving',type:'tiny',x:500,y:400};
const snapped=placement.align(floating,{x:322,y:209},[anchor,floating],registry,9);
assert.equal(snapped.x,330,'Near right-edge alignment should snap');
assert.equal(snapped.guideX,330);
assert.equal(snapped.y,200,'Near top-edge alignment should snap');
assert.equal(snapped.guideY,200);
const free=placement.align(floating,{x:322,y:209},[anchor,floating],registry,0);
assert.deepEqual([free.x,free.y],[322,209],'Zero tolerance disables magnetism');
console.log('Placement and alignment tests passed: 35 collision-free inserts, wide boards, and snapping.');
