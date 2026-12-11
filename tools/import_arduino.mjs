#!/usr/bin/env node
'use strict';
// Reproducible, fail-closed import of Arduino documentation artwork.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const source=fs.readFileSync(path.join(root,'sources/arduino/uno-rev3-board.svg'),'utf8');
const file=path.join(root,'registry/components.json');
const registry=JSON.parse(fs.readFileSync(file,'utf8'));
const board=registry.components['uno-r3-populated'];
const footprint=registry.components['uno-r3-connector'];
const revision='dab66ecbd6ad52cd742da6c19c5b6330a7f2caae';
const provenance={
  source:'Arduino official UNO R3 documentation vector',
  author:'Arduino documentation contributors',
  sourceUrl:'https://github.com/arduino/docs-content/blob/'+revision+
    '/content/hardware/uno/boards/uno-rev3/image.svg',
  revision,
  license:'CC-BY-SA-4.0',
  licenseUrl:'https://creativecommons.org/licenses/by-sa/4.0/',
  accuracy:'Official populated-board vector registered to the Uno R3 physical outline. All 32 shield-header positions independently match the pinned KiCad footprint within 0.07 Atlas units; 12 auxiliary contacts retain historic positions.',
  representation:'populated-board-illustration',
  pinoutSourceUrl:'https://github.com/KiCad/kicad-footprints/blob/7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd/Module.pretty/Arduino_UNO_R3.kicad_mod',
  pinoutRevision:'7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd'
};
if(!source.startsWith('<svg ')||!source.includes('viewBox="0 0 194 138.3"')||
   /<(?:script|image|use|foreignObject|g|defs|mask|clipPath)\b|(?:xlink:)?href\s*=|url\s*\(|<!DOCTYPE/i.test(source))
  throw Error('Unsafe or changed Arduino source SVG');
const css=source.match(/<style>([\s\S]*?)<\/style>/)?.[1];
if(!css)throw Error('Missing source styles');
const rules=[...css.matchAll(/\.(st\d+)\{fill:(#[0-9a-fA-F]{3,8})\}/g)];
if(rules.map(x=>x[0]).join('')!==css)throw Error('Unsupported CSS rule');
const colors=Object.fromEntries(rules.map(x=>[x[1],x[2]]));
const matches=[...source.matchAll(/<(path|circle)\s+([^>]*?)\/>/g)];
if(matches.length!==202||matches.filter(m=>m[1]==='circle').length!==2)
  throw Error('Unexpected number of official vector shapes');
const art=matches.map(m=>{
  const a=Object.fromEntries([...m[2].matchAll(/([\w-]+)="([^"]*)"/g)].map(x=>[x[1],x[2]]));
  if(Object.keys(a).some(k=>!['d','cx','cy','r','class','style','id'].includes(k)))
    throw Error('Unsupported vector attribute');
  const attrs={};
  for(const k of m[1]==='path'?['d']:['cx','cy','r']){
    if(!a[k])throw Error('Incomplete SVG geometry');
    attrs[k]=a[k];
  }
  if(a.class){
    if(!colors[a.class])throw Error('Unknown stylesheet class');
    attrs.fill=colors[a.class];
  }
  if(a.style){
    if(!/^fill:#[0-9a-fA-F]{3,8}$/.test(a.style)||attrs.fill)
      throw Error('Unsupported inline CSS');
    attrs.fill=a.style.slice(5);
  }
  attrs.transform='translate(1048.8817 746.76) scale(-5.405)';
  return {tag:m[1],attrs};
});
const map={};
for(let i=0;i<6;i++)map['connector'+i]=String(i+9);
for(let i=51;i<=60;i++)map['connector'+i]=String(i-28);
for(let i=61;i<=68;i++)map['connector'+i]=String(i-46);
for(let i=84;i<=90;i++)map['connector'+i]=String(i-82);
map.connector91='1';
assert.equal(Object.keys(map).length,32);
assert.equal(board.pins.length,44);
assert.equal(board.nets.length,8);
for(const [id,pad] of Object.entries(map)){
  const p=board.pins.find(x=>x.id===id),f=footprint.pins.find(x=>x.id===pad);
  assert(p&&f,'Missing mechanical pin '+id+' / '+pad);
  assert(Math.abs(p.x+17.96-f.x)<0.07,'Header X drift at '+id);
  assert(Math.abs(764.58-p.y-f.y)<0.07,'Header Y drift at '+id);
}
// Semantic pin labels are a separate CC0 overlay. The official source itself
// contains no silkscreen text; the overlay is generated from the separately
// verified KiCad symbol-to-pad mapping, never copied from Fritzing.
const annotation=(pin,signal)=>{
  let label=signal.replace(/^~/,'').replace(/^\+/,'');
  if(label.includes('/'))label=label.split('/')[0];
  const top=pin.y<100;
  const x=pin.x+2,y=top?86:671;
  return {tag:'text',attrs:{
    x,y,transform:'rotate('+(top?90:-90)+' '+x+' '+y+')',
    'font-family':'system-ui,Arial,sans-serif',
    'font-size':'12.8','font-weight':'650',fill:'#e5f2f3'
  },text:label};
};
for(const [id,pad] of Object.entries(map)){
  const pin=board.pins.find(p=>p.id===id),reference=footprint.pins.find(p=>p.id===pad);
  art.push(annotation(pin,reference.signal));
}
provenance.annotation={
  source:'Circuit Atlas functional pin labels',
  author:'Circuit Atlas contributors',
  license:'CC0-1.0',
  scope:'32 overlay labels derived from KiCad signal names; not Arduino factory silkscreen'
};
if(process.argv.includes('--check')){
  assert.deepStrictEqual(board.art,art);
  assert.deepStrictEqual(board.artwork,provenance);
  assert.equal(board.render,'arduino-official-vector');
  console.log('Verified official Arduino art: 202 native shapes + 32 CC0 pin labels, 32 KiCad-checked headers, 44 legacy connectors.');
}else{
  board.art=art;
  board.artwork=provenance;
  board.render='arduino-official-vector';
  board.subtitle='Arduino official vector · 44 connectors · CC BY-SA 4.0';
  fs.writeFileSync(file,JSON.stringify(registry,null,2)+'\n');
  console.log('Regenerated official Uno R3 board artwork.');
}
