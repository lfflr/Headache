/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
/* OCS v2 envelope parser. Deliberately not wired into the existing UI yet. */
((root) => {
 'use strict';
 function unwrap(body, httpStatus){
  if(!body||typeof body!=='object'||Array.isArray(body)||!body.ocs
      ||typeof body.ocs!=='object'||Array.isArray(body.ocs)
      ||!body.ocs.meta||typeof body.ocs.meta!=='object'
      ||!Object.prototype.hasOwnProperty.call(body.ocs,'data'))
   throw new Error('Ungültige OCS-Antwort.');
  const meta=body.ocs.meta;
  if(meta.status!=='ok'||![100,200].includes(Number(meta.statuscode))||httpStatus<200||httpStatus>=300)
   throw new Error(typeof meta.message==='string'&&meta.message?meta.message:'OCS-Anfrage fehlgeschlagen.');
  return body.ocs.data;
 }
 const api=Object.freeze({unwrap});
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 else root.KSTOcsEnvelope=api;
})(typeof window!=='undefined'?window:globalThis);
