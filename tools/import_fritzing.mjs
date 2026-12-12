#!/usr/bin/env node
'use strict';
/* Import supported Fritzing .fz/.fzz without copying any Fritzing graphics. */
import {readFileSync,writeFileSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {inflateRawSync} from 'node:zlib';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {fromFritzingSketch}=require('../fritzing-import.js');
const {readFzz}=require('../fritzing-zip.js');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
try{
  const [input,flag,output,...extra]=process.argv.slice(2);
  if(!input||extra.length||(flag&&flag!=='--output')||(flag&&!output)||
    !/\.fzz?$/i.test(input))
    throw Error('Usage: node tools/import_fritzing.mjs sketch.fz|sketch.fzz [--output circuit.json]');
  const registry=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8'));
  const bytes=readFileSync(input);
  const unpacked=/\.fzz$/i.test(input)
    ?await readFzz(bytes,chunk=>inflateRawSync(chunk,{maxOutputLength:2_000_001}))
    :{filename:basename(input),source:bytes.toString('utf8')};
  const doc=fromFritzingSketch(unpacked.source,registry,{filename:basename(input)});
  const serialized=JSON.stringify(doc,null,2)+'\n';
  if(output)writeFileSync(output,serialized);
  else process.stdout.write(serialized);
  console.error('Imported '+doc.components.length+' licensed part representations and '+
    doc.connections.length+' graph connections from Fritzing. Original Fritzing graphics and wire bends were NOT imported.');
}catch(error){
  console.error('Fritzing import rejected: '+error.message);
  process.exitCode=1;
}
