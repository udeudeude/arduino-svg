'use strict';
/* Read-only navigator derived from the SAME physical document and camera.
 * Rectangles are object footprints, not PCB pad or jumper placement. */
(function(root){
  const NS='http://www.w3.org/2000/svg';
  const finite=n=>typeof n==='number'&&Number.isFinite(n);
  function region(world,drawing,viewport,scale){
    if(![world?.x,world?.y,world?.w,world?.h,drawing?.left,drawing?.top,
      viewport?.left,viewport?.top,viewport?.width,viewport?.height,scale].every(finite)||
      world.w<=0||world.h<=0||viewport.width<=0||viewport.height<=0||scale<=0)
      return null;
    const x1=Math.max(world.x,world.x+(viewport.left-drawing.left)/scale);
    const x2=Math.min(world.x+world.w,world.x+(viewport.left+viewport.width-drawing.left)/scale);
    const y1=Math.max(world.y,world.y+(viewport.top-drawing.top)/scale);
    const y2=Math.min(world.y+world.h,world.y+(viewport.top+viewport.height-drawing.top)/scale);
    const visible={x:x1,y:y1,w:Math.max(0,x2-x1),h:Math.max(0,y2-y1)};
    return {visible,detail:visible.w<world.w*.975||visible.h<world.h*.975};
  }
  function scrollDelta(world,drawing,viewport,scale,point){
    if(!region(world,drawing,viewport,scale)||![point?.x,point?.y].every(finite))return null;
    const x=Math.max(world.x,Math.min(world.x+world.w,point.x));
    const y=Math.max(world.y,Math.min(world.y+world.h,point.y));
    return {x:drawing.left+(x-world.x)*scale-(viewport.left+viewport.width/2),
      y:drawing.top+(y-world.y)*scale-(viewport.top+viewport.height/2)};
  }
  function attach({viewport,drawing,host,svg,getWorld,getParts,getZoom,getMode}){
    if(!viewport||!drawing||!host||!svg)throw Error('Physical map requires original editor and its viewport');
    const frame=svg.querySelector('[data-map-visible]');
    if(!frame)throw Error('Physical map has no view rectangle');
    let queued=false, dragging=false, dismissed=false, last=null;
    const shape=(tag,attrs)=>{
      const el=document.createElementNS(NS,tag);
      for(const [key,value] of Object.entries(attrs))el.setAttribute(key,String(value));
      return el;
    };
    const partsLayer=svg.querySelector('[data-map-parts]');
    if(!partsLayer)throw Error('Physical map has no footprint layer');
    function update(){
      queued=false;
      if(getMode()!=='physical'){host.hidden=true;return;}
      const world=getWorld(),z=getZoom(),vr=viewport.getBoundingClientRect(),dr=drawing.getBoundingClientRect();
      const result=region(world,dr,vr,z);
      const useful=!!result?.detail&&vr.width>=290&&vr.height>=200;
      host.hidden=!useful||dismissed;
      if(!useful)return;
      const compact=vr.width<650;
      const mapWidth=compact?126:166,mapHeight=compact?106:138;
      host.style.width=mapWidth+'px';host.style.height=mapHeight+'px';
      const left=Math.max(vr.left+4,vr.right-mapWidth-10);
      let top=Math.max(vr.top+64,vr.bottom-mapHeight-10);
      // The phone's Focus status often docks at the bottom of the physical
      // canvas. Never place this supplementary map on top of its live errors
      // or instructions when there is unobstructed space above it.
      const status=viewport.querySelector('#status');
      if(status&&getComputedStyle(status).display!=='none'){
        const r=status.getBoundingClientRect();
        if(r.left<left+mapWidth&&r.right>left&&
           r.top<top+mapHeight&&r.bottom>top&&r.top-mapHeight-10>=vr.top+64)
          top=r.top-mapHeight-10;
      }
      host.style.left=left+'px';
      host.style.top=top+'px';
      last={world,zoom:z};
      svg.setAttribute('viewBox',[world.x,world.y,world.w,world.h].join(' '));
      const partFrames=getParts();
      const fragment=document.createDocumentFragment();
      const stroke=Math.max(world.w,world.h)/320;
      for(const part of partFrames){
        if(![part.x,part.y,part.w,part.h].every(finite)||part.w<=0||part.h<=0)continue;
        const rect=shape('rect',{x:part.x,y:part.y,width:part.w,height:part.h,
          rx:Math.min(part.w,part.h)*.03,fill:part.selected?'#eeb967':'#9bb8b8',
          stroke:part.selected?'#fff3c8':'#234a51','stroke-width':stroke,
          'data-map-part':part.id});
        const title=shape('title',{});title.textContent=part.label||part.id;
        rect.appendChild(title);fragment.appendChild(rect);
      }
      partsLayer.replaceChildren(fragment);
      const v=result.visible;
      for(const [k,val] of Object.entries({x:v.x,y:v.y,width:v.w,height:v.h}))
        frame.setAttribute(k,String(val));
      frame.setAttribute('stroke-width',Math.max(world.w,world.h)/110);
      host.querySelector('[data-map-count]').textContent=partFrames.length+' parts';
    }
    function schedule(){if(!queued){queued=true;requestAnimationFrame(update);}}
    function jump(event){
      if(!last||host.hidden)return;
      const matrix=svg.getScreenCTM();
      if(!matrix)return;
      const p=svg.createSVGPoint();p.x=event.clientX;p.y=event.clientY;
      const where=p.matrixTransform(matrix.inverse());
      const delta=scrollDelta(last.world,drawing.getBoundingClientRect(),
        viewport.getBoundingClientRect(),getZoom(),where);
      if(!delta)return;
      viewport.scrollLeft+=delta.x;viewport.scrollTop+=delta.y;
      schedule();
    }
    svg.addEventListener('pointerdown',event=>{
      if(event.button!==0)return;
      dragging=true;svg.setPointerCapture(event.pointerId);
      jump(event);event.preventDefault();
    });
    svg.addEventListener('pointermove',event=>{if(dragging)jump(event);});
    const stop=()=>{dragging=false;};
    svg.addEventListener('pointerup',stop);
    svg.addEventListener('pointercancel',stop);
    svg.addEventListener('lostpointercapture',stop);
    svg.addEventListener('keydown',event=>{
      const dirs={ArrowLeft:[-.35,0],ArrowRight:[.35,0],ArrowUp:[0,-.35],ArrowDown:[0,.35]};
      if(!dirs[event.key]||!last)return;
      event.preventDefault();const [x,y]=dirs[event.key];
      viewport.scrollLeft+=x*viewport.clientWidth;
      viewport.scrollTop+=y*viewport.clientHeight;
      schedule();
    });
    const hide=host.querySelector('[data-map-hide]');
    hide.onclick=()=>{dismissed=true;host.hidden=true;};
    viewport.addEventListener('scroll',schedule,{passive:true});
    window.addEventListener('resize',schedule,{passive:true});
    if(typeof ResizeObserver!=='undefined')new ResizeObserver(schedule).observe(viewport);
    return {update,schedule,reset(){dismissed=false;schedule();},getState:()=>({last,hidden:host.hidden})};
  }
  const api={region,scrollDelta,attach};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.CircuitPhysicalMap=api;
})(typeof window!=='undefined'?window:globalThis);
