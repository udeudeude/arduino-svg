'use strict';
/* Read-only representations of the SAME saved electrical model. We never
 * rewrite component positions or terminal IDs to make a drawing look tidy.
 * A conventional symbolic view is only rendered for recognized circuitry. */
(function(root){
  const Sketch=typeof module!=='undefined'&&module.exports?require('./arduino-code.js'):root.CircuitSketch;
  const Nets=typeof module!=='undefined'&&module.exports?require('./networks.js'):root.CircuitNetworks;
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=v=>Number.isFinite(v)?new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(v):'?';
  const label=(part,registry)=>part.label||registry.components[part.type]?.name||part.id;
  function endpoint(end,document,registry){
    const part=document.components.find(p=>p.id===end.component);
    const def=part&&registry.components[part.type];
    const pin=def?.pins.find(p=>p.id===end.pin);
    if(!part||!pin)throw Error('Unknown registered terminal '+end.component+'.'+end.pin);
    return {component:part.id,pin:end.pin,partLabel:label(part,registry),
      signal:pin.signal||pin.id,role:pin.role||'unspecified'};
  }
  function assembly(diagram,registry){
    // Recorded electrical wire endpoints, NOT verified physical lead insertion
    // points, jumper dimensions or a safe chronological assembly sequence.
    return {
      steps:diagram.connections.map((wire,i)=>({
        index:i+1,from:endpoint(wire.from,diagram,registry),
        to:endpoint(wire.to,diagram,registry)
      })),
      notice:'Electrical connection review only. Physical jumper length, breadboard insertion holes, lead geometry and safe construction order have NOT been verified.'
    };
  }
  function schematic(diagram,registry){
    const topology=Sketch.inspect(diagram,registry);
    const nets=Nets.build(diagram,registry);
    const errors=[...topology.errors];
    const recognized=!errors.length&&!!topology.board&&
      topology.outputs.length+topology.inputs.length>0;
    if(!recognized){
      // A real connection index is preferable to a fabricated schematic for
      // unsupported topologies, imports, footprints and mixed supply circuits.
      return {recognized:false,errors,connections:assembly(diagram,registry).steps,
        nets:nets.nets.filter(n=>n.members.some(end=>diagram.connections.some(w=>
          (w.from.component===end.component&&w.from.pin===end.pin)||
          (w.to.component===end.component&&w.to.pin===end.pin))))};
    }
    const board=diagram.components.find(c=>c.id===topology.board.id);
    const rows=[...topology.outputs.map(o=>({...o,kind:'led'})),
      ...topology.inputs.map(o=>({...o,kind:'button'}))]
      .sort((a,b)=>a.pin-b.pin||a.kind.localeCompare(b.kind));
    const height=188+rows.length*90,groundY=height-62;
    const ink='#163947',muted='#52717a',wire='#146c73',partFill='#f7faf8';
    const text=(x,y,s,size=15,bold=false,anchor='start',color=ink)=>
      `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${color}" font-size="${size}" font-weight="${bold?700:400}" font-family="system-ui,Arial,sans-serif">${esc(s)}</text>`;
    const line=(x1,y1,x2,y2,width=3)=>
      `<path d="M${x1} ${y1}L${x2} ${y2}" fill="none" stroke="${wire}" stroke-width="${width}" stroke-linecap="round"/>`;
    const marks=[];
    marks.push(`<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Recognized electrical schematic for ${rows.length} connected device branches" viewBox="0 0 820 ${height}" width="820" height="${height}" class="electrical-schematic">`);
    marks.push(`<rect width="820" height="${height}" fill="#f7faf9" rx="12"/>`);
    marks.push(text(28,33,'ELECTRICAL SCHEMATIC',17,true));
    marks.push(text(28,54,'Symbolic circuitry, independent of physical dimensions',12,false,'start',muted));
    marks.push(`<rect x="26" y="76" width="164" height="${groundY-52}" rx="9" fill="#dceced" stroke="#47777a" stroke-width="2"/>`);
    marks.push(text(108,100,board.type==='nano-populated'?'ARDUINO NANO':'ARDUINO UNO',15,true,'middle'));
    marks.push(text(108,120,'registered I/O',11,false,'middle',muted));
    marks.push(line(190,groundY,740,groundY));
    marks.push(line(740,154,740,groundY));
    marks.push(text(722,groundY-10,'GND bus',12,false,'end',muted));
    marks.push(text(168,groundY-8,'GND',12,true,'end'));
    marks.push(`<circle cx="190" cy="${groundY}" r="5" fill="${wire}"/>`);
    for(const [i,row] of rows.entries()){
      const y=154+i*90;
      const part=diagram.components.find(c=>c.id===row.component);
      const full=part?.label||row.component;
      marks.push(text(171,y-7,'D'+row.pin,13,true,'end'));
      marks.push(line(190,y,280,y));
      marks.push(`<circle cx="190" cy="${y}" r="4" fill="${wire}"/>`);
      if(row.kind==='led'){
        const r=diagram.components.find(c=>c.id===row.resistor);
        const rLabel=Number.isFinite(r?.resistanceOhms)?fmt(r.resistanceOhms)+' Ω':'value unverified';
        // IEC rectangular resistor, diode bar and LED emission arrows.
        marks.push(`<rect x="280" y="${y-13}" width="87" height="26" rx="1" fill="${partFill}" stroke="${ink}" stroke-width="2.5"/>`);
        marks.push(text(324,y-24,(r?.label||row.resistor)+' · '+rLabel,11,true,'middle'));
        marks.push(line(367,y,455,y));
        marks.push(`<polygon points="455,${y-18} 455,${y+18} 493,${y}" fill="${partFill}" stroke="${ink}" stroke-width="2.5"/>`);
        marks.push(`<path d="M495 ${y-20}V${y+20}" stroke="${ink}" stroke-width="3"/>`);
        marks.push(`<path d="M464 ${y-26}l14 -18m-3 0h9v9M483 ${y-28}l13 -16m-2 0h9v9" stroke="#ad622c" stroke-width="2" fill="none"/>`);
        marks.push(text(478,y+39,full+' · A → K',12,true,'middle'));
        marks.push(line(496,y,740,y));
      }else{
        marks.push(line(280,y,364,y));
        marks.push(`<circle cx="368" cy="${y}" r="5" fill="${partFill}" stroke="${ink}" stroke-width="2"/>`);
        marks.push(`<circle cx="441" cy="${y}" r="5" fill="${partFill}" stroke="${ink}" stroke-width="2"/>`);
        marks.push(`<path d="M370 ${y-5}L437 ${y-22}" stroke="${ink}" stroke-width="3" fill="none"/>`);
        marks.push(line(446,y,740,y));
        marks.push(text(407,y-37,full+' · normally open',12,true,'middle'));
        marks.push(text(407,y+31,'INPUT_PULLUP · active LOW',12,false,'middle',muted));
      }
      marks.push(`<circle cx="740" cy="${y}" r="4" fill="${wire}"/>`);
    }
    marks.push(text(28,height-17,'Verify supply, component ratings and polarity before assembly.',12,false,'start',muted));
    marks.push('</svg>');
    return {recognized:true,svg:marks.join(''),rows,errors:[],
      notice:'Registered electrical nets, not physical lead placement. Diodes and switches are conventional symbols.'};
  }
  const api={schematic,assembly,endpoint};
  root.CircuitViews=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
