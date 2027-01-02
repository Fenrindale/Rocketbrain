'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const { patchKeyboardDefaults } = require('../desktop/keyboard-defaults.cjs');
const { applyDesktopExtensionProfile } = require('../desktop/extension-profile.cjs');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const sourceManifest = require('../package.json');
const { newBindings } = require('../desktop/keyboard-defaults.cjs');

const extension = 'rocketbrain-local.rocketbrain';
const key = label => ({ label, equals: other => label === other?.label });
const rule = (keybinding, command, extensionId = null, clause = undefined, weight1 = undefined) => ({
  keybinding: key(keybinding), command, extensionId,
  ...(clause && { when: { serialize: () => clause } }),
  ...(weight1 !== undefined && { weight1 })
});
const incoming = [
  rule('ctrl+c', 'editor.action.clipboardCopyAction', null, undefined, 100),
  rule('ctrl+x', 'editor.action.clipboardCutAction', null, undefined, 100),
  rule('ctrl+left', 'cursorWordLeft', null,
    'textInputFocus && !(accessibilityModeEnabled && isWindows)', 100),
  rule('ctrl+shift+left', 'cursorWordLeftSelect', null,
    'textInputFocus && !(accessibilityModeEnabled && isWindows)', 100),
  rule('ctrl+right', 'cursorWordEndRight', null,
    'textInputFocus && !(accessibilityModeEnabled && isWindows)', 100),
  rule('ctrl+shift+right', 'cursorWordEndRightSelect', null,
    'textInputFocus && !(accessibilityModeEnabled && isWindows)', 100),
  rule('down', 'list.focusDown'),
  rule('enter', 'list.select', null, 'listFocus', 100),
  rule('ctrl+f', 'list.find', null, 'listFocus'),
  rule('enter', 'quickInput.accept'),
  rule('enter', 'rocketbrain.project.openSelected', extension,
    'focusedView == rocketbrain.project && listFocus && rocketbrain.project.fileSelected'),
  rule('tab', 'rocketbrain.java.acceptSuggestionByTab'),
  rule('tab', 'editor.emmet.action.expandAbbreviation', null, 'editorTextFocus && !editorTabMovesFocus && config.emmet.triggerExpansionOnTab', 100),
  rule('escape', 'closeFindWidget'),
  rule('f1', 'workbench.action.showCommands'),
  rule('ctrl+shift+x', 'workbench.view.extensions'),
  rule('ctrl+i', 'inlineChat.start'),
  rule('ctrl+i', 'editor.action.triggerSuggest'),
  rule('ctrl+space', 'editor.action.triggerSuggest', null, undefined, 100),
  rule('ctrl+i', 'toggleSuggestionDetails'),
  rule('ctrl+space', 'toggleSuggestionDetails', null, undefined, 190),
  rule('ctrl+p', 'workbench.action.quickOpen'),
  rule('ctrl+`', 'workbench.action.terminal.toggleTerminal'),
  rule('f5', 'workbench.action.debug.continue'),
  rule('shift+f12', 'editor.action.goToReferences'),
  rule('ctrl+shift+space', 'editor.action.triggerParameterHints'),
  rule('ctrl+shift+w', 'workbench.action.closeWindow'),
  rule('alt+f4', 'workbench.action.closeWindow'),
  rule('ctrl+enter', 'rocketbrain.runQuery', extension, 'editorLangId == sql'),
  rule('ctrl+enter', 'rocketbrain.jpa.console.run', extension, 'editorTextFocus && editorLangId == rocketbrain-jpql'),
  rule('ctrl+enter', 'rocketbrain.duckdb.run', extension, 'editorTextFocus && editorLangId == duckdb-sql'),
  rule('ctrl+enter', 'rocketbrain.sqlite.run', extension, 'editorTextFocus && editorLangId == rocketbrain-sqlite'),
  rule('ctrl+enter', 'rocketbrain.jdbc.run', extension, 'editorTextFocus && editorLangId == rocketbrain-jdbc'),
  rule('alt+enter', 'editor.action.quickFix', extension),
  rule('f4', 'rocketbrain.connections.openSelectedConsole', extension, 'focusedView == rocketbrain.connections'),
  rule('f4', 'rocketbrain.openSelectedTable', extension, 'focusedView == rocketbrain.databases'),
  rule('ctrl+shift+a', 'rocketbrain.searchEverywhere', extension),
  rule('ctrl+shift+f10 r', 'rocketbrain.runQuery', extension, 'rocketbrain.keyboardProfile.enabled'),
  rule('ctrl+k ctrl+shift+a', 'rocketbrain.contextActions', extension),
  rule('ctrl+alt+p', 'unrelated.command', 'example.extension'),
  rule('ctrl+enter', 'rocketbrain.runQuery', 'different.extension')
];

function evaluateProfile(compiled, raw = false, sourceRules = incoming) {
  const call = compiled
    ? 'this._resolveKeybindingItems(Ut.getDefaultKeybindings(),!0)'
    : 'this._resolveKeybindingItems(KeybindingsRegistry.getDefaultKeybindings(), true)';
  const source = `({
    userKeybindings: { keybindings: userBindings },
    _resolveKeybindingItems(bindings, isDefault) {
      assert.equal(isDefault, true);
      return bindings;
    },
    _resolveUserKeybindingItems(bindings, isDefault) {
      assert.equal(isDefault, false);
      return bindings;
    },
    resolve() {
      return new Resolver(${call}, this._resolveUserKeybindingItems(this.userKeybindings.keybindings, false));
    }
  }).resolve()`;
  const registry = { getDefaultKeybindings: () => sourceRules.slice() };
  const parser = { parseKeybinding: key };
  const conditions = { deserialize: clause => ({ serialize: () => clause }) };
  const userBindings = [rule('f5', 'workbench.action.debug.continue'), rule('ctrl+u', '-cursorUndo')];
  const result = vm.runInNewContext(patchKeyboardDefaults(source, { compiled }), {
    assert, userBindings,
    Resolver: class Resolver {
      constructor(defaults, user) { this.defaults = defaults; this.user = user; }
    },
    Ut: registry, q0: parser, D: conditions,
    KeybindingsRegistry: registry, KeybindingParser: parser, ContextKeyExpr: conditions
  });
  assert.equal(result.user, userBindings);
  if (raw) return result.defaults;
  return Array.from(result.defaults, binding => [
    binding.keybinding.label, binding.command, binding.when?.serialize(), JSON.stringify(binding.commandArgs)
  ]);
}

