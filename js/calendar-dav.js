/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
((root)=>{
 'use strict';
 const unfold=text=>text.replace(/\r?\n[ \t]/g,'').replace(/\r\n/g,'\n');
 const stable=text=>unfold(text).replace(/^DTSTAMP:.*\n/gm,'').trim();
 const segment=s=>typeof s==='string'&&s.length>0&&s!=='.'&&s!=='..'&&!/[\/\\\x00-\x1f]/.test(s);
 async function sync(plan,active,progress){
  if(!segment(plan.user)||!segment(plan.calendar))throw Error('Ungültiger Kalenderpfad');
  const base=(root.OC.webroot||'')+'/remote.php/dav/calendars/'+encodeURIComponent(plan.user)+'/'+encodeURIComponent(plan.calendar)+'/';
  const token=root.document.querySelector('head meta[name="requesttoken"]')?.content||root.OC.requestToken;
  if(!token||!base.startsWith('/')||base.startsWith('//'))throw Error('Sitzung nicht verfügbar');
  const changes=[...Object.entries(plan.items),...Object.entries(plan.obsolete).map(([name,uid])=>[name,{uid,remove:true}])];
  let created=0,updated=0,removed=0,done=0;
  for(const [name,item] of changes){
   if(!/^headache-sync-[a-f0-9]{48}\.ics$/.test(name)||!/^headache-attack-[a-f0-9]{64}@nextcloud$/.test(item.uid))
    throw Error('Ungültige Terminkennung');
   const request=async(method,condition={},body)=>{
    if(!active())throw Error('Abgleich unterbrochen');
    const r=await root.fetch(base+name,{method,body,credentials:'same-origin',mode:'same-origin',cache:'no-store',redirect:'error',
     headers:{requesttoken:token,...condition,...(body?{'Content-Type':'text/calendar; charset=utf-8'}:{})}});
    if(!r.ok&&!(method==='GET'&&r.status===404))throw Error('CalDAV '+method+' HTTP '+r.status);
    return r;
   };
   const r=await request('GET');
   if(r.status===404){
    if(!item.remove){await request('PUT',{'If-None-Match':'*'},item.ics);created++}
   }else{
    const previous=await r.text();
    const ids=unfold(previous).match(/^UID:.*$/gm)||[];
    if(ids.length!==1||ids[0]!=='UID:'+item.uid)throw Error('Fremder Kalendereintrag am Ziel');
    if(item.remove||stable(previous)!==stable(item.ics)){
     const tag=r.headers.get('etag');
     if(!tag||!/^"[^"]+"$/.test(tag))throw Error('Kalenderversion fehlt');
     const condition={'If-Match':tag};
     if(item.remove){await request('DELETE',condition);removed++}
     else{await request('PUT',condition,item.ics);updated++}
    }
   }
   progress(++done,changes.length);
  }
  return {created,updated,removed,total:changes.length};
 }
 root.HeadacheDav=Object.freeze({sync});
})(typeof window==='undefined'?globalThis:window);
