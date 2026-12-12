'use strict';
/* Pin identifiers, electrical signal aliases and roles; same rules as agent CLI. */
(function(root) {
  const words=value=>String(value??'').toUpperCase().match(/[A-Z0-9]+/g)||[];
  function matches(pin,query){
    const terms=words(query),names=[...words(pin.id),...words(pin.signal),...words(pin.role)];
    return terms.every(term=>names.some(name=>name.startsWith(term)&&
      (name.length===term.length||!/[0-9]/.test(name[term.length]))));
  }
  const filter=(pins,query)=>pins.filter(pin=>matches(pin,query));
  const api={filter,matches};
  root.CircuitPinSearch=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
