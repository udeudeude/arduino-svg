#!/usr/bin/env node
/* Agent-facing evidence-limited HackerBox 0066 FM reference export.
 * node tools/radio-star.mjs [--format url|svg|json] [--output path]
 * No voltage, amplifier model, PCB footprint or wiring is inferred.
 */
import {createRequire} from 'node:module';
import {writeFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const Radio=require('../radio-star-fm.js');
const Handoff=require('../circuit-handoff.js');
try{
  const args=process.argv.slice(2);
  let format='url',output=null;
  while(args.length){
    const option=args.shift(),value=args.shift();
    if(option==='--format'&&['url','svg','json'].includes(value))format=value;
    else if(option==='--output'&&value&&!value.startsWith('--'))output=value;
    else throw Error('Usage: node tools/radio-star.mjs [--format url|svg|json] [--output path]');
  }
  const result=format==='svg'?Radio.svg(false):
    format==='json'?JSON.stringify(Radio.audit({}),null,2)+'\n':
    Handoff.url(Radio.project(),'https://udeudeude.github.io/arduino-svg/');
  if(output)writeFileSync(output,result,'utf8');
  else process.stdout.write(result+(result.endsWith('\n')?'':'\n'));
}catch(error){console.error('Radio Star FM: '+error.message);process.exitCode=1;}
