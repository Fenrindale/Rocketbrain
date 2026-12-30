'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const manifest = require('../package.json');
const { applyDesktopExtensionProfile } = require('../desktop/extension-profile.cjs');
const { createDesktopExtensionProfile, isDesktopExcludedContribution } = require('../src/desktop-extension-profile');

const excluded = [
  'rocketbrain.acp.reviewWorkspaceEdit', 'rocketbrain.acp.compare', 'rocketbrain.acp.reviewDatabase',
  'rocketbrain.acp.savedSession', 'rocketbrain.localCodeModel.enableInline',
  'rocketbrain.localSqlAssistant.compareProposals', 'rocketbrain.keyboardProfile',
  'rocketbrain.contextActions.results', 'rocketbrain.mode.all', 'rocketbrain.useDemo',
  'rocketbrain.sqlNotebook.create',
  'rocketbrain.createDatasetWorkflow', 'rocketbrain.replayDatasetWorkflow', 'rocketbrain.stageDatasetWorkflow',
  'rocketbrain.removeDatasetWorkflow', 'rocketbrain.createDatasetBatch', 'rocketbrain.replayDatasetBatch',
  'rocketbrain.removeDatasetBatch', 'rocketbrain.schema.ddlCapabilities', 'rocketbrain.schema.reviewDistributed',
  'rocketbrain.schema.applyDistributed', 'rocketbrain.schema.recoverDistributed',
];

