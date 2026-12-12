#!/usr/bin/env node
/* Headless circuit layout, using the same deterministic engine as the editor.
 * Reads plain Circuit Atlas JSON; stdout includes an explainable report and
 * an importable diagram. --output writes only the editor-ready diagram.
 */
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const {arrange}=require('../auto-layout.js');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2);
const outIndex=args.indexOf('--output');
const output=outIndex>=0?args[outIndex+1]:null;
if(outIndex>=0)args.splice(outIndex,2);
if(args.length!==1 || (outIndex>=0&&!output)){
  console.error('Usage: node tools/arrange.mjs DIAGRAM.json [--output arranged.json]');
  process.exit(2);
}
try {
  const registry=JSON.parse(readFileSync(join(root,'registry/components.json'),'utf8'));
  const diagram=JSON.parse(readFileSync(args[0],'utf8'));
  const plan=arrange(diagram,registry);
  const updated={...diagram,components:plan.components};
  if(output){
    writeFileSync(output,JSON.stringify(updated,null,2)+'\n');
    console.error((plan.changed?'Arranged':'Left unchanged')+'; saved '+output);
  }else{
    process.stdout.write(JSON.stringify({
      format:'circuit-atlas/layout-result',version:1,changed:plan.changed,
      reason:plan.reason,anchor:plan.anchor,before:plan.before,after:plan.after,
      diagram:updated
    },null,2)+'\n');
  }
}catch(error){console.error('Layout failed: '+error.message);process.exit(1);}
