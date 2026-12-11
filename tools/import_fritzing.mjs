#!/usr/bin/env node
'use strict';
// Reproduce the board artwork from vendored, pinned Fritzing SVG and FZP.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
const convertFritzing=function convertFritzing(svg, fzp) {
  // Only supported, inert SVG primitives and their exact group transforms
  // are imported. Any new, unsupported upstream feature fails closed.
  if (/<(?:script|style|image|use|foreignObject|linearGradient|radialGradient|clipPath|mask)\b|(?:xlink:)?href\s*=|url\s*\(/i.test(svg))
    throw Error("Unsupported active, referenced, or external SVG artwork");
  const scale=35.56/7.2; // 7.2 Fritzing user units = 2.54 mm; 14 atlas units/mm
  const allowed=new Set("path circle rect line polygon polyline ellipse text".split(" "));
  const attributes=new Set("d fill fill-opacity opacity stroke stroke-width stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray x y width height rx ry cx cy r x1 y1 x2 y2 points font-family font-size font-style font-weight text-anchor".split(" "));
  const decode=str=>str.replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi,z=>{
    const k=z.slice(1,-1).toLowerCase(),named={amp:"&",lt:"<",gt:">",quot:'"',apos:"'"};
    return named[k]??(k[0]==="#"?String.fromCodePoint(k[1]==="x"?parseInt(k.slice(2),16):parseInt(k.slice(1),10)):z);
  });
  const attrMap=raw=>Object.fromEntries([...raw.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m=>[m[1],decode(m[2]??m[3])]));
  const art=[],circles={},stack=[];
  for(const m of svg.matchAll(/<\/?([A-Za-z][\w:.-]*)\b([^>]*)>/g)){
    const raw=m[0],tag=m[1];
    if(raw.startsWith("</")){
      if(stack.pop()?.tag!==tag)throw Error("Unbalanced SVG element "+tag);
      continue;
    }
    const a=attrMap(m[2]);
    if(tag==="g"&&Object.keys(a).some(k=>!["gorn","id","transform","enable-background"].includes(k)))
      throw Error("Unexpected SVG group style; import requires review");
    if(allowed.has(tag)){
      const attrs={};
      for(const [k,v] of Object.entries(a))if(attributes.has(k))attrs[k]=v;
      if(attrs["font-family"]==="'OCRA'")attrs["font-family"]="'OCRA',monospace";
      attrs.transform=[`scale(${scale})`,...stack.map(x=>x.attrs.transform).filter(Boolean),a.transform].filter(Boolean).join(" ");
      const shape={tag,attrs};
      if(tag==="text"){
        const rest=svg.slice(m.index+raw.length),end=rest.indexOf("</text>");
        if(end<0)throw Error("Unclosed SVG text");
        shape.text=decode(rest.slice(0,end)).trim();
      }
      art.push(shape);
      if(/^connector\d+pin$/.test(a.id||"")){
        if(tag!=="circle"||stack.some(x=>x.attrs.transform))
          throw Error("Connector must be an untransformed circle: "+a.id);
        circles[a.id]=[Number(a.cx),Number(a.cy)];
      }
    }else if(!["svg","g","desc","referenceFile","title"].includes(tag)){
      throw Error("Unsupported source SVG element "+tag);
    }
    if(!raw.endsWith("/>"))stack.push({tag,attrs:a});
  }
  if(stack.length||art.length!==644)throw Error("Malformed or changed Fritzing board illustration");
  const connectors=[...fzp.matchAll(/<connector\b([^>]+)>([\s\S]*?)<\/connector>/g)];
  const pins=connectors.map(m=>{
    const a=attrMap(m[1]),xy=circles[a.id+"pin"];
    if(!xy||!new RegExp('svgId="'+a.id+'pin"').test(m[2].split("</breadboardView>")[0]))
      throw Error("Fritzing connector identifier mismatch: "+a.id);
    const signal=a.name==="ioref"?"IOREF":a.name;
    return {id:a.id,x:+(xy[0]*scale).toFixed(4),y:+(xy[1]*scale).toFixed(4),
      role:signal==="GND"?"ground":/^(5V|3V3|VIN)$/.test(signal)?"power":
        /^D\d/.test(signal)?"digital":/^A\d/.test(signal)?"analog":"passive",signal};
  });
  if(pins.length!==44||Object.keys(circles).length!==44)throw Error("Changed pin count");
  const nets=[...fzp.matchAll(/<bus id="([^"]+)">([\s\S]*?)<\/bus>/g)]
    .map(m=>[...m[2].matchAll(/connectorId="([^"]+)"/g)].map(x=>x[1]));
  if(nets.length!==8||nets.flat().some(id=>!pins.some(p=>p.id===id)))
    throw Error("Changed internal conductor mapping");
  const url="https://github.com/fritzing/fritzing-parts/blob/27535f2fd02097be9bed229b75aa8e9be282a4a0";
  return {
    name:"Arduino Uno R3 populated board",
    subtitle:"Fritzing vector · 44 contacts · CC BY-SA 3.0",
    category:"Boards",
    size:{w:+(212.372*scale).toFixed(4),h:+(151.2*scale).toFixed(4)},
    render:"fritzing-vector",pinDisplay:"none",
    powerPins:{supply:"connector87",ground:"connector88"},
    artwork:{
      source:"Fritzing Parts official community library",
      author:"Fritzing Parts contributors",
      sourceUrl:url+"/svg/core/breadboard/arduino_Uno_Rev3_breadboard.svg",
      pinoutSourceUrl:url+"/core/arduino_Uno_Rev3%28fix%29.fzp",
      revision:"27535f2fd02097be9bed229b75aa8e9be282a4a0",
      license:"CC-BY-SA-3.0",licenseUrl:"https://creativecommons.org/licenses/by-sa/3.0/",
      reuseStatus:"permission-unresolved",
      reuseNote:"Fritzing's official FAQ says its part graphics may not be used in other software systems despite the source library's CC BY-SA 3.0 license; request clarification before redistribution.",
      accuracy:"Fritzing 0.1-inch pin grid scaled to 14 SVG units/mm; populated board illustration, not a fabrication drawing.",
      representation:"populated-board-illustration"
    },
    pins,nets,art
  };
};
const svg=fs.readFileSync(path.join(root,'sources/fritzing/arduino_Uno_Rev3_breadboard.svg'),'utf8');
const fzp=fs.readFileSync(path.join(root,'sources/fritzing/arduino_Uno_Rev3_fix.fzp'),'utf8');
const file=path.join(root,'registry/components.json');
const registry=JSON.parse(fs.readFileSync(file,'utf8'));
const imported=convertFritzing(svg,fzp);
if(process.argv.includes('--check')){
  assert.deepStrictEqual(registry.components['uno-r3-populated'],imported);
  console.log('Verified Fritzing board:',imported.art.length,'vectors,',imported.pins.length,'pins,',imported.nets.length,'buses');
}else{
  registry.components['uno-r3-populated']=imported;
  fs.writeFileSync(file,JSON.stringify(registry,null,2)+'\n');
  console.log('Regenerated populated Arduino Uno R3 board registry entry');
}
