#!/usr/bin/env node
/* Agent-to-phone archive workflow, without Compose or a URL length cap:
 * node tools/project.mjs pack circuit.json --output circuit.project.json
 * node tools/project.mjs unpack circuit.project.json --output circuit.json
 * node tools/project.mjs inspect circuit.project.json
 */
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
const require=createRequire(import.meta.url);
const Project=require('../portable-project.js');
const registry=JSON.parse(readFileSync(new URL('../registry/components.json',import.meta.url),'utf8'));
function structurallyValidate(diagram){
  const dir=mkdtempSync(join(tmpdir(),'circuit-atlas-project-'));
  try{
    const file=join(dir,'diagram.json');
    writeFileSync(file,JSON.stringify(diagram));
    const run=spawnSync('python3',[new URL('./circuit_atlas.py',import.meta.url).pathname,'validate',file],{encoding:'utf8'});
    if(run.error||run.status!==0)
      throw Error('Diagram validation failed: '+(run.error?.message||run.stderr||run.stdout||'unknown error').trim());
  }finally{rmSync(dir,{recursive:true,force:true});}
}
function option(args,name){
  const index=args.indexOf(name);
  if(index<0)return null;
  const value=args[index+1];
  if(!value||value.startsWith('--'))throw Error(name+' requires a value');
  args.splice(index,2);
  return value;
}
try{
  const args=process.argv.slice(2);
  const command=args.shift(),file=args.shift();
  const output=option(args,'--output');
  const evidenceFile=option(args,'--evidence');
  const title=option(args,'--title');
  if(!file||args.length||!['pack','unpack','inspect'].includes(command)||
     (command!=='pack'&&(evidenceFile||title))||(command==='inspect'&&output))
    throw Error('Usage: node tools/project.mjs pack diagram.json [--output archive.project.json] [--evidence sources.json] [--title name] | unpack archive.project.json [--output diagram.json] | inspect archive.project.json');
  const source=JSON.parse(readFileSync(resolve(file),'utf8'));
  let result;
  if(command==='pack'){
    structurallyValidate(source);
    const evidence=evidenceFile?JSON.parse(readFileSync(resolve(evidenceFile),'utf8')):undefined;
    result=Project.pack(source,registry,{...(evidence===undefined?{}:{evidence}),...(title?{title}:{})});
    // A pack/unpack cycle MUST preserve the electrical model, including source notes.
    structurallyValidate(Project.unpack(result,registry));
  }else if(command==='unpack'){
    result=Project.unpack(source,registry);
    structurallyValidate(result);
  }else{
    const restored=Project.unpack(source,registry);
    structurallyValidate(restored);
    result=Project.inspect(source,registry);
  }
  const data=JSON.stringify(result,null,2)+'\n';
  if(output){
    if(resolve(output)===resolve(file))throw Error('Refusing to overwrite the source file');
    writeFileSync(resolve(output),data);
    process.stderr.write('Validated '+command+' saved to '+resolve(output)+'\n');
  }else process.stdout.write(data);
}catch(error){console.error('Circuit Atlas project: '+error.message);process.exitCode=1;}
