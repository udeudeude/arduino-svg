'use strict';
/* Optional pinned KiCad footprints; no untrusted SVG or external runtime resources. */
globalThis.CircuitKiCadPack=(()=>{
  const REV='7ebfa6b23cc292a56f751b7b5f4a0e12eeef69dd';
  const CACHE_KEY='circuit-atlas-kicad-optional-v1';
  const SCALE=14, MARGIN=16;
  const round=n=>Math.round((n+Number.EPSILON)*1000)/1000;
  const children=(e,k)=>e.slice(1).filter(x=>Array.isArray(x)&&x[0]===k);
  const child=(e,k)=>children(e,k)[0]||null;
  const numbers=(e,n=2)=>{
    if(!e||e.length<n+1)throw Error('Missing KiCad coordinates');
    const values=e.slice(1,n+1).map(Number);
    if(values.some(v=>!Number.isFinite(v)))throw Error('Non-finite KiCad geometry');
    return values;
  };
  function parse(source){
    if(typeof source!=='string'||source.length>250000)throw Error('Footprint source exceeds size limit');
    const tokens=source.match(/"(?:\\.|[^"\\])*"|[()]|[^\s()"]+/g)||[];
    if(tokens.length>70000)throw Error('Too many KiCad tokens');
    const roots=[],stack=[];
    for(const t of tokens){
      if(t==='('){
        const e=[];if(stack.length)stack[stack.length-1].push(e);else roots.push(e);
        stack.push(e);if(stack.length>100)throw Error('Footprint nesting too deep');
      }else if(t===')'){
        if(!stack.length)throw Error('Unbalanced KiCad closing parenthesis');
        stack.pop();
      }else{
        if(!stack.length)throw Error('KiCad token outside footprint');
        stack[stack.length-1].push(t[0]==='"'?JSON.parse(t):t);
      }
    }
    if(stack.length||roots.length!==1||!['module','footprint'].includes(roots[0][0]))
      throw Error('Invalid KiCad footprint syntax');
    return roots[0];
  }
  const rect=(x,y,width,height,rx=0,more={})=>({tag:'rect',
    attrs:{x:round(x),y:round(y),width:round(width),height:round(height),rx:round(rx),...more}});
  function convert(source,entry,manifest){
    const root=parse(source), geometry=[], pads=[], bounds=[];
    const point=(x,y)=>{if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Invalid geometry');bounds.push([x,y]);};
    for(const item of root.slice(1)){
      if(!Array.isArray(item)||!item.length)continue;
      const kind=item[0],layer=child(item,'layer')?.[1];
      if(['fp_line','fp_rect','fp_circle','fp_arc','fp_poly'].includes(kind)){
        if(layer&&layer!=='F.SilkS'&&layer!=='F.Fab')continue;
        const color=layer==='F.SilkS'?'#263945':'#70818a';
        if(kind==='fp_line'||kind==='fp_rect'){
          const a=numbers(child(item,'start')),b=numbers(child(item,'end'));
          point(...a);point(...b);geometry.push({kind,a,b,color});
        }else if(kind==='fp_circle'){
          const a=numbers(child(item,'center')),b=numbers(child(item,'end'));
          const radius=Math.hypot(a[0]-b[0],a[1]-b[1]);
          point(a[0]-radius,a[1]-radius);point(a[0]+radius,a[1]+radius);
          geometry.push({kind,a,radius,color});
        }else if(kind==='fp_arc'){
          const a=numbers(child(item,'start')),b=numbers(child(item,'end'));
          const angle=Number(child(item,'angle')?.[1]);
          if(!Number.isFinite(angle))continue;
          const radius=Math.hypot(a[0]-b[0],a[1]-b[1]),theta=angle*Math.PI/180;
          const dx=b[0]-a[0],dy=b[1]-a[1];
          const end=[a[0]+dx*Math.cos(theta)-dy*Math.sin(theta),
                     a[1]+dx*Math.sin(theta)+dy*Math.cos(theta)];
          point(a[0]-radius,a[1]-radius);point(a[0]+radius,a[1]+radius);
          geometry.push({kind,b,end,radius,angle,color});
        }
      }else if(kind==='pad'){
        if(item.length<4)continue;
        const layers=child(item,'layers')?.slice(1)||[];
        if(!layers.includes('F.Cu')&&!layers.includes('*.Cu'))continue;
        const id=String(item[1]),type=String(item[2]),shape=String(item[3]);
        if(!id||!['rect','oval','circle','roundrect'].includes(shape))
          throw Error('Unsupported KiCad copper pad');
        const atNode=child(item,'at'),at=numbers(atNode),size=numbers(child(item,'size'));
        const [w,h]=size;
        if(w<=0||h<=0||(atNode.length>3&&Number(atNode[3])!==0))
          throw Error('Invalid or rotated KiCad pad; manual review required');
        point(at[0]-w/2,at[1]-h/2);point(at[0]+w/2,at[1]+h/2);
        const drill=Number(child(item,'drill')?.[1]||0);
        const ratio=Number(child(item,'roundrect_rratio')?.[1]||0.23);
        if(!Number.isFinite(drill)||drill<0||!Number.isFinite(ratio)||ratio<0||ratio>0.5)
          throw Error('Invalid pad dimensions');
        pads.push({id,type,shape,at,w,h,drill,ratio});
        if(pads.length>512)throw Error('Excessive copper pads');
      }
    }
    if(!pads.length||!bounds.length)throw Error('No physical pads');
    const ids=new Set();
    if(pads.some(p=>ids.has(p.id)||!ids.add(p.id)))
      throw Error('Repeated copper pad identifiers require a multi-pad mapping');
    const minx=Math.min(...bounds.map(p=>p[0])),maxx=Math.max(...bounds.map(p=>p[0]));
    const miny=Math.min(...bounds.map(p=>p[1])),maxy=Math.max(...bounds.map(p=>p[1]));
    const xx=x=>round(MARGIN+(x-minx)*SCALE),yy=y=>round(MARGIN+(y-miny)*SCALE);
    const size={w:round((maxx-minx)*SCALE+2*MARGIN),h:round((maxy-miny)*SCALE+2*MARGIN)};
    const art=[rect(1,1,size.w-2,size.h-2,8,{fill:'#f1f5f4',stroke:'#c4d3d4','stroke-width':1})];
    for(const g of geometry){
      if(g.kind==='fp_line')art.push({tag:'line',attrs:{x1:xx(g.a[0]),y1:yy(g.a[1]),
        x2:xx(g.b[0]),y2:yy(g.b[1]),stroke:g.color,'stroke-width':1.9,'stroke-linecap':'round'}});
      else if(g.kind==='fp_rect')art.push(rect(xx(Math.min(g.a[0],g.b[0])),yy(Math.min(g.a[1],g.b[1])),
        Math.abs(g.b[0]-g.a[0])*SCALE,Math.abs(g.b[1]-g.a[1])*SCALE,0,
        {fill:'none',stroke:g.color,'stroke-width':1.9}));
      else if(g.kind==='fp_circle')art.push({tag:'circle',attrs:{
        cx:xx(g.a[0]),cy:yy(g.a[1]),r:round(g.radius*SCALE),fill:'none',stroke:g.color,'stroke-width':1.9}});
      else if(g.kind==='fp_arc'&&g.radius>0&&g.angle!==0)art.push({tag:'path',attrs:{
        d:'M '+xx(g.b[0])+' '+yy(g.b[1])+' A '+(g.radius*SCALE).toFixed(3)+' '+(g.radius*SCALE).toFixed(3)+' 0 '+(Math.abs(g.angle)>180?1:0)+' '+(g.angle>0?1:0)+' '+xx(g.end[0])+' '+yy(g.end[1]),
        fill:'none',stroke:g.color,'stroke-width':1.9}});
    }
    const pins=[];
    for(const p of pads){
      const x=xx(p.at[0]),y=yy(p.at[1]),w=p.w*SCALE,h=p.h*SCALE;
      pins.push({id:p.id,x,y,role:'passive'});
      if(p.shape==='circle')art.push({tag:'circle',attrs:{
        cx:x,cy:y,r:round(w/2),fill:'#e5b66d',stroke:'#926b34','stroke-width':1.1}});
      else art.push(rect(x-w/2,y-h/2,w,h,p.shape==='oval'?Math.min(w,h)/2:
        p.shape==='roundrect'?Math.min(w,h)*p.ratio:1.5,
        {fill:'#e5b66d',stroke:'#926b34','stroke-width':1.1}));
      if(p.drill&&['thru_hole','np_thru_hole'].includes(p.type))
        art.push({tag:'circle',attrs:{cx:x,cy:y,r:round(p.drill*SCALE/2),
          fill:'#334955',stroke:'#132e39','stroke-width':0.6}});
    }
    pins.sort((a,b)=>Number(a.id)-Number(b.id));
    return {
      name:entry.name,category:entry.category,
      subtitle:'Physical KiCad land pattern · 14 SVG units/mm; not an assembled component',
      size,render:'kicad-footprint',pinDisplay:'none',
      artwork:{source:manifest.source,sourceUrl:entry.sourceUrl,revision:manifest.revision,
        author:manifest.attribution,license:manifest.license,
        accuracy:'Pad centers and footprint outlines scaled from pinned KiCad source at 14 SVG units/mm; not a populated component.',
        representation:'pcb-footprint',sourceBlobSha:entry.sha},
      pins,art
    };
  }
  async function gitSha(source){
    if(!globalThis.crypto?.subtle)throw Error('Web Crypto unavailable for source verification');
    const bytes=new TextEncoder().encode(source);
    const head=new TextEncoder().encode('blob '+bytes.length+'\0');
    const complete=new Uint8Array(head.length+bytes.length);
    complete.set(head);complete.set(bytes,head.length);
    const digest=await crypto.subtle.digest('SHA-1',complete);
    return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
  }
  const cacheRead=()=>{
    try{return JSON.parse(localStorage.getItem(CACHE_KEY)||'null')||{};}catch{return {};}
  };
  async function load(registry){
    const cache=cacheRead();
    let manifest;
    try{
      const res=await fetch('./registry/optional-kicad.json');
      if(!res.ok)throw Error('HTTP '+res.status);
      manifest=await res.json();
    }catch{
      manifest=cache.manifest;
      if(!manifest)throw Error('Optional footprint catalog is unavailable and not cached');
    }
    if(manifest?.schemaVersion!==1||manifest.revision!==REV||manifest.license!=='CC-BY-SA-4.0'||
       !Array.isArray(manifest.parts)||manifest.parts.length>150)
      throw Error('Unrecognized optional footprint manifest');
    const staged={},sources={};
    for(const entry of manifest.parts){
      if(!/^[a-z0-9-]+$/.test(entry.id)||!/^[-_A-Za-z0-9.]+$/.test(entry.stem)||
         !/^[0-9a-f]{40}$/.test(entry.sha)||entry.localPath!=='sources/kicad/extra/'+entry.stem+'.kicad_mod'||
         registry.components[entry.id]||staged[entry.id])
        throw Error('Invalid or conflicting optional footprint identifier');
      let source=null;
      try{
        const res=await fetch('./'+entry.localPath);
        if(!res.ok)throw Error('HTTP '+res.status);
        source=await res.text();
      }catch{
        source=cache.sources?.[entry.sha];
        if(!source)throw Error('Footprint source unavailable: '+entry.name);
      }
      if(await gitSha(source)!==entry.sha)throw Error('Source digest mismatch: '+entry.name);
      const definition=convert(source,entry,manifest);
      staged[entry.id]=definition;
      sources[entry.sha]=source;
    }
    Object.assign(registry.components,staged);
    try{localStorage.setItem(CACHE_KEY,JSON.stringify({manifest,sources}));}catch{}
    return Object.keys(staged).length;
  }
  return {convert,parse,load};
})();
