#!/usr/bin/env node
'use strict';
/* Stage a public, immutable agent-edited Circuit Atlas project for GitHub Pages.
 * Does not publish to GitHub, silently replace a file, or expose private data. */
import {createHash} from 'node:crypto';
import {readFileSync,mkdirSync,writeFileSync,existsSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
const require=createRequire(import.meta.url);
const Project=require('../portable-project.js');
const Hosted=require('../hosted-delivery.js');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const argv=process.argv.slice(2);
if(!argv.length||argv.includes('--help')){
  console.log('Usage: node tools/deliver.mjs project.project.json [--destination deliveries] [--base https://udeudeude.github.io/arduino-svg/]');
  process.exit(argv.includes('--help')?0:2);
}
function option(name,fallback){
  const i=argv.indexOf(name);
  if(i<0)return fallback;
  if(i+1>=argv.length)throw Error('Missing '+name+' value');
  return argv[i+1];
}
try{
  const source=resolve(argv[0]),destination=resolve(option('--destination',join(root,'deliveries')));
  const base=option('--base','https://udeudeude.github.io/arduino-svg/');
  if(!source.endsWith('.project.json'))throw Error('Expected a portable .project.json archive');
  const archive=JSON.parse(readFileSync(source,'utf8'));
  const registry=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8'));
  const diagram=Project.unpack(archive,registry);
  // Independent graph validation; a correct pin-contract alone is not a valid netlist.
  const scratch=mkdtempSync(join(tmpdir(),'atlas-delivery-'));
  try{
    const input=join(scratch,'diagram.json');
    writeFileSync(input,JSON.stringify(diagram));
    const verify=spawnSync('python3',[join(root,'tools/circuit_atlas.py'),'validate',input],{encoding:'utf8',timeout:20000});
    if(verify.error||verify.status!==0)throw Error('Electrical graph validation failed: '+(verify.stderr||verify.stdout||verify.error?.message||'unknown error').trim());
  }finally{rmSync(scratch,{recursive:true,force:true});}
  const bytes=Buffer.from(JSON.stringify(archive,null,2)+'\n','utf8');
  if(bytes.length>Hosted.MAX_BYTES)throw Error('Project exceeds hosted import limit of 2 MB');
  const sha=createHash('sha256').update(bytes).digest('hex');
  const target=join(destination,sha+'.project.json');
  mkdirSync(destination,{recursive:true});
  if(existsSync(target)){
    if(!readFileSync(target).equals(bytes))throw Error('Digest filename collision or unexpected existing content');
  }else writeFileSync(target,bytes,{flag:'wx',mode:0o644});
  // A repository-relative path is intentional; GitHub Pages only publishes
  // this after the user/agent commits the exact generated file to main.
  console.log(JSON.stringify({
    digest:sha,bytes:bytes.length,relativePath:'deliveries/'+sha+'.project.json',
    localFile:target,url:Hosted.url(sha,base),
    parts:diagram.components.length,wires:diagram.connections.length,
    requiresPublication:true,
    notice:'The project file must be committed to the public Pages repository before its link works. Anyone with the link can read it. This is not hardware verification or automatic device synchronization.'
  },null,2));
}catch(error){console.error('Delivery refused: '+error.message);process.exitCode=1;}