function matchesWhen(clause, state) {
  if (!clause) return true;
  // A key that is matched against a pattern counts as a key of its own.
  clause = clause.replace(/([\w.]+) =~ \/((?:\\.|[^/\\])+)\//g, (_all, name, pattern) => String(new RegExp(pattern).test(state[name] ?? '')));
  const compact = clause.replace(/\s+/g, '');
  const tokens = clause.match(/&&|\|\||==|!=|>=|<=|[!()><]|[\w.]+(?:-[\w.]+)*/g) || [];
  assert.equal(tokens.join(''), compact, `Unparsed key context: ${clause}`);
  const values = tokens.map((token, index) => {
    const operators = ['&&', '||', '==', '!=', '>=', '<=', '>', '<', '!', '(', ')'];
    if (operators.includes(token)) return token;
    if (token === 'true' || token === 'false' || /^\d+$/.test(token)) return token;
    if (['==', '!=', '>=', '<=', '>', '<'].includes(tokens[index - 1])) return JSON.stringify(token);
    if (['==', '!=', '>=', '<=', '>', '<'].includes(tokens[index + 1])) return JSON.stringify(state[token] ?? null);
    return JSON.stringify(Boolean(state[token]));
  });
  return Boolean(Function(`return (${values.join(' ')});`)());
}

function resolveProfileKey(bindings, chord, state) {
  return bindings.filter(item => item.keybinding.label === chord &&
      matchesWhen(item.when?.serialize(), state))
    .sort((left, right) => (right.weight1 ?? 0) - (left.weight1 ?? 0))[0]?.command;
}

test('menu rows show their recorded shortcut while key presses keep the resolver', () => {
  for (const compiled of [false, true]) {
    const anchor = compiled ? 'this._resolveKeybindingItems(Ut.getDefaultKeybindings(),!0)'
      : 'this._resolveKeybindingItems(KeybindingsRegistry.getDefaultKeybindings(), true)';
    // The service's methods live on its class, as in Code OSS.
    const source = `new (class { lookupKeybinding(id, context, enforce) {
        return id === 'quiet.command' ? { getLabel: () => 'Ctrl+Shift+C' } : id === 'double.command' ? { getLabel: () => 'Shift Shift' } : 'native ' + id; }
      resolveUserBinding(key) { return ['shown ' + key]; } _resolveKeybindingItems(bindings) { return bindings; }
      _getResolver() { return ${anchor}; } })()`;
    const registry = { getDefaultKeybindings: () => [] };
    const parser = { parseKeybinding: key };
    const conditions = { deserialize: clause => ({ serialize: () => clause }) };
    const service = vm.runInNewContext(patchKeyboardDefaults(source, { compiled }), {
      Ut: registry, q0: parser, D: conditions, KeybindingsRegistry: registry, KeybindingParser: parser, ContextKeyExpr: conditions,
      rocketbrainMenuKeys: new Map([['row.command', 'ctrl+alt+shift+c'], ['quiet.command', ''], ['double.command', '']]),
    });
    assert.equal(service.lookupKeybinding('row.command'), 'native row.command', 'before the resolver exists');
    service._getResolver();
    service._getResolver();
    assert.equal(service.lookupKeybinding('row.command'), 'shown ctrl+alt+shift+c');
    assert.equal(service.lookupKeybinding('row.command', undefined, true), 'native row.command',
      'a context-checked lookup asks the resolver');
    assert.equal(service.lookupKeybinding('other.command'), 'native other.command');
    // A row the original shows without a shortcut shows none, except a double modifier press.
    assert.equal(service.lookupKeybinding('quiet.command'), undefined);
    assert.equal(service.lookupKeybinding('quiet.command', undefined, true).getLabel(), 'Ctrl+Shift+C');
    assert.equal(service.lookupKeybinding('double.command').getLabel(), 'Shift Shift');
  }
});

test('Alt+1 resolves to a native Project command that reopens a hidden Java tool window', async () => {
  const java = { 'rocketbrain.workspaceMode': 'intellij', inQuickOpen: false,
    terminalFocus: false, inputFocus: false, editorTextFocus: false };
  for (const compiled of [false, true]) {
    const command = resolveProfileKey(evaluateProfile(compiled, true), 'alt+1', java);
    assert.equal(command, 'rocketbrain.desktop.focusProjectToolWindow');
    // DataGrip's Alt+1 is Database Explorer.
    assert.equal(resolveProfileKey(evaluateProfile(compiled, true), 'alt+1',
      { ...java, 'rocketbrain.workspaceMode': 'datagrip' }), 'rocketbrain.desktop.focusDatabaseTool');
    const workbench = createWorkbench('intellij');
    await new Promise(resolve => setImmediate(resolve));
    workbench.button('Project').click();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(workbench.visible.has(0), false);
    await workbench.commands.executeCommand(command);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(workbench.visible.get(0), 'workbench.view.extension.rocketbrain');
    assert.equal(workbench.projectTree.visible, true);
    assert.ok(workbench.events.some(event => event[0] === 'open-view' && event[1] === 'rocketbrain.project'));
  }
});

test('the key of a tool window hides it while it has the focus', () => {
  for (const compiled of [false, true]) {
    const rules = evaluateProfile(compiled, true), at = { inQuickOpen: false, inQuickInput: false, terminalFocus: false, inputFocus: false, editorTextFocus: false };
    const java = { ...at, 'rocketbrain.workspaceMode': 'intellij' }, database = { ...at, 'rocketbrain.workspaceMode': 'datagrip' };
    for (const [key, mode, view, show] of [['alt+1', java, 'rocketbrain.project', 'rocketbrain.desktop.focusProjectToolWindow'],
      ['alt+1', database, 'rocketbrain.databases', 'rocketbrain.desktop.focusDatabaseTool'], ['alt+4', java, 'rocketbrain.java.runTool', 'rocketbrain.desktop.focusRunToolWindow'],
      ['alt+5', java, 'rocketbrain.java.debugTool', 'workbench.view.extension.rocketbrain-java-debug'], ['alt+9', java, 'rocketbrain.gitLog', 'rocketbrain.vcs.log.show'],
      ['alt+9', database, 'rocketbrain.gitLog', 'rocketbrain.vcs.log.show']]) {
      assert.equal(resolveProfileKey(rules, key, mode), show, key);
      assert.equal(resolveProfileKey(rules, key, { ...mode, focusedView: 'outline' }), show, key);
      for (const inputFocus of [false, true]) assert.equal(resolveProfileKey(rules, key, { ...mode, inputFocus, focusedView: view }), 'rocketbrain.desktop.hideActiveToolWindow', key);
    }
  }
});

test('every projected Desktop keybinding has a native same-chord route or a documented suppression', () => {
  const projected = applyDesktopExtensionProfile(sourceManifest).contributes.keybindings;
  const source = sourceManifest.contributes.keybindings;
  const sourceId = binding => `${binding.key}|${binding.command}|${binding.when || ''}`;
  const projectedRows = new Map();
  for (const binding of projected) {
    const id = sourceId(binding);
    projectedRows.set(id, (projectedRows.get(id) || 0) + 1);
  }
  const projectionSuppressions = {
    legacyProfile: binding => /\brocketbrain\.keyboardProfile\.enabled\b/.test(binding.when || ''),
    removedChordLayer: binding => /^ctrl\+k\s/i.test(binding.key || ''),
    nativeFindAction: binding => binding.key === 'ctrl+shift+a' &&
      binding.command === 'rocketbrain.searchEverywhere',
    nativeSqlRun: binding => binding.key === 'ctrl+enter' &&
      binding.command === 'rocketbrain.runQuery',
    nativeRecentFiles: binding => binding.key === 'ctrl+e' &&
      binding.command === 'rocketbrain.recentFiles',
    ownRename: binding => binding.key === 'shift+f6' && binding.command === 'editor.action.rename',
  };
  const removed = { legacyProfile: 0, removedChordLayer: 0,
    nativeFindAction: 0, nativeSqlRun: 0, nativeRecentFiles: 0, ownRename: 0 };
  for (const binding of source) {
    const id = sourceId(binding), retained = projectedRows.get(id) || 0;
    if (retained) { projectedRows.set(id, retained - 1); continue; }
    const reasons = Object.entries(projectionSuppressions)
      .filter(([, predicate]) => predicate(binding)).map(([name]) => name);
    assert.equal(reasons.length, 1, `Undocumented Desktop projection removal: ${id}`);
    removed[reasons[0]]++;
  }
  assert.deepEqual(removed, { legacyProfile: 52, removedChordLayer: 7,
    nativeFindAction: 1, nativeSqlRun: 1, nativeRecentFiles: 1, ownRename: 1 });
  // A deliberate exception must name its command, chord and why the Desktop
  // action differs.
  const documentedSuppressions = new Map([
    // DataGrip compares the file of a console with Ctrl+D in Files. Its Duplicate stands in the menu of the tab (docs/desktop-05790-files-menus.md).
    ['ctrl+d|rocketbrain.db.files.duplicateConsole', 'rocketbrain.db.files.compareWith'],
  ]);
  const route = item => `${item.keybinding?.label}|${item.command}`;
  const declared = new Map();
  for (const binding of projected) {
    const id = `${binding.key}|${binding.command}`;
    declared.set(id, (declared.get(id) || 0) + 1);
  }
  for (const compiled of [false, true]) {
    const projectedRules = projected.map(binding =>
      rule(binding.key, binding.command, extension, binding.when));
    const resolved = evaluateProfile(compiled, true, projectedRules);
    const actual = new Map();
    for (const item of resolved) {
      const id = route(item);
      if (declared.has(id)) actual.set(id, (actual.get(id) || 0) + 1);
    }
    const dropped = [...declared].filter(([id, count]) =>
      (actual.get(id) || 0) < count && !documentedSuppressions.has(id));
    assert.deepEqual(dropped, [], `${compiled ? 'compiled' : 'source'} Desktop silently drops projected keys`);
  }
});

test('DataGrip Explorer, DB Files and Gradle keys resolve only in their owning contexts', () => {
  const database = {
    'rocketbrain.workspaceMode': 'datagrip', focusedView: 'rocketbrain.databases',
    listFocus: true, editorTextFocus: false, inputFocus: false,
    inQuickInput: false, inQuickOpen: false, terminalFocus: false,
    isWorkspaceTrusted: true, workspaceFolderCount: 1, webviewId: undefined,
    'rocketbrain.databaseSourceKnown': true, 'rocketbrain.databaseTreePlace': 'mysql.table',
    'rocketbrain.offlineMetadataActive': false, 'rocketbrain.db.explorer.profileSelected': false,
    'rocketbrain.db.explorer.consoleSourceSelected': false,
    'rocketbrain.connections.sourceSelected': false,
  };
  const files = { ...database, focusedView: 'rocketbrain.dbFiles',
    'rocketbrain.dbFiles.consoleSelected': true, 'rocketbrain.dbFiles.consolePlaceSelected': true, 'rocketbrain.dbFiles.placeSelected': true,
    'rocketbrain.dbFiles.providerConsoleSelected': false };
  const gradle = { ...database, 'rocketbrain.workspaceMode': 'intellij',
    focusedView: 'rocketbrain.gradleProjects', 'rocketbrain.databaseSourceKnown': false };
  for (const compiled of [false, true]) {
    const bindings = evaluateProfile(compiled, true);
    const resolves = (chord, state) => resolveProfileKey(bindings, chord, state);
    const at = (chord, place) => { const command = resolves(chord, { ...database, 'rocketbrain.databaseTreePlace': place }); return command?.startsWith('rocketbrain.db.tree.') ? command.slice(20) : undefined; };
    for (const [chord, command, on, off] of [
      ['delete', 'drop', ['mysql.table', 'mysql.column', 'mysql.foreignKeys', 'sqlite.index', 'sqlite.tables', 'jdbc.view', 'mysql.table.other', 'mysql.schema'], ['sqlite.schema', 'sqlite.column', 'jdbc.key', 'mysql.table.fixed', 'sqlite.table.fixed', '']],
      ['shift+f6', 'rename', ['mysql.table', 'mysql.check', 'sqlite.trigger', 'jdbc.column'], ['mysql.tables', 'sqlite.key', 'jdbc.view', 'sqlite.view.fixed', '']],
      ['ctrl+f6', 'modify', ['mysql.table', 'mysql.column', 'mysql.view', 'mysql.trigger', 'mysql.table.other', 'sqlite.table', 'sqlite.index'], ['mysql.tables', 'mysql.routine', 'sqlite.key', 'jdbc.table', 'mysql.table.fixed', '']],
      ['f4', 'editData', ['mysql.table', 'sqlite.view', 'jdbc.foreignKey', 'mysql.view.other.fixed'], ['mysql.tables', 'mysql.trigger', 'mysql.routine', '']],
      ['f5', 'copyTable', ['mysql.table', 'sqlite.view', 'jdbc.table', 'mysql.keys', 'mysql.table.fixed'], ['mysql.schema', 'mysql.tables', 'sqlite.column', '']],
      ['ctrl+b', 'goToDdl', ['mysql.table', 'sqlite.index', 'jdbc.key', 'mysql.routine'], ['mysql.schema', 'sqlite.indexes', '']],
      ['ctrl+alt+shift+c', 'copyReference', ['mysql.schema', 'sqlite.column'], ['mysql.tables', '']],
      ...['ctrl+alt+shift+g', 'ctrl+shift+c'].map(chord => [chord, 'copyDdl', ['mysql.schema', 'mysql.triggers', 'sqlite.keys', 'jdbc.table', 'mysql.table.other'], ['mysql.column', 'sqlite.columns', '']]),
      ['ctrl+alt+shift+b', 'ddlToConsole', ['mysql.trigger', 'sqlite.tables', 'jdbc.table'], ['mysql.columns', 'sqlite.trigger', 'sqlite.triggers', '']],
      ['ctrl+f5', 'refresh', ['mysql.schema', 'sqlite.columns', 'jdbc.index.fixed'], ['']],
      ['ctrl+alt+g', 'sqlGenerator', ['sqlite.schema', 'sqlite.tables', 'sqlite.views', 'sqlite.table', 'sqlite.view', 'sqlite.table.fixed', 'mysql.schema', 'mysql.table', 'mysql.table.other', 'jdbc.table', 'jdbc.views'], ['sqlite.column', 'mysql.column', 'jdbc.index', '']],
      ...[['alt+f7', 'findUsages'], ['ctrl+alt+f7', 'showUsages']].map(([chord, name]) => [chord, name, ['mysql.schema', 'mysql.table', 'sqlite.view', 'mysql.routine', 'jdbc.column', 'sqlite.foreignKey', 'mysql.index.other', 'sqlite.trigger'], ['mysql.tables', 'sqlite.indexes', 'mysql.key', 'jdbc.check', '']])
    ]) {
      for (const place of on) assert.equal(at(chord, place), command, `${chord} on ${place}`);
      for (const place of off) assert.equal(at(chord, place), undefined, `${chord} on ${place}`);
    }
    assert.equal(resolves('delete', { ...database,
      'rocketbrain.databaseTreePlace': '',
      'rocketbrain.db.explorer.profileSelected': true }), 'rocketbrain.db.explorer.removeSource');
    assert.equal(resolves('f4', { ...database,
      'rocketbrain.databaseTreePlace': '',
      'rocketbrain.db.explorer.consoleSourceSelected': true }),
    'rocketbrain.db.explorer.openSelectedDefaultConsole');
    // The usages of a data source, whose menu has no row for them.
    for (const [chord, name] of [['alt+f7', 'findUsages'], ['ctrl+alt+f7', 'showUsages']]) assert.equal(resolves(chord, { ...database, 'rocketbrain.databaseTreePlace': '', 'rocketbrain.db.explorer.consoleSourceSelected': true }), 'rocketbrain.db.tree.' + name);
    assert.equal(resolves('ctrl+alt+u', database), 'rocketbrain.db.explorer.diagramPopup');
    assert.equal(resolves('ctrl+alt+shift+u', database), 'rocketbrain.db.explorer.diagram');
    // The rows of Server Objects have keys of their own, and none for what their menus have off.
    const server = (chord, place) => resolves(chord, { ...database, 'rocketbrain.databaseTreePlace': `server-${place}` });
    for (const place of ['objects', 'collations', 'collation', 'users', 'user']) { for (const chord of ['ctrl+alt+shift+u', 'ctrl+alt+u']) assert.ok(!server(chord, place)?.startsWith('rocketbrain.db.explorer.'), place); assert.equal(server('ctrl+f5', place), 'rocketbrain.db.tree.refresh'); assert.equal(server('ctrl+shift+q', place), 'rocketbrain.db.server.newConsole'); }
    for (const [chord, name] of [['ctrl+b', 'goToDdl'], ['ctrl+alt+shift+g', 'copyDdl'], ['ctrl+shift+c', 'copyDdl'], ['ctrl+alt+shift+b', 'ddlToConsole']]) { assert.equal(server(chord, 'user'), `rocketbrain.db.server.${name}`); assert.ok(!server(chord, 'collation')?.startsWith('rocketbrain.db.')); }
    for (const [place, own] of [['user', true], ['collation', true], ['users', false]]) assert.equal(server('ctrl+alt+shift+c', place) === 'rocketbrain.db.server.copyReference', own);
    for (const chord of ['delete', 'shift+f6', 'ctrl+f6', 'alt+f7']) assert.ok(!server(chord, 'user')?.startsWith('rocketbrain.db.tree.'), chord);
    assert.equal(resolves('ctrl+c', { ...database,
      'rocketbrain.db.explorer.profileSelected': true }), 'rocketbrain.db.explorer.copyDataSource');
    assert.equal(resolves('ctrl+v', database), 'rocketbrain.desktop.importDataSourceFromClipboard');
    assert.equal(resolves('ctrl+alt+shift+s', database), 'rocketbrain.desktop.dataSourcesDialog');
    assert.equal(resolves('ctrl+alt+shift+s', { ...database,
      'rocketbrain.connections.sourceSelected': true }), 'rocketbrain.connections.editSelectedSource');
    assert.equal(resolves('ctrl+shift+q', { ...database,
      'rocketbrain.connections.sourceSelected': true }), 'rocketbrain.connections.createSourceConsole');
    assert.equal(resolves('ctrl+shift+q', files), 'rocketbrain.db.files.newConsole');
    assert.equal(resolves('shift+f6', files), 'rocketbrain.db.files.renameConsole');
    for (const [chord, command] of [['ctrl+d', 'compareWith'], ['delete', 'deleteConsole'], ['alt+delete', 'deleteConsole'], ['f6', 'moveConsole'], ['space', 'preview'], ['ctrl+shift+c', 'copyPath'], ['ctrl+alt+shift+c', 'copyReference'],
      ['alt+f1', 'rowKey'], ['ctrl+alt+shift+t', 'rowKey'], ['alt+insert', 'rowKey'], ['ctrl+alt+insert', 'rowKey'], ['ctrl+alt+l', 'reformatCode']]) assert.equal(resolves(chord, files), 'rocketbrain.db.files.' + command, chord);
    for (const [chord, command] of [['ctrl+c', 'copyFiles'], ['ctrl+alt+f12', 'openPathPopup']]) assert.equal(resolves(chord, files), 'rocketbrain.project.' + command, chord);
    // A folder of consoles is deleted with them, and a folder of the project keeps what would change it for itself.
    const consoleFolder = { ...files, 'rocketbrain.dbFiles.consoleSelected': false, 'rocketbrain.dbFiles.consoleFolderSelected': true }, projectFolder = { ...files, 'rocketbrain.dbFiles.consoleSelected': false, 'rocketbrain.dbFiles.consolePlaceSelected': false, 'rocketbrain.dbFiles.rootSelected': true, 'rocketbrain.dbFiles.takesFiles': true };
    assert.equal(resolves('delete', consoleFolder), 'rocketbrain.db.files.deleteConsoles'); assert.equal(resolves('alt+insert', consoleFolder), 'rocketbrain.db.files.rowKey');
    for (const [chord, command] of [['ctrl+c', 'copyFiles'], ['ctrl+v', 'pasteFiles'], ['alt+insert', 'newItem'], ['ctrl+alt+insert', 'newItem']]) assert.equal(resolves(chord, projectFolder), 'rocketbrain.project.' + command, chord);
    for (const chord of ['shift+f6', 'delete', 'f6', 'ctrl+x', 'alt+delete']) assert.ok(!/^rocketbrain\.(?:project|db\.files)\./u.test(resolves(chord, projectFolder) ?? ''), chord);
    // A file or a directory of the project in Files takes the keys of the Project tree; F5 stays Copy File… of Files.
    const projectFile = { ...files, 'rocketbrain.dbFiles.consoleSelected': false, 'rocketbrain.dbFiles.consolePlaceSelected': false, 'rocketbrain.dbFiles.fileSelected': true, 'rocketbrain.dbFiles.takesFiles': true };
    for (const [chord, command] of [['shift+f6', 'rename'], ['delete', 'delete'], ['f6', 'moveSelected'], ['ctrl+x', 'cutFiles'], ['ctrl+c', 'copyFiles'], ['ctrl+v', 'pasteFiles'], ['ctrl+alt+f12', 'openPathPopup']]) {
      assert.equal(resolves(chord, projectFile), 'rocketbrain.project.' + command, chord);
      assert.notEqual(resolves(chord, { ...projectFile, 'rocketbrain.dbFiles.fileSelected': false, 'rocketbrain.dbFiles.takesFiles': false, 'rocketbrain.dbFiles.placeSelected': false }), 'rocketbrain.project.' + command, chord);
    }
    assert.equal(resolves('f5', projectFile), 'rocketbrain.db.files.copyItem');
    const managedConsoleEditor = { ...files, listFocus: false,
      editorTextFocus: true, inputFocus: true,
      'rocketbrain.dbFiles.consoleSelected': false,
      'rocketbrain.dbFiles.managedConsoleActive': true };
    assert.equal(resolves('shift+f6', managedConsoleEditor), 'rocketbrain.db.files.renameConsole');
    assert.equal(resolves('delete', gradle), 'rocketbrain.java.gradle.unlinkProject');
    assert.equal(resolves('ctrl+alt+]', gradle), 'rocketbrain.desktop.nextProjectWindow');
    assert.equal(resolves('ctrl+alt+[', gradle), 'rocketbrain.desktop.previousProjectWindow');
    assert.notEqual(resolves('delete', { ...database, editorTextFocus: true,
      listFocus: false }), 'rocketbrain.db.tree.drop');
    assert.notEqual(resolves('ctrl+c', { ...database, 'rocketbrain.workspaceMode': 'intellij' }),
      'rocketbrain.db.explorer.copyDataSource');
    assert.notEqual(resolves('delete', { ...gradle, isWorkspaceTrusted: false }),
      'rocketbrain.java.gradle.unlinkProject');
    assert.notEqual(resolves('ctrl+v', { ...database, inputFocus: true }),
      'rocketbrain.desktop.importDataSourceFromClipboard');
    // DataGrip moves between DataGrip project windows with the same keys.
    assert.equal(resolves('ctrl+alt+]', database), 'rocketbrain.desktop.nextProjectWindow');
    assert.equal(resolves('ctrl+alt+[', database), 'rocketbrain.desktop.previousProjectWindow');
  }
});

test('original keys reach Code OSS folding levels, inline suggestions, Git, Emmet and test actions', () => {
  const editorState = { 'rocketbrain.workspaceMode': 'intellij', editorTextFocus: true, editorFocus: true,
    resourceScheme: 'file', editorLangId: 'java', isWorkspaceTrusted: true, workspaceFolderCount: 1,
    webviewId: '', gitOpenRepositoryCount: 1 };
  for (const compiled of [false, true]) {
    const bindings = evaluateProfile(compiled, true);
    const binding = (chord, state) => bindings.filter(item => item.keybinding.label === chord &&
      matchesWhen(item.when?.serialize(), state)).sort((left, right) => (right.weight1 ?? 0) - (left.weight1 ?? 0))[0];
    const resolves = (chord, state = editorState) => binding(chord, state)?.command;
    for (const digit of ['2', 'numpad2']) {
      assert.deepEqual(JSON.parse(JSON.stringify(binding('ctrl+numpad_multiply ' + digit, editorState).commandArgs)), { commands: ['editor.foldRecursively',
        { command: 'editor.unfold', args: { levels: 2, direction: 'down' } }] });
      assert.deepEqual(JSON.parse(JSON.stringify(binding('ctrl+shift+numpad_multiply ' + digit, editorState).commandArgs)),
        { commands: ['editor.unfoldAll', 'editor.foldLevel3'] });
    }
    assert.equal(resolves('ctrl+shift+numpad_multiply 5'), 'runCommands');
    assert.equal(resolves('ctrl+j'), 'rocketbrain.liveTemplates.insert');
    assert.equal(resolves('ctrl+alt+j'), 'rocketbrain.liveTemplates.surround');
    assert.equal(resolves('shift+alt+\\'), 'editor.action.inlineSuggest.trigger');
    assert.equal(resolves('alt+]'), undefined, 'Alt+] needs a visible inline proposal');
    assert.equal(resolves('alt+]', { ...editorState, inlineSuggestionVisible: true }), 'editor.action.inlineSuggest.showNext');
    assert.equal(resolves('alt+[', { ...editorState, inlineSuggestionVisible: true }), 'editor.action.inlineSuggest.showPrevious');
    assert.equal(resolves('shift+alt+]'), 'editor.emmet.action.nextEditPoint');
    assert.equal(resolves('shift+alt+['), 'editor.emmet.action.prevEditPoint');
    assert.equal(resolves('ctrl+shift+`', { gitOpenRepositoryCount: 1, isWorkspaceTrusted: true }), 'rocketbrain.desktop.git');
    assert.equal(resolves('ctrl+shift+`', { gitOpenRepositoryCount: 0, isWorkspaceTrusted: true }), undefined);
    assert.equal(resolves('ctrl+alt+e', { editorFocus: true, findInputFocussed: true }), 'toggleFindInSelection');
    assert.equal(resolves('ctrl+shift+f4', { terminalFocus: true }), 'workbench.action.terminal.kill');
    assert.equal(resolves('ctrl+tab', { terminalFocus: true }), 'rocketbrain.desktop.switchEditorOrTool', 'Ctrl+Tab opens the Switcher from the terminal');
    assert.notEqual(resolves('ctrl+e', { terminalFocus: true }), 'rocketbrain.desktop.homeRecentFiles', 'Ctrl+E goes to the shell');
    assert.equal(resolves('shift+alt+r', { ...editorState, editorTextFocus: false }), 'testing.reRunLastRun');
    assert.equal(resolves('ctrl+shift+p'), 'rocketbrain.java.typeInfo');
    assert.equal(resolves('ctrl+shift+p', { ...editorState, editorLangId: 'kotlin' }), 'editor.action.showHover');
    // DataGrip keeps its own Ctrl+J and Ctrl+Shift+P, and has no Java tests to rerun.
    const sql = { ...editorState, 'rocketbrain.workspaceMode': 'datagrip', editorLangId: 'sql' };
    assert.notEqual(resolves('ctrl+shift+p', sql), 'editor.action.showHover');
    assert.equal(resolves('shift+alt+r', { ...sql, editorTextFocus: false }), undefined);
    // The diagram of the table at the caret, or of the data source of the console.
    assert.equal(resolves('ctrl+alt+shift+u', { ...sql, isWorkspaceTrusted: true }), 'rocketbrain.schema.editorDiagram');
    assert.equal(resolves('ctrl+alt+u', { ...sql, isWorkspaceTrusted: true }), 'rocketbrain.schema.editorDiagramPopup');
  }
});

test('the keys of the originals that did nothing in an editor, and none that only Code OSS has', () => {
  // What Code OSS puts on these keys.
  const native = [['ctrl+l', 'expandLineSelection'], ['ctrl+m', 'editor.action.toggleTabFocusMode'], ['alt+f1', 'editor.action.accessibilityHelp'], ['shift+f10', 'editor.action.showContextMenu'], ['ctrl+[', 'editor.action.outdentLines'], ['ctrl+]', 'editor.action.indentLines'],
    ...['up', 'down', 'left', 'right'].map(way => ['ctrl+shift+alt+' + way, 'cursorColumnSelect' + way[0].toUpperCase() + way.slice(1)])];
  const java = { 'rocketbrain.workspaceMode': 'intellij', editorTextFocus: true, editorFocus: true, textInputFocus: true, inputFocus: true, resourceScheme: 'file', editorLangId: 'java', isWorkspaceTrusted: true, workspaceFolderCount: 1, webviewId: '', editorHasDefinitionProvider: true, debuggersAvailable: true };
  const sql = { ...java, 'rocketbrain.workspaceMode': 'datagrip', editorLangId: 'sql' }, console = { ...sql, 'rocketbrain.dbFiles.managedConsoleActive': true, 'rocketbrain.profileConsole': true };
  for (const compiled of [false, true]) {
    const bindings = evaluateProfile(compiled, true, [...incoming, ...native.map(([key, command]) => rule(key, command, null, 'textInputFocus'))]), resolves = (chord, state) => resolveProfileKey(bindings, chord, state);
    for (const [, command] of native.filter(([key]) => key !== 'shift+f10')) assert.equal(bindings.some(item => item.command === command && item.keybinding.label !== 'contextmenu'), false, command);
    for (const state of [java, sql, console, { ...java, editorLangId: 'plaintext' }]) {
      assert.equal(resolves('ctrl+up', state), 'scrollLineUp'); assert.equal(resolves('ctrl+down', state), 'scrollLineDown'); assert.equal(resolves('ctrl+m', state), 'rocketbrain.desktop.scrollToCenter');
      assert.equal(resolves('ctrl+l', state), 'editor.action.nextMatchFindAction'); assert.equal(resolves('ctrl+shift+l', state), 'editor.action.previousMatchFindAction');
      assert.equal(resolves('alt+pageup', state), 'rocketbrain.desktop.focusMainToolbar'); assert.equal(resolves('alt+pagedown', state), 'rocketbrain.desktop.focusStatusBar');
      assert.equal(resolves('alt+shift+g', state), 'cursorEnd'); assert.equal(resolves('alt+shift+g', { ...state, editorHasSelection: true }), 'editor.action.insertCursorAtEndOfEachLineSelected');
      assert.equal(resolves('alt+5', state), 'workbench.view.extension.rocketbrain-java-debug');
    }
    // A caret is cloned while Ctrl is pressed twice, and the suggestions keep their keys.
    assert.equal(resolves('ctrl+down', { ...java, 'rocketbrain.editor.cloneCaret': true }), 'editor.action.insertCursorBelow'); assert.notEqual(resolves('ctrl+down', { ...java, suggestWidgetVisible: true }), 'scrollLineDown');
    // The only row of a list stays chosen; with more rows, with none chosen and without a list the keys are what they were.
    // The row of lists above has no condition here, so this asks as Code OSS does: the last row that fits has the key.
    const list = { suggestWidgetVisible: true, suggestWidgetHasFocusedSuggestion: true }, last = (chord, state) => bindings.filter(item => item.keybinding.label === chord && matchesWhen(item.when?.serialize(), state)).at(-1)?.command;
    for (const key of ['up', 'down', 'pageup', 'pagedown']) {
      for (const state of [java, sql, console]) { assert.equal(last(key, { ...state, ...list }), 'noop', key); for (const more of [{ suggestWidgetMultipleSuggestions: true }, { suggestWidgetHasFocusedSuggestion: false }, { suggestWidgetVisible: false }, { editorLangId: 'plaintext' }, { editorFocus: false, editorTextFocus: false }]) assert.notEqual(last(key, { ...state, ...list, ...more }), 'noop', `${key} ${JSON.stringify(more)}`); }
    }
    assert.equal(resolves('ctrl+enter', java), 'rocketbrain.desktop.splitLine'); assert.equal(resolves('ctrl+enter', { ...java, editorReadonly: true }), undefined);
    for (const language of ['sql', 'rocketbrain-http', 'rocketbrain-sqlite', 'duckdb-sql']) assert.notEqual(resolves('ctrl+enter', { ...sql, editorLangId: language }), 'rocketbrain.desktop.splitLine', language);
    // Smart Keys of Java and SQL; a list, a template or a word that is being composed keeps its keys.
    for (const [key, command] of [['enter', 'enter'], ['tab', 'tab'], ['backspace', 'backspace'], ['end', 'end']]) {
      for (const state of [java, sql]) assert.equal(resolves(key, state), `rocketbrain.desktop.smart.${command}`);
      for (const more of [{ editorLangId: 'plaintext' }, { editorReadonly: true }, { suggestWidgetVisible: true }, { inSnippetMode: true }, { isComposing: true }, { renameInputVisible: true }, { editorTextFocus: false }]) assert.notEqual(resolves(key, { ...java, ...more }), `rocketbrain.desktop.smart.${command}`, `${key} ${JSON.stringify(more)}`);
    }
    assert.equal(resolves('f4', java), 'rocketbrain.editor.jumpToSource'); assert.notEqual(resolves('f4', sql), 'rocketbrain.editor.jumpToSource');
    assert.equal(resolves('ctrl+shift+f8', java), 'rocketbrain.desktop.debug.breakpointHere'); assert.equal(resolves('ctrl+shift+\\', java), 'rocketbrain.desktop.goToEndpoint'); assert.equal(resolves('alt+2', java), 'rocketbrain.desktop.focusBookmarksToolWindow'); assert.equal(resolves('alt+2', sql), undefined);
    for (const state of [sql, console]) {
      assert.equal(resolves('ctrl+shift+q', state), 'rocketbrain.db.files.newConsole'); assert.equal(resolves('ctrl+alt+shift+q', state), 'rocketbrain.desktop.newQueryFile');
      assert.equal(resolves('ctrl+alt+shift+s', state), 'rocketbrain.desktop.dataSourcesDialog'); assert.equal(resolves('ctrl+shift+s', state), 'rocketbrain.db.files.copyItem');
    }
    // The key names the editor, so that the console belongs to the data source of the one in front.
    assert.equal(bindings.find(item => item.command === 'rocketbrain.db.files.newConsole' && item.commandArgs)?.commandArgs, 'editor');
    assert.equal(resolves('ctrl+shift+f10', console), 'rocketbrain.db.files.pickSourceConsole'); assert.equal(resolves('ctrl+shift+f10', sql), 'rocketbrain.sql.runContextConfiguration');
  }
});

test('a key that stands in a row of the main menu is bound', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainTitlebarMenu.ts'), 'utf8');
  const words = { 'back slash': '\\', slash: '/', 'back quote': '`', minus: '-', equals: '=', period: '.', comma: ',', semicolon: ';', quote: "'", 'open bracket': '[', 'close bracket': ']', 'numpad +': 'numpad_add', 'numpad -': 'numpad_subtract', 'numpad *': 'numpad_multiply' }, order = ['ctrl', 'shift', 'alt'];
  const chord = text => { const parts = text.toLowerCase().split(/\+(?!$)/u), key = parts.pop(); return [...parts.sort((a, b) => order.indexOf(a) - order.indexOf(b)), key].join('+'); };
  const written = text => text.split(', ').map(part => { const [, held, key] = /^((?:(?:Ctrl|Alt|Shift)\+)*)(.*)$/u.exec(part); return chord(held + (words[key.toLowerCase()] ?? key)); });
  // These come with the editor of Code OSS and are kept (sharedNativeCommands), or are written as one of several.
  const native = new Set(['undo', 'tab', 'outdent', 'editor.action.selectAll', 'editor.action.inlineSuggest.commit', 'editor.action.nextSelectionMatchFindAction', 'editor.action.previousSelectionMatchFindAction']), missing = [];
  for (const [mode, other, name] of [['intellij', 'datagrip', 'intellijMainMenuSpec'], ['datagrip', 'intellij', 'datagripMainMenuSpec']]) {
    const line = source.split(/\r?\n/u).find(item => item.startsWith(`export const ${name}`)), spec = JSON.parse(line.slice(line.indexOf('= [') + 2).replace(/;\s*$/u, ''));
    const keys = new Set(newBindings.filter(([, , when]) => !(when ?? '').split(' || ').every(part => part.includes(`workspaceMode == ${other}`))).map(([key]) => key.split(' ').map(chord).join(' ')));
    const walk = (rows, at) => { for (const row of rows) { if (typeof row === 'string') continue; const place = [...at, row.t]; if (row.s) walk(row.s, place); if (row.k && row.c && !native.has(row.c)) { const wanted = written(row.k).join(' '); if (!keys.has(wanted) && ![...keys].some(key => key.startsWith(`${wanted} `))) missing.push(`${mode}: ${place.join(' > ')} ${row.k}`); } } };
    for (const menu of spec) walk(menu.items, [menu.title]);
  }
  assert.deepEqual(missing, []);
});

