'use strict';
/* Circuit Atlas web editor. The shared registry owns all geometry and pin locations. */
const $ = selector => document.querySelector(selector);
const NS = 'http://www.w3.org/2000/svg';
const svg = $('#drawing');
const partLayer = $('#parts');
const wireLayer = $('#wires');
const selectionLayer = $('#selection');
const blank = () => ({version:1, components:[], connections:[]});
let registry = null;
let diagram = blank();
let sourceReimportRequested = false;
let selected = null;
// A reading-only contact locator, never a synthetic pad or an electrical edit.
let focusedContact = null;
// Cancel superseded two-frame contact camera moves. Rapid wire-end taps or
// returning to Pins must not let an old stop overwrite the new view/status.
let contactNavigation=0;
// Remember a reader's open terminal list across read-only contact navigation.
let terminalGuideOpen = false;
// An inspection-only sequence through the proven physical D-pin contacts and
// the actual resistor/LED/button shapes. The document and exported SVG do not
// contain these stops or any synthetic jumper geometry.
let traceIndex=-1;
let traceFingerprint='';
let selectedNet = null;
let selectedBus = null;
let netListLimit = 30;
let selectedIssueKey = null;
let firstPin = null;
const issueKey=issue=>JSON.stringify([issue.code,issue.message]);
let wireMode = false;
let drag = null;
// A reading finger explores the drawing; it must never reposition live hardware.
let readTap = null;
let zoom = 1;
let physicalMap=null; // Read-only camera companion; never serialized in project or SVG.
// Camera/editor geometry is only for Physical. Other views are non-destructive.
let displayMode = 'physical';
// Distinguish an intentional whole-circuit Fit from a manual close-up.
// Otherwise rotating a phone can preserve a desktop-sized canvas offscreen,
// or a transient zero-height resize can permanently reduce it to 1%.
let fitRequested = true;
let responsiveFitScheduled = false;
let undoStack = [];
let redoStack = [];
const allowedTags = new Set(['rect','circle','path','line','ellipse','polygon','polyline','text']);
const DRAW_WIDTH = 1000;
const DRAW_HEIGHT = 700;
let camera = {x:0,y:0,w:DRAW_WIDTH,h:DRAW_HEIGHT};
// Give a first-time visitor a genuine, connected circuit rather than a blank
// stage or the deprecated rectangular Uno. Existing drafts (including
// intentionally blank ones) always take precedence over this demonstration.
const STARTER_DESCRIPTION='Arduino Uno Rev3 with one red LED on D3 and a button on D2';

