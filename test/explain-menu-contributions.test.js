'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const manifest = require('../package.json');

test('SQL editor Explain entry opens the two server-plan modes in order', () => {
  const menus = manifest.contributes.menus;
  const id = 'rocketbrain.sql.explainMenu';
  assert.deepEqual(menus[id].map(item => item.command), [
    'rocketbrain.sql.explainVisual', 'rocketbrain.sql.measurePlan'
  ]);
  for (const location of ['editor/title', 'editor/title/context', 'rocketbrain.sql.queryMenu']) {
    assert.equal(menus[location].filter(item => item.submenu === id).length, 1, location);
  }
  for (const command of menus[id].map(item => item.command)) {
    assert.ok(manifest.contributes.commands.some(item => item.command === command), command);
  }
  assert.equal(menus['editor/title'].some(item =>
    item.command === 'rocketbrain.sql.explainVisual' || item.command === 'rocketbrain.sql.measurePlan'), false);
});
