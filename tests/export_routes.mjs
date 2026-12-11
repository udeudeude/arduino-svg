// Machine-readable reference fixture for browser/Python routing parity.
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(import.meta.url);
const routing=require(join(root,'routing.js'));
const crossings=require(join(root,'crossings.js'));
const registry=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8'));
const fixtures=['led-circuit.json','routing-obstacles.json','wire-bridges.json','fanout-routing.json','rotated-components.json','waypoint-routing.json'];
const out={};
for(const name of fixtures) {
  const diagram=JSON.parse(readFileSync(join(root,'examples',name),'utf8'));
  const routes=routing.routeAll(diagram.connections,diagram.components,registry);
  const visuals=crossings.decorate(routes);
  out[name]=routes.map((r,i)=>({
    points:r.points,routed:r.routed,path:visuals[i].d,
    bridges:visuals[i].bridges,overlaps:visuals[i].overlaps
  }));
}
process.stdout.write(JSON.stringify(out)+'\n');
