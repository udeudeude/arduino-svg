#!/usr/bin/env node
/* Circuit Atlas SVG/JSON-ready Arduino sketch command line.
 * Usage: node tools/sketch.mjs circuit.json [--output sketch.ino] [--check existing.ino]
 */
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(import.meta.url), Sketch=require('../arduino-code.js');
const args=process.argv.slice(2);
function take(flag){
  const i=args.indexOf(flag);if(i<0)return null;
  const value=args[i+1];if(!value||value.startsWith('--'))throw Error('Missing value for '+flag);
  args.splice(i,2);return value;
}
try{
  const out=take('--output'),existing=take('--check');
  if(args.length!==1)throw Error('Usage: node tools/sketch.mjs circuit.json [--output sketch.ino] [--check sketch.ino]');
  const registry=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8'));
  const diagram=JSON.parse(readFileSync(args[0],'utf8'));
  if(existing){
    const result=Sketch.check(readFileSync(existing,'utf8'),diagram,registry);
    process.stdout.write(JSON.stringify(result,null,2)+'\n');
    if(!result.ok)process.exitCode=1;
  }else{
    const result=Sketch.generate(diagram,registry);
    if(result.errors.length){process.stderr.write(result.errors.join('\n')+'\n');process.exitCode=1;}
    else if(out){writeFileSync(out,result.code);process.stdout.write(JSON.stringify({
      output:out,board:result.board,outputs:result.outputs,inputs:result.inputs,
      behavior:result.behavior},null,2)+'\n');}
    else process.stdout.write(JSON.stringify(result,null,2)+'\n');
  }
}catch(error){console.error('Sketch: '+error.message);process.exitCode=2;}
