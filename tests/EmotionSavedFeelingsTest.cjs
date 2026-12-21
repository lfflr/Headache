/**
 * SPDX-FileCopyrightText: 2026 Stephan Löffler
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

class Element {
 constructor(tagName) {
  this.tagName = tagName;
  this.children = [];
  this.attributes = new Map();
  this.style = {setProperty() {}};
 }
 append(...children) { this.children.push(...children); }
 appendChild(child) { this.append(child); }
 setAttribute(name, value) { this.attributes.set(name, value); }
}

const source = fs.readFileSync(__dirname + '/../js/emotion.js', 'utf8');
const context = {window: {addEventListener() {}}, document: {createElement: tag => new Element(tag)}};
const instrumented = source.replace(/\}\)\(\);\s*$/, 'window.renderSavedFeelings = renderSavedFeelings;})();');
vm.runInNewContext(instrumented, context);
const render = context.window.renderSavedFeelings;

const input = Object.freeze([
 {name: 'Zorn', pct: 42},
 {name: 'Ohne Intensität'},
 {name: 'Ruhe', pct: 0},
 {name: 'Ärger', pct: 42},
 {name: 'Freude', pct: 100},
 {name: 'Leere', pct: null},
 {name: 'Textwert', pct: '0'},
 {name: 'Zu hoch', pct: 101},
 {name: 'Zu niedrig', pct: -1},
 {name: 'Ungültige Zahl', pct: NaN},
 {name: 'Minimal', pct: 1},
 {name: '<b>Lange Beschreibung ohne HTML</b>', pct: 10},
 null,
 {name: '  ', pct: 12},
].map(item => item && Object.freeze(item)));

const list = render(input);
assert.equal(list.tagName, 'ul');
assert.equal(list.attributes.get('role'), 'list');
assert.ok(list.children.every(row => row.tagName === 'li'));
const rows = new Map(list.children.map(row => {
 const [name, track, value] = row.children;
 assert.equal(track.attributes.get('aria-hidden'), 'true');
 return [name.textContent, [track.children[0]?.style.inlineSize, value.textContent]];
}));
assert.deepEqual([...rows.keys()], [
 'Freude', 'Ärger', 'Zorn', '<b>Lange Beschreibung ohne HTML</b>', 'Minimal', 'Ruhe', 'Leere',
 'Ohne Intensität', 'Textwert', 'Ungültige Zahl', 'Zu hoch', 'Zu niedrig',
]);
assert.deepEqual(rows.get('Freude'), ['100%', '100 %']);
assert.deepEqual(rows.get('Ärger'), ['42%', '42 %']);
assert.deepEqual(rows.get('Minimal'), ['1%', '1 %']);
assert.deepEqual(rows.get('Ruhe'), ['0%', '0 %']);
for (const name of ['Leere', 'Ohne Intensität', 'Textwert', 'Ungültige Zahl', 'Zu hoch', 'Zu niedrig']) {
 assert.deepEqual(rows.get(name), [undefined, 'Keine Angabe']);
}
assert.equal(render([]).textContent, '–');
assert.equal(render(undefined).textContent, '–');
assert.equal(render({name: 'invalid'}).textContent, '–');
assert.equal(render([{name: 'Ruhe', pct: 0}]).children.length, 1);
assert.equal(render(Array.from({length: 40}, (_, i) => ({name: 'Gefühl ' + i, pct: i}))).children.length, 40);
console.log('EmotionSavedFeelingsTest: sorting, percentages, invalid values and unchanged input passed');