test('Desktop projection removes exclusive extension contributions and leaves ordinary VSIX unchanged', () => {
  const original = structuredClone(manifest);
  const desktop = applyDesktopExtensionProfile(manifest);
  const contributions = desktop.contributes;
  const commands = new Set(contributions.commands.map(entry => entry.command));
  const menuCommands = Object.values(contributions.menus).flat().flatMap(entry => [entry.command, entry.alt]);
  for (const command of excluded) {
    assert.ok(!commands.has(command), command);
    assert.ok(!menuCommands.includes(command), command);
  }
  for (const settings of ['rocketbrain.acp.agents', 'rocketbrain.localSqlAssistant.endpoint', 'rocketbrain.localCodeModel.model']) {
    assert.ok(!Object.hasOwn(contributions.configuration.properties, settings), settings);
  }
  assert.ok(contributions.notebooks.some(entry => entry.type === 'rocketbrain-jupyter'));
  assert.ok(!contributions.notebooks.some(entry => entry.type === 'rocketbrain-sql-notebook'));
  assert.ok(!desktop.activationEvents.includes('onNotebook:rocketbrain-sql-notebook'));
  assert.ok(!contributions.themes);
  assert.ok(desktop.enabledApiProposals.includes('treeViewActiveItem'));
  assert.ok(!desktop.categories.includes('Themes'));
  const databaseWelcome = contributions.viewsWelcome.find(entry => entry.view === 'rocketbrain.databases');
  assert.ok(databaseWelcome?.contents.includes('Create Data Source'));
  assert.ok(databaseWelcome.contents.includes('command:rocketbrain.connections.add?%5B%22mysql%22%5D'));
  assert.ok(databaseWelcome.contents.includes('command:rocketbrain.connections.add?%5B%22mariadb%22%5D'));
  assert.ok(!databaseWelcome.contents.includes('PostgreSQL'));
  assert.ok(contributions.viewsContainers.activitybar.some(container => container.id === 'rocketbrain-database-files'));
  assert.equal(contributions.views['rocketbrain-database-files']?.[0]?.id, 'rocketbrain.dbFiles');
  assert.equal(contributions.views.explorer?.some(view => view.id === 'rocketbrain.dbFiles') ?? false, false);
  for (const [menu, id] of [['editor/context', 'rocketbrain.sql.copyReference'],
    ['explorer/context', 'rocketbrain.desktop.copySelectedFileReference'],
    ['view/item/context', 'rocketbrain.connections.copyReference']]) {
    assert.ok(commands.has(id));
    assert.ok(contributions.menus[menu].some(entry => entry.command === id && entry.when.includes('datagrip')));
    assert.equal(contributions.commands.find(entry => entry.command === id).title, 'Copy Reference');
  }
  assert.ok(contributions.menus['view/item/context'].some(entry =>
    entry.command === 'rocketbrain.db.explorer.copyReference' &&
    entry.when.includes('view == rocketbrain.databases')));
  assert.ok(!contributions.menus['view/item/context'].some(entry =>
    entry.command === 'rocketbrain.connections.copyReference' &&
    entry.when.includes('view == rocketbrain.databases')));
  assert.equal(original.contributes.commands.find(entry => entry.command === 'rocketbrain.db.copyObjectReference').title,
    'Copy Qualified Database Name');
  for (const [menu,id,title] of [['editor/context','rocketbrain.java.copyReference','Copy Reference'],
    ['view/item/context','rocketbrain.project.copyReference','Copy Reference'],
    ['view/item/context','rocketbrain.project.copyPath','Copy Absolute Path']]) {
    assert.ok(contributions.menus[menu].some(entry=>entry.command===id && entry.when.includes('intellij')));
    assert.equal(contributions.commands.find(entry=>entry.command===id).title,title);
  }
  for (const id of ['rocketbrain-java-run', 'rocketbrain-java-services']) {
    assert.ok(contributions.viewsContainers.panel.some(item => item.id === id));
    assert.equal(contributions.views[id][0].when, id === 'rocketbrain-java-run' ? 'rocketbrain.workspaceMode == intellij || rocketbrain.databaseRunWindow'
      : 'rocketbrain.workspaceMode == intellij');
    assert.equal(contributions.views[id][0].type, undefined, 'the workbench draws it');
    if (id === 'rocketbrain-java-run') {
      assert.deepEqual(contributions.views[id].map(view => view.id),
        ['rocketbrain.java.runTool']);
      assert.deepEqual(original.contributes.views[id].map(view => view.id),
        ['rocketbrain.java.runTool']);
    } else {
      assert.deepEqual(contributions.views[id].map(view => view.id), ['rocketbrain.java.servicesTool']);
      assert.equal(original.contributes.views[id], undefined);
    }
  }
  assert.ok(!contributions.viewsContainers.panel.some(item => item.id === 'rocketbrain-agent-sessions'));
  assert.equal(contributions.views['rocketbrain-agent-sessions'], undefined);
  assert.ok(![...commands].some(command => command.startsWith('rocketbrain.agentSessions.')));
  assert.ok(!Object.keys(contributions.configuration.properties).some(id =>
    id.startsWith('rocketbrain.agentSessions.')));
  assert.ok(!Object.values(contributions.menus).flat().some(item =>
    item.command?.startsWith('rocketbrain.agentSessions.')));
  for (const language of ['[java]', '[sql]']) assert.equal(contributions.configurationDefaults[language]['editor.wordBasedSuggestions'], 'off');
  assert.equal(contributions.configurationDefaults['[sql]']['editor.suggest.matchOnWordStartOnly'], false, 'a name is found by letters out of its middle');
  assert.equal(contributions.configurationDefaults['workbench.startupEditor'], 'none');
  assert.equal(contributions.configurationDefaults['window.commandCenter'], false);
  assert.equal(contributions.configurationDefaults['workbench.localHistory.enabled'], false);
  assert.equal(contributions.configurationDefaults['workbench.layoutControl.enabled'], false);
  assert.equal(contributions.configurationDefaults['chat.disableAIFeatures'], true);
  assert.equal(contributions.configurationDefaults['extensions.ignoreRecommendations'], true);
  assert.equal(contributions.configurationDefaults['workbench.editor.limit.enabled'], true);
  assert.equal(contributions.configurationDefaults['workbench.editor.limit.value'], 10);
  assert.equal(contributions.configurationDefaults['workbench.editor.limit.perEditorGroup'], true);
  // Settings > Appearance defaults of the originals (docs/desktop-02240-settings-appearance.md).
  assert.equal(contributions.configurationDefaults['workbench.tree.renderIndentGuides'], 'none');
  assert.equal(contributions.configurationDefaults['workbench.list.smoothScrolling'], true);
  assert.equal(contributions.configurationDefaults['files.autoSave'], 'onWindowChange');
  assert.equal(contributions.configurationDefaults['files.readonlyFromPermissions'], true, 'the Reader mode is for such files');
  // Settings > Editor > General > On Save: trailing spaces go, but in Markdown two of them break a line.
  assert.deepEqual([contributions.configurationDefaults['files.trimTrailingWhitespace'], contributions.configurationDefaults['[markdown]']['files.trimTrailingWhitespace']], [true, false]);
  // Settings > Editor > Emmet: the originals expand an abbreviation with Tab.
  assert.equal(contributions.configurationDefaults['emmet.triggerExpansionOnTab'], true);
  // Settings > Editor > General defaults of the originals (docs/desktop-02460-editor-general.md).
  assert.equal(contributions.configurationDefaults['editor.scrollBeyondLastLine'], false);
  // orig-idea/code-style-0291: Tabs and Indents of JSON (4, 2) and Shell Script (2, 2), Spaces and Punctuation of JavaScript, HTML > Other.
  assert.deepEqual(contributions.configurationDefaults['[json]'], { 'editor.indentSize': 2 });
  assert.deepEqual(contributions.configurationDefaults['[shellscript]'], { 'editor.tabSize': 2, 'editor.indentSize': 2 });
  assert.equal(contributions.configurationDefaults['javascript.format.insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces'], false);
  assert.equal(contributions.configurationDefaults['typescript.preferences.quoteStyle'], 'double');
  assert.equal(contributions.configurationDefaults['html.format.wrapAttributes'], 'aligned-multiple');
  assert.equal(contributions.configurationDefaults['html.format.maxPreserveNewLines'], 2);
  assert.deepEqual(['workbench.editor.useModal', 'extensions.allowOpenInModalEditor'].map(key => contributions.configurationDefaults[key]), ['off', false]);
  // Editor > General > Code Completion > Popup, "Show suggestions as you type": the list waits for no grey text, in any language of ours.
  assert.deepEqual(contributions.configurationDefaults['editor.quickSuggestions'], { other: 'on', comments: 'off', strings: 'off' });
  assert.deepEqual(Object.entries(contributions.configurationDefaults).filter(([key, value]) => key.startsWith('[') && Object.hasOwn(value, 'editor.quickSuggestions')).map(([key]) => key), []);
  // desktop/workbench/rocketbrainRecordedPages.ts: Smart Keys > HTML/CSS, Markdown and TypeScript as both originals start.
  assert.equal(contributions.configurationDefaults['editor.linkedEditing'], true);
  // Editor > Inlay Hints: rounded boxes, literal arguments with names, and types where the code has none.
  assert.equal(contributions.configurationDefaults['editor.inlayHints.padding'], true);
  for (const section of ['javascript', 'typescript']) {
    assert.equal(contributions.configurationDefaults[`${section}.inlayHints.parameterNames.enabled`], 'literals');
    assert.equal(contributions.configurationDefaults[`${section}.inlayHints.variableTypes.enabled`], true);
  }
  assert.equal(contributions.configurationDefaults['markdown.preview.fontSize'], 13);
  assert.equal(contributions.configurationDefaults['js/ts.tsserver.experimental.enableProjectDiagnostics'], true);
  assert.equal(contributions.configurationDefaults['editor.cursorSurroundingLines'], 1);
  assert.equal(contributions.configurationDefaults['editor.smoothScrolling'], true);
  // Settings > Editor > Code Editing (docs/desktop-02470-code-editing.md).
  assert.equal(contributions.configurationDefaults['editor.hover.delay'], 500);
  assert.equal(contributions.configurationDefaults['editor.codeActionWidget.showHeaders'], false);
  // An extension cannot set an application setting's default; the workbench sets the exit confirmation.
  assert.equal(contributions.configurationDefaults['window.confirmBeforeClose'], undefined);
  assert.equal(contributions.configurationDefaults['workbench.editor.limit.excludeDirty'], false);
  assert.equal(contributions.configurationDefaults['[java]']['editor.codeLens'], false);
  // Editor > Font sets one line height for every editor, as in the originals.
  assert.equal(contributions.configurationDefaults['[java]']['editor.lineHeight'], undefined);
  assert.ok(contributions.configurationDefaults['terminal.integrated.commandsToSkipShell'].includes('rocketbrain.desktop.toggleToolWindows'));
  assert.ok(contributions.configurationDefaults['terminal.integrated.commandsToSkipShell'].includes('rocketbrain.desktop.switchEditorOrTool'),
    'Ctrl+Tab opens the Switcher while the terminal has focus');
  assert.ok(!contributions.configurationDefaults['terminal.integrated.commandsToSkipShell'].includes('rocketbrain.desktop.homeRecentFiles'),
    'Ctrl+E goes to the shell');
  assert.deepEqual(applyDesktopExtensionProfile(desktop), desktop);
  assert.deepEqual(manifest, original);
});