test('a row of View > Tool Windows with a digit runs what its key runs', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainTitlebarMenu.ts'), 'utf8');
  for (const [mode, count] of [['intellij', 9], ['datagrip', 9]]) {
    const line = source.split(/\r?\n/u).find(item => item.startsWith(`export const ${mode}MainMenuSpec`)), spec = JSON.parse(line.slice(line.indexOf('= [') + 2).replace(/;\s*$/u, ''));
    const rows = spec.find(menu => menu.title === 'View').items.find(row => row.t === 'Tool Windows').s.filter(row => row.c && /^Alt\+\d$/u.test(row.k ?? '')); assert.equal(rows.length, count, mode);
    for (const row of rows) assert.ok(newBindings.some(([key, command, when]) => key === row.k.toLowerCase() && command === row.c && (!when?.includes('workspaceMode == ') || when.includes(`workspaceMode == ${mode}`))), `${mode}: ${row.t}`);
  }
});

test('Project Enter, Shift+Enter and Space resolve through the native desktop keymap', () => {
  const matches = (clause, state) => !clause || clause.split(' && ').every(term => {
    const equality = /^([\w.]+) == ([\w.]+)$/.exec(term);
    if (equality) return state[equality[1]] === equality[2];
    if (term.startsWith('!')) return !state[term.slice(1)];
    return Boolean(state[term]);
  });
  const file = {
    'rocketbrain.workspaceMode': 'intellij', focusedView: 'rocketbrain.project',
    listFocus: true, editorTextFocus: false, inputFocus: false,
    inQuickInput: false, inQuickOpen: false, terminalFocus: false,
    'rocketbrain.project.fileSelected': true,
    'rocketbrain.project.specialFileSelected': false,
    'rocketbrain.project.directorySelected': false,
    'rocketbrain.project.specialFolderSelected': false,
    'rocketbrain.project.specialConsoleSelected': false,
    'rocketbrain.project.groupTabs': 'false',
    isWorkspaceTrusted: true,
  };
  for (const compiled of [false, true]) {
    const bindings = evaluateProfile(compiled, true);
    const resolved = (keyName, state) => bindings
      .filter(item => item.keybinding.label === keyName && matches(item.when?.serialize(), state))
      .sort((left, right) => (right.weight1 ?? 0) - (left.weight1 ?? 0))[0]?.command;
    const projectEnter = bindings.filter(item => item.keybinding.label === 'enter' &&
      item.command === 'rocketbrain.project.openSelected');
    assert.equal(projectEnter.length, 1, 'filtered extension contribution must be replaced once');
    assert.equal(projectEnter[0].extensionId, null);
    assert.equal(projectEnter[0].weight1, 101);
    assert.equal(resolved('enter', file), 'rocketbrain.project.openSelected');
    assert.equal(resolved('shift+enter', file), 'rocketbrain.project.openInRightSplit');
    assert.equal(resolved('space', file), 'rocketbrain.project.preview');
    const special = { ...file, 'rocketbrain.project.fileSelected': false,
      'rocketbrain.project.specialFileSelected': true };
    assert.equal(resolved('enter', special), 'rocketbrain.project.openSpecial');
    assert.equal(resolved('shift+enter', special), 'rocketbrain.project.openSpecialRight');
    assert.equal(resolved('space', special), 'rocketbrain.project.previewSpecial');
    assert.equal(resolved('alt+left', file), 'rocketbrain.project.previousView');
    assert.equal(resolved('alt+right', file), 'rocketbrain.project.nextView');
    assert.equal(resolved('alt+down', file), 'rocketbrain.desktop.showProjectViewList');
    const directory = { ...file, 'rocketbrain.project.fileSelected': false,
      'rocketbrain.project.directorySelected': true };
    assert.equal(resolved('alt+insert', directory), 'rocketbrain.project.newItem');
    for (const row of [file, directory]) for (const [key, command] of [['shift+f6', 'rename'], ['delete', 'delete'], ['f6', 'moveSelected'], ['f5', 'copySelected'],
      ['ctrl+x', 'cutFiles'], ['ctrl+c', 'copyFiles'], ['ctrl+v', 'pasteFiles'], ['ctrl+alt+f12', 'openPathPopup']]) {
      assert.equal(resolved(key, row), 'rocketbrain.project.' + command);
      assert.notEqual(resolved(key, { ...row, inputFocus: true }), 'rocketbrain.project.' + command);
    }
    const specialFolder = { ...directory, 'rocketbrain.project.directorySelected': false,
      'rocketbrain.project.specialFolderSelected': true };
    assert.equal(resolved('alt+insert', specialFolder), 'rocketbrain.project.newSpecial');
    const specialConsole = { ...special, 'rocketbrain.project.specialConsoleSelected': true };
    assert.equal(resolved('shift+f6', specialConsole), 'rocketbrain.project.renameSpecialConsole');
    assert.equal(resolved('delete', specialConsole), 'rocketbrain.project.deleteSpecialConsole');
    assert.equal(resolved('alt+left', { ...file, 'rocketbrain.project.groupTabs': 'true' }), 'rocketbrain.project.previousView');
    for (const state of [
      { ...file, focusedView: 'rocketbrain.gradleProjects' },
      { ...file, inputFocus: true },
      { ...file, 'rocketbrain.workspaceMode': 'datagrip' },
      { ...file, 'rocketbrain.project.fileSelected': false },
    ]) assert.notEqual(resolved('enter', state), 'rocketbrain.project.openSelected');
  }
});

test('Java Implement and Override use the IntelliJ Windows keys only in a writable Java editor', () => {
  for (const compiled of [false, true]) {
    const rules = evaluateProfile(compiled);
    for (const [key, command] of [['ctrl+i', 'rocketbrain.java.implementMethods'],
      ['ctrl+o', 'rocketbrain.java.overrideMethods']]) {
      const rows = rules.filter(row => row[0] === key && row[1] === command);
      assert.equal(rows.length, 1);
      assert.match(rows[0][2], /rocketbrain.workspaceMode == intellij.*editorLangId == java.*!editorReadonly.*isWorkspaceTrusted/);
      assert.match(rows[0][2], /workspaceFolderCount > 0/);
    }
  }
});

test('Alt+F1 opens Select In from the editor and from Structure, one command for each place', () => {
  for (const compiled of [false, true]) {
    const rows = evaluateProfile(compiled).filter(([key, command]) => key === 'alt+f1' && command === 'rocketbrain.desktop.structure.selectIn');
    assert.equal(rows.length, 1);
    assert.match(rows[0][2], /listFocus.*!editorTextFocus.*focusedView == outline/); assert.doesNotMatch(rows[0][2], /rocketbrain.workspaceMode/);
    for (const [, command, when] of evaluateProfile(compiled).filter(([key]) => key === 'alt+f1')) if (command !== 'rocketbrain.desktop.structure.selectIn') assert.match(when, /editorTextFocus && !listFocus|focusedView == rocketbrain\.(?:project|databases|dbFiles)|rocketbrain\.project/, command + ' has another place');
  }
});

test('Alt+Home focuses the Navigation Bar of both modes in source and compiled Windows profiles', () => {
  for (const compiled of [false, true]) {
    const rows = evaluateProfile(compiled).filter(([key, command]) =>
      key === 'alt+home' && command === 'rocketbrain.desktop.focusNavigationBar');
    assert.equal(rows.length, 1);
    assert.doesNotMatch(rows[0][2], /rocketbrain.workspaceMode/);
    assert.match(rows[0][2], /!inQuickInput/);
  }
});

// The twins the terminal gets for keys the original terminals leave to the IDE (keyboard-defaults.cjs, terminalIdeKeys).
const inTerminal = row => (row[2] ?? '').startsWith('!inQuickOpen && terminalFocus');

test('File and Symbol shortcuts preserve their action tabs in source and compiled profiles', () => {
  for (const compiled of [false, true]) {
    const routes = evaluateProfile(compiled).filter(row =>
      row[1] === 'rocketbrain.desktop.searchEverywhereDialog' && !inTerminal(row));
    // DataGrip's Ctrl+N opens Search Everywhere on Database; both originals open Text from Ctrl+Shift+Alt+E.
    // Go to Symbol opens the Symbols tab in both modes, in the Database mode from a SQL editor too.
    assert.deepEqual(routes.map(row => [row[0], JSON.parse(row[3]).tab]),
      [['ctrl+shift+n', 'files'], ['ctrl+alt+shift+n', 'symbols'], ['ctrl+alt+shift+n', 'symbols'], ['ctrl+n', 'database'], ['ctrl+alt+shift+e', 'text']]);
    assert.match(routes[3][2], /rocketbrain.workspaceMode == datagrip/);
    assert.match(routes[2][2], /rocketbrain.workspaceMode == datagrip/);
    assert.doesNotMatch(routes[2][2], /editorLangId/);
    assert.match(routes[1][2], /rocketbrain.workspaceMode == intellij/);
  }
});

test('native completion Tab binding survives the desktop keymap filter', () => {
  for (const compiled of [false,true]) {
    const matches=evaluateProfile(compiled).filter(([key,command]) =>
      key === 'tab' && command === 'rocketbrain.java.acceptSuggestionByTab');
    assert.equal(matches.length,1);
  }
});

// The installed 0.279.0 left Tab out of Emmet: Code OSS binds Tab to its Emmet editor action, which the filter dropped.
test('Emmet\'s Tab binding survives the desktop keymap filter with its setting condition', () => {
  for (const compiled of [false, true]) {
    const matches = evaluateProfile(compiled, true).filter(item => item.keybinding.label === 'tab' && item.command === 'editor.emmet.action.expandAbbreviation');
    assert.equal(matches.length, 1);
    assert.match(matches[0].when.serialize(), /config\.emmet\.triggerExpansionOnTab/);
  }
});

test('the native modal Escape route retains its focus conditions and priority', () => {
  const native = [
    rule('escape', 'workbench.action.closeModalEditor', null, 'editorPartModal && !editorFocus && !listFocus', 210),
    rule('escape', 'workbench.action.closeModalEditor', null, 'editorPartModal && editorFocus', 99),
    rule('escape', 'workbench.action.closeModalEditor', null, 'editorPartModal && listFocus && !treeFindOpen', 201),
  ];
  for (const compiled of [false, true]) {
    const found = evaluateProfile(compiled, true, native).filter(row => row.command === 'workbench.action.closeModalEditor');
    assert.deepEqual(Array.from(found), native);
  }
});

test('Ctrl+B resolves to one declaration route per editor context in both desktop profiles', () => {
  for (const compiled of [false, true]) {
    const bindings = evaluateProfile(compiled).filter(row => row[0] === 'ctrl+b');
    const generic = bindings.find(row => row[1] === 'editor.action.revealDefinition');
    const language = bindings.find(row => row[1] === 'rocketbrain.goToDeclarationOrUsages');
    assert.ok(generic && language);
    assert.match(generic[2], /!\(isWorkspaceTrusted && \(editorLangId == java \|\| editorLangId == sql\)\)/);
    assert.match(language[2], /editorTextFocus.*!listFocus.*\(editorLangId == java \|\| editorLangId == sql\)/);
    assert.match(language[2], /isWorkspaceTrusted.*\(editorHasDefinitionProvider \|\| editorHasReferenceProvider\)/);
    const base = {
      editorTextFocus: true, listFocus: false, webviewId: 'text',
      rocketbrain: { results: 'rocketbrain.results' },
      inQuickOpen: false, inQuickInput: false, renameInputVisible: false,
      suggestWidgetVisible: false, codeActionMenuVisible: false,
      isWorkspaceTrusted: true, editorLangId: 'java',
      editorHasDefinitionProvider: true, editorHasReferenceProvider: true,
      java: 'java', sql: 'sql'
    };
    const active = changes => [generic, language].filter(row =>
      vm.runInNewContext(row[2], { ...base, ...changes })).map(row => row[1]);
    for (const editorLangId of ['java', 'sql']) {
      assert.deepEqual(active({ editorLangId }), ['rocketbrain.goToDeclarationOrUsages']);
      assert.deepEqual(active({ editorLangId, editorHasDefinitionProvider: false }),
        ['rocketbrain.goToDeclarationOrUsages']);
    }
    assert.deepEqual(active({ editorLangId: 'kotlin' }), ['editor.action.revealDefinition']);
    assert.deepEqual(active({ isWorkspaceTrusted: false }), ['editor.action.revealDefinition']);
    assert.deepEqual(active({ editorHasDefinitionProvider: false, editorHasReferenceProvider: false }), []);
    assert.deepEqual(active({ editorTextFocus: false, listFocus: true }), []);
    for (const command of ['rocketbrain.db.tree.goToDdl', 'rocketbrain.schemaCatalog.openFocused']) {
      const row = bindings.find(item => item[1] === command);
      assert.match(row?.[2] || '', /listFocus && !editorTextFocus/);
    }
  }
});

