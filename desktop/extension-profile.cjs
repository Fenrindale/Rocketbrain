'use strict';

const fs = require('node:fs');
const { desktopProfileVersion, isDesktopExcludedContribution } = require('../src/desktop-extension-profile');
const { terminalIdeCommands } = require('./keyboard-defaults.cjs');

function desktopMenuEntry(entry) {
  if (isDesktopExcludedContribution(entry.command)) return [];
  if (!isDesktopExcludedContribution(entry.alt)) return [entry];
  const { alt, ...primary } = entry;
  return [primary];
}

// Database Explorer's toolbar is DataGrip's, drawn by the workbench (desktop/workbench/rocketbrainTitlebar.ts); the extension's
// own buttons leave it. One shared with Schema Catalog stays there.
function databaseExplorerTitle(entry) {
  const when = entry.when || '';
  if (!/\bview == rocketbrain\.databases\b/.test(when)) return [entry];
  const shared = '(view == rocketbrain.databases || view == rocketbrain.schemaCatalog)';
  return when.includes(shared) ? [{ ...entry, when: when.replace(shared, 'view == rocketbrain.schemaCatalog') }] : [];
}

// The Find tool window is drawn by the workbench too (desktop/workbench/rocketbrainFindWindow.ts), with its own buttons and menu.
const findResultsEntry = entry => !/\bview == rocketbrain\.java\.findResults\b/.test(entry.when || '');

function desktopKeybinding(binding) {
  if (isDesktopExcludedContribution(binding.command)) return false;
  // Shift+F6 runs the Rename of the desktop app, in the editor and in its window.
  if (['rocketbrain.searchEverywhere', 'rocketbrain.runQuery', 'rocketbrain.recentFiles', 'editor.action.rename'].includes(binding.command)) return false;
  if (/\brocketbrain\.keyboardProfile\.enabled\b/.test(binding.when || '')) return false;
  // Desktop has separate native workspace actions and no Rocketbrain chord layer.
  return !['key', 'win', 'linux', 'mac'].some(platform =>
    /^(?:ctrl|cmd)\+k\s/i.test(binding[platform] || ''));
}

function contributeCopyReference(contributions) {
  const contexts = [
    ['rocketbrain.sql.copyReference', 'editor/context', 'editorLangId == sql'],
    ['rocketbrain.desktop.copySelectedFileReference', 'explorer/context', 'resourceScheme == file'],
    ['rocketbrain.connections.copyReference', 'view/item/context',
      'view == rocketbrain.connections && viewItem == rocketbrain.connectionProfile'],
    ['rocketbrain.java.copyReference','editor/context','resourceScheme == file','intellij'],
    ['rocketbrain.project.copyReference','view/item/context','view == rocketbrain.project','intellij'],
    ['rocketbrain.project.copyPath','view/item/context','view == rocketbrain.project','intellij','Copy Absolute Path']
  ];
  contributions.menus.commandPalette ??= [];
  for (const [command, menu, when, mode = 'datagrip', title = 'Copy Reference'] of contexts) {
    const availability = 'rocketbrain.workspaceMode == ' + mode +
      (command === 'rocketbrain.project.copyPath' ? '' : ' && isWorkspaceTrusted');
    const existing = contributions.commands.find(candidate => candidate.command === command);
    if (existing) existing.title = title;
    else {
      contributions.commands.push({ command, title, category: mode === 'intellij' ? 'Java' : 'Database', enablement: availability });
      contributions.menus.commandPalette.push({ command, when: 'false' });
    }
    contributions.menus[menu] ??= [];
    const context = availability + ' && ' + when;
    if (!contributions.menus[menu].some(entry => entry.command === command && entry.when === context)) {
      contributions.menus[menu].push({ command, when: context, group: 'copy@2' });
    }
  }
  const catalogCommand = contributions.commands.find(entry => entry.command === 'rocketbrain.schemaCatalog.copyReference');
  if (catalogCommand) catalogCommand.title = 'Copy Reference';
}

function desktopConfiguration(configuration) {
  if (!configuration.properties) return configuration;
  const properties = Object.fromEntries(
    Object.entries(configuration.properties).filter(([id]) => !isDesktopExcludedContribution(id)));
  return { ...configuration, properties };
}

