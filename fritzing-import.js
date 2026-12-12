'use strict';
/* Conservative, artwork-independent Fritzing sketch importer.
 * Only identities whose connector semantics have been checked against Fritzing
 * part definitions are supported. No Fritzing SVG or custom part is reused.
 */
(function(root){
  const MAX_XML=2_000_000, MAX_PARTS=180;
  const Routing=typeof module!=='undefined'&&module.exports?require('./routing.js'):root.CircuitRouting;
  const Crossings=typeof module!=='undefined'&&module.exports?require('./crossings.js'):root.CircuitCrossings;
  class FritzingImportError extends Error {
    constructor(message){super(message);this.name='FritzingImportError';}
  }
  const fail=message=>{throw new FritzingImportError(message);};
  const child=(node,tag)=>(node.children||[]).find(e=>e.tag===tag);
  const children=(node,tag)=>(node?.children||[]).filter(e=>e.tag===tag);
  const decoded=raw=>{
    const pattern=/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g;
    if(raw.replace(pattern,'').includes('&'))fail('Unsupported or malformed XML entity.');
    return raw.replace(pattern,(_whole,s)=>{
      const standard={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
      if(Object.prototype.hasOwnProperty.call(standard,s))return standard[s];
      const n=s[1]==='x'?parseInt(s.slice(2),16):parseInt(s.slice(1),10);
      if(!Number.isInteger(n)||n<1||n>0x10ffff||n>=0xd800&&n<=0xdfff)
        fail('Invalid XML character reference.');
      return String.fromCodePoint(n);
    });
  };
  function xmlTree(source){
    if(typeof source!=='string'||!source.length||source.length>MAX_XML)
      fail('Fritzing sketch must be nonempty and at most 2 MB.');
    if(/<!\s*(?:DOCTYPE|ENTITY)/i.test(source))fail('DTD and XML entities are not permitted.');
    const stack=[],roots=[];let position=0,count=0,match;
    const tokens=/<[^>]*>|[^<]+/g;
    while((match=tokens.exec(source))){
      if(match.index!==position)fail('Malformed XML near offset '+position+'.');
      position=tokens.lastIndex;
      const token=match[0];
      if(token.startsWith('<?')){
        if(!/^<\?xml\b[^?]*\?>$/i.test(token)||position>250)fail('Unsupported XML processing instruction.');
        continue;
      }
      if(token.startsWith('<!--')){
        if(!/^<!--[^]*-->$/.test(token))fail('Malformed XML comment.');
        continue;
      }
      if(token.startsWith('<!'))fail('Unsupported XML declaration.');
      if(!token.startsWith('<')){
        if(stack.length)stack[stack.length-1].text+=decoded(token);
        else if(token.trim())fail('Text outside Fritzing sketch.');
        continue;
      }
      if(token.startsWith('</')){
        const close=token.match(/^<\/([A-Za-z_][\w:.-]*)\s*>$/);
        if(!close||!stack.length||stack[stack.length-1].tag!==close[1])
          fail('Unmatched XML closing tag.');
        stack.pop();continue;
      }
      const open=token.match(/^<([A-Za-z_][\w:.-]*)([\s\S]*?)>$/);
      if(!open)fail('Malformed XML opening tag.');
      const selfClosing=/\/\s*$/.test(open[2]);
      const remainder=selfClosing?open[2].replace(/\/\s*$/,''):open[2];
      const attrs={},attr=/\s+([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/gy;
      let offset=0,a;
      while(offset<remainder.length){
        if(!remainder.slice(offset).trim())break;
        attr.lastIndex=offset;a=attr.exec(remainder);
        if(!a)fail('Malformed XML attribute in '+open[1]+'.');
        if(Object.prototype.hasOwnProperty.call(attrs,a[1]))fail('Repeated XML attribute '+a[1]+'.');
        attrs[a[1]]=decoded(a[2]===undefined?a[3]:a[2]);
        offset=attr.lastIndex;
      }
      const entry={tag:open[1],attrs,children:[],text:''};
      if(stack.length)stack[stack.length-1].children.push(entry);
      else roots.push(entry);
      if(++count>90000)fail('Excessive Fritzing XML elements.');
      if(!selfClosing){
        stack.push(entry);
        if(stack.length>70)fail('Fritzing XML nesting exceeds limit.');
      }
    }
    if(position!==source.length||stack.length||roots.length!==1||roots[0].tag!=='module')
      fail('Expected a single complete Fritzing module document.');
    if(!roots[0].attrs.fritzingVersion)fail('Fritzing sketch version is missing.');
    return roots[0];
  }
  // Fritzing parts metadata identifies LED connector0 as cathode and 1 as
  // anode. The resistor terminals are interchangeable. Do not infer the pin
  // semantics of any other module ID, including arbitrary custom part names.
  const MAPPINGS={
    '5mmColorLEDModuleID':{type:'led',pins:{connector0:'K',connector1:'A'}},
    'ResistorModuleID':{type:'resistor',pins:{connector0:'1',connector1:'2'}},
    // Source-verified at fritzing-parts commit 27535f2fd02097be9bed229b75aa8e9be282a4a0.
    // pushbutton_4_horizontal.fzp explicitly declares internal buses 0/1 and
    // 2/3. Circuit Atlas shows an electrical TWO-terminal normally-open switch,
    // not a faithful four-leg mechanical footprint.
    '20A9BBEE34_ST':{type:'button',pins:{
      connector0:'1',connector1:'1',connector2:'2',connector3:'2'
    }},
    // Round Pushbutton.fzp (historically titled "Square Pushbutton") has
    // exactly two separate terminals, and no internal contact bus.
    'f75fce820d6290130b78084babcfe946':{type:'button',pins:{
      connector0:'1',connector1:'2'
    }},
    // Verified against fritzing-parts core/arduino_Uno_Rev3(fix).fzp at
    // 27535f2fd02097be9bed229b75aa8e9be282a4a0. Analog, digital,
    // regulated 5V and ground terminals ONLY; reset/VIN/3V3/ICSP/etc
    // are intentionally unsupported until matching Atlas pins exist.
    'arduino_Uno_Rev3(fix)':{type:'uno',pins:{
      connector0:'A0',connector1:'A1',connector2:'A2',connector3:'A3',connector4:'A4',connector5:'A5',connector51:'D8',connector52:'D9',connector53:'D10',connector54:'D11',connector55:'D12',connector56:'D13',connector61:'D0',connector62:'D1',connector63:'D2',connector64:'D3',connector65:'D4',connector66:'D5',connector67:'D6',connector68:'D7',connector40:'5V',connector46:'5V',connector87:'5V',connector44:'GND',connector50:'GND',connector57:'GND',connector88:'GND',connector89:'GND',connector59:'A4',connector60:'A5'
    }},
    // Source: fritzing/fritzing-parts core/Arduino Nano3(fix).fzp at
    // 27535f2fd02097be9bed229b75aa8e9be282a4a0 (2013 Nano Rev3).
    // Map 30 external physical header connectors to the independently
    // licensed Arduino Nano artwork pad numbers. Fritzing's connector55-60
    // are hidden ICSP contacts, not external header holes: reject them.
    'Arduino Nano3(fix)':{type:'nano-populated',pins:{
      connector16:'1',connector17:'2',connector18:'3',connector19:'4',connector20:'5',connector21:'6',connector22:'7',connector23:'8',
      connector24:'9',connector25:'10',connector26:'11',connector27:'12',connector28:'13',connector29:'14',connector30:'15',connector31:'30',
      connector32:'29',connector33:'28',connector34:'27',connector35:'26',connector36:'25',connector37:'24',connector38:'23',connector39:'22',
      connector40:'21',connector41:'20',connector42:'19',connector43:'18',connector44:'17',connector45:'16'
    }}
  };

  // Exact connector inventory of pinned Fritzing halfBreadboard.fzp:
  // rows A-J have 98,99,1..30; four rails W/X/Y/Z have holes 1..29
  // excluding 6/12/18/24. Internal metal is defined in the independent
  // registry's 68 buses, not inferred from adjacent hole names.
  const halfColumns=[98,99,...Array.from({length:30},(_,i)=>i+1)];
  const railColumns=Array.from({length:29},(_,i)=>i+1).filter(n=>n%6!==0);
  const halfHoleIds=[
    ...'ABCDEFGHIJ'.split('').flatMap(r=>halfColumns.map(n=>r+n)),
    ...'WXYZ'.split('').flatMap(r=>railColumns.map(n=>r+n))
  ];
  MAPPINGS.HalfBreadboardModuleID={
    type:'breadboard-half',pins:Object.fromEntries(halfHoleIds.map(id=>[id,id]))
  };

  // Recompose a single imported half-breadboard as an electrical *diagram*.
  // Small parts are deliberately OUTSIDE its socket field. The source sketch's
  // on-board insertion coordinates and physical jumper paths are not inferred.
  function positionBreadboardGutters(components,nets,registry,records){
    const boards=components.filter(c=>c.type==='breadboard-half');
    if(boards.length!==1)return null;
    const board=boards[0],bd=registry.components[board.type];
    const movable=components.filter(c=>['resistor','led','button'].includes(c.type));
    if(!movable.length||movable.length>12)return null;
    const byId=new Map(components.map(c=>[c.id,c]));
    const pinOf=(c,id)=>registry.components[c.type]?.pins.find(p=>p.id===id);
    const direct=new Map();
    const add=(component,mine,hole)=>{
      const target=byId.get(component);
      if(!target||!movable.includes(target)||!pinOf(target,mine)||!pinOf(board,hole))return;
      const arr=direct.get(component)||[];
      if(!arr.some(item=>item.mine===mine&&item.hole===hole))arr.push({mine,hole});
      direct.set(component,arr);
    };
    // Follow literal source connector-to-connector references first. They
    // resolve the intended socket within an internally common five-hole bus.
    for(const [model,r] of records){
      for(const con of children(child(r.view,'connectors'),'connector')){
        for(const edge of children(child(con,'connects'),'connect')){
          const target=records.get(edge.attrs.modelIndex);
          if(!target||r.wire||target.wire)continue;
          if('fz-'+model===board.id)
            add('fz-'+edge.attrs.modelIndex,target.mapped.pins[edge.attrs.connectorId],
              r.mapped.pins[con.attrs.connectorId]);
          else if('fz-'+edge.attrs.modelIndex===board.id)
            add('fz-'+model,r.mapped.pins[con.attrs.connectorId],
              target.mapped.pins[edge.attrs.connectorId]);
        }
      }
    }
    const links=new Map();
    for(const c of movable){
      const exact=direct.get(c.id);
      if(exact?.length){links.set(c.id,exact);continue;}
      // Multi-segment Fritzing wires may have no direct component-to-socket
      // reference. Choose a representative *net contact*, not a claim about
      // which hole the original jumper actually occupied.
      const inferred=[];
      for(const net of nets){
        const local=net.filter(p=>p.component===c.id);
        const sockets=net.filter(p=>p.component===board.id)
          .sort((a,b)=>pinOf(board,a.pin).x-pinOf(board,b.pin).x||
            a.pin.localeCompare(b.pin));
        if(sockets.length)for(const pin of local)
          inferred.push({mine:pin.pin,hole:sockets[0].pin});
      }
      if(inferred.length)links.set(c.id,inferred);
    }
    // Keep this recomposition all-or-nothing. Leaving unassociated small
    // parts at original Fritzing-scaled positions would create a misleading
    // hybrid of two incompatible coordinate systems.
    if(movable.some(c=>!links.has(c.id)))return null;
    const candidate=components.map(c=>({...c}));
    const byCandidate=new Map(candidate.map(c=>[c.id,c]));
    const b=byCandidate.get(board.id);
    const controllers=candidate.filter(c=>['uno','nano-populated'].includes(c.type));
    const controllerRight=Math.max(0,...controllers.map(c=>c.x+registry.components[c.type].size.w));
    b.x=round(Math.max(b.x,controllers.length?controllerRight+180:230));
    b.y=round(Math.max(b.y,180));
    const rect=c=>{
      const def=registry.components[c.type],label=c.label||'';
      return {l:c.x-14,r:c.x+Math.max(def.size.w,label.length*7)+14,
        t:c.y-(label?34:14),b:c.y+def.size.h+14};
    };
    const collide=(a,d)=>a.l<d.r&&a.r>d.l&&a.t<d.b&&a.b>d.t;
    const movingIds=new Set(movable.map(c=>c.id));
    const reserved=candidate.filter(c=>!movingIds.has(c.id));
    if(reserved.some((c,i)=>reserved.slice(0,i).some(d=>collide(rect(c),rect(d)))))
      return null;
    const items=movable.map(c=>{
      const anchors=links.get(c.id).map(({mine,hole})=>({
        mine,hole,boardPin:pinOf(board,hole),localPin:pinOf(c,mine)
      }));
      const x=anchors.reduce((s,a)=>s+a.boardPin.x,0)/anchors.length;
      const side=x<=bd.size.w/2?'left':'right';
      // Rotate a two-terminal *diagram symbol*, never the source geometry,
      // when its one breadboard-connected terminal otherwise faces AWAY from
      // the socket. This preserves terminal IDs and electrical polarity.
      const unique=[...new Set(anchors.map(a=>a.mine))];
      const def=registry.components[c.type];
      const lone=unique.length===1?anchors[0].localPin:null;
      const flip=Boolean(lone&&(
        side==='left'&&lone.x<def.size.w/2||
        side==='right'&&lone.x>def.size.w/2));
      const y=anchors.reduce((sum,a)=>sum+a.boardPin.y-
        (flip?def.size.h-a.localPin.y:a.localPin.y),0)/anchors.length+b.y;
      return {c,anchors,y,side,rotation:flip?180:0};
    }).sort((a,d)=>a.y-d.y||a.c.id.localeCompare(d.c.id));
    for(const item of items){
      const c=byCandidate.get(item.c.id),size=registry.components[c.type].size;
      let best=null,score=Infinity;
      for(const side of [item.side,item.side==='left'?'right':'left']){
        const x=side==='left'?b.x-size.w-36:b.x+bd.size.w+36;
        for(let step=0;step<=150;step++)for(const sign of step?[1,-1]:[1]){
          // Fine offsets avoid a near-miss between two label clearances
          // becoming an unnecessarily wide 88-unit separation.
          const y=round(Math.max(65,item.y)+step*12*sign);
          if(y<65||y>19000)continue;
          const trial={...c,x:round(x),y};
          if(reserved.some(other=>collide(rect(trial),rect(other))))continue;
          const penalty=Math.abs(y-item.y)+(side!==item.side?240:0);
          if(penalty<score){best=trial;score=penalty;}
        }
      }
      if(!best)return null;
      c.x=best.x;c.y=best.y;
      if(item.rotation)c.rotation=item.rotation;
      reserved.push(c);
    }
    if(components.some((c,i)=>c.x!==candidate[i].x||c.y!==candidate[i].y)){
      for(let i=0;i<components.length;i++){
        components[i].x=candidate[i].x;components[i].y=candidate[i].y;
        if(candidate[i].rotation!==undefined)components[i].rotation=candidate[i].rotation;
      }
      return {
        mode:'diagrammatic-external-gutters',
        breadboard:board.id,
        repositioned:items.map(item=>({
          component:item.c.id,sourceContactHints:item.anchors.map(a=>a.hole),
          diagramRotation:item.rotation,
          basis:direct.has(item.c.id)?'explicit source connector':'electrical net proximity'
        })),
        caveat:'Parts are drawn OUTSIDE the breadboard, not inserted in sockets. Diagram rotations may differ from source orientation; original jumper paths and physical source coordinates are not reproduced.'
      };
    }
    return null;
  }
  // After building the real electrical tree, run the SAME clearance router
  // as the editor. Reserve more space around Fritzing gutters when needed;
  // visual adjacency never constitutes a physically inserted connection.
  function refineBreadboardRoutes(components,connections,registry,placement){
    if(!placement||!Routing?.routeAll||components.length>16||connections.length>18)
      return;
    const original=components.map(c=>({...c}));
    const sourceBoard=original.find(c=>c.id===placement.breadboard);
    if(!sourceBoard)return;
    const move=new Set(placement.repositioned.map(p=>p.component));
    const boardSize=registry.components[sourceBoard.type].size;
    const rect=c=>{
      const def=registry.components[c.type],label=c.label||'';
      return {left:c.x-14,right:c.x+Math.max(def.size.w,label.length*7)+14,
        top:c.y-(label?34:14),bottom:c.y+def.size.h+14};
    };
    const collides=parts=>parts.some((c,i)=>parts.slice(0,i).some(other=>{
      const a=rect(c),b=rect(other);
      return a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
    }));
    const measure=parts=>{
      const routes=Routing.routeAll(connections,parts,registry);
      const lengths=routes.map(r=>r.points.slice(1).reduce((sum,p,i)=>
        sum+Math.abs(p.x-r.points[i].x)+Math.abs(p.y-r.points[i].y),0));
      const visuals=Crossings.decorate(routes);
      return {
        blocked:routes.filter(r=>!r.routed).length,
        wireLength:Math.round(lengths.reduce((sum,n)=>sum+n,0)),
        longestWire:Math.round(Math.max(0,...lengths)),
        bridges:visuals.reduce((sum,v)=>sum+v.bridges.length,0),
        overlappingWireUnits:Math.round(visuals.reduce((sum,v)=>
          sum+v.overlaps.reduce((n,o)=>n+o.length,0),0))
      };
    };
    // Score the actual SVG routes, including awkward crossings and long
    // single returns. Large one-wire detours are particularly conspicuous
    // in published diagrams; no electrical graph or source geometry changes.
    const score=(metric,shift,gap,vertical)=>metric.blocked*10000000+
      metric.wireLength+metric.longestWire*.5+
      metric.bridges*120+metric.overlappingWireUnits*8+
      2*shift+2*gap+1.5*Math.abs(vertical);
    const before=measure(original);
    let best=original,bestMetric=before,bestScore=score(before,0,0,0);
    let tried=0,bestShift=0,bestGap=0,bestVertical=0;
    // Move the board and its external-gutter symbols as one group. This
    // preserves the source-contact-relative alignment while allowing its
    // power/ground returns to face the controller instead of making a long
    // turn around the entire illustration. The controller remains anchored.
    for(const shift of [0,60,120,180]){
      for(const extraGap of [0,36,72]){
        for(const vertical of [0,-90,90,180]){
          if(shift===0&&extraGap===0&&vertical===0)continue;
          const trial=original.map(c=>{
            if(c.id===sourceBoard.id)
              return {...c,x:round(c.x+shift),y:round(c.y+vertical)};
            if(!move.has(c.id))return {...c};
            const def=registry.components[c.type];
            const left=c.x+def.size.w/2 < sourceBoard.x+boardSize.w/2;
            return {...c,x:round(c.x+shift+(left?-extraGap:extraGap)),
              y:round(c.y+vertical)};
          });
          if(trial.some(c=>c.x<0||c.y<50||c.x>20000||c.y>19000)||
             collides(trial))continue;
          tried++;
          const metric=measure(trial);
          // Never introduce extra unroutable traces. When blockage is equal,
          // avoid trading a shorter longest wire for an enormous total path.
          if(metric.blocked>before.blocked||
            (metric.blocked===before.blocked&&
             metric.wireLength>before.wireLength*1.1))continue;
          const candidate=score(metric,shift,extraGap,vertical);
          if(candidate<bestScore){
            best=trial;bestMetric=metric;bestScore=candidate;
            bestShift=shift;bestGap=extraGap;bestVertical=vertical;
          }
        }
      }
    }
    for(let i=0;i<components.length;i++){
      components[i].x=best[i].x;components[i].y=best[i].y;
    }
    placement.routing={
      method:'bounded two-axis board-and-gutter spacing search using the editor orthogonal router',
      candidatesChecked:tried+1,
      initialBlocked:before.blocked,finalBlocked:bestMetric.blocked,
      initialWireLength:before.wireLength,finalWireLength:bestMetric.wireLength,
      initialLongestWire:before.longestWire,finalLongestWire:bestMetric.longestWire,
      initialBridges:before.bridges,finalBridges:bestMetric.bridges,
      initialOverlapUnits:before.overlappingWireUnits,
      finalOverlapUnits:bestMetric.overlappingWireUnits,
      boardShift:bestShift,extraGutter:bestGap,verticalShift:bestVertical,
      caveat:'Router clearance is diagrammatic. It does not validate jumper routing or physical assembly.'
    };
  }
  const round=n=>Math.round(n*1000)/1000;
  function fromFritzingSketch(source,registry,options={}){
    const tree=xmlTree(source);
    if(!registry?.components)fail('Circuit Atlas registry is unavailable.');
    const raw=children(child(tree,'instances'),'instance');
    if(!raw.length)fail('No part instances found in Fritzing sketch.');
    if(raw.length>700)fail('Fritzing sketch has too many instances.');
    const records=new Map(),unsupported=new Set(),parts=[],wireCount={value:0};
    for(const inst of raw){
      const model=inst.attrs.modelIndex,module=inst.attrs.moduleIdRef;
      if(!/^[0-9]+$/.test(model||'')||!module||records.has(model))
        fail('Fritzing instances require unique numeric modelIndex and moduleIdRef.');
      const mapped=MAPPINGS[module],wire=module==='WireModuleID';
      if(!mapped&&!wire){unsupported.add(module.slice(0,120));continue;}
      const view=child(child(inst,'views'),'breadboardView');
      if(!view)fail('Missing breadboard view for Fritzing instance '+model+'.');
      const geom=child(view,'geometry');
      if(!geom)fail('Missing breadboard geometry for '+model+'.');
      const rawX=Number(geom.attrs.x),rawY=Number(geom.attrs.y);
      if(!Number.isFinite(rawX)||!Number.isFinite(rawY)||Math.abs(rawX)>100000||Math.abs(rawY)>100000)
        fail('Invalid Fritzing position for '+model+'.');
      if(child(geom,'transform'))
        fail('Transformed Fritzing parts require a verified connector-to-artwork rotation mapping.');
      if(wire)wireCount.value++;
      else {
        if(!registry.components[mapped.type])fail('Missing licensed registry artwork: '+mapped.type+'.');
        // This registry illustration is explicitly RED. Fritzing stores color
        // as a per-instance property, so reject blue/green values rather than
        // misrepresenting a differently specified LED.
        if(mapped.type==='led'){
          const color=children(inst,'property').find(p=>p.attrs.name?.toLowerCase()==='color')?.attrs.value;
          if(color&&!/^red(?:\b|\s*\()/i.test(color))
            fail('Fritzing LED color '+String(color).slice(0,60)+' requires matching licensed artwork.');
        }
        if(mapped.type==='breadboard-half'){
          for(const prop of children(inst,'property')){
            const name=String(prop.attrs.name||'').toLowerCase().trim();
            const value=String(prop.attrs.value||'').trim();
            if(name==='size'&&!/^half$/i.test(value))
              fail('Unsupported Fritzing half breadboard size '+value.slice(0,80)+'.');
            if(name==='family'&&!/^breadboard$/i.test(value))
              fail('Unsupported Fritzing breadboard family '+value.slice(0,80)+'.');
          }
        }
        if(mapped.type==='button'){
          // A normally-closed or latching variant must not be rendered as the
          // normally-open momentary switch represented by Atlas artwork.
          for(const prop of children(inst,'property')){
            const name=String(prop.attrs.name||'').trim().toLowerCase();
            const value=String(prop.attrs.value||'').trim();
            if(name==='default state'&&!/^normally open$/i.test(value))
              fail('Unsupported Fritzing switch default state '+value.slice(0,80)+'.');
            if(name==='switching circuit'&&!/^spst$/i.test(value))
              fail('Unsupported Fritzing switch circuit '+value.slice(0,80)+'.');
            if(name==='switch status'&&!/^released$/i.test(value))
              fail('Fritzing switch is not released: '+value.slice(0,80)+'.');
          }
        }
        parts.push({model,module,type:mapped.type,x:rawX,y:rawY,
          label:child(inst,'title')?.text?.trim().slice(0,90)||mapped.type,
          properties:children(inst,'property').map(p=>({
            name:String(p.attrs.name||'').slice(0,90),
            value:String(p.attrs.value||'').slice(0,120)
          }))});
      }
      records.set(model,{inst,view,geom,mapped,wire});
    }
    if(unsupported.size)fail('Unsupported Fritzing module(s): '+[...unsupported].slice(0,6).join(', ')+
      '. No replacement artwork was guessed.');
    if(!parts.length||parts.length>MAX_PARTS)fail('Supported part count must be between 1 and '+MAX_PARTS+'.');
    // A wire connects its two ends internally. Other connections are explicit
    // per-connector references, sometimes recorded in both directions.
    const parent=new Map(),find=k=>{
      if(!parent.has(k))parent.set(k,k);
      let x=k;while(parent.get(x)!==x)x=parent.get(x);
      while(parent.get(k)!==k){const next=parent.get(k);parent.set(k,x);k=next;}
      return x;
    };
    const union=(a,b)=>{const x=find(a),y=find(b);if(x!==y)parent.set(y,x);};
    const key=(model,connector)=>model+'|'+connector;
    for(const [model,r] of records){
      const valid=r.wire?{connector0:true,connector1:true}:r.mapped.pins;
      if(r.wire)union(key(model,'connector0'),key(model,'connector1'));
      for(const con of children(child(r.view,'connectors'),'connector')){
        const id=con.attrs.connectorId;
        if(!Object.prototype.hasOwnProperty.call(valid,id))
          fail('Unknown Fritzing connector '+model+'/'+id+'.');
        for(const edge of children(child(con,'connects'),'connect')){
          const target=records.get(edge.attrs.modelIndex);
          if(!target)fail('Wire references unknown Fritzing instance '+edge.attrs.modelIndex+'.');
          const targetId=edge.attrs.connectorId;
          const targetPins=target.wire?{connector0:true,connector1:true}:target.mapped.pins;
          if(!Object.prototype.hasOwnProperty.call(targetPins,targetId))
            fail('Wire references unknown Fritzing connector '+edge.attrs.modelIndex+'/'+targetId+'.');
          union(key(model,id),key(edge.attrs.modelIndex,targetId));
        }
      }
    }
    // Source pads with one Atlas identity (Uno header aliases), and
    // independently modeled internal board conductors (Nano GND/RESET),
    // must remain one electrical net without inventing a jumper wire.
    for(const [model,r] of records){
      if(r.wire)continue;
      const firstByPin=new Map();
      for(const [connector,pin] of Object.entries(r.mapped.pins)){
        const k=key(model,connector);
        if(!parent.has(k))continue;
        if(firstByPin.has(pin))union(firstByPin.get(pin),k);
        else firstByPin.set(pin,k);
      }
      // Nano Rev3 has two separate physical GND holes (4 and 29), as
      // well as two RESET holes (3 and 28). The Atlas registry and the
      // original Fritzing part both model these as internal copper buses.
      // Join only source connectors actually used by the sketch.
      for(const net of registry.components[r.mapped.type].nets||[]){
        const present=Object.entries(r.mapped.pins)
          .filter(([connector,pin])=>net.includes(pin)&&parent.has(key(model,connector)))
          .map(([connector])=>key(model,connector));
        for(const k of present.slice(1))union(present[0],k);
      }
    }
    const minX=Math.min(...parts.map(p=>p.x)),minY=Math.min(...parts.map(p=>p.y));
    const components=parts.map(p=>({
      id:'fz-'+p.model,type:p.type,x:round(90+(p.x-minX)*1.8),
      y:round(90+(p.y-minY)*1.8),label:p.label
    }));
    const grouped=new Map();
    for(const p of parts)for(const [from,to] of Object.entries(MAPPINGS[p.module].pins)){
      const k=key(p.model,from);
      if(!parent.has(k))continue;
      const net=find(k);
      if(!grouped.has(net))grouped.set(net,[]);
      // Distinct Uno header pads can be the same physical circuit net.
      // Circuit Atlas exposes just one GND and one 5V endpoint, so dedupe.
      const pins=grouped.get(net),endpoint={component:'fz-'+p.model,pin:to};
      if(!pins.some(e=>e.component===endpoint.component&&e.pin===endpoint.pin))
        pins.push(endpoint);
    }
    const nets=[...grouped.values()].map(pins=>
      pins.sort((a,b)=>a.component.localeCompare(b.component)||a.pin.localeCompare(b.pin)))
      .filter(pins=>pins.length>0)
      .sort((a,b)=>a[0].component.localeCompare(b[0].component)||a[0].pin.localeCompare(b[0].pin));
    const placement=positionBreadboardGutters(components,nets,registry,records);
    const connections=[],sourceNets=[];
    for(let i=0;i<nets.length;i++){
      const pins=nets[i],index=i+1;
      sourceNets.push({id:'F'+index,name:'',pins:pins.map(p=>({...p}))});
      // Topologically equivalent wire trees are not necessarily legible:
      // a lexicographic star routed every shared-ground branch all the way
      // to the Uno, even when the two LEDs were adjacent. Use a stable
      // minimum-distance spanning tree, preserving the source net in full.
      const point=p=>{
        const part=components.find(c=>c.id===p.component);
        const def=registry.components[part.type];
        const pin=def.pins.find(x=>x.id===p.pin);
        return {x:part.x+pin.x,y:part.y+pin.y};
      };
      const positions=pins.map(point),group=pins.map((_p,j)=>j);
      const representative=j=>{while(group[j]!==j)j=group[j];return j;};
      const join=(a,b)=>{
        const x=representative(a),y=representative(b);
        if(x===y)return false;
        group[y]=x;return true;
      };
      let clusters=pins.length;
      // Internal metal joins contacts without an external wire. Include
      // these zero-cost links in the spanning forest, but never DRAW them:
      // drawing a jumper across the Nano's own GND header holes would lie.
      for(let a=0;a<pins.length;a++)for(let b=0;b<a;b++){
        if(pins[a].component!==pins[b].component)continue;
        const part=components.find(c=>c.id===pins[a].component);
        const netGroups=registry.components[part.type].nets||[];
        if(netGroups.some(g=>g.includes(pins[a].pin)&&g.includes(pins[b].pin))&&join(a,b))
          clusters--;
      }
      while(clusters>1){
        let best=null;
        for(let a=0;a<pins.length;a++)for(let b=a+1;b<pins.length;b++){
          if(representative(a)===representative(b))continue;
          const dx=positions[a].x-positions[b].x,dy=positions[a].y-positions[b].y;
          const score=dx*dx+dy*dy;
          if(best===null||score<best.score)best={a,b,score};
        }
        if(best===null)fail('Fritzing net cannot be connected.');
        connections.push({from:{...pins[best.a]},to:{...pins[best.b]},color:'#63899a'});
        join(best.a,best.b);clusters--;
      }
    }
    // Do not claim a faithful wiring import if some wire segments were not
    // connected to any supported part terminal.
    for(const [model,r] of records)if(r.wire){
      const net=find(key(model,'connector0'));
      const attached=[...grouped.entries()].find(([k])=>find(k)===net)?.[1]||[];
      if(attached.length<2)
        fail('Floating or dangling Fritzing wire '+model+' cannot be represented faithfully.');
    }
    // Preserve the original wire-instance endpoint graph independently of
    // the simplified electrical tree. Fritzing often writes links on only ONE
    // side of an edge; collect forward and reverse references symmetrically.
    // These are source coordinates and identifiers, NOT reconstructed jumper
    // bends, physical lead positions, or licensed Fritzing artwork.
    const wireIncoming=new Map();
    for(const [otherModel,record] of records){
      for(const connector of children(child(record.view,'connectors'),'connector')){
        for(const edge of children(child(connector,'connects'),'connect')){
          if(!records.get(edge.attrs.modelIndex)?.wire)continue;
          const k=key(edge.attrs.modelIndex,edge.attrs.connectorId);
          if(!wireIncoming.has(k))wireIncoming.set(k,[]);
          wireIncoming.get(k).push({instance:'fz-'+otherModel,connector:connector.attrs.connectorId});
        }
      }
    }
    const sourceWires=[];
    for(const [model,record] of records){
      if(!record.wire)continue;
      const sourceGeometry={};
      for(const field of ['x','y','x1','y1','x2','y2','z']){
        if(record.geom.attrs[field]===undefined)continue;
        const value=Number(record.geom.attrs[field]);
        if(!Number.isFinite(value)||Math.abs(value)>100000)
          fail('Invalid source wire geometry '+model+'/'+field+'.');
        sourceGeometry[field]=value;
      }
      if(record.geom.attrs.wireFlags!==undefined)
        sourceGeometry.wireFlags=String(record.geom.attrs.wireFlags).slice(0,60);
      const ends=['connector0','connector1'].map(connector=>{
        const direct=[];
        for(const node of children(child(record.view,'connectors'),'connector')){
          if(node.attrs.connectorId!==connector)continue;
          for(const edge of children(child(node,'connects'),'connect'))
            direct.push({instance:'fz-'+edge.attrs.modelIndex,connector:edge.attrs.connectorId});
        }
        const all=[...direct,...(wireIncoming.get(key(model,connector))||[])];
        const dedup=new Map();
        for(const ref of all)dedup.set(ref.instance+'|'+ref.connector,ref);
        return {connector,linkedTo:[...dedup.values()].sort((a,b)=>
          a.instance.localeCompare(b.instance,undefined,{numeric:true})||
          a.connector.localeCompare(b.connector,undefined,{numeric:true}))};
      });
      sourceWires.push({id:'fz-'+model,sourceGeometry,ends,
        properties:children(record.inst,'property').map(p=>({
          name:String(p.attrs.name||'').slice(0,90),
          value:String(p.attrs.value||'').slice(0,120)
        }))});
    }
    if(placement)refineBreadboardRoutes(components,connections,registry,placement);
    const filename=String(options.filename||'unnamed.fz').split(/[/\\]/).pop().slice(0,160);
    return {
      version:1,components,connections,
      sourceImport:{
        format:'Fritzing .fz',
        filename,importer:'Circuit Atlas Fritzing import v1',
        sourceArt:'Only existing Circuit Atlas licensed artwork; no Fritzing drawings copied',
        wiring:'Breadboard connector graph, verified internal breadboard buses and all wire segments; original jumper bends not preserved',
        scale:placement?'Recomposed electrical diagram with non-overlapping external gutters; NOT physical placement':
          'Fritzing breadboard sketch positions adapted to Atlas canvas; not physical coordinates',
        ...(placement?{placement}:{}),
        parts:parts.map(p=>({id:'fz-'+p.model,reference:p.label,sourceModule:p.module,
          registryType:p.type,properties:p.properties,
          sourceBreadboardPosition:{x:p.x,y:p.y},
          ...(p.type==='button'?{
            sourceConnectorToAtlasPin:{...MAPPINGS[p.module].pins},
            representation:p.module==='20A9BBEE34_ST'
              ?'Logical normally-open two-terminal switch; original four physical legs and artwork are not reproduced'
              :'Logical normally-open two-terminal switch; original mechanical artwork is not reproduced'
          }:{}),
          ...(p.type==='breadboard-half'?{
            representation:'Original Atlas vector with 420 historical Fritzing half-board contacts; source hole identities and internal metal buses are preserved, not exact part placement or source jumper paths. Four rail buses W/X/Y/Z remain independent.',
            sourceConnectorToAtlasPin:'identity (all 420 historical hole labels unchanged)',
            connectivity:'68 independent pinned internal buses; no fictitious external jumpers'
          }:{}),
          ...(p.type==='nano-populated'?{
            sourceConnectorToAtlasPin:{...MAPPINGS[p.module].pins},
            representation:'Source-verified 30-pin Nano Rev3 logical and physical header identity in independently licensed Arduino artwork; Fritzing artwork, ICSP pads and original wire bends are not reproduced'
          }:{})})),
        nets:sourceNets,
        wireSegments:wireCount.value,
        sourceWires,
        sourceWireFidelity:'Source wire instance identifiers, endpoint references, and original view geometry only. No original jumper path, bends, color, physical scale, or lead insertion is reconstructed.'
      }
    };
  }
  const api={fromFritzingSketch,FritzingImportError};
  root.CircuitFritzingImport=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
