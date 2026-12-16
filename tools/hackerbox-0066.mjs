#!/usr/bin/env node
/* One command for a source-audited three-part HackerBox 0066 dossier.
 * node tools/hackerbox-0066.mjs [--format url|json]
 *   [--frequency 915] [--radials 4] [--droop 45] [--allowance 5]
 * This intentionally emits two distinct editable editor projects and a
 * separate antenna workbench; a combined unverified circuit is refused.
 */
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
const require=createRequire(import.meta.url);
const Atlas=require('../hackerbox-0066.js');
const registry=JSON.parse(readFileSync(new URL('../registry/components.json',import.meta.url),'utf8'));
try{
  const argv=process.argv.slice(2);
  const settings={};let format='url';
  const map={'--frequency':'frequencyMHz','--radials':'radials','--droop':'droopDeg','--allowance':'allowanceMm'};
  while(argv.length){
    const key=argv.shift(),value=argv.shift();
    if(key==='--format'&&['url','json'].includes(value))format=value;
    else if(map[key]&&value!==undefined&&value!==''&&!value.startsWith('--'))settings[map[key]]=value;
    else throw Error('Usage: node tools/hackerbox-0066.mjs [--format url|json] [--frequency MHz] [--radials n] [--droop deg] [--allowance mm]');
  }
  // Exact registered projects, validated by the same Python implementation
  // that validates a user-authored Circuit Atlas diagram.
  for(const name of ['hackerbox-0066-fm-functional.json','hackerbox-0066-heltec-v2.json']){
    const file=new URL('../examples/'+name,import.meta.url).pathname;
    const check=spawnSync('python3',[new URL('./circuit_atlas.py',import.meta.url).pathname,'validate',file],{encoding:'utf8'});
    if(check.status!==0||check.error)throw Error('Editor model validation failed for '+name+': '+(check.error?.message||check.stderr||check.stdout));
  }
  const base='https://udeudeude.github.io/arduino-svg/hackerbox-0066.html';
  const dossier=Atlas.bundle(settings,registry,base);
  process.stdout.write(format==='json'?JSON.stringify(dossier,null,2)+'\n':dossier.links.dossier+'\n');
}catch(error){
  console.error('HackerBox 0066 dossier: '+error.message);
  process.exitCode=1;
}