function applyDesktopExtensionProfile(manifest) {
  if (manifest.name !== 'rocketbrain' || manifest.publisher !== 'rocketbrain-local' || !manifest.contributes) {
    throw new Error('Expected the bundled Rocketbrain extension manifest.');
  }
  const result = structuredClone(manifest);
  const contributions = result.contributes;
  result.rocketbrainDesktopProfile = { version: desktopProfileVersion };
  result.enabledApiProposals = [...new Set([...(result.enabledApiProposals || []), 'treeViewActiveItem'])];
  result.activationEvents = (result.activationEvents || []).filter(event =>
    !isDesktopExcludedContribution(event.slice(event.indexOf(':') + 1)));
  result.categories = (result.categories || []).filter(category => category !== 'Themes');
  const trust = result.capabilities?.untrustedWorkspaces;
  if (trust) trust.description = 'Java project import and network database sessions require a trusted workspace.';
  if (trust?.restrictedConfigurations) {
    trust.restrictedConfigurations = trust.restrictedConfigurations.filter(id => !isDesktopExcludedContribution(id));
  }
  contributions.notebooks = (contributions.notebooks || []).filter(entry => !isDesktopExcludedContribution(entry.type));
  contributions.commands = (contributions.commands || []).filter(entry => !isDesktopExcludedContribution(entry.command));
  // Without a selection the desktop app asks which expression is meant.
  for (const entry of contributions.commands) if (/^rocketbrain\.java\.extract(?:Constant|Variable|Field)$/.test(entry.command) && entry.enablement) entry.enablement = entry.enablement.replace(' && editorHasSelection', ' && !editorReadonly');
  for (const container of contributions.viewsContainers?.panel || []) {
    if (container.id === 'rocketbrain-query-panel') container.title = 'Database Output';
  }
  for (const view of contributions.views?.['rocketbrain-query-panel'] || []) {
    if (view.id === 'rocketbrain.results') view.name = 'Database Output';
  }
  // Database Explorer is one tree in DataGrip; it already holds what the Schema Catalog view lists.
  for (const view of contributions.views?.['rocketbrain-database'] || []) {
    if (view.id === 'rocketbrain.schemaCatalog') view.when = 'false';
  }
  contributions.viewsContainers ??= {};
  contributions.viewsContainers.panel ??= [];
  contributions.views ??= {};
  for (const [id, name, viewId] of [
    ['rocketbrain-java-run', 'Run', 'rocketbrain.java.runTool'],
    ['rocketbrain-java-services', 'Services', 'rocketbrain.java.servicesTool']
  ]) {
    if (!contributions.viewsContainers.panel.some(container => container.id === id)) {
      contributions.viewsContainers.panel.push({ id, title: name, icon: 'media/rocketbrain.svg' });
    }
    const existing = contributions.views[id] || [];
    contributions.views[id] = [
      // The workbench draws both itself. The Database mode gets the Run window once a Database Script ran.
      { id: viewId, name,
        when: id === 'rocketbrain-java-run' ? 'rocketbrain.workspaceMode == intellij || rocketbrain.databaseRunWindow' : 'rocketbrain.workspaceMode == intellij' },
      ...existing.filter(view => view.id !== viewId)
    ];
  }
  // The workbench draws the Hierarchy window; outside the desktop app there is a tree of the editor's own.
  contributions.viewsContainers.secondarySidebar = [{ id: 'rocketbrain-hierarchy', title: 'Hierarchy', icon: 'media/rocketbrain.svg' },
    { id: 'rocketbrain-json-path', title: 'Evaluate JSONPath', icon: 'media/rocketbrain.svg' }, { id: 'rocketbrain-module-dependencies', title: 'Module Dependencies', icon: 'media/rocketbrain.svg' }, { id: 'rocketbrain-endpoints', title: 'Endpoints', icon: 'media/rocketbrain.svg' }, { id: 'rocketbrain-coverage', title: 'Coverage', icon: 'media/rocketbrain.svg' }];
  // DataGrip opens both on the right too (orig-dg/pages-0338), empty until a hierarchy or a coverage report is asked for.
  contributions.views['rocketbrain-hierarchy'] = [{ id: 'rocketbrain.java.hierarchy', name: 'Hierarchy' }];
  // It draws the coverage, and the programs that ran with it, too.
  contributions.views['rocketbrain-coverage'] = [{ id: 'rocketbrain.java.coverage', name: 'Coverage' }];
  contributions.viewsContainers.panel = [...contributions.viewsContainers.panel.filter(item => !['rocketbrain-java-cover', 'rocketbrain-messages', 'rocketbrain-dependencies', 'rocketbrain-database-changes'].includes(item.id)), { id: 'rocketbrain-java-cover', title: 'Cover', icon: 'media/rocketbrain.svg' }, { id: 'rocketbrain-messages', title: 'Messages', icon: 'media/rocketbrain.svg' },
    { id: 'rocketbrain-dependencies', title: 'Dependency Viewer', icon: 'media/rocketbrain.svg' }, { id: 'rocketbrain-database-changes', title: 'Database Changes', icon: 'media/rocketbrain.svg' }];
  contributions.views['rocketbrain-json-path'] = [{ id: 'rocketbrain.jsonPath', name: 'Evaluate JSONPath', when: 'rocketbrain.workspaceMode != datagrip' }];
  contributions.views['rocketbrain-messages'] = [{ id: 'rocketbrain.messages', name: 'Messages', when: 'rocketbrain.workspaceMode != datagrip' }];
  contributions.views['rocketbrain-dependencies'] = [{ id: 'rocketbrain.dependencies', name: 'Dependency Viewer', when: 'rocketbrain.workspaceMode != datagrip' }];
  // The workbench draws Endpoints (desktop/workbench/rocketbrainEndpointsWindow.ts); DataGrip has no such tool window.
  contributions.views['rocketbrain-endpoints'] = [{ id: 'rocketbrain.endpoints', name: 'Endpoints', when: 'rocketbrain.workspaceMode != datagrip' }];
  // The workbench draws Database Changes (desktop/workbench/rocketbrainDatabaseChangesWindow.ts); IntelliJ IDEA has no such tool window.
  contributions.views['rocketbrain-database-changes'] = [{ id: 'rocketbrain.databaseChanges', name: 'Database Changes', when: 'rocketbrain.workspaceMode == datagrip' }];
  contributions.views['rocketbrain-module-dependencies'] = [{ id: 'rocketbrain.moduleDependencies', name: 'Module Dependencies', when: 'rocketbrain.workspaceMode != datagrip' }];
  contributions.views['rocketbrain-java-cover'] = [{ id: 'rocketbrain.java.coverTool', name: 'Cover', when: 'rocketbrain.workspaceMode == intellij' }];
  contributions.keybindings = (contributions.keybindings || []).filter(desktopKeybinding);
  contributions.menus = Object.fromEntries(Object.entries(contributions.menus || {})
    .map(([id, entries]) => [id, entries.flatMap(desktopMenuEntry).filter(findResultsEntry).flatMap(entry => id === 'view/title' ? databaseExplorerTitle(entry) : [entry])])
    .filter(([, entries]) => entries.length > 0));
  contributeCopyReference(contributions);
  contributions.viewsWelcome = (contributions.viewsWelcome || [])
    .filter(entry => ![...entry.contents.matchAll(/\bcommand:([^?)\s]+)/g)]
      .some(([, id]) => isDesktopExcludedContribution(id)))
    .map(entry => entry.view === 'rocketbrain.databases' && entry.contents.includes('local sample')
      ? { ...entry, contents: 'Create Data Source\n[MySQL](command:rocketbrain.connections.add?%5B%22mysql%22%5D)\n[MariaDB](command:rocketbrain.connections.add?%5B%22mariadb%22%5D)\n[Choose Data Source…](command:rocketbrain.connections.add)' }
      : entry);
  if (Array.isArray(contributions.configuration)) {
    contributions.configuration = contributions.configuration.map(desktopConfiguration);
  } else if (contributions.configuration) {
    contributions.configuration = desktopConfiguration(contributions.configuration);
  }
  // A closing sign is typed over the one that stands there, and Backspace takes both signs of an empty pair, whoever typed them
  // (docs/desktop-04860-smart-keys.md).
  const typedOver = { 'editor.autoClosingOvertype': 'always', 'editor.autoClosingDelete': 'always' };
  contributions.configurationDefaults = {
    ...contributions.configurationDefaults,
    '[java]': {
      ...(contributions.configurationDefaults?.['[java]'] ?? {}),
      'editor.codeLens': false, 'editor.wordBasedSuggestions': 'off', ...typedOver,
    },
    // The originals complete Java and SQL from what they know of the code and the database, never with any word of the text.
    // DataGrip lists a name also for letters out of its middle, which src/db/sql-suggest.js puts behind those that begin with them.
    '[sql]': { ...(contributions.configurationDefaults?.['[sql]'] ?? {}), 'editor.wordBasedSuggestions': 'off', 'editor.suggest.matchOnWordStartOnly': false, ...typedOver },
    // Settings > Editor > Code Style, the defaults of the originals that Code OSS does not share: JSON indents by two with tabs of
    // four, shell scripts by two; braces of JavaScript and TypeScript objects without spaces and with double quotes; long HTML tags
    // wrap with their attributes aligned, and two blank lines stay.
    '[json]': { 'editor.indentSize': 2 },
    '[jsonc]': { 'editor.indentSize': 2 },
    '[shellscript]': { 'editor.tabSize': 2, 'editor.indentSize': 2 },
    ...Object.fromEntries(['javascript', 'typescript'].flatMap(section => [
      [`${section}.format.insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces`, false],
      [`${section}.preferences.quoteStyle`, 'double'],
    ])),
    // Settings files, extensions and the like open in a tab of the editor; the originals have no editor that floats over the window.
    'workbench.editor.useModal': 'off',
    'extensions.allowOpenInModalEditor': false,
    'html.format.wrapAttributes': 'aligned-multiple',
    'html.format.maxPreserveNewLines': 2,
    // Settings > Editor > General > Code Completion > Popup, "Show suggestions as you type": the originals list whatever a grey inline text
    // does. The default of Code OSS waits for the inline text first (src/ai/editor-inline-vscode.js can give one), and has no list beside it.
    'editor.quickSuggestions': { other: 'on', comments: 'off', strings: 'off' },
    // Settings > Editor > General > Smart Keys > HTML/CSS, Languages > Markdown and TypeScript: both tags of a pair change together,
    // the preview's text is 13 px, and errors of the whole TypeScript project show.
    'editor.linkedEditing': true,
    'markdown.preview.fontSize': 13,
    // Local History keeps the versions of the files (src/local-history-store.js); the one of Code OSS would keep them a second time.
    'workbench.localHistory.enabled': false,
    // Checks that Code OSS leaves out; the inspection profile says which of them are shown (src/inspections).
    'markdown.validate.enabled': true,
    ...Object.fromEntries(['css', 'scss', 'less'].flatMap(language => ['duplicateProperties', 'zeroUnits'].map(check => [`${language}.lint.${check}`, 'warning']))),
    'js/ts.tsserver.experimental.enableProjectDiagnostics': true,
    // A hint stands in a rounded box of its own.
    'editor.inlayHints.padding': true,
    // Settings > Editor > Inlay Hints: literal arguments get the names of their parameters, types show where the code leaves them
    // out, and TypeScript also shows a name or type that the code repeats, and the values of enum members.
    ...Object.fromEntries(['javascript', 'typescript'].flatMap(section => [
      [`${section}.inlayHints.parameterNames.enabled`, 'literals'],
      ...['parameterTypes', 'variableTypes', 'propertyDeclarationTypes', 'functionLikeReturnTypes'].map(name => [`${section}.inlayHints.${name}.enabled`, true]),
    ])),
    'typescript.inlayHints.parameterNames.suppressWhenArgumentMatchesName': false,
    'typescript.inlayHints.variableTypes.suppressWhenTypeMatchesName': false,
    'typescript.inlayHints.enumMemberValues.enabled': true,
    // The Debug and Run tool windows show the program, its console and its values; nothing else opens or changes color for a run.
    'debug.toolBarLocation': 'hidden',
    'debug.openDebug': 'neverOpen',
    'debug.internalConsoleOptions': 'neverOpen',
    'debug.showInStatusBar': 'never',
    'debug.enableStatusBarColor': false,
    'debug.inlineValues': 'off',
    // Values that need toString are asked for by themselves.
    'debug.autoExpandLazyVariables': 'on',
    'debug.console.collapseIdenticalLines': false,
    // Tabs and trees of the originals mark a file by its color, without letters or numbers behind the name.
    'workbench.editor.decorations.badges': false,
    'explorer.decorations.badges': false,
    'workbench.startupEditor': 'none',
    'window.commandCenter': false,
    'workbench.layoutControl.enabled': false,
    'chat.disableAIFeatures': true,
    'extensions.ignoreRecommendations': true,
    'workbench.editor.limit.enabled': true,
    'workbench.editor.limit.value': 10,
    'workbench.editor.limit.perEditorGroup': true,
    'workbench.editor.limit.excludeDirty': false,
    // Advanced Settings: a file that is open in another split pane is shown there, a split halves the pane it was made from, a double-click
    // on a tab leaves the panes alone, and the terminal keeps 5000 lines and shows what is typed at once where the shell answers slowly.
    'workbench.editor.revealIfOpen': true,
    'workbench.editor.splitSizing': 'split',
    'workbench.editor.doubleClickTabToToggleEditorGroupSizes': 'off',
    'terminal.integrated.scrollback': 5000,
    'terminal.integrated.localEchoEnabled': 'on',
    'terminal.integrated.localEchoLatencyThreshold': 100,
    // Settings > Appearance defaults of the originals: no indent guides in trees, smooth scrolling on.
    'workbench.tree.renderIndentGuides': 'none',
    'workbench.list.smoothScrolling': true,
    // Settings > Editor > General defaults of the originals: no virtual space after the last line, one line kept above and below
    // the caret, smooth scrolling on.
    'editor.scrollBeyondLastLine': false,
    'editor.cursorSurroundingLines': 1,
    'editor.smoothScrolling': true,
    // Settings > Editor > Code Editing: tooltips show after 500 ms in the originals.
    'editor.hover.delay': 500,
    // Alt+Enter: the originals list intentions and fixes without a heading over each kind.
    'editor.codeActionWidget.showHeaders': false,
    // Settings > Version Control > Commit: the first line of a commit message has no limit of its own until Limit subject line is
    // on, so it follows the body limit like the other lines.
    'git.inputValidationSubjectLength': null,
    // src/desktop-git-widget.js opens the repository of a project folder inside it; the toast that asks is left out.
    'git.openRepositoryInParentFolders': 'never',
    // Settings > Editor > Emmet: the originals expand an abbreviation with Tab.
    'emmet.triggerExpansionOnTab': true,
    // Settings > System Settings: the originals save files when the IDE loses focus.
    'files.autoSave': 'onWindowChange',
    // The originals open a file with the read-only attribute as one that cannot be written, in the Reader mode (rocketbrainReaderMode.ts).
    'files.readonlyFromPermissions': true,
    // Settings > Editor > General > On Save: the changed lines lose their trailing spaces (rocketbrainTrailingSpaces.ts). Two of them break
    // a line of Markdown.
    'files.trimTrailingWhitespace': true,
    // A comparison (rocketbrainCompareTab.ts): the originals tell every difference, keep two columns in a narrow tab, and leave four lines
    // around a change where the others are folded.
    'diffEditor.ignoreTrimWhitespace': false,
    'diffEditor.useInlineViewWhenSpaceIsLimited': false,
    'diffEditor.hideUnchangedRegions.contextLineCount': 4,
    '[markdown]': { ...(contributions.configurationDefaults?.['[markdown]'] ?? {}), 'files.trimTrailingWhitespace': false },
    'terminal.integrated.commandsToSkipShell': [...new Set([
      ...(contributions.configurationDefaults?.['terminal.integrated.commandsToSkipShell'] ?? []),
      'rocketbrain.desktop.toggleToolWindows',
      // Ctrl+Tab opens the Switcher from the original terminal too. Ctrl+E and Ctrl+Shift+E go to the shell there.
      'rocketbrain.desktop.switchEditorOrTool',
      // The other keys the original terminals leave to the IDE (keyboard-defaults.cjs, terminalIdeKeys).
      ...terminalIdeCommands,
    ])],
  };
  delete contributions.themes;
  return result;
}

if (require.main === module) {
  try {
    const [file, ...extra] = process.argv.slice(2);
    if (!file || extra.length) throw new Error('Usage: node desktop/extension-profile.cjs <built-in package.json>');
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
    const projected = applyDesktopExtensionProfile(manifest);
    fs.writeFileSync(file, JSON.stringify(projected, null, 2) + '\n', 'utf8');
    console.log(JSON.stringify({
      profileVersion: desktopProfileVersion,
      removedCommands: manifest.contributes.commands.length - projected.contributes.commands.length,
      removedKeybindings: manifest.contributes.keybindings.length - projected.contributes.keybindings.length,
    }));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { applyDesktopExtensionProfile };
