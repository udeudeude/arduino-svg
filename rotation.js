'use strict';
/* Right-angle transforms. x/y is the rotated bounding box top-left. */
(function(root) {
  function angle(p){return p.rotation??0;}
  function valid(v){return v===0||v===90||v===180||v===270;}
  function size(p,d){const {w,h}=d.size;return angle(p)%180===0?{w,h}:{w:h,h:w};}
  function localPoint(p,q,d){
    const {w,h}=d.size;
    switch(angle(p)){
      case 90:return {x:h-q.y,y:q.x};
      case 180:return {x:w-q.x,y:h-q.y};
      case 270:return {x:q.y,y:w-q.x};
      default:return {x:q.x,y:q.y};
    }
  }
  function point(p,q,d){const v=localPoint(p,q,d);return {x:p.x+v.x,y:p.y+v.y};}
  function localTransform(p,d){
    const {w,h}=d.size;
    switch(angle(p)){
      case 90:return `translate(${h} 0) rotate(90)`;
      case 180:return `translate(${w} ${h}) rotate(180)`;
      case 270:return `translate(0 ${w}) rotate(270)`;
      default:return '';
    }
  }
  function svgTransform(p,d){const t=localTransform(p,d);return `translate(${p.x} ${p.y})`+(t?' '+t:'');}
  const api={angle,valid,size,localPoint,point,localTransform,svgTransform};
  root.CircuitRotation=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
