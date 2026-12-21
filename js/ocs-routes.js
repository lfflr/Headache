/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
/**
 * Shared browser OCS route contract. Only paths registered in appinfo/routes.php
 * may use the OCS transport. Garmin, CalDAV, exports and unknown routes remain
 * exclusively on their existing Legacy transports.
 *
 * The browser canaries still determine WHEN a route is switched; this contract
 * only determines WHICH routes are eligible. Never infer permission to write.
 */
((root) => {
 'use strict';
 const read=/^(?:load|preferences|bootstrap\/\d{4}-\d{2}-\d{2}|day\/\d{4}-\d{2}-\d{2}|month\/\d{4}-\d{2}|attacks\/page\/\d+|attacks\/\d{4}-\d{2}\/\d+|emotions(?:\?[^#]*)?|emotions\/stats(?:\?[^#]*)?)$/;
 const write=/^(?:save|save-entry|preferences|emotions|emotions\/delete|emotions\/restore)$/;
 const allowsRead=path=>typeof path==='string'&&read.test(path);
 const allowsWrite=path=>typeof path==='string'&&write.test(path);
 const allows=(path,method)=>method==='GET'?allowsRead(path):method==='POST'?allowsWrite(path):false;
 const api=Object.freeze({allowsRead,allowsWrite,allows});
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 else root.KSTOcsRoutes=api;
})(typeof window!=='undefined'?window:globalThis);
