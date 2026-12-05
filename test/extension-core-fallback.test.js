'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const { registerCoreWorkbenches } = require('../src/core-workbenches');

test('extension keeps Java activation and mode available after database initialization fails', async () => {
  const events = [];
  const java = { setWorkspaceMode(mode) { events.push(`mode:${mode}`); }, dispose() {} };
  const output = { appendLine(value) { events.push(value); }, dispose() {} };
  const vscode = { window: {
    createOutputChannel: () => output,
    showErrorMessage: value => { events.push(value); }
  } };
  const imports = new Map([
    ['vscode', vscode],
    ['./navigation', {}],
    ['./java', { registerJavaFeatures: () => { events.push('java'); return java; } }],
    ['./java/javadoc-vscode', { registerJavadocActions: () => ({ dispose() {} }) }],
    ['./core-workbenches', { registerCoreWorkbenches }],
    ['./desktop-extension-profile', { createDesktopExtensionProfile: () =>
      ({ vscode, allows: () => false, desktop: false }) }],
    ['./project-tree', { ProjectTree: class {} }],
    ['./db/database-explorer-tree', { SchemaTree: class {} }],
    ['./database-workbench', { registerDatabaseWorkbench: async () => {
      events.push('database'); throw Error('disconnected test database');
    } }],
    ['./desktop-updater-vscode', { registerDesktopUpdater: async () => { events.push('updater'); } }],
    ['./workspace-mode', { registerWorkspaceMode: async (_context, _vscode, changed) => {
      events.push('workspace-mode'); changed('intellij');
    } }]
  ]);
  const source = fs.readFileSync(path.join(__dirname, '../src/extension.js'), 'utf8');
  const module = { exports: {} };
  const load = name => {
    if (!imports.has(name)) throw Error(`Unexpected activation dependency: ${name}`);
    return imports.get(name);
  };
  vm.runInNewContext('(function(require,module,exports){' + source + '\n})', {})(load, module, module.exports);
  const context = { subscriptions: [] };
  const api = await module.exports.activate(context);
  assert.equal(api.java, java);
  assert.deepEqual(events.slice(0, 4), ['java', 'workspace-mode', 'mode:intellij', 'database']);
  assert.ok(events[4].startsWith('Database tools could not start: Error: disconnected test database'));
  assert.equal(events[5], 'updater');
  assert.ok(events.some(event => event.includes('Java support remains available')));
  assert.ok(context.subscriptions.includes(java));
  await module.exports.deactivate();
});

test('a later optional registration failure does not deactivate Java navigation', async () => {
  const events = [];
  const java = { setWorkspaceMode(mode) { events.push(`mode:${mode}`); }, dispose() {} };
  const database = { dispose() {} };
  const output = { appendLine(value) { events.push(value); }, dispose() {} };
  const vscode = { window: {
    createOutputChannel: () => output,
    showErrorMessage: value => { events.push(value); }
  } };
  const imports = new Map([
    ['vscode', vscode],
    ['./navigation', {}],
    ['./java', { registerJavaFeatures: () => { events.push('java'); return java; } }],
    ['./java/javadoc-vscode', { registerJavadocActions: () => {
      throw Error('Javadoc registration failed');
    } }],
    ['./core-workbenches', { registerCoreWorkbenches }],
    ['./desktop-extension-profile', { createDesktopExtensionProfile: () =>
      ({ vscode, allows: () => false, desktop: false }) }],
    ['./project-tree', { ProjectTree: class {} }],
    ['./db/database-explorer-tree', { SchemaTree: class {} }],
    ['./database-workbench', { registerDatabaseWorkbench: async () => {
      events.push('database'); return database;
    } }],
    ['./db/duckdb-vscode', { registerDuckDb: () => {
      events.push('optional-tool'); throw Error('DuckDB registration failed');
    } }],
    ['./workspace-mode', { registerWorkspaceMode: async (_context, _vscode, changed) => {
      events.push('workspace-mode'); changed('intellij');
    } }]
  ]);
  const source = fs.readFileSync(path.join(__dirname, '../src/extension.js'), 'utf8');
  const module = { exports: {} };
  vm.runInNewContext('(function(require,module,exports){' + source + '\n})', {})(name => {
    if (!imports.has(name)) throw Error(`Unexpected activation dependency: ${name}`);
    return imports.get(name);
  }, module, module.exports);
  const context = { subscriptions: [] };
  const api = await module.exports.activate(context);
  assert.equal(api.java, java);
  assert.equal(api.database, database);
  assert.deepEqual(events.filter(event => ['java', 'workspace-mode', 'mode:intellij', 'database', 'optional-tool'].includes(event)),
    ['java', 'workspace-mode', 'mode:intellij', 'database', 'optional-tool']);
  assert.ok(events.some(event => event.includes('Javadoc registration failed')));
  assert.ok(events.some(event => event.includes('DuckDB registration failed')));
  assert.ok(events.some(event => event.includes('Java navigation remains available')));
  assert.ok(context.subscriptions.includes(java));
  await module.exports.deactivate();
});
