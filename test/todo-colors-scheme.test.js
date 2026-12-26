'use strict';

// The colors of TODO items stand in the settings of the scheme: package.json has them, and the row Code > TODO defaults of Color Scheme | General changes them.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { colors } = require('../package.json').contributes;
const { FOREGROUND, MARK } = require('../src/db/todo-colors-vscode');

test('the colors of the editor are those of the row TODO defaults, in both modes', () => {
  assert.deepEqual([FOREGROUND, MARK].map(id => colors.find(color => color.id === id)?.defaults.dark), ['#8BB33D', '#73AD2B']);
  const module_ = { exports: {} }; new Function('module', 'exports', buildSync({ entryPoints: [path.join(__dirname, '../desktop/workbench/rocketbrainColorSchemePages.ts')], bundle: true, write: false, format: 'cjs', platform: 'node', logLevel: 'silent' }).outputFiles[0].text)(module_, module_.exports);
  for (const mode of ['java', 'database']) assert.deepEqual(module_.exports.buildColorScheme(mode).byId.get('General: Code > TODO defaults').colors, { foreground: FOREGROUND, stripe: MARK }, mode);
});
