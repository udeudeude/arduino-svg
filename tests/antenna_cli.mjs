import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
const cli=resolve('tools/antenna.mjs');
const run=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});
const url=run('--frequency','915','--radials','4','--droop','45','--allowance','5');
assert.equal(url.status,0,url.stderr);
const link=new URL(url.stdout.trim());
assert.equal(link.pathname,'/arduino-svg/antenna.html');
assert.deepEqual(Object.fromEntries(link.searchParams),{f:'915',r:'4',a:'45',extra:'5'});
const json=run('--frequency','915','--format','json');
assert.equal(json.status,0,json.stderr);
const manifest=JSON.parse(json.stdout);
assert.equal(manifest.project,'HackerBox 0066');
assert.equal(manifest.design.frequencyMHz,915);
assert.equal(manifest.connections[0].from,'SMA center contact');
const svg=run('--frequency','915','--format','svg');
assert.equal(svg.status,0,svg.stderr);
assert.match(svg.stdout,/circuit-atlas-antenna/);
assert.match(svg.stdout,/data-license="CC0-1.0"/);
assert(!svg.stdout.includes('<script'));
const cut=run('--frequency','915','--format','cut-svg','--allowance','5');
assert.equal(cut.status,0,cut.stderr);
assert.match(cut.stdout,/width="215.9mm" height="279.4mm" viewBox="0 0 215.9 279.4"/);
assert.match(cut.stdout,/id="calibration-100mm"/);
assert.match(cut.stdout,/If not 100 mm, DO NOT CUT/);
for(const bad of [['--frequency','0'],['--radials','2'],['--droop','90'],
  ['--format','html'],['--base','file:///tmp/'],['--frequency','900','--output','x']]){
  const out=run(...bad);
  assert.notEqual(out.status,0,'Bad agent arguments must not yield a plausible link: '+bad.join(' '));
}
console.log('Agent antenna link/JSON/diagram/1:1 SVG outputs preserve dimensions and reject invalid specs');
