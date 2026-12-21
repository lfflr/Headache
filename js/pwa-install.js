/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
(() => {
 'use strict';
 const init=()=>{
  const panel=document.getElementById('kst-pwa-install');
  if(!panel)return;
  const button=document.getElementById('kst-pwa-install-button');
  const installed=panel.querySelector('[data-pwa-installed]');
  const manual=panel.querySelector('[data-pwa-manual]');
  const standalone=window.matchMedia('(display-mode: standalone)');
  const minimal=window.matchMedia('(display-mode: minimal-ui)');
  let prompt=null;
  const refresh=()=>{
   const active=standalone.matches||minimal.matches||navigator.standalone===true;
   installed.hidden=!active;
   manual.hidden=active||!!prompt;
   button.hidden=active||!prompt;
  };
  window.addEventListener('beforeinstallprompt',event=>{
   event.preventDefault();
   prompt=event;
   refresh();
  });
  window.addEventListener('appinstalled',()=>{
   prompt=null;
   refresh();
  });
  for(const query of [standalone,minimal])query.addEventListener?.('change',refresh);
  button.addEventListener('click',async()=>{
   const event=prompt;
   if(!event)return;
   prompt=null;
   button.disabled=true;
   try{await event.prompt();await event.userChoice;}
   catch(_){/* Browser menu remains available. */}
   finally{button.disabled=false;refresh();}
  });
  refresh();
 };
 // Register immediately when loaded before DOMContentLoaded.
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
 else init();
})();
