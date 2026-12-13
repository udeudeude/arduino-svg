'use strict';
/*
 * Orthogonal, obstacle-aware connector routing for Circuit Atlas.
 * Geometry is in SVG user units. Wire stubs leave their own component before
 * obstacles are considered; all intermediate segments avoid inflated bounds.
 * Dependency-free so the same module can be tested in Node and in browsers.
 */
(function(root) {
  const Rotation=typeof module!=='undefined'&&module.exports?require('./rotation.js'):root.CircuitRotation;
  // Eight vector units clear component ink at normal line widths. The previous
  // 16/24-unit envelopes overlapped in simple Uno circuits, falsely marking
  // valid LED and board links as blocked red dashes.
  const CLEARANCE = 8;
  const BEND_COST = 22;
  const EPS = 1e-7;
  const coord = (v) => Math.round(v * 1000) / 1000;

  function geometry(endpoint, components, registry) {
    const part = components.find(c=>c.id===endpoint.component);
    if (!part) return null;
    const def = registry.components[part.type];
    const pin = def?.pins.find(p=>p.id===endpoint.pin);
    if (!pin) return null;
    const pt=Rotation.point(part,pin,def);
    return {part, definition:def, point:{x:coord(pt.x),y:coord(pt.y)}};
  }
  function bounds(component, registry, clearance=CLEARANCE) {
    const size = Rotation.size(component,registry.components[component.type]);
    // Component labels sit above the artwork and can extend beyond a small
    // part's width. Reserve that ink area before choosing wire corridors.
    const label=typeof component.label==='string'?component.label:'';
    const labelWidth=label?[...label].length*7:0;
    return {left:component.x-clearance,
            top:component.y-clearance-(label?20:0),
            right:component.x+Math.max(size.w,labelWidth)+clearance,
            bottom:component.y+size.h+clearance};
  }
  function exitPoint(g, others, clearance) {
    const b = bounds(g.part,{components:{[g.part.type]:g.definition}},clearance);
    const p = g.point;
    const size=Rotation.size(g.part,g.definition);
    const options = [
      {distance:Math.abs(p.x-(g.part.x+size.w)),point:{x:b.right,y:p.y}},
      {distance:Math.abs(p.x-g.part.x),point:{x:b.left,y:p.y}},
      {distance:Math.abs(p.y-g.part.y),point:{x:p.x,y:b.top}},
      {distance:Math.abs(p.y-(g.part.y+size.h)),point:{x:p.x,y:b.bottom}}
    ];
    options.sort((a,b)=>a.distance-b.distance);
    return (options.find(o=>clearSegment(g.point,o.point,others))||options[0]).point;
  }
  function clearSegment(a,b,rects) {
    if (Math.abs(a.y-b.y)<EPS) {
      const lo=Math.min(a.x,b.x),hi=Math.max(a.x,b.x);
      return !rects.some(r=>a.y>r.top+EPS && a.y<r.bottom-EPS &&
                            hi>r.left+EPS && lo<r.right-EPS);
    }
    if (Math.abs(a.x-b.x)<EPS) {
      const lo=Math.min(a.y,b.y),hi=Math.max(a.y,b.y);
      return !rects.some(r=>a.x>r.left+EPS && a.x<r.right-EPS &&
                            hi>r.top+EPS && lo<r.bottom-EPS);
    }
    return false;
  }
  function compact(points,protectedPoints=[]) {
    const kept=[];
    for (const p of points) {
      if (!p || (kept.length && kept[kept.length-1].x===p.x && kept[kept.length-1].y===p.y))continue;
      kept.push({x:coord(p.x),y:coord(p.y)});
      while(kept.length>2) {
        const n=kept.length,a=kept[n-3],b=kept[n-2],c=kept[n-1];
        if(((a.x===b.x&&b.x===c.x)||(a.y===b.y&&b.y===c.y))&&
          !protectedPoints.some(p=>coord(p.x)===b.x&&coord(p.y)===b.y))kept.splice(n-2,1);
        else break;
      }
    }
    return kept;
  }
  function quality(points) {
    let result=0;
    for(let i=1;i<points.length;i++)result+=Math.abs(points[i].x-points[i-1].x)+Math.abs(points[i].y-points[i-1].y);
    return result+BEND_COST*Math.max(0,points.length-2);
  }
  // Collinear, overlapping traces are visually ambiguous even when different
  // electrical nets do not touch. Prefer a nearby parallel channel instead.
  // Orthogonal intersections are intentional and remain insulated jump arcs.
  function overlapLength(points, priorRoutes=[]) {
    let result=0;
    const pairs=pts=>{
      const entries=[];
      for(let i=1;i<pts.length;i++){
        const a=pts[i-1],b=pts[i];
        if(Math.abs(a.y-b.y)<EPS && Math.abs(a.x-b.x)>EPS)
          entries.push({axis:'h',fixed:a.y,lo:Math.min(a.x,b.x),hi:Math.max(a.x,b.x)});
        else if(Math.abs(a.x-b.x)<EPS && Math.abs(a.y-b.y)>EPS)
          entries.push({axis:'v',fixed:a.x,lo:Math.min(a.y,b.y),hi:Math.max(a.y,b.y)});
      }
      return entries;
    };
    const segments=pairs(points);
    for(const previous of priorRoutes)for(const other of pairs(previous.points||[]))
      for(const segment of segments)
        if(segment.axis===other.axis && Math.abs(segment.fixed-other.fixed)<EPS)
          result+=Math.max(0,Math.min(segment.hi,other.hi)-Math.max(segment.lo,other.lo));
    return result;
  }
  const OVERLAP_COST=16;
  function routeCost(points,priorRoutes=[]){
    return quality(points)+OVERLAP_COST*overlapLength(points,priorRoutes);
  }
  function isClear(points,rects) {
    for(let i=1;i<points.length;i++)if(!clearSegment(points[i-1],points[i],rects))return false;
    return true;
  }
  function simple(a,b,rects,xs,ys,priorRoutes=[]) {
    const options=[[a,b],[a,{x:b.x,y:a.y},b],[a,{x:a.x,y:b.y},b]];
    for(const x of xs)options.push([a,{x,y:a.y},{x,y:b.y},b]);
    for(const y of ys)options.push([a,{x:a.x,y},{x:b.x,y},b]);
    let best=null,score=Infinity;
    for(const option of options) {
      const points=compact(option);
      if(!isClear(points,rects))continue;
      const cost=routeCost(points,priorRoutes);
      if(cost<score-EPS){best=points;score=cost;}
    }
    return best;
  }
  // Sparse coordinate grid with direction-aware Dijkstra minimizes unnecessary
  // bends. Used when no straight, L, or two-bend route clears all obstacles.
  function search(a,b,rects,xs,ys,priorRoutes=[]) {
    const w=xs.length,h=ys.length,N=w*h,dist=new Float64Array(N*3);
    dist.fill(Infinity);
    const previous=new Int32Array(N*3);previous.fill(-1);
    const heap=[];
    function push(cost,index) {
      const item=[cost,index];let i=heap.length;heap.push(item);
      while(i>0){const p=(i-1)>>1;if(heap[p][0]<=cost)break;heap[i]=heap[p];i=p;}
      heap[i]=item;
    }
    function pop(){
      const first=heap[0],last=heap.pop();
      if(heap.length){let i=0;while(i*2+1<heap.length){let child=i*2+1;
        if(child+1<heap.length&&heap[child+1][0]<heap[child][0])child++;
        if(last[0]<=heap[child][0])break;heap[i]=heap[child];i=child;}heap[i]=last;}
      return first;
    }
    const cells=new Uint8Array(N);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const x=xs[i],y=ys[j];
      cells[j*w+i]=rects.some(r=>x>r.left+EPS&&x<r.right-EPS&&
                                  y>r.top+EPS&&y<r.bottom-EPS)?0:1;
    }
    const startY=ys.indexOf(a.y),startX=xs.indexOf(a.x),
          endY=ys.indexOf(b.y),endX=xs.indexOf(b.x);
    if(startX<0||startY<0||endX<0||endY<0)return null;
    const start=(startY*w+startX)*3,goal=endY*w+endX;
    dist[start]=0;push(0,start);
    let found=-1;
    while(heap.length) {
      const [cost,key]=pop();
      if(cost>dist[key]+EPS)continue;
      const cell=Math.floor(key/3),dir=key%3;
      if(cell===goal){found=key;break;}
      const x=cell%w,y=Math.floor(cell/w);
      const adjacent=[[x-1,y,1],[x+1,y,1],[x,y-1,2],[x,y+1,2]];
      for(const [nx,ny,nd] of adjacent) {
        if(nx<0||nx>=w||ny<0||ny>=h)continue;
        const other=ny*w+nx;
        if(!cells[other])continue;
        const p={x:xs[x],y:ys[y]},q={x:xs[nx],y:ys[ny]};
        if(!clearSegment(p,q,rects))continue;
        const next=other*3+nd;
        const alt=cost+Math.abs(p.x-q.x)+Math.abs(p.y-q.y)+(dir&&dir!==nd?BEND_COST:0)+
          OVERLAP_COST*overlapLength([p,q],priorRoutes);
        if(alt+EPS<dist[next]){dist[next]=alt;previous[next]=key;push(alt,next);}
      }
    }
    if(found<0)return null;
    const path=[];
    for(let cursor=found;cursor>=0;cursor=previous[cursor]){
      const cell=Math.floor(cursor/3);
      path.push({x:xs[cell%w],y:ys[Math.floor(cell/w)]});
    }
    return compact(path.reverse());
  }
  function route(wire, components, registry, lane=0, previousRoutes=[]) {
    // A wire's index is not a physical spacing requirement. Growing obstacle
    // clearance by 8 units for every successive wire forced distant detours,
    // especially the ground returns in composed Uno circuits. One extra
    // 4-unit lane is sufficient; parallel spacing is handled separately by
    // prior-route overlap penalties and the 14-unit channel candidates.
    const clearance=CLEARANCE+4*Math.min(1,Math.max(0,Math.trunc(lane)));
    const from=geometry(wire.from,components,registry),
          to=geometry(wire.to,components,registry);
    if(!from||!to)return {points:[],routed:false};
    const rects=components.map(c=>bounds(c,registry,clearance));
    const a=exitPoint(from,components.filter(c=>c.id!==from.part.id).map(c=>bounds(c,registry,clearance)),clearance);
    const b=exitPoint(to,components.filter(c=>c.id!==to.part.id).map(c=>bounds(c,registry,clearance)),clearance);
    const stubsClear=clearSegment(from.point,a,components.filter(c=>c.id!==from.part.id).map(c=>bounds(c,registry,clearance))) &&
      clearSegment(to.point,b,components.filter(c=>c.id!==to.part.id).map(c=>bounds(c,registry,clearance)));
    // Ordered, absolute vector waypoints are mandatory routing stops.
    // Electrical connectivity remains defined only by from/to endpoints.
    const stops=[a,...(wire.waypoints||[]),b];
    const xs=stops.map(p=>coord(p.x)),ys=stops.map(p=>coord(p.y));
    for(const r of rects){xs.push(r.left,r.right);ys.push(r.top,r.bottom);}
    // Include modest offset channels beside existing traces. This gives
    // ordinary fan-outs a clean escape even when there are no obstacles.
    const prior=previousRoutes.slice(-24);
    for(const previous of prior) {
      const points=previous.points||[];
      for(let i=1;i<points.length;i++) {
        const p=points[i-1],q=points[i];
        if(Math.abs(p.y-q.y)<EPS && Math.abs(p.x-q.x)>EPS)
          ys.push(coord(p.y-14),coord(p.y+14));
        else if(Math.abs(p.x-q.x)<EPS && Math.abs(p.y-q.y)>EPS)
          xs.push(coord(p.x-14),coord(p.x+14));
      }
    }
    const xx=[...new Set(xs.map(coord))].sort((x,y)=>x-y),
          yy=[...new Set(ys.map(coord))].sort((x,y)=>x-y);
    // A waypoint inside an expanded component or its caption is not silently
    // displaced. Show the blocked trace so its author can correct it.
    let clear=stubsClear && (wire.waypoints||[]).every(p=>!rects.some(r=>
      p.x>r.left+EPS&&p.x<r.right-EPS&&p.y>r.top+EPS&&p.y<r.bottom-EPS));
    const middle=[];
    for(let i=1;i<stops.length&&clear;i++) {
      const start=stops[i-1],end=stops[i];
      let leg=simple(start,end,rects,xx,yy,prior);
      if(prior.length) {
        const alternate=search(start,end,rects,xx,yy,prior);
        if(alternate && (!leg||routeCost(alternate,prior)+EPS<routeCost(leg,prior)))
          leg=alternate;
      } else if(!leg)leg=search(start,end,rects,xx,yy);
      if(!leg){clear=false;break;}
      middle.push(...(i===1?leg:leg.slice(1)));
    }
    if(clear)return {points:compact([from.point,...middle,to.point],wire.waypoints||[]),routed:true};
    // Preserve the requested waypoints even when the route is impossible:
    // dashed red geometry is preferable to pretending they were respected.
    if(wire.waypoints?.length) {
      const fallback=[from.point,a];
      let last=a;
      for(const point of wire.waypoints) {
        fallback.push({x:point.x,y:last.y},point);
        last=point;
      }
      fallback.push({x:b.x,y:last.y},b,to.point);
      return {points:compact(fallback,wire.waypoints),routed:false};
    }
    return {points:compact([from.point,a,{x:(a.x+b.x)/2,y:a.y},
      {x:(a.x+b.x)/2,y:b.y},b,to.point]),routed:false};
  }
  function routeAll(wireList,components,registry) {
    const result=[];
    for(const [index,wire] of wireList.entries())
      result.push(route(wire,components,registry,index,result));
    return result;
  }
  function path(points){
    return points.map((p,i)=>(i?'L':'M')+p.x+' '+p.y).join(' ');
  }
  const api={route,routeAll,path,clearSegment,compact,overlapLength};
  root.CircuitRouting=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
