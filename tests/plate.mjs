import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInThisContext} from 'node:vm';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
runInThisContext(readFileSync(root+'/plate.js','utf8'));
const registry={
  components:{
    uno:{artwork:{author:'Arduino documentation contributors',license:'CC-BY-SA-4.0'}},
    led:{artwork:{author:'Circuit Atlas contributors',license:'CC0-1.0'}},
    sensor:{artwork:{source:'Unknown vendor component'}}
  }
};
const diagram={components:[
  {id:'a',type:'uno'}, {id:'b',type:'led'}, {id:'c',type:'led'},
  {id:'d',type:'sensor'}
],connections:[{},{}]};
const bounds={x:-40,y:25,w:280,h:230};
const result=CircuitPlate.layout(bounds,diagram,registry);
assert(result.page.w>bounds.w && result.page.h>bounds.h);
assert(result.page.y<bounds.y);
assert.equal(result.diagramBounds.x,bounds.x);
assert.equal(result.creditLines.length>=3,true);
assert(result.creditLines.join(' ').includes('Arduino documentation contributors'));
assert(result.creditLines.join(' ').includes('License not recorded'));
assert(result.art.some(s=>s.tag==='text'&&s.text.includes('4 components  /  2 connections')));
assert(result.art.every(s=>['line','rect','text'].includes(s.tag)));
assert(result.art.every(s=>!('href' in s.attrs)&&!('onload' in s.attrs)));
const h=result.art.filter(s=>s.tag==='text'&&s.text==='CIRCUIT STUDY')[0];
assert(h.attrs.y<bounds.y,'Title must not cover physical circuit');
const footer=result.art.find(s=>s.tag==='text'&&s.text==='ARTWORK & RIGHTS');
assert(footer.attrs.y>bounds.y+bounds.h);
const safe=result.art.find(s=>s.tag==='text'&&s.text.startsWith('SELF-CONTAINED'));
assert(safe.attrs.y<=result.page.y+result.page.h);
const credits=CircuitPlate.credits(diagram,registry);
assert.equal(credits.length,3,'Repeated licensed sources should be credited once');
assert(credits.some(s=>s.includes('2 components')));
const tall=CircuitPlate.layout({x:0,y:0,w:280,h:300},
  {components:Array.from({length:60},(_,i)=>({type:'sensor',id:'s'+i})),connections:[]},
  registry);
assert(tall.page.h>300,'Extra credits reserve vertical room');
assert.deepEqual(CircuitPlate.wrap('one two three four five',9),
  ['one two','three','four five']);
const wide=CircuitPlate.layout({x:0,y:0,w:1300,h:750},diagram,registry);
assert(wide.scale>1.5,'Wide boards need scaled, readable print typography');
const wideTitle=wide.art.find(a=>a.tag==='text'&&a.text==='CIRCUIT STUDY');
assert(wideTitle.attrs['font-size']>40,'Large boards need a legible print heading');
assert(wide.art.find(a=>a.tag==='text'&&a.text==='ARTWORK & RIGHTS').attrs.y>750);
assert.throws(()=>CircuitPlate.layout({x:0,y:0,w:0,h:300},diagram,registry));
console.log('Publication plate: editorial geometry, safe vectors, deduplicated source credits and boundary checks passed.');
