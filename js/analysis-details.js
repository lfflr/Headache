/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
(() => {
 'use strict';
 // Factories and their DOM are scoped to one analysis/filter generation.
 function create({onMount=()=>{}}={}){
  const factories=new Map(),bound=new WeakSet();let root=null;
  const defer=(id,build)=>{factories.set(id,build);return '<div data-kst-lazy="'+id+'"></div>'};
  function mount(node){
   const build=factories.get(node.dataset.kstLazy);if(!build||node.dataset.kstLoaded)return false;
   // Mark first to prevent duplicate work during nested toggle events.
   node.dataset.kstLoaded='1';
   try{node.innerHTML=build();onMount(node)}catch(error){node.textContent='Detaildaten konnten nicht angezeigt werden. Bitte den Zeitraum erneut auswählen.';console.error(error)}
   return true;
  }
  function bind(element){
   root=element;
   let mounted=false;
   for(const node of root.querySelectorAll('[data-kst-lazy]')){
    const details=node.closest('details');if(!details)continue;
    for(let ancestor=details;ancestor;ancestor=ancestor.parentElement?.closest('details')){
     if(!bound.has(ancestor)){bound.add(ancestor);ancestor.addEventListener('toggle',()=>{if(ancestor.open)bind(root)})}
    }
    if(details.open&&!details.parentElement?.closest('details:not([open])'))mounted=mount(node)||mounted;
   }
   if(mounted)bind(root);
  }
  function materializeAll(){
   if(!root)return;
   let pending;
   do{pending=Array.from(root.querySelectorAll('[data-kst-lazy]')).filter(n=>!n.dataset.kstLoaded);for(const node of pending)mount(node)}while(pending.length&&Array.from(root.querySelectorAll('[data-kst-lazy]')).some(n=>!n.dataset.kstLoaded));
  }
  return Object.freeze({defer,bind,materializeAll});
 }
 window.KSTAnalysisDetails=Object.freeze({create});
})();