test('IDEA Find tool keys target its results view without stealing DataGrip F4 and refresh', () => {
  const bindings = evaluateProfile(false);
  const binding = (key, command) => bindings.find(row => row[0] === key && row[1] === command);
  assert.match(binding('alt+3', 'workbench.view.extension.rocketbrain-find-panel')[2],
    /rocketbrain.workspaceMode == intellij/);
  assert.equal(bindings.some(row => row[0] === 'alt+3' && row[1] === 'workbench.view.search'), false);
  assert.ok(bindings.some(row => row[0] === 'alt+3' && row[1] === 'workbench.view.extension.rocketbrain-find-panel' && /rocketbrain.workspaceMode == datagrip/.test(row[2])));
  assert.match(binding('ctrl+f5', 'rocketbrain.desktop.findWindow.rerun')[2],
    /focusedView == rocketbrain.java.findResults/);
  assert.match(binding('ctrl+alt+down', 'rocketbrain.desktop.findWindow.next')[2], /view\.rocketbrain\.java\.findResults\.visible/);
  assert.match(binding('ctrl+shift+f', 'rocketbrain.project.findInFiles')[2], /focusedView == rocketbrain.project/);
  assert.ok(binding('f4', 'rocketbrain.connections.openFocusedDatabaseObject'));
  assert.ok(binding('ctrl+f5', 'rocketbrain.db.explorer.refresh'));
});

test('Reload All from Disk uses Ctrl+Alt+Y in both modes, as IntelliJ IDEA and DataGrip do', () => {
  const home = { 'rocketbrain.workspaceMode': 'intellij', inQuickOpen: false,
    terminalFocus: false, inputFocus: false, editorTextFocus: false };
  for (const compiled of [false, true]) {
    const bindings = evaluateProfile(compiled, true);
    assert.equal(resolveProfileKey(bindings, 'ctrl+alt+y', home),
      'rocketbrain.desktop.homeReloadAllFromDisk');
    assert.equal(resolveProfileKey(bindings, 'ctrl+alt+y', { ...home,
      'rocketbrain.workspaceMode': 'datagrip' }), 'rocketbrain.desktop.homeReloadAllFromDisk');
    assert.equal(resolveProfileKey(bindings, 'ctrl+alt+y', { ...home, inQuickOpen: true }), undefined);
  }
});

test('Alt+Shift+C does not open the generic recent-changes picker in empty Home', () => {
  const state = { inQuickOpen: false, inQuickInput: false, terminalFocus: false,
    inputFocus: false, editorTextFocus: false, workspaceFolderCount: 0 };
  for (const compiled of [false, true]) {
    const bindings = evaluateProfile(compiled, true);
    assert.notEqual(resolveProfileKey(bindings, 'alt+shift+c', state),
      'rocketbrain.desktop.recentChanges');
    assert.equal(resolveProfileKey(bindings, 'alt+shift+c', { ...state, workspaceFolderCount: 1 }),
      'rocketbrain.desktop.recentChanges');
  }
});

test('Find and Replace in Files keys open the owned dialog in both workspace modes', () => {
  for (const compiled of [false, true]) {
    const bindings = evaluateProfile(compiled);
    for (const [key, dialogCommand, hostCommand] of [
      ['ctrl+shift+f', 'rocketbrain.desktop.findInFilesDialog', 'workbench.action.findInFiles'],
      ['ctrl+shift+r', 'rocketbrain.desktop.replaceInFilesDialog', 'workbench.action.replaceInFiles'],
    ]) {
      const idea = bindings.filter(row => row[0] === key && row[1] === dialogCommand && !inTerminal(row) &&
        row[2].includes('rocketbrain.workspaceMode == intellij'));
      const dataGrip = bindings.filter(row => row[0] === key && row[1] === dialogCommand && !inTerminal(row) &&
        row[2].includes('rocketbrain.workspaceMode == datagrip'));
      assert.equal(idea.length, 1);
      assert.equal(dataGrip.length, 1);
      assert.match(idea[0][2], /rocketbrain.workspaceMode == intellij/);
      assert.match(dataGrip[0][2], /rocketbrain.workspaceMode == datagrip/);
      assert.equal(bindings.some(row => row[0] === key && row[1] === hostCommand), false);
    }
  }
});

test('the keys of a MySQL or MariaDB source go by its own row, not by the source in front', () => {
  const tree = { 'rocketbrain.workspaceMode': 'datagrip', focusedView: 'rocketbrain.databases', listFocus: true, isWorkspaceTrusted: true, workspaceFolderCount: 1,
    'rocketbrain.hasDatabaseProfiles': true, 'rocketbrain.databaseTreePlace': '' };
  const source = { ...tree, 'rocketbrain.connections.sourceSelected': true, 'rocketbrain.db.explorer.consoleSourceSelected': true }, mysql = { ...source, 'rocketbrain.db.explorer.profileSelected': true };
  const states = {
    'kept, nothing connected': { ...mysql, 'rocketbrain.databaseSourceKnown': true },
    'never read, another one in front': { ...mysql, 'rocketbrain.mysqlConnected': true },
    'SQLite, MySQL in front': { ...source, 'rocketbrain.db.explorer.sqliteSourcesSelected': true, 'rocketbrain.databaseSourceKnown': true, 'rocketbrain.mysqlConnected': true },
    'SQLite after Forget': { ...source, 'rocketbrain.db.explorer.sqliteSourcesSelected': true },
    'SQLite and schema': { ...source, 'rocketbrain.db.explorer.sqliteSourcesSelected': false },
    'a row of a kept source': { ...tree, 'rocketbrain.databaseTreePlace': 'mysql.table', 'rocketbrain.databaseSourceKnown': true },
    'a gray schema of a kept source': { ...tree, 'rocketbrain.databaseSourceKnown': true },
    'no row, a source in front': { ...tree, 'rocketbrain.mysqlConnected': true }
  };
  const refresh = 'db.explorer.refresh', force = 'db.explorer.forceRefresh', copy = 'db.explorer.copyDdl';
  for (const compiled of [false, true]) {
    const bindings = evaluateProfile(compiled, true), pressed = state => ['ctrl+f5', 'ctrl+shift+f5', 'ctrl+alt+shift+g', 'ctrl+shift+c'].map(chord => resolveProfileKey(bindings, chord, state)?.replace('rocketbrain.', ''));
    assert.deepEqual(Object.fromEntries(Object.entries(states).map(([name, state]) => [name, pressed(state)])), {
      'kept, nothing connected': [refresh, force, copy, copy],
      'never read, another one in front': [refresh, force, undefined, undefined],
      'SQLite, MySQL in front': [refresh, force, undefined, undefined],
      'SQLite after Forget': [refresh, force, undefined, undefined],
      'SQLite and schema': [refresh, undefined, undefined, undefined],
      'a row of a kept source': ['db.tree.refresh', force, 'db.tree.copyDdl', 'db.tree.copyDdl'],
      'a gray schema of a kept source': [refresh, undefined, undefined, undefined],
      'no row, a source in front': [undefined, undefined, undefined, undefined]
    });
  }
});

test('test and Database Explorer keys use separate mode, focus, and selection guards', () => {
  const bindings = evaluateProfile(false);
  const find = (key, command) => bindings.find(row => row[0] === key && row[1] === command)?.[2] || '';
  // Runs the test or the main method at the caret, also while another program runs.
  assert.match(find('ctrl+shift+f10', 'rocketbrain.java.runContextConfiguration'),
    /intellij.*editorTextFocus.*editorLangId == java/);
  assert.doesNotMatch(find('ctrl+shift+f10', 'rocketbrain.java.runContextConfiguration'), /inDebugMode/);
  // Run Current File of a SQL file from its editor or its Files row; the Files key works on the selected row.
  const sqlRuns = bindings.filter(row => row[0] === 'ctrl+shift+f10' && row[1] === 'rocketbrain.sql.runContextConfiguration');
  assert.equal(sqlRuns.length, 2);
  assert.match(sqlRuns[0][2], /datagrip.*!rocketbrain\.profileConsole && editorLangId == sql/);
  assert.match(sqlRuns[1][2], /datagrip.*focusedView == rocketbrain\.dbFiles && rocketbrain\.dbFiles\.fileSelected/);
  assert.deepEqual(JSON.parse(sqlRuns[1][3]), { files: true });
  assert.match(find('ctrl+shift+f10', 'rocketbrain.connections.selectSourceConsole'),
    /datagrip.*focusedView == rocketbrain.connections.*sourceSelected/);
  for (const [key, command, ...more] of [
    ['ctrl+shift+c', 'rocketbrain.db.explorer.copyDdl', 'databaseSourceKnown'],
    ['ctrl+alt+shift+g', 'rocketbrain.db.explorer.copyDdl', 'databaseSourceKnown'],
    ['ctrl+shift+f5', 'rocketbrain.db.explorer.forceRefresh']
  ]) {
    const when = find(key, command);
    for (const clause of ['datagrip', 'listFocus', 'focusedView == rocketbrain.databases', 'profileSelected', ...more]) {
      assert.ok(when.includes(clause), `${key} lacks ${clause}`);
    }
  }
  assert.match(find('ctrl+d', 'rocketbrain.connections.duplicateSelectedSource'),
    /datagrip.*listFocus.*focusedView == rocketbrain.databases.*sourceSelected/);
  assert.match(find('ctrl+d', 'editor.action.duplicateSelection'), /editorTextFocus/);
  // Shift+F6 renames the data source on its own row only; rows inside it rename their objects.
  assert.match(find('shift+f6', 'rocketbrain.connections.renameSelectedSource'),
    /datagrip.*listFocus.*focusedView == rocketbrain.databases.*consoleSourceSelected/);
  assert.match(find('shift+f6', 'rocketbrain.db.tree.rename'), /databaseTreePlace =~/);
});

test('Search Everywhere direct action key has an activatable extension command', () => {
  const manifest = require('../package.json');
  assert.ok(manifest.activationEvents.includes('onCommand:rocketbrain.findAction'));
  assert.ok(manifest.contributes.commands.some(row => row.command === 'rocketbrain.findAction'));
  const bindings = evaluateProfile(false);
  const action = bindings.find(row => row[0] === 'ctrl+shift+a' && row[1] === 'rocketbrain.findAction');
  assert.match(action?.[2] ?? '', /!inQuickOpen.*!terminalFocus/);
});

test('Ctrl+B declaration route activates before other extension tools finish loading', () => {
  const manifest = require('../package.json');
  assert.ok(manifest.activationEvents.includes('onCommand:rocketbrain.goToDeclarationOrUsages'));
  const row = manifest.contributes.commands.find(item => item.command === 'rocketbrain.goToDeclarationOrUsages');
  assert.ok(row);
  // The row of the Navigate menu is off where the command would do nothing: without an editor, and in other languages.
  const isOn = state => matchesWhen(row.enablement, { isWorkspaceTrusted: true, ...state });
  assert.deepEqual([isOn({ editorLangId: 'java' }), isOn({ editorLangId: 'sql' }), isOn({}), isOn({ editorLangId: 'json' }), isOn({ editorLangId: 'java', isWorkspaceTrusted: false })], [true, true, false, false, false]);
});

// Generate has rows of its own in a pom.xml (docs/desktop-05770-build-files.md).
test('Alt+Insert generates elements in a pom.xml and members in a Java file, in the mode for Java alone', () => {
  const state = { 'rocketbrain.workspaceMode': 'intellij', editorTextFocus: true, textInputFocus: true, resourceScheme: 'file', editorLangId: 'xml', resourceFilename: 'pom.xml', isWorkspaceTrusted: true };
  const holds = (clause, keys) => vm.runInNewContext(clause.replace(/([\w.]+) (==|!=) ([\w.]+)|(?<![\w.])[a-zA-Z][\w.]*/gu, (whole, name, sign, value) => name ? `(keys[${JSON.stringify(name)}] ${sign}= ${JSON.stringify(value)})` : `Boolean(keys[${JSON.stringify(whole)}])`), { keys, Boolean });
  const runs = keys => evaluateProfile(false).filter(([key, command, when]) => key === 'alt+insert' && command.startsWith('rocketbrain.java.') && holds(when, { ...state, ...keys })).map(([, command]) => command);
  assert.deepEqual(runs(), ['rocketbrain.java.generateInPom']); assert.deepEqual(runs({ editorLangId: 'java', resourceFilename: 'A.java' }), ['rocketbrain.java.generateMembers']);
  for (const keys of [{ resourceFilename: 'web.xml' }, { isWorkspaceTrusted: false }, { editorReadonly: true }, { 'rocketbrain.workspaceMode': 'datagrip' }, { suggestWidgetVisible: true }]) assert.deepEqual(runs(keys), [], JSON.stringify(keys));
});

// The New popup of DataGrip 2026.3 (docs/desktop-04730-explorer-new-popup.md).
test('DataGrip Explorer Alt+Insert opens node-aware New, while SQL editor keeps Generate', () => {
  const bindings = evaluateProfile(false);
  const explorer = bindings.find(row => row[0] === 'alt+insert' &&
    row[1] === 'rocketbrain.desktop.databaseNew');
  assert.match(explorer?.[2] ?? '', /focusedView == rocketbrain\.databases/);
  assert.ok(bindings.some(row => row[0] === 'alt+insert' &&
    row[1] === 'rocketbrain.database.generate' && row[3] === '"editor"'));
  assert.ok(!bindings.some(row => row[0] === 'alt+insert' &&
    row[1] === 'rocketbrain.database.generate' && row[3] === '"explorer"'));
});

test('Alt+Backtick reaches the native VCS Operations popup before a Git repository exists', () => {
  const rows = evaluateProfile(false).filter(row => row[0] === 'alt+`');
  assert.deepEqual(rows.map(row => row[1]), ['rocketbrain.desktop.vcsOperationsPopup']);
  assert.match(rows[0][2], /rocketbrain.workspaceMode == datagrip.*workspaceFolderCount > 0.*rocketbrain.workspaceMode == intellij/);
  assert.doesNotMatch(rows[0][2], /gitOpenRepositoryCount/);
  const command = require('../package.json').contributes.commands.find(item =>
    item.command === 'rocketbrain.desktop.vcsOperationsPopup');
  assert.match(command.enablement, /rocketbrain.workspaceMode == datagrip.*workspaceFolderCount > 0.*rocketbrain.workspaceMode == intellij/);
  const enable = require('../package.json').contributes.commands.find(item =>
    item.command === 'rocketbrain.desktop.enableVersionControlIntegration');
  assert.match(enable.enablement, /workspaceFolderCount > 0/);
});

test('DataGrip DDL keys use source and table scope observed in Database Explorer', () => {
  const bindings = evaluateProfile(false);
  const copy = bindings.find(row => row[0] === 'ctrl+alt+shift+g' &&
    row[1] === 'rocketbrain.db.explorer.copyDdl');
  const console = bindings.find(row => row[0] === 'ctrl+alt+shift+b' &&
    row[1] === 'rocketbrain.db.tree.ddlToConsole');
  assert.match(copy?.[2] ?? '', /rocketbrain\.db\.explorer\.profileSelected/);
  assert.match(console?.[2] ?? '', /rocketbrain\.databaseTreePlace/);
  assert.doesNotMatch(console?.[2] ?? '', /rocketbrain\.connections\.sourceSelected/);
});

test('IntelliJ Java Ctrl+Shift+I uses Quick Definition in an editor', () => {
  const manifest = require('../package.json');
  assert.ok(manifest.activationEvents.includes('onCommand:rocketbrain.editor.quickDefinition'));
  assert.ok(manifest.contributes.commands.some(row => row.command === 'rocketbrain.editor.quickDefinition'));
  const binding = evaluateProfile(false).find(row => row[0] === 'ctrl+shift+i' &&
    row[1] === 'rocketbrain.editor.quickDefinition');
  assert.match(binding?.[2] ?? '', /editorTextFocus.*rocketbrain.workspaceMode == intellij.*editorLangId == java.*isWorkspaceTrusted/);
});

test('DataGrip SQL Ctrl+Shift+I opens Quick Definition without taking the IntelliJ binding', () => {
  const manifest = require('../package.json');
  assert.ok(manifest.activationEvents.includes('onCommand:rocketbrain.sql.quickDefinition'));
  assert.ok(manifest.contributes.commands.some(row => row.command === 'rocketbrain.sql.quickDefinition'));
  for (const compiled of [false, true]) {
    const bindings = evaluateProfile(compiled);
    const sql = bindings.find(row => row[0] === 'ctrl+shift+i' &&
      row[1] === 'rocketbrain.sql.quickDefinition');
    assert.match(sql?.[2] ?? '', /editorLangId == sql.*rocketbrain.workspaceMode == datagrip/);
    const java = bindings.find(row => row[0] === 'ctrl+shift+i' &&
      row[1] === 'rocketbrain.editor.quickDefinition');
    assert.match(java?.[2] ?? '', /rocketbrain.workspaceMode == intellij.*editorLangId == java/);
  }
});

test('DataGrip SQL Ctrl+Shift+P requests Type Info only in its trusted SQL editor', () => {
  const manifest = require('../package.json');
  assert.ok(manifest.activationEvents.includes('onCommand:rocketbrain.sql.typeInfo'));
  assert.ok(manifest.contributes.commands.some(row => row.command === 'rocketbrain.sql.typeInfo'));
  for (const compiled of [false, true]) {
    const bindings = evaluateProfile(compiled);
    const row = bindings.find(item => item[0] === 'ctrl+shift+p' &&
      item[1] === 'rocketbrain.sql.typeInfo');
    assert.match(row?.[2] ?? '', /editorTextFocus.*isWorkspaceTrusted.*editorLangId == sql.*rocketbrain.workspaceMode == datagrip/u);
  }
});

test('IntelliJ Ctrl+Alt+C introduces a Java constant only in an editable workspace, also without a selection', () => {
  const manifest = require('../package.json');
  assert.ok(manifest.activationEvents.includes('onCommand:rocketbrain.java.extractConstant'));
  assert.ok(manifest.contributes.commands.some(row => row.command === 'rocketbrain.java.extractConstant'));
  for (const compiled of [false, true]) {
    const bindings = evaluateProfile(compiled);
    const rows = bindings.filter(row => row[0] === 'ctrl+alt+c');
    assert.equal(rows.length, 1);
    assert.equal(rows[0][1], 'rocketbrain.java.extractConstant');
    for (const clause of ['editorTextFocus', 'rocketbrain.workspaceMode == intellij',
      'editorLangId == java', '!editorReadonly', 'isWorkspaceTrusted',
      '!editorHasMultipleSelections', 'workspaceFolderCount > 0']) {
      assert.ok(rows[0][2].includes(clause), `Extract Constant lacks ${clause}`);
    }
    assert.doesNotMatch(rows[0][2], /editorHasSelection/, 'without a selection the expression is asked for');
  }
});