function node(tag, attrs={}, parent=null, body=null) {
  const n = document.createElementNS(NS,tag);
  for (const [k,v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (body !== null) n.textContent = String(body);
  if (parent) parent.appendChild(n);
  return n;
}
// Graphic labels (A/K, resistor markings, etc.) follow their components
// while retaining upright glyph orientation. Physical source silkscreen with
// an authored transform is deliberately left untouched.
function artAttributes(part,definition,shape) {
  if(shape.tag!=='text'||shape.attrs.transform||
     definition.render!=='original-vector'||!CircuitRotation.angle(part))return shape.attrs;
  const {x,y}=shape.attrs;
  if(!Number.isFinite(Number(x))||!Number.isFinite(Number(y)))return shape.attrs;
  return {...shape.attrs,transform:'rotate('+(-CircuitRotation.angle(part))+' '+x+' '+y+')'};
}
function markStatus(message, error=false) {
  $('#status').textContent = message;
  $('#status').dataset.error = error ? 'true' : 'false';
  // A multi-line Compose result can grow beneath the electrical-path ribbon.
  // Re-measure after the new status text wraps at phone width.
  if ($('#overview-wiring')) requestAnimationFrame(updateOverviewWiringVisibility);
}
function definition(part) {return registry.components[part.type];}
function pinOf(component,pinId) {return definition(component).pins.find(p=>p.id===pinId);}
function xy(endpoint) {
  const component = diagram.components.find(c=>c.id===endpoint.component);
  if (!component) return null;
  const pin = pinOf(component,endpoint.pin);
  return pin ? CircuitRotation.point(component,pin,definition(component)) : null;
}
function objectId() {
  return 'part-' + (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2,12));
}
function historyPush(snapshot=JSON.stringify(diagram)) {
  undoStack.push(snapshot);
  if (undoStack.length>100) undoStack.shift();
  redoStack=[];
}
function persist() {
  try {localStorage.setItem('circuit-atlas',JSON.stringify(diagram));}catch{}
}
function commit(mutator,preserveGeneratedDesign=false) {
  historyPush();
  mutator();
  // A changed circuit invalidates prior calculation assumptions; imported
  // documents are loaded without altering their embedded snapshot.
  if(!preserveGeneratedDesign){
    delete diagram.generatedDesign;
    // Original PCB pad placements and net names cease to be authoritative
    // after any manual geometry or connection edit. Undo restores the snapshot.
    delete diagram.sourceImport;
    // Source links remain visible, but after changing the saved topology they
    // no longer attest to the edited circuit until the author rechecks them.
    if(diagram.projectEvidence)diagram.projectEvidence.reviewStatus='needs-recheck';
  }
  render();
  persist();
}
function restore(snapshot) {
  diagram=JSON.parse(snapshot);
  selected=null;
  firstPin=null;
  render();
  persist();
}
function undo() {
  if (!undoStack.length) return;
  redoStack.push(JSON.stringify(diagram));
  restore(undoStack.pop());
}
function redo() {
  if (!redoStack.length) return;
  undoStack.push(JSON.stringify(diagram));
  restore(redoStack.pop());
}
function validateDiagram(candidate) {
  const errors=[];
  if (!candidate || typeof candidate!=='object' || candidate.version!==1) return ['Unsupported diagram version'];
  if (!Array.isArray(candidate.components)||!Array.isArray(candidate.connections)) return ['Components and connections must be arrays'];
  const ids=new Map();
  for (const [i,c] of candidate.components.entries()) {
    if (!c || typeof c!=='object') {errors.push('Component '+i+' must be an object');continue;}
    if(typeof c.id!=='string'||!c.id||ids.has(c.id)) errors.push('Component '+i+' has a missing or duplicate ID');
    if(typeof c.type!=='string'||!registry.components[c.type]) errors.push('Component '+i+' has an unknown type');
    if(!Number.isFinite(c.x)||!Number.isFinite(c.y)) errors.push('Component '+i+' has invalid coordinates');
    if(c.label!==undefined && typeof c.label!=='string')errors.push('Component '+i+' has an invalid label');
    if(c.rotation!==undefined&&!CircuitRotation.valid(c.rotation))errors.push('Component '+i+' has an invalid rotation');
    const nominalPresent=c.resistanceOhms!==undefined;
    const tolerancePresent=c.resistorTolerancePercent!==undefined;
    if(nominalPresent!==tolerancePresent)
      errors.push('Component '+i+' must specify both resistor value and tolerance.');
    if(nominalPresent&&(c.type!=='resistor'||!Number.isFinite(c.resistanceOhms)||
        c.resistanceOhms<=0||c.resistanceOhms>1e12||
        !Number.isFinite(c.resistorTolerancePercent)||
        c.resistorTolerancePercent<=0||c.resistorTolerancePercent>20))
      errors.push('Component '+i+' has invalid resistor specifications.');
    if(typeof c.id==='string' && c.id && registry.components[c.type])ids.set(c.id,c);
  }
  const edges=new Set();
  for (const [i,w] of candidate.connections.entries()) {
    if (!w||typeof w!=='object') {errors.push('Wire '+i+' must be an object');continue;}
    const ends=[];
    for (const side of ['from','to']) {
      const end=w[side];
      if(!end || typeof end!=='object' || typeof end.component!=='string'||!ids.has(end.component)) {
        errors.push('Wire '+i+' has an unknown '+side+' component');
        continue;
      }
      const d=registry.components[ids.get(end.component).type];
      if(typeof end.pin!=='string'||!d.pins.some(p=>p.id===end.pin))errors.push('Wire '+i+' has an unknown '+side+' pin');
      ends.push(end.component+'\u0000'+end.pin);
    }
    if(ends.length===2) {
      if(ends[0]===ends[1])errors.push('Wire '+i+' connects a pin to itself');
      const key=ends.sort().join('\u0001');
      if(edges.has(key))errors.push('Wire '+i+' duplicates a connection');
      edges.add(key);
    }
    if(w.color!==undefined && (typeof w.color!=='string'||!/^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?$/.test(w.color)))
      errors.push('Wire '+i+' has an invalid color');
    if(w.waypoints!==undefined && (!Array.isArray(w.waypoints)||w.waypoints.length>12||
      w.waypoints.some(p=>!p||typeof p!=='object'||!Number.isFinite(p.x)||!Number.isFinite(p.y)||
        Math.abs(p.x)>1000000||Math.abs(p.y)>1000000)))
      errors.push('Wire '+i+' must have at most 12 finite vector waypoints');
  }
  return errors;
}
function diagnostics(routes=null) {
  const issues=validateDiagram(diagram).map(message=>({level:'error',code:'INVALID',message}));
  if(issues.length)return issues;
  issues.push(...CircuitElectrical.analyze(diagram,registry).map(d=>({
    level:d.severity,code:d.code,message:d.message,
    ...(d.endpoints?{endpoints:d.endpoints}:{}),...(d.switches?{switches:d.switches}:{})
  })));
  (routes||diagram.connections.map((wire,index)=>
    CircuitRouting.route(wire,diagram.components,registry,index)))
    .forEach((route,index)=>{
      if(!route.routed)
        issues.push({level:'warning',code:'WIRE_OBSTACLE',
          message:'Wire '+(index+1)+' crosses an obstacle. Move overlapping components to clear the route.'});
    });
  return issues;
}
function add(type) {
  if (!registry.components[type]) return;
  // Preserve space around real board and component dimensions.
  const c={id:objectId(),type,...CircuitPlacement.choose(type,diagram.components,registry)};
  commit(()=>{diagram.components.push(c);selected={kind:'component',id:c.id};});
  closeLibrary();
  fit();
  markStatus('Placed '+registry.components[type].name+' in an open area. Drag to reposition.');
}
let loadingOptional=null;
async function loadOptionalFootprints(){
  if(registry.components.sot23)return 20;
  if(loadingOptional)return loadingOptional;
  const button=$('#load-optional-footprints'), status=$('#optional-pack-status');
  button.disabled=true;
  button.textContent='Verifying licensed footprints…';
  status.textContent='Loading pinned KiCad source files and verifying content digests.';
  loadingOptional=CircuitKiCadPack.load(registry).then(count=>{
    renderLibrary();render();
    button.textContent='20 additional footprints loaded';
    status.textContent='20 verified KiCad footprints available. Originals remain editable vector paths in SVG exports. Source cached for offline reuse.';
    markStatus(Object.keys(registry.components).length+' total components available, including '+count+' added PCB footprints.');
    return count;
  }).catch(error=>{
    button.disabled=false;button.textContent='Retry adding KiCad footprints';
    status.textContent='Pack unavailable: '+error.message;
    markStatus('Optional pack failed: '+error.message,true);
    throw error;
  }).finally(()=>{loadingOptional=null;});
  return loadingOptional;
}
function renderLibrary() {
  const filter=$('#component-search').value.trim().toLocaleLowerCase();
  const list=$('#library');
  list.replaceChildren();
  const categories=new Map();
  for(const [id,d] of Object.entries(registry.components)) {
    // Preserve the old icon for historic projects/imports, but never offer the
    // inaccurate rectangular Uno as a new hardware part.
    if(id==='uno'||id==='breadboard'||id==='breadboard-half')continue; // Preserve legacy geometry for old projects; new parts use true 2.54 mm hole pitch.
    if(filter && !(d.name+' '+d.category+' '+id+' '+(d.subtitle||'')).toLocaleLowerCase().includes(filter))continue;
    if(!categories.has(d.category))categories.set(d.category,[]);
    categories.get(d.category).push({id,d});
  }
  // Put recognizable, source-verified boards before passives and test fixtures.
  // A newcomer shouldn't have to dig past dozens of footprints to find Uno.
  for(const [category,entries] of [...categories].sort((a,b)=>
    (a[0]==='Boards'?-1:0)-(b[0]==='Boards'?-1:0))) {
    const heading=document.createElement('div');heading.className='category';heading.textContent=category;list.append(heading);
    for(const {id,d} of entries) {
      const button=document.createElement('button');button.className='part-btn';button.dataset.add=id;
      // The verified populated-board image is the most important identifying
      // information in the picker. A 52px glyph hid its USB and header layout.
      // Give official boards a genuine, larger preview while leaving the
      // compact technical footprints and their ordering untouched.
      const officialBoard=d.category==='Boards'&&d.render==='arduino-official-vector';
      if(officialBoard)button.classList.add('board-card');
      // Preview the same audited vector artwork that will appear in the
      // circuit and SVG export. No external requests or miniature substitutes.
      const icon=document.createElement('span');icon.className='part-icon';
      const preview=node('svg',{
        viewBox:`-8 -8 ${d.size.w+16} ${d.size.h+16}`,
        preserveAspectRatio:'xMidYMid meet','aria-hidden':'true',
        focusable:'false'
      },icon);
      for(const shape of d.art) {
        if(!allowedTags.has(shape.tag)||shape.tag==='text')continue;
        node(shape.tag,shape.attrs,preview);
      }
      const caption=document.createElement('span');caption.className='part-caption';
      caption.textContent=d.name;
      const sub=document.createElement('small');sub.textContent=d.subtitle||'';
      caption.append(sub);
      if(officialBoard){
        const provenance=document.createElement('span');provenance.className='board-provenance';
        provenance.textContent=id==='uno-r3-populated'
          ?'Populated artwork · USB left · verified shield headers'
          :'Populated artwork · USB top · verified pin headers';
        caption.append(provenance);
        button.setAttribute('aria-label','Add '+d.name+'. '+provenance.textContent);
      }
      button.append(icon,caption);button.onclick=()=>add(id);list.append(button);
    }
  }
  if(!categories.size){const p=document.createElement('p');p.className='muted';p.textContent='No matching components';list.append(p);}
}
// The historical Fritzing importer erased which physical Uno power/ground
// socket was actually used. Unlike a purely illustrative native Uno diagram,
// these contacts cannot be migrated without the user's original .fz source.
function requiresOriginalFritzingUno(draft) {
  const historic=(draft?.components||[]).filter(p=>p.type==='uno');
  return historic.length===1&&draft.sourceImport?.format==='Fritzing .fz'&&
    draft.sourceImport?.parts?.some(p=>p.id===historic[0].id&&
      p.sourceModule==='arduino_Uno_Rev3(fix)'&&p.registryType==='uno');
}

// A linked view never changes component geometry, saved circuits, Undo,
// physical SVG exports, or registered pad identity. The electrical topology is
// interpreted anew on each edit, without attempting to infer jumper placement.
function refreshAlternateView(){
  if(!registry||displayMode==='physical')return;
  const target=$('#alternate-view');target.replaceChildren();
  const add=(tag,text,className,parent=target)=>{
    const element=document.createElement(tag);
    if(text!==null)element.textContent=text;
    if(className)element.className=className;
    parent.appendChild(element);
    return element;
  };
  const describe=end=>end.partLabel+' · '+end.signal+' ['+end.pin+']';
  const showConnections=steps=>{
    if(!steps.length){add('p','There are no recorded electrical connections.','view-empty');return;}
    for(const step of steps){
      const section=add('article',null,'view-step');
      add('strong','Connection '+step.index, '',section);
      const pair=add('div',null,'view-step-pins',section);
      for(const end of [step.from,step.to]){
        const button=add('button',describe(end),'',pair);
        button.type='button';
        button.setAttribute('aria-label','Magnify the original registered terminal '+describe(end));
        button.onclick=()=>{
          setDisplayMode('physical');
          locateBoardContact(end.component,end.pin,false,{index:step.index-1,side:end===step.from?0:1});
        };
      }
    }
  };
  if(displayMode==='assembly'){
    const plan=CircuitViews.assembly(diagram,registry);
    add('h3','Assembly: inspect each registered contact','view-heading');
    add('p',plan.notice,'view-warning');
    add('p','Tap either endpoint to return to the original editable physical drawing at the actual registered pin. The order follows saved electrical wires, NOT a verified construction sequence.','view-note');
    showConnections(plan.steps);
    return;
  }
  const schematic=CircuitViews.schematic(diagram,registry);
  if(schematic.recognized){
    add('h3','Schematic: electrical relationships','view-heading');
    add('p',schematic.notice,'view-note');
    // This SVG is generated only by our own symbol code. All document labels
    // are XML-escaped there; no user-supplied markup is interpreted.
    const sheet=add('div',null,'schematic-sheet');
    sheet.innerHTML=schematic.svg+schematic.mobileSvg;
    const board=diagram.components.find(part=>part.id===
      CircuitSketch.inspect(diagram,registry).board.id);
    add('p','Recognized topology: '+schematic.rows.length+' devices connected through the actual '+(board?.label||'Arduino')+' nets. For connector-by-connector inspection, choose Assembly.','view-note');
  }else{
    add('h3','Schematic not verified for this circuit','view-heading');
    add('p','No conventional schematic is drawn because this topology is outside the verified LED/resistor/button recognizer. The exact recorded connections are listed below instead.','view-warning');
    if(schematic.errors.length)add('p',schematic.errors.slice(0,4).join(' · '),'view-note');
    showConnections(schematic.connections);
  }
}
function setDisplayMode(mode){
  if(!['physical','schematic','assembly'].includes(mode))throw Error('Unknown circuit view');
  displayMode=mode;
  const viewport=$('#viewport');
  viewport.dataset.view=mode;
  physicalMap?.schedule();
  $('main').classList.toggle('alt-view-reading',mode!=='physical');
  $('#alternate-view').hidden=mode==='physical';
  for(const button of document.querySelectorAll('[data-display-view]'))
    button.setAttribute('aria-pressed',String(button.dataset.displayView===mode));
  if(mode==='physical'){
    // The drawing was never replaced, and the physical document was never
    // touched. Only its camera needs a fresh fit after another view was shown.
    requestAnimationFrame(()=>fit());
  }else{
    refreshAlternateView();
    viewport.scrollTop=0;
  }
}

function render() {
  if(!registry)return;
  const connectivity=CircuitNetworks.build(diagram,registry);
  if(selectedNet&&!connectivity.nets.some(n=>n.id===selectedNet))selectedNet=null;
  partLayer.replaceChildren();wireLayer.replaceChildren();selectionLayer.replaceChildren();
  const routes=CircuitRouting.routeAll(diagram.connections,diagram.components,registry);
  const visuals=CircuitCrossings.decorate(routes);
  const issues=diagnostics(routes);
  // Trace is a read-only electrical inspector. Highlight only the *literal*
  // diagram wires touching its current registered contact or device, never
  // every nearby line or a presumed breadboard jumper. This overlay is not
  // included in the portable SVG and does not affect hit testing.
  const traceStop=traceIndex>=0&&mobileCanvasFocus&&!wireMode
    ?verifiedTraceStops()[traceIndex]:null;
  if(selectedIssueKey&&!issues.some(issue=>issueKey(issue)===selectedIssueKey))selectedIssueKey=null;
  for(const [i,w] of diagram.connections.entries()) {
    const route=routes[i];
    if(!route.points.length)continue;
    // Route outside component outlines rather than forcing a midpoint zigzag.
    // The Python harness uses the same clearance and bend rules.
    const visual=visuals[i];
    const d=visual.d;
    const g=node('g',{'data-wire-index':i,'data-route-status':route.routed?'clear':'blocked'},wireLayer);
    const traceWire=traceStop&&[w.from,w.to].some(end=>traceStop.kind==='part'
      ?end.component===traceStop.partId
      :end.component===traceStop.boardId&&end.pin===traceStop.pinId);
    if(traceWire)node('path',{d,fill:'none',stroke:'#ffcf78',
      'stroke-width':12,'vector-effect':'non-scaling-stroke',opacity:.75,
      'stroke-linecap':'round','stroke-linejoin':'round',
      'pointer-events':'none','data-ui':'trace-wire-halo'},g);
    const highlighted=selected?.kind==='wire'&&selected.index===i;
    const netSelected=selectedNet===connectivity.membership[CircuitNetworks.endpointKey(w.from.component,w.from.pin)]&&!!selectedNet;
    // Only jumper arcs get an opaque backing, not every wire segment.
    for(const arc of visual.arches)
      node('path',{d:arc,fill:'none',stroke:'#f7f8fa','stroke-width':8,'stroke-linecap':'round'},g);
    node('path',{d,fill:'none',class:'wire-ink','data-emphasis':String(Boolean(highlighted||netSelected)),stroke:highlighted?'#f0b352':netSelected?'#009c99':route.routed?(w.color||'#c45138'):'#dd5e47',
      'stroke-width':highlighted||netSelected?5:3,opacity:selectedNet&&!netSelected?.37:1,'stroke-linecap':'round','stroke-linejoin':'round',
      ...(route.routed?{}:{'stroke-dasharray':'7 5'})},g);
    node('path',{d,fill:'none',stroke:'transparent','stroke-width':14,'data-ui':'wire-hit'},g);
  }
  for(const part of diagram.components) {
    const d=definition(part);
    const group=node('g',{transform:CircuitRotation.svgTransform(part,d),'data-part-id':part.id},partLayer);
    for(const shape of CircuitResistorBands.artFor(part,diagram,d)) {
      if(!allowedTags.has(shape.tag))continue;
      node(shape.tag,artAttributes(part,d,shape),group,shape.tag==='text'?shape.text:null);
    }
    // Captions remain horizontal above rotated artwork.
    if(part.label)node('text',{x:part.x,y:part.y-10,'font-size':12,fill:'#243a45','font-family':'system-ui,Arial,sans-serif','data-part-id':part.id},partLayer,part.label);
    for(const pin of d.pins) {
      const hole=part.type==='breadboard';
      const fill=pin.role==='rail+'?'#cd5952':pin.role==='rail-'?'#4d7faf':hole?'#40505a':'#f8cb67';
      const stroke=hole?'#c6cdc8':'#624e2e';
      // Footprint graphics already contain dimensionally accurate copper pads.
      // Duplicate generic pin dots would cover the through-hole drill geometry.
      if(d.pinDisplay!=='none')node('circle',{cx:pin.x,cy:pin.y,r:hole?3.4:4,fill,stroke,'stroke-width':hole?1:1.3,'data-pin':pin.id},group);
      if(part.type==='uno')
        node('text',{x:pin.x>100?pin.x-37:pin.x+12,y:pin.y+4,'font-size':10,fill:'#fff','font-family':'system-ui,Arial,sans-serif'},group,pin.id);
      // Dense source-aligned boards must not use overlapping pin hit regions:
      // such overlap can silently select the wrong physical contact.
      const hit=node('circle',{cx:pin.x,cy:pin.y,r:part.type==='breadboard-half'?6.6:10,
        fill:'transparent',stroke:'none','data-pin':pin.id,'data-ui':'hit'},group);
      node('title',{},hit,pin.id+' · '+(pin.signal||pin.role));
    }
  }
  // Make the currently inspected electrical wire visible over the physical
  // board, without changing its real ink, routing, or exported artwork.
  drawWireReviewTrace(visuals);
  if(focusedContact) {
    const board=diagram.components.find(part=>part.id===focusedContact.component);
    const def=board&&registry.components[board.type];
    const pin=def?.pins.find(p=>p.id===focusedContact.pin);
    if(pin){
      // Highlight only the manufacturer/KiCad-registered contact. This lives
      // in the non-exported selection layer; the artwork itself is untouched.
      const point=CircuitRotation.point(board,pin,def);
      node('circle',{cx:point.x,cy:point.y,r:13,fill:'none',
        stroke:'#f3a63d','stroke-width':4,'pointer-events':'none',
        'data-ui':'focused-contact','data-contact':pin.id},selectionLayer);
    }
  }
  if(selected?.kind==='wire') {
    // Selection-only editable bend handles; neither circles nor UI identifiers
    // are included in SVG exports or in electrical net definitions.
    for(const [index,point] of (diagram.connections[selected.index]?.waypoints||[]).entries()) {
      // Keep touch targets readable at fitted zoom without growing the
      // visible marker enough to obscure the component drawing.
      const radius=Math.min(24,Math.max(9,10/zoom));
      node('circle',{cx:point.x,cy:point.y,
        r:Math.min(56,Math.max(16,18/zoom)),
        fill:'transparent',stroke:'none','data-wire-waypoint':index,
        'data-ui':'waypoint-hit',style:'cursor:move'},selectionLayer);
      const handle=node('circle',{cx:point.x,cy:point.y,r:radius,
        fill:'#e8a94e',stroke:'#fffdf8',
        'stroke-width':Math.max(2.7,2/zoom),
        'data-wire-waypoint':index,'data-ui':'waypoint-handle',
        style:'cursor:move'},selectionLayer);
      node('title',{},handle,'Drag bend '+(index+1)+' to reroute this wire');
    }
  }
  if(selected?.kind==='component') {
    const c=diagram.components.find(part=>part.id===selected.id);
    if(c) {
      const s=CircuitRotation.size(c,definition(c));
      node('rect',{x:c.x-5,y:c.y-5,width:s.w+10,height:s.h+10,rx:9,fill:'none',stroke:'#edb660','stroke-width':2,'stroke-dasharray':'6 4','pointer-events':'none','data-ui':'selection'},selectionLayer);
      // An actual 44 CSS-pixel grab target for miniature hardware on phones.
      // The model, terminal positions and exported vector stay untouched.
      if(window.matchMedia('(max-width:650px)').matches){
        const handle=node('g',{'data-ui':'compact-move-handle',
          'data-drag-part':c.id,style:'cursor:grab'},selectionLayer);
        node('circle',{cx:0,cy:0,r:22,fill:'#e7faf6',stroke:'#226f71',
          'stroke-width':2.5},handle);
        node('text',{x:0,y:4.2,'text-anchor':'middle','font-size':12,
          'font-weight':800,'font-family':'system-ui,Arial,sans-serif',
          fill:'#164b51','pointer-events':'none'},handle,'MOVE');
        node('title',{},handle,'Drag to move '+(c.label||definition(c).name));
        updateCompactHandle();
      }
    }
  }
  // Temporary alignment guides never become part of the exported SVG.
  if(drag?.guides)for(const [axis,at] of Object.entries(drag.guides)) {
    if(at===null)continue;
    const vertical=axis==='x';
    node('line',{
      x1:vertical?at:camera.x-100,y1:vertical?camera.y-100:at,
      x2:vertical?at:camera.x+camera.w+100,y2:vertical?camera.y+camera.h+100:at,
      stroke:'#0b999c','stroke-width':1.6,'stroke-dasharray':'5 4',
      'pointer-events':'none','data-ui':'alignment-guide'
    },selectionLayer);
  }
  if(selectedNet&&!selectedBus)for(const member of connectivity.nets.find(n=>n.id===selectedNet)?.members||[]) {
    const point=xy(member);
    if(point)node('circle',{cx:point.x,cy:point.y,r:13,fill:'none',stroke:'#008e91',
      'stroke-width':3,'pointer-events':'none','data-ui':'net-highlight'},selectionLayer);
  }
  // In-editor probe rings distinguish a board's internal metal contacts
  // (teal) from other components reached through explicit jumper wires
  // (amber). These overlays are editor-only, never exported artwork.
  if(selectedBus) {
    try {
      const bus=CircuitBusInspector.inspect(diagram,registry,selectedBus.component,selectedBus.pin);
      for(const pin of bus.internalPins) {
        const p=xy({component:bus.component,pin});
        if(p)node('circle',{cx:p.x,cy:p.y,r:6.1,fill:'none',stroke:'#088e91',
          'stroke-width':1.8,'pointer-events':'none','data-ui':'bus-internal'},selectionLayer);
      }
      const contact=xy({component:bus.component,pin:bus.pin});
      if(contact)node('circle',{cx:contact.x,cy:contact.y,r:10,fill:'none',
        stroke:'#e8a13d','stroke-width':2.3,'pointer-events':'none',
        'data-ui':'bus-selected'},selectionLayer);
      for(const end of bus.externalPins) {
        const p=xy(end);
        if(p)node('circle',{cx:p.x,cy:p.y,r:13,fill:'none',stroke:'#e99b36',
          'stroke-width':3,'pointer-events':'none','data-ui':'bus-external'},selectionLayer);
      }
    }catch{selectedBus=null;}
  }
  if(firstPin) {
    const p=xy(firstPin);
    if(p)node('circle',{cx:p.x,cy:p.y,r:13,stroke:'#e0a64e','stroke-width':3,fill:'none','pointer-events':'none','data-ui':'source'},selectionLayer);
  }
  const focusedIssue=issues.find(issue=>issueKey(issue)===selectedIssueKey);
  if(focusedIssue){
    for(const end of focusedIssue.endpoints||[]){
      const point=xy(end);
      if(point)node('circle',{cx:point.x,cy:point.y,r:17,fill:'none',stroke:'#d7354e',
        'stroke-width':4,'pointer-events':'none','data-ui':'diagnostic-pin'},selectionLayer);
    }
    for(const id of focusedIssue.switches||[]){
      const part=diagram.components.find(c=>c.id===id);
      if(!part)continue;
      const size=CircuitRotation.size(part,definition(part));
      node('rect',{x:part.x-8,y:part.y-8,width:size.w+16,height:size.h+16,rx:9,
        fill:'none',stroke:'#cf8a27','stroke-width':3,'stroke-dasharray':'7 4',
        'pointer-events':'none','data-ui':'diagnostic-switch'},selectionLayer);
    }
  }
  refreshOverviewWiring();
  physicalMap?.schedule();
  refreshTraceButton();
  if(!$('#part-locator-panel').hidden)togglePartLocator(true);
  inspector(routes,visuals);
  showDiagnostics(routes,visuals,issues);
  renderConnectivity(connectivity);
  $('#undo').disabled=!undoStack.length;
  $('#redo').disabled=!redoStack.length;
  $('#delete').disabled=!selected;
  $('#rotate').disabled=selected?.kind!=='component';
  $('#mobile-rotate').hidden=selected?.kind!=='component';
  $('#canvas-rotate').hidden=selected?.kind!=='component';
  const historic=diagram.components.filter(p=>p.type==='uno');
  $('#legacy-notice').hidden=!historic.length;
  if(historic.length){
    // Older Fritzing imports collapsed different real GND/5V header holes
    // into one logical pin. Recovering their original physical identities
    // from that saved diagram is impossible. Ask for the original sketch,
    // rather than displaying a convincing but incorrectly wired board.
    const oldFritzing=requiresOriginalFritzingUno(diagram);
    $('#legacy-reimport').hidden=!oldFritzing;
    $('#legacy-upgrade').hidden=oldFritzing;
    const reason=diagram.sourceImport?'Imported source provenance must not be rewritten.'
      :diagram.connections.some(w=>w.waypoints?.length)?'Clear custom wire bends before conversion.'
      :null;
    $('#legacy-summary').textContent=oldFritzing
      ?'Old Fritzing Uno: incorrect board art and lost physical header IDs. Reimport your original .fz/.fzz; Undo restores this diagram.'
      :reason||'Saved Uno artwork has the wrong outline and USB position.';
    $('#legacy-upgrade').disabled=!!reason;
    $('#legacy-upgrade').title=reason||'Replace the obsolete illustration with licensed official Uno Rev3 vector artwork; Undo restores it.';
  }
  refreshAlternateView();
}
function renderConnectivity(connectivity) {
  const target=$('#net-list');
  const previousScroll=target.scrollTop;
  const filter=$('#net-search').value.trim().toLocaleLowerCase();
  const parts=new Map(diagram.components.map(part=>[part.id,part]));
  // Map the original KiCad names using the actual endpoint membership, never
  // by assuming that Atlas N1 is the source board's net number 1.
  const importedNames=new Map();
  const sourceNets=diagram.sourceImport?.nets;
  if(Array.isArray(sourceNets)){
    for(const original of sourceNets){
      if(typeof original?.name!=='string'||!original.name||!Array.isArray(original.pins))continue;
      const endpoint=original.pins.find(p=>p&&typeof p.component==='string'&&typeof p.pin==='string');
      if(!endpoint)continue;
      const id=connectivity.membership[CircuitNetworks.endpointKey(endpoint.component,endpoint.pin)];
      if(id)importedNames.set(id,original.name);
    }
  }
  // Search the COMPLETE connectivity model, not just the first 30 results.
  // Human-readable signal names come from the same registry as the inspector.
  const matches=filter?connectivity.nets.filter(net=>
    (net.id.toLocaleLowerCase().includes(filter)||
    String(importedNames.get(net.id)||'').toLocaleLowerCase().includes(filter))||net.members.some(member=>{
      const part=parts.get(member.component);
      const pin=registry.components[part.type].pins.find(p=>p.id===member.pin);
      return [member.component,member.component+'/'+member.pin,part.type,
        part.label,member.pin,pin?.signal,pin?.role]
        .some(value=>String(value||'').toLocaleLowerCase().includes(filter));
    })
  ):connectivity.nets;
  target.replaceChildren();
  const summary=document.createElement('p');
  summary.className='mini';
  summary.setAttribute('role','status');
  summary.textContent=filter
    ? matches.length+' of '+connectivity.nets.length+' connected nets match · '+connectivity.isolatedPins+' isolated pins'
    : connectivity.nets.length+' connected nets · '+connectivity.isolatedPins+' isolated pins';
  target.append(summary);
  if(!matches.length) {
    if(filter){const empty=document.createElement('p');empty.className='mini';
      empty.textContent='No connected nets match. Try a component ID, pin number, or signal name.';
      target.append(empty);}
    return;
  }
  const description=document.createElement('p');description.className='mini';
  description.textContent='Select a net to highlight its pins and wires, including hidden breadboard buses.';
  target.append(description);
  for(const net of matches.slice(0,netListLimit)) {
    const button=document.createElement('button');
    button.type='button';button.className='net-row';
    button.setAttribute('aria-pressed',String(selectedNet===net.id));
    const name=document.createElement('strong');
    const sourceName=importedNames.get(net.id);
    name.textContent=net.id+(sourceName?' · '+sourceName:'')+' · '+net.members.length+' pins';
    const endpoints=net.members.map(p=>p.component+'/'+p.pin);
    const info=document.createElement('small');
    info.textContent=endpoints.slice(0,3).join(' · ')+(endpoints.length>3?' · +'+(endpoints.length-3)+' more':'');
    button.title=endpoints.join(', ');
    button.append(name,info);
    button.onclick=()=>{
      selectedNet=selectedNet===net.id?null:net.id;
      selectedBus=null;selected=null;render();
      markStatus(selectedNet?'Highlighting net '+selectedNet+'. Click it again to clear.':'Net highlight cleared.');
    };
    target.append(button);
  }
  if(matches.length>netListLimit){
    const more=document.createElement('button');
    more.type='button';more.id='net-more';more.className='btn net-more';
    more.textContent='Show '+Math.min(30,matches.length-netListLimit)+' more of '+matches.length+' nets';
    more.onclick=()=>{netListLimit+=30;renderConnectivity(connectivity);};
    target.append(more);
  }
  target.scrollTop=previousScroll;
}
function showDiagnostics(routes,visuals,issues=diagnostics(routes)) {
  const area=$('#diagnostics');area.replaceChildren();
  const plan=diagram.generatedDesign;
  if(plan&&plan.model==='circuit-atlas/red-led-budget-v1') {
    const card=document.createElement('section');
    card.className='design-card';
    const heading=document.createElement('strong');
    heading.textContent='DESIGN ESTIMATE · ASSUMPTIONS';
    card.append(heading);
    const main=document.createElement('p');
    main.className='design-main';
    if(plan.led) {
      const d=plan.led;
      main.textContent=d.seriesResistorOhms+' Ω E12 · '+d.count+' red LED'+(d.count===1?'':'s');
      const loads=document.createElement('p');
      loads.textContent=d.estimatedPerPinMilliAmps.minimum+'–'+d.estimatedPerPinMilliAmps.maximum+
        ' mA modeled per output · ≤'+d.maximumAllOnMilliAmps+' mA all on';
      card.append(main,loads);
      const note=document.createElement('p');
      note.className='mini';
      note.textContent='Assumed '+plan.modelSupplyVolts.minimumVolts+'–'+plan.modelSupplyVolts.maximumVolts+
        ' V supply, '+d.forwardVoltageVolts.minimumVolts+'–'+d.forwardVoltageVolts.maximumVolts+
        ' V red LED drop and ±'+d.resistorTolerancePercent+'% resistor tolerance. Use ≥'+
        d.minimumResistorRatedWatts+' W rated resistors.';
      card.append(note);
    } else {
      main.textContent='Buttons: INPUT_PULLUP, switch to ground';
      card.append(main);
    }
    const warning=document.createElement('p');
    warning.className='mini';
    warning.textContent='Advisory calculation only. Actual components and supply are not verified. Editing the circuit removes this estimate.';
    card.append(warning);
    area.append(card);
  }
  if(issues.length)for(const issue of issues) {
    const canFocus=Array.isArray(issue.endpoints)&&issue.endpoints.length>0;
    const e=document.createElement(canFocus?'button':'div');
    e.className=issue.level==='error'?'warning error':'warning';e.textContent=issue.message;
    if(canFocus){
      e.type='button';e.classList.add('issue-jump');
      e.title='Highlight the implicated pins and switches on the circuit';
      const focused=selectedIssueKey===issueKey(issue);
      e.setAttribute('aria-pressed',String(focused));
      const action=document.createElement('span');action.className='issue-locate';
      action.textContent=focused?'Clear pin highlights':
        'Locate '+issue.endpoints.length+' pins'+(issue.switches?.length?' + '+issue.switches.length+' switches':'')+' on canvas';
      e.append(action);
      e.onclick=()=>{
        selectedIssueKey=selectedIssueKey===issueKey(issue)?null:issueKey(issue);
        selectedNet=null;selected=null;render();
        markStatus(selectedIssueKey?'Highlighted the implicated pins and switches.':'Diagnostic highlight cleared.');
      };
    }
    area.append(e);
  } else {
    const e=document.createElement('div');e.className='okay';
    e.textContent='No modeled power-net conflicts or bare-LED rail errors found. This is not a full electrical safety analysis.';
    area.append(e);
  }
  const crossings=visuals.reduce((count,v)=>count+v.arches.length,0);
  const overlaps=visuals.reduce((count,v)=>count+v.overlaps.length,0);
  if(overlaps) {
    const warning=document.createElement('div');warning.className='warning';
    warning.textContent=overlaps+' overlapping wire segment'+(overlaps===1?'':'s')+
      ' may be visually ambiguous. Reposition parts to separate them.';
    area.append(warning);
  }
  if(crossings) {
    const note=document.createElement('p');note.className='mini';
    note.textContent=crossings+' insulated crossing'+(crossings===1?'':'s')+
      ' shown as wire bridges; a crossing never creates a connection.';
    area.append(note);
  }
  const info=document.createElement('p');info.className='mini';info.textContent=diagram.components.length+' components · '+diagram.connections.length+' wires';area.append(info);
  const issueCount=issues.length+overlaps;
  $('#show-checks').textContent=issueCount?'Electrical checks ('+issueCount+')':'Electrical checks';
}
// Only navigate to GND when a physical, source-registered ground pad is
// explicitly wired in the document. Never invent a connection to another
// electrically common but unwired header contact.
function connectedBoardGround(boardId){
  const board=diagram.components.find(part=>part.id===boardId);
  if(!board)return null;
  const pins=registry.components[board.type]?.pins||[];
  const wired=new Set(diagram.connections.flatMap(wire=>[wire.from,wire.to])
    .filter(ep=>ep.component===boardId).map(ep=>ep.pin));
  return pins.find(pin=>wired.has(pin.id)&&
    (pin.role==='ground'||/^(?:GND|GROUND)(?:\W|$)/i.test(pin.signal||pin.id)))||null;
}
function boardGroundJump(boardId,style){
  const pin=connectedBoardGround(boardId);
  if(!pin)return document.createTextNode('GND');
  const button=document.createElement('button');
  button.type='button';
  button.className=style+' contact-jump';
  button.dataset.contactTarget=pin.id;
  button.textContent='GND';
  button.setAttribute('aria-label','Locate the wired GND header contact');
  button.onclick=()=>locateBoardContact(boardId,pin.id);
  return button;
}
// The physical board is an accurate full-size vector. At phone Fit its 5 mm
// parts cannot be read by sight or tapped reliably. Reuse *proven electrical
// connectivity* in the Inspector so the first step is not an empty selector.
// This is explicitly not a breadboard placement or jumper assembly drawing.
// A second, independently cropped VIEW of the existing rendered vector, not a
// second diagram. A fitted Uno becomes unreadable on phones; show the exact
// registered D contacts, resistor/LED/button and their original wire paths
// without rescaling or editing the actual circuit or exported artwork.
function appendConnectedVectorDetail(panel,inspected){
  const board=diagram.components.find(p=>p.id===inspected.board?.id);
  if(!board||!['uno-r3-populated','nano-populated'].includes(board.type))return;
  const ids=new Set([
    ...inspected.outputs.flatMap(p=>[p.resistor,p.component]),
    ...inspected.inputs.map(p=>p.component)
  ]);
  const parts=diagram.components.filter(p=>ids.has(p.id));
  if(parts.length<2||parts.length>6)return;
  const points=[];
  for(const part of parts){
    const size=CircuitRotation.size(part,definition(part));
    points.push({x:part.x-14,y:part.y-30},
      {x:part.x+size.w+14,y:part.y+size.h+14});
  }
  // Reuse the registered physical connector coordinates. The cutout never
  // guesses a header index from an SVG silhouette or draws invented jumpers.
  const pins=definition(board).pins;
  const wired=new Set([...inspected.outputs.map(p=>'D'+p.pin),
    ...inspected.inputs.map(p=>'D'+p.pin)]);
  const physical=diagram.connections.flatMap(w=>[w.from,w.to])
    .filter(end=>end.component===board.id)
    .map(end=>{const pin=pins.find(p=>p.id===end.pin);
      return pin&&wired.has((pin.signal||'').split(/[^A-Z0-9]/)[0])?xy(end):null;
    }).filter(Boolean);
  if(!physical.length)return;
  for(const p of physical)points.push({x:p.x-15,y:p.y-20},{x:p.x+15,y:p.y+25});
  const minX=Math.min(...points.map(p=>p.x))-16;
  const minY=Math.min(...points.map(p=>p.y))-18;
  const width=Math.max(...points.map(p=>p.x))-minX+16;
  const height=Math.max(...points.map(p=>p.y))-minY+18;
  if(![minX,minY,width,height].every(Number.isFinite)||width>900||height>650)return;
  const card=document.createElement('section');
  card.className='circuit-detail-card';
  card.setAttribute('aria-label','Connected hardware magnification');
  const top=document.createElement('div');top.className='circuit-detail-top';
  const heading=document.createElement('strong');
  heading.textContent='The connected hardware';
  const open=document.createElement('button');open.className='btn';
  open.type='button';open.textContent='Inspect larger';
  open.setAttribute('aria-label','Magnify these connected parts in the actual diagram');
  open.onclick=zoomToConnectedParts;
  top.append(heading,open);
  const frame=document.createElement('div');frame.className='circuit-detail-preview';
  // Cloning the rendered SVG retains every original Arduino path and precisely
  // the same electrical wires. The trimmed viewBox is only a camera; no image
  // generation, invented component or separately drawn mechanical detail.
  const original=svg.cloneNode(true);
  original.querySelector('#selection')?.remove();
  original.querySelectorAll('[data-ui]').forEach(el=>el.remove());
  // The duplicate source vector is a visual reference, not a second editor.
  // Never let its DOM identifiers contaminate normal component selection,
  // color-band inspection, or global lookup/tests for the REAL canvas.
  original.querySelectorAll('*').forEach(el=>{
    if(el.getAttribute('data-part-id')===board.id)
      el.setAttribute('data-preview-board','true');
    if(el.classList.contains('wire-ink')){
      el.classList.remove('wire-ink');
      el.classList.add('preview-wire-ink');
      el.setAttribute('data-preview-wire','true');
    }
    for(const attr of [...el.attributes])
      if(attr.name==='id'||attr.name.startsWith('data-')&&
        !attr.name.startsWith('data-preview-'))
        el.removeAttribute(attr.name);
  });
  original.removeAttribute('id');
  original.removeAttribute('style');
  // A full Uno appears at only 18% in the phone split, so the live gold
  // rings alone are too small to identify. Repeat the SAME exact reviewed
  // route in the Inspector's passive *magnification*, never in export.
  const current=getWireReview().cursor;
  const reviewed=diagram.connections[current];
  if(reviewed){
    const routes=CircuitRouting.routeAll(diagram.connections,diagram.components,registry);
    const visual=CircuitCrossings.decorate(routes)[current];
    const ends=[xy(reviewed.from),xy(reviewed.to)];
    if(visual?.d&&ends.every(Boolean)){
      const highlight=node('g',{'data-preview-review-wire':String(current),
        'pointer-events':'none'},original);
      node('path',{d:visual.d,fill:'none',stroke:'#f4ac21',
        'stroke-width':5,'vector-effect':'non-scaling-stroke',
        'stroke-linecap':'round','stroke-linejoin':'round'},highlight);
      ends.forEach((point,side)=>node('circle',{
        cx:point.x,cy:point.y,r:15,fill:'#f4ac21','fill-opacity':.15,
        stroke:'#9b6100','stroke-width':3,'vector-effect':'non-scaling-stroke',
        'data-preview-review-end':String(side)},highlight));
    }
  }
  original.setAttribute('viewBox',[minX,minY,width,height].join(' '));
  original.setAttribute('preserveAspectRatio','xMidYMid meet');
  original.setAttribute('aria-hidden','true');
  original.setAttribute('focusable','false');
  frame.append(original);
  const explanation=document.createElement('p');explanation.className='mini';
  explanation.textContent='Magnified crop of the same vector. The Uno contacts are registered; loose parts remain illustrative. Electrical connections, not physical jumper placement.';
  card.append(top,frame,explanation);
  panel.append(card);
}

// A workshop aide over the actual saved terminal pairs, not a claim that a
// physical breadboard row, component lead or jumper was visually verified.
// This sidecar never changes the circuit, its pin maps or its portable SVG.
let wireReviewMemory=null;
const WIRE_REVIEW_KEY='circuit-atlas-reviewed-wires';
function wireReviewSignature(){
  return JSON.stringify([
    diagram.components.map(p=>[p.id,p.type]),
    diagram.connections.map(w=>[w.from.component,w.from.pin,w.to.component,w.to.pin])
  ]);
}
function getWireReview(){
  const signature=wireReviewSignature();
  let saved=wireReviewMemory;
  if(!saved||saved.signature!==signature){
    try{saved=JSON.parse(localStorage.getItem(WIRE_REVIEW_KEY)||'null');}catch{saved=null;}
  }
  if(!saved||saved.signature!==signature||!Array.isArray(saved.reviewed))
    saved={signature,cursor:0,reviewed:[]};
  saved.cursor=Math.min(diagram.connections.length-1,
    Math.max(0,Number.isInteger(saved.cursor)?saved.cursor:0));
  saved.reviewed=[...new Set(saved.reviewed.filter(n=>
    Number.isInteger(n)&&n>=0&&n<diagram.connections.length))];
  wireReviewMemory=saved;
  return saved;
}
function saveWireReview(saved){
  wireReviewMemory=saved;
  try{localStorage.setItem(WIRE_REVIEW_KEY,JSON.stringify(saved));}catch{}
}
// The review card identifies a real registered connection; show that SAME
// routed path and its two literal terminal centers in the canvas.  This is a
// detachable, non-interactive UI layer: never encode it into circuit SVG/JSON.
function drawWireReviewTrace(visuals=null){
  selectionLayer.querySelector('[data-ui="review-wire-trace"]')?.remove();
  if(selected||wireMode||!diagram.connections.length||
    (window.matchMedia('(max-width:650px)').matches&&mobileCanvasFocus))return;
  const index=getWireReview().cursor;
  const pair=diagram.connections[index];
  if(!pair)return;
  const routed=visuals||
    CircuitCrossings.decorate(CircuitRouting.routeAll(diagram.connections,diagram.components,registry));
  const path=routed[index]?.d;
  const ends=[xy(pair.from),xy(pair.to)];
  if(!path||ends.some(p=>!p))return;
  const group=node('g',{'data-ui':'review-wire-trace',
    'data-wire-review-index':String(index),'pointer-events':'none'},selectionLayer);
  node('path',{d:path,fill:'none',stroke:'#f8c45b',
    'stroke-width':5,'vector-effect':'non-scaling-stroke',
    'stroke-linecap':'round','stroke-linejoin':'round',opacity:.88},group);
  // Ring size is deliberately larger at phone Fit, where true 2.54 mm
  // contacts are otherwise just a few pixels. Centers stay source-registered.
  const radius=Math.min(36,Math.max(13,10/Math.max(.1,zoom)));
  ends.forEach((point,side)=>node('circle',{
    cx:point.x,cy:point.y,r:radius,fill:'#f8c45b','fill-opacity':.12,
    stroke:'#f8c45b','stroke-width':3,'vector-effect':'non-scaling-stroke',
    'data-review-end':String(side)},group));
}
function appendConnectionWalkthrough(panel){
  if(!diagram.connections.length)return;
  const state=getWireReview(),total=diagram.connections.length,index=state.cursor;
  const pair=diagram.connections[index],completed=state.reviewed.length;
  const reviewed=state.reviewed.includes(index);
  const card=document.createElement('section');
  card.id='connection-review';card.className='connection-review';
  card.setAttribute('aria-label','Review registered electrical connections');
  // A single 44px navigation/heading row keeps the whole review card
  // reachable beneath a sticky Inspector tab on a 375px iPhone.
  const nav=document.createElement('div');nav.className='connection-review-nav';
  const previous=document.createElement('button');previous.type='button';previous.className='btn';
  previous.id='wire-review-prev';previous.textContent='←';previous.disabled=index===0;
  previous.setAttribute('aria-label','Previous registered wire');
  const title=document.createElement('div');title.className='connection-review-heading';
  const counter=document.createElement('strong');counter.id='wire-review-position';
  counter.textContent='Wire '+(index+1)+' / '+total;
  const progress=document.createElement('span');progress.id='wire-review-progress';
  progress.textContent=completed+' of '+total+' reviewed';
  progress.setAttribute('role','status');
  title.append(counter,progress);
  const next=document.createElement('button');next.type='button';next.className='btn';
  next.id='wire-review-next';next.textContent='→';next.disabled=index===total-1;
  next.setAttribute('aria-label','Next registered wire');
  const move=delta=>{
    const updated=getWireReview();
    updated.cursor=Math.max(0,Math.min(total-1,updated.cursor+delta));
    saveWireReview(updated);renderInspectorPaths();drawWireReviewTrace();
  };
  previous.onclick=()=>move(-1);next.onclick=()=>move(1);
  nav.append(previous,title,next);card.append(nav);
  const ends=document.createElement('div');ends.className='connection-review-ends';
  for(const [side,end] of [pair.from,pair.to].entries()){
    const part=diagram.components.find(p=>p.id===end.component);
    const def=part&&registry.components[part.type];
    const pin=def?.pins.find(p=>p.id===end.pin);
    const btn=document.createElement('button');btn.type='button';btn.className='connection-review-end';
    const partName=def?.category==='Boards'
      ?(part.type==='uno-r3-populated'?'Uno Rev3':part.type==='nano-populated'?'Nano':def.name)
      :(part?.label||def?.name||end.component).split(' · ')[0];
    const physical=pin?.signal||pin?.id||end.pin;
    btn.textContent=(side===0?'A · ':'B · ')+partName+' / '+physical;
    btn.title='Inspect registered '+partName+' terminal '+physical+' ['+end.pin+']';
    btn.setAttribute('aria-label',btn.title);
    btn.dataset.reviewEnd=String(side);
    if(pin)btn.onclick=()=>locateBoardContact(end.component,end.pin,false,{index,side});
    else{btn.disabled=true;btn.title='This terminal is missing from the current component registry';}
    ends.append(btn);
  }
  card.append(ends);
  const mark=document.createElement('button');mark.id='wire-review-mark';
  mark.type='button';mark.className='btn connection-review-mark';
  mark.setAttribute('aria-pressed',String(reviewed));
  mark.textContent=reviewed?'Reviewed ✓ · tap to reopen':'Mark this wire reviewed';
  mark.onclick=()=>{
    const updated=getWireReview();
    if(updated.reviewed.includes(index))
      updated.reviewed=updated.reviewed.filter(n=>n!==index);
    else{
      updated.reviewed.push(index);
      const following=Array.from({length:total},(_,offset)=>(index+1+offset)%total)
        .find(i=>!updated.reviewed.includes(i));
      if(following!==undefined)updated.cursor=following;
    }
    saveWireReview(updated);
    renderInspectorPaths();
    drawWireReviewTrace();
    document.querySelector('#wire-review-mark')?.focus();
  };
  card.append(mark);
  const note=document.createElement('p');note.className='connection-review-note';
  note.textContent='Gold trace and rings mark this exact wire and both registered ends. Not a jumper plan or electrical test.';
  card.append(note);
  panel.append(card);
}

function renderInspectorPaths(){
  const panel=$('#inspector-paths');
  if(!panel)return;
  panel.replaceChildren();
  panel.hidden=!!selected;
  if(selected)return;
  let inspected;
  try{inspected=CircuitSketch.inspect(diagram,registry);}catch{}
  const proven=!!inspected&&!inspected.errors.length&&
    !!(inspected.outputs.length||inspected.inputs.length);
  if(!proven&&!diagram.connections.length){panel.hidden=true;return;}
  const header=document.createElement('h3');
  header.textContent=proven?'Follow the connected circuit':'Direct wire connections';
  panel.append(header);
  if(proven)appendConnectedVectorDetail(panel,inspected);
  appendConnectionWalkthrough(panel);
  const text=value=>document.createTextNode(value);
  const jump=id=>{
    const part=diagram.components.find(c=>c.id===id);
    const button=document.createElement('button');
    button.type='button';button.className='path-link';
    button.dataset.inspectorTarget=id;
    button.textContent=part?.label|| (part?definition(part).name:id);
    button.setAttribute('aria-label','Zoom to '+button.textContent);
    button.onclick=()=>locatePart(id);
    return button;
  };
  const pinJump=(number,boardId)=>boardSignalJump(boardId,'D'+number,'path-link');
  // Keep the arrow physically beside the pad it identifies when a very
  // narrow phone wraps the path. Never leave an orphaned arrow on its own.
  const groundEnd=boardId=>{
    const span=document.createElement('span');
    span.className='path-ground-end';
    span.append(text(' → '),boardGroundJump(boardId,'path-link'));
    return span;
  };
  const row=kind=>{
    const el=document.createElement('div');
    el.className='inspector-path';el.dataset.inspectorPathKind=kind;
    const caption=document.createElement('small');caption.className='path-kind';
    caption.textContent=kind;el.append(caption);
    panel.append(el);
    return el;
  };
  if(proven){
    for(const branch of inspected.outputs){
      const el=row('LED OUTPUT · D'+branch.pin);
      el.append(pinJump(branch.pin,inspected.board.id),text(' → '),jump(branch.resistor),
        text(' → '),jump(branch.component),groundEnd(inspected.board.id));
    }
    for(const branch of inspected.inputs){
      const el=row('BUTTON INPUT · D'+branch.pin);
      el.append(pinJump(branch.pin,inspected.board.id),text(' → '),jump(branch.component),
        groundEnd(inspected.board.id),
        text(' · INPUT_PULLUP firmware required'));
    }
  }else{
    const pinName=endpoint=>{
      const part=diagram.components.find(c=>c.id===endpoint.component);
      const pin=part&&registry.components[part.type]?.pins.find(p=>p.id===endpoint.pin);
      return pin?.signal||endpoint.pin;
    };
    for(const wire of diagram.connections.slice(0,6)){
      const el=row('EXPLICIT WIRE');
      el.append(jump(wire.from.component),text(' '+pinName(wire.from)+' ↔ '),
        jump(wire.to.component),text(' '+pinName(wire.to)));
    }
    if(diagram.connections.length>6){
      const extra=document.createElement('p');extra.className='path-note';
      extra.textContent='Showing 6 of '+diagram.connections.length+' wires; open Electrical checks to examine all nets.';
      panel.append(extra);
    }
  }
  // Let readers inspect the literal terminal at each END of each connected
  // wire, not just a schematic chain or the center of a board. A resistor's
  // terminals are distinct nets and an unpressed switch does not join its
  // contacts. A direct connection here is electrical, NOT an instruction for
  // placing a physical jumper or for choosing a breadboard socket.
  if(diagram.connections.length){
    const detail=document.createElement('details');
    detail.id='inspector-terminal-details';
    detail.className='terminal-map';
    detail.open=terminalGuideOpen;
    detail.addEventListener('toggle',()=>{if(detail.isConnected)terminalGuideOpen=detail.open;});
    const summary=document.createElement('summary');
    summary.textContent='Exact connected terminals ('+diagram.connections.length+' wires)';
    detail.append(summary);
    const endpointButton=(end,wireIndex,side)=>{
      const part=diagram.components.find(item=>item.id===end.component);
      const def=part&&registry.components[part.type];
      const pin=def?.pins.find(item=>item.id===end.pin);
      if(!part||!pin)return document.createTextNode(end.component+' · '+end.pin);
      const board=def.category==='Boards';
      const name=board
        ? (part.type==='uno-r3-populated'?'Uno':part.type==='nano-populated'?'Nano':def.name)
        : (part.label||def.name).split(' · ')[0];
      const signal=board?(pin.signal||pin.id).split(/[\s/]+/)[0]:pin.id;
      const button=document.createElement('button');
      button.type='button';button.className='terminal-end';
      button.dataset.terminalTarget=end.component+':'+end.pin;
      button.textContent=name+' · '+signal;
      button.title=(part.label||def.name)+' / '+(pin.signal||pin.id)+' ['+pin.id+']';
      button.setAttribute('aria-label','Magnify '+button.title+' registered terminal');
      button.onclick=()=>locateBoardContact(part.id,pin.id,false,{index:wireIndex,side});
      return button;
    };
    for(const [index,wire] of diagram.connections.slice(0,12).entries()){
      const line=document.createElement('div');
      line.className='terminal-row';line.dataset.wireIndex=String(index);
      const joiner=document.createElement('span');
      joiner.className='terminal-separator';joiner.textContent='↔';
      joiner.setAttribute('aria-hidden','true');
      line.append(endpointButton(wire.from,index,0),joiner,endpointButton(wire.to,index,1));
      detail.append(line);
    }
    const note=document.createElement('p');note.className='terminal-note';
    note.textContent=(diagram.connections.length>12
      ? 'Showing 12 of '+diagram.connections.length+' connected wire pairs. '
      : '')+
      'Each row shows actual registered endpoints of one electrical connection. Not a physical jumper or breadboard-placement plan.';
    detail.append(note);
    panel.append(detail);
  }
  const disclaimer=document.createElement('p');disclaimer.className='path-note';
  disclaimer.textContent=proven
    ?'These are verified connected paths, not physical jumper instructions. Tap a component to magnify its original vector artwork.'
    :'Only literal wire endpoints are shown. No electrical behavior or physical assembly is inferred.';
  panel.append(disclaimer);
}
function inspector(routes,visuals) {
  const target=$('#details');target.replaceChildren();
  if(wireMode){
    // At phone Fit, the official header holes are too small for accurate
    // finger wiring. The editor must provide a complete exact-pin alternative.
    $('#inspector-paths').hidden=true;
    CircuitWireForm.mount(target,{
      diagram,registry,selected,firstPin,
      onPreview:(from,to)=>{
        selectionLayer.querySelectorAll('[data-ui="wire-form-preview"]').forEach(el=>el.remove());
        for(const [end,color] of [[from,'#eda94f'],[to,'#3bc2b5']]){
          if(!end)continue;
          const at=xy(end);
          if(!at)continue;
          node('circle',{cx:at.x,cy:at.y,
            r:Math.min(70,Math.max(16,14/zoom)),
            fill:'none',stroke:color,
            'stroke-width':Math.min(10,Math.max(2.5,3/zoom)),
            'pointer-events':'none','data-ui':'wire-form-preview',
            'data-physical-contact':end.component+':'+end.pin},selectionLayer);
        }
      },
      onConnect:connectExactPins
    });
    return;
  }
  renderInspectorPaths();
  // A phone fitted to a full-size Uno can make discrete parts only a few pixels
  // wide. Selection must not depend on hitting miniature SVG paths.
  if(diagram.components.length){
    const label=document.createElement('label');label.className='field-label';
    label.htmlFor='inspect-component';label.textContent='Choose a component';
    const choose=document.createElement('select');choose.className='field';choose.id='inspect-component';
    const placeholder=document.createElement('option');placeholder.value='';
    placeholder.textContent='Select a part…';choose.append(placeholder);
    for(const [index,part] of diagram.components.entries()){
      const option=document.createElement('option');option.value=part.id;
      option.textContent=(index+1)+'. '+(part.label||definition(part).name);
      choose.append(option);
    }
    if(selected?.kind==='component')choose.value=selected.id;
    choose.onchange=()=>{
      selectedBus=null;
      selected=choose.value?{kind:'component',id:choose.value}:null;
      render();
      if(selected)markStatus('Selected '+definition(diagram.components.find(p=>p.id===selected.id)).name+'. Use Rotate, Move or Zoom to this part.');
    };
    target.append(label,choose);
  }
  if(!selected) {const p=document.createElement('p');p.textContent=diagram.components.length?'Choose any component to inspect its original artwork and physical pins.':'Start with Compose or Parts to add hardware.';target.append(p);return;}
  if(selected.kind==='wire'){
    const w=diagram.connections[selected.index];if(!w)return;
    const t=document.createElement('div');t.className='info-title';t.textContent='Connection '+(selected.index+1);target.append(t);
    const m=document.createElement('div');m.className='info-meta';m.textContent=w.from.component+' / '+w.from.pin+' → '+w.to.component+' / '+w.to.pin;target.append(m);
    const route=routes[selected.index];
    const hint=document.createElement('p');hint.className='mini';
    hint.textContent=route.routed
      ? 'Automatically routed around components'+(w.waypoints?.length?' through your bend points.':'.')
      : 'Route blocked by an obstacle. Move the bend point or component to clear the wire.';
    if(!route.routed)hint.style.color='#f1a879';
    target.append(hint);
    const help=document.createElement('p');help.className='mini';
    help.textContent='Drag the gold bend handles on the canvas, or edit their coordinates below. Bend points are visual constraints, not electrical junctions.';
    target.append(help);
    const addBend=document.createElement('button');addBend.className='btn';
    addBend.id='add-waypoint';addBend.textContent='Add bend point';
    addBend.disabled=(w.waypoints?.length||0)>=12;
    addBend.onclick=()=>{
      const points=routes[selected.index]?.points||[];
      let best=null,length=0;
      // Initial bend: take the longest open middle segment. Further bends
      // are appended near the destination, preserving their ordered path.
      const existing=w.waypoints?.length||0;
      const segments=[];
      for(let j=2;j<points.length-1;j++){
        const p=points[j-1],q=points[j],distance=Math.abs(p.x-q.x)+Math.abs(p.y-q.y);
        if(distance>0)segments.push({j,p,q,distance});
      }
      const choices=existing?segments.slice(-1):segments;
      for(const {p,q,distance} of choices){
        if(distance>length){best={x:Math.round((p.x+q.x)/20)*10,y:Math.round((p.y+q.y)/20)*10};length=distance;}
      }
      if(!best){markStatus('No clear middle segment for a bend. Reposition the parts.',true);return;}
      const index=selected.index;
      commit(()=>{(diagram.connections[index].waypoints??=[]).push(best);});
      markStatus('Bend point added. Drag its gold handle or edit coordinates in the inspector.');
    };
    target.append(addBend);
    if(w.waypoints?.length){
      const clear=document.createElement('button');clear.className='btn';
      clear.id='clear-waypoints';clear.textContent='Clear bends';clear.style.marginLeft='6px';
      clear.onclick=()=>{const index=selected.index;commit(()=>{delete diagram.connections[index].waypoints;});};
      target.append(clear);
    }
    for(const [pointIndex,point] of (w.waypoints||[]).entries()){
      const row=document.createElement('div');row.className='bend-row';
      for(const axis of ['x','y']){
        const label=document.createElement('label');label.textContent='Bend '+(pointIndex+1)+' '+axis.toUpperCase();
        const input=document.createElement('input');input.type='number';input.className='field';
        input.value=point[axis];input.setAttribute('aria-label',label.textContent);
        input.onchange=()=>{
          const value=Number(input.value);
          if(!Number.isFinite(value)||Math.abs(value)>1000000){markStatus('Bend coordinate must be finite and within ±1,000,000.',true);render();return;}
          const index=selected.index;
          commit(()=>{diagram.connections[index].waypoints[pointIndex][axis]=value;});
        };
        label.append(input);row.append(label);
      }
      const remove=document.createElement('button');remove.className='btn';remove.textContent='Remove';
      remove.setAttribute('aria-label','Remove bend '+(pointIndex+1));
      remove.onclick=()=>{const index=selected.index;commit(()=>{
        diagram.connections[index].waypoints.splice(pointIndex,1);
        if(!diagram.connections[index].waypoints.length)delete diagram.connections[index].waypoints;
      });};
      row.append(remove);target.append(row);
    }
    const bridges=visuals[selected.index]?.arches.length||0;
    if(bridges){const note=document.createElement('p');note.className='mini';
      note.textContent=bridges+' bridge'+(bridges===1?'':'s')+
        ': each arc indicates a crossing without an electrical junction.';
      target.append(note);}
    return;
  }
  const part=diagram.components.find(c=>c.id===selected.id);
  if(!part)return;
  const d=definition(part);
  const title=document.createElement('div');title.className='info-title';title.textContent=d.name;target.append(title);
  const meta=document.createElement('div');meta.className='info-meta';meta.textContent=(d.subtitle||'')+' · '+CircuitRotation.angle(part)+'°';target.append(meta);
  // Always put manipulation next to the selected part, never in an offscreen
  // horizontal toolbar. Touch buttons also allow precise movement at Fit zoom.
  const actions=document.createElement('div');actions.className='part-actions';
  const rotateButton=document.createElement('button');rotateButton.type='button';
  rotateButton.className='btn primary';rotateButton.id='inspect-rotate';
  rotateButton.textContent='Rotate 90° ↻';rotateButton.onclick=rotateSelection;
  actions.append(rotateButton);
  const nudgeLabel=document.createElement('span');nudgeLabel.className='mini';
  nudgeLabel.textContent='Move 10 units';actions.append(nudgeLabel);
  const nudges=document.createElement('div');nudges.className='part-nudges';
  for(const [direction,dx,dy,symbol] of [['up',0,-10,'↑'],['left',-10,0,'←'],['down',0,10,'↓'],['right',10,0,'→']]){
    const button=document.createElement('button');button.type='button';button.className='btn';
    button.dataset.nudge=direction;button.textContent=symbol;
    button.setAttribute('aria-label','Move '+d.name+' '+direction+' 10 units');
    button.onclick=()=>{
      commit(()=>{const current=diagram.components.find(c=>c.id===part.id);if(current){current.x+=dx;current.y+=dy;}});
      markStatus('Moved '+d.name+' '+direction+' 10 units. Undo restores the position.');
    };
    nudges.append(button);
  }
  actions.append(nudges);
  // On short phones put actions immediately after the component selector.
  // Otherwise the title, import metadata and preview push Rotate offscreen.
  if(window.matchMedia('(max-width:650px)').matches)target.insertBefore(actions,title);
  else target.append(actions);
  if(part.type==='breadboard'||part.type==='breadboard-half') {
    const note=document.createElement('p');
    note.className='mini';
    note.textContent='Legacy conceptual breadboard: its hole spacing does not share the Arduino Uno’s physical scale. Convert explicitly to preserve all connected pin identities without silently changing saved projects.';
    target.append(note);
    const upgrade=document.createElement('button');
    upgrade.id='upgrade-breadboard-scale';
    upgrade.className='btn primary';
    upgrade.textContent='Correct hole pitch to 2.54 mm';
    upgrade.style.minHeight='44px';
    upgrade.onclick=()=>upgradeBreadboardScale(part.id);
    target.append(upgrade);
  }
  // Board designs retain the actual KiCad reference/value without pretending
  // that a physical land pattern identifies the underlying electronic device.
  const importedPart=Array.isArray(diagram.sourceImport?.parts)
    ?diagram.sourceImport.parts.find(item=>item?.id===part.id)
    :null;
  if(importedPart){
    const detail=document.createElement('div');detail.className='info-meta';
    detail.textContent=diagram.sourceImport?.format?.startsWith('Fritzing')
      ? 'Fritzing '+String(importedPart.reference)+' · module: '+String(importedPart.sourceModule)+
        (Array.isArray(importedPart.properties)&&importedPart.properties.length
          ? ' · '+importedPart.properties.filter(p=>p.name&&p.value).slice(0,4)
            .map(p=>String(p.name)+': '+String(p.value)).join(' · ')
          : '')
      : 'KiCad '+String(importedPart.reference)+
        (importedPart.value?' · value: '+String(importedPart.value):'')+
        ' · footprint: '+String(importedPart.sourceFootprint);
    detail.style.overflowWrap='anywhere';target.append(detail);
    if(importedPart.representation){
      const fidelity=document.createElement('div');fidelity.className='info-meta';
      fidelity.textContent='Import fidelity: '+String(importedPart.representation);
      fidelity.style.overflowWrap='anywhere';target.append(fidelity);
    }
    const arranged=diagram.sourceImport?.placement;
    if(arranged?.mode==='diagrammatic-external-gutters'&&
      (arranged.breadboard===part.id||arranged.repositioned?.some(item=>item.component===part.id))){
      const note=document.createElement('div');note.className='info-meta';
      note.textContent='Diagram layout only: parts are NOT inserted into breadboard sockets; original jumper bends and physical positions are not reproduced.';
      note.style.overflowWrap='anywhere';target.append(note);
    }
    if(importedPart.sourceBreadboardPosition){
      const sourcePosition=document.createElement('div');sourcePosition.className='info-meta';
      const pos=importedPart.sourceBreadboardPosition;
      sourcePosition.textContent='Original Fritzing view position: '+pos.x+', '+pos.y+
        ' (source drawing coordinates, not measured millimetres).';
      target.append(sourcePosition);
    }
    // Source wire instances are provenance, not physical jumper drawings.
    // Count only direct original references to this part (either direction
    // is normalized by the importer); the electrical net may contain more.
    const originalWires=diagram.sourceImport?.sourceWires;
    if(Array.isArray(originalWires)){
      const attached=originalWires.filter(w=>Array.isArray(w?.ends)&&w.ends.some(end=>
        Array.isArray(end.linkedTo)&&end.linkedTo.some(ref=>ref.instance===part.id)));
      if(attached.length){
        const trace=document.createElement('div');trace.className='info-meta';
        trace.textContent='Original Fritzing wire references: '+
          attached.map(w=>String(w.id)).join(', ')+
          '. Original source endpoints and drawing coordinates are retained in the editable project; displayed routes do not reproduce jumper bends or physical placement.';
        trace.style.overflowWrap='anywhere';target.append(trace);
      }
    }
  }
  // Physical pads are illegible when an entire board is fitted to a phone.
  // This command inspects the *actual* part geometry at a useful scale and
  // centers it; it does not alter the diagram or its export.
  const locate=document.createElement('button');locate.className='btn';
  locate.id='focus-part';
  locate.textContent=d.render==='arduino-official-vector'?'View entire board':'Zoom to this part';
  if(d.render==='arduino-official-vector')
    locate.title='Show the complete official vector including USB, board outline and physical headers';
  locate.style.marginTop='9px';
  locate.onclick=()=>{
    if(window.matchMedia('(max-width:650px)').matches)
      setMobileCanvasFocus(true,false); // No unsolicited connected-pad camera.
    // Wait until the panel is collapsed and fit() has updated the camera.
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      zoomToComponent(part);
      if(mobileCanvasFocus){
        mobileReadingActive=true;
        updateMobileReadFitButton(); // The next command must be Fit, never Read.
      }
    }));
  };
  target.append(locate);
  // Inspect full-resolution registered artwork even when the canvas is fitted
  // to a small phone. Preview uses only vetted local SVG primitives.
  const previewFrame=document.createElement('div');previewFrame.className='inspector-preview';
  const previewSize=CircuitRotation.size(part,d);
  const previewSvg=node('svg',{viewBox:`-12 -12 ${previewSize.w+24} ${previewSize.h+24}`,
    preserveAspectRatio:'xMidYMid meet',role:'img',
    'aria-label':d.name+' vector component preview'},previewFrame);
  const previewArt=node('g',{transform:CircuitRotation.localTransform(part,d)},previewSvg);
  for(const shape of CircuitResistorBands.artFor(part,diagram,d)) {
    if(!allowedTags.has(shape.tag))continue;
    node(shape.tag,artAttributes(part,d,shape),previewArt,shape.tag==='text'?shape.text:null);
  }
  const previewHighlight=node('circle',{
    cx:d.pins[0]?.x??0,cy:d.pins[0]?.y??0,r:13,
    stroke:'#cf5533','stroke-width':3,fill:'none','pointer-events':'none',
    'data-preview-pin':'true'},previewArt);
  const previewCaption=document.createElement('div');
  previewCaption.className='inspector-preview-caption';
  previewCaption.textContent=(CircuitResistorBands.forPart(part,diagram)
    ?'Modeled resistance · 4 bands, ±5% assumed; verify actual part · '
    :'Original vector artwork · ')+d.artwork.license;
  previewFrame.append(previewCaption);
  // On dense boards, find the exact physical pad by number, signal alias
  // or role, without changing the registry or the document's pin identities.
  const pinLabel=document.createElement('label');pinLabel.className='field-label';
  pinLabel.textContent=firstPin?'Connect to pin':'Start connection from pin';
  pinLabel.htmlFor='inspect-pin';target.append(pinLabel);
  const picker=document.createElement('select');picker.className='field';picker.id='inspect-pin';
  const pinSearch=d.pins.length>=12?document.createElement('input'):null;
  const pinCount=pinSearch?document.createElement('p'):null;
  if(pinSearch){
    const label=document.createElement('label');label.className='field-label';
    label.textContent='Find a pin';label.htmlFor='pin-search';
    pinSearch.id='pin-search';pinSearch.type='search';pinSearch.className='field';
    pinSearch.placeholder='Pad number, D13, GND, RESET…';
    pinSearch.setAttribute('aria-controls','inspect-pin');pinSearch.autocomplete='off';
    pinCount.id='pin-search-count';pinCount.className='pin-search-count';
    pinCount.setAttribute('role','status');pinCount.setAttribute('aria-live','polite');
    target.append(label,pinSearch,pinCount);
  }
  const fillPins=query=>{
    const previous=picker.value,matches=CircuitPinSearch.filter(d.pins,query);
    picker.replaceChildren();
    for(const pin of matches){
      const option=document.createElement('option');option.value=pin.id;
      option.textContent=pin.id+' · '+(pin.signal||pin.role);
      picker.append(option);
    }
    if(matches.some(pin=>pin.id===previous))picker.value=previous;
    picker.disabled=!matches.length;
    if(pinCount)pinCount.textContent=matches.length
      ?matches.length+' of '+d.pins.length+' pins'
      :'No matching pins. Clear the search to see all '+d.pins.length+'.';
    return matches.length;
  };
  fillPins('');
  if(selectedBus?.component===part.id && d.pins.some(pin=>pin.id===selectedBus.pin))
    picker.value=selectedBus.pin;
  // Keep tiny connector pads discoverable: preview the precise pad on the
  // canvas as the user explores the inspector's signal-labeled pin chooser.
  picker.onchange=()=>{
    selectionLayer.querySelectorAll('[data-ui="pin-preview"]').forEach(n=>n.remove());
    const pin=d.pins.find(p=>p.id===picker.value);
    if(!pin)return;
    previewHighlight.setAttribute('cx',String(pin.x));
    previewHighlight.setAttribute('cy',String(pin.y));
    previewCaption.textContent='Pad '+pin.id+(pin.signal?' · '+pin.signal:'')+' · '+d.artwork.license;
    const at=CircuitRotation.point(part,pin,d);
    node('circle',{cx:at.x,cy:at.y,r:14,
      fill:'none',stroke:'#e9a34b','stroke-width':3.5,
      'pointer-events':'none','data-ui':'pin-preview'},selectionLayer);
    markStatus('Pad '+pin.id+(pin.signal?' · '+pin.signal:'')+' · '+d.name);
  };
  const pickerButton=document.createElement('button');pickerButton.className='btn';
  pickerButton.id='connect-pin';pickerButton.style.marginTop='7px';
  pickerButton.textContent=firstPin?'Connect selected pin':'Use selected pin';
  pickerButton.onclick=()=>{
    const id=picker.value;
    if(!wireMode)setWireMode(true);
    pinClick(part.id,id);
  };
  // Keep the preview and canvas locator synchronized with the filtered choice.
  // Empty results must never permit a connection to a stale, invisible pad.
  if(pinSearch)pinSearch.oninput=()=>{
    const count=fillPins(pinSearch.value);
    pickerButton.disabled=!count;
    selectionLayer.querySelectorAll('[data-ui="pin-preview"]').forEach(n=>n.remove());
    previewHighlight.style.display=count?'':'none';
    if(count)picker.onchange();
    else previewCaption.textContent='No matching pin · '+d.artwork.license;
  };
  // Keep the actionable pin selector above the artwork on small screens.
  target.append(picker,pickerButton);
  if(d.nets?.length) {
    const probe=document.createElement('button');
    probe.className='btn';probe.id='inspect-bus';probe.style.marginTop='7px';
    probe.textContent='Show internally connected contacts';
    probe.onclick=()=>probeBus(part.id,picker.value);
    target.append(probe);
    if(selectedBus?.component===part.id) {
      const summary=CircuitBusInspector.inspect(diagram,registry,part.id,selectedBus.pin);
      const info=document.createElement('p');info.id='bus-report';info.className='mini';
      info.setAttribute('role','status');
      info.textContent=summary.internalPins.length+' internally connected contacts: '+
        summary.internalPins.join(', ')+'. '+summary.externalPins.length+
        ' externally connected component pins. Rails are not inherently powered.';
      target.append(info);
    }
  }
  target.append(previewFrame);
  const label=document.createElement('label');label.className='field-label';label.textContent='Custom label';label.htmlFor='inspect-label';target.append(label);
  const input=document.createElement('input');input.id='inspect-label';input.className='field';input.value=part.label||'';input.placeholder='Optional';
  input.onchange=()=>commit(()=>part.label=input.value.slice(0,120));
  target.append(input);
  const row=document.createElement('div');row.className='coord-row';
  for(const axis of ['x','y']){
    const wrap=document.createElement('div'),l=document.createElement('label'),box=document.createElement('input');
    l.className='field-label';l.textContent=axis.toUpperCase();box.className='field';box.type='number';box.value=part[axis];box.setAttribute('aria-label',axis+' coordinate');
    box.onchange=()=>{const v=Number(box.value);if(Number.isFinite(v))commit(()=>part[axis]=v);else render();};
    wrap.append(l,box);row.append(wrap);
  }
  target.append(row);
  const p=document.createElement('p');p.className='mini';p.textContent='Pins ('+d.pins.length+'): '+d.pins.slice(0,32).map(x=>x.id).join(', ')+(d.pins.length>32?'…':'');
  target.append(p);
  const prov=document.createElement('p');prov.className='mini';prov.textContent='Artwork: '+d.artwork.source+' · '+d.artwork.license;target.append(prov);
  if(d.artwork.sourceUrl && /^https:\/\//.test(d.artwork.sourceUrl)) {
    const link=document.createElement('a');link.href=d.artwork.sourceUrl;
    link.target='_blank';link.rel='noopener noreferrer';link.textContent='View source and attribution';
    const p=document.createElement('p');p.className='mini';p.append(link);target.append(p);
  }
  if(d.artwork.pinoutSourceUrl) {
    const note=document.createElement('p');note.className='mini';
    note.textContent='Physical connector numbers and signal names are cross-referenced to an attributed, pinned KiCad schematic symbol. Power and repeated ground pads are recognized in electrical checks.';
    target.append(note);
  }
  if(d.artwork.representation==='pcb-footprint') {
    const note=document.createElement('p');note.className='mini';
    note.textContent='PCB footprint: connector pads are physically scaled from the source. This is not a populated-component illustration.';
    target.append(note);
  }
}
function position(event) {
  const p=svg.createSVGPoint();p.x=event.clientX;p.y=event.clientY;
  return p.matrixTransform(svg.getScreenCTM().inverse());
}
function setWireMode(on) {
  wireMode=on;firstPin=null;
  if(on){
    selectedBus=null;
    // The landing page opens a full-height canvas on phones. Wire must reveal
    // the usable Inspector, not activate a mode whose controls are hidden.
    if(window.matchMedia('(max-width:650px)').matches){
      if(mobileCanvasFocus)setMobileCanvasFocus(false,false);
      setMobileTab('inspector');
      // Wire is primarily a form task. On 375px screens, a 42% inspector
      // exposes only the heading and action, not the contact selectors.
      // Temporarily allocate more height to editing, never save over the
      // person's preferred canvas/inspector ratio.
      setMobileSplit(31,false);
    }
  }else{
    CircuitWireForm.reset();
    if(window.matchMedia('(max-width:650px)').matches)
      setMobileSplit(preferredMobileCanvasShare,false);
  }
  $('#wire').setAttribute('aria-pressed',String(on));
  markStatus(on
    ?'Wire: choose two exact registered contacts in Inspector, or tap gold pads. Undo removes a connection.'
    :'Select and drag components to move them.');
  render();
}
function connectExactPins(from,to){
  const wire={from:{...from},to:{...to},color:'#c45138'};
  const proposed=structuredClone(diagram);
  proposed.connections.push(wire);
  const errors=validateDiagram(proposed);
  if(errors.length)return {error:errors[0]};
  CircuitWireForm.clearPins();
  commit(()=>{
    diagram.connections.push(wire);
    selected={kind:'wire',index:diagram.connections.length-1};
    firstPin=null;
  });
  markStatus('Connected '+from.component+' / '+from.pin+' to '+
    to.component+' / '+to.pin+'. These are electrical endpoints, not physical jumper instructions. Undo restores the diagram.');
  return {ok:true};
}
function probeBus(component,pin) {
  const result=CircuitBusInspector.inspect(diagram,registry,component,pin);
  const same=selectedBus?.component===component&&selectedBus?.pin===pin;
  selectedBus=same?null:{component,pin};
  selectedNet=same?null:result.netId;
  selected={kind:'component',id:component};
  render();
  markStatus(same?'Contact inspection cleared.':
    pin+': '+result.internalPins.length+' internally linked contacts, '+
    result.externalPins.length+' externally connected pins. No voltage assumed.');
}
function pinClick(component,pin) {
  if(!firstPin) {
    firstPin={component,pin};
    markStatus('From '+component+'/'+pin+': choose the destination pad. Escape cancels.');
    render();return;
  }
  const to={component,pin};
  if(to.component===firstPin.component&&to.pin===firstPin.pin) {
    firstPin=null;markStatus('Connection canceled.');render();return;
  }
  const wire={from:{...firstPin},to,color:'#c45138'};
  const proposed=structuredClone(diagram);
  proposed.connections.push(wire);
  const errors=validateDiagram(proposed);
  if(errors.length) {markStatus(errors[0],true);firstPin=null;render();return;}
  commit(()=>{diagram.connections.push(wire);selected={kind:'wire',index:diagram.connections.length-1};firstPin=null;});
  markStatus('Wire connected. Choose another pair of pins.');
}
// Preserve a finger-sized SVG move target as the zoom and component position
// change. Transform order converts 44 physical screen pixels to Atlas units;
// it is an editor-only overlay, not part artwork or an exported connector.
function updateCompactHandle(){
  const handle=selectionLayer.querySelector('[data-ui="compact-move-handle"]');
  if(!handle||selected?.kind!=='component')return;
  const part=diagram.components.find(p=>p.id===selected.id);
  if(!part)return;
  const size=CircuitRotation.size(part,definition(part));
  const compact=!wireMode&&Math.max(size.w,size.h)*zoom<130;
  handle.style.display=compact?'':'none';
  if(!compact)return;
  const centerX=part.x+size.w/2,centerY=part.y+size.h/2;
  const rightEdge=centerX+54/zoom;
  const offset=rightEdge>camera.x+camera.w?-32:32;
  handle.setAttribute('transform',
    'translate('+centerX+' '+centerY+') scale('+(1/zoom)+') translate('+offset+' 0)');
}
// Touch gestures live on the SVG because touch-action:none is required for
// precise component dragging. Without explicit panning, zoomed-in diagrams
// were stranded off-screen on phones and tablets.
const activeTouches=new Map();
let canvasPan=null;
let pinch=null;
// Keep one *circuit coordinate* under the moving midpoint of two fingers.
// Changing the scale around each new midpoint only zooms: it cannot translate
// the drawing when both fingers move together, and causes zoom/pan drift.
function zoomToAnchoredPoint(value,anchorX,anchorY,clientX,clientY) {
  // A finger or +/- button is an inspection zoom, not Fit: preserve the
  // established 20% lower bound. Only whole-document Fit may go below 20%.
  setZoom(value);
  const after=svg.getBoundingClientRect();
  const viewport=$('#viewport');
  viewport.scrollLeft+=after.left+(anchorX-camera.x)*zoom-clientX;
  viewport.scrollTop+=after.top+(anchorY-camera.y)*zoom-clientY;
}
// Toolbar +/- must use the *same* coordinate anchoring as a pinch; they
// choose the viewport center as the fixed screen position. Keep this wrapper
// separate from the two-finger gesture's immutable start-of-gesture anchor.
function zoomAt(value,clientX,clientY) {
  const before=svg.getBoundingClientRect();
  const anchorX=camera.x+(clientX-before.left)/Math.max(zoom,.001);
  const anchorY=camera.y+(clientY-before.top)/Math.max(zoom,.001);
  zoomToAnchoredPoint(value,anchorX,anchorY,clientX,clientY);
}
function zoomToComponent(component){
  // A previous group-reading caption describes a DIFFERENT camera target.
  // Never leave it floating over an explicitly selected full board or part.
  $('#group-reading-context').hidden=true;
  const d=definition(component),size=CircuitRotation.size(component,d);
  const viewport=$('#viewport');
  // The full populated Arduino is a physical object, not just an arbitrary
  // pan coordinate. At the old mandatory 160% "Zoom to part", its USB,
  // asymmetric outline, barrel jack and most of its headers were cut off.
  // Frame the WHOLE authenticated source vector when a board is selected.
  // Discrete components still receive their established true close-up.
  const officialBoard=d.render==='arduino-official-vector';
  const target=officialBoard
    ?Math.min(1.5,
      Math.max(.01,(viewport.clientWidth-36)/Math.max(1,size.w)),
      Math.max(.01,(viewport.clientHeight-136)/Math.max(1,size.h)))
    :Math.min(2.5,Math.max(zoom,1.6,
      Math.min(290/Math.max(1,size.w),Math.min(540,viewport.clientHeight*.8)/Math.max(1,size.h))));
  setZoom(target,officialBoard?.01:.2);
  const rect=svg.getBoundingClientRect(),frame=viewport.getBoundingClientRect();
  const centerX=rect.left+(component.x+size.w/2-camera.x)*zoom;
  const centerY=rect.top+(component.y+size.h/2-camera.y)*zoom;
  viewport.scrollLeft+=centerX-(frame.left+frame.width/2);
  viewport.scrollTop+=centerY-(frame.top+frame.height/2);
  const hint=window.matchMedia('(max-width:650px)').matches
    ?' Tap Pins to return to the pin picker.'
    :' Use Fit to return to the full circuit.';
  markStatus(officialBoard
    ?'Entire original '+d.name+' at '+Math.round(zoom*100)+
      '%. The USB, outline and all headers remain in view; Fit shows the full circuit.'+hint
    :'Viewing '+d.name+' at '+Math.round(zoom*100)+'%.'+hint);
}
function beginPinch(){
  const points=[...activeTouches.values()].slice(0,2);
  if(points.length<2)return;
  const distance=Math.hypot(points[0].x-points[1].x,points[0].y-points[1].y);
  const rect=svg.getBoundingClientRect();
  const midpointX=(points[0].x+points[1].x)/2;
  const midpointY=(points[0].y+points[1].y)/2;
  pinch={distance:Math.max(1,distance),startZoom:zoom,
    // SVG viewBox/world coordinates, not screen coordinates. No pin geometry
    // or electrical data is changed by this inspection-only gesture.
    anchorX:camera.x+(midpointX-rect.left)/Math.max(zoom,.001),
    anchorY:camera.y+(midpointY-rect.top)/Math.max(zoom,.001)};
  canvasPan=null;
  stopDrag(); // preserve any completed first-finger movement before zooming
}
// If the source vector has narrow strokes or a component is only 8 px wide
// at Fit zoom, a touch can land on the background or a wire. Choose the
// closest compact part within a 22 CSS-pixel radius without enlarging pins,
// changing circuit geometry, or masking the board's actual connector pads.
function compactPartNearTouch(event){
  if(event.pointerType!=='touch'||wireMode)return null;
  const bounds=svg.getBoundingClientRect();
  let result=null,score=Infinity;
  for(const part of diagram.components){
    const size=CircuitRotation.size(part,definition(part));
    if(Math.max(size.w,size.h)*zoom>160)continue;
    const left=bounds.left+(part.x-camera.x)*zoom;
    const top=bounds.top+(part.y-camera.y)*zoom;
    const right=left+size.w*zoom,bottom=top+size.h*zoom;
    const gapX=Math.max(left-event.clientX,0,event.clientX-right);
    const gapY=Math.max(top-event.clientY,0,event.clientY-bottom);
    if(Math.hypot(gapX,gapY)>22)continue;
    const centerDistance=Math.hypot(event.clientX-(left+right)/2,event.clientY-(top+bottom)/2);
    if(centerDistance<score){result=part;score=centerDistance;}
  }
  return result;
}
svg.addEventListener('pointerdown',event=>{
  if(!registry)return;
  const isTouch=event.pointerType==='touch';
  if(isTouch) {
    activeTouches.set(event.pointerId,{x:event.clientX,y:event.clientY});
    svg.setPointerCapture(event.pointerId);
    if(activeTouches.size>=2){readTap=null;beginPinch();event.preventDefault();return;}
  }else if(event.button===1){
    canvasPan={pointerId:event.pointerId,x:event.clientX,y:event.clientY};
    svg.setPointerCapture(event.pointerId);
    event.preventDefault();
    return;
  }
  if(event.button!==0)return;
  // BOTH phone workspaces are touch inspection surfaces. In the split Pins
  // workspace, a swipe across the populated Uno used to reposition the whole
  // wired board, even though the user's intent was to scroll the small canvas.
  // Pan on the physical artwork at Fit/Read in either phone layout. Preserve
  // explicit MOVE handles, custom wire bends, wire selection, wiring mode,
  // and probing real breadboard bus contacts as deliberate editing actions.
  const moveHandle=event.target.closest('[data-drag-part]');
  const waypointHandle=event.target.closest('[data-wire-waypoint]');
  const hitGroup=event.target.closest('[data-part-id]');
  const hitPin=event.target.closest('[data-pin]');
  const busProbe=hitPin&&hitGroup&&registry.components[
    diagram.components.find(part=>part.id===hitGroup.dataset.partId)?.type]?.nets?.length;
  const wireHit=!hitGroup&&event.target.closest('[data-wire-index]');
  if(isTouch&&window.matchMedia('(max-width:650px)').matches&&!wireMode&&
     !moveHandle&&!waypointHandle&&!busProbe&&!wireHit){
    const group=event.target.closest('[data-part-id]');
    const directlyHit=group&&diagram.components.find(part=>part.id===group.dataset.partId);
    // At 31% Fit a 5 mm LED is about 25px wide. Let a finger select
    // nearby discrete hardware even when its actual vector stroke is missed.
    // Never replace a direct hit on one small part with another small part.
    const nearby=compactPartNearTouch(event);
    const chosen=(!directlyHit||
      Math.max(...Object.values(CircuitRotation.size(directlyHit,definition(directlyHit))))*zoom>160)
      ?(nearby||directlyHit):directlyHit;
    const compact=chosen&&Math.max(
      ...Object.values(CircuitRotation.size(chosen,definition(chosen))))*zoom<130;
    readTap={pointerId:event.pointerId,x:event.clientX,y:event.clientY,
      moved:false,componentId:chosen?.id||null,
      magnifyOnTap:Boolean(mobileCanvasFocus&&compact&&!mobileReadingActive)};
    canvasPan={pointerId:event.pointerId,x:event.clientX,y:event.clientY};
    event.preventDefault();
    return;
  }
  const bend=event.target.closest('[data-wire-waypoint]');
  if(bend&&selected?.kind==='wire'){
    drag={kind:'waypoint',index:selected.index,pointIndex:Number(bend.dataset.wireWaypoint),
      before:JSON.stringify(diagram)};
    svg.setPointerCapture(event.pointerId);
    event.preventDefault();return;
  }
  const pin=event.target.closest('[data-pin]');
  const grab=event.target.closest('[data-drag-part]');
  let group=event.target.closest('[data-part-id]');
  if(grab&&!wireMode)group=[...partLayer.children].find(item=>
    item.dataset.partId===grab.dataset.dragPart)||null;
  if(!group&&isTouch&&!wireMode){
    const nearby=compactPartNearTouch(event);
    if(nearby)group=[...partLayer.children].find(item=>item.dataset.partId===nearby.id)||null;
  }
  if(isTouch&&!group&&!event.target.closest('[data-wire-index]')){
    canvasPan={pointerId:event.pointerId,x:event.clientX,y:event.clientY};
  }
  if(wireMode&&pin&&group) {
    pinClick(group.dataset.partId,pin.dataset.pin);
    return;
  }
  if(wireMode && group) {
    // Keep destination selected so its pins are available in the inspector.
    selected={kind:'component',id:group.dataset.partId};
    render();return;
  }
  if(wireMode) {firstPin=null;render();return;}
  // Tapping an exact socket in normal mode inspects its physical strip;
  // tapping the board body continues to select/move the whole component.
  if(pin&&group) {
    const part=diagram.components.find(c=>c.id===group.dataset.partId);
    if(part&&registry.components[part.type]?.nets?.length) {
      probeBus(part.id,pin.dataset.pin);
      event.preventDefault();
      return;
    }
  }
  selectedBus=null;
  if(group) {
    const component=diagram.components.find(c=>c.id===group.dataset.partId);
    if(!component)return;
    selected={kind:'component',id:component.id};
    if(isTouch){
      const size=CircuitRotation.size(component,definition(component));
      const tiny=Math.max(size.w,size.h)*zoom<130;
      markStatus('Selected '+definition(component).name+'. '+
        (tiny?'Drag the MOVE handle to reposition it.':'Drag the board to reposition it.')+
        ' Tap Rotate to turn it or Pins to inspect connectors.');
    }
    const p=position(event);
    drag={id:component.id,dx:p.x-component.x,dy:p.y-component.y,before:JSON.stringify(diagram)};
    svg.setPointerCapture(event.pointerId);
  }else{
    const wire=event.target.closest('[data-wire-index]');
    selected=wire?{kind:'wire',index:Number(wire.dataset.wireIndex)}:null;
  }
  render();
});
svg.addEventListener('pointermove',event=>{
  if(event.pointerType==='touch'&&activeTouches.has(event.pointerId)){
    activeTouches.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(pinch&&activeTouches.size>=2){
      const points=[...activeTouches.values()].slice(0,2);
      const distance=Math.hypot(points[0].x-points[1].x,points[0].y-points[1].y);
      zoomToAnchoredPoint(pinch.startZoom*distance/pinch.distance,
        pinch.anchorX,pinch.anchorY,
        (points[0].x+points[1].x)/2,(points[0].y+points[1].y)/2);
      return;
    }
  }
  if(canvasPan&&canvasPan.pointerId===event.pointerId){
    if(readTap?.pointerId===event.pointerId&&
       Math.hypot(event.clientX-readTap.x,event.clientY-readTap.y)>9)
      readTap.moved=true;
    const viewport=$('#viewport');
    viewport.scrollLeft-=event.clientX-canvasPan.x;
    viewport.scrollTop-=event.clientY-canvasPan.y;
    canvasPan.x=event.clientX;
    canvasPan.y=event.clientY;
    return;
  }
  if(!drag)return;
  if(drag.kind==='waypoint') {
    const waypoint=diagram.connections[drag.index]?.waypoints?.[drag.pointIndex];
    if(!waypoint)return;
    const p=position(event),step=event.altKey?1:10;
    waypoint.x=Math.round(p.x/step)*step;
    waypoint.y=Math.round(p.y/step)*step;
    render();return;
  }
  const component=diagram.components.find(c=>c.id===drag.id);
  if(!component)return;
  const p=position(event);
  const proposed={x:Math.round(p.x-drag.dx),y:Math.round(p.y-drag.dy)};
  // Alt allows precise free placement without magnetic alignment.
  const snapped=event.altKey
    ? {...proposed,guideX:null,guideY:null}
    : CircuitPlacement.align(component,proposed,diagram.components,registry,Math.min(14,8/zoom));
  component.x=Math.round(snapped.x*1000)/1000;
  component.y=Math.round(snapped.y*1000)/1000;
  drag.guides={x:snapped.guideX,y:snapped.guideY};
  render();
});
function stopDrag() {
  if(!drag)return;
  if(drag.before!==JSON.stringify(diagram)) {
    historyPush(drag.before);
    delete diagram.generatedDesign; // dragging a part or wire invalidates estimates
    persist();
  }
  drag=null;render();
}
function finishPointer(event) {
  if(readTap?.pointerId===event.pointerId){
    const tapped=!readTap.moved&&
      Math.hypot(event.clientX-readTap.x,event.clientY-readTap.y)<=9;
    const id=tapped?readTap.componentId:null;
    const magnify=tapped&&readTap.magnifyOnTap;
    readTap=null;
    if(id&&window.matchMedia('(max-width:650px)').matches){
      const component=diagram.components.find(part=>part.id===id);
      if(component){
        if(magnify&&mobileCanvasFocus){
          // Tap the actual thumbnail to read the SAME source vector at 250%.
          // Neither the electrical graph nor the exported SVG is rewritten.
          // A selected LED would otherwise reveal an extra Rotate action and
          // push Find off the 375px screen. Editing remains available in Pins.
          $('main').classList.add('touch-inspection');
          locatePart(id);
        }else{
          selected={kind:'component',id};
          selectedBus=null;selectedNet=null;
          render();
          markStatus('Selected '+definition(component).name+
            '. Swipe the canvas to pan without moving parts; use MOVE or the Inspector arrows to reposition.');
        }
      }
    }
  }
  if(event.pointerType==='touch'&&activeTouches.has(event.pointerId)){
    activeTouches.delete(event.pointerId);
    if(pinch&&activeTouches.size<2){
      pinch=null;
      if(activeTouches.size===1){
        const [pointerId,point]=activeTouches.entries().next().value;
        canvasPan={pointerId,x:point.x,y:point.y};
      }
    }
  }
  if(canvasPan?.pointerId===event.pointerId)canvasPan=null;
  if(!pinch)stopDrag();
}
svg.addEventListener('pointerup',finishPointer);
svg.addEventListener('pointercancel',finishPointer);

