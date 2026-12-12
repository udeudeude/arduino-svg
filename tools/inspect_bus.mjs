#!/usr/bin/env node
// Machine-readable inspection of an internally connected contact strip.
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {resolve,dirname,join} from 'node:path';
const require=createRequire(import.meta.url);
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const {inspect}=require('../bus-inspector.js');
const [filename,component,pin]=process.argv.slice(2);
if(!filename||!component||!pin){
  console.error('Usage: node tools/inspect_bus.mjs circuit.json component-id pin-id');
  process.exit(2);
}
try{
  const document=JSON.parse(readFileSync(filename,'utf8'));
  const registry=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8'));
  console.log(JSON.stringify(inspect(document,registry,component,pin),null,2));
}catch(error){
  console.error('Cannot inspect contact: '+error.message);
  process.exitCode=1;
}
