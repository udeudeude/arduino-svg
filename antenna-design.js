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
    add(txt(34,147,'Front view: lengths drawn to scale',12,'start','#5d7780'));
    add(txt(616,147,'Radials equally spaced around feed',12,'start','#5d7780'));
    // Shield is an open-top U around the isolated center conductor.
    // Never draw radials from the center point or through the radiator.
    add(path('M'+(cx-15)+' '+(cy-10)+'V'+(cy+8)+'Q'+cx+' '+(cy+27)+' '+(cx+15)+' '+(cy+8)+'V'+(cy-10),'#365d66',5));
    add(path('M'+cx+' '+cy+'V'+f(cy-L),'#b36a23',7));
    add(path('M'+(cx-15)+' '+cy+'L'+f(cx-15-R)+' '+f(cy+D),'#b36a23',6));
    add(path('M'+(cx+15)+' '+cy+'L'+f(cx+15+R)+' '+f(cy+D),'#b36a23',6));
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
    // Contact roles are documented in the adjacent legend. Diagonal leaders
    // would overlap the conductors and visually obscure their isolation.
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
    add(path('M'+(cx-12)+' '+cy+'L'+f(cx-12-R)+' '+f(cy+D),'#b36a23',5));
    add(path('M'+(cx+12)+' '+cy+'L'+f(cx+12+R)+' '+f(cy+D),'#b36a23',5));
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

  /* Letter/A4 print reference whose SVG user units ARE millimeters. Unlike the
   * responsive concept drawings, this is a measurable 1:1 wire ruler. It
   * must only be used after physically checking the 100 mm calibration bar.
   * CC0 original geometry; not a supplied kit pattern or tuned cut list. */
  function cutTemplateSvg(spec){
    const d=design(spec);
    const mm=n=>Number(n.toFixed(5));
    const a4=d.initialCutMm>250;
    const paper=a4?'A4':'US Letter';
    const pageW=a4?210:215.9,pageH=a4?297:279.4;
    const yBase=a4?279:260, yCal=a4?288:269, x=48;
    const yStart=mm(yBase-d.initialCutMm),yNominal=mm(yBase-d.quarterWaveMm);
    const p=[],add=s=>p.push(s);
    const e=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');
    const meta={
      format:'circuit-atlas/antenna-print-ruler',version:1,license:'CC0-1.0',
      page:{paper,widthMm:pageW,heightMm:pageH,viewBox:'0 0 '+pageW+' '+pageH},
      ruler:{bottomYmm:yBase,cutStartYmm:yStart,nominalYmm:yNominal,
        calibration:{x1mm:85,x2mm:185,yMm:yCal,lengthMm:100}},
      antenna:manifest(d),
      caveat:'Select the embedded Letter or A4 paper size, print at exactly 100%, and confirm 100 mm with a physical ruler; this is an initial material-length reference, not a tuned antenna or pad-position template.'
    };
    add('<svg xmlns="http://www.w3.org/2000/svg" width="'+pageW+'mm" height="'+pageH+'mm" viewBox="0 0 '+pageW+' '+pageH+'" role="img" aria-label="True-size antenna wire cutting ruler in millimeters">');
    add('<title>HackerBox 0066 antenna: full-size wire ruler, not tuned lengths</title>');
    add('<desc>Print at 100 percent on the declared Letter or A4 paper size; verify the 100 millimeter calibration bar before using any marks. The initial wire-cut reference is based on free-space wavelength plus allowance. No connector or solder geometry is assumed.</desc>');
    add('<metadata id="circuit-atlas-antenna-print-ruler" data-license="CC0-1.0">'+e(JSON.stringify(meta))+'</metadata>');
    add('<rect width="'+pageW+'" height="'+pageH+'" fill="white"/>');
    // Every coordinate below is in millimeters because physical width and
    // viewBox dimensions match. Major marks are 10mm, minor marks 1mm.
    add('<line id="wire-length-guide" x1="'+x+'" y1="'+yStart+'" x2="'+x+'" y2="'+yBase+'" stroke="#111" stroke-width=".65"/>');
    for(let i=0;i<=Math.floor(d.initialCutMm+1e-9);i++){
      const yy=mm(yBase-i),major=i%10===0,mid=i%5===0;
      add('<line x1="'+(major?34:mid?39:44)+'" y1="'+yy+'" x2="'+x+'" y2="'+yy+'" stroke="#111" stroke-width="'+(major?'.4':'.22')+'"/>');
      if(major)add('<text x="30" y="'+mm(yy+1.05)+'" text-anchor="end" font-family="sans-serif" font-size="3.2" fill="#111">'+i+'</text>');
    }
    // Distinct line styles survive monochrome printing, even when excess=0.
    add('<line id="cut-start" x1="43" y1="'+yStart+'" x2="76" y2="'+yStart+'" stroke="#111" stroke-width="1.0"/>');
    add('<line id="cut-nominal" x1="43" y1="'+yNominal+'" x2="76" y2="'+yNominal+'" stroke="#555" stroke-width=".65" stroke-dasharray="1.4 1.2"/>');
    add('<circle cx="'+x+'" cy="'+yBase+'" r="1.25" fill="#111"/>');
    add('<text id="feed-zero-label" x="54" y="'+mm(yBase+3)+'" font-family="sans-serif" font-size="3.2" fill="#111">0: electrical feed reference</text>');
    add('<text x="87" y="22" font-family="sans-serif" font-size="5.5" font-weight="bold" fill="#111">1:1 WIRE-LENGTH RULER</text>');
    add('<text x="87" y="29" font-family="sans-serif" font-size="3.8" fill="#222">HackerBox 0066 / '+d.frequencyMHz+' MHz</text>');
    add('<text x="87" y="42" font-family="sans-serif" font-size="4" font-weight="bold" fill="#111">Initial: '+f(d.initialCutMm)+' mm</text>');
    add('<text x="87" y="48" font-family="sans-serif" font-size="3.5" fill="#333">Solid line. Cut '+(d.radials+1)+' conductors only</text>');
    add('<text x="87" y="53" font-family="sans-serif" font-size="3.5" fill="#333">after confirming the kit materials.</text>');
    add('<text x="87" y="66" font-family="sans-serif" font-size="4" font-weight="bold" fill="#111">Theoretical: '+f(d.quarterWaveMm)+' mm</text>');
    add('<text x="87" y="72" font-family="sans-serif" font-size="3.5" fill="#333">Dashed mark. Not a final tuned cut.</text>');
    add('<text x="87" y="85" font-family="sans-serif" font-size="3.8" fill="#111">Allowance: '+f(d.allowanceMm)+' mm per wire</text>');
    add('<text x="87" y="91" font-family="sans-serif" font-size="3.8" fill="#111">Ground radials: '+d.radials+'  /  droop: '+d.droopDeg+'°</text>');
    add('<text x="87" y="106" font-family="sans-serif" font-size="4" font-weight="bold" fill="#111">PRINT SAFETY CHECK</text>');
    add('<text x="87" y="113" font-family="sans-serif" font-size="3.5" fill="#333">'+paper+' paper, scale 100%. Disable</text>');
    add('<text x="87" y="118" font-family="sans-serif" font-size="3.5" fill="#333">Fit to page and auto shrink.</text>');
    add('<text x="87" y="125" font-family="sans-serif" font-size="3.5" fill="#333">Measure the bar below with a ruler.</text>');
    add('<text x="87" y="130" font-family="sans-serif" font-size="3.5" font-weight="bold" fill="#111">If not 100 mm, DO NOT CUT.</text>');
    add('<text x="87" y="145" font-family="sans-serif" font-size="3.8" font-weight="bold" fill="#111">CONSTRUCTION BOUNDARY</text>');
    add('<text x="87" y="152" font-family="sans-serif" font-size="3.4" fill="#333">Measure from electrical feed point.</text>');
    add('<text x="87" y="157" font-family="sans-serif" font-size="3.4" fill="#333">Not from connector-body edge.</text>');
    add('<text x="87" y="165" font-family="sans-serif" font-size="3.4" fill="#333">Radiator: center contact only.</text>');
    add('<text x="87" y="170" font-family="sans-serif" font-size="3.4" fill="#333">Radials: shield contact only.</text>');
    add('<text x="87" y="178" font-family="sans-serif" font-size="3.4" fill="#333">Check isolation before connection.</text>');
    add('<text x="87" y="187" font-family="sans-serif" font-size="3.4" fill="#333">Tune with an appropriate instrument;</text>');
    add('<text x="87" y="192" font-family="sans-serif" font-size="3.4" fill="#333">do not transmit on cut length alone.</text>');
    add('<text x="87" y="213" font-family="sans-serif" font-size="3.4" fill="#333">Original CC0 vector. Source and</text>');
    add('<text x="87" y="218" font-family="sans-serif" font-size="3.4" fill="#333">uncertainties embedded as metadata.</text>');
    add('<text id="calibration-heading" x="87" y="'+mm(yCal-11)+'" font-family="sans-serif" font-size="3.5" fill="#111">Physical calibration reference:</text>');
    add('<line id="calibration-100mm" x1="85" y1="'+yCal+'" x2="185" y2="'+yCal+'" stroke="#111" stroke-width=".65"/>');
    for(let i=0;i<=10;i++){
      const xx=85+i*10;
      add('<line x1="'+xx+'" y1="'+mm(yCal-3)+'" x2="'+xx+'" y2="'+mm(yCal+3)+'" stroke="#111" stroke-width=".5"/>');
    }
    add('<text x="135" y="'+mm(yCal-4)+'" text-anchor="middle" font-family="sans-serif" font-size="3.5" fill="#111">100 mm exactly at print scale</text>');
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
  return Object.freeze({design,svg,mobileSvg,cutTemplateSvg,manifest});
});
