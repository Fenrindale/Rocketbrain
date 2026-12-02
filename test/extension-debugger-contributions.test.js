'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const declared = (manifest.contributes?.debuggers || []).map(debuggerContribution => debuggerContribution.type);
const registrations = [
  'src/db/oracle-debug/probe-workbench.js',
  'src/java/debug.js',
  'src/java/kmp-js-debug-vscode.js',
  'src/java/kmp-native-debug-vscode.js',
  'src/java/kmp-ios-debug-vscode.js',
  'src/java/scala-vscode.js',
  'src/python/python-vscode.js'
];

test('each debug adapter factory is owned by a debugger contribution in this extension', () => {
  assert.equal(new Set(declared).size, declared.length, 'Debugger contributions must have unique types.');
  for (const sourcePath of registrations) {
    const source = fs.readFileSync(path.join(root, sourcePath), 'utf8');
    const factories = [...source.matchAll(/registerDebugAdapterDescriptorFactory\(\s*(DEBUG_TYPE|debugType|type)\s*,/g)];
    assert.equal(factories.length, 1, `${sourcePath} must expose exactly one adapter factory.`);
    const constant = factories[0][1];
    const assignment = new RegExp(`\\bconst\\s+${constant}\\s*=\\s*['\"]([^'\"]+)['\"]`).exec(source);
    assert.ok(assignment, `${sourcePath} must use a literal debugger type for the factory.`);
    assert.ok(declared.includes(assignment[1]),
      `${sourcePath} registers ${assignment[1]} without a contributes.debuggers declaration.`);
  }
});
