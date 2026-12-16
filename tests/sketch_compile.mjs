import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,chmodSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

const require=createRequire(import.meta.url);
const {compose}=require('../compose.js');
const registry=JSON.parse(readFileSync(new URL('../registry/components.json',import.meta.url),'utf8'));
const scratch=mkdtempSync(join(tmpdir(),'atlas-sketch-compile-test-'));
try{
  const bin=join(scratch,'bin');
  mkdirSync(bin);
  const compiler=join(bin,'arduino-cli'),trace=join(scratch,'invocations');
  writeFileSync(compiler,[
    '#!/bin/sh',
    'test "$1" = "compile" || exit 91',
    'test "$2" = "--fqbn" || exit 92',
    'case "$3" in arduino:avr:uno|arduino:avr:nano) ;; *) exit 93 ;; esac',
    'test -f "$4/CircuitAtlas.ino" || exit 94',
    'grep -q "void setup()" "$4/CircuitAtlas.ino" || exit 95',
    'printf "%s\\n" "$3" >> "$ATLAS_TRACE_FILE"',
    'if test "$ATLAS_FORCE_FAIL" = "1"; then echo "deliberate mock compilation failure" >&2; exit 42; fi',
    'exit 0',
    ''
  ].join('\n'));
  chmodSync(compiler,0o755);
  const env={...process.env,PATH:bin+':'+process.env.PATH,ATLAS_TRACE_FILE:trace};
  const run=(args,envOverride={})=>spawnSync(process.execPath,['tools/sketch.mjs',...args],{
    encoding:'utf8',env:{...env,...envOverride}
  });
  for(const [name,prompt,fqbn] of [
    ['uno','Uno with 2 LEDs on D3 and D5 and a button on D2','arduino:avr:uno'],
    ['nano','Arduino Nano with three LEDs on pins D3, D5 and D6','arduino:avr:nano']
  ]){
    const circuit=join(scratch,name+'.json'),ino=join(scratch,name+'.ino');
    writeFileSync(circuit,JSON.stringify(compose(prompt,registry).diagram));
    const built=run([circuit,'--output',ino,'--compile']);
    assert.equal(built.status,0,name+': '+built.stderr);
    const result=JSON.parse(built.stdout);
    assert.equal(result.compilation.ok,true);
    assert.equal(result.compilation.fqbn,fqbn);
    assert.equal(result.compilation.exitCode,0);
    assert(existsSync(ino));
    const checked=run([circuit,'--check',ino,'--compile']);
    assert.equal(checked.status,0,name+': '+checked.stderr);
    assert.equal(JSON.parse(checked.stdout).compilation.ok,true);
    // A compiler failure must not replace the user's previous output.
    const before=readFileSync(ino,'utf8');
    const refused=run([circuit,'--output',ino,'--compile'],{ATLAS_FORCE_FAIL:'1'});
    assert.equal(refused.status,1);
    assert.match(refused.stderr,/deliberate mock compilation failure/);
    assert.equal(readFileSync(ino,'utf8'),before);
  }
  const listed=readFileSync(trace,'utf8').trim().split('\n');
  assert.deepEqual(listed,[
    'arduino:avr:uno','arduino:avr:uno','arduino:avr:uno',
    'arduino:avr:nano','arduino:avr:nano','arduino:avr:nano'
  ]);
  const nanoCircuit=join(scratch,'nano.json');
  const badSource=join(scratch,'bad.ino');
  const nanoCode=readFileSync(join(scratch,'nano.ino'),'utf8');
  writeFileSync(badSource,nanoCode.replace('LED_PIN_1 = 3','LED_PIN_1 = 13'));
  const refused=run([nanoCircuit,'--check',badSource,'--compile']);
  assert.equal(refused.status,1);
  assert.match(refused.stdout,/Missing pinMode for wired D3/);
  assert.equal(readFileSync(trace,'utf8').trim().split('\n').length,6,
    'A failed static pin audit must never call the compiler');
  const missingTool=run([nanoCircuit,'--compile'],{PATH:'/a/nonexistent/path'});
  assert.equal(missingTool.status,2);
  assert.match(missingTool.stderr,/Arduino compilation unavailable/);
  const normal=run([nanoCircuit]);
  assert.equal(normal.status,0,'Existing no-compile workflow must remain supported');
  assert.equal(JSON.parse(normal.stdout).compilation,undefined);
  console.log('Firmware: mock toolchain FQBN, source audit gate, pre-write compilation, failure safety and backwards compatibility passed.');
}finally{
  rmSync(scratch,{recursive:true,force:true});
}