test('word navigation overrides the pinned native binding only in its product editor', () => {
  const cases = [
    ['ctrl+left', 'cursorWordStartLeft', 'cursorWordLeft', 'intellij'],
    ['ctrl+shift+left', 'cursorWordStartLeftSelect', 'cursorWordLeftSelect', 'intellij'],
  ];
  for (const compiled of [false, true]) {
    const defaults = evaluateProfile(compiled, true);
    for (const [keybinding, expected, native, mode] of cases) {
      const sameKey = defaults.filter(item => item.keybinding.label === keybinding);
      const override = sameKey.find(item => item.command === expected);
      const retained = sameKey.find(item => item.command === native);
      assert.ok(override, `${keybinding} is missing ${expected}`);
      assert.ok(retained, `${keybinding} removed ${native} from other inputs`);
      assert.equal(override.weight1, 101, `${keybinding} must outrank EditorContrib`);
      assert.equal(retained.weight1, 100, `${keybinding} native priority changed`);
      for (const clause of ['editorTextFocus', '!listFocus', '!inQuickInput', '!renameInputVisible',
        'isWindows && !accessibilityModeEnabled', `rocketbrain.workspaceMode == ${mode}`]) {
        assert.ok(override.when.serialize().includes(clause), `${keybinding} lacks ${clause}`);
      }
      assert.equal(sameKey.filter(item => item.command === expected).length, 1);
      assert.equal(sameKey.filter(item => item.command === native).length, 1);
      const otherMode = mode === 'intellij' ? 'datagrip' : 'intellij';
      assert.equal(override.when.serialize().includes(`rocketbrain.workspaceMode == ${otherMode}`), false);
    }
  }
});

test('Desktop source and bundled resolvers select the same familiar defaults', () => {
  const source = evaluateProfile(false);
  assert.deepEqual(source, evaluateProfile(true));
  const keys = command => source.filter(row => row[1] === command && !inTerminal(row)).map(row => row[0]);
  assert.deepEqual(keys('rocketbrain.desktop.settingsDialog'), ['ctrl+alt+s']);
  assert.deepEqual(keys('editor.action.clipboardCopyAction'), ['ctrl+c']);
  // One default for both modes, as in the originals (docs/desktop-05820-editor-settings.md).
  assert.deepEqual(keys('cursorWordEndRight'), ['ctrl+right']); assert.deepEqual(keys('cursorWordRight'), []);
  assert.deepEqual(keys('list.focusDown'), ['down']);
  assert.deepEqual(keys('quickInput.accept'), ['enter']);
  assert.deepEqual(keys('closeFindWidget'), ['escape']);
  assert.deepEqual(keys('editor.action.triggerSuggest'), ['ctrl+space']);
  const javaCompletionCycle = source.filter(row => row[1] === 'rocketbrain.java.invokeBasicCompletion');
  assert.deepEqual(javaCompletionCycle.map(row => [row[0],row[2].split(' && ').at(-1),row[3]]),[
    ['ctrl+space','!suggestWidgetVisible',undefined],['ctrl+space','suggestWidgetVisible','{"suggestionsVisible":true}']
  ]);
  assert.ok(javaCompletionCycle.every(row => /rocketbrain.workspaceMode == intellij.*editorLangId == java/u.test(row[2])));
  assert.deepEqual(keys('rocketbrain.java.secondBasicCompletion'), ['ctrl+alt+space']);
  assert.deepEqual(keys('rocketbrain.java.expandExpectedValue'), ['ctrl+shift+space']);
  assert.match(source.find(row=>row[1]==='rocketbrain.java.expandExpectedValue')[2],/inQuickInput && rocketbrain\.java\.expectedCompletionPicker && rocketbrain\.workspaceMode == intellij/u);
  assert.deepEqual(keys('rocketbrain.sql.secondBasicCompletion'), ['ctrl+alt+space']);
  const secondSqlCompletion = source.find(row => row[1] === 'rocketbrain.sql.secondBasicCompletion')[2];
  assert.match(secondSqlCompletion, /editorTextFocus.*editorLangId == sql.*rocketbrain.workspaceMode == datagrip.*!editorHasSelection/);
  assert.doesNotMatch(secondSqlCompletion, /!suggestWidgetVisible/);
  // The second press in an open list of SQL makes it wider; the row for the details of a suggestion stands before it.
  assert.deepEqual(keys('rocketbrain.sql.widerCompletion'), ['ctrl+space']); assert.match(source.find(row => row[1] === 'rocketbrain.sql.widerCompletion')[2], /editorLangId == sql.*rocketbrain.workspaceMode == datagrip.*&& suggestWidgetVisible$/);
  assert.deepEqual(keys('toggleSuggestionDetails'), ['ctrl+space','ctrl+q']);
  assert.deepEqual(keys('rocketbrain.java.thirdBasicCompletion'), [],
    'the third Ctrl+Space press stays in the editor cycle instead of switching to Quick Pick');
  assert.match(source.find(row=>row[0]==='ctrl+q' && row[1]==='toggleSuggestionDetails')[2],
    /suggestWidgetVisible && rocketbrain\.workspaceMode == intellij && \(editorLangId == java \|\| editorLangId == kotlin\)/u);
  // The list of Alt+Enter hears Ctrl+Q itself (rocketbrainIntentionPopup.ts).
  assert.ok(!source.some(row=>row[1]==='rocketbrain.desktop.previewIntention'));
  assert.match(source.find(row=>row[0]==='ctrl+q' && row[1]==='editor.action.showHover')[2],
    /!codeActionMenuVisible/u);
  assert.deepEqual(keys('rocketbrain.java.copyReference'), ['ctrl+alt+shift+c']);
  assert.deepEqual(keys('rocketbrain.project.copyReference'), ['ctrl+alt+shift+c']);
  assert.match(source.find(row=>row[1]==='rocketbrain.project.copyReference')[2],/listFocus && !editorTextFocus && focusedView == rocketbrain\.project/u);
  assert.deepEqual(keys('rocketbrain.project.copyPath'), ['ctrl+shift+c']);
  assert.match(source.find(row=>row[1]==='rocketbrain.project.copyPath')[2],/listFocus && !editorTextFocus && focusedView == rocketbrain\.project/u);
  assert.deepEqual(keys('editor.action.revealDefinition'), ['ctrl+b']);
  assert.deepEqual(keys('editor.action.goToReferences'), []);
  assert.deepEqual(keys('editor.action.referenceSearch.trigger'), ['alt+f7', 'ctrl+alt+f7']);
  assert.deepEqual(keys('rocketbrain.java.findUsages'), ['alt+f7']);
  assert.deepEqual(keys('rocketbrain.java.showUsagesPopup'), ['ctrl+alt+f7', 'ctrl+alt+f7']);
  const popupRoutes = source.filter(row => row[1] === 'rocketbrain.java.showUsagesPopup');
  assert.match(popupRoutes[0][2], /editorTextFocus.*!inQuickInput.*rocketbrain.workspaceMode == intellij.*\(editorLangId == java \|\| editorLangId == kotlin\).*isWorkspaceTrusted.*!rocketbrain.java.usagePopupVisible/);
  assert.match(popupRoutes[1][2], /^rocketbrain.java.usagePopupVisible && rocketbrain.workspaceMode == intellij && isWorkspaceTrusted/);
  assert.match(source.find(row => row[0] === 'ctrl+alt+f7' && row[1] === 'editor.action.referenceSearch.trigger')[2],
    /editorHasReferenceProvider && !\(rocketbrain.workspaceMode == intellij && isWorkspaceTrusted && workspaceFolderCount > 0 && resourceScheme == file && \(editorLangId == java \|\| editorLangId == kotlin\)\)/);
  assert.deepEqual(keys('editor.action.triggerParameterHints'), ['ctrl+p']);
  assert.match(source.find(row => row[1] === 'editor.action.triggerParameterHints')[2],
    /editorTextFocus.*editorHasSignatureHelpProvider/);
  assert.deepEqual(keys('workbench.action.closeWindow'), ['alt+f4']);
  assert.deepEqual(keys('editor.action.smartSelect.shrink'), ['ctrl+shift+w']);
  assert.deepEqual(keys('workbench.action.debug.continue'), ['f9']);
  assert.deepEqual(keys('rocketbrain.desktop.pickDebugConfiguration'), ['alt+shift+f9']);
  assert.deepEqual(keys('rocketbrain.desktop.runSelected'), ['shift+f10']);
  assert.deepEqual(keys('rocketbrain.desktop.debugSelected'), ['shift+f9']);
  assert.deepEqual(keys('rocketbrain.desktop.pickRunConfiguration'), ['alt+shift+f10']);
  assert.match(source.find(row => row[1] === 'rocketbrain.desktop.pickRunConfiguration')[2],
    /intellij.*!inQuickInput$/);
  assert.doesNotMatch(source.find(row => row[1] === 'rocketbrain.desktop.runSelected')[2], /editorLangId|inDebugMode/);
  assert.deepEqual(keys('rocketbrain.java.attachProcess'), ['ctrl+alt+f5']);
  assert.match(source.find(row => row[1] === 'rocketbrain.java.attachProcess')[2], /intellij.*isWorkspaceTrusted.*!inDebugMode/);
  assert.deepEqual(keys('editor.debug.action.runToCursor'), ['alt+f9']);
  assert.deepEqual(keys('rocketbrain.java.toggleTemporaryBreakpoint'), ['ctrl+alt+shift+f8']);
  assert.doesNotMatch(source.find(row => row[1] === 'rocketbrain.java.toggleTemporaryBreakpoint')[2], /inDebugMode|debugType/);
  assert.match(source.find(row => row[1] === 'editor.debug.action.runToCursor')[2], /editorTextFocus.*debugState == stopped/);
  assert.deepEqual(keys('rocketbrain.runQuery'), ['ctrl+enter']);
  assert.deepEqual(keys('editor.action.rename'), []);
  assert.deepEqual(keys('rocketbrain.refactoring.rename'), ['shift+f6']);
  assert.match(source.find(row => row[1] === 'rocketbrain.refactoring.rename')[2], /editorTextFocus.*!editorReadonly.*editorHasRenameProvider/);
  assert.deepEqual(keys('editor.action.quickFix'), ['alt+enter']);
  assert.deepEqual(keys('rocketbrain.connections.openFocusedDatabaseObject'), ['f4']);
  assert.deepEqual(keys('rocketbrain.connections.openSelectedConsole'), ['f4']);
  assert.deepEqual(keys('rocketbrain.openSelectedTable'), []);
  assert.deepEqual(keys('rocketbrain.searchEverywhere'), ['shift shift']);
  assert.deepEqual(keys('rocketbrain.findAction'), ['ctrl+shift+a']);
  assert.deepEqual(keys('rocketbrain.goToClass'), ['ctrl+n']);
  // The symbol list of Code OSS has no key: outside a SQL editor the Database mode opens Search Everywhere on Symbols.
  assert.deepEqual(keys('workbench.action.showAllSymbols'), []);
  // A SQL editor has no input of its own for it.
  assert.deepEqual(keys('rocketbrain.sql.goToSymbol'), []);
  assert.deepEqual(source.filter(row => row[0] === 'ctrl+alt+shift+n').map(row => [row[1], JSON.parse(row[3]).tab]), [['rocketbrain.desktop.searchEverywhereDialog', 'symbols'], ['rocketbrain.desktop.searchEverywhereDialog', 'symbols']]);
  assert.deepEqual(keys('rocketbrain.java.fileStructure'), ['ctrl+f12']);
  assert.deepEqual(keys('rocketbrain.desktop.optimizeImports'), ['ctrl+alt+o']);
  assert.match(source.find(row => row[1] === 'rocketbrain.desktop.optimizeImports')[2], /!editorReadonly.*isWorkspaceTrusted.*editorHasCodeActionsProvider/);
  assert.deepEqual(keys('rocketbrain.java.changeSignature'), ['ctrl+f6']);
  assert.deepEqual(keys('rocketbrain.java.typeMigration'), ['ctrl+shift+f6']);
  assert.deepEqual(keys('rocketbrain.java.safeDelete'), ['alt+delete']);
  assert.deepEqual(keys('rocketbrain.sql.showRecentQueries'), ['ctrl+alt+e']);
  assert.match(source.find(row => row[1] === 'rocketbrain.sql.showRecentQueries')[2], /editorTextFocus.*isWorkspaceTrusted.*editorLangId == sql/);
  assert.deepEqual(keys('rocketbrain.schemaCatalog.refresh'), ['ctrl+f5']);
  assert.match(source.find(row => row[1] === 'rocketbrain.schemaCatalog.refresh')[2], /isWorkspaceTrusted.*mysqlConnected.*focusedView/);
  assert.deepEqual(keys('rocketbrain.desktop.focusFilesTool'), ['alt+4']);
  assert.match(source.find(row => row[1] === 'rocketbrain.desktop.focusFilesTool')[2], /!inQuickInput && rocketbrain.workspaceMode == datagrip/);
  assert.deepEqual(keys('rocketbrain.agentSessions.view.focus'), []);
  assert.deepEqual(keys('rocketbrain.bookmarks.view.focus'), []);
  // Alt+2 is Bookmarks in the menu and the keymap of an IntelliJ IDEA without Agent Sessions; DataGrip has no key for it (docs/desktop-04850-editor-keys.md).
  assert.deepEqual(keys('rocketbrain.desktop.focusBookmarksToolWindow'), ['alt+2']);
  assert.deepEqual(keys('rocketbrain.desktop.focusStructureToolWindow'), ['alt+7'], 'Alt+7 opens Structure split, as the tool window button does');
  assert.deepEqual(keys('outline.focus'), []);
  for (const [command, context] of [
    ['rocketbrain.sql.copyReference', 'editorLangId == sql'],
    ['rocketbrain.desktop.copySelectedFileReference', 'filesExplorerFocus'],
    ['rocketbrain.db.tree.copyReference', 'focusedView == rocketbrain.databases'],
    ['rocketbrain.schemaCatalog.copyReference', 'focusedView == rocketbrain.schemaCatalog'],
    ['rocketbrain.connections.copyReference', 'focusedView == rocketbrain.connections']
  ]) {
    assert.deepEqual(keys(command), ['ctrl+alt+shift+c']);
    const when = source.find(row => row[1] === command)[2];
    assert.ok(when.includes('rocketbrain.workspaceMode == datagrip') && when.includes(context));
  }
  assert.deepEqual(keys('rocketbrain.desktop.focusDatabaseTool'), ['alt+1'], 'Alt+1 opens Database Explorer with what was below it, as the tool window button does');
  assert.deepEqual(keys('rocketbrain.databases.focus'), []);
  assert.deepEqual(keys('rocketbrain.desktop.resetToolWindowLayout'), ['shift+f12']);
  assert.deepEqual(keys('rocketbrain.desktop.quickSwitchScheme'), ['ctrl+`']);
  assert.deepEqual(keys('workbench.action.terminal.toggleTerminal'), ['alt+f12']);
  assert.match(source.find(row => row[1] === 'rocketbrain.desktop.quickSwitchScheme')[2],
    /!inQuickOpen.*!inQuickInput.*terminalFocus.*!isAuxiliaryWindowFocused/);
  // The Database Output webview is drawn over the bottom part, so its focus has its own key.
  assert.deepEqual(keys('workbench.action.closePanel'), ['shift+escape']);
  assert.equal(source.find(row => row[1] === 'workbench.action.closePanel')[2], '!inQuickOpen && (panelFocus || rocketbrain.panelWebviewFocus)');
  // Structure and Bookmarks share a side with the window above them. Closing the whole side would take that one along.
  assert.deepEqual(source.filter(row => row[0] === 'shift+escape' && /sideBarFocus|auxiliaryBarFocus/iu.test(row[2])).map(row => [row[1], row[2]]),
    [['rocketbrain.desktop.hideActiveToolWindow', '!inQuickOpen && (sideBarFocus || auxiliaryBarFocus)']]);
  assert.deepEqual(keys('rocketbrain.desktop.homeRecentFiles'), ['ctrl+e', 'ctrl+e', 'ctrl+e']);
  // From the editor the two keys reach the tool window that was active last, while one is shown; the editor's popups keep Shift+Escape.
  for (const [key, id] of [['ctrl+shift+f4', 'rocketbrain.desktop.tool.closeTab'], ['shift+escape', 'rocketbrain.desktop.hideActiveToolWindow']]) {
    const row = source.find(row => row[0] === key && row[1] === id && row[2].startsWith('editorTextFocus &&'));
    assert.match(row[2], /rocketbrain\.tool\.last$/, key);
    assert.match(row[2], /!inQuickOpen.*!inQuickInput/, key);
  }
  assert.match(source.find(row => row[0] === 'shift+escape' && row[1] === 'rocketbrain.desktop.hideActiveToolWindow' && row[2].startsWith('editorTextFocus &&'))[2],
    /!suggestWidgetVisible.*!findWidgetVisible.*!parameterHintsVisible.*!referenceSearchVisible.*!inSnippetMode/);
  const fileRoutes = source.filter(row => row[1] === 'rocketbrain.desktop.homeRecentFiles');
  assert.match(fileRoutes[0][2], /rocketbrain\.homeFileMenu/,
    'IntelliJ Home Ctrl+E uses its centered empty Recent Files popup');
  assert.match(fileRoutes[1][2], /!rocketbrain\.homeFileMenu.*workspaceFolderCount > 0/,
    'IntelliJ project Ctrl+E uses its history-backed Recent Files popup');
  assert.deepEqual(keys('rocketbrain.desktop.homeRecentLocations'), ['ctrl+shift+e', 'ctrl+shift+e', 'ctrl+shift+e']);
  const locationRoutes = source.filter(row => row[1] === 'rocketbrain.desktop.homeRecentLocations');
  assert.match(locationRoutes[0][2], /rocketbrain\.homeFileMenu/);
  assert.match(locationRoutes[1][2], /!rocketbrain\.homeFileMenu.*workspaceFolderCount > 0/);
  assert.deepEqual(keys('rocketbrain.recentFiles'), []);
  assert.match(fileRoutes[2][2], /rocketbrain\.workspaceMode == datagrip/, 'Database opens the same Recent Files popup');
  assert.doesNotMatch(source.find(row => row[1] === 'rocketbrain.desktop.quickSwitchScheme')[2], /workspaceFolderCount/,
    'IntelliJ Home Ctrl+backtick remains reachable without an open project');
  assert.deepEqual(keys('workbench.action.quickOpen'), []);
  const searchTabs = source.filter(row => row[1] === 'rocketbrain.desktop.searchEverywhereDialog' && !inTerminal(row));
  assert.deepEqual(searchTabs.map(row => [row[0], JSON.parse(row[3]).tab]),
    [['ctrl+shift+n', 'files'], ['ctrl+alt+shift+n', 'symbols'], ['ctrl+alt+shift+n', 'symbols'], ['ctrl+n', 'database'], ['ctrl+alt+shift+e', 'text']]);
  assert.match(searchTabs[1][2], /rocketbrain.workspaceMode == intellij/);
  assert.match(searchTabs[2][2], /rocketbrain.workspaceMode == datagrip/);
  assert.deepEqual(keys('workbench.action.showCommands'), []);
  assert.deepEqual(keys('workbench.view.extensions'), []);
  assert.deepEqual(keys('inlineChat.start'), []);
  assert.deepEqual(keys('rocketbrain.contextActions'), []);
  assert.deepEqual(keys('unrelated.command'), []);
});