function rotateSelection(){
  if(selected?.kind!=='component')return;
  const part=diagram.components.find(p=>p.id===selected.id);
  if(!part)return;
  // Rotation is a local edit, not a request to abandon the view. In particular,
  // the old unconditional Fit collapsed a zoomed iPhone board from 160% to
  // roughly 28%, making its pins illegible again after every tap of Rotate.
  const retainedZoom=zoom;
  commit(()=>{
    const before=CircuitRotation.size(part,definition(part));
    part.rotation=(CircuitRotation.angle(part)+90)%360;
    const after=CircuitRotation.size(part,definition(part));
    part.x+=(before.w-after.w)/2;
    part.y+=(before.h-after.h)/2;
  });
  // Refresh drawing bounds so rotated artwork and wire routes cannot clip,
  // then restore the user's magnification and center the selected component.
  fit();
  setZoom(retainedZoom);
  const viewport=$('#viewport');
  const size=CircuitRotation.size(part,definition(part));
  const rect=svg.getBoundingClientRect(),frame=viewport.getBoundingClientRect();
  const centerX=rect.left+(part.x+size.w/2-camera.x)*zoom;
  const centerY=rect.top+(part.y+size.h/2-camera.y)*zoom;
  viewport.scrollLeft+=centerX-(frame.left+frame.width/2);
  viewport.scrollTop+=centerY-(frame.top+frame.height/2);
  markStatus('Rotated '+definition(part).name+' to '+part.rotation+'° at '+Math.round(zoom*100)+'% zoom. Connected wires follow original pads.');
}
function removeSelection() {
  if(!selected)return;
  selectedBus=null;
  commit(()=>{
    if(selected.kind==='wire')diagram.connections.splice(selected.index,1);
    else {
      diagram.components=diagram.components.filter(c=>c.id!==selected.id);
      diagram.connections=diagram.connections.filter(w=>w.from.component!==selected.id&&w.to.component!==selected.id);
    }
    selected=null;
  });
}

