'use strict';
/* Deterministic, size-aware placement and magnetic alignment for the editor.
 * All dimensions are SVG user units, and no registry/artwork is mutated.
 */
(function(root) {
  const Rotation=typeof module!=='undefined'&&module.exports?require('./rotation.js'):root.CircuitRotation;
  const ORIGIN={x:60,y:70};
  const GAP=26;
  const GRID=10;
  const roundUp=n=>Math.ceil(n/GRID)*GRID;
  function rectangle(part,registry) {
    const def=registry.components[part.type];
    const size=def&&Rotation.size(part,def);
    if(!size)throw Error('Unknown component type: '+part.type);
    return {left:part.x,top:part.y,right:part.x+size.w,bottom:part.y+size.h};
  }
  function overlaps(a,b,gap=GAP) {
    return a.left<b.right+gap&&a.right+gap>b.left&&
           a.top<b.bottom+gap&&a.bottom+gap>b.top;
  }
  function choose(type,components,registry) {
    const size=registry.components[type]?.size;
    if(!size)throw Error('Unknown component type: '+type);
    const bounds=components.map(part=>rectangle(part,registry));
    const xs=[...new Set([ORIGIN.x,...bounds.map(b=>roundUp(b.right+GAP))])].sort((a,b)=>a-b);
    const ys=[...new Set([ORIGIN.y,...bounds.map(b=>roundUp(b.bottom+GAP))])].sort((a,b)=>a-b);
    // Wrap ordinary diagrams; preserve the full width of exceptionally wide boards.
    const rightLimit=Math.max(1150,ORIGIN.x+size.w+GAP);
    for(const y of ys)for(const x of xs) {
      if(x<ORIGIN.x||y<ORIGIN.y||x+size.w>rightLimit)continue;
      const candidate={left:x,top:y,right:x+size.w,bottom:y+size.h};
      if(bounds.every(other=>!overlaps(candidate,other)))return {x,y};
    }
    return {x:ORIGIN.x,y:roundUp(Math.max(ORIGIN.y,...bounds.map(b=>b.bottom))+GAP)};
  }
  function align(part,position,components,registry,tolerance=8) {
    const def=registry.components[part.type];
    const size=def&&Rotation.size(part,def);
    if(!size)throw Error('Unknown component type: '+part.type);
    const t=Math.max(0,tolerance);
    const centers=(start,length)=>[start,start+length/2,start+length];
    const best={x:{delta:Infinity,guide:null},y:{delta:Infinity,guide:null}};
    for(const other of components) {
      if(other.id===part.id)continue;
      const b=rectangle(other,registry);
      const coordinates={
        x:[centers(position.x,size.w),centers(b.left,b.right-b.left)],
        y:[centers(position.y,size.h),centers(b.top,b.bottom-b.top)]
      };
      for(const axis of ['x','y']) {
        const [ours,theirs]=coordinates[axis];
        for(const moving of ours)for(const fixed of theirs) {
          const delta=fixed-moving;
          if(Math.abs(delta)<=t && Math.abs(delta)<Math.abs(best[axis].delta))
            best[axis]={delta,guide:fixed};
        }
      }
    }
    return {x:position.x+(Number.isFinite(best.x.delta)?best.x.delta:0),
      y:position.y+(Number.isFinite(best.y.delta)?best.y.delta:0),
      guideX:best.x.guide,guideY:best.y.guide};
  }
  const api={choose,align,rectangle,overlaps};
  root.CircuitPlacement=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
