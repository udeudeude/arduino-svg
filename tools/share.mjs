#!/usr/bin/env node
/* Validate a complete agent-authored diagram and print a one-tap editor link.
 * Usage: node tools/share.mjs circuit.json [--base https://.../]
 */
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {dirname,resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(import.meta.url);
const Handoff=require('../circuit-handoff.js');
try{
  const args=process.argv.slice(2);
  const baseAt=args.indexOf('--base');
  let base='https://udeudeude.github.io/arduino-svg/';
  if(baseAt!==-1){
    base=args[baseAt+1];
    if(!base||base.startsWith('--'))throw Error('--base requires a URL');
    args.splice(baseAt,2);
  }
  if(args.length!==1)throw Error('Usage: node tools/share.mjs circuit.json [--base https://.../]');
  const file=resolve(args[0]);
  const check=spawnSync('python3',[join(root,'tools/circuit_atlas.py'),'validate',file],{encoding:'utf8'});
  if(check.error)throw Error('Validation unavailable: '+check.error.message);
  if(check.status!==0)throw Error('Diagram validation failed: '+(check.stderr||check.stdout).trim());
  const diagram=JSON.parse(readFileSync(file,'utf8'));
  process.stdout.write(Handoff.url(diagram,base)+'\n');
}catch(error){console.error('Share: '+error.message);process.exitCode=1;}