test('Desktop projection preserves Java, database, navigation, settings and updater actions', () => {
  const { contributes } = applyDesktopExtensionProfile(manifest);
  const commands = new Set(contributes.commands.map(entry => entry.command));
  for (const command of [
    'rocketbrain.java.workbench.build', 'rocketbrain.java.workbench.debug',
    'rocketbrain.spring.beans', 'rocketbrain.jpa.console.run', 'rocketbrain.java.findUsages',
    'rocketbrain.connections.add', 'rocketbrain.openConsole', 'rocketbrain.runQuery', 'rocketbrain.commit',
    'rocketbrain.disconnect', 'rocketbrain.showQueryResults', 'rocketbrain.showDatabaseOutput', 'rocketbrain.db.runFederatedSelect',
    'rocketbrain.schema.compareSnapshot', 'rocketbrain.schema.applyMigration',
    'rocketbrain.searchEverywhere', 'rocketbrain.desktop.checkForUpdates',
    'rocketbrain.mode.intellij', 'rocketbrain.mode.datagrip',
  ]) {
    assert.ok(commands.has(command), command);
  }
  const expectedViews = structuredClone(manifest.contributes.views);
  expectedViews['rocketbrain-query-panel'].find(view => view.id === 'rocketbrain.results').name = 'Database Output';
  // DataGrip has no second view under Database Explorer.
  expectedViews['rocketbrain-database'].find(view => view.id === 'rocketbrain.schemaCatalog').when = 'false';
  delete expectedViews['rocketbrain-java-run'];
  delete expectedViews['rocketbrain-java-services'];
  const { 'rocketbrain-java-run': run, 'rocketbrain-java-services': services, 'rocketbrain-hierarchy': hierarchy, 'rocketbrain-coverage': coverage, 'rocketbrain-java-cover': cover, 'rocketbrain-json-path': jsonPath, 'rocketbrain-messages': messages,
    'rocketbrain-dependencies': dependencies, 'rocketbrain-module-dependencies': modules, 'rocketbrain-endpoints': endpoints, 'rocketbrain-database-changes': databaseChanges,
    ...sharedViews } = contributes.views;
  assert.ok(run && services);
  // The Hierarchy and the Coverage window stand on the right in IntelliJ IDEA and in DataGrip. DataGrip has no window of covered programs.
  assert.deepEqual(contributes.viewsContainers.secondarySidebar.map(container => [container.id, container.title]), [['rocketbrain-hierarchy', 'Hierarchy'], ['rocketbrain-json-path', 'Evaluate JSONPath'], ['rocketbrain-module-dependencies', 'Module Dependencies'], ['rocketbrain-endpoints', 'Endpoints'], ['rocketbrain-coverage', 'Coverage']]);
  assert.deepEqual([...coverage, ...cover].map(view => [view.id, view.when]), [['rocketbrain.java.coverage', undefined], ['rocketbrain.java.coverTool', 'rocketbrain.workspaceMode == intellij']]);
  assert.deepEqual([...jsonPath, ...messages, ...dependencies, ...modules, ...endpoints].map(view => [view.id, view.when]), ['rocketbrain.jsonPath', 'rocketbrain.messages', 'rocketbrain.dependencies', 'rocketbrain.moduleDependencies', 'rocketbrain.endpoints'].map(id => [id, 'rocketbrain.workspaceMode != datagrip']));
  assert.deepEqual(hierarchy.map(view => [view.id, view.when]), [['rocketbrain.java.hierarchy', undefined]]);
  // Database Changes stands below, in DataGrip only.
  assert.deepEqual(databaseChanges.map(view => [view.id, view.when]), [['rocketbrain.databaseChanges', 'rocketbrain.workspaceMode == datagrip']]);
  assert.ok(contributes.viewsContainers.panel.some(container => container.id === 'rocketbrain-database-changes'));
  assert.deepEqual(sharedViews, expectedViews);
  assert.deepEqual(contributes.views.rocketbrain.map(view => view.id), ['rocketbrain.project']);
  assert.deepEqual(contributes.views['rocketbrain-database'].map(view => view.id),
    ['rocketbrain.databases', 'rocketbrain.schemaCatalog', 'rocketbrain.connections']);
  assert.equal(contributes.views['rocketbrain-database'].find(view => view.id === 'rocketbrain.connections').when,
    'rocketbrain.workspaceMode == all');
  // The workbench draws DataGrip's Database Explorer toolbar. The extension's buttons leave it, and their commands stay for Find Action.
  assert.deepEqual(contributes.menus['view/title'].filter(entry => /\bview == rocketbrain\.databases\b/.test(entry.when || '')), []);
  assert.ok(contributes.menus['view/title'].some(entry => entry.submenu === 'rocketbrain.db.schemaToolsMenu' &&
    entry.when.startsWith('view == rocketbrain.schemaCatalog && ')));
  for (const command of ['rocketbrain.db.explorer.newObject', 'rocketbrain.connections.openDedicatedConsole',
    'rocketbrain.connections.edit', 'rocketbrain.connections.refresh', 'rocketbrain.connections.import',
    'rocketbrain.connections.export', 'rocketbrain.connections.disconnect', 'rocketbrain.jdbc.addDriver']) {
    assert.ok(commands.has(command), command);
    assert.ok(!(contributes.menus.commandPalette || []).some(entry => entry.command === command && entry.when === 'false'), command);
  }
  assert.ok(!contributes.menus['view/title'].some(entry =>
    entry.command === 'rocketbrain.connections.add' && entry.when.includes('view == rocketbrain.databases')),
  'Database Explorer keeps one New button instead of a second Add button');
  for (const command of ['rocketbrain.connections.connect', 'rocketbrain.connections.openDedicatedConsole',
    'rocketbrain.connections.copyReference', 'rocketbrain.connections.edit', 'rocketbrain.connections.remove']) {
    assert.ok(contributes.menus['view/item/context'].some(entry => entry.command === command &&
      entry.when.includes('view == rocketbrain.connections')), command);
  }
  for (const command of ['rocketbrain.db.explorer.newConsole',
    'rocketbrain.db.explorer.properties', 'rocketbrain.db.explorer.removeSource',
    'rocketbrain.db.explorer.copyReference']) {
    assert.ok(contributes.menus['view/item/context'].some(entry => entry.command === command &&
      entry.when.includes('view == rocketbrain.databases') &&
      (entry.when.includes('viewItem == rocketbrain.connectionProfile') || entry.when.includes('(?:jdbc|connection|') ||
        entry.when.includes('connectionProfile(?:Active)?'))), command);
  }
  // Every engine has the same rows, and no row has buttons of its own.
  assert.ok(!contributes.menus['view/item/context'].some(entry => /^rocketbrain\.(?:jdbc|oracle|h2|hsqldb|derby|cockroach|firebird|clickhouse|sqlServer)\.(?:openProfile|openSaved|newQuery|close|disconnect)$/u.test(entry.command)));
  assert.deepEqual(contributes.views['rocketbrain-java-tools'].map(view => view.id),
    ['rocketbrain.analysis', 'rocketbrain.javaProjects', 'rocketbrain.kotlinCoroutines']);
  assert.deepEqual(contributes.views['rocketbrain-infrastructure'].map(view => view.id),
    ['rocketbrain.sshWorkspace', 'rocketbrain.docker', 'rocketbrain.kubernetes']);
  assert.equal(contributes.viewsContainers.panel.find(container => container.id === 'rocketbrain-query-panel').title, 'Database Output');
  assert.deepEqual(contributes.debuggers, manifest.contributes.debuggers);
  assert.deepEqual(contributes.languages, manifest.contributes.languages);
  assert.deepEqual(contributes.grammars, manifest.contributes.grammars);
  assert.deepEqual(contributes.breakpoints, manifest.contributes.breakpoints);
  const shortcuts = contributes.keybindings.map(({ key, command }) => [key, command]);
  assert.ok(manifest.contributes.keybindings.some(({ key, command }) => key === 'ctrl+enter' && command === 'rocketbrain.runQuery'));
  assert.ok(!shortcuts.some(([, command]) => command === 'rocketbrain.runQuery'));
  for (const [command, language] of [
    ['rocketbrain.jpa.console.run', 'rocketbrain-jpql'], ['rocketbrain.duckdb.run', 'duckdb-sql'],
    ['rocketbrain.sqlite.run', 'rocketbrain-sqlite'], ['rocketbrain.jdbc.run', 'rocketbrain-jdbc'],
  ]) {
    const shortcut = contributes.keybindings.find(binding => binding.command === command);
    assert.equal(shortcut.key, 'ctrl+enter');
    assert.ok(shortcut.when.split(' && ').includes('editorLangId == ' + language));
  }
  assert.ok(shortcuts.some(([key, command]) => key === 'shift+f6' && command === 'editor.action.rename') === false, 'the desktop app has a Rename of its own');
  assert.ok(shortcuts.some(([key, command]) => key === 'alt+enter' && command === 'editor.action.quickFix'));
  const f4 = contributes.keybindings.filter(({ key }) => key === 'f4');
  assert.deepEqual(f4.map(({ command }) => command),
    ['rocketbrain.db.explorer.openSelectedDefaultConsole']);
  assert.ok(f4[0].when.includes('rocketbrain.workspaceMode == datagrip'));
  assert.ok(f4[0].when.includes('focusedView == rocketbrain.databases'));
  assert.ok(f4[0].when.includes('rocketbrain.db.explorer.consoleSourceSelected'));
  assert.ok(shortcuts.every(([, command]) => command !== 'rocketbrain.searchEverywhere'));
  assert.ok(contributes.keybindings.every(rule =>
    !rule.when?.includes('rocketbrain.keyboardProfile.enabled') && !rule.key.startsWith('ctrl+k ')));
});

