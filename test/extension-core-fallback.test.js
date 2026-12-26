'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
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
    ['./java/independent-tools-vscode', { registerIndependentJavaTools: () => ({}) }],
    ['./core-workbenches', { registerCoreWorkbenches }],
    ['./desktop-extension-profile', { createDesktopExtensionProfile: () =>
      ({ vscode, allows: () => false, desktop: false }) }],
    ['./java/process-end', { endSoon() {} }],
    ['./java/bundled-engine', { useBundledEngine() {} }],
    ['./inspections/inspections-vscode', { registerInspections: () => undefined }],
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

test('invalid global database settings do not stop Java or project database startup', async () => {
  const events = [];
  const registeredCommands = new Map();
  const java = { setWorkspaceMode(mode) { events.push(`mode:${mode}`); }, dispose() {} };
  const output = { appendLine(value) { events.push(value); }, dispose() {} };
  const disposable = () => ({ dispose() {} });
  const vscode = { commands: { registerCommand(id, handler) {
    registeredCommands.set(id, handler);
    events.push('registered:' + id);
    return disposable();
  } }, window: {
    createOutputChannel: () => output,
    showWarningMessage: value => { events.push(value); },
    showErrorMessage: value => { events.push(value); }
  } };
  const imports = new Map([
    ['vscode', vscode],
    ['./navigation', {}],
    ['./declaration-or-usages', { createDeclarationOrUsages: () => async () => 'navigated', createJumpToSource: () => async () => {} }],
    ['./java', { registerJavaFeatures: () => { events.push('java'); return java; } }],
    ['./java/javadoc-vscode', { registerJavadocActions: disposable }],
    ['./java/cache-invalidation', { applyPendingCacheInvalidation: async () => ({ status: 'none' }) }],
    ['./java/cache-recovery-vscode', { registerCacheRecovery: disposable }],
    ['./command-line-launcher-vscode', { registerCommandLineLauncher: disposable }],
    ['./project-name-vscode', { registerProjectName: disposable }],
    ['./java/independent-tools-vscode', { registerIndependentJavaTools: () => ({}) }],
    ['./core-workbenches', { registerCoreWorkbenches }],
    ['./desktop-extension-profile', { createDesktopExtensionProfile: () =>
      ({ vscode, allows: () => false, desktop: true }) }],
    ['./own-settings', { registerOwnSettings: () => ({ own: {}, registration: { dispose() {} } }) }],
    ['./diagnostics', { registerDiagnostics: () => ({ dispose() {} }) }],
    ['./desktop-settings-import', { registerDesktopSettingsImport: () => {} }],
    ['./db/datagrip-global-profile-state', require('../src/db/datagrip-global-profile-state')],
    ['./jetbrains-code-style-import', { registerJetBrainsCodeStyleImport: (_context, _vscode, options) => {
      assert.equal(options.globalProfileState, undefined);
      events.push('settings-import');
    } }],
    ['./jetbrains-keymap-import', { registerJetBrainsKeymapImport: () => {} }],
    ['./desktop-git-widget', { registerDesktopGitWidget: disposable }],
    ['./read-only-attribute-vscode', { registerReadOnlyAttribute: disposable }],
    ['./json-schema-widget-vscode', { registerJsonSchemaWidget: disposable }],
    ['./build-tool-presence-vscode', { registerBuildToolPresence: disposable }],
    ['./git/clone-vscode', { registerCloneRepository: disposable }],
    ['./java/new-project-vscode', { registerNewProject: disposable }],
    ['./java/stack-trace', { registerStackTrace: disposable }],
    ['./desktop-background-tasks', { registerDesktopBackgroundTasks: () => undefined }],
    ['./java/process-end', { endSoon() {} }],
    ['./java/bundled-engine', { useBundledEngine() {} }],
    ['./inspections/inspections-vscode', { registerInspections: () => undefined }],
    ['./project-tree', { ProjectTree: class {} }],
    ['./db/database-explorer-tree', { SchemaTree: class {} }],
    ['./db/local-storage-uri', { localGlobalStorageUri: () => ({ fsPath: os.tmpdir() }) }],
    ['./db/source-contents', require('../src/db/source-contents')],
    ['./database-workbench', { registerDatabaseWorkbench: async () => {
      events.push('project-database'); throw Error('synthetic database failure');
    } }],
    ['./desktop-updater-vscode', { registerDesktopUpdater: async () => { events.push('updater'); } }],
    ['./workspace-mode', { registerWorkspaceMode: async (_context, _vscode, changed) => {
      changed('intellij');
    } }]
  ]);
  const source = fs.readFileSync(path.join(__dirname, '../src/extension.js'), 'utf8');
  const module = { exports: {} };
  vm.runInNewContext('(function(require,module,exports){' + source + '\n})', {})(name => {
    if (!imports.has(name)) throw Error(`Unexpected activation dependency: ${name}`);
    return imports.get(name);
  }, module, module.exports);
  const globalUpdates = [];
  const context = { subscriptions: [], globalState: {
    get: () => ({ version: 2 }), async update(key, value) { globalUpdates.push([key, value]); }
  } };
  const api = await module.exports.activate(context);
  assert.equal(api.java, java);
  assert.ok(events.indexOf('registered:rocketbrain.goToDeclarationOrUsages') <
    events.indexOf('project-database'));
  assert.equal(await registeredCommands.get('rocketbrain.goToDeclarationOrUsages')(), 'navigated');
  assert.ok(events.some(value => value.includes('Global database settings could not load')));
  assert.ok(events.some(value => value.includes('Java and project database tools remain available')));
  assert.deepEqual(events.filter(value =>
    ['settings-import', 'java', 'mode:intellij', 'project-database', 'updater'].includes(value)),
  ['settings-import', 'java', 'mode:intellij', 'project-database', 'updater']);
  assert.ok(context.subscriptions.includes(java));
  assert.equal(globalUpdates.length, 0);
  await module.exports.deactivate();
});

