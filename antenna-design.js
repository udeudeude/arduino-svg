'use strict';
/* Circuit Atlas antenna geometry, independent of the circuit wiring editor.
 * Source: speed of light (SI exact); construction topology per quarter-wave
 * monopole over four isolated radials. Dimensions are NOT measured kit parts. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  root.CircuitAntenna=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  const C=299792458;
  function number(v,min,max,name){
    const n=Number(v);
    if(!Number.isFinite(n)||n<min||n>max)throw Error(name+' must be between '+min+' and '+max);
    return n;
  }
  function design(input){
    const options=input||{};
    const frequencyMHz=number(options.frequencyMHz??915,300,3000,'Frequency in MHz');
    const radials=number(options.radials??4,3,8,'Radial count');
    if(!Number.isInteger(radials))throw Error('Radial count must be an integer');
    const droopDeg=number(options.droopDeg??45,0,75,'Droop angle');
    const allowanceMm=number(options.allowanceMm??5,0,20,'Initial excess length');
    const quarterWaveMm=C/(frequencyMHz*1e6)*1000/4;
    const initialCutMm=quarterWaveMm+allowanceMm;
    return Object.freeze({
      frequencyMHz,radials,droopDeg,allowanceMm,quarterWaveMm,initialCutMm,
      horizontalRadiusMm:quarterWaveMm*Math.cos(droopDeg*Math.PI/180),
      radialDropMm:quarterWaveMm*Math.sin(droopDeg*Math.PI/180),
      sourceStatus:'Calculated free-space starting geometry. Antenna wire, connector, solder joints and final tuning are not independently verified.',
      sources:[
        'https://hackerboxes.com/products/hackerbox-0066-radio-star',
        'https://www.instructables.com/HackerBox-0066-Radio-Star/',
        'https://wiki.sral.fi/wiki/Quarter_Wave_Ground_Plane_Antenna_Guide.en'
      ]
    });
  }
  const f=n=>Number(n.toFixed(2));
  const txt=(x,y,string,size=15,anchor='start',fill='#163946')=>
    '<text x="'+f(x)+'" y="'+f(y)+'" font-family="system-ui,Arial,sans-serif" font-size="'+size+'" text-anchor="'+anchor+'" fill="'+fill+'">'+string+'</text>';
  const path=(d,color='#b47731',width=5,dash='')=>
    '<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+width+'" stroke-linecap="round" stroke-linejoin="round"'+(dash?' stroke-dasharray="'+dash+'"':'')+'/>';
  function svg(spec){
    const d=design(spec);
    const scale=Math.min(3,245/d.quarterWaveMm,185/Math.max(.01,d.horizontalRadiusMm),185/Math.max(.01,d.radialDropMm));
    const L=d.quarterWaveMm*scale, R=d.horizontalRadiusMm*scale, D=d.radialDropMm*scale;
    const cx=273,cy=360, planx=770,plany=288,pr=Math.min(130,d.horizontalRadiusMm*1.75);
    const p=[],add=s=>p.push(s);
    add('<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Quarter-wave ground-plane antenna construction views with dimensions" viewBox="0 0 1060 665">');
    add('<title>Quarter-wave ground-plane antenna: calculated dimensions, not a verified kit cut list</title>');
    add('<desc>Front elevation: vertical radiating element connects only to the SMA center contact. Sloping radials connect only to its outer shield. Plan view shows evenly distributed radials. Confirm connector gender and tune the completed assembly.</desc>');
    add('<metadata id="circuit-atlas-antenna" data-license="CC0-1.0">'+JSON.stringify(manifest(d)).replace(/&/g,'&amp;').replace(/</g,'&lt;')+'</metadata>');
    add('<rect width="1060" height="665" rx="20" fill="#f6f9f7"/>');
    add(txt(32,43,'QUARTER-WAVE GROUND-PLANE ANTENNA',22,'start','#163946'));
    add(txt(32,69,'HackerBox 0066  /  calculated geometry  /  '+d.frequencyMHz+' MHz',15,'start','#476570'));
    add(path('M27 89H1033','#c9d9d6',1));
    add(txt(34,125,'ELEVATION',15,'start','#244e59'));
    add(txt(616,125,'PLAN / AZIMUTH',15,'start','#244e59'));
    add(txt(34,147,'Conductor lengths shown to a common drawing scale',12,'start','#5d7780'));
    add(txt(616,147,'Radials equally spaced around feed',12,'start','#5d7780'));
    // Shield is an open-top U around the isolated center conductor.
    // Never draw radials from the center point or through the radiator.
    add(path('M'+(cx-15)+' '+(cy-10)+'V'+(cy+8)+'Q'+cx+' '+(cy+27)+' '+(cx+15)+' '+(cy+8)+'V'+(cy-10),'#365d66',5));
    add(path('M'+cx+' '+cy+'V'+f(cy-L),'#b36a23',7));
    add(path('M'+(cx-15)+' '+(cy+8)+'L'+f(cx-R)+' '+f(cy+D),'#b36a23',6));
    add(path('M'+(cx+15)+' '+(cy+8)+'L'+f(cx+R)+' '+f(cy+D),'#b36a23',6));
    add('<circle cx="'+cx+'" cy="'+cy+'" r="4.6" fill="#b36a23"/>');
    // Dimension lines are nonconductive and dashed. They must not touch elements.
    add(path('M'+(cx+42)+' '+f(cy-L)+'V'+cy,'#567e83',1.8,'5 5'));
    add(path('M'+(cx+29)+' '+f(cy-L)+'H'+(cx+52),'#567e83',1.8));
    add(path('M'+(cx+29)+' '+cy+'H'+(cx+52),'#567e83',1.8));
    add(txt(cx+58,cy-L/2-7,f(d.quarterWaveMm)+' mm',19,'start','#145c64'));
    add(txt(cx+58,cy-L/2+15,'theoretical vertical',12,'start','#56727b'));
    add(txt(cx-105,cy+D+33,f(d.quarterWaveMm)+' mm each radial',16,'start','#145c64'));
    add(txt(cx-115,cy+D+56,'droop '+d.droopDeg+'° below horizontal',13,'start','#56727b'));
    add(path('M'+(cx-108)+' '+(cy+9)+'H'+(cx-35),'#718c93',1.5,'5 4'));
    add(txt(cx-110,cy-15,'FEED',13,'start','#244e59'));
    // This physical separation is deliberate: center conductor and shield
    // are separate metal contacts. The diagram never bridges them.
    add(path('M'+(cx+14)+' '+(cy+10)+'L'+(cx+116)+' '+(cy+50),'#567e83',1.5));
    add(txt(cx+119,cy+54,'SMA center',13,'start','#244e59'));
    add(path('M'+(cx-15)+' '+(cy+11)+'L'+(cx-116)+' '+(cy+83),'#567e83',1.5));
    add(txt(cx-122,cy+105,'SMA shield',13,'start','#244e59'));
    add('<circle cx="'+planx+'" cy="'+plany+'" r="11" fill="#d4e5e2" stroke="#365d66" stroke-width="3"/>');
    for(let i=0;i<d.radials;i++){
      const angle=(i/d.radials)*2*Math.PI-Math.PI/2;
      const px=f(planx+pr*Math.cos(angle)),py=f(plany+pr*Math.sin(angle));
      add(path('M'+f(planx+12*Math.cos(angle))+' '+f(plany+12*Math.sin(angle))+'L'+px+' '+py,'#b36a23',5));
      add('<circle cx="'+px+'" cy="'+py+'" r="5" fill="#b36a23"/>');
    }
    add('<circle cx="'+planx+'" cy="'+plany+'" r="11" fill="#d4e5e2" stroke="#365d66" stroke-width="3"/>');
    add('<circle cx="'+planx+'" cy="'+plany+'" r="4" fill="#b36a23"/>');
    add(txt(planx,plany+pr+32,d.radials+' identical radial wires',15,'middle','#145c64'));
    add(txt(planx,plany+pr+52,'spacing: '+f(360/d.radials)+'°',13,'middle','#56727b'));
    add(path('M591 455H1025','#c9d9d6',1));
    add(txt(615,489,'ELECTRICAL CONTACTS',14,'start','#244e59'));
    add('<circle cx="642" cy="528" r="8" fill="#b36a23"/>');
    add(txt(660,533,'Center pin → upright radiator',14));
    add('<circle cx="642" cy="563" r="8" fill="#d4e5e2" stroke="#365d66" stroke-width="3"/>');
    add(txt(660,568,'Outer shell → ALL ground radials',14));
    add(txt(615,602,'NO continuity between center and shell',13,'start','#9b423d'));
    add(path('M27 622H1033','#c9d9d6',1));
    add(txt(32,648,'Starting cut: '+f(d.initialCutMm)+' mm including '+d.allowanceMm+' mm tuning allowance; do not treat as final tuned length.',14,'start','#244e59'));
    add('</svg>');
    return p.join('');
  }

  function mobileSvg(spec){
    const d=design(spec);
    const scale=Math.min(2,145/d.quarterWaveMm,120/Math.max(.01,d.horizontalRadiusMm),110/Math.max(.01,d.radialDropMm));
    const L=d.quarterWaveMm*scale,R=d.horizontalRadiusMm*scale,D=d.radialDropMm*scale;
    const cx=178,cy=298, p=[], add=s=>p.push(s);
    add('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 815" role="img" aria-label="Phone-sized antenna elevation and plan with calculated dimensions">');
    add('<title>Quarter-wave ground plane / '+d.frequencyMHz+' MHz / calculated dimensions</title>');
    add('<metadata id="circuit-atlas-antenna" data-license="CC0-1.0">'+JSON.stringify(manifest(d)).replace(/&/g,'&amp;').replace(/</g,'&lt;')+'</metadata>');
    add('<rect width="380" height="815" fill="#f6f9f7"/>');
    add(txt(17,33,'GROUND-PLANE ANTENNA',19,'start','#153e4b'));
    add(txt(17,56,d.frequencyMHz+' MHz  •  Calculated study',14,'start','#51727a'));
    add(path('M14 76H366','#c9d9d6',1));
    add(txt(18,102,'01  ELEVATION',14,'start','#24525c'));
    add(path('M'+(cx-12)+' '+(cy-8)+'V'+(cy+4)+'Q'+cx+' '+(cy+23)+' '+(cx+12)+' '+(cy+4)+'V'+(cy-8),'#365d66',4));
    add(path('M'+cx+' '+cy+'V'+f(cy-L),'#b36a23',6));
    add(path('M'+(cx-12)+' '+(cy+4)+'L'+f(cx-R)+' '+f(cy+D),'#b36a23',5));
    add(path('M'+(cx+12)+' '+(cy+4)+'L'+f(cx+R)+' '+f(cy+D),'#b36a23',5));
    add('<circle cx="'+cx+'" cy="'+cy+'" r="4" fill="#b36a23"/>');
    add(path('M'+(cx+18)+' '+f(cy-L)+'H'+(cx+36),'#567e83',1));
    add(path('M'+(cx+18)+' '+cy+'H'+(cx+36),'#567e83',1));
    add(path('M'+(cx+27)+' '+f(cy-L)+'V'+cy,'#567e83',1.3,'4 4'));
    add(txt(cx+43,cy-L/2-10,f(d.quarterWaveMm)+' mm',14,'start','#155d64'));
    add(txt(cx+43,cy-L/2+8,'radiator',12,'start','#56727b'));
    add(txt(18,cy+D+27,f(d.quarterWaveMm)+' mm radials',14,'start','#155d64'));
    add(txt(18,cy+D+46,'droop '+d.droopDeg+'° below horizontal',12,'start','#56727b'));
    add(path('M14 486H366','#c9d9d6',1));
    add(txt(18,513,'02  PLAN  /  '+d.radials+' RADIALS',14,'start','#24525c'));
    const planx=188,plany=628,pr=Math.min(91,d.horizontalRadiusMm*1.4);
    for(let i=0;i<d.radials;i++){
      const a=(i/d.radials)*2*Math.PI-Math.PI/2;
      add(path('M'+f(planx+12*Math.cos(a))+' '+f(plany+12*Math.sin(a))+'L'+f(planx+pr*Math.cos(a))+' '+f(plany+pr*Math.sin(a)),'#b36a23',5));
    }
    add('<circle cx="'+planx+'" cy="'+plany+'" r="9" fill="#d4e5e2" stroke="#365d66" stroke-width="2"/>');
    add(txt(planx,plany+pr+24,f(360/d.radials)+'° azimuth spacing',13,'middle','#51727a'));
    add(path('M14 762H366','#c9d9d6',1));
    add(txt(18,785,'Center → radiator. Shield → radials.',13,'start','#244e59'));
    add(txt(18,803,'Verify no center-to-shield short.',12,'start','#a0453d'));
    add('</svg>');
    return p.join('');
  }
  function manifest(spec){
    const d=design(spec);
    return {format:'circuit-atlas/antenna-geometry',version:1,project:'HackerBox 0066',
      design:d,connections:[
        {from:'SMA center contact',to:'vertical radiator'},
        {from:'SMA outer shell',to:d.radials+' sloping radial conductors'}
      ],checks:['Center and shield must NOT be shorted.','Confirm connector gender and interface before assembly.','Final resonant lengths require measurement/tuning.','No board/kit revision or connector part number is asserted.'],
      exportedAt:null};
  }
  return Object.freeze({design,svg,mobileSvg,manifest});
});
