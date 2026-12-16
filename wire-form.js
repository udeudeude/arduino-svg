'use strict';
/* Accessible, explicit wiring by registered physical contacts. No inferred jumper holes. */
(function(root){
  const draft={
    from:{component:'',pin:'',query:''},
    to:{component:'',pin:'',query:''}
  };
  function reset(){
    for(const end of [draft.from,draft.to]){
      end.component='';end.pin='';end.query='';
    }
  }
  function clearPins(){
    draft.from.pin='';draft.to.pin='';
    draft.from.query='';draft.to.query='';
  }
  function make(tag,className,text){
    const el=document.createElement(tag);
    if(className)el.className=className;
    if(text!==undefined)el.textContent=text;
    return el;
  }
  function mount(host,{diagram,registry,selected,firstPin,onPreview,onConnect}){
    const parts=diagram.components.filter(part=>!!registry.components[part.type]);
    const valid=id=>parts.some(part=>part.id===id);
    const preferred=selected?.kind==='component'&&valid(selected.id)
      ?selected.id:parts.find(part=>registry.components[part.type].category==='Boards')?.id||parts[0]?.id||'';
    if(!valid(draft.from.component)){draft.from.component=preferred;draft.from.pin='';draft.from.query='';}
    if(!valid(draft.to.component)){
      draft.to.component=parts.find(part=>part.id!==draft.from.component)?.id||'';
      draft.to.pin='';draft.to.query='';
    }
    if(firstPin&&valid(firstPin.component)&&
       registry.components[parts.find(part=>part.id===firstPin.component).type].pins
         .some(pin=>pin.id===firstPin.pin)){
      draft.from.component=firstPin.component;
      draft.from.pin=firstPin.pin;
      draft.from.query='';
    }
    const section=make('section','wire-form');
    section.id='wire-form';
    section.setAttribute('aria-label','Connect two exact component contacts');
    const heading=make('h3',null,'Wire two physical contacts');
    const intro=make('p','wire-form-note',
      'Choose the actual registered socket or lead at each end. This creates an editable electrical connection, not a physical jumper placement.');
    const action=make('div','wire-form-actions');
    const connect=make('button','btn primary','Connect contacts');
    connect.id='wire-form-submit';connect.type='button';
    connect.disabled=true;
    const feedback=make('p','wire-form-feedback','Choose both contacts.');
    feedback.id='wire-form-feedback';feedback.setAttribute('role','status');
    feedback.setAttribute('aria-live','polite');
    action.append(connect,feedback);
    const grid=make('div','wire-form-grid');
    // On 375px phones, the explanation pushed both actual selectors below
    // the first viewport. Prioritize the working inputs; retain the disclaimer
    // directly after both end points rather than above them.
    section.append(heading,action,grid,intro);
    host.append(section);
    const controls={};
    const selectedPin=end=>{
      const part=parts.find(item=>item.id===draft[end].component);
      const def=part&&registry.components[part.type];
      return def?.pins.some(pin=>pin.id===draft[end].pin)
        ?{component:part.id,pin:draft[end].pin}:null;
    };
    const publish=()=>{
      const from=selectedPin('from'),to=selectedPin('to');
      onPreview(from,to);
      const duplicate=from&&to&&from.component===to.component&&from.pin===to.pin;
      connect.disabled=!from||!to||duplicate;
      feedback.textContent=duplicate?'Choose two different contacts.'
        :from&&to?'Ready: '+nameOf(from)+' → '+nameOf(to)
          :'Choose both contacts. No wire is added until you press Connect.';
      feedback.dataset.error=duplicate?'true':'false';
    };
    const nameOf=end=>{
      const part=parts.find(p=>p.id===end.component);
      const def=registry.components[part.type];
      const pin=def.pins.find(p=>p.id===end.pin);
      return (part.label||def.name)+' / '+end.pin+(pin.signal?' ('+pin.signal+')':'');
    };
    function makeEnd(side,number){
      const row=make('div','wire-form-end');
      const label=make('h4',null,number+'. '+(side==='from'?'From':'To'));
      const partLabel=make('label','field-label','Component');
      partLabel.htmlFor='wire-'+side+'-component';
      const partSelect=make('select','field');
      partSelect.id='wire-'+side+'-component';
      for(const [index,part] of parts.entries()){
        const def=registry.components[part.type];
        const option=make('option',null,(index+1)+'. '+(part.label||def.name));
        option.value=part.id;
        partSelect.append(option);
      }
      partSelect.value=draft[side].component;
      const filterLabel=make('label','field-label','Find contact');
      filterLabel.htmlFor='wire-'+side+'-search';
      const search=make('input','field');
      search.id='wire-'+side+'-search';
      search.type='search';search.autocomplete='off';
      search.placeholder='D3, GND, A0, pad number…';
      search.value=draft[side].query;
      const pinLabel=make('label','field-label','Exact socket / lead');
      pinLabel.htmlFor='wire-'+side+'-pin';
      const pinSelect=make('select','field');
      pinSelect.id='wire-'+side+'-pin';
      const count=make('small','wire-form-count');
      row.append(label,partLabel,partSelect,filterLabel,search,pinLabel,pinSelect,count);
      grid.append(row);
      function updatePins(){
        const part=parts.find(p=>p.id===draft[side].component);
        const pins=part?registry.components[part.type].pins:[];
        const matches=root.CircuitPinSearch.filter(pins,draft[side].query);
        pinSelect.replaceChildren();
        const blank=make('option',null,'Choose exact contact…');
        blank.value='';
        pinSelect.append(blank);
        for(const pin of matches){
          const desc=pin.signal||pin.role||'contact';
          const option=make('option',null,pin.id+' · '+desc);
          option.value=pin.id;
          pinSelect.append(option);
        }
        if(!matches.some(pin=>pin.id===draft[side].pin))draft[side].pin='';
        pinSelect.value=draft[side].pin;
        pinSelect.disabled=!matches.length;
        count.textContent=matches.length+' / '+pins.length+' registered contacts';
        publish();
      }
      partSelect.onchange=()=>{
        draft[side].component=partSelect.value;
        draft[side].pin='';draft[side].query='';search.value='';
        updatePins();
      };
      search.oninput=()=>{
        draft[side].query=search.value;updatePins();
      };
      pinSelect.onchange=()=>{draft[side].pin=pinSelect.value;publish();};
      controls[side]={partSelect,search,pinSelect,updatePins};
    }
    makeEnd('from',1);
    makeEnd('to',2);
    connect.onclick=()=>{
      const from=selectedPin('from'),to=selectedPin('to');
      if(!from||!to)return;
      const result=onConnect(from,to);
      if(result?.error){
        feedback.dataset.error='true';
        feedback.textContent=result.error;
        return;
      }
      // onConnect commits and redraws the form. Keep part choices but require
      // deliberate new contact selections so a second tap cannot add duplicates.
    };
    controls.from.updatePins();
    controls.to.updatePins();
  }
  root.CircuitWireForm={mount,reset,clearPins};
  if(typeof module!=='undefined'&&module.exports)module.exports=root.CircuitWireForm;
})(typeof window!=='undefined'?window:globalThis);
