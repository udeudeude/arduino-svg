#!/usr/bin/env node
'use strict';
// Deterministic, source-pinned Nano SVG import. Reject unexpected source syntax.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const source=fs.readFileSync(path.join(root,'sources/arduino/nano-board.svg'),'utf8');
const file=path.join(root,'registry/components.json');
const registry=JSON.parse(fs.readFileSync(file,'utf8'));
const board=registry.components['nano-populated'];
const reference=registry.components['nano-connector'];
const revision='dab66ecbd6ad52cd742da6c19c5b6330a7f2caae';
const mechanicalRevision='7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd';
const header='<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 167 68">';
if(!source.startsWith(header)||!source.endsWith('</svg>'))
  throw Error('Unexpected official Nano source SVG wrapper');
const body=source.slice(header.length,-6);
const rule=/<path fill="(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6})" d="([^"]+)"\/>/g;
const paths=[...body.matchAll(rule)];
if(paths.length!==95||body.replace(rule,'')!=='')
  throw Error('Expected exactly 95 simple paths in pinned source');
const pins=reference.pins;
assert.equal(pins.length,30);
// Source is horizontal; KiCad's Nano footprint is vertical. Scale axes
// independently to compensate for <0.5% distortion in the illustration.
const xScale=(pins[15].x-pins[0].x)/(62.663-5.019);
const yScale=(pins[14].y-pins[0].y)/(149.152-14.164);
const tx=pins[0].x-5.019*xScale,ty=pins[0].y+149.152*yScale;
const transform='matrix(0 '+(-yScale)+' '+xScale+' 0 '+tx+' '+ty+')';
let maximum=0;
for(let i=0;i<15;i++){
  const sx=149.152-9.642*i;
  for(const [pin,sy] of [[pins[i],5.019],[pins[29-i],62.663]]){
    const x=tx+xScale*sy,y=ty-yScale*sx;
    maximum=Math.max(maximum,Math.abs(pin.x-x),Math.abs(pin.y-y));
  }
}
assert(maximum<0.05,'Nano contacts no longer align with KiCad');
const artwork={
  source:'Arduino official Nano documentation vector',
  author:'Arduino documentation contributors',
  sourceUrl:'https://github.com/arduino/docs-content/blob/'+revision+'/content/hardware/nano/boards/nano/image.svg',
  revision,
  license:'CC-BY-SA-4.0',
  licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/',
  accuracy:'Official populated-board illustration registered to all 30 Nano pin centers from the pinned KiCad footprint within 0.05 Atlas units; less than 0.5% anisotropic illustration scaling. Not a fabrication drawing.',
  representation:'populated-board-illustration',
  mechanicalSourceUrl:reference.artwork.sourceUrl,
  mechanicalRevision,
  pinoutSourceUrl:reference.artwork.pinoutSourceUrl,
  pinoutRevision:reference.artwork.pinoutRevision,
  annotation:{source:'Circuit Atlas functional pin labels',author:'Circuit Atlas contributors',license:'CC0-1.0',scope:'30 overlays from independently pinned KiCad signal names; not Arduino factory silkscreen'}
};
const art=paths.map(p=>({tag:'path',attrs:{d:p[2],fill:p[1],transform}}));
for(const [i,pin] of pins.entries()){
  const left=i<15;
  const label=(pin.signal||pin.id).replace(/^~/,'').replace(/^\+/,'').split('/')[0];
  // Edge lettering leaves the central manufacturer artwork unobstructed;
  // outlined glyphs remain readable over the original changing PCB fills.
  const x=left?54:230;
  assert(left?x-pin.x>16:pin.x-x>16,'Label intersects header pad');
  art.push({tag:'text',attrs:{x,y:pin.y+4,
    'text-anchor':left?'start':'end',
    'font-family':'system-ui,Arial,sans-serif','font-size':'10.5',
    'font-weight':'700',fill:'#eaf5f2',stroke:'#16414a',
    'stroke-width':'2','stroke-linejoin':'round','paint-order':'stroke'},text:label});
}
if(process.argv.includes('--check')){
  assert(board,'Run the importer without --check to add Nano');
  assert.deepStrictEqual(board.art,art);
  assert.deepStrictEqual(board.artwork,artwork);
  assert.deepStrictEqual(board.pins,reference.pins);
  assert.deepStrictEqual(board.nets,reference.nets);
  assert.deepStrictEqual(board.powerPins,reference.powerPins);
  console.log('Verified populated Nano: 95 official SVG paths, 30 CC0 labels, 30 KiCad pads; maximum offset '+maximum.toFixed(5));
}else{
  registry.components['nano-populated']={
    name:'Arduino Nano populated board',
    subtitle:'Arduino official vector · 30 KiCad-aligned pins · CC BY-SA 4.0',
    category:'Boards',size:structuredClone(reference.size),
    render:'arduino-official-vector',pinDisplay:'none',
    powerPins:structuredClone(reference.powerPins),artwork,
    pins:structuredClone(reference.pins),nets:structuredClone(reference.nets),art
  };
  fs.writeFileSync(file,JSON.stringify(registry,null,2)+'\n');
  console.log('Regenerated official Arduino Nano artwork.');
}
