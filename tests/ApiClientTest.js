/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const source = fs.readFileSync(__dirname + '/../js/api-client.js', 'utf8');
const calls = [];
let result = { ok: true, status: 200, json: async () => ({ days: {} }) };
const context = {
  OC: { generateUrl: path => '/nextcloud' + path },
  window: { OC: { requestToken: 'fallback-token' } },
  document: { querySelector: () => ({ content: 'csrf-token' }) },
  fetch: async (url, options) => {
    calls.push({ url, options });
    if (result instanceof Error) throw result;
    return result;
  },
};
vm.createContext(context);
vm.runInContext(source + '\nthis.callApi = api;', context);

(async () => {
  let response = await context.callApi('load');
  assert.equal(response.ok, true);
  assert.equal(response.status, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(response.j)), { days: {} });
  assert.equal(calls[0].url, '/nextcloud/apps/headache/api/load');
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.headers.requesttoken, 'csrf-token');
  assert.equal(calls[0].options.credentials, 'same-origin');
  response = await context.callApi('save-entry', { section: 'days', id: '2026-11-08' }, true);
  assert.equal(response.ok, true);
  assert.equal(calls[1].options.method, 'POST');
  assert.equal(JSON.parse(calls[1].options.body).section, 'days');
  assert.equal(calls[1].options.keepalive, true);
  result = { ok: false, status: 409, json: async () => ({ error: 'revision_conflict' }) };
  response = await context.callApi('save-entry', {});
  assert.equal(response.status, 409);
  assert.equal(response.j.error, 'revision_conflict');
  result = new Error('offline');
  response = await context.callApi('load');
  assert.equal(response.ok, false);
  assert.equal(response.status, 0);
  console.log('ApiClient: GET, POST, conflict and network failure checks passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
