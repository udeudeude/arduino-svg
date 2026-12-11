'use strict';
/* Electrical rules use source-identified board power contacts, never the
 * color of a breadboard rail or inferred digital-output states. */
(function(root){
 const N=typeof module!=='undefined'&&module.exports?require('./networks.js'):root.CircuitNetworks;
 const cmp=(a,b)=>a<b?-1:a>b?1:0;
 const pinRole=p=>p.signal==='GND'||p.signal==='3V3'?p.signal:
   p.signal==='+5V'||p.signal==='5V'?'5V':
   p.id==='GND'||p.id==='3V3'?p.id:p.id==='5V'?'5V':null;
 const loc=s=>s.component+'.'+s.pin;
 function analyze(diagram,registry,graph=N.build(diagram,registry)){
   const netOf=(c,p)=>graph.membership[N.endpointKey(c,p)]||'isolated:'+N.endpointKey(c,p);
   const boards=diagram.components.filter(p=>p.type==='uno'||registry.components[p.type]?.powerPins);
   const byNet=new Map(),byBoard=new Map();
   for(const board of boards){
     const contacts=[];
     for(const pin of registry.components[board.type].pins){
       const rail=pinRole(pin);if(!rail)continue;
       const entry={component:board.id,pin:pin.id,rail,net:netOf(board.id,pin.id)};
       contacts.push(entry);
       if(!byNet.has(entry.net))byNet.set(entry.net,[]);
       byNet.get(entry.net).push(entry);
     }
     byBoard.set(board.id,contacts);
   }
   const issues=[],bad=new Set();
   for(const [net,entries] of [...byNet].sort((a,b)=>cmp(a[0],b[0]))){
     entries.sort((a,b)=>cmp(a.component,b.component)||cmp(a.pin,b.pin));
     const ground=entries.find(x=>x.rail==='GND');
     const five=entries.find(x=>x.rail==='5V');
     const three=entries.find(x=>x.rail==='3V3');
     const supply=five||three;
     if(ground&&supply){
       bad.add(net);
       issues.push({severity:'error',code:'POWER_SHORT',message:
         'Power short: '+supply.rail+' ('+loc(supply)+') is directly connected to GND ('+loc(ground)+').'});
     }else if(five&&three){
       bad.add(net);
       issues.push({severity:'error',code:'POWER_RAIL_CONFLICT',message:
         'Voltage rail conflict: 3V3 ('+loc(three)+') is directly connected to 5V ('+loc(five)+').'});
     }
   }
   for(const led of diagram.components.filter(p=>p.type==='led')){
     const a=netOf(led.id,'A'),k=netOf(led.id,'K');
     let warned=false;
     for(const board of boards){
       const contacts=byBoard.get(board.id);
       const ground=contacts.find(x=>x.rail==='GND');if(!ground)continue;
       for(const voltage of ['5V','3V3']){
         const supply=contacts.find(x=>x.rail===voltage);
         if(!supply||supply.net===ground.net||bad.has(supply.net)||bad.has(ground.net))continue;
         if(a===supply.net&&k===ground.net){
           issues.push({severity:'warning',code:'LED_NO_LIMITING_RESISTOR',message:
             'Bare LED '+led.id+' is directly across '+board.id+' '+voltage+
             ' and GND without a series current-limiting resistor.'});
           warned=true;break;
         }
         if(a===ground.net&&k===supply.net){
           issues.push({severity:'warning',code:'LED_REVERSED',message:
             'LED '+led.id+' is reverse-connected across '+board.id+' '+voltage+' and GND (anode at GND).'});
           warned=true;break;
         }
       }
       if(warned)break;
     }
   }

   // Search the physical netlist through hypothetical closures of
   // normally-open momentary switches. BFS returns the fewest presses;
   // resistors and other nonconductive components never become edges.
   const adjacency=new Map();
   const link=(from,to,id)=>{
     if(!adjacency.has(from))adjacency.set(from,[]);
     adjacency.get(from).push({to,id});
   };
   for(const button of diagram.components.filter(p=>p.type==='button')
       .sort((a,b)=>cmp(a.id,b.id))){
     const a=netOf(button.id,'1'),b=netOf(button.id,'2');
     if(a===b)continue;
     link(a,b,button.id);link(b,a,button.id);
   }
   for(const edges of adjacency.values())
     edges.sort((a,b)=>cmp(a.id,b.id)||cmp(a.to,b.to));
   function shortestClosures(start,end){
     const queue=[{net:start,via:[]}],seen=new Set([start]);
     for(let i=0;i<queue.length;i++){
       const current=queue[i];
       if(current.via.length>=4)continue;
       for(const edge of adjacency.get(current.net)||[]){
         if(seen.has(edge.to))continue;
         const via=[...current.via,edge.id];
         if(edge.to===end)return via;
         seen.add(edge.to);
         queue.push({net:edge.to,via});
       }
     }
     return null;
   }
   const railContacts=rail=>[...byNet].filter(([,entries])=>entries.some(x=>x.rail===rail))
     .map(([net,entries])=>({net,entry:entries.find(x=>x.rail===rail)}))
     .sort((a,b)=>cmp(a.net,b.net));
   for(const [supply,target,code] of [
     ['5V','GND','SWITCH_POWER_SHORT'],
     ['3V3','GND','SWITCH_POWER_SHORT'],
     ['5V','3V3','SWITCH_RAIL_CONFLICT']
   ]){
     for(const a of railContacts(supply))for(const b of railContacts(target)){
       if(a.net===b.net||bad.has(a.net)||bad.has(b.net))continue;
       const via=shortestClosures(a.net,b.net);
       if(!via)continue;
       issues.push({severity:'warning',code,message:
         'Switch-dependent '+(target==='GND'?'power short':'voltage rail conflict')+
         ': pressing '+via.join(' and ')+' connects '+supply+' ('+loc(a.entry)+
         ') to '+target+' ('+loc(b.entry)+').'});
     }
   }
   return issues;
 }
 const api={analyze};
 root.CircuitElectrical=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