// Convert a legacy conceptual board without silently reinterpreting old saved
// connector geometry. The new model has the EXACT SAME pin IDs and internal
// conductor groups; only its physical socket locations and art change.
// Explicitly clear manually authored wire bends when the board moves.
function upgradeBreadboardScale(id,ask=true) {
  const part=diagram.components.find(c=>c.id===id);
  const replacements={'breadboard':'breadboard-254','breadboard-half':'breadboard-half-254'};
  const nextType=part&&replacements[part.type];
  if(!nextType)return null;
  const old=registry.components[part.type],replacement=registry.components[nextType];
  const oldIds=old.pins.map(p=>p.id).sort();
  const newIds=replacement.pins.map(p=>p.id).sort();
  if(JSON.stringify(oldIds)!==JSON.stringify(newIds)||
      JSON.stringify(old.nets)!==JSON.stringify(replacement.nets))
    throw Error('Cannot scale breadboard: electrical pin contract differs.');
  const attached=diagram.connections.filter(w=>w.from.component===id||w.to.component===id);
  const bends=attached.filter(w=>w.waypoints?.length).length;
  if(ask&&!confirm('Use a breadboard with genuine 2.54 mm hole spacing? The original artwork remains available via Undo. Electrical pin IDs, internal buses, and all '+attached.length+' connections are retained.'+
    (bends?' '+bends+' wire bend paths will be cleared and rerouted.':'')+
    ' The housing dimensions are illustrative, not a product-specific mechanical drawing.'))return null;
  let relocated=false;
  commit(()=>{
    const other=diagram.components.filter(c=>c.id!==id);
    const samePosition={...part,type:nextType};
    const box=CircuitPlacement.rectangle(samePosition,registry);
    if(other.some(c=>CircuitPlacement.overlaps(box,CircuitPlacement.rectangle(c,registry)))) {
      const destination=CircuitPlacement.choose(nextType,other,registry);
      part.x=destination.x;part.y=destination.y;relocated=true;
    }
    part.type=nextType;
    for(const w of attached)delete w.waypoints;
  });
  fit();
  markStatus('Board calibrated to 2.54 mm pin pitch. '+attached.length+
    ' electrical connections retained; original source shell not mechanically verified.'+
    (relocated?' Board moved to avoid overlap.':'')+
    (bends?' '+bends+' manual wire paths were recalculated.':'')+
    ' Undo restores the exact former document.');
  return {type:nextType,connections:attached.length,rerouted:bends,relocated};
}

function upgradeLegacyUno() {
  try {
    const result=CircuitLegacyUpgrade.migrate(diagram,registry);
    const errors=validateDiagram(result.diagram);
    if(errors.length)throw Error('Converted diagram did not validate: '+errors[0]);
    commit(()=>{
      diagram=result.diagram;
      selected={kind:'component',id:result.componentId};
      selectedBus=null;selectedNet=null;
    },true);
    fit();
    markStatus('Official Arduino Uno Rev3 vector now replaces the inaccurate illustration; '+
      result.remappedContacts+' wire endpoints preserved and '+result.shiftedComponents+
      ' other components repositioned. Undo restores the original drawing.');
    return result;
  } catch(error) {
    markStatus('Uno artwork upgrade: '+error.message,true);
    return null;
  }
}
// Reimporting the ORIGINAL source is the only way to recover which of the
// physical Uno GND/5V sockets a historic Fritzing sketch actually used.
// Its old Atlas export had merged distinct physical connectors into "GND"
// and "5V"; never guess a socket from electrical equivalence.
function verifyLegacyFritzingReimport(previous,replacement) {
  const old=previous.sourceImport,now=replacement.sourceImport;
  if(old?.format!=='Fritzing .fz'||now?.format!=='Fritzing .fz')
    throw Error('Choose the original Fritzing .fz or .fzz sketch.');
  const original=previous.components.filter(p=>p.type==='uno');
  if(original.length!==1||
      !old.parts?.some(p=>p.id===original[0].id&&
        p.registryType==='uno'&&p.sourceModule==='arduino_Uno_Rev3(fix)')||
      !replacement.components.some(p=>p.id===original[0].id&&p.type==='uno-r3-populated'))
    throw Error('This source cannot be matched to the legacy imported Uno.');
  const stem=name=>String(name||'').replace(/\\/g,'/').split('/').pop()
    .replace(/\.(?:fzz|fz)$/i,'').toLocaleLowerCase();
  if(stem(old.filename)!==stem(now.filename))
    throw Error('Choose '+old.filename+', not a different Fritzing sketch. Nothing was replaced.');
  const signature=entry=>(entry.parts||[]).map(p=>JSON.stringify([
    p.id,p.sourceModule,p.sourceBreadboardPosition?.x,
    p.sourceBreadboardPosition?.y,p.properties
  ])).sort();
  if(JSON.stringify(signature(old))!==JSON.stringify(signature(now)))
    throw Error('This Fritzing file has different source parts or positions. Nothing was replaced.');
  if(!Array.isArray(old.sourceWires)||!Array.isArray(now.sourceWires)||
     JSON.stringify(old.sourceWires)!==JSON.stringify(now.sourceWires))
    throw Error('The source wire records differ from this saved import. Nothing was replaced.');
  const boardId=original[0].id;
  const officialPads=new Map(registry.components['uno-r3-populated'].pins.map(p=>[p.id,p]));
  const normalizedNets=(source,physical)=>{
    if(!Array.isArray(source.nets))throw Error('The import lacks its original net records.');
    const groups=source.nets.map(net=>{
      if(!Array.isArray(net.pins))throw Error('Invalid saved Fritzing net.');
      const items=new Set();
      for(const ep of net.pins){
        if(typeof ep?.component!=='string'||typeof ep.pin!=='string')
          throw Error('Invalid saved Fritzing endpoint.');
        let pin=ep.pin;
        if(physical&&ep.component===boardId){
          const originalPad=officialPads.get(pin);
          if(!originalPad)throw Error('Unrecognized official Uno contact '+pin+'.');
          const signal=String(originalPad.signal||'');
          pin=originalPad.role==='ground'?'GND':
            signal==='5V'?'5V':/^(?:D\d+|A\d+)(?=[\s/]|$)/.exec(signal)?.[0];
          if(!pin)throw Error('Uno contact '+ep.pin+' has no verified legacy equivalent.');
        }
        items.add(ep.component+':'+pin);
      }
      return items;
    });
    // The old 22-pin illustration collapsed two physically distinct GND
    // contacts. Its importer could represent them as separate source nets;
    // the actual Uno registry now joins them internally. Compare electrical
    // connectivity after merging nets that share an identical logical socket.
    for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;){
      if([...groups[j]].some(x=>groups[i].has(x))){
        for(const item of groups[j])groups[i].add(item);
        groups.splice(j,1);i=-1;break;
      }else j++;
    }
    return groups.map(group=>[...group].sort().join('|')).sort();
  };
  if(JSON.stringify(normalizedNets(old,false))!==
     JSON.stringify(normalizedNets(now,true)))
    throw Error('The original Fritzing source has different electrical nets. Nothing was replaced.');
  return true;
}

