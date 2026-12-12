#!/usr/bin/env node
/* Convert explicitly requested old illustrative Uno boards to the registered
   Arduino Uno Rev3 vector, preserving machine-readable electrical pins. */
import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {migrate}=require('../legacy-upgrade.js');
function usage(){
  console.error('Usage: node tools/upgrade-legacy-uno.mjs old.json [--output upgraded.json] [--component COMPONENT_ID]');
  process.exit(2);
}
const argv=process.argv.slice(2);
if(!argv[0]||argv[0].startsWith('-'))usage();
let output=null,id=null;
for(let i=1;i<argv.length;i+=2){
  if(i+1>=argv.length)usage();
  if(argv[i]==='--output')output=argv[i+1];
  else if(argv[i]==='--component')id=argv[i+1];
  else usage();
}
try{
  const root=new URL('../',import.meta.url);
  const registry=JSON.parse(readFileSync(new URL('registry/components.json',root),'utf8'));
  const input=JSON.parse(readFileSync(argv[0],'utf8'));
  const result=migrate(input,registry,id);
  const text=JSON.stringify(result.diagram,null,2)+'\n';
  if(output){
    if(output===argv[0])throw Error('Choose a different output file. The source must remain intact.');
    writeFileSync(output,text);
    console.error('Upgraded '+result.componentId+': '+result.remappedContacts+
      ' physical connector endpoints remapped; '+result.shiftedComponents+' neighboring parts repositioned.');
  }else process.stdout.write(text);
}catch(error){
  console.error('Legacy Uno conversion refused: '+error.message);
  process.exit(1);
}
