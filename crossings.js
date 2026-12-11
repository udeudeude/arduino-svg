'use strict';
/*
 * Insulated wire-crossing glyphs.
 * Two wires crossing visually never create an electrical connection: only
 * document endpoints and internal component nets determine electrical identity.
 * Draw a small jump arc on the later wire and knock out the lower wire behind
 * the arc. Collinear overlaps are reported rather than silently disguised.
 */
(function(root) {
  const RADIUS=8, GAP=2, EPS=1e-7;
  const round=n=>Math.round(n*1000)/1000;
  const point=p=>round(p.x)+' '+round(p.y);
  const orientation=(a,b)=>Math.abs(a.y-b.y)<EPS?'h':Math.abs(a.x-b.x)<EPS?'v':null;
  function segments(route) {
    const pts=route.points||[],segments=[];
    for(let i=1;i<pts.length;i++) {
      const a=pts[i-1],b=pts[i],axis=orientation(a,b);
      if(axis && (axis==='h'?Math.abs(a.x-b.x):Math.abs(a.y-b.y))>EPS)
        segments.push({a,b,axis,index:i});
    }
    return segments;
  }
  function intersection(a,b) {
    if(a.axis===b.axis) {
      if(a.axis==='h' && Math.abs(a.a.y-b.a.y)<EPS) {
        const length=Math.min(Math.max(a.a.x,a.b.x),Math.max(b.a.x,b.b.x))-
          Math.max(Math.min(a.a.x,a.b.x),Math.min(b.a.x,b.b.x));
        return length>GAP?{overlap:length}:null;
      }
      if(a.axis==='v' && Math.abs(a.a.x-b.a.x)<EPS) {
        const length=Math.min(Math.max(a.a.y,a.b.y),Math.max(b.a.y,b.b.y))-
          Math.max(Math.min(a.a.y,a.b.y),Math.min(b.a.y,b.b.y));
        return length>GAP?{overlap:length}:null;
      }
      return null;
    }
    const h=a.axis==='h'?a:b,v=a.axis==='v'?a:b;
    const x=v.a.x,y=h.a.y;
    const interior=(n,u,v,margin)=>n>Math.min(u,v)+margin-EPS && n<Math.max(u,v)-margin+EPS;
    // Avoid connectors and bends: there isn't enough room for a readable arc.
    if(interior(x,h.a.x,h.b.x,RADIUS+GAP)&&interior(y,v.a.y,v.b.y,RADIUS+GAP))
      return {x:round(x),y:round(y)};
    return null;
  }
  // Multiple wires can legitimately share a connector. The first few units
  // of a shared pin escape are inherently coincident and should not trigger an
  // impossible-to-resolve warning. Long shared runs still produce diagnostics.
  const SHARED_STUB_ALLOWANCE=36;
  function sharedPadAllowance(route,a,otherRoute,b) {
    const terminals=(r,segment)=>{
      const result=[];
      if(segment.index===1)result.push(segment.a);
      if(segment.index===(r.points||[]).length-1)result.push(segment.b);
      return result;
    };
    const x=terminals(route,a),y=terminals(otherRoute,b);
    return x.some(p=>y.some(q=>Math.abs(p.x-q.x)<EPS&&Math.abs(p.y-q.y)<EPS))?
      SHARED_STUB_ALLOWANCE:0;
  }
  function decorate(routes) {
    const result=[];
    for(let i=0;i<routes.length;i++) {
      const current=routes[i],points=current.points||[],own=segments(current);
      const bridges=[],overlaps=[];
      for(let j=0;j<i;j++) {
        for(const segment of own) for(const prior of segments(routes[j])) {
          const match=intersection(segment,prior);
          if(!match)continue;
          if('overlap' in match) {
            const excess=round(Math.max(0,match.overlap-sharedPadAllowance(current,segment,routes[j],prior)));
            if(excess>GAP)overlaps.push({with:j,segment:segment.index,length:excess});
          } else bridges.push({with:j,segment:segment.index,x:match.x,y:match.y});
        }
      }
      let d=points.length?'M'+point(points[0]):'';
      const arches=[];
      for(let s=1;s<points.length;s++) {
        const start=points[s-1],end=points[s],axis=orientation(start,end);
        const wanted=bridges.filter(b=>b.segment===s);
        const along=p=>axis==='h'?p.x:p.y;
        const sign=Math.sign(along(end)-along(start));
        wanted.sort((a,b)=>(along(a)-along(b))*sign);
        let previous=-Infinity;
        for(const crossing of wanted) {
          const distance=Math.abs(along(crossing)-along(start));
          if(distance-previous<2*RADIUS+GAP)continue;
          previous=distance;
          const before=axis==='h'?{x:crossing.x-sign*RADIUS,y:start.y}:
            {x:start.x,y:crossing.y-sign*RADIUS};
          const after=axis==='h'?{x:crossing.x+sign*RADIUS,y:start.y}:
            {x:start.x,y:crossing.y+sign*RADIUS};
          const control=axis==='h'?{x:crossing.x,y:start.y-2*RADIUS}:
            {x:start.x+2*RADIUS,y:crossing.y};
          const arc='M'+point(before)+' Q'+point(control)+' '+point(after);
          d+=' L'+point(before)+' Q'+point(control)+' '+point(after);
          arches.push(arc);
        }
        d+=' L'+point(end);
      }
      result.push({d,arches,bridges,overlaps});
    }
    return result;
  }
  const api={decorate,intersection,segments,RADIUS};
  root.CircuitCrossings=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