function setDocument(data) {
  const errors=validateDiagram(data);
  if(errors.length)throw Error(errors.slice(0,4).join('; '));
  $('#net-search').value='';
  netListLimit=30;
  commit(()=>{diagram=structuredClone(data);selected=null;selectedNet=null;selectedBus=null;firstPin=null;},true);
  wireMode=false;CircuitWireForm.reset();$('#wire').setAttribute('aria-pressed','false');
  closeLibrary();fit();
  markStatus('Diagram loaded: '+diagram.components.length+' components, '+diagram.connections.length+' wires.'+
    (requiresOriginalFritzingUno(diagram)
      ?' This historic Fritzing Uno has inaccurate artwork. Reimport the genuine original .fz/.fzz to recover its physical contacts. Later Atlas edits are not carried over; Undo is available.'
      :diagram.components.some(part=>part.type==='uno')
        ?' This document contains an inaccurate old Uno illustration. Use the visible artwork upgrade control to replace it without disconnecting wires.'
        :''));
}
// Linked diagrams travel entirely in the fragment: no server or account is
// required. Multiple drafts are preserved in a bounded, restorable local stack.
const HANDOFF_BACKUP_KEY='circuit-atlas-handoff-backups';
let handoffReminderDismissed=false;
function handoffBackups(){
  const value=JSON.parse(localStorage.getItem(HANDOFF_BACKUP_KEY)||'[]');
  if(!Array.isArray(value)||value.some(item=>typeof item!=='string'))
    throw Error('Saved draft history is invalid');
  return value;
}
function clearHandoffFragment(){
  if(!location.hash.startsWith('#ca='))return;
  const clean=new URL(location.href);
  clean.hash='';
  history.replaceState(history.state,'',clean.pathname+clean.search);
}
function refreshHandoffRestore(){
  let count=0;
  try{count=handoffBackups().length;}catch{}
  $('#handoff-restore').hidden=count===0;
  $('#handoff-backup-banner').hidden=count===0||handoffReminderDismissed;
  $('#handoff-backup-banner span').textContent=count===1
    ?'Previous draft saved'
    :count+' previous drafts saved';
}
async function receiveHandoffLink(){
  if(!location.hash.startsWith('#ca='))return;
  // Reuse the banner safely after a hosted link in the same browser tab.
  // A small #ca= inline link is a different import mode and should never
  // inherit the agent-archive's public-project wording or button label.
  const prompt=$('#handoff-prompt');
  prompt.querySelector('strong').textContent='Open shared circuit?';
  prompt.querySelector('.handoff-explanation span').textContent='Your current draft will be backed up.';
  $('#handoff-accept').textContent='Open circuit';
  let incoming,previous=null;
  try{
    incoming=CircuitHandoff.decode(location.hash);
    if(incoming.components.some(part=>part?.type&&!registry.components[part.type]))
      await loadOptionalFootprints();
    const problems=validateDiagram(incoming);
    if(problems.length)throw Error(problems.slice(0,3).join('; '));
    previous=localStorage.getItem('circuit-atlas');
  }catch(error){
    markStatus('Shared link rejected: '+error.message,true);
    clearHandoffFragment();
    return;
  }
  const apply=()=>{
    try{
      if(previous!==null){
        const backups=handoffBackups();
        if(backups.length>=8)throw Error('Eight previous drafts are stored. Restore or export one before opening another link.');
        backups.push(previous);
        // Make preserving the existing local work a prerequisite to replacing it.
        localStorage.setItem(HANDOFF_BACKUP_KEY,JSON.stringify(backups));
      }
      setDocument(incoming);
      // A one-board reference without wiring is best examined alongside its
      // pin inspector. Do not inherit the first-visit demonstration's full-
      // screen reading mode and leave a large empty phone workspace. Respect
      // users with existing drafts or nontrivial circuits who chose Read.
      if(previous===null && incoming.components.length===1 &&
         incoming.connections.length===0 && mobileCanvasFocus &&
         window.matchMedia('(max-width:650px)').matches)
        setMobileCanvasFocus(false,false);
      markStatus('Opened editable linked circuit: '+incoming.components.length+
        ' components, '+incoming.connections.length+
        ' wires. Verify physical placement and electrical specifications before building.');
      handoffReminderDismissed=false;
      refreshHandoffRestore();
    }catch(error){markStatus('Shared link not opened: '+error.message,true);}
    finally{$('#handoff-prompt').hidden=true;clearHandoffFragment();}
  };
  if(previous===null)apply();
  else{
    $('#handoff-prompt').hidden=false;
    $('#handoff-accept').onclick=apply;
    $('#handoff-dismiss').onclick=()=>{
      $('#handoff-prompt').hidden=true;
      clearHandoffFragment();
      markStatus('Current local draft kept. Linked circuit was not imported.');
    };
  }
}
async function restoreHandoffDraft(){
  try{
    const backups=handoffBackups();
    if(!backups.length)throw Error('No previous draft has been saved');
    const saved=JSON.parse(backups[backups.length-1]);
    if(saved.components?.some(part=>part?.type&&!registry.components[part.type]))
      await loadOptionalFootprints();
    const problems=validateDiagram(saved);
    if(problems.length)throw Error('Previous draft is invalid: '+problems[0]);
    if(!confirm('Restore your previous local draft? The open circuit can still be recovered with Undo until reload, or by saving its SVG first.'))return;
    setDocument(saved);
    backups.pop();
    localStorage.setItem(HANDOFF_BACKUP_KEY,JSON.stringify(backups));
    handoffReminderDismissed=false;
    refreshHandoffRestore();
    markStatus('Previous local draft restored. Undo recovers the linked circuit during this session.');
  }catch(error){markStatus('Restore failed: '+error.message,true);}
}
// A larger agent-edited project may be published as a content-addressed
// archive under this same Pages origin. Always verify every byte and the
// registry contract BEFORE presenting a replace-draft action.
function clearHostedDeliveryQuery(){
  const clean=new URL(location.href);
  clean.searchParams.delete('delivery');
  history.replaceState(history.state,'',clean.pathname+clean.search+clean.hash);
}
async function receiveHostedDelivery(){
  if(!new URL(location.href).searchParams.has('delivery'))return false;
  let candidate,previous,archive;
  try{
    if(location.hash.startsWith('#ca='))
      throw Error('Choose either a hosted project or an inline circuit link, not both');
    const digest=CircuitHostedDelivery.idFromURL(location.href);
    archive=await CircuitHostedDelivery.fetchArchive(digest);
    if(!CircuitProject.isProject(archive))
      throw Error('Delivered file is not a Circuit Atlas project archive');
    if(archive.diagram?.components?.some(part=>part?.type&&!registry.components[part.type]))
      await loadOptionalFootprints();
    candidate=CircuitProject.unpack(archive,registry);
    const problems=validateDiagram(candidate);
    if(problems.length)throw Error('Project diagram failed validation: '+problems[0]);
    previous=localStorage.getItem('circuit-atlas');
    if(previous!==null && handoffBackups().length>=8)
      throw Error('Eight previous drafts are already stored. Export or restore one before opening another.');
  }catch(error){
    markStatus('Hosted project refused: '+error.message+'. Your draft is unchanged. Reload the original link to retry.',true);
    return true;
  }
  const prompt=$('#handoff-prompt');
  const publishedName=typeof archive.title==='string'&&archive.title.trim()
    ?archive.title.trim().slice(0,52):'editable project';
  prompt.querySelector('strong').textContent='Open '+publishedName+'?';
  prompt.querySelector('.handoff-explanation span').textContent=
    'Public file and registered pin contracts checked. Physical safety unverified; current draft saved.';
  $('#handoff-accept').textContent='Open project';
  const apply=()=>{
    try{
      if(previous!==null){
        const backups=handoffBackups();
        if(backups.length>=8)throw Error('Eight previous drafts are already stored');
        backups.push(previous);
        localStorage.setItem(HANDOFF_BACKUP_KEY,JSON.stringify(backups));
      }
      setDocument(candidate);
      if(previous===null && candidate.components.length===1 &&
         candidate.connections.length===0 && mobileCanvasFocus &&
         window.matchMedia('(max-width:650px)').matches)
        setMobileCanvasFocus(false,false);
      handoffReminderDismissed=false;
      refreshHandoffRestore();
      markStatus('Imported content-verified editable project: '+candidate.components.length+
        ' components, '+candidate.connections.length+
        ' electrical connections. Source evidence and physical assembly remain subject to review.');
      clearHostedDeliveryQuery();
    }catch(error){markStatus('Hosted project not opened: '+error.message,true);}
    finally{prompt.hidden=true;}
  };
  if(previous===null)apply();
  else{
    prompt.hidden=false;
    $('#handoff-accept').onclick=apply;
    $('#handoff-dismiss').onclick=()=>{
      prompt.hidden=true;
      clearHostedDeliveryQuery();
      markStatus('Current local draft retained. Hosted project was not imported.');
    };
  }
  return true;
}
// Save semantic connections inside the SVG as inert text. An SVG remains
// independently editable in vector applications; its embedded diagram permits
// a lossless return to Circuit Atlas without guessing nets from drawn lines.
// A portable SVG must lock down what its components MEAN, not merely where
// their connectors happen to be. A changed breadboard bus or pin role could
// otherwise silently alter the circuit after reopening an old drawing.
function componentContracts(kinds) {
  return Object.fromEntries(kinds.map(type=>{
    const d=registry.components[type];
    return [type,{
      size:d.size,
      pinSemantics:d.pins.map(pin=>[pin.id,pin.signal??null,pin.role??null]),
      conductiveNets:d.nets||[],
      powerPins:d.powerPins||[],
      artwork:d.artwork
    }];
  }));
}
function sameContract(a,b) {
  if(a===b)return true;
  if(Array.isArray(a)||Array.isArray(b))
    return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&
      a.every((value,i)=>sameContract(value,b[i]));
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false;
  const keys=Object.keys(a),other=Object.keys(b);
  return keys.length===other.length&&keys.every(key=>
    Object.prototype.hasOwnProperty.call(b,key)&&sameContract(a[key],b[key]));
}
function portableEnvelope() {
  const kinds=[...new Set(diagram.components.map(part=>part.type))].sort();
  return {
    format:'circuit-atlas/diagram+json',
    envelopeVersion:2,
    registrySchemaVersion:registry.schemaVersion,
    connectorGeometry:Object.fromEntries(kinds.map(type=>[
      type,registry.components[type].pins.map(pin=>[pin.id,pin.x,pin.y])
    ])),
    componentContracts:componentContracts(kinds),
    diagram:structuredClone(diagram)
  };
}
function recoverSvg(svgText) {
  if(typeof svgText!=='string'||svgText.length>10_000_000)
    throw Error('SVG is too large to import (10 MB limit).');
  if(/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(svgText))
    throw Error('SVG with a document type or entity declaration cannot be imported.');
  // DOMParser builds an inert document. Never attach untrusted SVG nodes to
  // the editor: only parse the JSON metadata and render vetted registry shapes.
  const parsed=new DOMParser().parseFromString(svgText,'image/svg+xml');
  if(parsed.documentElement?.namespaceURI!==NS||parsed.documentElement.localName!=='svg'
      ||parsed.getElementsByTagName('parsererror').length)
    throw Error('Invalid SVG document.');
  const entries=[...parsed.getElementsByTagNameNS(NS,'metadata')]
    .filter(element=>element.id==='circuit-atlas-document');
  if(entries.length!==1)throw Error('No unique Circuit Atlas diagram metadata found. Earlier vector-only exports cannot be reimported.');
  let data;
  try{data=JSON.parse(entries[0].textContent);}
  catch{throw Error('Circuit Atlas SVG contains invalid diagram metadata.');}
  if(!data||data.format!=='circuit-atlas/diagram+json'||![1,2].includes(data.envelopeVersion)||
      data.registrySchemaVersion!==registry.schemaVersion)
    throw Error('Incompatible Circuit Atlas SVG metadata or registry version.');
  const diagramData=data.diagram;
  const problems=validateDiagram(diagramData);
  if(problems.length)throw Error('Invalid embedded diagram: '+problems[0]);
  const types=[...new Set(diagramData.components.map(part=>part.type))].sort();
  if(!data.connectorGeometry||typeof data.connectorGeometry!=='object'||
     Object.keys(data.connectorGeometry).sort().join('|')!==types.join('|')||
     types.some(type=>JSON.stringify(data.connectorGeometry[type])!==
       JSON.stringify(registry.components[type].pins.map(pin=>[pin.id,pin.x,pin.y]))))
    throw Error('Connector geometry differs from the installed registry; importing could silently relocate wires.');
  if(data.envelopeVersion===2&&!sameContract(data.componentContracts,componentContracts(types)))
    throw Error('Component definitions differ from the installed registry (nets, pin roles, geometry, or artwork provenance); importing could silently change circuit meaning.');
  return diagramData;
}
function exportedSvg() {
  const copy=svg.cloneNode(true);
  copy.querySelectorAll('[data-ui],defs').forEach(element=>element.remove());
  const bg=document.createElementNS(NS,'rect');
  const bounds=documentBounds();
  bg.setAttribute('x',String(bounds.x));bg.setAttribute('y',String(bounds.y));
  bg.setAttribute('width',String(bounds.w));bg.setAttribute('height',String(bounds.h));bg.setAttribute('fill','#f7f8fa');
  copy.insertBefore(bg,copy.querySelector('#wires'));
  // Keep asset origin and licensing attached to the standalone, editable SVG.
  const assets=[...new Set(diagram.components.map(part=>part.type))].sort()
    .map(id=>({part:id,...registry.components[id].artwork}));
  const metadata=document.createElementNS(NS,'metadata');
  metadata.id='circuit-atlas-provenance';
  metadata.textContent=JSON.stringify({generator:'Circuit Atlas',assets});
  copy.insertBefore(metadata,copy.querySelector('#wires'));
  const documentMetadata=document.createElementNS(NS,'metadata');
  documentMetadata.id='circuit-atlas-document';
  documentMetadata.textContent=JSON.stringify(portableEnvelope());
  copy.insertBefore(documentMetadata,copy.querySelector('#wires'));
  copy.removeAttribute('style');
  copy.setAttribute('viewBox',bounds.x+' '+bounds.y+' '+bounds.w+' '+bounds.h);
  copy.setAttribute('width',String(bounds.w));
  copy.setAttribute('height',String(bounds.h));
  return new XMLSerializer().serializeToString(copy);
}
// An editorial wrapper, not a replacement for the working diagram.
function exportedPlateSvg() {
  const parsed=new DOMParser().parseFromString(exportedSvg(),'image/svg+xml');
  if(parsed.getElementsByTagName('parsererror').length)throw Error('Invalid source SVG');
  const root=parsed.documentElement;
  const plate=CircuitPlate.layout(documentBounds(),diagram,registry);
  const group=parsed.createElementNS(NS,'g');
  group.setAttribute('id','circuit-atlas-plate');
  for(const shape of plate.art) {
    const element=parsed.createElementNS(NS,shape.tag);
    for(const [key,value] of Object.entries(shape.attrs))
      element.setAttribute(key,String(value));
    if(shape.tag==='text')element.textContent=shape.text;
    group.appendChild(element);
  }
  // Existing diagram background covers the plate matte only inside its bounds;
  // original pins, circuits, attribution metadata and electrical model survive.
  const drawingBackground=[...root.children].find(element=>
    element.localName==='rect'&&element.getAttribute('fill')==='#f7f8fa');
  root.insertBefore(group,drawingBackground||root.firstChild);
  const box=plate.page;
  root.setAttribute('viewBox',[box.x,box.y,box.w,box.h].join(' '));
  root.setAttribute('width',String(box.w));
  root.setAttribute('height',String(box.h));
  const title=root.querySelector('title');
  if(title)title.textContent='Circuit Atlas · editable publication plate';
  return new XMLSerializer().serializeToString(root);
}
function download(filename,content,type) {
  const url=URL.createObjectURL(new Blob([content],{type}));
  const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
}
function documentBounds() {
  if(!diagram.components.length)return {x:0,y:0,w:DRAW_WIDTH,h:DRAW_HEIGHT};
  const inset=58;
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const part of diagram.components) {
    const d=definition(part);
    left=Math.min(left,part.x);top=Math.min(top,part.y);
    const rotated=CircuitRotation.size(part,d);
    right=Math.max(right,part.x+rotated.w);
    bottom=Math.max(bottom,part.y+rotated.h);
  }
  // Routes may detour beyond every part: include them to prevent clipped wires.
  // The outer margin also accommodates the 8-unit crossing-arc curvature.
  for(const route of CircuitRouting.routeAll(diagram.connections,diagram.components,registry)) {
    for(const point of route.points) {
      left=Math.min(left,point.x);top=Math.min(top,point.y);
      right=Math.max(right,point.x);bottom=Math.max(bottom,point.y);
    }
  }
  return {x:Math.floor(left-inset),y:Math.floor(top-inset),
          w:Math.ceil(Math.max(280,right-left+inset*2)),
          h:Math.ceil(Math.max(230,bottom-top+inset*2))};
}
function setZoom(value,minimum=.2) {
  // A whole-circuit overview may need less than 20% on a narrow phone.
  // The normal zoom controls retain a 20% floor for interactive inspection.
  fitRequested=false;
  zoom=Math.max(minimum,Math.min(2.5,value));
  svg.style.width=(camera.w*zoom)+'px';
  svg.style.height=(camera.h*zoom)+'px';
  $('#zoom-label').textContent=Math.round(zoom*100)+'%';
  updateCompactHandle();
  updateOverviewWiringVisibility();
  physicalMap?.schedule();
}
function fit() {
  $('#group-reading-context').hidden=true;
  camera=documentBounds();
  svg.setAttribute('viewBox',camera.x+' '+camera.y+' '+camera.w+' '+camera.h);
  // The on-screen graph-paper grid must follow fitted content, including
  // wide Arduino footprints beyond the original 1000 by 700 sheet.
  const grid=svg.querySelector('[data-ui="grid"]');
  if(grid)for(const [attr,value] of Object.entries({
    x:camera.x,y:camera.y,width:camera.w,height:camera.h
  }))grid.setAttribute(attr,String(value));
  const viewport=$('#viewport');
  fitRequested=true;
  // A CSS breakpoint or keyboard may temporarily report a 0px-height canvas.
  // Do not turn that incomplete measurement into a destructive 1% camera.
  // The ResizeObserver below retries after the actual layout is established.
  if(viewport.clientWidth<160||viewport.clientHeight<145)return;
  // Fit must mean *all* connected parts are visible, even with eight outputs,
  // several controls, or imported artwork far apart. The former hard 20%
  // zoom floor silently cropped large circuits while calling the result Fit.
  // Keep an 8px margin at each phone edge; desktop retains its established
  // breathing room. Never force distorted footprints to fill the viewport.
  const horizontalGutter=window.matchMedia('(max-width:650px)').matches?16:42;
  const overviewScale=Math.min(1.5,
    (viewport.clientWidth-horizontalGutter)/camera.w,
    (viewport.clientHeight-95)/camera.h);
  setZoom(overviewScale,.01);
  fitRequested=true;
  // Read and component magnification pan the scroll container. Fit is a full
  // overview, so clear stale pan BEFORE measuring the map. Otherwise an old
  // scroll offset can make its safety-clearance test hide the map permanently.
  viewport.scrollLeft=0;
  viewport.scrollTop=0;
  physicalMap?.reset();
  // Any programmatic fit (new document, opening another example, rotation,
  // etc.) is an overview too. Keep the focused toolbar truthful.
  if(mobileCanvasFocus){
    mobileReadingActive=false;
    updateMobileReadFitButton();
    // Flex margins and scroll clamping settle during layout. Re-check only
    // after that layout; a premature overlap rejection must not stick.
    requestAnimationFrame(()=>requestAnimationFrame(updateOverviewWiringVisibility));
  }
}
function scheduleResponsiveFit(){
  if(responsiveFitScheduled||!fitRequested)return;
  responsiveFitScheduled=true;
  // Run after the breakpoint, flex rows and status docking have all settled.
  // A fresh viewport ResizeObserver notification can request another pass.
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    responsiveFitScheduled=false;
    if(fitRequested)fit();
  }));
}
function closeLibrary(restoreFocus=false){
  $('#library-panel').classList.remove('open');
  $('#library-scrim').classList.remove('open');
  $('#toggle-library').setAttribute('aria-expanded','false');
  if(restoreFocus)$('#toggle-library').focus();
}
// On narrow screens, the user controls how much space belongs to the canvas.
// A real grid row separator avoids drawing over the inspector's pin picker.
let mobileCanvasShare=58;
let preferredMobileCanvasShare=58;
let mobileSplitCustomized=false;
let autoInspectorPreviewSplit=false;
let mobileCanvasFocus=false;
let mobileReadingActive=false;
let mobileFocusTransition=0;
// The live status belongs to the inspector when it is visible beside the
// mobile canvas. A sticky status inside the small split canvas covered the
// official Uno's real USB/header art. Move the ONE accessible status node,
// never duplicate aria-live announcements or obscure the physical vector.
function dockStatusForLayout(){
  const status=$('#status');
  const mobileSplit=window.matchMedia('(max-width:650px)').matches&&!mobileCanvasFocus;
  if(mobileSplit){
    const panel=$('.panel-right');
    // Keep the Rotate and directional controls above the fold at 375px.
    // Dock after the inspector/check content, never before those actions.
    if(status.parentElement!==panel||status.nextElementSibling)
      panel.append(status);
  }else if(status.parentElement!==$('#viewport')){
    $('#viewport').append(status);
  }
  updateOverviewWiringVisibility();
}
// On a focused phone canvas, the same toolbar slot switches between a legible
// close-up and the whole circuit. The separate Pins button always returns to
// the electrical inspector, so an overview must not become a dead end.
// A compact, persistent, *electrical* companion to the physical Uno at phone Fit.
// At 28% the original populated hardware is recognizable but discrete devices
// cannot be read. These paths are derived from checked wiring, never inferred
// from visual proximity or substituted into the physical SVG.
function updateOverviewWiringVisibility(){
  const panel=$('#overview-wiring');
  if(!panel)return;
  const shouldShow=mobileCanvasFocus&&!mobileReadingActive&&zoom<=.55&&
    $('#viewport').clientHeight>=470&&!!panel.querySelector('.overview-row');
  panel.hidden=!shouldShow;
  if(!shouldShow)return;
  // A long Compose explanation can occupy the space otherwise used by the
  // new one-tap button. Preserve the original verified connection map first:
  // collapse only that shortcut before considering hiding the whole panel.
  panel.classList.remove('overview-compact');
  const viewport=$('#viewport').getBoundingClientRect();
  const status=$('#status').getBoundingClientRect();
  // The status may wrap to three lines after Compose. A fixed 70px bottom
  // offset covered its first line even though the short Fit status passed tests.
  // Position the map above the ACTUAL status, not its assumed height.
  panel.style.bottom=Math.max(70,Math.ceil(viewport.bottom-status.top+9))+'px';
  const controls=$('.workspace-controls').getBoundingClientRect();
  const crowded=()=>{
    const bounds=panel.getBoundingClientRect();
    return bounds.bottom>status.top-7 ||
      bounds.top<svg.getBoundingClientRect().bottom+7 ||
      bounds.top<controls.bottom+7;
  };
  // Do not let the shortcut erase existing electrical guidance on a phone.
  if(crowded()&&panel.querySelector('#overview-view-parts'))
    panel.classList.add('overview-compact');
  // Never trade manufacturer artwork or a readable status for a helper map.
  // Very short screens can use Find instead.
  if(crowded())panel.hidden=true;
}
// Mobile group reading works for arbitrary connected diagrams too. A code
// generator's topology check is NOT a prerequisite for viewing literal wires:
// for unsupported/imported circuits we select only small components appearing
// at explicit wire endpoints, never inventing an electrical chain. Boards and
// large breadboards remain at their real physical scale in Fit/Read.
function readableWiredParts(inspected){
  const proven=!!inspected&&!inspected.errors?.length&&
    !!(inspected.outputs?.length||inspected.inputs?.length);
  const ids=proven
    ?new Set([...inspected.outputs.flatMap(path=>[path.resistor,path.component]),
      ...inspected.inputs.map(path=>path.component)])
    :new Set(diagram.connections.flatMap(wire=>[wire.from.component,wire.to.component]));
  const parts=diagram.components.filter(part=>{
    if(!ids.has(part.id))return false;
    const def=definition(part),size=CircuitRotation.size(part,def);
    return def.category!=='Boards'&&size.w<=240&&size.h<=240;
  });
  return parts.length>=2&&parts.length<=12?parts:[];
}
function refreshOverviewWiring(){
  const panel=$('#overview-wiring');
  if(!panel)return;
  panel.replaceChildren();
  let inspected;
  try{inspected=CircuitSketch.inspect(diagram,registry);}catch{}
  // Never infer an LED/button chain from merely adjacent artwork or a wire.
  // When Sketch cannot prove a chain, show the literal wire endpoints instead
  // of leaving owners of arbitrary/imported circuits with an unreadable Fit.
  const proven=!!inspected&&!inspected.errors.length&&
    !!(inspected.outputs.length||inspected.inputs.length);
  if(!proven&&!diagram.connections.length){
    updateOverviewWiringVisibility();
    return;
  }
  const heading=document.createElement('div');
  heading.className='overview-heading';
  const headingText=document.createElement('span');
  headingText.className='overview-heading-text';
  headingText.textContent=proven?'Connected paths · not a jumper plan':
    'Direct wires · no circuit behavior inferred';
  heading.append(headingText);
  // At 375px Fit, these same three devices occupy only a few pixels each.
  // Offer a direct path to their real source-vector close-up, instead of
  // requiring Find > View connected parts together. This is a camera-only
  // operation; the actual Uno and its physical terminals are unchanged.
  if(readableWiredParts(proven?inspected:null).length>=2){
    const viewParts=document.createElement('button');
    viewParts.type='button';
    viewParts.id='overview-view-parts';
    viewParts.className='overview-view-parts';
    viewParts.textContent='View parts';
    viewParts.title='Magnify the original vector artwork of wired small parts together';
    viewParts.setAttribute('aria-label','Magnify the physically registered artwork of wired small parts');
    viewParts.onclick=zoomToConnectedParts;
    heading.append(viewParts);
  }
  panel.append(heading);
  const rows=document.createElement('div');rows.className='overview-rows';
  panel.append(rows);
  const jump=(id)=>{
    const part=diagram.components.find(item=>item.id===id);
    const button=document.createElement('button');
    button.type='button';button.className='overview-jump';
    button.dataset.overviewTarget=id;
    button.textContent=part?.label||definition(part).name;
    button.setAttribute('aria-label','Magnify '+button.textContent);
    button.onclick=()=>{
      // The Fit ribbon is an inspection tool, not an edit request.
      // Otherwise selecting R1 reveals canvas Rotate, clips Find at 375px,
      // and makes the next Read return to that resistor rather than Uno D3.
      $('main').classList.add('touch-inspection');
      locatePart(id);
    };
    return button;
  };
  const text=(value)=>document.createTextNode(value);
  const pinJump=number=>boardSignalJump(inspected.board.id,'D'+number,'overview-jump');
  const groundJump=()=>boardGroundJump(inspected.board.id,'overview-jump');
  if(proven){
    for(const branch of inspected.outputs){
      const row=document.createElement('div');
      row.className='overview-row';row.dataset.pathKind='LED';
      row.append(pinJump(branch.pin),text(' → '),jump(branch.resistor),
        text(' → '),jump(branch.component),text(' → '),groundJump());
      rows.append(row);
    }
    for(const branch of inspected.inputs){
      const row=document.createElement('div');
      row.className='overview-row';row.dataset.pathKind='button';
      row.append(pinJump(branch.pin),text(' → '),jump(branch.component),text(' → '),groundJump());
      rows.append(row);
    }
  }else{
    // These rows describe only explicit wires. A resistor does NOT transmit
    // the same net across its two terminals; a switch is not assumed closed.
    // Display the registered signal name when one exists, otherwise its
    // literal connector ID. Never silently relabel a physical Uno contact.
    const pinName=endpoint=>{
      const part=diagram.components.find(part=>part.id===endpoint.component);
      const pin=part&&registry.components[part.type]?.pins.find(p=>p.id===endpoint.pin);
      return pin?.signal||endpoint.pin;
    };
    for(const wire of diagram.connections.slice(0,30)){
      const row=document.createElement('div');
      row.className='overview-row';row.dataset.pathKind='wire';
      row.append(jump(wire.from.component),text(' '+pinName(wire.from)+' ↔ '),
        jump(wire.to.component),text(' '+pinName(wire.to)));
      rows.append(row);
    }
    if(diagram.connections.length>30){
      const note=document.createElement('div');
      note.className='overview-note';
      note.textContent='Showing 30 of '+diagram.connections.length+' direct wires. Open Pins for all connections.';
      rows.append(note);
    }
  }
  updateOverviewWiringVisibility();
}
// A connected imported or unfinished circuit may not match a known Arduino
// sketch. Trace its LITERAL registered wire ends instead of hiding navigation.
// A half-built LED circuit is not certified by this fallback: no inferred
// series chain, switch behavior or physical jumper location is introduced.
function directWireTraceStops(){
  const parts=new Map(diagram.components.map(part=>[part.id,part]));
  const stops=[];
  for(const [wireIndex,wire] of diagram.connections.entries()){
    for(const [side,end] of [wire.from,wire.to].entries()){
      const part=parts.get(end.component);
      // The deprecated 230x320 Uno is deliberately conceptual. Do not
      // present its invented connector positions as a real pin-inspection tour.
      // The saved document can be upgraded/reimported through its warning.
      if(part?.type==='uno')return [];
      const def=part&&registry.components[part.type];
      const pin=def?.pins.find(item=>item.id===end.pin);
      const position=part&&pin&&CircuitRotation.point(part,pin,def);
      // Never advertise a point when the original document/registry cannot
      // substantiate BOTH ends of every represented wire.
      if(!position||!Number.isFinite(position.x)||!Number.isFinite(position.y))
        return [];
      const shortName=def.category==='Boards'
        ?(part.type==='uno-r3-populated'?'Uno':part.type==='nano-populated'?'Nano':def.name)
        :(part.label||def.name);
      stops.push({kind:'contact',boardId:part.id,pinId:pin.id,
        mode:'direct',wireIndex,side,
        label:shortName+' · '+(pin.signal||pin.id)+' (direct wire '+(wireIndex+1)+')'});
    }
  }
  return stops;
}
// Use Sketch's verified, readable route when possible. Fall back only to
// document wires with registered pads, never to visual proximity.
function verifiedTraceStops(){
  let inspected;
  try{inspected=CircuitSketch.inspect(diagram,registry);}catch{}
  if(!inspected||inspected.errors.length||!inspected.board)
    return directWireTraceStops();
  const board=diagram.components.find(c=>c.id===inspected.board.id);
  const pins=board&&registry.components[board.type]?.pins;
  if(!pins)return [];
  const pinStop=number=>{
    const name='D'+number;
    const pin=pins.find(p=>String(p.signal||'').toUpperCase().split(/[^A-Z0-9]+/).includes(name));
    return pin?{kind:'contact',boardId:board.id,pinId:pin.id,label:name+' contact'}:null;
  };
  const partStop=id=>{
    const part=diagram.components.find(c=>c.id===id);
    return part?{kind:'part',partId:id,label:part.label||definition(part).name}:null;
  };
  const ground=connectedBoardGround(board.id);
  const groundStop=ground?{
    kind:'contact',boardId:board.id,pinId:ground.id,label:'GND contact'
  }:null;
  const stops=[];
  for(const output of inspected.outputs){
    stops.push(pinStop(output.pin),partStop(output.resistor),partStop(output.component));
    if(groundStop)stops.push(groundStop);
  }
  for(const input of inspected.inputs){
    stops.push(pinStop(input.pin),partStop(input.component));
    if(groundStop)stops.push(groundStop);
  }
  return stops.length>1&&stops.every(Boolean)?stops:directWireTraceStops();
}
function refreshTraceButton(){
  const button=$('#trace-next');
  if(!button)return;
  const stops=verifiedTraceStops();
  const fingerprint=stops.map(stop=>stop.kind+':' + (stop.pinId||stop.partId)+':'+
    (stop.boardId||'')+':'+(stop.mode||'proven')+':'+(stop.wireIndex??'')+':'+(stop.side??'')).join('|');
  if(fingerprint!==traceFingerprint){traceFingerprint=fingerprint;traceIndex=-1;}
  const shown=window.matchMedia('(min-width:375px) and (max-width:650px)').matches&&
    mobileCanvasFocus&&stops.length>1;
  button.hidden=!shown;
  // The tour is a read-only surface. Selected resistors/LEDs otherwise
  // reveal an extra Rotate button and push Find off a 375px screen. The
  // ordinary Pins inspector retains the intentional editing command.
  $('main').classList.toggle('trace-inspection',shown&&traceIndex>=0);
  if(!shown)return;
  const next=(traceIndex+1)%stops.length;
  button.textContent=traceIndex<0?'Trace':'→ '+(next+1)+'/'+stops.length;
  button.setAttribute('aria-label',
    'Magnify '+stops[next].label+', inspection stop '+(next+1)+' of '+stops.length);
  button.title='Inspect '+stops[next].label+' ('+(next+1)+' of '+stops.length+
    '). '+(stops[next].mode==='direct'?'Direct documented wire, not verified circuit behavior. ':
      'Verified electrical path. ')+'Not physical jumper placement.';
}
function traceNext(){
  const stops=verifiedTraceStops();
  if(stops.length<2)return;
  traceIndex=(traceIndex+1)%stops.length;
  const stop=stops[traceIndex];
  if(stop.kind==='contact')locateBoardContact(stop.boardId,stop.pinId,true,
    stop.mode==='direct'?{index:stop.wireIndex,side:stop.side}:null);
  else locatePart(stop.partId,true);
  refreshTraceButton();
  const navigation=contactNavigation,stopNumber=traceIndex+1;
  // A rapid second tap or exit to Fit must not resurrect an obsolete status.
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(navigation!==contactNavigation||traceIndex+1!==stopNumber)return;
    const meaning=stop.mode==='direct'
      ?'Direct wire '+(stop.wireIndex+1)+' of '+diagram.connections.length+
        ', end '+(stop.side+1)+': '+stop.label+
        '. These are literal contacts, not verified behavior or jumper placement.'
      :'Trace '+stopNumber+'/'+stops.length+': '+stop.label+
        '. Gold outlines directly attached diagram wires, not physical jumper placement.';
    markStatus(meaning+' Fit returns to the full board.');
  }));
}
function updateMobileReadFitButton(){
  // During magnified reading, let the physical vector occupy the viewport.
  // The live status stays accessible *after* the drawing instead of hovering
  // over the USB, real pads or wires at the bottom of the phone.
  $('main').classList.toggle('canvas-reading',mobileCanvasFocus&&mobileReadingActive);
  const button=$('#zoom-fit');
  const canRead=mobileCanvasFocus&&!mobileReadingActive;
  button.textContent=canRead?'Read':'Fit';
  button.setAttribute('aria-label',canRead
    ?'Magnify actual connected pins again'
    :'Fit the complete circuit in the canvas');
  button.title=canRead?'Return to the connected-pad close-up':'See the whole circuit';
  updateOverviewWiringVisibility();
  refreshTraceButton();
}
// Focus is deliberately transient: returning to Details restores the exact
// inspector split, while a newly opened session starts with both workspaces.
// Reading mode is deliberately distinct from Fit: at 375px a genuine 1049-unit
// Uno would otherwise be reduced to ~28%, with almost unreadable pad and wire
// detail. Keep the real vector and electrical coordinates, but pan the canvas
// to the actual connected board pads at a legible scale. Fit remains available
// for the complete, unclipped circuit overview.
function focusReadableCircuit(){
  $('#group-reading-context').hidden=true;
  if(!mobileCanvasFocus||!window.matchMedia('(max-width:650px)').matches)return;
  const active=selected?.kind==='component'
    ?diagram.components.find(part=>part.id===selected.id):null;
  const board=diagram.components.find(part=>
    part.type==='uno-r3-populated'||part.type==='nano-populated');
  if(!board&&!active){
    markStatus('Nothing to read yet. Add an Arduino or choose a component.',true);
    return;
  }
  mobileReadingActive=true;
  updateMobileReadFitButton();
  if(active&&active!==board){zoomToComponent(active);return;}
  if(!board){zoomToComponent(active);return;}
  // The mean of all connected pads can fall in the middle of the board,
  // or leave the first actual D-pin at the edge of a 375px reading viewport.
  // Start on a *wired, registered* digital contact, never a synthetic point.
  // A valid other connection is the fallback for arbitrary wiring.
  const pins=registry.components[board.type].pins;
  const connected=diagram.connections.flatMap(wire=>[wire.from,wire.to])
    .filter(endpoint=>endpoint.component===board.id)
    .map(endpoint=>{
      const pin=pins.find(pin=>pin.id===endpoint.pin);
      const point=pin&&xy(endpoint);
      return pin&&point?{pin,point}:null;
    }).filter(Boolean);
  const readablePad=connected.find(item=>/^D\d+\b/i.test(item.pin.signal||''))||connected[0];
  const size=CircuitRotation.size(board,definition(board));
  const point=readablePad?.point||{x:board.x+size.w/2,y:board.y+size.h/2};
  focusedContact=readablePad?{component:board.id,pin:readablePad.pin.id}:null;
  render();
  const viewport=$('#viewport');
  // At 62% the manufacturer pin lettering is still nearly unreadable.
  // Give Read a genuine 115% inspection scale; Fit remains the full overview.
  setZoom(Math.max(zoom,1.15));
  // A 24% full-circuit thumbnail is not a usable hardware inspection.
  // Explain the deliberate crop at the point of reading, where the docked
  // status (below a much larger SVG) can no longer be seen.
  const readingNote=$('#group-reading-context');
  readingNote.textContent=(readablePad
    ? definition(board).name+' · '+(readablePad.pin.signal||readablePad.pin.id)+' connected contact'
    : definition(board).name+' · board close-up')+
    ' at '+Math.round(zoom*100)+'%. Drag to explore; Fit shows all parts; Trace visits wire ends. Not jumper placement.';
  readingNote.hidden=false;
  const frame=viewport.getBoundingClientRect(),rect=svg.getBoundingClientRect();
  viewport.scrollLeft+=rect.left+(point.x-camera.x)*zoom-(frame.left+frame.width/2);
  viewport.scrollTop+=rect.top+(point.y-camera.y)*zoom-(frame.top+frame.height/2);
  markStatus(readablePad
    ?'Reading actual wired '+(readablePad.pin.signal||readablePad.pin.id)+
      ' board contact at '+Math.round(zoom*100)+
      '%. Orange ring marks the contact. Drag to explore; Fit shows every connection.'
    :'Reading the official board at '+Math.round(zoom*100)+'%. Drag to explore; Fit shows the full drawing.');
}
// A fresh Compose needs the *circuit* to be legible, not an enormous crop of
// empty PCB. Frame genuine discrete component outlines and the physically
// registered digital header pads together. This is a camera change only.
function focusReadableComposition(){
  if(!mobileCanvasFocus||!window.matchMedia('(max-width:650px)').matches)return;
  const board=diagram.components.find(part=>
    part.type==='uno-r3-populated'||part.type==='nano-populated');
  const companions=diagram.components.filter(part=>part!==board);
  // An explicitly requested bare Uno is a whole physical object, not a
  // circuit detail. Do not replace its source-verified USB/outline with a
  // meaningless 115% crop of the unconnected middle of the PCB. Read remains
  // available on demand to inspect the real header at full size.
  if(board&&!companions.length){
    markStatus('Unwired '+(board.type==='uno-r3-populated'?'Uno Rev3':'Nano')+
      ' shown in full at '+Math.round(zoom*100)+
      '%. Read magnifies the real board; Find locates physical pins.');
    return;
  }
  if(!board||companions.length>6){
    focusReadableCircuit();
    return;
  }
  const bounds=[];
  for(const part of companions){
    const size=CircuitRotation.size(part,definition(part));
    bounds.push({x:part.x-24,y:part.y-36},
      {x:part.x+size.w+24,y:part.y+size.h+24});
  }
  const digitalEnds=diagram.connections.flatMap(w=>[w.from,w.to])
    .filter(end=>end.component===board.id)
    .map(end=>{
      const pin=definition(board).pins.find(p=>p.id===end.pin);
      return pin&&/^D\d+\b/.test(pin.signal||'')?{pin,point:xy(end)}:null;
    }).filter(Boolean);
  for(const item of digitalEnds)
    bounds.push({x:item.point.x-25,y:item.point.y-32},
      {x:item.point.x+25,y:item.point.y+25});
  if(!bounds.length){focusReadableCircuit();return;}
  const left=Math.min(...bounds.map(p=>p.x)),right=Math.max(...bounds.map(p=>p.x));
  const top=Math.min(...bounds.map(p=>p.y)),bottom=Math.max(...bounds.map(p=>p.y));
  const viewport=$('#viewport');
  // Reserve real room for the zoom rail, the persistent explanation and
  // touch panning. Never stretch the manufacturer's original vector.
  const scale=Math.min(1.15,(viewport.clientWidth-40)/(right-left),
    (viewport.clientHeight-180)/(bottom-top));
  if(!Number.isFinite(scale)||scale<.45){focusReadableCircuit();return;}
  mobileReadingActive=true;
  focusedContact=digitalEnds.length
    ?{component:board.id,pin:digitalEnds[0].pin.id}:null;
  updateMobileReadFitButton();
  render();
  setZoom(scale);
  const note=$('#group-reading-context');
  const signals=[...new Set(digitalEnds.map(item=>
    (item.pin.signal||item.pin.id).split(' ')[0]))].join(' + ');
  note.textContent='Parts + '+(board.type==='uno-r3-populated'?'Uno Rev3':'Nano')+
    ' '+signals+' · '+Math.round(zoom*100)+
    '%. Drag to inspect; Fit shows the whole circuit. Not a physical jumper plan.';
  note.hidden=false;
  const rect=svg.getBoundingClientRect(),frame=viewport.getBoundingClientRect();
  const center={x:(left+right)/2,y:(top+bottom)/2};
  viewport.scrollLeft+=rect.left+(center.x-camera.x)*zoom-(frame.left+frame.width/2);
  viewport.scrollTop+=rect.top+(center.y-camera.y)*zoom-(frame.top+frame.height/2);
  markStatus('Readable circuit detail at '+Math.round(zoom*100)+
    '%. The real connected parts and header are enlarged; Fit shows all wires and the whole Uno.');
}
// On a verified small circuit, Read should show the real attached devices
// AND the physical Arduino header, not a giant patch of empty board. This
// remains a camera-only decision: arbitrary/imported wiring never receives an
// invented topology or a fabricated assembly view.
function focusPreferredCircuit(){
  const board=diagram.components.find(part=>
    part.type==='uno-r3-populated'||part.type==='nano-populated');
  const companions=diagram.components.filter(part=>part!==board);
  if(board&&companions.length>0&&companions.length<=6){
    let inspected;
    try{inspected=CircuitSketch.inspect(diagram,registry);}catch{}
    if(inspected&&!inspected.errors?.length&&
       (inspected.outputs?.length||inspected.inputs?.length)){
      focusReadableComposition();
      return;
    }
  }
  focusReadableCircuit();
}
function setMobileCanvasFocus(on,readImmediately=true){
  ++contactNavigation;
  const transition=++mobileFocusTransition;
  // Pins is a workspace switch, not a request to throw away the close-up.
  // Preserve the exact source-vector camera point under the viewport centre.
  // A user inspecting a physical D3/GND header at 250% must not be sent
  // back to an unreadable 24% board merely to open the pin inspector.
  const preserveView=mobileCanvasFocus&&!on&&mobileReadingActive;
  const oldViewport=$('#viewport').getBoundingClientRect();
  const oldDrawing=svg.getBoundingClientRect();
  const readingCamera=preserveView?{
    x:camera.x+(oldViewport.left+oldViewport.width/2-oldDrawing.left)/zoom,
    y:camera.y+(oldViewport.top+oldViewport.height/2-oldDrawing.top)/zoom,
    scale:zoom
  }:null;
  $('#group-reading-context').hidden=true;
  mobileCanvasFocus=Boolean(on)&&window.matchMedia('(max-width:650px)').matches;
  mobileReadingActive=false;
  $('main').classList.remove('touch-inspection');
  readTap=null;
  updateMobileReadFitButton();
  $('main').classList.toggle('canvas-focused',mobileCanvasFocus);
  dockStatusForLayout();
  drawWireReviewTrace();
  const button=$('#zoom-focus');
  button.textContent=mobileCanvasFocus?'Pins':'Read';
  button.setAttribute('aria-pressed',String(mobileCanvasFocus));
  button.setAttribute('aria-label',mobileCanvasFocus
    ?'Show the inspector and electrical checks'
    :'Read the real board and connected pins at a larger scale');
  button.title=mobileCanvasFocus?'Return to the inspector':'Magnify actual connected board pads; Fit shows all wires';
  if(!mobileCanvasFocus){
    // On an explicit Pins request show the full original-vector crop at once.
    // Preserve any splitter position the reader has already chosen.
    if(!mobileSplitCustomized && $('.circuit-detail-card') &&
       window.matchMedia('(max-width:650px)').matches)
      expandMobileInspectorPreview();
    $('.panel-right').scrollTop=0;
    if(/^(Reading actual connected board pins|Reading the official board|Whole circuit at)/.test($('#status').textContent))
      markStatus('Pins and electrical checks restored. Tap Read for a close-up of the real board.');
  }
  // Re-fit after grid layout, not before: the drawing must use its actual
  // larger viewport rather than retaining the previous small-screen scale.
  requestAnimationFrame(()=>{
    // A rapid Pins → contact tap can supersede an unfinished split-camera
    // restoration. Never let that stale callback reset the new focused view.
    if(transition!==mobileFocusTransition)return;
    if(readingCamera){
      // The split panel changes the drawing viewport's height. Wait for its
      // real dimensions, then restore the same point with the same zoom.
      // Keep exported geometry and electrical connections entirely intact.
      requestAnimationFrame(()=>{
        if(transition!==mobileFocusTransition||mobileCanvasFocus)return;
        setZoom(readingCamera.scale,.01);
        const frame=$('#viewport').getBoundingClientRect();
        const drawing=svg.getBoundingClientRect();
        const viewport=$('#viewport');
        viewport.scrollLeft+=drawing.left+(readingCamera.x-camera.x)*zoom-
          (frame.left+frame.width/2);
        viewport.scrollTop+=drawing.top+(readingCamera.y-camera.y)*zoom-
          (frame.top+frame.height/2);
        updateToolbarNav();
      });
    }else{
      // A direct physical-contact jump may have started a 250% read in the
      // same event that expanded Focus. Its own camera owns the next frame;
      // an obsolete deferred Fit would restore the misleading Read label
      // while leaving the old 250% image onscreen.
      if(!(mobileCanvasFocus&&!readImmediately&&mobileReadingActive))fit();
      updateToolbarNav();
    }
    if(mobileCanvasFocus&&readImmediately)
      requestAnimationFrame(readImmediately==='composition'?focusReadableComposition:focusPreferredCircuit);
  });
}
// Make connected hardware genuinely visible above the fold when opening
// Pins. A concise mobile Inspector needs 315px, retaining a usable canvas;
// it is constrained by the canvas's minimum usable 165px height. No artwork,
// viewport camera, or pin mapping is copied or altered by this layout change.
function expandMobileInspectorPreview(){
  const usable=Math.max(1,$('main').clientHeight-14);
  const desiredInspector=Math.min(315,Math.max(150,usable-165));
  setMobileSplit(Math.min(preferredMobileCanvasShare,
    Math.floor(100*(usable-desiredInspector)/usable)));
  autoInspectorPreviewSplit=true;
}
function setMobileSplit(share,save=false) {
  const main=$('main');
  const usable=Math.max(1,main.clientHeight-14);
  const minimum=Math.min(48,Math.ceil(165/usable*100));
  const maximum=Math.max(52,Math.floor((usable-150)/usable*100));
  mobileCanvasShare=Math.round(Math.max(minimum,Math.min(maximum,share)));
  main.style.setProperty('--canvas-flex',mobileCanvasShare+'fr');
  main.style.setProperty('--details-flex',(100-mobileCanvasShare)+'fr');
  const divider=$('#mobile-resize');
  divider.setAttribute('aria-valuemin',String(minimum));
  divider.setAttribute('aria-valuemax',String(maximum));
  divider.setAttribute('aria-valuenow',String(mobileCanvasShare));
  divider.setAttribute('aria-valuetext','Canvas '+mobileCanvasShare+' percent; inspector '+(100-mobileCanvasShare)+' percent');
  if(save){
    mobileSplitCustomized=true;
    autoInspectorPreviewSplit=false;
    preferredMobileCanvasShare=mobileCanvasShare;
    try{localStorage.setItem('circuit-atlas-mobile-canvas-share',String(preferredMobileCanvasShare));}catch{}
  }
}
function setupMobileSplit(){
  const handle=$('#mobile-resize');
  try {
    const stored=Number(localStorage.getItem('circuit-atlas-mobile-canvas-share'));
    if(Number.isFinite(stored)&&stored>0){
      preferredMobileCanvasShare=stored;
      mobileSplitCustomized=true;
    }
  }catch{}
  setMobileSplit(preferredMobileCanvasShare);
  dockStatusForLayout();
  let resizing=false;
  handle.addEventListener('pointerdown',event=>{
    if(event.button!==0)return;
    resizing=true;
    handle.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  handle.addEventListener('pointermove',event=>{
    if(!resizing)return;
    const rect=$('main').getBoundingClientRect();
    setMobileSplit((event.clientY-rect.top-7)/Math.max(1,rect.height-14)*100);
  });
  const stop=()=>{
    if(!resizing)return;
    resizing=false;
    setMobileSplit(mobileCanvasShare,true);
    fit();
  };
  handle.addEventListener('pointerup',stop);
  handle.addEventListener('pointercancel',stop);
  handle.addEventListener('keydown',event=>{
    let next=mobileCanvasShare;
    if(event.key==='ArrowDown')next+=5;
    else if(event.key==='ArrowUp')next-=5;
    else if(event.key==='Home')next=0;
    else if(event.key==='End')next=100;
    else return;
    event.preventDefault();
    setMobileSplit(next,true);
    fit();
  });
  window.addEventListener('resize',()=>{
    if(window.matchMedia('(max-width:650px)').matches){
      // A browser screenshot, keyboard resize or device rotation must not
      // silently undo the reader's open preview and hide it below the fold.
      if(autoInspectorPreviewSplit&&!mobileCanvasFocus&&!mobileSplitCustomized)
        expandMobileInspectorPreview();
      else setMobileSplit(preferredMobileCanvasShare);
    }else{
      autoInspectorPreviewSplit=false;
      if(mobileCanvasFocus)setMobileCanvasFocus(false);
    }
    dockStatusForLayout();
    // Re-fit only users already viewing the *entire* circuit. Preserve
    // intentional Read, Find, and pinch magnification on orientation changes.
    scheduleResponsiveFit();
    // The 375px-only Trace button must also update its DOM hidden/aria state
    // when a 320px rotation occurs during manually magnified inspection.
    refreshTraceButton();
  });
  // CSS breakpoints and the mobile Inspector splitter can change the drawing
  // viewport after the window resize event, particularly on iPhone Safari.
  // Observe the usable drawing box rather than assuming its dimensions are
  // final when the resize event fires.
  if(typeof ResizeObserver!=='undefined'){
    const canvasSizeObserver=new ResizeObserver(()=>scheduleResponsiveFit());
    canvasSizeObserver.observe($('#viewport'));
  }
}
function setMobileTab(tab) {
  const active=tab==='checks'?'checks':'inspector';
  $('.panel-right').dataset.mobileTab=active;
  $('#show-inspector').setAttribute('aria-pressed',String(active==='inspector'));
  $('#show-checks').setAttribute('aria-pressed',String(active==='checks'));
}
// Keep the overflow affordance independent of scroll gestures: users should
// discover Export SVG even when the toolbar is narrower than its commands.
function updateToolbarNav() {
  const bar=$('.toolbar'),button=$('#toolbar-more');
  const maximum=Math.max(0,bar.scrollWidth-bar.clientWidth);
  button.hidden=maximum<2;
  const atEnd=bar.scrollLeft>=maximum-2;
  button.textContent=atEnd?'‹':'›';
  const label=atEnd?'Return to first editor commands':'Show more editor commands, including Export SVG';
  button.title=label;
  button.setAttribute('aria-label',label);
  button.disabled=maximum<2;
}
function autoArrange() {
  try {
    const plan=CircuitAutoLayout.arrange(diagram,registry);
    if(!plan.changed) {
      markStatus('Auto-arrange: '+plan.reason);
      return plan;
    }
    commit(()=>{diagram.components=plan.components;},true); // Geometry-only: electrical estimates remain valid.
    fit();
    markStatus('Arranged '+diagram.components.length+' components. Insulated wire crossings '+
      plan.before.bridgeCount+' → '+plan.after.bridgeCount+
      '; routed wire length '+plan.before.totalRouteLength+' → '+plan.after.totalRouteLength+
      ' units. Undo restores the original positions.');
    return plan;
  } catch(error) {
    markStatus('Auto-arrange: '+error.message,true);
    return null;
  }
}
// A fitted physical Uno makes miniature parts almost impossible to hit on a
// phone. The locator navigates the *existing* circuit; it neither scales part
// artwork nor changes terminals, electrical topology, or SVG export.
// A data-derived, readable overview complements the manufacturer-accurate
// board. It never moves connectors or substitutes enlarged artwork in SVG.
// Show the *exact registered terminal* at a readable size, not merely the
// center of its large board. Return literal text if an imported/legacy board
// lacks a verified pad. No topology, pin identity or vector art is modified.
function boardSignalJump(boardId,signal,style){
  const board=diagram.components.find(part=>part.id===boardId);
  const pin=board&&registry.components[board.type]?.pins.find(p=>
    String(p.signal||'').toUpperCase().split(/[^A-Z0-9]+/).includes(signal.toUpperCase()));
  if(!pin)return document.createTextNode(signal);
  const button=document.createElement('button');
  button.type='button';button.className=style+' contact-jump';
  button.dataset.contactTarget=pin.id;
  button.textContent=signal;
  button.setAttribute('aria-label','Find the actual '+signal+' header contact on '+definition(board).name);
  button.onclick=()=>locateBoardContact(boardId,pin.id);
  return button;
}
// When a reader taps one end of an explicit wire in Pins, retain the
// other end and the next wire within reach while zooming the ORIGINAL
// physical contact. These are document endpoints, not guessed breadboard
// sockets or a schematic's electrically inferred chain.
function showWireReading(index,side){
  const connection=diagram.connections[index];
  const note=$('#group-reading-context');
  if(!connection||!note)return;
  const ends=[connection.from,connection.to];
  const label=end=>{
    const part=diagram.components.find(item=>item.id===end.component);
    const def=part&&registry.components[part.type];
    const pin=def?.pins.find(item=>item.id===end.pin);
    if(!part||!pin)return end.component+' · '+end.pin;
    const shortName=def.category==='Boards'
      ?(part.type==='uno-r3-populated'?'Uno':part.type==='nano-populated'?'Nano':def.name)
      :(part.label||def.name).split(' · ')[0];
    return shortName+' · '+(def.category==='Boards'?(pin.signal||pin.id).split(/[\s/]+/)[0]:pin.id);
  };
  const go=(wireIndex,wireSide)=>{
    const next=diagram.connections[wireIndex];
    if(!next)return;
    const end=wireSide===0?next.from:next.to;
    locateBoardContact(end.component,end.pin,false,{index:wireIndex,side:wireSide});
  };
  const container=document.createElement('div');container.className='wire-reading-guide';
  const heading=document.createElement('strong');heading.className='wire-reading-heading';
  heading.textContent='Direct wire '+(index+1)+' of '+diagram.connections.length;
  const qualifier=document.createElement('span');qualifier.className='wire-reading-caveat';
  qualifier.textContent='Actual terminals · no jumper placement inferred';
  container.append(heading,qualifier);
  const endsRow=document.createElement('div');endsRow.className='wire-reading-ends';
  ends.forEach((end,endSide)=>{
    const button=document.createElement('button');
    button.type='button';button.className='wire-reading-end';
    button.dataset.wireSide=String(endSide);
    button.textContent=label(end);
    button.setAttribute('aria-pressed',String(side===endSide));
    button.setAttribute('aria-label','Magnify '+label(end)+
      ', end '+(endSide+1)+' of direct wire '+(index+1));
    button.onclick=()=>go(index,endSide);
    endsRow.append(button);
  });
  const controls=document.createElement('div');controls.className='wire-reading-nav';
  const previous=document.createElement('button');previous.type='button';
  // Compact visual labels make room for the actual vector underneath on a
  // 375px phone; explicit accessible names retain the complete navigation.
  previous.dataset.wireStep='previous';previous.textContent='← Prev';
  previous.setAttribute('aria-label','Previous direct wire');
  previous.title='Previous direct wire';
  previous.disabled=index===0;previous.onclick=()=>go(index-1,0);
  const next=document.createElement('button');next.type='button';
  next.dataset.wireStep='next';next.textContent='Next →';
  next.setAttribute('aria-label','Next direct wire');
  next.title='Next direct wire';
  next.disabled=index===diagram.connections.length-1;next.onclick=()=>go(index+1,0);
  controls.append(previous,next);
  container.append(endsRow,controls);
  note.replaceChildren(container);
  note.hidden=false;
}
function locateBoardContact(boardId,pinId,fromTrace=false,wireReading=null){
  if(!fromTrace)traceIndex=-1;
  $('#group-reading-context').hidden=true;
  const board=diagram.components.find(part=>part.id===boardId);
  const def=board&&registry.components[board.type];
  const pin=def?.pins.find(p=>p.id===pinId);
  if(!pin)return;
  togglePartLocator(false);
  if(wireMode)setWireMode(false);
  selected=null;selectedBus=null;selectedNet=null;
  focusedContact={component:board.id,pin:pin.id};
  if(window.matchMedia('(max-width:650px)').matches&&!mobileCanvasFocus)
    setMobileCanvasFocus(true,false);
  const navigation=++contactNavigation;
  if(mobileCanvasFocus){mobileReadingActive=true;updateMobileReadFitButton();}
  render();
  // Focus's grid transition hides the old note. Mount the wire guide only
  // after that transition, before measuring the camera's real layout.
  if(wireReading&&window.matchMedia('(max-width:650px)').matches)
    showWireReading(wireReading.index,wireReading.side);
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(navigation!==contactNavigation)return;
    setZoom(2.5);
    const p=CircuitRotation.point(board,pin,def);
    const viewport=$('#viewport'),rect=svg.getBoundingClientRect(),frame=viewport.getBoundingClientRect();
    viewport.scrollLeft+=rect.left+(p.x-camera.x)*zoom-(frame.left+frame.width/2);
    viewport.scrollTop+=rect.top+(p.y-camera.y)*zoom-(frame.top+frame.height/2);
    // Focus's scheduled fit() resets mobileReadingActive. Set reading state
    // AFTER its first-frame fit, or the user sees a misleading Read control at
    // 250% and cannot use that control to return to the full circuit.
    if(mobileCanvasFocus){mobileReadingActive=true;updateMobileReadFitButton();}
    markStatus((def.category==='Boards'?'Actual ':'Registered ')+(pin.signal||pin.id)+
      (def.category==='Boards'?' board contact':' component terminal')+
      ' highlighted at 250%. Drag to inspect adjacent contacts; Fit restores the overview. This is not a jumper placement plan.');
  }));
}
function locatePart(partId,fromTrace=false){
  ++contactNavigation;
  if(!fromTrace)traceIndex=-1;
  $('#group-reading-context').hidden=true;
  focusedContact=null;
  const part=diagram.components.find(item=>item.id===partId);
  if(!part)return;
  togglePartLocator(false);
  if(wireMode)setWireMode(false);
  selected={kind:'component',id:part.id};
  selectedBus=null;selectedNet=null;
  render();
  // Focus grows the mobile canvas before a local camera is calculated.
  if(window.matchMedia('(max-width:650px)').matches&&!mobileCanvasFocus)
    setMobileCanvasFocus(true,false);
  // A chosen device is already magnified: the next command must be Fit.
  // Update this after Focus's initial fit, not before it resets reading state.
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    zoomToComponent(part);
    if(mobileCanvasFocus){mobileReadingActive=true;updateMobileReadFitButton();}
  }));
}