test('Windows product editor routes outrank native clipboard and Java completion chords only in guarded contexts', () => {
  for (const compiled of [false, true]) {
    const routes = evaluateProfile(compiled, true);
    const at = (keybinding, command) => routes.filter(item =>
      item.keybinding.label === keybinding && item.command === command);
    for (const [keybinding, productCommand, nativeCommand] of [
      ['ctrl+c', 'rocketbrain.editor.copyWithHistory', 'editor.action.clipboardCopyAction'],
      ['ctrl+x', 'rocketbrain.editor.cutWithHistory', 'editor.action.clipboardCutAction']
    ]) {
      const native = at(keybinding, nativeCommand), product = at(keybinding, productCommand);
      assert.equal(native.length, 1);
      assert.equal(product.length, 1);
      assert.equal(native[0].weight1, 100);
      assert.equal(product[0].weight1, 101);
      assert.match(product[0].when.serialize(), /editorTextFocus.*!suggestWidgetVisible.*isWindows/u);
      assert.match(product[0].when.serialize(), /rocketbrain\.workspaceMode == intellij \|\| rocketbrain\.workspaceMode == datagrip/u);
      if (keybinding === 'ctrl+x') assert.match(product[0].when.serialize(), /!editorReadonly/u);
    }
    const trigger = at('ctrl+space', 'editor.action.triggerSuggest');
    const details = at('ctrl+space', 'toggleSuggestionDetails');
    const cycle = at('ctrl+space', 'rocketbrain.java.invokeBasicCompletion');
    assert.equal(trigger.length, 1);
    assert.equal(details.length, 1);
    assert.equal(cycle.length, 2);
    assert.equal(trigger[0].weight1, 100);
    assert.equal(details[0].weight1, 190);
    assert.ok(cycle.every(item => item.weight1 === 191));
    assert.deepEqual(cycle.map(item => item.commandArgs?.suggestionsVisible), [undefined, true]);
    assert.ok(cycle.every(item => /rocketbrain\.workspaceMode == intellij.*editorLangId == java.*isWorkspaceTrusted.*isWindows/u
      .test(item.when.serialize())));
    assert.ok(cycle.every(item => !item.when.serialize().includes('rocketbrain.workspaceMode == datagrip')));
    assert.ok(cycle.some(item => item.when.serialize().includes('!suggestWidgetVisible')));
    assert.ok(cycle.some(item => !item.when.serialize().includes('!suggestWidgetVisible') &&
      item.when.serialize().includes('suggestWidgetVisible')));
  }
});

test('Java Ctrl+Q moves from editor hover into Documentation without stealing suggestion or intention contexts', () => {
  const rows=evaluateProfile(false).filter(([key])=>key==='ctrl+q');
  const clause=command=>rows.find(([,id])=>id===command)?.[2];
  assert.match(clause('rocketbrain.editor.quickDocumentation'),
    /editorTextFocus.*!suggestWidgetVisible.*rocketbrain\.workspaceMode == intellij.*\(editorLangId == java \|\| editorLangId == kotlin\).* !editorHoverVisible.*!codeActionMenuVisible.*isWorkspaceTrusted.*workspaceFolderCount > 0/u);
  assert.match(clause('rocketbrain.editor.documentationToolWindow'),
    /rocketbrain\.workspaceMode == intellij.*editorHoverVisible.*!suggestWidgetVisible.*!codeActionMenuVisible.*isWorkspaceTrusted/u);
  assert.match(clause('editor.action.showHover'),
    /rocketbrain\.workspaceMode != intellij \|\| \(editorLangId != java && editorLangId != kotlin\)/u);
  assert.match(clause('editor.action.showHover'),
    /resourceScheme != file \|\| !isWorkspaceTrusted \|\| workspaceFolderCount == 0/u);
  assert.match(clause('toggleSuggestionDetails'),/suggestWidgetVisible/u);
  assert.match(clause('toggleSuggestionDetails'),/editorLangId == java \|\| editorLangId == kotlin/u);
});

test('DataGrip SQL Ctrl+Q asks for the window of a SQLite name, which falls back to hover, and Documentation on the second press', () => {
  const rows = evaluateProfile(false).filter(([key]) => key === 'ctrl+q');
  const showHover = rows.find(([, command]) => command === 'editor.action.showHover')?.[2];
  const sqlWindow = rows.find(([, command]) => command === 'rocketbrain.sql.documentationToolWindow')?.[2];
  const named = rows.find(([, command]) => command === 'rocketbrain.desktop.editorSourceDocumentation')?.[2];
  // rocketbrain.hoverOnKey: the hover was on show as Ctrl+Q went down (docs/desktop-04510-java-documentation-tabs.md).
  assert.match(showHover, /!\(rocketbrain\.workspaceMode == datagrip && editorLangId == sql && \(editorHoverVisible \|\| rocketbrain\.hoverOnKey \|\| isWorkspaceTrusted\)\)/u);
  assert.match(named, /rocketbrain\.workspaceMode == datagrip && editorLangId == sql && !editorHoverVisible && !rocketbrain\.hoverOnKey/u);
  assert.match(named, /isWorkspaceTrusted/u);
  assert.match(sqlWindow, /rocketbrain\.workspaceMode == datagrip && editorLangId == sql && \(editorHoverVisible \|\| rocketbrain\.hoverOnKey\)/u);
  assert.match(sqlWindow, /isWorkspaceTrusted/u);
  assert.equal(evaluateProfile(false).some(([key, command, clause]) => key === 'f4' &&
    command === 'rocketbrain.sql.documentationSource' && /focusedView == rocketbrain\.db\.documentation/u.test(clause)), true);
});

test('DataGrip Database Explorer Ctrl+Q opens the selected object in Documentation without taking SQL editor focus', () => {
  const rows = evaluateProfile(false).filter(([key]) => key === 'ctrl+q');
  const explorer = rows.find(([, command]) => command === 'rocketbrain.sql.documentationFromExplorer')?.[2];
  assert.match(explorer, /rocketbrain\.workspaceMode == datagrip/u);
  assert.match(explorer, /listFocus && !editorTextFocus/u);
  assert.match(explorer, /focusedView == rocketbrain\.databases/u);
  assert.match(explorer, /rocketbrain\.databaseTreePlace =~ .*mysql/u);
  assert.match(explorer, /isWorkspaceTrusted/u);
  const sqlWindow = rows.find(([, command]) => command === 'rocketbrain.sql.documentationToolWindow')?.[2];
  assert.match(sqlWindow, /editorTextFocus/u);
  assert.match(sqlWindow, /editorLangId == sql/u);
});

test('Desktop uses familiar Windows editing and symbol navigation keys where available', () => {
  const bindings = new Map(evaluateProfile(false).map(([key, command, clause]) => [command, [key, clause]]));
  for (const [key, command] of [
    ['shift+enter', 'editor.action.insertLineAfter'],
    ['ctrl+alt+enter', 'editor.action.insertLineBefore'],
    ['ctrl+shift+j', 'editor.action.joinLines'],
    ['alt+shift+up', 'editor.action.moveLinesUpAction'],
    ['alt+shift+down', 'editor.action.moveLinesDownAction']
  ]) {
    assert.equal(bindings.get(command)[0], key);
    assert.match(bindings.get(command)[1], /editorTextFocus.*!editorReadonly/);
  }
  for (const [key, command] of [
    ['ctrl+shift+m', 'editor.action.jumpToBracket'],
    ['alt+j', 'editor.action.addSelectionToNextFindMatch'],
    ['ctrl+alt+shift+j', 'editor.action.selectHighlights'],
    ['ctrl+q', 'editor.action.showHover'],
    ['ctrl+shift+b', 'editor.action.goToTypeDefinition'],
    ['ctrl+alt+b', 'editor.action.goToImplementation']
  ]) {
    assert.equal(bindings.get(command)[0], key);
    assert.match(bindings.get(command)[1], /editorTextFocus/);
  }
  assert.match(bindings.get('editor.action.goToTypeDefinition')[1], /editorHasTypeDefinitionProvider/);
  assert.match(bindings.get('editor.action.goToImplementation')[1], /editorHasImplementationProvider/);
});

test('keyboard patch rejects missing or ambiguous resolver anchors', () => {
  const source = 'this._resolveKeybindingItems(KeybindingsRegistry.getDefaultKeybindings(), true)';
  const bundled = 'this._resolveKeybindingItems(Ut.getDefaultKeybindings(),!0)';
  for (const [anchor, compiled] of [[source, false], [bundled, true]]) {
    assert.throws(() => patchKeyboardDefaults('', { compiled }), /insertion point/);
    assert.throws(() => patchKeyboardDefaults(`${anchor}; ${anchor}`, { compiled }), /insertion point/);
  }
});

test('IDE keys route by active editor, focused database object, and Java debug state', () => {
  const rules = evaluateProfile(false);
  const expectRule = (key, command, context) => {
    const rule = rules.find(entry => entry[0] === key && entry[1] === command);
    assert.ok(rule, command);
    assert.match(rule[2], context);
  };
  expectRule('ctrl+u', 'rocketbrain.java.goToSuperMethod', /intellij.*editorLangId == java.*Trusted/);
  for (const [key, command] of [['alt+down', 'nextMethod'], ['alt+up', 'previousMethod']]) {
    expectRule(key, 'rocketbrain.java.' + command, /editorTextFocus.*intellij.*resourceScheme == file.*editorLangId == java.*isWorkspaceTrusted.*workspaceFolderCount > 0/);
  }
  expectRule('ctrl+shift+t', 'rocketbrain.java.goToTest', /intellij.*resourceScheme == file.*editorLangId == java/);
  expectRule('ctrl+f6', 'rocketbrain.java.changeSignature', /intellij.*!editorReadonly/);
  for (const [key, command] of [['ctrl+alt+m', 'extractMethod'], ['ctrl+alt+v', 'extractVariable'], ['ctrl+alt+f', 'extractField']]) {
    expectRule(key, 'rocketbrain.java.' + command, /editorTextFocus.*intellij.*editorLangId == java.*!editorReadonly.*isWorkspaceTrusted.*!editorHasMultipleSelections/);
  }
  // Extract Routine of DataGrip, at a selection or at the caret.
  expectRule('ctrl+alt+m', 'rocketbrain.sql.extractRoutine', /editorTextFocus.*isWorkspaceTrusted && editorLangId == sql.*datagrip.*!editorReadonly && !editorHasMultipleSelections$/);
  expectRule('ctrl+alt+n', 'rocketbrain.java.inlineMethod', /editorTextFocus.*intellij.*editorLangId == java.*!editorReadonly.*isWorkspaceTrusted/);
  expectRule('f6', 'rocketbrain.java.moveSelected', /editorTextFocus.*intellij.*editorLangId == java.*!editorReadonly.*isWorkspaceTrusted/);
  expectRule('f6', 'rocketbrain.project.moveSelected', /intellij.*focusedView == rocketbrain.project.*listFocus && !editorTextFocus.*!inQuickInput.*project.(?:directory|file)Selected/);
  expectRule('ctrl+f6', 'rocketbrain.db.tree.modify', /datagrip.*listFocus.*databaseTreePlace/);
  expectRule('ctrl+b', 'rocketbrain.db.tree.goToDdl', /datagrip.*focusedView == rocketbrain.databases && rocketbrain.databaseTreePlace/);
  expectRule('f4', 'rocketbrain.sql.openTableData', /editorTextFocus.*editorLangId == sql.*datagrip.*sqlToolbarActiveCatalog.*resourceScheme == untitled/);
  expectRule('ctrl+shift+f10', 'rocketbrain.connections.selectSourceConsole', /datagrip.*focusedView == rocketbrain.connections/);
  expectRule('ctrl+f2', 'rocketbrain.desktop.debug.stop', /intellij.*inDebugMode/);
  expectRule('ctrl+f5', 'rocketbrain.desktop.debug.rerun', /intellij.*!inQuickInput/);
  expectRule('ctrl+alt+f5', 'rocketbrain.oracle.attachProcess', /datagrip.*isWorkspaceTrusted.*!inDebugMode.*webviewId != rocketbrain.results/);
  expectRule('ctrl+f2', 'rocketbrain.cancelQuery', /datagrip.*sqlToolbarCanCancel.*editorTextFocus/);
  expectRule('ctrl+f2', 'rocketbrain.connections.disconnectSelectedSource', /datagrip.*isWorkspaceTrusted.*listFocus.*focusedView == rocketbrain.connections.*databaseSourceConnected/);
  expectRule('ctrl+shift+f12', 'rocketbrain.desktop.toggleToolWindows', /^!inQuickOpen$/);
  expectRule('shift+f12', 'rocketbrain.desktop.resetToolWindowLayout', /^!inQuickOpen$/);
  expectRule('ctrl+`', 'rocketbrain.desktop.quickSwitchScheme', /!inQuickOpen.*!inQuickInput.*terminalFocus.*!isAuxiliaryWindowFocused/);
  expectRule('alt+8', 'rocketbrain.showDatabaseOutput', /workspaceMode == datagrip$/);
  expectRule('ctrl+shift+f8', 'rocketbrain.desktop.debug.breakpoints', /intellij/);
  expectRule('ctrl+shift+f8', 'rocketbrain.oracle.editBreakpoint', /datagrip.*isWorkspaceTrusted.*oracleSourceReady.*debugType == rocketbrain-oracle-probe.*editorTextFocus/);
  expectRule('ctrl+alt+shift+f8', 'rocketbrain.oracle.toggleTemporaryBreakpoint', /datagrip.*oracleSourceReady.*!inDebugMode.*debugType == rocketbrain-oracle-probe.*editorTextFocus/);
  expectRule('alt+f9', 'rocketbrain.oracle.runToCursor', /datagrip.*debugType == rocketbrain-oracle-probe.*debugState == stopped.*oracleSourceReady.*editorTextFocus/);
  expectRule('alt+f9', 'editor.debug.action.runToCursor', /debugType != rocketbrain-oracle-probe/);
  expectRule('alt+f8', 'rocketbrain.java.evaluateExpression', /debugState == stopped.*intellij.*isWorkspaceTrusted/);
  expectRule('alt+f8', 'rocketbrain.oracle.evaluateScalar', /debugState == stopped.*datagrip.*isWorkspaceTrusted.*debugType == rocketbrain-oracle-probe/);
  expectRule('ctrl+alt+f8', 'rocketbrain.oracle.quickEvaluateScalar', /datagrip.*debugType == rocketbrain-oracle-probe.*debugState == stopped.*editorTextFocus/);
  expectRule('shift+f7', 'rocketbrain.java.smartStepInto', /debugState == stopped.*intellij.*isWorkspaceTrusted.*debugType == rocketbrain-java/);
  expectRule('alt+shift+f7', 'rocketbrain.java.forceStepInto', /debugState == stopped.*intellij.*isWorkspaceTrusted.*debugType == rocketbrain-java/);
  expectRule('shift+f7', 'rocketbrain.oracle.smartStepInto', /debugState == stopped.*datagrip.*isWorkspaceTrusted.*debugType == rocketbrain-oracle-probe/);
  expectRule('alt+shift+f7', 'rocketbrain.oracle.forceStepInto', /debugState == stopped.*datagrip.*isWorkspaceTrusted.*debugType == rocketbrain-oracle-probe/);
  expectRule('ctrl ctrl', 'rocketbrain.java.workbench.runAnything', /intellij.*isWorkspaceTrusted.*workspaceFolderCount > 0.*!inQuickInput.*!inDebugMode.*!config\.rocketbrain\.workbench\.disableDoubleModifiers/);
  // Advanced Settings > User Interface > Disable double modifier key shortcuts.
  for (const [key, command] of [['ctrl ctrl', 'rocketbrain.sql.runAnything'], ['shift shift', 'rocketbrain.searchEverywhere']]) expectRule(key, command, /!config\.rocketbrain\.workbench\.disableDoubleModifiers/);
  expectRule('shift+enter', 'rocketbrain.java.workbench.runAnythingDebug', /inQuickInput.*runAnythingVisible.*intellij.*isWorkspaceTrusted/);
  expectRule('alt+enter', 'rocketbrain.java.workbench.runAnythingCurrentFile', /inQuickInput.*runAnythingVisible.*intellij.*isWorkspaceTrusted/);
});

test('Find by XPath takes two strokes, and Custom Folding one in an editor', () => {
  const rules = evaluateProfile(false), when = (key, command) => rules.find(row => row[0] === key && row[1] === command)?.[2] ?? '';
  assert.match(when('ctrl+alt+x f', 'rocketbrain.desktop.markup.findByXPath'), /!inQuickInput.*intellij.*workspaceFolderCount != 0/); assert.match(when('ctrl+alt+.', 'rocketbrain.desktop.markup.customFolding'), /editorTextFocus.*\(rocketbrain\.workspaceMode == intellij \|\| rocketbrain\.workspaceMode == datagrip\)/);
});

test('Ctrl+Shift+; opens the recent tests of a Java project, and the breadcrumbs of Code OSS do not keep it', () => {
  const [row, ...others] = evaluateProfile(false, false, [rule('ctrl+shift+;', 'breadcrumbs.focus', null, 'config.breadcrumbs.enabled', 200)]).filter(([chord]) => chord === 'ctrl+shift+;'); assert.deepEqual([row[1], others], ['rocketbrain.java.testRunner.recent', []]);
  const java = { 'rocketbrain.workspaceMode': 'intellij', isWorkspaceTrusted: true, workspaceFolderCount: 1 }; assert.deepEqual([java, { ...java, inQuickInput: true }, { ...java, 'rocketbrain.workspaceMode': 'datagrip' }].map(state => matchesWhen(row[2], state)), [true, false, false]);
});

test('Java hierarchy keys require a focused Java editor and leave DataGrip replace alone', () => {
  const rules = evaluateProfile(false);
  for (const [shortcut, command] of [
    ['ctrl+h', 'rocketbrain.java.typeHierarchy'],
    ['ctrl+alt+h', 'rocketbrain.java.callHierarchy'],
    ['ctrl+shift+h', 'rocketbrain.java.methodHierarchy']
  ]) {
    const rows = rules.filter(row => row[0] === shortcut && row[1] === command);
    assert.equal(rows.length, 1, command);
    const when = rows[0][2];
    for (const condition of ['editorTextFocus', '!listFocus', 'rocketbrain.workspaceMode == intellij',
      'editorLangId == java', 'resourceScheme == file', 'isWorkspaceTrusted', 'workspaceFolderCount > 0']) {
      assert.ok(when.includes(condition), `${command}: ${condition}`);
    }
    assert.ok(!when.includes('rocketbrain.workspaceMode == datagrip'));
  }
  assert.ok(rules.some(row => row[0] === 'ctrl+r' &&
    row[1] === 'editor.action.startFindReplaceAction' && row[2].includes('editorTextFocus')));
  assert.ok(!rules.some(row => row[0] === 'ctrl+h' && row[1] === 'editor.action.startFindReplaceAction'));
});

