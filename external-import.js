'use strict';
/* Loss-conscious import of KiCad .kicad_pcb board pad connectivity.
 * Copyright 2026 Circuit Atlas contributors, MIT.
 * No foreign board artwork, tracks, or libraries are copied. Unknown footprints
 * fail closed rather than being silently substituted with plausible-looking art.
 */
(function(root){
  const SCALE=14, MAX_SOURCE=2_000_000, MAX_PARTS=180;
  class BoardImportError extends Error{
    constructor(message){super(message);this.name='BoardImportError';}
  }
  const fail=message=>{throw new BoardImportError(message);};
  const children=(e,key)=>(e||[]).slice(1).filter(v=>Array.isArray(v)&&v[0]===key);
  const child=(e,key)=>children(e,key)[0];
  function read(source){
    if(typeof source!=='string'||!source.length||source.length>MAX_SOURCE)
      fail('KiCad board must be nonempty and at most 2 MB.');
    const token=/"(?:\\.|[^"\\])*"|[()]|[^\s()"]+/g;
    const stack=[],roots=[];let last=0,count=0,match;
    while((match=token.exec(source))){
      if(/\S/.test(source.slice(last,match.index)))fail('Invalid KiCad character near offset '+last);
      last=token.lastIndex;
      if(++count>350000)fail('KiCad board has too many tokens.');
      const t=match[0];
      if(t==='('){
        const e=[];
        if(stack.length)stack[stack.length-1].push(e);else roots.push(e);
        stack.push(e);
        if(stack.length>85)fail('KiCad nesting exceeds the safe limit.');
      }else if(t===')'){
        if(!stack.length)fail('Unexpected KiCad closing parenthesis.');
        stack.pop();
      }else{
        if(!stack.length)fail('Text outside KiCad board.');
        if(t[0]==='"'){
          try{stack[stack.length-1].push(JSON.parse(t));}
          catch{fail('Malformed quoted string in KiCad board.');}
        }else stack[stack.length-1].push(t);
      }
    }
    if(/\S/.test(source.slice(last))||stack.length||roots.length!==1||
      roots[0][0]!=='kicad_pcb')fail('Expected a single complete KiCad .kicad_pcb board.');
    return roots[0];
  }
  function num(v,what){
    const n=Number(v);
    if(v===undefined||v===''||!Number.isFinite(n)||Math.abs(n)>100000)
      fail('Invalid '+what+'.');
    return n;
  }
  function point(e,what){
    if(!e||e.length<3)fail('Missing '+what+'.');
    return {x:num(e[1],what+' x'),y:num(e[2],what+' y')};
  }
  const round=n=>Math.round(n*1000)/1000;
  function normAngle(raw){
    const a=num(raw===undefined?0:raw,'footprint rotation');
    const normalized=((a%360)+360)%360;
    const nearest=Math.round(normalized/90)*90;
    if(Math.abs(normalized-nearest)>0.00001)
      fail('Only 0°, 90°, 180° and 270° KiCad footprint rotations can be imported safely.');
    return (360-nearest%360)%360;
  }
  function localPoint(pin,part){
    const w=part.size.w,h=part.size.h;
    switch(part.rotation){
      case 90:return {x:h-pin.y,y:pin.x};
      case 180:return {x:w-pin.x,y:h-pin.y};
      case 270:return {x:pin.y,y:w-pin.x};
      default:return {x:pin.x,y:pin.y};
    }
  }
  function footprintMap(registry){
    if(!registry||!registry.components)fail('Circuit Atlas registry is unavailable.');
    const out=new Map();
    for(const [id,d] of Object.entries(registry.components)){
      if(d.artwork?.representation!=='pcb-footprint')continue;
      const url=d.artwork.sourceUrl||'';
      const hit=decodeURIComponent(url).match(/([^/?#]+)\.kicad_mod(?:[?#]|$)/i);
      if(hit&&!out.has(hit[1]))out.set(hit[1],{id,definition:d});
    }
    return out;
  }
  function fromKiCadBoard(source,registry,options={}){
    const rootExpr=read(source);
    const known=footprintMap(registry),items=children(rootExpr,'footprint');
    if(!items.length)fail('This KiCad board contains no supported footprint placements.');
    if(items.length>MAX_PARTS)fail('Only boards with up to '+MAX_PARTS+' footprints can be imported.');
    const declared=new Map();
    for(const e of children(rootExpr,'net')){
      const id=String(e[1]),name=String(e[2]||'');
      if(!/^\d+$/.test(id)||declared.has(id)||name.length>250)
        fail('Duplicate or malformed KiCad net declaration '+id+'.');
      declared.set(id,name);
    }
    const components=[],netPins=new Map(),refs=new Set(),original=[];
    const unsupported=new Set();
    for(const f of items){
      const sourceFootprint=String(f[1]||'');
      const stem=sourceFootprint.split(':').pop();
      const matched=known.get(stem);
      if(!matched){unsupported.add(sourceFootprint.slice(0,150));continue;}
      const layer=String(child(f,'layer')?.[1]||'');
      if(layer!=='F.Cu')
        fail('Back-side or unspecified-layer footprint '+sourceFootprint+' needs a mirrored representation.');
      const at=child(f,'at'),xy=point(at,'footprint position');
      const rotation=normAngle(at[3]);
      const prop=(key)=>{
        const p=children(f,'property').find(v=>v[1]===key);
        const old=children(f,'fp_text').find(v=>v[1]===key.toLowerCase());
        return String(p?.[2]??old?.[2]??'');
      };
      const ref=prop('Reference');
      const value=prop('Value').slice(0,120);
      if(!ref||ref.length>80||refs.has(ref))fail('Missing, duplicated or overlong KiCad reference: '+ref);
      refs.add(ref);
      const id='pcb-'+ref.replace(/[^a-zA-Z0-9_-]/g,'_');
      if(components.some(c=>c.id===id))fail('References collide after normalization: '+ref);
      const d=matched.definition;
      const knownPads=new Map(d.pins.map(p=>[String(p.id),p]));
      const pads=children(f,'pad');
      if(pads.length!==knownPads.size)
        fail(ref+': '+pads.length+' board pads but '+knownPads.size+' registered pads; artwork may not match.');
      const observed=new Set(),placed=[];
      for(const p of pads){
        const pad=String(p[1]??'');
        const q=knownPads.get(pad);
        if(!q||observed.has(pad))fail(ref+': unknown or repeated pad '+pad+'.');
        observed.add(pad);
        const pt=point(child(p,'at'),ref+' pad '+pad);
        const a=((360-rotation)%360)*Math.PI/180;
        const target={x:(xy.x+pt.x*Math.cos(a)+pt.y*Math.sin(a))*SCALE,
                      y:(xy.y-pt.x*Math.sin(a)+pt.y*Math.cos(a))*SCALE};
        const origin=localPoint(q,{rotation,size:d.size});
        placed.push({pad,target,x:target.x-origin.x,y:target.y-origin.y});
        const netNode=child(p,'net');
        if(netNode){
          const net=String(netNode[1]??'');
          if(!/^\d+$/.test(net))fail(ref+': invalid pad net number '+net);
          if(net!=='0'){
            if(!declared.has(net))fail(ref+': net '+net+' is not declared at board level.');
            if(netNode.length>2&&String(netNode[2])!==declared.get(net))
              fail(ref+': pad '+pad+' disagrees with declared net '+net+'.');
            if(!netPins.has(net))netPins.set(net,[]);
            netPins.get(net).push({component:id,pin:pad,x:target.x,y:target.y});
          }
        }
      }
      const centerX=placed.reduce((sum,p)=>sum+p.x,0)/placed.length;
      const centerY=placed.reduce((sum,p)=>sum+p.y,0)/placed.length;
      // Detect a same-name footprint altered on a third-party board. We can
      // trust neither its pad-number semantics nor its visual representation.
      if(placed.some(p=>Math.hypot(p.x-centerX,p.y-centerY)>0.38))
        fail(ref+': physical pad placement differs from pinned '+stem+
          ' artwork; import refused instead of silently relocating connections.');
      components.push({id,type:matched.id,x:round(centerX),y:round(centerY),
        ...(rotation?{rotation}:{}),label:ref});
      original.push({id,reference:ref,value,sourceFootprint,registryType:matched.id});
    }
    if(unsupported.size)fail('No registered, licensed artwork for '+unsupported.size+
      ' KiCad footprint type(s): '+[...unsupported].slice(0,5).join(', ')+
      '. No components were imported. Add verified registry sources first.');
    if(!components.length)fail('No registered KiCad footprints found.');
    const minX=Math.min(...components.map(c=>c.x)),minY=Math.min(...components.map(c=>c.y));
    const dx=round(80-minX),dy=round(80-minY);
    for(const c of components){c.x=round(c.x+dx);c.y=round(c.y+dy);}
    const wires=[],netSummary=[];
    for(const [net,points] of [...netPins].sort((a,b)=>Number(a[0])-Number(b[0]))){
      const pts=[...points].sort((a,b)=>
        a.component.localeCompare(b.component)||a.pin.localeCompare(b.pin));
      // A minimum-length spanning tree gives a readable diagram but must
      // NEVER be mistaken for the original physical PCB copper traces.
      const linked=[pts[0]],remaining=pts.slice(1);
      while(remaining.length){
        let best=null;
        for(let i=0;i<linked.length;i++)for(let j=0;j<remaining.length;j++){
          const a=linked[i],b=remaining[j],dist=Math.hypot(a.x-b.x,a.y-b.y);
          const tie=a.component+'/'+a.pin+'/'+b.component+'/'+b.pin;
          if(!best||dist<best.dist-1e-7||
             (Math.abs(dist-best.dist)<1e-7&&tie<best.tie))best={i,j,dist,tie};
        }
        const a=linked[best.i],b=remaining.splice(best.j,1)[0];
        wires.push({from:{component:a.component,pin:a.pin},
                    to:{component:b.component,pin:b.pin},color:'#63899a'});
        linked.push(b);
      }
      netSummary.push({id:net,name:declared.get(net),
        pins:pts.map(p=>({component:p.component,pin:p.pin}))});
    }
    const filename=String(options.filename||'unnamed.kicad_pcb').split(/[/\\]/).pop().slice(0,160);
    return {
      version:1,components,connections:wires,
      sourceImport:{
        format:'KiCad .kicad_pcb',
        filename,
        importer:'Circuit Atlas board import v1',
        scale:'14 vector units per mm; registered footprint pads checked against board placement',
        sourceArt:'Only Circuit Atlas pinned/licensed registry artwork; no KiCad board graphics copied',
        wiring:'Net connectivity retained; drawn connections are a minimum spanning tree, NOT original copper traces',
        parts:original,
        nets:netSummary
      }
    };
  }
  const api={fromKiCadBoard,BoardImportError};
  root.CircuitExternalImport=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