/* The phone's 31% full-board overview cannot resolve a resistor, LED and
 * button together. This camera visits the SAME registered SVG footprints
 * in one readable cluster, rather than drawing a second invented schematic.
 * No electrical pads, routing, or exported artwork are modified. */
function zoomToConnectedParts(){
  ++contactNavigation;
  let inspected;
  try{inspected=CircuitSketch.inspect(diagram,registry);}catch{}
  const proven=!!inspected&&!inspected.errors?.length&&
    !!(inspected.outputs?.length||inspected.inputs?.length);
  const parts=readableWiredParts(proven?inspected:null);
  if(parts.length<2){
    markStatus('Group view needs two or more small parts with literal wires. Use Find to inspect individual components.',true);
    return;
  }
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const part of parts){
    const size=CircuitRotation.size(part,definition(part));
    left=Math.min(left,part.x);right=Math.max(right,part.x+size.w);
    top=Math.min(top,part.y);bottom=Math.max(bottom,part.y+size.h);
  }
  togglePartLocator(false);
  if(wireMode)setWireMode(false);
  selected=null;selectedBus=null;selectedNet=null;focusedContact=null;
  render();
  if(window.matchMedia('(max-width:650px)').matches&&!mobileCanvasFocus)
    setMobileCanvasFocus(true,false);
  // setMobileCanvasFocus performs a deferred Fit after expanding the phone
  // canvas. Measure that expanded viewport after Fit, not the split pane.
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    const viewport=$('#viewport');
    const horizontal=Math.max(1,viewport.clientWidth-36);
    const vertical=Math.max(1,viewport.clientHeight-160);
    const target=Math.min(1.35,horizontal/Math.max(1,right-left+44),
      vertical/Math.max(1,bottom-top+50));
    // Do not claim every part fits if a wide imported diagram needs below
    // 20% zoom. The camera is allowed to show the complete selected group.
    setZoom(target,.01);
    const note=$('#group-reading-context');
    note.textContent=proven
      ?'Connected parts · '+Math.round(zoom*100)+
        '% original vector. Wires continue to the Uno; Fit returns to the complete circuit.'
      :'Wired parts · '+Math.round(zoom*100)+
        '% original vector. Fit returns to the complete diagram.';
    note.hidden=false;
    const frame=viewport.getBoundingClientRect(),rect=svg.getBoundingClientRect();
    const x=(left+right)/2,y=(top+bottom)/2;
    viewport.scrollLeft+=rect.left+(x-camera.x)*zoom-(frame.left+frame.width/2);
    viewport.scrollTop+=rect.top+(y-camera.y)*zoom-(frame.top+frame.height/2);
    if(mobileCanvasFocus){mobileReadingActive=true;updateMobileReadFitButton();}
    $('main').classList.add('touch-inspection');
    markStatus(proven
      ?'Viewing '+parts.length+' verified connected parts together at '+
        Math.round(zoom*100)+'%. This is the original circuit, not a jumper-placement guide. Fit restores the whole Uno; Find locates its physical pins.'
      :'Viewing '+parts.length+' directly wired small parts together at '+
        Math.round(zoom*100)+'%. Original editable vectors; no behavior or jumper placement inferred. Fit restores the complete circuit.');
  }));
}