test('desktop startup keeps Java and database active without registering Agent Sessions', async t => {
  const events = [], subscriptions = [];
  const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-start-')); t.after(() => fs.rmSync(storage, { recursive: true, force: true }));
  let contents, profileOf;
  const java = { setWorkspaceMode(mode) { events.push('mode:' + mode); }, dispose() {} };
  const database = { dispose() {} };
  const disposable = () => ({ dispose() {} });
  const output = { appendLine(value) { events.push(value); }, dispose() {} };
  const vscode = { commands: { registerCommand: () => disposable() },
    window: { createOutputChannel: () => output,
    showWarningMessage: value => { events.push(value); },
    showErrorMessage: value => { events.push(value); } } };
  const imports = new Map([
    ['vscode', vscode], ['./navigation', {}],
    ['./declaration-or-usages', { createDeclarationOrUsages: () => async () => {}, createJumpToSource: () => async () => {} }],
    ['./java', { registerJavaFeatures: () => { events.push('java'); return java; } }],
    ['./java/javadoc-vscode', { registerJavadocActions: disposable }],
    ['./java/cache-invalidation', { applyPendingCacheInvalidation: async () => ({ status: 'none' }) }],
    ['./java/cache-recovery-vscode', { registerCacheRecovery: disposable }],
    ['./command-line-launcher-vscode', { registerCommandLineLauncher: disposable }],
    ['./project-name-vscode', { registerProjectName: disposable }],
    ['./java/independent-tools-vscode', { registerIndependentJavaTools: () => ({}) }],
    ['./core-workbenches', { registerCoreWorkbenches }],
    ['./desktop-extension-profile', { createDesktopExtensionProfile: () =>
      ({ vscode, allows: () => false, desktop: true }) }],
    ['./own-settings', { registerOwnSettings: () => ({ own: {}, registration: { dispose() {} } }) }],
    ['./diagnostics', { registerDiagnostics: () => ({ dispose() {} }) }],
    ['./desktop-settings-import', { registerDesktopSettingsImport: () => {} }],
    ['./db/datagrip-global-profile-state', require('../src/db/datagrip-global-profile-state')],
    ['./jetbrains-code-style-import', { registerJetBrainsCodeStyleImport: () => {} }],
    ['./jetbrains-keymap-import', { registerJetBrainsKeymapImport: () => {} }],
    ['./desktop-git-widget', { registerDesktopGitWidget: disposable }],
    ['./read-only-attribute-vscode', { registerReadOnlyAttribute: disposable }],
    ['./json-schema-widget-vscode', { registerJsonSchemaWidget: disposable }],
    ['./build-tool-presence-vscode', { registerBuildToolPresence: disposable }],
    ['./git/clone-vscode', { registerCloneRepository: disposable }],
    ['./java/new-project-vscode', { registerNewProject: disposable }],
    ['./java/stack-trace', { registerStackTrace: disposable }],
    ['./desktop-background-tasks', { registerDesktopBackgroundTasks: () => undefined }],
    ['./java/process-end', { endSoon() {} }],
    ['./java/bundled-engine', { useBundledEngine() {} }],
    ['./inspections/inspections-vscode', { registerInspections: () => undefined }],
    ['./project-tree', { ProjectTree: class {} }],
    ['./db/database-explorer-tree', { SchemaTree: class {} }],
    ['./db/local-storage-uri', { localGlobalStorageUri: () => ({ fsPath: storage }) }],
    ['./db/source-contents', require('../src/db/source-contents')],
    ['./database-workbench', { registerDatabaseWorkbench: async (...given) => {
      events.push('database'); ({ contents, profileOf } = given.at(-1)); return database;
    } }],
    ['./workspace-mode', { registerWorkspaceMode: async (_context, _vscode, changed) => {
      changed('datagrip');
    } }],
    ['./db/duckdb-vscode', { registerDuckDb: () => { throw Error('later optional tool failed'); } }]
  ]);
  const source = fs.readFileSync(path.join(__dirname, '../src/extension.js'), 'utf8');
  const module = { exports: {} };
  vm.runInNewContext('(function(require,module,exports){' + source + '\n})', {})(name => {
    if (!imports.has(name)) throw Error('Unexpected activation dependency: ' + name);
    return imports.get(name);
  }, module, module.exports);
  const context = { subscriptions, globalState: { get: () => ({ version: 2 }),
    update: async () => {} } };
  const api = await module.exports.activate(context);
  assert.equal(api.java, java);
  assert.equal(api.database, database);
  assert.deepEqual(events.filter(value => ['java', 'mode:datagrip', 'database'].includes(value)),
    ['java', 'mode:datagrip', 'database']);
  assert.ok(events.some(value => value.includes('later optional tool failed')));
  assert.ok(subscriptions.includes(java));
  assert.equal(imports.has('./ai/agent-sessions-vscode'), false);
  // The workbench got the store of what is read of the data sources. What waits to be written is on the disk once the window has closed.
  const place = { id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', target: 'a'.repeat(64) };
  assert.equal(profileOf(place.id), undefined, 'no profiles are there yet');
  void contents.put(place, 'shop', { database: 'shop', scope: 'database', tables: [], views: [] });
  await module.exports.deactivate();
  const next = require('../src/db/source-contents').createSourceContents({ root: storage });
  assert.equal((await next.schema(place, 'shop'))?.database, 'shop');
  await next.dispose();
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
    ['./java/independent-tools-vscode', { registerIndependentJavaTools: () => ({}) }],
    ['./core-workbenches', { registerCoreWorkbenches }],
    ['./desktop-extension-profile', { createDesktopExtensionProfile: () =>
      ({ vscode, allows: () => false, desktop: false }) }],
    ['./java/process-end', { endSoon() {} }],
    ['./java/bundled-engine', { useBundledEngine() {} }],
    ['./inspections/inspections-vscode', { registerInspections: () => undefined }],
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

test('invalid project data source record leaves Java Run and Test registered and offers read-only review', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-profile-startup-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const recordPath = path.join(directory, 'invalid.json');
  fs.writeFileSync(recordPath, '{invalid json', 'utf8');
  const initialRecord = fs.readFileSync(recordPath, 'utf8');
  const events = [], commands = new Map(), outputLines = [];
  let opened;
  const openedRecord = new Promise(resolve => { opened = resolve; });
  const disposable = () => ({ dispose() {} });
  const java = { setWorkspaceMode() {}, dispose() {} };
  const database = { dispose() {} };
  const output = { appendLine(line) { outputLines.push(line); }, show() { events.push('show-log'); }, dispose() {} };
  const vscode = {
    Uri: { file: fsPath => ({ fsPath }) },
    workspace: { workspaceFolders: [{ uri: { scheme: 'file', authority: '', fsPath: directory } }] },
    commands: {
      registerCommand(id, handler) { commands.set(id, handler); return disposable(); },
      async executeCommand(id, uri) { events.push([id, uri.fsPath]); opened(); }
    },
    window: {
      createOutputChannel: () => output,
      showErrorMessage(message, ...actions) {
        events.push([message, ...actions]);
        return Promise.resolve('Review Data Source Record');
      }
    }
  };
  const imports = new Map([
    ['vscode', vscode], ['./navigation', {}],
    ['./declaration-or-usages', { createDeclarationOrUsages: () => async () => {}, createJumpToSource: () => async () => {} }],
    ['./java', { registerJavaFeatures: () => java }],
    ['./java/javadoc-vscode', { registerJavadocActions: disposable }],
    ['./java/cache-invalidation', { applyPendingCacheInvalidation: async () => ({ status: 'none' }) }],
    ['./java/cache-recovery-vscode', { registerCacheRecovery: disposable }],
    ['./command-line-launcher-vscode', { registerCommandLineLauncher: disposable }],
    ['./project-name-vscode', { registerProjectName: disposable }],
    ['./java/independent-tools-vscode', { registerIndependentJavaTools: () => {
      commands.set('rocketbrain.java.runContextConfiguration', () => 'run');
      commands.set('rocketbrain.java.testing.run', () => 'test');
      events.push('java-tools');
      return {};
    } }],
    ['./core-workbenches', { registerCoreWorkbenches }],
    ['./desktop-extension-profile', { createDesktopExtensionProfile: () =>
      ({ vscode, allows: () => false, desktop: true }) }],
    ['./own-settings', { registerOwnSettings: () => ({ own: {}, registration: { dispose() {} } }) }],
    ['./diagnostics', { registerDiagnostics: () => ({ dispose() {} }) }],
    ['./desktop-settings-import', { registerDesktopSettingsImport() {} }],
    ['./jetbrains-code-style-import', { registerJetBrainsCodeStyleImport() {} }],
    ['./jetbrains-keymap-import', { registerJetBrainsKeymapImport() {} }],
    ['./desktop-git-widget', { registerDesktopGitWidget: disposable }],
    ['./read-only-attribute-vscode', { registerReadOnlyAttribute: disposable }],
    ['./json-schema-widget-vscode', { registerJsonSchemaWidget: disposable }],
    ['./build-tool-presence-vscode', { registerBuildToolPresence: disposable }],
    ['./git/clone-vscode', { registerCloneRepository: disposable }],
    ['./java/new-project-vscode', { registerNewProject: disposable }],
    ['./java/stack-trace', { registerStackTrace: disposable }],
    ['./desktop-background-tasks', { registerDesktopBackgroundTasks: disposable }],
    ['./java/process-end', { endSoon() {} }],
    ['./java/bundled-engine', { useBundledEngine() {} }],
    ['./inspections/inspections-vscode', { registerInspections: () => undefined }],
    ['./project-tree', { ProjectTree: class {} }],
    ['./db/database-explorer-tree', { SchemaTree: class {} }],
    ['./db/source-contents', require('../src/db/source-contents')],
    ['./database-workbench', { registerDatabaseWorkbench: () => database }],
    ['./workspace-mode', { registerWorkspaceMode: async (_context, _vscode, changed) => changed('intellij') }],
    ['./db/duckdb-vscode', { registerDuckDb: disposable }],
    ['./db/sqlite-file-vscode', { registerSqliteFile: disposable }],
    ['./db/mongodb-vscode', { registerMongoDb: disposable }],
    ['./db/local-storage-uri', { localGlobalStorageUri: () => ({ fsPath: directory }) }],
    ['./db/datagrip-project-profile-state', { createDataGripProjectProfileState: async () => {
      events.push('profile-failed');
      throw Object.assign(Error('invalid project data source record'), { recordPath });
    } }],
    ['./db/project-profile-recovery-vscode', require('../src/db/project-profile-recovery-vscode')]
  ]);
  const source = fs.readFileSync(path.join(__dirname, '../src/extension.js'), 'utf8');
  const module = { exports: {} };
  vm.runInNewContext('(function(require,module,exports){' + source + '\n})', {})(name => {
    if (!imports.has(name)) throw Error(`Unexpected activation dependency: ${name}`);
    return imports.get(name);
  }, module, module.exports);
  const context = { subscriptions: [], workspaceState: { get() {}, update() { throw Error('must not mutate workspace'); } } };
  const api = await module.exports.activate(context);
  let timeout;
  try {
    await Promise.race([openedRecord, new Promise((_, reject) => {
      timeout = setTimeout(() => reject(Error('Data source review did not open the record')), 2000);
    })]);
  } finally { clearTimeout(timeout); }
  assert.equal(api.java, java);
  assert.equal(api.database, database);
  assert.equal(commands.get('rocketbrain.java.runContextConfiguration')(), 'run');
  assert.equal(commands.get('rocketbrain.java.testing.run')(), 'test');
  assert.ok(events.indexOf('java-tools') < events.indexOf('profile-failed'));
  assert.ok(outputLines.some(line => line.includes(recordPath)));
  assert.deepEqual(events.find(event => Array.isArray(event) && event[0] === 'vscode.open'),
    ['vscode.open', recordPath]);
  assert.equal(fs.readFileSync(recordPath, 'utf8'), initialRecord);
  await module.exports.deactivate();
});
