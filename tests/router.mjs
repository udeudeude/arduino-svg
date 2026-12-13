import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,resolve,join} from 'node:path';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(import.meta.url);
const router=require(join(root,'routing.js'));
const registry=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8'));
function load(name){return JSON.parse(readFileSync(join(root,'examples',name),'utf8'));}
for (const name of ['led-circuit.json','routing-obstacles.json']) {
  const d=load(name);
  for (const w of d.connections) {
    const r=router.route(w,d.components,registry);
    assert.equal(r.routed,true,name+': '+JSON.stringify(w));
    assert(r.points.length>=2);
    const rects=d.components.map(c=>{
      const s=registry.components[c.type].size;
      return {left:c.x-8,top:c.y-8,right:c.x+s.w+8,bottom:c.y+s.h+8};
    });
    for(let i=2;i<r.points.length-1;i++)
      assert(router.clearSegment(r.points[i-1],r.points[i],rects),name+' segment '+i);
    assert.match(router.path(r.points),/^M[-0-9.]+ [-0-9.]+/);
  }
}
{
  const d=load('routing-obstacles.json');
  const left=router.route(d.connections[0],d.components,registry,0);
  const right=router.route(d.connections[1],d.components,registry,1);
  const obstacle=d.components.find(c=>c.id==='protoboard');
  const bottom=obstacle.y+registry.components[obstacle.type].size.h;
  assert(left.points.some(p=>p.y===bottom+8));
  assert(right.points.some(p=>p.y===bottom+12));
  d.components[1].x=260;d.components[1].y=250;
  const r=router.route(d.connections[0],d.components,registry);
  assert.equal(r.routed,false);
}

{
  const data=load('fanout-routing.json');
  const baseline=data.connections.map((wire,i)=>router.route(wire,data.components,registry,i));
  const improved=router.routeAll(data.connections,data.components,registry);
  assert(improved.every(r=>r.routed),'Fan-out should route without component collisions');
  const oldOverlap=router.overlapLength(baseline[1].points,[baseline[0]]);
  const newOverlap=router.overlapLength(improved[1].points,[improved[0]]);
  assert(oldOverlap>100,'Fixture must have a substantial original shared segment');
  assert(newOverlap<oldOverlap-100,
    'Second fan-out branch must separate from earlier wire: '+oldOverlap+' -> '+newOverlap);
  assert(newOverlap>0,'Shared source-pad stub remains physically unavoidable');
}

{
  const d=load('switch-dependent-short.json');
  const routes=router.routeAll(d.connections,d.components,registry);
  assert(routes.every(r=>r.routed),'Switch demonstration must route clearly');
  const board=d.components.find(c=>c.id==='board');
  const label={left:board.x,top:board.y-24,right:board.x+145,bottom:board.y-6};
  for(const route of routes)
    for(let i=2;i<route.points.length-1;i++)
      assert(router.clearSegment(route.points[i-1],route.points[i],[label]),
        'Routed wire must not strike the board label');
}
{
  const d=load('waypoint-routing.json');
  const original=d.connections[0].waypoints[0];
  const route=router.routeAll(d.connections,d.components,registry)[0];
  assert.equal(route.routed,true,'Explicit bend must route around board obstacle');
  assert(route.points.some(p=>p.x===original.x&&p.y===original.y),
    'Successful route must pass through the authored point');
  d.connections[0].waypoints=[{x:490,y:360}]; // inside the breadboard
  const blocked=router.routeAll(d.connections,d.components,registry)[0];
  assert.equal(blocked.routed,false,'Bend inside obstacle must not be silently ignored');
  assert(blocked.points.some(p=>p.x===490&&p.y===360),
    'Blocked route must display the requested location');
}
console.log('Orthogonal router checks passed: detours, fan-outs, mandatory waypoints and visible obstruction fallback.');