test('removed commands cannot be reached by a stale user binding or an extension API call on Desktop', async () => {
  const handlers = new Map();
  class Disposable {
    constructor(dispose) { this.dispose = dispose; }
  }
  const register = (id, handler) => {
    handlers.set(id, handler);
    return new Disposable(() => handlers.delete(id));
  };
  const host = { Disposable, commands: {
    registerCommand: register,
    registerTextEditorCommand: register,
    async getCommands() { return [...handlers.keys()]; },
    async executeCommand(id, ...args) {
      if (!handlers.has(id)) throw new Error('command not found: ' + id);
      return handlers.get(id)(...args);
    },
  } };
  const context = { extension: { packageJSON: applyDesktopExtensionProfile(manifest) } };
  const desktop = createDesktopExtensionProfile(host, context);
  assert.equal(createDesktopExtensionProfile(host, {}).vscode, host);
  assert.equal(createDesktopExtensionProfile(host, {}).desktop, false);
  assert.equal(createDesktopExtensionProfile(host, {}).allows('codeModel'), true);
  assert.equal(desktop.allows('codeModel'), false);
  assert.equal(desktop.desktop, true);
  assert.equal(desktop.allows('sqlNotebook'), false);
  assert.equal(desktop.allows('sampleData'), false);
  assert.equal(desktop.allows('datasetWorkflows'), false);
  assert.equal(desktop.allows('distributedSchema'), false);
  assert.equal(desktop.allows('java'), true);
  for (const id of [...excluded, 'rocketbrain.acp.futureCommand']) {
    const disposable = desktop.vscode.commands.registerCommand(id, () => assert.fail('Removed handler ran.'));
    assert.ok(isDesktopExcludedContribution(id));
    assert.ok(!(await desktop.vscode.commands.getCommands()).includes(id));
    await assert.rejects(desktop.vscode.commands.executeCommand(id), /command not found/);
    disposable.dispose();
  }
  desktop.vscode.commands.registerTextEditorCommand('rocketbrain.localCodeModel.edit', () => assert.fail('Removed editor handler ran.'));
  await assert.rejects(desktop.vscode.commands.executeCommand('rocketbrain.localCodeModel.edit'), /command not found/);
  const subscription = desktop.vscode.commands.registerCommand('rocketbrain.runQuery', value => value);
  assert.equal(await desktop.vscode.commands.executeCommand('rocketbrain.runQuery', 42), 42);
  subscription.dispose();
  assert.deepEqual(await desktop.vscode.commands.getCommands(), []);
});

// Without the language in contributes.breakpoints neither the gutter nor Ctrl+F8 sets a breakpoint.
test('a breakpoint can be set in every language that has a debugger', () => {
  const { breakpoints, debuggers } = applyDesktopExtensionProfile(structuredClone(require('../package.json'))).contributes;
  const languages = new Set(breakpoints.map(item => item.language));
  assert.deepEqual(debuggers.flatMap(item => item.languages ?? []).filter(language => !languages.has(language)), []);
  assert.ok(languages.has('java'));
});
