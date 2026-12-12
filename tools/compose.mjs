#!/usr/bin/env node
/* Headless prompt compiler. Emits an auditable result envelope on stdout, or
 * a plain, directly importable Circuit Atlas diagram with --output PATH. */
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const {compose}=require('../compose.js');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2),idx=args.indexOf('--output');
const output=idx>=0?args[idx+1]:null;
const currentIndex=args.indexOf('--led-current-ma');
const currentRaw=currentIndex>=0?args[currentIndex+1]:null;
if(currentIndex>=0){if(!currentRaw){console.error('Provide mA value after --led-current-ma');process.exit(2);}args.splice(currentIndex,2);}
if(idx>=0){if(!output){console.error('Provide a path after --output');process.exit(2);}args.splice(idx,2);}
if(!args.length){console.error('Usage: node tools/compose.mjs "Arduino Uno with 2 LEDs on pins D3 and D5" [--led-current-ma 5] [--output diagram.json]');process.exit(2);}
try {
  const registry=JSON.parse(readFileSync(join(root,'registry','components.json'),'utf8'));
  const result=compose(args.join(' '),registry,{maxLedMilliAmps:currentRaw===null?5:Number(currentRaw)});
  if(output){writeFileSync(output,JSON.stringify(result.diagram,null,2)+'\n');console.error(result.summary+'; saved '+output);}
  else process.stdout.write(JSON.stringify(result,null,2)+'\n');
}catch(error){console.error('Composition failed: '+error.message);process.exit(1);}