test('DB tree and text editor shortcuts have disjoint scope and preserve results window access', () => {
  const rules = new Map(evaluateProfile(false).map(([chord, command, context]) => [command, { chord, context }]));
  const all = evaluateProfile(false);
  const expect = (command, chord, ...conditions) => {
    const match = all.find(([key, name]) => name === command && key === chord);
    const binding = match ? { chord: match[0], context: match[2] } : rules.get(command);
    assert.equal(binding?.chord, chord, command);
    for (const condition of conditions) assert.ok(binding.context.split(' && ').includes(condition), `${command}: ${condition}`);
  };
  const tree = ['listFocus', '!editorTextFocus', 'webviewId != rocketbrain.results', '!inQuickInput'];
  const text = ['editorTextFocus', '!listFocus', 'webviewId != rocketbrain.results', '!inQuickInput'];
  const savedView = '(focusedView == rocketbrain.databases || focusedView == rocketbrain.connections)';
  expect('rocketbrain.connections.openFocusedDatabaseObject', 'f4', ...tree, 'focusedView == rocketbrain.databases');
  expect('rocketbrain.sql.openTableData', 'f4', ...text, 'editorLangId == sql', 'rocketbrain.sqlToolbarActiveCatalog');
  expect('rocketbrain.db.explorer.refresh', 'ctrl+f5', ...tree, '(rocketbrain.databaseSourceKnown || rocketbrain.db.explorer.consoleSourceSelected)', 'focusedView == rocketbrain.databases');
  expect('rocketbrain.schemaCatalog.refresh', 'ctrl+f5', ...tree, 'rocketbrain.mysqlConnected', 'focusedView == rocketbrain.schemaCatalog');
  // Deactivate has a key only while the source of the chosen row is connected, connecting or read.
  expect('rocketbrain.connections.disconnectSelectedSource', 'ctrl+f2', ...tree, savedView, 'rocketbrain.databaseSourceConnected');
  expect('rocketbrain.cancelQuery', 'ctrl+f2', ...text, 'rocketbrain.sqlToolbarCanCancel');
  expect('rocketbrain.db.tree.goToDdl', 'ctrl+b', ...tree, 'focusedView == rocketbrain.databases');
  expect('editor.action.revealDefinition', 'ctrl+b', ...text, 'editorHasDefinitionProvider');
  expect('rocketbrain.goToDeclarationOrUsages', 'ctrl+b', ...text, '!codeActionMenuVisible',
    '(editorLangId == java || editorLangId == sql)', '(editorHasDefinitionProvider || editorHasReferenceProvider)');
  expect('rocketbrain.sql.revealObjectInDatabaseExplorer', 'alt+shift+b', ...text, 'editorLangId == sql',
    'rocketbrain.workspaceMode == datagrip', 'isWorkspaceTrusted');
  assert.doesNotMatch(rules.get('rocketbrain.sql.revealObjectInDatabaseExplorer').context, /sqlToolbarActiveCatalog|resourceScheme/);
  expect('rocketbrain.runQuery', 'ctrl+enter', ...text, '!suggestWidgetVisible', '!renameInputVisible',
    '!codeActionMenuVisible', 'isWorkspaceTrusted', 'editorLangId == sql', 'rocketbrain.sqlToolbarRunnable');
  assert.ok(!rules.get('rocketbrain.runQuery').context.includes('datagrip'));
  expect('list.find', 'ctrl+f', 'listFocus');
  expect('actions.find', 'ctrl+f', ...text);
  expect('rocketbrain.showDatabaseOutput', 'alt+8', '!inQuickInput', 'rocketbrain.workspaceMode == datagrip');
  expect('rocketbrain.desktop.resetToolWindowLayout', 'shift+f12', '!inQuickOpen');
  // Full-text Search works with every kind of data source, not MySQL alone.
  expect('rocketbrain.db.searchRows', 'ctrl+alt+shift+f', '!inQuickInput', '(rocketbrain.mysqlConnected || rocketbrain.hasDatabaseProfiles)');
  // The rule for the chosen rows of Database Explorer comes last, so it wins there. Everywhere else the command is told that no row is meant.
  assert.deepEqual(newBindings.filter(([, command]) => command === 'rocketbrain.db.searchRows').map(([, , when, argument]) => [when.includes('focusedView == rocketbrain.databases'), argument]), [[false, 'editor'], [true, undefined]]);
  for (const command of ['jpa.console.run', 'duckdb.run', 'sqlite.run', 'jdbc.run']) {
    expect('rocketbrain.' + command, 'ctrl+enter', 'editorTextFocus');
  }
});

test('the keys of a virtual row go to its own commands, and those of the objects of a server leave it alone', () => {
  const bindings = evaluateProfile(false), holds = (when, place) => [...when.matchAll(/(!\()?rocketbrain\.databaseTreePlace =~ \/(.*?)\/(?=\)| |$)/gu)].every(([, not, pattern]) => new RegExp(pattern, 'u').test(place) === !not);
  const at = (chord, place) => bindings.filter(([key, , when]) => key === chord && /databaseTreePlace =~/u.test(when) && holds(when, place)).map(([, command]) => command.replace('rocketbrain.db.', ''));
  for (const place of ['virtual-key', 'virtual-column.external', 'virtual-view', 'virtual-keys.one.external']) assert.deepEqual([at('delete', place), at('ctrl+f6', place), at('shift+f6', place)], [['virtual.drop'], ['virtual.modify'], []], place);
  assert.deepEqual([at('ctrl+f6', 'virtual-keys'), at('delete', 'virtual-keys'), at('f4', 'virtual-keys'), at('ctrl+b', 'virtual-view'), at('ctrl+b', 'virtual-key')], [[], ['virtual.drop'], [], [], ['virtual.goToDdl']]);
  assert.deepEqual(at('ctrl+f5', 'virtual-view'), ['tree.refresh']); assert.deepEqual(at('delete', 'mysql.table.external'), ['tree.drop']);
});

test('Database F4 survives a delayed saved-profile selection context update', () => {
  const bindings = evaluateProfile(false).filter(([chord]) => chord === 'f4');
  const tree = bindings.filter(([, , clause]) => /(?:^| && )listFocus(?: && |$)/.test(clause) &&
    clause.includes('rocketbrain.workspaceMode == datagrip'));
  assert.deepEqual(tree.map(([, command]) => command), [
    'rocketbrain.db.explorer.openSelectedDefaultConsole',
    'rocketbrain.connections.openFocusedDatabaseObject',
    'rocketbrain.connections.openSelectedConsole',
    // This one passes the key on when the selected row is a data source.
    'rocketbrain.db.tree.editData',
    // A file of the Files window opens with the focus in the editor.
    'rocketbrain.desktop.tree.open',
    // A virtual column or foreign key opens the rows of its table, a virtual view its own.
    'rocketbrain.db.virtual.editData',
  ]);
  assert.match(tree[0][2], /rocketbrain\.db\.explorer\.consoleSourceSelected/);
  const clause = tree[1][2];
  assert.match(clause, /focusedView == rocketbrain\.databases/);
  assert.match(clause, /listFocus.*!editorTextFocus/);
  assert.doesNotMatch(clause, /rocketbrain\.connections\.sourceSelected|rocketbrain\.databaseTableSelected/);
  assert.match(tree[2][2], /focusedView == rocketbrain\.connections/);
  assert.doesNotMatch(tree[2][2], /rocketbrain\.connections\.sourceSelected/);
  assert.equal(bindings.some(([, command]) => command === 'rocketbrain.sql.openTableData'), true);
});

test('shared desktop shortcuts preserve exact selections, viewport arguments and focused diffs', () => {
  const bindings = evaluateProfile(false);
  const pick = (key, command) => {
    const rule = bindings.find(value => value[0] === key && value[1] === command);
    assert.ok(rule, key + ' ' + command);
    return rule;
  };
  assert.deepEqual(JSON.parse(pick('ctrl+pageup', 'cursorMove')[3]), { to: 'viewPortTop' });
  assert.deepEqual(JSON.parse(pick('ctrl+shift+pagedown', 'cursorMove')[3]), { to: 'viewPortBottom', select: true });
  assert.match(pick('ctrl+alt+l', 'rocketbrain.desktop.reformat')[2], /!editorHasSelection && editorHasDocumentFormattingProvider \|\| editorHasSelection && editorHasDocumentSelectionFormattingProvider/);
  assert.match(pick('f2', 'rocketbrain.desktop.nextProblem')[2], /editorTextFocus/);
  assert.match(pick('shift+f2', 'rocketbrain.desktop.previousProblem')[2], /editorTextFocus/);
  assert.match(pick('ctrl+numpad_subtract', 'editor.fold')[2], /editorTextFocus/);
  assert.match(pick('numpad_multiply', 'rocketbrain.desktop.tree.expandFully')[2], /^listFocus && !inputFocus && !editorTextFocus/);
  assert.match(pick('f7', 'rocketbrain.desktop.compareNext')[2], /editorTextFocus.*isInDiffEditor/);
  // F4 goes to the file of a comparison there, and to the declaration or the data elsewhere.
  assert.match(pick('f4', 'rocketbrain.desktop.compareSource')[2], /editorTextFocus.*isInDiffEditor/);
  for (const other of ['rocketbrain.editor.jumpToSource', 'rocketbrain.sql.editDataAtCaret', 'rocketbrain.sql.openTableData']) assert.match(pick('f4', other)[2], /!isInDiffEditor/);
  assert.match(pick('ctrl+f12', 'rocketbrain.sql.fileStructure')[2], /editorTextFocus.*editorLangId == sql.*datagrip/);
  assert.match(pick('ctrl+shift+7', 'rocketbrain.bookmarks.toggle7')[2], /editorTextFocus/);
  assert.match(pick('ctrl+shift+k', 'rocketbrain.desktop.git')[2], /isWorkspaceTrusted.*gitOpenRepositoryCount/);
  // Add of Git ▸ Current File for an untracked or added file; a diff editor keeps the key for its right side.
  const add = pick('ctrl+alt+a', 'rocketbrain.desktop.git');
  assert.match(add[2], /!isInDiffEditor.*gitOpenRepositoryCount.*rocketbrain\.git\.fileUntracked \|\| rocketbrain\.git\.fileAdded/);
  assert.equal(JSON.parse(add[3]), 'addFile');
  // Rollback… for the file of the editor with changes, and for every change from the side bar; no longer Code OSS's own discard.
  const rollbacks = evaluateProfile(false).filter(row => row[0] === 'ctrl+alt+z' && row[1] === 'rocketbrain.desktop.git').map(row => [JSON.parse(row[3]), row[2]]);
  assert.deepEqual(rollbacks.map(([task]) => task), ['rollbackFile', 'rollback']);
  assert.match(rollbacks[0][1], /!isInDiffEditor.*rocketbrain\.git\.fileChanged \|\| rocketbrain\.git\.fileAdded/);
  assert.match(rollbacks[1][1], /sideBarFocus && !inputFocus && rocketbrain\.git\.hasChanges/);
  assert.equal(evaluateProfile(false).some(row => row[0] === 'ctrl+alt+z' && row[1] === 'git.clean'), false);
});

test('a focused terminal hands the IDE the keys the original terminals hand it, per mode, and keeps the rest for the shell', () => {
  const { terminalIdeCommands } = require('../desktop/keyboard-defaults.cjs');
  for (const compiled of [false, true]) {
    const terminal = evaluateProfile(compiled).filter(inTerminal);
    const keys = mode => [...new Set(terminal.filter(row => !row[2].includes('rocketbrain.workspaceMode == ') ||
      row[2].includes('rocketbrain.workspaceMode == ' + mode)).map(row => row[0]))].sort();
    // IntelliJ IDEA and DataGrip 2026.3 on 2026-12-12: Escape, Ctrl+E, Ctrl+Shift+E and Alt+2 go to the shell in both, and in
    // DataGrip so do Alt+1, Alt+8 and Ctrl+N. Shift Shift is in both keymaps a double press of the modifier, not a shortcut.
    assert.deepEqual(keys('intellij'), ['alt+0', 'alt+1', 'alt+3', 'alt+4', 'alt+5', 'alt+6', 'alt+7', 'alt+8', 'alt+9',
      'ctrl+alt+s', 'ctrl+n', 'ctrl+shift+a', 'ctrl+shift+f', 'ctrl+shift+n', 'shift shift', 'shift+enter', 'shift+escape']);
    assert.deepEqual(keys('datagrip'), ['alt+0', 'alt+3', 'alt+4', 'alt+5', 'alt+6', 'alt+7', 'alt+9',
      'ctrl+alt+s', 'ctrl+shift+a', 'ctrl+shift+f', 'ctrl+shift+n', 'shift shift', 'shift+enter', 'shift+escape']);
    const command = (key, mode) => terminal.find(row => row[0] === key && (!row[2].includes('rocketbrain.workspaceMode == ') ||
      row[2].includes('rocketbrain.workspaceMode == ' + mode)))?.[1];
    assert.equal(command('alt+6', 'intellij'), 'workbench.actions.view.problems');
    assert.equal(command('alt+1', 'intellij'), 'rocketbrain.desktop.focusProjectToolWindow');
    assert.equal(command('alt+4', 'datagrip'), 'rocketbrain.desktop.focusFilesTool');
    assert.equal(command('shift+escape', 'intellij'), 'workbench.action.closePanel');
    // Escape and Enter for programs that take them as another line; PowerShell has the key itself, and Advanced Settings turn it off.
    const enter = terminal.find(row => row[0] === 'shift+enter');
    assert.deepEqual([enter[1], JSON.parse(enter[3])], ['workbench.action.terminal.sendSequence', { text: '\u001b\r' }]);
    assert.match(enter[2], /config\.rocketbrain\.terminal\.shiftEnterSendsEscape/u); assert.match(enter[2], /terminalShellType != '?pwsh'?/u);
    assert.ok(terminal.every(row => terminalIdeCommands.includes(row[1]) || ['rocketbrain.desktop.switchEditorOrTool',
      'workbench.action.terminal.kill', 'workbench.action.terminal.sendSequence', 'rocketbrain.desktop.quickSwitchScheme'].includes(row[1])),
      'every twin command is in terminal.integrated.commandsToSkipShell, so xterm lets the workbench have the key');
  }
});

// The context value of a tree row is there for its menus only; a key binding that asks for it never works (installed 0.438.0).
test('no key binding asks for the context value of a tree row', () => {
  assert.deepEqual(newBindings.filter(([, , when]) => /\bviewItem\b/u.test(when ?? '')).map(([keys, command]) => `${keys} ${command}`), []);
});

