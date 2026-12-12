'use strict';
/* Reversible, deterministic layout of an existing electrical graph. Changes only
 * component x/y. Never changes pad identities, rotations, nets or artwork.
 */
(function(root) {
  const Rotation=typeof module!=='undefined'&&module.exports?require('./rotation.js'):root.CircuitRotation;
  const Routing=typeof module!=='undefined'&&module.exports?require('./routing.js'):root.CircuitRouting;
  const Crossings=typeof module!=='undefined'&&module.exports?require('./crossings.js'):root.CircuitCrossings;
  const GAP=48, MIN=32, EPS=1e-6;
  const snap=v=>Math.round(v/10)*10;
  const rect=(part,registry)=>{
    const size=Rotation.size(part,registry.components[part.type]);
    const label=typeof part.label==='string'?part.label:'';
    return {left:part.x-10,top:part.y-(label?30:10),
      right:part.x+Math.max(size.w,label.length*7)+10,bottom:part.y+size.h+10};
  };
  const collision=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
  const length=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
  const getPoint=(part,pinId,registry)=>{
    const def=registry.components[part.type];
    const pin=def.pins.find(p=>p.id===pinId);
    return pin?Rotation.point(part,pin,def):null;
  };
  const bounds=(parts,registry)=>{
    const all=parts.map(p=>rect(p,registry));
    return {left:Math.min(...all.map(p=>p.left)),right:Math.max(...all.map(p=>p.right)),
      top:Math.min(...all.map(p=>p.top)),bottom:Math.max(...all.map(p=>p.bottom))};
  };
  function properCrossing(a,b,c,d) {
    const turn=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
    const x=turn(a,b,c),y=turn(a,b,d),z=turn(c,d,a),w=turn(c,d,b);
    return x*y<-EPS&&z*w<-EPS;
  }
  function crossesBox(a,b,box) {
    // Liang-Barsky: only an internal passage through a component counts.
    const dx=b.x-a.x,dy=b.y-a.y;
    let near=0,far=1;
    for(const [p,q] of [[-dx,a.x-box.left],[dx,box.right-a.x],[-dy,a.y-box.top],[dy,box.bottom-a.y]]){
      if(Math.abs(p)<EPS){if(q<0)return false;continue;}
      const t=q/p;
      if(p<0)near=Math.max(near,t);else far=Math.min(far,t);
      if(near>far)return false;
    }
    return far>0.04&&near<0.96;
  }
  function assess(parts,wires,registry) {
    if(!parts.length)return {score:0,collisions:0,straightCrossings:0,obstructions:0,wireLength:0};
    const byId=new Map(parts.map(p=>[p.id,p]));
    const boxes=parts.map(p=>rect(p,registry));
    let collisions=0;
    for(let i=0;i<parts.length;i++)for(let j=0;j<i;j++)if(collision(boxes[i],boxes[j]))collisions++;
    const segments=[];
    let wireLength=0,obstructions=0,straightCrossings=0;
    for(const wire of wires){
      const a=byId.get(wire.from.component),b=byId.get(wire.to.component);
      if(!a||!b)continue;
      const from=getPoint(a,wire.from.pin,registry),to=getPoint(b,wire.to.pin,registry);
      if(!from||!to)continue;
      wireLength+=length(from,to);
      // Long diagonals make clutter; orthogonal routes will still be used.
      if(Math.abs(from.x-to.x)>20&&Math.abs(from.y-to.y)>20)wireLength+=Math.min(Math.abs(from.x-to.x),Math.abs(from.y-to.y))*.3;
      boxes.forEach((r,i)=>{if(parts[i].id!==a.id&&parts[i].id!==b.id&&crossesBox(from,to,r))obstructions++;});
      segments.push({from,to,a:a.id,b:b.id});
    }
    for(let i=0;i<segments.length;i++)for(let j=0;j<i;j++){
      const a=segments[i],b=segments[j];
      if(a.a===b.a||a.a===b.b||a.b===b.a||a.b===b.b)continue;
      if(properCrossing(a.from,a.to,b.from,b.to))straightCrossings++;
    }
    const area=bounds(parts,registry),wide=area.right-area.left,high=area.bottom-area.top;
    const compactness=.085*(wide+high)+.0004*wide*high;
    return {score:collisions*1e8+wireLength+obstructions*900+straightCrossings*480+compactness,
      collisions,straightCrossings,obstructions,wireLength:Math.round(wireLength)};
  }
  function candidates(part,placed,wires,registry) {
    const def=registry.components[part.type],size=Rotation.size(part,def);
    const out=[],seen=new Set();
    function add(x,y) {
      x=snap(x);y=snap(y);
      if(!Number.isFinite(x)||!Number.isFinite(y)||x<MIN||y<MIN||x>20000||y>20000)return;
      const key=x+','+y;
      if(!seen.has(key)){seen.add(key);out.push({...part,x,y});}
    }
    const near=new Map();
    const existing=new Map(placed.map(p=>[p.id,p]));
    for(const wire of wires) {
      let here,there;
      if(wire.from.component===part.id){here=wire.from;there=wire.to;}
      else if(wire.to.component===part.id){here=wire.to;there=wire.from;}
      else continue;
      const local=existing.get(there.component);
      if(local){const entry=near.get(local.id)||{part:local,links:[]};entry.links.push({ours:here.pin,theirs:there.pin});near.set(local.id,entry);}
    }
    const neighbours=near.size?[...near.values()]:placed.map(p=>({part:p,links:[]}));
    for(const {part:other,links} of neighbours) {
      const r=rect(other,registry),cx=(r.left+r.right)/2,cy=(r.top+r.bottom)/2;
      const placements=[];
      for(const link of links) {
        const world=getPoint(other,link.theirs,registry);
        const local=getPoint({...part,x:0,y:0},link.ours,registry);
        if(world&&local)placements.push({dx:world.x-local.x,dy:world.y-local.y});
      }
      const ideal=placements.length?{
        dx:placements.reduce((sum,p)=>sum+p.dx,0)/placements.length,
        dy:placements.reduce((sum,p)=>sum+p.dy,0)/placements.length
      }:{dx:cx-size.w/2,dy:cy-size.h/2};
      const right=r.right+GAP,left=r.left-size.w-GAP,down=r.bottom+GAP,up=r.top-size.h-GAP;
      for(const shift of [0,-50,50]) {
        add(right,ideal.dy+shift);add(left,ideal.dy+shift);
        add(ideal.dx+shift,down);add(ideal.dx+shift,up);
      }
      add(right,cy-size.h/2);add(left,cy-size.h/2);
      add(cx-size.w/2,down);add(cx-size.w/2,up);
    }
    // A measured fallback: gaps along the perimeter of the current layout.
    const whole=bounds(placed,registry);
    add(whole.right+GAP,whole.top+30);add(whole.left+30,whole.bottom+GAP);
    return out;
  }
  function routeMetrics(parts,wires,registry) {
    const routes=Routing.routeAll(wires,parts,registry);
    const visuals=Crossings.decorate(routes);
    return {
      blocked:routes.filter(r=>!r.routed).length,
      bridgeCount:visuals.reduce((sum,v)=>sum+v.bridges.length,0),
      overlappingWireUnits:Math.round(visuals.reduce((sum,v)=>sum+v.overlaps.reduce((s,o)=>s+o.length,0),0)),
      totalRouteLength:Math.round(routes.reduce((total,r)=>total+r.points.slice(1).reduce((s,p,i)=>s+length(p,r.points[i]),0),0))
    };
  }
  function arrange(document,registry) {
    if(!document?.components||!Array.isArray(document.connections)||!registry?.components)
      throw Error('A valid circuit diagram and registry are required.');
    if(document.components.length>30||document.connections.length>90)
      throw Error('Automatic arrangement currently supports at most 30 components and 90 wires.');
    if(document.connections.some(w=>w.waypoints?.length))
      throw Error('Remove custom wire bend points before Auto-arrange: their fixed coordinates must not be moved or silently ignored.');
    const original=document.components.map(p=>({...p}));
    if(original.length<2)return {components:original,changed:false,reason:'Add at least two components.',before:assess(original,document.connections,registry)};
    for(const p of original)if(!registry.components[p.type])throw Error('Unknown component type: '+p.type);
    const degree=new Map(original.map(p=>[p.id,0]));
    for(const w of document.connections){
      for(const p of [w.from.component,w.to.component])degree.set(p,(degree.get(p)||0)+1);
    }
    const area=p=>{const s=Rotation.size(p,registry.components[p.type]);return s.w*s.h;};
    const anchors=original.filter(p=>/^(uno|nano|arduino|breadboard)/i.test(p.type));
    const anchor=(anchors.length?anchors:original).slice().sort((a,b)=>area(b)-area(a)||original.indexOf(a)-original.indexOf(b))[0];
    const placed=[anchor];
    const remaining=new Set(original.filter(p=>p!==anchor).map(p=>p.id));
    while(remaining.size) {
      const part=original.filter(p=>remaining.has(p.id)).sort((a,b)=>{
        const attached=p=>document.connections.filter(w=>
          w.from.component===p.id&&placed.some(x=>x.id===w.to.component)||
          w.to.component===p.id&&placed.some(x=>x.id===w.from.component)).length;
        return attached(b)-attached(a)||degree.get(b.id)-degree.get(a.id)||original.indexOf(a)-original.indexOf(b);
      })[0];
      let best=null,bestScore=Infinity;
      for(const candidate of candidates(part,placed,document.connections,registry)){
        const test=[...placed,candidate];
        const quality=assess(test,document.connections.filter(w=>
          test.some(p=>p.id===w.from.component)&&test.some(p=>p.id===w.to.component)),registry);
        if(quality.collisions)continue;
        if(quality.score<bestScore-EPS){best=candidate;bestScore=quality.score;}
      }
      if(!best)throw Error('No non-overlapping position found for '+part.id);
      placed.push(best);remaining.delete(part.id);
    }
    // Coordinate descent gives jointly connected parts a chance to settle
    // after their neighbours have found homes. Never move the anchor.
    for(let pass=0;pass<2;pass++){
      let moved=false;
      for(const part of placed.slice(1)){
        const others=placed.filter(p=>p.id!==part.id);
        let best=part,bestScore=assess(placed,document.connections,registry).score;
        for(const candidate of candidates(part,others,document.connections,registry)){
          const proposal=others.concat(candidate);
          const quality=assess(proposal,document.connections,registry);
          if(!quality.collisions&&quality.score<bestScore-EPS){best=candidate;bestScore=quality.score;}
        }
        if(best!==part){placed[placed.findIndex(p=>p.id===part.id)]=best;moved=true;}
      }
      if(!moved)break;
    }
    const proposed=original.map(p=>placed.find(q=>q.id===p.id));
    const before=assess(original,document.connections,registry);
    const oldRoutes=routeMetrics(original,document.connections,registry);
    // The proxy may discover an aesthetically promising compact position that
    // the real router cannot clear. Instead of discarding the entire attempt,
    // conservatively move toward it until the real traces remain routable.
    // Route metrics, not our linear proxy, have final veto power.
    const total=(quality,routes)=>quality.score+routes.bridgeCount*180+
      routes.overlappingWireUnits*8;
    let chosen=null,chosenQuality=null,chosenRoutes=null;
    let bestTotal=total(before,oldRoutes);
    for(const fraction of [1,.9,.8,.7,.6,.5,.4,.3,.2,.1,.05]) {
      const trial=original.map((part,i)=>({
        ...part,
        x:Math.round(part.x+(proposed[i].x-part.x)*fraction),
        y:Math.round(part.y+(proposed[i].y-part.y)*fraction)
      }));
      const quality=assess(trial,document.connections,registry);
      if(quality.collisions||quality.score>=before.score-EPS)continue;
      const routes=routeMetrics(trial,document.connections,registry);
      if(routes.blocked>oldRoutes.blocked)continue;
      const scored=total(quality,routes);
      if(scored<bestTotal-EPS){
        chosen=trial;chosenQuality=quality;chosenRoutes=routes;bestTotal=scored;
      }
    }
    // Final review uses the ACTUAL routed wires, not the preliminary
    // straight-line estimate. A small, bounded deterministic neighborhood
    // search can repair a blocked connection caused by another placed part
    // without altering electrical topology, board location, or artwork.
    let refined=chosen||original,refinedQuality=chosenQuality||before;
    let refinedRoutes=chosenRoutes||oldRoutes;
    const routedCost=(quality,routes)=>quality.score+
      routes.blocked*60000+routes.bridgeCount*700+
      routes.overlappingWireUnits*18+routes.totalRouteLength*.2;
    let refinedScore=routedCost(refinedQuality,refinedRoutes);
    for(let pass=0;pass<2;pass++){
      let changed=false;
      for(const moving of refined){
        if(moving.id===anchor.id)continue;
        const others=refined.filter(p=>p.id!==moving.id);
        const offsets=[[0,-160],[0,160],[-160,0],[160,0],
          [-90,0],[90,0],[0,-90],[0,90],
          [-90,-90],[90,-90],[-90,90],[90,90]];
        const alternatives=[
          ...candidates(moving,others,document.connections,registry).slice(0,24),
          ...offsets.map(([dx,dy])=>({...moving,x:snap(moving.x+dx),y:snap(moving.y+dy)}))
        ];
        let local=null,localQuality=null,localRoutes=null,localScore=refinedScore;
        for(const candidate of alternatives){
          if(candidate.x<MIN||candidate.y<MIN||candidate.x>20000||candidate.y>20000)continue;
          const trial=refined.map(p=>p.id===moving.id?candidate:p);
          const quality=assess(trial,document.connections,registry);
          if(quality.collisions||quality.score>refinedQuality.score+12000)continue;
          const routes=routeMetrics(trial,document.connections,registry);
          if(routes.blocked>oldRoutes.blocked)continue;
          const score=routedCost(quality,routes);
          if(score<localScore-EPS){
            local=candidate;localQuality=quality;localRoutes=routes;localScore=score;
          }
        }
        if(local){
          refined=refined.map(p=>p.id===moving.id?local:p);
          refinedQuality=localQuality;refinedRoutes=localRoutes;
          refinedScore=localScore;changed=true;
        }
      }
      if(!changed)break;
    }
    // Improvement is measured against the original as well as the tentative
    // layout, so a route-improvement cannot mask a severe visual regression.
    if(refinedScore<routedCost(before,oldRoutes)-EPS &&
       refinedQuality.collisions===0&&refinedRoutes.blocked<=oldRoutes.blocked){
      chosen=refined;chosenQuality=refinedQuality;chosenRoutes=refinedRoutes;
    }
    return {
      components:chosen||original,
      changed:Boolean(chosen&&chosen.some((p,i)=>p.x!==original[i].x||p.y!==original[i].y)),
      reason:chosen?'':'No layout improved the wiring without introducing component collisions or blocked traces.',
      before:{...before,...oldRoutes},
      after:chosen?{...chosenQuality,...chosenRoutes}:{...before,...oldRoutes},
      anchor:anchor.id
    };
  }
  const api={arrange,assess,rect,routeMetrics};
  root.CircuitAutoLayout=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
