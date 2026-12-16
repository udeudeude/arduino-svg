#!/usr/bin/env node
/* Agent entry point for exact quarter-wave antenna geometry.
 * node tools/antenna.mjs --frequency 915 --radials 4 --droop 45 --allowance 5
 * Add --format json, svg, or cut-svg [--output file] for portable artifacts.
 */
import {writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const Antenna=require('../antenna-design.js');
const help='Usage: node tools/antenna.mjs [--frequency 915] [--radials 4] [--droop 45] [--allowance 5] [--format url|json|svg|cut-svg] [--output path] [--base https://udeudeude.github.io/arduino-svg/]';
try{
  const params={frequencyMHz:915,radials:4,droopDeg:45,allowanceMm:5};
  let format='url',output=null,base='https://udeudeude.github.io/arduino-svg/';
  const option={'--frequency':'frequencyMHz','--radials':'radials','--droop':'droopDeg','--allowance':'allowanceMm'};
  const args=process.argv.slice(2);
  for(let i=0;i<args.length;i+=2){
    const name=args[i],value=args[i+1];
    if(!name?.startsWith('--')||value===undefined||value.startsWith('--'))throw Error(help);
    if(option[name])params[option[name]]=value;
    else if(name==='--format')format=value;
    else if(name==='--output')output=value;
    else if(name==='--base')base=value;
    else throw Error('Unknown option: '+name+'\n'+help);
  }
  if(!['url','json','svg','cut-svg'].includes(format))throw Error('Format must be url, json, svg, or cut-svg');
  if(format==='url'&&output)throw Error('--output is only for SVG or JSON artifacts');
  const design=Antenna.design(params);
  let content;
  if(format==='url'){
    const dest=new URL('antenna.html',base);
    if(!['http:','https:'].includes(dest.protocol))throw Error('--base must be HTTP or HTTPS');
    for(const [k,v] of Object.entries({f:design.frequencyMHz,r:design.radials,a:design.droopDeg,extra:design.allowanceMm}))dest.searchParams.set(k,String(v));
    content=dest.toString()+'\n';
  }else if(format==='svg')content=Antenna.svg(design)+'\n';
  else if(format==='cut-svg')content=Antenna.cutTemplateSvg(design)+'\n';
  else content=JSON.stringify(Antenna.manifest(design),null,2)+'\n';
  if(output){writeFileSync(output,content,{encoding:'utf8',flag:'w'});process.stdout.write(output+'\n');}
  else process.stdout.write(content);
}catch(e){console.error('Antenna: '+e.message);process.exitCode=1;}
