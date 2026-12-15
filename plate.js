'use strict';
/* A restrained, source-attributed editorial plate around the original, editable
 * circuit drawing. Does not alter artwork, pads, wires, or diagram metadata. */
globalThis.CircuitPlate = (() => {
  const n = value => Math.round(value * 100) / 100;
  const text = (x, y, value, size, color, weight = 400, extra = {}) => ({
    tag: 'text',
    attrs: { x: n(x), y: n(y), 'font-family': 'system-ui,Arial,sans-serif',
      'font-size': size, 'font-weight': weight, fill: color, ...extra },
    text: String(value)
  });
  const line = (x1, y1, x2, y2, color, width = 1) => ({
    tag: 'line',
    attrs: { x1: n(x1), y1: n(y1), x2: n(x2), y2: n(y2),
      stroke: color, 'stroke-width': width }
  });
  const rect = (x, y, width, height, fill) => ({
    tag: 'rect', attrs: { x: n(x), y: n(y), width: n(width), height: n(height), fill }
  });
  function wrap(value, maxChars) {
    const words = String(value).split(/\s+/).filter(Boolean);
    const result = [];
    let current = '';
    for (const word of words) {
      if ((current + ' ' + word).trim().length > maxChars && current) {
        result.push(current); current = '';
      }
      if (word.length > maxChars) {
        if (current) { result.push(current); current = ''; }
        for (let i = 0; i < word.length; i += maxChars)
          result.push(word.slice(i, i + maxChars));
      } else current += (current ? ' ' : '') + word;
    }
    if (current) result.push(current);
    return result;
  }
  function credits(diagram, registry) {
    const names = new Map();
    for (const part of diagram.components) {
      const asset = registry.components[part.type].artwork || {};
      const by = asset.author || asset.source || 'Source not recorded';
      const license = asset.license || 'License not recorded';
      const key = by + '\u0000' + license;
      if (!names.has(key)) names.set(key, { by, license, count: 0 });
      names.get(key).count += 1;
    }
    return [...names.values()].sort((a, b) => {
      const external = a => a.license === 'CC0-1.0' ? 1 : 0;
      return external(a) - external(b) || a.by.localeCompare(b.by);
    }).map(asset => asset.by + ' / ' + asset.license +
      ' / ' + asset.count + (asset.count === 1 ? ' component' : ' components'));
  }
  // This is an index of EXISTING electrical wires, never a plan of physical
  // breadboard holes or a guessed series circuit. Signal names come from the
  // same registered connector identities used by editor routing and export.
  function connectionLabels(diagram, registry) {
    const byId=new Map(diagram.components.map(part=>[part.id,part]));
    const endpoint=end=>{
      if(!end||!end.component||!end.pin)return 'Unresolved endpoint';
      const part=byId.get(end.component);
      if(!part)return 'Missing component '+end.component+' / '+end.pin;
      const def=registry.components[part.type]||{};
      const pin=(def.pins||[]).find(item=>item.id===end.pin);
      const name=(typeof part.label==='string'&&part.label.trim())
        ?part.label.trim():(def.name||part.type);
      const contact=pin?.signal
        ?pin.signal+(pin.id===pin.signal?'':' ['+pin.id+']')
        :String(end.pin);
      return name+' ('+part.id+') · '+contact;
    };
    return diagram.connections.map(wire=>
      endpoint(wire?.from)+' ↔ '+endpoint(wire?.to));
  }
  function layout(bounds, diagram, registry) {
    if (!bounds || !['x', 'y', 'w', 'h'].every(key => Number.isFinite(bounds[key])) ||
        bounds.w < 240 || bounds.h < 150 ||
        !Array.isArray(diagram?.components) || !Array.isArray(diagram?.connections))
      throw Error('Invalid drawing bounds or diagram for publication plate');
    // Scale typography to physical diagram size: a wide Uno plate should
    // not print a barely legible 10-unit author credit beside a 1000-unit board.
    const scale=Math.min(2,Math.max(1,bounds.w/650));
    const u=value=>n(value*scale);
    const left=bounds.x+u(18), right=bounds.x+bounds.w-u(18);
    const top=bounds.y-u(116);
    const after=bounds.y+bounds.h;
    const contentWidth=bounds.w-u(36);
    const sourceCredits=credits(diagram,registry);
    const lines=(sourceCredits.length?sourceCredits:['No components in this document'])
      .flatMap(s=>wrap(s,Math.max(24,Math.floor(contentWidth/u(6.4)))));
    const caution=wrap('Illustrative vector diagram. Check component ratings and physical pinouts before assembly.',
      Math.max(24,Math.floor(contentWidth/u(6.4))));
    // 120 entries bound the size of an automatically produced plate; if there
    // are more wires, say exactly how many are omitted. Never silently imply
    // that a truncated list is a complete physical assembly schedule.
    const exactWires=connectionLabels(diagram,registry);
    const rows=exactWires.slice(0,120).map(value=>
      wrap(value,Math.max(18,Math.floor((contentWidth-u(50))/u(6.1)))));
    if(!rows.length)rows.push(['No drawn wires in this circuit.']);
    const omitted=Math.max(0,exactWires.length-120);
    if(omitted)rows.push([omitted+' additional wires are not listed on this plate. Use the diagram or exported JSON.']);
    const rowHeight=row=>u(10+14*row.length);
    const indexStart=after+u(74);
    const indexEnd=indexStart+rows.reduce((sum,row)=>sum+rowHeight(row)+u(4),0);
    const creditTitleY=indexEnd+u(26);
    const noteTop=creditTitleY+u(35+lines.length*16);
    const pageBottom=noteTop+u(18+caution.length*14+35);
    const page={x:bounds.x-u(20),y:top,w:bounds.w+u(40),h:n(pageBottom-top)};
    const art=[];
    // The document remains one editable SVG: all the index's typography,
    // bands and rules are native vector elements. No raster screenshots.
    art.push(rect(page.x,page.y,page.w,page.h,'#f5f4ef'));
    art.push(rect(page.x,page.y,u(5),page.h,'#1a625e'));
    art.push(text(left,top+u(25),'CIRCUIT ATLAS   /   VECTOR PLATE',u(10),'#1a625e',750,
      {'letter-spacing':u(1.25)}));
    art.push(text(left,top+u(70),'CIRCUIT STUDY',u(27),'#172f39',760,
      {'letter-spacing':u(-0.45)}));
    const count=diagram.components.length+' components  /  '+
      diagram.connections.length+' connections';
    art.push(text(left,top+u(93),count,u(11),'#5c7177',500));
    art.push(line(left,bounds.y-u(13),right,bounds.y-u(13),'#84a7a0',u(1.4)));
    for(const x of [left,right]){
      art.push(line(x,bounds.y-u(20),x,bounds.y-u(8),'#84a7a0',u(1)));
      art.push(line(x,after+u(8),x,after+u(20),'#84a7a0',u(1)));
    }
    art.push(line(left,after+u(15),right,after+u(15),'#84a7a0',u(1.4)));
    art.push(text(left,after+u(43),'CONNECTION INDEX',u(11),'#1a625e',750,
      {'letter-spacing':u(1.2)}));
    art.push(text(left,after+u(61),'Direct drawn terminals; not a physical jumper-placement plan.',
      u(9),'#59717a',500));
    let y=indexStart;
    rows.forEach((row,index)=>{
      const h=rowHeight(row);
      art.push(rect(left,y,contentWidth,h,index%2?'#e8eeec':'#e1e9e6'));
      const ordinal=omitted&&index===rows.length-1?'…'
        :exactWires.length?String(index+1).padStart(2,'0'):'—';
      art.push(text(left+u(8),y+u(17),ordinal,u(10),'#246b65',750));
      row.forEach((lineText,lineIndex)=>
        art.push(text(left+u(39),y+u(17+14*lineIndex),lineText,u(10),'#233d44',500)));
      y+=h+u(4);
    });
    art.push(text(left,creditTitleY,'ARTWORK & RIGHTS',u(10),'#1a625e',750,
      {'letter-spacing':u(1.25)}));
    lines.forEach((caption,index)=>
      art.push(text(left,creditTitleY+u(21+index*16),caption,u(10.5),'#344f57')));
    art.push(line(left,noteTop,right,noteTop,'#c0cec9',u(0.9)));
    caution.forEach((caption,index)=>
      art.push(text(left,noteTop+u(18+index*14),caption,u(9.5),'#62757a')));
    art.push(text(left,pageBottom-u(12),'SELF-CONTAINED  /  REOPENABLE  /  EDITABLE SVG',
      u(9),'#5f7779',650,{'letter-spacing':u(0.5)}));
    return {page,art,scale,diagramBounds:{...bounds},creditLines:lines,
      indexedConnections:Math.min(120,exactWires.length),omittedConnections:omitted};
  }
  return { layout, credits, wrap, connectionLabels };
})();