function togglePartLocator(open) {
  const panel=$('#part-locator-panel'),toggle=$('#part-locator-toggle');
  panel.hidden=!open;
  toggle.setAttribute('aria-expanded',String(open));
  if(!open)return;
  const list=$('#part-locator-list');list.replaceChildren();
  // Only show a series/ground schematic when the same connectivity-based
  // inspection used by Sketch proves the topology. Imported and arbitrary
  // circuits never receive an invented LED or button signal path.
  const oldMap=panel.querySelector('#locator-wire-map');
  if(oldMap)oldMap.remove();
  let recognized=null;
  try{recognized=CircuitSketch.inspect(diagram,registry);}catch{}
  if(recognized&&!recognized.errors.length&&
     (recognized.outputs.length||recognized.inputs.length)){
    const map=document.createElement('section');
    map.id='locator-wire-map';map.className='locator-wire-map';
    const heading=document.createElement('h4');
    heading.textContent='Readable wiring map';map.append(heading);
    const partLabel=(id,fallback)=>{
      const part=diagram.components.find(item=>item.id===id);
      return part?.label||fallback;
    };
    // Expose the exact registered shield contacts, not just the devices.
    const pinJump=number=>boardSignalJump(recognized.board.id,'D'+number,'locator-target');
    const arrow=()=>{
      const span=document.createElement('span');span.className='locator-arrow';
      span.textContent='→';span.setAttribute('aria-hidden','true');return span;
    };
    const target=(id,caption)=>{
      const button=document.createElement('button');
      button.type='button';button.className='locator-target';
      button.dataset.routeTarget=id;
      // Show short hardware identities in the narrow path, not the long
      // generated value/signal suffix. Full names remain accessible.
      // The former "R1 · 820 Ω" / "LED 1 · D3" labels orphaned GND
      // on a second line at 375px and broke the visual circuit sequence.
      button.textContent=caption.split(' · ')[0];
      button.title='Zoom to '+caption;
      button.setAttribute('aria-label','Magnify '+caption);
      button.onclick=()=>{
        $('main').classList.add('touch-inspection');
        locatePart(id);
      };
      return button;
    };
    for(const branch of recognized.outputs){
      const row=document.createElement('div');
      row.className='locator-route';row.dataset.routeKind='LED';
      row.append(pinJump(branch.pin),arrow(),
        target(branch.resistor,partLabel(branch.resistor,branch.resistor)),arrow(),
        target(branch.component,partLabel(branch.component,branch.component)),arrow(),
        boardGroundJump(recognized.board.id,'locator-target'));
      map.append(row);
    }
    for(const branch of recognized.inputs){
      const row=document.createElement('div');
      row.className='locator-route';row.dataset.routeKind='button';
      row.append(pinJump(branch.pin),arrow(),
        target(branch.component,partLabel(branch.component,branch.component)),arrow(),
        boardGroundJump(recognized.board.id,'locator-target'));
      map.append(row);
    }
    const together=document.createElement('button');
    together.id='locator-all-loads';
    together.className='btn locator-all-loads';
    together.type='button';
    together.textContent='View connected parts together';
    together.title='Magnify the original LED, resistor and button artwork as one group';
    together.onclick=zoomToConnectedParts;
    map.append(together);
    const note=document.createElement('p');note.className='mini';
    note.textContent='Derived from connected pins, not component placement. Tap a device to magnify its original vector artwork. Not a physical jumper plan.';
    map.append(note);
    list.before(map);
  }
  if(!recognized?.outputs?.length&&!recognized?.inputs?.length&&
     readableWiredParts(null).length>=2){
    const together=document.createElement('button');
    together.type='button';
    together.className='btn locator-all-loads';
    together.id='locator-all-loads';
    together.textContent='View wired parts together';
    together.title='Magnify original vectors at actual wire endpoints; no behavior inferred';
    together.onclick=zoomToConnectedParts;
    list.append(together);
  }
  for(const [index,part] of diagram.components.entries()){
    const btn=document.createElement('button');btn.type='button';
    btn.className='btn';btn.dataset.partRef=part.id;
    const title=document.createElement('span');
    title.textContent=(index+1)+'. '+(part.label||definition(part).name);
    const detail=document.createElement('small');
    detail.textContent=definition(part).render==='arduino-official-vector'
      ?'Entire populated board · USB + headers'
      :definition(part).name;
    if(definition(part).render==='arduino-official-vector')
      btn.setAttribute('aria-label','View entire '+definition(part).name+' including USB and headers');
    btn.append(title,detail);
    if(selected?.kind==='component'&&selected.id===part.id)
      btn.setAttribute('aria-current','true');
    btn.onclick=()=>locatePart(part.id);
    list.append(btn);
  }
  if(!diagram.components.length){
    const empty=document.createElement('p');empty.className='muted';
    empty.textContent='No components yet. Use Parts or Compose.';
    list.append(empty);
  }
}
function bindControls() {
  document.querySelectorAll('[data-display-view]').forEach(button=>{
    button.onclick=()=>setDisplayMode(button.dataset.displayView);
  });
  $('#view-menu').onclick=()=>setDisplayMode(displayMode==='physical'?'schematic':'physical');
  setupMobileSplit();
  $('#part-locator-toggle').onclick=()=>togglePartLocator($('#part-locator-panel').hidden);
  $('#part-locator-fit').onclick=()=>{togglePartLocator(false);fit();};
  document.addEventListener('pointerdown',event=>{
    if(!$('#part-locator-panel').hidden&&!event.target.closest('.workspace-controls'))
      togglePartLocator(false);
  });
  $('#load-optional-footprints').onclick=()=>loadOptionalFootprints().catch(()=>{});

  // Sketches are derived from the current electrical graph. Edits must be
  // rechecked before the exported code can be called pin-consistent.
  let lastCheckedSketch=null;
  $('#sketch-open').onclick=()=>{
    const result=CircuitSketch.generate(diagram,registry);
    $('#sketch-code').value=result.code||'';
    $('#sketch-summary').textContent=result.errors.length
      ?'This circuit cannot yet produce defensible Arduino code. Resolve the topology errors below.'
      :result.behavior+' Pin assignments are derived from actual wire connectivity.';
    $('#sketch-results').textContent=result.errors.length?result.errors.join('\n')
      :'Recognized '+result.outputs.length+' LED output(s) and '+result.inputs.length+' pull-up button input(s). Review the demo behavior before uploading.';
    lastCheckedSketch=result.code;
    $('#sketch-download').disabled=!result.code;
    $('#sketch-copy').disabled=!result.code;
    $('#sketch-dialog').showModal();
    syncDialogViewport();
    // Do not summon a phone keyboard before the user chooses to edit code.
    if(window.matchMedia('(max-width:650px)').matches)
      $('#sketch-check').focus({preventScroll:true});
  };
  $('#sketch-close').onclick=()=>$('#sketch-dialog').close();
  $('#sketch-code').addEventListener('input',()=>{
    lastCheckedSketch=null;
    $('#sketch-download').disabled=true;
    $('#sketch-results').textContent='Source changed. Check wiring ↔ code before saving.';
  });
  $('#sketch-check').onclick=()=>{
    const source=$('#sketch-code').value;
    const result=CircuitSketch.check(source,diagram,registry);
    const messages=[...result.errors.map(e=>'Error: '+e),...result.warnings.map(w=>'Review: '+w)];
    $('#sketch-results').textContent=messages.length?messages.join('\n')
      :'No mismatches found in '+result.checkedPinModes+' statically resolved pinMode calls. This is not a compiler or electrical safety certification.';
    lastCheckedSketch=result.ok?source:null;
    $('#sketch-download').disabled=!result.ok;
  };
  $('#sketch-copy').onclick=async()=>{
    const source=$('#sketch-code').value;
    if(!source)return;
    try {
      await navigator.clipboard.writeText(source);
      $('#sketch-results').textContent='Source copied. Validate it for your actual board before uploading.';
    }catch{
      $('#sketch-code').focus();
      $('#sketch-code').select();
      $('#sketch-results').textContent='Clipboard unavailable. Source selected; use your device Copy command.';
    }
  };
  $('#sketch-download').onclick=()=>{
    const source=$('#sketch-code').value;
    if(lastCheckedSketch!==source){$('#sketch-download').disabled=true;return;}
    download('CircuitAtlasDemo.ino',source,'text/plain');
  };
  // An iPhone virtual keyboard can shrink and offset visualViewport without
  // changing innerHeight or 100dvh. Keep the modal and sticky action row in
  // the actually visible region. Do not scroll the prompt on resize.
  const syncDialogViewport=()=>{
    const view=window.visualViewport;
    const numbers={
      '--compose-viewport-top':view?.offsetTop??0,
      '--compose-viewport-left':view?.offsetLeft??0,
      '--compose-viewport-height':view?.height??window.innerHeight,
      '--compose-viewport-width':view?.width??window.innerWidth
    };
    for(const modal of [$('#composer'),$('#sketch-dialog')]){
      if(!modal.open)continue;
      modal.classList.toggle('keyboard-compact',
        window.matchMedia('(max-width:650px)').matches&&numbers['--compose-viewport-height']<380);
      for(const [name,value] of Object.entries(numbers))
        modal.style.setProperty(name,Math.max(0,value)+'px');
    }
  };
  if(window.visualViewport){
    window.visualViewport.addEventListener('resize',syncDialogViewport,{passive:true});
    window.visualViewport.addEventListener('scroll',syncDialogViewport,{passive:true});
  }
  window.addEventListener('resize',syncDialogViewport);
  const composeOptions=()=>({maxLedMilliAmps:Number($('#compose-current').value)});
  // A review is a short build specification, not one long paragraph of
  // unrelated numbers. Keep it text-only and readable at phone width.
  const showComposeReview=rows=>{
    const preview=$('#compose-preview');
    preview.replaceChildren();
    for(const [label,description,expandedDetail] of rows){
      const row=document.createElement('div');
      row.className='compose-review-row';
      const title=document.createElement('strong');
      title.textContent=label;
      const detail=document.createElement('p');
      detail.textContent=description;
      row.append(title,detail);
      if(expandedDetail){
        // Keep the normal three-section preflight fully scannable on iPhone.
        // Exact wiring is a deliberate, accessible one-tap disclosure.
        const disclosure=document.createElement('details');
        disclosure.className='compose-wiring-detail';
        const summary=document.createElement('summary');
        summary.textContent='Show electrical paths and LED polarity';
        const wiring=document.createElement('p');
        wiring.textContent=expandedDetail;
        disclosure.append(summary,wiring);
        row.append(disclosure);
      }
      preview.append(row);
    }
  };
  const previewDesign=()=>{
    try {
      const result=CircuitCompose.compose($('#compose-prompt').value,registry,composeOptions());
      // State actual electrical paths before the user creates a diagram.
      // This is deliberately a compact connectivity guide, not invented
      // physical jumper placement. A/K preserve LED polarity at phone scale,
      // where the real miniature LED art is otherwise difficult to decipher.
      const routes=[
        ...result.assignments.leds.map((pin,i)=>
          pin+' → R'+(i+1)+' → LED '+(i+1)+' (A→K) → GND'),
        ...result.assignments.buttons.map((pin,i)=>
          pin+' → Button '+(i+1)+' → GND')
      ];
      const assignment=[
        result.assignments.leds.length?'LEDs on '+result.assignments.leds.join(', '):'',
        result.assignments.buttons.length?'Buttons on '+result.assignments.buttons.join(', '):''
      ].filter(Boolean).join(' · ');
      const wiringDetails=routes.length
        ? routes.join('; ')+'. LED A = anode (+), K = cathode (−). Shared ground; not a jumper-placement plan.'
        : null;
      const estimate=result.design.led
        ? result.design.led.seriesResistorOhms+' Ω '+(result.design.led.selectedSeries==='E12'?'E12':'requested nominal')+' resistor per LED · modeled '+result.design.led.estimatedPerPinMilliAmps.minimum+'–'+result.design.led.estimatedPerPinMilliAmps.maximum+' mA per output · '+result.design.led.maximumAllOnMilliAmps+' mA maximum with all LEDs on.'
        : (result.assignments.buttons.length
          ? 'Ground-connected buttons use INPUT_PULLUP; no LED load calculated.'
          : 'Unwired board only. Connect parts using the editor.');
      const behavior=result.requestedBehavior==='button-held-led'
        ?'Example firmware (not compiled): the LED is on only while the button is pressed.'
        :result.requestedBehavior==='blink-led'
          ? (result.assignments.leds.length===1
            ? 'Example firmware (not compiled): the LED alternates on/off every 500 ms.'
            : 'Example firmware (not compiled): all '+result.assignments.leds.length+' LEDs blink together, on/off every 500 ms. They do not alternate with each other.')
          : (()=>{
              // A generic phrase such as "two red LEDs and a button" has no
              // requested behavior. Spell out the demo's actual pairing and
              // blinking rather than implying it implements an unspecified idea.
              const sketch=CircuitSketch.generate(result.diagram,registry);
              return sketch.code
                ? 'Uncompiled demonstration only: '+sketch.behavior
                : 'No supported demonstration sketch for this wiring.';
            })();
      $('#compose-errors').textContent='';
      $('#compose-preview').dataset.error='false';
      showComposeReview([
        ['PIN ASSIGNMENTS',assignment||result.summary+' · no connections yet',wiringDetails],
        ['ELECTRICAL ESTIMATE',estimate],
        ['EXAMPLE PROGRAM',behavior]
      ]);
    } catch(error) {
      const hasPrompt=Boolean($('#compose-prompt').value.trim());
      // Keep the actionable error next to the always-visible dialog actions,
      // even when an iPhone keyboard hides the long detailed preview below.
      const warning=hasPrompt?error.message:'';
      const missedPin=/You mentioned (D\d+) but it was not attached/.exec(warning);
      const unsupportedDevice=/^(Unsupported (?:request|component): [^.]+)\./.exec(warning);
      const unsupportedBoard=/^Unsupported board model: ([^.]+)\./.exec(warning);
      const analog=/^Analog contact (A\d+)/.exec(warning);
      const power=/^Explicit wiring to ([^.]+) cannot/.exec(warning);
      const unsafeResistor=/^Requested ([\d.]+ Ω) exceeds the ([\d.]+ mA) design ceiling \(modeled upper ([\d.]+ mA)\)\. Use at least ([\d.]+ Ω)/.exec(warning);
      const brief=missedPin
        ? missedPin[1]+' was not wired. Try “LED on '+missedPin[1]+'” or “button on '+missedPin[1]+'”.'
        :analog
          ? analog[1]+' is not supported by this template. Use D2–D13.'
        :power
          ? 'Explicit '+power[1]+' wiring is unsupported. Specify “LED on D3” or “button on D2”.'
        :unsupportedBoard
          ?unsupportedBoard[1]+' is not a classic Uno Rev3 or Nano. No diagram was created.'
        :unsupportedDevice
          ?unsupportedDevice[1]+'. Only Uno/Nano, red LEDs and pushbuttons are supported.'
        :unsafeResistor
          ?unsafeResistor[1]+' is too low for '+unsafeResistor[2]+': modeled maximum '+unsafeResistor[3]+'. Use at least '+unsafeResistor[4]+'.'
        :/red-LED voltage model/.test(warning)
          ?'Only red LEDs have a checked voltage model.'
        :/5 V Arduino output/.test(warning)
          ?'Only 5 V Arduino outputs are supported here.'
          :warning;
      if($('#compose-errors').textContent!==brief)$('#compose-errors').textContent=brief;
      // Do not duplicate the same error below the field on a 375px phone.
      // The actionable cause is next to Create; the lower area offers syntax.
      $('#compose-preview').dataset.error='true';
      showComposeReview([['SUPPORTED SYNTAX',hasPrompt
        ? 'Supported syntax: “Arduino Uno with a red LED on D3 and a button on D2”.'
        : 'Try “Arduino Uno with 2 red LEDs on D3 and D5 and a button on D2”. Only Uno/Nano, red LEDs and pushbuttons are supported.']]);
    }
  };
  const fillComposeExample=prompt=>{
    $('#compose-prompt').value=prompt;
    $('#compose-errors').textContent='';
    previewDesign();
  };
  $('#compose-example').onclick=()=>fillComposeExample('Arduino Uno Rev3: Button controls an LED on D3');
  $('#compose-blink-example').onclick=()=>fillComposeExample('Make a blinking red LED on D3 with Arduino Uno Rev3');
  $('#compose-prompt').addEventListener('input',previewDesign);
  $('#compose-current').addEventListener('input',previewDesign);
  $('#auto-layout').onclick=autoArrange;
  $('#legacy-upgrade').onclick=upgradeLegacyUno;
  $('#compose').onclick=()=>{
    $('#compose-errors').textContent='';
    previewDesign();
    $('#composer').showModal();
    syncDialogViewport();
    // On iPhone, opening the keyboard immediately can hide the drawing and
    // the dialog controls. Keep the action visible until typing is requested.
    if(window.matchMedia('(max-width:650px)').matches)
      $('#compose-submit').focus({preventScroll:true});
    else $('#compose-prompt').focus();
  };
  $('#compose-cancel').onclick=()=>$('#composer').close();
  $('#compose-submit').onclick=()=>{
    try{
      const result=CircuitCompose.compose($('#compose-prompt').value,registry,composeOptions());
      setDocument(result.diagram);
      $('#composer').close();
      const load=result.design.led?result.design.led.seriesResistorOhms+' Ω / ≤'+result.design.led.estimatedPerPinMilliAmps.maximum+' mA per LED; ':'';
      markStatus(result.summary+' · '+load+(result.assignments.buttons.length?'INPUT_PULLUP required; ':'')+'verify physical component specifications. Use Sketch to inspect generated demonstration code.');
      // The phone's whole-circuit Fit reduces even the genuine 5 mm parts to
      // pixels. After successful Compose, open the actual connected header at
      // a readable scale; Fit remains one tap away and exports stay unchanged.
      // Close the keyboard-bearing dialog before measuring the canvas.
      if(window.matchMedia('(max-width:650px)').matches)
        requestAnimationFrame(()=>setMobileCanvasFocus(true,'composition'));
    }catch(error){
      // Reuse the concise, live explanation beside sticky actions, rather
      // than replacing it with a paragraph that hides the editable field.
      previewDesign();
      if(!$('#compose-errors').textContent)$('#compose-errors').textContent=error.message;
      $('#composer').scrollTop=0;
    }
  };
  $('#toolbar-more').onclick=()=>{
    const bar=$('.toolbar');
    const maximum=Math.max(0,bar.scrollWidth-bar.clientWidth);
    bar.scrollLeft=bar.scrollLeft>=maximum-2?0:maximum;
    updateToolbarNav();
  };
  $('.toolbar').addEventListener('scroll',updateToolbarNav,{passive:true});
  window.addEventListener('resize',updateToolbarNav);
  requestAnimationFrame(updateToolbarNav);
  $('#show-inspector').onclick=()=>setMobileTab('inspector');
  $('#show-checks').onclick=()=>setMobileTab('checks');
  $('#net-search').oninput=()=>{
    netListLimit=30;
    $('#net-list').scrollTop=0;
    render();
  };
  $('#library-scrim').onclick=()=>closeLibrary(true);
  $('#toggle-library').onclick=()=>{
    const opened=$('#library-panel').classList.toggle('open');
    $('#library-scrim').classList.toggle('open',opened);
    $('#toggle-library').setAttribute('aria-expanded',String(opened));
    if(opened)$('#component-search').focus();
  };
  $('#component-search').oninput=renderLibrary;
  const zoomCentered=value=>{
    const bounds=$('#viewport').getBoundingClientRect();
    zoomAt(value,bounds.left+bounds.width/2,bounds.top+bounds.height/2);
  };
  $('#zoom-in').onclick=()=>zoomCentered(zoom*1.2);
  $('#zoom-out').onclick=()=>zoomCentered(zoom/1.2);
  $('#zoom-fit').onclick=()=>{
    // Even when Focus intercepts Fit to magnify the connected circuit, the
    // overview dismissal is only meant to last until this explicit action.
    physicalMap?.reset();
    ++contactNavigation;
    if(mobileCanvasFocus&&!mobileReadingActive){
      focusPreferredCircuit();
      return;
    }
    const leavingInspection=traceIndex>=0||
      $('main').classList.contains('touch-inspection');
    traceIndex=-1;
    $('main').classList.remove('touch-inspection');
    if(leavingInspection){
      // Fit should restore an uncluttered overview, not leave the previous
      // trace stop's MOVE handle over a tiny button and Rotate over Find.
      selected=null;focusedContact=null;selectedBus=null;selectedNet=null;
      render();
    }
    fit();refreshTraceButton();
    if(mobileCanvasFocus){
      mobileReadingActive=false;
      updateMobileReadFitButton();
      markStatus('Whole circuit at '+Math.round(zoom*100)+'%. Tap Read for real pins, or Pins for electrical details.');
    }
  };
  $('#zoom-focus').onclick=()=>setMobileCanvasFocus(!mobileCanvasFocus);
  $('#trace-next').onclick=traceNext;
  $('#wire').onclick=()=>setWireMode(!wireMode);
  $('#undo').onclick=undo;$('#redo').onclick=redo;
  $('#delete').onclick=removeSelection;
  $('#rotate').onclick=rotateSelection;
  $('#mobile-rotate').onclick=rotateSelection;
  $('#canvas-rotate').onclick=rotateSelection;
  $('#new').onclick=()=>{
    if(diagram.components.length&&!confirm('Clear the entire diagram?'))return;
    $('#net-search').value='';
    netListLimit=30;
    commit(()=>{diagram=blank();selected=null;selectedNet=null;firstPin=null;});
    wireMode=false;CircuitWireForm.reset();$('#wire').setAttribute('aria-pressed','false');
    closeLibrary();fit();
    markStatus('New diagram created.');
  };
  $('#example').onclick=()=>{
    try {
      // A fresh example must demonstrate the actual documented Uno board,
      // not the older schematic-shaped icon retained for backwards compatibility.
      const sample=CircuitCompose.compose('Arduino Uno Rev3 with one red LED on D3',registry);
      setDocument(sample.diagram);
      markStatus('Example: licensed Arduino Uno Rev3 artwork and verified D3/GND contacts. Not an assembly photograph.');
      // Like Compose, an explicitly requested example should arrive with its
      // *wired components* readable on a phone, not another 24% thumbnail.
      // The source-vector view and Fit remain the complete physical overview.
      if(window.matchMedia('(max-width:650px)').matches)
        requestAnimationFrame(()=>setMobileCanvasFocus(true,'composition'));
    }catch(error){markStatus(error.message,true);}
  };
  $('#routing-demo').onclick=async()=>{
    try {
      const response=await fetch('./examples/routing-obstacles.json');
      if(!response.ok)throw Error('Routing demonstration unavailable');
      setDocument(await response.json());
      markStatus('Obstacle routing: drag the breadboard to watch the connection paths change.');
    }catch(error){markStatus(error.message,true);}
  };
  $('#waypoint-demo').onclick=async()=>{
    try {
      const response=await fetch('./examples/waypoint-routing.json');
      if(!response.ok)throw Error('Bend-point example unavailable');
      setDocument(await response.json());
      markStatus('Select the orange wire, then drag its gold bend point. The route still avoids obstacles.');
    }catch(error){markStatus(error.message,true);}
  };
  $('#fanout-demo').onclick=async()=>{
    try {
      const response=await fetch('./examples/fanout-routing.json');
      if(!response.ok)throw Error('Fan-out demonstration unavailable');
      setDocument(await response.json());
      markStatus('Two branches share one source pin, but their long wire runs occupy separate corridors.');
    }catch(error){markStatus(error.message,true);}
  };
  $('#bridges-demo').onclick=async()=>{
    try {
      const response=await fetch('./examples/wire-bridges.json');
      if(!response.ok)throw Error('Wire-bridge demonstration unavailable');
      setDocument(await response.json());
      markStatus('Blue and orange wires cross without connecting. The orange jumper arc marks insulation.');
    }catch(error){markStatus(error.message,true);}
  };
  $('#unsafe-led-demo').onclick=async()=>{
    try {
      const response=await fetch('./examples/unsafe-led.json');
      if(!response.ok)throw Error('Safety demonstration unavailable');
      setDocument(await response.json());
      markStatus('Educational unsafe circuit: this bare LED has no series current-limiting resistor.',true);
    }catch(error){markStatus(error.message,true);}
  };
  $('#rail-conflict-demo').onclick=async()=>{
    try {
      const response=await fetch('./examples/voltage-rail-conflict.json');
      if(!response.ok)throw Error('Mixed-voltage demonstration unavailable');
      setDocument(await response.json());
      markStatus('Unsafe example: Arduino Nano 3.3 V and 5 V power rails are directly connected.',true);
    }catch(error){markStatus(error.message,true);}
  };
  $('#switch-led-demo').onclick=async()=>{
    try {
      const response=await fetch('./examples/switch-led-hazard.json');
      if(!response.ok)throw Error('Switched-LED demonstration unavailable');
      setDocument(await response.json());
      markStatus('Unsafe when both switches close: the LED receives supply voltage with no current-limiting resistor.',true);
    }catch(error){markStatus(error.message,true);}
  };
  $('#switch-short-demo').onclick=async()=>{
    try {
      const response=await fetch('./examples/switch-dependent-short.json');
      if(!response.ok)throw Error('Switch-state demonstration unavailable');
      setDocument(await response.json());
      markStatus('Conditional hazard: pressing both buttons shorts 5 V to ground.',true);
    }catch(error){markStatus(error.message,true);}
  };
  $('#rotation-demo').onclick=async()=>{
    try {
      const response=await fetch('./examples/rotated-components.json');
      if(!response.ok)throw Error('Rotation demonstration unavailable');
      setDocument(await response.json());
      markStatus('Rotated components retain the correct physical connector locations.');
    }catch(error){markStatus(error.message,true);}
  };
  $('#populated-board-demo').onclick=async()=>{
    try {
      const response=await fetch('./examples/populated-uno-r3.json');
      if(!response.ok)throw Error('Populated-board example unavailable');
      setDocument(await response.json());
      markStatus('Populated Uno: official Arduino vector art, with 32 KiCad-verified shield pads and 44 preserved connectors. Select a pin in the Inspector.');
    }catch(error){markStatus(error.message,true);}
  };
  $('#populated-nano-demo').onclick=async()=>{
    try {
      const response=await fetch('./examples/populated-nano.json');
      if(!response.ok)throw Error('Populated Nano example unavailable');
      setDocument(await response.json());
      markStatus('Populated Nano: official Arduino vector with 30 KiCad-aligned pads. Select a pin to inspect its signal.');
    }catch(error){markStatus(error.message,true);}
  };
  $('#board-footprint-demo').onclick=async()=>{
    try {
      const response=await fetch('./examples/board-footprints.json');
      if(!response.ok)throw Error('Board footprint gallery unavailable');
      setDocument(await response.json());
      markStatus('Physical Arduino connector footprints from KiCad: 2.54 mm pad pitch. These are not assembled-board pictures.');
    }catch(error){markStatus(error.message,true);}
  };
  $('#footprint-demo').onclick=async()=>{
    try {
      const response=await fetch('./examples/kicad-footprints.json');
      if(!response.ok)throw Error('Footprint gallery unavailable');
      setDocument(await response.json());
      markStatus('Viewing scale-accurate KiCad-derived PCB footprints. Gold pads are editable connection targets.');
    }catch(error){markStatus(error.message,true);}
  };
  $('#plate-export').onclick=()=>download('circuit-atlas-plate.svg',exportedPlateSvg(),'image/svg+xml');
  $('#save').onclick=()=>download('circuit-atlas.svg',exportedSvg(),'image/svg+xml');
  $('#json').onclick=()=>download('circuit-atlas.json',JSON.stringify(diagram,null,2)+'\n','application/json');
  $('#project-export').onclick=()=>{
    try{
      const archive=CircuitProject.pack(diagram,registry);
      download('circuit-atlas.project.json',JSON.stringify(archive,null,2)+'\n','application/json');
      markStatus('Editable project archive saved with registered physical pin geometry, electrical nets and artwork source credits. This does not certify build safety.');
    }catch(error){markStatus('Project export failed: '+error.message,true);}
  };
  $('#share').onclick=async()=>{
    try{
      const link=CircuitHandoff.url(diagram,location.href);
      try{
        if(!navigator.clipboard?.writeText)throw Error('Clipboard unavailable');
        await navigator.clipboard.writeText(link);
        markStatus('Editable link copied. The diagram is inside the URL; anyone with the link can read it. No upload occurred.');
      }catch{
        window.prompt('Copy this editable circuit link:',link);
        markStatus('Editable link generated. Copy it from the dialog; the circuit is encoded in the URL, not uploaded.');
      }
    }catch(error){markStatus('Link unavailable: '+error.message,true);}
  };
  $('#handoff-restore').onclick=restoreHandoffDraft;
  $('#handoff-restore-inline').onclick=restoreHandoffDraft;
  $('#handoff-backup-dismiss').onclick=()=>{
    handoffReminderDismissed=true;
    refreshHandoffRestore();
  };
  $('#netlist-export').onclick=()=>{
    const {nets,isolatedPins}=CircuitNetworks.build(diagram,registry);
    download('circuit-netlist.json',JSON.stringify({nets,isolatedPins},null,2)+'\n','application/json');
  };
  const importAccept=$('#file').accept;
  $('#import').onclick=()=>{
    sourceReimportRequested=false;$('#file').accept=importAccept;$('#file').click();
  };
  $('#legacy-reimport').onclick=()=>{
    sourceReimportRequested=true;$('#file').accept='.fz,.fzz';$('#file').click();
  };
  // File pickers may emit cancel during automated uploads, before change.
  // Retain intent until a real file change. Normal Open always resets it.
  $('#file').onchange=async event=>{
    const sourceRecovery=sourceReimportRequested;
    sourceReimportRequested=false;
    try {
      const file=event.target.files[0];
      if(file) {
        if(file.size>10_000_000)throw Error('File exceeds 10 MB import limit.');
        const fromBoard=/\.kicad_pcb$/i.test(file.name);
        const fromFritzing=/\.fzz?$/i.test(file.name);
        const zippedFritzing=/\.fzz$/i.test(file.name);
        const source=zippedFritzing?'':await file.text();
        const svgFile=/\.svg$/i.test(file.name)||(/^\s*<\?xml\b/i.test(source)&&!fromFritzing)||/^\s*<svg\b/i.test(source);
        let candidate,archiveImported=false;
        if(fromBoard){
          await loadOptionalFootprints();
          candidate=CircuitExternalImport.fromKiCadBoard(source,registry,{filename:file.name});
        }else if(fromFritzing){
          let sketch=source;
          if(zippedFritzing){
            const unpacked=await CircuitFritzingZip.readFzz(
              new Uint8Array(await file.arrayBuffer()),async packed=>{
                if(typeof DecompressionStream==='undefined')
                  throw Error('This browser cannot unpack .fzz archives. Extract the .fz sketch and open that instead.');
                let stream;
                try{stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));}
                catch{throw Error('Raw DEFLATE is unavailable. Extract the .fz sketch and open that instead.');}
                const reader=stream.getReader(),chunks=[];let count=0;
                while(true){
                  const result=await reader.read();
                  if(result.done)break;
                  count+=result.value.byteLength;
                  if(count>2_000_000){
                    await reader.cancel();
                    throw Error('Uncompressed Fritzing sketch exceeds 2 MB safety limit.');
                  }
                  chunks.push(result.value);
                }
                const out=new Uint8Array(count);let offset=0;
                for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.length;}
                return out;
              });
            sketch=unpacked.source;
          }
          candidate=CircuitFritzingImport.fromFritzingSketch(sketch,registry,{filename:file.name});
        }else if(svgFile){
          try{candidate=recoverSvg(source);}
          catch(error){
            if(!/unknown type/i.test(error.message)||registry.components.sot23)throw error;
            await loadOptionalFootprints();
            candidate=recoverSvg(source);
          }
        }else{
          const parsed=JSON.parse(source);
          archiveImported=CircuitProject.isProject(parsed);
          if(archiveImported){
            if(parsed.diagram?.components?.some(part=>part?.type&&!registry.components[part.type]))
              await loadOptionalFootprints();
            candidate=CircuitProject.unpack(parsed,registry);
          }else{
            candidate=parsed;
            if(candidate?.components?.some(part=>part?.type&&!registry.components[part.type]))
              await loadOptionalFootprints();
          }
        }
        if(sourceRecovery){
          if(!fromFritzing)throw Error('Choose the original Fritzing .fz or .fzz file.');
          verifyLegacyFritzingReimport(diagram,candidate);
          if(!confirm('The supplied sketch matches recorded parts and electrical nets, but the OLD import cannot prove it is the same original file or which ground socket was used. Only proceed with the actual ORIGINAL Fritzing source. Replace current changes? Undo restores them.'))return;
        }
        if(archiveImported){
          const errors=validateDiagram(candidate);
          if(errors.length)throw Error('Project diagram failed validation: '+errors[0]);
          const previous=localStorage.getItem('circuit-atlas');
          if(previous!==null){
            const backups=handoffBackups();
            if(backups.length>=8)throw Error('Eight previous drafts already saved. Restore or export one before importing an archive.');
            if(!confirm('Open this editable project archive? Your current local draft will be saved under Previous draft. The registry pin contracts have been verified, but build safety has NOT been checked.'))return;
            backups.push(previous);
            // If saving fails, no project is replaced. A declined import does
            // not consume a backup or modify the active document.
            localStorage.setItem(HANDOFF_BACKUP_KEY,JSON.stringify(backups));
          }
        }
        setDocument(candidate);
        if(archiveImported){
          handoffReminderDismissed=false;
          refreshHandoffRestore();
          markStatus('Project imported with matching registered pin geometry and net contracts. Source claims are author-provided, not independently verified; prior local draft saved.');
        }
        if(sourceRecovery)markStatus('Reimported the matching Fritzing source with Arduino’s actual USB-left Uno Rev3, individually verified physical header contacts and original source nets. Undo restores the prior diagram.');
        else if(fromBoard)markStatus('Imported '+candidate.components.length+' licensed footprint views and '+candidate.sourceImport.nets.length+' connected PCB nets. Original copper traces are NOT reproduced; inspect and arrange the editable diagram.');
        else if(fromFritzing)markStatus('Imported '+candidate.components.length+' verified Fritzing part mappings and '+candidate.connections.length+' connections. Original wire bends, unknown parts, and Fritzing artwork are NOT reproduced.');
        else if(svgFile)markStatus('Circuit restored from SVG metadata. External vector edits do not change embedded connections.');
      }
    }catch(error){markStatus('Import failed: '+error.message,true);}
    finally{event.target.value='';event.target.accept=importAccept;}
  };
  document.addEventListener('keydown',event=>{
    const typing=['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName);
    if(event.key==='Escape') {
      if($('#library-panel').classList.contains('open'))closeLibrary(true);
      else if(firstPin)setWireMode(false);
      else{selected=null;render();}
      return;
    }
    if(typing)return;
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z') {
      event.preventDefault();if(event.shiftKey)redo();else undo();
    }else if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='y'){
      event.preventDefault();redo();
    }else if(event.key.toLowerCase()==='r'&&selected?.kind==='component'&&!event.ctrlKey&&!event.metaKey&&!event.altKey){
      event.preventDefault();rotateSelection();
    }else if((event.key==='Delete'||event.key==='Backspace')&&selected) {
      event.preventDefault();removeSelection();
    }else if(selected?.kind==='component' && /^Arrow(Up|Down|Left|Right)$/.test(event.key)
      && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const step=event.shiftKey?10:1;
      const delta={ArrowLeft:[-step,0],ArrowRight:[step,0],
        ArrowUp:[0,-step],ArrowDown:[0,step]}[event.key];
      commit(()=>{
        const part=diagram.components.find(c=>c.id===selected.id);
        if(part){part.x+=delta[0];part.y+=delta[1];}
      });
    }
  });
}
async function initialize() {
  try {
    const response=await fetch('./registry/components.json');
    if(!response.ok)throw Error('Registry unavailable (HTTP '+response.status+')');
    registry=await response.json();
    if(registry.schemaVersion!==1||!registry.components)throw Error('Unsupported registry');
    bindControls();
    physicalMap=CircuitPhysicalMap.attach({
      viewport:$('#viewport'),drawing:svg,host:$('#physical-map'),svg:$('#physical-map-svg'),
      getWorld:()=>({...camera}),getZoom:()=>zoom,
      getMode:()=>wireMode?'wiring':fitRequested?'fit':displayMode,
      getParts:()=>diagram.components.map(part=>{
        const shape=CircuitRotation.size(part,definition(part));
        return {id:part.id,label:part.label||definition(part).name,x:part.x,y:part.y,
          w:shape.w,h:shape.h,selected:selected?.kind==='component'&&selected.id===part.id};
      })
    });
    renderLibrary();
    let hasStoredDraft=false,firstVisit=false;
    try {
      const stored=localStorage.getItem('circuit-atlas');
      hasStoredDraft=stored!==null;
      const saved=stored===null?null:JSON.parse(stored);
      if(saved?.components?.some(part=>part?.type&&!registry.components[part.type]))
        await loadOptionalFootprints();
      if(saved&&!validateDiagram(saved).length)diagram=saved;
    }catch{}
    // Do not overwrite, delete or silently reinterpret existing local files.
    // An intentionally empty saved diagram is not a first visit.
    if(!hasStoredDraft){
      diagram=CircuitCompose.compose(STARTER_DESCRIPTION,registry).diagram;
      firstVisit=true;
    }
    fit();
    render();
    markStatus(firstVisit
      ? 'Starter: official Arduino Uno Rev3 · LED D3 · pull-up button D2. Choose Compose or New.'
      : requiresOriginalFritzingUno(diagram)
        ? 'This saved Fritzing Uno has inaccurate art and lost physical contact identities. Reimport the original .fz/.fzz to recover them; Undo restores this saved diagram.'
        : diagram.components.some(part=>part.type==='uno')
          ? 'This saved circuit still has the inaccurate illustrative Uno. Use the visible authentic Uno upgrade control; Undo preserves the previous version.'
        : (Object.keys(registry.components).length-1)+' new components available. Choose Parts, Example, or Compose.');
    // On a first mobile visit, show the *whole* correctly oriented board and
    // the proven electrical-path ribbon. Existing Read remains a deliberate
    // zoom command, not a forced crop of the very first view.
    if(firstVisit&&window.matchMedia('(max-width:650px)').matches)
      setMobileCanvasFocus(true,false);
    window.CircuitAtlas={
      compose:(prompt,options={})=>CircuitCompose.compose(prompt,registry,options),
      importKiCad:(source,filename)=>CircuitExternalImport.fromKiCadBoard(source,registry,{filename}),
      importFritzing:(source,filename)=>CircuitFritzingImport.fromFritzingSketch(source,registry,{filename}),
      generateSketch:()=>CircuitSketch.generate(diagram,registry),
      checkSketch:source=>CircuitSketch.check(source,diagram,registry),
      autoArrange,
      connectPins:connectExactPins,
      upgradeLegacyUno,
      upgradeBreadboardScale:id=>upgradeBreadboardScale(id,false),
      inspectBus:(component,pin)=>CircuitBusInspector.inspect(diagram,registry,component,pin),
      getDocument:()=>structuredClone(diagram),
      shareLink:()=>CircuitHandoff.url(diagram,location.href),
      exportProject:()=>CircuitProject.pack(diagram,registry),
      inspectProject:archive=>CircuitProject.inspect(archive,registry),
      getSchematic:()=>CircuitViews.schematic(diagram,registry),
      getAssemblyReview:()=>CircuitViews.assembly(diagram,registry),
      setViewMode:setDisplayMode,
      getViewMode:()=>displayMode,
      recoverSVG:recoverSvg,
      loadDocument:setDocument,
      getRegistry:()=>structuredClone(registry),
      loadOptionalFootprints,
      validate:validateDiagram,
      diagnostics,
      netlist:()=>{const {nets,isolatedPins}=CircuitNetworks.build(diagram,registry);return {nets,isolatedPins};},
      exportSVG:exportedSvg,
      exportPlateSVG:exportedPlateSvg,
      routeWire:(w,index=0)=>CircuitRouting.route(w,diagram.components,registry,index),
      inspectRoutes:()=>{
        const routes=CircuitRouting.routeAll(diagram.connections,diagram.components,registry);
        const visuals=CircuitCrossings.decorate(routes);
        return routes.map((r,i)=>({...r,...visuals[i],path:visuals[i].d}));
      }
    };
    refreshHandoffRestore();
    window.addEventListener('hashchange',receiveHandoffLink);
    if(!await receiveHostedDelivery())await receiveHandoffLink();
  }catch(error) {
    const element=$('#app-error');element.textContent='Cannot load Circuit Atlas: '+error.message+'. Open through a web server, not file://.';
    element.classList.add('visible');
    markStatus('Component registry failed to load.',true);
  }
}
initialize();
