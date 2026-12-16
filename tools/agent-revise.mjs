#!/usr/bin/env node
/* Agent-authored, transactional edits of registered contacts and components.
 * Examples:
 * node tools/agent-revise.mjs revise input.project.json edits.json --output revised.project.json --audit revised.audit.json
 * node tools/agent-revise.mjs revise input.json edits.json --archive --output revised.project.json
 *
 * Never infer physical jumpers, voltages, or kit pin assignments from proximity.
 */
import {readFileSync,writeFileSync,mkdtempSync,rmSync,statSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
const require=createRequire(import.meta.url);
const Revision=require('../agent-revision.js');
const Project=require('../portable-project.js');
const registry=JSON.parse(readFileSync(new URL('../registry/components.json',import.meta.url),'utf8'));
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function load(path,maxSize){
  if(statSync(path).size>maxSize)throw Error('Input file exceeds bounded size: '+path);
  return JSON.parse(readFileSync(path,'utf8'));
}
function option(args,name){
  const at=args.indexOf(name);
  if(at<0)return null;
  if(!args[at+1]||args[at+1].startsWith('--'))throw Error(name+' needs a path');
  return args.splice(at,2)[1];
}
function runPython(command,diagram){
  const dir=mkdtempSync(join(tmpdir(),'ca-agent-revision-'));
  try{
    const file=join(dir,'diagram.json');
    writeFileSync(file,JSON.stringify(diagram));
    const run=spawnSync('python3',[new URL('./circuit_atlas.py',import.meta.url).pathname,command,file],
      {encoding:'utf8',maxBuffer:3*1024*1024});
    if(run.error)throw Error('Python validator unavailable: '+run.error.message);
    if(command==='validate'&&run.status!==0)
      throw Error('Structural validation failed: '+(run.stderr||run.stdout).trim());
    if(command==='analyze'){
      if(![0,1].includes(run.status))throw Error('Electrical analyzer failed: '+(run.stderr||run.stdout).trim());
      const issues=JSON.parse(run.stdout);
      if(!Array.isArray(issues))throw Error('Unexpected electrical analyzer result');
      return issues;
    }
  }finally{rmSync(dir,{recursive:true,force:true});}
}
try{
  const args=process.argv.slice(2);
  const action=args.shift();
  if(action==='inspect'){
    const sourceFile=args.shift();
    const showAllPins=args.includes('--all-pins');
    if(showAllPins)args.splice(args.indexOf('--all-pins'),1);
    if(!sourceFile||args.length)throw Error('Usage: node tools/agent-revise.mjs inspect project.json [--all-pins]');
    const supplied=load(resolve(sourceFile),10*1024*1024);
    const diagram=Project.isProject(supplied)?Project.unpack(supplied,registry):supplied;
    runPython('validate',diagram);
    const issues=runPython('analyze',diagram);
    process.stdout.write(JSON.stringify({
      sha256:hash(diagram),archive:Project.isProject(supplied),
      sourceReview:diagram.projectEvidence?.reviewStatus||'not provided',
      sourceCount:diagram.projectEvidence?.sources?.length||0,
      components:diagram.components.map(part=>{
        const definition=registry.components[part.type];
        return {id:part.id,type:part.type,label:part.label||'',x:part.x,y:part.y,
          rotation:part.rotation||0,pinCount:definition.pins.length,
          pins:showAllPins?definition.pins:definition.pins.slice(0,12),
          pinsTruncated:!showAllPins&&definition.pins.length>12,
          conductiveNets:definition.nets||[],
          artwork:definition.artwork||null};
      }),connections:diagram.connections,electricalDiagnostics:issues,
      warning:'SVG coordinates are not automatically physical jumper coordinates. Review source, polarity, current and hardware revision before assembly.'
    },null,2)+'\n');
    process.exit(0);
  }
  if(action!=='revise')throw Error('Expected inspect or revise command');
  const sourceFile=args.shift(),planFile=args.shift();
  const output=option(args,'--output');
  const auditFile=option(args,'--audit');
  const makeArchive=args.includes('--archive');
  const allowErrors=args.includes('--allow-electrical-errors');
  for(const flag of ['--archive','--allow-electrical-errors']){
    const at=args.indexOf(flag);if(at>=0)args.splice(at,1);
  }
  if(!sourceFile||!planFile||args.length)
    throw Error('Usage: node tools/agent-revise.mjs revise input.json edits.json [--archive] [--output revised.json] [--audit changes.json] [--allow-electrical-errors]');
  const sourcePath=resolve(sourceFile),planPath=resolve(planFile);
  const files=[sourcePath,planPath];
  if(output)files.push(resolve(output));
  if(auditFile)files.push(resolve(auditFile));
  if(new Set(files).size!==files.length)throw Error('Source, plan, output and audit must be different files');
  if(output&&existsSync(resolve(output)))throw Error('Refusing to overwrite an existing revised project');
  if(auditFile&&existsSync(resolve(auditFile)))throw Error('Refusing to overwrite an existing revision audit');
  const supplied=load(sourcePath,10*1024*1024);
  const wasArchive=Project.isProject(supplied);
  const before=wasArchive?Project.unpack(supplied,registry):supplied;
  runPython('validate',before);
  const beforeIssues=runPython('analyze',before);
  const oldHash=hash(before);
  const plan=load(planPath,128*1024);
  if(!Array.isArray(plan)&&
     (typeof plan!=='object'||plan===null||Array.isArray(plan.operations)===false||
      Object.keys(plan).some(k=>!['expectedSha256','operations'].includes(k))))
    throw Error('Revision plan must contain only expectedSha256 and operations');
  if(plan.expectedSha256!==undefined&&plan.expectedSha256!==oldHash)
    throw Error('Stale revision: expectedSha256 does not match input document');
  const result=Revision.apply(before,plan,registry);
  const after=result.diagram;
  const receipt={
    previousSha256:oldHash,
    actionCount:result.changes.length,
    changes:result.changes,
    warning:'Explicit endpoints describe electrical graph edges, NOT a verified physical jumper layout or electrical safety.'
  };
  const history=Array.isArray(before.agentRevisions)?before.agentRevisions.slice(-3):[];
  after.agentRevisions=[...history,receipt];
  runPython('validate',after);
  const afterIssues=runPython('analyze',after);
  const signature=issue=>JSON.stringify([issue.code,issue.message,issue.severity]);
  const oldErrors=new Set(beforeIssues.filter(x=>x.severity==='error').map(signature));
  const newErrors=afterIssues.filter(x=>x.severity==='error'&&!oldErrors.has(signature(x)));
  if(newErrors.length&&!allowErrors)
    throw Error('New electrical errors would be introduced: '+JSON.stringify(newErrors)+'. Rejected. --allow-electrical-errors explicitly acknowledges unresolved risk, not safety.');
  const outcome=wasArchive||makeArchive?
    Project.pack(after,registry,{title:wasArchive?supplied.title:'Agent-revised Circuit Atlas project'}):after;
  if(Project.isProject(outcome)){
    const roundtrip=Project.unpack(outcome,registry);
    runPython('validate',roundtrip);
    if(hash(roundtrip)!==hash(after))throw Error('Project archive failed exact model round-trip');
  }
  const audit={
    beforeSha256:oldHash,afterSha256:hash(after),
    componentCount:after.components.length,connectionCount:after.connections.length,
    actions:result.changes,sourceReview:after.projectEvidence?.reviewStatus||'not provided',
    electricalBefore:beforeIssues,electricalAfter:afterIssues,
    newElectricalErrors:newErrors,
    safety:'No wiring safety, physical placement, FM pad assignment or source authenticity is certified.',
    archive:Project.isProject(outcome)
  };
  // Both destinations are exclusive-create, never silent overwrites.
  // If the second write fails, undo only files created in this invocation.
  const created=[];
  try{
    if(output){writeFileSync(resolve(output),JSON.stringify(outcome,null,2)+'\n',{flag:'wx'});created.push(resolve(output));}
    else process.stdout.write(JSON.stringify(outcome,null,2)+'\n');
    if(auditFile){writeFileSync(resolve(auditFile),JSON.stringify(audit,null,2)+'\n',{flag:'wx'});created.push(resolve(auditFile));}
  }catch(error){
    for(const file of created)rmSync(file,{force:true});
    throw error;
  }
  process.stderr.write('Applied '+audit.actions.length+' explicit operations; '+audit.componentCount+
    ' parts, '+audit.connectionCount+' electrical connections; '+audit.electricalAfter.length+
    ' diagnostic findings. '+(output?resolve(output):'stdout')+'\n');
}catch(error){console.error('Circuit Atlas agent revision: '+error.message);process.exitCode=1;}
