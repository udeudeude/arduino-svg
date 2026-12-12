#!/usr/bin/env node
'use strict';
/* Agent-friendly KiCad PCB file import. No downloads or third-party runtime packages. */
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,dirname,basename,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {fromKiCadBoard}=require('../external-import.js');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
function usage(){
  throw Error('Usage: node tools/import_board.mjs design.kicad_pcb [--output circuit.json]');
}
try{
  const args=process.argv.slice(2);
  if(!args.length||args.length>3||!args[0].endsWith('.kicad_pcb'))usage();
  let output;
  if(args.length>1){
    if(args.length!==3||args[1]!=='--output'||!args[2])usage();
    output=args[2];
  }
  const registry=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8'));
  // Python verifies source blob hashes before building optional geometry.
  // Only pad positions, not source SVG/HTML, are needed by the board importer.
  const optional=JSON.parse(execFileSync('python3',[join(root,'tools/optional_kicad.py'),'--geometry'],
    {encoding:'utf8',maxBuffer:6_000_000}));
  Object.assign(registry.components,optional);
  const source=readFileSync(args[0],'utf8');
  const diagram=fromKiCadBoard(source,registry,{filename:basename(args[0])});
  const serialized=JSON.stringify(diagram,null,2)+'\n';
  if(output)writeFileSync(output,serialized);
  else process.stdout.write(serialized);
  console.error('Imported '+diagram.components.length+' registered footprints, '+
    diagram.sourceImport.nets.length+' connected nets and '+
    diagram.connections.length+' illustrative connections. Original PCB tracks were NOT imported.');
}catch(error){
  console.error('KiCad import rejected: '+error.message);
  process.exitCode=1;
}
