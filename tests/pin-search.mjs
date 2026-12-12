'use strict';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {filter}=require('../pin-search.js');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const registry=JSON.parse(fs.readFileSync(path.join(root,'registry/components.json'),'utf8')).components;
const queries=['D13','D1','D10','A4','GND','5V','+5V','~RESET','AREF','SCK','VIN','not-real',''];
for(const [kind,part] of Object.entries(registry)){
  for(const query of queries){
    const browser=filter(part.pins,query).map(pin=>pin.id);
    const agent=JSON.parse(execFileSync('python3',
      [path.join(root,'tools/circuit_atlas.py'),'lookup',query,'--part',kind],
      {encoding:'utf8'})).matches.map(match=>match.pin.id);
    assert.deepEqual(browser,agent,kind+' / '+query+' browser and agent must agree');
  }
}
const pins=registry['nano-populated'].pins;
assert.deepEqual(filter(pins,'D1').map(pin=>pin.id),['1']);
assert.deepEqual(filter(pins,'D10').map(pin=>pin.id),['13']);
assert.deepEqual(filter(pins,'A4').map(pin=>pin.id),['23']);
assert.deepEqual(filter(pins,'RESET').map(pin=>pin.id),['3','28']);
assert.deepEqual(filter(pins,'+5V').map(pin=>pin.id),['27']);
assert.equal(filter(pins,'').length,30);
console.log('Pin lookup aliases and cross-language parity checked on all '+Object.keys(registry).length+' parts.');