test('Alt+Left and Alt+Right go through the tabs of the editor or of a tool window, and do nothing in a tool window with one tab', () => {
  const { newBindings } = require('../desktop/keyboard-defaults.cjs'), quiet = ['true', 'false'];
  const holds = (when, state) => new Function('state', 'return ' + when.replace(/'[^']*'|[A-Za-z][\w.]*/gu, word => word.startsWith("'") || quiet.includes(word) ? word : `state[${JSON.stringify(word)}]`)
    .replace(/== state\["([^"]+)"\]/gu, (_, word) => `=== ${JSON.stringify(word)}`))(state);
  // The last rule that fits is the one that runs.
  const runs = (key, state) => newBindings.filter(([name, command, when]) => name === key && /\.(?:previousEditor|nextEditor|previousTab|nextTab|previousView|nextView)$/u.test(command) && holds(when, state)).at(-1)?.[1];
  const editing = { editorTextFocus: true, inputFocus: true, editorFocus: true }, tool = tabs => ({ 'rocketbrain.tool.active': true, 'rocketbrain.tool.tabs': tabs });
  for (const mode of ['intellij', 'datagrip']) { const state = more => ({ 'rocketbrain.workspaceMode': mode, ...more });
    assert.deepEqual(['alt+left', 'alt+right'].map(key => runs(key, state(editing))), ['workbench.action.previousEditor', 'workbench.action.nextEditor']);
    assert.deepEqual(['alt+left', 'alt+right'].map(key => runs(key, state(tool(2)))), ['rocketbrain.desktop.tool.previousTab', 'rocketbrain.desktop.tool.nextTab']);
    for (const tabs of [0, 1]) assert.deepEqual(['alt+left', 'alt+right'].map(key => runs(key, state(tool(tabs)))), [undefined, undefined]); }
});

// DataGrip 2026.3 renames a table, view or column of a console in its data source (docs/desktop-04760-console-rename.md); the
// later row is the one Code OSS uses where both apply.
test('Shift+F6 at a table, view or column of a SQL editor opens the Rename window of the data source', () => {
  const rows = evaluateProfile(false).filter(row => row[0] === 'shift+f6' && /refactoring\.rename|renameAtCaret/u.test(row[1]));
  assert.deepEqual(rows.map(row => row[1]), ['rocketbrain.refactoring.rename', 'rocketbrain.sql.renameAtCaret']);
  assert.match(rows[1][2], /editorLangId == sql && rocketbrain\.sql\.modifyAtCaret =~ \/\^\(\?:table\|view\|column\)\$\//u);
});

test('Alt+F8 in a query console opens Evaluate, and the debuggers keep it while a program stops', () => {
  const rows = evaluateProfile(false).filter(row => row[0] === 'alt+f8');
  assert.deepEqual(rows.map(row => row[1]), ['rocketbrain.sql.evaluateExpression', 'rocketbrain.java.evaluateExpression', 'rocketbrain.oracle.evaluateScalar']);
  assert.match(rows[0][2], /editorLangId == sql && \(rocketbrain\.dbFiles\.managedConsoleActive \|\| rocketbrain\.profileConsole && !rocketbrain\.sqlToolbarDataSource\) && debugState != stopped$/u);
  const quick = evaluateProfile(false).filter(row => row[0] === 'ctrl+alt+f8');
  assert.deepEqual(quick.map(row => row[1]), ['rocketbrain.sql.quickEvaluateExpression', 'rocketbrain.java.quickEvaluateExpression', 'rocketbrain.oracle.quickEvaluateScalar']);
  assert.equal(quick[0][2], rows[0][2]);
});

// DataGrip 2026.3 (docs/desktop-04920-explorer-row-keys.md).
test('the keys of a row of Database Explorer work in that tree alone', () => {
  const rows = evaluateProfile(false).filter(row => row[1].startsWith('rocketbrain.db.tree.key.') || row[1].endsWith('.databaseQuickActions'));
  const name = row => row[1].replace(/^.*\./u, '');
  assert.deepEqual(rows.filter(row => !/^ctrl\+shift\+\d$/u.test(row[0])).map(row => [row[0], name(row)]).sort(), [['alt+f1', 'selectIn'], ['ctrl+alt+enter', 'databaseQuickActions'], ['ctrl+alt+shift+f7', 'usageSettings'], ['ctrl+alt+shift+t', 'refactorThis'], ['ctrl+enter', 'showSource'], ['ctrl+f11', 'assignBookmark'],
    ['ctrl+shift+i', 'definition'], ['f11', 'bookmark'], ['shift+enter', 'properties'], ['shift+f4', 'newWindow'], ['space', 'definition']]);
  assert.equal(rows.filter(row => name(row) === 'bookmarkWith').length, 10);
  for (const row of rows) assert.match(row[2], /focusedView == rocketbrain\.databases && rocketbrain\.databaseTreeRow/u, row[0]);
});

// Every row of ours that answers a key in a state: more than one would leave the choice to the order of the rows.
const answering = (rules, chord, state) => rules.filter(item => item.keybinding.label === chord && matchesWhen(item.when?.serialize(), state)).map(item => item.command);

test('each key of a tool window shows the window first and hides it from there, in both modes', () => {
  const at = { inQuickOpen: false, inQuickInput: false, terminalFocus: false, inputFocus: false, editorTextFocus: false, isWorkspaceTrusted: true, gitOpenRepositoryCount: 1 };
  const java = { ...at, 'rocketbrain.workspaceMode': 'intellij' }, database = { ...at, 'rocketbrain.workspaceMode': 'datagrip' };
  for (const compiled of [false, true]) {
    const rules = evaluateProfile(compiled, true);
    for (const [key, mode, view, show] of [['alt+0', java, 'rocketbrain.gitCommit', 'rocketbrain.gitCommit.focus'], ['alt+0', database, 'rocketbrain.gitCommit', 'rocketbrain.gitCommit.focus'],
      ['alt+1', java, 'rocketbrain.project', 'rocketbrain.desktop.focusProjectToolWindow'], ['alt+1', database, 'rocketbrain.databases', 'rocketbrain.desktop.focusDatabaseTool'],
      ['alt+2', java, 'rocketbrain.bookmarks.view', 'rocketbrain.desktop.focusBookmarksToolWindow'],
      ['alt+3', java, 'rocketbrain.java.findResults', 'workbench.view.extension.rocketbrain-find-panel'], ['alt+3', database, 'rocketbrain.java.findResults', 'workbench.view.extension.rocketbrain-find-panel'],
      ['alt+4', java, 'rocketbrain.java.runTool', 'rocketbrain.desktop.focusRunToolWindow'], ['alt+4', database, 'rocketbrain.dbFiles', 'rocketbrain.desktop.focusFilesTool'],
      ['alt+5', java, 'rocketbrain.java.debugTool', 'workbench.view.extension.rocketbrain-java-debug'], ['alt+5', database, 'rocketbrain.java.debugTool', 'workbench.view.extension.rocketbrain-java-debug'],
      ['alt+6', java, 'workbench.panel.markers.view', 'workbench.actions.view.problems'], ['alt+6', database, 'workbench.panel.markers.view', 'workbench.actions.view.problems'],
      ['alt+7', java, 'outline', 'rocketbrain.desktop.focusStructureToolWindow'], ['alt+7', database, 'outline', 'rocketbrain.desktop.focusStructureToolWindow'],
      ['alt+8', java, 'rocketbrain.java.servicesTool', 'rocketbrain.java.servicesTool.focus'], ['alt+8', database, 'rocketbrain.results', 'rocketbrain.showDatabaseOutput'],
      ['alt+9', java, 'rocketbrain.gitLog', 'rocketbrain.vcs.log.show'], ['alt+9', database, 'rocketbrain.gitLog', 'rocketbrain.vcs.log.show']]) {
      const where = `${key} ${mode['rocketbrain.workspaceMode']}`;
      // From the editor and from another tool window the key shows the window and gives it the focus.
      assert.deepEqual(answering(rules, key, { ...mode, inputFocus: true, editorTextFocus: true }), [show], where);
      assert.deepEqual(answering(rules, key, { ...mode, focusedView: 'rocketbrain.todo.view' }), [show], where);
      for (const inputFocus of [false, true]) assert.deepEqual(answering(rules, key, { ...mode, inputFocus, focusedView: view }), ['rocketbrain.desktop.hideActiveToolWindow'], where);
    }
    // The page of Database Output is a webview: with the focus in it no view has it, and the panel it lies over tells the window.
    const page = { ...database, focusedView: '', 'rocketbrain.panelWebviewFocus': true };
    for (const activePanel of ['workbench.view.extension.rocketbrain-query-panel', 'workbench.view.extension.rocketbrain-db-services-panel']) assert.deepEqual(answering(rules, 'alt+8', { ...page, activePanel }), ['rocketbrain.desktop.hideActiveToolWindow'], activePanel);
    // Another page at the bottom, or the output shown while the focus is in the editor: the key shows the output.
    assert.deepEqual(answering(rules, 'alt+8', { ...page, activePanel: 'workbench.view.extension.other' }), ['rocketbrain.showDatabaseOutput']);
    assert.deepEqual(answering(rules, 'alt+8', { ...page, 'rocketbrain.panelWebviewFocus': false, inputFocus: true, editorTextFocus: true, activePanel: 'workbench.view.extension.rocketbrain-query-panel' }), ['rocketbrain.showDatabaseOutput']);
    // Commit… keeps its own key, which ticks the changes and goes to the message.
    for (const mode of [java, database]) assert.deepEqual(answering(rules, 'ctrl+k', { ...mode, inputFocus: true, editorTextFocus: true }), ['rocketbrain.vcs.commit.show']);
    const ddl = { ...database, inputFocus: true, editorTextFocus: true, editorLangId: 'sql', resourceScheme: 'rocketbrain-object-edit', 'rocketbrain.db.objectChanged': true };
    assert.deepEqual(answering(rules, 'ctrl+k', ddl), ['rocketbrain.db.submitObjectSource']);
    assert.deepEqual(answering(rules, 'ctrl+k', { ...ddl, 'rocketbrain.db.objectChanged': false }), []);
    assert.deepEqual(answering(rules, 'ctrl+k', { ...ddl, isWorkspaceTrusted: false }), []);
    // Alt+0 is our Commit window in the Database mode too, not the Source Control view of Code OSS.
    assert.equal(rules.some(item => item.command === 'workbench.view.scm'), false);
  }
});

test('Escape in a tree of a tool window goes to the editor and the find box of Code OSS has no key', () => {
  const tree = { listFocus: true, listHasSelectionOrFocus: true, inputFocus: false, editorTextFocus: false, inQuickInput: false, inQuickOpen: false, terminalFocus: false };
  for (const compiled of [false, true]) {
    // The rows of the lists of Code OSS in the order of their weight, and by name within one, as its registry sorts them.
    const native = [rule('escape', 'list.clear', null, 'listFocus && !inputFocus && listHasSelectionOrFocus'), rule('escape', 'list.closeFind', null, 'listFocus && treeFindOpen'), rule('f3', 'list.find'), rule('ctrl+alt+f', 'list.find'), rule('ctrl+left', 'list.collapseAll'), rule('ctrl+shift+up', 'list.collapseAll'), rule('ctrl+shift+enter', 'list.toggleSelection'), rule('alt+up', 'list.focusAnyUp'), rule('alt+down', 'list.focusAnyDown'), rule('alt+home', 'list.focusAnyFirst')];
    const rules = evaluateProfile(compiled, true, [...incoming, ...native]);
    // The stand-in rules of the editor have no condition here; the rows of the lists and ours are what counts.
    const answering = (all, chord, state) => all.filter(item => /^(?:list|rocketbrain)\./.test(item.command) && item.keybinding.label === chord && matchesWhen(item.when?.serialize(), state)).map(item => item.command);
    // The last row that fits has the key.
    for (const part of ['sideBarFocus', 'auxiliaryBarFocus', 'panelFocus']) assert.equal(answering(rules, 'escape', { ...tree, [part]: true }).at(-1), 'rocketbrain.desktop.tool.focusEditor', part);
    // A list that is not in a tool window drops its selection as before, and a field of a tool window keeps the key.
    assert.deepEqual(answering(rules, 'escape', tree), ['list.clear']);
    assert.deepEqual(answering(rules, 'escape', { ...tree, sideBarFocus: true, inputFocus: true }), []);
    assert.equal(answering(rules, 'escape', { ...tree, sideBarFocus: true, treeFindOpen: true }).at(-1), 'list.closeFind');
    assert.deepEqual(rules.filter(item => item.command === 'list.find' && ['f3', 'ctrl+alt+f'].includes(item.keybinding.label)), []);
    assert.deepEqual(rules.filter(item => item.command === 'list.clear').length, 1, 'only the row of Code OSS: one of ours would come after every other row for Escape');
    for (const key of ['ctrl+left', 'ctrl+shift+up', 'ctrl+shift+enter', 'alt+up', 'alt+down', 'alt+home']) assert.deepEqual(answering(rules, key, tree).filter(name => name.startsWith('list.')), [], key);
  }
});

// Rows of ours come after all rows of Code OSS, whatever weight those have.
test('Escape closes the list of uses, a notification and the message at the caret before anything of a list or of the editor', () => {
  const list = { listFocus: true, listHasSelectionOrFocus: true, inputFocus: false, editorTextFocus: false, inQuickInput: false, inQuickOpen: false, terminalFocus: false };
  const editor = { inQuickInput: false, inQuickOpen: false, terminalFocus: false, inputFocus: true, editorFocus: true, editorTextFocus: true, textInputFocus: true, 'rocketbrain.usagesHighlighted': true };
  for (const compiled of [false, true]) {
    const rules = evaluateProfile(compiled, true, [rule('escape', 'leaveEditorMessage', null, 'messageVisible'), rule('escape', 'list.clear', null, 'listFocus && !inputFocus && listHasSelectionOrFocus'),
      rule('escape', 'closeReferenceSearch', null, 'referenceSearchVisible && !config.editor.stablePeek'), rule('escape', 'notifications.hideToasts', null, 'notificationToastsVisible')]);
    const last = state => rules.filter(item => item.keybinding.label === 'escape' && matchesWhen(item.when?.serialize(), state)).at(-1)?.command;
    assert.equal(last({ ...list, referenceSearchVisible: true }), 'closeReferenceSearch', 'the list of the uses has the focus');
    assert.equal(last({ ...list, notificationToastsVisible: true }), 'notifications.hideToasts');
    assert.equal(last(list), 'list.clear');
    assert.equal(last({ ...editor, messageVisible: true }), 'leaveEditorMessage');
    assert.equal(last(editor), 'rocketbrain.editor.clearUsages', 'the next Escape takes the marks away');
  }
});

test('the rows of the trees answer F4, the usage keys, Delete and the keys of Expand All with one row each', () => {
  const tree = { listFocus: true, inputFocus: false, editorTextFocus: false, inQuickInput: false, inQuickOpen: false, terminalFocus: false, isWorkspaceTrusted: true, workspaceFolderCount: 1, sideBarFocus: true };
  const java = { ...tree, 'rocketbrain.workspaceMode': 'intellij' }, database = { ...tree, 'rocketbrain.workspaceMode': 'datagrip' };
  const project = { ...java, focusedView: 'rocketbrain.project' }, files = { ...database, focusedView: 'rocketbrain.dbFiles' };
  const editor = { editorTextFocus: true, editorFocus: true, textInputFocus: true, inputFocus: true, isWorkspaceTrusted: true, workspaceFolderCount: 1, resourceScheme: 'file' };
  for (const compiled of [false, true]) {
    const rules = evaluateProfile(compiled, true), one = (key, state, command) => assert.deepEqual(answering(rules, key, state), command ? [command] : [], `${key} ${command}`);
    // F4 opens a file with the focus in the editor; a module row keeps its settings.
    one('f4', { ...project, 'rocketbrain.project.fileSelected': true }, 'rocketbrain.project.openSelected');
    one('f4', { ...project, 'rocketbrain.project.directorySelected': true }, 'rocketbrain.project.openModuleSettings');
    // A scratch file and a console are files too, their folder is not.
    one('f4', { ...project, 'rocketbrain.project.specialFileSelected': true }, 'rocketbrain.project.openSpecial');
    one('f4', { ...project, 'rocketbrain.project.specialFileSelected': true, isWorkspaceTrusted: false });
    one('f4', { ...project, 'rocketbrain.project.specialFolderSelected': true }, 'rocketbrain.project.openModuleSettings');
    one('f4', { ...files, 'rocketbrain.dbFiles.fileSelected': true }, 'rocketbrain.desktop.tree.open');
    // A row whose menu searches for it is searched for, and any other file has the hint that nothing was found.
    one('alt+f7', { ...project, 'rocketbrain.project.fileSelected': true, 'rocketbrain.project.usages': true }, 'rocketbrain.java.findRowUsages');
    one('alt+f7', { ...project, 'rocketbrain.project.fileSelected': true }, 'rocketbrain.project.row.findUsages');
    one('alt+f7', { ...project, 'rocketbrain.project.directorySelected': true }); one('alt+f7', { ...project, 'rocketbrain.project.fileSelected': true, isWorkspaceTrusted: false });
    for (const key of ['alt+f7', 'ctrl+alt+shift+f7']) {
      one(key, { ...files, 'rocketbrain.dbFiles.fileSelected': true }, 'rocketbrain.desktop.tree.fileUsages');
      one(key, { ...files, 'rocketbrain.dbFiles.consoleSelected': true });
    }
    for (const mode of [java, database]) {
      const structure = { ...mode, focusedView: 'outline' }, bookmarks = { ...mode, focusedView: 'rocketbrain.bookmarks.view' }, problems = { ...mode, sideBarFocus: false, panelFocus: true, focusedView: 'workbench.panel.markers.view' };
      one('f4', structure, 'rocketbrain.desktop.structure.goTo'); one('ctrl+b', structure, 'rocketbrain.desktop.structure.goTo');
      one('alt+f7', structure, 'rocketbrain.desktop.structure.usages'); one('ctrl+q', structure, 'rocketbrain.desktop.structure.documentation');
      for (const key of ['shift+f6', 'f6', 'alt+delete', 'ctrl+h', 'f11']) one(key, structure, mode === java && 'rocketbrain.desktop.structure.key'); one('ctrl+f11', bookmarks, 'rocketbrain.bookmarks.assignSelected');
      one('delete', bookmarks, 'rocketbrain.bookmarks.deleteSelected'); one('f2', bookmarks, 'rocketbrain.bookmarks.renameSelected'); one('f4', bookmarks, 'rocketbrain.bookmarks.openSelected');
      one('f4', problems, 'list.select');
      // Expand All and Collapse All in any tree; the same keys fold in the editor.
      for (const place of [structure, bookmarks, problems, { ...mode, focusedView: 'rocketbrain.databases' }, { ...mode, focusedView: 'rocketbrain.project' }]) {
        for (const key of ['ctrl+numpad_add', 'ctrl+=']) one(key, place, 'rocketbrain.desktop.tree.expandAll');
        for (const key of ['ctrl+numpad_subtract', 'ctrl+-']) one(key, place, 'list.collapseAll');
      }
      one('ctrl+numpad_add', { ...editor, 'rocketbrain.workspaceMode': mode['rocketbrain.workspaceMode'] }, 'editor.unfold');
      one('ctrl+-', { ...editor, 'rocketbrain.workspaceMode': mode['rocketbrain.workspaceMode'] }, 'editor.fold');
    }
    // The keys of a row of Files. A console has no bookmark and is in no repository.
    for (const key of ['shift+enter', 'shift+f4', 'f11', 'ctrl+f11', 'ctrl+shift+4', 'ctrl+alt+a']) one(key, { ...files, gitOpenRepositoryCount: 1, 'rocketbrain.dbFiles.fileSelected': true }, 'rocketbrain.db.files.rowKey');
    for (const key of ['shift+enter', 'shift+f4', 'f11']) one(key, { ...files, 'rocketbrain.dbFiles.consoleSelected': true }, key !== 'f11' && 'rocketbrain.db.files.rowKey');
    // Safe Delete of a file or a directory of the Project view and of Files.
    one('alt+delete', { ...project, 'rocketbrain.project.directorySelected': true }, 'rocketbrain.project.safeDeleteSelected');
    one('alt+delete', { ...files, 'rocketbrain.dbFiles.fileSelected': true }, 'rocketbrain.project.safeDeleteSelected');
    one('alt+delete', project);
    // Ctrl+F4 closes an editor tab only from the editor: a tool window closes its tab, or hides when it has none.
    const tool = { ...tree, 'rocketbrain.tool.active': true };
    one('ctrl+f4', { ...editor, 'rocketbrain.tool.closable': 0 }, 'workbench.action.closeActiveEditor');
    one('ctrl+f4', { ...tool, 'rocketbrain.tool.closable': 0 }, 'rocketbrain.desktop.hideActiveToolWindow');
    one('ctrl+f4', { ...tool, 'rocketbrain.tool.closable': 2 }, 'rocketbrain.desktop.tool.closeTab');
    // Ctrl+F12 has a popup in every file.
    const text = { ...editor, 'rocketbrain.workspaceMode': 'intellij' };
    for (const editorLangId of ['json', 'xml', 'html', 'http', 'plaintext']) one('ctrl+f12', { ...text, editorLangId }, 'rocketbrain.files.fileStructure');
    one('ctrl+f12', { ...text, editorLangId: 'java' }, 'rocketbrain.java.fileStructure');
    one('ctrl+f12', { ...text, 'rocketbrain.workspaceMode': 'datagrip', editorLangId: 'sql' }, 'rocketbrain.sql.fileStructure');
    one('ctrl+f12', { ...text, 'rocketbrain.workspaceMode': 'datagrip', editorLangId: 'json' }, 'rocketbrain.files.fileStructure');
    // So has a language with a window of its own where that window is not: in the other mode, in the source of a library, in a
    // file that is not saved yet, and in a project that is not trusted.
    for (const editorLangId of ['java', 'kotlin']) {
      one('ctrl+f12', { ...text, 'rocketbrain.workspaceMode': 'datagrip', editorLangId }, 'rocketbrain.files.fileStructure');
      for (const other of [{ resourceScheme: 'jdt' }, { resourceScheme: 'untitled' }, { isWorkspaceTrusted: false }]) one('ctrl+f12', { ...text, editorLangId, ...other }, 'rocketbrain.files.fileStructure');
    }
    one('ctrl+f12', { ...text, editorLangId: 'sql' }, 'rocketbrain.files.fileStructure');
    one('ctrl+f12', { ...text, 'rocketbrain.workspaceMode': 'datagrip', editorLangId: 'sql', isWorkspaceTrusted: false }, 'rocketbrain.files.fileStructure');
    // Under the popup of Alt+Enter a SQL editor has no File Structure, and none of the other files either.
    one('ctrl+f12', { ...text, 'rocketbrain.workspaceMode': 'datagrip', editorLangId: 'sql', codeActionMenuVisible: true });
  }
});
