/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const browser = {window: {}};
vm.runInNewContext(fs.readFileSync(__dirname + '/../js/helpers.js', 'utf8'), browser);
const {esc, p2, ymd, fd, fdt, num, fmt, av, needsCalendarSync} = browser.window.KSTUtils;

assert.equal(esc('<script>"&'), '&lt;script&gt;&quot;&amp;');
assert.equal(p2(4), '04');
assert.equal(ymd(new Date(2026, 10, 8, 14, 5)), '2026-11-08');
assert.equal(fd('2026-11-08'), '08.11.2026');
assert.match(fdt(new Date(2026, 10, 8, 14, 5)), /^08\.11\.2026 14:05$/);
assert.equal(num('2,5'), 2.5);
assert.equal(num('nicht numerisch'), null);
assert.equal(fmt(2.5), '2,5');
assert.equal(av([1, null, 3], x => x), 2);
assert.equal(av([], x => x), null);
assert.equal(needsCalendarSync([{section:'days'}], false), false);
assert.equal(needsCalendarSync([{section:'attacks'}], false), true);
assert.equal(needsCalendarSync([{section:'days'}, {section:'attacks'}], false), true);
assert.equal(needsCalendarSync([], true), true);
assert.equal(Object.isFrozen(browser.window.KSTUtils), true);

console.log('HelpersTest: formatting and escaping checks passed');
