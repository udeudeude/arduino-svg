import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(import.meta.url);
const layout=require('../auto-layout.js');
const compose=require('../compose.js');
const registry=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8'));

for(const board of ['Uno','Nano']) {
  const created=compose.compose('Arduino '+board+' with 2 LEDs on D3 and D5 and a button on D2',registry);
  const diagram=structuredClone(created.diagram);
  const beforeEdges=JSON.stringify(diagram.connections);
  const beforeIdentity=diagram.components.map(p=>[p.id,p.type,p.rotation||0,p.label]);
  const fixed=diagram.components[0];
  diagram.components.slice(1).forEach((p,i)=>{
    p.x+=850+270*i;p.y+=620+110*i;
  });
  const prior=layout.assess(diagram.components,diagram.connections,registry);
  const result=layout.arrange(diagram,registry);
  console.log(board+' layout diagnostics:',JSON.stringify({reason:result.reason,before:result.before,after:result.after,changed:result.changed}));
  assert(result.changed,board+' scattered layout should improve');
  assert(result.after.score<prior.score,board+' compactness or wire clarity improved');
  assert.equal(result.after.collisions,0,'No overlapping component or label bounds');
  assert(result.after.blocked<=result.before.blocked,'Do not introduce blocked routes');
  assert.deepEqual([result.components[0].x,result.components[0].y],[fixed.x,fixed.y],
    'Primary board remains anchored');
  assert.deepEqual(result.components.map(p=>[p.id,p.type,p.rotation||0,p.label]),beforeIdentity,
    'Component identities, original artwork, rotation and labels preserved');
  assert.equal(JSON.stringify(diagram.connections),beforeEdges,'Connections not modified');
  assert.equal(diagram.components[1].x,created.diagram.components[1].x+850,
    'Input document not modified in place');
  assert.deepEqual(layout.arrange(diagram,registry),result,'Arrangement must be deterministic');
  const second=layout.arrange({...diagram,components:result.components},registry);
  assert(second.after.score<=result.after.score+1e-6,'A second pass must not degrade the layout');
  assert(second.after.blocked<=result.after.blocked,'A second pass must not introduce blocked routes');
  const bent=structuredClone(diagram);
  bent.connections[0].waypoints=[{x:420,y:350}];
  assert.throws(()=>layout.arrange(bent,registry),/custom wire bend/,
    'Hand-authored bend locations must never be relocated');
  console.log(board+': '+result.before.wireLength+' → '+result.after.wireLength+
    ' proxy wire units; '+result.before.bridgeCount+' → '+result.after.bridgeCount+' crossing bridges.');
}
assert.equal(layout.arrange({components:[],connections:[]},registry).changed,false);
console.log('Auto-layout checks passed: pins, provenance-bearing artwork, routing, stability, no hidden geometry mutations.');
