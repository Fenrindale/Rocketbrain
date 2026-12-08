'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

test('managed console editor-title actions yield to the local row while ordinary SQL keeps them', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const title = manifest.contributes.menus['editor/title'];
  for (const id of ['rocketbrain.runQuery', 'rocketbrain.cancelQuery', 'rocketbrain.consoleMode',
    'rocketbrain.showQueryResults', 'rocketbrain.results.enableInEditorForFile',
    'rocketbrain.results.disableInEditorForFile']) {
    const action = title.find(item => item.command === id);
    assert.ok(action, id);
    assert.match(action.when, /!rocketbrain\.dbFiles\.managedConsoleActive/u, id);
    assert.match(action.when, /resourceLangId == sql/u, id);
  }
});

test('the central titlebar groups use their own flexible grid column without overlapping actions', () => {
  const css = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainWorkbench.css'), 'utf8');
  assert.match(css, /\.rb-header-run-configuration\s*\{\s*grid-column:\s*3/);
  assert.match(css, /\.rb-database-top-tools\s*\{\s*grid-column:\s*3/);
  assert.match(css, /\.rb-workbench-actions\s*\{\s*grid-column:\s*4/);
  assert.doesNotMatch(css, /:is\(\.rb-workbench-actions,\s*\.rb-database-top-tools\)\s*\{\s*grid-column/);
  assert.doesNotMatch(css, /:is\(\.rb-header-run-configuration,\s*\.rb-database-top-tools\)\s*\{\s*position:\s*absolute/);
});
