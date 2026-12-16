#!/usr/bin/env node
/* Circuit Atlas SVG/JSON-ready Arduino sketch command line.
 * Usage: node tools/sketch.mjs circuit.json [--output sketch.ino] [--check existing.ino]
 */
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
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
const BOARD_FQBN=Object.freeze({
  uno:'arduino:avr:uno',
  'uno-r3-populated':'arduino:avr:uno',
  'nano-populated':'arduino:avr:nano'
});
function compileArduino(code,board){
  const fqbn=BOARD_FQBN[board?.type];
  if(!fqbn)throw Error('Compilation requires a supported Uno or classic Nano electrical model.');
  const scratch=mkdtempSync(join(tmpdir(),'circuit-atlas-avr-'));
  try{
    const sketchDir=join(scratch,'CircuitAtlas');
    mkdirSync(sketchDir);
    writeFileSync(join(sketchDir,'CircuitAtlas.ino'),code);
    const built=spawnSync('arduino-cli',['compile','--fqbn',fqbn,sketchDir],{
      encoding:'utf8',timeout:120000,maxBuffer:2*1024*1024
    });
    if(built.error)throw Error('Arduino compilation unavailable: '+built.error.message+
      '. Install Arduino CLI and the arduino:avr board core.');
    return {
      attempted:true,ok:built.status===0,fqbn,exitCode:built.status,
      stdout:(built.stdout||'').slice(-12000),stderr:(built.stderr||'').slice(-12000)
    };
  }finally{rmSync(scratch,{recursive:true,force:true});}
}
try{
  const out=take('--output'),existing=take('--check');
  const compile=args.includes('--compile');
  if(compile)args.splice(args.indexOf('--compile'),1);
  if(out&&existing)throw Error('--output and --check cannot be combined.');
  if(args.length!==1)throw Error('Usage: node tools/sketch.mjs circuit.json [--output sketch.ino] [--check existing.ino] [--compile]');
  const registry=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8'));
  const diagram=JSON.parse(readFileSync(args[0],'utf8'));
  if(existing){
    const code=readFileSync(existing,'utf8');
    const result=Sketch.check(code,diagram,registry);
    // Never imply a successful board build when the circuit/pin audit already failed.
    const compilation=compile&&result.ok?compileArduino(code,result.topology.board):null;
    process.stdout.write(JSON.stringify(compilation?{...result,compilation}:result,null,2)+'\n');
    if(!result.ok||(compilation&&!compilation.ok))process.exitCode=1;
  }else{
    const result=Sketch.generate(diagram,registry);
    if(result.errors.length){
      process.stderr.write(result.errors.join('\n')+'\n');process.exitCode=1;
    }else{
      // Compile before writing the requested output. A rejected build must not
      // overwrite a previously generated sketch or masquerade as verified code.
      const compilation=compile?compileArduino(result.code,result.board):null;
      if(compilation&&!compilation.ok){
        process.stderr.write(JSON.stringify({
          errors:['Arduino AVR core compilation failed. No sketch was written.'],
          compilation
        },null,2)+'\n');
        process.exitCode=1;
      }else if(out){
        writeFileSync(out,result.code);
        process.stdout.write(JSON.stringify({
          output:out,board:result.board,outputs:result.outputs,inputs:result.inputs,
          behavior:result.behavior,...(compilation?{compilation}:{})
        },null,2)+'\n');
      }else process.stdout.write(JSON.stringify(compilation?{...result,compilation}:result,null,2)+'\n');
    }
  }
}catch(error){console.error('Sketch: '+error.message);process.exitCode=2;}
