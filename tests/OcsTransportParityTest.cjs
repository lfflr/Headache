/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';
const assert = require('node:assert/strict');
const transport = require('../js/ocs-transport.js');
const envelope = (status, statuscode, data, message='OK') => ({
  ocs: {meta: {status, statuscode, message}, data},
});

(async () => {
  // HTTP success must not override a failed OCS envelope.
  for (const code of [100, 200, '200']) {
    assert.deepEqual(transport.decode(envelope('ok', code, {saved:true}), 200),
      {ok:true, status:200, j:{saved:true}});
  }
  for (const [http, code] of [[201, 201],[201, 200],[201, 100],[200, 201]]) {
    const result=transport.decode(envelope('ok',code,{entry:{id:'synthetic'}}),http);
    assert.equal(result.ok,true,'Created response must be accepted');
    assert.equal(result.status,http,'Keep HTTP status for UI completion contract');
    assert.equal(result.j.entry.id,'synthetic');
  }
  assert.equal(transport.decode(envelope('failure',201,{error:'failed'}),201).ok,false,
    'HTTP 201 with failed OCS envelope must be rejected');
    for (const [http, ocsStatus, code, error] of [
    [200, 'failure', 403, 'denied'],
    [200, 'ok', 403, 'bad_statuscode'],
    [409, 'ok', 200, 'revision_conflict'],
    [403, 'failure', 403, 'invalid_csrf_token'],
    [412, 'failure', 412, 'invalid_request'],
  ]) {
    const response = transport.decode(envelope(ocsStatus, code, {error}), http);
    assert.equal(response.ok, false);
    assert.equal(response.status, http===200 && code>=400 && code<=599 ? code : http);
    assert.equal(response.j.error, error);
  }
  // The OCS envelope may signal a conflict despite a 200 HTTP transport status.
  for (const code of [400, 401, 403, 409, 412, 422, 429, 500, 503]) {
    const body=transport.decode(envelope('failure', code, {error:'backend_failure'}), 200);
    assert.equal(body.ok,false);
    assert.equal(body.status,code);
    assert.equal(body.j.error,'backend_failure');
  }
  // OCS-specific codes must not be exposed as fabricated HTTP response codes.
  assert.equal(transport.decode(envelope('failure', 997, {}, 'OCS failure'),200).status,200);
  // An actual HTTP error outranks potentially conflicting envelope information.
  assert.equal(transport.decode(envelope('failure',403,{error:'forbidden'}),409).status,409);
  const fallback = transport.decode(envelope('failure', 400, {}, 'validation failed'), 400);
  assert.equal(fallback.j.error, 'validation failed');
  for (const malformed of [null, {}, {ocs:{}}, {ocs:{meta:{}}},
    {ocs:{meta:{status:'ok',statuscode:200}}}, 'not-json']) {
    assert.equal(transport.decode(malformed, 200).j.error, 'invalid_ocs_response');
  }
  // Nextcloud rate limiting may originate outside OCS and return HTML or no JSON.
  // Keep HTTP 429 visible and never classify it as an unknown OCS envelope.
  for (const body of [null, {}, '<html>Rate limit</html>']) {
    assert.deepEqual(transport.decode(body, 429),
      {ok:false,status:429,j:{error:'rate_limited'}});
  }
  let rateLimitCalls = 0;
  const rateLimited = await transport.request('emotions/restore', {synthetic:true}, false, {
    token:'synthetic-token',
    fetch:async()=>{
      rateLimitCalls++;
      return {status:429,json:async()=>{throw new SyntaxError('HTML response')}};
    },
  });
  assert.deepEqual(rateLimited, {ok:false,status:429,j:{error:'rate_limited'}});
  assert.equal(rateLimitCalls, 1, 'Rate-limited POST must not be retried');
  // A malformed success response must remain distinguishable from rate limiting.
  assert.equal(transport.decode(null, 200).j.error, 'invalid_ocs_response');

  let count = 0;
  const seen = [];
  const fetch = async (url, init) => {
    count++;
    seen.push({url, init});
    return {status:409, json:async()=>envelope('failure',409,{error:'revision_conflict'})};
  };
  const result = await transport.request('save-entry', {date:'2026-11-20'}, true,
    {fetch, token:'synthetic-token', generateUrl:p=>'/nextcloud'+p});
  assert.deepEqual(result, {ok:false,status:409,j:{error:'revision_conflict'}});
  assert.equal(count, 1, 'Conflict must never automatically retry or fall back');
  assert.equal(seen[0].url, '/nextcloud/ocs/v2.php/apps/headache/api/v1/save-entry');
  assert.equal(seen[0].init.method, 'POST');
  assert.equal(seen[0].init.headers.requesttoken, 'synthetic-token');
  assert.equal(seen[0].init.headers['OCS-APIRequest'], 'true');
  assert.equal(seen[0].init.credentials, 'same-origin');
  assert.equal(seen[0].init.keepalive, true);
  assert.equal(JSON.parse(seen[0].init.body).date, '2026-11-20');

  for (const brokenFetch of [
    async()=>{throw new Error('offline')},
    async()=>({status:200,json:async()=>{throw new Error('invalid JSON')}}),
  ]) {
    let calls = 0;
    const bad = await transport.request('save', {synthetic:true}, false, {
      fetch:async(...args)=>{calls++;return brokenFetch(...args)}, token:'synthetic-token',
    });
    assert.equal(bad.ok, false);
    assert.equal(calls, 1, 'Unclear write outcome must not trigger retry');
  }
  assert.deepEqual(await transport.request('load', undefined, false, {
    fetch:async(_url, opts)=>{
      assert.equal(opts.method, 'GET');
      assert.equal(opts.keepalive, false);
      return {status:200,json:async()=>envelope('ok',200,{items:[]})};
    },
  }), {ok:true,status:200,j:{items:[]}});
  assert.equal(count, 1, 'No implicit legacy POST fallback');
  console.log('OcsTransportParityTest: OCS envelope/status, 403/409/412, request token, subfolder URL and no write retries passed');
})().catch(error=>{console.error(error);process.exitCode=1});
